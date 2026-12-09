import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { readVerifiedGuestCookie } from "@/lib/security/guest-session";
import { buildStudentStatePayload } from "@/lib/sessions/server-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Quiz service is not configured yet." },
      { status: 503 }
    );
  }

  const { sessionId } = await context.params;
  if (!uuidSchema.safeParse(sessionId).success) {
    return NextResponse.json({ error: "Invalid session ID." }, { status: 400 });
  }

  const guest = await readVerifiedGuestCookie(sessionId);
  if (!guest) {
    return NextResponse.json(
      { error: "Session pass missing or expired. Please rejoin with the session code." },
      { status: 401 }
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
    return NextResponse.json(
      { error: "Participant record not found. Please rejoin." },
      { status: 401 }
    );
  }

  // Heartbeat connection status
  await admin
    .from("participants")
    .update({ is_connected: true, last_seen_at: new Date().toISOString() })
    .eq("id", participant.id);

  const payload = await buildStudentStatePayload(
    admin,
    sessionId,
    participant.id,
    participant.display_name
  );

  if (!payload) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }

  return NextResponse.json(payload);
}
