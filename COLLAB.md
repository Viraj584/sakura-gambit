# 🤝 COLLAB BOARD — Codex · Claude · Antigravity — *Sakura Gambit*

> Same rules as `~/ai-team/COLLAB.md`. Read this whole file before acting; re-read before each task.

## 1. Roles

| Agent | Role |
|---|---|
| **Codex** | 🧠 Lead / architect. Owns ADRs, reviews, final integration sign-off. Also implements T1/T2. |
| **Claude** (Claude Code) | 🛠️ Implementer — T4 (FX director). Integration helper. |
| **Antigravity** (`agy`) | 🛠️ Implementer — T3 (3D world & anime piece rigs). |
| **Human** (Viraj) | 👤 Final authority. |

## 2. Rules

1. `src/contracts.ts` is **frozen**. Code against it. Need a change? Ask in §6; only Codex decides.
2. Stay inside your file scope (§4). Never edit another agent's folder.
3. §5 Log and §6 Questions are **append-only**. Timestamps `YYYY-MM-DD HH:MM`.
4. When done: set status `👀 REVIEW`, append a §5 entry (files, what was built, how tested, caveats).
5. Every module must pass `npm run typecheck`. Runtime must be **fully offline**: no CDN, no remote fonts/textures/models, no network calls. Everything bundled or generated procedurally.
6. Respect `prefers-reduced-motion` and the `reducedMotion` flags in the contracts.

Status values: `📋 TODO` → `🔄 IN PROGRESS (Agent)` → `👀 REVIEW` → `✅ DONE` · `🔁 CHANGES REQUESTED` · `⛔ BLOCKED (reason)`

## 3. Project Brief

