import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => console.error(e));
  let cancelDelete = false;
  p.on('dialog', (d) => cancelDelete && d.message().startsWith('Delete ')
    ? d.dismiss()
    : d.accept(d.message().includes('Project') ? 'Sample' : 'Signal at dawn'));
  await p.goto(process.env.STUDIO_URL || 'http://127.0.0.1:4321');
  const click = (name) => p.getByRole('button', { name }).first().click();
  await click('Project settings');
  await p.getByRole('heading', { name: 'Private GitHub repository' }).waitFor();
  await click('New project');
  await p.getByLabel('Project name').fill('Sample');
  await p.getByRole('button', { name: 'Create', exact: true }).click();
  // Simulate connections without sending any credentials to GitHub.
  let repos = [];
  await p.route('**/api', async (route) => {
    const command = route.request().postDataJSON();
    if (command.op === 'repositories') return route.fulfill({ json: repos });
    if (command.op !== 'github') return route.continue();
    if (command.sync.action === 'connect') {
      assert.equal(command.sync.token, 'test-only');
      repos.unshift({ repo: command.repo, connected: true });
      return route.fulfill({ json: { state: 'empty', sha: null } });
    }
    assert.equal(command.sync.action, 'disconnect');
    repos = repos.filter((r) => r.repo !== command.repo);
    return route.fulfill({ json: repos });
  });
  await click('Project settings');
  for (const repo of ['team/movie', 'team/series']) {
    if (repos.length) await click('Add repository');
    await p.getByPlaceholder('owner/repository').fill(repo);
    await p.getByLabel('Access token').fill('test-only');
    await click('Connect repository');
    await p.getByText('Connected to ' + repo + '.').waitFor();
    await p.getByRole('button', { name: 'Push project' }).waitFor();
  }
  await p.getByLabel('Connected repositories').first().click();
  await p.getByRole('option', { name: 'team/movie' }).click();
  await click('Disconnect');
  await p.getByText('Repository disconnected.').waitFor();
  assert.deepEqual(
    repos.map((r) => r.repo),
    ['team/series'],
  );
  await p.unroute('**/api');
  await click('New story');
  await p.getByLabel('Story title').fill('Signal at dawn');
  await p.getByRole('button', { name: 'Create', exact: true }).click();
  await click('Edit story & script');
  const unbrokenWord = 'lighthouse'.repeat(30);
  const premise = '# An unexpected message\n\n\n\n**Keep the lantern red.**\n' + unbrokenWord + '\nLast line.';
  await p.getByLabel('Premise').fill(premise);
  await p.getByLabel('Script', { exact: true }).fill('Wake up.');
  await click('Save revision');
  await p.getByText('Save revision', { exact: false }).waitFor({ state: 'hidden' });
  await p.reload();
  await click('Signal at dawn');
  const renderedPremise = p.locator('.document-text').filter({ hasText: 'An unexpected message' });
  await renderedPremise.getByRole('heading', { name: 'An unexpected message' }).waitFor();
  await renderedPremise.getByText('Last line.', { exact: false }).waitFor();
  assert.equal(await renderedPremise.locator('strong').textContent(), 'Keep the lantern red.');
  assert.equal(await renderedPremise.locator('p').count(), 1);
  assert.ok(await renderedPremise.evaluate((el) =>
    el.scrollWidth <= el.clientWidth && el.scrollHeight === el.clientHeight));
  assert.equal(await p.getByLabel('Premise').count(), 0);
  await click('Edit story & script');
  assert.equal(await p.getByLabel('Premise').inputValue(), premise);
  await click('Done editing story & script');
  await click('Fork current script');
  await click('Edit Version 1');
  await p.getByRole('textbox', { name: 'Version 1', exact: true }).fill('Different.');
  await click('Approve version');
  await p.getByRole('button', { name: 'Approved', exact: true }).waitFor();
  await click('Add shot');
  await click('Edit image prompt');
  await p.getByRole('textbox', { name: 'Image prompt', exact: true }).fill('Lighthouse at dawn');
  await click('Edit motion prompt');
  await p.getByRole('textbox', { name: 'Motion prompt', exact: true }).fill('Slow pan');
  await click('Edit shot details');
  await p.getByLabel('Camera', { exact: true }).fill('Low');
  await click('Save revision');
  await click('Storyboard');
  await click('Generate takes');
  await click('Edit production notes');
  await p.getByRole('textbox', { name: 'Continuity and decisions', exact: true }).fill('Keep the lantern red');
  await click('Done editing production notes');
  await click('Save revision');
  await click('Reload revision');
  await p.locator('fieldset.workspace-actions:enabled').waitFor();
  await p.getByLabel('Append prompts').setInputFiles({name:'clip.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({p:{class_type:'CLIPTextEncode',inputs:{text:'Slow pan'}}}))});
  await p.locator('.document-text').filter({ hasText: 'clip.json' }).getByText('Slow pan', { exact: false }).waitFor();
  await click('Save revision');
  await p.locator('.document-text').getByText('Keep the lantern red', { exact: true }).waitFor();
  await click('LTX 2.5 · animate reference image');
  assert.equal(JSON.parse(await p.getByLabel('Workflow JSON').inputValue()).v.inputs.length, 121);
  await click('Klein · edit reference image');
  assert.ok(await p.getByLabel('Use image prompt for reference edit').isChecked());
  await click('Load FLUX.3 Klein example');
  assert.ok(JSON.parse(await p.getByLabel('Workflow JSON').inputValue())['9']);
  await click('Storyboard');
  await click('Mock · add test card');
  await click('Approve take');
  await click('Save revision');
  await click('Mock · zoom');
  await p.locator('video').waitFor({ timeout: 15000 });
  await p.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
  assert.equal(await p.locator('video').evaluate((el) => el.videoWidth), 540);
  await click('Overview');
  await p.locator('.overview-preview img').waitFor();
  await p.locator('.overview-preview video').waitFor();
  const submissions = [];
  let batchSnapshot;
  let batchIndex = 0;
  await p.route('**/api', async (route) => {
    const command = route.request().postDataJSON();
    if (command.op !== 'submit') return route.continue();
    submissions.push(command);
    if (batchSnapshot) {
      const head = batchIndex++ === 0 ? '1'.repeat(40) : batchSnapshot.head;
      return route.fulfill({ json: { ...batchSnapshot, head } });
    }
    return route.fulfill({status:400,json:{error:'Simulated submission'}});
  });
  for (const kind of ['image','image','video']) {
    await click('Generate alternative ' + kind);
    await p.locator('fieldset.workspace-actions:enabled').waitFor();
  }
  assert.notEqual(submissions[0].workflow.graph['6'].inputs.seed, submissions[1].workflow.graph['6'].inputs.seed);
  assert.equal(submissions[2].workflow.reference, 'f.image');
  assert.ok(submissions[2].referenceId);
  const referenceImage = await p.locator('.overview-preview img').getAttribute('src');
  const png = await p.request.get(new URL(referenceImage, p.url()).href);
  await p.getByLabel('Upload image reference', { exact: true }).setInputFiles({
    name: 'lantern-reference.png', mimeType: 'image/png', buffer: await png.body(),
  });
  const imageReference = p.getByRole('button', { name: /^Image generation reference/ });
  await imageReference.filter({ hasText: 'lantern-reference.png' }).waitFor();
  await p.getByAltText('Image generation reference preview').waitFor();
  await click('Generate alternative image');
  await p.locator('fieldset.workspace-actions:enabled').waitFor();
  assert.equal(submissions[3].workflow.reference, '20.image');
  assert.equal(submissions[3].workflow.imageEdit, true);
  assert.notEqual(submissions[3].referenceId, submissions[2].referenceId);
  const videoSources = p.getByRole('group', { name: 'Video sources' });
  const approvedSource = videoSources.getByRole('button', { name: /Mock test card/ });
  const uploadedSource = videoSources.getByRole('button', { name: 'lantern-reference.png', exact: true });
  await approvedSource.locator('img').waitFor();
  await uploadedSource.locator('img').waitFor();
  assert.equal(await approvedSource.getAttribute('aria-pressed'), 'true');
  assert.equal(await uploadedSource.getAttribute('aria-pressed'), 'false');
  await approvedSource.click();
  assert.ok(await p.getByRole('button', { name: 'Generate alternative video' }).isDisabled());
  await imageReference.filter({ hasText: 'lantern-reference.png' }).waitFor();
  await uploadedSource.focus();
  await uploadedSource.press('Space');
  await approvedSource.click();
  await videoSources.getByText('2 selected').waitFor();
  const projectId = await p.evaluate(() => localStorage.project);
  batchSnapshot = await (await p.request.post(new URL('/api', p.url()).href, {
    headers: { origin: new URL(p.url()).origin },
    data: { op: 'open', project: projectId },
  })).json();
  await click('Generate 2 videos');
  await p.locator('fieldset.workspace-actions:enabled').waitFor();
  assert.equal(batchIndex, 2);
  assert.deepEqual(
    new Set(submissions.slice(4, 6).map((command) => command.referenceId)),
    new Set([submissions[2].referenceId, submissions[3].referenceId]),
  );
  assert.deepEqual(submissions.slice(4, 6).map((command) => command.workflow.reference), ['f.image', 'f.image']);
  assert.equal(submissions[4].head, batchSnapshot.head);
  assert.equal(submissions[5].head, '1'.repeat(40));
  await click('Production');
  await click('LTX 2.5 · animate reference image');
  await videoSources.getByText('2 selected').waitFor();
  batchIndex = 0;
  await click('Submit 2 jobs to ComfyUI');
  await p.locator('fieldset.workspace-actions:enabled').waitFor();
  assert.equal(batchIndex, 2);
  assert.deepEqual(
    submissions.slice(6, 8).map((command) => command.referenceId),
    submissions.slice(4, 6).map((command) => command.referenceId),
  );
  batchSnapshot = undefined;
  await click('Overview');
  await imageReference.click();
  await p.getByRole('listbox', { name: 'Image generation reference' })
    .getByRole('option', { name: 'No reference image' }).click();
  await click('Generate alternative image');
  await p.locator('fieldset.workspace-actions:enabled').waitFor();
  assert.equal(submissions[8].workflow.reference, '');
  assert.equal(submissions[8].referenceId, undefined);
  await p.unroute('**/api');
  const snapshot = await p.evaluate(async () => (await fetch('/api', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op: 'open', project: localStorage.project }),
  })).json());
  const job = '00000000-0000-4000-8000-000000000001';
  const story = snapshot.project.stories[0];
  const take = { ...story.shots[0].takes[0], id: '00000000-0000-4000-8000-000000000002', source: 'ComfyUI fixture' };
  let queued;
  let imports = 0;
  let finishImport;
  const pendingImport = new Promise((resolve) => { finishImport = resolve; });
  let savedDraft = false;
  let status = { phase: 'queued', position: 2 };
  await p.route('**/api', async (route) => {
    const command = route.request().postDataJSON();
    if (command.op === 'jobProgress') return route.fulfill({ json: { [job]: status } });
    if (command.op === 'refresh') {
      assert.equal(command.job, job);
      assert.equal(command.head, snapshot.head);
      assert.equal(status.phase, 'ready');
      imports++;
      await pendingImport;
      const completed = structuredClone(queued);
      completed.head = '0'.repeat(40);
      completed.project.jobs[0].status = 'complete';
      completed.project.jobs[0].output = take.file;
      completed.project.stories[0].shots[0].takes.push(take);
      return route.fulfill({ json: completed });
    }
    if (command.op === 'save' && command.head === '0'.repeat(40)) {
      assert.equal(command.story.production.memory, 'Unsaved production edit');
      assert.ok(command.story.shots[0].takes.some((item) => item.id === take.id));
      assert.equal(command.story.shots[0].approvedTake, story.shots[0].approvedTake);
      savedDraft = true;
      // The fixture take exists only in the mocked refresh response.
      command.story.shots[0].takes.pop();
      return route.continue({ postData: { ...command, head: snapshot.head } });
    }
    if (command.op !== 'submit') return route.continue();
    queued = { ...snapshot, project: { ...snapshot.project, jobs: [{
      id: job, story: story.id, shot: story.shots[0].id, status: 'queued', remote: 'fixture',
      created: new Date().toISOString(), hash: 'fixture', endpoint: 'fixture', graph: command.workflow,
      input: take.input, reference: null,
    }] } };
    return route.fulfill({ json: queued });
  });
  await click('Generate alternative image');
  await p.getByText('Queue position 2', { exact: true }).waitFor();
  await click('Production');
  await click('Edit production notes');
  await p.getByRole('textbox', { name: 'Continuity and decisions', exact: true }).fill('Unsaved production edit');
  status = { phase: 'running', node: '6', steps: { value: 3, max: 8 } };
  await p.getByRole('progressbar', { name: 'Current node progress' }).waitFor();
  await p.getByText('3 / 8 steps', { exact: true }).waitFor();
  await click('Writing');
  const imported = p.waitForResponse((response) =>
    response.url().endsWith('/api') && response.request().postDataJSON()?.op === 'refresh');
  const importing = p.waitForRequest((request) =>
    request.url().endsWith('/api') && request.postDataJSON()?.op === 'refresh');
  status = { phase: 'ready' };
  await importing;
  try {
    await click('Overview');
    await p.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
    assert.equal(await p.getByRole('button', { name: 'Save revision' }).isDisabled(), true);
  } finally {
    finishImport();
  }
  await imported;
  await click('Production');
  await p.getByRole('button', { name: 'Review takes' }).waitFor();
  await p.getByText('Submitted inputs', { exact: true }).click();
  await p.locator('details .document-text').filter({ hasText: 'Lighthouse at dawn' }).waitFor();
  await p.locator('.document-text').getByText('Unsaved production edit', { exact: true }).waitFor();
  await click('Save revision');
  await p.getByText('Save revision', { exact: false }).waitFor({ state: 'hidden' });
  assert.equal(imports, 1);
  assert.equal(savedDraft, true);
  await p.unroute('**/api');
  await click('Overview');
  await click('Approve video');
  await click('Save revision');
  await click('Edit');
  await click('Build desktop composition');
  const folder = await p.locator('code').innerText();
  console.log('Cut', folder);
  if (process.env.LIVE_CODEX === '1') {
    const { readFile, writeFile } = await import('node:fs/promises');
    const tsx = folder + '/index.tsx';
    const source = await readFile(tsx, 'utf8');
    await writeFile(tsx, source.replace('end={5}', 'end={4}'));
    await click('Load ·');
    await click('Record desktop changes');
    await p.getByPlaceholder('Set the end time to 3 seconds').fill('Change x to 40 pixels only');
    await click('Propose clip edit');
    await p.getByText('Apply in new cut').waitFor({ timeout: 190000 });
    await click('Apply in new cut');
    await p.waitForFunction(
      (original) => document.querySelector('code')?.innerText !== original,
      folder,
    );
    const next = await p.locator('code').innerText();
    const fork = await readFile(next + '/index.tsx', 'utf8');
    assert.match(fork, /x=\{40\}/);
    assert.match(fork, /end=\{4\}/);
    assert.doesNotMatch(await readFile(tsx, 'utf8'), /x=\{40\}/);
    console.log('Live Codex preserved manual end time');
  }
  await click('Overview');
  const video = p.locator('.overview-preview video');
  const videoUrl = await video.getAttribute('src');
  const deleteVideo = p.getByRole('button', { name: 'Delete video take' });
  cancelDelete = true;
  await deleteVideo.click();
  await video.waitFor();
  cancelDelete = false;
  await click('Edit motion prompt');
  await p.getByRole('textbox', { name: 'Motion prompt', exact: true }).fill('Draft survives deletion');
  await video.click({ button: 'right' });
  await p.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await video.waitFor({ state: 'detached' });
  assert.equal(await p.getByRole('textbox', { name: 'Motion prompt', exact: true }).inputValue(), 'Draft survives deletion');
  assert.ok((await p.request.get(new URL(videoUrl, p.url()).href)).ok());
  await click('Save revision');
  await p.getByRole('button', { name: 'Save revision' }).waitFor({ state: 'hidden' });
  await p.getByRole('group', { name: 'Video sources' })
    .getByRole('button', { name: 'Delete lantern-reference.png' }).click();
  await p.getByRole('button', { name: 'lantern-reference.png', exact: true }).waitFor({ state: 'detached' });
  await p.reload();
  await click('Signal at dawn');
  await p.getByText('No video yet', { exact: true }).waitFor();
  await p.getByRole('button', { name: 'Approve image', exact: true }).waitFor();
  assert.equal(await p.getByRole('button', { name: 'lantern-reference.png', exact: true }).count(), 0);
  await click('History');
  await p.getByLabel('Compare a revision').click();
  await p.getByRole('option').nth(2).click();
  await click('Restore as alternative');
  await p.getByRole('heading', { name: 'Restored script' }).waitFor();
  await click('MCP');
  await p.getByRole('heading', { name: 'Attach agents' }).waitFor();
  console.log('Browser workflow passed');
} finally {
  await browser.close();
}
