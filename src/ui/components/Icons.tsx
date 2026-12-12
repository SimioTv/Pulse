import type { ReactNode, SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 24, children, ...rest }: P & { children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}

export const IconHome = ({ filled, ...p }: P & { filled?: boolean }) => (
  <Svg {...p}>
    {filled ? (
      <path d="M12 3.2 3 10v10.5c0 .6.4 1 1 1h5.5v-6.5h5v6.5H20c.6 0 1-.4 1-1V10l-9-6.8Z" />
    ) : (
      <path d="M12 3.2 3 10v10.5c0 .6.4 1 1 1h5.5v-6.5h5v6.5H20c.6 0 1-.4 1-1V10l-9-6.8Zm7 16.3h-2.5V13h-9v6.5H5v-8.5l7-5.3 7 5.3v8.5Z" />
    )}
  </Svg>
);

export const IconSearch = ({ filled, ...p }: P & { filled?: boolean }) => (
  <Svg {...p}>
    <path
      d="M10.5 3a7.5 7.5 0 0 1 5.96 12.06l4.24 4.24-1.4 1.4-4.24-4.24A7.5 7.5 0 1 1 10.5 3Zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11Z"
      strokeWidth={filled ? 1.2 : 0}
      stroke="currentColor"
    />
  </Svg>
);

export const IconLibrary = ({ filled, ...p }: P & { filled?: boolean }) => (
  <Svg {...p}>
    <path d="M4 3h2v18H4V3Zm5 0h2v18H9V3Zm4.6.8 1.9-.6 5.4 17-1.9.6-5.4-17Z" opacity={filled ? 1 : 0.92} />
  </Svg>
);

export const IconPlay = (p: P) => (
  <Svg {...p}>
    <path d="M7 4.5v15a1 1 0 0 0 1.53.85l12-7.5a1 1 0 0 0 0-1.7l-12-7.5A1 1 0 0 0 7 4.5Z" />
  </Svg>
);

export const IconPause = (p: P) => (
  <Svg {...p}>
    <rect x="6" y="4" width="4.2" height="16" rx="1.2" />
    <rect x="13.8" y="4" width="4.2" height="16" rx="1.2" />
  </Svg>
);

export const IconNext = (p: P) => (
  <Svg {...p}>
    <path d="M5 5.2v13.6a.9.9 0 0 0 1.4.75L16 13v5.5a1 1 0 0 0 2 0v-13a1 1 0 0 0-2 0V11L6.4 4.45A.9.9 0 0 0 5 5.2Z" />
  </Svg>
);

export const IconPrev = (p: P) => (
  <Svg {...p}>
    <path d="M19 5.2v13.6a.9.9 0 0 1-1.4.75L8 13v5.5a1 1 0 0 1-2 0v-13a1 1 0 0 1 2 0V11l9.6-6.55A.9.9 0 0 1 19 5.2Z" />
  </Svg>
);

export const IconShuffle = (p: P) => (
  <Svg {...p}>
    <path d="M17 3.5 21 7l-4 3.5V8h-1.6c-1.2 0-2.3.6-3 1.6l-1.2 1.7-1.2-1.7.1-.1C11 7.7 13.1 6 15.4 6H17V3.5ZM3 6h2.6c2.3 0 4.4 1.7 5.3 3.5L13.5 14c.7 1 1.8 1.9 3 1.9H17v-2.5l4 3.6-4 3.5V18h-.5c-2.3 0-4.4-1.6-5.3-3.4L8.7 10.1C8 9 6.8 8 5.6 8H3V6Zm0 10h2.6c1.2 0 2.1-.7 2.8-1.6l1.2-1.7 1.2 1.7-.1.1C9.7 16.3 7.9 18 5.6 18H3v-2Z" />
  </Svg>
);

