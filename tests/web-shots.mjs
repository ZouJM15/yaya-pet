import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { launchBrowser } from './chrome.mjs';

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const out = tmpdir();

async function shotAt(b, name, width, height, mobile) {
  await b.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile,
  });
  await b.send('Page.reload');
  for (let i = 0; i < 80; i++) {
    if (await b.evalJs("!!document.getElementById('stage-card')")) break;
    await delay(150);
  }
  await delay(2200);
  await b.evalJs('window.scrollTo(0,0)');
  await delay(400);
  await b.evalJs('window.scrollTo(0,0)');
  await delay(200);
  const probe = await b.evalJs(`(() => {
    const r = (sel) => { const el = document.querySelector(sel); if (!el) return null;
      const b = el.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; };
    const pane = document.querySelector('[data-pane="appearance"]');
    const paneStyle = pane ? getComputedStyle(pane).display : null;
    return JSON.stringify({
      stage: r('#stage-card'),
      intro: r('.web-intro'),
      settings: r('#settings-popover'),
      download: r('#web-download'),
      paneStyle,
      scrollH: document.documentElement.scrollHeight,
      innerH: window.innerHeight,
      overflow: getComputedStyle(document.body).overflowY,
      system: getComputedStyle(document.querySelector('[data-pane="system"]')).display,
      collapsed: document.getElementById('settings-popover').className,
    });
  })()`);
  console.log(name, probe);
  const s = await b.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${out}/${name}`, Buffer.from(s.data, 'base64'));

  // scroll to the settings + download
  await b.evalJs(`window.scrollTo(0, document.getElementById('settings-popover').getBoundingClientRect().top + window.scrollY - 12)`);
  await delay(600);
  const s2 = await b.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${out}/${name.replace('.png', '-settings.png')}`, Buffer.from(s2.data, 'base64'));
  await b.evalJs(`window.scrollTo(0, document.documentElement.scrollHeight)`);
  await delay(500);
  const s3 = await b.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${out}/${name.replace('.png', '-bottom.png')}`, Buffer.from(s3.data, 'base64'));
}

const b = await launchBrowser({ size: '1440,900', prefix: 'weblayout' });
try {
  await b.send('Page.enable');
  for (let i = 0; i < 80 && !(await b.evalJs("!!document.getElementById('stage-card')")); i++) await delay(150);
  await shotAt(b, 'page-1440.png', 1440, 900, false);
  await shotAt(b, 'page-390.png', 390, 844, true);
  await b.evalJs(`document.querySelector('[data-web-tab="style"]').click()`);
  await delay(350);
  console.log('page-390-style', await b.evalJs(`(() => {
    const rect = (sel) => { const r = document.querySelector(sel).getBoundingClientRect();
      return [Math.round(r.top), Math.round(r.bottom)]; };
    const body = document.querySelector('#settings-popover .kuro-body');
    return JSON.stringify({ panel: rect('#settings-popover'), pupil: rect('#pupil-control'),
      slider: rect('#pupil-roundness'), next: rect('#pupil-control + .kuro-row'),
      contentHeight: body.scrollHeight, visibleHeight: body.clientHeight });
  })()`));
  const mobileStyle = await b.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${out}/page-390-style.png`, Buffer.from(mobileStyle.data, 'base64'));
  await b.evalJs(`document.querySelector('[data-web-tab="privacy"]').click()`);
  await delay(250);
  const mobilePrivacy = await b.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${out}/page-390-privacy.png`, Buffer.from(mobilePrivacy.data, 'base64'));
  await b.evalJs(`document.getElementById('web-password-demo').focus()`);
  await delay(450);
  const mobilePrivacyFocused = await b.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${out}/page-390-privacy-focused.png`, Buffer.from(mobilePrivacyFocused.data, 'base64'));

  // Light page: the deck controls are repainted from the page palette, so it
  // needs its own sweep to catch any label left with dark-shell ink.
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await b.send('Page.reload');
  for (let i = 0; i < 80; i++) {
    if (await b.evalJs('!!window.__mephisto')) break;
    await delay(150);
  }
  await delay(2200);
  await b.evalJs('window.__mephisto.setWebTheme(false); window.__mephisto.syncWebChips(); window.scrollTo(0,0)');
  await delay(900);
  const light = await b.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${out}/page-1440-light.png`, Buffer.from(light.data, 'base64'));
} finally {
  b.close();
}
