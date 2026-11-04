# Field operations and research additions

Status: Approved by the user on 2026-11-03.

## Intent and agreed direction

Extend the existing Next.js / Neon application with the first five recommendations from the repository review:

1. Device inventory and configurable reporting intervals.
2. An alerts page.
3. A gateway overview.
4. Research comparisons, summaries, completeness information, and CSV export.
5. Ingestion health monitoring.

The user chose to extend the current app and requested simple alerts displayed on a page. This design therefore uses current, derived alerts that refresh while the page is open. It does not require an external notification service, scheduled worker, or delivery queue. Historical incident management and acknowledgment are deferred; they are not needed to see current issues.

Field engineers need to identify overdue or faulty nodes and inspect the evidence. Researchers need to compare environmental measurements and take trustworthy data into their analysis tools. The existing FCRI design system remains the visual foundation.

## Approaches considered

- **Extend the current app — selected by the user.** Reuse Better Auth, Neon, Drizzle, existing sensor decoding, and the established interface. Derived status and alerts are evaluated on reads. This keeps operation and deployment simple; the alerts page reports conditions when requested, rather than executing checks in the background.
- **Separate background worker.** Suitable for scheduled notifications and heavier processing, but adds another service and deployment. The user chose the current app and page-only alerts, so this is unnecessary for this version.

## Constraints and scope

- PostgreSQL remains the source of truth. Keep all existing raw TTN requests and gateway metadata.
- No production migration or deployment is part of implementation approval; deliver reviewed migration files and setup instructions.
- Reuse the current auth policy: authenticated users read telemetry; administrators change inventory metadata. New operational APIs require sessions and do not broaden device API keys.
- Keep existing API response shapes compatible for existing devices. Use additive application filters and fields where needed. A never-seen registered device must not fabricate a telemetry reading.
- All new device relationships use `(applicationId, deviceId)`, including unknown/missing application IDs. Do not merge two applications' nodes because their device names match.
- Use bounded queries and explicit overflow responses. Never show a partial data set as a complete research result.
- No new infrastructure or charting dependency is required.

## Data and flow

```mermaid
flowchart TD
  TTN[TTN webhook] --> Uplinks[(Existing uplinks and receptions)]
  TTN --> Counters[(Hourly ingestion outcomes)]
  Admin[Administrator] --> Inventory[(Device inventory)]
  Uplinks --> Fleet[Fleet status and current alerts]
  Inventory --> Fleet
  Uplinks --> Gateways[Gateway traffic overview]
  Uplinks --> Research[Comparison and CSV]
  Inventory --> Research
  Counters --> Health[Ingestion health]
  Uplinks --> Health
  Fleet --> UI[Authenticated dashboard]
  Gateways --> UI
  Research --> UI
  Health --> UI
```

### Device inventory

Add a `device_inventory` table with an opaque ID, application ID, device ID, display name, site, responsible person, notes, expected interval in seconds, allowed missed intervals, maintenance flag, and created/updated timestamps. Application ID is normalized to a non-null empty string only in the inventory key when TTN does not supply one; display it as unspecified. Preserve nulls and raw values in the existing telemetry tables. Add a unique constraint on the inventory identity.

Inventory is optional metadata, not a second copy of telemetry. Build the fleet from the union of registered devices and observed device identities. A node can be registered before deployment, and an observed node can be configured without a backfill. Metadata changes do not add writes to the ingestion path.

Builder defaults:

- Registered device default: expected interval 60 seconds, allowed missed intervals 5. This preserves the existing five-minute threshold until an administrator chooses a different cadence.
- Expected interval: 10 seconds through 7 days; missed intervals: 1–20. Validate the resulting window and display it in the form.
- Unconfigured discovered devices retain the existing five-minute inferred activity window. Research completeness is unavailable until an expected interval has been explicitly registered.
- Bound display name/site/owner to 128 characters, notes to 2,000 characters, device/application IDs to the existing 255-character limit. Use plain text.

Status uses the application receipt timestamp, rather than the sensor clock or TTN event timestamp:

- `reporting`: last receipt is younger than `expectedIntervalSeconds × allowedMissedIntervals`.
- `overdue`: a seen device has reached or exceeded that window.
- `never_seen`: registered, with no telemetry. A never-seen device raises an overdue alert only after registration plus its reporting window.
- `maintenance`: administrator has paused expected reporting; suppress device alerts.

