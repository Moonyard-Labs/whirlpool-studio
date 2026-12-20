# Generation pipelines

Mock fixtures are local and labeled: color bars or a 540×960 VP9 WebM zoom of the approved image (0.1–30s, WebCodecs). They are not inference. Import or generate an image on Storyboard, approve, save, then optionally generate and approve a video.

## ComfyUI

Default http://127.0.0.1:8188. Set COMFY_URL before npm run studio. For a GPU workstation keep ComfyUI private, e.g. ssh -N -L 8189:127.0.0.1:8188 user@gpu-host and set COMFY_URL=http://127.0.0.1:8189. Alternatively use a private HTTPS gateway and COMFY_TOKEN (Bearer, held server-side). No plain HTTP except loopback. Never store secrets in a workflow; graphs are committed.

1. Run a trusted workflow in your installation, with the models and custom nodes it requires. Export API format, not the UI graph. Production accepts a JSON object keyed by node IDs with class_type and inputs.
2. Select a saved shot. Map a string input such as 6.text and the output node ID. Leave reference blank for the image prompt. For image-to-video set a LoadImage string input such as 12.image and approve an image first. This selects videoPrompt and uploads that image. Numbers are examples, not built-in graphs. Set seed, parameters and models directly in JSON.
3. Submit explicitly. Check & retrieve requests /history/:id and /view for the first file from the mapped output. Pending cancellation only removes the individual queued ID; it does not interrupt running workers. Output file support: PNG, JPEG, WebP, MP4, WebM. Inspect and approve on Storyboard. The adapter targets small outputs (256 MB declared length limit).
4. Reload the stored graph with Load workflow. Request identity includes endpoint, shot ID/spec, graph including mappings, and reference name. Completed and active duplicates are blocked; change the seed to request a variation. Generation never automatically replaces an approved take.

Submission intent is saved before network work. A returned prompt ID survives restart; refresh manually. Network failure during polling leaves the job available to retry. If submission is unconfirmed, inspect ComfyUI history before retrying; no exactly-once submission guarantee. There is no background scheduler, streaming progress or discovery yet. A new provider should expose submit, poll and scoped cancellation, persist its identity and mapped inputs, and route outputs through media.register. Never accept provider URLs or shell code from an agent.
