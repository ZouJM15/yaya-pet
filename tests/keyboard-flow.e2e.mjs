import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const profile = await mkdtemp(join(tmpdir(), 'mephisto-e2e-'));
const chrome = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'http://127.0.0.1:1420/',
], { stdio: 'ignore', windowsHide: true });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let port;
  for (let i = 0; i < 80; i++) {
    try { port = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break; }
    catch { await delay(100); }
  }
  assert.ok(port, 'Chrome debug port');
  const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const page = pages.find(p => p.type === 'page' && p.url.includes('1420'));
  assert.ok(page, 'preview tab');
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (pending.has(msg.id)) { const [resolve, reject] = pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result); }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const next = ++id; pending.set(next, [resolve, reject]); socket.send(JSON.stringify({ id: next, method, params }));
  });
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
  console.log('PASS repeated key, preview exit, unmapped key');
  if (process.env.REVIEW_AUDIO_SCREENSHOT) {
    await evalJs("document.querySelector('[data-tab=audio]').click()");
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
      if ((await evalJs("document.querySelector('[data-audio-info=song]').textContent")).includes('1.0 秒')) { uploaded = true; break; }
      await delay(100);
    }
    assert.ok(uploaded, 'song upload should set one-second duration');
    const beforeSong = await count();
    await evalJs("document.querySelector('#act-sing').click()");
    assert.ok((await evalJs("document.querySelector('#act-auto').textContent")).includes('待机独唱'));
    await key('keyDown', 'KeyD', 'd', 68);
    await key('keyUp', 'KeyD', 'd', 68);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 430, button: 'none', buttons: 0 });
    assert.equal(await count(), beforeSong, 'song should ignore keyboard and mouse until it finishes');
    await delay(1150);
    await key('keyDown', 'KeyD', 'd', 68);
    await key('keyUp', 'KeyD', 'd', 68);
    assert.equal(await count(), beforeSong + 1, 'input should resume after song duration');
    await uploadWav(6);
    await delay(300);
    assert.ok((await evalJs("document.querySelector('#audio-message').textContent")).includes('5 秒'), 'songs longer than five seconds should be rejected');
    assert.ok((await evalJs("document.querySelector('[data-audio-info=song]').textContent")).includes('1.0 秒'), 'invalid upload must keep the previous clip');
    await send('Page.reload');
    await delay(700);
    let restored = false;
    for (let i = 0; i < 60; i++) {
      if ((await evalJs("document.querySelector('[data-audio-info=song]')?.textContent ?? ''")).includes('1.0 秒')) { restored = true; break; }
      await delay(100);
    }
    assert.ok(restored, 'uploaded song should persist after reload');
    await uploadWav(1, 'keyboard');
    let keyboardReady = false;
    for (let i = 0; i < 40; i++) {
      if (await evalJs("document.querySelector('[data-audio-enable=keyboard]').checked")) { keyboardReady = true; break; }
      await delay(100);
    }
    assert.ok(keyboardReady, `first sound upload should enable its channel: ${await evalJs("document.querySelector('#audio-message').textContent")}`);
    await evalJs("window.__played = 0; HTMLMediaElement.prototype.play = function () { window.__played++; return Promise.resolve(); }");
    await key('keyDown', 'KeyK', 'k', 75); await key('keyUp', 'KeyK', 'k', 75);
    assert.equal(await evalJs('window.__played'), 1, 'enabled keyboard sound should play');
    await evalJs("document.querySelector('[data-audio-enable=keyboard]').click()");
    await key('keyDown', 'KeyL', 'l', 76); await key('keyUp', 'KeyL', 'l', 76);
    assert.equal(await evalJs('window.__played'), 1, 'disabled keyboard sound should stay silent');
    await uploadWav(1, 'caw');
    for (let i = 0; i < 40; i++) {
      if (await evalJs("document.querySelector('[data-audio-enable=caw]').checked")) break;
      await delay(100);
    }
    await evalJs("document.querySelector('#act-caw').click()");
    assert.equal(await evalJs('window.__played'), 2, 'configured caw sound should play');
    await uploadWav(1, 'mouse');
    for (let i = 0; i < 40; i++) {
      if (await evalJs("document.querySelector('[data-audio-enable=mouse]').checked")) break;
      await delay(100);
    }
    await evalJs("window.dispatchEvent(new MouseEvent('mousedown', { button: 0 })); window.dispatchEvent(new MouseEvent('mouseup', { button: 0 }))");
    assert.equal(await evalJs('window.__played'), 3, 'configured mouse click sound should play');
    await evalJs("document.querySelector('[data-audio-enable=mouse]').click()");
    await evalJs("window.dispatchEvent(new MouseEvent('mousedown', { button: 0 })); window.dispatchEvent(new MouseEvent('mouseup', { button: 0 }))");
    assert.equal(await evalJs('window.__played'), 3, 'disabled mouse sound should stay silent');
    console.log('PASS song upload and timing, sound switches, five-second limit, persistence');
  }
  if (process.env.REVIEW_WORK_FLOW) {
    const status = () => evalJs("document.querySelector('#act-auto').textContent");
    await key('keyDown', 'KeyD', 'd', 68);
    await key('keyUp', 'KeyD', 'd', 68);
    assert.ok((await status()).includes('认真工作'), 'ordinary typing should enter focused work');
    for (const letter of 'EFGHIJKLMNOPQRS') {
      const vk = letter.charCodeAt(0);
      await key('keyDown', `Key${letter}`, letter.toLowerCase(), vk);
      await key('keyUp', `Key${letter}`, letter.toLowerCase(), vk);
    }
    assert.ok((await status()).includes('生气'), 'very fast typing should cause anger');
    console.log('PASS focused work and fast typing anger');
  }
  if (process.env.REVIEW_SLEEP_FLOW) {
    const status = () => evalJs("document.querySelector('#act-auto').textContent");
    const capture = async name => {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(tmpdir(), `mephisto-${name}.png`), Buffer.from(shot.data, 'base64'));
    };
    let slept = false;
    for (let i = 0; i < 220; i++) {
      if ((await status()).includes('深度睡眠')) { slept = true; break; }
      await delay(150);
    }
    assert.ok(slept, 'idle pet should reach sleep');
    await capture('sleep-entry');
    await delay(1000);
    await capture('sleep-settled');
    const beforeWaking = await count();
    await key('keyDown', 'KeyC', 'c', 67);
    await key('keyUp', 'KeyC', 'c', 67);
    assert.ok((await status()).includes('困倦醒来'), 'first key should start waking');
    await key('keyDown', 'KeyX', 'x', 88);
    await key('keyUp', 'KeyX', 'x', 88);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 430, button: 'none', buttons: 0 });
    assert.ok((await status()).includes('困倦醒来'), 'mouse movement should not interrupt waking');
    assert.equal(await count(), beforeWaking, 'keys during waking should not mirror or update typing feedback');
    assert.equal(await evalJs("document.querySelectorAll('#key-bubble-layer .key-pop-bubble').length"), 0, 'waking should hide key feedback');
    await delay(500);
    await capture('waking');
    await delay(850);
    assert.ok((await status()).includes('生气'), 'waking should lead to anger');
    await key('keyDown', 'KeyY', 'y', 89);
    await key('keyUp', 'KeyY', 'y', 89);
    assert.equal(await count(), beforeWaking + 1, 'typing feedback should resume when angry');
    await capture('angry-after-waking');
    console.log('PASS sleep, waking, anger sequence');
  }
  if (process.env.REVIEW_SHAKE_FLOW) {
    const status = () => evalJs("document.querySelector('#act-auto').textContent");
    const mouse = (type, x, y, buttons) => send('Input.dispatchMouseEvent', {
      type, x, y, button: 'left', buttons, clickCount: 1,
    });
    await mouse('mousePressed', 390, 190, 1);
    await delay(300);
    assert.ok((await status()).includes('双手捧起'), 'holding the pet should grab it');
    const points = [[470, 170], [310, 240], [470, 170], [310, 240], [470, 170], [310, 240], [470, 170], [310, 240]];
    for (const [x, y] of points) {
      await mouse('mouseMoved', x, y, 1);
      await delay(35);
    }
    assert.ok((await status()).includes('摇晕眩晕'), 'vigorous shaking should cause dizziness while held');
    await mouse('mouseReleased', 310, 240, 0);
    assert.ok((await status()).includes('摇晕眩晕'), 'dizziness should persist after release');
    await delay(3600);
    assert.ok((await status()).includes('摇晕眩晕'), 'pet should remain dizzy on the ground');
    await delay(600);
    assert.ok((await status()).includes('生气'), 'dizziness should end in anger');
    console.log('PASS held shake, released dizziness, anger sequence');
  }
} finally {
  socket?.close();
  chrome.kill();
  await delay(300);
  if (profile.startsWith(tmpdir())) await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
