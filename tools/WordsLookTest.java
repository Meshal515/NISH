package app.buddy.assistant;

/** What a short sentence changes in the look of the agent's words, and what it leaves to the agent. Run by limits-test.sh. */
public final class WordsLookTest {
    public static void main(String[] args) {
        is(19, size("كبر الخط"));
        is(19, size("كبّر خطك"));
        is(13, size("ممكن تصغر كلامك شوي وصغر خطك"));
        is(0xFFFF6A5C, WordsLook.of("خل كلامك أحمر", 16, -1)[1]);
        is(30, WordsLook.of("كبر الخط", 30, -1)[0]);
        none("كبر الخط في صفحة المتجر"); // the page he works on, not the circle
        none("خل عنوان النص في الموقع أحمر");
        none("اكتب كتاب عن البحر");
        is("العنوان\nانظر هنا وشغّل npm", WordsLook.plain("## العنوان\n\nانظر [هنا](http://x) وشغّل `npm`"));
        is("قبل بعد", WordsLook.plain("قبل ```\ncode\n``` بعد"));
        is("قصير", WordsLook.tail("قصير"));
        String end = WordsLook.tail("كلمة ".repeat(60) + ". " + "آخر الكلام ".repeat(12).trim());
        if (!end.startsWith("آخر الكلام") || end.length() > 220) throw new AssertionError(end);
        System.out.println("words look ok");
    }

    private static int size(String s) {
        return WordsLook.of(s, 16, -1)[0];
    }

    private static void none(String s) {
        if (WordsLook.of(s, 16, -1) != null) throw new AssertionError(s);
    }

    private static void is(Object want, Object got) {
        if (!want.equals(got)) throw new AssertionError("want " + want + " got " + got);
    }
}
