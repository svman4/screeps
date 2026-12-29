/**
 * MODULE: Population Manager
 * ΠΕΡΙΓΡΑΦΗ: Διαχειρίζεται τα όρια πληθυσμού και την κατάσταση Recovery ανά δωμάτιο.
 * VERSION 2.6.1: Διόρθωση λογικής ελέγχου για τα links στην _calculateCarryQuota ώστε να καλύπτει σωστά την περίπτωση με ακριβώς τα απαιτούμενα links.
 * *VERSION 2.6.1
 * bugfix: Διόρθωση λογικής ελέγχου για τα links στην _calculateCarryQuota ώστε να καλύπτει σωστά την περίπτωση με ακριβώς τα απαιτούμενα links.    
 * * VERSION 2.6.0
 * - Refactoring: Διαχωρισμός των limits σε 'creeps' (αριθμός creeps) και 'parts' (άθροισμα body parts).
 * - Οι Harvesters πλέον υπολογίζονται βάσει επιθυμητού αριθμού creeps ανά πηγή.
 * * VERSION 2.5.0
 * - Feature: Υλοποίηση της checkIfRoomHaveRoads για δυναμικό έλεγχο υποδομών.
 * - Refactoring: Προσθήκη HAVE_ROAD_KEY στο GLOBAL_CONFIG.
 * * VERSION 2.4.0
 * - Refactoring: Διαχωρισμός ρυθμίσεων σε GLOBAL_CONFIG και MODULE_CONFIG για καλύτερη διαλειτουργικότητα.
 * * VERSION 2.3.0
 * - Refactoring: Μεταφορά του ονόματος κλειδιού Memory (populationLimits) στο CONFIG.
 * * VERSION 2.2.0
 * - Refactoring: Μεταφορά των σταθερών (constants) εκτός κλάσης για μελλοντική εξαγωγή σε config module.
 * - Καθαρισμός του constructor για καλύτερη τήρηση των αρχών προγραμματισμού.
 *  * VERSION 2.1.0
 * - Βελτίωση Recovery Mode: Προσθήκη ελάχιστου Upgrader για αποφυγή downgrade.
 * - Δυναμικός υπολογισμός εισοδήματος πηγών (Source Income) βάσει RCL (1500 vs 3000 energy).
 * - Ενσωμάτωση "Padding" στα Quotas για να καλύπτονται οι απώλειες κατά τη μεταφορά.
 * VERSION 2.0.0
 * - Μετάβαση από "Πλήθος Creeps" σε "Quotas Body Parts" (Work/Carry Quotas).
 * - Δυναμικός υπολογισμός Net Income και κατανομή WORK parts σε Builders/Upgraders.
 * - Υπολογισμός Carry Quota βάσει πραγματικών αποστάσεων (Pathfinding) από το Anchor (Storage ή Spawn).
 * - Εισαγωγή Economic Balancing Constants για αποφυγή magic numbers.
 * * VERSION 1.5.0
 * - Δημιουργία Link.
 * VERSION 1.4.0
 * - Refactored σε εξειδικευμένες μεθόδους για ευαναγνωσία.
 * - Ενσωμάτωση Builder-as-Upgrader στρατηγικής.
 * VERSION 1.2.0 Προσθήκη λειτουργία containers. 
 * - Αν υπάρχει έστω και ένα container τότε αλλάζει η διαχείριση του πληθυσμού.
 * VERSION 1.1.0 Ακύρωση λειτουργίας storageContainer
 */
import { ROLES, POPULATION_MODULE_CONFIG, POPULATION_GLOBAL_CONFIG } from "@/constants";
import debugConsole from "@/utils/utils.debugConsole";

import roomCache from '@/utils/utils.RoomCache';
import { FSMMemory, FSM } from '@/utils/utils.fsm';
export interface IContext {
    room: Room,
    sources: Source[],
    spawns: StructureSpawn[];
    storage: StructureStorage,
    hasConstruction: boolean,
    level: number,
    hasContainers: boolean,
    isRecovery: boolean,

}
const ROOM_MEMORY_FSM_POPULATION_STATE_KEY = "populationFsmState";

