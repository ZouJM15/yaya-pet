import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const compiled = await build({ entryPoints: ['src/releases.ts'], bundle: true, format: 'esm', write: false });
const { isNewerVersion, APP_VERSION } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`
);

test('update comparison accepts a newer release and rejects older or equal tags', () => {
  assert.equal(APP_VERSION, '2.0.2');
  assert.equal(isNewerVersion('v2.0.2', '2.0.1'), true);
  assert.equal(isNewerVersion('v2.0.2'), false);
  assert.equal(isNewerVersion('v2.0.0', '1.1.0'), true);
  assert.equal(isNewerVersion('v2.0.0'), false);
  assert.equal(isNewerVersion('v1.0.0', '0.1.0'), true);
  assert.equal(isNewerVersion('v1.1.0', '1.0.2'), true);
  assert.equal(isNewerVersion('v1.1.0'), false);
  assert.equal(isNewerVersion('v0.1.0'), false);
  assert.equal(isNewerVersion('v0.0.9'), false);
});
