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
    /**
     * ο Hauler Που θα κάνει το task.
     */
    haulerId?: Id<Creep>;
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

        /**  Πόσος χώρος ακόμα υπάρχει στο hauler.*/
        const remainingCapacity = Math.max(0, haulerCapacity - haulerCurrentCapacity);
        const roomData = this.info[roomName];
        /**
         * Στόχοι που χρειάζονται ενέργεια (ταξινομημένοι κατά προτεραιότητα)
         */
        const validNeeds = Object.values(roomData.deliveryNeeds)
            .map(
                need => ({
                    need,
                    unassigned: this.getUnassignedDeliveryNeed(roomName, need.structureId, RESOURCE_ENERGY),
                    priority: need.priority,
                }
                )
            )
            .filter(item => item.unassigned > 0)
            .sort((a, b) => b.priority - a.priority);

        // Αν δεν υπάρχει καμία ανάγκη παράδοσης στο δωμάτιο, δεν φτιάχνουμε task
        if (validNeeds.length === 0) {
            return null;
        }
        /**
         * Πηγές με διαθέσιμη ενέργεια (ταξινομημένες κατά προτεραιότητα)
         */
        const availableEnergy = Object.values(roomData.pickupAvailabilities)
            .map(available => ({
                available,
                unassigned: this.getUnassignedPickupAvailability(roomName, available.structureId, RESOURCE_ENERGY),
                priority: available.priority,
            }))
            .filter(item => item.unassigned > 0)
            .sort((a, b) => b.priority - a.priority);

        let selectedSourceId: Id<_HasId> | null = null;
        let availableToDeliver = haulerCurrentCapacity;

        //  Εύρεση πηγής (μόνο αν ο hauler έχει κενό χώρο και δεν μεταφέρει ήδη φορτίο)
        if (!hasCargo && remainingCapacity > 0) {
            // Αποφεύγουμε η πηγή να είναι ίδια με τον κορυφαίο στόχο (π.χ. storage -> storage)
            const bestSource = availableEnergy.find(
                src => !(validNeeds.length === 1 && src.available.structureId === validNeeds[0].need.structureId)
            );
            //TODO ΝΑ εξεταστεί αν πρέπει η πηγή να έχει ποτέ σχέση με το target.
            if (!bestSource) {
                return null;
            }

            selectedSourceId = bestSource.available.structureId;
            // Η ενέργεια που θα διανείμουμε περιορίζεται από τη χωρητικότητα του hauler ΚΑΙ το απόθεμα της πηγής
            availableToDeliver = Math.min(remainingCapacity, bestSource.unassigned);
        }
        if (availableToDeliver <= 0) {
            return null;
        }

        const targets: ITaskTarget[] = [];
        let energyLeftToAssign = availableToDeliver;
        let highestPriority = validNeeds[0].priority;

        for (const item of validNeeds) {
            if (energyLeftToAssign <= 0) break;

            // Μην παραδίδεις στην ίδια δομή από την οποία μόλις έκανες pickup
            if (item.need.structureId === selectedSourceId) continue;

            const amountForTarget = Math.min(energyLeftToAssign, item.unassigned);
            if (amountForTarget > 0) {
                targets.push({
                    targetId: item.need.structureId,
                    amount: amountForTarget,
                });
                energyLeftToAssign -= amountForTarget;
            }
        }

        // Αν τελικά δεν βρέθηκε έγκυρος στόχος (π.χ. υπήρχε μόνο το ίδιο structure)
        if (targets.length === 0) {
            return null;
        }

        const totalTaskAmount = availableToDeliver - energyLeftToAssign;

        // 5. Δέσμευση πόρων (Two-Sided Reservations)
        if (selectedSourceId) {
            this.reserveExpectedOutgoing(roomName, selectedSourceId, RESOURCE_ENERGY, totalTaskAmount);
        }
        for (const target of targets) {
            this.reserveExpectedIncoming(roomName, target.targetId, RESOURCE_ENERGY, target.amount);
        }

        // 6. Δημιουργία & καταχώρηση του Task στα activeTasks
        const newTask: ITask = {
            id: `task-${roomName}-${Game.time}-${Math.floor(Math.random() * 1000)}`,
            created: Game.time,
            sourceId: selectedSourceId,
            targets,
            resourceType: RESOURCE_ENERGY,
            amount: totalTaskAmount,
            priority: highestPriority,
        };

        roomData.activeTasks.push(newTask);

        return newTask;
    } // end of getNewTask
    public run(roomName: string) {
        const room = Game.rooms[roomName];
        if (!room) return;
        this.init(roomName);
        if (Game.time % LOGISTIC.UPDATE_TASKS_INTERVAL === 0) {
            this.updateEnergyTasks(roomName);
        }



        if (Game.time % LOGISTIC.CLEANUP_INTERVAL === 0) {
            this.cleanupTasks(roomName);
            this.cleanUpReservations(roomName);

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
            // Το Priority έχει ήδη τιμή από την πρώτη καταχώρηση, και δε πρόκειται να αλλάξει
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
            // Το Priority έχει ήδη τιμή από την πρώτη καταχώρηση, και δε πρόκειται να αλλάξει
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
        const roomData = this.info[roomName];
        if (!roomData) {
            return;
        }
        const now = Game.time;
        const remainingTasks: ITask[] = [];
        for (const task of roomData.activeTasks) {
            const isExpired = (now - task.created) >= LOGISTIC.TASK_MAX_AGE_TICKS;
            const hasNoTargets = !task.targets || task.targets.length === 0;
            const isCreepDead = task.haulerId ? !Game.getObjectById(task.haulerId) : false;
            if (isExpired || hasNoTargets || isCreepDead) {
                // Αφού το task δεν έχει πηγές, τότε αποδεσμεύουμεε την κράτηση ενέργειας από την πηγή, για χρήση σε άλλο task
                if (task.sourceId) {
                    this.releaseExpectedOutgoing(roomName, task.sourceId, task.resourceType, task.amount);
                }
                for (const target of task.targets) {
                    this.releaseExpectedIncoming(roomName, target.targetId, task.resourceType, target.amount);
                }
            } else {
                remainingTasks.push(task);
            }
        }
        roomData.activeTasks = remainingTasks;
    } // end of cleanupTasks
    public completeTask(roomName: string, taskId?: string): void {
        const roomData = this.info[roomName];
        if (!roomData || !taskId) return;
        roomData.activeTasks = roomData.activeTasks.filter(t => t.id !== taskId);
    }
    private cleanUpReservations(roomName: string) {
        const roomData = this.info[roomName];
        if (!roomData) {
            return;
        }
        for (const key of Object.keys(roomData.deliveryNeeds)) {
            const entry = roomData.deliveryNeeds[key];
            const obj = Game.getObjectById(entry.structureId);
            if (!obj) {
                delete roomData.deliveryNeeds[key];
            }
        }
        //----------Καθαρισμός ανύπαρκτων πηγών (ruins, droppedEnergy, κατεστραμμένα containers)---
        for (const key of Object.keys(roomData.pickupAvailabilities)) {
            const entry = roomData.pickupAvailabilities[key];
            const obj = Game.getObjectById(entry.structureId);
            if (!obj) {
                delete roomData.pickupAvailabilities[key];
            }
        }
    } // end of cleanUpReservations

    /**
     * 
     * @param roomName 
     */
    private updateEnergyTasks(roomName: string): void {
        const Room = Game.rooms[roomName];
        const roomRCL: number = Room.controller.level;
        const cache = roomCache.in(roomName);
        // check for sourceContainers
        {
            const sourceContainers = cache.sourceContainers;

            for (const container of sourceContainers) {
                const energy = container.store.getUsedCapacity(RESOURCE_ENERGY);

                if (energy >= LOGISTIC.MIN_PICKUP.CONTAINER) {
                    this.setPickupAvailability(roomName, container.id, RESOURCE_ENERGY, energy, LOGISTIC.SOURCE_PRIORITIES.SOURCE_CONTAINER);
                } else {
                    this.setPickupAvailability(roomName, container.id, RESOURCE_ENERGY, 0, LOGISTIC.SOURCE_PRIORITIES.SOURCE_CONTAINER);
                }
            }
        }
        // check for StorageLink
        {
            const storageLink = cache.storageLink;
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
            const ruins = cache.ruins;
            for (const ruin of ruins) {
                const energy = ruin.store.getUsedCapacity(RESOURCE_ENERGY);
                if (energy >= LOGISTIC.MIN_PICKUP.RUINS) {
                    this.setPickupAvailability(roomName, ruin.id, RESOURCE_ENERGY, energy, LOGISTIC.SOURCE_PRIORITIES.RUIN);
                } else {
                    this.setPickupAvailability(roomName, ruin.id, RESOURCE_ENERGY, 0, LOGISTIC.SOURCE_PRIORITIES.RUIN);
                }
            }
        }

        //check droppedEnergy 
        {
            const droppedEnergies = cache.droppedEnergy;
            for (const droppedEnergy of droppedEnergies) {
                const energy = droppedEnergy.amount;
                if (energy >= LOGISTIC.MIN_PICKUP.RUINS) {
                    this.setPickupAvailability(roomName, droppedEnergy.id, RESOURCE_ENERGY, energy, LOGISTIC.SOURCE_PRIORITIES.DROP_ENERGY);
                } else {
                    this.setPickupAvailability(roomName, droppedEnergy.id, RESOURCE_ENERGY, 0, LOGISTIC.SOURCE_PRIORITIES.DROP_ENERGY);
                }
            }

        }

        // Check for targets(structures who needs energy) -------------------------
        const spawns: AnyStoreStructure[] = cache.groupedStructures[STRUCTURE_SPAWN] as AnyStoreStructure[];
        if (spawns && spawns.length > 0) {
            for (const target of spawns) {
                const havingEnergy = target.store.getUsedCapacity(RESOURCE_ENERGY);
                if (havingEnergy < LOGISTIC.TARGET_FULL_PREFERENCES.SPAWN) {
                    this.setDeliveryNeed(roomName, target.id, RESOURCE_ENERGY, SPAWN_ENERGY_CAPACITY - havingEnergy, LOGISTIC.TARGETS_PRIORITIES.STRUCTURE_SPAWN);
                } else {
                    this.setDeliveryNeed(roomName, target.id, RESOURCE_ENERGY, 0, LOGISTIC.TARGETS_PRIORITIES.STRUCTURE_SPAWN);
                }
            }
        }
        const extensions: AnyStoreStructure[] = cache.groupedStructures[STRUCTURE_EXTENSION] as AnyStoreStructure[];
        if (extensions && extensions.length > 0) {
            for (const target of extensions) {
                const havingEnergy = target.store.getUsedCapacity(RESOURCE_ENERGY);
                if (havingEnergy < LOGISTIC.TARGET_FULL_PREFERENCES.EXTENSION[roomRCL]) {
                    this.setDeliveryNeed(roomName, target.id, RESOURCE_ENERGY, EXTENSION_ENERGY_CAPACITY[roomRCL] - havingEnergy, LOGISTIC.TARGETS_PRIORITIES.STRUCTURE_EXTENSION);
                } else {
                    this.setDeliveryNeed(roomName, target.id, RESOURCE_ENERGY, 0, LOGISTIC.TARGETS_PRIORITIES.STRUCTURE_EXTENSION);
                }
            }
        }

        const controllerContainer = cache.controllerContainer as AnyStoreStructure;
        if (controllerContainer) {
            const havingEnergy = controllerContainer.store.getUsedCapacity(RESOURCE_ENERGY);
            if (havingEnergy < LOGISTIC.TARGET_FULL_PREFERENCES.CONTROLLER_CONTAINER) {
                this.setDeliveryNeed(roomName, controllerContainer.id, RESOURCE_ENERGY, CONTAINER_CAPACITY - havingEnergy, LOGISTIC.TARGETS_PRIORITIES.CONTROLLER_CONTAINER);
            } else {
                this.setDeliveryNeed(roomName, controllerContainer.id, RESOURCE_ENERGY, 0, LOGISTIC.TARGETS_PRIORITIES.CONTROLLER_CONTAINER);
            }
        }
        const towers: AnyStoreStructure[] = cache.groupedStructures[STRUCTURE_TOWER] as AnyStoreStructure[];
        if (towers) {
            for (const tower of towers) {
                const havingEnergy = tower.store.getUsedCapacity(RESOURCE_ENERGY);
                if (havingEnergy < LOGISTIC.TARGET_FULL_PREFERENCES.TOWER) {
                    this.setDeliveryNeed(roomName, tower.id, RESOURCE_ENERGY, TOWER_CAPACITY - havingEnergy, LOGISTIC.TARGETS_PRIORITIES.STRUCTURE_TOWER);
                } else {
                    this.setDeliveryNeed(roomName, tower.id, RESOURCE_ENERGY, 0, LOGISTIC.TARGETS_PRIORITIES.STRUCTURE_TOWER);
                }
            }
        }
        const storage = Room.storage;
        if (storage) {
            const havingEnergy = storage.store.getUsedCapacity(RESOURCE_ENERGY);
            if (havingEnergy < LOGISTIC.TARGET_FULL_PREFERENCES.STORAGE) {
                this.setDeliveryNeed(roomName, storage.id, RESOURCE_ENERGY, STORAGE_CAPACITY - havingEnergy, LOGISTIC.TARGETS_PRIORITIES.STORAGE);
            } else {
                this.setDeliveryNeed(roomName, storage.id, RESOURCE_ENERGY, 0, LOGISTIC.TARGETS_PRIORITIES.STORAGE);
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
    public showRoomInfo(roomName: string): void {
        const roomData = this.info[roomName];
        if (!roomData) {
            console.log(`[LogisticManager] Δεν υπάρχουν δεδομένα για το δωμάτιο ${roomName}.`);
            return;
        }

        const lines: string[] = [];
        lines.push(`=== 📦 Logistics Info: ${roomName} (Tick: ${Game.time}) ===`);

        // 1. Pickup Availabilities
        const sources = Object.values(roomData.pickupAvailabilities).filter(s => s.availableAmount > 0 || s.expectedOutgoing > 0);
        lines.push(`🟢 Πηγές (${sources.length}):`);
        for (const s of sources) {
            const obj = Game.getObjectById(s.structureId) as any;
            const label = obj?.structureType ?? (obj?.amount !== undefined ? 'dropped' : 'ruin');
            const pos = obj?.pos ? `(${obj.pos.x},${obj.pos.y})` : '(?)';
            lines.push(`   • ${label} ${pos} [${s.structureId.slice(-4)}]: Avail=${s.availableAmount}, Reserved=${s.expectedOutgoing}, Prio=${s.priority}`);
        }

        // 2. Delivery Needs
        const needs = Object.values(roomData.deliveryNeeds).filter(n => n.requiredAmount > 0 || n.expectedIncoming > 0);
        lines.push(`🔴 Στόχοι (${needs.length}):`);
        for (const n of needs) {
            const obj = Game.getObjectById(n.structureId) as AnyStructure | null;
            const label = obj?.structureType ?? 'unknown';
            const pos = obj?.pos ? `(${obj.pos.x},${obj.pos.y})` : '(?)';
            lines.push(`   • ${label} ${pos} [${n.structureId.slice(-4)}]: Need=${n.requiredAmount}, Incoming=${n.expectedIncoming}, Prio=${n.priority}`);
        }

        // 3. Active Tasks
        lines.push(`🚚 Ενεργά Tasks (${roomData.activeTasks.length}):`);
        for (const t of roomData.activeTasks) {
            const age = Game.time - t.created;
            const targetSummary = t.targets.map(tg => `${tg.targetId.slice(-4)}(${tg.amount})`).join(' -> ');
            lines.push(`   • [${t.id}] Age=${age}t | Amt=${t.amount} | Src=${t.sourceId ? t.sourceId.slice(-4) : 'CARGO'} -> [${targetSummary}]`);
        }

        // 4. Packets
        if (roomData.packets.length > 0) {
            lines.push(`📨 Packets (${roomData.packets.length}):`);
            for (const p of roomData.packets) {
                lines.push(`   • ${p.resourceType}: ${p.transferredAmount}/${p.totalAmount} (${p.source.structureType} -> ${p.target.structureType})`);
            }
        }

        console.log(lines.join('\n'));
    }
} // end of class 
export default new logisticManager;