/* LeBac — 2 à 10 joueurs en ligne (le « petit bac »).
   Une lettre est tirée : chacun remplit en même temps 6 catégories (pays,
   animal, métier, prénom, marque, végétaux) avec des mots qui commencent par
   cette lettre. Le premier qui a tout rempli peut crier STOP : les autres ont
   encore quelques secondes. Ensuite, tout le monde voit les réponses et peut
   contester celles qui ne vont pas (majorité = réponse refusée). Réponse
   valable trouvée par un seul joueur : 2 points ; trouvée par plusieurs : 1.
   Deux modes : « 1 lettre » (une lettre au hasard par manche) et « Toutes les
   lettres » (de A à Z). Si personne ne trouve, on peut voter pour passer la
   lettre. Les réponses restent cachées jusqu'à la correction. */
(function(){
  'use strict';
  var CG=window.CG;
  var $=CG.$, escapeHtml=CG.escapeHtml, shuffle=CG.shuffle, shake=CG.shake, closeModal=CG.closeModal;
  var sfxToggle=CG.sfxToggle, sfxValidate=CG.sfxValidate, sfxReveal=CG.sfxReveal;

  var ROOM_PREFIX='cgbac-';
  var MIN_PLAYERS=2, MAX_PLAYERS=10;
  var FILL_MS=90000, STOP_MS=5000, COLLECT_MS=1200, REVIEW_MS=45000, RESULT_MS=7000;
  var CATS=[['🌍','Pays'],['🐾','Animal'],['👔','Métier'],['🧑','Prénom'],['🏷️','Marque'],['🌿','Végétaux']];
  var ONE_LETTERS='ABCDEFGHIJLMNOPRSTV'.split('');   /* lettres « jouables » pour le mode 1 lettre */
  var ALL_LETTERS='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  var COLORS=['#E60012','#2E6FF2','#FFE600','#7cff6e','#ff6ec7','#ff9d2f','#00e5ff','#b388ff','#ffffff','#c49a6c'];

  function norm(s){
    s=String(s||'').toLowerCase().replace(/[’']/g,' ');
    if(s.normalize) s=s.normalize('NFD').replace(/[̀-ͯ]/g,'');
    s=s.replace(/œ/g,'oe').replace(/æ/g,'ae').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
    s=s.replace(/^(le|la|les|l|un|une|des|du)\s+/,'').replace(/ /g,'');
    if(s.length>3 && /[sx]$/.test(s)) s=s.slice(0,-1);
    return s;
  }
  /* la réponse commence-t-elle par la lettre ? (sans accent, sans article : « Le Mans » compte pour M) */
  function startsOk(ans, letter){ var k=norm(ans); return !!k && k[0]===letter.toLowerCase(); }

  /* hôte : état qui fait foi */
  var gs={players:[], scores:[], connected:[], clientIds:[], phase:'lobby', started:false,
          mode:'one', manches:3, idx:0, letter:'', letters:[], usedLetters:[],
          answers:{}, stopBy:-1, skip:{}, contest:{}, ready:{}, roundPts:null, valid:null, part:[],
          deadline:0, timer:null, lastState:null, roundId:0};
  var netRole=null, mySeat=0, myName='', roomCode='', liveForLobby=false;
  var view={state:null, roundId:-1};
  var bar=CG.timerBar('lbacTimerFill','lbacTimerText');

  var ui=CG.roomUI('lbac', {route:'bac', code:function(){ return roomCode; },
    onLostBack:function(){ cleanup(); ui.goto('online'); }});
  var seats=CG.seatTools(gs), isConnected=seats.isConnected, activeCount=seats.activeCount;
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

  function clearTimers(){ clearTimeout(gs.timer); gs.timer=null; }
  function cleanup(){
    net.close(netRole==='host' ? {type:'room_closed'} : null);
    clearTimers(); bar.stop();
    netRole=null; mySeat=0; roomCode=''; liveForLobby=false; view.state=null; view.roundId=-1;
    gs.players=[]; gs.scores=[]; gs.connected=[]; gs.clientIds=[]; gs.phase='lobby'; gs.started=false; gs.lastState=null;
    $('lbacRoundBadge').style.display='none';
    ui.hideBanner(); ui.setStatus('offline','HORS LIGNE');
  }
  function isLive(){ return ['fill','collect','review','result'].indexOf(gs.phase)!==-1; }
  function pname(s){ var p=gs.players[s]; return p?p.name:'?'; }
  function pcolor(s){ return COLORS[s%COLORS.length]; }
  function connectedSeats(){ return gs.players.map(function(p,s){ return s; }).filter(function(s){ return gs.players[s] && isConnected(s); }); }
  function majority(n){ return Math.floor(n/2)+1; }

  /* ===================== CRÉER / REJOINDRE ===================== */
  function wireToggle(id, attr, set){
    var btns=$(id).querySelectorAll('button');
    for(var i=0;i<btns.length;i++) btns[i].addEventListener('click', function(){
      for(var j=0;j<btns.length;j++) btns[j].classList.remove('active');
      this.classList.add('active'); set(this.getAttribute(attr)); sfxToggle();
    });
  }
  wireToggle('lbacModeToggle','data-mode', function(v){ gs.mode=v; $('lbacMancheBox').hidden = v!=='one'; });
  wireToggle('lbacMancheToggle','data-manches', function(v){ gs.manches=parseInt(v,10)||3; });
  $('lbacCreateRoomBtn').addEventListener('click',function(){
    var wanted=CG.readRoomCode('lbacHostCode');
    if(!wanted){ sfxToggle(); return; }
    myName=$('lbacName').value.trim()||'Joueur';
    var keep={mode:gs.mode, m:gs.manches};
    cleanup(); gs.mode=keep.mode; gs.manches=keep.m;
    net.host(function(code){
      netRole='host'; mySeat=0; roomCode=code;
      gs.players=[{name:myName}]; gs.scores=[0]; gs.connected=[true]; gs.clientIds=[net.clientId];
      try{ history.replaceState(null,'','#bac?room='+code); }catch(e){}
      $('lbacCodeDisplay').textContent=code;
      renderLobby(); ui.goto('lobby');
    }, wanted);
    sfxToggle();
  });
  $('lbacJoinCode').addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); $('lbacJoinRoomBtn').click(); } });
  $('lbacJoinRoomBtn').addEventListener('click',function(){
    myName=$('lbacName').value.trim()||'Joueur';
    var code=CG.cleanRoomCode($('lbacJoinCode').value);
    if(!code){ shake($('lbacJoinCode')); return; }
    cleanup(); netRole='guest';
    net.join(code, {name:myName});
    sfxToggle();
  });
  $('lbacBackFromLobby').addEventListener('click',function(){ sfxToggle(); cleanup(); ui.goto('online'); });
  $('lbacHubReturnBtn').addEventListener('click',function(){ sfxToggle(); location.hash='hub'; });
  CG.wireModal('lbacRulesModal','lbacRulesBtn');

  /* ===================== HÔTE ===================== */
  function hostOnJoinRequest(msg){
    var back=seats.returningSeat(msg); if(back) return back;
    if(activeCount()>=MAX_PLAYERS) return 'SALLE COMPLÈTE ('+MAX_PLAYERS+'/'+MAX_PLAYERS+')';
    for(var s=1;s<gs.players.length;s++) if(!gs.players[s]) return s;
    return Math.max(1, gs.players.length);
  }
  function hostOnSeatJoined(seat, msg, isRepeat){
    var p=gs.players[seat];
    if(p){ if(msg.name) p.name=msg.name; }
    else { gs.players[seat]={name:msg.name||'Joueur'}; gs.scores[seat]=0; }
    gs.clientIds[seat]=msg.clientId||null; gs.connected[seat]=true;
    net.sendTo(seat, {type:'seat_assigned', seat:seat, players:gs.players.slice(), scores:gs.scores.slice(), connected:gs.connected.slice(), live:isLive()});
    if(gs.phase!=='lobby') net.sendTo(seat, stateMsg());
    hostBroadcastLobby();
    if(!isRepeat) sfxValidate();
  }
  function hostOnSeatLost(seat){
    if(!gs.started){ gs.players[seat]=null; gs.clientIds[seat]=null; }
    else gs.connected[seat]=false;
    hostBroadcastLobby();
    if(gs.phase==='fill') hostSkipCheck();
    else if(gs.phase==='review') hostReadyCheck();
  }
  function hostOnGuestMessage(seat, msg){
    switch(msg.type){
      case 'answers': hostAnswers(seat, msg.roundId, msg.list); break;
      case 'stop': hostStop(seat, msg.roundId); break;
      case 'skip': hostSkip(seat, msg.roundId); break;
      case 'contest': hostContest(seat, msg.c, msg.s); break;
      case 'ready': hostReady(seat); break;
    }
  }
  function hostBroadcastLobby(){
    broadcast({type:'lobby_update', players:gs.players.slice(), scores:gs.scores.slice(), connected:gs.connected.slice(), live:isLive()});
  }
  /* les réponses ne sont envoyées qu'à partir de la correction ; pendant le remplissage, juste combien chacun en a rempli */
  function stateMsg(){
    var conn=connectedSeats(), show = gs.phase==='review' || gs.phase==='result' || gs.phase==='over';
    var filled={};
    gs.part.forEach(function(s){ filled[s]=(gs.answers[s]||[]).filter(function(a){ return String(a||'').trim(); }).length; });
    var out={type:'l_state', phase:gs.phase, mode:gs.mode, letter:gs.letter, idx:gs.idx, total: gs.mode==='all' ? 26 : gs.manches,
      roundId:gs.roundId, ms:Math.max(0, gs.deadline-Date.now()), stopBy:gs.stopBy, part:gs.part.slice(), filled:filled,
      skip:Object.keys(gs.skip).map(Number), skipNeed:majority(conn.length),
      players:gs.players.slice(), scores:gs.scores.slice(), cats:CATS};
    if(show){
      out.answers=gs.answers;
      out.contest={}; Object.keys(gs.contest).forEach(function(k){ out.contest[k]=Object.keys(gs.contest[k]).map(Number); });
      out.ready=Object.keys(gs.ready).map(Number);
      out.valid=gs.valid; out.roundPts=gs.roundPts;
    }
    return out;
  }
  function hostPush(){ gs.lastState=stateMsg(); broadcast(gs.lastState); }
  $('lbacStartBtn').addEventListener('click',function(){ sfxValidate(); hostStartGame(); });
  $('lbacReplayBtn').addEventListener('click',function(){ sfxValidate(); hostStartGame(); });
  function hostStartGame(){
    if(activeCount()<MIN_PLAYERS) return;
    for(var s=1;s<gs.players.length;s++) if(gs.players[s] && !isConnected(s)){ gs.players[s]=null; gs.clientIds[s]=null; }
    gs.scores=gs.players.map(function(){ return 0; });
    gs.started=true; gs.idx=0; gs.usedLetters=[];
    gs.letters = gs.mode==='all' ? ALL_LETTERS.slice() : [];
    hostNextLetter(false);
  }
  /* lettre suivante ; skipped : la lettre a été passée (ne compte pas comme une manche en mode 1 lettre) */
  function hostNextLetter(skipped){
    clearTimers();
    if(gs.mode==='all'){
      if(gs.idx>=26){ hostOver(); return; }
      gs.letter=gs.letters[gs.idx];
    } else {
      if(gs.idx>=gs.manches){ hostOver(); return; }
      var free=ONE_LETTERS.filter(function(l){ return gs.usedLetters.indexOf(l)===-1; });
      if(!free.length){ gs.usedLetters=[]; free=ONE_LETTERS.slice(); }
      gs.letter=free[Math.floor(Math.random()*free.length)];
      gs.usedLetters.push(gs.letter);
    }
    gs.roundId++;
    gs.part=connectedSeats();
    gs.answers={}; gs.part.forEach(function(s){ gs.answers[s]=['','','','','','']; });
    gs.stopBy=-1; gs.skip={}; gs.contest={}; gs.ready={}; gs.valid=null; gs.roundPts=null;
    gs.phase='fill';
    gs.deadline=Date.now()+FILL_MS;
    gs.timer=setTimeout(hostCollect, FILL_MS);
    hostPush();
  }
  function hostAnswers(seat, roundId, list){
    if(roundId!==gs.roundId || (gs.phase!=='fill' && gs.phase!=='collect') || !gs.answers[seat]) return;
    if(!Array.isArray(list)) return;
    var before=gs.answers[seat].filter(function(a){ return a.trim(); }).length;
    gs.answers[seat]=CATS.map(function(c,i){ return String(list[i]||'').slice(0,30); });
    var after=gs.answers[seat].filter(function(a){ return a.trim(); }).length;
    if(gs.phase==='fill' && before!==after) hostPush();
  }
  function hostStop(seat, roundId){
    if(roundId!==gs.roundId || gs.phase!=='fill' || gs.stopBy>=0 || !gs.answers[seat]) return;
    if(gs.answers[seat].some(function(a){ return !a.trim(); })) return;   /* il faut avoir tout rempli */
    gs.stopBy=seat;
    clearTimers();
    gs.deadline=Math.min(gs.deadline, Date.now()+STOP_MS);
    gs.timer=setTimeout(hostCollect, Math.max(0, gs.deadline-Date.now()));
    hostPush();
  }
  /* vote pour passer la lettre (personne ne trouve) : majorité des joueurs connectés */
  function hostSkip(seat, roundId){
    if(roundId!==gs.roundId || gs.phase!=='fill' || !gs.players[seat]) return;
    if(gs.skip[seat]) delete gs.skip[seat]; else gs.skip[seat]=1;
    hostSkipCheck();
  }
  function hostSkipCheck(){
    if(gs.phase!=='fill') return;
    var n=Object.keys(gs.skip).filter(function(s){ return isConnected(Number(s)); }).length;
    if(n>=majority(connectedSeats().length)){
      broadcast({type:'l_note', text:'⏭ Lettre '+gs.letter+' passée (personne ne trouvait).'});
      if(gs.mode==='all') gs.idx++;
      hostNextLetter(true);
    } else hostPush();
  }
  /* fin du remplissage : on laisse une seconde aux dernières réponses pour arriver */
  function hostCollect(){
    if(gs.phase!=='fill') return;
    clearTimers();
    gs.phase='collect';
    hostPush();
    gs.timer=setTimeout(hostReview, COLLECT_MS);
  }
  function hostReview(){
    clearTimers();
    gs.phase='review';
    hostComputeValid();
    gs.deadline=Date.now()+REVIEW_MS;
    gs.timer=setTimeout(hostResult, REVIEW_MS);
    hostPush();
  }
  /* une réponse est valable si elle commence par la lettre et n'est pas contestée par la majorité des autres */
  function contestNeed(author){ return majority(connectedSeats().filter(function(s){ return s!==author; }).length); }
  function hostComputeValid(){
    var v={};
    gs.part.forEach(function(s){
      v[s]=CATS.map(function(c,i){
        var a=(gs.answers[s]||[])[i]||'';
        if(!startsOk(a, gs.letter)) return false;
        var votes=Object.keys(gs.contest[i+':'+s]||{}).filter(function(x){ return isConnected(Number(x)); }).length;
        return votes<contestNeed(s);
      });
    });
    gs.valid=v;
  }
  function hostContest(seat, c, s){
    if(gs.phase!=='review' || seat===s || !gs.players[seat] || !gs.answers[s] || !(c>=0 && c<CATS.length)) return;
    var k=c+':'+s; gs.contest[k]=gs.contest[k]||{};
    if(gs.contest[k][seat]) delete gs.contest[k][seat]; else gs.contest[k][seat]=1;
    delete gs.ready[seat];
    hostComputeValid();
    hostPush();
  }
  function hostReady(seat){
    if(gs.phase!=='review' || !gs.players[seat]) return;
    if(gs.ready[seat]) delete gs.ready[seat]; else gs.ready[seat]=1;
    hostReadyCheck();
  }
  function hostReadyCheck(){
    if(gs.phase!=='review') return;
    var all=connectedSeats().every(function(s){ return gs.ready[s]; });
    if(all){ clearTimers(); gs.timer=setTimeout(hostResult, 600); }
    hostPush();
  }
  /* points : réponse valable unique 2, partagée 1 */
  function hostResult(){
    if(gs.phase!=='review') return;
    clearTimers();
    hostComputeValid();
    var pts={};
    gs.part.forEach(function(s){ pts[s]=CATS.map(function(){ return 0; }); });
    CATS.forEach(function(c,i){
      var keys={};
      gs.part.forEach(function(s){ if(gs.valid[s][i]){ var k=norm(gs.answers[s][i]); keys[k]=(keys[k]||0)+1; } });
      gs.part.forEach(function(s){ if(gs.valid[s][i]) pts[s][i] = keys[norm(gs.answers[s][i])]>1 ? 1 : 2; });
    });
    gs.part.forEach(function(s){ gs.scores[s]=(gs.scores[s]||0)+pts[s].reduce(function(a,b){ return a+b; },0); });
    gs.roundPts=pts;
    gs.phase='result';
    gs.idx++;
    gs.deadline=Date.now()+RESULT_MS;
    hostPush();
    gs.timer=setTimeout(function(){ hostNextLetter(false); }, RESULT_MS);
  }
  function hostOver(){
    clearTimers();
    gs.phase='over';
    hostPush();
    hostBroadcastLobby();
    if(CG.partyEnd) CG.partyEnd(gs.players, gs.scores);
  }
  function onPromote(info){
    netRole='host'; mySeat=0; roomCode=net.code;
    CG.promoteSeats(gs, info);
    clearTimers(); bar.stop();
    gs.started=true; gs.phase='over'; gs.lastState=null; view.state=null;
    $('lbacCodeDisplay').textContent=roomCode;
    ui.hideBanner(); hostBroadcastLobby(); renderLobby(); ui.goto('lobby');
    $('lbacLobbyStatus').textContent=CG.PROMOTED_TEXT;
  }

  /* ===================== MESSAGES ===================== */
  function handleMsg(msg){
    if(!msg || !msg.type) return;
    switch(msg.type){
      case 'room_full': ui.setStatus('error', msg.reason||'SALLE COMPLÈTE'); break;
      case 'seat_assigned':
        mySeat=msg.seat; roomCode=net.code;
        gs.players=msg.players.slice(); gs.scores=(msg.scores||[]).slice(); gs.connected=(msg.connected||[]).slice();
        liveForLobby=!!msg.live;
        $('lbacCodeDisplay').textContent=roomCode;
        renderLobby(); ui.goto('lobby');
        break;
      case 'lobby_update':
        gs.players=msg.players.slice(); gs.connected=msg.connected.slice();
        if(netRole!=='host') gs.scores=msg.scores.slice();
        liveForLobby=!!msg.live;
        renderLobby();
        break;
      case 'l_state': onState(msg); break;
      case 'l_note': $('lbacNote').textContent=msg.text; sfxToggle(); break;
      case 'room_closed': net.close(); ui.showLost("L'hôte a fermé la salle."); break;
    }
  }

  /* ===================== AFFICHAGE ===================== */
  function row(s, extra){
    var p=gs.players[s]||{name:'?'};
    return CG.playerRow({name:p.name, color:pcolor(s), me:s===mySeat, off:!isConnected(s), extra:extra});
  }
  function renderLobby(){
    var html='';
    gs.players.forEach(function(p,s){ if(p) html+=row(s, '<span class="cham-vote-count">'+(gs.scores[s]||0)+' pts</span>'); });
    $('lbacPlayerList').innerHTML=html;
    var n=activeCount(), live = netRole==='host' ? isLive() : liveForLobby, st=$('lbacLobbyStatus');
    if(live) st.textContent='Une partie est en cours — tu joues dès la prochaine lettre.';
    else if(n<MIN_PLAYERS) st.textContent=n+' joueur(s) — '+MIN_PLAYERS+' minimum pour lancer.';
    else st.textContent = netRole==='host' ? n+' joueurs prêts. Lance la partie !' : n+" joueurs prêts. En attente que l'hôte lance la partie...";
    $('lbacStartBtn').style.display = (netRole==='host' && n>=MIN_PLAYERS && !live) ? 'inline-block' : 'none';
  }
  /* grille de saisie : construite une fois */
  (function(){
    var html='';
    CATS.forEach(function(c,i){
      html+='<label class="lbac-field"><span>'+c[0]+' '+c[1]+'</span><input type="text" data-c="'+i+'" maxlength="30" autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false" enterkeyhint="next"></label>';
    });
    $('lbacFields').innerHTML=html;
  })();
  function myInputs(){ return $('lbacFields').querySelectorAll('input'); }
  function myList(){ var l=[]; var ins=myInputs(); for(var i=0;i<ins.length;i++) l.push(ins[i].value.trim()); return l; }
  var sendTimer=null;
  function sendAnswers(){
    sendTimer=null;
    var m=view.state; if(!m || (m.phase!=='fill' && m.phase!=='collect') || m.part.indexOf(mySeat)===-1) return;
    var msg={type:'answers', roundId:m.roundId, list:myList()};
    if(netRole==='host') hostAnswers(0, msg.roundId, msg.list); else net.send(msg);
  }
  $('lbacFields').addEventListener('input', function(){
    updateStopBtn();
    if(!sendTimer) sendTimer=setTimeout(sendAnswers, 350);
  });
  $('lbacFields').addEventListener('keydown', function(e){
    if(e.key!=='Enter') return;
    e.preventDefault();
    var ins=myInputs(), i=Number(e.target.getAttribute('data-c'));
    if(i<ins.length-1) ins[i+1].focus(); else e.target.blur();
  });
  function updateStopBtn(){
    var m=view.state, full=myList().every(function(a){ return a; });
    $('lbacStopBtn').disabled = !(m && m.phase==='fill' && m.stopBy<0 && full);
  }
  $('lbacStopBtn').addEventListener('click', function(){
    var m=view.state; if(!m) return;
    sfxValidate();
    if(sendTimer){ clearTimeout(sendTimer); }
    sendAnswers();
    if(netRole==='host') hostStop(0, m.roundId); else net.send({type:'stop', roundId:m.roundId});
  });
  $('lbacSkipBtn').addEventListener('click', function(){
    var m=view.state; if(!m) return;
    sfxToggle();
    if(netRole==='host') hostSkip(0, m.roundId); else net.send({type:'skip', roundId:m.roundId});
  });
  $('lbacReadyBtn').addEventListener('click', function(){
    sfxToggle();
    if(netRole==='host') hostReady(0); else net.send({type:'ready'});
  });
  $('lbacReview').addEventListener('click', function(e){
    var b=e.target.closest ? e.target.closest('.lbac-contest') : null; if(!b) return;
    var c=Number(b.getAttribute('data-c')), s=Number(b.getAttribute('data-s'));
    sfxToggle();
    if(netRole==='host') hostContest(0, c, s); else net.send({type:'contest', c:c, s:s});
  });

  function onState(m){
    var prev=view.state; view.state=m;
    if(m.players) gs.players=m.players.slice();
    if(m.scores) gs.scores=m.scores.slice();
    if(m.phase==='over'){ onOver(m); return; }
    $('lbacRoundBadge').textContent = m.mode==='all' ? 'LETTRE '+(Math.min(m.idx+1,26))+' / 26' : 'MANCHE '+Math.min(m.idx+1, m.total)+' / '+m.total;
    if(m.phase==='result') $('lbacRoundBadge').textContent = m.mode==='all' ? 'LETTRE '+m.idx+' / 26' : 'MANCHE '+m.idx+' / '+m.total;
    $('lbacRoundBadge').style.display='inline-block';
    $('lbacLetter').textContent=m.letter;
    var inGame=m.part.indexOf(mySeat)!==-1;
    var newRound = view.roundId!==m.roundId;
    if(newRound){
      view.roundId=m.roundId;
      if(m.phase==='fill'){
        var ins=myInputs(); for(var i=0;i<ins.length;i++){ ins[i].value=''; ins[i].disabled=!inGame; }
        if(!prev) $('lbacNote').textContent='';   /* sinon on garde la note « lettre passée » */
        CG.yourTurn();
        if(inGame) setTimeout(function(){ try{ myInputs()[0].focus(); }catch(e){} }, 250);
      }
    }
    var filling = m.phase==='fill' || m.phase==='collect';
    $('lbacFillBox').hidden=!filling;
    $('lbacReviewBox').hidden=filling;
    if(filling){
      var ins2=myInputs(); for(var j=0;j<ins2.length;j++) ins2[j].disabled = !inGame || m.phase==='collect';
      if(m.phase==='fill'){ bar.start(m.ms, FILL_MS); } else { bar.stop(); }
      $('lbacHint').innerHTML = !inGame ? '👀 Tu regardes cette lettre : tu joues dès la suivante.'
        : m.phase==='collect' ? '⏳ On ramasse les copies…'
        : m.stopBy>=0 ? '🛑 <b>'+escapeHtml(m.players[m.stopBy] ? m.players[m.stopBy].name : '?')+'</b> a crié STOP ! Dépêche-toi !'
        : 'Des mots qui commencent par <b>'+escapeHtml(m.letter)+'</b> ! Tout rempli ? Crie STOP.';
      if(m.stopBy>=0 && (!prev || prev.stopBy<0)){ sfxReveal(0); CG.buzz && CG.buzz([80,40,80]); }
      updateStopBtn();
      $('lbacStopBtn').hidden=!inGame;
      var votedSkip=m.skip.indexOf(mySeat)!==-1;
      $('lbacSkipBtn').querySelector('span').textContent=(votedSkip?'✔ ':'')+'⏭ Personne ne trouve ? Passer la lettre ('+m.skip.length+' / '+m.skipNeed+')';
      $('lbacSkipBtn').className='btn '+(votedSkip?'yellow':'ghost')+' small';
      $('lbacSkipBtn').hidden = m.phase!=='fill';
      var html='';
      m.part.forEach(function(s){ html+=row(s, '<span class="cham-vote-count">'+(s===m.stopBy?'🛑 ':'')+(m.filled[s]||0)+' / '+m.cats.length+' · '+(m.scores[s]||0)+' pts</span>'); });
      $('lbacProgress').innerHTML=html;
    } else {
      renderReview(m);
      if(m.phase==='review'){ bar.start(m.ms, REVIEW_MS); } else { bar.stop(); $('lbacTimerText').textContent=''; $('lbacTimerFill').style.width='0%'; }
      if(m.phase==='review' && (!prev || prev.phase!=='review')){ sfxReveal(50); $('lbacNote').textContent=''; }
      if(m.phase==='result' && (!prev || prev.phase!=='result')) sfxReveal(70);
    }
    if(!document.querySelector('#lbac-screen-play.active')) ui.goto('play');
  }
  function renderReview(m){
    var review=m.phase==='review', html='';
    m.cats.forEach(function(c,i){
      html+='<div class="lbac-cat"><div class="lbac-cat-title">'+c[0]+' '+escapeHtml(c[1])+'</div>';
      m.part.forEach(function(s){
        var a=(m.answers[s]||[])[i]||'', ok=m.valid && m.valid[s] && m.valid[s][i];
        var votes=(m.contest[i+':'+s]||[]), mine=votes.indexOf(mySeat)!==-1;
        var pts = m.roundPts && m.roundPts[s] ? m.roundPts[s][i] : null;
        var right='';
        if(review && a && s!==mySeat && m.part.indexOf(mySeat)!==-1) right='<button class="lbac-contest'+(mine?' on':'')+'" data-c="'+i+'" data-s="'+s+'" title="Contester">❌'+(votes.length?' '+votes.length:'')+'</button>';
        else if(review && votes.length) right='<span class="lbac-votes">❌ '+votes.length+'</span>';
        if(pts!==null) right+='<span class="lbac-pts">'+(pts?'+'+pts:'0')+'</span>';
        html+='<div class="lbac-ans'+(a?(ok?' ok':' ko'):' empty')+'">'+CG.playerDot(pcolor(s))+'<span class="lbac-name">'+escapeHtml(m.players[s]?m.players[s].name:'?')+'</span><span class="lbac-word">'+(a?escapeHtml(a):'—')+'</span>'+right+'</div>';
      });
      html+='</div>';
    });
    $('lbacReview').innerHTML=html;
    $('lbacReviewHint').innerHTML = review ? 'Correction : contestez (❌) les réponses qui ne vont pas. La <b>majorité</b> des autres joueurs refuse la réponse. '+m.ready.length+' / '+m.part.length+' prêt(s).'
                                           : 'Points : réponse unique <b>+2</b>, réponse partagée <b>+1</b>. Lettre suivante dans quelques secondes…';
    var rdy=m.ready.indexOf(mySeat)!==-1;
    $('lbacReadyBtn').hidden=!review || m.part.indexOf(mySeat)===-1;
    $('lbacReadyBtn').className='btn '+(rdy?'yellow':'ghost')+' small';
    $('lbacReadyBtn').querySelector('span').textContent = rdy ? '✔ Prêt' : '✅ J’ai fini de corriger';
    var sc='';
    m.part.slice().sort(function(a,b){ return (m.scores[b]||0)-(m.scores[a]||0); }).forEach(function(s){
      var gained = m.roundPts && m.roundPts[s] ? m.roundPts[s].reduce(function(a,b){ return a+b; },0) : null;
      sc+=row(s, '<span class="cham-vote-count">'+(gained!==null?'+'+gained+' · ':'')+(m.scores[s]||0)+' pts</span>');
    });
    $('lbacScores').innerHTML=sc;
  }
  function onOver(m){
    bar.stop();
    var order=[]; m.players.forEach(function(p,s){ if(p) order.push(s); });
    order.sort(function(a,b){ return (m.scores[b]||0)-(m.scores[a]||0); });
    var top=order.length ? m.scores[order[0]]||0 : 0;
    var winners=order.filter(function(s){ return (m.scores[s]||0)===top; });
    $('lbacWinnerText').textContent = top>0 ? winners.map(function(s){ return m.players[s].name; }).join(' & ')+(winners.length>1?' L’EMPORTENT !':' L’EMPORTE !') : 'Personne n’a marqué… 🙈';
    var html='';
    order.forEach(function(s,i){
      html+='<div class="cls-podium-row'+(i===0?' first':'')+(s===mySeat?' me':'')+'"><span class="cls-pos">'+(winners.indexOf(s)!==-1&&top>0?'👑':(i+1))+'</span>'+CG.playerDot(pcolor(s))+
        '<span class="cls-slot-name">'+escapeHtml(m.players[s].name)+(s===mySeat?' (toi)':'')+'</span><span class="cham-vote-count">'+(m.scores[s]||0)+' pts</span></div>';
    });
    $('lbacFinalList').innerHTML=html;
    $('lbacReplayBtn').style.display = netRole==='host' ? 'inline-block' : 'none';
    $('lbacOverWait').style.display = netRole==='host' ? 'none' : 'inline-block';
    $('lbacRoundBadge').style.display='none';
    sfxReveal(winners.indexOf(mySeat)!==-1 && top>0 ? 100 : 50);
    if(CG.account) CG.account.recordRanked('bac', m.scores, order, mySeat);
    if(CG.achieve && top>0 && winners.indexOf(mySeat)!==-1 && order.length>=2) CG.achieve('bac_win');
    ui.goto('over');
  }

  CG.bac={
    reset:function(){ if(netRole) cleanup(); closeModal('lbacDisconnectModal'); ui.goto('online'); },
    enterJoinFlow:function(code){ ui.goto('online'); $('lbacJoinCode').value=CG.cleanRoomCode(decodeURIComponent(code)); }
  };
  CG.lobbyChat(net, $('lbacPlayerList'), 'lbacName');
  /* exposé pour les tests */
  CG.bac._norm=norm;
  CG.bac._startsOk=startsOk;
  CG.bac._state=function(){ return netRole==='host' ? gs : null; };
})();
