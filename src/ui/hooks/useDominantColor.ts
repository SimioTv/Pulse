import { useEffect, useState } from 'react';

const colorCache = new Map<string, string>();

/**
 * Couleur dominante d'une pochette (dégradés façon Spotify).
 * Jellyfin autorise le CORS, l'image peut donc être lue dans un canvas.
 */
export function useDominantColor(url: string | undefined, fallback = 'var(--surface-2)') {
  const [color, setColor] = useState(() => (url && colorCache.get(url)) || fallback);
  useEffect(() => {
    if (!url) {
      setColor(fallback);
      return;
    }
    const hit = colorCache.get(url);
    if (hit) {
      setColor(hit);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        let r = 0,
          g = 0,
          b = 0,
          n = 0;
        for (let i = 0; i < data.length; i += 4) {
          const R = data[i],
            G = data[i + 1],
            B = data[i + 2];
          const max = Math.max(R, G, B),
            min = Math.min(R, G, B);
          const sat = max === 0 ? 0 : (max - min) / max;
          const w = 0.25 + sat * 2; // privilégie les couleurs saturées
          if (max < 24 || min > 235) continue;
          r += R * w;
          g += G * w;
          b += B * w;
          n += w;
        }
        if (!n) return;
        r /= n;
        g /= n;
        b /= n;
        // Assombrit légèrement pour garder le texte blanc lisible.
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const k = lum > 150 ? 150 / lum : 1;
        const c = `rgb(${Math.round(r * k)}, ${Math.round(g * k)}, ${Math.round(b * k)})`;
        colorCache.set(url, c);
        if (!cancelled) setColor(c);
      } catch {
        /* canvas protégé : on garde la couleur par défaut */
      }
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [url, fallback]);
  return color;
}
