package app.pulse.mobile.bridge;

import android.net.Uri;
import android.os.Handler;
import android.os.StatFs;
import android.os.Looper;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.offline.Download;
import androidx.media3.exoplayer.offline.DownloadCursor;
import androidx.media3.exoplayer.offline.DownloadManager;
import androidx.media3.exoplayer.offline.DownloadRequest;
import androidx.media3.exoplayer.offline.DownloadService;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;

/** Téléchargements hors ligne (Media3 DownloadManager), stockés dans l'espace privé de l'app. */
@OptIn(markerClass = UnstableApi.class)
@CapacitorPlugin(name = "Downloads")
public class DownloadsPlugin extends Plugin {

    private final Handler main = new Handler(Looper.getMainLooper());

    private final DownloadManager.Listener listener = new DownloadManager.Listener() {
        @Override
        public void onDownloadChanged(
                @NonNull DownloadManager manager, @NonNull Download download, @Nullable Exception finalException) {
            notifyListeners("download", toJs(download));
        }

        @Override
        public void onDownloadRemoved(@NonNull DownloadManager manager, @NonNull Download download) {
            JSObject o = new JSObject();
            o.put("id", download.request.id);
            o.put("state", "removed");
            notifyListeners("download", o);
        }
    };

    @Override
    public void load() {
        main.post(() -> DownloadUtil.manager(getContext()).addListener(listener));
    }

    @Override
    protected void handleOnDestroy() {
        main.post(() -> DownloadUtil.manager(getContext()).removeListener(listener));
        super.handleOnDestroy();
    }

    @PluginMethod
    public void add(PluginCall call) {
        final JSArray items = call.getArray("items");
        if (items == null) {
            call.reject("Aucun titre");
            return;
        }
        main.post(() -> {
            try {
                DownloadUtil.manager(getContext());
                for (int i = 0; i < items.length(); i++) {
                    JSONObject o = items.getJSONObject(i);
                    String id = o.getString("id");
                    Uri uri = Uri.parse(o.getString("url"));
                    if (!"https".equalsIgnoreCase(uri.getScheme())) {
                        throw new JSONException("URL non HTTPS");
                    }
                    String data = o.optString("data", "");
                    DownloadRequest request = new DownloadRequest.Builder(id, uri)
                            .setCustomCacheKey(DownloadUtil.KEY_PREFIX + id)
                            .setData(data.getBytes(StandardCharsets.UTF_8))
                            .build();
                    DownloadService.sendAddDownload(
                            getContext(), PulseDownloadService.class, request, /* foreground= */ false);
                }
                call.resolve();
            } catch (Exception e) {
                call.reject("Téléchargement impossible : " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void remove(PluginCall call) {
        final JSArray ids = call.getArray("ids");
        main.post(() -> {
            try {
                if (ids != null) {
                    // Suppression immédiate, même sans réseau (voir DownloadUtil.prepareRemoval).
                    DownloadUtil.prepareRemoval(getContext());
                    DownloadManager manager = DownloadUtil.manager(getContext());
                    for (int i = 0; i < ids.length(); i++) {
                        manager.removeDownload(ids.getString(i));
                    }
                }
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void removeAll(PluginCall call) {
        main.post(() -> {
            DownloadUtil.prepareRemoval(getContext());
            DownloadUtil.manager(getContext()).removeAllDownloads();
            call.resolve();
        });
    }

    @PluginMethod
    public void setWifiOnly(PluginCall call) {
        final boolean value = call.getBoolean("value", true);
        main.post(() -> {
            DownloadUtil.manager(getContext());
            DownloadUtil.setWifiOnly(value);
            call.resolve();
        });
    }

    @PluginMethod
    public void list(PluginCall call) {
        main.post(() -> {
            JSArray arr = new JSArray();
            DownloadManager manager = DownloadUtil.manager(getContext());
            try (DownloadCursor cursor = manager.getDownloadIndex().getDownloads()) {
                while (cursor.moveToNext()) {
                    arr.put(toJs(cursor.getDownload()));
                }
            } catch (Exception e) {
                call.reject("Lecture des téléchargements impossible : " + e.getMessage());
                return;
            }
            JSObject ret = new JSObject();
            ret.put("items", arr);
            ret.put("bytes", DownloadUtil.cache(getContext()).getCacheSpace());
            ret.put("waitingForWifi", manager.getNotMetRequirements() != 0);
            try {
                StatFs fs = new StatFs(getContext().getFilesDir().getAbsolutePath());
                ret.put("freeBytes", fs.getAvailableBytes());
                ret.put("totalBytes", fs.getTotalBytes());
            } catch (Exception ignored) {
            }
            call.resolve(ret);
        });
    }

    private static JSObject toJs(Download d) {
        JSObject o = new JSObject();
        o.put("id", d.request.id);
        String state;
        switch (d.state) {
            case Download.STATE_COMPLETED: state = "done"; break;
            case Download.STATE_DOWNLOADING: state = "downloading"; break;
            case Download.STATE_FAILED: state = "failed"; break;
            case Download.STATE_REMOVING: state = "removing"; break;
            case Download.STATE_STOPPED: state = "paused"; break;
            default: state = "queued"; break;
        }
        o.put("state", state);
        float pct = d.getPercentDownloaded();
        o.put("percent", pct < 0 ? 0 : pct);
        o.put("bytes", d.getBytesDownloaded());
        return o;
    }
}
