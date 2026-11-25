import { describe, expect, it } from 'vitest';
import { createGameEngine } from '../../src/game';
import type { GameEvent, PieceType } from '../../src/contracts';

describe('Sakura rules', () => {
  it('validates selection, rejects illegal moves, and publishes reset and undo', () => {
    const game = createGameEngine();
    const seen: GameEvent[] = [];
    const unsubscribe = game.on(e => seen.push(e));
    expect(game.legalMoves('e2').sort()).toEqual(['e3','e4']);
    expect(game.legalMoves('e7')).toEqual([]);
    expect(game.legalMoves('??')).toEqual([]);
    expect(game.pieceAt('e2')).toEqual({ type: 'p', color: 'w' });
    expect(game.undo()).toBeNull();
    expect(game.move('e2','e5')).toBeNull();
    const before = game.getState();
    const events = game.move('e2','e4');
    expect(events).toEqual(seen.slice(1));
    expect(game.getState().history[0].flags.doublePush).toBe(true);
    expect(game.undo()?.state).toEqual(before);
    game.reset();
    unsubscribe();
    game.reset();
    expect(seen.map(e => e.kind)).toEqual(['illegal','move','undo','gameStart']);
  });
  it.each([
    ['w','e1','g1','h1','f1','king'], ['w','e1','c1','a1','d1','queen'],
    ['b','e8','g8','h8','f8','king'], ['b','e8','c8','a8','d8','queen'],
  ])('castles %s %s→%s', (color, from, to, rookFrom, rookTo, side) => {
    const game = createGameEngine('r3k2r/8/8/8/8/8/8/R3K2R ' + color + ' KQkq - 0 1');
    expect(game.move(from,to)?.[1]).toMatchObject({ kind: 'castle', side, move: { rookFrom, rookTo } });
    expect(game.pieceAt(rookTo)).toEqual({ type:'r', color });
  });
  it('tracks the en passant victim and restores it on undo', () => {
    const game = createGameEngine('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
    const before = game.getState();
    const events = game.move('e5','d6')!;
    expect(events.map(e => e.kind)).toEqual(['move','enPassant']);
    expect(events[1]).toMatchObject({ move:{ capturedSquare:'d5', flags:{ capture:true } }, state:{ captured:{ b:['p'] } } });
    expect(game.pieceAt('d5')).toBeNull();
    expect(game.undo()?.state).toEqual(before);
  });
  it.each<PieceType>(['q','n','b','r'])('requires a choice and promotes to %s', piece => {
    const game = createGameEngine('1r5k/P6p/8/8/8/8/8/4K3 w - - 0 1');
    expect(game.legalMoves('a7').sort()).toEqual(['a8','b8']);
    expect(game.isPromotion('a7','b8')).toBe(true);
    expect(game.move('a7','b8')).toBeNull();
    expect(game.move('a7','b8',piece)?.slice(0,3).map(e => e.kind)).toEqual(['move','capture','promotion']);
    expect(game.pieceAt('b8')?.type).toBe(piece);
  });
  it('reports check and the threatened king', () => {
    const game = createGameEngine('7k/8/8/8/8/8/R7/K7 w - - 0 1');
    expect(game.move('a2','h2')?.[1]).toMatchObject({ kind:'check', kingSquare:'h8' });
  });
  it("plays fool's mate and blocks further moves until undo", () => {
    const game = createGameEngine();
    game.move('f2','f3'); game.move('e7','e5'); game.move('g2','g4');
    const events = game.move('d8','h4')!;
    expect(events.map(e => e.kind)).toEqual(['move','checkmate']);
    expect(events[1]).toMatchObject({ winner:'b', kingSquare:'e1' });
    expect(game.move('a2','a3')).toBeNull();
    expect(game.undo()?.state.status).toBe('playing');
  });
  it.each([
    ['6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1','a1','a8','checkmate',undefined],
    ['7k/5K2/8/6Q1/8/8/8/8 w - - 0 1','g5','g6','stalemate','stalemate'],
    ['7k/8/8/8/8/1r6/B7/K7 w - - 0 1','a2','b3','draw','insufficient'],
    ['7k/8/8/8/8/8/R7/K7 w - - 99 50','a2','b2','draw','fifty-move'],
  ])('resolves terminal position %s', (fen,from,to,status,reason) => {
    const game = createGameEngine(fen);
    expect(game.move(from,to)?.at(-1)?.kind).toBe(status);
    expect(game.getState().drawReason).toBe(reason);
  });
  it('detects threefold, then removes that occurrence on undo', () => {
    const game = createGameEngine();
    for (let cycle = 0; cycle < 2; cycle++) {
      game.move('g1','f3'); game.move('g8','f6'); game.move('f3','g1'); game.move('f6','g8');
    }
    expect(game.getState().drawReason).toBe('threefold');
    expect(game.undo()?.state.status).toBe('playing');
  });
});
