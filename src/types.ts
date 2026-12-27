


import { EXPANSION, ROLES, POPULATION_GLOBAL_CONFIG } from "@/constants";
import { RoomCacheData, World } from "@/utils/utils.RoomCache";
import { MEMORY_KEYS as CONSTRUCTION_MEMORY_KEYS } from "@/construction/manager.construction";
import { ITask } from "@/logistic/manager.logistics";
import { FSMMemory } from "./utils/utils.fsm";
declare global {
    interface Memory {
        expansionCheckTime?: number;
        obsTarget?: string;
        observerQueue?: string[];
        world?: World;
        debug?: {
            construction?: boolean;
            status?: boolean;
        };
        pixels?: {
            counter?: number
        }
        lastRoomReset: number;
        bootstrapped: boolean;
    }
    // Δημιουργία τύπου από τα values του ROOM_TYPE

    interface RoomMemory {
        type?: typeof EXPANSION.ROOM_TYPE[keyof typeof EXPANSION.ROOM_TYPE];
        city?: string;
        lastScouted?: number;
        scoutNeeded?: boolean;
        sources?: Array<{ id: string; x: number; y: number }>;
        controllerPos?: Coordination;
        cache?: RoomCacheData;
        lastEnergyStore?: number;
        energyNetFlow?: number;
        [CONSTRUCTION_MEMORY_KEYS.ROOT]: {};
        wallLimit?: number;
        enemyInfo?: EnemyInfo;
        populationFsmState?: string;
        constructionFsmState?: string;

        [POPULATION_GLOBAL_CONFIG.MEMORY_KEY]?: IPopulationLimits,
    }
    type RoleNumberMap = Partial<Record<creepRole, number>>;
    type creepRole = typeof ROLES[keyof typeof ROLES];
    interface CreepMemory {
        role?: creepRole;
        init?: boolean;
        leadTime?: number;
        homeRoom?: string;
        targetRoom?: string;
        sourceId?: Id<Source>;
        mineralId?: Id<Mineral>;
        working?: boolean;
        task?: ITask,
        _lastPos?: {
            x: number;
            y: number;
            roomName: string;
        };
        _stuckCount?: number;
        _nextStep?: {
            x: number;
            y: number;
            /**
             * game time 
             */
            t: number;
        };
    }

    interface EnemyInfo {
        owner: string;
        level: number;
        towers: number;
    }

    interface RoomMemoryData {
        type?: string;
        sources?: Array<{ id: Id<Source>, x: number, y: number }>;
        controllerPos?: { x: number; y: number };
        enemyInfo?: EnemyInfo;
        lastScouted?: number;
        scoutNeeded?: boolean;
        city?: string;
    }
    interface BestBuyOrder extends Order {
        amountToDeal: number;
        txCost: number;
    }
    interface IPopulationLimits {
        creeps: RoleNumberMap;
        parts: RoleNumberMap;
        isRecovery: boolean;
        fssState?: string;
    }

    interface BestSellOrder extends Order {
        amountToDeal: number;
    }

    /**
     * Αντιπροσωπεύει ένα ζεύγος συντεταγμένων (X, Y) μέσα στο δωμάτιο.
     */
    export interface Coordination {
        /** Συντεταγμένη X (0 - 49) */
        x: number;
        /** Συντεταγμένη Y (0 - 49) */
        y: number;
    }


    export interface SpawnRequest {
        priority: number;
        role: string;
        targetRoom?: string;
        homeRoom: string;
        energyBudget?: number;
        body: BodyPartConstant[];
        memory?: {
            sourceId?: Id<Source>;
        }
        addedAt: number;
    }  // end of interface SpawnRequest



} // end of globalDeclaration
/**
* Ελέγχει αν ένα structure διαθέτει store (AnyStoreStructure).
*/
export function hasStore(structure: Structure): structure is AnyStoreStructure {
    return 'store' in structure && (structure as AnyStoreStructure).store !== undefined;
}

global.RoomInfo = function () {
    let answer = "\n--- 🏰 Controller Progress Report ---\n";



    // Φιλτράρουμε τα δωμάτια που μας ανήκουν και έχουμε ορατότητα
    const myRooms: Room[] = Object.values(Game.rooms).filter(r => r.controller && r.controller.my);

    if (myRooms.length === 0) return "No rooms with active visibility found.";

    for (const room of myRooms) {
        const controller = room.controller;

        // Αν είναι Level 8, δεν υπάρχει πρόοδος προς το επόμενο level
        if (controller.level === 8) {
            answer += `Room ${room.name}: [Lvl ${controller.level}] - Max Level ✨\n`;
            continue;
        }
        const remaining = controller.progressTotal - controller.progress;
        const progressPercent = (controller.progress / controller.progressTotal) * 100;

        // Μορφοποίηση χιλιάδων
        const formattedRemaining = remaining.toLocaleString('el-GR');


        answer += `Room ${room.name}: [Lvl ${controller.level}] -> ${formattedRemaining} left (${progressPercent.toFixed(2)}% done)\n`;
    }

    return answer;
}; // Βοηθητική συνάρτηση για οπτική πληροφόρηση
/**
 * Screeps Room Data Exporter
 * * Χρήση στην κονσόλα: exportRoom('E12S28')
 */

global.exportRoom = function (roomName: string) {
    const room = Game.rooms[roomName];
    if (!room) {
        return "Error: Δεν έχω visibility στο δωμάτιο " + roomName;
    }

    // 1. Βασικές πληροφορίες
    const output = {
        name: room.name,
        shard: Game.shard.name,
        rcl: room.controller ? room.controller.level : 0,
        buildings: {},
        controller: room.controller ? { x: room.controller.pos.x, y: room.controller.pos.y } : null,
        terrain: {
            wall: [],
            swamp: []
        },
        sources: [],
        mineral: null
    };

    // 2. Επεξεργασία Terrain (Σάρωση όλου του grid 50x50)
    const terrain = room.getTerrain();
    for (let y = 0; y < 50; y++) {
        for (let x = 0; x < 50; x++) {
            const t = terrain.get(x, y);
            if (t === TERRAIN_MASK_WALL) {
                output.terrain.wall.push({ x, y });
            } else if (t === TERRAIN_MASK_SWAMP) {
                output.terrain.swamp.push({ x, y });
            }
        }
    }

    // 3. Επεξεργασία Κτιρίων (Structures)
    // Ομαδοποίηση ανά τύπο κτιρίου
    const structures = room.find(FIND_STRUCTURES);
    structures.forEach(s => {
        // if (s.structureType === STRUCTURE_CONTROLLER) return; // Το έχουμε ήδη σε ξεχωριστό field

        if (!output.buildings[s.structureType]) {
            output.buildings[s.structureType] = [];
        }
        output.buildings[s.structureType].push({ x: s.pos.x, y: s.pos.y });
    });

    // 4. Sources
    const sources = room.find(FIND_SOURCES);
    sources.forEach(s => {
        output.sources.push({ x: s.pos.x, y: s.pos.y });
    });

    // 5. Mineral
    const minerals = room.find(FIND_MINERALS);
    if (minerals.length > 0) {
        output.mineral = {
            x: minerals[0].pos.x,
            y: minerals[0].pos.y,
            mineralType: minerals[0].mineralType
        };
    }

    // Επιστροφή σε μορφή string για εύκολο copy από το log
    console.log("--- ROOM EXPORT DATA: " + roomName + " ---");
    console.log(JSON.stringify(output));
    return "Done! Ελέγξτε το console log για το JSON.";
}; // end of exportRoom