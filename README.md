# LoRaNOC — FCRI Urban Sensing Observatory

An authenticated LoRaWAN monitoring, field-operations, and research observatory for uplinks delivered by The Things Network (TTN), built for the Future Cities Research Institute (FCRI) Urban Heat Island Observatory.

The application receives TTN Custom Webhook deliveries, validates a machine-only shared secret, persists full raw requests alongside normalized uplinks and gateway receptions in Neon PostgreSQL, and surfaces live telemetry, device fleet management, alerts, gateway analytics, multi-site scientific comparisons, ingestion diagnostics, and programmatic data access through Better Auth sessions, scoped device API keys, and optional public latest-reading JSON links.

## What’s Available in This App

### Pages and screens

| Route | View | What it provides | Access |
|---|---|---|---|
| `/` | **Live uplinks** | Real-time uplink feed (1s polling), network summary strip, device/application/search filters, JSON export dialog, and slide-over payload inspector | Signed-in user |
| `/devices` | **Devices** | Unified fleet register combining discovered nodes and pre-registered inventory, reporting status summary, filters, and admin device registration/editing | Signed-in user (admin to edit) |
| `/devices/[deviceId]` | **Device detail** | Live online/offline/maintenance status, latest signal cards, public JSON share link controls, unified cross-session sensor history charts, AS923 DR/channel analytics, current decoded readings, device-locked live feed, and per-gateway receptions | Signed-in user |
| `/alerts` | **Alerts** | Current derived overdue reporting and invalid-sensor conditions with direct links to device detail and inline uplink inspection | Signed-in user |
| `/gateways` | **Gateways** | Trailing 24-hour gateway traffic overview, reception/uplink/device counts, average RSSI/SNR, and detail modal with hourly UTC activity and paginated devices heard | Signed-in user |
| `/research` | **Research** | Multi-site comparison of up to 4 scoped devices on one shared measurement and UTC period with shared-scale hourly charts, validity/coverage stats, daily UTC summaries, and CSV export | Signed-in user |
| `/health` | **Ingestion health** | Independent database readiness check, latest stored uplink timestamp, and 24-hour UTC webhook outcome breakdown (accepted, duplicate, invalid, failed) | Signed-in user |
| `/api-docs` | **API docs** | Self-service `loranoc_` device API key management, interactive session-backed request builder for device readings, copyable `curl` examples, and downloadable OpenAPI 3.1 contracts | Signed-in user |
| `/accounts` | **Accounts** | Searchable, paginated user directory to create accounts, assign `user`/`admin` roles, and delete accounts with safety guards | Administrator only |
| `/login` | **Sign in** | Email/password sign-in and optional initial account creation when `AUTH_ALLOW_SIGNUP=true` | Public (redirects to `/` if signed in) |

### Feature breakdown

#### Live uplink console & payload inspector (`/`)
- **Network summary strip**: Live-updating counters for total uplinks, distinct `(applicationId, deviceId)` devices, relative time since last uplink (ticking every second), and most recent gateway ID.
- **Incremental live feed**: Polls `GET /api/uplinks?afterId=<cursor>` every second, drains bursts in ascending ID order without cursor gaps, highlights newly arrived packets with a `NEW` badge for 4 seconds, and supports **Pause Live / Resume Live** without interrupting ingestion.
- **Filtering & pagination**: Combine an exact application-scoped device picker with case-insensitive device-ID substring search. Filter state syncs to `?device=`, `?applicationId=`, and `?q=` for bookmarkable views. Load older records via `beforeId` keyset pagination (browser retains up to 1,000 rows; database stores all history).
- **Uplink table**: Displays receive timestamp in the viewer's local timezone, device ID and application scope, strongest gateway, frame counter (`FCnt`), color-coded RSSI, SNR, derived AS923 data rate and channel (`DR` / `Ch`, SF, bandwidth, frequency), `FPort`, and a formatted summary of decoded sensor readings.
- **Payload Inspector drawer**: Click or press Enter/Space on any row to fetch `GET /api/uplinks/[id]` and inspect device identifiers (`deviceId`, `applicationId`, `devEui`), LoRaWAN parameters (`FPort`, `FCnt`, `DR`, `Channel`, `Frequency`, `SF`, `Bandwidth`, `Consumed Airtime`), strongest radio metrics, formatted decoded payload JSON, decoder warnings, all per-gateway receptions (`Gateway`, `RSSI`, `SNR`, `Channel RSSI`), and collapsible/copyable raw TTN webhook JSON.
- **Bounded JSON export dialog (`Export JSON`)**: Download normalized uplinks as a chronological JSON array inheriting the active feed filters, choosing either a rolling duration preset (`1h`, `6h`, `24h`, `7d`, `30d`, `90d`; API supports `1–2,160` hours, failing with `422` if > 10,000 rows match) or an exact sample of the latest `1–10,000` records.

