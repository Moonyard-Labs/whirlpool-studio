# Local development

Use Git, npm and Node with native TypeScript stripping (tested macOS, Node 26.10, npm 11). From the root:

    npm ci
    npm run studio

Visit http://127.0.0.1:4321 in Chromium. This command builds the Solid entry and bundles the upstream TSX edit writer under node_modules/.whirlpool before serving; restart after source edits. PORT and WHIRLPOOL_HOME override port and storage directory. No upstream account, .env or external model is needed to write, import or use mock fixtures. Do not expose the server through a proxy: Host and Origin checks are for local use, not user authentication. Work only with trusted local files and workflows.

## Tests

- npm run studio:check — strict TypeScript, Node tests (including local Comfy HTTP fixture), Vitest upstream compile and trim integration.
- npm run check, npm run lint, npm test — upstream workspaces.
- Optional Chromium smoke: install Playwright locally (`npm install --no-save --package-lock=false playwright`, then `npx playwright install chromium`). Launch `WHIRLPOOL_HOME=$(mktemp -d) PORT=4326 npm run studio`. In another terminal run `STUDIO_URL=http://127.0.0.1:4326 node studio/browser.mjs`. CHROME can point to an installed Chromium binary. This creates sample projects; use scratch data. LIVE_CODEX=1 also changes the newly generated TSX and sends its contents to Codex for a numeric edit. It can incur usage charges.
## Desktop editing

The desktop editor runs separately from the browser workspace. On macOS or Windows, copy `apps/web/.env.example` to `apps/web/.env` if it does not already exist, then run `npm run dev` from the repository root. This starts the Electron development app, which requires sign-in. Open the composition folder shown in **Edit**, not the parent repository, and use the desktop preview and export controls. For inherited editor internals and notices, see the [integration audit](UPSTREAM_INTEGRATION.md).

## Recovery

Save revision or Cmd/Ctrl-S groups field edits. An approval also saves the story. Unsaved fields are not a backup. If another tab has committed, copy your changes and reload. If a process crashes, first verify no server is using that workspace before removing only its empty .studio-lock directory with rmdir. A dirty tracked file prevents further writes. Inspect git status, git diff, git diff --cached and git log inside the project folder. Back up files, review and commit wanted edits manually. Use git show COMMIT:project.json redirected to a **new** file for comparison. Never reset a project to resolve a lock. An interrupted initial creation may need manual recovery. A project marked Needs recovery has an unreadable document or Git history; check server logs.

Git history in the UI shows up to 100 revisions. Restore an earlier script into a new alternative and approve explicitly, or restore a shot, check its takes, then save. This makes a new commit without moving branches. Back up the whole project directory, including ignored media and cuts.
