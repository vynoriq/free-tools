import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

const ORT = JSON.parse(readFileSync(resolve(import.meta.dirname, 'node_modules/onnxruntime-web/package.json'), 'utf8')).version as string;

/**
 * One Vite project, many tools. Each tool is its own page at /tools/<slug>/
 * and the build output (dist/) mirrors /tools/ on the server:
 *   dist/<slug>/index.html, dist/assets/*, dist/fonts/*, dist/<slug>/logo.svg
 */
export const SLUGS = [
  'pdf-studio', 'image-squeeze', 'passport-photo', 'transmittal-maker', 'notice-tracker',
  'title-block-reader', 'link-page', 'thumbnail-check', 'urdu-writer', 'roman-to-urdu',
  'background-remover', 'image-upscaler', 'caption-maker', 'video-squeeze', 'office-to-pdf', 'urdu-ocr', 'xer-viewer', 'github-profile',
  // one-job PDF tools (src/tools/pdf-kit, added by pdf_suite.py)
  'merge-pdf', 'split-pdf', 'compress-pdf', 'rotate-pdf', 'delete-pdf-pages', 'extract-pdf-pages', 'add-page-numbers', 'watermark-pdf',
  'jpg-to-pdf', 'pdf-to-jpg', 'pdf-to-png', 'pdf-to-text', 'sign-pdf', 'grayscale-pdf', 'crop-pdf',
  'repair-pdf', 'organize-pdf', 'resize-pdf', 'n-up-pdf', 'reverse-pdf', 'add-blank-page', 'pdf-metadata',
  'hours-calculator',
  'concrete-calculator',
] as const;

export default defineConfig({
  base: './',
  define: { __ORT_VERSION__: JSON.stringify(ORT) },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
    rollupOptions: { input: Object.fromEntries(SLUGS.map((s) => [s, resolve(import.meta.dirname, `${s}/index.html`)])) },
  },
  test: { globals: true, environment: 'node' },
});
