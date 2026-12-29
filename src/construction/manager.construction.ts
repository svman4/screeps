/*
    CHANGELOG:
    version 1.4.2
    - Διόρθωση λογικής στην updateSpecialContainer: Έλεγχος εγκυρότητας των IDs μέσω Game.getObjectById().
    - Αυτόματη επαναφορά αναζήτησης αν ένα ειδικό container καταστραφεί.
    - Καθαρισμός κώδικα και διόρθωση σειράς ορισμού μεταβλητών.
    
    version 1.4.1
    - Μεταφορά του κεντρικού κλειδιού μνήμης "construction" στα constants (MEMORY_KEYS.ROOT).
    
    version 1.4.0
    - Ολοκλήρωση της μεθόδου updateSpecialContainer για εντοπισμό Recovery & Controller Containers.
    - Πλήρης ενσωμάτωση των MEMORY_KEYS από το αρχείο constants.
    - Κατάργηση hardcoded strings στη διαχείριση μνήμης.

    
*/
import defenceManager from '@/military/defence/manager.defense';
import { ConstructionVisualizer } from '@/construction/construction.visualizer';
import BaseLayout from '@/construction/construction.layout.BaseLayout';
import debugConsole from '@/utils/utils.debugConsole';
import roomCache from '@/utils/utils.RoomCache';
import { CONSTRUCTION_CONSTANT } from "@/constants";
import { FSM } from '@/utils/utils.fsm';

import FileLayout from '@/construction/construction.layout.FileLayout';
const ROOM_MEMORY_CONSTRUCTION_FSM_STATE_KEY = "constructionFSMState";
/**
 * Περιγράφει τα ήδη χτισμένα κτίρια.
 */
export interface buildedStructure {
    "Pos": Coordination;
    "type": Structure;
}
/**
     * Αντιπροσωπεύει ένα μεμονωμένο κτίριο μέσα στο αρχιτεκτονικό πλάνο (Blueprint).
     */
export interface BlueprintStructure extends Coordination {

    /** Τύπος κτιρίου (π.χ. STRUCTURE_SPAWN, STRUCTURE_EXTENSION) */
    type: StructureConstant;
    /** Το ελάχιστο Room Controller Level (RCL) που απαιτείται για την κατασκευή */
    rcl: number;
    category?: 'critical' | 'logistics' | 'industrial' | string;
    score?: number;
    /** Δείχνει αν έχει χτιστεί ήδη ή όχι */
    isConstructed?: boolean;
}
export const MEMORY_KEYS = {
    ROOT: 'construction',
    /**
 * κλειδί για το σχέδιο του room. Που θα χτιστεί καθετί.
 */
    BLUE_PRINT: 'blueprint',
    /** kleid;i για τη λίστα αναμονής κτισίματος */
    KEY_FOR_CONSTRUCTION_LIST: "constructionRemain",
}; // end of MEMORY_KEYS
interface RoomInfoData {
    level?: number;
    /** Τα structures που αναμένεται να χτιστουν. */
    [MEMORY_KEYS.KEY_FOR_CONSTRUCTION_LIST]?: BlueprintStructure[];
    /** Το σχέδιο οικοδόμησης του δωματίου. */
    [MEMORY_KEYS.BLUE_PRINT]?: BlueprintStructure[];
} // end of RoomInfoData

