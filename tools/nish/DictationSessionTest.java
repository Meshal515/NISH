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

        // Stall-watchdog timing rules (prevent mid-speech recognizer freeze)
        check(!DictationSession.shouldRecycleStalled(1000, 1200, 5000, 5500, 0, 6000),
                "healthy active dictation does not recycle early");
        check(DictationSession.shouldRecycleStalled(1000, 1200, 5000, 5500, 6000, 8600),
                "onEndOfSpeech hanging past 2.5s recycles cleanly");
        check(DictationSession.shouldRecycleStalled(1000, 0, 0, 0, 0, 8100),
                "recognizer never becoming ready past 7s recycles");
        check(DictationSession.shouldRecycleStalled(1000, 1200, 2000, 11000, 0, 11500),
                "active speech with 8.5s of zero partial progress recycles");
        check(!DictationSession.shouldRecycleStalled(1000, 1200, 2000, 2000, 0, 15000),
                "quiet pause without speech does not false-trigger active-speech stall");
        check(DictationSession.shouldRecycleStalled(1000, 1200, 46000, 46000, 0, 46700),
                "proactive rollover at 45s on brief pause avoids 60s stream drop");
        check(DictationSession.shouldRecycleStalled(1000, 1200, 52800, 52900, 0, 53100),
                "hard rollover at 52s avoids 60s stream cutoff");

        // One recording across recognizer runs: nothing said between them is lost, nothing is written twice
        check(DictationSession.resumeChunk(200, 150, 170, false) == 150, "speech after the last words is heard again");
        check(DictationSession.resumeChunk(200, 150, 170, true) == 170, "a fuller final result reads on from its end");
        check(DictationSession.resumeChunk(200, -1, -1, false) == 188, "a silent run moves on, half a second back");
        check(DictationSession.resumeChunk(5, -1, -1, false) == 0, "never before the start");
        check(DictationSession.resumeChunk(100, 150, -1, false) == 100, "never past what was sent");
    }
}
