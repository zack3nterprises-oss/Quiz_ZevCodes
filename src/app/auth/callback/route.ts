import { NextResponse } from "next/server";
import { isSupabaseConfigured, isTeacherEmailAllowed } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/teacher";

  const safeNext =
    next.startsWith("/") && !next.startsWith("//") ? next : "/teacher";

  if (code && isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user || !isTeacherEmailAllowed(user.email)) {
        await supabase.auth.signOut();
        return NextResponse.redirect(
          `${origin}/teacher/login?error=unauthorized_teacher`
        );
      }

      // Ensure teacher_profiles exists for Google OAuth user
      const fullName =
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : typeof user.user_metadata?.name === "string"
            ? user.user_metadata.name
            : "";

      await supabase.from("teacher_profiles").upsert(
        {
          id: user.id,
          email: user.email ?? "",
          full_name: fullName,
        },
        { onConflict: "id" }
      );

      return NextResponse.redirect(`${origin}${safeNext}`);
    }
  }

  return NextResponse.redirect(
    `${origin}/teacher/login?error=auth_callback_failed`
  );
}
