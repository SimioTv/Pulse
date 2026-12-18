package app.pulse.mobile.bridge;

import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.provider.Settings;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.view.WindowManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Locale;

/**
 * Apparence du téléphone pour le thème Automatique et l'accent « Fond d'écran » (Material You).
 *  - getInfo : mode sombre actif ? couleurs d'accent du fond d'écran (Android 12+) ;
 *  - événement « change » quand le téléphone passe du clair au sombre (ou l'inverse) ;
 *  - setWindowColor : fond de la fenêtre et de la WebView assorti au thème (pas d'éclair sombre en thème clair) ;
 *  - keepScreenOn : garde l'écran allumé tant que Pulse est affiché (mode voiture). Le drapeau ne vaut que pour
 *    la fenêtre de Pulse : il cesse dès que l'app passe en arrière-plan, sans permission ni verrou de veille.
 *  - carFocus : mode voiture, « Ne pas déranger » (mode prioritaire) pour que les notifications des autres
 *    applications ne passent plus par-dessus ; seulement si l'utilisateur a donné l'accès « Ne pas déranger »
 *    à Pulse, seulement si ce mode était désactivé, et remis comme avant à la sortie.
 */
@CapacitorPlugin(name = "PulseSystem")
public class PulseSystemPlugin extends Plugin {

    @PluginMethod
    public void getInfo(PluginCall call) {
        call.resolve(info(getContext().getResources().getConfiguration()));
    }

    @PluginMethod
    public void setWindowColor(PluginCall call) {
        String value = call.getString("color", "");
        int color;
        try {
            // Uniquement « #RRGGBB » : la valeur vient de nos propres jetons de thème.
            if (value == null || !value.matches("#[0-9A-Fa-f]{6}")) throw new IllegalArgumentException();
            color = Color.parseColor(value);
        } catch (IllegalArgumentException e) {
            call.reject("Couleur invalide");
            return;
        }
        final int c = color;
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().getDecorView().setBackgroundColor(c);
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().setBackgroundColor(c);
            }
        });
        call.resolve();
    }

    /**
     * Luminosité de la fenêtre de Pulse seulement (0.01 à 1), ou celle du téléphone si « value » est négatif.
     * Aucun réglage du téléphone n'est modifié ; Android rétablit tout dès que Pulse n'est plus affiché.
     */
    @PluginMethod
    public void setWindowBrightness(PluginCall call) {
        Double v = call.getDouble("value", -1.0);
        final float value = v == null || v < 0
                ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
                : (float) Math.max(0.01, Math.min(1.0, v));
        getActivity().runOnUiThread(() -> {
            WindowManager.LayoutParams lp = getActivity().getWindow().getAttributes();
            lp.screenBrightness = value;
            getActivity().getWindow().setAttributes(lp);
        });
        call.resolve();
    }

    @PluginMethod
    public void keepScreenOn(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        call.resolve();
    }

    private static final String FOCUS_PREFS = "pulse_car_focus";

    /** L'accès « Ne pas déranger » a-t-il été donné à Pulse ? */
    @PluginMethod
    public void focusAccess(PluginCall call) {
        JSObject o = new JSObject();
        o.put("granted", notifications().isNotificationPolicyAccessGranted());
        call.resolve(o);
    }

    /** Ouvre la page d'Android où l'on donne l'accès « Ne pas déranger » (c'est l'utilisateur qui choisit). */
    @PluginMethod
    public void openFocusSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    /**
     * Mode voiture : on → mode prioritaire (si « Ne pas déranger » était désactivé) ; off → remet le mode d'avant,
     * seulement si c'est Pulse qui l'avait changé et que personne n'y a touché depuis.
     */
    @PluginMethod
    public void carFocus(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        NotificationManager nm = notifications();
        JSObject o = new JSObject();
        boolean granted = nm.isNotificationPolicyAccessGranted();
        o.put("granted", granted);
        if (!granted) {
            call.resolve(o);
            return;
        }
        SharedPreferences sp = getContext().getSharedPreferences(FOCUS_PREFS, Context.MODE_PRIVATE);
        int current = nm.getCurrentInterruptionFilter();
        if (on) {
            if (current == NotificationManager.INTERRUPTION_FILTER_ALL && !sp.getBoolean("set", false)) {
                nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY);
                sp.edit().putBoolean("set", true).apply();
            }
        } else if (sp.getBoolean("set", false)) {
            if (current == NotificationManager.INTERRUPTION_FILTER_PRIORITY) {
                nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL);
            }
            sp.edit().remove("set").apply();
        }
        call.resolve(o);
    }

    private NotificationManager notifications() {
        return (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
    }

    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        super.handleOnConfigurationChanged(newConfig);
        notifyListeners("change", info(newConfig));
    }

    private JSObject info(Configuration config) {
        JSObject o = new JSObject();
        o.put("dark", (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Context ctx = getContext();
            // Palette Material You : tons clairs pour le thème sombre, tons soutenus pour le thème clair.
            o.put("accentDark", hex(ctx.getColor(android.R.color.system_accent1_200)));
            o.put("accentLight", hex(ctx.getColor(android.R.color.system_accent1_600)));
        }
        return o;
    }

    private static String hex(int color) {
        return String.format(Locale.ROOT, "#%06X", color & 0xFFFFFF);
    }
}
