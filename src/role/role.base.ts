/**
 * MODULE: Role Base Class
 * Version: 1.2.1
 * Author: Screeps Architect
 * Description: Η βασική κλάση από την οποία κληρονομούν όλοι οι ρόλοι των Creeps.
 * Περιλαμβάνει κοινές λειτουργίες κίνησης, συλλογής ενέργειας και διαχείρισης κύκλου ζωής.
 * * CHANGELOG:
 * 1.2.1: Σταθεροποίηση του upgrade range εντός της συνάρτησης upgradeController.
 * 1.2.0: Πλήρης αναδιάρθρωση JSDoc, βελτιστοποίηση CPU cycles και προσθήκη ασφαλειών.
 * 1.1.2: Εισαγωγή μεταβλητής CREEP_SPAWN_TIME αντί για hardcoded τιμή.
 * 1.1.1: Προσθήκη μεθόδου getSpawningDuration.
 * 1.1.0: Μετονομασία manageLifecycle & getRetirementThreshold.
 */

import movementManager from '@/manager.movement';
import { SPAWN_CONSTANTS } from "@/constants";
import { ICreepRole } from "@/role/manager.role";
import roomCache from "@/utils/utils.RoomCache";


abstract class BaseRole implements ICreepRole {
    public creep: Creep;
    /**
     * Αρχικοποίηση της βασικής κλάσης.
     * @param {Creep} creep - Το αντικείμενο του creep από το Game.creeps.
     */
    constructor(creep: Creep) {
        /** @type {Creep} */
        this.creep = creep;
    }
    run(): void {
        throw new Error("Method not implemented.");
    }

    /**
     * Επιστρέφει το ελάχιστο όριο ζωής (Ticks to Live).
     * Αν το creep πέσει κάτω από αυτό, θεωρείται "προς απόσυρση".
     * @returns {number}
     */
    getRetirementThreshold(): number {
        return SPAWN_CONSTANTS.SPAWN_MANAGER_CONFIG.DEFAULT_RETIREMENT_THRESHOLD;// 30;
    }

    /**
     * Διαχειρίζεται τον κύκλο ζωής του creep (Recycling logic).
     * Αν το TTL είναι χαμηλό, το στέλνει για ανακύκλωση για να ανακτηθούν resources.

     * @returns {boolean} True αν το creep έχει μπει σε φάση ανακύκλωσης.
     */
    manageLifecycle(): boolean {
        // Αν το creep είναι ήδη σε κατάσταση ανακύκλωσης, δεν συνεχίζουμε το υπόλοιπο logic
        if (this.creep.memory.role === "to_be_recycled") {
            return true;
        }
        this.initialiseLifecycle();
        // Έλεγχος αν πλησιάζει το τέλος της ζωής του
        if (this.creep.ticksToLive < this.getRetirementThreshold()) {
            // Αν έχουμε ορίσει container ανακύκλωσης, ξεκινάμε τη διαδικασία

            this.creep.memory.role = "to_be_recycled";
            this.creep.say('♻️ Retirement');
            return true;
        }

        return false;
    } // end of manageLifeCycle
    /**
         * Εκτελείται μία φορά όταν το creep φτάσει στη θέση του.
         */
    initialiseLifecycle(): void {
        if (this.creep.memory.init === true) {
            this.creep.memory[SPAWN_CONSTANTS.LEAD_TIME_KEY] = this.getSpawningDuration() + 15;
            delete this.creep.memory.init;
        }
    }
    /**
     * Μεταφέρει το creep στο δωμάτιο "βάσης" (homeRoom).
     * Χρήσιμο για creeps που δραστηριοποιούνται σε remote rooms.
     * @returns {boolean} True αν το creep εκτελεί κίνηση προς το homeRoom.
     */
    travelToHomeRoom(): boolean {
        const homeRoom = this.creep.memory.homeRoom;
        if (!homeRoom) return false;

        if (this.creep.room.name !== homeRoom || this.isAtEdge()) {
            movementManager.smartMove(this.creep, new RoomPosition(25, 25, homeRoom), 20);
            return true;
        }
        return false;
    } // end of travelToHomeRoom

