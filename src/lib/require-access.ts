import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ACCESS_COOKIE, accessGranted } from "@/lib/access";

export async function rejectIfLocked() {
  const jar = await cookies();
  if (accessGranted(jar.get(ACCESS_COOKIE)?.value)) return null;
  return NextResponse.json({ error: "Enter the team access code." }, { status: 401 });
}
