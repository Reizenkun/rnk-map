import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  plugins: [react()],
  // A page in the game has no server at its root, so the addresses must be relative.
  base: './',
  // The browser of FiveM is Chromium 103.
  build: { target: 'chrome103' },
  // Only for `npm run dev`: http://localhost:5173/rnk-map/ is then the resource that `npm run build` made in the main folder.
  publicDir: command === 'serve' ? '../../release' : false,
}));
