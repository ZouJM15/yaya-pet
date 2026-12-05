import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const compiled = await build({
  entryPoints: ['src/desktopLayout.ts'], bundle: true, format: 'esm', write: false,
});
const { placeDesktopSettings } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);

test('settings fit left or right without changing the pet rectangle', () => {
  const work = { x: 0, y: 0, width: 2560, height: 1400 };
  assert.equal(placeDesktopSettings({ x: 2170, y: 950, width: 360, height: 350 }, work, 1).x, 1856);
  assert.equal(placeDesktopSettings({ x: 20, y: 950, width: 360, height: 350 }, work, 1).x, 388);
});

test('settings use the space above the pet when neither side fits', () => {
  const work = { x: -600, y: 0, width: 600, height: 1200 };
  assert.deepEqual(placeDesktopSettings({ x: -490, y: 760, width: 360, height: 350 }, work, 1),
    { x: -463, y: 312, width: 306, height: 440 });
});

test('settings size uses the target monitor DPI and stays inside its work area', () => {
  const work = { x: -1600, y: 40, width: 1600, height: 920 };
  const result = placeDesktopSettings({ x: -600, y: 50, width: 540, height: 525 }, work, 1.5);
  assert.deepEqual(result, { x: -1071, y: 40, width: 459, height: 660 });
});
