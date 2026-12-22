package app.buddy.assistant;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * "Open Google Play", "get WhatsApp": orders so plain that nobody has to think about them. The circle does these itself
 * the moment they are said; anything more goes to the agent, with its first step already on the screen. Pure.
 */
final class Quick {
    static final int OPEN = 1, GET = 2;
    final int kind;
    /** The app's name as it was said, without the words around it. */
    final String name;
    /** The order goes on after this: the agent gets all of it, and is told this much is done. */
    final boolean more;

    private Quick(int kind, String name, boolean more) {
        this.kind = kind;
        this.name = name;
        this.more = more;
    }

    /** Its own name before an order is only a call. */
    private static final Pattern CALL = Pattern.compile("^(?:يا\\s+)?(?:nish\\s*go|نيش\\s*قو|نيش\\s*جو|نيش\\s*غو|نيش|nish)[،,:\\s]+", Pattern.CASE_INSENSITIVE);
    private static final Pattern POLITE = Pattern.compile("^(?:لو سمحت|من فضلك|بالله|الله يعافيك|please|طيب|يلا)[،,\\s]+", Pattern.CASE_INSENSITIVE);
    private static final Pattern OPENS = Pattern.compile("^(?:افتح|إفتح|أفتح|افتحي|افتح لي|شغل|شغّل|ادخل|أدخل|ادخل على|رح|روح|open|launch)\\s+(?:لي\\s+|على\\s+|إلى\\s+|الى\\s+|ل(?=ل))?(.+)$", Pattern.CASE_INSENSITIVE);
    private static final Pattern GETS = Pattern.compile("^(?:حمل|حمّل|نزل|نزّل|ثبت|ثبّت|install|download|get)\\s+(?:لي\\s+)?(.+)$", Pattern.CASE_INSENSITIVE);
    private static final Pattern NEXT = Pattern.compile("\\s+(?:ثم|وبعدها|بعدها|وبعدين|بعدين|then|and then|and)\\s+|[،,.;؛]\\s*|\\s+و(?=(?:حمل|حمّل|نزل|نزّل|اكتب|أكتب|ابحث|احذف|ارسل|أرسل|دور|شغل|سو|رح|روح|افتح|اضغط))", Pattern.CASE_INSENSITIVE);
    private static final Pattern KIND = Pattern.compile("^(?:تطبيق|برنامج|لعبة|لعبه|متجر(?=\\s+(?:جوجل|قوقل|google|play|بلاي))|the\\s+app|app)\\s+|\\s+app$", Pattern.CASE_INSENSITIVE);

    static Quick of(String said) {
        String s = said.trim().replaceAll("\\s+", " ").replaceAll("[.!؟?]+$", "");
        s = POLITE.matcher(CALL.matcher(s).replaceFirst("")).replaceFirst("");
        if (s.length() > 2000) return null;
        Matcher next = NEXT.matcher(s);
        boolean more = next.find() && next.start() > 0;
        String first = more ? s.substring(0, next.start()) : s;
        Matcher m = OPENS.matcher(first);
        int kind = OPEN;
        if (!m.matches()) {
            m = GETS.matcher(first);
            kind = GET;
            if (!m.matches()) return null;
        }
        String name = KIND.matcher(m.group(1).trim()).replaceFirst("").trim();
        // an app's name is short; "open the door of the second level" is for the agent
        if (name.isEmpty() || name.split(" ").length > 4) return null;
        return new Quick(kind, name, more);
    }

    private static final String[][] SAME = {
            {"play store", "قوقل بلاي", "جوجل بلاي", "google play", "متجر play", "متجر بلاي", "بلاي ستور", "متجر google play", "المتجر", "سوق بلاي"},
            {"whatsapp", "واتساب", "واتس اب", "واتس", "الواتس", "الواتساب"}, {"youtube", "يوتيوب", "اليوتيوب"},
            {"instagram", "انستقرام", "انستغرام", "انستا", "الانستا"}, {"snapchat", "سناب", "سناب شات", "السناب"},
            {"tiktok", "تيك توك", "التيك توك"}, {"chrome", "كروم"}, {"discord", "ديسكورد"}, {"telegram", "تليجرام", "تلقرام", "تيليجرام"},
            {"notes", "النوت", "الملاحظات", "نوت", "ملاحظات", "samsung notes"}, {"settings", "الاعدادات", "الإعدادات", "الضبط"},
            {"camera", "الكاميرا", "الكاميره"}, {"gallery", "الاستوديو", "المعرض", "الصور"}, {"maps", "خرائط", "الخرائط", "قوقل ماب", "جوجل ماب"},
            {"github", "جيت هب", "جيت اب", "قيت هب", "قيت اب"}, {"roblox", "روبلوكس"}, {"obsidian", "اوبسيديان"},
            {"spotify", "سبوتيفاي"}, {"gmail", "جيميل", "الجيميل"}, {"nish", "نيش", "النيش"}, {"clock", "الساعة", "الساعه"},
            {"calculator", "الحاسبة", "الحاسبه", "الاله الحاسبة"}, {"calendar", "التقويم"}, {"phone", "الهاتف"}, {"messages", "الرسائل"},
    };

    /** One spelling for all the ways an app's name is said or written. */
    static String plain(String name) {
        String s = name.toLowerCase(Locale.ROOT).replaceAll("[\u200e\u200f\u064b-\u0652\u0640]", "")
                .replaceAll("\\s+", " ").trim();
        String same = s.replaceAll("[أإآ]", "ا").replace('ة', 'ه').replace('ى', 'ي');
        for (String[] group : SAME)
            for (String one : group)
                if (one.replaceAll("[أإآ]", "ا").replace('ة', 'ه').replace('ى', 'ي').equals(same)) return group[0];
        return same;
    }

    /** How well an installed app fits what was said: 0 not at all; the same name is the best. */
    static int fits(String said, String label) {
        String a = plain(said), b = plain(label);
        if (a.equals(b)) return 3;
        if (a.length() < 3) return 0;
        return b.startsWith(a + " ") ? 2 : 0;
    }
}
