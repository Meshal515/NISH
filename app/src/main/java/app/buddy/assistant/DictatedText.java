package app.buddy.assistant;

/**
 * One recording's words, as a recognizer reports them. After a pause many recognizers start their partial text again
 * from nothing, so "what they say now" is only the latest phrase: the phrases before it are kept here, in order.
 */
final class DictatedText {
    private static final long PAUSE_MS = 700;

    private final StringBuilder kept = new StringBuilder();
    private String lastKept = "", now = "";
    private long changedAt;

    void clear() {
        kept.setLength(0);
        lastKept = now = "";
        changedAt = 0;
    }

    boolean isEmpty() {
        return all().isEmpty();
    }

    /** The recognizer's current text. */
    void partial(String text, long at) {
        String said = clean(text);
        if (said.isEmpty()) return;
        if (startsOver(now, said, at - changedAt)) keep();
        // it went back to the whole sentence after all: the phrase kept a moment ago is part of it
        if (!lastKept.isEmpty() && said.length() > lastKept.length() && sameStart(lastKept, said, words(lastKept).length)) {
            kept.setLength(kept.length() - lastKept.length());
            trimEnd();
            lastKept = "";
        }
        if (!said.equals(now)) changedAt = at;
        now = said;
    }

    /** A run ended: its final text, or what it last showed when it ended without one. */
    void settle(String text, long at) {
        if (!clean(text).isEmpty()) partial(text, at);
        keep();
        lastKept = ""; // the next run never repeats this one
    }

    /** How much of {@link #all()} is settled: the phrases kept, which no later text changes. */
    int keptLength() {
        return kept.length();
    }

    String all() {
        if (kept.length() == 0) return now;
        return now.isEmpty() ? kept.toString() : kept + " " + now;
    }

    private void keep() {
        if (now.isEmpty()) return;
        if (kept.length() > 0) kept.append(' ');
        kept.append(now);
        lastKept = now;
        now = "";
    }

    private void trimEnd() {
        while (kept.length() > 0 && kept.charAt(kept.length() - 1) == ' ') kept.setLength(kept.length() - 1);
    }

    /** A new phrase, not a correction of the last one: it opens with other words, and is short or came after a pause. */
    static boolean startsOver(String before, String next, long gap) {
        if (before.isEmpty()) return false;
        int had = words(before).length, has = words(next).length;
        if (had < 2 && gap < PAUSE_MS) return false;
        if (sameStart(before, next, Math.min(2, Math.min(had, has)))) return false;
        return gap >= PAUSE_MS || has * 2 <= had;
    }

    private static boolean sameStart(String a, String b, int count) {
        String[] x = words(a), y = words(b);
        if (count > x.length || count > y.length) return false;
        for (int i = 0; i < count; i++) if (!plain(x[i]).equals(plain(y[i]))) return false;
        return true;
    }

    private static String[] words(String text) {
        return text.isEmpty() ? new String[0] : text.split("\\s+");
    }

    /** Punctuation, case and Arabic spelling variants don't make it another word. */
    private static String plain(String word) {
        return word.toLowerCase(java.util.Locale.ROOT).replaceAll("[\\p{Punct}،؛؟\u064B-\u0652\u0640]", "")
                .replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ى', 'ي').replace('ة', 'ه');
    }

    private static String clean(String text) {
        return text == null ? "" : text.trim();
    }
}
