import { useEffect, useRef, useState } from 'react';
import {
  approveRequest,
  closeBanner,
  denyRequest,
  joinWithCode,
  retryPending,
  useSync,
  type UIRequest,
} from '../../state/sync';
import { toast } from '../../state/toast';
import { IconClose } from './Icons';
import { closeSheet, isSheetOpen, openSheet, Sheet } from './Sheet';
import { t } from '../../i18n';

/* ------------------------------------------------------------ nouvel appareil : bandeau de l'accueil */

export function SyncBanner() {
  const s = useSync();
  if (s.bannerClosed) return null;
  if (s.status === 'denied') {
    return (
      <div className="sync-banner" role="status">
        <div className="sync-banner__head">
          <div className="sync-banner__text">
            <strong>{t('sync.deniedTitle')}</strong>
            <span>{t('sync.deniedText')}</span>
          </div>
          <button className="icon-btn" onClick={closeBanner} aria-label={t('common.close')}>
            <IconClose size={20} />
          </button>
        </div>
        <div className="sync-banner__foot">
          <button className="pill pill--small" onClick={retryPending}>
            {t('sync.retry')}
          </button>
        </div>
      </div>
    );
  }
  if (s.status !== 'pending') return null;
  return (
    <div className="sync-banner" role="status">
      <div className="sync-banner__head">
        <div className="sync-banner__text">
          <strong>{t('sync.bannerTitle')}</strong>
          <span>{t('sync.bannerText')}</span>
        </div>
        <button className="icon-btn" onClick={closeBanner} aria-label={t('common.close')}>
          <IconClose size={20} />
        </button>
      </div>
      <div className="sync-banner__foot">
        {s.code ? (
          <span className="sync-code" aria-label={t('sync.codeLabel')}>
            {s.code}
          </span>
        ) : (
          <span className="sync-banner__wait">{t('sync.waiting')}</span>
        )}
        <button className="link-btn" onClick={openJoinWithCode}>
          {t('sync.haveCode')}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ appareil déjà connecté : la demande */

/** Ouvre la demande d'approbation dès qu'un code est prêt (une fois par appareil). */
export function SyncRequestHost() {
  const s = useSync();
  const shown = useRef(new Set<string>());
  useEffect(() => {
    const req = s.requests.find((r) => r.code && !shown.current.has(r.doc));
    if (!req || isSheetOpen()) return;
    shown.current.add(req.doc);
    openSheet((close) => <RequestSheet doc={req.doc} onClose={close} />);
  }, [s.requests]);
  return null;
}

function RequestSheet({ doc, onClose }: { doc: string; onClose: () => void }) {
  const s = useSync();
  const req: UIRequest | undefined = s.requests.find((r) => r.doc === doc);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!req && !busy) onClose();
  }, [req, busy, onClose]);
  if (!req) return null;
  const suspicious = req.known === false;
  const act = (fn: () => Promise<void>, done: string) => async () => {
    setBusy(true);
    try {
      await fn();
      toast(done);
    } catch {
      toast(t('sync.actionFailed'));
    } finally {
      setBusy(false);
      onClose();
    }
  };
  const allow = act(() => approveRequest(doc), t('sync.allowed', { name: req.card.name }));
  const refuse = act(() => denyRequest(doc), t('sync.refused'));
  return (
    <Sheet title={t('sync.requestTitle')} onClose={onClose}>
      <p className="sheet__message">{t('sync.requestText')}</p>
      <div className="sync-device">
        <strong>{req.card.name}</strong>
        <small>
          {req.card.os} · Pulse {req.card.app}
        </small>
      </div>
      {req.known === true && <p className="sync-known">✓ {t('sync.known')}</p>}
      {suspicious && <p className="sync-warn">{t('sync.unknown')}</p>}
      <div className="sync-code-box">
        <small>{t('sync.codeOnOther')}</small>
        <span className="sync-code sync-code--big">{req.code}</span>
        <small>{t('sync.sameCode')}</small>
      </div>
      <div className="sheet__actions">
        {suspicious ? (
          <>
            <button className="pill" disabled={busy} onClick={allow}>
              {t('sync.allowAnyway')}
            </button>
            <button className="pill pill--primary" disabled={busy} onClick={refuse}>
              {t('sync.refuse')}
            </button>
          </>
        ) : (
          <>
            <button className="pill" disabled={busy} onClick={refuse}>
              {t('sync.refuse')}
            </button>
            <button className="pill pill--primary" disabled={busy} onClick={allow}>
              {t('sync.allow')}
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------ code de secours */

export function openJoinWithCode() {
  openSheet((close) => <JoinSheet onClose={close} />);
}

function JoinSheet({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return (
    <Sheet title={t('sync.joinTitle')} onClose={onClose}>
      <p className="sheet__message">{t('sync.joinText')}</p>
      <form
        className="sync-join"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(false);
          try {
            await joinWithCode(code);
            toast(t('sync.joined'));
            closeSheet();
          } catch {
            setError(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        <input
          className="sync-join__input"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          aria-label={t('sync.recoveryTitle')}
        />
        {error && <p className="sync-warn">{t('sync.joinFailed')}</p>}
        <div className="sheet__actions">
          <button type="button" className="pill" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="pill pill--primary" disabled={busy || code.trim().length < 24}>
            {busy ? t('sync.checking') : t('sync.join')}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

export function RecoveryCodeSheet({ code, onClose }: { code: string; onClose: () => void }) {
  const groups = code.split('-');
  return (
    <Sheet title={t('sync.recoveryTitle')} onClose={onClose}>
      <p className="sheet__message">{t('sync.recoveryText')}</p>
      <div className="sync-recovery" aria-label={code}>
        {groups.slice(0, 3).join('-')}
        <br />
        {groups.slice(3).join('-')}
      </div>
      <div className="sheet__actions">
        <button
          className="pill"
          onClick={() =>
            void navigator.clipboard
              ?.writeText(code)
              .then(() => toast(t('sync.copied')))
              .catch(() => undefined)
          }
        >
          {t('sync.copy')}
        </button>
        <button className="pill pill--primary" onClick={onClose}>
          {t('sync.noted')}
        </button>
      </div>
    </Sheet>
  );
}
