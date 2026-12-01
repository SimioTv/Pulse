package app.pulse.mobile.bridge;

import android.app.PendingIntent;
import android.content.Intent;
import android.media.audiofx.AudioEffect;
import android.net.Uri;
import android.os.Bundle;

import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.cache.CacheDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.extractor.DefaultExtractorsFactory;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;

import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;

import java.util.ArrayList;
import java.util.List;

/**
 * Service de lecture au premier plan (Media3).
 * Fournit la notification média, les commandes de l'écran verrouillé, du Bluetooth et des montres,
 * lit les titres téléchargés depuis le cache hors ligne et garde la musique en vie écran éteint.
 */
@OptIn(markerClass = UnstableApi.class)
public class PlaybackService extends MediaSessionService {

    /** Lecteur actif (minuterie, égaliseur). Accès sur le thread principal uniquement. */
    @Nullable static volatile ExoPlayer current;
    /** Normalisation du volume (gain Jellyfin) activée par l'utilisateur. */
    static volatile boolean normalize = true;

    @Nullable private MediaSession session;
    @Nullable private ExoPlayer player;
    @Nullable private PlaybackReporter reporter;

    @Override
    public void onCreate() {
        super.onCreate();

        // Réseau (avec jeton) -> lu à travers le cache hors ligne, en lecture seule :
        // un titre téléchargé est servi localement, sinon il est diffusé depuis le serveur.
        DataSource.Factory upstream = new DefaultDataSource.Factory(this, DownloadUtil.httpFactory());
        CacheDataSource.Factory dataSourceFactory = new CacheDataSource.Factory()
                .setCache(DownloadUtil.cache(this))
                .setUpstreamDataSourceFactory(upstream)
                .setCacheWriteDataSinkFactory(null)
                .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR);

        // Avance rapide possible dans les MP3 transcodés téléchargés (débit constant, sans index).
        DefaultExtractorsFactory extractors = new DefaultExtractorsFactory()
                .setConstantBitrateSeekingEnabled(true);

        AudioAttributes audioAttributes = new AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                .build();

        ExoPlayer exo = new ExoPlayer.Builder(this)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(dataSourceFactory, extractors))
                .setAudioAttributes(audioAttributes, /* handleAudioFocus= */ true)
                .setHandleAudioBecomingNoisy(true) // pause si le casque est débranché
                .setWakeMode(C.WAKE_MODE_NETWORK)
                .build();
        player = exo;
        current = exo;

        reporter = new PlaybackReporter(exo);
        exo.addListener(reporter);
        exo.addListener(new Player.Listener() {
            @Override
            public void onMediaItemTransition(@Nullable MediaItem mediaItem, int reason) {
                applyNormalization(exo, mediaItem);
            }

            @Override
            public void onPlayWhenReadyChanged(boolean playWhenReady, int reason) {
                if (!playWhenReady && reason == Player.PLAY_WHEN_READY_CHANGE_REASON_END_OF_MEDIA_ITEM) {
                    SleepTimer.onPausedAtEndOfItem();
                }
            }
        });

        // Permet aux égaliseurs système (Samsung SoundAlive, Dolby Atmos…) d'agir sur notre son.
        sendAudioEffectBroadcast(AudioEffect.ACTION_OPEN_AUDIO_EFFECT_CONTROL_SESSION, exo.getAudioSessionId());

        MediaSession.Builder builder = new MediaSession.Builder(this, exo)
                .setCallback(new SessionCallback());

        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch != null) {
            PendingIntent pi = PendingIntent.getActivity(
                    this, 0, launch,
                    PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            builder.setSessionActivity(pi);
        }
        session = builder.build();
    }

    static void applyNormalization(ExoPlayer exo, @Nullable MediaItem item) {
        float volume = 1f;
        if (normalize && item != null) {
            Bundle extras = item.mediaMetadata.extras;
            if (extras != null && extras.containsKey("gainDb")) {
                double gainDb = extras.getDouble("gainDb", 0);
                volume = (float) Math.min(1.0, Math.pow(10.0, gainDb / 20.0));
            }
        }
        exo.setVolume(volume);
    }

    private void sendAudioEffectBroadcast(String action, int audioSessionId) {
        if (audioSessionId == C.AUDIO_SESSION_ID_UNSET) return;
        Intent intent = new Intent(action);
        intent.putExtra(AudioEffect.EXTRA_AUDIO_SESSION, audioSessionId);
        intent.putExtra(AudioEffect.EXTRA_PACKAGE_NAME, getPackageName());
        intent.putExtra(AudioEffect.EXTRA_CONTENT_TYPE, AudioEffect.CONTENT_TYPE_MUSIC);
        sendBroadcast(intent);
    }

    @Nullable
    @Override
    public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo) {
        return session;
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        Player p = player;
        // Si rien ne joue quand l'app est balayée des récentes, on libère tout.
        if (p == null || !p.getPlayWhenReady() || p.getMediaItemCount() == 0) {
            stopSelf();
        }
    }

    @Override
    public void onDestroy() {
        SleepTimer.cancel();
        if (reporter != null) reporter.release();
        if (player != null) {
            sendAudioEffectBroadcast(AudioEffect.ACTION_CLOSE_AUDIO_EFFECT_CONTROL_SESSION, player.getAudioSessionId());
        }
        if (session != null) {
            session.release();
            session = null;
        }
        if (player != null) {
            player.release();
            player = null;
        }
        current = null;
        super.onDestroy();
    }

    private final class SessionCallback implements MediaSession.Callback {
        @Override
        public ListenableFuture<List<MediaItem>> onAddMediaItems(
                MediaSession mediaSession,
                MediaSession.ControllerInfo controller,
                List<MediaItem> mediaItems) {
            // Seule notre propre app peut ajouter des titres à la file.
            if (!getPackageName().equals(controller.getPackageName())) {
                return Futures.immediateFailedFuture(new UnsupportedOperationException());
            }
            List<MediaItem> resolved = new ArrayList<>(mediaItems.size());
            for (MediaItem item : mediaItems) {
                Uri uri = item.localConfiguration != null
                        ? item.localConfiguration.uri
                        : item.requestMetadata.mediaUri;
                if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())) {
                    return Futures.immediateFailedFuture(
                            new SecurityException("URL de lecture non HTTPS refusée"));
                }
                MediaItem.Builder b = item.buildUpon().setUri(uri);
                // La clé de cache ne traverse pas toujours le MediaController : on la reprend des extras.
                Bundle extras = item.mediaMetadata.extras;
                String key = extras != null ? extras.getString("cacheKey") : null;
                if (key != null) b.setCustomCacheKey(key);
                String mime = extras != null ? extras.getString("mimeType") : null;
                if (mime != null) b.setMimeType(mime);
                resolved.add(b.build());
            }
            return Futures.immediateFuture(resolved);
        }
    }
}
