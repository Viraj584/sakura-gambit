You are Antigravity, implementer on the Sakura Gambit team. Working dir: /home/chivda/projects/anime-chess.
Read GEMINI.md, COLLAB.md (fully) and src/contracts.ts first. Your task is T3. Only write in src/scene/**, tests/scene/**, and a root scene-preview.html (plus your own COLLAB.md status/§5/§6 lines).

Build `src/scene/index.ts` exporting `createBoardScene: CreateBoardScene` that fully implements the BoardScene and PieceRig contracts with three@0.187 (use three/examples/jsm/* for EffectComposer, UnrealBloomPass, OutputPass, ShaderPass etc.).
Requirements:
- Cel-shaded anime look: MeshToonMaterial with a 3-4 step gradientMap (DataTexture), inverted-hull outlines on pieces, soft rim light.
- Arena: twilight gradient sky dome (shader), instanced drifting sakura petals, floating paper lanterns with glow, board on a stone dais over water, distant torii gate silhouette. 60fps target; `tier:'low'` disables shadows/bloom and cuts particles.
- Board: 8x8 with Dawn (ivory/sakura) and Dusk (indigo/violet) squares, subtle file/rank labels, glowing pulsing rune-circle highlights per HighlightKind (check = red).
- Six procedural chibi anime characters x 2 palettes (COLLAB.md §3: ninja pawn, kitsune knight, shrine-maiden bishop, mecha rook, magical-girl queen, samurai king). Big expressive eyes via CanvasTexture faces with expressions mapped to poses (happy, determined, hurt, KO "x x", worried sweat, joyful). Distinct silhouettes from the default camera.
- Every PiecePose implemented procedurally (unique idle per type, selected, attack, hit, faint, victory, worried) with the contract's promise semantics. setAura, setDissolve (shader dissolve with glowing edge via onBeforeCompile), faceTowards.
- animateRigTo with arc jump + squash/stretch landing. Raycast click/hover on squares AND pieces (map to square). Camera helpers (focus/reset/shake/setPerspective), setTimeScale affecting all scene animation, setPost (bloom, aberration, vignette, flash, saturation via a final ShaderPass), resize, dispose.
- Fully offline, procedural only. No external assets.
Add dev preview `src/scene/preview.ts` + root `scene-preview.html` that mounts the scene with the start position and cycles poses.
Run `npm run typecheck` until your files are clean. Set T3 to 👀 REVIEW with a §5 log entry. Finish with a short summary.
