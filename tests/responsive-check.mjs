// Responsive sweep: check the layout at representative device sizes and flag overflow.
import { launchBrowser } from './chrome.mjs';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const delay = ms => new Promise(r => setTimeout(r, ms));
const SIZES = [
  { name: 'iphone-se', w: 375, h: 667 },
  { name: 'iphone-14', w: 390, h: 844 },
  { name: 'pixel-tall', w: 412, h: 915 },
  { name: 'landscape', w: 844, h: 390 },
  { name: 'ipad', w: 768, h: 1024 },
  { name: 'desktop', w: 1440, h: 900 },
];

const browser = await launchBrowser({ size: '390,844', prefix: 'mephisto-resp' });
const { send, evalJs } = browser;
try {
  await send('Page.enable');
  for (let i = 0; i < 80 && !(await evalJs("!!document.getElementById('stage-card')")); i++) await delay(150);
  for (const s of SIZES) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: s.w, height: s.h, deviceScaleFactor: 2, mobile: s.w <= 820,
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: s.w <= 820, maxTouchPoints: 5 });
    await send('Page.reload');
    await delay(4200);

    const m = JSON.parse(await evalJs(`(() => {
      const stage = document.getElementById('stage-card');
      const pop = document.getElementById('settings-popover');
      const canvas = document.querySelector('canvas.mephisto-3d-canvas');
      const r = el => { if (!el) return null; const b = el.getBoundingClientRect();
        return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; };
      return JSON.stringify({
        stage: r(stage), pop: r(pop), canvas: r(canvas),
        scrollW: document.documentElement.scrollWidth,
        scrollH: document.documentElement.scrollHeight,
        vw: innerWidth, vh: innerHeight,
        settingsVisible: pop ? getComputedStyle(pop).visibility === 'visible' : false,
      });
    })()`));

    const overflowX = m.scrollW > m.vw + 1;
    const overflowY = m.scrollH > m.vh + 1;
    const stageOk = m.stage && m.stage[2] >= Math.min(s.w * 0.85, 360) - 1;
    const flags = [];
    if (overflowX) flags.push('H-OVERFLOW');
    if (overflowY) flags.push('V-OVERFLOW');
    if (!stageOk) flags.push('STAGE-SMALL');
    if (s.w <= 820 && (!m.settingsVisible || !m.pop || m.pop[1] >= m.vh)) flags.push('SETTINGS-BELOW-FOLD');
    console.log(
      `${s.name.padEnd(11)} ${String(s.w).padStart(4)}x${String(s.h).padEnd(4)}` +
      ` stage=${JSON.stringify(m.stage)} settings=${JSON.stringify(m.pop)}` +
      ` ${flags.length ? '>> ' + flags.join(',') : 'ok'}`
    );

    if (s.name === 'landscape' || s.name === 'desktop') {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(tmpdir(), `mephisto-resp-${s.name}.png`), Buffer.from(shot.data, 'base64'));
    }
  }
} finally {
  browser.close();
}
