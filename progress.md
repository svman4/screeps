# Screeps Bot (Svman4) — Progress & Roadmap

## 📊 Στατιστικά Project (Auto-generated)
<!-- STATS_START -->
- **Branch:** `8-refactor-logistics-manager---transition-to-event-driven-task-queue-performance-optimization`
- **Τελευταίο Build:** `2026-12-29 23:00 UTC`
- **Μέγεθος Bundle:** **287.88 KB** / 2048 KB (14.1% του ορίου Screeps)
- **Αρχεία TypeScript:** `39` αρχεία (`7,497` γραμμές κώδικα)
<!-- STATS_END -->

> 📝 Σημειώσεις & Σκέψεις (Scratchpad)
- Μεγαλύτερη αλλαγή: η μετάβαση σε TypeScript.

- Πλέον φαίνεται να λειτουργούν σωστά οι εποχές (earlyEra, basicEra). Δε χτίζονται δρόμοι και δε φαίνεται κάτι στο visual.

- Απόφαση: Rewrite του manager.construction.ts με το blueprint στο heap της κλάσης (όχι στο room.memory) και καθαρό διαχωρισμό blueprint / builtStructures / constructionRemain.



## 🎯 Τρέχουσα Εστίαση: Δοκιμή & Ενεργοποίηση `logisticManager`
- **manager.construction.ts (Rewrite σε εξέλιξη)**
 -[ ] Αρχιτεκτονική Heap: Μεταφορά του blueprint και της ουράς constructionRemain στο heap της κλάσης (this.info[roomName]). Στο room.memory μένουν μόνο ελάχιστα metadata (constructionFSMState).
 - [] H updateBuiltCache θα ενημερώνει στο blueprint την ίδιότητα isConstructed για τα κτίρια που έχουν ήδη χτιστεί

 - [ ] Χτίσιμο στο RCL 2 (5 extensions & critical roads): Μετά την ενεργοποίηση του νέου manager, έλεγχος ότι:

 - η getUnlockedStructuresToBuild() επιστρέφει σωστά τα extensions του RCL 2,

 - η getCriticalRoads() / findCriticalPath() υλοποιείται χωρίς να πετάει Error,

 - η processConstruction() δεν μπλοκάρεται από το MAX_CONSTRUCTION_SITE.

 - [ ] Καθαρισμός FSM calls: Όλα τα checks χρησιμοποιούν this.isHeapReady(this.roomName) και περνούν this.roomName (όχι this.room) στο defenceManager.isWarModeActive(this.roomName).
