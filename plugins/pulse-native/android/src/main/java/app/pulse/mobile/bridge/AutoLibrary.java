package app.pulse.mobile.bridge;

import android.content.Context;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.Log;

import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.session.LibraryResult;
import androidx.media3.session.MediaConstants;
import androidx.media3.session.MediaLibraryService.LibraryParams;
import androidx.media3.session.MediaLibraryService.MediaLibrarySession;
import androidx.media3.session.MediaSession;
import androidx.media3.session.SessionError;

import com.google.common.collect.ImmutableList;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;
import com.google.common.util.concurrent.ListeningExecutorService;
import com.google.common.util.concurrent.MoreExecutors;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;

/**
 * Bibliothèque exposée à Android Auto (et à l'Assistant) + règles d'ajout à la file.
 *
 * Arborescence : racine → Récents · Albums · Playlists · Titres likés → album/playlist → titres.
 * Identifiants : « cat|… », « album|id », « playlist|id », « t|contexte|idContexte|idTitre ».
 * Toucher un titre lance tout son album (ou sa playlist) à partir de ce titre.
 *
 * Sécurité :
 *  - seule notre app peut fournir des URL de lecture ; les autres ne désignent que des identifiants,
 *    toujours résolus auprès de notre serveur, en HTTPS ;
 *  - parcourir la bibliothèque ou remplir la file : réservé aux appelants vérifiés (CallerValidator :
 *    Pulse, système, Android Auto / Assistant / Wear OS signés par Google) ;
 *  - les autres apps (montre d'un autre fabricant, télécommande…) gardent les commandes de lecture
 *    (lecture, pause, suivant, avance) mais ne peuvent ni lire la bibliothèque ni modifier la file.
 */
@OptIn(markerClass = UnstableApi.class)
final class AutoLibrary implements MediaLibrarySession.Callback {

    private static final String TAG = "PulseAuto";

    static final String ROOT = "root";
    private static final String CAT_RECENT = "cat|recent";
    private static final String CAT_ALBUMS = "cat|albums";
    private static final String CAT_PLAYLISTS = "cat|playlists";
    private static final String CAT_LIKED = "cat|liked";
    private static final String NOT_SIGNED_IN = "info|signin";

    private final Context context;
    private final ListeningExecutorService io =
            MoreExecutors.listeningDecorator(Executors.newFixedThreadPool(2));
    private final Map<String, List<MediaItem>> searchResults = new ConcurrentHashMap<>();
    private final Handler main = new Handler(Looper.getMainLooper());

    AutoLibrary(Context context) {
        this.context = context.getApplicationContext();
    }

    void release() {
        io.shutdownNow();
    }

    private static boolean isSelf(MediaSession.ControllerInfo c) {
        return CallerValidator.isSelf(c.getUid());
    }

    private boolean canBrowse(MediaSession.ControllerInfo c) {
        return isSelf(c) || CallerValidator.isTrusted(context, c.getPackageName(), c.getUid());
    }

    @Override
    public MediaSession.ConnectionResult onConnect(MediaSession session, MediaSession.ControllerInfo controller) {
        if (canBrowse(controller)) {
            return new MediaSession.ConnectionResult.AcceptedResultBuilder(session).build();
        }
        // App non vérifiée : commandes de lecture seulement, pas de modification de la file.
        Player.Commands playbackOnly = MediaSession.ConnectionResult.DEFAULT_PLAYER_COMMANDS.buildUpon()
                .remove(Player.COMMAND_CHANGE_MEDIA_ITEMS)
                .remove(Player.COMMAND_SET_MEDIA_ITEM)
                .remove(Player.COMMAND_SET_PLAYLIST_METADATA)
                .build();
        return new MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                .setAvailablePlayerCommands(playbackOnly)
                .build();
    }

    private String str(int res) {
        return Lang.str(context, res);
    }

    /* ------------------------------------------------------------ éléments de navigation */

