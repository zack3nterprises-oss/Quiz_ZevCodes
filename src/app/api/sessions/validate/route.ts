import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { readVerifiedGuestCookie } from "@/lib/security/guest-session";
import {
  isValidJoinCodeFormat,
  normalizeJoinCode,
} from "@/lib/security/join-code";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { reconcileSessionClock } from "@/lib/sessions/server-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { QuizSession } from "@/types/database";

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Quiz service is not configured yet." },
      { status: 503 }
    );
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`validate:${ip}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many code checks. Please wait a moment and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  const rawCode = new URL(request.url).searchParams.get("code") ?? "";
  const code = normalizeJoinCode(rawCode);

  if (!isValidJoinCodeFormat(code)) {
    return NextResponse.json(
      { error: "Enter a valid session code (4–10 letters/numbers)." },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: rawSession } = await admin
    .from("quiz_sessions")
    .select("*")
    .eq("join_code", code)
    .maybeSingle();

  if (!rawSession) {
    return NextResponse.json(
      { error: "No live session found with that code." },
      { status: 404 }
    );
  }

  const session = await reconcileSessionClock(admin, rawSession as QuizSession);

  if (session.status === "ended" || session.status === "expired") {
    return NextResponse.json(
      { error: `This session has ${session.status}.` },
      { status: 410 }
    );
  }

  const { data: quiz } = await admin
    .from("quizzes")
    .select("title")
    .eq("id", session.quiz_id)
    .single();

  // Check if this browser already has an active guest session for this session
  let existingParticipantName: string | null = null;
  const cookie = await readVerifiedGuestCookie(session.id);
  if (cookie) {
    const { data: existingP } = await admin
      .from("participants")
      .select("display_name")
      .eq("id", cookie.participantId)
      .eq("session_id", session.id)
      .eq("token_hash", cookie.tokenHash)
      .maybeSingle();
    if (existingP) {
      existingParticipantName = existingP.display_name;
    }
  }

  return NextResponse.json({
    sessionId: session.id,
    joinCode: session.join_code,
    quizTitle: quiz?.title ?? "Zev++ Live Quiz",
    status: session.status,
    antiCheatEnabled: session.anti_cheat_enabled,
    existingParticipantName,
  });
}
