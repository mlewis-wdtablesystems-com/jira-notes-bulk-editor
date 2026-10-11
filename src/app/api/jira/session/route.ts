import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { JiraError, loadAccount } from "@/lib/jira";
import { DEFAULT_FIELD_NAME } from "@/lib/notes";
import { deleteSession, readSession, sessionCookieName } from "@/lib/session";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const fieldName = url.searchParams.get("fieldName")?.trim() || DEFAULT_FIELD_NAME;
  const jar = await cookies();
  const session = await readSession(jar.get(sessionCookieName())?.value);
  if (!session) {
    return NextResponse.json({ connected: false });
  }

  try {
    const account = await loadAccount(
      { site: session.site, email: session.email, token: session.token },
      fieldName,
    );
    session.fields = account.fields;
    session.displayName = account.displayName;
    return NextResponse.json({
      connected: true,
      displayName: account.displayName,
      email: account.email,
      site: account.site,
      projects: account.projects,
      fields: account.fields,
    });
  } catch (error) {
    const message =
      error instanceof JiraError ? error.message : "The saved Jira session could not be refreshed.";
    return NextResponse.json({ connected: true, stale: true, error: message, site: session.site });
  }
}

export async function DELETE() {
  const jar = await cookies();
  const id = jar.get(sessionCookieName())?.value;
  await deleteSession(id);
  const response = NextResponse.json({ connected: false });
  response.cookies.set(sessionCookieName(), "", { httpOnly: true, path: "/", maxAge: 0 });
  return response;
}
