import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: { port: 5173, open: false },
  // Phaser alone is ~1.4 MB minified, so the default 500 kB warning is noise.
  build: { target: 'es2022', chunkSizeWarningLimit: 1600 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
