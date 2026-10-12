"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { isDirty, previewLines } from "@/lib/notes";
import type { EpicRow } from "@/lib/types";

type Props = {
  rows: EpicRow[];
  selected: Set<string>;
  linked: boolean;
  onToggle: (key: string, checked: boolean) => void;
  onToggleAll: (checked: boolean) => void;
  onMove: (key: string) => void;
  onUndo: (key: string) => void;
  onSave: (key: string) => void;
  onNotes: (key: string, value: string) => void;
  onNotesKeyDown: (key: string, event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  registerNotes: (key: string, node: HTMLTextAreaElement | null) => void;
};

function StatusBadge({ name, category }: { name: string; category: string }) {
  return (
    <Badge variant={category === "done" ? "secondary" : "outline"} className="max-w-full">
      <span className="truncate">{name}</span>
    </Badge>
  );
}

function DescriptionCell({ row }: { row: EpicRow }) {
  const source = row.transferred ? row.stagedDescriptionText : row.descriptionText;
  if (row.transferred && !row.duplicateSkipped) {
    const rest = previewLines(row.descriptionText, 4);
    return (
      <div className="space-y-2">
        <p className="border-l-2 border-amber-700 bg-amber-50 px-2 py-1 whitespace-pre-wrap text-amber-950">
          {row.movedNote}
        </p>
        {rest.text ? (
          <p className="whitespace-pre-wrap text-muted-foreground">
            {rest.text}
            {rest.more > 0 ? `\n+${rest.more} more lines` : ""}
          </p>
        ) : null}
      </div>
    );
  }
  if (!source.trim()) {
    return <p className="text-muted-foreground">Empty description</p>;
  }
  const preview = previewLines(source, 6);
  return (
    <div className="space-y-1">
      {row.duplicateSkipped ? (
        <p className="text-xs font-medium text-amber-800">Already the first lines. Description stays as it is.</p>
      ) : null}
      <p className="whitespace-pre-wrap">
        {preview.text}
        {preview.more > 0 ? `\n+${preview.more} more lines` : ""}
      </p>
    </div>
  );
}

function NotesCell({ row }: { row: EpicRow }) {
  if (!row.fieldId) {
    return <p className="text-muted-foreground">No Customer Notes field on this epic.</p>;
  }
  if (!row.customerNotes.trim()) {
    return <p className="text-muted-foreground">Empty</p>;
  }
  const preview = previewLines(row.customerNotes, 6);
  return (
    <div className="space-y-1">
      {row.transferred ? (
        <p className="text-xs font-medium text-amber-800">Moved to description</p>
      ) : null}
      <p className={row.transferred ? "whitespace-pre-wrap text-muted-foreground" : "whitespace-pre-wrap"}>
        {preview.text}
        {preview.more > 0 ? `\n+${preview.more} more lines` : ""}
      </p>
    </div>
  );
}

function RowActions({
  row,
  onMove,
  onUndo,
  onSave,
}: {
  row: EpicRow;
  onMove: (key: string) => void;
  onUndo: (key: string) => void;
  onSave: (key: string) => void;
}) {
  const canMove = Boolean(row.fieldId && row.customerNotes.trim() && !row.transferred);
  return (
    <div className="flex flex-wrap gap-1">
      {row.transferred ? (
        <Button type="button" size="xs" variant="outline" onClick={() => onUndo(row.key)} disabled={row.saving}>
          Undo move
        </Button>
      ) : (
        <Button type="button" size="xs" variant="outline" onClick={() => onMove(row.key)} disabled={!canMove || row.saving}>
          Move up
        </Button>
      )}
      <Button type="button" size="xs" onClick={() => onSave(row.key)} disabled={!isDirty(row) || row.saving || !row.fieldId}>
        {row.saving ? "Saving" : "Save"}
      </Button>
    </div>
  );
}

function useDesktopLayout() {
  const [desktop, setDesktop] = useState(true);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const onChange = () => setDesktop(media.matches);
    onChange();
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return desktop;
}

export function EpicTable(props: Props) {
  const desktop = useDesktopLayout();
  const allSelected = props.rows.length > 0 && props.rows.every((row) => props.selected.has(row.key));
  const someSelected = props.rows.some((row) => props.selected.has(row.key));

  if (!desktop) {
    return (
      <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3">
        {props.rows.map((row) => (
          <article key={row.key} className="space-y-3 rounded-xl border bg-card p-3">
            <div className="flex items-start gap-2">
              <Checkbox
                checked={props.selected.has(row.key)}
                onCheckedChange={(checked) => props.onToggle(row.key, checked)}
                aria-label={`Select ${row.key}`}
                className="mt-1"
              />
              <div className="min-w-0 flex-1">
                {props.linked ? (
                  <a href={row.browseUrl} target="_blank" rel="noreferrer" className="font-mono text-xs text-primary">
                    {row.key}
                  </a>
                ) : (
                  <span className="font-mono text-xs">{row.key}</span>
                )}
                <h2 className="leading-snug font-medium">{row.summary}</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {row.priority || "No priority"} · {row.workspaceName} · {row.status}
                </p>
              </div>
            </div>
            <div>
              <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Customer notes</p>
              <NotesCell row={row} />
            </div>
            <div>
              <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Description</p>
              <DescriptionCell row={row} />
            </div>
            <Textarea
              ref={(node) => props.registerNotes(row.key, node)}
              value={row.newCustomerNotes}
              onChange={(event) => props.onNotes(row.key, event.target.value)}
              onKeyDown={(event) => props.onNotesKeyDown(row.key, event)}
              placeholder="Next customer note"
              aria-label={`New customer notes for ${row.key}`}
              disabled={!row.fieldId || row.saving}
              className="min-h-24"
            />
            <RowActions row={row} onMove={props.onMove} onUndo={props.onUndo} onSave={props.onSave} />
            {row.error ? <p className="text-xs text-destructive">{row.error}</p> : null}
          </article>
        ))}
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full min-w-[1180px] border-collapse text-left text-sm">
          <caption className="sr-only">Hardware Engineering and R&D epics</caption>
          <thead className="sticky top-0 z-10 bg-muted text-xs tracking-wide text-muted-foreground uppercase">
            <tr>
              <th className="w-10 border-b border-r px-2 py-2">
                <Checkbox
                  checked={allSelected}
                  indeterminate={someSelected && !allSelected}
                  onCheckedChange={(checked) => props.onToggleAll(checked)}
                  aria-label="Select all visible epics"
                />
              </th>
              <th className="w-[240px] border-b border-r px-3 py-2 font-medium">Epic</th>
              <th className="w-[150px] border-b border-r px-3 py-2 font-medium">Workspace</th>
              <th className="w-[88px] border-b border-r px-3 py-2 font-medium">Priority</th>
              <th className="w-[120px] border-b border-r px-3 py-2 font-medium">Status</th>
              <th className="w-[260px] border-b border-r px-3 py-2 font-medium">Customer notes</th>
              <th className="w-[280px] border-b border-r px-3 py-2 font-medium">Description</th>
              <th className="w-[260px] border-b border-r px-3 py-2 font-medium">New customer notes</th>
              <th className="w-[140px] border-b px-3 py-2 font-medium">Update</th>
            </tr>
          </thead>
          <tbody>
            {props.rows.map((row) => {
              const dirty = isDirty(row);
              return (
                <tr
                  key={row.key}
                  className={
                    dirty
                      ? "bg-amber-50/70 align-top"
                      : row.saved
                        ? "bg-emerald-50/60 align-top"
                        : "align-top odd:bg-card even:bg-muted/30"
                  }
                >
                  <td className="border-r border-b px-2 py-3">
                    <Checkbox
                      checked={props.selected.has(row.key)}
                      onCheckedChange={(checked) => props.onToggle(row.key, checked)}
                      aria-label={`Select ${row.key}`}
                    />
                  </td>
                  <td className="border-r border-b px-3 py-3">
                    {props.linked ? (
                      <a
                        href={row.browseUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-xs font-medium text-primary underline-offset-2 hover:underline"
                      >
                        {row.key}
                      </a>
                    ) : (
                      <span className="font-mono text-xs font-medium">{row.key}</span>
                    )}
                    <p className="mt-1 leading-snug">{row.summary}</p>
                    {row.error ? <p className="mt-2 text-xs text-destructive">{row.error}</p> : null}
                  </td>
                  <td className="border-r border-b px-3 py-3 text-muted-foreground">{row.workspaceName}</td>
                  <td className="border-r border-b px-3 py-3 font-mono text-xs font-medium">
                    {row.priority || "—"}
                  </td>
                  <td className="border-r border-b px-3 py-3">
                    <StatusBadge name={row.status} category={row.statusCategory} />
                  </td>
                  <td className="border-r border-b px-3 py-3">
                    <NotesCell row={row} />
                  </td>
                  <td className="border-r border-b px-3 py-3">
                    <DescriptionCell row={row} />
                  </td>
                  <td className="border-r border-b p-1.5">
                    <Textarea
                      ref={(node) => props.registerNotes(row.key, node)}
                      value={row.newCustomerNotes}
                      onChange={(event) => props.onNotes(row.key, event.target.value)}
                      onKeyDown={(event) => props.onNotesKeyDown(row.key, event)}
                      placeholder="Next customer note"
                      aria-label={`New customer notes for ${row.key}`}
                      disabled={!row.fieldId || row.saving}
                      className="min-h-24 resize-y border-transparent bg-background shadow-none focus-visible:border-ring"
                    />
                  </td>
                  <td className="border-b px-3 py-3">
                    <RowActions row={row} onMove={props.onMove} onUndo={props.onUndo} onSave={props.onSave} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
    </div>
  );
}
