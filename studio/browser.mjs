import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => console.error(e));
  p.on('dialog', (d) => d.accept(d.message().includes('Project') ? 'Sample' : 'Signal at dawn'));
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
  await p.getByLabel('Premise').fill('An unexpected message.');
  await p.getByLabel('Script', { exact: true }).fill('Wake up.');
  await click('Save revision');
  await p.getByText('Save revision', { exact: false }).waitFor({ state: 'hidden' });
  await p.reload();
  await click('Signal at dawn');
  assert.equal(await p.getByLabel('Premise').inputValue(), 'An unexpected message.');
  await click('Fork current script');
  await p.getByLabel('Version 1').fill('Different.');
  await click('Approve version');
  await p.getByRole('button', { name: 'Approved', exact: true }).waitFor();
  await click('Storyboard');
  await click('Add shot');
  await p.getByLabel('camera').fill('Low');
  await click('Save revision');
  await click('Generate takes');
  await p.getByLabel('Continuity and decisions').fill('Keep the lantern red');
  await click('Save revision');
  await click('Reload revision');
  await p.locator('fieldset.workspace:enabled').waitFor();
  await p.getByLabel('Append prompts').setInputFiles({name:'clip.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({p:{class_type:'CLIPTextEncode',inputs:{text:'Slow pan'}}}))});
  await p.waitForFunction(() => [...document.querySelectorAll('textarea')].some(t => t.value.includes('Slow pan')));
  await click('Save revision');
  assert.equal(await p.getByLabel('Continuity and decisions').inputValue(), 'Keep the lantern red');
  await click('LTX 2.5 · animate approved image');
  assert.equal(JSON.parse(await p.getByLabel('Workflow JSON').inputValue()).v.inputs.length, 121);
  await click('Klein · edit approved image');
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
  await click('Approve take');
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
  await click('History');
  await p.getByLabel('Compare a revision').click();
  await p.getByRole('option').nth(2).click();
  await click('Restore as alternative');
  await p.getByLabel('Restored script').waitFor();
  await click('MCP');
  await p.getByRole('heading', { name: 'Attach agents' }).waitFor();
  console.log('Browser workflow passed');
} finally {
  await browser.close();
}