Return one `asOf` value and the effective window alongside the status so the list, detail, and alert counts agree. Extend the existing device detail status component to accept the effective window. Preserve the public readings API's `online` / `offline` / `unknown` vocabulary, but document its effective configured window in `onlineWindowSeconds`.

The Devices page becomes the fleet register, with search, status/site filters, reporting window, and an administrator-only register/edit form using the established drawer pattern. A never-seen row shows its configuration and empty telemetry state. All data-backed links carry application scope.

### Device identity and compatibility

Add optional application scope to device-specific telemetry reads, history, uplink filters, exports, and their UI links. Explicit scope selects exactly one application, including the unspecified application. Requests without scope retain the existing behavior when the device ID identifies a single application. If the same ID belongs to multiple applications, return a clear `409` requiring application selection instead of combining readings. Update contracts and the API reference where this affects existing clients.

New fleet operations use the opaque inventory ID for metadata mutations and explicit identity for observed-but-unregistered nodes. Never trust a client-supplied inventory ID as a substitute for administrator authorization.

### Current alerts

Add `/alerts`, answering "Which field devices need attention now?" Derive the alerts from the same fleet snapshot used for status:

- Reporting overdue, including never-seen registered nodes whose initial window has expired.
- Explicitly invalid sensor readings in the latest decoded payload. Reuse the existing validity-aware sensor formatter and fallback decoder. Missing payloads or absent validity flags do not invent sensor failures.

One sensor alert per device lists the affected sensors and links to the source uplink. Offline and sensor alerts remain distinct. Healthy updates automatically remove the relevant current alert. Maintenance suppresses both. A browser refresh, or a 30-second poll while visible, reevaluates the list; label when it was checked. Counts cover the full filtered result, with pagination for the rows.

The page has current issue counts, severity/type and site filters, a compact evidence table, a clear healthy empty state, and independent loading/error states. No acknowledgment buttons or incident workflow are needed for this version.

### Gateway overview

Add `/gateways` with a paginated register derived from reception rows joined to uplinks. Show gateway ID, last observed reception, distinct devices heard, distinct uplinks, reception count, and average RSSI/SNR over a clearly named trailing 24-hour window. Use application and device together when counting devices. Keep unknown gateway IDs identifiable rather than treating them as a named gateway.

Selecting a gateway shows hourly reception activity and the devices it heard during the window. Compute hourly averages and counts from the same bounded time window as the summary. Use the reception timestamp with application receipt time as fallback. An idle gateway is described by time since observed traffic, not asserted to be powered off.

### Research comparisons and CSV

Add `/research`, answering "How do measurements differ across these field sites over the same period?"

- Select up to four scoped device identities, a recognized measurement, and one shared time range. Default to the last 24 hours and allow a maximum 31-day range.
- Only compare the same measurement and engineering unit. Reuse existing measurement definitions; do not equate different temperature sensors automatically.
- Show time-aligned hourly means with gaps for missing/invalid data. Include count and min/mean/max for each device, plus daily summaries grouped by UTC day and explicitly labelled as UTC.
- Exclude explicitly invalid values from numerical statistics. Treat zero as a measurement. Do not interpolate silence. Preserve the difference between an absent, invalid, and validity-unspecified measurement.
- Completeness is an estimate using the currently registered expected interval. Count occupied reporting slots, rather than allowing bursts to inflate coverage. Show valid-measurement coverage separately from received-uplink counts. For unconfigured devices, show that coverage cannot be estimated. Do not infer historical maintenance or historical reporting settings that were never recorded.
- Limit the combined source set to 10,000 uplinks. Fetch one extra row to detect overflow and return `422` requesting a shorter range; no partial charts, summaries, or CSV labelled complete.
- CSV contains application ID, device ID, site, TTN/effective receive timestamp, application receipt timestamp, measurement key, label, unit, value, and validity. Include invalid/missing measurements with an empty usable value and an explanatory status. Use UTC ISO timestamps, proper CSV quoting, and spreadsheet-formula neutralization for text cells. The CSV and statistics use the same selection/filter/decoding rules.
- The comparison refreshes on explicit submission, avoiding continuous expensive research queries. Download uses the submitted selection.

### Ingestion health

Add `ttn_ingestion_hourly`, with UTC-hour buckets and counters for successful new deliveries, successful duplicate deliveries, authenticated invalid payloads, and persistence failures. Record aggregate duration/count information if useful. These are request outcomes, not an exact count of unique stored rows. Keep payloads, secrets, and credentials out of metrics and error text.

