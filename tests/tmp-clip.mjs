import { launchBrowser } from './chrome.mjs';

const b = await launchBrowser({ size: '1440,900', prefix: 'clip' });
try {
  await b.send('Page.enable');
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  for (let i = 0; i < 80; i++) {
    if (await b.evalJs('!!window.__mephisto')) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  await new Promise((r) => setTimeout(r, 1200));
  const out = await b.evalJs(`(() => {
    const cards = [...document.querySelectorAll('.settings-popover.is-web .kuro-card')];
    return JSON.stringify(
      cards.map((c) => {
        const r = c.getBoundingClientRect();
        return {
          k: c.getAttribute('data-web-card'),
          t: ((c.querySelector('.kuro-card-title') || {}).textContent || '').trim(),
          x: Math.round(r.left),
          y: Math.round(r.top),
          w: Math.round(r.width),
          h: Math.round(r.height),
        };
      }),
      null, 1,
    );
  })()`);
  console.log(out);
} finally {
  b.close();
}
