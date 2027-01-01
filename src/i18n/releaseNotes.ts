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
    version: '0.11.4',
    date: '2027-01-01',
    fr: ['Le bandeau du récap annuel suit aussi ta couleur d’accent.'],
    en: ['The yearly recap banner now follows your accent color too.'],
    es: ['El banner del resumen anual también sigue tu color de acento.'],
    de: ['Das Banner des Jahresrückblicks folgt jetzt auch deiner Akzentfarbe.'],
    pt: ['A faixa do resumo anual também segue a tua cor de destaque.'],
    it: ['Anche il banner del riepilogo annuale segue il tuo colore d’accento.'],
  },
  {
    version: '0.11.3',
    date: '2027-01-01',
    fr: [
      'Tes données ne peuvent plus être effacées par une erreur passagère du téléphone, et l’historique d’écoute ne perd plus de mois.',
      'Plus de doublons dans « Tous les artistes ».',
      'Lecture plus économe écran éteint quand le téléphone le permet.',
      'Licences complètes, y compris pour la version Windows.',
    ],
    en: [
      'Your data can no longer be wiped by a temporary phone error, and listening history no longer loses months.',
      'No more duplicates in “All artists”.',
      'More efficient playback with the screen off when the phone supports it.',
      'Complete licenses, including for the Windows version.',
    ],
    es: [
      'Tus datos ya no pueden borrarse por un error pasajero del teléfono, y el historial ya no pierde meses.',
      'Sin duplicados en «Todos los artistas».',
      'Reproducción más eficiente con la pantalla apagada cuando el teléfono lo permite.',
      'Licencias completas, también para la versión de Windows.',
    ],
    de: [
      'Deine Daten können nicht mehr durch einen vorübergehenden Fehler des Handys gelöscht werden, und der Verlauf verliert keine Monate mehr.',
      'Keine Duplikate mehr in „Alle Künstler“.',
      'Sparsamere Wiedergabe bei ausgeschaltetem Bildschirm, wenn das Handy es unterstützt.',
      'Vollständige Lizenzen, auch für die Windows-Version.',
    ],
    pt: [
      'Os teus dados já não podem ser apagados por um erro passageiro do telemóvel, e o histórico já não perde meses.',
      'Sem duplicados em «Todos os artistas».',
      'Reprodução mais económica com o ecrã desligado quando o telemóvel o permite.',
      'Licenças completas, incluindo para a versão Windows.',
    ],
    it: [
      'I tuoi dati non possono più essere cancellati da un errore temporaneo del telefono, e la cronologia non perde più mesi.',
      'Niente più duplicati in «Tutti gli artisti».',
      'Riproduzione più efficiente a schermo spento quando il telefono lo supporta.',
      'Licenze complete, anche per la versione Windows.',
    ],
  },
  {
    version: '0.11.2',
    date: '2027-01-01',
    fr: [
      'Lecteur adapté au téléphone tourné à l’horizontale.',
      'Les nouvelles playlists sont privées : elles n’apparaissent plus sur les autres comptes.',
      'Ajouter des titres : ceux déjà dans la playlist ne sont plus proposés.',
      'Bandeaux Récap et Mix aux couleurs de ton accent ; pochette qui ne reste plus décalée.',
    ],
    en: [
      'Player adapted to a phone held sideways.',
      'New playlists are private: they no longer show up on other accounts.',
      'Add songs: songs already in the playlist are no longer suggested.',
      'Recap and Mix banners use your accent color; the cover no longer gets stuck off-center.',
    ],
    es: [
      'Reproductor adaptado al teléfono en horizontal.',
      'Las nuevas playlists son privadas: ya no aparecen en otras cuentas.',
      'Añadir canciones: las que ya están en la playlist ya no se proponen.',
      'Banners Resumen y Mix con tu color de acento; la portada ya no se queda descolocada.',
    ],
    de: [
      'Player für das quer gehaltene Handy angepasst.',
      'Neue Playlists sind privat: Sie erscheinen nicht mehr bei anderen Konten.',
      'Titel hinzufügen: Titel, die schon in der Playlist sind, werden nicht mehr vorgeschlagen.',
      'Rückblick- und Mix-Banner in deiner Akzentfarbe; das Cover bleibt nicht mehr verschoben.',
    ],
    pt: [
      'Leitor adaptado ao telemóvel na horizontal.',
      'As novas playlists são privadas: já não aparecem noutras contas.',
      'Adicionar faixas: as que já estão na playlist deixam de ser sugeridas.',
      'Faixas Resumo e Mix na tua cor de destaque; a capa já não fica desalinhada.',
    ],
    it: [
      'Lettore adattato al telefono in orizzontale.',
      'Le nuove playlist sono private: non compaiono più sugli altri account.',
      'Aggiungi brani: quelli già nella playlist non vengono più proposti.',
      'Banner Riepilogo e Mix nel tuo colore d’accento; la copertina non resta più spostata.',
    ],
  },
  {
    version: '0.11.1',
    date: '2026-12-25',
    fr: [
      'Autonomie nettement meilleure, surtout en mode voiture : l’app ne se redessine plus en continu pendant la lecture.',
    ],
    en: ['Much better battery life, especially in car mode: the app no longer redraws constantly during playback.'],
    es: [
      'Mucha mejor autonomía, sobre todo en modo coche: la app ya no se redibuja sin parar durante la reproducción.',
    ],
    de: [
      'Deutlich bessere Akkulaufzeit, vor allem im Automodus: Die App zeichnet sich bei der Wiedergabe nicht mehr ständig neu.',
    ],
    pt: ['Autonomia bem melhor, sobretudo no modo carro: a app já não se redesenha sem parar durante a reprodução.'],
    it: [
      'Autonomia molto migliore, soprattutto in modalità auto: l’app non si ridisegna più di continuo durante la riproduzione.',
    ],
  },
  {
    version: '0.11.0',
    date: '2026-12-18',
    fr: [
      'Ajouter des titres : touche une pochette pour écouter un extrait de 30 secondes.',
      'Recherche plus complète : les albums et titres d’un artiste apparaissent quand tu le cherches.',
      'Ouvrir un résultat de recherche puis revenir garde ta recherche.',
      'Plus de genres vides dans l’onglet Recherche.',
    ],
    en: [
      'Add songs: tap a cover to hear a 30-second preview.',
      'Fuller search: an artist’s albums and songs show up when you search for them.',
      'Opening a search result and coming back keeps your search.',
      'No more empty genres in the Search tab.',
    ],
    es: [
      'Añadir canciones: toca una portada para escuchar un fragmento de 30 segundos.',
      'Búsqueda más completa: los álbumes y canciones de un artista aparecen al buscarlo.',
      'Abrir un resultado de búsqueda y volver conserva tu búsqueda.',
      'Ya no hay géneros vacíos en la pestaña Buscar.',
    ],
    de: [
      'Titel hinzufügen: Tippe auf ein Cover für eine 30-Sekunden-Hörprobe.',
      'Vollständigere Suche: Alben und Titel eines Künstlers erscheinen, wenn du ihn suchst.',
      'Ein Suchergebnis öffnen und zurückkehren behält deine Suche.',
      'Keine leeren Genres mehr im Tab Suche.',
    ],
    pt: [
      'Adicionar faixas: toca numa capa para ouvir um excerto de 30 segundos.',
      'Pesquisa mais completa: os álbuns e faixas de um artista aparecem quando o pesquisas.',
      'Abrir um resultado da pesquisa e voltar mantém a tua pesquisa.',
      'Sem géneros vazios no separador Pesquisar.',
    ],
    it: [
      'Aggiungi brani: tocca una copertina per ascoltare un’anteprima di 30 secondi.',
      'Ricerca più completa: album e brani di un artista compaiono quando lo cerchi.',
      'Aprire un risultato di ricerca e tornare indietro mantiene la ricerca.',
      'Niente più generi vuoti nella scheda Cerca.',
    ],
  },
  {
    version: '0.10.0',
    date: '2026-12-18',
    fr: [
      'Ajouter des titres à une playlist : tes écoutes récentes d’abord, puis suggestions, titres likés et albums entiers.',
      'Les playlists du serveur qu’on ne peut pas supprimer peuvent être masquées.',
      'Mode voiture : écran assombri sans écran en plus, option « Ne pas déranger », pas de fondu quand la pochette ne change pas.',
      'La lecture continue attend la fin de tout ce que tu as lancé et suit mieux tes goûts.',
    ],
    en: [
      'Add songs to a playlist: your recent plays first, then suggestions, liked songs and whole albums.',
      'Server playlists that can’t be deleted can now be hidden.',
      'Car mode: dimming without an extra screen, a “Do not disturb” option, no fade when the cover stays the same.',
      'Autoplay waits until everything you started has ended, and follows your taste better.',
    ],
    es: [
      'Añadir canciones a una playlist: primero lo que escuchaste hace poco, luego sugerencias, canciones que te gustan y álbumes enteros.',
      'Las playlists del servidor que no se pueden borrar ahora se pueden ocultar.',
      'Modo coche: pantalla atenuada sin pantalla extra, opción «No molestar», sin fundido si la portada no cambia.',
      'La reproducción continua espera a que termine todo lo que lanzaste y sigue mejor tus gustos.',
    ],
    de: [
      'Titel zu einer Playlist hinzufügen: zuerst zuletzt Gehörtes, dann Vorschläge, gelikte Titel und ganze Alben.',
      'Server-Playlists, die sich nicht löschen lassen, können jetzt ausgeblendet werden.',
      'Automodus: Abdunkeln ohne zusätzlichen Bildschirm, Option „Nicht stören“, kein Überblenden bei gleichem Cover.',
      'Die automatische Wiedergabe wartet, bis alles Gestartete zu Ende ist, und folgt deinem Geschmack besser.',
    ],
    pt: [
      'Adicionar faixas a uma playlist: primeiro o que ouviste recentemente, depois sugestões, faixas curtidas e álbuns inteiros.',
      'As playlists do servidor que não podem ser apagadas podem agora ser ocultadas.',
      'Modo carro: ecrã escurecido sem ecrã extra, opção «Não incomodar», sem transição quando a capa não muda.',
      'A reprodução contínua espera pelo fim de tudo o que lançaste e segue melhor os teus gostos.',
    ],
    it: [
      'Aggiungere brani a una playlist: prima gli ascolti recenti, poi suggerimenti, brani piaciuti e album interi.',
      'Le playlist del server che non si possono eliminare ora si possono nascondere.',
      'Modalità auto: schermo attenuato senza schermata in più, opzione «Non disturbare», nessuna dissolvenza se la copertina non cambia.',
      'La riproduzione continua aspetta la fine di tutto ciò che hai avviato e segue meglio i tuoi gusti.',
    ],
  },
  {
    version: '0.9.5',
    date: '2026-12-12',
    fr: [
      'Quick Connect depuis l’app : autorise la connexion d’un autre appareil (TV, navigateur…) avec son code à 6 chiffres, dans Réglages › Compte.',
      'Mode voiture la nuit : après 10 secondes sans toucher, l’écran s’assombrit sans s’éteindre ; touche-le pour le rallumer.',
      'Avec Android Auto, le mode voiture reste fermé sur le téléphone ; il revient avec le Bluetooth seul.',
    ],
    en: [
      'Quick Connect from the app: approve another device (TV, browser…) with its 6-digit code, in Settings › Account.',
      'Car mode at night: after 10 seconds without a touch, the screen dims without turning off; tap it to brighten.',
      'With Android Auto, car mode stays closed on the phone; it comes back with Bluetooth alone.',
    ],
    es: [
      'Quick Connect desde la app: autoriza otro dispositivo (TV, navegador…) con su código de 6 cifras, en Ajustes › Cuenta.',
      'Modo coche de noche: tras 10 segundos sin tocarla, la pantalla se atenúa sin apagarse; tócala para iluminarla.',
      'Con Android Auto, el modo coche permanece cerrado en el teléfono; vuelve solo con Bluetooth.',
    ],
    de: [
      'Quick Connect in der App: Erlaube ein anderes Gerät (TV, Browser …) mit seinem 6-stelligen Code, unter Einstellungen › Konto.',
      'Automodus bei Nacht: Nach 10 Sekunden ohne Berührung wird der Bildschirm dunkler, ohne auszugehen; tippen zum Aufhellen.',
      'Mit Android Auto bleibt der Automodus auf dem Handy geschlossen; nur mit Bluetooth kommt er zurück.',
    ],
    pt: [
      'Quick Connect na app: autoriza outro dispositivo (TV, navegador…) com o código de 6 dígitos, em Definições › Conta.',
      'Modo carro à noite: após 10 segundos sem toque, o ecrã escurece sem se desligar; toca para o reacender.',
      'Com o Android Auto, o modo carro fica fechado no telemóvel; volta só com Bluetooth.',
    ],
    it: [
      'Quick Connect dall’app: autorizza un altro dispositivo (TV, browser…) con il suo codice a 6 cifre, in Impostazioni › Account.',
      'Modalità auto di notte: dopo 10 secondi senza tocchi lo schermo si scurisce senza spegnersi; toccalo per riaccenderlo.',
      'Con Android Auto la modalità auto resta chiusa sul telefono; torna con il solo Bluetooth.',
    ],
  },
  {
    version: '0.9.4',
    date: '2026-12-12',
    fr: [
      'Lecture d’avance : les prochains titres sont gardés en mémoire pour que la musique continue pendant une courte coupure de réseau (option « Wi-Fi uniquement » sur Android).',
      'Réglages rangés en 8 catégories (Lecture, Qualité et réseau, Apparence et langue, Appareils…), avec un résumé de chacune. Sur Windows : catégories à gauche, détail à droite.',
    ],
    en: [
      'Play ahead: the next songs are kept in memory so music keeps going through a short network drop (“Wi-Fi only” option on Android).',
      'Settings sorted into 8 categories (Playback, Quality and network, Appearance and language, Devices…), each with a summary. On Windows: categories on the left, details on the right.',
    ],
    es: [
      'Reproducción anticipada: las siguientes canciones se guardan en memoria para que la música siga durante un corte breve de red (opción «solo Wi-Fi» en Android).',
      'Ajustes ordenados en 8 categorías (Reproducción, Calidad y red, Apariencia e idioma, Dispositivos…), cada una con un resumen. En Windows: categorías a la izquierda y detalle a la derecha.',
    ],
    de: [
      'Vorausladen: Die nächsten Titel bleiben im Speicher, damit die Musik bei kurzen Netzaussetzern weiterläuft (Option „nur im WLAN“ unter Android).',
      'Einstellungen in 8 Kategorien sortiert (Wiedergabe, Qualität und Netzwerk, Darstellung und Sprache, Geräte …), jeweils mit Zusammenfassung. Unter Windows: Kategorien links, Details rechts.',
    ],
    pt: [
      'Reprodução antecipada: as próximas faixas ficam na memória para a música continuar durante uma falha curta de rede (opção «só Wi-Fi» no Android).',
      'Definições organizadas em 8 categorias (Reprodução, Qualidade e rede, Aparência e idioma, Dispositivos…), cada uma com um resumo. No Windows: categorias à esquerda, detalhe à direita.',
    ],
    it: [
      'Riproduzione anticipata: i brani successivi restano in memoria così la musica continua durante una breve interruzione di rete (opzione «solo Wi-Fi» su Android).',
      'Impostazioni divise in 8 categorie (Riproduzione, Qualità e rete, Aspetto e lingua, Dispositivi…), ognuna con un riepilogo. Su Windows: categorie a sinistra, dettagli a destra.',
    ],
  },
  {
    version: '0.9.3',
    date: '2026-12-11',
    fr: [
      'Pulse pour Windows en plein écran, comme Spotify : la barre du haut remplace celle de Windows (recherche, Accueil, boutons de la fenêtre), et la barre de lecture garde sa forme même quand rien ne joue.',
      'Ton profil se synchronise tout seul via ton serveur Jellyfin : plus d’autorisation à donner entre appareils. Les changements arrivent en une quinzaine de secondes, et les likes en temps réel.',
      'Windows : la musique joue de nouveau avec les serveurs Jellyfin récents, et la télécommande se connecte.',
      'Windows : la colonne de gauche montre aussi tes albums et artistes, épinglés en premier.',
    ],
    en: [
      'Pulse for Windows goes full screen, like Spotify: the top bar replaces the Windows one (search, Home, window buttons), and the player bar keeps its shape even when nothing is playing.',
      'Your profile now syncs on its own through your Jellyfin server: no more approving devices. Changes arrive within about fifteen seconds, and likes in real time.',
      'Windows: music plays again with recent Jellyfin servers, and the remote connects.',
      'Windows: the left column also shows your albums and artists, pinned ones first.',
    ],
    es: [
      'Pulse para Windows a pantalla completa, como Spotify: la barra superior sustituye a la de Windows (búsqueda, Inicio, botones de la ventana) y la barra de reproducción mantiene su forma aunque no suene nada.',
      'Tu perfil se sincroniza solo a través de tu servidor Jellyfin: ya no hay que autorizar dispositivos. Los cambios llegan en unos quince segundos y los «me gusta», en tiempo real.',
      'Windows: la música vuelve a sonar con los servidores Jellyfin recientes y el control remoto se conecta.',
      'Windows: la columna izquierda también muestra tus álbumes y artistas, con los fijados primero.',
    ],
    de: [
      'Pulse für Windows im Vollbild, wie Spotify: Die obere Leiste ersetzt die von Windows (Suche, Start, Fensterknöpfe), und die Wiedergabeleiste behält ihre Form, auch wenn nichts läuft.',
      'Dein Profil synchronisiert sich jetzt von selbst über deinen Jellyfin-Server: Geräte müssen nicht mehr bestätigt werden. Änderungen kommen in etwa fünfzehn Sekunden an, Likes sofort.',
      'Windows: Musik spielt wieder mit aktuellen Jellyfin-Servern, und die Fernbedienung verbindet sich.',
      'Windows: Die linke Spalte zeigt auch deine Alben und Künstler, Angeheftetes zuerst.',
    ],
    pt: [
      'Pulse para Windows em ecrã inteiro, como o Spotify: a barra de cima substitui a do Windows (pesquisa, Início, botões da janela) e a barra de reprodução mantém a forma mesmo sem nada a tocar.',
      'O teu perfil sincroniza-se sozinho através do teu servidor Jellyfin: já não é preciso autorizar dispositivos. As alterações chegam em cerca de quinze segundos e os gostos em tempo real.',
      'Windows: a música volta a tocar com os servidores Jellyfin recentes e o controlo remoto liga-se.',
      'Windows: a coluna da esquerda também mostra os teus álbuns e artistas, com os fixados primeiro.',
    ],
    it: [
      'Pulse per Windows a schermo intero, come Spotify: la barra in alto sostituisce quella di Windows (ricerca, Home, pulsanti della finestra) e la barra di riproduzione mantiene la sua forma anche quando non suona nulla.',
      'Il tuo profilo si sincronizza da solo tramite il tuo server Jellyfin: non serve più autorizzare i dispositivi. Le modifiche arrivano in circa quindici secondi, i «mi piace» in tempo reale.',
      'Windows: la musica torna a suonare con i server Jellyfin recenti e il telecomando si collega.',
      'Windows: la colonna di sinistra mostra anche album e artisti, con quelli fissati per primi.',
    ],
  },
  {
    version: '0.9.2',
    date: '2026-12-11',
    fr: [
      'Playlists : le menu ⋯ en haut à droite permet d’ajouter des titres, de renommer, de réordonner, de retirer des titres, de rendre la playlist publique ou privée, et de la supprimer.',
      'Mode voiture : il s’ouvre et se ferme de nouveau tout seul avec le Bluetooth de la voiture. Tu peux le mettre en pause en maintenant la petite icône en haut à droite, et y revenir depuis l’Accueil.',
      'Mode voiture : la bibliothèque montre tes titres likés, tes playlists, albums et artistes, avec les épinglés en premier.',
    ],
    en: [
      'Playlists: the ⋯ menu at the top right lets you add songs, rename, reorder, remove songs, make the playlist public or private, and delete it.',
      'Car mode: it opens and closes on its own with the car’s Bluetooth again. You can pause it by holding the small icon at the top right, and come back from Home.',
      'Car mode: the library shows your liked songs, playlists, albums and artists, with pinned ones first.',
    ],
    es: [
      'Playlists: el menú ⋯ arriba a la derecha permite añadir canciones, renombrar, reordenar, quitar canciones, hacer la playlist pública o privada y eliminarla.',
      'Modo coche: vuelve a abrirse y cerrarse solo con el Bluetooth del coche. Puedes pausarlo manteniendo pulsado el pequeño icono de arriba a la derecha y volver desde Inicio.',
      'Modo coche: la biblioteca muestra tus canciones que te gustan, playlists, álbumes y artistas, con los fijados primero.',
    ],
    de: [
      'Playlists: Über das Menü ⋯ oben rechts kannst du Titel hinzufügen, umbenennen, umsortieren, Titel entfernen, die Playlist öffentlich oder privat machen und sie löschen.',
      'Automodus: Er öffnet und schließt sich wieder von selbst mit dem Bluetooth des Autos. Du kannst ihn pausieren, indem du das kleine Symbol oben rechts gedrückt hältst, und über die Startseite zurückkehren.',
      'Automodus: Die Mediathek zeigt deine Lieblingstitel, Playlists, Alben und Künstler, Angeheftetes zuerst.',
    ],
    pt: [
      'Playlists: o menu ⋯ no canto superior direito permite adicionar faixas, mudar o nome, reordenar, remover faixas, tornar a playlist pública ou privada e eliminá-la.',
      'Modo carro: volta a abrir e fechar sozinho com o Bluetooth do carro. Podes pô-lo em pausa mantendo premido o pequeno ícone no canto superior direito e voltar a partir do Início.',
      'Modo carro: a biblioteca mostra as faixas de que gostas, playlists, álbuns e artistas, com os fixados primeiro.',
    ],
    it: [
      'Playlist: il menu ⋯ in alto a destra permette di aggiungere brani, rinominare, riordinare, rimuovere brani, rendere la playlist pubblica o privata ed eliminarla.',
      'Modalità auto: si apre e si chiude di nuovo da sola con il Bluetooth dell’auto. Puoi metterla in pausa tenendo premuta la piccola icona in alto a destra e tornarci dalla Home.',
      'Modalità auto: la libreria mostra i brani che ti piacciono, playlist, album e artisti, con quelli fissati per primi.',
    ],
  },
  {
    version: '0.9.1',
    date: '2026-12-11',
    fr: [
      'Mode voiture : l’écran reste allumé, un bouton « Je n’aime pas », et les onglets Lecteur, Accueil et Bibliothèque (en bas en portrait, à gauche en paysage). Il reste ouvert tant que la voiture est connectée.',
      'Une écoute ne compte plus dès le lancement : il faut écouter la moitié du titre ou 4 minutes (au moins 30 s). Le récap, l’historique et les plus écoutés sont plus justes.',
      'Le mix aléatoire démarre presque immédiatement : il est préparé à l’avance.',
    ],
    en: [
      'Car mode: the screen stays on, a “Dislike” button, and Player, Home and Library tabs (at the bottom in portrait, on the left in landscape). It stays open while the car is connected.',
      'A listen no longer counts as soon as a track starts: you need to hear half of it or 4 minutes (at least 30 s). Your recap, history and most played are more accurate.',
      'The random mix starts almost instantly: it is prepared in advance.',
    ],
    es: [
      'Modo coche: la pantalla se queda encendida, un botón «No me gusta» y las pestañas Reproductor, Inicio y Biblioteca (abajo en vertical, a la izquierda en horizontal). Sigue abierto mientras el coche esté conectado.',
      'Una escucha ya no cuenta nada más empezar: hay que escuchar la mitad de la canción o 4 minutos (al menos 30 s). Tu resumen, el historial y lo más escuchado son más precisos.',
      'El mix aleatorio empieza casi al instante: se prepara de antemano.',
    ],
    de: [
      'Automodus: Der Bildschirm bleibt an, es gibt eine „Gefällt mir nicht“-Taste und die Tabs Player, Start und Mediathek (unten im Hochformat, links im Querformat). Er bleibt offen, solange das Auto verbunden ist.',
      'Ein Titel zählt nicht mehr sofort beim Start als gehört: Du musst die Hälfte oder 4 Minuten hören (mindestens 30 s). Rückblick, Verlauf und meistgehörte Titel sind genauer.',
      'Der Zufallsmix startet fast sofort: Er wird im Voraus vorbereitet.',
    ],
    pt: [
      'Modo carro: o ecrã fica ligado, um botão «Não gosto» e os separadores Leitor, Início e Biblioteca (em baixo na vertical, à esquerda na horizontal). Fica aberto enquanto o carro estiver ligado.',
      'Uma audição já não conta logo ao início: é preciso ouvir metade da faixa ou 4 minutos (pelo menos 30 s). O resumo, o histórico e as mais ouvidas ficam mais exatos.',
      'O mix aleatório começa quase de imediato: é preparado com antecedência.',
    ],
    it: [
      'Modalità auto: lo schermo resta acceso, un pulsante «Non mi piace» e le schede Lettore, Home e Libreria (in basso in verticale, a sinistra in orizzontale). Resta aperta finché l’auto è collegata.',
      'Un ascolto non conta più appena parte il brano: bisogna ascoltarne metà o 4 minuti (almeno 30 s). Riepilogo, cronologia e più ascoltati sono più precisi.',
      'Il mix casuale parte quasi subito: viene preparato in anticipo.',
    ],
  },
  {
    version: '0.9.0',
    date: '2026-12-05',
    fr: [
      'Pulse pour Windows, sur le Microsoft Store : même interface et mêmes thèmes, avec une disposition pensée pour les grands écrans.',
      'Synchronisation de ton profil, chiffrée de bout en bout : réglages de lecture, goûts, épingles et historique d’écoute sur tous tes appareils Pulse. Un nouvel appareil s’autorise avec un code à 6 chiffres (Réglages › Synchronisation).',
      'Télécommande : dans le lecteur du téléphone, « Écouter sur » envoie la musique sur ton PC, et le téléphone la pilote.',
      'Android : une notification te prévient quand un appareil demande à rejoindre ton profil (désactivable).',
    ],
    en: [
      'Pulse for Windows, on the Microsoft Store: same look and themes, with a layout designed for big screens.',
      'End-to-end encrypted profile sync: playback settings, taste, pins and listening history on all your Pulse devices. A new device is allowed with a 6-digit code (Settings › Sync).',
      'Remote control: in the phone player, “Listen on” sends the music to your PC, and the phone controls it.',
      'Android: a notification tells you when a device asks to join your profile (can be turned off).',
    ],
    es: [
      'Pulse para Windows, en Microsoft Store: la misma interfaz y los mismos temas, con una disposición pensada para pantallas grandes.',
      'Sincronización del perfil con cifrado de extremo a extremo: ajustes de reproducción, gustos, fijados e historial de escucha en todos tus dispositivos Pulse. Un dispositivo nuevo se autoriza con un código de 6 cifras (Ajustes › Sincronización).',
      'Control remoto: en el reproductor del teléfono, «Escuchar en» envía la música a tu PC y el teléfono la controla.',
      'Android: una notificación te avisa cuando un dispositivo pide unirse a tu perfil (se puede desactivar).',
    ],
    de: [
      'Pulse für Windows im Microsoft Store: gleiche Oberfläche und Designs, mit einem Layout für große Bildschirme.',
      'Ende-zu-Ende-verschlüsselte Profilsynchronisierung: Wiedergabeeinstellungen, Geschmack, Anheftungen und Hörverlauf auf all deinen Pulse-Geräten. Ein neues Gerät wird mit einem 6-stelligen Code erlaubt (Einstellungen › Synchronisierung).',
      'Fernbedienung: Im Player des Telefons schickt „Hören auf“ die Musik an deinen PC, und das Telefon steuert sie.',
      'Android: Eine Benachrichtigung meldet, wenn ein Gerät deinem Profil beitreten möchte (abschaltbar).',
    ],
    pt: [
      'Pulse para Windows, na Microsoft Store: a mesma interface e os mesmos temas, com uma disposição pensada para ecrãs grandes.',
      'Sincronização do perfil com cifragem de ponta a ponta: definições de reprodução, gostos, fixados e histórico de audição em todos os teus dispositivos Pulse. Um novo dispositivo é autorizado com um código de 6 dígitos (Definições › Sincronização).',
      'Controlo remoto: no leitor do telemóvel, «Ouvir em» envia a música para o teu PC e o telemóvel controla-a.',
      'Android: uma notificação avisa-te quando um dispositivo pede para entrar no teu perfil (pode ser desativada).',
    ],
    it: [
      'Pulse per Windows, sul Microsoft Store: stessa interfaccia e stessi temi, con un layout pensato per gli schermi grandi.',
      'Sincronizzazione del profilo con crittografia end-to-end: impostazioni di riproduzione, gusti, elementi fissati e cronologia di ascolto su tutti i tuoi dispositivi Pulse. Un nuovo dispositivo si autorizza con un codice di 6 cifre (Impostazioni › Sincronizzazione).',
      'Telecomando: nel lettore del telefono, «Ascolta su» manda la musica sul PC e il telefono la controlla.',
      'Android: una notifica ti avvisa quando un dispositivo chiede di unirsi al tuo profilo (disattivabile).',
    ],
  },
  {
    version: '0.8.0',
    date: '2026-12-04',
    fr: [
      'Mode voiture : il s’ouvre tout seul quand l’autoradio (ou un adaptateur Bluetooth) déclaré dans Réglages › Mode voiture se connecte. Gros boutons, et une mise en page qui s’adapte à la place laissée (plein écran, paysage, écran partagé, petite fenêtre).',
      'Je n’aime pas, Masquer dans cet album, Exclure de mes goûts : avec le ✕ à côté du cœur et dans le menu ⋯. « Je n’aime pas » suit ton compte sur tous tes appareils.',
      'Suggestions selon tes goûts : mix, radios et accueil mettent en avant ce qui ressemble à ce que tu aimes.',
      'Ton récap du mois et de l’année : tes titres, artistes, albums et genres préférés (Accueil › Ton récap), proposé automatiquement chaque année, du 31 décembre au 7 janvier (ou chaque mois, au choix).',
      'Lecture continue : à la fin de la file, Pulse enchaîne sur des titres similaires (désactivable).',
      'Fondu entre les titres, en option (Réglages › Lecture).',
      'Quatre nouvelles langues : espagnol, allemand, portugais et italien.',
      'Tes données personnelles (file de lecture, téléchargements, historique d’écoute…) sont désormais chiffrées sur le téléphone.',
    ],
    en: [
      'Car mode: opens by itself when the car stereo (or a Bluetooth adapter) set in Settings › Car mode connects. Big buttons, and a layout that adapts to the space available (full screen, landscape, split screen, small window).',
      'Don’t like, Hide in this album, Exclude from my taste: with the ✕ next to the heart and in the ⋯ menu. “Don’t like” follows your account on all your devices.',
      'Suggestions that match your taste: mixes, radios and Home favor what you like.',
      'Your monthly and yearly recap: your top tracks, artists, albums and genres (Home › Your recap), offered automatically every year, from December 31 to January 7 (or every month, if you prefer).',
      'Autoplay: when the queue ends, Pulse keeps playing similar tracks (can be turned off).',
      'Optional fade between tracks (Settings › Playback).',
      'Four new languages: Spanish, German, Portuguese and Italian.',
      'Your personal data (queue, downloads, listening history…) is now encrypted on the phone.',
    ],
    es: [
      'Modo coche: se abre solo cuando se conecta la radio del coche (o un adaptador Bluetooth) indicada en Ajustes › Modo coche. Botones grandes y una disposición que se adapta al espacio disponible (pantalla completa, horizontal, pantalla dividida, ventana pequeña).',
      'No me gusta, Ocultar en este álbum, Excluir de mis gustos: con la ✕ junto al corazón y en el menú ⋯. «No me gusta» sigue a tu cuenta en todos tus dispositivos.',
      'Sugerencias según tus gustos: los mix, las radios y el inicio destacan lo que se parece a lo que te gusta.',
      'Tu resumen del mes y del año: tus canciones, artistas, álbumes y géneros favoritos (Inicio › Tu resumen), que se propone automáticamente cada año, del 31 de diciembre al 7 de enero (o cada mes, si lo prefieres).',
      'Reproducción automática: al terminar la cola, Pulse sigue con canciones similares (se puede desactivar).',
      'Fundido entre canciones, opcional (Ajustes › Reproducción).',
      'Cuatro idiomas nuevos: español, alemán, portugués e italiano.',
      'Tus datos personales (cola, descargas, historial de escucha…) ahora están cifrados en el teléfono.',
    ],
    de: [
      'Automodus: öffnet sich von selbst, wenn sich das in Einstellungen › Automodus gewählte Autoradio (oder ein Bluetooth-Adapter) verbindet. Große Tasten und ein Layout, das sich dem verfügbaren Platz anpasst (Vollbild, Querformat, geteilter Bildschirm, kleines Fenster).',
      'Gefällt mir nicht, In diesem Album ausblenden, Aus meinem Geschmack ausschließen: mit dem ✕ neben dem Herz und im Menü ⋯. „Gefällt mir nicht“ gilt für dein Konto auf all deinen Geräten.',
      'Vorschläge nach deinem Geschmack: Mixe, Radios und Start bevorzugen, was dir gefällt.',
      'Dein Monats- und Jahresrückblick: deine meistgehörten Titel, Künstler, Alben und Genres (Start › Dein Rückblick), jedes Jahr automatisch vom 31. Dezember bis 7. Januar angeboten (oder jeden Monat, wenn du möchtest).',
      'Automatische Wiedergabe: Am Ende der Warteschlange spielt Pulse ähnliche Titel weiter (abschaltbar).',
      'Überblenden zwischen Titeln, optional (Einstellungen › Wiedergabe).',
      'Vier neue Sprachen: Spanisch, Deutsch, Portugiesisch und Italienisch.',
      'Deine persönlichen Daten (Warteschlange, Downloads, Hörverlauf…) werden jetzt auf dem Telefon verschlüsselt.',
    ],
    pt: [
      'Modo carro: abre sozinho quando o autorrádio (ou um adaptador Bluetooth) indicado em Definições › Modo carro se liga. Botões grandes e uma disposição que se adapta ao espaço disponível (ecrã inteiro, horizontal, ecrã dividido, janela pequena).',
      'Não gosto, Ocultar neste álbum, Excluir dos meus gostos: com o ✕ ao lado do coração e no menu ⋯. «Não gosto» acompanha a tua conta em todos os teus dispositivos.',
      'Sugestões segundo os teus gostos: mixes, rádios e o início destacam o que se parece com o que gostas.',
      'O teu resumo do mês e do ano: as tuas faixas, artistas, álbuns e géneros preferidos (Início › O teu resumo), sugerido automaticamente todos os anos, de 31 de dezembro a 7 de janeiro (ou todos os meses, se preferires).',
      'Reprodução automática: no fim da fila, o Pulse continua com faixas semelhantes (pode ser desativada).',
      'Transição suave entre faixas, opcional (Definições › Reprodução).',
      'Quatro novos idiomas: espanhol, alemão, português e italiano.',
      'Os teus dados pessoais (fila, transferências, histórico de audição…) passam a estar encriptados no telemóvel.',
    ],
    it: [
      'Modalità auto: si apre da sola quando si collega l’autoradio (o un adattatore Bluetooth) indicata in Impostazioni › Modalità auto. Pulsanti grandi e un layout che si adatta allo spazio disponibile (schermo intero, orizzontale, schermo diviso, finestra piccola).',
      'Non mi piace, Nascondi in questo album, Escludi dai miei gusti: con la ✕ accanto al cuore e nel menu ⋯. «Non mi piace» segue il tuo account su tutti i tuoi dispositivi.',
      'Suggerimenti in base ai tuoi gusti: mix, radio e Home mettono in evidenza ciò che somiglia a quello che ti piace.',
      'Il tuo riepilogo del mese e dell’anno: i tuoi brani, artisti, album e generi preferiti (Home › Il tuo riepilogo), proposto automaticamente ogni anno, dal 31 dicembre al 7 gennaio (o ogni mese, se preferisci).',
      'Riproduzione automatica: alla fine della coda, Pulse continua con brani simili (disattivabile).',
      'Dissolvenza tra i brani, facoltativa (Impostazioni › Riproduzione).',
      'Quattro nuove lingue: spagnolo, tedesco, portoghese e italiano.',
      'I tuoi dati personali (coda, download, cronologia d’ascolto…) ora sono crittografati sul telefono.',
    ],
  },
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
