import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { broadcastSessionEvent } from "@/lib/realtime/broadcast";
import { readVerifiedGuestCookie } from "@/lib/security/guest-session";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const uuidSchema = z.string().uuid();

const monitoringSchema = z.object({
  eventType: z.enum(["tab_hidden", "tab_visible"]),
  questionId: z.string().uuid().nullable().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ recorded: false }, { status: 503 });
  }

  const { sessionId } = await context.params;
  if (!uuidSchema.safeParse(sessionId).success) {
    return NextResponse.json({ error: "Invalid session ID." }, { status: 400 });
  }

  const guest = await readVerifiedGuestCookie(sessionId);
  if (!guest) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit(`monitor:${guest.participantId}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ recorded: false }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = monitoringSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid monitoring payload." },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();

  const [{ data: participant }, { data: session }] = await Promise.all([
    admin
      .from("participants")
      .select("id, display_name")
      .eq("id", guest.participantId)
      .eq("session_id", sessionId)
      .eq("token_hash", guest.tokenHash)
      .maybeSingle(),
    admin
      .from("quiz_sessions")
      .select("id, status, anti_cheat_enabled, current_question_id")
      .eq("id", sessionId)
      .maybeSingle(),
  ]);

  if (!participant || !session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Only record when anti_cheat_enabled is true and session is actively running
  if (!session.anti_cheat_enabled || session.status !== "active") {
    return NextResponse.json({ recorded: false });
  }

  const { error } = await admin.from("monitoring_events").insert({
    session_id: sessionId,
    participant_id: participant.id,
    question_id: parsed.data.questionId ?? session.current_question_id,
    event_type: parsed.data.eventType,
    occurred_at: new Date().toISOString(),
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await broadcastSessionEvent(sessionId, "monitoring_recorded", {
    participantId: participant.id,
    displayName: participant.display_name,
    eventType: parsed.data.eventType,
  });

  return NextResponse.json({ recorded: true });
}
