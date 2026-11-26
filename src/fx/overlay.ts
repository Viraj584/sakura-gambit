import { animate, createTimeline, stagger, steps } from 'animejs';
import './fx.css';

export interface ShoutStyle {
  /** Gradient stops for the main text. */
  a: string;
  b: string;
  glow: string;
  ink?: string;
}

export const SHOUT = {
  dawn: { a: '#ffd36e', b: '#ff4fa3', glow: '#ff7ab8' },
  dusk: { a: '#7ef6ff', b: '#9b5cff', glow: '#7a6bff' },
  danger: { a: '#ffcf4a', b: '#ff2a4f', glow: '#ff2a4f' },
  gold: { a: '#fff2b0', b: '#ffb020', glow: '#ffcf4a' },
  calm: { a: '#d8f3ff', b: '#8fb7d9', glow: '#a5c9ff', ink: '#14233a' },
} satisfies Record<string, ShoutStyle>;

type Cancelable = { cancel: () => unknown };

/**
 * DOM overlay for manga-style 2D effects, animated with anime.js.
 * All methods resolve when their animation finishes or when `clear()` is called.
 */
export class Overlay {
  readonly root: HTMLElement;
  reduced = false;
  /** While muted (after skip), new effects resolve immediately and leave nothing on screen. */
  muted = false;
  private anims = new Set<Cancelable>();
  private pending = new Set<() => void>();
  private rafs = new Set<number>();

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'fx-overlay';
    this.root.setAttribute('aria-hidden', 'true');
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
    parent.appendChild(this.root);
  }

  private el(cls: string, html = ''): HTMLDivElement {
    const d = document.createElement('div');
    d.className = cls;
    d.innerHTML = html;
    this.root.appendChild(d);
    return d;
  }

  /** Track an anime.js animation/timeline; resolves on completion or clear(). */
  private track(a: Cancelable & { then: (cb: () => void) => unknown }, cleanup?: () => void): Promise<void> {
    if (this.muted) {
      a.cancel();
      cleanup?.();
      return Promise.resolve();
    }
    this.anims.add(a);
    return new Promise((resolve) => {
      const done = () => {
        if (!this.pending.has(done)) return;
        this.pending.delete(done);
        this.anims.delete(a);
        cleanup?.();
        resolve();
      };
      this.pending.add(done);
      a.then(done);
    });
  }

  private letters(text: string): string {
    return [...text].map((ch) => `<span>${ch === ' ' ? '&nbsp;' : ch}</span>`).join('');
  }

  private styleVars(node: HTMLElement, s: ShoutStyle): void {
    node.style.setProperty('--fx-a', s.a);
    node.style.setProperty('--fx-b', s.b);
    node.style.setProperty('--fx-glow', s.glow);
    if (s.ink) node.style.setProperty('--fx-ink', s.ink);
  }

  /** Big skewed manga shout: kanji + main word + caption band. */
  shout(main: string, opts: { kanji?: string; sub?: string; style?: ShoutStyle; hold?: number; top?: string } = {}): Promise<void> {
    const node = this.el(
      'fx-shout',
      `${opts.kanji ? `<div class="fx-shout__kanji">${opts.kanji}</div>` : ''}
       <div class="fx-shout__main">${this.letters(main)}</div>
       ${opts.sub ? `<div class="fx-shout__sub">${opts.sub}</div>` : ''}`,
    );
    if (opts.top) node.style.top = opts.top;
    this.styleVars(node, opts.style ?? SHOUT.dawn);
    const hold = (opts.hold ?? 0.9) * 1000;
    const spans = node.querySelectorAll('.fx-shout__main span');
    const kanji = node.querySelector('.fx-shout__kanji');
    const sub = node.querySelector('.fx-shout__sub');
    const tl = createTimeline({ defaults: { ease: 'outExpo' } });
    if (this.reduced) {
      tl.add(node, { opacity: [0, 1], duration: 200 })
        .add(node, { opacity: [1, 0], duration: 300 }, `+=${hold}`);
    } else {
      tl.add(node, { opacity: [0, 1], duration: 80 }, 0)
        .add(spans, { scale: [3.2, 1], opacity: [0, 1], rotate: () => [`${(Math.random() - 0.5) * 40}deg`, '0deg'], duration: 520, delay: stagger(35), ease: 'outBack(2)' }, 0);
      if (kanji) tl.add(kanji, { scale: [0.2, 1], opacity: [0, 1], duration: 420, ease: 'outElastic(1, .6)' }, 60);
      if (sub) tl.add(sub, { scaleX: [0, 1], opacity: [0, 1], duration: 380 }, 220);
      tl.add(spans, { translateY: [0, -6, 0], duration: 260, delay: stagger(20), ease: 'inOutSine' }, 600)
        .add(node, { opacity: [1, 0], scale: [1, 1.25], filter: ['blur(0px)', 'blur(8px)'], duration: 320, ease: 'inQuad' }, `+=${Math.max(0, hold - 260)}`);
    }
    return this.track(tl, () => node.remove());
  }

  /** Radial anime speed lines converging on a screen point (0..1 coords). */
  speedLines(seconds: number, color = 'rgba(255,255,255,0.9)', focus = { x: 0.5, y: 0.5 }): Promise<void> {
    if (this.reduced || this.muted) return Promise.resolve();
    const c = document.createElement('canvas');
    c.className = 'fx-speedlines';
    this.root.appendChild(c);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = this.root.clientWidth * dpr;
    c.height = this.root.clientHeight * dpr;
    const g = c.getContext('2d')!;
    const start = performance.now();
    return new Promise((resolve) => {
      const finish = () => {
        if (!this.pending.has(finish)) return;
        this.pending.delete(finish);
        c.remove();
        resolve();
      };
      this.pending.add(finish);
      const draw = (now: number) => {
        const t = (now - start) / 1000;
        if (t >= seconds || !this.pending.has(finish)) return finish();
        const k = t < 0.15 ? t / 0.15 : t > seconds - 0.25 ? Math.max(0, (seconds - t) / 0.25) : 1;
        const w = c.width;
        const h = c.height;
        const cx = focus.x * w;
        const cy = focus.y * h;
        const R = Math.hypot(w, h);
        g.clearRect(0, 0, w, h);
        g.fillStyle = color;
        g.globalAlpha = 0.85 * k;
        for (let i = 0; i < 90; i++) {
          const a = Math.random() * Math.PI * 2;
          const inner = R * (0.22 + Math.random() * 0.18);
          const width = (0.002 + Math.random() * 0.01) * Math.PI;
          g.beginPath();
          g.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
          g.lineTo(cx + Math.cos(a - width) * R, cy + Math.sin(a - width) * R);
          g.lineTo(cx + Math.cos(a + width) * R, cy + Math.sin(a + width) * R);
          g.closePath();
          g.fill();
        }
        const id = requestAnimationFrame(draw);
        this.rafs.add(id);
      };
      const id = requestAnimationFrame(draw);
      this.rafs.add(id);
    });
  }

  /** Solid color flash (kept gentle; skipped intensity in reduced motion). */
  flash(color = '#ffffff', peak = 0.85, ms = 380): Promise<void> {
    const node = this.el('fx-flash');
    node.style.background = color;
    const a = animate(node, { opacity: [this.reduced ? peak * 0.3 : peak, 0], duration: ms, ease: 'outQuad' });
    return this.track(a, () => node.remove());
  }

  /** Anime "impact frame": brief color inversion. At most a couple per cinematic. */
  impactFrame(): Promise<void> {
    if (this.reduced) return Promise.resolve();
    const node = this.el('fx-impact');
    const a = animate(node, { opacity: [1, 1, 0], duration: 140, ease: steps(3) });
    return this.track(a, () => node.remove());
  }

  vignette(color: string, seconds = 1.2, peak = 1): Promise<void> {
    const node = this.el('fx-vignette');
    node.style.setProperty('--fx-vig', color);
    const pulses = this.reduced ? 1 : 2;
    const a = animate(node, {
      opacity: this.reduced ? [0, peak * 0.6, 0] : [0, peak, peak * 0.4, peak * 0.9, 0],
      duration: seconds * 1000,
      ease: 'inOutSine',
      loop: pulses - 1,
    });
    return this.track(a, () => node.remove());
  }

  /** Full-width diagonal title banner for checkmate / game end. Stays until clear() or `hold`. */
  banner(title: string, opts: { kanji?: string; sub?: string; hold?: number } = {}): Promise<void> {
    const node = this.el(
      'fx-banner',
      `<div class="fx-banner__band"></div><div class="fx-banner__band fx-banner__band--b"></div>
       <div class="fx-banner__content">
         ${opts.kanji ? `<div class="fx-banner__kanji">${opts.kanji}</div>` : ''}
         <div class="fx-banner__title">${this.letters(title)}</div>
         ${opts.sub ? `<div class="fx-banner__sub">${opts.sub}</div>` : ''}
       </div>`,
    );
    const bands = node.querySelectorAll('.fx-banner__band');
    const letters = node.querySelectorAll('.fx-banner__title span');
    const kanji = node.querySelector('.fx-banner__kanji');
    const sub = node.querySelector('.fx-banner__sub');
    const hold = (opts.hold ?? 2.2) * 1000;
    const tl = createTimeline({ defaults: { ease: 'outExpo' } });
    if (this.reduced) {
      tl.add(bands, { scaleX: [1, 1], duration: 1 })
        .add(node, { opacity: [0, 1], duration: 300 }, 0)
        .add(node, { opacity: [1, 0], duration: 400 }, `+=${hold}`);
    } else {
      tl.add(bands, { scaleX: [0, 1], duration: 450, delay: stagger(90) }, 0)
        .add(letters, { translateY: ['-120%', '0%'], opacity: [0, 1], scale: [1.6, 1], duration: 600, delay: stagger(45), ease: 'outBack(1.8)' }, 200);
      if (kanji) tl.add(kanji, { scale: [3, 1], opacity: [0, 1], duration: 900 }, 150);
      if (sub) tl.add(sub, { opacity: [0, 1], letterSpacing: ['1.2em', '0.4em'], duration: 700 }, 700);
      tl.add(node, { opacity: [1, 0], duration: 500, ease: 'inQuad' }, `+=${hold}`);
    }
    return this.track(tl, () => node.remove());
  }

  /** Undo: VHS rewind scanlines + label + rolling bar. */
  vhs(seconds = 0.8): Promise<void> {
    const node = this.el('fx-vhs', '<div class="fx-vhs__label">◀◀ REWIND</div><div class="fx-vhs__bar"></div>');
    const bar = node.querySelector('.fx-vhs__bar')!;
    const tl = createTimeline();
    tl.add(node, { opacity: [0, 1, 1, 0], duration: seconds * 1000, ease: 'linear' }, 0);
    if (!this.reduced) tl.add(bar, { top: ['110%', '-10%'], duration: seconds * 1000, ease: 'linear' }, 0);
    return this.track(tl, () => node.remove());
  }

  /** Small red flash for illegal move. */
  nope(): Promise<void> {
    return this.vignette('rgba(255,40,80,0.55)', 0.35, 0.8);
  }

  clear(): void {
    for (const a of this.anims) a.cancel();
    this.anims.clear();
    for (const id of this.rafs) cancelAnimationFrame(id);
    this.rafs.clear();
    for (const done of [...this.pending]) done();
    this.root.replaceChildren();
  }

  dispose(): void {
    this.clear();
    this.root.remove();
  }
}