#### Device fleet & inventory (`/devices`)
- Combines observed LoRaWAN nodes with optional administrator-managed inventory metadata (`device_inventory`), evaluating up to 1,000 combined `(applicationId, deviceId)` identities. Larger fleets fail explicitly (`422`) rather than returning partial status or alert counts.
- Summary strip tracks **Reporting**, **Overdue**, **Never reported**, and **Maintenance** counts (reflecting active search and site filters).
- Filter by search text (matching device ID, application ID, display name, or owner), configured site, and status; paginated (25 per page) and auto-refreshed every 30 seconds while the tab is visible (failed refreshes preserve the last snapshot with a stale indicator).
- Administrators can **Register device** before field deployment or **Configure / Edit device** on any row to set display name, site, responsible person, field notes, expected reporting interval (`10–604,800` seconds, default `60`), allowed missed intervals (`1–20`, default `5`), and maintenance mode.
- The effective reporting window is `expectedIntervalSeconds × allowedMissedIntervals` (unconfigured nodes default to `300` seconds). Never-seen registered nodes remain `never_seen` and wait one full reporting window after registration before raising an alert. Maintenance pauses expected reporting and suppresses alerts.

#### Device detail, sensor history, AS923 radio analytics & public links (`/devices/[deviceId]`)
- **Scoped identity & live status**: Accepts optional `?applicationId=` (an empty value selects the unspecified application; omitting scope on a device ID present in multiple applications prompts for disambiguation / returns `409`). Displays live `Online` / `Offline` / `Maintenance` status that updates in real time as new uplinks arrive or the reporting window elapses, alongside latest `Last seen`, total uplink count, `RSSI`, `SNR`, and strongest `Gateway`.
- **Share latest reading**: Authenticated users can generate, copy, open, replace, or revoke a public JSON URL (`/api/shared/devices/[token]`) for the device and application. Each user can hold one active link per `(applicationId, deviceId)`; the full URL is displayed once on creation, only a SHA-256 hash is stored, and replaced/revoked URLs return `404`.
- **Unified Sensor History**: Plots numeric decoded sensor measurements across all LoRaWAN sessions on a continuous receive-time axis (unaffected by session resets or frame-counter resets).
  - Supports quick time-window presets (`24h`, `7d`, `30d`, `All`), custom local `From`/`To` dates, measurement-unit filtering (`Temperature`, `Humidity`, `Pressure`, `Solar radiation`, `Wind · m/s`, `Wind · km/h`, `Acceleration`, `Gyroscope`, or custom fields), and 30-second auto-refresh toggle plus manual refresh.
  - Up to 2,000 uplinks and 64 distinct numeric fields per page, with `Earlier uplinks` / `Newer uplinks` cursor pagination and no downsampling.
  - Breaks traces into blank gaps for invalid/missing readings or silence exceeding the adaptive inactivity threshold (`max(5 minutes, 3 × median uplink interval)`), keeps `0` as a valid value, renders isolated single readings as discrete dots, and supports hover/touch plus keyboard-accessible range sliders showing exact timestamp, `FCnt`, and value alongside per-view min/max/valid counts.
- **AS923 Radio Distribution**: Interactive SVG bar chart of stored uplink counts across AS923 LoRa data rates (`DR0`–`DR6`). Selecting any DR column drills down into side-by-side channel occupancy for the `AS_920_923` Malaysia/Singapore 8-channel plan (`Ch0`–`Ch7`), highlighting any unmapped/unknown frequencies and reporting unclassified uplink counts.
- **Current Readings**: Structured metric cards from the latest decoded payload with engineering units and explicit invalid-sensor styling.
- **Device-locked Live Uplink Feed & Gateway Receptions**: Full live uplink table (with JSON export and Payload Inspector) locked to the node, plus the latest observation per distinct gateway ID (up to 20 gateways).

#### Current field alerts (`/alerts`)
- Derives live current issues from the fleet snapshot: **Reporting overdue**, **First uplink overdue** (for never-seen registered devices past their post-registration reporting window), and **Invalid sensor readings** (explicit `false` validity flags in the latest uplink).
- Excludes devices in maintenance mode, refreshes every 30 seconds while visible (plus manual **Check now**), marks retained snapshots as stale on refresh failure, and automatically clears issues once healthy observations arrive.
- Filter by search (device ID, application ID, display name, owner), issue type (`overdue` / `sensor`), and site. Each alert links to the scoped device page and provides a **View uplink** button that opens the Payload Inspector directly on the offending packet.
- This is a current-conditions page; it does not run unattended background checks, send external notifications, or store incident history.

