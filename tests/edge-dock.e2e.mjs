// Edge-perch regression: docking, and pulling the bird back off the edge.
// Run against `npm run dev` (needs the dev-only `window.__mephisto` handle).
import assert from 'node:assert/strict';
import { launchBrowser } from './chrome.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));
const browser = await launchBrowser({ size: '760,700', prefix: 'mephisto-edgedock' });
const { send, evalJs } = browser;
try {
  const peek = () => evalJs("+window.__mephisto.scene3D.character.getEdgeBlend().toFixed(3)");
  const state = () => evalJs("window.__mephisto.scene3D.behavior.state");

  for (let i = 0; i < 120; i++) {
    if (await evalJs("!!(window.__mephisto && window.__mephisto.scene3D)")) break;
    await delay(100);
  }
  assert.ok(await evalJs("!!window.__mephisto"), 'dev handle present');
  await delay(1200);

  // Dock, then confirm the bird is actually drawn on the left bezel.
  await evalJs("window.__mephisto.scene3D.setEdgeDock('left')");
  await delay(900);
  assert.equal(await peek(), 1, 'full perch after docking');
  const hits = JSON.parse(await evalJs(`(() => {
    const s = window.__mephisto.scene3D, out = [];
    for (let x = 20; x < 320; x += 20) for (let y = 100; y < 480; y += 20) if (s.hitsCharacter(x, y)) out.push([x, y]);
    return JSON.stringify(out);
  })()`));
  assert.ok(hits.length > 0, 'bird is hittable while perched');
  // Pick the hit closest to the cluster centre so the press lands on the body, not a stray edge pixel.
  const cx = hits.reduce((a, p) => a + p[0], 0) / hits.length;
  const cy = hits.reduce((a, p) => a + p[1], 0) / hits.length;
  const [px, py] = hits.reduce((best, p) =>
    Math.hypot(p[0] - cx, p[1] - cy) < Math.hypot(best[0] - cx, best[1] - cy) ? p : best, hits[0]);

  // A few pixels of travel — not a 118px yank — must pop it off the edge.
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', buttons: 1, clickCount: 1 });
  await delay(60);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px + 9, y: py + 2, button: 'left', buttons: 1 });
  await delay(140);
  assert.equal(await evalJs("window.__mephisto.scene3D.edgePullPopped"), true, 'pops off after a 9px drag');
  assert.equal(await state(), 'grabbed', 'held by the scruff after popping off');
  assert.ok((await peek()) < 0.6, 'perch unwinds immediately on pull-out');

  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px + 90, y: py + 6, button: 'left', buttons: 1 });
  await delay(160);
  assert.ok((await peek()) < 0.15, 'perch fully unwinds while dragging');
  assert.equal(await evalJs("window.__mephisto.scene3D.peripherals.root.visible"), true, 'desk slides back in');

  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px + 90, y: py + 6, button: 'left', buttons: 0, clickCount: 1 });
  await delay(700);
  assert.equal(await evalJs("window.__mephisto.scene3D.getEdgeDock()"), 'none', 'undocked after release');
  assert.equal(await state(), 'idle', 'back to idle');
  assert.equal(await peek(), 0, 'perch fully cleared');
  console.log('edge-dock e2e ok');
} finally {
  browser.close();
}
