import { useEffect, useState } from 'react';
import { appWindow } from '../../platform/desktop';
import { setSearchTerm, useSearchTerm } from '../../state/searchTerm';
import { t } from '../../i18n';
import { BrandWordmark } from '../components/Brand';
import { Avatar } from '../components/Actions';
import { IconBack, IconClose, IconHome, IconSearch } from '../components/Icons';
import { navigate, parse, useHash } from '../router';

/**
 * Barre du haut de Pulse pour Windows, à la place de la barre de titre de Windows (comme Spotify) :
 * logo, précédent / suivant, Accueil et recherche au centre, compte, puis réduire / agrandir / fermer.
 * Les zones vides servent à déplacer la fenêtre ; double-clic = agrandir ou restaurer.
 */
export function DesktopTopBar() {
  const hash = useHash();
  const route = parse(hash);
  const term = useSearchTerm();
  const [maximized, setMaximized] = useState(false);
  const win = appWindow();

  useEffect(() => {
    if (!win) return;
    let off: (() => void) | undefined;
    const check = () => void win.isMaximized().then(setMaximized, () => undefined);
    check();
    void win.onResized(check).then(
      (u) => (off = u),
      () => undefined,
    );
    return () => off?.();
  }, [win]);

  return (
    <header className="dtop" data-tauri-drag-region>
      <span className="dtop__brand" data-tauri-drag-region>
        <BrandWordmark />
      </span>
      <div className="dtop__history">
        <button className="icon-btn" onClick={() => history.back()} aria-label={t('common.back')}>
          <IconBack size={20} />
        </button>
        <button className="icon-btn dtop__fwd" onClick={() => history.forward()} aria-label={t('desktop.forward')}>
          <IconBack size={20} />
        </button>
      </div>
      <div className="dtop__center" data-tauri-drag-region>
        <button
          className={`dtop__home ${route.name === 'home' ? 'is-active' : ''}`}
          onClick={() => navigate('/home')}
          aria-label={t('nav.home')}
        >
          <IconHome filled={route.name === 'home'} size={22} />
        </button>
        <label className="dtop__search">
          <IconSearch size={20} />
          <input
            className="dtop__input"
            type="search"
            spellCheck={false}
            autoComplete="off"
            placeholder={t('search.placeholder')}
            value={term}
            onFocus={() => route.name !== 'search' && navigate('/search')}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              if (route.name !== 'search') navigate('/search');
            }}
            onKeyDown={(e) => e.key === 'Escape' && (e.target as HTMLInputElement).blur()}
          />
          {term ? (
            <button
              className="icon-btn small"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => setSearchTerm('')}
              aria-label={t('common.clear')}
            >
              <IconClose size={18} />
            </button>
          ) : (
            <kbd className="dtop__kbd">Ctrl K</kbd>
          )}
        </label>
      </div>
      <div className="dtop__end">
        <Avatar size={32} onClick={() => navigate('/settings')} />
        {win && (
          <div className="dtop__win">
            <button onClick={() => void win.minimize()} aria-label={t('desktop.minimize')}>
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M1 6h10" stroke="currentColor" strokeWidth="1" />
              </svg>
            </button>
            <button
              onClick={() => void win.toggleMaximize()}
              aria-label={maximized ? t('desktop.restore') : t('desktop.maximize')}
            >
              {maximized ? (
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor">
                  <rect x="1.5" y="3.5" width="7" height="7" />
                  <path d="M3.5 3.5V1.5h7v7h-2" />
                </svg>
              ) : (
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor">
                  <rect x="1.5" y="1.5" width="9" height="9" />
                </svg>
              )}
            </button>
            <button className="dtop__close" onClick={() => void win.close()} aria-label={t('desktop.close')}>
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M1.5 1.5l9 9M10.5 1.5l-9 9" stroke="currentColor" strokeWidth="1" />
              </svg>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
