/* SANG D'ENCRE (prototype) — tous les dessins du jeu de magicien.
   Tout est peint UNE fois au lancement sur de petits canvas (« sprites »), puis simplement recopié à l'écran :
   c'est ce qui permet de rester fluide sur téléphone. Seuls les tentacules du boss sont tracés en direct.

   Emplacements d'images : pour remplacer un dessin par une vraie image, il suffit de l'ajouter dans IMAGES
   (nom du sprite -> fichier PNG détouré). Si l'image manque ou ne charge pas, le dessin d'ici est utilisé.
   Noms possibles : mage, mage_court1, mage_court2, mage_touche, plume, tache, grosse_tache, encrier, encrier_tir,
   avion (nez à droite, vu du dessus), pot, kraken, kraken_rage, kraken_ko (sans tentacules), page_claire,
   page_noire, titre_portrait, titre_paysage, icone_trait, icone_dash, icone_gomme, icone_boum, icone_coeur. */
(function(){
  'use strict';
  var CG=window.CG=window.CG||{}, T=Math.PI*2;
  var INK='#0d0a14', CREAM='#fff6df', RED='#e60012', YEL='#ffe600', BLU='#2e6ff2';
  var IMAGES={};
  var loaded={}, S=2;

  function loadImages(){
    return Promise.all(Object.keys(IMAGES).map(function(k){
      return new Promise(function(ok){ var im=new Image(); im.onload=function(){ loaded[k]=im; ok(); }; im.onerror=function(){ ok(); }; im.src=IMAGES[k]; });
    }));
  }

  /* ---------- outils ---------- */
  function mk(w, h, ox, oy, s){
    s=s||S; var c=document.createElement('canvas'); c.width=Math.max(1,Math.ceil(w*s)); c.height=Math.max(1,Math.ceil(h*s));
    var g=c.getContext('2d'); g.scale(s,s); g.translate(ox,oy); g.lineJoin='round'; g.lineCap='round';
    return {c:c, g:g, w:w, h:h, ox:ox, oy:oy, s:s};
  }
  /* même silhouette, d'une seule couleur (éclair blanc quand on est touché, contours) */
  function tint(sp, col){
    var o=mk(sp.w,sp.h,sp.ox,sp.oy,sp.s), g=o.g; g.setTransform(1,0,0,1,0,0);
    g.drawImage(sp.c,0,0); g.globalCompositeOperation='source-in'; g.fillStyle=col; g.fillRect(0,0,o.c.width,o.c.height); return o;
  }
  /* autocollant : contour crème autour de tout le dessin, lisible sur la page claire comme sur la page noire */
  function sticker(sp, r, col){
    var t=tint(sp, col||CREAM), o=mk(sp.w,sp.h,sp.ox,sp.oy,sp.s), g=o.g, i; g.setTransform(1,0,0,1,0,0);
    for(i=0;i<28;i++) g.drawImage(t.c, Math.cos(i/28*T)*r*sp.s, Math.sin(i/28*T)*r*sp.s);
    g.drawImage(sp.c,0,0); return o;
  }
  /* un sprite : l'image fournie si elle existe, sinon le dessin d'ici */
  function spr(name, w, h, ox, oy, draw, line){
    var o=mk(w,h,ox,oy), im=loaded[name]||/^mage_/.test(name)&&loaded.mage, m=(line||2.6)+.5;
    if(im){ var mid=name==='avion'||name==='plume', bw=w-m*2, bh=(mid?h:oy)-m*(mid?2:1), k=Math.min(bw/im.width, bh/im.height), iw=im.width*k, ih=im.height*k; o.g.drawImage(im, -ox+(w-iw)/2, mid?-oy+(h-ih)/2:-ih+1.5, iw, ih); }
    else draw(o.g);
    o=sticker(o, line||2.6); o.white=tint(o,YEL); return o;
  }
  /* points de trame BD */
  function dots(g, x0, y0, x1, y1, step, fr, col){
    var row=0; g.fillStyle=col; g.beginPath();
    for(var y=y0;y<=y1;y+=step*.5,row++) for(var x=x0+(row%2)*step*.5;x<=x1;x+=step){ var r=fr(x,y); if(r>.12){ g.moveTo(x+r,y); g.arc(x,y,r,0,T); } }
    g.fill();
  }
  function shape(g, d, fill, lw, col){ var p=typeof d==='string' ? new Path2D(d) : d; if(fill){ g.fillStyle=fill; g.fill(p); } if(lw){ g.strokeStyle=col||INK; g.lineWidth=lw; g.stroke(p); } return p; }
  function shade(g, p, fn){ g.save(); g.clip(p); fn(); g.restore(); }
  function star(g, x, y, r, col, n, k, rot){ n=n||5; k=k||.45; g.beginPath(); for(var i=0;i<n*2;i++){ var a=(rot||0)-Math.PI/2+i*Math.PI/n, q=i%2?r*k:r; g[i?'lineTo':'moveTo'](x+Math.cos(a)*q, y+Math.sin(a)*q); } g.closePath(); if(col){ g.fillStyle=col; g.fill(); } }
  function rng(seed){ return function(){ seed=(seed*16807)%2147483647; return (seed-1)/2147483646; }; }

  /* ---------- le magicien : pieds en (0,0), tourné vers la droite ---------- */
  function drawMage(g, o){
    var w=o.walk===undefined ? null : o.walk*T, sw=w===null?0:Math.sin(w), bob=w===null ? (o.breath||0) : -Math.abs(Math.cos(w))*2.6, lag=o.lag||0, p;
    /* pieds */
    [[-6,sw],[6,-sw]].forEach(function(f){ g.save(); g.translate(f[0]+f[1]*5, -2-Math.max(0,f[1])*4); shape(g,'M-6,2 Q-6,-4 0,-4 Q7,-3 8,2 Z','#2a2038',3); g.restore(); });
    g.save(); g.translate(0,bob);
    /* écharpe qui flotte derrière */
    p=shape(g,'M-6,-24 C-16,'+(-27+sw*2)+' -22,'+(-18-sw*3)+' -31,'+(-22+sw*4)+' L-29,'+(-15+sw*4)+' C-20,'+(-11-sw*3)+' -14,-19 -5,-18 Z',YEL,3);
    /* robe */
    p=shape(g,'M-8,-25 C-12,-15 -15,-8 -17,-3 Q-9,1 0,1 Q9,1 17,-3 C15,-8 12,-15 8,-25 Z',BLU);
    shade(g,p,function(){ g.fillStyle='#1b46b8'; g.beginPath(); g.moveTo(3,-26); g.quadraticCurveTo(4,-10,7,4); g.lineTo(22,4); g.lineTo(14,-26); g.fill(); dots(g,-16,-16,8,2,3,function(x,y){ return Math.max(0,(x+12)/20)*.95; },'#1b46b8'); g.strokeStyle=YEL; g.lineWidth=3.4; g.beginPath(); g.moveTo(-18,-5.5); g.quadraticCurveTo(0,1,18,-5.5); g.stroke(); });
    shape(g,p,null,3.2);
    /* col */
    shape(g,'M-10,-26 Q0,-19 11,-26 L10,-20 Q0,-14 -9,-20 Z',YEL,3);
    /* tête */
    p=new Path2D(); p.arc(1,-32,10.6,0,T); shape(g,p,'#ffcf9f'); shade(g,p,function(){ g.fillStyle='#eaa06f'; g.fillRect(-12,-42,30,6.5); g.beginPath(); g.arc(-10,-30,7,0,T); g.fill(); g.fillStyle='#ff9d8a'; g.beginPath(); g.ellipse(9,-27.5,2.6,1.6,0,0,T); g.fill(); }); shape(g,p,null,3.2);
    shape(g,'M-9,-37 Q-13,-29 -8,-25 L-5,-30 L-4,-37 Z','#5a2d1a',2.4);
    if(o.hurt){ g.strokeStyle=INK; g.lineWidth=2.2; g.beginPath(); g.moveTo(0,-33); g.lineTo(3,-31); g.lineTo(0,-29); g.moveTo(9.5,-33); g.lineTo(6.5,-31); g.lineTo(9.5,-29); g.stroke(); }
    else if(o.blink){ g.strokeStyle=INK; g.lineWidth=2; g.beginPath(); g.moveTo(0,-31); g.lineTo(4,-31); g.moveTo(6.5,-31); g.lineTo(10,-31); g.stroke(); }
    else { g.fillStyle=INK; g.beginPath(); g.ellipse(2.4,-31,1.7,2.9,0,0,T); g.ellipse(8,-31,1.6,2.8,0,0,T); g.fill(); g.fillStyle='#fff'; g.beginPath(); g.arc(1.9,-32.2,.75,0,T); g.arc(7.5,-32.2,.75,0,T); g.fill(); }
    if(!o.hurt){ g.strokeStyle=INK; g.lineWidth=1.5; g.beginPath(); g.moveTo(3,-25.8); g.quadraticCurveTo(6,-24.2,8.6,-26.4); g.stroke(); }
    /* chapeau */
    p=shape(g,'M-12,-41 C-10,-51 -9,-56 '+(-15-lag)+','+(-67+Math.abs(lag)*.3)+' C'+(-4-lag*.4)+',-69 7,-60 13,-42 Z','#234fd0');
    shade(g,p,function(){ g.fillStyle='#17338f'; g.beginPath(); g.moveTo(3,-40); g.quadraticCurveTo(2,-56,-12-lag,-68); g.lineTo(20,-70); g.lineTo(20,-38); g.fill(); dots(g,-14,-66,6,-42,3,function(x,y){ return Math.max(0,(x+10)/15)*.9; },'#17338f'); star(g,-3,-52,4.6,YEL,5,.45,-.2); });
    shape(g,p,null,3.2);
    p=new Path2D(); p.ellipse(1,-40,19.5,5.6,-.06,0,T); shape(g,p,'#2c60ea'); shade(g,p,function(){ g.fillStyle='#17338f'; g.beginPath(); g.ellipse(3,-37.4,19,4.6,-.06,0,T); g.fill(); }); shape(g,p,null,3.2);
    g.strokeStyle=YEL; g.lineWidth=3.4; g.beginPath(); g.moveTo(-10.5,-43.6); g.quadraticCurveTo(1,-40.4,11.5,-44.4); g.stroke();
    g.restore();
  }
  /* la plume géante : tenue en (0,0), pointe vers la droite */
  function drawPen(g){
    shape(g,'M-23,-3 C-34,-13 -46,-12 -52,-16 C-50,-6 -47,4 -38,8 C-32,9 -26,6 -22,3 Z',CREAM,3);
    g.strokeStyle='#8aa6e8'; g.lineWidth=1.6; g.beginPath(); g.moveTo(-23,0); g.lineTo(-45,-8); g.moveTo(-31,-3); g.lineTo(-35,4); g.moveTo(-37,-5); g.lineTo(-42,1); g.stroke();
    var p=shape(g,'M-24,-3.6 L6,-4.6 L9,0 L6,4.6 L-24,3.6 Z','#241a38'); g.fillStyle='#6d57a8'; g.fillRect(-22,-2.6,26,1.6); shape(g,p,null,2.8);
    shape(g,'M-2,-5.2 L2,-5.2 L2,5.2 L-2,5.2 Z',YEL,2);
    shape(g,'M7,-4.6 Q15,-5.4 25,0 Q15,5.4 7,4.6 Z','#ffc21a',2.6); g.fillStyle=INK; g.beginPath(); g.arc(12,0,1.4,0,T); g.fill(); g.strokeStyle=INK; g.lineWidth=1.2; g.beginPath(); g.moveTo(13,0); g.lineTo(23,0); g.stroke();
  }

  /* ---------- ennemis ---------- */
  function eye(g, x, y, r, px, py, brow){ g.fillStyle='#fff'; g.beginPath(); g.arc(x,y,r,0,T); g.fill(); g.fillStyle=RED; g.beginPath(); g.arc(x+px,y+py,r*.5,0,T); g.fill(); g.fillStyle=INK; g.beginPath(); g.arc(x+px,y+py,r*.24,0,T); g.fill(); if(brow){ g.strokeStyle='#1d1430'; g.lineWidth=r*.85; g.beginPath(); g.moveTo(x-r*1.3,y+(brow>0?-r*1.25:-r*.35)); g.lineTo(x+r*1.3,y+(brow>0?-r*.35:-r*1.25)); g.stroke(); } }
  function gloss(g, p, a, b, x, y, w, h, dx){ shade(g,p,function(){ g.fillStyle=b; g.beginPath(); g.ellipse(x,y,w,h,-.35,0,T); g.fill(); dots(g,x-w*1.5,y-h*1.5,x+w*1.9,y+h*2.1,3.2,function(X,Y){ var d=Math.hypot((X-x)/w,(Y-y)/h); return d<.95?0:Math.max(0,1.35-(d-.95)*1.5); },b); }); }
  function drawBlot(g, big){
    var p=shape(g,'M-15,0 C-20,2 -26,0 -25,-4 C-24,-8 -19,-6 -18,-10 C-19,-15 -27,-18 -25,-23 C-23,-27 -17,-22 -13,-24 C-10,-26 -13,-34 -8,-35 C-3,-36 -4,-28 0,-28 C4,-28 5,-32 9,-31 C13,-30 9,-24 13,-22 C17,-20 24,-24 25,-19 C26,-14 18,-14 18,-10 C18,-6 25,-6 24,-2 C23,2 16,1 12,0 C8,-1 6,3 1,3 C-5,3 -9,-1 -15,0 Z','#1d1430');
    gloss(g,p,0,'#4b3488',-7,-20,6,5); g.fillStyle='#cdbcff'; g.beginPath(); g.ellipse(-9,-22.5,2.4,1.5,-.6,0,T); g.fill(); shape(g,p,null,3);
    eye(g,-4.5,-13.5,5.2,1.2,.6,1); eye(g,7.5,-13.5,4.8,1,.6,-1);
    shape(g,'M-6,-5.5 Q2,-1.5 10,-5.8 Q8,1 2,1 Q-4,1 -6,-5.5 Z','#e8456b',1.8); g.fillStyle='#fff'; g.beginPath(); g.moveTo(-3.6,-4.7); g.lineTo(-1.8,-1.4); g.lineTo(0,-3.9); g.moveTo(4,-3.9); g.lineTo(5.8,-1.6); g.lineTo(7.6,-4.9); g.fill();
    if(big){ shape(g,'M-12,-25 L-14,-38 L-6,-32 L-1,-43 L4,-32 L12,-38 L11,-24 Q0,-30 -12,-25 Z','#ffc21a',2.4); g.fillStyle=RED; g.beginPath(); g.arc(-1,-32,1.8,0,T); g.fill(); }
  }
  function drawInkwell(g, open){
    [[-9,-1],[9,1]].forEach(function(q){ shape(g,'M'+(q[0]-5)+',1 Q'+q[0]+',-6 '+(q[0]+5)+',1 Z','#1d1430',2.6); });
    var p=shape(g,'M-11,-30 L11,-30 L11,-25 C21,-22 22,-8 18,-3 L-18,-3 C-22,-8 -21,-22 -11,-25 Z','#a9c6ff');
    shade(g,p,function(){ g.fillStyle='#1d1430'; g.beginPath(); g.moveTo(-24,-20); g.quadraticCurveTo(-10,-23,0,-20); g.quadraticCurveTo(10,-17,24,-21); g.lineTo(24,0); g.lineTo(-24,0); g.fill(); g.fillStyle='#4b3488'; g.beginPath(); g.ellipse(-14,-10,3,6,.2,0,T); g.fill(); g.fillStyle='#fff'; g.fillRect(-16,-25,3,6); });
    shape(g,p,null,3);
    shape(g,'M-14,-36 L14,-36 L14,-29 L-14,-29 Z', open?'#e8456b':'#ffc21a',3);
    if(open){ shape(g,'M-11,-37 Q0,-47 11,-37 Z','#1d1430',2.4); }
    else shape(g,'M-5,-42 L5,-42 L6,-36 L-6,-36 Z','#c98b4a',2.6);
    eye(g,-6,-13,4.6,1,open?-1.6:.4,1); eye(g,6.5,-13,4.6,.6,open?-1.6:.4,-1);
  }
  /* avion en papier, nez vers la droite, vu du dessus */
  function drawPlane(g){
    shape(g,'M26,0 L-20,-19 L-12,-2 Z','#ffffff',3); shape(g,'M26,0 L-20,19 L-12,2 Z','#d7dcf2',3); shape(g,'M26,0 L-13,-4 L-17,5 L-10,4 Z','#aeb6dc',2.6);
    shape(g,'M26,0 L14,-5.4 L12,0 L14,5.4 Z',RED,2.2);
    g.strokeStyle='#9aa6d8'; g.lineWidth=1.2; g.beginPath(); g.moveTo(-8,-10); g.lineTo(6,-5); g.moveTo(-13,-13); g.lineTo(-4,-9.5); g.stroke();
    g.fillStyle=INK; g.beginPath(); g.ellipse(4,-4.4,3.4,1.7,.3,0,T); g.ellipse(4,4.4,3.4,1.7,-.3,0,T); g.fill(); g.fillStyle=YEL; g.beginPath(); g.arc(5,-4.2,1,0,T); g.arc(5,4.2,1,0,T); g.fill();
  }
  function drawPot(g){
    var P=[[-11,-34,-.2,'#ff8a1f'],[-3,-44,-.05,'#19b36b'],[6,-39,.1,YEL],[13,-32,.24,'#ff5a8a']];
    P.forEach(function(q){ g.save(); g.translate(q[0],-20); g.rotate(q[2]); var h=q[1]+20; shape(g,'M-4,6 L-4,'+h+' L0,'+(h-9)+' L4,'+h+' L4,6 Z',q[3],2.8); shape(g,'M-4,'+h+' L0,'+(h-9)+' L4,'+h+' L1.4,'+(h-1.6)+' L0,'+(h)+' L-1.4,'+(h-1.6)+' Z','#ffe2b8',2); shape(g,'M-1.6,'+(h-5.4)+' L0,'+(h-9)+' L1.6,'+(h-5.4)+' Z',INK,1); g.restore(); });
    var p=shape(g,'M-21,-24 L21,-24 L18,2 Q0,8 -18,2 Z','#3a4668'); shade(g,p,function(){ g.fillStyle='#5d6c9c'; g.fillRect(-20,-26,9,34); dots(g,-13,-24,2,8,3.4,function(x){ return Math.max(0,(2-x)/14)*1.3; },'#5d6c9c'); g.fillStyle='#262f4b'; g.fillRect(11,-26,14,34); g.fillStyle=CREAM; g.fillRect(-24,-14,48,9); g.fillStyle=RED; g.fillRect(-24,-12.6,48,1.6); }); shape(g,p,null,3.2);
    p=new Path2D(); p.ellipse(0,-24,21,5,0,0,Math.PI); shape(g,p,null,3); 
  }

  /* ---------- le boss : KRAK'ENCRE ---------- */
  function drawKraken(g, o){
    var rage=o&&o.rage, stun=o&&o.stun, p, body=rage?'#5a1d7a':'#3f2a78', lite=rage?'#a03bd0':'#6f52c8', dark=rage?'#2d0d45':'#231548';
    /* couronne de plumes de stylo */
    [[-40,-104,-.52,.92],[-21,-119,-.26,1.05],[0,-125,0,1.2],[21,-119,.26,1.05],[40,-104,.52,.92]].forEach(function(q,i){ if(rage && i===3) return; g.save(); g.translate(q[0],q[1]+12); g.rotate(q[2]); g.scale(q[3],q[3]); var n=shape(g,'M-9,14 C-13,-4 -7,-18 0,-34 C7,-18 13,-4 9,14 Z','#ffc21a'); shade(g,n,function(){ g.fillStyle='#c98200'; g.beginPath(); g.moveTo(2,-36); g.lineTo(14,-20); g.lineTo(14,16); g.lineTo(4,16); g.fill(); g.fillStyle='#fff3b0'; g.fillRect(-7,-8,3,16); }); shape(g,n,null,3.4); g.fillStyle=INK; g.beginPath(); g.arc(0,-6,2.4,0,T); g.fill(); g.lineWidth=2; g.beginPath(); g.moveTo(0,-8); g.lineTo(0,-30); g.stroke(); g.restore(); });
    /* manteau */
    p=shape(g,'M-52,-14 C-66,-28 -70,-58 -61,-80 C-51,-107 -26,-120 0,-120 C26,-120 51,-107 61,-80 C70,-58 66,-28 52,-14 C40,2 22,6 0,6 C-22,6 -40,2 -52,-14 Z',body);
    shade(g,p,function(){
      g.fillStyle=dark; g.beginPath(); g.moveTo(70,-130); g.bezierCurveTo(44,-80,52,-30,10,14); g.lineTo(90,20); g.lineTo(90,-130); g.fill();
      dots(g,-10,-120,70,10,6.4,function(x,y){ var e=(x-(44-(y+130)*.22+Math.sin((y+130)/140*3)*6))/26; return e>.4?0:Math.max(0,(e+1.15))*2; },dark);
      g.fillStyle=lite; g.beginPath(); g.ellipse(-34,-88,17,22,.6,0,T); g.fill(); dots(g,-66,-116,2,-48,5.6,function(x,y){ var d=Math.hypot((x+34)/17,(y+88)/22); return d<.94?0:Math.max(0,1.9-(d-.94)*2.1); },lite);
      g.fillStyle='#efe6ff'; g.beginPath(); g.ellipse(-41,-97,6,9,.7,0,T); g.fill();
      g.fillStyle=dark; [[-14,-104,5],[6,-108,3.4],[24,-96,4.4],[-52,-52,4]].forEach(function(q){ g.beginPath(); g.ellipse(q[0],q[1],q[2],q[2]*.7,0,0,T); g.fill(); });
    });
    shape(g,p,null,5);
    /* yeux */
    [[-27,1],[27,-1]].forEach(function(q){ g.save(); g.translate(q[0],-54); if(stun){ g.strokeStyle='#fff'; g.lineWidth=9; g.beginPath(); g.moveTo(-10,-10); g.lineTo(10,10); g.moveTo(10,-10); g.lineTo(-10,10); g.stroke(); g.strokeStyle=INK; g.lineWidth=5; g.stroke(); g.restore(); return; }
      var e=new Path2D(); e.ellipse(0,0,19,17,0,0,T); shape(g,e,rage?'#ff3b4e':'#fff04a'); shade(g,e,function(){ g.fillStyle=rage?'#b30016':'#ff9d1a'; g.beginPath(); g.ellipse(0,12,22,11,0,0,T); g.fill(); g.fillStyle=INK; g.beginPath(); g.ellipse(q[1]*4,1,4.6,13,0,0,T); g.fill(); g.fillStyle='#fff'; g.beginPath(); g.arc(q[1]*4-4,-6,3.4,0,T); g.fill(); g.fillStyle=dark; g.beginPath(); g.moveTo(-24*q[1],-26); g.lineTo(24*q[1],-26); g.lineTo(24*q[1],1); g.lineTo(-24*q[1],-15); g.fill(); }); shape(g,e,null,4);
      g.strokeStyle=INK; g.lineWidth=6; g.beginPath(); g.moveTo(-22*q[1],-15); g.lineTo(21*q[1],1); g.stroke(); g.restore(); });
    /* gueule */
    p=shape(g,'M-26,-25 Q0,-14 26,-25 Q22,2 0,3 Q-22,2 -26,-25 Z','#12091f'); shade(g,p,function(){ g.fillStyle='#e8456b'; g.beginPath(); g.ellipse(0,0,14,8,0,0,T); g.fill(); g.fillStyle='#fff'; [-19,-9.5,0,9.5,19].forEach(function(x,i){ g.beginPath(); g.moveTo(x-5,-25); g.lineTo(x,-9-(i===2?2:0)); g.lineTo(x+5,-25); g.fill(); }); [-11,0,11].forEach(function(x){ g.beginPath(); g.moveTo(x-4.6,5); g.lineTo(x,-6); g.lineTo(x+4.6,5); g.fill(); }); }); shape(g,p,null,4);
    if(rage){ g.strokeStyle='#ff9db0'; g.lineWidth=3; g.beginPath(); g.moveTo(14,-92); g.lineTo(24,-82); g.lineTo(20,-74); g.lineTo(32,-66); g.stroke(); }
  }
  /* un tentacule : ligne centrale pts=[x,y,…], largeur w0 -> w1 ; tracé en direct */
  var L=[], Rr=[];
  function tentacle(g, pts, w0, w1, rage, side){
    var n=pts.length/2, i, x, y, dx, dy, l, w; L.length=0; Rr.length=0;
    for(i=0;i<n;i++){ x=pts[i*2]; y=pts[i*2+1]; dx=pts[Math.min(n-1,i+1)*2]-pts[Math.max(0,i-1)*2]; dy=pts[Math.min(n-1,i+1)*2+1]-pts[Math.max(0,i-1)*2+1]; l=Math.hypot(dx,dy)||1; w=w0+(w1-w0)*(i/(n-1)); L.push(x-dy/l*w,y+dx/l*w); Rr.push(x+dy/l*w,y-dx/l*w); }
    g.beginPath(); g.moveTo(L[0],L[1]); for(i=1;i<n;i++) g.lineTo(L[i*2],L[i*2+1]); i=Math.atan2(pts[n*2-1]-pts[n*2-3],pts[n*2-2]-pts[n*2-4]); g.arc(pts[n*2-2],pts[n*2-1],w1,i+Math.PI/2,i-Math.PI/2,true); for(i=n-1;i>=0;i--) g.lineTo(Rr[i*2],Rr[i*2+1]); g.closePath();
    g.strokeStyle=CREAM; g.lineWidth=12; g.stroke(); g.strokeStyle=INK; g.lineWidth=7; g.stroke(); g.fillStyle=rage?'#5a1d7a':'#3f2a78'; g.fill();
    var Q=side>0?L:Rr; g.fillStyle=rage?'#ff9db0':'#b9a0ff'; g.beginPath();
    for(i=1;i<n-1;i++){ w=(w0+(w1-w0)*(i/(n-1)))*.34; x=pts[i*2]*.52+Q[i*2]*.48; y=pts[i*2+1]*.52+Q[i*2+1]*.48; g.moveTo(x+w,y); g.arc(x,y,w,0,T); } g.fill();
  }

  /* ---------- lettrages de BD ---------- */
  function lettering(txt, size, c0, c1, burst, rot){
    var m=mk(8,8,0,0,1).g; m.font=size+'px "Bangers","Bebas Neue",sans-serif'; var tw=m.measureText(txt).width, w=tw+size*1.5, h=size*2.1;
    var o=mk(w,h,w/2,h/2), g=o.g; g.rotate(rot===undefined?-.08:rot);
    if(burst){ var R=rng(txt.length*91+size|0), n=17, i, a, q; g.beginPath(); for(i=0;i<n*2;i++){ a=i/(n*2)*T; q=i%2?.70:.92+R()*.08; g[i?'lineTo':'moveTo'](Math.cos(a)*w*.48*q, Math.sin(a)*h*.47*q); } g.closePath(); g.lineJoin='miter'; g.strokeStyle=INK; g.lineWidth=size*.12; g.stroke(); g.fillStyle=burst; g.fill(); g.lineJoin='round'; }
    g.font=size+'px "Bangers","Bebas Neue",sans-serif'; g.textAlign='center'; g.textBaseline='middle';
    g.strokeStyle=INK; g.lineWidth=size*.26; g.strokeText(txt,size*.05,size*.09); g.strokeText(txt,0,0); g.strokeStyle='#fff'; g.lineWidth=size*.1; g.strokeText(txt,0,0);
    var f=mk(w,h,w/2,h/2), q2=f.g; q2.rotate(rot===undefined?-.08:rot); q2.font=g.font; q2.textAlign='center'; q2.textBaseline='middle'; q2.fillStyle=c0; q2.fillText(txt,0,0); q2.globalCompositeOperation='source-atop'; dots(q2,-w/2,-size*.5,w/2,size*.6,size*.11,function(x,y){ return Math.max(0,(y+size*.2)/size)*size*.075; },c1);
    g.setTransform(1,0,0,1,0,0); g.drawImage(f.c,0,0); return o;
  }

  /* ---------- la page (sol de l'arène) ---------- */
  var M=150;
  function paintPage(A, dark, s){
    var o=mk(A.w+M*2,A.h+M*2,M,M,s), g=o.g, R=rng(dark?77:31), i, w=A.w, h=A.h, p;
    var line=dark?'rgba(205,188,255,.22)':'rgba(46,111,242,.24)', soft=dark?'rgba(205,188,255,.12)':'rgba(46,111,242,.13)', paper=dark?'#1a1228':'#fbf1d9', edge=dark?CREAM:INK;
    /* la table à dessin */
    g.fillStyle='#231a33'; g.fillRect(-M,-M,w+M*2,h+M*2); g.strokeStyle='#17101f'; g.lineWidth=3; for(i=-M+34;i<h+M;i+=62){ g.beginPath(); g.moveTo(-M,i); g.lineTo(w+M,i+R()*6-3); g.stroke(); }
    dots(g,-M,-M,w+M,h+M,9,function(x,y){ var d=Math.max(-x,x-w,-y,y-h)/M; return Math.max(0,d)*5; },'#17101f');
    /* feuilles dessous, puis la page */
    g.save(); g.translate(w/2,h/2); g.rotate(.018); g.fillStyle='rgba(0,0,0,.35)'; g.fillRect(-w/2-40,-h/2-34,w+92,h+84); g.fillStyle=dark?'#3a2d52':'#d9c9a6'; g.fillRect(-w/2-44,-h/2-42,w+88,h+84); g.restore();
    g.fillStyle=paper; g.fillRect(-40,-40,w+80,h+80);
    if(!dark){ dots(g,-40,-40,w*.6,h*.62,11,function(x,y){ return Math.max(0,1-Math.hypot(x+40,y+40)/(Math.min(w,h)*.72))*4.3; },'#cfe0ff'); dots(g,w*.35,h*.35,w+40,h+40,11,function(x,y){ return Math.max(0,1-Math.hypot(w+40-x,h+40-y)/(Math.min(w,h)*.72))*4.3; },'#ffe99a'); }
    else dots(g,-40,-40,w+40,h+40,11,function(x,y){ var d=Math.hypot(x-w/2,y-h/2)/Math.hypot(w/2,h/2); return Math.max(0,d-.42)*5.2; },'#33224f');
    /* sol fourni en image : il remplace le papier et les esquisses, le cadre reste */
    p=loaded[dark?'page_noire':'page_claire'];
    if(p){ var pk=Math.max((w+80)/p.width,(h+80)/p.height), rot=(w>h)!==(p.width>p.height); g.save(); g.beginPath(); g.rect(-40,-40,w+80,h+80); g.clip(); g.translate(w/2,h/2); if(rot){ g.rotate(Math.PI/2); pk=Math.max((h+80)/p.width,(w+80)/p.height); } g.drawImage(p,-p.width*pk/2,-p.height*pk/2,p.width*pk,p.height*pk); g.restore(); }
    else {
    /* esquisses au crayon bleu */
    g.strokeStyle=line; g.lineWidth=2.4; var cx=w/2, cy=h/2, r0=Math.min(w,h)*.29;
    [1,.93,.56].forEach(function(k){ g.beginPath(); g.arc(cx,cy,r0*k,0,T); g.stroke(); g.beginPath(); g.arc(cx+1.4,cy-1,r0*k+1.6,.4,T*.9); g.stroke(); });
    star(g,cx,cy,r0*.93,null,5,.382); g.stroke(); star(g,cx,cy,r0*.2,null,8,.5); g.stroke();
    g.fillStyle=line; g.font='22px "Bangers",sans-serif'; g.textAlign='center'; g.textBaseline='middle'; 'ABRACADABRA★ENCRE★PLUME★ABRACADABRA★ENCRE★PLUME★'.split('').forEach(function(c,k,L0){ var a=k/L0.length*T; g.save(); g.translate(cx+Math.cos(a)*r0*.75,cy+Math.sin(a)*r0*.75); g.rotate(a+Math.PI/2); g.fillText(c,0,0); g.restore(); });
    g.strokeStyle=soft; g.lineWidth=2;
    function sk(fx,fy,fn){ g.save(); g.translate(w*fx,h*fy); fn(); g.restore(); }
    sk(.12,.13,function(){ g.beginPath(); for(var a=0;a<T*3.4;a+=.22) g[a?'lineTo':'moveTo'](Math.cos(a)*a*3.1,Math.sin(a)*a*3.1); g.stroke(); });
    sk(.88,.14,function(){ star(g,0,0,46,null,9,.6); g.stroke(); g.font='30px "Bangers",sans-serif'; g.fillStyle=soft; g.fillText('PAF ?',0,2); });
    sk(.13,.86,function(){ g.strokeRect(-34,-26,52,52); g.strokeRect(-18,-42,52,52); [[-34,-26],[18,-26],[-34,26],[18,26]].forEach(function(q){ g.beginPath(); g.moveTo(q[0],q[1]); g.lineTo(q[0]+16,q[1]-16); g.stroke(); }); });
    sk(.86,.85,function(){ g.beginPath(); g.ellipse(0,0,58,34,0,0,T); g.moveTo(-26,28); g.lineTo(-40,56); g.lineTo(-8,33); g.stroke(); g.font='26px "Bangers",sans-serif'; g.fillStyle=soft; g.fillText('…',0,0); });
    for(i=0;i<9;i++) sk(.08+R()*.84,.1+R()*.8,function(){ var a=R()*T, l=30+R()*70; g.beginPath(); g.moveTo(0,0); g.lineTo(Math.cos(a)*l,Math.sin(a)*l); g.moveTo(5,7); g.lineTo(5+Math.cos(a+.05)*l*.8,7+Math.sin(a+.05)*l*.8); g.stroke(); });
    }
    /* cadre de la case */
    g.strokeStyle=edge; g.lineJoin='miter'; g.lineWidth=7; g.strokeRect(-9,-9,w+18,h+18); g.lineWidth=2; g.beginPath(); g.moveTo(-17,-14); g.lineTo(w+22,-18); g.lineTo(w+17,h+20); g.lineTo(-20,h+16); g.closePath(); g.stroke(); g.lineJoin='round';
    g.fillStyle=edge; g.font='15px "Bebas Neue",sans-serif'; g.textAlign='left'; g.fillText('SANG D’ENCRE',-6,-28); g.textAlign='right'; g.fillText('PLANCHE N° 1',w+4,-28);
    /* objets posés sur la table */
    function pencil(x,y,a,len,col){ g.save(); g.translate(x,y); g.rotate(a); g.fillStyle='rgba(0,0,0,.35)'; g.fillRect(4,6,len,17); shape(g,'M0,0 L'+len+',0 L'+(len+26)+',8.5 L'+len+',17 L0,17 Z','#ffe2b8',3.4); shape(g,'M0,0 L'+len+',0 L'+(len-4)+',5.6 L'+len+',11 L'+(len-4)+',17 L0,17 Z',col,3.4); g.fillStyle='rgba(255,255,255,.35)'; g.fillRect(4,2.6,len-10,3.2); shape(g,'M'+(len+17)+',5.6 L'+(len+26)+',8.5 L'+(len+17)+',11.4 Z',INK,2); shape(g,'M-16,0 L0,0 L0,17 L-16,17 Z','#ff8aa8',3.4); g.restore(); }
    pencil(w*.1,h+74,-.03,Math.min(300,w*.4),'#19b36b'); pencil(w+72,h*.62,-1.5,Math.min(260,h*.32),'#ff8a1f');
    g.save(); g.translate(-112,h*.1); g.rotate(.02); g.fillStyle='rgba(0,0,0,.35)'; g.fillRect(5,7,44,h*.62); shape(g,'M0,0 H44 V'+(h*.62)+' H0 Z','#ffd23a',3.4); g.strokeStyle=INK; g.lineWidth=2; g.beginPath(); for(i=0;i<h*.62-12;i+=11){ g.moveTo(44,8+i); g.lineTo(44-((i/11)%5?9:18),8+i); } g.stroke(); g.restore();
    g.save(); g.translate(w*.72,-108); g.rotate(-.08); g.fillStyle='rgba(0,0,0,.35)'; g.fillRect(5,7,92,40); shape(g,'M0,0 H92 V40 H0 Z','#ffffff',3.4); shape(g,'M32,0 H92 V40 H32 Z',BLU,3.4); g.fillStyle='#fff'; g.font='20px "Bebas Neue",sans-serif'; g.textAlign='center'; g.fillText('GOMME',62,22); g.restore();
    return o;
  }

  /* une tache d'encre au sol */
  function splat(g, x, y, r, col, R){ var i, n=9, a, q; g.fillStyle=col; g.beginPath(); for(i=0;i<n;i++){ a=i/n*T; q=r*(.62+R()*.5); g[i?'quadraticCurveTo':'moveTo'](x+Math.cos(a-.35)*r*.62, y+Math.sin(a-.35)*r*.5, x+Math.cos(a)*q, y+Math.sin(a)*q*.78); } g.closePath(); g.fill(); for(i=0;i<6;i++){ a=R()*T; q=r*(1+R()*.75); g.beginPath(); g.arc(x+Math.cos(a)*q,y+Math.sin(a)*q*.78,r*(.06+R()*.13),0,T); g.fill(); } }

  /* ---------- icônes des sorts (boutons et cartes), dans un carré de 48 ---------- */
  function icon(g, k){
    if(k==='trait'){ g.save(); g.rotate(-.72); shape(g,'M-22,-5 L-6,-5 L-6,5 L-22,5 Z','#241a38',3.2); shape(g,'M-7,-8 Q8,-10 22,0 Q8,10 -7,8 Z','#ffc21a',3.4); shape(g,'M-10,-8.6 L-5,-8.6 L-5,8.6 L-10,8.6 Z',YEL,2.6); g.fillStyle=INK; g.beginPath(); g.arc(3,0,2.6,0,T); g.fill(); g.strokeStyle=INK; g.lineWidth=2; g.beginPath(); g.moveTo(4,0); g.lineTo(19,0); g.stroke(); g.restore(); g.fillStyle='#35c6ff'; [[14,-19,2.6],[20,-11,2]].forEach(function(q){ g.beginPath(); g.arc(q[0],q[1],q[2],0,T); g.fill(); }); }
    else if(k==='dash') [[-15,'#7fd0e6'],[-2,'#a8ecff'],[12,'#ffffff']].forEach(function(q){ shape(g,'M'+(q[0]-9)+',-15 L'+(q[0]-1)+',-15 L'+(q[0]+9)+',0 L'+(q[0]-1)+',15 L'+(q[0]-9)+',15 L'+q[0]+',0 Z',q[1],3.2); });
    else if(k==='gomme'){ g.save(); g.rotate(-.5); shape(g,'M-18,-9 H18 V9 H-18 Z','#fff',3.4); shape(g,'M-6,-9 H18 V9 H-6 Z','#ff7aa2',3.4); g.restore(); g.fillStyle='#fff'; [[-13,16,2.6],[-6,19,2],[-19,12,1.8]].forEach(function(q){ g.beginPath(); g.arc(q[0],q[1],q[2],0,T); g.fill(); }); }
    else if(k==='boum'){ star(g,0,0,21,null,9,.62); shape0(g,'#ff8a1f'); star(g,0,0,14,null,9,.6,.2); g.fillStyle=YEL; g.fill(); shape(g,'M-3.4,-11 L3.6,-11 L2,3 L-2,3 Z',INK); g.fillStyle=INK; g.beginPath(); g.arc(0,8,2.7,0,T); g.fill(); }
    else { shape(g,'M0,16 C-24,0 -17,-17 -7,-15 Q-1,-14 0,-8 Q1,-14 7,-15 C17,-17 24,0 0,16 Z','#ff2d55',3.4); g.fillStyle='#fff'; g.beginPath(); g.ellipse(-8,-7,3.4,2.4,-.6,0,T); g.fill(); }
  }
  function shape0(g, col){ g.fillStyle=col; g.fill(); g.strokeStyle=INK; g.lineWidth=3.4; g.stroke(); }

  /* ---------- fabrication de tous les sprites à l'échelle de l'écran ---------- */
  function build(scale){
    S=scale; var K={}, i;
    K.idle=[0,.5,1,.5].map(function(b,k){ return spr('mage',84,92,46,82,function(g){ drawMage(g,{breath:b*1.4,lag:b*1.5}); }); });
    K.blink=spr('mage',84,92,46,82,function(g){ drawMage(g,{breath:0,blink:true}); });
    K.run=[]; for(i=0;i<8;i++) K.run.push(spr(i<4?'mage_court1':'mage_court2',84,92,46,82,(function(k){ return function(g){ drawMage(g,{walk:k/8,lag:3+Math.sin(k/8*T*2)*2}); }; })(i)));
    K.hurt=spr('mage_touche',84,92,46,82,function(g){ drawMage(g,{hurt:true,lag:-4}); });
    K.pics=!!loaded.mage;
    K.pen=spr('plume',96,40,58,20,drawPen,2.2);
    K.blot=spr('tache',62,50,31,42,function(g){ drawBlot(g); });
    K.big=spr('grosse_tache',108,96,54,84,function(g){ g.scale(1.75,1.75); drawBlot(g,true); },3);
    K.well=spr('encrier',56,60,28,52,function(g){ drawInkwell(g); });
    K.wellOpen=spr('encrier_tir',56,60,28,52,function(g){ drawInkwell(g,true); });
    K.plane=spr('avion',64,52,32,26,drawPlane);
    K.pot=spr('pot',64,82,32,70,drawPot);
    K.boss=spr('kraken',164,194,82,172,function(g){ drawKraken(g); },4);
    K.bossRage=spr('kraken_rage',164,194,82,172,function(g){ drawKraken(g,{rage:true}); },4);
    K.bossStun=[spr('kraken_ko',164,194,82,172,function(g){ drawKraken(g,{stun:true}); },4), spr('kraken_ko',164,194,82,172,function(g){ drawKraken(g,{stun:true,rage:true}); },4)];
    function ball(r, c0, c1){ var o=mk(r*2+12,r*2+12,r+6,r+6), g=o.g; g.fillStyle=CREAM; g.beginPath(); g.arc(0,0,r+4.6,0,T); g.fill(); g.fillStyle=INK; g.beginPath(); g.arc(0,0,r+2.4,0,T); g.fill(); g.fillStyle=c0; g.beginPath(); g.arc(0,0,r,0,T); g.fill(); g.fillStyle=c1; g.beginPath(); g.arc(-r*.12,-r*.12,r*.5,0,T); g.fill(); return o; }
    K.bul=ball(6.4,'#ff0a2b','#ffe9ec'); K.bulBig=ball(11,'#ff0a2b','#ffd0d6'); K.bulMine=ball(6.4,BLU,'#e2f0ff');
    function bolt(k){ var o=mk(58*k,26*k,34*k,13*k), g=o.g; g.scale(k,k); shape(g,'M-30,0 L-8,-7 L-12,-2 L4,-8.5 Q18,-6 20,0 Q18,6 4,8.5 L-12,2 L-8,7 Z',null,7,CREAM); shape(g,'M-30,0 L-8,-7 L-12,-2 L4,-8.5 Q18,-6 20,0 Q18,6 4,8.5 L-12,2 L-8,7 Z',YEL,3.4); shape(g,'M-6,0 L4,-5 Q14,-4 16,0 Q14,4 4,5 Z','#35c6ff'); g.fillStyle='#fff'; g.beginPath(); g.ellipse(8,-.5,5,2.2,0,0,T); g.fill(); return o; }
    K.bolt=bolt(.82); K.boltBig=bolt(1.35);
    K.shadow=(function(){ var o=mk(44,20,22,10), g=o.g; g.fillStyle='rgba(13,10,20,.3)'; g.beginPath(); g.ellipse(0,0,20,8,0,0,T); g.fill(); return o; })();
    K.shadowS=(function(){ var o=mk(18,10,9,5), g=o.g; g.fillStyle='rgba(13,10,20,.26)'; g.beginPath(); g.ellipse(0,0,7.5,3.4,0,0,T); g.fill(); return o; })();
    K.drop={}; [['ink','#1d1430'],['vio','#6f52c8'],['yel',YEL],['blu','#35c6ff'],['red','#ff2d55'],['wht','#ffffff']].forEach(function(q){ var o=mk(16,16,8,8), g=o.g; shape(g,'M-7,0 Q0,-6 6,0 Q0,6 -7,0 Z',q[1],1.6); K.drop[q[0]]=o; });
    K.ono={
      boum:lettering('BOUM !',62,YEL,'#ff7a00','#e8380d'), gomme:lettering('GOMMÉ !',34,'#fff','#ff9dbd','#ff5a8a'), splash:lettering('SPLASH !',46,'#e6dcff','#9a78ff','#4b2a9c'), crac:lettering('CRAC !',42,'#fff','#ff9aa5',RED),
      aie:lettering('AÏE !',30,'#fff','#ff8a98',RED), ploc:lettering('PLOC !',27,'#e6dcff','#9a78ff'), paf:lettering('PAF !',28,YEL,'#ff9a1f'), tchac:lettering('TCHAC !',28,'#fff','#8fdcff'), ko:lettering('K.O. !',30,YEL,'#ff7a00'), fiou:lettering('FIOUU !',22,'#fff','#ff9aa5')
    };
    K.big_boum=lettering('BOUM',58,YEL,'#ff7a00',null,0);
    K.icons={}; ['trait','dash','gomme','boum','coeur'].forEach(function(k){ var o=mk(56,56,28,28), im=loaded['icone_'+k]; if(im) o.g.drawImage(im,-24,-24,48,48); else icon(o.g,k); K.icons[k]=o; });
    K.heart=(function(){ var o=mk(30,28,15,14), g=o.g; g.scale(.66,.66); icon(g,'coeur'); return o; })();
    K.heartOff=(function(){ var o=mk(30,28,15,14), g=o.g; g.scale(.66,.66); shape(g,'M0,16 C-24,0 -17,-17 -7,-15 Q-1,-14 0,-8 Q1,-14 7,-15 C17,-17 24,0 0,16 Z','rgba(13,10,20,.55)',3.4); return o; })();
    return K;
  }

  CG.mageArt={ M:M, build:build, pic:function(k){ return loaded[k]; }, loadImages:loadImages, page:paintPage, tentacle:tentacle, splat:splat, mage:drawMage, pen:drawPen, kraken:drawKraken, blot:drawBlot, inkwell:drawInkwell, plane:drawPlane, pot:drawPot, icon:icon, dots:dots, rng:rng, mk:mk, sticker:sticker, IMAGES:IMAGES, INK:INK, CREAM:CREAM, RED:RED, YEL:YEL, BLU:BLU };
})();
