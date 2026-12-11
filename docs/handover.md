# Safi Sales handover

Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

## Build record

- Source branch: `feature/safi-sales-implementation`.
- Current source revision: record with `git rev-parse HEAD` at handover freeze.
- Dependency lockfile: `package-lock.json` (npm lockfile v3).
- Developer environment: Node.js 22.12, npm, local Windows workspace under `B:\Safi_Sales`.
- Demo address: `http://127.0.0.1:5173` with `npm run dev`; production build serves at `http://127.0.0.1:3000` with `npm run build` then `npm start`.
- Local demo identity: `local:019b0ef0-0000-7000-8000-000000000099`.
- Windmill source: `windmill/safi-sales-followups.ts`; exported copy at `handover/windmill/safi-sales-followups.ts` (regenerable with `npm run windmill:export`).
- Open-source preamble: `PREAMBLE.md`.

## Acceptance status

SOW-required local acceptance suite: **30 tests passed** (`npm test`, 2026-12-11 execution). TypeScript compilation and production Workshop build succeeded; `npm start` launched the compiled server, `/api/health` returned 200, and `/` served the Workshop with 200. `npm run validate:specs` validated supplied business, Template, event, ClickHouse, and OpenAPI contracts. `npm run scan:secrets` found no known key-shaped values in project text files.

| SOW case | Local coverage | Live-service status |
|---|---|---|
| A01 | Valid and invalid Template registration | Pending Gateway credentials |
| A02 | Conversation creates a pipeline and returns its name/GUID | Local fallback passed; full LiteLLM conversation pending |
| A03 | Idempotency prevents duplicate pipeline | Local passed; repeat against live Gateway pending |
| A04 | New Template version has parent; prior pipeline unchanged | Local passed; live Gateway pending |
| A05 | Owner isolation | Local passed; verify with two Supabase users |
| A06 | Key-shaped lead field refused | Local passed |
| A07 | Three additional invalid-state/field cases | Local passed |
| A10–A12 | Nine-stage progression, readiness refusal, no stage skip | Local passed |
| A13–A16 | Once-only reminder, quiet close, Template-specific follow-up, activity reset | Local passed with test clock |
| A17 | Booking adapter called | Local calendar passed; real Calnode verification pending |
| A18 | Lost reason persists; closed lead cannot move | Local passed |
| A19 | Harbour Kettles Template works without service changes | Local passed |
| A20 | Contradictory Template is refused | Local passed |
| A21 | Events contain identifiers and safe event data | Local event sink passed; verify live Gateway, ClickHouse, and logs |
| A22 | Pipeline lead isolation | Local passed |
| A23 | Repository secret scan | Local passed; run again against final frozen tree and deployment logs |

No live test was run. The available workspace had no Gateway, Supabase, Windmill, Calnode, ClickHouse, or LiteLLM endpoint or credentials. The SOW's live acceptance, proof recording, customer-cloud validation, tester account, and final delivery freeze remain outstanding until those are supplied and exercised. Local credentials above are demo-only and must not be used as a customer sign-in.

## Connected deployment checklist

1. Obtain service URLs, service-specific auth, and the expected wire contracts from the service owners; copy `.env.example` to a private deployment secret store.
2. Apply `supabase/schema.sql`; enable Supabase authentication and verify owner isolation with two test users. Keep `SUPABASE_SERVICE_ROLE_KEY` server-only.
3. Confirm Gateway Template/Instance endpoints and event schema, then run A01/A03/A04/A21 against an isolated Gateway account.
4. Configure Calnode booking endpoint and test A17 with a disposable slot.
5. Configure ClickHouse and verify the event table receives only safe GUID-based data.
6. Import `windmill/safi-sales-followups.ts`, configure its service URL and `WINDMILL_RUN_TOKEN`, schedule it, and test A13–A16 in test-clock mode.
7. Configure LiteLLM, Supabase auth, and `PUBLIC_SERVICE_URL`; verify the complete conversation flow and two-user access.
8. Run all 23 SOW checks live, save their raw outputs and a proof recording, provide a separately issued tester account, record the frozen Git SHA, and list any remaining defects.

## Known constraints

- The Workshop supports local conversation fallback and structured lead controls. Full natural-language tool use requires a compatible LiteLLM endpoint.
- Local mode uses file storage, local Gateway/calendar adapters, and a demo bearer token. It is not a production deployment profile.
- Remote Gateway and Calnode adapters are configurable, but their request/response formats still need confirmation against the actual service instances.
- Supabase storage and ClickHouse event sink are implemented; no live schemas, credentials, or connectivity were available for integration verification.
- The production client bundle is approximately 1.09 MB minified; Vite reports a chunk-size advisory.
- No Playwright browser run or customer-cloud proof recording has been produced.
