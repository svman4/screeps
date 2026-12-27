/*
    CHANGELOG:
    version 1.5.2
    - [FEATURE] Ολοκλήρωση της processRoads:
        - Σύνδεση με RoadPlanner για την κατηγοριοποίηση των δρόμων (critical, logistics, infrastructure).
        - Ανίχνευση terrain (swamp) για τους critical/logistics δρόμους (χτίσιμο σε RCL 2 αν είναι swamp, αλλιώς RCL 3).
        - Υπολογισμός των υπολοίπων δρόμων (Infrastructure) με βάση την εγγύτητα σε άλλα κτίρια (RCL >= 4).
    version 1.5.1
    - [BUGFIX] Διόρθωση της calculateRCL. Πλέον διαβάζει σωστά τα arrays (RCL unlock levels) και όχι ως μέγιστα όρια.
    - [BUGFIX] Ενσωμάτωση του DEFAULTS_RCL για κτίρια που δεν είναι σε steps (π.χ. Storage, Terminal).
    - [REFACTOR] Προσθήκη ταξινόμησης στα object keys (π.χ. extensions) για εγγυημένη σειρά ελέγχου.
    
    version 1.5.0
    - Refactored processRoads to strictly follow the requested hierarchy:
        1. Source to Center paths (RCL 2, High Bonus).
        2. Center to Controller paths (RCL 2/3, Medium Bonus).
        3. Remaining roads (Infrastructure) based on surrounding structures.
*/


import { CONSTRUCTION_CONSTANT } from '@/constants';
import { BlueprintStructure } from '@/construction/manager.construction';

import { RawBlueprintData } from '@/construction/construction.layout.BaseLayout';
interface IScorerContext {
    center: Coordination,
    sources: Coordination[],
    controller: Coordination,
    roomName: string
}
class Scorer {
    /**
     * Κεντρική μέθοδος επεξεργασίας του blueprint.
     */
    public process(rawData: RawBlueprintData, roomName: string) {

        const buildingEntries = [];
        const context = this.getContext(roomName, rawData);

        // Σειρά επεξεργασίας: Από το πιο ειδικό στο πιο γενικό
        this.processContainers(rawData, buildingEntries, context);
        this.processExtensions(rawData, buildingEntries, context);
        this.processLinks(rawData, buildingEntries, context);
        this.processRoads(rawData, buildingEntries, roomName, context);

        // Τελευταίο βήμα: Όλα τα υπόλοιπα structures (Spawns, Towers, Storage κλπ)
        this.processStructures(rawData, buildingEntries, context);

        return buildingEntries;
    } // end of process

    /**
     * Επεξεργασία Links: Controller > Storage > Remote Sources
     */
    private processLinks(rawData: RawBlueprintData, buildingEntries, context) {
        if (!rawData.buildings || !rawData.buildings.link) return;

        const links = rawData.buildings.link;
        const storagePos = rawData.buildings.storage ? rawData.buildings.storage[0] : null;
        const { sources, controller, center } = context;

        const tempLinks = [];
        // Αν υπάρχει πηγή σε απόσταση μικρότερη των 6 tiles τότε το link να φτιαχτεί τελευταίο.
        for (const pos of links) {
            let bonus = 0;
            let distToCenter = Math.abs(pos.x - center.x) + Math.abs(pos.y - center.y);

            const isControllerLink = controller && Math.max(Math.abs(controller.x - pos.x), Math.abs(controller.y - pos.y)) <= 4;
            const isStorageLink = storagePos && Math.max(Math.abs(storagePos.x - pos.x), Math.abs(storagePos.y - pos.y)) <= 2;
            const isSourceLink = sources && sources.some(s => Math.max(Math.abs(s.x - pos.x), Math.abs(s.y - pos.y)) <= 2);

            if (isControllerLink) {
                bonus = 78 + (distToCenter * 0.5);
            } else if (isStorageLink) {
                bonus = 500;
            } else if (isSourceLink) {
                // Προτεραιότητα στις απομακρυσμένες πηγές
                bonus = 80 + (distToCenter * 0.5);
            }

            tempLinks.push({ x: pos.x, y: pos.y, dist: distToCenter, bonus: bonus });
        }

        tempLinks.sort((a, b) => b.bonus - a.bonus);

        tempLinks.forEach((link, index) => {
            const count = index + 1;
            const rcl = this.calculateRCL('link', count);
            buildingEntries.push({
                x: link.x,
                y: link.y,
                type: 'link',
                rcl: rcl,
                score: CONSTRUCTION_CONSTANT.PRIORITIES.LINK + link.bonus
            });
        });
    } // end of processLinks

