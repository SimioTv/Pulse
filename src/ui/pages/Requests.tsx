import { useEffect, useState } from 'react';
import { portalCancel, portalImage, portalMine, type PortalRequest } from '../../core/portal';
import { useClient } from '../../state/auth';
import { refreshPortal, usePortal } from '../../state/portal';
import { toast } from '../../state/toast';
import { useQuery } from '../../state/cache';
import { t, type MessageKey } from '../../i18n';
import { TopBar } from '../components/Detail';
import { Cover } from '../components/Cover';
import { navigate } from '../router';

const STATUS: Record<PortalRequest['Status'], MessageKey> = {
  Pending: 'requests.statusPending',
  Approved: 'requests.statusApproved',
  Processing: 'requests.statusProcessing',
  Available: 'requests.statusAvailable',
  Declined: 'requests.statusDeclined',
  Failed: 'requests.statusFailed',
  Cancelled: 'requests.statusCancelled',
};

/** « Mes demandes » : suivi de ce que j'ai demandé au serveur. */
export function RequestsPage() {
  const client = useClient();
  const { caps } = usePortal();
  const { data, error, loading, reload } = useQuery('portal:mine', () => portalMine(client));
  const [busy, setBusy] = useState<string | null>(null);

  // Toujours l'état à jour en arrivant sur la page.
  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function cancel(r: PortalRequest) {
    setBusy(r.Id);
    try {
      await portalCancel(client, r.Id);
      toast(t('requests.cancelled'));
      void reload();
      void refreshPortal(client);
    } catch (e) {
      toast(e instanceof Error ? e.message : t('error.action'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="page page--settings">
      <TopBar title={t('requests.mine')} color="var(--bg-elev)" />
      <header className="page-head page-head--spaced">
        <h1>{t('requests.mine')}</h1>
      </header>
      {caps && caps.Music.Quota > 0 && (
        <p className="settings-note">{t('requests.quotaUsed', { used: caps.Music.Used, quota: caps.Music.Quota })}</p>
      )}
      {loading && !data && (
        <div className="page-loading small">
          <span className="spinner" />
        </div>
      )}
      {error && <p className="empty">{error}</p>}
      {data && data.length === 0 && <p className="empty">{t('requests.none')}</p>}
      {data && data.length > 0 && (
        <div className="request-list">
          {data.map((r) => (
            <div
              className="request-item"
              key={r.Id}
              onClick={() => r.Status === 'Available' && r.LibraryItemId && navigate(`/album/${r.LibraryItemId}`)}
            >
              <Cover src={portalImage(client, r.Image)} className="request-item__cover" />
              <div className="request-item__text">
                <strong>{r.Title}</strong>
                <span>{[r.Subtitle, r.Year].filter(Boolean).join(' · ')}</span>
                <span className={`request-status request-status--${r.Status.toLowerCase()}`}>
                  {t(STATUS[r.Status])}
                  {r.Reason && (r.Status === 'Declined' || r.Status === 'Failed') ? ` · ${r.Reason}` : ''}
                </span>
              </div>
              {r.Status === 'Pending' && (
                <button className="pill pill--small" disabled={busy === r.Id} onClick={() => void cancel(r)}>
                  {t('requests.cancel')}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
