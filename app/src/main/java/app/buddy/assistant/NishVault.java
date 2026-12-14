package app.buddy.assistant;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;

import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * The backup file: AES-256-GCM with a key made from the user's password, in small sealed pieces, so a large backup
 * never has to fit in memory and a cut or changed file is refused. Plain Java, so it can be tested off the phone.
 */
final class NishVault {
    private static final byte[] MAGIC = "NISHBK01".getBytes(StandardCharsets.US_ASCII);
    private static final int ROUNDS = 310_000, PIECE = 64 * 1024, TAG = 16;

    /** The password is wrong, or the file was damaged or changed: GCM can't tell these apart. */
    static final class Refused extends IOException {
        Refused() {
            super("wrong password or damaged backup");
        }
    }

    private NishVault() {
    }

    static void seal(InputStream plain, OutputStream sealed, char[] password)
            throws IOException, GeneralSecurityException {
        SecureRandom random = new SecureRandom();
        byte[] salt = new byte[16], prefix = new byte[4];
        random.nextBytes(salt);
        random.nextBytes(prefix);
        byte[] header = ByteBuffer.allocate(MAGIC.length + 4 + 16 + 4)
                .put(MAGIC).putInt(ROUNDS).put(salt).put(prefix).array();
        SecretKeySpec key = key(password, salt, ROUNDS);
        DataOutputStream out = new DataOutputStream(sealed);
        out.write(header);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        byte[] piece = new byte[PIECE], next = new byte[PIECE];
        int size = fill(plain, piece);
        for (long i = 0; ; i++) {
            // one piece ahead, so the last one can be marked as the last
            int more = size < PIECE ? 0 : fill(plain, next);
            boolean last = more == 0;
            prepare(cipher, Cipher.ENCRYPT_MODE, key, header, prefix, i, last);
            byte[] box = cipher.doFinal(piece, 0, size);
            out.writeBoolean(last);
            out.writeInt(box.length);
            out.write(box);
            if (last) break;
            byte[] swap = piece;
            piece = next;
            next = swap;
            size = more;
        }
        out.flush();
    }

    static void open(InputStream sealed, OutputStream plain, char[] password)
            throws IOException, GeneralSecurityException {
        DataInputStream in = new DataInputStream(sealed);
        byte[] header = new byte[MAGIC.length + 4 + 16 + 4];
        try {
            in.readFully(header);
            ByteBuffer h = ByteBuffer.wrap(header);
            byte[] magic = new byte[MAGIC.length], salt = new byte[16], prefix = new byte[4];
            h.get(magic);
            int rounds = h.getInt();
            h.get(salt).get(prefix);
            if (!Arrays.equals(magic, MAGIC) || rounds < 10_000 || rounds > 2_000_000) throw new Refused();
            SecretKeySpec key = key(password, salt, rounds);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            for (long i = 0; ; i++) {
                boolean last = in.readBoolean();
                int length = in.readInt();
                if (length < TAG || length > PIECE + TAG) throw new Refused();
                byte[] box = new byte[length];
                in.readFully(box);
                prepare(cipher, Cipher.DECRYPT_MODE, key, header, prefix, i, last);
                plain.write(cipher.doFinal(box));
                if (last) break;
            }
        } catch (AEADBadTagException | EOFException e) {
            throw new Refused();
        }
        if (in.read() != -1) throw new Refused();
        plain.flush();
    }

    private static void prepare(Cipher cipher, int mode, SecretKeySpec key, byte[] header, byte[] prefix, long i,
                                boolean last) throws GeneralSecurityException {
        byte[] nonce = ByteBuffer.allocate(12).put(prefix).putLong(i).array();
        cipher.init(mode, key, new GCMParameterSpec(TAG * 8, nonce));
        cipher.updateAAD(header);
        cipher.updateAAD(new byte[]{(byte) (last ? 1 : 0)});
    }

    private static SecretKeySpec key(char[] password, byte[] salt, int rounds) throws GeneralSecurityException {
        PBEKeySpec spec = new PBEKeySpec(password, salt, rounds, 256);
        try {
            byte[] raw = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
            return new SecretKeySpec(raw, "AES");
        } finally {
            spec.clearPassword();
        }
    }

    private static int fill(InputStream in, byte[] piece) throws IOException {
        int size = 0;
        while (size < piece.length) {
            int n = in.read(piece, size, piece.length - size);
            if (n < 0) break;
            size += n;
        }
        return size;
    }
}
