import { z } from 'zod';
export const id = z.uuid(),
  title = z.string().trim().min(1).max(160);
export const draft = z.strictObject({ id, title, text: z.string().max(200000) });
export const spec = z.strictObject({
  scene: title,
  narration: z.string(),
  duration: z.number().positive().max(86400),
  camera: z.string(),
  action: z.string(),
  lighting: z.string(),
  location: z.string(),
  characters: z.string(),
  prompt: z.string(),
  videoPrompt: z.string(),
});
export const assetName = z.string().regex(/^[a-f0-9]{64}\.(png|jpg|webp|mp4|webm)$/);
const referenceFile = assetName.refine((file) => !isVideo(file), 'Choose a PNG, JPEG or WebP image');
const referenceName = z.string().trim().min(1).max(255);
const generationAsset = z.strictObject({ id, file: referenceFile, name: referenceName });
export const takeSchema = z.strictObject({
  id,
  file: assetName,
  source: title,
  created: z.string(),
  input: z.string(),
});
export type Take = z.infer<typeof takeSchema>;
export const shotSchema = spec.extend({
  id,
  sceneId: id,
  takes: z.array(takeSchema).default([]),
  approvedTake: id.nullable().default(null),
});
export function inputs(s: Shot) {
  return JSON.stringify(
    spec.parse(Object.fromEntries(Object.keys(spec.shape).map((k) => [k, s[k as keyof Shot]]))),
  );
}
export function isVideo(file: string) {
  return /\.(webm|mp4)$/.test(file);
}
export type Shot = z.infer<typeof shotSchema>;
const note = z.string().max(16000);
export const notebook = z.strictObject({
  library: note.optional(),
  memory: note,
  style: note,
  voice: note,
  foley: note,
  edit: note,
  handoff: note,
});
export const shortDefaults = {
  library: '',
  memory: '',
  style: 'Keep character identity and prop scale consistent. Name each reference and what stays still. One action per clip.',
  voice: 'Wise captain · en-gb · Kokoro bm_george 50%, bm_lewis 35%, am_santa 15% · pitch 0.93 · speed 0.88. Audition and verify wording.',
  foley: 'No speech, no voices, no music. Regenerate effects after retiming. Duck by half under speech. Mix near −18 LUFS.',
  edit: '1080×1920 · 30 fps. Keep speech and comic beats at 1×. Close gaps over 180 ms to 100 ms. Highlight spoken words yellow using voice-only timestamps. Check captions, freezes, black frames and loudness.',
  handoff: '',
};
export const storySchema = z.strictObject({
  id,
  title,
  production: notebook.optional(),
  series: z.string().max(160),
  premise: z.string().max(30000),
  duration: z.int().min(1).max(86400),
  updated: z.string(),
  script: z.string().max(200000),
  drafts: z.array(draft),
  approved: id.nullable(),
  shots: z.array(shotSchema),
});
export const workflow = z.strictObject({
  imageEdit: z.literal(true).optional(),
  graph: z.record(
    z.string(),
    z.object({ class_type: z.string(), inputs: z.record(z.string(), z.unknown()) }).passthrough(),
  ),
  prompt: z.string().regex(/^[\w-]+\.[\w-]+$/),
  reference: z.union([z.literal(''), z.string().regex(/^[\w-]+\.[\w-]+$/)]),
  output: z.string().regex(/^[\w-]+$/),
});
export const jobSchema = z.strictObject({
  id,
  story: id,
  shot: id,
  created: z.string(),
  input: z.string(),
  graph: workflow,
  hash: z.string(),
  endpoint: z.string(),
  remote: z.string(),
  status: z.enum(['submitting', 'queued', 'failed', 'complete', 'cancelled']),
  error: z.string(),
  reference: assetName.nullable(),
  output: assetName.nullable(),
});
export type Job = z.infer<typeof jobSchema>;
export type JobProgress =
  | { phase: 'queued'; position: number }
  | { phase: 'running'; node?: string; steps?: { value: number; max: number } }
  | { phase: 'ready' | 'interrupted' | 'missing' }
  | { phase: 'failed' | 'unavailable'; detail: string };
