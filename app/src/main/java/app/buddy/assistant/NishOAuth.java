package app.buddy.assistant;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.IBinder;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.function.Consumer;

/**
 * Catches the address a sign-in sends the browser back to (RFC 8252 loopback), so nobody has to copy it.
 * Listens on 127.0.0.1 only, for one sign-in, for ten minutes at most. The engine checks the state and
 * PKCE as it does for a pasted address.
 */
final class NishOAuth {
    private static final long PATIENCE = 10 * 60_000L;
    private static ServerSocket open;

    private NishOAuth() {
    }

    /**
     * Listens for the answer and opens the sign-in page. False when this sign-in doesn't come back to a
     * loopback address, or its port is taken: the screen then asks for the address to be pasted.
     * {@code landed} is called on a background thread.
     */
    static synchronized boolean start(Activity a, String authorization, Consumer<String> landed) {
        Uri page = Uri.parse(authorization);
        if (!"https".equals(page.getScheme()) && !"http".equals(page.getScheme())) return false;
        String back = page.getQueryParameter("redirect_uri");
        if (back == null) return false;
        Uri redirect = Uri.parse(back);
        String host = redirect.getHost();
        int port = redirect.getPort();
        if (!"http".equals(redirect.getScheme()) || port < 1024
                || !("127.0.0.1".equals(host) || "localhost".equals(host))) return false;
        String path = redirect.getPath() == null || redirect.getPath().isEmpty() ? "/" : redirect.getPath();
        stop();
        ServerSocket server;
        try {
            server = new ServerSocket(port, 4, InetAddress.getByName("127.0.0.1"));
        } catch (IOException taken) {
            return false;
        }
        open = server;
        new Thread(() -> answer(server, "http://" + host + ":" + port, path, landed), "nish-oauth").start();

        Intent browse = new Intent(Intent.ACTION_VIEW, page);
        // a browser tab over NISH where the browser offers one (shares its sign-ins), else the browser itself
        Bundle tab = new Bundle();
        tab.putBinder("android.support.customtabs.extra.SESSION", (IBinder) null);
        browse.putExtras(tab);
        try {
            a.runOnUiThread(() -> {
                try {
                    a.startActivity(browse);
                } catch (ActivityNotFoundException none) {
                    stop();
                }
            });
        } catch (RuntimeException e) {
            stop();
            return false;
        }
        return true;
    }

    static synchronized void stop() {
        if (open == null) return;
        try {
            open.close();
        } catch (IOException ignored) {
        }
        open = null;
    }

    private static void answer(ServerSocket server, String origin, String path, Consumer<String> landed) {
        long until = System.currentTimeMillis() + PATIENCE;
        try {
            while (!server.isClosed()) {
                long left = until - System.currentTimeMillis();
                if (left <= 0) break;
                server.setSoTimeout((int) left);
                try (Socket client = server.accept()) {
                    client.setSoTimeout(5000);
                    String line = new BufferedReader(new InputStreamReader(client.getInputStream(),
                            StandardCharsets.US_ASCII)).readLine();
                    String[] part = line == null ? new String[0] : line.split(" ");
                    boolean ours = part.length > 1 && "GET".equals(part[0])
                            && part[1].startsWith(path + "?") && part[1].contains("state=");
                    String body = ours
                            ? "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
                            + "<body style='margin:0;height:100vh;display:grid;place-items:center;background:#080808;"
                            + "color:#f5f3ed;font:600 18px system-ui;text-align:center'><div>&#10003;<br><br>"
                            + "تم. ارجع إلى NISH<br><small style='color:#999;font-weight:400'>Done. Back to NISH</small></div>"
                            : "";
                    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                    OutputStream out = client.getOutputStream();
                    out.write(("HTTP/1.1 " + (ours ? "200 OK" : "404 Not Found")
                            + "\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + bytes.length
                            + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                    out.write(bytes);
                    out.flush();
                    if (ours) {
                        landed.accept(origin + part[1]);
                        break;
                    }
                } catch (SocketTimeoutException late) {
                    // one slow connection, or out of patience: the loop decides
                }
            }
        } catch (IOException closed) {
            // stopped, or a newer sign-in took over
        }
        synchronized (NishOAuth.class) {
            if (open == server) stop();
        }
    }
}
