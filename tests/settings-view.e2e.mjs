import assert from 'node:assert/strict';
import { launchBrowser } from './chrome.mjs';

const browser = await launchBrowser({ prefix: 'settings-view' });
try {
  for (let i = 0; i < 80; i++) {
    if (await browser.evalJs("!!document.getElementById('settings-popover')")) break;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  const result = await browser.evalJs(`(async () => {
    try {
    const { captureSettingsView, applyViewPatch } = await import('/src/desktopSettings.ts');
    const { settingsMarkup } = await import('/src/settingsMarkup.ts');
    const source = document.getElementById('settings-popover');
    const targetHost = document.createElement('div');
    targetHost.innerHTML = settingsMarkup();
    const target = targetHost.firstElementChild;
    const cache = new Map();
    const first = captureSettingsView(source, cache, 1, false);
    applyViewPatch(target, first);
    const firstMatches = target.querySelector('#preset-list').children.length ===
      source.querySelector('#preset-list').children.length;
    source.querySelector('#pet-opacity').value = '43';
    source.querySelector('#pet-opacity-reset').textContent = '43%';
    const second = captureSettingsView(source, cache, 2, false);
    applyViewPatch(target, second);
    return {
      firstMatches,
      secondIsSmall: second.elements.length < first.elements.length,
      value: target.querySelector('#pet-opacity').value,
      label: target.querySelector('#pet-opacity-reset').textContent,
    };
    } catch (error) { return { error: String(error) }; }
  })()`);
  assert.ok(result, 'browser returned a settings view result');
  assert.equal(result.error, undefined, result.error);
  assert.equal(result.firstMatches, true);
  assert.equal(result.secondIsSmall, true);
  assert.equal(result.value, '43');
  assert.equal(result.label, '43%');
} finally {
  browser.close();
}