    /**
     * Επεξεργασία Containers: Controller(R2) > Sources(R2) > Recovery(R6)
     */
    private processContainers(rawData: RawBlueprintData, buildingEntries: BlueprintStructure[], context: IScorerContext) {
        if (!rawData.buildings || !rawData.buildings.container) return;

        const containers = rawData.buildings.container;
        const { sources, controller, center } = context;
        const tempContainers = [];

        for (const pos of containers) {
            let rcl = 3;
            let bonus = 0;
            let distToCenter = Math.abs(pos.x - center.x) + Math.abs(pos.y - center.y);

            const isController = controller && Math.max(Math.abs(controller.x - pos.x), Math.abs(controller.y - pos.y)) <= 4;
            const isSource = sources && sources.some(s => Math.max(Math.abs(s.x - pos.x), Math.abs(s.y - pos.y)) <= 2);
            const isRecovery = distToCenter <= 3;

            if (isController) {
                rcl = 2; bonus = 100;
            } else if (isSource) {
                rcl = 2; bonus = 80;
            } else if (isRecovery) {
                rcl = 4; bonus = -50;
            }

            tempContainers.push({ x: pos.x, y: pos.y, rcl: rcl, dist: distToCenter, bonus: bonus });
        }

        tempContainers.sort((a, b) => {
            if (a.rcl !== b.rcl) return a.rcl - b.rcl;
            if (b.bonus !== a.bonus) return b.bonus - a.bonus;
            return a.dist - b.dist;
        });

        for (const c of tempContainers) {
            buildingEntries.push({
                x: c.x,
                y: c.y,
                type: 'container',
                rcl: c.rcl,
                score: CONSTRUCTION_CONSTANT.PRIORITIES.CONTAINER + c.bonus - (c.dist * 0.1),
                isConstructed: false
            });
        }
    } // end of processContainers

    /**
     * Επεξεργασία Roads: Source Paths > Controller Paths > Infrastructure
     */
    private processRoads(rawData: RawBlueprintData, buildingEntries: BlueprintStructure[], roomName: string, context: IScorerContext) {
        if (!rawData.buildings || !rawData.buildings.road) return;

        const roads = rawData.buildings.road;
        const tempRoads = [];

        // Ανάκτηση του terrain του δωματίου (αν υπάρχει visibility) για έλεγχο swamp
        let terrain = null;
        if (Game.rooms[roomName]) {
            terrain = Game.rooms[roomName].getTerrain();
        }

        //const criticalRoads = this.findCriticalRoads(roomName, context, roads);
        //const infrastructureRoad = roads.filter(road => !criticalRoads.includes(road));
        // for (const road of criticalRoads) {
        //     //TODO αν είναι σε swamp χτίσιμο σε rcl=3, αλλιώς RCL=4.
        //     // Έλεγχος αν η συγκεκριμένη συντεταγμένη είναι Swamp
        //     const isSwamp = terrain && (terrain.get(road.x, road.y) === TERRAIN_MASK_SWAMP);

        //     if (isSwamp) {
        //         finalRcl = 2; // Χτίσιμο άμεσα στο RCL 2 αν είναι swamp
        //         finalBonus += 10; // Επιπλέον bonus προτεραιότητας
        //     } else {
        //         finalRcl = 3; // Αλλιώς χτίσιμο στο RCL 3
        //     }
        //     tempRoads.push({
        //         x: road.x,
        //         y: road.y,
        //         rcl: finalRcl,
        //         bonus: finalBonus,
        //         category: "critical"
        //     });
        // }
        // infrastructureRoad.forEach(road => {
        //     const meta = RoadPlanner.getRoadMetadata(pos.x, pos.y, rawData, buildingEntries, roomName);
        //     let finalRcl = meta.rcl;
        //     let finalBonus = meta.bonus;
        // });

        const RoadPlanner = require('@/construction/construction.roadPlanner');
        for (const pos of roads) {

            // Λήψη metadata από τον RoadPlanner
            const meta = RoadPlanner.getRoadMetadata(pos.x, pos.y, rawData, buildingEntries, roomName);
            let finalRcl = meta.rcl;
            let finalBonus = meta.bonus;

            // Έλεγχος αν ο δρόμος είναι σε Critical ή Logistics μονοπάτι
            const isCriticalOrLogistics = meta.category === 'critical' || meta.category === 'logistics';

            if (isCriticalOrLogistics) {
                // Έλεγχος αν η συγκεκριμένη συντεταγμένη είναι Swamp
                const isSwamp = terrain && (terrain.get(pos.x, pos.y) === TERRAIN_MASK_SWAMP);

                if (isSwamp) {
                    finalRcl = 2; // Χτίσιμο άμεσα στο RCL 2 αν είναι swamp
                    finalBonus += 10; // Επιπλέον bonus προτεραιότητας
                } else {
                    finalRcl = 3; // Αλλιώς χτίσιμο στο RCL 3
                }
            } else if (meta.category === 'infrastructure') {
                // Οι υπόλοιποι δρόμοι χτίζονται από RCL 4 και μετά
                finalRcl = Math.max(4, meta.rcl);
            }

            tempRoads.push({
                x: pos.x,
                y: pos.y,
                rcl: finalRcl,
                bonus: finalBonus,
                category: meta.category,

            });
        }

        // Ταξινόμηση: Πρώτα το RCL (μικρότερο προς μεγαλύτερο) και μετά το Bonus (μεγαλύτερο προς μικρότερο)
        tempRoads.sort((a, b) => {
            if (a.rcl !== b.rcl) return a.rcl - b.rcl;
            return b.bonus - a.bonus;
        });

        for (const r of tempRoads) {
            buildingEntries.push({
                x: r.x,
                y: r.y,
                type: 'road',
                rcl: r.rcl,
                score: CONSTRUCTION_CONSTANT.PRIORITIES.ROAD + r.bonus,
                category: r.category,
                isConstructed: false,
            });
        }
    } // end of processRoads

