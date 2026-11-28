import { defineConfig } from 'vite';

// base './' so the built files work from any folder, e.g. vynoriq.com/tools/channel-check/
export default defineConfig({
  base: './',
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 1600 },
  test: { globals: true, environment: 'node' },
});
