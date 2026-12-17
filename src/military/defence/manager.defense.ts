import roomCache from '@/utils/utils.RoomCache';
import { DEFENCE } from '@/constants';
import debugConsole from "@/utils/utils.debugConsole";


class DefenceManager {
    private damagedStructures: Record<string, Structure[]> = {};

    /**
     * Η κύρια συνάρτηση ελέγχου των Towers σε ένα συγκεκριμένο δωμάτιο.
     * @param roomName Το όνομα του δωματίου που πρέπει να διαχειριστεί.
     */
    public run(roomName: string): void {
        // debugConsole.debugText("DefenceManager", "Start " + roomName);
        const room: Room = Game.rooms[roomName];
        if (!room)
            return;
        if (Game.time % DEFENCE.REFRESH_WALL_THRESHOLD_INTERVAL === 0) {
            this.refreshWallThreshold(room);
        }
        if (Game.time % DEFENCE.REPAIR_DEFENCE_INTERVAL === 0) {
            this.findDamagedStructures(roomName);
        }
        const cache = roomCache.in(roomName);
        const rawTowers = cache.groupedStructures ? cache.groupedStructures[STRUCTURE_TOWER] : null;
        const towers = rawTowers as StructureTower[];
        if (!towers || towers.length === 0)
            return;

        const hostiles = cache.hostileCreeps || room.find(FIND_HOSTILE_CREEPS);

        // Φιλτράρισμα και ταξινόμηση τραυματισμένων creeps (από τα πιο χτυπημένα στα λιγότερο)
        let woundedCreeps: Creep[] = cache.myCreeps ?
            cache.myCreeps
                .filter((creep: Creep) => creep.hits < creep.hitsMax)
                .sort((a: Creep, b: Creep) => (a.hits / a.hitsMax) - (b.hits / b.hitsMax))
            : [];

        for (const tower of towers) {
            // Έξυπνος έλεγχος energy - αποφυγή σπατάλης
            if (tower.store.getUsedCapacity(RESOURCE_ENERGY) === 0)
                continue;

            // 1. ΠΡΟΤΕΡΑΙΟΤΗΤΑ: Επίθεση σε εχθρούς
            if (hostiles.length > 0) {
                const target = this.findBestAttackTarget(tower, hostiles, room);
                if (target) {
                    tower.attack(target);
                    continue;
                }
            }

            // 2. ΔΕΥΤΕΡΗ ΠΡΟΤΕΡΑΙΟΤΗΤΑ: Θεραπεία τραυματισμένων creeps
            if (woundedCreeps.length > 0) {
                const mostInjured = woundedCreeps[0];
                if ((mostInjured.hitsMax - mostInjured.hits) < 5) {
                    woundedCreeps.shift();
                } else {
                    tower.heal(mostInjured);
                }
            }

            // 3. Έξυπνη επισκευή - μόνο όταν έχουμε αρκετή energy ή δεν υπάρχουν απειλές
            if (this.shouldRepair(tower, hostiles)) {
                const repairTarget = this.findBestTargetForTower(roomName, tower);
                if (repairTarget) {
                    tower.repair(repairTarget);
                }
            }
        }
    } // end of run
    private findBestTargetForTower(roomName: string, tower: StructureTower): AnyStructure | null {
        let damagedStructures=this.damagedStructures[roomName];
        if (!damagedStructures || damagedStructures.length===0) {
            return null;
        }
        let damStructure = this.damagedStructures[roomName][0] as AnyStructure;
        if (!damStructure) {
            return null;
        }
        const limit = Memory.rooms[roomName]["wallLimit"];
        let isDamaged = (damStructure.structureType === STRUCTURE_WALL || damStructure.structureType === STRUCTURE_RAMPART) ?
            damStructure.hits < limit :
            damStructure.hits < damStructure.hitsMax * DEFENCE.OTHER_REPAIR_HITS_RATIO;


        while (!damStructure || isDamaged === false) {
            this.damagedStructures[roomName].shift();
            if (this.damagedStructures[roomName].length === 0) {
                return null;
            }
            damStructure = this.damagedStructures[roomName][0] as AnyStructure;

            isDamaged = damStructure.structureType === STRUCTURE_WALL || damStructure.structureType === STRUCTURE_RAMPART ? damStructure.hits < limit : damStructure.hits < damStructure.hitsMax * DEFENCE.OTHER_REPAIR_HITS_RATIO;
        }
        return damStructure;
    } // end of findBestTargetForTower()
    private findDamagedStructures(roomName: string): void {
        const structures = roomCache.in(roomName).structures as AnyStructure[];
        const limit = Memory.rooms[roomName]["wallLimit"];
        const damagedStructures = structures.filter(structure => {
            if (structure.hits >= structure.hitsMax) return false;

            // Προτεραιότητα σε κρίσιμες δομές
            const criticalTypes = DEFENCE.CRITICAL_STRUCTURE_TYPES;

            if (criticalTypes.includes(structure.structureType)) {
                return true;
            }

            // Προστατευμένες δομές (τείχη/ramparts) - δυναμικά όρια
            if (structure.structureType === STRUCTURE_WALL ||
                structure.structureType === STRUCTURE_RAMPART) {

                return structure.hits < limit;
            }

            // Άλλες δομές (roads, containers κλπ)
            return structure.hits < structure.hitsMax * DEFENCE.OTHER_REPAIR_HITS_RATIO;
        }
        );

        if (damagedStructures.length === 0) {
            this.damagedStructures[roomName] = [];
        } else {
            // Ταξινόμηση βάσει προτεραιότητας
            damagedStructures.sort((a, b) => {
                const priorityA = this.getStructurePriority(a);
                const priorityB = this.getStructurePriority(b);

                if (priorityA !== priorityB) {
                    return priorityB - priorityA;
                }

                // Αν ίδια προτεραιότητα, επέλεξε το πιο κατεστραμμένο
                const damagePercentA = a.hits / a.hitsMax;
                const damagePercentB = b.hits / b.hitsMax;
                return damagePercentA - damagePercentB;
            });
            this.damagedStructures[roomName] = damagedStructures;
        }
    } // end of getDamagedStructures


