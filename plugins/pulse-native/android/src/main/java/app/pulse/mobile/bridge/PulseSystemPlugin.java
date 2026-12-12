package app.pulse.mobile.bridge;

import android.content.Context;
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
 * Lecture seule des réglages du téléphone : aucune permission nécessaire.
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
