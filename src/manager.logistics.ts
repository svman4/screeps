// manager.logistics.js



import { LOGISTIC, ROLES } from './constants';
import Hauler from './role.Hauler';
import { hasStore } from './types';
import roomCache from './utils.RoomCache';
/*
version 1.1.0
- Added high priority for Storage Link emptying using room.memory.storageLinkId
*/

interface LogisticDataForRoom {
    energyTasks: ITask[],
}
/**
 * Εκπροσωπεί έναν μεμονωμένο στόχο παράδοσης εντός ενός logistics task.
 */
export interface ITaskTarget {
    /** Αναγνωριστικό του αντικειμένου προορισμού (π.χ. extension, spawn, tower ή storage). */
    targetId: Id<_HasId>;
    /** Δεσμευμένη ποσότητα πόρου που αναλογεί σε αυτόν τον στόχο. */
    amount: number;
} // end of ITaskTarget

/**
 * Ορίζει μια ανάθεση μεταφοράς πόρου που εκτελεί ο hauler μέσω του FSM του.
 */
export interface ITask {
    /** Προαιρετικό μοναδικό αναγνωριστικό του task για logging, παρακολούθηση ή ακύρωση. */
    id?: string;
    /** Το game tick (`Game.time`) κατά το οποίο δημιουργήθηκε το task. */
    created: number;
    /** Αναγνωριστικό της πηγής παραλαβής (`null` όταν ο hauler έχει ήδη φορτίο και πάει μόνο για παράδοση). */
    sourceId?: Id<_HasId> | null;
    /** Λίστα στόχων παράδοσης και των αντίστοιχων δεσμευμένων ποσοτήτων τους. */
    targets: ITaskTarget[];
    /** Τύπος πόρου προς μεταφορά (π.χ. `RESOURCE_ENERGY`). */
    resourceType: ResourceConstant;
    /** Συνολική ποσότητα πόρου που αφορά το task. */
    amount: number;
    /** Βαθμός προτεραιότητας του task (υψηλότερη τιμή σημαίνει μεγαλύτερη προτεραιότητα ανάθεσης). */
    priority: number;
} // end of ITask

export class logisticManager {

    public info: { [roomName: string]: LogisticDataForRoom };
    /**
     * Δημιουργεί και επιστρέφει ένα νέο logistics task για έναν hauler σε συγκεκριμένο δωμάτιο.
     *
     * @param roomName - Το όνομα του δωματίου για το οποίο ζητείται εργασία.
     * @param haulerCapacity - Η συνολική χωρητικότητα `CARRY` του hauler.
     * @param haulerCurrentCapacity - Η ήδη κατειλημμένη χωρητικότητα πόρων πάνω στον hauler.
     * @returns Ένα αντικείμενο `ITask` με πηγή, στόχους παράδοσης και δεσμευμένη ποσότητα.
     */
    public getNewTask(roomName: string, haulerCapacity: number, haulerCurrentCapacity: number): ITask {
        const remainingCapacity = Math.max(0, haulerCapacity - haulerCurrentCapacity);
        const hasCargo = haulerCurrentCapacity > 0;
        const taskAmount = hasCargo ? haulerCurrentCapacity : Math.min(remainingCapacity, 50);

        // TODO: Αντικατάσταση με πραγματική αναζήτηση supply/demand από το Logistics system του δωματίου.
        const placeholderSourceId = "placeholder_source_id" as Id<_HasId>;
        const placeholderTargetId = "placeholder_target_id" as Id<_HasId>;

        return {
            id: `task-${roomName}-${Game.time}`,
            created: Game.time,
            sourceId: hasCargo ? null : placeholderSourceId,
            targets: [
                {
                    targetId: placeholderTargetId,
                    amount: taskAmount
                }
            ],
            resourceType: RESOURCE_ENERGY,
            amount: taskAmount,
            priority: 1
        };
    } // end of getNewTask
    public run(roomName: string) {
        this.init(roomName);

        const room = Game.rooms[roomName];
        if (!room) return;

        if (Game.time % LOGISTIC.UPDATE_TASKS_INTERVAL === 0) {
            this.updateEnergyTasks(roomName);
        }

        this.manageHaulers(roomName);

        if (Game.time % 30 === 0) {
            this.cleanUpReservations(roomName);
            this.cleanupTasks(roomName);
        }
        return;
    }
    /**
     * 
     * @param sourceId Από που θα πάρει το Resource
     * @param targetId που θα καταλήξει
     * @param amount 
     * @param resourceType 
     */
    public transferResource(sourceId: Id<_HasId>, targetId: Id<_HasId>, amount: number, resourceType: ResourceConstant = RESOURCE_ENERGY) {
        const source = Game.getObjectById(sourceId) as AnyStoreStructure;
        if (!source && hasStore(source)) {
            return -1;
        }
        const target = Game.getObjectById(targetId) as AnyStoreStructure;
        if (!target && hasStore(target)) {
            return ERR_INVALID_TARGET;
        }
        //TODO έλεγχος αν το source έχει την ποσότητα που απαιτείται
        // TODO έλεγχος αν το target έχει το χώρο για την ποσότητα που ζητείται.



    } // end of 
    private manageHaulers(roomName: string) {
        const haulers = roomCache.in(roomName).myCreeps.filter(s => s.memory.role === ROLES.HAULER);
        haulers.forEach(hauler => {
            if (hauler.spawning) return;
            Hauler.run(hauler);
        });
    } // end of manageHaulers(roomName)
    private cleanupTasks(roomName: string) {
        const now = Game.time;
        this.info[roomName].energyTasks = this.info[roomName].energyTasks.filter((task: ITask) => (now - task.created) < LOGISTIC.TASK_MAX_AGE_TICKS);
    }
    private cleanUpReservations(roomName: string) {

    }
    private updateEnergyTasks(roomName: string) {

    }
    private init(RoomName: string) {
        if (!this.info[RoomName]) {
            this.info[RoomName] = {
                energyTasks: [],
            };
        }
    }
    public showRoomInfo(name: any) {
        throw new Error('Method not implemented.');
    }
} // end of class 
export default new logisticManager;