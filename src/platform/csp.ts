/**
 * Verrouillage de la Content-Security-Policy sur le serveur Jellyfin connecté.
 *
 * La politique de base (index.html) autorise n'importe quel hôte HTTPS, car l'adresse du serveur
 * n'est connue qu'à la connexion. Une fois connecté, on ajoute une seconde politique : le navigateur
 * applique l'intersection des deux. Même en cas d'injection de script, aucune donnée ne peut
 * alors partir vers un autre hôte que ton serveur.
 *
 * Une politique ajoutée ne peut pas être retirée : à la déconnexion, la page est rechargée.
 */
let lockedOrigin: string | null = null;

export function lockToServer(serverUrl: string) {
  const origin = new URL(serverUrl).origin;
  if (lockedOrigin === origin) return;
  if (lockedOrigin) {
    // Changement de serveur sans rechargement : on recharge pour repartir d'une politique propre.
    location.reload();
    return;
  }
  lockedOrigin = origin;
  const meta = document.createElement('meta');
  meta.httpEquiv = 'Content-Security-Policy';
  meta.content = [
    "default-src 'self'",
    // ipc: = canal local de la coquille Windows (Tauri), sans effet ailleurs.
    // wss: même serveur, pour la télécommande sur Windows (connexion temps réel de Jellyfin).
    `connect-src 'self' ipc: http://ipc.localhost ${origin} ${origin.replace(/^https:/, 'wss:')}`,
    `img-src 'self' data: blob: ${origin}`,
    `media-src 'self' blob: ${origin}`,
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-src 'none'",
  ].join('; ');
  document.head.appendChild(meta);
}

export function isLocked() {
  return lockedOrigin !== null;
}
