# 03 - Call Graph & Execution Traces: Thorium Classic

> **Scope**: Technical execution traces for the four critical runtime paths in `thorium-classic`: server bootstrap, GraphQL mutation & dual-dispatch lifecycle (including triggers and macros), flight creation (`startFlight`) with template cloning, and real-time simulation/DMX loops.

---

## 1. Critical Path A: Server Bootstrap Sequence

Entry point: `server/index.ts` (invoked directly via `ts-node-dev` in dev, or forked as `build/server.js` via Electron `utilityProcess.fork` in `public/electron/helpers/bootstrap.js`).

```text
[Electron: public/electron.js] (optional desktop host)
  |
  +---> (startApp.js)
          |---> app.enableSandbox()
          |---> load ~/Documents/thorium/server.cert (or public/server.cert)
          |---> multiWindow.addWindow({ main: true })
          +---> IPC "startServer" -> (bootstrap.js)
                  |---> utilityProcess.fork("build/server.js", { FORK: 1, PORT, HTTP_ONLY })
                  |       \-- on close -> auto-restart (up to 10 retries)
                  v
[Node.js: server/index.ts] (Sequential Promise Chain)
  |
  +---> 1. init() [server/bootstrap/init.ts]
  |       |---> dotenv.config({ path: "../../.env" })
  |       |---> suppress Apollo requireResolversForResolveType warning
  |       |---> mkdirp(snapshotDir) & mkdirp(assetDir)
  |       \---> <snapshot file missing?>
  |               |-- Yes -> write getDefaultSnapshot() (~13.6k-line Voyager seed)
  |               |          \---> download("s3.amazonaws.com/thoriumsim/assets.zip")
  |               |                  \---> importAssets(tmp/assets.aset) -> fs.unlink()
  |               \-- No  -> continue
  |
  +---> 2. App.init(Classes) [server/app.ts]
  |       |---> store = new Store({ path, debounce: 30000 }) [helpers/data-store.js]
  |       |---> this.merge(store.data, Classes)
  |       |       |---> hydrate each array item via new Classes[obj.class](obj)
  |       |       \---> hydrate motus -> new Motu(addr)
  |       |               \---> motu.on("changed") -> App.handleEvent(motu, "motuChange")
  |       |---> if (!this.doTrack) stub heap
  |       |---> heap.track("thorium-started", ...)
  |       |---> apply process.env.PORT & process.env.HTTP_ONLY overrides
  |       \---> [Async] fs.readFile("${userData}/firebase.json")
  |               \-- if present -> this.firebaseManager = new FirebaseManager(cfg)
  |
  +---> 3. broadcast(App.port, App.httpOnly) [server/bootstrap/broadcast.ts]
  |       \---> bonjour({ reuseAddr: true }).publish({ name: "Thorium", type: "http", port })
  |               \-- on error -> retry "Thorium (1)", "Thorium (2)", ...
  |
  +---> 4. express() [server/bootstrap/express.ts]
  |       |---> bodyParser.json({ limit: "20mb" }), cors(), multer({ dest: tmpdir })
  |       |---> mount POST /upload -> uploadAsset()
  |       |---> mount 9 explicit GET /export* + /exportLibrary/:simId(/:entryId)
  |       |---> mount 10 explicit POST /import* + /importLibrary/:simId
  |       |---> mount 6 generic GET/POST /export<Name> & /import<Name> (static exportable)
  |       \---> if prod: setInterval(noop, 2^31-1) + process.on("uncaughtException")
  |             if dev:  serve /assets/ from ./assets
  |
  +---> 5. clientServer(app) [server/bootstrap/client-server.ts]
  |       \---> if prod: serve __dirname static, /assets/ -> userData/assets, GET * -> index.html
  |
  +---> 6. apollo(app, App.port, App.httpOnly, App.setMutations) [server/bootstrap/apollo.ts]
  |       |---> require("../events")     [registers 749 App.on() listeners across 67 modules]
  |       |---> require("../processes")  [starts 23 setTimeout loops + 10Hz ECS loop]
  |       |---> makeExecutableSchema({ typeDefs, resolvers }) [from server/data.ts]
  |       |---> if dev && !CI: write printSchema(schema) -> ./src/schema.graphql
  |       |---> App.setMutations(resolvers.Mutation)
  |       |---> new ApolloServer({ schema, context, plugins: [responseForOperation] })
  |       |---> apollo.applyMiddleware({ app })
  |       |---> create http.Server or https.Server (prod && !httpOnly)
  |       |---> if SERVER_PORT === 443: start HTTP :80 -> HTTPS :443 redirect server
  |       |---> apollo.installSubscriptionHandlers(httpServer) [WS /graphql]
  |       \---> httpServer.listen(SERVER_PORT) [EADDRINUSE -> retry 4444]
  |
  +---> 7. postMigration() [server/bootstrap/postmigration.ts]
  |       |---> seed 6 default interfaceDevices (if empty)
  |       |---> seed root "Base Universe" Entity (if no non-template entities)
  |       |---> seed 3 default dmxDevices (if empty)
  |       \---> if !App.migrations.dmx: scale numeric DMXConfig values <= 1 by 255
  |
  \---> 8. cleanUp() [server/bootstrap/cleanup.ts]
          |---> prune orphan officerLogs (no matching flight)
          |---> prune non-template simulators not in any flight (+ aspectList & stationSets)
          \---> reset legacy App.assetFolders/assetContainers/assetObjects = []
```

