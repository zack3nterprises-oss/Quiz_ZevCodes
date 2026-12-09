import { cookies } from "next/headers";
import {
  guestCookieName,
  verifySignedGuestCookieValue,
  type GuestCookiePayload,
} from "@/lib/security/guest-token";

export async function readVerifiedGuestCookie(
  sessionId: string
): Promise<GuestCookiePayload | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(guestCookieName(sessionId))?.value;
  if (!raw) return null;
  return verifySignedGuestCookieValue(raw, sessionId);
}
