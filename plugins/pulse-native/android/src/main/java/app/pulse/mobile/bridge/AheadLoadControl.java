package app.pulse.mobile.bridge;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;

import androidx.annotation.OptIn;
import androidx.media3.common.Timeline;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.LoadControl;
import androidx.media3.exoplayer.analytics.PlayerId;
import androidx.media3.exoplayer.source.MediaSource.MediaPeriodId;
import androidx.media3.exoplayer.source.TrackGroupArray;
import androidx.media3.exoplayer.trackselection.ExoTrackSelection;
import androidx.media3.exoplayer.upstream.Allocator;

/**
 * Lecture d'avance contre les petites coupures de réseau : le lecteur charge en mémoire jusqu'à
 * 12 minutes au-delà de la position (la fin du titre en cours et, en général, les 1 à 2 suivants de la file),
 * dans la qualité en cours, transcodage compris. Rien n'est écrit sur le stockage du téléphone.
 *
 * Option désactivée, ou « Wi-Fi uniquement » sur un réseau facturé à l'usage : comportement d'origine
 * (environ 50 s d'avance).
 */
@OptIn(markerClass = UnstableApi.class)
final class AheadLoadControl implements LoadControl {

    /** Avance maximale quand l'option est active. */
    private static final int AHEAD_MS = 12 * 60_000;
    /** Avance d'origine du lecteur. */
    private static final long NORMAL_US = 50_000_000L;
    /** Mémoire maximale réservée au tampon (FLAC compris). */
    private static final int TARGET_BYTES = 96 * 1024 * 1024;

    static volatile boolean enabled = true;
    static volatile boolean wifiOnly = false;

    private final Context context;
    private final DefaultLoadControl base;

    AheadLoadControl(Context context) {
        this.context = context.getApplicationContext();
        this.base = new DefaultLoadControl.Builder()
                .setBufferDurationsMs(
                        /* minBufferMs= */ 50_000,
                        /* maxBufferMs= */ AHEAD_MS,
                        /* bufferForPlaybackMs= */ 2_500,
                        /* bufferForPlaybackAfterRebufferMs= */ 5_000)
                .setTargetBufferBytes(TARGET_BYTES)
                .setPrioritizeTimeOverSizeThresholds(false)
                .build();
    }

    private long checkedAt = 0;
    private boolean unmetered = false;

    /** Avance longue autorisée maintenant ? (type de réseau relu toutes les 5 s au plus) */
    private boolean aheadAllowed() {
        if (!enabled) return false;
        if (!wifiOnly) return true;
        long now = android.os.SystemClock.elapsedRealtime();
        if (now - checkedAt > 5_000) {
            checkedAt = now;
            ConnectivityManager cm = context.getSystemService(ConnectivityManager.class);
            NetworkCapabilities caps = cm == null ? null : cm.getNetworkCapabilities(cm.getActiveNetwork());
            unmetered = caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
        }
        return unmetered;
    }

    @Override
    public boolean shouldContinueLoading(Parameters parameters) {
        if (!aheadAllowed() && parameters.bufferedDurationUs >= NORMAL_US) return false;
        return base.shouldContinueLoading(parameters);
    }

    @Override
    public boolean shouldStartPlayback(Parameters parameters) {
        return base.shouldStartPlayback(parameters);
    }

    @Override
    public boolean shouldContinuePreloading(
            PlayerId playerId, Timeline timeline, MediaPeriodId mediaPeriodId, long bufferedDurationUs) {
        return base.shouldContinuePreloading(playerId, timeline, mediaPeriodId, bufferedDurationUs);
    }

    @Override
    public void onPrepared(PlayerId playerId) {
        base.onPrepared(playerId);
    }

    @Override
    public void onTracksSelected(
            Parameters parameters, TrackGroupArray trackGroups, ExoTrackSelection[] trackSelections) {
        base.onTracksSelected(parameters, trackGroups, trackSelections);
    }

    @Override
    public void onStopped(PlayerId playerId) {
        base.onStopped(playerId);
    }

    @Override
    public void onReleased(PlayerId playerId) {
        base.onReleased(playerId);
    }

    @Override
    public Allocator getAllocator(PlayerId playerId) {
        return base.getAllocator(playerId);
    }

    @Override
    public long getBackBufferDurationUs(PlayerId playerId) {
        return base.getBackBufferDurationUs(playerId);
    }

    @Override
    public boolean retainBackBufferFromKeyframe(PlayerId playerId) {
        return base.retainBackBufferFromKeyframe(playerId);
    }
}
