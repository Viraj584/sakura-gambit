You are Codex, LEAD of the Sakura Gambit team. Working dir: /home/chivda/projects/anime-chess.
Read AGENTS.md, COLLAB.md (fully) and src/contracts.ts first.

1. As lead, briefly review the brief/ADRs/contracts. Append any ADR refinements to COLLAB.md §4 ADRs (do NOT change src/contracts.ts unless something is truly unworkable; if so log ADR + §5 note). Keep this short — the other agents are already coding against the contracts.
2. Claim and implement T1 (rules engine + Vitest suite). Mark 🔄 then 👀 REVIEW with a §5 entry.
3. Claim and implement T2 (app shell, HUD, promotion picker, start + game-over screens, styles, service worker, single-file build to dist-single/). Until src/scene/index.ts and src/fx/index.ts exist, write tiny local stubs INSIDE src/app/ (e.g. src/app/stubs.ts) so the app compiles; wire the real `createBoardScene` from '../scene' and `createFxDirector` from '../fx' when present. Premium anime game menu feel: Zen Dots display font, M PLUS Rounded 1c UI text (both via @fontsource, bundled), animated gradient title text, glassy panels with glowing borders, shimmer buttons, spotlight hover cards (vanilla CSS/TS reimplementations of react-bits/Magic UI/Kokonut UI ideas), anime.js entrance timelines. Mobile responsive. Reduced-motion respected.
   For the single-file build you may add devDependency `vite-plugin-singlefile` and a `build:single` script.
4. Run `npm run typecheck` and `npm test`; fix failures in your scope. Do not edit src/scene/** or src/fx/**.
5. Update COLLAB.md task statuses and §5 log. Finish with a short summary.
