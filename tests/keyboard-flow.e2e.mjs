import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchBrowser } from './chrome.mjs';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const browser = await launchBrowser({ size: '1160,448', prefix: 'mephisto-e2e' });
const { send } = browser;
try {
  const evalJs = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  for (let i = 0; i < 100; i++) {
    if (await evalJs("document.querySelector('#key-count') !== null")) break;
    await delay(100);
  }
  const count = async () => Number(await evalJs("document.querySelector('#key-count').textContent"));
  const key = async (type, code, keyName, vk, autoRepeat = false) => send('Input.dispatchKeyEvent', {
    type, code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, autoRepeat,
  });
  const before = await count();
  await key('keyDown', 'KeyA', 'a', 65);
  await key('keyDown', 'KeyA', 'a', 65, true);
  await delay(100);
  await key('keyDown', 'KeyA', 'a', 65, true);
  await key('keyUp', 'KeyA', 'a', 65);
  assert.equal(await count(), before + 2, 'held key repeats should animate at a bounded rate');
  await evalJs("document.querySelector('[data-state3d=happy]').click()");
  assert.equal(await evalJs("document.querySelector('#act-auto').textContent"), '恢复自动行为');
  if (process.env.REVIEW_SCREENSHOTS) {
    await evalJs("document.querySelector('#act-sing').click()");
    await delay(120);
    const entering = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(tmpdir(), 'mephisto-sing-enter.png'), Buffer.from(entering.data, 'base64'));
    await delay(500);
    const settled = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(tmpdir(), 'mephisto-sing-settled.png'), Buffer.from(settled.data, 'base64'));
    await delay(3000);
  }
  await key('keyDown', 'KeyB', 'b', 66);
  await key('keyUp', 'KeyB', 'b', 66);
  assert.ok((await evalJs("document.querySelector('#act-auto').textContent")).startsWith('自动 ·'), 'typing should exit preview');
  const beforeUnknown = await count();
  await key('keyDown', 'F13', 'F13', 124);
  await key('keyUp', 'F13', 'F13', 124);
  assert.equal(await count(), beforeUnknown + 1, 'unmapped key should still react');
  await evalJs("window.__mephisto.scene3D.triggerCaw('测试台词', 450)");
  assert.equal(await evalJs("document.querySelector('#speech-bubble').textContent"), '测试台词');
  assert.equal(await evalJs("document.querySelector('#speech-bubble').classList.contains('visible')"), true);
  await delay(600);
  assert.equal(await evalJs("document.querySelector('#speech-bubble').classList.contains('visible')"), false);
  console.log('PASS repeated key, preview exit, unmapped key and speech bubble');
  if (process.env.REVIEW_AUDIO_SCREENSHOT) {
    await evalJs("document.querySelector('[data-tab=interact]').click(); document.querySelector('[data-collapse-toggle=audio]').click()");
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(tmpdir(), 'mephisto-audio-settings.png'), Buffer.from(shot.data, 'base64'));
  }
  if (process.env.REVIEW_AUDIO_FLOW) {
    const uploadWav = (seconds, channel = 'song') => evalJs(`(() => {
      const samples = ${seconds} * 8000;
      const bytes = new Uint8Array(44 + samples);
      bytes.fill(128, 44);
      const view = new DataView(bytes.buffer);
      const label = (at, text) => { for (let i = 0; i < text.length; i++) bytes[at + i] = text.charCodeAt(i); };
      label(0, 'RIFF'); view.setUint32(4, 36 + samples, true); label(8, 'WAVE');
      label(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
      view.setUint16(22, 1, true); view.setUint32(24, 8000, true);
      view.setUint32(28, 8000, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
      label(36, 'data'); view.setUint32(40, samples, true);
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes], 'test-${channel}-${seconds}.wav', { type: 'audio/wav' }));
      const input = document.querySelector('[data-audio-file=${channel}]');
      input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await uploadWav(1);
    let uploaded = false;
    for (let i = 0; i < 40; i++) {
      if ((await evalJs("document.querySelector('[data-audio-info=song]').textContent")).includes('1.0s')) { uploaded = true; break; }
      await delay(100);
    }
    assert.ok(uploaded, 'song upload should set one-second duration');
    assert.ok(Math.abs(await evalJs("window.__mephisto.audio.getClip('song').duration") - 1) < 0.1);
    await uploadWav(6);
    await delay(300);
    assert.ok((await evalJs("document.querySelector('#audio-message').textContent")).includes('5 秒'), 'songs longer than five seconds should be rejected');
    assert.ok((await evalJs("document.querySelector('[data-audio-info=song]').textContent")).includes('1.0s'), 'invalid upload must keep the previous clip');
    await send('Page.reload');
    await delay(700);
    let restored = false;
    for (let i = 0; i < 60; i++) {
      if ((await evalJs("document.querySelector('[data-audio-info=song]')?.textContent ?? ''")).includes('1.0s')) { restored = true; break; }
      await delay(100);
    }
    assert.ok(restored, 'uploaded song should persist after reload');
    await uploadWav(1, 'caw');
    let cawReady = false;
    for (let i = 0; i < 40; i++) {
      if (await evalJs("!!window.__mephisto.audio.getClip('caw')")) { cawReady = true; break; }
      await delay(100);
    }
    assert.ok(cawReady, 'caw upload should be saved');
    await evalJs("document.querySelector('[data-fixed-audio-btn=keyboard]').click()");
    assert.equal(await evalJs("window.__mephisto.audio.isFixedEnabled('keyboard')"), false);
    await evalJs("document.querySelector('[data-custom-audio-btn=caw]').click()");
    assert.equal(await evalJs("window.__mephisto.audio.isEnabled('caw')"), false);
    await evalJs("document.querySelector('#btn-audio-master').click()");
    assert.equal(await evalJs("window.__mephisto.audio.isMasterEnabled()"), false);
    console.log('PASS song/caw uploads, five-second limit, persistence and sound switches');
  }
  if (process.env.REVIEW_WORK_FLOW) {
    const status = () => evalJs('window.__mephisto.scene3D.behavior.state');
    await key('keyDown', 'KeyD', 'd', 68);
    await key('keyUp', 'KeyD', 'd', 68);
    assert.equal(await status(), 'work', 'ordinary typing should enter focused work');
    for (const letter of 'EFGHIJKLMNOPQRS') {
      const vk = letter.charCodeAt(0);
      await key('keyDown', `Key${letter}`, letter.toLowerCase(), vk);
      await key('keyUp', `Key${letter}`, letter.toLowerCase(), vk);
    }
    assert.equal(await status(), 'angry', 'very fast typing should cause anger');
    console.log('PASS focused work and fast typing anger');
  }
  if (process.env.REVIEW_SLEEP_FLOW) {
    const status = () => evalJs('window.__mephisto.scene3D.behavior.state');
    const capture = async name => {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(tmpdir(), `mephisto-${name}.png`), Buffer.from(shot.data, 'base64'));
    };
    let slept = false;
    for (let i = 0; i < 300; i++) {
      if (await status() === 'sleep') { slept = true; break; }
      await delay(150);
    }
    assert.ok(slept, 'idle pet should reach sleep');
    await capture('sleep-entry');
    await delay(1000);
    await capture('sleep-settled');
    const beforeWaking = await count();
    await key('keyDown', 'KeyC', 'c', 67);
    await key('keyUp', 'KeyC', 'c', 67);
    assert.equal(await status(), 'waking', 'first key should start waking');
    await key('keyDown', 'KeyX', 'x', 88);
    await key('keyUp', 'KeyX', 'x', 88);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 430, button: 'none', buttons: 0 });
    assert.equal(await status(), 'waking', 'mouse movement should not interrupt waking');
    assert.equal(await count(), beforeWaking, 'keys during waking should not mirror or update typing feedback');
    assert.equal(await evalJs("document.querySelectorAll('#key-bubble-layer .key-pop-bubble').length"), 0, 'waking should hide key feedback');
    await delay(500);
    await capture('waking');
    await delay(850);
    assert.equal(await status(), 'angry', 'waking should lead to anger');
    await key('keyDown', 'KeyY', 'y', 89);
    await key('keyUp', 'KeyY', 'y', 89);
    assert.equal(await count(), beforeWaking + 1, 'typing feedback should resume when angry');
    await capture('angry-after-waking');
    console.log('PASS sleep, waking, anger sequence');
  }
  if (process.env.REVIEW_SHAKE_FLOW) {
    const status = () => evalJs('window.__mephisto.scene3D.behavior.state');
    const mouse = (type, x, y, buttons) => send('Input.dispatchMouseEvent', {
      type, x, y, button: 'left', buttons, clickCount: 1,
    });
    const hit = JSON.parse(await evalJs(`(() => {
      const s = window.__mephisto.scene3D;
      const r = document.querySelector('.pet-stage canvas').getBoundingClientRect();
      const points = [];
      for (let x = r.left; x < r.right; x += 12) {
        for (let y = r.top; y < r.bottom; y += 12) {
          if (s.hitsCharacter(x, y)) points.push([x, y]);
        }
      }
      return JSON.stringify(points[Math.floor(points.length / 2)] ?? null);
    })()`));
    assert.ok(hit, 'bird has a hit point');
    const [hx, hy] = hit;
    await mouse('mousePressed', hx, hy, 1);
    await delay(300);
    assert.equal(await status(), 'grabbed', 'holding the pet should grab it');
    const points = Array.from({ length: 8 }, (_, i) => [hx + (i % 2 ? -65 : 65), hy + (i % 2 ? 25 : -25)]);
    for (const [x, y] of points) {
      await mouse('mouseMoved', x, y, 1);
      await delay(35);
    }
    assert.equal(await status(), 'dizzy', 'vigorous shaking should cause dizziness while held');
    await mouse('mouseReleased', hx - 65, hy + 25, 0);
    assert.equal(await status(), 'dizzy', 'dizziness should persist after release');
    await delay(3600);
    assert.equal(await status(), 'dizzy', 'pet should remain dizzy on the ground');
    await delay(600);
    assert.equal(await status(), 'angry', 'dizziness should end in anger');
    console.log('PASS held shake, released dizziness, anger sequence');
  }
} finally {
  browser.close();
  await delay(300);
}
