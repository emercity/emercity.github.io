import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative paths, so the build works from a GitHub Pages project folder.
  base: './',
  build: { rollupOptions: { input: ['index.html', 'sources.html'] }, chunkSizeWarningLimit: 700 },
  // Without this, tests get an empty stylesheet and the color checks prove nothing.
  test: { css: true },
});
