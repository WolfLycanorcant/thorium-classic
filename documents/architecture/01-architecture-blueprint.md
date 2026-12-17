# 01 - Software Architecture Blueprint: Thorium Classic

> **Project**: `thorium` (Thorium Classic) v4.7.0 — Guided Narrative Multiplayer Cooperative Real-Time Starship Bridge Simulator  
> **Repository**: `https://github.com/Thorium-Sim/thorium.git`  
> **License**: Apache-2.0  
> **Runtime**: Node.js 22, Electron 35.2.1 (Electron Forge 7.8.0), Vite 5.4.6, React 16.13.0, Apollo GraphQL (v2 server / v3-beta client), TypeScript 5.1.6

---

## 1. System Overview & Architectural Paradigm

Thorium Classic is a **single-node, event-driven, in-memory modular monolith** wrapped in an optional **Electron desktop shell** for local-area-network (LAN) operation and hardware show control. Rather than persisting state in a relational or document database, the authoritative Node.js server holds the entire simulation state across **52 flat top-level arrays** inside a singleton `EventEmitter` (`App` in `server/app.ts`) and periodically flushes throttled JSON snapshots to local disk.

Key architectural characteristics:

1. **Dual-Mode Deployment (Desktop Shell + Headless Server)**:
   - In production desktop deployments, Electron (`public/electron.js`) forks the bundled server (`build/server.js`) inside an Electron `utilityProcess` (auto-restarting up to 10 times) and acts as both launcher/server-console and kiosk client.
   - Standalone browsers, tablets, Raspberry Pis, or additional Electron instances connect over the LAN via mDNS/Bonjour (`_http._tcp`, service name `Thorium`) or direct URL.
2. **Authoritative Event-Driven State Core**:
   - Every GraphQL mutation is intercepted by Apollo Server's `responseForOperation` plugin (`server/bootstrap/apollo.ts`) and routed through `App.handleEvent()`.
   - `App.handleEvent()` coordinates version incrementing, trigger-graph evaluation (`server/helpers/handleTrigger.js`), opt-in analytics (`server/helpers/heap.js`), production snapshot throttling, global event pub/sub broadcasting, and either direct GraphQL `Mutation` resolvers (30 modules) or legacy `EventEmitter` listeners (749 `App.on` registrations across 73 files in `server/events/`).
3. **Real-Time Simulation Loop + Hybrid ECS**:
   - 23 self-scheduling `setTimeout` process modules in `server/processes/` drive continuous subsystem mechanics at 20–30 Hz (coolant, phasers, engine/reactor heat, sensor contacts, CRM), 2–10 Hz (thrusters, velocity, exocomps, jump drive, tactical maps), 1 Hz (self-destruct, tasks, crew, viewscreens, helium, fabrication, aegis, advanced nav), and 30–60 s (computer core, client ping).
   - A lightweight Entity-Component-System (ECS) loop in `server/processes/systems/index.ts` (10 Hz, using `immer.produce`) simulates `App.entities` for the 3D Universal Sandbox (`thrusters -> engines -> rotation -> movement -> reset`).
4. **GraphQL-First Transport with REST Binary Sidecar**:
   - Queries and mutations travel over HTTP `/graphql`; real-time state pushes travel over WebSocket `/graphql` (`subscriptions-transport-ws`, backed by an in-memory `PubSub` with `maxListeners = 250`).
   - Binary asset uploads (`POST /upload`) and ZIP import/export archives (`GET /export*`, `POST /import*` via `yazl`/`yauzl`) bypass GraphQL and run on Express + `multer`.
5. **Client-Side Hardware & Show-Control Bridge**:
   - DMX-512 lighting (sACN / E1.31 and ENTTEC USB DMX Pro) is **not** driven by the Node.js server. The server stores DMX data models (`DMXDevice`, `DMXFixture`, `DMXSet`, `DMXConfig`), while a dedicated `dmxSet:*` client runs a 20 Hz Web Worker (`public/workers/updateLighting.js`) that outputs channel frames either via Electron IPC (`window.thorium.sendDMXValue` -> `e131` / `serialport`) or browser WebUSB (`src/helpers/hooks/useUSBDMX.ts`).
   - Conversely, networked MOTU audio mixers are controlled directly from the Node.js server (`motu-control`).

---

## 2. Large-Scale System Topology Map

