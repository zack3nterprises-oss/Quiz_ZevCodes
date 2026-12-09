import { NextResponse } from "next/server";
import { requireTeacherApi } from "@/lib/auth/api-teacher";
import { quizPayloadSchema } from "@/lib/validation/quiz";

export async function GET() {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { data: quizzes, error } = await auth.supabase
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
      questions ( id )
    `
    )
    .eq("teacher_id", auth.userId)
    .order("updated_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const formatted = (quizzes ?? []).map((q) => ({
    id: q.id,
    teacher_id: q.teacher_id,
    title: q.title,
    description: q.description,
    is_published: q.is_published,
    created_at: q.created_at,
    updated_at: q.updated_at,
    question_count: Array.isArray(q.questions) ? q.questions.length : 0,
  }));

  return NextResponse.json({ quizzes: formatted });
}

export async function POST(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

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

  const payload = parsed.data;

  // Insert quiz
  const { data: quiz, error: quizError } = await auth.supabase
    .from("quizzes")
    .insert({
      teacher_id: auth.userId,
      title: payload.title,
      description: payload.description,
      is_published: payload.is_published,
    })
    .select("*")
    .single();

  if (quizError || !quiz) {
    return NextResponse.json(
      { error: quizError?.message ?? "Failed to create quiz." },
      { status: 500 }
    );
  }

  // Insert questions and their options
  try {
    for (let qIndex = 0; qIndex < payload.questions.length; qIndex++) {
      const q = payload.questions[qIndex];
      const { data: createdQuestion, error: qError } = await auth.supabase
        .from("questions")
        .insert({
          quiz_id: quiz.id,
          order_index: qIndex,
          question_type: q.question_type,
          prompt: q.prompt,
          time_limit_seconds: q.time_limit_seconds,
          accepted_answers: q.accepted_answers,
          case_sensitive: q.case_sensitive,
          image_url: q.image_url ?? null,
        })
        .select("*")
        .single();

      if (qError || !createdQuestion) {
        throw new Error(qError?.message ?? "Failed to insert question.");
      }

      if (q.options.length > 0) {
        const optionRows = q.options.map((opt, oIndex) => ({
          question_id: createdQuestion.id,
          order_index: oIndex,
          option_text: opt.option_text,
          is_correct: opt.is_correct,
        }));

        const { error: oError } = await auth.supabase
          .from("question_options")
          .insert(optionRows);

        if (oError) {
          throw new Error(oError.message);
        }
      }
    }
  } catch (err) {
    // Rollback quiz (cascades questions & options)
    await auth.supabase
      .from("quizzes")
      .delete()
      .eq("id", quiz.id)
      .eq("teacher_id", auth.userId);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to save quiz questions.",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ quiz }, { status: 201 });
}
