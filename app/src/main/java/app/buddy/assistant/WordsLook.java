package app.buddy.assistant;

import java.util.regex.Pattern;

/** "كبّر الخط", "make the text red": what a short sentence about the look of the agent's words asks for, and an answer cut for over another app. Pure. */
final class WordsLook {
    private static final Pattern ABOUT = Pattern.compile("خط|كتاب|كلام|نص|\\b(text|font|words|writing)\\b", Pattern.CASE_INSENSITIVE);
    /** Its own words, by name: a longer sentence without this is about the person's work. */
    private static final Pattern YOURS = Pattern.compile("خطك|كتابتك|كلامك|كلماتك|ردك|نصك|\\byour (text|font|words|writing)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern BIGGER = Pattern.compile("(^|\\s)[تي]?(كب[ّ]?ر|أكبر|اكبر)|\\b(bigger|larger)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern SMALLER = Pattern.compile("(^|\\s)[تي]?(صغ[ّ]?ر|أصغر|اصغر)|\\bsmaller\\b", Pattern.CASE_INSENSITIVE);
    private static final Object[][] COLORS = {
            {"أحمر|احمر|\\bred\\b", 0xFFFF6A5C}, {"أزرق|ازرق|\\bblue\\b", 0xFF7DB4FF}, {"أخضر|اخضر|\\bgreen\\b", 0xFF6FDC9A},
            {"أصفر|اصفر|\\byellow\\b", 0xFFFFD866}, {"بنفسجي|\\bpurple\\b", 0xFFC4A0FF}, {"أبيض|ابيض|\\bwhite\\b", 0xFFFFFFFF},
    };

    private WordsLook() {
    }

    /** {size, color} after it, or null when the sentence is not about the look (then it is for the agent). */
    static int[] of(String s, int size, int color) {
        if (s.length() > 40 || !ABOUT.matcher(s).find()) return null;
        if (!YOURS.matcher(s).find() && s.trim().split("\\s+").length > 3) return null;
        int nextSize = size, nextColor = color;
        boolean any = false;
        if (BIGGER.matcher(s).find()) {
            nextSize = Math.min(30, size + 3);
            any = true;
        } else if (SMALLER.matcher(s).find()) {
            nextSize = Math.max(12, size - 3);
            any = true;
        }
        for (Object[] c : COLORS) {
            if (!Pattern.compile((String) c[0], Pattern.CASE_INSENSITIVE).matcher(s).find()) continue;
            nextColor = (int) c[1];
            any = true;
            break;
        }
        return any ? new int[]{nextSize, nextColor} : null;
    }

    /** The end of a long answer, from the start of a sentence: over another app only that much is read. */
    static String tail(String s) {
        if (s.length() <= 220) return s;
        String end = s.substring(s.length() - 220);
        for (int i = 0; i < 140; i++)
            if (".!?؟\n".indexOf(end.charAt(i)) >= 0) return end.substring(i + 1).trim();
        int space = end.indexOf(' ');
        return "…" + end.substring(Math.max(0, space)).trim();
    }

    /** Words without the marks of Markdown: over another app they are only noise. */
    static String plain(String s) {
        return s.replaceAll("(?s)```.*?(```|$)", " ").replaceAll("!?\\[([^\\]]*)\\]\\([^)]*\\)", "$1")
                .replaceAll("(?m)^\\s*(#{1,6}|[-*+]|>)\\s+", "").replaceAll("\\*\\*|__|`", "")
                .replaceAll("[ \\t]+", " ").replaceAll("\\n{2,}", "\n").trim();
    }
}
