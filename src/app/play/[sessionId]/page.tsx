import { Suspense } from "react";
import { StudentPlayClient } from "@/components/student/student-play-client";
import { isSupabaseConfigured } from "@/lib/env";
import { readVerifiedGuestCookie } from "@/lib/security/guest-session";
import { buildStudentStatePayload } from "@/lib/sessions/server-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

async function StudentPlayContent({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const configured = isSupabaseConfigured();
  if (!configured) {
    return (
      <StudentPlayClient
        sessionId={sessionId}
        initialState={null}
        initialError="Quiz service is not configured yet."
        supabaseConfigured={false}
      />
    );
  }

  const guest = await readVerifiedGuestCookie(sessionId);
  if (!guest) {
    return (
      <StudentPlayClient
        sessionId={sessionId}
        initialState={null}
        initialError="Your session pass was not found. Join with your session code to enter."
        supabaseConfigured={configured}
      />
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
      <StudentPlayClient
        sessionId={sessionId}
        initialState={null}
        initialError="Participant record not found. Please rejoin with the session code."
        supabaseConfigured={configured}
      />
    );
  }

  const state = await buildStudentStatePayload(
    admin,
    sessionId,
    participant.id,
    participant.display_name
  );

  return (
    <StudentPlayClient
      sessionId={sessionId}
      initialState={state}
      initialError={state ? null : "Quiz session not found."}
      supabaseConfigured={configured}
    />
  );
}

export default function StudentPlayPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50">
          <div className="h-64 w-full max-w-xl animate-pulse rounded-2xl border border-slate-200 bg-white mx-4" />
        </div>
      }
    >
      <StudentPlayContent params={params} />
    </Suspense>
  );
}
