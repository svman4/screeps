// Ορισμός τύπου για τις συναρτήσεις καταστάσεων.

import debugConsole from "./utils.debugConsole";

// Δέχεται αυθαίρετα ορίσματα (...args) και επιστρέφει οποιοδήποτε αποτέλεσμα (π.χ. OK, ERR_NOT_IN_RANGE, ή array ενεργειών).
export type StateFunction = (...args: any[]) => any;

// Dictionary καταστάσεων: αντιστοιχίζει όνομα κατάστασης (π.χ. 'IDLE', 'HARVEST') στη συνάρτηση εκτέλεσής της.
export type StatesMap = Record<string, StateFunction>;
// Callback lifecycle hooks για είσοδο/έξοδο από κατάσταση.
export type StateHook = (context: FSMContext, state: string, memory: FSMMemory, stateKey: string) => void;

// Προαιρετικός ορισμός hooks ανά κατάσταση.
export type StateHooksMap = Record<string, StateHook>;
// Ελάχιστο συμβόλαιο μνήμης (π.χ. Creep.memory, Room.memory ή custom object).
// Το fsmState είναι προαιρετικό γιατί πολλαπλές FSM μπορούν να χρησιμοποιούν δικά τους κλειδιά (stateKey).
export interface FSMMemory {
    fsmState?: string;
    [key: string]: any;
}
export interface FSMOptions {
    onEnter?: StateHooksMap;
    onExit?: StateHooksMap;
}

// Ευέλικτο execution context που δέχεται η stateFunction.call(context).
// Υποστηρίζει δομές Screeps ή απλά objects χωρίς να δεσμεύει την κλάση σε συγκεκριμένο τύπο.
export interface FSMContext {
    creep?: { name: string };
    room?: { name: string };
    name?: string;
    [key: string]: any;
}

export class FSM {
    public states: StatesMap;
    private onEnterHooks: StateHooksMap;
    private onExitHooks: StateHooksMap;

    constructor(states: StatesMap, options: FSMOptions = {}) {
        this.states = states;
        this.onEnterHooks = options.onEnter ?? {};
        this.onExitHooks = options.onExit ?? {};
    }

    /**
     * Εκτελεί την τρέχουσα κατάσταση για το δοσμένο context και memory.
     *
     * Πολυ-FSM στο ίδιο memory:
     * Αντί για σταθερό `memory.fsmState`, η ανάγνωση γίνεται δυναμικά μέσω `memory[stateKey]`.
     * Έτσι στο ίδιο `memory` object μπορούν να συνυπάρχουν ανεξάρτητες μηχανές καταστάσεων
     * (π.χ. `stateKey = 'logisticsFsm'` και `stateKey = 'combatFsm'`) χωρίς σύγκρουση κλειδιών.
     *
     * Trade-off / Edge cases:
     * - Αν `memory[stateKey]` είναι `""` (κενό string), ο τελεστής `||` πέφτει στο `defaultState` (όπως και το `undefined`).
     * - Η `stateFunction` καλείται χωρίς `args` (`call(context)`), άρα τυχόν παράμετροι πρέπει να περνιούνται μέσω `context` ή closure.
     * - Σε άγνωστη κατάσταση επιστρέφει `[]` (συμβατότητα με λίστες tasks/εντολών), όχι `undefined` ή exception.
     */
    run(context: FSMContext, defaultState: string = 'IDLE', memory: FSMMemory, stateKey = 'fsmState'): any {
        const currentState = memory[stateKey] || defaultState;
        const stateFunction = this.states[currentState];

        if (stateFunction) {
            return stateFunction.call(context);
        }

        // Fallback αναγνωριστικού για logging χωρίς να σκάει αν λείπει πεδίο.
        const identifier = context.creep?.name || context.room?.name || context.name || 'Unknown';
        console.log(`[FSM Error] Unknown state "${currentState}" for entity ${identifier}`);
        return [];
    }

    /**
      * Μεταβαίνει από την τρέχουσα κατάσταση στο `memory[stateKey]` στη `newState`.
      * Εκτελεί `onExit` για την προηγούμενη κατάσταση, ενημερώνει τη μνήμη και καλεί `onEnter` για τη νέα.
      *
      * Edge cases / Trade-offs:
      * - Αν `prevState === newState`, δεν τρέχουν hooks ούτε γίνεται εγγραφή στη μνήμη.
      * - Αν το `memory[stateKey]` δεν είχε αρχικοποιηθεί ακόμα, το `prevState` είναι `undefined` (δεν καλείται `onExit`).
      * - Τα hooks εκτελούνται συγχρονικά μέσα στο `transition()`, άρα δεν πρέπει να κάνουν βαριά pathfinding/serialization.
      */
    transition(context: FSMContext, newState: string, memory: FSMMemory, stateKey = 'fsmState', printToConsole = false) {
        const prevState = memory[stateKey];
        if (prevState === newState) {
            return;
        }

        if (prevState) {
            this.onExitHooks[prevState]?.(context, prevState, memory, stateKey);
            if (printToConsole) {
                debugConsole.debugText(stateKey, "Goes from " + prevState + " --> " + newState);
            }
        }


        memory[stateKey] = newState;

        this.onEnterHooks[newState]?.(context, newState, memory, stateKey);
    }
}

export default FSM;