// Leak probe: hammer the interactive paths that create/destroy objects and
// check whether GPU-side geometry/texture counts creep upward.
// Run against `npm run dev`.
import { launchBrowser } from './chrome.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));
const browser = await launchBrowser({ size: '1160,448', prefix: 'mephisto-leak' });
const { evalJs } = browser;
try {
  await browser.send('Runtime.enable');
  await delay(4000);

  const snapshot = () => evalJs(`(() => {
    const s = window.__mephisto.scene3D;
    let objects = 0, geoms = new Set(), texs = new Set();
    s.scene.traverse(o => {
      objects++;
      if (o.geometry) geoms.add(o.geometry.uuid);
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const mat of mats) for (const k of Object.keys(mat)) if (mat[k] && mat[k].isTexture) texs.add(mat[k].uuid);
    });
    return {
      objects, uniqueGeometries: geoms.size, uniqueTextures: texs.size,
      rendererGeoms: s.renderer.info.memory.geometries,
      rendererTexs: s.renderer.info.memory.textures,
      heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
    };
  })()`);

  const base = await snapshot();
  console.log('baseline ', JSON.stringify(base));

  const ROUNDS = 12;
  for (let round = 1; round <= ROUNDS; round++) {
    // open + close settings, fire off the action buttons that allocate effects
    await evalJs(`(async () => {
      const s = window.__mephisto.scene3D;
      const gear = document.getElementById('btn-settings') || document.querySelector('.gear-btn');
      for (let i = 0; i < 4; i++) {
        try { gear?.click(); } catch {}
        await new Promise(r => setTimeout(r, 120));
        try { document.getElementById('btn-close-settings')?.click(); } catch {}
        await new Promise(r => setTimeout(r, 120));
      }
      try { s.triggerCaw?.(); } catch {}
      try { s.triggerCawAction?.(); } catch {}
      await new Promise(r => setTimeout(r, 400));
    })()`);
  }

  const after = await snapshot();
  console.log('after ' + ROUNDS + ' rounds', JSON.stringify(after));

  const g = after.uniqueGeometries - base.uniqueGeometries;
  const t = after.uniqueTextures - base.uniqueTextures;
  const o = after.objects - base.objects;
  console.log(`delta: objects +${o}, geometries +${g}, textures +${t}`);
  if (g > 40 || t > 20) {
    console.log('VERDICT: suspicious growth — possible leak on repeated interaction');
    process.exitCode = 1;
  } else {
    console.log('VERDICT: stable');
  }
} finally {
  browser.close();
}