const populationManagerStates = new FSM({

    'earlyGameEra': function () {
        const context = this._createContext(this.room);
        //TODO να δημιουργεί μόνο simpleHarvester που να μην προσπαθούν να τραβήξουν από τυχόν container. Νομίζω καλό θα ήταν οι simpleHarvester να είναι όσα workpart χρειάζονται για να αδειάσουν οι πηγές επί δύο.Μιας και οι περισσότεροι δε θα κάνουν harvesting αλλά building ή upgrader ή θα είναι σε διαδρομοί.
        //TODO από το earlyGameEra να φεύγει όταν μπορούν να φτιαχτούν ολόκληροι staticHarvester με 5 work parts. Και τότε θα πηγαίνουμε στην containerEra.
        if (context.isRecovery) {
            populationManagerStates.transition(this, 'recoveryTime', this.room.memory, ROOM_MEMORY_FSM_POPULATION_STATE_KEY);
            return populationManagerStates.states['recoveryTime'].call(this); // Αμέσως εκτέλεση της νέας εποχής

        }

        // Αν controller level πάνω από 1 -> μετάβαση σε noContainerEra
        if (context.level >= 2) {
            populationManagerStates.transition(this, 'noContainerEra', this.room.memory, ROOM_MEMORY_FSM_POPULATION_STATE_KEY);
            console.log(`[PopulationManager] Room ${this.room.name} transitioned to noContainerEra`);
            return populationManagerStates.states['noContainerEra'].call(this); // Αμέσως εκτέλεση της νέας εποχής           			

        }
        return this._getEarlyGameLimits(context);
    },
    'noContainerEra': function () {
        const context = this._createContext(this.room);

        if (context.isRecovery) {
            populationManagerStates.transition(this, 'recoveryTime', this.room.memory, ROOM_MEMORY_FSM_POPULATION_STATE_KEY, true);
            return populationManagerStates.states['recoveryTime'].call(this); // Αμέσως εκτέλεση της νέας εποχής           

        }

        // Αν πέσαμε πίσω στο RCL 1
        if (context.level < 2) {
            populationManagerStates.transition(this, 'earlyGameEra', this.room.memory, ROOM_MEMORY_FSM_POPULATION_STATE_KEY);
            console.log(`[PopulationManager] Room ${this.room.name} reverted to earlyGameEra`);
            return populationManagerStates.states['earlyGameEra'].call(this); // Αμέσως εκτέλεση της νέας εποχής    

        }
        // TODO έλεγχος για το πότε θα αλλάζει η εποχή σε containerEra. Προς το παρόν δεν αλλάζει ποτέ
        // if (context.hasContainers) {
        //     populationManagerStates.transition(this, 'containerEra', this.room.memory, ROOM_MEMORY_FSM_POPULATION_STATE_KEY);
        //     console.log(`[PopulationManager] Room ${this.room.name} transitioned to containerEra`);
        //     return populationManagerStates.states['containerEra'].call(this); // Αμέσως εκτέλεση της νέας εποχής    

        // }
        //---------------
        return this._getNoContainerLimits(context);
    },
    'containerEra': function () {
        const context = this._createContext(this.room);

        if (context.isRecovery) {
            populationManagerStates.transition(this, 'recoveryTime', this.room.memory, ROOM_MEMORY_FSM_POPULATION_STATE_KEY);
            return populationManagerStates.states['recoveryTime'].call(this); // Αμέσως εκτέλεση της νέας εποχής    

        }

        if (!context.hasContainers && !context.storage) {
            populationManagerStates.transition(this, 'noContainerEra', this.room.memory, ROOM_MEMORY_FSM_POPULATION_STATE_KEY);
            console.log(`[PopulationManager] Room ${this.room.name} reverted to noContainerEra`);
            return populationManagerStates.states['noContainerEra'].call(this); // Αμέσως εκτέλεση της νέας εποχής    

        }

        if (context.storage) {
            populationManagerStates.transition(this, 'storageEra', this.room.memory, ROOM_MEMORY_FSM_POPULATION_STATE_KEY);
            console.log(`[PopulationManager] Room ${this.room.name} transitioned to storageEra`);
            return populationManagerStates.states['storageEra'].call(this); // Αμέσως εκτέλεση της νέας εποχής    			

        }
        return this._getContainerLimits(context);
    },
    'storageEra': function () {
        const context = this._createContext(this.room);

        if (context.isRecovery) {
            populationManagerStates.transition(this, 'recoveryTime', this.room.memory, ROOM_MEMORY_FSM_POPULATION_STATE_KEY);
            console.log(`[PopulationManager] Room ${this.room.name} entered recoveryTime`);
            return populationManagerStates.states['recoveryTime'].call(this); // Αμέσως εκτέλεση της νέας εποχής    			

        }

        if (!context.storage) {
            populationManagerStates.transition(this, 'containerEra', this.room.memory, ROOM_MEMORY_FSM_POPULATION_STATE_KEY);
            console.log(`[PopulationManager] Room ${this.room.name} reverted to containerEra`);
            populationManagerStates.states['containerEra'].call(this); // Αμέσως εκτέλεση της νέας εποχής    			
            return;
        }
        return this._getStorageLimits(context);

    },
    'recoveryTime': function () {
        const context = this._createContext(this.room);
        if (!context.isRecovery) {
            populationManagerStates.transition(this, 'earlyGameEra', this.room.memory, ROOM_MEMORY_FSM_POPULATION_STATE_KEY);
            console.log(`[PopulationManager] Room ${this.room.name} entered earlyGameEra`);
            return populationManagerStates.states['earlyGameEra'].call(this); // Αμέσως εκτέλεση της νέας εποχής    			

        }
        // -------------------------------------------
        const answer = this._getRecoveryLimits(context);
        //debugConsole.debugObject("updateRoomLimits", "test", answer);
        return answer;

    }
}); // end of populationManagerHarvesterStates


