import { locale, t } from '../i18n';
/** Formatage (indépendant de la plateforme et de l'interface). */

export function formatTime(ms: number) {
  if (!Number.isFinite(ms) || ms < 0) ms = 0;
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

export function formatLongDuration(ms: number) {
  const min = Math.round(ms / 60000);
  if (min < 60) return t('time.minutes', { m: min });
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? t('time.hoursMinutes', { h, m }) : t('time.hours', { h });
}

/** « il y a 2 minutes », « à l’instant »… dans la langue de l’interface. */
export function formatRelative(ts: number, now = Date.now()) {
  const sec = Math.round((ts - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  if (Math.abs(sec) < 45) return rtf.format(0, 'second');
  const min = Math.round(sec / 60);
  if (Math.abs(min) < 60) return rtf.format(min, 'minute');
  const h = Math.round(min / 60);
  if (Math.abs(h) < 24) return rtf.format(h, 'hour');
  return rtf.format(Math.round(h / 24), 'day');
}
