// Measures how often the bird actually uses its beak, instead of a wing, while typing.
// Run against `npm run dev`.
import { launchBrowser } from './chrome.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));
const browser = await launchBrowser({ size: '760,700', prefix: 'mephisto-peckprofile' });
const { send } = browser;
try {
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };

  for (let i = 0; i < 120; i++) {
    if (await evalJs('!!(window.__mephisto && window.__mephisto.scene3D)')) break;
    await delay(100);
  }
  await delay(1500);

  // Count real beak pecks by wrapping the character method.
  await evalJs(`(() => {
    const s = window.__mephisto.scene3D;
    window.__pecks = 0;
    const orig = s.character.triggerBeakPeck.bind(s.character);
    s.character.triggerBeakPeck = (v) => { window.__pecks++; return orig(v); };
  })()`);

  const KEYS = 'QWERTYUIOPASDFGHJKLZXCVBNM'.split('');
  const run = async (label, count, gap) => {
    await evalJs('window.__pecks = 0');
    const t0 = Date.now();
    for (let i = 0; i < count; i++) {
      await evalJs(`window.__mephisto.scene3D.handleKey('Key${KEYS[i % KEYS.length]}', true)`);
      await delay(24);
      await evalJs(`window.__mephisto.scene3D.handleKey('Key${KEYS[i % KEYS.length]}', false)`);
      await delay(gap - 24);
    }
    const secs = (Date.now() - t0) / 1000;
    const pecks = await evalJs('window.__pecks');
    console.log(`${label}: ${count} keystrokes in ${secs.toFixed(1)}s (${(count / secs).toFixed(1)}/s) -> ${pecks} beak pecks = ${(pecks / count * 100).toFixed(0)}% of keys, ${(pecks / secs).toFixed(2)} pecks/s`);
  };

  await run('fast typing  ', 40, 70);
  await delay(2500);
  await run('normal typing', 24, 170);

  // A custom key list is an explicit "peck THIS key" request, so it must stay eager.
  await evalJs("window.__mephisto.scene3D.setPeckMode('custom'); window.__mephisto.scene3D.setCustomPeckKeys(['Space'])");
  await delay(2600);
  await evalJs('window.__pecks = 0');
  for (let i = 0; i < 8; i++) {
    await evalJs("window.__mephisto.scene3D.handleKey('Space', true)");
    await delay(30);
    await evalJs("window.__mephisto.scene3D.handleKey('Space', false)");
    await delay(170);
  }
  console.log(`custom Space: 8 presses -> ${await evalJs('window.__pecks')} beak pecks`);
} finally {
  browser.close();
}
