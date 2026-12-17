# 02 - Application Portfolio & Integration Map: Thorium Classic

> **Scope**: Complete catalog of internal bounded contexts, frontend feature modules, desktop/hardware utilities, CLI/build scripts, and 3rd-party external integrations in `thorium-classic` v4.7.0.

---

## 1. ASCII Portfolio & Integration Map

```text
+------------------------------------------------------------------------------+
|                  THORIUM CLASSIC APPLICATION PORTFOLIO                       |
+------------------------------------------------------------------------------+
|                                                                              |
|  [A. CLIENT RUNTIME & UI]               [B. FLIGHT DIRECTOR & AUTHORING]     |
|  +----------------------------------+   +---------------------------------+  |
|  | Crew Station Shell (/client)     |   | Live Flight Core                |  |
|  |  - 12 Station Layouts (Themes)   |   |  - 7 Core Layouts               |  |
|  |  - 105 View Cards / 14 Widgets   |   |  - 93 Core Control Panels       |  |
|  |  - 34 Viewscreen Sub-views       |   |  - Hotkeys, Sidebar, Menubar    |  |
|  |  - WebAudio SoundPlayer          |   |                                 |  |
|  |  - Training / Login / Offline    |   | Configuration Suite (/config/*) |  |
|  |  - Universal Sandbox (3D)        |   |  - 24 Editor Modules            |  |
|  |  - Web MIDI & WebUSB DMX         |   |  - Mission / Simulator / DMX    |  |
|  +----------------+-----------------+   +----------------+----------------+  |
|                   |                                      |                   |
|                   +------------------+-------------------+                   |
|                                      | GraphQL (HTTP/WS) + REST (/upload,zip)|
|                                      v                                       |
|  [C. CORE SIMULATION MONOLITH (server/)]                                     |
|  +------------------------------------------------------------------------+  |
|  | Flight & Simulator  | Ship Systems (32)   | Missions, Timelines &      |  |
|  | Orchestration       | & Damage Engine     | Automation (Macros/Triggers|  |
|  +---------------------+---------------------+----------------------------+  |
|  | Crew, Deck, Room,   | Tasks, Objectives   | Comms, Sensors, Tactical   |  |
|  | Inventory & Medical | & Survey Engine     | Maps & Library / Records   |  |
|  +---------------------+---------------------+----------------------------+  |
|  | Universal Sandbox   | DMX / MIDI / Panels | Asset & Archive Pipeline   |  |
|  | ECS (14 Components) | & Hardware Models   | (35 import/export modules) |  |
|  +----------+----------+---------------------+--------------+-------------+  |
|             |                                               |                |
|  [D. LOCAL UTILITIES & BUILD]                   [E. ELECTRON HOST SHELL]     |
|  +----------------------------------+           +-------------------------+  |
|  | - scripts/ (9 build/CI helpers)  |           | - utilityProcess runner |  |
|  | - vite.config.mts (Vite/Vitest)  |           | - Multi-window kiosk    |  |
|  | - forge.config.js (packaging)    |           | - Bonjour discovery     |  |
|  | - codegen.yml (GraphQL types)    |           | - sACN (e131) & FTDI    |  |
|  | - .github/workflows (2 CI jobs)  |           | - Auto-updater          |  |
|  +----------------------------------+           +------------+------------+  |
+----------------------|---------------------------------------|---------------+
                       | (Build/CI & Outbound HTTPS)           | (LAN / USB)
  === INTEGRATION & CREDENTIAL BOUNDARY =======================|=============
                       |                                       |
      +----------------+----------------+                      v
      |                                 |         +-------------------------+
      v                                 v         | LOCAL HARDWARE DEVICES  |
+---------------------------+ +-----------------+ | (No credentials)        |
| SERVER-CREDENTIALED SaaS  | | CLIENT / PUBLIC | | - sACN DMX Nodes (UDP)  |
| - Space EdVentures API    | | - AWS S3 Assets | | - ENTTEC USB DMX Pro    |
|   [App.spaceEdventures    | |   (public zip)  | | - MOTU Audio Mixers     |
|    Token]                 | | - GitHub Rel.   | |   (LAN IP, from server) |
| - Firebase / Firestore    | |   (public)      | | - MIDI Boards           |
|   [firebase.json file]    | | - Sentry (OFF)  | |   (X-Touch / BCF2000)   |
| - Google Sheets & Drive   | |   [DSN disabled]| +-------------------------+
|   [OAuth2 env + tokens]   | +-----------------+
| - GitHub Issue Uploads    |
|   [GH_ISSUE_TOKEN env]    | +---------------------------------------------+
| - Thorium Analytics Fn    | | CI / RELEASE CREDENTIALS (.github/workflows)|
|   [Hardcoded Bearer +     | | - CERTIFICATE_OSX_P12 (macOS codesign)      |
|    App.doTrack opt-in]    | | - APPLE_API_KEY / _ID / _ISSUER (notarize)  |
+---------------------------+ +---------------------------------------------+
```

