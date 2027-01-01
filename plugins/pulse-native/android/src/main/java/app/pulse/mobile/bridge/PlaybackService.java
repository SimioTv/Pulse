package app.pulse.mobile.bridge;

import android.app.PendingIntent;
import android.content.Intent;
import android.media.audiofx.AudioEffect;
import android.os.Bundle;

import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionParameters.AudioOffloadPreferences;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.cache.CacheDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.extractor.DefaultExtractorsFactory;
import androidx.media3.session.MediaLibraryService;
import androidx.media3.session.MediaSession;

/**
 * Service de lecture au premier plan (Media3).
 * Fournit la notification média, les commandes de l'écran verrouillé, du Bluetooth et des montres,
 * la bibliothèque d'Android Auto, le widget de l'écran d'accueil ;
 * lit les titres téléchargés depuis le cache hors ligne et garde la musique en vie écran éteint.
 */
@OptIn(markerClass = UnstableApi.class)
public class PlaybackService extends MediaLibraryService {

    /** Lecteur actif (minuterie, égaliseur). Accès sur le thread principal uniquement. */
    @Nullable static volatile ExoPlayer current;
    /** Normalisation du volume (gain Jellyfin) activée par l'utilisateur. */
    static volatile boolean normalize = true;
    /** Fondu entre les titres (option). Accès sur le thread principal uniquement. */
    @Nullable static Fader fader;

    @Nullable private MediaLibrarySession session;
    @Nullable private AutoLibrary library;
    @Nullable private ExoPlayer player;
    @Nullable private PlaybackReporter reporter;

    @Override
    public void onCreate() {
        super.onCreate();
        // Lancé par la voiture ou le widget sans l'interface : on reprend la session enregistrée.
        NativeSession.restore(this);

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
                // Lecture d'avance (petites coupures de réseau) : voir AheadLoadControl.
                .setLoadControl(new AheadLoadControl(this))
                .setAudioAttributes(audioAttributes, /* handleAudioFocus= */ true)
                .setHandleAudioBecomingNoisy(true) // pause si le casque est débranché
                .setWakeMode(C.WAKE_MODE_NETWORK)
                .build();
        // Décodage confié à la puce audio dédiée quand le téléphone et le format le permettent : recommandé par
        // Android pour les longues écoutes écran éteint (le processeur principal peut dormir). Sinon, lecture
        // normale. Transitions sans blanc exigées (albums enchaînés) ; le volume (fondu, normalisation) reste géré.
        exo.setTrackSelectionParameters(exo.getTrackSelectionParameters().buildUpon()
                .setAudioOffloadPreferences(new AudioOffloadPreferences.Builder()
                        .setAudioOffloadMode(AudioOffloadPreferences.AUDIO_OFFLOAD_MODE_ENABLED)
                        .setIsGaplessSupportRequired(true)
                        .build())
                .build());
        player = exo;
        current = exo;

        reporter = new PlaybackReporter(exo);
        exo.addListener(reporter);
        Fader.fadeMs = NativeSession.fadeSeconds(this) * 1000;
        AheadLoadControl.enabled = NativeSession.ahead(this);
        AheadLoadControl.wifiOnly = NativeSession.aheadWifiOnly(this);
        fader = new Fader(exo);
        exo.addListener(fader);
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

            @Override
            public void onEvents(Player player, Player.Events events) {
                if (events.containsAny(
                        Player.EVENT_IS_PLAYING_CHANGED,
                        Player.EVENT_MEDIA_METADATA_CHANGED,
                        Player.EVENT_MEDIA_ITEM_TRANSITION,
                        Player.EVENT_PLAYBACK_STATE_CHANGED,
                        Player.EVENT_TIMELINE_CHANGED)) {
                    WidgetHub.update(PlaybackService.this, player);
                }
            }
        });

        // Permet aux égaliseurs système (Samsung SoundAlive, Dolby Atmos…) d'agir sur notre son.
        sendAudioEffectBroadcast(AudioEffect.ACTION_OPEN_AUDIO_EFFECT_CONTROL_SESSION, exo.getAudioSessionId());

        library = new AutoLibrary(this);
        MediaLibrarySession.Builder builder = new MediaLibrarySession.Builder(this, exo, library);

        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch != null) {
            PendingIntent pi = PendingIntent.getActivity(
                    this, 0, launch,
                    PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            builder.setSessionActivity(pi);
        }
        session = builder.build();
    }

    /** Volume de base d'un titre : gain de normalisation Jellyfin si l'option est active, sinon 1. */
    static float baseVolume(@Nullable MediaItem item) {
        float volume = 1f;
        if (normalize && item != null) {
            Bundle extras = item.mediaMetadata.extras;
            if (extras != null && extras.containsKey("gainDb")) {
                double gainDb = extras.getDouble("gainDb", 0);
                volume = (float) Math.min(1.0, Math.pow(10.0, gainDb / 20.0));
            }
        }
        return volume;
    }

    static void applyNormalization(ExoPlayer exo, @Nullable MediaItem item) {
        // Pendant un fondu, c'est le Fader qui règle le volume (base × fondu).
        if (Fader.fadeMs > 0) return;
        exo.setVolume(baseVolume(item));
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
    public MediaLibrarySession onGetSession(MediaSession.ControllerInfo controllerInfo) {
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
        if (fader != null) {
            fader.release();
            fader = null;
        }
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
        if (library != null) {
            library.release();
            library = null;
        }
        WidgetHub.showIdle(this);
        super.onDestroy();
    }
}
