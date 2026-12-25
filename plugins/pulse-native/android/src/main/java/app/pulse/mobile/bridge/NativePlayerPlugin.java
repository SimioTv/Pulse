package app.pulse.mobile.bridge;

import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.media.audiofx.AudioEffect;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.common.util.concurrent.ListenableFuture;
import com.google.common.util.concurrent.MoreExecutors;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Pont entre l'interface (JavaScript) et le service de lecture natif.
 * Toutes les commandes passent par un MediaController sur le thread principal.
 */
@OptIn(markerClass = UnstableApi.class)
@CapacitorPlugin(name = "NativePlayer")
public class NativePlayerPlugin extends Plugin {

    private interface Action {
        void run(MediaController c) throws Exception;
    }

    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<Runnable> pending = new ArrayList<>();
    @Nullable private ListenableFuture<MediaController> future;
    @Nullable private MediaController controller;

    private final Player.Listener listener = new Player.Listener() {
        @Override
        public void onEvents(@NonNull Player player, @NonNull Player.Events events) {
            emitState();
            main.removeCallbacks(ticker);
            if (player.isPlaying()) main.postDelayed(ticker, tickMs());
        }
    };

    /**
     * Pulse affiché : position deux fois par seconde (barre de progression). En arrière-plan ou écran éteint,
     * personne ne la regarde : une fois toutes les 5 s suffit (lecture continue, journal d'écoute), et le
     * processeur se réveille dix fois moins.
     */
    private volatile boolean visible = true;