---

## 2. Critical Path B: GraphQL Mutation & Dual-Dispatch Lifecycle

Example: A crew member or Flight Director executes `mutation setSpeed($id: ID!, $speed: Int!, $on: Boolean)`.

```text
[React Client: useMutation / client.mutate]
  |
  +---> (Apollo Link: headersMiddleware) [src/helpers/graphqlClient.jsx]
  |       \---> inject HTTP headers: { clientId, core: pathname.includes("/core") }
  |
  +---> (Apollo Link: split -> isSubscription?)
  |       |-- Yes -> wsLink -> onError -> WebSocketLink (WS /graphql)
  |       \-- No  -> httpLink
  |                    +---> onError (logs GraphQL/Network errors)
  |                    +---> mutationMiddleware
  |                    |       |---> parse ../schema.graphql (graphql.macro)
  |                    |       \---> localPubSub.publish("mutation-event", { event, args })
  |                    \---> HttpLink (POST /graphql, mode: "cors")
  |                            |
  |                            v
[Server: ApolloServer -> requestDidStart -> responseForOperation] [bootstrap/apollo.ts]
  |
  +---> extract opName (first selection) & args = getArgumentValues(...)
  +---> enrich context: { clientId, core, flight, simulator, client, isMutation: true }
  +---> <resolvers.Mutation[opName] exists?>  (30 direct-resolver modules)
          |
          |-- YES (Preferred Path, e.g. startFlight, dmx, thorium)
          |     +---> App.handleEvent({ ...args, cb: noop }, opName, context)
          |     \---> return null  ---> Apollo runs resolvers.Mutation[opName](_, args, ctx)
          |
          \-- NO (Legacy Event Path, e.g. setSpeed)
                \---> return new Promise((resolve) => ...)  [500 ms TIMEOUT]
                        |-- timeout fires -> resolve({ error: "fail", data: {} })
                        \-- cb(result)    -> resolve({ data: { [opName]: result } })
                        |
                        v
[Server: App.handleEvent(param, eventName, context)] [server/app.ts]
  |
  +---> this.timestamp = Date.now(); this.version++
  +---> handleTrigger(eventName, param, context) [helpers/handleTrigger.js]
  |       |---> processed = triggers[eventName] ? triggers[eventName](param) : param
  |       |       (e.g. triggers/engines.js: { id, on } -> { simulatorId, engine: name })
  |       |---> require processed.simulatorId && !simulator.triggersPaused
  |       |---> query App.triggerGroups for simulatorId
  |       |---> actions = group.getTriggerActions(eventName, processed)
  |       |       \---> traverse node graph; Switch nodes use == & fuse.js (threshold 0.2)
  |       \---> if actions.length > 0:
  |               App.handleEvent({ simulatorId, macros: actions }, "triggerMacros", ctx)
  |                 \---> [Async] App.on("triggerMacros") [server/events/simulator.ts]
  |                         |---> merge simulator.missionConfigs overrides
  |                         \---> for each macro: setTimeout(..., macro.delay)
  |                                 |---> push handle to flight.timeouts (unless noCancelOnReset)
  |                                 \---> App.handleEvent(macroArgs, macro.event, ctx)
  |
  +---> heap.track(eventName, this.thoriumId, param, context) [helpers/heap.js]
  |       \---> [Async] buffered in memory; flushed every 60s via POST /logEvent
  |
  +---> if (NODE_ENV === "production") this.snapshot()
  |       \---> trimSnapshot() -> store.writeFile() [throttled: 30,000 ms, async JSON write]
  |
  +---> pubsub.publish("events", { event: eventName, clientId, isMutation, core, ...param })
  |
  \---> <!context.isMutation && !App._events[eventName]?>
          |-- Yes (internal/macro call targeting direct resolver)
          |     \---> App.mutations[eventName]?.({}, param, context)
          \-- No
                \---> App.emit(eventName, { cb: noop, ...param, context })
                        \---> (server/events/engines.js: App.on("setSpeed"))
                                |---> mutate Engine instance in App.systems
                                |---> throttled sendUpdate (300ms) -> pubsub.publish("engineChange")
                                |---> pubsub.publish("notify", ...)
                                \---> cb(result)
                                        |
                                        v
                        [WS Push to subscribed clients via subscriptions-transport-ws]
```

