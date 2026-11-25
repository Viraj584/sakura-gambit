import { Chess, type Move, type Square } from 'chess.js';
import type { Color, CreateGameEngine, GameEvent, GameState, MoveInfo } from '../contracts';

const opposite = (color: Color): Color => color === 'w' ? 'b' : 'w';
const valid = (square: string): square is Square => /^[a-h][1-8]$/.test(square);

function describe(m: Move): MoveInfo {
  const king = m.isKingsideCastle(), queen = m.isQueensideCastle();
  const rank = m.from[1];
  return {
    from: m.from, to: m.to, color: m.color, piece: m.piece, san: m.san,
    captured: m.captured, promotion: m.promotion,
    capturedSquare: m.captured && (m.isEnPassant() ? m.to[0] + rank : m.to),
    rookFrom: king ? 'h' + rank : queen ? 'a' + rank : undefined,
    rookTo: king ? 'f' + rank : queen ? 'd' + rank : undefined,
    flags: {
      capture: !!m.captured, enPassant: m.isEnPassant(), castleKing: king, castleQueen: queen,
      promotion: m.isPromotion(), doublePush: m.isBigPawn(),
      check: /[+#]$/.test(m.san), checkmate: m.san.endsWith('#'),
    },
  };
}

export const createGameEngine: CreateGameEngine = fen => {
  let chess = new Chess(fen);
  const history: MoveInfo[] = [];
  const listeners = new Set<(e: GameEvent) => void>();
  const emit = (e: GameEvent) => { for (const listener of listeners) listener(e); };
  function getState(): GameState {
    const turn = chess.turn();
    const state: GameState = {
      fen: chess.fen(), turn, board: chess.board().map(row => row.map(p => p && ({ color: p.color, type: p.type }))),
      history: structuredClone(history), status: 'playing', captured: { w: [], b: [] },
    };
    for (const m of history) if (m.captured) state.captured[opposite(m.color)].push(m.captured);
    if (chess.isCheck()) state.checkSquare = chess.findPiece({ color: turn, type: 'k' })[0];
    if (chess.isCheckmate()) {
      state.status = 'checkmate';
      state.winner = opposite(turn);
    } else if (chess.isStalemate()) {
      state.status = 'stalemate';
      state.drawReason = 'stalemate';
    } else {
      if (chess.isInsufficientMaterial()) state.drawReason = 'insufficient';
      else if (chess.isThreefoldRepetition()) state.drawReason = 'threefold';
      else if (chess.isDrawByFiftyMoves()) state.drawReason = 'fifty-move';
      if (state.drawReason) state.status = 'draw';
    }
    return state;
  }
  const candidates = (from: string) => valid(from) && !chess.isGameOver()
    ? chess.moves({ square: from, verbose: true }) : [];
  return {
    getState,
    pieceAt(sq) {
      const piece = valid(sq) && chess.get(sq);
      return piece ? { ...piece } : null;
    },
    legalMoves: from => [...new Set(candidates(from).map(m => m.to))],
    isPromotion: (from, to) => candidates(from).some(m => m.to === to && m.isPromotion()),
    move(from, to, promotion) {
      if (!candidates(from).some(m => m.to === to && m.promotion === promotion)) {
        emit({ kind: 'illegal', from, to, state: getState() });
        return null;
      }
      history.push(describe(chess.move({ from, to, promotion })));
      const state = getState();
      const move = state.history[state.history.length - 1];
      const event = { move, state };
      const events: GameEvent[] = [{ kind: 'move', ...event }];
      if (move.flags.enPassant) events.push({ kind: 'enPassant', ...event });
      else if (move.captured) events.push({ kind: 'capture', ...event });
      if (move.rookFrom) events.push({ kind: 'castle', side: move.flags.castleKing ? 'king' : 'queen', ...event });
      if (move.promotion) events.push({ kind: 'promotion', ...event });
      if (state.winner && state.checkSquare) events.push({ kind: 'checkmate', winner: state.winner, kingSquare: state.checkSquare, ...event });
      else if (state.status === 'stalemate') events.push({ kind: 'stalemate', ...event });
      else if (state.drawReason) events.push({ kind: 'draw', reason: state.drawReason, ...event });
      else if (state.checkSquare) events.push({ kind: 'check', kingSquare: state.checkSquare, ...event });
      events.forEach(emit);
      return events;
    },
    undo() {
      if (!chess.undo()) return null;
      const event = { kind: 'undo' as const, undone: history.pop()!, state: getState() };
      emit(event);
      return event;
    },
    reset(nextFen) {
      chess = new Chess(nextFen);
      history.length = 0;
      emit({ kind: 'gameStart', state: getState() });
    },
    on(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
};
