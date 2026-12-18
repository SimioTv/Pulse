import { useEffect, useRef, type ReactNode } from 'react';
import { goBack } from '../router';
import { usePlayer } from '../../state/player';
import { getSettings } from '../../state/settings';
import { useDominantColor } from '../hooks/useDominantColor';
import { Cover } from './Cover';
import { IconBack, IconPause, IconPlay, IconShuffle } from './Icons';
import { t } from '../../i18n';

/**
 * Barre du haut qui devient opaque en défilant.
 * Mise à jour directe du style (au plus une fois par image), sans re-rendu React pendant le défilement.
 */
export function TopBar({
  title,
  color,
  onBack,
  actions,
}: {
  title: string;
  color: string;
  onBack?: () => void;
  actions?: ReactNode;
}) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = document.querySelector('.content');
    const node = bar.current;
    if (!el || !node) return;
    let frame = 0;
    let last = -1;
    // Page à simple titre (.page-head) : la barre devient opaque pendant que ce titre passe dessous, pour
    // que rien ne défile sous une barre transparente. Page avec grande image : après 180 px.
    const head = node.parentElement?.querySelector<HTMLElement>(':scope > .page-head h1');
    // Sur ces pages, la barre prend le fond de la page (pas celui des cartes) et un filet la sépare du contenu :
    // sinon la première carte qui passe dessous se confond avec elle.
    if (head) node.classList.add('topbar--head');
    const update = () => {
      frame = 0;
      let solid: number;
      if (head) {
        const h = head.getBoundingClientRect();
        const barBottom = node.getBoundingClientRect().bottom;
        solid = Math.min(1, Math.max(0, (barBottom - h.top) / Math.max(1, h.height)));
      } else {
        solid = Math.min(1, Math.max(0, (el.scrollTop - 180) / 120));
      }
      if (solid === last) return;
      last = solid;
      node.style.setProperty('--topbar-o', String(solid));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div className="topbar" ref={bar} style={{ ['--topbar-bg' as string]: color }}>
      <button className="icon-btn topbar__back" onClick={() => (onBack ?? goBack)()} aria-label={t('common.back')}>
        <IconBack />
      </button>
      <span className="topbar__title">{title}</span>
      {actions && <div className="topbar__actions">{actions}</div>}
    </div>
  );
}

export function DetailHero({
  image,
  colorSource,
  title,
  kicker,
  meta,
  round,
  children,
  actions,
}: {
  image?: string;
  colorSource?: string;
  title: string;
  kicker?: ReactNode;
  meta?: ReactNode;
  round?: boolean;
  children?: ReactNode;
  /** Boutons en haut à droite (menu ⋯). */
  actions?: ReactNode;
}) {
  const color = useDominantColor(getSettings().dynamicColors ? (colorSource ?? image) : undefined);
  return (
    <>
      <TopBar title={title} color={color} actions={actions} />
      <header className="hero" style={{ ['--hero-bg' as string]: color }}>
        <Cover src={image} round={round} className="cover--hero" eager />
        <h1 className={`hero__title ${title.length > 28 ? 'is-long' : ''}`}>{title}</h1>
        {kicker && <div className="hero__kicker">{kicker}</div>}
        {meta && <div className="hero__meta">{meta}</div>}
      </header>
      {children}
    </>
  );
}

/** Rangée d'actions : favoris/aléatoire + gros bouton lecture. */
export function ActionRow({
  isCurrentSource,
  onPlay,
  onShuffle,
  left,
}: {
  isCurrentSource: boolean;
  onPlay: () => void;
  onShuffle: () => void;
  left?: ReactNode;
}) {
  const { isPlaying, toggle } = usePlayer();
  const playing = isCurrentSource && isPlaying;
  return (
    <div className="action-row">
      <div className="action-row__left">{left}</div>
      <button className="icon-btn" onClick={onShuffle} aria-label={t('player.shuffle')}>
        <IconShuffle size={28} />
      </button>
      <button
        className="play-btn play-btn--lg"
        onClick={() => (isCurrentSource ? void toggle() : onPlay())}
        aria-label={playing ? t('player.pause') : t('player.play')}
      >
        {playing ? <IconPause size={28} /> : <IconPlay size={28} />}
      </button>
    </div>
  );
}

export function LoadingPage() {
  return (
    <div className="page-loading">
      <span className="spinner" />
    </div>
  );
}

export function ErrorPage({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="page-error">
      <p>{message}</p>
      {onRetry && (
        <button className="pill" onClick={onRetry}>
          {t('common.retry')}
        </button>
      )}
    </div>
  );
}
