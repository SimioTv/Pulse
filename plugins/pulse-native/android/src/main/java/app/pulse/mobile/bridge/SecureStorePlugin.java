package app.pulse.mobile.bridge;

import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Stockage chiffré (AES-256-GCM) dont la clé reste dans l'Android Keystore matériel.
 * Utilisé pour le jeton de session Jellyfin.
 */
@CapacitorPlugin(name = "SecureStore")
public class SecureStorePlugin extends Plugin {

    private static final String PREFS = "pulse_secure_store";

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void set(PluginCall call) {
        String k = call.getString("key");
        String v = call.getString("value");
        if (k == null || v == null) {
            call.reject("Clé ou valeur manquante");
            return;
        }
        try {
            prefs().edit().putString(k, SecureBox.encrypt(v)).apply();
            call.resolve();
        } catch (Exception e) {
            call.reject("Chiffrement impossible : " + e.getMessage());
        }
    }

    @PluginMethod
    public void get(PluginCall call) {
        String k = call.getString("key");
        JSObject ret = new JSObject();
        if (k == null) {
            call.reject("Clé manquante");
            return;
        }
        String packed = prefs().getString(k, null);
        if (packed == null) {
            ret.put("value", (String) null);
            call.resolve(ret);
            return;
        }
        try {
            ret.put("value", SecureBox.decrypt(packed));
        } catch (Exception e) {
            if (!SecureBox.isPermanent(e)) {
                // Passager : on échoue sans rien effacer ; l'interface garde tout en mémoire pour cette fois.
                call.reject("Coffre momentanément indisponible");
                return;
            }
            // Définitivement illisible (ex. restaurée depuis une sauvegarde) : on l'efface.
            prefs().edit().remove(k).apply();
            ret.put("value", (String) null);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String k = call.getString("key");
        if (k != null) prefs().edit().remove(k).apply();
        call.resolve();
    }
}
