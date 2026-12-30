/* SANG D'ENCRE (prototype) — jeu de magicien en temps réel, solo.
   Une partie : 3 cases (vagues d'ennemis), un bonus au choix après chacune, puis le boss KRAK'ENCRE.
   Règle de lecture : ROUGE = danger, BLEU et JAUNE = le joueur. Chaque attaque du boss est annoncée au sol.

   step(dt) fait avancer le monde (sans rien dessiner), render() le dessine : on peut donc tester le jeu sans écran.
   Coordonnées : pieds des personnages, en unités de page (0,0 = coin de la case) ; les balles volent à LIFT au-dessus du sol. */
(function(){
  'use strict';
  var CG=window.CG=window.CG||{}, ART=CG.mageArt, AU=window.CGAudio, T=Math.PI*2, M=ART.M, INK=ART.INK, CREAM=ART.CREAM, RED=ART.RED, YEL=ART.YEL, BLU=ART.BLU;
  var LIFT=17, rnd=Math.random;
  var root, canvas, ctx, W=0, H=0, DPR=1, Q=1, Z=1, Z0=1, touch=false, K=null, G=null, last=0, looping=false, paused=false, calm=false;
  var cam={x:0,y:0}, el={};
  function rr(a,b){ return a+rnd()*(b-a); }
  function clamp(v,a,b){ return v<a?a:v>b?b:v; }
  function hyp(x,y){ return Math.sqrt(x*x+y*y); }
  function angd(a,b){ var d=(b-a)%T; if(d>Math.PI) d-=T; if(d<-Math.PI) d+=T; return d; }

  /* ===================== BONUS ===================== */
  var BOONS=[
    {k:'double', ic:'trait', n:'Trait double',       t:'Deux traits à la fois, côte à côte.'},
    {k:'cherche',ic:'trait', n:'Plume chercheuse',   t:'Tes traits tournent vers l’ennemi le plus proche.'},
    {k:'vite',   ic:'trait', n:'Main leste',         t:'Tu tires 35 % plus vite.'},
    {k:'point',  ic:'trait', n:'Point d’exclamation',t:'Un tir sur trois est énorme et traverse tout. Il frappe deux fois plus fort.'},
    {k:'dash2',  ic:'dash',  n:'Double esquive',     t:'Deux esquives d’affilée au lieu d’une.'},
    {k:'dashb',  ic:'dash',  n:'Départ explosif',    t:'Chaque esquive laisse une explosion derrière toi.'},
    {k:'renvoi', ic:'gomme', n:'Retour à l’envoyeur',t:'Les balles gommées repartent vers les ennemis.'},
    {k:'gomme2', ic:'gomme', n:'Grosse gomme',       t:'La gomme efface plus loin et revient deux fois plus vite.'},
    {k:'gros',   ic:'boum',  n:'BOUM en gras',       t:'Le BOUM est bien plus large et fait 40 % de dégâts en plus.'},
    {k:'echo',   ic:'boum',  n:'Écho',               t:'Chaque BOUM retombe une deuxième fois au même endroit.'},
    {k:'coeur',  ic:'coeur', n:'Chocolat chaud',     t:'Un cœur de plus, et tous tes cœurs sont remplis.'}
  ];
  function has(k){ return !!G.bo[k]; }

  /* ===================== SONS ===================== */
  var lastSfx={};
  function snd(k, fn, gap){ if(!AU || !AU.ctx || !AU.unlocked || G&&G.mute) return; var t=AU.ctx.currentTime; if(lastSfx[k] && t-lastSfx[k]<(gap||.04)) return; lastSfx[k]=t; try{ fn(t, AU.sfx, AU.osc, AU.noise); }catch(e){} }
  var sfx={
    trait:function(big){ snd('trait',function(t,o,O,N){ O(t,.1,{type:'triangle',f0:big?760:980,f1:big?190:360,gain:big?.2:.1},o); N(t,.05,{type:'highpass',f0:4200,gain:big?.12:.06},o); },.05); },
    hit:function(){ snd('hit',function(t,o,O,N){ N(t,.05,{type:'bandpass',f0:1500,q:1.4,gain:.16},o); O(t,.06,{type:'square',f0:300,f1:150,gain:.05},o); },.045); },
    pop:function(){ snd('pop',function(t,o,O,N){ O(t,.16,{type:'sine',f0:240,f1:900,glide:.09,gain:.2},o); N(t,.12,{type:'lowpass',f0:1800,f1:300,gain:.24},o); },.05); },
    dash:function(){ snd('dash',function(t,o,O,N){ N(t,.2,{type:'bandpass',f0:700,f1:3800,q:1.2,gain:.24,attack:.02},o); }); },
    gomme:function(){ snd('gomme',function(t,o,O,N){ [0,.07,.14].forEach(function(d,i){ N(t+d,.07,{type:'bandpass',f0:i%2?2600:1700,q:2.2,gain:.34},o); }); O(t,.3,{type:'sine',f0:520,f1:1240,gain:.1},o); }); },
    fall:function(){ snd('fall',function(t,o,O){ O(t,.42,{type:'sine',f0:1500,f1:320,gain:.08,attack:.03},o); }); },
    boum:function(){ snd('boum',function(t,o,O,N){ O(t,.5,{type:'sine',f0:150,f1:36,glide:.28,gain:.8},o); N(t,.42,{type:'lowpass',f0:2600,f1:90,gain:.6},o); },.08); },
    aie:function(){ snd('aie',function(t,o,O,N){ O(t,.28,{type:'sawtooth',f0:420,f1:90,gain:.22,lp:1800},o); N(t,.12,{type:'bandpass',f0:900,gain:.3},o); }); },
    tele:function(){ snd('tele',function(t,o,O){ O(t,.09,{type:'square',f0:620,gain:.05,lp:1800},o); O(t+.11,.09,{type:'square',f0:620,gain:.05,lp:1800},o); },.18); },
    spit:function(){ snd('spit',function(t,o,O,N){ O(t,.12,{type:'sine',f0:520,f1:170,gain:.12},o); N(t,.05,{type:'bandpass',f0:1100,gain:.1},o); },.06); },
    crac:function(){ snd('crac',function(t,o,O,N){ N(t,.22,{type:'bandpass',f0:1900,f1:240,q:.8,gain:.6},o); O(t,.3,{type:'sine',f0:120,f1:42,gain:.55},o); },.1); },
    splash:function(){ snd('splash',function(t,o,O,N){ N(t,.5,{type:'lowpass',f0:3600,f1:240,gain:.5,attack:.02},o); O(t,.4,{type:'sine',f0:95,f1:40,gain:.6},o); },.15); },
    roar:function(){ snd('roar',function(t,o,O,N){ O(t,1.1,{type:'sawtooth',f0:92,f1:46,gain:.34,lp:700,lp1:220,attack:.08},o); N(t,.9,{type:'bandpass',f0:420,f1:160,q:.9,gain:.5,attack:.1},o); },.6); },
    pick:function(){ snd('pick',function(t,o,O){ [0,.07,.14].forEach(function(d,i){ O(t+d,.16,{type:'triangle',f0:[523,659,988][i],gain:.16},o); }); }); },
    ready:function(){ snd('ready',function(t,o,O){ O(t,.08,{type:'sine',f0:1320,gain:.05},o); },.1); },
    win:function(){ snd('win',function(t,o,O){ [523,659,784,1047,1319].forEach(function(f,i){ O(t+i*.11,.5,{type:'triangle',f0:f,gain:.18},o); }); }); },
    lose:function(){ snd('lose',function(t,o,O){ [392,349,311,196].forEach(function(f,i){ O(t+i*.17,.36,{type:'triangle',f0:f,gain:.18},o); }); }); }
  };
  function music(n){ if(AU && AU.play){ AU.allowMusic(true); AU.play(n); } }
  function buzz(ms){ if(touch){ try{ navigator.vibrate && navigator.vibrate(ms); }catch(e){} } }

  /* ===================== PARTIE ===================== */
  /* t : petite tache, g : grosse tache couronnée, e : encrier, a : avion en papier */
  var WAVES=[ ['ttt','ttee','tttea'], ['aaett','gtte','aaeett','geea'], ['ggee','aaaee','gettaa','ggeat'] ];
  var SPEED=212, DASH_T=.17, DASH_V=880, DASH_CD=.8;
  function newRun(opt){
    opt=opt||{}; var portrait=opt.portrait!==undefined ? opt.portrait : H>W*1.05, A=portrait?{w:620,h:880}:{w:1000,h:640};
    G={ A:A, t:0, real:0, ph:'wave', pt:0, wave:-1, grp:0, gt:0, ts:1, stop:0, shake:0, flood:0, bo:{}, boList:[], offer:null,
      P:{x:A.w/2,y:A.h*.72,vx:0,vy:0,hp:5,max:5,inv:1,face:1,aim:-Math.PI/2,dash:0,dvx:0,dvy:0,dcd:[0,0],fire:0,combo:0,comboT:0,cg:0,cb:0,walk:0,flash:0,recoil:0,buf:{dash:0,gomme:0,boum:0},boumAt:null,dead:0},
      E:[], B:[], S:[], Z:[], F:[], pots:[], boss:null, st:{hits:0,kills:0,start:0}, frames:0, ftime:0, tuto:{mv:0,sh:0} };
    [[.25,.27],[.75,.27],[.25,.73],[.75,.73]].forEach(function(q){ G.pots.push({x:A.w*q[0],y:A.h*q[1],r:23,hit:0}); });
    if(K){ G.pages={light:ART.page(A,false,pageScale(A)), dark:null}; }
    if(opt.boss){ G.wave=2; G.free=3; G.ph='clear'; G.pt=.9; } else nextWave();
    cam.x=cam.y=NaN; follow(0); return G;
  }
  function pageScale(A){ var s=Math.min(2.2, Z*DPR), area=(A.w+M*2)*(A.h+M*2); return Math.min(s, Math.sqrt(9e6/area)); }
  function nextWave(){ G.wave++; G.grp=0; G.gt=0; if(G.wave>=WAVES.length){ bossIn(); return; } G.ph='wave'; G.pt=0; banner('CASE '+(G.wave+1)+' / '+WAVES.length, ['Des taches partout','Ça décolle','Ça déborde'][G.wave]); spawnGroup(); }
  function banner(a, b, T0){ G.ban={a:a,b:b,t:0,T:T0||2.1}; }
  function spawnGroup(){
    var s=WAVES[G.wave][G.grp++]; G.gt=0;
    s.split('').forEach(function(k,i){ var q=freeSpot(k==='g'?46:30); G.Z.push({k:'spawn',x:q.x,y:q.y,r:k==='g'?44:26,t:-i*.12,T:.95,w:k}); });
  }
  function freeSpot(r){ var A=G.A, i, x, y, best=null, bd=-1, d; for(i=0;i<24;i++){ x=rr(r+20,A.w-r-20); y=rr(r+30,A.h-r-20); if(G.pots.some(function(p){ return hyp(p.x-x,p.y-y)<p.r+r+8; }) || G.Z.some(function(z){ return z.k==='spawn' && hyp(z.x-x,z.y-y)<z.r+r+10; })) continue; d=hyp(x-G.P.x,y-G.P.y); if(d>210 && d<430) return {x:x,y:y}; if(d>bd){ bd=d; best={x:x,y:y}; } } return best||{x:A.w/2,y:60}; }
  function addEnemy(k, x, y){
    var b={t:{r:15,hp:5},g:{r:30,hp:20},e:{r:17,hp:9},a:{r:14,hp:5}}[k];
    var e={k:k,x:x,y:y,r:b.r,hp:b.hp,max:b.hp,st:'walk',t:rr(.3,1),vx:0,vy:0,kx:0,ky:0,flash:0,stun:0,z:0,sq:1,face:1,a:rr(0,T),side:rnd()<.5?1:-1,n:0,pop:0};
    if(k==='a'){ e.st='fly'; e.t=rr(1,1.7); e.z=20; } G.E.push(e); return e;
  }

  /* ---------- effets ---------- */
  function drops(x, y, z, n, col, v){ if(G.F.length>240) n=Math.min(n,3); for(var i=0;i<n;i++){ var a=rnd()*T, s=rr(.3,1)*v; G.F.push({k:'p',x:x,y:y,z:z,vx:Math.cos(a)*s,vy:Math.sin(a)*s*.7,vz:rr(40,190),t:0,T:rr(.35,.7),c:col,s:rr(.6,1.25)}); } }
  function ono(k, x, y, s, T0){ G.F.push({k:'o',o:k,x:x,y:y,t:0,T:T0||.75,s:s||1,r:rr(-.12,.12)}); }
  function ring(x, y, r0, r1, col, T0, w){ G.F.push({k:'r',x:x,y:y,r0:r0,r1:r1,c:col,t:0,T:T0||.35,w:w||8}); }
  function shake(n){ G.shake=Math.max(G.shake, calm?n*.25:n); }
  function decal(x, y, r, col){ var p=G.pages && (G.flood>=1 ? G.pages.dark : G.pages.light); if(!p) return; x=clamp(x,r,G.A.w-r); y=clamp(y,r,G.A.h-r); ART.splat(p.g, x, y, r, col, rnd); }

  /* ---------- balles ennemies ---------- */
  function bul(x, y, a, v, big){ if(G.B.length<420) G.B.push({x:x,y:y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,r:big?9:5,big:!!big,t:0}); }
  function fan(x, y, a, n, sp, v, big){ for(var i=0;i<n;i++) bul(x,y,a+(n>1?(i/(n-1)-.5)*sp:0),v,big); }
  function burst(x, y, n, v, a0, big){ for(var i=0;i<n;i++) bul(x,y,(a0||0)+i/n*T,v,big); }
  function eraseAll(){ G.B.forEach(function(b,i){ if(i%2===0) drops(b.x,b.y,LIFT,1,'red',50); }); G.B.length=0; }

  /* ---------- le joueur ---------- */
  function foeList(){ var L=G.E.slice(); if(G.boss && G.boss.up>.6 && !G.boss.dead) L.push(G.boss); return L; }
  function target(range, from, bias){ var P=from||G.P, best=null, bs=1e9; foeList().forEach(function(e){ var d=hyp(e.x-P.x,e.y-P.y), s; if(d>(range||520)) return; s=d*(1+(bias===undefined?0:.55*Math.abs(angd(bias,Math.atan2(e.y-P.y,e.x-P.x)))/Math.PI)); if(s<bs){ bs=s; best=e; } }); return best; }
  function hurtPlayer(){
    var P=G.P; if(P.inv>0 || P.dead || G.ph==='win' || G.ph==='dead' || G.god) return false;
    P.hp--; P.inv=1.05; P.flash=.16; G.stop=.1; shake(11); sfx.aie(); buzz(45); G.st.hits++; ono('aie',P.x,P.y-74,1); drops(P.x,P.y,LIFT,10,'blu',170); ring(P.x,P.y,14,120,'#ffffff',.3,7);
    G.B=G.B.filter(function(b){ return hyp(b.x-P.x,b.y-P.y)>120; });
    if(P.hp<=0){ P.dead=1; G.ph='dead'; G.pt=0; G.ts=.32; sfx.lose(); music(null); }
    return true;
  }
  function trait(P){
    var a=P.aim, big=(++P.combo%3===0), pt=big&&has('point'), n=has('double')?2:1, i, off, d=big?2.1:1; if(pt) d=4.2; if(n===2) d*=.62;
    for(i=0;i<n;i++){ off=n===2?(i?7:-7):0; G.S.push({x:P.x+Math.cos(a)*30-Math.sin(a)*off,y:P.y+Math.sin(a)*30+Math.cos(a)*off,vx:Math.cos(a)*640,vy:Math.sin(a)*640,d:d,r:big?13:8,t:0,T:.85,big:big?(pt?1.55:1):0,pierce:pt,hom:has('cherche'),hit:null}); }
    P.fire=(big?.26:.185)*(has('vite')?.74:1); P.recoil=1; P.face=Math.cos(a)>=0?1:-1; sfx.trait(big); if(big) G.shake=Math.max(G.shake,calm?0:1.6); G.tuto.sh++;
  }
  function gomme(P){
    var R=has('gomme2')?250:185; P.cg=has('gomme2')?4.5:9; P.inv=Math.max(P.inv,.4); G.Z.push({k:'gomme',x:P.x,y:P.y,r:30,R:R,t:0,T:.3,hit:[]}); ring(P.x,P.y,20,R,'#ff9dbd',.34,16); ring(P.x,P.y,10,R*.86,'#ffffff',.36,7); ono('gomme',P.x,P.y-84,1); sfx.gomme(); shake(4);
  }
  function boum(P, at){
    var R=has('gros')?122:84; P.cb=5; G.Z.push({k:'boum',x:clamp(at.x,10,G.A.w-10),y:clamp(at.y,10,G.A.h-10),r:R,t:0,T:.46,d:has('gros')?12.6:9}); sfx.fall(); if(has('echo')) G.Z.push({k:'boum',x:clamp(at.x,10,G.A.w-10),y:clamp(at.y,10,G.A.h-10),r:R,t:-.5,T:.46,d:has('gros')?7.6:5.4});
  }
  function boumSpot(P){ var e=target(440,P,P.aim); if(e){ var k=e.k==='boss'?.1:.32; return {x:e.x+(e.vx||0)*k,y:e.y+(e.vy||0)*k}; } return {x:P.x+Math.cos(P.aim)*190,y:P.y+Math.sin(P.aim)*190}; }
  function stepPlayer(dt){
    var P=G.P, A=G.A, I=G.inp||input(), k, m, a, e; if(P.dead){ P.vx*=.9; P.vy*=.9; return; }
    P.inv-=dt; P.flash-=dt; P.fire-=dt; P.recoil=Math.max(0,P.recoil-dt*7); if(P.cg>0 && (P.cg-=dt)<=0) sfx.ready(); if(P.cb>0 && (P.cb-=dt)<=0) sfx.ready(); for(k in P.buf) P.buf[k]-=dt;
    for(k=0;k<2;k++) P.dcd[k]-=dt;
    if(I.dash) P.buf.dash=.16; if(I.gomme) P.buf.gomme=.2; if(I.boum){ P.buf.boum=.2; P.boumAt=I.boumAt||null; } I.dash=I.gomme=I.boum=false;
    m=hyp(I.mx,I.my); if(m>1){ I.mx/=m; I.my/=m; m=1; }
    if(P.dash>0){ P.dash-=dt; P.x+=P.dvx*dt; P.y+=P.dvy*dt; P.gh=(P.gh||0)-dt; if(P.gh<=0){ P.gh=.03; G.F.push({k:'g',x:P.x,y:P.y,f:P.face,t:0,T:.26}); } if(P.dash<=0){ P.vx=P.dvx*.24; P.vy=P.dvy*.24; } }
    else {
      k=Math.min(1,dt*15); var v=SPEED*(I.fire?.86:1); P.vx+=(I.mx*v-P.vx)*k; P.vy+=(I.my*v-P.vy)*k; P.x+=P.vx*dt; P.y+=P.vy*dt;
      if(P.buf.dash>0 && (P.dcd[0]<=0 || has('dash2')&&P.dcd[1]<=0)){ P.buf.dash=0; k=P.dcd[0]<=0?0:1; P.dcd[k]=DASH_CD; if(k===0 && has('dash2') && P.dcd[1]<=0) P.dcd[1]=0; a=m>.15?Math.atan2(I.my,I.mx):P.aim; P.dash=DASH_T; P.dvx=Math.cos(a)*DASH_V; P.dvy=Math.sin(a)*DASH_V; P.inv=Math.max(P.inv,DASH_T+.09); P.gh=0; P.face=Math.cos(a)>=0?1:-1; sfx.dash(); drops(P.x,P.y,6,6,'wht',90); if(has('dashb')){ blast(P.x,P.y,78,4,'yel'); ono('paf',P.x,P.y-40,1,.5); } }
    }
    P.x=clamp(P.x,14,A.w-14); P.y=clamp(P.y,20,A.h-6); pushPots(P,12);
    m=hyp(P.vx,P.vy); P.walk=m>28 ? (P.walk+dt*m/64)%1 : 0; P.moving=m>28; G.tuto.mv+=m*dt;
    /* visée : manuelle (souris ou doigt qui glisse), sinon l'ennemi le plus proche */
    if(I.aim!==null) P.aim=I.aim;
    else if(I.fire){ e=target(560,P,P.aim); if(e){ var L=e.k==='boss'?0:Math.min(.32,hyp(e.x-P.x,e.y-P.y)/640); P.aim=Math.atan2(e.y+(e.vy||0)*L-P.y, e.x+(e.vx||0)*L-P.x); } else if(m>28) P.aim=Math.atan2(P.vy,P.vx); }
    else if(m>28) P.aim+=angd(P.aim,Math.atan2(P.vy,P.vx))*Math.min(1,dt*12);
    if(I.fire || I.aim!==null&&!touch) P.face=Math.cos(P.aim)>=0?1:-1; else if(Math.abs(P.vx)>20) P.face=P.vx>0?1:-1;
    if(I.fire && P.fire<=0 && P.dash<=0) trait(P);
    if(P.buf.gomme>0 && P.cg<=0){ P.buf.gomme=0; gomme(P); }
    if(P.buf.boum>0 && P.cb<=0){ P.buf.boum=0; boum(P, P.boumAt||boumSpot(P)); }
  }
  function pushPots(o, r){ for(var i=0;i<G.pots.length;i++){ var p=G.pots[i], dx=o.x-p.x, dy=(o.y-p.y)*1.25, d=hyp(dx,dy), m=p.r+r; if(d<m && d>.01){ o.x=p.x+dx/d*m; o.y=p.y+dy/d*m/1.25; } } }

  /* ---------- dégâts ---------- */
  function hitFoe(e, d, a, kb){
    if(e.k==='boss'){ return hitBoss(e,d); }
    e.hp-=d; e.flash=.09; e.kx+=Math.cos(a)*kb*(e.k==='g'?.3:1); e.ky+=Math.sin(a)*kb*(e.k==='g'?.3:1); sfx.hit(); if(e.hp<=0) kill(e,a);
  }
  function kill(e, a){
    if(e.dead) return; e.dead=true; G.st.kills++; sfx.pop(); var c=e.k==='a'?'wht':'ink'; drops(e.x,e.y,LIFT,e.k==='g'?22:11,c,e.k==='g'?260:190); drops(e.x,e.y,LIFT,4,'vio',160); decal(e.x,e.y,e.r*(e.k==='a'?.7:1.35),e.k==='a'?'#c9d2f3':'#1d1430'); G.stop=Math.max(G.stop,e.k==='g'?.07:.03); shake(e.k==='g'?8:3);
    if(e.k==='g'){ ono('splash',e.x,e.y-50,.8); burst(e.x,e.y,10,115,rnd()); for(var i=0;i<3;i++){ var q=i/3*T+a, t=addEnemy('t',e.x+Math.cos(q)*24,e.y+Math.sin(q)*20); t.kx=Math.cos(q)*260; t.ky=Math.sin(q)*260; t.t=.8; } }
    else ono(rnd()<.5?'ploc':rnd()<.5?'paf':'tchac',e.x,e.y-44,1,.5);
  }
  function blast(x, y, R, d, col){ foeList().forEach(function(e){ var q=e.k==='boss'?44:e.r; if(hyp(e.x-x,(e.y-y)*1.1)<R+q) hitFoe(e,d,Math.atan2(e.y-y,e.x-x),260); }); ring(x,y,R*.2,R,YEL,.32,14); drops(x,y,6,12,col||'yel',R*3); }

  /* ---------- ennemis ---------- */
  function stepEnemy(e, dt){
    var P=G.P, dx=P.x-e.x, dy=P.y-e.y, d=hyp(dx,dy)||1, a=Math.atan2(dy,dx), sp=0, ma=a, A=G.A, free=e.k==='a', q; e.flash-=dt; e.pop=Math.min(1,e.pop+dt*5);
    e.x+=e.kx*dt; e.y+=e.ky*dt; q=Math.pow(.002,dt); e.kx*=q; e.ky*=q; e.hurt=false;
    if(e.stun>0){ e.stun-=dt; e.vx=e.vy=0; e.sq=1+Math.sin(G.t*30)*.05; if(e.k!=='a') e.z=Math.max(0,e.z-dt*200); bound(e,A,free); return; }
    e.t-=dt; if(Math.abs(dx)>8 && e.k!=='a') e.face=dx>0?1:-1;
    if(e.k==='t'){
      if(e.st==='walk'){ sp=116; ma=a+Math.sin(G.t*2+e.a)*.5; e.sq=1+Math.sin(G.t*13+e.a)*.09; if(d<150 && e.t<=0){ e.st='aim'; e.t=.48; e.ja=a; } }
      else if(e.st==='aim'){ e.sq=1-.36*(1-e.t/.48); if(e.t>.16) e.ja=a; if(e.t<=0){ e.st='leap'; e.t=.4; sfx.spit(); } }
      else if(e.st==='leap'){ sp=385; ma=e.ja; e.z=Math.sin((1-e.t/.4)*Math.PI)*30; e.sq=1.22; e.hurt=e.z<24; if(e.t<=0){ e.st='rest'; e.t=.62; e.z=0; drops(e.x,e.y,4,3,'ink',80); } }
      else { e.sq=.78+.22*(1-e.t/.62); if(e.t<=0){ e.st='walk'; e.t=rr(.4,1.1); } }
    } else if(e.k==='g'){
      e.hurt=true; if(e.st==='walk'){ e.sq=1-.2*(1-Math.max(0,e.t)/.55); if(e.t<=0){ e.st='hop'; e.t=.56; e.ja=a; } }
      else { sp=165; ma=e.ja; e.z=Math.sin((1-e.t/.56)*Math.PI)*44; e.sq=1.14; e.hurt=e.z<22; if(e.t<=0){ e.st='walk'; e.t=.6; e.z=0; e.n++; shake(3); sfx.spit(); drops(e.x,e.y,4,6,'ink',140); if(e.n%2===0) burst(e.x,e.y,11,132,a); } }
    } else if(e.k==='e'){
      if(e.st==='walk'){ sp=78; ma=d>270?a:d<175?a+Math.PI:a+Math.PI/2*e.side; e.sq=1+Math.sin(G.t*11+e.a)*.05; if(rnd()<dt*.4) e.side*=-1; if(e.t<=0 && d<470){ e.st='aim'; e.t=.6; sfx.tele(); } }
      else { e.sq=1+Math.sin(G.t*46)*.06; if(e.t<=0){ e.n++; if(e.n%3===0) burst(e.x,e.y,13,140,a); else fan(e.x+Math.cos(a)*12,e.y+Math.sin(a)*12,a,G.wave>0?5:3,G.wave>0?.86:.5,208); sfx.spit(); e.st='walk'; e.t=rr(1.15,1.85); e.sq=1.3; } }
    } else {
      /* avion : tourne autour, se verrouille (ligne rouge), fonce */
      if(e.st==='fly'){ sp=165; ma=d>255?a:a+(Math.PI/2+(d<200?.45:-.1))*e.side; e.rot=ang(e.rot,ma,dt*6); e.z=20+Math.sin(G.t*4+e.a)*4; if(e.t<=0){ e.st='lock'; e.t=.78; sfx.tele(); } }
      else if(e.st==='lock'){ if(e.t>.3){ e.rot=ang(e.rot,a,dt*12); } if(e.t<=0){ e.st='dash'; e.t=.78; sfx.dash(); if(rnd()<.4) ono('fiou',e.x,e.y-34,.9,.5); } }
      else if(e.st==='dash'){ sp=640; ma=e.rot; e.hurt=true; e.z=13; if(e.t<=0 || e.x<16||e.x>A.w-16||e.y<18||e.y>A.h-10){ if(e.t>0){ e.stun=.9; drops(e.x,e.y,10,6,'wht',140); shake(3); } e.st='fly'; e.t=rr(1,1.8); e.side*=-1; } }
    }
    e.vx=Math.cos(ma)*sp; e.vy=Math.sin(ma)*sp; e.x+=e.vx*dt; e.y+=e.vy*dt; bound(e,A,free);
    if(e.hurt && hyp(P.x-e.x,(P.y-e.y)*1.15)<e.r+9) hurtPlayer();
  }
  function ang(a, b, k){ return a===undefined ? b : a+angd(a,b)*Math.min(1,k); }
  function bound(e, A, free){ e.x=clamp(e.x,e.r,A.w-e.r); e.y=clamp(e.y,e.r+6,A.h-4); if(!free) pushPots(e,e.r*.7); }

  /* ===================== LE BOSS ===================== */
  function bossIn(){
    G.ph='bossin'; G.pt=0; music('riot'); G.pots.forEach(function(p){ p.go=rr(.5,1.2); });
    G.boss={k:'boss',x:G.A.w/2,y:G.A.h*.3,r:50,hp:580,max:580,up:0,ph:1,st:'in',t:0,sq:1,flash:0,vx:0,vy:0,n:0,bag:[],last:'',tx:0,ty:0,slams:[]};
    if(G.pages && !G.pages.dark) G.pages.dark=ART.page(G.A,true,pageScale(G.A)); shake(6); sfx.roar(); banner('KRAK’ENCRE','Le roi des taches',2.8);
  }
  function hitBoss(b, d){ if(b.up<.6 || b.st==='rage' || b.st==='in' || b.dead) return; if(b.st==='stun') d*=1.4; b.hp-=d; b.flash=.07; sfx.hit(); if(b.hp<=0){ b.hp=0; bossDie(b); } else if(b.ph===1 && b.hp<=b.max*.5) bossRage(b); }
  function bossRage(b){ b.hp=Math.ceil(b.max*.5); b.st='rage'; b.t=2.7; b.ph=2; b.bag=[]; b.slams.length=0; G.Z=G.Z.filter(function(z){ return z.k==='boum'||z.k==='gomme'; }); eraseAll(); G.stop=.18; shake(16); sfx.roar(); banner('LA PAGE SE NOIE !','Il se fait un sang d’encre',2.4); G.flooding=true; G.fx=b.x; G.fy=b.y; ono('splash',b.x,b.y-90,1.5,1.1); }
  function bossDie(b){ b.dead=true; b.st='die'; b.t=2.2; eraseAll(); G.Z=[]; G.E.slice().forEach(function(e){ kill(e,0); }); G.stop=.25; G.ts=.4; shake(20); sfx.roar(); music(null); ono('ko',b.x,b.y-120,2,1.2); G.ph='win'; G.pt=0; }
  function pickAtk(b){
    if(!b.bag.length){ b.bag=(b.ph===1?['eventail','tentacules','spirale','plongeon','pluie']:['labyrinthe','tentacules','eventail','plongeon','spirale','pluie','plongeon']).slice(); for(var i=b.bag.length-1;i>0;i--){ var j=Math.floor(rnd()*(i+1)), q=b.bag[i]; b.bag[i]=b.bag[j]; b.bag[j]=q; } if(b.bag[b.bag.length-1]===b.last) b.bag.unshift(b.bag.pop()); if(b.ph===2 && !b.maze){ b.maze=1; b.bag=b.bag.filter(function(x){ return x!=='labyrinthe'; }); b.bag.push('labyrinthe'); } }
    b.last=b.bag.pop(); return b.last;
  }
  function go(b, st, t){ b.st=st; b.t=t; b.t0=t; b.c=0; b.n=0; }
  function stepBoss(b, dt){
    var P=G.P, A=G.A, p2=b.ph===2, a=Math.atan2(P.y-b.y,P.x-b.x), i, x, y; b.flash-=dt; b.sq+=(1-b.sq)*Math.min(1,dt*9);
    for(i=b.slams.length-1;i>=0;i--){ b.slams[i].t+=dt; if(b.slams[i].t>.62) b.slams.splice(i,1); }
    if(b.dead) return;                          /* la mort est gérée par director() */
    if(b.st==='in'){ b.up=clamp((G.pt-1.1)/.9,0,1); return; }
    b.t-=dt; b.c-=dt;
    if(b.st==='rest'){
      x=b.tx-b.x; y=b.ty-b.y; var d=hyp(x,y); if(d>6){ b.vx=x/d*95; b.vy=y/d*95; b.x+=b.vx*dt; b.y+=b.vy*dt; } else b.vx=b.vy=0;
      if(b.t<=0){ b.vx=b.vy=0; var k=pickAtk(b); if(k==='eventail') go(b,k,p2?3.1:2.6); else if(k==='spirale') go(b,k,p2?4.6:4); else if(k==='tentacules') go(b,k,p2?4.1:3.4); else if(k==='plongeon') go(b,k,2.7); else if(k==='pluie') go(b,k,p2?4:3.4); else go(b,k,6.2); if(k!=='plongeon') sfx.tele(); }
    } else if(b.st==='eventail'){
      /* salves en éventail visées */
      if(b.t0-b.t<.7){ b.sq=1-.16*Math.min(1,(b.t0-b.t)/.6); b.c=.02; } else if(b.c<=0 && b.n<(p2?6:5)){ b.n++; b.c=p2?.36:.42; b.sq=1.14; fan(b.x,b.y+10,a+(b.n%2?0:.1),p2?11:9,p2?1.9:1.6,p2?240:222,b.n%2===0&&p2); sfx.spit(); }
    } else if(b.st==='spirale'){
      if(b.t0-b.t<.85){ b.sq=1-.14*Math.min(1,(b.t0-b.t)/.7); b.c=.02; b.sa=a; } else if(b.c<=0 && b.t>.35){ b.c=.1; b.n++; b.sa+=(b.t>b.t0*.48?1:-1)*.19; for(i=0;i<(p2?5:4);i++) bul(b.x,b.y+6,b.sa+i/(p2?5:4)*T,p2?176:162); if(b.n%9===0) fan(b.x,b.y+6,a,3,.4,235,true); if(b.n%3===0) sfx.spit(); b.sq=1.05; }
    } else if(b.st==='tentacules'){
      if(b.c<=0 && b.n<(p2?4:3)){ b.n++; b.c=p2?.64:.78; var sa=b.n%2?a+rr(-.2,.2):a+Math.PI/2+rr(-.3,.3); strip(P.x+P.vx*.25,P.y+P.vy*.25,sa); if(p2 || b.n>=2) strip(P.x+Math.cos(sa+Math.PI/2)*150*(b.n%2?1:-1),P.y+Math.sin(sa+Math.PI/2)*150*(b.n%2?1:-1),sa); sfx.tele(); b.sq=.9; }
    } else if(b.st==='plongeon'){
      /* il plonge, sa tache suit le joueur, puis il jaillit : ensuite il est sonné */
      var u=b.t0-b.t; if(u<.45){ b.up=1-u/.45; } else if(u<1.75){ b.up=0; x=P.x-b.x; y=P.y-b.y; var q=hyp(x,y)||1, v=Math.min(q/dt,u<1.55?275:0); b.x+=x/q*v*dt; b.y+=y/q*v*dt; b.dv=(u-.45)/1.75; if(b.n===0){ b.n=1; sfx.tele(); } }
      else if(b.n===1 && u<2.2){ b.dv=(u-.45)/1.75; }
      else if(b.n===1){ b.n=2; b.dv=0; b.up=1; b.sq=1.3; shake(14); sfx.splash(); ono('splash',b.x,b.y-120,1.15); decal(b.x,b.y,80,G.flood>=1?'#33224f':'#1d1430'); drops(b.x,b.y,8,26,'vio',330); if(hyp(P.x-b.x,(P.y-b.y)*1.1)<98) hurtPlayer(); burst(b.x,b.y,p2?20:16,172,a); burst(b.x,b.y,p2?20:16,116,a+Math.PI/(p2?20:16)); go(b,'stun',p2?1.3:1.7); }
    } else if(b.st==='pluie'){
      if(b.c<=0 && b.t>.7){ b.c=p2?.19:.25; b.n++; if(b.n%3===1){ x=P.x+P.vx*.4; y=P.y+P.vy*.4; } else { x=P.x+rr(-190,190); y=P.y+rr(-170,170); } G.Z.push({k:'goutte',x:clamp(x,30,A.w-30),y:clamp(y,30,A.h-20),r:46,t:0,T:p2?.85:.95}); b.sq=1.08; }
    } else if(b.st==='labyrinthe'){
      /* anneaux serrés avec une seule sortie, qui se déplace d'un anneau à l'autre */
      if(b.t0-b.t<1){ b.sq=1-.2*Math.min(1,(b.t0-b.t)/.8); b.c=.02; if(b.n===0){ b.n=1; b.sa=a; b.dir=rnd()<.5?1:-1; } } else if(b.c<=0 && b.t>.5){ b.c=.66; b.n++; if(b.n%3===0) b.dir*=-1; b.sa+=b.dir*rr(.36,.52); for(i=0;i<34;i++){ var g=b.sa+i/34*T; if(Math.abs(angd(b.sa,g))>.36) bul(b.x,b.y+6,g,146); } sfx.splash(); b.sq=1.16; shake(3); }
    } else if(b.st==='stun'){ if(b.t<=0) rest(b,.5); return; }
    else if(b.st==='rage'){ b.sq=1+Math.sin(G.t*38)*.05; b.x+=(A.w/2-b.x)*Math.min(1,dt*2); b.y+=(A.h*.36-b.y)*Math.min(1,dt*2); if(b.t<=0){ rest(b,.5); addSpawn('t',2); } return; }
    if(b.t<=0 && b.st!=='rest' && b.st!=='stun'){ if(p2 && G.E.length+G.Z.filter(function(z){ return z.k==='spawn'; }).length<2 && rnd()<.4) addSpawn(rnd()<.6?'t':'e',rnd()<.5?2:1); rest(b,p2?.45:.7); }
    if(b.up>.8 && b.st!=='in' && hyp(P.x-b.x,(P.y-b.y)*1.3)<54) hurtPlayer();
  }
  function addSpawn(k, n){ while(n-->0){ var q=freeSpot(30); G.Z.push({k:'spawn',x:q.x,y:q.y,r:26,t:-n*.15,T:.95,w:k}); } }
  function rest(b, t){ b.st='rest'; b.t=t; b.tx=clamp(G.A.w/2+rr(-1,1)*G.A.w*.27,90,G.A.w-90); b.ty=clamp(G.A.h*rr(.24,.52),140,G.A.h-130); }
  function strip(x, y, a){ G.Z.push({k:'strip',x:x,y:y,a:a,w:35,t:0,T:p2T()}); }
  function p2T(){ return G.boss.ph===2?.74:.86; }
  function inStrip(z, x, y){ return Math.abs(-(x-z.x)*Math.sin(z.a)+(y-z.y)*Math.cos(z.a)); }

  /* ===================== UN PAS DE TEMPS ===================== */
  function step(dt){
    var i, j, k, o, z, P=G.P, A=G.A, f; G.real+=dt; stepFx(dt);
    if(G.stop>0){ G.stop-=dt; return; }
    dt*=G.ts; G.t+=dt; G.pt+=dt; if(G.ban && (G.ban.t+=dt)>G.ban.T) G.ban=null;
    if(G.flooding){ G.flood=Math.min(1,G.flood+dt/1.7); if(G.flood>=1) G.flooding=false; }
    stepPlayer(dt);
    /* tirs du joueur */
    for(i=G.S.length-1;i>=0;i--){ o=G.S[i]; o.t+=dt;
      if(o.hom){ f=target(230,o,Math.atan2(o.vy,o.vx)); if(f){ k=hyp(o.vx,o.vy); var a0=Math.atan2(o.vy,o.vx); a0+=clamp(angd(a0,Math.atan2(f.y-o.y,f.x-o.x)),-dt*6,dt*6); o.vx=Math.cos(a0)*k; o.vy=Math.sin(a0)*k; } }
      o.x+=o.vx*dt; o.y+=o.vy*dt; k=o.t>o.T || o.x<4||o.x>A.w-4||o.y<4||o.y>A.h-4;
      if(!k) for(j=0;j<G.pots.length;j++) if(hyp(o.x-G.pots[j].x,(o.y-G.pots[j].y)*1.2)<G.pots[j].r+3){ k=true; G.pots[j].hit=.12; break; }
      if(!k){ var L=G.E; for(j=0;j<L.length;j++){ f=L[j]; if(f.dead || o.hit&&o.hit.indexOf(f)>=0) continue; if(hyp(o.x-f.x,o.y-f.y)<o.r+f.r){ hitFoe(f,o.d,Math.atan2(o.vy,o.vx),o.big?210:95); drops(o.x,o.y,LIFT,o.big?4:2,o.mine?'blu':'yel',120); if(o.pierce) (o.hit=o.hit||[]).push(f); else { k=true; break; } } }
        f=G.boss; if(!k && f && f.up>.6 && !f.dead && !(o.hit&&o.hit.indexOf(f)>=0) && hyp(o.x-f.x,(o.y-f.y+8)*1.05)<o.r+50){ hitBoss(f,o.d); drops(o.x,o.y,LIFT+10,o.big?4:2,o.mine?'blu':'yel',130); if(o.pierce) (o.hit=o.hit||[]).push(f); else k=true; } }
      if(k){ if(o.t<=o.T) drops(o.x,o.y,LIFT,1,'yel',70); G.S[i]=G.S[G.S.length-1]; G.S.pop(); }
    }
    /* ennemis */
    for(i=0;i<G.E.length;i++) if(!G.E[i].dead) stepEnemy(G.E[i],dt);
    for(i=0;i<G.E.length;i++) for(j=i+1;j<G.E.length;j++){ var p=G.E[i], q=G.E[j]; if((p.k==='a')!==(q.k==='a')) continue; k=hyp(p.x-q.x,p.y-q.y); if(k<p.r+q.r && k>.01){ f=(p.r+q.r-k)*.5; z=(p.x-q.x)/k; o=(p.y-q.y)/k; p.x+=z*f; p.y+=o*f; q.x-=z*f; q.y-=o*f; } }
    G.E=G.E.filter(function(e){ return !e.dead; });
    if(G.boss) stepBoss(G.boss,dt);
    /* balles */
    for(i=G.B.length-1;i>=0;i--){ o=G.B[i]; if(!o) continue; o.t+=dt; o.x+=o.vx*dt; o.y+=o.vy*dt; k=o.x<-4||o.x>A.w+4||o.y<-4||o.y>A.h+4;
      if(!k) for(j=0;j<G.pots.length;j++) if(hyp(o.x-G.pots[j].x,(o.y-G.pots[j].y)*1.2)<G.pots[j].r+2){ k=true; break; }
      if(!k && !P.dead && hyp(o.x-P.x,o.y-P.y)<o.r+7 && P.inv<=0){ hurtPlayer(); if(G.B[i]!==o) continue; k=true; }
      if(k){ drops(o.x,o.y,LIFT,1,'red',40); G.B[i]=G.B[G.B.length-1]; G.B.pop(); }
    }
    stepZones(dt); director(dt);
    for(i=G.pots.length-1;i>=0;i--){ o=G.pots[i]; if(o.hit>0) o.hit-=dt; if(o.go!==undefined && (o.go-=dt)<=0){ G.pots.splice(i,1); shake(7); sfx.crac(); ono('crac',o.x,o.y-50,.8); drops(o.x,o.y,14,10,'yel',230); drops(o.x,o.y,14,8,'blu',230); } }
  }
  function stepZones(dt){
    var P=G.P, i, z, j; for(i=0;i<G.Z.length;i++){ z=G.Z[i]; z.t+=dt;
      if(z.k==='gomme'){ var r=z.r+(z.R-z.r)*Math.min(1,z.t/z.T); G.B=G.B.filter(function(b){ if(hyp(b.x-z.x,b.y-z.y)>r) return true; drops(b.x,b.y,LIFT,1,'wht',60); if(has('renvoi')){ var e=target(700,b), a=e?Math.atan2(e.y-b.y,e.x-b.x):Math.atan2(b.y-z.y,b.x-z.x); G.S.push({x:b.x,y:b.y,vx:Math.cos(a)*420,vy:Math.sin(a)*420,d:1.3,r:8,t:0,T:1.6,mine:true}); } return false; });
        G.E.forEach(function(e){ if(z.hit.indexOf(e)<0 && hyp(e.x-z.x,e.y-z.y)<r+e.r){ z.hit.push(e); hitFoe(e,2,Math.atan2(e.y-z.y,e.x-z.x),520); e.stun=.9; } }); if(z.t>=z.T) z.dead=true; continue; }
      if(z.t<z.T) continue; z.dead=true;
      if(z.k==='spawn'){ addEnemy(z.w,z.x,z.y); drops(z.x,z.y,4,7,'ink',130); sfx.pop(); }
      else if(z.k==='boum'){ foeList().forEach(function(e){ if(hyp(e.x-z.x,(e.y-z.y)*1.15)<z.r+(e.k==='boss'?44:e.r)) hitFoe(e,z.d,Math.atan2(e.y-z.y,e.x-z.x),380); }); ono('boum',z.x,z.y-62,z.r/104,.7); ring(z.x,z.y,z.r*.3,z.r*1.1,YEL,.36,18); drops(z.x,z.y,6,16,'yel',z.r*3.2); drops(z.x,z.y,6,8,'red',z.r*2.6); decal(z.x,z.y,z.r*.42,G.flood>=1?'#4a3473':'#ffd76a'); G.stop=Math.max(G.stop,.05); shake(10); sfx.boum(); buzz(18); }
      else if(z.k==='goutte'){ if(hyp(P.x-z.x,(P.y-z.y)*1.25)<z.r+5) hurtPlayer(); burst(z.x,z.y,G.boss&&G.boss.ph===2?6:5,128,rnd()*T); drops(z.x,z.y,4,8,'vio',170); decal(z.x,z.y,30,G.flood>=1?'#33224f':'#1d1430'); sfx.spit(); shake(2.5); }
      else if(z.k==='strip'){ if(inStrip(z,P.x,P.y)<z.w+4) hurtPlayer(); if(G.boss){ G.boss.slams.push({z:z,t:0,s:rnd()<.5?1:-1}); if(G.boss.ph===2) for(j=-3;j<=3;j++){ var bx=z.x+Math.cos(z.a)*j*120, by=z.y+Math.sin(z.a)*j*120; if(bx>0&&bx<G.A.w&&by>0&&by<G.A.h){ bul(bx,by,z.a+Math.PI/2,108); bul(bx,by,z.a-Math.PI/2,108); } } } shake(9); sfx.crac(); ono('crac',clamp(z.x+Math.cos(z.a)*80,60,G.A.w-60),clamp(z.y+Math.sin(z.a)*80,60,G.A.h-20)-20,.9,.55); }
    }
    G.Z=G.Z.filter(function(q){ return !q.dead; });
  }
  function director(dt){
    var P=G.P; G.gt+=dt;
    if(G.ph==='wave'){ var sp=G.Z.some(function(z){ return z.k==='spawn'; }), left=G.E.length, more=G.grp<WAVES[G.wave].length; if(!sp && more && (left===0&&G.gt>1 || left<=1&&G.gt>5 || G.gt>16)) spawnGroup(); else if(!sp && !more && left===0){ G.ph='clear'; G.pt=0; eraseAll(); banner('CASE TERMINÉE !','',1.4); sfx.win(); } }
    else if(G.ph==='clear' && G.pt>1.5){ G.ph='boon'; G.pt=0; if(P.hp<P.max) P.hp++; offer(); }
    else if(G.ph==='bossin' && G.pt>2.7){ G.ph='boss'; G.st.boss=G.t; rest(G.boss,.6); sfx.roar(); shake(8); }
    else if(G.ph==='win'){ var b=G.boss; G.ts=Math.min(1,G.ts+dt*.6); if(b.st==='die'){ b.t-=dt; b.sq=1+Math.sin(G.t*50)*.08; if(rnd()<dt*14){ var x=b.x+rr(-70,70), y=b.y+rr(-20,40); drops(x,y,rr(20,90),8,['yel','blu','red','vio'][Math.floor(rnd()*4)],240); ring(x,y-50,6,46,'#fff',.25,8); sfx.pop(); shake(5); } if(b.t<=0){ b.st='gone'; b.up=0; G.flood=0; shake(18); sfx.boum(); sfx.win(); ono('boum',b.x,b.y-60,1.7,1.4); [['#ffe600',90],['#35c6ff',80],['#ff5a8a',74],['#19b36b',66],['#ff8a1f',60]].forEach(function(q,i){ var a=i/5*T; decal(b.x+Math.cos(a)*150,b.y+Math.sin(a)*120,q[1],q[0]); }); drops(b.x,b.y,40,30,'yel',420); drops(b.x,b.y,40,30,'blu',420); G.pt=0; G.won=true; } } else if(G.won && G.pt>2.1 && !G.over) finish(true); }
    else if(G.ph==='dead' && G.pt>.75 && !G.over){ finish(false); }
  }
  function stepFx(dt){ var F=G.F, i, f; for(i=F.length-1;i>=0;i--){ f=F[i]; f.t+=dt; if(f.k==='p'){ f.x+=f.vx*dt; f.y+=f.vy*dt; f.z+=f.vz*dt; f.vz-=620*dt; if(f.z<0){ f.z=0; f.vx*=.6; f.vy*=.6; f.vz=0; } } if(f.t>=f.T){ F[i]=F[F.length-1]; F.pop(); } } G.shake=Math.max(0,G.shake-dt*34); }

  /* ===================== DESSIN ===================== */
  var ins={t:58,b:14,l:0,r:0};
  function put(s, x, y, sx, sy, rot, al){ ctx.save(); ctx.translate(x,y); if(rot) ctx.rotate(rot); if(sx!==undefined && (sx!==1||sy!==1)) ctx.scale(sx,sy); if(al!==undefined && al<1) ctx.globalAlpha=al; ctx.drawImage(s.c,-s.ox,-s.oy,s.w,s.h); ctx.restore(); }
  function quick(s, x, y){ ctx.drawImage(s.c, x-s.ox, y-s.oy, s.w, s.h); }
  function follow(dt){
    /* petit écran : on recule un peu pendant le combat de boss, pour voir le joueur ET le boss */
    var zt=Z0*(touch && G.boss && !G.over && G.boss.st!=='gone' ? (H>W?.94:.84) : 1); Z=isNaN(cam.x)?zt:Z+(zt-Z)*Math.min(1,dt*2.5);
    if(!K) return; var P=G.P, A=G.A, pad=34, ux=(W-ins.l-ins.r)/2+ins.l, uy=(H-ins.t-ins.b)/2+ins.t, x0=-pad-ins.l/Z, x1=A.w+pad+ins.r/Z-W/Z, y0=-pad-ins.t/Z, y1=A.h+pad+ins.b/Z-H/Z;
    var fx=P.x+Math.cos(P.aim)*24, fy=P.y+Math.sin(P.aim)*24, b=G.boss, hx=Math.max(20,(W-ins.l-ins.r)/2/Z-70), hy=Math.max(20,(H-ins.t-ins.b)/2/Z-62);
    if(b && b.st!=='gone' && !G.over){ fx=P.x+clamp((b.x-P.x)*.5,-hx,hx); fy=P.y+clamp((b.y-70-P.y)*.5,-hy,hy); }
    var tx=x0>x1?(x0+x1)/2:clamp(fx-ux/Z,x0,x1), ty=y0>y1?(y0+y1)/2:clamp(fy-uy/Z,y0,y1);
    if(isNaN(cam.x)){ cam.x=tx; cam.y=ty; } else { var k=Math.min(1,dt*7); cam.x+=(tx-cam.x)*k; cam.y+=(ty-cam.y)*k; }
  }
  function render(dt){
    var k=DPR*Q, i, o, P=G.P, A=G.A, sx=0, sy=0, L; follow(dt||0); if(G.shake>.2){ sx=(Math.random()*2-1)*G.shake; sy=(Math.random()*2-1)*G.shake; }
    ctx.setTransform(k,0,0,k,0,0); ctx.fillStyle='#17101f'; ctx.fillRect(0,0,W,H);
    ctx.setTransform(k*Z,0,0,k*Z,(-cam.x*Z+sx)*k,(-cam.y*Z+sy)*k);
    var pg=G.pages, pw=A.w+M*2, ph=A.h+M*2; if(G.flood<1 || !pg.dark) ctx.drawImage(pg.light.c,-M,-M,pw,ph);
    if(G.flood>0 && pg.dark){ if(G.flood<1){ ctx.save(); ctx.beginPath(); var R=G.flood*G.flood*1500+20; for(i=0;i<=110;i++){ o=i/110*T; var q=R*(1+Math.sin(o*7+G.t*4)*.06+Math.sin(o*13-G.t*3)*.04); ctx.lineTo(G.fx+Math.cos(o)*q,G.fy+Math.sin(o)*q); } ctx.clip(); ctx.drawImage(pg.dark.c,-M,-M,pw,ph); ctx.restore(); } else ctx.drawImage(pg.dark.c,-M,-M,pw,ph); }
    if(G.boss) drawPool(G.boss); drawZones();
    /* ombres puis personnages triés par profondeur */
    if(!P.dead || G.pt<.4) quick(K.shadow,P.x,P.y); G.E.forEach(function(e){ put(K.shadow,e.x,e.y,e.r/17*(1-e.z*.006),e.r/17*(1-e.z*.006)); });
    G.B.forEach(function(b){ quick(K.shadowS,b.x,b.y); });
    L=G.pots.map(function(p){ return {y:p.y,f:drawPotAt,o:p}; }); G.E.forEach(function(e){ L.push({y:e.y,f:drawEnemy,o:e}); }); L.push({y:P.y,f:drawPlayer,o:P}); if(G.boss) L.push({y:G.boss.y,f:drawBoss,o:G.boss});
    L.sort(function(a,b){ return a.y-b.y; }); for(i=0;i<L.length;i++) L[i].f(L[i].o);
    if(G.boss) G.boss.slams.forEach(drawSlam);
    for(i=0;i<G.S.length;i++){ o=G.S[i]; if(o.mine) quick(K.bulMine,o.x,o.y-LIFT); else { var s=o.big?K.boltBig:K.bolt, m=o.big>1?o.big:1; put(s,o.x,o.y-LIFT,m,m,Math.atan2(o.vy,o.vx)); } }
    for(i=0;i<G.B.length;i++){ o=G.B[i]; quick(o.big?K.bulBig:K.bul,o.x,o.y-LIFT); }
    drawFx(); ctx.setTransform(k,0,0,k,0,0); hud();
  }
  function drawPotAt(p){ put(K.shadow,p.x,p.y,1.2,1.2); var w=p.go!==undefined?Math.sin(G.t*60)*.05:p.hit>0?Math.sin(p.hit*90)*.05:0; put(K.pot,p.x,p.y,1,1,w); }
  function drawPlayer(P){
    if(P.dead){ var u=clamp(G.pt/.5,0,1); put(K.hurt,P.x,P.y,P.face*(1+u*.3),1-u*.75,P.face*-u*.9,1-u*.35); return; }
    if(P.inv>0 && P.dash<=0 && P.flash<=0 && G.st.hits && Math.floor(G.real*16)%2 && P.inv<1.1 && P.inv>.05) return;
    var s=P.flash>0?K.hurt:P.moving||P.dash>0?K.run[Math.floor(P.walk*8)%8]:(G.t%3.4<.13?K.blink:K.idle[Math.floor(G.t*4)%4]), f=P.face, lean=P.dash>0?.32:clamp(P.vx/SPEED,-1,1)*.07*f, hop=K.pics&&P.moving?Math.abs(Math.sin(P.walk*T))*4:0, back=Math.sin(P.aim)<-.35;
    if(back) penAt(P); put(s,P.x,P.y-hop,f*(P.dash>0?1.12:1),P.dash>0?.9:1,lean*f); if(!back) penAt(P);
  }
  function penAt(P){ var a=P.aim, r=P.recoil, d=20-r*8, up=Math.abs(Math.sin(a)); put(K.pen,P.x+Math.cos(a)*d+P.face*11*up*up,P.y-LIFT+1+Math.sin(a)*d*.9,.82,Math.cos(a)<0?-.82:.82,a-(Math.cos(a)<0?-1:1)*r*.25); }
  function drawEnemy(e){
    var s=e.k==='t'?K.blot:e.k==='g'?K.big:e.k==='e'?(e.st==='aim'?K.wellOpen:K.well):K.plane, q=e.sq*Math.min(1,e.pop+.2), f=e.face, n;
    for(n=0;n<(e.flash>0?2:1);n++) if(e.k==='a') put(n?s.white:s,e.x,e.y-e.z,e.st==='lock'?1+Math.sin(G.t*50)*.05:1,1,e.rot||0,n?.7:1); else put(n?s.white:s,e.x,e.y-e.z,f*(2-e.sq)*Math.min(1,e.pop+.2),q,e.stun>0?Math.sin(G.t*24)*.1:0,n?.7:1);
    if(e.stun>0){ ctx.font='20px "Bangers",sans-serif'; for(var i=0;i<3;i++){ var a=G.t*5+i*2.1; quick(K.drop.yel,e.x+Math.cos(a)*18,e.y-e.r*2.4-e.z+Math.sin(a)*6); } }
    if(e.k==='g' && e.hp<e.max){ bar(e.x-24,e.y-86-e.z,48,6,e.hp/e.max); }
  }
  function bar(x, y, w, h, f){ ctx.fillStyle=INK; ctx.fillRect(x-2,y-2,w+4,h+4); ctx.fillStyle='#4b3a66'; ctx.fillRect(x,y,w,h); ctx.fillStyle='#ff2d55'; ctx.fillRect(x,y,w*clamp(f,0,1),h); }
  var pts=[];
  function drawPool(b){
    if(b.st==='gone') return; var i, a, r, g=b.st==='in'?clamp(G.pt/1.1,0,1):1, dk=G.flood>=1; ctx.fillStyle=dk?'#3a2560':'#1d1430'; ctx.globalAlpha=b.up<.3&&b.st!=='in'?.8:1; ctx.beginPath(); for(i=0;i<=44;i++){ a=i/44*T; r=1+Math.sin(a*5+G.t*3)*.05+Math.sin(a*8-G.t*2)*.025; ctx.lineTo(b.x+Math.cos(a)*92*r*g,b.y+2+Math.sin(a)*42*r*g); } ctx.fill(); if(dk){ ctx.strokeStyle=CREAM; ctx.lineWidth=3; ctx.stroke(); } ctx.globalAlpha=1;
  }
  function drawBoss(b){
    if(b.st==='gone') return; var i, j, u=b.up, rage=b.ph===2, wob=Math.sin(G.t*3)*2;
    if(u<=0) return;
    for(j=0;j<7;j++){ var a0=[-.35,Math.PI+.35,.12,Math.PI-.12,.72,Math.PI-.72,Math.PI/2][j], len=(108+(j%3)*13)*u*(b.st==='stun'?.86:1), am=b.st==='stun'?1.6:rage?4.6:3.4; pts.length=0; for(i=0;i<=8;i++){ var d=26+len*i/8, s=Math.sin(G.t*(rage?3.4:2.3)+j*1.9-i*.62)*i*am*.72; pts.push(b.x+Math.cos(a0)*d-Math.sin(a0)*s, b.y-8+Math.sin(a0)*d*.62+Math.cos(a0)*s*.7-(b.st==='stun'?0:Math.max(0,i-5)*Math.max(0,i-5)*1.5)); } ART.tentacle(ctx,pts,15,4.5,rage,j%2?1:-1); }
    var im=b.st==='stun'||b.st==='die'?K.bossStun[rage?1:0]:rage?K.bossRage:K.boss;
    ctx.save(); ctx.beginPath(); ctx.rect(b.x-150,b.y-330,300,340); ctx.clip(); put(im,b.x,b.y+4+wob+(1-u)*178,(2-b.sq),b.sq,b.st==='die'?Math.sin(G.t*40)*.05:0); if(b.flash>0) put(im.white,b.x,b.y+4+wob+(1-u)*178,(2-b.sq),b.sq,0,.24); ctx.restore();
    if(b.st==='stun') for(i=0;i<5;i++){ var q=G.t*4+i*T/5; put(K.drop.yel,b.x+Math.cos(q)*62,b.y-150+Math.sin(q)*16,1.5,1.5,q); }
  }
  function drawSlam(s){
    var z=s.z, t=s.t, L=Math.max(G.A.w,G.A.h)*.78, k=t<.08?t/.08:t>.34?Math.max(0,1-(t-.34)/.28):1, i, c=Math.cos(z.a), n=Math.sin(z.a); pts.length=0;
    for(i=0;i<=30;i++){ var d=-L+2*L*(i/30)*(.25+.75*k)-(1-k)*L*.4, w=Math.sin(i*.55+t*12)*9*(1.1-k*.55); pts.push(z.x+c*d-n*w, z.y+n*d+c*w-4); }
    ctx.save(); ctx.globalAlpha=Math.min(1,k*1.4); ctx.beginPath(); ctx.rect(-6,-6,G.A.w+12,G.A.h+12); ctx.clip(); ART.tentacle(ctx,pts,33,19,G.boss.ph===2,s.s); ctx.restore();
  }
  function drawZones(){
    var i, z, u, P=G.P; ctx.lineCap='butt';
    for(i=0;i<G.Z.length;i++){ z=G.Z[i]; if(z.t<0) continue; u=clamp(z.t/z.T,0,1);
      if(z.k==='spawn'){ ctx.fillStyle=G.flood>=1?'#4a3473':'#1d1430'; ctx.beginPath(); for(var j=0;j<=18;j++){ var a=j/18*T, r=z.r*u*(1+Math.sin(a*5+G.t*8)*.12); ctx.lineTo(z.x+Math.cos(a)*r,z.y+Math.sin(a)*r*.6); } ctx.fill(); }
      else if(z.k==='boum'){ ctx.fillStyle='rgba(46,111,242,.18)'; oval(z.x,z.y,z.r,1.15); ctx.fill(); ctx.strokeStyle=BLU; ctx.lineWidth=4; ctx.setLineDash([12,8]); ctx.stroke(); ctx.setLineDash([]); }
      else if(z.k==='goutte'){ danger(z.x,z.y,z.r,1.25,u); }
      else if(z.k==='strip'){ var L=1300, c=Math.cos(z.a), n=Math.sin(z.a); ctx.save(); ctx.beginPath(); ctx.rect(0,0,G.A.w,G.A.h); ctx.clip(); ctx.translate(z.x,z.y); ctx.rotate(z.a); ctx.fillStyle='rgba(230,0,18,.2)'; ctx.fillRect(-L,-z.w,L*2,z.w*2); ctx.fillStyle='rgba(230,0,18,.42)'; ctx.fillRect(-L,-z.w*u,L*2,z.w*2*u); ctx.strokeStyle='#ff2038'; ctx.lineWidth=4; ctx.beginPath(); ctx.moveTo(-L,-z.w); ctx.lineTo(L,-z.w); ctx.moveTo(-L,z.w); ctx.lineTo(L,z.w); ctx.stroke(); ctx.restore(); } }
    var b=G.boss; if(b && b.st==='plongeon' && b.dv>0) danger(b.x,b.y,98,1.1,Math.min(1,b.dv));
    G.E.forEach(function(e){ if(e.k==='a' && e.st==='lock'){ var u=1-e.t/.78, a=e.rot||0; ctx.strokeStyle='rgba(255,32,56,'+(.35+.5*u)+')'; ctx.lineWidth=5+u*9; ctx.setLineDash([18,10]); ctx.lineDashOffset=-G.t*120; ctx.beginPath(); ctx.moveTo(e.x,e.y); ctx.lineTo(e.x+Math.cos(a)*500,e.y+Math.sin(a)*500); ctx.stroke(); ctx.setLineDash([]); }
      else if(e.k==='t' && e.st==='aim') danger(e.x+Math.cos(e.ja)*140,e.y+Math.sin(e.ja)*140,17,1.4,1-e.t/.48); else if(e.k==='g' && e.st==='hop' && e.z>4) danger(e.x+Math.cos(e.ja)*165*e.t,e.y+Math.sin(e.ja)*165*e.t,34,1.4,1-e.t/.56); });
    /* visée du BOUM au doigt, et repère discret de la cible automatique */
    if(btnAim && btnAim.k==='boum' && btnAim.at){ ctx.fillStyle='rgba(46,111,242,.16)'; oval(btnAim.at.x,btnAim.at.y,has('gros')?122:84,1.15); ctx.fill(); ctx.strokeStyle=BLU; ctx.lineWidth=4; ctx.stroke(); }
    if(btnAim && btnAim.k==='trait' && btnAim.a!==null){ ctx.strokeStyle='rgba(46,111,242,.5)'; ctx.lineWidth=6; ctx.setLineDash([14,10]); ctx.beginPath(); ctx.moveTo(P.x+Math.cos(btnAim.a)*40,P.y+Math.sin(btnAim.a)*40); ctx.lineTo(P.x+Math.cos(btnAim.a)*330,P.y+Math.sin(btnAim.a)*330); ctx.stroke(); ctx.setLineDash([]); }
  }
  function oval(x, y, r, k){ ctx.beginPath(); ctx.ellipse(x,y,r,r/k,0,0,T); }
  function danger(x, y, r, k, u){ ctx.fillStyle='rgba(230,0,18,.2)'; oval(x,y,r,k); ctx.fill(); ctx.strokeStyle='#ff2038'; ctx.lineWidth=3.6; ctx.stroke(); ctx.fillStyle='rgba(230,0,18,.45)'; oval(x,y,r*clamp(u,0,1),k); ctx.fill(); }
  function drawFx(){
    var F=G.F, i, f, u, s; for(i=0;i<F.length;i++){ f=F[i]; u=f.t/f.T;
      if(f.k==='p'){ s=f.s*(1-u*.7); put(K.drop[f.c],f.x,f.y-f.z,s,s,Math.atan2(f.vy-f.vz*.8,f.vx)); }
      else if(f.k==='r'){ ctx.globalAlpha=1-u; ctx.strokeStyle=f.c; ctx.lineWidth=f.w*(1-u)+1; oval(f.x,f.y-6,f.r0+(f.r1-f.r0)*(1-(1-u)*(1-u)),1.15); ctx.stroke(); ctx.globalAlpha=1; }
      else if(f.k==='g') put(K.run[2],f.x,f.y,f.f*1.1,.92,f.f*.25,(1-u)*.42); }
    for(i=0;i<G.Z.length;i++){ f=G.Z[i]; if(f.t<0) continue; u=f.t/f.T; if(f.k==='boum'){ s=f.r/84*(1.5-u*.5); put(K.big_boum,f.x,f.y-22-(1-u*u)*300,s,s,(1-u)*.5,Math.min(1,u*4)); } else if(f.k==='goutte'){ s=2.1; put(K.drop.vio,f.x,f.y-14-(1-u)*420,s*1.5,s*1.5,Math.PI/2,Math.min(1,u*3)); } }
    for(i=0;i<F.length;i++){ f=F[i]; if(f.k!=='o') continue; u=f.t/f.T; s=f.s*(f.t<.09?.4+f.t/.09*.85:f.t<.16?1.25-(f.t-.09)/.07*.25:1); put(K.ono[f.o],f.x,f.y-u*14,s,s,f.r,u>.72?(1-u)/.28:1); }
  }

  /* ---------- interface ---------- */
  var btns=[], joy=null, btnAim=null;
  function layout(){
    var land=W>H, m=Math.min(1.15,Math.max(.86,Math.min(W,H)/390)), bx=W-(land?78:66)*m, by=H-(land?72:92)*m;
    btns=touch ? [{k:'trait',x:bx,y:by,r:44*m},{k:'dash',x:bx-88*m,y:by+22*m,r:31*m},{k:'gomme',x:bx-74*m,y:by-56*m,r:29*m},{k:'boum',x:bx+4*m,y:by-90*m,r:31*m}] : [];
    ins=touch ? {t:58,b:land?8:150*m,l:land?66:0,r:land?66:0} : {t:66,b:58,l:0,r:0};
  }
  function txt(s, x, y, size, col, al, font){ ctx.font=size+'px '+(font||'"Bebas Neue",sans-serif'); ctx.textAlign=al||'left'; ctx.textBaseline='alphabetic'; ctx.lineJoin='round'; ctx.strokeStyle=INK; ctx.lineWidth=Math.max(3,size*.2); ctx.strokeText(s,x,y); ctx.fillStyle=col; ctx.fillText(s,x,y); }
  function cdOf(k){ var P=G.P; if(k==='gomme') return [Math.max(0,P.cg),has('gomme2')?4.5:9]; if(k==='boum') return [Math.max(0,P.cb),5]; if(k==='dash') return [has('dash2')?Math.max(0,Math.min(P.dcd[0],P.dcd[1])):Math.max(0,P.dcd[0]),DASH_CD]; return [0,1]; }
  var NAME={trait:'TRAIT',dash:'ESQUIVE',gomme:'GOMME',boum:'BOUM'}, COL={trait:'#2456c9',dash:'#157a96',gomme:'#a8325c',boum:'#b5500a'};
  function button(k, x, y, r, label, on){
    var c=cdOf(k), f=c[0]/c[1], ic=K.icons[k], s=r/29*.92; ctx.globalAlpha=on?1:.9; ctx.fillStyle=INK; ctx.beginPath(); ctx.arc(x,y+3,r+3,0,T); ctx.fill(); ctx.fillStyle=on?'#fff':CREAM; ctx.beginPath(); ctx.arc(x,y,r+1,0,T); ctx.fill(); ctx.fillStyle=f>0?'#3a3150':COL[k]; ctx.beginPath(); ctx.arc(x,y,r-2.5,0,T); ctx.fill();
    if(f>0){ ctx.fillStyle=COL[k]; ctx.beginPath(); ctx.moveTo(x,y); ctx.arc(x,y,r-2.5,-Math.PI/2,-Math.PI/2+T*(1-f)); ctx.fill(); }
    ctx.globalAlpha=f>0?.55:1; ctx.drawImage(ic.c,x-28*s,y-(label?31:28)*s,56*s,56*s); ctx.globalAlpha=1; if(label) txt(label,x,y+r-4,Math.max(12,r*.4),'#fff','center');
  }
  function hud(){
    var P=G.P, i, b=G.boss, sm=W<520; ctx.lineJoin='round';
    for(i=0;i<P.max;i++) ctx.drawImage((i<P.hp?K.heart:K.heartOff).c, 12+i*27, 13+(i<P.hp&&P.hp===1?Math.sin(G.real*9)*2:0), 30, 28);
    if(b && (G.ph==='boss'||G.ph==='win'||G.ph==='bossin'&&G.pt>1.6)){ var w=Math.min(520,W-(sm?32:360)), x=sm?16:(W-w)/2, y=sm?51:36; ctx.fillStyle=INK; ctx.fillRect(x-4,y-4,w+8,19); ctx.fillStyle=CREAM; ctx.fillRect(x-1.5,y-1.5,w+3,14); ctx.fillStyle='#35264f'; ctx.fillRect(x,y,w,11); ctx.fillStyle=b.ph===2?'#ff2038':'#8a5cff'; ctx.fillRect(x,y,w*b.hp/b.max,11); ctx.fillStyle=INK; ctx.fillRect(x+w/2-1.5,y,3,11); if(!sm) txt('KRAK’ENCRE',W/2,y-7,17,'#fff','center'); }
    else if(G.ph==='wave'||G.ph==='clear') for(i=0;i<=WAVES.length;i++){ var n=WAVES.length, px=(sm?W-62-(n+1)*20:W/2-(n+1)*13)+i*(sm?20:26), done=i<G.wave||i===G.wave&&G.ph==='clear'; ctx.fillStyle=INK; ctx.fillRect(px-2,18,sm?18:24,20); ctx.fillStyle=i===n?'#ff2d55':done?YEL:i===G.wave?'#fff':'#5a4b78'; ctx.fillRect(px+1,21,sm?12:18,14); }
    /* flèches vers les ennemis hors de l'écran */
    foeList().forEach(function(e){ var x=(e.x-cam.x)*Z, y=(e.y-20-cam.y)*Z, l=16, r=W-16, t=52, d=H-(touch&&H>W?ins.b*.72:16); if(x>l-8&&x<r+8&&y>t-20&&y<d+16) return; var cx=clamp(x,l,r), cy=clamp(y,t,d), a=Math.atan2(y-cy,x-cx); ctx.save(); ctx.translate(cx,cy); ctx.rotate(a); ctx.fillStyle='#ff2038'; ctx.strokeStyle=INK; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(10,0); ctx.lineTo(-7,-9); ctx.lineTo(-3,0); ctx.lineTo(-7,9); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore(); });
    if(G.ph!=='dead' && G.ph!=='win' || !G.over){
      if(touch){
        if(joy){ ctx.globalAlpha=.55; ctx.strokeStyle=INK; ctx.lineWidth=9; ctx.beginPath(); ctx.arc(joy.x0,joy.y0,46,0,T); ctx.stroke(); ctx.strokeStyle=CREAM; ctx.lineWidth=4; ctx.stroke(); ctx.globalAlpha=.9; ctx.fillStyle=INK; ctx.beginPath(); ctx.arc(joy.x,joy.y,25,0,T); ctx.fill(); ctx.fillStyle=CREAM; ctx.beginPath(); ctx.arc(joy.x,joy.y,21,0,T); ctx.fill(); ctx.globalAlpha=1; }
        else { ctx.globalAlpha=.35; ctx.strokeStyle=CREAM; ctx.lineWidth=4; ctx.beginPath(); ctx.arc(W>H?96:82,H-(W>H?84:104),44,0,T); ctx.stroke(); ctx.globalAlpha=1; }
        btns.forEach(function(q){ button(q.k,q.x,q.y,q.r,NAME[q.k],!!q.on); });
        if(G.wave===0 && G.ph==='wave' && G.t<14){ if(G.tuto.mv<260) txt('GLISSE TON POUCE',W>H?96:82,H-(W>H?140:162),17,'#fff','center'); if(G.tuto.sh<4) txt('MAINTIENS POUR TIRER',Math.min(btns[0].x,W-72),btns[3].y-btns[3].r-16,17,'#fff','center'); }
      } else {
        var K4=[['trait','CLIC'],['dash','ESPACE'],['gomme','CLIC DROIT'],['boum','E']], x0=W/2-3*41; K4.forEach(function(q,k){ button(q[0],x0+k*82,H-34,23,'',q[0]==='trait'&&mouse.down); txt(q[1],x0+k*82,H-62,16,'#fff','center'); });
        if(G.wave===0 && G.ph==='wave' && G.tuto.mv<260 && G.t<14) txt('BOUGE AVEC Z Q S D OU LES FLÈCHES, VISE AVEC LA SOURIS',W/2,H-86,19,'#fff','center');
        ctx.strokeStyle=INK; ctx.lineWidth=5; ctx.beginPath(); ctx.arc(mouse.x,mouse.y,11,0,T); ctx.stroke(); ctx.strokeStyle=YEL; ctx.lineWidth=2.4; ctx.stroke(); ctx.fillStyle=YEL; ctx.fillRect(mouse.x-1.5,mouse.y-1.5,3,3);
      }
    }
    if(G.ban){ var B=G.ban, u=B.t, al=u<.18?u/.18:u>B.T-.35?(B.T-u)/.35:1, fs=Math.min(78,W*.135), yy=H*(W>H?.34:.3); ctx.save(); ctx.globalAlpha=clamp(al,0,1); ctx.translate(W/2+(1-clamp(u/.18,0,1))*-60,yy); ctx.rotate(-.04); ctx.fillStyle=RED; ctx.fillRect(-W,-fs*.82,W*2,fs*(B.b?1.62:1.12)); ctx.fillStyle=INK; ctx.fillRect(-W,-fs*.9,W*2,5); ctx.fillRect(-W,fs*(B.b?.8:.3),W*2,5); txt(B.a,0,fs*.1,fs,'#fff','center','"Bangers",sans-serif'); if(B.b) txt(B.b,0,fs*.6,fs*.36,YEL,'center'); ctx.restore(); }
  }

  /* ===================== COMMANDES ===================== */
  var keys={}, mouse={x:0,y:0,down:false}, pend={dash:false,gomme:false,boum:false,boumAt:null}, inp={mx:0,my:0,aim:null,fire:false,dash:false,gomme:false,boum:false,boumAt:null};
  function toWorld(x, y){ return {x:cam.x+x/Z, y:cam.y+y/Z}; }
  function input(){
    var P=G.P; inp.mx=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0); inp.my=(keys.KeyS||keys.ArrowDown?1:0)-(keys.KeyW||keys.ArrowUp?1:0); inp.aim=null; inp.fire=false;
    if(touch){ if(joy){ var dx=joy.x-joy.x0, dy=joy.y-joy.y0, d=hyp(dx,dy); if(d>7){ var q=Math.min(1,(d-4)/30); inp.mx=dx/d*q; inp.my=dy/d*q; } } btns.forEach(function(b){ if(b.k==='trait' && b.on){ inp.fire=true; if(b.a!==null) inp.aim=b.a; } }); }
    else { var w=toWorld(mouse.x,mouse.y); inp.aim=Math.atan2(w.y+LIFT-P.y,w.x-P.x); inp.fire=mouse.down; }
    inp.dash=pend.dash; inp.gomme=pend.gomme; inp.boum=pend.boum; inp.boumAt=pend.boumAt; pend.dash=pend.gomme=pend.boum=false; pend.boumAt=null; return inp;
  }
  function playing(){ return G && !paused && !G.over && G.ph!=='boon' && el.title.hidden; }
  function boumCursor(){ var P=G.P, w=toWorld(mouse.x,mouse.y), dx=w.x-P.x, dy=w.y+LIFT-P.y, d=hyp(dx,dy)||1, k=Math.min(1,430/d); return {x:P.x+dx*k,y:P.y+dy*k}; }
  function setTouch(v){ if(touch!==v){ touch=v; root.classList.toggle('mg-touch',v); resize(); } }
  function bindInput(){
    window.addEventListener('keydown',function(e){ if(e.repeat && playing()){ e.preventDefault(); return; } if(e.code==='Escape' || e.code==='KeyP'){ if(G && !G.over && el.title.hidden && G.ph!=='boon') pause(!paused); return; }
      if(G && G.ph==='boon' && !el.boon.hidden){ var n={Digit1:0,Digit2:1,Digit3:2,Numpad1:0,Numpad2:1,Numpad3:2}[e.code]; if(n!==undefined && G.offer[n]) choose(G.offer[n]); return; }
      if(!playing()) return; keys[e.code]=true; if(e.code==='Space'||e.code==='ShiftLeft') pend.dash=true; if(e.code==='KeyE'){ pend.boum=true; pend.boumAt=boumCursor(); } if(e.code==='KeyR'||e.code==='KeyF') pend.gomme=true; if(/^(Space|Arrow)/.test(e.code)) e.preventDefault(); });
    window.addEventListener('keyup',function(e){ keys[e.code]=false; });
    window.addEventListener('blur',function(){ keys={}; mouse.down=false; });
    document.addEventListener('visibilitychange',function(){ if(document.hidden && playing()) pause(true); });
    canvas.addEventListener('contextmenu',function(e){ e.preventDefault(); });
    canvas.addEventListener('pointerdown',function(e){
      e.preventDefault(); if(!G) return; setTouch(e.pointerType!=='mouse'); var x=e.clientX-box.left, y=e.clientY-box.top; if(!playing()) return;
      try{ canvas.setPointerCapture(e.pointerId); }catch(x2){}
      if(!touch){ mouse.x=x; mouse.y=y; if(e.button===2) pend.gomme=true; else mouse.down=true; return; }
      var hit=null, bd=1e9; btns.forEach(function(b){ var d=hyp(x-b.x,y-b.y)-b.r; if(d<14 && d<bd && b.id===undefined){ bd=d; hit=b; } });
      if(hit){ hit.id=e.pointerId; hit.on=true; hit.sx=x; hit.sy=y; hit.a=null; hit.at=null; if(hit.k==='dash') pend.dash=true; else if(hit.k==='gomme') pend.gomme=true; if(hit.k==='boum'||hit.k==='trait') btnAim=hit; }
      else if(!joy && x<W*.58) joy={id:e.pointerId,x0:x,y0:y,x:x,y:y};
    });
    canvas.addEventListener('pointermove',function(e){
      var x=e.clientX-box.left, y=e.clientY-box.top; if(e.pointerType==='mouse'){ if(!touch){ mouse.x=x; mouse.y=y; } return; }
      if(joy && joy.id===e.pointerId){ joy.x=x; joy.y=y; var dx=x-joy.x0, dy=y-joy.y0, d=hyp(dx,dy); if(d>46){ joy.x0=x-dx/d*46; joy.y0=y-dy/d*46; } return; }
      btns.forEach(function(b){ if(b.id!==e.pointerId || !G) return; var dx=x-b.sx, dy=y-b.sy, d=hyp(dx,dy); if(b.k==='trait') b.a=d>20?Math.atan2(dy,dx):b.a!==null&&d<12?null:b.a; else if(b.k==='boum'){ if(d>18){ var q=Math.min(1,(d-12)/74)*430; b.at={x:clamp(G.P.x+dx/d*q,10,G.A.w-10),y:clamp(G.P.y+dy/d*q,10,G.A.h-10)}; } else b.at=null; } });
    });
    function up(e){ if(e.pointerType==='mouse'){ if(e.button!==2) mouse.down=false; return; } if(joy && joy.id===e.pointerId) joy=null; btns.forEach(function(b){ if(b.id!==e.pointerId) return; if(b.k==='boum' && e.type!=='pointercancel' && playing()){ pend.boum=true; pend.boumAt=b.at; } b.id=undefined; b.on=false; b.a=null; b.at=null; if(btnAim===b) btnAim=null; }); }
    canvas.addEventListener('pointerup',up); canvas.addEventListener('pointercancel',up);
    /* iPhone : ni zoom au double appui, ni défilement pendant le jeu */
    canvas.addEventListener('touchstart',function(e){ e.preventDefault(); },{passive:false}); canvas.addEventListener('touchmove',function(e){ e.preventDefault(); },{passive:false});
  }
  function dropInput(){ joy=null; btnAim=null; keys={}; mouse.down=false; pend.dash=pend.gomme=pend.boum=false; btns.forEach(function(b){ b.id=undefined; b.on=false; b.a=null; b.at=null; }); }

  /* ===================== MENUS ===================== */
  function show(e, v){ e.hidden=!v; root.classList.toggle('mg-menu', !el.title.hidden||!el.boon.hidden||!el.pause.hidden||!el.end.hidden); }
  function iconEl(k){ var c=document.createElement('canvas'), s=K.icons[k]; c.width=s.c.width; c.height=s.c.height; c.getContext('2d').drawImage(s.c,0,0); return c; }
  function offer(){
    var L=BOONS.filter(function(b){ return !G.bo[b.k]; }), out=[], used={}; while(out.length<3 && L.length){ var i=Math.floor(rnd()*L.length), b=L.splice(i,1)[0]; if(used[b.ic] && L.some(function(q){ return !used[q.ic]; })) { continue; } used[b.ic]=1; out.push(b); }
    G.offer=out; dropInput(); if(!el.boon) return; el.cards.textContent=''; el.boonSub.textContent=G.free ? 'Départ direct au boss : encore '+G.free+' bonus à prendre' : G.wave>=WAVES.length-1 ? 'Le boss arrive juste après. Choisis bien.' : 'Tu récupères aussi un cœur.';
    out.forEach(function(b,i){ var c=document.createElement('button'), h=document.createElement('b'), p=document.createElement('span'), n=document.createElement('i'); c.type='button'; c.className='mg-card mg-c-'+b.ic; c.style.animationDelay=(i*70)+'ms'; h.textContent=b.n; p.textContent=b.t; n.textContent=NAME[b.ic]||'VIE'; c.append(iconEl(b.ic),n,h,p); c.addEventListener('click',function(){ choose(b); }); el.cards.append(c); }); show(el.boon,true);
  }
  function choose(b){ if(!G || G.ph!=='boon' || G.bo[b.k]) return; G.bo[b.k]=1; G.boList.push(b); if(b.k==='coeur'){ G.P.max++; G.P.hp=G.P.max; } sfx.pick(); if(G.free && --G.free>0){ offer(); return; } G.free=0; if(el.boon) show(el.boon,false); G.P.inv=1; G.st.start=G.st.start||0; nextWave(); }
  function pause(v){ paused=v; dropInput(); show(el.pause,v); if(v){ el.fps.textContent=fpsText(); syncSound(); } last=0; }
  function fps(){ return G && G.ftime>1 ? Math.round(G.frames/G.ftime) : 0; }
  function fpsText(){ var f=fps(); return f ? 'Fluidité : '+f+' images par seconde'+(Q<1?' (netteté réduite à '+Math.round(Q*100)+' %)':'') : ''; }
  function mmss(t){ t=Math.round(t); return t<60 ? t+' s' : Math.floor(t/60)+' min '+('0'+t%60).slice(-2)+' s'; }
  function finish(win){
    G.over=true; dropInput(); if(!el.end) return; var b=G.boss, best=null, k='mage_proto_best'; el.end.classList.toggle('win',win);
    el.endT.textContent=win?'POINT FINAL !':'RATURÉ !'; el.endS.textContent=win ? (G.st.hits===0?'Sans une seule rature. Impressionnant.':'KRAK’ENCRE est retourné dans son encrier.') : b ? 'Il restait '+Math.max(1,Math.round(b.hp/b.max*100))+' % de vie à KRAK’ENCRE.' : 'Tu es tombé à la case '+(G.wave+1)+' sur '+WAVES.length+'.';
    if(win && !G.fromBoss){ try{ best=parseFloat(localStorage.getItem(k))||null; if(!best || G.t<best){ localStorage.setItem(k,String(G.t)); best=G.t; } }catch(e){} }
    var L=[['Temps',mmss(G.t)],['Ennemis effacés',String(G.st.kills)],['Coups reçus',String(G.st.hits)]]; if(best) L.push(['Meilleur temps',mmss(best)]); el.stats.textContent=''; L.forEach(function(q){ var li=document.createElement('li'), a=document.createElement('span'), c=document.createElement('b'); a.textContent=q[0]; c.textContent=q[1]; li.append(a,c); el.stats.append(li); });
    el.endF.textContent=fpsText(); el.toBoss.hidden=!(b && !win); show(el.end,true); music('lounge');
  }
  function start(o){ dropInput(); paused=false; newRun(o); G.fromBoss=!!(o&&o.boss); show(el.title,false); show(el.end,false); show(el.pause,false); show(el.boon,false); music('heist'); last=0; if(!looping){ looping=true; requestAnimationFrame(loop); } }
  function home(){ G=null; paused=false; show(el.end,false); show(el.pause,false); show(el.boon,false); show(el.title,true); titleArt(); music('lounge'); }
  function syncSound(){ if(!AU) return; el.snd.textContent=AU.isMuted()?'Son : non':'Son : oui'; el.mus.textContent=AU.isMusicOn()?'Musique : oui':'Musique : non'; }

  /* illustration de l'écran-titre, peinte avec les mêmes dessins */
  function titleArt(){
    var c=el.art, s=Math.min(2,DPR), w=W, h=H, g; if(!w||!h) return; c.width=w*s; c.height=h*s; g=c.getContext('2d'); g.scale(s,s); g.lineJoin='round'; g.lineCap='round'; var land=w>h*1.05, u=land?h/640:Math.min(w/400,h/760), R=ART.rng(9), i;
    var full=ART.pic(land?'titre_paysage':'titre_portrait'); if(full){ var fk=Math.max(w/full.width,h/full.height); g.drawImage(full,(w-full.width*fk)/2,(h-full.height*fk)/2,full.width*fk,full.height*fk); return; }
    g.fillStyle='#fbf1d9'; g.fillRect(0,0,w,h); ART.dots(g,0,0,w,h*.75,13*u,function(x,y){ return Math.max(0,1-(y/h)*1.35)*6*u; },'#bcd3ff');
    /* rayons derrière le boss */
    var bx=land?w*.69:w*.5, by=land?h*.86:h*.62, k=land?u*2.7:u*1.95; g.save(); g.translate(bx,by-80*k); for(i=0;i<26;i++){ var a=i/26*T+R()*.1; g.fillStyle=i%2?'#ffe600':'#ffc21a'; g.beginPath(); g.moveTo(0,0); g.lineTo(Math.cos(a)*170*k,Math.sin(a)*170*k); g.lineTo(Math.cos(a+.12)*150*k,Math.sin(a+.12)*150*k); g.fill(); } g.restore();
    /* mer d'encre */
    function sea(y,col,amp,ph){ g.fillStyle=col; g.beginPath(); g.moveTo(0,h); for(var x=0;x<=w+8;x+=8) g.lineTo(x,y+Math.sin(x/(46*u)+ph)*amp+Math.sin(x/(19*u)+ph*2)*amp*.35); g.lineTo(w,h); g.fill(); }
    sea(by-26*k,'#6f52c8',9*u,1); g.save(); g.translate(bx,by); g.scale(k,k); [[-.5,150,1],[Math.PI+.5,150,-1],[-1.02,168,1],[Math.PI+1.02,168,-1]].forEach(function(q,j){ var P2=[]; for(var n=0;n<=12;n++){ var d=30+q[1]*n/12, m=Math.sin(n*.55+j)*n*1.5*q[2]; P2.push(Math.cos(q[0])*d-Math.sin(q[0])*m, -10+Math.sin(q[0])*d+Math.cos(q[0])*m-Math.pow(Math.max(0,n-8),2)*1.6); } ART.tentacle(g,P2,17,4.5,false,q[2]); }); g.restore();
    var kr=ART.sticker((function(){ var o=ART.mk(164,194,82,172,k*s); ART.kraken(o.g); return o; })(),4); g.save(); g.translate(bx,by); g.scale(k,k); g.drawImage(kr.c,-82,-172,164,194); g.restore();
    sea(by-4*k,'#3f2a78',8*u,2.4); sea(by+9*k,'#1d1430',8*u,4);
    /* le magicien au premier plan, sur une feuille qui flotte */
    var mx=land?w*(h<=460?.5:.445):w*.24, my=land?h*.95:h*.735, mk=land?u*2.5:u*1.75; g.save(); g.translate(mx,my); g.scale(mk,mk); g.fillStyle=INK; g.beginPath(); g.moveTo(-50,2); g.lineTo(34,-9); g.lineTo(52,9); g.lineTo(-32,22); g.closePath(); g.lineWidth=5; g.strokeStyle=INK; g.stroke(); g.fillStyle='#fff'; g.fill(); g.strokeStyle='#9fc0ff'; g.lineWidth=1.6; g.beginPath(); g.moveTo(-36,6); g.lineTo(34,-3); g.moveTo(-31,12); g.lineTo(39,3); g.moveTo(-26,17); g.lineTo(20,11); g.stroke();
    var ma=ART.sticker((function(){ var o=ART.mk(84,92,46,82,mk*s); ART.mage(o.g,{lag:6,breath:0}); return o; })(),2.6), pe=ART.sticker((function(){ var o=ART.mk(96,40,58,20,mk*s); ART.pen(o.g); return o; })(),2.2); g.drawImage(ma.c,-46,-78,84,92); g.translate(17,-20); g.rotate(-.62); g.drawImage(pe.c,-58,-20,96,40); g.restore();
  }

  /* ===================== MISE EN PLACE ===================== */
  var box={left:0,top:0}, builtFor=0;
  function resize(){
    var r=root.getBoundingClientRect(), nw=Math.max(200,Math.round(r.width)), nh=Math.max(200,Math.round(r.height)); box=r; W=nw; H=nh; DPR=Math.min(2,window.devicePixelRatio||1);
    Z=touch ? (H>W ? W/476 : H/440) : Math.min(W/1080,H/770); if(!touch && H>W) Z=Math.min(W/690,H/1010); Z=Z0=clamp(Z,.5,1.7);
    canvas.width=Math.round(W*DPR*Q); canvas.height=Math.round(H*DPR*Q); layout(); var want=Math.min(3,Z*DPR); if(!K || Math.abs(builtFor-want)/want>.12){ K=ART.build(want); builtFor=want; } cam.x=cam.y=NaN; if(G) follow(0); if(el.title && !el.title.hidden) titleArt();
  }
  function setQ(q){ Q=q; canvas.width=Math.round(W*DPR*Q); canvas.height=Math.round(H*DPR*Q); }
  var acc=0, cnt=0, hold=0;
  function loop(now){
    if(!G){ looping=false; return; } requestAnimationFrame(loop); var raw=last?(now-last)/1000:1/60; last=now; if(paused || G.ph==='boon' || document.hidden){ render(0); return; }
    if(raw<.25){ G.frames++; G.ftime+=raw; acc+=raw; cnt++; if(cnt>=50){ var av=acc/cnt; acc=0; cnt=0; if(hold>0) hold--; else if(av>1/46 && Q>.55){ setQ(Q>.9?.8:Q>.7?.65:.5); hold=1; } } }
    var dt=Math.min(raw,1/18), n=Math.max(1,Math.ceil(dt*62)); for(var i=0;i<n;i++) step(dt/n); if(G) render(dt);
  }
  function mount(r){
    root=r; canvas=r.querySelector('canvas.mg-cv'); ctx=canvas.getContext('2d',{alpha:false}); var q=function(s){ return r.querySelector(s); };
    el={title:q('.mg-title'),art:q('.mg-art'),boon:q('.mg-boon'),cards:q('.mg-cards'),boonSub:q('.mg-boon p'),pause:q('.mg-pause'),fps:q('.mg-fps'),end:q('.mg-end'),endT:q('.mg-end h2'),endS:q('.mg-end p'),endF:q('.mg-endfps'),stats:q('.mg-stats'),toBoss:q('.mg-retryboss'),snd:q('.mg-snd'),mus:q('.mg-mus')};
    try{ calm=matchMedia('(prefers-reduced-motion: reduce)').matches; touch=matchMedia('(pointer: coarse)').matches; }catch(e){} r.classList.toggle('mg-touch',touch);
    function on(s, fn){ r.querySelectorAll(s).forEach(function(b){ b.addEventListener('click',fn); }); }
    on('.mg-play',function(){ start(); }); on('.mg-boss',function(){ start({boss:true}); }); on('.mg-retryboss',function(){ start({boss:true}); }); on('.mg-home',home); on('.mg-resume',function(){ pause(false); }); on('.mg-pausebtn',function(){ if(G && !G.over && G.ph!=='boon') pause(true); });
    on('.mg-snd',function(){ AU.setMuted(!AU.isMuted()); syncSound(); }); on('.mg-mus',function(){ AU.setMusicOn(!AU.isMusicOn()); syncSound(); });
    on('.mg-full',function(){ var d=document; try{ if(d.fullscreenElement) d.exitFullscreen(); else { var p=r.requestFullscreen({navigationUI:'hide'}); if(p&&p.catch) p.catch(function(){}); } }catch(e){} }); if(!r.requestFullscreen) r.querySelectorAll('.mg-full').forEach(function(b){ b.hidden=true; });
    bindInput(); if(window.ResizeObserver) new ResizeObserver(resize).observe(r); else window.addEventListener('resize',resize); window.addEventListener('scroll',function(){ box=root.getBoundingClientRect(); });
    var fonts=document.fonts&&document.fonts.load ? Promise.race([Promise.all(['40px Bangers','20px "Bebas Neue"','16px Oswald'].map(function(f){ return document.fonts.load(f,'AÉ!'); })), new Promise(function(ok){ setTimeout(ok,3500); })]).catch(function(){}) : Promise.resolve();
    return Promise.all([fonts,ART.loadImages()]).then(function(){ K=null; resize(); show(el.title,true); r.classList.add('mg-ready'); music('lounge'); });
  }
  CG.mage={ mount:mount, start:start, _:{ g:function(){ return G; }, step:step, render:render, newRun:newRun, choose:choose, seed:function(s){ var f=ART.rng(s); rnd=f; }, cfg:function(o){ if(o.w){ W=o.w; H=o.h; } }, inStrip:inStrip, setTouch:setTouch, q:function(){ return Q; }, foes:foeList, view:function(){ return {W:W,H:H,Z:Z,cam:cam,ins:ins,btns:btns}; } } };
})();
