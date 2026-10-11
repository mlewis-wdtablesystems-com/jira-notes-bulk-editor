import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FieldOption } from "@/lib/types";

export type Session = {
  id: string;
  site: string;
  email: string;
  token: string;
  displayName: string;
  fields: FieldOption[];
  createdAt: number;
};

const COOKIE = "wdts_notes_session";
const FILE = path.join(process.cwd(), ".data", "sessions.json");

const globalStore = globalThis as unknown as { __wdtsNoteSessions?: Map<string, Session> };
const sessions = globalStore.__wdtsNoteSessions ?? new Map<string, Session>();
globalStore.__wdtsNoteSessions = sessions;

let loaded = false;

async function hydrate() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await readFile(FILE, "utf8");
    const parsed = JSON.parse(raw) as Session[];
    for (const session of parsed) {
      if (session?.id && session.token) sessions.set(session.id, session);
    }
  } catch {
    // First run has no session file.
  }
}

async function persist() {
  await mkdir(path.dirname(FILE), { recursive: true });
  const payload = JSON.stringify([...sessions.values()]);
  await writeFile(FILE, payload, { mode: 0o600 });
}

export async function createSession(input: Omit<Session, "id" | "createdAt">) {
  await hydrate();
  const session: Session = { ...input, id: randomUUID(), createdAt: Date.now() };
  sessions.set(session.id, session);
  await persist();
  return session;
}

export async function readSession(id: string | undefined) {
  await hydrate();
  if (!id) return null;
  return sessions.get(id) ?? null;
}

export async function deleteSession(id: string | undefined) {
  await hydrate();
  if (!id) return;
  sessions.delete(id);
  await persist();
}

export function sessionCookieName() {
  return COOKIE;
}
