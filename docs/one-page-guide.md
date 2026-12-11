# Safi Sales Workshop: one-page guide

## Start

1. Use Node.js 22.12+.
2. In PowerShell, from the project folder run `Copy-Item .env.example .env`, `npm ci`, and `npm run dev`.
3. Open `http://127.0.0.1:5173`. It automatically uses the local demo identity `local:019b0ef0-0000-7000-8000-000000000099`.

## Work a pipeline

- Choose **Lotus AI Works** or **Harbour Kettles**, or ask the Workshop assistant to create one.
- The assistant returns the pipeline name and GUID. Select it in the pipeline panel to load its stages.
- Add made-up lead details using only the fields listed by the selected Template.
- Record each stage's required fields, then move the lead forward. The service advances one stage at a time and explains missing requirements.
- Use the booking control to request a consultation. Local mode returns a demo booking; a live Calnode booking requires its endpoint and issued credentials.
- Follow-up messages appear in the message queue. They are saved for review and are not sent.

## Local demo behavior

Local leads persist in `data/safi-sales.json`. The Gateway and calendar use local adapters. Sign-in is a development identity, not production authentication. Use only fabricated lead data in this mode.

## Operations and support

- API health: `GET http://127.0.0.1:3000/api/health`
- API contract: `GET http://127.0.0.1:3000/api/openapi.yaml`
- Check contracts: `npm run validate:specs`
- Check repository text for common key patterns: `npm run scan:secrets`
- Run local checks: `npm test` and `npm run build`
- Connected setup and known limits: `docs/handover.md`
