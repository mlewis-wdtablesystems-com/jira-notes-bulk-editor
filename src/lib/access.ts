import { createHash, timingSafeEqual } from "node:crypto";

export const ACCESS_COOKIE = "wdts_notes_access";

export function requiredAccessCode() {
  const code = process.env.APP_ACCESS_CODE?.trim() ?? "";
  return code.length >= 4 ? code : null;
}

export function accessToken(code: string) {
  return createHash("sha256").update(`wdts-notes:${code}`).digest("hex");
}

export function accessGranted(cookie: string | undefined) {
  const expected = requiredAccessCode();
  if (!expected) return true;
  if (!cookie) return false;
  const actual = Buffer.from(cookie);
  const wanted = Buffer.from(accessToken(expected));
  return actual.length === wanted.length && timingSafeEqual(actual, wanted);
}

export function codeMatches(code: string) {
  const expected = requiredAccessCode();
  if (!expected) return true;
  const actual = Buffer.from(code);
  const wanted = Buffer.from(expected);
  return actual.length === wanted.length && timingSafeEqual(actual, wanted);
}
