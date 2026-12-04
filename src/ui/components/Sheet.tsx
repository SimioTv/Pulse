import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { useElastic } from '../elastic';
import { pushOverlay } from '../overlays';
import { t } from '../../i18n';

/* ------------------------------------------------------------ poignée */

/**
 * Poignée grise en haut des feuilles : un toucher ferme la feuille ; on peut aussi la tirer vers le bas
 * (la feuille suit le doigt et se ferme au-delà de 80 px).
 */
export function SheetGrip({ onClose }: { onClose: () => void }) {
  const start = useRef<{ y: number; sheet: HTMLElement | null; moved: boolean } | null>(null);
  const reset = (sheet: HTMLElement | null) => {
    if (!sheet) return;
    sheet.style.transition = '';
    sheet.style.transform = '';
  };
  return (
    <button
      type="button"
      className="sheet__grip-zone"
      aria-label={t('common.close')}
      onPointerDown={(e) => {
        const sheet = (e.currentTarget as HTMLElement).closest<HTMLElement>('.sheet');
        start.current = { y: e.clientY, sheet, moved: false };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        if (sheet) sheet.style.transition = 'none';
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s?.sheet) return;
        const dy = Math.max(0, e.clientY - s.y);
        if (dy > 4) s.moved = true;
        s.sheet.style.transform = `translateY(${dy}px)`;
      }}
      onPointerUp={(e) => {
        const s = start.current;
        start.current = null;
        if (!s) return;
        const dy = e.clientY - s.y;
        if (!s.moved || dy > 80) {
          onClose();
          return;
        }
        if (s.sheet) {
          s.sheet.style.transition = 'transform 0.2s ease-out';
          s.sheet.style.transform = '';
          const sheet = s.sheet;
          setTimeout(() => reset(sheet), 220);
        }
      }}
      onPointerCancel={() => {
        reset(start.current?.sheet ?? null);
        start.current = null;
      }}
    >
      <span className="sheet__grip" />
    </button>
  );
}

/* ------------------------------------------------------------ feuille générique */

export function Sheet({ title, onClose, children }: { title?: ReactNode; onClose: () => void; children: ReactNode }) {
  useEffect(() => pushOverlay(onClose), [onClose]);
  const bodyRef = useRef<HTMLDivElement>(null);
  useElastic(bodyRef);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog">
        <SheetGrip onClose={onClose} />
        {title && <div className="sheet__title">{title}</div>}
        {/* La liste glisse dans ce cadre (effet ressort) sans jamais passer sur le titre. */}
        <div className="elastic-clip">
          <div className="sheet__body" ref={bodyRef}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ feuille ouverte depuis n'importe où */

let render: ((close: () => void) => ReactNode) | null = null;
let key = 0;
const subs = new Set<() => void>();

export function openSheet(fn: (close: () => void) => ReactNode) {
  render = fn;
  key++;
  subs.forEach((s) => s());
}

/** Une feuille est-elle ouverte (pour ne pas en empiler deux au démarrage) ? */
export function isSheetOpen() {
  return render !== null;
}

export function closeSheet() {
  render = null;
  subs.forEach((s) => s());
}

export function SheetHost() {
  const current = useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => (render ? key : 0),
  );
  if (!current || !render) return null;
  return <SheetFrame key={current}>{render(closeSheet)}</SheetFrame>;
}

function SheetFrame({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/* ------------------------------------------------------------ choix dans une liste */

export function PickerSheet<T extends string | number>({
  title,
  options,
  value,
  onPick,
  onClose,
}: {
  title: string;
  options: { value: T; label: string; hint?: string }[];
  value: T;
  onPick: (v: T) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          className={`sheet__option ${o.value === value ? 'is-active' : ''}`}
          onClick={() => {
            onPick(o.value);
            onClose();
          }}
        >
          <div>
            <strong>{o.label}</strong>
            {o.hint && <small>{o.hint}</small>}
          </div>
          <span className="sheet__radio" />
        </button>
      ))}
    </Sheet>
  );
}

/* ------------------------------------------------------------ saisie de texte */

export function PromptSheet({
  title,
  placeholder,
  confirm,
  initial = '',
  onSubmit,
  onClose,
}: {
  title: string;
  placeholder?: string;
  confirm: string;
  initial?: string;
  onSubmit: (v: string) => void | Promise<void>;
  onClose: () => void;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <form
        className="prompt"
        onSubmit={async (e) => {
          e.preventDefault();
          const v = (new FormData(e.currentTarget).get('v') as string).trim();
          if (!v) return;
          await onSubmit(v);
          onClose();
        }}
      >
        <input name="v" defaultValue={initial} placeholder={placeholder} autoFocus autoComplete="off" />
        <button className="pill pill--primary">{confirm}</button>
      </form>
    </Sheet>
  );
}

/* ------------------------------------------------------------ confirmation */

export function ConfirmSheet({
  title,
  message,
  confirm,
  danger,
  onConfirm,
  onClose,
}: {
  title: string;
  message?: string;
  confirm: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      {message && <p className="sheet__message">{message}</p>}
      <div className="sheet__actions">
        <button className="pill" onClick={onClose}>
          {t('common.cancel')}
        </button>
        <button
          className={`pill ${danger ? 'pill--danger' : 'pill--primary'}`}
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirm}
        </button>
      </div>
    </Sheet>
  );
}
