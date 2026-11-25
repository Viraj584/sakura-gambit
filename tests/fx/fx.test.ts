import { describe, expect, it } from 'vitest';
import { FxClock, ease } from '../../src/fx/clock';
import { drawLabel, squareDistance, toSquare } from '../../src/fx/director';

describe('FxClock', () => {
  it('tweens to completion over scaled time', async () => {
    const c = new FxClock();
    let v = 0;
    const done = c.tween(0.5, (p) => (v = p), ease.linear);
    c.update(0);
    for (let t = 50; t <= 250; t += 50) c.update(t);
    expect(v).toBeCloseTo(0.5, 2);
    for (let t = 300; t <= 500; t += 50) c.update(t);
    await done;
    expect(v).toBe(1);
    expect(c.active).toBe(0);
  });

  it('slow-mo stretches tweens', () => {
    const c = new FxClock();
    c.timeScale = 0.5;
    let v = 0;
    void c.tween(1, (p) => (v = p), ease.linear);
    c.update(0);
    c.update(100);
    expect(v).toBeCloseTo(0.05, 3);
  });

  it('skip completes in-flight work and short-circuits new work', async () => {
    const c = new FxClock();
    let v = 0;
    const p = c.tween(10, (x) => (v = x));
    const never = new Promise<void>(() => {});
    const guarded = c.guard(never);
    c.skip();
    await p;
    await guarded;
    expect(v).toBe(1);
    let w = 0;
    await c.tween(5, (x) => (w = x));
    expect(w).toBe(1);
    c.resetSkip();
    expect(c.isSkipping).toBe(false);
  });
});

describe('helpers', () => {
  it('maps board indices to squares like chess.js board()', () => {
    expect(toSquare(0, 0)).toBe('a8');
    expect(toSquare(7, 7)).toBe('h1');
    expect(toSquare(6, 4)).toBe('e2');
  });
  it('computes king-distance between squares', () => {
    expect(squareDistance('e2', 'e4')).toBe(2);
    expect(squareDistance('b1', 'c3')).toBe(2);
    expect(squareDistance('a1', 'h8')).toBe(7);
  });
  it('labels every draw reason', () => {
    for (const r of ['insufficient', 'threefold', 'fifty-move', 'agreement', 'stalemate'] as const) {
      expect(drawLabel(r).length).toBeGreaterThan(3);
    }
  });
});
