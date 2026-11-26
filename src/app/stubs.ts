import type { BoardScene, FxDirector, GameState, HighlightKind, PieceType } from '../contracts';

export const names: Record<PieceType,string> = { p:'Pawn', n:'Knight', b:'Bishop', r:'Rook', q:'Queen', k:'King' };
export const glyph = { p:'♟', n:'♞', b:'♝', r:'♜', q:'♛', k:'♚' };
export type PlayBoard = Pick<BoardScene, 'syncToState'|'onSquareClick'|'setHighlights'|'clearHighlights'|'setPerspective'|'setQuality'>;

export function flatBoard(host: HTMLElement): PlayBoard {
  const grid = document.createElement('div');
  grid.className = 'flat-board';
  host.replaceChildren(grid);
  const cells = new Map<string, HTMLButtonElement>();
  let click = (_sq: string) => {};
  for (let rank = 8; rank >= 1; rank--) for (let file = 0; file < 8; file++) {
    const sq = 'abcdefgh'[file] + rank;
    const cell = document.createElement('button');
    cell.className = (rank + file) % 2 ? 'dark' : 'light';
    cell.dataset.sq = sq;
    cell.addEventListener('click', () => click(sq));
    grid.append(cell);
    cells.set(sq, cell);
  }
  const marks = new Map<HighlightKind,string[]>();
  return {
    syncToState(state: GameState) {
      for (const [sq, cell] of cells) {
        const p = state.board[8 - Number(sq[1])][sq.charCodeAt(0)-97];
        cell.textContent = p ? glyph[p.type] : '';
        cell.dataset.side = p?.color ?? '';
        cell.ariaLabel = sq + (p ? ' ' + (p.color === 'w' ? 'white ' : 'black ') + names[p.type] : '');
      }
    },
    onSquareClick(cb) { click = cb; return () => { click = () => {}; }; },
    setHighlights(kind,squares) {
      this.clearHighlights(kind);
      squares.forEach(sq => cells.get(sq)?.classList.add(kind));
      marks.set(kind,squares);
    },
    clearHighlights(kind) {
      for (const [key,squares] of marks) if (!kind || key === kind) {
        squares.forEach(sq => cells.get(sq)?.classList.remove(key));
        marks.delete(key);
      }
    },
    async setPerspective(side) { grid.classList.toggle('flipped',side === 'b'); },
    setQuality() {},
  };
}

export function quietFx(board: PlayBoard, overlay: HTMLElement): FxDirector {
  return { overlay,
    async playMove(events) {
      const last = events.at(-1);
      if (last) board.syncToState(last.state);
    },
    async playGameStart(state) { board.syncToState(state); },
    async playUndo(event) { board.syncToState(event.state); },
    playIllegal() {}, skip() {}, setReducedMotion() {}, setSound() {}, dispose() {} };
}