- **Crash στο `error on constructionManager (sim): builtMap.filter is not a function at ConstructionManager.processConstruction` ):**
- [ ] **Live Testing & Verification:** Έλεγχος της ροής pickup → multi-drop delivery → reservation release μέσω `showRoomInfo()` σε πραγματικό δωμάτιο.
  <!-- ΣΧΟΛΙΟ ΣΦΑΛΜΑΤΟΣ:
       Στο `constructionFSM.states.basicEra` (και `industrialEra`), καλείται `this.checkIfMemoryIsOk()` χωρίς όρισμα `room`, ενώ η μέθοδος διαβάζει `room.name` (το `earlyEra` περνάει σωστά `this.checkIfMemoryIsOk(this.room)`). -->
  <!-- Βήματα επίλυσης:
       1. Στο `constructionFSM.states.basicEra` και `industrialEra`, άλλαξε το `this.checkIfMemoryIsOk()` σε `this.checkIfMemoryIsOk(this.room)`.
       2. Πρόσθεσε defensive guard στη `checkIfMemoryIsOk(room = this.room)` ώστε να μην σκάει αν κληθεί χωρίς `room` ή χωρίς `this.room`.
       3. Μετά το fix, έλεγξε και την `initRoom()` / `processConstruction()` (στο `main.js` φαίνεται το `this.info[room.name][MEMORY_KEYS.STRUCTURES]` να κρατάει array από `getBlueprint()`, ενώ η `updateBuiltCache()` το αντικαθιστά με map `{ "x,y": structureType }` στη `Memory.rooms[room].construction.builtStructures`). -->
  - [ ] Στο RCL 2 δεν ξεκινά χτίσιμο παρότι υπάρχουν 5 διαθέσιμα extensions.
    <!-- Βήματα επίλυσης:
         1. Έλεγξε πρώτα αν το `constructionManager` φτάνει όντως στο `basicEra` / `processConstruction()` μετά τη διόρθωση του `checkIfMemoryIsOk`.
         2. Αν ναι, έλεγξε ξεχωριστά το όριο `MAX_CONSTRUCTION_SITE` και το φιλτράρισμα `isConstructed` / RCL mapping. -->
  - [ ] Με `Memory.debug.construction = true` δεν φαίνεται κάτι στην οθόνη.
    <!-- Βήματα επίλυσης:
         1. Επαλήθευσε αν η `drawVisuals()` εκτελείται μετά τη διόρθωση του `checkIfMemoryIsOk`.
         2. Έλεγξε τη `drawVisuals()`: διαβάζει `this.info[room.name][MEMORY_KEYS.BLUE_PRINT]`, ενώ η `initRoom()` αποθηκεύει το blueprint στο `MEMORY_KEYS.STRUCTURES` (πιθανή αναντιστοιχία κλειδιού). -->
- [ ] Δημιουργούνται scouts που δεν κινούνται και μένουν έξω από το spawn.
  <!-- ΣΧΟΛΙΟ ΕΠΙΛΥΣΗΣ:
       Στο `main.js`, η `Scout.run()` βασίζεται στη `travelToTargetRoom()`:
       - Αν το `targetRoom` λείπει ή είναι ίδιο με το τρέχον room, η `travelToTargetRoom()` επιστρέφει `false` και ο scout αυτοκτονεί αμέσως αφού ενημερώσει το intel.
       - Επίσης, στη `delegateVisionTasks()` η `sendScout(e)` καλείται χωρίς `homeRoom`, οπότε δεν κάνει enqueue, ενώ αν μπει από `_checkNeighborsFrom()` περνάει `targetRoom` στο queue.
       - Τέλος, η `smartMove` πηγαίνει προς `(25, 25)` του `targetRoom` με `range: 20`· αν το κέντρο του γειτονικού δωματίου είναι wall/κλειστό ή το `CostMatrix` μπλοκάρει, μπορεί να κολλήσει. -->
  <!-- Βήματα επίλυσης:
       1. Έλεγξε στο Memory ενός κολλημένου scout τι τιμές έχουν τα `homeRoom`, `targetRoom` και `_stuckCount` / `_lastPos` για να δεις αν δεν έχει στόχο ή αν κολλάει στο pathfinding.
       2. Στη `SpawnManager.addRoleToQueue()` / `processQueue()` και στη `ExpansionManager.sendScout()`, επιβεβαίωσε ότι το `targetRoom` είναι πάντα υπαρκτό, διαφορετικό από το `homeRoom` και περνιέται ρητά στο `memory` του scout.
       3. Στη `delegateVisionTasks()`, δώσε `homeRoom` στη `sendScout(roomName, homeRoom)` (π.χ. το κοντινότερο metropolis, όπως λέει και το TODO στο `manager.expansion.ts:192`).
       4. Στη `Scout.run()`, πρόσθεσε guard αν λείπει το `targetRoom` ώστε να μην κάνει τυφλό `suicide()` ή να μην μένει idle χωρίς log (snippet ιδέα: logάρισμα `name + homeRoom + targetRoom` πριν το `travelToTargetRoom()`).
       5. Αν ο scout έχει σωστό `targetRoom` αλλά δεν κινείται, έλεγξε τη `smartMove` προς διασυνοριακό στόχο (π.χ. `range` / `maxRooms` / `maxOps` στο `PathFinder.search` ή fallback σε `moveTo`). -->