const constructionFSM = new FSM({
    'earlyEra': function () {
        /**
         * Σε τι level πρέπει να είναι το room.controller για να προχωρήσει στην επόμενη εποχή.
         */
        const LIMIT_FOR_UPGRADE_TO_NEXT_ERA = 1;


        if (!this.checkIfMemoryIsOk(this.room.name)) {
            // εφόσον δεν υπάρχει αρχικοποιημένη μνήμη, ξεκινάμε την ανάλυση του δωματίου.
            const result = this.initRoom(this.room.name);
            if (result !== OK) {
                return;
            }
        }

        if (
            this.room.controller.level > LIMIT_FOR_UPGRADE_TO_NEXT_ERA
        ) {
            // ο controller είναι πάνω από level 2
            constructionFSM.transition(this, 'basicEra', this.room.memory, ROOM_MEMORY_CONSTRUCTION_FSM_STATE_KEY);
            return constructionFSM.states['basicEra'].call(this); // Αμέσως εκτέλεση της νέας εποχής
        }
        return;
    },
    'basicEra': function () {
        if (!this.checkIfMemoryIsOk(this.room.name)) {
            /*
            Εφόσον δεν υπάρχει σωστή δομή στο memory πάμε στην αρχική εποχή (early era) για την σωστή αρχικοποίηση */
            constructionFSM.transition(this, 'earlyEra', this.room.memory, ROOM_MEMORY_CONSTRUCTION_FSM_STATE_KEY);
            return;
        }
        if (defenceManager.isWarModeActive(this.room.name)) {
            // βρισκόμαστε σε κατάσταση πολέμου.
            constructionFSM.transition(this, 'warTime', this.room.memory, ROOM_MEMORY_CONSTRUCTION_FSM_STATE_KEY, true);
            return;
        }


        if (this.room.controller.level !== this.info[this.room.name].level && this.room.controller.level === 2) {
            // Εφόσον έχει αλλάξει ο level ο controller σημαίνει πως έχουν αλλάξει τα διαθέσιμα structures.
            this.info[this.room.name][MEMORY_KEYS.KEY_FOR_CONSTRUCTION_LIST].push(...this.getCriticalRoads(this.room));
            this.info[this.room.name][MEMORY_KEYS.KEY_FOR_CONSTRUCTION_LIST].push(...this.getUnlockedStructuresToBuild(this.room));
            // Υποθέτω απαιτείται ταξινόμηση κατά score για να χτιστούν πρώτα τα πιο χρήσιμα.
            this.info[this.room.name].level = this.room.controller.level;
        }
        this.processConstruction(this.room);
        // αν η λίστα constructionRemain είναι άδεια τότε
        //        constructionFSM.transition(this, 'normalEra', this.room.memory, ROOM_MEMORY_CONSTRUCTION_FSM_STATE_KEY, true);
        return;
    },
    'normalEra': function () {
        if (this.room.controller.level !== this.info[this.room.name].level) {
            // Εφόσον έχει αλλάξει ο level ο controller σημαίνει πως έχουν αλλάξει τα διαθέσιμα structures.
            this.info[this.room.name][MEMORY_KEYS.KEY_FOR_CONSTRUCTION_LIST].push(...this.getUnlockedStructuresToBuild(this.room));
            this.info[this.room.name].level = this.room.controller.level;
        }
        this.processConstruction(this.room);
        if (
            this.room.controller.level > CONSTRUCTION_CONSTANT.CONTROLLER_LEVEL_FOR_INDUSTRIAL_ERA &&
            this.info[this.room.name][MEMORY_KEYS.KEY_FOR_CONSTRUCTION_LIST].length === 0
            && this.room.storage &&
            this.room.storage.store.getUsedCapacity() < CONSTRUCTION_CONSTANT.STORAGE_LIMIT_FOR_INDUSTRIAL_ERA
        ) {

            constructionFSM.transition(this, 'industrialEra', this.room.memory, ROOM_MEMORY_CONSTRUCTION_FSM_STATE_KEY, true);
            return; // Αμέσως εκτέλεση της νέας εποχής
        }

    },
    'industrialEra': function () {
        if (!this.checkIfMemoryIsOk(this.room.name)) {
            // βρισκόμαστε σε κατάσταση πολέμου.
            constructionFSM.transition(this, 'earlyEra', this.room.memory, ROOM_MEMORY_CONSTRUCTION_FSM_STATE_KEY, true);
            return constructionFSM.states['earlyEra'].call(this); // Αμέσως εκτέλεση της νέας εποχής
        }
        if (defenceManager.isWarModeActive(this.room)) {
            // βρισκόμαστε σε κατάσταση πολέμου.
            constructionFSM.transition(this, 'warTime', this.room.memory, ROOM_MEMORY_CONSTRUCTION_FSM_STATE_KEY, true);
            return constructionFSM.states['warTime'].call(this); // Αμέσως εκτέλεση της νέας εποχής
        }
        //χτίσιμο lab και factory.

    },

    'warTime': function () {
        //Σε κατάσταση πολέμου δε προσπαθούμε να χτίσουμε κάτι.
        // Απλά αναμονή για λήξη πολέμου.
        if (!defenceManager.isWarModeActive(this.room)) {
            //εφόσον έληξε η πολεμική λειτουργία. Επανερχόμαστε.
            constructionFSM.transition(this, 'earlyEra', this.room.memory, ROOM_MEMORY_CONSTRUCTION_FSM_STATE_KEY, true);
            return constructionFSM.states['earlyEra'].call(this); // Αμέσως εκτέλεση της νέας εποχής
        }
    } // end of warTime
}); // end of constructionFSM
/**
 * CONSTRUCTION MANAGER CLASS
 * 
 * Κατά την αρχικοποίηση του δωματίου στο earlyEra'initRoom' δημιουργεί μια εγγραφή στο info με τις πληροφορίες που αφορούν το κάθε δωμάτιο.
 * Στο info Κάθε δωματίου υπάρχουν τρεις εγγραφές. blueprint Που δείχνει το σχέδιο του δωματίου. που θα χτιστεί καθετί,builtStructures Που δείχνει τι έχει χτιστεί ήδη και το constructionRemain που δείχνει στη τρέχον εποχή, τι απομένει να χτιστεί.
 *  Το blueprint του δωματίου φορτώνεται κατά το initRoom. Ενω τα άλλα δύο αλλάζουν με το καιρό.
 * 
 * 
 */
