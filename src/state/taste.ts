import type { JellyfinClient } from '../core/jellyfin/client';
import type { Track } from '../core/jellyfin/types';
import { buildTaste, rankSuggestions, type Taste } from '../core/taste';
import { isFavorite } from './favorites';
import { excludedIds, isDisliked, onLikesChange } from './likes';

/**
 * Profil de goûts du compte connecté, à partir de ce que le serveur sait déjà (aimés, « je n'aime pas »,
 * titres les plus écoutés). Recalculé au plus toutes les 30 minutes, et dès qu'un goût change.
 */
const TTL = 30 * 60 * 1000;
let taste: Taste | null = null;
let loadedAt = 0;
let loading: Promise<Taste | null> | null = null;
let sources: { liked: Track[]; disliked: Track[]; played: Track[] } | null = null;

function rebuild() {
  if (!sources) return;
  taste = buildTaste({
    liked: sources.liked.filter((tr) => isFavorite(tr.id, true)),
    disliked: sources.disliked.filter((tr) => isDisliked(tr.id, true)),
    played: sources.played,
    excluded: excludedIds(),
  });
}
onLikesChange(rebuild);

export function ensureTaste(client: JellyfinClient): Promise<Taste | null> {
  if (taste && Date.now() - loadedAt < TTL) return Promise.resolve(taste);
  if (!loading) {
    loading = (async () => {
      try {
        const [liked, disliked, played] = await Promise.all([
          client.tracks({ favorites: true, sort: 'Random', limit: 400 }),
          client.tracks({ disliked: true, sort: 'Random', limit: 500 }).catch(() => ({ items: [] as Track[] })),
          client.tracks({ sort: 'PlayCount', order: 'Descending', played: true, limit: 300 }),
        ]);
        sources = { liked: liked.items, disliked: disliked.items, played: played.items };
        rebuild();
        loadedAt = Date.now();
      } catch {
        /* hors ligne : on garde le profil précédent */
      } finally {
        loading = null;
      }
      return taste;
    })();
  }
  return loading;
}

/** Suggestions classées selon les goûts, sans les titres « je n'aime pas ». */
export async function suggest(client: JellyfinClient, tracks: Track[], limit?: number): Promise<Track[]> {
  const t = await ensureTaste(client);
  const disliked = new Set(t?.disliked ?? []);
  const out = rankSuggestions(t, tracks, {
    isDisliked: (tr) => isDisliked(tr.id, tr.disliked || disliked.has(tr.id)),
  });
  return limit ? out.slice(0, limit) : out;
}

export function resetTaste() {
  taste = null;
  sources = null;
  loadedAt = 0;
}
