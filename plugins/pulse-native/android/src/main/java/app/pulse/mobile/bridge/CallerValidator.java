package app.pulse.mobile.bridge;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.os.Build;
import android.os.Process;

import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Qui a le droit de parcourir la bibliothèque et de remplir la file de lecture ?
 *
 * Un nom d'application ne prouve rien (n'importe quelle app peut s'appeler « com.google.android.projection.gearhead »
 * si la vraie n'est pas installée). On vérifie donc l'identité réelle de l'appelant :
 *  1. Pulse elle-même (même identifiant système) ;
 *  2. le système Android, ou une app privilégiée autorisée à piloter les médias (MEDIA_CONTENT_CONTROL) ;
 *  3. Android Auto, l'Assistant, Wear OS… uniquement si leur certificat de signature est celui de Google.
 *
 * Empreintes SHA-256 des certificats de production : liste publique de Google, exemple « UAMP »
 * (android/uamp, allowed_media_browser_callers.xml, licence Apache 2.0).
 */
final class CallerValidator {

    private static final Map<String, Set<String>> TRUSTED = new HashMap<>();

    static {
        TRUSTED.put("com.google.android.projection.gearhead", set( // Android Auto (clé de production + clé renouvelée)
                "fdb00c43dbde8b51cb312aa81d3b5fa17713adb94b28f598d77f8eb89daceedf",
                "1ca8dcc0bed3cbd872d2cb791200c0292ca9975768a82d676b8b424fb65b5295"));
        TRUSTED.put("com.google.android.wearable.app", set( // Wear OS
                "85cd5973541be6f477d847a0bcc6aa2527684b819cd5968529664cb07157b6fe"));
        TRUSTED.put("com.google.android.googlequicksearchbox", set( // Google / Assistant
                "f0fd6c5b410f25cb25c3b53346c8972fae30f8ee7411df910480ad6b2d60db83"));
        TRUSTED.put("com.google.android.carassistant", set( // Assistant sur Android Automotive
                "74b6fbf710e8d90d44d340125889b42306a62c4379d0e5a66220e3a68abf90e2"));
    }

    /** Résultats déjà calculés (uid:package → autorisé). */
    private static final Map<String, Boolean> cache = new ConcurrentHashMap<>();

    private CallerValidator() {}

    private static Set<String> set(String... digests) {
        return Collections.unmodifiableSet(new HashSet<>(Arrays.asList(digests)));
    }

    static boolean isSelf(int uid) {
        return uid == Process.myUid();
    }

    static boolean isTrusted(Context context, String packageName, int uid) {
        if (isSelf(uid) || uid == Process.SYSTEM_UID) return true;
        String key = uid + ":" + packageName;
        Boolean known = cache.get(key);
        if (known != null) return known;
        boolean ok = check(context.getApplicationContext(), packageName, uid);
        cache.put(key, ok);
        return ok;
    }

    private static boolean check(Context ctx, String packageName, int uid) {
        PackageManager pm = ctx.getPackageManager();
        // Le nom annoncé doit bien appartenir à l'identifiant système de l'appelant.
        String[] owned = pm.getPackagesForUid(uid);
        if (owned == null || !Arrays.asList(owned).contains(packageName)) return false;

        // Apps système autorisées à piloter les médias (interface système, Bluetooth du constructeur…).
        if (pm.checkPermission("android.permission.MEDIA_CONTENT_CONTROL", packageName)
                == PackageManager.PERMISSION_GRANTED) {
            return true;
        }

        Set<String> expected = TRUSTED.get(packageName);
        if (expected == null) return false;
        for (String digest : signingDigests(pm, packageName)) {
            if (expected.contains(digest)) return true;
        }
        return false;
    }

    @SuppressWarnings("deprecation")
    private static Set<String> signingDigests(PackageManager pm, String packageName) {
        Set<String> out = new HashSet<>();
        try {
            Signature[] signatures;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageInfo info = pm.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES);
                SigningInfo si = info.signingInfo;
                if (si == null) return out;
                signatures = si.hasMultipleSigners() ? si.getApkContentsSigners() : si.getSigningCertificateHistory();
            } else {
                PackageInfo info = pm.getPackageInfo(packageName, PackageManager.GET_SIGNATURES);
                signatures = info.signatures;
            }
            if (signatures == null) return out;
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            for (Signature s : signatures) {
                byte[] d = sha.digest(s.toByteArray());
                StringBuilder hex = new StringBuilder(d.length * 2);
                for (byte b : d) hex.append(String.format("%02x", b));
                out.add(hex.toString());
            }
        } catch (Exception ignored) {
            // app introuvable ou illisible : non autorisée
        }
        return out;
    }
}
