package app.buddy.assistant;

/** What a person said, pauses and all, ends up in the draft once and in order. Run by stability-test.sh. */
public final class DictatedTextTest {
    private static int failed;

    private static void check(String name, String want, DictatedText got) {
        boolean ok = want.equals(got.all());
        System.out.println((ok ? "ok   " : "FAIL ") + name + (ok ? "" : ": got \"" + got.all() + "\""));
        if (!ok) failed++;
    }

    public static void main(String[] args) {
        DictatedText t = new DictatedText();
        t.partial("أبي صفحة", 100);
        t.partial("أبي صفحة تسجيل دخول", 600);
        check("grows while talking", "أبي صفحة تسجيل دخول", t);
        t.partial("وفيها", 4000);
        check("a pause keeps the first phrase", "أبي صفحة تسجيل دخول وفيها", t);
        t.partial("وفيها زر أخضر", 4600);
        check("the second phrase grows after it", "أبي صفحة تسجيل دخول وفيها زر أخضر", t);
        t.settle("وفيها زر أخضر", 5000);
        t.partial("وبس", 9000);
        check("a new run continues", "أبي صفحة تسجيل دخول وفيها زر أخضر وبس", t);

        t.clear();
        t.partial("recognise speech", 100);
        t.partial("recognize speech now", 300);
        check("a correction replaces", "recognize speech now", t);

        t.clear();
        t.partial("one two three", 100);
        t.partial("four", 2000);
        t.partial("one two three four five", 2300);
        check("the whole sentence coming back is not doubled", "one two three four five", t);

        t.clear();
        t.partial("one two three", 100);
        t.settle(null, 500);
        check("a run that ends without a result keeps what it showed", "one two three", t);
        t.settle(null, 900);
        check("settling twice adds nothing", "one two three", t);
        if (failed > 0) System.exit(1);
    }
}
