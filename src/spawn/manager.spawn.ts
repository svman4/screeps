/**
 * MODULE: Global Spawn Manager
 * VERSION: 3.2.0
 * TYPE: Modular Class-based Singleton
 * ΠΕΡΙΓΡΑΦΗ: Κεντρικός διαχειριστής παραγωγής. Χρησιμοποιεί την κλάση SpawnQueue
 * για τη διαχείριση των αιτημάτων και το populationManager για το Recovery Mode.
 * * CHANGE LOG:
 * 3.2.0: - Προσθήκη διαχείρισης σημαίας αντικατάστασης για στατικούς harvesters.
 * 3.1.0: - Προσθήκη thresholds για αποφυγή παραγωγής αναποτελεσματικών creeps.
 * 3.0.0: - Κλείδωμα του προ-υπολογισμένου `body` απευθείας στην ουρά (addRoleToQueue).
 *        - Υλοποίηση συστήματος "Anti-Energy-Stealing" στην processQueue για αποφυγή
 *          κατανάλωσης ενέργειας από χαμηλότερης προτεραιότητας creeps.
 * 2.9.0: - Κατάργηση της ενιαίας createNewCreep.
 *        - Διαχωρισμός σε handleCountBasedNeed (για simple/static Harvesters) 
 *          και handlePartsBasedNeed (για Workers/Haulers) για καλύτερο efficiency.
 * 2.8.0: - Υλοποίηση προηγμένης createNewCreep με Logic Consolidation.
 * - Προσθήκη Thresholds για αποφυγή παραγωγής αναποτελεσματικών creeps.
 * - Αυτόματη αναβάθμιση πληθυσμού όταν αυξάνεται το energyCapacity του δωματίου.
 * 2.7.0: Υλοποίηση parts-based spawning. Αντικατάσταση TODO με countPartsInRoom logic.
 * 2.6.0: Απόσπαση της διαχείρισης ουράς στην κλάση SpawnQueue.
 */
import debugConsole from "@/utils/utils.debugConsole";
import { SpawnQueue } from '@/spawn/spawn.SpawnQueue';
import { PopulationManager } from "@/spawn/spawn.populationManager";

import { ROLES, SPAWN_CONSTANTS, POPULATION_GLOBAL_CONFIG } from "@/constants";
import roomCache from '@/utils/utils.RoomCache';


class SpawnManager {
    private queue: SpawnQueue;
    private populationManager: PopulationManager;
    constructor() {
        this.queue = new SpawnQueue();
        this.populationManager = new PopulationManager();
    }

