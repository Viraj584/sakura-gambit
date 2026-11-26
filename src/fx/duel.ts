import * as THREE from 'three';
import { Chess, type Square as ChessSquare } from 'chess.js';
import type { BoardScene, Color, GameEvent, GameState, MoveInfo, PiecePose, PieceRig, PieceType, Square } from '../contracts';
import { type FxClock, ease } from './clock';
import type { SfxSynth } from './audio';
import { type Particles, Shape } from './particles';
import type { Shapes } from './shapes';
import { type Overlay, SHOUT } from './overlay';

/** Everything the duel choreographer borrows from the Director. */
export interface FxKit {
  scene: BoardScene;
  clock: FxClock;
  sfx: SfxSynth;
  particles: Particles;
  shapes: Shapes;
  ui: Overlay;
  reduced(): boolean;
  dur(s: number): number;
  setSlowMo(scale: number): void;
  screen(p: THREE.Vector3): { x: number; y: number };
}

type Ev<K extends GameEvent['kind']> = Extract<GameEvent, { kind: K }>;

/** Material value used to decide how long a duel lasts (underdog wins get a longer fight). */
export const VALUE: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

export const CLAN = {
  w: { name: 'CRIMSON SUN', steel: '#ffd9a0', glow: '#ff5a36', accent: '#ffcf4a', petals: ['#ff3b4f', '#c2122f', '#ff8a8a', '#ffd0d0'] },
  b: { name: 'INDIGO MOON', steel: '#cfe3ff', glow: '#6b7bff', accent: '#9fd8ff', petals: ['#5b4bd8', '#2c2470', '#a99cff', '#dcd6ff'] },
} as const;

const CHEST = 0.6;

/** Number of blow-exchange rounds before the finisher. */
export function duelRounds(attacker: PieceType, defender: PieceType, reduced: boolean): number {
  if (reduced || attacker === 'r') return 0; // the yagura archer fights at range
  if (defender === 'p' && attacker !== 'p') return 1;
  return VALUE[defender] >= VALUE[attacker] ? 2 : 1;
}

/** Point where the attacker stops in front of the defender (spacing in world units). */
export function meetPoint(attacker: THREE.Vector3, defender: THREE.Vector3, spacing = 0.55): THREE.Vector3 {
  const dir = defender.clone().sub(attacker).setY(0);
  const len = dir.length();
  if (len < 1e-6) return attacker.clone();
  dir.divideScalar(len);
  return defender.clone().addScaledVector(dir, -Math.min(spacing, len));
}

/**
 * Samurai duel and checkmate choreography. The capturing piece ALWAYS wins.
 * Moves rig roots freely (ADR-6) and restores rotation / re-keys squares at the end.
 */
export class Duels {
  constructor(private k: FxKit) {}

  // ───────────────────────── primitives ─────────────────────────

  /** Pose with a timeout so a missing / looping pose can never stall a cinematic. */
  private pose(rig: PieceRig, p: PiecePose, max = 1.2): Promise<void> {
    return Promise.race([this.k.clock.guard(rig.setPose(p)), this.k.clock.wait(max)]).then(() => undefined);
  }

  private moveRoot(rig: PieceRig, to: THREE.Vector3, seconds: number, e = ease.inOutCubic): Promise<void> {
    const from = rig.root.position.clone();
    return this.k.clock.tween(seconds, (p) => {
      rig.root.position.lerpVectors(from, to, p);
    }, e);
  }

  private chest(rig: PieceRig): THREE.Vector3 {
    return rig.root.position.clone().add(new THREE.Vector3(0, CHEST, 0));
  }

  private tipOrChest(rig: PieceRig): THREE.Vector3 {
    if (rig.weaponTip) {
      rig.weaponTip.updateWorldMatrix(true, false);
      return new THREE.Vector3().setFromMatrixPosition(rig.weaponTip.matrixWorld);
    }
    return this.chest(rig);
  }

  /** Glowing streak following the weapon tip while a swing plays. */
  private weaponTrail(rig: PieceRig, color: string, seconds: number): void {
    if (this.k.reduced() || this.k.clock.isSkipping) return;
    void this.k.clock.tween(seconds, () => {
      this.k.particles.emit({ at: this.tipOrChest(rig), count: 2, shape: Shape.circle, colors: [color, '#ffffff'], speed: [0, 0.15], drag: 6, life: [0.12, 0.22], size: [0.1, 0.16] });
    }, ease.linear);
  }

