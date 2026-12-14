
import { FSM } from "@/utils/utils.fsm";
import { SPAWN_CONSTANTS } from '@/constants';
import { ITask, ITaskTarget } from "@/logistic/manager.logistics";
import logisticManager from "@/logistic/manager.logistics";

import debugConsole from "@/utils/utils.debugConsole";
import MovementManager from "@/manager.movement";
import { hasStore } from "@/types";



const haulerStates = new FSM({
   INITIALISE_LIFE_CYCLE: function (this: Hauler) {
      // Καλείται μόνο την πρώτη φορά για την αρχικοποίηση του hauler.
      if (this.creep.memory.init === true) {
         this.creep.memory[SPAWN_CONSTANTS.LEAD_TIME_KEY] = this.getSpawningDuration(this.creep) + SPAWN_CONSTANTS.LEAD_TIME_OFFSET_FOR_HAULER;
         delete this.creep.memory.init;
      }
      haulerStates.transition(this, "IDLE", this.creep.memory);
   },
   /**
    * Μόνο όταν δεν έχει κάποιο task για εκτέλεση.
    * @param this 
    */
   IDLE: function (this: Hauler) {
      let task = logisticManager.getNewTask(
         this.creep.memory.homeRoom,
         this.creep.store.getCapacity(),
         this.creep.store.getUsedCapacity());
      //TODO εφόσον δε βρει task τότε να πηγαίνει εκτός δρόμου ώστε να μην ενοχλεί.
      if (task) {
         // Έχουμε task.
         task.haulerId = this.creep.id;
         this.creep.memory.task = task;
         const nextState = task.sourceId ? "MOVING_TO_SOURCE" : "MOVING_TO_TARGET";
         haulerStates.transition(this, nextState, this.creep.memory);
      }
   },
   MOVING_TO_SOURCE: function (this: Hauler) {
      let task = this.creep.memory.task;
      if (!task) {
         // Δεν υπάρχει task στη μνήμη οπότε μεταφερόμαστε στο idle.
         haulerStates.transition(this, "IDLE", this.creep.memory);
         return;
      }
      if (!task.sourceId) {
         // δεν υπάρχει sourceId στο task. Ή δεν χρειάζεται ή υπάρχει κάποιο πρόβλημα. 
         this.handleMissingOrEmptySource(task);
         return;
      }
      const source = task.sourceId ? Game.getObjectById(task.sourceId) : null;

      if (!source) {
         debugConsole.debugText("Hauler", `${task.id} source id : ${task.sourceId} not found`);
         this.handleMissingOrEmptySource(task);
         return;
      }
      const storeOwner = source as AnyStoreStructure | Tombstone | Ruin;
      if (source instanceof Resource) {
         const resourceSource = source as Resource;
         if (resourceSource.resourceType !== task.resourceType || resourceSource.amount === 0) {
            debugConsole.debugText("Hauler", `${task.id} resource id : ${task.sourceId} is empty or different type`);
            this.handleMissingOrEmptySource(task);
            return;
         }
      } else if (storeOwner.store && storeOwner.store.getUsedCapacity(task.resourceType) === 0) {
         debugConsole.debugText("Hauler", `${task.id} source id : ${task.sourceId} is empty.`);
         this.handleMissingOrEmptySource(task);
         return;
      }
      if (this.creep.pos.inRangeTo(storeOwner, 1) === false) {
         // Δεν έχουμε φτάσει ακόμα στο source.
         MovementManager.smartMove(this.creep, storeOwner, 1);
         // TODO μήπως να κοιτάμε αν υπάρχει πηγή γύρω μας την ώρα που περπατάμε;
         return;
      } else {
         haulerStates.transition(this, "COLLECTING", this.creep.memory);
      }

   }, // end of MOVING_TO_SOURCE
   COLLECTING: function (this: Hauler) {
      // Για να είναι εδώ σημαίνει πως είμαστε ήδη δίπλα στη πηγή του task.
      let task = this.creep.memory.task;

      if (!task) {
         // Δεν υπάρχει task στη μνήμη οπότε μεταφερόμαστε στο idle.
         haulerStates.transition(this, "IDLE", this.creep.memory);
         return;
      }

      const freeCapacity = this.creep.store.getFreeCapacity(task.resourceType);
      if (freeCapacity === 0) {
         // O Hauler εχει γεμίσει ξεκινάμε τη διαδρομή για το target.
         haulerStates.transition(this, "MOVING_TO_TARGET", this.creep.memory);
         return;
      }

      if (!task.sourceId) {
         // δεν υπάρχει sourceId στο task. Ή δεν χρειάζεται ή υπάρχει κάποιο πρόβλημα. 
         this.handleMissingOrEmptySource(task);
         return;
      }
      const source = Game.getObjectById(task.sourceId) as AnyStoreStructure;

      if (!source) {
         debugConsole.debugText("Hauler", `${task.id} source id : ${task.sourceId} not found`);
         this.handleMissingOrEmptySource(task);
         return;
      }

      // Αν για οποιονδήποτε λόγο βγήκε εκτός εμβέλειας 1, ξαναγυρνάει σε μετακίνηση.
      if (!this.creep.pos.isNearTo((source as Structure).pos)) {
         haulerStates.transition(this, "MOVING_TO_SOURCE", this.creep.memory);
         return;
      }
      let availableInSource = 0;
      if (source instanceof Resource) {
         if (source.resourceType !== task.resourceType) {
            this.handleMissingOrEmptySource(task);
            return;
         }
         availableInSource = source.amount;
      } else if (hasStore(source)) {
         availableInSource = source.store.getUsedCapacity(task.resourceType) ?? 0;
      } else {
         debugConsole.debugText("Hauler", `${task.id} source id : ${task.sourceId} cannot be collected from.`);
         this.handleMissingOrEmptySource(task);
         return;
      }

      if (availableInSource <= 0) {
         debugConsole.debugText("Hauler", `${task.id} source id : ${task.sourceId} is empty during COLLECTING.`);
         this.handleMissingOrEmptySource(task);
         return;
      }
      const currentCarried = this.creep.store.getUsedCapacity(task.resourceType) ?? 0;
      const remainingForTask = Math.max(0, task.amount - currentCarried);
      const amountToCollect = Math.min(freeCapacity, remainingForTask, availableInSource);

      if (amountToCollect <= 0) {
         haulerStates.transition(this, "MOVING_TO_TARGET", this.creep.memory);
         return;
      }

      const result =
         source instanceof Resource
            ? this.creep.pickup(source)
            : this.creep.withdraw(source as AnyStoreStructure, task.resourceType, amountToCollect);


      if (result === OK) {
         // Αποδέσμευση της πηγής και μηδενισμός sourceId αφού ολοκληρώθηκε το pickup
         if (task.sourceId) {
            logisticManager.releaseExpectedOutgoing(this.creep.memory.homeRoom, task.sourceId, task.resourceType, task.amount);
            task.sourceId = null;
         }
         const willBeFull = freeCapacity - amountToCollect <= 0;
         const willCompleteTaskAmount = currentCarried + amountToCollect >= task.amount;
         if (willBeFull || willCompleteTaskAmount) {
            haulerStates.transition(this, "MOVING_TO_TARGET", this.creep.memory);
         }
         return;
      }

      if (result === ERR_NOT_ENOUGH_RESOURCES) {
         this.handleMissingOrEmptySource(task);
         return;
      }

      if (result === ERR_FULL) {
         haulerStates.transition(this, "MOVING_TO_TARGET", this.creep.memory);
         return;
      }


   }, // end of COLLECTING
   MOVING_TO_TARGET: function (this: Hauler) {
      let task = this.creep.memory.task;
      if (!task) {
         // Δεν υπάρχει task στη μνήμη οπότε μεταφερόμαστε στο idle.
         haulerStates.transition(this, "IDLE", this.creep.memory);
         return;
      }

      const carriedAmount = this.creep.store.getUsedCapacity(task.resourceType) ?? 0;
      if (carriedAmount <= 0) {
         delete this.creep.memory.task;
         haulerStates.transition(this, "IDLE", this.creep.memory);
         return;
      }

      if (task.targets && task.targets.length === 0) {
         // Δεν έχει άλλο προορισμό, επιστρέφουμε σε idle για νέο task.
         haulerStates.transition(this, "IDLE", this.creep.memory);
         return;
      }

      let targetStructure: AnyStoreStructure | null = null;
      let foundValidTarget: boolean = false;

      do {
         if (task.targets.length === 0) {
            // δεν έχει προορισμούς οπότε κλείνει ο βρόγχος.
            break;
         }
         const currentTarget: ITaskTarget = task.targets[0];

         if (!currentTarget || !currentTarget.targetId) {
            task.targets.shift();
            continue;
         }
         const obj = Game.getObjectById(currentTarget.targetId) as AnyStructure;
         if (!obj || !hasStore(obj)) {
            task.targets.shift();
            continue;
         }

         const storeObj = obj as AnyStoreStructure;
         const targetFreeCapacity = storeObj.store.getFreeCapacity(task.resourceType);
         if (targetFreeCapacity === null || targetFreeCapacity <= 0) {
            logisticManager.releaseExpectedIncoming(this.creep.memory.homeRoom, storeObj.id, RESOURCE_ENERGY, currentTarget.amount);
            task.targets.shift();
            continue;
         }
         targetStructure = storeObj;
         foundValidTarget = true;
      } while (task.targets.length > 0 && !foundValidTarget);
      if (!foundValidTarget || !targetStructure) {
         logisticManager.completeTask(this.creep.memory.homeRoom, task.id)
         delete this.creep.memory.task;
         haulerStates.transition(this, "IDLE", this.creep.memory);
         return;
      }
      if (!this.creep.pos.inRangeTo(targetStructure, 1)) {
         MovementManager.smartMove(this.creep, targetStructure, 1);
         return;
      }

      haulerStates.transition(this, "DELIVERING", this.creep.memory);
   }, // end of MOVE_TO_TARGET
   DELIVERING: function (this: Hauler) {
      let task = this.creep.memory.task;
      const homeRoom = this.creep.memory.homeRoom;
      if (!task) {
         // Δεν υπάρχει task στη μνήμη οπότε μεταφερόμαστε στο idle.
         haulerStates.transition(this, "IDLE", this.creep.memory);
         return;
      }
      if (!task.targets || task.targets.length === 0) {
         // Δεν έχει άλλο προορισμό, επιστρέφουμε σε idle για νέο task.
         logisticManager.completeTask(homeRoom, task.id);
         delete this.creep.memory.task;
         haulerStates.transition(this, "IDLE", this.creep.memory);

         return;
      }
      const currentTaskTarget = task.targets[0];
      const targetStructure = Game.getObjectById(currentTaskTarget.targetId) as AnyStoreStructure;
      if (!targetStructure) {
         logisticManager.releaseExpectedIncoming(homeRoom, currentTaskTarget.targetId, task.resourceType, currentTaskTarget.amount);
         task.targets.shift();
         haulerStates.transition(this, "MOVING_TO_TARGET", this.creep.memory);
         return;
      }
      const targetFreeCapacity = targetStructure.store.getFreeCapacity(task.resourceType);
      if (targetFreeCapacity <= 0) {
         // Ο στόχος γέμισε από αλλού, αποδεσμεύουμε το reservation και πάμε στον επόμενο
         logisticManager.releaseExpectedIncoming(homeRoom, currentTaskTarget.targetId, task.resourceType, currentTaskTarget.amount);
         task.targets.shift();
         haulerStates.transition(this, "MOVING_TO_TARGET", this.creep.memory);
         return;
      }
      if (!this.creep.pos.isNearTo(targetStructure)) {
         // Εφόσον δεν είναι δίπλα στο στόχο, πάμε σε MOVING_TO_TARGET για να πλησιάσουμε.
         haulerStates.transition(this, "MOVING_TO_TARGET", this.creep.memory);
         return;
      }
      let carriedAmount = this.creep.store.getUsedCapacity(task.resourceType);
      const amountToTransfer = Math.min(carriedAmount, targetFreeCapacity, currentTaskTarget.amount);
      const result = this.creep.transfer(targetStructure, task.resourceType, amountToTransfer);
      if (result === OK) {
         currentTaskTarget.amount -= amountToTransfer;
         logisticManager.releaseExpectedIncoming(homeRoom, currentTaskTarget.targetId, task.resourceType, amountToTransfer);
         if (currentTaskTarget.amount <= 0) {
            task.targets.shift();
         }
         carriedAmount -= amountToTransfer;
         if (carriedAmount <= 0 || task.targets.length === 0) {
            // Αποδέσμευση τυχόν υπολοίπων αν άδειασε ο hauler νωρίτερα
            for (const rem of task.targets) {
               logisticManager.releaseExpectedIncoming(homeRoom, rem.targetId, task.resourceType, rem.amount);
            }
            logisticManager.completeTask(homeRoom, task.id);
            delete this.creep.memory.task;
            haulerStates.transition(this, "IDLE", this.creep.memory);
            return;
         }
         if (task.targets.length > 0) {
            haulerStates.transition(this, "MOVING_TO_TARGET", this.creep.memory);
         }
         return;
      }
      if (result === ERR_FULL) {
         logisticManager.releaseExpectedIncoming(homeRoom, currentTaskTarget.targetId, task.resourceType, currentTaskTarget.amount);
         task.targets.shift();
         haulerStates.transition(this, "MOVING_TO_TARGET", this.creep.memory);
         return;
      }
      debugConsole.debugText("Hauler", `${task.id} unexpected transfer result ${result} to target ${currentTaskTarget.targetId}.`);
   }, // end of DELIVERING

}); // end of builderStates

