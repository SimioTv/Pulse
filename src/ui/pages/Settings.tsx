import type { ReactNode } from 'react';
import { APP_VERSION, type Quality } from '../../core/jellyfin/client';
import { Avatar, openSleepTimer } from '../components/Actions';
import { TopBar } from '../components/Detail';
import { IconChevronRight } from '../components/Icons';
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
} from '../../state/settings';
import { THEMES } from '../theme/appearance';
import { toast } from '../../state/toast';
import { navigate } from '../router';
import { formatTime } from '../../core/format';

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
}: {
  title: string;
  hint?: ReactNode;
  setting: keyof Pick<Settings, 'normalize' | 'resumeOnStart' | 'downloadWifiOnly' | 'dynamicColors'>;
}) {
  const settings = useSettings();
  const on = settings[setting];
  return (
    <button
      className="srow srow--btn"
      onClick={() => updateSettings({ [setting]: !on } as Partial<Settings>)}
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
        if (key !== 'downloadQuality') toast('S’applique aux prochains titres lancés');
      }}
      onClose={close}
    />
  ));
}

/* ------------------------------------------------------------ page */

export function SettingsPage() {
  const client = useClient();
  const { logout } = useAuth();
  const settings = useSettings();
  const offline = useOfflineLibrary();
  const sleep = useSleep();
  const net = useNetwork();
  const host = new URL(client.session.serverUrl).host;
  const info = useQuery('server:info', () =>
    client.get<{ Version: string; ServerName: string }>('/System/Info/Public'),
  );

  const sleepActive = sleep.remainingMs > 0 || sleep.endOfTrack;

  return (
    <div className="page page--settings">
      <TopBar title="Réglages" color="var(--bg-elev)" />
      <header className="page-head page-head--spaced">
        <h1>Réglages</h1>
      </header>

      <div className="profile-card">
        <Avatar size={56} onClick={() => undefined} />
        <div>
          <strong>{client.session.userName}</strong>
          <span>
            {client.session.serverName} · <span className="secure">🔒 {host}</span>
          </span>
        </div>
      </div>

      <Group title="Lecture" note="L’enchaînement sans blanc entre les titres d’un album est automatique.">
        <Toggle
          title="Normalisation du volume"
          hint="Même volume d’un titre à l’autre (gain calculé par Jellyfin 10.9+)"
          setting="normalize"
        />
        <Toggle
          title="Reprendre la dernière écoute"
          hint="Au lancement, retrouve ta file et ta position, en pause"
          setting="resumeOnStart"
        />
        <Row
          title="Minuterie de sommeil"
          hint="Met la musique en pause après un délai"
          value={sleepActive ? (sleep.endOfTrack ? 'Fin du titre' : formatTime(sleep.remainingMs)) : 'Désactivée'}
          onClick={openSleepTimer}
        />
        <Row
          title="Égaliseur"
          hint="Ouvre l’égaliseur du téléphone (Qualité du son et effets)"
          onClick={() => void NativePlayer.openEqualizer().catch((e: Error) => toast(e.message))}
        />
      </Group>

      <Group title="Lecteur">
        <Row
          title="Durée affichée"
          hint="Touche aussi la durée sous la barre de progression pour basculer"
          value={settings.timeDisplay === 'remaining' ? 'Temps restant' : 'Durée totale'}
          onClick={() =>
            openSheet((close) => (
              <PickerSheet
                title="Durée affichée dans le lecteur"
                value={settings.timeDisplay}
                options={[
                  { value: 'total', label: 'Durée totale', hint: 'ex. 1:12 / 3:45' },
                  { value: 'remaining', label: 'Temps restant', hint: 'ex. 1:12 / -2:33' },
                ]}
                onPick={(v) => updateSettings({ timeDisplay: v })}
                onClose={close}
              />
            ))
          }
        />
      </Group>

      <Group
        title="Qualité de diffusion"
        note={`Originale = fichier d’origine quand c’est possible ; sinon AAC transcodé par le serveur. Connexion actuelle : ${!net.connected ? 'hors ligne' : net.type === 'cellular' ? 'données mobiles' : net.type === 'wifi' ? 'Wi-Fi' : 'inconnue'}`}
      >
        <Row
          title="Wi-Fi"
          value={QUALITY_LABELS[settings.quality].label}
          onClick={() => pickQuality('Qualité en Wi-Fi', 'quality', settings.quality)}
        />
        <Row
          title="Données mobiles"
          value={QUALITY_LABELS[settings.qualityMobile].label}
          onClick={() => pickQuality('Qualité en données mobiles', 'qualityMobile', settings.qualityMobile)}
        />
      </Group>

      <section className="settings-group">
        <h2>Téléchargements</h2>
        <div className="storage-card">
          <div className="storage-card__head">
            <strong>{formatBytes(offline.usedBytes)}</strong>
            <span>
              {offline.quotaBytes > 0 ? `sur ${quotaLabel(settings.downloadQuotaGb)} autorisés` : 'utilisés par Pulse'}
              {offline.freeBytes > 0 && ` · ${formatBytes(offline.freeBytes)} libres sur le téléphone`}
            </span>
          </div>
          {offline.quotaBytes > 0 ? (
            <div
              className="storage-bar"
              role="meter"
              aria-label="Quota de téléchargement utilisé"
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
              <span>titres</span>
            </div>
            <div>
              <strong>{offline.collections.filter((c) => c.type === 'album').length}</strong>
              <span>albums</span>
            </div>
            <div>
              <strong>{offline.collections.filter((c) => c.type !== 'album').length}</strong>
              <span>playlists</span>
            </div>
          </div>
          {offline.waitingForWifi && <p className="storage-card__warn">En attente d’une connexion Wi-Fi…</p>}
          {offline.quotaBytes > 0 && offline.usedBytes > offline.quotaBytes && (
            <p className="storage-card__warn">
              Quota dépassé : les téléchargements existants sont gardés, mais aucun nouveau ne sera lancé.
            </p>
          )}
        </div>
        <div className="settings-card">
          <Row title="Gérer les téléchargements" onClick={() => navigate('/library/downloads')} />
          <Toggle
            title="Télécharger uniquement en Wi-Fi"
            hint="Les téléchargements attendent le Wi-Fi"
            setting="downloadWifiOnly"
          />
          <Row
            title="Qualité des téléchargements"
            value={QUALITY_LABELS[settings.downloadQuality].label}
            onClick={() => pickQuality('Qualité des téléchargements', 'downloadQuality', settings.downloadQuality)}
          />
          <Row
            title="Quota de stockage"
            hint="Place maximale que les téléchargements peuvent occuper"
            value={quotaLabel(settings.downloadQuotaGb)}
            onClick={() =>
              openSheet((close) => (
                <PickerSheet
                  title="Quota de stockage"
                  value={settings.downloadQuotaGb}
                  options={QUOTA_OPTIONS.map((gb) => ({
                    value: gb,
                    label: quotaLabel(gb),
                    hint:
                      gb === 0
                        ? 'Limité seulement par la place libre du téléphone'
                        : `≈ ${Math.round((gb * 1024) / 2.4 / 60)} h en très haute qualité`,
                  }))}
                  onPick={(v) => updateSettings({ downloadQuotaGb: v })}
                  onClose={close}
                />
              ))
            }
          />
          <Row
            title="Supprimer tous les téléchargements"
            danger
            onClick={() =>
              openSheet((close) => (
                <ConfirmSheet
                  title="Tout supprimer ?"
                  message="Les titres téléchargés ne seront plus disponibles hors ligne."
                  confirm="Supprimer"
                  danger
                  onConfirm={() => void removeAllDownloads()}
                  onClose={close}
                />
              ))
            }
          />
        </div>
      </section>

      <Group title="Apparence">
        <Row
          title="Thème, couleurs et texte"
          hint="Thème, couleur d’accent, taille du texte, coins, animations"
          value={
            <span className="srow__swatch">
              <span style={{ background: settings.accent }} />
              {THEMES.find((t) => t.id === settings.theme)?.name}
            </span>
          }
          onClick={() => navigate('/settings/appearance')}
        />
      </Group>

      <Group title="Stockage">
        <Row
          title="Vider le cache de l’interface"
          hint="Recharge les listes depuis le serveur"
          onClick={() => {
            clearCache();
            toast('Cache vidé');
          }}
        />
      </Group>

      <Group title="Compte">
        <Row title="Serveur" value={info.data ? `Jellyfin ${info.data.Version}` : '…'} />
        <Row title="Connexion" value="HTTPS · jeton chiffré" />
        <Row
          title="Se déconnecter"
          danger
          onClick={() =>
            openSheet((close) => (
              <ConfirmSheet
                title="Se déconnecter ?"
                message="Ton jeton sera révoqué sur le serveur. Tes téléchargements restent sur le téléphone."
                confirm="Se déconnecter"
                danger
                onConfirm={() => void logout()}
                onClose={close}
              />
            ))
          }
        />
      </Group>

      <Group title="À propos">
        <Row title="Version" value={`Pulse ${APP_VERSION}`} />
        <Row
          title="Licences des composants"
          hint="Bibliothèques open source utilisées par Pulse"
          onClick={() => navigate('/settings/licenses')}
        />
      </Group>

      <p className="footnote">
        Astuce One UI : Paramètres › Applications › Pulse › Batterie › « Non restreinte » pour une lecture sans coupure.
      </p>
    </div>
  );
}