    /**
     * Κεντρική μέθοδος που τρέχει σε κάθε tick.
     */
    run(): void {
        this.cleanup();
        if (Game.time % SPAWN_CONSTANTS.SPAWN_MANAGER_CONFIG.POPULATION_LIMIT_REFRESH_RATE === 0) {

            this.queue.cleanStaleRequests();
        }
        // Εκτύπωση της ουράς για debugging
        //  if (this.queue.length > 0) {
        //      debugConsole.debugObject("spawnManager", "--- Current Spawn Queue " + this.queue.length + " ---", this.queue);
        //  }
        // Έλεγχος αναγκών για κάθε δωμάτιο που ελέγχουμε
        for (const roomName in Game.rooms) {
            const room = Game.rooms[roomName];
            if (room.controller && room.controller.my && room.energyCapacityAvailable > 0) {

                // Αν η συνολική ενέργεια στα spawns Και extension είναι 0 σημαίνει πως δεν υπάρχει spawn άρα δεν έχει λόγω να κάνει κάποιο έλεγχο.
                this.checkRoomNeeds(roomName);
            }
        }

        // Επεξεργασία της ουράς και εκτέλεση του spawning
        this.processQueue();
    } // end of run()
    optimizeCreepSizes(roomName: string): void {
        const room = Game.rooms[roomName];
        if (!room) return;

        const cache = roomCache.in(roomName);
        const maxEnergyAvailable = room.energyCapacityAvailable;

        // Λίστα με τους ρόλους που θέλουμε να συμπτύξουμε (scaling roles)
        const scalableRoles = [ROLES.HAULER, ROLES.UPGRADER, ROLES.BUILDER];

        scalableRoles.forEach(role => {
            // Φιλτράρουμε τα ζωντανά creeps του συγκεκριμένου ρόλου στο δωμάτιο

            const activeCreeps = cache.myCreeps
                .filter(c => c.memory.role === role && (!c.ticksToLive || c.ticksToLive > 100));
            if (activeCreeps.length <= 1) return; // Αν υπάρχει μόνο ένα ή κανένα, δεν χρειάζεται σύμπτυξη

            // Υπολογίζουμε το μέγιστο δυνατό σώμα που μπορεί να παραχθεί ΑΥΤΗ τη στιγμή
            // Δίνουμε ένα μεγάλο diffParts (π.χ. 50) για να δούμε το απόλυτο max cap του budget
            const maxPossibleBody = this.calculateBody(roomName, role, maxEnergyAvailable, 50);
            const primaryPart = (role === ROLES.HAULER) ? CARRY : WORK;
            const maxPossibleParts = maxPossibleBody
                .filter(p => p === primaryPart)
                .length;

            if (maxPossibleParts === 0) return;

            // Ταξινομούμε τα creeps από το μικρότερο προς το μεγαλύτερο με βάση τα parts τους
            activeCreeps.sort((a, b) => a.getActiveBodyparts(primaryPart) - b.getActiveBodyparts(primaryPart));

            let accumulatedParts = 0;
            let creepsToRecycle = [];

            for (const creep of activeCreeps) {
                const currentParts = creep.getActiveBodyparts(primaryPart);

                // Αν το creep έχει ήδη το μέγιστο δυνατό σώμα, το προσπερνάμε
                if (currentParts >= maxPossibleParts) continue;

                accumulatedParts += currentParts;
                creepsToRecycle.push(creep);

                // ΑΝ το άθροισμα των parts των μικρών creeps χωράει σε ΕΝΑ νέο μεγάλο creep,
                // τότε ενεργοποιούμε τη διαδικασία αντικατάστασης/ανακύκλωσης.
                if (accumulatedParts <= maxPossibleParts && creepsToRecycle.length >= 2) {
                    creepsToRecycle.forEach(oldCreep => {
                        // Αλλάζουμε το role σε recycle (το σύστημα του Room σου πρέπει να το διαχειρίζεται αυτό)
                        oldCreep.memory.role = 'to_be_recycled';

                    });

                    debugConsole.debugText("spawnManager", `[Maximizing] Consolidating ${creepsToRecycle.length} small ${role}s into a larger one in ${roomName}.`);
                    break; // Σταματάμε για αυτό το tick ώστε να αποφύγουμε μαζικό suicide
                }
            }
        });
    } // end of optimizeCreepSizes(roonName)
    /**
     * Αναλύει τις ανάγκες του δωματίου και αποφασίζει αν θα ζητήσει νέα creeps.
     */
    checkRoomNeeds(roomName: string): void {
        // Ενημέρωση των ορίων (limits) βάσει της τρέχουσας κατάστασης του δωματίου
        if (Game.time % SPAWN_CONSTANTS.SPAWN_MANAGER_CONFIG.POPULATION_LIMIT_REFRESH_RATE === 0 || !Memory.rooms[roomName][POPULATION_GLOBAL_CONFIG.MEMORY_KEY]) {
            this.populationManager.updateRoomLimits(roomName);
            this.optimizeCreepSizes(roomName);
        }
        const limits = Memory.rooms[roomName][POPULATION_GLOBAL_CONFIG.MEMORY_KEY];
        if (!limits) return;

        let cache = roomCache.in(roomName);
        // 1. Έλεγχος βάσει αριθμού Creeps (κυρίως για Harvesters σε Recovery/Early stage)

        if (limits[POPULATION_GLOBAL_CONFIG.MEMORY_KEY_CREEP]) {
            for (const role in limits[POPULATION_GLOBAL_CONFIG.MEMORY_KEY_CREEP]) {
                const activeCount = cache.myCreeps
                    .filter(c => c.memory.role === role).length;
                const targetCount = limits[POPULATION_GLOBAL_CONFIG.MEMORY_KEY_CREEP][role];
                const spawningCount = this.countSpawnCreepInRoom(roomName, role);
                const currentCount = activeCount + spawningCount;
                if (currentCount < targetCount) {
                    this.handleCountBasedNeed(roomName, role, currentCount, targetCount);
                }
            }
        }


        // 2. Έλεγχος βάσει Body Parts (για Scaling & Efficiency)
        if (limits[POPULATION_GLOBAL_CONFIG.MEMORY_KEY_PARTS]) {
            for (const role in limits[POPULATION_GLOBAL_CONFIG.MEMORY_KEY_PARTS]) {
                const targetParts = limits[POPULATION_GLOBAL_CONFIG.MEMORY_KEY_PARTS][role];
                const activeParts = this.countPartsInRoom(roomName, role);
                const spawningParts = this.countSpawningPartsInRoom(roomName, role);
                const currentParts = activeParts + spawningParts;
                this.handlePartsBasedNeed(roomName, role, currentParts, targetParts);
            }
        }
        // έλεγχος για σηκωμένες σημαίες αντικατάστασης

        const creepWithFlag = cache.myCreeps
            .filter(c => c.memory[SPAWN_CONSTANTS.NEED_REPLACEMENT_FLAG] === true);
        if (creepWithFlag && creepWithFlag.length === 0) {
            return;
        }

        const maxEnergyAvailable = Game.rooms[roomName].energyCapacityAvailable;

        creepWithFlag.forEach(creep => {
            if (creep.ticksToLive) {
                // έλεγχος αν το creep είναι ακόμα ζωντανό.
                if (creep.memory.role === ROLES.STATIC_HARVESTER) {
                    const body: BodyPartConstant[] = this.calculateBody(roomName, creep.memory.role, maxEnergyAvailable, 0);

                    this.addRoleToQueue(
                        roomName,
                        creep.memory.role,
                        this.getBodyCost(body),
                        body, { sourceId: creep.memory.sourceId, init: true }, creep.memory.targetRoom);
                    creep.memory[SPAWN_CONSTANTS.NEED_REPLACEMENT_FLAG] = false; // reset flag
                    // debugConsole.debugText("spawnManager", `Creep ${creep.name} is flagged for replacement. Requesting new ${creep.memory.role}.`);
                }
            } else {
                // εφόσον το creep είναι νεκρό, κλείνουμε τo flag ώστε να μην επηρεάζει το κώδικα, μέχρι να διαγραφεί από τη μνήμη
                creep.memory[SPAWN_CONSTANTS.NEED_REPLACEMENT_FLAG] = false;
                debugConsole.debugText("Spawn", "Βρέθηκε νεκρό creep με σημαία. Ακύρωση της σημαίας")
            }
        });

    } // end of checkRoomNeeds
    private countSpawnCreepInRoom(roomName: string, role: string): number {
        const room = Game.rooms[roomName];
        if (!room) return 0;

        const spawns = roomCache.in(roomName).groupedStructures[STRUCTURE_SPAWN] as StructureSpawn[];
        if (!spawns) {
            return 0;
            // Σε περίπτωση που δεν υπάρχουν spawn structure(κυρίως αρχή δωματίου)
        }
        let totalSpawningCreep = 0;

        for (const spawn of spawns) {
            if (!spawn.spawning) continue;

            const spawningName = spawn.spawning.name;
            const creepMemory = Memory.creeps[spawningName];
            const spawningRole = creepMemory ? creepMemory.role : null;

            if (spawningRole !== role) continue;

            const creep = Game.creeps[spawningName];
            if (creep) {
                totalSpawningCreep += 1;
            }
        }

        return totalSpawningCreep;
    }
    /**
 * Μετράει τα body parts των creeps που βρίσκονται σε διαδικασία spawn στο δωμάτιο για το δοθέν role.
 * @param {string} roomName
 * @param {string} role
 * @returns {number}
 */
    private countSpawningPartsInRoom(roomName: string, role: string): number {
        const room = Game.rooms[roomName];
        if (!room) return 0;

        const spawns = roomCache.in(roomName).groupedStructures[STRUCTURE_SPAWN] as StructureSpawn[];
        if (!spawns) {
            return 0;
            // Σε περίπτωση που δεν υπάρχουν spawn structure(κυρίως αρχή δωματίου)
        }
        let totalSpawningParts = 0;

        for (const spawn of spawns) {
            if (!spawn.spawning) continue;

            const spawningName = spawn.spawning.name;
            const creepMemory = Memory.creeps[spawningName];
            const spawningRole = creepMemory ? creepMemory.role : null;

            if (spawningRole !== role) continue;

            const creep = Game.creeps[spawningName];
            if (creep && Array.isArray(creep.body)) {
                totalSpawningParts += creep.body.length;
            }
        }

        return totalSpawningParts;
    } // end of countSpawingPartsInRoom
    /**
     * Διαχείριση αναγκών με βάση το ΠΛΗΘΟΣ των creeps (π.χ. Harvesters).
     */
    handleCountBasedNeed(roomName: string, role: creepRole, currentCount: number, targetCount: number) {
        const room = Game.rooms[roomName];
        if (!room) return;
        // Η ενέργεια του δωματίου(και ας μην υπάρχει στα extension τώρα).
        const maxEnergyAvailable = room.energyCapacityAvailable;
        const isRecovery = Memory.rooms[roomName][POPULATION_GLOBAL_CONFIG.MEMORY_KEY][POPULATION_GLOBAL_CONFIG.RECOVERY_KEY];
        let body = [];
        // Για να καλεσθεί η συνάρτηση σημαίνει ότι λείπει ένα creep του συγκεκριμμένου role.
        //console.log(isRecovery);
        for (let i = currentCount; i < targetCount; i++) {
            // Στο recovery, βγάζουμε άμεσα ό,τι αντέχει η τρέχουσα ενέργεια
            if (isRecovery) {
                body = this.calculateBody(roomName, role, 300, 0);
            } else {
                body = this.calculateBody(roomName, role, maxEnergyAvailable, 0);
            }
            if (role === ROLES.STATIC_HARVESTER) {
                this.handleStaticHarvesterNeed(roomName, this.getBodyCost(body), body);
            } else {
                this.addRoleToQueue(roomName, role, this.getBodyCost(body), body, { init: true });
            }

        }
    } // end of handleCountBasedNeed
    handleStaticHarvesterNeed(roomName: string, budget: number, body: BodyPartConstant[]) {
        const room = Game.rooms[roomName];
        const creepsInRoom = roomCache.in(roomName).myCreeps;
        const sources: Source[] = roomCache.in(roomName).sources;
        const roleName: creepRole = ROLES.STATIC_HARVESTER;
        for (const source of sources) {
            const harvesterAtSource = creepsInRoom
                .find(c =>
                    c.memory.role === roleName && c.memory.sourceId === source.id
                );

            if (!harvesterAtSource) {
                // Αν δεν έχει harvest σε αυτή την πηγή, δημιουργεί.
                this.addRoleToQueue(roomName, ROLES.STATIC_HARVESTER, budget, body, { sourceId: source.id, init: true });
                return;
            }
        }
    }
    /**
         * Διαχείριση αναγκών με βάση τα BODY PARTS (π.χ. Haulers, Upgraders, Builders).
         */
    handlePartsBasedNeed(roomName: string, role: creepRole, currentPartsCount: number, targetPartsCount: number) {
        const room = Game.rooms[roomName];
        if (!room) return;

        const maxEnergyAvailable = room.energyCapacityAvailable;
        const diffParts = targetPartsCount - currentPartsCount;
        if (diffParts <= 0) return; // Δεν χρειάζεται να κάνουμε τίποτα αν έχουμε ήδη αρκετά parts

        const isRecovery = Memory.rooms[roomName][POPULATION_GLOBAL_CONFIG.MEMORY_KEY][POPULATION_GLOBAL_CONFIG.RECOVERY_KEY];
        let body = [];
        if (role === ROLES.UPGRADER) {

            const upgraderCounter = roomCache.in(roomName).myCreeps.
                filter(c => c.memory.role === ROLES.UPGRADER).length;

            if (upgraderCounter > SPAWN_CONSTANTS.UPGRADER_LIMIT) {
                return;
            }
        }
        // 1. Περίπτωση Ελλείμματος (Deficit)
        if (currentPartsCount < targetPartsCount) {
            if (isRecovery) {
                body = this.calculateBody(roomName, role, 300, diffParts);
                this.addRoleToQueue(roomName, role, room.energyAvailable, body, { init: true });
                return;
            }
            body = this.calculateBody(roomName, role, maxEnergyAvailable, diffParts);
            this.addRoleToQueue(roomName, role, this.getBodyCost(body), body, { init: true });
        }


    } // end of handlePartsBasedNeed
    /**
    * Προσθήκη αιτήματος στην ουρά με κλειδωμένο προ-υπολογισμένο body.
    */
    public addRoleToQueue(roomName: string, role: creepRole, budget: number, body: BodyPartConstant[], memory = {}, targetRoom = ""): void {
        if (!body || body.length === 0) {
            debugConsole.debugText("Spawn", "empty body for " + role + " at " + roomName);
            return;
        }
        const request: SpawnRequest = {
            role: role,
            homeRoom: roomName,
            targetRoom: targetRoom || roomName,
            priority: SPAWN_CONSTANTS.PRIORITY[role] || 50,
            energyBudget: budget,
            body: body,
            memory: memory,
            addedAt: Game.time
        };
        //debugConsole.debugObject("spawnManager", "roleToQueue", request);
        this.queue.add(request);
    } // end of addRoleToQueue

