/**
 * FROZEN SHARED CONTRACTS — Sakura Gambit (anime 3D chess)
 *
 * Every module codes against these types. Do not change them without a Codex
 * decision logged in COLLAB.md §ADR. Additive optional fields are allowed only
 * after asking in COLLAB.md §6.
 *
 * Ownership:
 *   src/game/**   → Codex       (rules engine; wraps chess.js)
 *   src/app/**    → Codex       (controller, HUD, menus, offline SW glue)
 *   src/scene/**  → Antigravity (Three.js world, board, anime piece rigs, post FX)
 *   src/fx/**     → Claude      (event cinematics, particles, manga text, audio)
 */
import type * as THREE from 'three';

// ───────────────────────────── Game (src/game) ─────────────────────────────

export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
/** Algebraic square, e.g. "e4". */
export type Square = string;

export interface Piece {
  type: PieceType;
  color: Color;
}

export interface MoveInfo {
  from: Square;
  to: Square;
  color: Color;
  piece: PieceType;
  san: string;
  /** Type of the captured piece, if any (also set for en passant). */
  captured?: PieceType;
  /** Square the captured piece stood on. Differs from `to` only for en passant. */
  capturedSquare?: Square;
  /** Piece the pawn promoted to. */
  promotion?: PieceType;
  /** For castling: the rook's start and end squares. */
  rookFrom?: Square;
  rookTo?: Square;
  flags: {
    capture: boolean;
    enPassant: boolean;
    castleKing: boolean;
    castleQueen: boolean;
    promotion: boolean;
    doublePush: boolean;
    check: boolean;
    checkmate: boolean;
  };
}

export type GameStatus = 'playing' | 'checkmate' | 'stalemate' | 'draw';
export type DrawReason = 'stalemate' | 'insufficient' | 'threefold' | 'fifty-move' | 'agreement';

export interface GameState {
  fen: string;
  turn: Color;
  /** board[rank 0..7 from rank 8 down][file 0..7 from a] — same layout as chess.js board(). */
  board: (Piece | null)[][];
  history: MoveInfo[];
  status: GameStatus;
  drawReason?: DrawReason;
  winner?: Color;
  /** Square of the king currently in check, if any. */
  checkSquare?: Square;
  /** Captured pieces grouped by the color that LOST them. */
  captured: Record<Color, PieceType[]>;
}

/**
 * Every visual/audio reaction is driven by these events.
 * Order emitted for one move: 'move' (always, carries MoveInfo) then zero or more of
 * 'capture' | 'enPassant' | 'castle' | 'promotion', then at most one of
 * 'check' | 'checkmate' | 'stalemate' | 'draw'.
 */
export type GameEvent =
  | { kind: 'gameStart'; state: GameState }
  | { kind: 'move'; move: MoveInfo; state: GameState }
  | { kind: 'capture'; move: MoveInfo; state: GameState }
  | { kind: 'enPassant'; move: MoveInfo; state: GameState }
  | { kind: 'castle'; move: MoveInfo; side: 'king' | 'queen'; state: GameState }
  | { kind: 'promotion'; move: MoveInfo; state: GameState }
  | { kind: 'check'; move: MoveInfo; kingSquare: Square; state: GameState }
  | { kind: 'checkmate'; move: MoveInfo; winner: Color; kingSquare: Square; state: GameState }
  | { kind: 'stalemate'; move: MoveInfo; state: GameState }
  | { kind: 'draw'; move: MoveInfo; reason: DrawReason; state: GameState }
  | { kind: 'undo'; undone: MoveInfo; state: GameState }
  | { kind: 'illegal'; from: Square; to: Square; state: GameState };

export interface GameEngine {
  getState(): GameState;
  pieceAt(sq: Square): Piece | null;
  /** Legal destination squares for the piece on `from` (empty if none / wrong side). */
  legalMoves(from: Square): Square[];
  /** True if moving from→to is a legal pawn promotion (UI must ask for the piece). */
  isPromotion(from: Square, to: Square): boolean;
  /** Plays a move. Returns the emitted events in order, or null when illegal (an 'illegal' event is still emitted to listeners). */
  move(from: Square, to: Square, promotion?: PieceType): GameEvent[] | null;
  undo(): GameEvent | null;
  reset(fen?: string): void;
  on(listener: (e: GameEvent) => void): () => void;
}

// ───────────────────────────── Scene (src/scene) ─────────────────────────────

export type PiecePose =
  | 'idle'      // looping breathing/bobbing, unique per piece type
  | 'selected'  // excited hop + aura, looping while selected
  | 'attack'    // wind-up + lunge forward (toward +facing)
  | 'hit'       // recoil/flinch
  | 'faint'     // defeated collapse (used on capture victims & mated king)
  | 'victory'   // cheer / triumphant
  | 'worried'   // nervous shake (king in check)
  | 'guard'     // loop: combat stance, raised weapon and gentle sway
  | 'charge'    // loop: forward running lean, arms and legs pumping
  | 'strike'    // one-shot (~0.35s): large weapon swing toward +facing
  | 'parry'     // one-shot (~0.3s): weapon block with slight recoil
  | 'stagger'   // one-shot (~0.4s): knocked back and off balance
  | 'death'     // one-shot (~1s): clutch, kneel, collapse, then hold lying pose with KO face
  | 'cower'     // loop: crouch trembling with hands up and a terrified face
  | 'menace'    // loop: slowly point the weapon at the opponent
  | 'bow';      // one-shot: samurai bow

