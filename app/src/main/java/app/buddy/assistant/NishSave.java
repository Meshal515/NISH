package app.buddy.assistant;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.text.format.Formatter;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebView;
import android.widget.ProgressBar;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.IOException;
import java.io.OutputStream;
import java.util.Base64;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;

/**
 * A one-way export, not a general file API. Only the application main document
 * gets a port. Only Android's Create Document result can supply the destination.
 * No source URL, credentials, arbitrary local path or readable URI crosses IPC.
 */
final class NishSave {
    private static final int CREATE = 0x4e53, CHUNK = 48 * 1024, IDLE = 45000;
    private static final long MAX = 2L * 1024 * 1024 * 1024;
    private static final Uri ORIGIN = Uri.parse("http://127.0.0.1:" + Nish.PORT);
    private final NishActivity host;
    private final Handler ui = new Handler(Looper.getMainLooper());
    // A provider may block despite cancellation. One retired writer must not
    // block the next export, nor may stuck providers create unbounded threads.
    private static final Semaphore WRITERS = new Semaphore(2);
    private WebView page;
    private WebMessagePort port;
    private int epoch;
    private Job active, picker;

    NishSave(NishActivity host) {
        this.host = host;
    }

    private static boolean engine(String value) {
        if (value == null || !value.startsWith(Nish.URL)) return false;
        Uri url = Uri.parse(value);
        String path = url.getPath();
        if (path == null || path.matches("(?i)^/(api|assets|static)(/.*)?$")) return false;
        return ORIGIN.getScheme().equals(url.getScheme())
                && ORIGIN.getEncodedAuthority().equals(url.getEncodedAuthority());
    }

    private boolean current(WebView view, int generation) {
        return generation == epoch && page == view && view != null && host.isSaveView(view)
                && engine(view.getUrl());
    }

