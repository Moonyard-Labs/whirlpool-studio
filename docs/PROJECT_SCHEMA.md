# Project schema

The workspace is ~/Whirlpool unless WHIRLPOOL_HOME is set. Each UUID directory is a Git repo. studio/model.ts defines the validated JSON contract. v1 stories migrate in memory to v2; the next save records the upgrade. Unknown schema versions fail closed. Additive fields have empty defaults.

- project.json: schema, id, title, stories, jobs and cuts. IDs are UUIDs except asset names, Git hashes and provider IDs. Series is currently a story label, not a separate registry.
- Story: title, series, premise, target duration in seconds, updated timestamp, script, drafts, approved draft ID and ordered shots. The approved text must equal script. Fork before changing. Git preserves older promotions.
- Shot: scene label and sceneId, camera, action, lighting, characters and location text, narration, prompt, videoPrompt, duration, takes and approvedTake. Start times for *new* cuts are cumulative. Renaming the label does not update other shots.
- Take: ID, immutable file name, provider label, creation time and serialized shot inputs. Specification drift marks takes stale without removing approvals. Regeneration is explicit. Script edits do not rewrite shots.
- media/: SHA-256 names with sniffed extensions. Not committed. Import cap 65 MB. A temporary or unreferenced file may survive a failed operation; never prune before checking historical references.
- Job: see GENERATION_PIPELINES. Cuts: id, story ID, created and last recorded entry source. cuts/<id>/index.tsx is authoritative for manual editing. Git stores the source snapshot in JSON, not a second editable timeline. Load a cut again and record desktop changes explicitly. New forks copy only generated media names and the entry, not custom imports or auxiliary assets. Original folders are untouched.
- Git HEAD is the expected version on mutations. A workspace process lock and synchronous document commits serialize writes. Atomic rename replaces JSON; a rejected commit restores its previous bytes. Media and new cuts are created before the manifest and never overwrite originals. No distributed transaction with workers or external editors is assumed.
