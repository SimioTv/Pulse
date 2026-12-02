import { useEffect } from 'react';
import { APP_VERSION } from '../../core/jellyfin/client';
import { getLang, locale, t } from '../../i18n';
import { notesToShow, RELEASE_NOTES, type ReleaseNote } from '../../i18n/releaseNotes';
import { openSheet, Sheet } from './Sheet';
import mark from '../assets/pulse-mark.png';

const SEEN_KEY = 'pulse.seenVersion';

function formatDate(iso: string) {
  try {
    return new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
  } catch {
    return iso;
  }
}

function WhatsNewSheet({ notes, onClose }: { notes: ReleaseNote[]; onClose: () => void }) {
  const lang = getLang();
  return (
    <Sheet onClose={onClose}>
      <div className="whatsnew">
        <img src={mark} alt="" className="whatsnew__mark" />
        <h2>{t('whatsnew.title', { version: notes[0].version })}</h2>
        {notes.map((n) => (
          <section key={n.version} className="whatsnew__release">
            {notes.length > 1 && <h3>{t('whatsnew.version', { version: n.version })}</h3>}
            <small>{formatDate(n.date)}</small>
            <ul>
              {n[lang].map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
        <button className="pill pill--primary pill--block" onClick={onClose}>
          {t('whatsnew.ok')}
        </button>
      </div>
    </Sheet>
  );
}

/** Depuis Réglages › À propos : notes de la version installée et des deux précédentes. */
export function openWhatsNew() {
  openSheet((close) => <WhatsNewSheet notes={RELEASE_NOTES.slice(0, 3)} onClose={close} />);
}

/**
 * Notes à montrer pour ce lancement, calculées une seule fois par démarrage
 * (React peut exécuter un effet deux fois : la version vue est mémorisée dès le premier calcul).
 */
let launchNotes: ReleaseNote[] | null = null;
function notesForThisLaunch(): ReleaseNote[] {
  if (launchNotes) return launchNotes;
  launchNotes = [];
  try {
    const lastSeen = localStorage.getItem(SEEN_KEY);
    const existingUser =
      localStorage.getItem('pulse.settings') !== null || localStorage.getItem('pulse.lastSession') !== null;
    localStorage.setItem(SEEN_KEY, APP_VERSION);
    launchNotes = notesToShow(APP_VERSION, lastSeen, existingUser);
  } catch {
    /* stockage indisponible : pas de pop-up */
  }
  return launchNotes;
}

/** Au démarrage : une seule fois après chaque mise à jour. */
export function WhatsNewOnUpdate() {
  useEffect(() => {
    const notes = notesForThisLaunch();
    if (!notes.length) return;
    const timer = setTimeout(() => {
      launchNotes = []; // déjà montrées pour ce lancement
      openSheet((close) => <WhatsNewSheet notes={notes} onClose={close} />);
    }, 900);
    return () => clearTimeout(timer);
  }, []);
  return null;
}
