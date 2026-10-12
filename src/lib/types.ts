export type WorkspaceKind = "hardware" | "rnd" | null;

export type ProjectOption = {
  id: string;
  key: string;
  name: string;
  suggested: boolean;
  kind: WorkspaceKind;
};

export type FieldOption = {
  id: string;
  name: string;
  projectId: string | null;
  projectName: string | null;
  format: "plain" | "adf";
  matched: boolean;
};

export type ConnectionInfo = {
  displayName: string;
  email: string;
  site: string;
  projects: ProjectOption[];
  fields: FieldOption[];
};

export type EpicRow = {
  id: string;
  key: string;
  summary: string;
  workspaceId: string;
  workspaceKey: string;
  workspaceName: string;
  status: string;
  statusCategory: string;
  priority: string;
  browseUrl: string;
  fieldId: string | null;
  notesFormat: "plain" | "adf";
  customerNotes: string;
  customerNotesRaw: unknown;
  description: unknown;
  descriptionText: string;
  transferred: boolean;
  movedNote: string;
  stagedDescription: unknown;
  stagedDescriptionText: string;
  duplicateSkipped: boolean;
  newCustomerNotes: string;
  saving: boolean;
  error: string | null;
  saved: boolean;
};

export type ApplyUpdate = {
  key: string;
  fieldId: string;
  notesFormat: "plain" | "adf";
  includeDescription: boolean;
  description: unknown;
  includeNotes: boolean;
  customerNotes: string;
};

export type ApplyResult = {
  key: string;
  ok: boolean;
  error?: string;
};
