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
 *
 * Une écoute ne compte qu'une fois le titre vraiment écouté : la moitié, ou 4 minutes, et au moins 30 s
 * (même règle que le récap, voir src/core/listen.ts). Jusque-là, Pulse n'envoie que des « Progress » sans
 * position (Jellyfin ne touche alors à rien) ; le « Playing » qui compte l'écoute part au seuil, et un titre
 * passé avant est clos avec une position nulle, qui ne compte pas non plus.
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
    /** Temps réellement écouté sur ce titre (avance normale, sans les sauts). */
    private long playedMs = 0;
    private boolean counted = false;

    /** Seuil d'une écoute : la moitié ou 4 min, au moins 30 s (le titre entier s'il dure moins). */
    static long thresholdMs(long durationMs) {
        if (durationMs <= 0) return 240_000;
        return Math.max(Math.min(30_000, durationMs * 9 / 10), Math.min(240_000, durationMs / 2));
    }

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (currentId == null) return;
            sample();
            ticks++;
            if (!counted && player.isPlaying() && playedMs >= thresholdMs(player.getDuration())) {
                counted = true;
                post("/Sessions/Playing", currentId, lastPositionMs, false);
            } else if (ticks % PROGRESS_EVERY_TICKS == 0 && player.isPlaying()) {
                progress(false);
            }
            if (player.isPlaying()) handler.postDelayed(this, TICK_MS);
        }
    };

    PlaybackReporter(Player player) {
        this.player = player;
    }

    /** Relève la position et ajoute l'avance normale au temps écouté. */
    private void sample() {
        long pos = Math.max(0, player.getCurrentPosition());
        long delta = pos - lastPositionMs;
        if (delta > 0 && delta < 5_000) playedMs += delta;
        lastPositionMs = pos;
    }

    private void progress(boolean paused) {
        if (counted) post("/Sessions/Playing/Progress", currentId, lastPositionMs, paused);
        else post("/Sessions/Playing/Progress", currentId, -1, paused);
    }

    /** Clôt le titre : une écoute non comptée part avec une position nulle, que Jellyfin ne compte pas. */
    private void close() {
        if (currentId == null) return;
        post("/Sessions/Playing/Stopped", currentId, counted ? lastPositionMs : 0, false);
    }

    @Override
    public void onMediaItemTransition(@Nullable MediaItem mediaItem, int reason) {
        close();
        currentId = mediaItem == null || mediaItem.mediaId.isEmpty() ? null : mediaItem.mediaId;
        lastPositionMs = 0;
        ticks = 0;
        playedMs = 0;
        counted = false;
        String fromItem = mediaItem != null && mediaItem.mediaMetadata.extras != null
                ? mediaItem.mediaMetadata.extras.getString("playSessionId")
                : null;
        // Même identifiant que le flux HLS : Jellyfin arrête le transcodage dès qu'on change de titre.
        playSessionId = fromItem != null ? fromItem : UUID.randomUUID().toString();
        if (currentId != null) {
            post("/Sessions/Playing/Progress", currentId, -1, !player.getPlayWhenReady());
        }
    }

    @Override
    public void onIsPlayingChanged(boolean isPlaying) {
        handler.removeCallbacks(tick);
        if (currentId == null) return;
        sample();
        progress(!isPlaying);
        if (isPlaying) handler.postDelayed(tick, TICK_MS);
    }

    @Override
    public void onPlaybackStateChanged(int playbackState) {
        if (playbackState == Player.STATE_ENDED && currentId != null) {
            sample();
            close();
            currentId = null;
        }
    }

    void release() {
        handler.removeCallbacks(tick);
        close();
        currentId = null;
        io.shutdown();
    }

    /** positionMs négative : envoyé sans position (rien n'est compté ni marqué comme écouté). */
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
                if (positionMs >= 0) body.put("PositionTicks", positionMs * 10_000L);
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
