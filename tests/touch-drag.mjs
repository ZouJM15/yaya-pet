// Touch interaction: dragging the bird with a finger must grab it (not scroll the page).
import { launchBrowser } from './chrome.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));
const browser = await launchBrowser({ size: '390,844', prefix: 'mephisto-touch' });
const { send, evalJs } = browser;

const touch = (type, x, y) => send('Input.dispatchTouchEvent', {
  type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, radiusX: 8, radiusY: 8, force: 1 }],
});

try {
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.reload');
  await delay(5500);

  const state = () => evalJs('window.__mephisto.scene3D.behavior.state');
  const info = () => evalJs(`JSON.stringify({
    state: window.__mephisto.scene3D.behavior.state,
    scrollY: window.scrollY,
    dock: window.__mephisto.scene3D.getEdgeDock(),
    scale: document.documentElement.style.zoom || 'none',
  })`);

  // find a point that actually hits the bird
  const hit = JSON.parse(await evalJs(`(() => {
    const s = window.__mephisto.scene3D, out = [];
    for (let x = 100; x < 320; x += 12) for (let y = 250; y < 560; y += 12) {
      if (s.hitsCharacter(x, y)) out.push([x, y]);
    }
    return JSON.stringify(out.length ? out[Math.floor(out.length / 2)] : [195, 400]);
  })()`));
  console.log('hit point:', hit, 'initial:', await info());

  // drag upwards with one finger
  await touch('touchStart', hit[0], hit[1]);
  await delay(120);
  for (let i = 1; i <= 6; i++) {
    await touch('touchMove', hit[0], hit[1] - i * 14);
    await delay(60);
  }
  const dragging = await info();
  console.log('while dragging:', dragging);

  await touch('touchEnd', hit[0], hit[1] - 84);
  await delay(500);
  console.log('after release:', await info());

  const parsed = JSON.parse(dragging);
  if (parsed.scrollY !== 0) console.log('FAIL page scrolled during drag');
  if (!['grabbed', 'held'].includes(parsed.state)) console.log('NOTE state was', parsed.state);
  console.log(parsed.state !== 'idle' || Number(parsed.dock) !== 0 ? 'TOUCH OK (bird responded)' : 'TOUCH: no response');
} finally {
  browser.close();
}
