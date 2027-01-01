# Sécurité de Pulse

Audit du code au 1er décembre 2026 (version 0.5.0). Ce document décrit le modèle de menace, les protections en place, les corrections faites lors de l'audit et les risques acceptés.

## Modèle de menace

| Ce qu'on protège                                       | Contre quoi                                                                          |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Le jeton de session Jellyfin (accès complet au compte) | Vol sur le téléphone, interception réseau, fuite vers un autre hôte                  |
| Le mot de passe Jellyfin                               | Stockage, interception                                                               |
| Le serveur Jellyfin                                    | Requêtes détournées, chemins manipulés                                               |
| L'utilisateur                                          | Contenu malveillant renvoyé par un serveur compromis (XSS), autres apps du téléphone |

## Protections en place

### Réseau

- **HTTPS obligatoire** à tous les niveaux :
  - saisie de l'adresse : `http://`, `javascript:`, `file:` et les identifiants dans l'URL sont refusés (`normalizeServerUrl`, testé) ;
  - Android : `network_security_config` interdit le trafic en clair et n'accepte que les autorités de certification du système (pas les certificats ajoutés par l'utilisateur) ;
  - natif : `AuthConfig.set` refuse un serveur non HTTPS ; le lecteur et les téléchargements refusent toute URL non HTTPS.
- **Aucune redirection suivie** avec le jeton : `fetch` en `redirect: 'error'`, rapports de lecture en `setInstanceFollowRedirects(false)`, redirections inter-protocoles désactivées dans ExoPlayer, `EnableRedirection=false` pour les téléchargements.
- **Le jeton ne quitte jamais l'hôte du serveur** : l'en-tête `Authorization` n'est ajouté que si l'hôte, le port et le schéma correspondent exactement (`AuthConfig.authHeaderFor`).
- **Le jeton n'est jamais dans une URL** sur Android (en-tête uniquement), donc absent des journaux du proxy et de Caddy.

### Stockage

- Jeton chiffré en **AES-256-GCM** avec une clé non exportable de l'**Android Keystore** (`SecureStorePlugin`).
- Le mot de passe n'est jamais enregistré ; il ne sert qu'à obtenir le jeton. Avec **Quick Connect**, il n'est même jamais saisi : le secret est lié à l'identifiant de l'appareil et l'autorisation se fait depuis un appareil déjà connecté.
- **Sauvegardes désactivées** : `allowBackup=false` et `data_extraction_rules` (ni cloud ni transfert vers un autre appareil).
- Déconnexion : jeton révoqué sur le serveur (`/Sessions/Logout`), effacé du téléphone et du module natif, puis la page est rechargée.
- Version navigateur (développement / future version de bureau) : `sessionStorage`, rien n'est conservé à la fermeture.

### Interface (WebView)

- **Content-Security-Policy** de base : pas d'`eval`, d'objets, de `<base>`, de cadres ni de formulaires externes.
- **CSP verrouillée après connexion** (`platform/csp.ts`) : les requêtes, images et médias ne peuvent viser que le serveur connecté. Même un script injecté ne pourrait pas exfiltrer de données vers un autre hôte.
- React échappe tout texte venant du serveur ; `dangerouslySetInnerHTML`, `eval` et `new Function` sont **interdits par ESLint**.
- Identifiants renvoyés par le serveur **encodés dans les chemins d'API** (`p\`…\``) : un identifiant piégé (`../`, `?`) ne peut pas changer l'appel.
- En-tête d'authentification **nettoyé** (guillemets, retours à la ligne) contre l'injection d'en-têtes (testé).
- Débogage WebView désactivé dans les versions `-Release`.

### Composants Android

