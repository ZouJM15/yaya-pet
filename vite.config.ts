import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  clearScreen: false,
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        pet: path.resolve(__dirname, 'pet.html'),
        menu: path.resolve(__dirname, 'menu.html'),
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
});
