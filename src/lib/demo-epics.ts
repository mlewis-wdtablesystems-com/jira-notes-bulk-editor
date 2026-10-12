import type { EpicRow } from "@/lib/types";
import { plainToAdf, richToPlain } from "@/lib/notes";

function epic(
  partial: Pick<
    EpicRow,
    | "key"
    | "summary"
    | "workspaceKey"
    | "workspaceName"
    | "status"
    | "statusCategory"
    | "priority"
    | "customerNotes"
  > & { descriptionText: string },
): EpicRow {
  const description =
    partial.descriptionText.trim().length > 0 ? plainToAdf(partial.descriptionText) : null;
  return {
    id: partial.key,
    key: partial.key,
    summary: partial.summary,
    workspaceId: partial.workspaceKey,
    workspaceKey: partial.workspaceKey,
    workspaceName: partial.workspaceName,
    status: partial.status,
    statusCategory: partial.statusCategory,
    priority: partial.priority,
    browseUrl: `https://wdtablesystems.atlassian.net/browse/${partial.key}`,
    fieldId: "customfield_sample",
    notesFormat: "plain",
    customerNotes: partial.customerNotes,
    customerNotesRaw: partial.customerNotes,
    description,
    descriptionText: richToPlain(description),
    transferred: false,
    movedNote: "",
    stagedDescription: description,
    stagedDescriptionText: richToPlain(description),
    duplicateSkipped: false,
    newCustomerNotes: "",
    saving: false,
    error: null,
    saved: false,
  };
}

export const demoEpics: EpicRow[] = [
  epic({
    key: "HE-214",
    summary: "P318 - Chip tray RFID window, rev D",
    priority: "P10",
    workspaceKey: "HE",
    workspaceName: "Hardware Engineering",
    status: "In Progress",
    statusCategory: "indeterminate",
    customerNotes:
      "Aria asked for the window to sit flush with the felt so dealers stop catching cards on the lip.",
    descriptionText: "Rev D shortens the acrylic window and moves the antenna 4mm toward the dealer.",
  }),
  epic({
    key: "HE-198",
    summary: "P211 - Dealer display bezel, high-limit",
    priority: "P1",
    workspaceKey: "HE",
    workspaceName: "Hardware Engineering",
    status: "To Do",
    statusCategory: "new",
    customerNotes: "",
    descriptionText: "Bezel redesign for the 15-inch dealer display. Waiting on the powder-coat sample.",
  }),
  epic({
    key: "HE-176",
    summary: "P258 - Bill validator cage",
    priority: "P3",
    workspaceKey: "HE",
    workspaceName: "Hardware Engineering",
    status: "In Progress",
    statusCategory: "indeterminate",
    customerNotes:
      "Wynn wants the cage to accept the existing validator without a new cutout in the cabinet.",
    descriptionText: "Cage shares the Bellagio hole pattern. Confirm the latch clearance with millwork.",
  }),
  epic({
    key: "HE-155",
    summary: "P190 - Shoe sensor harness",
    priority: "P2",
    workspaceKey: "HE",
    workspaceName: "Hardware Engineering",
    status: "In Review",
    statusCategory: "indeterminate",
    customerNotes:
      "Customer reported intermittent perfect-pay reads on table 12 after the last harness swap.",
    descriptionText: "Harness length is 1.8m. Strain relief at the shoe connector is the open item.",
  }),
  epic({
    key: "HE-241",
    summary: "P283 - Blackjack insert fitment",
    priority: "P10",
    workspaceKey: "HE",
    workspaceName: "Hardware Engineering",
    status: "Blocked",
    statusCategory: "indeterminate",
    customerNotes:
      "MGM Grand millwork is 2mm tight on the player-side insert. They will not recut before the June install.",
    descriptionText: "Insert rev B. Coordinate with the Delhi mechanical team on the relief chamfer.",
  }),
  epic({
    key: "HE-090",
    summary: "P317 - Bellagio punch list",
    priority: "P5",
    workspaceKey: "HE",
    workspaceName: "Hardware Engineering",
    status: "Done",
    statusCategory: "done",
    customerNotes: "Install complete at Bellagio. Leave the note until the customer signs the punch list.",
    descriptionText: "Punch list is down to the chip-tray felt seam and one latch screw.",
  }),
  epic({
    key: "RD-88",
    summary: "P277 - Next-gen chip coil",
    priority: "P1",
    workspaceKey: "RD",
    workspaceName: "R&D",
    status: "In Progress",
    statusCategory: "indeterminate",
    customerNotes:
      "Venetian wants a quieter coil. The current prototype is audible at the rail during a slow game.",
    descriptionText: "Exploring a lower-frequency drive and a damped mount.",
  }),
  epic({
    key: "RD-102",
    summary: "Table camera mast",
    priority: "P1",
    workspaceKey: "RD",
    workspaceName: "R&D",
    status: "To Do",
    statusCategory: "new",
    customerNotes: "",
    descriptionText: "Mast must clear the dealer display and stay inside the shipping crate.",
  }),
  epic({
    key: "RD-77",
    summary: "P309 - Felt wear sensor",
    priority: "P2",
    workspaceKey: "RD",
    workspaceName: "R&D",
    status: "In Progress",
    statusCategory: "indeterminate",
    customerNotes: "Borgata asked whether the sensor can be swapped during a shift without pulling the insert.",
    descriptionText: "First article is a clip-in module under the layout.",
  }),
  epic({
    key: "RD-120",
    summary: "P221 - Side bet antenna layout",
    priority: "P6",
    workspaceKey: "RD",
    workspaceName: "R&D",
    status: "In Review",
    statusCategory: "indeterminate",
    customerNotes:
      "Keep the side-bet zones aligned with the printed layout, even if the read range drops at the corners.",
    descriptionText:
      "Keep the side-bet zones aligned with the printed layout, even if the read range drops at the corners.\n\nMarch review follow-up. Corner range is the tradeoff still open.",
  }),
];
