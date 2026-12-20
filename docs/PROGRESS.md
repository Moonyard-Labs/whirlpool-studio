# Progress
M0 complete. Node 26.10, npm ci, copied .env.example locally, npm run dev:web_v1 → Chromium login. npm run check clean, lint three warnings. npm test: 199 pass, two pre-existing desktop projects.watch.test.ts failures (claimed write and manifest emit unexpected directory event). 

M1: studio/ Solid shell and Node server, schema v1, project repositories, series labels, explicit save, search, recent stories, stale revision rejection. npm run studio; npm run studio:check passed. Chromium studio/browser.mjs created and reopened sample data on a temporary workspace. Single operator only. 

M2: studio/agent.ts and creative.tsx add constrained proposal parsing, side-by-side versions, explicit promotion and structured shot editing. Migrates v1 on read. Two tests passed, Chromium reopening retested on :4322. No live Codex inference verified. 

M3 and initial M5/6 integration: CAS media, takes and approval, mock canvas color bars, compare revisions, selective restore, new desktop TSX cuts. Chromium smoke passed through Restore as alternative; upstream init/compile + applyEdits trim + recompile passed (fixture MP4 header, not decoding). No live playback, browser timeline, or render verified. Next: ComfyUI queue.
