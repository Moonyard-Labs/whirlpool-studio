<p align="center">
  <img src="apps/web/public/mark.svg" width="132" height="132" alt="Whirlpool Studio logo" />
</p>

<h1 align="center">Whirlpool Studio</h1>

<p align="center">A local workspace for writing, storyboarding, and preparing video for the edit.</p>

Whirlpool Studio takes a story from premise to editable cut. Write and compare script drafts, break an approved script into shots, and review image and video takes before assembling them into a composition. Each project keeps its own Git history, so you can revisit creative decisions without overwriting the current cut.

**Status:** Whirlpool Studio is in active development. Desktop and browser share one story workspace for writing, storyboarding, generation, take review and cut assembly. Desktop also provides the graphical timeline, composition playback and final export. The browser workspace is designed for one trusted local operator, not shared or public hosting.

## Share a production

Open **Project settings** in the story workspace and enter a private GitHub repository and access token. You can connect several repositories per project, push saved production state, import a teammate’s project or pull updates. Each push creates a GitHub commit. SQLite keeps connections and sync history local to the workspace. Access tokens last for the host session. Media, timeline files and worker jobs stay local. See [private GitHub setup](docs/DEVELOPMENT.md#private-github-sync) for token permissions and conflict handling.

## Quick start

Previously packaged desktop builds are available in [GitHub beta releases](https://github.com/Moonyard-Labs/whirlpool-studio/releases) for Apple Silicon macOS and Windows x64. See [how desktop updates work](docs/RELEASING.md).

You’ll need Git, npm, Node.js 24.12+ (tested on Node.js 26), and a Chromium-based browser.

```sh
git clone https://github.com/Moonyard-Labs/whirlpool-studio.git
cd whirlpool-studio
npm ci
npm run studio
```

Open [http://127.0.0.1:4321](http://127.0.0.1:4321). No account, `.env` file, or external model service is needed for the sample workflow.

### Integrated desktop workflow (source build)

Follow the [desktop setup](docs/DEVELOPMENT.md) and run `npm run dev`. Select **Story workspace** on the dashboard; no account is needed for local projects, editing or export. Sign in from **Settings & sign-in → Account** for [Diffusion Studio cloud features](docs/CLOUD_FEATURES.md). After building a composition in **Edit**, choose **Open in timeline**. In the editor's Assets panel, **Import story take** copies a saved alternative into the current folder without changing approval. Use **Back to story workspace** in the project menu to return.

Use one host at a time for a given workspace directory. Quit the desktop app or stop the browser server before switching hosts. The web dashboard (`npm run dev:web_v1`) also opens without signing in.

Creating or opening a story brings up **Overview**. Select a shot to see its storyboard image above its video and edit the script and shot details alongside them. Story text, shot details, prompts and production notes appear as wrapped Markdown under field headings. Use each group’s Edit button to change the source text. Each generation panel shows its prompt and reference image. Pick a project image, upload a reference, or clear the selection. Video requires a reference and initially uses the approved storyboard image when one exists. Save prompt changes before generating alternatives. Use the arrows to compare takes without changing approval.

### Go from sample story to cut

1. On an empty workspace, click **Try sample project** and open its story.
2. In **Storyboard**, select a shot and click **Mock · add test card**. Click **Approve take**, then **Save revision**.
3. Click **Mock · zoom** to turn the approved image into a short WebM. Preview it, approve it, and save again. These are test fixtures, not AI-generated media.
4. In **Edit**, click **Build desktop composition**. Whirlpool shows the path to a new folder with an editable `index.tsx`. In desktop, select **Open in timeline**. From the browser, open that folder in the desktop editor to trim, preview, or export. Building another cut leaves the existing folder intact.

## What you can do

| Stage | What Whirlpool Studio does |
| --- | --- |
| Write | Develop a premise, compare script alternatives, and explicitly approve a version. |
| Storyboard | Set shot order, duration, camera, action, narration, and generation prompts. |
| Review takes | Import local media, preview alternatives, and choose what goes into the cut. Use the trash icon or right-click **Delete** to remove unwanted takes and uploaded generation references. |
| Assemble | Build a new editable composition from approved takes in shot order. Shots without approved takes leave gaps. |
| Revisit | Review saved revisions and restore an earlier script as a new alternative without rolling back the project. |

## Optional integrations

- **MCP agents** can be attached to the story workspace from its **MCP** page. The desktop page toggles installed agents such as Claude Code, Cursor, VS Code, Codex, Gemini CLI, Windsurf or OpenCode, and both hosts offer a copy-ready per-harness setup script with an access token plus the server URL for another client.
- **Codex** can propose alternate scripts, shot breakdowns, and focused edits. Install and sign in to the Codex CLI to use it. Requests send story or cut context to the configured Codex service; proposals are reviewed before they’re applied. See [Codex proposals](docs/AGENT_TOOLS.md).
- **ComfyUI** can generate takes from your own API-format workflows. Overview and Production show queue position and execution progress. The open workspace automatically imports finished takes for the current project. The default endpoint is `http://127.0.0.1:8188`. Set `COMFY_URL` to use another private endpoint. See [generation setup and job recovery](docs/GENERATION_PIPELINES.md).

## Storage and configuration

Projects are stored in `~/Whirlpool` by default. Set `WHIRLPOOL_HOME` to use another workspace, or `PORT` to change the server port. Back up whole project folders: Git records document revisions, but it doesn’t track media files or the live contents of cut folders. Keep the server on loopback and use only trusted files and workflows.

See the [project file format](docs/PROJECT_SCHEMA.md) and [recovery guide](docs/DEVELOPMENT.md#recovery) for details.

## Development

Run `npm run studio:check` for type checks and tests covering the local workspace, the ComfyUI adapter, and composition write-back. The [development guide](docs/DEVELOPMENT.md) covers browser smoke tests and desktop setup. See [architecture](docs/ARCHITECTURE.md) and [project status](docs/PROGRESS.md) for implementation details and current limits.

## License

Source code is licensed under the [Mozilla Public License 2.0](LICENSE), subject to the notices in individual files.

### Movie production with Claude and other agents

Open **Production** to edit shared story memory, reusable prompts, narrator and mix notes, caption direction and the next session’s handoff. Append prompts from saved ComfyUI API JSON files, edit the shot prompts, then **Save revision**. Use **Reload revision** after an agent saves. The notebook is scoped to a story. It does not read private chat transcripts.

The desktop MCP server includes nine movie tools, including project and story creation, shots and local media import. For the browser host, keep `npm run studio` running and [configure the stdio bridge](docs/DEVELOPMENT.md#movie-mcp). Both hosts support [Klein keyframes, reference edits and LTX motion](docs/GENERATION_PIPELINES.md#movie-presets).