  /** Steel-on-steel contact: sparks, ring, small shake. */
  private clash(at: THREE.Vector3, color: string, big = false): void {
    const { sfx, particles, scene } = this.k;
    if (this.k.clock.isSkipping) return;
    sfx.play('clash');
    particles.emit({ at, count: big ? 60 : 30, shape: Shape.spark, colors: ['#ffffff', '#ffe08a', color], speed: [3, big ? 8 : 6], drag: 3, gravity: 3, life: [0.2, 0.45], size: [0.3, 0.5] });
    particles.emit({ at, count: 8, shape: Shape.star, colors: ['#ffffff'], speed: [0.2, 0.6], life: [0.1, 0.2], size: [0.3, 0.5] });
    if (!this.k.reduced()) {
      scene.camera_shake(big ? 0.12 : 0.05, big ? 0.3 : 0.15);
      scene.setPost({ flash: big ? 0.45 : 0.2 });
      void this.k.clock.tween(0.18, (p) => scene.setPost({ flash: (big ? 0.45 : 0.2) * (1 - p) }));
    }
  }

  /** Kill hit: crimson petals + ink spray in the victim's clan colours. */
  private wound(victim: PieceRig, from: THREE.Vector3): void {
    if (this.k.clock.isSkipping) return;
    const at = this.chest(victim);
    const away = at.clone().sub(from).setY(0).normalize().multiplyScalar(2.2).setY(0.8);
    const pet = CLAN[victim.color].petals;
    this.k.sfx.play('impact');
    this.k.particles.emit({ at, count: 40, shape: Shape.petal, colors: [...pet], speed: [0.8, 2.2], bias: away, gravity: 1.4, drag: 1.2, life: [1, 1.8], size: [0.14, 0.24], spin: 7 });
    this.k.particles.emit({ at, count: 26, shape: Shape.spark, colors: ['#ffffff', CLAN[victim.color].glow], speed: [4, 9], drag: 3, life: [0.2, 0.4], size: [0.4, 0.7] });
    victim.setAura('#ffffff', 2.5);
    void this.k.clock.tween(0.3, (p) => victim.setAura('#ffffff', 2.5 * (1 - p)));
  }

  // ───────────────────────── captures ─────────────────────────

