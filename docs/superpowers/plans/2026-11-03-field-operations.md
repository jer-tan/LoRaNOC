# Field Operations Implementation Plan

> **For agentic workers:** Implement the approved design task by task, with focused tests and a final independent review. Independent gateway, research, and health modules may be delegated using dispatching-parallel-agents after shared interfaces exist.

**Goal:** Add device inventory, current alerts, gateway traffic, environmental comparisons/CSV, and ingestion diagnostics.

**Architecture:** Extend the current Next.js/Neon application. Optional inventory metadata joins observed application/device identities; read-time fleet snapshots drive status and alerts. Gateway and research modules use existing telemetry, and best-effort hourly counters describe webhook outcomes.

**Tech Stack:** Existing TypeScript, React, Next.js, Drizzle, Neon, Zod, Vitest, and CSS tokens.

**Spec:** `docs/superpowers/specs/2026-11-03-field-operations-design.md`

## Global Constraints

- No production migration or deployment. Generate migration artifacts only.
- New APIs require a browser session; inventory mutations additionally require same-origin administrator access.
- Identity is `(applicationId, deviceId)`; explicit empty application scope means unspecified application.
- Default activity window remains 300 seconds; registered interval 10–604800 seconds, allowed missed intervals 1–20.
- Research: up to four devices, one recognized metric, 31 days, at most 10,000 combined source uplinks; reject overflow with 422.
- Explicit invalidity excludes numerical values; zeros remain values; missing data remains missing.
- Existing FCRI tokens, keyboard operation, and mobile navigation apply to new screens.

## Review Focus

- Device names repeated across applications must not merge status, history, comparisons, or links. Task 1/2 tests.
- Never-seen and maintenance nodes must not create premature or noisy alerts. Task 1 tests.
- Reporting bursts must not inflate valid-slot coverage; invalid-only and unknown-validity values must remain distinct. Task 3 tests.
- Metrics persistence failures must preserve already successful ingestion and must not leak secrets. Task 5 tests.
- Late research responses must not replace a newer selection or change the CSV selection. Task 6 interaction tests.

### Task 1: Shared model, fleet, and inventory

Files: `src/lib/operations-types.ts`, `src/lib/fleet.ts`, `src/lib/operations-http.ts`, `src/lib/data/fleet.ts`, `src/db/schema.ts`, `src/app/api/fleet/**`, `src/app/api/alerts/route.ts`, and focused tests.

Interfaces: export `DeviceIdentity`, `InventoryConfiguration`, `FleetDevice`, `FleetResponse`, `AlertResponse`; `deviceKey(identity)`, `deriveFleetDevice(input, asOf)`, `deriveAlerts(devices)`; server `loadFleetSnapshot(asOf?)`, `listFleet(query)`, `listAlerts(query)`, `saveInventory(input, id?)`.

- [x] Write tests for exact reporting boundary, initial grace, maintenance, invalid sensors, scoped identity, validation, and auth; run and observe failures.
- [x] Add inventory and ingestion-counter tables, pure derivation, parameterized fleet queries, and protected APIs.
- [x] Run focused tests and typecheck. Generate the Drizzle migration after both tables are defined.

### Task 2: Scope existing telemetry and device status

Files: shared `src/lib/device-identity.ts`, existing telemetry/history/readings data modules and APIs, API reference, live feed, device pages, and related tests/contracts.

Interfaces: `applicationFilter(applicationId)`, `resolveDeviceIdentity(deviceId, applicationId?)`; `DeviceIdentityError` maps ambiguous requests to 409. Add optional `applicationId` to existing query inputs; keep default response shapes and status vocabulary.

- [x] Test explicit scope, unknown application, ambiguous unscoped IDs, and configured activity windows; observe failures.
- [x] Thread scope through reads, filters, exports, history, and links; apply the registered window on device detail and readings.
- [x] Run existing and new route/data tests; verify unique legacy device IDs remain compatible.

### Task 3: Research comparison and CSV

Files: `src/lib/research.ts`, `src/lib/data/research.ts`, `src/app/api/research/**`, `src/components/operations/ResearchExplorer.tsx`, `src/app/(monitor)/research/**`, tests.

Interfaces: reuse `DeviceIdentity` and `loadFleetSnapshot`; export request/response types, pure analysis/CSV helpers, and `getResearch(input)`. The UI uses the same submitted selection for charts and export.

