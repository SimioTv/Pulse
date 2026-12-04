import { useEffect, useState } from 'react';
import {
  portalImage,
  portalMarkRead,
  portalNotifications,
  portalRequest,
  portalSearch,
  PortalError,
  type PortalItem,
  type PortalNotification,
} from '../../core/portal';
import { useClient } from '../../state/auth';
import { refreshPortal, usePortal } from '../../state/portal';
import { toast } from '../../state/toast';
import { t } from '../../i18n';
import { navigate } from '../router';
import { Cover } from './Cover';
import { IconCheck, IconPlus } from './Icons';
import { openSheet, Sheet } from './Sheet';

/** Bloc « Pas dans ta bibliothèque ? » de la recherche : catalogue du service relié, à la demande. */
export function RequestSection({ term }: { term: string }) {
  const client = useClient();
  const { music, caps } = usePortal();
  const [searched, setSearched] = useState<string | null>(null);
  const [items, setItems] = useState<PortalItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setItems(null);
    setSearched(null);
    setError(null);
  }, [term]);

  if (!music || term.length < 2) return null;

  async function search() {
    setBusy(true);
    setError(null);
    try {
      setItems(await portalSearch(client, term));
      setSearched(term);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('error.generic'));
    } finally {
      setBusy(false);
    }
  }

  async function ask(item: PortalItem) {
    try {
      await portalRequest(client, item.ExternalId);
      setItems((l) => l?.map((x) => (x.ExternalId === item.ExternalId ? { ...x, State: 'requested' } : x)) ?? null);
      toast(t('requests.sent', { title: item.Title }));
      void refreshPortal(client);
    } catch (e) {
      if (e instanceof PortalError && (e.code === 'duplicate' || e.code === 'available')) {
        setItems(
          (l) =>
            l?.map((x) =>
              x.ExternalId === item.ExternalId
                ? { ...x, State: e.code === 'available' ? 'available' : 'requested' }
                : x,
            ) ?? null,
        );
      }
      toast(e instanceof Error ? e.message : t('error.action'));
    }
  }

  const left = caps && caps.Music.Quota > 0 ? Math.max(0, caps.Music.Quota - caps.Music.Used) : null;

  return (
    <section className="section request-section">
      <h2>{t('requests.notHere')}</h2>
      {searched !== term ? (
        <button className="pill request-section__go" onClick={() => void search()} disabled={busy}>
          {busy ? <span className="spinner small" /> : <IconPlus size={18} />}
          {t('requests.searchCatalog', { term })}
        </button>
      ) : null}
      {left !== null && <p className="request-section__quota">{t('requests.left', { n: left })}</p>}
      {error && <p className="empty">{error}</p>}
      {items && items.length === 0 && <p className="empty">{t('requests.nothing', { term })}</p>}
      {items && items.length > 0 && (
        <div className="request-list">
          {items.map((it) => (
            <div className="request-item" key={it.ExternalId}>
              <Cover src={portalImage(client, it.Image)} className="request-item__cover" />
              <div className="request-item__text">
                <strong>{it.Title}</strong>
                <span>{[it.Subtitle, it.Year, it.Detail].filter(Boolean).join(' · ')}</span>
              </div>
              {it.State === 'none' ? (
                <button className="pill pill--small pill--on" onClick={() => void ask(it)}>
                  {t('requests.ask')}
                </button>
              ) : (
                <span className="request-item__state">
                  <IconCheck size={16} />
                  {it.State === 'available' ? t('requests.stateAvailable') : t('requests.stateRequested')}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      <button className="link small request-section__mine" onClick={() => navigate('/requests')}>
        {t('requests.mine')}
      </button>
    </section>
  );
}

/** À l'ouverture : une fenêtre pour chaque demande arrivée ou refusée depuis la dernière fois. */
export function RequestNotices() {
  const client = useClient();
  const { caps } = usePortal();

  useEffect(() => {
    if (!caps) return;
    let cancelled = false;
    void portalNotifications(client)
      .then((list) => {
        if (cancelled || !list.length) return;
        openSheet((close) => (
          <NoticeSheet
            list={list}
            onClose={() => {
              void portalMarkRead(
                client,
                list.map((n) => n.Id),
              ).catch(() => undefined);
              close();
            }}
          />
        ));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [caps, client]);

  return null;
}

function NoticeSheet({ list, onClose }: { list: PortalNotification[]; onClose: () => void }) {
  const added = list.filter((n) => n.Kind === 'Available');
  const others = list.filter((n) => n.Kind !== 'Available');
  return (
    <Sheet title={t('requests.noticeTitle')} onClose={onClose}>
      <div className="notice-sheet">
        {added.map((n) => (
          <div className="notice-item" key={n.Id}>
            <span className="notice-item__dot notice-item__dot--ok" />
            <div>
              <strong>{n.Title}</strong>
              <span>{[n.Subtitle, t('requests.noticeAdded')].filter(Boolean).join(' · ')}</span>
            </div>
          </div>
        ))}
        {others.map((n) => (
          <div className="notice-item" key={n.Id}>
            <span className="notice-item__dot" />
            <div>
              <strong>{n.Title}</strong>
              <span>
                {n.Kind === 'Declined' ? t('requests.noticeDeclined') : t('requests.noticeFailed')}
                {n.Reason ? ` · ${n.Reason}` : ''}
              </span>
            </div>
          </div>
        ))}
        <button className="pill pill--primary" onClick={onClose}>
          {t('requests.ok')}
        </button>
        <button
          className="pill pill--ghost"
          onClick={() => {
            onClose();
            navigate('/requests');
          }}
        >
          {t('requests.mine')}
        </button>
      </div>
    </Sheet>
  );
}
