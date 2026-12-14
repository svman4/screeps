// manager.logistics.js
import { LOGISTIC } from '@/constants';
import { Hauler } from '@/role/role.Hauler';
import { hasStore } from '@/types';
import roomCache from '@/utils/utils.RoomCache';

/**
 * Περιγράφει την τρέχουσα ανάγκη ενός στόχου παράδοσης για συγκεκριμένο πόρο
 * καθώς και την ποσότητα που ήδη αναμένεται να φτάσει σε αυτόν από haulers.
 */
export interface IDeliveryTargetNeed {
    /** Αναγνωριστικό της δομής προορισμού (π.χ. spawn, extension, tower, storage). */
    structureId: Id<_HasId>;
    /** Τύπος πόρου που απαιτείται στον στόχο. */
    resourceType: ResourceConstant;
    /** Τρέχουσα ακάλυπτη ποσότητα που λείπει από τον στόχο. */
    requiredAmount: number;
    /** Συνολική ποσότητα πόρου που έχει ήδη δεσμευτεί προς παράδοση σε αυτόν τον στόχο. */
    expectedIncoming: number;
    priority: number;
}

/**
 * Περιγράφει τη διαθέσιμη ποσότητα πόρου σε μια πηγή παραλαβής
 * καθώς και την ποσότητα που έχει ήδη δεσμευτεί προς απομάκρυνση από haulers.
 */
export interface IPickupSourceAvailability {
    /** Αναγνωριστικό της πηγής παραλαβής (π.χ. container, storage, link). */
    structureId: Id<_HasId>;
    /** Τύπος πόρου που υπάρχει διαθέσιμος στην πηγή. */
    resourceType: ResourceConstant;
    /** Συνολική διαθέσιμη ποσότητα πόρου που μπορεί να δοθεί από την πηγή. */
    availableAmount: number;
    /** Συνολική ποσότητα πόρου που έχει ήδη δεσμευτεί να παραληφθεί από haulers. */
    expectedOutgoing: number;
    priority: number;
}

/** Λεξικό ανάγκης στόχων με κλειδί μορφής `${structureId}:${resourceType}`. */
export type DeliveryTargetNeedMap = Record<string, IDeliveryTargetNeed>;

/** Λεξικό διαθεσιμότητας πηγών με κλειδί μορφής `${structureId}:${resourceType}`. */
export type PickupSourceAvailabilityMap = Record<string, IPickupSourceAvailability>;

export interface LogisticDataForRoom {
    packets: IPacket[];
    activeTasks: ITask[];
    deliveryNeeds: DeliveryTargetNeedMap;
    pickupAvailabilities: PickupSourceAvailabilityMap;
}
export interface IPacket {
    priority: number,
    source: AnyStoreStructure,
    target: AnyStoreStructure,
    resourceType: ResourceConstant,
    totalAmount: number,
    transferredAmount: number,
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

    public info: Record<string, LogisticDataForRoom> = {};
    public getNewTaskForHauler(roomName: string, hauler: Hauler): ITask | null {
        throw new Error("No implement yet");
    } // end of getNewTaskForHauler(roomName,hauler)

