You are Codex, LEAD of Sakura Gambit. Working dir: /home/chivda/projects/anime-chess. Read AGENTS.md, COLLAB.md fully, src/contracts.ts.
Do T9: the round-2 integration review. T6 (Antigravity, src/scene), T7 (Claude, src/fx, especially src/fx/duel.ts) and your own T8 are in 👀 REVIEW.
1. Review T6 and T7 against ADR-5 and ADR-6 and the owner's request: captures are real duels the capturer wins by killing the defender; checkmate has the king scared and cornered by the mating piece; samurai war-arena theme. Approve (✅ DONE) or request changes with specific notes.
2. Check the app controller still behaves with the new cinematics: input lock, skip (Space/click) mid-duel leaves a consistent board, undo after a duel, restart after checkmate. Fix any app-side issues.
3. npm run typecheck, npm test, npm run build (dist + dist-single) must be green. Do not edit dev/**.
4. Log in COLLAB.md §5, update statuses, short summary.
