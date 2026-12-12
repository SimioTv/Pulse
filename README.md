# Pulse

Lecteur de musique pour serveurs **Jellyfin**, pensé pour Android (One UI) et prévu pour d'autres plateformes.

- Lecture native : Media3/ExoPlayer, notification, écran verrouillé, Bluetooth, lecture écran éteint
- Albums, artistes, playlists, titres likés, radios, recherche par genre
- Téléchargements hors ligne, reprise de la dernière écoute, minuterie de sommeil, normalisation du volume
- Apparence personnalisable : thèmes Nuit / OLED / Prune, couleur d'accent, taille du texte, style des coins
- HTTPS obligatoire, jeton chiffré dans l'Android Keystore (voir [docs/SECURITY.md](docs/SECURITY.md))

## Identité visuelle

Bleu Nuit `#141A24` · Rouge Corail `#FF4D5A` · Orange Pêche `#FF8552` · Framboise `#B33763` · Prune `#4F144C`.
Logos sources dans `assets/brand/`. Les jetons de design sont dans `src/ui/theme/tokens.css`.

## Construire l'APK (Windows)

Prérequis : Node.js 22+ (installé, ou portable dans `node\`) et Android Studio, ouvert une fois pour installer le SDK Android 16 (API 36).
Le script télécharge lui-même un JDK 21 si nécessaire (`jdk\`).

```
build-apk.cmd            → Pulse-debug.apk   (tests)
build-apk.cmd -Release   → Pulse-release.apk (usage quotidien, signé avec pulse-release.keystore)
```

**Conserve `pulse-release.keystore` et son mot de passe** : ils sont indispensables pour installer les mises à jour. Ne les publie jamais.

Sur le téléphone : Paramètres › Applications › Pulse › Batterie › **Non restreinte**.

## Pulse pour Windows

Prérequis, une seule fois : Node.js 22+ (ou le Node portable du dossier `node`), [Rust](https://rustup.rs) et Visual Studio Build Tools (« Développement Desktop en C++ »). Puis double-clic sur `build-windows.cmd` : l'installateur `Pulse-<version>-setup.exe` arrive dans le dossier `Pulse Win` voisin (avec le cache de compilation Rust). Le code propre à Windows est dans `windows/` ; l'interface est la même que sur Android.

Avec **Smart App Control** activé (Windows 11), un programme non signé est bloqué, y compris pendant la construction : Pulse est alors distribué par le **Microsoft Store**, qui signe gratuitement le paquet MSIX produit par la CI (`scripts/make-msix.ps1`, identité dans `windows/msix/identity.json`).

## Côté serveur

Aucun plugin Jellyfin n'est nécessaire. Pulse utilise ce que Jellyfin fournit de base : bibliothèque, favoris et « je n'aime pas », paroles (Jellyfin 10.9+), signalement de lecture et contrôle à distance. Playback Reporting peut rester installé, Pulse ne s'en sert pas pour l'instant.

La synchronisation du profil utilise les préférences d'affichage de Jellyfin (`/DisplayPreferences`, client `pulse`) : rien à installer ni à configurer. Le profil y est rangé sans chiffrement de bout en bout (choix assumé, voir [docs/SECURITY.md](docs/SECURITY.md)) : il reste protégé par HTTPS et par le compte Jellyfin.

## Développer

```bash
npm install
npm run dev        # interface dans le navigateur (lecteur web de secours)
npm run check      # typage + lint + tests
npm run format     # mise en forme
npm run sync       # compile l'interface et met à jour le projet Android
```

Organisation du code et ajout d'une plateforme : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
Historique des versions : [CHANGELOG.md](CHANGELOG.md).

## Compilation automatique (GitHub)

À chaque envoi sur `main`, GitHub Actions :

1. vérifie le code (typage, lint, mise en forme, tests) ;
2. construit un APK de test, téléchargeable 14 jours dans l'onglet **Actions** › dernière exécution › **Artifacts**.

L'APK de GitHub est signé avec une clé de test différente de celle de ton PC : désinstalle Pulse avant de passer de l'un à l'autre. La version de tous les jours (`-Release`) reste construite sur ton PC, la clé de signature ne quitte jamais ta machine.

Dependabot propose chaque semaine les mises à jour de dépendances (dont les correctifs de sécurité) sous forme de pull requests, jamais fusionnées automatiquement.

## Publier une nouvelle version

1. Changer `version` dans `package.json` (ex. `0.7.0`) : c'est la seule source du numéro de version.
2. Ajouter une section dans `CHANGELOG.md`.
3. Commit + tag `v0.7.0`.

## Licence

Code propriétaire, tous droits réservés (licence à définir avant toute publication).
Pulse est une application indépendante, non affiliée au projet Jellyfin. Les composants open source utilisés sont listés dans l'app (Réglages › À propos › Licences).
