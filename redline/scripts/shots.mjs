// Screenshots of PlanMark at four screen sizes with headless Chrome (no extra packages: Chrome DevTools Protocol over WebSocket).
//   node scripts/shots.mjs <url> <out_dir>
// Example: node scripts/shots.mjs http://localhost:5187/ ../_shots/planmark-2.0
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const URL_ = process.argv[2] ?? 'http://localhost:5187/';
const OUT = process.argv[3] ?? 'shots';
mkdirSync(OUT, { recursive: true });
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
if (!CHROME) throw new Error('Chrome or Edge not found');
const PORT = 9400 + Math.floor(Math.random() * 400);
const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${join(tmpdir(), `pm-shots-${PORT}`)}`, '--no-first-run', '--hide-scrollbars', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws, id = 0;
const waiters = new Map();
const errors = [];
async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; }
    } catch { /* not up yet */ }
    await sleep(200);
  }
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiters.has(m.id)) { waiters.get(m.id)(m); waiters.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description ?? 'exception');
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  });
}
const send = (method, params = {}) => new Promise((r) => { const i = ++id; waiters.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const js = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); return r.result?.result?.value; };
const click = (text, sel = 'button') => js(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.trim().includes(${JSON.stringify(text)}) || x.getAttribute('aria-label') === ${JSON.stringify(text)}); if (b) { b.click(); return true; } return false; })()`);
async function shot(name) {
  await sleep(500);
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(r.result.data, 'base64'));
  console.log('saved', name);
}

const SIZES = [
  { tag: '1920x1080', w: 1920, h: 1080, mobile: false },
  { tag: '1366x768', w: 1366, h: 768, mobile: false },
  { tag: '768x1024', w: 768, h: 1024, mobile: true },
  { tag: '375x812', w: 375, h: 812, mobile: true },
];

try {
  await connect();
  await send('Runtime.enable'); await send('Page.enable');
  for (const s of SIZES) {
    await send('Emulation.setDeviceMetricsOverride', { width: s.w, height: s.h, deviceScaleFactor: 1, mobile: s.mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: s.mobile, maxTouchPoints: s.mobile ? 5 : 1 });
    await js('localStorage.clear()');
    await send('Page.navigate', { url: URL_ });
    await sleep(1800);
    await shot(`${s.tag}_1-start`);
    await js('scrollTo(0, document.querySelector(".news")?.offsetTop - 20 || 0)');
    await shot(`${s.tag}_2-new-in-2`);
    if (await js('!!document.getElementById("whats-new")')) {
      await js('document.getElementById("whats-new").scrollIntoView()');
      await shot(`${s.tag}_2b-tool-page-whats-new`);
    }
    await js('scrollTo(0, 0)');
    await click('Try it on a sample drawing');
    await sleep(2500);
    // Select a markup so Properties shows the 2.0 sections.
    await js(`document.querySelector('tr[data-id]')?.click()`);
    await sleep(600);
    if (!s.mobile) {
      await click('Tool Chest', '.stab');
      await shot(`${s.tag}_3-workspace-tool-chest`);
      await click('Layers', '.stab'); await shot(`${s.tag}_4-layers`);
      await click('Compare revisions', 'button[data-tip]');
      await click('Try it: sample revision P02', '.mi');
      await sleep(4500);
      await shot(`${s.tag}_5-overlay-compare`);
    } else {
      await js(`document.querySelector('.panel .sheet-top button')?.click()`);
      await sleep(400);
      await shot(`${s.tag}_3-workspace`);
      await click('Panels', '.statusbar button'); await sleep(300); await click('Tool Chest', '.stab'); await sleep(500);
      await shot(`${s.tag}_4-panels-tool-chest`);
      await click('Panels', '.statusbar button'); await sleep(200);
      await click('Markups', '.statusbar button'); await sleep(500);
      await shot(`${s.tag}_5-markups-list`);
      await click('Markups', '.statusbar button'); await sleep(200);
      await click('Compare revisions', 'button[data-tip]');
      await click('Try it: sample revision P02', '.mi');
      await sleep(4500);
      await js(`document.querySelector('.panel .sheet-top button')?.click()`);
      await shot(`${s.tag}_6-overlay-compare`);
    }
  }
  console.log(errors.length ? `PAGE ERRORS:\n${errors.join('\n')}` : 'No page errors.');
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  proc.kill();
}
