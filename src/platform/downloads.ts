import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type DownloadState = 'queued' | 'downloading' | 'done' | 'failed' | 'removing' | 'paused' | 'removed';

export interface NativeDownload {
  id: string;
  state: DownloadState;
  percent: number;
  bytes: number;
}

export interface DownloadsPlugin {
  add(opts: { items: { id: string; url: string; data?: string }[] }): Promise<void>;
  remove(opts: { ids: string[] }): Promise<void>;
  removeAll(): Promise<void>;
  setWifiOnly(opts: { value: boolean }): Promise<void>;
  list(): Promise<{
    items: NativeDownload[];
    bytes: number;
    waitingForWifi: boolean;
    freeBytes?: number;
    totalBytes?: number;
  }>;
  addListener(event: 'download', cb: (d: NativeDownload) => void): Promise<PluginListenerHandle>;
}

/** Repli navigateur : simule des téléchargements instantanés (développement de l'interface). */
class DownloadsWeb implements DownloadsPlugin {
  private items = new Map<string, NativeDownload>();
  private cbs = new Set<(d: NativeDownload) => void>();
  async add({ items }: { items: { id: string; url: string }[] }) {
    for (const it of items) {
      const d: NativeDownload = { id: it.id, state: 'downloading', percent: 0, bytes: 0 };
      this.items.set(it.id, d);
      this.cbs.forEach((cb) => cb(d));
      setTimeout(
        () => {
          const done: NativeDownload = { ...d, state: 'done', percent: 100, bytes: 4_000_000 };
          this.items.set(it.id, done);
          this.cbs.forEach((cb) => cb(done));
        },
        400 + Math.random() * 900,
      );
    }
  }
  async remove({ ids }: { ids: string[] }) {
    for (const id of ids) {
      this.items.delete(id);
      this.cbs.forEach((cb) => cb({ id, state: 'removed', percent: 0, bytes: 0 }));
    }
  }
  async removeAll() {
    await this.remove({ ids: [...this.items.keys()] });
  }
  async setWifiOnly() {}
  async list() {
    const items = [...this.items.values()];
    return {
      items,
      bytes: items.reduce((s, d) => s + d.bytes, 0),
      waitingForWifi: false,
      freeBytes: 48_000_000_000,
      totalBytes: 256_000_000_000,
    };
  }
  async addListener(_e: 'download', cb: (d: NativeDownload) => void): Promise<PluginListenerHandle> {
    this.cbs.add(cb);
    return { remove: async () => void this.cbs.delete(cb) };
  }
}

export const Downloads = registerPlugin<DownloadsPlugin>('Downloads', {
  web: () => new DownloadsWeb(),
});
