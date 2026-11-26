import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { duelRounds, meetPoint, VALUE } from '../../src/fx/duel';

describe('duel rules', () => {
  it('gives the underdog a longer fight and the archer none', () => {
    expect(duelRounds('p', 'q', false)).toBe(2); // pawn slays queen: epic
    expect(duelRounds('q', 'p', false)).toBe(1); // queen swats pawn: quick
    expect(duelRounds('r', 'q', false)).toBe(0); // yagura archer fights at range
    expect(duelRounds('n', 'b', false)).toBe(2); // equal value: full duel
    expect(duelRounds('p', 'q', true)).toBe(0); // reduced motion: straight to finisher
  });
  it('ranks material sensibly', () => {
    expect(VALUE.k).toBeGreaterThan(VALUE.q);
    expect(VALUE.q).toBeGreaterThan(VALUE.r);
  });
  it('stops the attacker just short of the defender', () => {
    const a = new THREE.Vector3(0, 0, 0);
    const d = new THREE.Vector3(3, 0, 4);
    const m = meetPoint(a, d, 0.5);
    expect(m.distanceTo(d)).toBeCloseTo(0.5, 5);
    expect(m.y).toBe(0);
    // never overshoots when adjacent
    const close = meetPoint(a, new THREE.Vector3(0.3, 0, 0), 0.5);
    expect(close.x).toBeCloseTo(0, 5);
  });
});
