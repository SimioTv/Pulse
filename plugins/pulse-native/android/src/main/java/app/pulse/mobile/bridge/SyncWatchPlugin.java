package app.pulse.mobile.bridge;

import android.Manifest;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Pont vers SyncWatch : l'interface active la vérification en arrière-plan quand cet appareil
 * fait partie du profil et que l'utilisateur l'a laissée activée. L'autorisation de notifier
 * (Android 13+) n'est demandée que lorsque l'utilisateur active l'option.
 */
@CapacitorPlugin(
        name = "SyncWatch",
        permissions = {@Permission(strings = {Manifest.permission.POST_NOTIFICATIONS}, alias = "notifications")})
public class SyncWatchPlugin extends Plugin {

    @Override
    public void load() {
        SyncWatch.foreground = true;
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        SyncWatch.foreground = true;
        SyncWatch.clearNotification(getContext());
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        SyncWatch.foreground = false;
    }

    @PluginMethod
    public void configure(PluginCall call) {
        SyncWatch.configure(getContext(), call.getBoolean("enabled", false), call.getString("doc"));
        call.resolve();
    }

    @PluginMethod
    public void canNotify(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", SyncWatch.canNotify(getContext()));
        call.resolve(r);
    }

    @PluginMethod
    public void requestNotify(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                || getPermissionState("notifications") == PermissionState.GRANTED) {
            canNotify(call);
            return;
        }
        requestPermissionForAlias("notifications", call, "onNotifyResult");
    }

    @PermissionCallback
    private void onNotifyResult(PluginCall call) {
        canNotify(call);
    }
}
