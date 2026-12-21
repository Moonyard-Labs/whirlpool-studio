import klein from '../docs/examples/klein-reference.json' with { type: 'json' };
import motion from '../docs/examples/ltx-motion.json' with { type: 'json' };
import flux from '../docs/examples/flux3-klein-api.json' with { type: 'json' };
import { workflow } from './model.ts';

export const presets = ['keyframe', 'reference', 'motion'] as const;

export function movieWorkflow(stage: (typeof presets)[number], duration: number) {
  if (stage === 'keyframe')
    return workflow.parse({ graph: flux, prompt: '3.text', reference: '', output: '9' });
  if (stage === 'reference')
    return workflow.parse({
      graph: klein,
      prompt: '6.text',
      reference: '20.image',
      imageEdit: true,
      output: '12',
    });
  if (duration > 10) throw Error('Split motion into shots of 10 seconds or less');
  const graph = structuredClone(motion);
  const frames = Math.max(1, Math.round(duration * 3)) * 8 + 1;
  graph.v.inputs.length = graph.a.inputs.frames_number = frames;
  return workflow.parse({ graph, prompt: 'p.text', reference: 'f.image', output: 'sv' });
}

// Read only text encoders from API exports. Never execute an imported graph here.
export function promptNotes(name: string, raw: string) {
  const graph = workflow.shape.graph.parse(JSON.parse(raw));
  const lines = Object.entries(graph).flatMap(([node, { class_type, inputs }]) =>
    class_type === 'CLIPTextEncode' && typeof inputs.text === 'string' && inputs.text.trim()
      ? [node + ' · ' + inputs.text.trim()]
      : [],
  );
  if (!lines.length) throw Error('No CLIPTextEncode prompts in ' + name);
  return [name, ...lines].join('\n');
}
