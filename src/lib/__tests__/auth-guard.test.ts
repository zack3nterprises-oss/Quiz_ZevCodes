import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  getAppBaseUrl,
  getGuestSessionSecret,
  getServiceRoleSupabaseEnv,
  isSupabaseConfigured,
  normalizeSupabaseUrl,
} from "../env.ts";

describe("Environment & Teacher Auth Guard", () => {
  it("reports Supabase unconfigured when env vars are missing", () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    assert.equal(isSupabaseConfigured(), false);

    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevKey;
  });

  it("throws when service role env vars are requested but missing", () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevSvc = process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    assert.throws(() => getServiceRoleSupabaseEnv(), /Missing NEXT_PUBLIC_SUPABASE_URL/);

    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevSvc !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevSvc;
  });

  it("enforces strong GUEST_SESSION_SECRET in production", () => {
    const prevEnv = process.env.NODE_ENV;
    const prevSecret = process.env.GUEST_SESSION_SECRET;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.GUEST_SESSION_SECRET = "too-short";

    assert.throws(() => getGuestSessionSecret(), /Missing GUEST_SESSION_SECRET/);

    process.env.GUEST_SESSION_SECRET = "a-very-strong-secret-key-over-16-chars";
    assert.equal(
      getGuestSessionSecret(),
      "a-very-strong-secret-key-over-16-chars"
    );

    (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
    if (prevSecret !== undefined) process.env.GUEST_SESSION_SECRET = prevSecret;
    else delete process.env.GUEST_SESSION_SECRET;
  });

  it("normalizes Supabase project URLs if /rest/v1 was accidentally appended", () => {
    assert.equal(
      normalizeSupabaseUrl("https://demo.supabase.co/rest/v1/"),
      "https://demo.supabase.co"
    );
    assert.equal(
      normalizeSupabaseUrl("https://demo.supabase.co/"),
      "https://demo.supabase.co"
    );
  });

  it("normalizes app base URL cleanly and avoids Vercel preview URLs", () => {
    const prev = process.env.NEXT_PUBLIC_APP_URL;
    const prevVercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    process.env.NEXT_PUBLIC_APP_URL = "https://quiz.zevcodes.com/";
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    assert.equal(getAppBaseUrl(), "https://quiz.zevcodes.com");

    // Never return a protected Vercel preview URL if clean production URL or origin exists
    process.env.NEXT_PUBLIC_APP_URL =
      "https://quizzevcodes-ikcxakggy-zack3nterprises-7071.vercel.app";
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "quizzevcodes.vercel.app";
    assert.equal(getAppBaseUrl(), "https://quizzevcodes.vercel.app");
    assert.equal(
      getAppBaseUrl("https://quizzevcodes.vercel.app"),
      "https://quizzevcodes.vercel.app"
    );

    if (prev !== undefined) process.env.NEXT_PUBLIC_APP_URL = prev;
    else delete process.env.NEXT_PUBLIC_APP_URL;
    if (prevVercel !== undefined)
      process.env.VERCEL_PROJECT_PRODUCTION_URL = prevVercel;
    else delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
  });

  it("protects /teacher/* and /api/teacher/* in src/proxy.ts", () => {
    const proxySource = fs.readFileSync(
      path.resolve(process.cwd(), "src/proxy.ts"),
      "utf8"
    );
    assert.ok(proxySource.includes('"/teacher/:path*"'));
    assert.ok(proxySource.includes('"/api/teacher/:path*"'));
    assert.ok(proxySource.includes("status: 401"));
    assert.ok(proxySource.includes("/teacher/login"));
  });
});