---

## 3. Critical Path C: Flight Launch & Template Cloning (`startFlight`)

```text
[Flight Director: /flight -> FlightConfig]
  |
  +---> mutation startFlight(name, simulators, flightType)
          |
          v
[server/typeDefs/flight.ts: Mutation.startFlight]
  |
  +---> if (!name.startsWith("__sandbox_"))
  |       App.saveRestore() -> Store.writeRestore()
  |         \---> write "<snapshot>-restore-<Date.now()>.json" & prune > 10
  |
  +---> flight = new Flight({ name, simulators: [], flightType })
  +---> for each simConfig in simulators:
  |       |---> find template = App.simulators.find(s => s.id === simConfig.simulatorId)
  |       |---> clone = new Simulator({ ...template, id: uuid(), template: false, templateId })
  |       |---> find stationSet = App.stationSets.find(s => s.id === simConfig.stationSet)
  |       |---> clone.stations = deepClone(stationSet.stations); clone.stationSet = stationSet.id
  |       |---> clone.mission = simConfig.missionId
  |       |---> addAspects(template.id, clone.id)
  |       |       |---> iterate 26 collections in aspectList
  |       |       |---> clone records matching simulatorId, assign new UUIDs
  |       |       \---> remap deckId (rooms, dockingPorts) & inventory.roomCount keys
  |       |             [Note: checks "commandLines"/"triggers" vs aspectList
  |       |              "commandLine"/"triggerGroups"]
  |       |---> App.simulators.push(clone)
  |       \---> flight.addSimulator(clone)
  |
  +---> App.flights.push(flight)
  +---> pubsub.publish("flightsUpdate", App.flights)
  \---> return flight.id  ---> navigate("/flight/${flight.id}")
```

---

## 4. Critical Path D: Real-Time Simulation & DMX Output Loops

