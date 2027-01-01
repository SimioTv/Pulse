package app.pulse.mobile.bridge;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import android.security.keystore.KeyPermanentlyInvalidatedException;

import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Chiffrement AES-256-GCM avec une clé qui ne quitte jamais l'Android Keystore matériel.
 * Partagé par le coffre de l'interface (SecureStorePlugin) et la session native (NativeSession).
 */
final class SecureBox {

    private static final String KEY_ALIAS = "pulse_master_key";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";

    private SecureBox() {}

    private static synchronized SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) {
            KeyStore.Entry entry = ks.getEntry(KEY_ALIAS, null);
            if (entry instanceof KeyStore.SecretKeyEntry) {
                return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
            }
            ks.deleteEntry(KEY_ALIAS);
        }
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        kg.init(new KeyGenParameterSpec.Builder(
                KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return kg.generateKey();
    }

    /** Renvoie « iv:texteChiffré » en Base64. */
    static String encrypt(String plain) throws Exception {
        Cipher cipher = Cipher.getInstance(TRANSFORMATION);
        cipher.init(Cipher.ENCRYPT_MODE, key());
        byte[] iv = cipher.getIV();
        byte[] ct = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(ct, Base64.NO_WRAP);
    }

    static String decrypt(String packed) throws Exception {
        String[] parts = packed.split(":", 2);
        if (parts.length != 2) throw new IllegalArgumentException("format");
        byte[] iv = Base64.decode(parts[0], Base64.NO_WRAP);
        byte[] ct = Base64.decode(parts[1], Base64.NO_WRAP);
        Cipher cipher = Cipher.getInstance(TRANSFORMATION);
        cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, iv));
        return new String(cipher.doFinal(ct), StandardCharsets.UTF_8);
    }

    /**
     * Donnée définitivement illisible (chiffrée avec une autre clé, restaurée d'une sauvegarde, mal formée,
     * clé invalidée par Android) : on peut l'effacer. Toute autre erreur (coffre momentanément indisponible,
     * souvent après une mise à jour système) est passagère : effacer ferait perdre des données pour rien.
     */
    static boolean isPermanent(Exception e) {
        return e instanceof AEADBadTagException
                || e instanceof IllegalArgumentException
                || e instanceof KeyPermanentlyInvalidatedException;
    }
}