export class Hauler {
   public creep: Creep;
   /**
        * Υπολογίζει πόσα ticks χρειάστηκαν για την κατασκευή του Creep.
        * @returns {number} Ο συνολικός χρόνος σε ticks (body length * 3).
        */
   protected getSpawningDuration(creep: Creep): number {
      if (!creep || !creep.body) return 0;

      const spawnTimeConstant = (typeof CREEP_SPAWN_TIME !== 'undefined') ? CREEP_SPAWN_TIME : 3;
      return creep.body.length * spawnTimeConstant;
   }
   public run(creep: Creep) {
      if (creep.spawning) return;
      this.creep = creep;
      if (creep.ticksToLive < this.creep.memory[SPAWN_CONSTANTS.LEAD_TIME_KEY]) {
         // Αν ο hauler έχει λίγη ζωή, του αναθέτουμε να πάει για ανακύκλωση αντί να ξεκινήσει νέο task
         creep.memory.role = "to_be_recycled";
         return;
      }


      haulerStates.run(this, "INITIALISE_LIFE_CYCLE", creep.memory);
   } // end of run

   protected handleMissingOrEmptySource(task: ITask) {
      const homeRoom = this.creep.memory.homeRoom;
      if (task.sourceId) {
         logisticManager.releaseExpectedOutgoing(homeRoom, task.sourceId, task.resourceType, task.amount);
         task.sourceId = null;
      }


      if (this.creep.store.getUsedCapacity(task.resourceType) > 0) {
         haulerStates.transition(this, "MOVING_TO_TARGET", this.creep.memory);
      } else {
         for (const target of task.targets) {
            logisticManager.releaseExpectedIncoming(homeRoom, target.targetId, task.resourceType, target.amount);
         }
         logisticManager.completeTask(homeRoom, task.id);
         delete this.creep.memory.task;
         haulerStates.transition(this, "IDLE", this.creep.memory);
      }
   } // end of handleMissingOrEmptySource
} // end of class


export default new Hauler()