import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Color, PiecePose, PieceType } from '../../src/contracts';
import { createArena } from '../../src/scene/arena';
import { createBoard } from '../../src/scene/board';
import { createCameraRig } from '../../src/scene/camera';
import { poseToExpression, type FaceAtlas, type FaceExpression } from '../../src/scene/faces';
import {
  PALETTES,
  coordsToSquare,
  createClanMonTexture,
  createToonGradientMap,
  defaultFacingYaw,
  isLightSquare,
  parseSquare,
  squareToWorldVec,
} from '../../src/scene/palette';
import { createPieceFactory } from '../../src/scene/pieces';

function mockFaceAtlas(): FaceAtlas & { lastExprs: FaceExpression[] } {
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const lastExprs: FaceExpression[] = [];
  return {
    lastExprs,
    getFace: (_color, expr) => {
      lastExprs.push(expr);
      return tex as unknown as THREE.CanvasTexture;
    },
    dispose: () => tex.dispose(),
  };
}

const LOOPING_POSES: PiecePose[] = [
  'idle',
  'selected',
  'worried',
  'guard',
  'charge',
  'cower',
  'menace',
];

const ONE_SHOT_POSES: PiecePose[] = [
  'attack',
  'hit',
  'faint',
  'victory',
  'strike',
  'parry',
  'stagger',
  'death',
  'bow',
];

describe('Scene square & samurai clan palette math', () => {
  it('maps chess square colors accurately (a1 dark, h1 light, a8 light, h8 dark)', () => {
    expect(isLightSquare(0, 0)).toBe(false); // a1
    expect(isLightSquare(7, 0)).toBe(true); // h1
    expect(isLightSquare(0, 7)).toBe(true); // a8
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
    expect(squareToWorldVec('e1').z).toBeGreaterThan(0);
    expect(squareToWorldVec('e8').z).toBeLessThan(0);
    expect(squareToWorldVec('a1').x).toBeLessThan(0);
    expect(squareToWorldVec('h1').x).toBeGreaterThan(0);
  });

  it('defines Crimson Sun and Indigo Moon clan palettes, mon textures, and toon gradient', () => {
    expect(PALETTES.w.name).toBe('Crimson Sun');
    expect(PALETTES.b.name).toBe('Indigo Moon');
    expect(PALETTES.w.primary).not.toBe(PALETTES.b.primary);
    expect(defaultFacingYaw('w')).toBeCloseTo(Math.PI);
    expect(defaultFacingYaw('b')).toBe(0);

    const grad = createToonGradientMap();
    expect(grad.minFilter).toBe(THREE.NearestFilter);
    expect(grad.magFilter).toBe(THREE.NearestFilter);
    expect(grad.image.width).toBeGreaterThanOrEqual(3);
    grad.dispose();

    const flagTex = createClanMonTexture('w', 'flag');
    const noboriTex = createClanMonTexture('b', 'nobori');
    expect(flagTex).toBeInstanceOf(THREE.Texture);
    expect(noboriTex).toBeInstanceOf(THREE.Texture);
    flagTex.dispose();
    noboriTex.dispose();
  });

  it('maps all 16 PiecePoses to valid anime expressions including terrified and fierce', () => {
    expect(poseToExpression('cower')).toBe('terrified');
    expect(poseToExpression('strike')).toBe('fierce');
    expect(poseToExpression('menace')).toBe('fierce');
    expect(poseToExpression('charge')).toBe('fierce');
    expect(poseToExpression('death')).toBe('ko');
    expect(poseToExpression('guard')).toBe('determined');
    expect(poseToExpression('parry')).toBe('determined');
    expect(poseToExpression('stagger')).toBe('hurt');
    expect(poseToExpression('bow')).toBe('happy');

    for (const pose of [...LOOPING_POSES, ...ONE_SHOT_POSES]) {
      expect(typeof poseToExpression(pose)).toBe('string');
    }
  });
});

