# Historique des versions

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/). Les numéros suivent `MAJEUR.MINEUR.CORRECTIF`.

## [0.11.4] — pré-version en test

### Corrigé

- **Bandeau du récap annuel** (« Ton année … en musique ») : il gardait le dégradé fixe de la marque ; il suit maintenant la couleur d’accent, comme les bandeaux Récap et Mix.

## [0.11.3] — pré-version en test

Corrections issues de l’audit complet du code et des licences.

### Corrigé

- **Données chiffrées effacées après une erreur passagère** (Android) : si le coffre d’Android était momentanément illisible (cela arrive après certaines mises à jour du système), Pulse effaçait sa clé et en créait une nouvelle ; file, historique, index hors ligne et identité de synchronisation devenaient illisibles. Pulse n’efface plus que les données réellement détruites (restaurées d’une sauvegarde, clé invalidée) ; sinon il fonctionne en mémoire pour la session et réessaie au lancement suivant. Même règle pour la session du lecteur natif.
- **Historique d’écoute** : après une lecture ratée de la base, un mois entier pouvait être écrasé par la première écoute suivante. Un mois qui n’a pas pu être lu n’est plus jamais réécrit.
- **« Tous les artistes »** : doublons et rechargements en boucle depuis le retrait des artistes vides (0.10.0) ; la page suivante est maintenant demandée au bon rang.
- **Licences de la version Windows** : les 214 composants Rust embarqués (Tauri, keyring et leurs dépendances, sous MIT, Apache 2.0, MPL-2.0, BSD-3-Clause, Unicode-3.0, Zlib…) sont désormais déclarés dans Réglages › À propos › Licences, avec leurs mentions de copyright, l’adresse de leur code source et le texte complet de chaque licence. La liste est générée depuis `windows/Cargo.lock` (désormais dans le dépôt) et la compilation automatique échoue si elle n’est plus à jour.
- **Licences Android** : la compilation échoue désormais si une dépendance arrive avec une licence non prévue (plugin Licensee), pour que la liste ne se décale plus en silence. Les licences propres à Windows ne sont pas copiées dans l’APK.

### Modifié

- **Autonomie** : le décodage audio est confié à la puce audio dédiée quand le téléphone et le format le permettent (recommandation Android pour les longues écoutes écran éteint) ; sinon, lecture normale.
- **Sécurité Windows** : politique de contenu stricte (aucun script écrit dans la page n’est exécuté) ; l’adresse de développement `ws://localhost` est retirée de l’app livrée sur les deux plateformes.
- Code : une seule fonction pour les adresses de lecture Windows et des extraits ; avertissement du lint corrigé.

### Sécurité

- Audit dans `docs/SECURITY.md`. Nouveaux tests : coffre chiffré (relecture, coffre momentanément illisible) et historique (lecture ratée).

## [0.11.2] — pré-version en test

### Modifié

- **Playlists privées par défaut** : Jellyfin crée une playlist publique si on ne lui précise rien, elle apparaissait donc sur tous les comptes du serveur. Pulse crée maintenant les playlists en privé. Pour une playlist déjà créée (« Fav »), menu ⋯ › « Rendre privée ».
- **Ajouter des titres** : les titres déjà dans la playlist ne sont plus proposés, ni dans les listes ni dans la recherche. Ceux qu’on vient d’ajouter depuis la feuille restent affichés, cochés.
- **Bandeaux Récap et Mix** de l’accueil : ils suivent la couleur d’accent choisie au lieu du dégradé fixe de la marque.

### Corrigé

- **Lecteur à l’horizontale** : sur un téléphone tourné, la pochette occupe la hauteur à gauche et le titre, la barre de progression, les commandes et les boutons du bas sont à droite. Avant, la pochette prenait tout l’écran et passait sous les commandes.
- **Pochette décalée et penchée** dans le lecteur jusqu’au redémarrage : arrivait quand un geste de balayage était repris par le système (barre de notifications, geste de retour). Elle se remet en place ; même correction pour le glissement vers le bas qui ferme le lecteur.

### Sécurité

- Audit dans `docs/SECURITY.md` (playlists privées par défaut).

## [0.11.1] — pré-version en test

### Corrigé (autonomie)

- **La barre de progression du mini-lecteur faisait redessiner l’app en continu** : elle avançait en changeant sa largeur avec une transition d’une demi-seconde, relancée toutes les demi-secondes. Résultat : une mise en page et un dessin soixante fois par seconde dès qu’un titre jouait, flou de la barre du bas compris, même sous le mode voiture. Elle avance maintenant par transformation, sur la carte graphique. Mesuré dans un navigateur sur 10 s de lecture : 600 mises en page avant, 40 après ; temps de calcul divisé par plus de deux.
- **Mode voiture** : l’app restée dessous (mini-lecteur, barre du bas, lecteur plein écran) n’est plus dessinée du tout tant que le mode voiture est ouvert ; elle garde son état. La barre de progression du mode voiture avance aussi par transformation. Mesuré : 13 mises en page en 10 s au lieu de 600 ; temps de calcul divisé par trois.
- **Barres animées du titre en cours** : animées par transformation au lieu de leur hauteur.
- **Écran éteint ou Pulse en arrière-plan** : le lecteur envoie la position à l’app toutes les 5 s au lieu de deux fois par seconde (personne ne la regarde) ; retour à deux fois par seconde dès que Pulse est affiché. La lecture continue et le journal d’écoute restent justes.
- **Fondu enchaîné activé** : le réglage du volume passait dix fois par seconde pendant tout le titre ; il ne le fait plus que pendant les fondus, et une fois toutes les 2 s au plus entre les deux.
- **Sauvegarde de la file** : la position était réenregistrée toutes les 5 s, en réécrivant et rechiffrant toute la file (jusqu’à 1 000 titres) ; c’est maintenant toutes les 30 s, en plus de chaque changement de file et de chaque pause.

