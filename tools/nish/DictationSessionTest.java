package app.buddy.assistant;

public final class DictationSessionTest {
    private static void check(boolean condition, String title) {
        if (!condition) throw new AssertionError(title);
        System.out.println("ok   " + title);
    }

    public static void main(String[] args) {
        DictationSession mic = new DictationSession();
        mic.start(0);
        int first = mic.listen();
        mic.partial("أول", 150);
        check(mic.settle("أول", 400) && mic.waiting(), "one-word final leaves the session open");
        check(!mic.owns(first), "duplicate end cannot stop the session");
        int gap = mic.token();
        int next = mic.listen();
        check(!mic.owns(gap) && mic.owns(next), "restart runs only once");
        mic.partial("كلمة", 3000);
        check(mic.settle(null, 4000), "a pause keeps the mic open");
        check(!mic.finish() && mic.words.all().equals("أول كلمة"), "finish between runs keeps all words");
        int stale = mic.token();
        mic.clear();
        mic.start(5000);
        int second = mic.listen();
        check(!mic.owns(stale) && !mic.owns(next), "an old session cannot restart or time out a new one");
        mic.partial("جديد", 5200);
        check(mic.finish() && !mic.settle("جديد فقط", 5250), "explicit finish waits for the last correction");
        check(mic.words.all().equals("جديد فقط") && !mic.owns(second), "last result appears once");
        mic.start(6000);
        mic.listen();
        check(!mic.settle(null, 306000), "five minutes of silence stop retries");
        mic.start(307000);
        int prompt = mic.token();
        mic.clear();
        check(!mic.waiting() && !mic.owns(prompt), "late permission grant cannot reopen a cancelled mic");
    }
}
