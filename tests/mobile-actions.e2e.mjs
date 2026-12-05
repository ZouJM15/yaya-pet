import assert from 'node:assert/strict';
import { launchBrowser } from './chrome.mjs';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const browser = await launchBrowser({ size: '390,844', prefix: 'mobile-actions' });
const tap = async (x, y) => {
  await browser.send('Input.dispatchTouchEvent', {
    type: 'touchStart', touchPoints: [{ x, y, id: 1, radiusX: 5, radiusY: 5, force: 1 }],
  });
  await delay(55);
  await browser.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const birdPoint = async () => JSON.parse(await browser.evalJs(`(() => {
  const scene = window.__mephisto.scene3D;
  const rect = document.querySelector('#stage-card canvas').getBoundingClientRect();
  const hits = [];
  for (let y = rect.top + 10; y < rect.bottom - 10; y += 8) {
    for (let x = rect.left + 10; x < rect.right - 10; x += 8) {
      if (scene.pickFrontTarget(x, y) === 'character') hits.push([x, y]);
    }
  }
  return JSON.stringify(hits[Math.floor(hits.length / 2)] ?? null);
})()`));

try {
  await browser.send('Page.enable');
  for (let i = 0; i < 80 && !(await browser.evalJs('!!window.__mephisto')); i++) await delay(150);
  await browser.send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
  });
  await browser.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await browser.send('Page.reload');
  for (let i = 0; i < 80 && !(await browser.evalJs('!!window.__mephisto')); i++) await delay(150);
  await delay(1400);

  const layout = JSON.parse(await browser.evalJs(`(() => {
    const stage = document.getElementById('stage-card').getBoundingClientRect();
    const settings = document.getElementById('settings-popover').getBoundingClientRect();
    const theme = document.getElementById('web-stage-theme').getBoundingClientRect();
    const stats = document.querySelector('.web-stats').getBoundingClientRect();
    const actions = document.querySelector('.web-stage-actions').getBoundingClientRect();
    const interact = document.querySelector('[data-web-tab="interact"]');
    const demo = document.getElementById('btn-stage-demo');
    const selectEvent = new Event('selectstart', { bubbles: true, cancelable: true });
    const menuEvent = new Event('contextmenu', { bubbles: true, cancelable: true });
    const selectBlocked = !interact.dispatchEvent(selectEvent);
    const menuBlocked = !demo.dispatchEvent(menuEvent);
    const dl = document.querySelector('#web-download-link');
    const button = dl.getBoundingClientRect();
    return JSON.stringify({ stageTop: stage.top, stageRight: stage.right,
      settingsBottom: settings.bottom, themeBottom: theme.bottom,
      statsBottom: stats.bottom, statsWidth: stats.width,
      actionsTop: actions.top, actionsRight: actions.right,
      actionsHeight: actions.height,
      interactUserSelect: getComputedStyle(interact).webkitUserSelect,
      selectBlocked, menuBlocked,
      rootBackground: getComputedStyle(document.documentElement).backgroundColor,
      rootBackgroundImage: getComputedStyle(document.documentElement).backgroundImage,
      bodyBackground: getComputedStyle(document.body).backgroundColor,
      themeColor: document.querySelector('meta[name="theme-color"]').content,
      downloadTop: button.top, downloadWidth: button.width, href: dl.getAttribute('href'),
      repeatHeading: getComputedStyle(document.querySelector('[data-web-card="play"] > .kuro-collapse-head')).display,
      scrollHeight: document.documentElement.scrollHeight, height: innerHeight });
  })()`));
  assert.ok(layout.downloadWidth > 300, 'mobile installer button is visible below settings');
  assert.ok(layout.downloadTop >= layout.settingsBottom, 'installer button follows settings');
  assert.ok(layout.themeBottom < layout.stageTop, 'light and dark controls sit outside the stage');
  assert.ok(layout.statsWidth > 100 && layout.statsBottom < layout.stageTop,
    'mobile view and download counts are visible above the stage');
  assert.ok(layout.actionsTop >= layout.stageTop && layout.actionsRight < layout.stageRight,
    'demo, rotation and reset sit inside the stage');
  assert.ok(layout.actionsHeight <= 32, 'stage controls leave the bird unobstructed');
  assert.equal(layout.interactUserSelect, 'none', 'Safari text selection is disabled on interaction controls');
  assert.ok(layout.selectBlocked && layout.menuBlocked, 'selection and context menu events are blocked on controls');
  assert.equal(layout.rootBackground, 'rgb(10, 13, 12)', 'Safari under-page area has a solid dark color');
  assert.equal(layout.rootBackgroundImage, 'none', 'the root does not expose the desktop gradient outside the page');
  assert.equal(layout.bodyBackground, 'rgb(10, 13, 12)', 'the page has a solid color behind its gradient');
  assert.equal(layout.themeColor, '#0a0d0c', 'browser theme matches the dark page');
  assert.equal(layout.repeatHeading, 'none', 'duplicate interaction heading is removed');
  assert.equal(layout.href, '/downloads/yaya-pet-windows-x64-setup.exe');
  assert.ok(layout.scrollHeight <= layout.height + 1, 'mobile page fits the viewport');

  const lightTheme = JSON.parse(await browser.evalJs(`(() => {
    window.__mephisto.setWebTheme(false);
    return JSON.stringify({ root: getComputedStyle(document.documentElement).backgroundColor,
      body: getComputedStyle(document.body).backgroundColor,
      theme: document.querySelector('meta[name="theme-color"]').content });
  })()`));
  assert.equal(lightTheme.root, 'rgb(226, 228, 232)', 'light theme also covers the Safari under-page area');
  assert.equal(lightTheme.body, 'rgb(226, 228, 232)');
  assert.equal(lightTheme.theme, '#e2e4e8');
  await browser.evalJs('window.__mephisto.setWebTheme(true)');

  const peek = JSON.parse(await browser.evalJs(`(() => {
    const rect = document.getElementById('btn-peek-demo').getBoundingClientRect();
    return JSON.stringify([rect.x + rect.width / 2, rect.y + rect.height / 2]);
  })()`));
  await tap(...peek);
  await delay(900);
  assert.equal(await browser.evalJs('window.__mephisto.edgeDock'), 'left', 'touching the perch button docks the bird');

  const dockedBird = await birdPoint();
  assert.ok(dockedBird, 'docked bird remains hittable');
  await tap(...dockedBird);
  await delay(110);
  await tap(...dockedBird);
  for (let i = 0; i < 30; i++) {
    const settled = await browser.evalJs(`(() => {
      const scene = window.__mephisto.scene3D;
      return window.__mephisto.edgeDock === 'none' &&
        scene.character.getEdgeBlend() < 0.01 &&
        scene.suppressClickUntil < performance.now();
    })()`);
    if (settled) break;
    await delay(100);
  }
  assert.equal(await browser.evalJs('window.__mephisto.edgeDock'), 'none', 'double tap returns from the edge');

  const centeredBird = await birdPoint();
  assert.ok(centeredBird, 'centered bird remains hittable');
  await tap(...centeredBird);
  await delay(110);
  await tap(...centeredBird);
  const caw = JSON.parse(await browser.evalJs(`(() => {
    const scene = window.__mephisto.scene3D;
    return JSON.stringify({ timer: scene.character.cawTimer, state: scene.behavior.state,
      lastTap: scene.lastTouchTap, dragged: scene.pointerDragged,
      suppressedFor: scene.suppressClickUntil - performance.now() });
  })()`));
  assert.ok(caw.timer > 0, `double tap triggers caw: ${JSON.stringify(caw)}`);
  console.log('MOBILE OK: download, perch button, double tap return and caw');
} finally {
  browser.close();
}