#### Gateway traffic (`/gateways`)
- Summarizes observed reception activity over a trailing 24-hour window (`[windowStart, asOf)`), reporting gateway ID groups, total receptions, distinct uplinks, distinct `(applicationId, deviceId)` identities, last observed reception, and average RSSI/SNR.
- Previously observed gateways remain listed during quiet periods. Receptions without a gateway ID are grouped under an explicit **Unknown gateway ID** category. Traffic silence reflects observed receptions only and does not establish gateway power or connectivity state.
- Supports gateway ID search, 30-second auto-refresh, pagination, and a **Gateway details** modal drawer showing 24-hour metrics, an **Hourly reception activity (UTC)** bar chart with expandable hourly table, and a paginated **Devices heard** table linking to each scoped device page.

#### Research comparisons & CSV export (`/research`)
- Compares 1 to 4 scoped devices on one shared recognized numeric measurement, engineering unit, and UTC date/time range (end timestamp exclusive; capped at 31 days and 10,000 combined source uplinks, returning `422` when exceeded). Device choices support up to 1,000 combined registered/observed identities.
- **Hourly means (UTC)**: Per-device SVG charts sharing identical time and Y-axis scales, with keyboard-accessible hourly sliders and blank gaps (no interpolation) where no usable reading exists.
- **Device statistics & completeness**: Reports uplinks received, usable count, min/mean/max, explicit validity breakdown (`valid`, `invalid`, `missing`, `validity_unspecified`), and estimated reporting-slot coverage using the device's currently registered `expectedIntervalSeconds` starting no earlier than registration (bursts occupy one slot; historical maintenance and interval changes are not inferred).
- **Daily summaries (UTC)**: Paginated UTC daily aggregation table (`Uplinks`, `Usable`, `Min`, `Mean`, `Max`).
- **CSV export (`Download CSV`)**: Downloads the exact submitted selection (`GET /api/research/export`), preserving `application_id`, `device_id`, `site`, `received_at_utc`, `application_received_at_utc`, `measurement_key`, `measurement_label`, `unit`, `value`, and `validity`, while neutralizing spreadsheet formula prefixes (`=`, `+`, `@`, `-`, control/tab/newline characters).

#### Ingestion health (`/health`)
- Separates database readiness and telemetry storage freshness (`lastStoredUplinkAt`) from best-effort hourly webhook delivery counters (`New deliveries`, `Duplicate deliveries`, `Invalid payloads`, `Storage failures`).
- Covers 24 UTC hourly buckets (current partial UTC hour plus the preceding 23 hours) in a stacked SVG chart and expandable coverage table, explicitly distinguishing unobserved pre-instrumentation hours (`—`) from measured zeros and showing when observation started.
- Counter write failures never fail an accepted webhook response, and a database outage may also prevent recording its failure counter. This diagnostic page does not replace an external availability monitor.

#### API documentation & personal API keys (`/api-docs`)
- **Your API keys**: Create, copy (full key shown once), list, and revoke user-owned `loranoc_`-prefixed Better Auth API keys. Keys expire after 90 days and authorize only device discovery (`GET /api/devices`) and readings (`GET /api/devices/[deviceId]/readings`).
- **Interactive request builder**: Pick an application-scoped device, adjust `limit`, `at`, `since`, `until`, and `beforeId`, execute requests using the signed-in browser session, inspect formatted JSON and HTTP status codes, and copy ready-to-run `curl` commands (including a non-echoed terminal key prompt).
- **Contract downloads**: Download OpenAPI 3.1 YAML contracts for Device Readings (`/api/openapi/device-readings`) and Field Operations (`/api/openapi/field-operations`).

#### Platform users & roles (`/accounts`, admin only)
- Administrator-only directory backed by Better Auth's admin plugin with two platform roles:
  - `admin`: Full telemetry access, fleet inventory management, and `/accounts` user administration.
  - `user`: Full access to live uplinks, devices, alerts, gateways, research, ingestion health, API docs/keys, and public share links; no inventory mutations or account management.
- Supports searching by email or name, paginated listing (25/page), creating accounts with temporary passwords (12–128 characters), switching roles, and permanently deleting users (cascading Better Auth sessions, credential accounts, and device share links without deleting telemetry).
- Prevents self-demotion, self-deletion, and demoting or deleting the final administrator both in `/api/admin/users` and in Better Auth database hooks.

#### Interface & theming
- Responsive institutional layout styled with Tailwind CSS v4 and self-hosted Fontsource typography (`IBM Plex Sans`, `Montserrat`, `IBM Plex Mono`).
- Automatic light and dark theme switching via CSS `prefers-color-scheme`.
- Search engine indexing disabled (`robots: noindex, nofollow`).

---

## Architecture

