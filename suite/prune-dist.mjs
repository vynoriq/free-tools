// The ONNX Runtime engine is loaded from jsDelivr at run time (see src/kit/ai.ts), so do not ship the copy Vite emits.
import { readdirSync, rmSync } from 'node:fs';
for (const f of readdirSync('dist/assets')) if (/^ort-wasm.*\.(wasm|mjs)$/.test(f)) { rmSync(`dist/assets/${f}`); console.log('removed', f); }
