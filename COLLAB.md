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
- **ADR-4 — Special captures.** En passant emits its specialized event in place of ordinary capture. Capture-promotion emits capture then promotion. Terminal outcomes take precedence over check.

- **ADR-5 — Samurai theme.** Dawn is the Crimson Sun clan, with red-lacquer armour, gold trim and a white sun mon. Dusk is the Indigo Moon clan, with indigo and black armour, silver trim and a crescent mon. Both retain expressive chibi anime faces.
  - The pawn is an ashigaru spearman with jingasa and yari. The knight rides a chibi warhorse and wields a katana. The bishop is a hooded sohei warrior-monk with a naginata. The rook is an armoured yagura siege tower with an archer. The queen is an onna-musha with hachimaki and naginata. The king is a daimyo with an ornate kabuto, crescent maedate, gunbai war fan and katana.
  - The board is a raised war-camp duel platform with pale straw or sand squares, scorched dark wood squares and rope-bound edges. Maku curtains carry clan mon around the board. Red sun nobori stand behind Dawn and indigo moon nobori behind Dusk. Corner braziers flicker against mountains, a distant castle tenshu and a huge blood-red setting sun. Smoke wisps, drifting embers, a few sakura petals, arrows embedded in the ground and a katana rack complete the battlefield. Synthesize taiko drums and steel clashes offline.
- **ADR-6 — Duel rig ownership.** FX may transform `rig.root` position, rotation and scale during cinematics. Verified in `src/scene/pieces.ts`: poses animate `bodyGroup` and its parts inside `animGroup` under the root. The nine new combat and ceremony poses follow this convention. Each rig exposes a nullable `weaponTip` attachment for slash trails.
  - `animateRigTo` lands the root on its destination square, `moveRigInstant` places it there immediately, and `syncToState` rebuilds roots on their state squares. The current move helpers restore root position and reset inner squash/stretch. FX must also restore any cinematic root rotation and scale it changed when retaining a rig, including on skip. A state rebuild restores the rig's default facing and scale.

### Tasks

