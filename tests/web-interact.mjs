import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { launchBrowser } from './chrome.mjs';

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const out = tmpdir();

const b = await launchBrowser({ size: '1440,900', prefix: 'webpeek' });
const mouse = (type, x, y, extra = {}) =>
  b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...extra });

try {
  await b.send('Page.enable');
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await b.send('Page.reload');
  for (let i = 0; i < 80; i++) {
    if (await b.evalJs('!!window.__mephisto')) break;
    await delay(200);
  }
  await delay(2400);

  const head = JSON.parse(await b.evalJs(`(() => {
    const app = window.__mephisto;
    const s = app.scene3D;
    const cv = document.querySelector('.pet-stage canvas');
    const r = cv.getBoundingClientRect();
    // Pick the centre of the bird's live hit area: the scene only arms a grab
    // when pickFrontTarget() reports 'character', which is a tight blob around
    // the body, not the whole canvas.
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, found = 0;
    for (let y = r.top; y < r.bottom; y += 8) {
      for (let x = r.left; x < r.right; x += 8) {
        if (s.pickFrontTarget(x, y) !== 'character') continue;
        found++;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
    const stage = document.getElementById('stage-card').getBoundingClientRect();
    return JSON.stringify({
      x: Math.round((minX + maxX) / 2), y: Math.round((minY + maxY) / 2),
      left: Math.round(stage.left), right: Math.round(stage.right), found,
    });
  })()`));
  console.log('head', head);

  await mouse('mousePressed', head.x, head.y, { buttons: 1 });
  const targetX = head.left + 14;
  for (let i = 1; i <= 12; i++) {
    const x = Math.round(head.x + (targetX - head.x) * (i / 12));
    await mouse('mouseMoved', x, head.y, { buttons: 1 });
    await delay(40);
  }
  await mouse('mouseReleased', targetX, head.y, { buttons: 0 });
  await delay(1500);
  console.log('after drag-to-frame', await b.evalJs(`(() => {
    const app = window.__mephisto;
    const r = document.getElementById('stage-card').getBoundingClientRect();
    return JSON.stringify({ edge: app.edgeDock, peek: app.webPeekSide, x: Math.round(r.left) });
  })()`));
  let s = await b.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${out}/page-dock-frame.png`, Buffer.from(s.data, 'base64'));

  // Demo button inside the settings column.
  const pos = JSON.parse(await b.evalJs(`(() => {
    const btn = document.getElementById('btn-peek-demo');
    btn.scrollIntoView({ block: 'center' });
    const r = btn.getBoundingClientRect();
    return JSON.stringify({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), label: btn.textContent });
  })()`));
  console.log('demo btn', pos);
  await delay(500);
  await mouse('mousePressed', pos.x, pos.y, { buttons: 1 });
  await mouse('mouseReleased', pos.x, pos.y, { buttons: 0 });
  await delay(1200);
  console.log('after demo', await b.evalJs(`(() => {
    const app = window.__mephisto;
    return JSON.stringify({ edge: app.edgeDock, label: document.getElementById('btn-peek-demo').textContent, stageLeft: Math.round(document.getElementById('stage-card').getBoundingClientRect().left) });
  })()`));
  s = await b.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${out}/page-dock-demo.png`, Buffer.from(s.data, 'base64'));
} finally {
  b.close();
}
