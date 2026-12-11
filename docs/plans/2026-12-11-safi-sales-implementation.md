# Safi Sales Implementation Plan

> **For Codex:** Implement this plan task by task, keeping all files under `B:\Safi_Sales`.

**Goal:** Deliver a runnable Safi Sales backend and Workshop aligned with SOW 00–05.

**Architecture:** Node 22 and TypeScript service with contract validation, service/repository layers, local development adapters, configurable remote adapters, and a React/Vite Workshop using assistant-ui-compatible tool operations.

**Tech Stack:** Node 22, TypeScript, Ajv, React, Vite, assistant-ui, Vitest, Playwright; supplied OpenAPI and JSON Schema files.

---

### Task 1: Initialize the project and preserve supplied specifications

**Files:**
- Create project metadata, `.gitignore`, preamble, README, and `AI_LOG.md`.
- Keep original contract artifacts in `specs/`.

Steps:
1. Create the local repository and isolated worktree under `.worktrees/`.
2. Add the SOW preamble, lockfile policy, scripts, and secret-safe environment example.
3. Validate the supplied JSON artifacts against their schemas and record any source inconsistencies.

### Task 2: Define Safi Sales API and shared backend foundations

**Files:**
- Create `contracts/safi-sales.openapi.yaml`.
- Create `src/config`, `src/security`, `src/events`, `src/adapters`, and backend app entry points.
- Create Vitest tests for request validation, identity ownership, secrets, events, and idempotency.

Steps:
1. Write operation and middleware tests from the SOW acceptance criteria.
2. Run them and confirm they fail for the missing operations.
3. Implement validation, typed errors, caller identity, secret scanning, GUIDs, and structured events.
4. Implement local and configurable remote adapters.

### Task 3: Implement pipeline and lead lifecycle

**Files:**
- Create `src/pipelines`, `src/leads`, repository adapters, and lifecycle tests.

Steps:
1. Add failing tests for pipeline creation, idempotency, access isolation, stage readiness, forward-only movement, closure, and separate pipelines.
2. Implement pipeline and lead operations with Template-driven rules and atomic state changes.
3. Verify refusal responses leave stored state unchanged and events carry GUIDs only.

### Task 4: Implement follow-ups, bookings, and Gateway lifecycle

**Files:**
- Create Gateway, Calnode, Windmill, and ClickHouse adapter modules and worker entry point.
- Add tests for follow-up quiet-time behavior and adapter request/response contracts.

Steps:
1. Add failing tests for reminder once-only behavior, quiet closure, activity reset, and Template-specific follow-ups.
2. Implement booking, event persistence, queue-only messaging, and the scheduled follow-up operation.
3. Implement standard Template/Instance Gateway calls with caller tokens, version-7 GUID idempotency keys, canonical JSON hashing, and no secret fields.

### Task 5: Build the Workshop frontend

**Files:**
- Create `apps/workshop` with React/Vite and assistant-ui conversation, operation tools, and pipeline/lead views.
- Add frontend component and browser tests.

Steps:
1. Add failing tests for pipeline creation by conversation, lead work across stages, refusal explanations, and queued messages.
2. Implement the conversation-to-API tool bridge and structured views.
3. Verify the Workshop does not expose lead data to logs or Gateway payloads.

### Task 6: Complete A01–A23 coverage and handover

**Files:**
- Add acceptance test mapping, second made-up Template, Windmill export, runbook, and handover docs.

Steps:
1. Map every test ID A01–A23 to an automated local or integration test.
2. Run unit, API, build, and browser suites; run live tests only when service credentials and endpoints are configured.
3. Record exact results and remaining live-service prerequisites in `docs/handover.md`.