```text
LoRaWAN sensor → LoRa RF → gateway → TTN
                                     │
                                     │ X-TTN-Webhook-Secret
                                     ▼
                         POST /api/ttn/webhook
                                     │
                                     ▼
                          Neon PostgreSQL (truth)
                                     │
            ┌────────────────────────┼────────────────────────┐
            ▼                        ▼                        ▼
   Better Auth session     Bearer loranoc_ API key     Public share token
   (Web UI + Ops APIs)    (Devices + Readings API)   (Latest reading JSON)
```

Authentication boundaries are intentionally separated:

- **Humans (Web UI & operational APIs)**: Better Auth email/password database-backed sessions at `/api/auth/*`.
- **Device API clients**: User-owned Better Auth API keys (`Authorization: Bearer loranoc_...`) scoped solely to `GET /api/devices` and `GET /api/devices/[deviceId]/readings`. Keys never act as browser or admin sessions (`enableSessionForAPIKeys: false`).
- **Public latest-reading consumers**: Unguessable per-user, per-device share tokens at `GET /api/shared/devices/[token]`.
- **TTN webhook ingestion**: Machine-only `X-TTN-Webhook-Secret` header at `POST /api/ttn/webhook`. A browser session never authorizes the webhook, and the webhook secret never authorizes telemetry reads.

There is no in-memory event bus or long-lived process state. Closing the browser cannot lose messages because Neon PostgreSQL is the source of truth.

### Application-scoped device identity

Every device is identified by the pair `(applicationId, deviceId)`. Device-specific telemetry endpoints accept an optional `applicationId` query parameter (an explicit empty value `applicationId=` selects records whose application is unspecified). Omitting `applicationId` works when a `deviceId` exists in only one application; if the same `deviceId` appears in multiple applications, the server returns `409` and requires explicit selection. The live feed, device page, history, exports, research tool, share links, and API docs request builder all preserve scope.

---

## Supported Payloads, Fallback Decoder & AS923 Radio Plan

### FPort 10 weather-station fallback decoder

When TTN omits `decoded_payload`, the application decodes Base64 `frm_payload` on **FPort 10** using the weather-station binary format (preserving any TTN-supplied `decoded_payload` and untouched `raw_payload`). The same fallback runs on read for previously stored raw-only rows across feeds, device pages, history, readings, research, and exports without needing a database backfill:

| Version | Byte length | Sensors & flags |
|---|---|---|
| **v3** (legacy) | 44 bytes | `SHT45` (temp, RH), `GY-906` (ambient/object temp), `BME280` (temp, RH, pressure), `MPU-6050` (3-axis accel, 3-axis gyro, temp), `DS3231` RTC (MYT `+08:00` datetime, oscillator-stop validity flag, temp), RS485 solar irradiance (`W/m²`), GPIO7 wind speed (`m/s`, `km/h`) |
| **v4** | 34 bytes | Same sensor suite as v3 without `DS3231` RTC |
| **v5** | 36 bytes | Same sensor suite as v4 plus `CJMCU-9808` (`mcp9808` temperature) |

- Per-sensor validity bits populate `decoded_payload.valid.*`. Unavailable sensors emit decoder warnings shown in the Payload Inspector and surface as invalid readings in Current Readings and Alerts.
- **Legacy flat payload fields** are also recognized with units: `temperature` (°C), `humidity` (%), `wind_speed` (m/s), `solar_radiation` (W/m²), `surface_temperature` (°C), `globe_temperature` (°C), and `pressure` (hPa).
- Arbitrary nested or flat custom decoded fields are automatically flattened and displayed (up to 64 readings, nesting depth 8). Unsupported or malformed payloads remain stored and inspectable as raw data without fabricated readings.

### AS923 data rates & `AS_920_923` channel mapping

The app derives data rates and channel numbers from TTN's `settings.data_rate.lora` and `settings.frequency` metadata for the Malaysia/Singapore `AS_920_923` frequency plan:

- **Data rates**: `DR0` (SF12/125 kHz), `DR1` (SF11/125 kHz), `DR2` (SF10/125 kHz), `DR3` (SF9/125 kHz), `DR4` (SF8/125 kHz), `DR5` (SF7/125 kHz), `DR6` (SF7/250 kHz).
- **Uplink channels**: `Ch0` (923.2 MHz), `Ch1` (923.4 MHz), `Ch2` (922.2 MHz), `Ch3` (922.4 MHz), `Ch4` (922.6 MHz), `Ch5` (922.8 MHz), `Ch6` (923.0 MHz), `Ch7` (922.0 MHz).

---

## API Reference & Access Policy

### Checked-in OpenAPI 3.1 contracts

