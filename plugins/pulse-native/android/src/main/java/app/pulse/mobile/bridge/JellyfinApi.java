package app.pulse.mobile.bridge;

import android.content.Context;
import android.net.Uri;

import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.offline.Download;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Accès minimal à Jellyfin depuis le natif (Android Auto), sans passer par l'interface.
 * Mêmes règles que l'app : HTTPS uniquement, jeton envoyé seulement à notre serveur, aucune redirection suivie.
 * Les titres sont convertis au même format JSON que l'interface (type Track) pour qu'elle puisse s'y resynchroniser.
 */
@OptIn(markerClass = UnstableApi.class)
final class JellyfinApi {

    static final String TRACK_FIELDS = "ParentId,Genres,DateCreated,MediaStreams";
    /** Taille maximale acceptée pour une réponse JSON (protège la mémoire contre un serveur défaillant). */
    private static final int MAX_JSON_BYTES = 8 * 1024 * 1024;
    private static final List<String> DIRECT_CODECS = Arrays.asList("mp3", "flac", "aac", "vorbis", "opus");
    private static final List<String> DIRECT_CONTAINERS =
            Arrays.asList("mp3", "flac", "ogg", "oga", "opus", "wav", "webm", "webma", "aac", "m4a");

    private JellyfinApi() {}

    static boolean isConfigured() {
        return AuthConfig.serverUrl() != null && AuthConfig.authHeader() != null;
    }

    /* ------------------------------------------------------------ HTTP */

    static Map<String, String> params(String... keyValues) {
        Map<String, String> m = new LinkedHashMap<>();
        for (int i = 0; i + 1 < keyValues.length; i += 2) {
            if (keyValues[i + 1] != null) m.put(keyValues[i], keyValues[i + 1]);
        }
        return m;
    }

    private static Uri buildUri(String path, @Nullable Map<String, String> params) throws IOException {
        String server = AuthConfig.serverUrl();
        if (server == null) throw new IOException("Pulse n'est pas connecté");
        Uri.Builder b = Uri.parse(server + path).buildUpon();
        if (params != null) {
            for (Map.Entry<String, String> e : params.entrySet()) b.appendQueryParameter(e.getKey(), e.getValue());
        }
        return b.build();
    }

