# Screeps Bot (Svman4) — Progress & Roadmap

## 📊 Στατιστικά Project (Auto-generated)
<!-- STATS_START -->
- **Branch:** `8-refactor-logistics-manager---transition-to-event-driven-task-queue-performance-optimization`
- **Τελευταίο Build:** `2026-12-14 16:56 UTC`
- **Μέγεθος Bundle:** **266.39 KB** / 2048 KB (13.0% του ορίου Screeps)
- **Αρχεία TypeScript:** `39` αρχεία (`7,213` γραμμές κώδικα)
<!-- STATS_END -->

> 📝 Σημειώσεις & Σκέψεις (Scratchpad)
- 



## 🎯 Τρέχουσα Εστίαση: `logisticManager` (`src/managers/manager.logistics.ts`)
  
## ✅ Ολοκληρωμένα & Σταθερά (Stable)
- 

## 📋 Επόμενα Βήματα (Backlog)
- [ ] **Packet Execution:** Επεξεργασία της ουράς `info[roomName].packets` για μεταφορές storage/terminal/factory.
- [ ] **Multi-Resource Logistics:** Επέκταση πέρα από `RESOURCE_ENERGY` (minerals, compounds) στα `updateTasks` και `getNewTask`.
- [ ] **find preferred spawn.** Αναζήτηση του καλύτερου spawn. Το πρώτο spawn μπαίνει όσο γίνεται πιο κοντά στις πηγές, αλλά στην εξέλιξη του παιχνιδιού, ίσως ήταν καλύτερη η χρήση του κοντινότερου στο storage.
- [ ] **load balance on source** Οι simpleHarvest κυρίως στο early game πηγαίνουν όλοι στο κοντινότερο source. Να δημιουργηθεί έλεγχος ώστε να μοιράζονται μεταξύ των πηγών.
	-Μήπως θα έπρεπε αυτό να γίνει σε όλα τα creeps Και όχι μόνο στο simpleHarvester.
- [ ] **Send error via email** Δημιουργούνται σφάλματα κατά την εκτελέση που δε φαίνονται αν δεν είναι ανοιχτό το screen και η console. Να γίνει έλεγχος ώστε να στέλνονται με email ανά κάποιο χρονικό διάστημα.
- [ ] **Market Energy Selling — Καθαρή απόδοση (`netYield`) με κόστος απόστασης (`transactionCost`):**
  - **Στόχος:** Στη `searchAndSellEnergy(roomName, sellAmount, minPrice)`, να επιλέγεται το buy order με βάση την πραγματική απόδοση ανά μονάδα ενέργειας που φεύγει από το terminal (πώληση + κόστος μεταφοράς), αντί για το απλό `amountToSell * order.price`.
  - **Τύπος υπολογισμού:**
    - `totalEnergyUsed = amountToSell + transactionCost` (όπου `transactionCost = Game.market.calcTransactionCost(amountToSell, roomName, order.roomName)`)
    - `netYield = (amountToSell * order.price) / totalEnergyUsed` (credits / energy)
  - **Κριτήριο επιλογής:** Διατήρηση του `bestOrder` με το μεγαλύτερο `netYield` (όσο `netYield > maxYield`), και έλεγχος `terminal.store.getUsedCapacity(RESOURCE_ENERGY) >= totalEnergyUsed`.
  - **Προαιρετική βελτίωση φίλτρου:** Έλεγχος του `minPrice` πάνω στο `netYield` αντί για το ονομαστικό `order.price`, ώστε να αποφεύγονται ασύμφορες μακρινές πωλήσεις.
  - **Αναλυτικό email (`Game.notify`):** Να εμφανίζει:
    - `Game.time`, `roomName` → `order.roomName`, `order.owner?.username`, `order.id`
    - Ποσότητα που πουλήθηκε, `transactionCost` (units και `%` επί της πώλησης), συνολική ενέργεια που δεσμεύτηκε, υπόλοιπο terminal
    - Ονομαστική τιμή, πραγματική απόδοση (`netYield`), έσοδα συναλλαγής (`Δ Credits`), τελικά credits και υπόλοιπο buy order.
- [ ] Ο updater να αδειάζει πρωτα το controllerLink, μετά το controllerContainer και μετά να προχωράει.
 - [ ] Στο population manager να υπολογίζονται στα ενεργά work η carrier parts και τα creep Που κάνουν spawn αυτή τη στιγμή.
 ΥΠάρχει bug Και όταν ο hauler πεθάνει πριν δημιουργηθεί ο άλλος(που γίνεται spawn την ίδια ώρα) τότε το δωμάτιο μεταβαίνει σε emergency επειδή δεν υπάρχουν carrier part. Αυτό φαίνεται κυρίως σε μεγάλα level που ο hauler είναι ένας.
- [ ] **Terminal Nodes Integration (Connectivity, Routing & Siege Awareness):**
  - **Connectivity Guard:** Έλεγχος `Game.map.hasTerminalConnection(fromRoom, toRoom)` πριν από `terminal.send()` / `market.deal()` και πριν την επιλογή buy orders στο `searchAndSellEnergy()`.
  - **Fallback & Queue Handling:** Όταν η διαδρομή είναι κομμένη, να μην αποτυγχάνει σιωπηλά η ουρά `packets`· να γίνεται hold/reroute ή τοπική κατανομή πόρων.
  - **Topology Cache / Intel:** Cache ανά tick (ή TTL) για συνδεσιμότητα γειτονικών/στρατηγικών δωματίων και καταγραφή bottlenecks/αποκλεισμών.
  - **Defense / Disruption Hooks:** Σύνδεση με `defense` / `expansion` για αναγνώριση κομμένων supply lines (π.χ. από raiders/εχθρούς) και προτεραιοποίηση καθαρισμού/επιτήρησης κόμβων όπου συμφέρει.

 
## 🧠 Αρχιτεκτονικές Σημειώσεις
- Η κλάσση src\logistic\manager.logistics.ts αφορά μόνο την μεταφορά της ενέργειας μεταξύ του κάθε δωματίου. Σε κάνενα σημείο της δεν μεταφέρεται άλλο Resource.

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