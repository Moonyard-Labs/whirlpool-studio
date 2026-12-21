# Whirlpool Studio project rules

## One application, two hosts

- Extend the existing editor. `apps/web/src/workspace/` owns all story UI. Mount the same Solid components in the desktop route and the local browser entry. Local Electron work must not require a Diffusion Studio account; keep sign-in available for cloud features. Do not create a second frontend, theme, component library, Vite config, or timeline.
- Use the editor's SolidJS, TypeScript, Tailwind v4, Kobalte, `@/components/ui`, `@/components/dashboard/navigation`, icons and `@/index.css` tokens. Extract shared primitives rather than duplicating them. Use `@/components/ui/select-menu` for single-choice dropdowns; do not add native `<select>` controls or local menu styling. Scope any workspace-specific layout styles to `.workspace`; no global resets, hardcoded theme colors or platform-specific UI forks.
- Use the existing router, project host, asset library, timeline and export providers. Open cuts via `openProjectFolder` and `projectRoute`; preserve return navigation. Use `AssetLibrary.store` for copied takes. Preserve authentication for cloud features and do not bypass project initialization or permission checks. Keep [the cloud feature inventory](docs/CLOUD_FEATURES.md) current.
- Keep Node-only implementation in `studio/` and Electron adapters in `apps/desktop/src/`. `studio/service.ts` owns validated command dispatch for both hosts. Browser code must not import Node services, secrets or executable project code. No renderer-supplied filesystem paths for workspace commands. Preserve loopback, Origin, Tailscale identity and media-name checks.

## Data and ownership

- Maintain one writer per `WHIRLPOOL_HOME`, revision checks, explicit approval, immutable media and non-overwriting cut folders. The storyboard is not authoritative over hand-edited TSX. Never reset user projects or automatically remove an existing lock.
- Keep real worker submissions, paid inference, publishing and releases opt-in. Never commit credentials or local `.env` files. Preserve MPL notices, upstream attribution and Whirlpool branding. Do not overwrite unrelated work in progress.

## Verification

- Run `npm run studio:check`, `npm run lint` and the affected builds. Use the scratch Chromium workflow in `docs/DEVELOPMENT.md` for UI changes. Check dashboard → story workspace → timeline → return and asset import on desktop when available. Report untested flows explicitly.
- Keep `README.md`, `docs/ARCHITECTURE.md` and `docs/DEVELOPMENT.md` consistent with the current implementation. Treat historical progress notes as records, not project policy.
