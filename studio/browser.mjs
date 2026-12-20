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
  await click('New project');
  await click('New story');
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
  await p.locator('article:visible select option').nth(2).waitFor({ state: 'attached' });
  await p.locator('article:visible select').selectOption({ index: 2 });
  await click('Restore as alternative');
  await p.getByLabel('Restored script').waitFor();
  console.log('Browser workflow passed');
} finally {
  await browser.close();
}