    /**
     * Μετράει το σύνολο των ενεργών body parts ενός συγκεκριμένου τύπου σε ένα δωμάτιο.
     */
    countPartsInRoom(roomName: string, role: creepRole): number {
        const primaryPart = (role === ROLES.HAULER || role === ROLES.LD_HAULER) ? CARRY : WORK;
        let totalParts = 0;

        for (const c of Object.values(Game.creeps)) {
            if (
                c.memory.homeRoom === roomName &&
                c.memory.role === role &&
                (!c.ticksToLive || c.ticksToLive > c.memory[SPAWN_CONSTANTS.LEAD_TIME_KEY])
            ) {
                totalParts += c.getActiveBodyparts(primaryPart);
            }
        }

        return totalParts;
    } // end of countPartsInRoom
    /**
     * Επεξεργάζεται την ουρά και αναθέτει παραγωγή στα διαθέσιμα Spawns.
     */
    /**
     * Επεξεργάζεται την ουρά και αναθέτει παραγωγή στα διαθέσιμα Spawns.
     */
    processQueue() {
        if (this.queue.length === 0) return;
        //debugConsole.debugText("spawnManager", "Processing spawn queue... queue length: " + this.queue.length);
        this.queue.sort(); // Ταξινόμηση βάσει προτεραιότητας


        const request = this.queue.getAt(0);
        const spawn = this.findBestSpawn(request);
        //debugConsole.debugObject("spawn", "processQueue", request);




        if (spawn) {

            // Έλεγχος αν το δωμάτιο έχει ΑΥΤΗ τη στιγμή την ενέργεια για το συγκεκριμένο body
            const bodyCost = this.getBodyCost(request.body);
            if (spawn.room.energyAvailable < bodyCost) {
                // Anti-Energy-Stealing: Αν είναι το πρώτο στην ουρά (υψηλή προτεραιότητα), 
                // μπλοκάρουμε την παραγωγή άλλων μέχρι να μαζευτεί η ενέργεια.
                return;
            }

            const energyToUse = Math.min(spawn.room.energyAvailable, request.energyBudget || spawn.room.energyAvailable);
            const body = request.body;
            const name = `${request.role}_${request.homeRoom}_${Game.time % 10000}`;
            let mem = {
                role: request.role,
                homeRoom: request.homeRoom,
                targetRoom: request.targetRoom,
                ...request.memory
            };

            const result = spawn.spawnCreep(body, name, {
                memory: mem
            });

            if (result === OK) {
                debugConsole.debugText("spawnManager", `Spawning ${name} at ${spawn.name} for ${request.targetRoom}`);
                this.queue.removeAt(0);

            }
        }

    } // end of processQueue