## ✅ Ολοκληρωμένα & Σταθερά (Stable)
- [x] **Crash στο `ConstructionManager.checkIfMemoryIsOk()` (`TypeError: Cannot read properties of undefined (reading 'name')`):**
- [x] **FSM Multi-State & Namespacing:** Υποστήριξη `stateKey` σε `FSM.run()` / `FSM.transition()` και απομόνωση καταστάσεων ανά manager (`populationFsmState`, `constructionFSMState`) στο `room.memory`, λύνοντας το overwrite/conflict μεταξύ managers.
- [x] Στο early game στην NoContainerEra δημιουργούνται staticHarvester. Έγινε διόρθωση των limits για την NoContainerEra
- [x] **Data Structures (`manager.logistics.ts`):** Interfaces `ITask`, `ITaskTarget`, `IPacket`, `IDeliveryTargetNeed`, `IPickupSourceAvailability`.
- [x] **Reservation Accounting:** Μέθοδοι `set/getUnassigned/reserve/release` για `expectedIncoming` και `expectedOutgoing`.
- [x] **Resource Discovery (`updateEnergyTasks`):** Ανίχνευση πηγών (`sourceContainers`, `storageLink`, `ruins`, `droppedEnergy`) και βασικών στόχων (`spawn`, `extension`, `controllerContainer`) μέσω `roomCache`.
- [x] **Inter-structure Packets:** Μέθοδος `transferResource()` για δημιουργία `IPacket` μεταξύ structures (storage ↔ terminal/factory).
 [x] **Διορθώσεις Bugs στο `updateEnergyTasks()`:**
  - [x] **Ruins & Dropped Energy:** Στο `else` branch περνάει ξανά `energy` αντί για `0` όταν `energy < MIN_PICKUP` (και χρησιμοποιεί `LOGISTIC.MIN_PICKUP.RUINS` αντί για ξεχωριστό threshold στα dropped energies).
  - [x] **Ενημέρωση Priority:** Στα `setDeliveryNeed()` και `setPickupAvailability()`, αν το key υπάρχει ήδη, ενημερώνεται μόνο το amount και όχι το `priority`.
  - [x] **Missing Targets:** Προσθήκη ελέγχου για `STRUCTURE_TOWER` και `STRUCTURE_STORAGE` (ως fallback sink όταν περισσεύει ενέργεια).
- [x] **Υλοποίηση `getNewTask()`:**
  - [x] Επιλογή βέλτιστου `sourceId` από `pickupAvailabilities` βάσει προτεραιότητας και `getUnassignedPickupAvailability()`.
  - [x] Επιλογή πολλαπλών `targets` (multi-drop routing για extensions) από `deliveryNeeds` βάσει `getUnassignedDeliveryNeed()`.
  - [x] Δέσμευση πόρων με `reserveExpectedOutgoing()` και `reserveExpectedIncoming()` κατά τη δημιουργία του `ITask` και καταχώρηση στο `activeTasks`.
  - [x] Προσθήκη ελέγχου ώστε το pickUpStructure να μην είναι το ίδιο με το targetStructure.
- [x] **Υλοποίηση `showRoomInfo()`:** Visual/console debug output για ενεργά tasks, reservations και packets ανά room.
- [x] **Υλοποίηση `cleanupTasks()` & `cleanUpReservations()`:**
  - [x] Αφαίρεση ληγμένων ή ολοκληρωμένων tasks (`now - task.created >= LOGISTIC.TASK_MAX_AGE_TICKS` ή νεκρού hauler) με ταυτόχρονη αποδέσμευση μέσω `releaseExpectedOutgoing()` / `releaseExpectedIncoming()`.
  - [x] Καθαρισμός παλιών keys από `deliveryNeeds` και `pickupAvailabilities` όταν η δομή/ruin/droppedEnergy δεν υπάρχει πλέον (`!Game.getObjectById(id)`).
