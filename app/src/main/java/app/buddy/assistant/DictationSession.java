package app.buddy.assistant;

/** Main-thread ownership of a single tap, including the gaps between recognizer runs. */
final class DictationSession {
    private static final long SILENCE_MS = 5 * 60_000;
    private enum Phase { IDLE, WAITING, LISTENING, FINISHING }

    final DictatedText words = new DictatedText();
    private Phase phase = Phase.IDLE;
    private int generation, quiet;
    private long heardAt;

    void start(long now) {
        clear();
        heardAt = now;
        phase = Phase.WAITING;
    }

    void clear() {
        generation++;
        phase = Phase.IDLE;
        words.clear();
        quiet = 0;
    }

    boolean active() { return phase != Phase.IDLE; }
    boolean waiting() { return phase == Phase.WAITING; }
    boolean finishing() { return phase == Phase.FINISHING; }
    int token() { return generation; }
    boolean owns(int token) { return active() && token == generation; }

    int listen() {
        if (!waiting()) throw new IllegalStateException("Unexpected recognizer start");
        phase = Phase.LISTENING;
        return ++generation;
    }

    void partial(String text, long now) {
        if (text == null || text.trim().isEmpty()) return;
        words.partial(text, now);
        heardAt = now;
        quiet = 0;
    }

    /** False means the user finished during a gap or permission prompt. */
    boolean finish() {
        boolean listening = phase == Phase.LISTENING;
        phase = Phase.FINISHING;
        return listening;
    }

    /** Invalidate this listener immediately, even before a delayed restart. */
    boolean settle(String text, long now) {
        generation++;
        words.settle(text, now);
        if (text == null || text.trim().isEmpty()) quiet++;
        else {
            quiet = 0;
            heardAt = now;
        }
        if (finishing() || now - heardAt >= SILENCE_MS) return false;
        phase = Phase.WAITING;
        return true;
    }

    long delayMs() {
        return quiet == 0 ? 100 : 250L << Math.min(3, Math.max(0, quiet - 2));
    }
}