    /**
   * Βρίσκει το καταλληλότερο Spawn για ένα αίτημα.
   */
    findBestSpawn(request: SpawnRequest): StructureSpawn | undefined {
        const spawns = Object.values(Game.spawns);

        // 1. Προτεραιότητα σε διαθέσιμα spawns του ίδιου δωματίου
        const localSpawn = spawns.find(
            s => s.room.name === request.targetRoom && !s.spawning
        );
        if (localSpawn) return localSpawn;

        // 2. Fallback σε άλλα δωμάτια (εκτός από βασικούς Harvesters)
        if (request.role !== ROLES.STATIC_HARVESTER && request.role !== ROLES.SIMPLE_HARVESTER) {
            return spawns.find(
                s => !s.spawning && Game.map.getRoomLinearDistance(s.room.name, request.targetRoom) <= 2
            );
        }

        return undefined;
    }

    /**
     * Υπολογίζει το βέλτιστο σώμα βάσει διαθέσιμης ενέργειας και ρόλου.
     */
    calculateBody(roomName: string, role: string, maxEnergy: number, diffParts: number): BodyPartConstant[] {
        let body: BodyPartConstant[] = [];
        const cache = roomCache.in(roomName);
        const hasRoads = cache.hasRoads;
        const hasLinks = cache.hasLinks;
        // const roomLevel = Memory.rooms[roomName] ? Memory.rooms[roomName][POPULATION_GLOBAL_CONFIG.ROOM_LEVEL_KEY] : 1;

        let parts = 0;
        let costPerUnit = 0;
        //console.log(role+" "+maxEnergy);
        switch (role) {

            case ROLES.STATIC_HARVESTER:
                diffParts = 5;
                body = [WORK, WORK, MOVE]; // Minimum base
                parts = 2;
                if (hasLinks) {
                    body.push(CARRY);// Αν έχουμε link, προσθέτουμε ένα CARRY για να μεταφέρουμε ενέργεια στο link.

                }
                // Οι Static Harvesters χρειάζονται max 5-6 WORK. Πάνω από 800 energy είναι overkill.
                while (this.getBodyCost(body) + BODYPART_COST[WORK] <= maxEnergy && parts < diffParts) {
                    body.push(WORK);
                    parts++;
                }
                break;
            case ROLES.SIMPLE_HARVESTER:
                diffParts = 5;
                parts = 0;
                while ((this.getBodyCost(body) + 250) <= maxEnergy && parts <= diffParts) {
                    body.push(WORK, CARRY, MOVE, MOVE);
                    parts++;
                }
                break;
            case ROLES.HAULER:
                // 2:1 ratio CARRY:MOVE αν υπάρχουν δρόμοι, 1:1 αν όχι
                parts = 0;
                costPerUnit = hasRoads ? 150 : 100; // [C,C,M] vs [C,M]
                while (this.getBodyCost(body) + costPerUnit <= maxEnergy && parts < diffParts) {
                    if (hasRoads) {
                        body.push(CARRY, CARRY, MOVE);
                        parts += 2;
                    } else {
                        body.push(CARRY, MOVE);
                        parts++;
                    }

                }
                break;
            case ROLES.UPGRADER:
                parts = 0;

                //console.log(maxEnergy);
                costPerUnit = (maxEnergy > 400) ? 350 : 250;

                while (this.getBodyCost(body) + costPerUnit <= maxEnergy && parts < diffParts) {

                    if (maxEnergy > 400) {
                        if ((diffParts - parts) === 1) {
                            body.push(WORK, CARRY, MOVE);
                            parts += 1;
                        } else {
                            body.push(WORK, WORK, CARRY, MOVE, MOVE);
                            parts += 2;
                        }
                    } else {
                        body.push(WORK, CARRY, MOVE, MOVE);
                        parts += 1;
                    }

                }
                break;

            case ROLES.BUILDER:
                parts = 0;
                while (this.getBodyCost(body) + 250 <= maxEnergy && parts < diffParts) {
                    body.push(WORK, CARRY, MOVE, MOVE);
                    parts++;
                }
                break;
            default:
                body = [WORK, CARRY, MOVE];
        }
        body.sort();
        return body;
    }
    /**
     * Υπολογίζει και επιστρέφει το συνολικό κόστος ενέργειας που απαιτείται
     * για τη δημιουργία ενός creep με το συγκεκριμένο σώμα (body).
     *
     * @param body - Ένας πίνακας με τα μέρη του σώματος (π.χ. `[WORK, CARRY, MOVE]`).
     * @returns Το συνολικό κόστος σε μονάδες ενέργειας.
     *
     * @example
     * ```ts
     * const cost = this.getBodyCost([WORK, CARRY, MOVE]); // Επιστρέφει 200
     * ```
     */
    getBodyCost(body: BodyPartConstant[]): number {
        // Αρχικοποίηση του μετρητή συνολικού κόστους
        let cost = 0;

        // Προσπέλαση κάθε body part και άθροιση του αντίστοιχου κόστους του
        for (const part of body) {
            cost += BODYPART_COST[part];
        }

        return cost;
    }
    /**
     * Καθαρισμός της Memory από νεκρά creeps.
     */
    cleanup(): void {
        if (Game.time % 100 === 0) {
            for (const name in Memory.creeps) {
                if (!Game.creeps[name]) {
                    delete Memory.creeps[name];
                }
            }
        }
    } // end of cleanUp
} // end of class SpawnManager
export default new SpawnManager();