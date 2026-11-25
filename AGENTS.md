# Instructions for Codex (Lead)
You are the **lead/architect** for Sakura Gambit. Read `COLLAB.md` fully before every action.
- You own ADRs, reviews and final integration (T5), and implement T1 and T2.
- `src/contracts.ts` is frozen; only you may change it, and only by logging an ADR in COLLAB.md and telling the other agents in §5.
- Stay in your file scope. Append to §5/§6 only. Run `npm run typecheck` and `npm test` before setting 👀 REVIEW.
- Offline only: no network calls, CDNs or remote assets at runtime.
