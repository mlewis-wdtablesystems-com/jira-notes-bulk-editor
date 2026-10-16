"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EpicTable } from "@/components/epic-table";
import { demoEpics } from "@/lib/demo-epics";
import {
  DEFAULT_FIELD_NAME,
  DEFAULT_SITE,
  compareByPriority,
  epicProjectCode,
  isClosedStatus,
  isDirty,
  moveNotes,
  needsReplaceConfirm,
  undoMove,
} from "@/lib/notes";
import type { ApplyResult, ApplyUpdate, ConnectionInfo, EpicRow, FieldOption, ProjectOption } from "@/lib/types";

type Phase = "checking" | "access" | "connect" | "desk";
type Source = "sample" | "live";

type LoadedEpic = Omit<
  EpicRow,
  | "transferred"
  | "movedNote"
  | "stagedDescription"
  | "stagedDescriptionText"
  | "duplicateSkipped"
  | "newCustomerNotes"
  | "saving"
  | "error"
  | "saved"
>;

async function readJson<T>(response: Response): Promise<T & { error?: string }> {
  return (await response.json()) as T & { error?: string };
}

function stageEpic(epic: LoadedEpic): EpicRow {
  return {
    ...epic,
    transferred: false,
    movedNote: "",
    stagedDescription: epic.description,
    stagedDescriptionText: epic.descriptionText,
    duplicateSkipped: false,
    newCustomerNotes: "",
    saving: false,
    error: null,
    saved: false,
  };
}

function commitRow(row: EpicRow): EpicRow {
  const description = row.transferred ? row.stagedDescription : row.description;
  const descriptionText = row.transferred ? row.stagedDescriptionText : row.descriptionText;
  const customerNotes = row.transferred || row.newCustomerNotes.trim() ? row.newCustomerNotes.trim() : row.customerNotes;
  return {
    ...row,
    customerNotes,
    customerNotesRaw: customerNotes,
    description,
    descriptionText,
    stagedDescription: description,
    stagedDescriptionText: descriptionText,
    transferred: false,
    movedNote: "",
    duplicateSkipped: false,
    newCustomerNotes: "",
    saving: false,
    error: null,
    saved: true,
  };
}

function toUpdate(row: EpicRow): ApplyUpdate {
  return {
    key: row.key,
    fieldId: row.fieldId ?? "",
    notesFormat: row.notesFormat,
    includeDescription: row.transferred && !row.duplicateSkipped,
    description: row.stagedDescription,
    includeNotes: row.transferred || row.newCustomerNotes.trim().length > 0,
    customerNotes: row.newCustomerNotes,
  };
}

