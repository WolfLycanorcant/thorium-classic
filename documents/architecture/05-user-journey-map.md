# 05 - User Journey Map & State Machines: Thorium Classic

> **Scope**: Sequential routes, personas, UI state machines, special station overlays, and recovery flows from `src/containers/routes.tsx`, `src/containers/config.tsx`, `src/components/client/`, `src/components/layouts/cardRenderer.jsx`, and `src/components/core/`.

---

## 1. User Personas & Primary Jobs-To-Be-Done (JTBD)

| Persona | Entry Route | Primary Job-To-Be-Done |
|---|---|---|
| **Flight Director (FD)** | `/` -> `/flight/:flightId/core` | Author or pick a mission, launch a flight, assign stations, orchestrate narrative beats/triggers/macros, monitor crew feedback, and control lighting/sound in real time. |
| **Crew Member (Player)** | `/client` | Sit at a bridge terminal, log in, review optional training, and operate assigned station cards (105 views, 14 widgets) cooperatively to complete the mission. |
| **Simulator Administrator / Builder** | `/config/*` | Configure template simulators, station sets, missions, assets, tactical maps, DMX/MIDI hardware, task flows, software panels, and the 3D Universal Sandbox. |
| **Show-Control / Kiosk Node** | `/client` (special station) | Run unattended as `Viewscreen`, `Sound`, `dmxSet:*`, `keyboard:<uuid>`, `interface-id:<uuid>`, or `Blackout` without manual interaction (with 24h midnight–5am idle auto-reload). |

---

## 2. Flight Director & Admin Journey

```text
[Launch App: Electron Splash or Browser]
                 |
                 +---> (Electron only) <Autostart configured?>
                 |       |-- "server" -> fork server -> open /
                 |       |-- URL      -> load saved URL
                 |       \-- No       -> Bonjour LAN scan / Start Server button
                 v
          [/  Welcome]  (SideNav visible, TrainingContextProvider)
                 |
     +-----------+-----------------------------+-----------------------+
     |                                         |                       |
     v                                         v                       v
[/config/*  Config Suite]               [/flight  FlightConfig]  [/releases]
  |                                            |
  |-- assetConfig, mission/:id/*               v
  |-- simulator/:id/*                   [Create or Select Flight]
  |-- sandbox (/:stageId)                 - Pick template Simulator(s)
  |-- entityTemplates, tacticals          - Pick StationSet & Mission
  |-- sets/:id/... (client mappings)      - Mutation.startFlight
  |-- panels, interfaces, keyboard             |
  |-- macros, macroButtons, triggers           v
  |-- commandLine, tasks/*, survey      [/flight/:flightId  ClientsLobby]
  |-- hacker, records, midi               - Assign connected clients
  |-- dmx/{devices,sets,configs}            to Simulator & Station
  |-- flightSets, settings, debug         - Apply saved Client Set
  \-- (export/import ZIP archives)             |
                                               v
                                        [/flight/:flightId/core]
                                          (SideNav hidden, fullscreen)
                                               |
                                               v
                                        <Flight exists?>
                                         /            \
                                       No              Yes (or id === "c")
                                       /                \
                                      v                  v
                               [Redirect /]    [CoreComponents Workspace]
                                                 - Menubar + Sidebar + Hotkeys
                                                 - 7 Core Layouts (default: Next)
                                                 - React Mosaic (persisted in
                                                   localStorage.thorium_core*)
                                                 - 93 Core Control Panels
                                                 - Alerts, Speech, Notifications
                                                 - Fire timeline/macros/actions
                                                       |
                                                       v
                                               [End / Pause / Stop Flight]
                                                 - Optional Space EdVentures
                                                   submission
```

---

## 3. Crew Station (`/client`) State Machine & Precedence

