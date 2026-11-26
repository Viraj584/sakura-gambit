import * as THREE from 'three';
import type {
  BoardScene, Color, FxDirector, GameEvent, GameState, MoveInfo, Piece, PieceType, Square,
} from '../contracts';
import { FxClock, ease } from './clock';
import { SfxSynth } from './audio';
import { Particles, Shape } from './particles';
import { Shapes } from './shapes';
import { Overlay, SHOUT, type ShoutStyle } from './overlay';

type Ev<K extends GameEvent['kind']> = Extract<GameEvent, { kind: K }>;

/** Per-side palettes: Dawn (white) and Dusk (black). */
const SIDE = {
  w: { main: '#ff7ab8', accent: '#ffd36e', light: '#fff4e6', petals: ['#ffc1dc', '#ff9cc8', '#fff0f6', '#ffd36e'], shout: SHOUT.dawn, name: 'DAWN' },
  b: { main: '#8f6bff', accent: '#5ff3ff', light: '#d9d2ff', petals: ['#b9a4ff', '#7a6bff', '#5ff3ff', '#e5dcff'], shout: SHOUT.dusk, name: 'DUSK' },
} as const;

const PIECE_NAME: Record<PieceType, string> = {
  p: 'PAWN', n: 'KNIGHT', b: 'BISHOP', r: 'ROOK', q: 'QUEEN', k: 'KING',
};

/** Attack flavor per attacking piece type. */
const ATTACK: Record<PieceType, { label: string; color: string; shape: number; radius: number; boom: boolean }> = {
  p: { label: 'Kunai Strike', color: '#bff8ff', shape: Shape.spark, radius: 0.55, boom: false },
  n: { label: 'Fox-Fire', color: '#4fd8ff', shape: Shape.circle, radius: 0.7, boom: false },
  b: { label: 'Talisman Seal', color: '#ff5470', shape: Shape.star, radius: 0.7, boom: false },
  r: { label: 'Fortress Cannon', color: '#ffae42', shape: Shape.spark, radius: 0.9, boom: true },
  q: { label: 'Starlight Burst', color: '#ff8de0', shape: Shape.star, radius: 0.95, boom: false },
  k: { label: 'Imperial Crescent', color: '#ffd36e', shape: Shape.spark, radius: 1.05, boom: true },
};

export class Director implements FxDirector {
  readonly overlay: HTMLElement;
  private clock = new FxClock();
  private sfx = new SfxSynth();
  private particles: Particles;
  private shapes: Shapes;
  private ui: Overlay;
  private reduced = false;
  private worried: Square | null = null;
  private offFrame: () => void;
  private resizeObs?: ResizeObserver;
  private disposed = false;

