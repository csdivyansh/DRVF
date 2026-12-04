# Data Reconciliation & Validation Framework (DRVF)

An enterprise data-quality platform that **validates** records inside each data source and **reconciles** records between two sources, surfacing discrepancies through a modern analytics dashboard with a full exception-management workflow.

It ships with a realistic **real-estate demo workspace** (Yardi Voyager, SAP RE-FX, FacilityOS, IoT sensor CSV and an Excel lease-abstract workbook) so it is immediately runnable and populated.

![stack](https://img.shields.io/badge/React-19-61dafb) ![stack](https://img.shields.io/badge/TypeScript-5-3178c6) ![stack](https://img.shields.io/badge/Vite-6-646cff) ![stack](https://img.shields.io/badge/Tailwind-4-38bdf8) ![stack](https://img.shields.io/badge/Express-4-000) ![stack](https://img.shields.io/badge/PostgreSQL-16-336791)

---

## Quick start

Requirements: **Node.js 20+** (PostgreSQL is optional — only needed to persist the schema/seed).

```bash
npm install          # installs all workspaces (shared, server, client)
npm run dev          # API on http://localhost:4000, web on http://localhost:5173
```

Open http://localhost:5173 and sign in (credentials are pre-filled):

| Email                  | Password   | Role                  |
| ---------------------- | ---------- | --------------------- |
| `admin@drvf.io`        | `Demo@123` | Administrator         |
| `sophia.chen@drvf.io`  | `Demo@123` | Data Steward          |
| `marcus.reed@drvf.io`  | `Demo@123` | Analyst               |
| `elena.rossi@drvf.io`  | `Demo@123` | Viewer (read-only)    |

Production build:

```bash
npm run build        # bundles server → server/dist, client → client/dist
npm start            # runs the compiled API
npm run typecheck    # strict TS checks for server + client
```

### Optional: PostgreSQL

```bash
cp server/.env.example server/.env      # set DATABASE_URL
npm run db:migrate                       # applies server/db/migrations/*.sql
npm run db:seed                          # loads the full demo workspace into Postgres
```

> The API runs on an **in-memory repository** seeded at boot (zero setup, resets on restart). The PostgreSQL schema, migrations and seed loader are production-ready; switching the API to Postgres only requires re-implementing the repository access in `server/src/services` / `server/src/data/store.ts`.

### Deploy to Vercel

The repository is configured for a combined Vercel deployment: the client is built into the repository-root `dist` directory, and `api/[...path].ts` serves the Express API as a serverless function. Import the repository into Vercel with the project root as the Root Directory; the build and output settings are read from `vercel.json`.

Set `JWT_SECRET` to a unique secret of at least 8 characters and `MOCK_LATENCY_MS` to `0` in the Vercel project environment variables. Set `CORS_ORIGIN` to the frontend origin only if the API will be called from a different origin; same-origin requests need no CORS configuration.

The demo data is stored in process memory, so changes are not durable and may differ between serverless instances or disappear after a cold start. Use a persistent database before relying on this deployment for real data.

---

## Features

| Module | Highlights |
| --- | --- |
| **Dashboard** | KPI cards (records processed, validation errors, reconciliation issues, data-quality score with week-over-week deltas), error trend by severity, reconciliation success-rate chart, open-exception donut, issues by entity, source health, recent activity |
| **Data Sources** | Create / edit / delete SQL Server, PostgreSQL, MySQL, CSV and Excel sources; **Test connection** (saved or unsaved config); drag-and-drop CSV/XLSX upload parsed in the browser; data preview drawer; in-use protection |
| **Validation Rules** | Null, Duplicate (incl. composite keys), Data Type, Range, Regex and **Custom SQL** rules; enable/disable; run one / run all; per-rule execution history with chart and failing-record samples |
| **Reconciliation** | Source A ↔ Source B jobs; field **mapping configuration** with auto-map, key selection, numeric tolerance and case-insensitive compare; detects **missing, extra, value mismatches and duplicates**; difference-summary screen with charts, filters, and Excel export |
| **Exceptions** | Filterable/paginated issue list; Critical / High / Medium / Low severity; SLA due dates & overdue flags; assign, start, resolve, dismiss, reopen; comments; full **audit trail** |
| **Reports** | Validation & reconciliation reports filtered by date range with charts; **Export PDF** (jsPDF) and **Export Excel** (ExcelJS) |
| **Settings** | Organisation, quality policy, notifications (admin-only), light/dark/system theme, team list |
| **Platform** | JWT auth, role-based access (viewers are read-only server-side), zod validation, central error handling, loading skeletons, empty & error states, toasts, responsive layout, dark mode |

### Demo data-quality scenarios

| Scenario | Where it shows up |
| --- | --- |
| Missing property (`PRP-1007`, `PRP-1019` absent in SAP) | *Property Master: Yardi ↔ SAP* → Missing |
| Extra property (`PRP-1099` only in SAP) | same job → Extra |
| Mismatched area values | properties `total_area_sqft`, buildings `rentable_area_sqft`, spaces `area_sqft` |
| Duplicate tenant (`TNT-1043` duplicated, `TNT-1121` shares its tax ID) | *Duplicate tenant tax ID*, *Unique tenant identifier* rules; *Tenant Registry* job |
| Invalid lease dates (end before start, `2024-02-30`) | *Lease end date after start date* (Custom SQL), *Lease start is a valid date* |
| Nulls / malformed values / out-of-range | email, manager, `year_built = '19A8'`, occupancy 104.6 % / −3 %, negative rent, allocation 125 % |

---

## Design system — "Asterix" layer

The UI follows Meta Asterix design principles (clean enterprise SaaS, glassmorphism, rounded cards, soft shadows, consistent spacing, modern typography). Because there is no publicly installable Asterix package, the project implements an in-house **Asterix component layer** on top of Tailwind CSS v4:

* **Tokens** — semantic, theme-aware CSS variables in [`client/src/index.css`](client/src/index.css) (`--surface`, `--fg-muted`, `--primary-soft`, `--danger`, radii, shadows, motion) exposed as Tailwind utilities (`bg-surface`, `text-fg-muted`, …). Dark mode swaps tokens via the `.dark` class.
* **Components** — [`client/src/components/ui`](client/src/components/ui): `Button`, `Card`, `Badge`, `Field/Input/Select/Textarea/Switch/Checkbox`, `Modal/Drawer/ConfirmDialog`, `Table/Pagination`, `Tabs`, `KpiCard`, `PageHeader`, `Avatar`, `ProgressBar`, `ScoreRing`, `Skeleton/Spinner/EmptyState/ErrorState`.

To adopt an official Asterix package later, map its tokens to the variables above and swap implementations behind the same component API.

---

## Folder structure

```
DRVF/
├── package.json                 # npm workspaces + root scripts
├── shared/                      # @drvf/shared — entity definitions & API contracts
│   └── src/index.ts
├── server/                      # @drvf/server — Express API
│   ├── .env.example
│   ├── db/migrations/
│   │   ├── 001_core_schema.sql          # framework tables, enums, indexes, triggers
│   │   └── 002_real_estate_domain.sql   # normalized real-estate model
│   ├── scripts/
│   │   ├── build.mjs            # esbuild bundle
│   │   ├── migrate.ts           # SQL migration runner
│   │   └── seed.ts              # loads demo workspace into PostgreSQL
│   └── src/
│       ├── index.ts / app.ts    # bootstrap & express app
│       ├── config/env.ts        # zod-validated environment
│       ├── middleware/http.ts   # auth (JWT), RBAC, errors, latency
│       ├── routes/              # auth, dataSources, rules, reconciliation, exceptions, platform
│       ├── services/            # validationEngine, reconciliationEngine, issue, audit, dashboard, report
│       ├── data/                # realEstate.ts (dataset), seed.ts, store.ts (repository)
│       └── utils/helpers.ts
└── client/                      # @drvf/client — React + Vite SPA
    ├── .env.example
    └── src/
        ├── app/                 # providers (React Query, auth, toasts), router (lazy routes)
        ├── components/
        │   ├── ui/              # Asterix component layer
        │   ├── layout/          # AppLayout (sidebar, topbar, notifications, user menu)
        │   └── charts/          # themed Recharts tooltip/axes
        ├── features/            # feature-based modules
        │   ├── auth/  dashboard/  data-sources/  validation-rules/
        │   ├── reconciliation/  exceptions/  reports/  settings/
        ├── hooks/               # query keys & shared queries, theme
        └── lib/                 # api client, formatters, constants, export (PDF/XLSX/CSV)
```

---

## Database schema (PostgreSQL)

Defined in [`server/db/migrations`](server/db/migrations).

| Table | Purpose |
| --- | --- |
| `users` | Accounts, roles (`admin`, `data_steward`, `analyst`, `viewer`) |
| `data_sources` | Connection metadata (encrypted password column), file metadata, status, entities |
| `source_records` | Staged records per source/entity as `JSONB` (schema-on-read, GIN-indexed) |
| `validation_rules` | Rule definition: type, target entity/field, `config` JSONB, severity, enabled |
| `rule_executions` | Execution history with counts, duration and failing samples |
| `reconciliation_jobs` / `job_field_mappings` | Source A/B, entity, key fields, schedule; per-field mapping with tolerance & case options |
| `reconciliation_runs` / `discrepancies` | Run summaries (matched/missing/extra/mismatched/duplicates/match rate) and row-level differences |
| `exception_issues` | Issues with origin, severity, status, assignee, SLA due date, resolution |
| `audit_log` | Immutable trail of every action (issues, rules, sources, jobs, settings, auth) |
| `app_settings` | Single-row workspace settings (JSONB) |
| `realestate.*` | `properties`, `buildings`, `tenants`, `lease_agreements`, `spaces`, `space_allocations`, `occupancy_snapshots`, view `v_invalid_lease_dates` |

Enums: `data_source_type`, `rule_type`, `severity_level`, `issue_status`, `discrepancy_type`, … `updated_at` is maintained by triggers.

---

## Entity definitions

All entities and request/response contracts live in [`shared/src/index.ts`](shared/src/index.ts) and are imported by both server and client:
`User`, `DataSource`, `ConnectionTestResult`, `ValidationRule`, `RuleConfig`, `RuleExecution`, `ReconciliationJob`, `FieldMapping`, `ReconciliationRun`, `ReconciliationSummary`, `Discrepancy`, `ExceptionIssue`, `AuditEntry`, `DashboardData`, `ValidationReport`, `ReconciliationReport`, `AppSettings`, `Paginated<T>`, plus the `ENTITY_FIELDS` / `ENTITY_KEYS` catalogue.

---

## API routes

Base URL `/api`. All routes except `auth/login` and `health` require `Authorization: Bearer <token>`. Viewers receive `403` on any non-GET request.

| Method | Route | Description |
| --- | --- | --- |
| GET | `/health` | Liveness probe |
| POST | `/auth/login` | Email + password → `{ token, user }` |
| GET | `/auth/me` | Current user |
| GET | `/dashboard` | KPIs, trends, distributions, source health, activity |
| GET | `/users` | Team members |
| GET | `/audit?limit=` | Recent audit entries |
| GET / POST | `/data-sources` | List / create |
| GET / PUT / DELETE | `/data-sources/:id` | Read / update / delete (`409` if used by a job) |
| POST | `/data-sources/test` | Test an unsaved connection config |
| POST | `/data-sources/:id/test` | Test a saved source (updates status) |
| POST | `/data-sources/:id/upload` | Upload parsed CSV/Excel rows `{ entity, fileName, fileSize, rows }` |
| GET | `/data-sources/:id/fields?entity=` | Column list for an entity |
| GET | `/data-sources/:id/preview?entity=` | First 50 records |
| GET / POST | `/rules` | List / create validation rules |
| GET / PUT / DELETE | `/rules/:id` | Read / update / delete |
| PATCH | `/rules/:id/toggle` | Enable / disable |
| POST | `/rules/:id/run` | Execute one rule |
| POST | `/rules/run-all` | Execute all enabled rules |
| GET | `/rules/executions?ruleId=&limit=` | Execution history |
| GET / POST | `/reconciliation/jobs` | List / create jobs |
| GET / PUT / DELETE | `/reconciliation/jobs/:id` | Read / update / delete |
| POST | `/reconciliation/jobs/:id/run` | Run reconciliation |
| GET | `/reconciliation/jobs/:id/runs` | Run history (summaries) |
| GET | `/reconciliation/jobs/:id/latest-run` | Latest run with discrepancies |
| GET | `/reconciliation/runs/:runId` | Single run |
| GET | `/exceptions?status=&severity=&origin=&assigneeId=&search=&sort=&page=&pageSize=` | Paginated issues + counts |
| GET | `/exceptions/:id` | Issue + audit trail |
| PATCH | `/exceptions/:id/assign` | `{ assigneeId \| null }` |
| PATCH | `/exceptions/:id/status` | `{ status, note }` (note required to resolve/dismiss) |
| PATCH | `/exceptions/:id/severity` | `{ severity }` |
| POST | `/exceptions/:id/comments` | `{ comment }` |
| GET | `/reports/validation?from=&to=` | Validation report |
| GET | `/reports/reconciliation?from=&to=` | Reconciliation report |
| GET / PUT | `/settings` | Workspace settings (PUT: admin only) |

Errors use a consistent shape: `{ "error": string, "details"?: object }` (zod field errors on `400`).

---

## Engines

**Validation engine** (`server/src/services/validationEngine.ts`) evaluates each rule against the source records and returns counts plus up to 50 failing samples. Custom SQL rules are executed by an in-memory evaluator that supports the `WHERE` subset (`=, <>, !=, <, <=, >, >=, IS [NOT] NULL, AND, OR`); against a live database the statement would be pushed down verbatim.

**Reconciliation engine** (`server/src/services/reconciliationEngine.ts`) indexes both sides by the mapped key fields, flags duplicate keys per side, then classifies every key as matched, missing (A only), extra (B only) or mismatched (field differences beyond tolerance / case rules). It produces a summary, per-field mismatch breakdown and row-level discrepancies. Exceptions are raised automatically when *Auto-create exceptions* is enabled.

---

## Environment configuration

`server/.env` (see `server/.env.example`):

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `4000` | API port |
| `CORS_ORIGIN` | `http://localhost:5173` | Comma-separated allowed origins |
| `JWT_SECRET` | dev secret | **Change in production** |
| `JWT_EXPIRES_IN` | `8h` | Token lifetime |
| `DATABASE_URL` | — | PostgreSQL URL for `db:migrate` / `db:seed` |
| `MOCK_LATENCY_MS` | `250` | Artificial latency to showcase loading states (`0` to disable) |

`client/.env` (see `client/.env.example`): `VITE_API_URL` (empty = use the Vite dev proxy), `VITE_PROXY_TARGET`.

---

## Security notes for production

* Replace the demo SHA-256 password hashing with bcrypt/argon2 and rotate `JWT_SECRET`.
* Store source credentials encrypted (`pgp_sym_encrypt`) or in a secrets manager; the API never returns passwords.
* Run real connectivity probes and query push-down with least-privilege, read-only database users.
