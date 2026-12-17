# 04 - UML Class & Component Diagrams: Thorium Classic

> **Scope**: Static object-oriented model (`server/classes/`, 132 files) and physical/runtime component packaging across Electron, Vite/React, and Node.js.  
> **Note**: All domain classes in `server/classes/` use public fields/methods (no `private` TypeScript modifiers) and carry a `class: string` discriminator for polymorphic deserialization in `App.merge()`.

---

## 1. UML Class Diagram — Core Aggregates & Normalization

```text
+-----------------------------------+
|      EventEmitter (Node.js)       |
+-----------------+-----------------+
                  ^
                  | (extends)
+-----------------+----------------------------------------+
| Events (singleton: App)  [server/app.ts]                 |
+----------------------------------------------------------+
| + simulators: Simulator[]    + flights: Flight[]         |
| + stationSets: StationSet[]  + clients: Client[]         |
| + systems: System[]          + missions: Mission[]       |
| + entities: Entity[]         + tasks: Task[]             |
| + triggerGroups: Trigger[]   + dmxFixtures: DMXFixture[] |
| + (... 42 additional flat top-level array collections)   |
| + port: number               + httpOnly: boolean         |
| + version: number            + timestamp: number         |
| + firebaseManager: FirebaseManager                       |
+----------------------------------------------------------+
| + init(classes): void                                    |
| + merge(data, classes): void                             |
| + handleEvent(param, eventName, context): void           |
| + snapshot(): void                                       |
| + saveRestore(): void                                    |
| + trimSnapshot(): object                                 |
+---+---------------+----------------+----------------+----+
    | 1             | 1              | 1              | 1
    | o 0..*        | o 0..*         | o 0..*         | o 0..*
    v               v                v                v
+-----------------+ +--------------------+ +--------------------+ +------------------+
| Flight          | | Simulator          | | Client             | | Mission          |
+-----------------+ +--------------------+ +--------------------+ +------------------+
| + id: string    | | + id: string       | | + id: string       | | + id: string     |
| + name: string  | | + name: string     | | + flightId: string | | + name: string   |
| + running: bool | | + template: bool   | | + simulatorId: str | | + category: str  |
| + simulators:   | | + templateId: str  | | + station: string  | | + aux: boolean   |
|     string[]    | | + alertLevel: str  | | + loginState: str  | | + timeline:      |
| + clients: []   | | + layout: string   | | + connected: bool  | |    TimelineStep[]|
| + timeouts: []  | | + stationSet: str  | | + offlineState:str | | + extraReqs: obj |
|   (transient)   | | + stations:        | | + hypercard: str   | +------------------+
+-----------------+ |     Station[]      | | + training: bool   | | + update()       |
| + addSimulator()| | + mission: string  | | + soundPlayer:bool | | + addTimeline    |
| + stopFlight()  | | + ship: Ship       | | + keypad: Keypad   | |     Step()       |
| + pause/resume()| | + lighting:Lighting| | + scanner: Scanner | | + addTimeline    |
| + clearTimeouts | | + assets: Assets   | +--------------------+ |     StepItem()   |
| + submitSpace   | | + ambiance: Amb[]  | | + connect()        | +--------+---------+
|     Edventure() | | + timelines: TI[]  | | + disconnect()     |          | *
+-----------------+ +--------------------+ | + setFlight()      |          v 0..*
        |           | + get alertlevel() | | + setSimulator()   | +------------------+
        | ..> IDs   | + setAlertLevel()  | | + setStation()     | | TimelineStep     |
        +---------->| + setTimelineStep()| | + login() / logout | +------------------+
                    | + updateLighting() | | + reset(hardReset) | | + id, name, order|
                    | + crackClient()    | +---+------------+---+ | + timelineItems[]|
                    +--+--------+--------+     | *          | *   +--------+---------+
                       | *      | o            v 1          v 1            | *
                       |        | (by ID)  +--------+  +---------+         v 0..*
                       v 0..*   v 0..*     | Keypad |  | Scanner |+------------------+
             +-----------+  +------------+ +--------+  +---------+| TimelineItem     |
             | Station   |  | 26 Aspect  |                        +------------------+
             +-----------+  | Collections|                        | + event, args    |
             | + name    |  | (systems,  |                        | + delay, type    |
             | + cards[] |  | decks,     |                        | + repeatable     |
             | + widgets |  | rooms,     |                        +------------------+
             | + login   |  | crew, ...) |
             | + layout  |  +------------+
             +-----+-----+
                   | *
                   v 0..*
             +-----------+        +----------------------+
             | Card      |        | StationSet           |
             +-----------+        | [exportable]         |
             | + name    |        +----------------------+
             | + icon    |   *    | + id, name, crewCount|
             | + component|<------+ + simulatorId        |
             | + hidden  |        | + stations: Station[]|
             +-----------+        +----------------------+
```