    /**
     * Refreshes the target hit threshold for walls and ramparts in a room
     * using quantized step increments based on current average structure hits,
     * controller level, and RCL 8 storage energy reserves.
     *
     * @param room - Target Screeps room to evaluate.
     */
    private refreshWallThreshold(room: Room): void {
        if (!room) {
            return;
        }

        if (!room.memory) {
            room.memory = {} as RoomMemory;
        }

        if (typeof room.memory.wallLimit !== "number") {
            room.memory.wallLimit = DEFENCE.DEFAULT_WALL_LIMIT_HITS;
        }
        const structures = room
            .find(FIND_STRUCTURES)
            .filter(s => s.structureType === STRUCTURE_WALL || s.structureType === STRUCTURE_RAMPART);

        if (structures.length === 0) {
            return;
        }

        let totalHits = 0;
        for (const s of structures) {
            totalHits += s.hits;
        }
        const avgHits = totalHits / structures.length;

        const rcl = room.controller ? room.controller.level : 0;
        let baselineHits = avgHits;

        if (rcl > 0) {
            baselineHits = Math.max(rcl * DEFENCE.WALL_STEP_HITS, baselineHits);
        }

        const quantizedHits = Math.floor(baselineHits / DEFENCE.WALL_STEP_HITS) * DEFENCE.WALL_STEP_HITS;

        const isRichRcl8 =
            rcl === 8 &&
            room.storage != null &&
            room.storage.store.getUsedCapacity(RESOURCE_ENERGY) > DEFENCE.RCL8_RICH_ENERGY_THRESHOLD;

        const increment = isRichRcl8 ? DEFENCE.RCL8_RICH_WALL_STEP_HITS : DEFENCE.WALL_STEP_HITS;
        const nextLimit = Math.min(quantizedHits + increment, DEFENCE.MAX_WALL_LIMIT_HITS);

        room.memory.wallLimit = nextLimit;
    }