    private findCriticalRoads(blueprint: RawBlueprintData, context: IScorerContext) {
        const buildings = blueprint.buildings;
        const center = new RoomPosition(context.center.x, context.center.y, blueprint.name);

        // 1. Βρες τους εξωτερικούς σταθμούς (Sources / Controller)
        // Κοιτάμε τα containers που απέχουν πολύ από το κέντρο
        const criticalTargets = [];
        for (let container of buildings.container) {
            // Αν απέχει πάνω από 5-10 tiles από το κέντρο, είναι mining ή controller container
            let distance = Math.max(Math.abs(container.x - center.x), Math.abs(container.y - center.y));
            if (distance > 10) {
                criticalTargets.push(new RoomPosition(container.x, container.y, blueprint.name));
            }
        }

        // 2. Δημιουργία του custom CostMatrix
        let matrix = new PathFinder.CostMatrix();

        // Γεμίζουμε όλο το δωμάτιο με 255 (αδιάβατο)
        for (let x = 0; x < 50; x++) {
            for (let y = 0; y < 50; y++) {
                matrix.set(x, y, 255);
            }
        }

        // Ανοίγουμε ΜΟΝΟ τα tiles που το blueprint έχει ως roads (κόστος 1)
        for (let road of buildings.road) {
            matrix.set(road.x, road.y, 1);
        }
        // Ανοίγουμε και το κέντρο/targets για να μπορούν να φτάσουν
        matrix.set(center.x, center.y, 1);
        for (let target of criticalTargets) {
            matrix.set(target.x, target.y, 1);
        }

        // 3. Εντοπισμός των κρίσιμων δρόμων
        let criticalRoadsSet = new Set();

        for (let target of criticalTargets) {
            let search = PathFinder.search(center, { pos: target, range: 1 }, {
                roomCallback: (roomName) => {
                    if (roomName === blueprint.name) return matrix;
                    return new PathFinder.CostMatrix();
                },
                plainCost: 255, // Απαγορεύουμε την κίνηση εκτός matrix
                swampCost: 255,
                maxRooms: 1
            });

            if (!search.incomplete) {
                // Πρόσθεσε τα coordinates στο set των κρίσιμων δρόμων
                for (let pos of search.path) {
                    criticalRoadsSet.add(`${pos.x},${pos.y}`);
                }
            }
        }

        // 4. Φιλτράρισμα του αρχικού blueprint
        const criticalRoadsArray = buildings.road.filter(road =>
            criticalRoadsSet.has(`${road.x},${road.y}`)
        );

        return criticalRoadsArray;
    }