- [x] **Σειρά εκτέλεσης στη `run()`:** Κλήση της `cleanupTasks(roomName)` πριν από την `cleanUpReservations(roomName)` ώστε πρώτα να αποδεσμεύονται τυχόν reservations από ληγμένα tasks και μετά να διαγράφονται τα ορφανά keys.
- [x] **Άμεσος καθαρισμός task σε περίπτωση θανάτου Hauler:** Προσθήκη προαιρετικού πεδίου `creepName?: string` στο `ITask` ώστε η `cleanupTasks()` να αποδεσμεύει αμέσως τα reservations (`if (task.creepName && !Game.creeps[task.creepName])`) χωρίς να περιμένει το `TASK_MAX_AGE_TICKS`.
- [x] **Hauler FSM Integration & Reservation Release (`src/role/role.Hauler.ts`):**
  - [x] **Task Assignment:** Καταχώρηση `task.haulerId = this.creep.id` και μετάβαση σε `MOVING_TO_SOURCE` ή απευθείας σε `MOVING_TO_TARGET` όταν υπάρχει ήδη φορτίο.
  - [x] **Pickup Completion:** Μόλις ολοκληρωθεί το `withdraw`/`pickup`, εκτέλεση `releaseExpectedOutgoing()` και μηδενισμός `task.sourceId = null`.
  - [x] **Target Delivery Completion:** Σε κάθε επιτυχή `transfer`, εκτέλεση `releaseExpectedIncoming()` και αφαίρεση του ολοκληρωμένου target από το `task.targets`.
  - [x] **Task Cleanup on Completion:** Αφαίρεση του `ITask` από το `activeTasks` μέσω `completeTask()` μόλις αδειάσει το `task.targets` ή ακυρωθεί το task.




## 📋 Επόμενα Βήματα (Backlog)

- [ ] **Packet Execution:** Επεξεργασία της ουράς `info[roomName].packets` για μεταφορές storage/terminal/factory.
- [] * create task for hauler * Υλοποίηση της getNewTaskForHauler για να βρίσκουμε πηγές και στόχους που βολεύουν το hauler(απόσταση Κτλ)
- []  ***Παρατηρώ πως μετά από reset του server( επειδή ας πούμε ανέβασα νέα έκδοση) ακινητοποιείται ο Hauler. Φαντάζοαμι πως αυτό συμβαίνει γιατί χάνεται το task που έχει στο Memory του από το logistic.


## 🧠 Αρχιτεκτονικές Σημειώσεις
- **Heap-Only State (`logisticManager.info`):** Οι ανάγκες, οι διαθεσιμότητες και τα ενεργά tasks κρατιούνται στο heap (εκτός `Memory`) για εξοικονόμηση CPU/serialization. Σε global reset ξαναχτίζονται αυτόματα στο επόμενο `UPDATE_TASKS_INTERVAL`.
- **Two-Sided Reservations:** Χρήση `expectedOutgoing` στις πηγές και `expectedIncoming` στους στόχους ώστε να μην στέλνονται πολλοί haulers στο ίδιο container ή extension ταυτόχρονα.
- Η κλάσση logistic αφορά μόνο την μεταφορά της ενέργειας μεταξύ του κάθε δωματίου. Σε κάνενα σημείο της δεν μεταφέρεται άλλο Resource.
- Οι μεταφορές ενέργειας σε structure όπως terminal, lab, superSpawn θα γίνουν ή στο μέλλον ή σε άλλη κλάσση που θα ελέγξει την "industrial era".


