import assert from 'node:assert/strict';
import { launchBrowser } from './chrome.mjs';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const browser = await launchBrowser({ size: '1440,900', prefix: 'web-landing' });

try {
  await browser.send('Runtime.enable');
  for (let i = 0; i < 80; i++) {
    if (await browser.evalJs('!!window.__mephisto')) break;
    await delay(150);
  }
  assert.ok(await browser.evalJs('!!window.__mephisto'), 'page initialized');

  const layout = JSON.parse(await browser.evalJs(`(() => {
    const rect = selector => {
      const box = document.querySelector(selector).getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width };
    };
    return JSON.stringify({
      title: rect('.web-intro'), stats: rect('.web-stats'), download: rect('.web-download'),
      stage: rect('.pet-stage'), settings: rect('.settings-popover'),
      gear: getComputedStyle(document.querySelector('.pet-gear-btn')).display,
    });
  })()`));
  assert.ok(layout.title.right < layout.stats.left && layout.stats.right < layout.download.left,
    'title, stats, and download stay in order');
  assert.ok(layout.download.bottom < layout.stage.top, 'header row stays above stage');
  assert.ok(layout.stage.right < layout.settings.left, 'settings stay right of stage');
  assert.equal(layout.gear, 'none', 'desktop gear is hidden on web');

  const mouseYaw = () => browser.evalJs('window.__mephisto.scene3D.peripherals.mousePivot.rotation.y');
  assert.ok(Math.abs((await mouseYaw()) - (Math.PI - 0.10)) < 0.01, 'mouse faces the bird by default');
  await browser.evalJs("document.querySelector('[data-orient=viewer]').click()");
  assert.ok(Math.abs((await mouseYaw()) + 0.10) < 0.01, 'viewer option turns the mouse toward the viewer');
  await browser.evalJs("document.querySelector('[data-orient=mephisto]').click()");

  assert.equal(await browser.evalJs("document.querySelector('#settings-popover').dataset.webActive"), 'interact');
  assert.equal(await browser.evalJs("getComputedStyle(document.querySelector('[data-web-card=look]')).display"), 'none');
  await browser.evalJs("document.querySelector('[data-web-tab=style]').click()");
  assert.notEqual(await browser.evalJs("getComputedStyle(document.querySelector('[data-web-card=look]')).display"), 'none');

  await browser.evalJs("document.querySelector('[data-preset-id=mephisto-white]').dispatchEvent(new PointerEvent('pointerup', { button: 0 }))");
  assert.equal(await browser.evalJs("document.querySelector('.preset-pill.active').dataset.presetId"), 'mephisto-white');
  await browser.evalJs("document.querySelector('[data-web-theme=light]').click()");
  assert.equal(await browser.evalJs("document.body.classList.contains('web-light')"), true);
  assert.equal(await browser.evalJs("document.querySelector('.preset-pill.active').dataset.presetId"), 'mephisto-dark');

  await browser.evalJs("document.querySelector('[data-web-tab=interact]').click()");
  await browser.evalJs("document.querySelector('#btn-peek-demo').click()");
  await delay(500);
  assert.equal(await browser.evalJs('window.__mephisto.webPeekSide'), 'left');
  await browser.evalJs("document.querySelector('#btn-peek-demo').click()");
  await delay(500);
  assert.equal(await browser.evalJs('window.__mephisto.webPeekSide'), 'none');

  await browser.send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 1, mobile: true,
  });
  await browser.send('Page.reload');
  for (let i = 0; i < 80; i++) {
    if (await browser.evalJs('!!window.__mephisto')) break;
    await delay(150);
  }
  const mobile = JSON.parse(await browser.evalJs(`(() => JSON.stringify({
    scrollHeight: document.documentElement.scrollHeight,
    viewport: innerHeight,
    stageBottom: document.querySelector('#stage-card').getBoundingClientRect().bottom,
    settingsTop: document.querySelector('#settings-popover').getBoundingClientRect().top,
    actions: [...document.querySelectorAll('#state-3d-group button')].filter(
      button => button.getBoundingClientRect().height > 0).length,
  }))()`));
  assert.ok(mobile.scrollHeight <= mobile.viewport, 'mobile page fits one viewport');
  assert.ok(mobile.stageBottom < mobile.settingsTop, 'settings stay below the stage');
  assert.equal(mobile.actions, 6, 'all six mobile behavior previews are visible');
  for (const tab of ['style', 'audio', 'peck', 'privacy']) {
    await browser.evalJs(`document.querySelector('[data-web-tab=${tab}]').click()`);
    assert.equal(await browser.evalJs("document.querySelector('#settings-popover').dataset.webActive"), tab);
    const visibleCard = { style: 'look', audio: 'audio', peck: 'peck', privacy: 'privacy' }[tab];
    assert.notEqual(await browser.evalJs(`getComputedStyle(document.querySelector('[data-web-card=${visibleCard}]')).display`),
      'none', `${tab} controls are visible`);
  }

  for (const [width, height] of [[375, 667], [844, 390]]) {
    await browser.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile: true,
    });
    await delay(150);
    const sized = JSON.parse(await browser.evalJs(`(() => JSON.stringify({
      viewport: innerHeight,
      document: document.documentElement.scrollHeight,
      stage: document.querySelector('#stage-card').getBoundingClientRect().height,
      settings: document.querySelector('#settings-popover').getBoundingClientRect().height,
    }))()`));
    assert.ok(sized.document <= sized.viewport, `${width}x${height} fits one viewport`);
    assert.ok(sized.stage < 420, `${width}x${height} stage is compact`);
    assert.ok(sized.settings > 0, `${width}x${height} settings are visible`);
  }

  const exceptions = browser.events.filter(event => event.method === 'Runtime.exceptionThrown');
  assert.equal(exceptions.length, 0, 'no uncaught browser errors');
  console.log('web landing OK');
} finally {
  browser.close();
}
