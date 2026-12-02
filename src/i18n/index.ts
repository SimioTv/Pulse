/**
 * Langues de l'interface.
 * Chaque texte est déclaré une seule fois dans messages.ts avec ses deux langues :
 * une traduction manquante est une erreur de typage.
 */
import { MESSAGES, type MessageKey, type Plural } from './messages';

export type Lang = 'fr' | 'en';
export type LangSetting = 'auto' | Lang;
export type { MessageKey };

export const LANGS: { value: LangSetting; label: string }[] = [
  { value: 'auto', label: '' }, // libellé traduit à l'affichage
  { value: 'fr', label: 'Français' },
  { value: 'en', label: 'English' },
];

/** Réglage enregistré, lu dès le chargement pour que les tout premiers textes soient déjà dans la bonne langue. */
function savedSetting(): LangSetting {
  try {
    const l = JSON.parse(localStorage.getItem('pulse.settings') ?? '{}').language;
    return l === 'fr' || l === 'en' ? l : 'auto';
  } catch {
    return 'auto';
  }
}

// Hors navigateur (tests) : français par défaut.
let lang: Lang = typeof window === 'undefined' ? 'fr' : resolveLang(savedSetting());

/** Langue effective : celle choisie, sinon celle du téléphone (français si elle commence par « fr », anglais sinon). */
export function resolveLang(setting: LangSetting, systemLang?: string): Lang {
  if (setting === 'fr' || setting === 'en') return setting;
  const sys = (systemLang ?? (typeof navigator !== 'undefined' ? navigator.language : 'fr')).toLowerCase();
  return sys.startsWith('fr') ? 'fr' : 'en';
}

export function setLang(next: Lang) {
  lang = next;
  if (typeof document !== 'undefined') document.documentElement.lang = next;
}

export function getLang(): Lang {
  return lang;
}

/** Locale pour les dates et nombres (Intl). */
export function locale() {
  return lang === 'fr' ? 'fr-FR' : 'en-GB';
}

const pluralRules: Partial<Record<Lang, Intl.PluralRules>> = {};
function pluralCategory(n: number) {
  const rules = (pluralRules[lang] ??= new Intl.PluralRules(locale()));
  return rules.select(n) === 'one' ? 'one' : 'other';
}

function isPlural(v: string | Plural): v is Plural {
  return typeof v === 'object';
}

/**
 * Texte traduit. Les variables s'écrivent {nom} ; pour un texte au pluriel, passer le nombre dans {n}.
 * Ex. t('library.tracks', { n: 3 }) → « 3 titres » / « 3 tracks ».
 */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const entry = MESSAGES[key][lang === 'fr' ? 0 : 1];
  let text: string;
  if (isPlural(entry)) {
    const n = typeof vars?.n === 'number' ? vars.n : 0;
    text = entry[pluralCategory(n)];
  } else {
    text = entry;
  }
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => {
    const v = vars[name];
    if (v === undefined) return m;
    // Seul le compteur {n} est formaté (1 234) ; une année ou un numéro reste tel quel.
    return name === 'n' && typeof v === 'number' ? v.toLocaleString(locale()) : String(v);
  });
}
