/**
 * Centralized environment variable access for Zev++ Live Quiz.
 * Never exposes server-only secrets to browser bundles.
 */

export function normalizeSupabaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  return trimmed.replace(/\/(rest|auth|realtime|storage)\/v1$/i, "");
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  );
}

export function getPublicSupabaseEnv(): { url: string; anonKey: string } {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!rawUrl || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in environment."
    );
  }

  return { url: normalizeSupabaseUrl(rawUrl), anonKey };
}

export function getServiceRoleSupabaseEnv(): {
  url: string;
  serviceRoleKey: string;
} {
  if (typeof window !== "undefined") {
    throw new Error(
      "Security violation: getServiceRoleSupabaseEnv must never run in the browser."
    );
  }

  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!rawUrl || !serviceRoleKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in server environment."
    );
  }

  return { url: normalizeSupabaseUrl(rawUrl), serviceRoleKey };
}

export function getGuestSessionSecret(): string {
  if (typeof window !== "undefined") {
    throw new Error(
      "Security violation: getGuestSessionSecret must never run in the browser."
    );
  }

  const secret = process.env.GUEST_SESSION_SECRET?.trim();
  if (secret && secret.length >= 16) {
    return secret;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Missing GUEST_SESSION_SECRET (must be at least 16 characters in production)."
    );
  }

  // Local development / unit-test fallback only (never used in production).
  return "zev-local-dev-guest-secret-change-in-production";
}

export function getAllowedTeacherEmails(): string[] | null {
  if (typeof window !== "undefined") {
    throw new Error(
      "Security violation: getAllowedTeacherEmails must never run in the browser."
    );
  }
  const raw = process.env.ADMIN_TEACHER_EMAIL?.trim();
  if (!raw) return null;
  const list = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.length > 0 ? list : null;
}

export function isTeacherEmailAllowed(email?: string | null): boolean {
  const allowed = getAllowedTeacherEmails();
  if (!allowed) return true;
  if (!email) return false;
  return allowed.includes(email.trim().toLowerCase());
}

function isVercelPreviewUrl(url: string): boolean {
  try {
    const hostname = new URL(url).hostname;
    // Vercel preview deployment URLs include `<project>-<9char>-<team>.vercel.app`
    return /-[a-z0-9]{9}-[a-z0-9-]+\.vercel\.app$/i.test(hostname);
  } catch {
    return false;
  }
}

function extractOrigin(raw: string | undefined): string {
  const trimmed = raw?.trim();
  if (!trimmed) return "";
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/+$/, "");
  }
}

export function getAppBaseUrl(requestOrigin?: string): string {
  const cleanOrigin = extractOrigin(requestOrigin);
  if (cleanOrigin && !isVercelPreviewUrl(cleanOrigin)) {
    return cleanOrigin;
  }

  const vercelProdHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProdHost) {
    return `https://${vercelProdHost.replace(/^https?:\/\//i, "").replace(/\/.*$/, "")}`;
  }

  const configured = extractOrigin(process.env.NEXT_PUBLIC_APP_URL);
  if (configured && !isVercelPreviewUrl(configured)) {
    return configured;
  }

  if (cleanOrigin) {
    return cleanOrigin;
  }
  if (configured) {
    return configured;
  }
  return "http://localhost:3000";
}
