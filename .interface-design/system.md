# FCRI Urban Sensing Interface System

Status: Approved and implemented on 2026-08-15.

## Direction and feel

The product is a modern research instrument for the Future Cities Research Institute, not a university marketing site and not a generic SaaS dashboard. It should feel institutional, evidence-led, urban, technically credible, and calm under dense telemetry.

Primary users are FCRI researchers and field engineers checking live environmental observations, node health, gateway receptions, and raw LoRaWAN evidence. The live uplink feed is the focal element; brand treatment frames the work without competing with it.

Reference: https://sunwayuniversity.edu.my/future-cities-research-institute

Domain vocabulary: urban sensing, sustainable cities, research infrastructure, field telemetry, environmental evidence, LoRaWAN nodes, gateway reception.

## Account management pattern

Platform administration uses one full-width, searchable account register as the focal surface. Its structure mirrors the Devices and Uplinks panels: a 60px control toolbar followed immediately by the shared 36px table header and 52px rows. Name, email, access level, creation time, and actions receive separate columns for fast scanning. A single `Create account` action sits at the toolbar's top right and opens a 440px right-side drawer containing the credential form; creation controls never compete with the user list until requested. Role controls remain inline with each user, the signed-in administrator is marked with a small `YOU` badge, and destructive actions use the shared fault red. The interface exposes only the two product roles: `admin` for account management plus telemetry, and `user` for authenticated telemetry access.

## Visual signature

The signature is an urban-grid line language expressed in five recurring places:

- Official FCRI logo with transparent placement and theme-aware contrast.
- Navy institutional masthead with a faint technical grid.
- Abstract city skyline on the login view.
- Short teal trace beneath the primary uplink metric.
- Monospaced packet paths, IDs, radio values, and JSON.

Do not replace this with generic illustrations, oversized charts, decorative gradients, or interchangeable SaaS card layouts.

## Palette

Core institutional colors:

- Sunway navy: `#003572`.
- Deep navy: `#002a5c`.
- FCRI teal: `#007b76` light / `#55d4c7` dark.
- Live signal teal: `#007f78` light / `#50c8bc` dark.
- Signal amber: `#b75a11` light / `#e1ad67` dark.
- Fault red: `#b53b49` light / `#ef858d` dark.

Light surfaces:

- Canvas `#f3f6f7`.
- Panel `#ffffff`.
- Raised `#f7fafb`.
- Inset control `#edf2f3`.
- Primary text `#16323d`.
- Secondary text `#3f5963`.
- Muted metadata `#536a73`.

Dark surfaces:

- Canvas `#09171d`.
- Panel `#0d1d23`.
- Raised `#11242a`.
- Inset control `#071319`.
- Primary text `#edf5f4`.
- Secondary text `#c6d4d4`.
- Muted metadata `#94aaac`.

Secondary and muted text must retain at least WCAG AA normal-text contrast against their canvas, panel, raised, and inset surfaces. Metadata stays visually subordinate through size and weight rather than low contrast.

Color is scarce. Navy establishes institutional identity, teal communicates FCRI/live state, amber communicates paused or degraded state, and red is reserved for errors. Do not assign accent colors decoratively.

## Typography and hierarchy

- Brand, headings, eyebrows: Montserrat Variable.
- Product body and labels: IBM Plex Sans Variable.
- IDs, counters, radio metadata, timestamps, and JSON: IBM Plex Mono.
- Dense product scale follows an approximately 1.2 ratio: 10px eyebrow, 11–12px metadata, 13–14px body, 17px section emphasis, 22–26px page/metric title.
- Login headline is the expressive exception at `clamp(36px, 4vw, 60px)`.
- Use weight and color before increasing size: primary 600–650, supporting 500–550, metadata 400 with muted color.
- Dynamic numbers always use tabular numerals.

## Depth, geometry, and spacing

- Depth strategy: borders and quiet surface shifts, with shadows only for true overlays.
- Base spacing unit: 4px.
- Standard gaps: 8px micro, 12–16px component, 20–28px section, 52–56px major/login.
- Borders use low-opacity navy in light mode and desaturated pale teal in dark mode.
- Controls and buttons use 4–5px radius.
- Cards and panels use 6–8px radius.
- Drawers and popovers sit one surface level above their parent and may use the shared elevation shadow.
- Inputs are inset and slightly darker than surrounding panels.
- Avoid dramatic shadows, glass effects, large radii, and thick borders.

## Layout and focal hierarchy

- Global content width: maximum 1600px.
- Desktop horizontal page padding: 24px; mobile: 12–14px.
- Institutional masthead: 25px high.
- Product header: 70px high.
- Summary statistics form one connected strip rather than four unrelated cards.
- The telemetry table is the dashboard focal point and must retain compact 52px rows.
- Filtering, live status, and pause control sit in one 60px toolbar directly above the feed.
- Device pages lead with identity and latest signal, then current readings, live uplinks, and gateway evidence.

