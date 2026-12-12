/**
 * Lever et coucher du soleil approximatifs, sans localisation : la position vient du fuseau horaire
 * du téléphone (coordonnées de sa ville de référence pour les fuseaux courants, sinon une estimation
 * à partir du décalage horaire). Précision de l'ordre d'une demi-heure, suffisante pour savoir s'il fait nuit.
 */

/** Ville de référence des fuseaux les plus courants pour les langues de Pulse. */
const ZONES: Record<string, [number, number]> = {
  'Europe/Paris': [48.86, 2.35],
  'Europe/Brussels': [50.85, 4.35],
  'Europe/Luxembourg': [49.61, 6.13],
  'Europe/Zurich': [47.37, 8.54],
  'Europe/Monaco': [43.73, 7.42],
  'Europe/Berlin': [52.52, 13.4],
  'Europe/Vienna': [48.21, 16.37],
  'Europe/Amsterdam': [52.37, 4.9],
  'Europe/Madrid': [40.42, -3.7],
  'Atlantic/Canary': [28.12, -15.43],
  'Europe/Lisbon': [38.72, -9.14],
  'Atlantic/Azores': [37.74, -25.67],
  'Europe/Rome': [41.9, 12.5],
  'Europe/London': [51.51, -0.13],
  'Europe/Dublin': [53.35, -6.26],
  'America/New_York': [40.71, -74.0],
  'America/Toronto': [43.65, -79.38],
  'America/Montreal': [45.5, -73.57],
  'America/Chicago': [41.88, -87.63],
  'America/Denver': [39.74, -104.99],
  'America/Los_Angeles': [34.05, -118.24],
  'America/Mexico_City': [19.43, -99.13],
  'America/Bogota': [4.71, -74.07],
  'America/Lima': [-12.05, -77.04],
  'America/Santiago': [-33.45, -70.67],
  'America/Argentina/Buenos_Aires': [-34.6, -58.38],
  'America/Sao_Paulo': [-23.55, -46.63],
  'America/Martinique': [14.6, -61.07],
  'America/Guadeloupe': [16.24, -61.53],
  'America/Cayenne': [4.94, -52.33],
  'Indian/Reunion': [-20.88, 55.45],
  'Pacific/Noumea': [-22.27, 166.46],
  'Pacific/Tahiti': [-17.53, -149.57],
  'Africa/Casablanca': [33.57, -7.59],
  'Africa/Algiers': [36.75, 3.06],
  'Africa/Tunis': [36.81, 10.18],
  'Africa/Dakar': [14.72, -17.47],
  'Africa/Abidjan': [5.36, -4.01],
  'Australia/Sydney': [-33.87, 151.21],
};

/** Latitude typique quand le fuseau n'est pas dans la liste. */
const REGION_LAT: Record<string, number> = {
  Europe: 48,
  America: 35,
  Africa: 5,
  Asia: 30,
  Australia: -30,
  Pacific: -15,
  Indian: -15,
  Atlantic: 35,
};

export function positionFor(timeZone: string, standardOffsetMinutes: number): [number, number] {
  const known = ZONES[timeZone];
  if (known) return known;
  const lat = REGION_LAT[timeZone.split('/')[0]] ?? 40;
  return [lat, Math.max(-180, Math.min(180, (standardOffsetMinutes / 60) * 15))];
}

const rad = Math.PI / 180;

/**
 * Lever et coucher (UTC, millisecondes) pour une date et une position (algorithme NOAA simplifié).
 * null quand le soleil ne se couche pas ou ne se lève pas ce jour-là (nuit ou jour polaire).
 */
export function sunTimes(date: Date, lat: number, lon: number): { rise: number; set: number } | null {
  const day0 = Date.UTC(date.getUTCFullYear(), 0, 0);
  const n = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - day0) / 86_400_000);
  const g = ((2 * Math.PI) / 365) * (n - 1);
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const cosH = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosH > 1 || cosH < -1) return null;
  const h = Math.acos(cosH) / rad;
  const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const rise = midnight + (720 - 4 * (lon + h) - eqTime) * 60_000;
  const set = midnight + (720 - 4 * (lon - h) - eqTime) * 60_000;
  return { rise, set };
}

/** Décalage « heure d'hiver » du fuseau, en minutes (le plus petit des deux décalages de l'année). */
function standardOffset(timeZone: string, year: number): number {
  const off = (d: Date) => {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' }).formatToParts(d);
    const m = parts.find((p) => p.type === 'timeZoneName')?.value.match(/GMT([+-]\d{1,2})(?::(\d{2}))?/);
    if (!m) return 0;
    const sign = m[1].startsWith('-') ? -1 : 1;
    return Number(m[1]) * 60 + sign * Number(m[2] ?? 0);
  };
  try {
    return Math.min(off(new Date(Date.UTC(year, 0, 15))), off(new Date(Date.UTC(year, 6, 15))));
  } catch {
    return 0;
  }
}

/** Fait-il nuit maintenant, là où se trouve le téléphone (d'après son fuseau horaire) ? */
export function isNight(now = new Date(), timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): boolean {
  const [lat, lon] = positionFor(timeZone ?? '', standardOffset(timeZone ?? 'UTC', now.getUTCFullYear()));
  const t = sunTimes(now, lat, lon);
  if (!t) {
    // Jour ou nuit polaire : nuit si le soleil reste sous l'horizon (hiver de l'hémisphère).
    const month = now.getUTCMonth();
    const winter = lat >= 0 ? month <= 1 || month >= 10 : month >= 4 && month <= 7;
    return winter;
  }
  const ms = now.getTime();
  return ms < t.rise || ms > t.set;
}
