# Safi Sales Design

## Goal

Build a runnable Safi Sales service and Workshop in `B:\Safi_Sales` that follows SOW 00–05 and works with configurable integrations for the Gateway, Supabase, Windmill, Calnode, ClickHouse, and LiteLLM.

## Requirements source

The supplied SOW and files in `specs/` define the product contract. The SOW calls for a Node 22 TypeScript backend, an assistant-ui/React/Vite Workshop, the four standard Gateway operations plus ten Safi Sales operations, a Windmill follow-up job, Calnode booking, ClickHouse events, and tests A01–A23. The Lotus pipeline template, business description, JSON Schemas, OpenAPI contract, and event table definition are kept intact as source specifications.

## Architecture

The backend owns the service rules and exposes the Safi Sales OpenAPI operations. It uses a repository boundary for lead and message data, a Gateway client for immutable Template/Instance registration, and adapters for Calnode bookings, Windmill scheduled follow-ups, ClickHouse events, and LiteLLM tool calling. A local development profile makes the full workflow runnable without remote credentials; configured service endpoints select the real integrations.

The Workshop presents a conversation surface and a structured pipeline/lead view. The assistant can call only the documented operations. Lead details remain in the data store and are excluded from Gateway records, events, and logs. Follow-up messages are queued for Safi Chat rather than sent to people.

## Key behavior

- Template validation uses the supplied Draft 2020-12 schema; stages and follow-ups always come from a registered Template.
- Pipeline creation is idempotent and registers a non-secret configuration as a Gateway Instance.
- Leads enter only when stage requirements are known, move one stage at a time, and never move backward.
- Quiet-time calculations use whole days since field updates, moves, or bookings; each configured follow-up runs once per lead per stage.
- Booking calls use Calnode when configured. Events follow the supplied event schema and omit private lead details.
- The service includes two templates, secret detection, access boundaries, and automated coverage mapped to A01–A23.

## Acceptance and constraints

Local behavior and automated tests can be built in this workspace. Live acceptance through the user's Gateway and cloud services requires endpoints, credentials, and service instances that are not present in the current environment. No deployment or external service mutation is included in the local implementation.