## 🕒 Πρόσφατες Αλλαγές (Auto-generated)
<!-- GIT_LOG_START -->
- `05810a5` (2026-12-29) — WIP,Refactor construction FSM and blueprint handling
- `66610ff` (2026-12-28) — WIP,Fix construction blueprint processing
- `ac4e1ae` (2026-12-28) — WIP
- `c301f78` (2026-12-28) — Guard spawn and logistics checks without spawns
- `ce7b89f` (2026-12-28) — WIP,update manager.construction
- `66b0d84` (2026-12-28) — Update utils.fsm.ts
- `cfe4899` (2026-12-27) — Namespace room FSM state by manager
- `714a984` (2026-12-26) — Store FSM state directly in room memory
- `796dc43` (2026-12-24) — WIP,Namespace FSM state by manager
- `34b4cb8` (2026-12-23) — WIP, update progress.md
<!-- GIT_LOG_END -->

## 📌 Εκκρεμότητες Κώδικα (TODO / FIXME)
<!-- TODO_START -->
- [ ] `STUB` `loadRawData()` — εκκρεμεί υλοποίηση (`src/construction/construction.layout.BaseLayout.ts:89`)
- [ ] `TODO` αν είναι σε swamp χτίσιμο σε rcl=3, αλλιώς RCL=4. (`src/construction/construction.layout.Scorer.ts:165`)
- [ ] `TODO` για κάθε constuctedStructures να ενημερώνει το this.info[room.name].blueprint (`src/construction/manager.construction.ts:239`)
- [ ] `TODO` ΝΑ εξεταστεί αν πρέπει η πηγή να έχει ποτέ σχέση με το target. (`src/logistic/manager.logistics.ts:160`)
- [ ] `TODO` find the nearest metropolisTo send scount (`src/manager.expansion.ts:192`)
- [ ] `STUB` `run()` — εκκρεμεί υλοποίηση (`src/role/role.base.ts:32`)
- [ ] `TODO` εφόσον δε βρει task τότε να πηγαίνει εκτός δρόμου ώστε να μην ενοχλεί. (`src/role/role.Hauler.ts:31`)
- [ ] `TODO` μήπως να κοιτάμε αν υπάρχει πηγή γύρω μας την ώρα που περπατάμε; (`src/role/role.Hauler.ts:75`)
- [ ] `TODO` να δημιουργεί μόνο simpleHarvester που να μην προσπαθούν να τραβήξουν από τυχόν container. Νομίζω καλό θα ήταν οι simpleHarvester να είναι όσα workpart χρειάζονται για να αδειάσουν οι πηγές επί δύο.Μιας και οι περισσότεροι δε θα κάνουν harvesting αλλά building ή upgrader ή θα είναι σε διαδρομοί. (`src/spawn/spawn.populationManager.ts:60`)
- [ ] `TODO` από το earlyGameEra να φεύγει όταν μπορούν να φτιαχτούν ολόκληροι staticHarvester με 5 work parts. Και τότε θα πηγαίνουμε στην containerEra. (`src/spawn/spawn.populationManager.ts:61`)
- [ ] `TODO` έλεγχος για το πότε θα αλλάζει η εποχή σε containerEra. Προς το παρόν δεν αλλάζει ποτέ (`src/spawn/spawn.populationManager.ts:93`)
- [ ] `TODO` να υπολογίζει πόσα Works Parts μπορούμε να χρησιμοποιήσουμε βάσει του room.memory.energyNetFlow Και να δούμε τι θα κάνουμε όταν δεν υπάρχει. (`src/spawn/spawn.populationManager.ts:173`)
- [ ] `TODO` Να υπολογίζει την ανάγκη για συντήρηση του δωματίου. ROADS, RAMPART Κτλ. (`src/spawn/spawn.populationManager.ts:179`)
- [ ] `TODO` ΝΑ υπολογίζει την ανάγκη για αναβάθμιση των τοιχών (CONSTRUCTED WALL) (`src/spawn/spawn.populationManager.ts:180`)
- [ ] `TODO` τι είναι το 6? (`src/spawn/spawn.populationManager.ts:331`)
<!-- TODO_END -->