  /**
   * Full duel. Attacker ends on `m.to` (re-keyed) when the victim stood there;
   * for en passant (victim elsewhere) the attacker returns home and the caller moves it.
   */
  async capture(m: MoveInfo): Promise<void> {
    const { scene, clock, sfx, ui } = this.k;
    const reduced = this.k.reduced();
    const victimSq = m.capturedSquare ?? m.to;
    const A = scene.getRig(m.from);
    const D = scene.getRig(victimSq);
    if (!A || !D) {
      scene.removeRig(victimSq);
      if (A && victimSq === m.to) await clock.guard(scene.animateRigTo(m.from, m.to, { duration: 0.3, arc: 0.3 }));
      return;
    }
    const aHome = A.root.position.clone();
    const dHome = D.root.position.clone();
    const aRot = A.root.rotation.y;
    const clan = CLAN[m.color];
    const rounds = duelRounds(A.type, D.type, reduced);
    const major = VALUE[D.type] >= 3 || VALUE[A.type] < VALUE[D.type];

    // 1. Face-off
    A.faceTowards(dHome);
    D.faceTowards(aHome);
    sfx.play('taiko');
    void A.setPose('guard');
    void D.setPose('guard');
    A.setAura(clan.glow, 0.6);
    const mid = aHome.clone().lerp(dHome, 0.5);
    if (!reduced) {
      void clock.guard(scene.camera_focus(meetPoint(aHome, dHome, 0.3), { distance: 5.2, duration: 0.45 }));
      if (major) void ui.shout('DUEL', { kanji: '決闘', style: m.color === 'w' ? SHOUT.danger : SHOUT.dusk, hold: 0.35, top: '20%' });
    }
    await clock.wait(this.k.dur(0.4));
    if (clock.isSkipping) return; // director reconciliation applies the final state

    // 2. Approach (melee pieces close the distance; the archer stays put)
    const meet = meetPoint(aHome, dHome, 0.55);
    if (A.type !== 'r' && aHome.distanceTo(meet) > 0.05) {
      void A.setPose('charge');
      sfx.play('whoosh');
      if (!reduced) void this.ghosts(A, clan.glow, 0.3);
      const squares = aHome.distanceTo(dHome);
      await Promise.all([
        this.moveRoot(A, meet, this.k.dur(0.18 + 0.05 * squares), ease.inCubic),
        this.moveRoot(D, dHome.clone().lerp(aHome, 0.06), this.k.dur(0.2)),
      ]);
      void A.setPose('guard');
    }

    if (clock.isSkipping) return;

    // 3. Exchange of blows (defender attacks first: the attacker earns the win)
    for (let r = 0; r < rounds && !clock.isSkipping; r++) {
      await this.exchange(D, A, CLAN[D.color].steel);
      if (clock.isSkipping) break;
      await this.exchange(A, D, clan.steel);
      if (clock.isSkipping) break;
      if (r === rounds - 1 && rounds > 1) await this.bind(A, D, clan.glow);
    }

    if (clock.isSkipping) return;

    // 4. Finisher by attacker type
    await this.finisher(A, D, clan.glow);
    if (clock.isSkipping) return;

    // 5. Death
    A.setAura(null);
    sfx.play('thud');
    const death = this.pose(D, 'death', 1.4);
    await death;
    const pet = CLAN[D.color].petals;
    await clock.tween(this.k.dur(0.6), (p) => {
      D.setDissolve(p);
      if (Math.random() < 0.5) {
        this.k.particles.emit({ at: D.root.position.clone().setY(D.root.position.y + 0.2), count: 2, shape: Shape.petal, colors: [...pet], speed: [0.2, 0.6], bias: new THREE.Vector3(0, 1, 0), radius: 0.3, gravity: -0.2, drag: 1, life: [1, 1.8], size: [0.12, 0.2], spin: 4 });
      }
    }, ease.inCubic);
    scene.removeRig(victimSq);

    // 6. Winner claims the square, or returns home for en passant
    if (victimSq === m.to) {
      A.faceTowards(dHome);
      await this.moveRoot(A, dHome, this.k.dur(0.3));
      scene.moveRigInstant(m.from, m.to);
    } else {
      await this.moveRoot(A, aHome, this.k.dur(0.25));
    }
    A.root.rotation.y = aRot;
    if (major && !reduced) await this.pose(A, 'bow', 0.9);
    void A.setPose('idle');
    if (!reduced) void clock.guard(scene.camera_reset({ duration: 0.5 }));
  }

  /** One swing from `atk`, blocked by `def`. */
  private async exchange(atk: PieceRig, def: PieceRig, steel: string): Promise<void> {
    const { clock, sfx } = this.k;
    if (clock.isSkipping) return;
    sfx.play('kiai');
    void this.pose(atk, 'strike', 0.5);
    this.weaponTrail(atk, steel, 0.3);
    await clock.wait(0.17);
    if (clock.isSkipping) return;
    void this.pose(def, 'parry', 0.4);
    const contact = this.chest(atk).lerp(this.chest(def), 0.5).add(new THREE.Vector3(0, 0.15, 0));
    this.clash(contact, steel);
    // recoil the blocker a hair, then settle
    const back = def.root.position.clone().sub(atk.root.position).setY(0).normalize().multiplyScalar(0.08);
    const home = def.root.position.clone();
    await this.moveRoot(def, home.clone().add(back), 0.08, ease.outCubic);
    await this.moveRoot(def, home, 0.12);
    await clock.wait(0.08);
  }