## Reusable component patterns

### FCRI lockup

- Use the official 400 × 202 FCRI image supplied by Sunway University; do not redraw or typeset the institute mark.
- Preserve the natural aspect ratio and show the complete image, including the institute and university lines.
- Header logo width: 122px with no background or container chrome.
- Login logo width: 260px with no background or container chrome.
- Use the original teal artwork on light surfaces and a monochrome white CSS treatment on navy or dark surfaces so the asset remains transparent and legible.
- Product name may sit after a second separator on desktop; render it at 18px and increase to 20px on wide screens, then hide it below 900px.

### Institutional masthead

- 25px navy bar.
- 9px Montserrat, 650 weight, uppercase, `0.13em` tracking.
- A restrained skewed grid occupies the right side.

### Panel

- 1px semantic border, panel background, 6px radius.
- Light mode may use only `0 1px 2px rgba(0,42,92,.025)`.
- No shadow in place of hierarchy; spacing and surface tone do the main work.

### Button

- Minimum height 36px; login submit 42px.
- Horizontal padding 12px; 4px radius; 12px/550 text.
- Primary uses live teal with white text.
- Active feedback uses `scale(.97)`.
- Focus ring is 2px teal with 2px offset.

### Status chip

- Minimum height 28px, pill radius, 11px/600 text.
- Teal means live/database-backed; amber means paused or reporting overdue; neutral grey identifies maintenance or no recent receipt. Registered devices use their expected interval multiplied by allowed missed intervals; unconfigured devices use the five-minute default. Status describes application receipts rather than proof of connectivity.
- Include a 6px status dot with a quiet halo.

### Metric strip

- Four connected columns on desktop, two columns below 900px.
- Minimum metric height 94px.
- Label: 10px uppercase with `0.1em` tracking.
- Value: 22px; long gateway IDs use 14px mono.
- Only the lead metric receives the 44px × 3px teal evidence trace.

### Telemetry table

- Header: 36px high, 10px uppercase, `0.08em` tracking.
- Rows: 52px high with quiet separators.
- Hover uses the shared interaction surface.
- New packets receive a temporary teal inset trace and subtle surface tint, never flashing.

### Sensor reading grid

- Flatten versioned nested decoded payloads into individual, explicitly labelled readings; sensor names stay in labels where measurements would otherwise be ambiguous.
- Use the payload's engineering units verbatim in compact notation: `°C`, `%`, `hPa`, `W/m²`, `m/s`, `km/h`, `g`, and `°/s`.
- Treat `payload_version`, `valid`, and device-specific validity fields as control metadata rather than ordinary reading cards.
- When a validity flag is false, never present the associated numeric value as trustworthy. Show `Invalid` with the shared fault-red token; if the failed sensor's measurement is omitted, synthesize one status card so the failure remains visible.
- Decoder warnings use the shared amber warning treatment in uplink details and remain part of the preserved raw request for research traceability.
- Keep legacy flat sensor fields compatible. Bound recursive flattening by depth and reading count so malformed decoded data cannot overwhelm the device page.
- Reading cards use the established compact instrument geometry: minimum 170px grid columns, 8px gaps, 92px card height, 14px padding, quiet semantic borders, muted uppercase labels, and monospaced tabular values.

### Login composition

- Desktop split: approximately 59/41 between institutional context and form.
- Left side is deep navy with grid and abstract skyline; right side is the neutral canvas.
- Copy focuses on urban evidence and research, not infrastructure vendor language.
- At 900px and below, stack the context above the form.

## Motion

- Motion is purposeful and below 300ms.
- Drawers: 240ms custom ease-out.
- Popovers: 160ms custom ease-out from the trigger origin.
- Button press: 120ms scale feedback.
- New packet highlight: 2.4s decay.
- Respect `prefers-reduced-motion` and remove spatial movement when requested.

## Content voice

Use concise research and field-engineering language: “Urban Sensing Observatory,” “field sensing devices,” “environmental uplinks,” “research evidence,” and “gateway receptions.” Avoid marketing superlatives and consumer-IoT language.

## Guardrails

- Telemetry density and readability take precedence over brand decoration.
- Preserve full keyboard focus, loading, empty, error, paused, live, and expired-session states.
- Keep light and dark themes semantically equivalent.
- The official FCRI logo is the only approved remote brand asset and must be served through Next.js image optimization; do not add other hotlinked institutional imagery or raster decoration without a specific need.
- Do not change the FCRI navy/teal identity casually; new semantic colors require a functional reason.
