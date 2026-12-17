# 06 - Data Flow Diagram (DFD) & Data Dictionary: Thorium Classic

> **Scope**: End-to-end data ingress, transformation, storage, and egress across Thorium Classic v4.7.0, including DFD Level 0 (Context), DFD Level 1 (Decomposition), persistence schema, and retention policies.

---

## 1. DFD Level 0 — Context Diagram

```text
+-------------------+                                    +-------------------+
| Crew Member       |                                    | Flight Director / |
| (Bridge Terminal) |                                    | Simulator Builder |
+----+---------+----+                                    +----+---------+----+
     |         ^                                              |         ^
     | (1)     | (2)                                          | (3)     | (4)
     | Inputs, | Station state,                               | Config, | Core state,
     | MIDI,   | Audio, Video,                                | Macros, | Feeds, ZIP
     | Login   | Alerts                                       | Uploads | Exports
     v         |                                              v         |
+------------------------------------------------------------------------------+
|                                                                              |
|                    (0.0) THORIUM CLASSIC SYSTEM                              |
|       (React/Vite SPA + Electron Shell + Node.js/Apollo/Express Core)        |
|                                                                              |
+----+---------+---------------+---------+---------------+---------+-----------+
     |         ^               |         ^               |         ^
     | (5)     | (6)           | (7)     | (8)           | (9)     | (10)
     | DMX-512 | MOTU mixer    | Flight  | Default       | Snap-   | Hydrated
     | frames, | state changes | logs,   | assets.zip,   | shots,  | state &
     | MOTU    |               | OAuth2, | Sheets/Drive, | Assets, | media
     | cmds    |               | Events  | Releases      | Backups | files
     v         |               v         |               v         |
+-------------------+   +---------------------+   +-----------------------+
| Local Hardware    |   | External SaaS /     |   | Local Disk Storage    |
| (DMX/sACN, USB,   |   | Cloud Services      |   | (~/Documents/thorium/ |
|  MOTU Audio)      |   | (S3, SpaceEd, FB,   |   |  or ./snapshots/)     |
|                   |   |  Google, GitHub)    |   |                       |
+-------------------+   +---------------------+   +-----------------------+
```

---

## 2. DFD Level 1 — Internal Decomposition Diagram

```text
+----------------+       +--------------------+       +--------------------+
| Crew / FD      |       | Builder (Browser)  |       | External Cloud     |
| Browser Client |       | Import/Export UI   |       | (S3/SpaceEd/FB/GH) |
+---+--------+---+       +----+----------+----+       +----+----------+----+
    |        ^                |          ^                 ^          |
    | GQL    | WS Subs        | Multipart| ZIP             | HTTPS    | assets.zip /
    | Mut/Qry| & Static       | Upload   | Stream          | JSON     | OAuth / API
    v        |                v          |                 |          v
+--------------------+   +--------------------+       +--------------------+
| (P1.0) API Ingress |   | (P5.0) Asset & ZIP |       | (P6.0) External    |
| Express + Apollo   |   | Archive Pipeline   |       | Integration Bridge |
| - headers:         |   | - multer (tmpdir)  |       | - heap.js (60s)    |
|   clientId, core   |   | - yazl / yauzl     |       | - graphqlClient.js |
| - responseForOp    |   | - ncp copy         |       | - FirebaseManager  |
+----+-----------+---+   +----+----------+----+       | - googleSheets.js  |
     |           ^            |          |            | - github uploads   |
     | Command   | Query      | Entities | Media      +---------+----------+
     v           | Results    v          v                      ^
+--------------------+   +--------------------+                 |
| (P2.0) Event,      |   [= D2 Assets Dir    =]                 | Telemetry /
| Trigger & Macro    |   [= userData/assets/ =]                 | Flight Data
| Dispatcher         |                                          |
| - App.handleEvent  |   +--------------------+                 |
| - handleTrigger    |-->| (P4.0) PubSub      |-----------------+
|   (fuse.js 0.2)    |   | Event Broker       |
| - triggerMacros    |   | (apollo PubSub,    |---> (WS Push to Clients)
|   (delayed timers) |   |  maxListeners:250) |
+----+---------------+   +--------------------+
     |                             ^
     | Mutate                      | Publish updates
     v                             |
[= D1 In-Memory App Store =]       |
[= 52 flat arrays, ~132   =]-------+
[= domain classes (immer) =]<------+
     ^           |                 |
     |           | Read/Write      |
     |           v                 |
     |   +--------------------+    |
     |   | (P3.0) Simulation  |----+
     |   | & Verification     |
     |   | - 23 setTimeout    |
     |   |   loops (30Hz..60s)|
     |   | - 10Hz ECS (immer) |
     |   | - 1Hz Task verifier|
     |   +--------------------+
     |
     | trimSnapshot() -> JSON.stringify (throttled 30s prod)
     | + saveRestore() on startFlight (keep 10)
     v
+--------------------+
| (P7.0) Persistence |-----> [= D3 Snapshot Files    =]
| Store (data-store) |<----- [= snapshot.json (0600) =]
| - Circular JSON    |       [= *-restore-<ts>.json  =]
| - Merge/Hydrate    |
+--------------------+

[Client-Side Local Stores & Show Control]
  [Client Browser] ---> [= D4 Browser Storage =] (localStorage: clientId, core layout,
        |                                         last_reload_timestamp; sessionStorage)
        +-------------> [= D5 Electron Store  =] (electron-settings: port, httpOnly, autostart)
        +-------------> (P8.0) DMX Worker (20Hz) ---> (sACN UDP / ENTTEC USB / WebUSB)
```

