import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { broadcastSessionEvent } from "@/lib/realtime/broadcast";
import { calculateQuestionScore } from "@/lib/scoring";
import { readVerifiedGuestCookie } from "@/lib/security/guest-session";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  reconcileSessionClock,
  syncSessionResults,
} from "@/lib/sessions/server-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isTextAnswerCorrect } from "@/lib/text-grading";
import type { QuestionType, QuizSession } from "@/types/database";

const uuidSchema = z.string().uuid();

const answerSchema = z
  .object({
    questionId: z.string().uuid(),
    optionId: z.string().uuid().optional(),
    textAnswer: z.string().trim().min(1).max(300).optional(),
  })
  .refine((d) => Boolean(d.optionId) || Boolean(d.textAnswer), {
    message: "Provide either an option selection or a typed answer.",
  });

export async function POST(
  request: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Quiz service is not configured yet." },
      { status: 503 }
    );
  }

  const { sessionId } = await context.params;
  if (!uuidSchema.safeParse(sessionId).success) {
    return NextResponse.json({ error: "Invalid session ID." }, { status: 400 });
  }

  const guest = await readVerifiedGuestCookie(sessionId);
  if (!guest) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit(`answer:${guest.participantId}`, 15, 10_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many submissions. Please wait." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = answerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid answer submission." },
      { status: 400 }
    );
  }

  const { questionId, optionId, textAnswer } = parsed.data;
  const admin = createSupabaseAdminClient();

  // Verify participant token_hash matches server record
  const { data: participant } = await admin
    .from("participants")
    .select("id")
    .eq("id", guest.participantId)
    .eq("session_id", sessionId)
    .eq("token_hash", guest.tokenHash)
    .maybeSingle();

  if (!participant) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Record authoritative server receipt time BEFORE checking deadline
  const serverAnsweredAt = new Date();

  const { data: rawSession } = await admin
    .from("quiz_sessions")
    .select("*")
    .eq("id", sessionId)
    .maybeSingle();

  if (!rawSession) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }

  const session = await reconcileSessionClock(admin, rawSession as QuizSession);

  if (session.status !== "active") {
    return NextResponse.json(
      { error: "This quiz session is not currently active." },
      { status: 409 }
    );
  }

  if (session.current_question_id !== questionId) {
    return NextResponse.json(
      { error: "This question is no longer the active question." },
      { status: 409 }
    );
  }

  if (
    session.question_phase !== "open" ||
    !session.question_started_at ||
    !session.question_deadline_at
  ) {
    return NextResponse.json(
      { error: "Submissions are closed for this question." },
      { status: 409 }
    );
  }

  const { data: question } = await admin
    .from("questions")
    .select("id, question_type, accepted_answers, case_sensitive")
    .eq("id", questionId)
    .maybeSingle();

  if (!question) {
    return NextResponse.json({ error: "Question not found." }, { status: 404 });
  }

  const qType = (question.question_type ?? "mcq") as QuestionType;
  let isCorrect = false;
  let resolvedOptionId: string | null = null;
  let resolvedTextAnswer: string | null = null;

  if (qType === "mcq" || qType === "true_false") {
    if (!optionId) {
      return NextResponse.json(
        { error: "Please select an answer option." },
        { status: 400 }
      );
    }

    const { data: option } = await admin
      .from("question_options")
      .select("id, is_correct")
      .eq("id", optionId)
      .eq("question_id", questionId)
      .maybeSingle();

    if (!option) {
      return NextResponse.json(
        { error: "Selected option does not belong to this question." },
        { status: 400 }
      );
    }
    isCorrect = option.is_correct;
    resolvedOptionId = option.id;
  } else {
    if (!textAnswer || !textAnswer.trim()) {
      return NextResponse.json(
        { error: "Please type your answer before submitting." },
        { status: 400 }
      );
    }

    resolvedTextAnswer = textAnswer.trim();
    const accepted = Array.isArray(question.accepted_answers)
      ? question.accepted_answers
      : [];
    isCorrect = isTextAnswerCorrect(
      resolvedTextAnswer,
      accepted,
      Boolean(question.case_sensitive)
    );
  }

  // Calculate score strictly on server using server receipt timestamp
  const scoreResult = calculateQuestionScore({
    isCorrect,
    answeredAt: serverAnsweredAt,
    questionStartedAt: new Date(session.question_started_at),
    questionDeadlineAt: new Date(session.question_deadline_at),
  });

  if (!scoreResult.withinDeadline) {
    return NextResponse.json(
      { error: "Time has expired for this question." },
      { status: 409 }
    );
  }

  const { error: insertErr } = await admin.from("answers").insert({
    session_id: sessionId,
    question_id: questionId,
    participant_id: participant.id,
    selected_option_id: resolvedOptionId,
    text_answer: resolvedTextAnswer,
    is_correct: isCorrect,
    score_awarded: scoreResult.scoreAwarded,
    response_time_ms: scoreResult.responseTimeMs,
    answered_at: serverAnsweredAt.toISOString(),
  });

  if (insertErr) {
    if (insertErr.code === "23505") {
      return NextResponse.json(
        { error: "Answer already submitted for this question." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: insertErr.message }, { status: 500 });
  }

  const { count: qCount } = await admin
    .from("questions")
    .select("id", { count: "exact", head: true })
    .eq("quiz_id", session.quiz_id);

  await syncSessionResults(admin, sessionId, qCount ?? 0);

  await broadcastSessionEvent(sessionId, "answer_received", {
    questionId,
    participantId: participant.id,
  });

  // Never expose is_correct or score_awarded before teacher reveals/ends
  return NextResponse.json({
    accepted: true,
    questionId,
    selectedOptionId: resolvedOptionId,
    textAnswer: resolvedTextAnswer,
    answeredAt: serverAnsweredAt.toISOString(),
  });
}
