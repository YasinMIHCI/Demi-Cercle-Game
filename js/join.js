/* CRAZY GAMES — « Rejoindre » en un seul geste.
   Code tapé dans le hub, lien ou QR code d'invitation, invitation d'un ami, bouton
   « Rejoindre » d'un jeu : une petite fenêtre demande le pseudo s'il n'est pas
   encore connu, puis on entre directement dans la salle, sans repasser par l'écran
   Créer / Rejoindre du jeu. La fenêtre suit la connexion et explique un échec
   (Réessayer / Fermer). Le pseudo est aussi demandé avant de créer une salle.
   API : CG.joinRoom(route, code, {from:'hub'|'link'|'invite'|'page'}), CG.askName(route, suite). */
(function(){
  'use strict';
  var CG=window.CG, $=CG.$;

  /* route -> préfixe des champs du jeu (#<p>Name, #<p>JoinCode, #<p>JoinRoomBtn, #<p>CreateRoomBtn),
     objet CG du jeu, nom affiché, icône, préfixe des salles en ligne (net.js) */
  var GAMES={
    soiree:     {p:'party', obj:'party',      label:'Soirée All in',          icon:'🎉', room:'cgparty-'},
    demicercle: {p:'',      obj:'demicercle', label:'Le Demi-Cercle',         icon:'🌗', room:'cgdemicercle-'},
    cameleon:   {p:'cham',  obj:'cameleon',   label:'Le Caméléon',            icon:'🦎', room:'cgcameleon-'},
    imposteur:  {p:'imp',   obj:'imposteur',  label:"L'Imposteur",            icon:'🕵️', room:'cgimposteur-'},
    emoji:      {p:'emo',   obj:'emoji',      label:'Emoji Quiz',             icon:'🤔', room:'cgemoji-'},
    enchere:    {p:'adj',   obj:'enchere',    label:'Adjugé, vendu !',        icon:'🔨', room:'cgenchere-'},
    chaine:     {p:'chn',   obj:'chaine',     label:'Chaîne de mots',         icon:'🔗', room:'cgchaine-'},
    esprits:    {p:'esp',   obj:'esprits',    label:'Les Esprits connectés',  icon:'🧠', room:'cgesprits-'},
    fauxmot:    {p:'fxm',   obj:'fauxmot',    label:'Le Faux Mot',            icon:'📖', room:'cgfauxmot-'},
    bac:        {p:'lbac',  obj:'bac',        label:'LeBac',                  icon:'📝', room:'cgbac-'},
    bombe:      {p:'bmb',   obj:'bombe',      label:'La Bombe',               icon:'💣', room:'cgbombe-'},
    dernier:    {p:'ddb',   obj:'dernier',    label:'Dernier debout',         icon:'🧍', room:'cgdernier-'},
    bots:       {p:'bots',  obj:'bots',       label:'Battle Bots',            icon:'🤖', room:'cgbots-'},
    loup:       {p:'loup',  obj:'loup',       label:'Le Loup des mots',       icon:'🐺', room:'cgloup-'},
    garou:      {p:'garou', obj:'garou',      label:'Les Loups-Garous',       icon:'🌕', room:'cggarou-'},
    classement: {p:'cls',   obj:'classement', label:'Le Classement',          icon:'🏆', room:'cgclassement-'},
    quiaecrit:  {p:'qae',   obj:'quiaecrit',  label:'Qui a écrit ça ?',       icon:'🎭', room:'cgquiaecrit-'},
    crousprison:{p:'cop',   obj:'crousprison',label:'Crous ou Prison ?',      icon:'🛏️', room:'cgcrousprison-'}
  };
  /* le Demi-Cercle, plus ancien, n'a pas de préfixe : ses champs ont leurs propres noms */
  function ids(route){
    var g=GAMES[route];
    if(!g.p) return {name:'onlineName', code:'joinCodeInput', join:'joinRoomBtn', create:'createRoomBtn'};
    return {name:g.p+'Name', code:g.p+'JoinCode', join:g.p+'JoinRoomBtn', create:g.p+'CreateRoomBtn'};
  }
  var PREFIXES={}, BUTTONS={};
  Object.keys(GAMES).forEach(function(r){
    var i=ids(r);
    PREFIXES[r]=GAMES[r].room;
    BUTTONS[i.join]={route:r, kind:'join'};
    BUTTONS[i.create]={route:r, kind:'create'};
  });
  CG.ROOM_PREFIXES=PREFIXES;
  CG.gameLabel=function(route){ return GAMES[route] ? GAMES[route].label : ''; };
  CG.gameIcon=function(route){ return GAMES[route] ? GAMES[route].icon : ''; };

  /* ---------- dernière salle rejointe : le hub propose d'y revenir (quelques heures) ---------- */
  var LAST_KEY='cg_last_room', LAST_TTL=3*3600*1000;
  CG.lastRoom=function(){
    var r=null; try{ r=JSON.parse(localStorage.getItem(LAST_KEY)||'null'); }catch(e){}
    if(!r || !GAMES[r.route] || !r.code || !(Date.now()-r.t<LAST_TTL)) return null;
    return r;
  };
  CG.forgetLastRoom=function(code){
    var r=CG.lastRoom();
    if(!code || (r && r.code===code)){ try{ localStorage.removeItem(LAST_KEY); }catch(e){} }
  };
  function rememberRoom(route, code){
    try{ localStorage.setItem(LAST_KEY, JSON.stringify({route:route, code:code, t:Date.now()})); }catch(e){}
  }

  /* ---------- pseudo ---------- */
  function savedName(route){
    var el=route && $(ids(route).name), v=el ? el.value.trim() : '';
    if(v) return v;
    if(CG.preferredName){ v=(CG.preferredName()||'').trim(); if(v) return v; }
    try{ return (localStorage.getItem('cg_name')||'').trim(); }catch(e){ return ''; }
  }
  function useName(route, name){
    if(CG.rememberName) CG.rememberName(name);
    else { try{ localStorage.setItem('cg_name', name); }catch(e){} }
    var el=$(ids(route).name); if(el) el.value=name;
  }

  /* ---------- la fenêtre ---------- */
  var sheet=$('joinSheet'), form=$('joinSheetForm'), nameIn=$('joinSheetName');
  var S=null, seq=0, lastFocus=null, observer=null, watchTimer=null;
  /* clics simulés par le site lui-même (nous, la Soirée…) : on les laisse passer */
  var passThrough=false, enterKey=false;

  function currentRoute(){ var h=location.hash.replace(/^#/,''); return h.split('?')[0]||'hub'; }
  function stale(id){ return !S || S.id!==id; }

  function render(){
    if(!S) return;
    var g=S.route ? GAMES[S.route] : null, ph=S.phase;
    $('joinSheetIcon').textContent = g ? g.icon : '🚪';
    $('joinSheetTitle').textContent = g ? g.label : 'REJOINDRE UNE PARTIE';
    $('joinSheetCode').textContent = S.mode==='create' ? 'Nouvelle salle' : 'Salle '+S.code;
    $('joinSheetLead').textContent = S.mode==='create'
      ? 'Avant de créer la salle : comment les autres vont t’appeler ?'
      : 'Choisis le nom que les autres verront dans la salle.';
    $('joinSheetLead').hidden = ph!=='name';
    form.hidden = ph!=='name';
    $('joinSheetGoLabel').textContent = S.mode==='create' ? '✔ Créer la salle' : '▶ Entrer dans la salle';

    var st=$('joinSheetStatus'), wait=$('joinSheetWait'), acts=$('joinSheetActions');
    var busy = ph==='search' || ph==='connect';
    wait.hidden = !busy;
    acts.hidden = ph!=='error';
    st.classList.toggle('error', ph==='error');
    if(ph==='name') st.textContent = S.searching ? '🔎 Recherche de la salle…' : (S.found ? '✅ Salle trouvée' : '');
    else if(ph==='search') st.textContent='🔎 Recherche de la salle…';
    else if(ph==='connect') st.textContent='Connexion'+(S.name ? ' en tant que « '+S.name+' »' : '')+'…';
    else if(ph==='error') st.textContent='❌ '+S.error;
    $('joinSheetDetail').textContent = ph==='connect' ? (S.detail||'') : (ph==='error' ? (S.hint||'') : '');
    $('joinSheetDetail').hidden = !$('joinSheetDetail').textContent;
  }
  function openSheet(){
    if(!sheet.classList.contains('open')){
      lastFocus=document.activeElement;
      CG.openModal('joinSheet');
    }
    render();
  }
  function hideSheet(){
    CG.closeModal('joinSheet');
    stopWatch();
    if(lastFocus && lastFocus.focus && document.contains(lastFocus) && lastFocus.offsetParent!==null){ try{ lastFocus.focus({preventScroll:true}); }catch(e){} }
    lastFocus=null;
  }
  /* tout de suite (dans le geste du joueur, pour que l'iPhone ouvre le clavier), puis encore une fois */
  function focusName(){
    function f(){ if(S && S.phase==='name' && document.activeElement!==nameIn){ try{ nameIn.focus(); nameIn.select(); }catch(e){} } }
    f(); setTimeout(f, 80);
  }

  /* ---------- étapes ---------- */
  function joinRoom(route, code, opts){
    opts=opts||{};
    code=CG.cleanRoomCode(decodeURIComponent(String(code||'')));
    if(!GAMES[route]) route=null;
    if(!code) return;
    /* même salle déjà en cours de connexion (double clic, Entrée + clic) : rien à refaire */
    if(S && S.mode==='join' && S.code===code && (S.route===route || !route) && S.phase!=='error') return;
    if(S) abandon();
    S={id:++seq, mode:'join', code:code, route:route, from:opts.from||'hub', name:savedName(route), phase:'', searching:false, navigated:false};
    nameIn.value=S.name;
    openSheet();
    if(!S.route) search();
    if(S.name) proceed(); else askStep();
  }
  function askStep(){ S.phase='name'; render(); focusName(); }
  function proceed(){
    if(!S.name){ askStep(); return; }
    if(!S.route){ S.phase='search'; render(); return; }   /* la recherche appellera proceed() */
    connect();
  }
  function search(){
    var id=S.id;
    S.searching=true; S.found=false;
    if(S.phase==='error') S.phase='search';
    render();
    CG.findRoom(S.code, PREFIXES, function(route, err){
      if(stale(id)) return;
      S.searching=false;
      if(!route){
        if(navigator.onLine!==false) CG.forgetLastRoom(S.code);
        if(navigator.onLine===false) fail('Pas d’internet.', 'search', 'Active le wifi ou les données mobiles, puis réessaie.');
        else fail('Aucune salle trouvée avec ce code.', 'search', 'Vérifie le code auprès de l’hôte (et qu’il a bien créé la salle).');
        return;
      }
      S.route=route; S.found=true;
      if(S.phase==='name'){ var v=savedName(route); if(v && !nameIn.value.trim()) nameIn.value=v; render(); }
      else proceed();
    });
  }
  function connect(){
    var id=S.id, route=S.route, code=S.code, g=GAMES[route], f=ids(route);
    S.phase='connect'; S.detail=''; render();
    if(currentRoute()!==route){ S.navigated=true; location.hash=route+'?room='+code; }
    CG.loadGame(route).then(function(){ setTimeout(function(){
      if(stale(id)) return;
      var api=CG[g.obj];
      if(api && api.enterJoinFlow) api.enterJoinFlow(code);
      var nameEl=$(f.name), btn=$(f.join);
      if(nameEl) nameEl.value=S.name;
      watch(route);
      passThrough=true;
      try{ if(btn) btn.click(); } finally { passThrough=false; }
      /* le jeu n'a pas lancé la connexion (ne devrait pas arriver) : on ne reste pas bloqué */
      var st=document.querySelector('#view-'+route+' .net-status');
      if(!stale(id) && S.phase==='connect' && st && st.classList.contains('offline')) fail('Connexion impossible.', 'connect', '');
    }, 0); }, function(){
      if(stale(id)) return;
      fail('Impossible de charger ce jeu.', 'connect', 'Vérifie ta connexion internet, puis réessaie.');
    });
  }
  /* on suit le voyant réseau du jeu (#…NetStatus) : connecté = on est dans la salle */
  function watch(route){
    stopWatch();
    var id=S.id, el=document.querySelector('#view-'+route+' .net-status');
    if(!el){ done(); return; }
    var label=el.querySelector('.net-label');
    function check(){
      if(stale(id) || S.phase!=='connect') return;
      var text=label ? label.textContent.trim() : '';
      if(el.classList.contains('connected')) done();
      else if(el.classList.contains('error')){
        if(/INTROUVABLE/.test(text)) CG.forgetLastRoom(S.code);
        fail(errorText(text), 'connect', errorHint(text));
      }
      else if(el.classList.contains('connecting')){ S.detail=text; render(); }
    }
    observer=new MutationObserver(check);
    observer.observe(el, {attributes:true, attributeFilter:['class'], childList:true, subtree:true, characterData:true});
    watchTimer=setTimeout(function(){
      if(stale(id) || S.phase!=='connect') return;
      fail('La salle ne répond pas.', 'connect', 'L’hôte a peut-être quitté l’app : demande-lui de revenir, puis réessaie.');
    }, 60000);
  }
  function stopWatch(){
    if(observer){ observer.disconnect(); observer=null; }
    clearTimeout(watchTimer); watchTimer=null;
  }
  function errorText(t){
    if(!t) return 'Connexion impossible.';
    t=t.replace(/\s*\([^)]*code\)\s*$/i,'');          /* « (vérifie le code) » : redit juste en dessous */
    return t.charAt(0)+t.slice(1).toLowerCase().replace(/\.\.\.$/,'…');
  }
  function errorHint(t){
    if(/INTROUVABLE/.test(t)) return 'Vérifie le code auprès de l’hôte (et qu’il a bien créé la salle).';
    if(/COMPL|COURS|EXCLU/.test(t)) return '';
    return 'Si ça ne passe toujours pas : ⚙️ Réglages → « Tester ma connexion ».';
  }
  function done(){
    var from=S.from;
    rememberRoom(S.route, S.code);
    S=null;
    hideSheet();
    CG.buzz(40);
    if(from==='hub'){ var inp=$('hubJoinCode'); if(inp) inp.value=''; }
  }
  function fail(msg, kind, hint){
    stopWatch();
    S.phase='error'; S.error=msg; S.hint=hint||''; S.failKind=kind;
    render();
    CG.buzz([40,40,40]);
    try{ $('joinSheetRetry').focus(); }catch(e){}
  }
  function retry(){
    if(!S) return;
    CG.sfxToggle();
    if(S.failKind==='search' || !S.route){ S.route=null; search(); proceed(); }
    else connect();
  }
  /* Fermer : on annule la tentative. Venu du hub, on y retourne (code toujours tapé) ;
     sinon on reste sur l'écran du jeu, code de la salle prérempli. */
  function abandon(){
    if(!S) return;
    var s=S; S=null;
    stopWatch();
    if(s.mode!=='join' || !s.route || (s.phase!=='connect' && s.phase!=='error')) return;
    if(s.from==='hub' && s.navigated){ location.hash='hub'; return; }
    var api=CG[GAMES[s.route].obj];
    if(api && CG.gameReady(s.route)){
      try{ if(api.reset) api.reset(); if(api.enterJoinFlow) api.enterJoinFlow(s.code); }catch(e){}
    }
  }
  function cancel(){
    var fromHub = S && S.from==='hub' && !S.navigated;
    abandon();
    hideSheet();
    if(fromHub){ var inp=$('hubJoinCode'); if(inp){ try{ inp.focus(); inp.select(); }catch(e){} } }
  }

  /* ---------- pseudo avant de créer une salle ---------- */
  function askName(route, then){
    if(S) abandon();
    S={id:++seq, mode:'create', route:route, code:'', name:'', phase:'name', then:then};
    nameIn.value='';
    openSheet(); focusName();
  }

  form.addEventListener('submit', function(e){
    e.preventDefault();
    if(!S) return;
    var v=nameIn.value.replace(/\s+/g,' ').trim();
    if(!v){ CG.shake(nameIn); try{ nameIn.focus(); }catch(err){} return; }
    CG.sfxValidate();
    S.name=v;
    if(S.route) useName(S.route, v);
    else if(CG.rememberName) CG.rememberName(v);
    if(S.mode==='create'){
      var then=S.then; S=null; hideSheet();
      if(then) then();
      return;
    }
    proceed();
  });
  $('joinSheetRetry').addEventListener('click', retry);
  $('joinSheetCancel').addEventListener('click', function(){ CG.sfxToggle(); cancel(); });
  $('joinSheetClose').addEventListener('click', cancel);
  sheet.addEventListener('click', function(e){ if(e.target===sheet) cancel(); });

  /* ---------- boutons « Rejoindre » / « Créer la salle » des jeux ----------
     Rejoindre passe par la fenêtre (pseudo si besoin, suivi de la connexion) ;
     Créer demande d'abord le pseudo s'il manque. Seulement pour les gestes du
     joueur : les clics simulés par la Soirée ou par ce fichier passent tels quels. */
  document.addEventListener('keydown', function(e){
    if(e.key!=='Enter') return;
    enterKey=true; setTimeout(function(){ enterKey=false; }, 0);
  }, true);
  document.addEventListener('click', function(e){
    if(passThrough || !(e.isTrusted || enterKey)) return;
    var btn=e.target && e.target.closest ? e.target.closest('button') : null;
    var b=btn && btn.id && BUTTONS[btn.id];
    if(!b || btn.disabled) return;
    var f=ids(b.route);
    if(b.kind==='join'){
      var codeEl=$(f.code), code=CG.cleanRoomCode(codeEl && codeEl.value);
      if(!code) return;                   /* le jeu secoue le champ vide */
      e.preventDefault(); e.stopPropagation();
      CG.sfxToggle();
      joinRoom(b.route, code, {from:'page'});
      return;
    }
    var nameEl=$(f.name);
    if(!nameEl || nameEl.value.trim()) return;
    var known=savedName(null);
    if(known){ nameEl.value=known; return; }
    e.preventDefault(); e.stopPropagation();
    CG.sfxToggle();
    askName(b.route, function(){
      passThrough=true;
      try{ btn.click(); } finally { passThrough=false; }
    });
  }, true);

  CG.joinRoom=joinRoom;
  CG.askName=askName;
})();