export const cutSchema = z.strictObject({
  id,
  story: id,
  source: z.string().max(300000),
  created: z.string(),
});
export type CutRecord = z.infer<typeof cutSchema>;
export const timing = z.strictObject({
  field: z.enum(['start', 'end', 'sourceIn', 'volume', 'x', 'y', 'rotation', 'opacity']),
  value: z.number().min(-100000).max(100000),
});
export const projectSchema = z.strictObject({
  schema: z.literal(2),
  id,
  title,
  cuts: z.array(cutSchema).default([]),
  jobs: z.array(jobSchema).default([]),
  generationAssets: z.array(generationAsset).optional(),
  stories: z.array(storySchema),
});
export type Story = z.infer<typeof storySchema>;
export type Project = z.infer<typeof projectSchema>;
export type Snapshot = { project: Project; head: string };
export type ReferenceAsset = { id: string; file: string; label: string };
export type WorkspaceAsset = z.infer<typeof workspaceAsset>;
const workspaceAsset = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('reference'), id }),
  z.strictObject({ kind: z.literal('take'), id, story: id, shot: id }),
]);
export function referenceAssets(project: Project): ReferenceAsset[] {
  return [
    ...(project.generationAssets ?? []).map(({ id, file, name }) => ({ id, file, label: name })),
    ...project.stories.flatMap((story) => story.shots.flatMap((shot, shotIndex) =>
      shot.takes.filter((take) => !isVideo(take.file)).map((take, index) => ({
        id: take.id,
        file: take.file,
        label: `${story.title} / Shot ${shotIndex + 1} · ${shot.scene} / Image ${index + 1} · ${take.source}`,
      })),
    )),
  ];
}
export function newStory(name: string): Story {
  return {
    id: crypto.randomUUID(),
    title: title.parse(name),
    series: '',
    premise: '',
    duration: 30,
    updated: new Date().toISOString(),
    script: '',
    drafts: [],
    approved: null,
    shots: [],
  };
}
export function sampleStory() {
  const story = newStory('Signal at dawn');
  story.series = 'Coastal mysteries';
  story.premise =
    'A lighthouse keeper receives a distress signal from a ship that has not sailed in forty years.';
  story.script =
    'Before sunrise the light flashed three times. No ship was in sight. Then the old radio spoke my name.';
  story.shots = [
    'An unlit lighthouse at sea',
    'Three flashes through fog',
    'The keeper turns toward the radio',
  ].map((action, i) =>
    shotSchema.parse({
      id: crypto.randomUUID(),
      sceneId: crypto.randomUUID(),
      scene: ['Watch', 'Signal', 'Reply'][i],
      duration: 10,
      action,
      characters: 'Keeper',
      location: 'Lighthouse',
      camera: ['Wide', 'Low angle', 'Close-up'][i],
      lighting: 'Pre-dawn',
      narration: story.script.split('. ')[i],
      prompt: action,
      videoPrompt: 'Slow push in',
    }),
  );
  return story;
}
export function migrate(value: unknown): Project {
  const old = z
    .object({
      schema: z.literal(1),
      id,
      title,
      stories: z.array(storySchema.omit({ drafts: true, approved: true, shots: true })),
    })
    .safeParse(value);
  if (old.success)
    return {
      ...old.data,
      schema: 2,
      cuts: [],
      jobs: [],
      stories: old.data.stories.map((s) => ({ ...newStory(s.title), ...s })),
    };
  return projectSchema.parse(value);
}
export const ask = z.strictObject({
  mode: z.enum(['alternatives', 'breakdown', 'shot']),
  instruction: z.string().trim().min(1).max(4000),
  story: id,
  selected: id.nullable(),
});
export type Ask = z.infer<typeof ask>;
export type Proposal =
  | { mode: 'alternatives'; drafts: Story['drafts'] }
  | { mode: 'breakdown'; shots: Shot[] }
  | { mode: 'shot'; shot: Shot };
