import { Suspense } from "react";
import {
  QuizLibraryClient,
  type QuizSummary,
} from "@/components/teacher/quiz-library-client";
import { TeacherShell } from "@/components/teacher/teacher-shell";
import { requireTeacherPage } from "@/lib/auth/teacher";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function QuizLibraryContent({
  searchParams,
}: {
  searchParams: Promise<{ launch?: string }>;
}) {
  const { launch: launchQuizId } = await searchParams;
  const teacher = await requireTeacherPage();
  const supabase = await createSupabaseServerClient();

  const { data: quizzes } = await supabase
    .from("quizzes")
    .select(
      `
      id,
      title,
      description,
      updated_at,
      questions ( id )
    `
    )
    .eq("teacher_id", teacher.userId)
    .order("updated_at", { ascending: false });

  const summaries: QuizSummary[] = (quizzes ?? []).map((q) => ({
    id: q.id,
    title: q.title,
    description: q.description,
    question_count: Array.isArray(q.questions) ? q.questions.length : 0,
    updated_at: q.updated_at,
  }));

  return (
    <TeacherShell
      teacherName={teacher.profile.full_name}
      teacherEmail={teacher.email}
    >
      <QuizLibraryClient
        initialQuizzes={summaries}
        initialLaunchQuizId={launchQuizId}
      />
    </TeacherShell>
  );
}

export default function TeacherQuizzesPage({
  searchParams,
}: {
  searchParams: Promise<{ launch?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50/60 p-8">
          <div className="mx-auto max-w-6xl h-96 animate-pulse rounded-2xl bg-white border border-slate-200" />
        </div>
      }
    >
      <QuizLibraryContent searchParams={searchParams} />
    </Suspense>
  );
}
