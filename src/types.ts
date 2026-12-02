


import { EXPANSION, ROLES, POPULATION_GLOBAL_CONFIG } from "./constants";
import { RoomCacheData, World } from "./utils.RoomCache";
import { MEMORY_KEYS as CONSTRUCTION_MEMORY_KEYS } from "./manager.construction";
import { ITask } from "./manager.logistics";
import { FSMMemory } from './utils.fsm';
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
        [CONSTRUCTION_MEMORY_KEYS.ROOT]: string;
        wallLimit?: number;
        enemyInfo?: EnemyInfo;

        [POPULATION_GLOBAL_CONFIG.MEMORY_KEY]?: IPopulationLimits,
    }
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
        parts: any;
        isRecovery: boolean;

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