```text
+------------------------------------------------------------------------------+
|                        CLIENT PRESENTATION TIER (LAN)                        |
|                                                                              |
|  +----------------------+  +----------------------+  +--------------------+  |
|  | Crew Station Client  |  | Flight Director Core |  | Show-Control Node  |  |
|  | /client              |  | /flight/:id/core     |  | /client (special)  |  |
|  | - React 16 + Apollo  |  | - Config (/config/*) |  | - Sound (WebAudio) |  |
|  | - 12 Station Layouts |  | - 93 Core Panels     |  | - DMX (20Hz Worker)|  |
|  | - 105 Views/14 Wdgts |  | - React Mosaic / DnD |  | - Viewscreen (34)  |  |
|  +----------+-----------+  +----------+-----------+  +---------+----------+  |
|             |                         |                        |             |
+-------------|-------------------------|------------------------|-------------+
              |                         |                        |
   +----------+-------------------------+--------+               |
   | HTTPS/WSS (prod:4444) or HTTP/WS (dev:3001) |               |
   | + mDNS/Bonjour Discovery (_http._tcp)       |               | IPC / WebUSB
   | + REST /upload, /export*, /import*, /assets |               v
   v                                             v  +-----------------------+
+-------------------------------------------------+ | ELECTRON SHELL / HOST |
|           EXPRESS + APOLLO SERVER               | | (Optional per machine)|
|  server/bootstrap/{express,client-server,       | | - utilityProcess.fork |
|                    apollo}.ts                   | | - contextBridge IPC   |
|                                                 | | - Cert pinning        |
|  +--------------------+  +-------------------+  | | - sACN (e131) / UDP   |
|  | REST & Static      |  | ApolloServer v2.9 |  | | - ENTTEC USB DMX      |
|  | - POST /upload     |  | - 100 typeDefs    |  | |   (serialport FTDI)   |
|  | - GET/POST zip I/O |  | - /graphql (HTTP) |  | | - Auto-update / Tray  |
|  | - Static SPA (prod)|  | - /graphql (WS)   |  | +-----------+-----------+
|  | - /assets/ static  |  | - responseForOp   |  |             |
|  +---------+----------+  +---------+---------+  |             v
|            |                       |            |  [Physical DMX Lights /]
+------------|-----------------------|------------+  [MIDI Controllers /   ]
             |                       |               [OS Power & Speakers  ]
             v                       v
+------------------------------------------------------------------------------+
|                  APPLICATION & SIMULATION ENGINE (Node.js)                   |
|                                                                              |
|  +------------------------------------------------------------------------+  |
|  |  App Singleton (server/app.ts -- Events extends EventEmitter)          |  |
|  |  - App.handleEvent(param, eventName, context)                          |  |
|  |  - 52 Flat In-Memory Arrays (132 classes in server/classes/)           |  |
|  +---------+------------------------+------------------------+------------+  |
|            |                        |                        |               |
|            v                        v                        v               |
|  +-------------------+   +--------------------+   +-----------------------+  |
|  | Event & Trigger   |   | PubSub Broker      |   | Simulation Loops      |  |
|  | - 749 App.on()    |   | - apollo PubSub    |   | - 23 setTimeout loops |  |
|  | - 30 Direct Mut.  |   | - maxListeners:250 |   |   (1000/30ms .. 60s)  |  |
|  | - 24 Triggers     |   | - Pushes WS diffs  |   | - 10Hz ECS (immer)    |  |
|  | - 27 Task Defs    |   |   to subscribers   |   | - 1Hz Task verifier   |  |
|  +-------------------+   +--------------------+   +-----------------------+  |
+------------|-------------------------------------------------|---------------+
             |                                                 |
             | Throttled 30s JSON write (prod)                 | Outbound HTTPS
             | + On-demand restore snapshots (keep 10)         | / LAN Control
             v                                                 v
+------------------------------------+    +------------------------------------+
|       LOCAL DISK PERSISTENCE       |    |    EXTERNAL SERVICES & DEVICES     |
|  ~/Documents/thorium/ (prod)       |    |  - AWS S3 (first-run assets.zip)   |
|  ./snapshots/ & ./assets/ (dev)    |    |  - Space EdVentures GraphQL API    |
|                                    |    |  - Firebase / Firestore (optional) |
|  - snapshot.json (0o600, 2-space)  |    |  - Google Sheets & Drive (OAuth2)  |
|  - snapshot-restore-<ts>.json (x10)|    |  - Thorium Analytics Cloud Fn      |
|  - assets/ (audio, video, 3D, img) |    |  - GitHub API (issue-uploads)      |
|  - server.key / server.cert        |    |  - MOTU Audio Mixers (LAN)         |
|  - firebase.json (optional)        |    |  - GitHub Releases (auto-updater)  |
+------------------------------------+    +------------------------------------+
```

