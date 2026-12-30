/* BATTLE BOTS — effets de BD : onomatopées, lignes de concentration, étoile d'impact.

   Aussi : le bruit de chaque onomatopée, fabriqué par le code (aucun fichier audio).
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
    E:[9, [0,0, 9,0, 9,3.6, 4,3.6, 4,5.4, 8,5.4, 8,8.6, 4,8.6, 4,10.4, 9,10.4, 9,14, 0,14]],
    F:[9, [0,0, 9,0, 9,3.6, 4,3.6, 4,5.6, 8,5.6, 8,9, 4,9, 4,14, 0,14]],
    G:[10.4, [2.6,0, 7.6,0, 10.2,2.6, 10.2,5, 6.4,5, 6.4,4.2, 5.6,3.6, 4.6,3.6, 4,4.4, 4,9.6, 4.6,10.4, 6.6,10.4, 6.6,9.4, 5.4,9.4, 5.4,6.4, 10.4,6.4, 10.4,14, 2.6,14, 0,11.2, 0,2.8]],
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
    T:[9.6, [0,0, 9.6,0, 9.6,3.8, 6.8,3.8, 6.8,14, 2.8,14, 2.8,3.8, 0,3.8]],
    U:[10.3, [0,0, 4,0, 4,9.4, 4.8,10.4, 5.6,10.4, 6.3,9.4, 6.3,0, 10.3,0, 10.3,11, 7.7,14, 2.6,14, 0,11]],
    V:[10.6, [0,0, 4.2,0, 5.3,7.4, 6.4,0, 10.6,0, 7.4,14, 3.2,14]],
    'É':[9, [0,0, 9,0, 9,3.6, 4,3.6, 4,5.4, 8,5.4, 8,8.6, 4,8.6, 4,10.4, 9,10.4, 9,14, 0,14], [4.2,-5, 8,-5, 5.6,-1.6, 3.2,-1.6]],
    ' ':[3.6],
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
    wind:['#FFFFFF','#CFE4FF','#6F93C8','#FFFFFF'],
    toy:['#FFF04A','#FFB800','#FF5FA2','#FFFBD0'],
    mint:['#8CFFE0','#19C9A3','#06695A','#E2FFF7'],
    road:['#FFD3E6','#FF6EB0','#A81460','#FFF0F7'],
    grave:['#E9E4F5','#A99BC9','#4B3C6E','#FFFFFF'],
    arcade:['#B6FF3C','#2FD62A','#04662A','#F2FFD8'],
    fiesta:['#FFE600','#FF3D7F','#7A2BE0','#FFF7B0'],
    gas:['#E4F06A','#9CB81E','#4E5A08','#F8FFC4']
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
      box=[Math.min(box[0],l.x-w/2-7), Math.min(box[1],l.y-(txt.charAt(i)==='É' ? 18.5 : 13)), Math.max(box[2],l.x+w/2+7), Math.max(box[3],l.y+15)];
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
      c.fillStyle=gr; c.fillRect(-9,-13,18,22);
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

  /* ---------- le bruit des onomatopées ----------
     play(nom, contexte audio, sortie, instant). Deux briques : une note qui glisse et un souffle filtré,
     avec une attaque douce (sinon ça claque). t : départ en s, d : durée, v : volume, a : attaque. */
  var noise=null;
  function kit(c, out, at){
    if(!noise || noise.sampleRate!==c.sampleRate){
      noise=c.createBuffer(1, c.sampleRate*2, c.sampleRate);
      for(var d=noise.getChannelData(0), i=0;i<d.length;i++) d[i]=Math.random()*2-1;
    }
    function env(o){
      var g=c.createGain(), t0=at+(o.t||0), a=o.a||0.003;
      g.gain.setValueAtTime(0.0001,t0); g.gain.linearRampToValueAtTime(o.v, t0+a);
      g.gain.exponentialRampToValueAtTime(0.0001, t0+Math.max(o.d, a+0.02)); g.connect(o.to||out);
      return g;
    }
    function run(src, o, off){ var t0=at+(o.t||0); src.start(t0, off); src.stop(t0+o.d+0.04); }
    return {
      /* note : de f à f2 Hz */
      tone:function(o){
        var n=c.createOscillator(), t0=at+(o.t||0); n.type=o.w||'sine';
        n.frequency.setValueAtTime(o.f,t0); if(o.f2) n.frequency.exponentialRampToValueAtTime(o.f2, t0+(o.g||o.d));
        var to=env(o); if(o.lp){ var fl=c.createBiquadFilter(); fl.type='lowpass'; fl.frequency.value=o.lp; fl.connect(to); to=fl; }      /* lp : adoucit (cuivres, klaxon) */
        n.connect(to); run(n, o);
        return n;
      },
      /* souffle : filtre k (lowpass, bandpass, highpass) de f à f2 Hz, q : sélectivité */
      hiss:function(o){
        var n=c.createBufferSource(), t0=at+(o.t||0), fl=c.createBiquadFilter(); n.buffer=noise; n.loop=true;
        fl.type=o.k||'lowpass'; fl.Q.value=o.q||0.7; fl.frequency.setValueAtTime(o.f,t0); if(o.f2) fl.frequency.exponentialRampToValueAtTime(o.f2, t0+o.d);
        n.connect(fl); fl.connect(env(o)); run(n, o, Math.random()*1.5);
      },
      ctx:c, out:out, at:at
    };
  }
  var SOUNDS={
    /* KABOOM, BRAOUM : claquement, basse qui descend, grondement qui traîne */
    boom:function(K, t, v){
      t=t||0; v=v||1;
      K.hiss({t:t, d:0.09, v:0.5*v, f:5200, f2:900});
      K.tone({t:t, d:1.1, v:0.6*v, f:135, f2:27, g:0.6});
      K.tone({t:t, d:0.45, v:0.2*v, f:95, f2:34, w:'triangle'});
      K.hiss({t:t, d:0.95, v:0.5*v, f:1900, f2:90});
      if(v===1) [0.22,0.43,0.7].forEach(function(b,i){ K.hiss({t:t+b, d:0.75, v:0.34-i*0.08, f:420-i*90, f2:60, a:0.05}); });
    },
    /* CRACK : la roche se fend en éclats, puis le sol gronde */
    crack:function(K){
      K.hiss({d:0.08, v:0.55, k:'highpass', f:1100});
      [0.03,0.055,0.1,0.13,0.2,0.27,0.38].forEach(function(t,i){ K.hiss({t:t, d:0.035+i*0.004, v:0.5-i*0.055, k:'bandpass', q:1.6, f:3300-i*330, a:0.001}); });
      K.tone({d:0.09, v:0.22, f:620, f2:130, w:'square'});
      K.tone({t:0.02, d:0.95, v:0.36, f:85, f2:28});
      K.hiss({t:0.04, d:1, v:0.38, f:330, f2:60, a:0.03});
    },
    /* le trou noir aspire pendant une seconde… */
    suck:function(K){
      K.hiss({d:1.02, v:0.24, k:'bandpass', q:2.4, f:180, f2:2600, a:0.96});
      K.tone({d:1.02, v:0.2, f:55, f2:240, a:0.96});
      K.tone({d:1.02, v:0.05, f:110, f2:490, a:0.96, w:'sawtooth'});
    },
    /* … puis écrase tout : KRUNCH */
    krunch:function(K){
      K.tone({d:0.5, v:0.5, f:170, f2:32});
      K.hiss({d:0.06, v:0.45, f:4200, f2:700});
      for(var i=0;i<10;i++) K.hiss({t:0.02+i*0.034, d:0.045, v:0.85-i*0.065, k:'bandpass', q:3, f:600+((i*7)%5)*330, a:0.002});
      K.tone({d:0.36, v:0.13, f:125, f2:42, w:'sawtooth'});
      K.hiss({t:0.3, d:0.6, v:0.22, f:380, f2:70, a:0.04});
    },
    /* BAM, PAF : coup de poing */
    punch:function(K){
      K.hiss({d:0.07, v:0.6, f:4200, f2:350});
      K.hiss({d:0.05, v:0.35, k:'bandpass', q:1, f:1500});
      K.tone({d:0.2, v:0.55, f:240, f2:52, g:0.12});
      K.tone({d:0.05, v:0.2, f:430, f2:120, w:'triangle'});
    },
    /* PLOUF : l'eau s'ouvre, retombe, puis les bulles */
    splash:function(K){
      K.tone({d:0.16, v:0.42, f:420, f2:75});
      K.hiss({t:0.03, d:0.55, v:0.5, k:'bandpass', q:0.8, f:1300, f2:480, a:0.04});
      K.hiss({t:0.16, d:0.5, v:0.16, k:'highpass', f:2600, a:0.08});
      [0.42,0.54,0.63,0.77,0.86,1.02].forEach(function(t,i){ var f=[300,410,340,500,380,560][i]; K.tone({t:t, d:0.09, v:0.24-i*0.025, f:f, f2:f*2.1, a:0.012}); });
    },
    /* PSCHHH : vapeur et crépitement */
    sizzle:function(K){
      K.tone({d:0.13, v:0.35, f:300, f2:70});
      K.hiss({t:0.02, d:1.25, v:0.17, k:'highpass', f:2600, f2:5200, a:0.05});
      K.hiss({t:0.02, d:0.7, v:0.22, k:'bandpass', q:0.8, f:1500, f2:600, a:0.05});
      for(var i=0;i<16;i++) K.hiss({t:0.12+i*0.062+Math.random()*0.03, d:0.03, v:0.26-i*0.012, k:'bandpass', q:3, f:3000+Math.random()*3600, a:0.001});
    },
    /* FIOUU : sifflet à coulisse qui tombe */
    fall:function(K){
      var n=K.tone({d:0.72, v:0.13, f:1500, f2:230, g:0.68, a:0.03}), l=K.ctx.createOscillator(), g=K.ctx.createGain();
      l.frequency.value=8; g.gain.value=22; l.connect(g); g.connect(n.frequency); l.start(K.at); l.stop(K.at+0.76);
      K.tone({d:0.72, v:0.025, f:3000, f2:460, g:0.68, a:0.03, w:'triangle'});
      K.hiss({d:0.72, v:0.05, k:'bandpass', q:2, f:2400, f2:400, a:0.05});
    },
    /* K.O. : gong (partiels désaccordés, les aigus s'éteignent les premiers) */
    gong:function(K, f, d, v){
      f=f||155; d=d||1.5; v=v||1;
      K.hiss({d:0.05, v:0.32*v, k:'bandpass', q:1, f:1900});
      [[1,0.27,1],[1.013,0.16,0.95],[1.49,0.19,0.85],[2.02,0.18,0.75],[2.74,0.15,0.6],[3.63,0.11,0.45],[5.2,0.075,0.3]].forEach(function(q,i){
        K.tone({d:d*q[2], v:q[1]*v, f:f*q[0]*1.015, f2:f*q[0], g:0.12, a:i<2 ? 0.008 : 0.003});
      });
    },
    gongBig:function(K){ SOUNDS.gong(K, 116, 2.6, 1.1); K.tone({d:0.7, v:0.4, f:100, f2:30}); },
    /* BA-DA-BOUM, puis le chat miaule : une voix (dents de scie) passée dans deux résonances « mi-a-ou » */
    nova:function(K){
      SOUNDS.boom(K, 0, 0.95); SOUNDS.boom(K, 0.12, 0.7); SOUNDS.boom(K, 0.5, 0.45);
      K.tone({d:2.3, v:0.5, f:74, f2:21, g:0.9}); K.tone({t:0.06, d:1.6, v:0.12, f:620, f2:48, w:'sawtooth'});
      K.hiss({t:0.1, d:2.4, v:0.34, f:900, f2:50, a:0.08}); K.hiss({t:0.9, d:1.8, v:0.12, k:'highpass', f:3200, a:0.5});
    },
    cat:function(K){
      SOUNDS.boom(K, 0, 0.55); SOUNDS.boom(K, 0.19, 0.6); SOUNDS.boom(K, 0.42, 0.95);
      var c=K.ctx, t=K.at+1.15, d=0.85, n=c.createOscillator(), g=c.createGain();
      n.type='sawtooth'; [[0,430],[0.22,690],[0.45,640],[1,350]].forEach(function(q,i){ if(i) n.frequency.linearRampToValueAtTime(q[1], t+q[0]*d); else n.frequency.setValueAtTime(q[1], t); });
      g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(0.19,t+0.09); g.gain.setValueAtTime(0.19,t+d*0.5); g.gain.exponentialRampToValueAtTime(0.0001,t+d);
      [[[0,420],[0.4,950],[1,420]], [[0,2500],[0.4,1600],[1,850]]].forEach(function(F, i){
        var b=c.createBiquadFilter(); b.type='bandpass'; b.Q.value=i ? 6 : 4;
        F.forEach(function(q,j){ if(j) b.frequency.linearRampToValueAtTime(q[1], t+q[0]*d); else b.frequency.setValueAtTime(q[1], t); });
        n.connect(b); b.connect(g);
      });
      g.connect(K.out); n.start(t); n.stop(t+d+0.05);
    },
    /* ----- les K.O. à débloquer (KOS dans js/bots.js) ----- */
    /* couic : le jouet qu'on écrase, deux fois */
    couic:function(K){
      [[0,0.34],[0.24,0.2]].forEach(function(q){
        K.tone({t:q[0], d:0.1, v:q[1]*0.55, f:820, f2:1950, w:'triangle', a:0.01}); K.tone({t:q[0]+0.09, d:0.15, v:q[1]*0.6, f:1950, f2:760, w:'triangle', a:0.008});
        K.tone({t:q[0]+0.09, d:0.12, v:q[1]*0.2, f:3900, f2:1500}); K.hiss({t:q[0], d:0.22, v:q[1]*0.25, k:'bandpass', q:2, f:2600, a:0.02});
      });
    },
    /* suivant : la sonnette du guichet */
    ding:function(K){
      [0,0.17].forEach(function(t){ [[1870,0.085,1.3],[3790,0.042,0.8],[5230,0.02,0.4],[7600,0.012,0.2]].forEach(function(q){ K.tone({t:t, d:q[2], v:q[1], f:q[0], a:0.002}); }); K.hiss({t:t, d:0.02, v:0.12, k:'highpass', f:3000}); });
    },
    /* ciao : pouêt-pouêt */
    honk:function(K){
      [[0,0.13],[0.2,0.42]].forEach(function(q){ [[349,0.16],[440,0.14],[698,0.05]].forEach(function(h){ K.tone({t:q[0], d:q[1], v:h[1], f:h[0], f2:h[0]*0.985, w:'sawtooth', a:0.012, lp:1500}); K.tone({t:q[0], d:q[1]*0.8, v:h[1]*0.7, f:h[0]*1.004, w:'square', a:0.012, lp:1100}); }); });
    },
    /* R.I.P. : la cloche de l'église */
    toll:function(K){
      K.hiss({d:0.04, v:0.2, k:'bandpass', q:1, f:1400});
      [[0.5,0.2,2.6],[1,0.26,2.2],[1.19,0.18,1.7],[1.5,0.1,1.2],[2,0.17,1.3],[2.74,0.08,0.7],[4.1,0.05,0.4]].forEach(function(q){ K.tone({d:q[2], v:q[1], f:262*q[0], a:0.004}); });
      K.hiss({t:0.1, d:1.8, v:0.045, k:'bandpass', q:3, f:500, f2:900, a:0.7});
    },
    /* GAME OVER : la borne d'arcade */
    arcade:function(K){
      [523,494,440,392].forEach(function(f,i){ K.tone({t:i*0.115, d:0.11, v:0.13, f:f, w:'square'}); K.tone({t:i*0.115, d:0.11, v:0.07, f:f/2, w:'square'}); });
      K.tone({t:0.47, d:0.55, v:0.15, f:330, f2:98, w:'square'}); K.tone({t:0.47, d:0.55, v:0.1, f:165, f2:49, w:'square'});
    },
    /* OLÉ : la fanfare et la foule */
    ole:function(K){
      [[392,0,0.1],[523,0.1,0.1],[659,0.2,0.1],[784,0.32,0.7],[659,0.32,0.65],[523,0.32,0.65]].forEach(function(q,i){ var v=i<3 ? 0.15 : 0.105; K.tone({t:q[1], d:q[2]+0.05, v:v, f:q[0]*0.98, f2:q[0], g:0.03, w:'sawtooth', a:0.015, lp:2400}); K.tone({t:q[1], d:q[2]+0.05, v:v*0.5, f:q[0]*1.005, w:'square', a:0.015, lp:1700}); });
      K.hiss({t:0.3, d:1.1, v:0.09, k:'bandpass', q:0.8, f:900, f2:1300, a:0.2});
    },
    /* PROUT : voir prout() plus bas */
    prout:function(K, big){
      var n=K.ctx.createBufferSource(), g=K.ctx.createGain(); n.buffer=prout(K.ctx, big ? 1.7 : 1.05);
      g.gain.value=0.75; n.connect(g); g.connect(K.out); n.start(K.at);
      K.hiss({d:big ? 1.5 : 0.9, v:0.05, k:'bandpass', q:0.8, f:900, f2:400, a:0.05});
    },
    /* sous un dernier K.O. : un coup sourd */
    sub:function(K){ K.tone({d:0.7, v:0.36, f:100, f2:30}); },
    /* ----- le reste ----- */
    /* tampon encreur : poc */
    stamp:function(K){ K.tone({d:0.1, v:0.34, f:190, f2:62}); K.hiss({d:0.05, v:0.3, f:1500, f2:300}); K.hiss({t:0.05, d:0.05, v:0.07, k:'highpass', f:2500}); },
    /* écran VS : l'éclair tombe entre les deux tanks */
    clash:function(K){
      SOUNDS.boom(K, 0, 0.55);
      [0,0.03,0.07,0.13].forEach(function(t,i){ K.hiss({t:t, d:0.07, v:0.3-i*0.06, k:'highpass', f:1800+i*700, a:0.001}); });
      [[920,0.09],[1370,0.07],[2130,0.05]].forEach(function(q){ K.tone({d:0.7, v:q[1], f:q[0], a:0.002}); });
    },
    /* une case de la page de BD se pose */
    page:function(K){ K.hiss({d:0.06, v:0.3, k:'bandpass', q:0.8, f:2600, f2:900}); K.tone({d:0.07, v:0.22, f:230, f2:95}); },
    /* mon tir a touché : tout petit « tic » */
    tick:function(K){ K.tone({d:0.045, v:0.12, f:1700, w:'triangle'}); K.tone({t:0.035, d:0.06, v:0.1, f:2500, w:'triangle'}); }
  };
  /* Le prout, calculé une fois : des claquements irréguliers (de 120 à 70 par seconde, avec un petit
     couinement à la fin) qui font résonner trois « tuyaux », et deux ratés au milieu. */
  var prouts={};
  function prout(c, dur){
    var id=dur+'|'+c.sampleRate; if(prouts[id]) return prouts[id];
    var sr=c.sampleRate, n=Math.floor(dur*sr), b=c.createBuffer(1, n, sr), d=b.getChannelData(0), R=seeded(77), i, top=0;
    var T=[[260,120,0.55],[640,150,1],[1150,220,0.95],[2100,420,0.6]].map(function(q){ var r=Math.exp(-Math.PI*q[1]/sr); return {a:2*r*Math.cos(2*Math.PI*q[0]/sr), b:-r*r, g:q[2]*(1-r), y:0, z:0}; });
    var ph=1, step=0, amp=0, puff=0;
    for(i=0;i<n;i++){
      var t=i/sr, k=t/dur, x=0;
      if(ph>=1){
        ph-=1;
        var f=122-54*k+13*Math.sin(t*31)+(k>0.84 ? (k-0.84)*700 : 0);
        step=f*(1+(R()-0.5)*0.22)/sr; amp=0.5+R()*0.5; puff=1;
      }
      ph+=step;
      /* un claquement : l'air sort d'un coup, puis se referme */
      if(ph<0.16) x=amp*Math.sin(ph/0.16*Math.PI)*(1+0.7*(R()-0.5));
      puff*=0.9993; x+=(R()-0.5)*0.16*puff;
      var e=Math.min(1, t/0.012)*Math.min(1, (dur-t)/0.09);
      [0.38,0.6].forEach(function(h,j){ var u=(k-h)/(0.016+j*0.008); e*=1-0.85*Math.exp(-u*u); });
      x*=e;
      var o=0; T.forEach(function(q){ var y=x*q.g*14+q.a*q.y+q.b*q.z; q.z=q.y; q.y=y; o+=y; });
      d[i]=o; if(Math.abs(o)>top) top=Math.abs(o);
    }
    for(i=0;i<n;i++) d[i]=Math.tanh(d[i]/top*1.8)*0.9;
    return prouts[id]=b;
  }
  function play(name, c, out, at, big){ if(SOUNDS[name]) SOUNDS[name](kit(c, out, at), big===true ? true : undefined); }

  CG.botsFx={word:word, drawWord:drawWord, wordHeight:wordHeight, drawLines:drawLines, star:star, play:play, seeded:seeded};
})();
