/* BATTLE BOTS — combat de tanks 2D, actions simultanées, terrain destructible.

   Fonctionnement réseau (hôte qui fait autorité) :
   - chaque tour, les joueurs envoient UNE action (type + angle + puissance) ;
   - à la fin du chrono (ou quand tout le monde a validé), l'hôte simule le
     tour complet (physique, explosions, dégâts) et envoie un "replay" :
     positions échantillonnées + événements (explosions, murs, dégâts) ;
   - tout le monde (hôte compris) rejoue l'animation, puis applique l'état
     final envoyé par l'hôte (terrain + tanks), qui fait foi. */
(function(){
  'use strict';
  var CG=window.CG;
  var $=CG.$, escapeHtml=CG.escapeHtml, shuffle=CG.shuffle, shake=CG.shake, openModal=CG.openModal, closeModal=CG.closeModal;
  var sfxToggle=CG.sfxToggle, sfxValidate=CG.sfxValidate, sfxReveal=CG.sfxReveal, copyText=CG.copyText;

  /* ===================== CONSTANTES ===================== */
  var W=960, H=540, CELL=4, GW=W/CELL, GH=H/CELL;
  var EMPTY=0, DIRT=1, STONE=2, LEAF=6, CORE=7;     /* LEAF : feuillage / nuage, tendre comme la terre ; CORE : acier noir, indestructible */
  var GRAVITY=520, TPS=60, DT=1/TPS;
  var FRAME_EVERY=3;               /* un échantillon toutes les 3 frames (20 /s) */
  var MAX_TICKS=TPS*12;
  var WATER_START=516, WATER_RISE_FROM=15, WATER_MIN=30;
  var MAPS=CG.botsMaps.MAPS;
  var AIM_MAX_LEN=170;             /* longueur de flèche à 100 % (unités du canvas) */
  var BOTS_ROOM_PREFIX='cgbots-';
  var MODE_LABEL={'1v1':'1 VS 1','2v2':'2 VS 2','ffa':'CHACUN POUR SOI','surv':'SURVIE CONTRE LES BOTS','koth':'ROI DE LA COLLINE','traque':'TRAQUE','chal':'DÉFI SOLO'};
  var MODE_CAP={'1v1':2,'2v2':4,'ffa':6,'surv':4,'koth':6,'traque':6};
  var BOT_MODES=['1v1','ffa','koth','traque'];            /* modes où l'hôte peut ajouter des bots */
  var KOTH_WIN=5, HILL_W=130;
  /* ===================== DÉFIS SOLO =====================
     goal : destroy (détruire tous les ennemis), survive (tenir jusqu'au dernier tour), koth (5 points de colline).
     stars : nombre de tours max pour 3, 2 et 1 étoile (destroy, koth) ; pour survive, PV restants (%). */
  /* Campagne solo : 15 défis, du tir d'entraînement au commando de 4 bots qui jouent en équipe.
     enemies : {type, dummy (cible), mover (cible qui bouge), dx (distance au joueur), hp, lv (niveau
     d'IA 0..6), weapon, ally (camp du joueur : à protéger)}.
     goal : destroy, survive, koth, reach (drapeau à atteindre), protect (détruire sans perdre l'allié).
     options : windRel (vent de face constant), rise (l'eau monte de N px par tour), fog, crates, php (PV du joueur). */
  var CHALLENGES=[
    {id:'k1', name:'Premier tir', ico:'🎯', map:'shibuya', seed:101, tank:'ranger', goal:'destroy', limit:6, stars:[1,2,6],
     enemies:[{type:'ranger', dummy:true, dx:250, hp:30}], wind:0, desc:'Une cible immobile de 30 PV. Règle l’angle et la puissance, puis tire !'},
    {id:'k2', name:'Vent de face', ico:'💨', map:'docks', seed:202, tank:'ranger', goal:'destroy', limit:6, stars:[2,4,6],
     enemies:[{type:'ranger', dummy:true, dx:240, hp:45},{type:'titan', dummy:true, dx:470, hp:50}], windRel:0.9, desc:'Deux cibles, et le vent souffle contre toi à chaque tour. Vise plus haut, tire plus fort.'},
    {id:'k3', name:'Cibles mobiles', ico:'🏃', map:'desert', seed:303, tank:'spectre', goal:'destroy', limit:11, stars:[4,7,11],
     enemies:[{type:'viper', dummy:true, mover:true, dx:230, hp:30},{type:'frelon', dummy:true, mover:true, dx:420, hp:30},{type:'ranger', dummy:true, mover:true, dx:610, hp:30}], wind:0, desc:'Trois cibles qui se déplacent un tour sur deux. Ton missile chercheur file tout seul vers la plus proche.'},
    {id:'k4', name:'Premier duel', ico:'⚔️', map:'shibuya', seed:404, tank:'titan', goal:'destroy', limit:12, stars:[4,7,12],
     enemies:[{type:'ranger', lv:0, hp:90}], desc:'Un vrai bot, encore maladroit : il tire, mais il rate souvent. Montre-lui qui commande.'},
    {id:'k5', name:'Grimpe !', ico:'🚩', map:'canyon', seed:505, tank:'ranger', weapon:'hook', goal:'reach', limit:10, stars:[3,6,10],
     enemies:[{type:'viper', lv:1, hp:70},{type:'mortier', lv:1, hp:70}], foeDmg:0.75, desc:'Plante-toi au pied du drapeau, tout en haut. Ton arme : le grappin. Deux bots essaient de te faire tomber.'},
    {id:'k6', name:'Sous les bombes', ico:'✈️', map:'moon', seed:606, tank:'bousier', goal:'survive', limit:8, stars:[70,40,1],
     enemies:[{type:'mortier', lv:5, hp:100}], strikes:true, crates:true, desc:'Une frappe aérienne te vise à chaque tour et un Mortier t’arrose. Survis 8 tours (la carapace aide).'},
    {id:'k7', name:'Le roi', ico:'👑', map:'volcano', seed:707, tank:'frelon', goal:'koth', limit:14, stars:[7,10,14],
     enemies:[{type:'viper', lv:0, hp:70},{type:'titan', lv:1}], foeDmg:0.6, desc:'Marque 5 points dans la zone du roi. Deux bots la veulent aussi.'},
    {id:'k8', name:'Marée montante', ico:'🌊', map:'reef', seed:808, tank:'drone', goal:'destroy', limit:12, stars:[5,8,12], php:80,
     enemies:[{type:'bousier', lv:0},{type:'titan', lv:0}], rise:14, foeDmg:0.45, desc:'L’eau monte à chaque tour. Toi, tu voles (80 PV pour l’occasion) ; eux, ils coulent. Tiens-les à distance.'},
    {id:'k9', name:'Escorte', ico:'🤝', map:'jungle', seed:909, tank:'mortier', goal:'protect', limit:14, stars:[6,9,14],
     enemies:[{type:'ranger', lv:3, ally:true},{type:'viper', lv:2},{type:'spectre', lv:2}], foeDmg:0.85, desc:'Un Ranger allié se bat à tes côtés : détruis les 2 bots sans le perdre. Ton dôme peut l’abriter.'},
    {id:'k10', name:'Brouillard', ico:'🌫️', map:'cave', seed:1010, tank:'phantom', goal:'destroy', limit:16, stars:[7,11,16],
     enemies:[{type:'spectre', lv:3},{type:'frelon', lv:3}], fog:true, foeDmg:0.7, desc:'Brouillard de guerre : tu ne vois que les alentours. Eux non plus… mais chaque tir trahit le tireur.'},
    {id:'k11', name:'Coup de froid', ico:'❄️', map:'ice', seed:1111, tank:'ranger', weapon:'cryo', goal:'destroy', limit:14, stars:[6,10,14],
     enemies:[{type:'titan', lv:3},{type:'bousier', lv:3}], foeDmg:0.9, desc:'Arme imposée : le Cryo. Gèle un bot pour qu’il rate son tour pendant que tu t’occupes de l’autre.'},
    {id:'k12', name:'Les doubles', ico:'🥷', map:'sky', seed:1212, tank:'viper', goal:'destroy', limit:14, stars:[5,9,14],
     enemies:[{type:'viper', lv:5, weapon:'shotgun'},{type:'viper', lv:4, hp:70, weapon:'sniper'}], desc:'Deux Vipers d’élite, tes doubles, sur les îles flottantes. Ils visent juste, anticipent tes déplacements et esquivent les frappes. Pousse-les dans le vide !'},
    {id:'k13', name:'Le Méga-Titan', ico:'👹', map:'prison', seed:1313, tank:'titan', goal:'destroy', limit:18, stars:[9,13,18], php:200,
     enemies:[{type:'boss', lv:4, hp:260, weapon:'mega'},{type:'frelon', lv:3, hp:60}], foeDmg:0.72, crates:true, desc:'Le Méga-Titan s’est évadé dans la Prison : 260 PV, méga-bombes, et il se répare. Son garde du corps le couvre. Des caisses tombent : sers-toi.'},
    {id:'k14', name:'Siège de l’Usine', ico:'🏭', map:'factory', seed:1414, tank:'bousier', goal:'survive', limit:8, stars:[55,25,1],
     enemies:[{type:'mortier', lv:5},{type:'ranger', lv:5},{type:'spectre', lv:5}], foeDmg:0.5, crates:true, desc:'Trois bots d’élite qui se coordonnent. Tiens 8 tours… ou détruis-les tous.'},
    {id:'k15', name:'Le Commando', ico:'💀', map:'canyon', seed:1515, tank:'titan', goal:'destroy', limit:22, stars:[12,17,22], php:240,
     enemies:[{type:'mortier', lv:6, dx:620, hp:85},{type:'ranger', lv:6, dx:880, hp:80},{type:'frelon', lv:6, dx:520, hp:70},{type:'spectre', lv:6, dx:760, hp:70}], foeDmg:0.46, crates:true, desc:'Le défi final. 4 bots qui jouent VRAIMENT en équipe : ils coordonnent leurs tirs, s’abritent sous le dôme, se soignent et esquivent les frappes. Tu as 240 PV et les caisses.'},

    /* ---------- CHAPITRE 2 : LA REVANCHE DU BARON ----------
       Aucune limite de tours : chaque niveau a SA condition (« cond »). Options :
       start (abscisse du joueur au départ), water (niveau de l'eau, plus bas que d'habitude : un trou d'obus ne noie pas), ammo (obus en tout), parts (morceaux à ramasser, distances au joueur), civil (à ne pas détruire),
       morph (un autre tank à chaque tour), drain / leech (PV perdus par tour, part des dégâts qui soigne),
       cup (la Coupe à voler et à ramener), base (génératrice à protéger), waves (vagues suivantes),
       beacons (balises à allumer), order (un seul ennemi vulnérable à la fois), zone (zone sûre qui rétrécit),
       back (l'ennemi revient N tours après sa mort), hearts (cœurs), vip (la seule cible qui compte),
       gen (génératrice qui protège le Baron), callAt (renforts quand il n'a plus que x % de ses PV).
       starBy : ce qui donne les étoiles (hp, ammo, civil, base, hearts), avec les seuils dans stars. */
    {id:'b1', ch:2, name:'Munitions comptées', ico:'🔸', map:'docks', seed:2101, tank:'ranger', weapon:'sniper', goal:'destroy', ammo:10, starBy:'ammo', stars:[5,3,0],
     enemies:[{type:'ranger', lv:2, hp:80},{type:'bousier', lv:1, hp:80}], foeDmg:0.6, cond:'10 obus en tout. Chaque tir, attaque ou arme spéciale en coûte un ; sauter et te réparer sont gratuits. À sec, c’est perdu.', desc:'Le Baron a vidé ta réserve : il te reste 10 obus pour détruire 2 bots. Prends ton temps, vise bien.'},
    {id:'b2', ch:2, name:'La Coupe en morceaux', ico:'🧩', map:'jungle', seed:2202, tank:'viper', weapon:'bounce', goal:'collect', start:200, parts:[-150,210,430,650], starBy:'hp', stars:[65,35,1],
     enemies:[{type:'ranger', lv:3},{type:'spectre', lv:3}], foeDmg:0.55, cond:'Touche les 4 morceaux de la Coupe. Détruire les bots n’est pas obligatoire.', desc:'La Coupe a volé en éclats dans la jungle. Ramasse ses 4 morceaux pendant que 2 bots te chassent.'},
    {id:'b3', ch:2, name:'Dommages collatéraux', ico:'🙈', map:'shibuya', seed:2303, tank:'spectre', weapon:'sniper', goal:'destroy', php:130, starBy:'civil', stars:[0,1,3],
     enemies:[{type:'titan', lv:3, hp:120},{type:'viper', lv:3},{type:'ranger', civil:true, hp:40, dx:200, acc:'cap'},{type:'frelon', civil:true, hp:40, dx:420, acc:'tophat'},{type:'spectre', civil:true, hp:40, dx:640, acc:'propeller'}], foeDmg:0.5, cond:'Un seul civil détruit, et c’est perdu. Ils paniquent et bougent un tour sur deux. (Les bots, eux, ne les blessent pas.)', desc:'Des bots se cachent au milieu des habitants de Shibuya. Détruis-les sans détruire un seul civil.'},
    {id:'b4', ch:2, name:'Métamorphose', ico:'🎭', map:'factory', seed:2404, tank:'titan', goal:'destroy', php:190, starBy:'hp', stars:[60,30,1],
     morph:[['titan','mega'],['frelon','bounce'],['mortier','airstrike'],['viper','shotgun'],['bousier','drill'],['phantom','cryo'],['ranger','napalm'],['spectre','laser']],
     enemies:[{type:'ranger', lv:2, hp:90},{type:'bousier', lv:2, hp:100},{type:'spectre', lv:3, hp:75}], foeDmg:0.42, cond:'À chaque tour, tu changes de tank et d’arme (tout est rechargé, tes PV ne bougent pas). Le suivant est annoncé.', desc:'La machine de l’Usine s’est emballée : tu changes de tank à chaque tour. 3 bots à détruire avec ce que tu as.'},
    {id:'b5', ch:2, name:'Fuite d’huile', ico:'🩸', map:'moon', seed:2505, tank:'titan', weapon:'shotgun', goal:'destroy', drain:6, leech:0.5, starBy:'hp', stars:[60,30,1],
     enemies:[{type:'viper', lv:3},{type:'mortier', lv:3},{type:'ranger', lv:3}], foeDmg:0.4, cond:'Tu perds 6 PV à chaque tour. La moitié des dégâts que tu infliges te répare : attaque pour survivre.', desc:'Ton réservoir est percé : tu te vides à chaque tour. Seuls les dégâts que tu fais te réparent.'},
    {id:'b6', ch:2, name:'Voleur volé', ico:'🏆', map:'desert', seed:2606, tank:'bousier', weapon:'hook', goal:'capture', cup:800, starBy:'hp', stars:[60,30,1],
     enemies:[{type:'ranger', lv:3},{type:'frelon', lv:3}], foeDmg:0.4, cond:'Prends la Coupe et rapporte-la à ta base. Un coup de 15 PV ou plus te la fait lâcher (ta carapace aide).', desc:'La Coupe réparée a encore disparu… dans le camp du Baron. Vole-la et ramène-la chez toi.'},
    {id:'b7', ch:2, name:'La Génératrice', ico:'🔋', map:'ice', seed:2707, tank:'mortier', weapon:'airstrike', goal:'defend', php:180, starBy:'base', stars:[60,30,1],
     enemies:[{type:'gen', dummy:true, ally:true, base:true, hp:260, dx:90, name:'GÉNÉRATRICE'},{type:'viper', lv:3, hp:60, hunt:true},{type:'ranger', lv:3, hp:75}],
     waves:[[{type:'bousier', lv:3, hp:85, hunt:true},{type:'spectre', lv:3, hp:55}],[{type:'titan', lv:3, hp:90, hunt:true},{type:'viper', lv:3, hp:55, hunt:true}]],
     foeDmg:0.3, crates:true, cond:'Si la génératrice est détruite, c’est perdu. Ton dôme peut l’abriter.', desc:'3 vagues de bots foncent sur la génératrice de l’atelier. Elle doit tenir.'},
    {id:'b8', ch:2, name:'Les balises', ico:'📡', map:'canyon', seed:2808, tank:'drone', weapon:'mines', goal:'beacons', beacons:[230,470,830], php:100, starBy:'hp', stars:[60,30,1],
     enemies:[{type:'spectre', lv:4},{type:'ranger', lv:4}], foeDmg:0.45, cond:'Touche une balise pour l’allumer. Un bot qui la touche l’éteint. Il faut les 3 allumées en même temps.', desc:'Pour appeler Pixel à l’aide, allume les 3 balises en même temps. Les bots les éteignent en passant dessus.'},
    {id:'b9', ch:2, name:'Chacun son tour', ico:'🔢', map:'volcano', seed:2909, tank:'bousier', weapon:'drill', goal:'destroy', order:true, start:250, water:518, php:200, starBy:'hp', stars:[50,25,1],
     enemies:[{type:'viper', lv:3, hp:55, num:1, dx:160},{type:'frelon', lv:3, hp:55, num:2, dx:300},{type:'mortier', lv:4, hp:60, num:3, dx:420},{type:'titan', lv:4, hp:80, num:4, dx:540}], foeDmg:0.28, crates:true, cond:'Un seul bot est vulnérable à la fois : le n° 1, puis le 2, le 3 et le 4. Les autres sont intouchables derrière leur bouclier.', desc:'4 bots, 1 seul sans bouclier. Détruis-les dans l’ordre des numéros pendant que tous te tirent dessus.'},
    {id:'b10', ch:2, name:'Le grand tournoi', ico:'🌀', map:'reef', seed:3010, tank:'frelon', weapon:'bounce', goal:'destroy', php:140, starBy:'hp', stars:[60,30,1], ffa:true, zone:{w0:900, w1:230, step:70, dmg:15},
     enemies:[{type:'titan', lv:5},{type:'viper', lv:5},{type:'spectre', lv:5},{type:'mortier', lv:5}], foeDmg:0.6, cond:'Tous contre tous, le dernier debout gagne. La zone sûre rétrécit : finir un tour en dehors coûte 15 PV, à tout le monde.', desc:'Le tournoi truqué du Baron : 5 tanks, tous ennemis, et une zone qui se referme.'},
    {id:'b11', ch:2, name:'Le gantelet', ico:'⛓️', map:'prison', seed:3111, tank:'ranger', weapon:'napalm', goal:'destroy', php:190, starBy:'hp', stars:[50,25,1],
     enemies:[{type:'viper', lv:4, hp:50, hunt:true},{type:'spectre', lv:4, hp:55, hunt:true}], waves:[[{type:'bousier', lv:4, hp:75, hunt:true},{type:'ranger', lv:4, hp:60, hunt:true}],[{type:'boss', lv:4, hp:140, hunt:true, weapon:'mega', name:'GEÔLIER'}]],
     foeDmg:0.4, crates:true, cond:'3 vagues d’affilée, sans réparation entre deux. Garde des PV pour le Geôlier.', desc:'Pixel est au fond de la Prison. 3 vagues de gardiens te séparent de lui, sans pause.'},
    {id:'b12', ch:2, name:'Les jumeaux', ico:'👯', map:'sky', seed:3212, tank:'titan', weapon:'cryo', goal:'destroy', php:180, starBy:'hp', stars:[50,25,1],
     enemies:[{type:'bousier', lv:4, back:3, hp:95, name:'CASTOR', tint:'#1f8f8f'},{type:'spectre', lv:4, back:3, hp:80, name:'POLLUX', tint:'#8f1f6f'}], foeDmg:0.5, cond:'Si l’un tombe, l’autre le ramène 3 tours plus tard. Il faut les détruire presque en même temps.', desc:'Castor et Pollux se réparent l’un l’autre. En détruire un ne suffit pas : enchaîne sur le second avant son retour.'},
    {id:'b13', ch:2, name:'Cinq cœurs', ico:'💔', map:'cave', seed:3313, tank:'viper', weapon:'laser', goal:'destroy', hearts:5, starBy:'hearts', stars:[4,2,1],
     enemies:[{type:'phantom', lv:3, hp:60},{type:'ranger', lv:3, hp:60}], cond:'Tu as 5 cœurs. Tout dégât, même une égratignure, en coûte un (un seul par tour au plus).', desc:'Ton blindage est en miettes : 5 cœurs, pas un de plus. Face à toi, 2 bots d’élite.'},
    {id:'b14', ch:2, name:'Le Général Rivet', ico:'🎖️', map:'fort', seed:3415, tank:'phantom', weapon:'airstrike', goal:'vip', start:184, water:538, php:160, starBy:'hp', stars:[50,25,1],
     enemies:[{type:'ranger', lv:6, vip:true, hp:90, dx:720, name:'GÉNÉRAL RIVET', tint:'#d4af37', acc:'crown'},{type:'titan', lv:5, back:3, hp:110, dx:192, name:'GARDE-1'},{type:'mortier', lv:5, back:3, hp:90, dx:286, name:'GARDE-2'},{type:'viper', lv:4, back:3, hp:70, dx:454, name:'GARDE-3'}], foeDmg:0.2, cond:'Seul le Général compte. Ses gardes reviennent 3 tours après leur destruction : inutile de les nettoyer.', desc:'Le cerveau du Baron s’abrite au fond de sa forteresse, derrière 3 gardes qui reviennent sans fin. Trouve un passage et détruis-le.'},
    {id:'b15', ch:2, name:'Le Baron Boulon', ico:'🎩', map:'airship', seed:3515, tank:'ranger', weapon:'mega', goal:'vip', start:218, php:220, starBy:'hp', stars:[45,20,1], callAt:0.5,
     enemies:[{type:'boss', lv:5, vip:true, hp:160, dx:640, name:'BARON BOULON', tint:'#7a0f1a', acc:'tophat', weapon:'napalm'},{type:'gen', dummy:true, gen:true, hp:40, dx:112, name:'GÉNÉRATRICE-1'},{type:'gen', dummy:true, gen:true, hp:40, dx:261, name:'GÉNÉRATRICE-2'},{type:'gen', dummy:true, gen:true, hp:40, dx:485, name:'GÉNÉRATRICE-3'},{type:'viper', lv:5, dx:336}],
     waves:[[{type:'spectre', lv:5},{type:'frelon', lv:5}]], foeDmg:0.3, crates:true, cond:'Son bouclier tient tant qu’une des 3 génératrices fonctionne. À la moitié de ses PV, il appelle des renforts.', desc:'Le Baron en personne, à bord de son dirigeable. Détruis ses 3 génératrices (l’une est dans la cale) pour faire tomber son bouclier, puis finis-le.'},

    /* ---------- CHAPITRE 3 : L'ÉCLIPSE D'OXYDE ----------
       Toujours sans limite de tours. Options en plus de celles du chapitre 2 :
       bomb (patate chaude : tours avant l'explosion, dégâts), roulette (une règle par tour, voir ROULETTE), crowd (ovation du public),
       crush (la broyeuse avance de step px par tour, un peu plus à chaque fois), exit (abscisse du drapeau), magnet (l'aimant, un tour sur deux),
       en.at (point de départ précis), boss (cataclysmes : voir bossTurn), switches (interrupteurs qui ouvrent l'armure, coins du terrain),
       lava (une chute coûte tant de PV au lieu de la partie), hide (le niveau n'apparaît qu'une fois l'étape reveal passée). */
    {id:'c1', ch:3, name:'La patate chaude', ico:'💣', map:'volcano', seed:4101, tank:'ranger', weapon:'bounce', goal:'destroy', start:250, water:518, php:200, starBy:'hp', stars:[50,25,1], bomb:{left:3, dmg:70},
     enemies:[{type:'viper', lv:5, hp:85},{type:'bousier', lv:5, hp:100},{type:'ranger', lv:5, hp:90}], foeDmg:0.45, crates:true, cond:'Une bombe passe de tank en tank : touche un ennemi pour la lui refiler. Elle saute au bout de 3 tours, et une autre arrive aussitôt.', desc:'Qualifications de la nouvelle Coupe. 3 bots d’élite, et une bombe allumée que personne ne veut garder.'},
    {id:'c2', ch:3, name:'La roulette du chaos', ico:'🎰', map:'desert', seed:4202, tank:'viper', weapon:'mega', goal:'destroy', php:190, starBy:'hp', stars:[50,25,1], roulette:true,
     enemies:[{type:'titan', lv:5, hp:95},{type:'spectre', lv:5, hp:65},{type:'mortier', lv:5, hp:65}], foeDmg:0.27, crates:true, cond:'À chaque tour, la roulette change une règle : gravité, vent, météores, explosions… La suivante est annoncée : prépare-toi.', desc:'Demi-finale. Le public a voté pour une roulette géante : la règle du jeu change à chaque tour, pour tout le monde.'},
    {id:'c3', ch:3, music:'aizo', after:'r1', name:'La finale', ico:'🏟️', map:'stadium', seed:4303, tank:'phantom', weapon:'cryo', goal:'vip', start:150, php:250, starBy:'hp', stars:[50,25,1], crowd:true,
     enemies:[{type:'boss', lv:6, vip:true, hp:265, dx:560, name:'BARON BOULON', tint:'#7a0f1a', acc:'tophat', weapon:'napalm'}],
     boss:{moves:['bolts','wave'], first:2, every:2, p2:0.5, dmg:{bolts:18, wave:20}}, foeDmg:0.5, crates:true, cond:'Le public choisit son camp : celui qui frappe le plus fort gagne une ovation. À +3, il t’aide ; à −3, il te bombarde de tomates. Le Baron annonce ses grosses attaques : esquive-les.', desc:'La finale de la Coupe, un contre un, à la loyale : toi contre le Baron Boulon, devant tout le Colisée.'},
    {id:'c4', ch:3, name:'La broyeuse', ico:'⚙️', map:'scrap', seed:4404, tank:'titan', weapon:'quake', goal:'reach', start:230, exit:916, php:170, starBy:'hp', stars:[50,25,1], hide:'r1', lava:40, crush:{x:-60, step:46, more:2},
     enemies:[{type:'bousier', lv:5, hp:110, dx:250},{type:'ranger', lv:5, hp:85, dx:470},{type:'titan', lv:5, hp:120, dx:640}], foeDmg:0.42, crates:true, cond:'Un mur de mâchoires avance à chaque tour et avale tout. Un obus dans son moteur rouge le bloque un tour. Atteins le drapeau.', desc:'OXYDE t’a jeté dans la broyeuse de la Casse. Traverse avant d’être changé en cube.'},
    {id:'c5', ch:3, name:'L’aimant', ico:'🧲', map:'scrap', seed:4517, tank:'bousier', weapon:'drill', goal:'destroy', php:190, starBy:'hp', stars:[50,25,1], hide:'r1', magnet:{x:480, y:176, r:300},
     enemies:[{type:'ranger', lv:6, hp:80, at:[688,72], fixed:true, name:'LE GRUTIER', tint:'#d8a020', acc:'cap', weapon:'airstrike'},{type:'viper', lv:5, hp:85},{type:'titan', lv:5, hp:120},{type:'frelon', lv:5, hp:85}], foeDmg:0.4, crates:true, cond:'Un tour sur deux, l’aimant de la grue soulève tout ce qui est dans son cercle, obus compris, au-dessus de la fosse. Ta carapace t’ancre au sol.', desc:'La sortie passe sous la grue d’OXYDE. Son grutier s’amuse avec un aimant géant… et une fosse juste dessous.'},
    {id:'c6', ch:3, music:'swordland', after:'r2', look:'oxyde', name:'OXYDE', ico:'🐉', map:'forge', seed:4606, tank:'ranger', weapon:'mega', goal:'vip', start:66, php:240, starBy:'hp', stars:[45,20,1], hide:'r1', lava:35,
     enemies:[{type:'oxyde', lv:5, vip:true, hp:240, at:[480,340], name:'OXYDE', tint:'#a8420a', weapon:'napalm'}],
     switches:[[[36,92],[924,92],[926,404]],[[36,92],[924,92],[34,404]]],
     boss:{moves:['rain','charge','tide','beams'], first:2, every:2, out:[2,1], p2:0.5, armor:0.1, hot:1.5, open:3, regen:true, call:[{type:'drone', lv:3, hp:35, name:'BRAISE-1', tint:'#ff8a1e'},{type:'drone', lv:3, hp:35, name:'BRAISE-2', tint:'#ff8a1e'}], dmg:{rain:44, charge:56, tide:48, beams:46}},
     foeDmg:0.6, crates:true, cond:'Son armure arrête 90 % des dégâts. Tire sur les 3 interrupteurs, dans les coins du terrain, pour l’ouvrir pendant 3 tours (chacun te rend 15 PV). Ses cataclysmes sont annoncés un tour à l’avance : lis la consigne et bouge.', desc:'Au cœur du Haut fourneau, le dragon mécanique OXYDE t’attend sur son trône. Le métal en fusion ne te tuera pas d’un coup… mais il fait très mal.'},
    {id:'c7', ch:3, music:'epic', look:'omega', name:'OXYDE-Ω', ico:'🌌', map:'final', seed:4707, tank:'ranger', weapon:'mega', goal:'vip', start:236, php:260, starBy:'hp', stars:[40,20,1], hide:'r2', lava:40,
     enemies:[{type:'omega', lv:6, vip:true, hp:850, at:[756,300], name:'OXYDE-Ω', tint:'#7a22b8', weapon:'laser'},{type:'boss', lv:5, ally:true, back:4, hp:200, at:[330,320], name:'BARON BOULON', tint:'#7a0f1a', acc:'tophat', weapon:'napalm'}],
     boss:{moves:['omega','crack','rain','charge','wave','hole','beams'], first:2, every:2, p2:0.6, p3:0.3, armor:0.3, hot:1.35, pulse:true, big:true, out:[2,1], ult:3, legs:2, regen:true, dmg:{rain:42, charge:54, beams:48, omega:80, wave:36, hole:56, ult:110, comet:30}},
     foeDmg:0.55, crates:true, cond:'Après chaque cataclysme, son cœur est à nu pendant un tour : frappe là. Le dôme du Baron est ton seul abri contre le Rayon Oméga. ULTIME : il l’annonce un tour avant, s’envole, puis s’écrase sur toi ou au centre. Fuis dès l’annonce, aucun dôme n’y résiste !', desc:'Destination finale. OXYDE a muté : trois têtes, un cœur instable, et plus aucune limite. Le Baron se bat à tes côtés.'}
  ];
  /* les chapitres de la campagne : le 2 s'ouvre quand le dernier défi du 1 est réussi */
  var CHAPTERS=[
    {n:1, name:'La Coupe des Tanks', end:'end', text:'15 défis avec leur histoire, du tir d’entraînement au Commando. Les étoiles dépendent surtout du nombre de tours.'},
    {n:2, name:'La Revanche du Baron', end:'end2', text:'15 défis, et plus aucune limite de tours : chaque niveau a sa propre condition. Lis-la bien, tout se joue là.'},
    {n:3, name:'L’Éclipse d’OXYDE', end:'end3', text:'La nouvelle Coupe des Tanks commence, et la difficulté monte d’un cran. Chaque niveau a son propre mécanisme.',
     more:[{k:'r1', text:'OXYDE a trahi le Baron et volé la Coupe. Traverse la Casse, puis monte jusqu’à sa forge.'}, {k:'r2', text:'Quelque chose est ressorti du métal. Et il n’y a plus de terrains où se cacher.'}]}
  ];
  /* règles de « La roulette du chaos » (js : chaosTurn) */
  var ROULETTE={
    low:   {ico:'🪶', name:'GRAVITÉ LUNAIRE', tip:'tout vole plus haut et plus loin'},
    boom:  {ico:'💥', name:'GROSSES EXPLOSIONS', tip:'rayon +50 %'},
    storm: {ico:'🌪️', name:'TEMPÊTE', tip:'le vent emporte les obus'},
    quick: {ico:'🔋', name:'TOUT EST RECHARGÉ', tip:'attaques et armes prêtes, pour tous'},
    heavy: {ico:'🏋️', name:'GRAVITÉ DOUBLE', tip:'tire bien plus fort'},
    meteor:{ico:'☄️', name:'PLUIE DE MÉTÉORES', tip:'évite les colonnes rouges'},
    vamp:  {ico:'🧛', name:'VAMPIRISME', tip:'les dégâts réparent le tireur'}
  };
  var ROUL_ORDER=['low','boom','storm','quick','heavy','meteor','vamp'];
  function chapterOf(c){ return c.ch||1; }
  function chapterList(n){ return CHALLENGES.filter(function(c){ return chapterOf(c)===n; }); }
  /* numéro du défi dans son chapitre (1 à 15) */
  function chalNum(c){ return chapterList(chapterOf(c)).indexOf(c)+1; }
  /* ordre des cinématiques de la campagne (les scènes sont plus bas, avec leur moteur) */
  var CINE_ORDER=['k1','k2','k3','k4','k5','k6','k7','k8','k9','k10','k11','k12','k13','k14','k15','end',
    'b1','b2','b3','b4','b5','b6','b7','b8','b9','b10','b11','b12','b13','b14','b15','end2',
    'c1','c2','c3','r1','c4','c5','c6','r2','c7','end3'];
  /* niveau de l'eau au départ : celui de la carte, sauf si le défi en fixe un autre */
  function waterOf(mapKey, ch){ return ch && ch.water || MAPS[mapKey].waterStart; }
  function chalById(id){ return CHALLENGES.filter(function(c){ return c.id===id; })[0]; }
  /* force du vent de la carte (0 : jamais de vent) */
  function windOf(mapKey){ var m=MAPS[mapKey]; return (mapKey==='prison' || mapKey==='moon' || m.indoor) ? 0 : (m.windMul||1); }
  /* bots possibles : le 1 VS 1 n'a que 2 places, les autres modes 6 tanks en tout */
  function maxBots(){
    if(BOT_MODES.indexOf(bs.mode)===-1) return 0;
    var humans=activeSeats().length;
    return Math.max(0, Math.min(3, (bs.mode==='1v1' ? 2 : MODE_CAP[bs.mode])-humans));
  }                    /* roi de la colline : 5 points pour gagner, zone au centre */
  var AI_SEAT=100;                 /* tanks pilotés par l'ordinateur : places 100, 101... */
  var AI_COLOR='#8d939c';
  var SURV_WATER_FROM=30;          /* en survie, l'eau ne monte qu'à partir du tour 30 */

  /* Personnalisation : couleur de carrosserie (hors 2 VS 2, où c'est la couleur
     d'équipe) et accessoire sur le tank. Gardée dans le navigateur. */
  var PAINTS=['#E60012','#2E6FF2','#FFE600','#7cff6e','#ff6ec7','#ff9d2f','#00e5ff','#b388ff','#f4f4f4','#3b3b3b','#d4af37','#5a2ca0','#00a86b','#b87333','#40e0d0','#ff1f8e','#1a1a2e'];
  var ACCS={none:'Aucun', crown:'👑 Couronne', horns:'😈 Cornes', cap:'🧢 Casquette', flag:'🏴‍☠️ Drapeau', halo:'😇 Auréole',
    star:'⭐ Étoile', antenna:'📡 Antenne', wings:'🪽 Ailes', skull:'💀 Crâne', flames:'🔥 Flammes',
    santa:'🎅 Bonnet de Noël', tophat:'🎩 Haut-de-forme', propeller:'🚁 Hélice', viking:'🪓 Casque viking', bolt:'⚡ Éclair', orbit:'🪐 Satellite'};
  var ACC_ORDER=['none','crown','horns','cap','flag','halo','santa','star','antenna','wings','skull','flames','tophat','propeller','viking','bolt','orbit'];
  /* Le K.O. de chacun : le mot, la couleur, le bruit et l'explosion que TOUT LE MONDE voit quand ce
     joueur détruit un tank. w : largeur du mot, snd : bruit (js/bots-fx.js), fx : ce qui arrive au
     tank (koFx). Les niveaux qui les débloquent sont dans UNLOCK (« ko_… »). */
  var KOS={
    classic:{name:'Gong', txt:'K.O.!', pal:'ko', snd:'gong', w:220, desc:'Un coup de gong, et tout est dit.'},
    couic:{name:'Jouet', txt:'COUIC!', pal:'toy', snd:'couic', w:250, fx:'stars', desc:'Ton adversaire finit comme un canard en plastique.'},
    next:{name:'Guichet', txt:'SUIVANT!', pal:'mint', snd:'ding', w:300, fx:'paper', desc:'Un coup de sonnette, son dossier vole en l’air. Personne suivante.'},
    ciao:{name:'Décollage', txt:'CIAO!', pal:'road', snd:'honk', w:240, fx:'fly', desc:'Pouêt-pouêt ! Le tank part en tournoyant dans le ciel.'},
    rip:{name:'Fantôme', txt:'R.I.P.', pal:'grave', snd:'toll', w:220, fx:'ghost', desc:'La cloche sonne, et son petit fantôme s’envole.'},
    arcade:{name:'Arcade', txt:'GAME OVER', pal:'arcade', snd:'arcade', w:350, fx:'pixel', desc:'Il éclate en gros pixels. Insère une pièce pour continuer.'},
    ole:{name:'Fiesta', txt:'OLÉ!', pal:'fiesta', snd:'ole', w:230, fx:'confetti', desc:'Fanfare, foule en délire et pluie de confettis.'},
    prout:{name:'Prout', txt:'PROUT!', pal:'gas', snd:'prout', w:270, fx:'gas', desc:'Pas de feu, pas de fumée : un énorme prout vert. Et l’épave sent encore.'}
  };
  var KO_ORDER=['classic','couic','next','ciao','rip','arcade','ole','prout'];
  function koOf(k){ return KOS.hasOwnProperty(k) ? KOS[k] : KOS.classic; }
  /* Progression (gardée sur le compte si on est connecté, sinon dans le navigateur) : de l'XP à chaque combat, des niveaux qui
     débloquent de NOUVELLES couleurs et de nouveaux accessoires (rien d'existant n'est verrouillé). */
  var UNLOCK={star:2, '#d4af37':3, antenna:3, '#5a2ca0':4, wings:4, '#00a86b':5, skull:5, flames:6,
    '#b87333':7, tophat:7, '#40e0d0':8, propeller:8, '#ff1f8e':9, viking:9, '#1a1a2e':10, bolt:10, orbit:12,
    ko_couic:2, ko_next:4, ko_ciao:6, ko_rip:8, ko_arcade:10, ko_ole:11, ko_prout:13};
  function unlockName(k){ return ACCS[k] || (k.indexOf('ko_')===0 ? '💥 K.O. « '+koOf(k.slice(3)).txt.replace(/!$/,' !')+' »' : 'une couleur'); }
  var PROG_KEY='bots_prog_v1';
  /* Une progression par compte. Chaque navigateur en garde une copie (on peut jouer hors
     connexion) et la fusionne avec celle du compte : étoiles et scènes vues, on garde le
     meilleur ; XP et stats, on ajoute seulement ce qui a été gagné ici depuis la dernière
     synchronisation (progBase). Sans compte : la copie « invité », versée au premier compte
     qui se connecte sur l'appareil. */
  var progUser='', progBase=null, progSent=null, progState='local';
  function progNum(v){ v=Math.floor(+v); return v>0 ? Math.min(v, 1e9) : 0; }
  function cleanProg(o){
    var p={xp:0, tanks:{}, chal:{}, cine:{}}, ok=/^[a-z0-9]{1,14}$/;
    if(!o || typeof o!=='object') return p;
    p.xp=progNum(o.xp);
    Object.keys(o.tanks||{}).sort().forEach(function(k){
      var s=o.tanks[k]||{}; if(ok.test(k)) p.tanks[k]={played:progNum(s.played), wins:progNum(s.wins), dmg:progNum(s.dmg), kills:progNum(s.kills)};
    });
    Object.keys(o.chal||{}).sort().forEach(function(k){ var n=Math.min(3, progNum(o.chal[k])); if(ok.test(k) && n) p.chal[k]=n; });
    Object.keys(o.cine||{}).sort().forEach(function(k){ if(ok.test(k) && o.cine[k]) p.cine[k]=1; });
    return p;
  }
  function sameProg(a, b){ return JSON.stringify(cleanProg(a))===JSON.stringify(cleanProg(b)); }
  function mergeProg(a, b, base){
    a=cleanProg(a); b=cleanProg(b); base=cleanProg(base);
    a.xp+=Math.max(0, b.xp-base.xp);
    Object.keys(b.tanks).forEach(function(k){
      var t=a.tanks[k]||(a.tanks[k]={played:0, wins:0, dmg:0, kills:0}), o=base.tanks[k]||{};
      Object.keys(t).forEach(function(f){ t[f]+=Math.max(0, b.tanks[k][f]-(o[f]||0)); });
    });
    Object.keys(b.chal).forEach(function(k){ a.chal[k]=Math.max(a.chal[k]||0, b.chal[k]); });
    Object.keys(b.cine).forEach(function(k){ a.cine[k]=1; });
    return cleanProg(a);
  }
  /* version courte pour le compte (r : numéro de l'envoi) */
  function packProg(p, r){
    var t={}; p=cleanProg(p);
    Object.keys(p.tanks).forEach(function(k){ var s=p.tanks[k]; t[k]=[s.played, s.wins, s.dmg, s.kills]; });
    return {v:1, r:r, xp:p.xp, t:t, c:p.chal, s:Object.keys(p.cine).join(' ')};
  }
  function unpackProg(d){
    var o={xp:d && d.xp, tanks:{}, chal:d && d.c, cine:{}};
    if(d){
      Object.keys(d.t||{}).forEach(function(k){ var a=d.t[k]||[]; o.tanks[k]={played:a[0], wins:a[1], dmg:a[2], kills:a[3]}; });
      String(d.s||'').split(' ').forEach(function(k){ if(k) o.cine[k]=1; });
    }
    return cleanProg(o);
  }
  function readProg(user){
    try{ return JSON.parse(localStorage.getItem(PROG_KEY+(user ? ':'+user : ''))||'null'); }catch(e){ return null; }
  }
  function storeProg(){
    var o=cleanProg(prog); if(progUser){ o.base=progBase; o.sent=progSent; }
    try{ localStorage.setItem(PROG_KEY+(progUser ? ':'+progUser : ''), JSON.stringify(o)); return true; }catch(e){ return false; }
  }
  function saveProg(){ storeProg(); if(progUser){ setProgState('wait'); clearTimeout(syncTimer); syncTimer=setTimeout(syncProg, 300); } }
  var prog=cleanProg(readProg());
  /* le joueur se connecte, se déconnecte ou change de compte */
  function progSwitch(user){
    var o=readProg(user), guest;
    progUser=user; prog=cleanProg(o); progBase=(o && o.base)||null; progSent=(o && o.sent)||null;
    if(user && !sameProg(guest=readProg(''), null)){
      prog=mergeProg(prog, guest, null);
      if(storeProg()) try{ localStorage.removeItem(PROG_KEY); }catch(e){}
    }
    setProgState(user ? 'wait' : 'local'); progShown(); syncProg();
  }
  var syncTimer=null, syncBusy=false, syncAgain=false, syncAt=0;
  function syncProg(){
    clearTimeout(syncTimer);
    if(!progUser) return;
    if(syncBusy){ syncAgain=true; return; }
    var user=progUser; syncBusy=true;
    CG.account.getData('bots').then(function(d){
      if(progUser!==user) return;
      /* l'envoi précédent était bien arrivé, seule la réponse s'était perdue */
      if(progSent && d && d.r===progSent.r) progBase=progSent.p;
      var cloud=unpackProg(d), all=mergeProg(cloud, prog, progBase), seen=!sameProg(all, prog);
      prog=all; progBase=cloud; progSent=null;
      if(seen) progShown();
      if(sameProg(all, cloud)){ storeProg(); return; }
      var sent=progSent={r:Math.random().toString(36).slice(2,10), p:cleanProg(all)};
      storeProg();
      return CG.account.setData('bots', packProg(sent.p, sent.r)).then(function(){
        if(progUser===user && progSent===sent){ progBase=sent.p; progSent=null; storeProg(); }
      });
    }).then(function(){ if(progUser===user){ syncAt=Date.now(); setProgState('ok'); } }, function(){
      if(progUser===user){ setProgState('err'); clearTimeout(syncTimer); syncTimer=setTimeout(syncProg, 30000); }
    }).then(function(){
      syncBusy=false;
      if(syncAgain || progUser!==user){ syncAgain=false; syncProg(); }
    });
  }
  /* de retour sur le jeu après un moment : on a peut-être joué sur un autre appareil */
  function syncStale(){ if(progUser && !document.hidden && /^#bots/.test(location.hash) && Date.now()-syncAt>30000) syncProg(); }
  window.addEventListener('hashchange', syncStale);
  document.addEventListener('visibilitychange', syncStale);
  window.addEventListener('online', function(){ if(progState==='err') syncProg(); });
  function progShown(){ chapSel=0; renderChallenges(); if(bs.phase==='lobby' && bs.players.length) renderProgress(); }
  function setProgState(s){
    progState=s;
    var el=$('botsProgWhere'); if(!el) return;
    el.innerHTML = s==='local' ? '💾 Progression gardée sur cet appareil. <button type="button" class="bots-prog-login">Connecte-toi</button> pour la retrouver partout.' :
      s==='err' ? '⚠️ Compte injoignable : ta progression est gardée ici et sera envoyée dès que possible.' :
      s==='ok' ? '☁️ Progression gardée sur ton compte.' : '☁️ Synchronisation avec ton compte…';
  }
  function levelOf(xp){ return Math.floor(Math.sqrt(xp/60))+1; }
  function xpFor(lvl){ return 60*(lvl-1)*(lvl-1); }
  function unlocked(key){ return !UNLOCK[key] || levelOf(prog.xp)>=UNLOCK[key]; }
  var SKIN_KEY='bots_skin_v1';

  /* Armes spéciales : une par joueur, choisie dans le lobby (5e action).
     dmg, top et r ne servent qu'à la fiche du lobby (dégâts au mieux, rayon de l'effet en px) : les
     vraies valeurs sont dans simulateTurn. */
  var WEAPONS={
    drill:{name:'Foreuse', ico:'🌀', cd:2, dmg:'30', top:30, r:26, desc:'Traverse la terre et la pierre un instant, puis explose (30 dégâts).'},
    bounce:{name:'Rebondisseuse', ico:'🏀', cd:2, short:'Rebond', dmg:'28', top:28, r:30, desc:'Rebondit 3 fois sur le terrain avant d’exploser (28 dégâts) — ou au contact d’un tank.'},
    sniper:{name:'Fusil de précision', ico:'🎯', cd:1, short:'Fusil', dmg:'24', top:24, r:14, desc:'Balle en ligne droite, sans gravité (24 dégâts). La puissance ne compte pas.'},
    airstrike:{name:'Frappe aérienne', ico:'✈️', cd:4, short:'Frappe', dmg:'3 × 18', top:54, r:26, desc:'3 obus tombent autour du point visé (18 dégâts chacun), depuis le ciel… ou le plafond à l’intérieur.'},
    napalm:{name:'Napalm', ico:'🔥', cd:3, dmg:'14 + 6 × 9', top:68, r:22, desc:'Petit obus qui répand 6 gouttes de feu autour de l’impact (14 + 9 dégâts par goutte).'},
    shotgun:{name:'Chevrotine', ico:'💨', cd:2, dmg:'5 × 10', top:50, r:14, desc:'5 plombs en éventail, courte portée (10 dégâts chacun). Terrible à bout portant.'},
    mega:{name:'Méga-bombe', ico:'💣', cd:5, short:'Méga', dmg:'40', top:40, r:80, desc:'Obus lent et lourd : énorme cratère (40 dégâts) qui fait sauter terre et pierre.'},
    laser:{name:'Laser', ico:'🔴', cd:3, dmg:'24', top:24, r:16, desc:'Rayon tout droit qui traverse le terrain sur sa route (24 dégâts au tank touché).'},
    mines:{name:'Mines', ico:'🧨', cd:3, dmg:'3 × 22', top:66, r:26, desc:'Lance 3 mines qui restent au sol jusqu’à ce qu’un tank passe dessus (22 dégâts chacune). Elles sautent aussi dans une explosion.'},
    hole:{name:'Trou noir', ico:'🕳️', cd:4, dmg:'28', top:28, r:44, desc:'À l’impact, aspire les tanks proches pendant 1 seconde, puis implose (28 dégâts).'},
    quake:{name:'Séisme', ico:'🌋', cd:4, dmg:'12 + 16', top:28, r:260, desc:'Onde de choc : 16 dégâts à tous les tanks posés au sol à moins de 260 px de l’impact, qui sont projetés en l’air.'},
    cryo:{name:'Cryo', ico:'❄️', cd:3, dmg:'18', top:18, r:30, desc:'Obus glacé (18 dégâts) : les tanks touchés sont gelés et ratent leur prochain tour.'},
    /* gadgets utilitaires : pas de dégâts, mais de quoi bouger et construire */
    pearl:{name:'Perle de téléportation', ico:'🟣', cd:3, short:'Perle', util:true, desc:'Gadget : lance une perle (en cloche, comme un obus). Là où elle touche le terrain ou un tank, tu te téléportes. Perdue si elle tombe à l’eau ou sort de la carte.'},
    hook:{name:'Grappin', ico:'🪝', cd:2, util:true, desc:'Gadget : crochet tiré tout droit (400 px, sans gravité). Sur le terrain, il te tracte jusqu’au point d’accroche (et te hisse sur le rebord). Sur un tank ennemi, c’est lui qui est tiré vers toi.'},
    ladder:{name:'Échelle', ico:'🪜', cd:3, util:true, desc:'Gadget : une échelle se dresse sous ton tank et te hisse à la verticale. La puissance règle la hauteur (50 à 240 px). Elle reste en place (on peut la détruire).'},
    bridge:{name:'Pont', ico:'🌉', cd:3, util:true, desc:'Gadget : pose un pont de planches depuis tes roues, dans la direction visée (pente de 30° au plus : ça fait aussi une rampe). La puissance règle la longueur (60 à 280 px).'}
  };
  var WEAPON_ORDER=['drill','bounce','sniper','airstrike','napalm','shotgun','mega','laser','mines','hole','quake','cryo','pearl','hook','ladder','bridge'];
  /* les bots ne prennent que des armes offensives */
  var BOT_WEAPONS=WEAPON_ORDER.filter(function(k){ return !WEAPONS[k].util; });
  function loadSkin(){
    var d={paint:PAINTS[0], acc:'none', weapon:'drill', ko:'classic'};
    try{ var o=JSON.parse(localStorage.getItem(SKIN_KEY)||'{}'); if(o && typeof o==='object') return cleanSkin(o, d); }catch(e){}
    return d;
  }
  function cleanSkin(o, d){
    d=d||{paint:PAINTS[0], acc:'none', weapon:'drill', ko:'classic'};
    return {paint:PAINTS.indexOf(o.paint)!==-1?o.paint:d.paint, acc:ACCS[o.acc]?o.acc:d.acc, weapon:WEAPONS[o.weapon]?o.weapon:d.weapon, ko:KOS.hasOwnProperty(o.ko)?o.ko:(d.ko||'classic')};
  }
  var mySkin=loadSkin();
  function saveSkin(){ try{ localStorage.setItem(SKIN_KEY, JSON.stringify(mySkin)); }catch(e){} }
  var TEAM_COLORS=['#E60012','#2E6FF2'];
  var FFA_COLORS=['#E60012','#2E6FF2','#FFE600','#7cff6e','#ff6ec7','#ff9d2f'];

  var SHOT={name:'Tir', ico:'💥', speed:640, dmg:22, r:26, wr:10, desc:'Obus standard, le même pour tous.'};
  /* Vitesse (à 100 %) et gravité de chaque projectile : une seule table, utilisée par la
     simulation de l'hôte, la visée des bots et l'aperçu de trajectoire. */
  var PROJ={plasma:{sp:760,g:0}, orb:{sp:430,g:0.35}, shot:{sp:640,g:1}, heavy:{sp:560,g:1.15}, cluster:{sp:600,g:1}, burst:{sp:660,g:1}, roller:{sp:520,g:1.25},
    drill:{sp:560,g:1}, bounce:{sp:600,g:1}, sniper:{sp:1100,g:0}, napalm:{sp:580,g:1}, pellet:{sp:820,g:0.35},
    mega:{sp:500,g:1.2}, laser:{sp:1400,g:0}, pearl:{sp:620,g:1}, hook:{sp:950,g:0},
    mortar:{sp:600,g:1}, homing:{sp:560,g:0.45}, mines:{sp:460,g:1}, hole:{sp:560,g:1}, quake:{sp:580,g:1.1}, cryo:{sp:620,g:1}};
  var WIND_ACC=120;                /* vent de force 1 : accélération horizontale des obus, px/s² (la tempête va jusqu'à 1,6) */
  /* Force du vent tirée par paliers, pour que les tours soient vraiment différents :
     calme, léger, fort, tempête. Renvoie une valeur signée (le signe = le sens). */
  var WIND_TIERS=[{p:0.2, a:0, b:0.12}, {p:0.35, a:0.2, b:0.5}, {p:0.3, a:0.6, b:1}, {p:0.15, a:1.15, b:1.6}];
  function rollWind(){
    var r=Math.random(), acc=0, tier=WIND_TIERS[0];
    for(var i=0;i<WIND_TIERS.length;i++){ acc+=WIND_TIERS[i].p; if(r<acc){ tier=WIND_TIERS[i]; break; } }
    var mag=tier.a+Math.random()*(tier.b-tier.a);
    return Math.round((Math.random()<0.5?-1:1)*mag*10)/10;
  }
  function windName(w){ var a=Math.abs(w); return a<0.15 ? 'CALME' : a<0.55 ? 'LÉGER' : a<1.1 ? 'FORT' : 'TEMPÊTE'; }
  var JUMP_MIN=0.15;
  var BOOST_R=80, BOOST_DMG=20;
  var DOME_R=74;                       /* dôme d'énergie du Mortier */
  var DRIVE_SIN=0.26, DRIVE_SPEED=150, DRIVE_DIST=170;   /* roulage au sol : flèche à moins de 15° de l'horizontale */

  /* ===================== ÉVÉNEMENTS =====================
     - un événement de PARTIE, tiré au lancement et annoncé avant le premier tour ;
     - des événements de TOUR, de temps en temps (annoncés au début du tour, comme la frappe aérienne).
     L'hôte peut les couper dans le lobby. Jamais dans les défis solo. */
  var MATCH_EVENTS={
    lowgrav:{ico:'🪶', name:'Gravité basse', desc:'Tout le monde saute plus haut et les obus vont plus loin.'},
    bigboom:{ico:'💥', name:'Explosions XXL', desc:'Les explosions sont 35 % plus larges : elles creusent et touchent plus loin.'},
    crates:{ico:'📦', name:'Pluie de caisses', desc:'Une caisse tombe presque à chaque tour (4 au plus sur la carte).'},
    storm:{ico:'🌪️', name:'Vents violents', desc:'Le vent souffle bien plus fort, et n’est jamais calme.'},
    quick:{ico:'⚡', name:'Recharge éclair', desc:'Toutes les recharges durent un tour de moins.'},
    flood:{ico:'🌊', name:'Marée montante', desc:'L’eau monte dès le tour 6 au lieu du tour 15.'},
    minefield:{ico:'🧨', name:'Champ de mines', desc:'8 mines sont posées sur la carte dès le départ. Elles sautent au passage de n’importe quel tank.'},
    vampire:{ico:'🧛', name:'Vampirisme', desc:'Chaque tank récupère 25 % des dégâts qu’il inflige aux autres.'}
  };
  var MATCH_EVENT_KEYS=Object.keys(MATCH_EVENTS);
  var TURN_EVENTS={
    meteor:{ico:'☄️', name:'PLUIE DE MÉTÉORITES', desc:'5 météorites vont tomber sur les points marqués.'},
    thunder:{ico:'⚡', name:'ORAGE', desc:'La foudre va frapper les 3 points marqués.'},
    airdrop:{ico:'🎁', name:'LARGAGE', desc:'3 caisses tombent du ciel.'},
    tremor:{ico:'🫨', name:'SECOUSSE', desc:'Pendant le tour, le sol tremble : tous les tanks posés au sol sautent et perdent 8 PV.'},
    /* très, très rare : on est prévenu un tour à l'avance… */
    catwarn:{ico:'⚠️', name:'DANS 1 TOUR… IL ARRIVE', desc:'Quelque chose approche. Personne n’y survivra.'},
    cat:{ico:'😼', name:'IL EST LÀ', desc:'Le chat tombe du ciel.'}
  };
  var CAT_CHANCE=0.004;     /* par tour, à partir du tour 3, une fois par partie au plus */

  /* Tampons pour se chambrer pendant le combat : [clé, texte, encre (r rouge, b bleu, v vert, n noir)] */
  var STAMPS=[['rate','RATÉ\u00a0!','r'],['meme','MÊME PAS MAL','b'],['gg','GG','v'],['ez','EZ','r'],['cheh','CHEH\u00a0!','r'],['facile','TROP FACILE','n'],['skill','SKILL ISSUE','r'],
    ['qui','TU VISES QUI\u00a0?','b'],['mamie','MA MAMIE VISE MIEUX','r'],['tuto','TU VEUX UN TUTO\u00a0?','b'],['presque','PRESQUE\u00a0!','v'],['dodo','FAIS DODO','b'],['pleure','PLEURE PAS','b'],
    ['ratio','RATIO','r'],['lag','C’EST LE LAG\u00a0?','n'],['yeux','LES YEUX FERMÉS','n'],['merci','MERCI POUR L’XP','v'],['oups','OUPS, PARDON','v'],['zzz','ZZZZ…','n'],['desins','DÉSINSTALLE','r']];
  var STAMP_WAIT=2500;             /* un tampon toutes les 2,5 s au plus */
  function stampOf(k){ return STAMPS.filter(function(q){ return q[0]===k; })[0]; }
  /* Raccourcis clavier (modifiables, gardés dans le navigateur). On compare e.code
     (la touche physique) : ça marche en AZERTY comme en QWERTY. */
  var KEY_ACTIONS=[['move','🦘 Saut'],['shot','💥 Tir'],['atk','⚔️ Attaque du tank'],['surv','🛡️ Survie du tank'],['spec','🎁 Arme spéciale'],['gad','🎒 Gadget bonus (caisse)'],
    ['lock','✅ Valider'],['zoom','🔍 Zoom / vue d’ensemble'],['rewatch','⏪ Revoir le tour'],['taunt','😤 Chambrer']];
  var KEY_DEFAULT={move:{code:'Digit1',label:'1'}, shot:{code:'Digit2',label:'2'}, atk:{code:'Digit3',label:'3'}, surv:{code:'Digit4',label:'4'},
    spec:{code:'Digit5',label:'5'}, gad:{code:'Digit6',label:'6'}, lock:{code:'Enter',label:'Entrée'}, zoom:{code:'KeyV',label:'V'}, rewatch:{code:'KeyR',label:'R'}, taunt:{code:'KeyT',label:'T'}};
  var KEYS_KEY='bots_keys_v1';
  function loadKeys(){
    var k=JSON.parse(JSON.stringify(KEY_DEFAULT));
    try{ var o=JSON.parse(localStorage.getItem(KEYS_KEY)||'{}'); Object.keys(k).forEach(function(a){ if(o[a] && typeof o[a].code==='string') k[a]={code:o[a].code, label:String(o[a].label||o[a].code).slice(0,12)}; }); }catch(e){}
    return k;
  }
  var keys=loadKeys();
  function saveKeys(){ try{ localStorage.setItem(KEYS_KEY, JSON.stringify(keys)); }catch(e){} }

  /* Fourchette de dégâts affichée sous chaque action : une explosion fait de 35 %
     (au bord) à 100 % (en plein dessus) de ses dégâts. */
  function rng(d){ return Math.round(d*0.35)+'–'+d; }
  var DMG_TXT={
    move:'Déplacement', shot:rng(22), heavy:rng(55), cluster:rng(20)+' + 4×'+rng(12), burst:'3 × '+rng(13), roller:rng(34), zap:'22 (+10 rebond)',
    barrage:'4 × '+rng(15), homing:rng(26), plasma:'3 × '+rng(11), orb:rng(24), fly:'Décolle et reste en l’air', dash:'Malédiction 5 × 6 PV',
    repair:'+35 PV', carapace:'−66 % dégâts', rampart:'Mur de pierre', boost:'Grand saut + onde '+rng(20), tele:'Jusqu’à 340 px', bunker:'Bloque les obus (1 tour)', siphon:'Vole 20 PV',
    drill:rng(30), bounce:rng(28), sniper:rng(24), airstrike:'3 × '+rng(18), napalm:rng(14)+' + 6×'+rng(9), shotgun:'5 × '+rng(10), mega:rng(40), laser:'24',
    mines:'3 × '+rng(22), hole:rng(28), quake:rng(12)+' + 16 (onde)', cryo:rng(18)+' + gel',
    pearl:'Téléportation', hook:'Se tracter / attirer', ladder:'Monte de 50 à 240 px', bridge:'Pont ou rampe'
  };

  /* Les trois tanks. jump = vitesse max du saut ; mass réduit le recul. */
  var TANKS={
    titan:{
      name:'TITAN', role:'Lourd', hp:160, w:36, h:20, jump:355, mass:1.6,
      stats:{hp:1, speed:0.68, power:1},
      atk:{key:'heavy', name:'Obus lourd', ico:'☄️', cd:3, aim:true,
           desc:'Énorme obus : 55 dégâts, grosse explosion qui perce la pierre.'},
      surv:{key:'rampart', name:'Rempart', ico:'🧱', cd:3, aim:true,
            desc:'Fait surgir un mur de pierre là où pointe la flèche.'}
    },
    ranger:{
      name:'RANGER', role:'Équilibré', hp:115, w:28, h:17, jump:360, mass:1,
      stats:{hp:0.68, speed:0.72, power:0.6},
      atk:{key:'cluster', name:'Fragmentation', ico:'🎆', cd:2, aim:true,
           desc:'Obus qui éclate en 4 fragments à l’impact.'},
      surv:{key:'repair', name:'Réparation', ico:'🔧', cd:3, aim:false,
            desc:'Répare 35 PV, immédiatement.'}
    },
    viper:{
      name:'VIPER', role:'Rapide', hp:88, w:22, h:14, jump:410, mass:0.7,
      stats:{hp:0.45, speed:1, power:0.45},
      atk:{key:'burst', name:'Rafale', ico:'🔫', cd:1, aim:true,
           desc:'3 petits obus tirés en rafale (13 dégâts chacun), qui creusent bien la terre et entament la pierre.'},
      surv:{key:'boost', name:'Propulsion', ico:'🚀', cd:2, aim:true,
            desc:'Saut surpuissant pour traverser la carte, dégâts subis réduits de moitié ce tour. À l’atterrissage, onde de choc : jusqu’à 20 dégâts aux ennemis à moins de 80 px, projetés en l’air.'}
    }
  };
  /* deux robots de plus, façon « bots de combat » : cockpit-écran lumineux, blindage, pattes ou rotors */
  TANKS.bousier={
    name:'BOUSIER', role:'Tank', hp:140, w:32, h:20, jump:345, mass:1.4,
    stats:{hp:0.88, speed:0.64, power:0.8},
    atk:{key:'roller', name:'Boule de démolition', ico:'🎳', cd:2, aim:true,
         desc:'Lourde boule qui rebondit 5 fois en creusant de larges tranchées, puis explose (34 dégâts) en laissant un gros cratère.'},
    surv:{key:'carapace', name:'Carapace', ico:'🛡️', cd:3, aim:false,
          desc:'Se referme : dégâts subis réduits des 2/3 ce tour, et rien ne peut le repousser.'}
  };
  TANKS.frelon={
    name:'FRELON', role:'Drone', hp:90, w:24, h:16, jump:390, mass:0.8,
    stats:{hp:0.5, speed:0.92, power:0.55},
    atk:{key:'zap', name:'Arc électrique', ico:'⚡', cd:2, aim:false,
         desc:'Foudroie l’ennemi le plus proche à moins de 210 px (22 dégâts), l’arc rebondit sur un 2e (10). Traverse les murs.'},
    surv:{key:'tele', name:'Téléportation', ico:'🌀', cd:3, aim:true,
          desc:'Se téléporte là où pointe la flèche (jusqu’à 340 px).'}
  };
  /* et deux de plus : l'artilleur et le furtif */
  TANKS.mortier={
    name:'MORTIER', role:'Artillerie', hp:125, w:32, h:19, jump:350, mass:1.3,
    stats:{hp:0.78, speed:0.66, power:0.85},
    atk:{key:'barrage', name:'Barrage', ico:'🎇', cd:2, aim:true,
         desc:'4 obus en cloche, de plus en plus loin (15 dégâts chacun) : idéal pour arroser une zone.'},
    surv:{key:'bunker', name:'Dôme d’énergie', ico:'🛡️', cd:3, aim:false,
          desc:'Bulle d’énergie de 74 px autour du Mortier pendant ce tour : tout obus ennemi qui y entre explose contre la paroi (le Mortier et ses alliés à l’intérieur sont à l’abri). Ses propres tirs sortent sans problème, et rien n’est posé sur le terrain.'}
  };
  TANKS.spectre={
    name:'SPECTRE', role:'Furtif', hp:95, w:26, h:15, jump:380, mass:0.85,
    stats:{hp:0.55, speed:0.88, power:0.6},
    atk:{key:'homing', name:'Missile chercheur', ico:'🚀', cd:2, aim:true,
         desc:'Missile léger qui, après un court vol, file vers l’ennemi le plus proche (26 dégâts).'},
    surv:{key:'siphon', name:'Siphon', ico:'🧛', cd:3, aim:false,
          desc:'Vole 20 PV à l’ennemi le plus proche (moins de 230 px, à travers les murs) et se soigne d’autant.'}
  };
  /* le boss de la Survie (toutes les 5 vagues) : jamais choisi par un joueur */
  TANKS.boss={
    name:'MÉGA-TITAN', role:'Boss', hp:380, w:52, h:28, jump:300, mass:3, boss:true,
    stats:{hp:1, speed:0.3, power:1},
    atk:{key:'heavy', name:'Obus lourd', ico:'☄️', cd:2, aim:true, desc:'Énorme obus.'},
    surv:{key:'repair', name:'Réparation', ico:'🔧', cd:4, aim:false, desc:'Répare 35 PV.'}
  };
  /* chapitre 2 : la génératrice (à protéger, ou qui alimente un bouclier). Elle ne bouge pas et ne tire pas. */
  TANKS.gen={
    name:'GÉNÉRATRICE', role:'Structure', hp:200, w:40, h:32, jump:0, mass:20, fixed:true,
    stats:{hp:1, speed:0, power:0},
    atk:{key:'none', name:'—', ico:'🔋', cd:0, aim:false, desc:''},
    surv:{key:'none', name:'—', ico:'🔋', cd:0, aim:false, desc:''}
  };
  /* chapitre 3 : OXYDE, le dragon mécanique, puis sa mutation (dessin : js/bots-boss.js). Il ne saute pas : il charge.
     still : il ne se déplace pas tout seul ; tall : ce qui dépasse au-dessus de sa boîte ; mz : hauteur de la gueule */
  TANKS.oxyde={
    name:'OXYDE', role:'Boss', hp:300, w:64, h:40, jump:0, mass:6, boss:true, still:true, tall:36, mz:14,
    stats:{hp:1, speed:0, power:1},
    atk:{key:'heavy', name:'Boule de feu', ico:'🔥', cd:2, aim:true, desc:'Énorme boule de feu.'},
    surv:{key:'none', name:'—', ico:'🐉', cd:0, aim:false, desc:''}
  };
  TANKS.omega={
    name:'OXYDE-Ω', role:'Boss', hp:420, w:88, h:55, jump:0, mass:9, boss:true, still:true, tall:52, mz:20,
    stats:{hp:1, speed:0, power:1},
    atk:{key:'heavy', name:'Boule de plasma', ico:'🟣', cd:1, aim:true, desc:'Énorme boule de plasma.'},
    surv:{key:'none', name:'—', ico:'🐉', cd:0, aim:false, desc:''}
  };
  /* deux nouveaux : le Drone qui vole (très fragile) et le Phantom qui traverse tout */
  TANKS.drone={
    name:'DRONE', role:'Volant', hp:45, w:26, h:14, jump:390, mass:0.6,
    stats:{hp:0.12, speed:1, power:0.5},
    atk:{key:'plasma', name:'Rafale plasma', ico:'🔷', cd:1, aim:true,
         desc:'3 traits de plasma tirés tout droit, sans gravité ni vent (11 dégâts chacun). Courte portée : ils s’éteignent au bout de 420 px.'},
    surv:{key:'fly', name:'Vol', ico:'🛸', cd:2, aim:true,
          desc:'Le Drone décolle en ligne droite dans la direction visée (jusqu’à 420 px, il s’arrête contre un obstacle) et RESTE EN L’AIR, aussi longtemps que tu veux : en vol, l’action Saut devient « Voler » (déplacement libre en ligne droite ; vise le sol pour atterrir). Mais le moindre dégât le fait tomber (doucement, sans dégâts de chute).'}
  };
  TANKS.phantom={
    name:'PHANTOM', role:'Spectral', hp:100, w:28, h:16, jump:370, mass:0.9,
    stats:{hp:0.6, speed:0.85, power:0.6},
    atk:{key:'orb', name:'Orbe spectral', ico:'🔮', cd:2, aim:true,
         desc:'Orbe lent qui traverse le terrain sans le toucher et n’explose que sur un tank, ou au bout de 2,4 s (24 dégâts).'},
    surv:{key:'dash', name:'Ruée spectrale', ico:'👻', cd:5, aim:true,
          desc:'Le Phantom fonce en ligne droite jusqu’à 500 px en traversant murs, tanks et obus. Il est intangible et immortel pendant tout le tour. Chaque ennemi traversé est maudit : il perd 6 PV au début de chacun des 5 tours suivants.'}
  };
  /* fiche du lobby : version courte des compétences les plus longues à expliquer (le texte complet
     reste affiché en combat, sous les actions) */
  var SHORT_DESC={
    boost:'Saut surpuissant, dégâts subis réduits de moitié ce tour. L’atterrissage fait une onde de choc : jusqu’à 20 dégâts autour de toi.',
    bunker:'Bulle d’énergie pendant ce tour : les obus ennemis explosent contre la paroi, les tiens sortent. Tes alliés à l’intérieur sont à l’abri.',
    plasma:'3 traits tirés tout droit, sans gravité ni vent (11 dégâts chacun). Courte portée : 420 px.',
    orb:'Orbe lent qui traverse le terrain et n’explose que sur un tank, ou au bout de 2,4 s.',
    fly:'Décolle dans la direction visée (420 px au plus) et reste en l’air aussi longtemps que tu veux. Le moindre dégât le fait tomber.',
    dash:'Fonce jusqu’à 500 px à travers murs, tanks et obus, intouchable pendant ce tour. Chaque ennemi traversé perd 6 PV par tour pendant 5 tours.'
  };
  var TANK_ORDER=['titan','ranger','viper','bousier','frelon','mortier','spectre','drone','phantom'];
  var CUP_DROP=15;                     /* un coup d'au moins 15 PV fait lâcher la Coupe */
  var FLY_SPEED=380, DASH_SPEED=760, CURSE_TURNS=5, CURSE_DMG=6;

  /* ===================== TERRAIN ===================== */
  function newGrid(){ return new Uint8Array(GW*GH); }
  /* RLE : [valeur, longueur, valeur, longueur...] */
  function gridEncode(g){
    var out=[], cur=g[0], n=0;
    for(var i=0;i<g.length;i++){
      if(g[i]===cur) n++;
      else { out.push(cur,n); cur=g[i]; n=1; }
    }
    out.push(cur,n);
    return out;
  }
  function gridDecode(arr){
    var g=newGrid(), k=0;
    for(var i=0;i<arr.length;i+=2){
      var v=arr[i], n=arr[i+1];
      for(var j=0;j<n && k<g.length;j++) g[k++]=v;
    }
    return g;
  }
  /* Explosion : la terre part dans le rayon r, la pierre seulement dans wr. */
  function carve(g, x, y, r, wr){
    var cx0=Math.floor((x-r)/CELL), cx1=Math.floor((x+r)/CELL);
    var cy0=Math.floor((y-r)/CELL), cy1=Math.floor((y+r)/CELL);
    for(var cy=Math.max(0,cy0);cy<=Math.min(GH-1,cy1);cy++){
      for(var cx=Math.max(0,cx0);cx<=Math.min(GW-1,cx1);cx++){
        var px=cx*CELL+CELL/2, py=cy*CELL+CELL/2;
        var d2=(px-x)*(px-x)+(py-y)*(py-y);
        var i=cy*GW+cx;
        if((g[i]===DIRT || g[i]===LEAF) && d2<=r*r) g[i]=EMPTY;
        else if(g[i]>=STONE && g[i]!==CORE && d2<=wr*wr) g[i]=EMPTY;
      }
    }
    cleanCrumbs(g, cx0-3, cy0-3, cx1+3, cy1+3);
  }
  /* après un trou : les petits amas isolés (6 cases au plus) qui restent en l'air
     disparaissent — sinon un tank reste coincé sur 1 ou 2 pixels de mur */
  var CRUMB_MAX=6;
  function cleanCrumbs(g, x0, y0, x1, y1){
    x0=Math.max(0,x0); y0=Math.max(0,y0); x1=Math.min(GW-1,x1); y1=Math.min(GH-1,y1);
    var seen={}, id=0;
    for(var cy=y0;cy<=y1;cy++) for(var cx=x0;cx<=x1;cx++){
      var i=cy*GW+cx;
      if(g[i]===EMPTY || seen[i]) continue;
      id++;
      var comp=[i], stack=[i], big=false; seen[i]=id;
      while(stack.length && !big){
        var j=stack.pop(), jx=j%GW, jy=(j-jx)/GW;
        var nb=[jx>0?j-1:-1, jx<GW-1?j+1:-1, jy>0?j-GW:-1, jy<GH-1?j+GW:-1];
        for(var k=0;k<4;k++){
          var n=nb[k];
          if(n<0 || g[n]===EMPTY) continue;
          if(seen[n]){ if(seen[n]!==id){ big=true; break; } continue; }   /* touche un grand bloc déjà vu */
          seen[n]=id; comp.push(n); stack.push(n);
          if(comp.length>CRUMB_MAX){ big=true; break; }
        }
      }
      if(!big) comp.forEach(function(q){ g[q]=EMPTY; });
    }
  }
  /* ===================== SIMULATION (hôte) ===================== */
  function solidPx(g, px, py){
    if(px<0||px>=W) return true;            /* bords de la carte : murs invisibles */
    if(py<0||py>=H) return false;
    return g[Math.floor(py/CELL)*GW+Math.floor(px/CELL)]!==EMPTY;
  }
  function boxHits(g, x, y, w, h){
    var x0=x-w/2, x1=x+w/2-0.01, y0=y-h/2, y1=y+h/2-0.01;
    if(x0<0||x1>=W) return true;
    var cx0=Math.floor(x0/CELL), cx1=Math.floor(x1/CELL);
    var cy0=Math.max(0,Math.floor(y0/CELL)), cy1=Math.min(GH-1,Math.floor(y1/CELL));
    for(var cy=cy0;cy<=cy1;cy++) for(var cx=cx0;cx<=cx1;cx++){
      if(g[cy*GW+cx]!==EMPTY) return true;
    }
    return false;
  }
  function tankSpec(t){ return TANKS[t.type]; }
  /* PV max (le boss de la Survie en a plus à chaque apparition) */
  function maxHp(t){ return t.maxHp || TANKS[t.type].hp; }
  function aimVec(a){ return {x:Math.cos(a), y:-Math.sin(a)}; }
  function clamp(v,a,b){ return Math.max(a,Math.min(b,v)); }
  /* Frappe aérienne : point visé (en 2D) devant le tank, d'autant plus loin que la flèche est longue. */
  function airTarget(t, a, p){
    var s=tankSpec(t), v=aimVec(a), dist=60+clamp(p,0,1)*420;
    return {x:clamp(t.x+v.x*dist, 20, W-20), y:clamp(t.y-s.h/2+v.y*dist, 10, H-10)};
  }
  /* Hauteur de largage d'un obus de la frappe : on remonte depuis le point visé jusqu'au
     premier obstacle (plafond, plancher de l'étage du dessus). À ciel ouvert : depuis le ciel.
     Avant, sur la Prison, les obus s'écrasaient sur le toit. */
  function airDropY(g, x, ty){
    var y=clamp(ty===undefined ? 0 : ty, 4, H-4);
    while(y>4 && solidPx(g, x, y)) y-=CELL;          /* point visé dans le sol : on en sort */
    while(y>4 && !solidPx(g, x, y-CELL)) y-=CELL;    /* on monte jusqu'au plafond */
    return y<=4 ? -10 : y+2;
  }

  /* Pose un tank : on part du point de départ et on descend jusqu'au sol. */
  function dropTank(g, t, x, y0){
    var s=tankSpec(t);
    t.x=clamp(x, s.w/2+2, W-s.w/2-2);
    t.y=y0;
    while(boxHits(g,t.x,t.y,s.w,s.h) && t.y>s.h) t.y-=2;
    for(var i=0;i<H;i++){
      if(boxHits(g,t.x,t.y+1,s.w,s.h)) break;
      t.y++;
    }
  }

  /* Simule un tour complet. state = {grid, tanks, waterY}, actions[seat] = {kind,a,p}.
     Modifie state et renvoie {frames, events, stats}. */
  var CRUSH_EYE=214;                                      /* hauteur du moteur de la broyeuse */
  /* tout ce qui est derrière les mâchoires a été broyé */
  function eatColumns(g, q){
    var c0=q.dir>0 ? 0 : Math.floor(q.x/CELL), c1=q.dir>0 ? Math.min(GW-1, Math.floor(q.x/CELL)) : GW-1;
    for(var cx=Math.max(0,c0);cx<=c1;cx++) for(var cy=0;cy<GH;cy++) g[cy*GW+cx]=EMPTY;
  }
  function simulateTurn(state, actions){
    /* gadget bonus (caisse) : utilisé une fois, comme une arme spéciale sans recharge */
    actions=Object.assign({}, actions);
    (state.tanks||[]).forEach(function(t){
      var a=actions[t.seat];
      if(a && a.kind==='gad'){
        if(t.bonusGad && WEAPONS[t.bonusGad]){ actions[t.seat]={kind:'spec', a:a.a, p:a.p, wk:t.bonusGad, bonus:true}; t.bonusGad=null; }
        else actions[t.seat]={kind:'pass', a:a.a, p:0};
      }
    });
    var g=state.grid, tanks=state.tanks, waterY=state.waterY, GRAV=GRAVITY*(state.grav||1), WIND=(state.wind||0)*WIND_ACC;
    var events=[], frames=[], projs=[], spawns=[], nextId=1;
    var dmgDealt={}, kills={};
    var tick=0;

    function ev(e){ e.t=tick; events.push(e); }
    function addProj(owner, x, y, vx, vy, spec){
      ev({type:'proj', id:nextId, k:spec.kind||'shot', o:owner});
      var ot=tanks.filter(function(o){ return o.seat===owner; })[0];
      if(ot && ot.dblShot) spec=Object.assign({}, spec, {dmg:spec.dmg*2});
      projs.push({id:nextId++, owner:owner, x:x, y:y, vx:vx, vy:vy, age:0,
        dmg:spec.dmg, r:spec.r, wr:spec.wr, grav:spec.grav===undefined?1:spec.grav, frag:!!spec.frag, kind:spec.kind||'shot',
        drill:spec.drill||0, bounces:spec.bounces||0, life:spec.life||0, fire:!!spec.fire, laser:!!spec.laser, dig:!!spec.dig,
        fx:spec.fx||null, homing:!!spec.homing, phase:!!spec.phase, fizz:!!spec.fizz, util:spec.util||null});
    }
    function muzzle(t, a){
      var s=tankSpec(t), v=aimVec(a);
      return {x:t.x+v.x*(s.w/2+4), y:t.y-s.h/2-(s.mz||0)+v.y*(s.w/2+4)};
    }
    /* force : la noyade, la fuite d'huile, la zone toxique (ni bouclier, ni cœurs, ni réduction) */
    function damageTank(t, amount, owner, force){
      if(!t.alive || amount<=0 || ((t.ghost || t.rush || t.sky || t.dive) && !force)) return;      /* Phantom en ruée : immortel ce tour ; dragon dans le ciel : hors d'atteinte */
      var from=(owner!==undefined && owner!==t.seat) ? tanks.filter(function(o){ return o.seat===owner; })[0] : null;
      if(!force){
        if(t.civil && (!from || from.ai)) return;                   /* un civil : seuls les tirs du joueur le blessent */
        if(t.inv){ if(t.invT!==tick){ t.invT=tick; ev({type:'immune', seat:t.seat}); } return; }
        if(t.heart && t.hitT) return;                               /* cœurs : un seul par tour */
      }
      /* Drone en vol stationnaire : touché, il tombe (doucement) */
      if(t.hover){ t.hover=false; t.soft=true; t.grounded=false; t.fly=null; ev({type:'downed', seat:t.seat}); }
      /* défis : les bots d'un commando tapent moins fort qu'un joueur (ils sont plusieurs) */
      if(from && from.dmgMul) amount=Math.max(1, Math.round(amount*from.dmgMul));
      /* armure d'un boss : presque rien ne passe ; cœur à nu : ça fait plus mal */
      if(t.armor!==undefined && !force){
        amount=Math.max(1, Math.round(amount*t.armor));
        if(t.armor<0.5 && !(tick-t.clang<24)){ t.clang=tick; ev({type:'clang', seat:t.seat}); }
      }
      if(t.shielded && !force) amount=Math.round(amount*(t.shieldF||0.5));
      if(t.heart && !force){ amount=t.heart; t.hitT=true; }
      amount=Math.min(amount, t.hp);
      t.hp-=amount;
      if(t.carry && (amount>=CUP_DROP || t.hp<=0)) dropCup(t);
      ev({type:'dmg', seat:t.seat, n:amount, by:owner});
      /* patate chaude : celui qui la porte la refile à l'ennemi qu'il touche (une fois par tour) */
      if(bomb && from && !bomb.moved && from.seat===bomb.seat && from.team!==t.team && t.hp>0){ bomb.seat=t.seat; bomb.moved=true; ev({type:'bombpass', from:from.seat, seat:t.seat}); }
      if(owner!==undefined && owner!==t.seat){ dmgDealt[owner]=(dmgDealt[owner]||0)+amount; }
      /* événement « Vampirisme » : l'attaquant récupère 25 % des dégâts */
      if(from && from.alive && (state.vamp || from.leech)){
        var vh=Math.min(Math.round(amount*(from.leech || 0.25)), maxHp(from)-from.hp); if(vh>0){ from.hp+=vh; ev({type:'heal', seat:from.seat, n:vh}); }
      }
      if(t.hp<=0){
        t.alive=false; t.hp=0;
        ev({type:'kill', seat:t.seat, by:owner});
        if(owner!==undefined && owner!==t.seat) kills[owner]=(kills[owner]||0)+1;
      }
    }
    function blast(pr, cr, cwr){ explode(pr.x, pr.y, pr.r, pr.wr, pr.dmg, pr.owner, cr, cwr, pr.kind); }
    function explode(x, y, r, wr, dmg, owner, cr, cwr, k){
      /* attaques d'un boss : elles ne touchent pas son camp, et creusent peu */
      var mine=/^(missile|bolt|void|nuke|comet)$/.test(k||'') ? seatTank(owner) : null;
      var bm=state.boomMul||1;
      r*=bm; wr*=bm;
      /* cr / cwr : creusement plus large que la zone de dégâts (boule de démolition) */
      cr=(cr||0)*bm; cwr=(cwr||0)*bm;
      var kr=mine && k!=='void' ? r*(k==='comet' ? 0.7 : 0.42) : Math.max(r, cr), kwr=Math.max(wr, cwr);
      carve(g, x, y, kr, kwr);
      hitThings(x, y, r, owner);
      ev({type:'boom', x:Math.round(x), y:Math.round(y), r:kr, wr:kwr, o:owner, k:k, vr:mine && r>40 ? Math.round(k==='nuke' ? r*1.35 : r) : undefined});      /* k : l'arme (effets à l'écran) */
      /* les mines prises dans le souffle sautent au tick suivant (réaction en chaîne) */
      mines.forEach(function(mn){ if(!mn.trig && Math.hypot(mn.x-x, mn.y-y)<r+6) mn.trig=true; });
      tanks.forEach(function(t){
        if(!t.alive || t.ghost || (mine && t.team===mine.team)) return;
        var s=tankSpec(t);
        var dx=t.x-x, dy=t.y-y, dist=Math.sqrt(dx*dx+dy*dy);
        var d=Math.max(0, dist-Math.max(s.w,s.h)*0.45);
        if(d>=r) return;
        var f=1-d/r;
        damageTank(t, Math.round(dmg*(0.35+0.65*f)), owner);
        var nx=dist>0.01?dx/dist:0, ny=dist>0.01?dy/dist:-1;
        if(t.anchored) return;
        var imp=(160+260*f)/s.mass;
        t.vx+=nx*imp; t.vy+=ny*imp-120*f/s.mass;
        t.grounded=false; t.bumped=true; t.bounces=0;
      });
    }

    /* Arc électrique : ennemi le plus proche (à travers les murs), puis un rebond */
    function foeOf(a, b){ return b!==a && b.alive && !b.civil && !b.inv && (a.team===undefined || b.team!==a.team); }
    function zap(t){
      var pts=[[Math.round(t.x), Math.round(t.y-tankSpec(t).h/2)]], hit=[];
      function nearest(from, range){
        var best=null, bd=range;
        tanks.forEach(function(o){
          if(!foeOf(t,o) || hit.indexOf(o)!==-1) return;
          var d=Math.hypot(o.x-from.x, o.y-from.y);
          if(d<bd){ bd=d; best=o; }
        });
        return best;
      }
      var a=nearest(t, 210);
      if(!a){ ev({type:'zap', pts:pts.concat([[pts[0][0]+(Math.cos(t.aim)>=0?60:-60), pts[0][1]-20]])}); return; }
      hit.push(a); pts.push([Math.round(a.x), Math.round(a.y)]);
      damageTank(a, 22*(t.dblShot?2:1), t.seat);
      var b=nearest(a, 150);
      if(b){ hit.push(b); pts.push([Math.round(b.x), Math.round(b.y)]); damageTank(b, 10*(t.dblShot?2:1), t.seat); }
      ev({type:'zap', pts:pts});
    }
    /* Siphon (Spectre) : vole des PV à l'ennemi le plus proche, à travers les murs */
    function siphon(t){
      var best=null, bd=230, s=tankSpec(t);
      tanks.forEach(function(o){ if(!foeOf(t,o)) return; var d=Math.hypot(o.x-t.x, o.y-t.y); if(d<bd){ bd=d; best=o; } });
      var from=[Math.round(t.x), Math.round(t.y-s.h/2)];
      if(!best){ ev({type:'siphon', pts:[from, [from[0]+(Math.cos(t.aim)>=0?50:-50), from[1]-16]]}); return; }
      var before=best.hp;
      damageTank(best, 20, t.seat);
      var got=before-best.hp, heal=Math.min(got, maxHp(t)-t.hp);
      ev({type:'siphon', pts:[[Math.round(best.x), Math.round(best.y)], from]});
      if(heal>0){ t.hp+=heal; ev({type:'heal', seat:t.seat, n:heal}); }
    }
    /* Dôme d'énergie (Mortier) : pendant ce tour, tout obus ennemi qui entre dans la
       bulle explose contre sa paroi. Rien n'est posé sur le terrain. */
    var domes=[];
    function bunker(t){
      var s=tankSpec(t), dm={x:t.x, y:t.y-s.h/2, r:DOME_R, seat:t.seat, team:t.team};
      domes.push(dm);
      ev({type:'dome', x:Math.round(dm.x), y:Math.round(dm.y), r:DOME_R, seat:t.seat});
    }
    function projTeam(pr){
      var ot=tanks.filter(function(o){ return o.seat===pr.owner; })[0];
      return ot ? ot.team : -999;
    }
    function domeBlocks(pr){
      for(var di=0;di<domes.length;di++){
        var dm=domes[di], inside=Math.hypot(pr.x-dm.x, pr.y-dm.y)<dm.r, key='dm'+di;
        var was=pr[key]; pr[key]=inside;
        if(was===undefined || !inside || was) continue;          /* il faut y entrer depuis l'extérieur */
        if(projTeam(pr)===dm.team) continue;                     /* ses propres obus et ceux de son camp passent */
        ev({type:'domehit', x:Math.round(pr.x), y:Math.round(pr.y), seat:dm.seat});
        return true;
      }
      return false;
    }
    /* mines posées au sol : elles restent d'un tour à l'autre (9 au plus sur la carte) */
    var mines=state.mines||(state.mines=[]);
    function layMine(pr){
      var x=clamp(pr.x, 4, W-4), y=pr.y;
      while(y>4 && solidPx(g, x, y)) y-=2;
      var mn={id:(state.mineId=(state.mineId||0)+1), x:Math.round(x), y:Math.round(y), owner:pr.owner};
      mines.push(mn);
      ev({type:'mineset', id:mn.id, x:mn.x, y:mn.y});
      while(mines.length>9){ var old=mines.shift(); ev({type:'minegone', id:old.id}); }
    }
    function stepMines(){
      for(var i=mines.length-1;i>=0;i--){
        var mn=mines[i];
        if(!solidPx(g, mn.x, mn.y+3)) mn.y+=2;                        /* le sol a été creusé : elle retombe */
        if(mn.y>waterY || mn.y>H){ mines.splice(i,1); ev({type:'minegone', id:mn.id}); continue; }
        var hit=mn.trig || tanks.some(function(t){
          if(!t.alive || t.ghost || t.seat===mn.owner) return false;
          var ts=tankSpec(t); return Math.abs(t.x-mn.x)<ts.w/2+5 && Math.abs(t.y-mn.y)<ts.h/2+7;
        });
        if(hit){ mines.splice(i,1); ev({type:'minegone', id:mn.id}); explode(mn.x, mn.y, 26, 8, 22, mn.owner); }
      }
    }
    /* trous noirs : aspirent les tanks proches puis implosent */
    var holes=[];
    function stepHoles(){
      for(var i=holes.length-1;i>=0;i--){
        var h=holes[i];
        tanks.forEach(function(t){
          if(!t.alive || t.anchored) return;
          var dx=h.x-t.x, dy=h.y-t.y, d=Math.hypot(dx,dy), hr=h.R||170;
          if(d>hr || d<6) return;
          var acc=(h.acc||1700)*(1-d/hr)/Math.sqrt(tankSpec(t).mass);
          t.vx+=dx/d*acc*DT; t.vy+=dy/d*acc*DT-GRAV*0.6*DT; t.grounded=false;
        });
        if(--h.ticks<=0){ holes.splice(i,1); if(h.R) explode(h.x, h.y, h.br, 14, h.dmg, h.owner, 0, 0, 'void'); else explode(h.x, h.y, 44, 14, 28, h.owner, 0, 0, 'hole'); }
      }
    }
    function quake(x, y, owner){
      ev({type:'quake', x:Math.round(x), y:Math.round(y)});
      tanks.forEach(function(t){
        if(!t.alive) return;
        var s=tankSpec(t), d=Math.hypot(t.x-x, t.y-y);
        if(d>260 || !boxHits(g, t.x, t.y+3, s.w, s.h)) return;      /* seulement les tanks posés au sol */
        damageTank(t, 16, owner);
        if(t.anchored) return;
        t.vy=-300/Math.sqrt(s.mass); t.vx+=(t.x>=x?1:-1)*70; t.grounded=false; t.bumped=true; t.bounces=0;
      });
    }
    function s0(t){ return !!tankSpec(t).still; }                    /* un dragon ne gèle pas */
    function freeze(x, y, r){
      tanks.forEach(function(t){
        if(!t.alive || s0(t)) return;
        var s=tankSpec(t);
        if(Math.hypot(t.x-x, t.y-y)<r+Math.max(s.w,s.h)*0.45){ t.frozen=true; ev({type:'freeze', seat:t.seat}); }
      });
    }
    /* missile chercheur : vise l'ennemi le plus proche du tireur */
    function homingTarget(pr){
      var ot=tanks.filter(function(o){ return o.seat===pr.owner; })[0], best=null, bd=650;
      tanks.forEach(function(o){
        if(!o.alive || o.civil || o.inv || o.seat===pr.owner || (ot && ot.team!==undefined && o.team===ot.team)) return;
        var d=Math.hypot(o.x-pr.x, o.y-pr.y); if(d<bd){ bd=d; best=o; }
      });
      return best;
    }
    /* téléporteurs de la carte : on entre sur un plot, on ressort sur l'autre
       (pas de retour immédiat : il faut quitter le plot d'arrivée) */
    var pads=state.pads||[];
    function stepPads(){
      tanks.forEach(function(t){
        if(!t.alive) return;
        var s=tankSpec(t), on=-1;
        for(var i=0;i<pads.length;i++){
          var pd=pads[i];
          if(Math.abs(t.x-pd.x)<16 && Math.abs(t.y+s.h/2-pd.y)<12){ on=i; break; }
        }
        if(on<0){ t.onPad=-1; return; }
        if(t.onPad===on) return;
        var dst=pads[pads[on].to]; if(!dst) return;
        var x0=Math.round(t.x), y0=Math.round(t.y);
        t.x=dst.x; t.y=dst.y-s.h/2-1;
        while(t.y>s.h && boxHits(g,t.x,t.y,s.w,s.h)) t.y-=2;
        t.vx=0; t.vy=0; t.grounded=false; t.onPad=pads[on].to;
        ev({type:'tele', seat:t.seat, x0:x0, y0:y0, x:Math.round(t.x), y:Math.round(t.y), pad:true});
      });
    }
    /* Téléportation : point visé, on remonte hors du sol puis on retombe */
    function teleport(t, v, p){
      var s=tankSpec(t), dist=60+clamp(p,0,1)*280;
      var x=clamp(t.x+v.x*dist, s.w/2+2, W-s.w/2-2), y=clamp(t.y+v.y*dist, s.h, H-s.h);
      while(y>s.h && boxHits(g,x,y,s.w,s.h)) y-=2;
      var x0=Math.round(t.x), y0=Math.round(t.y);
      t.x=x; t.y=y; t.vx=0; t.vy=0; t.grounded=false;
      ev({type:'tele', seat:t.seat, x0:x0, y0:y0, x:Math.round(x), y:Math.round(y)});
    }
    /* frappe aérienne aléatoire annoncée en début de tour : 5 obus sur la zone */
    if(state.strike){
      for(var sk=0;sk<5;sk++){
        var sx=clamp(state.strike.x-state.strike.w/2+state.strike.w*(sk+0.5)/5+(sk%2?8:-8), 8, W-8);
        spawns.push({tick:36+sk*7, owner:undefined, air:true, x:sx, sky:true});
      }
    }
    /* événement de tour : météorites, foudre, secousse */
    var te=state.tevent;
    if(te && te.k==='meteor') te.pts.forEach(function(x, i){
      var gy=0; while(gy<H-4 && !solidPx(g, x, gy)) gy+=4;
      var dir=(i%2?1:-1), x0=x-dir*170, y0=-20, dx=x-x0, dy=gy-y0, L=Math.hypot(dx,dy), sp=520;
      spawns.push({tick:24+i*9, meteor:true, x:x0, y:y0, vx:dx/L*sp, vy:dy/L*sp});
    });
    if(te && te.k==='thunder') te.pts.forEach(function(x, i){ spawns.push({tick:30+i*16, thunder:true, x:x}); });
    if(te && te.k==='tremor') spawns.push({tick:20, tremor:true});
    if(te && te.k==='cat'){ spawns.push({tick:10, catFall:true}); spawns.push({tick:70, catHit:true}); }
    /* caisses de bonus : un tank qui en touche une la ramasse */
    var crates=state.crates||[];
    function pickCrates(){
      for(var ci=crates.length-1;ci>=0;ci--){
        var cr=crates[ci];
        for(var ti=0;ti<tanks.length;ti++){
          var tk=tanks[ti]; if(!tk.alive) continue;
          var ts=tankSpec(tk);
          if(Math.abs(tk.x-cr.x)<ts.w/2+8 && Math.abs(tk.y-cr.y)<ts.h/2+8){
            crates.splice(ci,1);
            if(cr.k==='hp'){ var heal=Math.min(35, maxHp(tk)-tk.hp); tk.hp+=heal; if(heal) ev({type:'heal', seat:tk.seat, n:heal}); }
            else if(cr.k==='double') tk.dbl=true;
            else if(cr.k==='reload') tk.reload=true;
            else if(cr.k==='shield') tk.shieldNext=true;
            else if(cr.k==='gadget') tk.bonusGad=GADGETS[Math.floor(Math.random()*GADGETS.length)];
            ev({type:'crate', id:cr.id, seat:tk.seat, k:cr.k, g:cr.k==='gadget' ? tk.bonusGad : undefined});
            if(cr.k==='trap') explode(cr.x, cr.y, 34, 10, 22);
            break;
          }
        }
      }
    }
    /* ----- campagne : morceaux de la Coupe, Coupe à voler, balises ----- */
    var items=state.items||[], beacons=state.beacons||[], home=state.home||null;
    function floorY(x, y){ while(y>4 && solidPx(g, x, y)) y-=2; while(y<H-4 && !solidPx(g, x, y+2)) y+=2; return y; }
    function dropCup(t){
      t.carry=false;
      var it={id:(state.itemId=(state.itemId||50)+1), k:'cup', x:Math.round(t.x), y:Math.round(floorY(t.x, t.y))-8, lock:tick+50};
      (state.items=items).push(it);
      ev({type:'cupdrop', seat:t.seat, item:{id:it.id, k:'cup', x:it.x, y:it.y}});
    }
    function stepGoals(){
      tanks.forEach(function(t){
        if(!t.alive || t.civil || t.fixed) return;
        var s=tankSpec(t), feet=t.y+s.h/2, i;
        if(!t.ai){
          for(i=items.length-1;i>=0;i--){
            var it=items[i];
            if(it.lock>tick || Math.abs(t.x-it.x)>=s.w/2+11 || Math.abs(t.y-it.y)>=s.h/2+14) continue;
            items.splice(i,1); if(it.k==='cup') t.carry=true;
            ev({type:'item', id:it.id, k:it.k, seat:t.seat});
          }
          if(t.carry && home && Math.abs(t.x-home.x)<28 && Math.abs(feet-home.y)<34){ t.carry=false; state.delivered=true; ev({type:'delivered', seat:t.seat}); }
        }
        for(i=0;i<beacons.length;i++){
          var b=beacons[i], on=!t.ai;
          if(b.on===on || Math.abs(t.x-b.x)>=s.w/2+9 || feet<b.y-44 || t.y-s.h/2>b.y+6) continue;
          b.on=on; ev({type:'beacon', i:i, on:on, seat:t.seat});
        }
      });
    }
    /* ===== chapitre 3 : cataclysmes des boss, interrupteurs, broyeuse, aimant, patate chaude =====
       state.cata est décidé au début du tour (bossPlan) et annoncé : k (voir MOVES dans js/bots-boss.js), seat, dmg… */
    function seatTank(s){ for(var i=0;i<tanks.length;i++) if(tanks[i].seat===s) return tanks[i]; return null; }
    var ct=state.cata, bossT=ct ? seatTank(ct.seat) : null, sws=state.switches||[], bomb=state.bomb||null, crush=state.crush||null;
    var mag=state.magnet && state.magnet.on ? state.magnet : null, waves=[];
    if(!bossT || !bossT.alive) ct=null;
    function raw(n){ return Math.max(1, Math.round(n/((bossT && bossT.dmgMul)||1))); }      /* dégâts annoncés, sans la réduction des tirs du boss */
    function foe3(t){ return t.alive && t!==bossT && t.team!==bossT.team; }
    /* une explosion ou un obus du joueur touche un interrupteur, ou le moteur de la broyeuse */
    function hitThings(x, y, r, owner){       /* chaque interrupteur touché répare un peu le tireur */
      if(!sws.length && !crush) return;
      var o=owner===undefined ? null : seatTank(owner); if(!o || o.team!==0) return;
      sws.forEach(function(q, i){ if(!q.on && Math.hypot(q.x-x, q.y-y)<r+22) swOn(q, i, o); });
      if(crush && !crush.stun && !crush.safe && Math.hypot(crush.x-crush.dir*22-x, CRUSH_EYE-y)<r+18){ crush.stun=2; ev({type:'stun', x:Math.round(crush.x-crush.dir*22), y:CRUSH_EYE}); }
    }
    function swOn(q, i, o){
      q.on=true; ev({type:'switch', i:i, on:true});
      if(o && o.alive){ var hp=Math.min(15, maxHp(o)-o.hp); if(hp>0){ o.hp+=hp; ev({type:'heal', seat:o.seat, n:hp}); } }
      if(!sws.every(function(o){ return o.on; })) return;
      tanks.forEach(function(t){ if(t.alive && t.openMul){ t.armor=t.openMul; ev({type:'armor', seat:t.seat, on:false}); } });
      state.opened=true;
    }
    /* on retire des cases (rayon, fracture) : l'acier noir résiste, sauf à la fracture */
    function dropCells(cells){ if(!cells.length) return; cells.forEach(function(i){ g[i]=EMPTY; }); ev({type:'unwall', cells:cells}); }
    function toss(t, vx, vy){ if(t.anchored) return; var q=Math.sqrt(tankSpec(t).mass); t.vx+=vx/q; t.vy=-vy/q; t.grounded=false; t.bumped=true; t.bounces=0; t.drive=null; t.hover=false; }
    if(ct){
      ev({type:'cata', k:ct.k, seat:ct.seat});
      if(ct.k==='rain' || ct.k==='bolts') ct.xs.forEach(function(x, i){ spawns.push({tick:24+((i*7)%ct.xs.length), shell:ct.k==='rain' ? (ct.big ? 'nuke' : 'missile') : 'bolt', x:x, tank:bossT}); });
      else if(ct.k==='tide'){ spawns.push({tick:30, cata:'tidein', tank:bossT}); spawns.push({tick:70, cata:'tide', tank:bossT}); }
      else spawns.push({tick:{charge:30, beams:58, omega:72, crack:58, wave:34, hole:22, ultgo:46, ult:20}[ct.k], cata:ct.k, tank:bossT});
      if(ct.k==='wave' && ct.big) spawns.push({tick:34+ct.gap, cata:'wave', tank:bossT});
      /* météorites : après l'ultime, ou en renfort des autres attaques quand il enrage. m : [x, y, côté] */
      (ct.mets||[]).forEach(function(q, i){ spawns.push({tick:(ct.k==='ult' ? 76 : 34)+i*8, comet:q, tank:bossT}); });
    }
    if(state.regenNow){ spawns.push({tick:3, cata:'regen', tank:{alive:true}}); }
    var hold=0;                                   /* le tour ne se termine pas avant la fin du spectacle (en ticks) */
    function runCata(k){
      hold=Math.max(hold, tick+({omega:78, beams:58, tide:60, ult:60, crack:24}[k]||0));
      if(k==='regen'){
        var rg=state.regenNow; state.regenNow=null;
        rg.cells.forEach(function(i, j){ g[i]=rg.vals[j]; }); ev({type:'fill', cells:rg.cells, vals:rg.vals});
        tanks.forEach(function(t){ var s=tankSpec(t); if(!t.alive) return; for(var u=0;u<90 && boxHits(g,t.x,t.y,s.w,s.h);u++) t.y-=1; });
      } else if(k==='charge'){
        bossT.rush={legs:ct.legs, i:0, hit:{}, hw:ct.hw, dmg:raw(ct.dmg), home:ct.home}; ev({type:'charge', seat:bossT.seat, on:true, hw:ct.hw});
      } else if(k==='tidein') ev({type:'tide', y:ct.y});
      else if(k==='tide') tanks.forEach(function(t){
        var s=tankSpec(t); if(!foe3(t) || t.y+s.h/2<ct.y+5) return;
        damageTank(t, raw(ct.dmg), bossT.seat); ev({type:'burn', seat:t.seat}); toss(t, 0, 300);
      });
      else if(k==='beams') ct.ls.forEach(function(l){
        var L=Math.hypot(l[2]-l[0], l[3]-l[1])||1, ux=(l[2]-l[0])/L, uy=(l[3]-l[1])/L, cells=[], cx0=Math.floor((Math.min(l[0],l[2])-ct.hw)/CELL), cx1=Math.floor((Math.max(l[0],l[2])+ct.hw)/CELL), cy0=Math.floor((Math.min(l[1],l[3])-ct.hw)/CELL), cy1=Math.floor((Math.max(l[1],l[3])+ct.hw)/CELL);
        for(var cy=Math.max(0,cy0);cy<=Math.min(GH-1,cy1);cy++) for(var cx=Math.max(0,cx0);cx<=Math.min(GW-1,cx1);cx++){
          var i=cy*GW+cx; if(g[i]===EMPTY || g[i]===CORE) continue;
          var px=cx*CELL+2-l[0], py=cy*CELL+2-l[1], al=px*ux+py*uy; if(al>0 && al<L && Math.abs(px*uy-py*ux)<ct.hw*0.8) cells.push(i);
        }
        dropCells(cells); ev({type:'beam', x0:l[0], y0:l[1], x1:l[2], y1:l[3], hw:ct.hw});
        tanks.forEach(function(t){
          if(!foe3(t) || t.burnt===tick) return;
          var s=tankSpec(t), px=t.x-l[0], py=t.y-l[1], al=clamp(px*ux+py*uy, 0, L); if(Math.hypot(px-ux*al, py-uy*al)>ct.hw+s.h*0.5) return;
          t.burnt=tick; damageTank(t, raw(ct.dmg), bossT.seat); toss(t, ux*(ct.big ? 170 : 120), ct.big ? 220 : 150);
        });
      });
      else if(k==='omega'){
        ev({type:'omega', x:ct.x, y:ct.y, r:ct.r});
        tanks.forEach(function(t){ if(!foe3(t) || Math.hypot(t.x-ct.x, t.y-ct.y)<ct.r+4) return; damageTank(t, raw(ct.dmg), bossT.seat); toss(t, t.x<bossT.x ? -90 : 90, 170); });
      } else if(k==='crack'){
        var cs=[]; ct.segs.forEach(function(q){ for(var cx=Math.floor(q[0]/CELL);cx<Math.floor(q[1]/CELL);cx++) for(var cy=Math.floor(330/CELL);cy<GH;cy++) if(g[cy*GW+cx]!==EMPTY) cs.push(cy*GW+cx); });
        dropCells(cs); ev({type:'tremor'}); state.cracked=true;
      } else if(k==='wave'){ waves.push({x:bossT.x, d:30, hit:{}, dmg:ct.dmg, hh:ct.hh||4}); ev({type:'wave', x:Math.round(bossT.x), y:Math.round(bossT.y+tankSpec(bossT).h/2), hh:ct.hh}); }
      else if(k==='hole'){ holes.push({x:ct.x, y:ct.y, ticks:74, owner:bossT.seat, R:ct.r, acc:ct.acc, br:ct.br, dmg:raw(ct.dmg)}); ev({type:'hole', x:ct.x, y:ct.y, n:74, big:true, r:ct.r}); }
      else if(k==='ultgo'){ bossT.lift=60; bossT.grounded=false; ev({type:'lift', seat:bossT.seat}); }
      else if(k==='ult'){
        /* il surgit du ciel, du côté opposé à sa cible, et tombe droit dessus */
        bossT.sky=false; var fy=140; while(fy<H-60 && !solidPx(g, ct.x, fy)) fy+=2; if(fy>=H-60) fy=364;
        bossT.dive={x0:ct.x+ct.side*340, y0:-170, x1:ct.x, y1:fy-tankSpec(bossT).h/2, d:0}; bossT.x=bossT.dive.x0; bossT.y=bossT.dive.y0; bossT.grounded=false; ev({type:'dive', seat:bossT.seat, x:ct.x, y:Math.round(fy)});
      } else if(k==='ultend') ultLand();
    }
    /* l'ultime : il s'écrase. Tout ce qui est dans la zone prend le souffle, à toutes les hauteurs. */
    function ultBoom(t){
      var y=t.y+tankSpec(t).h/2, cells=[], cx, cy, n;
      t.dive=null; t.pin=true; hold=tick+112; ev({type:'ultboom', seat:t.seat, x:ct.x, y:Math.round(y), z:ct.z, mid:!!ct.mid});
      carve(g, ct.x, y, 104, 40); ev({type:'drill', x:ct.x, y:Math.round(y), r:104, wr:40});
      /* le sol de la zone est labouré ; au centre, le plateau casse en deux */
      for(cx=Math.max(0,Math.floor(ct.z[0]/CELL));cx<Math.min(GW,Math.floor(ct.z[1]/CELL));cx++){
        n=1+Math.floor(2.4*Math.abs(Math.sin(cx*0.71)+Math.sin(cx*0.23+1))/2+0.5);
        for(cy=0;cy<GH && n>0;cy++) if(g[cy*GW+cx]!==EMPTY){ if(g[cy*GW+cx]!==CORE) cells.push(cy*GW+cx); n--; }
      }
      if(ct.mid) for(cx=Math.floor((ct.x-66)/CELL);cx<(ct.x+66)/CELL;cx++) for(cy=Math.floor(300/CELL);cy<GH;cy++) if(g[cy*GW+cx]!==EMPTY && cells.indexOf(cy*GW+cx)===-1) cells.push(cy*GW+cx);
      dropCells(cells); state.cracked=true;
      tanks.forEach(function(o){
        if(!foe3(o) || o.x<ct.z[0] || o.x>ct.z[1]) return;
        damageTank(o, raw(o.ally ? ct.ad : ct.dmg), t.seat); if(!o.ally) toss(o, o.x<W/2 ? 90 : -90, 400);      /* le Baron se cramponne sous son dôme */
      });
      if(ct.mid){ waves.push({x:ct.x, d:(ct.z[1]-ct.z[0])/2, hit:{}, dmg:ct.wd, hh:20}); ev({type:'wave', x:ct.x, y:Math.round(y), hh:44, d:(ct.z[1]-ct.z[0])/2}); }
      spawns.push({tick:tick+50, cata:'ultend', tank:t});
    }
    /* puis il se pose : dans son cratère, ou plus loin si le sol manque ou si quelqu'un y est */
    function ultLand(){
      var t=bossT, x0=Math.round(t.x), y0=Math.round(t.y), foes=tanks.filter(foe3), best=null, bs2=-1;
      (ct.mid ? [204,756,250,710] : [ct.x,204,756,330,630,480]).forEach(function(x, i){
        var q={type:t.type, x:x, y:0}; dropTank(g, q, x, 200); if(q.y>waterY-60) return;
        var d=Math.min.apply(0, foes.map(function(o){ return Math.abs(o.x-x); }).concat([500])), sc=(d>104 ? 1000 : d)+(ct.mid ? d : -i);
        if(sc>bs2){ bs2=sc; best=q; }
      });
      t.pin=false; t.vx=t.vy=0; t.grounded=true;
      if(best){ t.x=best.x; t.y=best.y; } else dropTank(g, t, t.x, 200);
      var near=foes.sort(function(a,b){ return (a.ally ? 1 : 0)-(b.ally ? 1 : 0); })[0]; t.aim=near && near.x<t.x ? Math.PI-0.3 : 0.3;
      ev({type:'ultend', seat:t.seat}); if(Math.abs(t.x-x0)>30) ev({type:'tele', seat:t.seat, x0:x0, y0:y0, x:Math.round(t.x), y:Math.round(t.y)});
    }
    function stepSky(t){
      if(t.lift){ t.lift+=1700*DT; t.y-=t.lift*DT; if(t.y<-190){ t.lift=0; t.sky=true; } }
      else if(t.dive){
        var q=t.dive, L=Math.hypot(q.x1-q.x0, q.y1-q.y0); q.d+=(700+q.d*2.2)*DT; var f=Math.min(1, q.d/L);
        t.x=q.x0+(q.x1-q.x0)*f; t.y=q.y0+(q.y1-q.y0)*f; t.aim=q.x1<q.x0 ? Math.PI+0.5 : -0.5; if(f>=1) ultBoom(t);
      }
    }
    /* onde au ras du sol : elle passe sous ceux qui sont en l'air */
    function stepWaves(){
      waves.forEach(function(w){
        w.d+=1000*DT;
        tanks.forEach(function(t){
          if(!foe3(t) || w.hit[t.seat] || Math.abs(t.x-w.x)>w.d) return;
          w.hit[t.seat]=true; var s=tankSpec(t), low=false; for(var u=4;u<=w.hh && !low;u+=8) low=boxHits(g, t.x, t.y+u, s.w, s.h); if(!low) return;
          damageTank(t, raw(w.dmg), bossT.seat); toss(t, (t.x>=w.x ? 1 : -1)*(w.hh>10 ? 50 : 110), 290);
        });
      });
      waves=waves.filter(function(w){ return w.d<W; });
    }
    /* charge : en ligne droite dans son champ de force, à travers tout sauf l'acier noir */
    function stepRush(t){
      var q=t.rush, l=q.legs[q.i], L=Math.hypot(l[2]-l[0], l[3]-l[1])||1; q.d=(q.d||0)+1050*DT; var f=Math.min(1, q.d/L);
      t.x=l[0]+(l[2]-l[0])*f; t.y=l[1]+(l[3]-l[1])*f; t.aim=l[2]>=l[0] ? 0.1 : Math.PI-0.1;
      if(tick%2===0){ carve(g, t.x, t.y, q.hw+4, q.hw+4); ev({type:'drill', x:Math.round(t.x), y:Math.round(t.y), r:q.hw+4, wr:q.hw+4}); }
      hitThings(t.x, t.y, 0, undefined);
      tanks.forEach(function(o){
        var s=tankSpec(o); if(!foe3(o) || q.hit[o.seat+'/'+q.i] || Math.hypot(o.x-t.x, o.y-t.y)>q.hw+s.w*0.36) return;
        q.hit[o.seat+'/'+q.i]=true; damageTank(o, q.dmg, t.seat); toss(o, l[2]>=l[0] ? 230 : -230, 300);
      });
      if(f<1) return;
      q.i++; q.d=0; if(q.i<q.legs.length) return;
      /* retour à son poste */
      var x0=Math.round(t.x), y0=Math.round(t.y); dropTank(g, t, q.home[0], q.home[1]); t.rush=null; t.vx=t.vy=0; t.grounded=true; t.aim=t.x<W/2 ? 0.3 : Math.PI-0.3;
      ev({type:'charge', seat:t.seat, on:false}); ev({type:'tele', seat:t.seat, x0:x0, y0:y0, x:Math.round(t.x), y:Math.round(t.y)});
    }
    /* la broyeuse avance pendant le tour ; ce qu'elle rattrape disparaît */
    function stepCrush(){
      if(!crush.step || tick<12 || tick>72) return;
      var x1=crush.x0+crush.dir*crush.step*(tick-12)/60; crush.x=x1;
      if(tick%3===0){ eatColumns(g, crush); ev({type:'crush', x:Math.round(x1)}); }
      tanks.forEach(function(t){ if(t.alive && (t.x-x1)*crush.dir<tankSpec(t).w*0.35){ ev({type:'crushed', seat:t.seat}); damageTank(t, t.hp, undefined, true); } });
    }
    if(crush) crush.x0=crush.x;
    /* aimant de la grue : il soulève tout ce qui n'est pas ancré, et dévie les obus */
    function stepMagnet(){
      if(tick===14) ev({type:'magnet', n:90});
      if(tick<14 || tick>104) return;
      tanks.forEach(function(t){
        if(!t.alive || t.anchored || t.rush || t.sky) return;
        var dx=mag.x-t.x, dy=mag.y+34-t.y, d=Math.hypot(dx,dy); if(d>mag.r) return;
        var k=(1500*(1-d/mag.r)+240)/Math.sqrt(tankSpec(t).mass); t.drive=null; t.grounded=false; t.bounces=4;
        t.vx+=dx/(d||1)*k*DT; t.vy+=dy/(d||1)*k*DT-GRAV*0.92*DT; if(d<70){ t.vx*=0.86; t.vy*=0.86; }
      });
    }
    /* fin du compte à rebours : la bombe saute, et le tour continue le temps que tout retombe */
    function bombGo(){
      if(!bomb || bomb.done || bomb.left>1) return false;
      var t=seatTank(bomb.seat); bomb.done=true; if(!t || !t.alive) return false;
      ev({type:'bombgo', seat:t.seat}); explode(t.x, t.y-4, 74, 26, bomb.dmg, undefined, 0, 0, 'mega'); return true;
    }
    /* ----- tick 0 : actions ----- */
    tanks.forEach(function(t){
      t.shielded=false; t.shieldF=0.5; t.anchored=!!t.fixed || !!tankSpec(t).still; t.clang=-99; t.burnt=-1; t.dblShot=false; t.hitT=false;
      /* gelé au tour d'avant : il passe ce tour-ci (l'hôte a déjà mis « pass ») */
      if(t.frozen){ t.frozen=false; actions[t.seat]={kind:'pass', a:t.aim, p:0}; }
      /* caisse bouclier ramassée au tour d'avant */
      if(t.shieldNext && t.alive){ t.shieldNext=false; t.shielded=true; ev({type:'shield', seat:t.seat}); }
      var act=actions[t.seat];
      if(t.dbl && act && (act.kind==='shot'||act.kind==='atk'||act.kind==='spec')){ t.dbl=false; t.dblShot=true; }
    });
    /* malédiction du Phantom : quelques PV perdus au début de chaque tour */
    tanks.forEach(function(t){
      if(!t.alive || !t.curse) return;
      damageTank(t, CURSE_DMG, t.curse.by);
      ev({type:'cursetick', seat:t.seat, left:t.curse.turns-1});
      if(--t.curse.turns<=0) delete t.curse;
    });
    /* défi « Fuite d'huile » */
    tanks.forEach(function(t){ if(t.alive && t.drain) damageTank(t, t.drain, undefined, true); });
    /* d'abord les actions instantanées (soin, mur), puis les mouvements et tirs */
    tanks.forEach(function(t){
      var act=actions[t.seat];
      if(!t.alive || !act) return;
      var s=tankSpec(t);
      if(act.kind==='surv' && s.surv.key==='repair'){
        var heal=Math.min(Math.round(35*(t.healMul||1)), maxHp(t)-t.hp);
        t.hp+=heal; ev({type:'heal', seat:t.seat, n:heal});
      } else if(act.kind==='surv' && s.surv.key==='carapace'){
        t.shielded=true; t.shieldF=0.34; t.anchored=true;
        ev({type:'shield', seat:t.seat});
      } else if(act.kind==='surv' && s.surv.key==='siphon'){
        siphon(t);
      } else if(act.kind==='surv' && s.surv.key==='bunker'){
        bunker(t);
      } else if(act.kind==='spec' && (act.wk||t.weapon)==='ladder'){
        ladder(t, clamp(act.p,0,1));
      } else if(act.kind==='spec' && (act.wk||t.weapon)==='bridge'){
        bridge(t, act.a, clamp(act.p,0,1));
      } else if(act.kind==='surv' && s.surv.key==='rampart'){
        var v=aimVec(act.a), dist=50+act.p*190;
        var wx=t.x+v.x*dist, wy=t.y+v.y*dist;
        var cells=[], cx0=Math.floor(wx/CELL)-2, cy0=Math.floor(wy/CELL)-10;
        for(var cy=cy0;cy<cy0+18;cy++) for(var cx=cx0;cx<cx0+4;cx++){
          if(cx<0||cx>=GW||cy<0||cy>=GH) continue;
          var px=cx*CELL+2, py=cy*CELL+2, onTank=false;
          tanks.forEach(function(o){
            var os=tankSpec(o);
            if(o.alive && Math.abs(px-o.x)<os.w/2+3 && Math.abs(py-o.y)<os.h/2+3) onTank=true;
          });
          if(!onTank && g[cy*GW+cx]!==CORE){ g[cy*GW+cx]=STONE; cells.push(cy*GW+cx); }
        }
        ev({type:'wall', cells:cells});
      }
    });
    tanks.forEach(function(t){
      var act=actions[t.seat];
      if(!t.alive || !act) return;
      var s=tankSpec(t), v=aimVec(act.a), p=clamp(act.p,0,1), m;
      if(act.kind!=='pass' && !(act.kind==='surv' && !s.surv.aim)) t.aim=act.a;
      if(act.kind==='move' && t.hover){
        /* Drone en vol : l'action « Saut » devient un déplacement en vol */
        t.fly={vx:v.x*FLY_SPEED, vy:v.y*FLY_SPEED, left:60+p*320};
        ev({type:'fly', seat:t.seat});
      } else if(act.kind==='move' && Math.sin(act.a)<DRIVE_SIN && t.grounded){
        /* flèche presque à l'horizontale : le tank roule au sol (et gravit les petites marches) */
        t.drive={dir: v.x>=0 ? 1 : -1, left: 40+Math.max(JUMP_MIN,p)*DRIVE_DIST};
      } else if(act.kind==='move'){
        var jp=Math.max(JUMP_MIN,p)*s.jump;
        t.vx=v.x*jp; t.vy=v.y*jp; t.grounded=false;
      } else if(act.kind==='shot'){
        m=muzzle(t,act.a);
        addProj(t.seat, m.x, m.y, v.x*p*PROJ.shot.sp, v.y*p*PROJ.shot.sp, SHOT);
      } else if(act.kind==='atk'){
        m=muzzle(t,act.a);
        if(s.atk.key==='heavy'){
          addProj(t.seat, m.x, m.y, v.x*p*PROJ.heavy.sp, v.y*p*PROJ.heavy.sp, {dmg:55, r:50, wr:24, grav:PROJ.heavy.g, kind:'heavy'});
        } else if(s.atk.key==='cluster'){
          addProj(t.seat, m.x, m.y, v.x*p*PROJ.cluster.sp, v.y*p*PROJ.cluster.sp, {dmg:20, r:28, wr:8, frag:true, kind:'cluster'});
        } else if(s.atk.key==='roller'){
          addProj(t.seat, m.x, m.y, v.x*p*PROJ.roller.sp, v.y*p*PROJ.roller.sp, {dmg:34, r:32, wr:10, grav:PROJ.roller.g, kind:'roller', bounces:5, life:5, dig:true});
        } else if(s.atk.key==='zap'){
          zap(t);
        } else if(s.atk.key==='burst'){
          [-0.07,0,0.07].forEach(function(da,i){
            spawns.push({tick:i*7, owner:t.seat, tank:t, a:act.a+da, p:p});
          });
        } else if(s.atk.key==='barrage'){
          [0.8,0.93,1.06,1.19].forEach(function(f,i){
            spawns.push({tick:i*8, owner:t.seat, tank:t, a:act.a, p:p*f, shell:'mortar'});
          });
        } else if(s.atk.key==='plasma'){
          [-0.05,0,0.05].forEach(function(da, i){
            var vv=aimVec(act.a+da);
            spawns.push({tick:i*4, owner:t.seat, tank:t, plasma:true, a:act.a+da});
          });
        } else if(s.atk.key==='orb'){
          addProj(t.seat, m.x, m.y, v.x*p*PROJ.orb.sp, v.y*p*PROJ.orb.sp, {dmg:24, r:24, wr:0, grav:PROJ.orb.g, kind:'orb', phase:true, life:2.4});
        } else if(s.atk.key==='homing'){
          addProj(t.seat, m.x, m.y, v.x*p*PROJ.homing.sp, v.y*p*PROJ.homing.sp, {dmg:26, r:24, wr:6, grav:PROJ.homing.g, kind:'homing', homing:true});
        }
      } else if(act.kind==='spec'){
        var wk=act.wk || (WEAPONS[t.weapon] ? t.weapon : 'drill');
        m=muzzle(t,act.a);
        if(wk==='drill') addProj(t.seat, m.x, m.y, v.x*p*PROJ.drill.sp, v.y*p*PROJ.drill.sp, {dmg:30, r:26, wr:12, kind:'drill', drill:0.22});
        else if(wk==='bounce') addProj(t.seat, m.x, m.y, v.x*p*PROJ.bounce.sp, v.y*p*PROJ.bounce.sp, {dmg:28, r:30, wr:10, kind:'bounce', bounces:3, life:5});
        else if(wk==='sniper') addProj(t.seat, m.x, m.y, v.x*PROJ.sniper.sp, v.y*PROJ.sniper.sp, {dmg:24, r:14, wr:5, grav:0, kind:'sniper'});
        else if(wk==='airstrike'){
          /* point visé : devant le tank, d'autant plus loin que la flèche est longue */
          var tp=airTarget(t, act.a, p);
          [-42,0,42].forEach(function(dx,i){ spawns.push({tick:i*9, owner:t.seat, air:true, x:clamp(tp.x+dx,8,W-8), ty:tp.y}); });
        }
        else if(wk==='napalm') addProj(t.seat, m.x, m.y, v.x*p*PROJ.napalm.sp, v.y*p*PROJ.napalm.sp, {dmg:14, r:22, wr:6, kind:'napalm', fire:true});
        else if(wk==='shotgun'){
          [-0.16,-0.08,0,0.08,0.16].forEach(function(da){
            var vv=aimVec(act.a+da);
            addProj(t.seat, m.x, m.y, vv.x*PROJ.pellet.sp, vv.y*PROJ.pellet.sp, {dmg:10, r:14, wr:3, grav:PROJ.pellet.g, kind:'pellet', life:0.42});
          });
        }
        else if(wk==='mega') addProj(t.seat, m.x, m.y, v.x*p*PROJ.mega.sp, v.y*p*PROJ.mega.sp, {dmg:40, r:80, wr:42, grav:PROJ.mega.g, kind:'mega'});
        else if(wk==='laser') addProj(t.seat, m.x, m.y, v.x*PROJ.laser.sp, v.y*PROJ.laser.sp, {dmg:24, r:16, wr:6, grav:0, kind:'laser', laser:true});
        else if(wk==='mines'){
          [-0.12,0,0.12].forEach(function(da, i){
            var vv=aimVec(act.a+da), f=[0.85,1,1.15][i];
            addProj(t.seat, m.x, m.y, vv.x*p*f*PROJ.mines.sp, vv.y*p*f*PROJ.mines.sp, {dmg:22, r:26, wr:8, kind:'mine', fx:'mine'});
          });
        }
        else if(wk==='hole') addProj(t.seat, m.x, m.y, v.x*p*PROJ.hole.sp, v.y*p*PROJ.hole.sp, {dmg:28, r:44, wr:14, kind:'hole', fx:'hole'});
        else if(wk==='quake') addProj(t.seat, m.x, m.y, v.x*p*PROJ.quake.sp, v.y*p*PROJ.quake.sp, {dmg:12, r:22, wr:6, grav:PROJ.quake.g, kind:'quake', fx:'quake'});
        else if(wk==='cryo') addProj(t.seat, m.x, m.y, v.x*p*PROJ.cryo.sp, v.y*p*PROJ.cryo.sp, {dmg:18, r:30, wr:8, kind:'cryo', fx:'cryo'});
        else if(wk==='pearl') addProj(t.seat, m.x, m.y, v.x*p*PROJ.pearl.sp, v.y*p*PROJ.pearl.sp, {dmg:0, r:0, wr:0, kind:'pearl', util:'pearl'});
        else if(wk==='hook') addProj(t.seat, m.x, m.y, v.x*PROJ.hook.sp, v.y*PROJ.hook.sp, {dmg:0, r:0, wr:0, grav:0, kind:'hook', util:'hook', life:0.42, fizz:true});
      } else if(act.kind==='surv' && s.surv.key==='tele'){
        teleport(t, v, p);
      } else if(act.kind==='surv' && s.surv.key==='fly'){
        t.fly={vx:v.x*FLY_SPEED, vy:v.y*FLY_SPEED, left:80+p*340}; t.vx=0; t.vy=0; t.grounded=false;
        ev({type:'fly', seat:t.seat});
      } else if(act.kind==='surv' && s.surv.key==='dash'){
        t.dash={vx:v.x*DASH_SPEED, vy:v.y*DASH_SPEED, left:120+p*380, hit:{}}; t.ghost=true; t.vx=0; t.vy=0; t.grounded=false;
        ev({type:'dash', seat:t.seat});
      } else if(act.kind==='surv' && s.surv.key==='boost'){
        var bp=Math.max(JUMP_MIN,p)*720;
        t.vx=v.x*bp; t.vy=v.y*bp; t.grounded=false; t.shielded=true; t.boostHit=true;
      }
    });

    function stepTank(t){
      var s=tankSpec(t);
      if(t.rush){ stepRush(t); return; }
      if(t.lift || t.dive){ stepSky(t); return; }
      if(t.sky || t.pin) return;
      if(t.dash){ stepDash(t, s); return; }
      if(t.fly){ stepFly(t, s); return; }
      if(t.climb){ t.y=Math.max(t.climb.y, t.y-240*DT); if(t.y<=t.climb.y){ t.climb=null; t.grounded=true; t.vx=0; t.vy=0; } return; }
      if(t.y-s.h/2>waterY){
        ev({type:'drown', seat:t.seat});
        /* face aux boss, une chute coûte cher mais n'est pas la fin : le tank est recraché sur le terrain */
        if(state.lava && (t.team===0 || s.still) && (s.still || t.hp>state.lava)){ if(!s.still) damageTank(t, state.lava, undefined, true); spitOut(t, s); return; }
        damageTank(t, t.hp, undefined, true); return;
      }
      if(t.hover){ t.vx=0; t.vy=0; return; }            /* Drone en vol stationnaire */
      if(t.drive) stepDrive(t, s);
      if(t.grounded && !boxHits(g,t.x,t.y+1,s.w,s.h)){
        /* petite descente en roulant : on suit le sol plutôt que de décoller */
        var down=0; if(t.drive) while(down<10 && !boxHits(g,t.x,t.y+1,s.w,s.h)){ t.y+=1; down++; }
        if(!boxHits(g,t.x,t.y+1,s.w,s.h)){ t.grounded=false; if(t.drive){ t.vx=t.drive.dir*DRIVE_SPEED; t.drive=null; } }
      }
      if(t.grounded) return;
      t.vy+=GRAV*DT;
      if(t.soft) t.vy=Math.min(t.vy, 170);           /* le Drone redescend doucement */
      /* horizontal, avec petite marche pour gravir les bosses */
      var nx=t.x+t.vx*DT;
      if(boxHits(g,nx,t.y,s.w,s.h)){
        var stepped=false;
        for(var st=1;st<=6;st++){
          if(!boxHits(g,nx,t.y-st,s.w,s.h)){ t.x=nx; t.y-=st; stepped=true; break; }
        }
        if(!stepped) t.vx=-t.vx*0.4;               /* rebond contre un mur */
      } else t.x=nx;
      /* vertical */
      var ny=t.y+t.vy*DT;
      if(boxHits(g,t.x,ny,s.w,s.h)){
        if(t.vy>0){
          for(var k=0;k<14 && !boxHits(g,t.x,t.y+1,s.w,s.h);k++) t.y+=1;
          var impact=t.vy;
          if(impact>620 && !t.soft && !t.fixed) damageTank(t, Math.round((impact-620)*0.06));
          /* Atterrissage : on ne s'arrête net que si l'on retombe bien droit
             sur ses roues (peu de vitesse horizontale, sol presque plat).
             Sinon le tank rebondit et glisse un peu dans le sens de la pente. */
          var slope=groundSlope(t, s);
          var flat=Math.abs(t.vx)<45 && Math.abs(slope)<0.3;
          var bounces=t.bounces||0;
          if(!flat && impact>80 && bounces<4){
            var e=t.bumped?0.45:0.32;
            t.bounces=bounces+1;
            t.vy=-impact*e;
            t.vx=t.vx*0.7+slope*impact*0.22;
          } else {
            t.vy=0; t.vx=0; t.grounded=true; t.bounces=0; t.bumped=false;
          }
          if(t.boostHit){ t.boostHit=false; boostLanding(t, s); }
        } else {
          t.vy=-t.vy*0.3;                          /* rebond au plafond */
        }
      } else t.y=ny;
    }
    function spitOut(t, s){
      var x0=Math.round(t.x), y0=Math.round(t.y), best=null, bd=Infinity;
      (state.safe||[]).forEach(function(p){ var y=floorY(p.x, p.y), d=Math.abs(p.x-t.x); if(y<waterY-24 && d<bd && !tanks.some(function(o){ return o!==t && o.alive && Math.abs(o.x-p.x)<46 && Math.abs(o.y-p.y)<60; })){ bd=d; best=p; } });
      if(!best) return;
      t.x=best.x; t.y=best.y-s.h/2; while(t.y>s.h && boxHits(g,t.x,t.y,s.w,s.h)) t.y-=2;
      t.vx=0; t.vy=0; t.grounded=false; t.drive=null; t.fly=null; t.soft=true; ev({type:'tele', seat:t.seat, x0:x0, y0:y0, x:Math.round(t.x), y:Math.round(t.y)});
    }
    /* Ruée spectrale (Phantom) : ligne droite à travers tout ; maudit les ennemis traversés */
    function stepDash(t, s){
      var d=t.dash, sp=Math.hypot(d.vx, d.vy)||1, step=Math.min(DASH_SPEED*DT, d.left);
      var nx=t.x+d.vx/sp*step, ny=t.y+d.vy/sp*step, end=false;
      var cx=clamp(nx, s.w/2+2, W-s.w/2-2), cy=clamp(ny, s.h, waterY-s.h);
      if(cx!==nx || cy!==ny) end=true;
      t.x=cx; t.y=cy; d.left-=step;
      tanks.forEach(function(o){
        if(o===t || !o.alive || o.civil || o.inv || d.hit[o.seat] || (o.team!==undefined && o.team===t.team)) return;
        var os=tankSpec(o);
        if(Math.abs(o.x-t.x)<(s.w+os.w)/2 && Math.abs(o.y-t.y)<(s.h+os.h)/2){
          d.hit[o.seat]=true; o.curse={turns:CURSE_TURNS, by:t.seat};
          ev({type:'curse', seat:o.seat});
        }
      });
      if(d.left<=0 || end){
        while(t.y>s.h && boxHits(g,t.x,t.y,s.w,s.h)) t.y-=2;
        t.dash=null; t.vx=0; t.vy=0; t.grounded=false;
      }
    }
    /* Vol (Drone) : ligne droite sans gravité, arrêt contre un obstacle, puis descente lente */
    function stepFly(t, s){
      var f=t.fly, sp=Math.hypot(f.vx, f.vy)||1, step=Math.min((f.sp||FLY_SPEED)*DT, f.left), blocked=false;
      var nx=t.x+f.vx/sp*step, ny=t.y+f.vy/sp*step;
      /* tracté par le grappin : on franchit les petites bosses au lieu de s'y arrêter */
      if(f.hook && boxHits(g,nx,ny,s.w,s.h)) for(var su=2;su<=10;su+=2){ if(!boxHits(g,nx,ny-su,s.w,s.h)){ ny-=su; break; } }
      if(nx<s.w/2+1 || nx>W-s.w/2-1 || ny<s.h/2 || boxHits(g,nx,ny,s.w,s.h)){ f.left=0; blocked=true; }
      else { t.x=nx; t.y=ny; f.left-=step; }
      if(f.left>0) return;
      t.fly=null; t.vx=0; t.vy=0; t.grounded=false;
      if(f.hook){
        /* grappin : on se hisse sur le rebord s'il y a de la place juste au-dessus */
        /* on remonte la corde : première place libre juste au-dessus du point d'accroche */
        if(f.hx!==undefined){
          var hx=clamp(f.hx, s.w/2+2, W-s.w/2-2);
          for(var up=0;up<=72;up+=2){
            var yy=f.hy-s.h/2-2-up;
            if(yy<s.h) break;
            if(!boxHits(g,hx,yy,s.w,s.h)){ t.x=hx; t.y=yy; break; }
          }
        }
        t.soft=true; return;
      }
      /* Drone : il reste en l'air, sauf s'il vient de se poser en descendant */
      if(t.type==='drone' && !(blocked && f.vy/sp>0.35 && boxHits(g,t.x,t.y+2,s.w,s.h))) t.hover=true;
      else t.soft=true;
    }
    /* Échelle : une colonne de terre se dresse sous le tank, qui monte dessus */
    function ladder(t, p){
      var s=tankSpec(t), want=50+p*190, up=0;
      while(up<want && t.y-s.h/2-up-2>4 && !boxHits(g,t.x,t.y-up-2,s.w,s.h)) up+=2;
      if(up<8){ ev({type:'nobuild', seat:t.seat}); return; }
      var ny=t.y-up, top=Math.ceil((ny+s.h/2+1)/CELL), cells=[];
      var c0=Math.floor((t.x-7)/CELL), c1=Math.floor((t.x+7)/CELL);
      for(var cx=Math.max(0,c0);cx<=Math.min(GW-1,c1);cx++){
        for(var cy=Math.max(0,top);cy<GH && cy*CELL<waterY+8;cy++){
          var i=cy*GW+cx;
          if(g[i]!==EMPTY) break;
          if(tanks.some(function(o){ var os=tankSpec(o); return o!==t && o.alive && Math.abs(cx*CELL+2-o.x)<os.w/2+3 && Math.abs(cy*CELL+2-o.y)<os.h/2+3; })) continue;
          g[i]=DIRT; cells.push(i);
        }
      }
      t.climb={y:ny}; t.hover=false; t.vx=0; t.vy=0; t.grounded=false;
      var b={id:(state.buildId=(state.buildId||0)+1), k:'ladder', x:Math.round(t.x), y0:Math.round(ny+s.h/2), y1:Math.round(ny+s.h/2+up)};
      (state.builds=state.builds||[]).push(b);
      ev({type:'build', cells:cells, b:b});
    }
    /* Pont : planches posées depuis les roues, dans la direction visée (30° de pente au plus) */
    function bridge(t, a, p){
      var s=tankSpec(t), dir=Math.cos(a)>=0 ? 1 : -1, ang=clamp(Math.atan2(Math.sin(a), Math.abs(Math.cos(a))), -0.52, 0.52);
      var len=60+p*220, x0=t.x+dir*(s.w/2-6), y0=t.y+s.h/2+1, cells=[], x1=x0, y1=y0, seen={};
      for(var d=0; d<=len; d+=2){
        var x=x0+dir*Math.cos(ang)*d, y=y0-Math.sin(ang)*d;
        if(x<0 || x>=W || y<0 || y>=waterY+6) break;
        x1=x; y1=y;
        for(var th=0;th<2;th++){
          var cx=Math.floor(x/CELL), cy=Math.floor(y/CELL)+th, i=cy*GW+cx;
          if(cy<0 || cy>=GH || seen[i] || g[i]!==EMPTY) continue;
          if(tanks.some(function(o){ var os=tankSpec(o); return o.alive && Math.abs(cx*CELL+2-o.x)<os.w/2+2 && Math.abs(cy*CELL+2-o.y)<os.h/2+2; })) continue;
          seen[i]=1; g[i]=DIRT; cells.push(i);
        }
      }
      if(!cells.length){ ev({type:'nobuild', seat:t.seat}); return; }
      var b={id:(state.buildId=(state.buildId||0)+1), k:'bridge', x0:Math.round(x0), y0:Math.round(y0), x1:Math.round(x1), y1:Math.round(y1)};
      (state.builds=state.builds||[]).push(b);
      ev({type:'build', cells:cells, b:b});
    }
    /* Perle : on se téléporte au point d'impact */
    function pearlLand(pr, hitTank){
      var t=tanks.filter(function(o){ return o.seat===pr.owner; })[0];
      if(!t || !t.alive) return;
      var s=tankSpec(t), x0=Math.round(t.x), y0=Math.round(t.y);
      t.x=clamp(pr.x - (hitTank ? 0 : pr.vx*DT), s.w/2+2, W-s.w/2-2); t.y=pr.y-s.h/2-2;
      while(t.y>s.h && boxHits(g,t.x,t.y,s.w,s.h)) t.y-=2;
      t.vx=0; t.vy=0; t.grounded=false; t.hover=false; t.fly=null; t.drive=null; t.climb=null;
      ev({type:'tele', seat:t.seat, x0:x0, y0:y0, x:Math.round(t.x), y:Math.round(t.y)});
    }
    /* Grappin : terrain → on se tracte ; tank → il est tiré vers nous */
    function hookLand(pr, hitTank){
      var t=tanks.filter(function(o){ return o.seat===pr.owner; })[0];
      if(!t || !t.alive) return;
      ev({type:'hook', seat:t.seat, x:Math.round(pr.x), y:Math.round(pr.y)});
      if(hitTank && hitTank!==t){
        if(hitTank.anchored || hitTank.ghost) return;
        var dx=t.x-hitTank.x, dy=t.y-hitTank.y, d=Math.hypot(dx,dy);
        if(d<50) return;
        hitTank.hover=false; hitTank.drive=null;
        hitTank.fly={vx:dx, vy:dy, left:d-44, sp:560, hook:true}; hitTank.grounded=false;
        return;
      }
      var s=tankSpec(t), hx=pr.x-t.x, hy=pr.y-(t.y-s.h/2), hd=Math.hypot(hx,hy);
      if(hd<20) return;
      t.hover=false; t.drive=null; t.climb=null;
      t.fly={vx:hx, vy:hy, left:hd, sp:620, hook:true, hx:pr.x, hy:pr.y}; t.grounded=false;
    }
    /* Propulsion (Viper) : l'atterrissage envoie une onde de choc sur les ennemis proches */
    function boostLanding(t, s){
      ev({type:'shock', x:Math.round(t.x), y:Math.round(t.y+s.h/2)});
      tanks.forEach(function(o){
        if(!o.alive || o===t || (o.team!==undefined && o.team===t.team)) return;
        var dx=o.x-t.x, dy=o.y-t.y, d=Math.hypot(dx,dy);
        if(d>BOOST_R) return;
        damageTank(o, Math.round(BOOST_DMG*(1-0.5*d/BOOST_R)), t.seat);
        if(o.anchored) return;
        var os=tankSpec(o), f=260/Math.sqrt(os.mass);
        o.vx+=(dx>=0?1:-1)*f*0.7; o.vy=-f; o.grounded=false; o.bumped=true; o.bounces=0;
      });
    }
    function stepDrive(t, s){
      var d=t.drive;
      if(!t.grounded || d.left<=0){ t.drive=null; return; }
      var dx=d.dir*Math.min(DRIVE_SPEED*DT, d.left), nx=t.x+dx;
      if(nx<s.w/2+1 || nx>W-s.w/2-1){ t.drive=null; return; }
      if(!boxHits(g,nx,t.y,s.w,s.h)){ t.x=nx; d.left-=Math.abs(dx); return; }
      for(var st=1;st<=10;st++){
        if(!boxHits(g,nx,t.y-st,s.w,s.h)){ t.x=nx; t.y-=st; d.left-=Math.abs(dx); return; }
      }
      t.drive=null;                                  /* vrai mur : on s'arrête */
    }
    /* pente sous le tank : >0 si le sol descend vers la droite */
    function groundSlope(t, s){
      function groundAt(x){
        for(var dy=0;dy<=24;dy+=2){ if(solidPx(g, x, t.y+s.h/2+dy)) return dy; }
        return 24;
      }
      var l=groundAt(t.x-s.w/2+2), r=groundAt(t.x+s.w/2-2);
      return clamp((r-l)/(s.w-4), -1.5, 1.5);
    }
    function projHitsTank(pr){
      for(var i=0;i<tanks.length;i++){
        var t=tanks[i];
        if(!t.alive || t.ghost) continue;
        if(t.seat===pr.owner && pr.age<0.25) continue;
        var s=tankSpec(t);
        if(Math.abs(pr.x-t.x)<=s.w/2+2 && Math.abs(pr.y-t.y)<=s.h/2+2) return t;
      }
      return null;
    }
    function stepProj(pr){
      var sub=3, d=DT/sub;
      if(pr.homing && pr.age>0.3){
        var tg=homingTarget(pr);
        if(tg){
          var sp=Math.max(320, Math.hypot(pr.vx, pr.vy)), cur=Math.atan2(pr.vy, pr.vx), want=Math.atan2(tg.y-tankSpec(tg).h/4-pr.y, tg.x-pr.x);
          var da=want-cur; while(da>Math.PI) da-=Math.PI*2; while(da<-Math.PI) da+=Math.PI*2;
          cur+=clamp(da, -5*DT, 5*DT);
          pr.vx=Math.cos(cur)*sp; pr.vy=Math.sin(cur)*sp;
        }
      }
      for(var k=0;k<sub;k++){
        pr.vy+=GRAV*pr.grav*d;
        if(pr.grav>0) pr.vx+=WIND*d;                  /* le vent ne dévie que les obus soumis à la gravité */
        if(mag && tick>=14 && tick<104 && pr.grav>0){ var mdx=mag.x-pr.x, mdy=mag.y+20-pr.y, md=Math.hypot(mdx,mdy)||1, mr=mag.r*1.2; if(md<mr){ pr.vx+=mdx/md*1500*(1-md/mr)*d; pr.vy+=mdy/md*1500*(1-md/mr)*d; } }
        pr.x+=pr.vx*d; pr.y+=pr.vy*d;
        pr.age+=d;
        /* interrupteurs et broyeuse : l'obus s'arrête dessus */
        if(crush && (pr.x-crush.x)*crush.dir<-4 && !pr.util){ pr.dead=true; blast(pr); return; }
        if(sws.length && !pr.util){
          var hitSw=null; for(var sq=0;sq<sws.length;sq++) if(!sws[sq].on && Math.abs(pr.x-sws[sq].x)<19 && Math.abs(pr.y-sws[sq].y)<19) hitSw=sws[sq];
          if(hitSw && projTeam(pr)===0){ if(pr.laser) swOn(hitSw, sws.indexOf(hitSw), seatTank(pr.owner)); else { pr.dead=true; blast(pr); return; } }
        }
        if(domes.length && domeBlocks(pr)){ pr.dead=true; blast(pr); return; }
        /* une foreuse qui descend sous le niveau de l'eau en creusant explose là */
        if(pr.kind==='drill' && pr.dtick!==undefined && pr.y>waterY){ pr.dead=true; blast(pr); return; }
        if(pr.util){
          var uIn=pr.y>=0 && pr.x>=0 && pr.x<W && solidPx(g,pr.x,pr.y), uTank=projHitsTank(pr);
          if(uIn || uTank){ pr.dead=true; if(pr.util==='pearl') pearlLand(pr, uTank); else hookLand(pr, uTank); return; }
        }
        if(pr.x<-40||pr.x>W+40||pr.y>waterY||(pr.grav===0 && pr.age>2)){ pr.dead=true; if(pr.y>waterY && pr.x>=0 && pr.x<W) ev({type:'splash', x:Math.round(pr.x), y:Math.round(waterY)}); return; }
        if(pr.life && pr.age>pr.life && pr.fizz){ pr.dead=true; return; }
        if(pr.life && pr.age>pr.life){ pr.dead=true; if(pr.kind==='roller') blast(pr, 46, 16); else blast(pr); return; }
        var inGround=pr.y>=0 && solidPx(g,pr.x,pr.y) && pr.x>=0 && pr.x<W, onTank=projHitsTank(pr);
        /* orbe spectral : traverse le terrain sans le toucher */
        if(inGround && !onTank && pr.phase) continue;
        /* laser : traverse la terre et la pierre en ligne droite, n'explose que sur un tank */
        if(inGround && !onTank && pr.laser){
          carve(g, pr.x, pr.y, 5, 5);
          if(pr.dtick!==tick){ pr.dtick=tick; ev({type:'drill', x:Math.round(pr.x), y:Math.round(pr.y), r:5, wr:5}); }
          continue;
        }
        /* foreuse : creuse un tunnel tant qu'il lui reste du temps de forage */
        if(inGround && !onTank && pr.drill>0){
          pr.drill-=d; carve(g, pr.x, pr.y, 9, 9);
          pr.vx*=0.975; pr.vy*=0.975;
          if(pr.dtick!==tick){ pr.dtick=tick; ev({type:'drill', x:Math.round(pr.x), y:Math.round(pr.y)}); }
          continue;
        }
        /* rebondisseuse : repart dans l'autre sens, en perdant de la vitesse */
        if(inGround && !onTank && pr.bounces>0){
          pr.bounces--;
          pr.x-=pr.vx*d; pr.y-=pr.vy*d;
          var hx=solidPx(g, pr.x+pr.vx*d, pr.y), hy=solidPx(g, pr.x, pr.y+pr.vy*d);
          if(hy || !hx) pr.vy=-pr.vy*0.62;
          if(hx) pr.vx=-pr.vx*0.62; else pr.vx*=0.8;
          if(pr.dig){ carve(g, pr.x, pr.y, 19, 7); ev({type:'drill', x:Math.round(pr.x), y:Math.round(pr.y), r:19, wr:7}); }
          ev({type:'bounce', x:Math.round(pr.x), y:Math.round(pr.y)});
          continue;
        }
        if(inGround && !onTank && pr.fx==='mine'){ pr.dead=true; layMine(pr); return; }
        if((inGround || onTank) && pr.fx==='hole'){
          pr.dead=true; carve(g, pr.x, pr.y, 12, 4);
          holes.push({x:pr.x, y:pr.y-4, ticks:60, owner:pr.owner});
          ev({type:'hole', x:Math.round(pr.x), y:Math.round(pr.y-4), n:60});
          return;
        }
        if(inGround || onTank){
          pr.dead=true;
          if(pr.kind==='roller') blast(pr, 46, 16);
          else blast(pr);
          if(pr.fx==='quake') quake(pr.x, pr.y, pr.owner);
          if(pr.fx==='cryo') freeze(pr.x, pr.y, pr.r);
          if(pr.fire){
            for(var fi=0;fi<6;fi++){
              var fvx=(fi-2.5)*70+(fi%2?14:-14);
              addProj(pr.owner, pr.x, pr.y-8, fvx, -140-(fi%3)*40, {dmg:9, r:16, wr:2, kind:'fire'});
            }
          }
          if(pr.frag){
            [-2.2,-1.4,-0.9,-0.45].forEach(function(ang,i){
              var sp=170+i*25, sgn=(i%2?1:-1);
              addProj(pr.owner, pr.x, pr.y-6, Math.cos(ang)*sp*sgn, Math.sin(ang)*sp*0.9-60, {dmg:12, r:18, wr:4, kind:'frag'});
            });
          }
          return;
        }
      }
    }
    function snapshot(){
      var k=[], p=[];
      tanks.forEach(function(t){ k.push(Math.round(t.x), Math.round(t.y)); });
      projs.forEach(function(pr){ if(!pr.dead) p.push(pr.id, Math.round(pr.x), Math.round(pr.y)); });
      frames.push({t:tick, k:k, p:p});
    }

    for(tick=0; tick<MAX_TICKS; tick++){
      for(var si=spawns.length-1;si>=0;si--){
        var sp=spawns[si];
        if(sp.tick===tick){
          if(sp.cata){ if(sp.tank.alive) runCata(sp.cata); }
          else if(sp.shell==='missile' || sp.shell==='bolt' || sp.shell==='nuke'){ if(sp.tank.alive) addProj(sp.tank.seat, sp.x, -14, 0, 560, {dmg:raw(ct.dmg), r:sp.shell==='nuke' ? ct.r : 32, wr:10, grav:0, kind:sp.shell}); }
          else if(sp.comet){ if(sp.tank.alive){ var cq=sp.comet, cdx=-cq[2]*190, cL=Math.hypot(cdx, cq[1]+40); addProj(sp.tank.seat, cq[0]-cdx, -40, cdx/cL*640, (cq[1]+40)/cL*640, {dmg:raw(ct.md), r:36, wr:12, grav:0, kind:'comet'}); } }
          else if(sp.catFall){
            ev({type:'cat'});
          } else if(sp.catHit){
            /* le chat atterrit : personne ne survit */
            carve(g, W/2, H-40, 170, 70);
            ev({type:'boom', x:W/2, y:H-40, r:170, wr:70, cat:true});
            tanks.forEach(function(tt){
              if(!tt.alive) return;
              tt.shielded=false; damageTank(tt, tt.hp);
              tt.vy=-300; tt.grounded=false;
            });
            state.catStruck=true;
          } else if(sp.meteor){
            addProj(undefined, sp.x, sp.y, sp.vx, sp.vy, {dmg:20, r:30, wr:12, grav:0, kind:'meteor'});
          } else if(sp.thunder){
            addProj(undefined, sp.x, -10, 0, 1800, {dmg:20, r:22, wr:6, grav:0, kind:'thunder'});
          } else if(sp.tremor){
            ev({type:'tremor'});
            tanks.forEach(function(tt){
              if(!tt.alive) return;
              var ts=tankSpec(tt);
              if(!boxHits(g, tt.x, tt.y+3, ts.w, ts.h)) return;
              damageTank(tt, 8);
              if(tt.anchored) return;
              tt.vy=-240/Math.sqrt(ts.mass); tt.vx+=(Math.random()<0.5?-1:1)*40; tt.grounded=false; tt.bumped=true; tt.bounces=0;
            });
          } else if(sp.air){
            if(sp.sky) addProj(sp.owner, sp.x, -10, 0, 160, {dmg:16, r:28, wr:8, kind:'air'});
            else addProj(sp.owner, sp.x, airDropY(g, sp.x, sp.ty), 0, 120, {dmg:18, r:24, wr:8, kind:'air'});
          } else if(sp.plasma){
            if(sp.tank.alive){ var vp=aimVec(sp.a), mp=muzzle(sp.tank, sp.a);
              addProj(sp.owner, mp.x, mp.y, vp.x*PROJ.plasma.sp, vp.y*PROJ.plasma.sp, {dmg:11, r:16, wr:5, grav:0, kind:'plasma', life:0.55, fizz:true}); }
          } else if(sp.tank.alive && sp.shell==='mortar'){
            var v3=aimVec(sp.a), m3=muzzle(sp.tank, sp.a);
            addProj(sp.owner, m3.x, m3.y, v3.x*sp.p*PROJ.mortar.sp, v3.y*sp.p*PROJ.mortar.sp, {dmg:15, r:24, wr:6, kind:'mortar'});
          } else if(sp.tank.alive){
            var v2=aimVec(sp.a), m2=muzzle(sp.tank, sp.a);
            addProj(sp.owner, m2.x, m2.y, v2.x*sp.p*PROJ.burst.sp, v2.y*sp.p*PROJ.burst.sp, {dmg:13, r:22, wr:9, kind:'burst'});
          }
          spawns.splice(si,1);
        }
      }
      if(holes.length) stepHoles();
      if(mag) stepMagnet();
      tanks.forEach(function(t){ if(t.alive) stepTank(t); });
      if(waves.length) stepWaves();
      if(crush) stepCrush();
      if(pads.length) stepPads();
      if(crates.length) pickCrates();
      if(items.length || beacons.length || home) stepGoals();
      if(mines.length) stepMines();
      projs.forEach(function(pr){ if(!pr.dead) stepProj(pr); });
      projs=projs.filter(function(pr){ return !pr.dead; });
      if(tick%FRAME_EVERY===0) snapshot();
      var settled = tick>20 && tick>hold && !projs.length && !spawns.length && !holes.length && !waves.length && !(mag && tick<106) && !(crush && crush.step && tick<74) && !mines.some(function(mn){ return mn.trig; }) &&
        tanks.every(function(t){ return !t.alive || (t.sky && !t.dive) || ((t.grounded || t.hover) && !t.drive && !t.fly && !t.dash && !t.climb && !t.rush); });
      if(settled && !bombGo()) break;
    }
    /* zone sûre : ceux qui finissent le tour en dehors perdent des PV */
    if(state.zone) tanks.forEach(function(t){ if(t.alive && Math.abs(t.x-state.zone.x)>state.zone.w/2){ ev({type:'zonehit', seat:t.seat}); damageTank(t, state.zone.dmg, undefined, true); } });
    items.forEach(function(it){ it.lock=0; });
    snapshot();
    tanks.forEach(function(t){ t.vx=0; t.vy=0; t.shielded=false; t.shieldF=0.5; t.anchored=false; t.bumped=false; t.bounces=0; t.dblShot=false; t.drive=null; t.boostHit=false; t.fly=null; t.dash=null; t.ghost=false; t.soft=false; delete t.clang; delete t.burnt; if(t.rush){ dropTank(g, t, t.rush.home[0], t.rush.home[1]); t.rush=null; } if(t.lift){ t.sky=true; t.y=-190; } delete t.lift; delete t.dive; delete t.pin; if(t.climb){ t.y=t.climb.y; t.climb=null; } });
    return {frames:frames, events:events, dmg:dmgDealt, kills:kills};
  }

  /* ===================== ÉTAT ===================== */
  var bs={
    players:[], connected:[], clientIds:[],
    mode:'1v1', timer:30, map:'random', phase:'lobby',      /* 'lobby' | 'aiming' | 'resolving' | 'ended' */
    match:null,                                /* hôte : état qui fait foi */
    actions:{}, turnDeadline:0, turnTimer:null, nextTimer:null, stats:{}, lastEnd:null
  };
  var botsNetRole=null, botsMySeat=0, botsMyName='', botsRoomCode='';
  var botsSelectedMode='1v1', botsSelectedTimer=30;
  /* ce que l'écran affiche (tout le monde, hôte compris) */
  var view={grid:null, tanks:[], waterY:WATER_START, waterStart:WATER_START, map:'shibuya', seed:1, turn:0, phase:'idle', projs:[], particles:[], texts:[], replay:null, mode:'1v1'};
  var aim={kind:null, a:Math.PI/4, p:0.6, set:false, locked:false, dragging:false};
  var lockedSeats=[], turnEndsAt=0;

  /* ===================== RÉSEAU ===================== */
  var ui=CG.roomUI('bots', {route:'bots', code:function(){ return botsRoomCode; },
    onLostBack:function(){ cleanupOnline(); gotoScreen('online'); }});
  var botsSetNetStatus=ui.setStatus, showBanner=ui.showBanner, hideBanner=ui.hideBanner, showLostModal=ui.showLost;
  var seats=CG.seatTools(bs), isConnected=seats.isConnected;
  var net=CG.createRoomNet({
    prefix: BOTS_ROOM_PREFIX,
    onStatus: botsSetNetStatus,
    onJoinRequest: hostOnJoinRequest,
    onSeatJoined: hostOnSeatJoined,
    onGuestMessage: hostOnGuestMessage,
    onSeatLost: hostOnSeatLost,
    onHostMessage: handleMsg,
    onReconnecting: function(){ showBanner('📡 Connexion perdue — reconnexion en cours...'); },
    onReconnected: function(){ hideBanner(); },
    onLost: function(){ showLostModal("Impossible de rétablir la connexion avec l'hôte."); },
    onPromote: onPromote
  });
  /* l'hôte a disparu : on reprend la salle ; le combat en cours est perdu,
     retour au lobby (mêmes tanks, mêmes réglages) */
  function onPromote(info){
    botsNetRole='host'; botsMySeat=0; botsRoomCode=net.code;
    CG.promoteSeats(bs, info);
    clearTimeout(bs.turnTimer); clearTimeout(bs.nextTimer);
    bs.phase='lobby'; bs.match=null; bs.actions={}; bs.lastEnd=null;
    view.replay=null; view.phase='idle';
    /* dans le lobby, une place libérée disparaît : les absents restent affichés le temps de revenir */
    $('botsCodeDisplay').textContent=botsRoomCode;
    hideBanner();
    hostBroadcastLobby();
    gotoScreen('lobby');
    $('botsLobbyStatus').textContent=CG.PROMOTED_TEXT;
  }
  var broadcast=net.broadcast;

  function cleanupOnline(){
    net.close(botsNetRole==='host' ? {type:'room_closed'} : null);
    clearTimeout(bs.turnTimer); clearTimeout(bs.nextTimer);
    botsNetRole=null; botsMySeat=0; botsRoomCode='';
    bs.players=[]; bs.connected=[]; bs.clientIds=[]; bs.phase='lobby'; bs.match=null; bs.actions={}; bs.lastEnd=null;
    view.grid=null; view.tanks=[]; view.replay=null; view.phase='idle';
    $('botsTurnBadge').style.display='none';
    hideBanner();
    botsSetNetStatus('offline','HORS LIGNE');
  }

  function activeSeats(){
    var out=[];
    for(var s=0;s<bs.players.length;s++){ if(bs.players[s] && !bs.players[s].watch && isConnected(s)) out.push(s); }
    return out;
  }
  /* spectateurs : arrivés pendant un combat ou salle pleine ; ils regardent
     tout (le combat est diffusé à toute la salle) et jouent au suivant s'il y a la place */
  function watcherCount(){ return bs.players.filter(function(p,s){ return p && p.watch && isConnected(s); }).length; }
  function seatWatchers(){
    for(var s=1;s<bs.players.length;s++){
      var p=bs.players[s];
      if(p && p.watch && isConnected(s) && activeSeats().length<MODE_CAP[bs.mode]) p.watch=false;
    }
  }

  /* ----- création / connexion ----- */
  function setupToggle(id, attr, cb){
    var btns=$(id).querySelectorAll('button');
    for(var i=0;i<btns.length;i++){
      btns[i].addEventListener('click',function(){
        for(var j=0;j<btns.length;j++) btns[j].classList.remove('active');
        this.classList.add('active');
        cb(this.getAttribute(attr));
        sfxToggle();
      });
    }
  }
  setupToggle('botsModeToggle','data-mode',function(v){ botsSelectedMode=v; });
  setupToggle('botsTimerToggle','data-timer',function(v){ botsSelectedTimer=parseInt(v,10); });
  Array.prototype.forEach.call($('botsEventToggle').querySelectorAll('button'), function(b){
    b.addEventListener('click', function(){
      if(botsNetRole!=='host' || bs.phase!=='lobby') return;
      bs.events=b.getAttribute('data-ev'); sfxToggle(); hostBroadcastLobby(); renderLobby();
    });
  });
  Array.prototype.forEach.call($('botsBotToggle').querySelectorAll('button'), function(b){
    b.addEventListener('click', function(){
      if(botsNetRole!=='host' || bs.phase!=='lobby') return;
      var n=parseInt(b.getAttribute('data-bots'),10)||0;
      if(n>maxBots()){ shake(b); return; }
      bs.bots=n; sfxToggle(); hostBroadcastLobby(); renderLobby();
    });
  });

  $('botsCreateRoomBtn').addEventListener('click',function(){
    var wantedCode=CG.readRoomCode('botsHostCode');
    if(!wantedCode){ sfxToggle(); return; }
    botsMyName=$('botsName').value.trim()||'Joueur';
    cleanupOnline();
    net.host(function(code){
      botsNetRole='host'; botsMySeat=0; botsRoomCode=code;
      bs.mode=botsSelectedMode; bs.timer=botsSelectedTimer; bs.phase='lobby';
      bs.players=[{name:botsMyName, tank:'ranger', team:0, paint:mySkin.paint, acc:mySkin.acc, weapon:mySkin.weapon, ko:mySkin.ko}];
      bs.connected=[true]; bs.clientIds=[net.clientId];
      try{ history.replaceState(null,'','#bots?room='+code); }catch(e){}
      $('botsCodeDisplay').textContent=code;
      renderLobby();
      gotoScreen('lobby');
    }, wantedCode);
    sfxToggle();
  });
  $('botsJoinCode').addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); $('botsJoinRoomBtn').click(); } });
  $('botsJoinRoomBtn').addEventListener('click',function(){
    botsMyName=$('botsName').value.trim()||'Joueur';
    var code=CG.cleanRoomCode($('botsJoinCode').value);
    if(!code){ shake($('botsJoinCode')); return; }
    cleanupOnline();
    botsNetRole='guest';
    net.join(code, {name:botsMyName, skin:mySkin});
    sfxToggle();
  });
  $('botsBackFromLobby').addEventListener('click',function(){ sfxToggle(); cleanupOnline(); gotoScreen('online'); });
  $('botsHubReturnBtn').addEventListener('click',function(){ sfxToggle(); location.hash='hub'; });
  CG.wireModal('botsRulesModal', 'botsRulesBtn');

  /* ----- hôte : places ----- */
  function hostOnJoinRequest(msg){
    var s, back=seats.returningSeat(msg); if(back) return back;
    if(bs.phase!=='lobby' && bs.phase!=='ended'){
      /* en plein combat : un joueur déconnecté reprend sa place, les autres regardent */
      for(s=1;s<bs.players.length;s++){
        if(bs.players[s] && !isConnected(s) && bs.players[s].name===msg.name) return s;
      }
    }
    if(watcherCount()>=10) return 'SALLE COMPLÈTE (10 SPECTATEURS)';
    for(s=1;s<bs.players.length;s++){ if(!bs.players[s]) return s; }
    return Math.max(1,bs.players.length);
  }
  function hostOnSeatJoined(seat, msg, isRepeat){
    var p=bs.players[seat];
    if(p){ if(msg.name) p.name=msg.name; }
    else {
      var counts=[0,0];
      bs.players.forEach(function(q){ if(q) counts[q.team]++; });
      var sk=cleanSkin(msg.skin||{});
      var watch = (bs.phase!=='lobby' && bs.phase!=='ended') || activeSeats().length>=MODE_CAP[bs.mode];
      bs.players[seat]={name:msg.name||'Joueur', tank:'ranger', team:counts[0]<=counts[1]?0:1, paint:sk.paint, acc:sk.acc, weapon:sk.weapon, ko:sk.ko, watch:watch};
    }
    bs.clientIds[seat]=msg.clientId||null;
    bs.connected[seat]=true;
    net.sendTo(seat, {type:'seat_assigned', seat:seat, mode:bs.mode, timer:bs.timer});
    hostBroadcastLobby();
    if(bs.phase==='ended'){
      /* combat terminé : un participant revenu retrouve l'écran de fin */
      if(bs.lastEnd && bs.lastEnd.tanks.some(function(t){ return t.seat===seat; })) net.sendTo(seat, bs.lastEnd);
    } else if(bs.phase!=='lobby' && bs.match) net.sendTo(seat, hostSyncMsg(seat));
    if(!isRepeat) sfxValidate();
  }
  function hostOnSeatLost(seat){
    if(bs.phase==='lobby' || (bs.players[seat] && bs.players[seat].watch)){
      bs.players[seat]=null; bs.clientIds[seat]=null;
      if(bs.phase==='lobby') seatWatchers();
    } else {
      bs.connected[seat]=false;
    }
    hostBroadcastLobby();
    if(bs.phase==='aiming') hostCheckAllLocked();
  }
  function hostOnGuestMessage(seat, msg){
    var p=bs.players[seat];
    if(!p) return;
    if(msg.type==='pick_tank' && bs.phase==='lobby' && TANK_ORDER.indexOf(msg.tank)!==-1){ p.tank=msg.tank; hostBroadcastLobby(); }
    else if(msg.type==='pick_team' && bs.phase==='lobby' && (msg.team===0||msg.team===1)){ p.team=msg.team; hostBroadcastLobby(); }
    else if(msg.type==='pick_skin' && bs.phase==='lobby'){ var sk=cleanSkin(msg.skin||{}, p); p.paint=sk.paint; p.acc=sk.acc; p.weapon=sk.weapon; p.ko=sk.ko; hostBroadcastLobby(); }
    else if(msg.type==='action') hostReceiveAction(seat, msg);
    else if(msg.type==='intro_ready') hostIntroReady(seat);
    else if(msg.type==='stamp') hostStamp(seat, msg.k);
  }
  /* un tampon : l'hôte vérifie (joueur du combat, texte connu, pas trop vite), puis le montre à tous ;
     de temps en temps, un bot encore debout répond */
  function hostStamp(seat, k){
    var m=bs.match, now=Date.now(), last=bs.stampAt||(bs.stampAt={});
    if(!m || !stampOf(k) || !/^(aiming|resolving)$/.test(bs.phase) || now-(last[seat]||0)<STAMP_WAIT) return;
    if(!m.tanks.some(function(t){ return t.seat===seat; })) return;
    last[seat]=now; broadcast({type:'stamp', seat:seat, k:k});
    if(bs.saga) sagaStat(bs.saga, seat).stamps++;
    var bots=m.tanks.filter(function(t){ return t.ai && t.alive && !t.dummy && !t.gen && !t.base && !t.ally && now-(last[t.seat]||0)>6000; });
    if(seat<AI_SEAT && bots.length && Math.random()<0.4){
      var b=bots[Math.floor(Math.random()*bots.length)], back=['meme','cheh','zzz','ratio','mamie','qui','dodo','facile','pleure','skill'];
      setTimeout(function(){ if(bs.match===m) hostStamp(b.seat, back[Math.floor(Math.random()*back.length)]); }, 900+Math.random()*1100);
    }
  }
  /* intro : dès que tous les joueurs connectés ont cliqué « Compris », on lance
     le premier tour sans attendre la fin du compte à rebours */
  function hostIntroReady(seat){
    if(bs.phase!=='intro' || !bs.match) return;
    bs.introReady=bs.introReady||{}; bs.introReady[seat]=true;
    var humans=bs.match.tanks.filter(function(t){ return !t.ai && isConnected(t.seat); });
    if(humans.every(function(t){ return bs.introReady[t.seat]; })){ clearTimeout(bs.nextTimer); hostStartTurn(); }
  }
  function hostBroadcastLobby(){
    broadcast({type:'lobby_update', players:bs.players.slice(), connected:bs.connected.slice(),
      mode:bs.mode, timer:bs.timer, map:bs.map, phase:bs.phase, bots:bs.bots||0, events:bs.events||'on'});
  }
  function hostSyncMsg(seat){
    var m=bs.match;
    return {type:'sync', grid:gridEncode(m.grid), tanks:m.tanks, waterY:m.waterY, turn:m.turn, wave:m.wave, wind:m.wind||0, crates:m.crates||[], mines:m.mines||[], strike:m.strike||null, tevent:m.tevent||null, mevent:m.mevent||null, hill:m.hill||null, pads:m.pads||[], koth:m.koth||{}, chal:m.chal||null, builds:m.builds||[],
      map:m.map, seed:m.seed, waterStart:waterOf(m.map, bs.mode==='chal' && bs.chal),
      mode:bs.mode, phase:bs.phase, msLeft:Math.max(0,bs.turnDeadline-Date.now()),
      locked:Object.keys(bs.actions).map(Number), myLocked:bs.actions.hasOwnProperty(seat)};
  }

  /* ----- points de départ au hasard (combats en ligne) ----- */
  /* les endroits prévus par la carte, et le sol autour (à ±48 px, même niveau) : bien d'aplomb,
     pas au ras du vide, et pas là où un mur hisserait le tank sur son sommet */
  function landings(grid, cands, water){
    var out=[], seen={}, h=TANKS.titan.h;
    /* du sol pas loin dessous : une pente convient, le bord d'un trou ou le haut d'un mur non */
    function held(x, y){ for(var d=3;d<=23;d+=4) if(solidPx(grid, x, y+d)) return true; return false; }
    /* petites îles (Docks) : trop peu de points d'origine, on balaie toute la largeur depuis le ciel */
    if(cands.length<24 && cands.every(function(c){ return c.y<=160; })) for(var sx=60, all=cands.slice(), sky=cands[0].y;sx<W-50;sx+=48) all.push({x:sx, y:sky});
    (all||cands).forEach(function(c){
      /* le sol sous le point lui-même (certaines cartes donnent des points en plein ciel) */
      var b={type:'titan'}; dropTank(grid, b, c.x, c.y);
      for(var dx=-48;dx<=48;dx+=16){
        var t={type:'titan'}; dropTank(grid, t, c.x+dx, c.y);
        var k=Math.round(t.x/12)+','+Math.round(t.y/24), f=t.y+h/2;
        if(seen[k] || Math.abs(t.y-b.y)>50 || t.y<c.y-14 || t.y>water-30) continue;
        if(!held(t.x-12, f) || !held(t.x, f) || !held(t.x+12, f)) continue;
        seen[k]=true; out.push({x:t.x, y:t.y-4});
      }
    });
    if(out.length>11) return out;
    /* repli : les points d'origine, posés au sol pour que les distances entre tanks soient les vraies */
    return out.concat(cands.map(function(c){ var t={type:'titan'}; dropTank(grid, t, c.x, c.y); return {x:t.x, y:t.y-4}; }));
  }
  /* n endroits tirés au sort, éloignés d'au moins « min » ; on se serre un peu s'il n'y a pas la place */
  function scatter(cands, n, min){
    var best=[];
    for(var d=min; d>14; d*=0.85){
      for(var tr=0;tr<30;tr++){
        var got=[];
        shuffle(cands.slice()).some(function(c){
          if(got.every(function(o){ return Math.hypot(o.x-c.x, o.y-c.y)>=d; })) got.push(c);
          return got.length===n;
        });
        if(got.length===n) return got;
        if(got.length>best.length) best=got;
      }
    }
    while(best.length && best.length<n) best=best.concat(best).slice(0, n);
    return best;
  }
  function randomSpawns(cands, n, mode){
    if(mode==='surv'){
      /* les joueurs ensemble, n'importe où sur la carte ; les bots arriveront de loin */
      var c0=cands[Math.floor(Math.random()*cands.length)], near=[c0];
      cands.slice().sort(function(a,b){ return Math.hypot(a.x-c0.x, a.y-c0.y)-Math.hypot(b.x-c0.x, b.y-c0.y); }).forEach(function(c){
        if(near.length<n && near.every(function(o){ return Math.hypot(o.x-c.x, o.y-c.y)>=40; })) near.push(c);
      });
      while(near.length<n) near.push(c0);
      return shuffle(near);
    }
    /* roi de la colline : personne ne commence déjà dans la zone */
    if(mode==='koth'){ var out=cands.filter(function(c){ return Math.abs(c.x-W/2)>HILL_W/2+30; }); if(out.length>=n*3) cands=out; }
    var pts=scatter(cands, n, ({2:250, 3:200, 4:160, 5:125}[n]||105)*(0.9+Math.random()*0.7));
    /* 2 vs 2 : de gauche à droite, l'ordre des équipes est déjà tiré au sort */
    return mode==='2v2' ? pts.sort(function(a,b){ return a.x-b.x; }) : pts;
  }

  /* ----- hôte : démarrage du combat ----- */
  function lobbyProblem(){
    if(bs.mode==='chal') return null;
    var seats=activeSeats(), cap=MODE_CAP[bs.mode];
    if(bs.mode==='2v2'){
      if(seats.length!==4) return 'Il faut exactement 4 joueurs.';
      var c=[0,0]; seats.forEach(function(s){ c[bs.players[s].team]++; });
      if(c[0]!==2) return 'Il faut 2 joueurs dans chaque équipe.';
    }
    var bots = BOT_MODES.indexOf(bs.mode)!==-1 ? (bs.bots||0) : 0, total=seats.length+bots;
    if(bs.mode==='1v1'){
      if(total<2) return 'Il manque un adversaire : invite un 2e joueur ou ajoute 1 bot.';
      if(total>2) return 'En 1 VS 1, il faut 2 tanks en tout : enlève '+(total-2)+' bot'+(total-2>1?'s':'')+'.';
    }
    if(bs.mode==='ffa'||bs.mode==='koth'||bs.mode==='traque'){
      if(total<2) return 'Il faut au moins 2 tanks : invite quelqu’un ou ajoute un bot.';
      if(total>cap) return 'Trop de tanks ('+total+' / '+cap+') : enlève '+(total-cap)+' bot'+(total-cap>1?'s':'')+'.';
    }
    if(bs.mode==='surv' && (seats.length<1 || seats.length>cap)) return 'De 1 à '+cap+' joueurs, tous dans le même camp.';
    return null;
  }
  $('botsStartBtn').addEventListener('click',function(){ sfxValidate(); hostStartMatch(); });
  /* défi « Grimpe ! » : le point plat le plus haut de la moitié d'en face */
  function chalFlag(grid, side, waterStart){
    var best=null;
    for(var fx=40; fx<W-40; fx+=4){
      if((fx-W/2)*side<60) continue;
      var fy=0; while(fy<H-4 && !solidPx(grid, fx, fy)) fy+=2;
      if(fy>=waterStart-20 || fy<40) continue;
      var flat=solidPx(grid, fx-12, fy+6) && solidPx(grid, fx+12, fy+6) && !solidPx(grid, fx-12, fy-14) && !solidPx(grid, fx+12, fy-14);
      if(flat && (!best || fy<best.y)) best={x:fx, y:fy};
    }
    return best || {x:Math.round(W/2+side*W*0.35), y:200};
  }
  function hostStartMatch(){
    if(lobbyProblem()) return;
    var seats=activeSeats();
    var ch = bs.mode==='chal' ? bs.chal : null;
    var mapKey = ch ? ch.map : bs.map==='random' ? openMaps()[Math.floor(Math.random()*openMaps().length)] : bs.map;
    var seed = ch ? ch.seed : Math.floor(Math.random()*1e9)+1;
    var surv=bs.mode==='surv';
    /* en survie, on garde aussi des points d'apparition pour les vagues de bots */
    var nBots = BOT_MODES.indexOf(bs.mode)!==-1 ? (bs.bots||0) : 0;
    var gen=CG.botsMaps.generate(mapKey, surv ? seats.length+6 : seats.length+nBots+(ch ? ch.enemies.length : 0), seed);
    var grid=gen.grid, waterStart=waterOf(mapKey, ch);
    var tanks=seats.map(function(s,i){
      var p=bs.players[s];
      var team = bs.mode==='2v2' ? p.team : surv ? 0 : i;
      return {seat:s, type:p.tank, team:team, name:p.name, hp:TANKS[p.tank].hp, alive:true,
        x:0, y:0, vx:0, vy:0, grounded:true, aim:Math.PI/4, cds:{atk:0, surv:0, spec:0},
        paint:p.paint||PAINTS[0], acc:p.acc||'none', weapon:WEAPONS[p.weapon]?p.weapon:'drill', ko:p.ko||'classic'};
    });
    /* bots ajoutés par l'hôte (1 VS 1, chacun pour soi, roi de la colline) : chacun son camp */
    for(var bi=0;bi<nBots;bi++){
      var btype=AI_TYPES[Math.floor(Math.random()*AI_TYPES.length)];
      tanks.push({seat:AI_SEAT+bi, type:btype, team:seats.length+bi, name:'BOT-'+(bi+1), hp:TANKS[btype].hp, alive:true, ai:true,
        x:0, y:0, vx:0, vy:0, grounded:true, aim:Math.PI/4, cds:{atk:0, surv:0, spec:0}, paint:AI_COLOR, acc:'none',
        weapon:BOT_WEAPONS[Math.floor(Math.random()*BOT_WEAPONS.length)]});
    }
    /* défi : cibles immobiles ou bots, tous dans le camp d'en face */
    if(ch && ch.weapon && tanks[0]) tanks[0].weapon=ch.weapon;
    if(ch && ch.php && tanks[0]){ tanks[0].hp=ch.php; tanks[0].maxHp=ch.php; }
    if(ch) ch.enemies.forEach(function(en, i){
      var nb=0;
      ch.enemies.forEach(function(o, j){ if(j<i && !o.ally && !o.civil && !o.dummy===!en.dummy) nb++; });
      tanks.push(chalTank(ch, en, AI_SEAT+i, nb+1));
    });
    if(ch && tanks[0]){
      if(ch.drain) tanks[0].drain=ch.drain;
      if(ch.leech) tanks[0].leech=ch.leech;
      if(ch.hearts){ tanks[0].heart=25; tanks[0].hp=tanks[0].maxHp=25*ch.hearts; }
      if(ch.morph) tanks[0].weapon=ch.morph[0][1];
      if(ch.ffa) tanks.forEach(function(t, i){ t.team=i; });
    }
    /* deux tanks de la même couleur (hors 2 VS 2) : le second en prend une libre */
    var usedPaint={};
    tanks.forEach(function(t){
      if(usedPaint[t.paint]){ t.paint=PAINTS.filter(function(c){ return !usedPaint[c]; })[0]||t.paint; }
      usedPaint[t.paint]=true;
    });
    /* positions de départ réparties, équipes alternées */
    var order;
    if(bs.mode==='2v2'){
      var a=tanks.filter(function(t){return t.team===0;}), b=tanks.filter(function(t){return t.team===1;});
      if(Math.random()<0.5){ var tmp=a; a=b; b=tmp; }
      shuffle(a); shuffle(b);
      /* de gauche à droite : équipes mélangées, face à face, ou l'une encerclée par l'autre */
      order=[[a[0],b[0],a[1],b[1]], [a[0],a[1],b[0],b[1]], [a[0],b[0],b[1],a[1]]][Math.floor(Math.random()*3)];
    } else order = ch ? tanks.slice() : shuffle(tanks.slice());
    /* défis : toujours les mêmes places ; sinon, tirées au sort partout sur la carte */
    var cands=ch ? [] : landings(grid, gen.cands, waterStart);
    var spawnPts=ch ? gen.spawns.slice() : randomSpawns(cands, order.length, bs.mode);
    order.forEach(function(t,i){
      var sp=spawnPts[i];
      dropTank(grid, t, sp.x, sp.y);
      t.aim = t.x<W/2 ? Math.PI/4 : Math.PI*3/4;
    });
    /* chacun regarde vers l'adversaire le plus proche */
    if(!ch && !surv) tanks.forEach(function(t){
      var f=tanks.filter(function(o){ return o.team!==t.team; }).sort(function(p,q){ return Math.abs(p.x-t.x)-Math.abs(q.x-t.x); })[0];
      if(f) t.aim = f.x>=t.x ? Math.PI/4 : Math.PI*3/4;
    });
    /* défi : cibles placées à une distance choisie du joueur (à portée de tir) */
    var chalDir=1, flag=null, spots=null;
    if(ch){
      if(chapterOf(ch)>1) spots=CG.botsMaps.generate(mapKey, 24, seed).spawns;
      if(ch.start){ var st0=chalSpot(spots, ch.start); dropTank(grid, tanks[0], st0.x, st0.y); }
      var pl=tanks[0], side=pl.x<W/2 ? 1 : -1, used=[{x:pl.x, y:pl.y}];
      chalDir=side;
      ch.enemies.forEach(function(en, i){
        if(!en.dx && !spots) return;
        if(en.at){ dropTank(grid, tanks[1+i], en.at[0], en.at[1]); tanks[1+i].aim=en.at[0]<pl.x ? Math.PI/4 : Math.PI*3/4; used.push({x:en.at[0], y:en.at[1]}); return; }
        var t=tanks[1+i], sp=spots ? chalSpot(spots, en.dx ? pl.x+side*en.dx : t.x, used) : null;
        if(sp){ dropTank(grid, t, sp.x, sp.y); used.push(sp); } else dropTank(grid, t, clamp(pl.x+side*en.dx, 30, W-30), 60);
        t.aim = t.x<pl.x ? Math.PI/4 : Math.PI*3/4;
      });
      /* escorte : l'allié démarre à côté du joueur */
      ch.enemies.forEach(function(en, i){
        if(!en.ally || en.dx || en.at) return;
        var t=tanks[1+i];
        dropTank(grid, t, clamp(pl.x+side*60, 30, W-30), 60);
        t.aim=pl.aim;
      });
      /* drapeau : le point le plus haut de la moitié d'en face */
      if(ch.exit) flag={x:ch.exit, y:chalFloor(grid, ch.exit, 300)};
      else if(ch.goal==='reach') flag=chalFlag(grid, side, waterStart);
    }
    bs.match={grid:grid, pads:gen.pads||[], tanks:tanks, waterY:waterStart, grav:MAPS[mapKey].grav||1, wind:0, crates:[], crateId:0, mines:[], mineId:0, turn:0, map:mapKey, seed:seed, wave:0, aiCount:0, spawns:ch ? gen.spawns.slice() : scatter(cands, surv ? 16 : 10, surv ? 50 : 80), aiKills:0};
    bs.stats={}; bs.saga=sagaNew(); bs.stampAt={};
    tanks.forEach(function(t){ bs.stats[t.seat]={dmg:0, kills:0}; });
    bs.match.aiCount=nBots; if(bs.mode!=='surv') bs.match.aiLevel=2;   /* bots des modes classiques : IA « correcte » */
    if(ch){
      bs.match.aiLevel=ch.aiLevel||2;
      bs.match.chal={id:ch.id, goal:ch.goal, limit:ch.limit, desc:ch.desc, name:ch.name, fog:!!ch.fog, flag:flag};
      bs.match.chalDir=chalDir;
      if(spots) chalSetup(bs.match, ch, spots, chalDir);
    }
    bs.match.hill = (bs.mode==='koth' || (ch && ch.goal==='koth')) ? {x:W/2, w:HILL_W} : null;
    bs.match.koth={};
    /* événement de la partie (pas dans les défis) */
    var mev = (!ch && bs.events!=='off') ? MATCH_EVENT_KEYS[Math.floor(Math.random()*MATCH_EVENT_KEYS.length)] : null;
    bs.match.mevent=mev;
    if(mev==='lowgrav') bs.match.grav*=0.6;
    if(mev==='bigboom') bs.match.boomMul=1.35;
    if(mev==='vampire') bs.match.vamp=true;
    if(mev==='minefield') placeMinefield(bs.match);
    if(surv) hostSpawnWave();
    /* annonce (règles + événement) avant le premier tour */
    bs.phase='intro'; bs.introReady={};
    var introMs = ch ? 12000 : 7000;
    broadcast({type:'match_start', grid:gridEncode(grid), tanks:bs.match.tanks, waterY:waterStart, waterStart:waterStart,
      mode:bs.mode, map:mapKey, seed:seed, hill:bs.match.hill, pads:bs.match.pads, mevent:mev, mines:bs.match.mines, chal:bs.match.chal||null, goals:chalGoals(bs.match), introMs:introMs});
    hostBroadcastLobby();
    clearTimeout(bs.nextTimer);
    bs.nextTimer=setTimeout(hostStartTurn, introMs);
  }
  /* ===================== CAMPAGNE : CONDITIONS DU CHAPITRE 2 ===================== */
  /* un ennemi (ou un allié, un civil, une génératrice) décrit dans CHALLENGES */
  function chalTank(ch, en, seat, nb){
    var boss=!!TANKS[en.type].boss;
    var t={seat:seat, type:en.type, team:en.ally ? 0 : en.civil ? 9 : 1, name:en.name || (en.ally ? 'ALLIÉ' : en.civil ? 'CIVIL' : boss ? 'MÉGA-TITAN' : en.dummy ? 'CIBLE-'+nb : en.num ? 'N° '+en.num : 'BOT-'+nb),
      hp:en.hp||TANKS[en.type].hp, alive:true, ai:true, dummy:!!en.dummy || !!en.civil, mover:!!en.mover || !!en.civil, boss:boss,
      x:0, y:0, vx:0, vy:0, grounded:true, aim:Math.PI/4, cds:{atk:1, surv:1, spec:1}, paint:en.ally ? '#3ad17a' : AI_COLOR, acc:en.acc||'none', weapon:en.weapon || (boss ? 'mega' : 'drill')};
    if(en.hp) t.maxHp=en.hp;
    if(en.lv!==undefined) t.lv=en.lv;
    if(TANKS[en.type].fixed) t.fixed=true;
    ['civil','base','gen','vip','num','back','hunt','tint','fixed'].forEach(function(k){ if(en[k]) t[k]=en[k]; });
    if(en.civil) t.tint='#f4e3b2';
    if(ch.boss && en.vip){ if(ch.boss.armor) t.armor=ch.boss.armor; if(ch.switches) t.openMul=ch.boss.hot; }
    if(en.ally) t.ally=true;
    else if(en.dmg || ch.foeDmg){ t.dmgMul=en.dmg || ch.foeDmg; t.healMul=Math.max(0.5, t.dmgMul); }
    return t;
  }
  /* le point d'apparition (toujours au sol et au sec) le plus proche d'une abscisse */
  function chalSpot(spots, x, used){
    var free=spots.filter(function(p){ return !(used||[]).some(function(u){ return Math.abs(u.x-p.x)<46 && Math.abs(u.y-p.y)<60; }); });
    return (free.length ? free : spots).slice().sort(function(a,b){ return Math.abs(a.x-x)-Math.abs(b.x-x); })[0];
  }
  function chalFloor(grid, x, y){
    while(y>4 && solidPx(grid, x, y)) y-=2;
    while(y<H-4 && !solidPx(grid, x, y+2)) y+=2;
    return y;
  }
  /* le sol a été creusé : l'objectif retombe ; au-dessus de l'eau, il glisse vers la terre ferme la plus proche */
  function chalSettle(m, o, up){
    var y=chalFloor(m.grid, o.x, o.y);
    if(y>=m.waterY-14){
      for(var d=8; d<W; d+=8){
        var xs=[o.x-d, o.x+d], ok=false;
        for(var i=0;i<2 && !ok;i++){
          if(xs[i]<24 || xs[i]>W-24) continue;
          var y2=chalFloor(m.grid, xs[i], Math.min(o.y, 440));
          if(y2<m.waterY-24){ o.x=xs[i]; y=y2; ok=true; }
        }
        if(ok) break;
      }
    }
    o.y=y-(up||0);
  }
  function chalSetup(m, ch, spots, side){
    var pl=m.tanks[0], c=m.chal;
    m.spawns=spots.filter(function(p, i){ return i%2===0; });
    m.aiCount=ch.enemies.length;
    c.cond=ch.cond; c.ch=chapterOf(ch); c.num=chalNum(ch);
    function at(dx){ var p=chalSpot(spots, pl.x+side*dx); return {x:p.x, y:chalFloor(m.grid, p.x, p.y)}; }
    if(ch.ammo) c.ammo=ch.ammo;
    if(ch.waves && !ch.callAt){ c.wave=1; c.waves=ch.waves.length+1; }
    if(ch.parts){ c.parts=ch.parts.length; m.items=ch.parts.map(function(dx, i){ var p=at(dx); return {id:i+1, k:'part', x:p.x, y:p.y-8}; }); }
    if(ch.cup){ var cp=at(ch.cup); m.items=[{id:1, k:'cup', x:cp.x, y:cp.y-8}]; m.home={x:Math.round(pl.x), y:Math.round(pl.y+tankSpec(pl).h/2)}; }
    if(ch.beacons) m.beacons=ch.beacons.map(function(dx){ var p=at(dx); return {x:p.x, y:p.y, on:false}; });
    if(ch.zone) m.zone={x:W/2, w:W+80, next:ch.zone.w0, dmg:ch.zone.dmg};
    if(ch.morph) c.next=TANKS[ch.morph[1][0]].name;
    chalShields(m, ch);
    if(c.ch>2) x3Setup(m, ch);
  }
  /* ce que l'écran doit montrer des objectifs du niveau */
  function chalGoals(m){
    if(!m || !m.chal) return null;
    var o={items:m.items||[], beacons:m.beacons||[], home:m.home||null, zone:m.zone||null};
    if(m.chal.ch>2) ['cata','switches','bomb','crush','magnet','grav'].forEach(function(k){ if(m[k]) o[k]=m[k]; });
    return o;
  }
  /* boucliers : « Chacun son tour » (un seul vulnérable) et le Baron (tant qu'une génératrice tourne) */
  function chalShields(m, ch){
    if(ch.order){
      var first=true;
      m.tanks.forEach(function(t){ if(!t.num || !t.alive) return; t.inv=!first; first=false; });
    }
    var gens=m.tanks.filter(function(t){ return t.gen && t.alive; }).length;
    if(ch.callAt) m.tanks.forEach(function(t){ if(t.vip) t.inv=gens>0; });
    return gens;
  }
  /* le tank du joueur en devient un autre (les roues restent au même endroit) */
  function chalMorph(m, t, type, weapon){
    var feet=t.y+tankSpec(t).h/2, n=TANKS[type];
    t.type=type; t.weapon=weapon; t.cds={atk:0, surv:0, spec:0}; t.hover=false;
    t.x=clamp(t.x, n.w/2+2, W-n.w/2-2); t.y=feet-n.h/2;
    for(var i=0;i<60 && boxHits(m.grid, t.x, t.y, n.w, n.h);i++) t.y-=1;
    t.grounded=boxHits(m.grid, t.x, t.y+1, n.w, n.h);
  }
  /* point d'apparition loin du joueur, au sec, sans personne dessus */
  function chalFarSpot(m, k){
    var me=m.tanks.filter(function(t){ return !t.ai; })[0];
    var pts=m.spawns.filter(function(p){ return chalFloor(m.grid, p.x, p.y)<m.waterY-20 && !m.tanks.some(function(t){ return t.alive && Math.abs(t.x-p.x)<44 && Math.abs(t.y-p.y)<60; }); });
    if(!pts.length) pts=m.spawns.slice();
    pts.sort(function(a,b){ return Math.abs(b.x-me.x)-Math.abs(a.x-me.x); });
    return pts[Math.min(k||0, pts.length-1)];
  }
  function chalPlace(m, t, p){
    dropTank(m.grid, t, p.x, p.y);
    t.vx=0; t.vy=0; t.grounded=true; t.aim = t.x<W/2 ? Math.PI/4 : Math.PI*3/4;
  }
  function chalSpawnWave(m, ch, list){
    m.tanks=m.tanks.filter(function(t){ return !t.ai || t.alive || t.ally || t.back; });      /* les épaves disparaissent */
    list.forEach(function(en){
      var t=chalTank(ch, en, AI_SEAT+(m.aiCount++), m.aiCount);
      chalPlace(m, t, chalFarSpot(m, 0));
      m.tanks.push(t); bs.stats[t.seat]={dmg:0, kills:0};
    });
  }
  /* début de tour : tout ce qui change d'un tour à l'autre dans un niveau du chapitre 2 */
  function chalTurn(m, ch){
    var c=m.chal, me=m.tanks.filter(function(t){ return !t.ai; })[0];
    c.note=c.nextNote||''; c.nextNote='';
    /* ennemis qui reviennent : le compte à rebours s'affiche sur l'épave */
    m.tanks.forEach(function(t){
      if(!t.back || t.alive) return;
      t.wait = t.wait===undefined ? t.back : t.wait-1;
      if(t.wait>0) return;
      delete t.wait; delete t.curse;
      t.alive=true; t.hp=Math.round(maxHp(t)*0.6); t.cds={atk:1, surv:1, spec:1}; t.frozen=false; t.hover=false;
      chalPlace(m, t, chalFarSpot(m, 0));
      c.note='🔧 '+t.name+' EST DE RETOUR !';
    });
    var gens=chalShields(m, ch), vip=m.tanks.filter(function(t){ return t.vip; })[0];
    if(ch.callAt && vip && vip.alive){
      if(!gens && !c.open){ c.open=true; c.note='💥 LE BOUCLIER DU BARON EST TOMBÉ !'; }
      if(vip.hp<=maxHp(vip)*ch.callAt && !c.called){ c.called=true; c.note='⚠ LE BARON APPELLE DU RENFORT !'; chalSpawnWave(m, ch, ch.waves[0]); }
      c.gens=gens;
    }
    if(ch.order){ var cur=m.tanks.filter(function(t){ return t.num && t.alive; })[0]; if(cur){ if(c.cur && c.cur!==cur.num) c.note='🎯 AU TOUR DU N° '+cur.num+' !'; c.cur=cur.num; } }
    if(ch.morph && me && me.alive){
      var n=ch.morph.length, f=ch.morph[(m.turn-1)%n];
      if(m.turn>1){ chalMorph(m, me, f[0], f[1]); c.note='🎭 '+TANKS[f[0]].name+' !'; }
      c.next=TANKS[ch.morph[m.turn%n][0]].name;
    }
    if(m.zone && ch.zone && m.turn>1){ m.zone.w=m.zone.next; m.zone.next=Math.max(ch.zone.w1, m.zone.w-ch.zone.step); }
    (m.items||[]).forEach(function(o){ chalSettle(m, o, 8); });
    (m.beacons||[]).forEach(function(o){ chalSettle(m, o, 0); });
    if(m.home) chalSettle(m, m.home, 0);
    if(m.chal.flag && c.ch>2) m.chal.flag.y=chalFloor(m.grid, m.chal.flag.x, 200);
    if(c.ch>2) x3Turn(m, ch, me);
  }
  /* ===================== CAMPAGNE : CHAPITRE 3 =====================
     x3Turn prépare le tour (avant que quiconque ne vise) : bombe, roulette, public, broyeuse, aimant, boss.
     Ce qui se voit part dans chalGoals ; ce qui se joue est dans simulateTurn. */
  function x3Setup(m, ch){
    m.lava=ch.lava||0; m.safe=m.spawns; m.grid0=new Uint8Array(m.grid); m.grav0=m.grav;
    if(ch.crush) m.crush={x:ch.crush.x, dir:1, step:0, stun:0, safe:true};
    if(ch.magnet) m.magnet={x:ch.magnet.x, y:ch.magnet.y, r:ch.magnet.r, on:false};
    if(ch.switches) armSwitches(m, ch, 0);
    if(ch.crowd) m.chal.crowd=0;
    if(ch.roulette) m.chal.nextRule=ROUL_ORDER[0];
  }
  function armSwitches(m, ch, n){ m.switches=ch.switches[n%ch.switches.length].map(function(q){ return {x:q[0], y:q[1], on:false}; }); }
  function aliveBy(m, f){ return m.tanks.filter(function(t){ return t.alive && f(t); }); }
  function x3Turn(m, ch, me){
    var c=m.chal;
    if(ch.bomb){
      if(m.bomb && !m.bomb.done && !aliveBy(m, function(t){ return t.seat===m.bomb.seat; }).length) m.bomb.done=true;      /* le porteur est détruit : la bombe aussi */
      if(!m.bomb || m.bomb.done){
        /* la nouvelle va au tank le mieux portant (en %), jamais deux fois de suite au même */
        var last=m.bomb ? m.bomb.last : (me ? me.seat : -1), pool=aliveBy(m, function(t){ return t.seat!==last; });
        pool.sort(function(a, b){ return b.hp/maxHp(b)-a.hp/maxHp(a) || a.seat-b.seat; });
        var h=pool[0]; m.bomb=h ? {seat:h.seat, last:h.seat, left:ch.bomb.left, dmg:ch.bomb.dmg, moved:false} : null;
        if(h) c.note='💣 LA BOMBE EST SUR '+(h===me ? 'TOI' : h.name)+' !';
      } else {
        m.bomb.left--; m.bomb.moved=false; m.bomb.last=m.bomb.seat;
        if(m.bomb.left<=1) c.note='💣 ELLE SAUTE À LA FIN DU TOUR !';
      }
    }
    if(ch.roulette){
      c.rule=c.nextRule; c.nextRule=ROUL_ORDER[m.turn%ROUL_ORDER.length];
      m.grav=m.grav0*(c.rule==='low' ? 0.5 : c.rule==='heavy' ? 1.7 : 1); m.boomMul=c.rule==='boom' ? 1.5 : 1; m.vamp=c.rule==='vamp';
      if(c.rule==='quick') m.tanks.forEach(function(t){ t.cds={atk:0, surv:0, spec:0}; });
      c.note=ROULETTE[c.rule].ico+' '+ROULETTE[c.rule].name+' !';
    }
    if(ch.crowd){
      c.gift=c.crowd>=3 ? 1 : c.crowd<=-3 ? -1 : 0;
      if(c.gift){
        c.crowd=0;
        if(c.gift>0 && me && me.alive){ me.hp=Math.min(maxHp(me), me.hp+35); me.cds={atk:0, surv:0, spec:0}; c.note='👏 LE PUBLIC T’ADORE : +35 PV, TOUT RECHARGÉ !'; }
        else c.note='🍅 LE PUBLIC TE BOMBARDE !';
      }
    }
    if(m.crush){
      var q=m.crush; q.safe=false;
      if(q.stun>0) q.stun--;
      q.step=m.turn<2 || q.stun ? 0 : ch.crush.step+ch.crush.more*(m.turn-2);
      if(m.turn===2) c.note='⚙️ LA BROYEUSE DÉMARRE !';
      else if(q.stun) c.note='🔧 BROYEUSE BLOQUÉE !';
    }
    if(m.magnet){ m.magnet.on=m.turn>1 && m.turn%2===0; if(m.magnet.on) c.note='🧲 L’AIMANT S’ALLUME !'; }
    if(ch.boss) bossTurn(m, ch, me);
  }
  /* après le vent et les caisses : ce que le hasard des tours normaux aurait écrasé */
  function x3Late(m, me){
    var c=m.chal;
    if(c.rule==='storm') m.wind=(m.turn%2 ? 1 : -1)*2.2;
    if(c.rule==='meteor'){ var pts=[]; for(var i=0;i<7;i++) pts.push(Math.round((i+0.15+Math.random()*0.7)/7*(W-80)+40)); m.tevent={k:'meteor', pts:pts}; }
    if(c.gift<0 && me) m.strike={x:Math.round(clamp(me.x, 110, W-110)), w:190};
  }
  /* ----- le cerveau des boss -----
     Un cataclysme tous les « every » tours (deux fois sur trois en phase 2), tiré d'un sac pour ne pas se répéter.
     Chaque attaque est essayée dans une copie du monde : elle n'est gardée que si le joueur a au moins trois
     façons de s'en sortir sans une égratignure (« out » : les dragons n'en laissent que deux, puis une seule quand ils enragent). */
  function bossTurn(m, ch, me){
    var b=ch.boss, c=m.chal, t=m.tanks.filter(function(o){ return o.vip; })[0], S=m.bossS||(m.bossS={next:b.first, bag:[], open:0, arm:0, reg:0});
    m.cata=null; m.regenNow=null;
    if(!t || !t.alive || !me || !me.alive) return;
    t.busy=false; t.frozen=false;
    var frac=t.hp/maxHp(t), ph=frac<=(b.p3||0) ? 3 : frac<=b.p2 ? 2 : 1;
    if(ph>(S.ph||1)){
      S.ph=ph; c.ph=ph;
      c.note=ph===3 ? '☠️ '+t.name+' PERD LE CONTRÔLE !' : '🔥 '+t.name+' ENRAGE !';
      if(b.call && ph===2) chalSpawnWave(m, ch, b.call);
    }
    /* armure : les interrupteurs l'ouvrent, puis la forge la referme et rebâtit le terrain */
    if(ch.switches){
      if(m.opened){ m.opened=false; S.open=b.open; c.note='🔓 ARMURE OUVERTE : FEU !'; }
      else if(S.open>0 && !--S.open){ S.arm++; t.armor=b.armor; armSwitches(m, ch, S.arm); S.reg=1; c.note='🔒 L’ARMURE SE REFERME'; }
      c.open=S.open;
    } else if(b.pulse){
      /* cœur à nu au tour qui suit un cataclysme ; tout le temps quand il perd le contrôle */
      var hot=S.last || ph===3; t.armor=hot ? b.hot : b.armor; c.open=hot ? 1 : 0;
      if(S.last && !c.note) c.note='💗 SON CŒUR EST À NU : FEU !';
    }
    S.last=false; S.up=false;
    if(m.cracked){ m.cracked=false; S.reg=2; }
    if(S.reg>0 && !--S.reg && b.regen) bossRegen(m);
    /* l'ultime : annoncé un tour avant (il s'envole), puis il s'écrase */
    if(S.ult){ m.cata=ultHit(m, ch, t, S.ult, ph); S.ult=null; S.prev='ult'; S.last=true; S.next=ph===3 ? 1 : 2; t.busy=true; c.open=0; return; }
    if(--S.next>0) return;
    if(b.ult){
      S.un=(S.un===undefined ? 1 : S.un)+1;
      if(S.un>=(ph===3 ? b.ult-1 : b.ult)+1){ S.un=0; S.ult=ultAim(m, t, me); m.cata=Object.assign({k:'ultgo', seat:t.seat}, S.ult); t.busy=true; return; }
    }
    /* quel cataclysme ? */
    var kinds=[];
    for(var i=0;i<b.moves.length*2 && kinds.length<4;i++){
      if(!S.bag.length) S.bag=shuffle(b.moves.slice());
      var k=S.bag.pop(); if(k!==S.prev && kinds.indexOf(k)===-1) kinds.push(k);
    }
    for(i=0;i<kinds.length && !m.cata;i++) for(var v=0;v<(b.big && kinds[i]==='charge' ? 5 : 3) && !m.cata;v++){
      var ct=bossPlan(m, ch, t, me, kinds[i], v, ph);
      if(ct && bossFair(m, ct, me, (b.out||[3,3])[ph>1 ? 1 : 0])) m.cata=ct;
    }
    kinds.forEach(function(q){ if(!m.cata || q!==m.cata.k) S.bag.push(q); });
    if(!m.cata){ S.next=1; return; }
    S.prev=m.cata.k; S.last=true; S.n=(S.n||0)+1; t.busy=m.cata.k!=='bolts';
    S.next=ph===3 ? 1 : ph===2 && S.n%2 ? 1 : b.every;
    if(ph===3 && S.n%3===0) S.next=2;
  }
  /* où il va s'écraser : sur le joueur (75 % du plateau, puis des météorites) ou au centre (la moitié, et le plateau casse) */
  function ultAim(m, t, me){
    var X0=132, X1=828, mid=Math.random()<0.5, x=Math.round(mid ? W/2 : clamp(me.x, X0+34, X1-34)), w=(X1-X0)*(mid ? 0.5 : 0.75), a=clamp(x-w/2, X0, X1-w);
    var z=[Math.round(a), Math.round(a+w)], safe=[[X0,z[0]],[z[1],X1]].filter(function(q){ return q[1]-q[0]>40; });
    if(z[0]-X0<41) z[0]=-60; if(X1-z[1]<41) z[1]=W+60;
    return {x:x, mid:mid, z:z, safe:safe, side:x>W/2+60 ? -1 : x<W/2-60 ? 1 : t.x>=W/2 ? 1 : -1};
  }
  function ultHit(m, ch, t, U, ph){
    var g=m.regenNow ? m.grid0 : m.grid, d=ch.boss.dmg, al=m.tanks.filter(function(q){ return q.ally && q.alive; })[0], mets=U.mid ? [] : comets(g, 6+ph*2, 110, 850);
    /* au moins un endroit où se poser dans la zone verte : sinon la météorite la plus gênante est retirée */
    function free(){ return U.safe.some(function(q){ for(var x=q[0]+22, n=0;x<=q[1]-22;x+=4){ n=mets.every(function(o){ return Math.abs(o[0]-x)>56; }) ? n+1 : 0; if(n>=7) return true; } return false; }); }
    while(mets.length && !free()){ var q=U.safe[0], c=(q[0]+q[1])/2; mets.sort(function(a,b){ return Math.abs(b[0]-c)-Math.abs(a[0]-c); }).pop(); }
    return Object.assign({k:'ult', seat:t.seat, ally:al ? al.seat : -1, dmg:d.ult, ad:40, wd:26, md:d.comet, mets:shuffle(mets)}, U);
  }
  /* n points d'impact au hasard, un peu écartés : [x, sol, côté d'où elle arrive] */
  function comets(g, n, x0, x1){
    var o=[]; for(var i=0;i<n*12 && o.length<n;i++){ var x=Math.round(x0+Math.random()*(x1-x0)), y=chalFloor(g, x, 30); if(y<430 && o.every(function(q){ return Math.abs(q[0]-x)>52; })) o.push([x, y, Math.random()<0.5 ? 1 : -1]); }   /* jamais dans le vide */
    return o;
  }
  function bossRegen(m){
    var cells=[], vals=[]; for(var i=0;i<m.grid0.length;i++) if(m.grid0[i] && !m.grid[i]){ cells.push(i); vals.push(m.grid0[i]); }
    if(cells.length) m.regenNow={cells:cells, vals:vals};
  }
  function bossPlan(m, ch, t, me, k, v, ph){
    var o={k:k, seat:t.seat, dmg:(ch.boss.dmg||{})[k]||30}, sd=v%2 ? -1 : 1, x, i, s=tankSpec(t), xs=[], g=m.regenNow ? m.grid0 : m.grid, big=!!ch.boss.big;
    if(big) o.big=true;      /* OXYDE-Ω : tout est plus gros */
    function floor(q){ return chalFloor(g, q, 30); }
    function dry(q){ return q>30 && q<W-30 && floor(q)<m.waterY-24; }
    if(Math.random()<0.5) sd=-sd;
    if(k==='rain'){
      /* une zone verte à portée de saut, une autre plus loin */
      var gaps=[], d0=130+Math.random()*70; [sd, -sd].some(function(q){ for(var e=0;e<5;e++){ x=me.x+q*(d0+e*22); if(dry(x) && dry(x-26) && dry(x+26) && Math.abs(x-t.x)>s.w/2+40){ gaps.push([Math.round(x), 116]); return true; } } return false; });
      if(!gaps.length) return null;
      for(i=0;i<12 && gaps.length<(ph>1 ? 2 : 3);i++){ x=60+Math.random()*(W-120); if(dry(x) && Math.abs(x-t.x)>s.w/2+70 && gaps.every(function(q){ return Math.abs(q[0]-x)>210; })) gaps.push([Math.round(x), 116]); }
      var pas=big ? 50 : 43; for(x=22;x<W;x+=pas) if(gaps.every(function(q){ return Math.abs(q[0]-x)>q[1]/2+(big ? 27 : 18); })) xs.push(Math.round(x));
      o.w=pas; o.xs=xs; o.gaps=gaps; o.r=48;
    } else if(k==='bolts'){
      for(i=-3;i<=3;i++){ x=me.x+i*42+sd*v*24; if(x>16 && x<W-16) xs.push(Math.round(x)); }
      o.w=42; o.xs=xs;
    } else if(k==='charge'){
      var x0=t.x, y0=t.y, dx=me.x-x0, dy=me.y-y0, L=Math.hypot(dx,dy)||1, x1=clamp(me.x+dx/L*150, 44, W-44), y1=clamp(me.y+dy/L*40, 44, m.waterY-60);
      o.hw=big ? (ph>1 ? 60 : 50) : 34; o.home=[t.x, t.y-12]; o.legs=[[Math.round(x0),Math.round(y0),Math.round(x1),Math.round(y1)]];
      if(ph>1 || ch.boss.legs){ var yb=clamp(big ? [me.y-60, 90, me.y-170, me.y, 200][v] : me.y-(ph>1 ? 0 : 60)-v*20, 60, m.waterY-60); o.legs.push([Math.round(x1),Math.round(y1),x1<W/2 ? W-60 : 60,Math.round(yb)]); }
      if(big && ph>1 && v<2){ var lt=o.legs[o.legs.length-1]; o.legs.push([lt[2],lt[3],clamp(Math.round(W-lt[2]+(lt[2]<W/2 ? -90 : 90)), 60, W-60),lt[3]>200 ? 110 : 300]); }
      /* Ω se repose de l'autre côté du plateau */
      if(ch.boss.pulse){ var hx=W-t.x; if(!m.tanks.some(function(q){ return q!==t && q.alive && Math.abs(q.x-hx)<110; }) && dry(hx) && dry(hx-40) && dry(hx+40)) o.home=[hx, 300]; }
    } else if(k==='tide'){ if(m.map!=='forge') return null; o.y=386; }
    else if(k==='beams'){
      var mx=t.x+(me.x>=t.x ? 1 : -1)*s.w*0.42, my=t.y-s.h/2-(s.mz||0), a0=Math.atan2(me.y-my, me.x-mx), n=ph>1 ? 2 : 1, dr=me.x>=t.x ? 1 : -1; o.hw=big ? (n>1 ? 30 : 36) : 17; o.ls=[];
      /* Ω : un rayon par tête */
      var HD=big ? [[71,-51],[56,-76],[79,-15]] : null;
      for(i=-n;i<=n;i++){ var a=a0+i*((big ? 0.44 : 0.36)+v*0.05), hd=HD && HD[i===0 ? 0 : i*dr<0 ? 1 : 2], hx0=hd ? t.x+dr*hd[0] : mx, hy0=hd ? t.y+hd[1] : my; o.ls.push([Math.round(hx0), Math.round(hy0), Math.round(hx0+Math.cos(a)*1100), Math.round(hy0+Math.sin(a)*1100)]); }
    } else if(k==='omega'){
      var al=m.tanks.filter(function(q){ return q.ally && q.alive; })[0], d=al ? Math.abs(al.x-me.x) : 0; if(!al || d>330) return null;
      o.x=Math.round(al.x); o.y=Math.round(al.y-4); o.r=big ? 84 : 104; o.ally=al.seat;
    } else if(k==='crack'){
      var N=5, X0=132, sw=(828-132)/N, mine=clamp(Math.floor((me.x-X0)/sw),0,N-1), pick=[mine], order=shuffle([0,1,2,3,4]);
      order.forEach(function(q){ if(pick.length<(ph>1 || big ? 3 : 2) && pick.indexOf(q)===-1) pick.push(q); });
      pick=pick.filter(function(q){ return X0+q*sw>t.x+s.w/2+2 || X0+(q+1)*sw<t.x-s.w/2-2; }); if(pick.indexOf(mine)===-1) return null;
      o.segs=pick.map(function(q){ return [Math.round(X0+q*sw), Math.round(X0+(q+1)*sw)]; });
    } else if(k==='wave'){ if(!boxHits(m.grid, t.x, t.y+4, s.w, s.h)) return null; o.x=Math.round(t.x); if(big){ o.hh=48; o.gap=12; } }
    else if(k==='hole'){ x=clamp(me.x+sd*(20+v*30), 220, W-220); o.x=Math.round(x); o.y=Math.round(Math.min(floor(x), 420)-70); o.r=big ? 460 : 300; o.acc=big ? 360 : 1050; o.br=big ? 185 : 118; }
    /* enragé : des météorites en plus, n'importe où (sauf si ça ne laisse plus d'issue) */
    if(big && ph>1 && v<(k==='charge' ? 1 : 2) && !/^(omega|rain)$/.test(k)){ o.mets=comets(g, ph===3 ? 5 : 3, 110, 850); o.md=ch.boss.dmg.comet; }
    return o;
  }
  /* le joueur a-t-il « need » sorties ? (déplacements seulement, sans les autres tanks) */
  function bossFair(m, ct, me, need){
    var ok=0, seat=me.seat, list=[];
    [1,-1].forEach(function(sd){ [[62,1],[45,0.8],[72,0.75],[35,0.6],[55,0.55],[80,1]].forEach(function(q){ var a=q[0]*Math.PI/180; list.push({kind:'move', a:sd>0 ? a : Math.PI-a, p:q[1]}); }); [0.5,1].forEach(function(p){ list.push({kind:'move', a:sd>0 ? 0.02 : Math.PI-0.02, p:p}); }); });
    shuffle(list);
    return list.some(function(a){
      var st=aiClone(m), acts={}; st.cata=ct; acts[seat]=a; simulateTurn(st, acts);
      var q=st.tanks.filter(function(o){ return o.seat===seat; })[0]; if(q.alive && q.hp>=me.hp) ok++;
      return ok>=need;
    });
  }
  /* étoiles : le nombre de tours (chapitre 1) ou ce qui compte dans le niveau */
  function chalStars(ch, m, me){
    var v, st=ch.stars;
    function hi(x){ return x>=st[0] ? 3 : x>=st[1] ? 2 : 1; }
    if(ch.goal==='survive' || ch.starBy==='hp') return hi(me.hp/maxHp(me)*100);
    if(ch.starBy==='ammo') return hi(m.chal.ammo);
    if(ch.starBy==='hearts') return hi(Math.round(me.hp/me.heart));
    if(ch.starBy==='base'){ v=m.tanks.filter(function(t){ return t.base; })[0]; return hi(v.hp/maxHp(v)*100); }
    if(ch.starBy==='civil'){ v=m.tanks.filter(function(t){ return t.civil && t.hp<maxHp(t); }).length; return v<=st[0] ? 3 : v<=st[1] ? 2 : 1; }
    return m.turn<=st[0] ? 3 : m.turn<=st[1] ? 2 : 1;
  }
  /* « Champ de mines » : 8 mines neutres réparties, loin des tanks */
  function placeMinefield(m){
    for(var i=0;i<8;i++){
      for(var tries=0;tries<12;tries++){
        var x=Math.round(((i+0.2+Math.random()*0.6)/8)*(W-60)+30), y=0;
        while(y<H-4 && !solidPx(m.grid, x, y+3)) y+=2;
        if(y>=m.waterY-6) continue;
        if(m.tanks.some(function(t){ return Math.abs(t.x-x)<45; })) continue;
        m.mines.push({id:(m.mineId=(m.mineId||0)+1), x:x, y:y, owner:-1});
        break;
      }
    }
  }
  /* ===================== LES MOMENTS DU COMBAT =====================
     L'hôte garde en mémoire de quoi dessiner la page de BD de la fin (js/bots-comic.js) : le plus gros
     coup, le moment le plus bête et le dernier K.O., chacun avec le terrain et la place des tanks à cet
     instant. Il compte aussi ce que chacun a fait, pour lui donner un titre. */
  function sagaNew(){ return {hits:[], funs:[], ko:null, st:{}, first:null}; }
  function sagaStat(S, seat){ return S.st[seat]||(S.st[seat]={best:0, self:0, friend:0, taken:0, swim:0, shots:0, miss:0, moves:0, crates:0, stamps:0, pass:0}); }
  function sagaTurn(m, res, grid0, start, acts){
    var S=bs.saga; if(!S) return;
    var hits={}, dealt={}, hurtBy={}, booms={}, falls=[], kills=[];
    function tk(seat){ return m.tanks.filter(function(t){ return t.seat===seat; })[0]; }
    function real(t){ return t && !t.dummy && !t.civil && !t.gen && !t.base; }
    res.events.forEach(function(e){
      var t=tk(e.seat);
      if(e.type==='dmg' && t){
        var f=tk(e.by); if(!f) return;
        dealt[f.seat]=true;
        var id=f.seat+'>'+t.seat, h=hits[id]||(hits[id]={by:f.seat, to:t.seat, n:0, top:0, t:e.t});
        h.n+=e.n; if(e.n>=h.top){ h.top=e.n; h.t=e.t; }
        if(f!==t) (hurtBy[t.seat]=hurtBy[t.seat]||[]).push(f.seat);
      } else if(e.type==='boom'){ if(e.o!==undefined && !e.cat) booms[e.o]=e; }
      else if(e.type==='drown') falls.push(e);
      else if(e.type==='kill') kills.push(e);
      else if(e.type==='crate') sagaStat(S, e.seat).crates++;
    });
    /* une photo : terrain et tanks à l'instant T */
    function snap(k, T, x, y, more){
      var g=new Uint8Array(grid0), fr=res.frames[0], hp={}, dead={}, path=null;
      res.events.forEach(function(e){
        if(e.t>T) return;
        if(e.type==='boom') carve(g, e.x, e.y, e.r, e.wr);
        else if(e.type==='drill') carve(g, e.x, e.y, e.r||9, e.wr||e.r||9);
        else if(e.type==='unwall') e.cells.forEach(function(i){ g[i]=EMPTY; });
        else if(e.type==='wall') e.cells.forEach(function(i){ g[i]=STONE; });
        else if(e.type==='build') e.cells.forEach(function(i){ g[i]=DIRT; });
        else if(e.type==='fill') e.cells.forEach(function(i, j){ g[i]=e.vals[j]; });
        else if(e.type==='crush') eatColumns(g, {x:e.x, dir:1});
        else if(e.type==='kill' && e.t<T) dead[e.seat]=true;
      });
      res.frames.forEach(function(f){ if(f.t<=T) fr=f; });
      var mo={k:k, turn:m.turn, x:Math.round(x), y:Math.round(y), g:g, wy:Math.round(m.waterY), tanks:start.map(function(st, i){
        var t=tk(st.seat), o={seat:st.seat, x:Math.round(fr.k[i*2]), y:Math.round(fr.k[i*2+1]), alive:st.alive && !dead[st.seat]};
        ['type','team','name','aim','paint','acc','ai','boss','tint','ally','ko'].forEach(function(p){ if(t[p]!==undefined) o[p]=t[p]; });
        return o;
      })};
      for(var q in more) mo[q]=more[q];
      /* la course de l'obus jusqu'ici */
      if(mo.by!==undefined){
        var mine={}, runs={}, bd=70;
        res.events.forEach(function(e){ if(e.type==='proj' && e.o===mo.by) mine[e.id]=true; });
        res.frames.forEach(function(f){ if(f.t<=T) for(var j=0;j<f.p.length;j+=3) if(mine[f.p[j]]) (runs[f.p[j]]=runs[f.p[j]]||[]).push(Math.round(f.p[j+1]), Math.round(f.p[j+2])); });
        Object.keys(runs).forEach(function(id){ var r=runs[id], d=Math.hypot(r[r.length-2]-x, r[r.length-1]-y); if(d<bd){ bd=d; path=r; } });
        if(path) mo.path=path.slice(-60);
      }
      return mo;
    }
    function keep(list, score, turn, make){
      if(list.length>=3 && score<=list[2].score) return;
      var mo=make(); mo.score=score; list.push(mo);
      list.sort(function(a, b){ return b.score-a.score; }); list.length=Math.min(3, list.length);
    }
    function what(seat){
      var a=acts[seat], t=tk(seat); if(!a || !t || !t.type) return '';
      return a.kind==='shot' ? 'TIR' : a.kind==='atk' ? TANKS[t.type].atk.name : a.kind==='spec' ? (WEAPONS[t.weapon]||WEAPONS.drill).name : a.kind==='gad' ? 'Gadget' : '';
    }
    Object.keys(hits).forEach(function(id){
      var h=hits[id], f=tk(h.by), t=tk(h.to), a=sagaStat(S, h.by), b=sagaStat(S, h.to);
      if(f===t) a.self+=h.n; else if(f.team===t.team) a.friend+=h.n; else a.best=Math.max(a.best, h.n);
      if(f!==t) b.taken+=h.n;
      if(!real(t) && f!==t) return;
      var more={by:h.by, to:h.to, n:h.n, w:what(h.by)}, fr=null;
      res.frames.forEach(function(q){ if(q.t<=h.t) fr=q; }); var i=m.tanks.indexOf(t), hx=fr ? fr.k[i*2] : t.x, hy=fr ? fr.k[i*2+1] : t.y;
      if(f===t){ if(h.n>=12) keep(S.funs, 42+h.n, m.turn, function(){ return snap('self', h.t, hx, hy, more); }); }
      else if(f.team===t.team){ if(h.n>=12) keep(S.funs, 40+h.n, m.turn, function(){ return snap('friend', h.t, hx, hy, more); }); }
      else if(h.n>=10) keep(S.hits, h.n+(f.ai ? 0 : 0.5), m.turn, function(){ return snap('hit', h.t, hx, hy, more); });
    });
    falls.forEach(function(e){
      var t=tk(e.seat), alone=!hurtBy[e.seat], i=m.tanks.indexOf(t), fr=null; if(!real(t)) return;
      if(alone) sagaStat(S, e.seat).swim++;
      res.frames.forEach(function(q){ if(q.t<=e.t) fr=q; });
      keep(S.funs, (alone ? 100 : 55)+(t.ai ? 0 : 8), m.turn, function(){ return snap('drown', e.t, fr ? fr.k[i*2] : t.x, m.waterY, {to:e.seat, alone:alone}); });
    });
    m.tanks.forEach(function(t){
      var a=acts[t.seat], st=sagaStat(S, t.seat), b=booms[t.seat]; if(!a || !real(t)) return;
      if(a.kind==='move') st.moves++; else if(a.kind==='pass') st.pass++;
      if(!/^(shot|atk|spec)$/.test(a.kind) || (a.kind==='spec' && (WEAPONS[t.weapon]||{}).util)) return;
      st.shots++; if(dealt[t.seat]) return;
      st.miss++;
      /* tir raté : à quelle distance de l'ennemi le plus proche ? */
      var d=Infinity, foe=null; if(!b) return;
      m.tanks.forEach(function(o){ var q=Math.hypot(o.x-b.x, o.y-b.y); if(o.team!==t.team && real(o) && q<d){ d=q; foe=o; } });
      if(foe && d>90) keep(S.funs, 8+Math.min(24, d/26)+(t.ai ? 0 : 6), m.turn, function(){ return snap('miss', b.t, b.x, b.y, {by:t.seat, to:foe.seat, w:what(t.seat)}); });
    });
    kills.forEach(function(e){
      var t=tk(e.seat); if(!real(t)) return;
      if(S.first===null) S.first=e.seat;
      var i=m.tanks.indexOf(t), fr=null; res.frames.forEach(function(q){ if(q.t<=e.t) fr=q; });
      var wet=falls.some(function(q){ return q.seat===e.seat; }), h=hits[e.by+'>'+e.seat];
      S.ko=snap(m.catStruck ? 'cat' : 'ko', e.t, fr ? fr.k[i*2] : t.x, wet ? m.waterY : fr ? fr.k[i*2+1] : t.y, {by:e.by===e.seat ? undefined : e.by, to:e.seat, wet:wet, n:h ? h.n : 0, w:what(e.by)});
    });
  }
  /* la fin : on choisit trois moments différents, et un titre pour chacun */
  function sagaEnd(m, winners){
    var S=bs.saga; if(!S) return null;
    var ko=S.ko, same=function(a, b){ return a && b && a.turn===b.turn && a.to===b.to; };
    var hit=S.hits.filter(function(h){ return !same(h, ko); })[0], fun=S.funs.filter(function(f){ return !same(f, ko) && !same(f, hit); })[0];
    if(!hit && !fun) hit=S.hits[0];                       /* combat éclair : le même coup, vu de près */
    var list=[hit, fun].filter(Boolean).sort(function(a, b){ return a.turn-b.turn; }).concat(ko||[]);
    var cast=m.tanks.filter(function(t){ return !t.dummy && !t.civil && !t.gen && !t.base && (bs.mode!=='surv' || !t.ai); });
    if(m.chal) cast=cast.filter(function(t){ return !t.ai; }).concat(cast.filter(function(t){ return t.ai && (t.vip || t.boss || t.ally); }), cast.filter(function(t){ return t.ai && !t.vip && !t.boss && !t.ally; })).slice(0, 3);
    return {turns:m.turn, map:m.map, seed:m.seed, titles:sagaTitles(m, cast, winners),
      list:list.map(function(o){ var c=Object.assign({}, o, {g:gridEncode(o.g)}); delete c.score; return c; })};
  }
  function sagaTitles(m, cast, winners){
    var S=bs.saga, out={}, used={}, list=[];
    function st(t){ return sagaStat(S, t.seat); }
    function add(w, t, title){ if(t) list.push({w:w, seat:t.seat, title:title}); }
    /* celui qui a le plus de f (au moins min, et pas d'égalité) */
    function top(f, min){ var r=cast.slice().sort(function(a, b){ return f(b)-f(a); }); return r[0] && f(r[0])>=min && (!r[1] || f(r[0])>f(r[1])) ? r[0] : null; }
    function dmg(t){ return (bs.stats[t.seat]||{}).dmg||0; }
    add(92, top(function(t){ return st(t).self; }, 18), 'Son pire ennemi');
    add(91, top(function(t){ return st(t).friend; }, 18), 'Allié de personne');
    add(90, top(function(t){ return (bs.stats[t.seat]||{}).kills||0; }, 3), 'Une armée à soi seul');
    add(80, top(dmg, 40), 'Le Démolisseur');
    add(78, top(function(t){ return st(t).best; }, 45), 'La Grosse Artillerie');
    add(70, top(function(t){ var s=st(t); return s.miss>=3 ? s.miss/s.shots : 0; }, 0.6), 'Tireur du dimanche');
    add(66, top(function(t){ return st(t).stamps; }, 4), 'Grande gueule');
    add(64, top(function(t){ return st(t).crates; }, 2), 'Roi de la caisse');
    add(62, top(function(t){ return st(t).moves; }, 4), 'Le Kangourou');
    add(60, top(function(t){ return st(t).taken; }, 60), 'Sac de frappe');
    cast.forEach(function(t){
      var s=st(t), won=winners.indexOf(t.seat)!==-1, hp=t.hp/maxHp(t);
      if(m.catStruck && !t.alive) add(110, t, 'Victime du chat');
      if(s.swim && !t.alive) add(100, t, 'Tombé tout seul');
      if(won && t.alive && hp<=0.15) add(88, t, 'Miraculé du jour');
      if(won && t.alive && hp>=0.9) add(86, t, 'Même pas une rayure');
      if(s.shots>=3 && s.miss/s.shots<=0.2) add(72, t, 'Œil de lynx');
      if(!dmg(t)) add(50, t, 'Touriste');
      if(cast.length>2 && S.first===t.seat) add(45, t, 'Parti trop tôt');
      if(s.pass>=3) add(40, t, 'Statue');
      if(won) add(30, t, 'Toujours debout');
      ['Figurant de luxe','Mauvais perdant','À deux doigts','Déco du terrain','Pas son jour','Témoin de la scène'].forEach(function(w, i){ add(10-i, t, w); });
    });
    list.sort(function(a, b){ return b.w-a.w; }).forEach(function(q){ if(!out[q.seat] && (!used[q.title] || q.w>=100)){ out[q.seat]=q.title; used[q.title]=true; } });
    return cast.map(function(t){ return {seat:t.seat, title:out[t.seat]||'Figurant de luxe'}; });
  }
  function hostStartTurn(){
    var m=bs.match;
    if(!m) return;
    m.turn++;
    /* mort subite : l'eau monte de plus en plus vite (8, 12, 16... px par tour) */
    var riseFrom = bs.mode==='surv' ? SURV_WATER_FROM : WATER_RISE_FROM;
    if(m.mevent==='flood') riseFrom=5;
    var chr=m.chal ? chalById(m.chal.id) : null;
    if(chr && chr.rise){ if(m.turn>1) m.waterY=Math.max(WATER_MIN+40, m.waterY-chr.rise); }
    else if(m.turn>riseFrom && !(chr && !chr.limit)) m.waterY=Math.max(WATER_MIN, m.waterY-(4+4*(m.turn-riseFrom)));
    m.tanks.forEach(function(t){
      if(t.cds.atk>0) t.cds.atk--;
      if(t.cds.surv>0) t.cds.surv--;
      if(t.cds.spec>0) t.cds.spec--;
    });
    bs.actions={};
    if(chr && chapterOf(chr)>1) chalTurn(m, chr);
    /* frappe aérienne aléatoire (à partir du tour 3, environ 1 tour sur 4) : la zone est
       annoncée maintenant, les obus tombent pendant le tour. Pas dans la Prison (toit). */
    /* vent : change à chaque tour (pas dans la Prison, fermée, ni sur la Lune, sans air) */
    var wnd=rollWind();
    if(m.mevent==='storm'){ if(Math.abs(wnd)<0.6) wnd=(wnd<0?-1:1)*(0.6+Math.random()*0.5); wnd*=1.6; }
    m.wind = (m.turn<2 || !windOf(m.map)) ? 0 : clamp(Math.round(wnd*windOf(m.map)*10)/10, -2.4, 2.4);
    /* caisses : elles retombent si le sol a été creusé ; parfois une nouvelle tombe du ciel */
    m.crates=(m.crates||[]).filter(function(c){ settleCrate(m, c); return c.y<m.waterY-4; });
    m.mines=(m.mines||[]).filter(function(mn){ return mn.y<m.waterY-2; });
    m.crates.forEach(function(c){ c.fresh=false; });
    var ch=m.chal ? chalById(m.chal.id) : null;
    if(m.mevent==='crates'){ if(m.crates.length<4 && Math.random()<0.85) spawnCrate(m); }
    else if((!ch || ch.crates) && m.turn>=2 && m.crates.length<2 && Math.random()<(ch ? 0.4 : 0.3)) spawnCrate(m);
    m.strike=null;
    if(ch){
      if(ch.wind!==undefined) m.wind=ch.wind;
      if(ch.windRel!==undefined) m.wind=-(m.chalDir||1)*ch.windRel;
      /* frappe à chaque tour, près du joueur (il faut bouger) */
      var pl=m.tanks.filter(function(t){ return !t.ai && t.alive; })[0];
      if(chapterOf(ch)>2) x3Late(m, pl);
      if(ch.strikes && pl) m.strike={x:Math.round(clamp(pl.x+(Math.random()-0.5)*120, 110, W-110)), w:190};
    } else if(m.turn>=3 && m.map!=='prison' && Math.random()<0.27){
      m.strike={x:Math.round(140+Math.random()*(W-280)), w:190};
    }
    /* événement de tour (quand il n'y a pas de frappe aérienne) */
    if(!(m.chal && m.chal.rule==='meteor')) m.tevent=null;
    if(m.catNext){
      m.catNext=false; m.strike=null; m.tevent={k:'cat', pts:[]};
    } else if(!ch && bs.events!=='off' && !m.catDone && m.turn>=3 && (Math.random()<CAT_CHANCE || bs.forceCat)){
      bs.forceCat=false; m.catDone=true; m.catNext=true; m.strike=null; m.tevent={k:'catwarn', pts:[]};
    }
    if(!m.tevent && !ch && bs.events!=='off' && !m.strike && m.turn>=3 && Math.random()<0.25){
      var kinds = (m.map==='prison' || MAPS[m.map].indoor) ? ['airdrop','tremor'] : ['meteor','thunder','airdrop','tremor'];
      var k=kinds[Math.floor(Math.random()*kinds.length)], pts=[], n = k==='meteor' ? 5 : 3;
      if(k==='meteor' || k==='thunder') for(var ei=0;ei<n;ei++) pts.push(Math.round(((ei+0.15+Math.random()*0.7)/n)*(W-80)+40));
      if(k==='airdrop'){ for(var ci=0;ci<3;ci++) spawnCrate(m); }
      m.tevent={k:k, pts:pts};
    }
    /* les tanks gelés passent leur tour ; les bots choisissent leur action tout de suite */
    /* brouillard (défi) : ce que les bots savent des ennemis */
    if(m.chal && m.chal.fog) aiUpdateIntel(m);
    var aiQueue=[];
    m.tanks.forEach(function(t){
      if(!t.alive) return;
      if(t.frozen || t.busy || (m.cata && m.cata.ally===t.seat)) bs.actions[t.seat]={kind:'pass', a:t.aim, p:0};      /* busy : le boss lance son cataclysme ; ally : le Baron tient son dôme */
      else if(t.ai || t.auto) aiQueue.push(t.seat);
    });
    /* les plus forts réfléchissent en dernier : ils voient les plans de leurs coéquipiers */
    aiQueue.sort(function(a,b){
      var ta=m.tanks.filter(function(o){ return o.seat===a; })[0], tb=m.tanks.filter(function(o){ return o.seat===b; })[0];
      return aiSkill(m, ta)-aiSkill(m, tb);
    });
    bs.aiSay={};
    bs.phase='aiming';
    bs.turnDeadline=Date.now()+bs.timer*1000;
    clearTimeout(bs.turnTimer);
    bs.turnTimer=setTimeout(hostResolveTurn, bs.timer*1000+300);
    broadcast({type:'turn_start', turn:m.turn, ms:bs.timer*1000, waterY:m.waterY, tanks:m.tanks, wave:m.wave, strike:m.strike, tevent:m.tevent, mevent:m.mevent||null, wind:m.wind, crates:m.crates, mines:m.mines||[], hill:m.hill, koth:m.koth, chal:m.chal||null, goals:chalGoals(m),
      locked:Object.keys(bs.actions).map(Number)});
    clearTimeout(bs.aiTimer);
    bs.aiTimer=setTimeout(function(){ hostThinkAI(aiQueue, m.turn); }, 60);
    hostCheckAllLocked();
  }
  /* un bot à la fois (sinon l'écran se figerait) ; chacun voit les plans déjà faits */
  function aiDecide(m, t){
    var planned={};
    m.tanks.forEach(function(o){ if(o!==t && o.alive && o.team===t.team && bs.actions[o.seat]) planned[o.seat]=bs.actions[o.seat]; });
    var act=aiChooseAction(m, t, planned), say=act.say;
    delete act.say;
    bs.actions[t.seat]=act;
    if(say){ bs.aiSay[t.seat]=say; broadcast({type:'ai_say', seat:t.seat, text:say}); }
  }
  function hostThinkAI(queue, turn){
    var m=bs.match;
    if(!m || bs.phase!=='aiming' || m.turn!==turn) return;
    while(queue.length){
      var seat=queue.shift(), t=m.tanks.filter(function(o){ return o.seat===seat; })[0];
      if(!t || !t.alive || bs.actions.hasOwnProperty(seat)) continue;
      aiDecide(m, t);
      broadcast({type:'locked', seats:Object.keys(bs.actions).map(Number)});
      break;
    }
    if(queue.length) bs.aiTimer=setTimeout(function(){ hostThinkAI(queue, turn); }, 30);
    else hostCheckAllLocked();
  }
  /* brouillard : un bot voit à 240 px (et ses alliés partagent), et un tir trahit le tireur */
  function aiUpdateIntel(m){
    m.intel=m.intel||{};
    m.tanks.forEach(function(o){
      if(!o.alive || o.ai) return;
      var seen=m.tanks.some(function(b){ return b.alive && b.ai && b.team!==o.team && Math.hypot(b.x-o.x, b.y-o.y)<240; });
      if(seen || (m.shooters||{})[o.seat]) m.intel[o.seat]={x:o.x, y:o.y, turn:m.turn};
    });
  }
  var CRATE_KINDS=['hp','double','reload','hp','shield','trap','gadget','gadget'];
  var GADGETS=['pearl','hook','ladder','bridge'];
  function settleCrate(m, c){
    while(c.y<H-6 && !solidPx(m.grid, c.x-5, c.y+8) && !solidPx(m.grid, c.x+5, c.y+8)) c.y+=2;
  }
  function spawnCrate(m){
    var sp=m.spawns[Math.floor(Math.random()*m.spawns.length)];
    if(!sp) return;
    var c={id:(m.crateId=(m.crateId||0)+1), k:CRATE_KINDS[Math.floor(Math.random()*CRATE_KINDS.length)], look:['hp','double','reload'][Math.floor(Math.random()*3)],
      x:clamp(Math.round(sp.x+(Math.random()-0.5)*60), 14, W-14), y:sp.y, fresh:true};
    while(c.y>10 && solidPx(m.grid, c.x, c.y)) c.y-=4;
    settleCrate(m, c);
    if(c.y>=m.waterY-4) return;
    /* pas pile sur un tank */
    if(m.tanks.some(function(t){ return t.alive && Math.abs(t.x-c.x)<30 && Math.abs(t.y-c.y)<30; })) return;
    m.crates.push(c);
  }
  function hostReceiveAction(seat, msg){
    if(bs.phase!=='aiming' || bs.actions.hasOwnProperty(seat)) return;
    var t=bs.match.tanks.filter(function(x){ return x.seat===seat; })[0];
    if(!t || !t.alive || t.auto) return;
    var kind=msg.kind;
    if(['move','shot','atk','surv','spec','pass','gad'].indexOf(kind)===-1) return;
    if(kind==='gad' && !t.bonusGad) return;
    if((kind==='atk'||kind==='surv'||kind==='spec') && t.cds[kind]>0) return;
    var a=+msg.a, p=+msg.p;
    if(!isFinite(a)||!isFinite(p)) return;
    bs.actions[seat]={kind:kind, a:a, p:clamp(p,0,1)};
    broadcast({type:'locked', seats:Object.keys(bs.actions).map(Number)});
    hostCheckAllLocked();
  }
  function hostCheckAllLocked(){
    if(bs.phase!=='aiming') return;
    var waiting=bs.match.tanks.filter(function(t){
      return t.alive && isConnected(t.seat) && !bs.actions.hasOwnProperty(t.seat);
    });
    if(!waiting.length){ clearTimeout(bs.turnTimer); bs.turnTimer=setTimeout(hostResolveTurn, 400); }
  }
  function hostResolveTurn(){
    if(bs.phase!=='aiming') return;
    clearTimeout(bs.turnTimer); clearTimeout(bs.aiTimer);
    var m=bs.match;
    m.tanks.forEach(function(t){ if(t.alive && (t.ai || t.auto) && !t.frozen && !bs.actions.hasOwnProperty(t.seat)) aiDecide(m, t); });
    bs.phase='resolving';
    m.shooters={};
    Object.keys(bs.actions).forEach(function(k){ var a=bs.actions[k]; if(a && /^(shot|atk|spec|gad)$/.test(a.kind)) m.shooters[k]=true; });
    var start=m.tanks.map(function(t){ return {seat:t.seat, x:t.x, y:t.y, hp:t.hp, alive:t.alive, aim:t.aim}; });
    var grid0=new Uint8Array(m.grid), acts=JSON.parse(JSON.stringify(bs.actions));
    var res=simulateTurn(m, bs.actions);
    try{ sagaTurn(m, res, grid0, start, acts); }catch(e){ if(window.console) console.warn('page de BD :', e); }      /* jamais au prix du combat */
    /* chapitre 3 : le public penche pour qui a frappé le plus fort ; l'annonce du cataclysme disparaît */
    m.cata=null; if(m.magnet) m.magnet.on=false;
    if(m.chal && m.chal.crowd!==undefined){ var hd=res.dmg[0]||0, bd=0; Object.keys(res.dmg).forEach(function(k){ if(+k) bd+=res.dmg[k]; }); m.chal.crowd=clamp(m.chal.crowd+(hd>bd ? 1 : bd>hd ? -1 : 0), -3, 3); }
    /* défi « Munitions comptées » */
    if(m.chal && m.chal.ammo>0){ var pa=bs.actions[0]; if(pa && /^(shot|atk|spec|gad)$/.test(pa.kind)) m.chal.ammo--; }
    /* recharges des compétences utilisées */
    m.tanks.forEach(function(t){
      var act=bs.actions[t.seat], s=TANKS[t.type];
      if(!act) return;
      var q = m.mevent==='quick' ? 1 : 0;      /* « Recharge éclair » : un tour de moins */
      if(act.kind==='atk') t.cds.atk=Math.max(1, s.atk.cd+1-q);
      if(act.kind==='surv') t.cds.surv=Math.max(1, s.surv.cd+1-q);
      if(act.kind==='spec') t.cds.spec=Math.max(1, WEAPONS[t.weapon].cd+1-q);
    });
    /* caisse « recharge » ramassée pendant ce tour : tout est prêt au tour suivant */
    m.tanks.forEach(function(t){ if(t.reload){ t.cds={atk:0, surv:0, spec:0}; t.reload=false; } });
    Object.keys(res.dmg).forEach(function(s){ if(bs.stats[s]) bs.stats[s].dmg+=res.dmg[s]; });
    Object.keys(res.kills).forEach(function(s){ if(bs.stats[s]) bs.stats[s].kills+=res.kills[s]; });
    res.events.forEach(function(e){ if(e.type==='kill' && e.seat>=AI_SEAT) m.aiKills++; });
    var actionsShown={};
    Object.keys(bs.actions).forEach(function(s){ actionsShown[s]=bs.actions[s].kind; });
    broadcast({type:'turn_result', start:start, frames:res.frames, events:res.events, actions:actionsShown,
      final:{grid:gridEncode(m.grid), tanks:m.tanks, waterY:m.waterY, crates:m.crates, mines:m.mines||[], goals:chalGoals(m)}});
    var animMs=res.frames.length*FRAME_EVERY/TPS*1000+1200+res.events.filter(function(e){ return e.type==='kill'; }).length*800;
    clearTimeout(bs.nextTimer);
    bs.nextTimer=setTimeout(function(){
      if(m.chal){ hostChallengeCheck(m); return; }
      if(m.hill){
        m.tanks.forEach(function(t){ if(t.alive && Math.abs(t.x-m.hill.x)<m.hill.w/2) m.koth[t.seat]=(m.koth[t.seat]||0)+1; });
        var best=0; Object.keys(m.koth).forEach(function(k){ best=Math.max(best, m.koth[k]); });
        if(best>=KOTH_WIN){
          var kw=Object.keys(m.koth).filter(function(k){ return m.koth[k]===best; }).map(Number);
          bs.phase='ended';
          bs.lastEnd={type:'match_end', winners:kw, draw:false, stats:bs.stats, tanks:m.tanks, mode:bs.mode, koth:m.koth, saga:sagaEnd(m, kw)};
          broadcast(bs.lastEnd);
          hostBroadcastLobby();
          if(CG.partyEnd) CG.partyEnd(bs.players, bs.players.map(function(p,s){ return (kw.indexOf(s)!==-1?100000:0)+(m.koth[s]||0)*1000+((bs.stats[s]||{}).dmg||0); }));
          return;
        }
      }
      var teams={};
      m.tanks.forEach(function(t){ if(t.alive) teams[t.team]=true; });
      var alive=Object.keys(teams);
      if(bs.mode==='surv'){
        if(!teams[0]){
          bs.phase='ended';
          bs.lastEnd={type:'match_end', winners:[], draw:false, cat:!!m.catStruck, surv:{wave:m.wave, kills:m.aiKills}, stats:bs.stats, tanks:m.tanks.filter(function(t){ return !t.ai; }), mode:bs.mode, saga:sagaEnd(m, [])};
          broadcast(bs.lastEnd);
          hostBroadcastLobby();
          return;
        }
        if(!teams[1]) hostSpawnWave();
        hostStartTurn();
        return;
      }
      if(alive.length<=1){
        bs.phase='ended';
        var winners=m.tanks.filter(function(t){ return alive.length && String(t.team)===alive[0]; }).map(function(t){ return t.seat; });
        bs.lastEnd={type:'match_end', winners:winners, draw:!alive.length, cat:!!m.catStruck, stats:bs.stats, tanks:m.tanks, mode:bs.mode, koth:m.koth, saga:sagaEnd(m, winners)};
        broadcast(bs.lastEnd);
        hostBroadcastLobby();
        /* soirée : les gagnants d'abord, puis aux dégâts infligés */
        if(CG.partyEnd) CG.partyEnd(bs.players, bs.players.map(function(p,s){ return (winners.indexOf(s)!==-1?100000:0)+((bs.stats[s]||{}).dmg||0); }));
      } else {
        hostStartTurn();
      }
    }, animMs);
  }
  /* défi : gagné, raté, ou on continue */
  function hostChallengeCheck(m){
    var c=m.chal, ch=chalById(c.id), me=m.tanks.filter(function(t){ return !t.ai; })[0];
    if(m.hill) m.tanks.forEach(function(t){ if(t.alive && Math.abs(t.x-m.hill.x)<m.hill.w/2) m.koth[t.seat]=(m.koth[t.seat]||0)+1; });
    var foesLeft=m.tanks.filter(function(t){ return t.ai && t.alive && !t.civil && t.team!==me.team; }).length, alive=me && me.alive;
    var allyDown=m.tanks.some(function(t){ return t.ally && !t.alive; }), civilDown=m.tanks.some(function(t){ return t.civil && !t.alive; });
    var parts=(m.items||[]).length, vipUp=m.tanks.some(function(t){ return t.vip && t.alive; }), lit=(m.beacons||[]).filter(function(b){ return b.on; }).length;
    var atFlag=c.flag && alive && Math.abs(me.x-c.flag.x)<34 && Math.abs(me.y-(c.flag.y-10))<40;
    var win=null, stars=0;
    if(!alive || (c.goal==='protect' && allyDown) || (c.goal==='defend' && allyDown) || civilDown) win=false;
    /* vague détruite : la suivante arrive */
    else if(c.wave && !foesLeft && c.wave<c.waves){
      chalSpawnWave(m, ch, ch.waves[c.wave-1]); c.wave++;
      c.nextNote='⚠ VAGUE '+c.wave+' / '+c.waves+' ⚠';
    }
    else if(c.goal==='collect'){ if(!parts) win=true; }
    else if(c.goal==='capture'){ if(m.delivered) win=true; }
    else if(c.goal==='beacons'){ if(lit===m.beacons.length) win=true; }
    else if(c.goal==='vip'){ if(!vipUp) win=true; }
    else if((c.goal==='destroy' || c.goal==='defend' || c.goal==='protect' || c.goal==='survive') && !foesLeft) win=true;
    else if(c.goal==='reach' && atFlag) win=true;
    else if(c.goal==='koth' && (m.koth[me.seat]||0)>=KOTH_WIN) win=true;
    else if(c.goal==='survive' && m.turn>=c.limit) win=true;
    else if(c.ammo===0) win=false;
    else if(c.limit && m.turn>=c.limit) win=false;
    if(win===null){ hostStartTurn(); return; }
    if(win) stars=chalStars(ch, m, me);
    bs.phase='ended';
    bs.lastEnd={type:'match_end', winners: win ? [me.seat] : [], draw:false, stats:bs.stats, tanks:m.tanks, mode:bs.mode, saga:sagaEnd(m, win ? [me.seat] : []),
      chal:{id:c.id, win:win, stars:stars, turn:m.turn, why: win ? '' : !alive ? 'dead' : civilDown ? 'civil' : (c.goal==='defend' && allyDown) ? 'base' : (c.goal==='protect' && allyDown) ? 'ally' : c.ammo===0 ? 'ammo' : 'time'}};
    broadcast(bs.lastEnd);
  }
  /* lancer un défi : partie locale, sans salle en ligne */
  function startChallenge(id, noCine){
    var ch=chalById(id); if(!ch || !chalUnlocked(id)) return;
    chapSel=0;
    if(ch.music && window.CGAudio && CGAudio.preload) CGAudio.preload(ch.music);
    /* la première fois : la petite cinématique du niveau, puis le défi */
    if(!noCine && CINE[id] && !(prog.cine||{})[id]){
      playCine(id, function(){ startChallenge(id, true); });
      return;
    }
    cleanupOnline();
    botsNetRole='host'; botsMySeat=0;
    botsMyName=$('botsName').value.trim()||'Toi';
    bs.mode='chal'; bs.chal=ch; bs.timer=45; bs.phase='lobby'; bs.bots=0;
    bs.players=[{name:botsMyName, tank:ch.tank, team:0, paint:mySkin.paint, acc:mySkin.acc, weapon:mySkin.weapon, ko:mySkin.ko}];
    bs.connected=[true]; bs.clientIds=['solo'];
    botsSetNetStatus('connected','DÉFI SOLO');
    hostStartMatch();
  }
  var AI_LEVEL_NAMES=['IA débutante','IA novice','IA correcte','IA aguerrie','IA experte','IA d’élite','IA commando'];
  function chalStarHint(ch){
    if(ch.goal==='survive') return '★★★ : finis avec au moins '+ch.stars[0]+' % de tes PV.';
    var a=ch.stars[0], b=ch.stars[1];
    if(ch.starBy==='hp') return '★★★ : gagne avec au moins '+a+' % de tes PV (★★ : '+b+' %).';
    if(ch.starBy==='ammo') return '★★★ : gagne avec au moins '+a+' obus en réserve (★★ : '+b+').';
    if(ch.starBy==='hearts') return '★★★ : gagne avec au moins '+a+' cœurs (★★ : '+b+').';
    if(ch.starBy==='base') return '★★★ : la génératrice garde au moins '+a+' % de ses PV (★★ : '+b+' %).';
    if(ch.starBy==='civil') return '★★★ : aucun civil touché (★★ : un seul touché).';
    return '★★★ : réussis en '+ch.stars[0]+' tour'+(ch.stars[0]>1?'s':'')+' ou moins (★★ : '+ch.stars[1]+').';
  }
  /* certains niveaux du chapitre 3 n'existent pas encore dans la liste : ils apparaissent après
     une scène (champ « hide »), avec une animation (revealShow) */
  function chalVisible(c){ return !c.hide || !!(prog.cine||{})[c.hide] || ((prog.chal||{})[c.id]||0)>0; }
  /* la scène qui suit un défi réussi : une surprise en cours de chapitre (« after »), ou la fin du chapitre */
  function chalAfter(c){ var chp=CHAPTERS[chapterOf(c)-1]; return c.after || (chapterList(chp.n).slice(-1)[0]===c ? chp.end : ''); }
  function chalUnlocked(id){
    var i=CHALLENGES.map(function(c){ return c.id; }).indexOf(id);
    if(i>=0 && !chalVisible(CHALLENGES[i])) return false;
    return i<=0 || ((prog.chal||{})[CHALLENGES[i-1].id]||0)>0;
  }
  var chapSel=0;                                        /* 0 : le chapitre du prochain défi */
  function renderChallenges(){
    var html='', got=prog.chal||{}, seen=prog.cine||{}, total=0, next=null, better=null;
    var shown=CHALLENGES.filter(chalVisible), story='';
    shown.forEach(function(c){
      var st=got[c.id]||0, open=chalUnlocked(c.id); total+=st;
      if(st && c.after && !seen[c.after] && !story) story=c.after;      /* page fermée avant la scène : on la propose */
      if(open && !st && !next) next=c;
      if(st && st<3 && !better) better=c;
    });
    var go=next||better, cur=chapSel || (story ? chapterOf(CHALLENGES.filter(function(c){ return c.after===story; })[0]) : go ? chapterOf(go) : 1), chp=CHAPTERS[cur-1];
    $('botsChapTabs').innerHTML=CHAPTERS.map(function(cp){
      var list=chapterList(cp.n).filter(chalVisible), n=list.reduce(function(a, c){ return a+(got[c.id]||0); }, 0), open=chalUnlocked(list[0].id);
      return '<button type="button" class="btn ghost small format-opt'+(cp.n===cur?' active':'')+'" data-chap="'+cp.n+'" aria-pressed="'+(cp.n===cur)+'"><span>'+(open?'':'🔒 ')+'CHAPITRE '+cp.n+' <small>'+n+' / '+list.length*3+' ★</small></span></button>';
    }).join('');
    $('botsChapText').innerHTML='<b>'+escapeHtml(chp.name)+'</b> — '+escapeHtml(chp.more && seen[chp.more[1].k] ? chp.more[1].text : chp.more && seen[chp.more[0].k] ? chp.more[0].text : chp.text)+(chalUnlocked(chapterList(cur)[0].id) ? '' : ' <b>🔒 Réussis le défi '+chapterList(cur-1).length+' du chapitre '+(cur-1)+' pour l’ouvrir.</b>');
    chapterList(cur).filter(chalVisible).forEach(function(c, i){
      var st=got[c.id]||0, open=chalUnlocked(c.id);
      html+='<div class="bots-chal-item'+(open?'':' locked')+(next===c?' next':'')+(c.look ? ' '+c.look : '')+'">'+
        '<button type="button" class="bots-chal-card'+(open?'':' locked')+'" data-chal="'+c.id+'"'+(open?'':' disabled')+'>'+
        '<span class="ico">'+(open?c.ico:'🔒')+'</span><b>'+(i+1)+'. '+escapeHtml(c.name)+'</b>'+
        '<span class="bots-chal-stars" role="img" aria-label="'+st+' étoile'+(st>1?'s':'')+' sur 3">'+'★★★'.slice(0,st)+'<i>'+'★★★'.slice(st)+'</i></span>'+
        '<small>'+escapeHtml(c.desc)+'</small><small class="bots-chal-tank">'+(c.morph ? 'TANK CHANGEANT' : TANKS[c.tank].name)+' · '+MAPS[c.map].ico+' '+MAPS[c.map].name+'</small></button>'+
        (seen[c.id] ? '<button type="button" class="bots-chal-cine" data-cine="'+c.id+'" aria-label="Revoir la cinématique : '+escapeHtml(c.name)+'" title="Revoir la cinématique">🎬</button>' : '')+'</div>';
    });
    $('botsChalGrid').innerHTML=html;
    /* gros bouton « Continuer » : le prochain défi à faire, sinon une étoile à aller chercher */
    var btn=$('botsChalGo');
    btn.hidden=!go && !story;
    btn.setAttribute('data-story', story);
    if(story) btn.querySelector('span').textContent='🎬 La suite de l’histoire';
    else if(go){
      btn.setAttribute('data-chal', go.id);
      btn.querySelector('span').textContent=(next ? (total ? '▶ Continuer : ' : '▶ Commencer : ') : '⭐ Viser les 3 étoiles : ')+(chapterOf(go)>1 ? 'chap. '+chapterOf(go)+', ' : '')+'défi '+chalNum(go)+' · '+go.name;
    }
    $('botsCineReplay').hidden=!CINE_ORDER.some(function(k){ return seen[k]; });
    $('botsChalTotal').textContent=total+' / '+shown.length*3+' ★';
    clearTimeout(revealT); revealT=setTimeout(revealCheck, 400);
  }
  $('botsChapTabs').addEventListener('click', function(e){
    var b=e.target.closest ? e.target.closest('button') : null; if(!b) return;
    chapSel=+b.getAttribute('data-chap'); sfxToggle(); renderChallenges();
  });
  /* ---------- de nouveaux niveaux apparaissent dans le lobby ----------
     Après r1 : alerte, les 3 niveaux d'OXYDE s'écrasent à l'écran puis rejoignent la liste.
     Après r2 : le lobby déraille, tout s'éteint, et un niveau qui ne devrait pas exister s'assemble.
     Les drapeaux r1v / r2v disent que l'animation a été vue. */
  var revealT=0, revealOn=null;
  var REVEALS={r1:{ids:['c4','c5','c6'], cls:'alert', say:'Trois nouveaux défis sont apparus dans le chapitre 3.'},
    r2:{ids:['c7'], cls:'glitch', say:'Un septième niveau est apparu dans le chapitre 3.'}};
  function revealCheck(){
    var seen=prog.cine||{}, k=seen.r2 && !seen.r2v ? 'r2' : seen.r1 && !seen.r1v ? 'r1' : '';
    if(!k || cine || revealOn || document.hidden || !$('view-bots').classList.contains('active') || !$('bots-screen-online').classList.contains('active')) return;
    revealShow(k);
  }
  window.addEventListener('hashchange', function(){ if(revealOn && !/^#bots(\?|$)/.test(location.hash)) revealOn.end(); clearTimeout(revealT); revealT=setTimeout(revealCheck, 400); });
  document.addEventListener('visibilitychange', function(){ if(!document.hidden) revealCheck(); });
  /* image d'une carte de niveau : son terrain, et ce qui y attend le joueur */
  function revealArt(cv, c){
    var g=cv.getContext('2d'), k=cv.width/W, B=CG.botsBoss;
    g.drawImage(mapArt(c.map), 0, 0, cv.width, cv.height); g.save(); g.scale(k,k);
    if(c.crush) B.crusher(g, 210, 1, false, 0, 0);
    if(c.magnet) B.magnet(g, {x:480, y:176, r:250}, 500, true, true);
    var d=c.enemies[0].type;
    if(TANKS[d].tall){ g.fillStyle='rgba(4,0,10,0.45)'; g.fillRect(0,0,W,H); drawTank(g, {type:d, x:500, y:330, aim:Math.PI-0.2, alive:true, acc:'none', _tilt:0, hover:false}, '#fff', d==='omega' ? 3.6 : 4.4); }
    g.restore();
  }
  function revealShow(key){
    var R=REVEALS[key], still=calm.matches, list=R.ids.map(chalById).filter(Boolean), timers=[], anims=[], raf=0, sparks=[], bolts=[], eye=0, eyeTo=0, over=false, last=0;
    /* vue dès qu'elle commence : elle ne se rejoue pas en boucle si on quitte au milieu */
    prog.cine[key+'v']=1; if(key==='r2') prog.cine.r1v=1; saveProg();
    chapSel=chapterOf(list[0]); renderChallenges();
    var items=list.map(function(c){ var b=$('botsChalGrid').querySelector('[data-chal="'+c.id+'"]'); return b && b.parentNode; });
    items.forEach(function(it){ if(it) it.style.visibility='hidden'; });
    if(items[0]) items[0].scrollIntoView({block:'center'});
    var el=document.createElement('div'); el.className='bots-reveal '+R.cls+(still ? ' still' : ''); el.setAttribute('role','dialog'); el.setAttribute('aria-label', R.say);
    el.innerHTML='<canvas aria-hidden="true"></canvas>'+(key==='r1' ? '<div class="rv-band"><span></span></div><div class="rv-band low"><span></span></div>' : '<pre class="rv-term" aria-hidden="true"></pre>')+
      '<div class="rv-cards n'+list.length+'">'+list.map(function(c){ return '<div class="rv-card"><canvas width="480" height="270"></canvas><b>'+chalNum(c)+'. '+escapeHtml(c.name)+'</b><small>'+MAPS[c.map].ico+' '+MAPS[c.map].name+'</small></div>'; }).join('')+'</div>'+
      '<div class="rv-title" data-t="'+(key==='r1' ? '3 NOUVEAUX DÉFIS' : 'NIVEAU 7')+'">'+(key==='r1' ? '3 NOUVEAUX DÉFIS' : 'NIVEAU 7')+'</div>'+
      '<p class="sr-only" role="status">'+R.say+'</p><button type="button" class="btn ghost small rv-skip"><span>Passer ⏭</span></button>';
    document.body.appendChild(el); document.documentElement.classList.add('cine-on');
    var cards=Array.prototype.slice.call(el.querySelectorAll('.rv-card')), cv=el.firstChild, g=cv.getContext('2d'), scr=$('bots-screen-online'), title=el.querySelector('.rv-title'), back=document.activeElement;
    cards.forEach(function(cd, i){ revealArt(cd.querySelector('canvas'), list[i]); });
    Array.prototype.forEach.call(el.querySelectorAll('.rv-band span'), function(b){ b.textContent='⚠ ALERTE ⚠ OXYDE A VOLÉ LA COUPE '.repeat(12); });
    function at(ms, f){ timers.push(setTimeout(f, ms)); }
    function end(){
      if(over) return; over=true; revealOn=null;
      timers.forEach(clearTimeout); cancelAnimationFrame(raf); anims.forEach(function(a){ try{ a.cancel(); }catch(e){} });
      scr.classList.remove('rv-glitching'); items.forEach(function(it){ if(it) it.style.visibility=''; });
      document.removeEventListener('keydown', onKey, true); document.documentElement.classList.remove('cine-on');
      el.classList.add('out'); setTimeout(function(){ el.remove(); }, 380);
      try{ if(back && document.contains(back)) back.focus({preventScroll:true}); }catch(e){}
    }
    function onKey(e){ if(e.key==='Escape' || e.key==='Enter' || e.key===' '){ e.preventDefault(); e.stopPropagation(); end(); } }
    revealOn={end:end}; document.addEventListener('keydown', onKey, true); el.querySelector('.rv-skip').addEventListener('click', end);
    try{ el.querySelector('.rv-skip').focus({preventScroll:true}); }catch(e){}
    function mid(cd){ var r=cd.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2, w:r.width}; }
    function burst(p, col, n){ for(var i=0;i<n;i++){ var a=Math.random()*7, v=120+Math.random()*520; sparks.push({x:p.x, y:p.y, vx:Math.cos(a)*v, vy:Math.sin(a)*v-120, l:0.5+Math.random()*0.7, c:Math.random()<0.3 ? '#fff' : col}); } }
    function bolt(p){ var pts=[{x:p.x+(Math.random()-0.5)*160, y:-10}]; while(pts[pts.length-1].y<p.y-30){ var q=pts[pts.length-1], k=Math.min(1,(q.y+40)/Math.max(60,p.y)); pts.push({x:q.x+(p.x-q.x)*k*0.5+(Math.random()-0.5)*50, y:q.y+26+Math.random()*24}); } bolts.push({p:pts, l:0.28}); }
    function jolt(){ if(still || !el.animate) return; anims.push(el.animate([{transform:'translate(0,0)'},{transform:'translate(-9px,7px)'},{transform:'translate(8px,-5px)'},{transform:'translate(-4px,3px)'},{transform:'none'}], {duration:260})); }
    function fly(){
      /* chaque carte rejoint sa vraie place dans la liste, juste dessous */
      if(items[0]) items[0].scrollIntoView({block:'center'});
      title.classList.remove('in'); el.classList.add('clear');
      cards.forEach(function(cd, i){
        var it=items[i]; function land(){ cd.style.opacity=0; if(it){ it.style.visibility=''; if(it.animate && !still) anims.push(it.animate([{transform:'scale(1.08)', filter:'brightness(2.4)'},{transform:'none', filter:'none'}], {duration:420, easing:'ease-out'})); } bSnd('shot'); }
        if(!it || !cd.animate || still){ at(200, land); return; }
        var a=cd.getBoundingClientRect(), b=it.getBoundingClientRect();
        at(i*140, function(){ cd.classList.add('fly'); var an=cd.animate([{transform:'none'},{transform:'translate('+((b.left+b.width/2)-(a.left+a.width/2))+'px,'+((b.top+b.height/2)-(a.top+a.height/2))+'px) scale('+(b.width/a.width)+','+(b.height/a.height)+')'}], {duration:520, easing:'cubic-bezier(.5,0,.2,1)', fill:'forwards'}); anims.push(an); at(500, land); });
      });
      at(500+cards.length*140+350, end);
    }
    function frame(now){
      if(over) return; raf=requestAnimationFrame(frame);
      var d=Math.min(1.5, window.devicePixelRatio||1), w=innerWidth, h=innerHeight, dt=Math.min(0.05,(now-(last||now))/1000); last=now;
      if(cv.width!==Math.round(w*d) || cv.height!==Math.round(h*d)){ cv.width=Math.round(w*d); cv.height=Math.round(h*d); }
      g.setTransform(d,0,0,d,0,0); g.clearRect(0,0,w,h);
      eye+=(eyeTo-eye)*Math.min(1, dt*(eyeTo ? 5 : 11));
      if(eye>0.02){
        /* l'œil d'OXYDE-Ω */
        var ew=Math.min(w*0.42, 360), eh=ew*0.42*eye, lx=Math.sin(now/420)*ew*0.09;
        g.save(); g.translate(w/2, h*0.46);
        var hg=g.createRadialGradient(0,0,10,0,0,ew*1.5); hg.addColorStop(0,'rgba(255,77,242,'+0.45*eye+')'); hg.addColorStop(1,'rgba(80,0,120,0)'); g.fillStyle=hg; g.fillRect(-w,-h,2*w,2*h);
        g.beginPath(); g.moveTo(-ew,0); g.quadraticCurveTo(0,-eh*2,ew,0); g.quadraticCurveTo(0,eh*2,-ew,0); g.closePath(); g.save(); g.clip();
        var ig=g.createRadialGradient(lx,0,6,lx,0,ew*0.9); ig.addColorStop(0,'#fff3a8'); ig.addColorStop(0.32,'#ff9d2f'); ig.addColorStop(0.6,'#c010c8'); ig.addColorStop(1,'#1a0326'); g.fillStyle=ig; g.fillRect(-ew,-ew,2*ew,2*ew);
        g.strokeStyle='rgba(40,0,60,0.5)'; g.lineWidth=2; for(var i=0;i<34;i++){ var a=i/34*6.283; g.beginPath(); g.moveTo(lx+Math.cos(a)*ew*0.16, Math.sin(a)*ew*0.16); g.lineTo(lx+Math.cos(a)*ew*0.46, Math.sin(a)*ew*0.46); g.stroke(); }
        g.fillStyle='#08000c'; g.beginPath(); g.ellipse(lx, 0, ew*0.07, ew*0.42, 0, 0, 7); g.fill(); g.fillStyle='rgba(255,255,255,0.85)'; g.beginPath(); g.ellipse(lx+ew*0.09, -ew*0.13, ew*0.035, ew*0.055, 0.4, 0, 7); g.fill(); g.restore();
        g.strokeStyle='#ff4df2'; g.lineWidth=4; g.shadowColor='#ff4df2'; g.shadowBlur=24; g.stroke(); g.restore();
      }
      bolts=bolts.filter(function(b){ b.l-=dt; if(b.l<=0) return false; [[9,'rgba(255,120,60,0.35)'],[3,'#fff3d0']].forEach(function(q){ g.lineWidth=q[0]; g.strokeStyle=q[1]; g.globalAlpha=Math.min(1,b.l*5); g.beginPath(); b.p.forEach(function(p,i){ if(i) g.lineTo(p.x,p.y); else g.moveTo(p.x,p.y); }); g.stroke(); }); g.globalAlpha=1; return true; });
      sparks=sparks.filter(function(p){ p.l-=dt; p.vy+=900*dt; var ox=p.x, oy=p.y; p.x+=p.vx*dt; p.y+=p.vy*dt; if(p.l<=0) return false; g.globalAlpha=Math.min(1,p.l*2.5); g.strokeStyle=p.c; g.lineWidth=2.5; g.beginPath(); g.moveTo(ox,oy); g.lineTo(p.x+p.vx*0.012,p.y+p.vy*0.012); g.stroke(); return true; });
      g.globalAlpha=1;
    }
    if(still){                                          /* « réduire les animations » : tout est là, puis s'efface */
      el.classList.add('on'); cards.forEach(function(cd){ cd.classList.add('in'); }); title.classList.add('in'); bSnd('crate'); at(2600, fly); return;
    }
    raf=requestAnimationFrame(frame);
    if(key==='r1'){
      at(30, function(){ el.classList.add('on'); bSnd('siren'); });
      cards.forEach(function(cd, i){ at(900+i*480, function(){ cd.classList.add('in'); at(230, function(){ var p=mid(cd); burst(p, '#ff8a1e', 46); bolt(p); jolt(); bSnd(i===2 ? 'mega' : 'crush'); if(i===2) bSnd('roar'); }); }); });
      at(2700, function(){ title.classList.add('in'); bSnd('crate'); });
      at(4300, fly);
    } else {
      var term=el.querySelector('.rv-term'), glitch=function(ms){ scr.classList.add('rv-glitching'); bSnd('zap'); at(ms, function(){ scr.classList.remove('rv-glitching'); }); };
      var lines=['> chapitre_3 ......... TERMINÉ', '> niveaux ............ 6 / 6', '> extinction des feux', '', '> niveaux ............ 7 / 6', '> ERREUR : CE NIVEAU N’EXISTE PAS'];
      at(900, function(){ glitch(220); }); at(1700, function(){ el.classList.add('dim'); glitch(420); });
      at(2350, function(){ glitch(160); el.classList.add('on'); bSnd('crush'); });
      lines.forEach(function(l, i){ at(2700+i*330+(i>3 ? 500 : 0), function(){ var d=document.createElement('span'); if(i>3) d.className='bad'; d.textContent=l+'\n'; term.appendChild(d); bSnd(i>3 ? 'zap' : 'bounce'); }); });
      at(5900, function(){ term.classList.add('gone'); eyeTo=1; bSnd('roar'); });
      at(7400, function(){ eyeTo=0; });
      at(7650, function(){ cards[0].classList.add('in'); at(330, function(){ var p=mid(cards[0]); burst(p, '#ff4df2', 90); jolt(); bSnd('mega'); }); });
      at(8250, function(){ title.classList.add('in'); bSnd('laser'); });
      at(10000, fly);
    }
  }
  $('botsChalGo').addEventListener('click', function(){
    var st=this.getAttribute('data-story'); sfxValidate();
    if(st) playCine(st, revealCheck); else startChallenge(this.getAttribute('data-chal'));
  });
  $('botsChalGrid').addEventListener('click', function(e){
    var v=e.target.closest ? e.target.closest('.bots-chal-cine') : null;
    if(v){ sfxValidate(); playCine(v.getAttribute('data-cine')); return; }
    var b=e.target.closest ? e.target.closest('.bots-chal-card') : null; if(!b || b.disabled) return;
    sfxValidate(); startChallenge(b.getAttribute('data-chal'));
  });
  $('botsProgWhere').addEventListener('click', function(e){ if(e.target.tagName==='BUTTON') $('accountBtn').click(); });
  renderChallenges(); setProgState('local');
  if(CG.account && CG.account.onUser) CG.account.onUser(progSwitch);
  /* ===================== SURVIE : VAGUES DE BOTS ===================== */
  /* types de bots débloqués au fil des vagues */
  var AI_TYPES=['viper','ranger','titan','frelon','bousier','spectre','mortier','drone','phantom'];
  function aiTypesFor(wave){ return AI_TYPES.slice(0, Math.min(AI_TYPES.length, 2+wave)); }
  function hostSpawnWave(){
    var m=bs.match;
    m.wave++;
    /* on retire les épaves de la vague précédente, et les joueurs récupèrent un peu */
    m.tanks=m.tanks.filter(function(t){ return !t.ai; });
    if(m.wave>1) m.tanks.forEach(function(t){ if(t.alive) t.hp=Math.min(maxHp(t), t.hp+30); });
    var humans=m.tanks.filter(function(t){ return t.alive; });
    var bossWave=m.wave%5===0;
    var count=bossWave ? Math.min(3, Math.floor(m.wave/5)+humans.length-1) : Math.min(6, m.wave+Math.ceil(humans.length/2));
    /* les points d'apparition les plus loin des joueurs */
    var pts=m.spawns.slice().sort(function(a,b){
      function far(p){ var d=Infinity; humans.forEach(function(h){ d=Math.min(d, Math.abs(h.x-p.x)); }); return d; }
      return far(b)-far(a);
    });
    if(bossWave){
      /* le Méga-Titan : plus de PV à chaque boss (380, 480, 580...) */
      var bseat=AI_SEAT+(m.aiCount++), bp=pts[0], bhp=TANKS.boss.hp+100*(m.wave/5-1);
      var bt={seat:bseat, type:'boss', team:1, name:'MÉGA-TITAN', hp:bhp, maxHp:bhp, alive:true, ai:true, boss:true,
        x:0, y:0, vx:0, vy:0, grounded:true, aim:Math.PI/4, cds:{atk:1, surv:2, spec:2}, paint:AI_COLOR, acc:'none', weapon:'mega'};
      dropTank(m.grid, bt, bp.x, Math.min(bp.y, 80));
      bt.aim = bt.x<W/2 ? Math.PI/4 : Math.PI*3/4;
      m.tanks.push(bt); bs.stats[bseat]={dmg:0, kills:0};
      pts=pts.slice(1).concat([pts[0]]);
    }
    for(var i=0;i<count;i++){
      var pool=aiTypesFor(m.wave), type=pool[(m.wave+i+Math.floor(Math.random()*pool.length))%pool.length], seat=AI_SEAT+(m.aiCount++);
      /* une arme spéciale au hasard dès la vague 2 (la foreuse avant) */
      var wpn = m.wave>=2 ? BOT_WEAPONS[Math.floor(Math.random()*BOT_WEAPONS.length)] : 'drill';
      var t={seat:seat, type:type, team:1, name:'BOT-'+(m.aiCount), hp:TANKS[type].hp, alive:true, ai:true,
        x:0, y:0, vx:0, vy:0, grounded:true, aim:Math.PI/4, cds:{atk:1, surv:1, spec:1}, paint:AI_COLOR, acc:'none', weapon:wpn};
      var p=pts[i%pts.length];
      dropTank(m.grid, t, p.x+(i>=pts.length?14:0), p.y);
      t.aim = t.x<W/2 ? Math.PI/4 : Math.PI*3/4;
      m.tanks.push(t);
      bs.stats[seat]={dmg:0, kills:0};
    }
  }
  /* ===================== IA DES BOTS =====================
     Un bot ne vise plus « à peu près » : il essaie pour de vrai des dizaines de coups
     (tirs, attaques, armes, sauts, compétences) dans une copie du monde, avec la même
     physique que le vrai tour (simulateTurn), et garde le meilleur : dégâts aux
     ennemis, sans toucher ses alliés ni se blesser, en restant loin de l'eau…
     Son niveau (0 à 6) règle l'imprécision de la main, l'arsenal utilisé, la qualité
     des décisions et, au sommet, le travail d'équipe : chaque bot voit les coups déjà
     prévus par ses coéquipiers et joue avec eux (gel puis tir, pas de tir ami, pas
     d'acharnement inutile sur une cible déjà morte), et anticipe l'esquive de sa cible. */
  var AI_LEVELS=[
    /* noise : imprécision de l'angle (rad) ; pn : de la puissance ; tactic : chance de
       jouer le meilleur coup trouvé ; arsenal : 1 tir + attaque, 2 + survie, 3 + arme
       spéciale ; grid : finesse de la recherche ; team : planifie avec ses alliés ;
       ahead : anticipe un déplacement de la cible ; dodge : lit la frappe annoncée */
    {noise:0.16,  pn:0.13,  tactic:0.3,  arsenal:1, grid:1, team:false, ahead:false, dodge:0.25},
    {noise:0.12,  pn:0.10,  tactic:0.5,  arsenal:2, grid:1, team:false, ahead:false, dodge:0.5},
    {noise:0.09,  pn:0.075, tactic:0.68, arsenal:3, grid:2, team:false, ahead:false, dodge:0.7},
    {noise:0.068, pn:0.058, tactic:0.8,  arsenal:3, grid:2, team:false, ahead:false, dodge:0.85},
    {noise:0.05,  pn:0.044, tactic:0.9,  arsenal:3, grid:3, team:false, ahead:false, dodge:1},
    {noise:0.036, pn:0.032, tactic:0.97, arsenal:3, grid:3, team:true,  ahead:false, dodge:1},
    {noise:0.026, pn:0.024, tactic:1,    arsenal:3, grid:3, team:true,  ahead:true,  dodge:1}
  ];
  /* niveau d'un bot : le sien (défis), sinon celui de la partie (3 dans les modes en
     ligne), sinon la vague en Survie (de plus en plus fort) */
  function aiSkill(m, t){
    if(t.lv!==undefined) return t.lv;
    if(m.aiLevel!==undefined) return m.aiLevel;
    return Math.min(6, 0.2+0.4*((m.wave||1)-1));      /* survie : 0,2 à la vague 1, niveau 3 à la vague 8, 6 vers la vague 16 */
  }
  function aiParams(sk){
    sk=clamp(sk, 0, AI_LEVELS.length-1);
    var a=AI_LEVELS[Math.floor(sk)], b=AI_LEVELS[Math.ceil(sk)], f=sk-Math.floor(sk), o={};
    Object.keys(a).forEach(function(k){ o[k] = typeof a[k]==='number' ? a[k]+(b[k]-a[k])*f : a[k]; });
    return o;
  }
  /* portée préférée de chaque tank (selon son attaque) */
  var AI_RANGE={zap:[110,200], siphon:[110,220], plasma:[150,360], orb:[160,420], burst:[200,460], roller:[160,420],
    homing:[220,560], barrage:[260,600], heavy:[220,520], cluster:[200,500], mega:[220,520]};
  /* copie du monde, sur laquelle le bot essaie ses coups */
  function aiClone(m){
    return {grid:new Uint8Array(m.grid), tanks:JSON.parse(JSON.stringify(m.tanks)), waterY:m.waterY, grav:m.grav, wind:m.wind,
      boomMul:m.boomMul, vamp:m.vamp, strike:m.strike, tevent:(m.tevent && m.tevent.k!=='cat') ? m.tevent : null, pads:m.pads,
      mines:JSON.parse(JSON.stringify(m.mines||[])), mineId:m.mineId, crates:JSON.parse(JSON.stringify(m.crates||[])),
      builds:[], buildId:m.buildId, items:copy(m.items), beacons:copy(m.beacons), home:m.home, zone:m.zone,
      cata:m.cata, switches:copy(m.switches), bomb:copy(m.bomb), crush:copy(m.crush), magnet:m.magnet, lava:m.lava, safe:m.safe, regenNow:m.regenNow};
    function copy(a){ return a ? JSON.parse(JSON.stringify(a)) : undefined; }
  }
  /* un ennemi à abattre (pas un civil) */
  function aiFoe(o, t){ return o.alive && !o.civil && o.team!==t.team; }
  function tri(){ return Math.random()+Math.random()-1; }
  /* ce que le bot sait des ennemis (dans le brouillard : seulement ce qu'il a vu) */
  function aiBelief(m, t){
    if(!(m.chal && m.chal.fog) || t.auto) return null;
    var intel=m.intel||{}, out={};
    m.tanks.forEach(function(o){
      if(!o.alive || o.team===t.team) return;
      var k=intel[o.seat];
      out[o.seat] = (k && m.turn-k.turn<=2) ? k : null;
    });
    return out;
  }
  /* qu'est-ce qui menace ce tank pendant ce tour ? (pour les compétences défensives) */
  function aiThreat(m, t){
    var foes=m.tanks.filter(function(o){ return aiFoe(o, t) && !o.dummy; });
    if(!foes.length) return 0;
    var allies=m.tanks.filter(function(o){ return o.alive && o.team===t.team; });
    var th=0;
    foes.forEach(function(f){
      /* l'ennemi vise en général le plus proche (ou le plus abîmé) */
      var best=null, bd=Infinity;
      allies.forEach(function(a){ var d=Math.hypot(a.x-f.x, a.y-f.y)*(0.6+0.4*a.hp/maxHp(a)); if(d<bd){ bd=d; best=a; } });
      var d=Math.hypot(t.x-f.x, t.y-f.y);
      if(best===t) th+=d<650 ? 30 : 20; else if(d<420) th+=8;
    });
    return Math.min(th, 46);
  }
  /* note d'une position (après le coup) : sécurité, portée, hauteur, colline */
  function aiPos(m, st, me, t, belief){
    if(!me.alive) return -400;
    var s=tankSpec(me), v=0, feet=me.y+s.h/2;
    if(feet>st.waterY-20) v-=45; else if(feet>st.waterY-56) v-=14;
    if(me.x<26 || me.x>W-26) v-=6;
    v+=(H-me.y)*0.012;
    var rg=me.vip && !me.boss ? [430,900] : AI_RANGE[s.atk.key]||[200,520], dmin=Infinity;   /* le Général reste loin */
    st.tanks.forEach(function(o){
      if(!aiFoe(o, me) || o.inv) return;
      var ox=o.x, oy=o.y;
      if(belief){ var k=belief[o.seat]; if(!k) return; ox=k.x; oy=k.y; }
      dmin=Math.min(dmin, Math.hypot(ox-me.x, oy-me.y));
    });
    if(dmin<Infinity){
      if(dmin<rg[0]) v-=(rg[0]-dmin)*0.07; else if(dmin>rg[1]) v-=(dmin-rg[1])*0.05;
    } else if(belief){
      /* personne en vue : on part explorer */
      v-=Math.abs(me.x-(t.wander||W/2))*0.04;
    }
    if(m.hill && Math.abs(me.x-m.hill.x)<m.hill.w/2) v+=(m.chal && !me.ai) ? 60 : 24;
    /* défi « Grimpe ! » (joueur automatique des tests) : se rapprocher du drapeau */
    var fl=m.chal && m.chal.flag;
    if(fl && me.team===0 && !me.ai) v+=90-Math.hypot(me.x-fl.x, me.y-fl.y)*0.3;
    /* zone qui rétrécit : on se rapproche de la prochaine limite */
    if(st.zone && Math.abs(me.x-st.zone.x)>st.zone.next/2-14) v-=16+(Math.abs(me.x-st.zone.x)-st.zone.next/2)*0.12;
    /* balises : un bot aime éteindre celles qui sont allumées */
    if(st.beacons && me.ai) st.beacons.forEach(function(b){ if(b.on) v+=Math.max(0, 16-Math.hypot(me.x-b.x, me.y-b.y)*0.04); });
    /* chapitre 2 (joueur automatique des tests) : aller vers l'objectif */
    if(me.team===0 && !me.ai && (st.items || st.beacons)){
      var gs = me.carry ? [st.home] : (st.items||[]).concat((st.beacons||[]).filter(function(b){ return !b.on; }));
      var gd=Infinity; gs.forEach(function(q){ gd=Math.min(gd, Math.hypot(me.x-q.x, me.y-q.y)); });
      if(gd<Infinity) v-=gd*0.16;
      v+=(me.carry ? 150 : 0)+(st.delivered ? 400 : 0)-(st.items||[]).length*150-(st.beacons||[]).filter(function(b){ return !b.on; }).length*150;
    }
    /* deux bots collés : une seule explosion les touche tous les deux */
    st.tanks.forEach(function(o){ if(o!==me && o.alive && o.team===me.team && Math.hypot(o.x-me.x, o.y-me.y)<56) v-=6; });
    return v;
  }
  /* note d'un résultat : ce que le coup a fait à chacun */
  function aiScore(m, st, t, belief){
    var sc=0, me=null;
    st.tanks.forEach(function(o, i){
      var o0=m.tanks[i]; if(!o0 || !o0.alive) return;
      var dh=o0.hp-o.hp, mh=maxHp(o0);
      if(o.seat===t.seat){
        me=o;
        if(dh>0) sc-=dh*1.25; else sc+=(-dh)*(0.35+0.9*(1-o0.hp/mh));
        if(!o.alive) sc-=400;
        if(o.frozen && !o0.frozen) sc-=25;
      } else if(o.civil){
        if(!t.ai && dh>0) sc-=dh*3+(o.alive ? 0 : 400);
      } else if(o.team!==t.team){
        if(belief && !belief[o.seat]) return;          /* il ne sait pas qu'il est là */
        sc+=dh*(1+0.6*(1-o0.hp/mh))*(o.vip ? 1.5 : t.hunt && o.fixed ? 1.4 : 1);
        if(!o.alive) sc+=80;
        if(o.frozen && !o0.frozen) sc+=22;
        if(o.curse && !o0.curse) sc+=28;
      } else {
        if(dh>0) sc-=dh*1.5; else sc+=(-dh)*0.4;
        if(!o.alive) sc-=160;
      }
    });
    /* chapitre 3 : ne pas garder la bombe, ouvrir l'armure, bloquer la broyeuse */
    if(st.bomb && !st.bomb.done && st.bomb.seat===t.seat) sc-=st.bomb.left<=2 ? 34 : 16;
    if(t.team===0 && st.switches) st.switches.forEach(function(q, i){ if(q.on && !m.switches[i].on) sc+=48; });
    if(st.crush){ if(t.team===0 && st.crush.stun>1 && m.crush.stun<=0) sc+=30; var gapX=((me||t).x-st.crush.x)*st.crush.dir; if(gapX<150) sc-=(150-gapX)*0.35; }
    return sc+aiPos(m, st, me||t, t, belief);
  }
  /* types de coups */
  var AI_BALLISTIC={heavy:'heavy', cluster:'cluster', burst:'burst', roller:'roller', barrage:'mortar', homing:'homing', orb:'orb'};
  var AI_SPEC_BAL=['drill','bounce','napalm','mega','hole','quake','cryo','mines'];
  function aiCandidates(m, t, P, foe, belief){
    var s=tankSpec(t), list=[], fx=foe ? foe.x : W/2, fy=foe ? foe.y-tankSpec(foe).h/4 : t.y;
    var dir=fx>=t.x ? 1 : -1;
    var step = P.grid>=3 ? [5,0.08] : P.grid>=2 ? [6,0.1] : [8,0.14];
    function bal(kind, tag){
      for(var deg=6;deg<=86;deg+=step[0]){
        var a = dir>0 ? deg*Math.PI/180 : Math.PI-deg*Math.PI/180;
        for(var p=0.28;p<=1.0001;p+=step[1]) list.push({act:{kind:kind, a:a, p:Math.min(1,p)}, aim:true, tag:tag});
      }
      /* tir presque à plat, vers le bas (cible en contrebas, toute proche) */
      [-0.25,-0.1].forEach(function(da){ [0.5,0.8].forEach(function(p){ list.push({act:{kind:kind, a:dir>0?da:Math.PI-da, p:p}, aim:true, tag:tag}); }); });
    }
    function direct(kind, tag){
      if(!foe) return;
      var a0=Math.atan2(-(fy-(t.y-s.h/2)), fx-t.x);
      [-0.07,-0.03,0,0.03,0.07].forEach(function(da){ list.push({act:{kind:kind, a:a0+da, p:0.8}, aim:true, tag:tag}); });
    }
    /* interrupteurs et moteur de la broyeuse : angle et puissance calculés */
    if(t.team===0 && (m.switches || m.crush)){
      var tg=(m.switches||[]).filter(function(q){ return !q.on; }); if(m.crush && !m.crush.stun) tg.push({x:m.crush.x-m.crush.dir*14, y:CRUSH_EYE});
      tg.forEach(function(q){
        for(var dg=18;dg<=82;dg+=8){
          var sg=q.x>=t.x ? 1 : -1, a0=dg*Math.PI/180, aa=sg>0 ? a0 : Math.PI-a0, vv=aimVec(aa), mx=t.x+vv.x*(s.w/2+4), my=t.y-s.h/2+vv.y*(s.w/2+4), X=Math.abs(q.x-mx), Y=my-q.y, G=GRAVITY*(m.grav||1), den=2*Math.pow(Math.cos(a0),2)*(X*Math.tan(a0)-Y);
          if(den<=0) continue; var pw=Math.sqrt(G*X*X/den)/PROJ.shot.sp; if(pw>0.05 && pw<=1) list.push({act:{kind:'shot', a:aa, p:pw}, aim:true, tag:'shot', sw:true});
        }
      });
    }
    if(foe){
      bal('shot','shot');
      if(t.cds.atk===0){
        var ak=s.atk.key;
        if(AI_BALLISTIC[ak]) bal('atk', ak);
        else if(ak==='plasma') direct('atk', ak);
        else if(ak==='zap') list.push({act:{kind:'atk', a:t.aim, p:0}, tag:ak});
      }
      if(P.arsenal>=3 && t.cds.spec===0 && WEAPONS[t.weapon] && !WEAPONS[t.weapon].util){
        var wk=t.weapon;
        if(AI_SPEC_BAL.indexOf(wk)!==-1) bal('spec', wk);
        else if(wk==='sniper' || wk==='laser' || wk==='shotgun') direct('spec', wk);
        else if(wk==='airstrike'){
          var d=Math.hypot(fx-t.x, fy-t.y), a1=Math.atan2(-(fy-t.y), fx-t.x);
          [-0.06,-0.03,0,0.03,0.06].forEach(function(dp){ list.push({act:{kind:'spec', a:a1, p:clamp((d-60)/420+dp,0,1)}, tag:wk}); });
        }
      }
    }
    /* compétence de survie */
    if(P.arsenal>=2 && t.cds.surv===0){
      var sk=s.surv.key;
      if(sk==='repair' || sk==='carapace' || sk==='bunker' || sk==='siphon') list.push({act:{kind:'surv', a:t.aim, p:0}, tag:sk});
      else if(sk==='rampart' && foe){
        [0.3,0.5,0.7].forEach(function(p){ list.push({act:{kind:'surv', a:dir>0?0.15:Math.PI-0.15, p:p}, tag:sk}); });
      } else if(sk==='tele' || sk==='fly' || sk==='boost'){
        [0.25,0.6,0.95,2.2,2.55,2.9,1.57].forEach(function(a){ [0.4,0.85].forEach(function(p){ list.push({act:{kind:'surv', a:a, p:p}, tag:sk, move:true}); }); });
      } else if(sk==='dash' && foe){
        var dd=Math.hypot(fx-t.x, fy-t.y), a2=Math.atan2(-(fy-t.y), fx-t.x);
        [-0.08,0,0.08].forEach(function(da){ list.push({act:{kind:'surv', a:a2+da, p:clamp((dd+70-120)/380,0.05,1)}, tag:sk, move:true}); });
      }
    }
    /* se déplacer (pas un boss sur son trône, ni le grutier dans sa cabine) */
    if(s.still || t.fixed){ /* il reste */ }
    else if(t.hover){
      for(var k=0;k<8;k++){ var fa=k*Math.PI/4+0.2; [0.35,0.8].forEach(function(p){ list.push({act:{kind:'move', a:fa, p:p}, tag:'fly', move:true}); }); }
    } else {
      [1,-1].forEach(function(sd){
        [35,55,74].forEach(function(deg){ [0.45,0.75,1].forEach(function(p){ list.push({act:{kind:'move', a:sd>0?deg*Math.PI/180:Math.PI-deg*Math.PI/180, p:p}, tag:'move', move:true}); }); });
        [0.35,1].forEach(function(p){ list.push({act:{kind:'move', a:sd>0?0.02:Math.PI-0.02, p:p}, tag:'drive', move:true}); });
      });
    }
    list.push({act:{kind:'pass', a:t.aim, p:0}, tag:'pass'});
    return list;
  }
  /* bonus des compétences défensives : la simulation ne connaît pas le tir du joueur */
  function aiDefBonus(m, t, c){
    var tag=c.tag, th=aiThreat(m, t);
    if(tag==='carapace') return th*0.58;
    if(tag==='bunker'){
      var n=0, s=tankSpec(t);
      m.tanks.forEach(function(o){ if(o.alive && o.team===t.team && Math.hypot(o.x-t.x, o.y-t.y)<DOME_R+6) n+=(o===t ? 1 : 0.9); });
      var ally=0; m.tanks.forEach(function(o){ if(o!==t && o.alive && o.team===t.team && Math.hypot(o.x-t.x, o.y-t.y)<DOME_R+6) ally+=aiThreat(m, o); });
      return th*0.7+ally*0.7;
    }
    return 0;
  }
  function aiChooseAction(m, t, planned){
    if(t.dummy) return aiDummy(m, t);
    var P=aiParams(aiSkill(m, t)), s=tankSpec(t), belief=aiBelief(m, t);
    var foes=m.tanks.filter(function(o){ return aiFoe(o, t) && !o.inv; });
    if(!foes.length) return {kind:'pass', a:t.aim, p:0};
    /* cible : la plus proche… parmi celles qu'il connaît */
    var known=foes.filter(function(o){ return !belief || belief[o.seat]; });
    var foe=null;
    if(known.length){
      foe=known.slice().sort(function(a,b){
        function cost(o){ var ox=belief?belief[o.seat].x:o.x, oy=belief?belief[o.seat].y:o.y; return Math.hypot(ox-t.x, oy-t.y)*(0.55+0.45*o.hp/maxHp(o))*((t.hunt && o.fixed) || o.vip ? 0.4 : 1); }
        return cost(a)-cost(b);
      })[0];
      if(belief) foe={x:belief[foe.seat].x, y:belief[foe.seat].y, type:foe.type, seat:foe.seat, hp:foe.hp};
    }
    if(belief && !known.length && (t.wander===undefined || Math.abs(t.x-t.wander)<60)) t.wander=Math.round(60+Math.random()*(W-120));
    var base=Object.assign({}, P.team ? (planned||{}) : {});
    /* frappe annoncée : un bot distrait ne la voit pas */
    var hideStrike = m.strike && Math.random()>P.dodge;
    function setup(st){
      if(hideStrike) st.strike=null;
      if(belief) st.tanks.forEach(function(o){
        if(o.team===t.team) return;
        var k=belief[o.seat];
        if(k){ o.x=k.x; o.y=k.y; } else o.alive=false;          /* il ne le voit pas */
      });
    }
    function evalAct(act, foeMove){
      var st=aiClone(m); setup(st);
      var acts=Object.assign({}, base); acts[t.seat]=act;
      if(foeMove && foe) acts[foe.seat]=foeMove;
      simulateTurn(st, acts);
      return aiScore(m, st, t, belief);
    }
    var cands=aiCandidates(m, t, P, foe, belief);
    var budget=[90,140,260,380,620,760,900][Math.round(clamp(aiSkill(m,t),0,6))];
    if(cands.length>budget){
      /* trop de coups : on en garde une partie, au hasard, mais tous les déplacements */
      var keep=cands.filter(function(c){ return !c.aim; }), aims=cands.filter(function(c){ return c.aim; });
      while(keep.length<budget && aims.length) keep.push(aims.splice(Math.floor(Math.random()*aims.length),1)[0]);
      cands=keep;
    }
    cands.forEach(function(c){ c.sc=evalAct(c.act)+aiDefBonus(m, t, c); });
    /* affinage autour des meilleurs tirs */
    var aimed=cands.filter(function(c){ return c.aim; }).sort(function(a,b){ return b.sc-a.sc; }).slice(0, P.grid>=3 ? 4 : P.grid>=2 ? 2 : 0);
    aimed.forEach(function(c){
      [[-0.025,0],[0.025,0],[0,-0.04],[0,0.04]].forEach(function(d){
        var a2={kind:c.act.kind, a:c.act.a+d[0], p:clamp(c.act.p+d[1],0.05,1)};
        var c2={act:a2, aim:true, tag:c.tag}; c2.sc=evalAct(a2); cands.push(c2);
      });
    });
    /* anticipation : le joueur va sans doute bouger un peu */
    if(P.ahead && foe && !belief){
      var top=cands.filter(function(c){ return c.aim; }).sort(function(a,b){ return b.sc-a.sc; }).slice(0,6);
      top.forEach(function(c){
        var l=evalAct(c.act, {kind:'move', a:Math.PI-0.02, p:0.25}), r=evalAct(c.act, {kind:'move', a:0.02, p:0.25});
        c.sc=0.5*c.sc+0.25*(l+r);
      });
    }
    cands.sort(function(a,b){ return b.sc-a.sc; });
    var pick=cands[0];
    /* un bot moins doué ne joue pas toujours son meilleur coup */
    if(Math.random()>P.tactic){
      var pool=cands.slice(0, 8).filter(function(c){ return c.sc>cands[0].sc-60; });
      pick=pool[Math.floor(Math.random()*pool.length)]||pick;
    }
    var act={kind:pick.act.kind, a:pick.act.a, p:pick.act.p};
    /* la main qui tremble */
    if(pick.aim){ act.a+=tri()*P.noise*1.4; act.p=clamp(act.p+tri()*P.pn*1.4, 0.05, 1); }
    act.say=aiSay(m, t, pick, P);
    return act;
  }
  /* petites phrases des bots d'élite (ils se parlent : on voit qu'ils jouent en équipe) */
  function aiSay(m, t, c, P){
    if(!P.team) return null;
    var tag=c.tag;
    var lines={bunker:'🛡️ Dôme ! Restez près de moi', carapace:'🐢 Je tiens la ligne', repair:'🔧 Je me répare, couvrez-moi',
      cryo:'❄️ Je le gèle, finissez-le !', dash:'👻 Je le maudis', zap:'⚡ Au contact !', siphon:'🩸 Je lui vole ses PV',
      homing:'🚀 Missile parti', barrage:'💣 Barrage d’artillerie', quake:'🌋 Séisme sous ses roues', hole:'🕳️ Trou noir !',
      airstrike:'✈️ Frappe demandée', mega:'💣 Méga-bombe !', tele:'🌀 Je le prends à revers', fly:'🛸 Je passe au-dessus',
      boost:'🚀 Je change de flanc', move:'↪️ Je me replace', drive:'↪️ Je me replace', sniper:'🎯 Je l’ai en ligne de mire'};
    if(c.sc>=60 && !c.move) return '💀 Je l’achève !';
    return lines[tag] || (c.sc>10 ? '🎯 Feu !' : null);
  }
  /* cibles des défis : immobiles, ou qui changent de place à chaque tour */
  function aiDummy(m, t){
    /* une cible mobile bouge un tour sur deux (le premier tir est « gratuit ») */
    if(!t.mover || !t.alive || m.turn%2===(t.seat%2 ? 1 : t.civil ? 0 : 1)) return {kind:'pass', a:t.aim, p:0};
    var opts=[];
    [1,-1].forEach(function(sd){
      [0.35,0.7].forEach(function(p){ opts.push({kind:'move', a:sd>0?0.02:Math.PI-0.02, p:p}); });
      [0.5,0.8].forEach(function(p){ opts.push({kind:'move', a:sd>0?1.0:Math.PI-1.0, p:p}); });
    });
    var safe=opts.filter(function(a){
      var st=aiClone(m), acts={}; acts[t.seat]=a; simulateTurn(st, acts);
      var me=st.tanks.filter(function(o){ return o.seat===t.seat; })[0], sp=tankSpec(me);
      return me.alive && me.y+sp.h/2<m.waterY-40 && me.x>60 && me.x<W-60 && Math.abs(me.x-t.x)>30;
    });
    var pool=safe.length ? safe : [{kind:'pass', a:t.aim, p:0}];
    return pool[Math.floor(Math.random()*pool.length)];
  }

  /* ===================== CINÉMATIQUES DE LA CAMPAGNE =====================
     Petites scènes jouées avant chaque défi (la première fois) et après le dernier :
     l'histoire du Baron Boulon, qui a volé la Coupe des Tanks. Elles se jouent dans
     le vrai décor du niveau, avec les vrais tanks. Une scène = une liste d'étapes
     (« cast », « move », « say »...) jouées l'une après l'autre ; par:true lance une
     étape sans l'attendre. Plein écran : toucher / Espace / « Suivant » passe à la réplique
     suivante (l'action entre deux répliques défile alors en accéléré), P met en pause,
     Échap ou « Passer » saute la scène. Trois présentations :
     - téléphone en portrait : image recadrée, dialogue en grand dessous ;
     - ordinateur et tablette (« wide ») : l'image remplit toute la fenêtre, le dialogue est
       dans un grand panneau en bas, et la caméra garde les tanks au-dessus de ce panneau ;
     - téléphone en paysage (écran trop bas pour un panneau) : image 16/9 et bulles. */
  var cine=null;
  var BARON_COLOR='#7a0f1a';
  var cineCalm=window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : {matches:false};
  var cinePort=window.matchMedia ? matchMedia('(orientation:portrait) and (max-width:900px)') : {matches:false};
  var cineTall=window.matchMedia ? matchMedia('(min-height:560px)') : {matches:true};
  function cineWide(){ return !cinePort.matches && cineTall.matches; }
  var cineFocusBack=null, cineEnd=0;
  function cineEl(){
    var el=$('botsCine');
    if(el) return el;
    el=document.createElement('div'); el.id='botsCine'; el.className='bots-cine'; el.hidden=true;
    el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true'); el.setAttribute('aria-labelledby','botsCineName');
    /* le plein écran ne dépend pas que de la feuille de style : une scène doit toujours se voir */
    el.style.position='fixed'; el.style.top=el.style.right=el.style.bottom=el.style.left='0'; el.style.zIndex='9000';
    el.innerHTML='<div class="bots-cine-top"><span class="bots-cine-name" id="botsCineName"></span>'+
        '<button type="button" class="bots-cine-btn" id="botsCineQuit" hidden>✕ Quitter</button>'+
        '<button type="button" class="bots-cine-btn" id="botsCineSkip">Passer ⏭</button></div>'+
      '<div class="bots-cine-stage"><canvas id="botsCineCanvas" width="960" height="540"></canvas></div>'+
      '<div class="bots-cine-say" id="botsCineSay" aria-hidden="true"><canvas id="botsCineFace" width="256" height="256"></canvas><div><b id="botsCineWho"></b><p id="botsCineText"></p></div></div>'+
      '<div class="bots-cine-bar"><button type="button" class="bots-cine-btn bots-cine-pause" id="botsCinePause" aria-label="Pause">⏸</button>'+
        '<div class="bots-cine-prog" aria-hidden="true"><i id="botsCineProg"></i></div>'+
        '<span class="bots-cine-hint" aria-hidden="true"><kbd>Espace</kbd> suivant · <kbd>P</kbd> pause · <kbd>Échap</kbd> passer</span>'+
        '<button type="button" class="bots-cine-btn bots-cine-next" id="botsCineNext">Suivant ▶</button></div>'+
      '<p class="sr-only" id="botsCineLive" aria-live="polite"></p>';
    document.body.appendChild(el);
    el.addEventListener('click', function(e){
      var b=e.target.closest ? e.target.closest('button') : null, id=b ? b.id : '';
      if(id==='botsCineSkip') cineSkip();
      else if(id==='botsCineQuit') cineSkip(true);
      else if(id==='botsCinePause') cinePause();
      else cineTap();
    });
    return el;
  }
  document.addEventListener('keydown', function(e){
    if(!cine) return;
    var k=e.key, btn=e.target && e.target.tagName==='BUTTON' && e.target.id!=='botsCineNext' && cineEl().contains(e.target);
    e.stopImmediatePropagation();                       /* rien ne doit atteindre les raccourcis du combat */
    if(k==='Tab'){                                      /* le clavier reste dans la scène */
      var bs2=Array.prototype.filter.call(cineEl().querySelectorAll('button'), function(b){ return !b.hidden; });
      var i=bs2.indexOf(document.activeElement);
      e.preventDefault(); bs2[(i+(e.shiftKey?-1:1)+bs2.length)%bs2.length].focus();
    }
    else if(k==='Escape'){ e.preventDefault(); if(!e.repeat) cineSkip(true); }
    else if((k==='Enter' || k===' ') && btn) return;    /* Pause, Passer, Quitter : le bouton fait son travail */
    else if(k==='Enter' || k===' ' || k==='ArrowRight'){ e.preventDefault(); if(!e.repeat) cineTap(); }
    else if(k==='p' || k==='P'){ e.preventDefault(); if(!e.repeat) cinePause(); }
  }, true);
  /* certains navigateurs cliquent aussi le bouton au relâchement de la touche : une seule réplique à la fois */
  document.addEventListener('keyup', function(e){
    if(!cine && performance.now()-cineEnd>500) return;
    var btn=e.target && e.target.tagName==='BUTTON' && e.target.id!=='botsCineNext' && cineEl().contains(e.target);
    if((e.key===' ' || e.key==='Enter') && !(cine && btn)) e.preventDefault();
  }, true);
  /* on quitte Battle Bots pendant une scène (bouton retour du téléphone) : elle s'arrête là */
  window.addEventListener('hashchange', function(){ if(cine && !/^#bots(\?|$)/.test(location.hash)) cineClose(); });
  function cineGround(st, x, ref){
    x=clamp(x, 2, W-2);
    var y=Math.max(0, ref===undefined ? cineRef(st, x) : ref);
    if(solidPx(st.grid, x, y)){ while(y>2 && solidPx(st.grid, x, y-2)) y-=2; return y; }
    for(;y<H;y+=2) if(solidPx(st.grid, x, y)) return y;
    return H+60;
  }
  /* point de départ de la recherche du sol : un peu au-dessus du point d'apparition
     le plus proche (sur les cartes à plafond, on ne se pose pas sur le toit) */
  function cineRef(st, x){
    if(st.map==='stadium') return 250;      /* sous les banderoles */
    if(st.map==='scrap') return 130;        /* sous la poutre de la grue */
    if(st.map==='airship') return 232;      /* sous les ballons d'escorte, à hauteur du toit de la cabine */
    if(!st.closed) return 0;
    var best=null; st.spawns.forEach(function(sp){ if(!best || Math.abs(sp.x-x)<Math.abs(best.x-x)) best=sp; });
    if(!best) return 0;
    var y=best.y; while(y>best.y-40 && y>4 && !solidPx(st.grid, best.x, y-2)) y-=2;   /* plafond bas : on reste dessous */
    return y;
  }
  /* sur une carte ouverte, on évite de poser un personnage au-dessus de l'eau ou du vide */
  function cineSafeX(st, x, ref){
    for(var d=0; d<260; d+=6){
      var xs=[x+d, x-d];
      for(var i=0;i<2;i++){ var xx=clamp(xs[i], 24, W-24); if(cineGround(st, xx, ref)<st.water-8) return xx; }
    }
    return x;
  }
  function cineStage(mapKey, seed, n, water, lo){
    var gen=CG.botsMaps.generate(mapKey, n||4, seed), k=cineWide() && !lo ? 2 : 1;   /* grand écran : décor deux fois plus fin */
    function layer(){ var c=document.createElement('canvas'); c.width=W*k; c.height=H*k; return c; }
    var bg=layer(), bx=bg.getContext('2d'); bx.scale(k,k);
    var live=CG.botsMaps.animated(mapKey) && !cineCalm.matches;      /* ces décors bougent : cineRender ajoute l'animation */
    CG.botsMaps.paintBackground(bx, mapKey, seed, live);
    var tc=layer(), tx=tc.getContext('2d'), img=tx.createImageData(W*k,H*k);
    CG.botsMaps.paintTerrain(img, gen.grid, mapKey, 0, 0, W, H, k); tx.putImageData(img, 0, 0);
    /* ombre portée du terrain, comme en jeu */
    var sh=layer(), sx=sh.getContext('2d'); sx.drawImage(tc,0,0); sx.globalCompositeOperation='source-in'; sx.fillStyle='rgba(0,0,0,0.45)'; sx.fillRect(0,0,W*k,H*k);
    return {map:mapKey, seed:seed, grid:gen.grid, bg:bg, terrain:tc, shadow:sh, live:live, water:water||MAPS[mapKey].waterStart, spawns:gen.spawns,
      closed:/^(cave|prison|factory)$/.test(mapKey)};
  }
  function ease(k){ return k<0.5 ? 2*k*k : 1-Math.pow(-2*k+2,2)/2; }
  /* position d'un acteur : posé au sol, sauf s'il est « libre » (saut, vol, chute) */
  function cineActorY(a){
    var s=TANKS[a.type];
    if(a.free) return a.y;
    return cineGround(cine.st, a.x, a.ref)-s.h/2-1-(a.fly||0);
  }
  function cineActor(id){ return cine.actors[id]; }
  function cineFace(a, dir){ a.dir=dir; a.aim = dir>0 ? (a.aimUp||0.35) : Math.PI-(a.aimUp||0.35); }
  /* ---------- les étapes ---------- */
  var CINE_STEPS={
    cast:function(s){
      var st=cine.st, ref=s.ry!==undefined ? s.ry : cineRef(st, s.x);
      if(!s.free && !s.fixed) s.x=cineSafeX(st, s.x, ref);
      if(s.from==='sky' && st.closed) s.from='tele';     /* sous un plafond, on arrive en téléportation */
      var a={id:s.id, type:s.type, x:s.x, y:s.y||0, ref:ref, free:!!s.free, fly:s.fly||0, paint:s.paint||AI_COLOR, acc:s.acc||'none',
        name:s.name||'', alpha:s.alpha===undefined?1:s.alpha, scale:s.scale||1, alive:true, frozen:false, dead:!!s.dead, _tilt:s.tilt||0, aimUp:s.aimUp||0.35};
      cineFace(a, s.dir||1);
      if(s.from==='sky'){ a.free=true; a.y=-60; }
      cine.actors[s.id]=a;
      if(s.from==='sky') return CINE_STEPS.drop({id:s.id, x:s.x, dur:s.dur||0.7});
      if(s.from==='tele'){ cineBurst(s.x, cineActorY(a), '#b06bff', 26); bSnd('tele'); }
      return null;
    },
    move:function(s){
      var a=cineActor(s.id), x0=a.x, dur=s.dur||Math.abs(s.x-x0)/150;
      if(!s.keepDir && s.x!==x0) cineFace(a, s.x>x0?1:-1);
      return {dur:dur, upd:function(k){ a.x=x0+(s.x-x0)*(s.lin?k:ease(k)); a.bob=Math.sin(k*dur*28)*0.8; if(cine.st.closed) a.ref=cineGround(cine.st, a.x, a.ref)-30; }, end:function(){ a.bob=0; if(s.face) cineFace(a, s.face); }};
    },
    jump:function(s){
      var a=cineActor(s.id), x0=a.x, y0=cineActorY(a), dur=s.dur||0.8, h=s.h||90;
      if(s.x!==x0) cineFace(a, s.x>x0?1:-1);
      a.free=true; bSnd('bounce');
      return {dur:dur, upd:function(k){
        var y1=s.y!==undefined ? s.y : cineGround(cine.st, s.x, a.ref)-TANKS[a.type].h/2-1;
        a.x=x0+(s.x-x0)*k; a.y=y0+(y1-y0)*k-Math.sin(k*Math.PI)*h; a._tilt=(s.flip ? k*Math.PI*2*(a.dir) : 0);
      }, end:function(){ a._tilt=0; if(s.stay) return; a.free=false; cineDust(a.x, cineActorY(a)+TANKS[a.type].h/2, 8); }};
    },
    drop:function(s){
      var a=cineActor(s.id), dur=s.dur||0.7; a.free=true; a.x=s.x!==undefined?s.x:a.x; var y0=a.y;
      return {dur:dur, upd:function(k){ var y1=cineGround(cine.st, a.x, a.ref)-TANKS[a.type].h/2-1; a.y=y0+(y1-y0)*k*k; },
        end:function(){ a.free=false; var big=TANKS[a.type].mass>1.3; cineDust(a.x, cineActorY(a)+TANKS[a.type].h/2, big?22:12); cine.shake=big?9:4; bSnd(big?'heavy':'shot'); }};
    },
    fly:function(s){
      var a=cineActor(s.id), x0=a.x, y0=cineActorY(a), dur=s.dur||1;
      a.free=true; if(s.x!==x0) cineFace(a, s.x>x0?1:-1);
      return {dur:dur, upd:function(k){ var e=s.lin?k:ease(k); a.x=x0+(s.x-x0)*e; a.y=y0+(s.y-y0)*e; if(s.spin) a._tilt=k*Math.PI*2*s.spin; },
        end:function(){ if(s.land){ a.free=false; } }};
    },
    say:function(s){
      var txt=s.text, dur=s.dur||Math.max(2.4, txt.length*0.062+1.5);   /* le temps de lire, sans se presser */
      cine.bubble={id:s.id, text:txt, t:0, name:s.name};
      cineSay(s);
      bSnd('triangle');
      return {dur:dur, upd:function(k, t){ if(cine.bubble) cine.bubble.t=t; }, end:function(){ if(!s.keep) cine.bubble=null; }, tap:function(task){
        var shown=Math.floor(task.t*38);
        if(shown<txt.length){ task.t=txt.length/38+0.05; return true; }   /* d'abord on affiche tout le texte */
        return false;
      }};
    },
    wait:function(s){ return {dur:s.dur||0.5}; },
    cam:function(s){
      if(s.auto){ cine.autoCam=true; return null; }
      cine.autoCam=false;
      var c0={x:cine.cam.x, y:cine.cam.y, z:cine.cam.z}, dur=s.dur||0.8;
      return {dur:dur, upd:function(k){ var e=ease(k); cine.cam.x=c0.x+(s.x-c0.x)*e; cine.cam.y=c0.y+(s.y-c0.y)*e; cine.cam.z=c0.z+((s.z||1)-c0.z)*e; }};
    },
    title:function(s){
      cine.title={text:s.text, sub:s.sub||'', t:0, dur:s.dur||2.2};
      bSnd('sawtooth');
      return {dur:s.dur||2.2, upd:function(k,t){ cine.title.t=t; }, end:function(){ cine.title=null; }};
    },
    card:function(s){
      var a=cineActor(s.id);
      cine.card={text:s.text, sub:s.sub||'', t:0, dur:s.dur||1.8, col:s.col||'#ff3344', ax:a?a.x:W/2, ay:a?cineActorY(a):H/2};
      bSnd('square');
      return {dur:s.dur||1.8, upd:function(k,t){ cine.card.t=t; }, end:function(){ cine.card=null; }};
    },
    caption:function(s){
      var cp=cine.caption={text:s.text, t:0};
      $('botsCineLive').textContent=s.text;
      return {dur:Math.max(s.dur||2, s.text.length*0.05+1.2), upd:function(k,t){ cp.t=t; }, end:function(){ if(!s.keep && cine.caption===cp) cine.caption=null; }};
    },
    shake:function(s){ cine.shake=s.amp||8; return null; },
    boom:function(s){
      cineBurst(s.x, s.y, s.col||'#ffb020', s.n||30); cineDust(s.x, s.y, 10);
      cine.flash=s.flash===undefined?0.6:s.flash; cine.shake=Math.max(cine.shake, s.shake||7); bSnd(s.snd||'heavy');
      return null;
    },
    shoot:function(s){
      var a=cineActor(s.id), ay=cineActorY(a), dx=s.tx-a.x, dur=s.dur||0.9;
      cineFace(a, dx>=0?1:-1);
      var v=aimVec(a.aim), x0=a.x+v.x*TANKS[a.type].w*0.6, y0=ay-TANKS[a.type].h/2+v.y*TANKS[a.type].w*0.6;
      var h=s.h===undefined?120:s.h, col=s.col||'#ffe066';
      bSnd(s.snd||'shot'); cineBurst(x0, y0, '#fff2a0', 6);
      var pr={x:x0, y:y0, col:col, r:s.r||4, trail:[]};
      cine.projs.push(pr);
      return {dur:dur, upd:function(k){
        pr.x=x0+(s.tx-x0)*k; pr.y=y0+(s.ty-y0)*k-Math.sin(k*Math.PI)*h;
        pr.trail.push({x:pr.x, y:pr.y}); if(pr.trail.length>10) pr.trail.shift();
      }, end:function(){
        cine.projs.splice(cine.projs.indexOf(pr),1);
        if(s.boom!==false) CINE_STEPS.boom({x:s.tx, y:s.ty, col:s.bcol, snd:s.bsnd||'mortar', shake:5, flash:0.25});
        if(s.hit){ var t=cineActor(s.hit); if(t){ t.hurt=0.5; if(s.freeze) t.frozen=true; } }
      }};
    },
    aim:function(s){ var a=cineActor(s.id); a.aimUp=s.up; cineFace(a, s.dir||a.dir); return null; },
    face:function(s){ cineFace(cineActor(s.id), s.dir); return null; },
    exit:function(s){ delete cine.actors[s.id]; return null; },
    set:function(s){ var a=cineActor(s.id)||cine.props[s.id]; Object.keys(s.v).forEach(function(k){ a[k]=s.v[k]; }); return null; },
    prop:function(s){ cine.props[s.id]={id:s.id, kind:s.kind, x:s.x, y:s.y, on:s.on||null, text:s.text||'', alpha:1, scale:s.scale||1, focus:!!s.focus, front:!!s.front, col:s.col, n:s.n, lit:s.lit}; return null; },
    pmove:function(s){
      var p=cine.props[s.id], x0=p.x, y0=p.y, dur=s.dur||1; p.on=null;
      return {dur:dur, upd:function(k){ var e=s.lin?k:ease(k); p.x=x0+(s.x-x0)*e; p.y=y0+(s.y-y0)*e-(s.h ? Math.sin(k*Math.PI)*s.h : 0); if(s.spin) p.rot=k*Math.PI*2*s.spin; }};
    },
    pdel:function(s){ delete cine.props[s.id]; return null; },
    water:function(s){
      var y0=cine.water, dur=s.dur||1.5;
      return {dur:dur, upd:function(k){ cine.water=y0+(s.y-y0)*ease(k); }};
    },
    /* un autre terrain au milieu de la scène, sous un éclair blanc ; les personnages restent (posés au sol du nouveau) */
    stage:function(s){
      var c=cine; c.st=cineStage(s.map, s.seed, 6, s.water, s.lo); c.water=c.st.water; c.flash=s.flash===undefined ? 1.15 : s.flash; c.parts=[];
      if(s.clear) Object.keys(c.props).forEach(function(k){ delete c.props[k]; });
      if(s.x!==undefined) Object.keys(s.x).forEach(function(k){ var a=c.actors[k]; if(a){ a.x=s.x[k]; a.ref=cineRef(c.st, a.x); if(!a.free) a.x=cineSafeX(c.st, a.x, a.ref); } });
      if(s.cam){ c.autoCam=false; c.cam.x=s.cam[0]; c.cam.y=s.cam[1]; c.cam.z=s.cam[2]||1; }
      return null;
    },
    /* le sol part en morceaux : explosions qui creusent vraiment le décor */
    blast:function(s){
      var c=cine, g=c.st.terrain.getContext('2d'), k=c.st.terrain.width/W, n=s.n||8, dur=s.dur||1, done=0, sh=c.st.shadow.getContext('2d');
      return {dur:dur, upd:function(q){
        while(done<n && done/n<=q){ var x=s.x!==undefined ? s.x+(Math.random()-0.5)*(s.w||W) : (done*0.618%1)*W, y=s.y!==undefined ? s.y : cineGround(c.st, x, 0), r=(s.r||60)*(0.7+Math.random()*0.6);
          y=Math.min(y, H-30); [g, sh].forEach(function(o){ o.save(); o.globalCompositeOperation='destination-out'; o.beginPath(); o.arc(x*k, y*k, r*k, 0, 7); o.fill(); o.restore(); });
          carve(c.st.grid, x, y, r, r);
          cineBurst(x, y, s.col||'#ff8a3a', 16); cineBurst(x, y, '#fff2a0', 8); c.shake=Math.max(c.shake, 13); if(done%2===0) bSnd(done%4 ? 'mega' : 'heavy'); done++; }
      }};
    },
    fx:function(s){ cine.fx[s.k]=s.on===false ? 0 : (s.v||1); return null; },
    sfx:function(s){ bSnd(s.s); return null; },
    fn:function(s){ s.f(cine); return null; }
  };
  /* ---------- particules ---------- */
  function cineBurst(x, y, col, n){
    for(var i=0;i<n;i++){ var a=Math.random()*Math.PI*2, v=60+Math.random()*220;
      cine.parts.push({x:x, y:y, vx:Math.cos(a)*v, vy:Math.sin(a)*v-60, life:0.5+Math.random()*0.6, col:col, r:2+Math.random()*3, g:260}); }
  }
  function cineDust(x, y, n){
    for(var i=0;i<n;i++){ var s=Math.random()<0.5?-1:1;
      cine.parts.push({x:x+s*Math.random()*14, y:y, vx:s*(30+Math.random()*90), vy:-20-Math.random()*50, life:0.5+Math.random()*0.5, col:'rgba(220,210,190,0.8)', r:3+Math.random()*4, g:40}); }
  }
  /* ---------- déroulement ---------- */
  var CINE_READ={say:1, title:1, card:1, caption:1};
  function cineAdvance(){
    while(!cine.block && cine.i<cine.steps.length){
      var s=cine.steps[cine.i++];
      var task=CINE_STEPS[s.t](s);
      if(CINE_READ[s.t]) cine.rush=false;               /* quelque chose à lire : vitesse normale */
      if(!task) continue;
      task.t=0; task.step=s;
      if(task.upd) task.upd(0, 0);
      cine.tasks.push(task);
      if(!s.par) cine.block=task;
    }
  }
  /* « Suivant » : affiche tout le texte, puis file jusqu'à la prochaine réplique */
  function cineTap(){
    if(!cine) return;
    if(cine.paused){ cinePause(); return; }
    var b=cine.block;
    if(b && b.tap && b.tap(b)) return;
    if(b && CINE_READ[b.step.t]) b.t=b.dur;
    cine.rush=true;
  }
  function cinePause(){
    if(!cine) return;
    cine.paused=!cine.paused;
    var b=$('botsCinePause');
    b.textContent=cine.paused ? '▶' : '⏸'; b.setAttribute('aria-label', cine.paused ? 'Reprendre' : 'Pause');
    cineEl().classList.toggle('paused', cine.paused);
  }
  function cineSkip(all){
    if(!cine) return;
    var done=cine.done; cine.queue=all ? [] : cine.queue;
    cineFinish(done);
  }
  function cineSeen(key){
    if((prog.cine||{})[key]) return;
    prog.cine=prog.cine||{}; prog.cine[key]=1; saveProg(); renderChallenges();
  }
  /* ferme la fenêtre et rend la page (défilement, focus) */
  function cineClose(){
    cine=null; cineEnd=performance.now();
    cineEl().hidden=true; document.documentElement.classList.remove('cine-on');
    var f=cineFocusBack; cineFocusBack=null;
    if(f && document.contains(f)){ try{ f.focus({preventScroll:true}); }catch(e){} }
  }
  function cineFinish(done){
    var q=cine && cine.queue;
    if(cine) cineSeen(cine.key);
    if(q && q.length){ var next=q.shift(); playCine(next, done, q); return; }
    cineClose();
    if(done) done();
  }
  function cineStep(dt){
    var c=cine;
    c.time+=dt;
    var fast=c.rush ? 5 : 1;
    c.tasks=c.tasks.filter(function(task){
      task.t+=dt*fast;
      var k=Math.min(1, task.t/task.dur);
      if(task.upd) task.upd(k, task.t);
      if(k>=1){ if(task.end) task.end(); if(c.block===task) c.block=null; return false; }
      return true;
    });
    if(cine!==c) return;
    cineAdvance();
    if(!c.block && c.i>=c.steps.length && !c.tasks.length){
      c.outro=(c.outro||0)+dt;
      if(c.outro>0.6){ cineFinish(c.done); return; }
    }
    c.parts=c.parts.filter(function(p){ p.life-=dt; p.vy+=p.g*dt; p.x+=p.vx*dt; p.y+=p.vy*dt; return p.life>0; });
    c.shake*=Math.pow(0.02, dt); c.flash=Math.max(0, c.flash-dt*2);
    if(cineCalm.matches){ c.shake=0; c.flash=0; }        /* « réduire les animations » : ni secousse ni flash */
    if(c.autoCam) cineAutoCam(c, dt*(c.rush?3:1));
    /* image étroite ou caméra fixe : celui qui parle est toujours dans le cadre */
    var sp=c.bubble && c.actors[c.bubble.id], half=c.vw/(2*c.cam.z)-60;
    if(sp && sp.x>0 && sp.x<W) c.cam.x+=(clamp(c.cam.x, sp.x-half, sp.x+half)-c.cam.x)*Math.min(1, dt*6);
    Object.keys(c.actors).forEach(function(k){ var a=c.actors[k]; if(a.hurt) a.hurt=Math.max(0, a.hurt-dt); });
  }
  /* caméra automatique : cadre tous les personnages visibles (et ce qu'on montre) */
  function cineAutoCam(c, dt){
    var x0=Infinity, x1=-Infinity, y0=Infinity, y1=-Infinity;
    function add(x, y, m){ x0=Math.min(x0,x-m); x1=Math.max(x1,x+m); y0=Math.min(y0,y-m-40); y1=Math.max(y1,y+m*0.6); }
    Object.keys(c.actors).forEach(function(k){ var a=c.actors[k], y=cineActorY(a);
      if(a.alpha<0.3 || a.x<-20 || a.x>W+20 || y<-10 || y>H) return; add(a.x, y, 40); });
    Object.keys(c.props).forEach(function(k){ var p=c.props[k]; if(p.focus) add(p.x, p.y, 30); });
    if(x0===Infinity) return;
    var bw=Math.max(160, x1-x0), bh=Math.max(100, y1-y0);
    var z=clamp(Math.min(c.vw*0.82/bw, (c.vh-(c.wide ? 70 : 150))/bh), 1, 1.9), k=Math.min(1, dt*2.2), tx=(x0+x1)/2;
    c.cam.x+=(tx-c.cam.x)*k; c.cam.y+=((y0+y1)/2-c.cam.y)*k; c.cam.z+=(z-c.cam.z)*k;
  }
  /* ---------- dessin ---------- */
  function cineDrawProp(g, p, now){
    var x=p.x, y=p.y;
    if(p.on && cine.actors[p.on]){ var a=cine.actors[p.on]; x=a.x; y=cineActorY(a)-TANKS[a.type].h/2-14; p.x=x; p.y=y; }
    g.save(); g.translate(x, y); if(p.rot) g.rotate(p.rot); g.scale(p.scale, p.scale); g.globalAlpha=p.alpha;
    if(p.kind==='cup') drawCupShape(g, now);
    else if(p.kind==='shard') drawShard(g, p.n||0, now);
    else if(p.kind==='beacon') drawBeacon(g, p.lit, now);
    else if(p.kind==='shield'){
      g.fillStyle='rgba(90,200,255,0.22)'; g.strokeStyle='rgba(140,225,255,0.9)'; g.lineWidth=2.5; g.beginPath(); g.arc(0,0,34,0,Math.PI*2); g.fill(); g.stroke();
      g.lineWidth=1; g.strokeStyle='rgba(140,225,255,0.35)'; for(var hi=0;hi<6;hi++){ var ha=now/1500+hi*Math.PI/3; g.beginPath(); g.moveTo(0,0); g.lineTo(Math.cos(ha)*34, Math.sin(ha)*34); g.stroke(); }
    } else if(p.kind==='chain'){
      g.strokeStyle='#9aa1ab'; g.lineWidth=3; for(var ci=-3;ci<=3;ci++){ g.beginPath(); g.ellipse(ci*9, Math.abs(ci)*-1.5, 5.5, 3.2, ci%2?0.5:-0.3, 0, Math.PI*2); g.stroke(); }
    } else if(p.kind==='letter'){
      g.fillStyle='#fff8e4'; g.strokeStyle='#3a2410'; g.lineWidth=1.5; g.fillRect(-12,-9,24,17); g.strokeRect(-12,-9,24,17);
      g.beginPath(); g.moveTo(-12,-9); g.lineTo(0,2); g.lineTo(12,-9); g.stroke(); g.fillStyle='#c4001a'; g.beginPath(); g.arc(0,2,3.4,0,Math.PI*2); g.fill();
    } else if(p.kind==='pedestal'){
      g.fillStyle='#d8d8e0'; g.strokeStyle='#333'; g.lineWidth=1.5; g.fillRect(-14,-22,28,22); g.strokeRect(-14,-22,28,22);
      g.fillStyle='#b8b8c4'; g.fillRect(-18,-26,36,5); g.strokeRect(-18,-26,36,5);
    } else if(p.kind==='flag'){
      g.strokeStyle='#ddd'; g.lineWidth=3; g.beginPath(); g.moveTo(0,0); g.lineTo(0,-46); g.stroke();
      var wv=Math.sin(now/180)*3; g.fillStyle=p.col||'#ff3344';
      g.beginPath(); g.moveTo(1,-46); g.quadraticCurveTo(14,-42+wv,26,-38); g.quadraticCurveTo(14,-34+wv,1,-30); g.closePath(); g.fill();
    } else if(p.kind==='crate'){
      g.fillStyle='#b07a3a'; g.strokeStyle='#3a2410'; g.lineWidth=2; g.fillRect(-11,-22,22,22); g.strokeRect(-11,-22,22,22);
      g.beginPath(); g.moveTo(-11,-22); g.lineTo(11,0); g.moveTo(11,-22); g.lineTo(-11,0); g.stroke();
      if(p.chute){ g.strokeStyle='#eee'; g.lineWidth=1; g.beginPath(); g.moveTo(-10,-22); g.lineTo(0,-48); g.lineTo(10,-22); g.stroke();
        g.fillStyle='#ff5a4a'; g.beginPath(); g.arc(0,-50,18,Math.PI,0); g.fill(); }
    } else if(p.kind==='rocket'){
      g.fillStyle='#e8e8ee'; g.strokeStyle='#222'; g.lineWidth=1.5;
      g.beginPath(); g.moveTo(0,-34); g.quadraticCurveTo(10,-20,9,6); g.lineTo(-9,6); g.quadraticCurveTo(-10,-20,0,-34); g.closePath(); g.fill(); g.stroke();
      g.fillStyle='#ff3344'; g.beginPath(); g.moveTo(-9,0); g.lineTo(-16,10); g.lineTo(-9,6); g.fill(); g.beginPath(); g.moveTo(9,0); g.lineTo(16,10); g.lineTo(9,6); g.fill();
      if(p.fire){ g.fillStyle='rgba(255,'+(150+Math.random()*90|0)+',40,0.9)'; g.beginPath(); g.moveTo(-6,6); g.lineTo(0,18+Math.random()*16); g.lineTo(6,6); g.fill(); }
    } else if(p.kind==='bars'){
      g.strokeStyle='#8a8f99'; g.lineWidth=4;
      for(var i=-3;i<=3;i++){ g.beginPath(); g.moveTo(i*12,0); g.lineTo(i*12,-62); g.stroke(); }
      g.lineWidth=5; g.beginPath(); g.moveTo(-42,-62); g.lineTo(42,-62); g.moveTo(-42,-30); g.lineTo(42,-30); g.stroke();
    } else if(p.kind==='eyes'){
      var bl=(Math.floor(now/900+x)%5===0) ? 0.15 : 1;
      g.fillStyle='rgba(255,60,60,0.95)'; g.fillRect(-9,-2,6,4*bl); g.fillRect(3,-2,6,4*bl);
    } else if(p.kind==='lever'){
      g.fillStyle='#555'; g.fillRect(-10,-8,20,8); g.strokeStyle='#ddd'; g.lineWidth=3;
      g.beginPath(); g.moveTo(0,-6); g.lineTo(p.on2 ? 12 : -12, -26); g.stroke(); g.fillStyle='#ff3344'; g.beginPath(); g.arc(p.on2?12:-12,-27,4,0,Math.PI*2); g.fill();
    } else if(p.kind==='bomb') CG.botsBoss.bomb(g, 0, 0, p.n||3, now);
    else if(p.kind==='switch') CG.botsBoss.sw(g, 0, 0, !!p.lit, now, p.n||0);
    else if(p.kind==='magnet'){ g.translate(-x, -y); CG.botsBoss.magnet(g, {x:x, y:y, r:p.n||170}, now, !!p.lit, !!p.pull); }
    else if(p.kind==='crusher'){ g.translate(-x, -y); CG.botsBoss.crusher(g, x, 1, false, now, 0); }
    else if(p.kind==='beam') CG.botsBoss.beam(g, {x0:0, y0:0, x1:p.dx, y1:p.dy, hw:p.n||12}, p.alpha, p.col||'255,80,30');
    else if(p.kind==='wheel'){
      /* la roulette du chaos : 7 quartiers, l'aiguille en haut */
      var cols=['#E60012','#FFE600','#2E6FF2','#7cff6e','#ff6ec7','#ff9d2f','#b388ff'], R0=64;
      g.strokeStyle='#000'; g.lineWidth=3; g.fillStyle='#555'; g.fillRect(-6, 0, 12, 90); g.strokeRect(-6, 0, 12, 90);
      g.save(); g.rotate(p.spin2 ? now/160 : 0.3); ROUL_ORDER.forEach(function(k, i){ var a0=i*Math.PI*2/7; g.fillStyle=cols[i]; g.beginPath(); g.moveTo(0,0); g.arc(0,0,R0,a0,a0+Math.PI*2/7); g.closePath(); g.fill(); g.stroke(); g.save(); g.rotate(a0+Math.PI/7); g.font='20px sans-serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillText(ROULETTE[k].ico, 42, 0); g.restore(); }); g.restore();
      g.fillStyle='#fff'; g.beginPath(); g.arc(0,0,11,0,7); g.fill(); g.stroke(); g.fillStyle='#fff'; g.beginPath(); g.moveTo(-10,-R0-16); g.lineTo(10,-R0-16); g.lineTo(0,-R0+6); g.closePath(); g.fill(); g.stroke();
    } else if(p.kind==='rift'){
      /* œil fendu dans le noir (retour d'OXYDE) */
      g.save(); g.scale(1, Math.max(0.04, p.n||1)); g.shadowColor='#ff4df2'; g.shadowBlur=30; g.fillStyle='#ffe07a'; g.beginPath(); g.ellipse(0,0,64,30,0,0,7); g.fill(); g.shadowBlur=0; g.fillStyle='#c010c8'; g.beginPath(); g.arc(0,0,27,0,7); g.fill(); g.fillStyle='#14060a'; g.beginPath(); g.ellipse(0,0,8,27,0,0,7); g.fill(); g.restore();
    } else if(p.kind==='label'){
      g.font='bold 16px "Bebas Neue", Oswald, sans-serif'; g.textAlign='center'; g.fillStyle='#000'; g.fillText(p.text,1,1); g.fillStyle=p.col||'#FFE600'; g.fillText(p.text,0,0);
    }
    g.restore();
  }
  function cineWrap(g, text, maxW){
    var words=text.split(' '), lines=[], cur='';
    words.forEach(function(w){ var t=cur ? cur+' '+w : w; if(g.measureText(t).width>maxW && cur){ lines.push(cur); cur=w; } else cur=t; });
    if(cur) lines.push(cur);
    return lines;
  }
  function cineActorColor(a){ return a.paint; }
  /* hauteur de ce qu'un personnage a sur la tête : accessoire, ou objet porté (la Coupe…) */
  function cineTop(id){
    var a=cine.actors[id], up=(a && a.acc!=='none' ? 14 : 0)+(a && TANKS[a.type].tall||0);
    Object.keys(cine.props).forEach(function(k){ if(cine.props[k].on===id) up=Math.max(up, 32); });
    return up;
  }
  /* taille de l'image : VW x VH « pixels du jeu » (le monde fait 960 x 540), dessinés à la
     vraie résolution de l'écran. vh : la partie visible au-dessus du panneau de dialogue. */
  function cineSize(c, el, cv){
    var port=cinePort.matches, wide=!port && cineTall.matches;
    if(el.classList.contains('portrait')!==port) el.classList.toggle('portrait', port);
    if(el.classList.contains('wide')!==wide) el.classList.toggle('wide', wide);
    var VW=port ? 600 : W, VH=H, cw=cv.clientWidth||VW, chh=cv.clientHeight||VH;
    c.port=port; c.wide=wide; c.vh=H;
    if(wide){
      var asp=cw/Math.max(1,chh);
      VH=clamp(1120/asp, 360, H); VW=VH*asp;
      c.vh=VH*(1-Math.min(0.42, (chh<720 ? 182 : 216)/chh));
    }
    c.vw=VW;
    var pw=clamp(Math.round(cw*Math.min(2, window.devicePixelRatio||1)), 320, 2560), ph=Math.round(pw*VH/VW);
    if(cv.width!==pw || cv.height!==ph){ cv.width=pw; cv.height=ph; }
    c.VH=VH; c.k=pw/VW;
    /* taille des textes dessinés : au moins ~16 px à l'écran, quel que soit l'appareil */
    c.uk=clamp(16*VW/(17*cw), 1, 2);
  }
  /* une couche du décor ; au-delà des bords du monde, son reflet (jamais de bandes noires) */
  function cineLayer(g, im, dx, dy, x0, x1){
    g.drawImage(im, dx, dy, W, H);
    if(x0<0){ g.save(); g.scale(-1,1); g.drawImage(im, dx, dy, W, H); g.restore(); }
    if(x1>W){ g.save(); g.translate(2*W,0); g.scale(-1,1); g.drawImage(im, dx, dy, W, H); g.restore(); }
  }
  function cineRender(now){
    var c=cine, el=cineEl(), cv=$('botsCineCanvas'), g=cv.getContext('2d');
    cineSize(c, el, cv);
    var VW=c.vw, VH=c.VH, port=c.port, wide=c.wide, uk=c.uk, vcy=c.vh/2;
    $('botsCineProg').style.width=Math.round(100*Math.min(1, c.i/Math.max(1,c.steps.length)))+'%';
    g.setTransform(c.k,0,0,c.k,0,0);
    g.fillStyle='#000'; g.fillRect(0,0,VW,VH);
    var z=c.cam.z, hw=VW/(2*z), cx=hw*2>W ? W/2 : clamp(c.cam.x, hw, W-hw), cy=clamp(c.cam.y, vcy/z, H-vcy/z);
    var vx0=cx-hw-20, vx1=cx+hw+20;
    var shx=(Math.random()-0.5)*c.shake, shy=(Math.random()-0.5)*c.shake;
    g.save();
    g.translate(VW/2+shx, vcy+shy); g.scale(z,z); g.translate(-cx, -cy);
    cineLayer(g, c.st.bg, 0, 0, vx0, vx1);
    if(c.st.live) CG.botsMaps.animate(g, c.st.map, now, c.st.seed);
    if(c.fx.stars){ g.fillStyle='rgba(255,255,255,0.8)'; for(var si=0;si<40;si++){ var sx=(si*137)%W, sy=(si*71)%220; g.fillRect(sx, sy, 1.5, 1.5); } }
    cineLayer(g, c.st.shadow, 3, 4, vx0, vx1);
    cineLayer(g, c.st.terrain, 0, 0, vx0, vx1);
    Object.keys(c.props).forEach(function(k){ if(!c.props[k].front) cineDrawProp(g, c.props[k], now); });
    Object.keys(c.actors).forEach(function(k){
      var a=c.actors[k], s=TANKS[a.type], y=cineActorY(a)+(a.bob||0);
      if(a.type==='drone' || a.type==='frelon') y+=Math.sin(now/260+a.x)*1.5;
      var t={type:a.type, x:a.x, y:y, aim:a.aim, alive:!a.dead, acc:a.acc, _tilt:a._tilt, frozen:a.frozen, hover:a.fly>0, fly2:a.free, armor:a.armor, seat:undefined};
      g.save(); g.globalAlpha=a.alpha;
      if(a.hurt){ g.translate((Math.random()-0.5)*4, 0); }
      if(a.glow){ var gl=g.createRadialGradient(a.x, y, 6, a.x, y, 120); gl.addColorStop(0, a.glow); gl.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle=gl; g.beginPath(); g.arc(a.x, y, 120, 0, 7); g.fill(); }
      drawTank(g, t, cineActorColor(a), a.scale||1);
      if(a.hurt){ g.globalAlpha=a.hurt; g.fillStyle='#fff'; g.beginPath(); g.ellipse(a.x, y, s.w*0.6, s.h*0.7, 0, 0, Math.PI*2); g.fill(); }
      g.restore();
      if(a.dead){ /* épave fumante */
        if(Math.random()<0.25) c.parts.push({x:a.x+(Math.random()-0.5)*10, y:y-6, vx:(Math.random()-0.5)*10, vy:-30-Math.random()*20, life:1.2, col:'rgba(60,60,60,0.6)', r:4+Math.random()*4, g:-10});
      }
    });
    Object.keys(c.props).forEach(function(k){ if(c.props[k].front) cineDrawProp(g, c.props[k], now); });
    c.projs.forEach(function(p){
      g.strokeStyle=p.col; g.globalAlpha=0.5; g.lineWidth=p.r; g.beginPath();
      p.trail.forEach(function(q,i){ if(i) g.lineTo(q.x,q.y); else g.moveTo(q.x,q.y); }); g.stroke(); g.globalAlpha=1;
      g.fillStyle=p.col; g.beginPath(); g.arc(p.x,p.y,p.r,0,Math.PI*2); g.fill();
    });
    /* eau */
    var th=CG.botsMaps.theme(c.st.map);
    var wl=Math.min(0, Math.floor(vx0/8)*8), wr=Math.max(W, vx1);
    if(cy+(VH-vcy)/z>H){ g.fillStyle='#05070c'; g.fillRect(wl, H, wr-wl, 400); }   /* sous le monde (derrière le panneau) */
    g.fillStyle=th.water; g.fillRect(wl, c.water, wr-wl, H-c.water+400);
    g.strokeStyle=th.wave; g.lineWidth=2; g.beginPath();
    for(var wx=wl;wx<=wr;wx+=8){ var wy=c.water+Math.sin(wx/28+now/400)*3; if(wx>wl) g.lineTo(wx,wy); else g.moveTo(wx,wy); }
    g.stroke();
    c.parts.forEach(function(p){ g.globalAlpha=Math.min(1,p.life*2); g.fillStyle=p.col; g.beginPath(); g.arc(p.x,p.y,p.r,0,Math.PI*2); g.fill(); });
    g.globalAlpha=1;
    /* noms des personnages à leur première apparition */
    Object.keys(c.actors).forEach(function(k){
      var a=c.actors[k]; if(!a.name || a.dead || a.alpha<0.5 || (c.bubble && c.bubble.id===k)) return;   /* la bulle porte déjà le nom */
      var y=cineActorY(a)-TANKS[a.type].h/2-12-cineTop(k);
      g.font='bold 11px Oswald, sans-serif'; g.textAlign='center'; g.lineWidth=3; g.lineJoin='round'; g.strokeStyle='#000'; g.strokeText(a.name, a.x, y);
      g.fillStyle='#fff'; g.fillText(a.name, a.x, y);
    });
    g.restore();
    /* ambiances plein écran */
    if(c.fx.dark){ var gr=g.createRadialGradient(VW/2,vcy,60,VW/2,vcy,520*VW/W); gr.addColorStop(0,'rgba(0,0,10,'+(0.35*c.fx.dark)+')'); gr.addColorStop(1,'rgba(0,0,10,'+(0.92*c.fx.dark)+')'); g.fillStyle=gr; g.fillRect(0,0,VW,VH); }
    if(c.fx.alarm){ g.fillStyle='rgba(255,0,30,'+(0.12+0.12*Math.sin(now/160))+')'; g.fillRect(0,0,VW,VH); }
    if(c.fx.wind){ g.strokeStyle='rgba(255,255,255,0.35)'; g.lineWidth=2; for(var wi=0;wi<14;wi++){ var wy2=(wi*53)%H, wx2=VW-((now/2.2+wi*211)%(VW+200)); g.beginPath(); g.moveTo(wx2,wy2); g.lineTo(wx2+60,wy2); g.stroke(); } }
    if(c.fx.snow){ g.fillStyle='rgba(255,255,255,0.85)'; for(var ni=0;ni<70;ni++){ var nx=(ni*97+now/30*(1+ni%3))%VW, ny=(ni*61+now/12*(1+ni%2))%H; g.fillRect(nx,ny,2,2); } }
    if(c.flash>0){ g.fillStyle='rgba(255,255,255,'+c.flash+')'; g.fillRect(0,0,VW,VH); }
    /* bulle de dialogue (en coordonnées écran, taille fixe) */
    var b=c.bubble;
    if(b) cineType(b);
    if(el.classList.contains('saying')!==!!b) el.classList.toggle('saying', !!b);
    if(b && (port || wide)){                             /* le texte est dans le panneau : on montre juste qui parle */
      var sa=c.actors[b.id];
      if(sa){ var mx=clamp((sa.x-cx)*z+VW/2, 18, VW-18), my=Math.max(70,(cineActorY(sa)-TANKS[sa.type].h/2-16-cineTop(b.id)-cy)*z+vcy-(wide ? 0 : 12)+Math.sin(now/160)*4);
        g.fillStyle='#FFE600'; g.strokeStyle='#000'; g.lineWidth=3; g.beginPath(); g.moveTo(mx-13,my-18); g.lineTo(mx+13,my-18); g.lineTo(mx,my); g.closePath(); g.stroke(); g.fill(); }
    }
    else if(b){
      var a2=b.id==='radio' ? null : c.actors[b.id], bx, by;
      if(a2){ bx=(a2.x-cx)*z+VW/2; by=(cineActorY(a2)-TANKS[a2.type].h/2-24-(a2.acc!=='none' ? 14 : 0)-(TANKS[a2.type].tall||0)-cy)*z+H/2; }
      else { bx=VW/2; by=110; }
      var shown=b.text.slice(0, Math.floor(b.t*38));
      var fs=Math.round(17*uk), lh=Math.round(21*uk);
      g.font='bold '+fs+'px Oswald, sans-serif';
      var lines=cineWrap(g, b.text, Math.min(VW-60, 300*uk)), bw=0; lines.forEach(function(l){ bw=Math.max(bw, g.measureText(l).width); });
      bw+=26; var bh=lines.length*lh+16;
      var x0=clamp(bx-bw/2, 10, VW-bw-10), y0=clamp(by-bh-12, 56, H-bh-60);
      /* tout en haut à droite, la bulle se décale pour ne pas passer sous le bouton « Passer » */
      var kr=$('botsCineSkip').getBoundingClientRect(), vr=g.canvas.getBoundingClientRect(), kk=VW/(vr.width||VW);
      if(y0-12<(kr.bottom-vr.top)*kk) x0=Math.max(10, Math.min(x0, (kr.left-vr.left)*kk-bw-10));
      g.fillStyle='#fff'; g.strokeStyle='#111'; g.lineWidth=3;
      roundRect(g, x0, y0, bw, bh, 10); g.fill(); g.stroke();
      if(a2){ var tx=clamp(bx, x0+14, x0+bw-14); g.beginPath(); g.moveTo(tx-8, y0+bh-1); g.lineTo(tx+8, y0+bh-1); g.lineTo(clamp(bx,tx-14,tx+14), Math.min(by, y0+bh+14)); g.closePath(); g.fill(); g.beginPath(); g.moveTo(tx-8, y0+bh); g.lineTo(clamp(bx,tx-14,tx+14), Math.min(by, y0+bh+14)); g.lineTo(tx+8, y0+bh); g.stroke(); }
      var nm=b.name || (a2 ? a2.name : 'RADIO'), ncol=a2 && a2.paint!==AI_COLOR ? a2.paint : (b.id==='radio' ? BARON_COLOR : '#555');
      if(nm){ g.font='bold 12px Oswald, sans-serif'; var nw=g.measureText(nm).width+12; g.fillStyle=CG.safeColor(ncol); roundRect(g, x0+10, y0-10, nw, 18, 4); g.fill(); g.fillStyle='#fff'; g.textAlign='left'; g.fillText(nm, x0+16, y0+3); }
      g.font='bold '+fs+'px Oswald, sans-serif'; g.fillStyle='#111'; g.textAlign='left';
      var left=shown.length;
      lines.forEach(function(l, i){ if(left<=0) return; g.fillText(l.slice(0,left), x0+13, y0+8+fs+i*lh); left-=l.length+1; });
    }
    /* légende façon « pendant ce temps... » */
    if(c.caption){
      var ca=Math.min(1, c.caption.t*3);
      var capFs=Math.round((wide ? 24 : 20)*uk); g.globalAlpha=ca; g.font='italic bold '+capFs+'px Oswald, sans-serif'; g.textAlign='center';
      while(capFs>14 && g.measureText(c.caption.text).width>VW-30) g.font='italic bold '+(--capFs)+'px Oswald, sans-serif';
      var capY=wide ? VH-(VH-c.vh)*0.55 : H-64;
      if(wide){ var capW=g.measureText(c.caption.text).width+48; g.fillStyle='rgba(8,8,12,0.82)'; g.fillRect(VW/2-capW/2, capY-capFs*1.25, capW, capFs*1.9); g.fillStyle='#FFE600'; g.fillRect(VW/2-capW/2, capY-capFs*1.25, 4, capFs*1.9); }
      g.fillStyle='#000'; g.fillText(c.caption.text, VW/2+2, capY+2); g.fillStyle='#FFE600'; g.fillText(c.caption.text, VW/2, capY); g.globalAlpha=1;
    }
    /* bandes noires de cinéma */
    var lb=Math.min(1, c.time*3)*(c.outro ? Math.max(0,1-c.outro*2) : 1)*(port || wide ? 0 : 44);
    if(lb>0){ g.fillStyle='#000'; g.fillRect(0,0,VW,lb); g.fillRect(0,H-lb,VW,lb); }
    /* carte de titre (chapitre) */
    if(c.title){
      var tt=c.title.t, td=c.title.dur, slide=tt<0.35 ? ease(tt/0.35) : tt>td-0.35 ? ease((td-tt)/0.35) : 1;
      var ty=wide ? VH*0.44 : H/2;
      g.fillStyle='rgba(0,0,0,'+(0.75*slide)+')'; g.fillRect(0,0,VW,VH);
      g.save(); g.translate(VW/2+(1-slide)*-VW, ty); g.transform(1,0,-0.18,1,0,0);
      g.fillStyle='#FFE600'; g.fillRect(-330,-58,660,86); g.fillStyle='#c4001a'; g.fillRect(-330,28,660,port?44:32);
      g.restore();
      g.save(); g.translate(VW/2+(1-slide)*-VW, ty);
      g.textAlign='center'; var ttFs=58; g.font='bold 58px "Bebas Neue", Oswald, sans-serif';
      while(ttFs>30 && g.measureText(c.title.text).width>Math.min(600, VW-50)) g.font='bold '+(ttFs-=2)+'px "Bebas Neue", Oswald, sans-serif';
      g.fillStyle='#111'; g.fillText(c.title.text, 0, 6);
      var subFs=Math.round(20*Math.min(uk,1.4)); g.font='bold '+subFs+'px Oswald, sans-serif';
      while(subFs>14 && g.measureText(c.title.sub).width>Math.min(600, VW-50)) g.font='bold '+(--subFs)+'px Oswald, sans-serif';
      g.fillStyle='#fff'; g.fillText(c.title.sub, 0, port?59:51);
      g.restore();
    }
    /* présentation d'un personnage (nom en grand) ; sur grand écran, dans le ciel : elle ne cache personne */
    if(c.card){
      var ct=c.card.t, cd=c.card.dur, sl=ct<0.25 ? ease(ct/0.25) : ct>cd-0.25 ? ease((cd-ct)/0.25) : 1;
      var side=(c.card.ax-cx)*z<0 ? 1 : -1, px=side>0 ? VW-40-(1-sl)*-400 : 40+(1-sl)*-400, cyy=wide ? Math.max(112, c.vh*0.3) : H/2;
      g.save(); g.textAlign=side>0?'right':'left';
      g.fillStyle='rgba(0,0,0,'+(0.55*sl)+')'; g.fillRect(side>0?VW-460:0, cyy-(wide ? 62 : 70), 460, wide ? 112 : 120);
      g.font='bold 64px "Bebas Neue", Oswald, sans-serif'; g.fillStyle='#000'; g.fillText(c.card.text, px+3, cyy+3);
      g.fillStyle=c.card.col; g.fillText(c.card.text, px, cyy);
      g.font='bold '+Math.round(18*Math.min(uk,1.4))+'px Oswald, sans-serif'; g.fillStyle='#fff'; g.fillText(c.card.sub, px, cyy+36);
      g.restore();
    }
    /* fondu d'entrée et de sortie */
    var fade=Math.max(0, 1-c.time*2.5)+(c.outro ? Math.min(1, c.outro*2) : 0);
    if(fade>0){ g.fillStyle='rgba(0,0,0,'+Math.min(1,fade)+')'; g.fillRect(0,0,VW,VH); }
  }
  var cineLast=0;
  function cineLoop(now){
    if(!cine) return;
    var c=cine, dt=Math.min(0.05, (now-(cineLast||now))/1000); cineLast=now;
    /* une scène qui plante ne doit jamais bloquer la campagne : on passe à la suite */
    try{
      if(!c.paused) cineStep(dt);
      if(cine===c) cineRender(now);
    }catch(e){ if(window.console) console.error('cinématique', e); if(cine===c) cineFinish(c.done); return; }
    if(cine===c) requestAnimationFrame(cineLoop);
  }
  /* panneau de dialogue (portrait) : qui parle, avec son tank en vignette */
  function cineSay(s){
    var a=s.id==='radio' ? null : cine.actors[s.id];
    var nm=s.name || (a && a.name) || (s.id==='radio' ? 'RADIO' : '');
    var col=a && a.paint!==AI_COLOR ? a.paint : (s.id==='radio' ? BARON_COLOR : '#555'), w=$('botsCineWho');
    w.textContent=nm; w.style.background=CG.safeColor(col);
    /* couleur claire (civils, Général) : le nom en noir */
    var hx=/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(col), light=hx && parseInt(hx[1],16)*0.3+parseInt(hx[2],16)*0.59+parseInt(hx[3],16)*0.11>150;
    w.style.color=light ? '#111' : ''; w.style.textShadow=light ? 'none' : ''; w.style.display=nm ? '' : 'none';
    $('botsCineLive').textContent=(nm ? nm+' : ' : '')+s.text;
    var f=$('botsCineFace'), g=f.getContext('2d'); g.setTransform(2,0,0,2,0,0); g.clearRect(0,0,128,128);
    if(a){ var k=(TANKS[a.type].tall ? 74 : 84)/Math.max(28,TANKS[a.type].w), dr=Math.cos(a.aim)<0 ? -1 : 1;
      g.save(); g.translate(64,80); g.scale(k,k);
      drawTank(g, {type:a.type, x:-dr*3, y:0, aim:dr>0 ? 0.35 : Math.PI-0.35, alive:true, acc:a.acc, _tilt:0, hover:false}, cineActorColor(a), 1); g.restore();
    } else { g.font='72px sans-serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillText('📻',64,68); }
  }
  /* le texte s'écrit lettre par lettre ; la fin est déjà là, invisible, pour que rien ne bouge */
  function cineType(b){
    var n=Math.min(b.text.length, Math.floor(b.t*38)); if(b.n===n) return; b.n=n;
    var p=$('botsCineText'), rest=document.createElement('span'); rest.className='todo'; rest.textContent=b.text.slice(n);
    p.textContent=b.text.slice(0,n); p.appendChild(rest);
  }
  /* lance une cinématique ; done() est appelé à la fin (ou si on la passe) */
  function playCine(key, done, queue){
    var sc=CINE[key];
    if(!sc){ if(done) done(); return; }
    var el=cineEl(), first=!cine, ci=CHALLENGES.indexOf(chalById(key));
    var ch=chalById(sc.chal||key)||CHALLENGES[0];
    try{
      var st=cineStage(sc.map||ch.map, sc.seed||ch.seed, (ch.enemies||[]).length+1, sc.map ? 0 : ch.water);
      cine={st:st, actors:{}, props:{}, tasks:[], block:null, i:0, steps:[], time:0, cam:{x:W/2, y:H/2, z:1}, vw:W, vh:H, VH:H, uk:1, k:1, fx:{}, parts:[], projs:[],
        shake:0, flash:0, water:st.water, bubble:null, title:null, card:null, caption:null, done:done, queue:queue||null, key:key, autoCam:true, paused:false, rush:false};
      cine.steps=sc.steps(cineHelpers(st, ch));
    }catch(e){ if(window.console) console.error('cinématique', e); cineSeen(key); cineClose(); if(done) done(); return; }
    $('botsCineName').textContent='Chapitre '+chapterOf(ch)+' · '+(ci>=0 ? 'Défi '+chalNum(CHALLENGES[ci])+' · '+CHALLENGES[ci].name : /^r\d/.test(key) ? 'La suite' : 'Épilogue');
    var more=!!(queue && queue.length);
    $('botsCineSkip').textContent=more ? 'Scène suivante ⏭' : 'Passer ⏭';
    $('botsCineQuit').hidden=!more;
    $('botsCineWho').style.display='none'; $('botsCineText').textContent=''; $('botsCineLive').textContent='';
    $('botsCineFace').getContext('2d').clearRect(0,0,256,256);
    $('botsCinePause').textContent='⏸'; $('botsCinePause').setAttribute('aria-label','Pause');
    el.classList.remove('paused'); el.classList.remove('saying'); el.hidden=false; document.documentElement.classList.add('cine-on');
    if(first) cineFocusBack=document.activeElement;
    try{ $('botsCineNext').focus({preventScroll:true}); }catch(e){}
    cineLast=0; requestAnimationFrame(cineLoop);
  }
  /* positions utiles aux scènes : le joueur à son point de départ, les ennemis aux leurs */
  function cineHelpers(st, ch){
    var P=ch.start || st.spawns[0].x, side=P<W/2 ? 1 : -1, H0={};
    H0.P=P; H0.side=side; H0.ch=ch; H0.water=st.water;
    H0.x=function(d){ return clamp(P+side*d, 24, W-24); };
    H0.en=function(i){ var en=ch.enemies && ch.enemies[i]; if(en && en.at) return en.at[0]; if(en && en.dx) return H0.x(en.dx); var sp=st.spawns[1+i]; return sp ? sp.x : H0.x(300+i*120); };
    H0.gy=function(x, ref){ return cineGround(st, x, ref); };
    H0.out=side>0 ? W+90 : -90;          /* hors champ, côté ennemi */
    H0.back=side>0 ? -90 : W+90;         /* hors champ, côté joueur */
    H0.hero=function(o){ o=o||{};
      return {t:'cast', id:'hero', type:o.type||ch.tank, x:o.x!==undefined?o.x:P, dir:side, paint:mySkin.paint, acc:mySkin.acc, name:(($('botsName').value||'').trim()||'TOI').toUpperCase(), from:o.from, fly:o.fly}; };
    H0.baron=function(x, o){ o=o||{};
      return {t:'cast', id:'baron', type:'boss', x:x, dir:o.dir||-side, paint:BARON_COLOR, acc:'tophat', name:'BARON BOULON', from:o.from, free:o.free, y:o.y, ry:o.ry, fixed:o.fixed}; };
    /* OXY, le petit ingénieur du Baron, et ce qu'il devient */
    H0.oxy=function(x, o){ o=o||{}; return {t:'cast', id:'oxy', type:'drone', x:x, dir:o.dir||-side, paint:'#ff8a1e', acc:'none', name:'OXY', scale:1.5, from:o.from, fly:o.fly===undefined ? 46 : o.fly}; };
    H0.dragon=function(id, type, x, o){ o=o||{}; return {t:'cast', id:id, type:type, x:x, dir:o.dir||-side, paint:type==='omega' ? '#8a16b8' : '#ff8a1e', acc:'none', name:type==='omega' ? 'OXYDE-Ω' : 'OXYDE', from:o.from, free:o.free, y:o.y, ry:o.ry, fixed:o.fixed, alpha:o.alpha, aimUp:0.2}; };
    H0.bot=function(id, type, x, o){ o=o||{};
      return {t:'cast', id:id, type:type, x:x, dir:o.dir||-side, paint:o.paint||AI_COLOR, acc:o.acc||'none', name:o.name||'', from:o.from, fly:o.fly, dead:o.dead, ry:o.ry}; };
    H0.flag=function(){ return chalFlag(st.grid, side, st.water); };
    H0.sx=function(x){ return cineSafeX(st, x); };
    return H0;
  }
  /* ---------- l'histoire : une scène avant chaque défi, et la fin ---------- */
  var CINE={
    k1:{steps:function(S){ var c=S.x(250);
      return [
        {t:'title', text:'LA COUPE DES TANKS', sub:'Prologue'},
        {t:'prop', id:'ped', kind:'pedestal', x:c, y:S.gy(c), focus:true},
        {t:'prop', id:'cup', kind:'cup', x:c, y:S.gy(c)-36},
        S.hero(),
        {t:'move', id:'hero', x:S.x(150), dur:1.4},
        {t:'say', id:'hero', text:'Enfin… la Coupe des Tanks. Elle est à moi !'},
        S.baron(S.x(330), {from:'sky'}),
        {t:'shake', amp:12},
        {t:'say', id:'baron', text:'Pas si vite, boîte de conserve. Je suis le BARON BOULON.'},
        {t:'move', id:'baron', x:c+S.side*4, dur:0.8},
        {t:'set', id:'cup', v:{on:'baron'}},
        {t:'say', id:'baron', text:'Cette coupe rejoint MA collection. Mes bots s’occuperont de toi !'},
        {t:'fly', id:'baron', x:S.out, y:-120, dur:1.2},
        {t:'pdel', id:'cup'},
        S.bot('dummy', 'ranger', c, {from:'sky', name:'CIBLE'}),
        {t:'say', id:'hero', text:'Une cible d’entraînement ? Sérieusement ?'},
        {t:'caption', text:'Mission 1 : détruis la cible.', dur:1.6}
      ]; }},
    k2:{steps:function(S){
      return [
        {t:'title', text:'VENT DE FACE', sub:'Niveau 2 · Les Docks'},
        S.hero(),
        S.baron(S.x(700)),
        {t:'fx', k:'wind'},
        {t:'say', id:'baron', text:'Le vent souffle de MON côté, minus !'},
        {t:'move', id:'hero', x:S.x(60), dur:0.8},
        {t:'move', id:'hero', x:S.x(-10), dur:0.6, keepDir:true, lin:true},
        {t:'say', id:'hero', text:'…D’accord. Je viserai plus haut. Et plus fort.'},
        S.bot('d1', 'ranger', S.en(0), {from:'sky', name:'CIBLE'}),
        S.bot('d2', 'titan', S.en(1), {from:'sky', name:'CIBLE'}),
        {t:'fly', id:'baron', x:S.out, y:-120, dur:1.2},
        {t:'caption', text:'Le vent soufflera contre toi à chaque tour.', dur:1.6}
      ]; }},
    k3:{steps:function(S){
      var a=S.en(0), b=S.en(1), c=S.en(2);
      return [
        {t:'title', text:'CIBLES MOBILES', sub:'Niveau 3 · Le Désert'},
        S.hero(),
        {t:'say', id:'hero', text:'Nouveau châssis : le Spectre. Missile chercheur inclus.'},
        S.bot('m1', 'viper', a, {from:'sky', name:'CIBLE'}),
        S.bot('m2', 'frelon', b, {from:'sky', name:'CIBLE'}),
        S.bot('m3', 'ranger', c, {from:'sky', name:'CIBLE'}),
        {t:'say', id:'m1', text:'Aaaah ! Il est armé !'},
        {t:'move', id:'m1', x:a+S.side*60, dur:0.5, par:true},
        {t:'move', id:'m2', x:b-S.side*60, dur:0.5, par:true},
        {t:'move', id:'m3', x:c+S.side*50, dur:0.5},
        {t:'move', id:'m1', x:a, dur:0.5, par:true},
        {t:'move', id:'m2', x:b, dur:0.5, par:true},
        {t:'move', id:'m3', x:c, dur:0.5},
        {t:'say', id:'m3', text:'Courez ! Un tour sur deux !'},
        {t:'say', id:'hero', text:'Restez tranquilles. Ça ira plus vite.'}
      ]; }},
    k4:{steps:function(S){ var e=S.en(0);
      return [
        {t:'title', text:'PREMIER DUEL', sub:'Niveau 4 · Shibuya'},
        S.hero(),
        S.bot('b1', 'ranger', e, {from:'sky', name:'BOT-1'}),
        {t:'cam', x:e, y:S.gy(e)-50, z:1.8, dur:0.6},
        {t:'say', id:'b1', text:'Halte ! Le Baron m’a ordonné de t’arrêter !'},
        {t:'jump', id:'b1', x:e-S.side*40, h:70, dur:0.7, flip:true},
        {t:'shake', amp:5},
        {t:'say', id:'b1', text:'…Aïe. C’était voulu.'},
        {t:'cam', auto:true},
        {t:'say', id:'hero', text:'Un vrai bot qui tire. Mais il rate souvent, celui-là.'}
      ]; }},
    k5:{steps:function(S){ var f=S.flag(), cx=S.sx(S.x(90));
      return [
        {t:'title', text:'GRIMPE !', sub:'Niveau 5 · Le Canyon'},
        S.hero(),
        S.baron(f.x, {from:'sky', ry:f.y-30, fixed:true}),
        {t:'prop', id:'flag', kind:'flag', x:f.x+S.side*10, y:f.y},
        {t:'cam', x:f.x, y:f.y-40, z:1.8, dur:0.7},
        {t:'say', id:'baron', text:'Mon drapeau, tout là-haut ! Viens donc le chercher…'},
        {t:'say', id:'baron', text:'…si tu sais grimper. Hahaha !'},
        {t:'fly', id:'baron', x:S.out, y:-120, dur:1},
        {t:'cam', x:S.P, y:S.gy(S.P)-60, z:1.8, dur:0.7},
        {t:'prop', id:'crate', kind:'crate', x:cx, y:-30},
        {t:'set', id:'crate', v:{chute:true}},
        {t:'pmove', id:'crate', x:cx, y:S.gy(cx), dur:1, lin:true},
        {t:'set', id:'crate', v:{chute:false}},
        {t:'boom', x:cx, y:S.gy(cx)-10, col:'#d9a35a', snd:'crate', shake:2, flash:0.2},
        {t:'pdel', id:'crate'},
        {t:'prop', id:'lbl', kind:'label', x:cx, y:S.gy(cx)-20, text:'🪝 GRAPPIN'},
        {t:'say', id:'hero', text:'Un grappin ? Parfait.'},
        {t:'cam', auto:true}
      ]; }},
    k6:{steps:function(S){ var e=S.en(0);
      return [
        {t:'title', text:'SOUS LES BOMBES', sub:'Niveau 6 · La Lune'},
        {t:'fx', k:'stars'},
        S.hero(),
        {t:'caption', text:'Sur la Lune, le Baron a une ligne directe avec l’artillerie…', dur:2},
        {t:'say', id:'radio', name:'BARON (radio)', text:'Frappe orbitale… FEU !'},
        {t:'sfx', s:'siren'},
        {t:'boom', x:S.x(-60), y:S.gy(S.x(-60))},
        {t:'wait', dur:0.3},
        {t:'boom', x:S.x(70), y:S.gy(S.x(70))},
        {t:'wait', dur:0.3},
        {t:'boom', x:S.x(140), y:S.gy(S.x(140))},
        {t:'wait', dur:0.4},
        {t:'say', id:'hero', text:'Même pas mal. Bon… un peu.'},
        S.bot('mo', 'mortier', e, {from:'sky', name:'BOT-1'}),
        {t:'say', id:'mo', text:'Coucou. Je suis l’artillerie.'}
      ]; }},
    k7:{steps:function(S){ var v=S.en(0), ti=S.en(1), mid=W/2;
      return [
        {t:'title', text:'LE ROI', sub:'Niveau 7 · Le Volcan'},
        {t:'prop', id:'crown', kind:'label', x:mid, y:S.gy(mid)-40, text:'👑'},
        S.bot('v', 'viper', v, {name:'BOT-1'}),
        S.bot('ti', 'titan', ti, {name:'BOT-2'}),
        {t:'move', id:'v', x:mid-28, dur:1.1, par:true},
        {t:'move', id:'ti', x:mid+28, dur:1.4},
        {t:'say', id:'v', text:'C’est MA colline !'},
        {t:'say', id:'ti', text:'Non. La MIENNE.'},
        S.hero({from:'tele', x:S.x(140)}),
        {t:'say', id:'hero', text:'Et si c’était la mienne ? Cinq points et elle est à moi.'},
        {t:'move', id:'v', x:v, dur:0.8, par:true},
        {t:'move', id:'ti', x:ti, dur:0.9}
      ]; }},
    k8:{steps:function(S){ var b=S.en(0), ti=S.en(1), lx=S.sx(S.x(820));
      return [
        {t:'title', text:'MARÉE MONTANTE', sub:'Niveau 8 · Le Récif'},
        S.hero({fly:30}),
        S.bot('bo', 'bousier', b, {name:'BOT-1'}),
        S.bot('ti', 'titan', ti, {name:'BOT-2'}),
        {t:'prop', id:'lever', kind:'lever', x:lx, y:S.gy(lx)},
        {t:'say', id:'radio', name:'BARON (radio)', text:'Ouvrez les vannes ! Noyez-moi ce moucheron !'},
        {t:'set', id:'lever', v:{on2:true}},
        {t:'sfx', s:'splash'},
        {t:'water', y:S.water-60, dur:1.6},
        {t:'say', id:'hero', text:'Moi, je vole. Et vous ?'},
        {t:'say', id:'bo', text:'…'},
        {t:'say', id:'ti', text:'Glou.'}
      ]; }},
    k9:{steps:function(S){ var al=S.x(60);
      return [
        {t:'title', text:'ESCORTE', sub:'Niveau 9 · La Jungle'},
        S.hero(),
        {t:'cast', id:'ally', type:'ranger', x:al, dir:S.side, paint:'#3ad17a', name:'RECRUE PIXEL', from:'sky'},
        {t:'say', id:'ally', text:'Recrue Pixel, au rapport ! Je viens avec toi !'},
        {t:'say', id:'hero', text:'Reste sous mon dôme. Et ne te fais pas avoir.'},
        S.bot('v', 'viper', S.en(1), {from:'sky', name:'BOT-1'}),
        S.bot('sp', 'spectre', S.en(2), {from:'sky', name:'BOT-2'}),
        {t:'say', id:'v', text:'Deux contre deux ? Trop facile.'},
        {t:'say', id:'ally', text:'Euh… ils ont l’air méchants.'}
      ]; }},
    k10:{steps:function(S){ var a=S.en(0), b=S.en(1);
      return [
        {t:'title', text:'BROUILLARD', sub:'Niveau 10 · La Grotte de cristal'},
        S.hero(),
        {t:'say', id:'hero', text:'C’est calme. Trop calme.'},
        {t:'sfx', s:'hole'},
        {t:'fx', k:'dark', v:1},
        {t:'say', id:'hero', text:'Qui a éteint la lumière ?!'},
        {t:'prop', id:'e1', kind:'eyes', x:a, y:S.gy(a)-12, front:true},
        {t:'wait', dur:0.5},
        {t:'prop', id:'e2', kind:'eyes', x:b, y:S.gy(b)-12, front:true},
        {t:'say', id:'radio', name:'???', text:'Hé hé hé… Tu ne nous vois pas. Mais nous non plus.'},
        {t:'say', id:'hero', text:'Alors le premier qui tire se trahit.'}
      ]; }},
    k11:{steps:function(S){ var a=S.en(0), b=S.en(1), cx=S.sx(S.x(80));
      return [
        {t:'title', text:'COUP DE FROID', sub:'Niveau 11 · La Banquise'},
        {t:'fx', k:'snow'},
        S.hero(),
        S.bot('ti', 'titan', a, {from:'sky', name:'BOT-1'}),
        S.bot('bo', 'bousier', b, {from:'sky', name:'BOT-2'}),
        {t:'say', id:'ti', text:'BOUM.'},
        {t:'prop', id:'crate', kind:'crate', x:cx, y:-30},
        {t:'pmove', id:'crate', x:cx, y:S.gy(cx), dur:0.8, lin:true},
        {t:'boom', x:cx, y:S.gy(cx)-10, col:'#bfefff', snd:'freeze', shake:2, flash:0.2},
        {t:'pdel', id:'crate'},
        {t:'prop', id:'lbl', kind:'label', x:cx, y:S.gy(cx)-20, text:'❄️ CRYO', col:'#9fe8ff'},
        {t:'say', id:'hero', text:'Atchoum ! …Parfait pour les gros.'},
        {t:'shoot', id:'hero', tx:a, ty:S.gy(a)-12, h:140, dur:1, hit:'ti', freeze:true, bcol:'#bfefff', bsnd:'freeze'},
        {t:'say', id:'ti', text:'…Brrr.'}
      ]; }},
    k12:{steps:function(S){ var a=S.en(0), b=S.en(1);
      return [
        {t:'title', text:'LES DOUBLES', sub:'Niveau 12 · La Cité céleste'},
        S.hero(),
        {t:'cast', id:'d1', type:'viper', x:a, dir:-S.side, paint:'#2b2b33', name:'DOUBLE', from:'tele'},
        {t:'wait', dur:0.3},
        {t:'cast', id:'d2', type:'viper', x:b, dir:-S.side, paint:'#2b2b33', name:'DOUBLE', from:'tele'},
        {t:'say', id:'d1', text:'Nous sommes toi…'},
        {t:'say', id:'d2', text:'…en mieux.'},
        {t:'say', id:'hero', text:'Il n’y a qu’un seul moi. Et il pousse fort.'},
        {t:'cam', auto:true}
      ]; }},
    k13:{steps:function(S){ var e=S.en(0), fr=S.en(1);
      return [
        {t:'title', text:'LE MÉGA-TITAN', sub:'Niveau 13 · La Prison'},
        S.hero(),
        {t:'cast', id:'boss', type:'boss', x:e, dir:-S.side, paint:'#7a0f1a', name:'MÉGA-TITAN'},
        {t:'prop', id:'bars', kind:'bars', x:e, y:S.gy(e), front:true},
        {t:'cam', x:e, y:S.gy(e)-50, z:1.8, dur:0.6},
        {t:'say', id:'radio', name:'BARON (radio)', text:'Libérez… le Méga-Titan !'},
        {t:'fx', k:'alarm'},
        {t:'sfx', s:'siren'},
        {t:'say', id:'boss', text:'GRRRAAAAH !'},
        {t:'boom', x:e, y:S.gy(e)-30, col:'#ff7a3a', n:40, shake:14},
        {t:'pmove', id:'bars', x:e+S.side*-160, y:S.gy(e)+200, h:160, dur:1.2, spin:1.5},
        {t:'pdel', id:'bars'},
        {t:'caption', text:'ÉVASION !', dur:1.2},
        S.bot('fr', 'frelon', fr, {from:'tele', name:'GARDE DU CORPS'}),
        {t:'say', id:'fr', text:'Je te couvre, gros !'},
        {t:'cam', auto:true}
      ]; }},
    k14:{steps:function(S){
      return [
        {t:'title', text:'SIÈGE DE L’USINE', sub:'Niveau 14 · L’Usine'},
        S.hero(),
        S.baron(W/2, {free:true, y:70}),
        {t:'say', id:'baron', text:'Bienvenue dans MON usine ! Ici, on fabrique des bots d’élite.'},
        S.bot('b1', 'mortier', S.en(0), {from:'sky', name:'BOT-1'}),
        S.bot('b2', 'ranger', S.en(1), {from:'sky', name:'BOT-2'}),
        S.bot('b3', 'spectre', S.en(2), {from:'sky', name:'BOT-3'}),
        {t:'say', id:'b2', text:'Ils parlent entre eux. Ils visent ensemble.'},
        {t:'say', id:'baron', text:'Tiens 8 tours, si tu peux. Hahaha !'},
        {t:'fly', id:'baron', x:S.out, y:-120, dur:1}
      ]; }},
    k15:{steps:function(S){
      var m=S.en(0), r=S.en(1), f=S.en(2), sp=S.en(3), mid=(m+sp)/2;
      return [
        {t:'title', text:'LE COMMANDO', sub:'Niveau final · Le Canyon'},
        S.hero(),
        S.baron(mid, {from:'sky'}),
        {t:'cam', x:mid, y:S.gy(mid)-60, z:1.6, dur:0.7},
        {t:'say', id:'baron', text:'Assez joué. Voici mon COMMANDO.'},
        {t:'fly', id:'baron', x:mid, y:70, dur:0.8},
        {t:'cam', auto:true},
        S.bot('mo', 'mortier', m, {from:'sky'}),
        {t:'card', id:'mo', text:'LE MUR', sub:'Mortier · son dôme arrête tes obus'},
        S.bot('ra', 'ranger', r, {from:'sky'}),
        {t:'card', id:'ra', text:'LE TOUBIB', sub:'Ranger · il répare quand ça chauffe'},
        S.bot('fr', 'frelon', f, {from:'tele'}),
        {t:'card', id:'fr', text:'L’ÉCLAIR', sub:'Frelon · arcs électriques et téléportation'},
        S.bot('sp', 'spectre', sp, {from:'tele'}),
        {t:'card', id:'sp', text:'L’OMBRE', sub:'Spectre · missiles et siphon de vie'},
        {t:'say', id:'baron', text:'Ensemble, ils n’ont jamais perdu.'},
        {t:'cam', x:S.P, y:S.gy(S.P)-60, z:1.8, dur:0.6},
        {t:'say', id:'hero', text:'Il y a un début à tout.'},
        {t:'cam', auto:true}
      ]; }},
    end:{chal:'k15', steps:function(S){
      var m=S.en(0), r=S.en(1), f=S.en(2), sp=S.en(3), mid=(m+sp)/2, wx=S.side>0 ? W-60 : 60;
      return [
        S.hero({x:S.x(260)}),
        S.bot('mo', 'mortier', m, {dead:true}),
        S.bot('ra', 'ranger', r, {dead:true}),
        S.bot('fr', 'frelon', f, {dead:true}),
        S.bot('sp', 'spectre', sp, {dead:true}),
        S.baron(mid),
        {t:'prop', id:'cup', kind:'cup', on:'baron'},
        {t:'caption', text:'Le Commando est tombé.', dur:1.6},
        {t:'cam', x:mid, y:S.gy(mid)-50, z:1.8, dur:0.7},
        {t:'say', id:'baron', text:'Impossible… IMPOSSIBLE !'},
        {t:'pmove', id:'cup', x:mid-S.side*40, y:S.gy(mid-S.side*40)-10, h:50, dur:0.8, spin:1},
        {t:'say', id:'baron', text:'Gardez-la, votre coupe ! Je reviendrai !'},
        {t:'exit', id:'baron'},
        {t:'prop', id:'rocket', kind:'rocket', x:mid, y:S.gy(mid)-6},
        {t:'set', id:'rocket', v:{fire:true}},
        {t:'sfx', s:'homing'},
        {t:'cam', auto:true},
        {t:'pmove', id:'rocket', x:mid+S.side*120, y:-80, dur:1.4, lin:true},
        {t:'say', id:'radio', name:'BARON (au loin)', text:'Je reviendraaaaaai… Oh non, plus d’essence.'},
        {t:'pmove', id:'rocket', x:wx, y:H+40, dur:1.1, spin:-0.6},
        {t:'boom', x:wx, y:H-50, col:'#7fd3ff', snd:'splash', n:40, shake:6},
        {t:'pdel', id:'rocket'},
        {t:'move', id:'hero', x:mid-S.side*40, dur:1.2},
        {t:'set', id:'cup', v:{on:'hero'}},
        {t:'cam', x:mid-S.side*40, y:S.gy(mid)-50, z:1.9, dur:0.7},
        {t:'say', id:'hero', text:'La Coupe des Tanks. Enfin.'},
        {t:'title', text:'FIN DU CHAPITRE 1', sub:'…mais le Baron n’a pas dit son dernier mot.', dur:3.2}
      ]; }},

    /* ---------- chapitre 2 : la revanche du Baron ---------- */
    b1:{steps:function(S){ var h=S.sx(S.P), b=S.sx(S.x(260)), w=(h+b)/2, cy=S.gy(h)-70;
      return [
        {t:'title', text:'LA REVANCHE DU BARON', sub:'Chapitre 2 · Les Docks'},
        S.hero(),
        {t:'prop', id:'cup', kind:'cup', on:'hero'},
        {t:'say', id:'hero', text:'Des vacances au bord de l’eau, avec ma Coupe. Le rêve.'},
        S.baron(w, {free:true, y:H+70, fixed:true}),
        {t:'boom', x:w, y:S.water, col:'#7fd3ff', snd:'splash', n:40, shake:8, flash:0.2},
        {t:'fly', id:'baron', x:w, y:180, dur:0.7},
        {t:'drop', id:'baron', x:b, dur:0.6},
        {t:'say', id:'baron', text:'SURPRISE ! J’ai marché sous la mer pendant trois semaines !'},
        {t:'say', id:'baron', text:'Et si je ne peux pas avoir cette Coupe… PERSONNE ne l’aura !'},
        {t:'shoot', id:'baron', tx:h, ty:cy+30, h:60, dur:0.6, bcol:'#ffd23a', bsnd:'mega'},
        {t:'pdel', id:'cup'},
        {t:'prop', id:'s0', kind:'shard', n:0, x:h, y:cy}, {t:'prop', id:'s1', kind:'shard', n:1, x:h, y:cy}, {t:'prop', id:'s2', kind:'shard', n:2, x:h, y:cy}, {t:'prop', id:'s3', kind:'shard', n:3, x:h, y:cy},
        {t:'pmove', id:'s0', x:S.out, y:-60, h:60, dur:1.3, spin:2, lin:true, par:true},
        {t:'pmove', id:'s1', x:S.x(600), y:-80, h:40, dur:1.2, spin:-2, lin:true, par:true},
        {t:'pmove', id:'s2', x:S.x(350), y:-80, h:20, dur:1.1, spin:3, lin:true, par:true},
        {t:'pmove', id:'s3', x:S.x(120), y:-80, h:0, dur:1.2, spin:-3, lin:true},
        {t:'say', id:'hero', text:'MA COUPE !'},
        {t:'say', id:'baron', text:'Ah, et j’ai vidé ta réserve d’obus. Bonne journée !'},
        {t:'fly', id:'baron', x:S.out, y:-120, dur:1.1},
        {t:'prop', id:'lbl', kind:'label', x:h, y:S.gy(h)-74, text:'🔸 × 10'},
        {t:'say', id:'hero', text:'Dix obus. Il va falloir viser, pour une fois.'}
      ]; }},
    b2:{steps:function(S){ var p=S.ch.parts.map(function(d){ return S.sx(S.x(d)); }), a=S.sx(S.x(480)), b=S.sx(S.x(730));
      return [
        {t:'title', text:'LA COUPE EN MORCEAUX', sub:'Chapitre 2 · Niveau 2 · La Jungle'},
        S.hero(),
        {t:'prop', id:'p0', kind:'shard', n:0, x:p[0], y:-40}, {t:'pmove', id:'p0', x:p[0], y:S.gy(p[0])-10, dur:0.5, lin:true, spin:1}, {t:'sfx', s:'bounce'},
        {t:'prop', id:'p1', kind:'shard', n:1, x:p[1], y:-40}, {t:'pmove', id:'p1', x:p[1], y:S.gy(p[1])-10, dur:0.45, lin:true, spin:1}, {t:'sfx', s:'bounce'},
        {t:'prop', id:'p2', kind:'shard', n:2, x:p[2], y:-40}, {t:'pmove', id:'p2', x:p[2], y:S.gy(p[2])-10, dur:0.45, lin:true, spin:1}, {t:'sfx', s:'bounce'},
        {t:'prop', id:'p3', kind:'shard', n:3, x:p[3], y:-40}, {t:'pmove', id:'p3', x:p[3], y:S.gy(p[3])-10, dur:0.45, lin:true, spin:1}, {t:'sfx', s:'bounce'},
        {t:'say', id:'hero', text:'Un, deux, trois, quatre. Le compte est bon.'},
        S.bot('ra', 'ranger', a, {from:'sky', name:'BOT-1'}),
        S.bot('sp', 'spectre', b, {from:'sky', name:'BOT-2'}),
        {t:'say', id:'ra', text:'Oh, ça brille ! Ça se mange ?'},
        {t:'say', id:'sp', text:'Le Baron a dit : « Ne le laissez rien ramasser. »'},
        {t:'say', id:'hero', text:'Je n’ai pas le temps de vous détruire. Je passe juste prendre mes affaires.'}
      ]; }},
    b3:{steps:function(S){ var c1=S.sx(S.x(210)), c2=S.sx(S.x(420)), c3=S.sx(S.x(630)), t=S.sx(S.x(330)), v=S.sx(S.x(760)), CV='#f4e3b2';
      return [
        {t:'title', text:'DOMMAGES COLLATÉRAUX', sub:'Chapitre 2 · Niveau 3 · Shibuya'},
        S.hero(),
        S.bot('c1', 'ranger', c1, {paint:CV, acc:'cap', name:'CIVIL'}),
        S.bot('c2', 'frelon', c2, {paint:CV, acc:'tophat', name:'CIVIL'}),
        S.bot('c3', 'spectre', c3, {paint:CV, acc:'propeller', name:'CIVIL'}),
        {t:'say', id:'c1', text:'On venait juste pour le karaoké…'},
        S.bot('ti', 'titan', t, {from:'sky', name:'BOT-1'}),
        S.bot('vi', 'viper', v, {from:'sky', name:'BOT-2'}),
        {t:'say', id:'ti', text:'Tire si tu oses ! On est cachés dans la foule !'},
        {t:'jump', id:'c2', x:c2+S.side*36, h:50, dur:0.5}, {t:'jump', id:'c2', x:c2, h:50, dur:0.5},
        {t:'say', id:'c2', text:'Ne tirez pas ! Mon châssis n’est même pas fini de payer !'},
        {t:'say', id:'hero', text:'Que personne ne bouge. Non, vraiment : PERSONNE.'}
      ]; }},
    b4:{steps:function(S){ var m=S.x(120), h=S.x(40);
      function poof(type, wait){ return [{t:'set', id:'hero', v:{type:type}}, {t:'boom', x:h, y:S.gy(h)-12, col:'#b06bff', snd:'tele', n:22, shake:3, flash:0.25}, {t:'wait', dur:wait||0.55}]; }
      return [
        {t:'title', text:'MÉTAMORPHOSE', sub:'Chapitre 2 · Niveau 4 · L’Usine'},
        S.hero({x:h}),
        S.bot('ma', 'gen', m, {name:'MACHINE', paint:'#8a6d3b'}),
        {t:'prop', id:'p', kind:'shard', n:1, on:'hero'},
        {t:'say', id:'hero', text:'La machine à tout réparer du Baron. Voyons… quatre morceaux de Coupe…'},
        {t:'pmove', id:'p', x:m, y:S.gy(m)-24, h:40, dur:0.7, spin:1}, {t:'pdel', id:'p'},
        {t:'sfx', s:'zap'}, {t:'shake', amp:8},
        {t:'boom', x:m, y:S.gy(m)-30, col:'#5ff0ff', snd:'thunder', n:36, shake:9},
        {t:'prop', id:'cup', kind:'cup', x:m, y:S.gy(m)-62},
        {t:'say', id:'hero', text:'Réparée ! Trop fac…'}
      ].concat(poof('frelon', 0.7), [{t:'say', id:'hero', text:'Pourquoi j’ai des hélices ?!'}], poof('mortier'), poof('viper'), poof('bousier', 0.7), [
        {t:'say', id:'hero', text:'Et maintenant une carapace. Elle m’a touché aussi.'},
        S.bot('b1', 'ranger', S.x(420), {from:'tele', name:'BOT-1'}),
        S.bot('b2', 'spectre', S.x(640), {from:'tele', name:'BOT-2'}),
        {t:'say', id:'b1', text:'On cherche un Titan. Vous l’avez vu ?'},
        {t:'say', id:'hero', text:'Repassez au prochain tour.'}
      ]); }},
    b5:{steps:function(S){ var h=S.sx(S.P), a=S.sx(S.x(330)), b=S.sx(S.x(560)), c=S.sx(S.x(780));
      return [
        {t:'title', text:'FUITE D’HUILE', sub:'Chapitre 2 · Niveau 5 · La Lune'},
        {t:'fx', k:'stars'},
        {t:'caption', text:'La machine de l’Usine a explosé. Tu as volé… longtemps.', dur:2},
        S.hero({from:'sky'}),
        {t:'boom', x:h, y:S.gy(h)-6, col:'#c9c9c9', snd:'heavy', n:30, shake:10},
        {t:'say', id:'hero', text:'Aïe. Bon. Je suis sur la Lune.'},
        {t:'boom', x:h-S.side*8, y:S.gy(h)-6, col:'#8a1020', snd:'bounce', n:10, shake:0, flash:0},
        {t:'wait', dur:0.3},
        {t:'boom', x:h-S.side*8, y:S.gy(h)-6, col:'#8a1020', snd:'bounce', n:12, shake:0, flash:0},
        {t:'say', id:'hero', text:'…Et je fuis. Mon réservoir est percé !'},
        S.bot('b1', 'viper', a, {from:'tele', name:'BOT-1'}),
        S.bot('b2', 'mortier', b, {from:'tele', name:'BOT-2'}),
        S.bot('b3', 'ranger', c, {from:'tele', name:'BOT-3'}),
        {t:'say', id:'b1', text:'Ça sent l’huile fraîche…'},
        {t:'say', id:'hero', text:'Oui. La vôtre. J’en ai besoin.'}
      ]; }},
    b6:{steps:function(S){ var h=S.sx(S.P), a=S.sx(S.x(800)), b=S.sx(S.x(690));
      return [
        {t:'title', text:'VOLEUR VOLÉ', sub:'Chapitre 2 · Niveau 6 · Le Désert'},
        S.bot('ra', 'ranger', a, {name:'BOT-1'}),
        S.bot('fr', 'frelon', b, {name:'BOT-2', dir:S.side}),
        {t:'prop', id:'cup', kind:'cup', on:'ra'},
        {t:'caption', text:'Pendant ce temps, la Coupe réparée a trouvé de nouveaux amis.', dur:2},
        {t:'say', id:'ra', text:'Le Baron a dit : « Gardez-la. Et surtout, ne la faites pas tomber. »'},
        {t:'pmove', id:'cup', x:a+S.side*24, y:S.gy(a+S.side*24)-10, h:26, dur:0.5, spin:1}, {t:'sfx', s:'bounce'},
        {t:'say', id:'fr', text:'…On ne lui dira rien.'},
        S.hero({x:h, from:'sky'}),
        {t:'prop', id:'fl', kind:'flag', x:h-S.side*22, y:S.gy(h-S.side*22), col:'#2E6FF2'},
        {t:'cam', x:h, y:S.gy(h)-60, z:1.8, dur:0.7},
        {t:'say', id:'hero', text:'Voler un voleur, c’est presque honnête.'},
        {t:'say', id:'hero', text:'J’entre, je la prends, je rentre à ma base. Et je ne la lâche pas.'},
        {t:'cam', auto:true}
      ]; }},
    b7:{steps:function(S){ var g=S.x(70), px=S.x(35);
      return [
        {t:'title', text:'LA GÉNÉRATRICE', sub:'Chapitre 2 · Niveau 7 · La Banquise'},
        {t:'fx', k:'snow'},
        S.hero(),
        S.bot('ge', 'gen', g, {paint:'#3ad17a', name:'GÉNÉRATRICE'}),
        {t:'cast', id:'pix', type:'ranger', x:px, dir:-S.side, paint:'#3ad17a', name:'PIXEL'},
        {t:'say', id:'pix', text:'Bienvenue à l’atelier, chef ! Elle fait marcher tout : l’alarme, le chauffage, la machine à gaufres.'},
        {t:'fx', k:'alarm'}, {t:'sfx', s:'siren'},
        {t:'say', id:'radio', name:'BARON (radio)', text:'Trois vagues de bots. Pour UNE machine à gaufres. Ça m’apprendra à avoir faim.'},
        {t:'fx', k:'alarm', on:false},
        S.bot('v', 'viper', S.sx(S.x(520)), {from:'sky', name:'BOT-1'}),
        S.bot('r', 'ranger', S.sx(S.x(780)), {from:'sky', name:'BOT-2'}),
        {t:'say', id:'pix', text:'Je vais chercher de l’aide ! Protège-la, chef !'},
        {t:'jump', id:'pix', x:S.back, y:120, h:120, dur:0.9, stay:true}, {t:'exit', id:'pix'},
        {t:'say', id:'hero', text:'Pas touche aux gaufres.'}
      ]; }},
    b8:{steps:function(S){ var p=S.ch.beacons.map(function(d){ return S.sx(S.x(d)); }), a=S.sx(S.x(650));
      return [
        {t:'title', text:'LES BALISES', sub:'Chapitre 2 · Niveau 8 · Le Canyon'},
        S.hero({fly:26}),
        {t:'prop', id:'n0', kind:'beacon', x:p[0], y:S.gy(p[0]), focus:true}, {t:'prop', id:'n1', kind:'beacon', x:p[1], y:S.gy(p[1])}, {t:'prop', id:'n2', kind:'beacon', x:p[2], y:S.gy(p[2]), focus:true},
        {t:'say', id:'radio', name:'PIXEL (radio)', text:'Chef… krrr… ils m’ont… krrr… attrapé… krrr…'},
        {t:'say', id:'hero', text:'Pixel ?! Trois balises allumées et je saurai d’où vient son signal.'},
        {t:'move', id:'hero', x:p[0], dur:1.1},
        {t:'set', id:'n0', v:{lit:true}}, {t:'sfx', s:'crate'},
        S.bot('sp', 'spectre', a, {from:'sky', name:'BOT-1'}),
        {t:'move', id:'hero', x:S.P, dur:0.9, par:true},
        {t:'move', id:'sp', x:p[0]+S.side*26, dur:1.5},
        {t:'say', id:'sp', text:'Qui a encore laissé la lumière allumée ?'},
        {t:'set', id:'n0', v:{lit:false}}, {t:'sfx', s:'zap'},
        {t:'say', id:'hero', text:'Je vais m’énerver.'},
        {t:'move', id:'sp', x:a, dur:1}
      ]; }},
    b9:{steps:function(S){ var ty=['viper','frelon','mortier','titan'], xs=[0,1,2,3].map(function(i){ return S.sx(S.en(i)); }), st=[
        {t:'title', text:'CHACUN SON TOUR', sub:'Chapitre 2 · Niveau 9 · Le Volcan'},
        S.hero()];
      ty.forEach(function(k, i){ st.push(S.bot('n'+(i+1), k, xs[i], {from:'sky', name:'N° '+(i+1)})); });
      [1,2,3].forEach(function(i){ st.push({t:'prop', id:'sh'+i, kind:'shield', x:xs[i], y:S.gy(xs[i])-10, front:true}, {t:'sfx', s:'shield'}); });
      return st.concat([
        {t:'say', id:'n4', text:'Boucliers enchaînés ! Tu ne peux en blesser qu’UN à la fois !'},
        {t:'say', id:'n1', text:'Attendez… pourquoi c’est moi qui n’en ai pas ?'},
        {t:'say', id:'n2', text:'Parce que tu es le numéro 1, champion.'},
        {t:'jump', id:'n1', x:xs[0], h:36, dur:0.4},
        {t:'say', id:'n1', text:'Ah ! …Attendez.'},
        {t:'say', id:'hero', text:'Prenez un ticket. Chacun son tour.'}
      ]); }},
    b10:{steps:function(S){ var xs=[260,460,650,830].map(function(d){ return S.sx(S.x(d)); });
      return [
        {t:'title', text:'LE GRAND TOURNOI', sub:'Chapitre 2 · Niveau 10 · Le Récif'},
        S.baron(W/2, {free:true, y:110, fixed:true}),
        S.hero(),
        S.bot('a', 'titan', xs[0], {from:'tele', name:'BOT-1'}), S.bot('b', 'viper', xs[1], {from:'tele', name:'BOT-2'}), S.bot('c', 'spectre', xs[2], {from:'tele', name:'BOT-3'}), S.bot('d', 'mortier', xs[3], {from:'tele', name:'BOT-4'}),
        {t:'say', id:'baron', text:'Mesdames, messieurs, boulons : le GRAND TOURNOI DU BARON ! Un seul gagnant !'},
        {t:'say', id:'a', text:'On est dans la même équipe, non ?'},
        {t:'say', id:'b', text:'Plus maintenant.'},
        {t:'shoot', id:'b', tx:xs[0], ty:S.gy(xs[0])-12, h:70, dur:0.6, hit:'a'},
        {t:'say', id:'baron', text:'Premier prix : l’endroit où je cache votre petit Pixel. Et attention au bord… il rétrécit.'},
        {t:'fly', id:'baron', x:S.out, y:-120, dur:1.1},
        {t:'say', id:'hero', text:'Un tournoi truqué. Enfin quelque chose que je connais.'}
      ]; }},
    b11:{steps:function(S){ var c=S.x(620), g=S.x(470);
      return [
        {t:'title', text:'LE GANTELET', sub:'Chapitre 2 · Niveau 11 · La Prison'},
        S.hero(),
        {t:'cast', id:'pix', type:'ranger', x:c, dir:-S.side, paint:'#3ad17a', name:'PIXEL'},
        {t:'prop', id:'bars', kind:'bars', x:c, y:S.gy(c), front:true},
        {t:'cam', x:c, y:S.gy(c)-50, z:1.8, dur:0.7},
        {t:'say', id:'pix', text:'Chef ! Je suis là ! La soupe est froide et personne ne sait jouer aux cartes !'},
        {t:'cast', id:'boss', type:'boss', x:g, dir:-S.side, paint:'#7a0f1a', name:'GEÔLIER'},
        {t:'cam', x:g, y:S.gy(g)-50, z:1.8, dur:0.7},
        {t:'say', id:'boss', text:'Les visites, c’est le mardi.'},
        {t:'cam', auto:true},
        S.bot('v', 'viper', S.x(200), {from:'tele', name:'GARDIEN'}), S.bot('s', 'spectre', S.x(320), {from:'tele', name:'GARDIEN'}),
        {t:'say', id:'hero', text:'Je ne viens pas en visite. Je viens le chercher.'},
        {t:'say', id:'boss', text:'Alors passe devant tout le monde. Une équipe de gardiens. Puis une autre. Puis MOI.'}
      ]; }},
    b12:{steps:function(S){ var a=S.sx(S.x(430)), b=S.sx(S.x(640));
      return [
        {t:'title', text:'LES JUMEAUX', sub:'Chapitre 2 · Niveau 12 · La Cité céleste'},
        S.hero(),
        S.bot('ca', 'bousier', a, {from:'sky', name:'CASTOR', paint:'#1f8f8f'}),
        S.bot('po', 'spectre', b, {from:'sky', name:'POLLUX', paint:'#8f1f6f'}),
        {t:'say', id:'ca', text:'Je suis Castor. Si je tombe, il me répare.'},
        {t:'say', id:'po', text:'Je suis Pollux. Si je tombe, il me répare.'},
        {t:'say', id:'ca', text:'On ne peut pas nous battre !'},
        {t:'say', id:'hero', text:'Et si vous tombez tous les deux ?'},
        {t:'face', id:'ca', dir:S.side}, {t:'wait', dur:0.9},
        {t:'say', id:'po', text:'…On n’y avait jamais pensé.'},
        {t:'face', id:'ca', dir:-S.side},
        {t:'say', id:'ca', text:'NE LUI DONNE PAS D’IDÉES !'}
      ]; }},
    b13:{steps:function(S){ var h=S.P, a=S.x(400), b=S.x(620);
      return [
        {t:'title', text:'CINQ CŒURS', sub:'Chapitre 2 · Niveau 13 · La Grotte de cristal'},
        S.hero(),
        {t:'sfx', s:'quake'}, {t:'shake', amp:12},
        {t:'boom', x:h, y:S.gy(h)-20, col:'#9a80d0', n:26, shake:12}, {t:'wait', dur:0.3},
        {t:'boom', x:h+S.side*10, y:S.gy(h)-16, col:'#9a80d0', n:26, shake:12},
        {t:'say', id:'hero', text:'Une stalactite. Sur la tête. Évidemment.'},
        {t:'say', id:'radio', name:'PIXEL (radio)', text:'Chef, ton blindage est en miettes ! La moindre égratignure va te coûter un cœur !'},
        {t:'prop', id:'lbl', kind:'label', x:h+S.side*14, y:S.gy(h)-52, text:'❤️❤️❤️❤️❤️'},
        {t:'fx', k:'dark', v:0.7},
        {t:'prop', id:'e1', kind:'eyes', x:a, y:S.gy(a)-12, front:true}, {t:'wait', dur:0.4}, {t:'prop', id:'e2', kind:'eyes', x:b, y:S.gy(b)-12, front:true},
        {t:'say', id:'radio', name:'???', text:'Une égratignure, tu dis ? On a ce qu’il faut.'},
        {t:'fx', k:'dark', on:false},
        {t:'say', id:'hero', text:'Alors je ne me ferai pas toucher. Simple.'}
      ]; }},
    b14:{steps:function(S){ var r=S.sx(S.en(0)), a=S.sx(S.en(1)), m=S.sx(S.en(2)), v=S.sx(S.en(3));
      return [
        {t:'title', text:'LE GÉNÉRAL RIVET', sub:'Chapitre 2 · Niveau 14 · La Forteresse'},
        S.hero(),
        S.bot('ge', 'ranger', r, {paint:'#d4af37', acc:'crown', name:'GÉNÉRAL RIVET'}),
        {t:'cam', x:r, y:S.gy(r)-60, z:1.8, dur:0.8},
        {t:'card', id:'ge', text:'LE GÉNÉRAL', sub:'Le cerveau du Baron.', col:'#ffd23a'},
        {t:'say', id:'ge', text:'Deux remparts, des douves, un donjon… et moi, TRÈS loin derrière. Je n’ai jamais perdu une bataille.'},
        {t:'cam', auto:true},
        S.bot('g1', 'titan', a, {from:'sky', name:'GARDE-1'}), S.bot('g3', 'viper', v, {from:'sky', name:'GARDE-3'}), S.bot('g2', 'mortier', m, {from:'sky', name:'GARDE-2'}),
        {t:'say', id:'g1', text:'Détruis-nous, on revient. C’est dans le contrat.'},
        {t:'set', id:'hero', v:{alpha:0.35}}, {t:'sfx', s:'tele'},
        {t:'say', id:'hero', text:'Un Phantom passe à travers les gens. Et les contrats.'},
        {t:'set', id:'hero', v:{alpha:1}},
        {t:'say', id:'ge', text:'Gardes ? …Rapprochez-vous. PLUS PRÈS.'}
      ]; }},
    b15:{steps:function(S){ var b=S.sx(S.en(0)), g=[S.sx(S.en(1)), S.sx(S.en(2)), S.sx(S.en(3))];
      return [
        {t:'title', text:'LE BARON BOULON', sub:'Chapitre 2 · Niveau final · Le Dirigeable'},
        S.hero(),
        S.baron(b, {from:'sky'}),
        {t:'prop', id:'cup', kind:'cup', on:'baron'},
        {t:'cam', x:b, y:S.gy(b)-60, z:1.7, dur:0.7},
        {t:'say', id:'baron', text:'Bienvenue à bord ! Vue imprenable, chute garantie.'},
        {t:'say', id:'baron', text:'Tu as cassé mes bots. Mon usine. Mon général. Même mes jumeaux !'},
        {t:'say', id:'baron', text:'Alors cette fois, je m’occupe de toi MOI-MÊME.'},
        {t:'cam', auto:true},
        S.bot('g1', 'gen', g[0], {from:'sky', name:'GÉNÉRATRICE-1'}), S.bot('g2', 'gen', g[1], {from:'tele', ry:S.gy(g[1])+44, name:'GÉNÉRATRICE-2'}), S.bot('g3', 'gen', g[2], {from:'sky', name:'GÉNÉRATRICE-3'}),
        {t:'prop', id:'sh', kind:'shield', x:b, y:S.gy(b)-16, scale:1.35, front:true}, {t:'sfx', s:'shield'}, {t:'shake', amp:8},
        {t:'say', id:'baron', text:'Derrière mon bouclier, je suis IN-VIN-CIBLE !'},
        {t:'say', id:'radio', name:'PIXEL (radio)', text:'Chef ! Trois génératrices ! Si elles sautent, le bouclier aussi !'},
        {t:'say', id:'baron', text:'QUI A LAISSÉ UNE RADIO ALLUMÉE ?!'},
        {t:'cam', x:S.P, y:S.gy(S.P)-60, z:1.8, dur:0.6},
        {t:'say', id:'hero', text:'Cette fois, Baron, on finit l’histoire.'},
        {t:'cam', auto:true}
      ]; }},
    end2:{chal:'b15', steps:function(S){ var b=S.sx(S.en(0)), h=S.sx(b-S.side*110), px=S.sx(b-S.side*170), mid=(h+b)/2;
      return [
        S.hero({x:S.sx(b-S.side*165)}),
        S.baron(b),
        {t:'set', id:'baron', v:{dead:true}},
        {t:'prop', id:'cup', kind:'cup', x:b-S.side*46, y:S.gy(b-S.side*46)-10},
        {t:'caption', text:'Le bouclier est tombé. Le Baron aussi.', dur:1.8},
        {t:'move', id:'hero', x:h, dur:0.9},
        {t:'say', id:'hero', text:'C’est fini, Baron. Une question : pourquoi tout ça ?'},
        {t:'set', id:'baron', v:{dead:false}},
        {t:'cam', x:b, y:S.gy(b)-50, z:1.9, dur:0.7},
        {t:'say', id:'baron', text:'Dix ans. Dix ans de Coupe des Tanks… et vous ne m’avez JAMAIS invité.'},
        {t:'cam', x:mid, y:S.gy(mid)-50, z:1.7, dur:0.6},
        {t:'wait', dur:0.6},
        {t:'say', id:'hero', text:'…Ah.'},
        {t:'cast', id:'pix', type:'ranger', x:px, dir:S.side, paint:'#3ad17a', name:'PIXEL', from:'sky'},
        {t:'say', id:'pix', text:'Euh, chef ? J’ai retrouvé ça derrière la machine à gaufres.'},
        {t:'prop', id:'let', kind:'letter', x:px, y:S.gy(px)-34, front:true},
        {t:'pmove', id:'let', x:b-S.side*10, y:S.gy(b)-52, h:60, dur:1.1, spin:1}, {t:'set', id:'let', v:{on:'baron', rot:0}},
        {t:'say', id:'baron', text:'« Monsieur le Baron Boulon est cordialement invité… » Elle date de DIX ANS !'},
        {t:'say', id:'baron', text:'Je ne pleure pas. C’est de l’huile.'},
        {t:'set', id:'cup', v:{on:'hero'}},
        {t:'say', id:'hero', text:'L’année prochaine, tu t’inscris. Comme tout le monde.'},
        {t:'say', id:'baron', text:'Viens là que je te serre dans mes chenilles !'},
        {t:'move', id:'baron', x:h+S.side*42, dur:0.35, lin:true},
        {t:'boom', x:h, y:S.gy(h)-40, col:'#ffd23a', snd:'crate', n:30, shake:9, flash:0.3},
        {t:'pdel', id:'cup'},
        {t:'prop', id:'s1', kind:'shard', n:0, x:h, y:S.gy(h)-44}, {t:'prop', id:'s2', kind:'shard', n:3, x:h, y:S.gy(h)-44},
        {t:'pmove', id:'s1', x:h-S.side*34, y:S.gy(h-S.side*34)-8, h:30, dur:0.6, spin:1, par:true}, {t:'pmove', id:'s2', x:h+S.side*76, y:S.gy(h+S.side*76)-8, h:30, dur:0.7, spin:-1},
        {t:'wait', dur:0.8},
        {t:'say', id:'baron', text:'…Oups.'},
        {t:'say', id:'pix', text:'Il reste de la place dans la machine ?'},
        {t:'title', text:'FIN DU CHAPITRE 2', sub:'Merci d’avoir joué ! Il te reste des étoiles à décrocher ?', dur:3.4}
      ]; }},
    /* ----- chapitre 3 : L'Éclipse d'OXYDE ----- */
    c1:{steps:function(S){ var b=S.sx(S.x(150)), o=S.x(215), f=S.sx(S.x(430)), f2=S.sx(S.x(560));
      return [
        {t:'title', text:'L’ÉCLIPSE D’OXYDE', sub:'Chapitre 3 · Niveau 1 · Le Volcan'},
        S.hero(),
        {t:'caption', text:'Un an plus tard. La nouvelle Coupe des Tanks.', dur:1.8},
        S.baron(b, {from:'sky'}),
        {t:'say', id:'baron', text:'Je me suis INSCRIT ! Avec un formulaire ! J’ai même un dossard !'},
        {t:'say', id:'hero', text:'Je suis fier de toi, Baron. Tu n’as rien volé cette année ?'},
        {t:'say', id:'baron', text:'Rien ! Et je te présente mon nouvel ingénieur. Il a resserré TOUS mes boulons.'},
        S.oxy(o, {from:'tele'}),
        {t:'cam', x:o, y:S.gy(o)-70, z:1.9, dur:0.7},
        {t:'card', id:'oxy', text:'OXY', sub:'Ingénieur. Très poli. Un peu trop.', col:'#ff8a1e'},
        {t:'say', id:'oxy', text:'Enchanté. J’ai de… grands projets pour cette Coupe.'},
        {t:'cam', auto:true},
        {t:'say', id:'radio', name:'LE SPEAKER', text:'QUALIFICATIONS ! Première épreuve : LA PATATE CHAUDE !'},
        S.bot('f1', 'viper', f, {from:'sky', name:'BOT-1'}), S.bot('f2', 'bousier', f2, {from:'sky', name:'BOT-2'}),
        {t:'prop', id:'bo', kind:'bomb', on:'f1', n:3, front:true}, {t:'sfx', s:'siren'},
        {t:'say', id:'f1', text:'Pourquoi ça fait tic-tac ?'},
        {t:'pmove', id:'bo', x:S.P, y:S.gy(S.P)-50, h:110, dur:1.1}, {t:'set', id:'bo', v:{on:'hero', n:2}}, {t:'sfx', s:'bounce'},
        {t:'say', id:'hero', text:'Retour à l’envoyeur, alors.'}
      ]; }},
    c2:{steps:function(S){ var w=S.sx(S.x(300)), b=S.sx(S.x(110)), o=S.sx(S.x(430));
      return [
        {t:'title', text:'LA ROULETTE DU CHAOS', sub:'Chapitre 3 · Niveau 2 · Le Désert'},
        S.hero(), S.baron(b, {from:'sky'}),
        {t:'say', id:'baron', text:'J’ai gagné ma demi-finale ! Sans tricher ! C’est ÉPUISANT !'},
        {t:'prop', id:'wh', kind:'wheel', x:w, y:S.gy(w)-90, focus:true}, {t:'shake', amp:8}, {t:'sfx', s:'heavy'},
        {t:'say', id:'radio', name:'LE SPEAKER', text:'Pour la tienne, le public a voté : une règle DIFFÉRENTE à chaque tour !'},
        {t:'set', id:'wh', v:{spin2:true}}, {t:'sfx', s:'siren'}, {t:'wait', dur:1},
        {t:'say', id:'hero', text:'Gravité lunaire ? Météores ? Qui a eu cette idée ?!'},
        {t:'say', id:'baron', text:'…J’ai peut-être voté. Plusieurs fois.'},
        {t:'fx', k:'dark', v:0.8}, {t:'exit', id:'baron'}, {t:'pdel', id:'wh'},
        {t:'caption', text:'Pendant ce temps, dans les coulisses…', dur:1.6},
        {t:'prop', id:'ped', kind:'pedestal', x:o, y:S.gy(o)}, {t:'prop', id:'cup', kind:'cup', x:o, y:S.gy(o)-36},
        S.oxy(o-S.side*56, {fly:30, dir:S.side}),
        {t:'cam', x:o-S.side*24, y:S.gy(o)-46, z:1.9, dur:0.7},
        {t:'say', id:'oxy', text:'Quarante mille volts dans une simple coupe. Et ils la posent sur une ÉTAGÈRE.'},
        {t:'say', id:'oxy', text:'Encore un combat. Un seul gros combat… et elle sera pleine.'},
        {t:'fx', k:'dark', on:false}, {t:'exit', id:'oxy'}, {t:'cam', auto:true}
      ]; }},
    c3:{steps:function(S){ var b=S.sx(S.en(0)), m=480;
      return [
        {t:'title', text:'LA FINALE', sub:'Chapitre 3 · Niveau 3 · Le Colisée'},
        {t:'cam', x:m, y:200, z:1.1, dur:0.1}, {t:'wait', dur:0.7},
        {t:'say', id:'radio', name:'LE SPEAKER', text:'Mesdames, messieurs, boulons et boulonnes… LA FINALE DE LA COUPE DES TANKS !'},
        S.hero({from:'sky'}), S.baron(b, {from:'sky'}), {t:'cam', auto:true}, {t:'wait', dur:0.5},
        {t:'prop', id:'cup', kind:'cup', x:m, y:S.gy(m)-24, focus:true},
        {t:'say', id:'baron', text:'Écoute-les ! Ils crient MON nom ! Enfin… ils crient « bouh ». Mais ils crient !'},
        {t:'say', id:'hero', text:'Pas de triche, pas de renforts ?'},
        {t:'say', id:'baron', text:'Promis. Rien que toi, moi, et beaucoup trop de boulons.'},
        S.oxy(b+S.side*56, {from:'tele'}),
        {t:'cam', x:b+S.side*20, y:S.gy(b)-60, z:1.9, dur:0.6},
        {t:'say', id:'oxy', text:'Frappez fort, patron. Le plus fort possible. C’est… important pour le spectacle.'},
        {t:'exit', id:'oxy'}, {t:'sfx', s:'tele'}, {t:'cam', auto:true},
        {t:'jump', id:'baron', x:b, h:40, dur:0.6, par:true}, {t:'jump', id:'hero', x:S.P, h:40, dur:0.6},
        {t:'say', id:'baron', text:'Que le meilleur gagne. C’est moi. EN GARDE !'}
      ]; }},
    /* fin du niveau 3 : la trahison */
    r1:{chal:'c3', steps:function(S){ var h=S.sx(400), b=S.sx(560), m=480, d=S.sx(636), gy=S.gy(m);
      return [
        S.hero({x:h}), S.baron(b, {dir:-1}), {t:'set', id:'baron', v:{dead:true}},
        {t:'prop', id:'cup', kind:'cup', x:m, y:gy-150, focus:true},
        {t:'caption', text:'Le Baron est au tapis. Le Colisée explose de joie.', dur:1.6},
        {t:'pmove', id:'cup', x:m, y:gy-14, dur:1.2},
        {t:'set', id:'baron', v:{dead:false}},
        {t:'say', id:'baron', text:'Battu. À la loyale. C’est… bizarre. Je n’ai même pas envie de tout casser.'},
        {t:'say', id:'hero', text:'Tu t’es battu comme un champion, Baron. On la soulève ensemble ?'},
        {t:'move', id:'hero', x:m-46, dur:0.6, par:true}, {t:'move', id:'baron', x:m+46, dur:0.6}, {t:'face', id:'baron', dir:-1},
        S.oxy(m+20, {from:'tele', fly:150, dir:-1}), {t:'fx', k:'alarm'},
        {t:'say', id:'oxy', text:'Touchant. Vraiment. J’en ai presque les circuits humides.'},
        {t:'pmove', id:'cup', x:m+20, y:gy-120, dur:0.7}, {t:'set', id:'cup', v:{on:'oxy'}}, {t:'sfx', s:'zap'}, {t:'shake', amp:8},
        {t:'say', id:'baron', text:'Oxy ? Repose ça. C’est de la triche. J’ai ARRÊTÉ la triche.'},
        {t:'say', id:'oxy', text:'Deux idiots qui se tapent dessus toute une saison… et la Coupe qui boit toute l’énergie. MERCI, patron.'},
        {t:'fx', k:'dark', v:0.75}, {t:'sfx', s:'roar'}, {t:'shake', amp:14}, {t:'wait', dur:0.7},
        S.dragon('ox', 'oxyde', d, {from:'sky', dir:-1}), {t:'shake', amp:20}, {t:'boom', x:d, y:S.gy(d), col:'#c9a06a', n:40, shake:18, flash:0.4}, {t:'fx', k:'alarm', on:false}, {t:'fx', k:'dark', v:0.45},
        {t:'fly', id:'oxy', x:d, y:S.gy(d)-60, dur:0.7}, {t:'pdel', id:'cup'}, {t:'exit', id:'oxy'},
        {t:'boom', x:d, y:S.gy(d)-50, col:'#ff8a1e', n:60, shake:16, flash:0.9, snd:'mega'}, {t:'set', id:'ox', v:{glow:'rgba(255,150,50,0.5)'}},
        {t:'cam', x:d-40, y:S.gy(d)-50, z:1.8, dur:0.6},
        {t:'card', id:'ox', text:'OXYDE', sub:'Dragon mécanique. Et ça, c’était prévu depuis le début.', col:'#ff8a1e', dur:2.4},
        {t:'say', id:'baron', text:'C’est MOI qui ai dessiné ce dragon ! Il devait servir de MACHINE À GAUFRES !'},
        {t:'say', id:'ox', text:'Et tu m’as laissé les plans, les pièces et les clés. Tu n’es plus mon patron. Tu es ma première cible.'},
        {t:'cam', auto:true},
        {t:'shoot', id:'ox', tx:m+46, ty:gy-16, dur:0.5, h:20, r:9, col:'#ffb040', snd:'mega', bsnd:'mega', hit:'baron'}, {t:'shake', amp:18},
        {t:'fly', id:'baron', x:m-150, y:gy-60, dur:0.5, spin:-1, land:true}, {t:'set', id:'baron', v:{dead:true}},
        {t:'say', id:'hero', text:'BARON !'},
        {t:'say', id:'ox', text:'À ton tour, champion. Le premier prix, c’est un aller simple pour LA CASSE.'},
        {t:'prop', id:'be', kind:'beam', x:d-28, y:S.gy(d)-66, front:true, n:16}, {t:'set', id:'be', v:{dx:m-46-(d-28), dy:gy-16-(S.gy(d)-66)}}, {t:'sfx', s:'beam'}, {t:'shake', amp:22},
        {t:'boom', x:m-46, y:gy-16, col:'#ffd23a', n:60, flash:1.3, shake:20, snd:'mega'}, {t:'fly', id:'hero', x:-120, y:60, dur:0.9, spin:-2, par:true}, {t:'fly', id:'baron', x:-140, y:130, dur:0.9, spin:-2},
        {t:'pdel', id:'be'},
        {t:'blast', n:12, r:52, dur:1.5, col:'#ff8a1e', par:true}, {t:'fly', id:'ox', x:m, y:150, dur:1.4}, {t:'sfx', s:'roar'}, {t:'wait', dur:0.4},
        {t:'say', id:'ox', text:'LA COUPE EST À MOI. ET CE N’EST QUE LE DÉBUT.'},
        {t:'fx', k:'dark', v:1}, {t:'caption', text:'OXYDE a pris la Coupe. Et le chapitre ne fait que commencer…', dur:2}
      ]; }},
    c4:{steps:function(S){ var h=S.sx(200), b=S.sx(300);
      return [
        {t:'title', text:'LA BROYEUSE', sub:'Chapitre 3 · Niveau 4 · La Casse'},
        S.hero({x:h, from:'sky'}), S.baron(b, {from:'sky', dir:-1}),
        {t:'say', id:'baron', text:'Aïe. Trahi par mon propre ingénieur. C’est donc ÇA que ça fait ?'},
        {t:'say', id:'hero', text:'Oui, Baron. C’est ça que ça fait.'},
        {t:'say', id:'baron', text:'…Pardon pour les deux premiers chapitres.'},
        {t:'fx', k:'alarm'}, {t:'prop', id:'cr', kind:'crusher', x:-60, y:0, front:true}, {t:'sfx', s:'crush'}, {t:'shake', amp:12},
        {t:'pmove', id:'cr', x:70, y:0, dur:1.6, lin:true}, {t:'sfx', s:'crush'},
        {t:'say', id:'radio', name:'OXYDE (haut-parleur)', text:'Bienvenue à la Casse. Mur du fond : vingt tonnes, trois cents dents, zéro pitié.'},
        {t:'fx', k:'alarm', on:false},
        {t:'say', id:'hero', text:'Son moteur rouge… Un obus dedans et il cale !'},
        {t:'say', id:'baron', text:'COURS ! Moi je passe par-dessous ! …Je passe pas. JE PASSE PAR-DESSUS !'},
        {t:'fly', id:'baron', x:1040, y:-60, dur:1, spin:1}
      ]; }},
    c5:{steps:function(S){ var gr=688, h=S.sx(S.P), b=S.sx(h+S.side*90);
      return [
        {t:'title', text:'L’AIMANT', sub:'Chapitre 3 · Niveau 5 · La Casse'},
        S.hero(), S.baron(b, {from:'sky', dir:-S.side}),
        {t:'say', id:'baron', text:'La sortie est juste derrière cette grue. Rien de plus simple !'},
        S.bot('gr', 'ranger', gr, {paint:'#d8a020', acc:'cap', name:'LE GRUTIER', dir:-1, ry:0}),
        {t:'prop', id:'mg', kind:'magnet', x:480, y:176, n:240},
        {t:'cam', x:600, y:150, z:1.5, dur:0.8},
        {t:'say', id:'gr', text:'OXYDE paie double pour les tanks entiers. Triple pour les Barons.'},
        {t:'set', id:'mg', v:{lit:true, pull:true}}, {t:'sfx', s:'magnet'}, {t:'cam', auto:true}, {t:'shake', amp:8},
        {t:'fly', id:'baron', x:480, y:222, dur:1.1, spin:1},
        {t:'say', id:'baron', text:'JE SUIS COLLÉ ! POURQUOI SUIS-JE EN MÉTAL ?!'},
        {t:'set', id:'mg', v:{lit:false, pull:false}}, {t:'fly', id:'baron', x:480, y:620, dur:0.8, lin:true}, {t:'sfx', s:'crush'}, {t:'shake', amp:12},
        {t:'caption', text:'CLONG. (Il va bien. Il est juste plus carré.)', dur:1.8},
        {t:'say', id:'hero', text:'Un tour sur deux, donc. Avec une bonne carapace, je reste au sol.'}
      ]; }},
    c6:{steps:function(S){ var h=S.sx(196), ox=480;
      return [
        {t:'title', text:'OXYDE', sub:'Chapitre 3 · Niveau 6 · Le Haut fourneau'},
        {t:'fx', k:'dark', v:0.6}, {t:'cam', x:480, y:180, z:1.05, dur:0.1}, {t:'wait', dur:1},
        S.hero({x:h}),
        {t:'cam', auto:true}, {t:'wait', dur:0.5},
        {t:'say', id:'hero', text:'Une cathédrale. Il s’est construit une CATHÉDRALE.'},
        {t:'sfx', s:'roar'}, {t:'shake', amp:14}, S.dragon('ox', 'oxyde', ox, {from:'sky', dir:-1}), {t:'shake', amp:18}, {t:'fx', k:'dark', on:false},
        {t:'prop', id:'cup', kind:'cup', x:ox, y:S.gy(ox)-150, focus:true},
        {t:'cam', x:ox, y:S.gy(ox)-80, z:1.7, dur:0.7},
        {t:'say', id:'ox', text:'Tu as survécu à la Casse. Bien. Il me manquait un trophée au-dessus de la cheminée.'},
        {t:'say', id:'ox', text:'Mon armure arrête tout. Mes missiles couvrent tout. Et sous tes roues : mille cinq cents degrés.'},
        {t:'prop', id:'s1', kind:'switch', x:36, y:92, n:0}, {t:'prop', id:'s2', kind:'switch', x:924, y:92, n:1}, {t:'prop', id:'s3', kind:'switch', x:926, y:404, n:2},
        {t:'cam', x:480, y:270, z:0.88, dur:0.8}, {t:'sfx', s:'crate'},
        {t:'say', id:'radio', name:'LE BARON (radio)', text:'J’ai dessiné cette armure ! TROIS interrupteurs, dans les coins ! Touche-les tous et elle s’ouvre !'},
        {t:'say', id:'ox', text:'…Il parle encore, lui ?'},
        {t:'cam', auto:true},
        {t:'say', id:'radio', name:'LE BARON (radio)', text:'Et quand il prévient qu’il va frapper… BOUGE !'}
      ]; }},
    /* fin du niveau 6 : la chute dans le métal, le retour à la maison */
    r2:{chal:'c6', steps:function(S){ var ox=480, h=S.sx(250);
      return [
        S.hero({x:h}), S.dragon('ox', 'oxyde', ox, {dir:-1}),
        {t:'set', id:'ox', v:{hurt:0.8}}, {t:'fx', k:'alarm'},
        {t:'boom', x:ox-20, y:S.gy(ox)-40, n:40, shake:12}, {t:'wait', dur:0.4}, {t:'boom', x:ox+24, y:S.gy(ox)-20, n:40, shake:12}, {t:'wait', dur:0.4},
        {t:'say', id:'ox', text:'Impossible… J’ai recalculé chaque boulon… CHAQUE BOULON !'},
        {t:'cam', x:480, y:330, z:1.35, dur:0.6},
        {t:'blast', x:480, w:260, y:400, n:14, r:58, dur:1.3, col:'#ffb040', par:true}, {t:'jump', id:'ox', x:ox, y:300, h:40, dur:1.2, stay:true},
        {t:'set', id:'hero', v:{aimUp:0.5}},
        {t:'fly', id:'ox', x:ox, y:462, dur:1.1, lin:true}, {t:'boom', x:ox, y:486, col:'#ffb040', n:70, shake:20, flash:0.7, snd:'lava'},
        {t:'say', id:'ox', text:'CE N’EST… PAS… FINI…'},
        {t:'fly', id:'ox', x:ox, y:530, dur:1.6, lin:true}, {t:'exit', id:'ox'}, {t:'boom', x:ox, y:490, col:'#ff8a1e', n:40, shake:6, flash:0, snd:'lava'},
        {t:'fx', k:'alarm', on:false}, {t:'prop', id:'cup', kind:'cup', x:ox, y:470, focus:true}, {t:'pmove', id:'cup', x:h, y:S.gy(h)-52, h:150, dur:1.3, spin:1}, {t:'set', id:'cup', v:{on:'hero', rot:0}}, {t:'sfx', s:'crate'},
        {t:'cam', auto:true}, {t:'wait', dur:0.6},
        {t:'say', id:'hero', text:'Et voilà. Un bain à mille cinq cents degrés, ça détend.'},
        S.baron(h+70, {from:'sky', dir:-1}),
        {t:'say', id:'baron', text:'On rentre à la maison ? J’ai une VRAIE machine à gaufres.'},
        {t:'fly', id:'hero', x:-100, y:120, dur:1, par:true}, {t:'fly', id:'baron', x:-100, y:180, dur:1.1}, {t:'pdel', id:'cup'},
        {t:'fx', k:'dark', v:0.5}, {t:'cam', x:480, y:420, z:1.5, dur:1.4}, {t:'caption', text:'Le métal se referme. Tout est calme.', dur:1.8},
        {t:'fx', k:'dark', v:0.9}, {t:'cam', x:480, y:440, z:1.9, dur:1.4},
        {t:'boom', x:470, y:488, col:'#c010c8', n:10, shake:3, flash:0, snd:'lava'}, {t:'wait', dur:0.6}, {t:'boom', x:492, y:488, col:'#ff4df2', n:16, shake:5, flash:0, snd:'lava'}, {t:'wait', dur:0.5},
        {t:'caption', text:'Trop calme.', dur:1.4}
      ]; }},
    /* niveau 7 : il est revenu, et il casse tous les terrains */
    c7:{map:'forge', seed:4606, steps:function(S){ var h=200, X=480;
      return [
        {t:'title', text:'OXYDE-Ω', sub:'Chapitre 3 · Niveau 7 · Destination finale'},
        {t:'fx', k:'dark', v:0.85}, S.hero({x:h}),
        {t:'cam', x:480, y:400, z:1.5, dur:0.1}, {t:'boom', x:470, y:488, col:'#c010c8', n:20, shake:5, flash:0, snd:'lava'},
        {t:'say', id:'hero', text:'Le métal bouillonne encore. J’étais pourtant sûr de…'},
        {t:'prop', id:'ey', kind:'rift', x:X, y:300, n:0.05, front:true}, {t:'fn', f:function(c){ c.tasks.push({dur:0.9, t:0, step:{t:'fn'}, upd:function(k){ if(c.props.ey) c.props.ey.n=0.05+ease(k); }}); }}, {t:'sfx', s:'roar'}, {t:'wait', dur:1.5},
        {t:'pdel', id:'ey'}, {t:'blast', x:480, w:240, y:410, n:8, r:54, dur:0.6, col:'#ff4df2'},
        S.dragon('ox', 'omega', X, {free:true, y:600, dir:-1}), {t:'set', id:'ox', v:{glow:'rgba(255,77,242,0.55)'}},
        {t:'cam', x:X-30, y:300, z:1.35, dur:1.3, par:true}, {t:'fly', id:'ox', x:X, y:300, dur:1.3}, {t:'boom', x:X, y:470, col:'#ff4df2', n:80, shake:24, flash:1.1, snd:'mega'}, {t:'sfx', s:'roar'}, {t:'fx', k:'dark', on:false},
        {t:'card', id:'ox', text:'OXYDE-Ω', sub:'Trois têtes. Aucune ne pardonne.', col:'#ff4df2', dur:2.4},
        {t:'say', id:'ox', text:'Rien ne meurt dans le métal en fusion. On y est… REFONDU.'},
        {t:'say', id:'hero', text:'D’accord. Mais on est chez les gens, là, il y a plein de terrains autour…'},
        {t:'say', id:'ox', text:'QUELS terrains ?'},
        {t:'set', id:'ox', v:{y:210, free:true}}, {t:'set', id:'hero', v:{free:false}},
        {t:'stage', map:'shibuya', seed:77, lo:true, x:{hero:200, ox:640}, cam:[480,270,1]}, {t:'sfx', s:'beam'}, {t:'caption', text:'SHIBUYA', dur:0.1, keep:true, par:true}, {t:'blast', n:13, r:78, dur:1.1, col:'#ff4df2'},
        {t:'stage', map:'desert', seed:77, lo:true, x:{hero:200, ox:300}, cam:[480,270,1]}, {t:'sfx', s:'roar'}, {t:'caption', text:'LE DÉSERT', dur:0.1, keep:true, par:true}, {t:'blast', n:13, r:78, dur:1, col:'#ff4df2'},
        {t:'stage', map:'ice', seed:77, lo:true, x:{hero:200, ox:700}, cam:[480,270,1]}, {t:'sfx', s:'beam'}, {t:'caption', text:'LA BANQUISE', dur:0.1, keep:true, par:true}, {t:'blast', n:13, r:78, dur:0.9, col:'#ff4df2'},
        {t:'stage', map:'stadium', seed:4303, lo:true, x:{hero:200, ox:480}, cam:[480,270,1]}, {t:'sfx', s:'roar'}, {t:'caption', text:'LE COLISÉE. MÊME LE COLISÉE.', dur:0.1, keep:true, par:true}, {t:'blast', n:15, r:84, dur:1, col:'#ff4df2'},
        {t:'fn', f:function(c){ c.caption=null; }},
        {t:'stage', map:'final', seed:4707, flash:1.8, x:{ox:640, hero:236}, cam:[480,270,1]}, {t:'set', id:'hero', v:{free:true, y:-60}}, {t:'fx', k:'dark', v:0.5}, {t:'sfx', s:'quake'}, {t:'wait', dur:1.4},
        {t:'drop', id:'hero', x:236}, {t:'fx', k:'dark', on:false},
        {t:'fly', id:'ox', x:756, y:324, dur:0.8, land:true}, {t:'set', id:'ox', v:{free:false}}, {t:'shake', amp:18}, {t:'face', id:'ox', dir:-1}, {t:'cam', auto:true},
        {t:'say', id:'ox', text:'Plus de villes. Plus de murs. Plus d’abri. Il ne reste que toi, moi… et ce caillou.'},
        {t:'say', id:'radio', name:'???', text:'Et MOI.'},
        S.baron(340, {from:'sky', dir:1}), {t:'shake', amp:16}, {t:'card', id:'baron', text:'LE BARON', sub:'De ton côté. Oui, vraiment.', col:'#ff5a4a', dur:2},
        {t:'say', id:'ox', text:'Deux contre un ? Ce n’est pas loyal.'},
        {t:'say', id:'baron', text:'Article 12 : « contre un dragon, on a le droit ». J’ai ENFIN lu le règlement.'},
        {t:'say', id:'baron', text:'Quand ses trois têtes brillent, viens sous mon dôme. Et quand son cœur s’ouvre… VIDE TON CHARGEUR.'},
        {t:'say', id:'hero', text:'Et s’il s’envole ?'}, {t:'say', id:'baron', text:'Là, oublie mon dôme. COURS.'},
        {t:'say', id:'hero', text:'Champions ensemble ?'}, {t:'say', id:'baron', text:'Champions ensemble.'}
      ]; }},
    end3:{chal:'c7', steps:function(S){ var h=300, b=400, ox=700;
      return [
        S.hero({x:h}), S.baron(b, {dir:1}), S.dragon('ox', 'omega', ox, {dir:-1}), {t:'set', id:'ox', v:{armor:1.4, hurt:1}},
        {t:'say', id:'ox', text:'Mes trois têtes… sont d’accord… sur un point : AÏE.'},
        {t:'boom', x:ox-30, y:S.gy(ox)-50, col:'#ff4df2', n:40, shake:12}, {t:'wait', dur:0.4}, {t:'boom', x:ox+30, y:S.gy(ox)-30, col:'#7df0ff', n:40, shake:14}, {t:'wait', dur:0.3},
        {t:'say', id:'baron', text:'À TROIS ! Un… deux…'},
        {t:'shoot', id:'hero', tx:ox-10, ty:S.gy(ox)-34, dur:0.6, h:70, r:7, col:'#FFE600', snd:'mega', bsnd:'mega', hit:'ox', par:true}, {t:'shoot', id:'baron', tx:ox+6, ty:S.gy(ox)-30, dur:0.6, h:60, r:8, col:'#ff5a4a', snd:'mega', bsnd:'mega', hit:'ox'},
        {t:'fly', id:'ox', x:480, y:150, dur:1, spin:2}, {t:'boom', x:480, y:160, col:'#ff4df2', n:90, shake:26, flash:1.8, snd:'mega'}, {t:'boom', x:480, y:160, col:'#fff', n:60, shake:26, flash:1.8, snd:'thunder'}, {t:'exit', id:'ox'},
        {t:'wait', dur:0.8}, {t:'caption', text:'L’éclipse se termine. Le soleil revient, et les terrains avec lui.', dur:2},
        {t:'stage', map:'stadium', seed:4303, flash:1.6, x:{hero:444, baron:520}}, {t:'cam', auto:true},
        {t:'prop', id:'cup', kind:'cup', x:481, y:S.gy(481)-80, front:true, focus:true}, {t:'fn', f:function(c){ c.props.cup.y=cineGround(c.st, 481, 0)-104; }}, {t:'face', id:'baron', dir:-1},
        {t:'say', id:'radio', name:'LE SPEAKER', text:'Pour la première fois de l’histoire : DEUX champions EX ÆQUO !'},
        {t:'cast', id:'pix', type:'ranger', x:392, dir:1, paint:'#3ad17a', name:'PIXEL', from:'sky'},
        {t:'say', id:'pix', text:'Chef ! J’ai fini de recoller Shibuya. Il me reste des pièces. C’est grave ?'},
        {t:'say', id:'baron', text:'Tu sais quoi ? Garde la Coupe chez toi. Je viendrai la voir. En sonnant à la porte.'},
        {t:'say', id:'hero', text:'Il y aura des gaufres.'},
        {t:'jump', id:'baron', x:520, h:60, dur:0.6, par:true}, {t:'jump', id:'pix', x:392, h:50, dur:0.6, par:true}, {t:'jump', id:'hero', x:444, h:70, dur:0.7}, {t:'boom', x:481, y:200, col:'#FFE600', n:60, shake:6, flash:0.4, snd:'crate'},
        {t:'fx', k:'dark', v:0.9}, {t:'caption', text:'Bien plus tard, au fond du vide…', dur:1.4},
        {t:'exit', id:'hero'}, {t:'exit', id:'pix'}, {t:'exit', id:'baron'}, {t:'pdel', id:'cup'}, {t:'stage', map:'final', seed:4707, flash:0}, {t:'fx', k:'dark', v:0.7},
        {t:'cast', id:'oxy', type:'drone', x:481, dir:1, paint:'#ff8a1e', name:'OXY', scale:1.5, from:'tele', fly:20}, {t:'cam', x:481, y:S.gy(481)-30, z:1.9, dur:0.6},
        {t:'say', id:'oxy', text:'…Je vais peut-être faire des gaufres, finalement.'},
        {t:'title', text:'FIN DU CHAPITRE 3', sub:'Merci d’avoir joué ! Tu as battu le plus gros boss du jeu.', dur:3.6}
      ]; }}
  };
  /* bouton « Revoir l'histoire » : toutes les scènes déjà vues, à la suite */
  $('botsCineReplay').addEventListener('click', function(){
    sfxValidate();
    var seen=CINE_ORDER.filter(function(k){ return (prog.cine||{})[k]; });
    if(!seen.length) return;
    playCine(seen[0], null, seen.slice(1));
  });
  $('botsChalRetryBtn').addEventListener('click',function(){ sfxValidate(); if(bs.chal) startChallenge(bs.chal.id); });
  $('botsChalNextBtn').addEventListener('click',function(){
    var i=CHALLENGES.indexOf(bs.chal); sfxValidate(); if(CHALLENGES[i+1]) startChallenge(CHALLENGES[i+1].id);
  });
  $('botsChalBackBtn').addEventListener('click',function(){ sfxToggle(); cleanupOnline(); renderChallenges(); gotoScreen('online'); });
  /* fin de combat en ligne : l'hôte remet la salle au lobby… */
  function hostBackToLobby(){
    clearTimeout(bs.nextTimer); clearTimeout(bs.turnTimer);
    bs.phase='lobby'; bs.match=null; bs.lastEnd=null; bs.actions={};
    /* les joueurs partis pendant le combat libèrent leur place */
    for(var s=1;s<bs.players.length;s++){ if(bs.players[s] && !isConnected(s)){ bs.players[s]=null; bs.clientIds[s]=null; } }
    seatWatchers();
    if((bs.bots||0)>maxBots()) bs.bots=maxBots();
    hostBroadcastLobby();
  }
  $('botsRematchBtn').addEventListener('click',function(){
    if(botsNetRole!=='host') return;
    sfxToggle(); hostBackToLobby(); gotoScreen('lobby');
  });
  /* … ou relance tout de suite un combat avec les mêmes réglages */
  $('botsReplayBtn').addEventListener('click',function(){
    if(botsNetRole!=='host') return;
    sfxValidate(); hostBackToLobby();
    var pb=lobbyProblem();
    if(pb){ gotoScreen('lobby'); $('botsLobbyStatus').textContent='⚠️ '+pb; return; }
    hostStartMatch();
  });
  /* mode et temps par tour, modifiables par l'hôte dans le lobby */
  Array.prototype.forEach.call($('botsLobbyModeToggle').querySelectorAll('button'), function(b){
    b.addEventListener('click', function(){
      var m=b.getAttribute('data-mode');
      if(botsNetRole!=='host' || bs.phase!=='lobby' || !MODE_CAP[m] || m===bs.mode) return;
      bs.mode=m; botsSelectedMode=m;
      /* trop de joueurs pour ce mode : les derniers arrivés regardent */
      var act=activeSeats();
      for(var i=act.length-1;i>=0 && act.length>MODE_CAP[m];i--){ if(act[i]!==0){ bs.players[act[i]].watch=true; act.splice(i,1); } }
      seatWatchers();
      if((bs.bots||0)>maxBots()) bs.bots=maxBots();
      sfxToggle(); hostBroadcastLobby(); renderLobby();
    });
  });
  Array.prototype.forEach.call($('botsLobbyTimerToggle').querySelectorAll('button'), function(b){
    b.addEventListener('click', function(){
      if(botsNetRole!=='host' || bs.phase!=='lobby') return;
      bs.timer=parseInt(b.getAttribute('data-timer'),10)||30; botsSelectedTimer=bs.timer;
      sfxToggle(); hostBroadcastLobby(); renderLobby();
    });
  });

  /* ===================== MESSAGES ===================== */
  function handleMsg(msg){
    if(!msg || !msg.type) return;
    switch(msg.type){
      case 'room_full': botsSetNetStatus('error', msg.reason||'SALLE COMPLÈTE'); break;
      case 'seat_assigned':
        botsMySeat=msg.seat; botsRoomCode=net.code;
        bs.mode=msg.mode; bs.timer=msg.timer;
        $('botsCodeDisplay').textContent=botsRoomCode;
        gotoScreen('lobby');
        break;
      case 'lobby_update':
        bs.players=msg.players.slice(); bs.connected=msg.connected.slice();
        bs.mode=msg.mode; bs.timer=msg.timer; bs.map=msg.map||'random'; bs.bots=msg.bots||0; bs.events=msg.events||'on';
        var wasPhase=bs.phase;
        bs.phase=msg.phase;
        renderLobby();
        renderRoster();
        if(msg.phase==='lobby' && wasPhase!=='lobby') gotoScreen('lobby');
        break;
      case 'match_start':
        endRewatch(); lastTurn=null; clearFx(); view.tfx={};
        view.wave=0;
        view.grid=gridDecode(msg.grid); view.tanks=msg.tanks; view.waterY=msg.waterY; view.mode=msg.mode; view.fogOn = msg.mode==='traque' || !!(msg.chal && msg.chal.fog);
        view.projs=[]; view.particles=[]; view.texts=[]; view.replay=null; view.turn=0; view.wind=0; view.crates=[]; view.mines=msg.mines||[]; view.holes=[]; view.strike=null; view.tevent=null; view.hill=msg.hill||null; view.koth={}; view.chal=null; view.goals=msg.goals||null; view.x3={};
        view.mevent=msg.mevent||null; view.pads=msg.pads||[]; view.builds=[]; view.phase='intro'; resetFog();
        setupMapVisuals(msg); view.music=msg.chal ? (chalById(msg.chal.id)||{}).music||null : null;
        gotoScreen('battle'); toggleStamps(false); $('botsTauntBtn').hidden=!myTank();
        renderActionBar(); setTurnStatus('Le combat va commencer…');
        showIntro(msg);
        break;
      case 'sync':
        view.grid=gridDecode(msg.grid); view.tanks=msg.tanks; view.waterY=msg.waterY; view.mode=msg.mode; view.fogOn = msg.mode==='traque' || !!(msg.chal && msg.chal.fog);
        view.turn=msg.turn; view.replay=null; view.projs=[];
        view.wind=msg.wind||0; view.crates=msg.crates||[]; view.mines=msg.mines||[]; view.strike=msg.strike||null; view.hill=msg.hill||null; view.koth=msg.koth||{}; view.pads=msg.pads||[]; view.builds=msg.builds||[]; if(!view.fog) resetFog();
        setupMapVisuals(msg); toggleStamps(false); $('botsTauntBtn').hidden=!myTank();
        lockedSeats=msg.locked||[]; view.music=null;
        gotoScreen('battle');
        view.tevent=msg.tevent||null; view.mevent=msg.mevent||null;
        if(msg.phase==='aiming') beginAiming(msg.msLeft, !!msg.myLocked);
        else if(msg.phase==='intro'){ view.phase='intro'; setTurnStatus('Le combat va commencer…'); }
        else { view.phase='resolving'; setTurnStatus('Résolution du tour en cours...'); }
        break;
      case 'turn_start':
        endRewatch();
        flushReplay();
        hideIntro();
        view.tevent=msg.tevent||null; view.mevent=msg.mevent||view.mevent||null;
        if(view.tevent){ var tev=TURN_EVENTS[view.tevent.k]; if(tev){ addText(W/2, H/3+80, tev.ico+' '+tev.name+' !', '#ffb020'); view.texts[view.texts.length-1].big=true; bSnd(view.tevent.k==='thunder'?'thunder':'siren'); } }
        view.tanks=keepVisual(msg.tanks); view.waterY=msg.waterY; view.turn=msg.turn;
        if(Math.abs(msg.wind||0)>=1.1 && Math.abs(view.wind||0)<1.1){ addText(W/2, H/3+40, '🌪️ TEMPÊTE !', '#ff5a4a'); view.texts[view.texts.length-1].big=true; }
        view.strike=msg.strike||null; view.wind=msg.wind||0; view.crates=msg.crates||[]; view.mines=msg.mines||view.mines||[]; view.holes=[]; view.hill=msg.hill||view.hill||null; view.koth=msg.koth||{}; view.chal=msg.chal||null; view.goals=msg.goals||null;
        if(view.chal && msg.turn===1){ addText(W/2, H/3, '🎯 '+view.chal.name.toUpperCase(), '#FFE600'); view.texts[view.texts.length-1].big=true; }
        if(view.chal && view.chal.note){ addText(W/2, H/3+(msg.turn===1?50:0), view.chal.note, '#FFE600', 34); view.texts[view.texts.length-1].life=2.2; bSnd('siren'); }
        view.x3={};
        if(view.goals && view.goals.cata) bSnd(/^(omega|ult|ultgo)$/.test(view.goals.cata.k) ? 'roar' : view.chal && view.chal.note ? 'roar' : 'siren');
        renderRoster();
        if(view.crates.some(function(c){ return c.fresh; })){ addText(W/2, H/4, '📦 UNE CAISSE TOMBE DU CIEL !', '#FFE600'); bSnd('crate'); }
        if(view.strike){ addText(view.strike.x, 70, '⚠ FRAPPE AÉRIENNE ⚠', '#FF3344'); view.texts[view.texts.length-1].big=true; bSnd('siren'); }
        lockedSeats=msg.locked||[];
        if(msg.wave && msg.wave!==view.wave){
          view.wave=msg.wave;
          addText(W/2, H/3, '⚠ VAGUE '+msg.wave+' ⚠', '#FFE600');
          view.texts[view.texts.length-1].big=true;
        }
        view.say={};
        beginAiming(msg.ms, false);
        CG.yourTurn();
        break;
      case 'locked':
        lockedSeats=msg.seats; renderRoster(); renderTurnStatus();
        break;
      case 'ai_say':
        view.say=view.say||{}; view.say[msg.seat]={text:msg.text};
        break;
      case 'stamp':
        if(msg.seat!==botsMySeat && stampsOff) break;
        if(!stampOf(msg.k) || !findViewTank(msg.seat)) break;
        view.stamps=view.stamps||{}; view.stamps[msg.seat]={k:msg.k, t0:performance.now()}; bFx('stamp');
        break;
      case 'turn_result': endRewatch(); startReplay(msg); break;
      case 'match_end': endRewatch(); flushReplay(); showEnd(msg); break;
      case 'room_closed':
        net.close();
        showLostModal("L'hôte a fermé la salle.");
        break;
    }
  }

  /* ===================== LOBBY (affichage) ===================== */
  function gotoScreen(name){
    var all=document.querySelectorAll('.bots-screen');
    for(var i=0;i<all.length;i++) all[i].classList.remove('active');
    $('bots-screen-'+name).classList.add('active');
    if(name!=='battle') $('botsTurnBadge').style.display='none';
    window.scrollTo({top:0,behavior:'auto'});
  }
  function playerColor(seat, team){
    if(/^(ffa|koth|traque)$/.test(bs.mode) || /^(ffa|koth|traque)$/.test(view.mode)){
      var idx=0;
      for(var s=0;s<seat;s++) if(bs.players[s]) idx++;
      return FFA_COLORS[idx%FFA_COLORS.length];
    }
    return TEAM_COLORS[team||0];
  }
  /* ----- écrans de sélection (tank, arme, carte) -----
     En haut, une grande fiche (image + infos) ; dessous, la grille de tuiles. La fiche montre le
     choix en cours, ou la tuile survolée (souris, clavier) sans la choisir. Toutes les fiches sont
     empilées dans la même case : sa hauteur ne change jamais, les tuiles ne bougent pas sous le doigt. */
  var peek={tank:null, weapon:null, map:null, ko:null};
  function sheetEl(kind, part){ return $('bots'+kind.charAt(0).toUpperCase()+kind.slice(1)+part); }   /* botsTankInfos, botsMapGrid… */
  function pickTile(kind, key, cls, html, label, pick){
    var b=document.createElement('button'); b.type='button';
    b.className='bots-tile '+cls; b.setAttribute('data-'+kind, key); b.setAttribute('aria-label', label);
    b.innerHTML='<span class="bots-tile-in">'+html+'</span>';
    var show={tank:showTankSheet, weapon:showWeaponSheet, map:showMapSheet, ko:showKoSheet}[kind];
    function look(k){ if(peek[kind]!==k){ peek[kind]=k; show(); } }
    b.addEventListener('click', function(){ pick(key); });
    b.addEventListener('pointerenter', function(e){ if(e.pointerType==='mouse') look(key); });
    b.addEventListener('pointerleave', function(e){ if(e.pointerType==='mouse') look(null); });
    b.addEventListener('focus', function(){ if(b.matches(':focus-visible')) look(key); });
    b.addEventListener('blur', function(){ look(null); });
    return b;
  }
  function sheetStat(label, v, n, cls){
    v=Math.round(clamp(v,0,1)*100);
    return '<div class="bots-stat'+(cls ? ' '+cls : '')+'"><span>'+label+(n ? ' <b>'+n+'</b>' : '')+'</span><div class="bots-stat-bar" role="img" aria-label="'+label+' : '+v+' %"><i style="width:'+v+'%"></i></div></div>';
  }
  /* affiche la fiche voulue ; renvoie true si elle vient de changer */
  function showSheet(kind, key, chosen, tag){
    var box=sheetEl(kind,'Infos'), was=box.getAttribute('data-on');
    Array.prototype.forEach.call(box.children, function(el){ el.classList.toggle('on', el.getAttribute('data-key')===key); });
    box.setAttribute('data-on', key);
    var t=sheetEl(kind,'Tag');
    t.firstChild.textContent = key===chosen ? tag : 'Aperçu';
    t.classList.toggle('peek', key!==chosen);
    Array.prototype.forEach.call(sheetEl(kind,'Grid').children, function(b){
      var k=b.getAttribute('data-'+kind);
      b.classList.toggle('selected', k===chosen); b.classList.toggle('peek', k===key && key!==chosen);
      b.setAttribute('aria-pressed', k===chosen ? 'true' : 'false');
    });
    return was!==key;
  }

  function myPaint(){ var me=bs.players[botsMySeat]; return (me && bs.mode==='2v2') ? TEAM_COLORS[me.team||0] : mySkin.paint; }
  function renderTankCards(){
    var grid=$('botsTankGrid');
    if(grid.childElementCount!==TANK_ORDER.length){
      grid.innerHTML=''; $('botsTankInfos').innerHTML='';
      TANK_ORDER.forEach(function(key){
        var s=TANKS[key], info=document.createElement('div');
        info.className='bots-sheet-info'; info.setAttribute('data-key', key);
        info.innerHTML='<h4>'+s.name+' <small>'+s.role+'</small></h4>'+
          '<div class="bots-stats">'+sheetStat('PV', s.stats.hp, s.hp)+sheetStat('Mobilité', s.stats.speed)+sheetStat('Puissance', s.stats.power)+'</div>'+
          skill(s.atk)+skill(s.surv);
        $('botsTankInfos').appendChild(info);
        grid.appendChild(pickTile('tank', key, 'bots-tank-card', '<canvas width="200" height="124"></canvas><b>'+s.name+'</b>', s.name+', '+s.role, function(k){
          sfxToggle();
          if(botsNetRole==='host'){ bs.players[0].tank=k; hostBroadcastLobby(); }
          else net.send({type:'pick_tank', tank:k});
        }));
      });
    }
    var tall=mySkin.acc!=='none', sig=myPaint()+'|'+mySkin.acc;
    if(grid.getAttribute('data-sig')!==sig){
      grid.setAttribute('data-sig', sig);
      Array.prototype.forEach.call(grid.children, function(b){
        var cv=b.querySelector('canvas');
        cv.getContext('2d').clearRect(0,0,cv.width,cv.height);
        /* un accessoire dépasse au-dessus du tank : on recule un peu */
        drawSticker(cv, b.getAttribute('data-tank'), {x:92, y:tall ? 87 : 80, k:tall ? 2.4 : 2.95, ink:2, rim:2, aim:Math.PI/6});
      });
    }
    showTankSheet();
    function skill(a){
      return '<div class="bots-skill"><span class="ico">'+a.ico+'</span><div><div class="bots-skill-head"><b>'+a.name+'</b> <small class="dmg">'+DMG_TXT[a.key]+'</small> <small>recharge '+a.cd+' tour'+(a.cd>1?'s':'')+'</small></div><p>'+(SHORT_DESC[a.key]||a.desc)+'</p></div></div>';
    }
  }
  function showTankSheet(){
    var me=bs.players[botsMySeat], mine=me ? me.tank : 'ranger', key=peek.tank||mine;
    if(showSheet('tank', key, mine, 'Ton tank')) tankStage.t0=performance.now();
    tankStage.type=key; tankStage.draw();
  }
  /* Tank découpé façon autocollant : on le dessine à part, puis on étale sa silhouette tout
     autour (liseré blanc, puis trait noir) avant de le poser dessus. o : x, y, k (échelle), aim,
     ink et rim (épaisseur du trait et du liseré), en pixels du canvas. */
  var stickA=document.createElement('canvas'), stickB=document.createElement('canvas');
  function drawSticker(cv, type, o){ stick(cv.getContext('2d'), {type:type, aim:o.aim, acc:mySkin.acc}, myPaint(), o); }
  function stick(c, t, col, o){
    var s=TANKS[t.type], z=Math.max(1, s.w/34), w=Math.ceil(64*z*o.k), h=Math.ceil(56*z*o.k), ox=w/2, oy=h*0.66;
    [stickA, stickB].forEach(function(q){ if(q.width!==w || q.height!==h){ q.width=w; q.height=h; } });
    var a=stickA.getContext('2d'), b=stickB.getContext('2d');
    a.clearRect(0,0,w,h);
    drawTank(a, {type:t.type, x:ox, y:oy, aim:t.aim, alive:true, acc:t.acc, boss:t.boss, flat:true}, col, o.k);
    function ring(col, r){
      if(!r) return;
      b.globalCompositeOperation='source-over'; b.clearRect(0,0,w,h); b.drawImage(stickA,0,0);
      b.globalCompositeOperation='source-in'; b.fillStyle=col; b.fillRect(0,0,w,h);
      for(var i=0;i<10;i++) c.drawImage(stickB, o.x-ox+Math.cos(i*Math.PI/5)*r, o.y-oy+Math.sin(i*Math.PI/5)*r);
    }
    ring('#fff', o.rim && o.ink+o.rim); ring('#000', o.ink);
    c.drawImage(stickA, o.x-ox, o.y-oy);
  }
  /* image animée d'une fiche : redessinée seulement tant qu'on la voit à l'écran (une seule fois si
     l'appareil demande moins d'animations). paint(canvas, largeur, hauteur, densité, maintenant) */
  var calm=window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : {matches:false};
  function liveStage(id, every, paint){
    var cv=$(id), raf=0, last=0, st={seen:false, draw:function(){ frame(performance.now()); }};
    function frame(now){
      var r=cv.getBoundingClientRect(), d=Math.min(2, window.devicePixelRatio||1), w=Math.round(r.width*d), h=Math.round(r.height*d);
      if(!w || !h) return;
      if(cv.width!==w || cv.height!==h){ cv.width=w; cv.height=h; }
      paint(cv, w, h, d, now);
    }
    function loop(now){
      raf=0; if(!st.seen) return;
      if(now-last>every){ last=now; frame(now); }
      raf=requestAnimationFrame(loop);
    }
    if(window.ResizeObserver) new ResizeObserver(function(){ st.draw(); }).observe(cv);
    if(window.IntersectionObserver && !calm.matches) new IntersectionObserver(function(es){
      st.seen=es[es.length-1].isIntersecting;
      if(st.seen && !raf) raf=requestAnimationFrame(loop);
    }).observe(cv);
    return st;
  }
  /* le tank en grand : canon, rotors et flottement */
  var tankStage=liveStage('botsTankStage', 38, function(cv, w, h, d, now){
    var c=cv.getContext('2d'); c.clearRect(0,0,w,h);
    var s=TANKS[tankStage.type], tall=mySkin.acc!=='none', still=calm.matches || !tankStage.seen;
    var k=Math.min(w/66, h/(tall ? 53 : 47))*Math.pow(30/s.w, 0.55), inn=still ? 1 : clamp((now-tankStage.t0)/260,0,1);
    var x=w*0.46-(1-ease(inn))*w*0.3, y=h*(tall ? 0.7 : 0.62), sw=s.w*k*0.62;
    c.fillStyle='rgba(0,0,0,0.5)'; c.beginPath(); c.ellipse(x, y+s.h*k*0.62, sw, sw*0.13, 0, 0, Math.PI*2); c.fill();
    drawSticker(cv, tankStage.type, {x:x, y:y, k:k, ink:2.5*d, rim:3*d, aim:Math.PI/6+(calm.matches ? 0 : Math.sin(now/900)*0.09)});
  });
  tankStage.type='ranger'; tankStage.t0=0;

  /* ----- démonstration des armes -----
     La fiche d'une arme joue en boucle un vrai tour, calculé par simulateTurn sur un petit terrain :
     ton tank tire, la cible encaisse. Une scène : w (largeur montrée), a et p (angle en degrés et
     puissance du tir), foe (abscisse de la cible), land (reliefs [x0, x1, hauteur, arrondi]), deep
     (profondeur montrée sous le sol), then (tours suivants : [qui, action]). Le bout du canon est
     toujours au même endroit : le tir tombe juste quel que soit le tank. */
  var DEMO_G=400, DEMO_X=120, DEMO_X0=70;
  var DEMOS={
    drill:{w:330, a:14, p:0.8, foe:330, land:[[195,295,64,1]]},
    bounce:{w:330, a:36, p:0.35, foe:330},
    sniper:{w:340, a:-1.5, p:1, foe:350},
    airstrike:{w:330, a:0, p:0.45, foe:320, land:[[205,245,70]]},
    napalm:{w:330, a:55, p:0.57, foe:315},
    shotgun:{w:290, a:2, p:1, foe:225},
    mega:{w:360, a:45, p:0.7, foe:330, deep:80},
    laser:{w:330, a:-1.5, p:1, foe:330, land:[[195,290,56,1]]},
    mines:{w:330, a:60, p:0.46, foe:340, then:[[1,{kind:'move', a:Math.PI, p:0.8}]]},
    hole:{w:330, a:45, p:0.56, foe:340},
    quake:{w:330, a:35, p:0.6, foe:330},
    cryo:{w:330, a:45, p:0.5, foe:315},
    pearl:{w:330, a:61, p:0.61, land:[[255,480,72]]},
    hook:{w:330, a:18, p:1, land:[[250,480,88]]},
    ladder:{w:400, a:90, p:0.2, foe:320, land:[[190,225,60]], then:[[0,{kind:'shot', a:0, p:0.5}]]},
    bridge:{w:330, a:0, p:0.5, land:[[165,275,-120]], deep:60, then:[[0,{kind:'move', a:0, p:1}]]}
  };
  var demo=(function(){
    var dv=null, d=null, key='', T=null, D=null, bg=null, tc=null, img=null, runs={};
    /* les dessins et effets du combat travaillent sur « view » et « ctx » : on leur prête ceux de la démo */
    function borrow(cv, fn){
      var v=view, c=ctx; view=dv; if(cv) ctx=cv.getContext('2d');
      try{ return fn(); } finally{ dv=view; view=v; ctx=c; }
    }
    function grid(sc){
      var g=newGrid();
      for(var cx=0;cx<GW;cx++){
        var x=cx*CELL+2, top=DEMO_G;
        (sc.land||[]).forEach(function(l){ if(x>l[0] && x<l[1]) top=DEMO_G-(l[3] ? l[2]*Math.sqrt(Math.sin((x-l[0])/(l[1]-l[0])*Math.PI)) : l[2]); });
        for(var cy=Math.round(top/CELL);cy<GH;cy++) g[cy*GW+cx]=cy>GH-5 ? STONE : DIRT;
      }
      return g;
    }
    function tanks(sc, wk, type){
      var a=sc.a*Math.PI/180, s=TANKS[type], out=[{seat:0, team:0, type:type, x:Math.round(DEMO_X-Math.cos(a)*(s.w/2+4)), aim:a, weapon:wk}];
      if(sc.foe) out.push({seat:1, team:1, type:'ranger', x:sc.foe, aim:Math.PI*0.86, weapon:'drill'});
      out.forEach(function(t){ t.hp=TANKS[t.type].hp; t.alive=true; t.grounded=true; t.vx=0; t.vy=0; t.cds={atk:0,surv:0,spec:0}; t.y=DEMO_G-TANKS[t.type].h/2; });
      return out;
    }
    /* les tours de la scène, calculés une fois pour chaque couple arme / tank */
    function run(wk, type){
      var id=wk+'|'+type; if(runs[id]) return runs[id];
      var sc=DEMOS[wk], st={grid:grid(sc), tanks:tanks(sc, wk, type), waterY:H+40, grav:1, wind:0, mines:[], mineId:0, crates:[], builds:[]};
      return runs[id]=[[0,{kind:'spec', a:sc.a*Math.PI/180, p:sc.p}]].concat(sc.then||[]).map(function(q){
        var acts={}; acts[q[0]]=q[1];
        var res=simulateTurn(st, acts);
        /* un tank projeté peut rouler longtemps hors du cadre : on coupe un peu après le dernier effet */
        var end=res.events.reduce(function(m, e){ return Math.max(m, e.t); }, 0)+60;
        return {seat:q[0], aim:q[1].kind==='move' ? null : q[1].a, frames:res.frames.filter(function(f){ return f.t<=end; }), events:res.events};
      });
    }
    function repaint(x0,y0,x1,y1){
      x0=Math.max(DEMO_X0-10, Math.floor(x0)); y0=Math.max(200, Math.floor(y0)); x1=Math.min(DEMO_X0+D.w+10, Math.ceil(x1)); y1=Math.min(H, Math.ceil(y1));
      if(x1<=x0 || y1<=y0) return;
      CG.botsMaps.paintTerrain(img, dv.grid, 'shibuya', x0, y0, x1, y1);
      tc.getContext('2d').putImageData(img, 0, 0, x0, y0, x1-x0, y1-y0);
    }
    function hit(e){
      var t=findViewTank(e.seat);
      if(e.type==='boom' || e.type==='drill'){
        var r=e.r||9; if(e.type==='boom') addExplosion(e.x, e.y, r);      /* avant de repeindre : les éclats prennent la couleur du sol */
        carve(view.grid, e.x, e.y, r, e.wr===undefined ? r : e.wr); repaint(e.x-r-20, e.y-r-20, e.x+r+20, e.y+r+24);
        if(e.type==='drill') addSparks(e.x, e.y, '#c89b6d', 3);
        else {
          if(r>=40) addShake(r/12, 380);
          view.lastBoom={x:e.x, y:e.y, at:performance.now()};
          if(e.k==='mega' || e.k==='hole') impact(e.k, e.x, e.y);
        }
      }
      else if(e.type==='proj'){ if(FIRE_SND[e.k]) fireFx(e); } else if(e.type==='build'){
        e.cells.forEach(function(i){ view.grid[i]=DIRT; });
        view.builds.push(e.b); repaint(0,0,W,H);
      }
      else if(e.type==='dmg'){ t.hp=Math.max(0,t.hp-e.n); dmgText(t, e.n); hurtFx(t, e.n); }
      else if(e.type==='freeze'){ t.frozen=true; addText(t.x, t.y-44, '❄️ GELÉ', '#9ae6ff'); addSparks(t.x, t.y-6, '#dff8ff', 12); }
      else if(e.type==='bounce' || e.type==='hook') addSparks(e.x, e.y, '#ffffff', 6);
      else if(e.type==='tele'){ addSparks(e.x0, e.y0, '#b388ff', 14); addSparks(e.x, e.y, '#00e5ff', 14); }
      else if(e.type==='mineset') view.mines.push({id:e.id, x:e.x, y:e.y});
      else if(e.type==='minegone') view.mines=view.mines.filter(function(m){ return m.id!==e.id; });
      else if(e.type==='hole') view.holes.push({x:e.x, y:e.y, life:e.n/TPS, max:e.n/TPS});
      else if(e.type==='quake'){ view.particles.push({x:e.x, y:e.y, life:0.7, max:0.7, ring:true, r:e.r||260, quake:true}); addShake(6, 700); impact('quake', e.x, e.y); }
    }
    /* retour au début de la scène */
    function reset(){
      if(!bg){
        bg=document.createElement('canvas'); bg.width=W; bg.height=H; CG.botsMaps.paintBackground(bg.getContext('2d'), 'shibuya', 7);
        tc=document.createElement('canvas'); tc.width=W; tc.height=H; img=tc.getContext('2d').createImageData(W,H);
      }
      D=DEMOS[d.wk]; T={list:run(d.wk, d.type), i:-1, wait:0.55, clock:0};
      dv={grid:grid(D), tanks:tanks(D, d.wk, d.type), projs:[], trails:{}, particles:[], texts:[], builds:[], mines:[], holes:[], map:'shibuya', mode:'chal', tex:img, silent:true};
      tc.getContext('2d').clearRect(0,0,W,H); repaint(0,0,W,H);
    }
    /* avance de dt secondes : une pause, le tour, une pause, le tour suivant… et on recommence */
    function step(dt){
      T.clock+=dt*1000;
      if(T.play){ if(playStep(T.play, T.clock, 0.8)){ view.play=T.play=null; view.projs=[]; T.wait=T.i<T.list.length-1 ? 0.35 : 1; } return; }
      T.wait-=dt; if(T.wait>0) return;
      if(++T.i>=T.list.length) return true;
      var turn=T.list[T.i];
      if(turn.aim!==null) view.tanks[turn.seat].aim=turn.aim;
      view.play=T.play={msg:turn, start:T.clock, evIdx:0, kinds:projKinds(turn), apply:hit}; view.trails={};
    }
    function draw(cv, w, h, now, dt){
      var k=w/D.w, y0=DEMO_G+(D.deep||34)-h/k, sh=view.shake && view.shake.until>now ? view.shake.amp*(view.shake.until-now)/view.shake.ms : 0;
      ctx.setTransform(1,0,0,1,0,0);
      var bk=Math.max(w/W, h/H)*1.15; ctx.drawImage(bg, w-W*bk*0.98, h-H*bk, W*bk, H*bk);
      ctx.setTransform(k,0,0,k,(-DEMO_X0+(Math.random()-0.5)*2*sh)*k,(-y0+(Math.random()-0.5)*2*sh)*k);
      ctx.drawImage(tc,0,0);
      ctx.save(); ctx.shadowColor='rgba(255,255,255,0.75)'; ctx.shadowBlur=8;
      view.tanks.forEach(function(t){ t.acc=t.seat ? 'none' : mySkin.acc; drawTank(ctx, t, t.seat ? AI_COLOR : demoPaint, 1); });
      ctx.restore();
      var foe=view.tanks[1];
      if(foe){ ctx.fillStyle='#000'; ctx.fillRect(foe.x-21, foe.y-31, 42, 7); ctx.fillStyle='#ff2a2a'; ctx.fillRect(foe.x-20, foe.y-30, 40*foe.hp/TANKS[foe.type].hp, 5); }
      drawBuilds(); drawMines(now); drawHoles(dt, now);
      view.projs.forEach(function(p){ drawProj(ctx, p, view.trails[p.id]||[], now); });
      drawParticles(fxDt(dt));
      ctx.save(); ctx.setTransform(1,0,0,1,0,0);
      drawImpacts(performance.now(), w, h, w/780, function(x, y){ return {x:(x-DEMO_X0)*k, y:(y-y0)*k}; });
      ctx.restore();
      drawTexts(dt);
    }
    var demoPaint='', last=0;
    var st=liveStage('botsWeaponStage', 15, function(cv, w, h, dens, now){
      if(!d) return;
      var dt=clamp((now-last)/1000, 0, 0.05), live=st.seen && !calm.matches; last=now; demoPaint=myPaint();
      if(!live) dt=0;
      if(live && borrow(null, function(){ return step(dt); })) reset();
      borrow(cv, function(){ draw(cv, w, h, now, dt); });
    });
    /* sans animation : on s'arrête sur le projectile en vol (ou sur le résultat, s'il n'y en a pas) */
    function still(){
      var ev=T.list[0].events.filter(function(e){ return /^(boom|tele|hook|mineset)$/.test(e.type); })[0], end=ev ? ev.t/TPS/0.8*0.7 : 9;
      borrow(null, function(){ T.wait=0; step(0); for(var t=0;t<end && T.play;t+=0.02) step(0.02); view.particles=[]; view.texts=[]; view.bams=[]; });
    }
    return {show:function(wk, type){
      if(key===wk+'|'+type){ st.draw(); return; }
      key=wk+'|'+type; d={wk:wk, type:type}; reset(); if(calm.matches) still(); st.draw();
    }};
  })();
  function renderWeapons(){
    var grid=$('botsWeaponGrid');
    if(grid.childElementCount!==WEAPON_ORDER.length){
      grid.innerHTML=''; $('botsWeaponInfos').innerHTML='';
      WEAPON_ORDER.forEach(function(k){
        var w=WEAPONS[k], info=document.createElement('div');
        info.className='bots-sheet-info'; info.setAttribute('data-key', k);
        info.innerHTML='<h4>'+w.name+' <small>'+(WEAPON_TAG[k] || (w.util ? 'Gadget' : 'En cloche'))+'</small></h4>'+
          '<div class="bots-stats">'+sheetStat('Dégâts', (w.top||0)/68, w.dmg||'aucun')+
          (w.util ? sheetStat('Portée', WEAPON_REACH[k]/740, WEAPON_REACH[k]+' px') : sheetStat('Rayon', w.r/80, w.r+' px'))+
          sheetStat('Recharge', w.cd/5, w.cd+' tour'+(w.cd>1?'s':''), 'wait')+'</div>'+
          '<p>'+w.desc.replace(/^Gadget : (.)/, function(m, c){ return c.toUpperCase(); })+'</p>';
        $('botsWeaponInfos').appendChild(info);
        grid.appendChild(pickTile('weapon', k, 'bots-weapon-card', '<span class="ico">'+w.ico+'</span><b>'+(w.short||w.name)+'</b>', w.name, function(){ mySkin.weapon=k; sfxToggle(); sendSkin(); }));
      });
    }
    showWeaponSheet();
  }
  /* étiquette de la fiche (sinon « En cloche ») et portée des gadgets, en px (perle : à 45°, sur terrain plat) */
  var WEAPON_TAG={sniper:'Tir droit', laser:'Tir droit', airstrike:'Du ciel', shotgun:'Courte portée'}, WEAPON_REACH={pearl:740, hook:400, ladder:240, bridge:280};
  function showWeaponSheet(){
    var me=bs.players[botsMySeat], key=peek.weapon||mySkin.weapon;
    showSheet('weapon', key, mySkin.weapon, 'Ton arme');
    demo.show(key, me ? me.tank : 'ranger');
  }
  /* ----- ton K.O. -----
     La fiche rejoue en boucle le K.O. choisi sur un bot. Appuyer sur une tuile fait entendre son
     bruit, même si elle est encore verrouillée : on sait ce qu'on va gagner. */
  function renderKos(){
    var grid=$('botsKoGrid'), lvl=levelOf(prog.xp);
    if(grid.childElementCount!==KO_ORDER.length){
      grid.innerHTML=''; $('botsKoInfos').innerHTML='';
      KO_ORDER.forEach(function(k){
        var q=KOS[k], info=document.createElement('div');
        info.className='bots-sheet-info'; info.setAttribute('data-key', k);
        info.innerHTML='<h4>'+q.name+' <small></small></h4><p>'+q.desc+'</p><p class="bots-ko-lock"></p>';
        $('botsKoInfos').appendChild(info);
        var tile=pickTile('ko', k, 'bots-ko-card', '<canvas width="240" height="116"></canvas><b></b>', 'K.O. '+q.name, function(){
          koStage.t0=0; bFx(q.snd);
          if(!unlocked('ko_'+k)){ peek.ko=k; showKoSheet(); shake(tile); return; }
          mySkin.ko=k; sendSkin();
        });
        CG.botsFx.drawWord(tile.querySelector('canvas').getContext('2d'), {txt:q.txt, pal:q.pal, w:q.txt.length>8 ? 205 : 172, x:120, y:62, t0:0, end:1e9}, 900, true);
        grid.appendChild(tile);
      });
    }
    KO_ORDER.forEach(function(k, i){
      var ok=unlocked('ko_'+k), need=UNLOCK['ko_'+k], tile=grid.children[i], info=$('botsKoInfos').children[i];
      tile.classList.toggle('locked', !ok); tile.querySelector('b').textContent=ok ? KOS[k].name : '🔒 Niv. '+need;
      tile.setAttribute('aria-label', 'K.O. '+KOS[k].name+(ok ? '' : ', verrouillé, niveau '+need));
      info.querySelector('small').textContent=ok ? 'Débloqué' : 'Niveau '+need;
      info.querySelector('.bots-ko-lock').textContent=ok ? '' : '🔒 À débloquer au niveau '+need+' (tu es au niveau '+lvl+'). Tu peux quand même l’écouter.';
    });
    showKoSheet();
  }
  function showKoSheet(){
    var mine=mySkin.ko, key=peek.ko||mine;
    showSheet('ko', key, mine, 'Ton K.O.');
    if(koStage.key!==key){ koStage.key=key; koStage.t0=0; koStage.draw(); }
  }
  var koStage=(function(){
    var dv=null, bg=null, tc=null, img=null, g=null, last=0, G=DEMO_G, SPAN=330, X0=100, X=X0+SPAN*0.5, st;
    function borrow(cv, fn){ var v=view, c=ctx; view=dv; if(cv) ctx=cv.getContext('2d'); try{ return fn(); } finally{ dv=view; view=v; ctx=c; } }
    function reset(now){
      if(!bg){
        bg=document.createElement('canvas'); bg.width=W; bg.height=H; CG.botsMaps.paintBackground(bg.getContext('2d'), 'desert', 7);
        tc=document.createElement('canvas'); tc.width=W; tc.height=H; img=tc.getContext('2d').createImageData(W,H); g=newGrid();
        for(var i=Math.round(G/CELL)*GW;i<g.length;i++) g[i]=DIRT;
        CG.botsMaps.paintTerrain(img, g, 'desert', X0-10, G-30, X0+SPAN+10, H); tc.getContext('2d').putImageData(img, 0, 0);
      }
      dv={grid:g, tanks:[{seat:1, team:1, type:'ranger', x:X, y:G-TANKS.ranger.h/2, aim:Math.PI*0.8, alive:true, hp:1, acc:'none'}], projs:[], trails:{}, particles:[], texts:[], builds:[], mines:[], holes:[], map:'desert', mode:'chal', tex:img, silent:true};
      st.t0=now; st.done=false;
    }
    function boom(now){ st.done=true; borrow(null, function(){ var t=view.tanks[0]; t.alive=false; koFx(t, koOf(st.key)); impact('ko', t.x, t.y-14, false, koOf(st.key)); }); }
    st=liveStage('botsKoStage', 15, function(cv, w, h, dens, now){
      if(!st.key) return;
      var still=calm.matches || !st.seen, dt=clamp((now-last)/1000, 0, 0.05); last=now;
      if(!st.t0 || !dv || now-st.t0>3600) reset(now);
      if(still){ reset(now); boom(now); borrow(cv, function(){ view.bams.forEach(function(b){ b.t0-=600; b.end+=4000; }); view.particles.forEach(function(p){ p.x+=(p.vx||0)*0.2; p.y+=(p.vy||0)*0.2; }); draw(w, h, now, 0); }); st.t0=0; return; }
      if(!st.done && now-st.t0>650) boom(now);
      borrow(cv, function(){ draw(w, h, now, dt); });
    });
    function draw(w, h, now, dt){
      var k=w/SPAN, y0=G+30-h/k, a=(now-st.t0)/650, t=view.tanks[0];
      ctx.setTransform(1,0,0,1,0,0); var bk=Math.max(w/W, h/H)*1.1; ctx.drawImage(bg, (w-W*bk)/2, h-H*bk, W*bk, H*bk);
      ctx.setTransform(k,0,0,k,-X0*k,-y0*k); ctx.drawImage(tc,0,0);
      if(!(!t.alive && tankFx(1).gone)) drawTank(ctx, t, AI_COLOR, 1);
      if(!st.done && a>0.35){ var q=(a-0.35)/0.65, px=X0-10+(X-X0+10)*q, py=G-20-Math.sin(Math.PI*(0.35+q*0.65))*90; ctx.fillStyle='#000'; ctx.beginPath(); ctx.arc(px,py,6,0,7); ctx.fill(); ctx.fillStyle='#FFE600'; ctx.beginPath(); ctx.arc(px,py,3.6,0,7); ctx.fill(); }
      if(!t.alive && !tankFx(1).gone && dt && Math.random()<dt*5) addSmoke(t.x+(Math.random()-0.5)*12, t.y-10, 3+Math.random()*2, tankFx(1).stink);
      drawParticles(dt);
      ctx.save(); ctx.setTransform(1,0,0,1,0,0); drawImpacts(performance.now(), w, h, w/620, function(x, y){ return {x:(x-X0)*k, y:(y-y0)*k}; }); ctx.restore();
    }
    return st;
  })();
  (function(){
    var btns=$('botsTeamPicker').querySelectorAll('button');
    for(var i=0;i<btns.length;i++){
      btns[i].addEventListener('click',function(){
        var team=parseInt(this.getAttribute('data-team'),10);
        sfxToggle();
        if(botsNetRole==='host'){ bs.players[0].team=team; hostBroadcastLobby(); }
        else net.send({type:'pick_team', team:team});
      });
    }
  })();
  /* Personnalisation (couleur, accessoire) et arme spéciale : gardées dans le
     navigateur, envoyées à l'hôte. */
  function sendSkin(){
    saveSkin();
    if(botsNetRole==='host'){ var p=bs.players[0]; if(p){ p.paint=mySkin.paint; p.acc=mySkin.acc; p.weapon=mySkin.weapon; p.ko=mySkin.ko; } hostBroadcastLobby(); }
    else if(botsNetRole) net.send({type:'pick_skin', skin:mySkin});
    renderLobby();
  }
  function renderSkinPicker(){
    var pp=$('botsPaintPicker');
    if(!pp.childElementCount){
      PAINTS.forEach(function(c){
        var b=document.createElement('button'); b.type='button'; b.className='bots-swatch'; b.style.background=c;
        b.setAttribute('data-c', c); b.setAttribute('aria-label','Couleur '+c);
        b.addEventListener('click', function(){ if(!unlocked(c)){ shake(b); return; } mySkin.paint=c; sfxToggle(); sendSkin(); });
        pp.appendChild(b);
      });
      ACC_ORDER.forEach(function(k){
        var b=document.createElement('button'); b.type='button'; b.className='btn ghost small format-opt'; b.setAttribute('data-acc', k);
        b.innerHTML='<span>'+ACCS[k]+'</span>';
        b.addEventListener('click', function(){ if(!unlocked(k)){ shake(b); return; } mySkin.acc=k; sfxToggle(); sendSkin(); });
        $('botsAccPicker').appendChild(b);
      });
    }
    Array.prototype.forEach.call(pp.querySelectorAll('.bots-swatch'), function(b){
      var c=b.getAttribute('data-c'), ok=unlocked(c);
      b.classList.toggle('active', c===mySkin.paint); b.classList.toggle('locked', !ok);
      b.title = ok ? '' : '🔒 Niveau '+UNLOCK[c];
    });
    Array.prototype.forEach.call($('botsAccPicker').querySelectorAll('button'), function(b){
      var k=b.getAttribute('data-acc'), ok=unlocked(k);
      b.classList.toggle('active', k===mySkin.acc); b.classList.toggle('locked', !ok);
      b.querySelector('span').textContent = ok ? ACCS[k] : '🔒 '+ACCS[k]+' (niv. '+UNLOCK[k]+')';
    });
    renderProgress();
    renderWeapons();
    renderKos();
    $('botsPaintNote').hidden = bs.mode!=='2v2';
  }
  /* Cartes : aperçu généré localement (graine fixe), choix par l'hôte. Les invités voient son choix
     et peuvent parcourir les fiches. */
  var LIQUID={volcano:'Lave', factory:'Acide', sky:'Vide', reef:'Abysses', airship:'Orage', stadium:'Huile', scrap:'Huile', forge:'Métal', final:'Vide'};
  /* deux cartes du chapitre 3 restent secrètes tant que leur niveau n'est pas gagné (champ « lock ») */
  function mapOpen(key){ var m=MAPS[key]; return !m || !m.lock || ((prog.chal||{})[m.lock]||0)>0; }
  function openMaps(){ return CG.botsMaps.ORDER.filter(mapOpen); }
  function mapLockText(key){ var c=chalById(MAPS[key].lock); return '🔒 Carte secrète : gagne le niveau '+chalNum(c)+' du chapitre '+chapterOf(c)+' des défis solo pour jouer ici.'; }
  function renderMapGrid(){
    var grid=$('botsMapGrid'), keys=CG.botsMaps.ORDER.concat(['random']), sig=openMaps().length+'/'+(mapOpen(bs.map) ? '' : bs.map);   /* l'hôte peut choisir une carte que l'invité n'a pas encore */
    if(grid.getAttribute('data-sig')!==sig){
      grid.setAttribute('data-sig', sig);
      grid.innerHTML=''; $('botsMapInfos').innerHTML=''; $('botsMapInfos').removeAttribute('data-on');
      keys.forEach(function(key){
        var m=MAPS[key], rnd=!m, open=mapOpen(key) || key===bs.map, info=document.createElement('div');
        info.className='bots-sheet-info'; info.setAttribute('data-key', key);
        info.innerHTML= !open ? '<h4>??? <small>Secrète</small></h4><p>'+mapLockText(key)+'</p>' : rnd ? '<h4>ALÉATOIRE <small>Surprise</small></h4><p>Une des '+openMaps().length+' cartes, tirée au sort au lancement du combat.</p>' :
          '<h4>'+m.name+' <small>'+(m.indoor || key==='prison' ? 'Intérieur' : 'Plein air')+'</small></h4>'+
          '<div class="bots-stats">'+sheetStat('Gravité', m.grav||1)+sheetStat('Vent', windOf(key)/1.35, windOf(key) ? '' : 'aucun')+sheetStat(LIQUID[key]||'Eau', (H-m.waterStart)/72)+'</div>'+
          '<p>'+m.ico+' '+m.desc+'</p>';
        $('botsMapInfos').appendChild(info);
        /* sur la tuile, le nom court : VOLCAN, CÉLESTE, GROTTE… */
        var short= rnd ? 'ALÉATOIRE' : !open ? '???' : m.name.replace(/^(LA |LES? |L’|CITÉ )/,'').replace(/ DE .*/,'');
        var tile=pickTile('map', key, 'bots-map-card', (rnd ? '<span class="bots-map-random">🎲</span>' : '<canvas width="240" height="135"></canvas>')+'<b>'+short+'</b>', rnd ? 'Aléatoire' : open ? m.name : 'Carte secrète, verrouillée', function(k){
          if(bs.phase!=='lobby') return;
          if(!mapOpen(k) && k!==bs.map){ shake(tile); peek.map=k; showMapSheet(); return; }
          if(botsNetRole!=='host'){ peek.map=k; showMapSheet(); return; }
          bs.map=k; sfxToggle(); hostBroadcastLobby();
        });
        if(!rnd){ if(!open) tile.classList.add('secret'); mapThumb(tile.querySelector('canvas'), key, open); }
        grid.appendChild(tile);
      });
    }
    /* l'hôte vient de changer de carte : on la montre */
    if(grid.getAttribute('data-choice')!==bs.map){ grid.setAttribute('data-choice', bs.map); if(botsNetRole!=='host') peek.map=null; }
    grid.classList.toggle('readonly', botsNetRole!=='host');
    showMapSheet();
  }
  function showMapSheet(){
    var key=peek.map||bs.map;
    if(!showSheet('map', key, bs.map, botsNetRole==='host' ? 'Carte choisie' : 'Choix de l’hôte')) return;
    var cv=$('botsMapStage'), c=cv.getContext('2d');
    if(MAPS[key]) mapThumb(cv, key, key===bs.map || mapOpen(key));
    else {
      /* aléatoire : toutes les cartes en mosaïque penchée, et le dé */
      var n=5, cw=cv.width/n, ch=cw*9/16, sk=0.16, rows=Math.ceil(CG.botsMaps.ORDER.length/n);
      c.fillStyle='#000'; c.fillRect(0,0,cv.width,cv.height);
      c.save(); c.translate(cv.width/2, cv.height/2); c.transform(1,0,-sk,1,0,0); c.scale(1.22,1.22);
      CG.botsMaps.ORDER.forEach(function(k,i){
        c.globalAlpha=mapOpen(k) ? 1 : 0.18;
        c.drawImage(mapArt(k), (i%n-n/2)*cw+3, (Math.floor(i/n)-rows/2)*(ch+4)+3, cw-5, ch-1);
      });
      c.globalAlpha=1;
      c.restore();
      c.fillStyle='rgba(10,0,4,0.5)'; c.fillRect(0,0,cv.width,cv.height);
      c.font='130px sans-serif'; c.textAlign='center'; c.textBaseline='middle'; c.shadowColor='#000'; c.shadowBlur=30;
      c.fillStyle='#fff'; c.fillText('🎲', cv.width*0.47, cv.height*0.54); c.shadowBlur=0;
    }
    if(cv.animate && !calm.matches) cv.animate([{opacity:0.2, transform:'scale(1.06)'},{opacity:1, transform:'none'}], {duration:240, easing:'ease-out'});
  }
  /* vignette d'une carte ; secrète : une silhouette et un cadenas */
  function mapThumb(cv, key, open){
    var c=cv.getContext('2d'), w=cv.width, h=cv.height;
    c.clearRect(0,0,w,h); c.drawImage(mapArt(key),0,0,w,h);
    if(open) return;
    c.save(); c.globalCompositeOperation='saturation'; c.fillStyle='#000'; c.fillRect(0,0,w,h); c.restore();
    c.fillStyle='rgba(6,2,12,0.86)'; c.fillRect(0,0,w,h);
    c.font=Math.round(h*0.4)+'px sans-serif'; c.textAlign='center'; c.textBaseline='middle'; c.fillText('🔒', w/2, h*0.5);
  }
  var mapArts={};
  function mapArt(key){
    if(mapArts[key]) return mapArts[key];
    var big=document.createElement('canvas'); big.width=W; big.height=H;
    var bc=big.getContext('2d');
    CG.botsMaps.paintBackground(bc, key, 7);
    var gen=CG.botsMaps.generate(key, 4, 7);
    var tc=document.createElement('canvas'); tc.width=W; tc.height=H;
    var tx=tc.getContext('2d'), img=tx.createImageData(W,H);
    CG.botsMaps.paintTerrain(img, gen.grid, key, 0, 0, W, H);
    tx.putImageData(img,0,0);
    bc.drawImage(tc,0,0);
    var th=CG.botsMaps.theme(key), wy=MAPS[key].waterStart;
    bc.fillStyle=th.water; bc.fillRect(0,wy,W,H-wy);
    /* on garde une copie réduite : c'est la plus grande taille affichée */
    var art=mapArts[key]=document.createElement('canvas'); art.width=640; art.height=360;
    art.getContext('2d').drawImage(big,0,0,640,360);
    return art;
  }
  /* niveau, XP et stats du tank choisi */
  function renderProgress(){
    var lvl=levelOf(prog.xp), a=xpFor(lvl), b=xpFor(lvl+1), me=bs.players[botsMySeat];
    var tk=me && TANKS[me.tank] ? me.tank : null, st=(tk && prog.tanks[tk])||{played:0, wins:0, dmg:0, kills:0};
    var next=Object.keys(UNLOCK).filter(function(k){ return UNLOCK[k]===lvl+1; }).map(unlockName);
    $('botsProgress').innerHTML='<div class="bots-prog-head"><b>NIVEAU '+lvl+'</b><span>'+prog.xp+' / '+b+' XP</span></div>'+
      '<div class="bots-prog-bar"><i style="width:'+Math.round((prog.xp-a)/Math.max(1,b-a)*100)+'%"></i></div>'+
      (next.length ? '<small>Prochain niveau : '+escapeHtml(next.join(', '))+'</small>' : '')+
      (tk ? '<small>Avec '+TANKS[tk].name+' : '+st.played+' combat'+(st.played>1?'s':'')+' · '+st.wins+' victoire'+(st.wins>1?'s':'')+' · '+st.kills+' K.O. · '+st.dmg+' dégâts</small>' : '');
  }
  /* fin de combat : XP gagnée et stats du tank */
  function gainXp(msg){
    var me=msg.tanks.filter(function(t){ return t.seat===botsMySeat; })[0];
    if(!me) return null;
    var st=msg.stats[botsMySeat]||{dmg:0, kills:0}, win=msg.winners.indexOf(botsMySeat)!==-1 && !msg.draw;
    var gain=25+(win?40:0)+Math.floor((st.dmg||0)/5)+(st.kills||0)*15+(msg.surv ? (msg.surv.wave||0)*10 : 0);
    var before=levelOf(prog.xp);
    prog.xp+=gain;
    var ts=prog.tanks[me.type]||(prog.tanks[me.type]={played:0, wins:0, dmg:0, kills:0});
    ts.played++; if(win) ts.wins++; ts.dmg+=st.dmg||0; ts.kills+=st.kills||0;
    saveProg();
    var after=levelOf(prog.xp);
    var news=Object.keys(UNLOCK).filter(function(k){ return UNLOCK[k]>before && UNLOCK[k]<=after; }).map(unlockName);
    return {gain:gain, level:after, up:after>before, news:news};
  }
  function renderLobby(){
    $('botsLobbyTitle').textContent='LOBBY — '+MODE_LABEL[bs.mode];
    var canSet = botsNetRole==='host' && bs.phase==='lobby';
    Array.prototype.forEach.call($('botsLobbyModeToggle').querySelectorAll('button'), function(b){
      b.classList.toggle('active', b.getAttribute('data-mode')===bs.mode); b.disabled=!canSet;
    });
    Array.prototype.forEach.call($('botsLobbyTimerToggle').querySelectorAll('button'), function(b){
      b.classList.toggle('active', parseInt(b.getAttribute('data-timer'),10)===bs.timer); b.disabled=!canSet;
    });
    renderTankCards();
    renderSkinPicker();
    renderMapGrid();
    var me=bs.players[botsMySeat];
    $('botsTeamPicker').style.display = bs.mode==='2v2' ? 'block' : 'none';
    var tb=$('botsTeamPicker').querySelectorAll('button');
    for(var i=0;i<tb.length;i++) tb[i].classList.toggle('active', !!me && me.team===parseInt(tb[i].getAttribute('data-team'),10));
    var html='';
    for(var s=0;s<bs.players.length;s++){
      var p=bs.players[s];
      if(!p) continue;
      var w=WEAPONS[p.weapon]||WEAPONS.drill;
      html+=CG.playerRow({name:p.name, color:bs.mode==='2v2' ? TEAM_COLORS[p.team] : (p.paint||playerColor(s, s===0?0:1)), me:s===botsMySeat, off:!isConnected(s),
        extra:'<span class="imp-tag">'+(p.watch ? '👀 spectateur' : TANKS[p.tank].name+' · '+w.ico+(bs.mode==='2v2'?(p.team?' · BLEU':' · ROUGE'):''))+'</span>'});
    }
    var nb = BOT_MODES.indexOf(bs.mode)!==-1 ? (bs.bots||0) : 0;
    for(var bi=0;bi<nb;bi++) html+=CG.playerRow({name:'BOT-'+(bi+1), color:AI_COLOR, me:false, off:false, extra:'<span class="imp-tag">🤖 bot (tank au hasard)</span>'});
    $('botsPlayerList').innerHTML=html;
    $('botsBotPicker').style.display = BOT_MODES.indexOf(bs.mode)!==-1 ? 'block' : 'none';
    Array.prototype.forEach.call($('botsEventToggle').querySelectorAll('button'), function(b){
      b.classList.toggle('active', b.getAttribute('data-ev')===(bs.events||'on'));
      b.disabled = botsNetRole!=='host' || bs.phase!=='lobby';
    });
    if(!$('botsEventList').childElementCount) $('botsEventList').innerHTML=MATCH_EVENT_KEYS.map(function(k){ var e=MATCH_EVENTS[k]; return '<span class="imp-tag" title="'+escapeHtml(e.desc)+'">'+e.ico+' '+escapeHtml(e.name)+'</span>'; }).join(' ');
    /* l'hôte : si des joueurs arrivent, on retire les bots en trop */
    var mb=maxBots();
    if(botsNetRole==='host' && bs.phase==='lobby' && (bs.bots||0)>mb){ bs.bots=mb; hostBroadcastLobby(); }
    Array.prototype.forEach.call($('botsBotToggle').querySelectorAll('button'), function(b){
      var n=parseInt(b.getAttribute('data-bots'),10);
      b.classList.toggle('active', n===(bs.bots||0));
      b.disabled = botsNetRole!=='host' || bs.phase!=='lobby' || n>mb;
    });
    var problem= botsNetRole==='host' ? lobbyProblem() : null;
    var st=$('botsLobbyStatus');
    if(bs.phase==='ended') st.textContent='Combat terminé — en attente de la revanche...';
    else if(bs.phase!=='lobby') st.textContent='Combat en cours...';
    else if(botsNetRole==='host') st.textContent = problem || 'Tout le monde est prêt. Lance le combat !';
    else if(me && me.watch) st.textContent='👀 Salle pleine : tu regardes. Tu joueras dès qu’une place se libère.';
    else st.textContent="Choisis ton tank. L'hôte lancera le combat.";
    $('botsStartBtn').style.display = (botsNetRole==='host' && bs.phase==='lobby' && !problem) ? 'inline-block' : 'none';
  }

  /* ===================== TOUR : VISÉE ===================== */
  function myTank(){
    for(var i=0;i<view.tanks.length;i++) if(view.tanks[i].seat===botsMySeat) return view.tanks[i];
    return null;
  }
  function actionDefs(t){
    var s=TANKS[t.type];
    var wk=WEAPONS[t.weapon] ? t.weapon : 'drill';
    function dmg(k, isAtk){ var d=DMG_TXT[k]||''; return (t.dbl && isAtk && /\d/.test(d)) ? d+' ×2' : d; }
    return [
      t.hover ? {kind:'move', ico:'🛸', name:'Voler', sub:'Vol libre (60 à 380 px)', aim:true, cd:0,
        desc:'Tu es en vol : le Drone file en ligne droite dans la direction visée (la puissance règle la distance) et reste en l’air. Vise vers le sol pour atterrir. Attention : le moindre dégât te fait tomber.'} :
      {kind:'move', ico:'🦘', name:'Saut', sub:'Puissance = hauteur', aim:true, cd:0,
        desc:'Saute dans la direction visée, la puissance règle la hauteur. Visée presque à plat (moins de 15°) : le tank roule au sol, grimpe les petites marches et glisse dans les descentes.'},
      {kind:'shot', ico:SHOT.ico, name:SHOT.name, sub:dmg('shot', true), aim:true, cd:0, desc:SHOT.desc+' 22 dégâts, poussé par le vent.'},
      {kind:'atk', ico:s.atk.ico, name:s.atk.name, sub:dmg(s.atk.key, true), aim:s.atk.aim, cd:t.cds.atk, desc:s.atk.desc},
      {kind:'surv', ico:s.surv.ico, name:s.surv.name, sub:dmg(s.surv.key), aim:s.surv.aim, cd:t.cds.surv, desc:s.surv.desc},
      {kind:'spec', ico:WEAPONS[wk].ico, name:WEAPONS[wk].name, sub:dmg(wk, true), aim:true, cd:t.cds.spec||0, desc:WEAPONS[wk].desc}
    ].concat(t.bonusGad && WEAPONS[t.bonusGad] ? [{kind:'gad', ico:WEAPONS[t.bonusGad].ico, name:WEAPONS[t.bonusGad].name, sub:'🎒 Bonus : 1 seule fois', aim:true, cd:0,
      desc:'Trouvé dans une caisse, utilisable une seule fois. '+WEAPONS[t.bonusGad].desc}] : []);
  }
  function beginAiming(ms, alreadyLocked){
    view.phase='aiming'; view.replay=null; view.projs=[];
    turnEndsAt=Date.now()+ms;
    updateRewatchBtn();
    var t=myTank();
    aim.kind=null; aim.set=false; aim.locked=alreadyLocked; aim.dragging=false;
    if(t){ aim.a=t.aim; aim.p=0.6; }
    $('botsTurnBadge').textContent='TOUR '+view.turn;
    $('botsTurnBadge').style.display='inline-block';
    renderActionBar();
    renderRoster();
    renderTurnStatus();
    if(t && t.alive && !alreadyLocked) sfxToggle();
  }
  function renderActionBar(){
    var t=myTank(), bar=$('botsActionBar');
    if(!t || !t.alive || view.phase!=='aiming' || aim.locked || t.frozen){
      bar.innerHTML=''; $('botsLockBtn').style.display='none'; renderAimInfo(); return;
    }
    $('botsLockBtn').style.display='inline-block';
    var html='';
    actionDefs(t).forEach(function(d){
      var cd=d.cd>0;
      html+='<button class="bots-action-btn'+(aim.kind===d.kind?' active':'')+'" data-kind="'+d.kind+'"'+(cd?' disabled':'')+'>'+
        (cd?'<span class="cd">'+d.cd+'</span>':'')+'<span class="key">'+escapeHtml(keys[d.kind].label)+'</span><span class="ico">'+d.ico+'</span>'+escapeHtml(d.name)+'<small>'+(cd?'recharge : '+d.cd+' tour(s)':escapeHtml(d.sub))+'</small></button>';
    });
    bar.innerHTML=html;
    var btns=bar.querySelectorAll('.bots-action-btn');
    for(var i=0;i<btns.length;i++){
      btns[i].addEventListener('click',function(){ pickAction(this.getAttribute('data-kind')); });
    }
    $('botsLockBtn').disabled=!(aim.kind && aim.set);
    renderAimInfo();
  }
  function pickAction(kind){
    var t=myTank(); if(!t || !t.alive || t.frozen || view.phase!=='aiming' || aim.locked) return;
    var def=actionDefs(t).filter(function(d){ return d.kind===kind; })[0];
    if(!def || def.cd>0) return;
    aim.kind=kind;
    aim.set=!def.aim || aim.set;
    sfxToggle();
    renderActionBar();
  }
  function currentDef(){
    var t=myTank();
    if(!t || !aim.kind) return null;
    return actionDefs(t).filter(function(d){ return d.kind===aim.kind; })[0];
  }
  var descOpen=false;   /* petits écrans : description coupée, un appui l'affiche en entier */
  function renderAimInfo(){
    var el=$('botsAimInfo'), t=myTank();
    if(view.phase!=='aiming'){ el.textContent=''; return; }
    if(!t || !t.alive){ el.textContent= t ? '💀 Ton tank est détruit — tu regardes la suite du combat.' : '👀 Tu regardes le combat.'; return; }
    if(t.frozen){ el.textContent='❄️ Ton tank est gelé : il passe ce tour. Il dégèle au tour suivant.'; return; }
    if(aim.locked){ el.textContent='✅ Action validée. En attente des autres joueurs...'; return; }
    var d=currentDef();
    if(!d){ el.textContent='Choisis une action ci-dessous.'; return; }
    /* la description de l'action choisie, sous la ligne de visée */
    function show(txt){
      el.innerHTML=escapeHtml(txt)+(d.desc ? '<span class="bots-act-desc'+(descOpen?' open':'')+'">'+d.ico+' '+escapeHtml(d.name)+' : '+escapeHtml(d.desc)+'</span>' : '');
      var ds=el.querySelector('.bots-act-desc');
      if(ds) ds.addEventListener('click', function(){ descOpen=!descOpen; ds.classList.toggle('open', descOpen); });
    }
    if(!d.aim){ show(d.ico+' '+d.name+' : pas besoin de viser, valide !'); return; }
    if(!aim.set){ show('🎯 Lance-pierre : tire vers l\u2019arrière depuis ton tank (au doigt : de n\u2019importe où), la flèche part dans l\u2019autre sens. Clavier : flèches.'); return; }
    var deg=Math.round(aim.a*180/Math.PI);
    show(d.ico+' '+d.name+' — angle '+deg+'° — puissance '+Math.round(aim.p*100)+' %');
  }
  $('botsLockBtn').addEventListener('click',function(){
    var d=currentDef();
    if(!d || (d.aim && !aim.set) || aim.locked || view.phase!=='aiming') return;
    aim.locked=true;
    var msg={type:'action', kind:aim.kind, a:aim.a, p:aim.p};
    if(botsNetRole==='host') hostReceiveAction(0, msg); else net.send(msg);
    var t=myTank(); if(t && d.aim) t.aim=aim.a;
    sfxValidate();
    renderActionBar();
  });
  function renderTurnStatus(){
    var alive=view.tanks.filter(function(t){ return t.alive; });
    var n=alive.filter(function(t){ return lockedSeats.indexOf(t.seat)!==-1; }).length;
    if(view.phase==='aiming') setTurnStatus(n+' / '+alive.length+' actions validées');
  }
  function setTurnStatus(t){ $('botsTurnStatus').textContent=t; }
  function renderRoster(){
    if(!view.tanks.length){ $('botsRoster').innerHTML=''; return; }
    var html='';
    view.tanks.forEach(function(t){
      var s=TANKS[t.type], col=tankColor(t);
      var st = !t.alive ? '💀' : t.frozen ? '❄️' : (!isConnected(t.seat) ? '📡' : (view.phase==='aiming' ? (lockedSeats.indexOf(t.seat)!==-1?'✅':'⏳') : ''));
      var hf=view.tfx && view.tfx[t.seat];
      html+='<div class="bots-roster-item'+(t.alive?'':' dead')+(hf && performance.now()-hf.hitAt<250 ? ' hit' : '')+'"><span class="st">'+st+'</span>'+
        '<b style="color:'+col+'">'+escapeHtml(t.name)+'</b>'+(t.seat===botsMySeat?' (toi)':'')+(view.hill ? ' · 👑 '+((view.koth||{})[t.seat]||0)+'/'+KOTH_WIN : '')+'<br><span class="imp-tag" style="margin:0">'+s.name+' · '+(+t.hp||0)+' / '+maxHp(t)+' PV</span>'+(t.heart ? ' '+heartRow(t) : '')+
        '<div class="hp"><i style="width:'+Math.round((+t.hp||0)/maxHp(t)*100)+'%;background:'+col+'"></i></div></div>';
    });
    $('botsRoster').innerHTML=html;
  }
  /* défi « Cinq cœurs » : une case par cœur */
  function heartRow(t){
    var n=Math.max(0, Math.ceil((+t.hp||0)/t.heart)), all=Math.round(maxHp(t)/t.heart), h='';
    for(var i=0;i<all;i++) h+= i<n ? '❤️' : '🖤';
    return h;
  }
  function tankColor(t){ return CG.safeColor(tankColorRaw(t)); }
  function tankColorRaw(t){
    if(t.tint) return t.tint;
    if(t.boss) return '#7a0f1a';
    if(t.ally) return '#3ad17a';
    if(t.ai) return AI_COLOR;
    if(view.mode==='2v2') return TEAM_COLORS[t.team%2];
    if(t.paint) return t.paint;
    if(view.mode==='ffa' || view.mode==='koth' || view.mode==='traque') return FFA_COLORS[t.team%FFA_COLORS.length];
    return TEAM_COLORS[t.team%2];
  }

  /* ----- caméra : sur petit écran, zoom sur son tank pendant la visée,
     vue d'ensemble pendant l'action. Le bouton force l'une ou l'autre. ----- */
  var canvas=$('botsCanvas'), ctx=canvas.getContext('2d');
  var cam={zoom:1, cx:W/2, cy:H/2, mode:'auto'};
  function smallScreen(){ return canvas.getBoundingClientRect().width<700; }
  function camTarget(){
    var small=smallScreen();
    var close = cam.mode==='close' || (cam.mode==='auto' && small && view.phase==='aiming');
    var t=myTank();
    if(!t || !t.alive) t=view.tanks.filter(function(x){ return x.alive; })[0];
    var z = close && t ? 2 : 1;
    var cx=t?t.x:W/2, cy=t?t.y-40:H/2;
    var hw=W/2/z, hh=H/2/z;
    return {zoom:z, cx:clamp(cx,hw,W-hw), cy:clamp(cy,hh,H-hh)};
  }
  function updateCamera(dt, snap){
    var tg=camTarget(), k=snap?1:Math.min(1,dt*5);
    cam.zoom+=(tg.zoom-cam.zoom)*k; cam.cx+=(tg.cx-cam.cx)*k; cam.cy+=(tg.cy-cam.cy)*k;
    var hw=W/2/cam.zoom, hh=H/2/cam.zoom;
    cam.cx=clamp(cam.cx,hw,W-hw); cam.cy=clamp(cam.cy,hh,H-hh);
  }
  function applyCamera(){
    ctx.setTransform(cam.zoom,0,0,cam.zoom, W/2-cam.cx*cam.zoom, H/2-cam.cy*cam.zoom);
    var z=punchZoom(), p=view.punch; if(p){ ctx.translate(p.x,p.y); ctx.scale(z,z); ctx.translate(-p.x,-p.y); }
  }
  $('botsZoomBtn').addEventListener('click',function(){
    var small=smallScreen();
    var zoomedNow=cam.zoom>1.5;
    cam.mode = zoomedNow ? 'overview' : 'close';
    if(cam.mode==='overview' && !small) cam.mode='auto';
    sfxToggle();
  });
  function canvasPoint(evt){
    var r=canvas.getBoundingClientRect();
    var px=(evt.clientX-r.left)*W/r.width, py=(evt.clientY-r.top)*H/r.height;
    /* écran -> monde (on inverse la caméra) */
    return {x:(px-(W/2-cam.cx*cam.zoom))/cam.zoom, y:(py-(H/2-cam.cy*cam.zoom))/cam.zoom};
  }
  /* point dans le repère de l'écran du canvas (sans la caméra) */
  function screenPoint(evt){
    var r=canvas.getBoundingClientRect();
    return {x:(evt.clientX-r.left)*W/r.width, y:(evt.clientY-r.top)*H/r.height};
  }
  function updateAimFrom(evt){
    var t=myTank(); if(!t) return;
    var s=TANKS[t.type], pt=canvasPoint(evt), dx, dy, len;
    if(aim.anchor){
      /* visée libre : on a posé le doigt loin du tank ; on tire depuis ce point-là
         (utile au bord de l'écran, où le doigt n'a plus la place de reculer) */
      var sp=screenPoint(evt);
      dx=aim.anchor.sx-sp.x; dy=sp.y-aim.anchor.sy; len=Math.sqrt(dx*dx+dy*dy);
    } else {
      /* lance-pierre : on tire vers l'arrière depuis le tank, l'action part à l'opposé du doigt */
      dx=t.x-pt.x; dy=pt.y-(t.y-s.h/2); len=Math.sqrt(dx*dx+dy*dy);
    }
    aim.pull={x:pt.x, y:pt.y};
    if(len<4) return;
    aim.a=Math.atan2(dy,dx);
    aim.p=clamp(len/AIM_MAX_LEN, 0.05, 1);
    aim.set=true;
    $('botsLockBtn').disabled=false;
    renderAimInfo();
  }
  canvas.addEventListener('pointerdown',function(evt){
    var d=currentDef(), t=myTank();
    if(view.rewatch || view.phase!=='aiming' || aim.locked || !t || !t.alive || t.frozen) return;
    if(!d){ setTurnStatus('👇 Choisis d’abord une action.'); return; }
    if(!d.aim) return;
    aim.dragging=true;
    var pw=canvasPoint(evt), s0=TANKS[t.type];
    /* au doigt, loin du tank : visée libre depuis le point touché (à la souris, le
       pointeur peut sortir du canvas, on garde le lance-pierre depuis le tank) */
    var near=Math.hypot(pw.x-t.x, pw.y-(t.y-s0.h/2)) < 70/cam.zoom+s0.w/2;
    if(near || evt.pointerType==='mouse') aim.anchor=null;
    else { var sp0=screenPoint(evt); aim.anchor={sx:sp0.x, sy:sp0.y, x:pw.x, y:pw.y}; }
    try{ canvas.setPointerCapture(evt.pointerId); }catch(e){}
    updateAimFrom(evt);
    evt.preventDefault();
  });
  canvas.addEventListener('pointermove',function(evt){ if(aim.dragging){ updateAimFrom(evt); evt.preventDefault(); } });
  function endDrag(){ if(aim.dragging){ aim.dragging=false; aim.pull=null; aim.anchor=null; renderActionBar(); } }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  /* ===================== REPLAY ===================== */
  function startReplay(msg){
    view.phase='resolving';
    $('botsRewatchBtn').hidden=true;
    aim.kind=null; aim.dragging=false;
    renderActionBar();
    /* on repart de l'état de début de tour envoyé par l'hôte */
    msg.start.forEach(function(st){
      var t=view.tanks.filter(function(x){ return x.seat===st.seat; })[0];
      if(t){ t.x=st.x; t.y=st.y; t.hp=st.hp; t.alive=st.alive; }
    });
    view.tanks.forEach(function(t){
      var k=msg.actions[t.seat];
      t.lastAction=k||null;
      var f=msg.final.tanks.filter(function(x){ return x.seat===t.seat; })[0];
      if(f && k && k!=='pass' && k!=='move') t.aim=f.aim;
    });
    lastTurn={msg:msg, grid:new Uint8Array(view.grid), tanks:JSON.parse(JSON.stringify(view.tanks)), crates:JSON.parse(JSON.stringify(view.crates||[])), mines:JSON.parse(JSON.stringify(view.mines||[])), goals:JSON.parse(JSON.stringify(view.goals||null))};
    view.replay={msg:msg, start:performance.now(), evIdx:0, kinds:projKinds(msg)};
    view.trails={};
    var names=[];
    view.tanks.forEach(function(t){
      if(!t.alive) return;
      var k=msg.actions[t.seat];
      names.push(t.name+' : '+(k?actionLabel(t,k):'rien'));
    });
    setTurnStatus('⚡ '+names.join(' · '));
  }
  /* les images du replay ne donnent que des numéros : on retrouve le type de chaque projectile */
  function projKinds(msg){
    var k={}; (msg.events||[]).forEach(function(e){ if(e.type==='proj'){ k[e.id]=e.k; k['o'+e.id]=e.o; } }); return k;
  }
  function actionLabel(t,k){
    var s=TANKS[t.type];
    if(k==='move') return 'saut'; if(k==='shot') return 'tir';
    if(k==='atk') return s.atk.name.toLowerCase(); if(k==='surv') return s.surv.name.toLowerCase();
    if(k==='spec') return (WEAPONS[t.weapon]||WEAPONS.drill).name.toLowerCase();
    if(k==='gad') return 'gadget bonus';
    return 'rien';
  }
  function stepReplay(now){
    var r=view.replay; if(!r) return;
    if(playStep(r, now, 1)) finishReplay(r.msg);
  }
  /* fait avancer une lecture (replay en direct, ou « revoir le tour ») ; true quand c'est fini */
  function playStep(r, now, speed){
    var msg=r.msg, frames=msg.frames;
    /* temps cumulé : un K.O. passe au ralenti (×0,35) pendant un peu moins d'une seconde */
    if(r.last===undefined){ r.last=r.start; r.tick=0; }
    if(r.holdMs>0){ r.holdMs-=Math.max(0, now-r.last); r.last=now; return false; }      /* arrêt sur image (hitStop) */
    var slow=(r.slowUntil && now<r.slowUntil) ? 0.35 : 1;
    r.tick+=Math.max(0, now-r.last)/1000*TPS*speed*slow; r.last=now;
    var tick=r.tick;
    /* événements arrivés à ce moment */
    while(r.evIdx<msg.events.length && msg.events[r.evIdx].t<=tick){
      (r.apply||applyEvent)(msg.events[r.evIdx]);
      r.evIdx++;
    }
    var last=frames[frames.length-1];
    if(tick>=last.t){
      while(r.evIdx<msg.events.length){ (r.apply||applyEvent)(msg.events[r.evIdx]); r.evIdx++; }
      return !(r.holdMs>0);      /* K.O. sur la dernière image : on la tient aussi */
    }
    var i=0;
    while(i<frames.length-1 && frames[i+1].t<=tick) i++;
    var a=frames[i], b=frames[Math.min(i+1,frames.length-1)];
    var f=b.t>a.t ? (tick-a.t)/(b.t-a.t) : 0;
    view.tanks.forEach(function(t,idx){
      t.x=a.k[idx*2]+(b.k[idx*2]-a.k[idx*2])*f;
      t.y=a.k[idx*2+1]+(b.k[idx*2+1]-a.k[idx*2+1])*f;
    });
    var projs=[], bmap={};
    for(var j=0;j<b.p.length;j+=3) bmap[b.p[j]]=[b.p[j+1],b.p[j+2]];
    for(j=0;j<a.p.length;j+=3){
      var id=a.p[j], ax=a.p[j+1], ay=a.p[j+2], nb=bmap[id];
      var pp=nb ? {x:ax+(nb[0]-ax)*f, y:ay+(nb[1]-ay)*f} : {x:ax, y:ay};
      pp.id=id; pp.k=(r.kinds&&r.kinds[id])||'shot'; pp.o=r.kinds ? r.kinds['o'+id] : undefined;
      var tr=view.trails[id]||(view.trails[id]=[]);
      var last=tr[tr.length-1];
      if(!last || Math.abs(last.x-pp.x)+Math.abs(last.y-pp.y)>2){ tr.push({x:pp.x, y:pp.y}); if(tr.length>14) tr.shift(); }
      projs.push(pp);
    }
    view.projs=projs;
    return false;
  }
  /* Revoir le dernier tour (×0,5) : on rejoue sur une copie de l'état d'avant le tour,
     sans toucher à la visée ni au tour en cours, puis on remet tout exactement comme avant. */
  var lastTurn=null;
  function startRewatch(){
    if(!lastTurn || view.replay || view.rewatch) return;
    var fromEnd=$('bots-screen-end').classList.contains('active');
    view.rewatch={msg:lastTurn.msg, start:performance.now(), evIdx:0, kinds:projKinds(lastTurn.msg), saved:{
      grid:view.grid, tanks:view.tanks, crates:view.crates, mines:view.mines, texts:view.texts, goals:view.goals, fromEnd:fromEnd}};
    view.grid=new Uint8Array(lastTurn.grid);
    view.tanks=keepVisual(JSON.parse(JSON.stringify(lastTurn.tanks)));
    view.crates=JSON.parse(JSON.stringify(lastTurn.crates||[]));
    view.mines=JSON.parse(JSON.stringify(lastTurn.mines||[])); view.holes=[];
    view.goals=JSON.parse(JSON.stringify(lastTurn.goals||null));
    view.domes=[]; view.dashSeats={}; view.x3={};
    view.trails={}; view.projs=[]; view.texts=[]; clearFx();
    aim.dragging=false;
    markAllDirty();
    if(fromEnd) gotoScreen('battle');
    updateRewatchBtn();
  }
  function endRewatch(){
    var r=view.rewatch; if(!r) return;
    view.rewatch=null;
    view.grid=r.saved.grid; view.tanks=r.saved.tanks; view.crates=r.saved.crates; view.mines=r.saved.mines||[]; view.holes=[]; view.texts=r.saved.texts||[]; view.goals=r.saved.goals||null;
    view.domes=[]; view.x3={};
    view.projs=[]; view.trails={};
    markAllDirty(); renderRoster();
    if(r.saved.fromEnd) gotoScreen('end');
    updateRewatchBtn();
  }
  function updateRewatchBtn(){
    $('botsRewatchBtn').hidden = !(lastTurn && !view.rewatch && view.phase==='aiming');
  }
  $('botsRewatchBtn').addEventListener('click', function(){ sfxToggle(); startRewatch(); });
  $('botsEndRewatchBtn').addEventListener('click', function(){ sfxToggle(); startRewatch(); });
  /* Replay pas fini quand la suite arrive (onglet en arrière-plan : l'animation
     est en pause) : on applique tout d'un coup, sinon le terrain restait
     dans son état d'avant le tour. */
  function flushReplay(){
    var r=view.replay; if(!r) return;
    while(r.evIdx<r.msg.events.length){ applyEvent(r.msg.events[r.evIdx], true); r.evIdx++; }
    finishReplay(r.msg);
  }
  /* zone de la frappe aérienne annoncée : bande rouge clignotante + avions */
  function drawStrikeZone(now){
    var z=view.strike; if(!z) return;
    var a=0.16+0.1*Math.sin(now/160);
    ctx.save();
    ctx.fillStyle='rgba(255,30,50,'+a+')'; ctx.fillRect(z.x-z.w/2, 0, z.w, H);
    ctx.strokeStyle='rgba(255,60,70,0.8)'; ctx.setLineDash([10,8]); ctx.lineWidth=2;
    ctx.strokeRect(z.x-z.w/2, 2, z.w, H-4); ctx.setLineDash([]);
    ctx.font='22px sans-serif'; ctx.textAlign='center';
    ctx.fillText('✈️', z.x-z.w/4+Math.sin(now/300)*6, 40); ctx.fillText('✈️', z.x+z.w/4-Math.sin(now/300)*6, 52);
    ctx.restore();
  }
  /* caisses de bonus (bois, icône, parachute quand elle vient de tomber) */
  var CRATE_ICO={hp:'❤️', double:'💥', reload:'🔋', shield:'🛡️'};
  function drawCrates(now){
    (view.crates||[]).forEach(function(c){
      ctx.save(); ctx.translate(c.x, c.y);
      if(c.fresh){
        ctx.strokeStyle='rgba(255,255,255,0.7)'; ctx.lineWidth=1;
        ctx.beginPath(); ctx.moveTo(-7,-7); ctx.lineTo(-12,-28); ctx.moveTo(7,-7); ctx.lineTo(12,-28); ctx.stroke();
        ctx.fillStyle='#e60012'; ctx.beginPath(); ctx.arc(0,-28,13,Math.PI,0); ctx.fill();
        ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(0,-28,13,Math.PI*1.35,Math.PI*1.65); ctx.lineTo(0,-28); ctx.fill();
      }
      var bob=Math.sin(now/300+c.id)*1;
      ctx.fillStyle='#b07a3c'; ctx.strokeStyle='#3a240c'; ctx.lineWidth=1.6;
      ctx.fillRect(-8,-8+bob,16,16); ctx.strokeRect(-8,-8+bob,16,16);
      ctx.strokeStyle='#6b4520'; ctx.beginPath(); ctx.moveTo(-8,-8+bob); ctx.lineTo(8,8+bob); ctx.moveTo(8,-8+bob); ctx.lineTo(-8,8+bob); ctx.stroke();
      ctx.font='11px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillText(CRATE_ICO[c.k==='trap' ? (c.look||'hp') : c.k]||'📦', 0, bob-16);
      ctx.restore();
    });
  }
  /* mine : disque sombre, piquants, voyant rouge qui clignote */
  function drawMineShape(c, x, y, now, k){
    c.save(); c.translate(x, y); c.scale(k,k);
    c.fillStyle='#2b2f36'; c.strokeStyle='#000'; c.lineWidth=1.2;
    c.beginPath(); c.arc(0,0,5,Math.PI,0); c.lineTo(6,1.5); c.lineTo(-6,1.5); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle='#8a929c'; c.lineWidth=1.2;
    [-0.6,0,0.6].forEach(function(a){ c.beginPath(); c.moveTo(Math.sin(a)*5, -Math.cos(a)*5); c.lineTo(Math.sin(a)*7.5, -Math.cos(a)*7.5); c.stroke(); });
    c.fillStyle=(Math.floor(now/350)%2) ? '#ff2a2a' : '#5a0a0a';
    c.beginPath(); c.arc(0,-2,1.5,0,Math.PI*2); c.fill();
    c.restore();
  }
  function drawMines(now){
    (view.mines||[]).forEach(function(mn){ drawMineShape(ctx, mn.x, mn.y, now+mn.id*170, 1); });
  }
  function drawHoles(dt, now){
    view.holes=(view.holes||[]).filter(function(h){ h.life-=dt; return h.life>0; });
    view.holes.forEach(function(h){
      var f=h.life/h.max, r=26+10*Math.sin(now/90);
      ctx.save(); if(h.z>1){ ctx.translate(h.x*(1-h.z), h.y*(1-h.z)); ctx.scale(h.z, h.z); }
      var gr=ctx.createRadialGradient(h.x,h.y,2,h.x,h.y,170);
      gr.addColorStop(0,'rgba(40,0,70,0.35)'); gr.addColorStop(1,'rgba(40,0,70,0)');
      ctx.fillStyle=gr; ctx.beginPath(); ctx.arc(h.x,h.y,170,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='rgba(190,130,255,0.8)'; ctx.lineWidth=2;
      for(var i=0;i<4;i++){
        var a0=now/(160-i*20)+i*1.6;
        ctx.beginPath(); ctx.arc(h.x,h.y,r+i*18*f,a0,a0+2.2); ctx.stroke();
      }
      var core=ctx.createRadialGradient(h.x,h.y,1,h.x,h.y,r);
      core.addColorStop(0,'#000'); core.addColorStop(0.55,'rgba(10,0,25,0.95)'); core.addColorStop(1,'rgba(120,60,220,0)');
      ctx.fillStyle=core; ctx.beginPath(); ctx.arc(h.x,h.y,r,0,Math.PI*2); ctx.fill();
      ctx.restore();
    });
  }
  /* roi de la colline : colonne dorée au centre, sur toute la hauteur (tous les étages comptent) */
  /* défi « Grimpe ! » : le drapeau à atteindre */
  function drawFlag(now){
    var f=view.chal && view.chal.flag; if(!f) return;
    ctx.save();
    var gr=ctx.createRadialGradient(f.x, f.y-10, 4, f.x, f.y-10, 46);
    gr.addColorStop(0,'rgba(255,230,0,'+(0.28+0.1*Math.sin(now/300))+')'); gr.addColorStop(1,'rgba(255,230,0,0)');
    ctx.fillStyle=gr; ctx.beginPath(); ctx.arc(f.x, f.y-10, 46, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle='#ddd'; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x, f.y-46); ctx.stroke();
    var wv=Math.sin(now/180)*3;
    ctx.fillStyle='#ff3344'; ctx.beginPath(); ctx.moveTo(f.x+1, f.y-46); ctx.quadraticCurveTo(f.x+14, f.y-42+wv, f.x+26, f.y-38); ctx.quadraticCurveTo(f.x+14, f.y-34+wv, f.x+1, f.y-30); ctx.closePath(); ctx.fill();
    ctx.font='bold 11px Oswald, sans-serif'; ctx.textAlign='center'; ctx.fillStyle='#FFE600';
    ctx.fillText('ARRIVÉE', f.x, f.y-52);
    ctx.restore();
  }
  /* la Coupe (entière) et un de ses morceaux */
  function drawCupShape(g, now){
    g.fillStyle='#ffd23a'; g.strokeStyle='#6b4a00'; g.lineWidth=1.5; g.lineJoin='round';
    g.beginPath(); g.moveTo(-9,-14); g.lineTo(9,-14); g.quadraticCurveTo(9,0,2,2); g.lineTo(2,6); g.lineTo(6,9); g.lineTo(-6,9); g.lineTo(-2,6); g.lineTo(-2,2); g.quadraticCurveTo(-9,0,-9,-14); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.arc(-10,-8,4,Math.PI*0.5,Math.PI*1.5); g.stroke(); g.beginPath(); g.arc(10,-8,4,-Math.PI*0.5,Math.PI*0.5); g.stroke();
    g.fillStyle='rgba(255,255,255,'+(0.5+0.4*Math.sin(now/200))+')'; g.fillRect(-5,-11,2,7);
  }
  var SHARDS=[[[-9,-7],[3,-9],[8,-1],[1,7],[-6,5]],[[-7,-8],[8,-6],[5,3],[-2,8],[-8,1]],[[-3,-9],[7,-4],[8,6],[-4,7],[-8,-2]],[[-8,-4],[0,-9],[8,-3],[4,8],[-5,6]]];
  function drawShard(g, i, now){
    g.fillStyle='#ffd23a'; g.strokeStyle='#6b4a00'; g.lineWidth=1.5; g.lineJoin='round';
    g.beginPath(); SHARDS[i%4].forEach(function(p, j){ if(j) g.lineTo(p[0],p[1]); else g.moveTo(p[0],p[1]); }); g.closePath(); g.fill(); g.stroke();
    g.fillStyle='rgba(255,255,255,'+(0.5+0.4*Math.sin(now/200+i))+')'; g.fillRect(-3,-4,2,6);
  }
  function drawBeacon(g, on, now){
    g.strokeStyle='#000'; g.lineWidth=1.5; g.lineJoin='round';
    if(on){ var gr=g.createLinearGradient(0,-50,0,-260); gr.addColorStop(0,'rgba(95,240,255,0.45)'); gr.addColorStop(1,'rgba(95,240,255,0)'); g.fillStyle=gr; g.beginPath(); g.moveTo(-5,-48); g.lineTo(-26,-260); g.lineTo(26,-260); g.lineTo(5,-48); g.closePath(); g.fill(); }
    g.fillStyle='#4a505c'; g.beginPath(); g.moveTo(-9,0); g.lineTo(9,0); g.lineTo(5,-7); g.lineTo(-5,-7); g.closePath(); g.fill(); g.stroke();
    g.fillStyle='#aab0bb'; g.fillRect(-2,-36,4,30); g.strokeRect(-2,-36,4,30);
    g.save(); if(on){ g.shadowColor='#5ff0ff'; g.shadowBlur=14; }
    g.fillStyle=on ? '#5ff0ff' : (Math.floor(now/500)%2 ? '#ff4a3a' : '#5a1712'); g.beginPath(); g.arc(0,-43,7,0,Math.PI*2); g.fill(); g.stroke(); g.restore();
  }
  function goalGlow(x, y, r, now){
    var gr=ctx.createRadialGradient(x, y, 3, x, y, r);
    gr.addColorStop(0,'rgba(255,230,0,'+(0.42+0.14*Math.sin(now/300))+')'); gr.addColorStop(1,'rgba(255,230,0,0)');
    ctx.fillStyle=gr; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI*2); ctx.fill();
  }
  function goalLabel(txt, x, y, col){
    ctx.font='bold 12px Oswald, sans-serif'; ctx.textAlign='center'; ctx.lineWidth=3; ctx.lineJoin='round'; ctx.strokeStyle='#000';
    ctx.strokeText(txt, x, y); ctx.fillStyle=col||'#FFE600'; ctx.fillText(txt, x, y);
  }
  /* chapitre 2 : morceaux, Coupe, base, balises, zone sûre, boucliers, cible à abattre */
  function drawGoals(now){
    var gl=view.goals; if(!gl) return;
    ctx.save();
    if(gl.zone){
      var z=gl.zone, l=z.x-z.w/2, r=z.x+z.w/2;
      ctx.fillStyle='rgba(150,40,210,'+(0.26+0.06*Math.sin(now/300))+')';
      if(l>0) ctx.fillRect(0,0,l,H); if(r<W) ctx.fillRect(r,0,W-r,H);
      ctx.strokeStyle='#d38cff'; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(l,0); ctx.lineTo(l,H); ctx.moveTo(r,0); ctx.lineTo(r,H); ctx.stroke();
      if(z.next<z.w){ ctx.strokeStyle='rgba(255,255,255,0.65)'; ctx.lineWidth=2; ctx.setLineDash([6,8]); ctx.beginPath(); ctx.moveTo(z.x-z.next/2,0); ctx.lineTo(z.x-z.next/2,H); ctx.moveTo(z.x+z.next/2,0); ctx.lineTo(z.x+z.next/2,H); ctx.stroke(); ctx.setLineDash([]); }
    }
    if(gl.home){
      var h=gl.home, me=myTank(), got=me && me.carry;
      if(got) goalGlow(h.x, h.y-8, 60, now);
      ctx.fillStyle='#2E6FF2'; ctx.strokeStyle='#000'; ctx.lineWidth=1.5; ctx.fillRect(h.x-26, h.y-3, 52, 6); ctx.strokeRect(h.x-26, h.y-3, 52, 6);
      ctx.fillStyle='#FFE600'; for(var i=0;i<5;i++) ctx.fillRect(h.x-23+i*10, h.y-2, 5, 4);
      ctx.strokeStyle='#ddd'; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(h.x-22, h.y-3); ctx.lineTo(h.x-22, h.y-46); ctx.stroke();
      var wv=Math.sin(now/180)*3; ctx.fillStyle='#2E6FF2'; ctx.beginPath(); ctx.moveTo(h.x-21, h.y-46); ctx.quadraticCurveTo(h.x-10, h.y-42+wv, h.x+2, h.y-38); ctx.quadraticCurveTo(h.x-10, h.y-34+wv, h.x-21, h.y-30); ctx.closePath(); ctx.fill();
      goalLabel('TA BASE', h.x-10, h.y-52, got ? '#FFE600' : '#9ec2ff');
    }
    (gl.beacons||[]).forEach(function(b, i){
      ctx.save(); ctx.translate(b.x, b.y); drawBeacon(ctx, b.on, now); ctx.restore();
      goalLabel('BALISE '+(i+1), b.x, b.y-56, b.on ? '#5ff0ff' : '#ffb0a8');
    });
    (gl.items||[]).forEach(function(o){
      var y=o.y+Math.sin(now/350+o.id)*3-4;
      goalGlow(o.x, y, 34, now);
      ctx.save(); ctx.translate(o.x, y); if(o.k==='cup') drawCupShape(ctx, now); else { ctx.rotate(Math.sin(now/700+o.id)*0.25); drawShard(ctx, o.id, now); } ctx.restore();
      if(o.k==='cup') goalLabel('LA COUPE', o.x, y-20);
    });
    view.tanks.forEach(function(t){
      if(!t.alive) return;
      var s=TANKS[t.type];
      if(t.carry){ ctx.save(); ctx.translate(t.x, t.y-s.h/2-54+Math.sin(now/300)*2); ctx.scale(0.9,0.9); drawCupShape(ctx, now); ctx.restore(); }
      if(t.inv) drawDome(t.x, t.y-2, Math.max(s.w, s.h)*0.72+6, 0.95, now);
      else if(t.num || t.vip || t.gen){ var ay=t.y-s.h/2-42-(s.tall||0)+Math.sin(now/200)*3; ctx.fillStyle='#ff3344'; ctx.strokeStyle='#000'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(t.x-9, ay-12); ctx.lineTo(t.x+9, ay-12); ctx.lineTo(t.x, ay); ctx.closePath(); ctx.stroke(); ctx.fill(); }
    });
    ctx.restore();
  }
  /* l'objectif du défi et l'état de sa condition, toujours affichés au-dessus du combat */
  function goalInfo(){
    var c=view.chal, ch=chalById(c.id), gl=view.goals||{}, me=myTank()||{}, out=[];
    var vip=view.tanks.filter(function(t){ return t.vip; })[0], base=view.tanks.filter(function(t){ return t.base; })[0];
    var head={destroy:chapterOf(ch)>1 ? 'Détruis tous les bots' : 'Détruis toutes les cibles', survive:'Survis', koth:'5 points dans la zone du roi', reach:'Atteins le drapeau 🚩', protect:'Détruis-les, protège l’allié',
      collect:'Ramasse les morceaux de la Coupe', capture:'Vole la Coupe, ramène-la à ta base', defend:'Protège la génératrice', beacons:'Allume toutes les balises', vip:'Détruis '+(vip ? vip.name : 'la cible')}[c.goal]||'';
    if(c.limit) return ['🎯 '+head+' — tour '+view.turn+' / '+c.limit, ''];
    if(c.wave) out.push('⚔️ Vague '+c.wave+' / '+c.waves);
    if(base) out.push('🔋 '+(+base.hp||0)+' / '+maxHp(base)+' PV');
    if(ch.ammo) out.push('🔸 Obus restants : '+(+c.ammo||0)+' / '+ch.ammo);
    if(ch.parts) out.push('🧩 '+(c.parts-(gl.items||[]).length)+' / '+c.parts+' morceaux');
    if(ch.goal==='capture') out.push(me.carry ? '🏆 Tu l’as ! Rentre à ta base' : '🏆 La Coupe t’attend là-bas');
    if(gl.beacons && gl.beacons.length) out.push('📡 '+gl.beacons.filter(function(b){ return b.on; }).length+' / '+gl.beacons.length+' allumées');
    if(view.tanks.some(function(t){ return t.civil; })) out.push('🙈 Épargne les civils');
    if(ch.morph) out.push('🎭 Au prochain tour : '+c.next);
    if(ch.drain) out.push('🩸 −'+ch.drain+' PV par tour : attaque pour te réparer');
    if(ch.order){ var cu=view.tanks.filter(function(t){ return t.num && t.alive; })[0]; if(cu) out.push('🔢 Seul vulnérable : le n° '+cu.num); }
    if(ch.zone) out.push('☣️ Finis ton tour dans la zone');
    if(c.id==='b12') out.push('👯 Détruis-les presque ensemble');
    if(ch.hearts && me.heart) out.push(heartRow(me));
    if(ch.callAt){ var gn=view.tanks.filter(function(t){ return t.gen && t.alive; }).length; out.push(gn ? '🛡️ Bouclier : '+gn+' génératrice'+(gn>1?'s':'') : '💥 Bouclier tombé'); }
    if(gl.bomb && !gl.bomb.done) out.push('💣 '+(gl.bomb.seat===botsMySeat ? 'Tu l’as ! Touche un ennemi' : 'Chez l’ennemi')+' · saute dans '+gl.bomb.left+' tour'+(gl.bomb.left>1 ? 's' : ''));
    if(c.rule){ out.push(ROULETTE[c.rule].ico+' '+ROULETTE[c.rule].name+' : '+ROULETTE[c.rule].tip); out.push('Ensuite : '+ROULETTE[c.nextRule].ico); }
    if(c.crowd!==undefined) out.push('👏 Public : '+(c.crowd>0 ? '+' : '')+c.crowd);
    if(gl.crush) out.push(gl.crush.stun>0 ? '🔧 Broyeuse bloquée' : '⚙️ Tire dans le moteur rouge pour la bloquer');
    if(gl.magnet) out.push(gl.magnet.on ? '🧲 L’aimant s’allume CE tour' : '🧲 Aimant au prochain tour');
    if(gl.switches){ var off=gl.switches.filter(function(q){ return !q.on; }).length; out.push(off ? '🔒 Interrupteurs : '+(gl.switches.length-off)+' / '+gl.switches.length : '🔓 Armure ouverte : encore '+(c.open||1)+' tour'+(c.open>1 ? 's' : '')); }
    else if(ch.boss && ch.boss.pulse) out.push(c.open ? '💗 Cœur à nu : tire !' : '🛡️ Cœur protégé');
    if(vip && !vip.inv) out.push('❤️ '+(+vip.hp||0)+' / '+maxHp(vip)+' PV');
    return ['🎯 '+head, out.join(' · ')];
  }
  function drawGoalBar(){
    var el=$('botsGoal'), on=!!(view.chal && view.phase!=='ended' && view.phase!=='intro');
    if(el.hidden===on) el.hidden=!on;
    if(!on) return;
    var g=goalInfo(), k=g.join('|'); if(el._k===k) return; el._k=k;
    el.children[0].textContent=g[0]; el.children[1].textContent=g[1];
  }
  function drawHill(now){
    var z=view.hill; if(!z) return;
    ctx.save();
    var gr=ctx.createLinearGradient(z.x-z.w/2,0,z.x+z.w/2,0);
    gr.addColorStop(0,'rgba(255,215,0,0)'); gr.addColorStop(0.5,'rgba(255,215,0,'+(0.16+0.05*Math.sin(now/400))+')'); gr.addColorStop(1,'rgba(255,215,0,0)');
    ctx.fillStyle=gr; ctx.fillRect(z.x-z.w/2,0,z.w,H);
    ctx.strokeStyle='rgba(255,215,0,0.7)'; ctx.setLineDash([6,8]); ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(z.x-z.w/2,0); ctx.lineTo(z.x-z.w/2,H); ctx.moveTo(z.x+z.w/2,0); ctx.lineTo(z.x+z.w/2,H); ctx.stroke();
    ctx.setLineDash([]); ctx.font='bold 12px Oswald, sans-serif'; ctx.textAlign='center'; ctx.fillStyle='#FFD700';
    ctx.fillText('👑 ZONE DU ROI', z.x, 52);
    ctx.font='11px Oswald, sans-serif'; ctx.fillStyle='rgba(255,230,120,0.9)';
    ctx.fillText('+1 point par tour fini ici', z.x, 66);
    ctx.restore();
  }
  /* roi de la colline : le tableau des points de chacun, en haut à droite */
  function drawKothBoard(){
    if(!view.hill || view.phase==='ended' || !view.tanks.length) return;
    var pts=view.koth||{}, list=view.tanks.slice().sort(function(a,b){ return (pts[b.seat]||0)-(pts[a.seat]||0); });
    var bw=150, rh=17, bh=24+list.length*rh, x0=W-bw-8, y0=6;
    ctx.save();
    ctx.fillStyle='rgba(0,0,0,0.62)'; ctx.fillRect(x0, y0, bw, bh);
    ctx.font='bold 12px Oswald, sans-serif'; ctx.textAlign='left'; ctx.fillStyle='#FFD700';
    ctx.fillText('👑 POINTS (premier à '+KOTH_WIN+')', x0+8, y0+16);
    list.forEach(function(t, i){
      var y=y0+24+i*rh, n=pts[t.seat]||0, col=tankColor(t);
      ctx.globalAlpha=t.alive ? 1 : 0.45;
      ctx.fillStyle=col; ctx.fillRect(x0+8, y+3, 8, 8);
      ctx.font=(t.seat===botsMySeat ? 'bold ' : '')+'11px Oswald, sans-serif'; ctx.fillStyle='#fff';
      var nm=t.name.length>11 ? t.name.slice(0,10)+'…' : t.name;
      ctx.fillText(nm+(t.seat===botsMySeat && nm!=='Toi' ? ' (toi)' : ''), x0+20, y+11);
      for(var k=0;k<KOTH_WIN;k++){
        ctx.fillStyle= k<n ? '#FFD700' : 'rgba(255,255,255,0.18)';
        ctx.fillRect(x0+bw-8-(KOTH_WIN-k)*9, y+3, 7, 8);
      }
    });
    ctx.restore();
  }
  /* indicateur de vent en haut de l'écran */
  function drawWind(){
    var w=view.wind||0;
    if(!w || view.phase==='ended') return;
    var aw=Math.abs(w), dir=w>0?1:-1, name=windName(w), now=performance.now();
    var col = aw<0.55 ? '#9ad7ff' : aw<1.1 ? '#ffd34d' : '#ff5a4a';
    ctx.save();
    /* traînées qui balaient l'écran, plus nombreuses et plus rapides quand ça souffle fort */
    var n=Math.round(4+aw*14), sp=120+aw*420;
    ctx.strokeStyle='rgba(255,255,255,'+(0.08+aw*0.08).toFixed(2)+')'; ctx.lineWidth=1.5;
    for(var i=0;i<n;i++){
      var yy=(i*97+37)%(H-60)+30, off=((now/1000*sp)+i*173)%(W+200)-100, x=dir>0 ? off : W-off, L=18+aw*40;
      ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x-dir*L, yy); ctx.stroke();
    }
    /* bandeau : force et sens */
    var cx=W/2, len=24+Math.min(1.6,aw)*55;
    ctx.fillStyle='rgba(0,0,0,0.6)'; ctx.fillRect(cx-80, 6, 160, 34);
    ctx.font='bold 11px Oswald, sans-serif'; ctx.textAlign='center'; ctx.fillStyle=col;
    ctx.fillText('VENT '+name+' · '+Math.round(aw*10), cx, 18);
    ctx.strokeStyle=col; ctx.lineWidth=aw>=1.1?4:3; ctx.lineCap='round';
    ctx.beginPath(); ctx.moveTo(cx-dir*len/2, 30); ctx.lineTo(cx+dir*len/2, 30); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx+dir*len/2, 30); ctx.lineTo(cx+dir*(len/2-7), 25); ctx.moveTo(cx+dir*len/2, 30); ctx.lineTo(cx+dir*(len/2-7), 35); ctx.stroke();
    ctx.restore();
  }
  /* éclairs de l'arc électrique */
  function drawBolts(dt){
    view.bolts=(view.bolts||[]).filter(function(b){ b.life-=dt; return b.life>0; });
    view.bolts.forEach(function(b){
      ctx.save(); ctx.globalAlpha=Math.min(1,b.life/0.25);
      (b.siphon ? [['rgba(120,255,140,0.45)',8],['#eaffea',2]] : [['rgba(120,220,255,0.45)',7],['#e8fbff',2]]).forEach(function(st){
        ctx.strokeStyle=st[0]; ctx.lineWidth=st[1]; ctx.lineJoin='round';
        ctx.beginPath();
        for(var i=0;i<b.pts.length-1;i++){
          var p0=b.pts[i], p1=b.pts[i+1];
          if(i===0) ctx.moveTo(p0[0],p0[1]);
          for(var k=1;k<=6;k++){
            var f=k/6, jx=(k<6?(Math.random()-0.5)*14:0), jy=(k<6?(Math.random()-0.5)*14:0);
            ctx.lineTo(p0[0]+(p1[0]-p0[0])*f+jx, p0[1]+(p1[1]-p0[1])*f+jy);
          }
        }
        ctx.stroke();
      });
      ctx.restore();
    });
  }

  /* ===================== PROJECTILES : un dessin et une traînée par arme ===================== */
  function trailLine(c, tr, p, col, wd, n){
    var pts=tr.slice(-(n||tr.length)).concat([p]);
    if(pts.length<2) return;
    c.save(); c.lineCap='round'; c.lineJoin='round';
    for(var i=1;i<pts.length;i++){
      var a=i/pts.length;
      c.strokeStyle=col.replace('A', (a*0.8).toFixed(2)); c.lineWidth=wd*a;
      c.beginPath(); c.moveTo(pts[i-1].x, pts[i-1].y); c.lineTo(pts[i].x, pts[i].y); c.stroke();
    }
    c.restore();
  }
  function heading(tr, p){ var q=tr[tr.length-2]||tr[0]; return q ? Math.atan2(p.y-q.y, p.x-q.x) : Math.PI/2; }
  function ball(c, x, y, r, fill, line){ c.fillStyle=fill; c.strokeStyle=line||'#000'; c.lineWidth=1.6; c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.fill(); c.stroke(); }
  function drawProj(c, p, tr, now){
    var k=p.k, a, i;
    c.save();
    if(X3SHOT.test(k)){ if(k==='missile') trailLine(c, tr, p, 'rgba(255,170,90,A)', 6, 10); else if(k==='nuke'){ trailLine(c, tr, p, 'rgba(255,77,242,A)', 17, 14); trailLine(c, tr, p, 'rgba(255,226,120,A)', 8, 9); } else if(k==='comet'){ trailLine(c, tr, p, 'rgba(255,90,20,A)', 34, 18); trailLine(c, tr, p, 'rgba(255,226,120,A)', 16, 12); } CG.botsBoss.shell(c, p, k, now); }
    else if(k==='pearl'){
      trailLine(c, tr, p, 'rgba(160,60,255,A)', 5, 8);
      var pg=c.createRadialGradient(p.x-1,p.y-1,0,p.x,p.y,6);
      pg.addColorStop(0,'#e8d0ff'); pg.addColorStop(0.5,'#7a2cd6'); pg.addColorStop(1,'#1d0640');
      c.fillStyle=pg; c.beginPath(); c.arc(p.x,p.y,5,0,Math.PI*2); c.fill();
    } else if(k==='hook'){
      var ow=findViewTank(p.o);
      if(ow){ c.strokeStyle='rgba(60,40,20,0.9)'; c.lineWidth=1.6; c.beginPath(); c.moveTo(ow.x, ow.y-4); c.lineTo(p.x, p.y); c.stroke(); }
      c.strokeStyle='#d8dce4'; c.lineWidth=2.2; c.beginPath(); c.arc(p.x, p.y, 4, 0.3, Math.PI-0.3); c.stroke();
      c.beginPath(); c.moveTo(p.x, p.y+4); c.lineTo(p.x, p.y-5); c.stroke();
    } else if(k==='plasma'){
      trailLine(c, tr, p, 'rgba(60,200,255,A)', 6);
      c.shadowColor='#40d0ff'; c.shadowBlur=10; ball(c,p.x,p.y,3,'#e8fbff','#40d0ff');
    } else if(k==='orb'){
      trailLine(c, tr, p, 'rgba(170,90,255,A)', 8, 8);
      var og=c.createRadialGradient(p.x,p.y,0,p.x,p.y,10);
      og.addColorStop(0,'#fff'); og.addColorStop(0.35,'#c08cff'); og.addColorStop(1,'rgba(120,40,255,0)');
      c.fillStyle=og; c.beginPath(); c.arc(p.x,p.y,10,0,Math.PI*2); c.fill();
      c.strokeStyle='rgba(230,200,255,0.8)'; c.lineWidth=1.2;
      for(i=0;i<2;i++){ a=now/150+i*Math.PI; c.beginPath(); c.arc(p.x,p.y,7,a,a+1.6); c.stroke(); }
    } else if(k==='laser'){
      trailLine(c, tr, p, 'rgba(255,40,60,A)', 9);
      trailLine(c, tr, p, 'rgba(255,230,230,A)', 3);
      c.shadowColor='#ff2040'; c.shadowBlur=12; ball(c,p.x,p.y,3,'#fff','#ff2040');
    } else if(k==='sniper'){
      trailLine(c, tr, p, 'rgba(255,255,255,A)', 2.5, 6);
      ball(c,p.x,p.y,2.2,'#fff');
    } else if(k==='napalm' || k==='fire'){
      trailLine(c, tr, p, 'rgba(255,120,20,A)', k==='fire'?6:10, 8);
      var r=k==='fire'?3.5:6, fl=c.createRadialGradient(p.x,p.y,0,p.x,p.y,r*1.8);
      fl.addColorStop(0,'#fff6b0'); fl.addColorStop(0.45,'#ffb020'); fl.addColorStop(1,'rgba(255,40,0,0)');
      c.fillStyle=fl; c.beginPath(); c.arc(p.x,p.y,r*1.8,0,Math.PI*2); c.fill();
    } else if(k==='mega'){
      trailLine(c, tr, p, 'rgba(60,60,60,A)', 10);
      ball(c,p.x,p.y,8.5,'#1b1d22');
      c.fillStyle='#e60012'; c.fillRect(p.x-8,p.y-1.6,16,3.2);
      c.fillStyle='rgba(255,255,255,0.5)'; c.beginPath(); c.arc(p.x-3,p.y-3.5,2.2,0,Math.PI*2); c.fill();
      c.fillStyle=(Math.floor(now/80)%2)?'#ffe600':'#ff6a00'; c.beginPath(); c.arc(p.x+2,p.y-10,2.2,0,Math.PI*2); c.fill();
    } else if(k==='heavy'){
      trailLine(c, tr, p, 'rgba(255,140,40,A)', 8);
      c.shadowColor='#ff8a20'; c.shadowBlur=10; ball(c,p.x,p.y,6.5,'#3a2f28');
    } else if(k==='roller'){
      trailLine(c, tr, p, 'rgba(150,120,90,A)', 6, 6);
      a=now/60;
      ball(c,p.x,p.y,7,'#8b929c');
      c.strokeStyle='#2a2d33'; c.lineWidth=1.4;
      for(i=0;i<4;i++){ var aa=a+i*Math.PI/2; c.beginPath(); c.moveTo(p.x+Math.cos(aa)*7,p.y+Math.sin(aa)*7); c.lineTo(p.x+Math.cos(aa)*10,p.y+Math.sin(aa)*10); c.stroke(); }
      c.fillStyle='rgba(255,255,255,0.6)'; c.beginPath(); c.arc(p.x-2.5,p.y-2.5,2,0,Math.PI*2); c.fill();
    } else if(k==='bounce'){
      trailLine(c, tr, p, 'rgba(255,160,60,A)', 5, 6);
      ball(c,p.x,p.y,5.5,'#ff8a1f');
      c.strokeStyle='#000'; c.lineWidth=1; c.beginPath(); c.moveTo(p.x-5.5,p.y); c.lineTo(p.x+5.5,p.y); c.moveTo(p.x,p.y-5.5); c.lineTo(p.x,p.y+5.5); c.stroke();
    } else if(k==='drill'){
      trailLine(c, tr, p, 'rgba(200,155,110,A)', 6, 6);
      a=heading(tr,p);
      c.translate(p.x,p.y); c.rotate(a);
      c.fillStyle='#c9ccd3'; c.strokeStyle='#000'; c.lineWidth=1.3;
      c.beginPath(); c.moveTo(9,0); c.lineTo(-5,-5); c.lineTo(-5,5); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle='#555'; var sp=(now/40)%4;
      for(i=0;i<3;i++){ c.beginPath(); c.moveTo(-3+i*4-sp,-4+i*1.2); c.lineTo(-1+i*4-sp,4-i*1.2); c.stroke(); }
    } else if(k==='air'){
      trailLine(c, tr, p, 'rgba(200,200,200,A)', 4, 6);
      c.translate(p.x,p.y); c.rotate(heading(tr,p)-Math.PI/2);
      c.fillStyle='#3d4a2e'; c.strokeStyle='#000'; c.lineWidth=1.2;
      c.beginPath(); c.moveTo(0,9); c.lineTo(-4,2); c.lineTo(-4,-6); c.lineTo(4,-6); c.lineTo(4,2); c.closePath(); c.fill(); c.stroke();
      c.fillStyle='#8a1c1c'; c.fillRect(-6,-8,12,3);
    } else if(k==='pellet' || k==='frag' || k==='burst'){
      trailLine(c, tr, p, k==='burst'?'rgba(255,200,60,A)':'rgba(220,220,220,A)', 3, 4);
      ball(c,p.x,p.y,k==='burst'?3:2.4,k==='burst'?'#ffd34d':'#d9d9d9');
    } else if(k==='meteor'){
      trailLine(c, tr, p, 'rgba(255,120,20,A)', 14, 14);
      trailLine(c, tr, p, 'rgba(255,230,120,A)', 5, 8);
      ball(c,p.x,p.y,7.5,'#5a3a2a');
      c.fillStyle='#8a5a3a'; c.beginPath(); c.arc(p.x-2,p.y-2,2.5,0,Math.PI*2); c.fill();
    } else if(k==='thunder'){
      c.strokeStyle='rgba(200,230,255,0.9)'; c.lineWidth=3; c.shadowColor='#bfe4ff'; c.shadowBlur=14; c.beginPath();
      c.moveTo(p.x, 0); for(var ly=0; ly<p.y; ly+=24){ c.lineTo(p.x+(Math.random()-0.5)*18, ly); } c.lineTo(p.x, p.y); c.stroke();
      ball(c,p.x,p.y,4,'#fff','#9ad7ff');
    } else if(k==='mortar'){
      trailLine(c, tr, p, 'rgba(255,190,120,A)', 4, 6);
      a=heading(tr,p); c.translate(p.x,p.y); c.rotate(a);
      c.fillStyle='#55602f'; c.strokeStyle='#000'; c.lineWidth=1.2;
      c.beginPath(); c.moveTo(6,0); c.quadraticCurveTo(3,-3.5,-3,-3.2); c.lineTo(-3,3.2); c.quadraticCurveTo(3,3.5,6,0); c.fill(); c.stroke();
      c.fillStyle='#2a2f18'; c.fillRect(-6,-3,3,6);
    } else if(k==='homing'){
      trailLine(c, tr, p, 'rgba(200,200,200,A)', 7, 12);
      trailLine(c, tr, p, 'rgba(255,170,60,A)', 3, 5);
      a=heading(tr,p); c.translate(p.x,p.y); c.rotate(a);
      c.fillStyle='#e8ecf2'; c.strokeStyle='#000'; c.lineWidth=1.1;
      c.beginPath(); c.moveTo(8,0); c.lineTo(3,-2.6); c.lineTo(-6,-2.6); c.lineTo(-6,2.6); c.lineTo(3,2.6); c.closePath(); c.fill(); c.stroke();
      c.fillStyle='#e60012'; c.beginPath(); c.moveTo(8,0); c.lineTo(4,-2.4); c.lineTo(4,2.4); c.closePath(); c.fill();
      c.fillStyle='#333'; c.beginPath(); c.moveTo(-6,-2.6); c.lineTo(-9,-5); c.lineTo(-4,-2.6); c.moveTo(-6,2.6); c.lineTo(-9,5); c.lineTo(-4,2.6); c.fill();
      c.fillStyle=(Math.floor(now/90)%2)?'#ff3355':'#ffe600'; c.beginPath(); c.arc(0,0,1.2,0,Math.PI*2); c.fill();
    } else if(k==='mine'){
      trailLine(c, tr, p, 'rgba(255,80,60,A)', 3, 5);
      drawMineShape(c, p.x, p.y, now, 1);
    } else if(k==='hole'){
      trailLine(c, tr, p, 'rgba(150,80,255,A)', 7, 10);
      var hg=c.createRadialGradient(p.x,p.y,1,p.x,p.y,9); hg.addColorStop(0,'#000'); hg.addColorStop(0.6,'#2a0a4a'); hg.addColorStop(1,'rgba(170,90,255,0)');
      c.fillStyle=hg; c.beginPath(); c.arc(p.x,p.y,9,0,Math.PI*2); c.fill();
      c.strokeStyle='rgba(200,150,255,0.9)'; c.lineWidth=1.2; c.beginPath(); c.arc(p.x,p.y,6,now/80,now/80+4); c.stroke();
    } else if(k==='quake'){
      trailLine(c, tr, p, 'rgba(170,120,70,A)', 6, 8);
      ball(c,p.x,p.y,6,'#7a5230');
      c.strokeStyle='#ffd34d'; c.lineWidth=1.4; c.beginPath(); c.moveTo(p.x-4,p.y-2); c.lineTo(p.x-1,p.y+1); c.lineTo(p.x+1,p.y-1.5); c.lineTo(p.x+4,p.y+2); c.stroke();
    } else if(k==='cryo'){
      trailLine(c, tr, p, 'rgba(160,230,255,A)', 7, 10);
      c.shadowColor='#9ae6ff'; c.shadowBlur=10;
      ball(c,p.x,p.y,5.5,'#dff8ff','#3aa0d0');
      c.strokeStyle='#3aa0d0'; c.lineWidth=1;
      for(i=0;i<3;i++){ var fa=now/200+i*Math.PI/3; c.beginPath(); c.moveTo(p.x-Math.cos(fa)*4.5,p.y-Math.sin(fa)*4.5); c.lineTo(p.x+Math.cos(fa)*4.5,p.y+Math.sin(fa)*4.5); c.stroke(); }
    } else if(k==='cluster'){
      trailLine(c, tr, p, 'rgba(255,255,255,A)', 5, 8);
      ball(c,p.x,p.y,5.5,'#e60012');
      c.fillStyle='#fff'; for(i=0;i<4;i++){ var ca=now/120+i*Math.PI/2; c.beginPath(); c.arc(p.x+Math.cos(ca)*3,p.y+Math.sin(ca)*3,1.1,0,Math.PI*2); c.fill(); }
    } else {
      trailLine(c, tr, p, 'rgba(255,230,0,A)', 5, 8);
      ball(c,p.x,p.y,4,'#FFE600');
    }
    c.restore();
  }

  /* ===================== SONS DU COMBAT (synthétisés, comme ceux des menus) ===================== */
  var sndLast={};
  function bAudio(){ var A=window.CGAudio; return (A && A.ctx && A.ctx.state==='running' && !(A.isMuted && A.isMuted())) ? A : null; }
  function bTone(f0, f1, dur, type, vol, delay){
    var A=bAudio(); if(!A) return;
    var c=A.ctx, t0=c.currentTime+(delay||0), o=c.createOscillator(), gn=c.createGain();
    o.type=type||'square'; o.frequency.setValueAtTime(f0,t0); if(f1) o.frequency.exponentialRampToValueAtTime(Math.max(20,f1), t0+dur);
    gn.gain.setValueAtTime(vol||0.12,t0); gn.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
    o.connect(gn); gn.connect(A.sfx); o.start(t0); o.stop(t0+dur+0.03);
  }
  var noiseBuf=null;
  function bNoise(dur, vol, cutoff, delay){
    var A=bAudio(); if(!A) return;
    var c=A.ctx;
    if(!noiseBuf){ noiseBuf=c.createBuffer(1, c.sampleRate, c.sampleRate); var d=noiseBuf.getChannelData(0); for(var i=0;i<d.length;i++) d[i]=Math.random()*2-1; }
    var t0=c.currentTime+(delay||0), src=c.createBufferSource(), f=c.createBiquadFilter(), gn=c.createGain();
    src.buffer=noiseBuf; f.type='lowpass'; f.frequency.setValueAtTime(cutoff||1200,t0); f.frequency.exponentialRampToValueAtTime(80,t0+dur);
    gn.gain.setValueAtTime(vol||0.3,t0); gn.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
    src.connect(f); f.connect(gn); gn.connect(A.sfx); src.start(t0); src.stop(t0+dur+0.05);
  }
  /* un même son au plus toutes les 60 ms (chevrotine, gouttes de napalm…) */
  function bSnd(name){
    var t=performance.now(); if(sndLast[name] && t-sndLast[name]<60) return; sndLast[name]=t;
    switch(name){
      case 'shot': bTone(220,90,0.14,'square',0.1); bNoise(0.08,0.12,2500); break;
      case 'heavy': bTone(120,40,0.3,'sawtooth',0.16); bNoise(0.2,0.2,900); break;
      case 'mega': bTone(90,30,0.5,'sawtooth',0.18); bNoise(0.35,0.25,600); break;
      case 'laser': bTone(1800,300,0.35,'sawtooth',0.08); bTone(900,150,0.35,'square',0.05); break;
      case 'sniper': bNoise(0.06,0.3,6000); bTone(1400,500,0.08,'square',0.06); break;
      case 'napalm': bNoise(0.4,0.16,1600); bTone(160,90,0.3,'triangle',0.08); break;
      case 'pellet': bNoise(0.1,0.22,4000); break;
      case 'drill': bTone(260,520,0.25,'sawtooth',0.06); break;
      case 'bounce': bTone(500,800,0.06,'triangle',0.08); break;
      case 'roller': bTone(140,100,0.2,'square',0.08); break;
      case 'air': bTone(1200,300,0.5,'sine',0.06); break;
      case 'zap': for(var i=0;i<5;i++) bTone(400+Math.random()*900, 120, 0.05, 'square', 0.07, i*0.04); bNoise(0.2,0.12,5000); break;
      case 'tele': bTone(300,1600,0.25,'sine',0.1); bTone(450,2400,0.25,'triangle',0.05,0.05); break;
      case 'shield': bTone(600,900,0.18,'triangle',0.08); bTone(900,1350,0.18,'triangle',0.06,0.08); break;
      case 'siren': for(var j=0;j<4;j++){ bTone(700,700,0.22,'square',0.06,j*0.45); bTone(520,520,0.22,'square',0.06,j*0.45+0.22); } break;
      case 'crate': bTone(660,660,0.08,'square',0.1); bTone(880,880,0.08,'square',0.1,0.08); bTone(1320,1320,0.14,'square',0.1,0.16); break;
      case 'splash': bNoise(0.3,0.15,1500); break;
      case 'ko': bTone(300,60,0.6,'sawtooth',0.14); bNoise(0.5,0.2,800); break;
      case 'mortar': bTone(180,70,0.18,'square',0.1); bNoise(0.12,0.16,1200); break;
      case 'meteor': bNoise(0.6,0.14,900); bTone(300,80,0.6,'sawtooth',0.05); break;
      case 'thunder': bNoise(0.5,0.35,5000); bTone(80,30,0.6,'sine',0.2,0.05); break;
      case 'homing': bNoise(0.35,0.12,3000); bTone(500,1100,0.35,'sawtooth',0.04); break;
      case 'hole': bTone(90,40,1.0,'sine',0.2); bTone(180,60,1.0,'triangle',0.06); break;
      case 'quake': bNoise(0.9,0.3,300); bTone(55,30,0.9,'sine',0.25); break;
      case 'cryo': bTone(1800,2600,0.12,'sine',0.07); bTone(2400,3200,0.12,'sine',0.05,0.06); break;
      case 'freeze': for(var q=0;q<4;q++) bTone(1500+q*400,1500+q*400,0.08,'triangle',0.06,q*0.05); break;
      case 'siphon': bTone(900,200,0.45,'sawtooth',0.06); bTone(450,120,0.45,'sine',0.08); break;
      case 'roar': bTone(70,130,0.35,'sawtooth',0.2); bTone(150,48,1.1,'sawtooth',0.17,0.25); bTone(226,70,1.0,'square',0.05,0.28); bNoise(1.2,0.2,700,0.15); break;
      case 'lift': bNoise(0.9,0.3,900); bTone(60,420,0.8,'sawtooth',0.12); bTone(90,630,0.8,'triangle',0.1,0.05); break;
      case 'dive': bTone(2100,90,0.62,'sawtooth',0.13); bTone(1400,60,0.62,'triangle',0.14); bNoise(0.6,0.26,2600); break;
      case 'beam': bTone(1500,120,0.9,'sawtooth',0.1); bTone(760,60,0.9,'square',0.06); bNoise(0.8,0.2,3600); break;
      case 'lava': bNoise(1.6,0.24,420); bTone(48,86,1.4,'sine',0.22); bNoise(0.7,0.12,3200,0.9); break;
      case 'clang': bTone(1240,1180,0.22,'square',0.06); bTone(1870,1790,0.3,'triangle',0.08); bNoise(0.05,0.2,7000); break;
      case 'break': bNoise(0.35,0.3,5200); bTone(420,1320,0.3,'triangle',0.1); bTone(840,2100,0.35,'sine',0.08,0.1); break;
      case 'crush': bNoise(0.2,0.2,500); bTone(62,40,0.22,'sawtooth',0.14); break;
      case 'magnet': for(var g=0;g<6;g++) bTone(96+g*7,120+g*7,0.34,'sawtooth',0.07,g*0.24); break;
      case 'mine': bTone(1200,1200,0.05,'square',0.06); bTone(1600,1600,0.05,'square',0.06,0.07); break;
    }
  }
  /* bruit d'une onomatopée (js/bots-fx.js), dans delay secondes */
  function bFx(name, delay, big){
    var A=bAudio(), t=performance.now(); if(!A || (sndLast['fx'+name] && t-sndLast['fx'+name]<60)) return; sndLast['fx'+name]=t;
    CG.botsFx.play(name, A.ctx, A.sfx, A.ctx.currentTime+(delay||0)+0.005, big);
  }
  function bBoom(r){
    var t=performance.now(); if(sndLast.boom && t-sndLast.boom<60) return; sndLast.boom=t;
    var big=Math.min(1, r/80);
    bNoise(0.25+big*0.5, 0.25+big*0.25, 700+big*600);
    bTone(110-big*50, 30, 0.25+big*0.4, 'sine', 0.2+big*0.15);
  }
  var FIRE_SND={shot:'shot', heavy:'heavy', mega:'mega', laser:'laser', sniper:'sniper', napalm:'napalm', pellet:'pellet', drill:'drill',
    bounce:'shot', roller:'roller', cluster:'shot', burst:'shot', air:'air', meteor:'meteor', thunder:'thunder', mortar:'mortar', homing:'homing', mine:'shot', hole:'hole', quake:'heavy', cryo:'cryo', pearl:'tele', hook:'sniper', missile:'homing', nuke:'homing', bolt:'bounce', comet:'meteor'};
  /* ----- chapitre 3 : ce que la simulation raconte des boss et des machines ----- */
  function fillCells(cells, f){
    var x0=W, y0=H, x1=0, y1=0;
    cells.forEach(function(i, j){ view.grid[i]=f(j); var cx=(i%GW)*CELL, cy=Math.floor(i/GW)*CELL; if(cx<x0) x0=cx; if(cy<y0) y0=cy; if(cx>x1) x1=cx; if(cy>y1) y1=cy; });
    if(cells.length) markDirty(x0-8, y0-8, x1+CELL+8, y1+CELL+16);
  }
  function x3Event(e, quiet){
    var X=view.x3||(view.x3={}), gl=view.goals||{}, t=e.seat!==undefined ? findViewTank(e.seat) : null, now=performance.now();
    switch(e.type){
      case 'cata': X.cata=e.k; if(!quiet) bSnd('roar'); return true;
      case 'clang': if(t && !quiet){ X.clang=now; addText(t.x+(Math.random()-0.5)*30, t.y-70, 'CLANG !', '#c9d2e4', 20); addSparks(t.x, t.y-14, '#ffe07a', 8); bSnd('clang'); } return true;
      case 'charge': X.rush=X.rush||{}; X.rush[e.seat]=e.on && (e.hw||34); X.done=true; if(t && !quiet && e.on){ addShake(e.hw>40 ? 17 : 10, 1400); bSnd('roar'); } return true;
      case 'tide': X.tide={y:e.y, t0:now}; X.done=true; if(!quiet){ addShake(6, 1300); bSnd('lava'); } return true;
      case 'burn': if(t && !quiet){ addText(t.x, t.y-46, '🔥 BRÛLÉ', '#ff9a3a', 24); addSparks(t.x, t.y+8, '#ffb040', 22); } return true;
      case 'beam': (X.beams=X.beams||[]).push({b:e, t0:now}); X.done=true; if(!quiet){ addShake(e.hw>25 ? 16 : 7, e.hw>25 ? 760 : 420); bSnd('beam');
        if(e.hw>25){ if(!(view.flash && now-view.flash.t0<450) && !calm.matches) view.flash={x:e.x0, y:e.y0, a:0.5, t0:now}; bBoom(70); for(var bi=1;bi<12;bi++){ var bu=bi/12*0.62, bx=e.x0+(e.x1-e.x0)*bu, by=e.y0+(e.y1-e.y0)*bu; if(bx>0 && bx<W && by>0 && by<H){ addSparks(bx, by, bi%2 ? '#ff8af4' : '#ffe246', 5); if(by>330 && by<460) addSmoke(bx, by, 9); } } } } return true;
      case 'omega': X.omega={b:e, t0:now}; X.done=true; if(!quiet){ addShake(view.chal && view.chal.ch>2 ? 24 : 16, 1300); bSnd('beam'); bFx('nova'); bBoom(80); if(!calm.matches) view.flash={x:W/2, y:H/2, a:0.6, t0:now}; } return true;
      case 'wave': (X.waves=X.waves||[]).push({x:e.x, y:e.y, t0:now, big:e.hh>0, d:e.d||30}); X.done=true; if(!quiet){ addShake(e.hh ? 18 : 12, 700); bSnd('quake'); } return true;
      case 'lift': X.done=true; X.fly=true; if(t) t.fly2=true; if(t && !quiet){ addShake(14, 700); bSnd('lift'); addPunch(t.x, t.y, 0.1, 700, 200); for(var li=0;li<16;li++){ var la=li/16*Math.PI; view.particles.push({smoke:true, x:t.x+Math.cos(la)*20, y:t.y+24, vx:Math.cos(la)*(160+Math.random()*180), vy:-20-Math.random()*50, drag:2.2, r:10+Math.random()*10, c:li%2 ? '#8a78b8' : '#c9b6ff', a:0.6, life:1.1, max:1.1}); } } return true;
      case 'dive': X.done=true; X.dive=[]; if(t) t.fly2=true; if(!quiet){ bSnd('dive'); addShake(6, 500); addPunch(e.x, e.y-30, 0.14, 900, 420); } return true;
      case 'ultboom':
        X.dive=null; X.nova={b:{x:e.x, y:e.y, z:e.z, mid:e.mid}, t0:now}; X.neg=calm.matches ? null : {x:e.x, y:e.y-20, t0:now};
        if(!quiet){
          addShake(30, 2100); impact('ult', e.x, e.y-120, true); addPunch(e.x, e.y-40, 0.16, 1200, 320); view.slowFx=now+700; var ur=view.replay||view.rewatch; if(ur && !calm.matches) ur.slowUntil=view.slowFx;
          var z0=Math.max(0,e.z[0]), z1=Math.min(W,e.z[1]), P=view.particles, i2, ux, ua, us, ul;
          for(i2=0;i2<54;i2++){ ux=z0+Math.random()*(z1-z0); ua=-Math.PI*(0.2+Math.random()*0.6); us=240+Math.random()*420; ul=1.3+Math.random()*1.1; P.push({chunk:true, x:ux, y:e.y-8, vx:Math.cos(ua)*us, vy:Math.sin(ua)*us, c:['#8a6ad8','#c9b6ff','#5a3a9a','#efe7ff'][i2%4], s:4+Math.random()*10, rot:Math.random()*6, vr:(Math.random()-0.5)*18, life:ul, max:ul}); }
          if(CG.buzz) CG.buzz([200,60,300]);
        } return true;
      case 'ultend': X.fly=false; if(t) t.fly2=false; if(t && !quiet){ addText(t.x, t.y-96, '💫 PLANTÉ !', '#ffe246', 30); addShake(8, 300); bSnd('quake'); } return true;
      case 'fill': fillCells(e.cells, function(j){ return e.vals[j]; }); if(!quiet){ for(var i=0;i<10;i++){ var c=e.cells[Math.floor(Math.random()*e.cells.length)]; addSparks((c%GW)*CELL, Math.floor(c/GW)*CELL, view.map==='final' ? '#c9a6ff' : '#ffb040', 4); } bSnd('tele'); } return true;
      case 'switch': if(gl.switches && gl.switches[e.i]){ var q=gl.switches[e.i], left; q.on=e.on; left=gl.switches.filter(function(o){ return !o.on; }).length; if(!quiet){ addText(clamp(q.x, 90, W-90), q.y+44, left ? 'CLIC ! ENCORE '+left : 'CLIC ! LES 3 !', '#7cff6e', 28); addSparks(q.x, q.y, '#7cff6e', 26); bSnd('crate'); } } return true;
      case 'armor': if(t){ t.armor=1.5; if(!quiet){ addText(t.x, t.y-84, '🔓 ARMURE OUVERTE !', '#FFE600', 32); addSparks(t.x, t.y-10, '#ff8a1e', 40); addShake(9, 600); bSnd('break'); } } return true;
      case 'bombpass': if(gl.bomb){ gl.bomb.seat=e.seat; X.pass={from:e.from, t0:now}; if(t && !quiet){ addText(t.x, t.y-70, '💣 À TOI !', '#ff9a3a', 26); bSnd('bounce'); } } return true;
      case 'bombgo': if(gl.bomb) gl.bomb.done=true; if(t && !quiet) addText(t.x, t.y-60, '💣 PERDU !', '#ff5a4a', 30); return true;
      case 'crush': if(gl.crush) gl.crush.x=e.x; eatColumns(view.grid, {x:e.x, dir:1}); markDirty(0, 0, e.x+12, H); if(!quiet){ addShake(3, 160); bSnd('crush'); addSparks(e.x, 200+Math.random()*300, '#c89b6d', 3); } return true;
      case 'crushed': if(t && !quiet){ addText(clamp(t.x+30, 90, W-90), t.y-50, 'CRRRUNCH !', '#ff5a4a', 38); if(!impact('hole', t.x, t.y)) bSnd('crush'); } return true;
      case 'stun': if(gl.crush) gl.crush.stun=2; if(!quiet){ addText(clamp(e.x+80, 120, W-120), e.y-34, '🔧 MOTEUR BLOQUÉ !', '#7fdcff', 28); addSparks(e.x, e.y, '#7fdcff', 30); bSnd('break'); } return true;
      case 'magnet': X.magnet=now+e.n/TPS*1000; if(!quiet){ bSnd('magnet'); addShake(4, 900); } return true;
    }
    return false;
  }
  var X3SHOT=/^(missile|bolt|nuke|comet)$/;
  /* ce qui se dessine sous les textes : machines, annonce du cataclysme, puis l'attaque elle-même */
  function drawX3(now, dt){
    var gl=view.goals, X=view.x3||{}, B=CG.botsBoss; if(!gl) return;
    var aiming=view.phase==='aiming' && !view.rewatch, acting=!!(view.replay || view.rewatch);
    function ground(x){ var cx=clamp(Math.floor(x/CELL),0,GW-1); for(var cy=0;cy<GH;cy++) if(view.grid[cy*GW+cx]) return Math.min(cy*CELL, view.waterY); return view.waterY; }
    if(gl.magnet) B.magnet(ctx, gl.magnet, now, aiming && gl.magnet.on, X.magnet>now);
    (gl.switches||[]).forEach(function(q, i){ B.sw(ctx, q.x, q.y, q.on, now, i); });
    if(gl.crush){ var cr=gl.crush; X.cx=X.cx===undefined ? cr.x : X.cx+(cr.x-X.cx)*Math.min(1, dt*14); B.crusher(ctx, X.cx, 1, cr.stun>0, now, aiming ? cr.step : 0); }
    view.tanks.forEach(function(t){
      if(!t.alive || t.armor===undefined) return;
      var s=TANKS[t.type], r=Math.max(s.w, s.h)*0.62+10, y=t.y-(s.tall||0)*0.42;
      if(X.rush && X.rush[t.seat]){ var fr2=X.rush[t.seat]+18, om2=fr2>60; if(om2){ (X.rt=X.rt||[]).push([t.x,t.y]); if(X.rt.length>16) X.rt.shift(); B.comet(ctx, X.rt, now); } ctx.save(); var g=ctx.createRadialGradient(t.x, t.y, 8, t.x, t.y, fr2); g.addColorStop(0,'rgba(255,240,180,0.2)'); g.addColorStop(0.75,om2 ? 'rgba(255,77,242,0.5)' : 'rgba(255,120,30,0.45)'); g.addColorStop(1,'rgba(255,60,20,0)'); ctx.fillStyle=g; ctx.beginPath(); ctx.arc(t.x, t.y, fr2, 0, 7); ctx.fill(); ctx.restore(); B.armor(ctx, t.x, t.y, fr2-8, now*4, true); }
      else if(X.fly || t.sky) return;
      else if(t.armor<0.5) B.armor(ctx, t.x, y, r, now, now-(X.clang||0)<220); else if(t.armor>1) B.hot(ctx, t.x, y+(s.tall||0)*0.3, r*0.8, now);
    });
    var ct=gl.cata;
    if(ct && (aiming || (acting && !X.done))) B.tell(ctx, ct, now, {ground:ground, me:myTank(), soft:acting, boss:findViewTank(ct.seat)});
    if(ct && ct.k==='ult'){ var ally=findViewTank(ct.ally); if(ally && ally.alive) drawDome(ally.x, ally.y-6, 38, 0.8, now); }
    if(ct && ct.k==='omega' && acting && !(X.omega && now-X.omega.t0>900)) drawDome(ct.x, ct.y, ct.r, 1, now);
    if(gl.bomb && !gl.bomb.done){ var h=findViewTank(gl.bomb.seat); if(h && h.alive){ var bx=h.x, by=h.y-TANKS[h.type].h/2-62, p=X.pass && (now-X.pass.t0)/420; if(p<1){ var fr=findViewTank(X.pass.from); if(fr){ bx=fr.x+(h.x-fr.x)*p; by=fr.y-60+(h.y-fr.y)*p-Math.sin(p*Math.PI)*90; } } B.bomb(ctx, bx, by, gl.bomb.left, now); } }
    /* l'attaque */
    (X.beams||[]).forEach(function(q){ var k=1-(now-q.t0)/(q.b.hw>25 ? 950 : 650); if(k>0) B.beam(ctx, q.b, k, '255,80,30'); });
    if(X.dive){ var dv=ct && findViewTank(ct.seat); if(dv && dv.y>-160){ X.dive.push([dv.x, dv.y]); if(X.dive.length>13) X.dive.shift(); B.comet(ctx, X.dive, now); drawTank(ctx, dv, tankColor(dv), 1); } }
    if(X.nova){
      B.nova(ctx, X.nova.b, now-X.nova.t0);
      /* la fumée monte quand le souffle retombe */
      if(!X.nova.smoke && now-X.nova.t0>1000){ X.nova.smoke=true; var nb=X.nova.b, n0=Math.max(0,nb.z[0]), n1=Math.min(W,nb.z[1]); for(var ni=0;ni<34;ni++){ var nx=n0+Math.random()*(n1-n0), nl=1.6+Math.random()*1.6; view.particles.push({smoke:true, x:nx, y:nb.y-6-Math.random()*70, vx:(nx-nb.x)*0.25+(Math.random()-0.5)*50, vy:-30-Math.random()*110, drag:1, r:14+Math.random()*22, c:['#2a1440','#4a2470','#7a3aa8','#1a0a2a'][ni%4], a:0.42, life:nl, max:nl}); } }
    }
    if(X.tide){ var a=(now-X.tide.t0)/1000, u=a<0.7 ? a/0.7 : a<1.5 ? 1 : Math.max(0, 1-(a-1.5)/0.8), y0=view.waterY, yy=y0+(X.tide.y-y0)*u; if(u>0){ var th=CG.botsMaps.theme(view.map); ctx.save(); ctx.fillStyle=th.water; ctx.globalAlpha=0.93; ctx.beginPath(); ctx.moveTo(0,H); for(var i=0;i<=W;i+=12) ctx.lineTo(i, yy+Math.sin(i/36+now/130)*6); ctx.lineTo(W,H); ctx.closePath(); ctx.fill(); ctx.globalAlpha=1; ctx.strokeStyle=th.wave; ctx.lineWidth=4; ctx.stroke(); ctx.restore(); } }
    (X.waves||[]).forEach(function(wv){ var d=wv.d+(now-wv.t0), k2=1-d/900; if(k2>0) [-1,1].forEach(function(q){ var x=wv.x+q*d; if(x<0 || x>W) return; var y2=ground(x); if(y2>H-40) y2=364; if(wv.big){ B.surge(ctx, x, y2, q, 0.35+0.65*k2, now); return; } ctx.save(); ctx.globalAlpha=0.35+0.65*k2; ctx.strokeStyle='#fff'; ctx.lineWidth=9; ctx.beginPath(); ctx.arc(x-q*20, y2, 40, q>0 ? -1.5 : Math.PI+1.5, q>0 ? 0 : Math.PI, q<0); ctx.stroke(); ctx.strokeStyle='#ff8a3a'; ctx.lineWidth=4; ctx.stroke(); ctx.restore(); }); });
    if(X.omega){ var o=X.omega, k3=1-(now-o.t0)/1250; if(k3>0){ B.flood(ctx, o.b, k3, now); drawDome(o.b.x, o.b.y, o.b.r, 1, now); } }
  }
  /* la consigne, en grand, pendant qu'on vise ; et la jauge du public */
  function drawX3Top(now){
    var gl=view.goals, c=view.chal; if(!gl) return;
    var B=CG.botsBoss, k=smallScreen() ? 1.4 : 1, ng=view.x3 && view.x3.neg;
    if(ng){ var np=toScreen(ng.x, ng.y); B.negative(ctx, np.x, np.y, now-ng.t0, W, H); }
    if(view.rewatch) return;
    if(gl.cata && view.phase==='aiming'){
      var mv=B.MOVES[gl.cata.k], ul=/^ult/.test(gl.cata.k), pu=1+(ul ? 0.05 : 0.03)*Math.sin(now/(ul ? 110 : 160)), y=(view.wind ? 70 : 34)*k+(ul ? 6 : 0), tip=!gl.cata.mid ? mv.tip : gl.cata.k==='ult' ? 'Quitte le centre… et saute par-dessus l’onde !' : 'Au prochain tour, il coupe le terrain en deux. Va sur un bord !'; ctx.save(); ctx.translate(W/2, 0); ctx.scale(pu, pu);
      B.tag(ctx, 0, y, mv.ico+' '+mv.name+(ul ? ' '+mv.ico : ''), ul ? '#ff4df2' : '#ff5a4a', (ul ? 42 : 30)*k); ctx.restore(); B.tag(ctx, W/2, y+(ul ? 29 : 25)*k, tip, '#fff', (ul ? 22 : 20)*k);
    }
    /* zoomé (téléphone) : une flèche au bord de l'écran vers chaque cible à toucher */
    var tg=(gl.switches||[]).filter(function(q){ return !q.on; }); if(gl.crush) tg=tg.concat([{x:Math.max(0, gl.crush.x), y:CRUSH_EYE, far:true}]);
    if(cam.zoom>1.15 && (view.phase==='aiming' || view.phase==='resolving')) tg.forEach(function(q){
      var s=toScreen(q.x, q.y); if(s.x>8 && s.x<W-8 && s.y>8 && s.y<H-8) return;
      var x=clamp(s.x, 34, W-34), y=clamp(s.y, 84, H-46), a=Math.atan2(s.y-y, s.x-x), pu=Math.sin(now/200)*3;
      ctx.save(); ctx.translate(x+Math.cos(a)*pu, y+Math.sin(a)*pu); ctx.fillStyle='rgba(0,0,0,0.7)'; ctx.strokeStyle='#ff5a4a'; ctx.lineWidth=3; ctx.beginPath(); ctx.arc(0,0,17,0,7); ctx.fill(); ctx.stroke();
      ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(0,0,9,0,7); ctx.fill(); ctx.fillStyle='#e0202c'; ctx.beginPath(); ctx.arc(0,0,4.5,0,7); ctx.fill();
      ctx.rotate(a); ctx.fillStyle='#ff5a4a'; ctx.beginPath(); ctx.moveTo(29,0); ctx.lineTo(19,-8); ctx.lineTo(19,8); ctx.closePath(); ctx.fill(); ctx.restore();
    });
    /* et une flèche verte vers l'abri le plus proche, s'il n'est pas à l'écran */
    var ca=gl.cata, meT=myTank(), ab=[];
    if(ca && meT && cam.zoom>1.15 && view.phase==='aiming'){
      (ca.safe||[]).forEach(function(q){ ab.push([q[0],q[1],250]); }); (ca.gaps||[]).forEach(function(q){ ab.push([q[0]-q[1]/2,q[0]+q[1]/2,250]); }); if(ca.k==='omega') ab.push([ca.x-ca.r,ca.x+ca.r,ca.y]);
      if(ab.length && !ab.some(function(q){ var l=toScreen(q[0],q[2]).x, r=toScreen(q[1],q[2]).x; return Math.min(r,W)-Math.max(l,0)>70; })){
        var nr=ab.sort(function(p, q){ return Math.abs((p[0]+p[1])/2-meT.x)-Math.abs((q[0]+q[1])/2-meT.x); })[0], sd=(nr[0]+nr[1])/2>meT.x ? 1 : -1, ax=(sd>0 ? W-62 : 62)+Math.sin(now/160)*7;
        ctx.save(); ctx.fillStyle='#5dff8a'; ctx.strokeStyle='#000'; ctx.lineWidth=5; ctx.lineJoin='round'; ctx.beginPath(); [[46,0],[8,-34],[8,-15],[-40,-15],[-40,15],[8,15],[8,34]].forEach(function(q, i){ if(i) ctx.lineTo(ax+sd*q[0], H*0.47+q[1]); else ctx.moveTo(ax+sd*q[0], H*0.47+q[1]); }); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
        B.tag(ctx, ax-sd*8, H*0.47-44, 'ABRI', '#7dffa0', 32);
      }
    }
    if(c && c.crowd!==undefined && view.phase!=='ended'){
      var n=c.crowd, x0=W/2-96, y0=H-34; ctx.save(); ctx.fillStyle='rgba(0,0,0,0.62)'; roundRect(ctx, x0-46, y0-12, 284, 34, 8); ctx.fill();
      ctx.font='20px sans-serif'; ctx.textAlign='center'; ctx.fillText('🍅', x0-26, y0+12); ctx.fillText('👏', x0+218, y0+12);
      for(var i=-3;i<=3;i++){ var on=n<0 ? (i<0 && i>=n) : (i>0 && i<=n); ctx.fillStyle=i===0 ? '#fff' : on ? (i<0 ? '#ff4a3a' : '#5dff8a') : 'rgba(255,255,255,0.2)'; ctx.fillRect(x0+(i+3)*28, y0-3+(i===0 ? -3 : 0), 24, i===0 ? 20 : 14); }
      ctx.restore();
    }
  }
  function applyEvent(e, quiet){
    var t;
    if(e.type==='boom' && X3SHOT.test(e.k) && e.k!=='comet' && view.x3) view.x3.done=true;
    if(e.type==='boom' && view.fogOn && e.o===botsMySeat){ reveal(e.x, e.y, 130); (view.flares=view.flares||[]).push({x:e.x, y:e.y, until:performance.now()+1600}); }
    if(e.type==='boom'){
      carve(view.grid, e.x, e.y, e.r, e.wr);
      markDirty(e.x-e.r-20, e.y-e.r-20, e.x+e.r+20, e.y+e.r+24);
      if(!quiet){
        addExplosion(e.x, e.y, e.vr||e.r); if(e.vr>90) addExplosion(e.x, e.y, e.vr*0.6); if(e.cat) addShake(22, 1400); else if((e.vr||e.r)>=40) addShake(Math.min(14, (e.vr||e.r)/8), 380);
        view.lastBoom={x:e.x, y:e.y, at:performance.now()};
        /* le bruit de l'onomatopée remplace celui de l'explosion */
        if(!(e.cat ? impact('cat', e.x, H*0.5) : (e.k==='mega' || e.k==='hole' || e.k==='void') && impact(e.k==='void' ? 'hole' : e.k, e.x, e.y))) bBoom(e.r);
      }
    } else if(e.type==='unwall'){
      e.cells.forEach(function(i){
        view.grid[i]=EMPTY;
        var cx=(i%GW)*CELL, cy=Math.floor(i/GW)*CELL;
        markDirty(cx-8, cy-8, cx+CELL+8, cy+CELL+16);
      });
      if(!quiet && e.cells.length){ var c0=e.cells[Math.floor(e.cells.length/2)]; addSparks((c0%GW)*CELL, Math.floor(c0/GW)*CELL, '#b8b8c0', 16); }
    } else if(e.type==='wall'){
      e.cells.forEach(function(i){
        view.grid[i]=STONE;
        var cx=(i%GW)*CELL, cy=Math.floor(i/GW)*CELL;
        markDirty(cx-8, cy-8, cx+CELL+8, cy+CELL+16);
      });
    } else if(e.type==='cat'){
      if(!quiet){ view.cat={start:performance.now()}; bSnd('meteor'); }
    } else if(e.type==='dmg'){
      t=findViewTank(e.seat);
      if(t){
        t.hp=Math.max(0,t.hp-e.n); if(t.heart && e.n===t.heart) addText(t.x, t.y-34, '💔', '#ff2a2a', 30); else if(!tankFx(t.seat).sunk) dmgText(t, e.n);      /* à l'eau : « PLOUF ! » suffit */
        if(!quiet) hurtFx(t, e.n);
        var me=myTank(); if(!quiet && me && t && e.by===botsMySeat && t.team!==me.team && !(performance.now()-sndLast.fxtick<180)) bFx('tick', 0.09);      /* mon tir a touché, juste après l'explosion */
        if(!quiet && e.seat===botsMySeat){ CG.buzz && CG.buzz(e.n>=30 ? [90,40,90] : [50]); addShake(Math.min(8, 2+e.n/8), 260); }
      }
      renderRoster();
    } else if(e.type==='heal'){
      t=findViewTank(e.seat);
      if(t){ t.hp+=e.n; addText(t.x, t.y-30, '+'+e.n, '#7cff6e'); }
      renderRoster();
    } else if(e.type==='kill'){
      t=findViewTank(e.seat);
      if(t && t.boss && !quiet && e.by===botsMySeat && CG.achieve) CG.achieve('bots_boss');
      if(t){
        /* le K.O. de celui qui l'a eu (s'il ne s'est pas eu tout seul) */
        var by=e.by!==e.seat && findViewTank(e.by), ks=koOf(by && by.ko);
        t.alive=false; tankFx(t.seat).sunk=false; koFx(t, ks);
        /* dernier adversaire : ralenti plus long et zoom sur lui */
        var last=lastStanding(), said=!quiet && impact('ko', t.x, t.y-10, last, ks);
        if(!said) addText(t.x, t.y-76, ks.txt.replace('!',' !'), '#FFE600', 36);
        if(!quiet){
          if(!said && !view.cat && !(performance.now()-sndLast.koWord<400)) bSnd('ko');      /* le chat ou un gong joue déjà */
          addShake(10, 600);
          if(last) addPunch(t.x, t.y, 0.45, 1500, 1000);
          view.slowFx=performance.now()+(last && !calm.matches ? 1400 : 900);
          var rp=view.replay||view.rewatch; if(rp) rp.slowUntil=view.slowFx;
          if(e.seat===botsMySeat && CG.buzz) CG.buzz([140,60,220]);
        }
      }
      renderRoster();
    } else if(e.type==='drill'){
      var drr=e.r||9;
      carve(view.grid, e.x, e.y, drr, e.wr||drr);
      markDirty(e.x-drr-9, e.y-drr-9, e.x+drr+9, e.y+drr+17);
      if(!quiet) addSparks(e.x, e.y, '#c89b6d', 3);
    } else if(e.type==='bounce'){
      if(!quiet){ addSparks(e.x, e.y, '#ffffff', 5); bSnd('bounce'); }
    } else if(e.type==='crate'){
      view.crates=(view.crates||[]).filter(function(c){ return c.id!==e.id; });
      t=findViewTank(e.seat);
      if(t && !quiet){
        addText(t.x, t.y-48, {hp:'+35 PV ❤️', double:'💥 TIR DOUBLE !', reload:'🔋 RECHARGÉ !', shield:'🛡️ BOUCLIER AU PROCHAIN TOUR', trap:'💀 CAISSE PIÉGÉE !', gadget:'🎒 GADGET : '+(WEAPONS[e.g] ? WEAPONS[e.g].ico+' '+WEAPONS[e.g].name.toUpperCase() : '?')}[e.k]||'📦', e.k==='trap' ? '#ff5a4a' : '#7cff6e');
        addSparks(t.x, t.y-10, '#FFE600', 16); bSnd('crate');
      }
    } else if(e.type==='proj'){
      if(!quiet && FIRE_SND[e.k]){ bSnd(FIRE_SND[e.k]); fireFx(e); }
    } else if(e.type==='drown'){
      t=findViewTank(e.seat);
      if(t && !quiet){ addSparks(t.x, view.waterY, CG.botsMaps.theme(view.map).wave, 18); if(!impact('splash', t.x, view.waterY)) bSnd('splash'); tankFx(t.seat).sunk=true; }
    } else if(e.type==='zap'){
      if(!quiet){ (view.bolts=view.bolts||[]).push({pts:e.pts, life:0.55}); bSnd('zap'); }
    } else if(e.type==='tele'){
      if(!quiet){ addSparks(e.x0, e.y0, '#b388ff', 14); addSparks(e.x, e.y, '#00e5ff', 14); bSnd('tele'); }
    } else if(e.type==='shield'){
      t=findViewTank(e.seat);
      if(t && !quiet){ view.particles.push({x:t.x, y:t.y-6, life:0.8, max:0.8, ring:true, r:30}); addText(t.x, t.y-40, '🛡️', '#00e5ff'); bSnd('shield'); }
    } else if(e.type==='mineset'){
      (view.mines=view.mines||[]).push({id:e.id, x:e.x, y:e.y});
      if(!quiet) bSnd('mine');
    } else if(e.type==='minegone'){
      view.mines=(view.mines||[]).filter(function(mn){ return mn.id!==e.id; });
    } else if(e.type==='hole'){
      if(e.big && view.x3) view.x3.done=true;
      if(!quiet){ (view.holes=view.holes||[]).push({x:e.x, y:e.y, life:e.n/TPS, max:e.n/TPS, z:e.r>300 ? 3 : e.big ? 1.9 : 1}); bFx('suck'); if(e.r>300) addShake(9, 1200); }
    } else if(e.type==='dome'){
      (view.domes=view.domes||[]).push({x:e.x, y:e.y, r:e.r, hit:0});
      if(!quiet) bSnd('shield');
    } else if(e.type==='domehit'){
      (view.domes||[]).forEach(function(dm){ if(Math.hypot(dm.x-e.x, dm.y-e.y)<dm.r+30) dm.hit=performance.now(); });
      if(!quiet) addSparks(e.x, e.y, '#7fdcff', 14);
    } else if(e.type==='dash'){
      (view.dashSeats=view.dashSeats||{})[e.seat]=true;
      if(!quiet){ t=findViewTank(e.seat); if(t) addSparks(t.x, t.y, '#b070ff', 16); bSnd('tele'); }
    } else if(e.type==='build'){
      e.cells.forEach(function(i){
        view.grid[i]=DIRT;
        var cx=(i%GW)*CELL, cy=Math.floor(i/GW)*CELL;
        markDirty(cx-8, cy-8, cx+CELL+8, cy+CELL+16);
      });
      view.builds=view.builds||[];
      if(!view.builds.some(function(b){ return b.id===e.b.id; })) view.builds.push(e.b);
      if(!quiet) bSnd('crate');
    } else if(e.type==='nobuild'){
      t=findViewTank(e.seat); if(t && !quiet) addText(t.x, t.y-40, 'Pas de place !', '#ffb020');
    } else if(e.type==='hook'){
      if(!quiet){ addSparks(e.x, e.y, '#d0d4dc', 8); bSnd('bounce'); }
    } else if(e.type==='downed'){
      t=findViewTank(e.seat); if(t && !quiet){ addText(t.x, t.y-44, '💥 ABATTU EN VOL', '#ff5a4a'); addSparks(t.x, t.y, '#cfe8ff', 12); }
    } else if(e.type==='fly'){
      if(!quiet){ t=findViewTank(e.seat); if(t) addSparks(t.x, t.y+6, '#cfe8ff', 10); bSnd('tele'); }
    } else if(e.type==='curse'){
      t=findViewTank(e.seat);
      if(t && !quiet){ addText(t.x, t.y-44, '☠️ MAUDIT', '#c08cff'); addSparks(t.x, t.y, '#9a40ff', 18); bSnd('freeze'); }
    } else if(e.type==='cursetick'){
      t=findViewTank(e.seat);
      if(t && !quiet) addSparks(t.x, t.y-4, '#9a40ff', 8);
    } else if(e.type==='shock'){
      if(!quiet){ view.particles.push({x:e.x, y:e.y, life:0.45, max:0.45, ring:true, r:80, quake:true}); addShake(6, 300); bSnd('quake'); }
    } else if(e.type==='quake'){
      if(!quiet){ view.particles.push({x:e.x, y:e.y, life:0.7, max:0.7, ring:true, r:260, quake:true}); addShake(12, 700); if(!impact('quake', e.x, e.y)) bSnd('quake'); CG.buzz && CG.buzz([60,40,60,40,60]); }
    } else if(e.type==='freeze'){
      t=findViewTank(e.seat);
      if(t){ t.frozen=true; if(!quiet){ addText(t.x, t.y-40, '❄️ GELÉ', '#9ae6ff'); addSparks(t.x, t.y-6, '#dff8ff', 12); bSnd('freeze'); } }
    } else if(e.type==='siphon'){
      if(!quiet){ (view.bolts=view.bolts||[]).push({pts:e.pts, life:0.6, siphon:true}); bSnd('siphon'); }
    } else if(e.type==='tremor'){
      if(!quiet){ addShake(9, 900); bSnd('quake'); CG.buzz && CG.buzz([80,50,80]); }
    } else if(e.type==='immune'){
      t=findViewTank(e.seat);
      if(t && !quiet){ view.particles.push({x:t.x, y:t.y-6, life:0.6, max:0.6, ring:true, r:34}); addText(t.x, t.y-40, '🛡️ PROTÉGÉ', '#7fdcff'); bSnd('shield'); }
    } else if(e.type==='item'){
      t=findViewTank(e.seat); if(t && e.k==='cup') t.carry=true;
      if(view.goals){ view.goals.items=(view.goals.items||[]).filter(function(o){ return o.id!==e.id; }); }
      if(t && !quiet){
        var np=view.chal && view.chal.parts, lf=view.goals ? view.goals.items.length : 0;
        addText(t.x, t.y-48, e.k==='cup' ? '🏆 TU AS LA COUPE !' : '🧩 MORCEAU '+(np-lf)+' / '+np, '#FFE600', 24); addSparks(t.x, t.y-10, '#FFE600', 24); bSnd('crate');
      }
    } else if(e.type==='cupdrop'){
      t=findViewTank(e.seat); if(t) t.carry=false;
      if(view.goals) (view.goals.items=view.goals.items||[]).push(e.item);
      if(t && !quiet) addText(t.x, t.y-60, '🏆 LÂCHÉE !', '#ff5a4a', 24);
    } else if(e.type==='delivered'){
      t=findViewTank(e.seat); if(t){ t.carry=false; if(!quiet){ addText(t.x, t.y-56, '🏆 À LA MAISON !', '#7cff6e', 30); addSparks(t.x, t.y-10, '#FFE600', 40); bSnd('crate'); } }
    } else if(e.type==='beacon'){
      var bc=view.goals && view.goals.beacons && view.goals.beacons[e.i];
      if(bc){ bc.on=e.on; if(!quiet){ addText(bc.x, bc.y-60, e.on ? '📡 ALLUMÉE !' : '📡 ÉTEINTE…', e.on ? '#7cff6e' : '#ff5a4a', 22); addSparks(bc.x, bc.y-44, e.on ? '#5ff0ff' : '#ff5a4a', 18); bSnd(e.on ? 'crate' : 'zap'); } }
    } else if(x3Event(e, quiet)){ /* chapitre 3 */
    } else if(e.type==='zonehit'){
      t=findViewTank(e.seat); if(t && !quiet) addText(t.x, t.y-52, '☣️ HORS ZONE', '#d38cff');
    } else if(e.type==='splash'){
      for(var i=0;i<8;i++) view.particles.push({x:e.x, y:e.y, vx:(Math.random()-0.5)*120, vy:-80-Math.random()*120, life:0.7, max:0.7, c:'#9ad7ff', s:3});
    }
  }
  /* garde l'inclinaison affichée quand l'état des tanks est remplacé */
  function keepVisual(tanks){
    tanks.forEach(function(t){
      var old=findViewTank(t.seat);
      if(old){ t._tilt=old._tilt; t._px=old._px; t._py=old._py; t._hpShown=old._hpShown; }
    });
    return tanks;
  }
  function clearFx(){
    var old=view.tfx||{}, keep={}; Object.keys(old).forEach(function(k){ if(old[k].gone || old[k].stink) keep[k]={gone:old[k].gone, stink:old[k].stink}; });
    view.tfx=keep; view.stamps={}; view.bams=[]; view.punch=null; view.flash=null; view.lastBoom=null; view.slowFx=0; }
  function findViewTank(seat){ return view.tanks.filter(function(x){ return x.seat===seat; })[0]; }
  function finishReplay(msg){
    view.replay=null; view.projs=[]; view.strike=null; view.tevent=null; view.domes=[]; view.dashSeats={}; view.x3={};
    /* l'état de l'hôte fait foi ; on ne repeint que s'il diffère du replay */
    var fin=gridDecode(msg.final.grid), same=true;
    for(var i=0;i<fin.length;i++){ if(fin[i]!==view.grid[i]){ same=false; break; } }
    view.grid=fin;
    if(!same) markAllDirty();
    view.tanks=keepVisual(msg.final.tanks); view.waterY=msg.final.waterY; view.crates=msg.final.crates||view.crates||[]; view.mines=msg.final.mines||view.mines||[]; view.holes=[]; view.goals=msg.final.goals||view.goals||null;
    renderRoster();
    setTurnStatus('Préparation du tour suivant...');
  }
  function addExplosion(x,y,r){
    var P=view.particles, i, a, sp, room=P.length<220;
    /* fumée (dessous), puis éclats arrachés au terrain, de sa couleur */
    if(room && r>=20) for(i=0;i<Math.min(10, r/8);i++) addSmoke(x+(Math.random()-0.5)*r*0.9, y+(Math.random()-0.5)*r*0.6, r*0.16+3);
    P.push({ring:true, x:x, y:y, r:r, life:0.45, max:0.45});
    if(r>=45) P.push({burst:true, x:x, y:y, r:Math.min(130, r*0.95), seed:Math.round(x+y), life:0.26, max:0.26});
    for(i=0;i<14;i++){
      a=Math.random()*Math.PI*2; sp=60+Math.random()*180;
      P.push({x:x, y:y, vx:Math.cos(a)*sp, vy:Math.sin(a)*sp-60, life:0.5+Math.random()*0.4, max:0.9,
        c:Math.random()<0.5?'#FFE600':'#FF0033', s:2+Math.random()*3});
    }
    if(room) for(i=0;i<Math.min(16, r/5);i++){
      var cx, cy, col=null;
      for(var tr=0;tr<5 && !col;tr++){ cx=x+(Math.random()-0.5)*r*1.5; cy=y+(Math.random()-0.35)*r*1.5; col=dirtColor(cx, cy); }
      if(!col) continue;      /* explosion en plein ciel */
      a=-Math.PI*(0.1+Math.random()*0.8); sp=(110+Math.random()*190)*clamp(r/45, 0.7, 1.5);
      var life=0.8+Math.random()*0.7;
      P.push({chunk:true, x:cx, y:Math.min(cy, y), vx:Math.cos(a)*sp, vy:Math.sin(a)*sp, c:col, s:2.4+Math.random()*Math.min(6, r/11), rot:Math.random()*6, vr:(Math.random()-0.5)*18, life:life, max:life});
    }
  }
  function addSmoke(x, y, r, green){
    var life=0.7+Math.random()*0.7;
    view.particles.push({smoke:true, x:x, y:y, vx:(Math.random()-0.5)*26, vy:-18-Math.random()*30, r:r, c:green ? (Math.random()<0.5 ? '#A9C22C' : '#7E9A18') : Math.random()<0.5 ? '#26242a' : '#4a464f', life:life, max:life});
  }
  /* couleur du terrain à cet endroit (null : du vide). L'image n'est repeinte qu'après l'explosion. */
  function dirtColor(x, y){
    if(x<0 || x>=W || y<0 || y>=H) return null;
    var d=(view.tex||terrainImg).data, o=((y|0)*W+(x|0))*4;
    return d[o+3]>200 ? 'rgb('+d[o]+','+d[o+1]+','+d[o+2]+')' : null;
  }
  function addText(x,y,txt,c,size){ view.texts.push({x:x, y:y, txt:txt, c:c, life:1.3, size:size}); }
  /* secousse de l'écran (grosses explosions, K.O.) */
  function addShake(amp, ms){
    var now=performance.now();
    if(!view.shake || view.shake.until<now || view.shake.amp<amp) view.shake={amp:amp, until:now+ms, ms:ms};
  }
  /* chiffre de dégâts : plus gros et plus rouge quand ça fait mal. Des coups rapprochés sur le même
     tank s'additionnent dans un seul chiffre qui grossit. */
  function dmgText(t, n){
    var tx=view.texts.filter(function(o){ return o.seat===t.seat && o.life>0.6; })[0];
    if(!tx){ addText(t.x+(Math.random()-0.5)*16, t.y-30); tx=view.texts[view.texts.length-1]; tx.seat=t.seat; tx.n=0; }
    tx.n+=n; n=tx.n;
    tx.life=1.3; tx.pop=true; tx.size=18+Math.min(24, n/2); tx.c=n>=40 ? '#ff2a2a' : n>=20 ? '#ff7a1a' : '#ffd34d';
    tx.txt='-'+n;
  }

  /* ----- les gros coups : onomatopée, arrêt sur image, lignes de concentration, zoom -----
     Seulement pour ce qui compte vraiment, et un seul mot à la fois : un mot plus important (rank)
     remplace celui en cours, les autres sont ignorés. w : largeur du mot, stop : arrêt sur image
     (ms), zoom : coup de zoom, flash : éclair blanc et lignes, snd : bruit. Dessin et bruits : js/bots-fx.js. */
  var IMPACTS={
    hit:   {snd:'punch', txt:['BAM!','PAF!'],         pal:'fire',  w:200, rank:1, stop:80,  zoom:0.07, flash:0.3},     /* 40 dégâts ou plus d'un seul coup */
    mega:  {snd:'boom', txt:['KABOOM!','BRAOUM!'],   pal:'boom',  w:350, rank:2, stop:110, zoom:0.12, flash:0.55},
    hole:  {snd:'krunch', txt:['KRUNCH!'],             pal:'hole',  w:300, rank:2, stop:90,  zoom:0.08, flash:0.3},
    quake: {snd:'crack', txt:['CRACK!'],              pal:'fire',  w:290, rank:2, stop:70,  zoom:0.05, flash:0.3},
    splash:{snd:'splash', txt:['PLOUF!'],              pal:'water', w:230, rank:2.5, stop:0,   zoom:0,    flash:0},       /* tombé à l'eau */
    ko:    {snd:'gong', txt:['K.O.!'],               pal:'ko',    w:220, rank:3, stop:120, zoom:0.08, flash:0.35},
    ult:   {snd:'nova', txt:['KATABOUM!'],           pal:'hole',  w:640, rank:4, stop:150, zoom:0,    flash:0.3},
    cat:   {snd:'cat', txt:['BADABOUM!'],           pal:'boom',  w:560, rank:4, stop:140, zoom:0.08, flash:0.55}
  };
  /* le bruit de la chute dépend de ce qu'il y a au fond de la carte */
  var SPLASH={volcano:['PSCHHH!','burn','sizzle'], factory:['PSCHHH!','burn','sizzle'], sky:['FIOUU!','wind','fall'], airship:['FIOUU!','wind','fall'], forge:['PSCHHH!','burn','sizzle'], final:['FIOUU!','wind','fall']};
  function impact(kind, x, y, big, ks){
    var d=ks && ks!==KOS.classic ? Object.assign({}, IMPACTS[kind], {txt:[ks.txt], pal:ks.pal, w:ks.w, snd:ks.snd}) : IMPACTS[kind], now=performance.now(), B=view.bams=view.bams||[], cur=B[B.length-1], busy=cur && now<cur.end-200;
    if(busy && d.rank<=cur.rank) return false;
    var alt=kind==='splash' && SPLASH[view.map], t0=busy ? Math.max(now, cur.t0+420) : now;
    if(busy) cur.end=Math.min(cur.end, t0+90);
    B.push({txt:alt ? alt[0] : d.txt[Math.round(x+y)%d.txt.length], pal:alt ? alt[1] : d.pal, size:d.w*(big ? Math.min(1.5, 420/d.w) : 1), wx:x, wy:y, rank:d.rank, t0:t0, end:t0+(big ? 1500 : 1000)});
    if(!view.silent){ koSnd(alt ? alt[2] : d.snd, kind==='ko' && big, (t0-now)/1000); if(kind==='ko') sndLast.koWord=now; }
    hitStop(d.stop);
    if(d.zoom) addPunch(x, y, d.zoom, 420, 90);
    if(d.flash && !calm.matches && !(view.flash && now-view.flash.t0<450)) view.flash={x:x, y:y, a:d.flash, t0:now};      /* jamais deux éclairs coup sur coup */
    return true;
  }
  /* bruit d'un mot ; pour le dernier K.O. (big) : plus long, avec un coup sourd dessous */
  function koSnd(snd, big, delay){
    if(big && snd!=='gong') bFx('sub', delay);
    bFx(big && snd==='gong' ? 'gongBig' : snd, delay, big);
  }
  /* ce qui arrive au tank détruit, selon le K.O. du vainqueur (KOS) */
  function koFx(t, ks){
    var P=view.particles, f=tankFx(t.seat), i, n, a, sp, C;
    f.stink=ks.fx==='gas'; f.gone=ks.fx==='fly' && !calm.matches;
    if(ks.fx==='gas'){
      /* pas de feu : un gros nuage vert qui gonfle, des bulles, et ça continue de sentir */
      for(i=0;i<46;i++){
        a=Math.random()*Math.PI*2; sp=Math.pow(Math.random(), 0.6)*190; n=1.3+Math.random()*1.7;
        P.push({smoke:true, x:t.x+Math.cos(a)*8, y:t.y+Math.sin(a)*6, vx:Math.cos(a)*sp, vy:Math.sin(a)*sp*0.7-40, drag:2.4, r:11+Math.random()*17, c:['#B9CE3A','#8FAE22','#DDE97A','#6F8A14'][i%4], a:0.62, life:n, max:n});
      }
      P.push({ring:true, x:t.x, y:t.y, r:92, life:0.5, max:0.5, rgb:'190,220,50'});
      /* et les mouches arrivent */
      for(i=0;i<5;i++) P.push({mouche:true, x:t.x, y:t.y-14, a:i*1.26, s:3+Math.random()*2.5, r:16+Math.random()*16, life:4.5, max:4.5});
      return;
    }
    addExplosion(t.x, t.y, 34);
    if(ks.fx==='fly' && !calm.matches) P.push({fly:true, x:t.x, y:t.y, vx:(t.x<W/2 ? 1 : -1)*(150+Math.random()*90), vy:-620, rot:0, vr:(t.x<W/2 ? 1 : -1)*13, t:{type:t.type, aim:t.aim, alive:true, acc:t.acc}, col:tankColor(t), life:1.5, max:1.5});
    if(ks.fx==='ghost') P.push({ghost:true, x:t.x, y:t.y-6, vx:0, vy:-34, life:3, max:3});
    if(ks.fx==='stars'){ for(i=0;i<9;i++){ a=i/9*Math.PI*2; P.push({conf:true, star:true, x:t.x, y:t.y-6, vx:Math.cos(a)*170, vy:Math.sin(a)*150-90, g:330, rot:a, vr:7, s:9, c:i%2 ? '#FF5FA2' : '#FFE600', life:1.1, max:1.1}); } }
    C={paper:['#FFFFFF','#EAF6F2','#FFFFFF','#9FE8D5'], pixel:['#2FD62A','#B6FF3C',tankColor(t),'#04662A'], confetti:['#FFE600','#FF3D7F','#7A2BE0','#00C2FF','#7CFF6E','#FFFFFF']}[ks.fx];
    if(C) for(i=0;i<(ks.fx==='confetti' ? 70 : 30);i++){
      a=-Math.PI/2+(Math.random()-0.5)*2.6; sp=140+Math.random()*320; n=(ks.fx==='pixel' ? 0.9 : 1.7)+Math.random()*0.9;
      P.push({conf:true, x:t.x, y:t.y-4, vx:Math.cos(a)*sp, vy:Math.sin(a)*sp, g:ks.fx==='pixel' ? 560 : 210, drag:ks.fx==='pixel' ? 0.4 : 1.9, rot:ks.fx==='pixel' ? 0 : a, vr:ks.fx==='pixel' ? 0 : (Math.random()-0.5)*16,
        s:ks.fx==='paper' ? 10 : ks.fx==='pixel' ? 5+Math.floor(Math.random()*3)*3 : 6, k:ks.fx==='paper' ? 1.3 : ks.fx==='pixel' ? 1 : 0.55, c:C[i%C.length], life:n, max:n});
    }
  }
  /* la lecture se fige un instant ; 320 ms au plus par tour, pour rester calé sur les autres joueurs */
  function hitStop(ms){
    var r=view.replay||view.rewatch||view.play; if(!r || calm.matches) return;
    ms=Math.min(ms, 320-(r.held||0)); if(ms<=0) return;
    r.held=(r.held||0)+ms; r.holdMs=(r.holdMs||0)+ms;
  }
  /* coup de zoom vers un point : z en plus, tenu jusqu'à hold ms, fini à ms */
  function addPunch(x, y, z, ms, hold){
    var p=view.punch, now=performance.now(); if(calm.matches || (p && now<p.t0+p.ms && p.z>z)) return;
    view.punch={x:clamp(x,0,W), y:clamp(y,0,H), z:z, ms:ms, hold:hold, t0:now};
  }
  function punchZoom(){
    var p=view.punch; if(!p) return 1;
    var t=performance.now()-p.t0, up=p.hold>300 ? 240 : 70, k=t<up ? t/up : t<p.hold ? 1 : 1-(t-p.hold)/(p.ms-p.hold);
    if(k<=0){ view.punch=null; return 1; }
    return 1+p.z*k*k*(3-2*k);
  }
  /* un point du monde → un point de l'écran (caméra et coup de zoom compris) */
  function toScreen(x, y){
    var z=punchZoom(), p=view.punch;
    if(p){ x=p.x+(x-p.x)*z; y=p.y+(y-p.y)*z; }
    return {x:(x-cam.cx)*cam.zoom+W/2, y:(y-cam.cy)*cam.zoom+H/2};
  }
  /* plus qu'une équipe debout (ceux qui reviennent au combat comptent comme debout) */
  function lastStanding(){
    var left={}; view.tanks.forEach(function(t){ if((t.alive || t.back) && !t.civil) left[t.team]=1; });
    return Object.keys(left).length<=1;
  }
  /* pendant un arrêt sur image ou un ralenti, les particules suivent */
  function fxDt(dt){
    var r=view.replay||view.rewatch||view.play;
    return r && r.holdMs>0 ? dt*0.06 : view.slowFx>performance.now() ? dt*0.45 : dt;
  }
  /* éclair, lignes et mots, en pixels de l'écran (w × h). at : monde → écran */
  function drawImpacts(now, w, h, scale, at){
    var f=view.flash, F=CG.botsFx;
    if(f){
      var t=now-f.t0, q=at(f.x, f.y);
      if(t>300) view.flash=null;
      else {
        F.drawLines(ctx, q.x, q.y, w, h, clamp(t/300, 0, 1));
        if(t<110){ ctx.fillStyle='rgba(255,255,255,'+f.a*(1-clamp(t/110, 0, 1))+')'; ctx.fillRect(0,0,w,h); }
      }
    }
    if(view.bams) view.bams=view.bams.filter(function(b){
      var q=at(b.wx, b.wy-62);      /* au-dessus du chiffre de dégâts */
      b.w=Math.min(b.size*scale, w*(b.size>600 ? 0.62 : 0.7));
      var hh=F.wordHeight(b.txt, b.pal, b.w)/2;
      b.x=clamp(q.x, b.w/2+4, w-b.w/2-4); b.y=clamp(q.y-hh*0.7, hh+4, h-hh-4);
      return F.drawWord(ctx, b, now, calm.matches);
    });
  }

  /* ----- réactions des tanks : recul au tir, tremblement quand on est touché, tassement à l'atterrissage -----
     Rangées à part des tanks, qui viennent de l'hôte. */
  function tankFx(seat){ view.tfx=view.tfx||{}; return view.tfx[seat]||(view.tfx[seat]={}); }
  function fireFx(e){
    var t=findViewTank(e.o), now=performance.now(); if(!t || /^(air|meteor|thunder|missile|bolt|nuke|comet)$/.test(e.k)) return;
    var f=tankFx(t.seat), s=TANKS[t.type], v=aimVec(t.aim), big=/^(heavy|mega)$/.test(e.k); if(now-f.kickAt<90) return;
    f.kickAt=now; f.kick=big ? 7 : 4;
    if(tankVisible(t)) view.particles.push({flame:true, x:t.x+v.x*(s.w/2+8), y:t.y-s.h/2+v.y*(s.w/2+8), r:big ? 17 : 10, seed:Math.round(now)%97, life:0.11, max:0.11});
  }
  function hurtFx(t, n){
    var f=tankFx(t.seat), b=view.lastBoom, now=performance.now();
    f.hitAt=now; f.hit=clamp(n/7, 2, 6);
    if(n>=40 && !t.heart && b && now-b.at<50) impact('hit', t.x, t.y-10);
  }
  /* décalage et déformation du tank t en ce moment (null : rien) */
  function tankPose(t){
    var f=view.tfx && t.seat!==undefined && view.tfx[t.seat]; if(!f || calm.matches || findViewTank(t.seat)!==t) return null;
    var now=performance.now(), o={dx:0, dy:0, sx:1, sy:1, hot:0}, a=now-f.kickAt, k;
    if(a>=0 && a<220){ k=f.kick*(a<40 ? a/40 : 1-(a-40)/180); o.dx-=Math.cos(t.aim)*k; o.dy+=Math.sin(t.aim)*k*0.35; }
    a=now-f.hitAt; if(a>=0 && a<320){ k=1-a/320; o.dx+=Math.sin(a/11)*f.hit*k; o.hot=k; }
    a=now-f.sqAt; if(a>=0 && a<450){ k=Math.exp(-a/110)*Math.cos(a/38)*f.sq; o.sy-=k; o.sx+=k*0.7; }
    return o;
  }
  /* un tank mal en point fume ; une épave aussi */
  function smokeTanks(dt){
    if(view.particles.length>200) return;
    view.tanks.forEach(function(t){
      var rate=!t.alive ? 2 : !t.heart && t.hp/maxHp(t)<0.3 ? 5 : 0;
      if(rate && Math.random()<rate*dt && tankVisible(t)) addSmoke(t.x+(Math.random()-0.5)*12, t.y-TANKS[t.type].h/2, 3+Math.random()*2, !t.alive && tankFx(t.seat).stink);
    });
  }
  /* bord rouge qui bat comme un cœur quand il ne me reste presque plus de PV */
  var dangerCv=null;
  function drawDanger(now){
    var t=myTank(); if(!t || !t.alive || view.phase==='ended' || (t.heart ? t.hp>t.heart : t.hp/maxHp(t)>0.25)) return;
    if(!dangerCv){
      dangerCv=document.createElement('canvas'); dangerCv.width=W/4; dangerCv.height=H/4;
      var c=dangerCv.getContext('2d'); c.scale(W/4, H/4);
      var g=c.createRadialGradient(0.5,0.5,0.42,0.5,0.5,0.74); g.addColorStop(0,'rgba(230,0,18,0)'); g.addColorStop(1,'rgba(230,0,18,0.9)');
      c.fillStyle=g; c.fillRect(0,0,1,1);
    }
    var b=(now%1100)/1100, beat=calm.matches ? 0.4 : Math.max(Math.exp(-b*9), b>0.25 ? Math.exp(-(b-0.25)*9)*0.7 : 0);
    ctx.globalAlpha=0.25+0.4*beat; ctx.drawImage(dangerCv, 0, 0, W, H); ctx.globalAlpha=1;
  }

  /* petites étincelles : forage et rebonds */
  function addSparks(x,y,c,n){
    for(var i=0;i<n;i++) view.particles.push({x:x, y:y, vx:(Math.random()-0.5)*140, vy:-40-Math.random()*90, life:0.35, max:0.35, c:c, s:2});
  }

  /* ===================== FIN DE COMBAT ===================== */
  /* la page de BD du combat : dessinée case par case, puis changée en image (appui long pour l'enregistrer) */
  var comicPage=null, comicBlob=null, comicUrl='';
  function showComic(msg){
    var S=msg.saga, box=$('botsComic'), cv=$('botsComicPage'), im=$('botsComicImg');
    if(comicPage) comicPage.stop();
    if(comicUrl) URL.revokeObjectURL(comicUrl);
    comicPage=comicBlob=null; comicUrl=''; im.hidden=true; im.removeAttribute('src'); cv.hidden=false; $('botsComicBtns').hidden=true; $('botsComicNote').textContent='';
    box.hidden=!(S && S.list && S.titles && MAPS[S.map]); $('botsEndGrid').classList.toggle('solo', box.hidden); $('botsEndStats').open=box.hidden || window.innerWidth>760;
    if(box.hidden) return;
    var alt='Page de BD du combat. '+S.titles.map(function(q){ var t=msg.tanks.filter(function(o){ return o.seat===q.seat; })[0]; return t ? t.name+' : '+q.title : ''; }).filter(Boolean).join(', ')+'.';
    cv.setAttribute('aria-label', alt); im.alt=alt;
    withFonts(function(){
      if(comicPage || box.hidden) return;
      comicPage=CG.botsComic.page(cv, msg, Object.assign({cat:catImg, fast:calm.matches}, comicKit), function(){ if(!calm.matches && $('bots-screen-end').classList.contains('active')) bFx('page'); }, function(){
        cv.toBlob(function(b){
          if(!b || box.hidden) return;
          comicBlob=b; comicUrl=URL.createObjectURL(b); im.onload=function(){ im.hidden=false; cv.hidden=true; }; im.src=comicUrl;
          $('botsComicBtns').hidden=false;
          var f=comicFile(), can=!!(f && navigator.canShare && navigator.canShare({files:[f]})), copy=!!(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write);
          var sh=$('botsComicShare'); sh.hidden=!can && !copy; sh.setAttribute('data-how', can ? 'share' : 'copy'); sh.querySelector('span').textContent=can ? '📤 Envoyer aux amis' : '📋 Copier la page';
        }, 'image/png');
      });
    });
  }
  function comicFile(){ try{ return new File([comicBlob], 'battle-bots.png', {type:'image/png'}); }catch(e){ return null; } }
  $('botsComicSave').addEventListener('click', function(){
    if(!comicUrl) return; sfxToggle();
    var a=document.createElement('a'); a.href=comicUrl; a.download='battle-bots.png'; document.body.appendChild(a); a.click(); a.remove();
    $('botsComicNote').textContent='Page enregistrée dans tes téléchargements. Sur téléphone, tu peux aussi appuyer longuement sur la page.';
  });
  $('botsComicShare').addEventListener('click', function(){
    if(!comicBlob) return; sfxToggle();
    var note=$('botsComicNote');
    if(this.getAttribute('data-how')==='share') navigator.share({files:[comicFile()], title:'Battle Bots'}).catch(function(e){ if(e && e.name!=='AbortError') note.textContent='L’envoi n’a pas marché : enregistre la page, puis envoie-la.'; });
    else navigator.clipboard.write([new ClipboardItem({'image/png':comicBlob})]).then(function(){ note.textContent='Page copiée : colle-la dans une conversation.'; }, function(){ note.textContent='La copie n’a pas marché : enregistre la page, puis envoie-la.'; });
  });
  function showEnd(msg){
    view.phase='ended'; toggleStamps(false);
    var mine=msg.winners.indexOf(botsMySeat)!==-1;
    var names=msg.tanks.filter(function(t){ return msg.winners.indexOf(t.seat)!==-1; }).map(function(t){ return t.name; });
    var banner=$('botsEndBanner');
    $('botsChalEndBtns').style.display = msg.chal ? 'flex' : 'none';
    if(msg.chal){
      var ch=chalById(msg.chal.id);
      if(msg.chal.win){
        prog.chal=prog.chal||{}; prog.chal[ch.id]=Math.max(prog.chal[ch.id]||0, msg.chal.stars); saveProg();
        if(CG.achieve) CHAPTERS.forEach(function(cp){ if(chapterList(cp.n).every(function(c){ return (prog.chal[c.id]||0)>=3; })) CG.achieve(cp.n===1 ? 'bots_stars' : 'bots_stars'+cp.n); });
        /* réussi pour la première fois, et l'histoire continue : la scène, puis (surprise en cours de
           chapitre) retour au lobby, où les nouveaux niveaux apparaissent */
        var after=chalAfter(ch);
        if(after && !(prog.cine||{})[after]) setTimeout(function(){
          if(cine || view.phase!=='ended' || !$('view-bots').classList.contains('active')) return;
          playCine(after, ch.after && function(){ cleanupOnline(); chapSel=chapterOf(ch); renderChallenges(); gotoScreen('online'); revealCheck(); });
        }, ch.after ? 3200 : 1800);
        banner.textContent='🎯 DÉFI RÉUSSI ! '+'★★★'.slice(0,msg.chal.stars)+'☆☆☆'.slice(msg.chal.stars); banner.className='cham-result-banner b-perfect';
      } else { banner.textContent='❌ DÉFI RATÉ'; banner.className='cham-result-banner b-fail'; }
      var nextC=CHALLENGES[CHALLENGES.indexOf(ch)+1];
      $('botsChalNextBtn').style.display = msg.chal.win && nextC && chalVisible(nextC) ? 'inline-block' : 'none';
      renderChallenges();
    } else if(msg.surv){
      var w=msg.surv.wave;
      banner.textContent=(msg.cat ? '😼 LE CHAT A TOUT ÉCRASÉ… À LA VAGUE ' : '🤖 LES BOTS ONT GAGNÉ… À LA VAGUE ')+w; banner.className='cham-result-banner '+(w>=5?'b-great':w>=3?'b-ok':'b-fail');
      $('botsEndText').innerHTML='Vous avez tenu jusqu’à la <b>vague '+(+w||0)+'</b> et détruit <b>'+(+msg.surv.kills||0)+' bot'+(msg.surv.kills>1?'s':'')+'</b>.';
    } else if(msg.cat){ banner.textContent='😼 LE CHAT A GAGNÉ'; banner.className='cham-result-banner b-meh'; }
    else if(msg.draw){ banner.textContent='💥 DESTRUCTION MUTUELLE !'; banner.className='cham-result-banner b-meh'; }
    else if(!msg.tanks.some(function(t){ return t.seat===botsMySeat; })){ banner.textContent='🏁 COMBAT TERMINÉ'; banner.className='cham-result-banner b-ok'; }
    else { banner.textContent= mine ? '🏆 VICTOIRE !' : '💀 DÉFAITE...'; banner.className='cham-result-banner '+(mine?'b-perfect':'b-fail'); }
    if(msg.chal){
      var chd=chalById(msg.chal.id);
      $('botsEndText').innerHTML='<b>'+escapeHtml(chd.name)+'</b> — '+escapeHtml(chd.desc)+'<br>'+(msg.chal.win ? 'Réussi au tour '+msg.chal.turn+'.' : ({dead:'Ton tank a été détruit.', ally:'Ton allié est tombé.', civil:'Un civil a été détruit.', base:'La génératrice a été détruite.', ammo:'Plus d’obus.', time:'Temps écoulé.'}[msg.chal.why]||'')+' Réessaie, tu peux le faire !')+
        (msg.chal.win && msg.chal.stars<3 ? '<br><small>'+chalStarHint(chd)+'</small>' : '');
    } else if(!msg.surv) $('botsEndText').innerHTML = msg.cat ? 'Il était prévenu. Il est arrivé. Il n’y a pas de survivants.' : msg.draw ? 'Aucun survivant.' : ('Vainqueur'+(names.length>1?'s':'')+' : <b>'+names.map(escapeHtml).join(' & ')+'</b>');
    var rows=msg.tanks.slice().sort(function(a,b){ return (msg.stats[b.seat]||{}).dmg-(msg.stats[a.seat]||{}).dmg; });
    var html='';
    rows.forEach(function(t){
      var st=msg.stats[t.seat]||{dmg:0,kills:0};
      var kp = msg.koth ? '<span class="imp-tag">👑 '+(msg.koth[t.seat]||0)+'</span>' : '';
      html+='<div class="cham-player-row filled"><span class="cham-player-dot" style="background:'+tankColor(t)+';"></span>'+
        '<span class="cham-player-name">'+escapeHtml(t.name)+(msg.winners.indexOf(t.seat)!==-1?' 🏆':'')+'<span class="imp-tag">'+TANKS[t.type].name+(t.alive?'':' · détruit')+'</span></span>'+
        kp+'<span class="imp-tag">'+st.kills+' K.O.</span><span class="cham-vote-count">'+st.dmg+' dégâts</span></div>';
    });
    $('botsEndList').innerHTML=html;
    var host=botsNetRole==='host' && !msg.chal;
    $('botsRoomEndBtns').style.display = msg.chal ? 'none' : 'flex';
    $('botsReplayBtn').style.display=host?'inline-block':'none';
    $('botsRematchBtn').style.display=host?'inline-block':'none';
    $('botsEndWaitLabel').style.display=(host||msg.chal)?'none':'inline-block';
    $('botsEndWaitLabel').textContent="⏳ L’hôte peut lancer la revanche ou revenir au lobby : reste dans la salle !";
    sfxReveal(mine?100:0);
    var xp=gainXp(msg);
    if(xp) $('botsEndText').innerHTML+='<div class="bots-xp">+'+xp.gain+' XP · niveau '+xp.level+(xp.up ? ' — 🆙 <b>NIVEAU SUPÉRIEUR !</b>'+(xp.news.length?' Débloqué : '+escapeHtml(xp.news.join(', ')):'') : '')+'</div>';
    $('botsEndRewatchBtn').style.display = lastTurn ? 'inline-block' : 'none';
    if(CG.account && msg.tanks.some(function(t){ return t.seat===botsMySeat; })) CG.account.record('bots', (msg.stats[botsMySeat]||{}).dmg||0, mine && !msg.draw);
    if(CG.achieve && msg.tanks.some(function(t){ return t.seat===botsMySeat; })){
      if(mine && !msg.draw && !msg.surv) CG.achieve('bots_win');
      if(msg.surv && msg.surv.wave>=5) CG.achieve('bots_wave5');
    }
    gotoScreen('end');
    showComic(msg);
  }

  /* ===================== RENDU ===================== */
  /* Terrain lissé et texturé (voir js/bots-maps.js), repeint seulement
     dans la zone touchée par une explosion. Le décor est peint une fois. */
  var terrainCanvas=document.createElement('canvas');
  terrainCanvas.width=W; terrainCanvas.height=H;
  var tctx=terrainCanvas.getContext('2d');
  var terrainImg=tctx.createImageData(W,H);
  var shadowCanvas=document.createElement('canvas');
  shadowCanvas.width=W; shadowCanvas.height=H;
  var sctx=shadowCanvas.getContext('2d');
  var bgCanvas=document.createElement('canvas');
  bgCanvas.width=W; bgCanvas.height=H;
  var bgctx=bgCanvas.getContext('2d');
  var dirty=null;
  function markDirty(x0,y0,x1,y1){
    if(!dirty) dirty={x0:x0,y0:y0,x1:x1,y1:y1};
    else { dirty.x0=Math.min(dirty.x0,x0); dirty.y0=Math.min(dirty.y0,y0); dirty.x1=Math.max(dirty.x1,x1); dirty.y1=Math.max(dirty.y1,y1); }
  }
  function markAllDirty(){ markDirty(0,0,W,H); }
  function rebuildTerrain(){
    var x0=Math.max(0,Math.floor(dirty.x0)), y0=Math.max(0,Math.floor(dirty.y0));
    var x1=Math.min(W,Math.ceil(dirty.x1)), y1=Math.min(H,Math.ceil(dirty.y1));
    dirty=null;
    if(x1<=x0 || y1<=y0) return;
    CG.botsMaps.paintTerrain(terrainImg, view.grid, view.map, x0, y0, x1, y1);
    tctx.putImageData(terrainImg, 0, 0, x0, y0, x1-x0, y1-y0);
    /* silhouette noire pour l'ombre portée */
    sctx.globalCompositeOperation='source-over';
    sctx.clearRect(0,0,W,H);
    sctx.drawImage(terrainCanvas,0,0);
    sctx.globalCompositeOperation='source-in';
    sctx.fillStyle='#000'; sctx.fillRect(0,0,W,H);
    sctx.globalCompositeOperation='source-over';
  }
  function setupMapVisuals(msg){
    view.map=msg.map||'shibuya'; view.seed=msg.seed||1;
    view.waterStart=msg.waterStart||WATER_START;
    bgctx.clearRect(0,0,W,H);
    view.liveBg=CG.botsMaps.animated(view.map) && !calm.matches;
    CG.botsMaps.paintBackground(bgctx, view.map, view.seed, view.liveBg);
    markAllDirty();
  }
  function drawWater(time){
    var y=view.waterY, th=CG.botsMaps.theme(view.map);
    ctx.fillStyle=th.water;
    ctx.fillRect(0,y,W,H-y+2);
    ctx.strokeStyle=th.wave; ctx.lineWidth=2;
    for(var row=0;row<2;row++){
      ctx.globalAlpha=row?0.35:1;
      ctx.beginPath();
      for(var x=0;x<=W;x+=8){
        var wy=y+row*10+Math.sin(x/28+time/400+row*2)*3;
        if(x===0) ctx.moveTo(x,wy); else ctx.lineTo(x,wy);
      }
      ctx.stroke();
    }
    ctx.globalAlpha=1;
  }
  /* ===================== DESSIN DES TANKS =====================
     Trois silhouettes dessinées en code (aucune image à charger) :
     - TITAN : blindé lourd, plaques rivetées, éperon, double chenille ;
     - RANGER : char "soldat", tourelle-tête avec casque et lunettes, camouflage ;
     - VIPER : serpent mécanique, corps en anneaux, tête à crocs et langue.
     La couleur d'équipe teinte la carrosserie ; le tank regarde du côté où il vise. */
  function shade(hex, f){
    var n=parseInt(hex.slice(1),16), r=(n>>16)&255, g=(n>>8)&255, b=n&255;
    if(f<0){ r*=1+f; g*=1+f; b*=1+f; } else { r+=(255-r)*f; g+=(255-g)*f; b+=(255-b)*f; }
    return 'rgb('+(r|0)+','+(g|0)+','+(b|0)+')';
  }
  var BARREL={ titan:{x:-0.08, y:-0.5, len:0.62, wd:7, wl:4},
               ranger:{x:0.02, y:-0.52, len:0.66, wd:5.5, wl:3},
               viper:{x:0.34, y:-0.28, len:0.62, wd:4.5, wl:2.5},
               bousier:{x:0.30, y:-0.42, len:0.56, wd:6.5, wl:3.4},
               frelon:{x:0.30, y:-0.02, len:0.62, wd:4.2, wl:2.2},
               mortier:{x:0.25, y:-0.55, len:0.5, wd:8, wl:5},
               spectre:{x:0.30, y:-0.3, len:0.6, wd:4, wl:2},
               drone:{x:0.28, y:0.12, len:0.5, wd:4, wl:2},
               phantom:{x:0.30, y:-0.28, len:0.55, wd:4.5, wl:2.2},
               boss:{x:-0.08, y:-0.5, len:0.62, wd:10, wl:6} };
  var DRAGON=/^(oxyde|omega)$/;
  function drawTank(c, t, color, scale){
    var s=TANKS[t.type], k=scale||1, w=s.w, h=s.h;
    var dir=Math.cos(t.aim)<0?-1:1, tilt=t._tilt||0;
    c.save();
    if(!t.alive) c.globalAlpha=0.35;
    else if(t.type==='phantom') c.globalAlpha *= view.dashSeats && t.seat!==undefined && view.dashSeats[t.seat] ? 0.4 : 0.88;
    var pose=tankPose(t);
    c.translate(t.x+(pose ? pose.dx : 0), t.y+(pose ? pose.dy : 0));
    c.scale(k,k);
    c.rotate(tilt);
    if(pose){
      c.translate(0,h/2); c.scale(pose.sx, pose.sy); c.translate(0,-h/2);
      if(pose.hot){ c.shadowColor='#FF8A3C'; c.shadowBlur=10+18*pose.hot; }
    }
    if(t.type==='gen'){ drawGen(c, w, h, color, t); c.restore(); return; }
    if(DRAGON.test(t.type)){ c.scale(dir,1); CG.botsBoss.body(c, t.type, w, h, color, t, performance.now()); c.restore(); return; }
    /* canon : dans le repère incliné mais pas retourné, il vise dans la direction réelle */
    var b=BARREL[t.type], bx=b.x*w*dir, by=b.y*h, a=t.aim+tilt, bl=b.len*w;
    var ex=bx+Math.cos(a)*bl, ey=by-Math.sin(a)*bl;
    c.lineCap='round';
    c.strokeStyle='#0a0a0a'; c.lineWidth=b.wd;
    c.beginPath(); c.moveTo(bx,by); c.lineTo(ex,ey); c.stroke();
    c.strokeStyle=/^(viper|frelon|spectre|drone|phantom)$/.test(t.type)?'#e8e8e8':'#cfcfcf'; c.lineWidth=b.wl;
    c.beginPath(); c.moveTo(bx,by); c.lineTo(ex,ey); c.stroke();
    if(t.type==='titan' || t.type==='boss' || t.type==='mortier'){ /* frein de bouche */
      c.fillStyle='#0a0a0a'; c.beginPath(); c.arc(ex,ey,4.2,0,Math.PI*2); c.fill();
    }
    c.scale(dir,1);
    c.lineJoin='round';
    if(t.type==='titan') drawTitan(c, w, h, color);
    else if(t.type==='ranger') drawRanger(c, w, h, color);
    else if(t.type==='bousier') drawBousier(c, w, h, color, t);
    else if(t.type==='frelon') drawFrelon(c, w, h, color, t);
    else if(t.type==='mortier') drawMortier(c, w, h, color);
    else if(t.type==='spectre') drawSpectre(c, w, h, color, t);
    else if(t.type==='drone') drawDrone(c, w, h, color, t);
    else if(t.type==='phantom') drawPhantom(c, w, h, color, t);
    else if(t.type==='boss') drawBoss(c, w, h, color);
    else drawViper(c, w, h, color);
    if(t.acc && t.acc!=='none') drawAccessory(c, t.type, w, h, t.acc, color);
    if(t.frozen && t.alive){
      /* bloc de glace autour du tank */
      c.fillStyle='rgba(180,235,255,0.45)'; c.strokeStyle='rgba(230,250,255,0.95)'; c.lineWidth=1.5;
      c.beginPath(); c.moveTo(-w/2-4, h/2+2); c.lineTo(-w/2-6, -h*0.6); c.lineTo(-w*0.15, -h-4); c.lineTo(w*0.3, -h*0.85); c.lineTo(w/2+6, -h*0.4); c.lineTo(w/2+4, h/2+2); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle='rgba(255,255,255,0.8)'; c.beginPath(); c.moveTo(-w*0.3, -h*0.5); c.lineTo(-w*0.1, -h*0.75); c.stroke();
    }
    c.restore();
  }
  /* génératrice : socle, cuve vitrée où tourne l'énergie, deux bornes */
  function drawGen(c, w, h, col, t){
    var hw=w/2, hh=h/2, now=typeof performance!=='undefined' ? performance.now() : 0, on=t.alive;
    c.lineJoin='round'; c.strokeStyle='#000'; c.lineWidth=2;
    c.fillStyle='#1c1f26'; c.fillRect(-hw, hh-6, w, 6); c.strokeRect(-hw, hh-6, w, 6);
    c.fillStyle='#ffd400'; for(var i=0;i<4;i++) c.fillRect(-hw+3+i*10, hh-4.5, 5, 3);
    [-1,1].forEach(function(sd){
      c.fillStyle=shade(col,-0.35); roundRect(c, sd*hw*0.78-4, -hh+4, 8, h-10, 2); c.fill(); c.stroke();
      c.fillStyle=on ? '#5ff0ff' : '#333'; c.beginPath(); c.arc(sd*hw*0.78, -hh+2, 3.4, 0, Math.PI*2); c.fill(); c.stroke();
    });
    c.fillStyle=col; roundRect(c, -hw*0.55, -hh, w*0.55, h-6, 4); c.fill(); c.stroke();
    c.fillStyle='#08222b'; c.beginPath(); c.arc(0, -3, 8.5, 0, Math.PI*2); c.fill(); c.stroke();
    if(on){
      c.save(); c.shadowColor='#5ff0ff'; c.shadowBlur=8;
      c.strokeStyle='#5ff0ff'; c.lineWidth=2;
      for(var q=0;q<3;q++){ var a=now/260+q*Math.PI*2/3; c.beginPath(); c.arc(0, -3, 5.5, a, a+1.2); c.stroke(); }
      c.fillStyle='#eaffff'; c.beginPath(); c.moveTo(1.5,-9); c.lineTo(-3,-2); c.lineTo(0,-2); c.lineTo(-1.5,3); c.lineTo(3,-4); c.lineTo(0,-4); c.closePath(); c.fill();
      if(Math.sin(now/90)>0.75){ c.strokeStyle='rgba(190,250,255,0.9)'; c.lineWidth=1.2; c.beginPath(); c.moveTo(-hw*0.78,-hh+2); for(var j=1;j<6;j++) c.lineTo(-hw*0.78+w*0.78*j/6, -hh-3+(j%2?-3:3)); c.lineTo(hw*0.78,-hh+2); c.stroke(); }
      c.restore();
    }
  }
  /* accessoire posé sur le haut du tank (repère déjà tourné vers la visée) */
  var ACC_ANCHOR={titan:{x:-0.05, y:-0.74}, ranger:{x:0.05, y:-0.86}, viper:{x:0.36, y:-0.5}, bousier:{x:-0.08, y:-0.66}, frelon:{x:0.02, y:-0.86},
    mortier:{x:0.25, y:-0.95}, spectre:{x:0.1, y:-0.78}, drone:{x:0, y:-0.8}, phantom:{x:0.05, y:-1.05}, boss:{x:-0.05, y:-1.0}};
  function drawAccessory(c, type, w, h, acc, col){
    var an=ACC_ANCHOR[type], x=an.x*w, y=an.y*h;
    c.save();
    c.lineJoin='round'; c.lineCap='round';
    if(acc==='crown'){
      c.fillStyle='#FFD400'; c.strokeStyle='#000'; c.lineWidth=1;
      c.beginPath(); c.moveTo(x-6,y); c.lineTo(x-6,y-5); c.lineTo(x-3,y-2.5); c.lineTo(x,y-6.5); c.lineTo(x+3,y-2.5); c.lineTo(x+6,y-5); c.lineTo(x+6,y); c.closePath(); c.fill(); c.stroke();
      c.fillStyle='#ff0033'; c.beginPath(); c.arc(x,y-1.5,1,0,Math.PI*2); c.fill();
    } else if(acc==='horns'){
      c.fillStyle='#b0001a'; c.strokeStyle='#000'; c.lineWidth=1;
      [-1,1].forEach(function(sd){
        c.beginPath(); c.moveTo(x+sd*2,y); c.quadraticCurveTo(x+sd*7,y-2,x+sd*6,y-8); c.quadraticCurveTo(x+sd*5,y-3,x+sd*4.5,y+0.5); c.closePath(); c.fill(); c.stroke();
      });
    } else if(acc==='cap'){
      c.fillStyle=shade(col,-0.5); c.strokeStyle='#000'; c.lineWidth=1;
      c.beginPath(); c.arc(x,y,4.5,Math.PI,0); c.closePath(); c.fill(); c.stroke();
      c.fillRect(x+3,y-1,5,1.8); c.strokeRect(x+3,y-1,5,1.8);
    } else if(acc==='flag'){
      c.strokeStyle='#111'; c.lineWidth=1.2;
      c.beginPath(); c.moveTo(x-3,y); c.lineTo(x-3,y-14); c.stroke();
      c.fillStyle='#111'; c.fillRect(x-3,y-14,9,6);
      c.fillStyle='#fff'; c.beginPath(); c.arc(x+1.5,y-11,1.4,0,Math.PI*2); c.fill();
    } else if(acc==='star'){
      star(c, x, y-6, 5.5, '#FFE600'); c.strokeStyle='#000'; c.lineWidth=0.8;
    } else if(acc==='antenna'){
      c.strokeStyle='#111'; c.lineWidth=1.2; c.beginPath(); c.moveTo(x,y); c.lineTo(x,y-12); c.stroke();
      c.strokeStyle='#00e5ff'; c.lineWidth=1; c.beginPath(); c.arc(x,y-12,3,Math.PI*1.1,Math.PI*1.9); c.stroke(); c.beginPath(); c.arc(x,y-12,5.5,Math.PI*1.15,Math.PI*1.85); c.stroke();
      c.fillStyle='#ff3355'; c.beginPath(); c.arc(x,y-12,1.4,0,Math.PI*2); c.fill();
    } else if(acc==='wings'){
      c.fillStyle='rgba(255,255,255,0.95)'; c.strokeStyle='#000'; c.lineWidth=0.8;
      [-1,1].forEach(function(sd){ c.beginPath(); c.moveTo(x+sd*2,y-1); c.quadraticCurveTo(x+sd*12,y-12,x+sd*14,y-4); c.quadraticCurveTo(x+sd*9,y-4,x+sd*2,y+1); c.closePath(); c.fill(); c.stroke(); });
    } else if(acc==='skull'){
      c.fillStyle='#f1f1f1'; c.strokeStyle='#000'; c.lineWidth=1;
      c.beginPath(); c.arc(x,y-5,4.5,0,Math.PI*2); c.fill(); c.stroke(); c.fillRect(x-2.5,y-2,5,3); c.strokeRect(x-2.5,y-2,5,3);
      c.fillStyle='#000'; c.beginPath(); c.arc(x-1.6,y-5.5,1.1,0,Math.PI*2); c.arc(x+1.6,y-5.5,1.1,0,Math.PI*2); c.fill();
    } else if(acc==='flames'){
      var fl=c.createLinearGradient(0,y-12,0,y);
      fl.addColorStop(0,'#fff3a0'); fl.addColorStop(0.5,'#ff9d2f'); fl.addColorStop(1,'#e60012');
      c.fillStyle=fl; c.beginPath(); c.moveTo(x-6,y); c.quadraticCurveTo(x-6,y-7,x-3,y-11); c.quadraticCurveTo(x-2,y-6,x,y-13); c.quadraticCurveTo(x+2,y-6,x+4,y-10); c.quadraticCurveTo(x+6,y-6,x+6,y); c.closePath(); c.fill();
    } else if(acc==='santa'){
      c.fillStyle='#e60012'; c.strokeStyle='#000'; c.lineWidth=1;
      c.beginPath(); c.moveTo(x-6,y); c.quadraticCurveTo(x-3,y-11,x+7,y-9); c.quadraticCurveTo(x+3,y-6,x+6,y); c.closePath(); c.fill(); c.stroke();
      c.fillStyle='#fff'; roundRect(c, x-7, y-1.5, 14, 3.2, 1.5); c.fill(); c.stroke();
      c.beginPath(); c.arc(x+7.5,y-9,2.2,0,Math.PI*2); c.fill(); c.stroke();
    } else if(acc==='tophat'){
      c.fillStyle='#111'; c.strokeStyle='#000'; c.lineWidth=1;
      c.fillRect(x-7,y-1.5,14,2); c.fillRect(x-4.5,y-11,9,10);
      c.fillStyle='#c8102e'; c.fillRect(x-4.5,y-4,9,2);
      c.fillStyle='rgba(255,255,255,0.35)'; c.fillRect(x-3.5,y-10,1.4,6);
    } else if(acc==='propeller'){
      c.fillStyle=shade(col,0.3); c.strokeStyle='#000'; c.lineWidth=1;
      c.beginPath(); c.arc(x,y,4.5,Math.PI,0); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle='#111'; c.beginPath(); c.moveTo(x,y-4.5); c.lineTo(x,y-7.5); c.stroke();
      var pa=(typeof performance!=='undefined'?performance.now():0)/60, pl=8*Math.abs(Math.cos(pa));
      c.fillStyle='#e60012'; c.beginPath(); c.ellipse(x-pl/2,y-8,pl/2+0.5,1.3,0,0,Math.PI*2); c.fill();
      c.fillStyle='#2E6FF2'; c.beginPath(); c.ellipse(x+pl/2,y-8,pl/2+0.5,1.3,0,0,Math.PI*2); c.fill();
    } else if(acc==='viking'){
      c.fillStyle='#9aa1ab'; c.strokeStyle='#000'; c.lineWidth=1;
      c.beginPath(); c.arc(x,y,5,Math.PI,0); c.closePath(); c.fill(); c.stroke();
      c.fillStyle='#f3ead2';
      [-1,1].forEach(function(sd){ c.beginPath(); c.moveTo(x+sd*4,y-2); c.quadraticCurveTo(x+sd*10,y-4,x+sd*9,y-11); c.quadraticCurveTo(x+sd*7,y-5,x+sd*3.5,y-4.5); c.closePath(); c.fill(); c.stroke(); });
      c.fillStyle='#c9a227'; c.fillRect(x-5,y-1.6,10,1.6);
    } else if(acc==='bolt'){
      c.save(); c.shadowColor='#ffe600'; c.shadowBlur=6;
      c.fillStyle='#ffe600'; c.strokeStyle='#000'; c.lineWidth=0.8;
      c.beginPath(); c.moveTo(x+1,y-14); c.lineTo(x-4,y-5); c.lineTo(x,y-5); c.lineTo(x-2,y+1); c.lineTo(x+5,y-8); c.lineTo(x+1,y-8); c.closePath(); c.fill(); c.stroke();
      c.restore();
    } else if(acc==='orbit'){
      var oa=(typeof performance!=='undefined'?performance.now():0)/500;
      c.strokeStyle='rgba(255,255,255,0.5)'; c.lineWidth=0.8; c.beginPath(); c.ellipse(x,y-7,11,3.5,-0.2,0,Math.PI*2); c.stroke();
      c.fillStyle='#ffb020'; c.strokeStyle='#000'; c.beginPath(); c.arc(x,y-7,3,0,Math.PI*2); c.fill(); c.stroke();
      c.fillStyle='#9ae6ff'; c.beginPath(); c.arc(x+Math.cos(oa)*11,y-7+Math.sin(oa)*3.5-Math.cos(oa)*Math.sin(-0.2)*11,1.8,0,Math.PI*2); c.fill();
    } else if(acc==='halo'){
      c.strokeStyle='#FFE600'; c.lineWidth=1.6;
      c.beginPath(); c.ellipse(x,y-6,5.5,1.8,0,0,Math.PI*2); c.stroke();
    }
    c.restore();
  }
  function wheels(c, x0, x1, y, r, n){
    for(var i=0;i<n;i++){
      var x=x0+(x1-x0)*(n===1?0.5:i/(n-1));
      c.fillStyle='#2b2b2b'; c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.fill();
      c.fillStyle='#8a8a8a'; c.beginPath(); c.arc(x,y,r*0.45,0,Math.PI*2); c.fill();
    }
  }
  function drawTitan(c, w, h, col){
    var hw=w/2, hh=h/2;
    /* chenille épaisse */
    c.fillStyle='#0d0d0d';
    roundRect(c, -hw, hh*0.1, w, hh*0.9, 5); c.fill();
    c.strokeStyle='#444'; c.lineWidth=1;
    for(var x=-hw+3;x<hw-2;x+=4){ c.beginPath(); c.moveTo(x,hh*0.12); c.lineTo(x,hh*0.28); c.stroke(); }
    wheels(c, -hw+5, hw-5, hh*0.6, 3.2, 6);
    /* caisse blindée trapézoïdale */
    c.fillStyle=col; c.strokeStyle='#000'; c.lineWidth=2;
    c.beginPath();
    c.moveTo(-hw+1, hh*0.15); c.lineTo(hw+1, hh*0.15); c.lineTo(hw-3, -hh*0.45);
    c.lineTo(-hw+5, -hh*0.45); c.closePath(); c.fill(); c.stroke();
    /* plaques et rivets */
    c.fillStyle=shade(col,-0.35);
    c.fillRect(-hw+4, -hh*0.32, w*0.3, hh*0.38);
    c.fillRect(-hw+4+w*0.36, -hh*0.32, w*0.3, hh*0.38);
    c.fillStyle='#e9e9e9';
    for(var i=0;i<6;i++){ c.beginPath(); c.arc(-hw+5+i*(w-10)/5, hh*0.02, 0.9, 0, Math.PI*2); c.fill(); }
    /* éperon avant */
    c.fillStyle='#1a1a1a';
    c.beginPath(); c.moveTo(hw-1, hh*0.15); c.lineTo(hw+6, hh*0.05); c.lineTo(hw-2, -hh*0.3); c.closePath(); c.fill();
    /* tourelle carrée + trappe + fente de vision */
    c.fillStyle=shade(col,-0.15); c.strokeStyle='#000'; c.lineWidth=2;
    c.beginPath();
    c.moveTo(-w*0.3, -hh*0.45); c.lineTo(w*0.18, -hh*0.45); c.lineTo(w*0.12, -h*0.72);
    c.lineTo(-w*0.22, -h*0.72); c.closePath(); c.fill(); c.stroke();
    c.fillStyle='#111'; c.fillRect(-w*0.16, -h*0.8, w*0.14, 2.5);
    c.fillStyle='#FFE600'; c.fillRect(0, -h*0.62, w*0.1, 2);
  }
  function drawRanger(c, w, h, col){
    var hw=w/2, hh=h/2;
    c.fillStyle='#111';
    roundRect(c, -hw, hh*0.12, w, hh*0.85, 4); c.fill();
    wheels(c, -hw+4, hw-4, hh*0.58, 2.8, 4);
    /* caisse camouflée */
    c.fillStyle=col; c.strokeStyle='#000'; c.lineWidth=2;
    roundRect(c, -hw+1, -hh*0.42, w-2, hh*0.62, 3); c.fill(); c.stroke();
    c.save(); c.clip();
    c.fillStyle=shade(col,-0.45);
    [[-0.3,-0.2,4],[0.05,0.05,3.2],[0.32,-0.25,3.6],[-0.08,-0.35,2.4]].forEach(function(p){
      c.beginPath(); c.ellipse(p[0]*w, p[1]*h, p[2]*1.6, p[2], 0.4, 0, Math.PI*2); c.fill();
    });
    c.restore();
    /* étoile militaire */
    star(c, -w*0.2, -hh*0.1, 3.2, '#fff');
    /* antenne + fanion à l'arrière */
    c.strokeStyle='#111'; c.lineWidth=1.2;
    c.beginPath(); c.moveTo(-hw+3, -hh*0.4); c.lineTo(-hw-1, -h*1.05); c.stroke();
    c.fillStyle=col; c.beginPath(); c.moveTo(-hw-1,-h*1.05); c.lineTo(-hw+6,-h*0.98); c.lineTo(-hw-0.5,-h*0.88); c.fill();
    /* tête de soldat : visage, lunettes, casque */
    var cx=w*0.05, cy=-h*0.52;
    c.fillStyle='#e8b98a'; c.strokeStyle='#000'; c.lineWidth=1.5;
    c.beginPath(); c.arc(cx, cy+1.5, h*0.27, 0, Math.PI*2); c.fill(); c.stroke();
    c.fillStyle='#FFE600'; c.strokeStyle='#000'; c.lineWidth=1;
    roundRect(c, cx-1, cy+0.5, h*0.3, 2.6, 1); c.fill(); c.stroke();
    c.fillStyle=shade(col,-0.5); c.strokeStyle='#000'; c.lineWidth=1.5;
    c.beginPath(); c.arc(cx, cy, h*0.32, Math.PI, 0); c.closePath(); c.fill(); c.stroke();
    c.fillStyle='#000'; c.fillRect(cx-h*0.38, cy-0.6, h*0.76, 1.6);
    c.strokeStyle='#3a2a1a'; c.lineWidth=0.8;
    c.beginPath(); c.moveTo(cx+h*0.22,cy+0.5); c.lineTo(cx+h*0.12,cy+h*0.28); c.stroke();
  }
  function drawViper(c, w, h, col){
    var hw=w/2, hh=h/2;
    wheels(c, -hw+2, hw-5, hh*0.72, 2.2, 4);
    /* queue qui remonte */
    c.strokeStyle='#000'; c.lineWidth=4.5; c.lineCap='round';
    c.beginPath(); c.moveTo(-hw*0.7, hh*0.3); c.quadraticCurveTo(-hw-5, hh*0.3, -hw-4, -hh*0.7); c.stroke();
    c.strokeStyle=col; c.lineWidth=2.5;
    c.beginPath(); c.moveTo(-hw*0.7, hh*0.3); c.quadraticCurveTo(-hw-5, hh*0.3, -hw-4, -hh*0.7); c.stroke();
    /* corps en anneaux, du plus petit (arrière) au plus gros (avant) */
    var segs=[[-0.42,0.18,0.30],[-0.18,0.08,0.36],[0.08,0.02,0.40]];
    segs.forEach(function(sg, i){
      var x=sg[0]*w, y=sg[1]*h, r=sg[2]*h;
      c.fillStyle=col; c.strokeStyle='#000'; c.lineWidth=1.6;
      c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.fill(); c.stroke();
      c.fillStyle=shade(col,-0.4);
      c.beginPath(); c.arc(x, y-r*0.25, r*0.55, Math.PI*1.1, Math.PI*1.9); c.lineTo(x,y-r*0.1); c.fill();
      c.fillStyle=shade(col,0.55);
      c.beginPath(); c.ellipse(x, y+r*0.55, r*0.7, r*0.3, 0, 0, Math.PI*2); c.fill();
    });
    /* tête */
    var hx=w*0.36, hy=-h*0.22;
    c.fillStyle=col; c.strokeStyle='#000'; c.lineWidth=1.6;
    c.beginPath(); c.ellipse(hx, hy, h*0.42, h*0.3, -0.15, 0, Math.PI*2); c.fill(); c.stroke();
    /* langue fourchue */
    c.strokeStyle='#ff0033'; c.lineWidth=1;
    c.beginPath(); c.moveTo(hx+h*0.4, hy+1); c.lineTo(hx+h*0.62, hy+1.5);
    c.lineTo(hx+h*0.72, hy); c.moveTo(hx+h*0.62, hy+1.5); c.lineTo(hx+h*0.72, hy+3); c.stroke();
    /* crocs */
    c.fillStyle='#fff';
    c.beginPath(); c.moveTo(hx+h*0.18, hy+h*0.18); c.lineTo(hx+h*0.24, hy+h*0.36); c.lineTo(hx+h*0.3, hy+h*0.16); c.fill();
    /* oeil jaune à pupille fendue */
    c.fillStyle='#FFE600'; c.beginPath(); c.ellipse(hx+h*0.1, hy-h*0.08, 2.2, 1.7, 0, 0, Math.PI*2); c.fill();
    c.fillStyle='#000'; c.fillRect(hx+h*0.1-0.4, hy-h*0.08-1.5, 0.9, 3);
  }

  /* ---------- MORTIER : char d'artillerie trapu ----------
     chenilles basses, caisse anguleuse camouflée, râtelier d'obus à l'arrière,
     antenne radar en parabole, gros tube court. */
  function drawMortier(c, w, h, col){
    var hw=w/2, hh=h/2, i;
    c.fillStyle='#121212';
    roundRect(c, -hw, hh*0.15, w, hh*0.85, 4); c.fill();
    c.strokeStyle='#3d3d3d'; c.lineWidth=1;
    for(var x=-hw+3;x<hw-2;x+=5){ c.beginPath(); c.moveTo(x,hh*0.17); c.lineTo(x+2,hh*0.3); c.stroke(); }
    wheels(c, -hw+4, hw-4, hh*0.62, 2.8, 5);
    /* caisse */
    c.fillStyle=col; c.strokeStyle='#000'; c.lineWidth=2;
    c.beginPath(); c.moveTo(-hw, hh*0.18); c.lineTo(hw, hh*0.18); c.lineTo(hw-2, -hh*0.35); c.lineTo(hw*0.2, -hh*0.6); c.lineTo(-hw+3, -hh*0.6); c.closePath(); c.fill(); c.stroke();
    c.save(); c.clip();
    c.fillStyle=shade(col,-0.4);
    for(i=0;i<4;i++){ c.beginPath(); c.moveTo(-hw+i*9, hh*0.2); c.lineTo(-hw+i*9+5, hh*0.2); c.lineTo(-hw+i*9+12, -hh*0.6); c.lineTo(-hw+i*9+7, -hh*0.6); c.closePath(); c.fill(); }
    c.restore();
    /* râtelier d'obus */
    for(i=0;i<3;i++){
      var sx=-hw+4+i*4.2, sy=-hh*0.6;
      c.fillStyle='#c9a227'; c.strokeStyle='#000'; c.lineWidth=0.8;
      c.beginPath(); c.moveTo(sx-1.6, sy); c.lineTo(sx-1.6, sy-5); c.quadraticCurveTo(sx, sy-8.5, sx+1.6, sy-5); c.lineTo(sx+1.6, sy); c.closePath(); c.fill(); c.stroke();
      c.fillStyle='#7a2f12'; c.fillRect(sx-1.6, sy-2, 3.2, 1.2);
    }
    /* parabole radar */
    c.strokeStyle='#111'; c.lineWidth=1.2; c.beginPath(); c.moveTo(-hw*0.1, -hh*0.6); c.lineTo(-hw*0.05, -h*0.85); c.stroke();
    c.fillStyle='#d9dde3'; c.strokeStyle='#000'; c.lineWidth=1;
    c.beginPath(); c.ellipse(-hw*0.05, -h*0.92, 4.2, 2, -0.5, Math.PI*0.05, Math.PI*1.05); c.closePath(); c.fill(); c.stroke();
    c.fillStyle='#ff3355'; c.beginPath(); c.arc(-hw*0.05, -h*0.92, 0.9, 0, Math.PI*2); c.fill();
    /* tourelle-socle du mortier */
    c.fillStyle=shade(col,-0.2); c.strokeStyle='#000'; c.lineWidth=1.6;
    c.beginPath(); c.arc(hw*0.25, -hh*0.55, h*0.3, Math.PI, 0); c.closePath(); c.fill(); c.stroke();
    c.fillStyle='#FFE600'; c.fillRect(hw*0.05, -hh*0.25, 6, 1.6);
  }
  /* ---------- SPECTRE : glisseur furtif ----------
     coque anguleuse sombre qui flotte, visière lumineuse et écharpe de la
     couleur du joueur, lueur antigravité dessous. */
  function drawSpectre(c, w, h, col, t){
    var hw=w/2, hh=h/2, now=(typeof performance!=='undefined'?performance.now():0)/1000;
    var bob=Math.sin(now*4+(t?t.seat:0))*0.9;
    c.save(); c.translate(0, bob-1);
    /* lueur antigravité */
    var gl=c.createRadialGradient(0, hh*0.8, 1, 0, hh*0.8, hw);
    gl.addColorStop(0, 'rgba(180,120,255,0.75)'); gl.addColorStop(1, 'rgba(120,60,255,0)');
    c.fillStyle=gl; c.beginPath(); c.ellipse(0, hh*0.85, hw, hh*0.45, 0, 0, Math.PI*2); c.fill();
    /* écharpe qui flotte derrière */
    var wave=Math.sin(now*7)*2;
    c.fillStyle=col; c.strokeStyle='#000'; c.lineWidth=1;
    c.beginPath(); c.moveTo(-hw*0.3, -hh*0.7); c.quadraticCurveTo(-hw-4, -hh*0.9+wave, -hw-10, -hh*0.3+wave);
    c.lineTo(-hw-8, hh*0.1+wave); c.quadraticCurveTo(-hw-2, -hh*0.3+wave*0.5, -hw*0.3, -hh*0.2); c.closePath(); c.fill(); c.stroke();
    /* coque */
    var hg=c.createLinearGradient(0,-h*0.7,0,hh*0.6);
    hg.addColorStop(0,'#3c4250'); hg.addColorStop(0.5,'#1d2028'); hg.addColorStop(1,'#0b0c10');
    c.fillStyle=hg; c.strokeStyle='#000'; c.lineWidth=1.8;
    c.beginPath(); c.moveTo(-hw, hh*0.3); c.lineTo(-hw*0.75, -hh*0.4); c.lineTo(-hw*0.1, -h*0.72); c.lineTo(hw*0.55, -hh*0.55); c.lineTo(hw+3, hh*0.05); c.lineTo(hw*0.6, hh*0.45); c.lineTo(-hw*0.6, hh*0.5); c.closePath(); c.fill(); c.stroke();
    /* filets de couleur */
    c.strokeStyle=col; c.lineWidth=1.4;
    c.beginPath(); c.moveTo(-hw*0.8, hh*0.15); c.lineTo(hw*0.75, hh*0.1); c.stroke();
    c.beginPath(); c.moveTo(-hw*0.55, -hh*0.25); c.lineTo(-hw*0.05, -h*0.5); c.stroke();
    /* visière */
    c.save(); c.shadowColor=col; c.shadowBlur=8;
    c.fillStyle=shade(col,0.55);
    c.beginPath(); c.moveTo(hw*0.05, -hh*0.55); c.lineTo(hw*0.6, -hh*0.38); c.lineTo(hw*0.75, -hh*0.05); c.lineTo(hw*0.12, -hh*0.18); c.closePath(); c.fill();
    c.restore();
    c.fillStyle='rgba(255,255,255,0.8)'; c.fillRect(hw*0.2, -hh*0.42, 3, 1);
    /* ailerons */
    c.fillStyle='#2a2e38'; c.strokeStyle='#000'; c.lineWidth=1;
    c.beginPath(); c.moveTo(-hw*0.55, hh*0.45); c.lineTo(-hw*0.85, hh+1); c.lineTo(-hw*0.3, hh*0.48); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(hw*0.35, hh*0.42); c.lineTo(hw*0.55, hh+1); c.lineTo(hw*0.65, hh*0.38); c.closePath(); c.fill(); c.stroke();
    c.restore();
  }
  /* ---------- DRONE : quadricoptère, nacelle colorée, 4 rotors flous ---------- */
  function drawDrone(c, w, h, col, t){
    var hw=w/2, hh=h/2, now=(typeof performance!=='undefined'?performance.now():0)/1000;
    var bob=Math.sin(now*5+(t?t.seat:0))*1.1;
    c.save(); c.translate(0, bob-2);
    /* bras */
    c.strokeStyle='#1c1f26'; c.lineWidth=2.4;
    c.beginPath(); c.moveTo(-hw*0.3, -hh*0.1); c.lineTo(-hw-1, -hh*0.9); c.moveTo(hw*0.3, -hh*0.1); c.lineTo(hw+1, -hh*0.9); c.stroke();
    /* rotors (disques flous qui tournent) */
    [-hw-1, hw+1].forEach(function(rx, i){
      c.fillStyle='#2a2e38'; c.fillRect(rx-1.5, -hh*0.9-3, 3, 4);
      c.fillStyle='rgba(210,230,255,0.35)'; c.beginPath(); c.ellipse(rx, -hh*0.9-3, 9, 2.2, 0, 0, Math.PI*2); c.fill();
      var bl=Math.sin(now*60+i)*8;
      c.strokeStyle='rgba(30,30,30,0.8)'; c.lineWidth=1.4; c.beginPath(); c.moveTo(rx-bl, -hh*0.9-3); c.lineTo(rx+bl, -hh*0.9-3); c.stroke();
    });
    /* nacelle */
    var g1=c.createLinearGradient(0,-hh,0,hh);
    g1.addColorStop(0, shade(col,0.35)); g1.addColorStop(1, shade(col,-0.35));
    c.fillStyle=g1; c.strokeStyle='#000'; c.lineWidth=1.6;
    c.beginPath(); c.moveTo(-hw*0.75, -hh*0.25); c.quadraticCurveTo(0, -hh*1.35, hw*0.8, -hh*0.2); c.quadraticCurveTo(hw*0.9, hh*0.6, 0, hh*0.75); c.quadraticCurveTo(-hw*0.9, hh*0.6, -hw*0.75, -hh*0.25); c.closePath(); c.fill(); c.stroke();
    /* œil-caméra */
    c.fillStyle='#0b0c10'; c.beginPath(); c.arc(hw*0.38, hh*0.05, 3.6, 0, Math.PI*2); c.fill();
    c.save(); c.shadowColor='#ff3048'; c.shadowBlur=6; c.fillStyle='#ff3048'; c.beginPath(); c.arc(hw*0.42, hh*0.05, 1.6, 0, Math.PI*2); c.fill(); c.restore();
    /* en vol stationnaire : jets de poussée sous la nacelle */
    if(t && t.hover){
      var fl=0.6+0.4*Math.sin(now*40);
      [-hw*0.35, hw*0.35].forEach(function(jx){
        var jg=c.createLinearGradient(0, hh, 0, hh+10+fl*6);
        jg.addColorStop(0,'rgba(140,230,255,0.9)'); jg.addColorStop(1,'rgba(140,230,255,0)');
        c.fillStyle=jg; c.beginPath(); c.moveTo(jx-3, hh); c.lineTo(jx+3, hh); c.lineTo(jx, hh+10+fl*6); c.closePath(); c.fill();
      });
    }
    /* patins */
    c.strokeStyle='#1c1f26'; c.lineWidth=1.6;
    c.beginPath(); c.moveTo(-hw*0.5, hh*0.55); c.lineTo(-hw*0.6, hh+1); c.lineTo(-hw*0.15, hh+1); c.moveTo(hw*0.45, hh*0.55); c.lineTo(hw*0.55, hh+1); c.lineTo(hw*0.15, hh+1); c.stroke();
    c.restore();
  }
  /* ---------- PHANTOM : cape spectrale qui flotte, yeux brillants ---------- */
  function drawPhantom(c, w, h, col, t){
    var hw=w/2, hh=h/2, now=(typeof performance!=='undefined'?performance.now():0)/1000;
    var bob=Math.sin(now*3+(t?t.seat:0))*1.2;
    c.save(); c.translate(0, bob-1);
    /* traîne vaporeuse */
    var gl=c.createRadialGradient(0, hh*0.6, 1, 0, hh*0.6, hw+4);
    gl.addColorStop(0,'rgba(170,90,255,0.55)'); gl.addColorStop(1,'rgba(90,30,200,0)');
    c.fillStyle=gl; c.beginPath(); c.ellipse(0, hh*0.7, hw+4, hh*0.7, 0, 0, Math.PI*2); c.fill();
    /* cape */
    var g1=c.createLinearGradient(0,-h*0.8,0,hh);
    g1.addColorStop(0,'#2b2236'); g1.addColorStop(0.6,'#15101c'); g1.addColorStop(1,'rgba(20,10,30,0.2)');
    c.fillStyle=g1; c.strokeStyle='#000'; c.lineWidth=1.5;
    c.beginPath(); c.moveTo(-hw*0.55, -hh*0.6); c.quadraticCurveTo(0, -h*1.05, hw*0.6, -hh*0.55);
    c.quadraticCurveTo(hw*0.95, hh*0.2, hw, hh);
    for(var i=0;i<4;i++){ var x0=hw-(i+0.5)*w/4, wv=Math.sin(now*6+i)*2; c.lineTo(x0, hh*0.55+wv); c.lineTo(x0-w/8, hh+wv); }
    c.quadraticCurveTo(-hw*0.95, hh*0.2, -hw*0.55, -hh*0.6); c.closePath(); c.fill(); c.stroke();
    /* liseré de couleur */
    c.strokeStyle=col; c.lineWidth=1.6;
    c.beginPath(); c.moveTo(-hw*0.5, -hh*0.5); c.quadraticCurveTo(0, -h*0.95, hw*0.55, -hh*0.45); c.stroke();
    /* capuche vide + yeux */
    c.fillStyle='#07050a'; c.beginPath(); c.ellipse(hw*0.12, -hh*0.25, hw*0.42, hh*0.5, 0, 0, Math.PI*2); c.fill();
    c.save(); c.shadowColor=col; c.shadowBlur=9; c.fillStyle=shade(col,0.6);
    c.beginPath(); c.ellipse(hw*0.02, -hh*0.3, 2, 1.3, 0, 0, Math.PI*2); c.ellipse(hw*0.36, -hh*0.3, 2, 1.3, 0, 0, Math.PI*2); c.fill();
    c.restore();
    c.restore();
  }
  /* ---------- MÉGA-TITAN : le boss (Titan géant, pics et yeux rouges) ---------- */
  function drawBoss(c, w, h, col){
    drawTitan(c, w, h, col);
    var hw=w/2, hh=h/2;
    c.fillStyle='#1a1a1a'; c.strokeStyle='#000'; c.lineWidth=1;
    [-0.3,-0.1,0.1].forEach(function(f){ c.beginPath(); c.moveTo(f*w-3, -h*0.72); c.lineTo(f*w, -h*0.98); c.lineTo(f*w+3, -h*0.72); c.closePath(); c.fill(); });
    c.save(); c.shadowColor='#ff0000'; c.shadowBlur=10; c.fillStyle='#ff2020';
    c.fillRect(-w*0.12, -h*0.66, 5, 2.4); c.fillRect(-w*0.0, -h*0.66, 5, 2.4);
    c.restore();
    c.fillStyle='#e9e9e9';
    for(var i=0;i<4;i++){ c.beginPath(); c.moveTo(-hw+6+i*8, hh*0.95); c.lineTo(-hw+9+i*8, hh*1.25); c.lineTo(-hw+12+i*8, hh*0.95); c.fill(); }
  }
  /* ---------- BOUSIER : scarabée blindé sur six pattes mécaniques ----------
     carapace bombée aux reflets métalliques, élytres rivetés, épines dorsales,
     tête d'acier avec un grand écran vert lumineux et deux cornes. */
  function metalGrad(c, x0, y0, x1, y1){
    var g=c.createLinearGradient(x0,y0,x1,y1);
    g.addColorStop(0,'#f2f4f8'); g.addColorStop(0.35,'#a9b0bc'); g.addColorStop(0.7,'#6b7280'); g.addColorStop(1,'#3a3f48');
    return g;
  }
  function screenGlow(c, x, y, w, h, r, glow, core){
    c.save();
    c.shadowColor=glow; c.shadowBlur=8;
    var g=c.createLinearGradient(x, y, x, y+h);
    g.addColorStop(0, core); g.addColorStop(1, glow);
    c.fillStyle=g; roundRect(c, x, y, w, h, r); c.fill();
    c.restore();
    c.strokeStyle='#05070a'; c.lineWidth=1.4; roundRect(c, x, y, w, h, r); c.stroke();
    /* reflet */
    c.fillStyle='rgba(255,255,255,0.55)';
    c.beginPath(); c.moveTo(x+w*0.12, y+h*0.18); c.lineTo(x+w*0.45, y+h*0.18); c.lineTo(x+w*0.3, y+h*0.42); c.lineTo(x+w*0.1, y+h*0.42); c.closePath(); c.fill();
  }
  function drawBousier(c, w, h, col, t){
    var hw=w/2, hh=h/2, i;
    var step=(t && !t.grounded) ? 0.6 : 0;
    /* pattes : trois paires, articulées, dessinées derrière le corps */
    for(i=0;i<3;i++){
      var hipX=(-0.28+i*0.26)*w, hipY=hh*0.05;
      var kneeX=hipX+(i===2?5:-5), kneeY=-hh*0.25+(i%2?step*4:0);
      var footX=hipX+(i===2?7:-7)+(i===1?1:0), footY=hh;
      c.lineCap='round';
      c.strokeStyle='#05070a'; c.lineWidth=3.6;
      c.beginPath(); c.moveTo(hipX,hipY); c.lineTo(kneeX,kneeY); c.lineTo(footX,footY); c.stroke();
      c.strokeStyle='#7d8593'; c.lineWidth=1.8;
      c.beginPath(); c.moveTo(hipX,hipY); c.lineTo(kneeX,kneeY); c.lineTo(footX,footY); c.stroke();
      c.fillStyle='#d6dae1'; c.beginPath(); c.arc(kneeX,kneeY,1.4,0,Math.PI*2); c.fill();
      c.fillStyle='#22262d'; c.beginPath(); c.ellipse(footX,footY-0.6,2.2,1.1,0,0,Math.PI*2); c.fill();
    }
    /* ventre métallique */
    c.fillStyle=metalGrad(c,0,-hh*0.1,0,hh*0.5); c.strokeStyle='#05070a'; c.lineWidth=1.6;
    roundRect(c, -hw*0.85, -hh*0.05, w*0.78, hh*0.5, 3); c.fill(); c.stroke();
    /* carapace bombée (couleur du joueur, dégradé façon peinture laquée) */
    var cg=c.createLinearGradient(0,-h*0.75,0,hh*0.1);
    cg.addColorStop(0, shade(col,0.55)); cg.addColorStop(0.35, col); cg.addColorStop(1, shade(col,-0.55));
    c.fillStyle=cg; c.strokeStyle='#05070a'; c.lineWidth=2;
    c.beginPath();
    c.moveTo(-hw*0.92, hh*0.05);
    c.bezierCurveTo(-hw*1.0, -h*0.62, hw*0.32, -h*0.78, hw*0.52, -hh*0.1);
    c.lineTo(hw*0.5, hh*0.08);
    c.closePath(); c.fill(); c.stroke();
    /* fente des élytres + reflets */
    c.strokeStyle=shade(col,-0.7); c.lineWidth=1.2;
    c.beginPath(); c.moveTo(-hw*0.15, -h*0.6); c.quadraticCurveTo(-hw*0.1, -hh*0.4, -hw*0.25, hh*0.05); c.stroke();
    c.strokeStyle='rgba(255,255,255,0.55)'; c.lineWidth=1.4;
    c.beginPath(); c.moveTo(-hw*0.7, -hh*0.45); c.quadraticCurveTo(-hw*0.45, -h*0.62, -hw*0.1, -h*0.66); c.stroke();
    /* bande de blindage + rivets */
    c.fillStyle=metalGrad(c,0,-hh*0.12,0,hh*0.12); c.strokeStyle='#05070a'; c.lineWidth=1;
    roundRect(c, -hw*0.9, -hh*0.12, w*0.7, hh*0.24, 1.5); c.fill(); c.stroke();
    c.fillStyle='#1a1d22';
    for(i=0;i<5;i++){ c.beginPath(); c.arc(-hw*0.8+i*w*0.15, 0, 0.8, 0, Math.PI*2); c.fill(); }
    /* épines dorsales */
    c.fillStyle=metalGrad(c,0,-h*0.9,0,-h*0.5); c.strokeStyle='#05070a'; c.lineWidth=1;
    [[-0.32,-0.6],[-0.12,-0.7],[0.08,-0.66]].forEach(function(sp){
      var x=sp[0]*w, y=sp[1]*h;
      c.beginPath(); c.moveTo(x-2.2,y+1.5); c.lineTo(x-0.6,y-4.5); c.lineTo(x+2.2,y+1.5); c.closePath(); c.fill(); c.stroke();
    });
    /* pot d'échappement à l'arrière, lueur orange */
    c.fillStyle='#2a2e35'; roundRect(c, -hw-3, -hh*0.35, 4, 3, 1); c.fill();
    c.fillStyle='rgba(255,140,40,0.85)'; c.beginPath(); c.arc(-hw-3.2, -hh*0.35+1.5, 1.3, 0, Math.PI*2); c.fill();
    /* tête d'acier */
    var hx=hw*0.36, hy=-h*0.5;
    c.fillStyle=metalGrad(c,hx,hy,hx,hy+h*0.55); c.strokeStyle='#05070a'; c.lineWidth=1.6;
    roundRect(c, hx-1, hy, w*0.34, h*0.55, 3.5); c.fill(); c.stroke();
    /* grand écran vert */
    screenGlow(c, hx+1.2, hy+2, w*0.26, h*0.32, 2, '#19d27a', '#b6ffd8');
    /* yeux pixel */
    c.fillStyle='#06301a';
    roundRect(c, hx+w*0.07, hy+h*0.12, 2.2, 2.6, 0.8); c.fill();
    roundRect(c, hx+w*0.16, hy+h*0.12, 2.2, 2.6, 0.8); c.fill();
    /* cornes */
    [[0, -1],[1, 1]].forEach(function(hn){
      var bx=hx+w*0.3, by=hy+(hn[0]?h*0.45:h*0.08);
      c.fillStyle=metalGrad(c,bx,by-6,bx+6,by); c.strokeStyle='#05070a'; c.lineWidth=1;
      c.beginPath(); c.moveTo(bx-1, by-1.6); c.quadraticCurveTo(bx+6, by-2+hn[1]*0.5, bx+7.5, by-6.5+(hn[0]?3:0)); c.quadraticCurveTo(bx+4, by+0.5, bx-1, by+1.6); c.closePath(); c.fill(); c.stroke();
    });
  }
  /* ---------- FRELON : drone de combat en vol stationnaire ----------
     rotors-ailes translucides, abdomen rayé avec dard, cockpit-écran cyan
     façon visage, propulseur lumineux sous le ventre. */
  function drawFrelon(c, w, h, col, t){
    var hw=w/2, hh=h/2, now=(typeof performance!=='undefined'?performance.now():0)/1000;
    var bob=Math.sin(now*6+(t?t.seat:0))*0.8;
    c.save(); c.translate(0, bob-2);
    /* flamme du propulseur */
    var fl=c.createLinearGradient(0, hh*0.3, 0, hh+5);
    fl.addColorStop(0,'rgba(180,250,255,0.95)'); fl.addColorStop(0.5,'rgba(0,200,255,0.6)'); fl.addColorStop(1,'rgba(0,120,255,0)');
    c.fillStyle=fl;
    c.beginPath(); c.moveTo(-3.5, hh*0.35); c.lineTo(3.5, hh*0.35); c.lineTo(0.6+Math.sin(now*40)*0.8, hh+5); c.lineTo(-0.6, hh+5); c.closePath(); c.fill();
    /* patins */
    c.strokeStyle='#05070a'; c.lineWidth=1.8; c.lineCap='round';
    c.beginPath(); c.moveTo(-hw*0.5, hh*0.15); c.lineTo(-hw*0.7, hh*0.75); c.lineTo(-hw*0.25, hh*0.75); c.stroke();
    c.beginPath(); c.moveTo(hw*0.35, hh*0.15); c.lineTo(hw*0.55, hh*0.75); c.lineTo(hw*0.1, hh*0.75); c.stroke();
    /* ailes-rotors (derrière), qui vibrent */
    var flap=Math.sin(now*55)*0.25;
    [[-0.1,-0.95,-0.5],[0.12,-0.9,-0.25]].forEach(function(wg){
      c.save(); c.translate(wg[0]*w, wg[1]*hh); c.rotate(wg[2]+flap);
      var wgr=c.createLinearGradient(-9,0,9,0);
      wgr.addColorStop(0,'rgba(200,240,255,0.15)'); wgr.addColorStop(0.5,'rgba(220,250,255,0.55)'); wgr.addColorStop(1,'rgba(200,240,255,0.15)');
      c.fillStyle=wgr; c.strokeStyle='rgba(120,200,255,0.9)'; c.lineWidth=0.8;
      c.beginPath(); c.ellipse(-2,-3,10,3.4,0,0,Math.PI*2); c.fill(); c.stroke();
      c.strokeStyle='rgba(120,200,255,0.6)'; c.beginPath(); c.moveTo(-10,-3); c.lineTo(6,-3); c.stroke();
      c.restore();
    });
    /* abdomen rayé + dard */
    var ax=-hw*0.55, ay=hh*0.05;
    c.fillStyle='#d7dde6'; c.strokeStyle='#05070a'; c.lineWidth=1.2;
    c.beginPath(); c.moveTo(ax-hw*0.55, ay+1); c.lineTo(ax-hw*0.85, ay+3.5); c.lineTo(ax-hw*0.5, ay+3.2); c.closePath(); c.fill(); c.stroke();
    c.save();
    c.beginPath(); c.ellipse(ax, ay, hw*0.55, hh*0.55, -0.25, 0, Math.PI*2);
    var ag=c.createLinearGradient(0,ay-hh*0.6,0,ay+hh*0.6); ag.addColorStop(0, shade(col,0.45)); ag.addColorStop(1, shade(col,-0.45));
    c.fillStyle=ag; c.fill(); c.clip();
    c.fillStyle='#111317';
    for(var i=-2;i<=2;i++){ c.save(); c.translate(ax+i*3.4, ay); c.rotate(-0.25); c.fillRect(-0.9,-hh,1.8,h); c.restore(); }
    c.restore();
    c.strokeStyle='#05070a'; c.lineWidth=1.5; c.beginPath(); c.ellipse(ax, ay, hw*0.55, hh*0.55, -0.25, 0, Math.PI*2); c.stroke();
    /* corps principal (cockpit) */
    var bg=c.createLinearGradient(0,-h*0.7,0,hh*0.5);
    bg.addColorStop(0, shade(col,0.5)); bg.addColorStop(0.45, col); bg.addColorStop(1, shade(col,-0.5));
    c.fillStyle=bg; c.strokeStyle='#05070a'; c.lineWidth=2;
    roundRect(c, -hw*0.2, -h*0.62, w*0.62, h*0.84, 5); c.fill(); c.stroke();
    /* cadre métallique de l'écran */
    c.fillStyle=metalGrad(c,0,-h*0.55,0,h*0.1); c.lineWidth=1.2;
    roundRect(c, -hw*0.02, -h*0.52, w*0.46, h*0.5, 3.5); c.fill(); c.stroke();
    /* écran cyan : le « visage » du drone */
    screenGlow(c, hw*0.04, -h*0.47, w*0.38, h*0.4, 2.5, '#16b8ff', '#c9f6ff');
    c.fillStyle='#062a44';
    roundRect(c, hw*0.2, -h*0.36, 2.4, 3.2, 1); c.fill();
    roundRect(c, hw*0.52, -h*0.36, 2.4, 3.2, 1); c.fill();
    c.strokeStyle='#062a44'; c.lineWidth=0.9;
    c.beginPath(); c.moveTo(hw*0.24, -h*0.17); c.quadraticCurveTo(hw*0.4, -h*0.11, hw*0.56, -h*0.17); c.stroke();
    /* antenne lumineuse */
    c.strokeStyle='#05070a'; c.lineWidth=1.2;
    c.beginPath(); c.moveTo(hw*0.05, -h*0.62); c.lineTo(-hw*0.05, -h*0.9); c.stroke();
    c.fillStyle='#ff3355'; c.save(); c.shadowColor='#ff3355'; c.shadowBlur=6;
    c.beginPath(); c.arc(-hw*0.05, -h*0.92, 1.5, 0, Math.PI*2); c.fill(); c.restore();
    /* boulons */
    c.fillStyle='#1a1d22';
    [[-hw*0.12,-h*0.52],[-hw*0.12,h*0.12],[hw*0.98,-h*0.52]].forEach(function(b){ c.beginPath(); c.arc(b[0],b[1],0.8,0,Math.PI*2); c.fill(); });
    c.restore();
  }
  function star(c, x, y, r, col){
    c.fillStyle=col; c.beginPath();
    for(var i=0;i<10;i++){
      var rr=i%2?r*0.45:r, a=-Math.PI/2+i*Math.PI/5;
      c.lineTo(x+Math.cos(a)*rr, y+Math.sin(a)*rr);
    }
    c.closePath(); c.fill();
  }
  function roundRect(c,x,y,w,h,r){
    c.beginPath(); c.moveTo(x+r,y); c.lineTo(x+w-r,y); c.quadraticCurveTo(x+w,y,x+w,y+r);
    c.lineTo(x+w,y+h-r); c.quadraticCurveTo(x+w,y+h,x+w-r,y+h); c.lineTo(x+r,y+h); c.quadraticCurveTo(x,y+h,x,y+h-r);
    c.lineTo(x,y+r); c.quadraticCurveTo(x,y,x+r,y); c.closePath();
  }
  function drawTankLabel(t){
    var s=TANKS[t.type], col=tankColor(t);
    var y=t.y-s.h/2-24-(s.tall||0);
    ctx.font='bold 12px Oswald, sans-serif'; ctx.textAlign='center';
    ctx.fillStyle='#000'; ctx.fillText(t.name, t.x+1, y+1);
    ctx.fillStyle=t.seat===botsMySeat?'#FFE600':'#fff'; ctx.fillText(t.name, t.x, y);
    /* il va revenir : dans combien de tours */
    if(!t.alive && t.back && view.phase==='aiming'){
      ctx.font='bold 15px Oswald, sans-serif'; ctx.strokeStyle='#000'; ctx.lineWidth=3;
      var bk='🔧 revient '+((t.wait||1)<=1 ? 'au prochain tour' : 'dans '+t.wait+' tours');
      ctx.strokeText(bk, t.x, y+16); ctx.fillStyle='#ffb020'; ctx.fillText(bk, t.x, y+16);
    }
    if(!t.alive) return;
    if(t.heart){ ctx.font='11px sans-serif'; ctx.fillText(heartRow(t), t.x, y+13); return; }
    var bw=s.tall ? 110 : t.boss?64:40, frac=t.hp/maxHp(t);
    if(t._hpShown===undefined || t._hpShown<t.hp) t._hpShown=t.hp;
    t._hpShown+=(t.hp-t._hpShown)*0.06;
    ctx.fillStyle='#000'; ctx.fillRect(t.x-bw/2-1, y+4, bw+2, 7);
    ctx.fillStyle='rgba(255,255,255,0.85)'; ctx.fillRect(t.x-bw/2, y+5, bw*Math.max(0,t._hpShown)/maxHp(t), 5);
    ctx.fillStyle=frac<0.3 ? '#ff2a2a' : col; ctx.fillRect(t.x-bw/2, y+5, bw*frac, 5);
    if(view.phase==='aiming' && lockedSeats.indexOf(t.seat)!==-1){
      ctx.fillStyle='#7cff6e'; ctx.fillText('✔', t.x+bw/2+9, y+11);
    }
    if(t.dbl){ ctx.fillStyle='#ff3355'; ctx.fillText('×2', t.x-bw/2-11, y+11); }
    if(t.shieldNext){ ctx.fillText('🛡️', t.x-bw/2-(t.dbl?26:11), y+11); }
    if(t.frozen){ ctx.fillText('❄️', t.x+bw/2+(view.phase==='aiming' && lockedSeats.indexOf(t.seat)!==-1 ? 24 : 9), y+11); }
    if(t.curse){ ctx.fillStyle='#c08cff'; ctx.fillText('☠️'+t.curse.turns, t.x, y-14); }
  }
  /* projectile tiré par l'action visée (null : pas d'aperçu : ligne droite, frappe, saut…) */
  function previewProj(t, d){
    var s=TANKS[t.type], key=null;
    if(d.kind==='shot') key='shot';
    else if(d.kind==='atk') key=s.atk.key==='barrage' ? 'mortar' : s.atk.key;
    else if(d.kind==='spec') key=t.weapon;
    else if(d.kind==='gad') key=t.bonusGad;
    var pr=key && PROJ[key];
    return (pr && pr.g>0 && key!=='pellet') ? pr : null;
  }
  /* Aperçu de trajectoire : ~0,4 s de vol, calculé comme la simulation (gravité de la carte, vent) */
  function trajectoryPoints(t, a, p, pr){
    var s=TANKS[t.type], v=aimVec(a);
    var x=t.x+v.x*(s.w/2+4), y=t.y-s.h/2+v.y*(s.w/2+4), vx=v.x*p*pr.sp, vy=v.y*p*pr.sp;
    var G=GRAVITY*(view.goals && view.goals.grav || (MAPS[view.map]||{}).grav||1)*pr.g, wind=(view.wind||0)*WIND_ACC, d=DT/3, pts=[];
    for(var i=0;i<Math.round(0.4/d);i++){
      vy+=G*d; vx+=wind*d; x+=vx*d; y+=vy*d;
      if(x<0||x>=W||y>=H) break;
      if(y>=0 && view.grid && solidPx(view.grid, x, y)) break;
      if(i%4===0) pts.push({x:x, y:y});
    }
    return pts;
  }
  function drawAimArrow(){
    var t=myTank(), d=currentDef();
    if(view.rewatch || view.phase!=='aiming' || !t || !t.alive || !d || !d.aim || !aim.set) return;
    var pr=previewProj(t, d);
    if(pr){
      var pts=trajectoryPoints(t, aim.a, aim.p, pr);
      ctx.save();
      pts.forEach(function(q,i){
        var f=1-i/pts.length;
        ctx.fillStyle='rgba(255,255,255,'+(0.85*f).toFixed(2)+')'; ctx.strokeStyle='rgba(0,0,0,'+(0.6*f).toFixed(2)+')'; ctx.lineWidth=1;
        ctx.beginPath(); ctx.arc(q.x,q.y,2.6,0,Math.PI*2); ctx.fill(); ctx.stroke();
      });
      ctx.restore();
    }
    var s=TANKS[t.type], ox=t.x, oy=t.y-s.h/2;
    var len=20+aim.p*(AIM_MAX_LEN-20), v=aimVec(aim.a);
    var ex=ox+v.x*len, ey=oy+v.y*len;
    var thick=3+aim.p*9;
    var col = aim.locked ? 'rgba(124,255,110,0.9)' : (d.kind==='move'||d.kind==='surv' ? '#00e5ff' : '#FFE600');
    ctx.save();
    /* élastique du lance-pierre pendant qu'on tire */
    if(aim.dragging && aim.pull){
      var ax0=aim.anchor ? aim.anchor.x : ox, ay0=aim.anchor ? aim.anchor.y : oy;
      ctx.setLineDash([6,6]); ctx.strokeStyle='rgba(255,255,255,0.75)'; ctx.lineWidth=2/cam.zoom;
      ctx.beginPath(); ctx.moveTo(ax0-6,ay0); ctx.lineTo(aim.pull.x,aim.pull.y); ctx.lineTo(ax0+6,ay0); ctx.stroke();
      ctx.setLineDash([]);
      if(aim.anchor){ ctx.strokeStyle='#FFE600'; ctx.beginPath(); ctx.arc(ax0,ay0,10/cam.zoom,0,Math.PI*2); ctx.stroke(); }
      ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(aim.pull.x,aim.pull.y,6/cam.zoom,0,Math.PI*2); ctx.fill();
    }
    ctx.strokeStyle='#000'; ctx.lineWidth=thick+4; ctx.lineCap='round';
    ctx.beginPath(); ctx.moveTo(ox,oy); ctx.lineTo(ex,ey); ctx.stroke();
    ctx.strokeStyle=col; ctx.lineWidth=thick;
    ctx.beginPath(); ctx.moveTo(ox,oy); ctx.lineTo(ex,ey); ctx.stroke();
    var hs=10+aim.p*12, ang=Math.atan2(ey-oy, ex-ox);
    ctx.fillStyle=col; ctx.strokeStyle='#000'; ctx.lineWidth=2;
    ctx.beginPath();
    ctx.moveTo(ex+Math.cos(ang)*hs, ey+Math.sin(ang)*hs);
    ctx.lineTo(ex+Math.cos(ang+2.4)*hs, ey+Math.sin(ang+2.4)*hs);
    ctx.lineTo(ex+Math.cos(ang-2.4)*hs, ey+Math.sin(ang-2.4)*hs);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.font='bold 14px Oswald, sans-serif'; ctx.textAlign='center';
    ctx.fillStyle='#000'; ctx.fillText(Math.round(aim.p*100)+'%', ex+1, ey-hs-5);
    ctx.fillStyle='#fff'; ctx.fillText(Math.round(aim.p*100)+'%', ex, ey-hs-6);
    /* frappe aérienne : cible et les 3 points d'impact */
    if(d.kind==='spec' && t.weapon==='airstrike'){
      var tp=airTarget(t, aim.a, aim.p);
      ctx.strokeStyle='rgba(255,60,60,0.95)'; ctx.lineWidth=2;
      ctx.beginPath(); ctx.arc(tp.x, tp.y, 14, 0, Math.PI*2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(tp.x-20,tp.y); ctx.lineTo(tp.x+20,tp.y); ctx.moveTo(tp.x,tp.y-20); ctx.lineTo(tp.x,tp.y+20); ctx.stroke();
      ctx.setLineDash([4,6]);
      [-42,0,42].forEach(function(dx){ var x=clamp(tp.x+dx,8,W-8); ctx.beginPath(); ctx.moveTo(x, tp.y-46); ctx.lineTo(x, tp.y+6); ctx.stroke(); });
      ctx.setLineDash([]);
    }
    ctx.restore();
  }
  /* Zone d'effet des capacités qui ne sont pas des tirs : portée de l'arc électrique
     et du siphon, mur, dôme, point de téléportation, saut (trajectoire du tank). */
  /* ----- Traque : brouillard de guerre (purement visuel, côté joueur) ----- */
  var FOG_C=20, FOG_W=W/FOG_C, FOG_H=Math.ceil(H/FOG_C), SIGHT=190, PROJ_SIGHT=130;
  function resetFog(){
    view.fog = view.fogOn ? new Uint8Array(FOG_W*FOG_H) : null;
    view.seen={}; view.flares=[];
  }
  function reveal(x, y, r){
    if(!view.fog) return;
    var c0=Math.max(0,Math.floor((x-r)/FOG_C)), c1=Math.min(FOG_W-1,Math.floor((x+r)/FOG_C));
    var r0=Math.max(0,Math.floor((y-r)/FOG_C)), r1=Math.min(FOG_H-1,Math.floor((y+r)/FOG_C));
    for(var j=r0;j<=r1;j++) for(var i=c0;i<=c1;i++){
      var cx=(i+0.5)*FOG_C-x, cy=(j+0.5)*FOG_C-y;
      if(cx*cx+cy*cy<r*r) view.fog[j*FOG_W+i]=1;
    }
  }
  function sightSources(){
    var me=myTank(), src=[], now=performance.now();
    if(me && me.alive) src.push([me.x, me.y, SIGHT]);
    view.projs.forEach(function(pp){ if(pp.o===botsMySeat) src.push([pp.x, pp.y, PROJ_SIGHT]); });
    (view.flares||[]).forEach(function(f){ if(f.until>now) src.push([f.x, f.y, 120]); });
    return src;
  }
  function inSight(x, y, src){
    for(var i=0;i<src.length;i++){ var dx=x-src[i][0], dy=y-src[i][1]; if(dx*dx+dy*dy<src[i][2]*src[i][2]) return true; }
    return false;
  }
  var fogSrc=[];
  function updateFog(now){
    if(!view.fog) resetFog();
    view.flares=(view.flares||[]).filter(function(f){ return f.until>now; });
    fogSrc=sightSources();
    fogSrc.forEach(function(s0){ reveal(s0[0], s0[1], s0[2]); });
    /* position connue : seulement dans le champ de vision (tank, obus, explosion) ;
       sinon la dernière vue reste marquée, jusqu'à ce qu'on revoie l'endroit vide */
    view.tanks.forEach(function(t){
      if(!t.alive){ delete view.seen[t.seat]; return; }
      if(tankVisible(t)) view.seen[t.seat]={x:t.x, y:t.y};
      else { var sn=view.seen[t.seat]; if(sn && inSight(sn.x, sn.y, fogSrc)) delete view.seen[t.seat]; }
    });
  }
  function fogActive(){
    var me=myTank();
    return view.fogOn && view.fog && me && me.alive && view.phase!=='ended';
  }
  function tankVisible(t){
    if(!fogActive() || t.seat===botsMySeat || !t.alive) return true;
    var me=myTank(); if(me && t.team===me.team) return true;
    return inSight(t.x, t.y, fogSrc.length ? fogSrc : sightSources());
  }
  function drawFog(){
    if(!fogActive()) return;
    ctx.save();
    for(var j=0;j<FOG_H;j++) for(var i=0;i<FOG_W;i++){
      var x=(i+0.5)*FOG_C, y=(j+0.5)*FOG_C;
      if(!view.fog[j*FOG_W+i]){ ctx.fillStyle='rgba(6,6,12,0.96)'; ctx.fillRect(i*FOG_C, j*FOG_C, FOG_C+0.5, FOG_C+0.5); }
      else if(!inSight(x, y, fogSrc)){ ctx.fillStyle='rgba(6,6,12,0.42)'; ctx.fillRect(i*FOG_C, j*FOG_C, FOG_C+0.5, FOG_C+0.5); }
    }
    /* dernière position connue des ennemis cachés */
    ctx.font='bold 13px Oswald, sans-serif'; ctx.textAlign='center';
    view.tanks.forEach(function(t){
      var sn=view.seen && view.seen[t.seat];
      if(!t.alive || !sn || tankVisible(t)) return;
      ctx.fillStyle='rgba(255,60,60,0.85)'; ctx.fillText('❓ '+(t.name||''), sn.x, sn.y-16);
      ctx.strokeStyle='rgba(255,60,60,0.6)'; ctx.setLineDash([4,4]); ctx.beginPath(); ctx.arc(sn.x, sn.y, 16, 0, Math.PI*2); ctx.stroke(); ctx.setLineDash([]);
    });
    ctx.restore();
  }
  function viewFoes(t){ return view.tanks.filter(function(o){ return o.alive && !o.civil && !o.inv && o.seat!==t.seat && o.team!==t.team && tankVisible(o); }); }
  function nearestFoe(t, from, range, skip){
    var best=null, bd=range;
    viewFoes(t).forEach(function(o){ if(skip && skip.indexOf(o)!==-1) return; var d=Math.hypot(o.x-from.x, o.y-from.y); if(d<bd){ bd=d; best=o; } });
    return best;
  }
  function dashedCircle(x, y, r, col, fill){
    ctx.save();
    if(fill){ ctx.fillStyle=fill; ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill(); }
    ctx.setLineDash([8,6]); ctx.strokeStyle=col; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.stroke();
    ctx.restore();
  }
  function drawAbilityPreview(now){
    var t=myTank(), d=currentDef();
    if(view.rewatch || view.phase!=='aiming' || !t || !t.alive || !d || aim.locked) return;
    var s=TANKS[t.type], key = d.kind==='atk' ? s.atk.key : d.kind==='surv' ? s.surv.key : d.kind==='spec' ? t.weapon : d.kind==='gad' ? t.bonusGad : d.kind;
    if(d.kind==='move' && t.hover) key='fly';
    var pulse=0.5+0.5*Math.sin(now/200);
    /* pas encore visé : on montre la zone avec la visée actuelle du tank */
    var pa = aim.set ? aim.a : t.aim, pp = aim.set ? aim.p : (aim.p || 0.6);
    ctx.save();
    if(!aim.set) ctx.globalAlpha=0.6;
    if(key==='zap'){
      dashedCircle(t.x, t.y, 210, 'rgba(120,220,255,0.9)', 'rgba(120,220,255,0.08)');
      var a=nearestFoe(t, t, 210);
      if(a){
        ctx.strokeStyle='rgba(200,240,255,'+(0.5+0.5*pulse)+')'; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(t.x, t.y-s.h/2); ctx.lineTo(a.x, a.y); ctx.stroke();
        dashedCircle(a.x, a.y, 150, 'rgba(120,220,255,0.45)');
        var b=nearestFoe(t, a, 150, [a]);
        if(b){ ctx.setLineDash([4,5]); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
    } else if(key==='siphon'){
      dashedCircle(t.x, t.y, 230, 'rgba(120,255,140,0.9)', 'rgba(120,255,140,0.07)');
      var f=nearestFoe(t, t, 230);
      if(f){ ctx.strokeStyle='rgba(140,255,160,'+(0.5+0.5*pulse)+')'; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(t.x, t.y-s.h/2); ctx.stroke(); }
    } else if(key==='repair'){
      dashedCircle(t.x, t.y-4, Math.max(s.w,s.h)*0.9, 'rgba(124,255,110,0.9)');
      ctx.font='bold 14px Oswald, sans-serif'; ctx.textAlign='center'; ctx.fillStyle='#7cff6e'; ctx.fillText('+35 PV', t.x, t.y-s.h-14);
    } else if(key==='carapace'){
      dashedCircle(t.x, t.y-4, Math.max(s.w,s.h)*0.95, 'rgba(0,229,255,0.9)', 'rgba(0,229,255,0.12)');
    } else if(key==='fly' || key==='dash'){
      var fv=aimVec(pa), fd = key==='fly' ? (d.kind==='move' ? 60+pp*320 : 80+pp*340) : 120+pp*380, fx=t.x, fy=t.y, step=6, n=Math.round(fd/step);
      ctx.strokeStyle= key==='fly' ? 'rgba(200,230,255,0.85)' : 'rgba(190,120,255,0.9)'; ctx.lineWidth=2; ctx.setLineDash([6,6]);
      ctx.beginPath(); ctx.moveTo(fx, fy);
      for(var fi=0;fi<n;fi++){
        var nx2=fx+fv.x*step, ny2=fy+fv.y*step;
        if(key==='fly' && view.grid && (solidPx(view.grid, nx2, ny2) || nx2<0 || nx2>W || ny2<0)) break;
        fx=nx2; fy=ny2;
      }
      ctx.lineTo(fx, fy); ctx.stroke(); ctx.setLineDash([]);
      if(key==='dash'){ ctx.globalAlpha*=0.45; drawTank(ctx, {type:t.type, x:clamp(fx,s.w/2,W-s.w/2), y:fy, aim:t.aim, alive:true, acc:t.acc}, tankColor(t), 1); }
      else dashedCircle(fx, fy, 14, 'rgba(200,230,255,0.9)');
    } else if(d.kind==='atk' && key==='plasma'){
      ctx.strokeStyle='rgba(80,210,255,0.6)'; ctx.lineWidth=2; ctx.setLineDash([3,7]);
      [-0.05,0,0.05].forEach(function(da){ var vv=aimVec(pa+da); ctx.beginPath(); ctx.moveTo(t.x, t.y-s.h/2); ctx.lineTo(t.x+vv.x*420, t.y-s.h/2+vv.y*420); ctx.stroke(); });
      ctx.setLineDash([]);
    } else if(key==='hook'){
      var hv=aimVec(pa), hx=t.x, hy=t.y-s.h/2, hn=0;
      while(hn<400){ var qx=hx+hv.x*4, qy=hy+hv.y*4; if(qx<0||qx>W||qy<0||qy>H) break; hx=qx; hy=qy; hn+=4; if(view.grid && solidPx(view.grid, hx, hy)) break; }
      ctx.strokeStyle='rgba(220,225,235,0.85)'; ctx.lineWidth=2; ctx.setLineDash([3,5]);
      ctx.beginPath(); ctx.moveTo(t.x, t.y-s.h/2); ctx.lineTo(hx, hy); ctx.stroke(); ctx.setLineDash([]);
      dashedCircle(hx, hy, 8, 'rgba(220,225,235,0.95)');
    } else if(key==='ladder'){
      var lh=50+pp*190, lt=t.y-lh;
      ctx.strokeStyle='rgba(230,170,100,'+(0.6+0.3*pulse)+')'; ctx.lineWidth=2; ctx.setLineDash([4,4]);
      ctx.strokeRect(t.x-8, lt+s.h/2, 16, lh); ctx.setLineDash([]);
      ctx.globalAlpha*=0.4; drawTank(ctx, {type:t.type, x:t.x, y:lt, aim:t.aim, alive:true, acc:t.acc}, tankColor(t), 1);
    } else if(key==='bridge'){
      var bdir=Math.cos(pa)>=0 ? 1 : -1, bang=clamp(Math.atan2(Math.sin(pa), Math.abs(Math.cos(pa))), -0.52, 0.52), bl=60+pp*220;
      var bx0=t.x+bdir*(s.w/2-6), by0=t.y+s.h/2+1;
      ctx.strokeStyle='rgba(230,170,100,'+(0.6+0.3*pulse)+')'; ctx.lineWidth=7; ctx.setLineDash([6,3]);
      ctx.beginPath(); ctx.moveTo(bx0, by0+3); ctx.lineTo(bx0+bdir*Math.cos(bang)*bl, by0+3-Math.sin(bang)*bl); ctx.stroke(); ctx.setLineDash([]);
    } else if(key==='bunker'){
      drawDome(t.x, t.y-s.h/2, DOME_R, 0.55+0.3*pulse, now);
    } else if(key==='rampart'){
      var v=aimVec(pa), dist=50+pp*190, wx=t.x+v.x*dist, wy=t.y+v.y*dist;
      var cx0=(Math.floor(wx/CELL)-2)*CELL, cy0=(Math.floor(wy/CELL)-10)*CELL;
      ctx.fillStyle='rgba(200,200,210,'+(0.35+0.25*pulse)+')'; ctx.strokeStyle='#fff'; ctx.lineWidth=1.5; ctx.setLineDash([5,4]);
      ctx.fillRect(cx0, cy0, 4*CELL, 18*CELL); ctx.strokeRect(cx0, cy0, 4*CELL, 18*CELL);
    } else if(key==='tele'){
      var tv=aimVec(pa), td=60+pp*280;
      var tx=clamp(t.x+tv.x*td, s.w/2+2, W-s.w/2-2), ty=clamp(t.y+tv.y*td, s.h, H-s.h);
      ctx.globalAlpha*=0.35+0.3*pulse;
      drawTank(ctx, {type:t.type, x:tx, y:ty, aim:t.aim, alive:true, acc:t.acc}, tankColor(t), 1);
      ctx.globalAlpha= aim.set ? 1 : 0.6; dashedCircle(tx, ty, Math.max(s.w,s.h)*0.8, 'rgba(179,136,255,0.95)');
    }
    /* saut et propulsion : seulement le départ de la trajectoire (on ne montre
       pas où le tank va atterrir) */
    if(d.kind==='move' && t.hover){
      /* en vol : la ligne pointillée suffit */
    } else if(d.kind==='move' && Math.sin(pa)<DRIVE_SIN){
      /* roulage au sol : chevrons dans le sens de la marche */
      var dir=Math.cos(pa)>=0?1:-1;
      ctx.strokeStyle='rgba(0,229,255,0.85)'; ctx.lineWidth=3;
      for(var ci=0;ci<3;ci++){
        var cx2=t.x+dir*(s.w/2+10+ci*12+((now/90)%12)), cy2=t.y;
        ctx.globalAlpha=(aim.set?1:0.6)*(1-ci*0.28);
        ctx.beginPath(); ctx.moveTo(cx2-dir*5, cy2-6); ctx.lineTo(cx2, cy2); ctx.lineTo(cx2-dir*5, cy2+6); ctx.stroke();
      }
      ctx.globalAlpha=aim.set?1:0.6;
    } else if(d.kind==='move' || key==='boost'){
      var jv=aimVec(pa), sp=Math.max(JUMP_MIN, pp)*(key==='boost' ? 720 : s.jump);
      var x=t.x, y=t.y, vx=jv.x*sp, vy=jv.y*sp, G=GRAVITY*((MAPS[view.map]||{}).grav||1)*(view.mevent==='lowgrav'?0.6:1);
      for(var i=0;i<16;i++){
        vy+=G*DT; x+=vx*DT; y+=vy*DT;
        if(i%5===0){ ctx.fillStyle='rgba(0,229,255,'+(0.85*(1-i/16)).toFixed(2)+')'; ctx.beginPath(); ctx.arc(x,y,2.4,0,Math.PI*2); ctx.fill(); }
      }
    }
    ctx.restore();
  }
  /* échelles et ponts posés par les gadgets : dessinés là où le terrain tient encore */
  function drawBuilds(){
    var bl=view.builds; if(!bl || !bl.length || !view.grid) return;
    ctx.save();
    bl.forEach(function(b){
      if(b.k==='ladder'){
        for(var y=b.y0; y<b.y1; y+=4){
          if(!solidPx(view.grid, b.x, y+2)) continue;
          ctx.fillStyle='#6b4423'; ctx.fillRect(b.x-8, y, 3, 4); ctx.fillRect(b.x+5, y, 3, 4);
          if(((y-b.y0)%8)===0){ ctx.fillStyle='#c08a4e'; ctx.fillRect(b.x-7, y+1, 14, 2.5); }
        }
      } else if(b.k==='bridge'){
        var L=Math.hypot(b.x1-b.x0, b.y1-b.y0), n=Math.max(1, Math.round(L/6)), ang=Math.atan2(b.y1-b.y0, b.x1-b.x0);
        for(var i=0;i<=n;i++){
          var x=b.x0+(b.x1-b.x0)*i/n, y=b.y0+(b.y1-b.y0)*i/n;
          if(!solidPx(view.grid, x, y+3)) continue;
          ctx.save(); ctx.translate(x, y+1); ctx.rotate(ang);
          ctx.fillStyle= i%2 ? '#b07a42' : '#c48c50'; ctx.fillRect(-3, 0, 6, 6);
          ctx.fillStyle='#5a3a1c'; ctx.fillRect(-3, 0, 1, 6);
          ctx.restore();
        }
      }
    });
    ctx.restore();
  }
  /* téléporteurs (la Prison) : plot lumineux + numéro de la paire */
  /* Bulles de dialogue des bots (IA d'équipe) : elles s'affichent quand le tour se joue,
     pour ne pas trahir leurs actions secrètes pendant la visée */
  function drawSay(now){
    if(!view.say || view.phase!=='resolving') return;
    var placed=[];
    Object.keys(view.say).forEach(function(seat){
      var b=view.say[seat], t=null;
      if(!b.t0) b.t0=now;
      (view.tanks||[]).forEach(function(x){ if(String(x.seat)===String(seat)) t=x; });
      if(!t || !t.alive || !tankVisible(t)) return;
      var age=(now-b.t0)/1000; if(age>4.5) return;
      var a=Math.min(1, age*4)*(age>3.5?Math.max(0,4.5-age):1);
      ctx.save(); ctx.globalAlpha=a;
      ctx.font='bold 13px Oswald, sans-serif'; ctx.textAlign='center';
      var w=ctx.measureText(b.text).width+16, x=clamp(t.x, w/2+4, W-w/2-4), y=t.y-58-Math.min(1,age*4)*4;
      /* deux bots proches : les bulles s'empilent au lieu de se chevaucher */
      for(var k=0;k<placed.length;k++){ var q=placed[k]; if(Math.abs(q.x-x)<(q.w+w)/2+4 && Math.abs(q.y-y)<26){ y=q.y-26; k=-1; } }
      placed.push({x:x, y:y, w:w});
      ctx.fillStyle='rgba(10,12,20,0.85)'; roundRect(ctx, x-w/2, y-15, w, 22, 8); ctx.fill();
      ctx.strokeStyle='rgba(255,255,255,0.5)'; ctx.lineWidth=1; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(t.x-5, y+7); ctx.lineTo(t.x+5, y+7); ctx.lineTo(t.x, y+14); ctx.closePath(); ctx.fillStyle='rgba(10,12,20,0.85)'; ctx.fill();
      ctx.fillStyle='#fff'; ctx.fillText(b.text, x, y+1);
      ctx.restore();
    });
  }
  /* tampons encreurs, en pixels de l'écran : au-dessus du tank ; s'il est hors du cadre, au bord ;
     s'il est caché dans le brouillard, en haut (pour ne pas trahir sa position) */
  var INK={r:'#D4001A', b:'#1746C8', v:'#0A7A35', n:'#16161a'};
  function drawStamps(now){
    var S=view.stamps, k=smallScreen() ? 2 : 1.15, top=0; if(!S) return;
    Object.keys(S).forEach(function(seat){
      var b=S[seat], t=findViewTank(+seat), q=stampOf(b.k), a=now-b.t0;
      if(!t || a>3400){ delete S[seat]; return; }
      a=Math.max(0, a);
      var hid=!tankVisible(t), p=hid ? {x:W/2, y:96+44*k*top++} : toScreen(t.x, t.y-TANKS[t.type].h/2-44), z=calm.matches ? 1 : a<110 ? 1.9-a/110*0.9 : a<170 ? 1-Math.sin((a-110)/60*Math.PI)*0.06 : 1;
      ctx.save(); ctx.font=Math.round(21*k)+'px "Bebas Neue", Oswald, sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
      var w=ctx.measureText(q[1]).width+22*k, h=30*k, x=clamp(p.x, w/2+10, W-w/2-10), y=clamp(p.y-h*0.4, h, H-h), far=hid || Math.abs(x-p.x)>w*0.3 || Math.abs(y-(p.y-h*0.4))>h;
      ctx.globalAlpha=a>3000 ? Math.max(0, (3400-a)/400) : calm.matches ? 1 : Math.min(1, a/60);
      ctx.translate(x, y); ctx.rotate(-0.09+((+seat*37+q[1].length*13)%7)*0.022); ctx.scale(z, z);
      ctx.fillStyle='rgba(0,0,0,0.45)'; ctx.fillRect(-w/2+3*k, -h/2+3*k, w, h);
      ctx.fillStyle='#FBF6E6'; ctx.fillRect(-w/2, -h/2, w, h);
      ctx.strokeStyle=ctx.fillStyle=INK[q[2]]; ctx.lineWidth=2.6*k; ctx.strokeRect(-w/2+3*k, -h/2+3*k, w-6*k, h-6*k);
      ctx.fillText(q[1], 0, 1.5*k);
      /* l'encre a mal pris par endroits */
      ctx.fillStyle='rgba(251,246,230,0.75)'; for(var i=0;i<9;i++) ctx.fillRect(-w/2+((i*53+seat*17)%97)/97*w, -h/2+((i*31+seat*7)%89)/89*h, 1.7*k, 0.9*k);
      if(far){ ctx.font=Math.round(12*k)+'px Oswald, sans-serif'; ctx.lineWidth=3*k; ctx.strokeStyle='#000'; ctx.strokeText(t.name, 0, h/2+9*k); ctx.fillStyle='#FFE600'; ctx.fillText(t.name, 0, h/2+9*k); }
      ctx.restore();
    });
  }
  /* le choix des tampons, et le bouton pour ne plus voir ceux des autres */
  var stampsOff=false; try{ stampsOff=localStorage.getItem('bots_stamps_off')==='1'; }catch(e){}
  var stampFree=0;
  function toggleStamps(show){
    var el=$('botsTaunts'); if(show===undefined) show=el.hidden;
    if(show && !myTank()) return;
    if(show && !el.childElementCount){
      el.innerHTML='<div class="bots-taunt-grid">'+STAMPS.map(function(q){ return '<button type="button" class="bots-taunt ink-'+q[2]+'" data-k="'+q[0]+'">'+escapeHtml(q[1])+'</button>'; }).join('')+'</div>'+
        '<button type="button" class="bots-taunt-off" id="botsTauntOff"></button>';
      el.addEventListener('click', function(e){
        var b=e.target.closest ? e.target.closest('button') : null; if(!b) return;
        if(b.id==='botsTauntOff'){ stampsOff=!stampsOff; try{ localStorage.setItem('bots_stamps_off', stampsOff ? '1' : '0'); }catch(x){} if(stampsOff) view.stamps={}; sfxToggle(); label(); return; }
        if(Date.now()<stampFree) return;
        stampFree=Date.now()+STAMP_WAIT+150;
        if(botsNetRole==='host') hostStamp(botsMySeat, b.getAttribute('data-k')); else net.send({type:'stamp', k:b.getAttribute('data-k')});
        toggleStamps(false); $('botsTauntBtn').disabled=true;
        setTimeout(function(){ $('botsTauntBtn').disabled=false; }, STAMP_WAIT+150);
      });
    }
    function label(){ $('botsTauntOff').textContent = stampsOff ? '🔕 Tampons des autres : cachés (appuie pour les voir)' : '🔔 Tampons des autres : affichés (appuie pour les cacher)'; }
    if(show){ if($('botsTauntBtn').disabled) return; label(); }
    el.hidden=!show; $('botsTauntBtn').setAttribute('aria-expanded', show ? 'true' : 'false');
  }
  $('botsTauntBtn').addEventListener('click', function(){ sfxToggle(); toggleStamps(); });
  document.addEventListener('pointerdown', function(e){ if(!$('botsTaunts').hidden && !e.target.closest('#botsTaunts,#botsTauntBtn')) toggleStamps(false); });
  function drawPads(now){
    var pads=view.pads; if(!pads || !pads.length) return;
    ctx.save();
    pads.forEach(function(pd, i){
      var pair=Math.min(i, pd.to), hue=[190, 285, 40][Math.floor(pair/2)%3]||190, a=0.55+0.35*Math.sin(now/220+i);
      ctx.fillStyle='hsl('+hue+',90%,55%)'; ctx.fillRect(pd.x-16, pd.y-4, 32, 5);
      var gr=ctx.createLinearGradient(0, pd.y-34, 0, pd.y);
      gr.addColorStop(0,'hsla('+hue+',100%,60%,0)'); gr.addColorStop(1,'hsla('+hue+',100%,60%,'+(0.45*a)+')');
      ctx.fillStyle=gr; ctx.fillRect(pd.x-14, pd.y-34, 28, 30);
      ctx.font='bold 11px Oswald, sans-serif'; ctx.textAlign='center'; ctx.fillStyle='#fff';
      ctx.fillText('🌀'+(Math.floor(pair/2)+1), pd.x, pd.y-38);
    });
    ctx.restore();
  }
  /* ----- l'événement ultra rare : « il arrive »… puis le chat tombe du ciel ----- */
  var catImg=new Image(); catImg.src='img/bots/chat.png?v=1';
  function drawCat(now){
    var te=view.tevent;
    /* tour d'avant : l'avertissement ; tour du chat : son ombre grandit au sol */
    if(te && (te.k==='catwarn' || te.k==='cat') && view.phase==='aiming' && !view.cat){
      var pu=0.5+0.5*Math.sin(now/180);
      ctx.save(); ctx.textAlign='center';
      ctx.font='bold 30px "Bebas Neue", Oswald, sans-serif';
      ctx.fillStyle='rgba(0,0,0,0.6)'; ctx.fillRect(W/2-190, 52, 380, 42);
      ctx.fillStyle= te.k==='cat' ? 'rgba(255,40,40,'+(0.6+0.4*pu)+')' : 'rgba(255,200,40,'+(0.6+0.4*pu)+')';
      ctx.fillText(te.k==='cat' ? '😼 IL EST LÀ…' : '⚠️ DANS 1 TOUR… IL ARRIVE', W/2, 83);
      if(te.k==='cat'){
        var left=Math.max(0, turnEndsAt-Date.now())/(bs.timer*1000||30000);
        ctx.fillStyle='rgba(0,0,0,'+(0.25+0.35*(1-left))+')';
        ctx.beginPath(); ctx.ellipse(W/2, H-40, 120+120*(1-left), 22+16*(1-left), 0, 0, Math.PI*2); ctx.fill();
      }
      ctx.restore();
    }
    var c=view.cat; if(!c) return;
    var t=(now-c.start)/1000;
    if(t>5){ view.cat=null; return; }
    var w=470, h=w*148/183, yEnd=H-h*0.85, k=Math.min(1,t);
    var y = -h + (yEnd+h)*k*k, rot = t<1 ? (1-t)*0.5*Math.sin(t*14) : 0;
    ctx.save();
    if(t<1){ ctx.fillStyle='rgba(0,0,0,'+(0.2+0.5*k)+')'; ctx.beginPath(); ctx.ellipse(W/2, H-40, 140+100*k, 26+10*k, 0, 0, Math.PI*2); ctx.fill(); }
    ctx.globalAlpha = t>4 ? Math.max(0, 5-t) : 1;
    ctx.translate(W/2, y+h/2); ctx.rotate(rot);
    if(catImg.complete && catImg.naturalWidth) ctx.drawImage(catImg, -w/2, -h/2, w, h);
    else { ctx.font='260px serif'; ctx.textAlign='center'; ctx.fillText('😼', 0, 90); }
    ctx.restore();
  }
  /* dôme d'énergie (Mortier) : bulle hexagonale translucide */
  function drawDome(x, y, r, a, now){
    ctx.save();
    var gr=ctx.createRadialGradient(x, y, r*0.3, x, y, r);
    gr.addColorStop(0,'rgba(90,200,255,0)'); gr.addColorStop(1,'rgba(90,200,255,'+(0.28*a)+')');
    ctx.fillStyle=gr; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle='rgba(140,225,255,'+(0.9*a)+')'; ctx.lineWidth=2.5;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI*2); ctx.stroke();
    ctx.lineWidth=1; ctx.strokeStyle='rgba(140,225,255,'+(0.35*a)+')';
    for(var i=0;i<6;i++){ var an=now/1500+i*Math.PI/3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x+Math.cos(an)*r, y+Math.sin(an)*r); ctx.stroke(); }
    ctx.restore();
  }
  function drawDomes(now){
    (view.domes||[]).forEach(function(dm){
      var flash = dm.hit && now-dm.hit<250 ? 1.6 : 1;
      drawDome(dm.x, dm.y, dm.r, Math.min(1, 0.75*flash), now);
    });
  }
  /* points visés par la pluie de météorites / l'orage */
  function drawTurnEvent(now){
    var te=view.tevent; if(!te || !te.pts || !te.pts.length) return;
    ctx.save();
    var a=0.5+0.4*Math.sin(now/150);
    te.pts.forEach(function(x){
      var gy=0; while(view.grid && gy<H-4 && !solidPx(view.grid, x, gy)) gy+=4;
      ctx.strokeStyle= te.k==='thunder' ? 'rgba(180,220,255,'+a+')' : 'rgba(255,140,40,'+a+')';
      ctx.setLineDash([6,8]); ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(x, 20); ctx.lineTo(x, gy); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(x, gy, te.k==='thunder' ? 22 : 30, 0, Math.PI*2); ctx.stroke();
      ctx.font='18px sans-serif'; ctx.textAlign='center'; ctx.fillText(te.k==='thunder' ? '⚡' : '☄️', x, 44);
    });
    ctx.restore();
  }
  /* Inclinaison purement visuelle : suit la pente au sol, penche dans le
     sens du mouvement en l'air (les rebonds se voient mieux). */
  function updateTilts(dt){
    var g=view.grid;
    view.tanks.forEach(function(t){
      var s=TANKS[t.type];
      function ground(x){
        for(var dy=0;dy<=10;dy+=1){ if(solidPx(g, x, t.y+s.h/2+dy)) return dy; }
        return -1;
      }
      var l=ground(t.x-s.w/2+2), r=ground(t.x+s.w/2-2), target;
      if(l>=0 && r>=0) target=Math.atan2(r-l, s.w-4);
      else {
        var vx=(t._px!==undefined && dt>0) ? (t.x-t._px)/dt : 0;
        target=clamp(vx*0.0011, -0.45, 0.45);
      }
      /* retombée au sol : le tank se tasse et soulève de la poussière */
      var vy=(t._py!==undefined && dt>0) ? (t.y-t._py)/dt : 0;
      if(t.alive && t._vy>170 && vy<60 && (l>=0 || r>=0) && (view.replay||view.rewatch)){
        var fx=tankFx(t.seat); fx.sqAt=performance.now(); fx.sq=clamp(t._vy/1100, 0.14, 0.32);
        if(tankVisible(t)) addSparks(t.x, t.y+s.h/2, '#d8c8a8', 6);
      }
      t._py=t.y; t._vy=vy;
      t._px=t.x;
      t._tilt=(t._tilt||0)+(clamp(target,-0.7,0.7)-(t._tilt||0))*Math.min(1,dt*10);
    });
  }
  var lastFrame=performance.now();
  /* particules : étincelles, éclats, fumée, souffles */
  function drawParticles(dt){
    view.particles=view.particles.filter(function(p){
      p.life-=dt;
      if(p.life<=0) return false;
      if(p.smoke){
        var ks=p.life/p.max; if(p.drag){ var dg=Math.exp(-p.drag*dt); p.vx*=dg; p.vy=p.vy*dg-8*dt; }
        p.x+=p.vx*dt; p.y+=p.vy*dt;
        ctx.globalAlpha=(p.a||0.5)*Math.min(1, ks*1.6); ctx.fillStyle=p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.r*(2.1-1.2*ks), 0, Math.PI*2); ctx.fill(); ctx.globalAlpha=1;
      } else if(p.chunk){
        p.vy+=540*dt; p.x+=p.vx*dt; p.y+=p.vy*dt; p.rot+=p.vr*dt;
        if(p.vy>0 && solidPx(view.grid, p.x, p.y+1)){ p.vy*=-0.32; p.vx*=0.55; p.vr*=0.4; p.y-=2; }
        ctx.save(); ctx.globalAlpha=Math.min(1, p.life*4); ctx.translate(p.x,p.y); ctx.rotate(p.rot);
        ctx.fillStyle=p.c; ctx.strokeStyle='#0a0a0a'; ctx.lineWidth=1.2;
        ctx.beginPath(); ctx.moveTo(-p.s,-p.s*0.5); ctx.lineTo(p.s*0.2,-p.s); ctx.lineTo(p.s,p.s*0.1); ctx.lineTo(p.s*0.1,p.s*0.8); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      } else if(p.conf){
        /* confettis, papiers, gros pixels, petites étoiles */
        var dc=Math.exp(-(p.drag||0)*dt); p.vx*=dc; p.vy=p.vy*dc+p.g*dt; p.x+=p.vx*dt; p.y+=p.vy*dt; p.rot+=p.vr*dt;
        ctx.save(); ctx.globalAlpha=Math.min(1, p.life*3); ctx.translate(p.x, p.y);
        if(p.star){ ctx.rotate(p.rot); CG.botsFx.star(ctx, 0, 0, p.s, 5, 3, p.c, '#0a0a0a'); }
        else { ctx.rotate(p.rot); ctx.fillStyle=p.c; var ch=p.s*p.k*(p.vr ? Math.max(0.25, Math.abs(Math.cos(p.rot*1.7))) : 1); ctx.fillRect(-p.s/2, -ch/2, p.s, ch); }
        ctx.restore();
      } else if(p.fly){
        /* le tank part dans le ciel en tournoyant, de plus en plus petit… et une étoile scintille */
        var kf=1-p.life/p.max; p.vy+=250*dt; p.x+=p.vx*dt; p.y+=p.vy*dt; p.rot+=p.vr*dt; p.x=clamp(p.x, 20, W-20); p.y=Math.max(p.y, 34);
        if(kf<0.72){ ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); drawTank(ctx, {type:p.t.type, aim:p.t.aim, alive:true, acc:p.t.acc, x:0, y:0}, p.col, 1-kf*0.95); ctx.restore(); }
        else { var kt=Math.sin((kf-0.72)/0.28*Math.PI)*15; ctx.save(); ctx.translate(p.x, p.y); ctx.fillStyle='#fff'; for(var r4=0;r4<2;r4++){ ctx.beginPath(); ctx.moveTo(-kt,0); ctx.lineTo(0,-kt*0.16); ctx.lineTo(kt,0); ctx.lineTo(0,kt*0.16); ctx.fill(); ctx.rotate(Math.PI/2); } ctx.restore(); }
      } else if(p.mouche){
        var am=p.a+(p.max-p.life)*p.s, mx=p.x+Math.cos(am)*p.r+Math.sin(am*3.1)*5, my=p.y+Math.sin(am*1.7)*p.r*0.5+Math.cos(am*4.3)*3; ctx.globalAlpha=Math.min(1, p.life*2, Math.max(0, (p.max-p.life-0.7)*2));
        ctx.fillStyle='#141414'; ctx.beginPath(); ctx.arc(mx, my, 1.7, 0, Math.PI*2); ctx.fill(); ctx.fillStyle='rgba(255,255,255,0.8)'; ctx.fillRect(mx-2.6, my-2.6, 2, 1.3); ctx.fillRect(mx+0.6, my-2.6, 2, 1.3); ctx.globalAlpha=1;
      } else if(p.ghost){
        var kg=1-p.life/p.max; p.y+=p.vy*dt; ctx.save(); ctx.globalAlpha=0.92*Math.min(1, p.life*1.2, kg*8);
        drawGhost(ctx, p.x+Math.sin(kg*11)*9, p.y, 1+kg*0.25, kg); ctx.restore();
      } else if(p.burst){
        var kb=1-p.life/p.max, rb=p.r*(0.45+0.65*Math.sqrt(kb)); ctx.globalAlpha=Math.min(1, (1-kb)*2.5);
        CG.botsFx.star(ctx, p.x, p.y, rb, 11, p.seed, '#FFB000', '#0a0a0a'); CG.botsFx.star(ctx, p.x, p.y, rb*0.6, 9, p.seed+3, '#FFF7C8'); ctx.globalAlpha=1;
      } else if(p.flame){
        CG.botsFx.star(ctx, p.x, p.y, p.r*(0.7+0.5*(1-p.life/p.max)), 6, p.seed, '#FFF3A0', '#FF7A00');
      } else if(p.ring && p.quake){
        var kq=1-p.life/p.max;
        ctx.strokeStyle='rgba(190,140,80,'+(1-kq)+')'; ctx.lineWidth=6;
        ctx.beginPath(); ctx.ellipse(p.x,p.y,p.r*kq,p.r*kq*0.25,0,0,Math.PI*2); ctx.stroke();
      } else if(p.ring){
        var k=1-p.life/p.max;
        ctx.strokeStyle='rgba('+(p.rgb||'255,230,0')+','+(1-k)+')'; ctx.lineWidth=4;
        ctx.beginPath(); ctx.arc(p.x,p.y,p.r*(0.4+k*0.8),0,Math.PI*2); ctx.stroke();
        ctx.fillStyle='rgba('+(p.rgb||'255,0,51')+','+(0.5*(1-k))+')';
        ctx.beginPath(); ctx.arc(p.x,p.y,p.r*(0.3+k*0.6),0,Math.PI*2); ctx.fill();
      } else {
        p.vy+=300*dt; p.x+=p.vx*dt; p.y+=p.vy*dt;
        ctx.globalAlpha=Math.max(0,p.life/p.max);
        ctx.fillStyle=p.c; ctx.fillRect(p.x-p.s/2,p.y-p.s/2,p.s,p.s);
        ctx.globalAlpha=1;
      }
      return true;
    });
  }
  /* petit fantôme (K.O. « R.I.P. »), bras levés */
  function drawGhost(c, x, y, k, ph){
    c.save(); c.translate(x, y); c.scale(k, k);
    c.fillStyle='#fff'; c.strokeStyle='#2B2140'; c.lineWidth=1.8; c.lineJoin='round';
    c.beginPath(); c.moveTo(-9,11); c.lineTo(-9,-3); c.bezierCurveTo(-9,-16,9,-16,9,-3); c.lineTo(9,11);
    for(var i=0;i<3;i++){ var a=9-i*6; c.quadraticCurveTo(a-1.5, 11-4+Math.sin(ph*30+i)*1.5, a-3, 11); c.quadraticCurveTo(a-4.5, 14, a-6, 11); }
    c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-9,1); c.lineTo(-14,-4); c.moveTo(9,1); c.lineTo(14,-4); c.stroke();
    c.fillStyle='#2B2140'; c.beginPath(); c.ellipse(-3.2,-4,1.5,2.3,0,0,Math.PI*2); c.ellipse(3.2,-4,1.5,2.3,0,0,Math.PI*2); c.fill(); c.beginPath(); c.ellipse(0,1.5,2,2.6,0,0,Math.PI*2); c.fill();
    c.restore();
  }
  /* textes qui montent ; les chiffres de dégâts (pop) claquent en apparaissant */
  function drawTexts(dt){
    view.texts=view.texts.filter(function(tx){
      tx.life-=dt; tx.y-=28*dt;
      if(tx.life<=0) return false;
      var age=1.3-tx.life, z=!tx.pop || calm.matches ? 1 : age<0.07 ? 0.6+age*13 : age<0.2 ? 1.5-(age-0.07)*3.85 : 1;
      ctx.globalAlpha=Math.min(1,tx.life);
      ctx.font='bold '+Math.round((tx.size||20)*z)+'px "Bebas Neue", Oswald, sans-serif'; ctx.textAlign='center';
      if(tx.pop){ ctx.strokeStyle='#000'; ctx.lineWidth=4; ctx.lineJoin='round'; ctx.strokeText(tx.txt, tx.x, tx.y); }
      ctx.fillStyle='#000'; ctx.fillText(tx.txt, tx.x+2, tx.y+2);
      ctx.fillStyle=tx.c; ctx.fillText(tx.txt, tx.x, tx.y);
      ctx.globalAlpha=1;
      return true;
    });
  }
  function render(now){
    requestAnimationFrame(render);
    if(!$('bots-screen-battle').classList.contains('active') || !view.grid) return;
    var dt=Math.min(0.05,(now-lastFrame)/1000); lastFrame=now;
    if(view.rewatch){ if(playStep(view.rewatch, now, 0.5)) endRewatch(); }
    else stepReplay(now);
    if(dirty) rebuildTerrain();
    updateCamera(dt, false);
    ctx.setTransform(1,0,0,1,0,0);
    ctx.fillStyle='#000'; ctx.fillRect(0,0,W,H);
    applyCamera();
    if(view.shake && view.shake.until>now){
      var k=(view.shake.until-now)/view.shake.ms, amp=view.shake.amp*k;
      ctx.translate((Math.random()-0.5)*2*amp, (Math.random()-0.5)*2*amp);
    }
    ctx.imageSmoothingEnabled=true;
    ctx.drawImage(bgCanvas,0,0);
    if(view.liveBg) CG.botsMaps.animate(ctx, view.map, now, view.seed);
    /* ombre portée du terrain, puis le terrain */
    ctx.globalAlpha=0.45; ctx.drawImage(shadowCanvas,5,6); ctx.globalAlpha=1;
    ctx.drawImage(terrainCanvas,0,0);
    updateTilts(dt);
    /* halo clair : les tanks restent lisibles même sur un terrain de leur couleur */
    ctx.save(); ctx.shadowColor='rgba(255,255,255,0.75)'; ctx.shadowBlur=8;
    if(view.fogOn) updateFog(now);
    view.tanks.forEach(function(t){ if(tankVisible(t) && !(!t.alive && tankFx(t.seat).gone)) drawTank(ctx, t, tankColor(t), 1); });      /* gone : parti dans le ciel */
    ctx.restore();
    view.tanks.forEach(function(t){ if(tankVisible(t)) drawTankLabel(t); });
    /* obus */
    view.projs.forEach(function(p){ drawProj(ctx, p, (view.trails||{})[p.id]||[], now); });
    drawWater(now);
    drawCrates(now);
    drawMines(now);
    drawPads(now);
    drawBuilds();
    drawDomes(now);
    drawHoles(dt, now);
    if(view.fogOn) drawFog();
    drawStrikeZone(now);
    drawTurnEvent(now);
    drawHill(now);
    drawFlag(now);
    drawX3(now, dt);
    drawGoals(now);
    drawBolts(dt);
    smokeTanks(dt);
    drawParticles(fxDt(dt));
    ctx.save(); ctx.setTransform(1,0,0,1,0,0);
    drawDanger(now);
    drawImpacts(performance.now(), W, H, smallScreen() ? 1.35 : 1, toScreen);      /* au téléphone, le mot doit rester lisible */
    ctx.restore();
    drawTexts(dt);
    drawSay(now);
    ctx.save(); ctx.setTransform(1,0,0,1,0,0); drawStamps(performance.now()); ctx.restore();
    drawAbilityPreview(now);
    drawAimArrow();
    ctx.setTransform(1,0,0,1,0,0);
    /* infos à l'écran (hors caméra : pas zoomées) */
    drawCat(now);
    drawWind();
    drawX3Top(now);
    drawGoalBar();
    if(view.mevent && MATCH_EVENTS[view.mevent] && view.phase!=='ended'){
      var me=MATCH_EVENTS[view.mevent];
      ctx.save(); ctx.font='bold 12px Oswald, sans-serif'; ctx.textAlign='left';
      var mw=ctx.measureText(me.ico+' '+me.name).width+16;
      ctx.fillStyle='rgba(0,0,0,0.6)'; ctx.fillRect(8, 40, mw, 24);
      ctx.fillStyle='#ffb020'; ctx.fillText(me.ico+' '+me.name, 16, 57); ctx.restore();
    }
    drawKothBoard();
    if(view.rewatch){
      ctx.save(); ctx.fillStyle='rgba(0,0,0,0.6)'; ctx.fillRect(W/2-110, H-40, 220, 28);
      ctx.font='bold 14px Oswald, sans-serif'; ctx.textAlign='center'; ctx.fillStyle='#FFE600';
      ctx.fillText('⏪ REVOIR LE TOUR (×0,5)', W/2, H-21); ctx.restore();
    }
    $('botsZoomBtn').querySelector('span').innerHTML = cam.zoom>1.5 ? '🗺 Vue<i> d\u2019ensemble</i>' : '🔍 Zoom<i> sur mon tank</i>';
    /* chrono */
    if(view.phase==='aiming'){
      var left=Math.max(0, turnEndsAt-Date.now());
      $('botsTimerFill').style.width=(left/(bs.timer*1000)*100)+'%';
      $('botsTimerText').textContent='TOUR '+view.turn+' — '+Math.ceil(left/1000)+' s';
    } else if(view.phase==='resolving'){
      $('botsTimerFill').style.width='0%';
      $('botsTimerText').textContent='TOUR '+view.turn+' — ACTION !';
    }
    if(view.waterY<view.waterStart && view.phase==='aiming'){
      ctx.font='bold 14px Oswald, sans-serif'; ctx.textAlign='right';
      ctx.fillStyle='#9ad7ff'; ctx.fillText((MAPS[view.map]||{}).rise || '🌊 L’eau monte !', W-10, 20);
    }
  }
  requestAnimationFrame(render);

  /* ----- plein écran + paysage pour le combat (Android ; l'iPhone ne le permet pas aux sites) ----- */
  var fsEl=document.documentElement;
  function canFull(){ return !!(fsEl.requestFullscreen || fsEl.webkitRequestFullscreen); }
  function isFull(){ return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  function lockLandscape(){
    if(screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function(){});
  }
  function enterFull(){
    var p=fsEl.requestFullscreen ? fsEl.requestFullscreen() : (fsEl.webkitRequestFullscreen(), null);
    Promise.resolve(p).then(lockLandscape).catch(function(){});
  }
  function exitFull(){
    try{ if(screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); }catch(e){}
    if(isFull()){ try{ (document.exitFullscreen||document.webkitExitFullscreen).call(document); }catch(e){} }
  }
  $('botsFullBtn').hidden=!canFull();
  $('botsFullBtn').addEventListener('click',function(){ sfxToggle(); if(isFull()) exitFull(); else enterFull(); });
  document.addEventListener('fullscreenchange',function(){ $('botsFullBtn').querySelector('span').innerHTML='⛶<i>'+(isFull()?' Quitter le plein écran':' Plein écran')+'</i>'; });
  /* les boss du chapitre 3 ont leur thème (« music » dans CHALLENGES), le temps du combat */
  function bossMusic(){
    var A=window.CGAudio; if(!A || !$('view-bots').classList.contains('active')) return;
    A.play($('bots-screen-battle').classList.contains('active') && view.music || 'riot');
  }
  /* dans l'app installée (déjà en plein écran), on passe en paysage pendant le combat */
  new MutationObserver(function(){
    var on=$('bots-screen-battle').classList.contains('active');
    bossMusic();
    if(on && CG.isApp && CG.isApp()) lockLandscape();
    else if(!on){ try{ if(screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); }catch(e){} if(isFull() && !on) exitFull(); }
  }).observe($('bots-screen-battle'), {attributes:true, attributeFilter:['class']});

  /* ===================== ANNONCE AVANT LE COMBAT =====================
     Mode, carte, objectif, événement de la partie et rappel des règles.
     L'hôte lance le 1er tour après un court délai (ou tout de suite en solo). */
  var introTimer=null;
  var MODE_GOAL={
    '1v1':'Détruis le tank adverse. Le dernier debout gagne.',
    '2v2':'Équipe rouge contre équipe bleue : la dernière équipe en vie gagne. Attention, le tir allié est actif !',
    'ffa':'Tous contre tous : le dernier tank debout gagne.',
    'surv':'Vous êtes tous dans le même camp. Des vagues de bots arrivent, de plus en plus fortes, avec un boss toutes les 5 vagues. Tenez le plus longtemps possible !',
    'traque':'Brouillard de guerre : tu ne vois que les alentours de ton tank. Tes obus et leurs explosions éclairent la brume sur leur passage. Un ennemi n’est visible que dans ton champ de vision ; quand il en sort, sa dernière position connue reste marquée d’un ❓. Explore, localise, élimine : le dernier debout gagne.',
    'koth':'La zone dorée au centre, c’est la colline : chaque tour que tu finis dedans (à n’importe quel étage) rapporte 1 point. Le premier à 5 points gagne… ou le dernier tank debout.'
  };
  /* les camps de l'écran VS (js/bots-comic.js) : mon camp à gauche */
  function vsSides(msg){
    var T=msg.tanks.filter(function(t){ return !t.civil; }), me=T.filter(function(t){ return t.seat===botsMySeat; })[0]||T[0], real=function(t){ return !t.gen && !t.base && !t.dummy; };
    function one(t){ var s=TANKS[t.type]; return {t:t, col:tankColor(t), name:t.name, sub:t.type==='gen' ? 'Génératrice' : t.name.toUpperCase()===s.name.toUpperCase() ? (s.role||s.name) : s.name+(s.role ? ' · '+s.role : '')}; }
    function side(list, cap, sub){ return list.length ? {col:tankColor(list[0]), tanks:list.map(one), cap:cap, sub:sub} : null; }
    if(!me) return [];
    if(msg.chal || msg.mode==='surv' || msg.mode==='2v2'){
      var a=T.filter(function(t){ return t.team===me.team && !t.gen && !t.base; }), b=T.filter(function(t){ return t.team!==me.team; }), r=b.filter(real); if(r.length) b=r;
      a.sort(function(x, y){ return (y===me)-(x===me); }); b.sort(function(x, y){ return (!!y.boss-!!x.boss) || (!!y.vip-!!x.vip); });
      var foes=msg.mode==='2v2' ? null : b.length>1 ? (msg.mode==='surv' ? 'LES BOTS' : b.length+(b.every(function(t){ return t.dummy; }) ? ' CIBLES' : ' ENNEMIS')) : null;
      return [side(a), side(b, foes, foes && (msg.mode==='surv' ? 'Vague 1… et les suivantes' : 'Rien que pour toi'))].filter(Boolean);
    }
    return [me].concat(T.filter(function(t){ return t!==me; })).map(function(t){ return side([t]); });
  }
  var comicKit={stick:stick, color:tankColor, spec:function(t){ return TANKS[t.type]||TANKS.ranger; }, ko:function(t){ return koOf(t && t.ko); }, decode:gridDecode, splash:function(map){ return SPLASH[map]; }};
  function withFonts(fn){
    var F=document.fonts, done=false; function go(){ if(!done){ done=true; fn(); } }
    if(!F || !F.load) return go();
    Promise.all([F.load('40px "Bebas Neue"', 'VÉ'), F.load('600 20px Oswald', 'é')]).then(go, go); setTimeout(go, 1500);
  }
  var vsRun=0;
  function playVs(msg, sides){
    var cv=$('botsVs'), id=++vsRun, S=null, t0=0, r=cv.getBoundingClientRect(), d=Math.min(2, window.devicePixelRatio||1);
    cv.width=Math.max(320, Math.round(r.width*d)); cv.height=Math.max(200, Math.round(r.height*d));
    withFonts(function(){
      if(id!==vsRun || $('botsIntro').hidden) return;
      try{ S=CG.botsComic.vs(cv, sides, Object.assign({seed:msg.seed||1}, comicKit)); }catch(e){ if(window.console) console.warn('écran VS :', e); cv.hidden=true; return; }
      bFx('clash', calm.matches ? 0 : 0.22);
      if(calm.matches){ S.draw(900, true); return; }
      var last=0;
      (function loop(now){
        if(id!==vsRun || $('botsIntro').hidden || !cv.isConnected) return;
        t0=t0||now; if(now-t0<1200 || now-last>90){ last=now; S.draw(now-t0); }
        requestAnimationFrame(loop);
      })(performance.now());
    });
  }
  function showIntro(msg){
    var el=$('botsIntro'), mp=MAPS[msg.map]||{}, ev=msg.mevent && MATCH_EVENTS[msg.mevent], chal=msg.chal, sides=vsSides(msg);
    var html='<div class="bots-intro-box'+(sides.length>1 ? ' vs' : '')+'">'+(sides.length>1 ? '<canvas id="botsVs" class="bots-vs'+(sides.length>3 ? ' many' : '')+'" role="img" aria-label="'+escapeHtml(sides.map(function(s){ return s.cap || s.tanks.map(function(a){ return a.name+' ('+TANKS[a.t.type].name+')'; }).join(' et '); }).join(' contre '))+'"></canvas>' : '')+'<div class="bots-intro-body"><div class="bots-intro-mode">'+escapeHtml(chal ? 'CHAPITRE '+(chal.ch||1)+' · DÉFI '+chalNum(chalById(chal.id)) : MODE_LABEL[msg.mode]||'')+'</div>'+
      '<h2>'+(mp.ico||'')+' '+escapeHtml(mp.name||'')+'</h2>'+
      '<p class="bots-intro-goal">🎯 '+escapeHtml(chal ? chal.name+' — '+chal.desc : MODE_GOAL[msg.mode]||'')+'</p>';
    var chd=chal && chalById(chal.id);
    if(chd){
      var foes=chd.enemies.map(function(en){
        var nm=TANKS[en.type].name+(en.hp ? ' '+en.hp+' PV' : '');
        if(en.base) return '🔋 '+nm+' (à protéger)';
        if(en.gen) return '🔋 '+nm;
        if(en.civil) return '🙈 civil (ne pas toucher)';
        if(en.vip) return '🎯 '+en.name+(en.hp ? ' '+en.hp+' PV' : '');
        if(en.num) nm='n° '+en.num+' '+nm;
        if(en.ally) return '🤝 '+(en.name ? en.name+' '+en.hp+' PV' : nm)+' (allié)';
        if(en.dummy) return '🎯 '+nm+(en.mover ? ' (mobile)' : '');
        return '🤖 '+nm+' · '+AI_LEVEL_NAMES[en.lv!==undefined ? en.lv : (chd.aiLevel||2)];
      });
      if(chd.waves) foes.push(chd.callAt ? '📣 des renforts' : '⚔️ '+(chd.waves.length+1)+' vagues');
      if(chd.cond) html+='<div class="bots-intro-event bots-intro-cond"><span>'+chd.ico+'</span><div><b>CONDITION</b><small>'+escapeHtml(chd.cond)+'</small> <small>♾️ Pas de limite de tours.</small></div></div>'+
        '<p class="bots-intro-foes">🚜 Toi : '+escapeHtml(chd.morph ? 'un tank différent à chaque tour' : TANKS[chd.tank].name+' · '+(WEAPONS[chd.weapon]||WEAPONS.drill).name)+'</p>';
      html+='<p class="bots-intro-foes">'+foes.map(escapeHtml).join(' &nbsp;·&nbsp; ')+'</p>'+
        '<p class="bots-intro-stars">⭐ '+escapeHtml(chalStarHint(chd))+'</p>';
    }
    if(ev) html+='<div class="bots-intro-event"><span>'+ev.ico+'</span><div><b>ÉVÉNEMENT : '+escapeHtml(ev.name.toUpperCase())+'</b><small>'+escapeHtml(ev.desc)+'</small></div></div>';
    var known=prog.xp>0 || Object.keys(prog.chal||{}).length>0;
    html+='<details class="bots-intro-help"'+(known ? '' : ' open')+'><summary>📖 Rappel des règles</summary><ul class="bots-intro-rules">'+
      '<li>Chaque tour, choisis <b>une action</b> en secret : saut, tir, attaque, survie ou arme spéciale.</li>'+
      '<li><b>Vise comme un lance-pierre</b> : tire vers l’arrière depuis ton tank (au doigt, tu peux aussi partir de n’importe où sur l’écran).</li>'+
      '<li>À la fin du chrono, <b>toutes les actions partent en même temps</b> : anticipe !</li>'+
      '<li>Tomber à l’eau, c’est la fin. Le vent dévie les obus, des caisses et des événements surprises pimentent le combat.</li>'+
      (window.matchMedia && matchMedia('(hover:none)').matches ? '' : '<li>⌨️ Raccourcis : '+['move','shot','atk','surv','spec'].map(function(k){ return '<kbd>'+escapeHtml(keys[k].label)+'</kbd>'; }).join(' ')+' actions, <kbd>'+escapeHtml(keys.lock.label)+'</kbd> valider, flèches pour viser.</li>')+
      '</ul></details>';
    var solo = botsNetRole==='host' && (bs.mode==='chal' || activeSeats().length<=1);
    html+='<div class="btn-row center bots-intro-go"><button class="btn yellow" id="botsIntroGo"><span>'+(solo ? '▶ C’est parti !' : '👍 Compris')+'</span></button></div>'+
      '<p class="bots-intro-count" id="botsIntroCount"></p></div></div>';
    el.innerHTML=html; el.hidden=false;
    if(sides.length>1) playVs(msg, sides);
    var end=Date.now()+(msg.introMs||8000);
    clearInterval(introTimer);
    function tick(){ var left=Math.max(0, Math.ceil((end-Date.now())/1000)); var c=$('botsIntroCount'); if(c) c.textContent='Premier tour dans '+left+' s'; if(!left) clearInterval(introTimer); }
    tick(); introTimer=setInterval(tick, 250);
    $('botsIntroGo').addEventListener('click', function(){
      sfxValidate(); hideIntro();
      if(solo && bs.phase==='intro'){ clearTimeout(bs.nextTimer); hostStartTurn(); }
      else if(botsNetRole==='host') hostIntroReady(botsMySeat);
      else net.send({type:'intro_ready'});
    });
  }
  function hideIntro(){
    var el=$('botsIntro'), was=!el.hidden;
    clearInterval(introTimer); el.hidden=true;
    if(was) focusBattle();
  }
  /* petits écrans : amène le combat (barre du tour + carte + Valider) dans l'écran, sans scroll manuel */
  function focusBattle(){
    var hud=document.querySelector('#bots-screen-battle .bots-hud');
    if(!hud || !hud.offsetParent || window.innerHeight>=900) return;
    hud.scrollIntoView({block:'start'});
  }

  /* ===================== RACCOURCIS CLAVIER ===================== */
  var keyWaiting=null;
  function keyLabel(e){
    var names={' ':'Espace', Enter:'Entrée', Escape:'Échap', ArrowLeft:'←', ArrowRight:'→', ArrowUp:'↑', ArrowDown:'↓', Backspace:'Retour', Tab:'Tab', Shift:'Maj'};
    if(names[e.key]) return names[e.key];
    return e.key.length===1 ? e.key.toUpperCase() : e.key;
  }
  function renderKeys(){
    $('botsKeyList').innerHTML=KEY_ACTIONS.map(function(a){
      return '<div class="bots-key-row"><span>'+escapeHtml(a[1])+'</span><button type="button" class="btn ghost small" data-k="'+a[0]+'"><span>'+
        (keyWaiting===a[0] ? '… appuie sur une touche' : escapeHtml(keys[a[0]].label))+'</span></button></div>';
    }).join('');
  }
  $('botsKeyList').addEventListener('click', function(e){
    var b=e.target.closest ? e.target.closest('button[data-k]') : null; if(!b) return;
    keyWaiting=b.getAttribute('data-k'); sfxToggle(); renderKeys();
  });
  $('botsKeyReset').addEventListener('click', function(){ keys=JSON.parse(JSON.stringify(KEY_DEFAULT)); keyWaiting=null; saveKeys(); renderKeys(); renderActionBar(); sfxToggle(); });
  CG.wireModal('botsKeysModal', 'botsKeysBtn');
  $('botsKeysBtn2').addEventListener('click', function(){ sfxToggle(); renderKeys(); openModal('botsKeysModal'); });
  $('botsKeysBtn').addEventListener('click', renderKeys);
  function codeOf(e){ var c=e.code||''; return /^Numpad\d$/.test(c) ? 'Digit'+c.slice(6) : (c==='NumpadEnter' ? 'Enter' : c); }
  document.addEventListener('keydown', function(e){
    /* attribution d'une touche */
    if(keyWaiting && $('botsKeysModal').classList.contains('open')){
      e.preventDefault();
      if(e.key!=='Escape' && !/^Arrow/.test(e.key)){
        var code=codeOf(e), other=Object.keys(keys).filter(function(k){ return keys[k].code===code && k!==keyWaiting; })[0];
        if(other) keys[other]=keys[keyWaiting];                 /* touche déjà prise : on échange */
        keys[keyWaiting]={code:code, label:keyLabel(e)};
        saveKeys(); renderActionBar();
      }
      keyWaiting=null; renderKeys();
      return;
    }
    if(!$('bots-screen-battle').classList.contains('active') || e.ctrlKey || e.metaKey || e.altKey) return;
    var tg=e.target, tag=tg && tg.tagName;
    if(tag==='INPUT' || tag==='TEXTAREA' || (tg && tg.isContentEditable)) return;
    if(document.querySelector('.modal-overlay.open')) return;
    if(!$('botsIntro').hidden && (e.key==='Enter' || e.key===' ')){ e.preventDefault(); $('botsIntroGo').click(); return; }
    var code=codeOf(e), act=Object.keys(keys).filter(function(k){ return keys[k].code===code; })[0];
    if(act==='lock'){ e.preventDefault(); $('botsLockBtn').click(); return; }
    if(act==='zoom'){ e.preventDefault(); $('botsZoomBtn').click(); return; }
    if(act==='taunt'){ e.preventDefault(); toggleStamps(); return; }
    if(act==='rewatch'){ e.preventDefault(); if(!$('botsRewatchBtn').hidden) $('botsRewatchBtn').click(); return; }
    if(act){ e.preventDefault(); pickAction(act); return; }
    /* flèches : ajuster la visée (Maj = plus fin) */
    if(/^Arrow/.test(e.key)){
      var t=myTank(), d=currentDef();
      if(!t || !t.alive || !d || !d.aim || aim.locked || view.phase!=='aiming') return;
      e.preventDefault();
      if(!aim.set){ aim.set=true; aim.a=t.aim; }
      var fine=e.shiftKey ? 0.25 : 1;
      if(e.key==='ArrowLeft') aim.a+=0.035*fine;
      if(e.key==='ArrowRight') aim.a-=0.035*fine;
      if(e.key==='ArrowUp') aim.p=clamp(aim.p+0.02*fine, 0.05, 1);
      if(e.key==='ArrowDown') aim.p=clamp(aim.p-0.02*fine, 0.05, 1);
      $('botsLockBtn').disabled=false;
      renderAimInfo();
    }
  });

  /* première visite de Battle Bots : on montre les règles */
  function maybeShowRules(){
    setTimeout(function(){
      var v=$('view-bots');
      if(!v || !v.offsetParent) return;
      try{ if(localStorage.getItem('bots_rules_seen')) return; localStorage.setItem('bots_rules_seen','1'); }catch(e){ return; }
      openModal('botsRulesModal');
    }, 400);
  }
  window.addEventListener('hashchange', maybeShowRules);
  maybeShowRules();

  /* ---------- API pour le hub ---------- */
  CG.bots = {
    reset: function(){
      if(botsNetRole) cleanupOnline();
      closeModal('botsDisconnectModal');
      hideIntro();
      gotoScreen('online');
    },
    enterJoinFlow: function(code){
      gotoScreen('online');
      $('botsJoinCode').value=CG.cleanRoomCode(decodeURIComponent(code));
    },
    /* exposé pour les tests */
    _startMatch:function(){ hostStartMatch(); },
    _solo:function(mode, nb, map, tank){ cleanupOnline(); botsNetRole='host'; botsMySeat=0; bs.mode=mode; bs.chal=null; bs.timer=45; bs.phase='lobby'; bs.bots=nb||1; bs.map=map||'random';
      bs.players=[{name:'Toi', tank:tank||'ranger', team:0, paint:mySkin.paint, acc:mySkin.acc, weapon:mySkin.weapon, ko:mySkin.ko}]; bs.connected=[true]; bs.clientIds=['solo']; hostStartMatch(); },
    _simulate: simulateTurn, _drop: dropTank, _carve: carve, _chal:{start:function(id){ startChallenge(id, true); }, list:CHALLENGES}, _cine:{play:function(k, done){ playCine(k, done); }, state:function(){ return cine; }, skip:function(){ cineSkip(true); }}, _rewatch:{start:function(){ startRewatch(); }, end:function(){ endRewatch(); }, last:function(){ return lastTurn; }}, _prog:function(){ return prog; }, _saveProg:saveProg, _traj: trajectoryPoints, _PROJ: PROJ, _wind:function(){ return rollWind(); }, _drawProj: drawProj, _ai:{choose:function(m,t){ return aiChooseAction(m,t); }, spawn:function(){ hostSpawnWave(); }}, _drawTank: drawTank, _view: function(){ return view; }, _host: function(){ return bs; }
  };
  /* réactions et petits messages dans le lobby (common.js) */
  CG.lobbyChat(net, $('botsPlayerList'), 'botsName');
})();
