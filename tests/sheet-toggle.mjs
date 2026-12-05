// Bottom-sheet check: tapping the gear must slide the menu up, and tapping outside must dismiss it.
import { launchBrowser } from './chrome.mjs';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const delay = ms => new Promise(r => setTimeout(r, ms));
const browser = await launchBrowser({ size: '390,844', prefix: 'mephisto-sheet' });
const { send, evalJs } = browser;
const tap = async (x, y) => {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, radiusX: 8, radiusY: 8, force: 1 }] });
  await delay(60);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};

try {
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.reload');
  // Swiftshader takes a while to compile the scene; poll for the DOM instead of guessing.
  for (let i = 0; i < 80; i++) {
    if (await evalJs("!!document.getElementById('settings-popover')")) break;
    await delay(200);
  }
  await delay(1500);

  const box = () => evalJs(`(() => {
    const p = document.getElementById('settings-popover');
    if (!p) return 'no-element';
    const b = p.getBoundingClientRect();
    return JSON.stringify({ collapsed: p.classList.contains('collapsed'),
      y: Math.round(b.y), h: Math.round(b.height), visible: getComputedStyle(p).visibility });
  })()`);

  console.log('before tap:', await box());
  await tap(352, 804); // gear button
  await delay(700);
  console.log('after tap :', await box());

  let shot = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(tmpdir(), 'mephisto-sheet-open.png'), Buffer.from(shot.data, 'base64'));

  // tap the bird area — should dismiss
  await tap(195, 300);
  await delay(700);
  console.log('after outside tap:', await box());

  shot = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(tmpdir(), 'mephisto-sheet-closed.png'), Buffer.from(shot.data, 'base64'));

  const open = JSON.parse(await evalJs(`(() => { const p = document.getElementById('settings-popover');
    return JSON.stringify({ open: !p.classList.contains('collapsed') }); })()`));
  console.log(open.open ? 'SHEET: still open (outside tap failed)' : 'SHEET OK: dismissed');
} finally {
  browser.close();
}
