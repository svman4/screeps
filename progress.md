# Screeps Bot (Svman4) — Progress & Roadmap

## 📊 Στατιστικά Project (Auto-generated)
<!-- STATS_START -->
- **Branch:** `8-refactor-logistics-manager---transition-to-event-driven-task-queue-performance-optimization`
- **Τελευταίο Build:** `2026-12-14 16:56 UTC`
- **Μέγεθος Bundle:** **266.39 KB** / 2048 KB (13.0% του ορίου Screeps)
- **Αρχεία TypeScript:** `39` αρχεία (`7,213` γραμμές κώδικα)
<!-- STATS_END -->

> 📝 Σημειώσεις & Σκέψεις (Scratchpad)
- Στη getNewTask εχω βρει τα validNeeds (ταξινομημένα ως προς Priority). 
-Να βρω και τα sources τα οποία έχουν energy για να δώσουν και να τα ταξινομήσω κατά προτεραιότητα.



## 🎯 Τρέχουσα Εστίαση: `logisticManager` (`src/managers/manager.logistics.ts`)
- [ ] **Υλοποίηση `getNewTask()` & `getNewTaskForHauler()`:**
  - [ ] Επιλογή βέλτιστου `sourceId` από `pickupAvailabilities` βάσει προτεραιότητας και `getUnassignedPickupAvailability()`.
  - [ ] Επιλογή ενός ή πολλαπλών `targets` (multi-drop routing για extensions) από `deliveryNeeds` βάσει `getUnassignedDeliveryNeed()`.
  - [ ] Δέσμευση πόρων με `reserveExpectedOutgoing()` και `reserveExpectedIncoming()` κατά τη δημιουργία του `ITask` και καταχώρηση στο `activeTasks`.
- [ ] **Υλοποίηση `cleanupTasks()` & `cleanUpReservations()`:**
  - [ ] Αφαίρεση ληγμένων ή ολοκληρωμένων tasks (`now - task.created >= LOGISTIC.TASK_MAX_AGE_TICKS` ή νεκρού hauler) με ταυτόχρονη αποδέσμευση μέσω `releaseExpectedOutgoing()` / `releaseExpectedIncoming()`.
  - [ ] Καθαρισμός παλιών keys από `deliveryNeeds` και `pickupAvailabilities` όταν η δομή/ruin/droppedEnergy δεν υπάρχει πλέον (`!Game.getObjectById(id)`).
- [ ] **Διορθώσεις Bugs στο `updateEnergyTasks()`:**
  - [ ] **Ruins & Dropped Energy:** Στο `else` branch περνάει ξανά `energy` αντί για `0` όταν `energy < MIN_PICKUP` (και χρησιμοποιεί `LOGISTIC.MIN_PICKUP.RUINS` αντί για ξεχωριστό threshold στα dropped energies).
  - [ ] **Ενημέρωση Priority:** Στα `setDeliveryNeed()` και `setPickupAvailability()`, αν το key υπάρχει ήδη, ενημερώνεται μόνο το amount και όχι το `priority`.
  - [ ] **Missing Targets:** Προσθήκη ελέγχου για `STRUCTURE_TOWER` και `STRUCTURE_STORAGE` (ως fallback sink όταν περισσεύει ενέργεια).
- [ ] **Υλοποίηση `showRoomInfo()`:** Visual/console debug output για ενεργά tasks, reservations και packets ανά room.






## ✅ Ολοκληρωμένα & Σταθερά (Stable)
- [x] **Data Structures (`manager.logistics.ts`):** Interfaces `ITask`, `ITaskTarget`, `IPacket`, `IDeliveryTargetNeed`, `IPickupSourceAvailability`.
- [x] **Reservation Accounting:** Μέθοδοι `set/getUnassigned/reserve/release` για `expectedIncoming` και `expectedOutgoing`.
- [x] **Resource Discovery (`updateEnergyTasks`):** Ανίχνευση πηγών (`sourceContainers`, `storageLink`, `ruins`, `droppedEnergy`) και βασικών στόχων (`spawn`, `extension`, `controllerContainer`) μέσω `roomCache`.
- [x] **Inter-structure Packets:** Μέθοδος `transferResource()` για δημιουργία `IPacket` μεταξύ structures (storage ↔ terminal/factory).

## 📋 Επόμενα Βήματα (Backlog)
- [ ] **Hauler FSM Integration:** Σύνδεση της κλάσης `Hauler` με τα `ITask` (αποδέσμευση reservation μόλις ολοκληρωθεί το pickup/delivery).
- [ ] **Packet Execution:** Επεξεργασία της ουράς `info[roomName].packets` για μεταφορές storage/terminal/factory.
- [ ] **Multi-Resource Logistics:** Επέκταση πέρα από `RESOURCE_ENERGY` (minerals, compounds) στα `updateTasks` και `getNewTask`.

