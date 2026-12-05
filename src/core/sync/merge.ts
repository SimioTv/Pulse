/**
 * Fusion des données synchronisées, sans conflit : chaque élément (un réglage, un titre masqué, une épingle…)
 * porte la date de sa dernière modification ; la plus récente l'emporte (« last writer wins »).
 * Les écoutes ne se fusionnent pas : chaque appareil publie les siennes et le récap les additionne.
 */

export interface Entry {
  /** Valeur (JSON). `null` = supprimé. */
  v: unknown;
  /** Date de la modification (ms). */
  t: number;
}

export type Ledger = Record<string, Entry>;

/** Préfixes des clés du registre. */
export const LEDGER = {
  setting: 's:',
  hidden: 'h:', // h:<album|playlist>:<id>:<trackId>
  excluded: 'x:', // x:<trackId>
  pin: 'p:', // p:<id>
  journalCleared: 'j:cleared',
} as const;

const MAX_KEY = 200;
const MAX_ENTRIES = 20_000;

export function isEntry(e: unknown): e is Entry {
  const x = e as Entry;
  return !!x && typeof x === 'object' && typeof x.t === 'number' && Number.isFinite(x.t) && 'v' in x;
}

/** Garde seulement les entrées bien formées (données venant d'un autre appareil). */
export function sanitizeLedger(input: unknown): Ledger {
  const out: Ledger = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  let n = 0;
  for (const [k, e] of Object.entries(input as Record<string, unknown>)) {
    if (n >= MAX_ENTRIES) break;
    if (k.length > MAX_KEY || !/^[sxphj]:/.test(k)) continue;
    if (!isEntry(e)) continue;
    const v = e.v;
    if (v !== null && !['string', 'number', 'boolean'].includes(typeof v)) continue;
    out[k] = { v, t: e.t };
    n++;
  }
  return out;
}

/**
 * Entrées distantes plus récentes que les locales : ce sont les changements à appliquer ici.
 * Une date dans le futur (horloge déréglée) est ramenée à maintenant pour ne pas bloquer les changements suivants.
 */
export function newerEntries(local: Ledger, remote: Ledger, now = Date.now()): Ledger {
  const out: Ledger = {};
  for (const [k, e] of Object.entries(remote)) {
    const t = Math.min(e.t, now);
    const mine = local[k];
    if (!mine || t > mine.t || (t === mine.t && JSON.stringify(e.v) > JSON.stringify(mine.v))) {
      out[k] = { v: e.v, t };
    }
  }
  return out;
}

/* ------------------------------------------------------------------ écoutes */

/** [début (ms), id du titre, durée écoutée (ms)] — même forme que le journal. */
export type ListenTuple = [number, string, number];

export interface MonthData {
  listens: ListenTuple[];
  tracks: Record<string, Record<string, unknown>>;
}

/** Contenu publié par un appareil (chiffré). */
export interface Payload {
  v: 1;
  at: number;
  ledger: Ledger;
  /** Écoutes de cet appareil, par mois « 2026-12 ». */
  journal: Record<string, MonthData>;
}

export function sanitizeMonth(m: unknown): MonthData | null {
  const x = m as MonthData;
  if (!x || typeof x !== 'object' || !Array.isArray(x.listens)) return null;
  const listens = x.listens.filter(
    (l): l is ListenTuple =>
      Array.isArray(l) &&
      l.length === 3 &&
      typeof l[0] === 'number' &&
      typeof l[1] === 'string' &&
      l[1].length <= 64 &&
      typeof l[2] === 'number',
  );
  const tracks: Record<string, Record<string, unknown>> = {};
  if (x.tracks && typeof x.tracks === 'object') {
    for (const [id, tr] of Object.entries(x.tracks)) {
      if (id.length <= 64 && tr && typeof tr === 'object' && !Array.isArray(tr)) {
        tracks[id] = tr as Record<string, unknown>;
      }
    }
  }
  return { listens, tracks };
}

export function sanitizePayload(input: unknown): Payload | null {
  const p = input as Payload;
  if (!p || typeof p !== 'object' || p.v !== 1) return null;
  const journal: Record<string, MonthData> = {};
  if (p.journal && typeof p.journal === 'object') {
    for (const [ym, m] of Object.entries(p.journal)) {
      if (!/^\d{4}-\d{2}$/.test(ym)) continue;
      const s = sanitizeMonth(m);
      if (s) journal[ym] = s;
    }
  }
  return { v: 1, at: typeof p.at === 'number' ? p.at : 0, ledger: sanitizeLedger(p.ledger), journal };
}

/** Découpe une longue chaîne en morceaux (une valeur de préférence Jellyfin peut être limitée en taille). */
export function chunk(s: string, size: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length; i += size) out.push(s.slice(i, i + size));
  return out.length ? out : [''];
}
