package app.buddy.assistant;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * The floating circle's line to NISH's engine (nishOrb/Orb.ts): which chat the person is in, what its agent does and
 * says now, the accounts and models they can pick, and what they said. Never on the main thread.
 */
final class Orb {
    /** The chat and its agent as they are now. */
    static final class State {
        String chat, title, driver, model, account, work, wordsId, words;
        boolean writing, now, failed;
    }

    static final class Named {
        final String id, name;

        Named(String id, String name) {
            this.id = id;
            this.name = name;
        }
    }

    static final class Model {
        String id, name, effort;
        final List<Named> efforts = new ArrayList<>();
    }

    /** One of the person's accounts that can answer now. */
    static final class Account {
        String id, name, driver;
        final List<Model> models = new ArrayList<>();
    }

    static final class Picture {
        final String name;
        final byte[] jpeg;

        Picture(String name, byte[] jpeg) {
            this.name = name;
            this.jpeg = jpeg;
        }
    }

    /** What was said went (OK), there is no chat to say it in, the picked model is gone, or the engine is away. */
    static final int OK = 200, NO_CHAT = 409, GONE = 410;

    private Orb() {
    }

    static State read(Context c, String chat) throws IOException, JSONException {
        JSONObject o = new JSONObject(get(c, chat == null ? "" : "?thread=" + URLEncoder.encode(chat, "UTF-8")));
        State s = new State();
        JSONObject in = o.optJSONObject("chat");
        if (in == null) return s;
        s.chat = text(in, "id");
        s.title = text(in, "title");
        s.driver = text(in, "driver");
        s.model = text(in, "model");
        s.account = text(in, "account");
        s.work = text(o, "work");
        s.failed = o.optBoolean("failed");
        JSONObject words = o.optJSONObject("words");
        if (words != null) {
            s.wordsId = text(words, "id");
            s.words = text(words, "text");
            s.writing = words.optBoolean("writing");
            s.now = words.optBoolean("now");
        }
        return s;
    }

    static List<Account> choices(Context c) throws IOException, JSONException {
        JSONArray all = new JSONObject(get(c, "/choices")).getJSONArray("accounts");
        List<Account> out = new ArrayList<>();
        for (int i = 0; i < all.length(); i++) {
            JSONObject a = all.getJSONObject(i);
            Account account = new Account();
            account.id = text(a, "id");
            account.name = text(a, "name");
            account.driver = text(a, "driver");
            JSONArray models = a.getJSONArray("models");
            for (int k = 0; k < models.length(); k++) {
                JSONObject m = models.getJSONObject(k);
                Model model = new Model();
                model.id = text(m, "id");
                model.name = text(m, "name");
                model.effort = text(m, "effort");
                JSONArray efforts = m.getJSONArray("efforts");
                for (int e = 0; e < efforts.length(); e++) {
                    JSONObject one = efforts.getJSONObject(e);
                    model.efforts.add(new Named(text(one, "id"), text(one, "name")));
                }
                account.models.add(model);
            }
            if (!account.models.isEmpty()) out.add(account);
        }
        return out;
    }

    /** Sends what the person said; id makes a repeated request one message. account null: the chat's own model. */
    static int say(Context c, String id, String chat, String said, String account, String model, String effort,
                   List<Picture> pictures) throws IOException, JSONException {
        JSONObject o = new JSONObject().put("id", id).put("text", said);
        if (chat != null) o.put("threadId", chat);
        if (account != null) {
            JSONObject choice = new JSONObject().put("account", account).put("model", model);
            if (effort != null) choice.put("effort", effort);
            o.put("choice", choice);
        }
        JSONArray images = new JSONArray();
        for (Picture p : pictures)
            images.put(new JSONObject().put("name", p.name).put("mimeType", "image/jpeg").put("type", "image")
                    .put("sizeBytes", p.jpeg.length).put("dataUrl", "data:image/jpeg;base64,"
                            + android.util.Base64.encodeToString(p.jpeg, android.util.Base64.NO_WRAP)));
        if (images.length() > 0) o.put("images", images);
        HttpURLConnection con = open(c, "");
        try {
            con.setRequestMethod("POST");
            con.setDoOutput(true);
            con.setReadTimeout(30_000);
            con.setRequestProperty("content-type", "application/json");
            try (OutputStream out = con.getOutputStream()) {
                out.write(o.toString().getBytes(StandardCharsets.UTF_8));
            }
            return con.getResponseCode();
        } finally {
            con.disconnect();
        }
    }

    private static HttpURLConnection open(Context c, String more) throws IOException {
        HttpURLConnection con = (HttpURLConnection) new URL(Nish.URL + "nish/orb" + more).openConnection();
        con.setConnectTimeout(1500);
        con.setReadTimeout(6000);
        con.setInstanceFollowRedirects(false);
        con.setRequestProperty("x-nish-orb", Nish.readySecret(c));
        return con;
    }

    private static String get(Context c, String more) throws IOException {
        HttpURLConnection con = open(c, more);
        try {
            if (con.getResponseCode() != 200) throw new IOException("orb " + con.getResponseCode());
            try (InputStream in = con.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] b = new byte[8192];
                for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
                return out.toString("UTF-8");
            }
        } finally {
            con.disconnect();
        }
    }

    private static String text(JSONObject o, String key) {
        return o.isNull(key) ? null : o.optString(key, null);
    }

    /** The mark of whoever answers: a model's own logo, or NISH's. */
    static int logo(String driver, String model) {
        String s = (driver == null ? "" : driver) + " " + (model == null ? "" : model);
        s = s.toLowerCase(java.util.Locale.ROOT);
        if (s.startsWith("cursor")) return R.drawable.brand_cursor;
        if (s.startsWith("antigravity") || s.contains("gemini")) return R.drawable.brand_gemini;
        if (s.startsWith("claude") || s.contains("claude")) return R.drawable.brand_claude;
        if (s.startsWith("codex") || s.contains("gpt")) return R.drawable.brand_openai;
        if (s.contains("openrouter")) return R.drawable.brand_openrouter;
        return R.drawable.ic_nish_mark;
    }

    /** The colour the screen's edges take while this model has the phone. */
    static int color(int logo) {
        if (logo == R.drawable.brand_claude) return 0xFFD97757;
        if (logo == R.drawable.brand_gemini) return 0xFF7DB4FF;
        if (logo == R.drawable.brand_openai) return 0xFF8FD6BC;
        return 0xFFFAF8F2;
    }

    /** Ends what the chat's agent is doing now. */
    static int stop(Context c, String chat) throws IOException, JSONException {
        HttpURLConnection con = open(c, "/stop");
        try {
            con.setRequestMethod("POST");
            con.setDoOutput(true);
            con.setRequestProperty("content-type", "application/json");
            JSONObject o = new JSONObject();
            if (chat != null) o.put("threadId", chat);
            try (OutputStream out = con.getOutputStream()) {
                out.write(o.toString().getBytes(StandardCharsets.UTF_8));
            }
            return con.getResponseCode();
        } finally {
            con.disconnect();
        }
    }

    /** The engine's name for the work going on (canvas/live.ts), as the circle draws it; null: nothing is. */
    static Act act(String work) {
        if (work == null) return null;
        switch (work) {
            case "searching":
                return Act.SEARCH;
            case "editing": case "writing": case "planning": case "summarizing":
                return Act.EDIT;
            case "reading":
                return Act.READ;
            case "running": case "testing":
                return Act.RUN;
            case "delegating": case "handoff":
                return Act.WEB;
            case "waiting":
                return Act.ASK;
            default:
                return Act.THINK;
        }
    }
}
