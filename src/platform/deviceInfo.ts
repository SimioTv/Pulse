import { invoke, isDesktop } from './desktop';
import { APP_VERSION } from '../core/jellyfin/client';

interface UAData {
  platform?: string;
  getHighEntropyValues?(hints: string[]): Promise<{ model?: string; platformVersion?: string }>;
}

/**
 * Nom et système de cet appareil, montrés aux autres appareils lors d'une demande de synchronisation
 * (« PC-ARTHUR · Windows », « SM-S921B · Android 15 »). Rien d'autre n'est lu.
 */
export async function deviceInfo(): Promise<{ name: string; os: string; app: string }> {
  if (isDesktop()) {
    let name = '';
    try {
      name = (await invoke<string>('device_name', {})) ?? '';
    } catch {
      /* ancienne coquille */
    }
    return { name: name.slice(0, 64) || 'Windows', os: 'Windows', app: APP_VERSION };
  }
  const ua = (navigator as Navigator & { userAgentData?: UAData }).userAgentData;
  let model = '';
  let version = '';
  try {
    const v = await ua?.getHighEntropyValues?.(['model', 'platformVersion']);
    model = v?.model ?? '';
    version = (v?.platformVersion ?? '').split('.')[0];
  } catch {
    /* non disponible */
  }
  if (!model) {
    const m = /Android ([\d.]+); ([^;)]+?)(?: Build|\))/.exec(navigator.userAgent);
    if (m) {
      version = version || m[1].split('.')[0];
      if (m[2] !== 'K') model = m[2];
    }
  }
  const android = /Android/i.test(navigator.userAgent);
  const os = android ? `Android${version ? ` ${version}` : ''}` : 'Navigateur';
  return { name: (model || (android ? 'Android' : 'Navigateur')).slice(0, 64), os, app: APP_VERSION };
}