## [0.11.0] — pré-version en test

### Ajouté

- **Extraits dans « Ajouter des titres »** : toucher la pochette d’un titre lance un extrait de 30 s pris vers le tiers du morceau (ou depuis le début s’il dure moins d’une minute). La musique en cours se met en pause puis reprend à la fin de l’extrait, quand on le coupe ou qu’on ferme la feuille.

### Modifié

- **Recherche plus complète** : en cherchant un artiste (« KIK »), ses albums et ses titres les plus écoutés s’ajoutent aux résultats trouvés par nom. Les artistes invités (« Kik, Rubi ») sont aussi trouvés.
- **Recherche gardée en ouvrant un résultat** : ouvrir un album ou un artiste puis revenir garde la saisie ; passer par un autre onglet la vide.

### Corrigé

- Onglet Recherche : les genres sans aucun album (tags orphelins) n’apparaissent plus ; ils ouvraient une page vide.
- Recherche : les artistes sans aucun album ni titre sont retirés des résultats.

### Sécurité

- Audit dans `docs/SECURITY.md` (adresse des extraits).

## [0.10.0] — pré-version en test

### Ajouté

- **Ajouter des titres à une playlist, refait** : la feuille s’ouvre sur « Écoutés récemment » (ton historique, du plus récent au plus ancien, qui se charge au fil du défilement), avec « Suggestions », « Titres likés » et « Albums » à côté. Dans Albums, on ouvre un album et on ajoute ses titres un par un ou d’un coup (« Tout ajouter »). La recherche reste au-dessus.
- **Page d’un album** : bouton « Ajouter à une playlist » à côté du cœur et du téléchargement (tout l’album en un geste).
- **Playlists qu’on ne peut pas supprimer** (par exemple les fichiers `.m3u` du dossier de musique, gérés par le serveur) : menu ⋯ › « Masquer ». Elles disparaissent de la bibliothèque, de l’accueil et du choix de playlist ; « Réafficher les playlists masquées » en bas de la bibliothèque. Les playlists modifiables proposent désormais « Supprimer » directement depuis la bibliothèque.
- **Mode voiture, « Ne pas déranger »** (Android, réglage désactivé par défaut) : les notifications ne passent plus par-dessus le mode voiture. Pulse active le mode prioritaire d’Android à l’ouverture et rétablit le mode précédent à la fermeture, seulement s’il l’avait changé lui-même. Demande une fois l’accès « Ne pas déranger » dans les réglages d’Android.

### Modifié

- **Lecture continue** : elle ne démarre qu’une fois tout ce que tu as lancé terminé, dans les 15 dernières secondes du dernier titre. Si tu actives la répétition avant, seul l’album (ou le titre) boucle, rien n’est ajouté.
- **Choix des titres de la lecture continue** : mélange de deux mix Jellyfin (dernier titre et un autre titre lancé) et de tes titres likés proches (même genre ou même artiste), classés selon tes goûts (titres aimés, écoutes, artistes favoris) et la proximité avec ce que tu écoutais. Sans historique, c’est l’album ou le titre lancé qui sert de référence.
- **Mode voiture, assombrissement** : ce n’est plus un écran en plus. L’écran est simplement plus sombre ; un toucher sur un bouton fait l’action tout de suite et l’écran se rallume en même temps. La bulle « Touche l’écran pour rallumer » est retirée.
- **Changer d’onglet remet la page à zéro** : en revenant sur l’Accueil, la Bibliothèque ou les Réglages depuis un autre onglet, la page repart du haut, dans son état initial. La Recherche garde ta saisie et tes résultats ; revenir d’un album vers la page d’où on l’a ouvert garde toujours la position.

### Corrigé

- Mode voiture : plus de fondu inutile entre deux titres qui ont la même pochette.
- Artistes sans aucun album ni titre (restes de la base du serveur) : ils n’apparaissent plus dans la bibliothèque ni en mode voiture.
- Réglages et pages à simple titre : en défilant, la barre du haut avait la couleur des cartes et la carte du profil semblait passer à travers. La barre prend maintenant le fond de la page, avec un filet de séparation.

### Sécurité

- Audit dans `docs/SECURITY.md` (autorisation « Ne pas déranger », liste locale des playlists masquées). Vérifié dans les 4 thèmes et les 6 langues.

## [0.9.5] — pré-version en test

### Ajouté

- **Quick Connect depuis Pulse** : Réglages › Compte › « Autoriser un appareil », visible seulement si Quick Connect est activé sur le serveur. Code à 6 chiffres (chiffres seuls), avertissement « N’autorise que tes propres appareils », message clair si le code est faux ou expiré.
- **Mode voiture, assombrissement de nuit** : entre le coucher et le lever du soleil (calculés depuis le fuseau horaire du téléphone, sans localisation), après 10 s sans toucher, la fenêtre de Pulse passe à environ 10 % de luminosité avec un voile et la bulle « Touche l’écran pour rallumer ». L’écran reste allumé ; le premier toucher rallume sans déclencher de bouton. Aucun réglage du téléphone modifié, aucune autorisation.

### Modifié

- **Mode voiture et Android Auto** : tant qu’Android Auto affiche sur l’écran de la voiture, le mode voiture reste fermé sur le téléphone (et la pastille « revenir » est masquée) ; il se rouvre dès qu’il ne reste que le Bluetooth.