---

## 3. Component Inventory

| Tier | Component | Primary Source Path | Technology / Runtime | Responsibility |
|---|---|---|---|---|
| **Desktop Shell** | Electron Main Process | `public/electron.js`, `public/electron/helpers/` | Electron 35, `electron-settings`, `electron-updater` | Multi-window kiosk manager, Bonjour discovery, TLS cert pinning, `utilityProcess` server hosting, IPC bridge, OS power commands |
| **Desktop Shell** | Preload Bridge | `public/electron/helpers/preload.js` | `contextBridge` (sandboxed) | Exposes `window.splashFunctions` and `window.thorium` (DMX + remote messages); computes client ID from hostname + window index |
| **Desktop Shell** | Native DMX Driver | `public/electron/helpers/dmx.js`, `drivers/enttec-usb-dmx-pro.js` | `e131`, `serialport` | Outputs 512-channel DMX universes over sACN UDP multicast/unicast or FTDI USB serial (`0403:6001`) |
| **Frontend SPA** | Entry & Router | `index.html`, `src/index.jsx`, `src/App.tsx`, `src/containers/routes.tsx` | React 16, React Router 6-alpha, Vite 5 | Bootstraps `ApolloProvider`, `ErrorBoundary`, `Suspense`, `ClockSync` (5s), `useAutoReload` (idle 24h midnight–5am), and URL routing |
| **Frontend SPA** | GraphQL Client | `src/helpers/graphqlClient.jsx` | Apollo Client 3-beta, `apollo-cache-hermes`, `subscriptions-transport-ws` | Splits queries/mutations (HTTP) vs. subscriptions (WS); injects `clientId`/`core` headers; emits local `mutation-event` on `src/helpers/pubsub.ts` |
| **Frontend SPA** | Crew Station UI | `src/components/client/`, `src/components/layouts/`, `src/components/views/` | React, Emotion, styled-components, Bootstrap 4, Three.js | Renders 12 station layouts, 105 lazy views, 14 widgets, 34 viewscreen types, Web Audio sound controller, login/offline/hypercard/training states |
| **Frontend SPA** | Flight Director & Config | `src/components/core/`, `src/containers/FlightDirector/`, `src/containers/config.tsx` | `react-mosaic-component`, `react-dnd`, Zustand, `@blueprintjs/core` | 7 core layouts, 93 core panels, flight setup/lobby, and 24+ configuration editors including the 3D Universal Sandbox |
| **Frontend SPA** | DMX Lighting Worker | `public/workers/updateLighting.js`, `src/components/client/useDMXConfiguration.ts` | Web Worker, WebUSB (`useUSBDMX.ts`) | 20 Hz lighting tick computing channel frames via `generateDMXUniverse.ts` for Electron IPC or browser WebUSB |
| **API / Ingress** | Express HTTP Server | `server/bootstrap/express.ts`, `server/bootstrap/client-server.ts` | Express 4, `cors`, `body-parser` (20 MB), `multer` | Asset upload (`POST /upload`), 9 explicit + 6 generic ZIP exports, 10 explicit + 6 generic ZIP imports, static SPA & `/assets/` serving |
| **API / Ingress** | Apollo GraphQL Server | `server/bootstrap/apollo.ts`, `server/data.ts`, `server/typeDefs/` | `apollo-server-express` 2.9, GraphQL 15 | Merges 84 SDL/resolver modules (+ `universe/components`); serves `/graphql` HTTP & WS; intercepts mutations via `responseForOperation` |
| **API / Ingress** | Service Discovery | `server/bootstrap/broadcast.ts` | `bonjour` | Advertises `_http._tcp` service `Thorium` (with `txt.https` flag); auto-suffixes `Thorium (N)` on name conflict |
| **Domain Core** | `App` Singleton Store | `server/app.ts` | Node `EventEmitter`, `immer` | Holds 52 flat entity arrays, runtime settings, event dispatch pipeline, hydration (`merge`), and snapshot trimming |
| **Domain Core** | Domain Model Classes | `server/classes/` (132 files) | TypeScript / JavaScript | `Flight`, `Simulator`, `StationSet`, `Client`, `Mission`, `System` (29 subclasses + 5 `HeatMixin`), `Entity` (14 ECS components), `DMX*`, `Task`, `Trigger` |
| **Domain Core** | Events, Triggers, Tasks | `server/events/`, `server/triggers/`, `server/tasks/` | JS / TS, `fuse.js` | 749 `App.on` handlers, 23 trigger payload transformers, node-graph trigger evaluator, 23 task definition modules |
| **Domain Core** | Simulation Loops | `server/processes/` (30 files) | `setTimeout`, `immer` | Continuous ticks for heat, coolant, phasers, reactors, sensors, CRM, engines, ECS universe, tasks, viewscreens, and client pings |
| **Persistence** | Snapshot Store | `server/helpers/data-store.js`, `server/helpers/throttle.js` | `fs`, custom circular JSON | 30s throttled writes to `snapshot.json` (mode `0o600`), timestamped restore backups (keeps 10) |
| **Persistence** | Archive Importer/Exporter | `server/imports/` (35 files) | `yazl`, `yauzl`, `ncp` | Bundles/extracts `.misn`, `.aset`, and `.zip` packages containing JSON entities plus referenced media assets |
| **Integrations** | External Bridges | `server/classes/FirebaseManager.ts`, `server/events/googleSheets.js`, `server/helpers/graphqlClient.js`, `server/helpers/heap.js`, `server/events/motu.js` | `firebase-admin`, `googleapis`, `node-fetch`, `motu-control` | Optional Firestore sync, Google Sheets/Drive OAuth2, Space EdVentures reporting, opt-in analytics, MOTU LAN audio mixers |

