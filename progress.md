# Screeps Bot (Svman4) — Progress & Roadmap

## 📊 Στατιστικά Project (Auto-generated)
<!-- STATS_START -->
- **Branch:** `8-refactor-logistics-manager---transition-to-event-driven-task-queue-performance-optimization`
- **Τελευταίο Build:** `2026-12-23 11:59 UTC`
- **Μέγεθος Bundle:** **277.55 KB** / 2048 KB (13.6% του ορίου Screeps)
- **Αρχεία TypeScript:** `39` αρχεία (`7,391` γραμμές κώδικα)
<!-- STATS_END -->

> 📝 Σημειώσεις & Σκέψεις (Scratchpad)
-Εγκατάσταση Private server σε container για τη δοκιμή της κλάσσης. Έχουν γίνει τεράστιες αλλαγές στο κώδικα και του Logistic. ΜΕγαλύτερη αλλαγή η αλλαγή που έγινε σε typescript.

## 🎯 Τρέχουσα Εστίαση: Δοκιμή & Ενεργοποίηση `logisticManager`
- [ ] **Live Testing & Verification:** Έλεγχος της ροής pickup → multi-drop delivery → reservation release μέσω `showRoomInfo()` σε πραγματικό δωμάτιο.
	-[] Παρατηρείται πως δε χτίζει. Ενώ έχει τι να χτίσει, δεν ξεκινάει τη διαδικασία του χτισίματος. Είναι rcl level 2 και δε προσπαθεί να χτίσει και ας έχει την δυνατότητα να χτίσει 5 extension.
  -[ ] Ενώ Memory.debug.constuction =true δεν εμφανίζεται τίποτα στην οθόνη. Το status λειτουργεί κανονικά.
  - [ ] σε rcl Level 2 έχουμε [PopulationManager] limits 
{
  "creeps": {
    "simpleHarvester": 2,
    "staticHarvester": 2
  },
  "parts": {
    "hauler": 0,
    "upgrader": 17,
    "builder": 0
  },
  "isRecovery": false
  Δεν υπάρχονυν κτίρια.
 - [ ] yparxei λόγος που ο simpleHarvester δε χτιζει?
 - [ ] Στο early game στην NoContainerEra δημιουργούνται staticHarvester.
 - [ ] O upgrader θα πρέπει να κοιτάει πρώτα το controllerLink,controllerContainer, και μετά τα υπόλοιπα
 - [ ] Δημιουργούνται scout Που δε κινούνται.κάθονται έξω από το spawn.
 - [ ] Στο population manager να υπολογίζονται στα ενεργά work η carrier parts και τα creep Που κάνουν spawn αυτή τη στιγμή.
 ΥΠάρχει bug Και όταν ο hauler πεθάνει πριν δημιουργηθεί ο άλλος(που γίνεται spawn την ίδια ώρα) τότε το δωμάτιο μεταβαίνει σε emergency επειδή δεν υπάρχουν carrier part. Αυτό φαίνεται κυρίως σε μεγάλα level που ο hauler είναι ένας.


## ✅ Ολοκληρωμένα & Σταθερά (Stable)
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
- `0a66dad` (2026-12-23) — WIP, Adjust no-container role limits
- `42e5d5b` (2026-12-22) — Guard logistics targets when structures are absent
- `297f759` (2026-12-17) — Guard tower target selection when no repairs are needed
- `fdbc1e2` (2026-12-15) — start live test,fix small on code
- `e8602d4` (2026-12-15) — Completion of changes in manager.logistic and hauler. Operational testing is now required. Progress.md has been updated.
- `3ae6aca` (2026-12-14) — WIP, change comments on populationManager
- `2427df7` (2026-12-14) — WIP, Prioritize logistics needs by stored priority
- `d412a18` (2026-12-14) — Fix npm automation with progress.md
- `e04aa33` (2026-12-14) — Add automated project progress report
- `4587eda` (2026-12-13) — Prioritize logistics sources and targets
<!-- GIT_LOG_END -->

## 📌 Εκκρεμότητες Κώδικα (TODO / FIXME)
<!-- TODO_START -->
- [ ] `STUB` `loadRawData()` — εκκρεμεί υλοποίηση (`src/construction/construction.layout.BaseLayout.ts:89`)
- [ ] `TODO` αν είναι σε swamp χτίσιμο σε rcl=3, αλλιώς RCL=4. (`src/construction/construction.layout.Scorer.ts:165`)
- [ ] `STUB` `findCriticalPath()` — εκκρεμεί υλοποίηση (`src/construction/manager.construction.ts:291`)
- [ ] `TODO` ΝΑ εξεταστεί αν πρέπει η πηγή να έχει ποτέ σχέση με το target. (`src/logistic/manager.logistics.ts:160`)
- [ ] `TODO` find the nearest metropolisTo send scount (`src/manager.expansion.ts:192`)
- [ ] `TODO` Να ενημερώνει για την κατάσταση (`src/military/defence/manager.defense.ts:240`)
- [ ] `STUB` `run()` — εκκρεμεί υλοποίηση (`src/role/role.base.ts:32`)
- [ ] `TODO` εφόσον δε βρει task τότε να πηγαίνει εκτός δρόμου ώστε να μην ενοχλεί. (`src/role/role.Hauler.ts:31`)
- [ ] `TODO` μήπως να κοιτάμε αν υπάρχει πηγή γύρω μας την ώρα που περπατάμε; (`src/role/role.Hauler.ts:75`)
- [ ] `TODO` να δημιουργεί μόνο simpleHarvester που να μην προσπαθούν να τραβήξουν από τυχόν container. Νομίζω καλό θα ήταν οι simpleHarvester να είναι όσα workpart χρειάζονται για να αδειάσουν οι πηγές επί δύο.Μιας και οι περισσότεροι δε θα κάνουν harvesting αλλά building ή upgrader ή θα είναι σε διαδρομοί. (`src/spawn/spawn.populationManager.ts:58`)
- [ ] `TODO` από το earlyGameEra να φεύγει όταν μπορούν να φτιαχτούν ολόκληροι staticHarvester με 5 work parts. Και τότε θα πηγαίνουμε στην containerEra. (`src/spawn/spawn.populationManager.ts:59`)
- [ ] `TODO` να υπολογίζει πόσα Works Parts μπορούμε να χρησιμοποιήσουμε βάσει του room.memory.energyNetFlow Και να δούμε τι θα κάνουμε όταν δεν υπάρχει. (`src/spawn/spawn.populationManager.ts:171`)
- [ ] `TODO` Να υπολογίζει την ανάγκη για συντήρηση του δωματίου. ROADS, RAMPART Κτλ. (`src/spawn/spawn.populationManager.ts:177`)
- [ ] `TODO` ΝΑ υπολογίζει την ανάγκη για αναβάθμιση των τοιχών (CONSTRUCTED WALL) (`src/spawn/spawn.populationManager.ts:178`)
- [ ] `TODO` τι είναι το 6? (`src/spawn/spawn.populationManager.ts:329`)
<!-- TODO_END -->