    /**
     * Μεταφέρει το creep στο δωμάτιο-στόχο (targetRoom).
     * @returns {boolean} True αν το creep εκτελεί κίνηση προς το targetRoom.
     */
    travelToTargetRoom(): boolean {
        const targetRoom = this.creep.memory.targetRoom;
        if (!targetRoom)
            return false;

        if (this.creep.room.name !== targetRoom || this.isAtEdge()) {
            movementManager.smartMove(this.creep, new RoomPosition(25, 25, targetRoom), 20);
            return true;
        }
        return false;
    }

    /**
     * Ελέγχει αν το creep βρίσκεται στα όρια του δωματίου (exit tiles).
     * @returns {boolean}
     */
    isAtEdge(): boolean {
        const { x, y } = this.creep.pos;
        return x === 0 || x === 49 || y === 0 || y === 49;
    }

    /**
     * Κεντρική μέθοδος συλλογής ενέργειας με σειρά προτεραιότητας:
     * 1. Links -> 2. Containers/Storage -> 3. Dropped -> 4. Ruins -> 5. Harvesting.
     * @returns {boolean} True αν το creep βρήκε πηγή και κινείται/συλλέγει.
     */
    getEnergy(): boolean {
        if (this.getEnergyFromLink())
            return true;
        if (this.getEnergyFromContainersorStorage())
            return true;
        if (this.getEnergyFromDroppedEnergy())
            return true;
        if (this.getEnergyFromRuins())
            return true;
        return this.gotoHarvesting();
    }

    /**
     * Συλλογή ενέργειας από κοντινά Links (εμβέλεια 3).
     * @param {ResourceConstant} [resource=RESOURCE_ENERGY]
     * @returns {boolean}
     */
    getEnergyFromLink(resource: ResourceConstant = RESOURCE_ENERGY): boolean {
        const link = this.creep.pos.findInRange(FIND_MY_STRUCTURES, 3, {
            filter: (s) => s.structureType === STRUCTURE_LINK && s.store[resource] > (this.creep.store.getCapacity() / 3)
        })[0];

        if (link) {
            if (this.creep.pos.isNearTo(link)) {
                this.creep.withdraw(link, resource);
            } else {
                movementManager.smartMove(this.creep, link, 1);
            }
            return true;
        }
        return false;
    }

    /**
     * Ανάληψη ενέργειας από Containers ή το Storage του δωματίου.
     * @param {ResourceConstant} [resource=RESOURCE_ENERGY]
     * @returns {boolean}
     */
    getEnergyFromContainersorStorage(resource: ResourceConstant = RESOURCE_ENERGY): boolean {
        const containers: StructureContainer[] = roomCache.in(this.creep.room.name).containers;
        const storage: StructureStorage | null = this.creep.room.storage || null;
        let stores: (StructureContainer | StructureStorage)[] = [...containers];
        if (storage)
            stores.push(storage);

        stores = stores.filter(
            s => s.store[resource] > (this.creep.store.getCapacity() * 0.3)
        );


        if (stores.length === 0)
            return false;
        const target = this.creep.pos.findClosestByRange(stores);



        if (target) {
            if (this.creep.pos.inRangeTo(target, 1)) {
                this.creep.withdraw(target, resource);
            } else {
                movementManager.smartMove(this.creep, target, 1);
            }
            return true;
        }
        return false;
    }

    /**
     * Αναζήτηση για Minerals (εκτός ενέργειας) σε Containers.
     * @returns {boolean}
     */
    getAnyMineralFromContainers() {
        const containers: StructureContainer[] = roomCache.
            in(this.creep.room.name).
            containers.filter(
                (s: StructureContainer) =>
                    Object.keys(s.store).some(res => res !== RESOURCE_ENERGY && s.store[res as ResourceConstant] > 0)
            );
        const target = this.creep.pos.findClosestByRange(containers);

        if (target) {
            const resourceType = Object.keys(target.store).find(res => res !== RESOURCE_ENERGY && target.store[res as ResourceConstant] > 0) as ResourceConstant | undefined;
            if (resourceType) {
                if (this.creep.pos.inRangeTo(target, 1)) {
                    this.creep.withdraw(target, resourceType);
                } else {
                    movementManager.smartMove(this.creep, target, 1);
                }
                return true;
            }
        }
        return false;
    }