describe('Procedural Samurai PieceRigs, weaponTip & ADR-6 poses', () => {
  it('builds all 6 samurai piece types x 2 clans with weaponTip and height hierarchy', () => {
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

        // weaponTip must be exposed and live inside rig.root hierarchy
        expect(rig.weaponTip).not.toBeNull();
        let ancestor: THREE.Object3D | null = rig.weaponTip;
        let attachedToRoot = false;
        while (ancestor) {
          if (ancestor === rig.root) {
            attachedToRoot = true;
            break;
          }
          ancestor = ancestor.parent;
        }
        expect(attachedToRoot).toBe(true);

        rig.root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(rig.root);
        const h = box.max.y - box.min.y;
        expect(h).toBeGreaterThan(0.95);
        if (color === 'w') heights[type] = h;

        // Verify strike visibly arcs weaponTip in world space
        const tipBefore = new THREE.Vector3();
        rig.weaponTip!.getWorldPosition(tipBefore);
        void rig.setPose('strike');
        rig.update(0.18, 0.18, false);
        rig.root.updateMatrixWorld(true);
        const tipMid = new THREE.Vector3();
        rig.weaponTip!.getWorldPosition(tipMid);
        expect(tipMid.distanceTo(tipBefore)).toBeGreaterThan(0.12);

        // Exercise faceTowards, setAura, setDissolve safely
        rig.faceTowards(new THREE.Vector3(3, 0, 0));
        expect(rig.root.rotation.y).toBeCloseTo(Math.PI / 2, 2);
        rig.setAura('#ff6e3a', 1.2);
        rig.setAura(null);
        rig.setDissolve(0.5);
        rig.setDissolve(0);
        rig.dispose();
      }
    }

    // Daimyo King and Onna-Musha Queen should stand taller than Ashigaru Pawn
    expect(heights.k!).toBeGreaterThan(heights.p!);
    expect(heights.q!).toBeGreaterThan(heights.p!);

    factory.dispose();
    atlas.dispose();
    grad.dispose();
  });

  it('enforces looping vs one-shot semantics for all 16 poses and preserves rig.root (ADR-6)', async () => {
    const grad = createToonGradientMap();
    const atlas = mockFaceAtlas();
    const factory = createPieceFactory(grad, atlas);
    const rig = factory.create({ type: 'k', color: 'w' }, 'e1', false);

    // Custom root transform simulating FX ownership (ADR-6)
    rig.root.position.set(1.25, 0.3, -0.75);
    rig.root.rotation.set(0.1, 0.8, -0.05);
    rig.root.scale.set(1.1, 1.1, 1.1);
    const origPos = rig.root.position.clone();
    const origRot = rig.root.rotation.clone();
    const origScale = rig.root.scale.clone();

    // All 7 looping poses resolve immediately and animate bodyGroup without touching root
    for (const loopPose of LOOPING_POSES) {
      await expect(rig.setPose(loopPose)).resolves.toBeUndefined();
      for (let i = 0; i < 10; i++) {
        rig.update(0.02, i * 0.02, false);
      }
      expect(rig.root.position.equals(origPos)).toBe(true);
      expect(rig.root.rotation.equals(origRot)).toBe(true);
      expect(rig.root.scale.equals(origScale)).toBe(true);
    }

    // All 9 one-shot poses stay pending until stepped past their duration
    for (const oneShot of ONE_SHOT_POSES) {
      let resolved = false;
      const p = rig.setPose(oneShot).then(() => {
        resolved = true;
      });
      await Promise.resolve();
      expect(resolved).toBe(false);

      for (let i = 0; i < 70; i++) {
        rig.update(0.02, i * 0.02, false);
      }
      await p;
      expect(resolved).toBe(true);

      // Verify ADR-6: root transform untouched by pose animation
      expect(rig.root.position.equals(origPos)).toBe(true);
      expect(rig.root.rotation.equals(origRot)).toBe(true);
      expect(rig.root.scale.equals(origScale)).toBe(true);
    }

    // Verify death holds its final collapsed pose & switches to KO face
    atlas.lastExprs.length = 0;
    const deathPromise = rig.setPose('death');
    for (let i = 0; i < 60; i++) rig.update(0.02, i * 0.02, false);
    await deathPromise;
    expect(atlas.lastExprs[atlas.lastExprs.length - 1]).toBe('ko');
    const bodyGroup = rig.animGroup.children[0];
    const collapsedRotX = bodyGroup.rotation.x;
    expect(Math.abs(collapsedRotX)).toBeGreaterThan(1.0);
    // Stepping further must hold the lying pose
    rig.update(0.2, 2.0, false);
    expect(bodyGroup.rotation.x).toBeCloseTo(collapsedRotX);

    // Interrupting a one-shot resolves the previous promise immediately
    let interrupted = false;
    const prev = rig.setPose('strike').then(() => {
      interrupted = true;
    });
    await rig.setPose('guard');
    await prev;
    expect(interrupted).toBe(true);

    rig.dispose();
    factory.dispose();
    atlas.dispose();
    grad.dispose();
  });
});

