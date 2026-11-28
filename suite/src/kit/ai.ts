/* Load an AI model in the browser only when the user asks for it. Models come from Hugging Face once and are then cached by the browser. */
import { h } from './kit';

declare const __ORT_VERSION__: string;
const ORT_VERSION = __ORT_VERSION__;

export interface Loader { bar: HTMLElement; set(msg: string, pct?: number): void; done(): void }

export function progressBar(): Loader {
  const fill = h('span', { class: 'k-prog-fill' });
  const text = h('small', {}, '');
  const bar = h('div', { class: 'k-prog', hidden: true }, h('div', { class: 'k-prog-track' }, fill), text);
  return {
    bar,
    set(msg, pct) { bar.hidden = false; text.textContent = msg; if (pct !== undefined) fill.style.width = `${Math.max(2, Math.min(100, pct))}%`; },
    done() { bar.hidden = true; fill.style.width = '0'; },
  };
}

export const hasWebGPU = () => typeof navigator !== 'undefined' && 'gpu' in navigator;

type Progress = { status?: string; file?: string; progress?: number; loaded?: number; total?: number };

/** A transformers.js pipeline, created once per task+model and reused. */
const cache = new Map<string, Promise<unknown>>();
export async function pipe<T = unknown>(task: string, model: string, ui: Loader, opts: Record<string, unknown> = {}): Promise<T> {
  const key = `${task}|${model}|${JSON.stringify(opts)}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const tf = await import('@huggingface/transformers');
      tf.env.allowLocalModels = false;
      // The ~26 MB ONNX Runtime engine comes from jsDelivr (cached by the browser) instead of our server. Keep in step with node_modules/onnxruntime-web.
      const wasm = (tf.env.backends.onnx as { wasm?: { wasmPaths?: string } }).wasm;
      if (wasm) wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
      const seen = new Map<string, { loaded: number; total: number }>();
      // The processor (WASM) runs everywhere. WebGPU is only used when a tool asks for it, because some cards fail mid-run.
      const device = opts.device ?? 'wasm';
      const create = (dev: unknown) => tf.pipeline(task as never, model, {
        ...opts, device: dev as never,
        progress_callback: (e: Progress) => {
          if (e.status === 'progress' && e.file) {
            seen.set(e.file, { loaded: e.loaded ?? 0, total: e.total ?? 0 });
            const all = [...seen.values()];
            const tot = all.reduce((s, x) => s + x.total, 0), got = all.reduce((s, x) => s + x.loaded, 0);
            ui.set(`Downloading the AI model (first time only): ${(got / 1048576).toFixed(0)} of ${(tot / 1048576).toFixed(0)} MB`, tot ? (got / tot) * 100 : undefined);
          } else if (e.status === 'ready') ui.set('Model ready', 100);
        },
      } as never);
      type Fn = (...a: unknown[]) => Promise<unknown>;
      let fn: Fn;
      try { fn = (await create(device)) as Fn; } catch (err) {
        if (device !== 'webgpu') throw err;
        ui.set('This graphics card could not load it; using the processor instead…');
        return create('wasm');
      }
      if (device !== 'webgpu') return fn;
      // Some graphics cards load the model but fail while running it (shader limits). Then switch to the processor once, for good.
      let cpu: Fn | null = null;
      return async (...a: unknown[]) => {
        if (cpu) return cpu(...a);
        try { return await fn(...a); } catch (err) {
          console.warn('WebGPU run failed, retrying on the processor', err);
          ui.set('Your graphics card could not run this model, so the processor is used (slower)…');
          cpu = (await create('wasm')) as Fn;
          return cpu(...a);
        }
      };
    })();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p as Promise<T>;
}
