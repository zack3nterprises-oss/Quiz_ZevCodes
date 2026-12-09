import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { broadcastSessionEvent } from "@/lib/realtime/broadcast";
import { readVerifiedGuestCookie } from "@/lib/security/guest-session";
import {
  createSignedGuestCookieValue,
  generateGuestToken,
  guestCookieName,
} from "@/lib/security/guest-token";
import {
  isValidJoinCodeFormat,
  normalizeJoinCode,
} from "@/lib/security/join-code";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { reconcileSessionClock } from "@/lib/sessions/server-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { QuizSession } from "@/types/database";

const joinSchema = z.object({
  code: z.string().min(1, "Session code is required."),
  displayName: z
    .string()
    .trim()
    .min(1, "Enter your display name.")
    .max(40, "Display name must be 40 characters or fewer.")
    .optional(),
});

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Quiz service is not configured yet." },
      { status: 503 }
    );
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`join:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many join attempts. Please wait a minute and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = joinSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid join request." },
      { status: 400 }
    );
  }

  const code = normalizeJoinCode(parsed.data.code);
  if (!isValidJoinCodeFormat(code)) {
    return NextResponse.json(
      { error: "Enter a valid session code." },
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
      { error: "Invalid joining code. Double-check with your teacher." },
      { status: 404 }
    );
  }

  const session = await reconcileSessionClock(admin, rawSession as QuizSession);

  if (session.status === "ended" || session.status === "expired") {
    return NextResponse.json(
      { error: `This quiz session has ${session.status} and is no longer accepting participants.` },
      { status: 410 }
    );
  }

  // Reconnect existing participant seamlessly if valid guest cookie is present
  const existingCookie = await readVerifiedGuestCookie(session.id);
  if (existingCookie) {
    const { data: existingP } = await admin
      .from("participants")
      .select("id, display_name")
      .eq("id", existingCookie.participantId)
      .eq("session_id", session.id)
      .eq("token_hash", existingCookie.tokenHash)
      .maybeSingle();

    if (existingP) {
      await admin
        .from("participants")
        .update({ is_connected: true, last_seen_at: new Date().toISOString() })
        .eq("id", existingP.id);

      return NextResponse.json({
        sessionId: session.id,
        participantId: existingP.id,
        displayName: existingP.display_name,
        reconnected: true,
      });
    }
  }

  const displayName = parsed.data.displayName?.trim() ?? "";
  if (!displayName) {
    return NextResponse.json(
      { error: "Please enter a display name." },
      { status: 400 }
    );
  }

  const normalizedName = displayName.toLowerCase().replace(/\s+/g, " ");
  const { tokenHash } = generateGuestToken();

  const { data: participant, error: insertError } = await admin
    .from("participants")
    .insert({
      session_id: session.id,
      display_name: displayName,
      normalized_name: normalizedName,
      token_hash: tokenHash,
      is_connected: true,
    })
    .select("id, display_name")
    .single();

  if (insertError) {
    if (insertError.code === "23505") {
      return NextResponse.json(
        {
          error:
            "That display name is already taken in this session. Please choose another name.",
        },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: insertError.message },
      { status: 500 }
    );
  }

  // Initialize session_results row for the participant
  const { count: qCount } = await admin
    .from("questions")
    .select("id", { count: "exact", head: true })
    .eq("quiz_id", session.quiz_id);

  await admin.from("session_results").upsert(
    {
      session_id: session.id,
      participant_id: participant.id,
      total_score: 0,
      correct_count: 0,
      incorrect_count: 0,
      unanswered_count: qCount ?? 0,
      total_response_time_ms: 0,
    },
    { onConflict: "session_id,participant_id" }
  );

  const cookieValue = createSignedGuestCookieValue({
    sessionId: session.id,
    participantId: participant.id,
    tokenHash,
    issuedAt: Date.now(),
  });

  await broadcastSessionEvent(session.id, "participant_joined", {
    participantId: participant.id,
    displayName: participant.display_name,
  });

  const response = NextResponse.json(
    {
      sessionId: session.id,
      participantId: participant.id,
      displayName: participant.display_name,
      reconnected: false,
    },
    { status: 201 }
  );

  response.cookies.set(guestCookieName(session.id), cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });

  return response;
}
