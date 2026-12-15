# Orbwatch: cyber threat monitoring dashboard

A dark, dense security-operations dashboard built with React, TypeScript and Vite.
It shows a live 3D globe of attack paths, alert cards with actions, log storage,
a threat-origin map, KPI tiles, a network traffic chart and a security events log.
All data comes from a simulated feed behind a typed interface, so a real backend
can replace it without touching the UI.

Visual style follows a Dribbble concept ("Cyber Monitoring Dashboard" by Emura):
layout, palette and mood only. Name, logo and copy here are original.

## Run it

Requirements: Node 20+ and npm.

```bash
npm install
npm run dev          # http://localhost:5173
```

Other scripts:

| Script | What it does |
| --- | --- |
| `npm run build` | Type-check and build a normal multi-file bundle into `dist/` |
| `npm run build:single` | Build one self-contained `dist-single/index.html` (JS, CSS and fonts inlined) |
| `npm run preview` | Serve `dist/` locally |
| `npm run typecheck` | `tsc -b` only |
| `npm run test:smoke` | Build, load the page in jsdom, drive the main interactions, fail on runtime errors |

## What works

- **Globe** (WebGL2 with a Canvas 2D fallback): a ray-cast lit sphere with a land dot matrix
  sampled from a Natural Earth 50m texture, country borders, coastal glow, ocean specular,
  graticule, a slow scan band, Fresnel rim and atmosphere. A 2D overlay draws a plexus network on and around the sphere, attack arcs along great circles
  with altitude, travelling packets and pulsing markers. It turns to keep the featured attack
  in view. Drag to rotate, hover a red marker for details, click one to feature it. A leader
  line ties the featured source to the live attack card. Without WebGL2 it falls back to a
  dotted 110m canvas globe.
- **Realistic feed**: every attack type maps to a MITRE ATT&CK technique, a detector (WAF,
  EDR, IdP, NDR, DDoS shield and more) and a rule; sources carry real-world ASNs; targets are
  named services and hosts (`prd-fra-web-01`). Events arrive as a Poisson process and 45% reuse
  a recent actor, so campaigns cluster. Traffic follows a daily curve plus a random walk.
- **Live attack card**: route, type, masked source IP, severity, elapsed time, attempt progress,
  target service, ASN, request rate and ATT&CK id, and a pager through all active attacks.
- **Sidebar**: a floating glass rail with an active-page light bar, a red dot on Incidents
  while alerts are open, and settings and profile at the foot. On phones it becomes a dock
  at the bottom of the screen.
- **Top bar**: sticky and frosted. Search (Ctrl/Cmd+K) filters the events log by IP, host,
  ATT&CK id, rule, detector, ASN or country. The Live pill shows the UTC clock and pauses
  the feed. The bell lists open alerts with an unread count.
- **Filters**: region, environment and range change the data (deterministic per filter set)
  and are remembered in `localStorage` when it is available. The chart's 1h/24h/7d toggle is
  the same range filter.
- **Live / paused**: pausing queues stream updates and applies them on resume, so attack
  lifecycles and counters stay consistent.
- **Alerts**: Block IPs and Ignore call `source.act()`, then update the card and show a toast.
- **Log storage**: heat-coloured tick bar, details breakdown by log source.
- **Threat distribution**: equirectangular map with origin hotspots sized by hit count.
- **Events log**: newest first, status filter chips, click a row for ATT&CK technique, detector and rule, host, source IP and ASN.
- **Glass cards**: translucent panels with backdrop blur, a light-catching gradient edge and a
  soft teal glow on hover, over ambient teal and violet light. Browsers without
  `backdrop-filter` get solid panels.
- **Responsive**: three columns above 1180px, two columns down to 760px, one column on phones.
  `prefers-reduced-motion` turns animation off.

## Architecture

```
src/
  data/
    types.ts         Domain model + DashboardSource contract (the only UI/data boundary)
    mockSource.ts    Simulated snapshot and live stream (seeded PRNG)
    places.ts        Regions (targets) and attack-origin cities
    useDashboard.ts  Snapshot + stream reducer, rAF batching, pause queue
  components/
    Globe.tsx        Canvas orthographic globe and attack arcs
    TrafficChart.tsx SVG line/area chart with hover crosshair
    ThreatMap.tsx    SVG world map with hotspots
    Panels.tsx       Live attack card, KPIs, alerts, storage, events log, toasts
    Chrome.tsx       Sidebar, filter selects, live toggle, logo
  lib/
    geo.ts           Land rasterisation, great-circle interpolation
    util.ts          PRNG, formatting helpers
```

