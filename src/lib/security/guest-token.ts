import crypto from "node:crypto";
import { getGuestSessionSecret } from "../env.ts";

export interface GuestCookiePayload {
  sessionId: string;
  participantId: string;
  tokenHash: string;
  issuedAt: number;
}

export function guestCookieName(sessionId: string): string {
  const safeId = sessionId.replace(/[^a-zA-Z0-9_-]/g, "");
  return `zev_guest_${safeId}`;
}

export function generateGuestToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashGuestToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashGuestToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

function signPayload(encodedPayload: string): string {
  const secret = getGuestSessionSecret();
  return crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

export function createSignedGuestCookieValue(
  payload: GuestCookiePayload
): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}

export function verifySignedGuestCookieValue(
  cookieValue: string,
  expectedSessionId?: string
): GuestCookiePayload | null {
  if (!cookieValue || typeof cookieValue !== "string") return null;
  const parts = cookieValue.split(".");
  if (parts.length !== 2) return null;

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = signPayload(encoded);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");

  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as GuestCookiePayload;

    if (
      !parsed ||
      typeof parsed.sessionId !== "string" ||
      typeof parsed.participantId !== "string" ||
      typeof parsed.tokenHash !== "string"
    ) {
      return null;
    }

    if (expectedSessionId && parsed.sessionId !== expectedSessionId) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}
