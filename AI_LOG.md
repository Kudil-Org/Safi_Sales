# AI_LOG

Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

## 2026-12-11

- Reviewed `Sales sow.pdf` and the supplied SOW 00–05 archive. Extracted the PDF text to the parent workspace and copied the original supplied contract files to `specs/`.
- Confirmed Node 22 is available. No project repository or configured Gateway, Supabase, Windmill, Calnode, ClickHouse, or LiteLLM endpoint was present.
- Presented and received approval for a local-first app with configurable integrations. Wrote the design and implementation plan.
- Initialized the local Git repository and created `.worktrees/safi-sales` on `feature/safi-sales-implementation`.
- Added the Node/TypeScript project foundation and core domain tests. The initial test run failed on the missing implementation as expected; implemented the lifecycle service and verified the first seven tests pass.
- Implemented the domain layer, local and Supabase storage adapters, Gateway/Calnode/ClickHouse adapters, API routes, and assistant-ui Workshop shell.
- Added the Harbour Kettles sample business and Template to exercise a second Template without changing service code.
- Dependency install initially hit the sandbox's cache-only network mode and an npm 10 peer-tree crash. Re-ran with the approved network path, local worktree cache, and legacy peer resolver. npm reported zero vulnerabilities.
- Expanded local acceptance coverage to 30 tests. The first expanded run caught a chat fallback blocked by an early configuration guard and a wrong pipeline name lookup; fixed both and reran successfully.
- Current verification: `npm test` passes (30 tests), TypeScript check and production build pass, supplied contract validation passes, and repository text secret scanning finds no known key-shaped values. Vite reports a large client chunk advisory.
- Added local startup and user instructions in `README.md` and `docs/one-page-guide.md`; added live-service acceptance gaps and deployment checklist in `docs/handover.md`.
- Production launch smoke testing found that the initial build type-checked without emitting the server. Updated `npm run build` to emit compiled TypeScript, rebuilt, launched `npm start`, and verified both the health route and Workshop root returned HTTP 200.
- No real service credentials, real leads, or external service mutations were used.
- Follow-up gap fixes: added Lotus AI Works copyright headers to all TypeScript/React/script source files, created `PREAMBLE.md` listing open-source components/versions/licenses, extracted `send_chat_message` and `pipeline.created` (`refused`) event emission in `src/sales/sales-service.ts`, added `ajv-formats` to `src/events/sinks.ts`, added Supabase sign-in support in `apps/workshop/src/workshop.tsx`, added `playwright.config.ts` and `tests/e2e/workshop.spec.ts`, and exported `handover/windmill/safi-sales-followups.ts`.


