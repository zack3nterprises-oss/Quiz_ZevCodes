import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BarChart3, Eye, Trophy, Users } from "lucide-react";
import { LeaderboardView } from "@/components/quiz/leaderboard-view";
import { ExportResultsButton } from "@/components/teacher/export-results-button";
import { TeacherShell } from "@/components/teacher/teacher-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireTeacherPage } from "@/lib/auth/teacher";
import { buildTeacherSessionSnapshot } from "@/lib/sessions/server-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

async function TeacherSessionResultsContent({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const teacher = await requireTeacherPage();
  const admin = createSupabaseAdminClient();
  const snapshot = await buildTeacherSessionSnapshot(
    admin,
    sessionId,
    teacher.userId
  );

  if (!snapshot) {
    notFound();
  }

  const { session, leaderboard, questions, monitoringEvents } = snapshot;
  const avgScore =
    leaderboard.length > 0
      ? Math.round(
          leaderboard.reduce((sum, e) => sum + e.total_score, 0) /
            leaderboard.length
        )
      : 0;
  const hiddenCount = monitoringEvents.filter(
    (m) => m.event_type === "tab_hidden"
  ).length;

  return (
    <TeacherShell
      teacherName={teacher.profile.full_name}
      teacherEmail={teacher.email}
    >
      <div className="space-y-6 animate-zev-in">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Link
              href="/teacher"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Dashboard
            </Link>
            <div className="mt-2 flex items-center gap-2.5">
              <Badge variant="default">
                <Trophy className="h-3.5 w-3.5" />
                Session Results
              </Badge>
              <span className="font-mono text-xs font-bold text-slate-500">
                Code: {session.join_code}
              </span>
            </div>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-950">
              {session.quiz_title}
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            <ExportResultsButton
              quizTitle={session.quiz_title}
              joinCode={session.join_code}
              entries={leaderboard}
            />
            {session.status !== "ended" ? (
              <Link href={`/teacher/sessions/${sessionId}`}>
                <Button size="sm">Return to Live Controls</Button>
              </Link>
            ) : null}
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  Participants
                </p>
                <p className="mt-1 text-2xl font-extrabold text-slate-950">
                  {leaderboard.length}
                </p>
              </div>
              <Users className="h-6 w-6 text-blue-600" />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  Average Score
                </p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-slate-950">
                  {avgScore.toLocaleString()}
                </p>
              </div>
              <BarChart3 className="h-6 w-6 text-cyan-600" />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  Total Questions
                </p>
                <p className="mt-1 text-2xl font-extrabold text-slate-950">
                  {questions.length}
                </p>
              </div>
              <Trophy className="h-6 w-6 text-amber-500" />
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Final Leaderboard</CardTitle>
          </CardHeader>
          <CardContent>
            <LeaderboardView entries={leaderboard} />
          </CardContent>
        </Card>

        {session.anti_cheat_enabled ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Eye className="h-4 w-4 text-blue-600" />
                Tab-Visibility Monitoring Summary ({hiddenCount} tab switches)
              </CardTitle>
            </CardHeader>
            <CardContent>
              {monitoringEvents.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No tab-visibility changes were recorded during this session.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {monitoringEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between px-4 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            ev.event_type === "tab_hidden"
                              ? "warning"
                              : "neutral"
                          }
                        >
                          {ev.event_type === "tab_hidden"
                            ? "Left Tab"
                            : "Returned"}
                        </Badge>
                        <span className="font-semibold text-slate-900">
                          {ev.display_name}
                        </span>
                      </div>
                      <span className="font-mono text-slate-500">
                        {new Date(ev.occurred_at).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </TeacherShell>
  );
}

export default function TeacherSessionResultsPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50/60 p-8">
          <div className="mx-auto max-w-6xl h-96 animate-pulse rounded-2xl bg-white border border-slate-200" />
        </div>
      }
    >
      <TeacherSessionResultsContent params={params} />
    </Suspense>
  );
}
