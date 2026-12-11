# Workshop UI Polish Design

## Goal

Improve clarity and responsiveness while preserving Safi Sales' warm, editorial visual identity and existing pipeline workflow.

## Design

- Keep the current palette, typography, sidebar, pipeline stages, lead cards, and assistant panel.
- Replace the local assistant warning with a calm capability note: local mode can create a pipeline and answer basic setup prompts; natural-language lead operations require LiteLLM; structured lead controls remain available.
- Improve chat message width, line height, empty/short conversation presentation, and composer affordance so assistant responses are easier to read.
- At tablet widths, let the sidebar become a compact top section and stack the pipeline and assistant columns. At phone widths, use a single-column layout, wrap action rows, and keep the composer usable without horizontal scrolling.
- Add visible keyboard focus and reduced-motion-safe transitions for interactive controls.

## Scope and constraints

- No change to API, data model, auth, or workflow behavior.
- Keep the existing UI framework and components.
- Do not add external fonts or image assets.
- Keep all changed files under `B:\\Safi_Sales`.

## Verification

- Build the Workshop and inspect at desktop, tablet, and phone widths.
- Run the existing acceptance suite if implementation changes reveal behavior risk; UI-only changes should at least pass TypeScript and production build.
