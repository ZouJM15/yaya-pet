import assert from 'node:assert/strict';
import { launchBrowser } from './chrome.mjs';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const browser = await launchBrowser({ size: '390,844', prefix: 'web-keyboard' });

try {
  await browser.send('Page.enable');
  await browser.send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 3, mobile: true,
  });
  await browser.send('Page.reload');
  await delay(500);

  for (let i = 0; i < 80; i++) {
    if (await browser.evalJs('!!window.__mephisto && !document.querySelector("#stage-loading")')) break;
    await delay(150);
  }
  assert.ok(await browser.evalJs('!!window.__mephisto'), '3D scene initializes after the page shell');
  assert.equal(await browser.evalJs('!!document.querySelector("#stage-loading")'), false, 'stage loader clears');

  await browser.evalJs('document.querySelector("[data-web-tab=style]").click()');
  assert.equal(await browser.evalJs('getComputedStyle(document.querySelector("[data-web-card=kb]")).display'), 'flex');

  await browser.evalJs('document.querySelectorAll("[data-layout]")[0].click()');
  assert.equal(await browser.evalJs('window.__mephisto.layoutId'), '65');
  await browser.evalJs('document.querySelector("[data-kb-mode=follow]").click()');
  assert.equal(await browser.evalJs('window.__mephisto.keyboardColorMode'), 'follow');

  const width = await browser.evalJs('document.documentElement.scrollWidth');
  assert.equal(width, 390, 'keyboard settings do not create horizontal overflow');
  console.log('Mobile keyboard settings and deferred 3D loading passed.');
} finally {
  browser.close();
}
