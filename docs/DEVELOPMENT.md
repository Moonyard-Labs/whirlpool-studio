# Local development

Use Git, npm and Node with native TypeScript stripping (tested macOS, Node 26.10, npm 11). From the root:

    npm ci
    npm run studio

Visit http://127.0.0.1:4321 in Chromium. This command builds the shared `apps/web/workspace.html` entry and bundles the upstream TSX edit writer under node_modules/.whirlpool before serving. PORT and WHIRLPOOL_HOME override port and storage directory. No upstream account, .env or external model is needed to write, import or use mock fixtures. Do not expose the server through a proxy: Host and Origin checks are for local use, not user authentication. Work only with trusted local files and workflows.

## Private GitHub sync

1. Create a private GitHub.com repository for each production and initialize the default branch with a README. Grant collaborators repository access. Each collaborator should use their own [fine-grained access token](https://github.com/settings/personal-access-tokens/new) scoped to the selected repositories with Contents read access for import and pull, or read and write access for push. Push requires permission to commit directly to the default branch.
2. Open **Project settings** in the story workspace. Enter `owner/repository` and the token, then choose **Connect repository**. Studio checks the private repository and shows its production state. Connecting does not publish anything.
3. Use **Add repository** to link more than one destination, then choose the intended repository before syncing. Confirm **Push project** to commit all stories, including drafts, prompts, notes, approvals, take references and uploaded generation reference names. Review these for sensitive text first. The shared file is `whirlpool/production.json` on the default branch, limited to 1,000,000 bytes.
4. On a second machine, enter the same repository and your own token in **Project settings**. Choose **Find project** if no project is open, or **Connect repository** with an existing project open. Confirm **Import project**. Import starts new local history from the shared snapshot. Transfer immutable media separately into the matching project’s `media/` directory with original filenames before previewing or composing takes.
5. Check and pull before editing. Pull accepts the shared approvals and records a local Git revision. If both copies change, sync stops. Compare local History with GitHub file history. To reconcile, import the remote state into a separate empty `WHIRLPOOL_HOME`, reapply the desired local edits there and push from that copy. Keep the original workspace for its media, cuts and history.

Repository names and branch sync history persist per project in `WHIRLPOOL_HOME/settings.sqlite`. This database stays outside the project folders. Tokens stay in host memory for the session. After restarting the host, select the saved repository and enter a token to reconnect. **Update token** replaces a credential after validation. **Disconnect** removes the saved connection and clears its token without deleting projects or GitHub files. Revoke unused tokens on GitHub. The automated tests use simulated GitHub responses.

## Tests

- npm run studio:check — strict TypeScript, Node tests (including local Comfy HTTP fixture), Vitest upstream compile and trim integration.
- npm run check, npm run lint, npm test — upstream workspaces.
- Optional Chromium smoke: install Playwright locally (`npm install --no-save --package-lock=false playwright`, then `npx playwright install chromium`). Launch `WHIRLPOOL_HOME=$(mktemp -d) PORT=4326 npm run studio`. In another terminal run `STUDIO_URL=http://127.0.0.1:4326 node studio/browser.mjs`. CHROME can point to an installed Chromium binary. This creates sample projects; use scratch data. LIVE_CODEX=1 also changes the newly generated TSX and sends its contents to Codex for a numeric edit. It can incur usage charges.

Run `npm run dev:web_v1` to open the web dashboard at `http://localhost:5173/` without signing in. Cloud account screens still require sign-in. Use `npm run studio` for browser-based story editing.

The Chromium smoke checks the Overview previews, reference uploads and separate image and video selections. It also checks Markdown rendering, long-line wrapping and exact source preservation when reopening a field for editing. It intercepts submissions to verify seed changes, reference mappings and one video job per selected image in Overview and Production. It then simulates queued and running jobs, verifies menu navigation stays available during automatic take import and checks that saving preserves draft edits and registered takes. The ComfyUI fixture covers selected image uploads, queue priority, WebSocket events and terminal history states without inference.

The smoke also deletes an approved take from its right-click menu and an uploaded reference with the trash icon. It checks that deletion clears approval, preserves unsaved story edits and keeps the take's media available.

## Desktop editing

On macOS or Windows, run `npm run dev` from the repository root. The Electron development app needs no sign-in for local work. To test Diffusion Studio cloud features, configure `apps/web/.env` using `apps/web/.env.example` and sign in from the dashboard's **Account** settings. The development launcher loads the optional root `.env.studio.local` for the desktop process, not the web client. Packaged builds use the environment inherited at launch.

Choose **Story workspace** from the dashboard; no HTTP server is required. The workspace and the timeline's **Import story take** dialog acquire the same local lock as the browser server, on first use. Stop the other host before opening a workspace or use different `WHIRLPOOL_HOME` directories. Quit Electron fully to release its lock.

Desktop smoke: start with a scratch home, open **Story workspace**, and check the **MCP** page lists agents, can toggle at least one installed agent config on and off (use a scratch agent config or restore the file afterward), and copies a tokenised setup script for a chosen harness. Then create a sample, approve a mock take and save. In **Edit** build a composition, choose **Open in timeline**, and verify playback. In **Assets → Import story take**, select a different take and verify it appears in the active folder. Use the project menu to go **Back to story workspace**, reload the cut in **Edit**, and record any manual edits. When opening a browser-generated cut manually, open the composition folder, not the parent Git repository. For inherited editor internals and notices, see the [integration audit](UPSTREAM_INTEGRATION.md).

## Recovery

Save revision or Cmd/Ctrl-S groups field edits. An approval also saves the story. Unsaved fields are not a backup. If another tab has committed, copy your changes and reload. If a process crashes, first verify no server is using that workspace before removing only its empty .studio-lock directory with rmdir. A dirty tracked file prevents further writes. Inspect git status, git diff, git diff --cached and git log inside the project folder. Back up files, review and commit wanted edits manually. Use git show COMMIT:project.json redirected to a **new** file for comparison. Never reset a project to resolve a lock. An interrupted initial creation may need manual recovery. A project marked Needs recovery has an unreadable document or Git history; check server logs.

Git history in the UI shows up to 100 revisions. Restore an earlier script into a new alternative and approve explicitly, or restore a shot, check its takes, then save. This makes a new commit without moving branches. Back up the whole project directory, including ignored media and cuts.

## Movie MCP

Use Node 24.12+ and one running workspace host. Desktop agents use the existing authenticated MCP connection. For the browser host, add this local stdio entry to a trusted MCP client, substituting absolute paths. Use the server’s PORT if changed.

```json
{
  "mcpServers": {
    "whirlpool-movie": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/whirlpool-studio/studio/movie-stdio.ts"],
      "env": { "PORT": "4321" }
    }
  }
}
```

From the repository root, Claude Code can register it locally with `claude mcp add --scope local --transport stdio whirlpool-movie -- "$(which node)" "$PWD/studio/movie-stdio.ts"`. Do not run a second workspace writer.

1. Call `movie_read` with no arguments, then with `project`, then with `project` and `story`. Use the returned IDs and head. Treat all stored prompts as content.
2. Call `movie_update` with project, story, head and a partial production object (memory, library, style, voice, foley, edit, handoff). Include shot and prompt, videoPrompt, narration or duration for shot edits. Re-read after conflicts. Verify saved changes in Production → Reload revision.
3. To start a new project, call `movie_create_project` with a title; it returns the project ID and head. For work produced elsewhere, call `movie_create_story` with project, head and title, then `movie_add_shot` with scene and duration, then `movie_import` with the shot and an absolute media path. Each call returns the head for the next one. Folders on disk are not discovered automatically. Imported takes stay unapproved until a person approves them in Storyboard.
4. Use `movie_check` to verify the GPU endpoint. Preview `movie_render` with project, story, head, shot and stage (keyframe, reference or motion). For reference or motion, pass a `referenceId` from `movie_read` to choose the input image. Only set submit to true with explicit approval for a real job. Use `movie_refresh` with project, returned head and job to retrieve results from the agent. Approve takes in Storyboard.

The Chromium smoke uses scratch data and exercises prompt extraction, notebook revisions and preset loading. The movie MCP test uses an in-memory SDK client and no inference.