export class PopulationManager {
    room!: Room;

    /**
     * Υπολογίζει τα διαθέσιμα energy per tick για την δημιουργία κατάλληλων worker
     * @return energyPerTick
     */
    private calculateAvailableEnergyPerTick(context: IContext): number {
        const INCOME_PER_SOURCE = (context.room.controller) ? 10 : 5; //energyPerTick

        //TODO να υπολογίζει πόσα Works Parts μπορούμε να χρησιμοποιήσουμε βάσει του room.memory.energyNetFlow Και να δούμε τι θα κάνουμε όταν δεν υπάρχει.



        const totalIncome = context.sources.length * INCOME_PER_SOURCE;
        let availableEnergyPerTick = totalIncome - POPULATION_MODULE_CONFIG.MAINTENANCE_BUFFER;
        // TODO Να υπολογίζει την ανάγκη για συντήρηση του δωματίου. ROADS, RAMPART Κτλ.
        // TODO ΝΑ υπολογίζει την ανάγκη για αναβάθμιση των τοιχών (CONSTRUCTED WALL)
        if (context.storage) {
            const energy = context.storage.store[RESOURCE_ENERGY];
            const storageCapacity = context.storage.store.getCapacity();
            const fillPercent = energy / storageCapacity;

            if (fillPercent > POPULATION_MODULE_CONFIG.SURPLUS_THRESHOLD) {
                const surplusBonus = Math.floor((fillPercent - POPULATION_MODULE_CONFIG.SURPLUS_THRESHOLD) * POPULATION_MODULE_CONFIG.SURPLUS_SCALER);
                availableEnergyPerTick += surplusBonus;
            }
        }

        return Math.max(availableEnergyPerTick, 1);
    } // end of calculateAvailableEnergyPerTick
    /**
     * Κατανομή των διαθέσιμων WORK parts σε Builders και Upgraders (Μπαίνουν στη λίστα 'parts').
     */
    private _distributeWorkQuotas(context: IContext, limits: IPopulationLimits) {
        let availableEnergyPerTick = this.calculateAvailableEnergyPerTick(context); // πόσα energy ανά tick μπορούμε να χρησιμοποιήσουμε.
        //debugConsole.debugObject("PopulationManager", "context ", context);
        //debugConsole.debugText("PopulationManager", "" + availableEnergyPerTick);
        let builderWork = 0;
        let upgraderWork = 1 * POPULATION_MODULE_CONFIG.UPGRADE_EFFICIENCY; // Το λιγότερο 1 work για upgrade.

        if (context.hasConstruction) {
            builderWork = (availableEnergyPerTick - upgraderWork) / POPULATION_MODULE_CONFIG.BUILDING_EFFICIENCY;
            availableEnergyPerTick -= builderWork * POPULATION_MODULE_CONFIG.BUILDING_EFFICIENCY;

        }

        upgraderWork = availableEnergyPerTick / POPULATION_MODULE_CONFIG.UPGRADE_EFFICIENCY;;

        if (context.level === 8) {
            upgraderWork = Math.min(upgraderWork, POPULATION_MODULE_CONFIG.MAX_UPGRADER_WORK_RCL8);
        }


        limits.parts[ROLES.UPGRADER] = Math.max(Math.floor(upgraderWork), 1);
        limits.parts[ROLES.BUILDER] = Math.floor(builderWork);
        debugConsole.debugObject("PopulationManager", "limits ", limits);
    } // end of _distributeWorkQuotas

