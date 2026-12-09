import { Suspense } from "react";
import { notFound } from "next/navigation";
import { LiveSessionClient } from "@/components/teacher/live-session-client";
import { TeacherShell } from "@/components/teacher/teacher-shell";
import { requireTeacherPage } from "@/lib/auth/teacher";
import { isSupabaseConfigured } from "@/lib/env";
import { buildTeacherSessionSnapshot } from "@/lib/sessions/server-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

async function TeacherLiveSessionContent({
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

  return (
    <TeacherShell
      teacherName={teacher.profile.full_name}
      teacherEmail={teacher.email}
    >
      <LiveSessionClient
        initialSnapshot={snapshot}
        supabaseConfigured={isSupabaseConfigured()}
      />
    </TeacherShell>
  );
}

export default function TeacherLiveSessionPage({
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
      <TeacherLiveSessionContent params={params} />
    </Suspense>
  );
}
