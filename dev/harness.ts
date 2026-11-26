// Dev-only harness: mounts real scene + fx + engine and exposes a driver for Playwright.
import '@fontsource/zen-dots';
import '@fontsource/m-plus-rounded-1c/800.css';
import '@fontsource/m-plus-rounded-1c/900.css';
import { createGameEngine } from '../src/game';
import { createBoardScene } from '../src/scene';
import { createFxDirector } from '../src/fx';

const stage = document.getElementById('stage')!;
const scene = createBoardScene({ tier: 'high', reducedMotion: false });
scene.mount(stage);
const fx = createFxDirector(scene, stage);
fx.setSound(false);
const engine = createGameEngine();
const errors: string[] = [];
addEventListener('error', (e) => errors.push(String(e.message)));
addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));

(window as any).h = {
  errors,
  async start(fen?: string) { engine.reset(fen); await fx.playGameStart(engine.getState()); return engine.getState().fen; },
  /** Plays a move without awaiting the cinematic; returns event kinds. */
  play(from: string, to: string, promo?: any) {
    const ev = engine.move(from, to, promo);
    if (!ev) return null;
    (window as any).h.pending = fx.playMove(ev);
    return ev.map((e) => e.kind);
  },
  async done() { await (window as any).h.pending; },
  skip() { fx.skip(); },
  consistent() {
    const st = engine.getState();
    const bad: string[] = [];
    st.board.forEach((row, r) => row.forEach((pc, f) => {
      const sq = 'abcdefgh'[f] + (8 - r);
      const rig = scene.getRig(sq);
      if (!!pc !== !!rig || (pc && rig && (pc.type !== rig.type || pc.color !== rig.color))) bad.push(sq);
    }));
    return bad;
  },
  rigs() { return engine.getState().board.flat().filter(Boolean).length; },
};
(window as any).ready = true;
