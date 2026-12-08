/**
 * MODULE: Spawn Queue Manager
 * VERSION: 1.2.0
 * TYPE: Persistence Layer Class
 * * ΠΕΡΙΓΡΑΦΗ:
 * Διαχειρίζεται την ουρά παραγωγής των creeps στη Memory. 
 * Εξασφαλίζει ότι δεν υπάρχουν διπλότυπα αιτήματα και διατηρεί τη σειρά προτεραιότητας.
 * * CHANGE LOG:
 * 1.2.0: Προσθήκη flushOnRoom() για εκκαθάριση αιτημάτων που σχετίζονται με συγκεκριμένο δωμάτιο (home ή target).
 * 1.1.0: Προσθήκη μεθόδου flush() για εκκαθάριση της ουράς.
 * 1.0.2: Προσθήκη stale request handling (timeout για παλιά αιτήματα).
 * 1.0.1: Βελτίωση του ελέγχου διπλοτύπων με βάση το sourceId και targetRoom.
 * 1.0.0: Αρχική υλοποίηση βασισμένη σε Singleton Pattern.
 */

export class SpawnQueue {
    private data: SpawnRequest[] = [];
    private _needsSort: boolean = true;
    constructor() {
        // Καθαρισμός αν η ουρά μείνει "κολλημένη" για πάνω από 500 ticks
        this.cleanStaleRequests();
    }

    /**
     * Προσθέτει ένα νέο αίτημα παραγωγής στην ουρά.
     * @param {Object} request - Το αντικείμενο του αιτήματος.
     * @param {string} request.role - Ο ρόλος του creep (βλ. ROLES).
     * @param {number} request.priority - Προτεραιότητα (μικρότερο νούμερο = υψηλότερη προτεραιότητα).
     * @param {string} request.homeRoom - Το δωμάτιο που "ανήκει" το creep.
     * @param {string} [request.targetRoom] - Το δωμάτιο προορισμού (αν διαφέρει).
     * @param {Object} [request.memory] - Επιπλέον δεδομένα μνήμης (π.χ. sourceId).
     * @returns {boolean} True αν προστέθηκε επιτυχώς, False αν υπήρχε ήδη.
     */
    public add(request: SpawnRequest): boolean {
        // Έλεγχος για αποφυγή spamming ίδιων αιτημάτων
        const reqRoom = request.targetRoom ?? request.homeRoom;
        const reqSourceId = request.memory?.sourceId;
        const isAlreadyInQueue = this.data.some(r => {
            const queuedRoom = r.targetRoom ?? r.homeRoom;
            const queuedSourceId = r.memory?.sourceId;
            return (
                r.role === request.role &&
                reqRoom === queuedRoom &&
                reqSourceId === queuedSourceId
            );
        });

        if (!isAlreadyInQueue) {
            this.data.push(request);

            this._needsSort = true;
            return true;
        }
        return false;
    }
    /**
    * Αφαιρεί από το `this.data` όλες τις εγγραφές που σχετίζονται με το συγκεκριμένο δωμάτιο,
    * είτε ως δωμάτιο προέλευσης (`homeRoom`) είτε ως δωμάτιο προορισμού (`targetRoom`).
    *
    * @param roomName - Το όνομα του δωματίου προς εκκαθάριση (π.χ. `'W1N1'`).
    *
    * @example
    * ```ts
    * this.flushOnRoom('W1N1');
    * ```
    */
    private flushOnRoom(roomName: string): void {
        // Κρατάμε μόνο τις εγγραφές που ΔΕΝ ανήκουν στο συγκεκριμένο δωμάτιο
        this.data = this.data
            .filter(
                r => r.homeRoom !== roomName && r.targetRoom !== roomName
            );
    }

    /**
     * Ταξινομεί την ουρά βάσει προτεραιότητας.
     * Χρησιμοποιεί το flag _needsSort για αποφυγή περιττών calculations στο ίδιο tick.
     */
    public sort(): void {
        if (this._needsSort) {
            // Priority first, then Age (τα παλαιότερα αιτήματα προηγούνται σε ίδια προτεραιότητα)
            this.data.sort((a, b) => {
                if (a.priority !== b.priority) {
                    return a.priority - b.priority;
                }
                return a.addedAt - b.addedAt;
            });
            this._needsSort = false;
        }

    }

    /**
     * Αφαιρεί ένα αίτημα από την ουρά (συνήθως μετά από επιτυχημένο spawn).
     * @param {number} index 
     */
    public removeAt(index: number): void {
        this.data.splice(index, 1);
    }

    /**
     * Επιστρέφει το τρέχον μέγεθος της ουράς.
     * @returns {number}
     */
    public get length(): number {
        if (this.data) {
            return this.data.length;
        } return 0;
    }

    /**
     * Λήψη αιτήματος βάσει θέσης.
     * @param {number} index 
     * @returns {Object}
     */
    public getAt(index: number): SpawnRequest {
        return this.data[index];
    }

    /**
     * Καθαρίζει ολόκληρη την ουρά (χρήσιμο σε καταστάσεις Recovery).
     */
    private flush(): void {

        this.data = [];
    }

    /**
     * Εσωτερική μέθοδος για την αφαίρεση αιτημάτων που έχουν μείνει στην ουρά πάνω από 500 ticks.
     * Προλαμβάνει το "μπούκωμα" της παραγωγής από αιτήματα που δεν μπορούν να ικανοποιηθούν.
     * 
     */
    public cleanStaleRequests(): void {

        const TIMEOUT = 500;
        if (!this.data) {
            return;
        }
        const initialLength = this.data.length;
        this.data = this.data.filter(r => ((Game.time - r.addedAt) > TIMEOUT));


        if (this.data.length < initialLength) {
            console.log(`[SpawnQueue] Cleaned ${initialLength - this.data.length} stale requests.`);
        }

    }
} // end of class
export default new SpawnQueue;