  constructor(private scene: BoardScene, overlayParent: HTMLElement) {
    this.ui = new Overlay(overlayParent);
    this.overlay = this.ui.root;
    this.particles = new Particles(scene.fxLayer);
    this.shapes = new Shapes(scene.fxLayer, this.clock, scene.camera);
    let elapsed = 0;
    let last = performance.now();
    this.offFrame = scene.addFrameCallback(() => {
      const now = performance.now();
      const realDt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const dt = realDt * this.clock.timeScale;
      elapsed += dt;
      this.clock.update(now);
      this.particles.update(dt, elapsed);
    });
    const setH = () => this.particles.setViewportHeight(overlayParent.clientHeight || window.innerHeight, scene.camera.fov);
    setH();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObs = new ResizeObserver(setH);
      this.resizeObs.observe(overlayParent);
    }
    const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    if (mq?.matches) this.setReducedMotion(true);
  }

  // ───────────────────────── public API ─────────────────────────

  setReducedMotion(on: boolean): void {
    this.reduced = on;
    this.ui.reduced = on;
    this.particles.setDensity(on ? 0.35 : 1);
  }

  setSound(on: boolean, volume?: number): void {
    this.sfx.setEnabled(on, volume);
  }

  skip(): void {
    this.clock.skip();
    this.ui.clear();
    this.scene.setTimeScale(1);
    this.clock.timeScale = 1;
  }

  async playGameStart(state: GameState): Promise<void> {
    this.begin();
    this.worried = null;
    this.particles.clear();
    this.scene.syncToState(state);
    this.scene.clearHighlights();
    this.sfx.play('start');
    if (!this.reduced) {
      void this.scene.setPerspective(state.turn === 'w' ? 'b' : 'w', false);
      void this.clock.guard(this.scene.setPerspective(state.turn, true));
    } else {
      void this.scene.setPerspective(state.turn, false);
    }
    // Pieces drop in from the sky, back ranks first, with a petal puff on landing.
    const drops: Promise<void>[] = [];
    const squares = this.occupied(state);
    squares.forEach(({ sq }, i) => {
      const rig = this.scene.getRig(sq);
      if (!rig) return;
      const baseY = rig.root.position.y;
      const height = this.reduced ? 0 : 5 + Math.random() * 2;
      rig.root.position.y = baseY + height;
      const delay = this.reduced ? 0 : 0.25 + (i % 16) * 0.035 + (i >= 16 ? 0.25 : 0);
      drops.push(
        this.clock.wait(delay).then(() =>
          this.clock.tween(this.reduced ? 0 : 0.55, (p) => {
            rig.root.position.y = baseY + height * (1 - p);
          }, ease.outBounce).then(() => {
            if (!this.reduced && Math.random() < 0.5) this.puff(this.scene.squareToWorld(sq), state.board ? SIDE[rig.color].petals : [], 6);
          }),
        ),
      );
    });
    const shout = this.ui.shout('SAKURA GAMBIT', { kanji: '始め', sub: 'Dawn moves first · Begin!', style: SHOUT.gold, hold: 1.2 });
    await Promise.all([...drops, shout]);
    this.end(state);
  }

  async playMove(events: GameEvent[]): Promise<void> {
    const moveEv = events.find((e): e is Ev<'move'> => e.kind === 'move');
    if (!moveEv) return;
    const final = events[events.length - 1].state;
    const m = moveEv.move;
    this.begin();
    this.scene.clearHighlights('selected');
    this.scene.clearHighlights('legal');
    this.scene.clearHighlights('hover');
    this.calmWorriedKing();

    const castle = events.find((e): e is Ev<'castle'> => e.kind === 'castle');
    const ep = events.find((e): e is Ev<'enPassant'> => e.kind === 'enPassant');
    const promo = events.find((e): e is Ev<'promotion'> => e.kind === 'promotion');
    const capture = events.find((e): e is Ev<'capture'> => e.kind === 'capture');

    try {
      if (castle) await this.castle(m, castle.side);
      else if (ep) await this.enPassant(m);
      else if (capture) await this.capture(m);
      else await this.quietMove(m);

      if (promo) await this.promote(m);

      const mate = events.find((e): e is Ev<'checkmate'> => e.kind === 'checkmate');
      const check = events.find((e): e is Ev<'check'> => e.kind === 'check');
      const stale = events.find((e): e is Ev<'stalemate'> => e.kind === 'stalemate');
      const draw = events.find((e): e is Ev<'draw'> => e.kind === 'draw');
      if (mate) await this.checkmate(mate);
      else if (check) await this.check(check);
      else if (stale) await this.drawn('STALEMATE', '膠着', 'No legal moves · Draw');
      else if (draw) await this.drawn('DRAW', '引き分け', drawLabel(draw.reason));
    } finally {
      this.end(final, m);
    }
  }

  async playUndo(e: Ev<'undo'>): Promise<void> {
    this.begin();
    this.sfx.play('rewind');
    if (!this.reduced) this.scene.setPost({ aberration: 1, saturation: 0.6 });
    const rig = this.scene.getRig(e.undone.to);
    if (rig && !this.reduced) void this.shapes.ghost(rig.root, '#5ff3ff', 0.5, 0.7);
    await this.ui.vhs(this.reduced ? 0.4 : 0.75);
    this.scene.setPost({ aberration: 0, saturation: 1 });
    this.worried = null;
    const last = e.state.history[e.state.history.length - 1];
    this.end(e.state, last, true);
  }

  playIllegal(from: Square, _to: Square): void {
    this.sfx.play('illegal');
    void this.ui.nope();
    const rig = this.scene.getRig(from);
    if (!rig) return;
    rig.root.updateMatrix();
    const baseX = rig.root.position.x;
    void this.clock.tween(this.reduced ? 0.15 : 0.35, (p) => {
      rig.root.position.x = baseX + (this.reduced ? 0 : Math.sin(p * Math.PI * 8) * 0.08 * (1 - p));
    }, ease.linear);
    if (!this.reduced) this.scene.camera_shake(0.04, 0.2);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.skip();
    this.offFrame();
    this.resizeObs?.disconnect();
    this.particles.dispose();
    this.ui.dispose();
    this.sfx.dispose();
  }

  // ───────────────────────── cinematics ─────────────────────────

  private async quietMove(m: MoveInfo): Promise<void> {
    const rig = this.scene.getRig(m.from);
    if (!rig) return;
    rig.faceTowards(this.scene.squareToWorld(m.to));
    const dist = squareDistance(m.from, m.to);
    const arc = m.piece === 'n' ? 1.3 : m.flags.doublePush ? 0.8 : 0.35 + dist * 0.08;
    if (!this.reduced && (m.piece === 'n' || dist >= 4)) {
      this.sfx.play('whoosh');
      void this.trail(m.from, m.piece === 'n' ? '#4fd8ff' : SIDE[m.color].main, 0.45);
    }
    await this.clock.guard(this.scene.animateRigTo(m.from, m.to, { duration: this.dur(0.35 + dist * 0.04), arc }));
    this.sfx.play('move');
    this.puff(this.scene.squareToWorld(m.to), ['#f3e6ff', '#ffe0ef', SIDE[m.color].light], 10);
    if (m.piece === 'n' && !this.reduced) {
      this.sfx.play('foxfire');
      this.particles.emit({ at: this.scene.squareToWorld(m.to).add(new THREE.Vector3(0, 0.4, 0)), count: 18, shape: Shape.circle, colors: ['#4fd8ff', '#a8f0ff'], speed: [0.3, 0.8], bias: new THREE.Vector3(0, 1.2, 0), gravity: -0.5, life: [0.5, 1], size: [0.12, 0.22] });
    }
  }

  private async capture(m: MoveInfo): Promise<void> {
    const attacker = this.scene.getRig(m.from);
    const victimSq = m.capturedSquare ?? m.to;
    const victim = this.scene.getRig(victimSq);
    const target = this.scene.squareToWorld(victimSq);
    const flavor = ATTACK[m.piece];
    const hit = target.clone().add(new THREE.Vector3(0, 0.6, 0));
    attacker?.faceTowards(target);
    victim?.faceTowards(this.scene.squareToWorld(m.from));

    // Wind-up: attacker aura + speed lines toward the victim.
    attacker?.setAura(flavor.color, 1.2);
    const attack = attacker ? this.clock.guard(attacker.setPose('attack')) : Promise.resolve();
    if (!this.reduced) {
      this.sfx.play('whoosh');
      void this.ui.speedLines(0.55, 'rgba(255,255,255,0.75)', this.screen(target));
      if (attacker) void this.trail(m.from, flavor.color, 0.3);
      if (m.piece === 'q' || m.piece === 'k') {
        void this.clock.guard(this.scene.camera_focus(target, { distance: 7, duration: 0.4 }));
      }
    }
    await this.clock.wait(this.dur(0.28));

    // Impact.
    await this.strike(m.piece, hit, target, flavor);
    if (victim) {
      void this.clock.guard(victim.setPose('hit'));
      victim.setAura('#ffffff', 2);
    }
    await this.clock.wait(this.dur(0.12));

    // Victim dissolves into petals of its own side.
    if (victim) {
      victim.setPose('faint');
      victim.setAura(null);
      const petals = SIDE[victim.color].petals;
      await this.clock.tween(this.dur(0.55), (p) => {
        victim.setDissolve(p);
        if (Math.random() < 0.6) {
          this.particles.emit({ at: hit, count: 3, shape: Shape.petal, colors: [...petals], speed: [0.4, 1.4], bias: new THREE.Vector3(0, 1.1, 0), radius: 0.35, gravity: 0.6, drag: 1, life: [1.2, 2.2], size: [0.16, 0.26], spin: 5 });
        }
      }, ease.inCubic);
    }
    this.scene.removeRig(victimSq);
    await attack;
    attacker?.setAura(null);

    // Attacker claims the square.
    if (attacker && victimSq === m.to) {
      await this.clock.guard(this.scene.animateRigTo(m.from, m.to, { duration: this.dur(0.3), arc: m.piece === 'n' ? 1 : 0.25 }));
      this.puff(this.scene.squareToWorld(m.to), [SIDE[m.color].light], 8);
    }
    if (m.piece === 'q' || m.piece === 'k') void this.clock.guard(this.scene.camera_reset({ duration: 0.5 }));
  }

  /** Type-specific strike visuals at the impact point. */
  private async strike(piece: PieceType, hit: THREE.Vector3, ground: THREE.Vector3, f: (typeof ATTACK)[PieceType]): Promise<void> {
    const r = this.reduced;
    this.sfx.play(piece === 'n' ? 'foxfire' : 'slash');
    const tasks: Promise<void>[] = [];
    switch (piece) {
      case 'p':
        tasks.push(this.shapes.slash(hit, f.color, 0.55, -0.4));
        break;
      case 'n':
        this.particles.emit({ at: hit, count: 50, shape: Shape.circle, colors: ['#4fd8ff', '#9ff0ff', '#ffffff'], speed: [1, 3], bias: new THREE.Vector3(0, 1.5, 0), gravity: -1, life: [0.4, 0.9], size: [0.15, 0.35] });
        tasks.push(this.shapes.slash(hit, '#4fd8ff', 0.7, 0.6));
        break;
      case 'b':
        tasks.push(this.shapes.seal(ground, '#ff5470', 0.9));
        this.particles.emit({ at: hit, count: 30, shape: Shape.star, colors: ['#ff5470', '#ffd36e'], speed: [1, 2.5], life: [0.5, 1], size: [0.12, 0.25] });
        break;
      case 'r':
        tasks.push(this.shapes.shockwave(ground, '#ffae42', 2.6, 0.55));
        if (!r) this.scene.camera_shake(0.18, 0.35);
        break;
      case 'q':
        tasks.push(this.shapes.slash(hit, '#ff8de0', 0.95, 0.2), this.shapes.slash(hit, '#ffd36e', 0.8, 1.8));
        this.particles.emit({ at: hit, count: 70, shape: Shape.star, colors: ['#ff8de0', '#ffd36e', '#ffffff'], speed: [1.5, 4], life: [0.6, 1.2], size: [0.14, 0.3] });
        break;
      case 'k':
        tasks.push(this.shapes.slash(hit, '#ffd36e', 1.15, -0.3));
        tasks.push(this.shapes.shockwave(ground, '#ffd36e', 2.2, 0.5));
        if (!r) this.scene.camera_shake(0.14, 0.3);
        break;
    }
    this.sfx.play(f.boom ? 'boom' : 'impact');
    this.particles.emit({ at: hit, count: 34, shape: Shape.spark, colors: [f.color, '#ffffff'], speed: [3, 7], drag: 3, life: [0.25, 0.5], size: [0.35, 0.6] });
    if (!r) {
      void this.ui.impactFrame();
      this.scene.setPost({ flash: 0.6 });
      void this.clock.tween(0.25, (p) => this.scene.setPost({ flash: 0.6 * (1 - p) }));
    }
    await Promise.all(tasks.map((t) => this.clock.guard(t)));
  }

  private async castle(m: MoveInfo, side: 'king' | 'queen'): Promise<void> {
    const king = this.scene.getRig(m.from);
    const rookFrom = m.rookFrom!;
    const rookTo = m.rookTo!;
    const rook = this.scene.getRig(rookFrom);
    const pal = SIDE[m.color];
    king?.setAura(pal.accent, 1);
    rook?.setAura(pal.main, 1);
    this.sfx.play('castle');
    const shout = this.ui.shout('CASTLE!', {
      kanji: '入城', sub: side === 'king' ? 'Kingside · O-O' : 'Queenside · O-O-O', style: pal.shout, hold: 0.8,
    });
    if (!this.reduced) {
      if (king) void this.trail(m.from, pal.accent, 0.5);
      if (rook) void this.trail(rookFrom, pal.main, 0.5);
    }
    // Combo leap: both rigs jump past each other simultaneously.
    await Promise.all([
      this.clock.guard(this.scene.animateRigTo(m.from, m.to, { duration: this.dur(0.6), arc: 1.4 })),
      this.clock.wait(this.dur(0.08)).then(() =>
        this.clock.guard(this.scene.animateRigTo(rookFrom, rookTo, { duration: this.dur(0.55), arc: 0.9 })),
      ),
    ]);
    const mid = this.scene.squareToWorld(m.to).lerp(this.scene.squareToWorld(rookTo), 0.5);
    void this.shapes.shockwave(mid, pal.accent, 3, 0.6);
    this.particles.emit({ at: mid.clone().setY(mid.y + 0.3), count: 40, shape: Shape.star, colors: [pal.accent, pal.main, '#ffffff'], speed: [1, 3], bias: new THREE.Vector3(0, 1.5, 0), gravity: 1.5, life: [0.6, 1.1], size: [0.12, 0.24] });
    king?.setAura(null);
    rook?.setAura(null);
    const kingNow = this.scene.getRig(m.to);
    const rookNow = this.scene.getRig(rookTo);
    if (kingNow && rookNow) {
      kingNow.faceTowards(this.scene.squareToWorld(rookTo));
      rookNow.faceTowards(this.scene.squareToWorld(m.to));
      await Promise.all([this.clock.guard(kingNow.setPose('victory')), this.clock.guard(rookNow.setPose('victory'))]);
    }
    await shout;
    kingNow?.setPose('idle');
    rookNow?.setPose('idle');
  }

  private async enPassant(m: MoveInfo): Promise<void> {
    const pawn = this.scene.getRig(m.from);
    const victimSq = m.capturedSquare!;
    const pal = SIDE[m.color];
    const shout = this.ui.shout('EN PASSANT!', { kanji: '通過斬り', sub: 'Passing strike', style: pal.shout, hold: 0.9, top: '30%' });
    // Ghost sidestep: after-images flicker from the pawn toward the victim.
    if (pawn && !this.reduced) {
      pawn.faceTowards(this.scene.squareToWorld(victimSq));
      for (let i = 0; i < 4; i++) {
        void this.shapes.ghost(pawn.root, i % 2 ? '#5ff3ff' : pal.main, 0.5, 0.6 - i * 0.1);
        await this.clock.wait(0.05);
      }
    }
    await this.capture({ ...m, capturedSquare: victimSq });
    // capture() doesn't move the attacker for en passant (victim square ≠ destination).
    if (this.scene.getRig(m.from)) {
      if (pawn && !this.reduced) void this.trail(m.from, '#5ff3ff', 0.3);
      await this.clock.guard(this.scene.animateRigTo(m.from, m.to, { duration: this.dur(0.35), arc: 0.6 }));
      this.puff(this.scene.squareToWorld(m.to), [pal.light], 8);
    }
    await shout;
  }

  private async promote(m: MoveInfo): Promise<void> {
    const sq = m.to;
    const old = this.scene.getRig(sq);
    const pos = this.scene.squareToWorld(sq);
    const pal = SIDE[m.color];
    const to = m.promotion ?? 'q';
    this.sfx.play('promotion');
    const pillar = this.shapes.pillar(pos, pal.accent);
    if (!this.reduced) void this.clock.guard(this.scene.camera_focus(pos, { distance: 6.5, duration: 0.6 }));
    await pillar.grow;
    // Spin-up transformation with rising sparkles.
    if (old) {
      const baseRot = old.root.rotation.y;
      await this.clock.tween(this.dur(0.9), (p) => {
        old.root.rotation.y = baseRot + p * p * Math.PI * 6;
        old.root.position.y = this.scene.squareToWorld(sq).y + Math.sin(p * Math.PI) * 0.5;
        old.setAura('#ffffff', p * 3);
        old.setDissolve(Math.max(0, (p - 0.5) * 2));
        if (Math.random() < 0.7) this.particles.emit({ at: pos.clone().setY(pos.y + 0.2), count: 3, shape: Shape.star, colors: [pal.accent, '#ffffff', pal.main], speed: [0.2, 0.6], bias: new THREE.Vector3(0, 2.5, 0), radius: 0.4, drag: 0.5, life: [0.6, 1.2], size: [0.1, 0.2] });
      }, ease.inCubic);
    }
    void this.ui.flash(pal.light, 0.9, 450);
    this.sfx.play('sparkle');
    this.scene.removeRig(sq);
    const piece: Piece = { type: to, color: m.color };
    const rig = this.scene.createRig(piece, sq);
    rig.setDissolve(1);
    rig.setAura(pal.accent, 2.5);
    const shout = this.ui.shout('PROMOTION!', { kanji: '覚醒', sub: `Pawn → ${PIECE_NAME[to]}`, style: SHOUT.gold, hold: 1 });
    this.particles.emit({ at: pos.clone().setY(pos.y + 0.8), count: 80, shape: Shape.star, colors: [pal.accent, pal.main, '#ffffff'], speed: [1.5, 4], gravity: 1.2, life: [0.8, 1.5], size: [0.12, 0.26] });
    await this.clock.tween(this.dur(0.6), (p) => {
      rig.setDissolve(1 - p);
      rig.setAura(pal.accent, 2.5 * (1 - p));
    });
    rig.setAura(null);
    await Promise.all([this.clock.guard(rig.setPose('victory')), pillar.fade()]);
    rig.setPose('idle');
    if (!this.reduced) void this.clock.guard(this.scene.camera_reset({ duration: 0.6 }));
    await shout;
  }

  private async check(e: Ev<'check'>): Promise<void> {
    const king = this.scene.getRig(e.kingSquare);
    const pos = this.scene.squareToWorld(e.kingSquare);
    this.sfx.play('check');
    this.worried = e.kingSquare;
    king?.setPose('worried');
    king?.setAura('#ff2a4f', 1.4);
    // Attacking piece glares at the king.
    const attacker = this.scene.getRig(e.move.to);
    attacker?.faceTowards(pos);
    attacker?.setAura(SIDE[e.move.color].accent, 1);
    const tasks: Promise<unknown>[] = [
      this.ui.vignette('rgba(255,20,60,0.85)', this.reduced ? 0.8 : 1.1),
      this.ui.shout('CHECK!', { kanji: '王手', sub: `${SIDE[e.state.turn].name} King in danger`, style: SHOUT.danger, hold: 0.7 }),
    ];
    if (!this.reduced) {
      tasks.push(this.ui.speedLines(0.9, 'rgba(255,230,235,0.85)', this.screen(pos)));
      tasks.push(this.clock.guard(this.scene.camera_focus(pos, { distance: 7.5, duration: 0.45 })));
      this.scene.camera_shake(0.08, 0.3);
      this.scene.setPost({ aberration: 0.6 });
    }
    this.particles.emit({ at: pos.clone().setY(pos.y + 1.4), count: 12, shape: Shape.circle, colors: ['#ff2a4f', '#ffb3c1'], speed: [0.3, 0.8], bias: new THREE.Vector3(0, 0.6, 0), life: [0.5, 1], size: [0.1, 0.18] });
    await Promise.all(tasks);
    attacker?.setAura(null);
    this.scene.setPost({ aberration: 0 });
    if (!this.reduced) await this.clock.guard(this.scene.camera_reset({ duration: 0.5 }));
  }

  private async checkmate(e: Ev<'checkmate'>): Promise<void> {
    const loser: Color = e.winner === 'w' ? 'b' : 'w';
    const king = this.scene.getRig(e.kingSquare);
    const pos = this.scene.squareToWorld(e.kingSquare);
    const hit = pos.clone().setY(pos.y + 0.7);
    const win = SIDE[e.winner];
    this.worried = null;

    // 1. Slow-mo push-in on the doomed king.
    if (!this.reduced) {
      this.setSlowMo(0.35);
      void this.clock.guard(this.scene.camera_focus(pos, { distance: 5.5, duration: 0.9 }));
      void this.ui.speedLines(1.2, 'rgba(255,255,255,0.9)', this.screen(pos));
      this.scene.setPost({ vignette: 1, saturation: 0.7 });
    }
    king?.setPose('worried');
    king?.setAura('#ff2a4f', 2);
    await this.clock.wait(this.reduced ? 0.2 : 0.35);

    // 2. Double impact frames + crescent strike.
    this.sfx.play('slash');
    void this.shapes.slash(hit, win.accent, 1.3, -0.5);
    await this.ui.impactFrame();
    await this.clock.wait(0.06);
    void this.shapes.slash(hit, win.main, 1.2, 1.2);
    await this.ui.impactFrame();
    this.sfx.play('mate');
    void this.shapes.shockwave(pos, win.accent, 4, 0.9);
    this.particles.emit({ at: hit, count: 90, shape: Shape.spark, colors: [win.accent, '#ffffff', win.main], speed: [3, 8], drag: 2.5, life: [0.4, 0.9], size: [0.35, 0.7] });
    if (!this.reduced) this.scene.camera_shake(0.25, 0.6);
    void this.ui.flash('#ffffff', 0.7, 600);

    // 3. King faints; back to normal speed.
    king?.setAura(null);
    const faint = king ? this.clock.guard(king.setPose('faint')) : Promise.resolve();
    await this.clock.wait(0.25);
    this.setSlowMo(1);
    this.scene.setPost({ saturation: 1, vignette: 0.5 });

    // 4. Banner + winners cheer + confetti petals.
    const banner = this.ui.banner('CHECKMATE', { kanji: '詰み', sub: `${win.name} WINS`, hold: 2.4 });
    for (const { sq, piece } of this.occupied(e.state)) {
      if (piece.color !== e.winner) continue;
      const rig = this.scene.getRig(sq);
      if (!rig) continue;
      rig.faceTowards(pos);
      void this.clock.wait(Math.random() * 0.3).then(() => rig.setPose('victory'));
    }
    for (const { sq, piece } of this.occupied(e.state)) {
      if (piece.color === loser && sq !== e.kingSquare) this.scene.getRig(sq)?.setPose('worried');
    }
    this.confetti(e.winner, 4);
    await faint;
    if (!this.reduced) void this.clock.guard(this.scene.camera_reset({ duration: 1.2 }));
    await banner;
    this.scene.setPost({ vignette: 0 });
  }

  private async drawn(title: string, kanji: string, sub: string): Promise<void> {
    this.sfx.play('draw');
    this.scene.setPost({ saturation: 0.35 });
    this.particles.emit({ at: new THREE.Vector3(0, 3, 0), count: 60, shape: Shape.petal, colors: ['#d8f3ff', '#ffffff', '#c8b8ff'], speed: [0.2, 0.8], radius: 3, gravity: 0.4, drag: 0.8, life: [2.5, 4], size: [0.16, 0.26], spin: 3 });
    await this.ui.banner(title, { kanji, sub, hold: 1.8 });
    await this.clock.tween(0.8, (p) => this.scene.setPost({ saturation: 0.35 + 0.65 * p }));
  }

  // ───────────────────────── helpers ─────────────────────────

  /** Reset per-cinematic state. */
  private begin(): void {
    this.clock.resetSkip();
    this.ui.clear();
    this.setSlowMo(1);
  }

  /** Reconcile scene with final state and set persistent highlights. */
  private end(state: GameState, last?: MoveInfo, forceSync = false): void {
    const skipped = this.clock.isSkipping;
    this.clock.resetSkip();
    this.setSlowMo(1);
    if (skipped) this.ui.clear();
    this.scene.setPost({ aberration: 0, flash: 0, ...(state.status === 'playing' ? { saturation: 1, vignette: 0 } : {}) });
    if (forceSync || skipped || !this.consistent(state)) {
      this.scene.syncToState(state);
      if (state.status === 'checkmate' && state.checkSquare) {
        const target = this.scene.squareToWorld(state.checkSquare);
        for (const { sq, piece } of this.occupied(state)) {
          const rig = this.scene.getRig(sq);
          if (piece.color === state.winner) {
            rig?.faceTowards(target);
            void rig?.setPose('victory');
          } else {
            void rig?.setPose(sq === state.checkSquare ? 'faint' : 'worried');
          }
        }
      }
    }
    if (last) this.scene.setHighlights('lastMove', [last.from, last.to]);
    else this.scene.clearHighlights('lastMove');
    if (state.checkSquare) {
      this.scene.setHighlights('check', [state.checkSquare]);
      if (state.status === 'playing') {
        this.worried = state.checkSquare;
        const k = this.scene.getRig(state.checkSquare);
        k?.setPose('worried');
        k?.setAura('#ff2a4f', 1);
      }
    } else {
      this.scene.clearHighlights('check');
    }
  }

  private calmWorriedKing(): void {
    if (!this.worried) return;
    const k = this.scene.getRig(this.worried);
    k?.setPose('idle');
    k?.setAura(null);
    this.worried = null;
  }

  private consistent(state: GameState): boolean {
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = toSquare(r, f);
        const p = state.board[r][f];
        const rig = this.scene.getRig(sq);
        if (!p !== !rig) return false;
        if (p && rig && (rig.type !== p.type || rig.color !== p.color)) return false;
      }
    }
    return true;
  }

  private occupied(state: GameState): { sq: Square; piece: Piece }[] {
    const out: { sq: Square; piece: Piece }[] = [];
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const p = state.board[r][f];
        if (p) out.push({ sq: toSquare(r, f), piece: p });
      }
    }
    return out;
  }

  private setSlowMo(scale: number): void {
    this.clock.timeScale = scale;
    this.scene.setTimeScale(scale);
  }

  private dur(s: number): number {
    return this.reduced ? s * 0.6 : s;
  }

  /** Dust/petal puff on landing. */
  private puff(at: THREE.Vector3, colors: readonly string[], count: number): void {
    if (!colors.length) return;
    this.particles.emit({ at: at.clone().setY(at.y + 0.05), count, shape: Shape.circle, colors: [...colors], speed: [0.6, 1.4], flat: true, bias: new THREE.Vector3(0, 0.25, 0), drag: 4, life: [0.35, 0.6], size: [0.12, 0.22] });
  }

  /** Spawns after-image ghosts of the rig while it travels. */
  private async trail(startSq: Square, color: string, seconds: number): Promise<void> {
    // Rig may be re-keyed mid-flight; hold a reference to its root.
    const rig = this.scene.getRig(startSq);
    if (!rig) return;
    const root = rig.root;
    const n = Math.round(seconds / 0.06);
    for (let i = 0; i < n && !this.clock.isSkipping; i++) {
      void this.shapes.ghost(root, color, 0.35, 0.45);
      await this.clock.wait(0.06);
    }
  }

  private confetti(side: Color, bursts: number): void {
    const pal = SIDE[side];
    for (let i = 0; i < bursts; i++) {
      void this.clock.wait(i * 0.35).then(() => {
        const at = new THREE.Vector3((Math.random() - 0.5) * 6, 5 + Math.random(), (Math.random() - 0.5) * 6);
        this.particles.emit({ at, count: 70, shape: Shape.petal, colors: [...pal.petals, '#ffffff'], speed: [1, 3], radius: 1, gravity: 1, drag: 1.2, life: [2.5, 4], size: [0.16, 0.28], spin: 6 });
        this.particles.emit({ at, count: 25, shape: Shape.star, colors: [pal.accent, '#ffffff'], speed: [2, 4], gravity: 1.5, life: [0.8, 1.4], size: [0.12, 0.22] });
        this.sfx.play('sparkle');
      });
    }
  }

  /** World point → normalized overlay coords for speed-line focus. */
  private screen(p: THREE.Vector3): { x: number; y: number } {
    const v = p.clone().project(this.scene.camera);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }
}

// ───────────────────────── pure helpers (tested) ─────────────────────────

export function toSquare(rankIndex: number, file: number): Square {
  return `${'abcdefgh'[file]}${8 - rankIndex}`;
}

export function squareDistance(a: Square, b: Square): number {
  const df = Math.abs(a.charCodeAt(0) - b.charCodeAt(0));
  const dr = Math.abs(Number(a[1]) - Number(b[1]));
  return Math.max(df, dr);
}

export function drawLabel(reason: Ev<'draw'>['reason']): string {
  switch (reason) {
    case 'insufficient': return 'Insufficient material';
    case 'threefold': return 'Threefold repetition';
    case 'fifty-move': return 'Fifty-move rule';
    case 'agreement': return 'By agreement';
    case 'stalemate': return 'Stalemate';
  }
}

export type { ShoutStyle };
