import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { JiraError, loadAccount } from "@/lib/jira";
import { DEFAULT_FIELD_NAME } from "@/lib/notes";
import { serverCredentials } from "@/lib/server-credentials";
import { createSession, deleteSession, readSession, sessionCookieName } from "@/lib/session";
import { rejectIfLocked } from "@/lib/require-access";

function formDefaults() {
  const credentials = serverCredentials();
  if (!credentials) return {};
  return {
    formEmail: credentials.email,
    formToken: credentials.token,
    formSite: credentials.site,
  };
}

export async function GET(request: Request) {
  const locked = await rejectIfLocked();
  if (locked) return locked;
  const url = new URL(request.url);
  const fieldName = url.searchParams.get("fieldName")?.trim() || DEFAULT_FIELD_NAME;
  const jar = await cookies();
  let session = await readSession(jar.get(sessionCookieName())?.value);
  if (!session) {
    const credentials = serverCredentials();
    if (!credentials) return NextResponse.json({ connected: false, ...formDefaults() });
    try {
      const account = await loadAccount(credentials, fieldName);
      session = await createSession({
        site: credentials.site,
        email: credentials.email,
        token: credentials.token,
        displayName: account.displayName,
        fields: account.fields,
      });
      const response = NextResponse.json({
        connected: true,
        displayName: account.displayName,
        email: account.email,
        site: account.site,
        projects: account.projects,
        fields: account.fields,
        ...formDefaults(),
      });
      response.cookies.set(sessionCookieName(), session.id, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 12,
      });
      return response;
    } catch (error) {
      const message =
        error instanceof JiraError
          ? error.status === 401 || error.status === 403
            ? "Jira rejected the server API token."
            : error.message
          : "Could not reach Jira with the server API token.";
      return NextResponse.json({ connected: false, error: message, ...formDefaults() });
    }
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
      ...formDefaults(),
    });
  } catch (error) {
    const message =
      error instanceof JiraError ? error.message : "The saved Jira session could not be refreshed.";
    return NextResponse.json({
      connected: true,
      stale: true,
      error: message,
      site: session.site,
      ...formDefaults(),
    });
  }
}

export async function DELETE() {
  const locked = await rejectIfLocked();
  if (locked) return locked;
  const jar = await cookies();
  const id = jar.get(sessionCookieName())?.value;
  await deleteSession(id);
  const response = NextResponse.json({ connected: false, ...formDefaults() });
  response.cookies.set(sessionCookieName(), "", { httpOnly: true, path: "/", maxAge: 0 });
  return response;
}