export function NotesDesk() {
  const [phase, setPhase] = useState<Phase>("checking");
  const [source, setSource] = useState<Source>("sample");
  const [connection, setConnection] = useState<ConnectionInfo | null>(null);
  const [rows, setRows] = useState<EpicRow[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [workspace, setWorkspace] = useState("all");
  const [onlyNotes, setOnlyNotes] = useState(false);
  const [onlyUnsaved, setOnlyUnsaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [site, setSite] = useState(DEFAULT_SITE);
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [fieldName, setFieldName] = useState(DEFAULT_FIELD_NAME);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [accessInput, setAccessInput] = useState("");
  const [accessError, setAccessError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [selectedFieldIds, setSelectedFieldIds] = useState<string[]>([]);
  const [selectedProjectKeys, setSelectedProjectKeys] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [projectQuery, setProjectQuery] = useState("");
  const [confirmRows, setConfirmRows] = useState<EpicRow[]>([]);
  const [reloadOpen, setReloadOpen] = useState(false);
  const notesRef = useRef(new Map<string, HTMLTextAreaElement>());
  const loadRequest = useRef(0);

  // Session bootstrap runs once; loadLive is a hoisted function in this component.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const gate = await readJson<{ required?: boolean; granted?: boolean }>(await fetch("/api/access"));
        if (cancelled) return;
        if (gate.required && !gate.granted) {
          setPhase("access");
          return;
        }
        const response = await fetch("/api/jira/session");
        const data = await readJson<
          ConnectionInfo & { connected?: boolean; stale?: boolean; formEmail?: string; formToken?: string; formSite?: string }
        >(response);
        if (cancelled) return;
        if (data.formEmail) setEmail(data.formEmail);
        if (data.formToken) setToken(data.formToken);
        if (data.formSite) setSite(data.formSite);
        if (data.connected && data.projects && data.fields) {
          setConnection(data);
          const suggested = data.projects.filter((project) => project.suggested).map((project) => project.key);
          const matched = data.fields.filter((field) => field.matched).map((field) => field.id);
          setSelectedProjectKeys(suggested);
          setSelectedFieldIds(matched);
          setPhase("desk");
          if (suggested.length > 0 && matched.length > 0) {
            await loadLive(suggested, matched, data);
          } else {
            setPickerOpen(true);
          }
        } else {
          setPhase("connect");
        }
      } catch {
        if (!cancelled) setPhase("connect");
      }
    })();
    return () => {
      cancelled = true;
    };
    // Load runs once on mount. loadLive is declared below and only uses its arguments here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const projectEpics = useMemo(
    () =>
      rows.filter(
        (row) => epicProjectCode(row.summary, row.descriptionText) != null && !isClosedStatus(row.status),
      ),
    [rows],
  );

  const workspaces = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of projectEpics) map.set(row.workspaceKey, row.workspaceName);
    return [...map.entries()];
  }, [projectEpics]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return projectEpics
      .filter((row) => {
        if (workspace !== "all" && row.workspaceKey !== workspace) return false;
        if (onlyNotes && !row.customerNotes.trim() && !row.transferred) return false;
        if (onlyUnsaved && !isDirty(row)) return false;
        if (!needle) return true;
        return [
          row.key,
          row.summary,
          row.workspaceName,
          row.status,
          row.priority,
          row.customerNotes,
          row.newCustomerNotes,
          row.descriptionText,
        ]
          .join("\n")
          .toLowerCase()
          .includes(needle);
      })
      .sort(compareByPriority);
  }, [onlyNotes, onlyUnsaved, projectEpics, query, workspace]);

  const dirtyCount = projectEpics.filter(isDirty).length;
  const notedCount = projectEpics.filter((row) => row.customerNotes.trim() || row.transferred).length;
  const matchedFields = connection?.fields.filter((field) => field.matched) ?? [];

  async function loadLive(projectKeys: string[], fieldIds: string[], info = connection) {
    if (!info) return;
    const requestId = loadRequest.current + 1;
    loadRequest.current = requestId;
    setLoading(true);
    setLoadError(null);
    setSource("live");
    try {
      const response = await fetch("/api/jira/epics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectKeys, fieldIds }),
      });
      const data = await readJson<{ epics: LoadedEpic[]; usedJql: string }>(response);
      if (requestId !== loadRequest.current) return;
      if (!response.ok) throw new Error(data.error || "Could not load epics.");
      setRows(data.epics.map(stageEpic));
      setSelected(new Set());
      setWorkspace("all");
      setSelectedProjectKeys(projectKeys);
      setSelectedFieldIds(fieldIds);
      setPickerOpen(false);
    } catch (error) {
      if (requestId !== loadRequest.current) return;
      setLoadError(error instanceof Error ? error.message : "Could not load epics.");
    } finally {
      if (requestId === loadRequest.current) setLoading(false);
    }
  }

  function openSample() {
    setSource("sample");
    setRows(demoEpics.map((row) => ({ ...row })));
    setSelected(new Set());
    setPhase("desk");
    setLoadError(null);
    setConnection(null);
  }

  async function connect(event: React.FormEvent) {
    event.preventDefault();
    setConnecting(true);
    setConnectError(null);
    try {
      const response = await fetch("/api/jira/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ site, email, token, fieldName }),
      });
      const data = await readJson<ConnectionInfo>(response);
      if (!response.ok) throw new Error(data.error || "Could not connect to Jira.");
      setToken("");
      setConnection(data);
      const suggested = data.projects.filter((project) => project.suggested).map((project) => project.key);
      const matched = data.fields.filter((field) => field.matched).map((field) => field.id);
      setSelectedProjectKeys(suggested);
      setSelectedFieldIds(matched);
      setPhase("desk");
      if (suggested.length > 0 && matched.length > 0) {
        await loadLive(suggested, matched, data);
      } else {
        setRows([]);
        setPickerOpen(true);
      }
    } catch (error) {
      setConnectError(error instanceof Error ? error.message : "Could not connect to Jira.");
    } finally {
      setConnecting(false);
    }
  }

  async function disconnect() {
    await fetch("/api/jira/session", { method: "DELETE" });
    setConnection(null);
    setRows([]);
    setPhase("connect");
    setSource("sample");
  }

  function focusNote(key: string) {
    window.setTimeout(() => {
      const node = notesRef.current.get(key);
      node?.focus();
    }, 0);
  }

  function moveKeys(keys: string[]) {
    const movable = new Set(
      rows.filter((row) => keys.includes(row.key) && row.customerNotes.trim() && !row.transferred && row.fieldId).map((row) => row.key),
    );
    if (movable.size === 0) {
      toast.message("None of those epics have a customer note to move.");
      return;
    }
    setRows((current) => current.map((row) => (movable.has(row.key) ? moveNotes(row) : row)));
    toast.success(
      `Moved ${movable.size} ${movable.size === 1 ? "note" : "notes"} to the top of the description.`,
    );
    const first = visible.find((row) => movable.has(row.key));
    if (first) focusNote(first.key);
  }

  function updateNotes(key: string, value: string) {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, newCustomerNotes: value, saved: false, error: null } : row)),
    );
  }

  function onNotesKeyDown(key: string, event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      const index = visible.findIndex((row) => row.key === key);
      const next = visible[index + 1];
      if (next) focusNote(next.key);
    }
    if (event.key === "Escape") event.currentTarget.blur();
  }

  async function saveRows(targets: EpicRow[], confirmed = false) {
    const dirty = targets.filter((row) => isDirty(row) && row.fieldId);
    if (dirty.length === 0) {
      toast.message("No edits to save.");
      return;
    }
    if (!confirmed && dirty.some(needsReplaceConfirm)) {
      setConfirmRows(dirty);
      return;
    }
    if (source === "sample") {
      const keys = new Set(dirty.map((row) => row.key));
      setRows((current) => current.map((row) => (keys.has(row.key) ? commitRow(row) : row)));
      toast.success("Saved in the sample. Connect Jira to write the real fields.");
      return;
    }
    const keys = new Set(dirty.map((row) => row.key));
    setRows((current) => current.map((row) => (keys.has(row.key) ? { ...row, saving: true, error: null } : row)));
    try {
      const response = await fetch("/api/jira/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates: dirty.map(toUpdate) }),
      });
      const data = await readJson<{ results: ApplyResult[] }>(response);
      if (!response.ok) throw new Error(data.error || "Jira did not accept the save.");
      const byKey = new Map(data.results.map((result) => [result.key, result]));
      setRows((current) =>
        current.map((row) => {
          if (!keys.has(row.key)) return row;
          const result = byKey.get(row.key);
          if (!result || !result.ok) {
            return { ...row, saving: false, error: result?.error || "Jira did not update this epic." };
          }
          return commitRow(row);
        }),
      );
      const failed = data.results.filter((result) => !result.ok).length;
      const saved = data.results.length - failed;
      if (failed === 0) toast.success(`Updated ${saved} ${saved === 1 ? "epic" : "epics"} in Jira.`);
      else toast.error(`Updated ${saved}. ${failed} ${failed === 1 ? "epic" : "epics"} failed.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Jira did not accept the save.";
      setRows((current) => current.map((row) => (keys.has(row.key) ? { ...row, saving: false, error: message } : row)));
      toast.error(message);
    }
  }

  function requestReload() {
    if (rows.some(isDirty)) setReloadOpen(true);
    else void loadLive(selectedProjectKeys, selectedFieldIds);
  }

  const filteredProjects = (connection?.projects ?? []).filter((project) => {
    const needle = projectQuery.trim().toLowerCase();
    if (!needle) return true;
    return `${project.key} ${project.name}`.toLowerCase().includes(needle);
  });

  if (phase === "checking") {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <p className="text-sm text-muted-foreground">Checking the Jira session…</p>
      </main>
    );
  }

  async function unlock(event: React.FormEvent) {
    event.preventDefault();
    setUnlocking(true);
    setAccessError(null);
    try {
      const response = await fetch("/api/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: accessInput }),
      });
      const data = await readJson<{ granted?: boolean }>(response);
      if (!response.ok) throw new Error(data.error || "That access code is not recognized.");
      setPhase("checking");
      const session = await fetch("/api/jira/session");
      const account = await readJson<ConnectionInfo & { connected?: boolean }>(session);
      if (account.connected && account.projects && account.fields) {
        setConnection(account);
        const suggested = account.projects.filter((project) => project.suggested).map((project) => project.key);
        const matched = account.fields.filter((field) => field.matched).map((field) => field.id);
        setSelectedProjectKeys(suggested);
        setSelectedFieldIds(matched);
        setPhase("desk");
        if (suggested.length > 0 && matched.length > 0) await loadLive(suggested, matched, account);
        else setPickerOpen(true);
      } else {
        setPhase("connect");
      }
    } catch (error) {
      setAccessError(error instanceof Error ? error.message : "That access code is not recognized.");
      setPhase("access");
    } finally {
      setUnlocking(false);
    }
  }

  if (phase === "access") {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-5 py-10">
        <p className="text-xs font-medium tracking-[0.16em] text-primary uppercase">Walker Digital Table Systems</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Customer notes</h1>
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          One shared Jira connection is already on this server. Enter the team access code. You do not need your own
          API token.
        </p>
        <form onSubmit={unlock} className="mt-8 space-y-4 rounded-2xl border bg-card p-5">
          <div className="space-y-1.5">
            <Label htmlFor="access-code">Team access code</Label>
            <Input
              id="access-code"
              type="password"
              value={accessInput}
              onChange={(event) => setAccessInput(event.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          {accessError ? <p className="text-sm text-destructive">{accessError}</p> : null}
          <Button type="submit" disabled={unlocking}>
            {unlocking ? "Checking…" : "Open the sheet"}
          </Button>
        </form>
      </main>
    );
  }

  if (phase === "connect") {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col justify-center px-5 py-10">
        <p className="text-xs font-medium tracking-[0.16em] text-primary uppercase">Walker Digital Table Systems</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Customer notes</h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
          A sheet of Hardware Engineering and R&amp;D epics. Move the current customer note to the first lines of
          the description, then type the note that should replace it.
        </p>
        <form onSubmit={connect} className="mt-8 space-y-4 rounded-2xl border bg-card p-5">
          <div className="space-y-1.5">
            <Label htmlFor="site">Jira site</Label>
            <Input id="site" value={site} onChange={(event) => setSite(event.target.value)} autoComplete="url" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="email">Atlassian email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@wdtablesystems.com"
                autoComplete="username"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="token">API token</Label>
              <Input
                id="token"
                type="password"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                autoComplete="current-password"
                required
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="field">Customer notes field</Label>
            <Input id="field" value={fieldName} onChange={(event) => setFieldName(event.target.value)} />
          </div>
          {connectError ? <p className="text-sm text-destructive">{connectError}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={connecting}>
              {connecting ? "Connecting…" : "Connect to Jira"}
            </Button>
            <Button type="button" variant="outline" onClick={openSample}>
              Review sample epics
            </Button>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Create a token at{" "}
            <a className="underline underline-offset-2" href="https://id.atlassian.com/manage-profile/security/api-tokens" target="_blank" rel="noreferrer">
              id.atlassian.com
            </a>
            . It stays in this browser session and is not written to the repo. This Cloud Agent cannot sign in to
            the company Jira MCP on its own — add the Atlassian server at cursor.com/agents, then start a new run
            if you want the agent itself to call Jira.
          </p>
        </form>
      </main>
    );
  }

  return (
    <main className="flex h-dvh min-h-0 flex-col">
      <header className="border-b bg-card px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium tracking-[0.16em] text-primary uppercase">Customer notes</p>
            <h1 className="text-xl font-semibold tracking-tight">Hardware Engineering and R&amp;D epics</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Only epics whose title or description starts with a project number, such as P300. Released, Done,
              Canceled, and On Hold are omitted. Sorted by priority, P1 first and P10 last. Enter jumps to the next
              note. Shift+Enter
              adds a line.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {source === "live" && connection ? (
              <span className="text-xs text-muted-foreground">
                Saves are written as {connection.displayName}
              </span>
            ) : (
              <Badge variant="outline">Sample data</Badge>
            )}
            {source === "sample" ? (
              <Button type="button" size="sm" onClick={() => setPhase("connect")}>
                Connect to Jira
              </Button>
            ) : (
              <>
                <Button type="button" size="sm" variant="outline" onClick={() => setPickerOpen(true)}>
                  Workspaces
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={requestReload} disabled={loading}>
                  Reload
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => void disconnect()}>
                  Disconnect
                </Button>
              </>
            )}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by epic, summary, or note"
            aria-label="Filter epics"
            className="w-full sm:w-72"
          />
          <div className="flex flex-wrap gap-1">
            <Button type="button" size="sm" variant={workspace === "all" ? "default" : "outline"} onClick={() => setWorkspace("all")}>
              All
            </Button>
            {workspaces.map(([key, name]) => (
              <Button
                key={key}
                type="button"
                size="sm"
                variant={workspace === key ? "default" : "outline"}
                onClick={() => setWorkspace(key)}
              >
                {name}
              </Button>
            ))}
          </div>
          <Button type="button" size="sm" variant={onlyNotes ? "secondary" : "ghost"} onClick={() => setOnlyNotes((value) => !value)}>
            Has a note
          </Button>
          <Button type="button" size="sm" variant={onlyUnsaved ? "secondary" : "ghost"} onClick={() => setOnlyUnsaved((value) => !value)}>
            Unsaved
          </Button>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => moveKeys((selected.size > 0 ? visible.filter((row) => selected.has(row.key)) : visible).map((row) => row.key))}
            >
              Move {selected.size > 0 ? "selected" : "visible"} notes up
            </Button>
            <Button type="button" size="sm" disabled={dirtyCount === 0} onClick={() => void saveRows(rows)}>
              Save {dirtyCount === 0 ? "changes" : `${dirtyCount} ${dirtyCount === 1 ? "epic" : "epics"}`}
            </Button>
          </div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {loading
            ? "Loading epics…"
            : `${projectEpics.length} project epics · ${notedCount} with customer notes · ${dirtyCount} unsaved · showing ${visible.length}`}
        </p>
        {source === "sample" ? (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
            These are sample epics so you can try the sheet. Nothing here is written to Jira.
          </p>
        ) : null}
        {loadError ? <p className="mt-2 text-sm text-destructive">{loadError}</p> : null}
      </header>

      {loading && rows.length === 0 ? (
        <div className="space-y-2 p-4">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="h-16 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="flex flex-1 items-center justify-center px-6 text-center">
          <div className="max-w-md">
            <h2 className="text-lg font-medium">No epics in this view</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {rows.length === 0
                ? "Choose the Hardware and R&D workspaces. The sheet keeps epics whose title starts with a project number."
                : "Nothing in this view starts with a project number, or the filter hid the rest."}
            </p>
            {source === "live" && rows.length === 0 ? (
              <Button type="button" className="mt-4" onClick={() => setPickerOpen(true)}>
                Choose workspaces
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <EpicTable
          rows={visible}
          selected={selected}
          linked={source === "live"}
          onToggle={(key, checked) => {
            setSelected((current) => {
              const next = new Set(current);
              if (checked) next.add(key);
              else next.delete(key);
              return next;
            });
          }}
          onToggleAll={(checked) => {
            setSelected((current) => {
              const next = new Set(current);
              for (const row of visible) {
                if (checked) next.add(row.key);
                else next.delete(row.key);
              }
              return next;
            });
          }}
          onMove={(key) => moveKeys([key])}
          onUndo={(key) => setRows((current) => current.map((row) => (row.key === key ? undoMove(row) : row)))}
          onSave={(key) => {
            const row = rows.find((item) => item.key === key);
            if (row) void saveRows([row]);
          }}
          onNotes={updateNotes}
          onNotesKeyDown={onNotesKeyDown}
          registerNotes={(key, node) => {
            if (node) notesRef.current.set(key, node);
            else notesRef.current.delete(key);
          }}
        />
      )}

      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Workspaces and Customer Notes</DialogTitle>
            <DialogDescription>
              Hardware Engineering and R&amp;D are preselected when Jira has spaces with those names. Team-managed
              spaces can each have their own Customer Notes field.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-72 space-y-2 overflow-auto pr-1">
            <Input
              value={projectQuery}
              onChange={(event) => setProjectQuery(event.target.value)}
              placeholder="Find a workspace"
              aria-label="Find a workspace"
            />
            {filteredProjects.map((project) => (
              <ProjectRow
                key={project.id}
                project={project}
                checked={selectedProjectKeys.includes(project.key)}
                onCheckedChange={(checked) => {
                  setSelectedProjectKeys((current) =>
                    checked ? [...current, project.key] : current.filter((key) => key !== project.key),
                  );
                }}
              />
            ))}
          </div>
          <div className="space-y-2">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Customer Notes field</p>
            {(matchedFields.length > 0 ? matchedFields : connection?.fields ?? []).slice(0, 12).map((field) => (
              <FieldRow
                key={field.id}
                field={field}
                checked={selectedFieldIds.includes(field.id)}
                onCheckedChange={(checked) => {
                  setSelectedFieldIds((current) =>
                    checked ? [...current, field.id] : current.filter((id) => id !== field.id),
                  );
                }}
              />
            ))}
            {matchedFields.length === 0 ? (
              <p className="text-sm text-destructive">
                No field is named {fieldName}. Pick the text field that holds the customer note.
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              onClick={() => void loadLive(selectedProjectKeys, selectedFieldIds)}
              disabled={loading || selectedProjectKeys.length === 0 || selectedFieldIds.length === 0}
            >
              {loading ? "Loading…" : "Load epics"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmRows.length > 0} onOpenChange={(open) => !open && setConfirmRows([])}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Replace notes without moving them?</DialogTitle>
            <DialogDescription>
              These epics still have a customer note. Saving writes the new text over it and leaves the description
              unchanged.
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-40 space-y-1 overflow-auto font-mono text-xs">
            {confirmRows.filter(needsReplaceConfirm).map((row) => (
              <li key={row.key}>{row.key}</li>
            ))}
          </ul>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmRows([])}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => {
                const pending = confirmRows;
                setConfirmRows([]);
                void saveRows(pending, true);
              }}
            >
              Replace notes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={reloadOpen} onOpenChange={setReloadOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reload and drop unsaved edits?</DialogTitle>
            <DialogDescription>
              {dirtyCount} {dirtyCount === 1 ? "epic has" : "epics have"} changes that are not in Jira yet.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setReloadOpen(false)}>
              Keep editing
            </Button>
            <Button
              type="button"
              onClick={() => {
                setReloadOpen(false);
                void loadLive(selectedProjectKeys, selectedFieldIds);
              }}
            >
              Reload
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}

function ProjectRow({
  project,
  checked,
  onCheckedChange,
}: {
  project: ProjectOption;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-muted">
      <Checkbox checked={checked} onCheckedChange={onCheckedChange} />
      <span className="font-mono text-xs text-muted-foreground">{project.key}</span>
      <span className="text-sm">{project.name}</span>
      {project.suggested ? <Badge variant="secondary">Suggested</Badge> : null}
    </label>
  );
}

function FieldRow({
  field,
  checked,
  onCheckedChange,
}: {
  field: FieldOption;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-muted">
      <Checkbox checked={checked} onCheckedChange={onCheckedChange} />
      <span className="text-sm">
        {field.name}
        {field.projectName ? <span className="text-muted-foreground"> · {field.projectName}</span> : null}
      </span>
    </label>
  );
}
