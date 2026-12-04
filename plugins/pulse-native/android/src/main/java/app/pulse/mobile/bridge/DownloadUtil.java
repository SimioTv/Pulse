package app.pulse.mobile.bridge;

import android.content.Context;

import androidx.annotation.OptIn;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.database.DatabaseProvider;
import androidx.media3.database.StandaloneDatabaseProvider;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.ResolvingDataSource;
import androidx.media3.datasource.cache.Cache;
import androidx.media3.datasource.cache.NoOpCacheEvictor;
import androidx.media3.datasource.cache.SimpleCache;
import androidx.media3.exoplayer.offline.DefaultDownloadIndex;
import androidx.media3.exoplayer.offline.Download;
import androidx.media3.exoplayer.offline.DownloadIndex;
import androidx.media3.exoplayer.offline.DownloadManager;
import androidx.media3.exoplayer.offline.DownloadNotificationHelper;
import androidx.media3.exoplayer.scheduler.Requirements;

import java.io.File;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.Executors;

/**
 * Objets partagés entre le lecteur et les téléchargements :
 * un seul cache hors ligne (stockage privé de l'app), une seule pile HTTP authentifiée.
 */
@OptIn(markerClass = UnstableApi.class)
public final class DownloadUtil {

    public static final String CHANNEL_ID = "pulse_downloads";
    /** Préfixe des clés de cache : un titre téléchargé est retrouvé par son identifiant Jellyfin. */
    public static final String KEY_PREFIX = "dl:";

    private static DatabaseProvider databaseProvider;
    private static Cache cache;
    private static DownloadManager downloadManager;
    private static DownloadIndex downloadIndex;
    private static DownloadNotificationHelper notificationHelper;
    private static boolean wifiOnly = true;

    private DownloadUtil() {}

    /** Pile HTTP qui ajoute le jeton uniquement pour notre serveur Jellyfin, en HTTPS. */
    public static DataSource.Factory httpFactory() {
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory()
                .setUserAgent("Pulse (Android)") // la version est déjà dans l'en-tête Authorization
                .setAllowCrossProtocolRedirects(false)
                .setConnectTimeoutMs(15_000)
                .setReadTimeoutMs(30_000);
        return new ResolvingDataSource.Factory(http, dataSpec -> {
            String header = AuthConfig.authHeaderFor(dataSpec.uri);
            if (header == null) return dataSpec;
            Map<String, String> headers = new HashMap<>();
            headers.put("Authorization", header);
            return dataSpec.withAdditionalHeaders(headers);
        });
    }

    private static synchronized DatabaseProvider database(Context context) {
        if (databaseProvider == null) {
            databaseProvider = new StandaloneDatabaseProvider(context.getApplicationContext());
        }
        return databaseProvider;
    }

    public static synchronized Cache cache(Context context) {
        if (cache == null) {
            File dir = new File(context.getApplicationContext().getFilesDir(), "offline");
            cache = new SimpleCache(dir, new NoOpCacheEvictor(), database(context));
        }
        return cache;
    }

    /** Index des téléchargements en lecture seule, utilisable hors du thread principal (Android Auto). */
    public static synchronized DownloadIndex downloadIndex(Context context) {
        if (downloadIndex == null) {
            downloadIndex = new DefaultDownloadIndex(database(context.getApplicationContext()));
        }
        return downloadIndex;
    }

    /** À appeler sur le thread principal. */
    public static synchronized DownloadManager manager(Context context) {
        if (downloadManager == null) {
            Context app = context.getApplicationContext();
            downloadManager = new DownloadManager(
                    app, database(app), cache(app), httpFactory(), Executors.newFixedThreadPool(2));
            downloadManager.setMaxParallelDownloads(2);
            // Une suppression interrompue (app fermée) peut avoir laissé des téléchargements en pause :
            // Pulse n'utilise pas d'autre motif d'arrêt, on les relance tous au démarrage.
            downloadManager.setStopReason(null, Download.STOP_REASON_NONE);
            applyRequirements();
        }
        return downloadManager;
    }

    public static synchronized void setWifiOnly(boolean value) {
        wifiOnly = value;
        applyRequirements();
    }

    private static void applyRequirements() {
        if (downloadManager == null || removing) return;
        downloadManager.setRequirements(new Requirements(
                wifiOnly ? Requirements.NETWORK_UNMETERED : Requirements.NETWORK));
    }

    // ------------------------------------------------------------ suppression sans réseau
    // Media3 applique les conditions réseau aussi aux suppressions : hors ligne (ou en données mobiles avec
    // « Wi-Fi uniquement »), une suppression attendait le retour du Wi-Fi. Pour supprimer tout de suite,
    // on met en pause les téléchargements (motif d'arrêt), on lève les conditions le temps des suppressions,
    // puis on rétablit tout dès qu'il n'en reste plus.
    private static final int STOP_REASON_REMOVING = 0x5055;
    private static boolean removing = false;
    private static DownloadManager.Listener removalWatcher;

    /** À appeler sur le thread principal, avant de demander les suppressions au gestionnaire. */
    public static synchronized void prepareRemoval(Context context) {
        DownloadManager m = manager(context);
        if (removing || m.getNotMetRequirements() == 0) return;
        removing = true;
        m.setStopReason(null, STOP_REASON_REMOVING);
        m.setRequirements(new Requirements(0));
        removalWatcher = new DownloadManager.Listener() {
            @Override
            public void onDownloadRemoved(DownloadManager manager, Download download) {
                finishRemovalIfDone(manager);
            }

            @Override
            public void onIdle(DownloadManager manager) {
                finishRemovalIfDone(manager);
            }
        };
        m.addListener(removalWatcher);
    }

    private static synchronized void finishRemovalIfDone(DownloadManager m) {
        if (!removing) return;
        for (Download d : m.getCurrentDownloads()) {
            if (d.state == Download.STATE_REMOVING) return;
        }
        removing = false;
        if (removalWatcher != null) {
            m.removeListener(removalWatcher);
            removalWatcher = null;
        }
        m.setStopReason(null, Download.STOP_REASON_NONE);
        applyRequirements();
    }

    public static synchronized DownloadNotificationHelper notificationHelper(Context context) {
        if (notificationHelper == null) {
            notificationHelper = new DownloadNotificationHelper(context.getApplicationContext(), CHANNEL_ID);
        }
        return notificationHelper;
    }
}
