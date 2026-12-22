import { defineConfig } from 'vite';

// base './' supaya boleh dihoskan di GitHub Pages (subfolder /DuniaBebas/)
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  test: { include: ['tests/**/*.test.ts'] },
} as any);
