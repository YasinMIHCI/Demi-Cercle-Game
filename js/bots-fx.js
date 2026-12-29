/* BATTLE BOTS — effets de BD : onomatopées, lignes de concentration, étoile d'impact.

   Tout est dessiné ici, sans police ni image : chaque lettre est un polygone taillé à la serpe
   (contour noir, liseré clair, dégradé et trame de points). Un mot est peint une fois puis gardé
   en image. Quand les afficher : voir IMPACTS dans js/bots.js. */
(function(){
  'use strict';
  var CG=window.CG;

  /* ---------- l'alphabet : hauteur 14, [largeur, contour, trou ou morceau en plus…] ---------- */
  var GLYPHS={
    A:[10.8, [3.2,0, 7.6,0, 10.8,14, 6.8,14, 6.4,11.4, 4.2,11.4, 3.8,14, 0,14], [5.4,3.8, 4.7,8.4, 6,8.4]],
    B:[10, [0,0, 7,0, 9.4,2, 9.4,5, 8,6.7, 10,8.6, 10,12, 7.6,14, 0,14], [3.8,3, 5.7,3, 5.7,5.4, 3.8,5.4], [3.8,8.4, 6.1,8.4, 6.1,11, 3.8,11]],
    C:[10, [2.6,0, 7.6,0, 10,2.6, 10,5.6, 6.2,5.6, 6.2,4.2, 5.4,3.6, 4.6,3.6, 4,4.4, 4,9.6, 4.6,10.4, 5.4,10.4, 6.2,9.8, 6.2,8.2, 10,8.2, 10,11.4, 7.6,14, 2.6,14, 0,11.2, 0,2.8]],
    D:[10, [0,0, 7,0, 10,3, 10,11, 7,14, 0,14], [4,3.6, 5.5,3.6, 6.2,4.6, 6.2,9.4, 5.5,10.4, 4,10.4]],
    F:[9, [0,0, 9,0, 9,3.6, 4,3.6, 4,5.6, 8,5.6, 8,9, 4,9, 4,14, 0,14]],
    H:[10.2, [0,0, 4,0, 4,5, 6.2,5, 6.2,0, 10.2,0, 10.2,14, 6.2,14, 6.2,8.8, 4,8.8, 4,14, 0,14]],
    I:[4, [0,0, 4,0, 4,14, 0,14]],
    K:[10.6, [0,0, 4,0, 4,4.6, 6.4,0, 10.6,0, 7.5,6.4, 10.9,14, 6.5,14, 4.6,9.2, 4,10.2, 4,14, 0,14]],
    L:[9, [0,0, 4,0, 4,10.2, 9,10.2, 9,14, 0,14]],
    M:[12.4, [0,0, 4,0, 6.2,5.4, 8.4,0, 12.4,0, 12.4,14, 8.8,14, 8.8,7, 6.9,11.4, 5.5,11.4, 3.6,7, 3.6,14, 0,14]],
    N:[10.2, [0,0, 3.6,0, 6.6,6.6, 6.6,0, 10.2,0, 10.2,14, 6.7,14, 3.6,7.4, 3.6,14, 0,14]],
    O:[10.2, [2.6,0, 7.6,0, 10.2,2.8, 10.2,11.2, 7.6,14, 2.6,14, 0,11.2, 0,2.8], [4.1,4.4, 5.9,3.8, 6.2,9.8, 4.3,10.3]],
    P:[10, [0,0, 7.2,0, 10,2.6, 10,7, 7.4,9.6, 4,9.6, 4,14, 0,14], [4,3.2, 6.1,3.2, 6.1,6.4, 4,6.4]],
    R:[10.2, [0,0, 7,0, 9.8,2.4, 9.8,6.2, 7.9,8.2, 10.4,14, 6.2,14, 4.4,9.2, 4,9.2, 4,14, 0,14], [4,3.2, 6,3.2, 6,6.2, 4,6.2]],
    S:[10, [2.4,0, 9.4,0, 9.4,3.6, 4.6,3.6, 4,4.3, 4.6,5.2, 7.6,5.2, 10,7.6, 10,11.6, 7.6,14, 0.4,14, 0.4,10.4, 5.4,10.4, 6,9.6, 5.4,8.8, 2.4,8.8, 0,6.4, 0,2.4]],
    U:[10.3, [0,0, 4,0, 4,9.4, 4.8,10.4, 5.6,10.4, 6.3,9.4, 6.3,0, 10.3,0, 10.3,11, 7.7,14, 2.6,14, 0,11]],
    '!':[5, [0,0, 5,0, 4,9, 1.2,9], [0.9,10.4, 4.3,10.4, 4.3,14, 0.9,14]],
    '.':[3.4, [0,10.4, 3.4,10.4, 3.4,14, 0,14]]
  };
  /* couleurs : haut, bas, points de la trame, liseré */
  var PALS={
    fire:['#FF7A00','#FF4B00','#C2000B','#FFB347'],      /* orange et rouge */
    boom:['#FFE600','#FFB000','#E60012','#FFF7B0'],      /* jaune et rouge : la plus grosse */
    ko:['#FF2347','#E60012','#7A0010','#FFFFFF'],
    hole:['#C77BFF','#8A35E8','#3A0C80','#EBD0FF'],
    water:['#7FE0FF','#2FA8F0','#0B4FA8','#E4F8FF'],
    burn:['#FFD23A','#FF7A00','#A81800','#FFF0B0'],
    wind:['#FFFFFF','#CFE4FF','#6F93C8','#FFFFFF']
  };
  function seeded(s){ s=s>>>0||1; return function(){ s^=s<<13; s>>>=0; s^=s>>17; s^=s<<5; s>>>=0; return s/4294967296; }; }

  /* ---------- un mot, peint une fois ---------- */
  var U=8, words={};               /* U : pixels par unité d'alphabet */
  function word(txt, pal){
    var id=txt+'|'+pal; if(words[id]) return words[id];
    var P=PALS[pal], n=txt.length, seed=7;
    for(var i=0;i<n;i++) seed=seed*31+txt.charCodeAt(i);
    var R=seeded(seed), a0=n>5 ? -0.5 : -0.34, a1=-0.02, x=0, y=0, L=[], box=[1e9,1e9,-1e9,-1e9];
    /* les lettres montent de gauche à droite en suivant un arc, chacune un peu de travers */
    for(i=0;i<n;i++){
      var g=GLYPHS[txt.charAt(i)], a=a0+(a1-a0)*(n>1 ? i/(n-1) : 0), k=(0.92+0.2*i/n)*(0.95+R()*0.12), w=g[0]*k;
      var l={k:k, a:a+(R()-0.5)*0.12, polys:[], w:g[0]};
      x+=Math.cos(a)*w/2; y+=Math.sin(a)*w/2; l.x=x; l.y=y;
      x+=Math.cos(a)*(w/2+2.1); y+=Math.sin(a)*(w/2+2.1);      /* 2.1 : le filet noir entre deux lettres */
      for(var q=1;q<g.length;q++){
        var pts=[], ji=q===1 ? 0.75 : 0.35;
        for(var j=0;j<g[q].length;j+=2){
          var gx=g[q][j]-g[0]/2+(R()-0.5)*ji, gy=g[q][j+1]-7+(R()-0.5)*ji;
          pts.push([gx*(1.06-gy*0.016), gy]);          /* un peu plus large en haut */
        }
        l.polys.push(pts);
      }
      L.push(l);
      box=[Math.min(box[0],l.x-w/2-7), Math.min(box[1],l.y-13), Math.max(box[2],l.x+w/2+7), Math.max(box[3],l.y+15)];
    }
    var cv=document.createElement('canvas'); cv.width=Math.ceil((box[2]-box[0])*U); cv.height=Math.ceil((box[3]-box[1])*U);
    var c=cv.getContext('2d');
    function each(dx, dy, fn){
      L.forEach(function(l){
        c.save(); c.scale(U,U); c.translate(l.x-box[0]+dx, l.y-box[1]+dy); c.rotate(l.a); c.scale(l.k,l.k);
        c.beginPath();
        l.polys.forEach(function(p){ p.forEach(function(v,i){ if(i) c.lineTo(v[0],v[1]); else c.moveTo(v[0],v[1]); }); c.closePath(); });
        fn(l); c.restore();
      });
    }
    c.lineJoin='miter'; c.miterLimit=2.2; c.strokeStyle='#080808'; c.fillStyle='#080808';
    each(0.7, 1.2, function(){ c.lineWidth=4.2; c.stroke(); c.fill(); });      /* ombre dure */
    each(0, 0, function(){ c.lineWidth=4.4; c.stroke(); c.fill(); });
    each(0, 0, function(l){
      c.strokeStyle=P[3]; c.lineWidth=0.9; c.stroke();
      c.clip('evenodd');
      var gr=c.createLinearGradient(0,-7,0,7); gr.addColorStop(0,P[0]); gr.addColorStop(0.75,P[1]);
      c.fillStyle=gr; c.fillRect(-9,-9,18,18);
      /* trame : des points de plus en plus gros vers le bas */
      c.fillStyle=P[2]; c.beginPath();
      for(var row=0, dy=-2.4; dy<8.4; row++, dy+=1.28){
        var r=0.92*Math.pow((dy+3)/10.4, 0.6);
        for(var dx=-8.4+(row%2)*0.8; dx<8.4; dx+=1.6){ c.moveTo(dx+r,dy); c.arc(dx,dy,r,0,Math.PI*2); }
      }
      c.fill();
    });
    return words[id]=cv;
  }
  /* b : {txt, pal, w (largeur voulue), x, y (centre), t0, end}. Le mot claque, tremble, puis s'efface.
     Rend false quand c'est fini. */
  function drawWord(c, b, now, still){
    var t=now-b.t0; if(t<0) return true;
    var left=b.end-now; if(left<=0) return false;
    var cv=word(b.txt, b.pal), k=b.w/cv.width, s=1, dx=0, dy=0, ro=0;
    if(!still){
      s = t<90 ? 0.3+t/90*1 : t<190 ? 1.3-(t-90)/100*0.3 : 1+(t-190)*0.00006;
      var sh=Math.max(0, 1-t/480)*b.w*0.014;
      dx=(Math.random()-0.5)*2*sh; dy=(Math.random()-0.5)*2*sh; ro=(Math.random()-0.5)*sh*0.008;
      if(left<160) s*=1+(160-left)/160*0.18;
    }
    c.save(); c.globalAlpha=Math.min(1, left/160);
    c.translate(b.x+dx, b.y+dy); c.rotate(ro); c.scale(k*s,k*s); c.drawImage(cv, -cv.width/2, -cv.height/2); c.restore();
    return true;
  }
  /* taille d'un mot affiché à la largeur w */
  function wordHeight(txt, pal, w){ var cv=word(txt, pal); return cv.height*w/cv.width; }

  /* ---------- lignes de concentration : k va de 0 (choc) à 1 (fini) ---------- */
  function drawLines(c, x, y, W, H, k){
    var R=seeded(Math.round(x)*31+Math.round(y)+9), n=54, out=W*1.3;
    c.save(); c.translate(x,y);
    for(var i=0;i<n;i++){
      var a=(i+R()*0.8)/n*Math.PI*2, w=0.006+R()*0.016, r=W*(0.2+R()*0.14+k*0.3), sq=0.72;
      c.fillStyle=i%3 ? 'rgba(255,255,255,'+(0.62*(1-k))+')' : 'rgba(0,0,0,'+(0.7*(1-k))+')';
      c.beginPath(); c.moveTo(Math.cos(a)*r, Math.sin(a)*r*sq);
      c.lineTo(Math.cos(a-w)*out, Math.sin(a-w)*out); c.lineTo(Math.cos(a+w)*out, Math.sin(a+w)*out); c.fill();
    }
    c.restore();
  }
  /* étoile d'impact à pointes inégales (aussi pour la flamme au bout du canon) */
  function star(c, x, y, r, n, seed, col, edge){
    var R=seeded(seed*97+5), rot=R()*6.3;
    c.beginPath();
    for(var i=0;i<n*2;i++){
      var a=rot+i/(n*2)*Math.PI*2, d=i%2 ? r*(0.45+R()*0.12) : r*(0.8+R()*0.35);
      if(i) c.lineTo(x+Math.cos(a)*d, y+Math.sin(a)*d); else c.moveTo(x+Math.cos(a)*d, y+Math.sin(a)*d);
    }
    c.closePath(); c.fillStyle=col; c.fill();
    if(edge){ c.strokeStyle=edge; c.lineWidth=Math.max(1.5, r*0.06); c.lineJoin='miter'; c.stroke(); }
  }

  CG.botsFx={word:word, drawWord:drawWord, wordHeight:wordHeight, drawLines:drawLines, star:star};
})();