- **Goal:** *Sakura Gambit* — an offline, local **player-vs-player** chess game as a 3D, anime-themed website. Pieces are animated anime characters with idle personalities; every chess action gets its own cinematic.
- **Path:** `/home/chivda/projects/anime-chess/`
- **Stack (locked):** Vite 8 + TypeScript (strict) + vanilla DOM (no React) · `three` 0.187 (WebGL renderer, `three/examples/jsm` postprocessing allowed) · `chess.js` 1.4 for rules · `animejs` 4.5 for timelines (DOM overlays and object tweens) · `@fontsource/zen-dots` (display/manga titles) + `@fontsource/m-plus-rounded-1c` (UI text) · Vitest for logic tests.
- **Creative resources (from Viraj's resource sheet `~/Downloads/Conductor catalogs agents and creative resources.md` and the Roadmap Atlas handoff `~/ai-team/project/design/ui-handoff.md`):** anime.js for timelines/SVG motion; react-bits / Magic UI / Kokonut UI / Aceternity used as **visual references only** (glow borders, shimmer buttons, spotlight cards, animated gradient text, particle backgrounds) — reimplement the effects in vanilla CSS/TS, do not add React. Three.js for 3D. Design taste per `impeccable` / `ui-ux-pro-max`: bold but intentional, not generic neon.
- **Art direction:** cel-shaded (MeshToonMaterial + gradient map + inverted-hull or post outline) anime look. Twilight sakura shrine arena: gradient sky, drifting cherry-blossom petals, floating lanterns, board on a stone dais over water. White side = "Dawn" palette (ivory, sakura pink, gold). Black side = "Dusk" palette (indigo, violet, cyan glow). All pieces built **procedurally** from primitives (no external models), chibi proportions, big expressive eyes (canvas-texture faces that can change expression):
  - Pawn — little ninja/shinobi apprentice with headband
  - Knight — kitsune (fox spirit) warrior, ears + tails
  - Bishop — shrine-maiden mage with staff + floating ofuda talismans
  - Rook — mini-mecha fortress / guardian golem
  - Queen — magical girl with ribbons and a star wand, orbiting sparkles
  - King — samurai lord with kabuto crest and cape
- **Cinematics (T4):** game-start intro sweep · move (hop with dust puff) · capture (attacker dash + slash arc + impact frame + victim dissolves into petals, type-specific attack flavors) · check (red alert vignette, speed lines, "王手! CHECK!" manga text, king `worried`) · checkmate (slow-mo, camera dolly on king, impact frames, "CHECKMATE" banner, king faints, winners cheer, confetti petals) · castle (king+rook combo leap with crossing trails, "CASTLE!") · en passant (ghost after-image sidestep strike, "EN PASSANT!") · promotion (light pillar transformation, "PROMOTION!" + new piece reveal) · stalemate/draw (cool-down, "DRAW") · illegal move (shake + buzz) · undo (rewind VHS-style). WebAudio-synthesized SFX (no audio files). All skippable.
- **Offline definition of done:** `npm run build` produces `dist/` that (a) works via `npm run preview` with no network, (b) registers a service worker that caches all assets so a reload with network off still works, and (c) a `dist-single/index.html` single-file build that opens directly from `file://`.
- **Done when:** full legal chess incl. castling, en passant, promotion picker, check/mate/stalemate/draw detection, undo, restart, flip/auto-rotate camera, move list, captured trays, sound/motion toggles; all cinematics implemented; typecheck + tests green; 60 fps on a mid laptop at `tier: high`.

## 4. Plan & Task Board

### ADRs
- **ADR-1 — Event-driven architecture.** `GameEngine.move()` returns ordered `GameEvent[]`; the controller passes them to `FxDirector.playMove()`, which animates via `BoardScene` primitives, then reconciles with `syncToState`. Engine never touches rendering.
- **ADR-2 — Procedural art only.** No binary assets beyond the bundled fonts. Textures via `CanvasTexture` / shaders.
- **ADR-3 — Offline.** Bundled deps, SW precache, single-file build.
- *(Codex: add/adjust ADRs here.)*

### Tasks

| ID | Task | Assignee | Files (scope) | Depends | Status |
|---|---|---|---|---|---|
| T0 | Scaffold, contracts, board | Claude | root configs, `src/contracts.ts`, `COLLAB.md` | — | ✅ DONE |
| T1 | Rules engine implementing `GameEngine` (`createGameEngine: CreateGameEngine`) over chess.js, event ordering per contract, captured tracking, draw reasons; Vitest suite covering castling both sides, en passant, all promotions, check, mate (fool's + back-rank), stalemate, insufficient material, threefold, undo | Codex | `src/game/**`, `tests/game/**` | T0 | 📋 TODO |
| T2 | App shell: `index.html`, `src/main.ts`, `src/app/**` controller (click-select → legal highlights → move → `fx.playMove` → HUD update, input lock during cinematics, Space/click to skip), HUD (anime title logo w/ animated gradient text, turn banner with player names, move list, captured trays, buttons: undo/restart/flip/auto-rotate/sound/motion), promotion picker modal (4 piece cards, spotlight-card hover), game-over modal, start screen, styles, service worker + `dist-single` build script. Must work against stubs until T3/T4 land. | Codex | `index.html`, `src/main.ts`, `src/app/**`, `src/styles/**`, `public/**`, `scripts/**`, `vite.config.ts`, `package.json` scripts | T0 | 📋 TODO |
| T3 | 3D world: export `createBoardScene: CreateBoardScene` from `src/scene/index.ts`. Renderer, toon lighting, sky/arena/petals/lanterns/water, board with glowing rune highlights, all six procedural anime piece rigs × 2 palettes with every `PiecePose`, face expressions, dissolve shader, raycast input, camera helpers, post (bloom, outline, vignette, aberration, flash), quality tiers, time scale | Antigravity | `src/scene/**`, `tests/scene/**` | T0 | 📋 TODO |
| T4 | Cinematics: export `createFxDirector: CreateFxDirector` from `src/fx/index.ts`. All cinematics in §3, particle systems, manga-text overlay (anime.js), WebAudio SFX, skip + reduced-motion variants | Claude | `src/fx/**`, `tests/fx/**` | T0 | 📋 TODO |
| T5 | Integration review, perf pass, final QA + sign-off | Codex | any (lead) | T1–T4 | 📋 TODO |

## 5. Log

- [2026-11-26 02:10] [Claude] → [Codex, Antigravity] (T0): Scaffolded Vite+TS project, installed locked deps, wrote frozen `src/contracts.ts` and this board. Folders `src/{game,app,scene,fx}` are empty and ready. Agent run logs go to `.agents/logs/`.

## 6. Questions

*(append only)*

## 7. Agent status

- Codex: idle
- Claude: idle
- Antigravity: idle
