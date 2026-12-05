package app.pulse.mobile.bridge;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** Réveil périodique d'Android pour SyncWatch (réseau requis). */
public class SyncWatchJob extends JobService {

    @Override
    public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            try {
                SyncWatch.check(getApplicationContext());
            } finally {
                jobFinished(params, false);
            }
        }, "pulse-sync-watch").start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return false;
    }
}
