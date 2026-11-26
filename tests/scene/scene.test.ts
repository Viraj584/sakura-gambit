import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Color, PiecePose, PieceType } from '../../src/contracts';
import { createCameraRig } from '../../src/scene/camera';
import { poseToExpression, type FaceAtlas } from '../../src/scene/faces';
import {
  PALETTES,
  coordsToSquare,
  createToonGradientMap,
  defaultFacingYaw,
  isLightSquare,
  parseSquare,
  squareToWorldVec,
} from '../../src/scene/palette';
import { createPieceFactory } from '../../src/scene/pieces';

function mockFaceAtlas(): FaceAtlas {
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  return {
    getFace: () => tex as unknown as THREE.CanvasTexture,
    dispose: () => tex.dispose(),
  };
}

describe('Scene square & palette math', () => {
  it('maps chess square colors accurately (a1 dark, h1 light, a8 light, h8 dark)', () => {
    expect(isLightSquare(0, 0)).toBe(false); // a1
    expect(isLightSquare(7, 0)).toBe(true);  // h1
    expect(isLightSquare(0, 7)).toBe(true);  // a8
    expect(isLightSquare(7, 7)).toBe(false); // h8
  });

  it('round-trips all 64 squares and produces centered world coordinates on y=0', () => {
    for (let rank = 0; rank < 8; rank++) {
      for (let file = 0; file < 8; file++) {
        const sq = coordsToSquare(file, rank);
        const parsed = parseSquare(sq);
        expect(parsed).toEqual({ file, rank });
        const v = squareToWorldVec(sq);
        expect(v.y).toBe(0);
        expect(v.x).toBeCloseTo(file - 3.5);
        expect(v.z).toBeCloseTo(3.5 - rank);
      }
    }
    // White back rank is +Z, Black back rank is -Z
    expect(squareToWorldVec('e1').z).toBeGreaterThan(0);
    expect(squareToWorldVec('e8').z).toBeLessThan(0);
    // File a is -X, file h is +X
    expect(squareToWorldVec('a1').x).toBeLessThan(0);
    expect(squareToWorldVec('h1').x).toBeGreaterThan(0);
  });

  it('defines distinct Dawn/Dusk palettes, facing yaws, and toon gradient texture', () => {
    expect(PALETTES.w.primary).not.toBe(PALETTES.b.primary);
    expect(defaultFacingYaw('w')).toBeCloseTo(Math.PI);
    expect(defaultFacingYaw('b')).toBe(0);

    const grad = createToonGradientMap();
    expect(grad.minFilter).toBe(THREE.NearestFilter);
    expect(grad.magFilter).toBe(THREE.NearestFilter);
    expect(grad.image.width).toBeGreaterThanOrEqual(3);
    grad.dispose();
  });

  it('maps every PiecePose to a valid anime face expression', () => {
    const poses: PiecePose[] = ['idle', 'selected', 'attack', 'hit', 'faint', 'victory', 'worried'];
    const exprs = poses.map((p) => poseToExpression(p));
    expect(exprs).toEqual(['happy', 'determined', 'determined', 'hurt', 'ko', 'joyful', 'worried']);
  });
});

describe('Procedural chibi anime PieceRigs', () => {
  it('builds all 6 piece types x 2 palettes with distinct height hierarchy', () => {
    const grad = createToonGradientMap();
    const atlas = mockFaceAtlas();
    const factory = createPieceFactory(grad, atlas);

    const types: PieceType[] = ['p', 'n', 'b', 'r', 'q', 'k'];
    const colors: Color[] = ['w', 'b'];
    const heights: Partial<Record<PieceType, number>> = {};

    for (const color of colors) {
      for (const type of types) {
        const rig = factory.create({ type, color }, 'e4', true);
        expect(rig.type).toBe(type);
        expect(rig.color).toBe(color);
        expect(rig.square).toBe('e4');
        expect(rig.root.children.length).toBeGreaterThan(0);

        rig.root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(rig.root);
        const h = box.max.y - box.min.y;
        expect(h).toBeGreaterThan(0.8);
        if (color === 'w') heights[type] = h;

        // Exercise faceTowards, setAura, setDissolve safely
        rig.faceTowards(new THREE.Vector3(3, 0, 0));
        expect(rig.root.rotation.y).toBeCloseTo(Math.PI / 2, 2);
        rig.setAura('#ff8ec2', 1.2);
        rig.setAura(null);
        rig.setDissolve(0.5);
        rig.setDissolve(0);
        rig.dispose();
      }
    }

    // Samurai King should be taller than Ninja Pawn
    expect(heights.k!).toBeGreaterThan(heights.p!);
    expect(heights.q!).toBeGreaterThan(heights.p!);

    factory.dispose();
    atlas.dispose();
    grad.dispose();
  });

  it('enforces looping vs one-shot PiecePose promise semantics', async () => {
    const grad = createToonGradientMap();
    const atlas = mockFaceAtlas();
    const factory = createPieceFactory(grad, atlas);
    const rig = factory.create({ type: 'k', color: 'w' }, 'e1', false);

    // Looping poses resolve immediately
    await expect(rig.setPose('idle')).resolves.toBeUndefined();
    await expect(rig.setPose('selected')).resolves.toBeUndefined();
    await expect(rig.setPose('worried')).resolves.toBeUndefined();

    // One-shot poses resolve once stepped past their duration
    for (const oneShot of ['attack', 'hit', 'faint', 'victory'] as PiecePose[]) {
      let resolved = false;
      const p = rig.setPose(oneShot).then(() => {
        resolved = true;
      });
      await Promise.resolve();
      expect(resolved).toBe(false);

      for (let i = 0; i < 60; i++) {
        rig.update(0.02, i * 0.02, false);
      }
      await p;
      expect(resolved).toBe(true);
    }

    // Replacing an in-progress one-shot pose resolves the previous promise immediately
    let interrupted = false;
    const prev = rig.setPose('attack').then(() => {
      interrupted = true;
    });
    await rig.setPose('idle');
    await prev;
    expect(interrupted).toBe(true);

    rig.dispose();
    factory.dispose();
    atlas.dispose();
    grad.dispose();
  });
});

describe('CameraRig helpers', () => {
  it('supports perspective flip, focus, reset, shake, and reducedMotion', async () => {
    const cam = createCameraRig(false);
    cam.setAspect(1280, 720);
    expect(cam.camera.position.z).toBeGreaterThan(0); // White view starts at +Z

    // Animated perspective flip to Black resolves after ticking
    let flipped = false;
    const p = cam.setPerspective('b', true).then(() => {
      flipped = true;
    });
    for (let i = 0; i < 60; i++) cam.update(0.02, i * 0.02);
    await p;
    expect(flipped).toBe(true);
    expect(cam.camera.position.z).toBeLessThan(0); // Black view is at -Z

    // Focus & reset with reducedMotion resolve immediately
    cam.setReducedMotion(true);
    await cam.focus(new THREE.Vector3(1, 0, -2), { distance: 6, duration: 0.5 });
    await cam.reset({ duration: 0.5 });
    cam.shake(0.2, 0.4);
    cam.update(0.016, 1.0);
    cam.dispose();
  });
});
