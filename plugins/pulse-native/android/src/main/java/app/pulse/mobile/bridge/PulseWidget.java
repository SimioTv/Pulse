package app.pulse.mobile.bridge;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.widget.RemoteViews;

import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.ExoPlayer;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Widget de l'écran d'accueil : pochette, titre, artiste, précédent / lecture / suivant.
 * Mis à jour par le service de lecture. Si la musique n'est pas lancée, un toucher ouvre Pulse.
 */
@OptIn(markerClass = UnstableApi.class)
public class PulseWidget extends AppWidgetProvider {

    private static final String ACTION_TOGGLE = "app.pulse.mobile.widget.TOGGLE";
    private static final String ACTION_NEXT = "app.pulse.mobile.widget.NEXT";
    private static final String ACTION_PREV = "app.pulse.mobile.widget.PREV";
    private static final int ART_PX = 192;

    // Dernier état affiché (le widget est redessiné à partir de lui).
    @Nullable private static String title;
    @Nullable private static String artist;
    private static boolean playing;
    private static boolean active;
    @Nullable private static Bitmap art;
    @Nullable private static String artUri;

    private static final ExecutorService loader = Executors.newSingleThreadExecutor();
    private static final Handler main = new Handler(Looper.getMainLooper());

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        render(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        if (action == null) return;
        ExoPlayer p = PlaybackService.current;
        if (p == null) return;
        switch (action) {
            case ACTION_TOGGLE:
                if (p.isPlaying()) {
                    p.pause();
                } else {
                    if (p.getPlaybackState() == Player.STATE_IDLE) p.prepare();
                    if (p.getPlaybackState() == Player.STATE_ENDED) p.seekToDefaultPosition(0);
                    p.play();
                }
                break;
            case ACTION_NEXT:
                if (p.hasNextMediaItem()) p.seekToNextMediaItem();
                break;
            case ACTION_PREV:
                p.seekToPrevious();
                break;
            default:
                break;
        }
    }

    /* ------------------------------------------------------------ appelé par le service de lecture */

    static void update(Context context, Player player) {
        Context app = context.getApplicationContext();
        MediaMetadata md = player.getMediaMetadata();
        active = player.getMediaItemCount() > 0;
        title = md.title != null ? md.title.toString() : null;
        artist = md.artist != null ? md.artist.toString() : null;
        playing = player.isPlaying() || (player.getPlayWhenReady() && player.getPlaybackState() == Player.STATE_BUFFERING);
        Uri uri = md.artworkUri;
        String next = uri != null ? uri.toString() : null;
        if (next == null) {
            art = null;
            artUri = null;
        } else if (!next.equals(artUri)) {
            artUri = next;
            art = null;
            loadArt(app, next);
        }
        render(app);
    }

    static void showIdle(Context context) {
        active = false;
        playing = false;
        title = null;
        artist = null;
        art = null;
        artUri = null;
        render(context.getApplicationContext());
    }

    /* ------------------------------------------------------------ rendu */

    private static PendingIntent openApp(Context ctx) {
        Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (launch == null) launch = new Intent();
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        return PendingIntent.getActivity(ctx, 0, launch,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent command(Context ctx, String action, int requestCode) {
        Intent i = new Intent(ctx, PulseWidget.class).setAction(action);
        return PendingIntent.getBroadcast(ctx, requestCode, i,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static void render(Context ctx) {
        AppWidgetManager manager = AppWidgetManager.getInstance(ctx);
        int[] ids = manager.getAppWidgetIds(new ComponentName(ctx, PulseWidget.class));
        if (ids == null || ids.length == 0) return;

        Context text = Lang.localized(ctx);
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.pulse_widget);
        boolean running = active && PlaybackService.current != null;

        v.setTextViewText(R.id.pulse_widget_title, running && title != null ? title : "Pulse");
        v.setTextViewText(R.id.pulse_widget_artist, running && artist != null
                ? artist : text.getString(R.string.pulse_widget_idle));
        if (running && art != null) v.setImageViewBitmap(R.id.pulse_widget_art, art);
        else v.setImageViewResource(R.id.pulse_widget_art, R.drawable.pulse_widget_art_placeholder);

        v.setImageViewResource(R.id.pulse_widget_play,
                running && playing ? R.drawable.pulse_ic_pause : R.drawable.pulse_ic_play);
        v.setContentDescription(R.id.pulse_widget_play,
                text.getString(running && playing ? R.string.pulse_pause : R.string.pulse_play));
        v.setContentDescription(R.id.pulse_widget_prev, text.getString(R.string.pulse_previous));
        v.setContentDescription(R.id.pulse_widget_next, text.getString(R.string.pulse_next));

        PendingIntent open = openApp(ctx);
        v.setOnClickPendingIntent(R.id.pulse_widget_root, open);
        if (running) {
            v.setOnClickPendingIntent(R.id.pulse_widget_play, command(ctx, ACTION_TOGGLE, 1));
            v.setOnClickPendingIntent(R.id.pulse_widget_next, command(ctx, ACTION_NEXT, 2));
            v.setOnClickPendingIntent(R.id.pulse_widget_prev, command(ctx, ACTION_PREV, 3));
        } else {
            // Sans lecture en cours, le service n'existe pas : on ouvre l'app (qui reprend la dernière écoute).
            v.setOnClickPendingIntent(R.id.pulse_widget_play, open);
            v.setOnClickPendingIntent(R.id.pulse_widget_next, open);
            v.setOnClickPendingIntent(R.id.pulse_widget_prev, open);
        }
        manager.updateAppWidget(ids, v);
    }

    /* ------------------------------------------------------------ pochette */

    private static void loadArt(Context ctx, String url) {
        loader.execute(() -> {
            Bitmap bmp = download(url);
            main.post(() -> {
                if (!url.equals(artUri)) return; // le titre a changé entre-temps
                art = bmp;
                render(ctx);
            });
        });
    }

    @Nullable
    private static Bitmap download(String url) {
        Uri uri = Uri.parse(url);
        if (!"https".equalsIgnoreCase(uri.getScheme())) return null;
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(10_000);
            c.setReadTimeout(15_000);
            String header = AuthConfig.authHeaderFor(uri);
            if (header != null) c.setRequestProperty("Authorization", header);
            if (c.getResponseCode() != 200) return null;
            Bitmap raw;
            try (InputStream in = c.getInputStream()) {
                raw = BitmapFactory.decodeStream(in);
            }
            return raw == null ? null : rounded(raw);
        } catch (Exception e) {
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** Pochette carrée aux coins arrondis (le widget n'a pas de découpe arrondie avant Android 12). */
    private static Bitmap rounded(Bitmap src) {
        int side = Math.min(src.getWidth(), src.getHeight());
        Bitmap square = Bitmap.createBitmap(src, (src.getWidth() - side) / 2, (src.getHeight() - side) / 2, side, side);
        Bitmap scaled = Bitmap.createScaledBitmap(square, ART_PX, ART_PX, true);
        Bitmap out = Bitmap.createBitmap(ART_PX, ART_PX, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setShader(new BitmapShader(scaled, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
        float r = ART_PX * 0.16f;
        canvas.drawRoundRect(new RectF(0, 0, ART_PX, ART_PX), r, r, paint);
        return out;
    }
}
