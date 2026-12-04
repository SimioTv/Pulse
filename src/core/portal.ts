import type { JellyfinClient } from './jellyfin/client';

/**
 * Demandes de médias via le plugin Portal du serveur (facultatif).
 * C'est le serveur qui dit ce qui est possible : sans Portal, ou sans service relié et joignable,
 * Pulse n'affiche rien de tout cela.
 */

export type PortalKind = 'Music' | 'Movie' | 'Series';
export type PortalState = 'none' | 'requested' | 'available';
export type PortalStatus = 'Pending' | 'Approved' | 'Processing' | 'Available' | 'Declined' | 'Failed' | 'Cancelled';

export interface PortalKindCaps {
  Enabled: boolean;
  Allowed: boolean;
  ServiceReady: boolean;
  Quota: number;
  Used: number;
}

export interface PortalCaps {
  Version: string;
  Api: number;
  QuotaPeriod: 'Day' | 'Week' | 'Month';
  Music: PortalKindCaps;
}

export interface PortalItem {
  Kind: PortalKind;
  ExternalId: string;
  Title: string;
  Subtitle?: string | null;
  Year?: number | null;
  Image?: string | null;
  Detail?: string | null;
  State: PortalState;
}

export interface PortalRequest {
  Id: string;
  Kind: PortalKind;
  ExternalId: string;
  Title: string;
  Subtitle?: string | null;
  Year?: number | null;
  Image?: string | null;
  Status: PortalStatus;
  Manual: boolean;
  Reason?: string | null;
  CreatedAt: string;
  LibraryItemId?: string | null;
}

export interface PortalNotification {
  Id: string;
  RequestId: string;
  Kind: 'Available' | 'Declined' | 'Failed';
  MediaKind: PortalKind;
  Title: string;
  Subtitle?: string | null;
  Reason?: string | null;
  CreatedAt: string;
}

/** Erreur renvoyée par Portal (quota, doublon…), avec son message lisible. */
export class PortalError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

async function call<T>(client: JellyfinClient, method: string, path: string, body?: unknown): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  let res: Response;
  try {
    res = await fetch(`${client.session.serverUrl}/${path}`, {
      method,
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        Authorization: client.auth,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new PortalError('Serveur injoignable', 0);
  } finally {
    clearTimeout(timer);
  }
  const text = res.status === 204 ? '' : await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!res.ok) {
    const e = data as { Code?: string; Message?: string } | undefined;
    throw new PortalError(e?.Message ?? `Erreur du serveur (${res.status})`, res.status, e?.Code);
  }
  return data as T;
}

/** null : Portal absent du serveur (ou trop ancien). */
export async function portalCapabilities(client: JellyfinClient): Promise<PortalCaps | null> {
  try {
    const caps = await call<PortalCaps>(client, 'GET', 'Portal/Capabilities');
    return caps && caps.Api >= 1 && caps.Music ? caps : null;
  } catch (e) {
    if (e instanceof PortalError && (e.status === 404 || e.status === 0)) return null;
    throw e;
  }
}

export function portalSearch(client: JellyfinClient, query: string) {
  return call<PortalItem[]>(client, 'GET', `Portal/Search?type=music&query=${encodeURIComponent(query)}`);
}

export function portalRequest(client: JellyfinClient, externalId: string) {
  return call<PortalRequest>(client, 'POST', 'Portal/Requests', { Type: 'music', ExternalId: externalId });
}

export function portalMine(client: JellyfinClient) {
  return call<PortalRequest[]>(client, 'GET', 'Portal/Requests/Mine');
}

export function portalCancel(client: JellyfinClient, id: string) {
  return call<PortalRequest>(client, 'DELETE', `Portal/Requests/${encodeURIComponent(id)}`);
}

export function portalNotifications(client: JellyfinClient) {
  return call<PortalNotification[]>(client, 'GET', 'Portal/Notifications?unread=true');
}

export function portalMarkRead(client: JellyfinClient, ids: string[]) {
  return call<{ Count: number }>(client, 'POST', 'Portal/Notifications/Read', { Ids: ids });
}

/** Visuel servi par Jellyfin (clé opaque fournie par Portal). */
export function portalImage(client: JellyfinClient, path?: string | null) {
  if (!path || !/^Portal\/Image\/[0-9a-f]{32}$/.test(path)) return undefined;
  return `${client.session.serverUrl}/${path}`;
}