    /**
     * Βρίσκει τον καλύτερο στόχο για επίθεση
     */
    private findBestAttackTarget(tower: StructureTower, hostiles: Creep[], room: Room): Creep | null {
        // Προτεραιότητα σε επικίνδυνους εχθρούς (με attack parts)
        const dangerous = hostiles.filter(creep =>
            creep.getActiveBodyparts(ATTACK) > 0 ||
            creep.getActiveBodyparts(RANGED_ATTACK) > 0 ||
            creep.getActiveBodyparts(HEAL) > 0 ||
            creep.getActiveBodyparts(WORK) > 0
        );

        const targets = dangerous.length > 0 ? dangerous : hostiles;
        const criticalTypes = DEFENCE.CRITICAL_STRUCTURE_TYPES;
        // Βελτιωμένη επιλογή: προτεραιότητα σε εχθρούς που επιτίθενται σε κρίσιμες δομές
        const criticalStructures = room.find(FIND_MY_STRUCTURES, {
            filter: structure => {
                return criticalStructures.includes(structure.structureType);
            }
        });

        // Βρες εχθρούς που απειλούν κρίσιμες δομές
        const attackers: Creep[] = [];
        for (const hostile of targets) {
            for (const structure of criticalStructures) {
                if (hostile.pos.getRangeTo(structure) <= 5) {
                    attackers.push(hostile);
                    break;
                }
            }
        }

        // Αν υπάρχουν εχθροί που απειλούν κρίσιμες δομές, επιλέγουμε από αυτούς
        if (attackers.length > 0) {
            return tower.pos.findClosestByRange(attackers);
        }

        // Αλλιώς, επιλέγουμε τον πιο κοντινό από τους targets
        return tower.pos.findClosestByRange(targets);
    }

    public isWarModeActive(room: Room): boolean {
        // TODO: Να ενημερώνει για την κατάσταση
        return false;
    } // end of isWarModeActive

    /**
     * Καθορίζει αν πρέπει να γίνει επισκευή βάσει energy και απειλών
     */
    private shouldRepair(tower: StructureTower, hostiles: Creep[]): boolean {
        // Αν υπάρχουν εχθροί, επισκευή μόνο με υψηλή energy
        if (hostiles.length > 0) {
            return tower.store.getUsedCapacity(RESOURCE_ENERGY) > tower.store.getCapacity(RESOURCE_ENERGY) * DEFENCE.HOSTILE_REPAIR_ENERGY_RATIO;
        }

        // Χωρίς εχθρούς, επισκευή με οποιαδήποτε energy
        return tower.store.getUsedCapacity(RESOURCE_ENERGY) > 0;
    }


    /**
     * Επιστρέφει την προτεραιότητα μιας δομής (υψηλότερος αριθμός = υψηλότερη προτεραιότητα)
     */
    private getStructurePriority(structure: AnyStructure): number {
        const priorities: { [key: string]: number } = {
            [STRUCTURE_SPAWN]: 100,
            [STRUCTURE_TOWER]: 90,
            [STRUCTURE_STORAGE]: 85,
            [STRUCTURE_TERMINAL]: 80,
            [STRUCTURE_EXTENSION]: 75,
            [STRUCTURE_LAB]: 70,
            [STRUCTURE_FACTORY]: 65,
            [STRUCTURE_POWER_SPAWN]: 60,
            [STRUCTURE_OBSERVER]: 55,
            [STRUCTURE_NUKER]: 50,
            [STRUCTURE_CONTAINER]: 40,
            [STRUCTURE_LINK]: 35,
            [STRUCTURE_ROAD]: 30,
            [STRUCTURE_RAMPART]: 20,
            [STRUCTURE_WALL]: 10
        };

        return priorities[structure.structureType] || 5;
    }

} // end of class

export default new DefenceManager();