import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const compiled = await build({
  entryPoints: ['src/scene3d/faceMood.ts'], bundle: true, format: 'esm', write: false,
});
const { resolveFaceMood } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`
);

const base = {
  behaviorState: 'idle',
  faceMood: 'idle',
  heldDizzy: false,
  cawing: false,
  petFactor: 0,
  starryAlpha: 0,
};

test('a shaken bird shows the dizzy swirl even with a full starry charge', () => {
  const out = resolveFaceMood({ ...base, heldDizzy: true, starryAlpha: 1, petFactor: 0.6 });
  assert.equal(out.mood, 'dizzy');
  assert.equal(out.starryAlpha, 0, 'sparkles must be suppressed while dizzy');
});

test('the starry charge still shows once the bird is put down', () => {
  const out = resolveFaceMood({ ...base, starryAlpha: 0.8 });
  assert.equal(out.mood, 'idle');
  assert.equal(out.starryAlpha, 0.8);
});

test('privacy watchdog outranks a shake', () => {
  assert.equal(resolveFaceMood({ ...base, heldDizzy: true, faceMood: 'privacy' }).mood, 'privacy');
});

test('petting smile outranks leftover sparkle', () => {
  assert.equal(resolveFaceMood({ ...base, petFactor: 0.6, starryAlpha: 0.9 }).mood, 'happy');
});

test('sleep is never repainted as a sparkly idle', () => {
  assert.equal(resolveFaceMood({ ...base, behaviorState: 'sleep', starryAlpha: 0.9 }).mood, 'sleep');
});

test('starry state renders the round eye with sparkles', () => {
  const out = resolveFaceMood({ ...base, behaviorState: 'starry', starryAlpha: 1 });
  assert.equal(out.mood, 'idle');
  assert.equal(out.starryAlpha, 1);
});
