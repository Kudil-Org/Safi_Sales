# Safi Sales

Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

Safi Sales is a local-first sales Workshop and API. It provides a Lotus AI Works pipeline, an independently defined Harbour Kettles example, Template-driven lead stages, a queue for follow-up messages, and adapters for Gateway, Supabase, Calnode, ClickHouse, Windmill, and LiteLLM.

## Run locally

Requirements: Node.js 22.12 or later and npm.

```powershell
Copy-Item .env.example .env
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`. The Workshop uses the local demo identity `local:019b0ef0-0000-7000-8000-000000000099` automatically. The local JSON data file is `data/safi-sales.json`. The local calendar produces demo bookings, follow-ups are queued for review, and no messages are sent.

To run the production build locally:

```powershell
npm run build
npm start
```

Then open `http://127.0.0.1:3000`. Copy `.env.example` first; never commit `.env` or put credentials in source files.

## Integrations

Blank optional integration settings select local adapters. For a connected environment, configure `.env` from the service owners' issued credentials. Supabase mode requires `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and a server-only `SUPABASE_SERVICE_ROLE_KEY`, with `supabase/schema.sql` applied. Gateway, Calnode, ClickHouse, Windmill, and LiteLLM configuration is described by the matching `*_URL`, `*_TOKEN`, and `*_KEY` settings in `.env.example`. Verify each provider's concrete request contract before enabling its adapter against a live account.

`AUTH_MODE=supabase` validates a bearer JWT against Supabase Auth. Keep the service-role key server-side. Set a non-local `PUBLIC_SERVICE_URL` when Gateway should call the deployed service. `WINDMILL_RUN_TOKEN` protects the follow-up job endpoint.

## Checks

```powershell
npm test
npm run validate:specs
npm run scan:secrets
npm run build
```

The live-service acceptance tests require the organization's Gateway and service credentials and are not represented by local adapter tests. See [docs/handover.md](docs/handover.md) for the acceptance status and setup checklist.

## Project files

- `specs/`: original supplied schemas and business artifacts plus the Harbour Kettles sample.
- `contracts/safi-sales.openapi.yaml`: Gateway and Safi Sales HTTP contract.
- `apps/workshop/`: React Workshop.
- `src/`: API, domain service, storage, auth, and service adapters.
- `supabase/schema.sql`: Supabase tables and row-level security setup.
- `windmill/safi-sales-followups.ts`: scheduled follow-up job; export with `npm run windmill:export` (exported copy in `handover/windmill/safi-sales-followups.ts`).
- `PREAMBLE.md`: open-source components list with versions and licenses.
