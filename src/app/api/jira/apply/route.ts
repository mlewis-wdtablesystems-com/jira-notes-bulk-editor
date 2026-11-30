import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { applyUpdates } from "@/lib/jira";
import { isAdfDoc } from "@/lib/notes";
import { readSession, sessionCookieName } from "@/lib/session";
import { rejectIfLocked } from "@/lib/require-access";
import type { ApplyUpdate } from "@/lib/types";

function isUpdate(value: unknown): value is ApplyUpdate {
  if (!value || typeof value !== "object") return false;
  const update = value as ApplyUpdate;
  return (
    typeof update.key === "string" &&
    typeof update.fieldId === "string" &&
    (update.notesFormat === "plain" || update.notesFormat === "adf") &&
    typeof update.includeDescription === "boolean" &&
    typeof update.includeNotes === "boolean" &&
    typeof update.customerNotes === "string" &&
    (update.description == null ||
      typeof update.description === "string" ||
      isAdfDoc(update.description))
  );
}

export async function POST(request: Request) {
  const locked = await rejectIfLocked(request, { writes: true });
  if (locked) return locked;
  const jar = await cookies();
  const session = await readSession(jar.get(sessionCookieName())?.value);
  if (!session) {
    return NextResponse.json({ error: "Connect to Jira first." }, { status: 401 });
  }

  let body: { updates?: unknown[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "The save request was not valid JSON." }, { status: 400 });
  }

  const updates = (body.updates ?? []).filter(isUpdate);
  if (updates.length === 0) {
    return NextResponse.json({ error: "Nothing to save." }, { status: 400 });
  }
  if (updates.length > 100) {
    return NextResponse.json({ error: "Save at most 100 epics at a time." }, { status: 400 });
  }

  const results = await applyUpdates(
    { site: session.site, email: session.email, token: session.token },
    updates,
    new Set(session.fields.map((field) => field.id)),
  );
  return NextResponse.json({ results });
}
