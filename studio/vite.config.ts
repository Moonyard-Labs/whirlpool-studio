import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';
export default defineConfig({
  root: 'studio',
  plugins: [solid()],
  build: { outDir: '../node_modules/.whirlpool' },
});
