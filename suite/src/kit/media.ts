/* Recording a canvas (plus the original sound) into a new video file with the browser's own encoder. */

/** Best format this browser can record: MP4 where possible (Chrome 126+, Safari), else WebM. */
export function recordFormat(): { mime: string; ext: 'mp4' | 'webm' } {
  const MR = typeof MediaRecorder !== 'undefined' ? MediaRecorder : null;
  const tries: [string, 'mp4' | 'webm'][] = [
    ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'mp4'], ['video/mp4;codecs=avc1,mp4a', 'mp4'], ['video/mp4', 'mp4'],
    ['video/webm;codecs=vp9,opus', 'webm'], ['video/webm;codecs=vp8,opus', 'webm'], ['video/webm', 'webm'],
  ];
  for (const [m, e] of tries) if (MR?.isTypeSupported(m)) return { mime: m, ext: e };
  return { mime: 'video/webm', ext: 'webm' };
}

/** Bits per second for the video so the file lands near targetMB (leaves room for 96 kb/s sound and the container). */
export function bitrateFor(targetMB: number, seconds: number, audioKbps = 96): number {
  if (!(seconds > 0)) return 1_500_000;
  const total = (targetMB * 8 * 1024 * 1024 * 0.92) / seconds;
  return Math.max(150_000, Math.round(total - audioKbps * 1000));
}

/** Size that fits inside maxH (the short side for portrait videos), even numbers for the encoder. */
export function scaleTo(w: number, h: number, maxShort: number): { w: number; h: number } {
  const short = Math.min(w, h);
  const k = maxShort > 0 && short > maxShort ? maxShort / short : 1;
  const even = (n: number) => Math.max(2, Math.round((n * k) / 2) * 2);
  return { w: even(w), h: even(h) };
}

export interface RecordOptions {
  video: HTMLVideoElement; width: number; height: number; start: number; end: number; bitrate: number;
  draw: (ctx: CanvasRenderingContext2D, t: number) => void;
  onProgress: (pct: number) => void;
  signal?: { cancelled: boolean };
}

/** Play the video from start to end once while drawing each frame, and record it. Takes as long as the clip. */
export async function recordVideo(o: RecordOptions): Promise<{ blob: Blob; ext: string }> {
  const fmt = recordFormat();
  const canvas = document.createElement('canvas');
  canvas.width = o.width; canvas.height = o.height;
  const ctx = canvas.getContext('2d')!;
  const stream = canvas.captureStream(30);
  const v = o.video as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream };
  try {
    const src = (v.captureStream ?? v.mozCaptureStream)?.call(v);
    src?.getAudioTracks().forEach((t) => stream.addTrack(t));
  } catch { /* video without sound */ }
  const rec = new MediaRecorder(stream, { mimeType: fmt.mime, videoBitsPerSecond: o.bitrate, audioBitsPerSecond: 96_000 });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  v.muted = false; v.volume = 0.0001; // keep the sound track alive without playing it loudly
  v.currentTime = o.start;
  await new Promise((r) => v.addEventListener('seeked', r, { once: true }));
  const stopped = new Promise<void>((r) => { rec.onstop = () => r(); });
  rec.start(1000);
  await v.play();
  await new Promise<void>((resolve) => {
    const tick = () => {
      if (o.signal?.cancelled || v.currentTime >= o.end || v.ended) { resolve(); return; }
      o.draw(ctx, v.currentTime);
      o.onProgress(((v.currentTime - o.start) / Math.max(0.1, o.end - o.start)) * 100);
      const rv = v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };
      if (rv.requestVideoFrameCallback) rv.requestVideoFrameCallback(tick); else requestAnimationFrame(tick);
    };
    tick();
  });
  v.pause();
  rec.stop();
  await stopped;
  stream.getTracks().forEach((t) => t.stop());
  if (o.signal?.cancelled) throw new Error('Stopped.');
  return { blob: new Blob(parts, { type: fmt.mime.split(';')[0] }), ext: fmt.ext };
}

/** Decode the sound of a video or audio file to 16 kHz mono (what speech models want). */
export async function audio16k(file: Blob): Promise<Float32Array> {
  const buf = await file.arrayBuffer();
  const ac = new AudioContext({ sampleRate: 16000 });
  try {
    const ab = await ac.decodeAudioData(buf);
    if (ab.numberOfChannels === 1) return ab.getChannelData(0).slice();
    const a = ab.getChannelData(0), b = ab.getChannelData(1), out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) out[i] = (a[i]! + b[i]!) / 2;
    return out;
  } finally { void ac.close(); }
}