    /**
     * Δημιουργεί και επιστρέφει ένα νέο logistics task για έναν hauler σε συγκεκριμένο δωμάτιο.
     *
     * @param roomName - Το όνομα του δωματίου για το οποίο ζητείται εργασία.
     * @param haulerCapacity - Η συνολική χωρητικότητα `CARRY` του hauler.
     * @param haulerCurrentCapacity - Η ήδη κατειλημμένη χωρητικότητα πόρων πάνω στον hauler.
     * @returns Ένα αντικείμενο `ITask` με πηγή, στόχους παράδοσης και δεσμευμένη ποσότητα.
     */
    public getNewTask(
        roomName: string,
        haulerCapacity: number,
        haulerCurrentCapacity: number,
    ): ITask | null {
        if (!roomName) {
            return;
        }
        this.init(roomName);
        const hasCargo = haulerCurrentCapacity > 0;


        const remainingCapacity = Math.max(0, haulerCapacity - haulerCurrentCapacity);
        const roomData = this.info[roomName];
        /**
         * τα structures Που χρειάζονται ανάγκες.
         */
        const validNeeds = Object.values(roomData.deliveryNeeds)
            .map(
                need => ({
                    need,
                    unassgned: this.getUnassignedDeliveryNeed(roomName, need.structureId, RESOURCE_ENERGY),
                    priority: need.priority,
                }
                )
            )
            .filter(item => item.unassgned > 0)
            .sort((a, b) => b.priority - a.priority);



        /* Εύρεση source */
        let placeholderSourceId: Id<_HasId> = null;
        if (remainingCapacity === 0) {
            // To creep δεν έχει χώρο. Δίνουμε task χωρίς source, για να πάει σε targets.
            placeholderSourceId = null;
        } else {
            //TODO εύρεση καλύτερου PickUp source, βάσει προτεραιότητας.
            placeholderSourceId = null;
        }


        // --------------εύρεση target.
        let placeholderTargetId: Id<_HasId> = null;






        const taskAmount = hasCargo ? haulerCurrentCapacity : Math.min(remainingCapacity, 50);
        const pickUpSources = this.info[roomName].pickupAvailabilities;
        const needs = this.info[roomName].deliveryNeeds;
        let i = 0;
        let source: any = null;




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
        const room = Game.rooms[roomName];
        if (!room) return;
        this.init(roomName);
        if (Game.time % LOGISTIC.UPDATE_TASKS_INTERVAL === 0) {
            this.updateEnergyTasks(roomName);
        }



        if (Game.time % 30 === 0) {
            this.cleanUpReservations(roomName);
            this.cleanupTasks(roomName);
        }
        return;
    }
    /**
 * Ορίζει ή ενημερώνει την τρέχουσα απαιτούμενη ποσότητα (`requiredAmount`) ενός στόχου παράδοσης.
 *
 * @param roomName - Το όνομα του δωματίου.
 * @param structureId - Το αναγνωριστικό της δομής προορισμού.
 * @param resourceType - Ο τύπος του πόρου.
 * @param requiredAmount - Η ποσότητα που λείπει από τη δομή.
 * @param priority - Η προτεραιότητα που δίνεται στη συγκεκριμμένη δομή.
 */
    public setDeliveryNeed(
        roomName: string,
        structureId: Id<_HasId>,
        resourceType: ResourceConstant,
        requiredAmount: number,
        priority: number,
    ): void {
        const roomData = this.info[roomName];
        if (!roomData) return;

        const key = this.getStructureResourceKey(structureId, resourceType);
        const sanitizedAmount = Math.max(0, requiredAmount);

        if (!roomData.deliveryNeeds[key]) {
            roomData.deliveryNeeds[key] = {
                structureId,
                resourceType,
                requiredAmount: sanitizedAmount,
                expectedIncoming: 0,
                priority: priority
            };
        } else {
            roomData.deliveryNeeds[key].requiredAmount = sanitizedAmount;
        }
    } // end of setDeliveryNeed
    /**
 * Επιστρέφει την ποσότητα που εξακολουθεί να λείπει από έναν στόχο αφού αφαιρεθεί
 * όση έχει ήδη δεσμευτεί από ενεργά tasks (`expectedIncoming`).
 *
 * @param roomName - Το όνομα του δωματίου.
 * @param structureId - Το αναγνωριστικό της δομής προορισμού.
 * @param resourceType - Ο τύπος του πόρου.
 * @returns Η καθαρή υπολειπόμενη ανάγκη προς κάλυψη.
 */
    public getUnassignedDeliveryNeed(
        roomName: string,
        structureId: Id<_HasId>,
        resourceType: ResourceConstant
    ): number {
        const entry = this.info[roomName]?.deliveryNeeds[this.getStructureResourceKey(structureId, resourceType)];
        if (!entry) return 0;
        return Math.max(0, entry.requiredAmount - entry.expectedIncoming);
    }

    /**
 * Δημιουργεί μοναδικό κλειδί αναζήτησης για συνδυασμό δομής και τύπου πόρου.
 *
 * @param structureId - Το αναγνωριστικό της δομής.
 * @param resourceType - Ο τύπος του πόρου.
 * @returns Το κλειδί μορφής `${structureId}:${resourceType}`.
 */
    private getStructureResourceKey(structureId: Id<_HasId>, resourceType: ResourceConstant): string {
        return `${structureId}:${resourceType}`;
    }
    /**
 * Δεσμεύει ποσότητα πόρου που αναμένεται να παραδοθεί σε έναν στόχο (`expectedIncoming`).
 *
 * @param roomName - Το όνομα του δωματίου.
 * @param structureId - Το αναγνωριστικό της δομής προορισμού.
 * @param resourceType - Ο τύπος του πόρου.
 * @param amount - Η ποσότητα προς δέσμευση.
 */
    public reserveExpectedIncoming(
        roomName: string,
        structureId: Id<_HasId>,
        resourceType: ResourceConstant,
        amount: number
    ): void {
        const entry = this.info[roomName]?.deliveryNeeds[this.getStructureResourceKey(structureId, resourceType)];
        if (!entry || amount <= 0) return;
        entry.expectedIncoming += amount;
    }

