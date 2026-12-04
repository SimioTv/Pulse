import { useEffect, useState } from 'react';
import { computeRecap, type Recap } from '../../core/recap';
import { useClient } from '../../state/auth';
import { listensFor, monthOf } from '../../state/journal';
import { excludedIds } from '../../state/likes';
import { usePlayer } from '../../state/player';
import { toast } from '../../state/toast';
import { locale, t } from '../../i18n';
import { TopBar } from '../components/Detail';
import { Cover } from '../components/Cover';
import { IconBack, IconPlay } from '../components/Icons';
import { navigate } from '../router';

/**
 * Récap du mois ou de l'année civile, d'après le journal d'écoute tenu par Pulse sur ce téléphone.
 * Adresse : #/recap/2026-12 (mois) ou #/recap/2026 (année).
 */
function shift(period: string, step: number) {
  if (period.length === 4) return String(Number(period) + step);
  const [y, m] = period.split('-').map(Number);
  const d = new Date(y, m - 1 + step, 1);
  return monthOf(d.getTime());
}

function label(period: string) {
  if (period.length === 4) return period;
  const [y, m] = period.split('-').map(Number);
  const s = new Date(y, m - 1, 1).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function RecapPage({ period: asked }: { period?: string }) {
  const period = asked && /^\d{4}(-\d{2})?$/.test(asked) ? asked : monthOf(Date.now());
  const isYear = period.length === 4;
  const client = useClient();
  const player = usePlayer();
  const [recap, setRecap] = useState<Recap | null>(null);

  useEffect(() => {
    let live = true;
    setRecap(null);
    void listensFor(period).then(({ listens, tracks }) => {
      if (live) setRecap(computeRecap(listens, tracks, excludedIds(), 10));
    });
    return () => {
      live = false;
    };
  }, [period]);

  const go = (p: string) => navigate(`/recap/${p}`, true);
  const now = monthOf(Date.now());
  const canNext = isYear ? Number(period) < new Date().getFullYear() : period < now;

  const playTop = async () => {
    if (!recap?.topTracks.length) return;
    try {
      const tracks = await client.tracksByIds(recap.topTracks.map((r) => r.item.id));
      const order = new Map(recap.topTracks.map((r, i) => [r.item.id, i]));
      tracks.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
      await player.playTracks(tracks, 0, { source: { type: 'tracks', name: t('recap.title') } });
    } catch {
      toast(t('error.action'));
    }
  };

  const day =
    recap?.busiestDay != null
      ? new Date(2026, 10, 1 + recap.busiestDay).toLocaleDateString(locale(), { weekday: 'long' })
      : null;

  return (
    <div className="page recap">
      <TopBar title={t('recap.title')} color="var(--bg-elev)" />
      <header className="page-head page-head--spaced">
        <h1>{t('recap.title')}</h1>
      </header>
      <div className="recap__period">
        <div className="chips">
          <button className={`chip ${!isYear ? 'is-active' : ''}`} onClick={() => go(now)}>
            {t('recap.month')}
          </button>
          <button className={`chip ${isYear ? 'is-active' : ''}`} onClick={() => go(String(new Date().getFullYear()))}>
            {t('recap.year')}
          </button>
        </div>
        <div className="recap__nav">
          <button className="icon-btn" onClick={() => go(shift(period, -1))} aria-label={t('recap.previous')}>
            <IconBack />
          </button>
          <strong>{label(period)}</strong>
          <button
            className="icon-btn recap__next"
            onClick={() => canNext && go(shift(period, 1))}
            disabled={!canNext}
            aria-label={t('recap.next')}
          >
            <IconBack />
          </button>
        </div>
      </div>

      {recap === null && <span className="spinner" />}
      {recap && recap.plays === 0 && <p className="empty">{t('recap.empty')}</p>}
      {recap && recap.plays > 0 && (
        <>
          <div className="recap__stats">
            <div>
              <strong>{recap.minutes.toLocaleString(locale())}</strong>
              <span>{t('recap.minutes')}</span>
            </div>
            <div>
              <strong>{recap.distinctTracks.toLocaleString(locale())}</strong>
              <span>{t('recap.tracks')}</span>
            </div>
            <div>
              <strong>{recap.distinctArtists.toLocaleString(locale())}</strong>
              <span>{t('recap.artists')}</span>
            </div>
          </div>
          {day && <p className="recap__note">{t('recap.busiestDay', { day })}</p>}

          <button className="pill pill--primary recap__play" onClick={() => void playTop()}>
            <IconPlay size={20} /> {t(isYear ? 'recap.playYear' : 'recap.playMonth')}
          </button>

          <h2 className="recap__h">{t('recap.topTracks')}</h2>
          <ol className="recap__list">
            {recap.topTracks.map((r, i) => (
              <li key={r.item.id}>
                <span className="recap__rank">{i + 1}</span>
                <Cover src={client.imageUrl(r.item.imageId, r.item.imageTag, 120)} className="cover--sm" />
                <div className="recap__text">
                  <strong>{r.item.title}</strong>
                  <span>{r.item.artist}</span>
                </div>
                <span className="recap__plays">{t('recap.plays', { n: r.plays })}</span>
              </li>
            ))}
          </ol>

          <h2 className="recap__h">{t('recap.topArtists')}</h2>
          <ol className="recap__list">
            {recap.topArtists.slice(0, 5).map((r, i) => (
              <li
                key={r.item.name}
                onClick={() => r.item.artistId && navigate(`/artist/${r.item.artistId}`)}
                className={r.item.artistId ? 'is-link' : ''}
              >
                <span className="recap__rank">{i + 1}</span>
                <Cover
                  round
                  src={r.item.artistId ? client.imageUrl(r.item.artistId, undefined, 120) : undefined}
                  className="cover--sm"
                />
                <div className="recap__text">
                  <strong>{r.item.name}</strong>
                </div>
                <span className="recap__plays">{t('recap.plays', { n: r.plays })}</span>
              </li>
            ))}
          </ol>

          <h2 className="recap__h">{t('recap.topAlbums')}</h2>
          <ol className="recap__list">
            {recap.topAlbums.slice(0, 5).map((r, i) => (
              <li key={r.item.id} onClick={() => navigate(`/album/${r.item.id}`)} className="is-link">
                <span className="recap__rank">{i + 1}</span>
                <Cover src={client.imageUrl(r.item.imageId, r.item.imageTag, 120)} className="cover--sm" />
                <div className="recap__text">
                  <strong>{r.item.name}</strong>
                  <span>{r.item.artist}</span>
                </div>
                <span className="recap__plays">{t('recap.plays', { n: r.plays })}</span>
              </li>
            ))}
          </ol>

          {recap.topGenres.length > 0 && (
            <>
              <h2 className="recap__h">{t('recap.topGenres')}</h2>
              <div className="chips chips--inline">
                {recap.topGenres.map((g) => (
                  <span key={g.item.name} className="chip">
                    {g.item.name}
                  </span>
                ))}
              </div>
            </>
          )}
          <p className="recap__note">{t('recap.privacy')}</p>
        </>
      )}
    </div>
  );
}