- [`docs/device-readings.openapi.yml`](docs/device-readings.openapi.yml) — Device discovery, readings snapshot/history, and public share link schemas (also downloadable via `GET /api/openapi/device-readings`).
- [`docs/field-operations.openapi.yml`](docs/field-operations.openapi.yml) — Fleet inventory, alerts, gateways, research comparison/CSV, and ingestion health contracts (also downloadable via `GET /api/openapi/field-operations`).
- [`docs/uplink-export.openapi.yml`](docs/uplink-export.openapi.yml) — Bounded JSON uplink export contract.

### Route access matrix

| Route | Access | Notes |
|---|---|---|
| `POST /api/ttn/webhook` | TTN webhook secret (`X-TTN-Webhook-Secret`) | 1 MiB body limit; constant-time secret verification |
| `GET`, `POST /api/auth/*` | Better Auth handler | Email/password auth, sessions, admin plugin, API key CRUD |
| `GET /api/uplinks` | Better Auth session | Incremental `afterId` / backward `beforeId` pagination; excludes `rawPayload` |
| `GET /api/uplinks/[id]` | Better Auth session | Full uplink detail including `rawPayload` and `gatewayReceptions` |
| `GET /api/uplink-exports` | Better Auth session | Bounded JSON array download (`mode=duration` or `mode=count`) |
| `GET /api/stats` | Better Auth session | Total uplinks, distinct device count, latest uplink time, recent gateway |
| `GET /api/devices` | Better Auth session **or** device API key | Discovers up to 1,000 `(applicationId, deviceId)` summaries (`search` filter) |
| `GET /api/devices/[deviceId]` | Better Auth session | Signal summary, activity policy, recent receptions, AS923 DR/channel distribution |
| `GET /api/devices/[deviceId]/history` | Better Auth session | Unified cross-session sensor history (`applicationId`, `since`, `until`, `beforeId`) |
| `GET /api/devices/[deviceId]/readings` | Better Auth session **or** device API key | Snapshot status, latest reading, and paginated history (`application/problem+json` errors) |
| `GET /api/devices/[deviceId]/share-link` | Better Auth session | Checks whether current user has an active share link (requires `applicationId` query param) |
| `POST`, `DELETE /api/devices/[deviceId]/share-link` | Same-origin Better Auth session | Creates/replaces (`201`) or revokes current user's public JSON link |
| `GET /api/shared/devices/[token]` | Public (no auth) | Latest reading & inferred status JSON; CORS `*`, `no-store`, `noindex`, `no-referrer` |
| `GET /api/fleet` | Better Auth session | Bounded fleet register (<= 1,000 identities) with status counts & pagination |
| `POST /api/fleet`, `PATCH /api/fleet/[id]` | Same-origin administrator | Register or update device inventory (`16 KiB` body cap) |
| `GET /api/alerts` | Better Auth session | Current derived overdue & invalid-sensor issues (`search`, `site`, `type`, pagination) |
| `GET /api/gateways` | Better Auth session | Trailing 24h gateway summaries (`search`, `asOf`, `page`, `pageSize`) |
| `GET /api/gateways/[gatewayId]` | Better Auth session | Gateway hourly UTC activity & paginated devices heard; key is `unknown` or `id:<gatewayId>` |
| `GET /api/research`, `GET /api/research/export` | Better Auth session | Bounded 1–4 device comparison JSON and formula-safe CSV (`<= 31d`, `<= 10,000` uplinks) |
| `GET /api/ingestion-health` | Better Auth session | DB readiness, latest stored uplink, and 24-hour UTC webhook counters |
| `GET /api/openapi/device-readings` | Better Auth session | Downloads `device-readings.openapi.yml` |
| `GET /api/openapi/field-operations` | Better Auth session | Downloads `field-operations.openapi.yml` |
| `GET /api/admin/users` | Administrator session | Searchable, paginated user list (safe fields only) |
| `POST`, `PATCH`, `DELETE /api/admin/users` | Same-origin administrator | Create user, change role, or delete user with last-admin/self guards |
| `/`, `/devices`, `/devices/*`, `/alerts`, `/gateways`, `/research`, `/health`, `/api-docs` | Server-validated Better Auth session | Redirects unauthenticated visitors to `/login` |
| `/accounts` | Server-validated administrator | Redirects non-admins to `/` |
| `/login` | Public | Redirects authenticated users to `/` |

When an `Authorization` header is sent to `/api/devices` or `/api/devices/[deviceId]/readings`, it must carry a valid `Bearer` API key even if a session cookie is also present. API keys stop working immediately if revoked, expired, or if their owner is deleted or actively banned.

### Device readings API (`GET /api/devices/{deviceId}/readings`)

Create a `loranoc_` API key in **API docs** (`/api-docs`) and supply it as a Bearer token:

