import { useEffect, useRef, useState } from 'react';
import { isDesktop } from '../../platform/desktop';
import { useClient } from '../../state/auth';
import { usePlayer } from '../../state/player';
import {
  bringBack,
  listTargets,
  remoteCommand,
  remotePosition,
  setRemoteFocus,
  transferTo,
  useRemote,
  type RemoteTarget,
} from '../../state/remote';
import { onRemoteCommand, postponeRemote, remoteAsked, setRemoteAllowed, useRemoteHost } from '../../state/remoteHost';
import { useSync } from '../../state/sync';
import { setVolume } from '../../state/volume';
import { toast } from '../../state/toast';
import { formatTime } from '../../core/format';
import { Cover } from './Cover';
import {
  IconCheck,
  IconChevronDown,
  IconComputer,
  IconNext,
  IconPause,
  IconPhone,
  IconPlay,
  IconPrev,
  IconVolume,
} from './Icons';
import { isSheetOpen, openSheet, Sheet } from './Sheet';
import { t } from '../../i18n';
import { pushOverlay } from '../overlays';
import { useDominantColor } from '../hooks/useDominantColor';
import { getSettings } from '../../state/settings';

/* ================================================================ téléphone */

/** Bouton « Écouter sur » du lecteur (téléphone, appareil dans le profil synchronisé). */
export function DevicesButton({ size = 24 }: { size?: number }) {
  const sync = useSync();
  const remote = useRemote();
  if (isDesktop() || sync.status !== 'linked') return null;
  return (
    <button
      className={`icon-btn ${remote.target ? 'is-active' : ''}`}
      onClick={openDevices}
      aria-label={t('remote.listenOn')}
    >
      <IconComputer size={size} />
    </button>
  );
}

export function openDevices() {
  openSheet((close) => <DevicesSheet onClose={close} />);
}

function DevicesSheet({ onClose }: { onClose: () => void }) {
  const client = useClient();
  const player = usePlayer();
  const remote = useRemote();
  const sync = useSync();
  const [targets, setTargets] = useState<RemoteTarget[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    listTargets(client)
      .then((l) => live && setTargets(l))
      .catch(() => live && setTargets([]));
    return () => {
      live = false;
    };
  }, [client]);

  const pick = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      onClose();
    } catch {
      toast(t('remote.failed'));
    } finally {
      setBusy(false);
    }
  };

  const here = !remote.target;
  return (
    <Sheet title={t('remote.listenOn')} onClose={onClose}>
      <div className="devices">
        <button
          className={`device ${here ? 'is-current' : ''}`}
          disabled={busy || here}
          onClick={() => void pick(() => bringBack(player))}
        >
          <span className="device__icon">
            <IconPhone size={24} />
          </span>
          <span className="device__text">
            <strong>{t('remote.thisPhone')}</strong>
            <small>{here ? t('remote.playingHere') : t('remote.bringBack')}</small>
          </span>
          {here && <IconCheck size={18} />}
        </button>
        {(targets ?? []).map((d) => {
          const on = remote.target?.deviceId === d.deviceId;
          return (
            <button
              key={d.deviceId}
              className={`device ${on ? 'is-current' : ''}`}
              disabled={busy || on || !player.current}
              onClick={() => void pick(() => transferTo(client, d, player))}
            >
              <span className="device__icon">
                <IconComputer size={24} />
              </span>
              <span className="device__text">
                <strong>{d.name}</strong>
                <small>{on ? t('remote.playingThere') : d.os}</small>
              </span>
              {on && <IconCheck size={18} />}
            </button>
          );
        })}
        {targets === null && <p className="devices__hint">{t('remote.searching')}</p>}
        {targets?.length === 0 && (
          <p className="devices__hint">{sync.status === 'linked' ? t('remote.none') : t('remote.needSync')}</p>
        )}
        {targets && targets.length > 0 && <p className="devices__hint">{t('remote.hint')}</p>}
      </div>
    </Sheet>
  );
}

