// Runtime health sweep: console noise, uncaught errors, draw-call/object budget, FPS.
// Run against `npm run dev`.
import { launchBrowser } from './chrome.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));
const browser = await launchBrowser({ size: '1160,448', prefix: 'mephisto-health' });
const { send, events } = browser;
try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Page.reload');
  await delay(6000); // let the scene settle + a few behaviour cycles

  const evalJs = browser.evalJs;

  const report = await evalJs(`(async () => {
    const m = window.__mephisto;
    if (!m) return { error: 'no __mephisto handle' };
    const s = m.scene3D;
    const renderer = s.renderer;
    const info = renderer.info;

    // sample FPS over 1.5s
    let frames = 0;
    const t0 = performance.now();
    await new Promise(res => {
      const tick = () => { frames++; if (performance.now() - t0 < 1500) requestAnimationFrame(tick); else res(); };
      requestAnimationFrame(tick);
    });
    const fps = frames / ((performance.now() - t0) / 1000);

    // count GPU resources that might leak
    let geometries = 0, textures = 0, materials = 0, objects = 0;
    s.scene.traverse(o => {
      objects++;
      if (o.geometry) geometries++;
      if (o.material) Array.isArray(o.material) ? materials += o.material.length : materials++;
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const mat of mats) {
          for (const key of Object.keys(mat)) {
            const v = mat[key];
            if (v && v.isTexture) textures++;
          }
        }
      }
    });

    return {
      fps: +fps.toFixed(1),
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      sceneObjects: objects,
      materials,
      jsHeapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
      edgeDock: s.edgeDock,
      behavior: s.character?.getBehavior?.() ?? null,
    };
  })()`);

  const consoleEvents = events.filter(e =>
    e.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(e.params.type));
  const exceptions = events.filter(e => e.method === 'Runtime.exceptionThrown');
  const logEntries = events.filter(e => e.method === 'Log.entryAdded' && e.params.entry.level === 'error');

  console.log('--- runtime budget ---');
  console.log(JSON.stringify(report, null, 2));
  console.log('--- console errors/warnings:', consoleEvents.length + exceptions.length + logEntries.length, '---');
  for (const e of consoleEvents) {
    console.log('[console]', e.params.type, (e.params.args || []).map(a => a.value ?? a.description).join(' '));
  }
  for (const e of exceptions) {
    console.log('[exception]', e.params.exceptionDetails.text, e.params.exceptionDetails.exception?.description?.split('\n')[0] ?? '');
  }
  for (const e of logEntries) {
    console.log('[log]', e.params.entry.text.slice(0, 200), e.params.entry.url ?? '');
  }
  if (!consoleEvents.length && !exceptions.length && !logEntries.length) console.log('(clean)');
} finally {
  browser.close();
}
