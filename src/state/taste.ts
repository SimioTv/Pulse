import { genreKey, type JellyfinClient } from '../core/jellyfin/client';
import type { Track } from '../core/jellyfin/types';
import { buildTaste, rankSuggestions, sessionContext, type Taste } from '../core/taste';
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
          client.tracks({ favorites: true, sort: 'Random', limit: 400, lite: true }),
          client
            .tracks({ disliked: true, sort: 'Random', limit: 500, lite: true })
            .catch(() => ({ items: [] as Track[] })),
          client.tracks({ sort: 'PlayCount', order: 'Descending', played: true, limit: 300, lite: true }),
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

/**
 * Mix aléatoire prêt à l'avance : préparé en arrière-plan (Accueil, mode voiture), il démarre
 * sans attendre le serveur. Gardé en mémoire seulement, 10 minutes au plus, pour le même compte.
 * Les goûts changés entre-temps sont réappliqués au moment de le lancer.
 */
const MIX_TTL = 10 * 60 * 1000;
let mix: { client: JellyfinClient; size: number; at: number; tracks: Promise<Track[]> } | null = null;

function buildMix(client: JellyfinClient, size: number) {
  const tracks = (async () => {
    // Titres au hasard et profil de goûts demandés en même temps.
    const [random] = await Promise.all([client.randomTracks(size * 2), ensureTaste(client)]);
    return suggest(client, random, size);
  })();
  const entry = { client, size, at: Date.now(), tracks };
  tracks.catch(() => {
    if (mix === entry) mix = null;
  });
  return entry;
}

/** Prépare le prochain mix s'il n'y en a pas déjà un, récent, pour ce compte. */
export function prepareMix(client: JellyfinClient, size = 150) {
  if (mix && mix.client === client && mix.size >= size && Date.now() - mix.at < MIX_TTL) return;
  mix = buildMix(client, size);
}

/** Mix à lancer tout de suite (celui préparé s'il y en a un), et le suivant se prépare. */
export async function takeMix(client: JellyfinClient, size = 150): Promise<Track[]> {
  prepareMix(client, size);
  const current = mix!;
  mix = null;
  let tracks: Track[];
  try {
    tracks = await current.tracks;
  } catch {
    tracks = await buildMix(client, size).tracks;
  }
  const excluded = excludedIds();
  const out = tracks.filter((tr) => !excluded.has(tr.id) && !isDisliked(tr.id, tr.disliked)).slice(0, size);
  setTimeout(() => prepareMix(client, size), 2000);
  return out;
}

function resetMix() {
  mix = null;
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

/**
 * Lecture continue : titres à enchaîner après ce qui a été lancé volontairement (`launched`, dans l'ordre).
 * Candidats : mix Jellyfin du dernier titre et d'un autre titre lancé, plus des titres aimés du même style.
 * Classement : goûts (aimés, écoutes, artistes) + ressemblance avec ce qui a été lancé ; sans historique,
 * seule la ressemblance compte. Jamais un titre « je n'aime pas », exclu ou déjà dans la file.
 */
export async function continuation(
  client: JellyfinClient,
  launched: Track[],
  exclude: Set<string>,
  limit = 20,
): Promise<Track[]> {
  const cur = launched[launched.length - 1];
  if (!cur) return [];
  const others = launched.slice(0, -1);
  const seed2 = others.length ? others[Math.floor(Math.random() * others.length)] : undefined;
  const [t, a, b] = await Promise.all([
    ensureTaste(client),
    client.instantMix(cur.id, 60),
    seed2 ? client.instantMix(seed2.id, 40).catch(() => [] as Track[]) : Promise.resolve([] as Track[]),
  ]);
  const ctx = sessionContext(launched);
  // Titres aimés qui partagent un genre ou l'artiste de ce qui a été lancé (complétés pour la lecture).
  const likedIds = (sources?.liked ?? [])
    .filter((tr) => !exclude.has(tr.id) && isFavorite(tr.id, true))
    .filter(
      (tr) =>
        ctx.artists.has((tr.artistId ?? tr.artist ?? '').toLowerCase()) ||
        (tr.genres ?? []).some((g) => ctx.genres.has(genreKey(g))),
    )
    .slice(0, 12)
    .map((tr) => tr.id);
  const liked = likedIds.length ? await client.tracksByIds(likedIds).catch(() => [] as Track[]) : [];
  const excluded = excludedIds();
  const seen = new Set<string>();
  const pool = [...a, ...b, ...liked].filter(
    (tr) => !exclude.has(tr.id) && !excluded.has(tr.id) && !seen.has(tr.id) && !!seen.add(tr.id),
  );
  const disliked = new Set(t?.disliked ?? []);
  return rankSuggestions(t, pool, {
    context: ctx,
    isDisliked: (tr) => isDisliked(tr.id, tr.disliked || disliked.has(tr.id)),
  }).slice(0, limit);
}

export function resetTaste() {
  resetMix();
  taste = null;
  sources = null;
  loadedAt = 0;
}