    /**
     * Υπολογισμός CARRY parts για Haulers βασισμένος σε Round-trip Distance.
     */
    private _calculateCarryQuota(context: IContext): number {
        var cache = roomCache.in(context.room.name);
        const target = cache.center;
        if (!target) return 10;

        const FALLBACK_DISTANCE = 25;
        const ENERGY_INCOME_TICK = 10;

        let totalCarryRequired = 0;
        /**
         * Τα carry που χρειάζονται από τις πηγές μέχρι το target(storage)
         */


        //debugConsole.debugObject("PopulationManager", "sources is ", cache.sources);
        for (const source of cache.sources) {
            const sourceLink = cache.getSourceLink(source.id);

            if (sourceLink)
                continue; // αν η πηγή έχει link δε χρειάζεται να υπολογίσουμε carry για αυτή την πηγή



            const range = cache.getSourceDistance(source.id);
            //debugConsole.debugText("PopulationManager","Source "+source.id+" distance is "+range);
            const distance = (range !== Infinity) ? range : FALLBACK_DISTANCE;

            totalCarryRequired += (ENERGY_INCOME_TICK * distance * 2) / CARRY_CAPACITY;

        }

        // ΥΠολογίζει τα carry Που χρειάζονται από το target στο controller
        if (!cache.controllerLink) {
            const controllerRange = cache.controllerDistance;
            const controllerDistance = (controllerRange !== Infinity) ? controllerRange : FALLBACK_DISTANCE;
            const upgradeRate = Math.min(this.calculateAvailableEnergyPerTick(context), 15);
            totalCarryRequired += (upgradeRate * controllerDistance * 2) / CARRY_CAPACITY;
        }
        // ---------
        totalCarryRequired = (totalCarryRequired + POPULATION_MODULE_CONFIG.EXTENSION_CARRY_BONUS) * POPULATION_MODULE_CONFIG.DISTANCE_PADDING;

        return Math.ceil(totalCarryRequired);
    } // end of _calculateCarryQuota

    /**
     * Δημιουργία Context για το δωμάτιο (Caching δεδομένων για τον υπολογισμό).
     */
    private _createContext(room: Room): IContext {
        const cache = roomCache.in(room.name);
        const controller = room.controller;
        const creeps = cache.myCreeps;

        // Early exit or safety check if controller is missing
        const level = controller ? controller.level : 0;
        // Use filtering logic to derive states
        const hasWork = creeps.some(c => c.getActiveBodyparts(WORK) > 0);
        const hasCarry = creeps.some(c =>
            c.getActiveBodyparts(CARRY) > 0 &&
            (c.memory.role === ROLES.HAULER || c.memory.role === ROLES.SIMPLE_HARVESTER)
        );

        const answer: IContext = {
            room: room,
            level: room.controller ? room.controller.level : 0,
            sources: cache.sources,
            spawns: room.find(FIND_MY_SPAWNS),
            storage: room.storage,
            hasContainers: cache.hasContainers,

            hasConstruction: cache.constructionSites.length > 0,
            isRecovery: (!hasWork ||
                (!hasCarry)) &&
                room.controller &&
                room.controller.level > 1
        };

        return answer;
    } // end of _createContext

