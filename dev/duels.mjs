import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
mkdirSync('dev/shots', { recursive: true });
const server = await createServer({ server: { port: 5194, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 680 } });
const logs = [];
page.on('pageerror', (e) => logs.push('pageerror ' + e.message));
page.on('console', (m) => m.type() === 'error' && logs.push(m.text()));
await page.goto('http://localhost:5194/dev/harness.html');
await page.waitForFunction(() => window.ready, null, { timeout: 30000 });
const only = process.argv[2];
const cases = [
  ['pawn-x-queen', '4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1', [['e4', 'd5']]],
  ['knight-x-bishop', '4k3/8/8/3b4/8/4N3/8/4K3 w - - 0 1', [['e3', 'd5']]],
  ['bishop-x-rook', '4k3/8/8/8/2r5/8/8/4KB2 w - - 0 1', [['f1', 'c4']]],
  ['rook-x-queen', '4k3/8/8/8/8/8/q7/R3K3 w - - 0 1', [['a1', 'a2']]],
  ['queen-x-knight', '4k3/8/8/8/8/8/3n4/3QK3 w - - 0 1', [['d1', 'd2']]],
  ['king-x-pawn', '4k3/8/8/8/8/8/4p3/4K3 w - - 0 1', [['e1', 'e2']]],
  ['enpassant', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', [['e5', 'd6']]],
  ['mate', '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', [['a1', 'a8']]],
  ['discovered', 'k7/2K5/8/8/8/8/B7/R7 w - - 0 1', [['a2', 'b3']]],
  ['central', '8/8/8/R7/4k3/1Q6/4K3/8 w - - 0 1', [['b3', 'e3']]],
].filter(([n]) => !only || only.split(',').includes(n));
for (const [name, fen, moves] of cases) {
  await page.evaluate(async (f) => { window.h.skip(); await window.h.start(f); }, fen);
  const t0 = Date.now();
  const kinds = await page.evaluate(([a, b]) => window.h.play(a, b), moves[0]);
  // mid-fight frames (software GL is ~3fps, so cinematic time runs slow)
  for (const ms of [2500, 7000]) { await page.waitForTimeout(ms - (Date.now() - t0) > 0 ? ms - (Date.now() - t0) : 0); await page.screenshot({ path: `dev/shots/duel-${name}-${ms}.png` }); }
  await page.evaluate(() => window.h.done());
  await page.screenshot({ path: `dev/shots/duel-${name}-end.png` });
  const bad = await page.evaluate(() => window.h.consistent());
  console.log(`${name}: ${kinds?.join(',')} | ${((Date.now() - t0) / 1000).toFixed(1)}s | rigs ${bad.length ? 'MISMATCH ' + bad : 'ok'}`);
}
console.log('errors:', logs.length ? logs.slice(0, 8) : 'none');
await browser.close(); await server.close();