export const IconRepeat = ({ one, ...p }: P & { one?: boolean }) => (
  <Svg {...p}>
    <path d="M7 6h10.2l-1.6-1.6L17 3l4 4-4 4-1.4-1.4L17.2 8H7a2 2 0 0 0-2 2v2H3v-2a4 4 0 0 1 4-4Zm12 6h2v2a4 4 0 0 1-4 4H6.8l1.6 1.6L7 21l-4-4 4-4 1.4 1.4L6.8 16H17a2 2 0 0 0 2-2v-2Z" />
    {one && (
      <text x="12" y="14.6" fontSize="7" fontWeight="800" textAnchor="middle" fontFamily="system-ui">
        1
      </text>
    )}
  </Svg>
);

export const IconHeart = ({ filled, ...p }: P & { filled?: boolean }) => (
  <Svg {...p}>
    {filled ? (
      <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.3 3.1 4.5 7 4.5c2 0 3.6 1.1 5 2.8 1.4-1.7 3-2.8 5-2.8 3.9 0 6.1 3.8 4.6 7.3C19.5 16.4 12 21 12 21Z" />
    ) : (
      <path d="M7 4.5c2 0 3.6 1.1 5 2.8 1.4-1.7 3-2.8 5-2.8 3.9 0 6.1 3.8 4.6 7.3C19.5 16.4 12 21 12 21s-7.5-4.6-9.6-9.2C.9 8.3 3.1 4.5 7 4.5Zm0 2c-2.4 0-3.7 2.3-2.8 4.5 1.4 3 5.8 6.2 7.8 7.6 2-1.4 6.4-4.6 7.8-7.6.9-2.2-.4-4.5-2.8-4.5-1.6 0-2.8 1-4.2 2.9L12 10.4l-.8-1C9.8 7.5 8.6 6.5 7 6.5Z" />
    )}
  </Svg>
);

export const IconChevronDown = (p: P) => (
  <Svg {...p}>
    <path d="m12 15.6-6.7-6.7 1.4-1.4 5.3 5.3 5.3-5.3 1.4 1.4-6.7 6.7Z" />
  </Svg>
);

export const IconBack = (p: P) => (
  <Svg {...p}>
    <path d="M15.4 4.6 8 12l7.4 7.4-1.4 1.4L5.2 12 14 3.2l1.4 1.4Z" />
  </Svg>
);

export const IconMore = (p: P) => (
  <Svg {...p}>
    <circle cx="5" cy="12" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="19" cy="12" r="1.8" />
  </Svg>
);

export const IconLyrics = (p: P) => (
  <Svg {...p}>
    <path
      fillRule="evenodd"
      d="M4 3.5h16A1.5 1.5 0 0 1 21.5 5v11a1.5 1.5 0 0 1-1.5 1.5H9.2L5 21v-3.5H4A1.5 1.5 0 0 1 2.5 16V5A1.5 1.5 0 0 1 4 3.5ZM6.5 8v1.7h11V8h-11Zm0 3.6v1.7h7.5v-1.7H6.5Z"
    />
  </Svg>
);

export const IconQueue = (p: P) => (
  <Svg {...p}>
    <path d="M3 5h13v2H3V5Zm0 6h13v2H3v-2Zm0 6h8v2H3v-2Zm14-3.8V22l5-4.4-5-4.4Z" />
  </Svg>
);

export const IconClose = (p: P) => (
  <Svg {...p}>
    <path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4 6.4 5Z" />
  </Svg>
);

export const IconSettings = (p: P) => (
  <Svg {...p}>
    <path d="M13.9 2.5 14.4 5c.6.2 1.2.6 1.7 1l2.4-.8 1.9 3.3-1.9 1.7a6.7 6.7 0 0 1 0 2l1.9 1.7-1.9 3.3-2.4-.8c-.5.4-1.1.7-1.7 1l-.5 2.5h-3.8l-.5-2.5c-.6-.2-1.2-.6-1.7-1l-2.4.8-1.9-3.3 1.9-1.7a6.7 6.7 0 0 1 0-2L3.6 8.5l1.9-3.3 2.4.8c.5-.4 1.1-.7 1.7-1l.5-2.5h3.8ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" />
  </Svg>
);

export const IconAlbum = (p: P) => (
  <Svg {...p}>
    <path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm0 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z" />
  </Svg>
);

