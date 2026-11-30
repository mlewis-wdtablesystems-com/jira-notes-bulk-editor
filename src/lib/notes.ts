import type { EpicRow, WorkspaceKind } from "@/lib/types";

export type AdfNode = {
  type: string;
  text?: string;
  content?: AdfNode[];
  attrs?: Record<string, unknown>;
};

export type AdfDoc = {
  type: "doc";
  version: 1;
  content: AdfNode[];
};

export function isAdfDoc(value: unknown): value is AdfDoc {
  return Boolean(
    value &&
      typeof value === "object" &&
      (value as { type?: string }).type === "doc" &&
      Array.isArray((value as { content?: unknown }).content),
  );
}

export function resolveNotesFormat(
  raw: unknown,
  fieldFormat: "plain" | "adf" | null | undefined,
): "plain" | "adf" {
  if (raw && typeof raw === "object") return "adf";
  if (typeof raw === "string" && raw.trim().length > 0) return "plain";
  return fieldFormat === "adf" ? "adf" : "plain";
}

export function notesFieldValue(text: string, format: "plain" | "adf"): string | AdfDoc {
  const trimmed = text.trim();
  if (format === "plain") return trimmed;
  const content = trimmed
    ? trimmed.split("\n").map((line) =>
        line
          ? { type: "paragraph", content: [{ type: "text", text: line }] }
          : { type: "paragraph" },
      )
    : [{ type: "paragraph" }];
  return { type: "doc", version: 1, content };
}

export function richToPlain(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (isAdfDoc(value)) return nodesToPlain(value.content).replace(/\n+$/g, "");
  return "";
}

function nodesToPlain(nodes: AdfNode[]): string {
  return nodes.map(nodeToPlain).join("");
}

function nodeToPlain(node: AdfNode): string {
  switch (node.type) {
    case "text":
      return node.text ?? "";
    case "hardBreak":
      return "\n";
    case "mention":
      return String(node.attrs?.text ?? "");
    case "emoji":
      return String(node.attrs?.text ?? node.attrs?.shortName ?? "");
    case "paragraph":
    case "heading":
    case "blockquote":
    case "codeBlock":
      return `${nodesToPlain(node.content ?? [])}\n`;
    case "listItem":
      return nodesToPlain(node.content ?? []);
    case "bulletList":
    case "orderedList":
      return (node.content ?? [])
        .map((item) => `• ${nodeToPlain(item).trim()}\n`)
        .join("");
    case "doc":
      return nodesToPlain(node.content ?? []);
    default:
      return nodesToPlain(node.content ?? []);
  }
}

function paragraphsFromPlain(text: string): AdfNode[] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/^\n+|\n+$/g, "");
  if (!normalized) return [];
  return normalized.split("\n").map((line) =>
    line.length
      ? { type: "paragraph", content: [{ type: "text", text: line }] }
      : { type: "paragraph" },
  );
}

function noteBlocks(raw: unknown, plain: string): AdfNode[] {
  if (isAdfDoc(raw) && raw.content.length > 0) return raw.content;
  return paragraphsFromPlain(plain);
}

export function plainToAdf(text: string): AdfDoc {
  const content = paragraphsFromPlain(text);
  return {
    type: "doc",
    version: 1,
    content: content.length > 0 ? content : [{ type: "paragraph" }],
  };
}

export function prependNote(
  description: unknown,
  plain: string,
  raw?: unknown,
): { value: unknown; skippedDuplicate: boolean } {
  const note = plain.replace(/\r\n/g, "\n").trim();
  if (!note) return { value: description, skippedDuplicate: false };

  const existingPlain = richToPlain(description).trim();
  if (existingPlain.startsWith(note)) {
    return { value: description, skippedDuplicate: true };
  }

  const blocks = noteBlocks(raw, note);
  if (typeof description === "string") {
    const trimmed = description.trim();
    return {
      value: trimmed ? `${note}\n\n${description}` : note,
      skippedDuplicate: false,
    };
  }

  const existingContent = isAdfDoc(description) ? [...description.content] : [];
  const content = [...blocks];
  if (existingContent.length > 0) {
    content.push({ type: "paragraph" });
    content.push(...existingContent);
  }
  return {
    value: { type: "doc", version: 1, content } satisfies AdfDoc,
    skippedDuplicate: false,
  };
}