    private static MediaItem folder(String id, String title, @Nullable String subtitle, @Nullable String art,
                                    int type, boolean grid) {
        MediaMetadata.Builder md = new MediaMetadata.Builder()
                .setTitle(title)
                .setIsBrowsable(true)
                .setIsPlayable(false)
                .setMediaType(type);
        if (subtitle != null) md.setSubtitle(subtitle).setArtist(subtitle);
        if (art != null) md.setArtworkUri(Uri.parse(art));
        Bundle extras = new Bundle();
        extras.putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_BROWSABLE,
                grid ? MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_GRID_ITEM
                        : MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM);
        extras.putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_PLAYABLE,
                MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM);
        md.setExtras(extras);
        return new MediaItem.Builder().setMediaId(id).setMediaMetadata(md.build()).build();
    }

    private static MediaItem info(String id, String title) {
        MediaMetadata md = new MediaMetadata.Builder()
                .setTitle(title)
                .setIsBrowsable(false)
                .setIsPlayable(false)
                .build();
        return new MediaItem.Builder().setMediaId(id).setMediaMetadata(md).build();
    }

    /** Titre affiché dans une liste : identifiant portant son contexte, sans URL. */
    private static MediaItem browsableTrack(JSONObject track, String ctx, String ctxId) {
        String id = track.optString("id");
        MediaMetadata.Builder md = new MediaMetadata.Builder()
                .setTitle(track.optString("title"))
                .setArtist(track.optString("artist"))
                .setSubtitle(track.optString("artist"))
                .setAlbumTitle(track.optString("album"))
                .setIsBrowsable(false)
                .setIsPlayable(true)
                .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC);
        String art = JellyfinApi.imageUrl(track.optString("imageId", null), track.optString("imageTag", null), 300);
        if (art != null) md.setArtworkUri(Uri.parse(art));
        return new MediaItem.Builder()
                .setMediaId("t|" + ctx + "|" + ctxId + "|" + id)
                .setMediaMetadata(md.build())
                .build();
    }

    private MediaItem root() {
        return folder(ROOT, "Pulse", null, null, MediaMetadata.MEDIA_TYPE_FOLDER_MIXED, false);
    }

    private List<MediaItem> rootChildren() {
        if (!NativeSession.restore(context) || !JellyfinApi.isConfigured()) {
            return ImmutableList.of(info(NOT_SIGNED_IN, str(R.string.pulse_auto_sign_in)));
        }
        return ImmutableList.of(
                folder(CAT_RECENT, str(R.string.pulse_auto_recent), null, null,
                        MediaMetadata.MEDIA_TYPE_FOLDER_ALBUMS, true),
                folder(CAT_ALBUMS, str(R.string.pulse_auto_albums), null, null,
                        MediaMetadata.MEDIA_TYPE_FOLDER_ALBUMS, true),
                folder(CAT_PLAYLISTS, str(R.string.pulse_auto_playlists), null, null,
                        MediaMetadata.MEDIA_TYPE_FOLDER_PLAYLISTS, false),
                folder(CAT_LIKED, str(R.string.pulse_auto_liked), null, null,
                        MediaMetadata.MEDIA_TYPE_PLAYLIST, false));
    }

    /* ------------------------------------------------------------ requêtes Jellyfin */

    private MediaItem albumFolder(JSONObject a) {
        String id = a.optString("Id");
        JSONObject tags = a.optJSONObject("ImageTags");
        String tag = tags != null ? tags.optString("Primary", null) : null;
        return folder("album|" + id, a.optString("Name"), a.optString("AlbumArtist", null),
                JellyfinApi.imageUrl(id, tag, 300), MediaMetadata.MEDIA_TYPE_ALBUM, false);
    }

    private List<MediaItem> albums(int page, int pageSize) throws Exception {
        JSONArray arr = JellyfinApi.items(JellyfinApi.params(
                "IncludeItemTypes", "MusicAlbum",
                "SortBy", "SortName",
                "SortOrder", "Ascending",
                "StartIndex", String.valueOf(page * pageSize),
                "Limit", String.valueOf(pageSize)));
        List<MediaItem> out = new ArrayList<>();
        for (int i = 0; i < arr.length(); i++) out.add(albumFolder(arr.getJSONObject(i)));
        return out;
    }

    private List<MediaItem> recentAlbums() throws Exception {
        JSONArray played = JellyfinApi.items(JellyfinApi.params(
                "IncludeItemTypes", "Audio",
                "SortBy", "DatePlayed",
                "SortOrder", "Descending",
                "Filters", "IsPlayed",
                "Limit", "80"));
        Set<String> ids = new LinkedHashSet<>();
        for (int i = 0; i < played.length() && ids.size() < 24; i++) {
            String albumId = played.getJSONObject(i).optString("AlbumId", "");
            if (!albumId.isEmpty()) ids.add(albumId);
        }
        if (ids.isEmpty()) return new ArrayList<>();
        JSONArray arr = JellyfinApi.items(JellyfinApi.params(
                "Ids", TextUtils.join(",", ids),
                "IncludeItemTypes", "MusicAlbum"));
        Map<String, MediaItem> byId = new ConcurrentHashMap<>();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject a = arr.getJSONObject(i);
            byId.put(a.optString("Id"), albumFolder(a));
        }
        List<MediaItem> out = new ArrayList<>();
        for (String id : ids) if (byId.containsKey(id)) out.add(byId.get(id));
        return out;
    }

    private List<MediaItem> playlists() throws Exception {
        JSONArray arr = JellyfinApi.items(JellyfinApi.params(
                "IncludeItemTypes", "Playlist",
                "MediaTypes", "Audio",
                "SortBy", "SortName",
                "SortOrder", "Ascending"));
        List<MediaItem> out = new ArrayList<>();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject p = arr.getJSONObject(i);
            String id = p.optString("Id");
            JSONObject tags = p.optJSONObject("ImageTags");
            String tag = tags != null ? tags.optString("Primary", null) : null;
            out.add(folder("playlist|" + id, p.optString("Name"), null,
                    tag != null ? JellyfinApi.imageUrl(id, tag, 300) : null,
                    MediaMetadata.MEDIA_TYPE_PLAYLIST, false));
        }
        return out;
    }

    /** Titres d'un contexte, au format de l'interface (Track). */
    private List<JSONObject> contextTracks(String ctx, String ctxId) throws Exception {
        JSONArray arr;
        switch (ctx) {
            case "album":
                arr = JellyfinApi.items(JellyfinApi.params(
                        "ParentId", ctxId,
                        "IncludeItemTypes", "Audio",
                        "SortBy", "ParentIndexNumber,IndexNumber,SortName",
                        "SortOrder", "Ascending",
                        "Fields", JellyfinApi.TRACK_FIELDS));
                break;
            case "playlist": {
                JSONObject r = JellyfinApi.get("/Playlists/" + Uri.encode(ctxId) + "/Items", JellyfinApi.params(
                        "userId", AuthConfig.userId(),
                        "Fields", JellyfinApi.TRACK_FIELDS,
                        "EnableImageTypes", "Primary",
                        "ImageTypeLimit", "1"));
                arr = r.optJSONArray("Items");
                if (arr == null) arr = new JSONArray();
                break;
            }
            case "liked":
                arr = JellyfinApi.items(JellyfinApi.params(
                        "IncludeItemTypes", "Audio",
                        "Filters", "IsFavorite",
                        "SortBy", "DateCreated",
                        "SortOrder", "Descending",
                        "Limit", "500",
                        "Fields", JellyfinApi.TRACK_FIELDS));
                break;
            default:
                arr = new JSONArray();
        }
        List<JSONObject> out = new ArrayList<>();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject raw = arr.getJSONObject(i);
            if (!"Audio".equals(raw.optString("Type", "Audio"))) continue;
            out.add(JellyfinApi.toTrack(context, raw));
        }
        return out;
    }

    private List<JSONObject> searchTracks(String query, int limit) throws Exception {
        JSONArray arr = JellyfinApi.items(JellyfinApi.params(
                "searchTerm", query,
                "IncludeItemTypes", "Audio",
                "Limit", String.valueOf(limit),
                "Fields", JellyfinApi.TRACK_FIELDS));
        List<JSONObject> out = new ArrayList<>();
        for (int i = 0; i < arr.length(); i++) out.add(JellyfinApi.toTrack(context, arr.getJSONObject(i)));
        return out;
    }

    private List<MediaItem> playable(List<JSONObject> tracks) throws Exception {
        List<MediaItem> out = new ArrayList<>(tracks.size());
        for (JSONObject t : tracks) out.add(NativePlayerPlugin.toMediaItem(JellyfinApi.queueItem(context, t)));
        return out;
    }

    private static <T> List<T> pageOf(List<T> all, int page, int pageSize) {
        int from = Math.min(all.size(), Math.max(0, page) * Math.max(1, pageSize));
        int to = Math.min(all.size(), from + Math.max(1, pageSize));
        return new ArrayList<>(all.subList(from, to));
    }

    /* ------------------------------------------------------------ navigation (Android Auto) */

    @Override
    public ListenableFuture<LibraryResult<MediaItem>> onGetLibraryRoot(
            MediaLibrarySession session, MediaSession.ControllerInfo browser, @Nullable LibraryParams params) {
        if (!canBrowse(browser)) return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_PERMISSION_DENIED));
        Bundle extras = new Bundle();
        extras.putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_BROWSABLE,
                MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_GRID_ITEM);
        extras.putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_PLAYABLE,
                MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM);
        LibraryParams out = new LibraryParams.Builder().setExtras(extras).build();
        return Futures.immediateFuture(LibraryResult.ofItem(root(), out));
    }

    @Override
    public ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> onGetChildren(
            MediaLibrarySession session, MediaSession.ControllerInfo browser, String parentId,
            int page, int pageSize, @Nullable LibraryParams params) {
        if (!canBrowse(browser)) return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_PERMISSION_DENIED));
        if (ROOT.equals(parentId)) {
            return Futures.immediateFuture(LibraryResult.ofItemList(rootChildren(), params));
        }
        return io.submit(() -> {
            try {
                if (!NativeSession.restore(context)) return LibraryResult.ofError(SessionError.ERROR_INVALID_STATE);
                List<MediaItem> children;
                if (CAT_ALBUMS.equals(parentId)) {
                    children = albums(page, pageSize);
                } else {
                    List<MediaItem> all;
                    if (CAT_RECENT.equals(parentId)) all = recentAlbums();
                    else if (CAT_PLAYLISTS.equals(parentId)) all = playlists();
                    else if (CAT_LIKED.equals(parentId)) all = tracksAsItems("liked", "");
                    else if (parentId.startsWith("album|")) all = tracksAsItems("album", parentId.substring(6));
                    else if (parentId.startsWith("playlist|")) all = tracksAsItems("playlist", parentId.substring(9));
                    else return LibraryResult.ofError(SessionError.ERROR_BAD_VALUE);
                    children = pageOf(all, page, pageSize);
                }
                return LibraryResult.ofItemList(children, params);
            } catch (Exception e) {
                Log.w(TAG, "Navigation impossible : " + parentId, e);
                return LibraryResult.ofError(SessionError.ERROR_IO);
            }
        });
    }

    private List<MediaItem> tracksAsItems(String ctx, String ctxId) throws Exception {
        List<MediaItem> out = new ArrayList<>();
        for (JSONObject t : contextTracks(ctx, ctxId)) out.add(browsableTrack(t, ctx, ctxId));
        return out;
    }

    @Override
    public ListenableFuture<LibraryResult<MediaItem>> onGetItem(
            MediaLibrarySession session, MediaSession.ControllerInfo browser, String mediaId) {
        if (!canBrowse(browser)) return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_PERMISSION_DENIED));
        if (ROOT.equals(mediaId)) return Futures.immediateFuture(LibraryResult.ofItem(root(), null));
        for (MediaItem item : rootChildren()) {
            if (item.mediaId.equals(mediaId)) return Futures.immediateFuture(LibraryResult.ofItem(item, null));
        }
        return io.submit(() -> {
            try {
                String[] parts = mediaId.split("\\|", -1);
                if (parts.length == 2 && "album".equals(parts[0])) {
                    return LibraryResult.ofItem(albumFolder(JellyfinApi.item(parts[1])), null);
                }
                if (parts.length == 2 && "playlist".equals(parts[0])) {
                    JSONObject p = JellyfinApi.item(parts[1]);
                    return LibraryResult.ofItem(folder(mediaId, p.optString("Name"), null, null,
                            MediaMetadata.MEDIA_TYPE_PLAYLIST, false), null);
                }
                if (parts.length == 4 && "t".equals(parts[0])) {
                    JSONObject track = JellyfinApi.toTrack(context, JellyfinApi.item(parts[3]));
                    return LibraryResult.ofItem(browsableTrack(track, parts[1], parts[2]), null);
                }
                return LibraryResult.ofError(SessionError.ERROR_BAD_VALUE);
            } catch (Exception e) {
                return LibraryResult.ofError(SessionError.ERROR_IO);
            }
        });
    }

    @Override
    public ListenableFuture<LibraryResult<Void>> onSearch(
            MediaLibrarySession session, MediaSession.ControllerInfo browser, String query,
            @Nullable LibraryParams params) {
        if (!canBrowse(browser)) return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_PERMISSION_DENIED));
        io.execute(() -> {
            List<MediaItem> items = new ArrayList<>();
            try {
                if (NativeSession.restore(context)) {
                    for (JSONObject t : searchTracks(query, 30)) items.add(browsableTrack(t, "search", ""));
                }
            } catch (Exception e) {
                Log.w(TAG, "Recherche impossible", e);
            }
            searchResults.put(query, items);
            main.post(() -> session.notifySearchResultChanged(browser, query, items.size(), params));
        });
        return Futures.immediateFuture(LibraryResult.ofVoid());
    }

    @Override
    public ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> onGetSearchResult(
            MediaLibrarySession session, MediaSession.ControllerInfo browser, String query,
            int page, int pageSize, @Nullable LibraryParams params) {
        if (!canBrowse(browser)) return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_PERMISSION_DENIED));
        List<MediaItem> all = searchResults.get(query);
        if (all == null) all = new ArrayList<>();
        return Futures.immediateFuture(LibraryResult.ofItemList(pageOf(all, page, pageSize), params));
    }

    /* ------------------------------------------------------------ file de lecture */

    private static boolean hasUri(MediaItem item) {
        return item.localConfiguration != null || item.requestMetadata.mediaUri != null;
    }

    /** Titres envoyés par l'interface de Pulse : URL déjà construites, uniquement en HTTPS. */
    private List<MediaItem> resolveOwn(List<MediaItem> mediaItems) {
        List<MediaItem> resolved = new ArrayList<>(mediaItems.size());
        for (MediaItem item : mediaItems) {
            Uri uri = item.localConfiguration != null ? item.localConfiguration.uri : item.requestMetadata.mediaUri;
            if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())) {
                throw new SecurityException("URL de lecture non HTTPS refusée");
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
        return resolved;
    }

    /** Un identifiant de la bibliothèque → file complète + position de départ. */
    private MediaSession.MediaItemsWithStartPosition resolveLibrary(MediaItem requested, long startPositionMs)
            throws Exception {
        if (!NativeSession.restore(context)) throw new IllegalStateException("Pulse n'est pas connecté");
        String mediaId = requested.mediaId;
        String query = requested.requestMetadata.searchQuery;

        if (mediaId.isEmpty() && query != null && !query.trim().isEmpty()) {
            // « Joue … sur Pulse » : résultats de recherche, dans l'ordre.
            List<MediaItem> items = playable(searchTracks(query.trim(), 50));
            if (items.isEmpty()) throw new IllegalArgumentException("Aucun résultat");
            return new MediaSession.MediaItemsWithStartPosition(items, 0, 0);
        }

        String[] parts = mediaId.split("\\|", -1);
        if (parts.length == 4 && "t".equals(parts[0])) {
            String ctx = parts[1];
            String trackId = parts[3];
            List<JSONObject> tracks = "search".equals(ctx)
                    ? new ArrayList<>()
                    : contextTracks(ctx, parts[2]);
            if (tracks.isEmpty()) tracks.add(JellyfinApi.toTrack(context, JellyfinApi.item(trackId)));
            int start = 0;
            for (int i = 0; i < tracks.size(); i++) {
                if (trackId.equals(tracks.get(i).optString("id"))) {
                    start = i;
                    break;
                }
            }
            return new MediaSession.MediaItemsWithStartPosition(playable(tracks), start, startPositionMs);
        }
        if (parts.length == 2 && ("album".equals(parts[0]) || "playlist".equals(parts[0]))) {
            return new MediaSession.MediaItemsWithStartPosition(playable(contextTracks(parts[0], parts[1])), 0, 0);
        }
        if (CAT_LIKED.equals(mediaId)) {
            return new MediaSession.MediaItemsWithStartPosition(playable(contextTracks("liked", "")), 0, 0);
        }
        throw new IllegalArgumentException("Élément inconnu : " + mediaId);
    }

    @Override
    public ListenableFuture<List<MediaItem>> onAddMediaItems(
            MediaSession mediaSession, MediaSession.ControllerInfo controller, List<MediaItem> mediaItems) {
        if (isSelf(controller)) {
            try {
                return Futures.immediateFuture(resolveOwn(mediaItems));
            } catch (SecurityException e) {
                return Futures.immediateFailedFuture(e);
            }
        }
        if (!canBrowse(controller)) return Futures.immediateFailedFuture(new SecurityException("Non autorisé"));
        return io.submit(() -> {
            List<MediaItem> out = new ArrayList<>();
            for (MediaItem item : mediaItems) out.addAll(resolveLibrary(item, 0).mediaItems);
            return out;
        });
    }

    @Override
    public ListenableFuture<MediaSession.MediaItemsWithStartPosition> onSetMediaItems(
            MediaSession mediaSession, MediaSession.ControllerInfo controller, List<MediaItem> mediaItems,
            int startIndex, long startPositionMs) {
        if (isSelf(controller) && !mediaItems.isEmpty() && hasUri(mediaItems.get(0))) {
            try {
                return Futures.immediateFuture(
                        new MediaSession.MediaItemsWithStartPosition(resolveOwn(mediaItems), startIndex, startPositionMs));
            } catch (SecurityException e) {
                return Futures.immediateFailedFuture(e);
            }
        }
        if (!canBrowse(controller)) return Futures.immediateFailedFuture(new SecurityException("Non autorisé"));
        return io.submit(() -> {
            if (mediaItems.size() == 1) return resolveLibrary(mediaItems.get(0), startPositionMs);
            List<MediaItem> out = new ArrayList<>();
            for (MediaItem item : mediaItems) out.addAll(resolveLibrary(item, 0).mediaItems);
            return new MediaSession.MediaItemsWithStartPosition(out, Math.max(0, startIndex), startPositionMs);
        });
    }
}