export const IconArtist = (p: P) => (
  <Svg {...p}>
    <path d="M12 3a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Zm0 8.5c4.4 0 8 2.2 8 5V21H4v-2.5c0-2.8 3.6-5 8-5Zm0 2c-3.4 0-5.7 1.6-6 3h12c-.3-1.4-2.6-3-6-3Z" />
  </Svg>
);

export const IconPlaylistAdd = (p: P) => (
  <Svg {...p}>
    <path d="M3 5h13v2H3V5Zm0 6h13v2H3v-2Zm0 6h9v2H3v-2Zm15-3h-3v-2h3V9h2v3h3v2h-3v3h-2v-3Z" />
  </Svg>
);

export const IconPlayNext = (p: P) => (
  <Svg {...p}>
    <path d="M3 5h12v2H3V5Zm0 12h8v2H3v-2Zm0-6h8v2H3v-2Zm11 0 7 4-7 4v-8Z" />
  </Svg>
);

export const IconDownload = (p: P) => (
  <Svg {...p}>
    <path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm1 3v6.6l2.3-2.3 1.4 1.4L12 17.4l-4.7-4.7 1.4-1.4 2.3 2.3V7h2Z" />
  </Svg>
);

export const IconDownloaded = (p: P) => (
  <Svg {...p}>
    <path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm1 5h-2v6.6l-2.3-2.3-1.4 1.4 4.7 4.7 4.7-4.7-1.4-1.4-2.3 2.3V7Z" />
  </Svg>
);

export const IconMoon = (p: P) => (
  <Svg {...p}>
    <path d="M14.5 2.5a9.5 9.5 0 1 0 7 15.9A8 8 0 0 1 14.5 2.5Zm-3.9 2.7a10 10 0 0 0 7.8 13.3A7.5 7.5 0 1 1 10.6 5.2Z" />
  </Svg>
);

export const IconPin = (p: P) => (
  <Svg {...p}>
    <path d="m14.6 2.4 7 7-1.4 1.4-1-1-3.3 3.3.4 4.6-1.4 1.4-4.1-4.1-5.4 5.4-1.4-1.4 5.4-5.4-4.1-4.1 1.4-1.4 4.6.4L14.6 5l-1-1 1-1.6Z" />
  </Svg>
);

export const IconPlus = (p: P) => (
  <Svg {...p}>
    <path d="M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7V4Z" />
  </Svg>
);

export const IconGrid = (p: P) => (
  <Svg {...p}>
    <path d="M4 4h7v7H4V4Zm2 2v3h3V6H6Zm7-2h7v7h-7V4Zm2 2v3h3V6h-3ZM4 13h7v7H4v-7Zm2 2v3h3v-3H6Zm7-2h7v7h-7v-7Zm2 2v3h3v-3h-3Z" />
  </Svg>
);

export const IconList = (p: P) => (
  <Svg {...p}>
    <path d="M4 5h16v2H4V5Zm0 6h16v2H4v-2Zm0 6h16v2H4v-2Z" />
  </Svg>
);

export const IconSort = (p: P) => (
  <Svg {...p}>
    <path d="m8 3 4 4-1.4 1.4L9 6.8V15H7V6.8L5.4 8.4 4 7l4-4Zm9 6v8.2l1.6-1.6L20 17l-4 4-4-4 1.4-1.4 1.6 1.6V9h2Z" />
  </Svg>
);

export const IconChevronRight = (p: P) => (
  <Svg {...p}>
    <path d="m9.4 4.6 7.4 7.4-7.4 7.4L8 18l6-6-6-6 1.4-1.4Z" />
  </Svg>
);

export const IconEqualizer = (p: P) => (
  <Svg {...p}>
    <path
      d="M6 3h2v6h2v2H8v10H6V11H4V9h2V3Zm7 0h2v12h2v2h-2v4h-2v-4h-2v-2h2V3Zm6 0h2v4h2v2h-2v12h-2V9h-2V7h2V3Z"
      transform="translate(-1.5 0)"
    />
  </Svg>
);

