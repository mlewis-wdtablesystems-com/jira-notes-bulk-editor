import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { JiraError, loadEpics } from "@/lib/jira";
import { readSession, sessionCookieName } from "@/lib/session";
import { rejectIfLocked } from "@/lib/require-access";

export async function POST(request: Request) {
  const locked = await rejectIfLocked(request);
  if (locked) return locked;
  const jar = await cookies();
  const session = await readSession(jar.get(sessionCookieName())?.value);
  if (!session) {
    return NextResponse.json({ error: "Connect to Jira first." }, { status: 401 });
  }

  let body: { projectKeys?: string[]; fieldIds?: string[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "The epic request was not valid JSON." }, { status: 400 });
  }

  const allowed = new Set(session.fields.map((field) => field.id));
  const requested = (body.fieldIds ?? session.fields.filter((field) => field.matched).map((field) => field.id))
    .filter((id) => allowed.has(id));

  try {
    const result = await loadEpics(
      { site: session.site, email: session.email, token: session.token },
      body.projectKeys ?? [],
      session.fields,
      requested,
    );
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof JiraError ? error.message : "Could not load epics from Jira.";
    const status = error instanceof JiraError && error.status >= 400 && error.status < 500 ? error.status : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
