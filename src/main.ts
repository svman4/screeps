/*
main.js
 Version 1.3.1 
    έγινε σχόλιο η expansion.run()
 Version 1.3.0

 TODO Στο rcl=3 να φτιάχνεται το πρώτο remote room. Static harverster και remoteHauler χωρίς preserve. Στο 4 μετά τη δημιουργία του storage το δεύτερο
 ΘΑ πρέπει να φτιάχνονται δρόμοι άμεσα ή σε επόμενα rcl?
 TODO αλλαγή από builder/upgrader σε taskManager.
 -Δημιουργία role worker
 

TODO όταν ο hauler δεν έχει δουλειά να πηγαίνει κάπου εκτός δρόμου. Ειδικά σε μεγάλα επίπεδα

//TODO ο scorer του consturction να χτίζει πρώτα το controller container και μετά αυτά των πηγών.
// Sto ρψλ=3 να χτίζνται οι δρόμοι center-->sources και center-->controller
 */
import spawnManager from './spawn/manager.spawn';
import defenceManager from '@/military/defence/manager.defense';
import constructionManager from '@/construction/manager.construction';
import expansionManager from '@/manager.expansion';

import logisticsManager from '@/logistic/manager.logistics';
import militaryController from '@/military/manager.military';
import roleManager from './role/manager.role';
import market from './manager.market';
import pixels from './manager.pixels';
import linkManager from './manager.link';
import roomCache from './utils/utils.RoomCache';
import RollingAverage from './utils/utils.RollingAverage';
import DynamicEnergyFlow from './dynamicEnergyFlow';
const cpuRollingAverage = new RollingAverage(20);
module.exports.loop = function () {
    var startCpu = Game.cpu.getUsed();
    // Αρχικοποίηση Memory
    respawnDetection();
    if (!Memory.rooms) {
        Memory.rooms = {};
    }
    const citiesNames = roomCache.World().cities;
    // debugConsole.debugObject("Main", "Metropolis is", citiesNames);

    //debugConsole.debugObject("Main", "Remote mining rooms is", remoteMiningNames);


    roomCache.run();  // Καθαρισμός cache ανά tick για όλα τα δωμάτια
    // Εκτέλεση ανά δωμάτιο
    for (const roomName of citiesNames) {

        // const shiresOfCity=roomCache.World().getShiresOfCity(roomName);
        // debugConsole.debugObject("Main", "Shire of city of "+roomName, shiresOfCity);


        const room = roomCache.in(roomName).room; // Εξασφαλίζουμε ότι το RoomCache είναι έτοιμο για το δωμάτιο


        // if (room.controller && room.controller.my) {
        if (room && room.controller.my) {
        } else {
            //console.log(room.name);
            //	delete room.memory.type;
            continue;
        }
        //console.log(`🏠 Επεξεργασία δωματίου: ${roomName} (RCL: ${room.controller.level})`);
        runAndCatch((name: string) => DynamicEnergyFlow.refresh(room), "Error on DynamicEnergyFlow (" + roomName + ")", roomName);
        // HIGH PRIORITY - Πάντα τρέχουν
        runAndCatch((name: string) => defenceManager.run(name), "Error on defenceManager (" + roomName + ")", roomName);

        runAndCatch((name) => militaryController.run(name), "Error on militaryController (" + roomName + ")", roomName);

        runAndCatch((name: string) => logisticsManager.run(name), "Error on logisticsManager (" + roomName + ")", roomName);

        runAndCatch((name: string) => linkManager.run(name), "error on linkmanager (" + roomName + ")", roomName);

        runAndCatch((name: string) => constructionManager.run(name), "error on constructionManager (" + roomName + ")", roomName);
        runAndCatch((name: string) => market.run(name), "error on market (" + roomName + ")", roomName);

        //Οπτική πληροφόρηση
        if (!Memory.debug) {
            Memory.debug = {};
        }
        if (!Memory.debug.status) {
            Memory.debug.status = false;

        }
        if (Memory.debug.status) {
            showRoomInfo(room);
        }

    }
    runAndCatch(() => roleManager.run(), "Error on roleManager");

    runAndCatch(() => spawnManager.run(), "error on spawnManager");
    runAndCatch(() => expansionManager.run(), "error on expansionManager");

    runAndCatch(pixels.run, "Error on pixels");
    var endCpu = Game.cpu.getUsed();
    var cpuUsed: number = (endCpu - startCpu);
    cpuRollingAverage.add(cpuUsed);
    if (Game.time % 10 === 0) {
        if (cpuUsed > 16) {
            console.log(`CPU Bucket: ${Game.cpu.bucket} | Creeps: ${Object.keys(Game.creeps).length} | cpusUser: ${cpuRollingAverage.get().toFixed(3)} | ${Game.time}`);
        }
    }
};
/**
 * Εκτελεί με ασφάλεια μια συνάρτηση μέσα σε `try / catch` μπλοκ, ώστε ένα σφάλμα
 * σε μεμονωμένο manager ή module να μην ρίξει ολόκληρο το tick loop.
 *
 * @template TArgs - Τύποι των ορισμάτων που δέχεται η συνάρτηση `action`.
 * @template TResult - Τύπος της τιμής επιστροφής της συνάρτησης `action`.
 * @param action - Η συνάρτηση ή callback που πρόκειται να εκτελεστεί.
 * @param message - Περιγραφικό μήνυμα σφάλματος που θα εκτυπωθεί σε περίπτωση exception.
 * @param args - Προαιρετικά ορίσματα που θα περαστούν στην `action`.
 * @returns Την τιμή επιστροφής της `action` αν εκτελεστεί επιτυχώς, αλλιώς `undefined`.
 */
