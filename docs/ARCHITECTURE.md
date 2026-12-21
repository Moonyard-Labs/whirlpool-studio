# Architecture

Whirlpool extends the SolidJS editor in `apps/web`. The dashboard and story workspace share navigation, controls, icons, Tailwind tokens and typography. The workspace lives in `apps/web/src/workspace/`; `desktop.tsx` mounts it under the authenticated `/workspace` route and `browser.tsx` is the account-free local entry. Both use `apps/web/vite.config.ts`. The workspace **MCP** page and dashboard **MCP & CLI** view share the agent switches and server URL card in `apps/web/src/components/mcp/sections.tsx`; desktop uses the existing IPC config writer. The workspace page also renders copy-ready per-harness setup scripts with a locally stored access token from `apps/web/src/components/mcp/scripts.ts`; the browser workspace keeps the scripts while explaining that agent switches live in the desktop app. See [project rules](../AGENTS.md).

## Hosts

- Desktop: `client.ts` calls the existing preload bridge. `apps/desktop/src/workspace.ts` lazily acquires the workspace, validates media identifiers, and returns media bytes over IPC. The renderer creates scoped object URLs and revokes them on cleanup. Desktop does not require a running HTTP server.
- Browser: `npm run studio` builds the same views in workspace mode. `studio/server.ts` serves the bundle, byte-range media and JSON commands on loopback. No Electron emulation, executable composition code, or graphical timeline in the browser. This host is for one trusted operator, not public hosting.
- Both: `studio/service.ts` parses commands, dispatches Git operations, generation, proposals and cuts, and owns `.studio-lock` until host exit. Only one host at a time may own a given `WHIRLPOOL_HOME`. The editor by itself does not acquire this lock.

## Projects and media

Each story project is an atomic JSON document with Git history and immutable media. Explicit saves check the current revision. Agent output must be structured and reviewable. A new composition copies approved takes into a new folder and emits `index.tsx`. Editorial timing then belongs to TSX. Never regenerate over hand edits.

Desktop opens that folder through the existing project host, which registers the project before navigating to the standard timeline. The Assets panel can copy other takes, including unapproved alternatives, into the current library folder without changing story approval. The browser displays the folder path for manual opening. Both hosts can reload a cut and explicitly record desktop edits.

## Shared movie production

The optional story production notebook travels with project.json and Git revisions. Older stories display playbook defaults until edited. Shot prompts remain on the storyboard. Both hosts import the same data-only presets from studio/movie.ts. The desktop MCP session injects its existing lazy workspace executor into studio/movie-mcp.ts. The local stdio bridge forwards those same tools to the running loopback host with its required Origin. Neither adapter opens a second store. Updates merge selected fields against the supplied revision and use the normal save command. MCP render accepts only named presets and defaults to preview. Agents cannot approve a take through these tools.
