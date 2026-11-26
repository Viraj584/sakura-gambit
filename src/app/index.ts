import { createTimeline } from 'animejs';
import type { BoardScene, Color, CreateBoardScene, CreateFxDirector, FxDirector, PieceType } from '../contracts';
import { createGameEngine } from '../game';
import { flatBoard, glyph, names, quietFx, type PlayBoard } from './stubs';
import { shrineLandscape } from './landscape';

// Vite includes each team's entry point as soon as it exists.
const scenes = import.meta.glob<{ createBoardScene: CreateBoardScene }>('../scene/index.ts', { eager:true });
const directors = import.meta.glob<{ createFxDirector: CreateFxDirector }>('../fx/index.ts', { eager:true });
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const btn = (id: string) => el<HTMLButtonElement>(id);
const sideName = { w:'Dawn', b:'Dusk' };
const reasons = { insufficient:'Insufficient material', threefold:'Threefold repetition', 'fifty-move':'Fifty-move rule', agreement:'By agreement', stalemate:'Stalemate' };

export function mountApp() {
  const engine = createGameEngine();
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = media.matches, sound = true, auto = false, locked = false;
  let facing: Color = 'w', selected: string | null = null;
  let board: PlayBoard, scene: BoardScene | undefined, fx: FxDirector;
  const players = { w:'Player 1', b:'Player 2' };
  const dialog = el<HTMLDialogElement>('dialog');
  const quality = () => ({ tier: matchMedia('(max-width: 800px)').matches ? 'low' as const : 'high' as const, reducedMotion: reduced });
  el('art').innerHTML = shrineLandscape();
  function enter(targets: string) {
    if (reduced) return;
    createTimeline().add(targets, { opacity:[0,1], translateY:[12,0], duration:420, ease:'outQuad', delay:(_,i) => (i ?? 0)*45 });
  }
  enter('.lobby-copy > *');
  function modal(title: string, content: string) {
    el('dialog-title').textContent = title;
    el('dialog-body').innerHTML = content;
    if (!dialog.open) dialog.showModal();
    enter('.dialog-inner > *');
  }
  btn('help').onclick = () => {
    modal('How to play','<p>Share the board with a friend. Dawn plays White and moves first.</p><p>Select a piece, then a highlighted square to move. Trap the opposing king in checkmate to win.</p><p>Click the arena or press Space to skip a cinematic.</p><button class="primary" id="close">Got it</button>');
    btn('close').onclick = () => dialog.close();
  };
  function initBoard() {
    const create = scenes['../scene/index.ts']?.createBoardScene;
    if (create) {
      try {
        scene = create(quality());
        scene.mount(el('board'));
      } catch (error) {
        console.warn('Using the local chessboard',error);
        scene?.dispose();
        scene = undefined;
      }
    }
    board = scene ?? flatBoard(el('board'));
    const createFx = directors['../fx/index.ts']?.createFxDirector;
    fx = scene && createFx ? createFx(scene,el('effects')) : quietFx(board,el('effects'));
    fx.setSound(sound);
    fx.setReducedMotion(reduced);
    board.onSquareClick(select);
    scene?.onSquareHover(sq => board.setHighlights('hover', sq && !locked ? [sq] : []));
  }
  function render() {
    const state = engine.getState();
    el('turn').textContent = players[state.turn];
    el('status').textContent = sideName[state.turn] + (state.checkSquare ? ' · In check' : state.status === 'playing' ? ' to move' : ' · Match complete');
    el('captures').replaceChildren(...(['w','b'] as const).map(color => {
      const row = document.createElement('div');
      row.textContent = sideName[color] + ' lost';
      const tray = document.createElement('strong');
      tray.textContent = state.captured[color].map(p => glyph[p]).join(' ') || '—';
      tray.ariaLabel = state.captured[color].map(p => names[p]).join(', ') || 'None';
      row.append(tray);
      return row;
    }));
    const record = el('record');
    record.replaceChildren();
    if (!state.history.length) record.textContent = 'No moves yet';
    state.history.forEach((move,i) => {
      if (i % 2 === 0) {
        const row = document.createElement('div');
        const number = document.createElement('small');
        number.textContent = String(i/2+1) + '.';
        row.append(number);
        record.append(row);
      }
      const cell = document.createElement('span');
      cell.textContent = move.san;
      record.lastElementChild!.append(cell);
    });
    record.scrollTop = record.scrollHeight;
    btn('undo').disabled = locked || !state.history.length;
    for (const id of ['restart','flip','auto']) btn(id).disabled = locked;
    btn('auto').ariaPressed = String(auto);
    btn('sound').ariaPressed = String(sound);
    btn('motion').ariaPressed = String(!reduced);
    board.clearHighlights();
    const last = state.history.at(-1);
    if (last) board.setHighlights('lastMove',[last.from,last.to]);
    if (state.checkSquare) board.setHighlights('check',[state.checkSquare]);
    if (selected) {
      board.setHighlights('selected',[selected]);
      const moves = engine.legalMoves(selected);
      const capture = (to:string) => !!engine.pieceAt(to) || (engine.pieceAt(selected!)?.type === 'p' && to[0] !== selected![0]);
      board.setHighlights('legal',moves.filter(to => !capture(to)));
      board.setHighlights('capture',moves.filter(capture));
    }
  }
  function showResult() {
    const state = engine.getState();
    if (state.status === 'playing') return;
    modal(state.winner ? players[state.winner] + ' wins' : 'Draw',
      '<p>' + (state.drawReason ? reasons[state.drawReason] : 'Checkmate') + '</p><button id="again" class="primary">Play again</button><button id="inspect">View board</button>');
    btn('again').onclick = () => { dialog.close(); void start(); };
    btn('inspect').onclick = () => dialog.close();
  }
  function clearSelection() {
    if (selected) void scene?.getRig(selected)?.setPose(engine.getState().checkSquare === selected ? 'worried' : 'idle');
    selected = null;
  }
  async function cinematic(play: () => Promise<void>) {
    locked = true;
    clearSelection();
    board.clearHighlights();
    btn('skip').hidden = false;
    for (const id of ['undo','restart','flip','auto']) btn(id).disabled = true;
    try { await play(); }
    catch (error) {
      console.error('Cinematic interrupted',error);
      board.syncToState(engine.getState());
    } finally {
      const state = engine.getState();
      try {
        if (auto && facing !== state.turn) {
          facing = state.turn;
          await board.setPerspective(facing,!reduced);
        }
      }
      finally {
        locked = false;
        btn('skip').hidden = true;
        render();
        showResult();
      }
    }
  }
  function move(from:string,to:string,promotion?:PieceType) {
    const events = engine.move(from,to,promotion);
    if (events) void cinematic(() => fx.playMove(events));
    else {
      fx.playIllegal(from,to);
      el('status').textContent = 'Illegal move · Choose a highlighted square';
    }
  }
  function select(sq:string) {
    if (locked || dialog.open || engine.getState().status !== 'playing') return;
    const piece = engine.pieceAt(sq);
    if (sq === selected) clearSelection();
    else if (piece?.color === engine.getState().turn) {
      clearSelection();
      selected = sq;
      void scene?.getRig(sq)?.setPose('selected');
    } else if (selected) {
      const from = selected;
      if (engine.isPromotion(from,sq)) {
        const cards = (['q','r','b','n'] as const).map(p => '<button class="card" data-piece="'+p+'"><strong>'+glyph[p]+'</strong>'+names[p]+'</button>').join('');
        modal('Promote your pawn','<div class="cards">'+cards+'</div><button id="cancel">Cancel</button>');
        btn('cancel').onclick = () => dialog.close();
        dialog.querySelectorAll<HTMLButtonElement>('[data-piece]').forEach(card => {
          card.onclick = () => { dialog.close(); move(from,sq,card.dataset.piece as PieceType); };
          card.onpointermove = e => {
            const r = card.getBoundingClientRect();
            card.style.setProperty('--x',(e.clientX-r.left)+'px');
            card.style.setProperty('--y',(e.clientY-r.top)+'px');
          };
        });
      } else move(from,sq);
      return;
    }
    render();
  }
  async function start() {
    el('lobby').hidden = true;
    el('match').hidden = false;
    if (!board) initBoard();
    engine.reset();
    clearSelection();
    facing = 'w';
    const state = engine.getState();
    render();
    await cinematic(async () => { await board.setPerspective('w',false); await fx.playGameStart(state); });
  }
  el<HTMLFormElement>('setup').onsubmit = e => {
    e.preventDefault();
    players.w = el<HTMLInputElement>('white').value.trim() || 'Player 1';
    players.b = el<HTMLInputElement>('black').value.trim() || 'Player 2';
    void start();
  };
  btn('restart').onclick = () => {
    modal('Restart match?','<p>Start a fresh board with the same players.</p><button class="primary" id="confirm">Restart match</button><button id="cancel">Keep playing</button>');
    btn('confirm').onclick = () => { dialog.close(); void start(); };
    btn('cancel').onclick = () => dialog.close();
  };
  btn('undo').onclick = () => {
    const event = engine.undo();
    if (event?.kind === 'undo') void cinematic(() => fx.playUndo(event));
  };
  btn('flip').onclick = () => {
    facing = facing === 'w' ? 'b' : 'w';
    void board.setPerspective(facing,!reduced);
  };
  btn('auto').onclick = () => {
    auto = !auto;
    if (auto) { facing = engine.getState().turn; void board.setPerspective(facing,!reduced); }
    render();
  };
  btn('sound').onclick = () => { sound = !sound; fx.setSound(sound); render(); };
  function motion(value:boolean) {
    reduced = value;
    document.documentElement.classList.toggle('reduce',value);
    fx?.setReducedMotion(value);
    board?.setQuality(quality());
    if (board) render();
  }
  motion(reduced);
  btn('motion').onclick = () => motion(!reduced);
  media.addEventListener('change',e => motion(e.matches));
  const arena = el('match').querySelector<HTMLElement>('.arena')!;
  let skipGesture = false;
  arena.addEventListener('pointerdown',() => { skipGesture = locked; },true);
  arena.addEventListener('click',e => {
    // A scene may commit its move on pointerup, before this gesture's click.
    if (locked && (skipGesture || e.detail === 0)) {
      e.stopPropagation();
      fx.skip();
    }
    skipGesture = false;
  },true);
  window.addEventListener('keydown',e => {
    if (locked && !dialog.open && e.code === 'Space') { e.preventDefault(); fx.skip(); }
  });
}
