package app.pulse.mobile.bridge;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.Nullable;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;

import org.json.JSONObject;

/**
 * Fondu entre les titres (option, désactivée par défaut) : le volume baisse sur les dernières secondes
 * d'un titre puis remonte au début du suivant. Les titres ne se chevauchent pas (un seul lecteur).
 * Jamais entre deux titres consécutifs d'un même album (enchaînements voulus, albums « concept »),
 * ni en répétition d'un titre. Le volume final tient compte de la normalisation.
 * Tourne sur le thread principal, seulement pendant la lecture et quand l'option est active.
 */
final class Fader implements Player.Listener {

    /** Durée du fondu en millisecondes (0 = désactivé). */
    static volatile int fadeMs = 0;

    private static final long TICK_MS = 100;
    private final ExoPlayer exo;
    private final Handler handler = new Handler(Looper.getMainLooper());
    /** Le titre précédent s'est terminé en fondu : le suivant démarre en fondu entrant. */
    private boolean fadeIn = false;
    private boolean fadingOut = false;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            apply();
            if (exo.isPlaying() && fadeMs > 0) handler.postDelayed(this, TICK_MS);
        }
    };

    Fader(ExoPlayer exo) {
        this.exo = exo;
    }

    void release() {
        handler.removeCallbacks(tick);
    }

    /** À appeler quand l'option change. */
    void refresh() {
        handler.removeCallbacks(tick);
        if (fadeMs <= 0) {
            fadeIn = false;
            fadingOut = false;
            PlaybackService.applyNormalization(exo, exo.getCurrentMediaItem());
            return;
        }
        if (exo.isPlaying()) handler.post(tick);
    }

    @Override
    public void onIsPlayingChanged(boolean isPlaying) {
        handler.removeCallbacks(tick);
        if (isPlaying && fadeMs > 0) handler.post(tick);
    }

    @Override
    public void onMediaItemTransition(@Nullable MediaItem item, int reason) {
        // Fondu entrant seulement après une fin de titre naturelle qui s'est faite en fondu.
        fadeIn = reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO && fadingOut;
        fadingOut = false;
        apply();
    }

    private void apply() {
        int fade = fadeMs;
        MediaItem item = exo.getCurrentMediaItem();
        float base = PlaybackService.baseVolume(item);
        if (fade <= 0 || item == null) {
            exo.setVolume(base);
            return;
        }
        long pos = exo.getCurrentPosition();
        long dur = exo.getDuration();
        float factor = 1f;
        if (fadeIn) {
            long half = Math.max(1, fade / 2);
            if (pos < half) factor = Math.min(factor, Math.max(0.05f, pos / (float) half));
            else fadeIn = false;
        }
        if (dur != C.TIME_UNSET && dur > fade * 2L && shouldFadeOut(item)) {
            long remaining = dur - pos;
            if (remaining < fade) {
                fadingOut = true;
                factor = Math.min(factor, Math.max(0f, remaining / (float) fade));
            }
        }
        exo.setVolume(base * factor);
    }

    /** Pas de fondu en répétition d'un titre, en fin de file, ni entre deux titres du même album. */
    private boolean shouldFadeOut(MediaItem item) {
        if (exo.getRepeatMode() == Player.REPEAT_MODE_ONE) return false;
        int next = exo.getNextMediaItemIndex();
        if (next == C.INDEX_UNSET) return false;
        String a = albumOf(item);
        String b = albumOf(exo.getMediaItemAt(next));
        return a == null || !a.equals(b);
    }

    // Petit cache : l'album d'un titre est relu plusieurs fois par seconde pendant un fondu.
    @Nullable private String cachedId;
    @Nullable private String cachedAlbum;
    @Nullable private String cachedId2;
    @Nullable private String cachedAlbum2;

    @Nullable
    private String albumOf(@Nullable MediaItem item) {
        if (item == null) return null;
        if (item.mediaId.equals(cachedId)) return cachedAlbum;
        if (item.mediaId.equals(cachedId2)) return cachedAlbum2;
        String album = parseAlbum(item);
        cachedId2 = cachedId;
        cachedAlbum2 = cachedAlbum;
        cachedId = item.mediaId;
        cachedAlbum = album;
        return album;
    }

    @Nullable
    private static String parseAlbum(MediaItem item) {
        Bundle extras = item.mediaMetadata.extras;
        String json = extras != null ? extras.getString("json") : null;
        if (json == null) return null;
        try {
            String id = new JSONObject(json).optString("albumId", "");
            return id.isEmpty() ? null : id;
        } catch (Exception e) {
            return null;
        }
    }
}
