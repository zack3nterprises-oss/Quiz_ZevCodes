import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { QuizBuilderForm } from "@/components/teacher/quiz-builder-form";
import { TeacherShell } from "@/components/teacher/teacher-shell";
import { requireTeacherPage } from "@/lib/auth/teacher";

async function NewQuizContent() {
  const teacher = await requireTeacherPage();

  return (
    <TeacherShell
      teacherName={teacher.profile.full_name}
      teacherEmail={teacher.email}
    >
      <div className="space-y-6 animate-zev-in">
        <div className="flex items-center justify-between">
          <div>
            <Link
              href="/teacher/quizzes"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to My Quizzes
            </Link>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950">
              Create New Quiz
            </h1>
          </div>
        </div>

        <QuizBuilderForm mode="create" />
      </div>
    </TeacherShell>
  );
}

export default function NewQuizPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50/60 p-8">
          <div className="mx-auto max-w-4xl h-96 animate-pulse rounded-2xl bg-white border border-slate-200" />
        </div>
      }
    >
      <NewQuizContent />
    </Suspense>
  );
}
