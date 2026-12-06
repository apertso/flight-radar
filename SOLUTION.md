# Flight Radar solution

## Task and implementation

Build a React + TypeScript frontend in `fe` that plots live aircraft from the supplied WebSocket backend and lets users select or deselect aircraft to inspect their details. The original README is preserved as the task specification.

The map and aircraft list use `/ws/planes/basic`. Selecting an aircraft opens `/ws/planes/details` and sends its ID in a `subscribe` message. Switching selection replaces that detail connection; deselecting closes it. Both streams reconnect with capped backoff, retain clearly labelled last-known data, and validate messages before rendering them. Keyboard selection, responsive layout, and fitting all aircraft are supported.

## Why these choices

- **React state and one shared socket hook:** this page has little state; another state library would add little value. The hook owns connection, retry, and cleanup. Removed-aircraft selection is cleared before committing the UI, using [React's conditional state adjustment](https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes).
- **Separate map, list, and detail components:** each owns its behavior and CSS. `App` coordinates selection and layout. The small source folder stays flat so the structure is easy to navigate.
- **Leaflet:** a geographic map without an API key or WebGL requirement. Markers are updated in place rather than rebuilt; broadcasts preserve the user's pan and zoom. Zoom changes are immediate so a subsequent fit request is never dropped during an animation. OpenStreetMap supplies background tiles; aircraft data comes exclusively from the provided backend.
- **Compact, consistent UI:** one connection indicator, shared SVG icons, icon controls with accessible names, and “Aircraft 1” labels instead of internal IDs. Marker direction follows successive projected positions because the basic feed omits heading; a new tab needs two distinct positions. Last inferred directions are saved in session storage on leaving the page and restored on refresh. The cache is optional, validated, and used only for visual continuity. The backend protocol stays unchanged.
- **Smooth updates without a motion library:** native browser animations interpolate marker positions over the feed's one-second interval, resume from the visible position when interrupted, and stop on map movement or resize. This adds up to one second of display delay and never predicts future positions. Rotation takes the shortest turn. Reduced-motion settings disable interpolation and rotation transitions. The detail component keeps its layout with explicit unknown values while another flight loads, and reserved scrollbar space prevents horizontal shifting.
- **Plain CSS:** component styles sit beside their components; `index.css` holds resets, shared rules, and color variables. Another styling dependency is unnecessary for this page.
- **Boundary validation and shared backend types:** TypeScript alone cannot validate incoming JSON. Small guards protect rendering without adding a schema library. Only types are imported from the backend.
- **One detail connection per selection:** a straightforward lifecycle that prevents previous subscriptions from updating the selected flight. Reusing the same connection for switches would reduce connection churn, at the cost of more subscription-state handling.
- **Units follow the simulator source:** altitude is meters, speed is converted from m/s to km/h, elapsed duration is minutes, and arrival is an epoch-millisecond timestamp displayed in UTC.
- **Small security fixes:** update vulnerable `ws@8.18.3` to `8.22.0`, bind the unauthenticated backend to `127.0.0.1`, and cap incoming messages at 16 KiB, well above a subscription request's size. The source review found no suspicious execution or file access; it cannot authenticate the email sender.

## Run

Use Node.js 22.13+ within version 22, or Node.js 24+. The tooling also supports Node.js 20.19+. In one terminal:

```sh
cd be
npm ci --ignore-scripts
npm run dev
```

In another:

```sh
cd fe
npm ci --ignore-scripts
npm run dev
```

Open http://127.0.0.1:5173. Vite proxies `/ws` to the local backend on port 4000. No `.env` file is needed. The supplied backend reads shell environment variables and does not automatically load `.env`. Map tiles need internet access; aircraft updates remain available when tiles fail.

## VPS deployment

The `flight-radar-web` container serves the UI continuously and joins the existing `proxy-net` network as `flight-radar`. The separate Sablier Compose project in `/root/projects/sablier` provides the internal `sablier-wake` network. Sablier starts `flight-radar-api` on the first WebSocket upgrade request. Node renews the two-minute session every 20 seconds while a WebSocket is open.

```sh
docker compose build
docker compose create backend
docker compose up -d frontend
```

Start the Sablier project before deploying the app. Create the backend without starting it so Sablier controls its lifecycle. The Docker API proxy permits lifecycle calls only for `flight-radar-api`. Sablier, the Docker API proxy and the Node.js port are reachable only through Docker's internal networks.

## Check

From `fe`, install a test browser once with `npm exec playwright install chromium`, then run `npm run lint`, `npm run build`, and `npm test`. Lint checks ESLint (including React hooks, braces, and Playwright rules) and Prettier formatting. Build checks strict TypeScript and creates production assets. Tests build the backend automatically. `npm run format` applies formatting and preserves blank lines between code groups. Installed Chrome can be used by setting `PLAYWRIGHT_CHANNEL=chrome`; in PowerShell use `$env:PLAYWRIGHT_CHANNEL='chrome'`.

The twelve browser tests cover real moving aircraft and selection, direction and marker centering, refresh retention, interrupted interpolation, reduced motion, unavailable storage, stable loading layouts, fitting the map, malformed frames, removed/empty aircraft, reconnection and resubscription, socket cleanup, terminal errors, and mobile/keyboard use. Run `npm audit` in each package to check current advisories. The backend is intended for local use and has no authentication.

Verified: formatting, lint with zero warnings, both builds, all twelve browser tests, and zero known dependency vulnerabilities.
