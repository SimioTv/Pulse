package app.pulse.mobile.bridge;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothA2dp;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothHeadset;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.app.UiModeManager;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.HashSet;
import java.util.Set;

/**
 * Mode voiture : quels appareils Bluetooth appairés existent, lequel est connecté.
 *  - Autorisation « Appareils à proximité » (BLUETOOTH_CONNECT, Android 12+), demandée seulement depuis
 *    le réglage « Appareils de la voiture ». Aucune recherche d'appareils (pas de BLUETOOTH_SCAN), aucune localisation.
 *  - Seuls l'adresse, le nom et le type (audio de voiture ou non) des appareils déjà appairés sont lus.
 *  - Événement « change » quand un appareil se connecte ou se déconnecte (diffusions protégées du système,
 *    récepteur actif seulement tant que l'app tourne).
 *  - Android Auto : « projection » indique si le téléphone affiche sur l'écran de la voiture (état publié par
 *    Android Auto, lu en lecture seule ; sinon le mode voiture du système). Le mode voiture de Pulse reste
 *    alors fermé : l'écran du téléphone ne sert pas.
 */
@CapacitorPlugin(
        name = "PulseCar",
        permissions = {@Permission(strings = {Manifest.permission.BLUETOOTH_CONNECT}, alias = "bluetooth")})
public class PulseCarPlugin extends Plugin {

    private BroadcastReceiver receiver;
    private BroadcastReceiver projectionReceiver;
    private Boolean lastProjection;

    /** État publié par Android Auto (même source que CarConnection d'androidx.car.app). */
    private static final Uri CAR_CONNECTION = new Uri.Builder().scheme("content").authority("androidx.car.app.connection").build();
    private static final String CAR_CONNECTION_STATE = "CarConnectionState";
    private static final String CAR_CONNECTION_UPDATED = "androidx.car.app.connection.action.CAR_CONNECTION_UPDATED";
    private static final int CONNECTION_TYPE_PROJECTION = 2;

    @Override
    public void load() {
        if (hasAccess()) listen();
        listenProjection();
    }

    @Override
    protected void handleOnDestroy() {
        stopListening();
        if (projectionReceiver != null) {
            try {
                getContext().unregisterReceiver(projectionReceiver);
            } catch (IllegalArgumentException ignored) {
            }
            projectionReceiver = null;
        }
        super.handleOnDestroy();
    }

    private boolean hasAccess() {
        // Avant Android 12, la permission BLUETOOTH (déclarée dans le manifeste) suffit.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_CONNECT)
                == PackageManager.PERMISSION_GRANTED;
    }

    private BluetoothAdapter adapter() {
        BluetoothManager m = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return m != null ? m.getAdapter() : null;
    }

    @PluginMethod
    public void access(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", hasAccess());
        call.resolve(r);
    }

    @PluginMethod
    public void requestAccess(PluginCall call) {
        if (hasAccess() || getPermissionState("bluetooth") == PermissionState.GRANTED) {
            listen();
            access(call);
            return;
        }
        requestPermissionForAlias("bluetooth", call, "onAccessResult");
    }

    @PermissionCallback
    private void onAccessResult(PluginCall call) {
        if (hasAccess()) listen();
        access(call);
    }

    /** Appareils appairés : identifiant (adresse), nom, et s'ils se présentent comme audio de voiture. */
    @SuppressLint("MissingPermission")
    @PluginMethod
    public void devices(PluginCall call) {
        JSArray arr = new JSArray();
        BluetoothAdapter a = adapter();
        if (!hasAccess() || a == null) {
            JSObject r = new JSObject();
            r.put("devices", arr);
            call.resolve(r);
            return;
        }
        try {
            for (BluetoothDevice d : a.getBondedDevices()) {
                JSObject o = new JSObject();
                o.put("id", d.getAddress());
                String name = d.getName();
                o.put("name", name != null ? name : d.getAddress());
                o.put("car", isCarAudio(d));
                arr.put(o);
            }
        } catch (SecurityException ignored) {
            // autorisation retirée entre-temps
        }
        JSObject r = new JSObject();
        r.put("devices", arr);
        call.resolve(r);
    }

    /** Android Auto affiche-t-il sur l'écran de la voiture en ce moment ? */
    @PluginMethod
    public void projection(PluginCall call) {
        JSObject r = new JSObject();
        r.put("active", projectionActive());
        call.resolve(r);
    }

    private boolean projectionActive() {
        try (Cursor c = getContext().getContentResolver().query(CAR_CONNECTION, new String[] {CAR_CONNECTION_STATE}, null, null, null)) {
            if (c != null && c.moveToNext()) {
                int i = c.getColumnIndex(CAR_CONNECTION_STATE);
                if (i >= 0 && c.getInt(i) == CONNECTION_TYPE_PROJECTION) return true;
            }
        } catch (Exception ignored) {
            // Android Auto absent ou ancien : on se rabat sur le mode voiture du système.
        }
        UiModeManager u = (UiModeManager) getContext().getSystemService(Context.UI_MODE_SERVICE);
        return u != null && u.getCurrentModeType() == Configuration.UI_MODE_TYPE_CAR;
    }

