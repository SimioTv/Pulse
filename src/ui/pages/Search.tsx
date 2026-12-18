import type { Track } from '../../core/jellyfin/types';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../components/Actions';
import { AlbumCard, ArtistCard, Shelf } from '../components/Cards';
import { Cover } from '../components/Cover';
import { navigate, tabResets } from '../router';
import { IconClose, IconSearch } from '../components/Icons';
import { TrackRow } from '../components/TrackRow';
import { useClient } from '../../state/auth';
import { useQuery } from '../../state/cache';
import { usePlayer } from '../../state/player';
import { t } from '../../i18n';
import { setSearchTerm, useSearchTerm } from '../../state/searchTerm';

// Changer d'onglet vide la recherche ; ouvrir un résultat puis revenir la garde.
tabResets.add((tab) => {
  if (tab === 'search') setSearchTerm('');
});

export function SearchPage() {
  const client = useClient();
  const player = usePlayer();
  const term = useSearchTerm();
  const setTerm = setSearchTerm;
  const [debounced, setDebounced] = useState(term.trim());
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(term.trim()), 300);
    return () => clearTimeout(timer);
  }, [term]);

  const { data, loading, error } = useQuery(debounced.length >= 2 ? `search:${debounced.toLowerCase()}` : null, () =>
    client.search(debounced),
  );
  const genres = useQuery('genres', () => client.genres(40));

  const empty = data && !data.tracks.length && !data.albums.length && !data.artists.length;

  return (
    <div className="page page--search">
      <header className="lib-head">
        <Avatar />
        <h1>{t('nav.search')}</h1>
      </header>
      <div className="search-box">
        <IconSearch size={22} />
        <input
          ref={input}
          className="search-input"
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder={t('search.placeholder')}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        {term && (
          <button
            className="icon-btn small"
            // Le champ garde le focus (et le clavier reste ouvert) : on efface pour retaper aussitôt.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              setTerm('');
              input.current?.focus();
            }}
            aria-label={t('common.clear')}
          >
            <IconClose size={20} />
          </button>
        )}
      </div>

      {debounced.length < 2 && genres.data && (
        <section className="section">
          <h2>{t('search.browseAll')}</h2>
          <div className="genre-grid">
            {genres.data.map((g, i) => (
              <GenreTile key={g.id} id={g.id} name={g.name} index={i} />
            ))}
          </div>
        </section>
      )}

      {loading && debounced.length >= 2 && !data && (
        <div className="page-loading small">
          <span className="spinner" />
        </div>
      )}
      {error && <p className="empty">{error}</p>}
      {empty && <p className="empty">{t('search.noResults', { term: debounced })}</p>}

      {data && data.artists.length > 0 && (
        <Shelf title={t('library.artists')}>
          {data.artists.map((a) => (
            <ArtistCard key={a.id} artist={a} />
          ))}
        </Shelf>
      )}
      {data && data.tracks.length > 0 && (
        <section className="section">
          <h2>{t('source.tracks')}</h2>
          <div className="track-list">
            {data.tracks.slice(0, 12).map((tr) => (
              <TrackRow
                key={tr.id}
                track={tr}
                onPlay={async () => {
                  const source = { type: 'mix' as const, name: t('menu.radioName', { title: tr.title }) };
                  let mix: Track[] = [];
                  try {
                    mix = (await client.instantMix(tr.id, 50)).filter((m) => m.id !== tr.id);
                  } catch {
                    /* lecture du titre seul */
                  }
                  void player.playTracks([tr, ...mix], 0, { source });
                }}
              />
            ))}
          </div>
        </section>
      )}
      {data && data.albums.length > 0 && (
        <Shelf title={t('library.albums')}>
          {data.albums.map((a) => (
            <AlbumCard key={a.id} album={a} />
          ))}
        </Shelf>
      )}
    </div>
  );
}

/** Tuile de genre façon Spotify : couleur + pochette inclinée d'un album du genre. */
function GenreTile({ id, name, index }: { id: string; name: string; index: number }) {
  const client = useClient();
  const { data } = useQuery(`genrecover:${id}`, () => client.albumsByGenre(id, { limit: 1, random: true }));
  const album = data?.[0];
  return (
    <button
      className="genre"
      style={{ ['--hue' as string]: (index * 47 + 330) % 360 }}
      onClick={() => navigate(`/genre/${id}/${encodeURIComponent(name)}`)}
    >
      <span>{name}</span>
      {album && <Cover src={client.imageUrl(album.id, album.imageTag, 160)} className="genre__cover" />}
    </button>
  );
}
