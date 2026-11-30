/* Dernier debout — 2 à 10 joueurs en ligne.
   Un thème s'affiche (« des choses rouges », « des joueurs de foot »…). Chacun
   son tour, on a quelques secondes pour citer un élément du thème. Pas de liste
   officielle : n'importe quelle réponse passe… mais les autres joueurs peuvent la
   CONTESTER. Si la majorité conteste, son auteur est éliminé. Trop lent :
   éliminé. Une réponse déjà donnée est refusée (on peut retenter). Le dernier
   debout gagne la manche. L'hôte fait autorité. */
(function(){
  'use strict';
  var CG=window.CG;
  var $=CG.$, escapeHtml=CG.escapeHtml, shuffle=CG.shuffle, shake=CG.shake, closeModal=CG.closeModal;
  var sfxToggle=CG.sfxToggle, sfxValidate=CG.sfxValidate, sfxReveal=CG.sfxReveal;

  var ROOM_PREFIX='cgdernier-';
  var MIN_PLAYERS=2, MAX_PLAYERS=10;
  var GRACE_MS=700, BETWEEN_MS=6000;
  var COLORS=['#E60012','#2E6FF2','#FFE600','#7cff6e','#ff6ec7','#ff9d2f','#00e5ff','#b388ff','#ffffff','#c49a6c'];

  /* thèmes ouverts : [icône, thème] */
  var THEMES=[
    ['🔴','Des choses rouges'],['🟡','Des choses jaunes'],['🟢','Des choses vertes'],['⚽','Des joueurs de foot'],['🏀','Des sportifs (hors foot)'],
    ['🎤','Des chanteurs ou chanteuses'],['🎬','Des films'],['📺','Des séries'],['🦸','Des super-héros'],['🧙','Des personnages de dessin animé'],
    ['🍕','Des plats'],['🧀','Des fromages'],['🍬','Des bonbons ou confiseries'],['🥤','Des boissons'],['🍰','Des desserts'],
    ['🐾','Des animaux'],['🐦','Des oiseaux'],['🐟','Des animaux marins'],['🌍','Des pays'],['🏙️','Des villes du monde'],
    ['🇫🇷','Des villes de France'],['🗼','Des monuments'],['🚗','Des marques de voiture'],['👟','Des marques de vêtements'],['📱','Des applis'],
    ['🎮','Des jeux vidéo'],['🕹️','Des personnages de jeu vidéo'],['⚡','Des Pokémon'],['📚','Des livres ou BD'],['🧑‍🎨','Des peintres ou artistes'],
    ['🎸','Des instruments de musique'],['🏠','Des objets de la maison'],['🧰','Des outils'],['🎒','Des choses dans un sac d’école'],['🏖️','Des choses à la plage'],
    ['❄️','Des choses froides'],['🔥','Des choses qui brûlent ou chauffent'],['🔊','Des choses qui font du bruit'],['🧸','Des jouets'],['🎲','Des jeux de société'],
    ['👔','Des métiers'],['🏫','Des matières à l’école'],['🎉','Des fêtes ou événements'],['🚀','Des choses dans l’espace'],['🌳','Des arbres ou plantes'],
    ['🥕','Des fruits ou légumes'],['🦖','Des dinosaures ou créatures préhistoriques'],['🧛','Des monstres ou créatures'],['👑','Des rois, reines ou personnages historiques'],['🗣️','Des langues'],
    ['🧴','Des choses dans une salle de bain'],['🍳','Des choses dans une cuisine'],['🚌','Des moyens de transport'],['💼','Des marques célèbres'],['🎭','Des humoristes ou YouTubeurs'],
    ['🎵','Des chansons'],['🏆','Des sports'],['🌋','Des catastrophes naturelles'],['🔤','Des mots de plus de 10 lettres'],['🍟','Des fast-foods ou chaînes de resto']
  ];

  /* réponses identiques : sans accents, majuscules, espaces, article ni s/x final */
  function norm(s){
    s=String(s||'').toLowerCase().replace(/[’']/g,' ');
    if(s.normalize) s=s.normalize('NFD').replace(/[̀-ͯ]/g,'');
    s=s.replace(/œ/g,'oe').replace(/æ/g,'ae').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
    s=s.replace(/^(le|la|les|l|un|une|des|du|de)\s+/,'').replace(/ /g,'');
    if(s.length>3 && /[sx]$/.test(s)) s=s.slice(0,-1);
    return s;
  }

  /* hôte : état qui fait foi */
  var ds={players:[], scores:[], connected:[], clientIds:[], phase:'lobby', started:false,
          turnMs:8000, manches:3, manche:0, theme:-1, usedThemes:[],
          order:[], alive:{}, cur:-1, used:{}, chain:[], out:[], note:'', words:{}, contest:null,
          deadline:0, timer:null, lastState:null};
  var netRole=null, mySeat=0, myName='', roomCode='', liveForLobby=false;
  var view={state:null, turnKey:'', spyTurn:''};
  var bar=CG.timerBar('ddbTimerFill','ddbTimerText');

  var ui=CG.roomUI('ddb', {route:'dernier', code:function(){ return roomCode; },
    onLostBack:function(){ cleanup(); ui.goto('online'); }});
  var seats=CG.seatTools(ds), isConnected=seats.isConnected, activeCount=seats.activeCount;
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

  function clearTimers(){ clearTimeout(ds.timer); ds.timer=null; }
  function cleanup(){
    net.close(netRole==='host' ? {type:'room_closed'} : null);
    clearTimers(); bar.stop();
    netRole=null; mySeat=0; roomCode=''; liveForLobby=false; view.state=null; view.turnKey=''; view.spyTurn='';
    ds.players=[]; ds.scores=[]; ds.connected=[]; ds.clientIds=[]; ds.phase='lobby'; ds.started=false; ds.lastState=null; ds.contest=null;
    $('ddbRoundBadge').style.display='none';
    ui.hideBanner(); ui.setStatus('offline','HORS LIGNE');
  }
  function isLive(){ return ds.phase==='turn' || ds.phase==='between'; }
  function pname(s){ var p=ds.players[s]; return p?p.name:'?'; }
  function pcolor(s){ return COLORS[s%COLORS.length]; }

  /* ===================== CRÉER / REJOINDRE ===================== */
  function wireToggle(id, attr, set){
    var btns=$(id).querySelectorAll('button');
    for(var i=0;i<btns.length;i++) btns[i].addEventListener('click', function(){
      for(var j=0;j<btns.length;j++) btns[j].classList.remove('active');
      this.classList.add('active'); set(this.getAttribute(attr)); sfxToggle();
    });
  }
  wireToggle('ddbSpeedToggle','data-ms', function(v){ ds.turnMs=parseInt(v,10)||8000; });
  wireToggle('ddbMancheToggle','data-manches', function(v){ ds.manches=parseInt(v,10)||3; });
  $('ddbCreateRoomBtn').addEventListener('click',function(){
    var wanted=CG.readRoomCode('ddbHostCode');
    if(!wanted){ sfxToggle(); return; }
    myName=$('ddbName').value.trim()||'Joueur';
    var keep={turnMs:ds.turnMs, manches:ds.manches};
    cleanup(); ds.turnMs=keep.turnMs; ds.manches=keep.manches;
    net.host(function(code){
      netRole='host'; mySeat=0; roomCode=code;
      ds.players=[{name:myName}]; ds.scores=[0]; ds.connected=[true]; ds.clientIds=[net.clientId];
      try{ history.replaceState(null,'','#dernier?room='+code); }catch(e){}
      $('ddbCodeDisplay').textContent=code;
      renderLobby(); ui.goto('lobby');
    }, wanted);
    sfxToggle();
  });
  $('ddbJoinCode').addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); $('ddbJoinRoomBtn').click(); } });
  $('ddbJoinRoomBtn').addEventListener('click',function(){
    myName=$('ddbName').value.trim()||'Joueur';
    var code=CG.cleanRoomCode($('ddbJoinCode').value);
    if(!code){ shake($('ddbJoinCode')); return; }
    cleanup(); netRole='guest';
    net.join(code, {name:myName});
    sfxToggle();
  });
  $('ddbBackFromLobby').addEventListener('click',function(){ sfxToggle(); cleanup(); ui.goto('online'); });
  $('ddbHubReturnBtn').addEventListener('click',function(){ sfxToggle(); location.hash='hub'; });
  CG.wireModal('ddbRulesModal','ddbRulesBtn');

  /* ===================== HÔTE ===================== */
  function hostOnJoinRequest(msg){
    var back=seats.returningSeat(msg); if(back) return back;
    if(activeCount()>=MAX_PLAYERS) return 'SALLE COMPLÈTE ('+MAX_PLAYERS+'/'+MAX_PLAYERS+')';
    for(var s=1;s<ds.players.length;s++) if(!ds.players[s]) return s;
    return Math.max(1, ds.players.length);
  }
  function hostOnSeatJoined(seat, msg, isRepeat){
    var p=ds.players[seat];
    if(p){ if(msg.name) p.name=msg.name; }
    else { ds.players[seat]={name:msg.name||'Joueur'}; ds.scores[seat]=0; }
    ds.clientIds[seat]=msg.clientId||null; ds.connected[seat]=true;
    net.sendTo(seat, {type:'seat_assigned', seat:seat, players:ds.players.slice(), scores:ds.scores.slice(), connected:ds.connected.slice(), live:isLive()});
    if(ds.phase!=='lobby' && ds.lastState) net.sendTo(seat, stateMsg());
    hostBroadcastLobby();
    if(!isRepeat) sfxValidate();
  }
  function hostOnSeatLost(seat){
    if(!ds.started){ ds.players[seat]=null; ds.clientIds[seat]=null; }
    else ds.connected[seat]=false;
    hostBroadcastLobby();
    if(ds.phase==='turn' && ds.cur===seat) hostEliminate(seat, 'gone');
    else if(ds.phase==='turn' && ds.contest) hostContestCheck();
  }
  function hostOnGuestMessage(seat, msg){
    if(msg.type==='word') hostWord(seat, msg.text);
    else if(msg.type==='typing') hostTyping(seat, msg.text);
    else if(msg.type==='contest') hostContest(seat, msg.idx);
  }
  function turnId(){ return ds.chain.length+':'+ds.cur+':'+ds.manche; }
  /* spectateurs (éliminés, arrivés en cours de manche) : ce que tape le joueur actif */
  function hostSpy(msg){
    ds.players.forEach(function(p,s){ if(p && !ds.alive[s] && isConnected(s)) sendToSeat(s, msg); });
  }
  function hostTyping(seat, text){
    if(ds.phase!=='turn' || seat!==ds.cur) return;
    hostSpy({type:'d_typing', turnId:turnId(), seat:seat, text:String(text||'').slice(0,40)});
  }
  function hostBroadcastLobby(){
    broadcast({type:'lobby_update', players:ds.players.slice(), scores:ds.scores.slice(), connected:ds.connected.slice(), live:isLive()});
  }
  /* contestation : il faut la majorité des joueurs connectés (éliminés et spectateurs compris), sauf l'auteur */
  function contestNeed(){
    if(!ds.contest) return 0;
    var n=0; ds.players.forEach(function(p,s){ if(p && isConnected(s) && s!==ds.contest.seat) n++; });
    return Math.floor(n/2)+1;
  }
  function stateMsg(){
    var th=THEMES[ds.theme]||['❓','?'];
    var c=ds.contest ? {idx:ds.contest.idx, seat:ds.contest.seat, word:ds.contest.word, votes:Object.keys(ds.contest.votes).map(Number), need:contestNeed()} : null;
    return {type:'d_state', phase:ds.phase, manche:ds.manche, manches:ds.manches, themeIcon:th[0], themeLabel:th[1],
      cur:ds.cur, order:ds.order.slice(), alive:ds.alive, chain:ds.chain.slice(-16), chainLen:ds.chain.length, chainStart:Math.max(0, ds.chain.length-16),
      out:ds.out.slice(), note:ds.note, contest:c, ms:Math.max(0, ds.deadline-Date.now()-GRACE_MS), total:ds.turnMs,
      scores:ds.scores.slice(), players:ds.players.slice(), words:ds.words, turnId:turnId()};
  }
  function hostPush(){ ds.lastState=stateMsg(); broadcast(ds.lastState); }
  $('ddbStartBtn').addEventListener('click',function(){ sfxValidate(); hostStartGame(); });
  $('ddbReplayBtn').addEventListener('click',function(){ sfxValidate(); hostStartGame(); });
  function hostStartGame(){
    if(activeCount()<MIN_PLAYERS) return;
    for(var s=1;s<ds.players.length;s++) if(ds.players[s] && !isConnected(s)){ ds.players[s]=null; ds.clientIds[s]=null; }
    ds.scores=ds.players.map(function(){ return 0; });
    ds.started=true; ds.manche=0;
    hostStartManche();
  }
  function hostStartManche(){
    clearTimers();
    ds.manche++;
    if(ds.usedThemes.length>=THEMES.length) ds.usedThemes=[];
    var free=THEMES.map(function(t,i){ return i; }).filter(function(i){ return ds.usedThemes.indexOf(i)===-1; });
    ds.theme=free[Math.floor(Math.random()*free.length)];
    ds.usedThemes.push(ds.theme);
    ds.order=shuffle(ds.players.map(function(p,s){ return s; }).filter(function(s){ return ds.players[s] && isConnected(s); }));
    ds.alive={}; ds.order.forEach(function(s){ ds.alive[s]=true; });
    ds.used={}; ds.chain=[]; ds.out=[]; ds.words={}; ds.contest=null;
    ds.note='Nouveau thème !';
    ds.cur=-1;
    hostNextTurn();
  }
  function aliveList(){ return ds.order.filter(function(s){ return ds.alive[s]; }); }
  function hostNextTurn(){
    clearTimers();
    if(aliveList().length<=1){ hostEndManche(); return; }
    var i=ds.order.indexOf(ds.cur), next=-1;
    for(var k=1;k<=ds.order.length;k++){ var s=ds.order[(i+k+ds.order.length)%ds.order.length]; if(ds.alive[s]){ next=s; break; } }
    ds.cur=next;
    ds.phase='turn';
    ds.deadline=Date.now()+ds.turnMs+GRACE_MS;
    ds.timer=setTimeout(function(){ if(ds.phase==='turn') hostEliminate(ds.cur, 'slow'); }, ds.turnMs+GRACE_MS);
    hostPush();
  }
  function hostWord(seat, text){
    if(ds.phase!=='turn' || seat!==ds.cur || !ds.alive[seat]) return;
    text=String(text||'').trim().slice(0,40);
    var k=norm(text);
    if(!k){ sendToSeat(seat, {type:'d_bad', why:'empty'}); return; }
    if(ds.used[k]){
      sendToSeat(seat, {type:'d_bad', why:'used', text:text});
      hostSpy({type:'d_typing', turnId:turnId(), seat:seat, text:'', bad:text});
      return;
    }
    ds.used[k]=true;
    ds.chain.push({seat:seat, word:text, key:k});
    ds.words[seat]=(ds.words[seat]||0)+1;
    /* la réponse précédente ne peut plus être contestée ; celle-ci peut l'être */
    ds.contest={idx:ds.chain.length-1, seat:seat, word:text, votes:{}};
    ds.note='';
    hostNextTurn();
  }
  function hostContest(seat, idx){
    var c=ds.contest;
    if(ds.phase!=='turn' || !c || c.idx!==idx || seat===c.seat || !ds.players[seat] || !isConnected(seat)) return;
    if(c.votes[seat]) delete c.votes[seat]; else c.votes[seat]=1;     /* on peut retirer sa contestation */
    hostContestCheck();
  }
  function hostContestCheck(){
    var c=ds.contest; if(!c) return;
    var n=Object.keys(c.votes).filter(function(s){ return isConnected(Number(s)); }).length;
    if(n<contestNeed()){ hostPush(); return; }
    /* contestée : la réponse est barrée (elle redevient libre) et son auteur est éliminé */
    var w=ds.chain[c.idx]; if(w){ w.bad=true; delete ds.used[w.key]; }
    ds.contest=null;
    hostEliminate(c.seat, 'contest', c.word);
  }
  function hostEliminate(seat, why, word){
    if(!ds.alive[seat]) return;
    ds.alive[seat]=false;
    var pts=ds.out.length;
    ds.scores[seat]=(ds.scores[seat]||0)+pts;
    ds.out.push({seat:seat, why:why, word:word||'', pts:pts});
    var txt={slow:'trop lent ⏰', contest:'« '+(word||'')+' » contesté par les autres ❌', gone:'parti 📡'}[why]||'éliminé';
    ds.note='💥 '+pname(seat)+' est éliminé(e) : '+txt;
    if(ds.contest && ds.contest.seat===seat) ds.contest=null;
    /* l'éliminé jouait : on passe au suivant ; sinon (contestation) le tour en cours continue */
    if(seat===ds.cur || aliveList().length<=1) hostNextTurn();
    else hostPush();
  }
  function hostEndManche(){
    clearTimers();
    ds.contest=null;
    aliveList().forEach(function(s){
      var pts=ds.out.length+1;
      ds.scores[s]=(ds.scores[s]||0)+pts;
      ds.out.push({seat:s, why:'win', pts:pts});
    });
    ds.cur=-1;
    if(ds.manche>=ds.manches){ hostOver(); return; }
    ds.phase='between';
    ds.deadline=Date.now()+BETWEEN_MS;
    hostPush();
    ds.timer=setTimeout(hostStartManche, BETWEEN_MS);
  }
  function hostOver(){
    clearTimers();
    ds.phase='over';
    hostPush();
    hostBroadcastLobby();
    if(CG.partyEnd) CG.partyEnd(ds.players, ds.scores);
  }
  function onPromote(info){
    netRole='host'; mySeat=0; roomCode=net.code;
    CG.promoteSeats(ds, info);
    clearTimers(); bar.stop();
    ds.started=true; ds.phase='over'; ds.lastState=null; ds.contest=null; view.state=null;
    $('ddbCodeDisplay').textContent=roomCode;
    ui.hideBanner(); hostBroadcastLobby(); renderLobby(); ui.goto('lobby');
    $('ddbLobbyStatus').textContent=CG.PROMOTED_TEXT;
  }

  /* ===================== MESSAGES ===================== */
  function handleMsg(msg){
    if(!msg || !msg.type) return;
    switch(msg.type){
      case 'room_full': ui.setStatus('error', msg.reason||'SALLE COMPLÈTE'); break;
      case 'seat_assigned':
        mySeat=msg.seat; roomCode=net.code;
        ds.players=msg.players.slice(); ds.scores=(msg.scores||[]).slice(); ds.connected=(msg.connected||[]).slice();
        liveForLobby=!!msg.live;
        $('ddbCodeDisplay').textContent=roomCode;
        renderLobby(); ui.goto('lobby');
        break;
      case 'lobby_update':
        ds.players=msg.players.slice(); ds.connected=msg.connected.slice();
        if(netRole!=='host') ds.scores=msg.scores.slice();
        liveForLobby=!!msg.live;
        renderLobby();
        if(view.state && view.state.phase!=='over') renderPlayers(view.state);
        break;
      case 'd_state': onState(msg); break;
      case 'd_bad': onBad(msg); break;
      case 'd_typing': onSpy(msg); break;
      case 'room_closed': net.close(); ui.showLost("L'hôte a fermé la salle."); break;
    }
  }

  /* ===================== AFFICHAGE ===================== */
  function row(s, extra){
    var p=ds.players[s]||{name:'?'};
    return CG.playerRow({name:p.name, color:pcolor(s), me:s===mySeat, off:!isConnected(s), extra:extra});
  }
  function renderLobby(){
    var html='';
    ds.players.forEach(function(p,s){ if(p) html+=row(s, '<span class="cham-vote-count">'+(ds.scores[s]||0)+' pts</span>'); });
    $('ddbPlayerList').innerHTML=html;
    var n=activeCount(), live = netRole==='host' ? isLive() : liveForLobby, st=$('ddbLobbyStatus');
    if(live) st.textContent='Une partie est en cours — tu joues dès la prochaine manche.';
    else if(n<MIN_PLAYERS) st.textContent=n+' joueur(s) — '+MIN_PLAYERS+' minimum pour lancer.';
    else st.textContent = netRole==='host' ? n+' joueurs prêts. Lance la partie !' : n+" joueurs prêts. En attente que l'hôte lance la partie...";
    $('ddbStartBtn').style.display = (netRole==='host' && n>=MIN_PLAYERS && !live) ? 'inline-block' : 'none';
  }
  function onState(m){
    var prev=view.state; view.state=m;
    if(m.players) ds.players=m.players.slice();
    if(m.scores) ds.scores=m.scores.slice();
    if(m.phase==='over'){ onOver(m); return; }
    $('ddbRoundBadge').textContent='MANCHE '+m.manche+' / '+m.manches;
    $('ddbRoundBadge').style.display='inline-block';
    $('ddbTheme').innerHTML='<span class="ddb-theme-ico">'+escapeHtml(m.themeIcon)+'</span> '+escapeHtml(m.themeLabel);
    var chain='';
    m.chain.forEach(function(c,i){
      chain+='<span class="chn-word'+(c.bad?' bad':'')+(i===m.chain.length-1?' last':'')+'" style="border-color:'+CG.safeColor(pcolor(c.seat))+'">'+escapeHtml(c.word)+'</span>';
    });
    if(m.chainLen>m.chain.length) chain='<span class="chn-more">… '+(m.chainLen-m.chain.length)+' réponses</span>'+chain;
    $('ddbChain').innerHTML=chain || '<span class="chn-more">À vous de jouer !</span>';
    $('ddbNote').textContent=m.note||'';
    renderContest(m);
    var watching = m.phase==='turn' && !(m.alive[mySeat]);
    $('ddbSpy').hidden=!watching;
    if(watching && view.spyTurn!==m.turnId){
      view.spyTurn=m.turnId;
      $('ddbSpy').innerHTML='👀 <b>'+escapeHtml(m.players[m.cur] ? m.players[m.cur].name : '?')+'</b> réfléchit…';
      $('ddbSpyBad').innerHTML='';
    }
    var myTurn = m.phase==='turn' && m.cur===mySeat, imOut = m.alive.hasOwnProperty(mySeat) && !m.alive[mySeat];
    if(m.phase==='turn'){
      $('ddbTurn').textContent = myTurn ? '👉 À TOI !' : 'Au tour de '+(m.players[m.cur]?m.players[m.cur].name:'?');
      $('ddbTurn').className='chn-turn'+(myTurn?' me':'');
      bar.start(m.ms, m.total);
      if(view.turnKey!==m.turnId){
        view.turnKey=m.turnId;
        if(myTurn){ CG.yourTurn(); CG.buzz && CG.buzz([60]); $('ddbInput').value=''; }
      }
      if(prev && prev.out.length<m.out.length) sfxReveal(0);
    } else {
      bar.stop();
      var w=m.out.filter(function(o){ return o.why==='win'; }).map(function(o){ return m.players[o.seat] ? m.players[o.seat].name : '?'; });
      $('ddbTurn').innerHTML = (w.length ? '🏆 <b>'+escapeHtml(w.join(' & '))+'</b> gagne la manche !' : 'Fin de la manche')+'<br><small>Manche suivante dans quelques secondes…</small>';
      $('ddbTurn').className='chn-turn';
      $('ddbTimerText').textContent=''; $('ddbTimerFill').style.width='0%';
      if(!prev || prev.phase!=='between') sfxReveal(m.out.some(function(o){ return o.why==='win' && o.seat===mySeat; }) ? 100 : 40);
    }
    $('ddbInputBox').classList.toggle('waiting', !myTurn);
    $('ddbInput').placeholder = imOut ? 'Éliminé(e)… regarde les autres 👀' : myTurn ? 'Ta réponse, vite !' : 'Prépare ta réponse…';
    renderPlayers(m);
    if(!document.querySelector('#ddb-screen-play.active')){
      ui.goto('play');
      setTimeout(function(){ try{ $('ddbInput').focus(); }catch(e){} }, 300);
    } else if(myTurn){ try{ $('ddbInput').focus(); }catch(e){} }
  }
  /* la dernière réponse peut être contestée par tous, sauf son auteur */
  function renderContest(m){
    var c=m.contest, box=$('ddbContest');
    if(!c || m.phase!=='turn'){ box.hidden=true; return; }
    box.hidden=false;
    var mine=c.seat===mySeat, voted=c.votes.indexOf(mySeat)!==-1;
    var who=escapeHtml(m.players[c.seat] ? m.players[c.seat].name : '?');
    box.innerHTML='<span>« <b>'+escapeHtml(c.word)+'</b> » ('+who+') · ❌ '+c.votes.length+' / '+c.need+'</span>'+
      (mine ? '<span class="theme-count">Ta réponse peut être contestée…</span>'
            : '<button class="btn '+(voted?'yellow':'ghost')+' small" id="ddbContestBtn" data-idx="'+c.idx+'"><span>'+(voted?'✔ Contesté':'❌ Contester')+'</span></button>');
  }
  $('ddbContest').addEventListener('click', function(e){
    var b=e.target.closest ? e.target.closest('#ddbContestBtn') : null; if(!b) return;
    var idx=parseInt(b.getAttribute('data-idx'),10);
    sfxToggle();
    if(netRole==='host') hostContest(0, idx); else net.send({type:'contest', idx:idx});
  });
  function renderPlayers(m){
    var html='', outBy={};
    m.out.forEach(function(o){ outBy[o.seat]=o; });
    m.order.forEach(function(s){
      if(!ds.players[s]) return;
      var o=outBy[s], tag;
      if(o && o.why==='win') tag='🏆';
      else if(o) tag='💥 '+(o.why==='slow'?'trop lent':o.why==='contest'?'contesté':'parti');
      else if(m.phase==='turn' && m.cur===s) tag='✍️';
      else tag='✅';
      html+=row(s, '<span class="cham-vote-count">'+tag+' · '+(m.words[s]||0)+' rép. · '+(m.scores[s]||0)+' pts</span>');
    });
    $('ddbPlayers').innerHTML=html;
  }
  function onSpy(msg){
    var m=view.state;
    if(!m || msg.turnId!==m.turnId || m.alive[mySeat]) return;
    var who=escapeHtml(m.players[msg.seat] ? m.players[msg.seat].name : '?');
    if(msg.bad){
      var b=document.createElement('span'); b.className='emo-wrong'; b.textContent=msg.bad;
      $('ddbSpyBad').insertBefore(b, $('ddbSpyBad').firstChild);
      while($('ddbSpyBad').children.length>4) $('ddbSpyBad').removeChild($('ddbSpyBad').lastChild);
      return;
    }
    $('ddbSpy').innerHTML = msg.text ? '👀 <b>'+who+'</b> tape : <span class="chn-spy-text">'+escapeHtml(msg.text)+'</span><span class="chn-caret">▌</span>'
                                     : '👀 <b>'+who+'</b> réfléchit…';
  }
  var typingTimer=null, typingLast=0;
  function sendTyping(){
    typingTimer=null; typingLast=Date.now();
    var m=view.state; if(!m || m.phase!=='turn' || m.cur!==mySeat) return;
    var t=$('ddbInput').value;
    if(netRole==='host') hostTyping(0, t); else net.send({type:'typing', text:t});
  }
  $('ddbInput').addEventListener('input', function(){
    var m=view.state; if(!m || m.phase!=='turn' || m.cur!==mySeat || typingTimer) return;
    typingTimer=setTimeout(sendTyping, Math.max(0, 150-(Date.now()-typingLast)));
  });
  function onBad(msg){
    shake($('ddbInput'));
    $('ddbNote').textContent = msg.why==='used' ? '❌ « '+msg.text+' » a déjà été dit — autre chose, vite !' : '❌ Tape une réponse !';
  }
  function submit(){
    var inp=$('ddbInput'), t=inp.value.trim(), m=view.state;
    if(!t || !m || m.phase!=='turn' || m.cur!==mySeat){ shake(inp); return; }
    inp.value='';
    if(netRole==='host') hostWord(0, t); else net.send({type:'word', text:t});
  }
  $('ddbSendBtn').addEventListener('click', submit);
  $('ddbInput').addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); submit(); } });
  function onOver(m){
    bar.stop();
    var order=[]; m.players.forEach(function(p,s){ if(p) order.push(s); });
    order.sort(function(a,b){ return (m.scores[b]||0)-(m.scores[a]||0); });
    var top=order.length ? m.scores[order[0]]||0 : 0;
    var winners=order.filter(function(s){ return (m.scores[s]||0)===top; });
    $('ddbWinnerText').textContent = winners.map(function(s){ return m.players[s].name; }).join(' & ')+(winners.length>1?' L’EMPORTENT !':' L’EMPORTE !');
    var html='';
    order.forEach(function(s,i){
      html+='<div class="cls-podium-row'+(i===0?' first':'')+(s===mySeat?' me':'')+'"><span class="cls-pos">'+(winners.indexOf(s)!==-1?'👑':(i+1))+'</span>'+CG.playerDot(pcolor(s))+
        '<span class="cls-slot-name">'+escapeHtml(m.players[s].name)+(s===mySeat?' (toi)':'')+'</span><span class="cham-vote-count">'+(m.scores[s]||0)+' pts</span></div>';
    });
    $('ddbFinalList').innerHTML=html;
    $('ddbReplayBtn').style.display = netRole==='host' ? 'inline-block' : 'none';
    $('ddbOverWait').style.display = netRole==='host' ? 'none' : 'inline-block';
    $('ddbRoundBadge').style.display='none';
    sfxReveal(winners.indexOf(mySeat)!==-1 ? 100 : 50);
    if(CG.account) CG.account.recordRanked('dernier', m.scores, order, mySeat);
    if(CG.achieve && winners.indexOf(mySeat)!==-1 && order.length>=2) CG.achieve('ddb_win');
    ui.goto('over');
  }

  CG.dernier={
    reset:function(){ if(netRole) cleanup(); closeModal('ddbDisconnectModal'); ui.goto('online'); },
    enterJoinFlow:function(code){ ui.goto('online'); $('ddbJoinCode').value=CG.cleanRoomCode(decodeURIComponent(code)); }
  };
  CG.lobbyChat(net, $('ddbPlayerList'), 'ddbName');
  /* exposé pour les tests */
  CG.dernier._norm=norm;
  CG.dernier._state=function(){ return netRole==='host' ? ds : null; };
})();
