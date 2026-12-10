import { NextResponse } from "next/server";
import { z } from "zod";
import { requireTeacherApi } from "@/lib/auth/api-teacher";
import { buildTeacherSessionSnapshot } from "@/lib/sessions/server-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const uuidSchema = z.string().uuid();

export async function GET(
  request: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { sessionId } = await context.params;
  if (!uuidSchema.safeParse(sessionId).success) {
    return NextResponse.json({ error: "Invalid session ID." }, { status: 400 });
  }

  const forwardedHost =
    request.headers.get("x-forwarded-host") || request.headers.get("host");
  const forwardedProto = request.headers.get("x-forwarded-proto") || "https";
  const origin = forwardedHost
    ? `${forwardedProto}://${forwardedHost}`
    : new URL(request.url).origin;
  const admin = createSupabaseAdminClient();
  const snapshot = await buildTeacherSessionSnapshot(
    admin,
    sessionId,
    auth.userId,
    origin
  );

  if (!snapshot) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }

  return NextResponse.json(snapshot);
}
