import { redirect } from "next/navigation";
import { isSupabaseConfigured, isTeacherEmailAllowed } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { TeacherProfile } from "@/types/database";

export interface AuthenticatedTeacher {
  userId: string;
  email: string;
  profile: TeacherProfile;
}

export type TeacherLookupResult =
  | { status: "authenticated"; teacher: AuthenticatedTeacher }
  | { status: "unauthenticated" }
  | { status: "forbidden"; message: string }
  | { status: "db_error"; message: string };

/**
 * Reads and verifies the current authenticated teacher via Supabase Auth.
 * Enforces single-teacher restriction when ADMIN_TEACHER_EMAIL is configured,
 * and distinguishes unauthenticated users from database errors to avoid loops.
 */
export async function getTeacherAuthState(): Promise<TeacherLookupResult> {
  if (!isSupabaseConfigured()) {
    return { status: "unauthenticated" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { status: "unauthenticated" };
  }

  if (!isTeacherEmailAllowed(user.email)) {
    return {
      status: "forbidden",
      message:
        "Access denied: Only the authorized Zev++ teacher account can open the Teacher Portal.",
    };
  }

  const { data: existingProfile, error: selectError } = await supabase
    .from("teacher_profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (selectError) {
    return {
      status: "db_error",
      message: `Database error reading teacher profile: ${selectError.message}. Run supabase/migrations/0002_grant_permissions.sql in Supabase SQL Editor.`,
    };
  }

  if (existingProfile) {
    return {
      status: "authenticated",
      teacher: {
        userId: user.id,
        email: user.email ?? existingProfile.email,
        profile: existingProfile as TeacherProfile,
      },
    };
  }

  // Ensure teacher_profiles row exists even if user signed up before migration ran.
  const fullName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : "";

  const { data: createdProfile, error: upsertError } = await supabase
    .from("teacher_profiles")
    .upsert(
      {
        id: user.id,
        email: user.email ?? "",
        full_name: fullName,
      },
      { onConflict: "id" }
    )
    .select("*")
    .single();

  if (upsertError || !createdProfile) {
    return {
      status: "db_error",
      message: `Database error creating teacher profile: ${upsertError?.message ?? "Unknown error"}. Run supabase/migrations/0002_grant_permissions.sql in Supabase SQL Editor.`,
    };
  }

  return {
    status: "authenticated",
    teacher: {
      userId: user.id,
      email: user.email ?? "",
      profile: createdProfile as TeacherProfile,
    },
  };
}

export async function getTeacherOrNull(): Promise<AuthenticatedTeacher | null> {
  const res = await getTeacherAuthState();
  return res.status === "authenticated" ? res.teacher : null;
}

/**
 * Server Component guard for protected teacher pages.
 */
export async function requireTeacherPage(): Promise<AuthenticatedTeacher> {
  const res = await getTeacherAuthState();
  if (res.status === "unauthenticated") {
    redirect("/teacher/login");
  }
  if (res.status === "forbidden" || res.status === "db_error") {
    throw new Error(res.message);
  }
  return res.teacher;
}