```text
[Open /client]
      |
      v
[initializeClient() -> getClientId()]
  - Electron: hostname + window_number
  - Browser: localStorage/sessionStorage + BroadcastChannel("thorium_clientCount")
  - Fallback: 3 random words
      |
      v
[registerClient mutation + subscribe(clientChanged, clientPing)]
      |
      v
<Assigned flight + simulator + station?>
   /                                 \
 No                                   Yes
 /                                     \
v                                       v
[Credits / Standby Screen]      [simulatorData.tsx -> client.tsx]
  - Can rename clientId           - Subscribe simulatorsUpdate
    (disconnect -> reconnect      - Mount SoundController + Caching
     -> reload)                   - Non-excluded station:
                                      * play /sciences.ogg (after 1s)
                                      * loop station.ambiance
                                      * prod: requestFullscreen() & block
                                        Ctrl/Cmd+Q/W/S/I/F, Escape
                                        |
                                        v
                                [CardFrame (Card.tsx)]
                                  - Mount ActionsMixin (flash, spark, reload,
                                    speak, Electron shutdown/restart/sleep/quit)
                                  - Optional .cracked-screen overlay
                                  - Reset listener + Alerts
                                        |
                                        v
                                <Special Station Name?>
                                  |-- "keyboard:<uuid>"     -> [Keyboard]
                                  |-- "interface-id:<uuid>" -> [InterfaceCard]
                                  |-- "dmxSet:*"            -> [Lighting (20Hz Worker)]
                                  |-- "Sound"               -> [SoundPlayer (Ambiance)]
                                  |-- "Blackout" or         -> [Blackout Overlay]
                                  |   offline==="blackout"     (z-index: 10000)
                                  \-- Normal Station
                                        |
                                        v
                                [Resolve Theme Layout]
                                  station.layout || simulator.layout || "LayoutCorners"
                                  (12 layouts; <layout>Viewscreen for Viewscreen)
                                        |
                                        v
                                [CardRenderer (cardRenderer.jsx) Precedence]
                                  1. loginState==="logout" && station.login===false
                                       ---> [Login Card]
                                  2. offlineState set?
                                       |-- "spaceEdventuresToken" -> [SpaceEdventuresToken]
                                       \-- offline/power/lockdown/maintenance/
                                           soviet/movie/blackout  -> [Offline Card]
                                  3. hypercard set & in Views?
                                       ---> [Hypercard View (overrides all cards)]
                                  4. UUID card component?
                                       |-- "interface-id:..."   -> [Views.Interface]
                                       \-- "software-panel-..." -> [Views.SoftwarePanels]
                                  5. Active station card (from station.cards[])
                                       |-- assigned away? -> [CardAssigned + Restore]
                                       \-- normal         -> [Lazy View / Widget]
                                        |
                                        v
                                <Training Overlay?>
                                  |-- station.advancedTraining.enabled
                                  |     -> wrap in [AdvancedTrainingBorder]
                                  |-- simulator.training && station.training &&
                                  |   client.training && isMedia(...)
                                  |     -> [TrainingPlayer (/assets...)]
                                  |        (close -> clientSetTraining(false))
                                  \-- none -> [Active Gameplay]
```

---

## 4. Complete Route Table

| Route | Component | Layout / Wrapper | Notes |
|---|---|---|---|
| `/client` | `Client` (`src/components/client`) | Fullscreen kiosk | Crew station or special show-control node |
| `/` | `Welcome` | `FlightDirectorContainer` + `SideNav` | Landing page, flight list, quick actions |
| `/flight` | `FlightConfig` | `FlightDirectorContainer` + `SideNav` | Create new flight |
| `/flight/:flightId` | `ClientsLobby` | `FlightDirectorContainer` + `SideNav` | Assign clients to stations before/during flight |
| `/flight/:flightId/core` | `FlightDirector` (`src/components/core`) | `FlightDirectorContainer` (no `SideNav`) | Live multi-panel director console |
| `/releases` | `Releases` | `FlightDirectorContainer` + `SideNav` | Release notes |
| `/config/*` | `Config` (`src/containers/config.tsx`) | `FlightDirectorContainer` + `SideNav` | 26 editor routes (incl. nested `mission/:id/*`, `simulator/:id/*`, `tasks/*`, `dmx/*`, `flightSets/*`) |
| `*` | `NoMatch` | `FlightDirectorContainer` + `SideNav` | 404 fallback |

---

## 5. Friction Points, Empty States & Error Recovery

- **First-run empty state**: On initial launch with no `snapshot.json`, `server/bootstrap/init.ts` seeds a ~13.6k-line default Voyager simulator and downloads `assets.zip` from S3. If offline during the first run, media assets will fail to download and must be imported later via `/config/assetConfig`.
- **Unassigned client state**: Clients without a `flight`, `simulator`, or `station` remain on `<Credits />` showing their `clientId` so the Flight Director can map them in `ClientsLobby` or `/config/sets`.
- **Unregistered `/test/*` route**: `/config/debug` (`DebugList.jsx`) links to `/test/${viewName}`, but `/test/*` is not registered in `src/containers/routes.tsx` (falls through to `NoMatch`).
- **Auto-recovery & reload**: WebSocket disconnects auto-reconnect (`reconnect: true`). Flight Directors can force-reload any client via `actionsUpdate` (`reload`). Unattended kiosks self-reload via `useAutoReload` when idle for >= 24 hours between midnight and 05:00 local time.
- **No access guard between routes**: Navigating from `/client` to `/` or `/flight/:id/core` is unobstructed at the network/router layer; kiosks rely on Electron fullscreen and blocked keyboard shortcuts (`Ctrl/Cmd + Q/W/S/I/F`, `Escape`) in production.
