import { Capacitor } from '@capacitor/core';
import { useEffect, useState, type ReactNode } from 'react';
import { FEATURES } from '../../platform/features';
import { APP_VERSION, type Quality } from '../../core/jellyfin/client';
import { Avatar, openSleepTimer } from '../components/Actions';
import { TopBar } from '../components/Detail';
import {
  IconChart,
  IconChevronRight,
  IconDevices,
  IconDownload,
  IconInfo,
  IconPalette,
  IconPlay,
  IconUser,
  IconWave,
} from '../components/Icons';
import { useWideLayout } from '../desktop/layout';
import { ConfirmSheet, openSheet, PickerSheet } from '../components/Sheet';
import { NativePlayer } from '../../platform/player';
import { useNetwork } from '../../platform/network';
import { useAuth, useClient } from '../../state/auth';
import { clearCache, useQuery } from '../../state/cache';
import { formatBytes, removeAllDownloads, useOfflineLibrary } from '../../state/downloads';
import { useSleep } from '../../state/player';
import {
  QUALITY_LABELS,
  QUOTA_OPTIONS,
  quotaLabel,
  updateSettings,
  useSettings,
  type Settings,
  FADE_OPTIONS,
} from '../../state/settings';
import { THEMES } from '../theme/appearance';
import { toast } from '../../state/toast';
import { leaveSettings, navigate } from '../router';
import { formatTime } from '../../core/format';
import { PulseCar, toggleCarDevice, useCarDevices } from '../../state/car';
import { clearJournal } from '../../state/journal';
import type { CarDevice } from '../../platform/car';
import { Sheet } from '../components/Sheet';
import { LANGS, t, type LangSetting } from '../../i18n';
import { openWhatsNew } from '../components/WhatsNew';
import { openRemoteConsent } from '../components/Remote';
import { remoteAllowed, setRemoteAllowed, useRemoteHost } from '../../state/remoteHost';
import { isDesktop } from '../../platform/desktop';
import { focusAccess, openFocusSettings } from '../../platform/systemUi';
import { devices as syncDevices, removeOtherDevice, setSyncEnabled, syncEnabled, useSync } from '../../state/sync';
import { formatRelative } from '../../core/format';

const QUALITY_OPTIONS = (Object.keys(QUALITY_LABELS) as Quality[]).map((q) => ({
  value: q,
  label: QUALITY_LABELS[q].label,
  hint: QUALITY_LABELS[q].hint,
}));

/* ------------------------------------------------------------ briques */

function Group({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <section className="settings-group">
      <h2>{title}</h2>
      <div className="settings-card">{children}</div>
      {note && <p className="settings-note">{note}</p>}
    </section>
  );
}

function Row({
  title,
  hint,
  value,
  onClick,
  danger,
}: {
  title: string;
  hint?: ReactNode;
  value?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={`srow ${onClick ? 'srow--btn' : ''} ${danger ? 'danger' : ''}`} onClick={onClick}>
      <div className="srow__text">
        <span>{title}</span>
        {hint && <small>{hint}</small>}
      </div>
      {value !== undefined && <span className="srow__value">{value}</span>}
      {onClick && !danger && <IconChevronRight size={20} className="srow__chev" />}
    </Tag>
  );
}

function Toggle({
  title,
  hint,
  setting,
  onToggle,
}: {
  title: string;
  hint?: ReactNode;
  setting: keyof Pick<
    Settings,
    | 'normalize'
    | 'resumeOnStart'
    | 'downloadWifiOnly'
    | 'downloadExtras'
    | 'dynamicColors'
    | 'sleepFinishTrack'
    | 'autoplay'
    | 'aheadBuffer'
    | 'aheadWifiOnly'
    | 'carQuiet'
  >;
  /** Appelé après le changement (ex. : demander une autorisation). */
  onToggle?: (on: boolean) => void;
}) {
  const settings = useSettings();
  const on = settings[setting];
  return (
    <button
      className="srow srow--btn"
      onClick={() => {
        updateSettings({ [setting]: !on } as Partial<Settings>);
        onToggle?.(!on);
      }}
      role="switch"
      aria-checked={on}
    >
      <div className="srow__text">
        <span>{title}</span>
        {hint && <small>{hint}</small>}
      </div>
      <span className={`switch ${on ? 'is-on' : ''}`} />
    </button>
  );
}