> **Legend**: `<|--` / `^` inheritance, `*` composition (embedded in JSON), `o` aggregation (by foreign-key ID), `..>` dependency.

---

## 2. UML Class Diagram — Ship Systems & HeatMixin Hierarchy

```text
+-------------------------------------------------------------------+
| System  [server/classes/generic/index.ts]                         |
+-------------------------------------------------------------------+
| + id: string                    + class: string ("System")        |
| + simulatorId: string           + type: string                    |
| + name: string                  + storedDisplayName: string       |
| + upgradeName: string           + upgraded: boolean               |
| + upgradeMacros: Macro[]        + power: Power                    |
| + damage: Damage                + locations: string[] (room IDs)  |
| + requiredDamageSteps: DamageStep[]                               |
| + optionalDamageSteps: DamageStep[]                               |
| + damageTasks: DamageTask[]     + wing: "left" | "right"          |
| + stealthCompromised: boolean                                     |
+-------------------------------------------------------------------+
| + get stealthFactor(): number | null                              |
| + get/set displayName: string                                     |
| + setPower(level): void         + setPowerLevels(levels): void    |
| + break(report, destroyed): void + repair(): void                 |
| + generateDamageReport(stepCount=5): string                       |
| + upgrade(): void               + trainingMode(): void            |
+-------+-------------------------+-------------------+-------------+
        | *                       | *                 ^
        v 1                       v 1                 |
+--------------------+   +------------------+         |
| Damage             |   | <<interface>>    |         +--------------------+
+--------------------+   | Power            |         |                    |
| + damaged: boolean |   +------------------+         |                    |
| + report: string   |   | + power: number  |   +-----+-------------+  +---+----------------+
| + reportSteps: []  |   | + powerLevels:   |   | 29 Direct Sub-    |  | HeatMixin(System)  |
| + currentStep: num |   |     number[]     |   | classes:          |  | [heatMixin.js]     |
| + reactivationCode |   | + defaultLevel:  |   | - Shield, Sensors |  +--------------------+
| + destroyed: bool  |   |     number       |   | - Thruster, Nav   |  | + heat: number (0) |
+--------------------+   +------------------+   | - Torpedo, Probes |  | + heatRate: num(1) |
                                                | - Targeting, Crm  |  | + coolant: num (1) |
                                                | - Sickbay, Aegis  |  | + cooling: boolean |
                                                | - Exocomp, Thx    |  +--------------------+
                                                | - Transporters    |  | + setHeat(h)       |
                                                | - ComputerCore    |  | + setCoolant(c)    |
                                                | - Beam (in phaser)|  | + applyCoolant()   |
                                                | - (+15 others)    |  | + cool(state=true) |
                                                +-------------------+  +---------+----------+
                                                                                 ^
                                                                                 |
                                                +--------+---------+---------+---+------+---------+
                                                |        |         |         |          |         |
                                                v        v         v         v          v         |
                                            +-------+ +-------+ +-------+ +-------+ +---------+   |
                                            |Engine | |Phasers| |Railgun| |Reactor| |Transwarp|   |
                                            +-------+ +-------+ +-------+ +-------+ +---------+   |
```

---

## 3. UML Class Diagram — Automation, ECS Universe & DMX

