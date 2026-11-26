import * as THREE from 'three';
import type { Color, Piece, PiecePose, PieceType, Square } from '../contracts';
import type { FaceAtlas, FaceExpression } from './faces';
import { poseToExpression } from './faces';
import {
  PALETTES,
  createAnimeToonMaterial,
  createClanMonTexture,
  createOutlineMaterial,
  createRigShaderUniforms,
  defaultFacingYaw,
  type RigShaderUniforms,
  type SidePalette,
} from './palette';

export interface InternalPieceRig {
  readonly root: THREE.Group;
  readonly animGroup: THREE.Group;
  readonly weaponTip: THREE.Object3D | null;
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
  leftLeg?: THREE.Group;
  rightLeg?: THREE.Group;
  weaponGroup: THREE.Group;
  weaponTip: THREE.Object3D;
  weaponBasePos: THREE.Vector3;
  weaponBaseRot: THREE.Euler;
  offhandGroup?: THREE.Group;
  horseLegs?: THREE.Group[];
  horseTail?: THREE.Object3D;
  horseHead?: THREE.Object3D;
  archerGroup?: THREE.Group;
  archerArrow?: THREE.Object3D;
  sashimonoFlag?: THREE.Object3D;
  capeMesh?: THREE.Object3D;
  extras: THREE.Object3D[];
  faceMat: THREE.MeshToonMaterial;
  shadowMeshes: THREE.Mesh[];
  materials: THREE.Material[];
}

const LOOPING_POSES = new Set<PiecePose>([
  'idle',
  'selected',
  'worried',
  'guard',
  'charge',
  'cower',
  'menace',
]);