---

## 2. Internal Modules & Bounded Contexts

### 2.1 Backend Bounded Contexts (`server/`)

| Bounded Context | Key Classes (`server/classes/`) | Events / TypeDefs / Processes | Core Responsibility |
|---|---|---|---|
| **Flight & Session Lifecycle** | `Flight`, `Client`, `Keypad`, `Scanner`, `Set`, `SetClient`, `CoreLayout` | `typeDefs/flight.ts`, `events/clients.ts`, `events/set.js`, `processes/clientPing.js` | Creating/pausing/stopping flights, cloning template simulators, assigning clients to stations, saved client sets, ping/heartbeat |
| **Simulator & Station Structure** | `Simulator`, `Ship`, `SimulatorAssets`, `SimulatorSoundEffects`, `Lighting`, `Ambiance`, `StationSet`, `Station`, `Card` | `events/simulator.ts`, `events/stationSet.ts`, `typeDefs/simulator.ts` | Ship metadata, alert levels (`1–5`, `p`), station sets & card lists, ship-wide flags (clamps, ramps, airlock, legs, radiation, helium, self-destruct) |
| **Ship Systems & Engineering** | `System`, `Damage`, `Power`, `HeatMixin`, `Engine`, `Reactor`, `Coolant`, `Phasers`, `Beam`, `Torpedo`, `Railgun`, `Shield`, `Thruster`, `Transwarp`, `JumpDrive`, `Navigation`, `Transporters`, `TractorBeam`, `Docking`, `HullPlating`, `StealthField`, `SubspaceField`, `SignalJammer`, `Countermeasure`, `Aegis`, `Exocomp`, `Probes`, `Sensors`, `Targeting`, `InternalComm`, `ShortRangeComm`, `LongRangeComm`, `Sickbay`, `ComputerCore`, `Thx`, `Crm`, `AdvancedNavigationAndAstrometrics` | `events/engines.js`, `events/reactor.ts`, `events/sensors.ts`, `processes/{coolant,phasers,engines,reactor,thrusters,engineVelocity,exocomps,jumpDrive,aegis,countermeasures,helium,selfDestruct,advanced-nav,crm}.*`, `generic/damageReports/` (16 step generators) | Power distribution, heat/coolant dynamics, weapons, propulsion, shields, sensors, stealth, procedural & step-based damage reports |
| **Ship Interior & Personnel** | `Deck`, `Room`, `InventoryItem`, `Environment`, `Crew`, `Team`, `Isochip`, `Fabrication` | `processes/crew.js`, `processes/fabrication.ts` | Decks/rooms layout, room-level atmosphere/environment, inventory quantities per room/crew, officer/damage/security/medical teams, isochips, fabrication queue |
| **Narrative, Missions & Timelines** | `Mission`, `TimelineStep`, `TimelineItem`, `TimelineInstance`, `FlightSet` | `events/timeline.js`, `typeDefs/mission.ts`, `imports/missions/` | Primary and auxiliary mission scripts, ordered timeline steps/items, per-simulator mission overrides (`missionConfigs`), flight sets |
| **Automation, Macros & Triggers** | `Macro`, `MacroButton`, `MacroButtonConfig`, `Action`, `Trigger`, `CommandLine` | `events/eventMacro.js`, `events/simulator.ts` (`triggerMacros`), `triggers/` (24 files), `helpers/handleTrigger.js` | Delayed macro action chains, visual node-graph trigger groups (with `fuse.js` fuzzy matching), custom command-line parser |
| **Tasks, Training & Surveys** | `Task`, `TaskTemplate`, `TaskReport`, `TaskFlow`, `Objective`, `SurveyForm`, `AdvancedTraining`, `AdvancedTrainingProgress`, `TrainingPrerequisites` | `tasks/` (27 files), `processes/tasks.js` (1 Hz) | Automated task generation, station assignment, 1 Hz verification, task flows, mission objectives, post-flight surveys, advanced training progression |
| **Comms, Maps, Records & Media** | `CoreFeed`, `Message`, `OfficerLog`, `Record`, `RecordSnippet`, `Library`, `Document`, `Viewscreen`, `TacticalMap`, `SensorContact`, `Sound`, `RemoteAccess` | `events/coreFeed.js`, `processes/sensorContacts.js`, `processes/tacticalMapMove.js`, `processes/viewscreens.js` | Internal/LR/SR comms, Flight Director core feed, officer logs, bridge records, library encyclopedia, 2D tactical maps, main viewscreen, audio playback |
| **Universal Sandbox (ECS)** | `Entity`, `componentRegistry`, 14 components (`appearance`, `behavior`, `enginesImpulse`, `enginesWarp`, `glow`, `identity`, `light`, `location`, `physical`, `simulator`, `stage`, `stageChild`, `template`, `thrusters`) | `typeDefs/universe/` (16 files), `processes/systems/` (6 files, 10 Hz) | 3D spatial universe entities, stage hierarchy, impulse/warp propulsion, behavior, template spawning |
| **Show Control & Hardware Models** | `DMXDevice`, `DMXFixture`, `DMXSet`, `DMXConfig`, `Interface`, `Keyboard`, `Midi`, `SoftwarePanels`, `HackingPreset` | `typeDefs/dmx.ts`, `events/motu.js`, `bootstrap/postmigration.ts` | Lighting fixture/set/config definitions, custom touch interfaces, keyboard macro mappings, MIDI board mappings, software panels, MOTU mixer addresses |
| **Persistence & Archives** | `Events` (`server/app.ts`) | `helpers/data-store.js`, `helpers/defaultSnapshot.js`, `imports/` (35 files), `bootstrap/{init,postmigration,cleanup}.ts` | Snapshot hydration/serialization, restore backups, default Voyager seed, ZIP import/export for 10 explicit + 6 generic exportable entity types |

