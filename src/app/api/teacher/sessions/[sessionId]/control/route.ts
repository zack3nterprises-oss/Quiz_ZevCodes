import { NextResponse } from "next/server";
import { z } from "zod";
import { requireTeacherApi } from "@/lib/auth/api-teacher";
import { broadcastSessionEvent } from "@/lib/realtime/broadcast";
import {
  reconcileSessionClock,
  syncSessionResults,
} from "@/lib/sessions/server-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { QuizSession } from "@/types/database";

const uuidSchema = z.string().uuid();

const controlSchema = z.object({
  action: z.enum([
    "start_quiz",
    "close_question",
    "reveal_question",
    "next_question",
    "end_session",
    "toggle_anti_cheat",
  ]),
  anti_cheat_enabled: z.boolean().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { sessionId } = await context.params;
  if (!uuidSchema.safeParse(sessionId).success) {
    return NextResponse.json({ error: "Invalid session ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = controlSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid control action." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();

  const { data: rawSession } = await admin
    .from("quiz_sessions")
    .select("*")
    .eq("id", sessionId)
    .eq("teacher_id", auth.userId)
    .maybeSingle();

  if (!rawSession) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }

  const session = await reconcileSessionClock(admin, rawSession as QuizSession);

  if (session.status === "ended" || session.status === "expired") {
    return NextResponse.json(
      { error: "This session has already ended or expired." },
      { status: 409 }
    );
  }

  const { data: questions } = await admin
    .from("questions")
    .select("id, order_index, time_limit_seconds")
    .eq("quiz_id", session.quiz_id)
    .order("order_index", { ascending: true });

  const orderedQuestions = questions ?? [];
  if (orderedQuestions.length === 0) {
    return NextResponse.json(
      { error: "Quiz has no questions." },
      { status: 400 }
    );
  }

  const { action } = parsed.data;
  const now = new Date();
  const nowIso = now.toISOString();

  if (action === "toggle_anti_cheat") {
    const enabled = Boolean(parsed.data.anti_cheat_enabled);
    await admin
      .from("quiz_sessions")
      .update({ anti_cheat_enabled: enabled })
      .eq("id", sessionId);

    await broadcastSessionEvent(sessionId, "session_updated", {
      action,
      anti_cheat_enabled: enabled,
    });
    return NextResponse.json({ success: true, anti_cheat_enabled: enabled });
  }

  if (action === "start_quiz") {
    if (session.status !== "waiting") {
      return NextResponse.json(
        { error: "Quiz has already started." },
        { status: 409 }
      );
    }

    const first = orderedQuestions[0];
    const deadlineIso = new Date(
      now.getTime() + first.time_limit_seconds * 1000
    ).toISOString();

    await admin
      .from("quiz_sessions")
      .update({
        status: "active",
        started_at: nowIso,
        current_question_index: 0,
        current_question_id: first.id,
        question_phase: "open",
        question_started_at: nowIso,
        question_deadline_at: deadlineIso,
      })
      .eq("id", sessionId);

    await broadcastSessionEvent(sessionId, "session_updated", {
      action,
      status: "active",
      question_phase: "open",
      current_question_index: 0,
    });

    return NextResponse.json({ success: true });
  }

  if (action === "close_question") {
    if (session.status !== "active") {
      return NextResponse.json(
        { error: "Session is not active." },
        { status: 409 }
      );
    }

    await admin
      .from("quiz_sessions")
      .update({ question_phase: "closed" })
      .eq("id", sessionId);

    await broadcastSessionEvent(sessionId, "session_updated", {
      action,
      question_phase: "closed",
    });

    return NextResponse.json({ success: true });
  }

  if (action === "reveal_question") {
    if (session.status !== "active") {
      return NextResponse.json(
        { error: "Session is not active." },
        { status: 409 }
      );
    }

    await admin
      .from("quiz_sessions")
      .update({ question_phase: "revealed" })
      .eq("id", sessionId);

    await syncSessionResults(admin, sessionId, orderedQuestions.length);

    await broadcastSessionEvent(sessionId, "session_updated", {
      action,
      question_phase: "revealed",
    });

    return NextResponse.json({ success: true });
  }

  if (action === "next_question") {
    if (session.status !== "active") {
      return NextResponse.json(
        { error: "Session is not active." },
        { status: 409 }
      );
    }

    const nextIndex = session.current_question_index + 1;
    if (nextIndex >= orderedQuestions.length) {
      return NextResponse.json(
        { error: "No more questions remain. Click End Session to show final results." },
        { status: 400 }
      );
    }

    const nextQ = orderedQuestions[nextIndex];
    const deadlineIso = new Date(
      now.getTime() + nextQ.time_limit_seconds * 1000
    ).toISOString();

    await admin
      .from("quiz_sessions")
      .update({
        current_question_index: nextIndex,
        current_question_id: nextQ.id,
        question_phase: "open",
        question_started_at: nowIso,
        question_deadline_at: deadlineIso,
      })
      .eq("id", sessionId);

    await broadcastSessionEvent(sessionId, "session_updated", {
      action,
      question_phase: "open",
      current_question_index: nextIndex,
    });

    return NextResponse.json({ success: true, current_question_index: nextIndex });
  }

  if (action === "end_session") {
    await admin
      .from("quiz_sessions")
      .update({
        status: "ended",
        question_phase: "revealed",
        ended_at: nowIso,
      })
      .eq("id", sessionId);

    await syncSessionResults(admin, sessionId, orderedQuestions.length);

    await broadcastSessionEvent(sessionId, "session_updated", {
      action,
      status: "ended",
      question_phase: "revealed",
    });

    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
