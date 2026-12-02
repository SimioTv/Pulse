# Architecture de Pulse

Pulse est un lecteur de musique pour serveurs Jellyfin. Le code est organisé en **couches** : l'essentiel est indépendant de la plateforme. On peut ainsi viser Windows, macOS ou iOS plus tard en n'écrivant que la couche « plateforme ».

```
src/
├── core/            Logique pure, sans interface ni plateforme
│   ├── jellyfin/    Client de l'API Jellyfin (HTTPS, auth, requêtes musique) + types
│   ├── format.ts    Formatage (durées…)
│   ├── lyrics.ts    Lecture des paroles Jellyfin, ligne en cours
│   └── quota.ts     Estimation de taille et quota des téléchargements
├── platform/        Adaptateurs vers le système (une implémentation par plateforme)
│   ├── player.ts      Lecteur audio   → Android : Media3 natif | Web/bureau : HTMLAudio
│   ├── downloads.ts   Hors ligne      → Android : Media3 DownloadService | Web : simulé
│   ├── secureStore.ts Coffre de secrets → Android : Keystore | Web : sessionStorage
│   ├── network.ts     État réseau (Wi-Fi / mobile / hors ligne)
│   └── csp.ts         Verrouillage de la politique de sécurité de la page
├── i18n/            Langues : messages.ts (tous les textes, FR + EN), releaseNotes.ts (Nouveautés)
├── state/           État de l'application (React context + petits stores)
│   ├── auth.tsx       Session Jellyfin
│   ├── player.tsx     File de lecture, synchronisée avec le lecteur de la plateforme
│   ├── downloads.ts   Bibliothèque hors ligne
│   ├── settings.ts    Réglages (qualité, apparence…)
│   └── cache.ts, favorites.ts, toast.ts
└── ui/              Interface
    ├── theme/         tokens.css (jetons de design), appearance.ts (thèmes), app.css
    ├── components/    Briques réutilisables (lecteur, listes, feuilles…)
    ├── pages/         Écrans
    ├── easter/        Petites surprises (non documentées dans l'app)
    ├── hooks/, assets/, router.ts, elastic.ts, overlays.ts
plugins/pulse-native/ Module natif Android (Java) : lecture Media3, téléchargements, Keystore
android-overlay/      Ressources Android de la marque (icônes, écran de démarrage, sécurité)
scripts/              prepare-android.mjs : applique android-overlay + durcissement + version au projet généré
.github/              Compilation automatique (workflows) et Dependabot
assets/brand/         Sources du logo (SVG) ; render.py régénère icônes, écran de démarrage et images
docs/                 Cette documentation
```

## Règles de dépendance

```
ui  →  state  →  core
 │       │
 └──→ platform ←─┘
```

- `core` n'importe rien d'autre que lui-même : testable seul, réutilisable partout.
- `platform` n'importe que `core` (types).
- `state` utilise `core` et `platform`, jamais `ui`.
- `ui` peut tout utiliser.
- Les couleurs, typographies, rayons et durées viennent **uniquement** de `ui/theme/tokens.css`.

## Lecture audio

1. L'interface demande un titre à `state/player`.
2. `core/jellyfin` choisit la source :
   - fichier d'origine si le format est lisible (avance rapide instantanée) ;
   - sinon HLS AAC (segments, durée connue) ;
   - si le titre est téléchargé, lecture depuis le cache hors ligne.
3. `platform/player` transmet la file au lecteur de la plateforme. Sur Android, c'est un service Media3 au premier plan : notification, écran verrouillé, Bluetooth, minuterie, normalisation.
4. Le lecteur renvoie son état (titre, position, lecture) que l'interface affiche. Les écoutes sont signalées à Jellyfin côté natif.

## Ajouter une plateforme (ex. Windows)

Recommandation : **Tauri 2** (Windows x64/ARM64, macOS, Linux, avec la même interface web) ou Electron.

1. Implémenter `platform/player.ts` : l'implémentation web (HTMLAudio + MediaSession pour les touches multimédia) suffit sur bureau. Ajouter `hls.js` pour les flux transcodés.
2. `platform/secureStore.ts` : coffre du système (Windows Credential Manager / Trousseau macOS) via un plugin Tauri.
3. `platform/downloads.ts` : stockage local via l'API fichiers de Tauri.
4. Ni `core`, ni `state`, ni `ui` ne changent.

iOS : Capacitor iOS, plus un module Swift (AVPlayer + MPNowPlayingInfoCenter) qui respecte l'interface de `platform/player.ts`.

## Qualité

- `npm run check` : typage strict TypeScript, ESLint (règles de sécurité incluses) et tests unitaires (Vitest).
- `npm run format` : mise en forme Prettier.
- Les tests sont à côté du code (`*.test.ts`).

## Module natif Android (`plugins/pulse-native`)

| Classe                                                       | Rôle                                                                                                                  |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `PlaybackService`                                            | Service Media3 (`MediaLibraryService`) : lecture, notification, écran verrouillé, Android Auto, mise à jour du widget |
| `AutoLibrary`                                                | Bibliothèque d'Android Auto (Récents, Albums, Playlists, Titres likés, recherche) et règles d'ajout à la file         |
| `JellyfinApi`                                                | Requêtes Jellyfin natives (Auto) ; mêmes règles de flux que `core/jellyfin`                                           |
| `NativeSession` / `SecureBox`                                | Session chiffrée conservée entre deux lancements ; chiffrement Keystore partagé                                       |
| `WidgetHub`, `PulseWidget*`                                  | Widgets de l'écran d'accueil (compact 4×1, lecteur et albums 4×2, pochette 2×2)                                       |
| `NativePlayerPlugin`, `DownloadsPlugin`, `SecureStorePlugin` | Ponts avec l'interface                                                                                                |
| `PulseSystemPlugin`                                          | Mode clair / sombre du téléphone et couleurs du fond d'écran (thème Automatique, accent Material You)                 |
| `Lang`                                                       | Textes natifs dans la langue choisie dans Pulse (`res/values`, `res/values-fr`)                                       |

## Ajouter un texte

Tout texte visible passe par `t('clé')`. On l'ajoute dans `src/i18n/messages.ts` avec ses deux langues :
`'section.cle': ['Texte français', 'English text']`. Un oubli de traduction est une erreur de typage.
