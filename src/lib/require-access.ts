import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireIdentity } from "../../cursor/identity";
import { ACCESS_COOKIE, accessGranted } from "@/lib/access";

export async function rejectIfLocked(request: Request, options?: { writes?: boolean }) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (options?.writes && identity.stage === "preview") {
    return NextResponse.json(
      { error: "This preview can load the sheet. Save notes from the published app." },
      { status: 403 },
    );
  }
  const jar = await cookies();
  if (accessGranted(jar.get(ACCESS_COOKIE)?.value)) return null;
  return NextResponse.json({ error: "Enter the team access code." }, { status: 401 });
}