export const IconRadio = (p: P) => (
  <Svg {...p}>
    <path d="M12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm-4.2-2.2 1.4 1.4a4 4 0 0 0 0 5.6l-1.4 1.4a6 6 0 0 1 0-8.4Zm8.4 0a6 6 0 0 1 0 8.4l-1.4-1.4a4 4 0 0 0 0-5.6l1.4-1.4ZM5 5l1.4 1.4a8 8 0 0 0 0 11.2L5 19A10 10 0 0 1 5 5Zm14 0a10 10 0 0 1 0 14l-1.4-1.4a8 8 0 0 0 0-11.2L19 5Z" />
  </Svg>
);

export const IconCheck = (p: P) => (
  <Svg {...p}>
    <path d="m9.5 16.2-4.2-4.2-1.4 1.4 5.6 5.6 11-11-1.4-1.4-9.6 9.6Z" />
  </Svg>
);

export const IconOffline = (p: P) => (
  <Svg {...p}>
    <path d="m3.3 2 18.7 18.7-1.4 1.4-5.9-5.9-2.7 3.4-10-12.4A15 15 0 0 1 4.3 5L1.9 3.4 3.3 2Zm8.7 3c3.6 0 7 1.3 9.6 3.4l-4.6 5.7-1.4-1.4 3.2-4A13 13 0 0 0 12 7c-1 0-2 .1-3 .3L7.4 5.7A15 15 0 0 1 12 5Z" />
  </Svg>
);

/** Poignée de déplacement (trois barres). */
export const IconDragHandle = (p: P) => (
  <Svg {...p}>
    <path d="M4 7h16v1.8H4V7Zm0 4.1h16v1.8H4v-1.8Zm0 4.1h16V17H4v-1.8Z" />
  </Svg>
);

/** « Je n'aime pas » : cercle barré d'un trait (même style plein que les autres). */
export const IconDislike = (p: P) => (
  <Svg {...p}>
    <path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM7 11h10v2H7v-2Z" />
  </Svg>
);

/** « Exclure de mes goûts » : cercle avec une croix. */
export const IconExclude = (p: P) => (
  <Svg {...p}>
    <path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-2.8 3.8 2.8 2.8 2.8-2.8 1.4 1.4-2.8 2.8 2.8 2.8-1.4 1.4-2.8-2.8-2.8 2.8-1.4-1.4 2.8-2.8-2.8-2.8 1.4-1.4Z" />
  </Svg>
);

/** Récap : barres. */
export const IconChart = (p: P) => (
  <Svg {...p}>
    <path d="M4 20V10h3v10H4Zm6.5 0V4h3v16h-3ZM17 20v-7h3v7h-3Z" />
  </Svg>
);

export const IconComputer = (p: P) => (
  <Svg {...p}>
    <path d="M4 5h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7v2h3v2H8v-2h3v-2H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm1 2v7h14V7H5Z" />
  </Svg>
);

export const IconPhone = (p: P) => (
  <Svg {...p}>
    <path d="M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm0 2v16h8V4H8Zm3 13h2v2h-2v-2Z" />
  </Svg>
);

export const IconVolume = (p: P) => (
  <Svg {...p}>
    <path d="M3 9h4l5-4v14l-5-4H3V9Zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4ZM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6Z" />
  </Svg>
);

/* ---- 0.9.2 : mode voiture et playlists ---- */

export const IconCar = (p: P) => (
  <Svg {...p}>
    <path d="M7.2 4h9.6c.8 0 1.5.5 1.8 1.2L20.8 11H21a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-1v1.5a1 1 0 0 1-1 1h-1.5a1 1 0 0 1-1-1V19h-9v1.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V19H3a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h.2l2.2-5.8C5.7 4.5 6.4 4 7.2 4Zm0 2-1.9 5h13.4l-1.9-5H7.2ZM4 13v4h16v-4H4Zm2.5.8a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Zm11 0a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Z" />
  </Svg>
);

export const IconExit = (p: P) => (
  <Svg {...p}>
    <path d="M14 3h4a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3h-4v-2h4a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-4V3Zm-3.3 4.3 1.4-1.4L18.2 12l-6.1 6.1-1.4-1.4 3.7-3.7H3v-2h11.4l-3.7-3.7Z" />
  </Svg>
);

