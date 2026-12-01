import { useSettings, updateSettings } from '../../state/settings';
import { TopBar } from '../components/Detail';
import { IconCheck, IconHeart, IconPause, IconShuffle } from '../components/Icons';
import { BRAND_ACCENTS, THEMES, TEXT_SCALES, ensureContrast, type Corners } from '../theme/appearance';
import mark from '../assets/pulse-mark.png';

const DEFAULTS = {
  theme: 'nuit' as const,
  accent: '#FF4D5A',
  dynamicColors: true,
  textScale: 1,
  corners: 'soft' as const,
  reduceMotion: false,
};

const CORNERS: { id: Corners; label: string }[] = [
  { id: 'round', label: 'Arrondis' },
  { id: 'soft', label: 'Doux' },
  { id: 'sharp', label: 'Nets' },
];

/** Réglages d'apparence, avec un aperçu en direct. */
export function AppearancePage() {
  const s = useSettings();
  const theme = THEMES.find((t) => t.id === s.theme) ?? THEMES[0];
  const custom = !BRAND_ACCENTS.some((a) => a.value.toLowerCase() === s.accent.toLowerCase());
  const adjusted = ensureContrast(s.accent, theme.bg).toLowerCase() !== s.accent.toLowerCase();

  return (
    <div className="page page--settings">
      <TopBar title="Apparence" color="var(--bg-elev)" />
      <header className="page-head page-head--spaced">
        <h1>Apparence</h1>
      </header>

      {/* Aperçu en direct */}
      <div className="preview" aria-hidden="true">
        <div className="preview__hero">
          <img src={mark} alt="" />
          <div className="preview__text">
            <strong>Ton album préféré</strong>
            <small>Artiste · 2026</small>
          </div>
        </div>
        <div className="preview__row">
          <span className="chip is-active">Tout</span>
          <span className="chip">Albums</span>
          <span className="preview__spacer" />
          <IconShuffle size={22} className="accent" />
          <span className="play-btn preview__play">
            <IconPause size={20} />
          </span>
        </div>
        <div className="preview__track">
          <span className="preview__num accent">1</span>
          <div className="preview__text">
            <strong className="accent">Titre en cours</strong>
            <small>
              <IconHeart size={12} filled className="accent" /> Artiste
            </small>
          </div>
          <span className="switch is-on" />
        </div>
      </div>

      <section className="settings-group">
        <h2>Thème</h2>
        <div className="theme-grid">
          {THEMES.map((t) => (
            <button
              key={t.id}
              className={`theme-card ${s.theme === t.id ? 'is-active' : ''}`}
              onClick={() => updateSettings({ theme: t.id })}
            >
              <span className="theme-card__swatch" style={{ background: t.bg }}>
                <span style={{ background: t.surface }} />
                <span style={{ background: s.accent }} />
              </span>
              <strong>{t.name}</strong>
              <small>{t.hint}</small>
              {s.theme === t.id && <IconCheck size={18} className="theme-card__check" />}
            </button>
          ))}
        </div>
      </section>

      <section className="settings-group">
        <h2>Couleur d’accent</h2>
        <div className="settings-card accent-card">
          <div className="accent-grid">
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
              <span style={custom ? { background: s.accent } : undefined}>
                <input
                  type="color"
                  value={s.accent.length === 7 ? s.accent : '#ff4d5a'}
                  onChange={(e) => updateSettings({ accent: e.target.value.toUpperCase() })}
                  aria-label="Couleur personnalisée"
                />
              </span>
              <small>Perso.</small>
            </label>
          </div>
          {adjusted && (
            <p className="settings-note">
              Cette couleur est éclaircie automatiquement dans les textes pour rester lisible sur le thème {theme.name}.
            </p>
          )}
        </div>
        <div className="settings-card">
          <button
            className="srow srow--btn"
            role="switch"
            aria-checked={s.dynamicColors}
            onClick={() => updateSettings({ dynamicColors: !s.dynamicColors })}
          >
            <div className="srow__text">
              <span>Couleurs dynamiques</span>
              <small>Fonds du lecteur et des albums teintés par la pochette</small>
            </div>
            <span className={`switch ${s.dynamicColors ? 'is-on' : ''}`} />
          </button>
        </div>
      </section>

      <section className="settings-group">
        <h2>Lisibilité</h2>
        <div className="settings-card">
          <div className="srow srow--stack">
            <div className="srow__text">
              <span>Taille du texte</span>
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
              <span>Style des coins</span>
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
              <span>Réduire les animations</span>
              <small>Transitions instantanées, sans effet élastique</small>
            </div>
            <span className={`switch ${s.reduceMotion ? 'is-on' : ''}`} />
          </button>
        </div>
      </section>

      <div className="settings-group">
        <button className="pill pill--block" onClick={() => updateSettings(DEFAULTS)}>
          Rétablir l’apparence Pulse
        </button>
      </div>
    </div>
  );
}
