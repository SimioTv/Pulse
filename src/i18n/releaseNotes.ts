/**
 * Notes de version affichées dans l'app (une fois après chaque mise à jour, et dans Réglages › À propos).
 * Écrites pour l'utilisateur : courtes, sans jargon. La plus récente en premier.
 * Le détail technique reste dans CHANGELOG.md.
 */
export interface ReleaseNote {
  version: string;
  date: string; // AAAA-MM-JJ
  fr: string[];
  en: string[];
  /** Autres langues (facultatives : à défaut, l'anglais est affiché). */
  es?: string[];
  de?: string[];
  pt?: string[];
  it?: string[];
}

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '0.7.4',
    date: '2026-12-04',
    fr: [
      'Minuterie de sommeil : une fois le délai écoulé, le morceau en cours va jusqu’au bout avant l’arrêt (option « Laisser finir le titre » dans Réglages › Lecture).',
      'Bouton Retour plus simple : depuis un onglet, il ramène à l’Accueil (sans repasser par chaque onglet visité) ; depuis l’Accueil, il quitte l’app.',
      'Les Réglages forment une section à part : plus aucun onglet n’est surligné quand on y est, et leur flèche ramène au dernier onglet visité.',
      'Paroles et file d’attente se ferment avec la même animation que le lecteur.',
      'Réglages plus robustes : une valeur abîmée reprend sa valeur par défaut au lieu de gêner l’affichage.',
    ],
    en: [
      'Sleep timer: once time is up, the current track plays to the end before stopping (“Let the track finish” in Settings › Playback).',
      'Simpler Back button: from a tab it returns to Home (without going through every visited tab); from Home it leaves the app.',
      'Settings are now a section of their own: no tab is highlighted there, and their arrow returns to the last visited tab.',
      'Lyrics and queue close with the same animation as the player.',
      'Sturdier settings: a damaged value falls back to its default instead of breaking the display.',
    ],
  },
  {
    version: '0.7.3',
    date: '2026-12-04',
    fr: [
      'Hors ligne, les pochettes et les paroles des titres téléchargés s’affichent aussi (option dans Réglages › Téléchargements).',
      'Supprimer des téléchargements fonctionne tout de suite, même sans Wi-Fi.',
      'Recherche : effacer le texte garde le clavier ouvert, et le mini-lecteur s’efface pendant la saisie.',
      'Genres plus propres : plus d’étiquettes parasites ni de doublons.',
      'Un album ouvert depuis la Bibliothèque reste sous l’onglet Bibliothèque.',
    ],
    en: [
      'Offline, downloaded tracks now show their artwork and lyrics too (option in Settings › Downloads).',
      'Removing downloads works right away, even without Wi-Fi.',
      'Search: clearing the text keeps the keyboard open, and the mini player hides while typing.',
      'Cleaner genres: no more stray tags or duplicates.',
      'An album opened from Library stays under the Library tab.',
    ],
  },
  {
    version: '0.7.2',
    date: '2026-12-03',
    fr: [
      'File d’attente : les titres déjà écoutés s’affichent en grisé au-dessus du titre en cours. Touche-en un pour le réécouter.',
      'Changer de titre dans la file garde la lecture ou la pause en cours.',
    ],
    en: [
      'Queue: songs you already played now appear greyed out above the current one. Tap one to play it again.',
      'Jumping to a song in the queue keeps playback playing or paused, as it was.',
    ],
  },
  {
    version: '0.7.1',
    date: '2026-12-02',
    fr: [
      'File d’attente repensée : maintiens ≡ pour déplacer un titre, glisse-le vers la gauche pour le retirer.',
      'Thème Clair : tuiles de genre plus lumineuses dans Rechercher.',
    ],
    en: [
      'Redesigned queue: hold ≡ to move a song, swipe it left to remove it.',
      'Light theme: brighter genre tiles in Search.',
    ],
  },
  {
    version: '0.7.0',
    date: '2026-12-02',
    fr: [
      'Thème Clair, et thème Automatique qui suit le mode clair / sombre du téléphone : Réglages › Apparence.',
      'Couleur d’accent « Fond d’écran » : Pulse reprend la couleur de ton fond d’écran (Android 12+).',
      'Nouveau logo, redessiné en vectoriel : icône, écran de démarrage et connexion plus nets.',
      'Les widgets passent en clair ou en sombre avec le téléphone.',
      'Téléchargements séparés par compte : chaque compte ne voit que les siens.',
    ],
    en: [
      'Light theme, plus an Automatic theme that follows your phone’s light / dark mode: Settings › Appearance.',
      '“Wallpaper” accent color: Pulse picks up your wallpaper’s color (Android 12+).',
      'New logo, redrawn as a vector: sharper icon, splash screen and sign-in.',
      'Widgets switch between light and dark with your phone.',
      'Downloads are kept per account: each account only sees its own.',
    ],
  },
  {
    version: '0.6.1',
    date: '2026-12-02',
    fr: [
      'Sécurité renforcée : seules Android Auto, l’Assistant et l’interface du téléphone peuvent parcourir ta bibliothèque, après vérification de leur signature.',
      'Les autres apps peuvent toujours mettre en pause ou passer au titre suivant, mais plus changer ce qui est lu.',
      'Protection contre les réponses ou images anormalement lourdes venant du serveur.',
    ],
    en: [
      'Tighter security: only Android Auto, Assistant and your phone’s system UI can browse your library, after their signature is checked.',
      'Other apps can still pause or skip, but can no longer change what’s playing.',
      'Protection against oversized responses or images from the server.',
    ],
  },
  {
    version: '0.6.0',
    date: '2026-12-02',
    fr: [
      'Paroles synchronisées : touche l’icône de bulle dans le lecteur. Touche une ligne pour y aller.',
      'Trois widgets pour l’écran d’accueil : lecteur compact, lecteur avec tes derniers albums, et grande pochette.',
      'Android Auto : parcours tes albums, playlists et titres likés depuis la voiture.',
      'Connexion avec Quick Connect : un code à valider depuis un appareil déjà connecté, sans taper ton mot de passe.',
      'Pulse parle anglais : Réglages › Langue (suit la langue du téléphone par défaut).',
      'Ces notes s’affichent désormais après chaque mise à jour.',
    ],
    en: [
      'Synced lyrics: tap the speech-bubble icon in the player. Tap a line to jump to it.',
      'Three home screen widgets: compact player, player with your latest albums, and large cover art.',
      'Android Auto: browse your albums, playlists and liked songs from your car.',
      'Sign in with Quick Connect: approve a code from a device that’s already signed in, no password needed.',
      'Pulse now speaks English: Settings › Language (follows your phone’s language by default).',
      'These notes now show up after every update.',
    ],
  },
  {
    version: '0.5.1',
    date: '2026-12-01',
    fr: [
      'Quota de stockage pour les téléchargements.',
      'Avance rapide corrigée et reprise de la dernière écoute à la bonne position.',
      'Défilement plus fluide et effet ressort repensé.',
    ],
    en: [
      'Storage quota for downloads.',
      'Fixed seeking, and resuming your last session at the right position.',
      'Smoother scrolling and a reworked bounce effect.',
    ],
  },
];

/** Compare deux versions « X.Y.Z ». */
export function compareVersions(a: string, b: string) {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  }
  return 0;
}

/**
 * Notes à montrer au démarrage.
 * - première installation : rien ;
 * - mise à jour : les versions plus récentes que la dernière vue (au plus 3) ;
 * - mise à jour depuis une version qui ne mémorisait pas encore cette information : la version actuelle seulement.
 */
export function notesToShow(current: string, lastSeen: string | null, isExistingUser: boolean): ReleaseNote[] {
  if (!lastSeen) {
    return isExistingUser ? RELEASE_NOTES.filter((n) => n.version === current) : [];
  }
  return RELEASE_NOTES.filter(
    (n) => compareVersions(n.version, lastSeen) > 0 && compareVersions(n.version, current) <= 0,
  ).slice(0, 3);
}
