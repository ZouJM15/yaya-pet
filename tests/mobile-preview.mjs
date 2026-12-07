// Mobile preview: render the current build at a phone viewport and save a screenshot.
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchBrowser } from './chrome.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));
const browser = await launchBrowser({ size: '390,844', prefix: 'mephisto-mobile' });
const { send, evalJs } = browser;
try {
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 3, mobile: true,
  });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.reload');
  await delay(6500);

  const metrics = await send('Runtime.evaluate', {
    expression: `(() => {
      const stage = document.getElementById('stage-card');
      const pop = document.getElementById('settings-popover');
      const r = el => el ? { w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height), x: Math.round(el.getBoundingClientRect().x), y: Math.round(el.getBoundingClientRect().y) } : null;
      return JSON.stringify({
        viewport: [innerWidth, innerHeight],
        scrollW: document.documentElement.scrollWidth,
        stage: r(stage),
        popover: r(pop),
        popoverClass: pop?.className,
        hasWebGL: !!document.querySelector('canvas.mephisto-3d-canvas'),
        canvas: r(document.querySelector('canvas.mephisto-3d-canvas')),
      });
    })()`, returnByValue: true, awaitPromise: true,
  });
  console.log('layout @390x844:', metrics.result.value);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const out = join(tmpdir(), 'mephisto-mobile-390.png');
  await writeFile(out, Buffer.from(shot.data, 'base64'));
  console.log('screenshot ->', out);
} finally {
  browser.close();
}