---

## 4. Communication Protocols & Network Ingress/Egress

### Ingress (Listening Endpoints)

| Protocol | Port (Dev / Prod) | Path / Service | Auth / Protection | Notes |
|---|---|---|---|---|
| HTTP / HTTPS | `3001` / `4444` (env `PORT`, `HTTP_ONLY`) | `/graphql` | None (trusted LAN); CORS `*` | Introspection & GraphQL Playground always enabled; `clientId` & `core` headers optional |
| WS / WSS | `3001` / `4444` | `/graphql` | `connectionParams.clientId` | `subscriptions-transport-ws` with `reconnect: true` |
| HTTP / HTTPS | `3001` / `4444` | `POST /upload`, `/import*`, `GET /export*` | None; CORS `*` | `multer` temp files in `os.tmpdir()`; JSON body limit `20mb` |
| HTTP / HTTPS | `3001` / `4444` | `/assets/*`, `/*` (prod SPA) | None | Dev Vite proxy (`3000 -> 3001`) forwards `/assets`, `/export*`, `/import*`, `/upload` |
| HTTP | `80` (prod only, if `PORT === 443` & TLS) | `*` | None | 302 redirect to `https://<host><url>` |
| mDNS / UDP | `5353` | `_http._tcp` (`Thorium`) | None | Announces LAN presence with `txt: { https }` |
| HTTP (dev only) | `3000` | `/` | None | Vite dev server (client HMR) |

> **TLS Note**: In production (`NODE_ENV === "production"`), if `httpOnly` is `false`, `server/bootstrap/apollo.ts` loads `${paths.userData}/server.{key,cert}` with fallback to `${__dirname}/server.{key,cert}`. Electron pins that certificate in its `certificate-error` handler; however, Electron's `startApp.js` defaults `httpOnly` to `true` via `electron-settings`.

> **Port Fallback Note**: If `SERVER_PORT` raises `EADDRINUSE`, `apollo.ts` catches `uncaughtException` and retries port `4444`.

### Egress (Outbound Connections)

| Destination | Protocol | Trigger | Credential / Auth |
|---|---|---|---|
| `s3.amazonaws.com/thoriumsim/assets.zip` | HTTPS GET | First run when snapshot file is missing | Public (none) |
| `us-central1-space-edventures.cloudfunctions.net/api/graphql` | HTTPS POST | `Flight.submitSpaceEdventure()` & Space EdVentures lookups | `Bearer ${App.spaceEdventuresToken}` |
| `us-central1-thorium-sim.cloudfunctions.net/logEvent` | HTTPS POST | 60s batched flush when `App.doTrack === true` | Hardcoded `Bearer thorium-secret-key-062458` |
| `api.github.com/repos/thorium-sim/issue-uploads/contents/...` | HTTPS PUT | `Mutation.addIssueUpload` (issue tracker) | `process.env.GH_ISSUE_TOKEN` |
| Firebase / Firestore | HTTPS / gRPC | Optional; only if `${paths.userData}/firebase.json` exists | Service account JSON (`firebase.json`) |
| Google Sheets v4 & Drive v3 | HTTPS | Flight Director Google Sheets integration | OAuth2 (`GOOGLE_SHEETS_CLIENT_ID`, `SECRET`, `PROJECT_ID`, `App.googleSheetsTokens`) |
| MOTU Audio Mixers | LAN HTTP/TCP | Configured mixer IP addresses (`App.motus`) | None (LAN) |
| sACN / E1.31 Lighting | UDP `5568` (from client/Electron) | 20 Hz lighting worker on `dmxSet:*` client | None (LAN) |
| GitHub Releases | HTTPS | Electron `autoUpdater` | Public (none) |

