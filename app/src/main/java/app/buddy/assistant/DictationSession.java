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
        return quiet == 0 ? 100 : 250L << Math.min(2, Math.max(0, quiet - 2));
    }

    /**
     * Pure timing rule for recycling a stuck Android SpeechRecognizer run before words stop appearing:
     * 1) onEndOfSpeech fired and no final/error arrived within 2.5s;
     * 2) recognizer never became ready within 7s;
     * 3) active speech was detected within 3s, yet no partial text changed for 8.5s;
     * 4) approaching Android/Google's ~60s continuous stream cap (roll over cleanly at 52s, or 45s on a brief pause).
     */
    static boolean shouldRecycleStalled(
            long startedAt,
            long readyAt,
            long partialAt,
            long speechAt,
            long endOfSpeechAt,
            long now) {
        if (endOfSpeechAt > 0 && now - endOfSpeechAt >= 2_500) return true;
        if (readyAt == 0 && startedAt > 0 && now - startedAt >= 7_000) return true;
        if (readyAt > 0 && speechAt > 0 && now - speechAt <= 3_000) {
            long lastWordProgress = Math.max(readyAt, partialAt);
            if (now - lastWordProgress >= 8_500) return true;
        }
        if (startedAt > 0) {
            long elapsed = now - startedAt;
            if (elapsed >= 52_000) return true;
            if (elapsed >= 45_000 && partialAt > 0 && now - partialAt >= 650) return true;
        }
        return false;
    }

    /** About half a second of audio chunks (40 ms each). */
    private static final int LEAD = 12;

    /**
     * Which chunk the next recognizer run reads on from. sent: how far the last run got; partial: where it was when
     * the last new words came; end: where it heard the end of an utterance (-1: neither happened). Audio after the
     * last words was never written down, so it is heard again, except when the final result said more than they did.
     */
    static int resumeChunk(int sent, int partial, int end, boolean whole) {
        int reached = end >= 0 ? Math.min(end, sent) : sent;
        if (whole) return reached;
        // nothing heard at all: only the last moment again, or a noisy room would be read forever
        if (partial < 0) return Math.max(0, reached - LEAD);
        return Math.min(partial, reached);
    }
}
