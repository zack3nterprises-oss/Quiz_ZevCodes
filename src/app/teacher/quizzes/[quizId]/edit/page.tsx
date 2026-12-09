import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { QuizBuilderForm } from "@/components/teacher/quiz-builder-form";
import { TeacherShell } from "@/components/teacher/teacher-shell";
import { requireTeacherPage } from "@/lib/auth/teacher";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function EditQuizContent({
  params,
}: {
  params: Promise<{ quizId: string }>;
}) {
  const { quizId } = await params;
  const teacher = await requireTeacherPage();
  const supabase = await createSupabaseServerClient();

  const { data: quiz } = await supabase
    .from("quizzes")
    .select(
      `
      id,
      title,
      description,
      questions (
        id,
        order_index,
        question_type,
        prompt,
        time_limit_seconds,
        accepted_answers,
        case_sensitive,
        image_url,
        question_options (
          id,
          order_index,
          option_text,
          is_correct
        )
      )
    `
    )
    .eq("id", quizId)
    .eq("teacher_id", teacher.userId)
    .maybeSingle();

  if (!quiz) {
    notFound();
  }

  const sortedQuestions = [...(quiz.questions ?? [])]
    .sort((a, b) => a.order_index - b.order_index)
    .map((q) => ({
      id: q.id,
      question_type: q.question_type,
      prompt: q.prompt,
      time_limit_seconds: q.time_limit_seconds,
      accepted_answers: q.accepted_answers ?? [],
      case_sensitive: Boolean(q.case_sensitive),
      image_url: q.image_url ?? null,
      options: [...(q.question_options ?? [])]
        .sort((a, b) => a.order_index - b.order_index)
        .map((o) => ({
          id: o.id,
          option_text: o.option_text,
          is_correct: o.is_correct,
        })),
    }));

  return (
    <TeacherShell
      teacherName={teacher.profile.full_name}
      teacherEmail={teacher.email}
    >
      <div className="space-y-6 animate-zev-in">
        <div>
          <Link
            href="/teacher/quizzes"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to My Quizzes
          </Link>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950">
            Edit Quiz
          </h1>
        </div>

        <QuizBuilderForm
          mode="edit"
          initialData={{
            id: quiz.id,
            title: quiz.title,
            description: quiz.description,
            questions: sortedQuestions,
          }}
        />
      </div>
    </TeacherShell>
  );
}

export default function EditQuizPage({
  params,
}: {
  params: Promise<{ quizId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50/60 p-8">
          <div className="mx-auto max-w-4xl h-96 animate-pulse rounded-2xl bg-white border border-slate-200" />
        </div>
      }
    >
      <EditQuizContent params={params} />
    </Suspense>
  );
}
