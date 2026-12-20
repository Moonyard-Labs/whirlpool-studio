import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseProposal } from './agent.ts';
import { newStory, type Project, validateStory } from './model.ts';
test('proposal validation, promotion and targeted shot edit', () => {
  const s = newStory('Test');
  const p: Project = {
    id: crypto.randomUUID(),
    title: 'Project',
    schema: 2,
    cuts: [],
    jobs: [],
    stories: [s],
  };
  const args = { story: s.id, selected: null, instruction: 'test', mode: 'alternatives' as const };
  const response = { drafts: ['A', 'B', 'C'].map((text) => ({ title: text, text })) };
  const proposal = parseProposal(args, p, response);
  assert.equal(proposal.mode, 'alternatives');
  s.drafts = proposal.drafts;
  s.approved = s.drafts[0].id;
  s.script = 'A';
  validateStory(s);
  assert.throws(() => validateStory({ ...s, script: 'B' }));
  const breakdown = parseProposal({ ...args, mode: 'breakdown' }, p, {
    shots: [
      {
        duration: 2,
        scene: 'A',
        narration: 'Hello',
        camera: 'wide',
        action: '',
        location: '',
        characters: '',
        lighting: 'day',
        prompt: '',
        videoPrompt: '',
      },
    ],
  });
  assert.equal(breakdown.mode, 'breakdown');
  s.shots = breakdown.shots;
  const patch = parseProposal({ ...args, mode: 'shot', selected: s.shots[0].id }, p, {
    changes: [{ field: 'camera', value: 'low' }],
  });
  assert.equal(patch.mode, 'shot');
  assert.deepEqual(patch.shot, { ...s.shots[0], camera: 'low' });
});