---

## 5. Resilience, Security & Scalability Guarantees

### Resilience & Fault Tolerance
- **Process supervision**: Electron forks `build/server.js` via `utilityProcess.fork` and automatically restarts it up to **10 times** on unexpected exit. In production, `express.ts` installs a `process.on("uncaughtException")` logger and a no-op `setInterval(..., 2^31 - 1)` keepalive so stray errors do not terminate the bridge during a live flight.
- **Persistence & recovery**: `App.snapshot()` writes asynchronously with a 30s throttle; `Mutation.startFlight` captures a restore snapshot (`*-restore-<ts>.json`, retaining 10) for non-sandbox flights.
- **Known persistence risks**:
  - `server/helpers/data-store.js`'s `load(restore)` falls back to `-restore.json` (singular, non-timestamped) rather than the `-restore-<ts>.json` files written by `writeRestore()`, and does not guard `restore === true` against recursive calls if the fallback is also missing.
  - `writeRestore()` contains a sorting bug (`Number(a.slice(idx), endIdx)`) yielding `NaN`, so pruning beyond 10 files does not reliably retain the newest backups.
  - In development (`NODE_ENV !== "production"`), `App.handleEvent` does **not** auto-snapshot; developers must invoke `Mutation.snapshot` manually.
- **Client resilience**: WebSocket links auto-reconnect (`reconnect: true`). `useAutoReload` reloads idle kiosk clients once every 24 hours between midnight and 05:00 local time. Legacy event-dispatched mutations enforce a **500 ms** response timeout (`{ error: "fail", data: {} }`).

### Security Posture
- **Trust model**: Designed strictly for **isolated, trusted LANs** (school/museum simulator rooms). There is **no** server-side authentication, RBAC, or authorization separating `/client` from `/flight/:id/core` or `/config/*`. CORS is open (`*`), GraphQL introspection/playground are enabled in production, and file upload/import/export endpoints accept unauthenticated requests.
- **Electron hardening**: `forge.config.js` enables `asar: true`, `app.enableSandbox()`, `contextBridge` isolation, and Electron Fuses (`RunAsNode: false`, `EnableCookieEncryption: true`, `EnableNodeOptionsEnvironmentVariable: false`, `EnableNodeCliInspectArguments: false`, `EnableEmbeddedAsarIntegrityValidation: true`, `OnlyLoadAppFromAsar: true`).
- **File permissions**: `snapshot.json` is written with mode `0o0600`.
- **Observability & secrets**: Sentry (`@sentry/browser`) is currently **commented out** across the frontend; server-side Sentry is absent (logs go to `console.*`). Note that `server/helpers/heap.js` contains a hardcoded analytics bearer token, and `scripts/build-env.js` bundles `GOOGLE_SHEETS_*`, `ENGINE_API_KEY`, and `GH_ISSUE_TOKEN` into `build/.env` at build time.

### Scalability Constraints
- **Single-process vertical ceiling**: All state resides in a single Node.js process heap with an in-memory `PubSub` (`maxListeners = 250`). Horizontal scaling across multiple server instances is not supported.
- **Snapshot serialization cost**: `Store.writeFile()` runs `JSON.stringify` with 2-space indentation and a circular-reference replacer over the entire `App` object graph on the Node.js event loop (throttled to at most once per 30 s). Large numbers of historical flights, logs, or entities increase pause latency.
- **Tick & subscription fan-out**: High-frequency `setTimeout` loops (30 Hz) and broad GraphQL subscriptions (e.g., `simulatorsUpdate`, `clientChanged`) are suitable for typical bridge counts (1–30 stations, 1–5 concurrent simulators), not hundreds of concurrent rooms.