    void attach(WebView view, String loaded) {
        if (!engine(loaded) || !engine(view.getUrl()) || !host.isSaveView(view)) return;
        if (page == view && port != null) return;
        detach();
        page = view;
        final int generation = epoch;
        String nonce = UUID.randomUUID().toString();
        // The receiving function exists only in NISH's main entry module, not in
        // documents it previews. The exact targetOrigin is enforced a second time
        // by the WebView when the port is transferred, across navigation races.
        view.evaluateJavascript("window===top&&location.origin==='" + ORIGIN
                + "'&&typeof window.__nishPrepareSave==='function'&&window.__nishPrepareSave('"
                + nonce + "','" + ORIGIN + "')", ready -> {
            if (!"true".equals(ready) || !current(view, generation)) return;
            try {
                WebMessagePort[] pair = view.createWebMessageChannel();
                port = pair[0];
                port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                    @Override public void onMessage(WebMessagePort source, WebMessage event) {
                        if (port != source || !current(view, generation)) return;
                        receive(event.getData());
                    }
                }, ui);
                view.postWebMessage(new WebMessage(nonce, new WebMessagePort[]{pair[1]}), ORIGIN);
            } catch (RuntimeException unavailable) {
                detach(); // a click will give a visible failure rather than a false success
            }
        });
    }

    void detach() {
        epoch++;
        if (active != null) end(active, null);
        // Keep an outstanding picker reserved until its result is consumed. An
        // old result must not grant a new page permission to use that destination.
        if (port != null) {
            try { port.close(); } catch (RuntimeException ignored) {}
        }
        port = null;
        page = null;
    }

    void destroy() {
        detach();
    }

    private final class Job {
        final String id;
        final long size;
        final int generation = epoch;
        final ExecutorService io = Executors.newSingleThreadExecutor();
        final Runnable expired = () -> end(this, "error");
        long offset;
        boolean writing;
        volatile boolean stopped;
        Uri destination;
        OutputStream stream; // accessed only on the single writer
        AlertDialog dialog;
        ProgressBar bar;

        Job(String id, long size) {
            this.id = id;
            this.size = size;
        }

        void resetTimeout(int millis) {
            ui.removeCallbacks(expired);
            ui.postDelayed(expired, millis);
        }
    }

    private void reply(String id, String status, long offset) {
        if (port == null || !current(page, epoch)) return;
        try {
            String data = new JSONObject().put("id", id).put("status", status)
                    .put("offset", offset).toString();
            port.postMessage(new WebMessage(data));
        } catch (Exception unavailable) {
            detach();
        }
    }

    private void receive(String data) {
        try {
            if (data == null || data.length() > 66000) throw new IOException();
            JSONObject message = new JSONObject(data);
            String id = message.getString("id");
            if (!id.matches("[0-9a-f-]{36}")) throw new IOException();
            String op = message.getString("op");
            Job job = active;
            if ("begin".equals(op)) {
                String name = message.getString("name"), mime = message.getString("mime");
                long size = message.getLong("size");
                if (job != null || picker != null || !host.hasWindowFocus() || size < 0 || size > MAX
                        || name.trim().isEmpty() || name.startsWith(".") || name.length() > 192
                        || name.matches("(?s).*[\\p{Cc}\\p{Cf}/\\\\<>:\"|?*].*")
                        || !mime.matches("[a-z0-9.+-]{1,32}/[a-z0-9.+_-]{1,96}")
                        || !WRITERS.tryAcquire()) {
                    reply(id, "error", 0);
                    return;
                }
                active = picker = new Job(id, size);
                try {
                    active.resetTimeout(300000);
                    host.startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType(mime)
                            .putExtra(Intent.EXTRA_TITLE, name), CREATE);
                } catch (RuntimeException unavailable) {
                    picker = null;
                    end(active, "error");
                }
                return;
            }
            if (job == null || !job.id.equals(id)) return;
            if ("abort".equals(op)) {
                end(job, null);
                return;
            }
            if (job.writing || job.destination == null || message.getLong("offset") != job.offset) {
                throw new IOException();
            }
            if ("finish".equals(op)) {
                if (job.size > 0 && job.offset != job.size) throw new IOException();
                write(job, null);
            } else if ("chunk".equals(op)) {
                String encoded = message.getString("data");
                if (encoded.isEmpty() || encoded.length() > CHUNK / 3 * 4) throw new IOException();
                write(job, encoded);
            } else throw new IOException();
        } catch (Exception invalid) {
            if (active != null) end(active, "error");
        }
    }

    boolean result(int request, int result, Intent data) {
        if (request != CREATE) return false;
        Job job = picker;
        picker = null;
        if (job == null) return true;
        if (active != job || !current(page, job.generation)) {
            // Never adopt a late URI for a different request, or delete a
            // document after the receiving page has lost ownership.
            if (result == Activity.RESULT_OK && data != null && data.getData() != null) {
                Toast.makeText(host, R.string.nish_save_expired, Toast.LENGTH_SHORT).show();
            }
            if (job == active) end(job, "error");
            return true;
        }
        if (result == Activity.RESULT_CANCELED) {
            end(job, "cancelled");
            return true;
        }
        try {
            Uri uri = data == null ? null : data.getData();
            if (result != Activity.RESULT_OK || uri == null || !"content".equals(uri.getScheme())
                    || !DocumentsContract.isDocumentUri(host, uri)) throw new IOException();
            job.destination = uri;
            job.bar = new ProgressBar(host, null, android.R.attr.progressBarStyleHorizontal);
            job.bar.setMax(1000);
            job.bar.setIndeterminate(job.size == 0);
            job.dialog = new AlertDialog.Builder(host).setTitle(R.string.nish_saving_file)
                    .setView(job.bar)
                    .setNegativeButton(android.R.string.cancel, (d, which) -> end(job, "cancelled"))
                    .setOnCancelListener(d -> end(job, "cancelled")).show();
            job.resetTimeout(IDLE);
            reply(job.id, "ready", 0);
        } catch (Exception invalid) {
            end(job, "error");
        }
        return true;
    }

    private void write(Job job, String encoded) {
        job.writing = true;
        job.resetTimeout(IDLE);
        final long offset = job.offset;
        job.io.execute(() -> {
            if (job.stopped) return;
            try {
                if (job.stream == null) {
                    job.stream = host.getContentResolver().openOutputStream(job.destination, "w");
                    if (job.stream == null) throw new IOException();
                }
                if (job.stopped) return;
                if (encoded == null) {
                    job.stream.close();
                    job.stream = null;
                    ui.post(() -> end(job, "saved"));
                    return;
                }
                byte[] bytes = Base64.getDecoder().decode(encoded);
                long next = offset + bytes.length;
                if (bytes.length < 1 || bytes.length > CHUNK || next > MAX
                        || (job.size > 0 && next > job.size)) throw new IOException();
                job.stream.write(bytes);
                ui.post(() -> {
                    if (job != active || !current(page, job.generation)) return;
                    job.offset = next;
                    job.writing = false;
                    if (job.size > 0) job.bar.setProgress((int) (1000 * next / job.size));
                    else job.dialog.setTitle(host.getString(R.string.nish_saving_file) + " · "
                            + Formatter.formatShortFileSize(host, next));
                    job.resetTimeout(IDLE);
                    reply(job.id, "ack", next);
                });
            } catch (Exception invalid) {
                ui.post(() -> end(job, "error"));
            }
        });
    }

    private void end(Job job, String status) {
        if (job == null || job != active) return;
        active = null;
        job.stopped = true;
        ui.removeCallbacks(job.expired);
        if (job.dialog != null) job.dialog.dismiss();
        if (!"saved".equals(status) && job.destination != null) {
            // Only the document just created by the system picker. Some remote
            // providers do not support cleanup; never request wider access.
            job.io.execute(() -> {
                try { if (job.stream != null) job.stream.close(); } catch (Exception ignored) {}
                try { DocumentsContract.deleteDocument(host.getContentResolver(), job.destination); }
                catch (Exception ignored) {}
                finally { WRITERS.release(); }
            });
        } else WRITERS.release();
        job.io.shutdown();
        if (status != null && current(page, job.generation)) {
            reply(job.id, status, job.offset);
            if ("saved".equals(status)) {
                Toast.makeText(host, R.string.nish_saved_file, Toast.LENGTH_SHORT).show();
            }
        }
    }
}
