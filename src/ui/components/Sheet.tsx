import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { useElastic } from '../elastic';
import { pushOverlay } from '../overlays';
import { t } from '../../i18n';

/* ------------------------------------------------------------ feuille générique */

export function Sheet({ title, onClose, children }: { title?: ReactNode; onClose: () => void; children: ReactNode }) {
  useEffect(() => pushOverlay(onClose), [onClose]);
  const bodyRef = useRef<HTMLDivElement>(null);
  useElastic(bodyRef);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog">
        <div className="sheet__grip" />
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
