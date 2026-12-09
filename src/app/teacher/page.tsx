import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Play,
  PlusCircle,
  Radio,
} from "lucide-react";
import { TeacherShell } from "@/components/teacher/teacher-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireTeacherPage } from "@/lib/auth/teacher";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Quiz, QuizSession } from "@/types/database";

async function TeacherDashboardContent() {
  const teacher = await requireTeacherPage();
  const supabase = await createSupabaseServerClient();

  const [{ data: quizzes }, { data: sessions }] = await Promise.all([
    supabase
      .from("quizzes")
      .select("*")
      .eq("teacher_id", teacher.userId)
      .order("updated_at", { ascending: false })
      .limit(6),
    supabase
      .from("quiz_sessions")
      .select("*")
      .eq("teacher_id", teacher.userId)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const quizList = (quizzes ?? []) as Quiz[];
  const sessionList = (sessions ?? []) as QuizSession[];
  const liveSessions = sessionList.filter(
    (s) => s.status === "waiting" || s.status === "active"
  );
  const completedSessions = sessionList.filter((s) => s.status === "ended");

  const quizTitleById = new Map(quizList.map((q) => [q.id, q.title]));

  return (
    <TeacherShell
      teacherName={teacher.profile.full_name}
      teacherEmail={teacher.email}
    >
      <div className="space-y-8 animate-zev-in">
        {/* Welcome & Quick Action */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-600">
              Teacher Control Center
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
              Welcome back{teacher.profile.full_name ? `, ${teacher.profile.full_name}` : ""}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Build quizzes, launch live classroom sessions, and track student performance.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Link href="/teacher/quizzes">
              <Button variant="outline">My Quizzes</Button>
            </Link>
            <Link href="/teacher/quizzes/new">
              <Button>
                <PlusCircle className="h-4 w-4" />
                Create Quiz
              </Button>
            </Link>
          </div>
        </div>

        {/* Metrics */}
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">My Quizzes</p>
                <p className="mt-1 text-3xl font-extrabold text-slate-950">
                  {quizList.length}
                </p>
              </div>
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <BookOpen className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">Live Sessions</p>
                <p className="mt-1 text-3xl font-extrabold text-slate-950">
                  {liveSessions.length}
                </p>
              </div>
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600">
                <Radio className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">Completed Runs</p>
                <p className="mt-1 text-3xl font-extrabold text-slate-950">
                  {completedSessions.length}
                </p>
              </div>
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <BarChart3 className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>
        </div>

        {/* Active Live Sessions */}
        {liveSessions.length > 0 ? (
          <Card className="border-blue-200 bg-blue-50/40">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <span className="h-2.5 w-2.5 rounded-full bg-blue-600 animate-pulse" />
                    Active Live Sessions
                  </CardTitle>
                  <CardDescription>
                    Resume a waiting room or ongoing quiz session.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {liveSessions.map((session) => (
                <div
                  key={session.id}
                  className="flex items-center justify-between gap-4 rounded-xl border border-blue-200/80 bg-white p-4"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-blue-700">
                        {session.join_code}
                      </span>
                      <Badge variant={session.status === "active" ? "success" : "cyan"}>
                        {session.status === "active" ? "In Progress" : "Waiting Room"}
                      </Badge>
                    </div>
                    <p className="mt-1 truncate text-sm font-semibold text-slate-900">
                      {quizTitleById.get(session.quiz_id) ?? "Live Quiz Session"}
                    </p>
                  </div>
                  <Link href={`/teacher/sessions/${session.id}`}>
                    <Button size="sm">
                      Open
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}

        {/* Recent Quizzes & Recent Results */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Recent Quizzes</CardTitle>
                <CardDescription>
                  Edit questions or launch a live multiplayer session.
                </CardDescription>
              </div>
              <Link href="/teacher/quizzes">
                <Button variant="ghost" size="sm">
                  View all
                </Button>
              </Link>
            </CardHeader>
            <CardContent>
              {quizList.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
                  <p className="text-sm font-semibold text-slate-900">
                    No quizzes yet
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Create your first Zev++ Quiz to start hosting live sessions.
                  </p>
                  <Link href="/teacher/quizzes/new" className="mt-4 inline-block">
                    <Button size="sm">
                      <PlusCircle className="h-4 w-4" />
                      Create First Quiz
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {quizList.map((quiz) => (
                    <div
                      key={quiz.id}
                      className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-950">
                          {quiz.title}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {quiz.description || "No description"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Link href={`/teacher/quizzes/${quiz.id}/edit`}>
                          <Button variant="outline" size="sm">
                            Edit
                          </Button>
                        </Link>
                        <Link href={`/teacher/quizzes?launch=${quiz.id}`}>
                          <Button size="sm">
                            <Play className="h-3.5 w-3.5" />
                            Start Live
                          </Button>
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle>Recent Results</CardTitle>
              <CardDescription>
                Completed sessions and final leaderboards.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {completedSessions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
                  <p className="text-sm font-semibold text-slate-900">
                    No completed sessions yet
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Results appear here once you finish a live session.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {completedSessions.slice(0, 5).map((session) => (
                    <div
                      key={session.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {quizTitleById.get(session.quiz_id) ?? "Quiz Session"}
                        </p>
                        <p className="text-xs text-slate-500">
                          Code <span className="font-mono font-semibold">{session.join_code}</span>
                        </p>
                      </div>
                      <Link href={`/teacher/sessions/${session.id}/results`}>
                        <Button variant="outline" size="sm">
                          Results
                        </Button>
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </TeacherShell>
  );
}

function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50/60 p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="h-10 w-64 animate-pulse rounded-xl bg-slate-200" />
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="h-24 animate-pulse rounded-2xl bg-white border border-slate-200" />
          <div className="h-24 animate-pulse rounded-2xl bg-white border border-slate-200" />
          <div className="h-24 animate-pulse rounded-2xl bg-white border border-slate-200" />
        </div>
      </div>
    </div>
  );
}

export default function TeacherDashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <TeacherDashboardContent />
    </Suspense>
  );
}
