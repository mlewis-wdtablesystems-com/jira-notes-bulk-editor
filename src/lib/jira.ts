import {
  assertIssueKey,
  assertProjectKey,
  fieldNameMatches,
  richToPlain,
  workspaceKind,
} from "@/lib/notes";
import type { ApplyResult, ApplyUpdate, FieldOption, ProjectOption } from "@/lib/types";

export class JiraError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type JiraField = {
  id: string;
  name: string;
  custom?: boolean;
  schema?: { type?: string; custom?: string; items?: string };
  scope?: { type?: string; project?: { id: string } };
};

type JiraProject = {
  id: string;
  key: string;
  name: string;
};

type JiraIssue = {
  id: string;
  key: string;
  fields: Record<string, unknown> & {
    summary?: string;
    description?: unknown;
    status?: { name?: string; statusCategory?: { key?: string } };
    priority?: { name?: string };
    project?: { id?: string; key?: string; name?: string };
  };
};

export type JiraAuth = {
  site: string;
  email: string;
  token: string;
};

async function jiraError(response: Response) {
  const text = await response.text();
  try {
    const body = JSON.parse(text) as {
      errorMessages?: string[];
      errors?: Record<string, string>;
      message?: string;
    };
    const parts = [
      ...(body.errorMessages ?? []),
      ...Object.values(body.errors ?? {}),
      body.message,
    ].filter((part): part is string => Boolean(part));
    if (parts.length > 0) return parts.join(" ");
  } catch {
    // Jira sometimes returns HTML on gateway errors.
  }
  const trimmed = text.replace(/\s+/g, " ").trim();
  return trimmed.slice(0, 280) || `Jira returned ${response.status}`;
}

