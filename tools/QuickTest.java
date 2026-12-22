package app.buddy.assistant;

/** The orders the circle carries out itself, and the ones it leaves to the agent. Run by limits-test.sh. */
public final class QuickTest {
    public static void main(String[] args) {
        is(Quick.OPEN, "قوقل بلاي", false, "افتح قوقل بلاي");
        is(Quick.OPEN, "قوقل بلاي", false, "نيش قو، افتح لي قوقل بلاي.");
        is(Quick.OPEN, "النوت", true, "رح النوت واكتب قصة من فصل واحد");
        is(Quick.OPEN, "قوقل بلاي", true, "افتح قوقل بلاي ثم حمل ويكيبيديا ثم احذفه");
        is(Quick.GET, "ويكيبيديا", false, "حمّل لي تطبيق ويكيبيديا");
        is(Quick.GET, "subway surfers", false, "install Subway Surfers app");
        is(Quick.OPEN, "whatsapp", false, "Open WhatsApp");
        is(Quick.STOP, "", false, "وقف");
        is(Quick.BACK, "", false, "نيش قو ارجع.");
        is(Quick.DOWN, "", false, "انزل تحت");
        is(Quick.HOME, "", false, "Go home");
        is(Quick.AGAIN, "", false, "مرة ثانية");
        is(Quick.TAP, "تثبيت", false, "اضغط على زر تثبيت");
        is(Quick.TAP, "Sign in", false, "tap on Sign in");
        none("اضغط على حفظ ثم اطلع من التطبيق");
        none("وقف السيارة عند الباب في اللعبة");
        none("انزل لي ملف الشعار");
        none("اكتب لي قصة عن الصحراء");
        none("افتح باب المستوى الثاني في لعبتي وخله يتحرك");
        none("ارحب");
        none("كيف افتح قوقل بلاي");
        same("قوقل بلاي", "متجر Google Play");
        same("جوجل بلاي", "متجر Play");
        same("النوت", "Notes");
        same("الواتس", "واتساب");
        same("whatsapp", "\u200fواتساب");
        same("WhatsApp", "واتساب");
        if (Quick.fits("كلود", "Cloudflare") != 0 || Quick.fits("كت", "كت كات") != 0) throw new AssertionError("guessed");
        System.out.println("quick ok");
    }

    private static void is(int kind, String name, boolean more, String said) {
        Quick q = Quick.of(said);
        if (q == null || q.kind != kind || !q.name.equalsIgnoreCase(name) || q.more != more)
            throw new AssertionError(said + " -> " + (q == null ? "nothing" : q.kind + "/" + q.name + "/" + q.more));
    }

    private static void none(String said) {
        Quick q = Quick.of(said);
        if (q != null) throw new AssertionError(said + " -> " + q.name);
    }

    private static void same(String said, String label) {
        if (Quick.fits(said, label) != 3) throw new AssertionError(said + " / " + label);
    }
}
