package app.pulse.mobile.bridge;

import android.content.Context;
import android.content.res.Configuration;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/** Textes natifs (widget, Android Auto) dans la langue choisie dans Pulse, même si elle diffère du téléphone. */
final class Lang {

    private static final List<String> SUPPORTED = Arrays.asList("fr", "en", "es", "de", "pt", "it");

    private Lang() {}

    static Context localized(Context base) {
        String lang = NativeSession.language(base);
        if (!SUPPORTED.contains(lang)) return base;
        Configuration config = new Configuration(base.getResources().getConfiguration());
        config.setLocale(Locale.forLanguageTag(lang));
        return base.createConfigurationContext(config);
    }

    static String str(Context ctx, int resId) {
        return localized(ctx).getString(resId);
    }
}