  /** Blade-lock: both push in, sparks stream, then they spring apart. */
  private async bind(A: PieceRig, D: PieceRig, glow: string): Promise<void> {
    const { clock, sfx } = this.k;
    const a0 = A.root.position.clone();
    const d0 = D.root.position.clone();
    const mid = a0.clone().lerp(d0, 0.5);
    if (clock.isSkipping) return;
    sfx.play('clash');
    void A.setPose('guard');
    void D.setPose('guard');
    if (!this.k.reduced()) this.k.setSlowMo(0.5);
    await clock.tween(0.45, (p) => {
      A.root.position.lerpVectors(a0, mid, 0.25 * p);
      D.root.position.lerpVectors(d0, mid, 0.25 * p);
      if (Math.random() < 0.6) {
        this.k.particles.emit({ at: mid.clone().setY(mid.y + CHEST + 0.15), count: 3, shape: Shape.spark, colors: ['#ffffff', '#ffe08a', glow], speed: [2, 5], gravity: 3, drag: 3, life: [0.15, 0.3], size: [0.25, 0.4] });
      }
    }, ease.linear);
    this.k.setSlowMo(1);
    if (clock.isSkipping) return;
    this.clash(mid.clone().setY(mid.y + CHEST + 0.15), glow, true);
    await Promise.all([this.moveRoot(A, a0, 0.18, ease.outCubic), this.moveRoot(D, d0, 0.18, ease.outCubic)]);
  }

  private async finisher(A: PieceRig, D: PieceRig, glow: string): Promise<void> {
    const { clock, sfx, shapes, ui, scene } = this.k;
    const reduced = this.k.reduced();
    const aPos = A.root.position.clone();
    const dPos = D.root.position.clone();
    const dir = dPos.clone().sub(aPos).setY(0).normalize();
    const hit = this.chest(D);

    switch (A.type) {
      case 'p': {
        // Yari thrust: lunge, piercing jab
        sfx.play('kiai');
        void this.pose(A, 'strike', 0.5);
        await this.moveRoot(A, aPos.clone().addScaledVector(dir, 0.28), 0.12, ease.inCubic);
        void shapes.slash(hit, '#fff2d0', 0.45, Math.PI / 2);
        break;
      }
      case 'n': {
        // Cavalry charge straight through the defender
        void A.setPose('charge');
        sfx.play('whoosh');
        void this.ghosts(A, glow, 0.3);
        const through = dPos.clone().addScaledVector(dir, 0.75);
        void this.pose(A, 'strike', 0.4);
        await this.moveRoot(A, through, this.k.dur(0.24), ease.inCubic);
        void shapes.slash(hit, glow, 0.8, 0.3);
        // wheel the horse around
        A.faceTowards(dPos);
        await this.moveRoot(A, dPos.clone().addScaledVector(dir, 0.55), 0.15);
        break;
      }
      case 'b': {
        // Naginata spinning sweep
        sfx.play('whoosh');
        void this.pose(A, 'strike', 0.6);
        const r0 = A.root.rotation.y;
        await clock.tween(this.k.dur(0.4), (p) => {
          A.root.rotation.y = r0 + p * Math.PI * 2;
        }, ease.inOutCubic);
        A.root.rotation.y = r0;
        void shapes.slash(hit, glow, 0.9, 0);
        void shapes.slash(hit, '#ffffff', 0.75, Math.PI);
        break;
      }
      case 'r': {
        // Yagura archer volley: two arrows parried, the third lands
        const from = this.tipOrChest(A).add(new THREE.Vector3(0, 0.4, 0));
        for (let i = 0; i < 3 && !clock.isSkipping; i++) {
          sfx.play('arrow');
          const target = this.chest(D).add(new THREE.Vector3((Math.random() - 0.5) * 0.15, 0.1, 0));
          await shapes.arrow(from, target, this.k.dur(0.3), 0.5);
          if (i < 2 && !reduced) {
            void this.pose(D, 'parry', 0.35);
            this.clash(target, '#ffd9a0');
            await clock.wait(0.12);
          }
        }
        break;
      }
      case 'q': {
        // Onna-musha flurry: three rapid cuts
        for (let i = 0; i < (reduced ? 1 : 3) && !clock.isSkipping; i++) {
          sfx.play(i === 2 ? 'kiai' : 'slash');
          void this.pose(A, 'strike', 0.3);
          this.weaponTrail(A, glow, 0.15);
          void shapes.slash(hit, i % 2 ? '#ffffff' : glow, 0.75 + i * 0.1, i * 1.1);
          if (i < 2) {
            void this.pose(D, 'stagger', 0.3);
            await clock.wait(0.14);
          }
        }
        break;
      }
      case 'k': {
        // Iaido: draw, pass through in a blink, freeze back-to-back, then the cut lands
        sfx.play('draw-sword');
        await clock.wait(this.k.dur(0.25));
        if (!reduced) this.k.setSlowMo(0.3);
        void this.ghosts(A, '#ffd36e', 0.2);
        const through = dPos.clone().addScaledVector(dir, 0.6);
        void this.pose(A, 'strike', 0.4);
        await this.moveRoot(A, through, 0.07, ease.inCubic);
        void A.setPose('guard');
        if (!reduced) await clock.wait(0.18); // the frozen moment
        this.k.setSlowMo(1);
        void shapes.slash(hit, '#ffd36e', 1.1, -0.4);
        break;
      }
      default: {
        void this.pose(A, 'strike', 0.4);
        void shapes.slash(hit, glow, 0.7);
      }
    }

    if (clock.isSkipping) return;
    // The killing blow lands.
    if (!reduced) void ui.impactFrame();
    this.wound(D, A.root.position);
    void this.pose(D, 'stagger', 0.3);
    if (!reduced) scene.camera_shake(0.12, 0.3);
    await clock.wait(0.2);
    // Knight / king end past the defender: turn back so they finish facing the square they claim.
    A.faceTowards(dPos);
  }