    /**
     * Συλλογή ενέργειας από το έδαφος (Dropped Energy).
     * @returns {boolean}
     */
    getEnergyFromDroppedEnergy(): boolean {
        const dropped = roomCache.in(this.creep.room.name).droppedEnergy.filter((r: { amount: number }) => r.amount > 40);
        const target: (Resource<ResourceConstant> | null) = this.creep.pos.findClosestByRange(dropped);
        if (target) {
            if (this.creep.pos.inRangeTo(target, 1)) {
                this.creep.pickup(target);
            } else {
                movementManager.smartMove(this.creep, target, 1);
            }
            return true;
        }
        return false;
    }

    /**
     * Συλλογή ενέργειας από ερείπια (Ruins).
     * @returns {boolean}
     */
    getEnergyFromRuins(): boolean {
        const ruins = roomCache.in(this.creep.room.name).ruins.filter(s => s.store[RESOURCE_ENERGY] > 40);
        const target: Ruin = this.creep.pos.findClosestByRange(ruins);


        if (target) {
            if (this.creep.pos.inRangeTo(target, 1)) {
                this.creep.withdraw(target, RESOURCE_ENERGY);
            } else {
                movementManager.smartMove(this.creep, target, 1);
            }
            return true;
        }
        return false;
    }

    /**
     * Χειροκίνητη εξόρυξη από πηγή (Harvesting).
     * @returns {boolean}
     */
    gotoHarvesting() {
        const sources = roomCache.in(this.creep.room.name).sources;
        const source: Source = this.creep.pos.findClosestByRange(sources);

        if (source) {
            if (this.creep.pos.inRangeTo(source, 1)) {

                this.creep.harvest(source);
            } else {

                movementManager.smartMove(this.creep, source, 1);
            }
            return true;
        }


        return false;
    }

    /**
     * Γέμισμα των Spawns και των Extensions με ενέργεια.
     * @returns {boolean}
     */
    fillSpawnExtension(): boolean {
        let structures = [];
        let spawns = roomCache.in(this.creep.room.name).groupedStructures[STRUCTURE_SPAWN];
        if (spawns) structures.push(...spawns);

        let extensions = roomCache.in(this.creep.room.name).groupedStructures[STRUCTURE_EXTENSION];
        if (extensions) structures.push(...extensions);

        structures = structures.filter(
            s => s.store.getFreeCapacity(RESOURCE_ENERGY) > 0);


        const target = this.creep.pos.findClosestByRange(structures);

        if (target) {

            if (this.creep.pos.inRangeTo(target, 1)) {
                this.creep.transfer(target, RESOURCE_ENERGY);
            } else {
                movementManager.smartMove(this.creep, target, 1);

            }
            return true;
        }
        return false;
    }

    /**
     * Κατασκευή κτιρίων (Construction Sites) με προτεραιότητα σε κρίσιμα κτίρια (όχι δρόμους).
     * @returns {boolean}
     */
    buildStructures(): boolean {
        // Πρώτα κτίζουμε τα πάντα εκτός από δρόμους
        let targets = roomCache.in(this.creep.room.name).constructionSites.filter(s => s.structureType !== STRUCTURE_ROAD);
        // Αν δεν υπάρχουν άλλα κτίρια, κτίζουμε τους δρόμους
        if (targets.length === 0) {
            targets = roomCache.in(this.creep.room.name).constructionSites.filter(s => s.structureType === STRUCTURE_ROAD);
        }

        if (targets.length > 0) {
            const target: (ConstructionSite | null) = this.creep.pos.findClosestByRange(targets);
            this.creep.say("bulid");
            if (target) {
                if (this.creep.pos.inRangeTo(target, 3)) {
                    this.creep.build(target);
                } else {
                    movementManager.smartMove(this.creep, target, 3);
                }
                return true;
            }
        }
        return false;
    }

