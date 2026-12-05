// Shared launcher for the CDP-driven regression scripts.
// Looks for a Chrome/Edge binary instead of hard-coding one machine's install path.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CANDIDATES = [
  process.env.CHROME_PATH,
  process.env.PUPPETEER_EXECUTABLE_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

export function findBrowser() {
  for (const candidate of CANDIDATES) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  throw new Error(
    'No Chrome/Edge found. Set CHROME_PATH to a Chromium-based browser executable.'
  );
}

const delay = ms => new Promise(r => setTimeout(r, ms));

/**
 * Start a headless Chromium against the dev server and return a small CDP client.
 * `size` is the window size; pass width/height matching the layout you test.
 */
export async function launchBrowser({ size = '1160,448', url = 'http://127.0.0.1:1420/', prefix = 'mephisto' } = {}) {
  const profile = await mkdtemp(join(tmpdir(), `${prefix}-`));
  const chrome = spawn(findBrowser(), [
    '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    `--window-size=${size}`,
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, url,
  ], { stdio: 'ignore', windowsHide: true });

  let port;
  for (let i = 0; i < 100; i++) {
    try { port = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break; }
    catch { await delay(100); }
  }
  if (!port) {
    chrome.kill();
    throw new Error('Chrome debug port never appeared');
  }

  const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const page = pages.find(p => p.type === 'page' && p.url.includes('1420'));
  if (!page) {
    chrome.kill();
    throw new Error('No preview tab found — is `npm run dev` running on 127.0.0.1:1420?');
  }

  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { socket.onopen = res; socket.onerror = rej; });

  let id = 0;
  const pending = new Map();
  const events = [];
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id && pending.has(m.id)) {
      const [res, rej] = pending.get(m.id); pending.delete(m.id);
      m.error ? rej(new Error(m.error.message)) : res(m.result);
    } else if (m.method) {
      events.push(m);
    }
  };

  const send = (method, params = {}) => new Promise((res, rej) => {
    const n = ++id; pending.set(n, [res, rej]); socket.send(JSON.stringify({ id: n, method, params }));
  });

  const evalJs = async (expression) =>
    (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }))
      .result.value;

  const close = () => {
    try { socket.close(); } catch {}
    chrome.kill();
  };

  return { send, evalJs, close, events };
}