### Corrigé

- Réglages et autres pages à simple titre : la barre du haut restait transparente, le contenu défilait dessous et se superposait au bouton retour. Elle devient opaque dès que le titre passe dessous.
- Thème clair : les messages d’erreur (rouge) manquaient de contraste ; rouge plus foncé (≥ 4,5:1), inchangé dans les zones sombres.

### Sécurité

- Audit dans `docs/SECURITY.md` (autorisation Quick Connect, luminosité, détection d’Android Auto). Vérifié dans les 4 thèmes et les 6 langues.

## [0.9.4] — pré-version en test

### Ajouté

- **Lecture d'avance** (réglage, activé par défaut) : contre les petites coupures de réseau. Sur Android, le lecteur garde en mémoire jusqu'à 12 minutes au-delà de la position (la fin du titre en cours et, en général, les 1 à 2 suivants), dans la qualité en cours, transcodage compris ; option « Wi-Fi uniquement ». Sur Windows, le titre suivant est gardé en mémoire. Rien n'est écrit sur le stockage.

### Modifié

- **Réglages regroupés en 8 catégories** : Lecture, Qualité et réseau, Téléchargements (Android), Apparence et langue, Appareils, Récap et historique, Compte et stockage, À propos. Chaque catégorie résume l'essentiel ; aucun réglage retiré. Sur Windows : catégories à gauche, détail à droite. Vérifié dans les 4 thèmes et les 6 langues.

### Corrigé

- Thème clair : le bouton retour des pages de réglages restait blanc sur fond clair.

## [0.9.3] — pré-version en test

### Modifié

- **Synchronisation du profil sur le serveur** : plus d'autorisation d'appareil à appareil ni de bandeau « Récupère ton profil ». Tout appareil connecté au compte Jellyfin rejoint le profil automatiquement ; changements relus toutes les 15 s quand Pulse est affiché (2 min en arrière-plan), envoyés 2 s après une modification. Le profil n'est plus chiffré de bout en bout (choix assumé, comme Spotify ou Deezer) : il reste dans ton compte, en HTTPS. Code de secours, « Recréer le profil » et notification de demande d'appareil supprimés.
- **Likés en temps réel** : un titre, un album ou un artiste aimé (ou plus aimé) sur un autre appareil ou dans Jellyfin Web apparaît en une à deux secondes, sur le téléphone comme sur le PC (connexion temps réel de Jellyfin), et tout est relu au retour au premier plan.
- **Windows, plein écran comme Spotify** : la barre de titre de Windows est remplacée par celle de Pulse (logo, précédent / suivant, Accueil, recherche avec Ctrl K, compte, réduire / agrandir / fermer ; on déplace la fenêtre par cette barre, double-clic pour agrandir). La barre de lecture garde sa forme quand rien ne joue (« Rien en lecture », commandes grisées). En fenêtre étroite, une fine barre garde le logo et les boutons de la fenêtre.
- **Windows, colonne de gauche** : même contenu que la Bibliothèque (Titres likés, playlists, albums et artistes aimés), épinglés en premier ; les filtres Playlists / Albums / Artistes se désactivent d'un second clic.

### Corrigé

- **Windows : pas de son, télécommande bloquée sur « Connexion au serveur… »** avec les serveurs Jellyfin récents qui refusent l'ancien paramètre `api_key` : Pulse envoie aussi `ApiKey`.
- **Windows** : un fichier d'origine illisible est relancé automatiquement en MP3 ; une erreur de lecture s'affiche au lieu d'un silence.

### Sécurité

- Profil lisible par l'administrateur du serveur Jellyfin ; télécommande toujours authentifiée. Fenêtre Windows : seules les actions réduire, agrandir, fermer et déplacer sont ajoutées. Audit dans `docs/SECURITY.md`.

## [0.9.2] — pré-version en test (Android)

### Ajouté

