import { isTabRoot, navigate, parse, sectionOf, useHash, type Tab } from '../router';
import { openCreateMenu } from './Actions';
import { IconHome, IconLibrary, IconPlus, IconSearch } from './Icons';
import { t } from '../../i18n';

// Une page de détail garde l'onglet d'où on l'a ouverte (un album ouvert depuis Bibliothèque reste sous Bibliothèque).
let lastTab: Tab = 'home';

export function BottomNav() {
  const route = parse(useHash());
  const own = sectionOf(route.name);
  if (own) lastTab = own;
  const tab = own ?? lastTab;
  const go = (path: string, name: string) => {
    if (own === name) {
      // Deuxième appui : remonte en haut de la page.
      document.querySelector('.content')?.scrollTo({ top: 0, behavior: 'smooth' });
      if (name === 'search') document.querySelector<HTMLInputElement>('.search-input')?.focus();
      return;
    }
    // D'un onglet à l'autre, on remplace la page : Retour ne repasse pas par chaque onglet visité.
    navigate(path, isTabRoot(route));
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
