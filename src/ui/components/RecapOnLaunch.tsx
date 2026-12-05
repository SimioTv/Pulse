import { useEffect } from 'react';
import { computeRecap, MIN_PLAYS_FOR_POPUP, recapToOffer, type Recap } from '../../core/recap';
import { useClient } from '../../state/auth';
import { listensFor } from '../../state/journal';
import { excludedIds } from '../../state/likes';
import { getSettings } from '../../state/settings';
import { vaultGet, vaultSet } from '../../platform/vault';
import { locale, t } from '../../i18n';
import { navigate } from '../router';
import { Cover } from './Cover';
import { isSheetOpen, openSheet, Sheet } from './Sheet';

/**
 * Récap proposé à l'ouverture, une seule fois et seulement s'il y a assez d'écoutes, selon le réglage :
 * chaque année (du 31 décembre au 7 janvier, par défaut), chaque mois, ou jamais (Réglages › Stockage).
 */
const SEEN = 'recapOffered';

function periodLabel(period: string) {
  if (period.length === 4) return period;
  const [y, m] = period.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(locale(), { month: 'long' });
}

let checked = false;

export function RecapOnLaunch() {
  const client = useClient();
  useEffect(() => {
    const mode = getSettings().recapPopup;
    if (checked || mode === 'never') return;
    checked = true;
    const seen = vaultGet<string>(SEEN);
    const period = recapToOffer(new Date(), typeof seen === 'string' ? seen : undefined, mode);
    if (!period) return;
    // Une seule fois par lancement (React peut lancer l'effet deux fois : pas d'annulation ici).
    void listensFor(period).then(({ listens, tracks }) => {
      // Proposé une seule fois, même si le mois était trop vide pour être montré.
      vaultSet(SEEN, period);
      const recap = computeRecap(listens, tracks, excludedIds(), 1);
      if (recap.plays < MIN_PLAYS_FOR_POPUP) return;
      // Après les nouveautés de version, si elles sont affichées : jamais deux fenêtres l'une sur l'autre.
      let tries = 0;
      const show = () => {
        if (isSheetOpen() && tries++ < 60) {
          setTimeout(show, 2000);
          return;
        }
        openSheet((close) => (
          <RecapSheet period={period} recap={recap} imageUrl={client.imageUrl.bind(client)} onClose={close} />
        ));
      };
      setTimeout(show, 1500);
    });
  }, [client]);
  return null;
}

function RecapSheet({
  period,
  recap,
  imageUrl,
  onClose,
}: {
  period: string;
  recap: Recap;
  imageUrl: (id: string | undefined, tag?: string, size?: number) => string | undefined;
  onClose: () => void;
}) {
  const year = period.length === 4;
  const track = recap.topTracks[0]?.item;
  const artist = recap.topArtists[0]?.item;
  return (
    <Sheet onClose={onClose}>
      <div className="recap-pop">
        <h2>{year ? t('recap.readyYear', { year: period }) : t('recap.readyMonth', { month: periodLabel(period) })}</h2>
        <div className="recap-pop__minutes">
          <strong>{recap.minutes.toLocaleString(locale())}</strong>
          <span>{t('recap.minutes')}</span>
        </div>
        {track && (
          <div className="recap-pop__row">
            <Cover src={imageUrl(track.imageId, track.imageTag, 160)} className="cover--sm" />
            <div>
              <small>{t('recap.topTrack')}</small>
              <strong>{track.title}</strong>
              <span>{track.artist}</span>
            </div>
          </div>
        )}
        {artist && (
          <div className="recap-pop__row">
            <Cover
              round
              src={artist.artistId ? imageUrl(artist.artistId, undefined, 160) : undefined}
              className="cover--sm"
            />
            <div>
              <small>{t('recap.topArtist')}</small>
              <strong>{artist.name}</strong>
            </div>
          </div>
        )}
        <div className="sheet__actions">
          <button className="pill" onClick={onClose}>
            {t('recap.later')}
          </button>
          <button
            className="pill pill--primary"
            onClick={() => {
              onClose();
              navigate(`/recap/${period}`);
            }}
          >
            {t('recap.see')}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
