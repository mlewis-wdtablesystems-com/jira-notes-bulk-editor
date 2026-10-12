import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ACCESS_COOKIE, accessGranted, accessToken, codeMatches, requiredAccessCode } from "@/lib/access";

export async function GET() {
  const jar = await cookies();
  const required = requiredAccessCode() != null;
  return NextResponse.json({
    required,
    granted: accessGranted(jar.get(ACCESS_COOKIE)?.value),
  });
}

export async function POST(request: Request) {
  const expected = requiredAccessCode();
  if (!expected) return NextResponse.json({ granted: true, required: false });

  let body: { code?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter the team access code." }, { status: 400 });
  }

  if (!codeMatches(body.code ?? "")) {
    return NextResponse.json({ error: "That access code is not recognized." }, { status: 401 });
  }

  const response = NextResponse.json({ granted: true, required: true });
  response.cookies.set(ACCESS_COOKIE, accessToken(expected), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}
