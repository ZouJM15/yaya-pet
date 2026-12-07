import assert from 'node:assert/strict';
import test from 'node:test';
import { detectDownloadSupport } from '../src/downloadSupport.ts';

test('confirmed Windows x64 and Mac devices receive the matching installer', () => {
  const windows = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32' };
  assert.equal(detectDownloadSupport(windows).supported, true);
  assert.equal(detectDownloadSupport({ ...windows, architecture: 'arm', bitness: '64' }).supported, false);
  assert.equal(detectDownloadSupport({ ...windows, architecture: 'x86', bitness: '32' }).supported, false);
  assert.equal(detectDownloadSupport({ ...windows, mobile: true }).supported, false);
  assert.deepEqual(detectDownloadSupport({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel' }),
    { supported: true, installer: 'macos-universal' });
  assert.equal(detectDownloadSupport({ userAgent: 'Mozilla/5.0 (Windows NT 10.0)', platform: 'Win32' }).supported, false);
});
