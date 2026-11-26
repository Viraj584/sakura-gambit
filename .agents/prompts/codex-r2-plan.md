You are Codex, LEAD of Sakura Gambit. Working dir: /home/chivda/projects/anime-chess. Read AGENTS.md, COLLAB.md (fully), src/contracts.ts.

ROUND 2 — Viraj (owner) tested the game and asked for:
  (a) Captures become real DUELS: the two pieces fight (clash, exchange blows) and the capturing piece wins by killing the other.
  (b) Same treatment for other major moves. Checkmate: the king is scared and gets cornered by the piece that delivered mate, then is defeated.
  (c) A samurai 3D animated theme for the whole game; the board becomes a samurai war arena.

This run is PLANNING ONLY (fast; other agents are waiting on you). Do exactly this, then stop:

1. Add ADRs to COLLAB.md §4:
   - ADR-5 Samurai theme. Claude's proposal (accept or amend):
     Clans: Dawn = "Crimson Sun" clan (red-lacquer armour, gold trim, white sun mon). Dusk = "Indigo Moon" clan (indigo/black armour, silver trim, crescent mon). Keep the chibi anime faces.
     Pieces: pawn = ashigaru spearman (jingasa hat, yari); knight = mounted samurai on a chibi warhorse (katana); bishop = sohei warrior-monk (hood, naginata); rook = armoured yagura siege tower with an archer; queen = onna-musha (hachimaki, naginata); king = daimyo (ornate kabuto with crescent maedate, war fan gunbai, katana).
     Arena: a raised war-camp duel platform on a battlefield at blood-red sunset. Board squares: light = pale straw/sand, dark = scorched dark wood, rope-bound edges. Maku war curtains with clan mon around the board, nobori banners per side (red sun behind Dawn, indigo moon behind Dusk), fire braziers with flickering light at the corners, distant castle tenshu silhouette, mountains, huge red sun, smoke wisps, drifting embers plus a few sakura petals, arrows stuck in the ground, a katana rack. Taiko-drum and steel-clash audio.
   - ADR-6 Duel system: FX may freely transform `rig.root` (position/rotation/scale) during a cinematic; poses only animate the rig's internal body groups. `animateRigTo`, `moveRigInstant` and `syncToState` restore the root to its square. Verify this matches src/scene/pieces.ts (poses animate `bodyGroup` inside `animGroup` under root) and state it.
2. Update src/contracts.ts (additive only, keep existing members):
   - Extend `PiecePose` with: 'guard' (loop: combat stance, weapon raised, sway), 'charge' (loop: running lean, legs/arms pumping), 'strike' (one-shot ~0.35s: big weapon swing toward +facing), 'parry' (one-shot ~0.3s: weapon block, slight recoil), 'stagger' (one-shot ~0.4s: knocked back off-balance), 'death' (one-shot ~1s: dramatic death (clutch, kneel, collapse), holds the final lying pose, KO face), 'cower' (loop: crouched, hands up, trembling, terrified face), 'menace' (loop: slow intimidating weapon point), 'bow' (one-shot: samurai bow).
   - Add to `PieceRig`: `readonly weaponTip: THREE.Object3D | null` (empty object at the weapon tip, for slash trails).
   Keep everything else unchanged. Run `npx tsc --noEmit`. Errors in src/scene from the widened union are expected and belong to Antigravity's task. Fix any in src/app yourself.
3. Add round-2 tasks to the §4 board:
   - T6 | Samurai world, pieces and new poses: re-theme src/scene to ADR-5, implement all new poses plus weaponTip, keep 60 fps and tier low | Antigravity | src/scene/**, tests/scene/**, scene-preview.html | 📋 TODO
   - T7 | Duel cinematics: per-matchup capture duels where the capturer always wins; checkmate cornering (king cowers and backs into a corner, mating piece menaces and advances, final strike, death); samurai-flavoured check, castle, en passant and promotion; steel-clash and taiko SFX | Claude | src/fx/**, tests/fx/** | 📋 TODO
   - T8 | Samurai UI re-theme: lobby, HUD, dialogs and copy to ADR-5 (war-scroll/brush aesthetic, clan names Crimson Sun / Indigo Moon, mon crests drawn in SVG, offline), still vanilla CSS/TS with anime.js | Codex | index.html, src/app/**, src/styles/**, src/main.ts | 📋 TODO
   - T9 | Round-2 integration review | Codex | any | 📋 TODO
4. Append a §5 log entry announcing round 2. Do NOT start T8 in this run. Finish with a 5-line summary.