    /**
     * Αποδεσμεύει ποσότητα που είχε κρατηθεί ως αναμενόμενη παράδοση (`expectedIncoming`),
     * π.χ. όταν ένα task ολοκληρωθεί, ακυρωθεί ή λήξει.
     *
     * @param roomName - Το όνομα του δωματίου.
     * @param structureId - Το αναγνωριστικό της δομής προορισμού.
     * @param resourceType - Ο τύπος του πόρου.
     * @param amount - Η ποσότητα προς αποδέσμευση.
     */
    public releaseExpectedIncoming(
        roomName: string,
        structureId: Id<_HasId>,
        resourceType: ResourceConstant,
        amount: number
    ): void {
        const entry = this.info[roomName]?.deliveryNeeds[this.getStructureResourceKey(structureId, resourceType)];
        if (!entry || amount <= 0) return;
        entry.expectedIncoming = Math.max(0, entry.expectedIncoming - amount);
    }

    /**
     * Ορίζει ή ενημερώνει τη διαθέσιμη ποσότητα (`availableAmount`) μιας πηγής παραλαβής.
     *
     * @param roomName - Το όνομα του δωματίου.
     * @param structureId - Το αναγνωριστικό της πηγής.
     * @param resourceType - Ο τύπος του πόρου.
     * @param availableAmount - Η διαθέσιμη ποσότητα πόρου στην πηγή.
     */
    public setPickupAvailability(
        roomName: string,
        structureId: Id<_HasId>,
        resourceType: ResourceConstant,
        availableAmount: number,
        priority: number
    ): void {
        const roomData = this.info[roomName];
        if (!roomData) return;

        const key = this.getStructureResourceKey(structureId, resourceType);
        const sanitizedAmount = Math.max(0, availableAmount);

        if (!roomData.pickupAvailabilities[key]) {
            roomData.pickupAvailabilities[key] = {
                structureId,
                resourceType,
                availableAmount: sanitizedAmount,
                expectedOutgoing: 0,
                priority: priority,
            };
        } else {
            roomData.pickupAvailabilities[key].availableAmount = sanitizedAmount;
        }
    }

    /**
     * Επιστρέφει την ποσότητα που μπορεί ακόμη να δεσμευτεί προς παραλαβή από μια πηγή
     * αφού αφαιρεθεί όση έχει ήδη κλειδωθεί από ενεργά tasks (`expectedOutgoing`).
     *
     * @param roomName - Το όνομα του δωματίου.
     * @param structureId - Το αναγνωριστικό της πηγής.
     * @param resourceType - Ο τύπος του πόρου.
     * @returns Η καθαρή διαθέσιμη ποσότητα προς ανάθεση σε haulers.
     */
    public getUnassignedPickupAvailability(
        roomName: string,
        structureId: Id<_HasId>,
        resourceType: ResourceConstant
    ): number {
        const entry = this.info[roomName]?.pickupAvailabilities[this.getStructureResourceKey(structureId, resourceType)];
        if (!entry) return 0;
        return Math.max(0, entry.availableAmount - entry.expectedOutgoing);
    }

    /**
     * Δεσμεύει ποσότητα πόρου που αναμένεται να παραληφθεί από μια πηγή (`expectedOutgoing`).
     *
     * @param roomName - Το όνομα του δωματίου.
     * @param structureId - Το αναγνωριστικό της πηγής.
     * @param resourceType - Ο τύπος του πόρου.
     * @param amount - Η ποσότητα προς δέσμευση.
     */
    public reserveExpectedOutgoing(
        roomName: string,
        structureId: Id<_HasId>,
        resourceType: ResourceConstant,
        amount: number
    ): void {
        const entry = this.info[roomName]?.pickupAvailabilities[this.getStructureResourceKey(structureId, resourceType)];
        if (!entry || amount <= 0) return;
        entry.expectedOutgoing += amount;
    }

