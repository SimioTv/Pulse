package app.pulse.mobile.bridge;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import org.json.JSONObject;

/**
 * Session Jellyfin et préférences du côté natif, conservées entre deux lancements.
 * Permet à Android Auto et au widget de fonctionner même quand l'interface n'est pas ouverte.
 * Les identifiants sont chiffrés avec la clé du Keystore (SecureBox) ; jamais sauvegardés dans le cloud.
 */
final class NativeSession {

    private static final String TAG = "PulseSession";
    private static final String PREFS = "pulse_native";
    private static final String KEY_SESSION = "session";
    private static final String KEY_QUALITY = "streamQuality";
    private static final String KEY_LANGUAGE = "language";
    private static final String KEY_FADE = "fadeSeconds";

    private NativeSession() {}

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Enregistre la session actuellement en mémoire (AuthConfig). */
    static void save(Context ctx) {
        try {
            JSONObject o = new JSONObject();
            o.put("server", AuthConfig.serverUrl());
            o.put("header", AuthConfig.authHeader());
            o.put("user", AuthConfig.userId());
            o.put("device", AuthConfig.deviceId());
            prefs(ctx).edit().putString(KEY_SESSION, SecureBox.encrypt(o.toString())).apply();
        } catch (Exception e) {
            Log.w(TAG, "Session non enregistrée", e);
        }
    }

    /** Recharge la session si l'interface ne l'a pas encore fournie. Renvoie true si une session est disponible. */
    static synchronized boolean restore(Context ctx) {
        if (AuthConfig.serverUrl() != null) return true;
        String packed = prefs(ctx).getString(KEY_SESSION, null);
        if (packed == null) return false;
        try {
            JSONObject o = new JSONObject(SecureBox.decrypt(packed));
            AuthConfig.set(o.getString("server"), o.getString("header"), o.optString("user", null),
                    o.optString("device", null));
            return true;
        } catch (Exception e) {
            // Illisible pour de bon (clé changée, données corrompues) : on oublie, l'app redemandera la
            // connexion. Erreur passagère du coffre : on garde la session pour la prochaine fois.
            if (SecureBox.isPermanent(e) || e instanceof org.json.JSONException) prefs(ctx).edit().remove(KEY_SESSION).apply();
            return false;
        }
    }

    static void clear(Context ctx) {
        prefs(ctx).edit().remove(KEY_SESSION).apply();
    }

    /** Qualité utilisée pour ce que lance Android Auto : original, 320, 192 ou 128. */
    static void setStreamQuality(Context ctx, String quality) {
        prefs(ctx).edit().putString(KEY_QUALITY, quality).apply();
    }

    static String streamQuality(Context ctx) {
        return prefs(ctx).getString(KEY_QUALITY, "320");
    }

    /** Langue effective de l'interface (fr, en, es, de, pt ou it), pour les textes du widget et d'Android Auto. */
    static void setLanguage(Context ctx, String language) {
        // Seule une langue connue est enregistrée ; sinon, les textes natifs suivent le téléphone.
        prefs(ctx).edit().putString(KEY_LANGUAGE, Lang.isSupported(language) ? language : "auto").apply();
    }

    /** Fondu entre les titres, en secondes (0 = désactivé), pour la lecture lancée sans l'interface. */
    static void setAhead(Context ctx, boolean on, boolean wifiOnly) {
        prefs(ctx).edit().putBoolean("ahead", on).putBoolean("aheadWifiOnly", wifiOnly).apply();
    }

    static boolean ahead(Context ctx) {
        return prefs(ctx).getBoolean("ahead", true);
    }

    static boolean aheadWifiOnly(Context ctx) {
        return prefs(ctx).getBoolean("aheadWifiOnly", false);
    }

    static void setFadeSeconds(Context ctx, int seconds) {
        prefs(ctx).edit().putInt(KEY_FADE, Math.max(0, Math.min(12, seconds))).apply();
    }

    static int fadeSeconds(Context ctx) {
        return Math.max(0, Math.min(12, prefs(ctx).getInt(KEY_FADE, 0)));
    }

    static String language(Context ctx) {
        return prefs(ctx).getString(KEY_LANGUAGE, "auto");
    }
}
