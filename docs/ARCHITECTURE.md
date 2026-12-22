# Architecture

Whirlpool extends the SolidJS editor in `apps/web`. The dashboard and story workspace share navigation, controls, icons, Tailwind tokens and typography. The workspace lives in `apps/web/src/workspace/`; `desktop.tsx` mounts it under Electron’s local `/workspace` route and `browser.tsx` is the account-free Chromium entry. Both use `apps/web/vite.config.ts`. The workspace **MCP** page and dashboard **MCP & CLI** view share the agent switches and server URL card in `apps/web/src/components/mcp/sections.tsx`; desktop uses the existing IPC config writer. The workspace page also renders copy-ready per-harness setup scripts with a locally stored access token from `apps/web/src/components/mcp/scripts.ts`; the browser workspace keeps the scripts while explaining that agent switches live in the desktop app. See [project rules](../AGENTS.md).

The dashboard route is available without a session on both hosts. Account views and cloud API calls require authentication. See [Cloud features and sign-in](CLOUD_FEATURES.md) for the account-linked features and separate service credentials.

The story **Overview** shares the selected shot, draft and revision with the dedicated workspace pages. It reuses the writing, shot details, take review, production notebook, job controls, cuts and history. Writing, shot details, prompts and the notebook share a Markdown field view with an explicit edit mode. Markdown formatting affects the preview only. Save and generation use the original field values. Quick generation uses the existing ComfyUI submission command with a fresh seed for each preset sampler. Browsing alternatives is local to the view. Each shot retains one approved take.

The workspace polls a read-only command for the open project’s submitted jobs. The host looks up each saved prompt on its configured ComfyUI endpoint and uses short-lived, per-job WebSockets for node progress. The workspace automatically refreshes terminal jobs through the revision-checked job handler. It merges registered takes into the current draft so unsaved fields and pending approval choices survive the refresh.

The image and video controls keep separate reference choices per shot. A submission names a saved project image by ID, and the host resolves it to immutable media and records the resolved file with the job. Reference uploads use the project media store and have their own records. A shot’s take list and approval are independent of reference selection.

## Hosts

- Desktop: `client.ts` calls the existing preload bridge. `apps/desktop/src/workspace.ts` lazily acquires the workspace, validates media identifiers, and returns media bytes over IPC. The renderer creates scoped object URLs and revokes them on cleanup. Desktop does not require a running HTTP server.
- Browser: `npm run studio` builds the same views in workspace mode. `studio/server.ts` serves the bundle, byte-range media and JSON commands on loopback. No Electron emulation, executable composition code, or graphical timeline in the browser. This host is for one trusted operator, not public hosting.
- Both: `studio/service.ts` parses commands, dispatches Git operations, generation, proposals and cuts, and owns `.studio-lock` until host exit. Only one host at a time may own a given `WHIRLPOOL_HOME`. The editor by itself does not acquire this lock.

## Projects and media

Each story project is an atomic JSON document with Git history and immutable media. Explicit saves check the current revision. Agent output must be structured and reviewable. A new composition copies approved takes into a new folder and emits `index.tsx`. Editorial timing then belongs to TSX. Never regenerate over hand edits.

Deleting a take or uploaded generation reference commits a new revision. Deleting an approved take also clears its approval. Media files stay available to earlier revisions, existing cuts and generation records.

Desktop opens that folder through the existing project host, which registers the project before navigating to the standard timeline. The Assets panel can copy other takes, including unapproved alternatives, into the current library folder without changing story approval. The browser displays the folder path for manual opening. Both hosts can reload a cut and explicitly record desktop edits.

## Private GitHub sync

Both hosts dispatch explicit repository commands through `studio/service.ts`. Project settings accepts a repository name and masked token. The host checks the repository before recording its name in SQLite. Tokens are held in memory per project and repository, cleared on disconnect or host shutdown and never returned to the renderer. The host sends credentials only to the fixed GitHub API origin with redirects disabled. `studio/github.ts` verifies private visibility and uses the [Contents API](https://docs.github.com/en/rest/repos/contents) for a single data file. Strict story validation excludes job graphs and executable cut sources. No checkout or local Git history is uploaded.

Under the workspace lock, `studio/settings.ts` opens `WHIRLPOOL_HOME/settings.sqlite` on first use through Node’s built-in SQLite driver. The `project_repositories` table associates projects with repository names. The `repository_sync` table stores the last matching blob SHA and shared content digest per project, repository and branch. Disconnecting a repository removes its sync rows through a foreign key cascade. A check can establish a common base when both copies match. Writes recheck the local revision and remote SHA. Updates supply GitHub with the expected blob SHA. Divergent copies block both directions. Imports initialize a new project directory exclusively. Pulls preserve local jobs, cuts, approved drafts and registered takes.

## Shared movie production

The optional story production notebook travels with project.json and Git revisions. Older stories display playbook defaults until edited. Shot prompts remain on the storyboard. Both hosts import the same data-only presets from studio/movie.ts. The desktop MCP session injects its existing lazy workspace executor into studio/movie-mcp.ts. The local stdio bridge forwards those same tools to the running loopback host with its required Origin. Neither adapter opens a second store. Updates merge selected fields against the supplied revision and use the normal save command. MCP render accepts only named presets and defaults to preview. Project, story, shot and import tools use the existing create, add, save and attach commands. `movie_import` reads the agent-supplied absolute path in the MCP process and passes only bytes to the workspace command; the file must be PNG, JPEG, WebP, WebM or MP4, up to 65 MB. Agents cannot approve a take through these tools.
