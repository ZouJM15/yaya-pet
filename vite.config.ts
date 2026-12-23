import path from 'node:path';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  clearScreen: false,
  // The website hosts installers. Only ship runtime assets inside Tauri.
  plugins: mode === 'desktop' ? [{
    name: 'desktop-public-assets',
    generateBundle() {
      for (const fileName of ['favicon.svg', 'audio/mephisto-dark-song.mp3', 'audio/mephisto-dark-caw.wav']) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(path.resolve(__dirname, 'public', fileName)) });
      }
    },
  }] : [],
  build: {
    outDir: mode === 'desktop' ? 'dist-desktop' : 'dist',
    copyPublicDir: mode !== 'desktop',
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        pet: path.resolve(__dirname, 'pet.html'),
        menu: path.resolve(__dirname, 'menu.html'),
        card: path.resolve(__dirname, 'card.html'),
      },
    },
  },
  server: {
    // Listen on all interfaces so a phone on the same Wi-Fi can open the page
    // for real-device testing. Tauri still reaches it via 127.0.0.1:1420.
    host: true,
    port: 1420,
    strictPort: true,
  },
}));
