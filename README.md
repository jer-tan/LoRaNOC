# LoRaWAN Monitor

A production-oriented, authenticated monitoring console for LoRaWAN uplinks delivered by The Things Network (TTN). The application receives custom-webhook requests, validates a machine secret, stores the complete request and normalized gateway receptions in Neon PostgreSQL, and exposes telemetry through Better Auth sessions, scoped device API keys, and optional public links for a node’s latest reading.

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
                         incremental ID polling (~1s)
                                     ▼
                         authenticated Next.js UI
```

Human and machine authentication are deliberately separate:

- Humans use Better Auth email/password sessions at `/api/auth/*`.
- Device API clients can use a user-owned Better Auth API key for device discovery and readings.
- Anyone with a public JSON link can read the latest uplink for the device and application selected by its owner.
- TTN uses only `X-TTN-Webhook-Secret` at `/api/ttn/webhook`.
- A Better Auth browser cookie never authorizes the TTN webhook, and a TTN secret never authorizes telemetry reads.

There is no in-memory event bus or long-lived process state. Closing the dashboard cannot lose messages because Neon is the source of truth.

## Stack

- Next.js App Router, React, TypeScript, and Tailwind CSS
- Neon PostgreSQL through `@neondatabase/serverless`
- Drizzle ORM and Drizzle Kit migrations
- Better Auth with the official Drizzle adapter, admin plugin, roles, and database-backed sessions
- Zod validation and Lucide icons
- pnpm and Vercel

## Field operations and research

The authenticated navigation includes **Devices**, **Alerts**, **Gateways**, **Research**, and **Ingestion health**.

- **Devices** combines discovered nodes with optional inventory metadata. Administrators can register a node before deployment and edit its name, site, responsible person, notes, reporting interval, allowed missed intervals, and maintenance state. The effective reporting window is the interval multiplied by the allowed missed intervals. Unconfigured nodes retain the 300-second default. Never-seen nodes wait one reporting window after registration before raising an alert. Maintenance pauses expected reporting and alerts.
- **Alerts** shows current overdue reporting and explicitly invalid sensors in the latest uplink, with links to device/uplink evidence. Checks run when the page/API is requested and every 30 seconds while the page is visible. Healthy observations automatically remove the related current issue. This is a current-conditions page; it does not provide unattended checks, notifications, or incident history. Failed refreshes mark the retained snapshot as stale.
- **Gateways** shows a trailing 24-hour reception window, distinct uplinks, distinct application/device identities, average signal measurements, hourly activity, and paginated device evidence. Previously observed gateways remain listed during quiet periods. A missing gateway ID is an explicit unknown category. Traffic silence does not establish gateway power/connectivity state.
- **Research** compares up to four devices using the same measurement, engineering unit, and time range. Hourly graphs share their scales, daily summaries use UTC, and silence/invalid values leave gaps. Explicitly invalid values are excluded from numerical summaries; values without supplied validity remain usable and are counted separately. Estimated coverage counts occupied reporting slots using the currently registered interval, beginning no earlier than registration. CSV preserves identities, timestamps, units, and validity, and neutralizes spreadsheet formulas in text fields.
- **Ingestion health** separates stored telemetry freshness from best-effort webhook request counters. Its window contains the current UTC hour plus the preceding 23 hourly buckets, with the current and first observed hour identified as partial. Hours before instrumentation began are unobserved, rather than measured zero. Metrics failures do not change a successful ingestion response; a database outage may also prevent recording its failure counter. This diagnostic page does not replace an external availability monitor.

Fleet evaluation and research device choices support up to 1,000 combined registered/observed identities. Larger snapshots fail explicitly instead of returning partial status or alert counts. Research allows at most 31 days and 10,000 combined source uplinks; oversized selections return `422` and require a smaller selection. Comparison data refreshes on submission; CSV uses the submitted selection. Neither historical reporting intervals nor historical maintenance periods are inferred.

Device identity is the pair `(applicationId, deviceId)`. Device-specific telemetry APIs accept optional `applicationId`; an explicit empty value selects records whose application is unspecified. Omitting scope works for a device name belonging to one application. A repeated name across applications returns `409` and requires a selection. The device feed, history, exports, and in-app request builder preserve scope.

Apply migration `0005_field_operations` with `pnpm db:migrate` before running the new features. It adds inventory metadata, hourly counters, and an application/device lookup index. The index build can block telemetry writes while it runs, so schedule it appropriately on an active deployment. No additional environment variables or external services are required.

All new operational APIs require a Better Auth session; device API keys retain their existing device discovery/readings scope. Inventory mutations additionally require administrator access and a same-origin browser request. Download the [field operations OpenAPI contract](docs/field-operations.openapi.yml) through `/api/openapi/field-operations` while signed in, or read the checked-in contract for schemas and examples.

## Prerequisites

- Node.js 20.19 or newer
- pnpm 11
- A Neon PostgreSQL project

## Local setup

1. Install dependencies.

   ```bash
   pnpm install
   ```

2. Copy the environment template.

   ```bash
   cp .env.example .env.local
   ```

3. Fill in every value in `.env.local`.

   ```env
   DATABASE_URL=postgresql://user:password@host.neon.tech/neondb?sslmode=require
   BETTER_AUTH_SECRET=a-long-random-secret-at-least-32-characters
   BETTER_AUTH_URL=http://localhost:3000
   TTN_WEBHOOK_SECRET=a-separate-long-random-secret
   AUTH_ALLOW_SIGNUP=false
   ```

   Generate the Better Auth secret with:

   ```bash
   pnpm auth:secret
   ```

4. Apply the checked-in Drizzle migrations to Neon.

   ```bash
   pnpm db:migrate
   ```

5. Create the first account. Temporarily set `AUTH_ALLOW_SIGNUP=true`, start the application, open `/login`, select **Create Account**, then promote that account to `admin` in the Neon SQL Editor:

   ```sql
   UPDATE "user"
   SET "role" = 'admin'
   WHERE lower("email") = lower('your-email@example.com');
   ```

   Sign out and back in, verify that **Accounts** appears in the navigation, then set `AUTH_ALLOW_SIGNUP=false` and restart the app.

   ```bash
   pnpm dev
   ```

Public signup is enforced on the server by Better Auth's `disableSignUp` option. Hiding the button is not the security control. No credentials or default passwords are shipped. Once the first administrator exists, create all subsequent accounts from `/accounts`; there is no need to re-enable public signup.

## Neon and migrations

1. Create a project at Neon and copy its pooled PostgreSQL connection string.
2. Set `DATABASE_URL` in `.env.local` and in the deployment environment.
3. Apply migrations with `pnpm db:migrate`.
4. Use `pnpm db:studio` for local database inspection if needed.

If migration `0003_device_readings_lookup` has not yet been applied, its index build can block writes to `ttn_uplinks` while it runs; schedule it accordingly on an active deployment.

The checked-in schema includes:

- Better Auth's officially generated `user`, `session`, `account`, `verification`, `apikey`, and `rate_limit` tables. The admin plugin adds the official role, ban-state, and impersonation fields.
- `ttn_uplinks`, including normalized fields, the dedupe key, decoded JSON, and mandatory full `raw_payload` JSONB.
- `ttn_gateway_receptions`, including every `rx_metadata[]` item and its untouched metadata JSON.
- `device_inventory`, with optional metadata and reporting expectations keyed by application and device.
- `device_share_links`, with a token hash per account, application, and device.
- `ttn_ingestion_hourly`, with best-effort request outcome counters and their actual observation start.

When Better Auth is upgraded or schema-affecting auth options change, regenerate its schema and then generate a Drizzle migration:

```bash
pnpm auth:schema
pnpm db:generate
pnpm db:migrate
```

`src/lib/auth.cli.ts` is the official CLI's schema-generation companion. It exists because the Better Auth CLI cannot evaluate Next's `server-only` guard. Runtime authentication remains in `src/lib/auth.ts`; keep schema-affecting options synchronized. `src/db/auth-schema.ts` was generated by the pinned Better Auth CLI rather than handwritten.

## Configure The Things Network

In the TTN Console:

```text
Applications
→ select the application
→ Integrations
→ Webhooks
→ Add Webhook
→ Custom Webhook
```

Configure:

```text
Format: JSON
Base URL: https://YOUR-DOMAIN
Uplink Message Path: /api/ttn/webhook
```

Add this header:

```text
X-TTN-Webhook-Secret: <the exact TTN_WEBHOOK_SECRET value>
```

Enable **Uplink Messages** initially. The endpoint is publicly reachable because TTN is a machine caller, but returns `401` unless the constant-time server-side secret check succeeds. Do not add a Better Auth cookie or expose the webhook secret to browser code.

Leave **Filter event data** empty so TTN sends the complete uplink envelope. If filtering is required, include all of these paths:

```text
up.end_device_ids
up.correlation_ids
up.received_at
up.uplink_message
```

The endpoint requires `end_device_ids` to associate telemetry with the correct device and `uplink_message` for the radio and sensor data. Selecting only `up.uplink_message` causes a `400 Invalid TTN uplink` response. Validation failures include field paths in the response and application logs so webhook configuration errors can be diagnosed without logging payload values.

When TTN omits `decoded_payload`, the monitor decodes Base64 `frm_payload` on FPort 10 using the weather-station format: version 3 (44 bytes, including DS3231 RTC), version 4 (34 bytes), and version 5 (36 bytes, including CJMCU-9808 temperature). Sensor validity flags control which measurements are returned, and unavailable readings produce decoder warnings in the inspector. Existing TTN decoded output and the original request are preserved. The same fallback applies to previously stored raw-only uplinks in lists, device readings, details, and exports; no database backfill is required. Unsupported or malformed payloads remain available as raw data without fabricated readings. Uplink tables display the receive date and time in the viewer's local timezone.

## Send a development uplink

Start the app, ensure `TTN_WEBHOOK_SECRET` is present in `.env.local`, then run:

```bash
pnpm test:uplink
```

The script posts a fresh correlation ID, two gateway receptions, and realistic sensor readings to `http://localhost:3000/api/ttn/webhook`. Override the target or device with:

```bash
TEST_UPLINK_URL=https://your-preview.example TEST_DEVICE_ID=node-02 pnpm test:uplink
```

There is intentionally no public fake-data endpoint.

## Deduplication strategy

Every uplink receives a deterministic SHA-256 identifier:

1. When TTN supplies `correlation_ids`, the ID hashes the application, device, and sorted unique correlation IDs.
2. If correlation IDs are absent, the fallback hashes application ID, device ID, frame counter, TTN receive timestamp, and frame payload.

This blocks byte-equivalent retries without treating frame counter alone as unique (frame counters can reset). A unique database index is the final concurrency guard. Duplicate delivery still returns `200`, which stops further TTN retries.

Gateway writes are independently idempotent on `(uplink_id, reception_index)`. If the main row commits but a gateway insert fails, TTN receives `500`; its retry finds the existing uplink and repairs any missing reception rows without duplicating successful ones. The untouched gateway metadata also remains recoverable from `raw_payload`.

## Live polling and pagination

The initial feed loads the newest 50 rows. Active feeds request only:

```text
GET /api/uplinks?afterId=<latest-known-id>
```

Forward pages are read in ascending ID order internally so a burst larger than one page cannot create a cursor gap; results are presented newest-first. The client immediately drains additional forward pages before waiting another second. Pausing stops requests, not ingestion. Resuming continues from the last committed ID. Older history uses `beforeId`, never `OFFSET`.

Device dropdown and search predicates are combined and applied to initial data, historical pagination, and live polling. The exact device and search text are stored in `?device=` and `?q=` for bookmarkable views. The browser caps its rendered history at 1,000 rows; the database remains complete.

If any telemetry request returns `401`, polling stops and the browser returns to `/login`.

## API access policy

| Route | Access |
|---|---|
| `POST /api/ttn/webhook` | TTN webhook secret only |
| `/api/auth/*` | Better Auth handlers; API key management requires a session |
| `GET /api/uplinks` | Better Auth session required |
| `GET /api/uplinks/[id]` | Better Auth session required; includes raw TTN JSON |
| `GET /api/uplink-exports` | Better Auth session required; bounded JSON array download |
| `GET /api/devices` | Better Auth session or device API key required |
| `GET /api/devices/[deviceId]` | Better Auth session required |
| `GET /api/devices/[deviceId]/history` | Better Auth session required; unified sensor history across LoRaWAN sessions |
| `GET /api/devices/[deviceId]/readings` | Better Auth session or device API key required; latest and historical status and decoded readings |
| `GET /api/devices/[deviceId]/share-link` | Better Auth session required to check the link owned by the account |
| `POST`, `DELETE /api/devices/[deviceId]/share-link` | Same-origin Better Auth session required to generate, replace, or revoke the account’s link |
| `GET /api/shared/devices/[token]` | Public JSON link for one application and device |
| `GET /api/stats` | Better Auth session required |
| `GET /api/fleet`, `GET /api/alerts` | Better Auth session required; bounded fleet status and current issues |
| `POST /api/fleet`, `PATCH /api/fleet/[id]` | Same-origin Better Auth administrator required |
| `GET /api/gateways`, `GET /api/gateways/[gatewayId]` | Better Auth session required; paginated reception evidence |
| `GET /api/research`, `GET /api/research/export` | Better Auth session required; bounded comparison and CSV |
| `GET /api/ingestion-health`, `GET /api/openapi/field-operations` | Better Auth session required |
| `GET`, `POST`, `PATCH`, `DELETE /api/admin/users` | Better Auth administrator required |
| `/`, `/devices`, `/devices/*` | Server-validated Better Auth session required |
| `/accounts` | Server-validated Better Auth administrator required |
| `/login` | Public; authenticated users redirect to `/` |

Each route enforces the access rules above. Device discovery and the readings API are the two endpoints that accept API keys. When an `Authorization` header is supplied to either endpoint, it must contain a valid API key even if a session cookie is also present. Account administration is independently gated by `requireApiAdmin`, and Better Auth checks the admin permission again when its admin-plugin APIs run. The shared checks in `src/lib/require-session.ts` remain the extension point for future Engineer and Viewer permissions.

### Device readings API

`GET /api/devices/{deviceId}/readings` returns a device's latest reading and inferred online status together with a page of historical readings. Use `GET /api/devices` to discover device IDs. Both endpoints accept a Better Auth session or a user-owned API key; neither accepts the TTN webhook secret. Apply the latest database migrations with `pnpm db:migrate` before deploying, to add the API key table and historical lookup index.

Open **API docs** in the dashboard navigation to create and revoke your own keys, select a device, send a request using your current session, inspect the response, copy a curl example, or download the OpenAPI contract. On small screens, **API documentation** is available from the account menu. The Better Auth API key plugin stores a hash, displays the full key only when it is created, and expires keys after 90 days. Save the key in a secure location when it is displayed. Keys stop working when revoked, expired, or their owner is deleted or actively banned; they cannot act as browser or administrator sessions.

For a command-line client, create a key in **API docs** and paste it at the prompt. The key is not echoed or placed in shell history:

```bash
export LORANOC_URL="http://localhost:3000"
printf 'API key: '
read -rs LORANOC_API_KEY
printf '\n'

# Discover device IDs.
curl --fail-with-body --silent --show-error \
  --header "Authorization: Bearer $LORANOC_API_KEY" "$LORANOC_URL/api/devices"

# Current status and latest reading; the response also includes one history item.
curl --fail-with-body --silent --show-error --header "Authorization: Bearer $LORANOC_API_KEY" \
  "$LORANOC_URL/api/devices/uhi-node-01/readings?limit=1"

# A historical snapshot and a page of readings in a date range.
curl --fail-with-body --silent --show-error --header "Authorization: Bearer $LORANOC_API_KEY" --get \
  --data-urlencode 'at=2026-09-12T12:00:00Z' \
  --data-urlencode 'since=2026-09-01T00:00:00Z' \
  --data-urlencode 'until=2026-09-12T12:00:00Z' \
  --data-urlencode 'limit=50' \
  "$LORANOC_URL/api/devices/uhi-node-01/readings"

unset LORANOC_API_KEY # when finished
```

The parameters are:

- `at` — optional ISO 8601 timestamp with timezone, no later than the current time. Defaults to the request time. The snapshot includes only uplinks received by the application on or before this time.
- `since`, `until` — optional inclusive ISO 8601 timestamps with timezone, applied to history only using TTN's receive time, or the application receive time when TTN's is absent. `since` must be no later than `until`.
- `limit` — history page size, 1–100; defaults to 50.
- `beforeId` — positive uplink ID cursor returned by a previous page. IDs are decimal strings; pass them without converting to JavaScript numbers.

The response's `asOf` anchors the snapshot. `status.state` is `online` when the application received an uplink less than `status.onlineWindowSeconds` before `asOf`, `offline` otherwise, or `unknown` when the device has no reading by that time. The window uses the registered interval multiplied by allowed missed intervals, with a 300-second default for unconfigured devices. This is inferred from received uplinks, not a stored connectivity log or proof that the device was powered on. `latest` is the most recent uplink received by `asOf`, regardless of the history date filters and cursor. It is `null` for an `unknown` snapshot. A device with no stored uplinks returns `404`.

`history.items` includes uplinks across all LoRaWAN sessions, ordered by descending uplink ID; receive timestamps can be out of order. Each item's `decodedPayload` preserves the full available decoded JSON, including sensor validity and other status fields; it can be `null` when the payload cannot be decoded. For FPort 10 weather-station records with no stored decoded payload, the version 3–5 fallback decoder is applied. The application receive timestamp is available as `serverReceivedAt`, and `receivedAt` is TTN's timestamp with the same fallback used by the filters.

When `history.hasMore` is true, request the next page with `beforeId=history.nextBeforeId`, retaining the same date filters and setting `at` to the first response's `asOf` to retain the same time cutoff. Concurrent commits or deletions can still change the stored results. `nextBeforeId` is `null` on the last page. The endpoint returns `400` for invalid parameters, `401` for missing or invalid credentials, and `500` for database failures using `application/problem+json`; all responses are non-cacheable. See the complete [OpenAPI contract](docs/device-readings.openapi.yml) for schemas and examples. The existing `/api` contract is additive; future breaking changes will use a new versioned base path. API-key requests do not have a built-in per-key rate limit; deployments should apply per-key or per-IP limits at the edge.

### Public JSON link for the latest reading

Sign in, open a node that has sent an uplink from **Devices**, and choose **Share latest reading → Generate JSON link**. Copy the URL when it appears. Anyone with the URL can call it with a plain HTTP GET from a browser or a script.

```bash
curl --fail-with-body "$LORANOC_SHARE_URL"
```

The JSON contains `deviceId`, `applicationId`, `asOf`, inferred connectivity `status`, and a `latest` reading with receive times, signal measurements, and decoded sensor values. Each request reads the most recent stored uplink for that application and device. If the node's readings are cleared, `latest` is `null` until another uplink arrives.

Each account can have one active link per application and device. The full URL is shown at generation. **Replace link** issues a new URL, and **Revoke link** removes access. A replaced or revoked URL returns `404`. Apply migration `0006_device_share_links` with `pnpm db:migrate` before using the feature.

### Device sensor history

Device pages plot numeric sensor measurements as a unified time series across all LoRaWAN sessions. Instead of splitting measurements by session identifier or frame-counter resets, uplinks are ordered chronologically on a continuous receive-time axis.

The graphs include temperature (including CJMCU-9808), humidity, pressure, solar radiation, wind speed, acceleration, gyroscope measurements, and other numeric decoded fields. Each trace uses its own engineering units and receive-time axis. Silence longer than the adaptive inactivity threshold (3× the median uplink interval, with a 5-minute minimum) or invalid/missing readings break the trace into unconnected blank gaps, zero remains a valid measurement, and nonnumeric metadata such as RTC timestamps is excluded. Isolated readings flanked by offline gaps or invalid readings render as discrete dots. Hover or touch a graph, or use its keyboard-accessible reading slider, to inspect the timestamp, frame counter, and value. Minimum and maximum values describe the displayed readings only.

Choose a quick time-window preset (`24h`, `7d`, `30d`, or `All`), optionally apply custom local start/end dates, and filter by measurement type. History refreshes every 30 seconds while auto-refresh is enabled. Each history page contains up to 2,000 uplinks and 64 distinct numeric fields, and earlier/newer controls page through longer histories without downsampling. The displayed count and receive-time range describe the current page alongside total stored uplinks for the device.

`GET /api/devices/[deviceId]/history` accepts optional `since` and `until` (inclusive ISO timestamps with timezone) and `beforeId` (an uplink cursor). Responses include device-wide summary bounds (`asOf`, `firstSeen`, `lastSeen`, `totalUplinks`), metric definitions, chronological measurement points, and pagination metadata, with `Cache-Control: no-store`. Raw-only payloads use the same version 3–5 decoder as the uplink feed.

## Account roles and management

The Better Auth admin plugin provides two platform roles:

- `admin` — access to all telemetry plus `/accounts`, where the administrator can create users, change roles, and delete users.
- `user` — access to all authenticated telemetry, devices, gateway metadata, sensor data, and raw TTN requests; no account-management access.

New users created through public registration or the account-management page default to `user` unless an administrator explicitly selects `admin`. The management workflow prevents an administrator from deleting or demoting their own account and prevents deleting or demoting the final administrator. The same last-admin checks also run in Better Auth database hooks as a safeguard around direct admin-plugin mutations.

Account deletion is permanent and cascades to that user's Better Auth sessions and credential account. It does not delete TTN telemetry. Administrators should send temporary passwords through an approved secure channel; passwords and session tokens are never written to application logs.

## API parameters

`GET /api/uplinks` accepts:

- `deviceId` — exact device filter
- `applicationId` — application scope; an explicit empty value selects unspecified applications
- `search` — device-ID substring, combined with `deviceId`
- `limit` — 1–100, default 50
- `afterId` — incremental forward cursor
- `beforeId` — historical backward cursor

`afterId` and `beforeId` cannot be combined. The list response deliberately excludes `raw_payload`. Open a row to request the protected detail endpoint.

`GET /api/uplink-exports` accepts the same `deviceId` and `search` filters plus exactly one export scope:

- `mode=duration&durationHours=<1–2160>` — rolling time window; rejected with `422` if more than 10,000 rows match
- `mode=count&count=<1–10000>` — latest matching records

The response is a chronological JSON array of normalized uplinks with decoded payloads, DR, channel, frequency, SF, and bandwidth. It is sent with `Content-Disposition: attachment`, remains protected by the Better Auth session, and is never cached. The contract is documented in `docs/uplink-export.openapi.yml`.

Each export is capped at 10,000 rows to bound database, server-memory, and download costs. Production deployments with public users should also apply a per-session or per-IP edge rate limit to `/api/uplink-exports`; a deployment-level rejection should use `429` with `Retry-After` as documented in the OpenAPI contract.

## Security notes

- Database, Better Auth, and TTN secrets are imported only by server modules and never use `NEXT_PUBLIC_` names.
- Telemetry pages validate sessions before querying data; telemetry APIs do not rely on middleware.
- Better Auth registration is disabled by default, sessions are database backed, and auth rate limits are database backed for serverless consistency.
- The Better Auth API key plugin hashes device keys, scopes them to device discovery and readings, and checks that the owner still exists and is not actively banned.
- Better Auth's admin plugin owns role-aware account mutations. The account page and its API are hidden from regular users and enforced server-side with `403` responses.
- Account mutations require a same-origin browser request, are validated with Zod, and expose only safe user fields in list responses.
- Webhook comparison hashes both values before `timingSafeEqual`; secrets are never logged.
- Request bodies are size limited, known structures are validated with Zod, and unknown TTN fields remain preserved.
- Drizzle parameterizes device IDs, cursors, and search input. No user input is interpolated into SQL.
- React renders payload text without `dangerouslySetInnerHTML`; raw JSON is escaped in `<pre>` elements.
- Security headers include CSP, HSTS, clickjacking protection, MIME-sniffing protection, referrer policy, and a restrictive permissions policy.
- All telemetry responses have `Cache-Control: no-store`.

## Tests and quality checks

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

The test suite covers optional TTN structures, arbitrary decoded fields, strongest-gateway selection, multi-gateway ingestion, malformed payloads, dedupe behavior, webhook secrets, machine-only webhook acceptance, authenticated raw payload access, unauthenticated API rejection, page session gates, account-role authorization, same-origin admin mutations, safe account-list output, and polling session expiration detection.

Database integration requires a configured Neon database. Before production, also run a smoke test with a real Better Auth account and the test-uplink script against the deployed environment.

## Deploy to Vercel

1. Import this repository into Vercel. Vercel detects Next.js and pnpm from `packageManager` and `pnpm-lock.yaml`.
2. Add these variables to Production and the appropriate Preview environments:

   ```text
   DATABASE_URL
   BETTER_AUTH_SECRET
   BETTER_AUTH_URL
   TTN_WEBHOOK_SECRET
   AUTH_ALLOW_SIGNUP
   ```

3. Set production values:

   ```env
   BETTER_AUTH_URL=https://actual-production-domain.example
   AUTH_ALLOW_SIGNUP=false
   ```

4. Run `pnpm db:migrate` against the production Neon branch before directing TTN traffic to the deployment.
5. Deploy, sign in, send a test uplink, and then configure the TTN Custom Webhook with the final domain.

Do not run schema generation automatically during every Vercel build. Migrations are reviewed artifacts and should be applied as an explicit release step.

## Commands

| Command | Purpose |
|---|---|
| `pnpm dev` | Start the local Next.js server |
| `pnpm build` | Build the production application |
| `pnpm start` | Run the production build |
| `pnpm test` | Run Vitest |
| `pnpm test:uplink` | Send a realistic TTN uplink |
| `pnpm typecheck` | Run strict TypeScript checks |
| `pnpm lint` | Run ESLint |
| `pnpm auth:schema` | Regenerate the official Better Auth Drizzle schema |
| `pnpm db:generate` | Generate a Drizzle migration |
| `pnpm db:migrate` | Apply Drizzle migrations |
| `pnpm db:studio` | Open Drizzle Studio |