export function createPieceFactory(
  gradientMap: THREE.DataTexture,
  faceAtlas: FaceAtlas,
): PieceFactory {
  const geoPool = new GeometryPool();

  // Shared clan mon textures (disposed with factory)
  const monFlagTex: Record<Color, THREE.Texture> = {
    w: createClanMonTexture('w', 'flag'),
    b: createClanMonTexture('b', 'flag'),
  };
  const monEmblemTex: Record<Color, THREE.Texture> = {
    w: createClanMonTexture('w', 'emblem'),
    b: createClanMonTexture('b', 'emblem'),
  };

  // Common cached geometries
  const gPedestal = () => geoPool.get('ped', () => new THREE.CylinderGeometry(0.38, 0.42, 0.085, 20));
  const gPedRing = () => geoPool.get('pedRing', () => new THREE.TorusGeometry(0.39, 0.024, 8, 24));
  const gHead = () => geoPool.get('head', () => new THREE.SphereGeometry(0.255, 18, 14));
  const gFacePatch = () =>
    geoPool.get(
      'facePatch',
      () =>
        new THREE.SphereGeometry(
          0.261,
          16,
          12,
          Math.PI * 0.14,
          Math.PI * 0.72,
          Math.PI * 0.25,
          Math.PI * 0.52,
        ),
    );
  const gArm = () => geoPool.get('arm', () => new THREE.CapsuleGeometry(0.062, 0.13, 6, 10));
  const gHand = () => geoPool.get('hand', () => new THREE.SphereGeometry(0.062, 10, 8));
  const gLeg = () => geoPool.get('leg', () => new THREE.CapsuleGeometry(0.06, 0.11, 5, 8));
  const gFoot = () => geoPool.get('foot', () => new THREE.BoxGeometry(0.11, 0.07, 0.16));
  const gHairCap = () =>
    geoPool.get('hairCap', () => new THREE.SphereGeometry(0.276, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56));
  const gBang = () => geoPool.get('bang', () => new THREE.ConeGeometry(0.075, 0.16, 6));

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
      extra?: Partial<{
        map: THREE.Texture | null;
        transparent: boolean;
        opacity: number;
        side: THREE.Side;
        depthWrite: boolean;
      }>,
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
    const mMetal = toon(pal.metal, pal.metal, 0.2);
    const mDark = toon(pal.dark);
    const mSteel = toon(pal.steel, pal.steel, 0.16);
    const mWood = toon(pal.wood);
    const mHorse = toon(pal.horse);
    const mHair = toon(pal.hair);
    const mSkin = toon(pal.skin);
    const mGlow = toon(pal.glow, pal.glow, 1.15);
    const mPed = toon(pal.pedestalBase);
    const mPedRing = toon(pal.pedestalRing, pal.pedestalRing, 0.3);
    const mFlag = toon(0xffffff, 0x000000, 0, {
      map: monFlagTex[color],
      side: THREE.DoubleSide,
    });
    const mEmblem = toon(0xffffff, 0x000000, 0, {
      map: monEmblemTex[color],
      side: THREE.DoubleSide,
    });
    const mOutline = createOutlineMaterial(pal.outline, uniforms, 0.02);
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
      mSteel,
      mWood,
      mHorse,
      mHair,
      mSkin,
      mGlow,
      mPed,
      mPedRing,
      mFlag,
      mEmblem,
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
    bodyGroup.name = `Samurai_${color}_${type}`;

    // Lacquered pedestal base disc
    b.addPart(bodyGroup, gPedestal(), b.mPed, { pos: [0, 0.042, 0], outline: false });
    b.addPart(bodyGroup, gPedRing(), b.mPedRing, {
      pos: [0, 0.086, 0],
      rot: [Math.PI / 2, 0, 0],
      outline: false,
      castShadow: false,
    });

    const headGroup = new THREE.Group();
    const leftArm = new THREE.Group();
    const rightArm = new THREE.Group();
    let leftLeg: THREE.Group | undefined;
    let rightLeg: THREE.Group | undefined;
    const weaponGroup = new THREE.Group();
    const weaponTip = new THREE.Object3D();
    weaponTip.name = 'weaponTip';
    let offhandGroup: THREE.Group | undefined;
    let horseLegs: THREE.Group[] | undefined;
    let horseTail: THREE.Object3D | undefined;
    let horseHead: THREE.Object3D | undefined;
    let archerGroup: THREE.Group | undefined;
    let archerArrow: THREE.Object3D | undefined;
    let sashimonoFlag: THREE.Object3D | undefined;
    let capeMesh: THREE.Object3D | undefined;
    const extras: THREE.Object3D[] = [];

    const faceMat = createAnimeToonMaterial(gradientMap, uniforms, {
      color: 0xffffff,
      map: faceAtlas.getFace(color, 'happy', false),
      transparent: true,
      depthWrite: false,
    });
    b.materials.push(faceMat);

    // Helper: chibi head with anime face & hair
    const buildChibiHead = (parent: THREE.Object3D, y: number, z = 0, headScale = 1, withBangs = true) => {
      headGroup.position.set(0, y, z);
      headGroup.scale.setScalar(headScale);
      parent.add(headGroup);

      b.addPart(headGroup, gHead(), b.mSkin);
      const faceMesh = new THREE.Mesh(gFacePatch(), faceMat);
      faceMesh.castShadow = false;
      faceMesh.receiveShadow = false;
      headGroup.add(faceMesh);

      b.addPart(headGroup, gHairCap(), b.mHair, { pos: [0, 0.02, -0.02], rot: [-0.18, 0, 0] });
      b.addPart(
        headGroup,
        geoPool.get('backHair', () => new THREE.SphereGeometry(0.245, 14, 10)),
        b.mHair,
        { pos: [0, -0.02, -0.07], scale: [1.0, 0.95, 0.88] },
      );

      if (withBangs) {
        for (const [bx, bz, rz] of [
          [-0.13, 0.2, 0.28],
          [0, 0.22, 0.0],
          [0.13, 0.2, -0.28],
        ] as [number, number, number][]) {
          b.addPart(headGroup, gBang(), b.mHair, {
            pos: [bx, 0.13, bz],
            rot: [Math.PI + 0.35, 0, rz],
          });
        }
      }
    };

    // Helper: articulated samurai legs
    const addLegs = (hipY = 0.23, spread = 0.11, mat: THREE.Material = b.mDark) => {
      leftLeg = new THREE.Group();
      rightLeg = new THREE.Group();
      leftLeg.position.set(-spread, hipY, 0);
      rightLeg.position.set(spread, hipY, 0);
      bodyGroup.add(leftLeg, rightLeg);

      for (const leg of [leftLeg, rightLeg]) {
        b.addPart(leg, gLeg(), mat, { pos: [0, -0.06, 0] });
        b.addPart(leg, gFoot(), b.mDark, { pos: [0, -0.14, 0.03] });
      }
    };

    // Helper: articulated arms with optional shoulder sode plates
    const addArms = (
      parent: THREE.Object3D,
      shoulderY: number,
      spread: number,
      mat: THREE.Material,
      z = 0,
      withSode = false,
      sodeMat: THREE.Material = b.mPrimary,
    ) => {
      leftArm.position.set(-spread, shoulderY, z);
      rightArm.position.set(spread, shoulderY, z);
      parent.add(leftArm, rightArm);

      if (withSode) {
        const sodeGeo = geoPool.get('sodePlate', () => new THREE.BoxGeometry(0.12, 0.18, 0.17));
        b.addPart(leftArm, sodeGeo, sodeMat, { pos: [-0.04, 0.01, 0], rot: [0, 0, 0.26] });
        b.addPart(rightArm, sodeGeo, sodeMat, { pos: [0.04, 0.01, 0], rot: [0, 0, -0.26] });
      }

      b.addPart(leftArm, gArm(), mat, { pos: [0, -0.09, 0.02], rot: [0.22, 0, 0.2] });
      b.addPart(leftArm, gHand(), b.mSkin, { pos: [-0.025, -0.19, 0.06] });

      b.addPart(rightArm, gArm(), mat, { pos: [0, -0.09, 0.02], rot: [0.22, 0, -0.2] });
      b.addPart(rightArm, gHand(), b.mSkin, { pos: [0.025, -0.19, 0.06] });
    };

    // Helper: small sashimono back-flag with clan mon (for pawns & knights)
    const addSashimono = (parent: THREE.Object3D, x: number, y: number, z: number, scale = 1) => {
      const poleGroup = new THREE.Group();
      poleGroup.position.set(x, y, z);
      poleGroup.scale.setScalar(scale);
      // Vertical bamboo pole
      b.addPart(
        poleGroup,
        geoPool.get('sashPole', () => new THREE.CylinderGeometry(0.014, 0.016, 0.86, 6)),
        b.mWood,
        { pos: [0, 0.36, 0], outline: false },
      );
      // Horizontal top crossbar
      b.addPart(
        poleGroup,
        geoPool.get('sashBar', () => new THREE.CylinderGeometry(0.011, 0.011, 0.26, 6)),
        b.mWood,
        { pos: [0, 0.77, -0.13], rot: [Math.PI / 2, 0, 0], outline: false },
      );
      // Rectangular clan mon flag cloth (oriented along Z so readable from front/side/angle)
      const clothPivot = new THREE.Group();
      clothPivot.position.set(0, 0.56, -0.02);
      b.addPart(
        clothPivot,
        geoPool.get('sashCloth', () => new THREE.BoxGeometry(0.016, 0.42, 0.26)),
        b.mFlag,
        { pos: [0, 0, -0.12], outline: false },
      );
      poleGroup.add(clothPivot);
      parent.add(poleGroup);
      sashimonoFlag = clothPivot;
    };

    // Helper: build curved katana inside weaponGroup
    const buildKatanaWeapon = (length = 0.74) => {
      // Wrapped hilt (tsuka)
      b.addPart(
        weaponGroup,
        geoPool.get('katHilt', () => new THREE.CylinderGeometry(0.024, 0.024, 0.18, 8)),
        b.mDark,
        { pos: [0, -0.05, 0] },
      );
      // Pommel cap (kashira)
      b.addPart(
        weaponGroup,
        geoPool.get('katPommel', () => new THREE.SphereGeometry(0.028, 8, 6)),
        b.mMetal,
        { pos: [0, -0.145, 0], outline: false },
      );
      // Guard (tsuba)
      b.addPart(
        weaponGroup,
        geoPool.get('katTsuba', () => new THREE.CylinderGeometry(0.065, 0.065, 0.022, 12)),
        b.mMetal,
        { pos: [0, 0.05, 0] },
      );
      // Curved steel blade (lower + upper gently angled segment for samurai curve)
      const lowerLen = length * 0.55;
      const upperLen = length * 0.45;
      b.addPart(
        weaponGroup,
        geoPool.get(`katLow_${length}`, () => new THREE.BoxGeometry(0.022, lowerLen, 0.044)),
        b.mSteel,
        { pos: [0, 0.06 + lowerLen * 0.5, 0] },
      );
      b.addPart(
        weaponGroup,
        geoPool.get(`katUp_${length}`, () => new THREE.BoxGeometry(0.018, upperLen, 0.036)),
        b.mSteel,
        { pos: [0, 0.06 + lowerLen + upperLen * 0.46, 0.028], rot: [0.14, 0, 0] },
      );
      // Pointed kissaki tip
      b.addPart(
        weaponGroup,
        geoPool.get('katTipGeo', () => new THREE.ConeGeometry(0.022, 0.09, 4)),
        b.mSteel,
        { pos: [0, 0.06 + length + 0.03, 0.062], rot: [0.18, 0, 0] },
      );
      weaponTip.position.set(0, 0.06 + length + 0.08, 0.072);
      weaponGroup.add(weaponTip);
    };

    // Helper: build naginata polearm inside weaponGroup
    const buildNaginataWeapon = (shaftLen = 0.86, bladeLen = 0.36, ornate = false) => {
      b.addPart(
        weaponGroup,
        geoPool.get(`nagShaft_${shaftLen}`, () => new THREE.CylinderGeometry(0.022, 0.026, shaftLen, 8)),
        b.mWood,
        { pos: [0, shaftLen * 0.32, 0] },
      );
      // Metal collar & tassel at base of blade
      const collarY = shaftLen * 0.82;
      b.addPart(
        weaponGroup,
        geoPool.get('nagCollar', () => new THREE.CylinderGeometry(0.036, 0.032, 0.07, 8)),
        b.mMetal,
        { pos: [0, collarY, 0] },
      );
      if (ornate) {
        b.addPart(
          weaponGroup,
          geoPool.get('nagTassel', () => new THREE.ConeGeometry(0.048, 0.14, 7)),
          b.mPrimary,
          { pos: [0, collarY - 0.07, -0.03], rot: [-0.3, 0, 0] },
        );
      }
      // Sweeping curved naginata glaive blade
      b.addPart(
        weaponGroup,
        geoPool.get(`nagBlade_${bladeLen}`, () => new THREE.BoxGeometry(0.022, bladeLen * 0.72, 0.068)),
        b.mSteel,
        { pos: [0, collarY + bladeLen * 0.36, 0.015], rot: [0.08, 0, 0] },
      );
      b.addPart(
        weaponGroup,
        geoPool.get('nagBladeTip', () => new THREE.ConeGeometry(0.038, 0.16, 4)),
        b.mSteel,
        { pos: [0, collarY + bladeLen * 0.82, 0.045], rot: [0.24, 0, 0] },
      );
      weaponTip.position.set(0, collarY + bladeLen * 0.98, 0.068);
      weaponGroup.add(weaponTip);
    };

    // ═══════════════════ 1. PAWN — Ashigaru Spearman ═══════════════════
    if (type === 'p') {
      addLegs(0.24, 0.1, b.mDark);

      // Ashigaru lamellar cuirass (do) + pleated skirt tassets
      b.addPart(
        bodyGroup,
        geoPool.get('ashSkirt', () => new THREE.CylinderGeometry(0.17, 0.23, 0.16, 12)),
        b.mDark,
        { pos: [0, 0.27, 0] },
      );
      b.addPart(
        bodyGroup,
        geoPool.get('ashTorso', () => new THREE.CylinderGeometry(0.16, 0.19, 0.26, 12)),
        b.mPrimary,
        { pos: [0, 0.44, 0] },
      );
      // Gold/silver trim waist obi
      b.addPart(
        bodyGroup,
        geoPool.get('ashObi', () => new THREE.CylinderGeometry(0.195, 0.2, 0.065, 12)),
        b.mMetal,
        { pos: [0, 0.33, 0] },
      );
      // Neck guard collar
      b.addPart(
        bodyGroup,
        geoPool.get('ashCollar', () => new THREE.TorusGeometry(0.15, 0.038, 8, 16)),
        b.mDark,
        { pos: [0, 0.57, 0], rot: [Math.PI / 2, 0, 0] },
      );

      // Small sashimono back-flag with clan mon!
      addSashimono(bodyGroup, -0.08, 0.44, -0.2, 0.92);

      addArms(bodyGroup, 0.52, 0.21, b.mDark, 0, true, b.mPrimary);

      // Yari spear in right hand
      weaponGroup.position.set(0.05, -0.18, 0.12);
      weaponGroup.rotation.set(0.22, 0, -0.08);
      b.addPart(
        weaponGroup,
        geoPool.get('yariShaft', () => new THREE.CylinderGeometry(0.02, 0.022, 1.04, 8)),
        b.mWood,
        { pos: [0, 0.36, 0] },
      );
      b.addPart(
        weaponGroup,
        geoPool.get('yariCross', () => new THREE.BoxGeometry(0.14, 0.03, 0.035)),
        b.mMetal,
        { pos: [0, 0.87, 0] },
      );
      b.addPart(
        weaponGroup,
        geoPool.get('yariTip', () => new THREE.ConeGeometry(0.048, 0.26, 4)),
        b.mSteel,
        { pos: [0, 1.01, 0] },
      );
      weaponTip.position.set(0, 1.15, 0);
      weaponGroup.add(weaponTip);
      rightArm.add(weaponGroup);

      // Chibi head + wide iconic conical Jingasa war hat!
      buildChibiHead(bodyGroup, 0.78, 0, 0.92, true);
      b.addPart(
        headGroup,
        geoPool.get('jingasa', () => new THREE.ConeGeometry(0.42, 0.2, 18)),
        b.mPrimary,
        { pos: [0, 0.24, 0] },
      );
      b.addPart(
        headGroup,
        geoPool.get('jingasaRim', () => new THREE.TorusGeometry(0.415, 0.022, 8, 22)),
        b.mMetal,
        { pos: [0, 0.145, 0], rot: [Math.PI / 2, 0, 0] },
      );
      // Front clan mon emblem medallion on the jingasa hat
      b.addPart(
        headGroup,
        geoPool.get('jingasaMon', () => new THREE.CylinderGeometry(0.075, 0.075, 0.018, 14)),
        b.mEmblem,
        { pos: [0, 0.23, 0.22], rot: [1.1, 0, 0], outline: false },
      );
    }

    // ═══════════════════ 2. KNIGHT — Mounted Samurai on Chibi Warhorse ═══════════════════
    else if (type === 'n') {
      // Plump chibi warhorse torso (elongated along Z for unmistakable horse silhouette!)
      b.addPart(
        bodyGroup,
        geoPool.get('horseBody', () => new THREE.CapsuleGeometry(0.19, 0.34, 8, 14)),
        b.mHorse,
        { pos: [0, 0.37, 0.02], rot: [Math.PI / 2, 0, 0] },
      );
      // Clan-colored horse barding / caparison saddlecloth with gold/silver trim
      b.addPart(
        bodyGroup,
        geoPool.get('horseBarding', () => new THREE.BoxGeometry(0.41, 0.2, 0.38)),
        b.mPrimary,
        { pos: [0, 0.37, -0.02] },
      );
      b.addPart(
        bodyGroup,
        geoPool.get('horseTrim', () => new THREE.BoxGeometry(0.425, 0.04, 0.4)),
        b.mMetal,
        { pos: [0, 0.275, -0.02], outline: false },
      );
      // Saddle pommel
      b.addPart(
        bodyGroup,
        geoPool.get('saddle', () => new THREE.BoxGeometry(0.24, 0.07, 0.22)),
        b.mDark,
        { pos: [0, 0.54, -0.04] },
      );

      // 4 articulated chibi warhorse legs
      horseLegs = [];
      const hLegGeo = geoPool.get('horseLeg', () => new THREE.CylinderGeometry(0.052, 0.044, 0.24, 8));
      const hoofGeo = geoPool.get('horseHoof', () => new THREE.CylinderGeometry(0.046, 0.052, 0.06, 8));
      for (const [lx, lz] of [
        [-0.12, 0.18],
        [0.12, 0.18],
        [-0.12, -0.17],
        [0.12, -0.17],
      ] as [number, number][]) {
        const leg = new THREE.Group();
        leg.position.set(lx, 0.3, lz);
        b.addPart(leg, hLegGeo, b.mHorse, { pos: [0, -0.1, 0] });
        b.addPart(leg, hoofGeo, b.mDark, { pos: [0, -0.22, 0] });
        bodyGroup.add(leg);
        horseLegs.push(leg);
      }

      // Chibi warhorse neck, armored head, mane & pricked ears
      const hHead = new THREE.Group();
      hHead.position.set(0, 0.48, 0.25);
      // Muscular arched neck
      b.addPart(
        hHead,
        geoPool.get('horseNeck', () => new THREE.CylinderGeometry(0.11, 0.15, 0.26, 10)),
        b.mHorse,
        { pos: [0, 0.08, 0.04], rot: [0.45, 0, 0] },
      );
      // Armored neck breastplate (bamen)
      b.addPart(
        hHead,
        geoPool.get('horseChestArmor', () => new THREE.SphereGeometry(0.16, 10, 8)),
        b.mPrimary,
        { pos: [0, -0.04, 0.08], scale: [1.1, 0.9, 0.85] },
      );
      // Horse muzzle / head
      b.addPart(
        hHead,
        geoPool.get('horseSnout', () => new THREE.BoxGeometry(0.16, 0.16, 0.28)),
        b.mHorse,
        { pos: [0, 0.2, 0.16], rot: [0.32, 0, 0] },
      );
      // Armored chamfron brow plate in gold/silver
      b.addPart(
        hHead,
        geoPool.get('horseChamfron', () => new THREE.BoxGeometry(0.12, 0.05, 0.22)),
        b.mMetal,
        { pos: [0, 0.27, 0.16], rot: [0.32, 0, 0] },
      );
      // Pricked horse ears
      const hEarGeo = geoPool.get('horseEar', () => new THREE.ConeGeometry(0.036, 0.13, 6));
      for (const sx of [-1, 1]) {
        b.addPart(hHead, hEarGeo, b.mHorse, {
          pos: [sx * 0.065, 0.34, 0.06],
          rot: [-0.15, 0, -sx * 0.2],
        });
      }
      // Flowing spiky mane
      b.addPart(
        hHead,
        geoPool.get('horseMane', () => new THREE.BoxGeometry(0.06, 0.24, 0.1)),
        b.mDark,
        { pos: [0, 0.16, -0.04], rot: [0.42, 0, 0] },
      );
      bodyGroup.add(hHead);
      horseHead = hHead;

      // Flowing warhorse tail
      const tailPivot = new THREE.Group();
      tailPivot.position.set(0, 0.43, -0.32);
      b.addPart(
        tailPivot,
        geoPool.get('horseTail', () => new THREE.ConeGeometry(0.075, 0.32, 8)),
        b.mDark,
        { pos: [0, -0.1, -0.08], rot: [-0.55, 0, 0] },
      );
      bodyGroup.add(tailPivot);
      horseTail = tailPivot;

      // Mounted Chibi Samurai Rider perched in the saddle!
      const riderY = 0.56;
      b.addPart(
        bodyGroup,
        geoPool.get('riderTorso', () => new THREE.CylinderGeometry(0.14, 0.17, 0.26, 12)),
        b.mPrimary,
        { pos: [0, riderY + 0.12, -0.04] },
      );
      b.addPart(
        bodyGroup,
        geoPool.get('riderBelt', () => new THREE.CylinderGeometry(0.175, 0.18, 0.055, 12)),
        b.mMetal,
        { pos: [0, riderY + 0.04, -0.04] },
      );

      // Small sashimono back-flag with clan mon behind the mounted samurai!
      addSashimono(bodyGroup, -0.09, riderY + 0.14, -0.22, 0.96);

      addArms(bodyGroup, riderY + 0.21, 0.19, b.mDark, -0.04, true, b.mPrimary);

      // Katana held aloft in rider's right hand!
      weaponGroup.position.set(0.06, -0.16, 0.1);
      weaponGroup.rotation.set(0.32, 0.12, -0.22);
      buildKatanaWeapon(0.68);
      rightArm.add(weaponGroup);

      // Rider chibi head + compact cavalry kabuto helmet with winged crest
      buildChibiHead(bodyGroup, riderY + 0.44, -0.03, 0.86, true);
      b.addPart(
        headGroup,
        geoPool.get('knightKabuto', () => new THREE.SphereGeometry(0.285, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.54)),
        b.mDark,
        { pos: [0, 0.04, 0] },
      );
      b.addPart(
        headGroup,
        geoPool.get('knightShikoro', () => new THREE.CylinderGeometry(0.26, 0.35, 0.14, 14, 1, false, Math.PI * 0.36, Math.PI * 1.28)),
        b.mPrimary,
        { pos: [0, -0.02, -0.02] },
      );
      // Forward V-shaped cavalry maedate crest
      const kCrestGeo = geoPool.get('knightCrest', () => new THREE.ConeGeometry(0.036, 0.26, 6));
      b.addPart(headGroup, kCrestGeo, b.mMetal, { pos: [-0.09, 0.27, 0.2], rot: [0.18, 0, 0.46] });
      b.addPart(headGroup, kCrestGeo, b.mMetal, { pos: [0.09, 0.27, 0.2], rot: [0.18, 0, -0.46] });
    }

    // ═══════════════════ 3. BISHOP — Sohei Warrior-Monk ═══════════════════
    else if (type === 'b') {
      addLegs(0.24, 0.1, b.mSecondary);

      // Flowing warrior-monk hakama robes
      b.addPart(
        bodyGroup,
        geoPool.get('soheiRobe', () => new THREE.ConeGeometry(0.3, 0.44, 14)),
        b.mSecondary,
        { pos: [0, 0.31, 0] },
      );
      // Armored chestplate over robes + diagonal kesa monk sash
      b.addPart(
        bodyGroup,
        geoPool.get('soheiArmor', () => new THREE.CylinderGeometry(0.16, 0.2, 0.3, 12)),
        b.mPrimary,
        { pos: [0, 0.56, 0] },
      );
      b.addPart(
        bodyGroup,
        geoPool.get('soheiSash', () => new THREE.TorusGeometry(0.19, 0.038, 8, 16)),
        b.mMetal,
        { pos: [0, 0.56, 0.01], rot: [0.68, 0.25, 0.55] },
      );
      // Prayer beads (juzu) necklace around shoulders
      const beadGeo = geoPool.get('juzuBead', () => new THREE.SphereGeometry(0.034, 8, 6));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        b.addPart(bodyGroup, beadGeo, i % 2 === 0 ? b.mWood : b.mMetal, {
          pos: [Math.sin(a) * 0.175, 0.69 - Math.cos(a) * 0.04, Math.cos(a) * 0.175],
          outline: false,
        });
      }

      // Wide draped monk sleeves on articulated arms
      leftArm.position.set(-0.22, 0.63, 0);
      rightArm.position.set(0.22, 0.63, 0);
      bodyGroup.add(leftArm, rightArm);
      const sleeveGeo = geoPool.get('soheiSleeve', () => new THREE.ConeGeometry(0.105, 0.26, 10));
      b.addPart(leftArm, sleeveGeo, b.mSecondary, { pos: [-0.02, -0.11, 0.02], rot: [0.22, 0, 0.26] });
      b.addPart(leftArm, gHand(), b.mSkin, { pos: [-0.04, -0.22, 0.06] });
      b.addPart(rightArm, sleeveGeo, b.mSecondary, { pos: [0.02, -0.11, 0.02], rot: [0.22, 0, -0.26] });
      b.addPart(rightArm, gHand(), b.mSkin, { pos: [0.04, -0.22, 0.06] });

      // Sohei Naginata polearm in right hand
      weaponGroup.position.set(0.08, -0.18, 0.11);
      weaponGroup.rotation.set(0.16, 0, -0.1);
      buildNaginataWeapon(0.92, 0.36, false);
      rightArm.add(weaponGroup);

      // Chibi head + iconic draped Sohei warrior-monk head cowl / hood (zukin)!
      buildChibiHead(bodyGroup, 0.94, 0, 0.95, false);
      const hoodMat = color === 'w' ? b.mSecondary : b.toon(0xdbe3f4);
      // Cowl wrap dome over top & sides
      b.addPart(
        headGroup,
        geoPool.get('soheiHoodTop', () => new THREE.SphereGeometry(0.305, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62)),
        hoodMat,
        { pos: [0, 0.04, -0.02], rot: [-0.15, 0, 0] },
      );
      // Pointed monk cowl peak at back-top (strong Bishop silhouette!)
      b.addPart(
        headGroup,
        geoPool.get('soheiPeak', () => new THREE.ConeGeometry(0.22, 0.3, 10)),
        hoodMat,
        { pos: [0, 0.28, -0.08], rot: [-0.42, 0, 0] },
      );
      // Draped hood cheek-sides & neck scarf framing the chibi anime face
      const drapeGeo = geoPool.get('soheiDrape', () => new THREE.BoxGeometry(0.1, 0.34, 0.24));
      for (const sx of [-1, 1]) {
        b.addPart(headGroup, drapeGeo, hoodMat, {
          pos: [sx * 0.24, -0.08, -0.02],
          rot: [0, 0, sx * 0.12],
        });
      }
      // Clan forehead tie band over the hood
      b.addPart(
        headGroup,
        geoPool.get('soheiBand', () => new THREE.TorusGeometry(0.295, 0.03, 8, 20)),
        b.mPrimary,
        { pos: [0, 0.11, -0.01], rot: [Math.PI / 2 - 0.12, 0, 0] },
      );
    }

    // ═══════════════════ 4. ROOK — Armoured Yagura Siege Tower + Archer ═══════════════════
    else if (type === 'r') {
      const stoneMat = b.toon(color === 'w' ? 0x5c5350 : 0x323442);

      // Battered stone ishigaki foundation plinth
      b.addPart(
        bodyGroup,
        geoPool.get('yagStone', () => new THREE.CylinderGeometry(0.33, 0.4, 0.22, 4)),
        stoneMat,
        { pos: [0, 0.19, 0], rot: [0, Math.PI / 4, 0] },
      );
      // Armoured wooden yagura tower body
      b.addPart(
        bodyGroup,
        geoPool.get('yagWall', () => new THREE.BoxGeometry(0.56, 0.56, 0.56)),
        b.mWood,
        { pos: [0, 0.56, 0] },
      );
      // Clan-lacquer armoured horizontal bands + iron corner timbers
      b.addPart(
        bodyGroup,
        geoPool.get('yagBand', () => new THREE.BoxGeometry(0.6, 0.14, 0.6)),
        b.mPrimary,
        { pos: [0, 0.46, 0] },
      );
      b.addPart(
        bodyGroup,
        geoPool.get('yagTrim', () => new THREE.BoxGeometry(0.61, 0.045, 0.61)),
        b.mMetal,
        { pos: [0, 0.54, 0], outline: false },
      );
      // Corner reinforcement posts
      const postGeo = geoPool.get('yagPost', () => new THREE.BoxGeometry(0.08, 0.64, 0.08));
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          b.addPart(bodyGroup, postGeo, b.mDark, { pos: [sx * 0.27, 0.58, sz * 0.27] });
        }
      }
      // Front clan mon shield plaque on the tower wall
      b.addPart(
        bodyGroup,
        geoPool.get('yagPlaque', () => new THREE.BoxGeometry(0.24, 0.24, 0.03)),
        b.mEmblem,
        { pos: [0, 0.64, 0.295], outline: false },
      );
      // Overhanging curved castle eaves / battlement parapet deck (classic Rook silhouette!)
      b.addPart(
        bodyGroup,
        geoPool.get('yagEave', () => new THREE.CylinderGeometry(0.45, 0.52, 0.1, 4)),
        b.mDark,
        { pos: [0, 0.86, 0], rot: [0, Math.PI / 4, 0] },
      );
      // 4 crenellated battlement corner merlons around the top archer deck
      const merlonGeo = geoPool.get('yagMerlon', () => new THREE.BoxGeometry(0.18, 0.16, 0.12));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        b.addPart(bodyGroup, merlonGeo, b.mPrimary, {
          pos: [Math.cos(a) * 0.34, 0.96, Math.sin(a) * 0.34],
          rot: [0, -a + Math.PI / 4, 0],
        });
      }

      // Chibi Samurai Archer perched proudly on top of the Yagura tower!
      archerGroup = new THREE.Group();
      archerGroup.position.set(0, 0.88, 0);
      bodyGroup.add(archerGroup);

      // Archer upper torso
      b.addPart(
        archerGroup,
        geoPool.get('archerTorso', () => new THREE.CylinderGeometry(0.13, 0.16, 0.22, 10)),
        b.mPrimary,
        { pos: [0, 0.11, 0] },
      );
      // Quiver of arrows on archer's back
      const quiver = new THREE.Group();
      quiver.position.set(0.08, 0.14, -0.15);
      quiver.rotation.set(-0.2, 0, -0.25);
      b.addPart(
        quiver,
        geoPool.get('quiverBox', () => new THREE.CylinderGeometry(0.05, 0.04, 0.24, 8)),
        b.mDark,
      );
      const fletchGeo = geoPool.get('quiverFletch', () => new THREE.ConeGeometry(0.024, 0.08, 5));
      for (const ox of [-0.025, 0, 0.025]) {
        b.addPart(quiver, fletchGeo, b.mSecondary, { pos: [ox, 0.15, 0], outline: false });
      }
      archerGroup.add(quiver);

      // Archer arms (left arm holds the yumi bow forward, right arm draws the string)
      addArms(archerGroup, 0.18, 0.18, b.mDark, 0.02, false);

      // Asymmetric Japanese Yumi longbow + nocked arrow inside weaponGroup (attached to leftArm!)
      weaponGroup.position.set(-0.02, -0.12, 0.17);
      weaponGroup.rotation.set(0, 0, 0);
      // Curved yumi bow stave (torus arc curving forward toward +Z)
      b.addPart(
        weaponGroup,
        geoPool.get('yumiArc', () => new THREE.TorusGeometry(0.28, 0.02, 7, 18, Math.PI * 1.05)),
        b.mWood,
        { pos: [0, 0.06, -0.16], rot: [0, -Math.PI / 2, -Math.PI * 0.52] },
      );
      // Gold/silver bow grip wrap
      b.addPart(
        weaponGroup,
        geoPool.get('yumiGrip', () => new THREE.CylinderGeometry(0.026, 0.026, 0.08, 8)),
        b.mMetal,
        { pos: [0, -0.02, 0.11], outline: false },
      );
      // Bowstring
      b.addPart(
        weaponGroup,
        geoPool.get('yumiString', () => new THREE.CylinderGeometry(0.006, 0.006, 0.54, 5)),
        b.mSecondary,
        { pos: [0, 0.06, -0.14], outline: false },
      );
      // Nocked arrow resting across the yumi bow
      const arrow = new THREE.Group();
      arrow.position.set(0.02, 0.04, 0.04);
      b.addPart(
        arrow,
        geoPool.get('arrowShaft', () => new THREE.CylinderGeometry(0.011, 0.011, 0.48, 6)),
        b.mWood,
        { rot: [Math.PI / 2, 0, 0], outline: false },
      );
      b.addPart(
        arrow,
        geoPool.get('arrowHead', () => new THREE.ConeGeometry(0.028, 0.09, 4)),
        b.mSteel,
        { pos: [0, 0, 0.27], rot: [Math.PI / 2, 0, 0] },
      );
      b.addPart(
        arrow,
        geoPool.get('arrowFletch', () => new THREE.BoxGeometry(0.055, 0.02, 0.09)),
        b.mSecondary,
        { pos: [0, 0, -0.2], outline: false },
      );
      // Expose weaponTip right at the arrow tip on the archer's bow!
      weaponTip.position.set(0, 0, 0.32);
      arrow.add(weaponTip);
      weaponGroup.add(arrow);
      archerArrow = arrow;
      leftArm.add(weaponGroup);

      // Archer chibi head + lightweight scout kabuto / headband
      buildChibiHead(archerGroup, 0.39, 0, 0.82, true);
      b.addPart(
        headGroup,
        geoPool.get('archerBand', () => new THREE.TorusGeometry(0.265, 0.032, 8, 20)),
        b.mSecondary,
        { pos: [0, 0.09, 0], rot: [Math.PI / 2 - 0.1, 0, 0] },
      );
      b.addPart(
        headGroup,
        geoPool.get('archerCrest', () => new THREE.BoxGeometry(0.14, 0.07, 0.04)),
        b.mMetal,
        { pos: [0, 0.1, 0.25] },
      );
    }

    // ═══════════════════ 5. QUEEN — Onna-Musha (Female Samurai Warrior) ═══════════════════
    else if (type === 'q') {
      addLegs(0.25, 0.095, b.mDark);

      // Flared pleated battle hakama skirt + layered armored kusazuri tassets
      b.addPart(
        bodyGroup,
        geoPool.get('qmHakama', () => new THREE.ConeGeometry(0.33, 0.42, 16)),
        b.mDark,
        { pos: [0, 0.31, 0] },
      );
      b.addPart(
        bodyGroup,
        geoPool.get('qmTassets', () => new THREE.ConeGeometry(0.28, 0.24, 8)),
        b.mPrimary,
        { pos: [0, 0.43, 0], rot: [0, Math.PI / 8, 0] },
      );
      // Sculpted lacquer samurai breastplate (do) + gold/silver obi sash
      b.addPart(
        bodyGroup,
        geoPool.get('qmDo', () => new THREE.CylinderGeometry(0.145, 0.18, 0.3, 14)),
        b.mPrimary,
        { pos: [0, 0.62, 0] },
      );
      b.addPart(
        bodyGroup,
        geoPool.get('qmObi', () => new THREE.CylinderGeometry(0.19, 0.195, 0.08, 14)),
        b.mMetal,
        { pos: [0, 0.5, 0] },
      );
      // Chest clan mon medallion
      b.addPart(
        bodyGroup,
        geoPool.get('qmCrest', () => new THREE.CylinderGeometry(0.062, 0.062, 0.02, 14)),
        b.mEmblem,
        { pos: [0, 0.65, 0.165], rot: [Math.PI / 2, 0, 0], outline: false },
      );

      // Flowing samurai waist sash ribbons at back
      const obiKnot = new THREE.Group();
      obiKnot.position.set(0, 0.5, -0.19);
      const ribGeo = geoPool.get('qmRibbon', () => new THREE.BoxGeometry(0.085, 0.38, 0.022));
      for (const sx of [-1, 1]) {
        const stream = new THREE.Group();
        stream.position.set(sx * 0.07, 0, -0.02);
        b.addPart(stream, ribGeo, b.mSecondary, {
          pos: [sx * 0.04, -0.17, -0.07],
          rot: [0.32, 0, sx * 0.16],
        });
        obiKnot.add(stream);
        extras.push(stream);
      }
      bodyGroup.add(obiKnot);

      addArms(bodyGroup, 0.68, 0.21, b.mDark, 0, true, b.mMetal);

      // Ornate Onna-Musha Naginata in right hand!
      weaponGroup.position.set(0.08, -0.17, 0.11);
      weaponGroup.rotation.set(0.18, 0, -0.12);
      buildNaginataWeapon(0.98, 0.42, true);
      rightArm.add(weaponGroup);

      // Chibi head + iconic Hachimaki headband with twin flowing tails + dramatic high ponytail!
      buildChibiHead(bodyGroup, 1.0, 0, 0.96, true);
      // Crisp tied hachimaki headband across forehead
      b.addPart(
        headGroup,
        geoPool.get('hachimaki', () => new THREE.TorusGeometry(0.268, 0.036, 8, 22)),
        b.mSecondary,
        { pos: [0, 0.1, 0], rot: [Math.PI / 2 - 0.12, 0, 0] },
      );
      // Gold/silver clan brow pin on hachimaki
      b.addPart(
        headGroup,
        geoPool.get('hachiPin', () => new THREE.OctahedronGeometry(0.055, 0)),
        b.mMetal,
        { pos: [0, 0.11, 0.275], scale: [1.3, 0.85, 0.5] },
      );
      // Twin streaming hachimaki headband tails at the back
      const hTailGeo = geoPool.get('hachiTail', () => new THREE.BoxGeometry(0.07, 0.02, 0.36));
      for (const sx of [-1, 1]) {
        const tail = new THREE.Group();
        tail.position.set(sx * 0.06, 0.1, -0.26);
        tail.rotation.y = sx * 0.32;
        b.addPart(tail, hTailGeo, b.mSecondary, {
          pos: [0, -0.04, -0.16],
          rot: [-0.26, 0, sx * 0.14],
        });
        headGroup.add(tail);
        extras.push(tail);
      }
      // Lush warrior high ponytail (tall regal Queen silhouette!)
      const pony = new THREE.Group();
      pony.position.set(0, 0.26, -0.14);
      b.addPart(
        pony,
        geoPool.get('qmPonyTie', () => new THREE.TorusGeometry(0.075, 0.025, 8, 14)),
        b.mMetal,
        { pos: [0, 0.02, 0], rot: [Math.PI / 2 + 0.4, 0, 0] },
      );
      b.addPart(
        pony,
        geoPool.get('qmPonyHair', () => new THREE.ConeGeometry(0.13, 0.52, 10)),
        b.mHair,
        { pos: [0, -0.12, -0.18], rot: [Math.PI - 0.65, 0, 0] },
      );
      // Ornate kanzashi hairpin bar
      b.addPart(
        pony,
        geoPool.get('kanzashi', () => new THREE.CylinderGeometry(0.014, 0.014, 0.38, 6)),
        b.mMetal,
        { pos: [0, 0.04, -0.02], rot: [0, 0, Math.PI / 2 - 0.25] },
      );
      headGroup.add(pony);
      extras.push(pony);
    }

    // ═══════════════════ 6. KING — Daimyo Warlord ═══════════════════
    else if (type === 'k') {
      addLegs(0.26, 0.12, b.mDark);

      // Broad pleated warlord hakama + layered O-yoroi kusazuri armour plates
      b.addPart(
        bodyGroup,
        geoPool.get('kingHakama', () => new THREE.CylinderGeometry(0.22, 0.34, 0.42, 12)),
        b.mDark,
        { pos: [0, 0.31, 0] },
      );
      // Heavy lacquered O-yoroi cuirass (do)
      b.addPart(
        bodyGroup,
        geoPool.get('kingDo', () => new THREE.CylinderGeometry(0.215, 0.24, 0.36, 12)),
        b.mPrimary,
        { pos: [0, 0.63, 0] },
      );
      // Gold/silver laced chest trim & waist sash
      b.addPart(
        bodyGroup,
        geoPool.get('kingObi', () => new THREE.CylinderGeometry(0.245, 0.25, 0.09, 12)),
        b.mMetal,
        { pos: [0, 0.49, 0] },
      );
      b.addPart(
        bodyGroup,
        geoPool.get('kingChestBand', () => new THREE.CylinderGeometry(0.224, 0.224, 0.045, 12)),
        b.mMetal,
        { pos: [0, 0.72, 0], outline: false },
      );
      // Clan mon medallion on cuirass
      b.addPart(
        bodyGroup,
        geoPool.get('kingMon', () => new THREE.CylinderGeometry(0.07, 0.07, 0.022, 14)),
        b.mEmblem,
        { pos: [0, 0.65, 0.225], rot: [Math.PI / 2, 0, 0], outline: false },
      );

      // Lacquered Katana Scabbard (saya) strapped diagonally at the left hip!
      const saya = new THREE.Group();
      saya.position.set(-0.24, 0.44, -0.02);
      saya.rotation.set(-0.62, 0.18, 0.25);
      b.addPart(
        saya,
        geoPool.get('kingSaya', () => new THREE.CylinderGeometry(0.026, 0.022, 0.64, 8)),
        b.mDark,
      );
      b.addPart(
        saya,
        geoPool.get('kingSayaCap', () => new THREE.CylinderGeometry(0.03, 0.03, 0.07, 8)),
        b.mMetal,
        { pos: [0, 0.28, 0], outline: false },
      );
      bodyGroup.add(saya);

      // Regal billowing jinbaori warlord mantle / cape behind shoulders
      const capePivot = new THREE.Group();
      capePivot.position.set(0, 0.79, -0.18);
      b.addPart(
        capePivot,
        geoPool.get(
          'kingCape',
          () =>
            new THREE.CylinderGeometry(
              0.21,
              0.44,
              0.68,
              12,
              1,
              false,
              Math.PI * 0.68,
              Math.PI * 0.64,
            ),
        ),
        b.mPrimary,
        { pos: [0, -0.32, -0.05], rot: [0.22, 0, 0] },
      );
      bodyGroup.add(capePivot);
      capeMesh = capePivot;

      // Armored arms with broad layered O-yoroi sode shoulder plates
      leftArm.position.set(-0.28, 0.73, 0);
      rightArm.position.set(0.28, 0.73, 0);
      bodyGroup.add(leftArm, rightArm);

      const bigSodeGeo = geoPool.get('kingSode', () => new THREE.BoxGeometry(0.15, 0.23, 0.21));
      const bigSodeTrim = geoPool.get('kingSodeTrim', () => new THREE.BoxGeometry(0.16, 0.035, 0.22));
      for (const [arm, sx] of [
        [leftArm, -1],
        [rightArm, 1],
      ] as [THREE.Group, number][]) {
        b.addPart(arm, bigSodeGeo, b.mPrimary, { pos: [sx * 0.04, 0.0, 0], rot: [0, 0, -sx * 0.26] });
        b.addPart(arm, bigSodeTrim, b.mMetal, { pos: [sx * 0.04, -0.08, 0], rot: [0, 0, -sx * 0.26], outline: false });
        b.addPart(arm, gArm(), b.mDark, { pos: [0, -0.12, 0.02], rot: [0.2, 0, -sx * 0.18] });
        b.addPart(arm, gHand(), b.mSkin, { pos: [sx * 0.03, -0.23, 0.06] });
      }

      // Gunbai War Fan held in the Daimyo's left hand!
      offhandGroup = new THREE.Group();
      offhandGroup.position.set(-0.06, -0.21, 0.14);
      offhandGroup.rotation.set(0.35, 0.25, 0.15);
      b.addPart(
        offhandGroup,
        geoPool.get('gunbaiHandle', () => new THREE.CylinderGeometry(0.018, 0.018, 0.26, 8)),
        b.mWood,
        { pos: [0, 0.04, 0] },
      );
      // Gourd-shaped war fan paddle with clan mon emblem
      b.addPart(
        offhandGroup,
        geoPool.get('gunbaiFan', () => new THREE.CylinderGeometry(0.15, 0.15, 0.024, 16)),
        b.mEmblem,
        { pos: [0, 0.22, 0], rot: [Math.PI / 2, 0, 0], scale: [0.95, 1.0, 1.18] },
      );
      b.addPart(
        offhandGroup,
        geoPool.get('gunbaiRim', () => new THREE.TorusGeometry(0.152, 0.018, 8, 20)),
        b.mMetal,
        { pos: [0, 0.22, 0], scale: [0.95, 1.18, 1], outline: false },
      );
      leftArm.add(offhandGroup);

      // Daimyo Katana in right hand (held at ready hip/iaido angle, flashes forward on strike!)
      weaponGroup.position.set(0.08, -0.2, 0.14);
      weaponGroup.rotation.set(0.28, 0, -0.14);
      buildKatanaWeapon(0.78);
      rightArm.add(weaponGroup);

      // Chibi head + Menpo armored chin/jaw mask + Ornate Kabuto with sweeping Crescent Maedate!
      buildChibiHead(bodyGroup, 1.07, 0, 1.0, true);

      // Menpo lower-face samurai mask (frames the lower jaw below the anime eyes so expressions stay legible!)
      b.addPart(
        headGroup,
        geoPool.get(
          'menpoMask',
          () =>
            new THREE.SphereGeometry(
              0.272,
              16,
              10,
              Math.PI * 0.22,
              Math.PI * 0.56,
              Math.PI * 0.62,
              Math.PI * 0.28,
            ),
        ),
        b.mDark,
        { pos: [0, -0.01, 0.01] },
      );
      // Gold/silver lacquer lip-guard trim on the menpo
      b.addPart(
        headGroup,
        geoPool.get('menpoTrim', () => new THREE.TorusGeometry(0.19, 0.016, 6, 14, Math.PI * 0.65)),
        b.mMetal,
        { pos: [0, -0.1, 0.16], rot: [Math.PI * 0.52, 0, Math.PI * 0.18], outline: false },
      );

      // Ornate Kabuto dome with gilded ridges
      b.addPart(
        headGroup,
        geoPool.get('kabutoDome', () => new THREE.SphereGeometry(0.315, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)),
        b.mDark,
        { pos: [0, 0.04, 0] },
      );
      // Layered flared shikoro neck-guard skirt (wraps back & sides, open across front face)
      b.addPart(
        headGroup,
        geoPool.get(
          'kabutoBrim',
          () => new THREE.CylinderGeometry(0.29, 0.41, 0.18, 16, 1, false, Math.PI * 0.36, Math.PI * 1.28),
        ),
        b.mPrimary,
        { pos: [0, -0.03, -0.03] },
      );
      b.addPart(
        headGroup,
        geoPool.get(
          'kabutoBrimTrim',
          () => new THREE.TorusGeometry(0.39, 0.018, 6, 18, Math.PI * 1.28),
        ),
        b.mMetal,
        { pos: [0, -0.11, -0.03], rot: [Math.PI / 2, 0, Math.PI * 0.86], outline: false },
      );
      // Fukigaeshi winged ear turnbacks
      const fukiGeo = geoPool.get('fukigaeshi', () => new THREE.BoxGeometry(0.09, 0.14, 0.04));
      for (const sx of [-1, 1]) {
        b.addPart(headGroup, fukiGeo, b.mMetal, {
          pos: [sx * 0.29, 0.02, 0.07],
          rot: [0, sx * 0.55, sx * 0.15],
        });
      }

      // Dramatic sweeping Crescent Maedate crest (tallest crown on the board!)
      const crestGroup = new THREE.Group();
      crestGroup.position.set(0, 0.25, 0.24);
      // Sweeping curved crescent arc (torus arc) + tapered tips
      b.addPart(
        crestGroup,
        geoPool.get('maedateArc', () => new THREE.TorusGeometry(0.25, 0.034, 8, 22, Math.PI * 1.18)),
        b.mMetal,
        { pos: [0, 0.22, 0], rot: [0.1, 0, Math.PI * 0.91] },
      );
      const hornTipGeo = geoPool.get('maedateTip', () => new THREE.ConeGeometry(0.036, 0.18, 7));
      b.addPart(crestGroup, hornTipGeo, b.mMetal, { pos: [-0.24, 0.34, 0.01], rot: [0.1, 0, 0.38] });
      b.addPart(crestGroup, hornTipGeo, b.mMetal, { pos: [0.24, 0.34, 0.01], rot: [0.1, 0, -0.38] });
      // Central clan sun/moon jewel boss on forehead
      b.addPart(
        crestGroup,
        geoPool.get('kabutoBoss', () => new THREE.CylinderGeometry(0.075, 0.075, 0.03, 14)),
        b.mEmblem,
        { pos: [0, 0.02, 0.03], rot: [Math.PI / 2, 0, 0], outline: false },
      );
      headGroup.add(crestGroup);
    }

    return {
      bodyGroup,
      headGroup,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      weaponGroup,
      weaponTip,
      weaponBasePos: weaponGroup.position.clone(),
      weaponBaseRot: weaponGroup.rotation.clone(),
      offhandGroup,
      horseLegs,
      horseTail,
      horseHead,
      archerGroup,
      archerArrow,
      sashimonoFlag,
      capeMesh,
      extras,
      faceMat,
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

    // Phase offset so pieces breathe organically
    const phase = (square.charCodeAt(0) * 1.73 + Number(square[1]) * 2.41) % (Math.PI * 2);

    let currentPose: PiecePose = 'idle';
    let poseTime = 0;
    let poseResolve: (() => void) | null = null;
    let currentExpr: FaceExpression = 'happy';
    let faintHold = false;
    let deathHold = false;
    let victoryResolved = false;

    const baseHeadY = parts.headGroup.position.y;
    const baseLeftArmY = parts.leftArm.position.y;
    const baseRightArmY = parts.rightArm.position.y;
    const baseArcherY = parts.archerGroup ? parts.archerGroup.position.y : 0;
    const baseArrowZ = parts.archerArrow ? parts.archerArrow.position.z : 0;

    let userAuraColor: THREE.ColorRepresentation | null = null;
    let userAuraIntensity = 0;
    let poseAuraBoost = 0;

    function applyExpression(expr: FaceExpression): void {
      if (currentExpr === expr) return;
      currentExpr = expr;
      parts.faceMat.map = faceAtlas.getFace(piece.color, expr, false);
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

      if (parts.leftLeg) parts.leftLeg.rotation.set(0, 0, 0);
      if (parts.rightLeg) parts.rightLeg.rotation.set(0, 0, 0);

      parts.weaponGroup.position.copy(parts.weaponBasePos);
      parts.weaponGroup.rotation.copy(parts.weaponBaseRot);

      if (parts.horseLegs) {
        for (const l of parts.horseLegs) l.rotation.set(0, 0, 0);
      }
      if (parts.horseHead) parts.horseHead.rotation.set(0, 0, 0);
      if (parts.archerGroup) {
        parts.archerGroup.position.y = baseArcherY;
        parts.archerGroup.rotation.set(0, 0, 0);
      }
      if (parts.archerArrow) {
        parts.archerArrow.position.z = baseArrowZ;
      }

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
      deathHold = false;
      victoryResolved = false;
      resetPoseTransforms();

      // Death starts with hurt grimace during clutch and flips to KO on collapse
      if (pose === 'death') {
        applyExpression('hurt');
      } else {
        applyExpression(poseToExpression(pose));
      }

      if (LOOPING_POSES.has(pose)) {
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
      if (parts.sashimonoFlag) {
        parts.sashimonoFlag.rotation.y = Math.sin(tt * 4.2) * 0.16 * amp;
      }
      if (parts.capeMesh) {
        parts.capeMesh.rotation.x = 0.08 + Math.sin(tt * 2.4) * 0.11 * amp;
      }
      if (parts.horseTail) {
        parts.horseTail.rotation.y = Math.sin(tt * 3.0) * 0.22 * amp;
        parts.horseTail.rotation.x = Math.cos(tt * 2.2) * 0.08 * amp;
      }
      if (piece.type === 'q') {
        parts.extras.forEach((ex, i) => {
          ex.rotation.x = Math.sin(tt * 3.4 + i * 1.1) * 0.15 * amp;
        });
      }
    }

    function update(dt: number, t: number, reducedMotion: boolean): void {
      poseTime += dt;
      const amp = reducedMotion ? 0.22 : 1.0;
      const tt = t + phase;
      const bg = parts.bodyGroup;
      const wg = parts.weaponGroup;
      const wb = parts.weaponBaseRot;

      updateExtras(t, amp);

      // ─────────── LOOPING POSES ───────────
      if (currentPose === 'idle') {
        if (piece.type === 'p') {
          // Ashigaru: alert stance, slight spear bounce
          const bob = Math.abs(Math.sin(tt * 2.8)) * 0.028 * amp;
          bg.position.y = bob;
          parts.rightArm.rotation.x = -0.14 + Math.sin(tt * 2.8) * 0.08 * amp;
          parts.leftArm.rotation.x = 0.1 - Math.sin(tt * 2.8) * 0.07 * amp;
        } else if (piece.type === 'n') {
          // Mounted samurai: gentle warhorse breathing & head nod
          bg.position.y = Math.sin(tt * 2.4) * 0.022 * amp;
          if (parts.horseHead) parts.horseHead.rotation.x = Math.sin(tt * 1.9) * 0.07 * amp;
          parts.rightArm.rotation.x = Math.sin(tt * 2.4) * 0.08 * amp;
        } else if (piece.type === 'b') {
          // Sohei warrior-monk: calm poised sway
          bg.position.y = Math.sin(tt * 1.8) * 0.025 * amp;
          bg.rotation.z = Math.sin(tt * 1.1) * 0.025 * amp;
          parts.rightArm.rotation.x = Math.sin(tt * 1.8) * 0.06 * amp;
        } else if (piece.type === 'r') {
          // Yagura archer: alert parapet lookout scan
          parts.headGroup.rotation.y = Math.sin(tt * 1.1) * 0.22 * amp;
          parts.leftArm.rotation.x = -0.25 + Math.sin(tt * 1.6) * 0.05 * amp;
          parts.rightArm.rotation.x = -0.22;
        } else if (piece.type === 'q') {
          // Onna-musha: poised graceful warrior breath
          bg.position.y = Math.sin(tt * 2.1) * 0.028 * amp;
          parts.headGroup.rotation.z = Math.sin(tt * 1.5) * 0.05 * amp;
          parts.rightArm.rotation.z = -0.08 + Math.sin(tt * 2.1) * 0.08 * amp;
        } else if (piece.type === 'k') {
          // Daimyo: commanding warlord breath, gunbai fan poise, katana resting low at hip
          bg.position.y = Math.sin(tt * 1.5) * 0.02 * amp;
          parts.headGroup.rotation.y = Math.sin(tt * 0.7) * 0.08 * amp;
          parts.leftArm.rotation.x = -0.35 + Math.sin(tt * 1.5) * 0.08 * amp;
          parts.rightArm.rotation.x = 0.25;
          wg.rotation.set(wb.x + 0.35, wb.y, wb.z - 0.18);
        }
      } else if (currentPose === 'selected') {
        const cycle = (poseTime * 3.8) % 1;
        const hop = Math.sin(cycle * Math.PI) * 0.2 * amp;
        const squash = cycle < 0.12 ? 1 - cycle * 1.1 * amp : 1 + Math.sin(cycle * Math.PI) * 0.09 * amp;
        bg.position.y = hop;
        bg.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
        parts.leftArm.rotation.z = 0.4 * amp + Math.sin(poseTime * 8) * 0.12 * amp;
        parts.rightArm.rotation.x = -0.65 * amp;
        poseAuraBoost = 0.55 + Math.sin(poseTime * 6.5) * 0.25;
        syncAura();
      } else if (currentPose === 'worried') {
        const sh = reducedMotion ? 0.008 : 0.034;
        bg.position.x = Math.sin(poseTime * 46) * sh;
        bg.position.z = Math.cos(poseTime * 38) * sh * 0.6;
        bg.position.y = Math.abs(Math.sin(poseTime * 14)) * 0.03 * amp;
        parts.headGroup.rotation.z = Math.sin(poseTime * 22) * 0.12 * amp;
        parts.leftArm.rotation.x = -0.7 + Math.sin(poseTime * 20) * 0.22 * amp;
        parts.rightArm.rotation.x = -0.7 - Math.sin(poseTime * 20) * 0.22 * amp;
      } else if (currentPose === 'guard') {
        // Loop: combat stance, weapon raised across guard line, alert rhythmic sway
        const sway = Math.sin(poseTime * 3.4) * amp;
        bg.position.y = -0.04 * amp + Math.sin(poseTime * 3.4) * 0.018 * amp;
        bg.rotation.y = -0.22 + sway * 0.06;
        bg.rotation.x = 0.08 * amp;
        if (piece.type === 'r') {
          // Archer aims drawn bow steadily forward
          parts.leftArm.rotation.x = -0.85;
          parts.rightArm.rotation.x = -0.75;
          parts.rightArm.rotation.y = 0.25;
          if (parts.archerArrow) parts.archerArrow.position.z = baseArrowZ - 0.06;
        } else {
          parts.rightArm.rotation.x = -0.95 + sway * 0.08;
          parts.rightArm.rotation.y = -0.28;
          parts.leftArm.rotation.x = -0.75 - sway * 0.06;
          parts.leftArm.rotation.y = 0.3;
          wg.rotation.set(wb.x + 0.32, wb.y, wb.z + 0.38);
        }
        if (parts.leftLeg && parts.rightLeg) {
          parts.leftLeg.rotation.x = -0.22;
          parts.rightLeg.rotation.x = 0.22;
        }
      } else if (currentPose === 'charge') {
        // Loop: aggressive forward running lean (+Z), legs & arms pumping dynamically
        const stride = poseTime * 14.0;
        const s = Math.sin(stride);
        const c = Math.cos(stride);
        if (piece.type === 'n' && parts.horseLegs) {
          // Chibi warhorse full gallop!
          bg.rotation.x = 0.18 * amp + c * 0.08 * amp;
          bg.position.y = Math.abs(s) * 0.08 * amp;
          parts.horseLegs[0].rotation.x = s * 0.72 * amp;
          parts.horseLegs[1].rotation.x = Math.sin(stride + 0.65) * 0.72 * amp;
          parts.horseLegs[2].rotation.x = -s * 0.72 * amp;
          parts.horseLegs[3].rotation.x = -Math.sin(stride + 0.65) * 0.72 * amp;
          if (parts.horseHead) parts.horseHead.rotation.x = 0.15 + s * 0.12 * amp;
          parts.rightArm.rotation.x = -1.15 + s * 0.18 * amp;
          wg.rotation.set(wb.x + 0.45, wb.y, wb.z);
        } else if (piece.type === 'r') {
          // Yagura siege tower rolls forward rumbling; archer braces bow
          bg.rotation.x = 0.1 * amp;
          bg.rotation.z = s * 0.05 * amp;
          bg.position.y = Math.abs(s) * 0.03 * amp;
          parts.leftArm.rotation.x = -0.9;
          parts.rightArm.rotation.x = -0.8;
        } else {
          // Foot samurai charging sprint
          bg.rotation.x = 0.26 * amp;
          bg.position.y = Math.abs(s) * 0.065 * amp;
          bg.rotation.z = s * 0.06 * amp;
          if (parts.leftLeg && parts.rightLeg) {
            parts.leftLeg.rotation.x = s * 0.75 * amp;
            parts.rightLeg.rotation.x = -s * 0.75 * amp;
          }
          parts.leftArm.rotation.x = -s * 0.7 * amp - 0.3;
          parts.rightArm.rotation.x = -0.65 + s * 0.35 * amp;
          wg.rotation.set(wb.x + 0.55, wb.y, wb.z);
        }
      } else if (currentPose === 'cower') {
        // Loop: crouched low, hands up defensively, rapid trembling, terrified face!
        const tremble = reducedMotion ? 0.007 : 0.036;
        bg.position.y = -0.11 * amp;
        bg.position.x = Math.sin(poseTime * 54) * tremble;
        bg.position.z = -0.08 * amp + Math.cos(poseTime * 47) * tremble * 0.6;
        bg.rotation.x = -0.14 * amp;
        bg.scale.set(1 + 0.08 * amp, 1 - 0.12 * amp, 1 + 0.08 * amp);
        parts.headGroup.rotation.x = 0.18 * amp;
        parts.headGroup.rotation.z = Math.sin(poseTime * 28) * 0.12 * amp;
        // Both hands thrown up in front of face in terror
        parts.leftArm.rotation.x = -1.65 + Math.sin(poseTime * 26) * 0.16 * amp;
        parts.leftArm.rotation.z = -0.35;
        parts.rightArm.rotation.x = -1.65 - Math.sin(poseTime * 26) * 0.16 * amp;
        parts.rightArm.rotation.z = 0.35;
        wg.rotation.set(wb.x - 0.5, wb.y, wb.z + 0.55);
      } else if (currentPose === 'menace') {
        // Loop: slow intimidating weapon point straight toward +Z opponent!
        const pulse = Math.sin(poseTime * 2.2) * amp;
        const ramp = Math.min(1, poseTime / 0.35);
        bg.rotation.x = (0.14 + pulse * 0.025) * ramp * amp;
        bg.rotation.y = -0.18 * ramp;
        bg.position.z = 0.08 * ramp * amp;
        parts.headGroup.rotation.x = -0.08 * ramp;
        parts.headGroup.rotation.y = 0.16 * ramp;
        if (piece.type === 'r') {
          // Archer aims drawn arrow dead-on at target
          parts.leftArm.rotation.x = -1.05 * ramp;
          parts.rightArm.rotation.x = -1.0 * ramp;
          if (parts.archerArrow) parts.archerArrow.position.z = baseArrowZ - 0.12 * ramp;
        } else {
          // Slowly extend weapon straight forward toward opponent (+Z)
          parts.rightArm.rotation.x = (-1.38 + pulse * 0.05) * ramp;
          parts.rightArm.rotation.z = 0.12 * ramp;
          wg.rotation.set(wb.x + 1.08 * ramp, wb.y, wb.z);
          parts.leftArm.rotation.x = 0.25 * ramp;
        }
      }

      // ─────────── ONE-SHOT POSES ───────────
      else if (currentPose === 'strike') {
        // One-shot (~0.35s): coiled wind-up -> BIG visible weapon arc toward +facing -> follow-through
        const dur = reducedMotion ? 0.22 : 0.35;
        const p = Math.min(1, poseTime / dur);
        if (piece.type === 'r') {
          // Archer draws bowstring deeply, then snaps arrow loose with recoil!
          if (p < 0.36) {
            const k = p / 0.36;
            parts.leftArm.rotation.x = -1.05 * k;
            parts.rightArm.rotation.x = -1.1 * k;
            if (parts.archerArrow) parts.archerArrow.position.z = baseArrowZ - 0.18 * k;
            bg.rotation.x = -0.08 * k * amp;
          } else if (p < 0.72) {
            const k = (p - 0.36) / 0.36;
            const e = 1 - (1 - k) * (1 - k);
            parts.leftArm.rotation.x = -1.05 - 0.18 * e;
            parts.rightArm.rotation.x = -1.1 + 1.45 * e;
            if (parts.archerArrow) parts.archerArrow.position.z = baseArrowZ - 0.18 + 0.58 * e;
            bg.rotation.x = (-0.08 + 0.16 * e) * amp;
          } else {
            const inv = 1 - (p - 0.72) / 0.28;
            parts.leftArm.rotation.x = -1.23 * inv;
            parts.rightArm.rotation.x = 0.35 * inv;
            if (parts.archerArrow) parts.archerArrow.position.z = baseArrowZ + 0.4 * inv;
            bg.rotation.x = 0.08 * inv * amp;
          }
        } else {
          // Big dramatic samurai slash / thrust arc!
          if (p < 0.25) {
            // Fast wind-up raising weapon high behind right shoulder
            const k = p / 0.25;
            bg.position.z = -0.14 * k * amp;
            bg.rotation.y = -0.55 * k * amp;
            bg.rotation.x = -0.18 * k * amp;
            parts.rightArm.rotation.set(-2.05 * k, -0.35 * k, -0.35 * k);
            parts.leftArm.rotation.x = 0.4 * k;
            wg.rotation.set(wb.x - 0.72 * k, wb.y, wb.z - 0.4 * k);
          } else if (p < 0.74) {
            // Explosive diagonal sweeping cut across +Z!
            const k = (p - 0.25) / 0.49;
            const e = 1 - Math.pow(1 - k, 3);
            bg.position.z = (-0.14 + 0.44 * e) * amp;
            bg.position.y = Math.sin(k * Math.PI) * 0.09 * amp;
            bg.rotation.y = (-0.55 + 1.18 * e) * amp;
            bg.rotation.x = (-0.18 + 0.46 * e) * amp;
            // Right arm + weapon sweep > 3 radians combined so weaponTip carves a massive visible arc!
            parts.rightArm.rotation.set(
              -2.05 + 3.15 * e,
              -0.35 + 1.05 * e,
              -0.35 + 0.85 * e,
            );
            parts.leftArm.rotation.x = 0.4 - 0.85 * e;
            wg.rotation.set(
              wb.x - 0.72 + 2.05 * e,
              wb.y,
              wb.z - 0.4 + 1.05 * e,
            );
          } else {
            // Crisp follow-through recovery
            const inv = 1 - (p - 0.74) / 0.26;
            bg.position.z = 0.3 * inv * amp;
            bg.rotation.y = 0.63 * inv * amp;
            bg.rotation.x = 0.28 * inv * amp;
            parts.rightArm.rotation.set(1.1 * inv, 0.7 * inv, 0.5 * inv);
            parts.leftArm.rotation.x = -0.45 * inv;
            wg.rotation.set(wb.x + 1.33 * inv, wb.y, wb.z + 0.65 * inv);
          }
        }
        if (p >= 1) {
          resetPoseTransforms();
          currentPose = 'idle';
          applyExpression('happy');
          finishPendingPose();
        }
      } else if (currentPose === 'parry') {
        // One-shot (~0.30s): snap weapon into diagonal block + impact recoil + recover
        const dur = reducedMotion ? 0.18 : 0.3;
        const p = Math.min(1, poseTime / dur);
        if (p < 0.24) {
          const k = p / 0.24;
          bg.rotation.y = -0.3 * k * amp;
          parts.rightArm.rotation.set(-1.35 * k, -0.6 * k, 0.25 * k);
          parts.leftArm.rotation.set(-1.15 * k, 0.45 * k, 0);
          wg.rotation.set(wb.x + 0.15 * k, wb.y, wb.z + 0.95 * k);
        } else if (p < 0.65) {
          const k = (p - 0.24) / 0.41;
          const recoil = Math.sin(k * Math.PI);
          bg.position.z = -0.16 * recoil * amp;
          bg.rotation.x = -0.18 * recoil * amp;
          bg.rotation.y = (-0.3 - 0.12 * recoil) * amp;
          const vib = Math.sin(k * Math.PI * 6) * 0.09 * recoil * amp;
          parts.rightArm.rotation.set(-1.35 + vib, -0.6, 0.25);
          parts.leftArm.rotation.set(-1.15, 0.45, 0);
          wg.rotation.set(wb.x + 0.15, wb.y, wb.z + 0.95 + vib);
        } else {
          const inv = 1 - (p - 0.65) / 0.35;
          bg.rotation.y = -0.3 * inv * amp;
          parts.rightArm.rotation.set(-1.35 * inv, -0.6 * inv, 0.25 * inv);
          parts.leftArm.rotation.set(-1.15 * inv, 0.45 * inv, 0);
          wg.rotation.set(wb.x + 0.15 * inv, wb.y, wb.z + 0.95 * inv);
        }
        if (p >= 1) {
          resetPoseTransforms();
          currentPose = 'idle';
          applyExpression('happy');
          finishPendingPose();
        }
      } else if (currentPose === 'stagger') {
        // One-shot (~0.40s): knocked backward off-balance stumble, then regains footing
        const dur = reducedMotion ? 0.22 : 0.4;
        const p = Math.min(1, poseTime / dur);
        const env = Math.sin(p * Math.PI);
        bg.position.z = -0.28 * env * amp;
        bg.position.y = 0.06 * Math.sin(p * Math.PI * 2) * (1 - p) * amp;
        bg.rotation.x = -0.4 * env * amp;
        bg.rotation.z = Math.sin(p * Math.PI * 2.5) * 0.26 * env * amp;
        bg.scale.set(1 + 0.12 * env * amp, 1 - 0.12 * env * amp, 1 + 0.12 * env * amp);
        parts.leftArm.rotation.set(-0.3 * env, 0, 0.95 * env);
        parts.rightArm.rotation.set(-0.2 * env, 0, -0.95 * env);
        wg.rotation.set(wb.x - 0.45 * env, wb.y, wb.z - 0.35 * env);
        if (p >= 1) {
          resetPoseTransforms();
          currentPose = 'idle';
          applyExpression('happy');
          finishPendingPose();
        }
      } else if (currentPose === 'death') {
        // One-shot (~1.0s): clutch -> kneel -> collapse, then HOLD lying pose with KO face!
        const dur = reducedMotion ? 0.42 : 1.0;
        const p = Math.min(1, poseTime / dur);
        if (!deathHold) {
          if (p < 0.34) {
            // Phase 1: Clutch chest in shock
            const k = p / 0.34;
            const shudder = Math.sin(k * Math.PI * 5) * 0.03 * amp;
            bg.position.x = shudder;
            bg.position.z = -0.06 * k * amp;
            bg.rotation.x = 0.24 * k * amp;
            parts.headGroup.rotation.x = 0.2 * k;
            parts.leftArm.rotation.set(-1.15 * k, 0.55 * k, -0.25 * k);
            parts.rightArm.rotation.set(0.35 * k, 0, -0.25 * k);
            wg.rotation.set(wb.x + 0.5 * k, wb.y, wb.z - 0.4 * k);
          } else if (p < 0.64) {
            // Phase 2: Drop to knees, head hangs heavy
            const k = (p - 0.34) / 0.3;
            const e = k * k;
            bg.position.x = 0;
            bg.position.y = -0.16 * e * amp;
            bg.position.z = (-0.06 - 0.04 * e) * amp;
            bg.rotation.x = (0.24 + 0.34 * e) * amp;
            parts.headGroup.rotation.x = 0.2 + 0.28 * e;
            parts.leftArm.rotation.set(-1.15 + 0.4 * e, 0.55 * (1 - e), -0.25);
            parts.rightArm.rotation.set(0.35 + 0.25 * e, 0, -0.25 - 0.35 * e);
            if (parts.leftLeg && parts.rightLeg) {
              parts.leftLeg.rotation.x = 0.85 * e;
              parts.rightLeg.rotation.x = 0.85 * e;
            }
          } else {
            // Phase 3: Collapse flat onto the battlefield -> KO face!
            applyExpression('ko');
            const k = (p - 0.64) / 0.36;
            const fall = k < 0.82 ? Math.pow(k / 0.82, 2) : 1 - Math.sin(((k - 0.82) / 0.18) * Math.PI) * 0.07;
            bg.rotation.x = (0.58 - (0.58 + Math.PI * 0.46) * fall);
            bg.rotation.z = 0.3 * fall;
            bg.position.y = -0.16 * (1 - fall) + 0.15 * fall;
            bg.position.z = -0.1 - 0.12 * fall;
            parts.headGroup.rotation.x = 0.48 * (1 - fall);
            parts.leftArm.rotation.set(-0.75 * (1 - fall), 0, 1.05 * fall);
            parts.rightArm.rotation.set(0.6 * (1 - fall), 0, -1.05 * fall);
          }

          if (p >= 1) {
            applyExpression('ko');
            // Lock clean final lying pose
            bg.rotation.set(-Math.PI * 0.46, 0, 0.3);
            bg.position.set(0, 0.15, -0.22);
            parts.headGroup.rotation.set(0, 0, 0);
            parts.leftArm.rotation.set(0, 0, 1.05);
            parts.rightArm.rotation.set(0, 0, -1.05);
            deathHold = true;
            finishPendingPose();
          }
        }
      } else if (currentPose === 'bow') {
        // One-shot (~0.75s): dignified samurai bow forward, pause, rise cleanly
        const dur = reducedMotion ? 0.35 : 0.75;
        const p = Math.min(1, poseTime / dur);
        let depth = 0;
        if (p < 0.35) {
          const k = p / 0.35;
          depth = k * k * (3 - 2 * k);
        } else if (p < 0.68) {
          depth = 1;
        } else {
          const k = (p - 0.68) / 0.32;
          depth = 1 - k * k * (3 - 2 * k);
        }
        bg.rotation.x = 0.46 * depth * amp;
        bg.position.z = 0.06 * depth * amp;
        parts.headGroup.rotation.x = 0.24 * depth * amp;
        parts.leftArm.rotation.set(0.18 * depth, 0, 0.08 * depth);
        parts.rightArm.rotation.set(0.24 * depth, 0, -0.08 * depth);
        wg.rotation.set(wb.x + 0.15 * depth, wb.y, wb.z - 0.2 * depth);
        if (p >= 1) {
          resetPoseTransforms();
          currentPose = 'idle';
          applyExpression('happy');
          finishPendingPose();
        }
      } else if (currentPose === 'attack') {
        // One-shot wind-up + forward lunge along +Z + recovery (~0.52s)
        const dur = reducedMotion ? 0.28 : 0.52;
        const p = Math.min(1, poseTime / dur);
        if (p < 0.38) {
          const k = p / 0.38;
          bg.position.z = -0.2 * k * amp;
          bg.position.y = -0.04 * k * amp;
          bg.rotation.x = -0.2 * k * amp;
          bg.scale.set(1 + 0.1 * k * amp, 1 - 0.12 * k * amp, 1 + 0.1 * k * amp);
          parts.rightArm.rotation.x = -1.65 * k;
          parts.leftArm.rotation.x = 0.45 * k;
          wg.rotation.set(wb.x - 0.4 * k, wb.y, wb.z);
        } else if (p < 0.68) {
          const k = (p - 0.38) / 0.3;
          const easeOut = 1 - (1 - k) * (1 - k);
          bg.position.z = (-0.2 + 0.68 * easeOut) * amp;
          bg.position.y = Math.sin(k * Math.PI) * 0.16 * amp;
          bg.rotation.x = (-0.2 + 0.52 * easeOut) * amp;
          bg.scale.set(1 - 0.08 * easeOut * amp, 1 + 0.12 * easeOut * amp, 1 + 0.14 * easeOut * amp);
          parts.rightArm.rotation.x = -1.65 + 2.5 * easeOut;
          parts.leftArm.rotation.x = 0.45 - 0.85 * easeOut;
          wg.rotation.set(wb.x - 0.4 + 1.45 * easeOut, wb.y, wb.z + 0.4 * easeOut);
        } else {
          const inv = 1 - (p - 0.68) / 0.32;
          bg.position.z = 0.48 * inv * amp;
          bg.position.y = 0;
          bg.rotation.x = 0.32 * inv * amp;
          bg.scale.set(1 - 0.08 * inv * amp, 1 + 0.12 * inv * amp, 1 + 0.14 * inv * amp);
          parts.rightArm.rotation.x = 0.85 * inv;
          parts.leftArm.rotation.x = -0.4 * inv;
          wg.rotation.set(wb.x + 1.05 * inv, wb.y, wb.z + 0.4 * inv);
        }
        if (p >= 1) {
          resetPoseTransforms();
          currentPose = 'idle';
          applyExpression('happy');
          finishPendingPose();
        }
      } else if (currentPose === 'hit') {
        const dur = reducedMotion ? 0.2 : 0.38;
        const p = Math.min(1, poseTime / dur);
        const env = Math.sin(p * Math.PI);
        bg.position.z = -0.24 * env * amp;
        bg.position.y = 0.09 * env * amp;
        bg.rotation.x = -0.38 * env * amp;
        bg.rotation.z = Math.sin(p * Math.PI * 5) * 0.14 * env * amp;
        bg.scale.set(1 + 0.14 * env * amp, 1 - 0.16 * env * amp, 1 + 0.14 * env * amp);
        parts.leftArm.rotation.z = 0.85 * env;
        parts.rightArm.rotation.z = -0.85 * env;
        if (p >= 1) {
          resetPoseTransforms();
          currentPose = 'idle';
          applyExpression('happy');
          finishPendingPose();
        }
      } else if (currentPose === 'faint') {
        const dur = reducedMotion ? 0.3 : 0.65;
        const p = Math.min(1, poseTime / dur);
        if (!faintHold) {
          if (p < 0.3) {
            const k = p / 0.3;
            bg.position.y = Math.sin(k * Math.PI) * 0.15 * amp;
            bg.rotation.z = Math.sin(k * Math.PI * 3) * 0.24 * amp;
            bg.rotation.x = -0.2 * k;
          } else {
            const k = (p - 0.3) / 0.7;
            const bounce = k < 0.8 ? (k / 0.8) * (k / 0.8) : 1 - Math.sin(((k - 0.8) / 0.2) * Math.PI) * 0.08;
            bg.rotation.x = -0.2 - bounce * (Math.PI * 0.44);
            bg.rotation.z = bounce * 0.28;
            bg.position.y = 0.14 * (1 - bounce) + 0.13 * bounce;
            bg.position.z = -0.18 * bounce;
          }
          parts.leftArm.rotation.z = 1.05 * p;
          parts.rightArm.rotation.z = -1.05 * p;
          if (p >= 1) {
            faintHold = true;
            finishPendingPose();
          }
        }
      } else if (currentPose === 'victory') {
        const firstDur = reducedMotion ? 0.35 : 0.82;
        const cycle = (poseTime * 2.4) % 1;
        const hop = Math.sin(cycle * Math.PI) * 0.3 * amp;
        bg.position.y = hop;
        bg.rotation.y = Math.sin(poseTime * 3.2) * 0.2 * amp;
        const stretch = 1 + Math.sin(cycle * Math.PI) * 0.11 * amp;
        bg.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
        parts.leftArm.rotation.z = 1.2 + Math.sin(poseTime * 10) * 0.18 * amp;
        parts.rightArm.rotation.z = -1.2 - Math.sin(poseTime * 10) * 0.18 * amp;
        parts.leftArm.rotation.x = -0.45;
        parts.rightArm.rotation.x = -0.65;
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
      weaponTip: parts.weaponTip,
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
      monFlagTex.w.dispose();
      monFlagTex.b.dispose();
      monEmblemTex.w.dispose();
      monEmblemTex.b.dispose();
    },
  };
}
