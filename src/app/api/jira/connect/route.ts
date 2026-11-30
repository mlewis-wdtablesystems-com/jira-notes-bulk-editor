import { NextResponse } from "next/server";
import { JiraError, loadAccount } from "@/lib/jira";
import { DEFAULT_FIELD_NAME, DEFAULT_SITE, normalizeSite } from "@/lib/notes";
import { createSession, sessionCookieName } from "@/lib/session";
import { rejectIfLocked } from "@/lib/require-access";

export async function POST(request: Request) {
  const locked = await rejectIfLocked(request);
  if (locked) return locked;
  let body: { site?: string; email?: string; token?: string; fieldName?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "The connection request was not valid JSON." }, { status: 400 });
  }

  const email = body.email?.trim() ?? "";
  const token = body.token?.trim() ?? "";
  const fieldName = body.fieldName?.trim() || DEFAULT_FIELD_NAME;
  if (!email.includes("@") || token.length < 8) {
    return NextResponse.json(
      { error: "Enter the Atlassian account email and an API token." },
      { status: 400 },
    );
  }

  let site = DEFAULT_SITE;
  try {
    site = normalizeSite(body.site?.trim() || DEFAULT_SITE);
  } catch (error) {
    const message = error instanceof Error ? error.message : "That Jira site URL is not usable.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  try {
    const account = await loadAccount({ site, email, token }, fieldName);
    const session = await createSession({
      site,
      email,
      token,
      displayName: account.displayName,
      fields: account.fields,
    });
    const response = NextResponse.json({
      displayName: account.displayName,
      email: account.email,
      site: account.site,
      projects: account.projects,
      fields: account.fields,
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
          ? "Jira rejected that email or API token."
          : error.message
        : "Could not reach Jira.";
    const status = error instanceof JiraError && error.status >= 400 && error.status < 500 ? error.status : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