```text
[Automation & Tasks]                  [Universal Sandbox ECS]          [DMX Lighting]

+-------------------+                 +-------------------------+      +------------------+
| Macro             |                 | Entity  [immerable]     |      | DMXSet           |
| [macro.js]        |                 | [universe/entity.ts]    |      | [exportable]     |
+-------------------+                 +-------------------------+      +------------------+
| + id, name        |                 | + id, templateId        |      | + id, name       |
| + actions:Action[]|                 | + flightId, interval    |      | + fixtureIds: [] |
+---------+---------+                 | + physical?             |      | + get fixtures() |
          ^                           | + appearance?           |      +--------+---------+
          |                           | + behavior?             |               | o
+---------+---------+                 | + identity?             |               v 0..*
| MacroButton       |                 | + location? (Coord/Quat)|      +------------------+
+-------------------+                 | + stage? / stageChild?  |      | DMXFixture       |
| + color, category |                 | + glow? / light?        |      +------------------+
+-------------------+                 | + template? / simulator?|      | + id, name       |
          ^                           | + enginesImpulse?       |      | + DMXDeviceId    |
          | *                         | + enginesWarp?          |      | + channel, mode  |
+---------+---------+                 | + thrusters?            |      | + tags[]         |
| MacroButtonConfig |                 +-------------------------+      | + get DMXDevice()|
+-------------------+                                                  +--------+---------+
| + buttons: MB[]   |                 +-------------------------+               | o
+-------------------+                 | Coordinates             |               v 1
                                      +------------+------------+      +------------------+
+-------------------+                              ^                   | DMXDevice        |
| Trigger           |                              |                   +------------------+
| [trigger.js]      |                 +------------+------------+      | + id, name       |
+-------------------+                 | Quaternion              |      | + channels: []   |
| + components      |                 +-------------------------+      +------------------+
| + connections     |
| + values, config  |                 +-------------------------+      +------------------+
+-------------------+                 | Task  [task.ts]         |      | DMXConfig        |
| + getTrigger      |                 +-------------------------+      | [exportable]     |
|   Actions(ev,args)|                 | + id, definition        |      +------------------+
+-------------------+                 | + simulatorId, station  |      | + config (1-5,p, |
                                      | + verified, dismissed   |      |   darken)        |
                                      | + macros[], preMacros[] |      | + actionStrength |
                                      | + instructions (frozen) |      +------------------+
                                      +-------------------------+
                                      | + verify(dismiss)       |
                                      | + requestVerify()       |
                                      +-------------------------+
```

---

## 4. UML Component Diagram — Physical Packaging & Runtime Dependencies

```text
+------------------------------------------------------------------------------+
|  <<artifact>> Thorium Desktop App (Electron Forge 7 / app.asar)              |
|                                                                              |
|  +------------------------------------+   +-------------------------------+  |
|  | <<component>> Electron Main        |   | <<component>> Native Unpacked |  |
|  | build/electron.js                  |-->| @serialport/bindings-cpp      |  |
|  | public/electron/helpers/*          |   | (plugin-auto-unpack-natives)  |  |
|  +---+--------------------+-----------+   +-------------------------------+  |
|      |                    |                                                  |
|      | contextBridge      | utilityProcess.fork                              |
|      v                    v                                                  |
|  +--------------------+  +------------------------------------------------+  |
|  | <<component>>      |  | <<component>> Node.js Server Bundle            |  |
|  | Renderer (Vite SPA)|  | build/server.js (esbuild --bundle)             |  |
|  | build/index.html   |  | + build/.env (scripts/build-env.js)            |  |
|  | + JS/CSS/SVG       |  |                                                |  |
|  | + updateLighting.js|  |  +----------------+  +----------------------+  |  |
|  +---------+----------+  |  | Express 4      |  | ApolloServer 2.9     |  |  |
|            |             |  | - /upload      |  | - /graphql (HTTP/WS) |  |  |
|            | HTTP/WS     |  | - /import/*    |  | - 100 typeDefs       |  |  |
|            +------------>|  | - /export/*    |  +----------+-----------+  |  |
|                          |  | - /assets/*    |             |              |  |
|                          |  +--------+-------+             v              |  |
|                          |           |          +----------------------+  |  |
|                          |           +--------->| App Core + Processes |  |  |
|                          |                      | + data-store.js      |  |  |
|                          |                      +----------+-----------+  |  |
|                          +---------------------------------|--------------+  |
+------------------------------------------------------------|-----------------+
                                                             | fs (read/write)
                                                             v
                                             +-------------------------------+
                                             | <<device>> Local Filesystem   |
                                             | ~/Documents/thorium/          |
                                             | - snapshot.json               |
                                             | - snapshot-restore-<ts>.json  |
                                             | - assets/                     |
                                             | - server.{key,cert}           |
                                             | - firebase.json (optional)    |
                                             +-------------------------------+
```