### Plugging in a real API

Implement `DashboardSource` from `src/data/types.ts` and pass it to `<App source={...} />`
in `src/main.tsx`:

```ts
export interface DashboardSource {
  snapshot(filters: Filters): Promise<DashboardSnapshot>;          // e.g. GET /api/soc/snapshot?region=…&env=…&range=…
  subscribe(filters: Filters, onUpdate: (u: LiveUpdate) => void): () => void; // e.g. WebSocket or SSE
  act(action: AlertAction): Promise<{ ok: boolean; message: string }>;        // e.g. POST /api/soc/alerts/:id/block
}
```

`LiveUpdate` is a discriminated union (`event`, `attack`, `attack-progress`, `attack-end`,
`traffic`, `kpi`, `alert`, `storage`, `hotspot`). The reducer in `useDashboard.ts` applies
them, so a backend only needs to emit those messages. IPs are expected pre-masked by the
server; the UI never unmasks them.

## Notes

- Fonts (IBM Plex Mono, Inter) and land data (`world-atlas`) are bundled from npm, so the
  build has no runtime CDN dependency.
- The `Block IPs` action is simulated by `MockDataSource.act()`. No network calls are made.

## Typography and palette

- **Fonts:** Geist for prose, buttons and labels; Geist Mono for headings, numbers, IPs, IDs and times (tabular, slashed zero). Both are bundled via `@fontsource-variable`, so the page needs no font CDN.
- **Surfaces:** cool near-black `--bg #05080a`, panels `#0b1012` / `#10171a`, hairlines in low-alpha cool white.
- **Text:** `--ink #e6ecee`, `--muted #8f9ca0`, `--dim #5f6b70` (dim is for decoration only; it clears 3:1, the rest clear 4.5:1 on every surface).
- **Brand:** teal `#2ee2d6` with a violet counter-accent `#8b5cf6`.
- **Chart series:** inbound `#17ada3`, outbound `#8b5cf6`, checked with the dataviz palette validator for colour-blind separation and 3:1 contrast on the dark surface.
- **Status (reserved for state):** critical `#ff5d5d`, high `#fb8a4a`, medium `#f5b83d`, good `#3ddc97`; always paired with a text label.

## Device and browser compatibility

- **Screens:** layouts for small phones (320px), phones, phones in landscape, tablets, laptops, short windows, large monitors and ultra-wide (content stops growing at 2200px).
- **Per-component sizing:** KPI tiles, the traffic chart, alert cards, log storage, threat map and the events log use container queries, so each adapts to the width it's given in any column.
- **Touch:** 40px+ tap targets, no hover-only tooltips, tap-to-read values on the traffic chart, no iOS zoom on the search box, and vertical swipes over the globe scroll the page.
- **Phones with notches:** `viewport-fit=cover` plus safe-area padding for the bottom dock, toasts and top bar; `dvh` heights where supported.
- **Browsers:** current Chrome, Edge, Firefox and Safari (desktop and iOS). Fallbacks cover browsers without `backdrop-filter`, `overflow-x: clip`, `dvh` or container queries; the globe falls back to 2D without WebGL2.
- **Accessibility and output:** Windows forced-colors (high contrast) mode, reduced motion, and a clean print layout.

## Phone layout

At 760px and below the app switches to a phone-first shell (`useMediaQuery` in `src/lib/useMedia.ts`, components in `src/components/Mobile.tsx`):

- **Header:** slim sticky bar with the brand, a live/paused pill and the alerts bell; a full-width search with a filter button under it, and a one-line summary of the current scope.
- **Filters:** a bottom sheet with region, environment and time range; changes apply on "Show results".
- **Navigation:** a bottom tab bar (Overview, Alerts, Traffic, Map, Events) that jumps to each section and follows your scroll. The desktop sidebar is hidden.
- **Content:** one card per row in this order: globe and live attack, KPIs, alerts, traffic, threat map, log storage, events.
- **Alerts:** collapsible rows; the newest opens by default with full-width Block and Ignore buttons.
- **Events:** a tappable list (title, time, IP, host, status) that expands to show details, ten at a time with "Show more".

The desktop layout is unchanged. Layouts were checked by screenshot in headless Chromium at 390x844 and 430x932, plus 1024x768 and 1440x900.
