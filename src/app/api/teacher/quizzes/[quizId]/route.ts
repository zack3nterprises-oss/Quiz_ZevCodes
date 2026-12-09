import { NextResponse } from "next/server";
import { z } from "zod";
import { requireTeacherApi } from "@/lib/auth/api-teacher";
import { quizPayloadSchema } from "@/lib/validation/quiz";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ quizId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { quizId } = await context.params;
  if (!uuidSchema.safeParse(quizId).success) {
    return NextResponse.json({ error: "Invalid quiz ID." }, { status: 400 });
  }

  const { data: quiz, error } = await auth.supabase
    .from("quizzes")
    .select(
      `
      id,
      teacher_id,
      title,
      description,
      is_published,
      created_at,
      updated_at,
      questions (
        id,
        quiz_id,
        order_index,
        question_type,
        prompt,
        time_limit_seconds,
        accepted_answers,
        case_sensitive,
        image_url,
        created_at,
        updated_at,
        question_options (
          id,
          question_id,
          order_index,
          option_text,
          is_correct,
          created_at,
          updated_at
        )
      )
    `
    )
    .eq("id", quizId)
    .eq("teacher_id", auth.userId)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!quiz) {
    return NextResponse.json({ error: "Quiz not found." }, { status: 404 });
  }

  const sortedQuestions = [...(quiz.questions ?? [])]
    .sort((a, b) => a.order_index - b.order_index)
    .map((q) => ({
      ...q,
      options: [...(q.question_options ?? [])].sort(
        (a, b) => a.order_index - b.order_index
      ),
    }));

  return NextResponse.json({
    quiz: {
      id: quiz.id,
      teacher_id: quiz.teacher_id,
      title: quiz.title,
      description: quiz.description,
      is_published: quiz.is_published,
      created_at: quiz.created_at,
      updated_at: quiz.updated_at,
      questions: sortedQuestions,
    },
  });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ quizId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { quizId } = await context.params;
  if (!uuidSchema.safeParse(quizId).success) {
    return NextResponse.json({ error: "Invalid quiz ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = quizPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Validation failed.",
        issues: parsed.error.issues,
      },
      { status: 400 }
    );
  }

  const { data: existingQuiz } = await auth.supabase
    .from("quizzes")
    .select("id")
    .eq("id", quizId)
    .eq("teacher_id", auth.userId)
    .maybeSingle();

  if (!existingQuiz) {
    return NextResponse.json({ error: "Quiz not found." }, { status: 404 });
  }

  // Prevent editing structure while a live session is active or waiting
  const { data: liveSessions } = await auth.supabase
    .from("quiz_sessions")
    .select("id")
    .eq("quiz_id", quizId)
    .in("status", ["waiting", "active"])
    .limit(1);

  if (liveSessions && liveSessions.length > 0) {
    return NextResponse.json(
      {
        error:
          "Cannot edit a quiz while a live session is active or in the waiting room. End the session first.",
      },
      { status: 409 }
    );
  }

  const payload = parsed.data;

  // Update quiz metadata
  const { error: updateQuizErr } = await auth.supabase
    .from("quizzes")
    .update({
      title: payload.title,
      description: payload.description,
      is_published: payload.is_published,
    })
    .eq("id", quizId)
    .eq("teacher_id", auth.userId);

  if (updateQuizErr) {
    return NextResponse.json({ error: updateQuizErr.message }, { status: 500 });
  }

  // Load existing question IDs so we preserve IDs where possible
  const { data: existingQuestions } = await auth.supabase
    .from("questions")
    .select("id, order_index")
    .eq("quiz_id", quizId);

  const existingQuestionIds = new Set(
    (existingQuestions ?? []).map((q) => q.id)
  );
  const keptQuestionIds = new Set<string>();

  // Shift existing question order_index temporarily to avoid unique collisions on reorder
  for (const eq of existingQuestions ?? []) {
    await auth.supabase
      .from("questions")
      .update({ order_index: eq.order_index + 10000 })
      .eq("id", eq.id);
  }

  // Delete removed questions first
  const incomingQuestionIds = new Set(
    payload.questions.map((q) => q.id).filter((id): id is string => Boolean(id))
  );
  for (const eq of existingQuestions ?? []) {
    if (!incomingQuestionIds.has(eq.id)) {
      await auth.supabase.from("questions").delete().eq("id", eq.id);
    }
  }

  // Upsert / update questions & options
  for (let qIndex = 0; qIndex < payload.questions.length; qIndex++) {
    const q = payload.questions[qIndex];
    let questionId: string;

    if (q.id && existingQuestionIds.has(q.id)) {
      questionId = q.id;
      const { error: qUpErr } = await auth.supabase
        .from("questions")
        .update({
          question_type: q.question_type,
          prompt: q.prompt,
          time_limit_seconds: q.time_limit_seconds,
          accepted_answers: q.accepted_answers,
          case_sensitive: q.case_sensitive,
          image_url: q.image_url ?? null,
          order_index: qIndex,
        })
        .eq("id", questionId);
      if (qUpErr) {
        return NextResponse.json({ error: qUpErr.message }, { status: 500 });
      }
      keptQuestionIds.add(questionId);
    } else {
      const { data: insertedQ, error: qInsErr } = await auth.supabase
        .from("questions")
        .insert({
          quiz_id: quizId,
          question_type: q.question_type,
          prompt: q.prompt,
          time_limit_seconds: q.time_limit_seconds,
          accepted_answers: q.accepted_answers,
          case_sensitive: q.case_sensitive,
          image_url: q.image_url ?? null,
          order_index: qIndex,
        })
        .select("id")
        .single();
      if (qInsErr || !insertedQ) {
        return NextResponse.json(
          { error: qInsErr?.message ?? "Failed to save question." },
          { status: 500 }
        );
      }
      questionId = insertedQ.id;
      keptQuestionIds.add(questionId);
    }

    // Sync options for this question
    const { data: existingOptions } = await auth.supabase
      .from("question_options")
      .select("id, order_index")
      .eq("question_id", questionId);

    const existingOptIds = new Set((existingOptions ?? []).map((o) => o.id));
    for (const eo of existingOptions ?? []) {
      await auth.supabase
        .from("question_options")
        .update({ order_index: eo.order_index + 10000 })
        .eq("id", eo.id);
    }

    const incomingOptIds = new Set(
      q.options.map((o) => o.id).filter((id): id is string => Boolean(id))
    );
    for (const eo of existingOptions ?? []) {
      if (!incomingOptIds.has(eo.id)) {
        await auth.supabase.from("question_options").delete().eq("id", eo.id);
      }
    }

    for (let oIndex = 0; oIndex < q.options.length; oIndex++) {
      const opt = q.options[oIndex];
      if (opt.id && existingOptIds.has(opt.id)) {
        const { error: oUpErr } = await auth.supabase
          .from("question_options")
          .update({
            option_text: opt.option_text,
            is_correct: opt.is_correct,
            order_index: oIndex,
          })
          .eq("id", opt.id);
        if (oUpErr) {
          return NextResponse.json({ error: oUpErr.message }, { status: 500 });
        }
      } else {
        const { error: oInsErr } = await auth.supabase
          .from("question_options")
          .insert({
            question_id: questionId,
            option_text: opt.option_text,
            is_correct: opt.is_correct,
            order_index: oIndex,
          });
        if (oInsErr) {
          return NextResponse.json({ error: oInsErr.message }, { status: 500 });
        }
      }
    }
  }

  return NextResponse.json({ success: true, quizId });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ quizId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { quizId } = await context.params;
  if (!uuidSchema.safeParse(quizId).success) {
    return NextResponse.json({ error: "Invalid quiz ID." }, { status: 400 });
  }

  const { data: liveSessions } = await auth.supabase
    .from("quiz_sessions")
    .select("id")
    .eq("quiz_id", quizId)
    .eq("teacher_id", auth.userId)
    .in("status", ["waiting", "active"])
    .limit(1);

  if (liveSessions && liveSessions.length > 0) {
    return NextResponse.json(
      {
        error:
          "Cannot delete a quiz while a live session is active. End the session first.",
      },
      { status: 409 }
    );
  }

  const { error } = await auth.supabase
    .from("quizzes")
    .delete()
    .eq("id", quizId)
    .eq("teacher_id", auth.userId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