    private _getStorageLimits(context: IContext): IPopulationLimits {

        let limits: IPopulationLimits = {
            creeps: {
                [ROLES.SIMPLE_HARVESTER]: 0,
                [ROLES.STATIC_HARVESTER]: context.sources.length * POPULATION_MODULE_CONFIG.STATIC_HARVESTERS_PER_SOURCE
            },
            parts: {
                [ROLES.HAULER]: Math.ceil(this._calculateCarryQuota(context) / 1),
                [ROLES.UPGRADER]: 0,
                [ROLES.BUILDER]: 0,
            },
            isRecovery: false,

        };
        this._distributeWorkQuotas(context, limits);
        return limits;
    } // end of _getStorageLimits
    /**
     * 
     * @param context 
     * @returns 
     * @deprecated
     */
    private _getNoContainerLimits(context: IContext): IPopulationLimits {
        let limits: IPopulationLimits = {
            creeps: {
                [ROLES.SIMPLE_HARVESTER]: context.sources.length * 3, //TODO τι είναι το 6?
                [ROLES.STATIC_HARVESTER]: 0//context.sources.length * POPULATION_MODULE_CONFIG.STATIC_HARVESTERS_PER_SOURCE
            }
            ,
            parts: {
                [ROLES.HAULER]: 0,
                [ROLES.UPGRADER]: 1,
                [ROLES.BUILDER]: 0
            },
            isRecovery: false
        };
        //this._distributeWorkQuotas(context, limits);
        return limits;
    } // end of _getNoContainerLimits

    private _getContainerLimits(context: IContext): IPopulationLimits {
        let limits: IPopulationLimits = {
            creeps: {
                [ROLES.SIMPLE_HARVESTER]: 0, //Math.ceil(context.sources.length * POPULATION_MODULE_CONFIG.SIMPLE_HARVESTERS_PER_SOURCE/4),
                [ROLES.STATIC_HARVESTER]: context.sources.length * POPULATION_MODULE_CONFIG.STATIC_HARVESTERS_PER_SOURCE
            },
            parts: {
                [ROLES.HAULER]: Math.ceil(this._calculateCarryQuota(context) / 1),
                [ROLES.UPGRADER]: 0,
                [ROLES.BUILDER]: 0
            },
            isRecovery: false,
        };
        this._distributeWorkQuotas(context, limits);
        return limits;
    }

    private _getEarlyGameLimits(context: IContext): IPopulationLimits {
        let limits: IPopulationLimits = {
            creeps: {
                [ROLES.SIMPLE_HARVESTER]: context.sources.length * POPULATION_MODULE_CONFIG.SIMPLE_HARVESTERS_PER_SOURCE,
                [ROLES.STATIC_HARVESTER]: 0, //context.sources.length //* POPULATION_MODULE_CONFIG.STATIC_HARVESTERS_PER_SOURCE
            },
            parts: {
                [ROLES.HAULER]: 0,
                [ROLES.UPGRADER]: 1,
                [ROLES.BUILDER]: 0
            },
            isRecovery: false
        };

        return limits;
    }

    private _getRecoveryLimits(context: IContext): IPopulationLimits {
        return {
            creeps: {
                [ROLES.SIMPLE_HARVESTER]: 4,
                [ROLES.STATIC_HARVESTER]: 0
            },
            parts: {
                [ROLES.HAULER]: 5,
                [ROLES.UPGRADER]: 1,
                [ROLES.BUILDER]: 0
            },
            isRecovery: true,

        };
    } // end of _getRecoveryLimits

    /**
     * Ενημερώνει τα Memory limits του δωματίου.
     * Καλείται από το SpawnManager.
     */
    public updateRoomLimits(roomName: string): IPopulationLimits {

        const room = Game.rooms[roomName];
        if (!room) return;
        this.room = room;
        //this._trackDynamicEnergyFlow(room);

        const limits: IPopulationLimits = populationManagerStates.run(this, "earlyGameEra", room.memory, ROOM_MEMORY_FSM_POPULATION_STATE_KEY) as IPopulationLimits;

        Memory.rooms[roomName][POPULATION_GLOBAL_CONFIG.MEMORY_KEY] = limits;

        Memory.rooms[roomName][POPULATION_GLOBAL_CONFIG.HAVE_ROAD_KEY] = roomCache.in(roomName).hasRoads;
        Memory.rooms[roomName][POPULATION_GLOBAL_CONFIG.HAVE_LINK_KEY] = roomCache.in(roomName).hasLinks;
        Memory.rooms[roomName][POPULATION_GLOBAL_CONFIG.ROOM_LEVEL_KEY] = room.controller.level;
    } // end of updateRoomLimits


} // end of class PopulationManager
export default new PopulationManager();