function pickQuality(title: string, key: 'quality' | 'qualityMobile' | 'downloadQuality', current: Quality) {
  openSheet((close) => (
    <PickerSheet
      title={title}
      value={current}
      options={QUALITY_OPTIONS}
      onPick={(v) => {
        updateSettings({ [key]: v } as Partial<Settings>);
        if (key !== 'downloadQuality') toast(t('settings.appliesNext'));
      }}
      onClose={close}
    />
  ));
}

/* ------------------------------------------------------------ page */

function languageLabel(v: LangSetting) {
  return v === 'auto' ? t('settings.languageAuto') : (LANGS.find((l) => l.value === v)?.label ?? v);
}

/** Catégories des réglages (une page chacune sur le téléphone, volet de droite sur Windows). */
export const SETTINGS_SECTIONS = [
  'playback',
  'quality',
  'downloads',
  'appearance',
  'devices',
  'recap',
  'account',
  'about',
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

const SECTION_ICONS: Record<SettingsSection, (p: { size?: number }) => ReactNode> = {
  playback: IconPlay,
  quality: IconWave,
  downloads: IconDownload,
  appearance: IconPalette,
  devices: IconDevices,
  recap: IconChart,
  account: IconUser,
  about: IconInfo,
};

const SECTION_TITLES: Record<SettingsSection, Parameters<typeof t>[0]> = {
  playback: 'settings.secPlayback',
  quality: 'settings.secQuality',
  downloads: 'settings.downloads',
  appearance: 'settings.secAppearance',
  devices: 'settings.secDevices',
  recap: 'settings.secRecap',
  account: 'settings.secAccount',
  about: 'settings.about',
};

function availableSections(): SettingsSection[] {
  return SETTINGS_SECTIONS.filter((s) => s !== 'downloads' || FEATURES.downloads);
}

export function SettingsPage({ section }: { section?: string }) {
  const wide = useWideLayout();
  const sections = availableSections();
  const current = sections.find((s) => s === section);
  if (wide) {
    const open = current ?? 'playback';
    return (
      <div className="page page--settings settings-split">
        <aside className="settings-split__list">
          <header className="page-head">
            <h1>{t('settings.title')}</h1>
          </header>
          <ProfileCard />
          <SectionList sections={sections} active={open} />
        </aside>
        <section className="settings-split__detail" key={open}>
          <h1 className="settings-split__title">{t(SECTION_TITLES[open])}</h1>
          <SectionContent section={open} />
        </section>
      </div>
    );
  }
  if (current) {
    return (
      <div className="page page--settings">
        <TopBar title={t(SECTION_TITLES[current])} color="var(--bg-elev)" onBack={() => navigate('/settings')} />
        <header className="page-head page-head--spaced">
          <h1>{t(SECTION_TITLES[current])}</h1>
        </header>
        <SectionContent section={current} />
      </div>
    );
  }
  return (
    <div className="page page--settings">
      <TopBar title={t('settings.title')} color="var(--bg-elev)" onBack={leaveSettings} />
      <header className="page-head page-head--spaced">
        <h1>{t('settings.title')}</h1>
      </header>
      <ProfileCard />
      <SectionList sections={sections} />
      <p className="footnote">{t('settings.batteryTip')}</p>
    </div>
  );
}

function ProfileCard() {
  const client = useClient();
  const host = new URL(client.session.serverUrl).host;
  return (
    <div className="profile-card">
      <Avatar size={56} onClick={() => undefined} />
      <div>
        <strong>{client.session.userName}</strong>
        <span>
          {client.session.serverName} · <span className="secure">🔒 {host}</span>
        </span>
      </div>
    </div>
  );
}

function SectionList({ sections, active }: { sections: SettingsSection[]; active?: SettingsSection }) {
  const settings = useSettings();
  const offline = useOfflineLibrary();
  const sync = useSync();
  const client = useClient();
  const summary: Record<SettingsSection, string> = {
    playback: FEATURES.equalizer ? t('settings.sumPlaybackEq') : t('settings.sumPlayback'),
    quality: FEATURES.mobileData
      ? t('settings.sumQuality', {
          wifi: QUALITY_LABELS[settings.quality].label,
          mobile: QUALITY_LABELS[settings.qualityMobile].label,
        })
      : QUALITY_LABELS[settings.quality].label,
    downloads: t('settings.sumDownloads', { n: offline.count, size: formatBytes(offline.usedBytes) }),
    appearance: `${THEMES.find((th) => th.id === settings.theme)?.name ?? ''} · ${languageLabel(settings.language)}`,
    devices:
      sync.status === 'linked'
        ? t('settings.sumDevicesOn')
        : sync.status === 'off'
          ? t('settings.sumDevicesOff')
          : t('sync.statusStarting'),
    recap: t('settings.sumRecap'),
    account: new URL(client.session.serverUrl).host,
    about: `Pulse ${APP_VERSION}`,
  };
  return (
    <nav className="settings-cats" aria-label={t('settings.title')}>
      {sections.map((s) => {
        const Icon = SECTION_ICONS[s];
        return (
          <button
            key={s}
            className={`settings-cat ${active === s ? 'is-active' : ''}`}
            aria-current={active === s ? 'page' : undefined}
            onClick={() => (active ? navigate(`/settings/${s}`, true) : navigate(`/settings/${s}`))}
          >
            <span className="settings-cat__icon">
              <Icon size={20} />
            </span>
            <span className="settings-cat__text">
              <span>{t(SECTION_TITLES[s])}</span>
              <small>{summary[s]}</small>
            </span>
            <IconChevronRight size={18} className="srow__chev" />
          </button>
        );
      })}
    </nav>
  );
}

function SectionContent({ section }: { section: SettingsSection }) {
  switch (section) {
    case 'playback':
      return <PlaybackSection />;
    case 'quality':
      return <QualitySection />;
    case 'downloads':
      return <DownloadsSection />;
    case 'appearance':
      return <AppearanceSection />;
    case 'devices':
      return <DevicesSection />;
    case 'recap':
      return <RecapSection />;
    case 'account':
      return <AccountSection />;
    case 'about':
      return <AboutSection />;
  }
}

function PlaybackSection() {
  const settings = useSettings();
  const sleep = useSleep();
  const sleepActive = sleep.remainingMs > 0 || sleep.endOfTrack;
  return (
    <>
      <Group title={t('settings.secChain')}>
        <Toggle title={t('settings.autoplay')} hint={t('settings.autoplayHint')} setting="autoplay" />
        <Toggle title={t('settings.resume')} hint={t('settings.resumeHint')} setting="resumeOnStart" />
        <Row
          title={t('settings.crossfade')}
          hint={t('settings.crossfadeHint')}
          value={settings.crossfade ? t('settings.seconds', { n: settings.crossfade }) : t('common.off')}
          onClick={() =>
            openSheet((close) => (
              <PickerSheet
                title={t('settings.crossfade')}
                value={settings.crossfade}
                options={FADE_OPTIONS.map((v) => ({
                  value: v,
                  label: v ? t('settings.seconds', { n: v }) : t('common.off'),
                }))}
                onPick={(v) => updateSettings({ crossfade: v })}
                onClose={close}
              />
            ))
          }
        />
      </Group>
      <Group title={t('settings.secSound')}>
        <Toggle title={t('settings.normalize')} hint={t('settings.normalizeHint')} setting="normalize" />
        {FEATURES.equalizer && (
          <Row
            title={t('settings.equalizer')}
            hint={t('settings.equalizerHint')}
            onClick={() => void NativePlayer.openEqualizer().catch((e: Error) => toast(e.message))}
          />
        )}
      </Group>
      <Group title={t('settings.secTimer')}>
        <Row
          title={t('sleep.title')}
          hint={t('settings.sleepHint')}
          value={
            sleepActive ? (sleep.endOfTrack ? t('sleep.endOfTrack') : formatTime(sleep.remainingMs)) : t('common.off')
          }
          onClick={openSleepTimer}
        />
        <Toggle title={t('settings.sleepFinish')} hint={t('settings.sleepFinishHint')} setting="sleepFinishTrack" />
      </Group>
    </>
  );
}

function QualitySection() {
  const settings = useSettings();
  const net = useNetwork();
  return (
    <>
      <Group
        title={t('settings.streamQuality')}
        note={t('settings.streamQualityNote', {
          network: !net.connected
            ? t('network.offline')
            : net.type === 'cellular'
              ? t('network.cellular')
              : net.type === 'wifi'
                ? 'Wi-Fi'
                : t('network.unknown'),
        })}
      >
        <Row
          title={FEATURES.mobileData ? 'Wi-Fi' : t('settings.streamQuality')}
          value={QUALITY_LABELS[settings.quality].label}
          onClick={() => pickQuality(t('settings.qualityWifi'), 'quality', settings.quality)}
        />
        {FEATURES.mobileData && (
          <Row
            title={t('network.cellularTitle')}
            value={QUALITY_LABELS[settings.qualityMobile].label}
            onClick={() => pickQuality(t('settings.qualityMobile'), 'qualityMobile', settings.qualityMobile)}
          />
        )}
      </Group>
      <Group title={t('settings.secDrops')}>
        <Toggle title={t('settings.ahead')} hint={t('settings.aheadHint')} setting="aheadBuffer" />
        {FEATURES.mobileData && settings.aheadBuffer && (
          <Toggle title={t('settings.aheadWifi')} hint={t('settings.aheadWifiHint')} setting="aheadWifiOnly" />
        )}
      </Group>
    </>
  );
}

function DownloadsSection() {
  const settings = useSettings();
  const offline = useOfflineLibrary();
  return (
    <section className="settings-group">
      <h2>{t('settings.downloads')}</h2>
      <div className="storage-card">
        <div className="storage-card__head">
          <strong>{formatBytes(offline.usedBytes)}</strong>
          <span>
            {offline.quotaBytes > 0
              ? t('settings.ofQuota', { quota: quotaLabel(settings.downloadQuotaGb) })
              : t('settings.usedByPulse')}
            {offline.freeBytes > 0 && ` · ${t('settings.freeOnPhone', { size: formatBytes(offline.freeBytes) })}`}
          </span>
        </div>
        {offline.quotaBytes > 0 ? (
          <div
            className="storage-bar"
            role="meter"
            aria-label={t('settings.quotaUsed')}
            aria-valuemin={0}
            aria-valuemax={offline.quotaBytes}
            aria-valuenow={offline.usedBytes}
          >
            <span
              className={`storage-bar__app ${offline.usedBytes >= offline.quotaBytes * 0.9 ? 'is-full' : ''}`}
              style={{ width: `${Math.min(100, Math.max(1, (offline.usedBytes / offline.quotaBytes) * 100))}%` }}
            />
          </div>
        ) : (
          offline.totalBytes > 0 && (
            <div className="storage-bar">
              <span
                className="storage-bar__app"
                style={{ width: `${Math.max(1, (offline.usedBytes / offline.totalBytes) * 100)}%` }}
              />
              <span
                className="storage-bar__other"
                style={{
                  width: `${Math.max(0, ((offline.totalBytes - offline.freeBytes - offline.usedBytes) / offline.totalBytes) * 100)}%`,
                }}
              />
            </div>
          )
        )}
        <div className="storage-card__stats">
          <div>
            <strong>{offline.count}</strong>
            <span>{t('settings.statTracks')}</span>
          </div>
          <div>
            <strong>{offline.collections.filter((c) => c.type === 'album').length}</strong>
            <span>{t('settings.statAlbums')}</span>
          </div>
          <div>
            <strong>{offline.collections.filter((c) => c.type !== 'album').length}</strong>
            <span>{t('settings.statPlaylists')}</span>
          </div>
        </div>
        {offline.waitingForWifi && <p className="storage-card__warn">{t('settings.waitingWifi')}</p>}
        {offline.quotaBytes > 0 && offline.usedBytes > offline.quotaBytes && (
          <p className="storage-card__warn">{t('settings.quotaExceeded')}</p>
        )}
      </div>
      <div className="settings-card">
        <Row title={t('settings.manageDownloads')} onClick={() => navigate('/library/downloads')} />
        <Toggle title={t('settings.wifiOnly')} hint={t('settings.wifiOnlyHint')} setting="downloadWifiOnly" />
        <Toggle title={t('settings.extras')} hint={t('settings.extrasHint')} setting="downloadExtras" />
        <Row
          title={t('settings.downloadQuality')}
          value={QUALITY_LABELS[settings.downloadQuality].label}
          onClick={() => pickQuality(t('settings.downloadQuality'), 'downloadQuality', settings.downloadQuality)}
        />
        <Row
          title={t('settings.quota')}
          hint={t('settings.quotaHint')}
          value={quotaLabel(settings.downloadQuotaGb)}
          onClick={() =>
            openSheet((close) => (
              <PickerSheet
                title={t('settings.quota')}
                value={settings.downloadQuotaGb}
                options={QUOTA_OPTIONS.map((gb) => ({
                  value: gb,
                  label: quotaLabel(gb),
                  hint:
                    gb === 0
                      ? t('settings.quotaUnlimitedHint')
                      : t('settings.quotaHours', { h: Math.round((gb * 1024) / 2.4 / 60) }),
                }))}
                onPick={(v) => updateSettings({ downloadQuotaGb: v })}
                onClose={close}
              />
            ))
          }
        />
        <Row
          title={t('settings.removeAll')}
          danger
          onClick={() =>
            openSheet((close) => (
              <ConfirmSheet
                title={t('settings.removeAllTitle')}
                message={t('settings.removeAllMessage')}
                confirm={t('common.delete')}
                danger
                onConfirm={() => void removeAllDownloads()}
                onClose={close}
              />
            ))
          }
        />
      </div>
    </section>
  );
}

function AppearanceSection() {
  const settings = useSettings();
  return (
    <>
      <Group title={t('appearance.title')}>
        <Row
          title={t('settings.appearanceRow')}
          hint={t('settings.appearanceHint')}
          value={
            <span className="srow__swatch">
              <span style={{ background: 'var(--accent)' }} />
              {THEMES.find((th) => th.id === settings.theme)?.name}
            </span>
          }
          onClick={() => navigate('/settings/appearance')}
        />
        <Row
          title={t('settings.timeDisplay')}
          hint={t('settings.timeDisplayHint')}
          value={settings.timeDisplay === 'remaining' ? t('settings.timeRemaining') : t('settings.timeTotal')}
          onClick={() =>
            openSheet((close) => (
              <PickerSheet
                title={t('settings.timeDisplayTitle')}
                value={settings.timeDisplay}
                options={[
                  {
                    value: 'total',
                    label: t('settings.timeTotal'),
                    hint: t('settings.example', { ex: '1:12 / 3:45' }),
                  },
                  {
                    value: 'remaining',
                    label: t('settings.timeRemaining'),
                    hint: t('settings.example', { ex: '1:12 / -2:33' }),
                  },
                ]}
                onPick={(v) => updateSettings({ timeDisplay: v })}
                onClose={close}
              />
            ))
          }
        />
      </Group>
      <Group title={t('settings.language')}>
        <Row
          title={t('settings.languageRow')}
          hint={t('settings.languageHint')}
          value={languageLabel(settings.language)}
          onClick={() =>
            openSheet((close) => (
              <PickerSheet
                title={t('settings.languageRow')}
                value={settings.language}
                options={LANGS.map((l) => ({ value: l.value, label: languageLabel(l.value) }))}
                onPick={(v) => updateSettings({ language: v })}
                onClose={close}
              />
            ))
          }
        />
      </Group>
    </>
  );
}

function DevicesSection() {
  return (
    <>
      <SyncSettings />
      {isDesktop() && <RemoteSettings />}

      {FEATURES.car && (
        <Group title={t('car.title')}>
          <CarDevicesRow />
          <CarQuietRow />
        </Group>
      )}
    </>
  );
}

/** « Ne pas déranger » en mode voiture : Android demande d'abord l'accès, donné par l'utilisateur lui-même. */
function CarQuietRow() {
  if (Capacitor.getPlatform() !== 'android') return null;
  return (
    <Toggle
      title={t('car.quiet')}
      hint={t('car.quietHint')}
      setting="carQuiet"
      onToggle={(on) => {
        if (on)
          void focusAccess().then((ok) => {
            if (!ok) {
              toast(t('car.quietAccess'));
              openFocusSettings();
            }
          });
      }}
    />
  );
}

function RecapSection() {
  const settings = useSettings();
  return (
    <Group title={t('recap.title')}>
      <Row
        title={t('recap.popup')}
        hint={t('recap.popupHint')}
        value={t(RECAP_LABELS[settings.recapPopup])}
        onClick={() =>
          openSheet((close) => (
            <PickerSheet
              title={t('recap.popup')}
              value={settings.recapPopup}
              options={(['year', 'month', 'never'] as const).map((v) => ({ value: v, label: t(RECAP_LABELS[v]) }))}
              onPick={(v) => updateSettings({ recapPopup: v })}
              onClose={close}
            />
          ))
        }
      />
      <Row
        title={t('recap.clear')}
        hint={t('recap.clearHint')}
        danger
        onClick={() =>
          openSheet((close) => (
            <ConfirmSheet
              title={t('recap.clearTitle')}
              message={t('recap.clearMessage')}
              confirm={t('common.delete')}
              danger
              onConfirm={() => void clearJournal().then(() => toast(t('recap.cleared')))}
              onClose={close}
            />
          ))
        }
      />
    </Group>
  );
}

function AccountSection() {
  const client = useClient();
  const { logout } = useAuth();
  const info = useQuery('server:info', () =>
    client.get<{ Version: string; ServerName: string }>('/System/Info/Public'),
  );
  const quick = useQuery('server:quickconnect', () => client.quickConnectAvailable());
  return (
    <>
      <Group title={t('settings.account')}>
        <Row title={t('settings.server')} value={info.data ? `Jellyfin ${info.data.Version}` : '…'} />
        <Row title={t('settings.connection')} value={t('settings.connectionValue')} />
        {quick.data && (
          <Row
            title={t('quick.authorizeRow')}
            hint={t('quick.authorizeRowHint')}
            onClick={() => openSheet((close) => <QuickAuthorizeSheet onClose={close} />)}
          />
        )}
        <Row
          title={t('settings.signOut')}
          danger
          onClick={() =>
            openSheet((close) => (
              <ConfirmSheet
                title={t('settings.signOutTitle')}
                message={t('settings.signOutMessage')}
                confirm={t('settings.signOut')}
                danger
                onConfirm={() => void logout()}
                onClose={close}
              />
            ))
          }
        />
      </Group>
      <Group title={t('settings.storage')}>
        <Row
          title={t('settings.clearCache')}
          hint={t('settings.clearCacheHint')}
          onClick={() => {
            clearCache();
            toast(t('settings.cacheCleared'));
          }}
        />
      </Group>
    </>
  );
}

/** Autoriser un autre appareil (télé, autre client Jellyfin…) avec le code Quick Connect qu'il affiche. */
function QuickAuthorizeSheet({ onClose }: { onClose: () => void }) {
  const client = useClient();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = /^\d{6}$/.test(code);

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (await client.authorizeQuickConnect(code)) {
        toast(t('quick.authorized'));
        onClose();
        return;
      }
      setError(t('quick.authorizeFailed'));
    } catch {
      setError(t('quick.authorizeFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title={t('quick.authorizeTitle')} onClose={onClose}>
      <p className="sheet__message">{t('quick.authorizeText')}</p>
      <input
        className="quick-code-input"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        placeholder="000000"
        aria-label={t('quick.authorizeCode')}
        value={code}
        onChange={(e) => {
          setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
          setError(null);
        }}
        onKeyDown={(e) => e.key === 'Enter' && void submit()}
        autoFocus
      />
      <p className="quick-code-warn">{t('quick.authorizeWarn')}</p>
      {error && (
        <p className="quick-code-error" role="alert">
          {error}
        </p>
      )}
      <div className="sheet__actions">
        <button className="pill" onClick={onClose}>
          {t('common.cancel')}
        </button>
        <button className="pill pill--primary" disabled={!valid || busy} onClick={() => void submit()}>
          {busy ? t('quick.authorizing') : t('quick.authorize')}
        </button>
      </div>
    </Sheet>
  );
}

function AboutSection() {
  return (
    <>
      <Group title={t('settings.about')}>
        <Row title={t('settings.version')} value={`Pulse ${APP_VERSION}`} />
        <Row title={t('whatsnew.row')} hint={t('whatsnew.rowHint')} onClick={openWhatsNew} />
        <Row
          title={t('settings.licenses')}
          hint={t('settings.licensesHint')}
          onClick={() => navigate('/settings/licenses')}
        />
      </Group>
      <p className="footnote">{t('settings.batteryTip')}</p>
    </>
  );
}

const RECAP_LABELS = { year: 'recap.popupYear', month: 'recap.popupMonth', never: 'common.off' } as const;

/* ------------------------------------------------------------ mode voiture */

function CarDevicesRow() {
  const chosen = useCarDevices();
  return (
    <Row
      title={t('settings.carDevices')}
      hint={t('settings.carDevicesHint')}
      value={chosen.length ? t('settings.carCount', { n: chosen.length }) : t('settings.carNone')}
      onClick={() => openSheet((close) => <CarDevicesSheet onClose={close} />)}
    />
  );
}

function CarDevicesSheet({ onClose }: { onClose: () => void }) {
  const chosen = useCarDevices();
  const [granted, setGranted] = useState<boolean | null>(null);
  const [denied, setDenied] = useState(false);
  const [devices, setDevices] = useState<CarDevice[] | null>(null);

  useEffect(() => {
    void PulseCar.access().then((r) => setGranted(r.granted));
  }, []);
  useEffect(() => {
    if (!granted) return;
    void PulseCar.devices().then((r) =>
      // Les appareils qui se présentent comme audio de voiture d'abord.
      setDevices([...r.devices].sort((a, b) => Number(b.car) - Number(a.car) || a.name.localeCompare(b.name))),
    );
  }, [granted]);

  const allow = async () => {
    const r = await PulseCar.requestAccess();
    setGranted(r.granted);
    setDenied(!r.granted);
  };

  return (
    <Sheet title={t('settings.carDevices')} onClose={onClose}>
      {granted === false && (
        <>
          <p className="sheet__message">{denied ? t('settings.carDenied') : t('settings.carAccessText')}</p>
          <div className="sheet__actions">
            <button className="pill pill--primary" onClick={() => void allow()}>
              {t('settings.carAllow')}
            </button>
          </div>
        </>
      )}
      {granted && devices === null && <span className="spinner" />}
      {granted && devices?.length === 0 && <p className="sheet__message">{t('settings.carNoDevices')}</p>}
      {granted &&
        devices?.map((d) => {
          const on = chosen.some((c) => c.id === d.id);
          return (
            <button
              key={d.id}
              className="srow srow--btn"
              role="switch"
              aria-checked={on}
              onClick={() => toggleCarDevice(d)}
            >
              <div className="srow__text">
                <span>{d.name}</span>
                {d.car && <small>{t('settings.carTag')}</small>}
              </div>
              <span className={`switch ${on ? 'is-on' : ''}`} />
            </button>
          );
        })}
    </Sheet>
  );
}

/* ------------------------------------------------------------ synchronisation */

type DeviceRow = Awaited<ReturnType<typeof syncDevices>>[number];

function SyncSettings() {
  const sync = useSync();
  const [enabled, setEnabled] = useState(syncEnabled);
  const [list, setList] = useState<DeviceRow[] | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (sync.status !== 'linked') return;
    let live = true;
    syncDevices()
      .then((d) => live && setList(d))
      .catch(() => live && setList(null));
    return () => {
      live = false;
    };
  }, [sync.status, round]);

  const status =
    sync.status === 'linked'
      ? t('sync.statusLinked', { when: sync.lastSync ? formatRelative(sync.lastSync) : '…' })
      : sync.status === 'error'
        ? t('sync.statusError')
        : sync.status === 'starting'
          ? t('sync.statusStarting')
          : t('common.off');

  return (
    <>
      <Group title={t('sync.title')} note={t('sync.note')}>
        <button
          className="srow srow--btn"
          role="switch"
          aria-checked={enabled}
          onClick={() => {
            const next = !enabled;
            setEnabled(next);
            void setSyncEnabled(next);
          }}
        >
          <div className="srow__text">
            <span>{t('sync.enable')}</span>
            <small>{t('sync.enableHint')}</small>
          </div>
          <span className={`switch ${enabled ? 'is-on' : ''}`} />
        </button>
        {enabled && <Row title={t('sync.status')} hint={status} />}
      </Group>
      {enabled && sync.status === 'linked' && (
        <Group title={t('sync.devices')}>
          {(list ?? []).map((d) => (
            <Row
              key={d.doc}
              title={d.name || t('sync.unknownDevice')}
              hint={d.me ? t('sync.thisDevice') : `${d.os} · ${formatRelative(d.at)}`}
              value={d.me ? undefined : t('sync.remove')}
              onClick={
                d.me
                  ? undefined
                  : () =>
                      openSheet((close) => (
                        <ConfirmSheet
                          title={t('sync.removeTitle', { name: d.name })}
                          message={t('sync.removeText')}
                          confirm={t('sync.remove')}
                          danger
                          onConfirm={() =>
                            void removeOtherDevice(d.doc)
                              .then(() => setRound((r) => r + 1))
                              .catch(() => toast(t('sync.actionFailed')))
                          }
                          onClose={close}
                        />
                      ))
              }
            />
          ))}
        </Group>
      )}
    </>
  );
}

/* ------------------------------------------------------------ télécommande (Windows) */

function RemoteSettings() {
  const sync = useSync();
  const host = useRemoteHost();
  const [on, setOn] = useState(remoteAllowed);
  const linked = sync.status === 'linked';
  return (
    <Group title={t('remote.title')} note={t('remote.note')}>
      <button
        className="srow srow--btn"
        role="switch"
        aria-checked={on}
        disabled={!linked && !on}
        onClick={() => {
          if (on) {
            setOn(false);
            void setRemoteAllowed(false);
          } else openRemoteConsent((ok) => setOn(ok));
        }}
      >
        <div className="srow__text">
          <span>{t('remote.allowRow')}</span>
          <small>
            {!linked
              ? t('remote.needSyncPc')
              : on
                ? host.listening
                  ? t('remote.ready')
                  : t('remote.connecting')
                : t('remote.allowHint')}
          </small>
        </div>
        <span className={`switch ${on ? 'is-on' : ''}`} />
      </button>
    </Group>
  );
}
