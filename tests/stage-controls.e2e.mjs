import assert from 'node:assert/strict';
import { launchBrowser } from './chrome.mjs';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const browser = await launchBrowser({ size: '390,844', prefix: 'stage-controls' });
try {
  await browser.send('Page.enable');
  for (let i = 0; i < 80 && !(await browser.evalJs('!!window.__mephisto')); i++) await delay(150);
  assert.equal(await browser.evalJs('!!window.__mephisto'), true);

  const first = JSON.parse(await browser.evalJs(`(() => {
    const scene = window.__mephisto.scene3D;
    document.getElementById('btn-stage-demo').click();
    document.getElementById('btn-stage-rotate').click();
    return JSON.stringify({ demo: scene.autoDemo, rotate: scene.controls.autoRotate,
      camera: scene.camera.position.toArray(), label: document.getElementById('btn-stage-rotate').textContent });
  })()`));
  assert.equal(first.demo, true);
  assert.equal(first.rotate, true);
  assert.equal(first.label, '停止旋转');
  await delay(900);
  const turned = JSON.parse(await browser.evalJs('JSON.stringify(window.__mephisto.scene3D.camera.position.toArray())'));
  assert.ok(Math.hypot(...turned.map((value, index) => value - first.camera[index])) > 0.02);

  const reset = JSON.parse(await browser.evalJs(`(() => {
    document.getElementById('btn-stage-reset').click();
    const scene = window.__mephisto.scene3D;
    return JSON.stringify({ rotate: scene.controls.autoRotate,
      label: document.getElementById('btn-stage-rotate').textContent });
  })()`));
  assert.equal(reset.rotate, false);
  assert.equal(reset.label, '旋转');
  await delay(1000);
  const distance = await browser.evalJs('window.__mephisto.scene3D.camera.position.distanceTo(window.__mephisto.scene3D.idealCamPos)');
  assert.ok(distance < 0.1, `camera failed to return to front (${distance})`);
  await browser.evalJs("document.getElementById('btn-stage-demo').click()");
  assert.equal(await browser.evalJs('window.__mephisto.scene3D.autoDemo'), false);
  console.log('STAGE OK: demo, rotation and reset');
} finally {
  browser.close();
}
