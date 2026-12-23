import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
const root = resolve('src-tauri', config.build.frontendDist);
assert.equal(root, resolve('dist-desktop'), 'Tauri must use the desktop-only build');
const files = readdirSync(root, { recursive: true }).map(name => name.replaceAll('\\', '/'));
for (const file of files) {
  assert.doesNotMatch(file, /(^|\/)downloads(\/|$)|\.(exe|dmg|pkg|msi|zip|gz|sig|ttf|p12|key)$/i);
}
for (const name of ['pet.html', 'menu.html', 'card.html', 'audio/mephisto-dark-song.mp3', 'audio/mephisto-dark-caw.wav']) {
  assert.ok(files.includes(name), 'Missing desktop asset: ' + name);
}
const fonts = files.filter(name => /butter-shisan-card-.*\.woff2$/.test(name));
assert.equal(fonts.length, 1);
assert.deepEqual(readFileSync(resolve(root, fonts[0])), readFileSync('src/assets/cards/butter-shisan-card.woff2'));
console.log('Desktop assets verified: no installers, download feeds or full card font.');
