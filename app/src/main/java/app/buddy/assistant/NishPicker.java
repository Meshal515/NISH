package app.buddy.assistant;

import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.webkit.MimeTypeMap;
import android.webkit.WebChromeClient.FileChooserParams;

import java.util.LinkedHashSet;
import java.util.Set;

/**
 * What Android opens for the web screen's file inputs. An input that asks for images gets the phone's photo picker,
 * one with {@code capture} gets the camera, one that names other types gets the files app, and one that takes
 * anything lets the user choose between the three.
 */
final class NishPicker {
    private NishPicker() {
    }

    /** True when the input takes anything: the screen then asks where from. */
    static boolean anything(FileChooserParams p) {
        return types(p.getAcceptTypes()).length == 0;
    }

    static boolean imagesOnly(FileChooserParams p) {
        String[] types = types(p.getAcceptTypes());
        for (String t : types) {
            if (!t.startsWith("image/")) return false;
        }
        return types.length > 0;
    }

    static Intent intent(Context c, FileChooserParams p) {
        boolean many = p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
        if (imagesOnly(p)) return p.isCaptureEnabled() ? camera(c) : photos(many);
        return files(types(p.getAcceptTypes()), many);
    }

    static Intent camera(Context c) {
        FilesProvider.captureFile(c).delete();
        return new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                .putExtra(MediaStore.EXTRA_OUTPUT, FilesProvider.captureUri())
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
    }

    /** The phone's photo picker (Android 13 on), or the files app showing pictures. */
    static Intent photos(boolean many) {
        if (Build.VERSION.SDK_INT < 33) return files(new String[]{"image/*"}, many);
        Intent i = new Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*");
        if (many) i.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, Math.min(20, MediaStore.getPickImagesMaxLimit()));
        return i;
    }

    static Intent files(String[] types, boolean many) {
        Intent i = new Intent(Intent.ACTION_GET_CONTENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(types.length == 1 ? types[0] : "*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many);
        if (types.length > 1) i.putExtra(Intent.EXTRA_MIME_TYPES, types);
        return i;
    }

    /** The accept list as MIME types; ".png" and the like are translated, what the phone does not know is dropped. */
    private static String[] types(String[] accept) {
        Set<String> out = new LinkedHashSet<>();
        if (accept != null) {
            for (String entry : accept) {
                for (String one : entry.split(",")) {
                    String t = one.trim().toLowerCase(java.util.Locale.ROOT);
                    if (t.startsWith(".")) t = MimeTypeMap.getSingleton().getMimeTypeFromExtension(t.substring(1));
                    if (t != null && t.contains("/")) out.add(t);
                }
            }
        }
        return out.toArray(new String[0]);
    }

    /** Every file picked: several come back as clip data, which WebView's own parser leaves out. */
    static Uri[] picked(Context c, boolean camera, int result, Intent data) {
        if (result != Activity.RESULT_OK) return null;
        ClipData clip = data == null ? null : data.getClipData();
        if (clip != null && clip.getItemCount() > 0) {
            Uri[] all = new Uri[clip.getItemCount()];
            for (int i = 0; i < all.length; i++) all[i] = clip.getItemAt(i).getUri();
            return all;
        }
        if (data != null && data.getData() != null) return new Uri[]{data.getData()};
        return camera && FilesProvider.captureFile(c).length() > 0 ? new Uri[]{FilesProvider.captureUri()} : null;
    }
}
