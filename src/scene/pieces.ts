import * as THREE from 'three';
import type { Color, Piece, PiecePose, PieceType, Square } from '../contracts';
import type { FaceAtlas, FaceExpression } from './faces';
import { poseToExpression } from './faces';
import {
  PALETTES,
  createAnimeToonMaterial,
  createOutlineMaterial,
  createRigShaderUniforms,
  defaultFacingYaw,
  type RigShaderUniforms,
  type SidePalette,
} from './palette';

export interface InternalPieceRig {
  readonly root: THREE.Group;
  readonly animGroup: THREE.Group;
  readonly type: PieceType;
  readonly color: Color;
  square: Square;
  setPose(pose: PiecePose): Promise<void>;
  faceTowards(target: THREE.Vector3): void;
  setAura(color: THREE.ColorRepresentation | null, intensity?: number): void;
  setDissolve(amount: number): void;
  update(dt: number, t: number, reducedMotion: boolean): void;
  setShadows(enabled: boolean): void;
  dispose(): void;
}

export interface PieceFactory {
  create(piece: Piece, square: Square, shadowsEnabled: boolean): InternalPieceRig;
  dispose(): void;
}

/** Shared geometry cache so repeated pieces reuse GPU buffers cleanly. */
class GeometryPool {
  private map = new Map<string, THREE.BufferGeometry>();

  get(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
    let g = this.map.get(key);
    if (!g) {
      g = make();
      this.map.set(key, g);
    }
    return g;
  }

  dispose(): void {
    for (const g of this.map.values()) g.dispose();
    this.map.clear();
  }
}

interface RigParts {
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  extras: THREE.Object3D[]; // ribbons, tails, ofuda, sparkles, cape, wisp, etc.
  orbitGroup?: THREE.Group;
  capeMesh?: THREE.Object3D;
  earLeft?: THREE.Object3D;
  earRight?: THREE.Object3D;
  tails?: THREE.Object3D[];
  faceMat: THREE.MeshToonMaterial;
  mechaFace: boolean;
  shadowMeshes: THREE.Mesh[];
  materials: THREE.Material[];
}