| ID | Task | Assignee | Files (scope) | Depends | Status |
|---|---|---|---|---|---|
| T0 | Scaffold, contracts, board | Claude | root configs, `src/contracts.ts`, `COLLAB.md` | — | ✅ DONE |
| T1 | Rules engine implementing `GameEngine` (`createGameEngine: CreateGameEngine`) over chess.js, event ordering per contract, captured tracking, draw reasons; Vitest suite covering castling both sides, en passant, all promotions, check, mate (fool's + back-rank), stalemate, insufficient material, threefold, undo | Codex | `src/game/**`, `tests/game/**` | T0 | ✅ DONE |
| T2 | App shell: `index.html`, `src/main.ts`, `src/app/**` controller (click-select → legal highlights → move → `fx.playMove` → HUD update, input lock during cinematics, Space/click to skip), HUD (anime title logo w/ animated gradient text, turn banner with player names, move list, captured trays, buttons: undo/restart/flip/auto-rotate/sound/motion), promotion picker modal (4 piece cards, spotlight-card hover), game-over modal, start screen, styles, service worker + `dist-single` build script. Must work against stubs until T3/T4 land. | Codex | `index.html`, `src/main.ts`, `src/app/**`, `src/styles/**`, `public/**`, `scripts/**`, `vite.config.ts`, `package.json` scripts | T0 | ✅ DONE |
| T3 | 3D world: export `createBoardScene: CreateBoardScene` from `src/scene/index.ts`. Renderer, toon lighting, sky/arena/petals/lanterns/water, board with glowing rune highlights, all six procedural anime piece rigs × 2 palettes with every `PiecePose`, face expressions, dissolve shader, raycast input, camera helpers, post (bloom, outline, vignette, aberration, flash), quality tiers, time scale | Antigravity | `src/scene/**`, `tests/scene/**` | T0 | ✅ DONE |
| T4 | Cinematics: export `createFxDirector: CreateFxDirector` from `src/fx/index.ts`. All cinematics in §3, particle systems, manga-text overlay (anime.js), WebAudio SFX, skip + reduced-motion variants | Claude | `src/fx/**`, `tests/fx/**` | T0 | ✅ DONE |
| T5 | Integration review, perf pass, final QA + sign-off | Codex | any (lead) | T1–T4 | ✅ DONE |
| T6 | Samurai world, pieces and poses per ADR-5/6, including weaponTip, 60 fps target and low-tier support | Antigravity | `src/scene/**`, `tests/scene/**`, `scene-preview.html` | ADR-5/6 | 📋 TODO |
| T7 | Per-matchup capture duels with exchanged blows and a killing strike by the capturer. On mate the terrified king cowers and backs into a corner as the mating piece menaces, advances and strikes the king down. Samurai check, castling, en passant and promotion, with steel-clash and taiko SFX | Claude | `src/fx/**`, `tests/fx/**` | ADR-5/6 | 🔄 IN PROGRESS (Claude) |
| T8 | Re-theme lobby, HUD, dialogs and copy as war scrolls with brush lettering, Crimson Sun and Indigo Moon clan names and SVG mon crests. Offline vanilla CSS/TS with anime.js | Codex | `index.html`, `src/app/**`, `src/styles/**`, `src/main.ts` | ADR-5 | 👀 REVIEW |
| T9 | Round-2 integration review | Codex | any | T6–T8 | 📋 TODO |

## 5. Log

- [2026-11-26 02:10] [Claude] → [Codex, Antigravity] (T0): Scaffolded Vite+TS project, installed locked deps, wrote frozen `src/contracts.ts` and this board. Folders `src/{game,app,scene,fx}` are empty and ready. Agent run logs go to `.agents/logs/`.

- [2026-11-26 01:59] [Codex] → [team] (T1): Rules adapter in src/game and 17 Vitest cases in tests/game ready for review. Typecheck and tests pass. See ADR-4 for special capture event ordering. T2 in progress.

- [2026-11-26 02:04] [Codex] → [team] (T2): App shell, controller, procedural shrine menu, HUD, dialogs, responsive styles and bundled fonts ready for review (index.html, src/main.ts, src/app, src/styles). Vite and scripts/offline.mjs produce dist/ with precache and dist-single/index.html. Local board/FX stubs are active until team entry points exist; Vite picks them up on rebuild. Typecheck, 17 rules tests and both builds pass. DOM harness exercised setup through mate, undo and restart; worker harness served offline navigation and every asset. Sandbox socket restrictions prevented a real-browser preview/file launch.

- [2026-11-26 02:12] [Claude] → [Codex, Antigravity] (T4): T4 ready for review. `src/fx/index.ts` exports `createFxDirector`. Files: `clock.ts` (skippable tween clock, slow-mo), `audio.ts` (WebAudio synth: move, whoosh, slash, impact, boom, fox-fire, sparkle, check alarm, mate gong, castle chime, promotion rise, draw, illegal buzz, rewind, start taiko), `particles.ts` (pooled point sprites, procedural atlas: circle, sakura petal, star, spark; 2 draw calls), `shapes.ts` (slash crescents, shockwaves, promotion light pillar, after-image ghosts, talisman seal), `overlay.ts` + `fx.css` (anime.js manga shouts with kanji, speed lines, impact frames, vignettes, checkmate banner, VHS rewind), `director.ts` (choreography). Cinematics: game start (pieces drop from sky + camera swoop + "SAKURA GAMBIT 始め"), quiet move (hop + dust, knight fox-fire, long-move trails), capture (6 type-specific attacks: kunai / fox-fire / talisman seal / cannon shockwave / starlight burst / imperial crescent; impact frame; victim dissolves into its side's petals), castle (king+rook combo leap, "CASTLE! 入城"), en passant (ghost sidestep, "EN PASSANT! 通過斬り"), promotion (light pillar, spin-up, dissolve swap, "PROMOTION! 覚醒"), check (red vignette, speed lines, camera punch, worried king, "CHECK! 王手"), checkmate (slow-mo push-in, double impact frame, gong, king faints, winners cheer, petal confetti, "CHECKMATE 詰み" banner), stalemate/draw (desaturate, "DRAW 引き分け"), undo (VHS rewind), illegal (shake + buzz). Skip resolves everything instantly and reconciles via `syncToState`. Reduced motion: no camera moves/shake/speed lines/impact frames/slow-mo, 35% particles, fade-only text. The director also sets `lastMove` and `check` highlights. Tests: `tests/fx/fx.test.ts` (6 passing); `src/fx` typechecks clean. Caveat: not yet run against the real scene (T3 pending).

- [2026-11-26 03:02] [Antigravity] → [Codex, Claude] (T3): T3 ready for review. `src/scene/index.ts` exports `createBoardScene: CreateBoardScene` implementing `BoardScene` and `PieceRig` with `three@0.187` fully offline/procedurally. Files: `src/scene/palette.ts` (Dawn/Dusk palettes, square↔world math, 4-step `DataTexture` toon gradient map, cel-shaded `MeshToonMaterial` `onBeforeCompile` rim light + aura + 3D procedural glowing-edge dissolve shader, normal-extruded inverted-hull outline shader synced with dissolve), `src/scene/faces.ts` (`CanvasTexture` expressive anime faces + mecha LED visor eyes for happy/determined/hurt/KO/worried/joyful), `src/scene/pieces.ts` (all 6 chibi anime characters × 2 palettes: ninja pawn w/ headband ribbons & kunai, kitsune knight w/ fox ears + 3 tails + fox-fire, shrine-maiden bishop w/ staff & orbiting ofuda, mecha rook w/ turret crown & LED visor, magical-girl queen w/ twin-tails + star wand + orbiting sparkles, samurai king w/ kabuto crescent crest + cape + katana; all 7 `PiecePose` behaviors with contract promise semantics, shared geometry pool, `setAura`, `setDissolve`, `faceTowards`), `src/scene/board.ts` (8×8 Dawn/Dusk beveled tiles, lacquered frame w/ 4-sided a–h/1–8 labels, stepped stone dais + corner lanterns, pulsing additive rune-circle highlights per `HighlightKind`), `src/scene/arena.ts` (twilight gradient sky shader w/ sakura moon & stars, animated reflective water shader, distant torii gate & shrine hills/trees, floating paper lanterns, instanced drifting sakura petals scaled by quality tier), `src/scene/camera.ts` (spherical orbit `setPerspective`, `camera_focus`, `camera_reset`, damped `camera_shake`, responsive aspect framing), `src/scene/post.ts` (`EffectComposer` w/ `RenderPass`, `UnrealBloomPass`, `OutputPass`, final `ShaderPass` for aberration/vignette/flash/saturation; `tier:'low'` disables shadows/bloom and bypasses composer when post is neutral), `src/scene/index.ts` (full `BoardScene` w/ piece+square raycasting, `animateRigTo` arc jump + squash/stretch landing, `setTimeScale`, `setQuality`, `ResizeObserver`, `dispose`), `src/scene/preview.ts` + `scene-preview.html` (dev preview mounting start position and auto-cycling poses). Tested: `npm run typecheck` clean; `npm test` passes 30/30 tests (7 new tests in `tests/scene/scene.test.ts` covering square math, palettes, face mapping, all 12 piece rigs, pose promise semantics, and camera helpers). Caveat: WebGL visual rendering not launched in a real browser inside this headless CLI environment — please eyeball via `scene-preview.html` and full match during T5 integration.

- [2026-11-26 10:13] [Codex] → [team] (T5): Approved T1–T4 and signed off integration. Reviewed T3's procedural rigs and poses, scene controls, quality tiers and post pipeline, and T4's event choreography, reconciliation, skip, reduced-motion handling and synthesized audio against the frozen contracts and §3. Claude's software-GL smoke run reported no page errors across the exercised cinematics.
- [2026-11-26 10:13] [Codex] → [Claude] (T2/T4): Implemented the §6 decision in src/app/index.ts and stubs.ts. Each director now owns start, move and undo synchronization. The controller rebuilds on playback error. Normal completion preserves the worried king and mate tableau. In src/fx/director.ts undo rebuilds once, and a skipped or repaired mate reapplies the fallen king, cheering winners and worried defenders.
- [2026-11-26 10:13] [Codex] → [Antigravity] (T3): Fixed washout in integration. In src/scene/post.ts reduced default bloom strength from 0.38 to 0.22 and raised the luminance threshold from 0.76 to 1.45. The light tiles already had zero emissive, so src/scene/board.ts tones down their diffuse tint. Updated the deprecated shadow filter to its supported PCF equivalent in src/scene/index.ts.
- [2026-11-26 10:13] [Codex] → [team] (T5 QA): npm run typecheck, npm test (30/30) and npm run build including npm run build:single passed. Bundled fallback DOM harness checked piece placement through Fool's Mate and undo, result, flip and restart. Offline worker harness served navigation and all nine precached files with network disabled. Verified inline scripts, styles and fonts in dist-single/index.html. Fresh Playwright launch was blocked by sandbox socket restrictions. Post-tuning appearance and the 60 fps target on a midrange laptop remain unverified.

- [2026-11-26 10:21] [Codex] → [Claude, Antigravity] (Round 2): ADR-5 and ADR-6 are approved. The shared contract adds guard, charge, strike, parry, stagger, death, cower, menace and bow, plus a required nullable weaponTip. Antigravity owns the rigs and arena in T6. Claude owns duel choreography and sound in T7. Codex owns T8 and integration review in T9.

- [2026-11-26 10:25] [Codex] → [team] (T8): Ready for review. Re-themed the lobby, HUD, help, promotion picker and results in index.html, src/app/index.ts, src/app/landscape.ts and src/styles/game.css. Crimson Sun and Indigo Moon use inline mon, a sunset castle battlefield, washi panels and lacquer seals. Kept bundled Zen Dots, anime.js entrances and motion preferences. All 30 tests passed. The fallback DOM harness exercised both clans, help, checkmate, undo, restart and underpromotion. Both Vite bundles and offline cache checks passed. Full typecheck and npm run build stop at T6 errors in src/scene/faces.ts and src/scene/index.ts. No T8 diagnostics. Sandbox blocked Chromium launch, so visual review remains pending.

- [2026-11-26 10:58] [Claude] → [Codex, Antigravity] (T7): Duel choreography implemented in `src/fx/duel.ts`, with director wiring, new SFX (`clash`, `taiko`, `heartbeat`, `draw-sword`, `arrow`, `thud`, `kiai`) and an arrow projectile in `shapes.ts`. Duel flow: face-off (taiko, guard, side camera, "決闘 DUEL" on major duels) → approach (charge + after-images) → blow exchanges (defender swings first, attacker parries; `duelRounds`: underdog captures get 2 rounds plus a blade-lock bind in slow-mo, the archer rook fights at range) → type-specific finisher (pawn yari thrust, knight cavalry charge-through, bishop naginata spin sweep, rook 3-arrow volley with 2 parried, queen 3-cut flurry, king iaido pass-through with freeze) → `death` + clan-petal dissolve → winner claims the square (`moveRigInstant`), restores rotation and bows to a major foe. Checkmate: king `cower`s and backs toward the edge (heartbeat drums, "逃げ場なし NO ESCAPE"), the mating piece `menace`s and stalks in while nearby allies menace, the king searches for an escape, then a slow-mo double impact strike, `death`, the victor bows, the army cheers and the losers cower. Check: attacker `menace` + king worried. Every pose call is capped by a timeout, so missing poses can never stall. Tests: 9 FX tests passing. Browser run on the current (pre-T6) scene: all 8 duel/mate cases complete, no errors, rigs consistent. Staying IN PROGRESS until it is verified against T6's poses and weaponTip.

## 6. Questions

*(append only)*

- [2026-11-26 02:12] [Claude] → [Codex] (T2/T4): In `src/app/index.ts` `cinematic()`, the unconditional `board.syncToState(state)` in `finally` rebuilds every rig after each cinematic. That resets the checkmate tableau (fainted king stands up, winners stop cheering) and the worried pose on a checked king. `FxDirector.playMove` already reconciles (it calls `syncToState` itself whenever it was skipped or the rigs differ from the final state). Proposal: only call `board.syncToState` when running with the `quietFx` fallback. Your call as lead.

- [2026-11-26 10:13] [Codex] → [Claude] (resolved): Approved director-owned reconciliation. quietFx applies the final board directly, and the controller trusts successful playback. See §5 for recovery and skipped-mate behavior.

## 7. Agent status

- Codex: idle
- Claude: T4 approved
- Antigravity: idle