export function validateStory(s: Story) {
  for (const shot of s.shots)
    if (shot.approvedTake && !shot.takes.some((t) => t.id === shot.approvedTake))
      throw Error('Missing take');
  const ids = [...s.shots, ...s.drafts].map((d) => d.id);
  if (new Set(ids).size !== ids.length) throw Error('Duplicate identifier');
  if (s.approved && s.drafts.find((d) => d.id === s.approved)?.text !== s.script)
    throw Error('Approved script mismatch');
}
export const base = z.object({ project: id, head: z.string().regex(/^[0-9a-f]{40,64}$/) });
export const repository = z
  .string()
  .regex(/^[a-zA-Z0-9-]{1,39}\/[a-zA-Z0-9_.-]{1,100}$/)
  .refine((v) => !['.', '..'].includes(v.split('/')[1]));
const blob = z.string().regex(/^[a-f0-9]{40}$/);
const token = z.string().trim().min(1).max(512).regex(/^[A-Za-z0-9_-]+$/);
export type RepositoryConnection = { repo: string; connected: boolean };
const github = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('connect'), local: base.optional(), token }),
  base.strict().extend({ action: z.literal('disconnect') }),
  z.strictObject({ action: z.literal('check'), local: base }),
  base.strict().extend({ action: z.literal('push'), sha: blob.nullable() }),
  base.strict().extend({ action: z.literal('pull'), sha: blob }),
  z.strictObject({ action: z.literal('import'), sha: blob, token }),
]);
export type RepositoryStatus = {
  sha: string | null;
  remote?: { id: string; title: string; stories: number; approvals: number };
  state: 'empty' | 'other' | 'synced' | 'ahead' | 'behind' | 'conflict' | 'deleted';
};
export const command = z.discriminatedUnion('op', [
  z.object({ op: z.literal('list') }),
  z.strictObject({ op: z.literal('repositories'), project: id }),
  z.strictObject({ op: z.literal('github'), repo: repository, sync: github }),
  z.object({ op: z.literal('checkComfy') }),
  z.strictObject({ op: z.literal('jobProgress'), project: id, story: id.optional() }),
  z.object({ op: z.literal('create'), title, sample: z.boolean().optional() }),
  z.object({ op: z.literal('open'), project: id }),
  base.extend({ op: z.literal('add'), title }),
  base.extend({ op: z.literal('save'), story: storySchema, approve: id.optional() }),
  base.extend({ op: z.literal('propose'), ask }),
  base.extend({ op: z.literal('history') }),
  base.extend({ op: z.literal('submit'), story: id, shot: id, workflow, referenceId: id.optional() }),
  base.extend({ op: z.literal('uploadReference'), name: referenceName, data: z.base64().max(86666668) }),
  base.strict().extend({ op: z.literal('deleteAsset'), asset: workspaceAsset }),
  base.extend({ op: z.enum(['refresh', 'cancel', 'abandon']), job: id }),
  base.extend({
    op: z.literal('attach'),
    story: id,
    shot: id,
    data: z.base64(),
    source: z.enum(['Import', 'Mock test card', 'Mock zoom clip']),
  }),
  base.extend({ op: z.literal('readCut'), cut: id }),
  base.extend({ op: z.literal('recordCut'), cut: id, digest: z.string() }),
  base.extend({
    op: z.literal('suggestCut'),
    cut: id,
    digest: z.string(),
    shot: id,
    instruction: z.string().trim().min(1).max(4000),
  }),
  base.extend({ op: z.literal('forkCut'), cut: id, digest: z.string(), shot: id, patch: timing }),
  base.extend({
    op: z.literal('compose'),
    story: id,
    width: z.int().min(16).max(8192),
    height: z.int().min(16).max(8192),
  }),
  base.extend({ op: z.literal('inspect'), revision: base.shape.head }),
]);
export type Command = z.infer<typeof command>;

export type CutView = {
  folder: string;
  cut: CutRecord;
  source: string;
  digest: string;
  snapshot: Snapshot;
};