## 🧠 Αρχιτεκτονικές Σημειώσεις
- **Heap-Only State (`logisticManager.info`):** Οι ανάγκες, οι διαθεσιμότητες και τα ενεργά tasks κρατιούνται στο heap (εκτός `Memory`) για εξοικονόμηση CPU/serialization. Σε global reset ξαναχτίζονται αυτόματα στο επόμενο `UPDATE_TASKS_INTERVAL`.
- **Two-Sided Reservations:** Χρήση `expectedOutgoing` στις πηγές και `expectedIncoming` στους στόχους ώστε να μην στέλνονται πολλοί haulers στο ίδιο container ή extension ταυτόχρονα.

## 🕒 Πρόσφατες Αλλαγές (Auto-generated)
<!-- GIT_LOG_START -->
- `2427df7` (2026-12-14) — WIP, Prioritize logistics needs by stored priority
- `d412a18` (2026-12-14) — Fix npm automation with progress.md
- `e04aa33` (2026-12-14) — Add automated project progress report
- `4587eda` (2026-12-13) — Prioritize logistics sources and targets
- `452b05c` (2026-12-12) — Prepare prioritized hauler task selection
- `4f7822f` (2026-12-11) — Update manager.logistics.ts
- `18cb48e` (2026-12-10) — Update manager.logistics.ts
- `52c2a91` (2026-12-10) — Update construction.visualizer.ts
- `639d90a` (2026-12-10) — Update imports and type annotations
- `27a9260` (2026-12-10) — Count spawning creeps toward room population
<!-- GIT_LOG_END -->

## 📌 Εκκρεμότητες Κώδικα (TODO / FIXME)
<!-- TODO_START -->
- [ ] `STUB` `loadRawData()` — εκκρεμεί υλοποίηση (`src/construction/construction.layout.BaseLayout.ts:89`)
- [ ] `TODO` αν είναι σε swamp χτίσιμο σε rcl=3, αλλιώς RCL=4. (`src/construction/construction.layout.Scorer.ts:165`)
- [ ] `STUB` `findCriticalPath()` — εκκρεμεί υλοποίηση (`src/construction/manager.construction.ts:291`)
- [ ] `STUB` `getNewTaskForHauler()` — εκκρεμεί υλοποίηση (`src/logistic/manager.logistics.ts:93`)
- [ ] `TODO` εύρεση καλύτερου PickUp source, βάσει προτεραιότητας. (`src/logistic/manager.logistics.ts:141`)
- [ ] `STUB` `cleanupTasks()` — εκκρεμεί υλοποίηση (`src/logistic/manager.logistics.ts:425`)
- [ ] `STUB` `filter()` — εκκρεμεί υλοποίηση (`src/logistic/manager.logistics.ts:429`)
- [ ] `STUB` `showRoomInfo()` — εκκρεμεί υλοποίηση (`src/logistic/manager.logistics.ts:537`)
- [ ] `TODO` find the nearest metropolisTo send scount (`src/manager.expansion.ts:192`)
- [ ] `TODO` Να ενημερώνει για την κατάσταση (`src/military/defence/manager.defense.ts:234`)
- [ ] `STUB` `run()` — εκκρεμεί υλοποίηση (`src/role/role.base.ts:32`)
- [ ] `TODO` εφόσον δε βρει task τότε να πηγαίνει εκτός δρόμου ώστε να μην ενοχλεί. (`src/role/role.Hauler.ts:31`)
- [ ] `TODO` μήπως να κοιτάμε αν υπάρχει πηγή γύρω μας την ώρα που περπατάμε; (`src/role/role.Hauler.ts:74`)
- [ ] `TODO` να δημιουργεί μόνο simpleHarvester που να μην προσπαθούν να τραβήξουν από τυχόν container. Νομίζω καλό θα ήταν οι simpleHarvester να είναι όσα workpart χρειάζονται για να αδειάσουν οι πηγές επί δύο.Μιας και οι περισσότεροι δε θα κάνουν harvesting αλλά building ή upgrader ή θα είναι σε διαδρομοί. (`src/spawn/spawn.populationManager.ts:58`)
- [ ] `TODO` από το earlyGameEra να φεύγει όταν μπορούν να φτιαχτούν ολόκληροι staticHarvester με 5 work parts. Και τότε θα πηγαίνουμε στην containerEra. (`src/spawn/spawn.populationManager.ts:59`)
- [ ] `TODO` να υπολογίζει πόσα Works Parts μπορούμε να χρησιμοποιήσουμε βάσει του room.memory.energyNetFlow Και να δούμε τι θα κάνουμε όταν δεν υπάρχει. (`src/spawn/spawn.populationManager.ts:171`)
- [ ] `TODO` Να υπολογίζει την ανάγκη για συντήρηση του δωματίου. ROADS, RAMPART Κτλ. (`src/spawn/spawn.populationManager.ts:177`)
- [ ] `TODO` ΝΑ υπολογίζει την ανάγκη για αναβάθμιση των τοιχών (CONSTRUCTED WALL) (`src/spawn/spawn.populationManager.ts:178`)
<!-- TODO_END -->