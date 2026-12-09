import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type SessionBroadcastEvent =
  | "session_updated"
  | "participant_joined"
  | "answer_received"
  | "monitoring_recorded";

export function sessionChannelName(sessionId: string): string {
  return `zev-session:${sessionId}`;
}

/**
 * Broadcasts a sanitized real-time notification to all clients subscribed to a session.
 * Never includes private tokens or unreleased correct answers.
 */
export async function broadcastSessionEvent(
  sessionId: string,
  event: SessionBroadcastEvent,
  payload: Record<string, unknown> = {}
): Promise<void> {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return;
  }

  try {
    const admin = createSupabaseAdminClient();
    const channel = admin.channel(sessionChannelName(sessionId));
    await channel.httpSend(event, {
      sessionId,
      timestamp: new Date().toISOString(),
      ...payload,
    });
    await admin.removeChannel(channel);
  } catch {
    // Non-fatal: clients also reconcile via authoritative state fetch
  }
}
