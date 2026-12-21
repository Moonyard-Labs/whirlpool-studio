import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Comfy } from './comfy.ts';

test('SSH endpoint is stable across reconnects and independent of credentials', () => {
  const config = {
    COMFY_SSH: 'artist@gpu-studio',
    COMFY_SSH_PORT: '2222',
    COMFY_REMOTE_PORT: '8199',
  };
  const api = Comfy.configured({
    ...config,
    COMFY_SSH_KEY: '~/.ssh/private',
    COMFY_TOKEN: 'secret',
  });
  assert.equal(api.url, 'ssh://artist@gpu-studio:2222/127.0.0.1:8199');
  assert.equal(api.url, Comfy.configured(config).url);
  assert.notEqual(api.url, Comfy.configured({ ...config, COMFY_SSH: 'other' }).url);
  assert.ok(api.tunnel);
  assert.equal(Comfy.configured({}).url, 'http://127.0.0.1:8188');
  assert.equal(Comfy.configured({ COMFY_URL: 'https://example.org' }).tunnel, undefined);
});

test('SSH configuration rejects ambiguous targets, options and invalid ports before spawning', () => {
  for (const target of [
    '-Fconfig',
    'user@-option',
    'gpu -R 80',
    'ssh://host',
    'user:password@host',
  ])
    assert.throws(() => Comfy.configured({ COMFY_SSH: target }));
  const config = { COMFY_SSH: 'gpu' };
  assert.throws(() => Comfy.configured({ ...config, COMFY_URL: 'https://example.org' }));
  assert.throws(() => Comfy.configured({ ...config, COMFY_SSH_PORT: '0' }));
  assert.throws(() => Comfy.configured({ ...config, COMFY_REMOTE_PORT: '65536' }));
});