export const IconEdit = (p: P) => (
  <Svg {...p}>
    <path d="M15.6 3.6a2 2 0 0 1 2.8 0l2 2a2 2 0 0 1 0 2.8L9 19.8 3 21l1.2-6L15.6 3.6ZM17 5 6 16l-.5 2.5L8 18 19 7l-2-2Z" />
  </Svg>
);

export const IconTrash = (p: P) => (
  <Svg {...p}>
    <path d="M9 2h6l1 2h5v2H3V4h5l1-2ZM5 8h14l-1.1 12.2A2 2 0 0 1 15.9 22H8.1a2 2 0 0 1-2-1.8L5 8Zm2.2 2 .9 10h7.8l.9-10H7.2Z" />
  </Svg>
);

export const IconGlobe = (p: P) => (
  <Svg {...p}>
    <path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm-2.4 2.3A8 8 0 0 0 4.1 11h3.4c.1-2.4.8-4.8 2.1-6.7Zm4.8 0c1.3 1.9 2 4.3 2.1 6.7h3.4a8 8 0 0 0-5.5-6.7ZM12 4.6c-1.3 1.7-2.4 4-2.5 6.4h5c-.1-2.4-1.2-4.7-2.5-6.4ZM4.1 13a8 8 0 0 0 5.5 6.7c-1.3-1.9-2-4.3-2.1-6.7H4.1Zm5.4 0c.1 2.4 1.2 4.7 2.5 6.4 1.3-1.7 2.4-4 2.5-6.4h-5Zm7 0c-.1 2.4-.8 4.8-2.1 6.7a8 8 0 0 0 5.5-6.7h-3.4Z" />
  </Svg>
);

export const IconLock = (p: P) => (
  <Svg {...p}>
    <path d="M12 2a5 5 0 0 1 5 5v3h1a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h1V7a5 5 0 0 1 5-5Zm0 2a3 3 0 0 0-3 3v3h6V7a3 3 0 0 0-3-3ZM6 12v8h12v-8H6Z" />
  </Svg>
);

export const IconRemove = (p: P) => (
  <Svg {...p}>
    <path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-5 7h10v2H7v-2Z" />
  </Svg>
);

/* ---- 0.9.4 : catégories des réglages ---- */

export const IconUser = (p: P) => (
  <Svg {...p}>
    <path d="M12 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM4 21a8 8 0 0 1 16 0h-2a6 6 0 0 0-12 0H4Z" />
  </Svg>
);

export const IconInfo = (p: P) => (
  <Svg {...p}>
    <path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-1 6h2v7h-2v-7Zm0-3h2v2h-2V7Z" />
  </Svg>
);

export const IconPalette = (p: P) => (
  <Svg {...p}>
    <path d="M12 2c5.5 0 10 4 10 9 0 3.3-2.7 5-5 5h-1.8c-.7 0-1.2.6-1.2 1.2 0 .3.1.6.3.8.4.5.7 1.1.7 1.8 0 1.2-1 2.2-2.2 2.2C7 22 2 17.5 2 12 2 6.5 6.5 2 12 2Zm0 2a8 8 0 0 0-.4 16h.2c.1 0 .2-.1.2-.2 0-.2-.1-.4-.2-.5-.5-.6-.8-1.3-.8-2.1 0-1.8 1.4-3.2 3.2-3.2H17c1.3 0 3-1 3-3 0-3.8-3.6-7-8-7ZM7.5 10a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm3-4a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm5 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z" />
  </Svg>
);

export const IconDevices = (p: P) => (
  <Svg {...p}>
    <path d="M3 5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v2h-2V5H5v9h8v2H9v2h4v2H6v-2h1v-2H5a2 2 0 0 1-2-2V5Zm13 4h4a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Zm0 2v8h4v-8h-4Z" />
  </Svg>
);

export const IconWave = (p: P) => (
  <Svg {...p}>
    <path d="M11 3h2v18h-2V3ZM7 7h2v10H7V7Zm8 2h2v6h-2V9ZM3 10h2v4H3v-4Zm16-1h2v6h-2V9Z" />
  </Svg>
);
