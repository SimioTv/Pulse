import { useEffect, type RefObject } from 'react';

/**
 * Effet « ressort » de fin de liste :
 * - en tirant au-delà du haut ou du bas, la liste glisse avec une résistance croissante puis revient en douceur ;
 * - un défilement lancé qui arrive en butée rebondit légèrement au lieu de s'arrêter net ;
 * - en haut d'une page qui le permet, tirer assez loin déclenche « tirer pour actualiser ».
 *
 * Performances : on ne fait que déplacer (translate) la liste, jamais l'étirer. Un déplacement est réalisé
 * par la carte graphique sans redessiner le texte, alors qu'un étirement forçait à tout redessiner à chaque image.
 * Les écouteurs sont passifs : le défilement natif n'est jamais bloqué ni retardé.
 */

type Refresh = () => Promise<void> | void;
let refreshHandler: Refresh | null = null;

/** Une page s'enregistre pour « tirer pour actualiser ». */
export function useRefreshHandler(fn: Refresh | null) {
  useEffect(() => {
    refreshHandler = fn;
    return () => {
      if (refreshHandler === fn) refreshHandler = null;
    };
  }, [fn]);
}

// Actualisation volontaire : un vrai geste de tirage, pas un défilement qui finit en haut.
const REFRESH_MIN = 180; // distance minimale de doigt (px)
const REFRESH_RATIO = 0.26; // ou ~1/4 de la hauteur visible, si c'est plus grand
const REFRESH_DEAD = 48; // l'indicateur n'apparaît qu'au-delà de cette distance
const MIN_SPIN = 650; // ms
const RELEASE_MS = 420;
const RELEASE = `transform ${RELEASE_MS}ms cubic-bezier(0.25, 1, 0.5, 1)`; // décélération douce, sans dépassement

