/**
 * MANAGER: Link Network
 * VERSION: 1.3.0
 * DESCRIPTION: Διαχειρίζεται την αυτόματη μεταφορά ενέργειας μεταξύ των Links.
 * * CHANGES 1.3.0:
 * - Προσθήκη εγγραφής του Storage Link ID στο Room Memory (storageLinkId).
 * - Δυνατότητα αναγνώρισης του Link από το Logistics Manager για αυτόματη εκκένωση/τροφοδοσία.
 */



import { LINK_CONSTANTS } from '@/constants';
import utilsDebugConsole from '@/utils/utils.debugConsole';
import roomCache from "@/utils/utils.RoomCache";
// Τύπος για την κατηγοριοποίηση των links
interface LinkCategories {

}
interface RoomLinkData {
    room: Room,
    senders?: StructureLink[];
    receivers?: StructureLink[];
    storageLink?: StructureLink | null;
    controllerLink?: StructureLink | null;
}
export class LinkManager {
    private info: { [roomName: string]: RoomLinkData } = {};



    private initRoomData(roomName: string) {

        const data = this.info[roomName];
        if (!data) {
            utilsDebugConsole.debugText("Link manager ", "Not found data for this Room " + roomName);
            this.info[roomName] = {
                room: Game.rooms[roomName],
                senders: [],
                receivers: [],
                storageLink: null,
                controllerLink: null,

            }
        }

        this.categorizeLinks(data);
    } // end of initRoomData(string)

    /**
         * Εκτυπώνει την κατάσταση του δικτύου Link για debugging.
         */
    debugCategories(roomName: string): void {
        const data = this.info[roomName];

        console.log(`--- Link Report [${data.room.name}] ---`);
        console.log(`Senders: ${data.senders.length}`);
        console.log(`Storage Link: ${data.storageLink ? 'OK' : 'MISSING'}`);
        console.log(`Controller Link: ${data.controllerLink ? 'OK' : 'MISSING'}`);
    }

    /**
     * Κύρια λογική εκτέλεσης.
     */
    run(roomName: string): void {
        if (!this.info[roomName]) {
            this.initRoomData(roomName);
        }
        const dataInfo = this.info[roomName];
        const links = roomCache.in(roomName).groupedStructures[STRUCTURE_LINK];
        if (!links || links.length < 2) {
            return;
        }



        for (const sender of dataInfo.senders) {
            // Έλεγχος αν ο Sender έχει ενέργεια και δεν είναι σε cooldown
            if (sender.store.getUsedCapacity(RESOURCE_ENERGY) < LINK_CONSTANTS.LIMIT_FOR_START_TRANSFER ||
                sender.cooldown > 0) {
                continue;
            }

            // ΠΡΟΤΕΡΑΙΟΤΗΤΑ 1: Controller (Upgrading)
            if (dataInfo.controllerLink &&
                dataInfo.controllerLink.store.getFreeCapacity(RESOURCE_ENERGY) >= LINK_CONSTANTS.LIMIT_FOR_START_TRANSFER) {
                sender.transferEnergy(dataInfo.controllerLink);
                continue;
            }

            // ΠΡΟΤΕΡΑΙΟΤΗΤΑ 2: Storage
            if (dataInfo.storageLink && dataInfo.storageLink.id !== sender.id &&
                dataInfo.storageLink.store.getFreeCapacity(RESOURCE_ENERGY) >= LINK_CONSTANTS.LIMIT_FOR_START_TRANSFER) {
                sender.transferEnergy(dataInfo.storageLink);
                continue;
            }
        }
    }

    /**
     * Κατηγοριοποιεί τα links βάσει θέσης και ενημερώνει τη μνήμη.
     */
    categorizeLinks(data: RoomLinkData): void {
        if (!data) {
            return;
        }
        const senders: StructureLink[] = [];
        const receivers: StructureLink[] = [];
        let storageLink: StructureLink = null;
        let controllerLink: StructureLink = null;
        const room = data.room;
        const controller: StructureController = room.controller;
        const storage: StructureStorage = room.storage;
        const links = roomCache.in(room.name).groupedStructures[STRUCTURE_LINK] as StructureLink[];
        data.receivers = [];
        data.senders = [];
        data.controllerLink = undefined;
        data.storageLink = undefined;
        for (const link of links) {
            let isSpecial = false;

            // Link κοντά στον Controller (Receiver)
            if (controller && link.pos.inRangeTo(controller, 4)) {
                controllerLink = link;
                receivers.push(link);
                isSpecial = true;
            }
            // Link κοντά στο Storage (Hub)
            else if (storage && link.pos.inRangeTo(storage, 2)) {
                storageLink = link;
                isSpecial = true;
            }

            // Αν δεν είναι ειδικό Link, θεωρείται Sender (από Sources)
            if (!isSpecial) {
                senders.push(link);
            }
        }
        data.controllerLink = controllerLink;
        data.receivers.push(controllerLink);
        data.senders.push(...senders);
        data.storageLink = storageLink;

    } // end of categorizeLinks
}
export default new LinkManager();