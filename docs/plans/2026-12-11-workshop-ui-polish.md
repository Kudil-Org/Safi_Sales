# Workshop UI Polish Implementation Plan

> **For Codex:** Implement this plan task-by-task with review checkpoints.

**Goal:** Make the Safi Sales Workshop clearer and responsive while preserving its current design.

**Architecture:** Keep the existing React components and stylesheet. Clarify assistant capability state in the chat header/banner, improve readable type sizing, and append focused tablet/phone layout overrides.

**Tech Stack:** React, TypeScript, Vite, existing CSS, npm.

---

### Task 1: Clarify assistant mode

**Files:**
- Modify: `apps/workshop/src/workshop.tsx`

**Steps:**
1. Use the existing `VITE_LITELLM_CONFIGURED` flag to distinguish the local helper from the connected AI assistant.
2. Show a concise local-mode note explaining pipeline setup, structured lead controls, and the LiteLLM requirement for natural-language lead operations.
3. Keep the connected-mode header copy and existing actions intact.

### Task 2: Improve readability and responsive layout

**Files:**
- Modify: `apps/workshop/src/styles.css`

**Steps:**
1. Increase stage descriptions and chat response text to comfortable reading sizes.
2. Stack pipeline and assistant columns at tablet widths.
3. At phone widths, remove the 920px minimum page width, turn the sidebar into a compact in-flow workspace selector, and use a single content column.
4. Allow forms and lead actions to wrap; add visible focus styles and honor reduced-motion preferences.

### Task 3: Verify

**Steps:**
1. Run `npm run build` from `B:\Safi_Sales` to type-check UI code and generate production assets.
2. Inspect the resulting CSS breakpoint rules and confirm the production build completes.
