import assert from 'node:assert/strict';
import test from 'node:test';
import { detectDownloadSupport } from '../src/downloadSupport.ts';

test('only confirmed Windows x64 devices receive an installer', () => {
  const windows = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32' };
  assert.equal(detectDownloadSupport(windows).supported, true);
  assert.equal(detectDownloadSupport({ ...windows, architecture: 'arm', bitness: '64' }).supported, false);
  assert.equal(detectDownloadSupport({ ...windows, architecture: 'x86', bitness: '32' }).supported, false);
  assert.equal(detectDownloadSupport({ ...windows, mobile: true }).supported, false);
  const mac = detectDownloadSupport({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel' });
  assert.equal(mac.supported, false);
  assert.equal(mac.title, 'Mac 版暂未发布');
  assert.equal(detectDownloadSupport({ userAgent: 'Mozilla/5.0 (Windows NT 10.0)', platform: 'Win32' }).supported, false);
});