- `PlaybackService` est exporté (nécessaire pour l'écran verrouillé, le Bluetooth, la montre et Android Auto). **Seule Pulse peut fournir des URL de lecture**, uniquement en HTTPS. Android Auto, l'Assistant et l'interface système ne peuvent désigner que des identifiants de la bibliothèque, toujours résolus auprès du serveur connecté (`AutoLibrary`). La navigation dans la bibliothèque est réservée aux applications dont la **signature** est vérifiée (`CallerValidator` : Android Auto, Assistant, Wear OS, Automotive), à l'interface système et aux apps titulaires de `MEDIA_CONTENT_CONTROL`. Les autres apps n'obtiennent que les commandes de lecture (pas de modification de la file).
- Pour qu'Android Auto fonctionne sans ouvrir l'app, la session (adresse du serveur, en-tête d'authentification, identifiants) est **conservée chiffrée** (`NativeSession`, AES-256-GCM avec la même clé Keystore que le coffre de l'interface). Elle est effacée à la déconnexion et exclue des sauvegardes.
- Widget : récepteur non exporté, `PendingIntent` immuables et explicites ; la pochette n'est téléchargée qu'en HTTPS, sans suivre de redirection.
- `PulseDownloadService` n'est pas exporté.
- `PendingIntent` immuables.

### Chaîne de construction

- `npm ci` utilise les versions exactes de `package-lock.json` (constructions reproductibles).
- Clé de signature personnelle (`pulse-release.keystore`), exclue du dépôt par `.gitignore`.
- Actions GitHub épinglées par empreinte de commit (une étiquette `v4` peut être déplacée, une empreinte non) ; Dependabot propose les mises à jour.
- `npm audit --omit=dev --audit-level=high` à chaque compilation.
- `scripts/audit-manifest.mjs` fait échouer la compilation si un composant exporté imprévu, `allowBackup` ou le trafic HTTP en clair apparaît dans le manifeste final.

## Corrections apportées lors de l'audit (0.5.0)

| #   | Problème                                                          | Correction                                            |
| --- | ----------------------------------------------------------------- | ----------------------------------------------------- |
| 1   | La CSP autorisait les connexions vers n'importe quel hôte HTTPS   | Verrouillage sur l'origine du serveur après connexion |
| 2   | Identifiants du serveur insérés tels quels dans les chemins d'API | Encodage systématique des segments                    |
| 3   | Valeurs de l'en-tête `Authorization` non filtrées                 | Retrait des guillemets et retours à la ligne          |
| 4   | Sauvegarde Android activée par défaut (`allowBackup=true`)        | Sauvegarde et transfert désactivés                    |
| 5   | Pas de configuration réseau explicite                             | `network_security_config` : HTTPS + autorités système |
| 6   | Téléchargements avec redirection serveur activée                  | `EnableRedirection=false`                             |
| 7   | Repli navigateur du coffre en `localStorage`                      | `sessionStorage`                                      |
| 8   | `npm install` non reproductible                                   | `npm ci` quand le fichier de verrouillage existe      |

## Audit de la 0.6.1 (après la 0.6.0)

Périmètre : tout ce qui a été ajouté en 0.6.0 (Android Auto, widgets, session native, paroles, Quick Connect, langues), plus une revue complète de l'interface, du stockage et de la chaîne de construction.

| #   | Constat                                                                                                       | Gravité | Correction                                                           |
| --- | ------------------------------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------- |
| 1   | Accès à la bibliothèque accordé sur le **nom** du paquet appelant, qu'une app tierce peut usurper             | Haute   | Vérification de l'uid et du certificat SHA-256 (`CallerValidator`)   |
| 2   | Toute app connectée à la session pouvait remplacer la file de lecture par des identifiants de la bibliothèque | Moyenne | Commandes de modification de la file retirées aux apps non vérifiées |
| 3   | Réponse JSON du serveur lue sans limite de taille (côté natif)                                                | Faible  | Plafond 8 Mo                                                         |
| 4   | Pochette du widget décodée en pleine résolution, sans limite                                                  | Faible  | Plafond 6 Mo, décodage à taille réduite                              |
| 5   | URI de pochette transmise telle quelle à la session média                                                     | Faible  | HTTPS uniquement                                                     |
| 6   | Actions GitHub référencées par étiquette mobile (`@v4`)                                                       | Faible  | Épinglage par empreinte de commit                                    |
| 7   | Pas de contrôle automatique des failles connues ni des composants exportés                                    | Faible  | `npm audit` et `audit-manifest.mjs` dans la compilation              |

Vérifié sans problème : aucun secret dans `localStorage` ni dans les journaux ; jeton uniquement dans le coffre chiffré (Keystore) et la session native chiffrée ; HTTPS imposé et redirections refusées pour la lecture, les téléchargements et les rapports de lecture ; Quick Connect (secret jamais affiché, interrogation annulée en quittant l'écran, délai de 10 min) ; paroles rendues en texte, jamais en HTML ; récepteurs de widget non exportés et `PendingIntent` immuables.

## Audit de la 0.7.0

Périmètre : thèmes (clair, automatique, fond d'écran), nouveau module natif `PulseSystemPlugin`, logo, widgets, téléchargements par compte.

| #   | Constat                                                                                              | Gravité | Correction                                                             |
| --- | ---------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------- |
| 1   | Les téléchargements d'un compte restaient visibles et lisibles depuis un autre compte (risque 0.6.1) | Moyenne | Bibliothèque hors ligne séparée par compte ; fichiers partagés comptés |
| 2   | `setWindowColor` reçoit une couleur venant de l'interface                                            | Faible  | Seul le format `#RRGGBB` est accepté, sinon refus                      |
| 3   | Accent personnalisé ou du fond d'écran injecté dans les styles                                       | Faible  | Valeur validée (`#RRGGBB`), repli sur Rouge Corail                     |

Vérifié sans problème : `PulseSystemPlugin` ne fait que lire la configuration du téléphone (aucune permission, aucun composant exporté, contrôle automatique du manifeste toujours vert) ; logos SVG statiques sans script, affichés comme images (jamais insérés dans la page) ; aucune nouvelle requête réseau ; clé de la bibliothèque hors ligne = identifiant d'utilisateur Jellyfin et hôte du serveur (aucun secret).

## Audit de la 0.7.3

Périmètre : pochettes et paroles hors ligne, suppression des téléchargements sans réseau, genres regroupés, masquage du dock au clavier ; revue de l'existant (stockage local, rendu, composants exportés, sauvegardes).

| #   | Constat                                                                                                   | Gravité | Correction                                                                                                  |
| --- | --------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------- |
| 1   | Une suppression demandée hors ligne laissait les fichiers sur le téléphone jusqu'au retour du Wi-Fi       | Moyenne | Suppression immédiate ; les téléchargements restent bloqués pendant ce temps (pas de données mobiles)       |
| 2   | Un motif d'arrêt interne pourrait bloquer les téléchargements si l'app est fermée pendant une suppression | Faible  | Motifs remis à zéro au démarrage du gestionnaire                                                            |
| 3   | Pochettes hors ligne : contenu venant du serveur stocké localement                                        | Faible  | HTTPS vers le serveur verrouillé, sans cookie ni redirection ; images seulement (SVG refusé) ; 2 Mo maximum |
| 4   | Identifiants de genres regroupés passés dans une adresse                                                  | Faible  | Ils viennent uniquement du serveur ; segments encodés comme les autres identifiants                         |

Vérifié sans problème : pochettes et paroles rangées dans le stockage privé de l'app, exclu des sauvegardes et transferts (`allowBackup=false`, règles d'extraction excluant tout) ; clés de stockage = hôte du serveur + identifiant d'élément, sans secret ; paroles toujours rendues en texte ; aucune page n'insère de HTML venant du serveur (seul `innerHTML` : un élément vide de l'indicateur d'actualisation) ; `localStorage` ne contient ni jeton ni mot de passe (réglages, dernier serveur, file de lecture, bibliothèque hors ligne) ; seuls composants exportés : l'écran principal et le service de lecture (protégé par `CallerValidator`).

## Audit de la 0.7.4

Périmètre : option « Laisser finir le titre » de la minuterie ; relecture des réglages.

| #   | Constat                                                                                     | Gravité | Correction                                                                              |
| --- | ------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------- |
| 1   | Réglages relus sans contrôle de type : une valeur abîmée pouvait perturber l'affichage      | Faible  | `sanitizeSettings` : type et valeurs permises vérifiés, sinon valeur par défaut ; testé |
| 2   | « Laisser finir le titre » pourrait prolonger la lecture longtemps sur un morceau très long | Faible  | Attente plafonnée à 10 min, sinon arrêt immédiat                                        |

Vérifié sans problème : aucune connexion, permission ni donnée nouvelle ; le paramètre natif est un booléen lu avec valeur par défaut ; la profondeur de navigation lue dans l'historique est contrôlée (nombre positif, sinon 0) et aucune adresse n'en est déduite.

## Audit de la 0.8.0 — étape 1 : chiffrement des données personnelles

Périmètre : coffre chiffré (`vault.ts`), pochettes et paroles hors ligne, index natif des téléchargements, migration des données 0.7.x.

| #   | Constat                                                                                                                   | Gravité | Correction                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Adresse du serveur, file de lecture, bibliothèque hors ligne, pages ouvertes, épingles en clair dans le stockage de l'app | Moyenne | Coffre AES-256-GCM, clé de 64 octets dans le coffre natif (Keystore) ; noms de stockage dérivés par HMAC ; migration automatique |
| 2   | Pochettes et paroles hors ligne en clair, rangées sous l'adresse du serveur                                               | Faible  | Contenu chiffré ; clés de rangement opaques (HMAC)                                                                               |
| 3   | Détails des titres copiés dans l'index natif des téléchargements (base Media3 non chiffrée), sans utilité                 | Faible  | Plus envoyés ; les anciens téléchargements les gardent jusqu'à leur suppression                                                  |
| 4   | Index natif : adresse complète (serveur, identifiant d'utilisateur, identifiant d'appareil) de chaque téléchargement      | Faible  | Adresse neutre `pulse-dl:/Audio/…` sans hôte ni identifiants, traduite au moment du téléchargement avec la session en cours      |
| 5   | Coffre perdu (réinitialisation du Keystore) : fichiers téléchargés invisibles qui occupent de la place                    | Faible  | Au démarrage, titres orphelins rendus au compte connecté (informations reprises du serveur) ; inconnus du serveur supprimés      |

Vérifié sans problème : coffre indisponible → rien de personnel n'est écrit ni effacé (données gardées en mémoire) ; donnée chiffrée modifiée ou illisible → rejetée par GCM puis effacée ; IV aléatoire à chaque écriture ; clés importées non exportables ; déconnexion → file effacée et écrite avant le rechargement ; adresse neutre refusée pour tout hôte autre que le serveur configuré, et jamais traduite sans session ; requêtes d'API toujours en `cache: 'no-store'` (aucune réponse gardée par la WebView).

## Audit de la 0.8.0 — étapes 2 et 3 : langues, lecture continue

| #   | Constat                                                                               | Gravité     | Correction                                                              |
| --- | ------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------- |
| 1   | Langue envoyée au côté natif enregistrée sans contrôle (vérifiée seulement à l'usage) | Très faible | Contrôlée aussi à l'enregistrement (`Lang.isSupported`), sinon « auto » |

Vérifié sans problème : traductions = texte fixe, rendu comme du texte (jamais du HTML) ; langue enregistrée validée au démarrage (`isLang`, `sanitizeSettings`) ; ressources natives sans format ni balise. Lecture continue : une seule requête par fin de file, vers le serveur configuré uniquement (client verrouillé, HTTPS) ; titres ajoutés lus avec les mêmes règles que les autres (qualité selon le réseau, téléchargés lus depuis le cache) ; aucune donnée nouvelle stockée (la file reste dans le coffre chiffré).

## Audit de la 0.8.0 — étape 4 : mode voiture

| #   | Constat                                                                                                | Gravité | Correction                                                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Nouvelle autorisation sensible : `BLUETOOTH_CONNECT` (« Appareils à proximité »)                       | Moyenne | Demandée seulement depuis le réglage « Appareils de la voiture », jamais au démarrage ; seuls les appareils déjà appairés sont lus  |
| 2   | Risque qu'une bibliothèque ou une évolution ajoute un jour la recherche d'appareils ou la localisation | Faible  | Contrôle du manifeste : la compilation échoue si `BLUETOOTH_SCAN`, la localisation, le micro, la caméra, les contacts… apparaissent |
| 3   | Adresses Bluetooth des appareils choisis (donnée personnelle)                                          | Faible  | Rangées dans le coffre chiffré                                                                                                      |

Vérifié sans problème : récepteur des connexions enregistré à l'exécution et non exporté (`RECEIVER_NOT_EXPORTED`, diffusions du système uniquement), désinscrit à la fermeture ; `BLUETOOTH` limité à Android ≤ 11 (`maxSdkVersion="30"`) ; autorisation retirée → liste vide, aucun plantage ; aucune nouvelle requête réseau (Parcourir réutilise les appels existants vers le serveur) ; simulation de connexion présente seulement dans la version navigateur de développement.

## Audit de la 0.8.0 — étape 5 : goûts et suggestions

| #   | Constat                                              | Gravité | Correction                                                                                         |
| --- | ---------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------- |
| 1   | Nouvelle écriture sur le serveur (« je n'aime pas ») | Faible  | Uniquement vers le serveur configuré, identifiant encodé, paramètre booléen ; échec → état rétabli |
| 2   | Titres masqués et exclus : indices sur les goûts     | Faible  | Rangés dans le coffre chiffré                                                                      |

Vérifié sans problème : profil de goûts calculé en mémoire seulement (jamais écrit), effacé à la déconnexion ; aucune donnée envoyée ailleurs qu'au serveur Jellyfin ; valeurs lues du coffre vérifiées (types) avant usage.

## Audit de la 0.8.0 — étape 6 : journal d'écoute et récap

| #   | Constat                                                   | Gravité | Correction                                                                                                                                             |
| --- | --------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Historique d'écoute : donnée la plus personnelle de l'app | Moyenne | Chiffré dès sa création (AES-GCM, clé du coffre), un enregistrement par mois sous un nom opaque (HMAC du compte et du mois) ; jamais écrit sans coffre |
| 2   | Droit à l'oubli                                           | Faible  | « Effacer l'historique d'écoute » dans les réglages (tous les comptes)                                                                                 |
| 3   | Mélange entre comptes du même téléphone                   | Faible  | Journal séparé par compte ; changé à la connexion, vidé de la mémoire à la déconnexion                                                                 |

Vérifié sans problème : rien n'est envoyé au serveur ni ailleurs (calcul sur le téléphone) ; contenu relu vérifié (forme des écoutes) ; base IndexedDB exclue des sauvegardes comme le reste du stockage de l'app ; seules les métadonnées utiles au récap sont gardées (titre, artiste, album, pochette, genres), aucun chemin ni adresse.

## Audit de la 0.8.0 — étape 7 : fondu entre les titres

Vérifié sans problème : durée reçue de l'interface bornée de 0 à 12 s côté natif et côté réglages ; aucune permission, aucune requête réseau ; minuterie de volume active seulement pendant la lecture avec l'option, arrêtée à la destruction du service.

## Audit de la 0.8.0 — compléments (récap proposé, poignée des feuilles, licences)

Vérifié sans problème : la période déjà proposée est rangée dans le coffre chiffré ; le récap est calculé sur le téléphone, rien n'est envoyé ; la poignée ne fait que fermer la feuille (aucune action irréversible) ; la page des licences ne charge aucune ressource extérieure (adresses affichées en texte, non cliquables).

## Audit de la 0.9.0 — étape 2 : Pulse pour Windows

- **Coquille Tauri minimale** : trois commandes seulement (`secure_get`, `secure_set`, `secure_remove`), déclarées dans `build.rs` et autorisées une à une dans `windows/capabilities/main.json`. Aucune extension Tauri : pas d'accès aux fichiers, au shell, aux URL externes ni aux autres API. L'interface est servie depuis la copie locale de `dist/`, jamais depuis un site distant.
- **Coffre** : Gestionnaire d'identification Windows (chiffré par DPAPI, lisible seulement par la session Windows de l'utilisateur). Noms de clés filtrés (lettres, chiffres, `. _ -`, 64 caractères au plus) et taille limitée ; il ne contient que la clé du coffre chiffré, la session et l'identifiant d'appareil, comme le Keystore sur Android. Le reste (file, journal, réglages personnels) est chiffré dans le stockage du WebView2 avec cette clé.
- **CSP** : inchangée, plus le canal local de Tauri (`ipc:` / `http://ipc.localhost`) ; toujours verrouillée sur le serveur Jellyfin une fois connecté. `freezePrototype` activé.
- **Lecture** : la balise audio a besoin du jeton dans l'adresse (comme Jellyfin Web) ; adresse vers le seul serveur configuré, en HTTPS, **sans redirection** (`EnableRedirection=false`). Le signalement de la lecture (`/Sessions/Playing…`) part avec l'en-tête d'authentification, uniquement vers ce serveur, `redirect: 'error'`.
- **Fonctions du téléphone masquées** sur Windows (téléchargements, mode voiture, égaliseur, données mobiles) : pas de faux téléchargements simulés.
- **Installateur** : NSIS par utilisateur (pas de droits administrateur), non signé (avertissement SmartScreen à la première installation). Construit sur le PC (`build-windows.cmd`) ou par la CI (installateur de test, droits en lecture seule).

## Audit de la 0.9.0 — étape 3 : synchronisation du profil

- **Ce qui part sur le serveur** : uniquement les préférences Jellyfin du compte (`/DisplayPreferences/pulse-sync*?client=pulse`), avec le jeton habituel et vers le serveur configuré. En clair : l'identifiant du profil, la liste des appareils (identifiant haché, état, date), et pour chaque appareil sa fiche (nom, système, version de Pulse, clé publique). Tout le reste (réglages, goûts, épingles, historique) est compressé puis chiffré en AES-256-GCM avec la clé du profil ; données authentifiées liées au profil et à l'appareil (`data|profil|appareil`), donc impossibles à déplacer d'un appareil à l'autre.
- **Clés** : chaque appareil a sa paire ECDH P-256 dans le coffre. La clé du profil (256 bits aléatoires) est transmise enveloppée pour un appareil précis (ECDH statique → HKDF-SHA-256 → AES-GCM, données authentifiées `wrap|profil|appareil`).
- **Approbation** : le nouvel appareil publie d'abord un engagement `H(clé publique‖nonce)`, l'appareil connecté répond avec son propre nonce, puis le nouvel appareil révèle le sien. Le code à 6 chiffres dépend des deux clés et des deux nonces : un serveur malveillant qui substituerait une clé ne peut ni choisir le code ni en essayer plusieurs (réponse de l'approbateur figée dès réception, test à l'appui). Fenêtre d'approbation seulement quand le code est calculé ; si l'appareil n'apparaît pas dans les sessions Pulse du compte (7 derniers jours), avertissement et « Refuser » mis en avant.
- **Code de secours** : 24 caractères (≈ 118 bits), clé dérivée par PBKDF2-SHA-256, 600 000 itérations imposées à la lecture (un serveur ne peut pas abaisser le coût).
- **Contenu reçu** : fiches tronquées (nom 64 caractères…), clés publiques vérifiées, 400 morceaux de 4 000 caractères au plus, 16 Mo au plus une fois décompressé, journal filtré (`sanitizeMonth`), registre limité à 20 000 entrées aux préfixes connus, réglages partagés validés un par un (`validSharedSetting`), dates futures ramenées à maintenant. Affichage par React (pas de HTML injecté).
- **Écritures** : lecture-modification-écriture de l'index vérifiée par relecture (4 essais) ; la désactivation retire l'appareil et efface sa fiche.
- **Notification Android** (`SyncWatch`) : tâche périodique du système (`JobScheduler`, 30 min, réseau requis), service non exporté réservé au système (`BIND_JOB_SERVICE`). Une seule requête en lecture vers le serveur configuré, avec la session déjà chiffrée par le Keystore ; rien n'est approuvé en arrière-plan. Texte générique (le nom d'appareil fourni par le serveur n'est pas repris), visibilité privée sur l'écran verrouillé, demandes de plus de 24 h ignorées. Arrêtée à la déconnexion, quand la synchronisation est coupée ou quand l'appareil n'est plus approuvé. Nouvelle autorisation `RECEIVE_BOOT_COMPLETED`, seulement pour reprendre la tâche après un redémarrage.
- **Pas de rotation de clé** : « Retirer » arrête l'envoi des nouvelles données à un appareil mais il garde ce qu'il a déjà lu ; « Recréer le profil » crée une nouvelle clé et oblige à réapprouver chaque appareil (révocation complète).
- **Tests** : `src/core/sync/sync.test.ts` (10 cas : liaison des enveloppes et des données, code identique des deux côtés, réponse modifiée ignorée, refus, code de secours et itérations abaissées refusées, fusion, filtrage) et un essai à trois appareils dans un navigateur (téléphone, PC, tablette avec code de secours ; mauvais code refusé ; aucun réglage lisible sur le serveur).

## Audit de la 0.9.0 — étape 4 : télécommande (téléphone → PC)

- **Accord préalable** : sur le PC, rien n'est déclaré ni écouté tant que l'utilisateur n'a pas accepté (fenêtre explicative proposée une fois, puis Réglages › Télécommande). Refuser ou couper l'option ferme la connexion et retire la capacité déclarée à Jellyfin.
- **Canal** : le téléphone envoie une commande générale Jellyfin `SendString` à la session du PC (`POST /Sessions/{id}/Command`) ; le PC la reçoit par la connexion temps réel de Jellyfin (`wss://` vers le serveur configuré seulement, autorisé par la CSP). Le PC ne déclare accepter que `SendString` ; les messages `Playstate`, `Play` et les autres commandes de Jellyfin sont ignorés, de même que tout `SendString` qui n'est pas une commande Pulse valide (essai à l'appui).
- **Authenticité** : chaque commande est chiffrée et authentifiée en AES-256-GCM avec une clé dérivée de la clé du profil synchronisé (HKDF, contexte `pulse-remote|profil`, jamais la clé du profil elle-même), données authentifiées `rc|profil|PC visé` : seul un appareil approuvé dans la synchronisation peut piloter le PC, et une commande ne vaut que pour ce PC. Horodatage à ± 60 s et nonce à usage unique (rejeu refusé).
- **Contenu limité** : commandes en liste fermée (charger une file d'au plus 200 identifiants, lecture, pause, précédent, suivant, position, volume 0–100, arrêt), formes vérifiées une par une ; les titres sont relus sur le serveur configuré. Nom de l'appareil affiché nettoyé (caractères de contrôle retirés, 64 caractères). Aucune commande ne touche aux fichiers, aux réglages ou au compte.
- **Visibilité** : notification et pastille « … contrôle la lecture » sur le PC pendant 30 minutes après la dernière commande.
- **Côté téléphone** : seuls les PC qui sont à la fois des sessions Pulse de ton compte et des appareils approuvés du profil sont proposés.
- **Tests** : `src/core/remote/remote.test.ts` (rejeu, autre clé, autre profil, autre PC, commande trop ancienne ou altérée, formes, nettoyage du nom) et un essai téléphone + PC dans un navigateur (transfert, suivant, volume, retour sur le téléphone ; commandes standard ou falsifiées sans effet).

## Audit de la 0.11.3 — audit complet du code et des licences

- **Coffre Android** : `SecureBox.isPermanent` distingue les erreurs définitives (`AEADBadTagException`, format invalide, `KeyPermanentlyInvalidatedException`) des erreurs passagères du Keystore. Seules les premières effacent la donnée ; les autres font échouer la lecture (`reject`), l’interface reste alors en mémoire pour la session (aucune nouvelle clé, rien d’effacé dans localStorage). Session native : même règle. Test : `src/platform/vault.test.ts`.
- **Historique** : un mois illisible n’est ni mis en cache ni réécrit tant qu’il n’a pas été relu. Test : `src/state/journal.test.ts` (échoue sans la correction).
- **CSP** : Windows applique une politique sans `'unsafe-inline'` pour les scripts (`tauri.conf.json`, la plus stricte des deux l’emporte) ; `ws://localhost` retiré du build final. Android garde `'unsafe-inline'` : sur un WebView ancien sans injection au démarrage du document, Capacitor insère son pont en script dans la page (limite notée dans `index.html`).
- **Décodage délégué (offload)** : aucun effet sur les données ; volume, fondu et normalisation inchangés, transitions sans blanc exigées.
- **Licences** : Windows : 214 composants Rust déclarés (liste générée, vérifiée en CI), MPL-2.0 utilisée sans modification avec l’adresse du code source (§3.2). Android : Licensee bloque toute licence hors Apache-2.0 et MIT (première vérification : toutes les dépendances Maven sont sous Apache-2.0). JavaScript : React, react-dom, scheduler, Capacitor (MIT) déjà déclarés ; tslib (0BSD) sans obligation de mention.

## Audit de la 0.11.2 — playlists privées, lecteur à l’horizontale

- **Playlists privées par défaut** : `IsPublic: false` à la création. Avant, l’API Jellyfin les créait publiques (valeur par défaut du serveur) : le nom et le contenu d’une playlist étaient visibles par tous les comptes du serveur. Les playlists existantes ne changent pas d’elles-mêmes ; le menu ⋯ permet de les rendre privées (réglage déjà présent, vérifié par le serveur).
- **Ajouter des titres** : filtre local sur la liste déjà chargée ; aucune nouvelle requête.
- **Lecteur à l’horizontale, pochette, bandeaux** : affichage seulement.
- **Tests** : vérifications habituelles (typage, lint, 108 tests) ; mise en page horizontale vérifiée dans un navigateur.

## Audit de la 0.11.1 — autonomie

- Changements de rythme et d’affichage seulement (position envoyée moins souvent en arrière-plan, fondu, sauvegarde de la session toutes les 30 s, rendu par transformation). Aucune nouvelle donnée, requête, autorisation ni stockage. La session reste chiffrée dans le coffre ; au pire, après un arrêt brutal, la reprise se fait jusqu’à 30 s plus tôt.

## Audit de la 0.11.0 — extraits, recherche

- **Extraits** : lus par une balise `<audio>` qui ne peut pas envoyer d’en-tête, donc le jeton est dans l’adresse (`ApiKey`), comme pour la lecture sous Windows ; nouveau sur Android, limité aux extraits lancés à la main. Adresse vers le seul serveur configuré, en HTTPS, sans redirection ni média distant ; elle peut apparaître dans les journaux du serveur Jellyfin, jamais ailleurs. Rien n’est écrit sur l’appareil.
- **Recherche** : deux requêtes de plus vers le serveur configuré (albums et titres des artistes trouvés) ; aucun nouvel envoi de données.
- **Genres vides** : simple filtre sur les compteurs du serveur (`Fields=ItemCounts`).
- **Tests** : essais dans un navigateur : extrait lancé, arrêté, passage d’un extrait à l’autre ; recherche d’un artiste ; recherche gardée après un résultat, vidée par un changement d’onglet.

## Audit de la 0.10.0 — playlists, mode voiture, lecture continue

- **« Ne pas déranger » en mode voiture** : nouvelle autorisation `ACCESS_NOTIFICATION_POLICY`. Elle n’est pas accordée à l’installation : Android la demande à l’utilisateur dans ses propres réglages, seulement s’il active l’option (désactivée par défaut). Pulse ne fait que passer du mode « tout » au mode prioritaire à l’ouverture du mode voiture, et revient en arrière à la fermeture **seulement** s’il a fait le changement et si le mode est toujours celui qu’il a mis (une préférence privée retient ce seul drapeau). Il ne lit ni les notifications ni les contacts, et ne modifie pas les exceptions de l’utilisateur.
- **Playlists masquées** : liste d’identifiants Jellyfin rangée dans le coffre chiffré de l’appareil, jamais envoyée (ni au serveur ni dans le profil synchronisé). Masquer ne supprime rien. La suppression n’est proposée que si le serveur dit que la playlist est modifiable ; c’est lui qui vérifie les droits.
- **Ajouter des titres** : requêtes habituelles vers le seul serveur configuré (`/Items` triés par date d’écoute, likés, albums), page par page ; rien n’est gardé hors du cache mémoire.
- **Lecture continue** : calcul sur l’appareil uniquement, à partir du profil de goûts déjà chiffré ; requêtes `InstantMix` et `/Items?Ids=` vers le serveur configuré.
- **Artistes sans contenu** : simple filtre côté app sur les compteurs renvoyés par le serveur (`Fields=ItemCounts`).
- **Tests** : `src/core/taste.test.ts` (classement par contexte, artiste aimé) ; essais dans un navigateur : feuille d’ajout (4 sources, défilement, album entier), masquer puis réafficher une playlist, Réglages défilés, remise à zéro des onglets, dans les 4 thèmes et les 6 langues.

## Audit de la 0.9.5 — Quick Connect, assombrissement de nuit, Android Auto

- **Autoriser un appareil (Quick Connect)** : donne à l’appareil qui affiche le code une session sur **ton** compte Jellyfin ; c’est le geste le plus sensible de la version. Garde-fous : action manuelle uniquement (aucun lien, aucune notification ne peut la déclencher), code de 6 chiffres vérifié avant envoi (`^\d{6}$`), requête `POST /QuickConnect/Authorize?code&userId` vers le seul serveur configuré avec le jeton habituel, sans redirection ; avertissement explicite contre les codes dictés par un tiers ; c’est le serveur qui vérifie le code et son expiration. La ligne n’apparaît que si `/QuickConnect/Enabled` répond `true`. L’appareil autorisé se retire depuis Jellyfin (Tableau de bord › Appareils), comme pour Jellyfin Web.
- **Assombrissement de nuit** : seule la luminosité de la fenêtre de Pulse change (`WindowManager.LayoutParams.screenBrightness`), rétablie à la fermeture du mode voiture, à la sortie de l’app (Android le fait de lui-même) et au premier toucher. Aucun réglage système, aucune autorisation (`WRITE_SETTINGS` non demandé), aucune localisation : la nuit est calculée à partir du fuseau horaire et de la date.
- **Android Auto** : lecture seule de l’état publié par Android Auto (fournisseur `androidx.car.app.connection`, déclaré dans `<queries>`), sinon du mode voiture du système. Récepteur « exporté » pour la mise à jour envoyée par Android Auto : une annonce imitée par une autre app ne fait que provoquer une relecture de l’état réel. Aucune nouvelle autorisation.
- **Tests** : `src/core/sun.test.ts` (lever et coucher à Paris en été et en hiver, fuseau inconnu) ; essais dans un navigateur : code filtré, code faux refusé, bon code accepté ; assombrissement après 10 s de nuit seulement, premier toucher sans effet sur les boutons ; mode voiture fermé pendant Android Auto puis rouvert avec le Bluetooth seul.

## Audit de la 0.9.4 — lecture d'avance

- **Android** : seule la taille du tampon mémoire du lecteur change (12 min, 96 Mo au plus) ; aucune nouvelle requête vers un autre hôte, rien d'écrit sur le stockage, aucune nouvelle autorisation (l'état du réseau était déjà lu pour les téléchargements).
- **Windows** : le titre suivant est téléchargé depuis le serveur configuré, à l'adresse que le lecteur aurait utilisée de toute façon (`redirect: 'error'`, sans cookie), gardé en mémoire (80 Mo au plus) puis libéré au changement de titre. La politique de contenu autorisait déjà `blob:` pour l'audio.

## Audit de la 0.9.3 — synchronisation du profil sur le serveur (sans chiffrement de bout en bout)

Décision de l'utilisateur (11/12/2026) : l'autorisation d'appareil à appareil de la 0.9.0 était trop fragile (un PC resté « en attente » ne recevait rien). Le profil est désormais rangé sur le serveur Jellyfin, comme chez Spotify ou Deezer. **Il n'est plus chiffré de bout en bout.**

- **Ce qui est stocké** : préférences Jellyfin du compte (`/DisplayPreferences/pulse-profile` et un document `pulse-p-…` par appareil, `client=pulse`) : réglages partagés, titres masqués et exclus, épingles, historique d'écoute (identifiants de titres, dates, durées), nom, système et version de chaque appareil. Compressé, pas chiffré.
- **Qui peut le lire** : toute session du compte (jeton Jellyfin) et l'administrateur du serveur. Transport en HTTPS uniquement, vers le seul serveur configuré.
- **Contenu reçu toujours filtré** : liste d'appareils validée (noms de documents au format attendu, 50 appareils, textes tronqués), données décompressées limitées à 16 Mo, registre et journal filtrés comme avant (`sanitizePayload`), affichage par React.
- **Télécommande** : les commandes restent chiffrées et authentifiées (AES-256-GCM, HKDF, horodatage, usage unique) avec une clé de commande aléatoire rangée dans le profil. Elle est donc lisible par l'administrateur du serveur, qui peut de toute façon piloter les sessions du compte : la télécommande ne donne pas plus de pouvoir qu'un compte Jellyfin. Les commandes standard de Jellyfin restent ignorées.
- **Migration** : au premier lancement, chaque appareil vide son ancien document chiffré et oublie ses anciennes clés ; la tâche Android de surveillance des demandes (SyncWatch) est arrêtée. Son code et l'autorisation `RECEIVE_BOOT_COMPLETED` seront retirés de l'APK à la prochaine version.
- **Tests** : `src/core/sync/profile.test.ts` (création, rejoindre, lecture unique par publication, documents illisibles, retrait, liste malformée) ; essai téléphone + PC dans un navigateur (épingle reçue en 12 s, télécommande, commandes falsifiées ignorées).
- **Temps réel (likés)** : connexion `wss://` vers le seul serveur configuré (jeton dans l'adresse, comme le client web officiel), ouverte seulement Pulse affiché. Seuls les messages `UserDataChanged` du compte connecté sont lus (identifiants limités à 64 caractères, 500 éléments par message, 256 Ko au plus) ; ils ne font que mettre à jour les cœurs et relire les listes, aucune commande n'est acceptée par ce canal.
- **Fenêtre Windows sans barre de titre système** : Pulse dessine ses boutons. Autorisations Tauri ajoutées, et seulement celles-ci : réduire, agrandir / restaurer, fermer, déplacer la fenêtre, savoir si elle est agrandie, écouter son redimensionnement (`core:window:allow-*`, `core:event:allow-listen/unlisten`). Toujours aucun accès aux fichiers, au shell ni à d'autres API.
- L'audit « 0.9.0 — étape 3 » ci-dessous décrit l'ancien système, remplacé.

## Audit de la 0.9.2 — playlists et mode voiture

- **Écritures sur les playlists** (`POST /Playlists/{id}`, `DELETE /Playlists/{id}/Items`, `POST …/Move/{index}`, `DELETE /Items/{id}`) : uniquement vers le serveur configuré, avec le jeton habituel, sans redirection ; identifiants encodés segment par segment dans l'adresse (un identifiant ne peut pas changer le chemin appelé). Le serveur vérifie les droits (propriétaire ou partage en écriture) ; Pulse ne fait que masquer les actions qu'il refuserait (`GET /Playlists/{id}/Users/{moi}`). Suppression seulement après confirmation explicite. Nom limité à 120 caractères, affiché par React (pas de HTML injecté).
- **Rendre publique** : rend la playlist visible par les autres comptes du même serveur Jellyfin, rien de plus ; libellé explicite et réversible.
- **Bluetooth (mode voiture)** : le récepteur est désormais « exporté », car les annonces de connexion viennent du module Bluetooth d'Android, qui tourne sous son propre identifiant. Ces annonces sont protégées (seul le système peut les envoyer : une autre app ne peut pas simuler une connexion), et l'adresse reçue n'est comparée qu'aux appareils choisis dans les réglages. Relecture des connexions toutes les 20 s, seulement Pulse affiché et un appareil choisi.
- **Pause du mode voiture** : en mémoire seulement, oubliée à la déconnexion ; aucun réglage ni donnée modifiés. Appui long de 2 s pour éviter une sortie involontaire en roulant.
- **Cache** : `refetch()` recharge les écrans affichés après une modification ; aucune donnée nouvelle n'est stockée.
- **Tests** : parcours complet dans un navigateur contre un faux serveur (ajout, retrait, réordonnancement, renommage, public/privé, suppression, playlist d'un autre compte en lecture seule), et contrôle des nouveaux écrans dans les 4 thèmes et les 6 langues (aucun texte qui déborde).

## Audit de la 0.9.1 — mode voiture, écoutes comptées, mix préparé

- **Écran allumé (mode voiture)** : drapeau `FLAG_KEEP_SCREEN_ON` de la fenêtre de Pulse (Android) ou verrou d'écran standard (Windows, une seule demande à la fois). Aucune permission, aucun verrou de veille ; il cesse dès que Pulse passe en arrière-plan et est retiré à la fermeture du mode. Le nom de l'appareil Bluetooth n'est qu'affiché, jamais envoyé.
- **Pas de bouton pour quitter le mode voiture** : choix assumé (on ne le ferme pas en roulant) ; il se ferme à la déconnexion de l'appareil choisi dans les réglages.
- **Écoutes comptées** : mêmes requêtes qu'avant vers le seul serveur configuré (`/Sessions/Playing…`, HTTPS, sans redirection) ; seule change la présence de la position. Le temps écouté n'est calculé que sur l'appareil ; le journal du récap reste chiffré dans le coffre.
- **Télécommande** : la position estimée ne sert qu'à l'affichage sur le téléphone ; aucune commande n'en dépend.
- **Mix préparé** : gardé en mémoire seulement (10 minutes au plus, effacé à la déconnexion du compte), jamais écrit sur le disque ; titres « je n'aime pas » ou exclus retirés au lancement. Requêtes du profil de goûts allégées (`Fields=Genres`, sans images) : moins de données reçues.
- **Tests** : `src/core/listen.test.ts` (seuil) et `src/platform/webReporter.test.ts` (titre passé, titre écouté, saut, titre long, répétition).

## Risques acceptés

- **Télécommande** : comme le client web officiel de Jellyfin, le jeton est transmis dans l'adresse de la connexion temps réel (les navigateurs ne permettent pas d'en-tête sur un WebSocket) ; la connexion est chiffrée et ne va qu'au serveur configuré, mais l'adresse peut apparaître dans les journaux du serveur.

- **Synchronisation (depuis la 0.9.3)** : le profil n'est plus chiffré de bout en bout ; l'administrateur du serveur Jellyfin peut le lire (réglages, épingles, historique d'écoute). Choix de l'utilisateur, pour la fiabilité.

- **`'unsafe-inline'` dans `script-src`** : Capacitor injecte son pont JavaScript dans la page. Atténué par le verrouillage `connect-src`, et par l'absence de tout HTML venant du serveur.
- **Contrôle de la lecture par d'autres apps** : comme tout lecteur Android, une app du téléphone peut envoyer lecture / pause / suivant à la session média. Elle ne peut pas injecter de contenu.
- **Jeton à portée complète** : Jellyfin n'offre pas de jeton limité à la lecture. Le jeton est révocable depuis le tableau de bord Jellyfin (Appareils).
- **Liste d'apps autorisées figée** : si Google change la clé de signature d'Android Auto, la navigation dans la bibliothèque s'arrêtera jusqu'à une mise à jour de Pulse (la lecture et les commandes continuent de fonctionner).
- **Fichiers audio téléchargés non chiffrés** (décision 0.8.0) : rangés dans l'espace privé de l'app, jamais sauvegardés ni transférés ; ils ne révèlent rien de plus que la liste des téléchargements, elle chiffrée. Les chiffrer imposerait de tout retélécharger et coûterait de la batterie à chaque écoute.
- **Installateur Windows non signé** : un certificat de signature de code est payant ; Windows affiche SmartScreen à la première installation. Les installateurs viennent uniquement du PC ou de la CI du dépôt privé.
- **Jeton dans l'adresse de lecture (Windows) et des extraits (toutes plateformes)** : imposé par la balise audio du navigateur ; il peut apparaître dans les journaux du serveur Jellyfin (comme avec Jellyfin Web), jamais ailleurs.
- **Pas d'épinglage de certificat** : il casserait le renouvellement automatique Let's Encrypt. La validation par les autorités système est conservée.

## Bonnes pratiques côté serveur (recommandées)

- Caddy : TLS 1.2 minimum (par défaut), HSTS activé.
- Jellyfin : compte utilisateur dédié sans droits d'administration pour l'usage quotidien.
- Sur le téléphone : installer les versions `-Release`, signées avec ta clé.

## Signaler un problème

Projet privé : ouvrir une issue privée dans le dépôt, ou contacter directement le mainteneur.

## Dépôt et chaîne de construction

- Dépôt GitHub **privé**. `.gitignore` exclut les clés de signature (`*.keystore`, `*.jks`, `keystore.properties`), les fichiers `.env`, les APK et les outils locaux.
- La clé de signature de la version quotidienne n'est jamais envoyée sur GitHub : l'APK signé est construit uniquement sur le PC.
- Compilation GitHub avec des droits en lecture seule (`permissions: contents: read`) ; elle ne produit qu'un APK de test.
- Dependabot signale et propose les mises à jour de sécurité des dépendances npm, Gradle (Media3) et des actions GitHub.
- Installation des dépendances par `npm ci` : versions exactes du `package-lock.json`.