```bash
export LORANOC_URL="http://localhost:3000"
printf 'API key: '
read -rs LORANOC_API_KEY
printf '\n'

# Discover application-scoped device IDs
curl --fail-with-body --silent --show-error \
  --header "Authorization: Bearer $LORANOC_API_KEY" \
  "$LORANOC_URL/api/devices"

# Latest status and reading (+ 1 history item)
curl --fail-with-body --silent --show-error \
  --header "Authorization: Bearer $LORANOC_API_KEY" \
  "$LORANOC_URL/api/devices/uhi-node-01/readings?applicationId=uhi-monitor&limit=1"

# Historical snapshot and bounded date-range page
curl --fail-with-body --silent --show-error \
  --header "Authorization: Bearer $LORANOC_API_KEY" --get \
  --data-urlencode 'applicationId=uhi-monitor' \
  --data-urlencode 'at=2026-09-12T12:00:00Z' \
  --data-urlencode 'since=2026-09-01T00:00:00Z' \
  --data-urlencode 'until=2026-09-12T12:00:00Z' \
  --data-urlencode 'limit=50' \
  "$LORANOC_URL/api/devices/uhi-node-01/readings"

unset LORANOC_API_KEY
```

Query parameters:
- `applicationId` — Optional exact application scope (`applicationId=` selects the unspecified application). Required when a `deviceId` exists in multiple applications (`409` otherwise).
- `at` — Optional ISO 8601 timestamp with timezone, no later than now (defaults to request time). Constrains `status`, `latest`, and `history` to uplinks received by the application on or before `at`.
- `since`, `until` — Optional inclusive ISO 8601 timestamps with timezone (`since <= until`), filtering `history` only by TTN receive time (`receivedAt`, falling back to `serverReceivedAt`).
- `limit` — History page size, `1–100` (default `50`).
- `beforeId` — Positive 64-bit decimal string cursor from `history.nextBeforeId`.

Snapshot semantics:
- `status.state` is `online` if the application received an uplink less than `status.onlineWindowSeconds` before `asOf`, `offline` otherwise, or `unknown` if no uplink existed by `asOf`.
- `history.items` spans all LoRaWAN sessions in descending uplink ID order. When `history.hasMore` is `true`, pass `beforeId=history.nextBeforeId`, retain date/application filters, and set `at` to the first response's `asOf`.
- Errors (`400`, `401`, `404`, `409`, `500`) use `application/problem+json`. Apply per-key or per-IP rate limits at the deployment edge.

### Public JSON link for latest reading (`GET /api/shared/devices/{token}`)

Open any device with at least one uplink from **Devices**, click **Share latest reading → Generate JSON link**, and fetch the URL without authentication:

```bash
curl --fail-with-body "$LORANOC_SHARE_URL"
```

Returns `{ applicationId, deviceId, asOf, status, latest }`. Responses include `Access-Control-Allow-Origin: *`, `Cache-Control: private, no-store, max-age=0`, `X-Robots-Tag: noindex`, and `Referrer-Policy: no-referrer`. Links stop working if replaced, revoked, or if the creating user is deleted or actively banned.

### Uplinks & uplink export parameters

- `GET /api/uplinks`: `deviceId`, `applicationId`, `search`, `limit` (`1–100`, default `50`), `afterId`, `beforeId` (`afterId` and `beforeId` cannot be combined).
- `GET /api/uplink-exports`: `deviceId`, `applicationId`, `search`, plus exactly one mode:
  - `mode=duration&durationHours=<1–2160>` (returns `422` if > 10,000 rows match)
  - `mode=count&count=<1–10000>` (latest matching rows)
  - Returns chronological JSON with `Content-Disposition: attachment` and `X-Export-Record-Count`. Apply per-session or per-IP edge rate limits (`429` + `Retry-After`) in public deployments.

---

## Ingestion & Deduplication

### Configure The Things Network

In the TTN Console:

```text
Applications → <application> → Integrations → Webhooks → Add Webhook → Custom Webhook
```

- **Format**: `JSON`
- **Base URL**: `https://YOUR-DOMAIN`
- **Uplink Message Path**: `/api/ttn/webhook`
- **Header**: `X-TTN-Webhook-Secret: <exact TTN_WEBHOOK_SECRET value>`
- **Enabled messages**: **Uplink Messages**

Leave **Filter event data** empty for complete envelopes, or include at least:

```text
up.end_device_ids
up.correlation_ids
up.received_at
up.uplink_message
```

Missing `end_device_ids` or `uplink_message` returns `400 Invalid TTN uplink` with field-path `issues` in both the response and server logs (without logging payload values).

### Deduplication & gateway idempotency

Every uplink receives a deterministic SHA-256 `deduplication_id`:
1. When `correlation_ids` are supplied, hashes `["v1", applicationId, deviceId, ...sortedUniqueCorrelationIds]`.
2. Otherwise hashes `["v1", applicationId, deviceId, f_cnt, received_at, frm_payload]`.

