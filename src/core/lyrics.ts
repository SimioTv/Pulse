/**
 * Paroles (Jellyfin 10.9+ : GET /Audio/{id}/Lyrics).
 * Réponse : { Metadata: { IsSynced? }, Lyrics: [{ Text, Start? (ticks de 100 ns) }] }.
 */

export interface LyricLine {
  text: string;
  /** Début de la ligne en ms (paroles synchronisées uniquement). */
  startMs?: number;
}

export interface Lyrics {
  synced: boolean;
  lines: LyricLine[];
}

type RawLyrics = {
  Metadata?: { IsSynced?: boolean | null } | null;
  Lyrics?: { Text?: string | null; Start?: number | null }[] | null;
};

export function parseLyrics(raw: RawLyrics | null | undefined): Lyrics | null {
  const rawLines = raw?.Lyrics ?? [];
  const lines: LyricLine[] = rawLines.map((l) => ({
    text: (l.Text ?? '').trim(),
    startMs: typeof l.Start === 'number' ? Math.round(l.Start / 10_000) : undefined,
  }));
  if (!lines.some((l) => l.text)) return null;

  // Certains serveurs donnent des temps à 0 pour des paroles non synchronisées :
  // on ne fait confiance au minutage que s'il progresse vraiment.
  const declared = raw?.Metadata?.IsSynced;
  const times = lines.map((l) => l.startMs).filter((v): v is number => v !== undefined);
  const progresses = times.length === lines.length && new Set(times).size > 1;
  const synced = declared === false ? false : progresses;

  return {
    synced,
    lines: synced
      ? [...lines].sort((a, b) => (a.startMs ?? 0) - (b.startMs ?? 0))
      : lines.map((l) => ({ text: l.text })),
  };
}

/** Index de la ligne en cours à cette position (-1 avant la première). Recherche dichotomique. */
export function activeLineIndex(lines: LyricLine[], positionMs: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((lines[mid].startMs ?? 0) <= positionMs) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}