- **Gestion des playlists** : menu ⋯ en haut à droite d'une playlist. Ajouter des titres (recherche et suggestions tirées de la playlist), modifier (nom, ordre par glisser ou au clavier, retirer des titres, envoyé en une fois avec « Enregistrer »), lire ensuite, ajouter à la file, épingler, rendre publique ou privée, supprimer (avec confirmation). « Retirer de cette playlist » dans le menu d'un titre. Les actions qui modifient la playlist n'apparaissent que si le serveur l'autorise (propriétaire ou partage en écriture, Jellyfin 10.9+).
- **Mode voiture, pause** : petite icône discrète à maintenir 2 s pour quitter le mode (un simple appui n'affiche qu'une bulle d'aide). La pause ne change aucun réglage et prend fin à la déconnexion de l'appareil ; une pastille « voiture » sur l'Accueil permet d'y revenir.

### Modifié

- **Mode voiture, bibliothèque** : même contenu que « Ma bibliothèque » (Titres likés, playlists, albums et artistes aimés), épinglés en premier, filtre Tout / Playlists / Albums / Artistes. Les artistes affichent « Artiste » au lieu de « 0 album ».
- **Mode voiture, thèmes** : toujours sombre, avec une couleur d'accent recalculée pour ce fond (lisible aussi en thème clair) ; mots longs coupés proprement (allemand).

### Corrigé

- **Mode voiture qui ne s'ouvrait ou ne se fermait pas à la connexion Bluetooth** : les annonces de connexion du module Bluetooth d'Android n'arrivaient pas à Pulse sur les versions récentes. Pulse revérifie aussi la connexion toutes les 20 s tant qu'il est affiché.

### Sécurité

- Gestion des playlists : écritures uniquement vers le serveur configuré, identifiants encodés dans les adresses, droits vérifiés par le serveur (Pulse masque seulement les actions refusées). Récepteur Bluetooth : diffusions protégées du système uniquement. Audit dans `docs/SECURITY.md`.

## [0.9.1] — pré-version en test

### Modifié

- **Mode voiture** :
  - l'écran reste allumé tant que le mode est affiché ; une pastille rappelle l'appareil connecté ;
  - bouton « Je n'aime pas » (même effet que dans le lecteur : titre exclu, ou masqué dans un album ou une playlist, puis titre suivant) ;
  - navigation du mode normal adaptée à la voiture : onglets Lecteur, Accueil et Bibliothèque, en bas en portrait et à gauche en paysage ; Accueil avec 4 grandes tuiles et « Écoutés récemment » ; Bibliothèque avec Playlists, Albums et Artistes ;
  - plus de bouton pour quitter : le mode reste ouvert tant que l'appareil est connecté et se ferme à sa déconnexion. Retour ramène au lecteur.
- **Écoutes comptées seulement si le titre est vraiment écouté** : la moitié du titre ou 4 minutes, et au moins 30 s de lecture réelle (les sauts dans le titre ne comptent pas). Vaut pour le récap, l'historique, « Écoutés récemment », les plus écoutés et le nombre d'écoutes dans Jellyfin. Avant le seuil, Pulse signale le titre en cours à Jellyfin sans sa position ; un titre passé avant le seuil n'est ni compté ni marqué comme écouté. La télécommande estime alors la position du PC.
- **Mix aléatoire plus rapide** : le prochain mix est préparé en arrière-plan une fois l'Accueil chargé (et en mode voiture), il démarre donc sans attendre le serveur ; les titres « je n'aime pas » ou exclus entre-temps sont retirés au lancement. Le profil de goûts est demandé en même temps que les titres, avec des réponses allégées (sans images ni détails de flux).

### Sécurité

- Mode voiture, écoutes comptées et mix préparé : aucune nouvelle requête, aucune nouvelle donnée enregistrée, aucune permission Android ajoutée. Audit dans `docs/SECURITY.md`.

## [0.9.0] — pré-version en test

### Ajouté

- **Pulse pour Windows** (Tauri 2) : même interface et mêmes thèmes qu'Android, installateur `.exe` par utilisateur (~1,3 Mo, sans droits administrateur), construit par `build-windows.cmd` dans le dossier `Pulse Win`.
- **Disposition bureau** (fenêtre de 900 px et plus) : bibliothèque dans une colonne à gauche, barre de lecture en bas avec volume, file d'attente ou paroles dans un panneau à droite, lecteur agrandi avec les paroles à côté de la pochette, menus en fenêtres centrées. Fenêtre plus étroite : disposition du téléphone.
- **Microsoft Store** : la CI produit aussi un paquet MSIX ; le Store le signe gratuitement, ce qui permet d'installer Pulse avec Smart App Control activé, avec mises à jour automatiques.
- **Windows** : touches multimédia et panneau de lecture de Windows, raccourcis (Espace, Ctrl+K, Échap, Alt+←), lecture signalée à Jellyfin (titres « en cours », nombre d'écoutes), secrets dans le Gestionnaire d'identification Windows.

- **Synchronisation du profil, chiffrée de bout en bout** (Réglages › Synchronisation, activée par défaut) : réglages de lecture (lecture continue, normalisation, fondu, fin du titre avant la mise en veille, récap proposé), titres masqués et exclus, épingles de la bibliothèque et historique d'écoute (le récap compte les écoutes de tous les appareils). Le thème, la langue, la qualité et le volume restent propres à chaque appareil. Stockage dans les préférences Jellyfin du compte (`/DisplayPreferences`), **sans extension serveur** ; le serveur ne voit que des données chiffrées (AES-256-GCM) et compressées.
  - Premier appareil : profil créé automatiquement, sans écran.
  - Nouvel appareil : il fonctionne tout de suite avec ses données ; un bandeau fermable sur l'Accueil affiche un code à 6 chiffres. Sur un appareil déjà connecté, une fenêtre présente l'appareil (nom, système, version de Pulse), indique s'il est connu des sessions Jellyfin du compte et affiche le même code ; « Autoriser » ou « Refuser » (refuser est mis en avant si l'appareil est inconnu).
  - Code de secours facultatif (24 caractères) pour récupérer le profil sans autre appareil ; liste des appareils avec « Retirer » ; « Recréer le profil » (nouvelle clé) dans les réglages seulement.
  - Android : notification quand un appareil demande à rejoindre le profil, même Pulse fermé (Réglages › Synchronisation › « Prévenir des nouveaux appareils », activée par défaut). Vérification locale toutes les 30 minutes environ, seulement avec du réseau, sans service Google ; l'autorisation de notifier n'est demandée qu'en activant l'option.
  - Fusion par élément, le plus récent l'emporte ; changements visibles sur les autres appareils en une minute environ.

- **Télécommande** (du téléphone vers le PC, entre appareils Pulse) : dans le lecteur du téléphone, « Écouter sur » liste tes PC Pulse ; en choisir un y transfère la lecture (même titre, même position, même file, jusqu'à 200 titres) et le téléphone devient la télécommande : lecture, pause, titre précédent ou suivant, position, volume du PC. « Ce téléphone » ramène la musique là où le PC en est. Sur le PC, rien n'est actif sans accord : une fenêtre explique ce que cela permet et les risques (profil partagé), puis l'option reste dans Réglages › Télécommande ; une pastille indique quel appareil a piloté la lecture. Passe par Jellyfin, sans extension serveur ; nécessite la synchronisation du profil sur les deux appareils.

- Barre de navigation du bas : fond flouté et presque opaque, le contenu ne passe plus lisiblement sous les icônes (Accueil, Rechercher…) ni sous le mini-lecteur.

### Sécurité

- Télécommande : commandes chiffrées et authentifiées (AES-256-GCM, clé dérivée de la clé du profil par HKDF), liées au profil et au PC visé, datées (± 60 s) et à usage unique ; un compte Jellyfin seul ne permet pas de piloter le PC. Les commandes de lecture standard de Jellyfin sont ignorées. Audit dans `docs/SECURITY.md`.
- Synchronisation : clé de profil par appareil (ECDH P-256 → HKDF → AES-GCM), code de vérification avec engagement préalable (le serveur ne peut ni le choisir ni le chercher), code de secours protégé par PBKDF2 (600 000 itérations, valeur imposée), données liées au profil et à l'appareil, contenu reçu filtré et limité en taille. Audit dans `docs/SECURITY.md`.
- Coquille Windows réduite à quatre commandes (le coffre et le nom de l'ordinateur), sans accès aux fichiers ni au shell ; adresses de lecture sans redirection. Audit dans `docs/SECURITY.md`.

## [0.8.0] — 2026-12-05

### Ajouté

- **`build-apk.cmd -Dependencies`** : écrit dans `deps.txt` la liste exacte des bibliothèques embarquées dans l'APK, pour vérifier les licences (le script choisit lui-même le bon Java).
- **Licences complètes** : Réglages › Licences donne accès aux textes intégraux MIT et Apache 2.0 et aux mentions de copyright de chaque composant. Liste vérifiée dans l'APK : ajout de Kotlin, kotlinx.coroutines, kotlinx.atomicfu, JetBrains annotations et Apache Cordova (inclus dans Capacitor), sous Apache 2.0 (`public/licenses/THIRD-PARTY-NOTICES.txt`, livré dans l'app, lu sans réseau).
- **Quatre nouvelles langues** : espagnol (Espagne), allemand, portugais (Portugal) et italien, en plus du français et de l'anglais. Tutoiement comme en français, termes courants des applications de musique. Un fichier complet par langue (`src/i18n/locales/`) : un texte manquant est une erreur de typage ; les tests vérifient les variables `{…}` et les pluriels. Langue du téléphone détectée automatiquement ; textes natifs (widgets, notifications de téléchargement, Android Auto) traduits aussi. Notes de version : anglais à défaut de traduction.
- **Fondu entre les titres** (Réglages › Lecture, désactivé par défaut ; 3, 5, 8 ou 12 s) : le volume baisse sur la fin d'un titre et remonte au début du suivant (`Fader`, côté natif, aussi écran éteint et depuis Android Auto). Pas de chevauchement (un seul lecteur) ; jamais entre deux titres consécutifs d'un même album, en répétition d'un titre ni en fin de file ; combiné avec la normalisation du volume.
- **Récap proposé à l'ouverture** : réglage « Afficher le récap » (Réglages › Stockage) : **Chaque année** (par défaut) — à la première ouverture entre le 31 décembre et le 7 janvier, avec un bandeau aux couleurs de Pulse sur l'Accueil pendant cette semaine ; **Chaque mois** — le mois précédent à la première ouverture du mois (l'année en janvier) ; ou **Désactivé**. Une seule fois par période, seulement à partir de 10 écoutes, jamais par-dessus une autre fenêtre. Les récaps passés restent consultables dans la page Récap.
- **Récap du mois et de l'année** (Accueil › Ton récap, ou `#/recap/AAAA-MM` / `#/recap/AAAA`) : minutes écoutées, titres et artistes différents, jour préféré, titres, artistes, albums les plus écoutés et genres ; « Écouter mes titres du mois / de l'année ». D'après un **journal d'écoute** tenu par Pulse (`state/journal.ts`) : une écoute compte à partir de 30 secondes réellement écoutées ; un enregistrement chiffré par mois et par compte dans IndexedDB, sous un nom opaque ; titres exclus de mes goûts ignorés ; écrit au passage en arrière-plan ; « Effacer l'historique d'écoute » dans Réglages › Stockage. Calcul testé (`core/recap.ts`). Les écoutes lancées depuis Android Auto alors que l'écran de Pulse n'a jamais été ouvert ne sont pas comptées.
- **J'aime / Je n'aime pas / Masquer / Exclure** (inspiré de Spotify) :
  - « Je n'aime pas ce titre » : note Jellyfin `Likes = false` (`/UserItems/{id}/Rating`, repli sur l'ancienne adresse), donc la même sur tous les appareils ; le titre n'est plus jamais proposé (mix, radios, lecture continue, accueil) et son cœur est retiré ; aimer un titre efface son « je n'aime pas ».
  - « Masquer dans cet album / cette playlist » : grisé, barré et sauté seulement là (coffre chiffré, sur ce téléphone).
  - « Exclure de mes goûts » : le titre ne compte plus dans les suggestions ni le récap (coffre chiffré).
  - Lecteur : ✕ à gauche du cœur (masquer dans l'album ou la playlist en cours, sinon « je n'aime pas »), puis titre suivant. Menu ⋯ : les trois actions, après les actions existantes.
- **Suggestions selon tes goûts** (`core/taste.ts`, testé) : profil calculé sur le téléphone à partir des titres aimés, « je n'aime pas » et les plus écoutés (données du serveur) ; un titre aimé fait monter son album et ses genres, un « je n'aime pas » les fait un peu descendre (jamais l'artiste entier) ; part de hasard et pas plus de deux titres d'un même album à la suite. Appliqué au mix aléatoire, aux radios de titre, à la lecture continue, aux découvertes de l'accueil et au mode voiture.
- **Mode voiture** : s'ouvre quand un appareil Bluetooth déclaré dans Réglages › Mode voiture › Appareils de la voiture se connecte, se ferme à sa déconnexion (la croix le ferme jusqu'à la prochaine connexion). Gros boutons, textes lisibles, toujours sombre ; disposition selon la place laissée : plein écran, paysage, moitié d'écran, petite fenêtre. « Parcourir » : Reprendre, Titres likés, Mix aléatoire, Radio, Playlists, Téléchargés. Module natif `PulseCarPlugin` : autorisation « Appareils à proximité » (BLUETOOTH_CONNECT) demandée seulement depuis ce réglage ; appareils appairés lus, aucune recherche ni localisation.
- **Lecture continue** (Réglages › Lecture, activée par défaut) : quand le dernier titre de la file démarre, jusqu'à 20 titres similaires sont ajoutés derrière (mix instantané Jellyfin à partir de ce titre), sans doublon avec la file. Seulement en ligne et sans répétition ; rien n'est ajouté si la file a changé entre-temps.

### Corrigé

- Lecteur : le nom de l'album n'est plus répété en bas quand il est déjà affiché en haut (lecture d'un album) ; il reste affiché pour une playlist ou un mix.
- Feuilles (Nouveautés, menus…) : la poignée grise ferme la feuille d'un toucher, ou en la tirant vers le bas.
- Licences : liste complétée (modules Media3 et AndroidX utilisés, dépendances de Guava : JSpecify, Error Prone, J2ObjC, Checker Framework).
- Lecteur : rangée du bas réorganisée, minuterie à gauche, paroles et file d'attente regroupées à droite.

### Sécurité

- **Données personnelles chiffrées** (`src/platform/vault.ts`) : adresse du serveur, file de lecture, bibliothèque hors ligne de chaque compte, pages ouvertes et épingles. Clé aléatoire de 64 octets (AES-256-GCM + HMAC-SHA-256) rangée dans le coffre natif (Android Keystore). Noms de stockage dérivés par HMAC : ni l'hôte ni le compte n'apparaissent. Lecture synchrone depuis une copie en mémoire déchiffrée au démarrage ; écriture chiffrée juste après.
- **Pochettes et paroles hors ligne chiffrées** de la même façon, avec des clés de rangement opaques.
- Migration automatique au premier lancement : les valeurs en clair des versions 0.7.x sont chiffrées puis effacées.
- Les détails des titres (titre, artiste…) ne sont plus copiés dans l'index natif des téléchargements, qui n'est pas chiffré.
- **Adresses neutres dans l'index natif des téléchargements** : `pulse-dl:/Audio/…`, sans hôte, identifiant d'utilisateur ni d'appareil ; l'adresse réelle est reconstruite au téléchargement (et pour Android Auto) avec la session en cours.
- **Titres orphelins récupérés** : si le coffre est perdu, les fichiers encore sur le téléphone sont rendus au compte connecté au démarrage (« N titres téléchargés retrouvés ») ; ceux que le serveur ne connaît plus sont supprimés.
- Fichiers audio laissés non chiffrés (risque accepté, voir `docs/SECURITY.md`).
- Langue transmise au côté natif vérifiée avant d'être enregistrée (sinon « auto »).
- Réglages purs (thème, qualité, langue…) volontairement non chiffrés : ils ne disent rien de l'utilisateur et sont lus instantanément.

## [0.7.4] — 2026-12-04

### Ajouté

- **Minuterie : laisser finir le titre** (Réglages › Lecture, activé par défaut). Délai écoulé pendant un morceau : `setPauseAtEndOfMediaItems` au lieu d'une pause immédiate ; attente plafonnée à 10 min. Même comportement dans le lecteur web.

### Corrigé

- **Bouton Retour** : depuis Recherche, Bibliothèque ou Réglages, retour direct à l'Accueil ; passer d'un onglet à l'autre remplace la page au lieu de l'empiler ; une page de détail revient à la page précédente (ou à l'Accueil si l'app a été ouverte dessus) ; lecteur, file et paroles se ferment dans l'ordre ; sur l'Accueil, l'app passe en arrière-plan (la musique continue).
- **Réglages** : section à part, aucun onglet de la barre n'est surligné (Apparence et Licences en font partie). La flèche en haut à gauche ramène au dernier onglet visité (Accueil, Recherche ou Bibliothèque) ; le bouton Retour d'Android ramène à l'Accueil.
- **Paroles et file d'attente** : animation de fermeture (0,28 s, même courbe que le lecteur plein écran) au lieu d'une disparition immédiate.

### Sécurité

- Réglages relus avec vérification : chaque valeur doit avoir le type de sa valeur par défaut (et, pour les choix fixes, une valeur permise) ; sinon valeur par défaut. Clés inconnues ignorées.

## [0.7.3] — 2026-12-04

### Ajouté

- **Pochettes et paroles hors ligne** : à chaque téléchargement, la pochette (une par album, 600 px) et les paroles sont gardées dans la base locale de l'app (IndexedDB) ; `Cover` et les paroles s'en servent quand le réseau manque. Option _Pochettes et paroles_ (activée par défaut) dans Réglages › Téléchargements ; leur place est comptée dans l'espace utilisé ; elles sont supprimées avec les titres.

### Corrigé

- **Suppression des téléchargements sans réseau** : Media3 appliquait les conditions réseau aussi aux suppressions (fichiers gardés jusqu'au retour du Wi-Fi, second « Supprimer » nécessaire). Les téléchargements en cours sont mis en pause (motif d'arrêt), les conditions levées le temps des suppressions, puis tout est rétabli ; un motif laissé par une app fermée en cours de route est effacé au démarrage.
- « En attente du Wi-Fi » n'apparaît plus que s'il reste des téléchargements à faire.
- Recherche : la croix ✕ efface sans fermer le clavier ; le champ garde le focus.
- Clavier ouvert : mini-lecteur et barre d'onglets masqués (`html[data-keyboard]`).
- Genres : étiquettes sans lettre (« 0 », « - ») retirées ; variantes de casse, d'accents ou de ponctuation regroupées en une tuile (identifiants réunis dans `GenreIds`).
- Barre d'onglets : une page d'album, d'artiste ou de playlist garde l'onglet d'où elle a été ouverte.

## [0.7.2] — 2026-12-03

### Ajouté

- File d'attente : section « Déjà écoutés » au-dessus du titre en cours, en grisé, avec leur nombre. Un toucher relance le titre à cet endroit de la file. À l'ouverture, la liste se place sur le titre en cours en laissant voir le dernier titre écouté juste au-dessus, pour remonter d'un geste.

### Modifié

- Toucher un titre de la file (déjà écouté ou à suivre) garde l'état de lecture : en pause, le titre est seulement chargé ; en lecture, il démarre (`skipTo` natif : option `play`).

## [0.7.1] — 2026-12-02

### Modifié

- **File d'attente façon Deezer** : poignée ≡ pour déplacer un titre au doigt (les autres titres s'écartent, la liste défile seule près des bords, retour haptique), glisser vers la gauche pour retirer. Au clavier, sur la poignée : flèches pour déplacer, Suppr pour retirer. Remplace les boutons ▲ ▼ ✕.
- Thème Clair : tuiles de genre en couleurs pastel avec texte Bleu Nuit (au lieu de dégradés sombres).

### Corrigé

- Rangées horizontales (Accueil, Lancer la lecture, puces) : après un défilement, le premier élément ne se colle plus contre le bord de l'écran ; il garde la marge de la page (`scroll-padding-inline`).

## [0.7.0] — 2026-12-02

### Ajouté

- **Thème Clair** selon la charte (fond nacré teinté Prune, texte Bleu Nuit, accents Corail · Pêche · Framboise) ; le lecteur reste une « île » sombre teintée par la pochette. Accents ajustés automatiquement pour garder un contraste ≥ 4,5:1 (assombris sur fond clair, éclaircis sur fond sombre).
- **Thème Automatique** : Clair ou Nuit selon le mode du téléphone, mis à jour en direct (`PulseSystemPlugin`, événement de changement de configuration, relecture au retour dans l'app).
- **Accent « Fond d'écran »** (Material You, Android 12+) : palette `system_accent1` du téléphone, ton clair pour les thèmes sombres et ton soutenu pour le thème clair.
- Barres système (heure, batterie, navigation) et fond de fenêtre assortis au thème (`SystemBars` de Capacitor).
- **Nouveau logo vectoriel** (1,7 Ko au lieu de 25 Mo) : icône adaptative, icône monochrome One UI avec croisements lisibles, écran de démarrage, connexion, Nouveautés. Variante du ruban éclaircie pour les fonds sombres. Sources et script de génération dans `assets/brand/` (`render.py`).
- **Widgets clair / sombre** selon le mode du téléphone (`values-night`).
- **Téléchargements séparés par compte** (utilisateur + serveur) ; un fichier partagé par deux comptes n'est supprimé que lorsque plus aucun ne l'utilise. Les téléchargements existants sont rattachés au compte connecté.

### Technique

- Jetons `--ink`, `--search-*`, `--toast-*` : plus aucun voile blanc codé en dur dans l'interface.
- `@capacitor/status-bar` n'est plus appelé (remplacé par `SystemBars`).

## [0.6.1] — 2026-12-02

Audit de sécurité de la 0.6.0 (détail dans `docs/SECURITY.md`).

### Sécurité

- **Applications autorisées vérifiées par signature** (`CallerValidator`) : la navigation dans la bibliothèque (Android Auto, Assistant, Wear OS) n'est plus accordée sur le seul nom du paquet, mais sur le certificat SHA-256 de l'app, le fait que ce nom appartienne bien à l'app appelante, ou la permission système `MEDIA_CONTENT_CONTROL`.
- **Commandes limitées pour les autres apps** : lecture, pause, suivant, position restent possibles ; changer la file ou le titre en cours est refusé (`onConnect`).
- **Taille des réponses plafonnée** côté natif : 8 Mo pour le JSON du serveur, 6 Mo pour une pochette de widget, décodée à taille réduite.
- Pochettes transmises à la session média uniquement en HTTPS.
- Compilation GitHub : actions épinglées par empreinte de commit, `npm audit` (failles élevées des dépendances de l'app), contrôle automatique des composants exportés du manifeste final (`scripts/audit-manifest.mjs`).

## [0.6.0] — 2026-12-02

### Ajouté

- **Paroles synchronisées** (Jellyfin 10.9+) : vue plein écran depuis le lecteur, ligne en cours mise en avant et suivie automatiquement, toucher une ligne pour y aller ; paroles non synchronisées affichées en texte simple ; indicateur de disponibilité sur le bouton.
- **Trois widgets pour l'écran d'accueil** : lecteur compact 4×1 ; lecteur et albums 4×2 (les 5 derniers albums écoutés, lancés d'un toucher même si rien ne joue) ; pochette 2×2 avec lecture / pause.
- **Android Auto** : bibliothèque Récents · Albums · Playlists · Titres likés, recherche, commande vocale « Joue … sur Pulse » ; toucher un titre lance son album ou sa playlist. Fonctionne même si l'app n'a pas été ouverte (session native chiffrée).
- **Quick Connect** : connexion sans mot de passe, en validant un code à 6 chiffres depuis un appareil déjà connecté à Jellyfin (bouton proposé seulement si le serveur l'autorise).
- **Anglais** : toute l'interface, le widget et Android Auto ; réglage Langue (langue du téléphone par défaut, Français, English).
- **Nouveautés** : pop-up une seule fois après chaque mise à jour, et Réglages › À propos › Nouveautés.

### Corrigé

- « Renouveler » (Lancer la lecture) ne remélange plus que sa section ; la page entière reste actualisable en tirant vers le bas.
- Effet ressort aussi sur les rangées horizontales (albums, artistes, Lancer la lecture), aux deux extrémités.

### Technique

- Textes de l'interface centralisés dans `src/i18n/messages.ts` (français et anglais côte à côte, traduction manquante = erreur de typage).
- Service de lecture passé en `MediaLibraryService` (Media3) ; nouvelles classes natives `AutoLibrary`, `JellyfinApi`, `NativeSession`, `SecureBox`, `WidgetHub` + `PulseWidget` / `PulseWidgetLarge` / `PulseWidgetSquare`, `Lang`.
- Textes natifs en anglais par défaut (`values/`) et en français (`values-fr/`).

## [0.5.1] — 2026-12-01

### Ajouté

- Quota de stockage des téléchargements (1 à 100 Go ou illimité) : estimation de la taille avant chaque téléchargement, jauge relative au quota, avertissement en cas de dépassement.
- Adresse du serveur pré-remplie avec `https://` à la connexion (adresse collée en entier gérée sans doublon).
- Une petite surprise bien cachée.
- Dépôt GitHub : compilation automatique (vérifications + APK de test), mises à jour de dépendances proposées chaque semaine, historique des versions.

### Corrigé

- File d'attente : le curseur de la barre de progression restait visible et utilisable par-dessus.
- Défilement plus fluide : l'effet ressort de fin de liste déplace la liste au lieu de l'étirer (plus de texte déformé ni de redessin complet à chaque image), sans double mouvement quand on revient en arrière, et reste contenu dans les panneaux.
- Barre du haut des pages album / artiste / playlist mise à jour sans recalcul de la page pendant le défilement.
- Déplacer la tête de lecture ramenait au début du titre (position mal transmise au lecteur Android). Même correction pour la reprise de la dernière écoute au démarrage.
- Icônes colorées géantes (aperçu de l'écran Apparence, épingles de la bibliothèque) à cause d'un ancien style.
- Tirer pour actualiser se déclenchait trop facilement : geste plus long, seulement si la liste est déjà immobile en haut.
- Fin de l'actualisation saccadée : la liste se relâche tout de suite, l'indicateur disparaît en fondu.

### Technique

- Version de l'app lue dans `package.json` à la compilation (plus de numéro écrit en dur).
- Préparation du projet Android regroupée dans `scripts/prepare-android.mjs`, partagée par `build-apk.ps1` et la compilation GitHub.
- Code mis en forme avec Prettier sur l'ensemble du projet.

## [0.5.0] — 2026-12-01

### Ajouté

- Charte graphique et jetons de design (`src/ui/theme/tokens.css`).
- Écran Apparence : thèmes Nuit / OLED / Prune, 6 couleurs d'accent ou couleur libre (contraste garanti), taille du texte, style des coins, animations réduites.
- Écran Licences des composants open source.

### Sécurité

- Audit complet (voir `docs/SECURITY.md`) : verrouillage réseau de l'interface sur le serveur après connexion, sauvegardes cloud désactivées, certificats système uniquement, échappement des paramètres d'URL et des en-têtes, redirections refusées, règles de lint de sécurité.

### Technique

- Code réorganisé en couches `core` / `platform` / `state` / `ui` pour préparer d'autres plateformes.
- Outils : ESLint, Prettier, Vitest, TypeScript strict ; installation reproductible (`npm ci`).

## [0.4.0]

- Nouvelle identité : nom **Pulse**, logo, icônes et écran de démarrage, palette (Bleu Nuit, Rouge Corail, Orange Pêche, Framboise, Prune), identifiant `app.pulse.mobile`.

## [0.3.0]

- Avance rapide fiable (fichier d'origine ou HLS), affichage durée totale / temps restant, barre de progression fluide.
- Catégorie « Nouvelles sorties » par date de sortie, recommandations renouvelables.
- Défilement plus fluide, effet élastique en haut et en bas des listes.
- Réglages des téléchargements repensés.

## [0.2.0]

- Accueil et bibliothèque inspirés des grands services de streaming.
- Téléchargements hors ligne (Media3), reprise de la dernière écoute, réglages enrichis (qualité Wi-Fi / mobile, normalisation, minuterie de sommeil, égaliseur).

## [0.1.0]

- Première version Android : connexion HTTPS à Jellyfin, albums, artistes, playlists, lecture native en arrière-plan.