class ConstructionManager {

    public room!: Room;
    public visualizer = new ConstructionVisualizer();
    public layout: BaseLayout;
    public info: Record<string, RoomInfoData>;
    constructor() {
        this.info = {};
        this.layout = new FileLayout();
    }
    protected checkIfMemoryIsOk(roomName: string): boolean {
        if (this.info[roomName]) {
            return true;
        } else {
            return false;
        }
    } // end of checkIfMemory
    /**
     * 
     * @param roomName 
     * @returns ERR_NAME_EXISTS αν δεν υπάρχει το δωμάτιο που δίνεται.
     * @returns OK αν έγινε η αρχικοποίηση
     */
    protected initRoom(roomName: string): number {
        const room: Room = Game.rooms[roomName];
        if (!room) {
            return ERR_NAME_EXISTS;
        }
        if (!this.info[roomName]) {
            this.info[roomName] = {};
        }
        if (!room.memory.blueprint) {
            room.memory.blueprint == this.layout.getBlueprint(room.name);
        }

        this.info[room.name].level = room.controller ? room.controller.level : 0;
        this.info[room.name][MEMORY_KEYS.KEY_FOR_CONSTRUCTION_LIST] = [];


        return OK;
    } // end of initinitRoom(room)

    run(roomName: string): void {
        const room = Game.rooms[roomName];
        if (!room.memory) {
            return;
        }

        if (!room.controller || !room.controller.my) {
            // Αν το room δεν είναι δικό μου ή δεν έχει controller τότε δε χτίζουμε.
            return;
        }

        this.room = room;
        if (Game.time % CONSTRUCTION_CONSTANT.SCAN_INTERVALS.UPDATE_BUILT_CACHE === 0) {
            this.updateBuiltCache(room);
        }

        //debugConsole.debugText("Construction", "check for " + roomName);
        constructionFSM.run(this, "earlyEra", room.memory, ROOM_MEMORY_CONSTRUCTION_FSM_STATE_KEY);
        if (this.visualizer)
            this.drawVisuals(room);

    } // end of run(string)