  /** After-image ghosts while a rig moves. */
  private async ghosts(rig: PieceRig, color: string, seconds: number): Promise<void> {
    const n = Math.max(1, Math.round(seconds / 0.05));
    for (let i = 0; i < n && !this.k.clock.isSkipping; i++) {
      void this.k.shapes.ghost(rig.root, color, 0.3, 0.45);
      await this.k.clock.wait(0.05);
    }
  }

  // ───────────────────────── check / checkmate ─────────────────────────

  /**
   * Check: the real checking piece (resolved from the final position, so discovered and
   * castling checks work) points its weapon at the worried king.
   * Returns a release fn that restores both rigs' pre-cinematic facing (ADR-6).
   */
  async checkStance(e: Ev<'check'>): Promise<() => void> {
    const { scene } = this.k;
    const king = scene.getRig(e.kingSquare);
    const sq = pickChecker(findCheckers(e.state.fen, e.kingSquare, e.move.color), e.move.to);
    const atk = sq ? scene.getRig(sq) : undefined;
    const kingYaw = king?.root.rotation.y;
    const atkYaw = atk?.root.rotation.y;
    this.k.sfx.play('taiko');
    if (atk) {
      atk.faceTowards(scene.squareToWorld(e.kingSquare));
      void atk.setPose('menace');
      atk.setAura(CLAN[e.move.color].glow, 1);
    }
    if (king && atk) king.faceTowards(atk.root.position);
    void king?.setPose('worried');
    return () => {
      if (atk) {
        void atk.setPose('idle');
        atk.setAura(null);
        if (atkYaw !== undefined) atk.root.rotation.y = atkYaw;
      }
      if (king && kingYaw !== undefined) king.root.rotation.y = kingYaw;
    };
  }