Update the webhook to record the outcome on a best-effort basis. A metrics write must not turn an already stored valid delivery into a failed response. Invalid-secret requests retain their existing fast rejection and are logged safely, without an additional database write. When PostgreSQL is unavailable, failure metrics may also be unavailable; emit structured application logs and explain this limit on the health page.

Add `/health` with the last stored uplink time, 24-hour delivery/outcome totals, hourly trends, the counter-observation start time, and stale/error states. Separate telemetry storage facts from request counters so partial reception-write failures do not create misleading reconciliations. Counters start at installation; never present earlier hours as measured zero. Use a lightweight database readiness read when the health view is requested. This is an authenticated diagnostic view; it does not replace an external availability monitor.

## API and authorization outline

Builder may choose route names within these resources, using the project's existing conventions:

| Resource | Methods | Access and behavior |
| --- | --- | --- |
| `/api/fleet` | GET, POST | Session reads a paginated observed/registered union; same-origin administrator registers metadata. |
| `/api/fleet/{id}` | PATCH | Same-origin administrator edits a registered device. No telemetry deletion. |
| `/api/alerts` | GET | Session; paginated current issues, counts, and shared `asOf`. |
| `/api/gateways` and `/api/gateways/{id}` | GET | Session; bounded traffic summaries and hourly activity. |
| `/api/research` | GET | Session; validated scoped selection and bounded summaries/comparison. |
| `/api/research/export` | GET | Session; same selection and limits, CSV attachment. |
| `/api/ingestion-health` | GET | Session; counts, trends, storage freshness, and observation bounds. |

Use strict Zod validation, bounded identifiers/date ranges/page sizes, parameterized SQL, `Cache-Control: no-store`, and actionable `application/problem+json` errors. All new collection APIs paginate or have explicit bounded selection semantics. Document the new endpoints and any added application-scope parameter with examples and OpenAPI contracts. Reuse the existing same-origin administrator mutation protections.

## Interface direction

Apply `.interface-design/system.md`: navy institutional shell, semantic teal/amber/red status, IBM Plex data typography, compact tables, connected metric strips, quiet borders, and existing light/dark tokens. Reuse native controls and existing drawer behavior. Provide visible labels, keyboard operation, focus restoration, mobile navigation, loading, error, empty, and stale states. More navigation items must remain usable at mobile widths.

Each view has a clear focal task: configure field nodes, inspect current issues, investigate gateway traffic, compare measurements, or check ingestion. Add links between evidence rather than duplicating inspectors.

## Decisions and trade-offs

1. **Derived alerts, accepted direction.** Simple read-time evaluation matches the user's page-only request and needs no scheduler. It provides current conditions; incident history and unattended notifications can be added later if requested.
2. **Separate optional inventory, proposed implementation.** Supports pre-registration and metadata without copying telemetry or adding failure paths to ingestion. Fleet queries combine registry and observed identities.
3. **Scoped identity, proposed implementation.** Prevents metadata, alerts, and comparisons from mixing applications. Ambiguous legacy requests need explicit scope; unique device IDs remain compatible.
4. **Bounded application-side sensor analysis, proposed implementation.** Reuses the tested decoder/validity behavior and avoids premature normalized sensor storage. Very large windows are rejected explicitly and may later justify rollups.
5. **Best-effort health counters, proposed implementation.** Keeps instrumentation from breaking ingestion. Counters cannot prove availability during a database outage; the UI must say so.

## Validation and acceptance

- Tests for reporting-window boundaries, never-seen grace, maintenance, scoped identity collisions, and validity-aware alert derivation.
- Route authorization and same-origin mutation tests, including API keys being rejected by new session-only routes.
- Data-query tests for application isolation, fleet union, pagination/count agreement, and gateway distinct counts.
- Research tests for shared windows, units, invalid/missing/zero data, slot coverage, UTC daily boundaries, CSV escaping/formula handling, and explicit overflow rejection.
- Webhook tests for each outcome, duplicate retries, and metrics failures preserving the correct ingestion response.
- Existing tests remain passing; run typecheck, lint, and production build. Inspect the resulting views at desktop and mobile sizes in both themes with representative fixtures, clearly separate from production data.
- Deliver a generated Drizzle migration and documentation. Do not apply it to a live database without explicit deployment authorization.

## What remains with the builder

Choose component/file boundaries, sensible responsive column priorities, exact filter mechanics, and SQL implementation details consistent with the contracts above. Reuse existing components and formatting. Introduce a shared abstraction only where there is actual reuse. No external account, scheduler, notification destination, or new credential is needed for this scope.
