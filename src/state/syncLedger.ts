import { LEDGER, sanitizeLedger, type Entry, type Ledger } from '../core/sync/merge';
import { vaultGet, vaultReady, vaultSet } from '../platform/vault';

/**
 * Registre local des changements synchronisés : chaque réglage commun, titre masqué, titre exclu ou épingle
 * modifié sur cet appareil est noté avec sa date. C'est ce registre qui est publié (chiffré) aux autres appareils.
 * Rangé dans le coffre chiffré.
 */
const KEY = 'sync.ledger';

/** Réglages communs à tous les appareils (le thème, la langue, la qualité restent propres à chacun). */
export const SHARED_SETTINGS = ['autoplay', 'normalize', 'crossfade', 'sleepFinishTrack', 'recapPopup'] as const;

let cache: Ledger | null = null;
let applying = false;
const subs = new Set<() => void>();

export function readLedger(): Ledger {
  if (!vaultReady()) return {};
  if (!cache) cache = sanitizeLedger(vaultGet(KEY));
  return cache;
}

function save() {
  vaultSet(KEY, cache);
}

/** Note un changement fait sur cet appareil (ignoré pendant l'application de changements distants). */
export function recordChange(key: string, v: unknown) {
  if (applying || !vaultReady()) return;
  const ledger = readLedger();
  ledger[key] = { v: v === undefined ? null : v, t: Date.now() };
  save();
  subs.forEach((s) => s());
}

/** Première synchronisation : l'état déjà présent sur cet appareil, daté « très ancien ». */
export function seedLedger(entries: Record<string, unknown>) {
  const ledger = readLedger();
  let changed = false;
  for (const [k, v] of Object.entries(entries)) {
    if (!ledger[k]) {
      ledger[k] = { v, t: 1 };
      changed = true;
    }
  }
  if (changed) save();
}

/**
 * Applique des changements venus d'autres appareils. `apply` modifie l'état local ; pendant ce temps
 * les changements ne sont pas re-notés comme locaux.
 */
export function applyRemote(entries: Ledger, apply: (key: string, e: Entry) => void) {
  const ledger = readLedger();
  applying = true;
  try {
    for (const [k, e] of Object.entries(entries)) {
      try {
        apply(k, e);
        ledger[k] = e;
      } catch {
        /* entrée inapplicable : ignorée */
      }
    }
  } finally {
    applying = false;
  }
  save();
}

export function isApplyingRemote() {
  return applying;
}

export function onLedgerChange(fn: () => void) {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

/** Date avant laquelle l'historique d'écoute a été effacé (sur n'importe quel appareil). */
export function journalClearedAt(): number {
  const e = readLedger()[LEDGER.journalCleared];
  return e && typeof e.v === 'number' ? e.v : 0;
}

export function resetLedger() {
  cache = {};
  save();
}
