package app.pulse.mobile.bridge;

import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import androidx.media3.exoplayer.ExoPlayer;

/** Minuterie de sommeil, côté natif pour rester fiable écran éteint. Toujours sur le thread principal. */
final class SleepTimer {

    private static final Handler handler = new Handler(Looper.getMainLooper());
    private static long endsAt = 0;
    private static boolean endOfTrack = false;

    private static final Runnable fire = () -> {
        endsAt = 0;
        ExoPlayer p = PlaybackService.current;
        if (p != null) p.pause();
    };

    private SleepTimer() {}

    static void start(long durationMs) {
        cancel();
        endsAt = SystemClock.elapsedRealtime() + durationMs;
        handler.postDelayed(fire, durationMs);
    }

    static void startEndOfTrack() {
        cancel();
        endOfTrack = true;
        ExoPlayer p = PlaybackService.current;
        if (p != null) p.setPauseAtEndOfMediaItems(true);
    }

    static void cancel() {
        handler.removeCallbacks(fire);
        endsAt = 0;
        if (endOfTrack) {
            endOfTrack = false;
            ExoPlayer p = PlaybackService.current;
            if (p != null) p.setPauseAtEndOfMediaItems(false);
        }
    }

    /** Appelé quand le lecteur s'est mis en pause à la fin du titre. */
    static void onPausedAtEndOfItem() {
        if (endOfTrack) cancel();
    }

    static long remainingMs() {
        return endsAt == 0 ? 0 : Math.max(0, endsAt - SystemClock.elapsedRealtime());
    }

    static boolean isEndOfTrack() {
        return endOfTrack;
    }
}
