# Progress
M0 complete. Node 26.10, npm ci, copied .env.example locally, npm run dev:web_v1 → Chromium login. Full baseline check log shows encoder TS2339 (missing showSaveFilePicker ambient type), lint three warnings. npm test: 199 pass, two pre-existing desktop projects.watch.test.ts failures (claimed write and manifest emit unexpected directory event). 

M1: studio/ Solid shell and Node server, schema v1, project repositories, series labels, explicit save, search, recent stories, stale revision rejection. npm run studio; npm run studio:check passed. Chromium studio/browser.mjs created and reopened sample data on a temporary workspace. Single operator only. 

M2: studio/agent.ts and creative.tsx add constrained proposal parsing, side-by-side versions, explicit promotion and structured shot editing. Migrates v1 on read. Two tests passed, Chromium reopening retested on :4322. No live Codex inference verified. 

M3 and initial M5/6 integration: CAS media, takes and approval, mock canvas color bars, compare revisions, selective restore, new desktop TSX cuts. Chromium smoke passed through Restore as alternative; upstream init/compile + applyEdits trim + recompile passed (fixture MP4 header, not decoding). No live playback, browser timeline, or render verified. 

M4 slice: Production imports API graphs, maps prompts and approved image inputs, sends to configured ComfyUI, persists IDs, supports explicit retrieval and pending cancellation. Three Node tests plus one upstream integration test passed, including HTTP fixture recovery and unreachable endpoint. Real GPU not verified. Live Codex CLI returned three structured alternatives for a synthetic lighthouse premise. 

M5: studio/timeline.ts and review.tsx load actual cut source, record explicit Git snapshots, validate numeric Codex changes and fork via upstream applyEdits. Chromium LIVE_CODEX=1 passed: a manual file trim survived a live Codex x-position proposal and original was unchanged. Not a GUI drag test. 

M6: added sample project, shot thumbnail sequence view, browser WebCodecs mock zoom clip, ranged media reads, migration and rollback coverage. Four Node tests, one Vitest integration and Chromium live Codex smoke with WebM decode passed. Upstream rerun: 198 pass, three watcher failures (also temp file case); encoder type failure confirmed in original baseline. Next: isolate compatibility fixes and rerun.
