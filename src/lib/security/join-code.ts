import crypto from "node:crypto";
import QRCode from "qrcode";

// Unambiguous uppercase alphanumeric alphabet (excludes 0/O, 1/I/L)
const JOIN_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const JOIN_CODE_LENGTH = 6;

export function generateJoinCode(length = JOIN_CODE_LENGTH): string {
  const bytes = crypto.randomBytes(length);
  let code = "";
  for (let i = 0; i < length; i++) {
    code += JOIN_CODE_ALPHABET[bytes[i] % JOIN_CODE_ALPHABET.length];
  }
  return code;
}

export function normalizeJoinCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isValidJoinCodeFormat(code: string): boolean {
  return /^[A-Z0-9]{4,10}$/.test(code);
}

export async function generateJoinQrDataUrl(joinUrl: string): Promise<string> {
  return QRCode.toDataURL(joinUrl, {
    width: 320,
    margin: 2,
    color: {
      dark: "#0B1220",
      light: "#FFFFFF",
    },
  });
}
