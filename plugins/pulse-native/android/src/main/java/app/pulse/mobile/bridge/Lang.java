package app.pulse.mobile.bridge;

import android.content.Context;
import android.content.res.Configuration;

import java.util.Locale;

/** Textes natifs (widget, Android Auto) dans la langue choisie dans Pulse, même si elle diffère du téléphone. */
final class Lang {

    private Lang() {}

    static Context localized(Context base) {
        String lang = NativeSession.language(base);
        if (!"fr".equals(lang) && !"en".equals(lang)) return base;
        Configuration config = new Configuration(base.getResources().getConfiguration());
        config.setLocale(Locale.forLanguageTag(lang));
        return base.createConfigurationContext(config);
    }

    static String str(Context ctx, int resId) {
        return localized(ctx).getString(resId);
    }
}
