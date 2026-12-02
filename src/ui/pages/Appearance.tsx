import { useSettings, updateSettings } from '../../state/settings';
import { TopBar } from '../components/Detail';
import { IconCheck, IconHeart, IconPause, IconShuffle } from '../components/Icons';
import {
  BRAND_ACCENTS,
  THEMES,
  TEXT_SCALES,
  WALLPAPER_ACCENT,
  ensureContrast,
  isLightTheme,
  resolveAccent,
  resolveTheme,
  themeInfo,
  type Corners,
} from '../theme/appearance';
import { useSystemInfo } from '../../platform/systemUi';
import { BrandMark } from '../components/Brand';
import { t } from '../../i18n';

const DEFAULTS = {
  theme: 'nuit' as const,
  accent: '#FF4D5A',
  dynamicColors: true,
  textScale: 1,
  corners: 'soft' as const,
  reduceMotion: false,
};

const CORNERS: { id: Corners; label: string }[] = [
  { id: 'round', label: t('appearance.cornersRound') },
  { id: 'soft', label: t('appearance.cornersSoft') },
  { id: 'sharp', label: t('appearance.cornersSharp') },
];

/** Réglages d'apparence, avec un aperçu en direct. */
export function AppearancePage() {
  const s = useSettings();
  const sys = useSystemInfo();
  const shown = resolveTheme(s.theme, sys.dark);
  const theme = themeInfo(shown);
  const accent = resolveAccent(s.accent, isLightTheme(shown), sys);
  const wallpaper = s.accent === WALLPAPER_ACCENT;
  const hasWallpaper = Boolean(sys.accentDark);
  const custom = !wallpaper && !BRAND_ACCENTS.some((a) => a.value.toLowerCase() === s.accent.toLowerCase());
  const adjusted = ensureContrast(accent, theme.bg).toLowerCase() !== accent.toLowerCase();

  return (
    <div className="page page--settings">
      <TopBar title={t('appearance.title')} color="var(--bg-elev)" />
      <header className="page-head page-head--spaced">
        <h1>{t('appearance.title')}</h1>
      </header>

      {/* Aperçu en direct */}
      <div className="preview" aria-hidden="true">
        <div className="preview__hero">
          <BrandMark />
          <div className="preview__text">
            <strong>{t('appearance.previewAlbum')}</strong>
            <small>{t('common.artist')} · 2026</small>
          </div>
        </div>
        <div className="preview__row">
          <span className="chip is-active">{t('library.all')}</span>
          <span className="chip">{t('library.albums')}</span>
          <span className="preview__spacer" />
          <IconShuffle size={22} className="accent" />
          <span className="play-btn preview__play">
            <IconPause size={20} />
          </span>
        </div>
        <div className="preview__track">
          <span className="preview__num accent">1</span>
          <div className="preview__text">
            <strong className="accent">{t('appearance.previewTrack')}</strong>
            <small>
              <IconHeart size={12} filled className="accent" /> {t('common.artist')}
            </small>
          </div>
          <span className="switch is-on" />
        </div>
      </div>

      <section className="settings-group">
        <h2>{t('appearance.theme')}</h2>
        <div className="theme-grid">
          {THEMES.map((th) => (
            <button
              key={th.id}
              className={`theme-card ${s.theme === th.id ? 'is-active' : ''}`}
              onClick={() => updateSettings({ theme: th.id })}
            >
              <span
                className="theme-card__swatch"
                style={{
                  background: th.id === 'auto' ? `linear-gradient(135deg, ${th.surface} 50%, ${th.bg} 50%)` : th.bg,
                }}
              >
                <span style={{ background: th.id === 'auto' ? 'transparent' : th.surface }} />
                <span style={{ background: accent }} />
              </span>
              <strong>{th.name}</strong>
              <small>{th.hint}</small>
              {s.theme === th.id && <IconCheck size={18} className="theme-card__check" />}
            </button>
          ))}
        </div>
      </section>

      <section className="settings-group">
        <h2>{t('appearance.accent')}</h2>
        <div className="settings-card accent-card">
          <div className="accent-grid">
            {hasWallpaper && (
              <button
                className={`accent-swatch ${wallpaper ? 'is-active' : ''}`}
                onClick={() => updateSettings({ accent: WALLPAPER_ACCENT })}
              >
                <span
                  style={{ background: `linear-gradient(135deg, ${sys.accentDark} 50%, ${sys.accentLight} 50%)` }}
                />
                <small>{t('accent.wallpaper')}</small>
              </button>
            )}
            {BRAND_ACCENTS.map((a) => (
              <button
                key={a.value}
                className={`accent-swatch ${s.accent.toLowerCase() === a.value.toLowerCase() ? 'is-active' : ''}`}
                onClick={() => updateSettings({ accent: a.value })}
              >
                <span style={{ background: a.value }} />
                <small>{a.name}</small>
              </button>
            ))}
            <label className={`accent-swatch accent-swatch--custom ${custom ? 'is-active' : ''}`}>
              <span style={custom ? { background: accent } : undefined}>
                <input
                  type="color"
                  value={accent.length === 7 ? accent : '#ff4d5a'}
                  onChange={(e) => updateSettings({ accent: e.target.value.toUpperCase() })}
                  aria-label={t('appearance.customColor')}
                />
              </span>
              <small>{t('appearance.customShort')}</small>
            </label>
          </div>
          {adjusted && <p className="settings-note">{t('appearance.adjusted', { theme: theme.name })}</p>}
        </div>
        <div className="settings-card">
          <button
            className="srow srow--btn"
            role="switch"
            aria-checked={s.dynamicColors}
            onClick={() => updateSettings({ dynamicColors: !s.dynamicColors })}
          >
            <div className="srow__text">
              <span>{t('appearance.dynamic')}</span>
              <small>{t('appearance.dynamicHint')}</small>
            </div>
            <span className={`switch ${s.dynamicColors ? 'is-on' : ''}`} />
          </button>
        </div>
      </section>

      <section className="settings-group">
        <h2>{t('appearance.readability')}</h2>
        <div className="settings-card">
          <div className="srow srow--stack">
            <div className="srow__text">
              <span>{t('appearance.textSize')}</span>
            </div>
            <div className="segmented">
              {TEXT_SCALES.map((k) => (
                <button
                  key={k}
                  className={s.textScale === k ? 'is-active' : ''}
                  onClick={() => updateSettings({ textScale: k })}
                  style={{ fontSize: `${15 * k}px` }}
                  aria-label={`${Math.round(k * 100)} %`}
                >
                  Aa
                </button>
              ))}
            </div>
          </div>
          <div className="srow srow--stack">
            <div className="srow__text">
              <span>{t('appearance.corners')}</span>
            </div>
            <div className="segmented">
              {CORNERS.map((c) => (
                <button
                  key={c.id}
                  className={s.corners === c.id ? 'is-active' : ''}
                  onClick={() => updateSettings({ corners: c.id })}
                >
                  <span className={`corner-icon corner-icon--${c.id}`} />
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <button
            className="srow srow--btn"
            role="switch"
            aria-checked={s.reduceMotion}
            onClick={() => updateSettings({ reduceMotion: !s.reduceMotion })}
          >
            <div className="srow__text">
              <span>{t('appearance.reduceMotion')}</span>
              <small>{t('appearance.reduceMotionHint')}</small>
            </div>
            <span className={`switch ${s.reduceMotion ? 'is-on' : ''}`} />
          </button>
        </div>
      </section>

      <div className="settings-group">
        <button className="pill pill--block" onClick={() => updateSettings(DEFAULTS)}>
          {t('appearance.reset')}
        </button>
      </div>
    </div>
  );
}
