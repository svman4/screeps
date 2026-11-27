import BaseRole from "./role.base";
import { FSM } from "./utils.fsm";
import { SPAWN_CONSTANTS } from './constants';


const haulerStates = new FSM({
   INITIALISE_LIFE_CYCLE: function (this: Hauler) {
      if (this.creep.memory.init === true) {
         this.creep.memory[SPAWN_CONSTANTS.LEAD_TIME_KEY] = this.getSpawningDuration(this.creep) + 30;
         delete this.creep.memory.init;
      }
      haulerStates.transition(this, "FIND_TASK", this.creep.memory);

   },
   FIND_TASK: function (this: Hauler) {
      //TODO εφόσον δε βρει task τότε να πηγαίνει εκτός δρόμου ώστε να μην ενοχλεί.





      if (this.creep.store[RESOURCE_ENERGY] === 0) {
         haulerStates.transition(this, 'COLLECTING', this.creep.memory);
         return;
      }

   }
}); // end of builderStates

export class Hauler {
   public creep: Creep;


   /**
        * Υπολογίζει πόσα ticks χρειάστηκαν για την κατασκευή του Creep.
        * @returns {number} Ο συνολικός χρόνος σε ticks (body length * 3).
        */
   protected getSpawningDuration(creep: Creep): number {
      if (!creep || !creep.body) return 0;
      // Το CREEP_SPAWN_TIME είναι συνήθως 3, αλλά καλό είναι να το έχουμε ως global constant
      const spawnTimeConstant = (typeof CREEP_SPAWN_TIME !== 'undefined') ? CREEP_SPAWN_TIME : 3;
      return creep.body.length * spawnTimeConstant;
   }
   public run(creep: Creep) {
      this.creep = creep;
      if (creep.ticksToLive < this.creep.memory[SPAWN_CONSTANTS.LEAD_TIME_KEY]) {
         // Αν ο hauler έχει λίγη ζωή, του αναθέτουμε να πάει για ανακύκλωση αντί να ξεκινήσει νέο task
         creep.memory.role = "to_be_recycled";
         return;
      }


      haulerStates.run(this, "INITIALISE_LIFE_CYCLE", creep.memory);
   }
} // end of class
export default new Hauler()