    /**
     * Αποδεσμεύει ποσότητα που είχε κρατηθεί ως αναμενόμενη παραλαβή (`expectedOutgoing`),
     * π.χ. όταν ένα task ακυρωθεί, λήξει ή δεν ολοκληρωθεί.
     *
     * @param roomName - Το όνομα του δωματίου.
     * @param structureId - Το αναγνωριστικό της πηγής.
     * @param resourceType - Ο τύπος του πόρου.
     * @param amount - Η ποσότητα προς αποδέσμευση.
     */
    public releaseExpectedOutgoing(
        roomName: string,
        structureId: Id<_HasId>,
        resourceType: ResourceConstant,
        amount: number
    ): void {
        const entry = this.info[roomName]?.pickupAvailabilities[this.getStructureResourceKey(structureId, resourceType)];
        if (!entry || amount <= 0) return;
        entry.expectedOutgoing = Math.max(0, entry.expectedOutgoing - amount);
    }
    /**
     * Χρησιμοποιείται για την αποστολή ενέργειας ή άλλων resource μεταξύ structure. Από storage σε terminal, από terminal σε storage, storage->factory Κτλ.
     * @param sourceId Από που θα πάρει το Resource
     * @param targetId που θα καταλήξει
     * @param amount 
     * @param resourceType 
     */
    public transferResource(roomName: string, sourceId: Id<_HasId>, targetId: Id<_HasId>, amount: number, resourceType: ResourceConstant = RESOURCE_ENERGY) {
        const source = Game.getObjectById(sourceId) as AnyStoreStructure;
        if (!source || !hasStore(source)) {
            return ERR_INVALID_ARGS;
        }
        const target = Game.getObjectById(targetId) as AnyStoreStructure;
        if (!target || !hasStore(target)) {
            return ERR_INVALID_TARGET;
        }
        const sourceAvailabity = source.store.getUsedCapacity(resourceType);
        if (sourceAvailabity < amount) {
            return ERR_NOT_ENOUGH_RESOURCES;
        }
        const targetFreeCapacity = target.store.getFreeCapacity(resourceType);
        if (targetFreeCapacity < amount) {
            return -102;
        }
        const packet: IPacket = {
            source: source,
            target: target,
            resourceType: resourceType,
            totalAmount: amount,
            transferredAmount: 0,
            priority: LOGISTIC.DEFAULT_PRIORITY_FOR_PACKET_TRANSFER,
        };
        this.info[roomName].packets.push(packet);
    } // end of transferResource


