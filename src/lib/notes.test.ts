import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  compareByPriority,
  epicProjectCode,
  fieldNameMatches,
  isClosedStatus,
  isDirty,
  needsReplaceConfirm,
  notesFieldValue,
  prependNote,
  priorityRank,
  resolveNotesFormat,
  richToPlain,
  workspaceKind,
} from "./notes.ts";

describe("richToPlain", () => {
  it("flattens paragraphs, breaks, and mentions", () => {
    const text = richToPlain({
      type: "doc",
      version: 1,
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Hello " },
            { type: "mention", attrs: { text: "@Aria" } },
            { type: "hardBreak" },
            { type: "text", text: "next line" },
          ],
        },
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Flush lip" }] }] },
          ],
        },
      ],
    });
    assert.equal(text, "Hello @Aria\nnext line\n• Flush lip");
  });
});

describe("prependNote", () => {
  it("puts the note on the first lines of an empty description", () => {
    const result = prependNote(null, "Aria wants the lip flush.");
    assert.equal(result.skippedDuplicate, false);
    assert.equal(richToPlain(result.value), "Aria wants the lip flush.");
  });

  it("keeps the existing description under the moved note", () => {
    const result = prependNote(
      {
        type: "doc",
        version: 1,
        content: [{ type: "paragraph", content: [{ type: "text", text: "Rev D window." }] }],
      },
      "Line one\nLine two",
    );
    assert.equal(richToPlain(result.value), "Line one\nLine two\n\nRev D window.");
  });

  it("does not duplicate a note that is already the top of the description", () => {
    const description = {
      type: "doc",
      version: 1,
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Already here." }] },
        { type: "paragraph", content: [{ type: "text", text: "Older body." }] },
      ],
    };
    const result = prependNote(description, "Already here.");
    assert.equal(result.skippedDuplicate, true);
    assert.equal(result.value, description);
  });

  it("preserves rich-text note blocks when the field is a document", () => {
    const raw = {
      type: "doc",
      version: 1,
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Ask " },
            { type: "mention", attrs: { text: "@millwork" } },
          ],
        },
      ],
    };
    const result = prependNote(null, "Ask @millwork", raw);
    assert.deepEqual(result.value, raw);
  });

  it("prepends plain text descriptions used by older Jira fields", () => {
    const result = prependNote("Existing body", "Moved note");
    assert.equal(result.value, "Moved note\n\nExisting body");
  });
});

describe("workspace and field matching", () => {
  it("recognizes the two engineering workspaces", () => {
    assert.equal(workspaceKind("Hardware Engineering"), "hardware");
    assert.equal(workspaceKind("Hardware"), "hardware");
    assert.equal(workspaceKind("R&D"), "rnd");
    assert.equal(workspaceKind("Research & Development"), "rnd");
    assert.equal(workspaceKind("Research and Development"), "rnd");
    assert.equal(workspaceKind("Hardware Engineering India Team"), null);
    assert.equal(workspaceKind("Embedded Projects R&D"), null);
    assert.equal(workspaceKind("Platform"), null);
  });

  it("matches Customer Note and Customer Notes", () => {
    assert.equal(fieldNameMatches("Customer Notes", "Customer Notes"), true);
    assert.equal(fieldNameMatches("Customer Note", "Customer Notes"), true);
    assert.equal(fieldNameMatches("Acceptance notes", "Customer Notes"), false);
  });
});

describe("project code and priority order", () => {
  it("reads a leading project number from the title or description", () => {
    assert.equal(epicProjectCode("P300 - Lighted layout", "Oct-26: waiting"), 300);
    assert.equal(epicProjectCode("Perfect Pay Roulette", "P12 starts the description"), 12);
    assert.equal(epicProjectCode("TableTap", "This epic has no project number"), null);
  });

  it("drops Released, Done, Canceled, and On Hold, and keeps Releasing", () => {
    assert.equal(isClosedStatus("Released"), true);
    assert.equal(isClosedStatus("Done"), true);
    assert.equal(isClosedStatus(" done "), true);
    assert.equal(isClosedStatus("Canceled"), true);
    assert.equal(isClosedStatus("Cancelled"), true);
    assert.equal(isClosedStatus("On Hold"), true);
    assert.equal(isClosedStatus(" on hold "), true);
    assert.equal(isClosedStatus("Releasing"), false);
    assert.equal(isClosedStatus("UAT"), false);
  });

  it("orders P1 before P10", () => {
    assert.equal(priorityRank("P1"), 1);
    assert.equal(priorityRank("P10"), 10);
    assert.equal(priorityRank("P1 - Critical"), 1);
    const rows = [
      { key: "HW-2", summary: "P300 - Later", descriptionText: "", priority: "P10" },
      { key: "HW-1", summary: "P10 - First", descriptionText: "", priority: "P1" },
      { key: "RD-3", summary: "P2 - Middle", descriptionText: "", priority: "P2" },
    ].sort(compareByPriority);
    assert.deepEqual(rows.map((row) => row.priority), ["P1", "P2", "P10"]);
  });
});

describe("notes field value", () => {
  it("keeps an empty Customer Notes field in document form", () => {
    assert.equal(resolveNotesFormat(null, "adf"), "adf");
    assert.equal(resolveNotesFormat("", "adf"), "adf");
    assert.equal(resolveNotesFormat({ type: "doc", version: 1, content: [] }, "plain"), "adf");
    assert.equal(resolveNotesFormat("Already plain", "adf"), "plain");
    assert.deepEqual(notesFieldValue("", "adf"), {
      type: "doc",
      version: 1,
      content: [{ type: "paragraph" }],
    });
    assert.deepEqual(notesFieldValue("Next visit", "adf"), {
      type: "doc",
      version: 1,
      content: [{ type: "paragraph", content: [{ type: "text", text: "Next visit" }] }],
    });
    assert.equal(notesFieldValue("  ", "plain"), "");
  });
});

describe("edit state", () => {
  it("treats a transfer or a typed note as unsaved", () => {
    assert.equal(isDirty({ transferred: true, newCustomerNotes: "" }), true);
    assert.equal(isDirty({ transferred: false, newCustomerNotes: "  " }), false);
    assert.equal(isDirty({ transferred: false, newCustomerNotes: "Quieter coil" }), true);
  });

  it("asks before replacing a note that was not moved", () => {
    assert.equal(
      needsReplaceConfirm({
        transferred: false,
        customerNotes: "Old",
        newCustomerNotes: "New",
      }),
      true,
    );
    assert.equal(
      needsReplaceConfirm({
        transferred: true,
        customerNotes: "Old",
        newCustomerNotes: "New",
      }),
      false,
    );
  });
});
