package app.pulse.mobile.bridge;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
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
import android.os.SystemClock;
import android.text.TextUtils;
import android.view.View;
import android.widget.RemoteViews;

import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * État et rendu communs aux trois widgets de Pulse :
 * - compact 4×1 (PulseWidget) : pochette, titre, précédent / lecture / suivant ;
 * - lecteur et albums 4×2 (PulseWidgetLarge) : lecteur + 5 albums récents à lancer d'un toucher ;
 * - pochette 2×2 (PulseWidgetSquare) : grande pochette, titre, lecture / pause.
 */
@OptIn(markerClass = UnstableApi.class)
final class WidgetHub {

    static final String ACTION_TOGGLE = "app.pulse.mobile.widget.TOGGLE";
    static final String ACTION_NEXT = "app.pulse.mobile.widget.NEXT";
    static final String ACTION_PREV = "app.pulse.mobile.widget.PREV";
    static final String ACTION_PLAY_ALBUM = "app.pulse.mobile.widget.PLAY_ALBUM";
    static final String EXTRA_ALBUM_ID = "albumId";

    private static final int ART_PX = 360;
    private static final int SHELF_PX = 160;
    private static final int SHELF_SIZE = 5;
    private static final long SHELF_REFRESH_MS = 15 * 60_000L;
    private static final int MAX_IMAGE_BYTES = 6 * 1024 * 1024;
    private static final int[] SHELF_IDS = {
            R.id.pulse_shelf_0, R.id.pulse_shelf_1, R.id.pulse_shelf_2, R.id.pulse_shelf_3, R.id.pulse_shelf_4};

    // Dernier état affiché.
    @Nullable private static String title;
    @Nullable private static String artist;
    private static boolean playing;
    private static boolean active;
    @Nullable private static Bitmap art;
    @Nullable private static String artUri;

    // Albums récents du grand widget.
    private static final List<String> shelfIds = new ArrayList<>();
    private static final List<Bitmap> shelfArt = new ArrayList<>();
    private static long shelfLoadedAt = 0;
    private static boolean shelfLoading = false;

    private static final ExecutorService loader = Executors.newSingleThreadExecutor();
    private static final Handler main = new Handler(Looper.getMainLooper());

    private WidgetHub() {}

    /* ------------------------------------------------------------ appelé par le service de lecture */

    static void update(Context context, Player player) {
        Context app = context.getApplicationContext();
        MediaMetadata md = player.getMediaMetadata();
        active = player.getMediaItemCount() > 0;
        title = md.title != null ? md.title.toString() : null;
        artist = md.artist != null ? md.artist.toString() : null;
        playing = player.isPlaying()
                || (player.getPlayWhenReady() && player.getPlaybackState() == Player.STATE_BUFFERING);
        Uri uri = md.artworkUri;
        String next = uri != null ? uri.toString() : null;
        if (next == null) {
            art = null;
            artUri = null;
        } else if (!next.equals(artUri)) {
            artUri = next;
            art = null;
            loader.execute(() -> {
                Bitmap bmp = download(next, ART_PX, 0.12f);
                main.post(() -> {
                    if (!next.equals(artUri)) return; // le titre a changé entre-temps
                    art = bmp;
                    renderAll(app);
                });
            });
        }
        renderAll(app);
    }

    static void showIdle(Context context) {
        active = false;
        playing = false;
        title = null;
        artist = null;
        art = null;
        artUri = null;
        renderAll(context.getApplicationContext());
    }

    /* ------------------------------------------------------------ rendu */

    private static int[] ids(Context ctx, Class<?> provider) {
        int[] ids = AppWidgetManager.getInstance(ctx).getAppWidgetIds(new ComponentName(ctx, provider));
        return ids != null ? ids : new int[0];
    }

    static void renderAll(Context ctx) {
        AppWidgetManager manager = AppWidgetManager.getInstance(ctx);
        int[] compact = ids(ctx, PulseWidget.class);
        int[] large = ids(ctx, PulseWidgetLarge.class);
        int[] square = ids(ctx, PulseWidgetSquare.class);
        if (compact.length > 0) manager.updateAppWidget(compact, player(ctx, R.layout.pulse_widget));
        if (large.length > 0) {
            manager.updateAppWidget(large, large(ctx));
            refreshShelfIfStale(ctx);
        }
        if (square.length > 0) manager.updateAppWidget(square, player(ctx, R.layout.pulse_widget_square));
    }

