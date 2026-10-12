# Customer notes

A spreadsheet for Walker Digital Table Systems epics in the Hardware Engineering and R&D workspaces on [wdtablesystems.atlassian.net](https://wdtablesystems.atlassian.net).

The sheet lists epics whose title or description starts with a project number such as P300, and sorts them by Jira priority from P1 to P10.

For each epic you can:

1. Move the current **Customer Notes** value to the first lines of **Description**.
2. Type the note that should replace Customer Notes.
3. Save both fields back to Jira.

If the description already starts with that note, the move does not duplicate it. Saving a new note without moving asks before it overwrites the current one.

## Run

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:43123](http://127.0.0.1:43123).

`npm test` checks the note-move logic. `npm run lint` runs ESLint.

## Connect to Jira

This Cloud Agent cannot attach the company Jira MCP server after the run has started. Cloud Agents only see MCP servers that were added and signed in before the run, from the MCP menu on [cursor.com/agents](https://cursor.com/agents) or from Team MCP settings. The official server URL is `https://mcp.atlassian.com/v2/mcp` (also listed in `.cursor/mcp.json` for the local editor).

Until that server is on a new run, this app uses the Jira REST API. If `.env.local` contains `JIRA_EMAIL` and `JIRA_API_TOKEN`, the sheet signs in with those on startup. That file is gitignored. Do not put the token in source.

1. Create an API token at [id.atlassian.com/manage-profile/security/api-tokens](https://id.atlassian.com/manage-profile/security/api-tokens).
2. Connect with your Atlassian email and that token.
3. The token is kept for this browser session in a gitignored `.data/sessions.json` file. It is not committed.

The sheet loads the Hardware (or Hardware Engineering) and Research and Development (or R&D) spaces, and a field named Customer Notes. If the names differ, pick the spaces and the field in **Workspaces**.

**Review sample epics** loads a local sheet so the move-and-replace flow can be tried before connecting. Sample saves are not written to Jira.