    static JSONObject get(String path, @Nullable Map<String, String> params) throws IOException, JSONException {
        Uri uri = buildUri(path, params);
        String header = AuthConfig.authHeaderFor(uri);
        if (header == null) throw new IOException("Serveur non autorisé");
        HttpURLConnection c = (HttpURLConnection) new URL(uri.toString()).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15_000);
            c.setReadTimeout(30_000);
            c.setRequestProperty("Authorization", header);
            c.setRequestProperty("Accept", "application/json");
            int code = c.getResponseCode();
            if (code != 200) throw new IOException("HTTP " + code);
            try (InputStream in = c.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[16_384];
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    if (out.size() > MAX_JSON_BYTES) throw new IOException("Réponse trop volumineuse");
                }
                return new JSONObject(new String(out.toByteArray(), StandardCharsets.UTF_8));
            }
        } finally {
            c.disconnect();
        }
    }

    /** /Items avec les paramètres communs de l'app. */
    static JSONArray items(Map<String, String> extra) throws IOException, JSONException {
        Map<String, String> p = params(
                "userId", AuthConfig.userId(),
                "Recursive", "true",
                "EnableImageTypes", "Primary",
                "ImageTypeLimit", "1");
        p.putAll(extra);
        JSONArray arr = get("/Items", p).optJSONArray("Items");
        return arr != null ? arr : new JSONArray();
    }

    /** Un élément par son identifiant (deux routes selon la version de Jellyfin). */
    static JSONObject item(String id) throws IOException, JSONException {
        try {
            return get("/Items/" + Uri.encode(id), params("userId", AuthConfig.userId()));
        } catch (IOException e) {
            return get("/Users/" + Uri.encode(AuthConfig.userId()) + "/Items/" + Uri.encode(id), null);
        }
    }

    /* ------------------------------------------------------------ conversions */

    @Nullable
    static String imageUrl(@Nullable String id, @Nullable String tag, int size) {
        if (id == null) return null;
        try {
            return buildUri("/Items/" + Uri.encode(id) + "/Images/Primary", params(
                    "fillWidth", String.valueOf(size),
                    "fillHeight", String.valueOf(size),
                    "quality", "90",
                    "tag", tag)).toString();
        } catch (IOException e) {
            return null;
        }
    }

    private static long ticksToMs(JSONObject i) {
        return Math.round(i.optDouble("RunTimeTicks", 0) / 10_000.0);
    }

    @Nullable
    private static JSONObject audioStream(JSONObject i) {
        JSONArray streams = i.optJSONArray("MediaStreams");
        if (streams == null) return null;
        for (int k = 0; k < streams.length(); k++) {
            JSONObject s = streams.optJSONObject(k);
            if (s != null && "Audio".equals(s.optString("Type"))) return s;
        }
        return null;
    }

    /** Élément Jellyfin → titre au format de l'interface (type Track). */
    static JSONObject toTrack(Context ctx, JSONObject i) throws JSONException {
        JSONObject t = new JSONObject();
        t.put("id", i.getString("Id"));
        t.put("title", i.optString("Name", Lang.str(ctx, R.string.pulse_untitled)));
        JSONArray artists = i.optJSONArray("Artists");
        String artist = artists != null && artists.length() > 0 ? join(artists) : i.optString("AlbumArtist", "");
        t.put("artist", artist.isEmpty() ? Lang.str(ctx, R.string.pulse_unknown_artist) : artist);
        JSONArray artistItems = i.optJSONArray("ArtistItems");
        if (artistItems != null && artistItems.length() > 0) {
            t.put("artistId", artistItems.getJSONObject(0).optString("Id"));
        }
        if (i.has("AlbumArtist")) t.put("albumArtist", i.optString("AlbumArtist"));
        t.put("album", i.optString("Album", ""));
        if (i.has("AlbumId")) t.put("albumId", i.optString("AlbumId"));
        t.put("durationMs", ticksToMs(i));
        JSONObject tags = i.optJSONObject("ImageTags");
        String ownTag = tags != null ? tags.optString("Primary", "") : "";
        if (!ownTag.isEmpty()) {
            t.put("imageId", i.getString("Id"));
            t.put("imageTag", ownTag);
        } else if (i.has("AlbumId")) {
            t.put("imageId", i.optString("AlbumId"));
            if (i.has("AlbumPrimaryImageTag")) t.put("imageTag", i.optString("AlbumPrimaryImageTag"));
        }
        if (i.has("IndexNumber")) t.put("trackNumber", i.optInt("IndexNumber"));
        if (i.has("ParentIndexNumber")) t.put("discNumber", i.optInt("ParentIndexNumber"));
        JSONObject ud = i.optJSONObject("UserData");
        t.put("isFavorite", ud != null && ud.optBoolean("IsFavorite"));
        if (ud != null && ud.has("PlayCount")) t.put("playCount", ud.optInt("PlayCount"));
        if (i.has("ProductionYear")) t.put("year", i.optInt("ProductionYear"));
        if (i.has("NormalizationGain") && !i.isNull("NormalizationGain")) {
            t.put("gainDb", i.optDouble("NormalizationGain"));
        }
        JSONObject audio = audioStream(i);
        if (audio != null) {
            String codec = audio.optString("Codec", "");
            if (!codec.isEmpty()) t.put("codec", codec.toLowerCase(Locale.ROOT));
            if (audio.has("BitRate")) t.put("bitrate", audio.optLong("BitRate"));
        }
        String container = i.optString("Container", "");
        if (!container.isEmpty()) t.put("container", container.toLowerCase(Locale.ROOT));
        return t;
    }

    private static String join(JSONArray arr) {
        StringBuilder sb = new StringBuilder();
        for (int k = 0; k < arr.length(); k++) {
            if (k > 0) sb.append(", ");
            sb.append(arr.optString(k));
        }
        return sb.toString();
    }

    /* ------------------------------------------------------------ lecture */

    private static boolean canDirectPlay(JSONObject track) {
        String codec = track.optString("codec", "");
        if (!codec.isEmpty()) return DIRECT_CODECS.contains(codec) || codec.startsWith("pcm_");
        String container = track.optString("container", "");
        if (container.isEmpty()) return true;
        for (String c : container.split(",")) if (DIRECT_CONTAINERS.contains(c)) return true;
        return false;
    }

    /**
     * Titre → élément de file au même format que l'interface (NativeQueueItem) :
     * fichier téléchargé lu depuis le cache, sinon fichier d'origine ou flux HLS transcodé selon la qualité.
     */
    static JSONObject queueItem(Context ctx, JSONObject track) throws JSONException, IOException {
        String id = track.getString("id");
        JSONObject o = new JSONObject();
        o.put("id", id);

        Download download = null;
        try {
            download = DownloadUtil.downloadIndex(ctx).getDownload(id);
        } catch (IOException ignored) {
            // index illisible : on diffuse
        }
        if (download != null && download.state == Download.STATE_COMPLETED) {
            Uri real = DownloadUtil.resolve(download.request.uri);
            if (real == null) throw new IOException("Aucune session Jellyfin");
            o.put("url", real.toString());
            if (download.request.customCacheKey != null) o.put("cacheKey", download.request.customCacheKey);
            if (download.request.mimeType != null) o.put("mimeType", download.request.mimeType);
        } else {
            String quality = NativeSession.streamQuality(ctx);
            String device = AuthConfig.deviceId() != null ? AuthConfig.deviceId() : "pulse-android";
            if ("original".equals(quality) && canDirectPlay(track)) {
                o.put("url", buildUri("/Audio/" + Uri.encode(id) + "/stream", params(
                        "static", "true",
                        "MediaSourceId", id,
                        "DeviceId", device)).toString());
            } else {
                int kbps = "original".equals(quality) ? 320 : parseKbps(quality);
                String bitrate = String.valueOf(kbps * 1000);
                String playSession = UUID.randomUUID().toString().replace("-", "");
                o.put("url", buildUri("/Audio/" + Uri.encode(id) + "/main.m3u8", params(
                        "MediaSourceId", id,
                        "DeviceId", device,
                        "PlaySessionId", playSession,
                        "AudioCodec", "aac",
                        "AudioBitRate", bitrate,
                        "MaxStreamingBitrate", bitrate,
                        "TranscodingMaxAudioChannels", "2",
                        "SegmentContainer", "mp4",
                        "BreakOnNonKeyFrames", "true")).toString());
                o.put("mimeType", "application/x-mpegURL");
                o.put("playSessionId", playSession);
            }
        }
        if (track.has("gainDb")) o.put("gainDb", track.getDouble("gainDb"));
        o.put("title", track.optString("title"));
        o.put("artist", track.optString("artist"));
        o.put("album", track.optString("album"));
        o.put("albumArtist", track.optString("albumArtist", track.optString("artist")));
        String art = imageUrl(track.optString("imageId", null), track.optString("imageTag", null), 600);
        if (art != null) o.put("artworkUrl", art);
        o.put("track", track);
        return o;
    }

    private static int parseKbps(String quality) {
        try {
            int v = Integer.parseInt(quality);
            return v >= 64 && v <= 320 ? v : 320;
        } catch (NumberFormatException e) {
            return 320;
        }
    }
}
