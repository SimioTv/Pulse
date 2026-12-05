package app.pulse.mobile.bridge;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONObject;

import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;

/**
 * Synchronisation du profil : vérifie de temps en temps, en arrière-plan, si un nouvel appareil
 * demande à rejoindre le profil, et prévient par une notification locale (pas de Google, pas de push).
 *
 *  - Toutes les 30 minutes environ (minimum Android : 15), seulement avec du réseau ; Android regroupe
 *    ces réveils avec ceux des autres apps pour économiser la batterie.
 *  - Une seule requête : l'index chiffré-à-moitié du profil (/DisplayPreferences/pulse-sync), avec la session
 *    déjà enregistrée par Pulse (NativeSession, chiffrée par le Keystore), vers le serveur configuré seulement.
 *  - Lecture seule : rien n'est approuvé ici. La notification ouvre Pulse, qui affiche la demande et le code.
 *  - Texte générique : le nom de l'appareil (fourni par le serveur) n'est pas repris dans la notification.
 */
final class SyncWatch {

    private static final String TAG = "PulseSyncWatch";
    static final int JOB_ID = 0x5075_1001;
    private static final int NOTIFICATION_ID = 0x5075_1002;
    private static final String CHANNEL_ID = "pulse_sync";
    private static final String PREFS = "pulse_sync_watch";
    private static final String INDEX_DOC = "pulse-sync";
    /** Une demande plus ancienne est sans doute abandonnée : pas de notification. */
    private static final long MAX_AGE_MS = 24L * 60 * 60 * 1000;

    /** Pulse est à l'écran : il affiche lui-même la demande, inutile de notifier. */
    static volatile boolean foreground = false;

    private SyncWatch() {}

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Active ou arrête la vérification. `doc` : document de cet appareil (pulse-sync-…). */
    static void configure(Context ctx, boolean enabled, String doc) {
        JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        if (!enabled || doc == null || !doc.matches("pulse-sync-[A-Za-z0-9_-]{22}")) {
            js.cancel(JOB_ID);
            prefs(ctx).edit().clear().apply();
            return;
        }
        prefs(ctx).edit().putString("doc", doc).apply();
        if (js.getPendingJob(JOB_ID) != null) return;
        JobInfo job = new JobInfo.Builder(JOB_ID, new ComponentName(ctx, SyncWatchJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(30L * 60 * 1000, 15L * 60 * 1000)
                .setPersisted(true)
                .build();
        js.schedule(job);
    }

    static boolean canNotify(Context ctx) {
        return NotificationManagerCompat.from(ctx).areNotificationsEnabled();
    }

    /** Une vérification (sur un fil d'arrière-plan). */
    static void check(Context ctx) {
        SharedPreferences p = prefs(ctx);
        String myDoc = p.getString("doc", null);
        if (myDoc == null || !NativeSession.restore(ctx) || !JellyfinApi.isConfigured()) return;
        try {
            JSONObject dto = JellyfinApi.get("/DisplayPreferences/" + INDEX_DOC,
                    JellyfinApi.params("userId", AuthConfig.userId(), "client", "pulse"));
            JSONObject prefs = dto.optJSONObject("CustomPrefs");
            if (prefs == null) return;
            // Seul un appareil déjà approuvé peut autoriser : sinon, rien à signaler.
            JSONObject me = entry(prefs, myDoc);
            if (me == null || !"ok".equals(me.optString("s"))) return;

            long now = System.currentTimeMillis();
            Set<String> pending = new HashSet<>();
            for (Iterator<String> it = prefs.keys(); it.hasNext(); ) {
                String k = it.next();
                if (!k.startsWith("d.") || k.equals("d." + myDoc)) continue;
                JSONObject e = entry(prefs, k.substring(2));
                if (e == null || !"pending".equals(e.optString("s"))) continue;
                long at = e.optLong("at", 0);
                if (at <= 0 || now - at > MAX_AGE_MS) continue;
                pending.add(k.substring(2) + "|" + at);
            }
            Set<String> seen = p.getStringSet("seen", new HashSet<>());
            boolean fresh = false;
            for (String s : pending) if (!seen.contains(s)) fresh = true;
            // On ne garde que les demandes encore en cours : la liste reste minuscule.
            p.edit().putStringSet("seen", pending).apply();
            if (fresh && !foreground && canNotify(ctx)) notifyRequest(ctx);
        } catch (Exception e) {
            Log.w(TAG, "Vérification impossible : " + e.getMessage());
        }
    }

    private static JSONObject entry(JSONObject prefs, String doc) {
        String raw = prefs.optString("d." + doc, null);
        if (raw == null || raw.length() > 1000) return null;
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return null;
        }
    }

    private static void notifyRequest(Context ctx) {
        Context l = Lang.localized(ctx);
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID,
                    l.getString(R.string.pulse_sync_channel), NotificationManager.IMPORTANCE_DEFAULT);
            nm.createNotificationChannel(ch);
        }
        Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent pi = null;
        if (launch != null) {
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            pi = PendingIntent.getActivity(ctx, 2, launch,
                    PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        }
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(R.drawable.pulse_ic_note)
                .setContentTitle(l.getString(R.string.pulse_sync_title))
                .setContentText(l.getString(R.string.pulse_sync_text))
                .setStyle(new NotificationCompat.BigTextStyle().bigText(l.getString(R.string.pulse_sync_text)))
                .setAutoCancel(true)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION);
        if (pi != null) b.setContentIntent(pi);
        try {
            NotificationManagerCompat.from(ctx).notify(NOTIFICATION_ID, b.build());
        } catch (SecurityException e) {
            // Autorisation retirée entre-temps : rien à faire.
        }
    }

    static void clearNotification(Context ctx) {
        NotificationManagerCompat.from(ctx).cancel(NOTIFICATION_ID);
    }
}