export function normalizeFieldName(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function fieldNameMatches(fieldName: string, requested: string) {
  const name = normalizeFieldName(fieldName);
  const want = normalizeFieldName(requested);
  if (!want) return false;
  if (name === want) return true;
  const noteAliases = new Set(["customer note", "customer notes"]);
  return noteAliases.has(want) && noteAliases.has(name);
}

export function workspaceKind(name: string): WorkspaceKind {
  const trimmed = name.trim();
  if (/^hardware(\s+engineering)?$/i.test(trimmed)) return "hardware";
  if (/^r\s*&\s*d$/i.test(trimmed) || /^research\s+(and|&)\s+development$/i.test(trimmed)) {
    return "rnd";
  }
  return null;
}

export function leadingProjectCode(text: string): number | null {
  const line = text.replace(/^\uFEFF/, "").trimStart().split("\n", 1)[0] ?? "";
  const match = line.match(/^P(\d+)\b/i);
  return match ? Number(match[1]) : null;
}

export function epicProjectCode(summary: string, descriptionText: string): number | null {
  return leadingProjectCode(descriptionText) ?? leadingProjectCode(summary);
}

export function isClosedStatus(status: string) {
  const name = status.trim().toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
  return (
    name === "released" ||
    name === "done" ||
    name === "canceled" ||
    name === "cancelled" ||
    name === "on hold"
  );
}

export function priorityRank(name: string): number | null {
  const match = name.trim().match(/^P(\d+)\b/i);
  return match ? Number(match[1]) : null;
}

export function compareByPriority<
  T extends { key: string; summary: string; descriptionText: string; priority: string },
>(a: T, b: T) {
  const rankA = priorityRank(a.priority) ?? Number.POSITIVE_INFINITY;
  const rankB = priorityRank(b.priority) ?? Number.POSITIVE_INFINITY;
  if (rankA !== rankB) return rankA - rankB;
  const codeA = epicProjectCode(a.summary, a.descriptionText) ?? Number.POSITIVE_INFINITY;
  const codeB = epicProjectCode(b.summary, b.descriptionText) ?? Number.POSITIVE_INFINITY;
  if (codeA !== codeB) return codeA - codeB;
  return a.key.localeCompare(b.key);
}

export function isDirty(row: Pick<EpicRow, "transferred" | "newCustomerNotes">) {
  return row.transferred || row.newCustomerNotes.trim().length > 0;
}

export function needsReplaceConfirm(
  row: Pick<EpicRow, "transferred" | "newCustomerNotes" | "customerNotes">,
) {
  return (
    !row.transferred &&
    row.newCustomerNotes.trim().length > 0 &&
    row.customerNotes.trim().length > 0
  );
}

export function moveNotes<T extends EpicRow>(row: T): T {
  const note = row.customerNotes.trim();
  if (!note || row.transferred || !row.fieldId) return row;
  const result = prependNote(row.description, row.customerNotes, row.customerNotesRaw);
  return {
    ...row,
    transferred: true,
    movedNote: row.customerNotes,
    stagedDescription: result.value,
    stagedDescriptionText: richToPlain(result.value),
    duplicateSkipped: result.skippedDuplicate,
    error: null,
    saved: false,
  };
}

export function undoMove<T extends EpicRow>(row: T): T {
  if (!row.transferred) return row;
  return {
    ...row,
    transferred: false,
    movedNote: "",
    stagedDescription: row.description,
    stagedDescriptionText: row.descriptionText,
    duplicateSkipped: false,
    error: null,
    saved: false,
  };
}

export function previewLines(text: string, limit = 6) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const clipped = lines.slice(0, limit);
  return {
    text: clipped.join("\n"),
    more: Math.max(0, lines.length - limit),
  };
}

export const DEFAULT_SITE = "https://wdtablesystems.atlassian.net";
export const DEFAULT_FIELD_NAME = "Customer Notes";

export function normalizeSite(input: string) {
  const trimmed = input.trim().replace(/\/+$/, "");
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withProtocol);
  } catch {
    throw new Error("Enter the Jira site URL, like https://wdtablesystems.atlassian.net");
  }
  if (url.protocol !== "https:") {
    throw new Error("The Jira site URL has to start with https://");
  }
  if (url.hostname.toLowerCase() !== "wdtablesystems.atlassian.net") {
    throw new Error("Use the company Atlassian site, wdtablesystems.atlassian.net");
  }
  return "https://wdtablesystems.atlassian.net";
}

export function assertProjectKey(key: string) {
  if (!/^[A-Z][A-Z0-9_]+$/.test(key)) {
    throw new Error(`Unexpected project key: ${key}`);
  }
}

export function assertIssueKey(key: string) {
  if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(key)) {
    throw new Error(`Unexpected issue key: ${key}`);
  }
}
