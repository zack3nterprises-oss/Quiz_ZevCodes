import { NextResponse } from "next/server";
import { isSupabaseConfigured, isTeacherEmailAllowed } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type TeacherApiResult =
  | {
      ok: true;
      userId: string;
      email: string;
      supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
    }
  | {
      ok: false;
      response: NextResponse;
    };

/**
 * Verifies the caller is an authenticated Teacher inside API route handlers.
 */
export async function requireTeacherApi(): Promise<TeacherApiResult> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Supabase is not configured on the server." },
        { status: 503 }
      ),
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  if (!isTeacherEmailAllowed(user.email)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden: Only the authorized Zev++ teacher may access this endpoint." },
        { status: 403 }
      ),
    };
  }

  // Ensure teacher_profiles exists for FK integrity
  await supabase.from("teacher_profiles").upsert(
    {
      id: user.id,
      email: user.email ?? "",
      full_name:
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : "",
    },
    { onConflict: "id" }
  );

  return {
    ok: true,
    userId: user.id,
    email: user.email ?? "",
    supabase,
  };
}