```text
[Server: server/processes/] (Self-scheduling setTimeout loops -- started in bootstrap/apollo.ts)
  |
  +---> ~30 Hz (33.3 ms): coolant, phasers, engines (heat), reactor (heat), sensorContacts
  +--->  20 Hz (50 ms):   crm (contact movement)
  +--->  10 Hz (100 ms):  thrusters, systems/index.ts (ECS Universe Loop)
  |                         \---> immer.produce(App.entities, draft => {
  |                                 thrusters -> engines -> rotation -> movement -> reset
  |                               })
  |                               \---> if edited: pubsub.publish("entities", { flightId, stageId })
  +--->   5 Hz (200 ms):  tacticalMapMove, trainingTacticalGoal
  +--->   4 Hz (250 ms):  engineVelocity
  +--->   2 Hz (500 ms):  exocomps, jumpDrive, phasers (cool)
  +--->   1 Hz (1000 ms): tasks (verifyTasks), viewscreens, selfDestruct, helium, crew,
  |                       fabrication, countermeasures, aegis, advanced-nav, reactor (output)
  +---> 1/30 Hz (30 s):   computerCore
  \---> 1/60 Hz (60 s):   clientPing -> pubsub.publish("clientPing") -> clients reply via mutation

[Client: dmxSet:* Station -> src/components/client/useDMXConfiguration.ts]
  |
  +---> new Worker("/workers/updateLighting.js")
          \---> setTimeout(..., 1000/20) [20 Hz] -> postMessage({})
                  \---> onmessage: frame = generateDMXUniverse(lighting, dmxConfig, fixtures)
                          |-- Electron? -> window.thorium.sendDMXValue(universe, frame)
                          |                  \---> IPC "send-dmx-value" -> dmx.js
                          |                          |-- sACN: e131.Client (UDP 512 ch)
                          |                          \-- USB:  enttec-usb-dmx-pro.js (serialport)
                          \-- Browser?  -> useUSBDMX.ts -> navigator.usb (FTDI 0403:6001)
                                             \---> framed packet [0x7e, 0x06, ..., 0xe7]
```

---

## 5. Performance Hotspots, Bottlenecks & Error Propagation

| Area | Location | Behavior / Risk | Error Propagation |
|---|---|---|---|
| **Legacy mutation timeout** | `server/bootstrap/apollo.ts` | Legacy event mutations wait on `cb()` with a hard **500 ms** timeout. Slow handlers or handlers that forget to invoke `cb()` silently resolve `{ error: "fail", data: {} }`. | Returned as payload rather than a standard GraphQL error array. |
| **Full-graph snapshot serialization** | `server/helpers/data-store.js` | `JSON.stringify` with 2-space indent + circular-reference replacer serializes the entire `App` state synchronously on the main thread before async file write (throttled every 30 s in prod). | Write errors logged; `load()` fallback tries `-restore.json` (unmatched with timestamped files). |
| **PubSub listener ceiling** | `server/helpers/subscriptionManager.ts` | Single in-memory `EventEmitter` capped at `setMaxListeners(250)`. Large multi-room deployments can trigger Node `MaxListenersExceededWarning` and high broadcast fan-out. | Warning only; does not reject connections. |
| **High-frequency `setTimeout` churn** | `server/processes/` | 5 separate loops run at ~30 Hz independently of one another. Because each loop iterates `App.systems`/`App.flights`, heavy simulation loads add event-loop jitter. | Uncaught errors in prod are swallowed/logged by `process.on("uncaughtException")` in `express.ts`. |
| **Apollo client fetchPolicy** | `src/helpers/graphqlClient.jsx` | Default `watchQuery`/`query` uses `fetchPolicy: "network-only"` and `errorPolicy: "all"`; `apollo-cache-hermes` does not serve stale-while-revalidate. | `onError` logs to console; Sentry `captureException` calls are commented out. |
| **Middleware registration order** | `server/index.ts` | `clientServer(server)` (which registers `GET *` SPA fallback in prod) is called before `apollo.applyMiddleware({ app })` (which serves `/graphql`). POST `/graphql` is unaffected, while `GET /graphql` Playground behavior depends on route ordering. | Check Express stack if prod Playground is inaccessible. |