### 2.2 Frontend Modules (`src/`)

| Area | Path | Count / Key Contents |
|---|---|---|
| **Station Layouts** | `src/components/layouts/` | 12 themes (`LayoutBlack`, `LayoutCautionTape`, `LayoutClear`, `LayoutCorners`, `LayoutEpsilon`, `LayoutGlass`, `LayoutJr`, `LayoutLine`, `LayoutOdyssey`, `LayoutPhoenix`, `LayoutRough`, `LayoutShipStation`) + `cardRenderer.jsx` |
| **Views / Widgets / Cores** | `src/components/views/` | 118 subdirectories (1,101 files); `index.ts` exports **105** `Views`, **14** `Widgets`, and **93** `Cores` via 203 `React.lazy` imports |
| **Viewscreens** | `src/components/viewscreens/` | 34 subdirectories (96 files) rendered on the `Viewscreen` station |
| **Core Shell** | `src/components/core/` | 7 layouts (`Next`, `Dynamic`, `Viewscreen`, `TacticalMaps`, `Panels`, `Systems`, `Stations`), `menubar/`, `sidebar.jsx`, `hotkey.jsx` |
| **Client Runtime** | `src/components/client/` | 28 files: registration, `simulatorData.tsx`, `Card.tsx`, `soundController.tsx`, `soundPlayer.tsx`, `lighting.tsx`, `useDMXConfiguration.ts`, `caching.tsx`, `credits.tsx` |
| **Macro Editors & Print** | `src/components/macros/`, `macrosPrint/` | 86 macro editor UIs + 29 printable macro renderers |
| **Training UI** | `src/components/training/` | 15 files (`AdvancedTrainingBorder`, advanced training widgets) |
| **Admin** | `src/components/admin/` | `IssueTracker.jsx` (uploads screenshots/logs to GitHub via `addIssueUpload`) |
| **FD Containers** | `src/containers/FlightDirector/` | 24 subdirectories (`Welcome`, `FlightConfig`, `ClientsLobby`, `MissionConfig`, `SimulatorConfig`, `Universe`, `DMX`, `Midi`, `SetConfig`, `SoftwarePanels`, `Interfaces`, `Keyboards`, `Macros`, `MacroButtons`, `Triggers`, `CommandLineConfig`, `TaskTemplates`, `SurveyConfig`, `Records`, `Hacking`, `FlightSets`, `EntityTemplate`, `Clients`, `AdvancedTrainingDashboard`) + `AssetConfig.tsx`, `Settings.jsx`, `releases.jsx` |
| **Helpers & Hooks** | `src/helpers/` | `graphqlClient.jsx`, `getClientId.jsx`, `clockSync.ts`, `pubsub.ts`, `midi.jsx`, `sentry.jsx` (disabled), `generateDMXUniverse.ts`, `hooks/useUSBDMX.ts`, `hooks/usePatchedSubscriptions.ts`, `triggerLocalMacros.ts`, `errorBoundary.jsx` |
| **Generated Code** | `src/generated/graphql.tsx`, `src/schema.graphql` | Auto-generated TypeScript types & React Apollo hooks (`graphql-codegen`) + printed SDL from dev server |

