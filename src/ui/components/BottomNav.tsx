import { navigate, parse, useHash } from '../router';
import { openCreateMenu } from './Actions';
import { IconHome, IconLibrary, IconPlus, IconSearch } from './Icons';
import { t } from '../../i18n';

export function BottomNav() {
  const route = parse(useHash());
  const tab =
    route.name === 'search' || route.name === 'genre'
      ? 'search'
      : route.name === 'library' ||
          route.name === 'settings' ||
          route.name === 'appearance' ||
          route.name === 'licenses' ||
          route.name === 'liked' ||
          route.name === 'browseArtists'
        ? 'library'
        : 'home';
  const go = (path: string, name: string) => {
    if (tab === name) {
      // Deuxième appui : remonte en haut de la page.
      document.querySelector('.content')?.scrollTo({ top: 0, behavior: 'smooth' });
      if (name === 'search') document.querySelector<HTMLInputElement>('.search-input')?.focus();
      return;
    }
    navigate(path);
  };
  return (
    <nav className="bottom-nav">
      <button className={tab === 'home' ? 'is-active' : ''} onClick={() => go('/home', 'home')}>
        <IconHome filled={tab === 'home'} />
        <span>{t('nav.home')}</span>
      </button>
      <button className={tab === 'search' ? 'is-active' : ''} onClick={() => go('/search', 'search')}>
        <IconSearch filled={tab === 'search'} />
        <span>{t('nav.search')}</span>
      </button>
      <button className={tab === 'library' ? 'is-active' : ''} onClick={() => go('/library', 'library')}>
        <IconLibrary filled={tab === 'library'} />
        <span>{t('nav.library')}</span>
      </button>
      <button onClick={openCreateMenu}>
        <IconPlus />
        <span>{t('nav.create')}</span>
      </button>
    </nav>
  );
}