- [x] Test validity/missing/zero data, UTC buckets, slot coverage, source overflow, CSV quoting/formula handling, selection validation, and authorization; observe failures.
- [x] Implement bounded source selection, statistics, hourly comparison, daily summary, CSV route, and accessible UI.
- [x] Run focused tests and typecheck.

### Task 4: Gateway traffic

Files: `src/lib/data/gateways.ts`, `src/app/api/gateways/**`, `src/components/operations/GatewayExplorer.tsx`, `src/app/(monitor)/gateways/**`, tests.

Interfaces: export gateway request/response types, `listGateways(query)`, `getGateway(gatewayId, asOf?)`. Counts distinguish reception rows, distinct uplinks, and distinct application/device pairs.

- [x] Test unknown gateways, time-window bounds, distinct counts, pagination, and session gates; observe failures.
- [x] Implement parameterized 24-hour summaries, hourly detail, and paginated UI.
- [x] Run focused tests and typecheck.

### Task 5: Ingestion diagnostics

Files: `src/lib/data/ingestion-health.ts`, `src/app/api/ttn/webhook/route.ts`, `src/app/api/ingestion-health/route.ts`, `src/components/operations/IngestionHealth.tsx`, `src/app/(monitor)/health/**`, tests.

Interfaces: schema table `ttnIngestionHourly`; export `recordIngestionOutcome(outcome, now?)`, `getIngestionHealth(asOf?)` and public response types. Recording is best effort and catches errors internally.

- [x] Test each webhook outcome, failed instrumentation, rejected secrets avoiding DB writes, auth, and unobserved hours; observe failures.
- [x] Implement atomic hourly increments, storage/readiness summaries, route, and diagnostic UI.
- [x] Run webhook and health tests and typecheck.

### Task 6: Fleet and alert screens, integration, documentation

Files: `src/components/operations/**`, Devices page, `src/app/(monitor)/alerts/**`, navigation, `globals.css`, OpenAPI contracts, README, UI tests.

Interfaces: use Task 1 fleet/alerts APIs and Task 2 scoped links. Shared UI utilities provide visible-page 30-second refresh with abort/expired-session handling, status labels, compact summary strips, and native drawer focus management.

- [x] Test registration/edit, never-seen display, alerts evidence, filter refresh, and submitted research selection behavior before implementing the interactions.
- [x] Build screens within the existing FCRI design system; expose all new pages through desktop and mobile navigation.
- [x] Document APIs, migrations, read-time alert behavior, metrics limits, and research semantics.
- [x] Run full tests, lint, typecheck, production build, and migration artifact validation. Request an independent code/spec review and resolve material findings.
- [ ] Complete desktop/mobile browser inspection: blocked by sandbox restrictions on local server binding (EPERM) and Chrome launch (exit 134). Isolated fixtures were prepared; no visual-verification claim is made.

## Execution record

- User approved implementation through approval of the linked design. Continue without another plan approval gate.
- Workspace has existing dependencies and a clean tracked baseline. Only the approved spec/plan are untracked initially.
- The sandbox grants read-only access to `.git`; if branch creation is denied, work in the authorized checkout and leave changes uncommitted for review.


## Verification and review record

- Implementation completed in the working tree. No live database migration or deployment was performed.
- Final test suite: 49 files, 279 tests passed. Lint and production build passed. The explicit final `pnpm typecheck` passed after restoring build-generated typing changes.
- Drizzle migration artifacts passed `drizzle-kit check`; the field operations OpenAPI contract passed YAML, local-reference, response-interface, and metric validation.
- Independent review identified retained client state across application changes, timer overflow for long reporting windows, unbounded fleet/selector reads, and ambiguous dashboard links. These were corrected and verified with focused regression tests and direct inspection.
- Client subtrees reset by scoped identity; the status deadline timer rearms within a 60-second bound. Fleet and research choices have an explicit 1,000-identity overflow error; research metadata queries select only the requested devices (at most four).
- Ruling: alerts are derived current conditions, following the user's page-only request. No scheduled job or external notification delivery is needed.
- Ruling: ingestion summaries use the current UTC hour plus the preceding 23 buckets, labelled as 24 hourly buckets, with actual observation bounds.
- Browser visual inspection and live database smoke testing remain unverified. The sandbox blocks local server binding and Chrome launch; production database access was outside the approved implementation scope.
- The sandbox rejected branch creation. Changes remain uncommitted in the authorized checkout; build-generated `next-env.d.ts` changes were restored to the original tracked contents.
