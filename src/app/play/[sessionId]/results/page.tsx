import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, Trophy } from "lucide-react";
import { ZevLogo } from "@/components/brand/zev-logo";
import { LeaderboardView } from "@/components/quiz/leaderboard-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isSupabaseConfigured } from "@/lib/env";
import { readVerifiedGuestCookie } from "@/lib/security/guest-session";
import { buildStudentStatePayload } from "@/lib/sessions/server-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

async function StudentResultsContent({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  if (!isSupabaseConfigured()) {
    return (
      <div className="p-8 text-center text-sm text-slate-600">
        Supabase is not configured.
      </div>
    );
  }

  const guest = await readVerifiedGuestCookie(sessionId);
  if (!guest) {
    return (
      <Card className="mx-auto max-w-md text-center">
        <CardContent className="p-8 space-y-4">
          <h1 className="text-xl font-extrabold text-slate-950">
            Session Pass Required
          </h1>
          <p className="text-sm text-slate-600">
            Only participants who joined this live session can view its final
            leaderboard.
          </p>
          <Link href="/join" className="inline-block">
            <Button>Join a Session</Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: participant } = await admin
    .from("participants")
    .select("id, display_name, token_hash")
    .eq("id", guest.participantId)
    .eq("session_id", sessionId)
    .eq("token_hash", guest.tokenHash)
    .maybeSingle();

  if (!participant) {
    return (
      <Card className="mx-auto max-w-md text-center">
        <CardContent className="p-8 space-y-4">
          <p className="text-sm text-slate-600">Participant not found.</p>
          <Link href="/join" className="inline-block">
            <Button>Go to Join Page</Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  const state = await buildStudentStatePayload(
    admin,
    sessionId,
    participant.id,
    participant.display_name
  );

  if (!state) {
    return (
      <p className="text-center text-sm text-slate-600">Session not found.</p>
    );
  }

  if (state.session.status !== "ended") {
    return (
      <Card className="mx-auto max-w-md text-center">
        <CardContent className="p-8 space-y-4">
          <h1 className="text-xl font-extrabold text-slate-950">
            Quiz Still In Progress
          </h1>
          <p className="text-sm text-slate-600">
            Final results unlock when your teacher ends the session.
          </p>
          <Link href={`/play/${sessionId}`} className="inline-block">
            <Button>Return to Live Quiz</Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6 animate-zev-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Badge variant="default">
            <Trophy className="h-3.5 w-3.5" />
            Final Results
          </Badge>
          <h1 className="mt-2 text-2xl font-extrabold text-slate-950">
            {state.session.quiz_title}
          </h1>
        </div>
        <Link href="/join">
          <Button variant="outline">Join Another Quiz</Button>
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Final Leaderboard</CardTitle>
        </CardHeader>
        <CardContent>
          <LeaderboardView
            entries={state.leaderboard ?? []}
            highlightParticipantId={state.participant.id}
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function StudentResultsPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50/70 text-slate-950">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <ZevLogo showTagline />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-950"
          >
            <ArrowLeft className="h-4 w-4" />
            Home
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
        <Suspense
          fallback={
            <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          }
        >
          <StudentResultsContent params={params} />
        </Suspense>
      </main>
    </div>
  );
}