---

## 3. Data Dictionary & Datastore Specifications

### 3.1 Datastores

| ID | Datastore | Location | Format | Permissions / Encryption | Retention Policy |
|---|---|---|---|---|---|
| `D1` | In-Memory `App` Store | Node.js process heap (`server/app.ts`) | 52 JS arrays of typed class instances | Plaintext in RAM | Lifetime of server process; flushed to `D3` |
| `D2` | Assets Directory | `${userData}/assets` (prod) / `./assets/` (dev) | Raw binary/media files (audio, video, images, 3D `.obj`/`.svg`, PDF) | OS default; unencrypted | Indefinite until manually deleted |
| `D3` | Snapshot & Restore Files | `${userData}/snapshot.json` (prod) / `./snapshots/snapshot-dev.json` (dev) | UTF-8 JSON, 2-space indent, circular refs encoded as `"[Circular ~...]"` | Mode `0o0600`; **unencrypted at rest** | `snapshot.json` overwritten (30s throttle in prod); `*-restore-<ts>.json` prunes to 10 (see sorting quirk below) |
| `D4` | Browser Storage | Client `localStorage` / `sessionStorage` | JSON / strings | Browser origin; unencrypted | Indefinite (`localStorage`) / tab session (`sessionStorage`) |
| `D5` | Electron Settings | Electron `electron-settings` file | JSON | Electron `EnableCookieEncryption: true` fuse for cookies; settings unencrypted | Indefinite |
| `D6` | TLS & Secrets Files | `${userData}/server.{key,cert}`, `${userData}/firebase.json`, `build/.env` | PEM / JSON / dotenv | OS default; unencrypted | Indefinite (user-managed) |

> `userData` defaults to `~/Documents/thorium` and is overridable via `process.env.THORIUM_PATH`.

### 3.2 Core Entity Schema Definitions (Persisted in `D3`)