---

## 3. 3rd-Party Integrations & External APIs

| Integration | SDK / Library | Side | Purpose | Credential / Isolation |
|---|---|---|---|---|
| **AWS S3 (Thorium Assets)** | `node-fetch` / `download()` | Server (`bootstrap/init.ts`) | Downloads `https://s3.amazonaws.com/thoriumsim/assets.zip` on first startup when no snapshot exists | Public bucket; no credentials |
| **Space EdVentures** | `graphql-request`-style `GraphQLClient` (`server/helpers/graphqlClient.js`) | Server | Submits completed flights, officer badges, and user associations to `space-edventures.cloudfunctions.net/api/graphql` | `App.spaceEdventuresToken` (persisted in `snapshot.json`, sent as `Bearer`) |
| **Firebase / Firestore** | `firebase-admin` `^12.7.0` | Server (`server/classes/FirebaseManager.ts`) | Optional sync of simulators, users, events, awards, and logs | `${paths.userData}/firebase.json` service account (outside snapshot & repo) |
| **Google Sheets & Drive** | `googleapis` `^51.0.0` | Server (`server/events/googleSheets.js`) | OAuth2-authenticated read/search of Sheets v4 and Drive v3 metadata | `GOOGLE_SHEETS_CLIENT_ID`, `GOOGLE_SHEETS_PROJECT_ID`, `GOOGLE_SHEETS_SECRET` (env) + `App.googleSheetsTokens` (in snapshot) |
| **Thorium Analytics** | `node-fetch` (`server/helpers/heap.js`) | Server | Opt-in (`App.doTrack`) event telemetry flushed every 60s to `thorium-sim.cloudfunctions.net/logEvent` (dev: `localhost:5000`) | Hardcoded `Bearer thorium-secret-key-062458`; filters noisy/sensitive events |
| **GitHub Contents API** | `node-fetch` (`server/typeDefs/thorium.ts`) | Server | `addIssueUpload` mutation pushes diagnostic files to `thorium-sim/issue-uploads` | `GH_ISSUE_TOKEN` env var (written to `build/.env` by `scripts/build-env.js`) |
| **GitHub Releases** | `electron-updater` `^4.2.0` | Electron main | Checks and downloads prerelease/release desktop builds | Public repo (`thorium-sim/thorium`) |
| **MOTU Audio Mixers** | `motu-control` `1.0.4` | Server (`app.ts`, `events/motu.js`) | Bidirectional control of networked MOTU mixers (`motu.on("changed")` -> `motuChange`) | LAN IP/address stored in `App.motus`; no auth |
| **sACN / E1.31 Lighting** | `e131` `^1.1.3` | Electron main (`dmx.js`) | Sends 512-channel DMX frames over UDP LAN | None (LAN) |
| **ENTTEC USB DMX Pro** | `serialport` `^13.0.0` / WebUSB | Electron main or Browser | Sends framed 512-channel DMX (`0x7e`/`0x06`/`0xe7`) to FTDI `0403:6001` | Local USB permission |
| **MIDI Controllers** | Web MIDI API + `midimessage` | Browser (`src/helpers/midi.jsx`) | 10 Hz throttled input/output for physical consoles (`xTouchMini`, `BCF2000`) | Browser Web MIDI permission (`sysex: true`) |
| **Sentry** | `@sentry/browser` `^5.7.1`, `sentry-files` | Frontend (disabled) | Error reporting & sourcemap upload (`scripts/sentryFiles.js`, legacy CRA path `build/static/js/*`) | **Disabled** (imports & `captureException` commented out; `@sentry/node` in `package.json` is unused in `server/`) |

