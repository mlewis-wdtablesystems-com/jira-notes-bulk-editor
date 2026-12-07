# Customer notes

A spreadsheet for Walker Digital Table Systems epics in the Hardware Engineering and R&D workspaces on [wdtablesystems.atlassian.net](https://wdtablesystems.atlassian.net).

The sheet lists epics whose title or description starts with a project number such as P300, leaves out Released, Done, Canceled, and On Hold, and sorts the rest by Jira priority from P1 to P10.

For each epic you can:

1. Move the current **Customer Notes** value to the first lines of **Description**.
2. Type the note that should replace Customer Notes.
3. Save both fields back to Jira.

If the description already starts with that note, the move does not duplicate it. Saving a new note without moving asks before it overwrites the current one.

## Working copy

The copy that runs is the folder on the PC:

`C:\Users\mlewis\OneDrive - Walker Digital\Documents\jira-notes-bulk-editor`

Open that folder in Cursor to edit it. GitHub is the backup, at [mlewis-wdtablesystems-com/jira-notes-bulk-editor](https://github.com/mlewis-wdtablesystems-com/jira-notes-bulk-editor). Each finished change is committed and pushed there. `.env.local` stays on the PC and is not part of the backup.

## What colleagues need

GitHub holds the backup. It does not run the app, and it must not hold the Jira token. `.env.local` is gitignored.

One person runs the server with the token. Everyone else opens that person's URL and, if set, types the team access code. Jira records every save under the Atlassian account in `.env.local`. Two people can edit the same epic; the last save wins.

Requires Node.js 20 or newer.

### Host (one person)

```bash
git clone https://github.com/mlewis-wdtablesystems-com/jira-notes-bulk-editor.git
cd jira-notes-bulk-editor
npm install
cp .env.example .env.local
```

Fill in `.env.local`:

```bash
JIRA_SITE=https://wdtablesystems.atlassian.net
JIRA_EMAIL=you@wdtablesystems.com
JIRA_API_TOKEN=your-atlassian-api-token
APP_ACCESS_CODE=a-team-password
```

Create the API token at [id.atlassian.com/manage-profile/security/api-tokens](https://id.atlassian.com/manage-profile/security/api-tokens). Send colleagues the page URL and `APP_ACCESS_CODE`. Do not send them `JIRA_API_TOKEN`.

```bash
npm start
```

The server listens on `0.0.0.0:43123`. Colleagues on the same network open `http://<this-computer>:43123`. Allow inbound connections on port 43123. For local development, `npm run dev` uses the same port.

Leave `APP_ACCESS_CODE` blank only when you are the only person who can reach the machine.

### Windows shortcut

Ctrl+Shift+A stays on Electronics Engineering Assistant. Customer notes uses Ctrl+Shift+Q the same way: a Windows shortcut key that starts the app and opens it in the browser.

Run the installer in Windows PowerShell from the cloned folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\install-shortcut.ps1
```

That puts Customer notes on the desktop and in the Start menu, with the shortcut key set to Ctrl+Shift+Q. Explorer restarts once so Windows loads the key; open folder windows will close. Press Ctrl+Shift+Q. A notification says it is opening. The first press starts the server. Later presses only open the sheet. Fill in `.env.local` before the first launch.

If another program already owns Ctrl+Shift+Q, pick a free key. Leave Ctrl+Shift+A alone:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\install-shortcut.ps1 -Hotkey CTRL+SHIFT+N
```

### Everyone else

Open the URL the host sent and enter the access code. You do not clone the repo or create a Jira token.

If you want your own copy instead of the shared server, clone the repo, run the host steps above, and put a token in your own `.env.local`. Saves are then recorded as that Atlassian account.

## Checks

`npm test` checks the note-move logic. `npm run lint` runs ESLint.

The sheet loads the Hardware (or Hardware Engineering) and Research and Development (or R&D) spaces, and a field named Customer Notes. If the names differ, pick the spaces and the field in **Workspaces**.

**Review sample epics** loads a local sheet so the move-and-replace flow can be tried before connecting. Sample saves are not written to Jira.
