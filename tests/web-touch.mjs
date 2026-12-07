// Mobile regression: a finger drag inside the fixed stage must perch the bird on
// the frame's inner edge without moving the frame itself.
// Needs `npm run dev` on 127.0.0.1:1420.
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { launchBrowser } from './chrome.mjs';

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const out = tmpdir();

const b = await launchBrowser({ size: '390,844', prefix: 'webtouch' });

const touch = (type, x, y) =>
  b.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 6, radiusY: 6, force: 1 }],
  });

try {
  await b.send('Page.enable');
  await b.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await b.send('Page.reload');
  for (let i = 0; i < 80; i++) {
    if (await b.evalJs('!!window.__mephisto')) break;
    await delay(200);
  }
  await delay(2600);

  // The scene only arms a grab where pickFrontTarget() reports 'character',
  // which is a tight blob around the body — not the whole canvas.
  const info = JSON.parse(await b.evalJs(`(() => {
    const s = window.__mephisto.scene3D;
    const cv = document.querySelector('.pet-stage canvas');
    const r = cv.getBoundingClientRect();
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (let y = r.top; y < r.bottom; y += 10) {
      for (let x = r.left; x < r.right; x += 10) {
        if (s.pickFrontTarget(x, y) !== 'character') continue;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
    const stage = document.getElementById('stage-card').getBoundingClientRect();
    return JSON.stringify({
      x: Math.round((minX + maxX) / 2), y: Math.round((minY + maxY) / 2),
      left: Math.round(stage.left),
    });
  })()`));

  await touch('touchStart', info.x, info.y);
  const targetX = info.left + 16;
  for (let i = 1; i <= 12; i++) {
    await touch('touchMove', Math.round(info.x + (targetX - info.x) * (i / 12)), info.y);
    await delay(40);
  }
  await touch('touchEnd', targetX, info.y);
  await delay(1500);

  const after = JSON.parse(await b.evalJs(`(() => {
    const a = window.__mephisto;
    const r = document.getElementById('stage-card').getBoundingClientRect();
    return JSON.stringify({ edge: a.edgeDock, peek: a.webPeekSide, left: Math.round(r.left) });
  })()`));

  const ok = after.edge === 'left' && after.peek === 'left' && after.left === info.left;
  console.log(ok ? 'MOBILE DOCK OK' : 'MOBILE DOCK FAILED', JSON.stringify({ info, after }));
  if (!ok) process.exitCode = 1;

  const s = await b.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${out}/page-390-dock.png`, Buffer.from(s.data, 'base64'));
} finally {
  b.close();
}