    private static boolean running() {
        return active && PlaybackService.current != null;
    }

    private static PendingIntent openApp(Context ctx) {
        Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (launch == null) launch = new Intent();
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        return PendingIntent.getActivity(ctx, 0, launch,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent command(Context ctx, String action, int requestCode, @Nullable String albumId) {
        Intent i = new Intent(ctx, PulseWidget.class).setAction(action);
        if (albumId != null) i.putExtra(EXTRA_ALBUM_ID, albumId);
        return PendingIntent.getBroadcast(ctx, requestCode, i,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Lecteur (compact ou pochette) : les deux mises en page partagent les mêmes identifiants. */
    private static RemoteViews player(Context ctx, int layout) {
        Context text = Lang.localized(ctx);
        RemoteViews v = new RemoteViews(ctx.getPackageName(), layout);
        boolean on = running();

        v.setTextViewText(R.id.pulse_widget_title, on && title != null ? title : "Pulse");
        v.setTextViewText(R.id.pulse_widget_artist,
                on && artist != null ? artist : text.getString(R.string.pulse_widget_idle));
        if (on && art != null) v.setImageViewBitmap(R.id.pulse_widget_art, art);
        else v.setImageViewResource(R.id.pulse_widget_art, R.drawable.pulse_widget_art_placeholder);

        v.setImageViewResource(R.id.pulse_widget_play, on && playing ? R.drawable.pulse_ic_pause : R.drawable.pulse_ic_play);
        v.setContentDescription(R.id.pulse_widget_play,
                text.getString(on && playing ? R.string.pulse_pause : R.string.pulse_play));

        PendingIntent open = openApp(ctx);
        v.setOnClickPendingIntent(R.id.pulse_widget_root, open);
        // Sans lecture en cours, le service n'existe pas : les boutons ouvrent l'app (qui reprend la dernière écoute).
        v.setOnClickPendingIntent(R.id.pulse_widget_play, on ? command(ctx, ACTION_TOGGLE, 1, null) : open);
        if (layout != R.layout.pulse_widget_square) {
            v.setContentDescription(R.id.pulse_widget_prev, text.getString(R.string.pulse_previous));
            v.setContentDescription(R.id.pulse_widget_next, text.getString(R.string.pulse_next));
            v.setOnClickPendingIntent(R.id.pulse_widget_next, on ? command(ctx, ACTION_NEXT, 2, null) : open);
            v.setOnClickPendingIntent(R.id.pulse_widget_prev, on ? command(ctx, ACTION_PREV, 3, null) : open);
        }
        return v;
    }

    /** Grand widget : lecteur + rangée d'albums récents. */
    private static RemoteViews large(Context ctx) {
        RemoteViews v = player(ctx, R.layout.pulse_widget_large);
        Context text = Lang.localized(ctx);
        boolean hasShelf = !shelfIds.isEmpty();
        v.setViewVisibility(R.id.pulse_shelf, hasShelf ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.pulse_shelf_empty, hasShelf ? View.GONE : View.VISIBLE);
        v.setTextViewText(R.id.pulse_shelf_empty, text.getString(R.string.pulse_widget_shelf_empty));
        for (int i = 0; i < SHELF_IDS.length; i++) {
            if (i < shelfIds.size()) {
                v.setViewVisibility(SHELF_IDS[i], View.VISIBLE);
                Bitmap b = i < shelfArt.size() ? shelfArt.get(i) : null;
                if (b != null) v.setImageViewBitmap(SHELF_IDS[i], b);
                else v.setImageViewResource(SHELF_IDS[i], R.drawable.pulse_widget_art_placeholder);
                v.setContentDescription(SHELF_IDS[i], text.getString(R.string.pulse_widget_play_album));
                v.setOnClickPendingIntent(SHELF_IDS[i], command(ctx, ACTION_PLAY_ALBUM, 10 + i, shelfIds.get(i)));
            } else {
                v.setViewVisibility(SHELF_IDS[i], View.INVISIBLE);
            }
        }
        return v;
    }

    /* ------------------------------------------------------------ albums récents */

    static void refreshShelfIfStale(Context ctx) {
        boolean fresh = shelfLoadedAt > 0 && SystemClock.elapsedRealtime() - shelfLoadedAt < SHELF_REFRESH_MS;
        if (shelfLoading || fresh) return;
        shelfLoading = true;
        Context app = ctx.getApplicationContext();
        loader.execute(() -> {
            List<String> ids = new ArrayList<>();
            List<Bitmap> covers = new ArrayList<>();
            try {
                if (NativeSession.restore(app) && JellyfinApi.isConfigured()) {
                    JSONArray played = JellyfinApi.items(JellyfinApi.params(
                            "IncludeItemTypes", "Audio",
                            "SortBy", "DatePlayed",
                            "SortOrder", "Descending",
                            "Filters", "IsPlayed",
                            "Limit", "60"));
                    Set<String> albumIds = new LinkedHashSet<>();
                    for (int i = 0; i < played.length() && albumIds.size() < SHELF_SIZE; i++) {
                        String id = played.getJSONObject(i).optString("AlbumId", "");
                        if (!id.isEmpty()) albumIds.add(id);
                    }
                    if (!albumIds.isEmpty()) {
                        JSONArray albums = JellyfinApi.items(JellyfinApi.params(
                                "Ids", TextUtils.join(",", albumIds),
                                "IncludeItemTypes", "MusicAlbum"));
                        for (String id : albumIds) {
                            for (int k = 0; k < albums.length(); k++) {
                                JSONObject a = albums.getJSONObject(k);
                                if (!id.equals(a.optString("Id"))) continue;
                                JSONObject tags = a.optJSONObject("ImageTags");
                                String tag = tags != null ? tags.optString("Primary", null) : null;
                                String url = JellyfinApi.imageUrl(id, tag, SHELF_PX);
                                ids.add(id);
                                covers.add(url != null ? download(url, SHELF_PX, 0.14f) : null);
                            }
                        }
                    }
                }
            } catch (Exception ignored) {
                // hors ligne : on garde l'ancienne rangée
            }
            main.post(() -> {
                shelfLoading = false;
                if (!ids.isEmpty() || shelfIds.isEmpty()) {
                    shelfIds.clear();
                    shelfIds.addAll(ids);
                    shelfArt.clear();
                    shelfArt.addAll(covers);
                    shelfLoadedAt = SystemClock.elapsedRealtime();
                }
                AppWidgetManager.getInstance(app).updateAppWidget(ids(app, PulseWidgetLarge.class), large(app));
            });
        });
    }

    /* ------------------------------------------------------------ images */

    @Nullable
    private static Bitmap download(String url, int size, float radius) {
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
            // Image lue en mémoire avec une limite, puis décodée à la taille utile (pas d'image géante en mémoire).
            byte[] data;
            try (InputStream in = c.getInputStream()) {
                java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
                byte[] buf = new byte[16_384];
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    if (out.size() > MAX_IMAGE_BYTES) return null;
                }
                data = out.toByteArray();
            }
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(data, 0, data.length, bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = 1;
            while (Math.min(bounds.outWidth, bounds.outHeight) / (opts.inSampleSize * 2) >= size) opts.inSampleSize *= 2;
            Bitmap raw = BitmapFactory.decodeByteArray(data, 0, data.length, opts);
            return raw == null ? null : rounded(raw, size, radius);
        } catch (Exception e) {
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** Image carrée aux coins arrondis (les widgets n'ont pas de découpe arrondie avant Android 12). */
    private static Bitmap rounded(Bitmap src, int size, float radius) {
        int side = Math.min(src.getWidth(), src.getHeight());
        Bitmap square = Bitmap.createBitmap(src, (src.getWidth() - side) / 2, (src.getHeight() - side) / 2, side, side);
        Bitmap scaled = Bitmap.createScaledBitmap(square, size, size, true);
        Bitmap out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setShader(new BitmapShader(scaled, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
        float r = size * radius;
        canvas.drawRoundRect(new RectF(0, 0, size, size), r, r, paint);
        return out;
    }
}