| Collection / Field | Discriminator `class` | Key Fields & Types | Relationships |
|---|---|---|---|
| `flights[]` | `"Flight"` | `id: UUID`, `name: string`, `date: timestamp`, `running: boolean`, `simulators: UUID[]`, `flightType: string`, `transmitted: boolean`, `badges[]`, `spaceEdventuresUsers[]`, `clients[]` | `timeouts` stripped on snapshot |
| `simulators[]` | `"Simulator"` | `id: UUID`, `name: string`, `template: boolean`, `templateId: UUID`, `alertLevel: "1"-"5"\|"p"`, `layout: string`, `stationSet: UUID`, `stations: Station[]`, `mission: UUID`, `currentTimelineStep: number`, `ship: Ship`, `lighting: Lighting`, `assets: Assets`, `ambiance: Ambiance[]` | Embedded `Station[] -> Card[]`; 26 external collections linked via `simulatorId` |
| `systems[]` | `"Engine"`, `"Reactor"`, `"Shield"`, etc. | `id: UUID`, `simulatorId: UUID`, `name: string`, `type: string`, `power: { power, powerLevels[], defaultLevel }`, `damage: { damaged, report, reportSteps[], currentStep, destroyed }`, `locations: UUID[]`, plus heat fields (`heat`, `heatRate`, `coolant`, `cooling`) for `HeatMixin` subclasses | Linked to `Simulator` (`simulatorId`) and `Room` (`locations`) |
| `clients[]` | `"Client"` | `id: string`, `clientLabel: string`, `flightId: UUID`, `simulatorId: UUID`, `station: string`, `loginName: string`, `loginState: "login"\|"logout"`, `connected: boolean`, `offlineState: string`, `hypercard: string`, `training: boolean`, `soundPlayer: boolean`, `keypad: Keypad`, `scanner: Scanner` | Linked to `Flight`, `Simulator`, `Station.name` |
| `missions[]` | `"Mission"` | `id: UUID`, `name: string`, `description: string`, `category: string`, `aux: boolean`, `timeline: TimelineStep[]` | Embedded `TimelineStep[] -> TimelineItem[]` |
| `entities[]` | `"Entity"` | `id: UUID`, `templateId: UUID`, `flightId: UUID\|"template"`, `interval: number`, plus up to 14 optional ECS components (`location`, `physical`, `appearance`, `stage`, `enginesImpulse`, `enginesWarp`, `thrusters`, etc.) | Hydrated via `componentRegistry` |
| `dmxDevices[]` / `dmxFixtures[]` / `dmxSets[]` / `dmxConfigs[]` | `"DMXDevice"`, etc. | `channels[]`, `DMXDeviceId`, `channel`, `mode: "active"\|"passive"`, `fixtureIds[]`, `config` (`"1"-"5"\|"p"\|"darken"`) | `DMXSet` & `DMXConfig` are `static exportable` |
| `motus[]` | Serialized as `string` (IP/address) | Rehydrated into `Motu` instances on `App.merge()` | Live LAN connection |
| Top-level scalars | N/A | `port`, `httpOnly`, `autoUpdate`, `doTrack`, `askedToTrack`, `thoriumId`, `spaceEdventuresToken`, `googleSheetsTokens`, `migrations: { assets, dmx }`, `version`, `timestamp`, `snapshotVersion` | Note: `spaceEdventuresToken` & `googleSheetsTokens` are stored in plaintext JSON |

### 3.3 Fields Stripped on Snapshot (`App.trimSnapshot()`)

- Root-level: `eventsToEmit`, `newEvents`, `replaying`, `_events`, `_maxListeners`, `domain`, `events`, `advancedTrainingProgress`.
- Per-flight: `timeouts` (Node.js timer handles).
- `motus`: reduced to `m.address` string array.
- Skipped during `App.merge()` hydration: `events`, `snapshotVersion`, `timestamp`, `version`, `mutations`, `_eventsCount`, `asset*`, `sounds`.

---

## 4. Transport Security & Known Data Integrity Quirks

- **Encryption in transit**:
  - Production LAN traffic supports HTTPS/WSS when `httpOnly === false` (using `${userData}/server.{key,cert}` or bundled `public/server.{key,cert}`). However, Electron defaults `httpOnly` to `true` via `electron-settings`, leaving LAN traffic as plain HTTP/WS unless toggled.
  - Outbound calls to S3, Space EdVentures, Firebase, Google APIs, GitHub, and Thorium Analytics use HTTPS.
  - Local DMX (sACN UDP) and MOTU mixer traffic are unencrypted on the LAN.
- **Known persistence quirks**:
  1. `Store.load(restore)` (`server/helpers/data-store.js`) looks for `<name>-restore.json` on `ENOENT`/`SyntaxError`, whereas `writeRestore()` writes `<name>-restore-<Date.now()>.json`. It also lacks a guard when `restore === true`, risking infinite recursion if the fallback file does not exist.
  2. `Store.writeRestore()` sorts existing backups with `Number(a.slice(idx), endIdx)` (passing `endIdx` to `Number` instead of `slice`), yielding `NaN` so pruning beyond 10 backups is non-deterministic.
  3. `TimelineInstance` (`server/classes/timelineInstance.ts`) generates a new `uuid.v4()` instead of preserving `params.id` on hydration.
  4. `addAspects()` (`server/typeDefs/flight.ts`) checks `aspect === "commandLines" || aspect === "triggers"` (plural), whereas `aspectList` uses `"commandLine"` and `"triggerGroups"`.
