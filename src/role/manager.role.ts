import simpleHarvester from "@/role/role.simpleHarvester";
import Upgrader from "@/role/role.upgrader";
import staticHarvester from "@/role/role.staticHarvester";
import builder from "@/role/role.builder";
import claimer from "@/role/role.claimer";
import Scout from "@/role/role.scout";
import supporter from "@/role/role.supporter";
import lDHarvester from "@/role/role.lDHarvester";
import miner from "@/role/role.miner";
import recycleCreep from "@/role/role.recycleCreep";
import roomCache from "@/utils/utils.RoomCache";
import { ROLES } from "@/constants";
import Hauler from "@/role/role.Hauler";

/**
 * Βασικό συμβόλαιο που πρέπει να υλοποιεί κάθε κλάση ρόλου creep.
 */
export interface ICreepRole {
    run(): void;
    manageLifecycle(recoveryContainerId?: StructureContainer): void;
}

/**
 * Κατασκευαστής κλάσης ρόλου που δέχεται το `Creep` στο constructor.
 */
export type RoleConstructor = new (creep: Creep) => ICreepRole;

/**
 * Υποστηριζόμενοι ρόλοι creeps στο σύστημα.
 */
export type CreepRoleName = typeof ROLES[keyof typeof ROLES];


/**
 * Διαχειρίζεται την εκτέλεση της λογικής και του κύκλου ζωής για κάθε ενεργό creep.
 */
export class RoleManager {
    /** Χάρτης αντιστοίχισης ονόματος ρόλου στην αντίστοιχη κλάση υλοποίησης */
    private readonly roleClasses: Record<CreepRoleName, RoleConstructor> = {
        simpleHarvester: simpleHarvester as RoleConstructor,
        upgrader: Upgrader as RoleConstructor,
        staticHarvester: staticHarvester as RoleConstructor,
        builder: builder as RoleConstructor,
        claimer: claimer as RoleConstructor,
        scout: Scout as RoleConstructor,
        supporter: supporter as RoleConstructor,
        LDHarvester: lDHarvester as RoleConstructor,
        miner: miner as RoleConstructor,
        to_be_recycled: recycleCreep as RoleConstructor,
    };

    /**
     * Εκτελεί τη λογική ρόλου και τη διαχείριση κύκλου ζωής για όλα τα creeps που δεν κάνουν spawn.
     */
    public run(): void {

        for (const name in Game.creeps) {
            const creep = Game.creeps[name];
            if (!creep || creep.spawning) {
                continue;
            }

            const role = creep.memory.role as CreepRoleName | undefined;
            if (!role) {
                continue;
            }

            const RoleClass = this.roleClasses[role];
            if (!RoleClass) {
                continue;
            }

            try {
                const roleInstance = new RoleClass(creep);
                roleInstance.run();
                roleInstance.manageLifecycle(roomCache.in(creep.room.name).recoveryContainer);//memory.recoveryContainerId);
            } catch (error) {
                console.log(`Error in role ${role} for ${creep.name}:`, error);
            }
            if (role === ROLES.HAULER) {
                Hauler.run(creep);
            }
        }
    };
} // end of RoleManager
export default new RoleManager();