  /**
   * Checkmate: the king cowers and backs away from the real mating piece — into the board
   * edge, or (interior mates) into a ring of yari stakes while the attackers that seal its
   * escape squares close in. The mating piece stalks in, the king searches for an exit,
   * then the final strike lands. Every phase short-circuits on skip.
   */
  async checkmate(e: Ev<'checkmate'>): Promise<void> {
    const { scene, clock, sfx, ui, particles, shapes } = this.k;
    const reduced = this.k.reduced();
    const skipped = () => clock.isSkipping;
    const king = scene.getRig(e.kingSquare);
    const checkers = findCheckers(e.state.fen, e.kingSquare, e.winner);
    const mSq = pickChecker(checkers, e.move.to);
    const M = mSq ? scene.getRig(mSq) : undefined;
    const win = CLAN[e.winner];
    if (!king || !M || !mSq) return;

    const frame = boardFrame(scene);
    const kHome = king.root.position.clone();
    const mHome = M.root.position.clone();
    const { target: corner, interior } = retreatTarget(kHome, mHome, frame);

    // Camera keeps king and mating piece in frame.
    const frameBoth = (a: THREE.Vector3, b: THREE.Vector3, duration: number) => {
      if (reduced) return;
      const mid = a.clone().lerp(b, 0.5);
      void clock.guard(scene.camera_focus(mid, { distance: Math.max(5, 4 + a.distanceTo(b) * 1.3), duration }));
    };

    // 1. Terror: king cowers and backs away, heartbeat drums
    king.faceTowards(mHome);
    void king.setPose('cower');
    king.setAura('#ff2a4f', 1.2);
    frameBoth(kHome, mHome, 0.8);
    if (!reduced) scene.setPost({ vignette: 0.9, saturation: 0.75 });
    const beats = (async () => {
      for (let i = 0; i < 5 && !skipped(); i++) {
        sfx.play('heartbeat');
        await clock.wait(0.55 - i * 0.07);
      }
    })();
    void ui.shout('NO ESCAPE', { kanji: '逃げ場なし', style: SHOUT.danger, hold: 0.9, top: '18%' });
    particles.emit({ at: this.chest(king).add(new THREE.Vector3(0, 0.45, 0)), count: 10, shape: Shape.circle, colors: ['#bfe9ff', '#ffffff'], speed: [0.4, 0.9], bias: new THREE.Vector3(0, 0.8, 0), gravity: 3, life: [0.5, 0.8], size: [0.07, 0.11] });
    await this.moveRoot(king, corner, this.k.dur(0.9), ease.outCubic);
    if (skipped()) return;

    let stakes: { fade: () => Promise<void> } | null = null;
    try {
      // 2. The net closes. Pieces sealing the king's escape squares advance and menace.
      //    Interior mates get a visible obstruction: a ring of yari stakes bursting from the ground.
      const net = netSquares(e.state.fen, e.kingSquare, e.winner).filter((s) => s !== mSq);
      if (interior) {
        sfx.play('boom');
        stakes = shapes.stakeRing(corner, win.glow, frame.square * 0.62, mHome);
      }
      for (const sq of net) {
        const rig = scene.getRig(sq);
        if (!rig) continue;
        rig.faceTowards(corner);
        void rig.setPose('menace');
        const p0 = rig.root.position.clone();
        void this.moveRoot(rig, p0.lerp(corner, Math.min(0.3, frame.square * 0.35 / Math.max(1e-3, p0.distanceTo(corner)))), this.k.dur(0.8));
      }
      M.faceTowards(corner);
      void M.setPose('menace');
      M.setAura(win.glow, 1.2);
      const stalk = meetPoint(mHome, corner, 0.65);
      frameBoth(corner, stalk, 1.1);
      await this.moveRoot(M, stalk, this.k.dur(1.1), ease.inOutCubic);
      if (skipped()) return;

      // 3. The king looks left and right for an escape
      if (!reduced) {
        const r0 = king.root.rotation.y;
        await clock.tween(0.7, (p) => {
          king.root.rotation.y = r0 + Math.sin(p * Math.PI * 3) * 0.6;
        }, ease.linear);
        king.root.rotation.y = r0;
      }
      await beats;
      if (skipped()) return;

      // 4. Final strike in slow motion
      if (!reduced) this.k.setSlowMo(0.3);
      sfx.play('draw-sword');
      void this.pose(M, 'strike', 0.6);
      this.weaponTrail(M, win.accent, 0.4);
      await clock.wait(0.18);
      if (skipped()) return;
      if (!reduced) {
        await ui.impactFrame();
        await clock.wait(0.05);
        await ui.impactFrame();
      }
      if (skipped()) return;
      void shapes.slash(this.chest(king), win.accent, 1.3, -0.5);
      void shapes.slash(this.chest(king), '#ffffff', 1.15, 1.1);
      sfx.play('mate');
      this.wound(king, M.root.position);
      void shapes.shockwave(king.root.position, win.glow, 3.5, 0.9);
      if (!reduced) scene.camera_shake(0.25, 0.6);
      void ui.flash('#fff1e0', 0.6, 600);
      king.setAura(null);
      M.setAura(null);
      void stakes?.fade();
      const fall = this.pose(king, 'death', 1.6);
      await clock.wait(0.3);
      this.k.setSlowMo(1);
      scene.setPost({ vignette: 0.5, saturation: 1 });
      if (skipped()) return;

      // 5. Honour: the victor bows to the fallen lord; the army cheers; losers cower
      const banner = ui.banner('CHECKMATE', { kanji: '詰み', sub: `${win.name} CLAN WINS`, hold: 2.4 });
      await fall;
      if (skipped()) return;
      await this.pose(M, 'bow', 1);
      applyMateTableau(scene, e.state, e.kingSquare, { stagger: (fn) => void clock.wait(Math.random() * 0.3).then(fn), skipKing: true });
      sfx.play('taiko');
      if (!reduced) void clock.guard(scene.camera_reset({ duration: 1.2 }));
      await banner;
      scene.setPost({ vignette: 0 });
    } finally {
      void stakes?.fade();
    }
  }
}

