import BaseRole from '@/role/role.base';
import { FSM } from '@/utils/utils.fsm';
const simpleHarvesterStates = new FSM({
    COLLECTING: function () {
        if (this.creep.store.getFreeCapacity() === 0) {
            simpleHarvesterStates.transition(this, 'WORKING', this.creep.memory);
            return;
        }
        if (this.getEnergyFromDroppedEnergy()) return true;
        if (this.getEnergyFromRuins()) return true;
        return this.gotoHarvesting();

    },
    WORKING: function () {
        if (this.creep.store[RESOURCE_ENERGY] === 0) {
            simpleHarvesterStates.transition(this, 'COLLECTING', this.creep.memory);
            return;
        }
        if (this.fillSpawnExtension()) return;
        if (this.buildStructures()) return;
        this.upgradeController();
    }
}); // end of simpleHarvesterStates

class SimpleHarvester extends BaseRole {
    run() {
        if (this.travelToHomeRoom()) return;
        simpleHarvesterStates.run(this, 'COLLECTING', this.creep.memory);
    }
}
export default SimpleHarvester;