    updateBuiltCache(room: Room): void {
        const cache: { [coords: string]: string } = {};
        const constructedStructures: Structure[] = roomCache.in(room.name).structures;


        constructedStructures.forEach((s: Structure) => {
            cache[`${s.pos.x},${s.pos.y}`] = s.structureType;
        });
        // TODO για κάθε constuctedStructures να ενημερώνει το this.info[room.name].blueprint
        //this.info[room.name][MEMORY_KEYS.STRUCTURES] = cache;

    } // end of updateBuiildCache
    processConstruction(room: Room): void {
        const cache = roomCache.in(room.name);
        let sites = cache.constructionSites;
        //The maximum number of construction sites per player is 100.
        const MAX_CONSTRUCTION_SITES_PER_PLAYER_BY_GAME = 100;
        const MAX_CONSTRUCTION_SITES = MAX_CONSTRUCTION_SITES_PER_PLAYER_BY_GAME / 3;

        const maxSites = CONSTRUCTION_CONSTANT.MAX_CONSTRUCTION_SITE || MAX_CONSTRUCTION_SITES;

        if (sites.length >= maxSites) {
            // Εφόσον τα buildingSite είναι περισσότερα ή όσα επιτρέπονται 
            return;
        }

        const constructionInfo = this.info[room.name];

        const builtMap = (constructionInfo[MEMORY_KEYS.BLUE_PRINT] || {}) as BlueprintStructure[];
        const constructionRemain = builtMap
            .filter(str => str.isConstructed === false);
        const rcl = room.controller.level;


        if (!constructionRemain || constructionRemain.length === 0)
            return;

        let remainingQuota = maxSites - sites.length;
        let startingRemainingQuota = remainingQuota;
        remainingQuota = this.buildStructures(room, constructionRemain, remainingQuota);
        //console.log("start "+ remainingQuota + " "+startingRemainingQuota);
        if (startingRemainingQuota === remainingQuota) {
            const remainQuotaForDefence = MAX_CONSTRUCTION_SITES;
            // Θέλουμε να χτίζει μονομιάς όλα τα αμυντικά κτίρια.
            remainingQuota = this.buildDefenses(room, constructionRemain, remainQuotaForDefence);
            if (remainingQuota != remainQuotaForDefence) {
                remainingQuota = 0;
            } else {
                remainingQuota = startingRemainingQuota;
            }
            //  console.log("roads "+ remainingQuota + " "+startingRemainingQuota);
        }
        if (startingRemainingQuota === remainingQuota) {
            const remainQuotaForRoads = MAX_CONSTRUCTION_SITES;
            //console.log("Defence " +remainingQuota + " "+startingRemainingQuota);
            // Θέλουμε να χτίζει μονομιάς όλους τους δρόμους στο τρέχον rcl.
            this.buildRoads(room, constructionRemain, remainQuotaForRoads);
        }
    } // end of processConstruction
    /**
     * Αναζητεί από το blueprint του δωματίου τα critical roads.
     * @param {room} room 
     */
    private getCriticalRoads(room: Room): BlueprintStructure[] {

        const blueprint = this.info[room.name][MEMORY_KEYS.BLUE_PRINT] as BlueprintStructure[];// room.memory[MEMORY_KEYS.ROOT][MEMORY_KEYS.BLUE_PRINT];
        const roads = blueprint.filter((s: { type: string; }) => s.type === 'road');
        //debugConsole.debugText("Construction,getCriticalRoads", "found " + roads.length + " roads");

        const storagePlace = blueprint.find((s: BlueprintStructure) => s.type === STRUCTURE_STORAGE) as Coordination;
        /** Ο χώρος που θα μπει το storage */
        const placeOfstorage: Coordination = storagePlace ? storagePlace : { x: 25, y: 25 };

        const firstSpawnPlace = blueprint.find((s: BlueprintStructure) => s.type === STRUCTURE_SPAWN) as Coordination;
        /**Ο χώρος που θα μπει το spawn */
        const placeOfFirstSpawn: Coordination = firstSpawnPlace ? firstSpawnPlace : { x: 25, y: 25 };
        const containersPlace = blueprint.filter((s: BlueprintStructure) => s.type === STRUCTURE_CONTAINER) as Coordination[];
        /**ο χώρος που θα βρίσκονται τα containers (Πηγών και controller) */
        const placeOfContainers: Coordination[] = containersPlace ? containersPlace : []; // 

        const criticalRoads = this.findCriticalPath(
            roads,
            placeOfstorage,
            placeOfFirstSpawn,
            placeOfContainers);

        debugConsole.debugText("Construction,getCriticalRoads", "found " + criticalRoads.length + " critical roads");



        return criticalRoads;

    } // end of getCriticalRoads
    private findCriticalPath(roads: BlueprintStructure[], center: Coordination, placeOfSpawn: Coordination, placeOfContainers: Coordination[]): BlueprintStructure[] {

        /*
         TODO χρειάζεται υλοποίηση. Θα πρέπει να βρίσκεται τα μονοπάτια που ενώνουν το center με τα σημεία ενδιαφέροντος. Spawn, placeOfContainers Κτλ.
        */
        return [];

    }
    /**
     * 
     * @param room 
     * @param needContructionList 
     * @param quota  Πόσα sites έχουμε τη δυνατότητα να τοποθετήσουμε.
     * @returns επιστρέφει πόσα sites μπορούμε να τοποθετήσουμε ακόμα.
     */
    private buildStructures(room: Room, needContructionList: BlueprintStructure[], quota: number): number {
        const structures = needContructionList.filter(s => !['road', 'rampart', 'constructedWall'].includes(s.type));

        for (const s of structures) {
            if (quota <= 0) {
                break;
            }
            if (this.createSite(room, s.x, s.y, s.type)) quota--;
        }
        return quota;
    } // end of buildStructures