    /**
     * Αναβάθμιση του Controller του δωματίου.
     * @returns {boolean}
     */
    upgradeController(): boolean {
        const controller: StructureController = this.creep.room.controller;
        if (controller) {
            const range = 3;
            if (this.creep.pos.inRangeTo(controller, range)) {
                this.creep.upgradeController(controller);
            } else {
                movementManager.smartMove(this.creep, controller, range);
            }
            return true;
        }
        return false;
    }

    /**
     * Διαχείριση κυκλοφοριακού. Αν το creep εμποδίζει κάποιο σημαντικότερο creep, παραμερίζει.
     * @returns {boolean} True αν το creep έκανε κίνηση παραμερισμού.
     */
    checkYield(): boolean {
        const priorityRoles = ['LDHarvester', 'hauler', 'supporter'];

        // Εύρεση creep σε απόσταση 1 που ίσως εμποδίζεται
        const blocker = this.creep.pos.findInRange(FIND_MY_CREEPS, 1).find(
            c => c.id !== this.creep.id && priorityRoles.includes(c.memory.role) && c.fatigue === 0
        );

        if (!blocker) return false;

        // Αν όντως κλείνουμε το δρόμο, προσπαθούμε να βρούμε κενό tile γύρω μας
        if (movementManager.isBlockingPath(this.creep)) {
            const directions = [TOP, TOP_RIGHT, RIGHT, BOTTOM_RIGHT, BOTTOM, BOTTOM_LEFT, LEFT, TOP_LEFT];
            for (let dir of directions) {
                const nx = this.creep.pos.x + (dir === RIGHT || dir === TOP_RIGHT || dir === BOTTOM_RIGHT ? 1 : dir === LEFT || dir === TOP_LEFT || dir === BOTTOM_LEFT ? -1 : 0);
                const ny = this.creep.pos.y + (dir === BOTTOM || dir === BOTTOM_RIGHT || dir === BOTTOM_LEFT ? 1 : dir === TOP || dir === TOP_RIGHT || dir === TOP_LEFT ? -1 : 0);

                if (nx >= 0 && nx <= 49 && ny >= 0 && ny <= 49) {
                    const terrain = this.creep.room.getTerrain().get(nx, ny);
                    if (terrain !== TERRAIN_MASK_WALL) {
                        const isBlocked = this.creep.room.lookForAt(LOOK_STRUCTURES, nx, ny).some((s: Structure) => {
                            // Κτίρια που εμποδίζουν την κίνηση (εκτός από τα δικά μας ramparts)
                            const isObstacle = s.structureType !== STRUCTURE_ROAD &&
                                s.structureType !== STRUCTURE_CONTAINER &&
                                s.structureType !== STRUCTURE_LINK;

                            if (!isObstacle) return false;
                            if (s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my) return false;

                            return true;
                        });

                        if (!isBlocked) {
                            this.creep.move(dir);
                            this.creep.say('🚧 Yield');
                            return true;
                        }
                    }
                }
            }
        }
        return false;
    }

    /**
     * Υπολογίζει πόσα ticks χρειάστηκαν για την κατασκευή του Creep.
     * @returns {number} Ο συνολικός χρόνος σε ticks (body length * 3).
     */
    getSpawningDuration(): number {
        if (!this.creep || !this.creep.body) return 0;
        // Το CREEP_SPAWN_TIME είναι συνήθως 3, αλλά καλό είναι να το έχουμε ως global constant
        const spawnTimeConstant = (typeof CREEP_SPAWN_TIME !== 'undefined') ? CREEP_SPAWN_TIME : 3;
        return this.creep.body.length * spawnTimeConstant;
    }
}

export default BaseRole;