async function jiraFetch(auth: JiraAuth, path: string, init?: RequestInit) {
  const response = await fetch(new URL(path, auth.site), {
    ...init,
    headers: {
      Authorization: `Basic ${Buffer.from(`${auth.email}:${auth.token}`).toString("base64")}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      ...init?.headers,
    },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new JiraError(await jiraError(response), response.status);
  }
  if (response.status === 204) return null;
  return response.json();
}

function fieldFormat(schema: JiraField["schema"]): "plain" | "adf" {
  const custom = schema?.custom ?? "";
  const type = schema?.type ?? "";
  if (
    type === "string" ||
    type === "number" ||
    custom.includes("textarea") ||
    custom.includes("textfield") ||
    custom.includes(":text")
  ) {
    return "plain";
  }
  return "adf";
}

function isTextField(field: JiraField) {
  if (!field.custom || !field.schema || field.schema.items) return false;
  const type = field.schema.type ?? "";
  const custom = field.schema.custom ?? "";
  return (
    type === "string" ||
    custom.includes("textarea") ||
    custom.includes("textfield")
  );
}

export async function loadAccount(auth: JiraAuth, fieldName: string) {
  const myself = (await jiraFetch(auth, "/rest/api/3/myself")) as {
    displayName?: string;
    emailAddress?: string;
  };
  const rawFields = (await jiraFetch(auth, "/rest/api/3/field")) as JiraField[];
  const projects = await loadProjects(auth);
  const projectNames = new Map(projects.map((project) => [project.id, project.name]));

  const fields: FieldOption[] = rawFields
    .filter((field) => fieldNameMatches(field.name, fieldName) || isTextField(field))
    .map((field) => {
      const projectId = field.scope?.project?.id ?? null;
      return {
        id: field.id,
        name: field.name,
        projectId,
        projectName: projectId ? (projectNames.get(projectId) ?? null) : null,
        format: fieldFormat(field.schema),
        matched: fieldNameMatches(field.name, fieldName),
      };
    })
    .sort((a, b) => Number(b.matched) - Number(a.matched) || a.name.localeCompare(b.name));

  return {
    displayName: myself.displayName || auth.email,
    email: myself.emailAddress || auth.email,
    site: auth.site,
    projects,
    fields,
  };
}

async function loadProjects(auth: JiraAuth): Promise<ProjectOption[]> {
  const projects: ProjectOption[] = [];
  let startAt = 0;
  for (let page = 0; page < 8; page += 1) {
    const data = (await jiraFetch(
      auth,
      `/rest/api/3/project/search?maxResults=50&startAt=${startAt}&orderBy=name`,
    )) as { values?: JiraProject[]; isLast?: boolean };
    const values = data.values ?? [];
    for (const project of values) {
      const kind = workspaceKind(project.name);
      projects.push({
        id: project.id,
        key: project.key,
        name: project.name,
        suggested: kind !== null,
        kind,
      });
    }
    startAt += values.length;
    if (data.isLast || values.length === 0) break;
  }
  return projects;
}

async function searchIssues(auth: JiraAuth, jql: string, fieldIds: string[]) {
  const issues: JiraIssue[] = [];
  let nextPageToken: string | undefined;
  const fields = ["summary", "status", "priority", "description", "project", "issuetype", ...fieldIds];

  for (let page = 0; page < 20; page += 1) {
    const body: Record<string, unknown> = { jql, maxResults: 100, fields };
    if (nextPageToken) body.nextPageToken = nextPageToken;
    const data = (await jiraFetch(auth, "/rest/api/3/search/jql", {
      method: "POST",
      body: JSON.stringify(body),
    })) as {
      issues?: JiraIssue[];
      nextPageToken?: string;
      isLast?: boolean;
    };
    const batch = data.issues ?? [];
    issues.push(...batch);
    if (data.isLast || !data.nextPageToken || batch.length === 0) break;
    nextPageToken = data.nextPageToken;
  }
  return issues;
}

function pickField(
  issue: JiraIssue,
  fields: FieldOption[],
  requestedIds: string[],
) {
  const projectId = issue.fields.project?.id;
  const applicable = fields.filter(
    (field) =>
      requestedIds.includes(field.id) &&
      (field.projectId == null || field.projectId === projectId),
  );
  const scoped = applicable.filter((field) => field.projectId === projectId);
  const pool = scoped.length > 0 ? scoped : applicable.filter((field) => field.projectId == null);
  const candidates = pool.length > 0 ? pool : applicable;
  const withValue = candidates.find((field) => richToPlain(issue.fields[field.id]).trim().length > 0);
  return withValue ?? candidates[0] ?? null;
}

export async function loadEpics(
  auth: JiraAuth,
  projectKeys: string[],
  fields: FieldOption[],
  requestedFieldIds: string[],
) {
  const keys = [...new Set(projectKeys)];
  if (keys.length === 0) throw new JiraError("Pick at least one workspace.", 400);
  keys.forEach(assertProjectKey);
  const fieldIds = requestedFieldIds.filter((id) => fields.some((field) => field.id === id));
  if (fieldIds.length === 0) {
    throw new JiraError("Pick the Customer Notes field before loading epics.", 400);
  }

  const projectList = keys.join(", ");
  let usedJql = `project in (${projectList}) AND issuetype = Epic ORDER BY updated DESC`;
  let issues = await searchIssues(auth, usedJql, fieldIds);
  if (issues.length === 0) {
    usedJql = `project in (${projectList}) AND hierarchyLevel = 1 ORDER BY updated DESC`;
    issues = await searchIssues(auth, usedJql, fieldIds);
  }

  return {
    usedJql,
    epics: issues.map((issue) => {
      const field = pickField(issue, fields, fieldIds);
      const raw = field ? issue.fields[field.id] : null;
      const notes = richToPlain(raw);
      const description = issue.fields.description ?? null;
      const descriptionText = richToPlain(description);
      const notesFormat =
        raw && typeof raw === "object" ? "adf" : (field?.format ?? "plain");
      return {
        id: issue.id,
        key: issue.key,
        summary: issue.fields.summary ?? "",
        workspaceId: issue.fields.project?.id ?? "",
        workspaceKey: issue.fields.project?.key ?? "",
        workspaceName: issue.fields.project?.name ?? "",
        status: issue.fields.status?.name ?? "",
        statusCategory: issue.fields.status?.statusCategory?.key ?? "",
        priority: issue.fields.priority?.name ?? "",
        browseUrl: `${auth.site}/browse/${issue.key}`,
        fieldId: field?.id ?? null,
        notesFormat,
        customerNotes: notes,
        customerNotesRaw: raw ?? "",
        description,
        descriptionText,
      };
    }),
  };
}

export async function applyUpdates(
  auth: JiraAuth,
  updates: ApplyUpdate[],
  allowedFieldIds: Set<string>,
): Promise<ApplyResult[]> {
  const results: ApplyResult[] = new Array(updates.length);
  let cursor = 0;

  async function worker() {
    while (cursor < updates.length) {
      const index = cursor;
      cursor += 1;
      const update = updates[index];
      try {
        assertIssueKey(update.key);
        if (!allowedFieldIds.has(update.fieldId)) {
          throw new Error("That field is not the Customer Notes field for this session.");
        }
        const fields: Record<string, unknown> = {};
        if (update.includeDescription) fields.description = update.description;
        if (update.includeNotes) {
          const text = update.customerNotes.trim();
          if (!text) {
            fields[update.fieldId] = null;
          } else if (update.notesFormat === "adf") {
            fields[update.fieldId] = {
              type: "doc",
              version: 1,
              content: text.split("\n").map((line) =>
                line
                  ? { type: "paragraph", content: [{ type: "text", text: line }] }
                  : { type: "paragraph" },
              ),
            };
          } else {
            fields[update.fieldId] = text;
          }
        }
        if (Object.keys(fields).length === 0) {
          results[index] = { key: update.key, ok: true };
          continue;
        }
        await jiraFetch(auth, `/rest/api/3/issue/${update.key}`, {
          method: "PUT",
          body: JSON.stringify({ fields }),
        });
        results[index] = { key: update.key, ok: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Jira update failed";
        results[index] = { key: update.key, ok: false, error: message };
      }
    }
  }

  const workers = Math.min(4, updates.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return results;
}
