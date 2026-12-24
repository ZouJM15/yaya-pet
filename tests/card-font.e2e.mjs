import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { launchBrowser } from './chrome.mjs';

const origin = 'http://127.0.0.1:14209';
const server = await createServer({
  cacheDir: 'node_modules/.vite-card-font',
  server: { host: '127.0.0.1', port: 14209, strictPort: true },
});
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let browser;
try {
  await server.listen();
  browser = await launchBrowser({ prefix: 'card-font', url: origin + '/card.html' });
  for (const [width, height] of [[1280, 720], [800, 540], [360, 350]]) {
    const exportSheet = process.env.EXPORT_LETTERS && width === 1280;
    await browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: exportSheet ? 4 : 1, mobile: false });
    for (const id of ['midnight', 'emerald', 'ivory']) {
      const url = origin + '/card.html?card=' + id;
      await browser.send('Page.navigate', { url });
      for (let i = 0; i < 100; ++i) {
        if (await browser.evalJs(`location.href === '${url}' && !!document.querySelector('.holiday-flip')`)) break;
        await wait(100);
      }
      await browser.evalJs("document.head.appendChild(document.createElement('style')).textContent='* {animation:none!important;transition:none!important}';document.querySelector('.holiday-flip').click()");
      await wait(300);
      assert.equal(await browser.evalJs("!!document.querySelector('.holiday-book.is-open')"), true);
      const result = await browser.evalJs(`(async () => {
        const sheet = document.querySelector('.holiday-letter-sheet');
        const ink = sheet.querySelector('.holiday-handwriting');
        const sign = sheet.querySelector('.holiday-signature-img');
        await Promise.all([ink.decode(), sign.decode()]);
        sheet.scrollTop = sheet.scrollHeight;
        const text = ink.getBoundingClientRect();
        const signature = sign.getBoundingClientRect();
        return {
          letter: ink.src.endsWith('/letter-${id}.png') && ink.alt.length > 80,
          signed: sign.src.endsWith('/sylus-signature.png') && signature.left > text.left + text.width * .65,
          aligned: signature.top > text.top + text.height * .86 && signature.right <= text.right,
          paper: [ink, sign].every(img => getComputedStyle(img).mixBlendMode === 'multiply'),
          fits: sheet.scrollWidth <= sheet.clientWidth && signature.bottom <= sheet.getBoundingClientRect().bottom &&
            (innerHeight < 400 || sheet.scrollHeight <= sheet.clientHeight),
        };
      })()`);
      assert.deepEqual(result, { letter:true, signed:true, aligned:true, paper:true, fits:true }, id + ' ' + width);
      console.log(id, width, height, 'signed');
      if (exportSheet) {
        const clip = await browser.evalJs(`(() => {
          const {x,y,width,height} = document.querySelector('.holiday-letter-sheet').getBoundingClientRect();
          return {x,y,width,height,scale:1};
        })()`);
        const { data } = await browser.send('Page.captureScreenshot', { format: 'png', clip });
        await mkdir('output/letters', { recursive: true });
        await writeFile('output/letters/' + id + '.png', Buffer.from(data, 'base64'));
      }
    }
  }
} finally {
  browser?.close();
  await server.close();
}
