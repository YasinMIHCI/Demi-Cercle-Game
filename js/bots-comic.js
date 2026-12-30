/* BATTLE BOTS — la bande dessinée : l'écran VS d'avant-match et la page de la fin du combat.

   vs(cv, sides, kit)            → {draw:function(ms)} : les équipes face à face de part et d'autre d'un éclair ;
   page(cv, end, kit, step, done) → dessine la page case par case (step à chaque case, done à la fin).

   Rien n'est joué ici : l'hôte a gardé trois moments du combat (sagaTurn dans js/bots.js : terrain, place
   des tanks, coup porté) et on les redessine en grand. kit : ce que js/bots.js prête (dessin d'un tank
   en autocollant, couleurs, cartes…). Tous les textes sont ici : LINES, TITLES, SAY, CAPS. */
(function(){
  'use strict';
  var CG=window.CG, F=CG.botsFx, W=960, H=540;
  var DISPLAY='"Bebas Neue", Oswald, sans-serif', BODY='Oswald, "Arial Narrow", sans-serif';

  /* ---------- les textes ---------- */
  /* la phrase d'accroche de chaque tank (écran VS) */
  var LINES={
    titan:['Lent ? Non. Inévitable.','Je ne bouge pas. Toi, si.','Pousse-toi, petit.'],
    ranger:['Mission du jour : toi.','Casque mis. Pitié enlevée.','Prêt. Et toi ? Non.'],
    viper:['Trop lent, mon grand.','Ssssalut. Et adieu.','Cligne des yeux, pour voir.'],
    bousier:['Ma boule t’adore déjà.','Ça roule ? Ça va rouler.','Je pousse, tu tombes.'],
    frelon:['Bzzz. T’es cuit.','Ça va piquer un peu.','Reste sous tension.'],
    mortier:['Regarde en l’air.','Quatre obus à ton nom.','Météo : averses d’obus.'],
    spectre:['J’ai faim de tes PV.','Mon missile connaît ton adresse.','Ne te retourne pas.'],
    drone:['45 PV, zéro peur.','Vu d’ici, t’es minuscule.','Attrape-moi si tu peux.'],
    phantom:['Les murs ? Quels murs ?','Je te hante déjà.','Bouh.'],
    boss:['DES MIETTES.','ÉCRASER.','TOUT PETITS TANKS.'],
    oxyde:['TOUT ROUILLE. SAUF MOI.','TES BOULONS M’APPARTIENNENT.','INSPIRE. MOI, J’EXPIRE.'],
    omega:['TROIS TÊTES. UN SEUL REPAS.','JE SUIS LA MISE À JOUR.','PLUS DE TERRAIN. PLUS DE TOI.'],
    gen:['Bzzzzzz.','…','Danger : haute tension.']
  };
  /* le titre de la page, selon la carte */
  var TITLES={shibuya:'NUIT ROUGE À SHIBUYA', prison:'LA GRANDE ÉVASION', docks:'COUP DE TABAC AUX DOCKS', ice:'COUP DE FROID', volcano:'ÇA CHAUFFE !', moon:'ON A MARCHÉ SUR MON TANK',
    desert:'MIRAGES ET CARNAGES', factory:'ACCIDENT DU TRAVAIL', jungle:'LA LOI DE LA JUNGLE', sky:'CHUTES LIBRES', canyon:'RÈGLEMENT DE COMPTES', cave:'ÉCLATS DE CRISTAL',
    reef:'20 000 OBUS SOUS LES MERS', fort:'LE SIÈGE', airship:'ZONE DE TURBULENCES',
    stadium:'LE GRAND SOIR DU COLISÉE', scrap:'BONS POUR LA CASSE', forge:'LE DRAGON DU HAUT FOURNEAU', final:'DESTINATION FINALE'};
  /* ce que dit la victime (ou le tireur maladroit) */
  var SAY={
    hit:['Aïe.','C’était pas prévu.','Ma peinture !','Qui a éteint la lumière ?','Même pas m… AÏE !','Ça, c’est petit.'],
    self:['Personne n’a vu, hein ?','C’était une stratégie.','Je me suis eu.','Qui a tiré ?!'],
    friend:['On est dans la MÊME équipe !','Merci, l’ami…','Et moi, je compte pas ?'],
    miss:['C’était pour te faire peur.','Le vent. C’est le vent.','Tir de sommation.','J’ai glissé chef.'],
    drown:['Glou.','Elle est bonne !','C’était voulu.','J’ai pas pris ma bouée !'],
    burn:['CHAUD CHAUD CHAUD !','Ça sent le cramé.','Mauvais bain !'],
    wind:['Aaaaaaaah…','Et le sol, il est où ?','Je peux voleeeer…'],
    ko:['Revanche !','C’est truqué !','Je reviendrai…','Dis à ma maman…','Argh.','J’allais gagner.']
  };
  /* la voix du narrateur : A tireur, B victime, W arme */
  var CAPS={
    hit:['A sort l’arme : W.','W. Signé A.','B n’a rien vu venir.'],
    self:['B trouve enfin sa cible : B.','Le pire ennemi de B ? B.'],
    friend:['A vise un ennemi. Et touche B.','Avec des alliés comme A…'],
    miss:['A visait B. Si, si.','A a raté B. De beaucoup.','B n’a même pas bougé.'],
    alone:['Personne n’a poussé B.','B y est allé tout seul.','Pendant ce temps, B…'],
    drown:['B prend un bain.','B découvre la baignade.'],
    burn:['B prend un bain très chaud.','B a fondu devant le danger.'],
    wind:['B découvre la gravité.','B a raté la marche.'],
    ko:['Fin de l’histoire pour B.','A en termine avec B.','Et là, plus un bruit.'],
    kowet:['B quitte la partie. Par en bas.','Fin de l’histoire pour B.'],
    cat:['Et puis, il est arrivé.']
  };

  /* ---------- outils ---------- */
  function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }
  function pick(a, n){ return a[Math.abs(Math.round(n))%a.length]; }
  function box(P){ var x=P.map(function(p){ return p[0]; }), y=P.map(function(p){ return p[1]; }), x0=Math.min.apply(0,x), y0=Math.min.apply(0,y); return {x:x0, y:y0, w:Math.max.apply(0,x)-x0, h:Math.max.apply(0,y)-y0}; }
  function poly(c, P){ c.beginPath(); P.forEach(function(p,i){ if(i) c.lineTo(p[0],p[1]); else c.moveTo(p[0],p[1]); }); c.closePath(); }
  function mix(hex, to, k){
    function p(h){ var n=parseInt(String(h).slice(1),16)||0; return [(n>>16)&255,(n>>8)&255,n&255]; }
    var a=p(hex), b=p(to); return 'rgb('+a.map(function(v,i){ return Math.round(v+(b[i]-v)*k); }).join(',')+')';
  }
  /* texte affiché avec un gros contour ; o : size, col, ink, lw, align, font, skew, rot, max (largeur : on réduit) */
  function txt(c, s, x, y, o){
    c.save(); c.translate(x,y); if(o.rot) c.rotate(o.rot); if(o.skew) c.transform(1,0,o.skew,1,0,0);
    var z=o.size; c.font=(o.w||'')+' '+z+'px '+(o.font||DISPLAY);
    if(o.max){ var m=c.measureText(s).width; if(m>o.max){ z=Math.max(o.min||8, z*o.max/m); c.font=(o.w||'')+' '+z+'px '+(o.font||DISPLAY); while(s.length>2 && c.measureText(s).width>o.max+1) s=s.slice(0,-2)+'…'; } }
    c.textAlign=o.align||'left'; c.textBaseline=o.base||'alphabetic'; c.lineJoin='round';
    if(o.lw!==0){ c.strokeStyle=o.ink||'#000'; c.lineWidth=o.lw||z*0.2; c.strokeText(s,0,0); }
    c.fillStyle=o.col||'#fff'; c.fillText(s,0,0);
    var r=c.measureText(s).width; c.restore(); return r;
  }
  /* coupe un texte en lignes, de longueurs proches (pas de mot seul en bas, pas de « ? » à la ligne) */
  function wrap(c, s, max){
    s=s.replace(/ ([?!:;])/g, '\u00a0$1').replace(/ (..?)$/, '\u00a0$1');
    function cut(m){ var out=[], line=''; s.split(' ').forEach(function(w){ var t=line ? line+' '+w : w; if(line && c.measureText(t).width>m){ out.push(line); line=w; } else line=t; }); if(line) out.push(line); return out; }
    var L=cut(max), n=L.length; if(n<2) return L;
    for(var m=max*0.95;m>max*0.4;m-=max*0.05){ var q=cut(m); if(q.length>n) break; L=q; }
    return L;
  }
  /* trame de points, plus gros vers le bas (dir=1) ou vers le haut (-1) ; b : zone, s : pas */
  function dots(c, b, s, col, from, to){
    c.fillStyle=col; c.beginPath();
    for(var j=0,y=b.y;y<b.y+b.h+s;y+=s*0.86,j++){
      var k=(y-b.y)/b.h, r=s*0.5*clamp(from+(to-from)*k, 0, 1); if(r<0.4) continue;
      for(var x=b.x+(j%2)*s/2;x<b.x+b.w+s;x+=s){ c.moveTo(x+r,y); c.arc(x,y,r,0,Math.PI*2); }
    }
    c.fill();
  }
  /* lignes de vitesse qui convergent vers x,y ; hole : rayon laissé libre */
  function rays(c, x, y, R, hole, n, col, seed){
    var r=F.seeded(seed*131+7);
    c.fillStyle=col; c.beginPath();
    for(var i=0;i<n;i++){ var a=(i+r()*0.9)/n*Math.PI*2, w=0.008+r()*0.022, h=hole*(0.85+r()*0.5); c.moveTo(x+Math.cos(a)*h, y+Math.sin(a)*h); c.lineTo(x+Math.cos(a-w)*R, y+Math.sin(a-w)*R); c.lineTo(x+Math.cos(a+w)*R, y+Math.sin(a+w)*R); }
    c.fill();
  }
  /* bulle : texte dans une forme ronde, avec une queue vers tx,ty. x,y : centre */
  function bubble(c, s, x, y, tx, ty, size, max, area){
    c.save(); c.font='600 '+size+'px '+BODY; var L=wrap(c, s, max), w=0; L.forEach(function(l){ w=Math.max(w, c.measureText(l).width); });
    var bw=w/2+size*0.95, bh=L.length*size*0.6+size*0.62;
    if(area){ x=clamp(x, area.x+bw+6, area.x+area.w-bw-6); y=clamp(y, area.y+bh+6, area.y+area.h-bh-6); }
    var a=Math.atan2(ty-y, tx-x), d=Math.hypot(tx-x, ty-y), e=Math.min(d*0.82, Math.hypot(Math.cos(a)*bw, Math.sin(a)*bh)+size*1.3);
    function shape(){
      c.beginPath(); for(var i=0;i<=48;i++){ var t=i/48*Math.PI*2, q=0.62, cx=Math.cos(t), cy=Math.sin(t); c.lineTo(x+bw*Math.sign(cx)*Math.pow(Math.abs(cx),q), y+bh*Math.sign(cy)*Math.pow(Math.abs(cy),q)); } c.closePath();
    }
    function tail(){ c.beginPath(); c.moveTo(x+Math.cos(a+0.42)*bw*0.66, y+Math.sin(a+0.42)*bh*0.66); c.lineTo(x+Math.cos(a)*e, y+Math.sin(a)*e); c.lineTo(x+Math.cos(a-0.42)*bw*0.66, y+Math.sin(a-0.42)*bh*0.66); }
    c.lineJoin='round'; c.strokeStyle='#000'; c.lineWidth=size*0.26; shape(); c.stroke(); tail(); c.stroke();
    c.fillStyle='#fff'; shape(); c.fill(); tail(); c.fill();
    c.fillStyle='#000'; c.textAlign='center'; c.textBaseline='middle';
    L.forEach(function(l,i){ c.fillText(l, x, y+(i-(L.length-1)/2)*size*1.18+size*0.04); });
    c.restore();
    return {x:x-bw, y:y-bh, w:bw*2, h:bh*2};
  }
  /* cartouche du narrateur : coin haut gauche (ou bas gauche si up) ; rend sa hauteur */
  function caption(c, s, x, y, size, max, up){
    c.save(); c.font='600 '+size+'px '+BODY; var L=wrap(c, s, max-size), w=0, h; L.forEach(function(l){ w=Math.max(w, c.measureText(l).width); });
    w+=size; h=L.length*size*1.2+size*0.55; if(up) y-=h;
    c.fillStyle='#000'; c.fillRect(x+5,y+5,w,h); c.fillStyle='#FFE96B'; c.fillRect(x,y,w,h); c.strokeStyle='#000'; c.lineWidth=4; c.strokeRect(x,y,w,h);
    c.fillStyle='#000'; c.textBaseline='middle'; L.forEach(function(l,i){ c.fillText(l, x+size/2, y+size*0.88+i*size*1.2); });
    c.restore(); return h;
  }
  /* étiquette d'un nom, penchée */
  function plate(c, s, x, y, size, col, align, max){
    c.save(); c.textAlign='left'; c.font=size+'px '+DISPLAY; while(max && size>9 && c.measureText(s).width+size*0.8>max){ size-=1; c.font=size+'px '+DISPLAY; }
    var w=c.measureText(s).width+size*0.8, x0=align==='right' ? x-w : align==='center' ? x-w/2 : x;
    c.translate(x0, y); c.transform(1,0,-0.16,1,0,0); c.fillStyle='#000'; c.fillRect(0,-size*0.98,w,size*1.2); c.fillStyle=col; c.fillRect(0,size*0.22,w,size*0.12);
    c.fillStyle='#fff'; c.textBaseline='alphabetic'; c.transform(1,0,0.16,1,0,0); c.fillText(s, size*0.4, 0); c.restore(); return w;
  }

  /* ======================= ÉCRAN VS =======================
     sides : [{col, tanks:[{t (tank), col, name, sub}], cap (nom de l'équipe)}]. Deux camps : une diagonale et
     un éclair ; plus : des bandes penchées. Tout est peint une fois, puis glissé en place. */
  function vs(cv, sides, kit){
    var w=cv.width, h=cv.height, c=cv.getContext('2d'), n=sides.length, seed=kit.seed||1, parts=[], word=null;
    function layer(P, side, i, area){
      var o=document.createElement('canvas'); o.width=w; o.height=h; var q=o.getContext('2d'), b=box(P);
      q.save(); poly(q, P); q.clip();
      var g=q.createLinearGradient(b.x,b.y,b.x+b.w*0.3,b.y+b.h); g.addColorStop(0,mix(side.col,'#000000',0.15)); g.addColorStop(1,mix(side.col,'#000000',0.72));
      q.fillStyle=g; q.fillRect(b.x,b.y,b.w,b.h);
      rays(q, area.x+area.w/2, area.y+area.h*0.55, w, Math.min(area.w,area.h)*0.5, 46, 'rgba(255,255,255,0.13)', seed+i);
      dots(q, b, Math.max(5, w/90), 'rgba(0,0,0,0.38)', -0.35, 0.95);
      var T=side.tanks, m=T.length, duo=n===2, u=Math.min(area.w/(m>1 ? 78 : 60), area.h/(duo ? 58 : 66)), small=Math.max(11, Math.min(area.w*(duo ? 0.052 : 0.085), h*0.062));
      /* les tanks : un seul au milieu ; plusieurs en quinconce */
      T.slice(0,4).forEach(function(a, j){
        var fx=m===1 ? 0.5 : m===2 ? [0.3,0.68][j] : m===3 ? [0.5,0.24,0.76][j] : [0.27,0.7,0.3,0.74][j], fy=m===1 ? (duo ? 0.56 : 0.5) : m===2 ? [0.4,0.62][j] : m===3 ? [0.36,0.64,0.64][j] : [0.32,0.34,0.64,0.66][j];
        var s=kit.spec(a.t), k=u*(m>2 ? 0.62 : m===2 ? 0.8 : 1)*Math.pow(30/s.w, 0.6), x=area.x+area.w*fx, y=area.y+area.h*fy;
        if(s.tall){ k=Math.min(area.h*0.56/(s.h+s.tall), area.w*0.95/(s.w*1.5)); x=area.x+area.w*0.54; y=area.y+area.h*0.8-s.h*k/2; }   /* dragon : le cou et les ailes doivent tenir sous la bulle */
        q.fillStyle='rgba(0,0,0,0.45)'; q.beginPath(); q.ellipse(x, y+s.h*k*0.62, s.w*k*0.66, s.w*k*0.1, 0, 0, Math.PI*2); q.fill();
        kit.stick(q, Object.assign({}, a.t, {aim:side.flip ? Math.PI*0.86 : Math.PI*0.14}), a.col, {x:x, y:y, k:k, ink:Math.max(1.5, w/330), rim:Math.max(1.5, w/330)});
      });
      /* noms, puis la phrase d'un des tanks */
      var al=duo ? (i ? 'right' : 'left') : 'center', nx=duo ? (i ? b.x+b.w-w*0.02 : b.x+w*0.025) : area.x+area.w/2, big=Math.min(h*(duo ? 0.125 : 0.1), area.w*(duo ? 0.2 : 0.17));
      if(side.cap || m===1){
        var a0=T[0];
        plate(q, (side.cap||a0.name).toUpperCase(), nx, area.y+area.h-small*1.42-big*0.34, big, side.col, al, area.w*(duo ? 0.8 : 0.92));
        txt(q, side.sub||a0.sub, nx, area.y+area.h-small*0.35, {size:small, col:'#FFE600', align:al, max:area.w*0.92, font:BODY, w:'600'});
      } else T.forEach(function(a, j){
        plate(q, a.name.toUpperCase(), nx, area.y+area.h-small*0.6-(m-1-j)*big*0.86, big*0.66, a.col, al, area.w*0.6);
      });
      var say=side.line!==undefined ? side.line : pick(LINES[T[0].t.type]||['…'], seed+i*7+(T[0].t.seat||0));
      if(say && (duo || area.w>w*0.2)) bubble(q, say, area.x+area.w*(duo ? (i ? 0.6 : 0.4) : 0.5), area.y+area.h*0.13, area.x+area.w*(m===1 ? 0.5 : m===2 ? 0.3 : 0.5), area.y+area.h*(duo ? 0.4 : 0.38), Math.max(11, small*(duo ? 1 : 0.92)), area.w*(duo ? 0.62 : 0.74), {x:area.x+(duo && i ? area.w*0.08 : 2), y:area.y, w:area.w*(duo ? 0.92 : 1)-4, h:area.h});
      q.restore();
      return o;
    }
    if(n===2){
      var a=w*0.575, z=w*0.425;
      parts.push({cv:layer([[0,0],[a,0],[z,h],[0,h]], sides[0], 0, {x:0, y:0, w:w*0.49, h:h}), dx:-1, dy:0});
      sides[1].flip=true;
      parts.push({cv:layer([[a,0],[w,0],[w,h],[z,h]], sides[1], 1, {x:w*0.51, y:0, w:w*0.49, h:h}), dx:1, dy:0});
      word={txt:'VS', pal:'boom', w:Math.min(w*0.2, h*0.42), x:w*0.5, y:h*0.5, t0:240, end:1e9};
    } else {
      var rows=n>4 || (w/h<1.5 && n>3) ? 2 : 1, per=Math.ceil(n/rows);
      sides.forEach(function(s, i){
        var r=Math.floor(i/per), cnt=r===rows-1 ? n-per*(rows-1) : per, j=i-r*per, cw=w/cnt, rh=h/rows, sk=Math.min(cw*0.12, rh*0.12), x0=j*cw, y0=r*rh;
        s.flip=j>=cnt/2;
        parts.push({cv:layer([[j ? x0+sk : 0,y0],[j<cnt-1 ? x0+cw+sk : w,y0],[j<cnt-1 ? x0+cw-sk : w,y0+rh],[j ? x0-sk : 0,y0+rh]], s, i, {x:x0, y:y0, w:cw, h:rh}), dx:rows===1 ? 0 : (r ? 1 : -1), dy:rows===1 ? (j%2 ? 1 : -1) : 0,
          line:j ? [[x0+sk,y0],[x0-sk,y0+rh]] : null, row:r && !j ? y0 : 0});
      });
    }
    /* l'éclair, redessiné à chaque image : il crépite */
    function bolt(x0, y0, x1, y1, lw, jag, live){
      var R=F.seeded(seed*7+(live||0)+3), P=[[x0,y0]], m=7;
      for(var i=1;i<m;i++){ var k=i/m, o=(i%2 ? 1 : -1)*jag*(0.6+R()*0.6); P.push([x0+(x1-x0)*k+o, y0+(y1-y0)*k+(R()-0.5)*jag*0.6]); }
      P.push([x1,y1]);
      [['#000',lw*2.1],['#FFD400',lw*1.25],['#fff',lw*0.5]].forEach(function(q){ c.beginPath(); P.forEach(function(p,j){ if(j) c.lineTo(p[0],p[1]); else c.moveTo(p[0],p[1]); }); c.strokeStyle=q[0]; c.lineWidth=q[1]; c.lineJoin='miter'; c.miterLimit=6; c.stroke(); });
    }
    return {draw:function(t, still){
      var k=still ? 1 : clamp(t/240,0,1), e=1-Math.pow(1-k,3), sh=!still && t>=240 && t<560 ? (560-t)/320*w*0.012 : 0;
      c.setTransform(1,0,0,1,0,0); c.fillStyle='#000'; c.fillRect(0,0,w,h);
      c.translate((Math.random()-0.5)*2*sh, (Math.random()-0.5)*2*sh);
      parts.forEach(function(p){ c.drawImage(p.cv, p.dx*(1-e)*w*0.6, p.dy*(1-e)*h); });
      if(k<1) return;
      var live=still ? 0 : t<1100 ? Math.floor(t/60) : Math.floor(t/420)*3;
      if(n===2) bolt(w*0.585, -h*0.03, w*0.415, h*1.03, Math.max(4, w*0.011), w*0.022, live);
      else {
        parts.forEach(function(p){ if(p.row){ c.fillStyle='#000'; c.fillRect(0,p.row-3,w,6); } });
        parts.forEach(function(p){ if(p.line) bolt(p.line[0][0], p.line[0][1], p.line[1][0], p.line[1][1], Math.max(3, w*0.006), w*0.009, live); });
      }
      if(word) F.drawWord(c, word, still ? 900 : t, !!still);
      if(!still && t<360){ c.fillStyle='rgba(255,255,255,'+(0.75*(1-(t-240)/120))+')'; c.fillRect(0,0,w,h); }
    }};
  }

  /* ======================= PAGE DE FIN ======================= */
  var PW=1080, PH=1440, M=30, GAP=20;
  function page(cv, end, kit, step, done){
    var S=end.saga, c=cv.getContext('2d'), th=CG.botsMaps.theme(S.map), seed=S.seed||1; cv.width=PW; cv.height=PH;
    var bg=document.createElement('canvas'); bg.width=W*2; bg.height=H*2; var bx=bg.getContext('2d'); bx.scale(2,2); CG.botsMaps.paintBackground(bx, S.map, seed);
    var tc=document.createElement('canvas'); tc.width=W*2; tc.height=H*2; var tx=tc.getContext('2d'), img=tx.createImageData(W*2,H*2);
    function name(mo, seat){ var t=mo.tanks.filter(function(q){ return q.seat===seat; })[0]; return t ? t.name : '?'; }

    /* une case : P (contour), mo (moment), o : view (largeur du monde montrée), fx, fy (place du sujet dans la case) */
    function scene(P, mo, o){
      var b=box(P), k=b.w/o.view, vh=b.h/k, cx=clamp(mo.x-o.view*o.fx, -o.view*o.fx*0.8, W-o.view*(1-(1-o.fx)*0.8)), bcx=clamp(cx, 0, W-o.view), cy=clamp(mo.y-vh*o.fy, 0, Math.max(0,H-vh));
      function X(x){ return b.x+(x-cx)*k; } function Y(y){ return b.y+(y-cy)*k; }
      c.save(); poly(c, P); c.clip();
      c.imageSmoothingQuality='high';
      c.drawImage(bg, bcx*2, cy*2, o.view*2, vh*2, b.x, b.y, b.w, b.h);
      var fx=X(mo.x), fy=Y(mo.y);
      /* fond éclairci autour du sujet, lignes de vitesse, trame */
      var g=c.createRadialGradient(fx,fy,b.h*0.1,fx,fy,b.w*0.75); g.addColorStop(0,'rgba(255,246,200,0.75)'); g.addColorStop(0.55,'rgba(255,190,90,0.22)'); g.addColorStop(1,'rgba(0,0,0,0.28)');
      c.fillStyle=g; c.fillRect(b.x,b.y,b.w,b.h);
      rays(c, fx, fy, b.w*1.4, b.h*0.55, 70, 'rgba(255,255,255,0.72)', mo.turn+3); rays(c, fx, fy, b.w*1.4, b.h*0.68, 30, 'rgba(0,0,0,0.5)', mo.turn+11);
      /* terrain, à l'encre : ombre noire, puis la matière */
      var tx0=Math.max(0, Math.floor(cx-4)), ty0=Math.max(0, Math.floor(cy-4)), tx1=Math.min(W, Math.ceil(cx+o.view+4)), ty1=Math.min(H, Math.ceil(cy+vh+4));
      CG.botsMaps.paintTerrain(img, kit.decode(mo.g), S.map, tx0, ty0, tx1, ty1, 2);
      tx.clearRect(0,0,W*2,H*2); tx.putImageData(img, 0, 0, tx0*2, ty0*2, (tx1-tx0)*2, (ty1-ty0)*2);
      c.save(); c.shadowColor='#000'; c.shadowBlur=0; c.shadowOffsetX=5; c.shadowOffsetY=6; var sx0=Math.max(0,cx), sx1=Math.min(W,cx+o.view), sy1=Math.min(H,cy+vh), over;
      /* au bord de la carte, le terrain continue en miroir */
      if((over=cx<0 ? -cx : cx+o.view>W ? cx+o.view-W : 0)>0){ c.save(); c.translate(cx<0 ? X(0)+1 : X(W)-1, 0); c.scale(-1, 1); c.shadowOffsetX=5; c.drawImage(tc, (cx<0 ? 0 : W-over)*2, cy*2, over*2, (sy1-cy)*2, cx<0 ? 0 : -over*k, b.y, over*k, (sy1-cy)*k); c.restore(); }
      c.drawImage(tc, sx0*2, cy*2, (sx1-sx0)*2, (sy1-cy)*2, X(sx0), b.y, (sx1-sx0)*k, (sy1-cy)*k); c.restore();
      dots(c, {x:b.x, y:b.y+b.h*0.45, w:b.w, h:b.h*0.55}, 13, 'rgba(0,0,0,0.2)', -0.2, 0.8);
      if(mo.path){
        var N=mo.path.length; c.lineCap='round'; [['#000',11],['#fff',5.5]].forEach(function(q){ c.strokeStyle=q[0]; c.lineWidth=q[1]; c.setLineDash([1,19]); c.beginPath(); for(var i=0;i<N;i+=2){ if(i) c.lineTo(X(mo.path[i]),Y(mo.path[i+1])); else c.moveTo(X(mo.path[i]),Y(mo.path[i+1])); } c.stroke(); }); c.setLineDash([]); c.lineCap='butt';
      }
      function sea(){
        var wy=Y(mo.wy); if(wy>b.y+b.h) return;
        c.fillStyle=th.water; c.fillRect(b.x,wy,b.w,b.y+b.h-wy); c.strokeStyle=th.wave; c.lineWidth=5; c.beginPath(); for(var x=0;x<=b.w;x+=10) c.lineTo(b.x+x, wy+Math.sin(x/34)*5); c.stroke();
        c.globalAlpha*=0.45; c.lineWidth=4; for(var i=0;i<9;i++){ var ly=wy+26+i*(b.y+b.h-wy)/9, lx=b.x+((i*211)%100)/100*b.w; c.beginPath(); for(x=0;x<=90+(i*37)%70;x+=8) c.lineTo(lx+x, ly+Math.sin(x/16)*4); c.stroke(); } c.globalAlpha=1;
      }
      return {b:b, k:k, X:X, Y:Y, fx:fx, fy:fy, sea:sea};
    }
    /* les tanks présents dans la case, sauf la vedette */
    function extras(V, mo, but, big){
      mo.tanks.forEach(function(t){
        var x=V.X(t.x), s=kit.spec(t); if(t.seat===but || !t.alive || x<V.b.x-20 || x>V.b.x+V.b.w+20) return;
        actor(V, t, x, V.Y(t.y+s.h/2), V.k*big, 0);
      });
    }
    function actor(V, t, x, feet, k, rot){
      var s=kit.spec(t); c.save(); c.translate(x, feet-s.h/2*k); c.rotate(rot||0);
      kit.stick(c, Object.assign({}, t, {alive:true}), kit.color(t), {x:0, y:0, k:k, ink:4, rim:0}); c.restore();
      return {x:x, y:feet-s.h/2*k, w:s.w*k, h:s.h*k};
    }
    function find(mo, seat){ return mo.tanks.filter(function(t){ return t.seat===seat; })[0]; }
    function cap(kind, mo){
      var s=pick(CAPS[kind], mo.turn+mo.x), A=mo.by!==undefined ? name(mo, mo.by) : '', B=name(mo, mo.to);
      if((!mo.w && /W/.test(s)) || (!A && /\bA\b/.test(s))) s=kind==='hit' ? 'B n’a rien vu venir.' : 'Fin de l’histoire pour B.';
      /* sans pseudo, le joueur s'appelle « Toi » : le narrateur dit « notre héros » */
      return 'TOUR '+mo.turn+'. '+s.replace(/(^|[.?] |de )?\b([ABW])\b(?!’)/g, function(q, pre, k, at){
        var n=k==='A' ? A : k==='B' ? B : mo.w; pre=pre||'';
        if(n==='Toi') n=at===0 || /[.?]/.test(pre) ? 'Notre héros' : 'notre héros'; else if(pre==='de ' && /^[aeiouyéèêàâîôûh]/i.test(n)) pre='d’';
        return pre+n;
      });
    }
    /* le tireur, dans une bande penchée à gauche de la case */
    function shooter(b, mo, w, low){
      var t=mo.by!==undefined && find(mo, mo.by); if(!t || mo.by===mo.to) return 0;
      var P=[[b.x-9,b.y-9],[b.x+w*1.12,b.y-9],[b.x+w*0.86,b.y+b.h+9],[b.x-9,b.y+b.h+9]], col=kit.color(t), s=kit.spec(t), k=w*0.94/Math.max(34, s.w*1.25);
      c.save(); poly(c,P); c.clip(); c.fillStyle=mix(col,'#000000',0.25); c.fillRect(b.x-10,b.y-10,w*1.3,b.h+20);
      rays(c, b.x+w*0.5, b.y+b.h*low, b.h, w*0.42, 34, 'rgba(255,255,255,0.3)', 5); dots(c, {x:b.x-10,y:b.y,w:w*1.3,h:b.h}, 13, 'rgba(0,0,0,0.35)', -0.3, 0.9);
      kit.stick(c, Object.assign({}, t, {alive:true, aim:Math.PI*0.13}), col, {x:b.x+w*0.45, y:b.y+b.h*low, k:k, ink:4, rim:4});
      c.restore(); c.strokeStyle='#000'; c.lineWidth=8; c.beginPath(); c.moveTo(b.x+w*1.12,b.y-9); c.lineTo(b.x+w*0.86,b.y+b.h+9); c.stroke();
      plate(c, t.name.toUpperCase(), b.x+16, b.y+b.h*low+s.h*k*0.5+66, 42, col, 'left', w*0.84);
      return w;
    }
    function word(s, pal, x, y, w){ F.drawWord(c, {txt:s, pal:pal, w:w, x:x, y:y, t0:0, end:1e9}, 900, true); }
    function frame(P){ c.restore(); poly(c,P); c.strokeStyle='#000'; c.lineWidth=9; c.lineJoin='miter'; c.stroke(); }

    /* ----- les sortes de cases ----- */
    function panel(P, mo, wide){
      var b=box(P), xl=Math.max(P[0][0],P[3][0])+10, xr=Math.min(P[1][0],P[2][0])-10, yt=Math.max(P[0][1],P[1][1])+8, yb=Math.min(P[2][1],P[3][1])-8, safe={x:xl, y:yt, w:xr-xl, h:yb-yt}, capT=P[0][1]+16, capB=P[3][1]-16, kind=mo.k, V, t=find(mo, mo.to), sp=kit.splash(S.map), big=wide ? 1.5 : 1.35;
      if(kind==='miss') t=find(mo, mo.by);
      if(kind==='cat'){
        V=scene(P, {turn:mo.turn, x:W/2, y:H-60, g:mo.g, wy:mo.wy}, {view:wide ? 720 : 520, fx:0.5, fy:0.8}); V.sea();
        if(kit.cat && kit.cat.naturalWidth){ var ch=b.h*0.94, cw=ch*kit.cat.naturalWidth/kit.cat.naturalHeight; c.drawImage(kit.cat, b.x+b.w*0.5-cw/2, b.y+b.h-ch*0.98, cw, ch); }
        word('BADABOUM!', 'boom', b.x+b.w*0.5, b.y+b.h*0.74, b.w*0.8); caption(c, cap('cat', mo), b.x+16, capT, 32, b.w*0.6); return frame(P);
      }
      if(kind==='drown' || (kind==='ko' && mo.wet)){
        /* il coule : le tank penché, à moitié sous la surface */
        V=scene(P, mo, {view:wide ? 420 : 240, fx:wide ? 0.42 : 0.5, fy:wide ? 0.78 : 0.7}); extras(V, mo, mo.to, big);
        var k=V.k*(wide ? 2.3 : 1.9), lft=V.fx>b.x+b.w*0.5, q=actor(V, t, V.fx, V.fy+kit.spec(t).h*k*0.42, k, -0.38); V.sea();
        c.fillStyle=th.wave; for(var i=0;i<16;i++){ var a=-Math.PI*(0.12+0.76*i/15), r=q.w*(0.75+((i*37)%10)/16); c.strokeStyle='#000'; c.lineWidth=3; c.beginPath(); c.ellipse(V.fx+Math.cos(a)*r, V.fy+Math.sin(a)*r*0.8, 9+(i*7)%8, 13+(i*5)%9, a+Math.PI/2, 0, Math.PI*2); c.fill(); c.stroke(); }
        var ks=mo.by!==undefined && kit.ko(find(mo, mo.by)), kw=kind==='ko' && wide;
        word(kw ? (ks||kit.ko()).txt : sp ? sp[0] : 'PLOUF!', kw ? (ks||kit.ko()).pal : sp ? sp[1] : 'water', b.x+b.w*(wide ? 0.72 : 0.5), b.y+b.h*(wide ? 0.31 : 0.23), b.w*(wide ? 0.38 : 0.68));
        bubble(c, pick(SAY[sp ? sp[1] : 'drown'], mo.turn+mo.to), b.x+b.w*(wide ? (lft ? 0.22 : 0.72) : lft ? 0.24 : 0.78), V.fy-b.h*(wide ? 0.13 : 0.2), V.fx+(lft ? -1 : 1)*q.w*0.25, V.fy-q.h*0.3, 31, wide ? 300 : 170, safe);
        caption(c, cap(kind==='ko' ? 'kowet' : mo.alone && mo.turn%2 ? 'alone' : sp ? sp[1] : 'drown', mo), b.x+16, wide ? capT : capB, 31, b.w*(wide ? 0.5 : 0.94), !wide);
        return frame(P);
      }
      if(kind==='miss'){
        V=scene(P, mo, {view:wide ? 480 : 290, fx:0.5, fy:0.62}); extras(V, mo, -1, big);
        F.star(c, V.fx, V.fy, b.h*0.2, 12, mo.turn+2, '#FFB000', '#0a0a0a'); F.star(c, V.fx, V.fy, b.h*0.12, 9, mo.turn+5, '#FFF7C8'); V.sea();
        word('OUPS!', 'wind', b.x+b.w*(wide ? 0.7 : 0.56), b.y+b.h*(wide ? 0.26 : 0.21), b.w*(wide ? 0.38 : 0.6));
        /* le tireur, vexé, dans un médaillon */
        var s=kit.spec(t), mx=b.x+(wide ? 130 : 92), my=b.y+b.h*(wide ? 0.62 : 0.54), mr=wide ? 100 : 72, col=kit.color(t); c.save(); c.beginPath(); c.arc(mx,my,mr,0,Math.PI*2); c.fillStyle=mix(col,'#000000',0.35); c.fill(); c.clip(); dots(c,{x:mx-mr,y:my-mr,w:mr*2,h:mr*2},12,'rgba(0,0,0,0.35)',-0.2,0.9);
        kit.stick(c, Object.assign({}, t, {alive:true, aim:Math.PI*0.1}), col, {x:mx-6, y:my+8, k:mr*1.5/Math.max(32,s.w*1.2), ink:4, rim:3}); c.restore(); c.strokeStyle='#000'; c.lineWidth=7; c.beginPath(); c.arc(mx,my,mr,0,Math.PI*2); c.stroke();
        bubble(c, pick(SAY.miss, mo.turn+mo.by), mx+(wide ? 250 : 205), my-(wide ? 20 : 14), mx+mr*0.6, my, 30, wide ? 250 : 170, safe);
        caption(c, cap('miss', mo), b.x+16, capB, 31, b.w*0.94, true); return frame(P);
      }
      /* un coup au but (ou le dernier K.O.) */
      var ko=kind==='ko', st=ko ? (mo.by!==undefined ? kit.ko(find(mo, mo.by)) : kit.ko()) : null, side=wide ? b.w*0.25 : mo.by!==mo.to ? b.w*0.31 : 0, own=mo.by===undefined || mo.by===mo.to; if(own || b.w<500) side=0;
      V=scene(P, mo, {view:wide ? 430 : 300, fx:side ? (wide ? 0.6 : 0.53) : wide ? 0.5 : 0.4, fy:wide ? 0.68 : 0.62}); extras(V, mo, mo.to, big);
      var R=b.h*(wide ? 0.36 : 0.3), green=st && st.fx==='gas';
      F.star(c, V.fx, V.fy, R, 14, mo.turn+2, green ? '#B9CE3A' : '#FFB000', '#0a0a0a'); F.star(c, V.fx, V.fy, R*0.68, 11, mo.turn+6, green ? '#EEF7A6' : '#FFF7C8');
      if(green) for(var gi=0;gi<18;gi++){ var ga=gi*2.4, gr=R*(0.45+(gi%6)/7); c.fillStyle=['rgba(185,206,58,0.9)','rgba(143,174,34,0.85)','rgba(221,233,122,0.9)'][gi%3]; c.strokeStyle='#3c4a06'; c.lineWidth=3; c.beginPath(); c.arc(V.fx+Math.cos(ga)*gr*1.25, V.fy+Math.sin(ga)*gr*0.75, R*(0.16+(gi%4)*0.05), 0, Math.PI*2); c.fill(); c.stroke(); }
      var vk=V.k*(wide ? 1.75 : 1.65), vs2=kit.spec(t), vq=actor(V, t, V.fx, V.fy+vs2.h*vk*0.5-(ko ? b.h*0.06 : 8), vk, ko ? 0.42 : -0.16);
      V.sea();
      if(side) shooter(b, mo, side, wide ? 0.6 : 0.5);
      var cx0=b.x+side, cw0=b.w-side, m=mo.n>=50 ? 'KABOOM!' : mo.n>=30 ? 'BAM!' : 'PAF!';
      if(ko) word(st.txt, st.pal, cx0+cw0*0.56, b.y+b.h*0.27, Math.min(cw0*0.64, st.w*1.9));
      else word(kind==='self' ? 'OUPS!' : kind==='friend' ? 'OUCH!' : m, kind==='self' ? 'toy' : mo.n>=50 ? 'boom' : 'fire', cx0+cw0*0.54, b.y+b.h*(wide ? 0.25 : 0.19), Math.min(cw0*(m.length>5 ? 0.78 : 0.56), wide ? 400 : 290));
      if(mo.n) txt(c, '-'+mo.n, clamp(V.fx-vq.w*0.5-20, cx0+90, b.x+b.w-120), V.fy-vq.h*0.55, {size:wide ? 88 : 74, col:'#FF2A2A', lw:15, align:'right', rot:-0.1});
      bubble(c, pick(SAY[ko ? 'ko' : kind], mo.turn+mo.to), b.x+b.w*0.92, V.fy+(wide ? 4 : 44), V.fx+vq.w*0.3, V.fy+(wide ? 0 : 8), wide ? 33 : 28, wide ? 210 : 140, wide ? safe : {x:safe.x, y:safe.y, w:safe.w, h:safe.h-92});
      caption(c, cap(kind, mo), b.x+16, wide ? capT : capB, 31, b.w*(wide ? 0.44 : 0.94), !wide);
      frame(P);
    }
    /* en haut : le titre */
    function head(){
      c.fillStyle='#0b0b0d'; c.fillRect(0,0,PW,160); c.save(); c.beginPath(); c.rect(0,0,PW,160); c.clip(); dots(c,{x:0,y:0,w:PW,h:160},15,'rgba(230,0,18,0.85)',-0.5,0.85); c.restore();
      txt(c, TITLES[S.map]||'LE GRAND COMBAT', M+4, 92, {size:88, col:'#FFE600', ink:'#000', lw:16, skew:-0.12, max:PW-M*2-20});
      var sub=end.surv ? 'SURVIE · TENU JUSQU’À LA VAGUE '+end.surv.wave : end.chal ? 'DÉFI SOLO · '+(end.chal.win ? 'RÉUSSI' : 'RATÉ')+' EN '+S.turns+' TOUR'+(S.turns>1?'S':'') : 'UN COMBAT EN '+S.turns+' TOUR'+(S.turns>1?'S':'');
      txt(c, 'BATTLE BOTS', M+6, 138, {size:36, col:'#fff', lw:7}); txt(c, sub, PW-M-6, 138, {size:36, col:'#fff', lw:7, align:'right'});
    }
    /* en bas : les combattants, leur titre et leurs chiffres */
    function cast(y, h){
      var L=S.titles.map(function(q){ var t=end.tanks.filter(function(o){ return o.seat===q.seat; })[0]; return t && {t:t, title:q.title, win:end.winners.indexOf(q.seat)!==-1, st:end.stats[q.seat]||{dmg:0,kills:0}}; }).filter(Boolean);
      L.sort(function(a,b){ return (b.win-a.win) || (b.st.dmg-a.st.dmg); }); L=L.slice(0,6);
      var n=L.length, cw=(PW-M*2-GAP*(n-1)*0.6)/n, sk=n>1 ? 16 : 0;
      L.forEach(function(q,i){
        var x=M+i*(cw+GAP*0.6), P=[[x+(i?sk:0),y],[x+cw+(i<n-1?sk:0),y],[x+cw-(i<n-1?sk:0),y+h],[x-(i?sk:0),y+h]], col=kit.color(q.t), s=kit.spec(q.t), mid=x+cw/2, sz=clamp(cw*0.17, 27, h>600 ? 84 : 58);
        c.save(); poly(c,P); c.clip(); var g=c.createLinearGradient(0,y,0,y+h); g.addColorStop(0,q.win ? mix(col,'#ffffff',0.15) : mix(col,'#000000',0.35)); g.addColorStop(1,mix(col,'#000000',0.72)); c.fillStyle=g; c.fillRect(x-20,y,cw+40,h);
        if(q.win) rays(c, mid, y+h*0.34, cw+h, h*0.3, 40, 'rgba(255,240,150,0.55)', i+2); dots(c,{x:x-20,y:y,w:cw+40,h:h},14,'rgba(0,0,0,0.3)',-0.2,0.8);
        var k=Math.min(cw/(s.w*1.75), h*0.4/(s.h*1.5), h>600 ? 9 : 5.2)*(q.win ? 1 : 0.9);
        c.save(); c.translate(mid-s.w*k*0.06, y+h*0.39); if(!q.t.alive) c.rotate(-0.16); kit.stick(c, Object.assign({}, q.t, {alive:true, aim:q.win ? Math.PI*0.2 : Math.PI*(q.t.alive ? 0.12 : -0.08)}), col, {x:0, y:0, k:k, ink:4, rim:q.win ? 4 : 0}); c.restore();
        if(q.win){ c.font='56px sans-serif'; c.textAlign='center'; c.fillStyle='#000'; c.fillText('👑', x+Math.max(52, cw*0.16), y+68); }
        plate(c, q.t.name.toUpperCase(), mid, y+h*0.69, sz, col, 'center', cw*0.88);
        c.font=Math.round(sz*0.72)+'px '+DISPLAY; var T=wrap(c, q.title.toUpperCase(), cw*0.9), ts=sz*0.72;
        T.slice(0,2).forEach(function(l,j){ txt(c, l, mid, y+h*0.69+ts*1.35+j*ts*1.02, {size:ts, col:'#FFE600', align:'center', lw:7, max:cw*0.94}); });
        txt(c, q.st.dmg+' DÉGÂTS · '+q.st.kills+' K.O.', mid, y+h-15, {size:clamp(cw*0.085, 21, 32), col:'#fff', align:'center', lw:6, max:cw*0.92});
        c.restore(); poly(c,P); c.strokeStyle='#000'; c.lineWidth=8; c.stroke();
      });
    }

    /* ----- la mise en page ----- */
    var L=S.list, jobs=[head], y0=180, foot=330, y1=PH-M-foot-GAP, sl=26;
    if(L.length===3){
      var h1=Math.round((y1-y0-GAP)*0.49), a=M+(PW-M*2)*0.57, r2=y0+h1+GAP;
      jobs.push(function(){ panel([[M,y0],[a+sl,y0],[a-sl,y0+h1],[M,y0+h1]], L[0], false); }, function(){ panel([[a+sl+GAP,y0],[PW-M,y0],[PW-M,y0+h1],[a-sl+GAP,y0+h1]], L[1], false); }, function(){ panel([[M,r2],[PW-M,r2-0],[PW-M,y1],[M,y1]], L[2], true); });
    } else if(L.length===2){
      var h2=Math.round((y1-y0-GAP)/2); jobs.push(function(){ panel([[M,y0],[PW-M,y0],[PW-M,y0+h2-sl],[M,y0+h2+sl]], L[0], true); }, function(){ panel([[M,y0+h2+sl+GAP],[PW-M,y0+h2-sl+GAP],[PW-M,y1],[M,y1]], L[1], true); });
    } else if(L.length===1) jobs.push(function(){ panel([[M,y0],[PW-M,y0],[PW-M,y1],[M,y1]], L[0], true); });
    else y1=y0-GAP;
    jobs.push(function(){ cast(L.length ? y1+GAP : y0, L.length ? foot : PH-M-y0); });
    c.fillStyle='#F5EFE0'; c.fillRect(0,0,PW,PH);
    var dead=false;
    (function next(i){
      if(dead) return;
      if(i>=jobs.length){ done(); return; }
      c.save(); try{ jobs[i](); }catch(e){ if(window.console) console.warn('case '+i+' :', e); for(var r=0;r<8;r++) c.restore(); } c.restore();
      if(i) step(i);
      setTimeout(function(){ next(i+1); }, i ? (kit.fast ? 0 : 260) : 0);
    })(0);
    return {stop:function(){ dead=true; }};
  }
  CG.botsComic={vs:vs, page:page};
})();
