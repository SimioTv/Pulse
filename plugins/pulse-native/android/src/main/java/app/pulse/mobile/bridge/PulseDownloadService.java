package app.pulse.mobile.bridge;

import android.app.Notification;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.offline.Download;
import androidx.media3.exoplayer.offline.DownloadManager;
import androidx.media3.exoplayer.offline.DownloadService;
import androidx.media3.exoplayer.scheduler.Scheduler;

import java.util.List;

/** Service de téléchargement au premier plan, avec une notification de progression. */
@OptIn(markerClass = UnstableApi.class)
public class PulseDownloadService extends DownloadService {

    private static final int NOTIFICATION_ID = 4211;

    public PulseDownloadService() {
        super(
                NOTIFICATION_ID,
                DEFAULT_FOREGROUND_NOTIFICATION_UPDATE_INTERVAL,
                DownloadUtil.CHANNEL_ID,
                R.string.pulse_download_channel,
                /* channelDescriptionResourceId= */ 0);
    }

    @NonNull
    @Override
    protected DownloadManager getDownloadManager() {
        return DownloadUtil.manager(this);
    }

    @Nullable
    @Override
    protected Scheduler getScheduler() {
        return null;
    }

    @NonNull
    @Override
    protected Notification getForegroundNotification(
            @NonNull List<Download> downloads, int notMetRequirements) {
        return DownloadUtil.notificationHelper(this).buildProgressNotification(
                this,
                android.R.drawable.stat_sys_download,
                /* contentIntent= */ null,
                /* message= */ null,
                downloads,
                notMetRequirements);
    }
}