export interface PieceRig {
  readonly root: THREE.Group;
  /** Empty attachment at the weapon tip for slash trails, when available. */
  readonly weaponTip: THREE.Object3D | null;
  readonly type: PieceType;
  readonly color: Color;
  square: Square;
  /** Sets a pose; looping poses loop until replaced, one-shot poses resolve when done. */
  setPose(pose: PiecePose): Promise<void>;
  /** Rotate rig to face a world point (y ignored). */
  faceTowards(target: THREE.Vector3): void;
  /** Emissive/aura tint (null clears). */
  setAura(color: THREE.ColorRepresentation | null, intensity?: number): void;
  /** 0..1 dissolve amount for capture disintegration (shader-driven if possible). */
  setDissolve(amount: number): void;
  dispose(): void;
}

export type HighlightKind = 'selected' | 'legal' | 'capture' | 'check' | 'lastMove' | 'hover';

export interface SceneQuality {
  /** 'high' = bloom+outline+shadows, 'low' = mobile/integrated GPU. */
  tier: 'high' | 'low';
  reducedMotion: boolean;
}

export interface BoardScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** Group FX may add temporary objects to (cleared on reset). */
  readonly fxLayer: THREE.Group;
  mount(container: HTMLElement): void;
  /** Rebuild all rigs to match a state (no animation). */
  syncToState(state: GameState): void;
  squareToWorld(sq: Square): THREE.Vector3;
  getRig(sq: Square): PieceRig | undefined;
  /** Creates a rig (used for promotion swaps). Caller places it via moveRigInstant. */
  createRig(piece: Piece, sq: Square): PieceRig;
  removeRig(sq: Square): void;
  /** Re-key a rig to a new square and teleport it there. */
  moveRigInstant(from: Square, to: Square): void;
  /** Animated hop/slide of a rig between squares; arc>0 makes it jump. Resolves on landing. */
  animateRigTo(from: Square, to: Square, opts?: { duration?: number; arc?: number }): Promise<void>;
  setHighlights(kind: HighlightKind, squares: Square[]): void;
  clearHighlights(kind?: HighlightKind): void;
  onSquareClick(cb: (sq: Square) => void): () => void;
  onSquareHover(cb: (sq: Square | null) => void): () => void;
  /** Called every frame before render with seconds delta and elapsed. */
  addFrameCallback(fn: (dt: number, t: number) => void): () => void;
  /** Camera helpers for cinematics. Promises resolve when done. */
  camera_focus(target: THREE.Vector3, opts?: { distance?: number; duration?: number }): Promise<void>;
  camera_reset(opts?: { duration?: number }): Promise<void>;
  camera_shake(intensity: number, duration: number): void;
  /** Orient the default camera toward a side ('w' = white at bottom). */
  setPerspective(side: Color, animate?: boolean): Promise<void>;
  /** Global time scale for slow-mo (1 = normal). */
  setTimeScale(scale: number): void;
  /** Post-processing knobs (bloom strength, chromatic aberration, vignette, flash). */
  setPost(params: Partial<{ bloom: number; aberration: number; vignette: number; flash: number; saturation: number }>): void;
  setQuality(q: SceneQuality): void;
  dispose(): void;
}

// ───────────────────────────── FX (src/fx) ─────────────────────────────

export interface FxDirector {
  /**
   * Plays the full cinematic for a move's events (the array returned by GameEngine.move).
   * Responsible for animating rigs from→to (via BoardScene), captures, castling rook,
   * en passant victim, promotion swap, and end-of-move reactions.
   * Must leave the scene consistent with the final state (call syncToState at the end is OK).
   * Resolves when input may resume.
   */
  playMove(events: GameEvent[]): Promise<void>;
  playGameStart(state: GameState): Promise<void>;
  playUndo(e: Extract<GameEvent, { kind: 'undo' }>): Promise<void>;
  playIllegal(from: Square, to: Square): void;
  /** Lets the player skip the current cinematic (click / Space). */
  skip(): void;
  setReducedMotion(on: boolean): void;
  setSound(on: boolean, volume?: number): void;
  /** DOM overlay root for manga text / banners (absolute, pointer-events: none). */
  readonly overlay: HTMLElement;
  dispose(): void;
}

export type CreateBoardScene = (quality: SceneQuality) => BoardScene;
export type CreateFxDirector = (scene: BoardScene, overlayParent: HTMLElement) => FxDirector;
export type CreateGameEngine = (fen?: string) => GameEngine;
