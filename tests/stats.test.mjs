import assert from 'node:assert/strict';
import test from 'node:test';
import { onRequestGet, onRequestPost } from '../functions/api/stats.js';
import { onRequestGet as onDownload } from '../functions/api/download.js';

test('view counter increments once per accepted request', async () => {
  let views = 0;
  const env = { DB: { prepare: () => ({ bind: () => ({
    first: async () => ({ value: ++views }),
  }) }) } };
  const request = new Request('https://example.com/api/stats', {
    method: 'POST', headers: { Origin: 'https://example.com' },
  });
  const first = await onRequestPost({ request, env });
  const second = await onRequestPost({ request, env });
  assert.equal((await first.json()).views, 1);
  assert.equal((await second.json()).views, 2);
});

test('view counter rejects a cross-site POST and reports missing database', async () => {
  const request = new Request('https://example.com/api/stats', {
    method: 'POST', headers: { Origin: 'https://other.example' },
  });
  const env = { DB: { prepare: () => { throw new Error('unexpected query'); } } };
  assert.equal((await onRequestPost({ request, env })).status, 403);
  assert.equal((await onRequestGet({ env: {} })).status, 503);
});

test('installer link increments downloads and still redirects when statistics are unavailable', async () => {
  let downloads = 0;
  const request = new Request('https://yaya-pet.pages.dev/api/download', {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
  });
  const env = { DB: { prepare: () => ({ bind: () => ({ run: async () => { downloads++; } }) }) } };
  const response = await onDownload({ request, env });
  assert.equal(downloads, 1);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), 'https://yaya-pet.pages.dev/downloads/yaya-pet-windows-x64-setup.exe');
  assert.equal((await onDownload({ request, env: {} })).status, 302);
});

test('installer link blocks unsupported systems without counting a download', async () => {
  let downloads = 0;
  const env = { DB: { prepare: () => ({ bind: () => ({ run: async () => { downloads++; } }) }) } };
  for (const userAgent of [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
    'Mozilla/5.0 (Windows NT 10.0; ARM64)',
    'Mozilla/5.0 (Windows NT 10.0)',
  ]) {
    const request = new Request('https://yaya-pet.pages.dev/api/download', {
      headers: { 'User-Agent': userAgent },
    });
    assert.equal((await onDownload({ request, env })).status, 403);
  }
  assert.equal(downloads, 0);
});
