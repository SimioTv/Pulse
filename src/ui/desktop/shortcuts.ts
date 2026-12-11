import { useEffect } from 'react';
import { isDesktop } from '../../platform/desktop';
import { usePlayer } from '../../state/player';
import { closeTopOverlay } from '../overlays';
import { goBack, navigate } from '../router';

function typing(el: EventTarget | null) {
  const e = el as HTMLElement | null;
  if (!e) return false;
  if (e instanceof HTMLTextAreaElement || e.isContentEditable) return true;
  return e instanceof HTMLInputElement && e.type !== 'range' && e.type !== 'checkbox';
}

/**
 * Raccourcis clavier de Pulse pour Windows :
 * Espace = lecture/pause, Ctrl+K = rechercher, Échap = fermer, Alt+← = retour.
 * Les touches multimédia du clavier passent par le panneau de lecture de Windows.
 */
export function useDesktopShortcuts() {
  const { toggle } = usePlayer();
  useEffect(() => {
    if (!isDesktop()) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        navigate('/search');
        setTimeout(
          () =>
            (
              document.querySelector<HTMLInputElement>('.dtop__input') ??
              document.querySelector<HTMLInputElement>('.search-input')
            )?.focus(),
          50,
        );
        return;
      }
      if (e.key === 'Escape' && !typing(e.target)) {
        if (closeTopOverlay()) e.preventDefault();
        return;
      }
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        goBack();
        return;
      }
      if (e.key === ' ' && !e.ctrlKey && !e.altKey && !typing(e.target)) {
        const el = e.target as HTMLElement | null;
        // Espace sur un bouton : le bouton garde son rôle.
        if (el && (el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'tab')) return;
        e.preventDefault();
        void toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);
}