A unique database index enforces concurrency safety, and duplicate deliveries return `200` to stop TTN retries. Gateway reception rows are independently idempotent on `(uplink_id, reception_index)` so retries after partial failures repair missing gateway rows without duplicating existing ones.

---

## Tech Stack & Project Structure

- **Framework**: Next.js 16 (App Router), React 19, TypeScript (strict)
- **Styling**: Tailwind CSS v4, custom FCRI light/dark CSS tokens, Fontsource (`IBM Plex Sans`, `Montserrat`, `IBM Plex Mono`), Lucide icons
- **Database**: Neon PostgreSQL (`@neondatabase/serverless`), Drizzle ORM & Drizzle Kit
- **Authentication**: Better Auth (`@better-auth/drizzle-adapter`, `admin` plugin, `@better-auth/api-key`)
- **Validation & Testing**: Zod v4, Vitest, Testing Library, jsdom, ESLint
- **Tooling**: pnpm 11, Vercel

```text
├── docs/                       # OpenAPI 3.1 contracts (device-readings, field-operations, uplink-export)
├── drizzle/                    # Checked-in SQL migrations (0000–0006) and Drizzle metadata
├── scripts/
│   ├── migrate.ts              # Applies Drizzle migrations against DATABASE_URL
│   └── send-test-uplink.ts     # Posts a realistic multi-gateway test uplink to /api/ttn/webhook
├── src/
│   ├── app/
│   │   ├── (monitor)/          # Authenticated pages (/, /devices, /alerts, /gateways, /research, /health, /api-docs, /accounts)
│   │   ├── api/                # REST, webhook, Better Auth, OpenAPI, and public share-link route handlers
│   │   └── login/              # Sign-in and gated initial signup page
│   ├── components/             # UI modules grouped by admin, api, auth, dashboard, devices, layout, operations
│   ├── db/                     # Drizzle schema (schema.ts, auth-schema.ts) and Neon HTTP client
│   └── lib/                    # Auth, data loaders, FPort 10 decoder, AS923 radio mapping, fleet/research/history engines, validation
└── tests/                      # Vitest unit, API route, data layer, and UI component test suite
```

---

## Prerequisites & Local Setup

- **Node.js** 20.19 or newer
- **pnpm** 11
- A **Neon PostgreSQL** project

1. **Install dependencies**

   ```bash
   pnpm install
   ```

2. **Configure environment variables**

   ```bash
   cp .env.example .env.local
   ```

   Populate `.env.local`:

   ```env
   DATABASE_URL=postgresql://user:password@host.neon.tech/neondb?sslmode=require
   BETTER_AUTH_SECRET=a-long-random-secret-at-least-32-characters
   BETTER_AUTH_URL=http://localhost:3000
   TTN_WEBHOOK_SECRET=a-separate-long-random-secret
   AUTH_ALLOW_SIGNUP=false
   ```

   Generate a Better Auth secret with `pnpm auth:secret`. (`BETTER_AUTH_SECRET` must be >= 32 characters; `TTN_WEBHOOK_SECRET` must be >= 16 characters.)

3. **Apply database migrations**

   ```bash
   pnpm db:migrate
   ```

4. **Create the initial administrator**

   Temporarily set `AUTH_ALLOW_SIGNUP=true`, run `pnpm dev`, open `/login`, select **Create Account** (minimum 12-character password), then promote that user in Neon SQL Editor:

   ```sql
   UPDATE "user"
   SET "role" = 'admin'
   WHERE lower("email") = lower('your-email@example.com');
   ```

   Sign out and back in, confirm **Accounts** appears in the navigation, then set `AUTH_ALLOW_SIGNUP=false` and restart the server. Create all subsequent users from `/accounts`. Public signup is enforced server-side via Better Auth's `disableSignUp` option, and no default credentials are shipped.

5. **Send a development test uplink**

   With the dev server running and `TTN_WEBHOOK_SECRET` set in `.env.local`:

   ```bash
   pnpm test:uplink
   ```

   Override the target URL or device ID if needed:

   ```bash
   TEST_UPLINK_URL=https://your-preview.example TEST_DEVICE_ID=node-02 pnpm test:uplink
   ```

---

## Database Schema & Migrations

