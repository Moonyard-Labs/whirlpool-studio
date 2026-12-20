# Progress
M0 complete. Node 26.10, npm ci, copied .env.example locally, npm run dev:web_v1 → Chromium login. Full baseline check log shows encoder TS2339 (missing showSaveFilePicker ambient type), lint three warnings. npm test: 199 pass, two pre-existing desktop projects.watch.test.ts failures (claimed write and manifest emit unexpected directory event).

M1: studio/ Solid shell and Node server, schema v1, project repositories, series labels, explicit save, search, recent stories, stale revision rejection. npm run studio; npm run studio:check passed. Chromium studio/browser.mjs created and reopened sample data on a temporary workspace. Single operator only.

M2: studio/agent.ts and creative.tsx add constrained proposal parsing, side-by-side versions, explicit promotion and structured shot editing. Migrates v1 on read. Two tests passed, Chromium reopening retested on :4322. No live Codex inference verified.

M3 and initial M5/6 integration: CAS media, takes and approval, mock canvas color bars, compare revisions, selective restore, new desktop TSX cuts. Chromium smoke passed through Restore as alternative; upstream init/compile + applyEdits trim + recompile passed (fixture MP4 header, not decoding). No live playback, browser timeline, or render verified.

M4 slice: Production imports API graphs, maps prompts and approved image inputs, sends to configured ComfyUI, persists IDs, supports explicit retrieval and pending cancellation. Three Node tests plus one upstream integration test passed, including HTTP fixture recovery and unreachable endpoint. Real GPU not verified. Live Codex CLI returned three structured alternatives for a synthetic lighthouse premise.

M5: studio/timeline.ts and review.tsx load actual cut source, record explicit Git snapshots, validate numeric Codex changes and fork via upstream applyEdits. Chromium LIVE_CODEX=1 passed: a manual file trim survived a live Codex x-position proposal and original was unchanged. Not a GUI drag test.

M6: added sample project, shot thumbnail sequence view, browser WebCodecs mock zoom clip, ranged media reads, migration and rollback coverage. Four Node tests, one Vitest integration and Chromium live Codex smoke with WebM decode passed. Upstream rerun: 198 pass, three watcher failures (also temp file case); encoder type failure confirmed in original baseline.

## Latest verification and remaining scope

Isolated macOS watcher echo fix with same-named child regression test, plus missing encoder File System Access ambient types. npm test now 202/202, npm run check passed, npm run lint passed (three existing warnings), npm run studio:check passed (four Node + one Vitest), npm run studio HTTP 200. Chromium scratch workflow passed with live Codex preserving a manual TSX trim and a locally encoded/decoded mock WebM. See DEVELOPMENT for reproducible commands.

Current milestone: vertical-slice acceptance, not a production release. Browser editing of metadata works; upstream Electron still owns graphical timeline, playback and final export. No actual GUI drag, full render, or real ComfyUI model inference validated. Test the configured GPU and desktop handoff next. Then add an authenticated browser project host for the existing editor, job reconciliation and full production provenance, shared reference registries, structured series and episodes, persisted chat sessions, automated selective rebuild planning, and additional worker contracts. No Blender, 3D, audio generation, native FFmpeg orchestration, collaboration or remote application hosting implemented.
