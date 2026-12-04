/**
 * Langues de l'interface.
 * Chaque texte est déclaré une fois dans messages.ts (français et anglais) ; les autres langues sont dans
 * locales/, complètes : une traduction manquante est une erreur de typage.
 */
import { MESSAGES, type MessageKey, type Plural, type Translation } from './messages';
import { DE } from './locales/de';
import { ES } from './locales/es';
import { IT } from './locales/it';
import { PT } from './locales/pt';

export type Lang = 'fr' | 'en' | 'es' | 'de' | 'pt' | 'it';
const CODES: readonly Lang[] = ['fr', 'en', 'es', 'de', 'pt', 'it'];
const OTHERS: Partial<Record<Lang, Translation>> = { es: ES, de: DE, pt: PT, it: IT };
const LOCALES: Record<Lang, string> = {
  fr: 'fr-FR',
  en: 'en-GB',
  es: 'es-ES',
  de: 'de-DE',
  pt: 'pt-PT',
  it: 'it-IT',
};

export function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && (CODES as readonly string[]).includes(v);
}
export type LangSetting = 'auto' | Lang;
export type { MessageKey };

export const LANGS: { value: LangSetting; label: string }[] = [
  { value: 'auto', label: '' }, // libellé traduit à l'affichage
  { value: 'fr', label: 'Français' },
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Español' },
  { value: 'de', label: 'Deutsch' },
  { value: 'pt', label: 'Português' },
  { value: 'it', label: 'Italiano' },
];

/** Réglage enregistré, lu dès le chargement pour que les tout premiers textes soient déjà dans la bonne langue. */
function savedSetting(): LangSetting {
  try {
    const l = JSON.parse(localStorage.getItem('pulse.settings') ?? '{}').language;
    return isLang(l) ? l : 'auto';
  } catch {
    return 'auto';
  }
}

// Hors navigateur (tests) : français par défaut.
let lang: Lang = typeof window === 'undefined' ? 'fr' : resolveLang(savedSetting());

/** Langue effective : celle choisie, sinon celle du téléphone si Pulse la connaît, sinon l'anglais. */
export function resolveLang(setting: LangSetting, systemLang?: string): Lang {
  if (isLang(setting)) return setting;
  const sys = (systemLang ?? (typeof navigator !== 'undefined' ? navigator.language : 'fr')).toLowerCase();
  return CODES.find((c) => sys === c || sys.startsWith(c + '-')) ?? 'en';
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
  return LOCALES[lang];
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
  const entry: string | Plural =
    lang === 'fr' ? MESSAGES[key][0] : lang === 'en' ? MESSAGES[key][1] : (OTHERS[lang]?.[key] ?? MESSAGES[key][1]);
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
