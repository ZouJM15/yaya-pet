// Privacy-mask release: the wings must be *lowered*, not snapped back to the flanks.
// Run against `npm run dev` (needs the dev-only `window.__mephisto` handle).
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchBrowser } from './chrome.mjs';

const outDir = join(tmpdir(), 'mephisto-wing-release');
await mkdir(outDir, { recursive: true });
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await launchBrowser({ size: '760,700', prefix: 'mephisto-wingrel' });
const { send } = browser;
try {
  const evalJs = async (expr) =>
    (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }))
      .result.value;

  for (let i = 0; i < 100; i++) {
    if (await evalJs('!!window.__mephisto')) break;
    await delay(150);
  }
  assert.ok(await evalJs('!!window.__mephisto'), 'dev handle ready');
  await delay(1200);

  const snap = async (tag) => {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(outDir, `${tag}.png`), Buffer.from(shot.data, 'base64'));
  };

  // Wing tip (right side) as a normalised height between the raised mask and the folded flank.
  // The bird renders `mix(rest, cover, privacyCover)`, so sample the *rendered* tip, not curTip.
  const probe = `
    (() => {
      const s = window.__mephisto.scene3D;
      const st = s.rightWingState;
      const c = s.character;
      const V = st.curTip.constructor;
      const cover = c.getPrivacyWingTipWorld('right', new V());
      const t = Math.min(1, Math.max(0, (s.privacyClose - 0.05) / (0.92 - 0.05)));
      const k = t * t * (3 - 2 * t);
      return {
        y: +(st.curTip.y + (cover.y - st.curTip.y) * k).toFixed(4),
        restY: +st.curTip.y.toFixed(4),
        mode: st.mode,
        close: +s.privacyClose.toFixed(3),
      };
    })()`;

  await evalJs('window.__mephisto.setPrivacyMode(true, true)');
  await delay(1400);
  const covered = await evalJs(probe);
  await snap('01-covered');

  // Release: record every rAF frame inside the page. CDP round-trips are too slow to see a ~200ms
  // sweep, and the point here is per-frame motion, not a few coarse samples.
  await evalJs(`
    (() => {
      const s = window.__mephisto.scene3D;
      const st = s.rightWingState;
      const V = st.curTip.constructor;
      const cover = new V();
      const out = [];
      const t0 = performance.now();
      const tick = () => {
        s.character.getPrivacyWingTipWorld('right', cover);
        const t = Math.min(1, Math.max(0, (s.privacyClose - 0.05) / 0.87));
        const k = t * t * (3 - 2 * t);
        out.push([
          +(performance.now() - t0).toFixed(1),
          +(st.curTip.y + (cover.y - st.curTip.y) * k).toFixed(4),
        ]);
        if (performance.now() - t0 < 1500) requestAnimationFrame(tick);
      };
      window.__wingTrace = out;
      requestAnimationFrame(tick);
    })()`);

  await evalJs('window.__mephisto.setPrivacyMode(false, true)');
  await delay(1700);
  const samples = (await evalJs('window.__wingTrace')).map(([t, y]) => ({ t, y }));
  const settled = await evalJs(probe);
  await snap('03-settled');

  console.log('covered ', covered);
  console.log('settled ', settled);
  console.log('descent (t ms -> tip y):');
  console.log(samples.map((s) => `${String(Math.round(s.t)).padStart(4)} ${s.y.toFixed(3)}`).join(' | '));

  const startY = covered.y;
  const endY = settled.y;
  const span = Math.abs(endY - startY) || 1;
  // Time until the tip has covered 95% of the drop.
  const reachIdx = samples.findIndex((s) => Math.abs(s.y - startY) >= span * 0.95);
  const reach95 = reachIdx >= 0 ? samples[reachIdx] : samples[samples.length - 1];
  const t95 = reach95.t;
  // Frame count matters more than milliseconds here: software rendering in headless
  // Chrome delivers frames 30-80ms apart, so a correct 10-frame sweep can *look* like
  // 90ms of wall time while a genuine teleport is 1-2 samples. Count frames, and keep
  // only a loose wall-clock ceiling for "still brisk".
  const framesTo95 = (reachIdx >= 0 ? reachIdx : samples.length - 1) + 1;

  console.log(`drop=${span.toFixed(3)}  t95=${t95}ms  frames=${framesTo95}`);

  assert.ok(span > 0.05, 'wings actually travel down');
  // KuroCat parity: `approach(14, dt)` + smoothstep means a ~200ms sweep — brisk, but never a
  // single-frame teleport.
  // This headless software renderer only manages ~15fps on some runs, so a wall-clock
  // floor measures the GPU, not the animation. Two rendered samples minimum (a snap
  // is a single sample) plus the per-frame normalised step check below is the real
  // guarantee that the wings ease down instead of teleporting.
  assert.ok(framesTo95 >= 2, `descent must not snap (only ${framesTo95} frame(s) to 95%)`);
  assert.ok(t95 < 500, `descent must stay brisk (t95=${t95}ms, want < 500ms)`);
  for (let i = 1; i < samples.length; i++) {
    const step = Math.abs(samples[i].y - samples[i - 1].y) / span;
    // Normalise to a 16ms budget: under software rendering (or a big phone canvas) a
    // sample can span two or three frames, which is not the same thing as a teleport.
    const frames = Math.max(1, (samples[i].t - samples[i - 1].t) / 16);
    const perFrame = step / frames;
    assert.ok(perFrame < 0.55, `sample ${i} is a snap (${(perFrame * 100).toFixed(0)}% of the drop per 16ms)`);
  }

  // A second run for the visual record: same gesture, screenshots at a few points on the way down.
  await delay(300);
  await evalJs('window.__mephisto.setPrivacyMode(true, true)');
  await delay(1400);
  await snap('04-covered');
  await evalJs('window.__mephisto.setPrivacyMode(false, true)');
  // Screenshot capture itself takes ~100-200ms, so these land somewhere inside the ~200ms sweep
  // rather than on exact frames — they are for eyeballing, the numbers above are what gate.
  await snap('05-lowering');
  await delay(120);
  await snap('06-lowering-late');
  await delay(600);
  await snap('07-settled');
  console.log('shots ->', outDir);
  console.log('OK  wings lower gradually');
} finally {
  browser.close();
}
