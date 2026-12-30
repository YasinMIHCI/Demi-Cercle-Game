/* BATTLE BOTS — OXYDE, le boss du chapitre 3 : son dessin (deux formes) et tout ce qui s'affiche autour.

   Rien n'est décidé ici : l'hôte choisit un « cataclysme » au début du tour (bossTurn dans js/bots.js),
   l'annonce à tout le monde, et la simulation l'exécute. Ce fichier dessine :
   - body(c, type, w, h, col, t, now) : le dragon mécanique OXYDE (« oxyde ») et sa mutation à trois têtes
     (« omega »), tournés vers la droite ; couleurs dans SKIN ;
   - tell(c, ct, now, env)            : l'annonce du cataclysme pendant la visée (où ça va frapper, où s'abriter) ;
   - armor / hot, sw, bomb, crusher, magnet, beam : ce qui reste à l'écran pendant le combat.
   MOVES : nom, consigne et bruit de chaque cataclysme. Coordonnées du monde : 960 x 540. */
(function(){
  'use strict';
  var CG=window.CG, W=960, H=540;
  var DISPLAY='"Bebas Neue", Oswald, sans-serif';

  /* ---------- les cataclysmes ---------- */
  var MOVES={
    rain:  {ico:'🚀', name:'PLUIE DE MISSILES', tip:'Cours dans une zone verte, ou sous un toit.', snd:'siren'},
    bolts: {ico:'🔩', name:'PLUIE DE BOULONS', tip:'Quitte la zone rouge.', snd:'siren'},
    charge:{ico:'🐂', name:'CHARGE BLINDÉE', tip:'Sors de la bande rouge.', snd:'siren'},
    tide:  {ico:'🔥', name:'MARÉE DE MÉTAL', tip:'Monte au-dessus de la ligne.', snd:'siren'},
    beams: {ico:'🐉', name:'SOUFFLE ARDENT', tip:'Ne reste pas dans un jet de feu.', snd:'siren'},
    omega: {ico:'☢️', name:'RAYON OMÉGA', tip:'Il touche TOUT. Un seul abri : le dôme du Baron.', snd:'siren'},
    crack: {ico:'💔', name:'FRACTURE', tip:'Le sol rouge va tomber. Change de place.', snd:'siren'},
    wave:  {ico:'🌊', name:'ONDE DE CHOC', tip:'Saute ! Haut !', snd:'siren'},
    hole:  {ico:'🕳️', name:'IMPLOSION', tip:'Fuis le centre.', snd:'siren'}
  };

  function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }
  function poly(c, p){ c.beginPath(); for(var i=0;i<p.length;i+=2){ if(i) c.lineTo(p[i],p[i+1]); else c.moveTo(p[i],p[i+1]); } c.closePath(); }
  /* ---------- le corps ---------- */
  /* l'œil : le même que la rosace de sa cathédrale */
  function eye(c, x, y, rx, ry, iris, open){
    ry*=open; c.save(); c.shadowColor=iris; c.shadowBlur=8; c.fillStyle='#ffe07a'; c.beginPath(); c.ellipse(x,y,rx,Math.max(0.5,ry),0.12,0,7); c.fill(); c.restore();
    c.strokeStyle='#000'; c.lineWidth=1.1; c.beginPath(); c.ellipse(x,y,rx,Math.max(0.5,ry),0.12,0,7); c.stroke();
    if(ry<0.9) return;
    c.fillStyle=iris; c.beginPath(); c.ellipse(x+rx*0.12,y,ry*0.82,ry*0.86,0,0,7); c.fill(); c.fillStyle='#14060a'; c.beginPath(); c.ellipse(x+rx*0.12,y,ry*0.25,ry*0.85,0,0,7); c.fill();
  }
  function blink(now, k){ var q=(now/1000+k)%4.3; return q<0.14 ? Math.abs(q-0.07)/0.07 : 1; }
  function bez(p, t){ var u=1-t; return [u*u*u*p[0]+3*u*u*t*p[2]+3*u*t*t*p[4]+t*t*t*p[6], u*u*u*p[1]+3*u*u*t*p[3]+3*u*t*t*p[5]+t*t*t*p[7]]; }
  /* cou ou queue : des anneaux d'armure le long d'une courbe, une crête par-dessus */
  function spine(c, p, n, r0, r1, K, crest, up){
    var i, q, a, q2, r, pts=[]; for(i=0;i<=n;i++) pts.push(bez(p,i/n));
    if(crest) for(i=1;i<n;i++){ q=pts[i]; q2=pts[i+1]; a=Math.atan2(q2[1]-q[1],q2[0]-q[0])-Math.PI/2*up; r=r0+(r1-r0)*i/n; c.fillStyle=K.spike; c.strokeStyle='#000'; c.lineWidth=1.1;
      var bx=q[0]+Math.cos(a)*r*0.7, by=q[1]+Math.sin(a)*r*0.7, tx=Math.cos(a+Math.PI/2), ty=Math.sin(a+Math.PI/2), hh=crest*(0.7+0.45*(i%2)); poly(c,[bx-tx*2.6,by-ty*2.6,bx+Math.cos(a)*hh-tx*up*2.4,by+Math.sin(a)*hh-ty*up*2.4,bx+tx*2.6,by+ty*2.6]); c.fill(); c.stroke(); }
    c.strokeStyle='#000'; c.lineCap='round'; for(i=0;i<n;i++){ r=r0+(r1-r0)*i/n; c.lineWidth=r*2+2.6; c.beginPath(); c.moveTo(pts[i][0],pts[i][1]); c.lineTo(pts[i+1][0],pts[i+1][1]); c.stroke(); }
    for(i=0;i<n;i++){ r=r0+(r1-r0)*i/n; c.strokeStyle=i%2 ? K.plate : K.body; c.lineWidth=r*2; c.beginPath(); c.moveTo(pts[i][0],pts[i][1]); c.lineTo(pts[i+1][0],pts[i+1][1]); c.stroke(); }
    if(K.vein) for(i=1;i<n;i++){ q=pts[i]; r=(r0+(r1-r0)*i/n)*0.36; c.fillStyle=K.vein; c.beginPath(); c.arc(q[0],q[1],r,0,7); c.fill(); }
    return pts[n];
  }
  /* aile de chauve-souris mécanique : épaule en (0,0), trois doigts, membrane en festons */
  function wing(c, s, flap, K, torn, now){
    c.save(); c.rotate(flap); c.scale(s,s); c.lineJoin='round';
    var e=[-9,-27], f=[[-35,-43],[-50,-24],[-46,-3]];
    c.beginPath(); c.moveTo(0,0); c.lineTo(e[0],e[1]); c.lineTo(f[0][0],f[0][1]); c.quadraticCurveTo(-37,-30,f[1][0],f[1][1]); c.quadraticCurveTo(-38,-14,f[2][0],f[2][1]); c.quadraticCurveTo(-28,-7,-17,4); c.quadraticCurveTo(-10,-1,0,0); c.closePath();
    var g=c.createLinearGradient(-8,-20,-46,-20); g.addColorStop(0,K.mem0); g.addColorStop(1,K.mem1); c.fillStyle=g; c.fill(); c.strokeStyle='#000'; c.lineWidth=2; c.stroke();
    /* nervures : l'aile laisse passer la fournaise */
    c.strokeStyle=K.glow; c.globalAlpha*=0.55; c.lineWidth=0.9; [[-22,-30,-41,-32],[-20,-17,-44,-14],[-14,-10,-32,-1]].forEach(function(l){ c.beginPath(); c.moveTo(e[0]+2,e[1]+6); c.quadraticCurveTo(l[0],l[1],l[2],l[3]); c.stroke(); }); c.globalAlpha/=0.55;
    if(torn){ c.save(); c.globalCompositeOperation='source-over'; c.fillStyle=K.hole; [[-32,-27,4.4],[-37,-12,3.4],[-21,-9,2.8]].forEach(function(h){ c.beginPath(); for(var i=0;i<7;i++){ var a=i*0.9, r=h[2]*(i%2 ? 0.6 : 1.15); c.lineTo(h[0]+Math.cos(a)*r,h[1]+Math.sin(a)*r); } c.closePath(); c.fill(); c.strokeStyle=K.glow; c.lineWidth=1; c.stroke(); }); c.restore(); }
    /* os */
    function bone(x0,y0,x1,y1,w){ c.strokeStyle='#000'; c.lineWidth=w+2.2; c.lineCap='round'; c.beginPath(); c.moveTo(x0,y0); c.lineTo(x1,y1); c.stroke(); c.strokeStyle=K.bone; c.lineWidth=w; c.beginPath(); c.moveTo(x0,y0); c.lineTo(x1,y1); c.stroke(); }
    f.forEach(function(q, i){ bone(e[0],e[1],q[0],q[1],2.6-i*0.5); }); bone(0,0,e[0],e[1],4.4);
    c.fillStyle='#000'; c.beginPath(); c.arc(e[0],e[1],4,0,7); c.fill(); c.fillStyle=K.glow; c.beginPath(); c.arc(e[0],e[1],2.1,0,7); c.fill();
    c.fillStyle=K.spike; c.strokeStyle='#000'; c.lineWidth=1.2; poly(c,[e[0]-3,e[1]-2,e[0]+2,e[1]-12,e[0]+4,e[1]-1]); c.fill(); c.stroke();
    c.restore();
  }
  /* patte : cuisse, tibia, trois griffes */
  function leg(c, x, y, kx, ky, fx, K, far){
    var fy=20; c.lineCap='round'; c.lineJoin='round';
    [['#000',2.6],[far ? K.far : K.plate,0]].forEach(function(o){ c.strokeStyle=o[0]; c.lineWidth=8.4+o[1]; c.beginPath(); c.moveTo(x,y); c.lineTo(kx,ky); c.stroke(); c.lineWidth=5+o[1]; c.beginPath(); c.moveTo(kx,ky); c.lineTo(fx,fy-2.6); c.stroke(); });
    c.fillStyle='#000'; c.beginPath(); c.arc(kx,ky,3.1,0,7); c.fill(); c.fillStyle=far ? '#000' : K.glow; c.beginPath(); c.arc(kx,ky,1.6,0,7); c.fill();
    c.fillStyle=K.spike; c.strokeStyle='#000'; c.lineWidth=1.1; for(var i=0;i<3;i++){ poly(c,[fx-4+i*3.4,fy-4.4,fx+0.4+i*3.4,fy-4.4,fx+1.4+i*4.2,fy]); c.fill(); c.stroke(); }
  }
  var FLAT=false;                        /* autocollant (écran VS, BD) : ni lueur ni fumée autour du dragon */
  /* tête : museau vers la droite, cornes vers l'arrière, gueule entrouverte sur la fournaise */
  function head(c, x, y, s, rot, K, now, id, dead){
    var jaw=dead ? 0.1 : 0.2+0.1*Math.sin(now/520+id*2);
    c.save(); c.translate(x,y); c.rotate(rot); c.scale(s,s); c.lineJoin='round'; c.strokeStyle='#000'; c.lineWidth=1.7;
    /* corne du fond */
    c.fillStyle=K.hornFar; c.beginPath(); c.moveTo(-3,-6); c.quadraticCurveTo(-15,-9,-19,-21); c.quadraticCurveTo(-8,-15,2,-8); c.closePath(); c.fill(); c.stroke();
    /* mâchoire du bas */
    c.save(); c.translate(-3,3); c.rotate(jaw); c.fillStyle=K.body; poly(c,[-4,-1,6,1,19,-0.6,20.5,1.8,14,5.4,2,6.4,-5,4]); c.fill(); c.stroke();
    c.fillStyle='#fff'; c.lineWidth=0.8; for(var i=0;i<4;i++){ poly(c,[8+i*2.9,0.6-i*0.2,9.4+i*2.9,-3.2,10.6+i*2.9,0.5-i*0.2]); c.fill(); c.stroke(); } c.restore();
    /* la gorge rougeoie */
    c.save(); if(!dead){ c.shadowColor=K.glow; c.shadowBlur=9; } c.fillStyle=dead ? '#241418' : K.throat; poly(c,[-4,2,15,2.4,10,5.4,-1,6]); c.fill(); c.restore();
    /* crâne */
    c.lineWidth=1.7; c.fillStyle=K.body; poly(c,[-8,3.4,-9,-4,-3,-9,5,-7.6,12,-4,20,-2.4,22,0.4,20,3,8,3.4]); c.fill(); c.stroke();
    c.fillStyle=K.plate; poly(c,[-3,-9,5,-7.6,12,-4,20,-2.4,12,-1.4,3,-4,-6,-3.6]); c.fill(); c.lineWidth=1.1; c.stroke();
    c.fillStyle='#fff'; c.lineWidth=0.8; for(i=0;i<5;i++){ poly(c,[6+i*3,3,7.4+i*3,6.4,8.8+i*3,3]); c.fill(); c.stroke(); }
    c.fillStyle='#000'; c.beginPath(); c.ellipse(18.4,-0.9,1.5,0.8,-0.2,0,7); c.fill();
    /* fumerolle des naseaux */
    if(!dead && K.smoke && !FLAT){ var f=(now/1300+id*0.4)%1; c.globalAlpha*=0.5*(1-f); c.fillStyle=K.smoke; c.beginPath(); c.arc(20+f*6,-3-f*9,1.4+f*3.6,0,7); c.fill(); c.globalAlpha/=0.5*(1-f)||1; }
    /* corne de devant, joues hérissées */
    c.lineWidth=1.7; c.fillStyle=K.horn; c.beginPath(); c.moveTo(-7,-3); c.quadraticCurveTo(-22,-5,-28,-17); c.quadraticCurveTo(-14,-13,-1,-8.4); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle='rgba(0,0,0,0.4)'; c.lineWidth=0.9; [[-11,-5.4,-12,-10],[-16,-7.6,-15.6,-12]].forEach(function(l){ c.beginPath(); c.moveTo(l[0],l[1]); c.lineTo(l[2],l[3]); c.stroke(); });
    c.strokeStyle='#000'; c.lineWidth=1.2; c.fillStyle=K.spike; poly(c,[-7,1,-15,4,-7,5]); c.fill(); c.stroke();
    if(dead){ c.strokeStyle=K.glow; c.lineWidth=1.4; c.beginPath(); c.moveTo(-1,-3.6); c.lineTo(5,-1.6); c.moveTo(-1,-1.6); c.lineTo(5,-3.6); c.stroke(); } else eye(c,1.6,-2.6,4,2.5,K.iris,blink(now,id));
    /* arcade : il a l'air fâché */
    c.strokeStyle='#000'; c.lineWidth=2; c.beginPath(); c.moveTo(-4,-6.4); c.lineTo(6.4,-3.6); c.stroke();
    c.restore();
  }
  var SKIN={
    oxyde:{body:'#2b2d38', plate:'#454a5a', far:'#1b1c24', bone:'#6b7184', spike:'#cfd4e2', horn:'#e6dccb', hornFar:'#8d8474', mem0:'#7a1a1c', mem1:'#2c0a12', glow:'#ff8a1e', throat:'#ffb040', iris:'#e02814', smoke:'#b9b2b2', vein:'rgba(255,138,30,0.85)', hole:'#000'},
    omega:{body:'#1c0f33', plate:'#efe7ff', far:'#120824', bone:'#d9ccff', spike:'#b48cff', horn:'#fff6d8', hornFar:'#a990d8', mem0:'#8a16b8', mem1:'#160a4a', glow:'#ff4df2', throat:'#ff9af8', iris:'#c010c8', smoke:'#ff9af8', vein:'#ff4df2', hole:'#0a0418'}
  };
  /* tout le dragon, dessiné dans une boîte de 64 x 40 (pieds en y=20), puis mis à l'échelle */
  function dragon(c, w, h, t, now, big){
    var K=SKIN[big ? 'omega' : 'oxyde'], dead=t.alive===false, br=0.5+0.5*Math.sin(now/300), fl=(t.fly2 ? Math.sin(now/70)*0.5 : Math.sin(now/620)*0.07), sw=Math.sin(now/560)*4, i;
    /* la gueule suit la visée */
    var el=Math.asin(clamp(Math.sin(t.aim===undefined ? 0.3 : t.aim),-1,1)), rot=-clamp(el,-0.5,1.25)*0.55+0.12;
    var open=big && t.armor>1;                                             /* cœur à nu */
    FLAT=!!t.flat; c.save(); c.scale(w/64,h/40);
    /* pas le halo clair des autres tanks (il délaverait chaque pièce) : une lueur derrière lui */
    c.shadowColor='transparent'; c.shadowBlur=0;
    if(!dead && !FLAT){ var hl=c.createRadialGradient(0,-14,6,0,-14,58); hl.addColorStop(0,big ? 'rgba(255,190,255,0.5)' : 'rgba(255,190,110,0.5)'); hl.addColorStop(1,'rgba(255,160,90,0)'); c.fillStyle=hl; c.beginPath(); c.arc(0,-14,58,0,7); c.fill(); }
    if(big){                                                               /* halo de débris, deuxième paire d'ailes, têtes nées de ses blessures */
      c.save(); c.translate(-2,-14); for(i=0;i<9;i++){ var a=now/2600+i/9*Math.PI*2; c.fillStyle=i%2 ? '#b48cff' : '#ff4df2'; c.strokeStyle='#000'; c.lineWidth=0.9; c.save(); c.translate(Math.cos(a)*50,Math.sin(a)*22); c.rotate(a*3); poly(c,[-3,0,0,-4.4,3,0,0,4.4]); c.fill(); c.stroke(); c.restore(); } c.restore();
      c.save(); c.translate(-10,-6); c.globalAlpha*=0.9; wing(c,0.74,-0.72-fl,K,true,now); c.restore();
    }
    /* aile du fond */
    c.save(); c.translate(2,-13); c.globalAlpha*=0.96; wing(c,big ? 1.02 : 0.86,0.36+fl*0.8,{mem0:K.mem1,mem1:K.mem1,glow:K.glow,bone:K.far,spike:K.hornFar,hole:K.hole},big,now); c.restore();
    /* queue */
    var end=spine(c,[-18,2,-40,16,-52,8+sw,-56,-8+sw],8,6.6,1.8,K,big ? 6.4 : 4.6,-1);
    c.save(); c.translate(end[0],end[1]); c.rotate(-1.75+sw*0.02); c.fillStyle=K.spike; c.strokeStyle='#000'; c.lineWidth=1.4; poly(c,[-1,-4.4,9,-6.4,17,0,9,6.4,-1,4.4,3,0]); c.fill(); c.stroke(); c.restore();
    leg(c,-13,2,-20,10,-11,K,true); leg(c,17,2,13,11,22,K,true);
    if(big) [[[10,-9,4,-26,18,-38,24,-46],27,-49,0.72,-0.5,2.2],[[15,-4,30,-6,38,-10,41,-12],44,-13,0.66,0.34,3.4]].forEach(function(n2, k){
      var pp=n2[0].slice(), dy=Math.sin(now/480+k*2)*2.4; pp[5]+=dy; pp[7]+=dy; spine(c,pp,6,4.6,3,K,4.6,k ? 1 : 1); head(c,n2[1],n2[2]+dy,n2[3],n2[4]+rot*0.6,K,now,n2[5],dead); });
    /* corps : cuirasse, puis la fournaise entre les côtes */
    c.lineJoin='round'; c.strokeStyle='#000'; c.lineWidth=2;
    c.fillStyle=K.body; c.beginPath(); c.moveTo(-24,0); c.quadraticCurveTo(-20,-15,-4,-17); c.quadraticCurveTo(14,-19,21,-8); c.quadraticCurveTo(24,4,14,11); c.quadraticCurveTo(-4,16,-18,10); c.quadraticCurveTo(-25,7,-24,0); c.closePath(); c.fill(); c.stroke();
    /* crête du dos */
    for(i=0;i<5;i++){ var sx=-17+i*6.6, sy=-10.5-Math.sin((i+0.6)/5.4*Math.PI)*6.4, hh=big ? 11-(i%2)*4 : 6.4-(i%2)*1.6; c.fillStyle=K.spike; c.lineWidth=1.2; poly(c,[sx-3,sy+1,sx-4.6,sy-hh,sx+3.4,sy]); c.fill(); c.stroke(); }
    c.lineWidth=1.4; c.fillStyle=K.plate; [[-22,-3,-16,-12.6,-7,-15,-9,-5],[-7,-6,-5.4,-15.4,5,-16.4,5,-6],[7,-6,7,-16.2,16,-13,19,-5]].forEach(function(p, k){ c.save(); if(big) c.translate((k-1)*(0.9+br*0.7),-0.7-br*0.7); poly(c,p); c.fill(); c.stroke(); c.restore(); });
    c.save(); if(!dead){ c.shadowColor=open ? '#ffd23a' : K.glow; c.shadowBlur=7+7*br; } c.fillStyle=dead ? '#2a1a1c' : open ? '#ffe27a' : K.throat; c.beginPath(); c.moveTo(-13,-1.6); c.quadraticCurveTo(2,-4.4,18,-1.6); c.quadraticCurveTo(16,8,2,9.6); c.quadraticCurveTo(-10,9,-13,-1.6); c.fill(); c.restore();
    c.strokeStyle='#000'; c.lineWidth=2.1; for(i=0;i<6;i++){ c.beginPath(); c.moveTo(-9.6+i*4.9,-3.4); c.quadraticCurveTo(-11.4+i*4.9,4,-7.4+i*3.9,10); c.stroke(); }
    if(big){                                                               /* le cœur, à découvert entre deux côtes brisées */
      var R=5.6*(1+0.09*Math.sin(now/140)), g=c.createRadialGradient(6,1.6,0.5,6,1.6,R); g.addColorStop(0,'#fff'); g.addColorStop(0.45,open ? '#ffe27a' : '#ffb0fa'); g.addColorStop(1,open ? '#ff8a1e' : '#c010c8');
      c.save(); if(!dead){ c.shadowColor=open ? '#ffd23a' : K.glow; c.shadowBlur=14; } c.fillStyle=dead ? '#3a2a3c' : g; c.beginPath(); c.arc(6,1.6,R,0,7); c.fill(); c.restore(); c.lineWidth=1.4; c.beginPath(); c.arc(6,1.6,R,0,7); c.stroke();
    }
    leg(c,-17,1,-26,9,-20,K); leg(c,13,1,8,11,15,K);
    /* cou et tête */
    var nk=[15,-9,30,-12,18,-29,27,-35]; spine(c,nk,7,7.4,4.6,K,big ? 6.4 : 5,1); head(c,30,-37,big ? 1.02 : 1,rot,K,now,0.4,dead);
    /* aile de devant */
    c.save(); c.translate(-3,-12); wing(c,big ? 1.16 : 0.98,fl,K,big,now); c.restore();
    if(big && !dead) for(i=0;i<4;i++){ var f=((now/900+i*0.27)%1); c.globalAlpha=1-f; c.fillStyle=i%2 ? '#ffb040' : K.glow; c.beginPath(); c.ellipse(-14+i*9,10+f*9,0.9,1.9,0,0,7); c.fill(); c.globalAlpha=1; }
    c.restore();
  }

  /* ---------- autour de lui ---------- */
  /* armure active : plaques hexagonales en orbite */
  function armor(c, x, y, r, now, hit){
    c.save(); c.translate(x,y);
    c.strokeStyle='rgba(255,150,50,'+(hit ? 1 : 0.75)+')'; c.fillStyle='rgba(255,120,30,'+(hit ? 0.34 : 0.13)+')'; c.lineWidth=2;
    for(var i=0;i<9;i++){ var a=now/1700+i/9*Math.PI*2, px=Math.cos(a)*r, py=Math.sin(a)*r*0.94; c.beginPath(); for(var k=0;k<6;k++) c.lineTo(px+Math.cos(a+k*Math.PI/3)*r*0.31,py+Math.sin(a+k*Math.PI/3)*r*0.31); c.closePath(); c.fill(); c.stroke(); }
    c.restore();
  }
  /* cœur à nu : c'est le moment de tirer */
  function hot(c, x, y, r, now){
    var k=(now/700)%1; c.save(); c.strokeStyle='rgba(255,226,70,'+(1-k)+')'; c.lineWidth=3; c.beginPath(); c.arc(x,y,r*(1.5-k*0.8),0,7); c.stroke();
    c.lineWidth=2.4; c.strokeStyle='#ffe246'; for(var i=0;i<4;i++){ var a=now/900+i*Math.PI/2; c.beginPath(); c.arc(x,y,r*1.06,a,a+0.62); c.stroke(); } c.restore();
  }
  /* interrupteur : une cible lumineuse sur son bras d'acier */
  function sw(c, x, y, on, now, i){
    var p=0.5+0.5*Math.sin(now/220+i);
    c.save(); c.translate(x,y); c.scale(1.4,1.4);
    if(!on){ var g=c.createRadialGradient(0,0,4,0,0,38); g.addColorStop(0,'rgba(255,60,50,'+(0.4+0.2*p)+')'); g.addColorStop(1,'rgba(255,60,50,0)'); c.fillStyle=g; c.fillRect(-38,-38,76,76); }
    c.strokeStyle='#000'; c.lineWidth=2; c.fillStyle='#2a2d38'; for(var k=0;k<4;k++){ c.save(); c.rotate(Math.PI/4+k*Math.PI/2); c.fillRect(8,-3.4,9,6.8); c.strokeRect(8,-3.4,9,6.8); c.restore(); }
    c.fillStyle='#e9ebf2'; c.beginPath(); c.arc(0,0,12.5,0,7); c.fill(); c.stroke(); c.fillStyle=on ? '#2fd06a' : '#e0241c'; c.beginPath(); c.arc(0,0,9,0,7); c.fill(); c.fillStyle='#fff'; c.beginPath(); c.arc(0,0,5.6,0,7); c.fill(); c.fillStyle=on ? '#2fd06a' : '#e0241c'; c.beginPath(); c.arc(0,0,2.9,0,7); c.fill();
    if(!on){ c.strokeStyle='rgba(255,230,120,'+(1-p)+')'; c.lineWidth=2; c.beginPath(); c.arc(0,0,14+p*9,0,7); c.stroke(); }
    c.restore();
  }
  /* la patate chaude, au-dessus de la tête du porteur */
  function bomb(c, x, y, left, now){
    var urgent=left<=1, p=Math.abs(Math.sin(now/(urgent ? 90 : 240))), k=1+(urgent ? 0.16 : 0.06)*p;
    c.save(); c.translate(x,y); c.scale(k,k); c.lineJoin='round';
    c.strokeStyle='#c8a060'; c.lineWidth=2.6; c.beginPath(); c.moveTo(6,-9); c.quadraticCurveTo(11,-19,17,-15); c.stroke();
    c.fillStyle='#fff2a0'; c.strokeStyle='#ff7a1a'; c.lineWidth=1.2; c.beginPath(); for(var i=0;i<10;i++){ var r=i%2 ? 2.4 : 5.6+p*2, a=i*Math.PI/5+now/140; c.lineTo(17+Math.cos(a)*r,-15+Math.sin(a)*r); } c.closePath(); c.fill(); c.stroke();
    c.fillStyle=urgent && p>0.5 ? '#c81414' : '#1b1b22'; c.strokeStyle='#000'; c.lineWidth=2; c.beginPath(); c.arc(0,0,12.5,0,7); c.fill(); c.stroke(); c.fillStyle='#3a3a46'; c.fillRect(2.4,-14.6,7.6,5.4); c.strokeRect(2.4,-14.6,7.6,5.4);
    c.fillStyle='rgba(255,255,255,0.35)'; c.beginPath(); c.ellipse(-5,-5,3.4,2.2,-0.7,0,7); c.fill();
    c.font='bold 17px '+DISPLAY; c.textAlign='center'; c.fillStyle='#FFE600'; c.fillText(String(left),0,6); c.restore();
  }
  /* la broyeuse : un mur de mâchoires qui avance (dir : 1 vers la droite) */
  function crusher(c, x, dir, stun, now, step){
    c.save(); if(dir<0){ c.translate(W,0); c.scale(-1,1); x=W-x; }
    var sh=stun ? 0 : Math.sin(now/45)*1.4; x+=sh;
    c.fillStyle='#17131a'; c.fillRect(-4,0,Math.max(0,x-14)+4,H);
    /* rouleaux dentés derrière la mâchoire */
    for(var r=0;r<4;r++){ var ry=70+r*134, rx=x-52, ra=(stun ? 0 : now/500)*(r%2 ? -1 : 1); c.save(); c.translate(rx,ry); c.rotate(ra); c.fillStyle='#3c3440'; c.strokeStyle='#08060a'; c.lineWidth=3; c.beginPath(); for(var i=0;i<18;i++){ var a=i*Math.PI/9, q=i%2 ? 47 : 62; c.lineTo(Math.cos(a)*q,Math.sin(a)*q); } c.closePath(); c.fill(); c.stroke(); c.fillStyle='#7a3c20'; c.beginPath(); c.arc(0,0,19,0,7); c.fill(); c.stroke(); c.restore(); }
    var g=c.createLinearGradient(x-34,0,x,0); g.addColorStop(0,'#2c2632'); g.addColorStop(0.6,'#7e7886'); g.addColorStop(1,'#d8d4e0'); c.fillStyle=g; c.strokeStyle='#08060a'; c.lineWidth=3;
    c.beginPath(); c.moveTo(x-34,-6); for(var y=-6;y<H+30;y+=36){ c.lineTo(x-13,y); c.lineTo(x+5,y+18); c.lineTo(x-13,y+36); } c.lineTo(x-34,H+6); c.closePath(); c.fill(); c.stroke();
    for(y=0;y<H;y+=28){ c.fillStyle=(y/28)%2 ? '#e8b020' : '#1c181e'; poly(c,[x-46,y,x-34,y,x-34,y+28,x-46,y+28]); c.fill(); }
    /* son moteur : un tir dedans la bloque un tour */
    var ey=214, p=0.5+0.5*Math.sin(now/160); c.save(); c.translate(x-22,ey); c.fillStyle='#120e14'; c.lineWidth=3; c.beginPath(); c.arc(0,0,21,0,7); c.fill(); c.stroke();
    c.shadowColor=stun ? '#4ac8ff' : '#ff2a1a'; c.shadowBlur=18; c.fillStyle=stun ? '#4ac8ff' : 'rgb(255,'+(40+p*70|0)+',30)'; c.beginPath(); c.arc(0,0,13,0,7); c.fill(); c.shadowBlur=0; c.fillStyle='rgba(255,255,255,0.8)'; c.beginPath(); c.arc(-4,-5,3.6,0,7); c.fill(); c.restore();
    if(step){ c.strokeStyle='rgba(255,70,50,0.9)'; c.setLineDash([12,9]); c.lineDashOffset=-now/30; c.lineWidth=3; c.beginPath(); c.moveTo(x+step,0); c.lineTo(x+step,H); c.stroke(); c.setLineDash([]); c.fillStyle='rgba(255,40,30,0.12)'; c.fillRect(x,0,step,H); }
    c.restore();
  }
  /* l'aimant de la grue : pendu à son câble, champ visible quand il va s'allumer */
  function magnet(c, mg, now, soon, pull){
    var x=mg.x, y=mg.y, sway=pull ? 0 : Math.sin(now/900)*3;
    c.save();
    if(soon || pull){ var a=0.35+0.2*Math.sin(now/150); c.strokeStyle='rgba(90,200,255,'+a+')'; c.lineWidth=2; for(var i=0;i<5;i++){ var k=((pull ? 1-(now/600)%1 : (now/2400)%1)+i/5)%1; c.globalAlpha=1-k; c.beginPath(); c.arc(x,y+8,mg.r*k,0,7); c.stroke(); } c.globalAlpha=1;
      c.setLineDash([10,9]); c.strokeStyle='rgba(120,215,255,0.9)'; c.beginPath(); c.arc(x,y+8,mg.r,0,7); c.stroke(); c.setLineDash([]); c.fillStyle='rgba(60,160,255,0.08)'; c.beginPath(); c.arc(x,y+8,mg.r,0,7); c.fill(); }
    x+=sway; c.strokeStyle='#0c0a0e'; c.lineWidth=4; c.beginPath(); c.moveTo(mg.x-9,112); c.lineTo(x-18,y-16); c.moveTo(mg.x+9,112); c.lineTo(x+18,y-16); c.stroke();
    c.strokeStyle='#000'; c.lineWidth=2.5; c.fillStyle='#d8a020'; c.beginPath(); c.moveTo(x-20,y-16); c.lineTo(x+20,y-16); c.lineTo(x+34,y); c.lineTo(x-34,y); c.closePath(); c.fill(); c.stroke();
    c.fillStyle='#3a3f4c'; c.fillRect(x-46,y,92,15); c.strokeRect(x-46,y,92,15); c.fillStyle=soon || pull ? '#6fe0ff' : '#c8323a'; c.fillRect(x-46,y+15,92,6); c.strokeRect(x-46,y+15,92,6);
    if(pull){ c.strokeStyle='#dffaff'; c.lineWidth=2; for(i=0;i<4;i++){ var bx=x-38+i*25; c.beginPath(); c.moveTo(bx,y+21); for(var j=1;j<6;j++) c.lineTo(bx+(Math.random()-0.5)*16,y+21+j*9); c.stroke(); } }
    c.restore();
  }
  /* un rayon : lueur, cœur blanc */
  function beam(c, b, k, rgb){
    c.save(); c.lineCap='round'; c.globalAlpha=Math.min(1,k*1.6); [[2.5,0.22],[1.5,0.5],[0.7,1]].forEach(function(q, i){ c.strokeStyle=i===2 ? '#fff' : 'rgba('+rgb+','+q[1]+')'; c.lineWidth=b.hw*2*q[0]*(0.35+0.65*k); c.beginPath(); c.moveTo(b.x0,b.y0); c.lineTo(b.x1,b.y1); c.stroke(); }); c.restore();
  }

  /* ---------- l'annonce, pendant la visée ---------- */
  function tag(c, x, y, s, col, size){ c.font='bold '+(size||20)+'px '+DISPLAY; c.textAlign='center'; c.lineJoin='round'; c.lineWidth=5; c.strokeStyle='#000'; c.strokeText(s,x,y); c.fillStyle=col; c.fillText(s,x,y); }
  /* env : ground(x) première case pleine sous le ciel ; tank(seat) ; soft (pendant l'action : plus discret) */
  function tell(c, ct, now, env){
    if(!ct || !MOVES[ct.k]) return;
    var a=0.5+0.5*Math.sin(now/170), i;
    c.save(); if(env.soft) c.globalAlpha=0.35;
    var ga=c.globalAlpha;
    if(ct.k==='rain' || ct.k==='bolts'){
      ct.xs.forEach(function(x){
        var y=env.ground(x); c.fillStyle='rgba(255,40,40,'+(0.1+0.07*a)+')'; c.fillRect(x-ct.w/2,0,ct.w,y);
        c.strokeStyle='rgba(255,90,70,0.85)'; c.lineWidth=2; c.beginPath(); c.ellipse(x,y,ct.w*0.42,5,0,0,7); c.stroke();
        c.fillStyle='rgba(255,120,90,0.9)'; var q=(now/6+x*3)%Math.max(60,y-30); poly(c,[x-5,q,x+5,q,x,q+9]); c.fill();
      });
      (ct.gaps||[]).forEach(function(g){ var x=g[0], w=g[1], y=env.ground(x); c.fillStyle='rgba(70,255,120,'+(0.15+0.1*a)+')'; c.fillRect(x-w/2,0,w,y); c.strokeStyle='#5dff8a'; c.lineWidth=2.5; c.setLineDash([9,6]); c.strokeRect(x-w/2,-4,w,y+4); c.setLineDash([]); tag(c,x,Math.max(96,y-92),'ABRI','#7dffa0',22); });
    } else if(ct.k==='charge'){
      ct.legs.forEach(function(l, n){
        var L=Math.hypot(l[2]-l[0],l[3]-l[1]), an=Math.atan2(l[3]-l[1],l[2]-l[0]); c.save(); c.translate(l[0],l[1]); c.rotate(an);
        c.fillStyle='rgba(255,40,30,'+(0.2+0.12*a)+')'; c.fillRect(0,-ct.hw,L,ct.hw*2); c.strokeStyle='rgba(255,90,70,0.95)'; c.lineWidth=2.5; c.setLineDash([14,8]); c.beginPath(); c.moveTo(0,-ct.hw); c.lineTo(L,-ct.hw); c.moveTo(0,ct.hw); c.lineTo(L,ct.hw); c.stroke(); c.setLineDash([]);
        c.fillStyle='rgba(255,190,90,0.85)'; for(var x=((now/5)%46)-20;x<L-14;x+=46){ if(x<8) continue; poly(c,[x,-13,x+15,0,x,13,x+6,0]); c.fill(); } c.restore();
        if(ct.legs.length>1) tag(c,l[0]+(l[2]-l[0])*(n ? 0.3 : 0.72),l[1]+(l[3]-l[1])*(n ? 0.3 : 0.72)+7,String(n+1),'#fff',24);
      });
    } else if(ct.k==='tide'){
      c.fillStyle='rgba(255,110,20,'+(0.24+0.14*a)+')'; c.fillRect(0,ct.y,W,H-ct.y); c.strokeStyle='#ffe07a'; c.lineWidth=3; c.beginPath(); for(i=0;i<=W;i+=12){ var wy=ct.y+Math.sin(i/30+now/240)*3; if(i) c.lineTo(i,wy); else c.moveTo(i,wy); } c.stroke();
      for(i=0;i<8;i++){ var fx=60+i*120, fy=H-20-((now/9+i*37)%Math.max(30,H-ct.y-30)); c.fillStyle='rgba(255,240,170,0.9)'; poly(c,[fx-9,fy+8,fx,fy-5,fx+9,fy+8]); c.fill(); }
    } else if(ct.k==='beams'){
      ct.ls.forEach(function(l){ c.lineCap='round'; c.strokeStyle='rgba(255,40,40,'+(0.2+0.16*a)+')'; c.lineWidth=ct.hw*2; c.beginPath(); c.moveTo(l[0],l[1]); c.lineTo(l[2],l[3]); c.stroke(); c.strokeStyle='rgba(255,210,190,0.95)'; c.lineWidth=1.6; c.setLineDash([10,7]); c.lineDashOffset=-now/22; c.beginPath(); c.moveTo(l[0],l[1]); c.lineTo(l[2],l[3]); c.stroke(); c.setLineDash([]); });
    } else if(ct.k==='omega'){
      c.save(); c.beginPath(); c.rect(0,0,W,H); c.arc(ct.x,ct.y,ct.r,0,Math.PI*2,true); c.fillStyle='rgba(200,40,255,'+(0.2+0.14*a)+')'; c.fill(); c.restore();
      c.strokeStyle='#5dff8a'; c.lineWidth=4; c.setLineDash([12,8]); c.lineDashOffset=-now/40; c.beginPath(); c.arc(ct.x,ct.y,ct.r,0,7); c.stroke(); c.setLineDash([]); c.fillStyle='rgba(80,255,140,0.12)'; c.beginPath(); c.arc(ct.x,ct.y,ct.r,0,7); c.fill();
      tag(c,ct.x,ct.y-ct.r-12,'ABRI','#7dffa0',24);
    } else if(ct.k==='crack'){
      ct.segs.forEach(function(s2){ var y=env.ground((s2[0]+s2[1])/2); c.fillStyle='rgba(255,40,50,'+(0.34+0.22*a)+')'; c.fillRect(s2[0],y-3,s2[1]-s2[0],58); c.strokeStyle='#ffd0c0'; c.lineWidth=2; for(i=s2[0]+10;i<s2[1]-4;i+=26){ c.beginPath(); c.moveTo(i,y-2); c.lineTo(i+7,y+14); c.lineTo(i-2,y+28); c.lineTo(i+6,y+48); c.stroke(); }
        c.fillStyle='rgba(255,40,50,0.1)'; c.fillRect(s2[0],y-150,s2[1]-s2[0],150); tag(c,(s2[0]+s2[1])/2,y-116-a*6,'▼','#ff6a5a',26); });
    } else if(ct.k==='wave'){
      [-1,1].forEach(function(q){ for(i=0;i<4;i++){ var k=((now/900+i/4)%1), x=ct.x+q*k*700; if(x<0 || x>W) continue; var y=env.ground(x); c.globalAlpha=ga*(1-k*0.6); c.strokeStyle='#ff6a3a'; c.lineWidth=5; c.beginPath(); c.arc(x-q*12,y,24,q>0 ? -1.4 : Math.PI+1.4,q>0 ? 0 : Math.PI,q<0); c.stroke(); } });
      c.globalAlpha=ga; var me=env.me; if(me) tag(c,me.x,me.y-66-a*9,'▲ SAUTE ▲','#ffe246',24);
    } else if(ct.k==='hole'){
      c.strokeStyle='rgba(200,120,255,0.9)'; c.lineWidth=2.5; for(i=0;i<4;i++){ var r=ct.r*(1-((now/1500+i/4)%1)); c.globalAlpha=ga*(1-r/ct.r)*0.9+0.1*ga; c.beginPath(); c.arc(ct.x,ct.y,r,0,7); c.stroke(); } c.globalAlpha=ga;
      c.fillStyle='rgba(255,40,60,'+(0.16+0.1*a)+')'; c.beginPath(); c.arc(ct.x,ct.y,ct.br,0,7); c.fill(); c.strokeStyle='rgba(255,90,80,0.95)'; c.setLineDash([10,8]); c.beginPath(); c.arc(ct.x,ct.y,ct.br,0,7); c.stroke(); c.setLineDash([]);
      c.fillStyle='#08020f'; c.beginPath(); c.arc(ct.x,ct.y,13+a*3,0,7); c.fill();
    }
    c.restore();
  }
  /* missile et boulon en chute */
  function shell(c, p, kind, now){
    c.save(); c.translate(p.x,p.y); c.lineJoin='round';
    if(kind==='bolt'){ c.rotate(now/130+p.x); c.fillStyle='#d8a83a'; c.strokeStyle='#1a0e04'; c.lineWidth=1.8; c.beginPath(); for(var i=0;i<6;i++) c.lineTo(Math.cos(i*Math.PI/3)*9,Math.sin(i*Math.PI/3)*9); c.closePath(); c.fill(); c.stroke(); c.fillStyle='#3a2408'; c.beginPath(); c.arc(0,0,3.6,0,7); c.fill(); }
    else { c.fillStyle='rgba(255,'+(150+Math.random()*80|0)+',50,0.95)'; poly(c,[-4.5,-12,0,-30-Math.random()*13,4.5,-12]); c.fill(); c.fillStyle='#fff6c0'; poly(c,[-2,-12,0,-21,2,-12]); c.fill();
      c.fillStyle='#23262f'; c.strokeStyle='#000'; c.lineWidth=1.6; c.beginPath(); c.moveTo(-5,-12); c.lineTo(5,-12); c.lineTo(5,4); c.quadraticCurveTo(3,12,0,15); c.quadraticCurveTo(-3,12,-5,4); c.closePath(); c.fill(); c.stroke();
      c.fillStyle='#e0241c'; poly(c,[-5,-12,-10,-16,-5,-4]); c.fill(); c.stroke(); poly(c,[5,-12,10,-16,5,-4]); c.fill(); c.stroke(); c.fillRect(-5,-1,10,3.4); }
    c.restore();
  }

  CG.botsBoss={MOVES:MOVES, body:function(c, type, w, h, col, t, now){ dragon(c, w, h, t, now, type==='omega'); }, tell:tell, armor:armor, hot:hot, sw:sw, bomb:bomb, crusher:crusher, magnet:magnet, beam:beam, shell:shell, tag:tag};
})();
