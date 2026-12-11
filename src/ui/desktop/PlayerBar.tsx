import { setVolume, useVolume } from '../../state/volume';
import { ControllerPill } from '../components/Remote';
import { useClient } from '../../state/auth';
import { usePlayer } from '../../state/player';
import { navigate } from '../router';
import { Cover } from '../components/Cover';
import { HideButton, SeekBar, SleepButton } from '../components/Player';
import { FavoriteButton } from '../components/TrackMenu';
import {
  IconLyrics,
  IconNext,
  IconPause,
  IconPlay,
  IconPrev,
  IconQueue,
  IconRepeat,
  IconShuffle,
  IconChevronDown,
  IconAlbum,
} from '../components/Icons';
import { t } from '../../i18n';

export type Panel = 'queue' | 'lyrics' | null;

/** Barre de lecture de Pulse pour Windows, toujours visible en bas de la fenêtre. */
export function PlayerBar({
  panel,
  onPanel,
  onExpand,
}: {
  panel: Panel;
  onPanel: (p: Panel) => void;
  onExpand: () => void;
}) {
  const client = useClient();
  const p = usePlayer();
  const cur = p.current;
  const volume = useVolume();

  if (!cur) return <EmptyBar />;
  const art = client.imageUrl(cur.imageId, cur.imageTag, 160);

  return (
    <footer className="pbar">
      <div className="pbar__now">
        <button className="pbar__cover" onClick={onExpand} aria-label={t('desktop.expand')}>
          <Cover src={art} className="cover--bar" eager />
        </button>
        <div className="pbar__text">
          <span className="pbar__title">{cur.title}</span>
          <button className="pbar__artist" onClick={() => cur.artistId && navigate(`/artist/${cur.artistId}`)}>
            {cur.artist}
          </button>
        </div>
        <HideButton track={cur} />
        <FavoriteButton id={cur.id} initial={cur.isFavorite} size={22} />
      </div>

      <div className="pbar__center">
        <div className="pbar__controls">
          <button
            className={`icon-btn ${p.shuffle ? 'is-active dot' : ''}`}
            onClick={() => void p.toggleShuffle()}
            aria-label={t('player.shuffle')}
          >
            <IconShuffle size={20} />
          </button>
          <button className="icon-btn" onClick={() => void p.previous()} aria-label={t('player.previous')}>
            <IconPrev size={24} />
          </button>
          <button
            className="play-btn pbar__play"
            onClick={() => void p.toggle()}
            aria-label={p.isPlaying ? t('player.pause') : t('player.play')}
          >
            {p.isPlaying ? <IconPause size={20} /> : <IconPlay size={20} />}
            {p.buffering && <span className="spinner spinner--ring" />}
          </button>
          <button className="icon-btn" onClick={() => void p.next()} aria-label={t('player.next')}>
            <IconNext size={24} />
          </button>
          <button
            className={`icon-btn ${p.repeat !== 'off' ? 'is-active dot' : ''}`}
            onClick={() => void p.cycleRepeat()}
            aria-label={t('player.repeat')}
          >
            <IconRepeat size={20} one={p.repeat === 'one'} />
          </button>
        </div>
        <SeekBar />
      </div>

      <div className="pbar__end">
        <ControllerPill />
        <SleepButton />
        <button
          className={`icon-btn ${panel === 'lyrics' ? 'is-active' : ''}`}
          onClick={() => onPanel(panel === 'lyrics' ? null : 'lyrics')}
          aria-label={t('lyrics.title')}
          aria-pressed={panel === 'lyrics'}
        >
          <IconLyrics size={20} />
        </button>
        <button
          className={`icon-btn ${panel === 'queue' ? 'is-active' : ''}`}
          onClick={() => onPanel(panel === 'queue' ? null : 'queue')}
          aria-label={t('player.queue')}
          aria-pressed={panel === 'queue'}
        >
          <IconQueue size={20} />
        </button>
        <label className="pbar__volume">
          <span className="visually-hidden">{t('desktop.volume')}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            style={{ ['--pct' as string]: `${Math.round(volume * 100)}%` }}
          />
        </label>
        <button className="icon-btn pbar__expand" onClick={onExpand} aria-label={t('desktop.expand')}>
          <IconChevronDown size={22} />
        </button>
      </div>
    </footer>
  );
}

/** Rien en lecture : la barre garde sa forme, commandes grisées (comme Spotify). */
function EmptyBar() {
  const volume = useVolume();
  return (
    <footer className="pbar pbar--empty">
      <div className="pbar__now">
        <span className="pbar__cover pbar__cover--empty" aria-hidden="true">
          <IconAlbum size={24} />
        </span>
        <div className="pbar__text">
          <span className="pbar__title">{t('desktop.nothing')}</span>
          <span className="pbar__hint">{t('desktop.nothingHint')}</span>
        </div>
      </div>
      <div className="pbar__center">
        <div className="pbar__controls">
          <button className="icon-btn" disabled aria-label={t('player.shuffle')}>
            <IconShuffle size={20} />
          </button>
          <button className="icon-btn" disabled aria-label={t('player.previous')}>
            <IconPrev size={24} />
          </button>
          <button className="play-btn pbar__play" disabled aria-label={t('player.play')}>
            <IconPlay size={20} />
          </button>
          <button className="icon-btn" disabled aria-label={t('player.next')}>
            <IconNext size={24} />
          </button>
          <button className="icon-btn" disabled aria-label={t('player.repeat')}>
            <IconRepeat size={20} />
          </button>
        </div>
        <div className="pbar__seek-empty">
          <span>0:00</span>
          <span className="pbar__track" />
          <span>0:00</span>
        </div>
      </div>
      <div className="pbar__end">
        <button className="icon-btn" disabled aria-label={t('lyrics.title')}>
          <IconLyrics size={20} />
        </button>
        <button className="icon-btn" disabled aria-label={t('player.queue')}>
          <IconQueue size={20} />
        </button>
        <label className="pbar__volume">
          <span className="visually-hidden">{t('desktop.volume')}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            style={{ ['--pct' as string]: `${Math.round(volume * 100)}%` }}
          />
        </label>
      </div>
    </footer>
  );
}
