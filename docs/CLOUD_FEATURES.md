# Cloud features and sign-in

The web and Electron dashboards open without a Diffusion Studio account. Electron also opens the local story workspace and project editor without an account. Use **Settings & sign-in → Account** on the dashboard or **Sign in** in the project menu for cloud features. The non-Electron project editor requires sign-in. The separate local Chromium workspace (`npm run studio`) needs no Diffusion Studio account for writing, importing media, mock generation or preparing a cut. It does not host the graphical timeline. See [Development](DEVELOPMENT.md) for local setup.

## Diffusion Studio account features

| Feature | Code to review when changing sign-in |
| --- | --- |
| Sign-in, account profile and avatar, linked identities, email preferences, account deletion | `apps/web/src/context/auth.tsx`, `apps/web/src/components/dashboard/account-view.tsx`, `apps/web/src/hooks/use-avatar.ts` |
| Plans and subscriptions, credit balances and top-ups, checkout, billing details and invoices | `apps/web/src/components/dashboard/`, `apps/web/src/lib/checkout.ts`, `apps/web/src/components/upgrade-dialog.tsx`, `apps/web/src/components/purchase-success.tsx` |
| Hosted AI generation: model catalog and estimates, asset uploads, job submission, polling, cancellation, and history (including asset inspection and reusing settings) | `apps/web/src/components/genai/`, `apps/web/src/lib/jobs.ts`, `apps/web/src/lib/uploads.ts`, `apps/web/src/dapi/handlers/generate.ts` |
| Hosted media processing through the editor API, including transcription and audio analysis | `apps/web/src/dapi/handlers/transcribe.ts`, `apps/web/src/dapi/handlers/listen.ts`, `apps/web/src/dapi/lib/remote.ts` |

Keep account operations and paid cloud calls authenticated by the service. The v2 API client (`apps/web/src/lib/api.ts`) requires a Supabase access token before sending cloud requests. The separate telemetry client does not. The client and route visibility are not substitutes for server-side authorization. Review direct API callers, background requests, and CLI/MCP entry points as well as visible controls when changing sign-in behavior.

## Separate service credentials and network traffic

- **Codex proposals and desktop agent chat:** the configured harness uses its own provider credentials, not the Diffusion Studio account. A proposal can send story or cut context to the provider; see [Codex proposals](AGENT_TOOLS.md).
- **ComfyUI:** local or remote, depending on configuration. Remote access can require SSH credentials or a gateway bearer token. Reference uploads go to the local workspace first. An explicit submission sends the selected reference to the configured ComfyUI endpoint. See [Generation pipelines](GENERATION_PIPELINES.md).
- **Local workspace and MCP:** loopback, Origin and Tailscale identity checks where applicable, plus any separately configured MCP access token, are distinct from Diffusion Studio sign-in. Preserve these boundaries.
- **Updates, telemetry and support:** GitHub release checks, analytics, external help links and GitHub issue reporting are separate from editor sign-in. Analytics can send events without a user bearer token; issue reporting uses `gh` credentials. Account-free operation would not by itself mean offline operation.

Update this inventory when adding a hosted feature or changing its authentication or data flow.