describe('Samurai War Arena, Duel Platform & Quality Tiers', () => {
  it('cuts embers, banner vertex animation, and brazier lights on low tier', () => {
    const arena = createArena({ tier: 'high', reducedMotion: false });
    const embers = arena.group.getObjectByName('RisingEmbers') as THREE.InstancedMesh | undefined;
    expect(embers).toBeDefined();
    expect(embers!.count).toBeGreaterThan(0);
    expect(embers!.visible).toBe(true);

    const lights: THREE.PointLight[] = [];
    arena.group.traverse((o) => {
      if ((o as THREE.PointLight).isPointLight) lights.push(o as THREE.PointLight);
    });
    expect(lights.length).toBe(4);
    expect(lights.every((l) => l.intensity > 0)).toBe(true);

    // Switch to tier 'low'
    arena.setQuality({ tier: 'low', reducedMotion: false });
    arena.update(0.016, 1.0, { tier: 'low', reducedMotion: false });
    expect(embers!.count).toBe(0);
    expect(embers!.visible).toBe(false);
    expect(lights.every((l) => l.intensity === 0)).toBe(true);

    // Verify banner shader wave amplitude is zeroed on low tier
    let foundBannerShader = false;
    arena.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (m && m.uniforms && 'uWaveAmp' in m.uniforms) {
        foundBannerShader = true;
        expect(m.uniforms.uWaveAmp.value).toBe(0);
      }
    });
    expect(foundBannerShader).toBe(true);

    arena.dispose();
  });

  it('builds the 64-square war-camp duel platform and highlights cleanly', () => {
    const grad = createToonGradientMap();
    const board = createBoard(grad);
    expect(board.pickTargets.length).toBe(64);
    board.setHighlights('selected', ['e1']);
    board.setHighlights('legal', ['e2', 'e3']);
    board.update(0.5, false);
    board.clearHighlights();
    board.setShadows(false);
    board.dispose();
    grad.dispose();
  });
});

describe('CameraRig helpers', () => {
  it('supports perspective flip, focus, reset, shake, and reducedMotion', async () => {
    const cam = createCameraRig(false);
    cam.setAspect(1280, 720);
    expect(cam.camera.position.z).toBeGreaterThan(0);

    let flipped = false;
    const p = cam.setPerspective('b', true).then(() => {
      flipped = true;
    });
    for (let i = 0; i < 60; i++) cam.update(0.02, i * 0.02);
    await p;
    expect(flipped).toBe(true);
    expect(cam.camera.position.z).toBeLessThan(0);

    cam.setReducedMotion(true);
    await cam.focus(new THREE.Vector3(1, 0, -2), { distance: 6, duration: 0.5 });
    await cam.reset({ duration: 0.5 });
    cam.shake(0.2, 0.4);
    cam.update(0.016, 1.0);
    cam.dispose();
  });
});
