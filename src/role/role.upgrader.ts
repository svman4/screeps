/*
version 1.0.1
*/
import BaseRole from '@/role/role.base';
import { FSM } from '@/utils/utils.fsm';
const upgraderStates = new FSM({
    COLLECTING: function (this: Upgrader) {
        if (this.creep.store.getFreeCapacity() === 0) {
            upgraderStates.transition(this, 'WORKING', this.creep.memory);
            return;
        }
        this.getEnergy();
    },
    WORKING: function (this: Upgrader) {
        if (this.creep.store[RESOURCE_ENERGY] === 0) {
            upgraderStates.transition(this, 'COLLECTING', this.creep.memory);
            return;
        }
        this.upgradeController();
    }
}); // end of upgraderStates
class Upgrader extends BaseRole {
    constructor(creep: Creep) {
        super(creep);
    }
    run() {

        if (this.travelToHomeRoom()) return;

        if (this.checkYield()) return;

        upgraderStates.run(this, 'COLLECTING', this.creep.memory);
    }
} // end of upgraders
export default Upgrader;