The checked-in schema includes:
- **Better Auth tables** (`src/db/auth-schema.ts`): `user`, `session`, `account`, `verification`, `apikey`, `rate_limit` (generated by the Better Auth CLI with admin role/ban/impersonation fields).
- **`ttn_uplinks`**: Normalized uplink metadata, deterministic `deduplication_id`, `decoded_payload`, and mandatory full `raw_payload` JSONB.
- **`ttn_gateway_receptions`**: Every `rx_metadata[]` entry keyed idempotently by `(uplink_id, reception_index)` with untouched `raw_metadata`.
- **`device_inventory`**: Administrator-managed metadata, reporting expectations (`expected_interval_seconds`, `allowed_missed_intervals`), and `maintenance` flag keyed by `(application_id, device_id)`.
- **`device_share_links`**: SHA-256 `token_hash` mapped to `(owner_id, application_id, device_id)`.
- **`ttn_ingestion_hourly`**: Best-effort UTC hourly outcome counters (`accepted`, `duplicates`, `invalid`, `failures`) and `observed_at` start timestamp.

> **Active deployment note**: Migrations `0003_device_readings_lookup` and `0005_field_operations` create indexes on `ttn_uplinks`, which can block telemetry writes while building. Schedule migrations appropriately on active deployments.

When upgrading Better Auth or changing schema-affecting auth options, regenerate the auth schema and migration (keeping `src/lib/auth.cli.ts` synchronized with `src/lib/auth.ts`):

```bash
pnpm auth:schema
pnpm db:generate
pnpm db:migrate
```

---

## Security Notes

- All secrets are server-only (`import "server-only"`) and validated at startup by Zod (`src/lib/env.ts`); no secret uses `NEXT_PUBLIC_`.
- Pages and API routes independently validate Better Auth sessions/roles without relying solely on middleware.
- Better Auth sessions are database-backed (7-day expiry, 24-hour update window) with database-backed rate limiting (100 req/min general; 5/min `/sign-in/email`; 3/min `/sign-up/email`), CSRF/origin checks, and `useSecureCookies` on HTTPS origins.
- API keys (`loranoc_`) and public share tokens are stored only as hashes; every request re-verifies that the owning user exists and is not actively banned.
- All state-changing browser APIs (`/api/admin/users`, `/api/fleet`, `/api/devices/[deviceId]/share-link`) verify a same-origin `Origin` header.
- Webhook secret verification hashes both values with SHA-256 before `crypto.timingSafeEqual`; secrets are never logged.
- Request payloads are size-capped (`1 MiB` for webhooks, `16 KiB` for inventory forms) and validated with Zod while preserving unknown TTN fields.
- All SQL queries are parameterized via Drizzle ORM; React renders JSON safely in `<pre>` blocks without `dangerouslySetInnerHTML`; CSV exports neutralize spreadsheet formulas.
- Security headers configured in `next.config.ts`: `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` (`no-referrer` on public share links), `Permissions-Policy`, `poweredByHeader: false`, and `Cache-Control: no-store` on `/api/*`.

---

## Tests, Quality Checks & Deployment

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

The Vitest suite (`tests/`) covers TTN parsing/validation, FPort 10 v3–v5 decoding and warnings, deduplication, webhook auth/route handling, AS923 radio mapping and distribution UI, sensor formatting and unified history charts, device activity status, bounded uplink exports, API keys and device readings API, public share links, fleet/alerts/gateways/research/ingestion-health data & UI, admin access & last-admin safeguards, OpenAPI downloads, and session expiration handling.

### Deploy to Vercel

1. Import the repository into Vercel (Next.js and pnpm are auto-detected from `packageManager` and `pnpm-lock.yaml`).
2. Configure `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `TTN_WEBHOOK_SECRET`, and `AUTH_ALLOW_SIGNUP` (`false` in production, with `BETTER_AUTH_URL` set to your production HTTPS origin).
3. Run `pnpm db:migrate` against the production Neon branch as an explicit release step before directing TTN traffic.
4. Deploy, sign in, verify with `pnpm test:uplink` against the deployed URL, and point your TTN Custom Webhook to `https://<your-domain>/api/ttn/webhook`.

---

## Commands

| Command | Purpose |
|---|---|
| `pnpm dev` | Start the local Next.js development server |
| `pnpm build` | Build the production application (`next build --webpack`) |
| `pnpm start` | Start the production build |
| `pnpm test` | Run the Vitest test suite once |
| `pnpm test:watch` | Run Vitest in watch mode |
| `pnpm test:uplink` | Send a realistic multi-gateway test uplink to `/api/ttn/webhook` |
| `pnpm typecheck` | Run strict TypeScript type checking (`tsc --noEmit`) |
| `pnpm lint` | Run ESLint |
| `pnpm auth:schema` | Regenerate `src/db/auth-schema.ts` via the Better Auth CLI |
| `pnpm auth:secret` | Generate a random Better Auth secret |
| `pnpm db:generate` | Generate a Drizzle migration from schema changes |
| `pnpm db:migrate` | Apply checked-in Drizzle migrations to Neon |
| `pnpm db:studio` | Open Drizzle Studio |
