import assert from 'node:assert/strict';
import { launchBrowser } from './chrome.mjs';

const browser = await launchBrowser({
  url: 'http://127.0.0.1:1420/menu.html',
  prefix: 'settings-window-style',
});
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    ready = await browser.evalJs('!!document.getElementById("settings-popover")');
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  assert.equal(ready, true, 'settings window mounted');
  const result = JSON.parse(await browser.evalJs(`(() => {
    const body = getComputedStyle(document.body);
    const menu = getComputedStyle(document.getElementById('settings-popover'));
    return JSON.stringify({
      bodyBackground: body.backgroundImage,
      bodyColor: body.backgroundColor,
      radius: menu.borderTopLeftRadius,
      overflow: menu.overflow,
    });
  })()`));
  assert.equal(result.bodyBackground, 'none');
  assert.equal(result.bodyColor, 'rgba(0, 0, 0, 0)');
  assert.equal(result.radius, '14px');
  assert.equal(result.overflow, 'hidden');
  const footer = JSON.parse(await browser.evalJs(`(() => {
    const label = document.getElementById('stage-status-line');
    const update = document.getElementById('btn-check-update');
    const quit = document.getElementById('btn-quit-app');
    label.textContent = '当前 v1.0.2';
    update.textContent = '发现新版 v1.0.3 · 立即更新';
    update.classList.add('has-update');
    const labelBox = label.getBoundingClientRect();
    const updateBox = update.getBoundingClientRect();
    const quitBox = quit.getBoundingClientRect();
    return JSON.stringify({
      labelText: label.textContent,
      updateText: update.textContent,
      updateColor: getComputedStyle(update).color,
      updateFits: update.scrollWidth <= update.clientWidth,
      gaps: [updateBox.left - labelBox.right, quitBox.left - updateBox.right],
    });
  })()`));
  assert.equal(footer.labelText, '当前 v1.0.2');
  assert.equal(footer.updateText, '发现新版 v1.0.3 · 立即更新');
  assert.equal(footer.updateFits, true, 'available update label fits the footer');
  assert.ok(footer.gaps.every(gap => gap >= 7), 'footer controls remain separated');
  assert.equal(footer.updateColor, 'rgb(196, 240, 45)', 'new version is highlighted');
} finally {
  browser.close();
}