    /**
     * Επεξεργασία Structures: Catch-all για όσα κτίρια δεν έχουν score.
     */
    private processStructures(rawData: RawBlueprintData, buildingEntries: BlueprintStructure[], context: IScorerContext) {
        if (!rawData.buildings) return;
        const { center } = context;

        const ignoredStructures = ['center', 'road', 'extension', 'container', 'link'];

        for (const [type, positions] of Object.entries(rawData.buildings)) {
            const structureType = type as StructureConstant;
            // Παράκαμψη metadata και δρόμων (έχουν δικό τους process)
            if (ignoredStructures.includes(structureType)) {
                continue;
            }

            positions.forEach((pos, index) => {
                const rcl = this.calculateRCL(structureType, index + 1);
                const distToCenter = Math.abs(pos.x - center.x) + Math.abs(pos.y - center.y);

                buildingEntries.push({
                    x: pos.x,
                    y: pos.y,
                    type: structureType,
                    rcl: rcl,
                    score: (CONSTRUCTION_CONSTANT.PRIORITIES[type.toUpperCase()] || 50) - (distToCenter * 0.1)
                });
            });
        }
    } // end of processStructures

    /**
     * Επεξεργασία Extensions
     */
    private processExtensions(rawData: RawBlueprintData, buildingEntries: BlueprintStructure[], context: IScorerContext): void {
        if (!rawData.buildings || !rawData.buildings.extension) return;
        const { center } = context;
        const extensions = [...rawData.buildings.extension].sort((a, b) => {
            return (Math.abs(a.x - center.x) + Math.abs(a.y - center.y)) -
                (Math.abs(b.x - center.x) + Math.abs(b.y - center.y));
        });

        extensions.forEach((pos, index) => {
            buildingEntries.push({
                x: pos.x, y: pos.y, type: 'extension',
                rcl: this.calculateRCL('extension', index + 1),
                score: CONSTRUCTION_CONSTANT.PRIORITIES.EXTENSION - (index * 0.5)
            });
        });
    }
    private findCenter(rawData: RawBlueprintData): Coordination {
        let center: Coordination;

        return center;
    }

    /**
     * Συλλέγει δεδομένα δωματίου (Center, Sources, Controller)
     */
    private getContext(roomName: string, rawData: RawBlueprintData): IScorerContext {
        const room = Game.rooms[roomName];
        let center = this.findCenter(rawData) || { x: 25, y: 25 } as Coordination;

        let sources: Coordination[] = [];
        let controller: Coordination = null;

        if (room) {
            sources = room.find(FIND_SOURCES).map(s => ({ x: s.pos.x, y: s.pos.y })) as Coordination[];
            if (room.controller) {
                controller = { x: room.controller.pos.x, y: room.controller.pos.y } as Coordination;
            }
        }
        return { center, sources, controller, roomName };
    }

    /**
     * Υπολογίζει το απαιτούμενο RCL για το N-οστό κτίριο ενός συγκεκριμένου τύπου.
     */
    private calculateRCL(type: StructureConstant, count: number): number {

        const steps = CONSTRUCTION_CONSTANT.STRUCTURE_RCL_STEPS[type];

        // 1. Έλεγχος αν ο τύπος δεν υπάρχει στα steps (π.χ. storage, terminal, factory).
        // Σε αυτή την περίπτωση τραβάμε από τα DEFAULTS_RCL. Αν ούτε εκεί υπάρχει, βάζουμε 8.
        if (!steps) {
            return CONSTRUCTION_CONSTANT.DEFAULTS_RCL[type] || 8;
        }

        // 2. Αν είναι Array (π.χ. 'spawn': [1, 7, 8])
        // Το index του array αντιστοιχεί στο count-1 (το 1ο spawn είναι στο index 0).
        // Η τιμή μέσα στο array είναι το RCL που ξεκλειδώνει.
        if (Array.isArray(steps)) {
            if (count > steps.length) return 8; // Ασφάλεια αν ζητηθούν παραπάνω κτίρια
            return steps[count - 1];
        }

        // 3. Αν είναι Object (π.χ. 'extension': { 1: 0, 2: 5, 3: 10... })
        // Ταξινομούμε τα RCL keys (1, 2, 3...) για να ελέγχουμε από το μικρότερο στο μεγαλύτερο.
        const rclKeys = Object.keys(steps).map(Number).sort((a, b) => a - b);

        for (const rcl of rclKeys) {
            if (count <= steps[rcl]) return rcl;
        }

        // Αν φτάσαμε εδώ, ο αριθμός ξεπερνά τα όρια, επιστρέφουμε 8
        return 8;
    }
} // end of Scorer

export default new Scorer;