function useTicker(on: boolean) {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setN((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [on]);
}

export function RemoteMini({ onOpen }: { onOpen: () => void }) {
  const client = useClient();
  const { target, now } = useRemote();
  useTicker(!!now && !now.paused);
  if (!target) return null;
  const tr = now?.track;
  const pct = now?.durationMs ? Math.min(100, (remotePosition(now) / now.durationMs) * 100) : 0;
  return (
    <div className="mini mini--remote" onClick={onOpen}>
      <Cover src={tr ? client.imageUrl(tr.imageId, tr.imageTag, 160) : undefined} className="cover--mini" eager />
      <div className="mini__text">
        <span className="mini__title">{tr ? `${tr.title} · ${tr.artist}` : '…'}</span>
        <span className="mini__remote">
          <IconComputer size={13} />
          {target.name}
        </span>
      </div>
      <button
        className="icon-btn is-active"
        aria-label={t('remote.listenOn')}
        onClick={(e) => {
          e.stopPropagation();
          openDevices();
        }}
      >
        <IconComputer size={22} />
      </button>
      <button
        className="icon-btn mini__play"
        aria-label={now && !now.paused ? t('player.pause') : t('player.play')}
        onClick={(e) => {
          e.stopPropagation();
          void remoteCommand({ t: 'toggle' });
        }}
      >
        {now && !now.paused ? <IconPause size={26} /> : <IconPlay size={26} />}
      </button>
      <div className="mini__progress">
        <div style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
    </div>
  );
}

export function RemoteFull({ open, onClose }: { open: boolean; onClose: () => void }) {
  const client = useClient();
  const { target, now } = useRemote();
  const [drag, setDrag] = useState<number | null>(null);
  const dragRef = useRef<number | null>(null);
  const [vol, setVol] = useState<number | null>(null);
  useTicker(open && !!now && !now.paused);
  const tr0 = now?.track;
  const color = useDominantColor(
    tr0 && getSettings().dynamicColors ? client.imageUrl(tr0.imageId, tr0.imageTag, 160) : undefined,
  );
  useEffect(() => {
    setRemoteFocus(open);
    if (!open) return;
    const pop = pushOverlay(onClose);
    return () => {
      pop();
      setRemoteFocus(false);
    };
  }, [open, onClose]);
  if (!target) return null;
  const tr = now?.track;
  const dur = Math.max(now?.durationMs ?? 0, 1);
  const shown = drag ?? remotePosition(now);
  const commitSeek = () => {
    const v = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (v !== null) void remoteCommand({ t: 'seek', pos: Math.round(v) });
  };
  const volume = vol ?? now?.volume ?? 100;
  return (
    <div
      className={`full full--remote ${open ? 'is-open' : ''}`}
      style={{ ['--full-bg' as string]: color }}
      aria-hidden={!open}
    >
      <div className="full__inner">
        <header className="full__head">
          <button className="icon-btn" onClick={onClose} aria-label={t('player.minimize')}>
            <IconChevronDown size={30} />
          </button>
          <div className="full__source">
            <small className="full__remote-label">
              <IconComputer size={14} />
              {t('remote.playingOn', { name: target.name }).toUpperCase()}
            </small>
            <strong>{tr?.album ?? ''}</strong>
          </div>
          <span style={{ width: 48 }} />
        </header>
        <div className="full__art">
          <Cover src={tr ? client.imageUrl(tr.imageId, tr.imageTag, 900) : undefined} className="cover--full" eager />
        </div>
        <div className="full__meta">
          <div className="full__titles">
            <h1 className="marquee">{tr?.title ?? '…'}</h1>
            <span className="full__artist">{tr?.artist ?? ''}</span>
          </div>
        </div>
        <div className="seek">
          <div
            className="seek__track"
            style={{ ['--pct' as string]: `${Math.min(100, (shown / dur) * 100)}%`, ['--buf' as string]: '0%' }}
          >
            <input
              type="range"
              min={0}
              max={dur}
              step={500}
              value={Math.min(shown, dur)}
              aria-label={t('player.position')}
              onChange={(e) => {
                dragRef.current = Number(e.target.value);
                setDrag(dragRef.current);
              }}
              onPointerUp={commitSeek}
              onTouchEnd={commitSeek}
              onKeyUp={commitSeek}
              onBlur={commitSeek}
            />
          </div>
          <div className="seek__times">
            <span>{formatTime(shown)}</span>
            <span>{formatTime(now?.durationMs ?? 0)}</span>
          </div>
        </div>
        <div className="full__controls full__controls--remote">
          <button
            className="icon-btn"
            onClick={() => void remoteCommand({ t: 'prev' })}
            aria-label={t('player.previous')}
          >
            <IconPrev size={36} />
          </button>
          <button
            className="play-btn play-btn--xl"
            onClick={() => void remoteCommand({ t: 'toggle' })}
            aria-label={now && !now.paused ? t('player.pause') : t('player.play')}
          >
            {now && !now.paused ? <IconPause size={34} /> : <IconPlay size={34} />}
          </button>
          <button className="icon-btn" onClick={() => void remoteCommand({ t: 'next' })} aria-label={t('player.next')}>
            <IconNext size={36} />
          </button>
        </div>
        <label className="remote-volume">
          <IconVolume size={22} />
          <span className="visually-hidden">{t('remote.volume', { name: target.name })}</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={volume}
            style={{ ['--pct' as string]: `${volume}%` }}
            onChange={(e) => setVol(Number(e.target.value))}
            onPointerUp={() => vol !== null && void remoteCommand({ t: 'vol', v: vol }).then(() => setVol(null))}
            onKeyUp={() => vol !== null && void remoteCommand({ t: 'vol', v: vol }).then(() => setVol(null))}
          />
          <span className="remote-volume__value">{volume}</span>
        </label>
        <div className="full__footer full__footer--remote">
          <button className="remote-chip" onClick={openDevices}>
            <IconComputer size={18} />
            {target.name}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ================================================================ PC */

/** Exécute les commandes vérifiées (lecteur du PC) et propose l'option une fois. */
export function RemoteHostBridge() {
  const client = useClient();
  const player = usePlayer();
  const sync = useSync();
  const ref = useRef(player);
  ref.current = player;

  useEffect(
    () =>
      onRemoteCommand(async (env) => {
        const p = ref.current;
        const c = env.c;
        switch (c.t) {
          case 'load': {
            const found = await client.tracksByIds(c.ids);
            const byId = new Map(found.map((tr) => [tr.id, tr]));
            const tracks = c.ids.map((id) => byId.get(id)).filter((tr) => tr !== undefined);
            const start = Math.max(
              0,
              tracks.findIndex((tr) => tr.id === c.ids[c.index]),
            );
            if (!tracks.length) return;
            await p.playTracks(tracks, start, {
              source: { type: 'tracks', name: t('remote.fromDevice', { name: env.name }) },
            });
            if (c.pos > 1000) await ref.current.seek(c.pos);
            toast(t('remote.controlling', { name: env.name }));
            return;
          }
          case 'play':
            if (!p.isPlaying) await p.toggle();
            return;
          case 'pause':
          case 'stop':
            if (p.isPlaying) await p.toggle();
            return;
          case 'toggle':
            await p.toggle();
            return;
          case 'next':
            await p.next();
            return;
          case 'prev':
            await p.previous();
            return;
          case 'seek':
            await p.seek(c.pos);
            return;
          case 'vol':
            setVolume(c.v / 100);
            return;
        }
      }),
    [client],
  );

  // Proposé une seule fois, quand ce PC fait partie du profil synchronisé.
  useEffect(() => {
    if (!isDesktop() || sync.status !== 'linked' || remoteAsked() || isSheetOpen()) return;
    const id = setTimeout(() => {
      if (!remoteAsked() && !isSheetOpen()) openRemoteConsent();
    }, 1500);
    return () => clearTimeout(id);
  }, [sync.status]);

  return null;
}

export function openRemoteConsent(onDone?: (on: boolean) => void) {
  openSheet((close) => <RemoteConsentSheet onClose={close} onDone={onDone} />);
}

function RemoteConsentSheet({ onClose, onDone }: { onClose: () => void; onDone?: (on: boolean) => void }) {
  const finish = (on: boolean) => async () => {
    if (on) await setRemoteAllowed(true);
    else await postponeRemote();
    onDone?.(on);
    onClose();
  };
  return (
    <Sheet title={t('remote.consentTitle')} onClose={finish(false)}>
      <p className="sheet__message">{t('remote.consentText')}</p>
      <ul className="remote-consent">
        <li>{t('remote.consentOnly')}</li>
        <li>{t('remote.consentShare')}</li>
        <li>{t('remote.consentSee')}</li>
      </ul>
      <p className="remote-consent__safe">{t('remote.consentSafe')}</p>
      <div className="sheet__actions">
        <button className="pill" onClick={finish(false)}>
          {t('remote.later')}
        </button>
        <button className="pill pill--primary" onClick={finish(true)}>
          {t('remote.allow')}
        </button>
      </div>
    </Sheet>
  );
}

/** Pastille de la barre de lecture du PC : quel appareil a piloté la lecture (30 dernières minutes). */
export function ControllerPill() {
  const { controller } = useRemoteHost();
  const [, setN] = useState(0);
  useEffect(() => {
    if (!controller) return;
    const id = setInterval(() => setN((n) => n + 1), 60_000);
    return () => clearInterval(id);
  }, [controller]);
  if (!controller || Date.now() - controller.at > 30 * 60_000) return null;
  return (
    <span className="controller-pill" title={t('remote.controlling', { name: controller.name })}>
      <IconPhone size={14} />
      {controller.name}
    </span>
  );
}