export function createPieceFactory(
  gradientMap: THREE.DataTexture,
  faceAtlas: FaceAtlas,
): PieceFactory {
  const geoPool = new GeometryPool();

  // Common cached geometries
  const gPedestal = () => geoPool.get('ped', () => new THREE.CylinderGeometry(0.37, 0.41, 0.09, 20));
  const gPedRing = () => geoPool.get('pedRing', () => new THREE.TorusGeometry(0.38, 0.025, 8, 24));
  const gHead = () => geoPool.get('head', () => new THREE.SphereGeometry(0.27, 20, 16));
  const gFacePatch = () =>
    geoPool.get(
      'facePatch',
      () => new THREE.SphereGeometry(0.276, 18, 14, Math.PI * 0.14, Math.PI * 0.72, Math.PI * 0.25, Math.PI * 0.52),
    );
  const gArm = () => geoPool.get('arm', () => new THREE.CapsuleGeometry(0.068, 0.14, 6, 10));
  const gHand = () => geoPool.get('hand', () => new THREE.SphereGeometry(0.068, 10, 8));
  const gFoot = () => geoPool.get('foot', () => new THREE.SphereGeometry(0.085, 10, 8));
  const gHairCap = () => geoPool.get('hairCap', () => new THREE.SphereGeometry(0.292, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56));
  const gBang = () => geoPool.get('bang', () => new THREE.ConeGeometry(0.085, 0.18, 7));

  function makeBuilder(
    color: Color,
    uniforms: RigShaderUniforms,
    shadowsEnabled: boolean,
  ) {
    const pal: SidePalette = PALETTES[color];
    const materials: THREE.Material[] = [];
    const shadowMeshes: THREE.Mesh[] = [];

    const toon = (
      hex: THREE.ColorRepresentation,
      emissive: THREE.ColorRepresentation = 0x000000,
      emissiveIntensity = 1,
      extra?: Partial<{ transparent: boolean; opacity: number; side: THREE.Side; depthWrite: boolean }>,
    ) => {
      const m = createAnimeToonMaterial(gradientMap, uniforms, {
        color: hex,
        emissive,
        emissiveIntensity,
        ...extra,
      });
      materials.push(m);
      return m;
    };

    const mPrimary = toon(pal.primary);
    const mSecondary = toon(pal.secondary);
    const mMetal = toon(pal.metal, pal.metal, 0.22);
    const mDark = toon(pal.dark);
    const mHair = toon(pal.hair);
    const mSkin = toon(pal.skin);
    const mGlow = toon(pal.glow, pal.glow, 1.35);
    const mPed = toon(pal.pedestalBase);
    const mPedRing = toon(pal.pedestalRing, pal.pedestalRing, 0.35);
    const mOutline = createOutlineMaterial(pal.outline, uniforms, 0.022);
    materials.push(mOutline);

    function addPart(
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      opts?: {
        pos?: [number, number, number];
        rot?: [number, number, number];
        scale?: [number, number, number];
        outline?: boolean;
        castShadow?: boolean;
      },
    ): THREE.Mesh {
      const mesh = new THREE.Mesh(geo, mat);
      if (opts?.pos) mesh.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
      if (opts?.rot) mesh.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
      if (opts?.scale) mesh.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
      const cast = opts?.castShadow !== false;
      mesh.castShadow = cast && shadowsEnabled;
      mesh.receiveShadow = shadowsEnabled;
      if (cast) shadowMeshes.push(mesh);
      parent.add(mesh);

      if (opts?.outline !== false) {
        const out = new THREE.Mesh(geo, mOutline);
        out.castShadow = false;
        out.receiveShadow = false;
        out.userData.isOutline = true;
        mesh.add(out);
      }
      return mesh;
    }

    return {
      pal,
      materials,
      shadowMeshes,
      toon,
      mPrimary,
      mSecondary,
      mMetal,
      mDark,
      mHair,
      mSkin,
      mGlow,
      mPed,
      mPedRing,
      addPart,
    };
  }

  function buildRigParts(
    type: PieceType,
    color: Color,
    uniforms: RigShaderUniforms,
    shadowsEnabled: boolean,
  ): RigParts {
    const b = makeBuilder(color, uniforms, shadowsEnabled);
    const bodyGroup = new THREE.Group();
    bodyGroup.name = `Chibi_${color}_${type}`;

    // Ground pedestal disc
    b.addPart(bodyGroup, gPedestal(), b.mPed, { pos: [0, 0.045, 0], outline: false });
    b.addPart(bodyGroup, gPedRing(), b.mPedRing, {
      pos: [0, 0.09, 0],
      rot: [Math.PI / 2, 0, 0],
      outline: false,
      castShadow: false,
    });

    const headGroup = new THREE.Group();
    const leftArm = new THREE.Group();
    const rightArm = new THREE.Group();
    const extras: THREE.Object3D[] = [];
    let orbitGroup: THREE.Group | undefined;
    let capeMesh: THREE.Object3D | undefined;
    let earLeft: THREE.Object3D | undefined;
    let earRight: THREE.Object3D | undefined;
    let tails: THREE.Object3D[] | undefined;

    const mechaFace = type === 'r';
    const faceMat = createAnimeToonMaterial(gradientMap, uniforms, {
      color: 0xffffff,
      map: faceAtlas.getFace(color, 'happy', mechaFace),
      transparent: !mechaFace,
      emissive: mechaFace ? 0xffffff : 0x000000,
      emissiveIntensity: mechaFace ? 0.55 : 0,
      depthWrite: mechaFace,
    });
    b.materials.push(faceMat);

    // Helper: standard chibi head + anime face + side hair tufts
    const buildChibiHead = (y: number, headScale = 1) => {
      headGroup.position.set(0, y, 0);
      headGroup.scale.setScalar(headScale);
      bodyGroup.add(headGroup);

      b.addPart(headGroup, gHead(), b.mSkin);
      // Curved faceplate
      const faceMesh = new THREE.Mesh(gFacePatch(), faceMat);
      faceMesh.castShadow = false;
      faceMesh.receiveShadow = false;
      headGroup.add(faceMesh);

      // Hair crown
      b.addPart(headGroup, gHairCap(), b.mHair, { pos: [0, 0.02, -0.02], rot: [-0.18, 0, 0] });
      // Back hair volume
      b.addPart(
        headGroup,
        geoPool.get('backHair', () => new THREE.SphereGeometry(0.26, 14, 12)),
        b.mHair,
        { pos: [0, -0.02, -0.08], scale: [1.02, 0.96, 0.9] },
      );
      // Anime front bangs
      for (const [bx, bz, rz] of [
        [-0.14, 0.22, 0.28],
        [0, 0.24, 0.0],
        [0.14, 0.22, -0.28],
      ] as [number, number, number][]) {
        b.addPart(headGroup, gBang(), b.mHair, {
          pos: [bx, 0.14, bz],
          rot: [Math.PI + 0.35, 0, rz],
        });
      }
    };

    // Helper: chibi feet
    const addFeet = (y = 0.14, spread = 0.11) => {
      for (const sx of [-1, 1]) {
        b.addPart(bodyGroup, gFoot(), b.mDark, {
          pos: [sx * spread, y, 0.03],
          scale: [0.95, 0.65, 1.25],
        });
      }
    };

    // Helper: standard chibi arms
    const addArms = (shoulderY: number, spread: number, mat: THREE.Material) => {
      leftArm.position.set(-spread, shoulderY, 0);
      rightArm.position.set(spread, shoulderY, 0);
      bodyGroup.add(leftArm, rightArm);
      b.addPart(leftArm, gArm(), mat, { pos: [0, -0.1, 0.02], rot: [0.2, 0, 0.22] });
      b.addPart(leftArm, gHand(), b.mSkin, { pos: [-0.03, -0.2, 0.06] });
      b.addPart(rightArm, gArm(), mat, { pos: [0, -0.1, 0.02], rot: [0.2, 0, -0.22] });
      b.addPart(rightArm, gHand(), b.mSkin, { pos: [0.03, -0.2, 0.06] });
    };

    // ─────────────────── 1. PAWN — Ninja / Shinobi Apprentice ───────────────────
    if (type === 'p') {
      addFeet(0.14, 0.1);
      // Compact shinobi tunic
      b.addPart(
        bodyGroup,
        geoPool.get('pawnTorso', () => new THREE.CylinderGeometry(0.15, 0.22, 0.36, 14)),
        b.mDark,
        { pos: [0, 0.34, 0] },
      );
      // Colored vest trim & obi sash
      b.addPart(
        bodyGroup,
        geoPool.get('pawnBelt', () => new THREE.CylinderGeometry(0.195, 0.205, 0.09, 14)),
        b.mSecondary,
        { pos: [0, 0.28, 0] },
      );
      // Fluffy shinobi neck scarf
      b.addPart(
        bodyGroup,
        geoPool.get('scarf', () => new THREE.TorusGeometry(0.175, 0.065, 10, 18)),
        b.mSecondary,
        { pos: [0, 0.52, 0.01], rot: [Math.PI / 2, 0, 0] },
      );
      // Fluttering back scarf tail
      const scarfTail = new THREE.Group();
      scarfTail.position.set(0, 0.5, -0.16);
      b.addPart(
        scarfTail,
        geoPool.get('scarfTail', () => new THREE.BoxGeometry(0.13, 0.05, 0.34)),
        b.mSecondary,
        { pos: [0, -0.08, -0.15], rot: [-0.45, 0, 0] },
      );
      bodyGroup.add(scarfTail);
      extras.push(scarfTail);

      addArms(0.46, 0.21, b.mDark);

      // Kunai dagger in right hand
      const kunai = new THREE.Group();
      kunai.position.set(0.05, -0.2, 0.14);
      kunai.rotation.set(Math.PI * 0.42, 0, -0.15);
      b.addPart(
        kunai,
        geoPool.get('kunaiBlade', () => new THREE.ConeGeometry(0.05, 0.26, 4)),
        b.mPrimary,
        { pos: [0, 0.16, 0] },
      );
      b.addPart(
        kunai,
        geoPool.get('kunaiHandle', () => new THREE.CylinderGeometry(0.022, 0.022, 0.12, 8)),
        b.mDark,
        { pos: [0, -0.02, 0] },
      );
      b.addPart(
        kunai,
        geoPool.get('kunaiRing', () => new THREE.TorusGeometry(0.036, 0.01, 6, 12)),
        b.mMetal,
        { pos: [0, -0.1, 0] },
      );
      rightArm.add(kunai);

      // Chibi head + iconic shinobi forehead headband + fluttering ribbons
      buildChibiHead(0.76, 0.94);
      b.addPart(
        headGroup,
        geoPool.get('headband', () => new THREE.TorusGeometry(0.275, 0.036, 8, 22)),
        b.mSecondary,
        { pos: [0, 0.1, 0], rot: [Math.PI / 2 - 0.12, 0, 0] },
      );
      // Shinobi metal brow plate
      b.addPart(
        headGroup,
        geoPool.get('browPlate', () => new THREE.BoxGeometry(0.2, 0.085, 0.04)),
        b.mMetal,
        { pos: [0, 0.11, 0.27] },
      );
      // Spiky ninja hair tuft on top
      for (const [sx, rz] of [
        [-0.08, 0.4],
        [0, 0],
        [0.09, -0.35],
      ] as [number, number][]) {
        b.addPart(
          headGroup,
          geoPool.get('ninjaSpike', () => new THREE.ConeGeometry(0.07, 0.2, 6)),
          b.mHair,
          { pos: [sx, 0.31, -0.02], rot: [-0.25, 0, rz] },
        );
      }
      // Twin fluttering headband tails sticking out the back (strong silhouette!)
      const ribbonGeo = geoPool.get('hbRibbon', () => new THREE.BoxGeometry(0.075, 0.022, 0.34));
      for (const sx of [-1, 1]) {
        const rib = new THREE.Group();
        rib.position.set(sx * 0.06, 0.11, -0.27);
        rib.rotation.y = sx * 0.36;
        b.addPart(rib, ribbonGeo, b.mSecondary, { pos: [0, -0.04, -0.15], rot: [-0.28, 0, sx * 0.15] });
        headGroup.add(rib);
        extras.push(rib);
      }
    }

    // ─────────────────── 2. KNIGHT — Kitsune Fox-Spirit Warrior ───────────────────
    else if (type === 'n') {
      addFeet(0.14, 0.11);
      // Shrine warrior haori body
      b.addPart(
        bodyGroup,
        geoPool.get('kitTorso', () => new THREE.CylinderGeometry(0.15, 0.25, 0.44, 14)),
        b.mPrimary,
        { pos: [0, 0.38, 0] },
      );
      // Accent chest haori & sash
      b.addPart(
        bodyGroup,
        geoPool.get('kitObi', () => new THREE.CylinderGeometry(0.21, 0.22, 0.11, 14)),
        b.mSecondary,
        { pos: [0, 0.31, 0] },
      );
      b.addPart(
        bodyGroup,
        geoPool.get('kitCollar', () => new THREE.TorusGeometry(0.16, 0.042, 8, 16)),
        b.mMetal,
        { pos: [0, 0.56, 0.01], rot: [Math.PI / 2, 0, 0] },
      );

      addArms(0.51, 0.22, b.mPrimary);

      // Curved spirit kodachi blade in right hand
      const sword = new THREE.Group();
      sword.position.set(0.05, -0.18, 0.14);
      sword.rotation.set(0.55, 0.15, -0.25);
      b.addPart(
        sword,
        geoPool.get('kitBlade', () => new THREE.BoxGeometry(0.045, 0.44, 0.022)),
        b.mGlow,
        { pos: [0, 0.26, 0] },
      );
      b.addPart(
        sword,
        geoPool.get('kitGuard', () => new THREE.CylinderGeometry(0.065, 0.065, 0.025, 10)),
        b.mMetal,
        { pos: [0, 0.04, 0] },
      );
      b.addPart(
        sword,
        geoPool.get('kitHilt', () => new THREE.CylinderGeometry(0.024, 0.024, 0.13, 8)),
        b.mDark,
        { pos: [0, -0.04, 0] },
      );
      rightArm.add(sword);

      // Three lush curved kitsune tails fanning behind (unmistakable silhouette!)
      tails = [];
      const tailBaseGeo = geoPool.get('tailBase', () => new THREE.SphereGeometry(0.11, 10, 8));
      const tailMidGeo = geoPool.get('tailMid', () => new THREE.SphereGeometry(0.135, 10, 8));
      const tailTipGeo = geoPool.get('tailTip', () => new THREE.ConeGeometry(0.11, 0.26, 10));
      for (const [angY, tiltZ, lift] of [
        [-0.58, 0.35, 0.0],
        [0, 0, 0.1],
        [0.58, -0.35, 0.0],
      ] as [number, number, number][]) {
        const tail = new THREE.Group();
        tail.position.set(0, 0.24, -0.18);
        tail.rotation.set(0.32, angY, tiltZ);
        b.addPart(tail, tailBaseGeo, b.mPrimary, { pos: [0, 0.06, -0.1], scale: [0.9, 1.0, 1.3] });
        b.addPart(tail, tailMidGeo, b.mPrimary, { pos: [0, 0.22 + lift, -0.22], scale: [1.0, 1.15, 1.25] });
        b.addPart(tail, tailTipGeo, b.mSecondary, {
          pos: [0, 0.42 + lift, -0.28],
          rot: [-0.35, 0, 0],
        });
        bodyGroup.add(tail);
        tails.push(tail);
      }

      // Floating glowing fox-fire wisp orbiting near shoulder
      const wisp = new THREE.Group();
      wisp.position.set(-0.34, 0.72, 0.08);
      b.addPart(
        wisp,
        geoPool.get('foxWisp', () => new THREE.OctahedronGeometry(0.085, 1)),
        b.mGlow,
        { outline: false, castShadow: false },
      );
      bodyGroup.add(wisp);
      extras.push(wisp);

      // Chibi head + tall pointed kitsune fox ears!
      buildChibiHead(0.84, 0.96);
      const earOuterGeo = geoPool.get('foxEar', () => new THREE.ConeGeometry(0.11, 0.34, 8));
      const earInnerGeo = geoPool.get('foxEarIn', () => new THREE.ConeGeometry(0.062, 0.24, 6));
      for (const sx of [-1, 1]) {
        const ear = new THREE.Group();
        ear.position.set(sx * 0.16, 0.22, 0.02);
        ear.rotation.set(0.1, sx * 0.18, -sx * 0.28);
        b.addPart(ear, earOuterGeo, b.mPrimary, { pos: [0, 0.14, 0] });
        b.addPart(ear, earInnerGeo, b.mSecondary, { pos: [0, 0.12, 0.045], outline: false });
        headGroup.add(ear);
        if (sx < 0) earLeft = ear;
        else earRight = ear;
      }
      // Small fox-mask side ornament on temple
      b.addPart(
        headGroup,
        geoPool.get('foxCharm', () => new THREE.OctahedronGeometry(0.065, 0)),
        b.mMetal,
        { pos: [0.24, 0.13, 0.1], scale: [0.6, 1.1, 1] },
      );
    }

    // ─────────────────── 3. BISHOP — Shrine-Maiden Mage (Miko) ───────────────────
    else if (type === 'b') {
      // Wide flowing hakama skirt (classic miko silhouette)
      b.addPart(
        bodyGroup,
        geoPool.get('mikoSkirt', () => new THREE.ConeGeometry(0.31, 0.44, 16)),
        b.mSecondary,
        { pos: [0, 0.3, 0] },
      );
      // Kimono upper torso
      b.addPart(
        bodyGroup,
        geoPool.get('mikoTop', () => new THREE.CylinderGeometry(0.14, 0.19, 0.28, 14)),
        b.mPrimary,
        { pos: [0, 0.56, 0] },
      );
      // Wide obi bow at back
      const bowGroup = new THREE.Group();
      bowGroup.position.set(0, 0.45, -0.2);
      const bowLoopGeo = geoPool.get('obiLoop', () => new THREE.SphereGeometry(0.095, 10, 8));
      b.addPart(bowGroup, bowLoopGeo, b.mMetal, { pos: [-0.1, 0, 0], scale: [1.25, 0.85, 0.55] });
      b.addPart(bowGroup, bowLoopGeo, b.mMetal, { pos: [0.1, 0, 0], scale: [1.25, 0.85, 0.55] });
      bodyGroup.add(bowGroup);

      // Wide kimono sleeves on arms
      leftArm.position.set(-0.22, 0.58, 0);
      rightArm.position.set(0.22, 0.58, 0);
      bodyGroup.add(leftArm, rightArm);
      const sleeveGeo = geoPool.get('mikoSleeve', () => new THREE.ConeGeometry(0.11, 0.28, 10));
      b.addPart(leftArm, sleeveGeo, b.mPrimary, { pos: [-0.03, -0.12, 0.03], rot: [0.25, 0, 0.3] });
      b.addPart(leftArm, gHand(), b.mSkin, { pos: [-0.06, -0.24, 0.08] });
      b.addPart(rightArm, sleeveGeo, b.mPrimary, { pos: [0.03, -0.12, 0.03], rot: [0.25, 0, -0.3] });
      b.addPart(rightArm, gHand(), b.mSkin, { pos: [0.06, -0.24, 0.08] });

      // Tall sacred shakujo / mage staff with glowing crystal top
      const staff = new THREE.Group();
      staff.position.set(0.12, -0.18, 0.12);
      b.addPart(
        staff,
        geoPool.get('staffPole', () => new THREE.CylinderGeometry(0.024, 0.028, 1.18, 10)),
        b.mMetal,
        { pos: [0, 0.34, 0] },
      );
      b.addPart(
        staff,
        geoPool.get('staffRing', () => new THREE.TorusGeometry(0.11, 0.02, 8, 18)),
        b.mMetal,
        { pos: [0, 0.96, 0] },
      );
      b.addPart(
        staff,
        geoPool.get('staffGem', () => new THREE.OctahedronGeometry(0.075, 0)),
        b.mGlow,
        { pos: [0, 0.96, 0], outline: false },
      );
      rightArm.add(staff);

      // Orbiting floating glowing ofuda paper talismans!
      orbitGroup = new THREE.Group();
      orbitGroup.position.set(0, 0.68, 0);
      const ofudaGeo = geoPool.get('ofuda', () => new THREE.BoxGeometry(0.11, 0.21, 0.016));
      const ofudaStripeGeo = geoPool.get('ofudaStripe', () => new THREE.BoxGeometry(0.045, 0.14, 0.022));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const tal = new THREE.Group();
        tal.position.set(Math.cos(a) * 0.4, (i - 1) * 0.08, Math.sin(a) * 0.4);
        tal.rotation.y = -a + Math.PI / 2;
        b.addPart(tal, ofudaGeo, b.mPrimary, { outline: false, castShadow: false });
        b.addPart(tal, ofudaStripeGeo, b.mGlow, { outline: false, castShadow: false });
        orbitGroup.add(tal);
        extras.push(tal);
      }
      bodyGroup.add(orbitGroup);

      // Chibi head + miko head ribbon crown
      buildChibiHead(0.92, 0.96);
      // Long sleek hair strands
      const strandGeo = geoPool.get('mikoHair', () => new THREE.CylinderGeometry(0.055, 0.035, 0.36, 8));
      for (const sx of [-1, 1]) {
        b.addPart(headGroup, strandGeo, b.mHair, { pos: [sx * 0.22, -0.12, 0.06], rot: [0, 0, sx * 0.1] });
      }
      // Tall shrine ribbon crest on top of head
      const crestBow = new THREE.Group();
      crestBow.position.set(0, 0.29, -0.02);
      b.addPart(crestBow, bowLoopGeo, b.mSecondary, { pos: [-0.12, 0.02, 0], scale: [1.35, 0.9, 0.45], rot: [0, 0, 0.25] });
      b.addPart(crestBow, bowLoopGeo, b.mSecondary, { pos: [0.12, 0.02, 0], scale: [1.35, 0.9, 0.45], rot: [0, 0, -0.25] });
      b.addPart(
        crestBow,
        geoPool.get('bowKnot', () => new THREE.SphereGeometry(0.055, 10, 8)),
        b.mMetal,
        { pos: [0, 0.01, 0.02] },
      );
      headGroup.add(crestBow);
    }

    // ─────────────────── 4. ROOK — Mini-Mecha Fortress / Guardian Golem ───────────────────
    else if (type === 'r') {
      // Heavy mecha leg blocks
      const legGeo = geoPool.get('mechLeg', () => new THREE.BoxGeometry(0.17, 0.24, 0.22));
      for (const sx of [-1, 1]) {
        b.addPart(bodyGroup, legGeo, b.mDark, { pos: [sx * 0.14, 0.2, 0.01] });
      }
      // Broad armored fortress torso
      b.addPart(
        bodyGroup,
        geoPool.get('mechTorso', () => new THREE.CylinderGeometry(0.28, 0.24, 0.44, 8)),
        b.mPrimary,
        { pos: [0, 0.5, 0], rot: [0, Math.PI / 8, 0] },
      );
      // Glowing chest reactor core
      b.addPart(
        bodyGroup,
        geoPool.get('mechCoreRing', () => new THREE.TorusGeometry(0.095, 0.022, 8, 16)),
        b.mMetal,
        { pos: [0, 0.52, 0.25] },
      );
      b.addPart(
        bodyGroup,
        geoPool.get('mechCore', () => new THREE.SphereGeometry(0.075, 12, 10)),
        b.mGlow,
        { pos: [0, 0.52, 0.24], outline: false },
      );

      // Massive fortress shoulder pauldrons with battlement crenellations
      leftArm.position.set(-0.34, 0.62, 0);
      rightArm.position.set(0.34, 0.62, 0);
      bodyGroup.add(leftArm, rightArm);

      const pauldronGeo = geoPool.get('pauldron', () => new THREE.BoxGeometry(0.22, 0.22, 0.26));
      const gauntletGeo = geoPool.get('gauntlet', () => new THREE.BoxGeometry(0.16, 0.24, 0.18));
      for (const [arm, sx] of [
        [leftArm, -1],
        [rightArm, 1],
      ] as [THREE.Group, number][]) {
        b.addPart(arm, pauldronGeo, b.mSecondary, { pos: [sx * 0.02, 0.02, 0] });
        b.addPart(arm, gauntletGeo, b.mPrimary, { pos: [sx * 0.02, -0.2, 0.04] });
        // Mini shoulder cannon / vent glowing strip
        b.addPart(
          arm,
          geoPool.get('mechBar', () => new THREE.BoxGeometry(0.06, 0.06, 0.18)),
          b.mGlow,
          { pos: [sx * 0.02, 0.14, 0.04], outline: false },
        );
      }

      // Twin back-mounted fortress cannons / thrusters (strong rear silhouette!)
      const cannonGeo = geoPool.get('cannon', () => new THREE.CylinderGeometry(0.065, 0.08, 0.36, 10));
      const nozzleGeo = geoPool.get('nozzle', () => new THREE.CylinderGeometry(0.055, 0.045, 0.08, 10));
      for (const sx of [-1, 1]) {
        const pod = new THREE.Group();
        pod.position.set(sx * 0.16, 0.64, -0.24);
        b.addPart(pod, cannonGeo, b.mDark, { rot: [-0.35, 0, 0] });
        b.addPart(pod, nozzleGeo, b.mGlow, { pos: [0, -0.18, -0.08], rot: [-0.35, 0, 0], outline: false });
        bodyGroup.add(pod);
        extras.push(pod);
      }

      // Armored chibi mecha head with turret battlement crown + curved LED visor face
      headGroup.position.set(0, 0.94, 0);
      bodyGroup.add(headGroup);
      b.addPart(
        headGroup,
        geoPool.get('mechHead', () => new THREE.CylinderGeometry(0.24, 0.26, 0.34, 8)),
        b.mPrimary,
        { rot: [0, Math.PI / 8, 0] },
      );
      // Curved anime LED visor screen on front
      const visorGeo = geoPool.get(
        'mechVisor',
        () => new THREE.CylinderGeometry(0.258, 0.265, 0.21, 16, 1, true, -Math.PI * 0.36, Math.PI * 0.72),
      );
      const visorMesh = new THREE.Mesh(visorGeo, faceMat);
      visorMesh.position.set(0, 0.01, 0.01);
      visorMesh.castShadow = false;
      headGroup.add(visorMesh);

      // 4 classic Rook castle-turret merlons around the top crown!
      const merlonGeo = geoPool.get('merlon', () => new THREE.BoxGeometry(0.11, 0.13, 0.11));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        b.addPart(headGroup, merlonGeo, b.mMetal, {
          pos: [Math.cos(a) * 0.17, 0.22, Math.sin(a) * 0.17],
          rot: [0, -a, 0],
        });
      }
      // Small glowing antenna fin
      b.addPart(
        headGroup,
        geoPool.get('mechFin', () => new THREE.ConeGeometry(0.035, 0.16, 6)),
        b.mGlow,
        { pos: [0, 0.24, 0], outline: false },
      );
    }

    // ─────────────────── 5. QUEEN — Magical Girl ───────────────────
    else if (type === 'q') {
      addFeet(0.14, 0.09);
      // Layered flared magical-girl dress
      b.addPart(
        bodyGroup,
        geoPool.get('mgSkirtLow', () => new THREE.ConeGeometry(0.35, 0.38, 18)),
        b.mSecondary,
        { pos: [0, 0.31, 0] },
      );
      b.addPart(
        bodyGroup,
        geoPool.get('mgSkirtMid', () => new THREE.ConeGeometry(0.29, 0.28, 16)),
        b.mPrimary,
        { pos: [0, 0.42, 0] },
      );
      // Corset bodice + glowing brooch
      b.addPart(
        bodyGroup,
        geoPool.get('mgBodice', () => new THREE.CylinderGeometry(0.14, 0.17, 0.28, 14)),
        b.mPrimary,
        { pos: [0, 0.62, 0] },
      );
      b.addPart(
        bodyGroup,
        geoPool.get('mgBrooch', () => new THREE.OctahedronGeometry(0.07, 0)),
        b.mGlow,
        { pos: [0, 0.64, 0.17], outline: false },
      );

      // Huge magical-girl back bow + long flowing ribbon streamers!
      const backBow = new THREE.Group();
      backBow.position.set(0, 0.52, -0.2);
      const wingBowGeo = geoPool.get('mgBowWing', () => new THREE.SphereGeometry(0.13, 10, 8));
      const streamerGeo = geoPool.get('mgStreamer', () => new THREE.BoxGeometry(0.08, 0.42, 0.022));
      b.addPart(backBow, wingBowGeo, b.mSecondary, { pos: [-0.14, 0.04, 0], scale: [1.3, 0.9, 0.45], rot: [0, 0, 0.25] });
      b.addPart(backBow, wingBowGeo, b.mSecondary, { pos: [0.14, 0.04, 0], scale: [1.3, 0.9, 0.45], rot: [0, 0, -0.25] });
      for (const sx of [-1, 1]) {
        const stream = new THREE.Group();
        stream.position.set(sx * 0.08, -0.02, -0.03);
        b.addPart(stream, streamerGeo, b.mSecondary, {
          pos: [sx * 0.05, -0.18, -0.08],
          rot: [0.35, 0, sx * 0.18],
        });
        backBow.add(stream);
        extras.push(stream);
      }
      bodyGroup.add(backBow);

      addArms(0.64, 0.2, b.mPrimary);

      // Tall radiant Star Wand in right hand
      const wand = new THREE.Group();
      wand.position.set(0.08, -0.16, 0.12);
      wand.rotation.set(0.18, 0, -0.12);
      b.addPart(
        wand,
        geoPool.get('wandRod', () => new THREE.CylinderGeometry(0.022, 0.022, 0.96, 10)),
        b.mMetal,
        { pos: [0, 0.36, 0] },
      );
      b.addPart(
        wand,
        geoPool.get('wandStar', () => new THREE.OctahedronGeometry(0.13, 0)),
        b.mGlow,
        { pos: [0, 0.9, 0], scale: [1.15, 1.15, 0.55], outline: false },
      );
      // Mini wings on wand head
      const miniWingGeo = geoPool.get('wandWing', () => new THREE.ConeGeometry(0.06, 0.18, 6));
      for (const sx of [-1, 1]) {
        b.addPart(wand, miniWingGeo, b.mPrimary, {
          pos: [sx * 0.14, 0.84, 0],
          rot: [0, 0, -sx * 1.15],
        });
      }
      rightArm.add(wand);

      // Orbiting magical star sparkles
      orbitGroup = new THREE.Group();
      orbitGroup.position.set(0, 0.85, 0);
      const sparkGeo = geoPool.get('mgSpark', () => new THREE.OctahedronGeometry(0.055, 0));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const sp = b.addPart(orbitGroup, sparkGeo, i % 2 === 0 ? b.mGlow : b.mMetal, {
          pos: [Math.cos(a) * 0.44, Math.sin(a * 2) * 0.12, Math.sin(a) * 0.44],
          outline: false,
          castShadow: false,
        });
        extras.push(sp);
      }
      bodyGroup.add(orbitGroup);

      // Chibi head + anime twin-tails + floating radiant Queen Tiara Halo!
      buildChibiHead(0.99, 0.98);
      const twinTailGeo = geoPool.get('twinTail', () => new THREE.ConeGeometry(0.11, 0.48, 10));
      for (const sx of [-1, 1]) {
        const tt = new THREE.Group();
        tt.position.set(sx * 0.26, 0.12, -0.06);
        tt.rotation.set(0.2, 0, sx * 0.42);
        b.addPart(tt, twinTailGeo, b.mHair, { pos: [0, -0.18, 0], rot: [Math.PI, 0, 0] });
        b.addPart(
          tt,
          geoPool.get('ttTie', () => new THREE.SphereGeometry(0.065, 8, 8)),
          b.mSecondary,
          { pos: [0, 0.02, 0] },
        );
        headGroup.add(tt);
        extras.push(tt);
      }

      // Floating glowing tiara / crown halo
      const crown = new THREE.Group();
      crown.position.set(0, 0.35, 0);
      b.addPart(
        crown,
        geoPool.get('qCrownRing', () => new THREE.TorusGeometry(0.15, 0.024, 8, 20)),
        b.mMetal,
        { rot: [Math.PI / 2, 0, 0] },
      );
      const spikeGeo = geoPool.get('qSpike', () => new THREE.ConeGeometry(0.04, 0.14, 6));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        b.addPart(crown, spikeGeo, i === 0 ? b.mGlow : b.mMetal, {
          pos: [Math.cos(a) * 0.14, 0.07, Math.sin(a) * 0.14],
          scale: [1, i === 0 ? 1.35 : 0.9, 1],
        });
      }
      headGroup.add(crown);
      extras.push(crown);
    }

    // ─────────────────── 6. KING — Samurai Lord ───────────────────
    else if (type === 'k') {
      addFeet(0.15, 0.12);
      // Pleated samurai hakama lower robes
      b.addPart(
        bodyGroup,
        geoPool.get('kingHakama', () => new THREE.CylinderGeometry(0.2, 0.32, 0.42, 12)),
        b.mDark,
        { pos: [0, 0.32, 0] },
      );
      // Armored samurai cuirass (dō) + gold sash
      b.addPart(
        bodyGroup,
        geoPool.get('kingArmor', () => new THREE.CylinderGeometry(0.21, 0.23, 0.36, 12)),
        b.mPrimary,
        { pos: [0, 0.62, 0] },
      );
      b.addPart(
        bodyGroup,
        geoPool.get('kingObi', () => new THREE.CylinderGeometry(0.235, 0.24, 0.09, 12)),
        b.mMetal,
        { pos: [0, 0.49, 0] },
      );
      // Chest crest medallion
      b.addPart(
        bodyGroup,
        geoPool.get('kingCrest', () => new THREE.OctahedronGeometry(0.068, 0)),
        b.mGlow,
        { pos: [0, 0.68, 0.22], outline: false },
      );

      // Regal billowing samurai cape behind shoulders (iconic silhouette!)
      const capePivot = new THREE.Group();
      capePivot.position.set(0, 0.77, -0.17);
      b.addPart(
        capePivot,
        geoPool.get('kingCape', () => new THREE.CylinderGeometry(0.2, 0.42, 0.68, 12, 1, false, Math.PI * 0.68, Math.PI * 0.64)),
        b.mSecondary,
        { pos: [0, -0.32, -0.05], rot: [0.22, 0, 0] },
      );
      bodyGroup.add(capePivot);
      capeMesh = capePivot;

      // Armored arms with layered sode shoulder plates
      leftArm.position.set(-0.27, 0.72, 0);
      rightArm.position.set(0.27, 0.72, 0);
      bodyGroup.add(leftArm, rightArm);

      const sodeGeo = geoPool.get('sode', () => new THREE.BoxGeometry(0.14, 0.22, 0.2));
      b.addPart(leftArm, sodeGeo, b.mSecondary, { pos: [-0.04, 0.0, 0], rot: [0, 0, 0.25] });
      b.addPart(leftArm, gArm(), b.mDark, { pos: [0, -0.12, 0.02], rot: [0.2, 0, 0.2] });
      b.addPart(leftArm, gHand(), b.mSkin, { pos: [-0.03, -0.23, 0.06] });

      b.addPart(rightArm, sodeGeo, b.mSecondary, { pos: [0.04, 0.0, 0], rot: [0, 0, -0.25] });
      b.addPart(rightArm, gArm(), b.mDark, { pos: [0, -0.12, 0.02], rot: [0.2, 0, -0.2] });
      b.addPart(rightArm, gHand(), b.mSkin, { pos: [0.03, -0.23, 0.06] });

      // Gleaming Katana held upright at ready stance
      const katana = new THREE.Group();
      katana.position.set(0.08, -0.2, 0.14);
      katana.rotation.set(0.24, 0, -0.12);
      b.addPart(
        katana,
        geoPool.get('katBlade', () => new THREE.BoxGeometry(0.036, 0.76, 0.018)),
        b.mPrimary,
        { pos: [0, 0.44, 0] },
      );
      b.addPart(
        katana,
        geoPool.get('katEdge', () => new THREE.BoxGeometry(0.015, 0.74, 0.022)),
        b.mGlow,
        { pos: [0.012, 0.44, 0], outline: false },
      );
      b.addPart(
        katana,
        geoPool.get('katTsuba', () => new THREE.CylinderGeometry(0.072, 0.072, 0.024, 12)),
        b.mMetal,
        { pos: [0, 0.06, 0] },
      );
      b.addPart(
        katana,
        geoPool.get('katHilt', () => new THREE.CylinderGeometry(0.026, 0.026, 0.18, 8)),
        b.mDark,
        { pos: [0, -0.05, 0] },
      );
      rightArm.add(katana);

      // Chibi head + iconic Kabuto Samurai Helmet with sweeping Crescent Crest (Maedate)!
      buildChibiHead(1.06, 1.0);
      // Kabuto dome
      b.addPart(
        headGroup,
        geoPool.get('kabutoDome', () => new THREE.SphereGeometry(0.315, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54)),
        b.mDark,
        { pos: [0, 0.04, 0] },
      );
      // Flared shikoro neck guard brim
      b.addPart(
        headGroup,
        geoPool.get('kabutoBrim', () => new THREE.CylinderGeometry(0.29, 0.39, 0.16, 16, 1, false, Math.PI * 0.55, Math.PI * 1.9)),
        b.mSecondary,
        { pos: [0, -0.02, -0.03] },
      );
      // Sweeping golden/cyan Kabuto Crescent Horns (Maedate) — tallest crown on the board!
      const crestGroup = new THREE.Group();
      crestGroup.position.set(0, 0.25, 0.24);
      const hornGeo = geoPool.get('kabutoHorn', () => new THREE.ConeGeometry(0.055, 0.44, 8));
      b.addPart(crestGroup, hornGeo, b.mMetal, { pos: [-0.15, 0.16, 0], rot: [0.1, 0, 0.62] });
      b.addPart(crestGroup, hornGeo, b.mMetal, { pos: [0.15, 0.16, 0], rot: [0.1, 0, -0.62] });
      b.addPart(
        crestGroup,
        geoPool.get('kabutoSun', () => new THREE.SphereGeometry(0.075, 12, 10)),
        b.mGlow,
        { pos: [0, 0.05, 0.02], outline: false },
      );
      headGroup.add(crestGroup);
    }

    return {
      bodyGroup,
      headGroup,
      leftArm,
      rightArm,
      extras,
      orbitGroup,
      capeMesh,
      earLeft,
      earRight,
      tails,
      faceMat,
      mechaFace,
      shadowMeshes: b.shadowMeshes,
      materials: b.materials,
    };
  }

  function create(piece: Piece, square: Square, shadowsEnabled: boolean): InternalPieceRig {
    const root = new THREE.Group();
    root.name = `Rig_${piece.color}_${piece.type}_${square}`;
    root.rotation.y = defaultFacingYaw(piece.color);

    const animGroup = new THREE.Group();
    root.add(animGroup);

    const uniforms = createRigShaderUniforms(piece.color);
    const parts = buildRigParts(piece.type, piece.color, uniforms, shadowsEnabled);
    animGroup.add(parts.bodyGroup);

    // Phase offset so pieces don't breathe in eerie lockstep
    const phase = (square.charCodeAt(0) * 1.73 + Number(square[1]) * 2.41) % (Math.PI * 2);

    let currentPose: PiecePose = 'idle';
    let poseTime = 0;
    let poseResolve: (() => void) | null = null;
    let currentExpr: FaceExpression = 'happy';
    let faintHold = false;
    let victoryResolved = false;

    const baseHeadY = parts.headGroup.position.y;
    const baseLeftArmY = parts.leftArm.position.y;
    const baseRightArmY = parts.rightArm.position.y;
    let userAuraColor: THREE.ColorRepresentation | null = null;
    let userAuraIntensity = 0;
    let poseAuraBoost = 0;

    function applyExpression(expr: FaceExpression): void {
      if (currentExpr === expr) return;
      currentExpr = expr;
      parts.faceMat.map = faceAtlas.getFace(piece.color, expr, parts.mechaFace);
      parts.faceMat.needsUpdate = true;
    }

    function syncAura(): void {
      if (userAuraColor !== null && userAuraIntensity > 0) {
        uniforms.uAuraColor.value.set(userAuraColor);
        uniforms.uAuraIntensity.value = userAuraIntensity + poseAuraBoost;
      } else if (poseAuraBoost > 0) {
        uniforms.uAuraColor.value.set(PALETTES[piece.color].glow);
        uniforms.uAuraIntensity.value = poseAuraBoost;
      } else {
        uniforms.uAuraIntensity.value = 0;
      }
    }

    function resetPoseTransforms(): void {
      parts.bodyGroup.position.set(0, 0, 0);
      parts.bodyGroup.rotation.set(0, 0, 0);
      parts.bodyGroup.scale.set(1, 1, 1);
      parts.headGroup.position.y = baseHeadY;
      parts.headGroup.rotation.set(0, 0, 0);
      parts.leftArm.position.y = baseLeftArmY;
      parts.leftArm.rotation.set(0, 0, 0);
      parts.rightArm.position.y = baseRightArmY;
      parts.rightArm.rotation.set(0, 0, 0);
      poseAuraBoost = 0;
      syncAura();
    }

    function finishPendingPose(): void {
      if (poseResolve) {
        const r = poseResolve;
        poseResolve = null;
        r();
      }
    }

    function setPose(pose: PiecePose): Promise<void> {
      finishPendingPose();
      currentPose = pose;
      poseTime = 0;
      faintHold = false;
      victoryResolved = false;
      resetPoseTransforms();
      applyExpression(poseToExpression(pose));

      if (pose === 'idle' || pose === 'selected' || pose === 'worried') {
        if (pose === 'selected') {
          poseAuraBoost = 0.72;
          syncAura();
        }
        return Promise.resolve();
      }

      return new Promise<void>((resolve) => {
        poseResolve = resolve;
      });
    }

    function faceTowards(target: THREE.Vector3): void {
      const dx = target.x - root.position.x;
      const dz = target.z - root.position.z;
      if (dx * dx + dz * dz < 1e-6) return;
      root.rotation.y = Math.atan2(dx, dz);
    }

    function setAura(auraColor: THREE.ColorRepresentation | null, intensity = 1): void {
      userAuraColor = auraColor;
      userAuraIntensity = auraColor === null ? 0 : Math.max(0, intensity);
      syncAura();
    }

    function setDissolve(amount: number): void {
      uniforms.uDissolve.value = Math.max(0, Math.min(1, amount));
    }

    function updateExtras(t: number, amp: number): void {
      const tt = t + phase;
      if (parts.orbitGroup) {
        parts.orbitGroup.rotation.y = tt * (piece.type === 'q' ? 1.45 : 0.95) * amp;
        parts.orbitGroup.position.y = (piece.type === 'q' ? 0.85 : 0.68) + Math.sin(tt * 2.2) * 0.04 * amp;
      }
      if (parts.capeMesh) {
        parts.capeMesh.rotation.x = 0.08 + Math.sin(tt * 2.1) * 0.1 * amp;
      }
      if (parts.earLeft && parts.earRight) {
        const twitch = Math.pow(Math.max(0, Math.sin(tt * 1.7)), 10) * 0.22 * amp;
        parts.earLeft.rotation.z = 0.28 + twitch;
        parts.earRight.rotation.z = -0.28 - twitch * 0.6;
      }
      if (parts.tails) {
        parts.tails.forEach((tail, idx) => {
          tail.rotation.y = (idx - 1) * 0.58 + Math.sin(tt * 2.6 + idx * 0.9) * 0.14 * amp;
          tail.rotation.x = 0.32 + Math.cos(tt * 2.1 + idx) * 0.08 * amp;
        });
      }
      if (piece.type === 'p') {
        // Headband ribbons & scarf flutter
        parts.extras.forEach((ex, i) => {
          ex.rotation.x = Math.sin(tt * 3.8 + i * 1.2) * 0.16 * amp;
        });
      } else if (piece.type === 'n') {
        // Fox-fire wisp hovers gently
        const wisp = parts.extras[0];
        if (wisp) {
          wisp.position.y = 0.72 + Math.sin(tt * 3.1) * 0.08 * amp;
          wisp.rotation.y = tt * 2.0 * amp;
        }
      } else if (piece.type === 'q') {
        // Magical girl ribbons & crown float
        parts.extras.forEach((ex, i) => {
          if (i < 2) ex.rotation.x = Math.sin(tt * 3.0 + i) * 0.14 * amp;
        });
      }
    }

    function update(dt: number, t: number, reducedMotion: boolean): void {
      poseTime += dt;
      const amp = reducedMotion ? 0.2 : 1.0;
      const tt = t + phase;
      const bg = parts.bodyGroup;

      updateExtras(t, amp);

      if (currentPose === 'idle') {
        // Unique personality idle per piece type!
        if (piece.type === 'p') {
          // Ninja: bouncy alert shinobi stance + subtle kunai ready bob
          const bob = Math.abs(Math.sin(tt * 3.0)) * 0.035 * amp;
          bg.position.y = bob;
          bg.scale.set(1 + bob * 0.4, 1 - bob * 0.3, 1 + bob * 0.4);
          parts.rightArm.rotation.x = -0.2 + Math.sin(tt * 3.0) * 0.15 * amp;
          parts.leftArm.rotation.x = 0.15 - Math.sin(tt * 3.0) * 0.1 * amp;
        } else if (piece.type === 'n') {
          // Kitsune: playful agile sway + head tilt
          bg.position.y = Math.sin(tt * 2.5) * 0.028 * amp;
          parts.headGroup.rotation.z = Math.sin(tt * 1.6) * 0.09 * amp;
          parts.rightArm.rotation.x = Math.sin(tt * 2.5) * 0.1 * amp;
        } else if (piece.type === 'b') {
          // Shrine-maiden: serene ethereal float
          bg.position.y = 0.02 + Math.sin(tt * 1.9) * 0.04 * amp;
          bg.rotation.z = Math.sin(tt * 1.2) * 0.03 * amp;
          parts.rightArm.rotation.x = Math.sin(tt * 1.9) * 0.07 * amp;
        } else if (piece.type === 'r') {
          // Mecha rook: steady hydraulic breath + radar head scan
          const breath = Math.sin(tt * 2.2) * 0.025 * amp;
          bg.scale.set(1 + breath * 0.6, 1 - breath * 0.5, 1 + breath * 0.6);
          parts.headGroup.rotation.y = Math.sin(tt * 0.9) * 0.18 * amp;
        } else if (piece.type === 'q') {
          // Magical girl: airy buoyant float + cheerful wand sway
          bg.position.y = 0.04 + Math.sin(tt * 2.4) * 0.055 * amp;
          parts.headGroup.rotation.z = Math.sin(tt * 2.0) * 0.07 * amp;
          parts.rightArm.rotation.z = -0.15 + Math.sin(tt * 2.4) * 0.14 * amp;
        } else if (piece.type === 'k') {
          // Samurai king: dignified commanding breath
          bg.position.y = Math.sin(tt * 1.5) * 0.02 * amp;
          parts.headGroup.rotation.y = Math.sin(tt * 0.7) * 0.08 * amp;
          parts.rightArm.rotation.x = Math.sin(tt * 1.5) * 0.05 * amp;
        }
      } else if (currentPose === 'selected') {
        // Excited hop + pulsing aura!
        const cycle = (poseTime * 3.8) % 1;
        const hop = Math.sin(cycle * Math.PI) * 0.22 * amp;
        const squash = cycle < 0.12 ? 1 - cycle * 1.2 * amp : 1 + Math.sin(cycle * Math.PI) * 0.1 * amp;
        bg.position.y = hop;
        bg.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
        parts.leftArm.rotation.z = 0.45 * amp + Math.sin(poseTime * 8) * 0.15 * amp;
        parts.rightArm.rotation.z = -0.45 * amp - Math.sin(poseTime * 8) * 0.15 * amp;
        poseAuraBoost = 0.55 + Math.sin(poseTime * 6.5) * 0.25;
        syncAura();
      } else if (currentPose === 'worried') {
        // Nervous shivering + trembling head + flailing arms
        const sh = reducedMotion ? 0.008 : 0.036;
        bg.position.x = Math.sin(poseTime * 46) * sh;
        bg.position.z = Math.cos(poseTime * 38) * sh * 0.6;
        bg.position.y = Math.abs(Math.sin(poseTime * 14)) * 0.035 * amp;
        parts.headGroup.rotation.z = Math.sin(poseTime * 22) * 0.12 * amp;
        parts.leftArm.rotation.x = -0.7 + Math.sin(poseTime * 20) * 0.25 * amp;
        parts.rightArm.rotation.x = -0.7 - Math.sin(poseTime * 20) * 0.25 * amp;
      } else if (currentPose === 'attack') {
        // One-shot wind-up + forward lunge along +Z + recovery (~0.52s)
        const dur = reducedMotion ? 0.28 : 0.52;
        const p = Math.min(1, poseTime / dur);
        if (p < 0.38) {
          // Wind-up crouch & pull back
          const k = p / 0.38;
          bg.position.z = -0.22 * k * amp;
          bg.position.y = -0.04 * k * amp;
          bg.rotation.x = -0.22 * k * amp;
          bg.scale.set(1 + 0.12 * k * amp, 1 - 0.14 * k * amp, 1 + 0.12 * k * amp);
          parts.rightArm.rotation.x = -1.65 * k;
          parts.leftArm.rotation.x = 0.5 * k;
        } else if (p < 0.68) {
          // Explosive forward lunge strike!
          const k = (p - 0.38) / 0.3;
          const easeOut = 1 - (1 - k) * (1 - k);
          bg.position.z = (-0.22 + 0.72 * easeOut) * amp;
          bg.position.y = Math.sin(k * Math.PI) * 0.18 * amp;
          bg.rotation.x = (-0.22 + 0.56 * easeOut) * amp;
          bg.scale.set(1 - 0.1 * easeOut * amp, 1 + 0.14 * easeOut * amp, 1 + 0.16 * easeOut * amp);
          parts.rightArm.rotation.x = -1.65 + 2.45 * easeOut;
          parts.leftArm.rotation.x = 0.5 - 0.9 * easeOut;
        } else {
          // Smooth recovery to neutral
          const k = (p - 0.68) / 0.32;
          const inv = 1 - k;
          bg.position.z = 0.5 * inv * amp;
          bg.position.y = 0;
          bg.rotation.x = 0.34 * inv * amp;
          bg.scale.set(1 - 0.1 * inv * amp, 1 + 0.14 * inv * amp, 1 + 0.16 * inv * amp);
          parts.rightArm.rotation.x = 0.8 * inv;
          parts.leftArm.rotation.x = -0.4 * inv;
        }
        if (p >= 1) {
          resetPoseTransforms();
          currentPose = 'idle';
          applyExpression('happy');
          finishPendingPose();
        }
      } else if (currentPose === 'hit') {
        // One-shot recoil / flinch (~0.38s)
        const dur = reducedMotion ? 0.2 : 0.38;
        const p = Math.min(1, poseTime / dur);
        const env = Math.sin(p * Math.PI);
        bg.position.z = -0.26 * env * amp;
        bg.position.y = 0.1 * env * amp;
        bg.rotation.x = -0.42 * env * amp;
        bg.rotation.z = Math.sin(p * Math.PI * 5) * 0.14 * env * amp;
        bg.scale.set(1 + 0.16 * env * amp, 1 - 0.18 * env * amp, 1 + 0.16 * env * amp);
        parts.leftArm.rotation.z = 0.9 * env;
        parts.rightArm.rotation.z = -0.9 * env;
        if (p >= 1) {
          resetPoseTransforms();
          currentPose = 'idle';
          applyExpression('happy');
          finishPendingPose();
        }
      } else if (currentPose === 'faint') {
        // One-shot dramatic collapse that HOLDS its KO end pose!
        const dur = reducedMotion ? 0.3 : 0.65;
        const p = Math.min(1, poseTime / dur);
        if (!faintHold) {
          if (p < 0.3) {
            // Dizzy stagger upward
            const k = p / 0.3;
            bg.position.y = Math.sin(k * Math.PI) * 0.16 * amp;
            bg.rotation.z = Math.sin(k * Math.PI * 3) * 0.25 * amp;
            bg.rotation.x = -0.2 * k;
          } else {
            // Topple backward/sideways with bounce
            const k = (p - 0.3) / 0.7;
            const bounce = k < 0.8 ? (k / 0.8) * (k / 0.8) : 1 - Math.sin(((k - 0.8) / 0.2) * Math.PI) * 0.08;
            bg.rotation.x = -0.2 - bounce * (Math.PI * 0.44);
            bg.rotation.z = bounce * 0.28;
            bg.position.y = 0.14 * (1 - bounce) + 0.12 * bounce;
            bg.position.z = -0.18 * bounce;
          }
          parts.leftArm.rotation.z = 1.1 * p;
          parts.rightArm.rotation.z = -1.1 * p;
          if (p >= 1) {
            faintHold = true;
            finishPendingPose();
          }
        }
      } else if (currentPose === 'victory') {
        // Joyful cheer jumps — resolves after first cheer (~0.82s), then keeps happily cheering!
        const firstDur = reducedMotion ? 0.35 : 0.82;
        const cycle = (poseTime * 2.4) % 1;
        const hop = Math.sin(cycle * Math.PI) * 0.32 * amp;
        bg.position.y = hop;
        bg.rotation.y = Math.sin(poseTime * 3.2) * 0.22 * amp;
        const stretch = 1 + Math.sin(cycle * Math.PI) * 0.12 * amp;
        bg.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
        parts.leftArm.rotation.z = 1.25 + Math.sin(poseTime * 10) * 0.2 * amp;
        parts.rightArm.rotation.z = -1.25 - Math.sin(poseTime * 10) * 0.2 * amp;
        parts.leftArm.rotation.x = -0.35;
        parts.rightArm.rotation.x = -0.35;
        if (!victoryResolved && poseTime >= firstDur) {
          victoryResolved = true;
          finishPendingPose();
        }
      }
    }

    function setShadows(enabled: boolean): void {
      for (const m of parts.shadowMeshes) {
        m.castShadow = enabled;
        m.receiveShadow = enabled;
      }
    }

    function dispose(): void {
      finishPendingPose();
      root.removeFromParent();
      for (const m of parts.materials) m.dispose();
    }

    const rig: InternalPieceRig = {
      root,
      animGroup,
      type: piece.type,
      color: piece.color,
      square,
      setPose,
      faceTowards,
      setAura,
      setDissolve,
      update,
      setShadows,
      dispose,
    };

    // Tag root & meshes for piece-to-square raycast picking
    root.userData.rig = rig;
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && !obj.userData.isOutline) {
        obj.userData.rig = rig;
      }
    });

    return rig;
  }

  return {
    create,
    dispose() {
      geoPool.dispose();
    },
  };
}
