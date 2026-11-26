import type { Color, PiecePose, SceneQuality, Square } from '../contracts';
import { createGameEngine } from '../game';
import { createBoardScene } from './index';

const ALL_POSES: PiecePose[] = [
  'idle',
  'selected',
  'attack',
  'hit',
  'faint',
  'victory',
  'worried',
  'guard',
  'charge',
  'strike',
  'parry',
  'stagger',
  'death',
  'cower',
  'menace',
  'bow',
];

const stage = document.getElementById('stage')!;
const statusEl = document.getElementById('status')!;
const posesRow = document.getElementById('poses')!;
const autoBtn = document.getElementById('autoCycle') as HTMLButtonElement;
const flipBtn = document.getElementById('flip') as HTMLButtonElement;
const tierBtn = document.getElementById('tier') as HTMLButtonElement;
const motionBtn = document.getElementById('motion') as HTMLButtonElement;
const slowBtn = document.getElementById('slowmo') as HTMLButtonElement;
const auraBtn = document.getElementById('aura') as HTMLButtonElement;
const shakeBtn = document.getElementById('shake') as HTMLButtonElement;
const hopBtn = document.getElementById('hop') as HTMLButtonElement;
const resetCamBtn = document.getElementById('resetCam') as HTMLButtonElement;
const dissolveInput = document.getElementById('dissolve') as HTMLInputElement;
const bloomInput = document.getElementById('bloom') as HTMLInputElement;

const engine = createGameEngine();
const startState = engine.getState();

let quality: SceneQuality = { tier: 'high', reducedMotion: false };
let side: Color = 'w';
let autoCycle = true;
let slowMo = false;
let auraOn = false;
let currentPoseIdx = 0;
let selectedSq: Square | null = 'e1';

const scene = createBoardScene(quality);
scene.mount(stage);
scene.syncToState(startState);

// Showcase all highlight kinds on initial mount
scene.setHighlights('selected', ['e1']);
scene.setHighlights('legal', ['e3', 'e4', 'd3']);
scene.setHighlights('capture', ['d7']);
scene.setHighlights('check', ['e8']);
scene.setHighlights('lastMove', ['g1', 'f3']);

function allOccupiedSquares(): Square[] {
  const squares: Square[] = [];
  for (let r = 1; r <= 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = `${'abcdefgh'[f]}${r}`;
      if (scene.getRig(sq)) squares.push(sq);
    }
  }
  return squares;
}

const poseButtons = new Map<PiecePose, HTMLButtonElement>();

function applyPoseAll(pose: PiecePose): void {
  statusEl.textContent = `Pose: ${pose} · Selected: ${selectedSq ?? 'none'}`;
  for (const [p, btn] of poseButtons) {
    btn.classList.toggle('active', p === pose);
  }
  for (const sq of allOccupiedSquares()) {
    void scene.getRig(sq)?.setPose(pose);
  }
}

for (const pose of ALL_POSES) {
  const btn = document.createElement('button');
  btn.textContent = pose;
  btn.onclick = () => {
    autoCycle = false;
    autoBtn.classList.remove('active');
    autoBtn.textContent = 'Auto-Cycle: OFF';
    currentPoseIdx = ALL_POSES.indexOf(pose);
    applyPoseAll(pose);
  };
  posesRow.appendChild(btn);
  poseButtons.set(pose, btn);
}
applyPoseAll('idle');

// Cycle poses automatically so preview immediately showcases every combat & ceremony animation
let cycleTimer = window.setInterval(() => {
  if (!autoCycle) return;
  currentPoseIdx = (currentPoseIdx + 1) % ALL_POSES.length;
  applyPoseAll(ALL_POSES[currentPoseIdx]);
}, 2400);

autoBtn.onclick = () => {
  autoCycle = !autoCycle;
  autoBtn.classList.toggle('active', autoCycle);
  autoBtn.textContent = `Auto-Cycle: ${autoCycle ? 'ON' : 'OFF'}`;
};

flipBtn.onclick = () => {
  side = side === 'w' ? 'b' : 'w';
  flipBtn.textContent = `Flip Side (${side === 'w' ? 'Crimson Sun' : 'Indigo Moon'})`;
  void scene.setPerspective(side, true);
};

tierBtn.onclick = () => {
  quality = { ...quality, tier: quality.tier === 'high' ? 'low' : 'high' };
  tierBtn.textContent = `Tier: ${quality.tier}`;
  scene.setQuality(quality);
};

motionBtn.onclick = () => {
  quality = { ...quality, reducedMotion: !quality.reducedMotion };
  motionBtn.textContent = `Motion: ${quality.reducedMotion ? 'reduced' : 'full'}`;
  scene.setQuality(quality);
};

slowBtn.onclick = () => {
  slowMo = !slowMo;
  slowBtn.classList.toggle('active', slowMo);
  slowBtn.textContent = `Speed: ${slowMo ? '0.3x' : '1x'}`;
  scene.setTimeScale(slowMo ? 0.3 : 1.0);
};

auraBtn.onclick = () => {
  auraOn = !auraOn;
  auraBtn.classList.toggle('active', auraOn);
  auraBtn.textContent = `Aura: ${auraOn ? 'ON' : 'OFF'}`;
  for (const sq of allOccupiedSquares()) {
    const rig = scene.getRig(sq);
    if (!rig) continue;
    rig.setAura(auraOn ? (rig.color === 'w' ? '#ff6e3a' : '#7a9cff') : null, 1.4);
  }
};

shakeBtn.onclick = () => {
  scene.camera_shake(0.22, 0.45);
};

let knightAt: Square = 'g1';
hopBtn.onclick = async () => {
  const next: Square = knightAt === 'g1' ? 'f3' : 'g1';
  const rig = scene.getRig(knightAt);
  if (!rig) return;
  rig.faceTowards(scene.squareToWorld(next));
  await scene.animateRigTo(knightAt, next, { duration: 0.55, arc: 1.3 });
  knightAt = next;
};

resetCamBtn.onclick = () => {
  void scene.camera_reset({ duration: 0.6 });
};

dissolveInput.oninput = () => {
  const v = Number(dissolveInput.value);
  for (const sq of allOccupiedSquares()) {
    scene.getRig(sq)?.setDissolve(v);
  }
};

bloomInput.oninput = () => {
  scene.setPost({ bloom: Number(bloomInput.value) });
};

scene.onSquareHover((sq) => {
  scene.setHighlights('hover', sq ? [sq] : []);
});

scene.onSquareClick((sq) => {
  selectedSq = sq;
  scene.setHighlights('selected', [sq]);
  const rig = scene.getRig(sq);
  statusEl.textContent = rig
    ? `Clicked ${sq} (${rig.color === 'w' ? 'Crimson Sun' : 'Indigo Moon'} ${rig.type.toUpperCase()} · tip: ${rig.weaponTip ? 'OK' : 'none'})`
    : `Clicked empty square ${sq}`;
  if (rig) {
    void rig.setPose('strike');
    void scene.camera_focus(scene.squareToWorld(sq), { distance: 6.4, duration: 0.5 });
  }
});

window.addEventListener('beforeunload', () => {
  clearInterval(cycleTimer);
  scene.dispose();
});
