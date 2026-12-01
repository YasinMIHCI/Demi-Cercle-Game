/* Le Faux Mot — 3 à 10 joueurs en ligne.
   Un vrai mot rare de la langue française s'affiche (« callipyge »,
   « pandiculation »…). Chacun invente une fausse définition, assez crédible
   pour tromper les autres. Puis toutes les définitions (les fausses et la
   vraie, mélangées) s'affichent : chacun vote pour celle qu'il croit vraie.
   +2 points si tu trouves la vraie, +1 par joueur qui tombe dans ton piège.
   L'hôte fait autorité : les définitions restent cachées (et anonymes pendant
   le vote) jusqu'à la révélation. Toutes les définitions sont mises en forme
   pareil, pour que la vraie ne se remarque pas. */
(function(){
  'use strict';
  var CG=window.CG;
  var $=CG.$, escapeHtml=CG.escapeHtml, shuffle=CG.shuffle, shake=CG.shake, closeModal=CG.closeModal;
  var sfxToggle=CG.sfxToggle, sfxValidate=CG.sfxValidate, sfxReveal=CG.sfxReveal;

  var ROOM_PREFIX='cgfauxmot-';
  var MIN_PLAYERS=3, MAX_PLAYERS=10;
  var WRITE_MS=75000, VOTE_MS=45000, REVEAL_MS=9000, MAX_LEN=120;
  var COLORS=['#E60012','#2E6FF2','#FFE600','#7cff6e','#ff6ec7','#ff9d2f','#00e5ff','#b388ff','#ffffff','#c49a6c'];

  /* [mot, vraie définition] — définitions courtes et simples */
  var BANK=[
    ['Callipyge','Qui a de belles fesses'],
    ['Pandiculation','Fait de s’étirer en bâillant, bras et jambes tendus'],
    ['Borborygme','Gargouillement produit par les gaz dans le ventre'],
    ['Cacochyme','Se dit d’une personne faible, à la santé fragile'],
    ['Coquecigrue','Idée absurde, chose imaginaire'],
    ['Billevesée','Propos creux, idée sans fondement'],
    ['Atrabilaire','D’humeur sombre et facilement irritable'],
    ['Brimborion','Petit objet sans valeur'],
    ['Calembredaine','Propos extravagant et sans intérêt'],
    ['Dipsomanie','Besoin irrésistible et périodique de boire de l’alcool'],
    ['Fifrelin','Chose sans aucune valeur'],
    ['Galimatias','Discours embrouillé et incompréhensible'],
    ['Hapax','Mot qui n’apparaît qu’une seule fois dans un texte'],
    ['Jactance','Attitude de quelqu’un qui se vante'],
    ['Logorrhée','Flot de paroles excessif et incontrôlé'],
    ['Mirliton','Petit tube fermé par une membrane qui vibre quand on chante dedans'],
    ['Nycthémère','Durée de vingt-quatre heures, un jour et une nuit'],
    ['Pusillanime','Qui manque de courage, craintif'],
    ['Quidam','Personne quelconque dont on ignore le nom'],
    ['Ripaille','Repas abondant et joyeux'],
    ['Sapajou','Petit singe d’Amérique du Sud à longue queue'],
    ['Vespasienne','Urinoir public installé sur le trottoir'],
    ['Zélateur','Partisan ardent d’une cause ou d’une personne'],
    ['Alacrité','Vivacité joyeuse, entrain'],
    ['Chafouin','Qui a une mine sournoise et rusée'],
    ['Escarcelle','Grande bourse qu’on portait autrefois à la ceinture'],
    ['Fanfreluche','Petit ornement léger sur un vêtement, comme un ruban'],
    ['Gougnafier','Personne grossière, bon à rien'],
    ['Hurluberlu','Personne farfelue, qui agit de façon extravagante'],
    ['Incunable','Livre imprimé avant l’an 1501, aux débuts de l’imprimerie'],
    ['Pantagruélique','Se dit d’un repas énorme, gargantuesque'],
    ['Ventripotent','Qui a un gros ventre'],
    ['Zinzolin','Couleur violet rougeâtre'],
    ['Thuriféraire','Flatteur ; au départ, celui qui porte l’encensoir'],
    ['Sycophante','Délateur, dénonciateur hypocrite'],
    ['Palinodie','Changement complet d’opinion, revirement'],
    ['Apophtegme','Parole mémorable, maxime courte'],
    ['Nyctalope','Qui voit dans l’obscurité'],
    ['Ergastule','Prison souterraine où l’on enfermait les esclaves dans la Rome antique'],
    ['Pétrichor','Odeur de la terre sèche après la pluie'],
    ['Mansuétude','Indulgence, bonté qui pardonne facilement'],
    ['Thaumaturge','Personne qui fait des miracles'],
    ['Éphéméride','Calendrier dont on détache une feuille chaque jour'],
    ['Phylactère','Bulle qui contient les paroles des personnages dans une bande dessinée'],
    ['Abscons','Difficile à comprendre, obscur'],
    ['Acrimonie','Mauvaise humeur qui s’exprime par des propos blessants'],
    ['Bisbille','Petite querelle pour un motif futile'],
    ['Capharnaüm','Lieu en grand désordre où tout est entassé'],
    ['Dithyrambe','Éloge enthousiaste, souvent exagéré'],
    ['Faquin','Individu méprisable et prétentieux'],
    ['Goguenard','Moqueur, qui se moque avec ironie'],
    ['Lambin','Qui agit avec lenteur, traînard'],
    ['Margoulin','Commerçant peu scrupuleux'],
    ['Pétaudière','Endroit où règne le désordre, où chacun fait ce qu’il veut'],
    ['Quolibet','Plaisanterie moqueuse lancée à quelqu’un'],
    ['Rodomontade','Vantardise, fanfaronnade'],
    ['Salmigondis','Mélange confus de choses disparates'],
    ['Tintamarre','Grand bruit discordant, vacarme'],
    ['Ubuesque','D’une absurdité grotesque, comme le roi Ubu'],
    ['Vétille','Chose insignifiante, détail sans importance'],
    ['Pédiluve','Petit bassin où l’on se lave les pieds, à l’entrée d’une piscine'],
    ['Défenestration','Action de jeter quelqu’un par la fenêtre'],
    ['Hippophagie','Fait de manger de la viande de cheval'],
    ['Lapalissade','Vérité si évidente qu’elle n’a pas besoin d’être dite'],
    ['Uchronie','Récit qui imagine ce qui se serait passé si l’Histoire avait pris un autre chemin'],
    ['Ploutocratie','Régime où le pouvoir appartient aux plus riches'],
    ['Engoulevent','Oiseau de nuit au large bec qui attrape les insectes en vol'],
    ['Tamanoir','Grand fourmilier d’Amérique du Sud'],
    ['Bathyscaphe','Engin de plongée pour explorer les grandes profondeurs de la mer'],
    ['Panégyrique','Discours qui fait l’éloge de quelqu’un'],
    ['Cénobite','Moine qui vit en communauté'],
    ['Mithridatiser','Habituer à un poison en en prenant des doses de plus en plus fortes'],
    ['Triskaïdékaphobie','Peur du nombre treize'],
    ['Hygiaphone','Plaque percée de trous à un guichet, pour se parler sans contact'],
    ['Ostrogoth','Personne grossière, mal élevée'],
    ['Tergiverser','Hésiter, faire des détours pour éviter de décider'],
    ['Pogonophile','Amateur de barbes'],
    ['Sesquipédal','Se dit d’un mot très long'],
    ['Faramineux','Extraordinaire, étonnant (souvent pour un prix)'],
    ['Coruscant','Qui brille d’un vif éclat'],
    ['Gabegie','Désordre et gaspillage dus à une mauvaise gestion'],
    ['Callosité','Épaississement dur de la peau, comme un cor'],
    ['S’esbaudir','S’amuser, se réjouir bruyamment'],
    ['Faribole','Propos sans valeur, sornette'],
    ['Gnognote','Chose de peu de valeur'],
    ['Pignouf','Personne mal élevée, grossière'],
    ['Saperlipopette','Juron plaisant qui marque la surprise ou l’agacement'],
    ['Turlupiner','Tracasser, tourmenter quelqu’un'],
    ['Vergogne','Honte ; surtout dans l’expression « sans vergogne »']
  ];

  /* mise en forme commune : la vraie définition ne doit pas se remarquer */
  function tidy(t){
    t=String(t||'').replace(/\s+/g,' ').trim().slice(0, MAX_LEN).replace(/[\s.!;,:…]+$/,'');
    if(!t) return '';
    return t.charAt(0).toUpperCase()+t.slice(1)+'.';
  }
  function key(t){
    var s=String(t||'').toLowerCase();
    if(s.normalize) s=s.normalize('NFD').replace(/[̀-ͯ]/g,'');
    return s.replace(/[^a-z0-9]/g,'');
  }

  /* hôte : état qui fait foi */
  var xs={players:[], scores:[], connected:[], clientIds:[], phase:'lobby', started:false,
          count:5, pool:[], idx:-1, item:null, part:[], defs:{}, list:[], votes:{}, roundPts:null,
          deadline:0, timer:null};
  var netRole=null, mySeat=0, myName='', roomCode='', liveForLobby=false;
  var view={state:null, key:''};
  var bar=CG.timerBar('fxmTimerFill','fxmTimerText');

  var ui=CG.roomUI('fxm', {route:'fauxmot', code:function(){ return roomCode; },
    onLostBack:function(){ cleanup(); ui.goto('online'); }});
  var seats=CG.seatTools(xs), isConnected=seats.isConnected, activeCount=seats.activeCount;
  var net=CG.createRoomNet({
    prefix:ROOM_PREFIX,
    onStatus:ui.setStatus,
    onJoinRequest:hostOnJoinRequest,
    onSeatJoined:hostOnSeatJoined,
    onGuestMessage:hostOnGuestMessage,
    onSeatLost:hostOnSeatLost,
    onHostMessage:handleMsg,
    onReconnecting:function(){ ui.showBanner('📡 Connexion perdue — reconnexion en cours...'); },
    onReconnected:function(){ ui.hideBanner(); },
    onLost:function(){ ui.showLost("Impossible de rétablir la connexion avec l'hôte."); },
    onPromote:onPromote
  });
  var broadcast=net.broadcast, sendToSeat=net.sendToSeat;

  function clearTimers(){ clearTimeout(xs.timer); xs.timer=null; }
  function cleanup(){
    net.close(netRole==='host' ? {type:'room_closed'} : null);
    clearTimers(); bar.stop();
    netRole=null; mySeat=0; roomCode=''; liveForLobby=false; view.state=null; view.key='';
    xs.players=[]; xs.scores=[]; xs.connected=[]; xs.clientIds=[]; xs.phase='lobby'; xs.started=false;
    $('fxmRoundBadge').style.display='none';
    ui.hideBanner(); ui.setStatus('offline','HORS LIGNE');
  }
  function isLive(){ return ['write','vote','reveal'].indexOf(xs.phase)!==-1; }
  function pcolor(s){ return COLORS[s%COLORS.length]; }

  /* ===================== CRÉER / REJOINDRE ===================== */
  (function(){
    var btns=$('fxmCountToggle').querySelectorAll('button');
    for(var i=0;i<btns.length;i++) btns[i].addEventListener('click', function(){
      for(var j=0;j<btns.length;j++) btns[j].classList.remove('active');
      this.classList.add('active'); xs.count=parseInt(this.getAttribute('data-count'),10)||5; sfxToggle();
    });
  })();
  $('fxmCreateRoomBtn').addEventListener('click',function(){
    var wanted=CG.readRoomCode('fxmHostCode');
    if(!wanted){ sfxToggle(); return; }
    myName=$('fxmName').value.trim()||'Joueur';
    var count=xs.count;
    cleanup(); xs.count=count;
    net.host(function(code){
      netRole='host'; mySeat=0; roomCode=code;
      xs.players=[{name:myName}]; xs.scores=[0]; xs.connected=[true]; xs.clientIds=[net.clientId];
      try{ history.replaceState(null,'','#fauxmot?room='+code); }catch(e){}
      $('fxmCodeDisplay').textContent=code;
      renderLobby(); ui.goto('lobby');
    }, wanted);
    sfxToggle();
  });
  $('fxmJoinCode').addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); $('fxmJoinRoomBtn').click(); } });
  $('fxmJoinRoomBtn').addEventListener('click',function(){
    myName=$('fxmName').value.trim()||'Joueur';
    var code=CG.cleanRoomCode($('fxmJoinCode').value);
    if(!code){ shake($('fxmJoinCode')); return; }
    cleanup(); netRole='guest';
    net.join(code, {name:myName});
    sfxToggle();
  });
  $('fxmBackFromLobby').addEventListener('click',function(){ sfxToggle(); cleanup(); ui.goto('online'); });
  $('fxmHubReturnBtn').addEventListener('click',function(){ sfxToggle(); location.hash='hub'; });
  CG.wireModal('fxmRulesModal','fxmRulesBtn');

  /* ===================== HÔTE ===================== */
  function hostOnJoinRequest(msg){
    var back=seats.returningSeat(msg); if(back) return back;
    if(activeCount()>=MAX_PLAYERS) return 'SALLE COMPLÈTE ('+MAX_PLAYERS+'/'+MAX_PLAYERS+')';
    for(var s=1;s<xs.players.length;s++) if(!xs.players[s]) return s;
    return Math.max(1, xs.players.length);
  }
  function hostOnSeatJoined(seat, msg, isRepeat){
    var p=xs.players[seat];
    if(p){ if(msg.name) p.name=msg.name; }
    else { xs.players[seat]={name:msg.name||'Joueur'}; xs.scores[seat]=0; }
    xs.clientIds[seat]=msg.clientId||null; xs.connected[seat]=true;
    net.sendTo(seat, {type:'seat_assigned', seat:seat, players:xs.players.slice(), scores:xs.scores.slice(), connected:xs.connected.slice(), live:isLive()});
    if(xs.phase!=='lobby') net.sendTo(seat, viewFor(seat));
    hostBroadcastLobby();
    if(!isRepeat) sfxValidate();
  }
  function hostOnSeatLost(seat){
    if(!xs.started){ xs.players[seat]=null; xs.clientIds[seat]=null; }
    else xs.connected[seat]=false;
    hostBroadcastLobby();
    hostCheckDone();
  }
  function hostOnGuestMessage(seat, msg){
    if(msg.type==='def') hostDef(seat, msg.idx, msg.text);
    else if(msg.type==='vote') hostVote(seat, msg.idx, msg.id);
  }
  function hostBroadcastLobby(){
    broadcast({type:'lobby_update', players:xs.players.slice(), scores:xs.scores.slice(), connected:xs.connected.slice(), live:isLive()});
  }
  /* ce que voit chaque place : jamais les définitions des autres pendant l'écriture,
     ni qui a écrit quoi pendant le vote */
  function viewFor(seat){
    var out={type:'f_state', phase:xs.phase, idx:xs.idx, count:xs.count, word:xs.item ? xs.item[0] : '',
      ms:Math.max(0, xs.deadline-Date.now()), part:xs.part.slice(), players:xs.players.slice(), scores:xs.scores.slice(),
      inGame:xs.part.indexOf(seat)!==-1};
    if(xs.phase==='write'){
      out.total=WRITE_MS;
      out.done=Object.keys(xs.defs).map(Number);
      out.mine=xs.defs.hasOwnProperty(seat) ? xs.defs[seat] : null;
    } else if(xs.phase==='vote'){
      out.total=VOTE_MS;
      out.list=xs.list.map(function(d){ return {id:d.id, text:d.text}; });
      out.myIds=xs.list.filter(function(d){ return d.authors.indexOf(seat)!==-1; }).map(function(d){ return d.id; });
      out.voted=Object.keys(xs.votes).map(Number);
      out.myVote=xs.votes.hasOwnProperty(seat) ? xs.votes[seat] : null;
    } else if(xs.phase==='reveal' || xs.phase==='over'){
      out.list=xs.list.map(function(d){
        return {id:d.id, text:d.text, real:d.real, authors:d.authors,
          voters:Object.keys(xs.votes).map(Number).filter(function(s){ return xs.votes[s]===d.id; })};
      });
      out.roundPts=xs.roundPts;
    }
    return out;
  }
  function hostPush(){ xs.players.forEach(function(p,s){ if(p) sendToSeat(s, viewFor(s)); }); }
  $('fxmStartBtn').addEventListener('click',function(){ sfxValidate(); hostStartGame(); });
  $('fxmReplayBtn').addEventListener('click',function(){ sfxValidate(); hostStartGame(); });
  function hostStartGame(){
    if(activeCount()<MIN_PLAYERS) return;
    for(var s=1;s<xs.players.length;s++) if(xs.players[s] && !isConnected(s)){ xs.players[s]=null; xs.clientIds[s]=null; }
    xs.scores=xs.players.map(function(){ return 0; });
    xs.started=true;
    if(xs.pool.length<xs.count) xs.pool=shuffle(BANK.slice());
    xs.idx=-1;
    hostNext();
  }
  function hostNext(){
    clearTimers();
    xs.idx++;
    if(xs.idx>=xs.count){ hostOver(); return; }
    xs.item=xs.pool.pop();
    xs.part=xs.players.map(function(p,s){ return s; }).filter(function(s){ return xs.players[s] && isConnected(s); });
    xs.defs={}; xs.list=[]; xs.votes={}; xs.roundPts=null;
    xs.phase='write';
    xs.deadline=Date.now()+WRITE_MS;
    xs.timer=setTimeout(hostStartVote, WRITE_MS+400);
    hostPush();
    hostBroadcastLobby();
  }
  function hostDef(seat, idx, text){
    if(xs.phase!=='write' || idx!==xs.idx || xs.part.indexOf(seat)===-1) return;
    var t=tidy(text);
    if(!t) return;
    xs.defs[seat]=t;
    hostCheckDone();
    if(xs.phase==='write') hostPush();
  }
  function hostCheckDone(){
    var waiting=xs.part.filter(function(s){ return isConnected(s); });
    if(xs.phase==='write' && waiting.every(function(s){ return xs.defs.hasOwnProperty(s); })){ clearTimers(); xs.timer=setTimeout(hostStartVote, 500); }
    if(xs.phase==='vote' && waiting.every(function(s){ return xs.votes.hasOwnProperty(s) || !canVote(s); })){ clearTimers(); xs.timer=setTimeout(hostReveal, 500); }
  }
  /* on mélange la vraie et les fausses ; deux définitions identiques n'en font qu'une */
  function hostStartVote(){
    if(xs.phase!=='write') return;
    clearTimers();
    var real=tidy(xs.item[1]), byKey={}, list=[{text:real, real:true, authors:[]}];
    byKey[key(real)]=list[0];
    Object.keys(xs.defs).forEach(function(s){
      s=Number(s);
      var d=xs.defs[s], k=key(d);
      if(byKey[k]) byKey[k].authors.push(s);
      else { byKey[k]={text:d, real:false, authors:[s]}; list.push(byKey[k]); }
    });
    list=shuffle(list);
    list.forEach(function(d,i){ d.id=i; });
    xs.list=list;
    if(list.length<2){ hostReveal(); return; }
    xs.phase='vote';
    xs.deadline=Date.now()+VOTE_MS;
    xs.timer=setTimeout(hostReveal, VOTE_MS+400);
    hostPush();
  }
  /* on ne vote pas pour sa propre définition ; il faut au moins un autre choix */
  function canVote(seat){ return xs.list.some(function(d){ return d.authors.indexOf(seat)===-1; }); }
  function hostVote(seat, idx, id){
    if(xs.phase!=='vote' || idx!==xs.idx || xs.part.indexOf(seat)===-1) return;
    var d=xs.list.filter(function(x){ return x.id===id; })[0];
    if(!d || d.authors.indexOf(seat)!==-1) return;
    xs.votes[seat]=id;
    hostCheckDone();
    if(xs.phase==='vote') hostPush();
  }
  /* +2 pour la vraie (si tu ne l'as pas écrite toi-même par hasard), +1 par vote reçu sur ta fausse définition */
  function hostReveal(){
    if(xs.phase!=='vote' && xs.phase!=='write') return;
    clearTimers();
    var pts={};
    xs.part.forEach(function(s){ pts[s]=0; });
    Object.keys(xs.votes).forEach(function(s){
      s=Number(s);
      var d=xs.list.filter(function(x){ return x.id===xs.votes[s]; })[0]; if(!d) return;
      if(d.real) pts[s]=(pts[s]||0)+2;
      else d.authors.forEach(function(a){ if(a!==s) pts[a]=(pts[a]||0)+1; });
    });
    /* trouver la vraie définition en l'écrivant soi-même : bravo, +3 */
    xs.list.forEach(function(d){ if(d.real) d.authors.forEach(function(a){ pts[a]=(pts[a]||0)+3; }); });
    Object.keys(pts).forEach(function(s){ xs.scores[s]=(xs.scores[s]||0)+pts[s]; });
    xs.roundPts=pts;
    xs.phase='reveal';
    xs.deadline=Date.now()+REVEAL_MS;
    hostPush();
    xs.timer=setTimeout(hostNext, REVEAL_MS);
  }
  function hostOver(){
    clearTimers();
    xs.phase='over';
    hostPush();
    hostBroadcastLobby();
    if(CG.partyEnd) CG.partyEnd(xs.players, xs.scores);
  }
  function onPromote(info){
    netRole='host'; mySeat=0; roomCode=net.code;
    CG.promoteSeats(xs, info);
    clearTimers(); bar.stop();
    xs.started=true; xs.phase='over'; view.state=null;
    $('fxmCodeDisplay').textContent=roomCode;
    ui.hideBanner(); hostBroadcastLobby(); renderLobby(); ui.goto('lobby');
    $('fxmLobbyStatus').textContent=CG.PROMOTED_TEXT;
  }

  /* ===================== MESSAGES ===================== */
  function handleMsg(msg){
    if(!msg || !msg.type) return;
    switch(msg.type){
      case 'room_full': ui.setStatus('error', msg.reason||'SALLE COMPLÈTE'); break;
      case 'seat_assigned':
        mySeat=msg.seat; roomCode=net.code;
        xs.players=msg.players.slice(); xs.scores=(msg.scores||[]).slice(); xs.connected=(msg.connected||[]).slice();
        liveForLobby=!!msg.live;
        $('fxmCodeDisplay').textContent=roomCode;
        renderLobby(); ui.goto('lobby');
        break;
      case 'lobby_update':
        xs.players=msg.players.slice(); xs.connected=msg.connected.slice();
        if(netRole!=='host') xs.scores=msg.scores.slice();
        liveForLobby=!!msg.live;
        renderLobby();
        break;
      case 'f_state': onState(msg); break;
      case 'room_closed': net.close(); ui.showLost("L'hôte a fermé la salle."); break;
    }
  }

  /* ===================== AFFICHAGE ===================== */
  function row(s, extra){
    var p=xs.players[s]||{name:'?'};
    return CG.playerRow({name:p.name, color:pcolor(s), me:s===mySeat, off:!isConnected(s), extra:extra});
  }
  function renderLobby(){
    var html='';
    xs.players.forEach(function(p,s){ if(p) html+=row(s, '<span class="cham-vote-count">'+(xs.scores[s]||0)+' pts</span>'); });
    $('fxmPlayerList').innerHTML=html;
    var n=activeCount(), live = netRole==='host' ? isLive() : liveForLobby, st=$('fxmLobbyStatus');
    if(live) st.textContent='Une partie est en cours — tu joues dès le prochain mot.';
    else if(n<MIN_PLAYERS) st.textContent=n+' joueur(s) — '+MIN_PLAYERS+' minimum pour lancer.';
    else st.textContent = netRole==='host' ? n+' joueurs prêts. Lance la partie !' : n+" joueurs prêts. En attente que l'hôte lance la partie...";
    $('fxmStartBtn').style.display = (netRole==='host' && n>=MIN_PLAYERS && !live) ? 'inline-block' : 'none';
  }
  function nm(m, s){ return escapeHtml(m.players[s] ? m.players[s].name : '?'); }
  function onState(m){
    var prev=view.state; view.state=m;
    if(m.players) xs.players=m.players.slice();
    if(m.scores) xs.scores=m.scores.slice();
    if(m.phase==='over'){ onOver(m); return; }
    $('fxmRoundBadge').textContent='MOT '+(m.idx+1)+' / '+m.count;
    $('fxmRoundBadge').style.display='inline-block';
    $('fxmWord').textContent=m.word;
    var k=m.phase+':'+m.idx;
    var fresh = view.key!==k; view.key=k;
    $('fxmWriteBox').hidden = m.phase!=='write';
    $('fxmVoteBox').hidden = m.phase==='write';
    if(m.phase==='write'){
      bar.start(m.ms, m.total);
      if(fresh){ $('fxmInput').value=''; CG.yourTurn(); if(m.inGame) setTimeout(function(){ try{ $('fxmInput').focus(); }catch(e){} }, 250); }
      var sent=m.mine!==null;
      $('fxmInputBox').hidden = sent || !m.inGame;
      $('fxmMine').innerHTML = !m.inGame ? '👀 Tu regardes ce mot : tu joues au suivant.' : sent ? '✅ Ta définition : <i>'+escapeHtml(m.mine)+'</i>' : '';
      $('fxmHint').innerHTML='Invente une <b>fausse définition</b> crédible pour piéger les autres !';
      var html='';
      m.part.forEach(function(s){ html+=row(s, '<span class="cham-vote-count">'+(m.done.indexOf(s)!==-1?'✅':'✍️')+' · '+(m.scores[s]||0)+' pts</span>'); });
      $('fxmProgress').innerHTML=html;
    } else {
      renderDefs(m);
      if(m.phase==='vote'){ bar.start(m.ms, m.total); if(fresh){ sfxToggle(); CG.yourTurn(); } }
      else { bar.start(m.ms, REVEAL_MS); if(fresh) sfxReveal(m.roundPts && m.roundPts[mySeat]>=2 ? 100 : 40); }
    }
    if(!document.querySelector('#fxm-screen-play.active')) ui.goto('play');
  }
  function renderDefs(m){
    var vote=m.phase==='vote', html='';
    m.list.forEach(function(d, i){
      var mine = vote ? m.myIds.indexOf(d.id)!==-1 : d.authors.indexOf(mySeat)!==-1;
      var chosen = vote && m.myVote===d.id;
      var cls='fxm-def'+(mine?' mine':'')+(chosen?' chosen':'')+(!vote && d.real?' real':'');
      html+='<div class="'+cls+'"><div class="fxm-def-text"><b>'+String.fromCharCode(65+i)+'.</b> '+escapeHtml(d.text)+'</div>';
      if(vote){
        if(mine) html+='<span class="fxm-tag">✍️ la tienne</span>';
        else if(m.inGame) html+='<button class="btn '+(chosen?'yellow':'ghost')+' small fxm-vote" data-id="'+d.id+'"><span>'+(chosen?'✔ Mon choix':'C’est la vraie !')+'</span></button>';
      } else {
        var who = d.real ? '✅ <b>LA VRAIE DÉFINITION</b>' : '🎭 Inventée par '+d.authors.map(function(a){ return nm(m,a); }).join(' & ');
        html+='<div class="fxm-who">'+who+(d.voters.length ? ' · 🗳 '+d.voters.map(function(v){ return nm(m,v); }).join(', ') : '')+'</div>';
      }
      html+='</div>';
    });
    $('fxmDefs').innerHTML=html;
    var voted=(m.voted||[]).length;
    $('fxmVoteHint').innerHTML = vote ? 'Laquelle est la <b>vraie</b> définition de « '+escapeHtml(m.word)+' » ? '+voted+' / '+m.part.length+' vote(s).'
                                     : '+2 si tu as trouvé la vraie, +1 par joueur piégé par ta définition.';
    var sc='';
    m.part.slice().sort(function(a,b){ return (m.scores[b]||0)-(m.scores[a]||0); }).forEach(function(s){
      var g = m.roundPts ? (m.roundPts[s]||0) : null;
      sc+=row(s, '<span class="cham-vote-count">'+(vote ? ((m.voted||[]).indexOf(s)!==-1?'✅ · ':'🤔 · ') : (g!==null?'+'+g+' · ':''))+(m.scores[s]||0)+' pts</span>');
    });
    $('fxmScores').innerHTML=sc;
  }
  $('fxmDefs').addEventListener('click', function(e){
    var b=e.target.closest ? e.target.closest('.fxm-vote') : null; if(!b) return;
    var m=view.state; if(!m) return;
    var id=Number(b.getAttribute('data-id'));
    sfxValidate();
    if(netRole==='host') hostVote(0, m.idx, id); else net.send({type:'vote', idx:m.idx, id:id});
  });
  function submit(){
    var inp=$('fxmInput'), t=inp.value.trim(), m=view.state;
    if(t.length<3 || !m || m.phase!=='write' || !m.inGame){ shake(inp); return; }
    sfxValidate();
    if(netRole==='host') hostDef(0, m.idx, t); else net.send({type:'def', idx:m.idx, text:t});
  }
  $('fxmSendBtn').addEventListener('click', submit);
  $('fxmInput').addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); submit(); } });
  function onOver(m){
    bar.stop();
    var order=[]; m.players.forEach(function(p,s){ if(p) order.push(s); });
    order.sort(function(a,b){ return (m.scores[b]||0)-(m.scores[a]||0); });
    var top=order.length ? m.scores[order[0]]||0 : 0;
    var winners=order.filter(function(s){ return (m.scores[s]||0)===top; });
    $('fxmWinnerText').textContent = top>0 ? winners.map(function(s){ return m.players[s].name; }).join(' & ')+(winners.length>1?' L’EMPORTENT !':' L’EMPORTE !') : 'Personne n’a marqué… 🙈';
    var html='';
    order.forEach(function(s,i){
      html+='<div class="cls-podium-row'+(i===0?' first':'')+(s===mySeat?' me':'')+'"><span class="cls-pos">'+(winners.indexOf(s)!==-1&&top>0?'👑':(i+1))+'</span>'+CG.playerDot(pcolor(s))+
        '<span class="cls-slot-name">'+escapeHtml(m.players[s].name)+(s===mySeat?' (toi)':'')+'</span><span class="cham-vote-count">'+(m.scores[s]||0)+' pts</span></div>';
    });
    $('fxmFinalList').innerHTML=html;
    $('fxmReplayBtn').style.display = netRole==='host' ? 'inline-block' : 'none';
    $('fxmOverWait').style.display = netRole==='host' ? 'none' : 'inline-block';
    $('fxmRoundBadge').style.display='none';
    sfxReveal(winners.indexOf(mySeat)!==-1 && top>0 ? 100 : 50);
    if(CG.account) CG.account.recordRanked('fauxmot', m.scores, order, mySeat);
    if(CG.achieve && top>0 && winners.indexOf(mySeat)!==-1) CG.achieve('fxm_win');
    ui.goto('over');
  }

  CG.fauxmot={
    reset:function(){ if(netRole) cleanup(); closeModal('fxmDisconnectModal'); ui.goto('online'); },
    enterJoinFlow:function(code){ ui.goto('online'); $('fxmJoinCode').value=CG.cleanRoomCode(decodeURIComponent(code)); }
  };
  CG.lobbyChat(net, $('fxmPlayerList'), 'fxmName');
  /* exposé pour les tests */
  CG.fauxmot._tidy=tidy;
  CG.fauxmot._bank=BANK;
  CG.fauxmot._state=function(){ return netRole==='host' ? xs : null; };
})();
