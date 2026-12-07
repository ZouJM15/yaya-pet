import assert from 'node:assert/strict';
import test from 'node:test';
import { onRequestGet, onRequestPost } from '../functions/api/stats.js';
import { onRequestGet as onDownload } from '../functions/api/download.js';
import { readFile } from 'node:fs/promises';

// Pages bundles JSON imports. Supply that same package data when running in Node.
const middleware = await readFile(new URL('../functions/downloads/_middleware.js', import.meta.url), 'utf8');
const packageInfo = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const middlewareSource = middleware.replace(
  "import packageInfo from '../../package.json';",
  `const packageInfo = ${JSON.stringify(packageInfo)};`,
);
const { onRequest: onDownloadFile } = await import(
  `data:text/javascript;base64,${Buffer.from(middlewareSource).toString('base64')}`
);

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

test('Windows and Mac installer links count once when the file is served', async (t) => {
  let downloads = 0;
  const request = new Request('https://yaya-pet.pages.dev/api/download', {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
  });
  const env = { DB: { prepare: () => ({ bind: () => ({ run: async () => { downloads++; } }) }) } };
  const response = await onDownload({ request, env });
  assert.equal(downloads, 0);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), 'https://yaya-pet.pages.dev/downloads/yaya-pet-windows-x64-setup.exe');
  assert.equal((await onDownload({ request, env: {} })).status, 302);
  const macRequest = new Request(request.url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
  });
  const macResponse = await onDownload({ request: macRequest, env });
  assert.equal(downloads, 0);
  assert.equal(macResponse.status, 302);
  assert.equal(macResponse.headers.get('Location'), 'https://yaya-pet.pages.dev/downloads/yaya-pet-macos-universal.dmg');
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('mac', {
    headers: { 'Content-Type': 'application/octet-stream' },
  }));
  for (const redirect of [response, macResponse]) {
    const fileResponse = new Response('installer', {
      headers: { 'Content-Type': 'application/octet-stream' },
    });
    const request = new Request(redirect.headers.get('Location'));
    const download = await onDownloadFile({ request, env, next: () => fileResponse });
    assert.equal(download.status, 200);
  }
  assert.match(upstream.mock.calls[0].arguments[0], /releases\/download\/v1\.1\.0\/yaya-pet-v1\.1\.0-macos-universal\.dmg$/);
  assert.equal(downloads, 2);
});

test('both updaters count full package downloads but checks and partial responses do not', async (t) => {
  let downloads = 0;
  const env = { DB: { prepare: () => ({ bind: () => ({ run: async () => { downloads++; } }) }) } };
  const windows = '/downloads/yaya-pet-windows-x64-setup.exe?v=1.1.0';
  const mac = '/downloads/yaya-pet-v1.1.1-macos-universal.app.tar.gz';
  let upstreamResponse;
  const upstream = t.mock.method(globalThis, 'fetch', async () => upstreamResponse);
  const fetchFile = (path, { type = 'application/octet-stream', status = 200, ...init } = {}) => {
    upstreamResponse = new Response(null, { status, headers: { 'Content-Type': type } });
    return onDownloadFile({
      request: new Request(`https://yaya.jamiezou.cn${path}`, init),
      env,
      next: () => upstreamResponse,
    });
  };
  await fetchFile(windows);
  await fetchFile(mac, { type: 'application/gzip' });
  await fetchFile('/downloads/windows-x64.json', { type: 'application/json' });
  await fetchFile('/downloads/macos.json', { type: 'application/json' });
  await fetchFile(windows, { method: 'HEAD' });
  await fetchFile(mac, { status: 206, headers: { Range: 'bytes=100-' } });
  await fetchFile(mac, { type: 'text/html; charset=utf-8' });
  await fetchFile(mac, { status: 404 });
  assert.match(upstream.mock.calls[0].arguments[0], /releases\/download\/v1\.1\.1\/yaya-pet-v1\.1\.1-macos-universal\.app\.tar\.gz$/);
  assert.equal(downloads, 2);
});

test('installer link blocks unsupported systems without counting a download', async () => {
  let downloads = 0;
  const env = { DB: { prepare: () => ({ bind: () => ({ run: async () => { downloads++; } }) }) } };
  for (const userAgent of [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
    'Mozilla/5.0 (X11; Linux x86_64)',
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
