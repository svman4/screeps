import roomCache from "@/utils/utils.RoomCache";
import debugConsole from '@/utils/utils.debugConsole';
export class MilitaryController {
    /**
         * Κύρια λειτουργία - ελέγχει αν χρειαζόμαστε στρατό και τον δημιουργεί
         */
    run(roomName: string): void {
        const room = Game.rooms[roomName];
        if (!room) return;
        //    debugConsole.debugText("MilitaryController", "Start " + roomName);
        const hostiles = roomCache.in(roomName).hostileCreeps;
        const towers = roomCache.in(roomName).groupedStructures[STRUCTURE_TOWER] || [] as StructureTower[];

    }
} // end of class 
export default new MilitaryController();
