# CRAZY GAMES

Un hub de mini-jeux multijoueurs dans le navigateur, dans un style comics rouge, noir et blanc.
Aucun serveur de jeu : tout tourne dans la page, et le mode en ligne relie
directement les navigateurs entre eux (WebRTC via [PeerJS](https://peerjs.com/)).
Hébergeable tel quel sur GitHub Pages.

## L'intro

À l'ouverture de la page, une intro en 3D d'environ 7 secondes (Three.js, dessinée en code,
sans image ni vidéo) : vue à la première personne, on court sur les toits d'une ville néon
rouge et on saute par-dessus l'avenue, puis salto arrière depuis une tour (la ville passe à
l'envers) ; une grande bande rouge « CRAZY GAMES » fait la transition vers le titre en lettres
découpées, et des bandes diagonales dévoilent le hub. On peut la passer (bouton « Passer », Échap).
- La bibliothèque 3D (`js/vendor/three.min.js`) n'est chargée que si l'intro doit passer ;
  si elle n'est pas prête au bout de 2,5 s (réseau lent) ou sans 3D, on arrive directement au hub.
- Trajectoire de caméra calculée d'avance puis lissée : aucun à-coup aux sauts.
- Effets sonores et musique synthétisés en direct (Web Audio, aucun fichier).

## L'app (iPhone / Android)

Le site s'installe comme une app sur l'écran d'accueil (PWA) : icône, plein écran,
ouverture même sans réseau (il en faut pour jouer en ligne). Bouton « 📲 Installer l'app »
dans le hub, qui donne les étapes selon l'appareil :
- **Android** (Chrome, Brave, Samsung Internet) : fenêtre d'installation du navigateur,
  ou menu → « Installer l'application » / « Ajouter à l'écran d'accueil ».
- **iPhone** : Safari → Partager → « Sur l'écran d'accueil ».

Dans l'app, l'intro ne passe qu'à la première ouverture de la journée. Fichiers :
`manifest.webmanifest`, `icons/`, `sw.js` (cache : la page en réseau d'abord, les fichiers
`?v=` en cache ; rien à modifier à chaque mise à jour) et `js/pwa.js`.

## Son et musiques

Tout le son passe par `js/audio.js` (un seul contexte audio pour le site) :
- **OST originales**, composées pour le site dans un esprit acid-jazz et jouées
  par un petit séquenceur : *lounge* (hub et menus), *heist* (jeux de soirée), *riot*
  (Battle Bots). La musique change toute seule selon l'écran, avec un fondu.
- **Thèmes de boss** du chapitre 3 de Battle Bots (champ `music` dans `CHALLENGES`, liste `FILES` dans `js/audio.js`) :
  `audio/aizo.m4a` (niveau 3), `audio/swordland.m4a` (niveau 6), `audio/epic.m4a` (niveau 7). Le fichier n'est chargé
  qu'au moment du combat, joue son début puis tourne en boucle entre deux points calés. S'il manque, *riot* le
  remplace. Ces morceaux ne sont pas composés pour le site : leurs droits appartiennent à leurs auteurs.
- Dans les **⚙️ Réglages** du hub : 🔊 Son (tout) et 🎵 Musique (seulement la musique), volumes et vibrations, mémorisés.
- Les navigateurs gardent une page muette tant qu'on n'a rien touché : le son démarre au
  premier geste (pendant l'intro, toucher l'écran active le son sans la passer). Sur
  iPhone, le son est débloqué au relâché du doigt et une piste muette empêche le bouton
  « silencieux » de couper le son.
- **Ta propre musique en fond** (Spotify, Deezer…) : tant que la musique du jeu est coupée,
  le site ne réclame plus le son du téléphone. Il ne lance ni piste muette ni mode
  « lecture » et ses bruitages se mélangent à ta musique (sur iPhone ils suivent alors le
  bouton silencieux). La piste muette ne sert qu'à l'iPhone, jamais sur Android.
  Musique coupée = séquenceur arrêté (il ne tourne plus en silence).
- Bouton **🎵 / 🔇** en haut de chaque jeu : couper ou remettre la musique du jeu sans
  repasser par le hub (synchronisé avec les Réglages).

## Ergonomie

- **Rejoindre une partie** (en haut du hub) : on tape juste le code de l'hôte (ou on colle son
  lien d'invitation) ; le site essaie le code dans tous les jeux à la fois (`CG.findRoom`,
  `js/net.js`) et **entre directement dans la salle**, sans repasser par l'écran Créer / Rejoindre.
- **Fenêtre « Rejoindre »** (`js/join.js`, `CG.joinRoom`) : un seul parcours pour le code tapé
  dans le hub, le lien ou le QR code d'invitation, l'invitation d'un ami et le bouton
  « Rejoindre » des jeux. Si le pseudo n'est pas connu, une petite fenêtre le demande (pendant
  que la salle est recherchée), puis on arrive dans le lobby. Elle suit la connexion
  (« Connexion en tant que… ») et explique un échec avec « Réessayer » / « Fermer ». Le pseudo
  tapé est retenu pour tous les jeux.
- **Créer une salle** : le pseudo est demandé s'il manque, et le code peut rester vide (un code
  est tiré au hasard, ex. `COMBO-8166`).
- **Quitter une salle** : « Retour au hub » et le bouton retour du téléphone (ou du navigateur)
  demandent confirmation quand on est dans une salle en ligne (ou en plein défi solo de
  Battle Bots) : un doigt qui glisse ne fait plus perdre sa place. Échap ferme la fenêtre du dessus.