---

## 4. Internal Utilities, CLI Scripts & Build/CI Tooling

### `scripts/` (9 Files)

| Script | Invoked By | Purpose | Status |
|---|---|---|---|
| `scripts/apollo-codegen.js` | `codegen.yml` (`npm run generate:graphql`) | Custom GraphQL Codegen `ReactApolloVisitor` plugin generating hooks in `src/generated/graphql.tsx` | Active |
| `scripts/build-env.js` | `npm run build:env` | Writes `ENGINE_API_KEY`, `GOOGLE_SHEETS_*`, `GH_ISSUE_TOKEN` from `process.env` into `./build/.env` | Active |
| `scripts/bumpVersion.js` | `semantic-release` (`npm run bump`) | Updates `package.json` `version` and formats via Prettier | Active |
| `scripts/add-osx-cert.sh` | `.github/workflows/deploy.yml` | Decodes base64 `CERTIFICATE_OSX_P12` into a temporary macOS `build.keychain` | Active (CI) |
| `scripts/getNeededPackages.js` | Manual maintenance | Walks `package-lock.json` to compute transitive dependency allowlist for `forge.config.js` | Utility |
| `scripts/deploy.sh` | Manual release | Keepalive bell loop + `npx semantic-release` | Legacy/Manual |
| `scripts/after-pack.js` | `electron-builder` | Legacy MIT-licensed after-pack hook | Legacy |
| `scripts/notarize.js` | `electron-builder` | Legacy `electron-notarize` hook (`us.fyreworks.thorium`) | Legacy (replaced by Forge `osxNotarize`) |
| `scripts/sentryFiles.js` | Manual / old CI | Uploads `build/static/js/*` sourcemaps to Sentry | Legacy (CRA path) |

### Key NPM Scripts & CI Workflows

- **Development**: `npm start` (parallel `vite` on `:3000` + `ts-node-dev server/index.ts` on `:3001`), `npm run start:electron` (adds `electron-forge start`).
- **Build**: `npm run build` (`vite build` -> `build/`, `esbuild` bundle `server/index.ts` -> `build/server.js`, `build-env.js`, copy `package.json`).
- **Packaging**: `npm run package` / `make` / `publish` (Electron Forge 7: Squirrel Windows, ZIP macOS, DEB/RPM Linux; rebuilds `@serialport/bindings-cpp`).
- **Quality & Validation**: `npm run typecheck` (parallel client + server `tsc --noEmit`), `npm run lint` (`eslint .`), `npm run stylelint`, `npm run test:plain` (`vitest run` with `happy-dom`; 27 test files: 7 client, 20 server), `npm run validate`.
- **CI (`.github/workflows/`)**:
  - `test.yml` (on `push`, `ubuntu-latest`, Node 22): installs `libudev-dev`, `npm i --force` + `@rollup/rollup-linux-x64-gnu`, runs `typecheck`, `lint`, `test:plain`.
  - `deploy.yml` (on `push` to `main`): runs `semantic-release` (bumping version + building), uploads `build` artifact, then publishes Electron Forge binaries across `macos-latest` (`x64`, `arm64`) and `windows-latest` (`x64`). Opens `action-tmate` on failure.