    private synchronized void listenProjection() {
        if (projectionReceiver != null) return;
        projectionReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context ctx, Intent intent) {
                // L'intention ne sert que de signal : l'état est toujours relu à la source.
                boolean on = projectionActive();
                if (lastProjection != null && lastProjection == on) return;
                lastProjection = on;
                JSObject o = new JSObject();
                o.put("active", on);
                notifyListeners("projection", o);
            }
        };
        IntentFilter f = new IntentFilter();
        f.addAction(UiModeManager.ACTION_ENTER_CAR_MODE);
        f.addAction(UiModeManager.ACTION_EXIT_CAR_MODE);
        f.addAction(CAR_CONNECTION_UPDATED);
        // Exporté : la mise à jour vient de l'app Android Auto. Une diffusion imitée ne ferait que déclencher
        // une relecture de l'état réel, sans autre effet.
        ContextCompat.registerReceiver(getContext(), projectionReceiver, f, ContextCompat.RECEIVER_EXPORTED);
    }

    /** Appareils audio connectés en ce moment (A2DP et mains libres). */
    @SuppressLint("MissingPermission")
    @PluginMethod
    public void connected(PluginCall call) {
        BluetoothAdapter a = adapter();
        if (!hasAccess() || a == null || !a.isEnabled()) {
            resolveIds(call, new HashSet<>());
            return;
        }
        final Set<String> ids = new HashSet<>();
        final int[] pending = {2};
        BluetoothProfile.ServiceListener listener = new BluetoothProfile.ServiceListener() {
            @Override
            public void onServiceConnected(int profile, BluetoothProfile proxy) {
                try {
                    for (BluetoothDevice d : proxy.getConnectedDevices()) ids.add(d.getAddress());
                } catch (SecurityException ignored) {
                }
                a.closeProfileProxy(profile, proxy);
                done();
            }

            @Override
            public void onServiceDisconnected(int profile) {}

            private void done() {
                synchronized (pending) {
                    if (--pending[0] == 0) resolveIds(call, ids);
                }
            }
        };
        boolean a2dp = a.getProfileProxy(getContext(), listener, BluetoothProfile.A2DP);
        boolean headset = a.getProfileProxy(getContext(), listener, BluetoothProfile.HEADSET);
        synchronized (pending) {
            pending[0] -= (a2dp ? 0 : 1) + (headset ? 0 : 1);
            if (pending[0] == 0) resolveIds(call, ids);
        }
    }

    private static void resolveIds(PluginCall call, Set<String> ids) {
        JSArray arr = new JSArray();
        for (String id : ids) arr.put(id);
        JSObject r = new JSObject();
        r.put("ids", arr);
        call.resolve(r);
    }

    @SuppressLint("MissingPermission")
    private static boolean isCarAudio(BluetoothDevice d) {
        try {
            BluetoothClass c = d.getBluetoothClass();
            if (c == null) return false;
            int dc = c.getDeviceClass();
            return dc == BluetoothClass.Device.AUDIO_VIDEO_CAR_AUDIO || dc == BluetoothClass.Device.AUDIO_VIDEO_HANDSFREE;
        } catch (SecurityException e) {
            return false;
        }
    }

    private synchronized void listen() {
        if (receiver != null) return;
        receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context ctx, Intent intent) {
                BluetoothDevice d = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                if (d == null) return;
                Boolean on = null;
                String action = intent.getAction();
                if (BluetoothDevice.ACTION_ACL_DISCONNECTED.equals(action)) on = false;
                else if (BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED.equals(action)
                        || BluetoothHeadset.ACTION_CONNECTION_STATE_CHANGED.equals(action)) {
                    int s = intent.getIntExtra(BluetoothProfile.EXTRA_STATE, -1);
                    if (s == BluetoothProfile.STATE_CONNECTED) on = true;
                    else if (s == BluetoothProfile.STATE_DISCONNECTED) on = false;
                }
                if (on == null) return;
                JSObject o = new JSObject();
                o.put("id", d.getAddress());
                o.put("connected", on);
                notifyListeners("change", o);
            }
        };
        IntentFilter f = new IntentFilter();
        f.addAction(BluetoothDevice.ACTION_ACL_DISCONNECTED);
        f.addAction(BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED);
        f.addAction(BluetoothHeadset.ACTION_CONNECTION_STATE_CHANGED);
        // Ces diffusions viennent du module Bluetooth du système, qui tourne sous son propre identifiant :
        // un récepteur « non exporté » ne les reçoit pas sur les Android récents. Elles sont protégées
        // (seul le système peut les envoyer, une autre app ne peut pas les imiter) ; l'adresse reçue n'est
        // de toute façon comparée qu'aux appareils choisis dans les réglages.
        ContextCompat.registerReceiver(getContext(), receiver, f, ContextCompat.RECEIVER_EXPORTED);
    }

    private synchronized void stopListening() {
        if (receiver == null) return;
        try {
            getContext().unregisterReceiver(receiver);
        } catch (IllegalArgumentException ignored) {
        }
        receiver = null;
    }
}
