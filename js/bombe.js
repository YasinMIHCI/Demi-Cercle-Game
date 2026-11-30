/* La Bombe — 2 à 10 joueurs en ligne.
   Une syllabe s'affiche (« TRA », « ON »…) : le joueur qui tient la bombe doit
   taper un mot français qui la contient. Mot valide : la bombe passe au suivant,
   avec une nouvelle syllabe. La mèche, elle, continue de brûler… et sa durée est
   secrète (seul l'hôte la connaît). Quand la bombe explose, celui qui la tient
   perd une vie. Le dernier en vie gagne. Les mots sont vérifiés dans un
   dictionnaire (data/mots-fr.txt, liste « Words » de Loren Brichter, domaine
   public CC0), chargé seulement quand on ouvre le jeu. */
(function(){
  'use strict';
  var CG=window.CG;
  var $=CG.$, escapeHtml=CG.escapeHtml, shuffle=CG.shuffle, shake=CG.shake, closeModal=CG.closeModal;
  var sfxToggle=CG.sfxToggle, sfxValidate=CG.sfxValidate, sfxReveal=CG.sfxReveal;

  var ROOM_PREFIX='cgbombe-';
  var MIN_PLAYERS=2, MAX_PLAYERS=10;
  var FUSE_MIN=12000, FUSE_MAX=30000, BOOM_MS=2200, BETWEEN_MS=6000;
  var DICT_URL='data/mots-fr.txt?d=1';
  var COLORS=['#E60012','#2E6FF2','#FFE600','#7cff6e','#ff6ec7','#ff9d2f','#00e5ff','#b388ff','#ffffff','#c49a6c'];

  /* syllabes présentes dans au moins 1 200 mots du dictionnaire (calculées à l'avance) */
  var SYL2='ab ac ad ag ai al am an ap ar as at au av ba be bi bl bo br ca ce ch ci cl co cr cu da de di do dr ea ec ed eg ei el em en ep er es et eu ev ex ez fa fe ff fi fl fo fr ga ge gi gn go gr gu ha he hi ho ia ic id ie if ig il im in io iq ir is it iv la le li ll lo lu ma mb me mi mo mp na nc nd ne ng ni nn no ns nt oc og oi ol om on op or os ot ou pa pe ph pi pl po pr qu ra rc rd re ri rm ro rr rs rt ru sa sc se si so ss st su ta te ti to tr tt tu ua uc ue ui ul ur us ut va ve vi'.split(' ');
  var SYL3='abi abl abo acc ach act aff age aie ail ain air ais ait ala ale ali all alo ama ame ami ana anc and ane ang ani ans ant aph api app aqu ara arc ard arg ari arr art ass ast ata ate ati ato atr att aut ava ave bal bar ber bil bla ble bou bra bre bri bro cal can cap car cas cat cel cen cer ces cha che chi cho cie cla col com con cor cot cou cra cre cri cro cti cul dai das deb dec def deg del dem den dep der des det dev dis don dra eas eba ebo eca ech eco ecr ect edi ees efi egr ein ela ele eli ell ema emb eme emi emo emp ena enc end ene enf eng eni enn ens ent epa epe epi epo equ era erc ere eri erm ern ero err ers esa ese esi ess est eta ete eti eto etr ett eur eus eva eve evi fer ffe fia fie fil fla fle for fou fra fri gea gen ger ges gna gne gou gra gre gri gua gue gui han har has her hon iai ial ias ica ich ici ide ien ier ies iez iff ifi ige ign ila ile ili ill ima ime imp ina inc ind ine ing ini ins int ion iqu ira ire iri iro isa ise isi ism iso iss ist ita ite iti itu ive lai lam lan lar las lat lec lee len ler les let leu lie lin lis lit lla lle lli llo log lon lot lou mai man mar mas mat mba mbr men mer mes met min mis mma mme mon mor mou mpa mpe mpl mpo nai nal nan nas nat nca nce nch nci nco nda nde ndi ndr nee ner nes nge ngu nie nis nna nne nni non nta nte nti nto ntr nts och ois ola ole oli olo ome omm omp onc ond oni onn ons ont oqu ora ord ore ori ort ose oss ota ote oti ott ouc oui oul oup our ous out ouv pai pan par pas pat pen per pet phi pil pla pli pol pon por pos pou pre pri pro qua que qui rac rad rag rai ral ram ran rap ras rat rav rch rda rde rdi rea rec red ree ref reg rei rel rem ren rep rer res ret rev rez rge ria ric rie rif rim rin rio ris rit rme rne roc ron rop ros rou rra rre rri rti sai san sas sat see sem sen ser ses sez sie sin sio sme sol son sou ssa sse ssi sso sta ste sti str sur tai tal tam tan tar tas tat tee tel ten ter tes teu the tie tif til tin tio tiq tir tis tiv ton tor tou tra tre tri tro tta tte tur uai uas uch uer ues uet uil uis ula ule ume ura ure uri urs use uss ust uta ute uti val vas ven ver vis'.split(' ');

  /* ----- dictionnaire : chargé à l'ouverture du jeu (l'hôte en a besoin, et tout invité qui pourrait le devenir) ----- */
  var DICT=null, dictLoading=null;
  function norm(s){
    s=String(s||'').trim().toLowerCase();
    if(s.normalize) s=s.normalize('NFD').replace(/[̀-ͯ]/g,'');
    return s.replace(/œ/g,'oe').replace(/æ/g,'ae').replace(/[^a-z]/g,'');
  }
  function loadDict(){
    if(DICT || dictLoading) return dictLoading;
    dictLoading=fetch(DICT_URL).then(function(r){ if(!r.ok) throw new Error('http '+r.status); return r.text(); }).then(function(t){
      DICT=new Set(t.split('\n'));
      DICT.delete('');
      if(netRole==='host') renderLobby();
      return DICT;
    }).catch(function(){ dictLoading=null; if(netRole==='host') renderLobby(); });
    return dictLoading;
  }
  function pickSyl(prev){
    var list = Math.random()<0.55 ? SYL3 : SYL2, s;
    do { s=list[Math.floor(Math.random()*list.length)]; } while(s===prev);
    return s;
  }
  /* vérifie un mot : {ok, w} ou {why} */
  function check(text, syl, used){
    var w=norm(text);
    if(!w) return {why:'empty'};
    if(w.indexOf(syl)===-1) return {why:'syl'};
    if(!DICT || !DICT.has(w)) return {why:'unknown'};
    if(used[w]) return {why:'used'};
    return {ok:true, w:w};
  }

  /* hôte : état qui fait foi (la mèche, bs.fuseEnd, ne sort jamais de l'hôte) */
  var bs={players:[], scores:[], connected:[], clientIds:[], phase:'lobby', started:false,
          livesOpt:2, manches:1, manche:0,
          order:[], lives:{}, cur:-1, syl:'', used:{}, chain:[], out:[], note:'', words:{}, boom:-1,
          fuseEnd:0, timer:null, turnN:0, lastState:null};
  var netRole=null, mySeat=0, myName='', roomCode='', liveForLobby=false;
  var view={state:null, turnKey:'', typing:''};

  var ui=CG.roomUI('bmb', {route:'bombe', code:function(){ return roomCode; },
    onLostBack:function(){ cleanup(); ui.goto('online'); }});
  var seats=CG.seatTools(bs), isConnected=seats.isConnected, activeCount=seats.activeCount;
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

  function clearTimers(){ clearTimeout(bs.timer); bs.timer=null; }
  function cleanup(){
    net.close(netRole==='host' ? {type:'room_closed'} : null);
    clearTimers();
    netRole=null; mySeat=0; roomCode=''; liveForLobby=false; view.state=null; view.turnKey=''; view.typing='';
    bs.players=[]; bs.scores=[]; bs.connected=[]; bs.clientIds=[]; bs.phase='lobby'; bs.started=false; bs.lastState=null;
    $('bmbRoundBadge').style.display='none';
    ui.hideBanner(); ui.setStatus('offline','HORS LIGNE');
  }
  function isLive(){ return bs.phase==='turn' || bs.phase==='boom' || bs.phase==='between'; }
  function pname(s){ var p=bs.players[s]; return p?p.name:'?'; }
  function pcolor(s){ return COLORS[s%COLORS.length]; }

  /* ===================== CRÉER / REJOINDRE ===================== */
  function wireToggle(id, attr, set){
    var btns=$(id).querySelectorAll('button');
    for(var i=0;i<btns.length;i++) btns[i].addEventListener('click', function(){
      for(var j=0;j<btns.length;j++) btns[j].classList.remove('active');
      this.classList.add('active'); set(this.getAttribute(attr)); sfxToggle();
    });
  }
  wireToggle('bmbLivesToggle','data-lives', function(v){ bs.livesOpt=parseInt(v,10)||2; });
  wireToggle('bmbMancheToggle','data-manches', function(v){ bs.manches=parseInt(v,10)||1; });
  $('bmbCreateRoomBtn').addEventListener('click',function(){
    var wanted=CG.readRoomCode('bmbHostCode');
    if(!wanted){ sfxToggle(); return; }
    myName=$('bmbName').value.trim()||'Joueur';
    var keep={l:bs.livesOpt, m:bs.manches};
    cleanup(); bs.livesOpt=keep.l; bs.manches=keep.m;
    loadDict();
    net.host(function(code){
      netRole='host'; mySeat=0; roomCode=code;
      bs.players=[{name:myName}]; bs.scores=[0]; bs.connected=[true]; bs.clientIds=[net.clientId];
      try{ history.replaceState(null,'','#bombe?room='+code); }catch(e){}
      $('bmbCodeDisplay').textContent=code;
      renderLobby(); ui.goto('lobby');
    }, wanted);
    sfxToggle();
  });
  $('bmbJoinCode').addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); $('bmbJoinRoomBtn').click(); } });
  $('bmbJoinRoomBtn').addEventListener('click',function(){
    myName=$('bmbName').value.trim()||'Joueur';
    var code=CG.cleanRoomCode($('bmbJoinCode').value);
    if(!code){ shake($('bmbJoinCode')); return; }
    cleanup(); netRole='guest';
    net.join(code, {name:myName});
    sfxToggle();
  });
  $('bmbBackFromLobby').addEventListener('click',function(){ sfxToggle(); cleanup(); ui.goto('online'); });
  $('bmbHubReturnBtn').addEventListener('click',function(){ sfxToggle(); location.hash='hub'; });
  CG.wireModal('bmbRulesModal','bmbRulesBtn');

  /* ===================== HÔTE ===================== */
  function hostOnJoinRequest(msg){
    var back=seats.returningSeat(msg); if(back) return back;
    if(activeCount()>=MAX_PLAYERS) return 'SALLE COMPLÈTE ('+MAX_PLAYERS+'/'+MAX_PLAYERS+')';
    for(var s=1;s<bs.players.length;s++) if(!bs.players[s]) return s;
    return Math.max(1, bs.players.length);
  }
  function hostOnSeatJoined(seat, msg, isRepeat){
    var p=bs.players[seat];
    if(p){ if(msg.name) p.name=msg.name; }
    else { bs.players[seat]={name:msg.name||'Joueur'}; bs.scores[seat]=0; }
    bs.clientIds[seat]=msg.clientId||null; bs.connected[seat]=true;
    net.sendTo(seat, {type:'seat_assigned', seat:seat, players:bs.players.slice(), scores:bs.scores.slice(), connected:bs.connected.slice(), live:isLive()});
    if(bs.phase!=='lobby' && bs.lastState) net.sendTo(seat, stateMsg());
    hostBroadcastLobby();
    if(!isRepeat) sfxValidate();
  }
  function hostOnSeatLost(seat){
    if(!bs.started){ bs.players[seat]=null; bs.clientIds[seat]=null; }
    else bs.connected[seat]=false;
    hostBroadcastLobby();
    /* parti avec la bombe : il est éliminé, une nouvelle bombe part */
    if(bs.phase==='turn' && bs.cur===seat){ bs.lives[seat]=1; hostExplode('gone'); }
  }
  function hostOnGuestMessage(seat, msg){
    if(msg.type==='word') hostWord(seat, msg.text);
    else if(msg.type==='typing') hostTyping(seat, msg.text);
  }
  function turnId(){ return bs.manche+':'+bs.turnN; }
  /* tout le monde voit ce que tape celui qui tient la bombe */
  function hostTyping(seat, text){
    if(bs.phase!=='turn' || seat!==bs.cur) return;
    broadcast({type:'b_typing', turnId:turnId(), seat:seat, text:String(text||'').slice(0,30)});
  }
  function hostBroadcastLobby(){
    broadcast({type:'lobby_update', players:bs.players.slice(), scores:bs.scores.slice(), connected:bs.connected.slice(), live:isLive()});
  }
  function stateMsg(){
    return {type:'b_state', phase:bs.phase, manche:bs.manche, manches:bs.manches, cur:bs.cur, syl:bs.syl,
      order:bs.order.slice(), lives:bs.lives, maxLives:bs.livesOpt, chain:bs.chain.slice(-10), out:bs.out.slice(), note:bs.note,
      boom:bs.boom, scores:bs.scores.slice(), players:bs.players.slice(), words:bs.words, turnId:turnId()};
  }
  function hostPush(){ bs.lastState=stateMsg(); broadcast(bs.lastState); }
  $('bmbStartBtn').addEventListener('click',function(){ sfxValidate(); hostStartGame(); });
  $('bmbReplayBtn').addEventListener('click',function(){ sfxValidate(); hostStartGame(); });
  function hostStartGame(){
    if(activeCount()<MIN_PLAYERS || !DICT) return;
    for(var s=1;s<bs.players.length;s++) if(bs.players[s] && !isConnected(s)){ bs.players[s]=null; bs.clientIds[s]=null; }
    bs.scores=bs.players.map(function(){ return 0; });
    bs.started=true; bs.manche=0;
    hostStartManche();
  }
  function aliveList(){ return bs.order.filter(function(s){ return bs.lives[s]>0; }); }
  function hostStartManche(){
    clearTimers();
    bs.manche++;
    bs.order=shuffle(bs.players.map(function(p,s){ return s; }).filter(function(s){ return bs.players[s] && isConnected(s); }));
    bs.lives={}; bs.order.forEach(function(s){ bs.lives[s]=bs.livesOpt; });
    bs.used={}; bs.chain=[]; bs.out=[]; bs.words={}; bs.boom=-1; bs.turnN=0;
    bs.note='💣 La mèche est allumée…';
    bs.cur=bs.order[bs.order.length-1];
    hostNewBomb();
  }
  function nextAlive(from){
    var i=bs.order.indexOf(from);
    for(var k=1;k<=bs.order.length;k++){ var s=bs.order[(i+k+bs.order.length)%bs.order.length]; if(bs.lives[s]>0) return s; }
    return -1;
  }
  /* nouvelle bombe : mèche secrète de 12 à 30 s */
  function hostNewBomb(){
    clearTimers();
    if(aliveList().length<=1){ hostEndManche(); return; }
    var fuse=FUSE_MIN+Math.floor(Math.random()*(FUSE_MAX-FUSE_MIN));
    bs.fuseEnd=Date.now()+fuse;
    bs.timer=setTimeout(function(){ hostExplode('boom'); }, fuse);
    bs.boom=-1;
    hostPass();
  }
  /* la bombe passe au joueur suivant, avec une nouvelle syllabe */
  function hostPass(){
    bs.cur=nextAlive(bs.cur);
    bs.syl=pickSyl(bs.syl);
    bs.turnN++;
    bs.phase='turn';
    hostPush();
  }
  function hostWord(seat, text){
    if(bs.phase!=='turn' || seat!==bs.cur) return;
    var r=check(String(text||'').slice(0,30), bs.syl, bs.used);
    if(!r.ok){ broadcast({type:'b_bad', turnId:turnId(), seat:seat, why:r.why, text:String(text||'').slice(0,30)}); return; }
    bs.used[r.w]=true;
    var shown=String(text||'').trim().toLowerCase().slice(0,30);
    bs.chain.push({seat:seat, word: norm(shown)===r.w ? shown : r.w, syl:bs.syl});
    bs.words[seat]=(bs.words[seat]||0)+1;
    bs.note='';
    hostPass();
  }
  function hostExplode(why){
    if(bs.phase!=='turn') return;
    clearTimers();
    var s=bs.cur;
    bs.lives[s]=Math.max(0, (bs.lives[s]||0)-1);
    bs.boom=s;
    if(bs.lives[s]===0){
      var pts=bs.out.length;
      bs.scores[s]=(bs.scores[s]||0)+pts;
      bs.out.push({seat:s, why:why, pts:pts});
      bs.note='💥 BOUM ! '+pname(s)+(why==='gone' ? ' est parti(e) avec la bombe.' : ' est éliminé(e) !');
    } else bs.note='💥 BOUM ! '+pname(s)+' perd une vie.';
    bs.phase='boom';
    hostPush();
    bs.timer=setTimeout(hostNewBomb, BOOM_MS);
  }
  function hostEndManche(){
    clearTimers();
    aliveList().forEach(function(s){
      var pts=bs.out.length+1;
      bs.scores[s]=(bs.scores[s]||0)+pts;
      bs.out.push({seat:s, why:'win', pts:pts});
    });
    bs.cur=-1;
    if(bs.manche>=bs.manches){ hostOver(); return; }
    bs.phase='between';
    hostPush();
    bs.timer=setTimeout(hostStartManche, BETWEEN_MS);
  }
  function hostOver(){
    clearTimers();
    bs.phase='over';
    hostPush();
    hostBroadcastLobby();
    if(CG.partyEnd) CG.partyEnd(bs.players, bs.scores);
  }
  function onPromote(info){
    netRole='host'; mySeat=0; roomCode=net.code;
    CG.promoteSeats(bs, info);
    clearTimers();
    bs.started=true; bs.phase='over'; bs.lastState=null; view.state=null;
    loadDict();
    $('bmbCodeDisplay').textContent=roomCode;
    ui.hideBanner(); hostBroadcastLobby(); renderLobby(); ui.goto('lobby');
    $('bmbLobbyStatus').textContent=CG.PROMOTED_TEXT;
  }

  /* ===================== MESSAGES ===================== */
  function handleMsg(msg){
    if(!msg || !msg.type) return;
    switch(msg.type){
      case 'room_full': ui.setStatus('error', msg.reason||'SALLE COMPLÈTE'); break;
      case 'seat_assigned':
        mySeat=msg.seat; roomCode=net.code;
        bs.players=msg.players.slice(); bs.scores=(msg.scores||[]).slice(); bs.connected=(msg.connected||[]).slice();
        liveForLobby=!!msg.live;
        $('bmbCodeDisplay').textContent=roomCode;
        renderLobby(); ui.goto('lobby');
        break;
      case 'lobby_update':
        bs.players=msg.players.slice(); bs.connected=msg.connected.slice();
        if(netRole!=='host') bs.scores=msg.scores.slice();
        liveForLobby=!!msg.live;
        renderLobby();
        if(view.state && view.state.phase!=='over') renderPlayers(view.state);
        break;
      case 'b_state': onState(msg); break;
      case 'b_typing': onTyping(msg); break;
      case 'b_bad': onBad(msg); break;
      case 'room_closed': net.close(); ui.showLost("L'hôte a fermé la salle."); break;
    }
  }

  /* ===================== AFFICHAGE ===================== */
  function row(s, extra){
    var p=bs.players[s]||{name:'?'};
    return CG.playerRow({name:p.name, color:pcolor(s), me:s===mySeat, off:!isConnected(s), extra:extra});
  }
  function renderLobby(){
    var html='';
    bs.players.forEach(function(p,s){ if(p) html+=row(s, '<span class="cham-vote-count">'+(bs.scores[s]||0)+' pts</span>'); });
    $('bmbPlayerList').innerHTML=html;
    var n=activeCount(), live = netRole==='host' ? isLive() : liveForLobby, st=$('bmbLobbyStatus');
    var ready = netRole!=='host' || !!DICT;
    if(live) st.textContent='Une partie est en cours — tu joues dès la prochaine manche.';
    else if(n<MIN_PLAYERS) st.textContent=n+' joueur(s) — '+MIN_PLAYERS+' minimum pour lancer.';
    else if(!ready) st.textContent = dictLoading ? '📖 Chargement du dictionnaire…' : '⚠ Dictionnaire introuvable : vérifie ta connexion et recrée la salle.';
    else st.textContent = netRole==='host' ? n+' joueurs prêts. Lance la partie !' : n+" joueurs prêts. En attente que l'hôte lance la partie...";
    $('bmbStartBtn').style.display = (netRole==='host' && n>=MIN_PLAYERS && !live && ready) ? 'inline-block' : 'none';
  }
  function hearts(s, m){
    var l=m.lives[s]||0, out='';
    for(var i=0;i<m.maxLives;i++) out+= i<l ? '❤️' : '🖤';
    return out;
  }
  /* le mot tapé, avec la syllabe en surbrillance */
  function markSyl(word, syl){
    var w=String(word||''), i=norm(w).indexOf(syl);
    if(i<0 || norm(w).length!==w.length) return escapeHtml(w);
    return escapeHtml(w.slice(0,i))+'<b>'+escapeHtml(w.slice(i,i+syl.length))+'</b>'+escapeHtml(w.slice(i+syl.length));
  }
  function onState(m){
    var prev=view.state; view.state=m;
    if(m.players) bs.players=m.players.slice();
    if(m.scores) bs.scores=m.scores.slice();
    if(m.phase==='over'){ onOver(m); return; }
    $('bmbRoundBadge').textContent= m.manches>1 ? 'MANCHE '+m.manche+' / '+m.manches : 'LA BOMBE';
    $('bmbRoundBadge').style.display='inline-block';
    var myTurn = m.phase==='turn' && m.cur===mySeat, imOut = m.lives.hasOwnProperty(mySeat) && !(m.lives[mySeat]>0);
    var box=$('bmbBomb');
    box.className='bmb-bomb'+(m.phase==='boom'?' boom':'')+(myTurn?' me':'');
    if(m.phase==='turn'){
      $('bmbSyl').textContent=m.syl.toUpperCase();
      $('bmbTurn').textContent = myTurn ? '💣 À TOI ! Un mot avec « '+m.syl.toUpperCase()+' »' : '💣 '+(m.players[m.cur]?m.players[m.cur].name:'?')+' tient la bombe…';
      $('bmbTurn').className='chn-turn'+(myTurn?' me':'');
      if(view.turnKey!==m.turnId){
        view.turnKey=m.turnId; view.typing='';
        $('bmbLive').innerHTML='';
        if(myTurn){ CG.yourTurn(); CG.buzz && CG.buzz([50]); $('bmbInput').value=''; }
        else if(prev && prev.phase==='turn') sfxToggle();
      }
    } else if(m.phase==='boom'){
      $('bmbSyl').textContent='💥';
      $('bmbTurn').textContent=m.note; $('bmbTurn').className='chn-turn';
      if(!prev || prev.phase!=='boom'){ sfxReveal(0); CG.buzz && CG.buzz([200,80,200]); }
    } else {
      $('bmbSyl').textContent='🏆';
      var w=m.out.filter(function(o){ return o.why==='win'; }).map(function(o){ return m.players[o.seat] ? m.players[o.seat].name : '?'; });
      $('bmbTurn').innerHTML=(w.length ? '<b>'+escapeHtml(w.join(' & '))+'</b> gagne la manche !' : 'Fin de la manche')+'<br><small>Manche suivante dans quelques secondes…</small>';
      $('bmbTurn').className='chn-turn';
      if(!prev || prev.phase!=='between') sfxReveal(m.out.some(function(o){ return o.why==='win' && o.seat===mySeat; }) ? 100 : 40);
    }
    $('bmbNote').textContent = m.phase==='turn' ? (m.note||'') : '';
    var chain='';
    m.chain.forEach(function(c,i){
      chain+='<span class="chn-word'+(i===m.chain.length-1?' last':'')+'" style="border-color:'+CG.safeColor(pcolor(c.seat))+'">'+markSyl(c.word, c.syl)+'</span>';
    });
    $('bmbChain').innerHTML=chain;
    $('bmbInputBox').classList.toggle('waiting', !myTurn);
    $('bmbInput').placeholder = imOut ? 'Éliminé(e)… regarde les autres 👀' : myTurn ? 'Un mot avec « '+m.syl.toUpperCase()+' » !' : 'Prépare-toi…';
    renderPlayers(m);
    if(!document.querySelector('#bmb-screen-play.active')){
      ui.goto('play');
      setTimeout(function(){ try{ $('bmbInput').focus(); }catch(e){} }, 300);
    } else if(myTurn){ try{ $('bmbInput').focus(); }catch(e){} }
  }
  function renderPlayers(m){
    var html='', outBy={};
    m.out.forEach(function(o){ outBy[o.seat]=o; });
    m.order.forEach(function(s){
      if(!bs.players[s]) return;
      var o=outBy[s], tag;
      if(o && o.why==='win') tag='🏆';
      else if(o) tag='💀';
      else if(m.phase==='turn' && m.cur===s) tag='💣';
      else tag='';
      html+=row(s, '<span class="cham-vote-count">'+tag+' '+hearts(s, m)+' · '+(m.words[s]||0)+' mot'+((m.words[s]||0)>1?'s':'')+'</span>');
    });
    $('bmbPlayers').innerHTML=html;
  }
  function onTyping(msg){
    var m=view.state;
    if(!m || msg.turnId!==m.turnId || msg.seat===mySeat) return;
    $('bmbLive').innerHTML = msg.text ? '✍️ <span class="chn-spy-text">'+markSyl(msg.text, m.syl)+'</span><span class="chn-caret">▌</span>' : '';
  }
  function onBad(msg){
    var m=view.state;
    if(!m || msg.turnId!==m.turnId) return;
    var t={unknown:'« '+msg.text+' » n’est pas dans le dictionnaire', syl:'« '+msg.text+' » ne contient pas '+m.syl.toUpperCase(), used:'« '+msg.text+' » a déjà été joué', empty:'Tape un mot !'}[msg.why]||'Refusé';
    if(msg.seat===mySeat){ shake($('bmbInput')); $('bmbNote').textContent='❌ '+t+' — vite, un autre !'; }
    else $('bmbNote').textContent='❌ '+(m.players[msg.seat]?m.players[msg.seat].name:'?')+' : '+t;
  }
  var typingTimer=null, typingLast=0;
  function sendTyping(){
    typingTimer=null; typingLast=Date.now();
    var m=view.state; if(!m || m.phase!=='turn' || m.cur!==mySeat) return;
    var t=$('bmbInput').value;
    if(netRole==='host') hostTyping(0, t); else net.send({type:'typing', text:t});
  }
  $('bmbInput').addEventListener('input', function(){
    var m=view.state; if(!m || m.phase!=='turn' || m.cur!==mySeat || typingTimer) return;
    typingTimer=setTimeout(sendTyping, Math.max(0, 120-(Date.now()-typingLast)));
  });
  function submit(){
    var inp=$('bmbInput'), t=inp.value.trim(), m=view.state;
    if(!t || !m || m.phase!=='turn' || m.cur!==mySeat){ shake(inp); return; }
    inp.value='';
    if(netRole==='host') hostWord(0, t); else net.send({type:'word', text:t});
  }
  $('bmbSendBtn').addEventListener('click', submit);
  $('bmbInput').addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); submit(); } });
  function onOver(m){
    var order=[]; m.players.forEach(function(p,s){ if(p) order.push(s); });
    order.sort(function(a,b){ return (m.scores[b]||0)-(m.scores[a]||0) || (m.words[b]||0)-(m.words[a]||0); });
    var top=order.length ? m.scores[order[0]]||0 : 0;
    var winners=order.filter(function(s){ return (m.scores[s]||0)===top; });
    $('bmbWinnerText').textContent = winners.map(function(s){ return m.players[s].name; }).join(' & ')+(winners.length>1?' L’EMPORTENT !':' L’EMPORTE !');
    var html='';
    order.forEach(function(s,i){
      html+='<div class="cls-podium-row'+(i===0?' first':'')+(s===mySeat?' me':'')+'"><span class="cls-pos">'+(winners.indexOf(s)!==-1?'👑':(i+1))+'</span>'+CG.playerDot(pcolor(s))+
        '<span class="cls-slot-name">'+escapeHtml(m.players[s].name)+(s===mySeat?' (toi)':'')+'</span><span class="cham-vote-count">'+(m.scores[s]||0)+' pts</span></div>';
    });
    $('bmbFinalList').innerHTML=html;
    $('bmbReplayBtn').style.display = netRole==='host' ? 'inline-block' : 'none';
    $('bmbOverWait').style.display = netRole==='host' ? 'none' : 'inline-block';
    $('bmbRoundBadge').style.display='none';
    sfxReveal(winners.indexOf(mySeat)!==-1 ? 100 : 50);
    if(CG.account) CG.account.recordRanked('bombe', m.scores, order, mySeat);
    if(CG.achieve && winners.indexOf(mySeat)!==-1 && order.length>=2) CG.achieve('bmb_win');
    ui.goto('over');
  }

  CG.bombe={
    reset:function(){ if(netRole) cleanup(); closeModal('bmbDisconnectModal'); ui.goto('online'); },
    enterJoinFlow:function(code){ ui.goto('online'); $('bmbJoinCode').value=CG.cleanRoomCode(decodeURIComponent(code)); },
    load:loadDict
  };
  CG.lobbyChat(net, $('bmbPlayerList'), 'bmbName');
  /* exposé pour les tests */
  CG.bombe._norm=norm;
  CG.bombe._check=function(text, syl, used){ return check(text, syl, used||{}); };
  CG.bombe._state=function(){ return netRole==='host' ? bs : null; };
  CG.bombe._syl=[SYL2, SYL3];
  CG.bombe._find=function(syl, used){ if(!DICT) return null; for(var w of DICT){ if(w.length<9 && w.indexOf(syl)!==-1 && !(used||{})[w]) return w; } return null; };
})();
