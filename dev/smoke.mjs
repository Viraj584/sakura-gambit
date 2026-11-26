// Usage: node dev/smoke.mjs  → screenshots in dev/shots/, prints errors + fps.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';

const out = new URL('./shots/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 5199, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
const logs = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto('http://localhost:5199/dev/harness.html');
await page.waitForFunction(() => window.ready, null, { timeout: 30000 });

const shot = (name) => page.screenshot({ path: `${out}${name}.png` });
const wait = (ms) => page.waitForTimeout(ms);
async function scenario(name, fen, moves, frames) {
  await page.evaluate(async (f) => { window.h.skip(); await window.h.start(f); }, fen);
  for (let i = 0; i < moves.length; i++) {
    const [from, to, promo] = moves[i];
    const kinds = await page.evaluate(([a, b, c]) => window.h.play(a, b, c), [from, to, promo]);
    if (!kinds) { logs.push(`[smoke] ${name}: illegal ${from}${to}`); return; }
    if (i < moves.length - 1) { await page.evaluate(() => window.h.done()); continue; }
    console.log(`${name}: ${kinds.join(',')}`);
    let t = 0;
    for (const ms of frames) { await wait(ms - t); t = ms; await shot(`${name}-${ms}`); }
    await page.evaluate(() => window.h.done());
    await shot(`${name}-end`);
  }
}

// Game start
await page.evaluate(() => { window.h.pending = window.h.start(); });
await wait(1400); await shot('start-1400');
await page.evaluate(() => window.h.pending); await shot('start-end');
// FPS sample at rest
const fps = await page.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(n / 2); }; requestAnimationFrame(f); }));
console.log('idle fps (software GL):', fps);

const START = undefined;
await scenario('move', START, [['g1', 'f3']], [250]);
await scenario('capture', START, [['e2', 'e4'], ['d7', 'd5'], ['e4', 'd5']], [350, 700]);
await scenario('queencap', '4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1', [['d1', 'd5']], [350, 700]);
await scenario('check', '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', [['a1', 'a8']], [500, 1200]);
await scenario('castle', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', [['e1', 'g1']], [300, 900]);
await scenario('enpassant', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', [['e5', 'd6']], [400, 900]);
await scenario('promotion', '4k3/P7/8/8/8/8/8/4K3 w - - 0 1', [['a7', 'a8', 'q']], [700, 1800]);
await scenario('mate', START, [['e2', 'e4'], ['e7', 'e5'], ['f1', 'c4'], ['b8', 'c6'], ['d1', 'h5'], ['g8', 'f6'], ['h5', 'f7']], [600, 1500, 2600]);
await scenario('stalemate', '7k/8/6Q1/8/8/8/8/K7 w - - 0 1', [['g6', 'f7']], [900]);

const errs = await page.evaluate(() => window.h.errors);
console.log('page errors:', errs.length ? errs : 'none');
console.log(logs.length ? logs.slice(0, 30).join('\n') : 'console: clean');
await browser.close();
await server.close();
