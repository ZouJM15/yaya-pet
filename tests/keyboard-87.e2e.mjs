import assert from 'node:assert/strict';
import { launchBrowser } from './chrome.mjs';

const browser = await launchBrowser({ prefix: 'keyboard-87' });
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    ready = await browser.evalJs('!!window.__mephisto?.scene3D');
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  assert.equal(ready, true, 'scene initialized');
  const result = await browser.evalJs(`(() => {
    document.querySelector('[data-layout="87"]').click();
    const app = window.__mephisto;
    return JSON.stringify({
      selected: app.scene3D.peripherals.getLayout(),
      renderedKeys: app.scene3D.peripherals.keycaps.size,
      label: document.getElementById('kb-summary-pill').textContent,
      saved: JSON.parse(localStorage.getItem('mephisto.preferences.v2')).layoutId,
    });
  })()`);
  const state = JSON.parse(result);
  assert.deepEqual(state, {
    selected: '87', renderedKeys: 87, label: '87键', saved: '87',
  });
} finally {
  browser.close();
}
