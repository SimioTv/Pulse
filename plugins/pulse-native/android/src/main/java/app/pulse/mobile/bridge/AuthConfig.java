package app.pulse.mobile.bridge;

import android.net.Uri;

import androidx.annotation.Nullable;

/**
 * Identifiants de session Jellyfin gardés en mémoire pour le service de lecture.
 * Le jeton n'est jamais mis dans les URL : il est envoyé dans l'en-tête Authorization,
 * et uniquement vers l'hôte du serveur configuré, en HTTPS.
 */
public final class AuthConfig {

    private static volatile String serverUrl;
    private static volatile String host;
    private static volatile int port = -1;
    private static volatile String authHeader;
    private static volatile String userId;
    private static volatile String deviceId;

    private AuthConfig() {}

    public static synchronized void set(String server, String header, String user, @Nullable String device) {
        Uri uri = Uri.parse(server);
        if (!"https".equalsIgnoreCase(uri.getScheme())) {
            throw new IllegalArgumentException("Seules les connexions HTTPS sont autorisées");
        }
        String s = server;
        while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
        serverUrl = s;
        host = uri.getHost();
        port = uri.getPort();
        authHeader = header;
        userId = user;
        deviceId = device;
    }

    public static synchronized void clear() {
        serverUrl = null;
        host = null;
        port = -1;
        authHeader = null;
        userId = null;
        deviceId = null;
    }

    @Nullable
    public static String serverUrl() {
        return serverUrl;
    }

    @Nullable
    public static String authHeader() {
        return authHeader;
    }

    @Nullable
    public static String userId() {
        return userId;
    }

    @Nullable
    public static String deviceId() {
        return deviceId;
    }

    /** Renvoie l'en-tête d'authentification uniquement si l'URI pointe vers notre serveur, en HTTPS. */
    @Nullable
    public static String authHeaderFor(@Nullable Uri uri) {
        String h = authHeader;
        String expectedHost = host;
        if (uri == null || h == null || expectedHost == null) return null;
        if (!"https".equalsIgnoreCase(uri.getScheme())) return null;
        if (!expectedHost.equalsIgnoreCase(uri.getHost())) return null;
        int p = uri.getPort() == -1 ? 443 : uri.getPort();
        int expectedPort = port == -1 ? 443 : port;
        if (p != expectedPort) return null;
        return h;
    }
}
