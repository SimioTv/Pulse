package app.pulse.mobile.bridge;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.OptIn;
import androidx.media3.common.MediaItem;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;

import com.google.common.util.concurrent.ListenableFuture;
import com.google.common.util.concurrent.MoreExecutors;

import java.util.Collections;

/**
 * Widget « lecteur compact » 4×1, et récepteur des commandes de tous les widgets Pulse
 * (les variantes PulseWidgetLarge et PulseWidgetSquare en héritent). Le rendu est dans WidgetHub.
 */
@OptIn(markerClass = UnstableApi.class)
public class PulseWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        WidgetHub.renderAll(context.getApplicationContext());
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        if (action == null) return;
        if (WidgetHub.ACTION_PLAY_ALBUM.equals(action)) {
            String albumId = intent.getStringExtra(WidgetHub.EXTRA_ALBUM_ID);
            if (albumId != null && albumId.matches("[A-Za-z0-9-]{1,64}")) playAlbum(context, albumId);
            return;
        }
        ExoPlayer p = PlaybackService.current;
        if (p == null) return;
        switch (action) {
            case WidgetHub.ACTION_TOGGLE:
                if (p.isPlaying()) {
                    p.pause();
                } else {
                    if (p.getPlaybackState() == Player.STATE_IDLE) p.prepare();
                    if (p.getPlaybackState() == Player.STATE_ENDED) p.seekToDefaultPosition(0);
                    p.play();
                }
                break;
            case WidgetHub.ACTION_NEXT:
                if (p.hasNextMediaItem()) p.seekToNextMediaItem();
                break;
            case WidgetHub.ACTION_PREV:
                p.seekToPrevious();
                break;
            default:
                break;
        }
    }

    /**
     * Lance un album depuis le grand widget, même si rien ne joue : on se connecte au service de lecture,
     * qui résout « album|id » auprès du serveur (comme pour Android Auto) puis démarre la lecture.
     */
    private void playAlbum(Context context, String albumId) {
        final PendingResult pending = goAsync();
        Context app = context.getApplicationContext();
        SessionToken token = new SessionToken(app, new ComponentName(app, PlaybackService.class));
        ListenableFuture<MediaController> future = new MediaController.Builder(app, token)
                .setApplicationLooper(Looper.getMainLooper())
                .buildAsync();
        Handler main = new Handler(Looper.getMainLooper());
        future.addListener(() -> {
            MediaController c = null;
            try {
                c = future.get();
                c.setMediaItems(Collections.singletonList(
                        new MediaItem.Builder().setMediaId("album|" + albumId).build()));
                c.prepare();
                c.play();
            } catch (Exception ignored) {
                // service indisponible : rien à faire
            }
            final MediaController done = c;
            // Laisse le temps aux commandes de partir avant de libérer la connexion.
            main.postDelayed(() -> {
                if (done != null) done.release();
                pending.finish();
            }, 3_000);
        }, MoreExecutors.directExecutor());
    }
}
