import { memo } from 'react';
import type { Track } from '../../core/jellyfin/types';
import { useClient } from '../../state/auth';
import { useFavorite } from '../../state/favorites';
import { useNowPlaying } from '../../state/player';
import { formatTime } from '../../core/format';
import { TrackDownloadBadge } from './Actions';
import { Cover } from './Cover';
import { IconHeart, IconMore } from './Icons';
import { openTrackMenu } from './TrackMenu';
import { useDisliked, type Context } from '../../state/likes';
import { t } from '../../i18n';

function Equalizer({ playing }: { playing: boolean }) {
  return (
    <span className={`eq ${playing ? 'is-playing' : ''}`} aria-label={t('player.nowPlayingShort')}>
      <i />
      <i />
      <i />
    </span>
  );
}

export const TrackRow = memo(function TrackRow({
  track,
  onPlay,
  showCover = true,
  number,
  subtitle,
  context,
  hidden,
}: {
  track: Track;
  onPlay: () => void;
  showCover?: boolean;
  number?: number;
  subtitle?: string;
  /** Album ou playlist affiché : le menu propose alors « Masquer ici ». */
  context?: Context;
  /** Titre masqué dans cet album / cette playlist : grisé et sauté à la lecture. */
  hidden?: boolean;
}) {
  const client = useClient();
  const { id: currentId, isPlaying } = useNowPlaying();
  const fav = useFavorite(track.id, track.isFavorite);
  const active = currentId === track.id;
  const disliked = useDisliked(track);

  return (
    <div
      className={`track ${active ? 'is-active' : ''} ${hidden ? 'is-hidden' : ''}`}
      role="button"
      tabIndex={0}
      onClick={onPlay}
      onContextMenu={(e) => {
        e.preventDefault();
        openTrackMenu(track, undefined, context);
      }}
    >
      {showCover ? (
        <div className="track__cover">
          <Cover src={client.imageUrl(track.imageId, track.imageTag, 120)} className="cover--sm" />
          {active && (
            <div className="track__cover-eq">
              <Equalizer playing={isPlaying} />
            </div>
          )}
        </div>
      ) : (
        <span className="track__num">{active ? <Equalizer playing={isPlaying} /> : number}</span>
      )}
      <div className="track__body">
        <span className="track__title">{track.title}</span>
        <span className="track__sub">
          <TrackDownloadBadge id={track.id} />
          {fav && <IconHeart size={13} filled className="track__fav" />}
          {hidden
            ? t(context?.type === 'playlist' ? 'hide.hiddenPlaylist' : 'hide.hiddenAlbum')
            : disliked
              ? t('dislike.badge')
              : (subtitle ?? track.artist)}
        </span>
      </div>
      <span className="track__time">{formatTime(track.durationMs)}</span>
      <button
        className="icon-btn track__more"
        aria-label={t('common.moreOptions')}
        onClick={(e) => {
          e.stopPropagation();
          openTrackMenu(track, undefined, context);
        }}
      >
        <IconMore size={20} />
      </button>
    </div>
  );
});