export function attachElastic(el: HTMLElement, opts: { refresh?: boolean } = {}) {
  let touching = false;
  let decided = false;
  let vertical = false;
  let startX = 0;
  let startY = 0;
  let lastY = 0;
  let pull = 0; // distance de doigt au-delà de la butée : > 0 en haut de liste, < 0 en bas
  let refreshing = false;
  let armed = false; // le geste a commencé alors que la liste était déjà tout en haut
  let prevTop = el.scrollTop;
  let prevT = performance.now();
  let velocity = 0; // px/ms
  let bounced: 'top' | 'bottom' | null = null;
  let anim: Animation | null = null;

  // Indicateur d'actualisation
  let indicator: HTMLDivElement | null = null;
  if (opts.refresh && el.parentElement) {
    indicator = document.createElement('div');
    indicator.className = 'ptr';
    indicator.innerHTML = '<span></span>';
    el.parentElement.appendChild(indicator);
  }

  const height = () => Math.max(1, el.clientHeight);
  const atTop = () => el.scrollTop <= 0;
  const refreshPull = () => Math.max(REFRESH_MIN, height() * REFRESH_RATIO);
  const atBottom = () => el.scrollTop + el.clientHeight >= el.scrollHeight - 1;

  /** Résistance « élastique » : la liste suit d'abord le doigt, puis de moins en moins (plafond ≈ 1/3 d'écran). */
  const rubber = (p: number) => {
    const d = height() * 0.36;
    const x = Math.abs(p);
    return Math.sign(p) * (1 - 1 / ((x * 0.55) / d + 1)) * d;
  };
  const maxScroll = () => Math.max(0, el.scrollHeight - el.clientHeight);

  const reduced = () => document.documentElement.dataset.motion === 'reduced';

  const apply = (p: number) => {
    el.style.transform = p === 0 || reduced() ? '' : `translate3d(0, ${rubber(p).toFixed(1)}px, 0)`;
    if (indicator && !refreshing) {
      if (!refreshHandler || !armed) {
        indicator.style.opacity = '0';
        return;
      }
      const need = refreshPull();
      const progress = Math.min(1, Math.max(0, p - REFRESH_DEAD) / (need - REFRESH_DEAD));
      indicator.style.opacity = String(progress);
      indicator.style.transform = `translate(-50%, ${progress * 18}px) scale(${0.6 + progress * 0.4}) rotate(${progress * 270}deg)`;
      indicator.classList.toggle('is-ready', progress >= 1);
    }
  };

  /** Fait disparaître l'indicateur en douceur (fondu + léger rétrécissement). */
  const hideIndicator = () => {
    if (!indicator) return;
    indicator.classList.add('is-settling');
    indicator.style.opacity = '0';
    indicator.style.transform = 'translate(-50%, 0) scale(0.6) rotate(270deg)';
  };

  const release = () => {
    el.style.transition = RELEASE;
    pull = 0;
    if (!refreshing) hideIndicator();
    apply(0);
    const done = () => {
      el.style.transition = '';
      el.removeEventListener('transitionend', done);
    };
    el.addEventListener('transitionend', done);
    setTimeout(done, RELEASE_MS + 60);
  };

  const onStart = (e: TouchEvent) => {
    if (refreshing) return;
    // Poignée de déplacement (file d'attente) : c'est elle qui gère le geste.
    if ((e.target as Element | null)?.closest?.('[data-no-elastic]')) return;
    anim?.cancel();
    el.style.transition = '';
    touching = true;
    indicator?.classList.remove('is-settling'); // l'indicateur suit le doigt sans retard
    decided = false;
    vertical = false;
    startX = e.touches[0].clientX;
    startY = lastY = e.touches[0].clientY;
    // Armé seulement si la liste est déjà immobile en haut (pas un lancer qui vient d'y arriver).
    armed = atTop() && performance.now() - prevT > 300;
  };

  const onMove = (e: TouchEvent) => {
    if (!touching || refreshing) return;
    const x = e.touches[0].clientX;
    const y = e.touches[0].clientY;
    if (!decided) {
      const dx = Math.abs(x - startX);
      const dy = Math.abs(y - startY);
      if (dx < 6 && dy < 6) return;
      decided = true;
      vertical = dy >= dx; // un glissement horizontal (étagères) n'étire rien
    }
    if (!vertical) return;
    const dy = y - lastY;
    lastY = y;
    if (pull > 0 || (pull === 0 && dy > 0 && atTop())) {
      pull = Math.max(0, pull + dy);
      // En revenant en arrière pendant le tirage, la liste ne doit pas défiler en même temps
      // (sinon elle bouge deux fois plus vite que le doigt) : on la garde collée en haut.
      if (pull > 0 && el.scrollTop !== 0) el.scrollTop = 0;
      apply(pull);
    } else if (pull < 0 || (pull === 0 && dy < 0 && atBottom())) {
      pull = Math.min(0, pull + dy);
      const end = maxScroll();
      if (pull < 0 && el.scrollTop !== end) el.scrollTop = end;
      apply(pull);
    }
  };

  const onEnd = async () => {
    if (!touching) return;
    touching = false;
    if (pull === 0) return;
    if (opts.refresh && armed && pull >= refreshPull() && refreshHandler && !refreshing) {
      // Comme sur Android : la liste se relâche tout de suite, seul l'indicateur reste et tourne.
      refreshing = true;
      const started = performance.now();
      if (indicator) {
        indicator.classList.add('is-settling', 'is-spinning');
        indicator.style.opacity = '1';
        indicator.style.transform = 'translate(-50%, 18px) scale(1) rotate(270deg)';
      }
      release();
      try {
        await refreshHandler();
      } finally {
        // Durée minimale pour éviter un clignotement si l'actualisation est instantanée,
        // puis on attend une image pour ne pas croiser le rendu des nouvelles données.
        const left = MIN_SPIN - (performance.now() - started);
        if (left > 0) await new Promise((res) => setTimeout(res, left));
        await new Promise((res) => requestAnimationFrame(() => res(null)));
        indicator?.classList.remove('is-spinning', 'is-ready');
        hideIndicator();
        refreshing = false;
      }
      return;
    }
    release();
  };

  // Rebond quand un défilement lancé arrive en butée.
  const onScroll = () => {
    const now = performance.now();
    const top = el.scrollTop;
    const dt = now - prevT;
    if (dt > 0) velocity = velocity * 0.4 + ((top - prevTop) / dt) * 0.6;
    prevTop = top;
    prevT = now;
    if (touching) return;
    if (!atTop() && !atBottom()) {
      bounced = null;
      return;
    }
    const edge = atTop() ? 'top' : 'bottom';
    if (bounced === edge || reduced()) return;
    const v = Math.abs(velocity);
    if (v < 0.35 || (edge === 'top' && velocity > 0) || (edge === 'bottom' && velocity < 0)) return;
    bounced = edge;
    // Amplitude proportionnelle à la vitesse d'arrivée, plafonnée : un petit « toc », pas un saut.
    const amp = Math.min(36, v * 14) * (edge === 'top' ? 1 : -1);
    anim?.cancel();
    anim = el.animate(
      [
        { transform: 'translate3d(0, 0, 0)', easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
        { transform: `translate3d(0, ${amp.toFixed(1)}px, 0)`, offset: 0.3, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
        { transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 460 },
    );
  };

  el.addEventListener('touchstart', onStart, { passive: true });
  el.addEventListener('touchmove', onMove, { passive: true });
  el.addEventListener('touchend', onEnd, { passive: true });
  el.addEventListener('touchcancel', onEnd, { passive: true });
  el.addEventListener('scroll', onScroll, { passive: true });

  return () => {
    el.removeEventListener('touchstart', onStart);
    el.removeEventListener('touchmove', onMove);
    el.removeEventListener('touchend', onEnd);
    el.removeEventListener('touchcancel', onEnd);
    el.removeEventListener('scroll', onScroll);
    anim?.cancel();
    el.style.transform = '';
    indicator?.remove();
  };
}

export function useElastic(ref: RefObject<HTMLElement | null>, opts: { refresh?: boolean } = {}) {
  const refresh = !!opts.refresh;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return attachElastic(el, { refresh });
  }, [ref, refresh]);
}

/* ------------------------------------------------------------ rangées horizontales */

/**
 * Même ressort pour les rangées qui défilent de gauche à droite (albums, artistes, « Lancer la lecture ») :
 * tirer au-delà du premier ou du dernier élément fait glisser la rangée, qui revient en douceur.
 * Un geste plutôt vertical est laissé à la page.
 */
export function attachElasticX(el: HTMLElement) {
  let touching = false;
  let decided = false;
  let horizontal = false;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let pull = 0; // > 0 : tiré vers la droite au début ; < 0 : vers la gauche à la fin
  let prevLeft = el.scrollLeft;
  let prevT = performance.now();
  let velocity = 0;
  let bounced: 'start' | 'end' | null = null;
  let anim: Animation | null = null;

  const reduced = () => document.documentElement.dataset.motion === 'reduced';
  const maxLeft = () => Math.max(0, el.scrollWidth - el.clientWidth);
  const atStart = () => el.scrollLeft <= 0;
  const atEnd = () => el.scrollLeft >= maxLeft() - 1;
  const rubber = (p: number) => {
    const d = Math.max(1, el.clientWidth) * 0.3;
    const x = Math.abs(p);
    return Math.sign(p) * (1 - 1 / ((x * 0.55) / d + 1)) * d;
  };
  const apply = (p: number) => {
    el.style.transform = p === 0 || reduced() ? '' : `translate3d(${rubber(p).toFixed(1)}px, 0, 0)`;
  };
  const release = () => {
    el.style.transition = RELEASE;
    pull = 0;
    apply(0);
    setTimeout(() => {
      if (!touching) el.style.transition = '';
    }, RELEASE_MS + 60);
  };

  const onStart = (e: TouchEvent) => {
    if ((e.target as Element | null)?.closest?.('[data-no-elastic]')) return;
    touching = true;
    decided = false;
    horizontal = false;
    anim?.cancel();
    el.style.transition = '';
    startX = lastX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  };

  const onMove = (e: TouchEvent) => {
    const x = e.touches[0].clientX;
    const y = e.touches[0].clientY;
    if (!decided) {
      if (Math.abs(x - startX) < 8 && Math.abs(y - startY) < 8) return;
      decided = true;
      horizontal = Math.abs(x - startX) > Math.abs(y - startY);
      lastX = x;
      if (!horizontal) return;
    }
    if (!horizontal) return;
    const dx = x - lastX;
    lastX = x;
    if (pull > 0 || (pull === 0 && dx > 0 && atStart())) {
      pull = Math.max(0, pull + dx);
      // Retour en arrière pendant le tirage : la rangée ne défile pas en même temps.
      if (pull > 0 && el.scrollLeft !== 0) el.scrollLeft = 0;
      apply(pull);
    } else if (pull < 0 || (pull === 0 && dx < 0 && atEnd())) {
      pull = Math.min(0, pull + dx);
      const end = maxLeft();
      if (pull < 0 && el.scrollLeft !== end) el.scrollLeft = end;
      apply(pull);
    }
  };

  const onEnd = () => {
    touching = false;
    if (pull !== 0) release();
  };

  const onScroll = () => {
    const now = performance.now();
    const dt = Math.max(1, now - prevT);
    velocity = (el.scrollLeft - prevLeft) / dt;
    prevLeft = el.scrollLeft;
    prevT = now;
    if (touching || reduced()) return;
    if (!atStart() && !atEnd()) {
      bounced = null;
      return;
    }
    const edge = atStart() ? 'start' : 'end';
    const v = Math.abs(velocity);
    if (bounced === edge || v < 0.6) return;
    bounced = edge;
    const amp = Math.min(28, v * 12) * (edge === 'start' ? 1 : -1);
    anim?.cancel();
    anim = el.animate(
      [
        { transform: 'translate3d(0, 0, 0)', easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
        { transform: `translate3d(${amp.toFixed(1)}px, 0, 0)`, offset: 0.3, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
        { transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 440 },
    );
  };

  el.addEventListener('touchstart', onStart, { passive: true });
  el.addEventListener('touchmove', onMove, { passive: true });
  el.addEventListener('touchend', onEnd, { passive: true });
  el.addEventListener('touchcancel', onEnd, { passive: true });
  el.addEventListener('scroll', onScroll, { passive: true });
  return () => {
    el.removeEventListener('touchstart', onStart);
    el.removeEventListener('touchmove', onMove);
    el.removeEventListener('touchend', onEnd);
    el.removeEventListener('touchcancel', onEnd);
    el.removeEventListener('scroll', onScroll);
    anim?.cancel();
    el.style.transform = '';
  };
}

export function useElasticX(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return attachElasticX(el);
  }, [ref]);
}
