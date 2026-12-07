import assert from 'node:assert/strict';
import { launchBrowser } from './chrome.mjs';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const browser = await launchBrowser({ size: '390,844', prefix: 'privacy-demo' });

try {
  await browser.send('Page.enable');
  await browser.send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
  });
  await browser.send('Page.reload');
  for (let i = 0; i < 80 && !(await browser.evalJs('!!window.__mephisto')); i++) await delay(150);

  const focused = JSON.parse(await browser.evalJs(`(() => {
    document.querySelector('[data-web-tab="privacy"]').click();
    const input = document.getElementById('web-password-demo');
    const beforeKeys = window.__mephisto.scene3D.totalKeys;
    input.focus();
    input.value = 'demo';
    input.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', key: 'a', bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA', key: 'a', bubbles: true }));
    return JSON.stringify({ visible: input.getBoundingClientRect().height > 0,
      active: document.activeElement === input, privacy: window.__mephisto.privacyMode,
      scenePrivacy: window.__mephisto.scene3D.privacyMode,
      keysUnchanged: window.__mephisto.scene3D.totalKeys === beforeKeys,
      userSelect: getComputedStyle(input).webkitUserSelect });
  })()`));
  assert.ok(focused.visible && focused.active, 'the password field is usable on mobile');
  assert.ok(focused.privacy && focused.scenePrivacy, 'focusing the field covers the bird’s eyes');
  assert.ok(focused.keysUnchanged, 'password keystrokes are not mirrored onto the keyboard');
  assert.equal(focused.userSelect, 'text', 'Safari can edit the password field');

  const blurred = JSON.parse(await browser.evalJs(`(() => {
    const input = document.getElementById('web-password-demo');
    input.blur();
    return JSON.stringify({ privacy: window.__mephisto.privacyMode,
      scenePrivacy: window.__mephisto.scene3D.privacyMode, value: input.value });
  })()`));
  assert.ok(!blurred.privacy && !blurred.scenePrivacy, 'leaving the field restores the bird');
  assert.equal(blurred.value, '', 'the demonstration password is cleared');
  console.log('PRIVACY OK: focus covers eyes, typing stays private, blur clears demo');
} finally {
  browser.close();
}
