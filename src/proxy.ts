import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  getPublicSupabaseEnv,
  isSupabaseConfigured,
  isTeacherEmailAllowed,
} from "@/lib/env";

function isPublicTeacherPath(pathname: string): boolean {
  return pathname === "/teacher/login" || pathname.startsWith("/teacher/login/");
}

/**
 * Next.js 16 Proxy guard:
 * - Refreshes Supabase Auth session cookies.
 * - Blocks unauthenticated access to `/teacher/*` pages and `/api/teacher/*` endpoints.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isTeacherPage = pathname === "/teacher" || pathname.startsWith("/teacher/");
  const isTeacherApi = pathname.startsWith("/api/teacher/");

  if (!isTeacherPage && !isTeacherApi) {
    return NextResponse.next();
  }

  if (!isSupabaseConfigured()) {
    if (isTeacherApi) {
      return NextResponse.json(
        { error: "Supabase environment variables are not configured." },
        { status: 503 }
      );
    }
    if (!isPublicTeacherPath(pathname)) {
      return NextResponse.redirect(new URL("/teacher/login", request.url));
    }
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });
  const { url, anonKey } = getPublicSupabaseEnv();

  const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    if (isTeacherApi) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!isPublicTeacherPath(pathname)) {
      const loginUrl = new URL("/teacher/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return response;
  }

  if (!isTeacherEmailAllowed(user.email)) {
    if (isTeacherApi) {
      return NextResponse.json(
        { error: "Forbidden: Only the authorized Zev++ teacher can access this API." },
        { status: 403 }
      );
    }
    if (!isPublicTeacherPath(pathname)) {
      const loginUrl = new URL("/teacher/login", request.url);
      loginUrl.searchParams.set("error", "unauthorized_teacher");
      return NextResponse.redirect(loginUrl);
    }
    return response;
  }

  if (isPublicTeacherPath(pathname)) {
    return NextResponse.redirect(new URL("/teacher", request.url));
  }

  return response;
}

export const config = {
  matcher: ["/teacher", "/teacher/:path*", "/api/teacher/:path*"],
};
