package app.pulse.mobile.bridge;

import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import androidx.annotation.Nullable;
import androidx.media3.common.MediaItem;
import androidx.media3.common.Player;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Signale la lecture au serveur Jellyfin (titres « en cours », progression, nombre d'écoutes).
 * Tourne côté natif pour rester fiable même écran éteint.
 */
final class PlaybackReporter implements Player.Listener {

    private static final String TAG = "PulseReporter";
    private static final long TICK_MS = 1_000;
    private static final int PROGRESS_EVERY_TICKS = 10;

    private final Player player;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    @Nullable private String currentId;
    private String playSessionId = UUID.randomUUID().toString();
    private long lastPositionMs = 0;
    private int ticks = 0;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (currentId == null) return;
            lastPositionMs = Math.max(0, player.getCurrentPosition());
            ticks++;
            if (ticks % PROGRESS_EVERY_TICKS == 0 && player.isPlaying()) {
                post("/Sessions/Playing/Progress", currentId, lastPositionMs, false);
            }
            if (player.isPlaying()) handler.postDelayed(this, TICK_MS);
        }
    };

    PlaybackReporter(Player player) {
        this.player = player;
    }

    @Override
    public void onMediaItemTransition(@Nullable MediaItem mediaItem, int reason) {
        if (currentId != null) {
            post("/Sessions/Playing/Stopped", currentId, lastPositionMs, false);
        }
        currentId = mediaItem == null || mediaItem.mediaId.isEmpty() ? null : mediaItem.mediaId;
        lastPositionMs = 0;
        ticks = 0;
        String fromItem = mediaItem != null && mediaItem.mediaMetadata.extras != null
                ? mediaItem.mediaMetadata.extras.getString("playSessionId")
                : null;
        // Même identifiant que le flux HLS : Jellyfin arrête le transcodage dès qu'on change de titre.
        playSessionId = fromItem != null ? fromItem : UUID.randomUUID().toString();
        if (currentId != null) {
            post("/Sessions/Playing", currentId, 0, !player.getPlayWhenReady());
        }
    }

    @Override
    public void onIsPlayingChanged(boolean isPlaying) {
        handler.removeCallbacks(tick);
        if (currentId == null) return;
        lastPositionMs = Math.max(0, player.getCurrentPosition());
        post("/Sessions/Playing/Progress", currentId, lastPositionMs, !isPlaying);
        if (isPlaying) handler.postDelayed(tick, TICK_MS);
    }

    @Override
    public void onPlaybackStateChanged(int playbackState) {
        if (playbackState == Player.STATE_ENDED && currentId != null) {
            post("/Sessions/Playing/Stopped", currentId, lastPositionMs, false);
            currentId = null;
        }
    }

    void release() {
        handler.removeCallbacks(tick);
        if (currentId != null) {
            post("/Sessions/Playing/Stopped", currentId, lastPositionMs, false);
            currentId = null;
        }
        io.shutdown();
    }

    private void post(String path, String itemId, long positionMs, boolean paused) {
        final String server = AuthConfig.serverUrl();
        final String auth = AuthConfig.authHeader();
        if (server == null || auth == null || io.isShutdown()) return;
        final String session = playSessionId;
        io.execute(() -> {
            HttpURLConnection conn = null;
            try {
                JSONObject body = new JSONObject();
                body.put("ItemId", itemId);
                body.put("PositionTicks", positionMs * 10_000L);
                body.put("IsPaused", paused);
                body.put("CanSeek", true);
                body.put("PlayMethod", "DirectStream");
                body.put("PlaySessionId", session);
                byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);

                conn = (HttpURLConnection) new URL(server + path).openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(10_000);
                conn.setReadTimeout(10_000);
                conn.setDoOutput(true);
                conn.setInstanceFollowRedirects(false);
                conn.setRequestProperty("Authorization", auth);
                conn.setRequestProperty("Content-Type", "application/json");
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(bytes);
                }
                int code = conn.getResponseCode();
                if (code >= 400) Log.w(TAG, path + " -> HTTP " + code);
            } catch (Exception e) {
                Log.w(TAG, "Signalement impossible : " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }
}