// ───────────────────────── pure helpers (tested) ─────────────────────────

const FILES = 'abcdefgh';

/** Squares of `by` pieces attacking `square` in the position `fen` (empty on bad input). */
export function findCheckers(fen: string, square: Square, by: Color): Square[] {
  try {
    return new Chess(fen).attackers(square as ChessSquare, by);
  } catch {
    return [];
  }
}

/** Prefer the moved piece when it is itself a checker, else the first real checker. */
export function pickChecker(checkers: Square[], moved: Square): Square | undefined {
  return checkers.includes(moved) ? moved : checkers[0];
}

/** Pieces of `by` that attack the king's flight squares: the mating net. */
export function netSquares(fen: string, kingSquare: Square, by: Color): Square[] {
  const f = FILES.indexOf(kingSquare[0]);
  const r = Number(kingSquare[1]);
  const out = new Set<Square>();
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (!df && !dr) continue;
      const nf = f + df;
      const nr = r + dr;
      if (nf < 0 || nf > 7 || nr < 1 || nr > 8) continue;
      for (const s of findCheckers(fen, `${FILES[nf]}${nr}`, by)) out.add(s);
    }
  }
  return [...out];
}

export interface BoardFrame {
  center: THREE.Vector3;
  /** Distance from centre to the playing-area edge. */
  half: number;
  square: number;
}

export function boardFrame(scene: Pick<BoardScene, 'squareToWorld'>): BoardFrame {
  const a1 = scene.squareToWorld('a1');
  const h8 = scene.squareToWorld('h8');
  const square = a1.distanceTo(scene.squareToWorld('b1'));
  return { center: a1.clone().lerp(h8, 0.5).setY(a1.y), half: square * 4, square };
}

/**
 * Where the mated king retreats: away from the mating piece, up to ~0.8 square, clamped inside
 * the board. `interior` is true when that leaves the king clear of the edge, so the scene
 * needs a staged obstruction to read as "cornered".
 */
export function retreatTarget(king: THREE.Vector3, mater: THREE.Vector3, frame: BoardFrame): { target: THREE.Vector3; interior: boolean } {
  const away = king.clone().sub(mater).setY(0);
  if (away.lengthSq() < 1e-8) away.set(0, 0, 1);
  away.normalize();
  const target = king.clone().addScaledVector(away, frame.square * 0.8);
  const lim = frame.half - frame.square * 0.25;
  target.x = THREE.MathUtils.clamp(target.x, frame.center.x - lim, frame.center.x + lim);
  target.z = THREE.MathUtils.clamp(target.z, frame.center.z - lim, frame.center.z + lim);
  const edgeGap = Math.min(lim - Math.abs(target.x - frame.center.x), lim - Math.abs(target.z - frame.center.z));
  return { target, interior: edgeGap > frame.square * 0.4 };
}

/**
 * Final checkmate poses, shared by the live cinematic and by skip/rebuild:
 * mated king lies dead, winners cheer, other losers cower.
 */
export function applyMateTableau(
  scene: Pick<BoardScene, 'getRig'>,
  state: GameState,
  kingSquare: Square,
  opts: { stagger?: (fn: () => void) => void; skipKing?: boolean } = {},
): void {
  const run = opts.stagger ?? ((fn: () => void) => fn());
  state.board.forEach((row, r) => row.forEach((p, f) => {
    if (!p) return;
    const sq = `${FILES[f]}${8 - r}`;
    const rig = scene.getRig(sq);
    if (!rig) return;
    if (sq === kingSquare) {
      if (!opts.skipKing) void rig.setPose('death');
    } else if (p.color === state.winner) {
      run(() => void rig.setPose('victory'));
    } else {
      void rig.setPose('cower');
    }
  }));
}

export type { Square };