function runAndCatch<TArgs extends unknown[], TResult = void>(
    action: (...args: TArgs) => TResult,
    message: string,
    ...args: TArgs
): TResult | undefined {
    try {
        return action(...args);
    } catch (error: unknown) {
        // Ασφαλής εξαγωγή μηνύματος και stack trace ανεξάρτητα από το τι πετάχτηκε
        const errorMessage: string = error instanceof Error ? error.message : String(error);
        const errorStack: string | undefined = error instanceof Error ? error.stack : undefined;

        console.log(`${message}: ${errorMessage}</span>`);

        // Προαιρετικά: εκτύπωσε και το stack trace αν είσαι σε debug mode
        if (errorStack) {
            console.log(errorStack);
        }

        return undefined;
    }
} // end of runAndCatch
function respawnDetection() {
    // 1. Πραγματική ένδειξη respawn / νέας μνήμης:
    // Δεν υπάρχουν spawns και σχεδόν κανένα creep, ή δεν έχει αρχικοποιηθεί η μνήμη.
    const noSpawns = Object.keys(Game.spawns).length === 0;
    const noCreeps = Object.keys(Game.creeps).length === 0;

    if (!Memory.bootstrapped || (noSpawns && noCreeps && Game.time > 50)) {
        console.log("[Respawn/Reset] Resetting stale memory and room cache...");
        roomCache.forceRefreshAll();

        // Κρατήστε ή ξαναχτίστε κρίσιμες ρυθμίσεις αντί να τις χάνετε σιωπηλά
        Memory.rooms = {};
        Memory.lastRoomReset = Game.time;
        Memory.bootstrapped = true;
        return;
    }

} // end of respawnDetection
function showRoomInfo(room: Room) {
    const visual = new RoomVisual(room.name);
    const creeps = room.find(FIND_MY_CREEPS);

    // Πληροφορίες πληθυσμού
    const roles = {};
    creeps.forEach(creep => {
        const role = creep.memory.role || 'unknown';
        roles[role] = (roles[role] || 0) + 1;
    });

    let infoText = `Pop: ${creeps.length}`;
    for (const role in roles) {
        infoText += ` ${role}:${roles[role]}`;
    }

    // Πληροφορίες ενέργειας
    const energyInfo = `Energy: ${room.energyAvailable}/${room.energyCapacityAvailable}`;

    visual.text(infoText, 1, 1, { align: 'left', color: '#ffffff' });
    visual.text(energyInfo, 1, 2, { align: 'left', color: '#ffff00' });

    // Πληροφορίες controller
    if (room.controller) {
        const controllerInfo = `RCL: ${room.controller.level} Progress: ${room.controller.progress}/${room.controller.progressTotal}`;
        visual.text(controllerInfo, 1, 3, { align: 'left', color: '#00ff00' });
    }
    const constructionText = `construction sites :${room.find(FIND_CONSTRUCTION_SITES).length}`;
    visual.text(constructionText, 1, 4, { align: 'left', color: '#ffffff' });
    // Πληροφορίες ουράς logistics (αν υπάρχουν)
    logisticsManager.showRoomInfo(room.name);

}; // end of showRoomInfo(room)
