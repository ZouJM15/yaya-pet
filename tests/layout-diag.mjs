// Diagnose which fixed/absolute elements sit outside the sheet at phone size.
import { launchBrowser } from './chrome.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));
const browser = await launchBrowser({ size: '390,844', prefix: 'mephisto-diag' });
const { send, evalJs } = browser;
try {
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Page.reload');
  await delay(5000);

  const report = await evalJs(`(() => {
    const out = [];
    document.querySelectorAll('*').forEach(el => {
      const cs = getComputedStyle(el);
      if (cs.position !== 'absolute' && cs.position !== 'fixed') return;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return;
      if (!el.id && !el.className) return;
      out.push([
        el.tagName.toLowerCase(),
        el.id || el.className.toString().slice(0, 40),
        Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height),
        cs.position + ' z' + cs.zIndex + ' op' + Math.round(Number(cs.opacity) * 100),
      ]);
    });
    return JSON.stringify(out.slice(0, 25));
  })()`);
  for (const row of JSON.parse(report)) {
    console.log(row.map(String).join(' | '));
  }
} finally {
  browser.close();
}