    private cleanupTasks(roomName: string) {
        const now = Game.time;
        throw new Error('Method not implemented.');
        //this.info[roomName].energyTasks = this.info[roomName].energyTasks.filter((task: ITask) => (now - task.created) < LOGISTIC.TASK_MAX_AGE_TICKS);
    }
    private cleanUpReservations(roomName: string) {
        throw new Error('Method not implemented.');
    }
    private getTargetPriority(structureId: Id<_HasId>): number {
        const structure = Game.getObjectById(structureId) as AnyStructure;
        if (!structure) {
            return 0;
        }
        return LOGISTIC.TARGETS_PRIORITIES[structure.structureType];
    } // end of getTargetPriority(id)
    private updateEnergyTasks(roomName: string): void {
        const Room = Game.rooms[roomName];
        const roomRCL: number = Room.controller.level;

        // check for soureContainers
        {
            const sourceContainers = roomCache.in(roomName).sourceContainers;

            for (const container of sourceContainers) {
                const energy = container.store.getUsedCapacity(RESOURCE_ENERGY);

                if (energy >= LOGISTIC.MIN_PICKUP.CONTAINER) {
                    this.setPickupAvailability(roomName, container.id, RESOURCE_ENERGY, energy, LOGISTIC.SOURCE_PRIORITIES.SOURCE_CONTAINER);
                } else {
                    this.setPickupAvailability(roomName, container.id, RESOURCE_ENERGY, 0, LOGISTIC.SOURCE_PRIORITIES.SOURCE_CONTAINER);
                }
            }
        }
        // check ForStorageLink
        {
            const storageLink = roomCache.in(roomName).storageLink;
            if (storageLink) {
                const linkEnergy = storageLink.store.getUsedCapacity(RESOURCE_ENERGY);
                if (linkEnergy >= LOGISTIC.MIN_PICKUP.STORAGE_LINK) {
                    this.setPickupAvailability(roomName, storageLink.id, RESOURCE_ENERGY, linkEnergy, LOGISTIC.SOURCE_PRIORITIES.STORAGE_LINK);
                } else {
                    this.setPickupAvailability(roomName, storageLink.id, RESOURCE_ENERGY, 0, LOGISTIC.SOURCE_PRIORITIES.STORAGE_LINK);
                }
            }
        }

        // check ruins
        {
            const ruins = roomCache.in(roomName).ruins;
            for (const ruin of ruins) {
                const energy = ruin.store.getUsedCapacity(RESOURCE_ENERGY);
                if (energy >= LOGISTIC.MIN_PICKUP.RUINS) {
                    this.setPickupAvailability(roomName, ruin.id, RESOURCE_ENERGY, energy, LOGISTIC.SOURCE_PRIORITIES.RUIN);
                } else {
                    this.setPickupAvailability(roomName, ruin.id, RESOURCE_ENERGY, energy, LOGISTIC.SOURCE_PRIORITIES.RUIN);
                }
            }
        }

        //check droppedEnergy 
        {
            const droppedEnergies = roomCache.in(roomName).droppedEnergy;
            for (const droppedEnergy of droppedEnergies) {
                const energy = droppedEnergy.amount;
                if (energy >= LOGISTIC.MIN_PICKUP.RUINS) {
                    this.setPickupAvailability(roomName, droppedEnergy.id, RESOURCE_ENERGY, energy, LOGISTIC.SOURCE_PRIORITIES.DROP_ENERGY);
                } else {
                    this.setPickupAvailability(roomName, droppedEnergy.id, RESOURCE_ENERGY, energy, LOGISTIC.SOURCE_PRIORITIES.DROP_ENERGY);
                }
            }

        }
        // Check for targets(structures who needs energy) -------------------------
        const spawns: AnyStoreStructure[] = roomCache.in(roomName).groupedStructures[STRUCTURE_SPAWN] as AnyStoreStructure[];
        for (const target of spawns) {
            const missing = target.store.getUsedCapacity(RESOURCE_ENERGY);
            if (missing < LOGISTIC.TARGET_FULL_PREFERENCES.SPAWN) {
                this.setDeliveryNeed(roomName, target.id, RESOURCE_ENERGY, SPAWN_ENERGY_CAPACITY - missing, LOGISTIC.TARGETS_PRIORITIES.STRUCTURE_SPAWN);
            } else {
                this.setDeliveryNeed(roomName, target.id, RESOURCE_ENERGY, 0, LOGISTIC.TARGETS_PRIORITIES.STRUCTURE_SPAWN);
            }
        }
        const extensions: AnyStoreStructure[] = roomCache.in(roomName).groupedStructures[STRUCTURE_EXTENSION] as AnyStoreStructure[];
        for (const target of extensions) {
            const missing = target.store.getUsedCapacity(RESOURCE_ENERGY);
            if (missing < LOGISTIC.TARGET_FULL_PREFERENCES.EXTENSION[roomRCL]) {
                this.setDeliveryNeed(roomName, target.id, RESOURCE_ENERGY, EXTENSION_ENERGY_CAPACITY[roomRCL] - missing, LOGISTIC.TARGETS_PRIORITIES.STRUCTURE_EXTENSION);
            } else {
                this.setDeliveryNeed(roomName, target.id, RESOURCE_ENERGY, 0, LOGISTIC.TARGETS_PRIORITIES.STRUCTURE_EXTENSION);
            }
        }

        const controllerContainer = roomCache.in(roomName).controllerContainer as AnyStoreStructure;
        if (controllerContainer) {
            const missing = controllerContainer.store.getUsedCapacity(RESOURCE_ENERGY);
            if (missing < LOGISTIC.TARGET_FULL_PREFERENCES.CONTROLLER_CONTAINER) {
                this.setDeliveryNeed(roomName, controllerContainer.id, RESOURCE_ENERGY, CONTAINER_CAPACITY - missing, LOGISTIC.TARGETS_PRIORITIES.CONTROLLER_CONTAINER);
            } else {
                this.setDeliveryNeed(roomName, controllerContainer.id, RESOURCE_ENERGY, 0, LOGISTIC.TARGETS_PRIORITIES.CONTROLLER_CONTAINER);
            }
        }

    } // end of updateEnergyTasks
    private init(roomName: string) {
        if (!this.info[roomName]) {
            this.info[roomName] = {
                packets: [],
                activeTasks: [],
                deliveryNeeds: {},
                pickupAvailabilities: {},
            };
        }
    }
    public showRoomInfo(roomName: string) {
        throw new Error('Method not implemented.');
    }
} // end of class 
export default new logisticManager;