    private buildDefenses(room: Room, needContructionList: BlueprintStructure[], quota: number): number {
        const defenses = needContructionList
            .filter(s => ['rampart', 'constructedWall'].includes(s.type));
        let placed = 0;
        for (const s of defenses) {
            if (placed >= quota) break;
            if (this.createSite(room, s.x, s.y, s.type)) placed++;
        }
        return quota - placed;
    } // end of buildDefences

    private buildRoads(room: Room, needContructionList: BlueprintStructure[], quota: number): number {
        const roads = needContructionList.filter(s => s.type === 'road');
        let placed = 0;
        for (const s of roads) {
            if (placed >= quota) break;

            if (this.createSite(room, s.x, s.y, "road")) placed++;

        }
        return quota - placed;
    }

    private createSite(room: Room, x: number, y: number, type: string): boolean {
        const structureType = this.mapType(type);
        const res = room.createConstructionSite(x, y, structureType);
        if (res === OK) {
            console.log(`[Construction] ${this.room.name}: Placed ${type} at ${x},${y}`);
            return true;
        }
        return false;
    }

    private mapType(type: string): BuildableStructureConstant {
        const types = {
            'spawn': STRUCTURE_SPAWN,
            'extension': STRUCTURE_EXTENSION,
            'road': STRUCTURE_ROAD,
            'tower': STRUCTURE_TOWER,
            'storage': STRUCTURE_STORAGE,
            'container': STRUCTURE_CONTAINER,
            'link': STRUCTURE_LINK,
            'terminal': STRUCTURE_TERMINAL,
            'lab': STRUCTURE_LAB,
            'rampart': STRUCTURE_RAMPART,
            'constructedWall': STRUCTURE_WALL,
            'controller': STRUCTURE_CONTROLLER
        };
        return types[type] || type;
    }

    private drawVisuals(room: Room): void {
        if (Memory.debug && Memory.debug.construction === false) {
            return;
        }
        if (!this.layout) {
            return;
        }
        let blueprint = (this.info[room.name][MEMORY_KEYS.BLUE_PRINT] as BlueprintStructure[]);
        // debugConsole.debugObject("Construction visuals", "blueprint", blueprint);

        if (!blueprint) {
            return;
        }

        const currentRCL = room.controller ? room.controller.level : 0;


        //const builtMap = blueprint.filter(bSites => bSites.isConstructed===true) as BlueprintStructure[];


        this.visualizer.drawBlueprint(room.name, blueprint, this.info[room.name].level || 1);


    }
} // end of class ConstructionManager
export default new ConstructionManager();