    private long tickMs() {
        return visible ? 500 : 5_000;
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        visible = true;
        main.removeCallbacks(ticker);
        main.post(ticker);
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        visible = false;
    }

    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            MediaController c = controller;
            if (c == null || !c.isConnected()) return;
            emitState();
            if (c.isPlaying()) main.postDelayed(this, tickMs());
        }
    };

    @Override
    public void load() {
        main.post(this::connect);
    }

    @Override
    protected void handleOnDestroy() {
        main.removeCallbacks(ticker);
        main.post(() -> {
            if (controller != null) {
                controller.removeListener(listener);
                controller.release();
                controller = null;
            }
            if (future != null) {
                MediaController.releaseFuture(future);
                future = null;
            }
        });
        super.handleOnDestroy();
    }

    /* ---------------------------------------------------------------- connexion */

    private void connect() {
        if (future != null) return;
        SessionToken token = new SessionToken(
                getContext(), new ComponentName(getContext(), PlaybackService.class));
        final ListenableFuture<MediaController> f =
                new MediaController.Builder(getContext(), token)
                        .setApplicationLooper(Looper.getMainLooper())
                        .buildAsync();
        future = f;
        f.addListener(() -> {
            try {
                MediaController c = f.get();
                controller = c;
                c.addListener(listener);
                List<Runnable> toRun = new ArrayList<>(pending);
                pending.clear();
                for (Runnable r : toRun) r.run();
                emitState();
                if (c.isPlaying()) main.postDelayed(ticker, tickMs());
            } catch (Exception e) {
                future = null;
                controller = null;
                List<Runnable> toRun = new ArrayList<>(pending);
                pending.clear();
                for (Runnable r : toRun) r.run(); // elles échoueront proprement
            }
        }, MoreExecutors.directExecutor());
    }

    private void withController(PluginCall call, Action action) {
        main.post(() -> {
            MediaController c = controller;
            if (c != null && !c.isConnected()) {
                c.release();
                controller = null;
                future = null;
                c = null;
            }
            if (c == null) {
                pending.add(() -> {
                    MediaController ready = controller;
                    if (ready == null) {
                        call.reject("Service de lecture indisponible");
                    } else {
                        execute(call, ready, action);
                    }
                });
                connect();
                return;
            }
            execute(call, c, action);
        });
    }

    private void execute(PluginCall call, MediaController c, Action action) {
        try {
            action.run(c);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
        }
    }

    /* ---------------------------------------------------------------- méthodes */

    @PluginMethod
    public void configure(PluginCall call) {
        String server = call.getString("serverUrl");
        String header = call.getString("authHeader");
        String userId = call.getString("userId");
        String deviceId = call.getString("deviceId");
        if (server == null || header == null) {
            AuthConfig.clear();
            NativeSession.clear(getContext());
            call.resolve();
            return;
        }
        try {
            AuthConfig.set(server, header, userId, deviceId);
            // Conservée (chiffrée) pour Android Auto et le widget quand l'interface est fermée.
            NativeSession.save(getContext());
            call.resolve();
        } catch (IllegalArgumentException e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void setQueue(PluginCall call) {
        final List<MediaItem> items;
        try {
            items = parseItems(call.getArray("items"));
        } catch (JSONException e) {
            call.reject("File de lecture invalide");
            return;
        }
        final int startIndex = Math.max(0, call.getInt("startIndex", 0));
        final long startPos = longArg(call, "startPositionMs", 0L);
        final boolean play = call.getBoolean("play", true);
        withController(call, c -> {
            if (items.isEmpty()) {
                c.stop();
                c.clearMediaItems();
                return;
            }
            c.setMediaItems(items, Math.min(startIndex, items.size() - 1), startPos);
            c.prepare();
            if (play) c.play();
        });
    }

    @PluginMethod
    public void addItems(PluginCall call) {
        final List<MediaItem> items;
        try {
            items = parseItems(call.getArray("items"));
        } catch (JSONException e) {
            call.reject("Titres invalides");
            return;
        }
        final Integer index = call.getInt("index");
        withController(call, c -> {
            boolean wasEmpty = c.getMediaItemCount() == 0;
            if (index == null || index >= c.getMediaItemCount()) {
                c.addMediaItems(items);
            } else {
                c.addMediaItems(Math.max(0, index), items);
            }
            if (wasEmpty) {
                c.prepare();
                c.play();
            }
        });
    }

    /** Remplace tout sauf le titre en cours (utilisé pour le mode aléatoire). */
    @PluginMethod
    public void replaceAround(PluginCall call) {
        final List<MediaItem> before;
        final List<MediaItem> after;
        try {
            before = parseItems(call.getArray("before"));
            after = parseItems(call.getArray("after"));
        } catch (JSONException e) {
            call.reject("Titres invalides");
            return;
        }
        withController(call, c -> {
            int count = c.getMediaItemCount();
            if (count == 0) return;
            int cur = c.getCurrentMediaItemIndex();
            if (cur + 1 < count) c.removeMediaItems(cur + 1, count);
            if (cur > 0) c.removeMediaItems(0, cur);
            if (!before.isEmpty()) c.addMediaItems(0, before);
            if (!after.isEmpty()) c.addMediaItems(after);
        });
    }

    @PluginMethod
    public void removeItem(PluginCall call) {
        final int index = call.getInt("index", -1);
        withController(call, c -> {
            if (index >= 0 && index < c.getMediaItemCount()) c.removeMediaItem(index);
        });
    }

    @PluginMethod
    public void moveItem(PluginCall call) {
        final int from = call.getInt("from", -1);
        final int to = call.getInt("to", -1);
        withController(call, c -> {
            int n = c.getMediaItemCount();
            if (from >= 0 && from < n && to >= 0 && to < n) c.moveMediaItem(from, to);
        });
    }

    @PluginMethod
    public void play(PluginCall call) {
        withController(call, c -> {
            if (c.getPlaybackState() == Player.STATE_IDLE) c.prepare();
            if (c.getPlaybackState() == Player.STATE_ENDED) c.seekToDefaultPosition(0);
            c.play();
        });
    }

    @PluginMethod
    public void pause(PluginCall call) {
        withController(call, Player::pause);
    }

    @PluginMethod
    public void next(PluginCall call) {
        withController(call, c -> {
            if (c.hasNextMediaItem()) c.seekToNextMediaItem();
        });
    }

    @PluginMethod
    public void previous(PluginCall call) {
        withController(call, Player::seekToPrevious);
    }

    /**
     * PluginCall.getLong() only returns values already boxed as Long; a JS number such as
     * 93000 is parsed as Integer and silently fell back to the default (seek → 0).
     */
    private static long longArg(PluginCall call, String name, long fallback) {
        return call.getData().optLong(name, fallback);
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        final long pos = longArg(call, "positionMs", 0L);
        withController(call, c -> c.seekTo(Math.max(0, pos)));
    }

    @PluginMethod
    public void skipTo(PluginCall call) {
        final int index = call.getInt("index", 0);
        // play = false : on change de titre sans lancer la lecture (la pause est conservée).
        final boolean play = Boolean.TRUE.equals(call.getBoolean("play", true));
        withController(call, c -> {
            if (index >= 0 && index < c.getMediaItemCount()) {
                c.seekToDefaultPosition(index);
                if (c.getPlaybackState() == Player.STATE_IDLE) c.prepare();
                if (play) c.play();
            }
        });
    }

    @PluginMethod
    public void setRepeatMode(PluginCall call) {
        final String mode = call.getString("mode", "off");
        withController(call, c -> {
            int m = Player.REPEAT_MODE_OFF;
            if ("all".equals(mode)) m = Player.REPEAT_MODE_ALL;
            else if ("one".equals(mode)) m = Player.REPEAT_MODE_ONE;
            c.setRepeatMode(m);
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        withController(call, c -> {
            c.stop();
            c.clearMediaItems();
        });
    }

    @PluginMethod
    public void setOptions(PluginCall call) {
        final Boolean normalize = call.getBoolean("normalize");
        final Integer fadeSeconds = call.getInt("fadeSeconds");
        final String streamQuality = call.getString("streamQuality");
        final String language = call.getString("language");
        final Boolean ahead = call.getBoolean("ahead");
        final Boolean aheadWifiOnly = call.getBoolean("aheadWifiOnly");
        if (ahead != null || aheadWifiOnly != null) {
            boolean on = ahead != null ? ahead : AheadLoadControl.enabled;
            boolean wifi = aheadWifiOnly != null ? aheadWifiOnly : AheadLoadControl.wifiOnly;
            AheadLoadControl.enabled = on;
            AheadLoadControl.wifiOnly = wifi;
            NativeSession.setAhead(getContext(), on, wifi);
        }
        if (streamQuality != null) NativeSession.setStreamQuality(getContext(), streamQuality);
        if (language != null) {
            NativeSession.setLanguage(getContext(), language);
            main.post(() -> WidgetHub.renderAll(getContext().getApplicationContext()));
        }
        main.post(() -> {
            if (normalize != null) {
                PlaybackService.normalize = normalize;
                ExoPlayer p = PlaybackService.current;
                if (p != null) PlaybackService.applyNormalization(p, p.getCurrentMediaItem());
            }
            if (fadeSeconds != null) {
                NativeSession.setFadeSeconds(getContext(), fadeSeconds);
                // Bornée : 0 (désactivé) à 12 secondes.
                Fader.fadeMs = Math.max(0, Math.min(12, fadeSeconds)) * 1000;
                if (PlaybackService.fader != null) PlaybackService.fader.refresh();
            }
            call.resolve();
        });
    }

    /** minutes > 0 : arrêt après ce délai (finishTrack : en laissant finir le titre) ; endOfTrack : à la fin du titre ; sinon annule. */
    @PluginMethod
    public void setSleepTimer(PluginCall call) {
        final double minutes = call.getDouble("minutes", 0.0);
        final boolean endOfTrack = call.getBoolean("endOfTrack", false);
        final boolean finishTrack = call.getBoolean("finishTrack", false);
        main.post(() -> {
            if (endOfTrack) SleepTimer.startEndOfTrack();
            else if (minutes > 0) SleepTimer.start((long) (minutes * 60_000), finishTrack);
            else SleepTimer.cancel();
            emitState();
            call.resolve();
        });
    }

    /** Ouvre l'égaliseur du système (Samsung : « Qualité du son et effets »). */
    @PluginMethod
    public void openEqualizer(PluginCall call) {
        main.post(() -> {
            ExoPlayer p = PlaybackService.current;
            Intent intent = new Intent(AudioEffect.ACTION_DISPLAY_AUDIO_EFFECT_CONTROL_PANEL);
            intent.putExtra(AudioEffect.EXTRA_AUDIO_SESSION, p != null ? p.getAudioSessionId() : 0);
            intent.putExtra(AudioEffect.EXTRA_PACKAGE_NAME, getContext().getPackageName());
            intent.putExtra(AudioEffect.EXTRA_CONTENT_TYPE, AudioEffect.CONTENT_TYPE_MUSIC);
            try {
                if (getActivity() == null) throw new ActivityNotFoundException();
                getActivity().startActivity(intent);
                call.resolve();
            } catch (ActivityNotFoundException e) {
                call.reject("Aucun égaliseur disponible sur cet appareil");
            }
        });
    }

    @PluginMethod
    public void getState(PluginCall call) {
        main.post(() -> {
            MediaController c = controller;
            if (c == null || !c.isConnected()) {
                pending.add(() -> {
                    MediaController ready = controller;
                    if (ready == null) {
                        JSObject empty = new JSObject();
                        empty.put("items", new JSArray());
                        empty.put("index", -1);
                        call.resolve(empty);
                    } else {
                        call.resolve(fullState(ready));
                    }
                });
                connect();
                return;
            }
            call.resolve(fullState(c));
        });
    }

    /* ---------------------------------------------------------------- état */

    private JSObject baseState(MediaController c) {
        JSObject s = new JSObject();
        int state = c.getPlaybackState();
        long duration = c.getDuration();
        MediaItem cur = c.getCurrentMediaItem();
        s.put("isPlaying", c.isPlaying());
        s.put("playWhenReady", c.getPlayWhenReady());
        s.put("buffering", state == Player.STATE_BUFFERING);
        s.put("ended", state == Player.STATE_ENDED);
        s.put("index", c.getMediaItemCount() == 0 ? -1 : c.getCurrentMediaItemIndex());
        s.put("mediaId", cur != null ? cur.mediaId : null);
        s.put("count", c.getMediaItemCount());
        s.put("positionMs", Math.max(0, c.getCurrentPosition()));
        s.put("bufferedMs", Math.max(0, c.getBufferedPosition()));
        s.put("durationMs", duration == C.TIME_UNSET ? 0 : duration);
        String repeat = "off";
        if (c.getRepeatMode() == Player.REPEAT_MODE_ALL) repeat = "all";
        else if (c.getRepeatMode() == Player.REPEAT_MODE_ONE) repeat = "one";
        s.put("repeat", repeat);
        if (c.getPlayerError() != null) s.put("error", c.getPlayerError().getMessage());
        s.put("sleepRemainingMs", SleepTimer.remainingMs());
        s.put("sleepEndOfTrack", SleepTimer.isEndOfTrack());
        return s;
    }

    private JSObject fullState(MediaController c) {
        JSObject s = baseState(c);
        JSArray arr = new JSArray();
        for (int i = 0; i < c.getMediaItemCount(); i++) {
            MediaItem item = c.getMediaItemAt(i);
            Bundle extras = item.mediaMetadata.extras;
            String json = extras != null ? extras.getString("json") : null;
            if (json != null) {
                try {
                    arr.put(new JSONObject(json));
                    continue;
                } catch (JSONException ignored) {
                }
            }
            JSObject o = new JSObject();
            o.put("id", item.mediaId);
            o.put("title", item.mediaMetadata.title != null ? item.mediaMetadata.title.toString() : "");
            arr.put(o);
        }
        s.put("items", arr);
        return s;
    }

    private void emitState() {
        MediaController c = controller;
        if (c == null || !c.isConnected()) return;
        notifyListeners("state", baseState(c));
    }

    /* ---------------------------------------------------------------- conversion */

    private static List<MediaItem> parseItems(@Nullable JSArray array) throws JSONException {
        List<MediaItem> out = new ArrayList<>();
        if (array == null) return out;
        for (int i = 0; i < array.length(); i++) {
            out.add(toMediaItem(array.getJSONObject(i)));
        }
        return out;
    }

    /** Élément de file (format de l'interface) → MediaItem. Aussi utilisé par Android Auto. */
    static MediaItem toMediaItem(JSONObject o) throws JSONException {
        String id = o.getString("id");
        String url = o.getString("url");
        Uri uri = Uri.parse(url);
        if (!"https".equalsIgnoreCase(uri.getScheme())) {
            throw new JSONException("URL non HTTPS");
        }
        JSONObject track = o.optJSONObject("track");
        Bundle extras = new Bundle();
        if (track != null) extras.putString("json", track.toString());
        String cacheKey = o.optString("cacheKey", "");
        if (!cacheKey.isEmpty()) extras.putString("cacheKey", cacheKey);
        String mimeType = o.optString("mimeType", "");
        if (!mimeType.isEmpty()) extras.putString("mimeType", mimeType);
        String playSessionId = o.optString("playSessionId", "");
        if (!playSessionId.isEmpty()) extras.putString("playSessionId", playSessionId);
        if (o.has("gainDb") && !o.isNull("gainDb")) extras.putDouble("gainDb", o.getDouble("gainDb"));

        MediaMetadata.Builder md = new MediaMetadata.Builder()
                .setTitle(o.optString("title", ""))
                .setArtist(o.optString("artist", ""))
                .setAlbumTitle(o.optString("album", ""))
                .setAlbumArtist(o.optString("albumArtist", o.optString("artist", "")))
                .setIsPlayable(true)
                .setIsBrowsable(false)
                .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
                .setExtras(extras);
        String art = o.optString("artworkUrl", "");
        // Pochettes en HTTPS uniquement (comme l'audio).
        if (!art.isEmpty() && art.regionMatches(true, 0, "https://", 0, 8)) md.setArtworkUri(Uri.parse(art));

        MediaItem.Builder builder = new MediaItem.Builder();
        if (!cacheKey.isEmpty()) builder.setCustomCacheKey(cacheKey);
        if (!mimeType.isEmpty()) builder.setMimeType(mimeType);
        return builder
                .setMediaId(id)
                .setUri(uri)
                .setRequestMetadata(new MediaItem.RequestMetadata.Builder().setMediaUri(uri).build())
                .setMediaMetadata(md.build())
                .build();
    }
}
