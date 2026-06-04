---
name: Orval schemas conflict
description: Removing schemas option from zod orval config to avoid duplicate export name errors during typecheck.
---

## Rule
Never set `schemas: { path: "generated/types", type: "typescript" }` in the `zod` orval output config for this project.

**Why:** When both `client: "zod"` (Zod schemas) and `schemas` (TypeScript interfaces) are enabled, orval generates two sets of exports with identical names (e.g. `RegisterBody`, `SpeechToTextResponse`) — one Zod schema in `generated/api.ts` and one TypeScript interface in `generated/types/`. The auto-generated `index.ts` barrel re-exports both, causing TS2308 duplicate export errors that break `typecheck:libs`.

**How to apply:** In `lib/api-spec/orval.config.ts`, the `zod` output block must NOT include a `schemas` property. Zod schema types can be inferred with `z.infer<typeof SchemaName>` directly from the Zod schemas in `generated/api.ts`.
