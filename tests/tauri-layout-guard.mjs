// Simulate the Tauri desktop window (1160x448 + tauri classes) and confirm the
// phone/tablet media queries did not hijack the desktop layout.
import { launchBrowser } from './chrome.mjs';
import assert from 'node:assert/strict';
const delay = ms => new Promise(r => setTimeout(r, ms));
const b = await launchBrowser({ size: '1160,448', prefix: 'tauri-sim' });
try {
  await b.send('Page.enable');
  for (let i = 0; i < 60 && !(await b.evalJs("!!document.getElementById('stage-card')")); i++) await delay(200);
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1160, height: 448, deviceScaleFactor: 1, mobile: false });
  await b.send('Page.reload');
  for (let i = 0; i < 60; i++) { if (await b.evalJs("!!document.getElementById('stage-card')")) break; await delay(200); }
  await delay(1200);
  await b.evalJs(`(() => {
    document.documentElement.classList.add('tauri-desktop');
    document.body.classList.add('tauri-mode');
    document.getElementById('settings-popover').classList.remove('collapsed');
  })()`);
  await delay(600);
  const out = await b.evalJs(`(() => {
    const st = document.getElementById('stage-card').getBoundingClientRect();
    const pop = document.getElementById('settings-popover').getBoundingClientRect();
    const cs = getComputedStyle(document.getElementById('stage-card'));
    const update = document.getElementById('btn-check-update').getBoundingClientRect();
    const quit = document.getElementById('btn-quit-app').getBoundingClientRect();
    return JSON.stringify({ stage: [Math.round(st.x), Math.round(st.y), Math.round(st.width), Math.round(st.height)],
      stagePos: cs.position, pop: [Math.round(pop.x), Math.round(pop.y), Math.round(pop.width)],
      update: [Math.round(update.x), Math.round(update.width)], quit: [Math.round(quit.x), Math.round(quit.width)],
      mcp: !!document.getElementById('btn-copy-mcp'),
      webShell: getComputedStyle(document.getElementById('web-shell')).display,
      webActions: getComputedStyle(document.querySelector('.web-stage-actions')).display,
      speechBubble: !!document.getElementById('speech-bubble') });
  })()`);
  console.log('tauri-sim:', out);
  const m = JSON.parse(out);
  assert.equal(m.stage[2], 360);
  assert.equal(m.stage[3], 350);
  assert.ok(m.update[1] >= 150 && m.update[0] + m.update[1] < m.quit[0], 'update button is readable beside quit');
  assert.equal(m.mcp, false, 'MCP settings are removed');
  assert.equal(m.webShell, 'none', 'browser title, counts and download must be hidden in the Windows app');
  assert.equal(m.webActions, 'none', 'browser stage controls must be hidden in the Windows app');
  assert.equal(m.speechBubble, false, 'text speech bubble is removed');
  await b.send('Emulation.setDeviceMetricsOverride', { width: 760, height: 448, deviceScaleFactor: 1, mobile: false });
  await b.evalJs(`(() => {
    const app = window.__mephisto;
    app.compactWindow = true;
    app.popoverSide = 'left';
    app.settingsOpen = true;
    app.syncUIState();
  })()`);
  const narrow = JSON.parse(await b.evalJs(`(() => {
    const stage = document.getElementById('stage-card').getBoundingClientRect();
    const panel = document.getElementById('settings-popover').getBoundingClientRect();
    return JSON.stringify({ stageLeft: stage.left, stageRight: stage.right,
      panelLeft: panel.left, panelRight: panel.right });
  })()`));
  assert.ok(narrow.panelLeft >= 0 && narrow.panelRight <= 760, 'compact settings panel stays inside the window');
  assert.ok(narrow.stageLeft >= narrow.panelRight && narrow.stageRight <= 760, 'pet stays beside the panel');
  console.log('DESKTOP OK: layout, update button, browser UI isolation, and bubble removal');
} finally { b.close(); }