- **Revenir dans la salle** : le hub propose « ↩ Revenir dans … » pour la dernière salle
  rejointe (pendant 3 h, oubliée si elle n'existe plus, ✕ pour l'effacer).
- Le titre de l'onglet (et de l'app dans le sélecteur d'apps) indique le jeu en cours.
- **Favoris** : une étoile ☆ sur chaque carte ; les favoris passent en tête (mémorisés sur l'appareil).
- **Barre commune à tous les jeux** (construite par `js/hub.js`) : 🏠 Hub, nom du jeu, état de la
  connexion, 📖 règles (consultables en pleine partie) et 🎵 musique, toujours en haut de l'écran.
- **Accueil des jeux** : « Rejoindre » et « Créer » côte à côte sur grand écran ; libellés en clair,
  champs plus grands ; un nouvel écran s'affiche toujours depuis le haut, sans défilement animé.
- **Clavier et confort** : contour visible sur l'élément actif, « ◀ Retour » utilisable au clavier,
  croix des fenêtres toujours visible, réglage système « réduire les animations » respecté.
- **Hub** : cartes en liste sur téléphone (toute la carte se touche), nombre de joueurs en pastille (👥 3-8)
  et filtre « On est combien ? » qui met en avant les jeux jouables (choix mémorisé).
- **Créer / Rejoindre** : même disposition dans tous les jeux, « Rejoindre » en premier
  (code + bouton sur une ligne, Entrée valide).
- **Lobbies** : QR code repliable (ouvert d'office sur grand écran, replié sur téléphone),
  bouton « Lancer » collé en bas de l'écran pour l'hôte.
- **Compte** : onglets Profil / Succès / Amis (pastille quand une demande d'ami attend).
- Cibles tactiles d'au moins 40 px, champs tous étiquetés, boutons qui s'enfoncent au toucher.

## Les jeux

### 🎉 Soirée All in
Une seule salle pour toute la soirée (2 à 10 joueurs). L'hôte coche les jeux et choisit le
nombre de manches (3 à 15) : chaque manche lance un jeu différent (les jeux choisis passent
tous, dans un ordre mélangé, avant qu'un jeu ne revienne). La salle de chaque jeu s'ouvre et
se rejoint toute seule, la partie démarre quand tout le monde est là, et à la fin de la manche
tout le monde revient au classement général. Points de soirée selon la place dans la manche
(10, 7, 5, 4, 3, 2, puis 1 ; égalité = même place), pour que tous les jeux pèsent pareil.
Un jeu qui ne se joue pas au nombre de joueurs présents est remplacé ; l'hôte peut passer une
manche bloquée. Fichier : `js/party.js` (chaque jeu appelle `CG.partyEnd()` côté hôte en fin de manche).

### 🌗 Le Demi-Cercle
Jeu d'estimation inspiré du *Jeu du Demi-Cercle* (Wankil Studio).
Un thème avec deux extrémités opposées (« Films » : NAVET TOTAL ↔ CHEF-D'ŒUVRE),
une cible secrète sur un cadran : le donneur d'indice propose un exemple, le devin
place l'aiguille. Plus c'est proche, plus ça rapporte (100 / 80 / 50 / 20 / 0).

- **Local** : 2 joueurs sur le même écran (on se passe l'appareil).
- **En ligne** : 1 vs 1 ou 2 vs 2, avec l'aiguille du devin visible en direct et le
  *Pari de Confiance* (×1,5 si réussi, −30 si raté).
- Banque de thèmes modifiable, sauvegardée dans le navigateur.
- Sans limite de manches, le bouton « Terminer la partie » affiche les résultats finaux.

### 🦎 Le Caméléon
Dessin partagé et déduction sociale, de 3 à 8 joueurs en ligne.
Tout le monde connaît le mot secret, sauf le Caméléon. Chacun dessine à tour de rôle
(deux passages) : autant de traits qu'il veut, tant qu'il reste de l'encre dans sa jauge,
puis « J'ai fini ». On vote ensuite. Démasqué, le Caméléon peut encore gagner en
devinant le mot (majuscules, accents et ponctuation ignorés).
Limites de temps : 35 s par tour de dessin, 60 s pour voter, 45 s pour la dernière chance.
L'hôte valide chaque trait et renvoie le dessin complet à tout le monde : toutes les
toiles sont identiques, quel que soit l'écran (téléphone ou ordinateur).

### 🕵️ L'Imposteur des chiffres
Bluff et déduction, de 3 à 8 joueurs en ligne.
Chacun répond par un nombre à une question secrète (« Combien de cafés bois-tu par
semaine ? »)… sauf l'Imposteur, qui a reçu une autre question (« Combien de fois par
semaine fais-tu du sport ? ») **sans le savoir**. Les réponses sont révélées sur une
ligne graduée avec la vraie question : l'Imposteur découvre le piège et doit bluffer,
puis tout le monde vote. Si l'Imposteur est le seul plus accusé, ceux qui ont voté
contre lui gagnent 1 point ; sinon il s'échappe et gagne 2 points. Banque de plus de 150 paires
de questions, complétable avec les vôtres. Limites de temps : 90 s pour répondre, 60 s
pour voter.

### 🌕 Les Loups-Garous
Le jeu de rôle caché classique, de 5 à 12 joueurs en ligne, **sans meneur** : l'hôte de la
salle fait le narrateur automatique (il joue normalement, sans rien voir de plus).
- Rôles : Loups-Garous (1 de 5 à 6 joueurs, 2 de 7 à 10, 3 dès 11), Voyante, Sorcière (option),
  Chasseur (option, dès 6 joueurs) et Villageois.
- **Nuit** : les loups choisissent ensemble une victime (ils voient les choix de la meute) pendant
  que la Voyante découvre le rôle d'un joueur ; puis la Sorcière peut sauver la victime et/ou
  empoisonner quelqu'un (une potion de chaque par partie). Même sans Sorcière en vie, la nuit
  dure un peu, pour que sa durée ne trahisse rien.
- **Jour** : les morts sont annoncés avec leur rôle, le village débat (à voix haute ou en vocal)
  puis vote ; égalité = personne n'est éliminé. Le Chasseur qui meurt tire une dernière balle.
- Victoire du village quand tous les loups sont morts, des loups quand ils sont aussi nombreux
  que les autres joueurs encore en vie ; +1 point à chaque joueur du camp gagnant.
- Les morts voient tous les rôles. Chaque joueur ne reçoit que ce qu'il a le droit de savoir.
- Fichier : `js/garou.js`. Pour les statistiques des comptes, relancer la fin de
  `supabase/schema.sql` (ajout de `garou` aux listes autorisées).

### 🐺 Le Loup des mots
Déduction et bluff, de 4 à 10 joueurs en ligne (dans l'esprit de *Werewords*).
Chaque manche, un Maire choisit un mot secret ; chacun reçoit un rôle caché : **Loup**
(connaît le mot, 2 loups à partir de 7 joueurs), **Voyant** (connaît le mot) ou
**Villageois**. Tout le monde pose des questions fermées au Maire, qui répond Oui, Non,
Peut-être, Tu chauffes ! ou Loin ! (une fois chacun), jusqu'à « Trouvé ! ».
- Mot trouvé : les Loups ont 30 s pour démasquer le Voyant.
- Chrono écoulé : tout le monde vote contre un Loup présumé.
Le camp gagnant marque 1 point par joueur ; le rôle de Maire tourne à chaque manche.

### 🎭 Qui a écrit ça ?
Réponses anonymes et devinettes, de 3 à 8 joueurs en ligne. Une question drôle (« Ce que
tu penses vraiment des pieds ? ») : chacun répond par écrit en secret (90 s). Les
réponses sont révélées une par une, sans nom, et tout le monde vote : qui a écrit ça ?
(30 s). L'auteur vote aussi pour brouiller les pistes. +1 par bonne devinette, et
l'auteur gagne +1 par joueur berné (3 au maximum). Plus de 80 questions, complétables
avec les vôtres.

### 🏆 Le Classement
« Qui est le plus… ? », de 3 à 8 joueurs en ligne (dans l'esprit des classements entre
potes). Chaque manche, une question sur le groupe (« Qui est le plus fort au bras de
fer ? ») : chacun classe en secret tous les joueurs, lui compris (75 s).
- On révèle le **podium du groupe** (moyenne des classements), du dernier au premier.
- Jusqu'à 10 points selon la proximité de ton classement avec celui du groupe.
- Les titres : 🪞 **l'Ego** (se classe bien plus haut que le groupe ne le fait),
  🙈 **le Modeste**, 🤘 **le Rebelle** (le moins d'accord avec tout le monde).
- Une centaine de questions, complétable avec les vôtres ; l'hôte termine la partie
  quand il veut.

### 🛏️ Crous ou Prison ?
Une photo de chambre, 10 secondes pour trancher : chambre étudiante du CROUS ou cellule
de prison ? 9 photos par partie (1 min 30). En solo (avec record personnel) ou de 2 à 8
joueurs en ligne, tout le monde voit la même photo en même temps. Bonne réponse : 100
points + jusqu'à 50 points de rapidité. Les 60 photos (29 cellules, 31 chambres étudiantes) viennent de Wikimedia Commons, sous
licence libre ; leurs auteurs sont crédités dans le jeu (bouton « Crédits photos ») et
dans `js/crousprison-photos.js`.

### 🤖 Battle Bots
Combat de tanks en 2D sur un terrain destructible (façon *Worms*), en ligne : 1 vs 1,
2 vs 2, chacun pour soi (jusqu'à 6), roi de la colline, **🔭 Traque** ou survie contre des
vagues de bots. L'hôte peut ajouter 1 à 3 bots en 1 vs 1, chacun pour soi, roi de la colline et Traque.
- **🔭 Traque** : chacun pour soi dans le brouillard de guerre. On ne voit que les alentours
  de son tank ; ses obus et leurs explosions éclairent la brume. Un ennemi n'est visible que
  dans son champ de vision, sinon sa dernière position connue reste marquée (❓).
- **9 tanks**, chacun avec une attaque et une compétence de survie : **Titan** (lourd,
  obus lourd / rempart), **Ranger** (équilibré, fragmentation / réparation), **Viper**
  (rapide, rafale qui creuse / propulsion avec onde de choc à l'atterrissage), **Bousier** (boule de démolition, qui creuse large / carapace), **Frelon**
  (arc électrique / téléportation), **Mortier** (barrage de 4 obus / dôme d’énergie qui arrête les obus ennemis),
  **Spectre** (missile à tête chercheuse / siphon de PV), **Drone** (45 PV : plasma / vol stationnaire illimité, abattu au moindre dégât) et
  **Phantom** (orbe qui traverse le terrain / ruée spectrale intangible qui maudit : -6 PV pendant 5 tours).
- **16 armes spéciales** au choix, dont 4 **gadgets utilitaires** : perle de téléportation,
  grappin, échelle et pont (rampe). Les autres : foreuse, rebondisseuse, fusil de précision, frappe
  aérienne, napalm, chevrotine, méga-bombe, laser, **mines** (restent au sol d'un tour à
  l'autre), **trou noir** (aspire puis implose), **séisme** (onde de choc qui soulève les
  tanks au sol) et **cryo** (gèle : le tank touché rate son tour suivant).
- **Écran de sélection** du tank, de l'arme spéciale et de la carte : une grande fiche (image, jauges,
  description) et, dessous, la grille des tuiles. Survoler une tuile montre sa fiche sans la choisir ; les
  invités peuvent parcourir les cartes, l'hôte choisit. La fiche d'une arme joue en boucle une
  **démonstration** : un vrai tour calculé par le moteur du jeu, avec ton tank (scènes : `DEMOS` dans `js/bots.js`).
- **Onomatopées de BD** sur les gros coups seulement, une à la fois : KABOOM ! / BRAOUM ! (méga-bombe), CRACK !
  (séisme), KRUNCH ! (trou noir), BAM ! / PAF ! (40 dégâts ou plus d'un coup), PLOUF ! (tombé à l'eau ; PSCHHH ! dans
  la lave ou l'acide, FIOUU ! dans le vide), K.O. ! et BADABOUM ! (le chat). Réglages : `IMPACTS` dans `js/bots.js`.
  Chacune a son bruit, fabriqué par le code (`SOUNDS` dans `js/bots-fx.js`) ; un petit « tic » signale que ton tir a touché.
  Avec elles : arrêt sur image, lignes de concentration, coup de zoom, éclats de la couleur du terrain, recul et
  tassement des tanks, dégâts qui s'additionnent, fumée et bord rouge à bas PV, ralenti et zoom sur le dernier K.O.
  Si l'appareil demande moins d'animations : ni éclair, ni zoom, ni arrêt sur image.
- **Écran VS** avant le combat : les tanks de part et d'autre d'un éclair, avec leur nom et une phrase d'accroche
  (en bandes penchées à trois joueurs ou plus). La carte, l'événement et les règles repliées sont dessous.
- **Tampons** pour se chambrer (bouton 😤 ou touche T) : vingt textes (« RATÉ ! », « SKILL ISSUE »…) au-dessus de son tank, un
  toutes les 2,5 s au plus, vérifiés par l'hôte ; les bots répondent parfois. Dans le brouillard, ils s'affichent en haut
  sans trahir la position. On peut cacher ceux des autres. Liste : `STAMPS` dans `js/bots.js`.
- **Ton K.O.** : huit styles (mot, couleur, bruit, explosion) à débloquer du niveau 1 au niveau 13, que tout le monde voit quand
  on détruit un tank : jouet, guichet, décollage, fantôme, arcade, fiesta et, tout en haut, le prout. Table : `KOS` dans `js/bots.js`.
- **Page de BD** à la fin du combat (`js/bots-comic.js`) : l'hôte retient le plus gros coup, le moment le plus bête et le dernier
  K.O. (`sagaTurn` : terrain, place des tanks, course de l'obus), et chacun les redessine en cases de manga. Chaque joueur y
  reçoit un titre (« Le Démolisseur », « Tombé tout seul »…). On peut l'enregistrer ou l'envoyer.
- À chaque tour, tout le monde choisit **une action** en secret et vise **comme un
  lance-pierre** ; à la fin du chrono, toutes les actions partent en même temps.
- **19 cartes** (ou aléatoire) : Shibuya, La Prison (paliers-escaliers sous les trappes et
  téléporteurs entre étages), Les Docks, La Banquise, Le Volcan,
  La Lune (gravité réduite), Le Désert, **L'Usine** (passerelles d'acier, monte-charges, cuve d'acide au centre),
  **La Jungle** (canopée praticable, rivière, temple) et la **Cité céleste** (îles
  flottantes au-dessus du vide, vent plus fort), **Le Canyon** (mesas, pont de planches,
  corniches), la **Grotte de cristal** (plafond bas, portails, pas de vent), **Le Récif**
  (coraux, épave, gravité réduite), **La Forteresse** (donjon, remparts, douves à pont-levis,
  tranchées, miradors ; niveau 14 du chapitre 2), **Le Dirigeable** (le vaisseau du Baron : pont,
  cale, vigie, ballons d'escorte ; niveau 15 du chapitre 2), et les quatre du chapitre 3 : **Le Colisée**,
  **La Casse**, le **Haut fourneau** (cathédrale-forge au-dessus du métal en fusion) et **Destination finale**.
  Les deux dernières restent secrètes (`lock` dans `js/bots-maps.js`) tant que les niveaux 6 et 7 ne sont pas gagnés. Les petits débris de mur isolés disparaissent après une explosion.
- Vent par paliers, frappes aériennes annoncées, caisses de bonus (PV, tir double,
  recharge, bouclier, gadget bonus à usage unique… ou piégées), eau qui monte à partir du tour 15.
- **Départs au hasard** en ligne et en Survie : positions tirées à chaque partie sur les sols sûrs de
  la carte, avec une distance minimale entre les tanks ; en 2 vs 2, l'ordre des équipes change aussi.
- **Survie** : un boss, le **Méga-Titan**, arrive toutes les 5 vagues.
- **Campagne solo en 3 chapitres** (15, 15 et 7 défis). Chapitre 1, « La Coupe des Tanks », à difficulté progressive (cibles fixes et mobiles, vent de face,
  duel, course au drapeau, survie, roi de la colline, marée montante, escorte, brouillard, Cryo imposé,
  deux doubles sur les îles flottantes, Méga-Titan, siège, et le Commando final de 4 bots qui jouent en équipe).
  Chapitre 2, « La Revanche du Baron » (ouvert une fois le Commando battu) : **aucune limite de
  tours**, chaque niveau a sa propre condition, affichée avant le combat et rappelée au-dessus du
  terrain (10 obus en tout, morceaux à ramasser, civils à épargner, tank qui change à chaque tour,
  fuite d'huile, Coupe à voler, génératrice à protéger, balises, boucliers enchaînés, zone qui
  rétrécit, vagues sans pause, jumeaux qui se réparent, cinq cœurs, Général et ses gardes, le Baron).
  Chapitre 3, « L'Éclipse d'OXYDE » (ouvert une fois le Baron battu, difficulté accrue) : bombe qui passe de tank
  en tank, règle tirée à la roulette à chaque tour, finale contre le Baron dans le Colisée. Le Baron est alors trahi
  par son ingénieur, et trois niveaux de plus apparaissent dans la liste (`hide`, `after` dans `CHALLENGES` ;
  animations : `revealShow`) : la broyeuse, l'aimant, puis **OXYDE**, un dragon mécanique dont l'armure ne s'ouvre
  qu'en touchant trois interrupteurs. Le niveau 7, **OXYDE-Ω**, se joue à deux contre un avec le Baron.
- **Attaques de boss** (`js/bots-boss.js` pour le dessin, `bossPlan` et `runCata` dans `js/bots.js`) : pluie de
  missiles, charge en champ de force, marée de métal, souffle ardent, onde du Baron, puis fracture, trou noir et
  oméga. Chacune est annoncée avec sa zone, et n'est gardée que si le joueur peut l'éviter (`bossFair` : trois issues,
  deux contre les dragons, une seule quand ils enragent). OXYDE-Ω (`big`) a des attaques plus grosses et un **ultime**
  (`ult` : toutes les 3 attaques, 2 à la fin) : il l'annonce, s'envole, puis s'écrase au tour suivant sur le joueur
  (75 % du terrain, plus des météorites au hasard) ou au centre (le plateau casse en deux, une onde à sauter).
- **Cinématiques** entre les niveaux de la campagne (l'histoire du Baron Boulon et de la
  Coupe des Tanks), jouées en plein écran dans le décor du niveau. « Suivant » (ou toucher,
  Espace, Entrée, →) passe à la réplique suivante, ⏸ (ou P) met en pause, « Passer » (ou Échap)
  saute la scène. Sur téléphone tenu droit, l'image est recadrée et le dialogue s'affiche en grand
  dessous ; sur ordinateur, le décor remplit toute la fenêtre (rendu à la résolution de l'écran) et
  le dialogue est dans un grand panneau en bas. 🎬 sur chaque défi revoit sa scène, « Revoir toute
  l'histoire » les enchaîne. Le bouton « Continuer » de la campagne mène au prochain défi.
- **IA par simulation** à 7 niveaux : le bot essaie des centaines de coups dans une copie de la
  partie et garde le meilleur ; les niveaux hauts esquivent les frappes, anticipent les
  déplacements et coordonnent leurs actions (dôme, soins, cible commune, coups finaux).
- 1 à 3 étoiles par défi, **progression** (XP, niveaux jusqu'à 12 qui
  débloquent couleurs et accessoires), stats par tank, revoir le dernier tour au ralenti.
- **Événements** (l'hôte peut les couper) : un événement de match tiré au hasard et annoncé
  sur l'écran d'avant-match (gravité réduite, explosions XXL, pluie de caisses, tempête,
  recharge express, déluge, champ de mines, vampirisme), plus de temps en temps un
  événement de tour (☄️ météorites, ⚡ orage, 🎁 largage, 🫨 secousse) avec les points
  d'impact affichés à l'avance. Et, très très rarement, quelque chose s'annonce un tour à
  l'avance… « il arrive ».
- **Rejouer sans quitter la salle** : en fin de combat, l'hôte lance une **🔁 Revanche** (mêmes
  réglages) ou revient au lobby, où il peut changer le **mode** et le **temps par tour** ; les
  autres joueurs restent dans la salle.
- **Avant le match** : un écran rappelle la carte, l'objectif du mode et les règles ; le
  combat démarre dès que tous les joueurs ont cliqué « Compris » ; les
  règles complètes s'ouvrent aussi à la première visite.
- **Interface** : boutons d'action + ✅ Valider toujours visibles (collés en bas, ou à droite
  en paysage sur téléphone), fourchette de dégâts sous le nom de chaque capacité, zone
  affichée pour les capacités sans tir (arc électrique, siphon, rempart, dôme,
  téléportation ; pour le saut, seulement la direction de départ), **raccourcis clavier réglables** (⌨️ : 1-5 actions, Entrée
  valider, flèches pour viser), **description de chaque action** quand on la choisit,
  **saut à plat = on roule au sol**, points de chacun affichés en roi de la colline et, au doigt, **visée libre** : on peut tirer depuis
  n'importe quel point de l'écran (pratique quand le tank est collé au bord).
- L'hôte simule chaque tour et envoie le résultat à tous : tout le monde voit exactement
  la même chose. Sur téléphone, la caméra zoome sur ton tank pendant la visée.

### 🖋️ Sang d'encre (prototype, pas encore relié au site)

Jeu de magicien solo en temps réel, en vue de dessus, dans une page de BD : `mage.html` à la racine (page à part, `noindex`).
Trois cases d'ennemis avec un bonus au choix après chacune, puis le boss Krak'encre (deux phases : à mi-vie, l'encre noie la
page). Rouge = danger, bleu et jaune = le joueur. Trois sorts (**Trait**, **Gomme** qui efface les balles, **BOUM** qui tombe du
ciel) et une esquive. Au doigt : pouce gauche pour bouger, visée automatique (ou en glissant depuis le bouton d'un sort).

- `js/mage.js` : règles (`step`, testable sans écran), commandes, affichage, menus ; la netteté baisse toute seule si le
  téléphone peine.
- `js/mage-art.js` : tous les dessins, peints une fois au lancement. **Remplacer un dessin par une image** : ajouter
  `IMAGES.nom='img/mage/fichier.png'` (liste des noms en tête du fichier) ; sans image, le dessin d'origine reste.
- Musiques du site (`js/audio.js`) : `heist` pendant les cases, `riot` pour le boss.

## Comptes joueurs (facultatif)

Icône **👤** en haut à droite du hub (pastille verte une fois connecté) : un pseudo de connexion et un mot de passe, aucun
e-mail. Avec un compte, chaque fin de partie est enregistrée (parties, victoires, meilleur
score par jeu), le nom est pré-rempli dans tous les jeux, et le menu de chaque jeu affiche
le **top record** : meilleur score d'une partie (Soirée, Crous ou Prison, Classement, Qui a
écrit ça, Demi-Cercle) ou plus grand nombre de victoires (Battle Bots, Caméléon, Imposteur,
Loup). Sans compte, tout fonctionne comme avant.

La **progression de Battle Bots** (étoiles de la campagne, cinématiques vues, XP, stats par
tank) est liée au compte : on la retrouve sur n'importe quel appareil en se connectant. Elle
est rangée dans les `user_metadata` du compte Supabase, donc **rien à ajouter dans la base**.
Chaque appareil en garde une copie pour jouer hors connexion, puis fusionne : meilleures
étoiles gardées, XP gagnée de chaque côté additionnée. Sans compte, elle reste sur l'appareil
et rejoint le premier compte qui s'y connecte. Les succès du compte sont aussi récupérés.

Les comptes sont stockés sur [Supabase](https://supabase.com) (offre gratuite) :
- `supabase/schema.sql` crée les tables, les droits et les fonctions : à coller une fois dans
  le **SQL Editor** du projet puis **Run** (le relancer ne casse rien) ;
- dans *Authentication → Providers → Email*, « Confirm email » doit rester **désactivé** :
  le pseudo devient une adresse interne `pseudo@joueurs.crazygames.app` qui ne reçoit rien ;
- l'URL du projet et la clé *publishable* sont en haut de `js/account.js` (cette clé est
  publique par nature ; les droits sont gérés par la sécurité des tables).

Pas d'e-mail, donc pas de « mot de passe oublié » : le joueur peut le changer une fois
connecté, et supprimer son compte depuis la même fenêtre.

## Jouer en ligne

1. Un joueur crée la salle en **choisissant son code** (ex. `SOIREE-YASIN` : lettres,
   chiffres et tirets, 3 à 20 caractères ; les accents et espaces sont convertis
   automatiquement) et le partage, ou envoie le **lien d'invitation**.
2. Les autres choisissent « Rejoindre une salle » et tapent le même code. Si le code est
   déjà utilisé par une autre salle du même jeu, l'hôte doit en choisir un autre.
3. L'hôte lance la partie quand tout le monde est là.

Si quelqu'un perd la connexion, il est reconnecté automatiquement et retrouve sa place.
S'il a rechargé la page, il lui suffit de rejoindre à nouveau la salle depuis le même
onglet. En 1 vs 1 / 2 vs 2, la place d'un joueur parti peut aussi être reprise par
quelqu'un d'autre. L'hôte doit rester connecté : c'est lui qui fait tourner la partie.

## Structure du projet

```
index.html        le balisage des écrans (hub + jeux + modales)
css/style.css     tout le style
js/audio.js       son commun : déblocage, instruments synthétisés, musiques
js/intro.js       l'intro 3D (Three.js + canvas)
js/vendor/three.min.js  Three.js r128 (licence MIT), chargé seulement pour l'intro
js/common.js      outils partagés : DOM, sons, copie, comparaison de mots
js/net.js         couche réseau commune (PeerJS) : salles, reconnexion, battements de cœur, migration de l’hôte
js/demicercle.js  le Demi-Cercle
js/cameleon.js    le Caméléon
js/imposteur.js   L'Imposteur des chiffres
js/loup.js        Le Loup des mots
js/classement.js  Le Classement
js/quiaecrit.js   Qui a écrit ça ?
js/emoji.js       Emoji Quiz
js/enchere.js     Adjugé, vendu ! (prix d'objets vendus aux enchères)
js/chaine.js      Chaîne de mots (un mot du thème qui commence par la dernière lettre du précédent)
js/esprits.js     Les Esprits connectés (deux joueurs convergent vers le même mot)
js/fauxmot.js     Le Faux Mot (vrai mot rare, fausses définitions, vote pour la vraie)
js/bac.js         LeBac (petit bac : une lettre, 6 catégories, STOP, correction par vote)
js/bombe.js       La Bombe (un mot qui contient la syllabe avant l'explosion ; dictionnaire data/mots-fr.txt)
js/dernier.js     Dernier debout (un thème, chacun son tour, réponses contestables)
data/mots-fr.txt  La Bombe : dictionnaire (≈ 319 000 mots, sans accents) tiré de la liste « Words » de Loren Brichter (github.com/lorenbrichter/Words), domaine public CC0
js/crousprison-photos.js  Crous ou Prison ? : liste des photos et crédits
js/crousprison.js Crous ou Prison ?
img/cop/          Crous ou Prison ? : les photos
js/bots-maps.js   Battle Bots : génération des cartes, décors, rendu lissé du terrain
js/bots-fx.js     Battle Bots : onomatopées de BD et leurs bruits, lignes de concentration, étoiles d'impact
js/bots-comic.js  Battle Bots : écran VS et page de BD de la fin du combat
js/bots-boss.js   Battle Bots : dragons du chapitre 3, attaques de boss, bombe, interrupteurs, broyeuse, aimant
js/bots.js        Battle Bots : physique, simulation, réseau, visée, rendu
js/pwa.js         app installable : service worker, bouton « Installer l'app »
sw.js             service worker (cache hors ligne)
manifest.webmanifest  nom, icônes et couleurs de l'app
js/party.js       Soirée All in : salle de la soirée, enchaînement des jeux, classement général
js/account.js     comptes (Supabase) : connexion, statistiques, top records, pseudo pré-rempli, amis et invitations
supabase/schema.sql  tables et droits des comptes, à exécuter dans le SQL Editor de Supabase
js/vendor/qrcode.js  générateur de QR codes (licence MIT)
js/common.js      (aussi) CG.loadGame : chaque jeu n'est chargé qu'à sa première ouverture
js/join.js        fenêtre « Rejoindre » : pseudo si besoin, puis entrée directe dans la salle (hub, lien, QR, invitation, boutons des jeux)
js/hub.js         routeur (#hub, #demicercle, #cameleon, #imposteur, #bots, #loup, #classement, #quiaecrit, #crousprison), infos, bouton son
```

Les scripts sont de simples fichiers chargés dans l'ordre (pas de build). Ils partagent
l'objet global `window.CG`.

**À chaque mise à jour**, augmenter le numéro `?v=` des fichiers CSS/JS dans `index.html`.
Sinon un navigateur peut garder en cache une partie des anciens fichiers et les mélanger
avec les nouveaux (le jeu ne se charge plus et tout reste « HORS LIGNE »).

### Ajouter un jeu
1. Ajouter une vue `<div id="view-monjeu" class="view">` dans `index.html` et une carte dans le hub.
2. Créer `js/monjeu.js` et utiliser `CG.createRoomNet({...})` pour le multijoueur
   (voir les commentaires en tête de `js/net.js`).
3. Exposer `CG.monjeu = {reset, enterJoinFlow}` et ajouter la route dans `js/hub.js`.
4. Ajouter le jeu à la liste `GAMES` de `js/join.js` (préfixe des champs, icône, préfixe des salles) :
   la fenêtre « Rejoindre » et la recherche par code du hub le prennent alors en charge.

## Lancer en local

Ouvrir `index.html` suffit. Pour que les liens d'invitation fonctionnent, il vaut mieux servir le dossier :

```sh
python3 -m http.server 8000
# puis http://localhost:8000
```

Le mode en ligne utilise le serveur public de PeerJS pour la mise en relation.
Pour utiliser votre propre [PeerServer](https://github.com/peers/peerjs-server),
définissez `window.CG_PEER_OVERRIDE = {host:'mon-serveur.fr', port:443, path:'/', secure:true}`
dans un petit fichier `.js` du site chargé avant les scripts (la CSP interdit les scripts écrits
dans la page), et ajoutez ce serveur à `connect-src` dans la CSP de `index.html`.

## Quand la connexion directe ne passe pas : le relais Supabase

Les jeux relient directement les téléphones (WebRTC). Ça échoue souvent quand les deux joueurs
sont en 4G/5G (des milliers de téléphones derrière la même adresse chez l'opérateur), sur un
réseau d'université ou d'entreprise (serveur de mise en relation ou WebRTC bloqués), ou sur un
partage de connexion (téléphones isolés les uns des autres).

Dans ces cas, les messages du jeu passent tout seuls par **Supabase Realtime**, une connexion web
ordinaire (port 443) qui passe partout. Rien à installer, rien à payer ; `js/net.js` :
- l'**hôte** écoute toujours des deux côtés : en direct (PeerJS) et sur le relais. Si le serveur
  PeerJS ne répond pas en 5 s (réseau de fac…), la salle s'ouvre sur le relais seul ;
- l'**invité** tente le direct ; s'il n'est pas ouvert au bout de 3,5 s, ou s'il échoue, il tente
  aussi le relais, et le premier qui répond gagne. Le lobby affiche « CONNEXION ÉTABLIE (RELAIS) » ;
- « Rejoindre une partie » du hub cherche le code des deux côtés ;
- l'appareil **retient** (6 h, par type de réseau : wifi, 4G…) que le relais a été nécessaire ou
  que le serveur PeerJS ne répondait pas : la fois suivante, il passe au relais presque tout de suite ;
- connexion au relais **vérifiée** par un battement toutes les 25 s, et dès le retour dans l'app
  ou du réseau : une connexion morte (veille, changement de réseau) est refaite aussitôt ;
- un invité qui arrive avant l'hôte, ou pendant que l'hôte est sorti de l'app (pour envoyer le code
  par message…), **attend** et réessaie ~30 s avant d'afficher « salle introuvable » ;
- un invité du relais qui quitte (retour au hub, onglet fermé) **prévient l'hôte**, qui libère sa
  place aussitôt au lieu d'attendre 12 s de silence ;
- canaux « cg:<jeu><code> » (messages pour tous) et un canal privé par invité, au nom tiré au hasard
  (messages secrets : rôles, mots…). Les messages sont regroupés toutes les 80 ms.

À vérifier une fois dans Supabase : **Realtime → Settings → « Allow public access »** doit être
activé (canaux publics). Offre gratuite : 200 connexions simultanées, 2 millions de messages par
mois ; le relais ne sert que quand le direct échoue, et seul l'hôte s'y connecte sinon.
Limite : quelqu'un qui connaît le code d'une salle peut lire ce qui y est envoyé à tout le monde
(il pourrait de toute façon rejoindre la salle).

## Relais réseau (TURN) et test de connexion

*Facultatif depuis le relais Supabase* : un relais TURN perso (Cloudflare) garde la connexion
directe (un peu plus rapide) sur plus de réseaux, mais demande une carte bancaire.

Deux joueurs derrière une box ou une 4G restrictive ne peuvent pas se joindre directement :
il leur faut un **relais**. Le relais public de PeerJS, gratuit et partagé, est souvent saturé ;
le site peut utiliser le tien (Cloudflare, gratuit jusqu'à 1 To par mois), et garde celui de
PeerJS en secours. Tant que rien n'est configuré, tout marche comme avant.

1. Cloudflare → **Realtime** → **TURN Server** → *Create* : note le *Key ID* et l'*API Token*.
   Cloudflare demande une carte bancaire, mais ne facture qu'au-delà de 1 000 Go par mois, et la
   fonction coupe le relais bien avant (voir « Protections » ci-dessous).
2. Cloudflare → **My Profile → API Tokens → Create Token → Custom token**, permission
   *Account → Account Analytics → Read* : c'est le jeton qui sert à relever la consommation.
   Note aussi l'*Account ID* (colonne de droite de la page d'accueil du compte).
3. Supabase → SQL Editor : relance `supabase/schema.sql` (tables des limites et blocages).
4. Supabase → Edge Functions → **Secrets** :
   - `TURN_KEY_ID`, `TURN_KEY_API_TOKEN` (étape 1) ;
   - `CF_ACCOUNT_ID`, `CF_ANALYTICS_TOKEN` (étape 2) ;
   - `TURN_CRON_SECRET` : un mot de passe au hasard (ex. 32 caractères) ;
   - `ALLOWED_ORIGINS` : l'adresse du site, ex. `https://yasinmihci.github.io` ;
   - facultatif : `TURN_MONTHLY_GB` (plafond du mois, **100** par défaut).
5. Déploie la fonction (appelable sans compte, comme le jeu en ligne) :
   `supabase functions deploy turn-credentials --no-verify-jwt`
6. Supabase → SQL Editor : relevé automatique toutes les 10 min (remplace `TON_SECRET`) :
   ```sql
   create extension if not exists pg_cron;
   create extension if not exists pg_net;
   select cron.schedule('turn-check', '*/10 * * * *', $$
     select net.http_get(
       url := 'https://pjcmpgqektxaidjkjylp.supabase.co/functions/v1/turn-credentials?check=1',
       headers := '{"x-cron-secret":"TON_SECRET"}'::jsonb)
   $$);
   ```
7. Vérifie l'état (consommation du mois, plafond, erreur éventuelle) :
   `curl -H "x-cron-secret: TON_SECRET" "https://pjcmpgqektxaidjkjylp.supabase.co/functions/v1/turn-credentials?check=1"`
   → `"last_error": null` et `"used_gb"` : tout va bien. Si `last_error` n'est pas vide, le relais
   reste coupé par prudence (le site utilise le relais public).

**Protections** (dans `supabase/functions/turn-credentials`) :
- **par adresse IP** : 30 demandes par heure et 100 par jour (une soirée à 10 sur le même wifi en
  fait une dizaine) ; au-delà, refus pendant une heure ;
- **blocage automatique** : plus de 300 demandes dans la journée → adresse bloquée 7 jours, et ses
  accès en cours sont annulés. Bloquer à la main : table `turn_bans` (SQL Editor) ;
- **pour tout le site** : 300 accès par heure et 2 000 par jour au plus ;
- **plafond du mois** : la consommation réelle est relevée chez Cloudflare toutes les 10 min ;
  au-delà de 100 Go (10 % de l'offre gratuite), plus aucun accès n'est donné et ceux en cours sont
  annulés, jusqu'au mois suivant. Si le relevé échoue, le relais est coupé par prudence ;
- côté site, après un refus, le téléphone ne redemande pas avant l'heure indiquée.
Dans tous les cas de refus, le jeu continue avec le relais public de PeerJS.
En plus, active une alerte de facturation dans Cloudflare (Notifications → Billing).

Le site demande des accès temporaires (4 h) à `supabase/functions/turn-credentials` à
l'ouverture, les garde jusqu'à expiration, et n'attend jamais plus de 3 s.

**⚙️ Réglages → 📡 Tester ma connexion** vérifie le serveur de mise en relation, la connexion
directe, le relais WebRTC (perso ou public) et le relais Supabase, puis explique quoi faire.
Quand le réseau revient (wifi → 4G), un invité déconnecté réessaie aussitôt.

## Sécurité

- **CSP** (balise `<meta http-equiv="Content-Security-Policy">` dans `index.html`) : seuls les
  scripts du site s'exécutent (aucun script injecté ni venu d'un autre site), et le site ne parle
  qu'à Supabase (https et wss) et au serveur PeerJS. Un nouveau service externe doit y être ajouté.
- **PeerJS** est hébergé dans le site (`js/vendor/peerjs.min.js`, copie identique au paquet npm 1.5.4),
  comme three.js : plus de dépendance à un CDN.
- **Tout ce qui vient du réseau est un texte non fiable** : `CG.escapeHtml` (échappe aussi `"` et `'`,
  donc utilisable dans un attribut) pour tout texte mis dans du HTML, `CG.safeColor` pour une couleur,
  `+x||0` pour un nombre. L'hôte nettoie les demandes d'entrée (pseudo ≤ 18 caractères, couleur
  `#rrggbb`) dans `js/net.js` avant de les passer aux jeux.
- Mots de passe : 8 caractères minimum à l'inscription (à régler aussi dans Supabase :
  Authentication → Providers → Email → *Minimum password length*).
