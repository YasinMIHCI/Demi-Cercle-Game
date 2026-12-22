/* CRAZY GAMES — hub : routeur par hash (#hub, #demicercle, #cameleon, #imposteur, #bots, #loup, #garou, #classement, #quiaecrit, #crousprison),
   modale d'infos et bouton son. Chargé en dernier. */
(function(){
  'use strict';
  var CG=window.CG, $=CG.$;

  function showView(name){
    var views=document.querySelectorAll('.view');
    for(var i=0;i<views.length;i++){ views[i].classList.remove('active'); }
    $('view-'+name).classList.add('active');
    window.scrollTo({top:0,behavior:'auto'});
    /* titre de l'onglet / de l'app dans le sélecteur d'apps : le jeu en cours */
    var label=name!=='hub' && CG.gameLabel ? CG.gameLabel(name) : '';
    document.title = label ? label+' — CRAZY GAMES' : 'CRAZY GAMES';
    if(name==='hub') paintRejoin();
  }

  function parseHash(){
    var raw = location.hash.replace(/^#/,'');
    var route, query={};
    var qIdx = raw.indexOf('?');
    if(qIdx>=0){
      route = raw.substring(0,qIdx);
      raw.substring(qIdx+1).split('&').forEach(function(pair){
        if(!pair) return;
        var kv = pair.split('=');
        query[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1]||'');
      });
    } else {
      route = raw;
    }
    return {route: route||'hub', query: query};
  }

  /* musique de fond selon l'écran (js/audio.js) */
  var MUSIC={hub:'lounge', bots:'riot', demicercle:'heist', cameleon:'heist', imposteur:'heist', loup:'heist', garou:'heist', classement:'heist', quiaecrit:'heist', crousprison:'riot', soiree:'heist', emoji:'heist', enchere:'heist', chaine:'riot', esprits:'heist', fauxmot:'heist', bac:'heist', bombe:'riot', dernier:'heist'};
  /* quitte proprement les salles en cours ; un jeu qui n'a pas pu se charger ne doit pas bloquer les autres */
  function resetGames(){
    ['demicercle','cameleon','imposteur','bots','loup','garou','classement','quiaecrit','crousprison','emoji','enchere','chaine','esprits','fauxmot','bac','bombe','dernier'].forEach(function(k){
      try{ if(CG[k]) CG[k].reset(); }catch(e){}
    });
  }
  function router(isInitial){
    var r = parseHash();
    /* jeu pas encore chargé : on affiche son écran tout de suite, on charge son script, puis on reprend */
    if(CG.GAME_FILES[r.route] && !CG.gameReady(r.route)){
      showView(r.route);
      if(window.CGAudio) CGAudio.play(MUSIC[r.route]||'lounge');
      CG.loadGame(r.route).then(function(){
        if(parseHash().route===r.route) router(isInitial);
      }, function(){
        if(parseHash().route!==r.route) return;
        alert('Impossible de charger ce jeu : vérifie ta connexion internet, puis réessaie.');
        location.hash='hub';
      });
      return;
    }
    if(window.CGAudio) CGAudio.play(MUSIC[r.route]||'lounge');
    if(r.route==='soiree'){
      /* retour à la soirée : on ferme la salle du jeu de la manche précédente */
      resetGames();
      showView('soiree');
      if(isInitial && r.query.room) CG.party.enterJoinFlow(r.query.room);
    } else if(r.route==='demicercle'){
      showView('demicercle');
      if(isInitial && r.query.room) CG.demicercle.enterJoinFlow(r.query.room);
    } else if(r.route==='cameleon'){
      showView('cameleon');
      if(isInitial && r.query.room) CG.cameleon.enterJoinFlow(r.query.room);
    } else if(r.route==='crousprison'){
      showView('crousprison');
      if(isInitial && r.query.room) CG.crousprison.enterJoinFlow(r.query.room);
    } else if(r.route==='quiaecrit'){
      showView('quiaecrit');
      if(isInitial && r.query.room) CG.quiaecrit.enterJoinFlow(r.query.room);
    } else if(r.route==='classement'){
      showView('classement');
      if(isInitial && r.query.room) CG.classement.enterJoinFlow(r.query.room);
    } else if(r.route==='garou'){
      showView('garou');
      if(isInitial && r.query.room) CG.garou.enterJoinFlow(r.query.room);
    } else if(r.route==='loup'){
      showView('loup');
      if(isInitial && r.query.room) CG.loup.enterJoinFlow(r.query.room);
    } else if(r.route==='bots'){
      showView('bots');
      if(isInitial && r.query.room) CG.bots.enterJoinFlow(r.query.room);
    } else if(r.route==='emoji'){
      showView('emoji');
      if(isInitial && r.query.room) CG.emoji.enterJoinFlow(r.query.room);
    } else if(r.route==='enchere'){
      showView('enchere');
      if(isInitial && r.query.room) CG.enchere.enterJoinFlow(r.query.room);
    } else if(r.route==='chaine'){
      showView('chaine');
      if(isInitial && r.query.room) CG.chaine.enterJoinFlow(r.query.room);
    } else if(r.route==='esprits'){
      showView('esprits');
      if(isInitial && r.query.room) CG.esprits.enterJoinFlow(r.query.room);
    } else if(r.route==='dernier'){
      showView('dernier');
      if(isInitial && r.query.room) CG.dernier.enterJoinFlow(r.query.room);
    } else if(r.route==='bombe'){
      showView('bombe');
      try{ CG.bombe.load(); }catch(e){}
      if(isInitial && r.query.room) CG.bombe.enterJoinFlow(r.query.room);
    } else if(r.route==='bac'){
      showView('bac');
      if(isInitial && r.query.room) CG.bac.enterJoinFlow(r.query.room);
    } else if(r.route==='fauxmot'){
      showView('fauxmot');
      if(isInitial && r.query.room) CG.fauxmot.enterJoinFlow(r.query.room);
    } else if(r.route==='imposteur'){
      showView('imposteur');
      if(isInitial && r.query.room) CG.imposteur.enterJoinFlow(r.query.room);
    } else {
      /* retour au hub : on quitte proprement les salles en cours */
      /* un jeu qui n'a pas pu se charger ne doit pas bloquer les autres */
      resetGames();
      try{ if(CG.party) CG.party.reset(); }catch(e){}
      showView('hub');
    }
  }
  /* Bouton retour du téléphone (ou du navigateur) en pleine salle : comme
     « Retour au hub », on demande avant de quitter. On remet le jeu dans
     l'historique (sans rien recharger) pour que la partie continue. */
  var lastHash=location.hash, leaveUntil=0;
  CG.allowLeave=function(){ leaveUntil=Date.now()+2000; };
  function routeOf(h){ return (String(h||'').replace(/^#/,'').split('?')[0])||'hub'; }
  function inRoom(route){
    var v=$('view-'+route), st=v && v.querySelector('.net-status');
    return !!(st && st.classList.contains('connected'));
  }
  window.addEventListener('hashchange', function(){
    var prev=routeOf(lastHash);
    if(parseHash().route==='hub' && prev!=='hub' && Date.now()>leaveUntil && inRoom(prev)){
      try{ history.pushState(null, '', lastHash || '#'+prev); }catch(e){ location.hash=lastHash; return; }
      CG.confirm(CG.leaveQuestion($('view-'+prev)), function(){
        CG.allowLeave(); location.hash='hub';
      });
      return;
    }
    lastHash=location.hash;
    router(false);
  });

  /* Lien ou QR code d'invitation : on entre directement dans la salle ; une petite
     fenêtre demande le pseudo s'il n'est pas encore connu (js/join.js). */
  function autoJoin(route, code){ if(code) CG.joinRoom(route, code, {from:'link'}); }

  function goHome(){ location.hash='hub'; }

  /* ----- « Revenir dans la salle » : la dernière salle rejointe, en un geste ----- */
  function paintRejoin(){
    var box=$('hubRejoin'); if(!box) return;
    var r=CG.lastRoom && CG.lastRoom();
    box.hidden=!r;
    if(!r) return;
    var btn=$('hubRejoinBtn'), label=CG.gameLabel(r.route);
    btn.innerHTML='<span>↩ Revenir dans '+CG.escapeHtml(CG.gameIcon(r.route))+' <b>'+CG.escapeHtml(r.code)+'</b></span>';
    btn.title=label+' — salle '+r.code;
    btn.setAttribute('aria-label', 'Revenir dans la salle '+r.code+' ('+label+')');
  }
  $('hubRejoinBtn').addEventListener('click',function(){
    var r=CG.lastRoom(); if(!r){ paintRejoin(); return; }
    CG.sfxToggle();
    CG.joinRoom(r.route, r.code, {from:'hub'});
  });
  $('hubRejoinForget').addEventListener('click',function(){ CG.sfxToggle(); CG.forgetLastRoom(); paintRejoin(); try{ $('hubJoinCode').focus(); }catch(e){} });
  $('hubReturnBtn').addEventListener('click',function(){ CG.sfxToggle(); goHome(); });
  $('playDemicercleBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='demicercle'; });
  $('playSoireeBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='soiree'; });
  $('playCrousprisonBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='crousprison'; });
  $('playQuiaecritBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='quiaecrit'; });
  $('playClassementBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='classement'; });
  $('playGarouBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='garou'; });
  $('playLoupBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='loup'; });
  $('playBotsBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='bots'; });
  $('playEmojiBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='emoji'; });
  $('playEnchereBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='enchere'; });
  $('playChaineBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='chaine'; });
  $('playEspritsBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='esprits'; });
  $('playDernierBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='dernier'; });
  $('playBombeBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='bombe'; });
  $('playBacBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='bac'; });
  $('playFauxmotBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='fauxmot'; });
  $('playImposteurBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='imposteur'; });
  $('playCameleonBtn').addEventListener('click',function(){ CG.sfxToggle(); location.hash='cameleon'; });

  /* ----- hub : fenêtre d'infos ----- */
  CG.wireModal('hubInfoModal', 'hubInfoBtn');

  /* ----- son et musique : rangés dans les Réglages, + un bouton 🎵 dans chaque jeu ----- */
  function musicPlaying(){ return !!(window.CGAudio && CGAudio.isMusicOn() && !CG.isMuted()); }
  var musicBtns=[];
  function refreshSoundToggles(){
    $('setSoundOn').checked = !CG.isMuted();
    $('setMusicOn').checked = !!(window.CGAudio && CGAudio.isMusicOn());
    var on=musicPlaying();
    musicBtns.forEach(function(b){
      b.textContent = on ? '🎵' : '🔇';
      b.setAttribute('aria-pressed', on?'true':'false');
      b.setAttribute('aria-label', on ? 'Musique du jeu : activée (toucher pour la couper)' : 'Musique du jeu : coupée (toucher pour la remettre)');
      b.title = on ? 'Couper la musique du jeu' : 'Remettre la musique du jeu';
      b.classList.toggle('off', !on);
    });
  }
  $('setSoundOn').addEventListener('change',function(){
    CG.setMuted(!this.checked);
    if(this.checked) CG.sfxToggle();
    refreshSoundToggles();
  });
  $('setMusicOn').addEventListener('change',function(){
    if(window.CGAudio) CGAudio.setMusicOn(this.checked);
    CG.sfxToggle();
    refreshSoundToggles();
  });
  /* barre commune à tous les jeux : retour, nom du jeu, état de la connexion, règles, musique.
     Les règles et l'état restent ainsi à portée de main pendant toute la partie. */
  Array.prototype.forEach.call(document.querySelectorAll('.view'), function(v){
    var bar=v.querySelector('.hub-return-bar'); if(!bar) return;
    var logo=v.querySelector('.topbar .logo span'), st=v.querySelector('.topbar .net-status'), rules=v.querySelector('button[id$="ulesBtn"]');
    var back=bar.querySelector('.btn');
    back.innerHTML='<span>🏠 Hub</span>'; back.setAttribute('aria-label','Retour au Hub'); back.title='Retour au Hub';
    var t=document.createElement('div'); t.className='bar-title'; t.innerHTML=logo ? logo.innerHTML : '';
    bar.appendChild(t);
    if(st){ st.setAttribute('role','status'); bar.appendChild(st); }
    if(rules){
      var r=document.createElement('button'); r.type='button'; r.className='hub-music-btn bar-rules'; r.textContent='📖';
      r.setAttribute('aria-label','Règles du jeu'); r.title='Règles du jeu';
      r.addEventListener('click', function(){ rules.click(); });
      bar.appendChild(r);
    }
    v.classList.add('has-bar');
    /* écran d'accueil du jeu (choisir, créer ou rejoindre) : le nom y est déjà en grand */
    var first=v.querySelector('section'); if(first) first.classList.add('home-screen');
    var join=v.querySelector('[id$="oinRoomBtn"]'), create=v.querySelector('[id$="reateRoomBtn"]');
    var pj=join && join.closest('.panel'), pc=create && create.closest('.panel');
    if(pj && pc && pj!==pc && pj.parentNode===pc.parentNode){
      pj.parentNode.classList.add('home-grid'); pj.classList.add('half'); pc.classList.add('half');
    }
  });
  /* « ◀ Retour », « ◀ Quitter la salle » : de vrais boutons, au clavier aussi */
  Array.prototype.forEach.call(document.querySelectorAll('.back-link'), function(l){
    l.setAttribute('role','button'); l.tabIndex=0;
    l.addEventListener('keydown', function(e){ if(e.key==='Enter' || e.key===' '){ e.preventDefault(); l.click(); } });
  });
  /* ta propre musique en fond (Spotify…) : un toucher pour couper celle du jeu, sans passer par le hub */
  Array.prototype.forEach.call(document.querySelectorAll('.hub-return-bar'), function(bar){
    var b=document.createElement('button');
    b.type='button'; b.className='hub-music-btn';
    b.addEventListener('click',function(){
      if(!window.CGAudio) return;
      if(musicPlaying()) CGAudio.setMusicOn(false);
      else { if(CG.isMuted()) CG.setMuted(false); CGAudio.setMusicOn(true); }
      CG.sfxToggle();
      refreshSoundToggles();
    });
    bar.appendChild(b);
    musicBtns.push(b);
  });
  $('settingsBtn').addEventListener('click', refreshSoundToggles);

  /* ----- test de connexion : explique pourquoi on n'arrive pas à se rejoindre ----- */
  var testing=false;
  $('netTestBtn').addEventListener('click', function(){
    if(testing || !CG.netTest) return;
    testing=true; CG.sfxToggle();
    var btn=this, list=$('netTestList'), verdict=$('netTestVerdict');
    btn.disabled=true; list.hidden=false; verdict.hidden=true;
    list.innerHTML='<li>⏳ Test en cours (10 s max)…</li>';
    if(typeof window.Peer!=='function'){
      list.innerHTML='<li>❌ Le module en ligne ne s’est pas chargé.</li>';
      verdict.textContent='Recharge la page avec internet.'; verdict.hidden=false;
      testing=false; btn.disabled=false; return;
    }
    CG.netTest(function(r){
      function li(ok, text){ return '<li><span aria-hidden="true">'+(ok?'✅':'❌')+'</span><span>'+text+'</span></li>'; }
      list.innerHTML=
        li(r.server, 'Serveur de mise en relation')+
        li(r.direct, 'Connexion directe entre téléphones')+
        li(r.relay, 'Relais WebRTC'+(r.own?' (perso)':' (public)'))+
        li(r.backup, 'Relais Supabase (passe partout : 4G, fac, partage de co)');
      var v;
      if(!navigator.onLine) v='Pas d’internet : active le wifi ou les données mobiles.';
      else if(r.backup && !(r.server && (r.direct || r.relay))) v='Tu peux jouer : la connexion directe ne passe pas sur ce réseau, le jeu passera tout seul par le relais Supabase.';
      else if(!r.server && !r.backup) v='Le serveur de mise en relation ne répond pas : réseau qui bloque (wifi d’école, d’entreprise…), bloqueur de pubs ou bouclier Brave. Essaie en 4G, ou désactive le bloqueur pour ce site.';
      else if(r.direct && r.relay) v='Tout est bon : tu peux jouer en ligne.';
      else if(r.relay) v='Ça passera par le relais : tu peux jouer, avec parfois un peu plus de latence.';
      else if(r.direct) v= r.backup ? 'Tu peux jouer : si la connexion directe ne passe pas avec un joueur, le jeu passera par le relais Supabase.'
        : 'Ça marchera avec la plupart des joueurs, mais pas avec ceux dont le réseau est très fermé (relais injoignable).';
      else v='Ton réseau bloque les connexions entre téléphones. Essaie un autre réseau (4G ↔ wifi).';
      verdict.textContent=v; verdict.hidden=false;
      testing=false; btn.disabled=false;
    });
  });

  /* ----- jeux favoris : une étoile sur chaque carte, les favoris passent en tête ----- */
  var FAV_KEY='crazygames_favs', favs=[];
  try{ favs=JSON.parse(localStorage.getItem(FAV_KEY)||'[]')||[]; }catch(e){ favs=[]; }
  function cardKey(c){ var b=c.querySelector('.btn'); return b ? b.id : ''; }
  function isFav(c){ return favs.indexOf(cardKey(c))!==-1; }
  function paintFav(c){
    var on=isFav(c), star=c.querySelector('.fav-btn'), name=c.querySelector('h3').textContent;
    c.classList.toggle('fav', on);
    star.textContent = on ? '★' : '☆';
    star.setAttribute('aria-pressed', on?'true':'false');
    star.setAttribute('aria-label', (on?'Retirer des favoris : ':'Ajouter aux favoris : ')+name);
    star.title = on ? 'Retirer des favoris' : 'Ajouter aux favoris';
  }
  Array.prototype.forEach.call(document.querySelectorAll('#gameGrid .game-card'), function(c){
    var star=document.createElement('button');
    star.type='button'; star.className='fav-btn';
    star.addEventListener('click',function(e){
      e.stopPropagation();
      var k=cardKey(c), i=favs.indexOf(k);
      if(i===-1) favs.push(k); else favs.splice(i,1);
      try{ localStorage.setItem(FAV_KEY, JSON.stringify(favs)); }catch(err){}
      CG.sfxToggle();
      paintFav(c);
      applyFilter(currentFilter);
    });
    c.appendChild(star);
    paintFav(c);
  });

  /* ----- « On est combien ? » : met en avant les jeux jouables à ce nombre ----- */
  var FILTER_KEY='crazygames_hub_players';
  var cards=Array.prototype.slice.call(document.querySelectorAll('#gameGrid .game-card'));
  var currentFilter=0;
  function applyFilter(n){
    currentFilter=n;
    var chips=document.querySelectorAll('#hubFilter .hub-chip'), ok=0;
    for(var i=0;i<chips.length;i++){
      var on=+chips[i].getAttribute('data-n')===n;
      chips[i].classList.toggle('active', on);
      chips[i].setAttribute('aria-pressed', on?'true':'false');
    }
    cards.forEach(function(c, idx){
      var fits = !n || (n>=+c.getAttribute('data-min') && n<=+c.getAttribute('data-max'));
      if(fits) ok++;
      c.classList.toggle('dim', !fits);
      /* les jeux jouables passent devant, sans changer leur ordre entre eux */
      c.style.order = (fits ? 0 : 200) + (isFav(c) ? 0 : 100) + idx;
    });
    $('hubFilterNote').textContent = n ? (ok+' jeu'+(ok>1?'x':'')+' pour '+n+' joueur'+(n>1?'s':'')+(n===1?' (solo)':'')) : '';
    try{ localStorage.setItem(FILTER_KEY, String(n)); }catch(e){}
  }
  $('hubFilter').addEventListener('click',function(e){
    var b=e.target.closest ? e.target.closest('.hub-chip') : null;
    if(!b) return;
    CG.sfxToggle();
    applyFilter(+b.getAttribute('data-n'));
  });
  (function(){ var n=0; try{ n=+(localStorage.getItem(FILTER_KEY)||0); }catch(e){} applyFilter(n>=1 && n<=10 ? n : 0); })();

  /* ----- « Rejoindre une partie » : un code suffit, on cherche le jeu tout seul -----
     La fenêtre de js/join.js cherche la salle, demande le pseudo s'il manque (pendant
     la recherche) et entre directement dans la salle. Un lien d'invitation collé
     dans le champ marche aussi : le jeu y est écrit, pas besoin de le chercher. */
  var HUB_MSG="Tape le code de l'hôte (ou colle son lien) : on trouve tout seul à quel jeu il joue.";
  function hubJoinMsg(t, err){ var m=$('hubJoinMsg'); m.textContent=t; m.classList.toggle('error', !!err); }
  function parseInvite(text){
    var m=/#([a-z]+)\?(?:[^#]*&)?room=([^&#\s]+)/i.exec(String(text||''));
    if(!m) return null;
    var code=''; try{ code=CG.cleanRoomCode(decodeURIComponent(m[2])); }catch(e){ code=CG.cleanRoomCode(m[2]); }
    return code ? {route:m[1].toLowerCase(), code:code} : null;
  }
  var hubInvite=null;
  $('hubJoinCode').addEventListener('input',function(){
    var inv=parseInvite(this.value);
    if(inv && CG.ROOM_PREFIXES && CG.ROOM_PREFIXES[inv.route]){ hubInvite=inv; this.value=inv.code; }
    else if(hubInvite && CG.cleanRoomCode(this.value)!==hubInvite.code) hubInvite=null;
    if($('hubJoinMsg').classList.contains('error')) hubJoinMsg(HUB_MSG);
  });
  $('hubJoinBtn').addEventListener('click',function(){
    var inp=$('hubJoinCode'), code=CG.cleanRoomCode(inp.value);
    if(code.length<3){ CG.shake(inp); hubJoinMsg('Tape le code de la salle (3 caractères minimum).', true); try{ inp.focus(); }catch(e){} return; }
    inp.value=code; CG.sfxToggle();
    hubJoinMsg(HUB_MSG);
    var route=hubInvite && hubInvite.code===code ? hubInvite.route : null;
    try{ inp.blur(); }catch(e){}
    CG.joinRoom(route, code, {from:'hub'});
  });

  /* toute la carte est cliquable (le bouton ▶ JOUER reste la cible au clavier) */
  cards.forEach(function(c){
    var btn=c.querySelector('.btn');
    c.addEventListener('click',function(e){ if(btn && !(e.target.closest && e.target.closest('.btn, .fav-btn'))) btn.click(); });
  });

  /* ----- réglages : volumes, vibrations, revoir l'intro ----- */
  CG.wireModal('settingsModal', 'settingsBtn');
  var AU=window.CGAudio;
  ['music','sfx'].forEach(function(k){
    var el=$(k==='music'?'setMusicVol':'setSfxVol');
    el.value=Math.round((AU && AU.getVolume ? AU.getVolume(k) : 1)*100);
    el.addEventListener('input',function(){ if(AU && AU.setVolume) AU.setVolume(k, el.value/100); });
    if(k==='sfx') el.addEventListener('change', CG.sfxValidate);
  });
  $('setVibrate').checked=CG.vibrateOn();
  if(!navigator.vibrate){ $('setVibrate').disabled=true; $('setVibrateNote').hidden=false; }
  $('setVibrate').addEventListener('change',function(){ CG.setVibrate(this.checked); CG.buzz(60); });
  $('replayIntroBtn').addEventListener('click',function(){ location.href=location.pathname+'?intro=1'; });

  refreshSoundToggles();
  router(true);
  (function(){ var r=parseHash(); if(r.query.room) autoJoin(r.route, r.query.room); })();
})();
