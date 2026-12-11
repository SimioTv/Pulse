import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Track } from '../../core/jellyfin/types';
import { useClient } from '../../state/auth';
import { refetch, useQuery } from '../../state/cache';
import { toast } from '../../state/toast';
import { t } from '../../i18n';
import { Cover } from '../components/Cover';
import { ErrorPage, LoadingPage } from '../components/Detail';
import { IconDragHandle, IconRemove } from '../components/Icons';
import { accessKey, usePlaylistAccess } from '../components/PlaylistMenu';
import { LIBRARY_KEY } from '../libraryItems';
import { goBack } from '../router';

/**
 * Modifier une playlist : nom, ordre des titres (glisser ≡, ou flèches du clavier), retirer des titres (⊖).
 * Rien n'est envoyé avant « Enregistrer » ; les changements partent ensuite en peu de requêtes
 * (retraits groupés, puis déplacements nécessaires seulement, puis le nom).
 */
interface Row {
  entry: string;
  track: Track;
}

export function PlaylistEditPage({ id }: { id: string }) {
  const client = useClient();
  const { data, error, reload } = useQuery(`playlist:${id}`, () => client.playlist(id));
  const access = usePlaylistAccess(id);
  if (error && !data) return <ErrorPage message={error} onRetry={reload} />;
  if (!data || !access) return <LoadingPage />;
  if (!access.canEdit) return <ErrorPage message={t('playlist.readOnly')} />;
  return <Editor id={id} name={data.playlist.name} tracks={data.tracks} imageTag={data.playlist.imageTag} />;
}

function Editor({
  id,
  name: initialName,
  tracks,
  imageTag,
}: {
  id: string;
  name: string;
  tracks: Track[];
  imageTag?: string;
}) {
  const client = useClient();
  const [name, setName] = useState(initialName);
  const original = useRef<Row[]>(
    tracks.filter((tr) => tr.playlistItemId).map((tr) => ({ entry: tr.playlistItemId!, track: tr })),
  );
  const [rows, setRows] = useState<Row[]>(original.current);
  const [saving, setSaving] = useState(false);
  const editable = original.current.length === tracks.length;
  const image = imageTag
    ? client.imageUrl(id, imageTag, 300)
    : tracks[0]
      ? client.imageUrl(tracks[0].imageId, tracks[0].imageTag, 300)
      : undefined;

  const move = (from: number, to: number) =>
    setRows((r) => {
      if (to < 0 || to >= r.length || from === to) return r;
      const next = r.slice();
      const [it] = next.splice(from, 1);
      next.splice(to, 0, it);
      return next;
    });
  const remove = (i: number) => setRows((r) => r.filter((_, j) => j !== i));

  const save = async () => {
    const newName = name.trim();
    if (!newName || saving) return;
    setSaving(true);
    try {
      const keep = new Set(rows.map((r) => r.entry));
      const removed = original.current.filter((r) => !keep.has(r.entry)).map((r) => r.entry);
      await client.removeFromPlaylist(id, removed);
      // Déplacements : seulement les titres qui ne sont pas déjà à leur place.
      const current = original.current.filter((r) => keep.has(r.entry)).map((r) => r.entry);
      for (let i = 0; i < rows.length; i++) {
        const want = rows[i].entry;
        if (current[i] === want) continue;
        await client.movePlaylistItem(id, want, i);
        current.splice(current.indexOf(want), 1);
        current.splice(i, 0, want);
      }
      if (newName !== initialName) await client.updatePlaylist(id, { name: newName });
      refetch(`playlist:${id}`);
      refetch(accessKey(id));
      refetch(LIBRARY_KEY);
      refetch('playlists');
      toast(t('playlist.saved'));
      goBack();
    } catch {
      toast(t('playlist.saveError'));
      setSaving(false);
    }
  };

  /* -------- glisser ≡ pour réordonner -------- */
  const list = useRef<HTMLDivElement>(null);
  const drag = useRef<{ from: number; startY: number; h: number; pointerId: number; to: number } | null>(null);
  const paint = (dy: number) => {
    const d = drag.current;
    const els = list.current?.children;
    if (!d || !els) return;
    d.to = Math.max(0, Math.min(rows.length - 1, d.from + Math.round(dy / d.h)));
    for (let i = 0; i < els.length; i++) {
      const el = els[i] as HTMLElement;
      let y = 0;
      if (i === d.from) y = dy;
      else if (d.from < d.to && i > d.from && i <= d.to) y = -d.h;
      else if (d.from > d.to && i < d.from && i >= d.to) y = d.h;
      el.style.transform = y ? `translateY(${y}px)` : '';
      el.classList.toggle('is-dragging', i === d.from);
    }
  };
  const endDrag = (commit: boolean) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const els = list.current?.children;
    if (els)
      for (const el of Array.from(els)) {
        (el as HTMLElement).style.transform = '';
        el.classList.remove('is-dragging');
      }
    if (commit) move(d.from, d.to);
  };
  // Sortie de la page pendant un glissement : on annule.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => endDrag(false), []);
  const startDrag = (e: ReactPointerEvent<HTMLButtonElement>, i: number) => {
    const row = list.current?.children[i] as HTMLElement | undefined;
    if (!row) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { from: i, to: i, startY: e.clientY, h: row.getBoundingClientRect().height, pointerId: e.pointerId };
    paint(0);
  };

  return (
    <div className="page playlist-edit">
      <div className="playlist-edit__bar">
        <button className="playlist-edit__cancel" onClick={goBack} disabled={saving}>
          {t('common.cancel')}
        </button>
        <strong>{t('playlist.edit')}</strong>
        <button className="playlist-edit__save" onClick={() => void save()} disabled={saving || !name.trim()}>
          {t('playlist.save')}
        </button>
      </div>
      <Cover src={image} className="playlist-edit__cover" />
      <label className="playlist-edit__name">
        <span>{t('playlist.name')}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="off" />
      </label>
      {!editable && <p className="playlist-edit__help">{t('playlist.editUnsupported')}</p>}
      {editable && rows.length > 0 && <p className="playlist-edit__help">{t('playlist.editHelp')}</p>}
      <div className="playlist-edit__list" ref={list}>
        {editable &&
          rows.map((r, i) => (
            <div key={r.entry} className="playlist-edit__row">
              <button
                className="icon-btn playlist-edit__remove"
                onClick={() => remove(i)}
                aria-label={t('playlist.removeNamed', { title: r.track.title })}
              >
                <IconRemove />
              </button>
              <Cover src={client.imageUrl(r.track.imageId, r.track.imageTag, 120)} className="cover--sm" />
              <span className="sheet__titles">
                <strong>{r.track.title}</strong>
                <span>{r.track.artist}</span>
              </span>
              <button
                className="icon-btn playlist-edit__handle"
                data-no-elastic
                aria-label={t('player.reorder', { title: r.track.title })}
                onPointerDown={(e) => startDrag(e, i)}
                onPointerMove={(e) => {
                  const d = drag.current;
                  if (d && d.pointerId === e.pointerId) paint(e.clientY - d.startY);
                }}
                onPointerUp={() => endDrag(true)}
                onPointerCancel={() => endDrag(false)}
                onContextMenu={(e) => e.preventDefault()}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp') move(i, i - 1);
                  else if (e.key === 'ArrowDown') move(i, i + 1);
                  else if (e.key === 'Delete' || e.key === 'Backspace') remove(i);
                  else return;
                  e.preventDefault();
                }}
              >
                <IconDragHandle />
              </button>
            </div>
          ))}
      </div>
    </div>
  );
}
