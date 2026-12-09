import { NextResponse } from "next/server";
import { z } from "zod";
import { requireTeacherApi } from "@/lib/auth/api-teacher";
import { generateJoinCode } from "@/lib/security/join-code";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const createSessionSchema = z.object({
  quiz_id: z.string().uuid(),
  anti_cheat_enabled: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = createSessionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid quiz_id is required." },
      { status: 400 }
    );
  }

  const { quiz_id, anti_cheat_enabled } = parsed.data;

  // Verify teacher owns quiz and quiz has at least 1 question
  const { data: quiz } = await auth.supabase
    .from("quizzes")
    .select("id, questions ( id )")
    .eq("id", quiz_id)
    .eq("teacher_id", auth.userId)
    .maybeSingle();

  if (!quiz) {
    return NextResponse.json({ error: "Quiz not found." }, { status: 404 });
  }

  if (!Array.isArray(quiz.questions) || quiz.questions.length === 0) {
    return NextResponse.json(
      { error: "Add at least one question before starting a live session." },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();

  // Generate unique join code with retry loop
  for (let attempt = 0; attempt < 6; attempt++) {
    const joinCode = generateJoinCode();
    const { data: session, error } = await admin
      .from("quiz_sessions")
      .insert({
        quiz_id,
        teacher_id: auth.userId,
        join_code: joinCode,
        status: "waiting",
        current_question_index: -1,
        question_phase: "lobby",
        anti_cheat_enabled,
      })
      .select("*")
      .single();

    if (!error && session) {
      return NextResponse.json({ session }, { status: 201 });
    }

    // Retry only on unique join_code violation
    if (error?.code !== "23505") {
      return NextResponse.json(
        { error: error?.message ?? "Failed to create session." },
        { status: 500 }
      );
    }
  }

  return NextResponse.json(
    { error: "Could not allocate a unique join code. Please try again." },
    { status: 500 }
  );
}
