# Generation pipelines

Mock fixtures are local and labeled: color bars or a 540×960 VP9 WebM zoom of the approved image (0.1–30s, WebCodecs). They are not inference. Import or generate an image on Storyboard, approve, save, then optionally generate and approve a video.

## ComfyUI

Default: http://127.0.0.1:8188. For remote ComfyUI on a GPU workstation, keep port 8188 private. On macOS/Linux, verify the host fingerprint and sign in once with OpenSSH. Then create `.env.studio.local` at the repository root (ignored by Git):

    COMFY_SSH=user@gpu-host
    COMFY_SSH_KEY=~/.ssh/my_key

Restart `npm run studio` and click **Production → Test connection** to see the endpoint, ComfyUI version and GPU. The key path is optional with an SSH agent or configured host alias. Set `COMFY_SSH_PORT` for a custom SSH port and `COMFY_REMOTE_PORT` if ComfyUI doesn't use 8188. Studio requires a known host and noninteractive authentication. It lazily forwards to the remote machine's loopback through a private Unix socket, reconnects on the next request after SSH exits, and closes the tunnel on normal shutdown. No local TCP port is opened. The endpoint (including user and host, but not key or token) is saved with jobs. Use an SSH alias if you don't want the hostname in history.

Alternatively, set `COMFY_URL` **instead of** `COMFY_SSH` for an HTTPS gateway or manually forwarded loopback URL. Optional `COMFY_TOKEN` is a server-side Bearer token. Never store secrets in a workflow; graphs are committed.

**GPU smoke test:** **Load FLUX.3 Klein example** fills the mappings for [this graph](examples/flux3-klein-api.json) (prompt `3.text`, output `9`, no reference). Verify the model filenames before submitting. For an automated test run `node --env-file-if-exists=.env.studio.local studio/comfy-live.mjs`. It submits one real job if the queue is idle, reconnects, verifies recovery and saves a 512×512 PNG in a scratch workspace. The remote output remains on ComfyUI.

1. Run a trusted workflow in your installation, with the models and custom nodes it requires. Export API format, not the UI graph. Production accepts a JSON object keyed by node IDs with class_type and inputs.
2. Select a saved shot. In Overview, choose an existing project image or upload a new reference for either generation panel. Image generation uses the text-to-image preset with no reference and the Klein edit preset with a reference. LTX video needs one starting image. In Production, map a prompt string input, the output node ID and, for a reference workflow, a LoadImage string input. Choose the reference and select the image prompt for image edits or the motion prompt for video. Set seed, parameters and models directly in JSON.
3. Submit explicitly. Overview and Production update the job’s queue position or execution status every few seconds. ComfyUI nodes that emit progress display their current step count. Studio automatically imports the first file from the mapped output while the project is open in the story workspace. **Cancel pending** removes a queued ID only. Inspect and approve PNG, JPEG, WebP, MP4 or WebM takes on Storyboard. The adapter targets small outputs (256 MB declared length limit).
4. Reload the stored graph with Load workflow. Request identity includes endpoint, shot ID/spec, graph including mappings, and reference name. Completed and active duplicates are blocked; change the seed to request a variation. Generation never automatically replaces an approved take.

Submission intent is saved before network work. A returned prompt ID survives restart, and tracking and import resume when you reopen the project in the story workspace. Studio retries status and import failures while the workspace is open. If the prompt response was lost or Studio stopped during submission, use **Find in queue & history** in Production. This checks the configured endpoint’s pending and running jobs and latest 100 history entries by client ID. One unique match restores the prompt ID and resumes tracking. No match or multiple matches leave the submission unresolved and identical requests blocked. Inspect ComfyUI manually before using **Abandon locally**. This permits another submission and leaves any remote work running. A new provider should expose submit, poll and scoped cancellation, persist its identity and mapped inputs, and route outputs through media.register. Never accept provider URLs or shell code from an agent.

## Movie presets

Adapted from VIDEO_SHORT_PLAYBOOK.md and the scenes_v2 key_chest_closed and clip_s09_react API exports. Use **Append prompts** for saved CLIPTextEncode text, including negatives labeled by node. Copy the desired text into a shot prompt and save. This import does not queue a graph.

- **Keyframe** uses the existing 512×512 Klein example.
- **Reference** uses the selected image and image prompt for a 768×1344 Klein edit. Describe what must remain unchanged.
- **Motion** uses one starting image and the shot's motion prompt for each two-stage 704×1280 LTX 2.5 clip at 24 fps. Select multiple source previews in Overview or Production to submit one job per image. The preset rounds to 8n + 1 frames and limits shots to ten seconds. Reload after switching shots or changing timing. Check model names and seeds before submitting.

Voice, lip sync, Foley, map animation, retiming, captions and quality review remain external production steps. The notebook records directions for these steps. It does not execute session scripts or sync changes back to their directory.
