# IntelliCare

A healthcare platform backend for patients, doctors, and ambulances with AI-powered symptom triage, multilingual support, emergency assistance, and more.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string
- Optional env: `OPENAI_API_KEY` — enables AI symptom triage, translation, speech-to-text, report analysis
- Optional env: `JWT_SECRET` — JWT signing secret (falls back to SESSION_SECRET, then a default)

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Auth: JWT (jsonwebtoken + bcryptjs)
- Validation: Zod (`zod/v4`), `drizzle-zod`
- AI: OpenAI (gpt-4o-mini for triage/translation, whisper-1 for speech-to-text)
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — single source of truth for all API contracts
- `lib/db/src/schema/` — Drizzle ORM table definitions (one file per entity)
- `artifacts/api-server/src/routes/` — Express route handlers (one file per domain)
- `artifacts/api-server/src/middlewares/auth.ts` — JWT auth middleware + `requireRole()`
- `artifacts/api-server/src/lib/geo.ts` — Haversine distance + arrival time estimation
- `artifacts/api-server/src/lib/openaiClient.ts` — OpenAI client with graceful fallback

## Architecture decisions

- JWT auth with roles: `patient`, `doctor`, `ambulance`, `admin`. Role checked per route via `requireRole()` middleware.
- AI features degrade gracefully when `OPENAI_API_KEY` is missing — all endpoints still respond with helpful fallback messages.
- Nearest ambulance/hospital uses Haversine formula on GPS coordinates stored as `real` columns.
- Emergency auto-dispatches nearest available ambulance and marks it `dispatched`; resolving the emergency frees it back to `available`.
- Prescriptions store medications as a structured JSON array with `name`, `dosage`, `frequency`, `duration`, `instructions`.

## API Surface (base path: `/api`)

| Domain | Key endpoints |
|--------|--------------|
| Auth | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` |
| Patients | `GET/PUT /patients/me`, `GET /patients/:id`, `GET /patients` |
| Doctors | `GET /doctors` (search), `GET/PUT /doctors/me`, `GET /doctors/:id`, `GET /doctors/specializations` |
| Ambulances | `GET/PUT /ambulances/me`, `GET /ambulances/nearest?lat&lng`, `PUT /ambulances/:id/location`, `PUT /ambulances/:id/status` |
| Hospitals | `GET /hospitals` (search), `GET /hospitals/nearest?lat&lng`, `POST /hospitals` (admin), `GET /hospitals/:id` |
| Appointments | `GET/POST /appointments`, `GET/PUT/DELETE /appointments/:id` |
| Symptoms (AI) | `POST /symptoms/analyze`, `GET /symptoms/history`, `GET /symptoms/:id` |
| Prescriptions | `GET/POST /prescriptions`, `GET /prescriptions/:id` |
| Reports | `GET/POST /reports`, `GET/DELETE /reports/:id`, `POST /reports/:id/analyze` |
| Emergency | `POST /emergency`, `GET /emergency/history`, `GET/PUT /emergency/:id/status` |
| Blood Network | `GET/POST /blood/requests`, `GET/PUT /blood/requests/:id`, `GET/POST /blood/donors`, `PUT /blood/donors/me` |
| Follow-up | `GET/POST /followup`, `GET/PUT /followup/:id` |
| AI | `POST /ai/translate`, `POST /ai/speech-to-text` |

## Product

IntelliCare is a healthcare platform for patients, doctors, and ambulance drivers:
- **Patients** describe symptoms (text or audio), get immediate first-aid steps and matched doctor recommendations
- **Doctors** manage appointments, create digital prescriptions, track follow-up care
- **Ambulances** receive emergency dispatch, broadcast live GPS location to patients
- **Hospitals** are indexed by location so nearest ones appear in emergencies
- **Blood network** connects donors with urgent requests
- All features support multilingual translation via the AI translation endpoint

## Gotchas

- Run `pnpm --filter @workspace/api-spec run codegen` after any OpenAPI spec change, then `pnpm run typecheck:libs`.
- `orval.config.ts` — `schemas` option is intentionally removed from the `zod` config to prevent duplicate export names between Zod schemas and TypeScript types.
- After any DB schema change run `pnpm --filter @workspace/db run push` (dev) or generate a migration for production.
- All routes use Express 5 async handlers (`async (req, res): Promise<void>`), no try/catch needed for DB errors.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
