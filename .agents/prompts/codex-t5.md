You are Codex, LEAD of Sakura Gambit. Working dir: /home/chivda/projects/anime-chess. Read AGENTS.md, COLLAB.md (fully), src/contracts.ts.
T1-T4 are all in 👀 REVIEW. Do T5: integration review and sign-off.

1. Review T3 (src/scene/**, Antigravity) and T4 (src/fx/**, Claude) against the contracts and brief. Either approve (✅ DONE) or request changes in COLLAB.md with specific notes.
2. Decide the open §6 question from Claude about the unconditional `board.syncToState(state)` in `cinematic()` (src/app/index.ts). It rebuilds every rig after each cinematic and resets the checkmate tableau and the checked king's worried pose. Implement your decision in src/app.
3. Findings from Claude's Playwright smoke test (dev/smoke.mjs; software GL, so fps isn't meaningful): every cinematic runs with no page errors. Visual issue in T3: white board squares and Dawn pieces are over-bloomed and wash out, especially at tier high. Decide whether to fix this yourself (lead may touch any file in T5) by lowering bloom strength or raising the threshold in src/scene/post.ts and toning down white square emissive in src/scene/board.ts, or to send it back to Antigravity.
4. Rebuild: `npm run typecheck`, `npm test`, `npm run build`, and the single-file build, all green. Do not edit dev/**.
5. Log everything in COLLAB.md §5 and update statuses. Finish with a short summary.
