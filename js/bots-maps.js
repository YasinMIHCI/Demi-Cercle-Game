/* BATTLE BOTS — cartes : génération (hôte), décors et rendu du terrain.

   Le terrain physique est une grille de cases de 4 px (voir js/bots.js).
   Pour l'affichage, on lisse cette grille (interpolation bilinéaire +
   seuil) puis on la texture pixel par pixel selon le thème de la carte :
   liseré de surface, contour sombre, briques, conteneurs... */
(function(){
  'use strict';
  var CG=window.CG;

  var W=960, H=540, CELL=4, GW=W/CELL, GH=H/CELL;
  var EMPTY=0, DIRT=1, STONE=2, METAL_R=3, METAL_B=4, METAL_Y=5, LEAF=6;   /* LEAF : feuillage ou nuage, tendre comme la terre */
  var CORE=7;                                            /* acier noir : rien ne le creuse (squelette des arènes du chapitre 3) */

  /* ---------- hasard reproductible (décors identiques chez tous) ---------- */
  function rng(seed){
    var s=seed>>>0 || 1;
    return function(){ s^=s<<13; s>>>=0; s^=s>>17; s^=s<<5; s>>>=0; return s/4294967296; };
  }
  function hash(x,y){
    var h=(x*374761393+y*668265263)|0;
    h=(h^(h>>>13))*1274126177|0;
    return ((h^(h>>>16))>>>0)/4294967296;
  }
  function vnoise(x,y){
    var xi=Math.floor(x), yi=Math.floor(y), fx=x-xi, fy=y-yi;
    fx=fx*fx*(3-2*fx); fy=fy*fy*(3-2*fy);
    var a=hash(xi,yi), b=hash(xi+1,yi), c=hash(xi,yi+1), d=hash(xi+1,yi+1);
    return a+(b-a)*fx+(c-a)*fy+(a-b-c+d)*fx*fy;
  }

  /* ---------- outils de génération ---------- */
  function newGrid(){ return new Uint8Array(GW*GH); }
  function fillRect(g, cx, cy, w, h, v){
    for(var y=cy;y<cy+h;y++) for(var x=cx;x<cx+w;x++){
      if(x>=0&&x<GW&&y>=0&&y<GH) g[y*GW+x]=v;
    }
  }
  function get(g,cx,cy){ return (cx<0||cx>=GW||cy<0||cy>=GH)?EMPTY:g[cy*GW+cx]; }
  /* choisit n points de départ bien espacés parmi des candidats */
  var lastCands=[];                                     /* tous les endroits possibles de la dernière carte générée */
  function spreadPick(cands, n){
    lastCands=cands;
    if(!cands.length) return [];
    var chosen=[cands.slice().sort(function(a,b){ return a.x-b.x; })[0]];
    while(chosen.length<n && chosen.length<cands.length){
      var best=null, bestD=-1;
      cands.forEach(function(c){
        if(chosen.indexOf(c)!==-1) return;
        var d=Infinity;
        chosen.forEach(function(o){ d=Math.min(d, Math.abs(o.x-c.x)+Math.abs(o.y-c.y)*0.6); });
        if(d>bestD){ bestD=d; best=c; }
      });
      chosen.push(best);
    }
    while(chosen.length<n) chosen.push(cands[chosen.length%cands.length]);
    return chosen.sort(function(a,b){ return a.x-b.x; });
  }

  /* ===================== CARTE 1 : SHIBUYA ===================== */
  function genShibuya(n, R){
    var g=newGrid();
    var p1=R()*6.28, p2=R()*6.28, p3=R()*6.28;
    var a1=40+R()*40, a2=20+R()*25, a3=6+R()*8;
    var f1=1+R()*1.5, f2=3+R()*3, f3=9+R()*6;
    var base=330+R()*40, heights=[], cx, cy, k;
    for(cx=0;cx<GW;cx++){
      var t=cx/GW*Math.PI*2;
      heights.push(Math.max(225, Math.min(450, base+a1*Math.sin(t*f1+p1)+a2*Math.sin(t*f2+p2)+a3*Math.sin(t*f3+p3))));
    }
    for(cx=0;cx<GW;cx++) for(cy=Math.floor(heights[cx]/CELL);cy<GH;cy++) g[cy*GW+cx]=DIRT;
    var islands=1+Math.floor(R()*3);
    for(k=0;k<islands;k++){
      var ix=120+R()*(W-240), iy=75+R()*55, rx=40+R()*50, ry=10+R()*8;
      for(cy=0;cy<GH;cy++) for(cx=0;cx<GW;cx++){
        var dx=(cx*CELL+2-ix)/rx, dy=(cy*CELL+2-iy)/ry;
        if(dx*dx+dy*dy<=1) g[cy*GW+cx]=DIRT;
      }
    }
    var pillarCols=[];
    var pillars=2+Math.floor(R()*3);
    for(k=0;k<pillars;k++){
      var px=Math.floor((0.15+0.7*(k+R()*0.6)/pillars)*GW);
      var pw=3+Math.floor(R()*3), ph=10+Math.floor(R()*14);
      fillRect(g, px, Math.floor(heights[px]/CELL)-ph, pw, ph+3, STONE);
      pillarCols.push([px*CELL-24, (px+pw)*CELL+24]);
    }
    for(cx=0;cx<GW;cx++) for(cy=GH-6;cy<GH;cy++) if(g[cy*GW+cx]===DIRT && R()<0.6) g[cy*GW+cx]=STONE;
    var cands=[];
    for(var x=40;x<W-40;x+=20){
      var blocked=pillarCols.some(function(c){ return x>c[0]&&x<c[1]; });
      if(!blocked) cands.push({x:x, y:160});
    }
    return {grid:g, spawns:spreadPick(cands,n)};
  }

  /* ===================== CARTE 2 : LA PRISON ===================== */
  /* Bâtiment fermé sur 3 étages : planchers de pierre percés de trappes,
     murs de cellules avec des portes (certaines murées de gravats). */
  function genPrison(n, R){
    var g=newGrid(), k, cx;
    var F1=40, F2=77, GROUND=113;               /* lignes (en cases) des planchers */
    fillRect(g, 0, GROUND, GW, GH-GROUND, DIRT);
    fillRect(g, 0, GH-8, GW, 8, STONE);
    fillRect(g, 0, 0, GW, 4, STONE);             /* plafond */
    fillRect(g, 0, 0, 3, GH, STONE);             /* murs extérieurs */
    fillRect(g, GW-3, 0, 3, GH, STONE);
    var gaps={};
    [F1,F2].forEach(function(row, li){
      fillRect(g, 0, row, GW, 3, STONE);
      /* tronçons en gravats : on peut les faire sauter */
      for(k=0;k<3;k++){ fillRect(g, 10+Math.floor(R()*(GW-40)), row, 14+Math.floor(R()*10), 3, DIRT); }
      /* deux trappes, pas alignées d'un étage à l'autre */
      var gs=[];
      for(k=0;k<2;k++){
        var gx=Math.floor((0.12+0.4*k+R()*0.3)*GW)+(li?18:0);
        gx=Math.max(8,Math.min(GW-24,gx));
        fillRect(g, gx, row, 14, 3, EMPTY);
        gs.push([gx-4, gx+18]);
      }
      gaps[row]=gs;
    });
    /* murs de cellules par étage, avec une porte en bas */
    var zones=[[4,F1],[F1+3,F2],[F2+3,GROUND]];
    var walls=[];
    zones.forEach(function(z, zi){
      var count=2+(zi===1?1:0);
      for(k=0;k<count;k++){
        var wx=Math.floor(((k+0.5)/count+(R()-0.5)*0.12)*GW);
        var floorGaps=gaps[z[1]]||[];
        if(floorGaps.some(function(gp){ return wx>gp[0]-6 && wx<gp[1]+6; })) wx+=24;
        wx=Math.max(20,Math.min(GW-24,wx));
        fillRect(g, wx, z[0], 3, z[1]-z[0], STONE);
        var doorH=11;
        var door=R()<0.55 ? EMPTY : DIRT;            /* porte ouverte ou murée de gravats */
        fillRect(g, wx, z[1]-doorH, 3, doorH, door);
        walls.push(wx);
      }
    });
    /* quelques caisses de gravats dans les couloirs */
    for(k=0;k<5;k++){
      var zz=zones[Math.floor(R()*3)];
      cx=6+Math.floor(R()*(GW-20));
      fillRect(g, cx, zz[1]-5, 6, 5, DIRT);
    }
    /* escaliers : sous chaque trappe, deux paliers de pierre pour que même les
       tanks lourds puissent monter d'un étage */
    [[F1, F2], [F2, GROUND]].forEach(function(fl){
      (gaps[fl[0]]||[]).forEach(function(gp){
        var gx=gp[0]+4, right = gx+36 < GW-4;
        var hi = right ? gx+4 : gx-6;                   /* haut palier : à moitié sous la trappe */
        var lo = right ? gx+20 : gx-22;                 /* bas palier : à côté */
        fillRect(g, hi, fl[1]-22, 16, 2, STONE);
        fillRect(g, lo, fl[1]-11, 14, 2, STONE);
        fillRect(g, hi, fl[1]-30, 16, 8, EMPTY);        /* rien au-dessus des marches */
        fillRect(g, lo, fl[1]-19, 14, 8, EMPTY);
      });
    });
    /* téléporteurs : deux par étage, reliés en boucle (rez-de-chaussée ⇄ milieu ⇄ haut) */
    var floorsY=[GROUND, F2, F1];
    function padCol(row, fromLeft){
      for(var i=0;i<60;i++){
        var c = fromLeft ? 10+i : GW-11-i;
        var bad=walls.some(function(w){ return c>w-7 && c<w+10; }) ||
          (gaps[row]||[]).some(function(gp){ return c>gp[0]-6 && c<gp[1]+6; });
        if(!bad) return c;
      }
      return fromLeft ? 10 : GW-11;
    }
    var pads=[];
    function addPad(row, fromLeft){
      var c=padCol(row, fromLeft);
      fillRect(g, c-4, row-9, 9, 9, EMPTY);
      fillRect(g, c-4, row, 9, 3, STONE);
      pads.push({x:c*CELL+2, y:row*CELL});
      return pads.length-1;
    }
    var links=[[0,true,1,false],[1,true,2,false],[2,true,0,false]];
    links.forEach(function(l){
      var a=addPad(floorsY[l[0]], l[1]), b=addPad(floorsY[l[2]], l[3]);
      pads[a].to=b; pads[b].to=a;
    });
    var cands=[];
    zones.forEach(function(z){
      for(var x=30;x<W-30;x+=18){
        var c=Math.floor(x/CELL);
        var nearWall=walls.some(function(w){ return c>w-6 && c<w+9; });
        var overGap=(gaps[z[1]]||[]).some(function(gp){ return c>gp[0] && c<gp[1]; });
        var nearPad=pads.some(function(pd){ return Math.abs(pd.x-x)<40; });
        if(!nearWall && !overGap && !nearPad) cands.push({x:x, y:(z[0]+2)*CELL+4});
      }
    });
    return {grid:g, spawns:spreadPick(cands,n), pads:pads};
  }

  /* ===================== CARTE 3 : LES DOCKS ===================== */
  /* Îlots séparés par la mer, quais en béton et conteneurs empilés :
     un bon recul et c'est le plongeon. */
  function genDocks(n, R){
    var g=newGrid(), k, cx, cy;
    var count=4+Math.floor(R()*2);
    var islands=[];
    for(k=0;k<count;k++){
      var c=(k+0.5)/count*W+(R()-0.5)*30;
      var w=(W/count)*(0.58+R()*0.18);
      var top=320+R()*80;
      islands.push({c:c, w:w, top:top});
      for(cx=Math.floor((c-w/2)/CELL);cx<=Math.floor((c+w/2)/CELL);cx++){
        if(cx<0||cx>=GW) continue;
        var u=(cx*CELL-c)/(w/2);
        var h=top+(1-Math.cos(Math.max(-1,Math.min(1,u))*Math.PI/2))*55+(R()-0.5)*4;
        for(cy=Math.floor(h/CELL);cy<GH;cy++) g[cy*GW+cx]=DIRT;
      }
      /* quai en béton sur une île sur deux */
      if(k%2===0){
        var qx=Math.floor((c-w*0.35)/CELL), qw=Math.floor(w*0.7/CELL);
        var qy=Math.floor(top/CELL)-1;
        fillRect(g, qx, qy, qw, 3, STONE);
        for(cx=qx;cx<qx+qw;cx++) for(cy=qy+3;cy<GH && get(g,cx,cy)===EMPTY;cy++) g[cy*GW+cx]=DIRT;
      }
    }
    /* conteneurs */
    var metals=[METAL_R,METAL_B,METAL_Y];
    islands.forEach(function(isl, i){
      if(R()<0.35) return;
      var stacks=1+Math.floor(R()*2);
      var x0=Math.floor((isl.c+(R()<0.5?-1:1)*isl.w*0.18)/CELL)-6;
      var surface=GH;
      for(cx=x0;cx<x0+12;cx++){ for(cy=0;cy<GH && get(g,cx,cy)===EMPTY;cy++); surface=Math.min(surface,cy); }
      for(var s=0;s<stacks;s++){
        var off=s===1?Math.floor(R()*4)-2:0;
        fillRect(g, x0+off, surface-6*(s+1), 12, 6, metals[(i+s)%3]);
      }
      isl.container=[x0*CELL-10, (x0+12)*CELL+10];
    });
    var cands=[];
    islands.forEach(function(isl){
      for(var x=isl.c-isl.w*0.32;x<=isl.c+isl.w*0.32;x+=16){
        if(isl.container && x>isl.container[0] && x<isl.container[1]) continue;
        cands.push({x:Math.round(x), y:150});
      }
    });
    return {grid:g, spawns:spreadPick(cands,n)};
  }

  /* ===================== CARTE 4 : LA BANQUISE ===================== */
  /* Icebergs de neige séparés par l'eau glacée, piliers et arches de glace
     dure (pierre), et un pont de glace fragile au milieu. */
  function genIce(n, R){
    var g=newGrid(), k, cx, cy;
    var count=3+Math.floor(R()*2), bergs=[];
    for(k=0;k<count;k++){
      var c=(k+0.5)/count*W+(R()-0.5)*40, w=(W/count)*(0.7+R()*0.15), top=300+R()*90;
      bergs.push({c:c, w:w, top:top});
      for(cx=Math.floor((c-w/2)/CELL);cx<=Math.floor((c+w/2)/CELL);cx++){
        if(cx<0||cx>=GW) continue;
        var u=Math.abs((cx*CELL-c)/(w/2));
        /* bords à pic, sommet plat un peu bosselé */
        var h=top+Math.pow(u,6)*120+(R()-0.5)*6;
        for(cy=Math.floor(h/CELL);cy<GH;cy++) g[cy*GW+cx]=DIRT;
      }
      /* pilier de glace sur le dessus */
      if(R()<0.7){
        var px=Math.floor((c+(R()-0.5)*w*0.4)/CELL), ph=8+Math.floor(R()*12);
        fillRect(g, px, Math.floor(top/CELL)-ph, 3, ph+2, STONE);
        bergs[k].pillar=[px*CELL-20, px*CELL+32];
      }
    }
    /* arche de glace entre deux icebergs */
    var a=Math.floor(R()*(count-1)), b1=bergs[a], b2=bergs[a+1];
    var x0=Math.floor((b1.c+b1.w*0.25)/CELL), x1=Math.floor((b2.c-b2.w*0.25)/CELL);
    var ay=Math.floor(Math.min(b1.top,b2.top)/CELL)-14;
    for(cx=x0;cx<=x1;cx++){
      var t=(cx-x0)/Math.max(1,x1-x0), yy=ay-Math.round(Math.sin(t*Math.PI)*8);
      fillRect(g, cx, yy, 1, 3, (cx%5===0)?STONE:DIRT);
    }
    /* banc de glace sous l'eau qui tient les icebergs */
    for(cx=0;cx<GW;cx++) for(cy=GH-4;cy<GH;cy++) g[cy*GW+cx]=STONE;
    var cands=[];
    bergs.forEach(function(bg){
      for(var x=bg.c-bg.w*0.3;x<=bg.c+bg.w*0.3;x+=16){
        if(bg.pillar && x>bg.pillar[0] && x<bg.pillar[1]) continue;
        cands.push({x:Math.round(x), y:150});
      }
    });
    return {grid:g, spawns:spreadPick(cands,n)};
  }

  /* ===================== CARTE 5 : LE VOLCAN ===================== */
  /* Un grand volcan au centre (cratère creux, roche dure au sommet), des
     plateaux de part et d'autre, et la lave qui monte au lieu de l'eau. */
  function genVolcano(n, R){
    var g=newGrid(), cx, cy, k;
    var peak=W/2+(R()-0.5)*80, peakH=150+R()*40, base=430;
    var heights=[];
    for(cx=0;cx<GW;cx++){
      var x=cx*CELL, d=Math.abs(x-peak)/(W*0.42);
      var cone=base-(base-peakH)*Math.max(0,1-d*d*1.1);
      /* plateaux sur les côtés */
      var side=Math.min(Math.abs(x-W*0.12), Math.abs(x-W*0.88));
      var plat=side<70 ? base-40-Math.cos(side/70*Math.PI/2)*30 : base;
      var h=Math.min(cone, plat)+Math.sin(x/37+R()*0.2)*6;
      heights.push(h);
    }
    for(cx=0;cx<GW;cx++) for(cy=Math.floor(heights[cx]/CELL);cy<GH;cy++) g[cy*GW+cx]=DIRT;
    /* cratère : on creuse le sommet, bord en roche dure */
    var cr=46+R()*14, cyT=peakH+18;
    for(cy=0;cy<GH;cy++) for(cx=0;cx<GW;cx++){
      var dx=(cx*CELL+2-peak)/cr, dy=(cy*CELL+2-cyT)/(cr*0.8);
      var dd=dx*dx+dy*dy;
      if(dd<=1) g[cy*GW+cx]=EMPTY;
      else if(dd<=1.5 && g[cy*GW+cx]===DIRT) g[cy*GW+cx]=STONE;
    }
    /* coulées de roche dure sur les flancs */
    for(k=0;k<4;k++){
      var fx=peak+(k<2?-1:1)*(60+R()*120);
      var fcx=Math.floor(fx/CELL);
      for(cy=0;cy<GH && get(g,fcx,cy)===EMPTY;cy++);
      fillRect(g, fcx-2, cy, 5, 4, STONE);
    }
    for(cx=0;cx<GW;cx++) for(cy=GH-5;cy<GH;cy++) g[cy*GW+cx]=STONE;
    var cands=[];
    for(var x=40;x<W-40;x+=20){
      if(Math.abs(x-peak)<cr+30) continue;
      cands.push({x:x, y:120});
    }
    return {grid:g, spawns:spreadPick(cands,n)};
  }


  /* ===================== CARTE 6 : LA LUNE ===================== */
  /* Gravité réduite : on saute plus haut, les obus vont plus loin. Cratères,
     roche lunaire, et des astéroïdes de roche dure qui flottent. */
  function genMoon(n, R){
    var g=newGrid(), cx, cy, k, heights=[];
    var p1=R()*6.28, p2=R()*6.28;
    for(cx=0;cx<GW;cx++){ var t=cx/GW*Math.PI*2; heights.push(380+26*Math.sin(t*1.3+p1)+12*Math.sin(t*4+p2)); }
    /* cratères : cuvette + petit rebord */
    var craters=4+Math.floor(R()*2);
    for(k=0;k<craters;k++){
      var c=(k+0.5)/craters*W+(R()-0.5)*60, r=36+R()*44;
      for(cx=0;cx<GW;cx++){
        var d=Math.abs(cx*CELL-c);
        if(d<r) heights[cx]+=r*0.55*(1-(d/r)*(d/r));
        else if(d<r*1.3) heights[cx]-=10*Math.sin((d-r)/(r*0.3)*Math.PI);
      }
    }
    for(cx=0;cx<GW;cx++) for(cy=Math.floor(Math.max(200,heights[cx])/CELL);cy<GH;cy++) g[cy*GW+cx]=DIRT;
    /* astéroïdes */
    var rocks=[], count=2+Math.floor(R()*2);
    for(k=0;k<count;k++){
      var rx=120+(k+0.5)/count*(W-240)+(R()-0.5)*60, ry=120+R()*70, rw=42+R()*30, rh=18+R()*10;
      for(cy=0;cy<GH;cy++) for(cx=0;cx<GW;cx++){
        var dx=(cx*CELL+2-rx)/rw, dy=(cy*CELL+2-ry)/rh, dd=dx*dx+dy*dy+(hash(cx,cy)-0.5)*0.25;
        if(dd<=1) g[cy*GW+cx]= dd<0.45 ? STONE : DIRT;
      }
      rocks.push([rx-rw-24, rx+rw+24]);
    }
    for(cx=0;cx<GW;cx++) for(cy=GH-5;cy<GH;cy++) g[cy*GW+cx]=STONE;
    var cands=[];
    for(var x=40;x<W-40;x+=20){
      if(rocks.some(function(rk){ return x>rk[0] && x<rk[1]; })) continue;
      cands.push({x:x, y:200});
    }
    return {grid:g, spawns:spreadPick(cands,n)};
  }

  /* ===================== CARTE 7 : LE DÉSERT ===================== */
  /* Dunes de sable, une pyramide de pierre creuse (avec sa chambre secrète),
     des cactus et une grande cuvette (une oasis asséchée). */
  function genDesert(n, R){
    var g=newGrid(), cx, cy, k, heights=[];
    var p1=R()*6.28, p2=R()*6.28, oasis=R()<0.5 ? W*0.18 : W*0.82;
    for(cx=0;cx<GW;cx++){
      var x=cx*CELL, t=x/W*Math.PI*2;
      var h=372+34*Math.sin(t*1.6+p1)+14*Math.sin(t*5+p2);
      var od=Math.abs(x-oasis);
      if(od<90) h+=60*Math.cos(od/90*Math.PI/2);          /* creux de l'oasis */
      heights.push(Math.min(470,h));
    }
    for(cx=0;cx<GW;cx++) for(cy=Math.floor(heights[cx]/CELL);cy<GH;cy++) g[cy*GW+cx]=DIRT;
    /* pyramide */
    var pc=W/2+(R()-0.5)*120, pw=120+R()*30, ph=150+R()*30;
    var base=heights[Math.floor(pc/CELL)]+16;
    for(cy=0;cy<GH;cy++) for(cx=0;cx<GW;cx++){
      var px=cx*CELL+2, py=cy*CELL+2;
      if(py>base || py<base-ph) continue;
      var half=pw*(base-py)/ph;
      if(Math.abs(px-pc)<=pw-half) g[cy*GW+cx]=STONE;
    }
    /* chambre secrète au cœur de la pyramide, couloir muré de sable */
    var chY=Math.floor((base-ph*0.32)/CELL);
    fillRect(g, Math.floor(pc/CELL)-9, chY-4, 18, 7, EMPTY);
    fillRect(g, Math.floor(pc/CELL)+9, chY+1, 14, 2, DIRT);
    /* cactus */
    var cacti=[];
    for(k=0;k<3;k++){
      var kx=Math.floor(((k+0.5)/3+(R()-0.5)*0.15)*GW);
      if(Math.abs(kx*CELL-pc)<pw+30 || Math.abs(kx*CELL-oasis)<70) continue;
      var top=Math.floor(heights[kx]/CELL), ch=8+Math.floor(R()*6);
      fillRect(g, kx, top-ch, 2, ch+1, DIRT);
      fillRect(g, kx-3, top-ch+3, 3, 1, DIRT); fillRect(g, kx-3, top-ch, 1, 4, DIRT);
      fillRect(g, kx+2, top-ch+5, 3, 1, DIRT); fillRect(g, kx+4, top-ch+2, 1, 4, DIRT);
      cacti.push([kx*CELL-26, kx*CELL+30]);
    }
    for(cx=0;cx<GW;cx++) for(cy=GH-5;cy<GH;cy++) g[cy*GW+cx]=STONE;
    var cands=[];
    for(var x2=40;x2<W-40;x2+=20){
      if(Math.abs(x2-pc)<pw+20) continue;
      if(cacti.some(function(c){ return x2>c[0] && x2<c[1]; })) continue;
      cands.push({x:x2, y:150});
    }
    return {grid:g, spawns:spreadPick(cands,n)};
  }

  /* ===================== CARTE 8 : L'USINE ===================== */
  /* Atelier de béton : une cuve d'acide au centre (enjambée par une
     passerelle), des passerelles d'acier rayées sur deux étages et deux
     monte-charges (téléporteurs) pour y grimper. Plus aucun mur au départ. */
  function genFactory(n, R){
    var g=newGrid(), k, cx, cy, heights=[];
    var p1=R()*6.28;
    for(cx=0;cx<GW;cx++) heights.push(424+6*Math.sin(cx/GW*Math.PI*4+p1));
    /* la cuve d'acide, au milieu */
    var vc=W/2+(R()-0.5)*60, vw=80+R()*24, vat=[vc-vw/2, vc+vw/2];
    var v0=Math.floor(vat[0]/CELL), v1=Math.floor(vat[1]/CELL);
    for(cx=v0;cx<=v1;cx++) heights[cx]=H+40;
    for(cx=0;cx<GW;cx++) for(cy=Math.floor(heights[cx]/CELL);cy<GH;cy++) g[cy*GW+cx]=DIRT;
    /* rebords d'acier bas (franchissables) */
    fillRect(g, v0-2, Math.floor(heights[v0-3]/CELL)-2, 2, GH, STONE);
    fillRect(g, v1+1, Math.floor(heights[v1+3]/CELL)-2, 2, GH, STONE);
    /* passerelles : une au-dessus de la cuve, deux à l'étage, une tout en haut */
    var cats=[];
    function cat(x0, x1, y){
      var a=Math.max(2,Math.floor(x0/CELL)), b=Math.min(GW-2,Math.floor(x1/CELL)), r=Math.floor(y/CELL);
      fillRect(g, a, r, b-a, 2, METAL_Y);
      cats.push({x0:a*CELL, x1:b*CELL, y:r*CELL});
    }
    cat(vat[0]-60, vat[1]+60, 330);
    var e2=0.1+R()*0.04;
    cat(W*e2, W*(0.34+R()*0.03), 220);
    cat(W*(0.63+R()*0.03), W*(1-e2), 220);
    cat(W/2-70-R()*20, W/2+70+R()*20, 130);
    /* piles de caisses (terre), loin des bords et de la cuve */
    for(k=0;k<4;k++){
      var bx=Math.floor((0.14+0.72*R())*GW), bw=5+Math.floor(R()*3);
      if(bx*CELL>vat[0]-50 && bx*CELL<vat[1]+40) continue;
      cy=Math.floor(heights[bx]/CELL);
      fillRect(g, bx, cy-bw, bw, bw, DIRT);
      if(R()<0.4) fillRect(g, bx+1, cy-bw-4, 4, 4, DIRT);
    }
    for(cx=0;cx<GW;cx++) for(cy=GH-3;cy<GH;cy++) g[cy*GW+cx]=STONE;
    /* monte-charges : sol de gauche ⇄ passerelle de gauche, idem à droite */
    var pads=[];
    function pad(x, row){
      var c=Math.floor(x/CELL);
      fillRect(g, c-4, row-9, 9, 9, EMPTY);
      fillRect(g, c-4, row, 9, 2, STONE);
      pads.push({x:c*CELL+2, y:row*CELL});
      return pads.length-1;
    }
    var gl=Math.floor(W*0.05), gr2=Math.floor(W*0.95);
    var a=pad(gl, Math.floor(heights[Math.floor(gl/CELL)]/CELL)), b=pad(cats[1].x0+20, cats[1].y/CELL);
    pads[a].to=b; pads[b].to=a;
    a=pad(gr2, Math.floor(heights[Math.floor(gr2/CELL)]/CELL)); b=pad(cats[2].x1-20, cats[2].y/CELL);
    pads[a].to=b; pads[b].to=a;
    var cands=[];
    for(var x=40;x<W-40;x+=18){
      if(pads.some(function(pd){ return Math.abs(pd.x-x)<40; })) continue;
      if(!(x>vat[0]-24 && x<vat[1]+24)) cands.push({x:x, y:330});
      cats.forEach(function(c){ if(x>c.x0+14 && x<c.x1-14) cands.push({x:x, y:c.y-16}); });
    }
    return {grid:g, spawns:spreadPick(cands,n), pads:pads};
  }

  /* ===================== CARTE 9 : LA JUNGLE ===================== */
  /* Collines de terre et une rivière au milieu, d'immenses arbres dont la
     canopée (feuillage, tendre) sert de plateforme, et un temple de pierre. */
  function genJungle(n, R){
    var g=newGrid(), k, cx, cy, heights=[];
    var p1=R()*6.28, p2=R()*6.28, river=W/2+(R()-0.5)*120, rw=70+R()*20;
    for(cx=0;cx<GW;cx++){
      var x=cx*CELL, t=x/W*Math.PI*2;
      var h=380+30*Math.sin(t*1.4+p1)+10*Math.sin(t*5+p2);
      var rd=Math.abs(x-river);
      if(rd<rw) h=Math.max(h, 400+90*Math.cos(rd/rw*Math.PI/2));
      heights.push(h);
    }
    for(cx=0;cx<GW;cx++) for(cy=Math.floor(heights[cx]/CELL);cy<GH;cy++) g[cy*GW+cx]=DIRT;
    /* temple à degrés (pierre), creux, sur un côté */
    var tc=river<W/2 ? W*0.78+(R()-0.5)*40 : W*0.22+(R()-0.5)*40;
    var tb=Math.floor(heights[Math.floor(tc/CELL)]/CELL)+2;
    for(k=0;k<4;k++){
      var half=Math.floor((60-k*13)/CELL*2);
      fillRect(g, Math.floor(tc/CELL)-half, tb-6*(k+1), half*2, 6, STONE);
    }
    fillRect(g, Math.floor(tc/CELL)-5, tb-14, 10, 6, EMPTY);           /* salle intérieure */
    fillRect(g, Math.floor(tc/CELL)+5, tb-12, 14, 3, DIRT);            /* entrée murée de terre */
    /* arbres : tronc (terre) et canopée (feuillage) */
    var trees=[], spots=[0.08, 0.4, 0.6, 0.92];
    spots.forEach(function(f){
      var x=(f+(R()-0.5)*0.06)*W;
      if(Math.abs(x-river)<rw+30 || Math.abs(x-tc)<90) return;
      var tx=Math.floor(x/CELL), ground=Math.floor(heights[tx]/CELL);
      var top=ground-Math.floor((150+R()*70)/CELL);
      fillRect(g, tx-1, top, 3, ground-top+1, DIRT);
      /* branches */
      fillRect(g, tx-6, top+12+Math.floor(R()*6), 6, 1, DIRT);
      fillRect(g, tx+2, top+18+Math.floor(R()*6), 6, 1, DIRT);
      var cw=55+R()*30, ch=16+R()*6, ccy=top*CELL;
      for(cy=0;cy<GH;cy++) for(cx=0;cx<GW;cx++){
        var dx=(cx*CELL+2-tx*CELL)/cw, dy=(cy*CELL+2-ccy)/ch;
        if(dx*dx+dy*dy+(hash(cx,cy)-0.5)*0.3<=1 && g[cy*GW+cx]===EMPTY) g[cy*GW+cx]=LEAF;
      }
      trees.push({x:tx*CELL, top:ccy-ch, w:cw});
    });
    /* rochers moussus dans la rivière */
    for(k=0;k<2;k++){
      var rx=Math.floor((river+(k?1:-1)*rw*0.45)/CELL);
      for(cy=0;cy<GH && get(g,rx,cy)===EMPTY;cy++);
      fillRect(g, rx-2, cy-3, 5, 4, STONE);
    }
    for(cx=0;cx<GW;cx++) for(cy=GH-4;cy<GH;cy++) g[cy*GW+cx]=STONE;
    var cands=[];
    for(var x2=40;x2<W-40;x2+=20){
      if(Math.abs(x2-river)<rw-10) continue;
      if(trees.some(function(t){ return Math.abs(x2-t.x)<16; })) continue;
      cands.push({x:x2, y:Math.floor(heights[Math.floor(x2/CELL)])-14});
    }
    trees.forEach(function(t){ cands.push({x:Math.round(t.x-t.w*0.45), y:Math.round(t.top-6)}); cands.push({x:Math.round(t.x+t.w*0.45), y:Math.round(t.top-6)}); });
    return {grid:g, spawns:spreadPick(cands,n)};
  }

  /* ===================== CARTE 10 : LA CITÉ CÉLESTE ===================== */
  /* Îles flottantes au-dessus d'une mer de nuages : rien en dessous ! Le
     vent y souffle plus fort, et des nuages (tendres) relient certaines îles. */
  function genSky(n, R){
    var g=newGrid(), k, cx, cy;
    var count=5+Math.floor(R()*2), isl=[];
    for(k=0;k<count;k++){
      var c=(k+0.5)/count*W+(R()-0.5)*36, w=(W/count)*(0.62+R()*0.2);
      var top=(k%2 ? 230 : 330)+(R()-0.5)*70, depth=60+R()*50;
      isl.push({c:c, w:w, top:top});
      for(cx=Math.floor((c-w/2)/CELL);cx<=Math.floor((c+w/2)/CELL);cx++){
        if(cx<0||cx>=GW) continue;
        var u=Math.abs((cx*CELL-c)/(w/2));
        var t0=top+Math.pow(u,4)*14+(R()-0.5)*3;
        var bot=top+depth*Math.max(0,1-u*u)*(0.8+0.2*vnoise(cx/3,k*7))+8;
        for(cy=Math.floor(t0/CELL);cy<=Math.floor(bot/CELL);cy++){
          if(cy<0||cy>=GH) continue;
          /* cœur de cristal (roche dure) au milieu de l'île */
          var core=u<0.25 && cy*CELL>t0+24 && cy*CELL<bot-10;
          g[cy*GW+cx]=core ? STONE : DIRT;
        }
      }
      /* petite tour de pierre sur certaines îles */
      if(R()<0.45){
        var tx=Math.floor((c+(R()-0.5)*w*0.3)/CELL), th=8+Math.floor(R()*8);
        fillRect(g, tx, Math.floor(top/CELL)-th, 3, th+2, STONE);
        isl[k].tower=[tx*CELL-18, tx*CELL+30];
      }
    }
    /* ponts de nuages entre îles voisines */
    for(k=0;k<count-1;k++){
      if(R()<0.4) continue;
      var a=isl[k], b=isl[k+1];
      var x0=a.c+a.w*0.3, x1=b.c-b.w*0.3, y0=Math.min(a.top,b.top)-30-R()*30;
      for(cx=Math.floor(x0/CELL);cx<=Math.floor(x1/CELL);cx++){
        var f=(cx*CELL-x0)/Math.max(1,x1-x0), yy=y0-Math.sin(f*Math.PI)*14;
        for(cy=Math.floor(yy/CELL);cy<Math.floor(yy/CELL)+3;cy++) if(cy>=0 && hash(cx,cy)>0.12) g[cy*GW+cx]=LEAF;
      }
    }
    var cands=[];
    isl.forEach(function(i){
      for(var x=i.c-i.w*0.32;x<=i.c+i.w*0.32;x+=14){
        if(i.tower && x>i.tower[0] && x<i.tower[1]) continue;
        cands.push({x:Math.round(x), y:Math.round(i.top-40)});
      }
    });
    return {grid:g, spawns:spreadPick(cands,n)};
  }

  /* ===================== CARTE 11 : LE CANYON ===================== */
  /* Deux mesas de grès rouge (strates de roche dure) séparées par un canyon
     profond. Un pont de planches relie les sommets ; des corniches et des
     niches creusées dans les falaises permettent de remonter. */
  function genCanyon(n, R){
    var g=newGrid(), k, cx, cy, heights=[];
    var L=W*(0.34+(R()-0.5)*0.04), Rr=W*(0.66+(R()-0.5)*0.04);
    var top1=250+R()*30, top2=250+R()*30, floor=452, p1=R()*6.28;
    for(cx=0;cx<GW;cx++){
      var x=cx*CELL, h;
      if(x<L) h=top1+10*Math.sin(x/70+p1);
      else if(x>Rr) h=top2+10*Math.sin(x/70+p1);
      else { var u=(x-L)/(Rr-L); h=floor+28*Math.sin(u*Math.PI)+6*Math.sin(x/23); }
      /* bord des falaises un peu arrondi */
      if(x>=L-16 && x<L) h+=(x-L+16)*1.2;
      if(x<=Rr+16 && x>Rr) h+=(Rr+16-x)*1.2;
      heights.push(h);
    }
    for(cx=0;cx<GW;cx++){
      var top=Math.floor(heights[cx]/CELL);
      for(cy=top;cy<GH;cy++){
        var py=cy*CELL;
        /* strates de roche dure dans les mesas */
        var strata=py>heights[cx]+14 && ((py+8*Math.sin(cx/9)+400)%46)<5 && hash(cx,cy>>1)>0.12;
        g[cy*GW+cx]= strata ? STONE : DIRT;
      }
    }
    /* corniches : une large en bas, une niche taillée dans la falaise plus haut */
    function ledges(wallX, dir){
      var wc=Math.floor(wallX/CELL);
      var r1=Math.floor((floor-70)/CELL), r2=Math.floor((floor-142)/CELL);
      var a=dir>0 ? wc : wc-18;
      fillRect(g, a, r1, 18, 2, STONE);
      /* niche : on creuse la falaise, plancher en pierre qui dépasse un peu */
      var na=dir>0 ? wc-11 : wc-6, nb=dir>0 ? wc+6 : wc+11;
      fillRect(g, na, r2-9, nb-na, 9, EMPTY);
      fillRect(g, na, r2, nb-na, 2, STONE);
    }
    ledges(L, 1); ledges(Rr, -1);
    /* pont de planches (tendre) entre les deux sommets, parfois cassé au milieu */
    var broken=R()<0.5, bx0=Math.floor((L-24)/CELL), bx1=Math.floor((Rr+24)/CELL);
    for(cx=bx0;cx<=bx1;cx++){
      var f=(cx-bx0)/(bx1-bx0), yy=top1+(top2-top1)*f+Math.sin(f*Math.PI)*22-6;
      if(broken && Math.abs(f-0.5)<0.05) continue;
      for(cy=Math.floor(yy/CELL);cy<Math.floor(yy/CELL)+2;cy++) if(g[cy*GW+cx]===EMPTY) g[cy*GW+cx]=LEAF;
    }
    /* rochers sur les mesas */
    var rocks=[];
    for(k=0;k<2;k++){
      var rx=Math.floor((k===0 ? L*(0.35+R()*0.3) : Rr+(W-Rr)*(0.35+R()*0.3))/CELL);
      cy=Math.floor(heights[rx]/CELL);
      fillRect(g, rx-3, cy-4, 7, 5, STONE); fillRect(g, rx-2, cy-6, 5, 2, STONE);
      rocks.push(rx*CELL);
    }
    for(cx=0;cx<GW;cx++) for(cy=GH-4;cy<GH;cy++) g[cy*GW+cx]=STONE;
    var cands=[];
    for(var x=36;x<W-36;x+=18){
      if(rocks.some(function(r){ return Math.abs(r-x)<26; })) continue;
      if(Math.abs(x-L)<30 || Math.abs(x-Rr)<30) continue;
      cands.push({x:x, y:Math.round(heights[Math.floor(x/CELL)])-20});
    }
    return {grid:g, spawns:spreadPick(cands,n)};
  }

  /* ===================== CARTE 12 : LA GROTTE DE CRISTAL ===================== */
  /* Une caverne fermée : plafond bas hérissé de stalactites (pas de tirs en
     cloche trop hauts !), un lac souterrain, une géode de cristal flottante
     et deux portails qui relient les deux extrémités. Pas de vent. */
  function genCave(n, R){
    var g=newGrid(), k, cx, cy, heights=[], ceil=[];
    var p1=R()*6.28, p2=R()*6.28, lake=W/2+(R()-0.5)*160, lw=70+R()*20;
    for(cx=0;cx<GW;cx++){
      var x=cx*CELL, t=x/W*Math.PI*2;
      var h=405+22*Math.sin(t*2+p1)+8*Math.sin(t*7+p2);
      var ld=Math.abs(x-lake);
      if(ld<lw) h+=95*Math.cos(ld/lw*Math.PI/2);
      heights.push(Math.min(520,h));
      ceil.push(56+26*vnoise(cx/10, 3.7)+10*Math.sin(t*3+p2));
    }
    for(cx=0;cx<GW;cx++){
      for(cy=Math.floor(heights[cx]/CELL);cy<GH;cy++) g[cy*GW+cx]=DIRT;
      for(cy=0;cy<Math.floor(ceil[cx]/CELL);cy++) g[cy*GW+cx]= cy<4 ? STONE : DIRT;
    }
    /* stalactites (terre) qui pendent du plafond */
    for(k=0;k<7;k++){
      var sx=Math.floor(((k+0.5)/7+(R()-0.5)*0.08)*GW), sl=40+R()*70, sw=4+R()*4;
      for(cy=0;cy<GH;cy++) for(cx=sx-Math.ceil(sw);cx<=sx+Math.ceil(sw);cx++){
        if(cx<0||cx>=GW) continue;
        var depth=cy*CELL-ceil[sx];
        if(depth<0 || depth>sl) continue;
        if(Math.abs(cx-sx)<=sw*(1-depth/sl)) g[cy*GW+cx]=DIRT;
      }
    }
    /* la géode : coque de cristal (dure) creuse, une brèche de chaque côté */
    var gx=W/2+(R()-0.5)*80, gy=225+R()*20, gr0=46;
    for(cy=0;cy<GH;cy++) for(cx=0;cx<GW;cx++){
      var dx=cx*CELL+2-gx, dy=(cy*CELL+2-gy)*1.25, d=Math.sqrt(dx*dx+dy*dy);
      if(d<gr0 && d>gr0-12 && Math.abs(dy)>16) g[cy*GW+cx]=STONE;
    }
    /* corniches flottantes de terre */
    var shelves=[];
    [0.2, 0.8].forEach(function(f){
      var c=Math.floor((f+(R()-0.5)*0.06)*GW), len=18+Math.floor(R()*6), r=Math.floor((265+R()*30)/CELL);
      fillRect(g, c-len/2|0, r, len, 3, DIRT);
      fillRect(g, (c-len/2|0)+2, r+3, len-4, 2, DIRT);
      shelves.push({x0:(c-len/2)*CELL, x1:(c+len/2)*CELL, y:r*CELL});
    });
    /* cristaux au sol (petits, on roule dessus) */
    var crys=[];
    for(k=0;k<5;k++){
      var kx=Math.floor((0.1+0.8*R())*GW);
      if(Math.abs(kx*CELL-lake)<lw+20) continue;
      cy=Math.floor(heights[kx]/CELL);
      fillRect(g, kx, cy-3, 2, 3, STONE); fillRect(g, kx-1, cy-2, 1, 2, STONE); fillRect(g, kx+2, cy-2, 1, 2, STONE);
      crys.push(kx*CELL);
    }
    for(cx=0;cx<GW;cx++) for(cy=GH-4;cy<GH;cy++) g[cy*GW+cx]=STONE;
    /* portails de cristal : extrémité gauche ⇄ extrémité droite */
    var pads=[];
    [0.05, 0.95].forEach(function(f){
      var c=Math.floor(f*GW), row=Math.floor(heights[c]/CELL);
      fillRect(g, c-4, row-9, 9, 9, EMPTY);
      fillRect(g, c-4, row, 9, 2, STONE);
      pads.push({x:c*CELL+2, y:row*CELL});
    });
    pads[0].to=1; pads[1].to=0;
    var cands=[];
    for(var x=40;x<W-40;x+=18){
      if(Math.abs(x-lake)<lw*0.75) continue;
      if(pads.some(function(pd){ return Math.abs(pd.x-x)<40; })) continue;
      if(crys.some(function(c){ return Math.abs(c-x)<14; })) continue;
      cands.push({x:x, y:Math.round(heights[Math.floor(x/CELL)])-20});
    }
    shelves.forEach(function(s){ cands.push({x:Math.round((s.x0+s.x1)/2), y:s.y-14}); });
    return {grid:g, spawns:spreadPick(cands,n), pads:pads};
  }

  /* ===================== CARTE 13 : LE RÉCIF ===================== */
  /* Le fond de la mer : dunes de sable, rochers et arches couverts de
     coraux (tendres), et une épave d'acier couchée sur le flanc.
     Sous l'eau, tout flotte un peu : gravité réduite, courant faible. */
  function genReef(n, R){
    var g=newGrid(), k, cx, cy, heights=[];
    var p1=R()*6.28, p2=R()*6.28;
    for(cx=0;cx<GW;cx++){
      var x=cx*CELL, t=x/W*Math.PI*2;
      heights.push(410+26*Math.sin(t*1.3+p1)+12*Math.sin(t*4.2+p2));
    }
    for(cx=0;cx<GW;cx++) for(cy=Math.floor(heights[cx]/CELL);cy<GH;cy++) g[cy*GW+cx]=DIRT;
    /* l'épave : coque d'acier à moitié ensablée, pont en haut, brèche dans le flanc */
    var left=R()<0.5, sc=left ? W*0.27 : W*0.73, sw=190, sh=96;
    var gnd=(heights[Math.floor((sc-sw/2)/CELL)]+heights[Math.floor(sc/CELL)]+heights[Math.floor((sc+sw/2)/CELL)])/3;
    var sbase=gnd+34, deckY=sbase-sh;
    for(cy=0;cy<GH;cy++) for(cx=0;cx<GW;cx++){
      var px=cx*CELL+2, py=cy*CELL+2;
      if(py<deckY || py>sbase) continue;
      var v=(py-deckY)/sh, half=(sw/2)*(1-0.32*v*v);
      var bow=(px-sc)*(left?-1:1)>half-26 && py<deckY+12;      /* proue relevée */
      if(Math.abs(px-sc)>half) continue;
      var shell=Math.abs(px-sc)>half-20 || py<deckY+14 || py>sbase-12;
      g[cy*GW+cx]= shell ? METAL_R : (py>=heights[cx] ? DIRT : EMPTY);
      if(bow) g[cy*GW+cx]=METAL_R;
    }
    /* brèche dans le flanc tourné vers le centre, au ras du sable */
    var hx=left ? sc+sw/2-14 : sc-sw/2+14, hr=Math.floor(gnd/CELL);
    fillRect(g, Math.floor(hx/CELL)-6, hr-11, 12, 11, EMPTY);
    /* cabine à l'arrière, avec un hublot */
    var cabX=Math.floor((sc+(left?-1:1)*sw*0.22)/CELL)-6, cabY=Math.floor(deckY/CELL);
    fillRect(g, cabX, cabY-8, 13, 8, METAL_R);
    fillRect(g, cabX+5, cabY-6, 3, 3, EMPTY);
    /* mât brisé et sa vigie */
    fillRect(g, Math.floor(sc/CELL)-1, Math.floor((deckY-80)/CELL), 3, 21, METAL_R);
    fillRect(g, Math.floor(sc/CELL)-6, Math.floor((deckY-80)/CELL), 13, 2, METAL_R);
    /* rochers et arche couverts de coraux */
    var rocks=[];
    var ac=left ? W*0.72 : W*0.28;
    (function(){
      var ac0=Math.floor((ac-60)/CELL), ac1=Math.floor((ac+60)/CELL), at=Math.floor((heights[Math.floor(ac/CELL)]-120)/CELL);
      for(cy=at;cy<GH;cy++) for(cx=ac0;cx<=ac1;cx++){
        var dx=(cx*CELL+2-ac)/60, dy=(cy*CELL+2-(at*CELL+120))/120;
        var outer=dx*dx+dy*dy<=1, inner=(dx/0.6)*(dx/0.6)+(dy/0.72)*(dy/0.72)<=1;
        if(outer && !inner && cy*CELL<heights[cx]+8) g[cy*GW+cx]=STONE;
      }
      rocks.push([ac-70, ac+70, at*CELL]);
    })();
    for(k=0;k<2;k++){
      var rx=W*(k===0?0.08+R()*0.06:0.86+R()*0.06), rr=Math.floor(rx/CELL), rt=Math.floor(heights[rr]/CELL);
      fillRect(g, rr-4, rt-5, 9, 6, STONE); fillRect(g, rr-2, rt-8, 5, 3, STONE);
      rocks.push([rx-24, rx+24, (rt-8)*CELL]);
    }
    /* coraux (tendres) : branches qui s'ouvrent en éventail, boules au bout */
    function blob(x, y, r){
      for(var yy=Math.floor((y-r)/CELL);yy<=Math.floor((y+r)/CELL);yy++) for(var xx=Math.floor((x-r)/CELL);xx<=Math.floor((x+r)/CELL);xx++){
        if(xx<0||xx>=GW||yy<0||yy>=GH) continue;
        var dx=xx*CELL+2-x, dy=yy*CELL+2-y;
        if(dx*dx+dy*dy<=r*r && g[yy*GW+xx]===EMPTY) g[yy*GW+xx]=LEAF;
      }
    }
    function coral(x, base, size){
      var nb=3+Math.floor(R()*3);
      for(var bi=0;bi<nb;bi++){
        var ang=Math.PI/2+((bi+0.5)/nb-0.5)*1.6+(R()-0.5)*0.2, len=size*(0.7+R()*0.5);
        for(var d=0;d<len;d+=3) blob(x+Math.cos(ang)*d, base-Math.sin(ang)*d, 5);
        blob(x+Math.cos(ang)*len, base-Math.sin(ang)*len, size*0.22+3);
      }
    }
    coral(ac, rocks[0][2]+6, 40);
    var corals=[];
    for(k=0;k<6 && corals.length<3;k++){
      var cxp=W*(0.12+0.76*R());
      if(Math.abs(cxp-sc)<sw/2+40 || Math.abs(cxp-ac)<90) continue;
      if(corals.some(function(c){ return Math.abs(c-cxp)<90; })) continue;
      coral(cxp, heights[Math.floor(cxp/CELL)]+6, 36+R()*18);
      corals.push(cxp);
    }
    for(cx=0;cx<GW;cx++) for(cy=GH-4;cy<GH;cy++) g[cy*GW+cx]=STONE;
    var cands=[];
    for(var x=40;x<W-40;x+=18){
      if(Math.abs(x-sc)<sw/2+12) continue;
      if(rocks.some(function(r){ return x>r[0] && x<r[1]; })) continue;
      if(corals.some(function(c){ return Math.abs(c-x)<40; })) continue;
      cands.push({x:x, y:Math.round(heights[Math.floor(x/CELL)])-24});
    }
    for(var x2=sc-sw*0.32;x2<=sc+sw*0.32;x2+=30) if(Math.abs(x2-sc)>20) cands.push({x:Math.round(x2), y:Math.round(deckY-16)});
    cands.push({x:Math.round(ac), y:rocks[0][2]-40});
    return {grid:g, spawns:spreadPick(cands,n)};
  }

  /* ===================== CARTE 14 : LA FORTERESSE ===================== */
  /* Le fort du Général Rivet : un donjon creux au milieu d'une cour, deux
     remparts crénelés avec leur escalier côté cour, une douve enjambée par un
     pont-levis (tendre), et de chaque côté un champ avec tranchée, sacs de
     sable (tendres) et mirador. */
  function genFort(n, R){
    var g=newGrid(), k, cx, cy, heights=[], p1=R()*6.28;
    var mid=W/2+(R()-0.5)*36, court=404, half=[186+R()*22, 186+R()*22];
    function col(x){ return Math.max(0, Math.min(GW-1, Math.floor(x/CELL))); }
    for(cx=0;cx<GW;cx++){
      var x=cx*CELL, e=Math.max(0, 1-Math.min(x, W-x)/150);
      heights.push(court+4*Math.sin(x/70+p1)-34*e*e*(3-2*e));       /* le terrain remonte vers les bords */
    }
    var cands=[], bad=[];
    function flat(x0, x1, y){ for(var c=col(x0);c<=col(x1);c++) heights[c]=y; }
    flat(mid-half[0]-30, mid+half[1]+30, court);
    for(cx=0;cx<GW;cx++) for(cy=Math.floor(heights[cx]/CELL);cy<GH;cy++) g[cy*GW+cx]=DIRT;
    /* bâti sur le roc : un trou d'obus ne traverse pas tout */
    for(cx=0;cx<GW;cx++) for(cy=GH-16+Math.round(1.6*Math.sin(cx/9+p1));cy<GH;cy++) g[cy*GW+cx]=STONE;
    fillRect(g, col(mid-half[0]), Math.floor(court/CELL)+13, col(mid+half[1])-col(mid-half[0]), 3, STONE);
    [-1,1].forEach(function(sd, i){
      var foot=mid+sd*half[i], top=Math.floor((318-R()*22)/CELL), gr=Math.floor(court/CELL), w=13;
      /* rempart plein, un gros créneau vers l'extérieur, puis escalier côté cour */
      var c0=sd<0 ? col(foot) : col(foot)-w;
      fillRect(g, c0, top, w, gr-top+4, STONE);
      fillRect(g, sd<0 ? c0 : c0+w-3, top-4, 3, 4, STONE);
      var steps=Math.floor((gr-top)/3);
      for(k=1;k<=steps;k++) fillRect(g, sd<0 ? c0+w+(k-1)*2 : c0-k*2, top+k*3, 2, gr-(top+k*3)+1, STONE);
      cands.push({x:(c0+w/2+(sd<0 ? 1.5 : -1.5))*CELL, y:top*CELL-30});
      bad.push([(sd<0 ? c0-3 : c0-steps*2-3)*CELL, (sd<0 ? c0+w+steps*2+3 : c0+w+3)*CELL]);
      /* douve et pont-levis */
      var m0=sd<0 ? c0-13 : c0+w, mw=13;
      fillRect(g, m0, gr-1, mw, GH, EMPTY);
      fillRect(g, m0, GH-2, mw, 2, STONE);
      fillRect(g, sd<0 ? m0-2 : m0+mw, gr-1, 2, 22, STONE);                /* margelle */
      fillRect(g, m0-1, gr-1, mw+2, 2, LEAF);
      bad.push([(m0-5)*CELL, (m0+mw+5)*CELL]);
      /* champ : tranchée et sacs de sable */
      var edge=sd<0 ? m0*CELL : W-(m0+mw)*CELL, tx=edge*(0.52+R()*0.12), tw=15, td=8+Math.floor(R()*3);
      var t0=(sd<0 ? col(tx) : col(W-tx))-Math.floor(tw/2), tr=Math.floor(heights[t0+7]/CELL);
      for(k=0;k<tw;k++){ var dp=Math.min(td, k*2+2, (tw-1-k)*2+2); for(cy=0;cy<tr+dp;cy++) if(cy>tr-10) g[cy*GW+t0+k]=EMPTY; }
      [t0-5, t0+tw].forEach(function(sx){ var r=Math.floor(heights[Math.max(0,Math.min(GW-1,sx+2))]/CELL); fillRect(g, sx, r-3, 5, 4, LEAF); fillRect(g, sx+1, r-5, 3, 2, LEAF); });
      cands.push({x:(t0+tw/2)*CELL, y:(tr+td)*CELL-30});
      bad.push([(t0-8)*CELL, (t0+tw+8)*CELL]);
      /* mirador : un poteau, un plancher, un muret */
      var px=sd<0 ? col(34+R()*20) : col(W-34-R()*20), py=Math.floor((262+R()*26)/CELL), pr=Math.floor(heights[px]/CELL);
      fillRect(g, px-1, py, 2, pr-py+2, METAL_Y);
      fillRect(g, px-8, py, 17, 2, METAL_Y);
      fillRect(g, sd<0 ? px-8 : px+7, py-4, 2, 4, METAL_Y);
      cands.push({x:px*CELL+2, y:py*CELL-26});
    });
    /* le donjon : salle basse ouverte d'un côté, terrasse crénelée au-dessus */
    var kw=27, kc=col(mid)-13, kt=Math.floor((238+R()*24)/CELL), kg=Math.floor(court/CELL), door=R()<0.5 ? 0 : 1;
    fillRect(g, kc, kt, kw, kg-kt+2, STONE);
    fillRect(g, kc+4, kg-15, kw-8, 15, EMPTY);                             /* salle basse */
    fillRect(g, kc+4, kt+4, kw-8, kg-15-3-(kt+4), DIRT);                   /* murs remplis de gravats */
    fillRect(g, door ? kc+kw-4 : kc, kg-12, 4, 12, EMPTY);                 /* porte */
    fillRect(g, kc-2, kt, kw+4, 2, STONE);                                 /* corniche */
    [0, 9, 18, 27].forEach(function(o){ fillRect(g, kc-2+o, kt-3, 3, 3, STONE); });
    fillRect(g, kc+7, kt-3, 3, 3, EMPTY); fillRect(g, kc+16, kt-3, 3, 3, EMPTY);   /* place au milieu de la terrasse */
    cands.push({x:(kc+kw/2)*CELL, y:kt*CELL-30}, {x:(kc+kw/2)*CELL, y:kg*CELL-24});
    bad.push([(kc-6)*CELL, (kc+kw+6)*CELL]);
    for(var x2=40;x2<W-40;x2+=16){
      if(bad.some(function(b){ return x2>b[0] && x2<b[1]; })) continue;
      cands.push({x:x2, y:Math.round(heights[col(x2)])-26});
    }
    return {grid:g, spawns:spreadPick(cands,n)};
  }

  /* ===================== CARTE 15 : LE DIRIGEABLE ===================== */
  /* Le vaisseau du Baron, au-dessus de l'orage : un long pont de bois sur une
     coque d'acier, la proue relevée d'un côté, la dunette et sa cabine de
     l'autre, une cale où l'on peut descendre, une vigie, des cheminées, et
     deux ballons d'escorte (tendres). Rien en dessous. */
  function bowLeft(R){ for(var k=0;k<7;k++) R(); return R()<0.5; }         /* les premiers tirages d'une petite graine se ressemblent */
  function airshipSide(seed){ return bowLeft(rng(seed)); }                 /* proue à gauche ? (le décor en a besoin aussi) */
  function genAirship(n, R){
    var left=bowLeft(R), g=newGrid(), cx, cy;
    var x0=56+R()*14, x1=W-56-R()*14, L=x1-x0, base=336+R()*10, deck=[];
    function X(u){ return left ? x0+u*L : x1-u*L; }                        /* u : 0 à la proue, 1 à la poupe */
    function col(u){ return Math.max(0, Math.min(GW-1, Math.floor(X(u)/CELL))); }
    function box(u, w, y, h, v){ fillRect(g, col(u)-Math.floor(w/2), Math.floor(y/CELL), w, h, v); }
    function top(u){
      if(u<0.13) return base-40*Math.pow(1-u/0.13, 1.4);
      if(u>0.86) return base-68;
      if(u>0.83) return base-68+68*(0.86-u)/0.03*0.5;
      if(u>0.74) return base-34;
      if(u>0.71) return base-34+34*(0.74-u)/0.03;
      return base;
    }
    for(cx=0;cx<GW;cx++){
      var px=cx*CELL+2, u=left ? (px-x0)/L : (x1-px)/L;
      if(u<0 || u>1){ deck.push(H+40); continue; }
      var t=top(u), b=base+30+98*Math.pow(Math.max(0, 1-Math.pow(Math.abs(u-0.52)/0.52, 2.4)), 0.7);
      deck.push(t);
      for(cy=Math.floor(t/CELL);cy<=Math.floor(b/CELL) && cy<GH;cy++){
        var py=cy*CELL+2;
        g[cy*GW+cx]= (py>b-22 || u<0.012 || u>0.988) ? STONE : DIRT;       /* quille d'acier */
      }
    }
    /* haute étrave recourbée à la proue, tableau à la poupe : une explosion ne suffit pas à
       envoyer un tank par-dessus bord (il faut les percer, ou viser plus haut) */
    var stem=Math.floor(base/CELL), bow=Math.floor((left ? x0 : x1)/CELL), tail=Math.floor((left ? x1 : x0)/CELL), dir=left ? 1 : -1;
    for(cy=0;cy<=40;cy++){
      var lean=Math.round(5*Math.pow(cy/40, 3)), thick=cy>36 ? 3 : 4;      /* le haut se recourbe vers le pont */
      for(cx=0;cx<thick;cx++) g[(stem-cy)*GW+bow+dir*(1+lean+cx)]=STONE;
    }
    for(cx=0;cx<4;cx++) for(cy=0;cy<4;cy++) if((cx%3)||(cy%3)) g[(stem-39+cy)*GW+bow+dir*(8+cx)]=METAL_Y;   /* la volute */
    for(cy=0;cy<=36;cy++) for(cx=0;cx<3;cx++) g[(stem-cy)*GW+tail-dir*(1+cx)]=STONE;
    /* la cale et son écoutille */
    var cu=0.4+R()*0.08, cw=42, ct=base+26;
    box(cu, cw, ct, 12, EMPTY);
    /* plancher d'acier, d'un bout à l'autre de la coque */
    cy=Math.floor((ct+48)/CELL);
    for(cx=0;cx<GW;cx++) for(var fy=cy;fy<cy+2;fy++) if(g[fy*GW+cx]===DIRT) g[fy*GW+cx]=STONE;
    var hu=cu+(R()<0.5 ? -0.055 : 0.055);
    box(hu, 14, base-4, 9, EMPTY);
    /* cheminées, derrière l'écoutille */
    var fu=0.61+R()*0.03;
    box(fu, 5, base-58, 16, METAL_R); box(fu, 7, base-62, 2, STONE);
    box(fu+0.045, 5, base-42, 12, METAL_R); box(fu+0.045, 7, base-46, 2, STONE);
    /* la vigie : un mât fin et son panier */
    var vu=0.2+R()*0.05, vy=base-112-R()*14;
    box(vu, 2, vy, Math.ceil((base-vy)/CELL)+2, METAL_Y);
    box(vu, 17, vy, 2, METAL_Y);
    /* la cabine du Baron, sur la dunette : on peut tenir sur son toit */
    var ku=0.945;
    box(ku, 13, base-68-36, 9, METAL_R); box(ku, 17, base-68-40, 2, STONE); box(ku, 4, base-68-26, 4, EMPTY);
    /* ballons d'escorte */
    var balls=[];
    [0.36+R()*0.05, 0.76+R()*0.05].forEach(function(bu, i){
      var bx=X(bu), by=(i ? 168 : 178)+R()*20, rx=50+R()*10, ry=17+R()*4;
      for(cy=0;cy<GH;cy++) for(cx=0;cx<GW;cx++){
        var dx=(cx*CELL+2-bx)/rx, dy=(cy*CELL+2-by)/ry;
        if(dx*dx+dy*dy<=1) g[cy*GW+cx]=LEAF;
      }
      box(bu, 9, by+ry-2, 3, METAL_Y);                                     /* nacelle */
      balls.push({x:bx, y:by-ry});
    });
    var cands=[];
    function near(x, u, d){ return Math.abs(x-X(u))<d; }
    for(var x2=Math.ceil(x0)+42;x2<x1-38;x2+=16){
      if(near(x2, hu, 46) || near(x2, fu, 34) || near(x2, fu+0.045, 34) || near(x2, vu, 24) || near(x2, ku, 46) || near(x2, 0.725, 22) || near(x2, 0.845, 22)) continue;
      cands.push({x:x2, y:Math.round(deck[Math.floor(x2/CELL)])-26});
    }
    balls.forEach(function(o){ cands.push({x:Math.round(o.x), y:Math.round(o.y)-24}); });
    cands.push({x:Math.round(X(vu)), y:Math.round(vy)-24}, {x:Math.round(X(ku)), y:Math.round(base)-68-64},
      {x:Math.round(X(cu+(cu-hu))), y:Math.round(ct)+24});
    return {grid:g, spawns:spreadPick(cands,n)};
  }

  /* ===================== CARTE 16 : LE COLISÉE ===================== */
  /* La finale de la Coupe : une arène de sable symétrique, le podium de marbre au
     centre, deux fosses d'huile à passerelles, des colonnes à chapiteau, des gradins
     de pierre aux deux bouts et deux rampes de projecteurs suspendues. */
  function genStadium(n, R){
    var g=newGrid(), cx, cy, wob=R()*6.28, amp=3+R()*3, tops=[];
    var pit=[150+R()*8, 224+R()*8], colD=316+R()*24, colH=15+Math.floor(R()*5), rig=190+R()*30, rigY=216+R()*24;
    for(cx=0;cx<GW;cx++){
      var x=cx*CELL+2, d=Math.abs(x-W/2), y=404+Math.sin(d/26+wob)*amp, v=DIRT, deep=H;
      if(d<66){ y=348; v=STONE; } else if(d<94){ y=374; v=STONE; }
      else if(d>=pit[0] && d<=pit[1]){ y=522; v=STONE; }
      else if(d>436){ y=336; v=STONE; } else if(d>400){ y=370; v=STONE; }
      tops.push(y);
      for(cy=Math.floor(y/CELL);cy<GH;cy++) g[cy*GW+cx]= v===STONE && cy>Math.floor(y/CELL)+5 && d<400 ? DIRT : v;
      for(cy=GH-3;cy<GH;cy++) g[cy*GW+cx]=STONE;
    }
    [-1,1].forEach(function(sd){
      /* passerelles tendres au-dessus des fosses, parois maçonnées */
      var a=W/2+sd*(pit[0]-6), b=W/2+sd*(pit[1]+6), c0=Math.floor(Math.min(a,b)/CELL), c1=Math.floor(Math.max(a,b)/CELL);
      fillRect(g, c0, 101, c1-c0+1, 2, LEAF);
      fillRect(g, c0, 103, 2, GH-103, STONE); fillRect(g, c1-1, 103, 2, GH-103, STONE);
      /* colonne et son chapiteau */
      var pc=Math.floor((W/2+sd*colD)/CELL), py=Math.floor(tops[pc]/CELL);
      fillRect(g, pc-2, py-colH, 4, colH+3, STONE); fillRect(g, pc-7, py-colH-3, 14, 3, STONE);
      /* rampe de projecteurs */
      fillRect(g, Math.floor((W/2+sd*rig)/CELL)-10, Math.floor(rigY/CELL), 20, 2, METAL_Y);
    });
    var cands=[];
    for(var x2=30;x2<=W-30;x2+=16){
      var q=Math.abs(x2-W/2);
      if((q>pit[0]-26 && q<pit[1]+26) || Math.abs(q-colD)<26 || Math.abs(q-66)<16 || Math.abs(q-94)<16 || Math.abs(q-418)<34) continue;
      cands.push({x:x2, y:Math.round(tops[Math.floor(x2/CELL)])-26});
    }
    [-1,1].forEach(function(sd){ cands.push({x:Math.round(W/2+sd*rig), y:Math.round(rigY)-26}); });
    return {grid:g, spawns:spreadPick(cands,n)};
  }

  /* ===================== CARTE 17 : LA CASSE ===================== */
  /* Des collines de ferraille, des voitures compressées en piles, la poutre d'une
     grue au-dessus et, au milieu, la fosse de la presse pleine d'huile usée. */
  var CARW=13, CARH=6;                                                    /* une épave : 52 x 24 px, calée sur ce quadrillage (la texture en dépend) */
  function genScrap(n, R){
    var g=newGrid(), cx, cy, k, p1=R()*6.28, p2=R()*6.28, a1=18+R()*14, a2=8+R()*8, hs=[], pit=52+R()*10, metals=[METAL_R,METAL_B,METAL_Y];
    for(cx=0;cx<GW;cx++){
      var x=cx*CELL+2, d=Math.abs(x-W/2), y=398+Math.sin(x/88+p1)*a1+Math.sin(x/31+p2)*a2;
      if(d<pit) y=524; else if(d<pit+34) y=Math.min(y, 392);
      hs.push(y);
      for(cy=Math.floor(y/CELL);cy<GH;cy++) g[cy*GW+cx]=DIRT;
      for(cy=GH-3;cy<GH;cy++) g[cy*GW+cx]=STONE;
    }
    /* parois de la presse */
    [-1,1].forEach(function(sd){ var c=Math.floor((W/2+sd*(pit+6))/CELL); fillRect(g, c-1, 96, 3, GH-96, STONE); });
    /* piles d'épaves */
    var slots=[1,3,4,6,11,13,14,16].filter(function(){ return R()<0.8; }), stacks=[];
    slots.forEach(function(sl){
      var c0=sl*CARW, low=0; for(k=0;k<CARW;k++) low=Math.max(low, Math.floor(hs[Math.min(GW-1,c0+k)]/CELL));
      var row=Math.floor(low/CARH)*CARH, nb=1+Math.floor(R()*2.4);
      fillRect(g, c0, row+CARH, CARW, Math.max(0, low-row-CARH+3), DIRT);
      for(k=0;k<nb;k++) fillRect(g, c0, row-k*CARH, CARW, CARH, metals[Math.floor(R()*3)]);
      for(k=0;k<CARW;k++) hs[Math.min(GW-1,c0+k)]=(row-(nb-1)*CARH)*CELL;
      stacks.push(sl);
    });
    /* la poutre de la grue (ses pieds sont dans le décor) */
    fillRect(g, 56, 24, 128, 3, METAL_Y); fillRect(g, 56, 27, 128, 1, STONE);
    var cands=[];
    for(var x2=26;x2<=W-26;x2+=14){
      var c=Math.floor(x2/CELL), h0=hs[c], flat=true;
      if(Math.abs(x2-W/2)<pit+44) continue;
      for(k=-4;k<=4;k++) if(Math.abs((hs[c+k]===undefined ? h0 : hs[c+k])-h0)>14) flat=false;
      if(flat) cands.push({x:x2, y:Math.round(h0)-24});
    }
    cands.push({x:272, y:72}, {x:688, y:72});
    return {grid:g, spawns:spreadPick(cands,n)};
  }

  /* ===================== CARTE 18 : LE HAUT FOURNEAU ===================== */
  /* La cathédrale-forge d'OXYDE, au-dessus d'un lac de métal en fusion. Un trône à
     degrés au centre, deux parvis reliés par des passerelles, des consoles, deux
     balcons sous les vitraux, deux dalles pendues à leurs chaînes, et des statues à
     briser. Tout repose sur un squelette d'acier noir que rien n'entame. */
  function genForge(n, R){
    var g=newGrid(), sd, statues=Math.floor(R()*2);
    function slab(x0, x1, y, crust, body){                                 /* croûte tendre, âme d'acier noir, dessous de pierre */
      var c0=Math.floor(x0/CELL), w=Math.floor(x1/CELL)-c0, r=Math.floor(y/CELL);
      fillRect(g, c0, r, w, crust, DIRT); fillRect(g, c0, r+crust, w, 2, CORE); if(body) fillRect(g, c0+1, r+crust+2, w-2, body, STONE);
    }
    /* le trône : trois degrés, jusqu'au fond */
    slab(332, 628, 432, 2, 28); slab(372, 588, 402, 2, 5); slab(408, 552, 372, 2, 5);
    fillRect(g, 100, 95, 2, 2, STONE); fillRect(g, 138, 95, 2, 2, STONE);
    [-1,1].forEach(function(q){
      function X(d){ return W/2+q*d; }
      function sp(d0, d1, y, crust, body){ slab(Math.min(X(d0),X(d1)), Math.max(X(d0),X(d1)), y, crust, body); }
      sp(232, 480, 432, 2, 28);                                            /* parvis */
      sp(228, 300, 352, 1, 1);                                             /* console */
      sp(330, 480, 262, 2, 2);                                             /* balcon */
      sp(128, 212, 276, 1, 2);                                             /* dalle pendue */
      /* passerelle entre le trône et le parvis */
      var a=Math.floor(Math.min(X(148),X(232))/CELL), b=Math.floor(Math.max(X(148),X(232))/CELL);
      fillRect(g, a, 107, b-a, 2, LEAF);
      /* contrefort sous le balcon, et gargouille */
      var w0=q<0 ? 0 : GW-5; fillRect(g, w0, 70, 5, 10, STONE); fillRect(g, q<0 ? 0 : GW-3, 80, 3, 5, STONE);
      /* statue sur le parvis : à briser */
      var st=Math.floor(X(350+(statues ? 26 : 0))/CELL);
      fillRect(g, st-4, 104, 8, 4, STONE); fillRect(g, st-2, 92, 4, 12, STONE); fillRect(g, st-3, 88, 6, 4, METAL_Y);
      /* cierges d'acier au bord du trône */
      var ci=Math.floor(X(94)/CELL); fillRect(g, ci-1, 90, 2, 10, METAL_Y);
    });
    var cands=[];
    [[-440,-392],[-300,-250],[250,300],[392,440]].forEach(function(z){ for(var d=z[0];d<=z[1];d+=16) cands.push({x:W/2+d, y:404}); });
    [-1,1].forEach(function(q){ cands.push({x:W/2+q*264, y:330}, {x:W/2+q*380, y:238}, {x:W/2+q*430, y:238}, {x:W/2+q*170, y:254}); });
    cands.push({x:W/2, y:346}, {x:W/2-46, y:346}, {x:W/2+46, y:346});
    return {grid:g, spawns:spreadPick(cands,n)};
  }

  /* ===================== CARTE 19 : DESTINATION FINALE ===================== */
  /* Il ne reste rien d'autre : un long plateau qui flotte dans le vide, plat, au bord
     arrondi, sur une quille de cristal. Une âme d'acier noir tient la surface. */
  function genFinal(n, R){
    var g=newGrid(), x0=132, x1=828, L=x1-x0, cx, cy, p=R()*6.28;
    for(cx=Math.floor(x0/CELL);cx<Math.floor(x1/CELL);cx++){
      var u=(cx*CELL+2-x0)/L, e=Math.min(u,1-u), top=352+(e<0.03 ? Math.pow(1-e/0.03,2)*10 : 0);
      var b=top+20+72*Math.pow(Math.sin(Math.PI*u),0.8)+Math.abs(Math.sin(cx/5+p))*14*Math.sin(Math.PI*u);
      for(cy=Math.floor(top/CELL);cy<Math.floor(b/CELL);cy++) g[cy*GW+cx]= cy<91 ? DIRT : cy<93 ? CORE : cy<96 ? STONE : DIRT;
    }
    var cands=[];
    for(var x=x0+40;x<=x1-40;x+=18) cands.push({x:x, y:324});
    return {grid:g, spawns:spreadPick(cands,n)};
  }

  /* ===================== THÈMES (couleurs + décors) ===================== */
  function clamp8(v){ return v<0?0:(v>255?255:v|0); }
  var THEMES={
    shibuya:{
      outline:[6,0,2],
      water:'rgba(14,20,48,0.93)', wave:'rgba(255,60,80,0.75)',
      paint:function(m, px, py, rim, band, n){
        if(m===DIRT){
          if(rim) return [255,24+n*30,46];
          if(band) return [8,0,2];
          /* hachures noires sur un rouge sombre */
          if(((px-py+2000)%22)<6) return [34+n*10,3,8];
          return [118+n*50, 14+n*14, 30+n*16];
        }
        var v=188+n*40;
        if(rim) v=242;
        if((px%16)===0 || (py%22)===0) v-=55;
        return [v, v, v+6];
      }
    },
    prison:{
      outline:[14,14,18],
      water:'rgba(40,70,22,0.93)', wave:'rgba(170,230,80,0.8)',
      paint:function(m, px, py, rim, band, n){
        if(m===DIRT){
          if(rim) return [150,138,118];
          var speck=hash(px,py)>0.93 ? 30 : 0;
          return [72+n*30+speck, 66+n*26+speck, 60+n*22+speck];
        }
        /* briques décalées d'une rangée à l'autre */
        var row=Math.floor(py/12), bx=px+(row%2)*12;
        if((py%12)<2 || (bx%24)<2) return [46,46,54];
        var b=hash(Math.floor(bx/24), row)*28;
        if(rim) b+=26;
        return [96+b+n*12, 98+b+n*12, 112+b+n*12];
      }
    },
    docks:{
      outline:[18,10,4],
      water:'rgba(10,40,78,0.9)', wave:'rgba(255,220,170,0.85)',
      paint:function(m, px, py, rim, band, n){
        if(m===DIRT){
          if(rim) return [236,196,112+n*20];
          if(band) return [176,132,74];
          var rock=vnoise(px/14,py/14)>0.72 ? 26 : 0;
          return [92+n*26+rock, 62+n*18+rock, 40+n*12+rock];
        }
        if(m===STONE){
          var v=150+n*30;
          if(rim) v=196;
          if((px%32)===0) v-=50;
          if(((px+4)%32)<2 && ((py+2)%8)<2) v+=40;      /* rivets */
          return [v, v, v-6];
        }
        var col = m===METAL_R ? [176,38,36] : (m===METAL_B ? [36,86,160] : [214,160,28]);
        var rib = (px%7)<2 ? -34 : 0;
        var frame = (py%24)<3 || (py%24)>21 ? -50 : 0;
        var k=rib+frame+n*20+(rim?20:0);
        return [col[0]+k, col[1]+k, col[2]+k];
      }
    },
    stadium:{
      outline:[26,12,6],
      water:'rgba(16,10,14,0.94)', wave:'rgba(190,150,220,0.7)',
      paint:function(m, px, py, rim, band, n){
        if(m===LEAF){                                                      /* planches */
          var pl=px%14; if(pl<2) return [54,30,16];
          return rim ? [206,150,88] : [150+n*24,98+n*18,54+n*12];
        }
        if(m===METAL_Y){ if(rim) return [255,226,120]; return ((px+py)%16)<8 ? [226,176,38] : [30,26,24]; }
        if(m===STONE){                                                     /* marbre blanc veiné */
          var j=(py%20)<2 || ((px+Math.floor(py/20)*18)%44)<2, ve=vnoise(px/7+py/19,py/11)>0.7 ? -34 : 0, v=202+n*30+ve;
          if(rim) return [255,246,226];
          if(j) return [128,112,106];
          return [v, v-10, v-24];
        }
        /* sable ratissé */
        if(rim) return [255,220,150];
        if(band) return [226,176,104];
        var rk=((py+Math.sin(px/18)*4+400)%16)<3 ? -16 : 0;
        return [176+n*30+rk, 122+n*24+rk, 66+n*18+rk];
      }
    },
    scrap:{
      outline:[16,10,8],
      water:'rgba(24,18,30,0.95)', wave:'rgba(150,230,190,0.75)',
      paint:function(m, px, py, rim, band, n){
        if(m===METAL_R || m===METAL_B || m===METAL_Y){
          if(py<112){                                                      /* la poutre de la grue : treillis jaune et noir */
            if(rim) return [255,224,96];
            return ((px+py)%22)<11 ? [226,170,24] : [34,28,22];
          }
          var ux=px%52, uy=py%24, base= m===METAL_R ? [178,46,34] : m===METAL_B ? [44,96,128] : [198,150,44];
          if(uy<2 || ux<2 || ux>49) return [22,14,12];
          if(uy>19) return (ux>7 && ux<16) || (ux>35 && ux<44) ? [16,14,16] : [58,40,34];                    /* roues */
          if(uy>14 && ((ux>5 && ux<18) || (ux>33 && ux<46))) return [18,16,18];
          if(uy<10 && ux>12 && ux<40) return ux>24 && ux<28 ? [30,22,20] : [92+n*40,128+n*30,138+n*30];        /* vitres */
          if(uy>10 && uy<14 && (ux<7 || ux>45)) return [250,226,150];                                       /* phares */
          var ru=vnoise(px/9,py/7)>0.58 ? 1 : 0, w=rim ? 40 : n*26;
          return ru ? [132+w,70+w*0.6,34+w*0.4] : [base[0]+w, base[1]+w, base[2]+w];
        }
        if(m===STONE){ var hz=((px+py)%28)<14; if(rim) return [210,206,200]; return hz ? [86+n*20,84+n*20,88+n*20] : [66+n*18,64+n*18,70+n*18]; }
        /* ferraille : rouille, boulons, tôles */
        if(rim) return [230,142,74];
        if(band) return [168,92,48];
        var t=hash(Math.floor(px/13),Math.floor(py/9)), s2=hash(px,py)>0.965 ? 70 : 0;
        if((px%13)===0 || (py%9)===0) return [44,26,20];
        if(t>0.82) return [92+n*30+s2,98+n*30+s2,104+n*30+s2];
        return [104+t*46+n*20+s2, 56+t*22+n*12+s2, 34+t*12+n*8+s2];
      }
    },
    forge:{
      outline:[8,4,6],
      water:'rgba(255,112,14,0.92)', wave:'rgba(255,246,170,0.98)',
      paint:function(m, px, py, rim, band, n){
        var hot=Math.max(0, Math.min(1, (py-392)/110)), k;                 /* le métal en fusion éclaire tout par en dessous */
        if(m===CORE){                                                      /* acier noir riveté, veines de braise */
          k=((px+60)%30)<2 ? 1 : 0;
          if(rim) return [186,196,214];
          if(((px+15)%30)<4 && (py%8)<4) return [150,160,178];
          var em=Math.abs(vnoise(px/16,py/5)-0.5)<0.035 ? 1 : 0;
          if(em) return [255,132+n*60,30];
          return [30+n*14+k*20+hot*70, 32+n*14+k*20+hot*18, 42+n*16+k*22];
        }
        if(m===LEAF){ if((px%10)<2) return [26,20,22]; return rim ? [226,150,90] : [92+n*30+hot*50,70+n*20,62+n*14]; }
        if(m===METAL_Y){ var gl=(px+py*2)%18<4 ? 40 : 0; if(rim) return [255,240,170]; return [212+gl,158+gl,52+n*30]; }
        if(m===STONE){                                                     /* pierre de taille gothique */
          var row=Math.floor(py/14), bx=px+(row%2)*16;
          if((py%14)<2 || (bx%32)<2) return [22+hot*70,18+hot*16,26];
          var b=hash(Math.floor(bx/32),row)*22;
          if(rim) return [170,150,164];
          return [70+b+n*20+hot*96, 58+b+n*18+hot*22, 76+b+n*20-hot*24];
        }
        /* scories : croûte sombre craquelée de braise */
        if(rim) return [255,176,84];
        if(band) return [196,74,26];
        var cr=Math.abs(vnoise(px/8,py/6)-0.5)<0.05;
        if(cr) return [255,120+n*70,24];
        return [58+n*26+hot*60, 38+n*16+hot*12, 42+n*16];
      }
    },
    final:{
      outline:[10,6,30],
      water:'rgba(92,40,190,0.34)', wave:'rgba(190,150,255,0.45)',
      paint:function(m, px, py, rim, band, n){
        var u=Math.abs(px-480)/350;
        if(m===CORE) return ((px%40)<3 || (py%8)===0) ? [250,252,255] : [96+n*20,104+n*20,150+n*24];
        if(m===STONE) return ((px+py)%24)<3 ? [130,110,220] : [58+n*18,50+n*16,112+n*24];
        if(py>380){                                                        /* la quille : cristal à facettes */
          var f=hash(Math.floor((px+py*0.7)/22),Math.floor((py-px*0.4)/26)), e=((px+py*0.7)%22)<1.6 || ((py-px*0.4+900)%26)<1.6;
          if(rim) return [220,200,255];
          if(e) return [186,150,255];
          return [44+f*70+n*14, 26+f*50+n*10, 104+f*96+n*20];
        }
        if(rim) return [244,246,255];
        if(band) return Math.abs((px%96)-48)<2 ? [120,240,255] : [150,160,214];
        var gr=((px-py+800)%32)<3 ? 26 : 0;                                /* dalles lisses, liseré lumineux */
        return [104+gr+n*14-u*16, 112+gr+n*14-u*18, 172+gr+n*18-u*10];
      }
    }
  };

  THEMES.ice={
    outline:[10,30,52],
    water:'rgba(20,70,120,0.9)', wave:'rgba(220,245,255,0.9)',
    paint:function(m, px, py, rim, band, n){
      if(m===DIRT){
        if(rim) return [250,253,255];
        if(band) return [214,236,250];
        var crack=vnoise(px/11,py/11)>0.74 ? -30 : 0;
        return [176+n*40+crack, 214+n*26+crack, 240+n*12+crack];
      }
      var v=n*30;
      if(rim) v+=30;
      if(((px+py)%26)<2) v+=50;                     /* reflets */
      return [90+v, 170+v, 225+v];
    }
  };
  THEMES.volcano={
    outline:[10,4,2],
    water:'rgba(230,70,10,0.95)', wave:'rgba(255,220,60,0.95)',
    paint:function(m, px, py, rim, band, n){
      if(m===DIRT){
        if(rim) return [92+n*20,58,44];
        if(band) return [50,30,24];
        var ember=hash(px,py)>0.985 ? 120 : 0;
        return [46+n*26+ember, 34+n*18+ember*0.4, 30+n*14];
      }
      /* roche dure veinée de lave */
      var vein=Math.abs(vnoise(px/16,py/16)-0.5)<0.05;
      if(vein) return [255,120+n*60,20];
      var v=24+n*24+(rim?20:0);
      return [v+10, v, v];
    }
  };


  THEMES.moon={
    outline:[8,8,12],
    water:'rgba(70,50,140,0.9)', wave:'rgba(200,180,255,0.9)',
    paint:function(m, px, py, rim, band, n){
      if(m===DIRT){
        if(rim) return [214,214,222];
        if(band) return [150,150,160];
        var pit=vnoise(px/7,py/7)>0.76 ? -34 : 0;
        return [120+n*50+pit, 120+n*50+pit, 130+n*46+pit];
      }
      var v=46+n*30+(rim?30:0);
      if(hash(px,py)>0.97) v+=50;
      return [v, v, v+12];
    }
  };
  THEMES.desert={
    outline:[44,24,6],
    water:'rgba(40,120,150,0.88)', wave:'rgba(220,255,240,0.85)',
    paint:function(m, px, py, rim, band, n){
      if(m===DIRT){
        if(rim) return [255,226,150];
        if(band) return [230,186,104];
        var ripple=Math.sin(px/6+py/2.5+vnoise(px/40,py/40)*6)>0.75 ? -18 : 0;
        return [214+n*30+ripple, 166+n*26+ripple, 92+n*18+ripple];
      }
      /* blocs de grès */
      var row=Math.floor(py/10), bx=px+(row%2)*14;
      if((py%10)<1 || (bx%28)<1) return [120,86,44];
      var b=hash(Math.floor(bx/28), row)*24+(rim?24:0);
      return [196+b+n*10, 154+b+n*10, 96+b*0.6+n*8];
    }
  };

  THEMES.factory={
    outline:[10,8,6],
    water:'rgba(70,200,40,0.9)', wave:'rgba(220,255,120,0.95)',
    paint:function(m, px, py, rim, band, n){
      if(m===DIRT){
        /* béton fissuré et gravats */
        if(rim) return [150+n*20,144+n*20,132+n*16];
        if(band) return [96,90,82];
        var crack=Math.abs(vnoise(px/13,py/13)-0.5)<0.03 ? -40 : 0, pebble=hash(px,py)>0.95 ? 24 : 0;
        return [104+n*30+crack+pebble, 98+n*28+crack+pebble, 90+n*24+crack+pebble];
      }
      if(m===METAL_Y){
        /* passerelle rayée jaune et noir */
        if(((px+py)%16)<8) return [230+n*20,180+n*20,20];
        return [30,28,26];
      }
      /* acier riveté / brique de cheminée */
      var row=Math.floor(py/8), bx=px+(row%2)*8;
      if((py%8)<1 || (bx%16)<1) return [52,30,24];
      var b=hash(Math.floor(bx/16), row)*26+(rim?24:0);
      return [126+b+n*14, 62+b*0.6+n*10, 46+b*0.4+n*8];
    }
  };
  THEMES.jungle={
    outline:[6,16,4],
    water:'rgba(30,110,90,0.9)', wave:'rgba(170,255,210,0.85)',
    paint:function(m, px, py, rim, band, n){
      if(m===LEAF){
        /* feuillage : taches claires et sombres */
        var lf=vnoise(px/6,py/6);
        if(rim) return [110+n*40,200+n*30,60];
        if(lf>0.7) return [70+n*30,160+n*30,50];
        if(lf<0.3) return [16,70+n*20,24];
        return [34+n*24,110+n*30,36];
      }
      if(m===DIRT){
        if(rim) return [92+n*30,190+n*30,48];          /* herbe */
        if(band) return [50,110,30];
        var root=Math.abs(vnoise(px/18,py/9)-0.5)<0.035 ? 30 : 0;
        return [96+n*26+root, 62+n*18+root*0.7, 36+n*12];
      }
      /* pierre du temple, moussue */
      var row=Math.floor(py/10), bx=px+(row%2)*10;
      if((py%10)<1 || (bx%20)<1) return [40,50,36];
      var moss=vnoise(px/10,py/10)>0.62 ? 1 : 0, b=hash(Math.floor(bx/20), row)*22+(rim?20:0);
      return moss ? [70+b,120+b,56] : [128+b+n*10, 126+b+n*10, 110+b+n*8];
    }
  };
  THEMES.sky={
    outline:[40,30,70],
    water:'rgba(250,246,255,0.96)', wave:'rgba(190,180,255,0.9)',
    paint:function(m, px, py, rim, band, n){
      if(m===LEAF){
        /* nuage moelleux */
        var v=232+n*20-(vnoise(px/8,py/8)<0.35?18:0);
        return [v, v, Math.min(255,v+12)];
      }
      if(m===DIRT){
        if(rim) return [120+n*40,230,140];             /* gazon céleste */
        if(band) return [70,170,110];
        var vein=vnoise(px/12,py/12)>0.72 ? 22 : 0;
        return [150+n*30+vein, 118+n*24+vein, 150+n*26+vein];
      }
      /* cristal */
      var shine=((px*2+py)%22)<3 ? 70 : 0;
      return [110+n*30+shine, 200+n*30+shine, 255];
    }
  };

  THEMES.canyon={
    outline:[40,12,6],
    water:'rgba(40,120,150,0.9)', wave:'rgba(190,240,255,0.85)',
    paint:function(m, px, py, rim, band, n){
      if(m===LEAF){
        /* planches du pont, cordes */
        if((py%8)<1) return [70,40,20];
        if((px%18)<2) return [90,54,26];
        return [176+n*30,120+n*22,64+n*12];
      }
      if(m===DIRT){
        if(rim) return [236,170,104];
        if(band) return [200,120,70];
        /* grès rouge en couches */
        var lay=Math.sin(py/5+vnoise(px/60,py/30)*3)*14;
        return [196+n*30+lay, 96+n*20+lay*0.6, 56+n*14+lay*0.3];
      }
      /* strates et rochers : grès sombre */
      var l2=(py%6)<1 ? -24 : 0;
      return [124+n*24+l2+(rim?30:0), 64+n*16+l2+(rim?18:0), 44+n*10+l2];
    }
  };
  THEMES.cave={
    outline:[6,4,14],
    water:'rgba(30,140,170,0.88)', wave:'rgba(140,255,240,0.9)',
    paint:function(m, px, py, rim, band, n){
      if(m===DIRT){
        if(rim) return [70+n*30,220+n*30,190];          /* mousse lumineuse */
        if(band) return [40,110,110];
        var vein=Math.abs(vnoise(px/16,py/16)-0.5)<0.03 ? 40 : 0;
        return [58+n*26+vein*0.4, 48+n*20+vein, 82+n*26+vein];
      }
      /* cristal : facettes cyan et magenta */
      var mag=vnoise(px/30,py/30)>0.55, shine=((px+py*2)%18)<3 ? 70 : 0;
      return mag ? [210+shine, 90+n*40+shine, 230] : [90+n*30+shine, 210+n*30+shine, 255];
    }
  };
  THEMES.reef={
    outline:[8,20,40],
    water:'rgba(6,14,40,0.94)', wave:'rgba(90,140,255,0.8)',
    paint:function(m, px, py, rim, band, n){
      if(m===LEAF){
        /* coraux : rose, orange ou violet selon la touffe */
        var hue=Math.floor(vnoise(px/40,py/40)*3), dot=hash(px,py)>0.9 ? 40 : 0;
        if(hue===0) return [255,110+n*40+dot,140];
        if(hue===1) return [255,150+n*40+dot,60];
        return [170+n*30+dot,90,230];
      }
      if(m===DIRT){
        if(rim) return [250,236,190];
        if(band) return [214,190,140];
        var rip=Math.sin(px/7+vnoise(px/30,py/30)*5)>0.8 ? -16 : 0;
        return [226+n*24+rip, 204+n*22+rip, 150+n*18+rip];
      }
      if(m===STONE){
        var algae=vnoise(px/9,py/9)>0.66;
        if(algae) return [50+n*30,130+n*30,90];
        return [92+n*30+(rim?30:0), 104+n*30+(rim?30:0), 116+n*30];
      }
      /* acier rouillé de l'épave, rivets */
      if((px%14)<2 && (py%14)<2) return [60,30,20];
      var rust=vnoise(px/12,py/12);
      return [120+rust*70+n*20, 60+rust*30+n*12, 44+n*10];
    }
  };

  THEMES.fort={
    outline:[14,16,12],
    water:'rgba(26,58,60,0.93)', wave:'rgba(150,210,190,0.8)',
    paint:function(m, px, py, rim, band, n){
      if(m===LEAF){
        /* sacs de sable et pont-levis : toile bise, coutures */
        if((py%8)<1 || ((px+(Math.floor(py/8)%2)*8)%16)<1) return [92,74,46];
        var bag=(rim?26:0)+n*22;
        return [178+bag,152+bag,104+bag*0.8];
      }
      if(m===METAL_Y){
        /* poutres des miradors */
        var beam=(px%12)<2 || (py%12)<2 ? -30 : 0;
        return [104+n*22+beam, 84+n*16+beam, 58+n*12+beam];
      }
      if(m===DIRT){
        if(rim) return [146+n*30,160+n*30,78];                /* herbe rase, kaki */
        if(band) return [86,96,48];
        var clod=vnoise(px/12,py/12)>0.7 ? 18 : 0;
        return [82+n*26+clod, 70+n*20+clod, 48+n*14+clod*0.6];
      }
      /* pierres de taille gris-vert, boulons du Général */
      var row=Math.floor(py/12), bx=px+(row%2)*13;
      if((py%12)<1 || (bx%26)<1) return [48,54,50];
      if((bx%26)>11 && (bx%26)<15 && (py%12)>4 && (py%12)<8 && hash(Math.floor(bx/26),row)>0.8) return [196,170,84];
      var b=hash(Math.floor(bx/26), row)*24+(rim?34:0);
      return [116+b+n*12, 124+b+n*12, 112+b+n*10];
    }
  };
  THEMES.airship={
    outline:[20,8,22],
    water:'rgba(46,34,78,0.95)', wave:'rgba(190,170,240,0.85)',
    paint:function(m, px, py, rim, band, n){
      if(m===LEAF){
        /* toile des ballons : quartiers crème et turquoise */
        var seam=(px%18)<1 ? -40 : 0, lit=(rim?24:0)+n*18;
        return (Math.floor(px/18)%2) ? [232+lit,214+lit,170+lit] : [40+lit+seam*0.4,150+lit+seam,150+lit+seam];
      }
      if(m===METAL_R){
        /* tôle bordeaux rivetée */
        if((px%10)<2 && (py%10)<2) return [236,190,96];
        return [140+n*26+(rim?40:0), 34+n*12, 48+n*12];
      }
      if(m===METAL_Y){
        var g2=((px+py)%14)<2 ? 40 : 0;
        return [196+n*30+g2, 146+n*24+g2, 52+n*10];
      }
      if(m===DIRT){
        /* bordage de bois : planches, veines, clous dorés */
        if(rim) return [226+n*20,168+n*16,96];
        if(band) return [120,72,40];
        var pl=Math.floor(py/9), off=hash(pl,3)*60;
        if((py%9)<1) return [58,30,22];
        if(((px+off|0)%64)<1) return [66,36,24];
        var grain=Math.sin(py*1.7+vnoise(px/26,pl)*9)*7, tone=hash(pl,Math.floor((px+off)/64))*22;
        return [128+tone+grain+n*14, 78+tone*0.7+grain*0.7+n*10, 48+tone*0.4+grain*0.4];
      }
      /* quille : laiton sombre et rivets */
      if((px%16)<3 && (py%8)<3) return [255,220,140];
      var v=n*26+(rim?36:0);
      return [120+v, 92+v*0.9, 54+v*0.6];
    }
  };

  /* Décors de fond (peints une fois, mêmes pour tous grâce à la graine). */
  /* ---------- décors du chapitre 3 (et ce qui y bouge : voir animate) ---------- */
  function lin(c, x0, y0, x1, y1, st){ var g=c.createLinearGradient(x0,y0,x1,y1); st.forEach(function(q){ g.addColorStop(q[0],q[1]); }); return g; }
  function rad(c, x, y, r0, r1, st){ var g=c.createRadialGradient(x,y,r0,x,y,r1); st.forEach(function(q){ g.addColorStop(q[0],q[1]); }); return g; }
  function poly(c, pts){ c.beginPath(); pts.forEach(function(p,i){ if(i) c.lineTo(p[0],p[1]); else c.moveTo(p[0],p[1]); }); c.closePath(); }
  function boltShape(c, x, y, r){ c.beginPath(); for(var i=0;i<6;i++) c.lineTo(x+Math.cos(i*Math.PI/3)*r, y+Math.sin(i*Math.PI/3)*r); c.closePath(); }
  /* roue dentée : n dents, moyeu et rayons */
  function gear(c, x, y, r, n, a, fill, edge){
    c.save(); c.translate(x,y); c.rotate(a); c.fillStyle=fill; c.strokeStyle=edge; c.lineWidth=2.5; c.beginPath();
    for(var i=0;i<n;i++){ var t=i/n*Math.PI*2, w=Math.PI/n;
      c.lineTo(Math.cos(t-w*0.9)*r*0.86, Math.sin(t-w*0.9)*r*0.86); c.lineTo(Math.cos(t-w*0.45)*r, Math.sin(t-w*0.45)*r);
      c.lineTo(Math.cos(t+w*0.45)*r, Math.sin(t+w*0.45)*r); c.lineTo(Math.cos(t+w*0.9)*r*0.86, Math.sin(t+w*0.9)*r*0.86); }
    c.closePath();
    for(var k=0;k<6;k++){ var q=k*Math.PI/3+0.26; c.moveTo(Math.cos(q)*r*0.52+r*0.17, Math.sin(q)*r*0.52); c.arc(Math.cos(q)*r*0.52, Math.sin(q)*r*0.52, r*0.17, 0, Math.PI*2, true); }
    c.moveTo(r*0.13,0); c.arc(0,0,r*0.13,0,Math.PI*2,true); c.fill('evenodd'); c.stroke(); c.restore();
  }
  function bgStadium(c, R){
    var i, k, x, y;
    c.fillStyle=lin(c,0,0,0,H,[[0,'#0b0a24'],[0.45,'#2a1650'],[0.8,'#5c2450'],[1,'#2a0e20']]); c.fillRect(0,0,W,H);
    for(i=0;i<60;i++){ c.fillStyle='rgba(255,250,230,'+(0.2+R()*0.6)+')'; c.fillRect(R()*W, R()*150, 1.5, 1.5); }
    /* trois étages de gradins en arc, et la foule : des centaines de petits bots */
    var cols=['#ffd23a','#ff4a5c','#4ac8ff','#f4f0e6','#7dff8a','#ff9a3a','#c48cff'];
    [[214,'#1c1030',70],[268,'#2a163c',62],[326,'#3a1c40',62]].forEach(function(t, ti){
      function top(px){ return t[0]-Math.cos((px-W/2)/W*Math.PI)*30+26; }
      c.fillStyle=t[1]; c.beginPath(); c.moveTo(0,H); for(x=0;x<=W;x+=20) c.lineTo(x, top(x)); c.lineTo(W,H); c.closePath(); c.fill();
      c.strokeStyle='rgba(255,220,150,0.35)'; c.lineWidth=2; c.beginPath(); for(x=0;x<=W;x+=20){ if(x) c.lineTo(x, top(x)); else c.moveTo(x, top(x)); } c.stroke();
      for(k=0;k<4;k++) for(x=(k%2)*6;x<W;x+=11){
        if(R()<0.1) continue; y=top(x)+13+k*12+(R()-0.5)*3; var cw=5+R()*2, cc=cols[Math.floor(R()*cols.length)];
        c.globalAlpha=0.3+ti*0.13; c.fillStyle=cc; c.fillRect(x, y-4, cw, 5); c.fillStyle='#07040c'; c.fillRect(x+1.2, y-3, cw-2.4, 1.6);
        if(R()<0.14){ c.fillStyle=cc; c.fillRect(x+cw/2-0.6, y-11, 1.2, 6); c.fillRect(x+cw/2, y-12, 6, 4); }
        c.globalAlpha=1;
      }
    });
    /* bannières au boulon */
    for(i=0;i<8;i++){ x=70+i*117; y=236-Math.cos((x-W/2)/W*Math.PI)*30+8; if(Math.abs(x-W/2)<130) continue;
      c.fillStyle=i%2 ? 'rgba(140,24,40,0.85)' : 'rgba(30,70,150,0.85)'; poly(c,[[x-13,y],[x+13,y],[x+13,y+44],[x,y+34],[x-13,y+44]]); c.fill();
      c.fillStyle='rgba(255,215,90,0.85)'; boltShape(c,x,y+17,7); c.fill(); c.fillStyle=i%2 ? '#8c1828' : '#1e4696'; c.beginPath(); c.arc(x,y+17,3,0,7); c.fill(); }
    /* l'écran géant et le portrait du Baron */
    var ex=W/2, ey=112; c.strokeStyle='#0a0612'; c.lineWidth=5; c.beginPath(); c.moveTo(ex-120,0); c.lineTo(ex-96,ey-62); c.moveTo(ex+120,0); c.lineTo(ex+96,ey-62); c.stroke();
    c.fillStyle='#120a1c'; c.strokeStyle='#c89a3a'; c.lineWidth=4; c.fillRect(ex-128,ey-66,256,132); c.strokeRect(ex-128,ey-66,256,132);
    c.fillStyle=lin(c,0,ey-60,0,ey+60,[[0,'#5a1430'],[1,'#2a0a26']]); c.fillRect(ex-120,ey-58,240,116);
    c.fillStyle='rgba(20,8,16,0.75)'; c.fillRect(ex-52,ey-2,64,34); c.fillRect(ex-66,ey+26,92,20); c.fillRect(ex-50,ey-48,60,34); c.fillRect(ex-62,ey-18,84,8);
    c.fillStyle='#ff4a3a'; c.fillRect(ex-38,ey+8,13,7); c.fillRect(ex-14,ey+8,13,7); c.fillStyle='rgba(220,60,70,0.8)'; c.fillRect(ex-50,ey-24,60,6);
    c.fillStyle='rgba(255,215,90,0.9)'; c.font='bold 30px "Bebas Neue", Oswald, sans-serif'; c.textAlign='center'; c.fillText('FINALE',ex+72,ey+4); c.font='bold 13px Oswald, sans-serif'; c.fillText('COUPE DES TANKS',ex+72,ey+24);
    c.fillStyle='rgba(255,255,255,0.05)'; for(y=ey-58;y<ey+58;y+=4) c.fillRect(ex-120,y,240,1.6);
    /* mur de l'arène et ses portes */
    c.fillStyle='#4a2436'; c.fillRect(0,372,W,H); c.fillStyle='rgba(255,200,130,0.16)'; c.fillRect(0,372,W,5);
    for(x=24;x<W;x+=76){ c.fillStyle='rgba(16,6,14,0.75)'; c.beginPath(); c.moveTo(x,H); c.lineTo(x,412); c.arc(x+20,412,20,Math.PI,0); c.lineTo(x+40,H); c.fill(); }
  }
  function bgScrap(c, R){
    var i, k, x, y, h;
    c.fillStyle=lin(c,0,0,0,H,[[0,'#241a30'],[0.35,'#6a3a3e'],[0.62,'#c8743a'],[0.8,'#e8b060'],[1,'#6a4030']]); c.fillRect(0,0,W,H);
    c.fillStyle=rad(c,700,316,10,190,[[0,'rgba(255,240,190,0.95)'],[0.26,'rgba(255,210,130,0.65)'],[1,'rgba(255,190,100,0)']]); c.fillRect(480,100,460,430);
    /* bandes de fumée */
    for(i=0;i<9;i++){ c.fillStyle='rgba(58,32,44,'+(0.1+R()*0.12)+')'; c.beginPath(); c.ellipse(R()*W, 70+R()*200, 130+R()*160, 9+R()*16, 0, 0, 7); c.fill(); }
    /* usines au loin */
    c.fillStyle='rgba(74,40,46,0.85)'; for(x=0;x<W;){ var w=34+R()*64; h=26+R()*52; c.fillRect(x,360-h,w,h+40); if(R()<0.4) c.fillRect(x+w*0.4,360-h-46-R()*40,9,90); x+=w+R()*12; }
    /* montagnes d'épaves : des toits et des capots en silhouette */
    [['rgba(66,32,34,0.95)',350,66,30],['rgba(40,20,24,0.98)',400,58,24]].forEach(function(l, li){
      c.fillStyle=l[0]; c.beginPath(); c.moveTo(0,H); for(x=0;x<=W;x+=l[3]){ y=l[1]-Math.abs(Math.sin(x/170+li*1.7+R()*0.2))*l[2]; c.lineTo(x,y+6); c.lineTo(x+l[3]*0.25,y-6); c.lineTo(x+l[3]*0.7,y-6); c.lineTo(x+l[3]*0.86,y+5); } c.lineTo(W,H); c.fill();
      c.fillStyle='rgba(255,190,110,0.16)'; for(i=0;i<44;i++){ x=R()*W; y=l[1]-R()*30+14; c.fillRect(x,y,12+R()*9,2.4); }
    });
    /* les pieds de la grue, ses haubans et sa cabine */
    c.strokeStyle='#1a1014'; c.lineWidth=7;
    [[236,206,270],[724,690,754]].forEach(function(l){ c.beginPath(); c.moveTo(l[0],100); c.lineTo(l[1],470); c.moveTo(l[0],100); c.lineTo(l[2],470); c.stroke(); c.lineWidth=3; for(k=1;k<7;k++){ y=100+k*56; var f=k*56/370, a=l[0]+(l[1]-l[0])*f, b=l[0]+(l[2]-l[0])*f; c.beginPath(); c.moveTo(a,y); c.lineTo(b,y); c.lineTo(l[0]+(l[1]-l[0])*(f+0.15),y+56); c.stroke(); } c.lineWidth=7; });
    c.lineWidth=2; c.beginPath(); c.moveTo(480,18); c.lineTo(236,96); c.moveTo(480,18); c.lineTo(724,96); c.moveTo(480,18); c.lineTo(480,96); c.stroke(); c.fillStyle='#1a1014'; c.fillRect(472,14,16,84);
    c.fillStyle='#7a5a1a'; c.fillRect(612,112,56,36); c.strokeStyle='#1a1014'; c.lineWidth=3; c.strokeRect(612,112,56,36); c.fillStyle='rgba(255,236,170,0.75)'; c.fillRect(618,118,26,18);
    /* corbeaux */
    c.strokeStyle='#150c10'; c.lineWidth=2; for(i=0;i<7;i++){ x=90+R()*330; y=130+R()*110; c.beginPath(); c.moveTo(x-7,y-3); c.quadraticCurveTo(x-3,y-6,x,y); c.quadraticCurveTo(x+3,y-6,x+7,y-3); c.stroke(); }
  }
  /* un vitrail en ogive : résille de plomb, verres de couleur, lueur derrière */
  function lancet(c, x, y, w, h, R, hue){
    function shape(){ c.beginPath(); c.moveTo(x-w/2,y+h); c.lineTo(x-w/2,y+w*0.5); c.quadraticCurveTo(x-w*0.42,y+w*0.06,x,y-w*0.34); c.quadraticCurveTo(x+w*0.42,y+w*0.06,x+w/2,y+w*0.5); c.lineTo(x+w/2,y+h); c.closePath(); }
    c.fillStyle=rad(c,x,y+h*0.45,4,h*0.95,[[0,'rgba(255,140,60,0.3)'],[1,'rgba(255,100,40,0)']]); c.fillRect(x-h,y-h*0.5,h*2,h*2);
    c.save(); shape(); c.clip(); c.fillStyle='#1a0a14'; c.fillRect(x-w,y-w,w*2,h+w*2);
    var pal=hue; for(var yy=y-w*0.4;yy<y+h;yy+=15) for(var xx=x-w/2;xx<x+w/2;xx+=w/4){
      c.globalAlpha=0.5+R()*0.42; c.fillStyle=pal[Math.floor(R()*pal.length)]; poly(c,[[xx+w/8,yy],[xx+w/4-1,yy+7.5],[xx+w/8,yy+14],[xx+1,yy+7.5]]); c.fill();
      c.fillStyle=pal[Math.floor(R()*pal.length)]; c.globalAlpha*=0.7; poly(c,[[xx+1,yy+9],[xx+w/8,yy+16],[xx+1,yy+22]]); c.fill(); poly(c,[[xx+w/4-1,yy+9],[xx+w/8,yy+16],[xx+w/4-1,yy+22]]); c.fill(); }
    c.globalAlpha=1; c.fillStyle='#0c0408'; c.fillRect(x-1.5,y-w,3,h+w); c.fillRect(x-w/2,y+h*0.42,w,3); c.restore();
    c.strokeStyle='#0c0408'; c.lineWidth=7; shape(); c.stroke(); c.strokeStyle='rgba(180,120,110,0.4)'; c.lineWidth=1.6; shape(); c.stroke();
  }
  function bgForge(c, R){
    var i, k, x, y, a;
    c.fillStyle=lin(c,0,0,0,H,[[0,'#0c0610'],[0.4,'#200c1a'],[0.72,'#5a1c16'],[0.9,'#c04a12'],[1,'#ff9a2a']]); c.fillRect(0,0,W,H);
    /* la nef : trois plans d'arcades qui s'enfoncent */
    [[W/2,250,'#2c1018',1],[W/2,330,'#1e0a14',1.35]].forEach(function(l, li){
      c.fillStyle=l[2]; for(i=-4;i<=4;i++){ if(!i && !li) continue; x=l[0]+i*118*l[3]; c.fillRect(x-9*l[3],70,18*l[3],H); c.fillRect(x-14*l[3],206,28*l[3],9); c.fillRect(x-14*l[3],186-li*20,28*l[3],5);
        c.strokeStyle=l[2]; c.lineWidth=9*l[3]; c.beginPath(); c.moveTo(x,190); c.quadraticCurveTo(x+16*l[3],96,x+59*l[3],50); c.quadraticCurveTo(x+102*l[3],96,x+118*l[3],190); c.stroke(); }
    });
    /* vitraux des bas-côtés, puis la grande rosace : l'œil d'OXYDE */
    lancet(c,92,122,62,166,R,['#ff7a1e','#ffb020','#c41e2a','#7a1fa0','#ff4a1a']); lancet(c,868,122,62,166,R,['#ff7a1e','#ffb020','#c41e2a','#7a1fa0','#ff4a1a']);
    lancet(c,214,96,46,140,R,['#7a1fa0','#2a3ac0','#c41e2a','#ff7a1e']); lancet(c,746,96,46,140,R,['#7a1fa0','#2a3ac0','#c41e2a','#ff7a1e']);
    var ox=W/2, oy=146, r=96;
    c.fillStyle=rad(c,ox,oy,20,240,[[0,'rgba(255,150,60,0.55)'],[0.5,'rgba(255,90,30,0.2)'],[1,'rgba(255,80,20,0)']]); c.fillRect(ox-240,0,480,390);
    c.save(); c.beginPath(); c.arc(ox,oy,r,0,7); c.clip(); c.fillStyle='#180810'; c.fillRect(ox-r,oy-r,2*r,2*r);
    var pal=['#ff7a1e','#ffb020','#e0342a','#8a22b0','#ff5418','#3a3ac8'];
    for(k=0;k<3;k++) for(i=0;i<16;i++){ a=(i+(k%2)*0.5)/16*Math.PI*2; var ri=30+k*22, ro=ri+20, da=Math.PI/16*0.86;
      c.fillStyle=pal[(i*(k+1)+k)%pal.length]; c.globalAlpha=0.62+R()*0.34; c.beginPath(); c.arc(ox,oy,ro,a-da,a+da); c.arc(ox,oy,ri,a+da*0.8,a-da*0.8,true); c.closePath(); c.fill(); }
    c.globalAlpha=1; c.restore();
    c.strokeStyle='#0c0408'; c.lineWidth=10; c.beginPath(); c.arc(ox,oy,r,0,7); c.stroke(); c.lineWidth=4; c.beginPath(); c.arc(ox,oy,27,0,7); c.stroke();
    c.fillStyle='#ffe07a'; c.beginPath(); c.ellipse(ox,oy,23,13,0,0,7); c.fill(); c.fillStyle='#d02010'; c.beginPath(); c.arc(ox,oy,11,0,7); c.fill(); c.fillStyle='#14060a'; c.beginPath(); c.ellipse(ox,oy,3.6,11,0,0,7); c.fill();
    c.strokeStyle='rgba(200,130,110,0.4)'; c.lineWidth=2; c.beginPath(); c.arc(ox,oy,r+6,0,7); c.stroke();
    /* le buffet d'orgue : des cheminées de part et d'autre du trône */
    [-1,1].forEach(function(q){ for(i=0;i<7;i++){ var hh=150-Math.abs(i-3)*24+i*3; x=ox+q*(124+i*13); c.fillStyle=lin(c,x-6,0,x+6,0,[[0,'#3a1a20'],[0.4,'#8a4a40'],[1,'#1e0c12']]); c.fillRect(x-5.5,372-hh,11,hh+60); c.fillStyle='#12060a'; c.beginPath(); c.ellipse(x,372-hh,5.5,2.4,0,0,7); c.fill(); poly(c,[[x-3,400-hh*0.55],[x+3,400-hh*0.55],[x,388-hh*0.55]]); c.fill(); } });
    /* chaînes de la voûte : elles tiennent les deux dalles du terrain */
    c.lineWidth=2.4; c.strokeStyle='#0e070b'; [308,352,608,652].forEach(function(cx2){ for(y=0;y<280;y+=9){ c.beginPath(); c.ellipse(cx2,y+4,(y/9)%2 ? 1.6 : 3.4,5.4,0,0,7); c.stroke(); } });
    /* poutres de la voûte */
    c.fillStyle='#0a050a'; c.beginPath(); c.moveTo(0,0); c.lineTo(W,0); c.lineTo(W,56); c.quadraticCurveTo(820,14,700,52); c.quadraticCurveTo(590,6,480,34); c.quadraticCurveTo(370,6,260,52); c.quadraticCurveTo(140,14,0,56); c.fill();
    /* brume de chaleur */
    c.fillStyle=lin(c,0,330,0,H,[[0,'rgba(255,90,20,0)'],[1,'rgba(255,150,40,0.55)']]); c.fillRect(0,330,W,H-330);
  }
  function bgFinal(c, R){
    var i, k, x, y, a, r;
    c.fillStyle=lin(c,0,0,W,H,[[0,'#04030f'],[0.45,'#160a3a'],[0.75,'#3a1266'],[1,'#0a0420']]); c.fillRect(0,0,W,H);
    /* nébuleuse : grands voiles superposés */
    [['120,60,255',240,170,300],['255,70,170',700,250,280],['40,150,255',480,90,320],['255,150,70',560,300,150],['150,60,230',140,420,260],['60,220,240',820,110,170]].forEach(function(n2){
      for(k=0;k<5;k++){ x=n2[1]+(R()-0.5)*160; y=n2[2]+(R()-0.5)*90; r=n2[3]*(0.4+R()*0.6); c.fillStyle=rad(c,x,y,0,r,[[0,'rgba('+n2[0]+',0.17)'],[1,'rgba('+n2[0]+',0)']]); c.fillRect(x-r,y-r,2*r,2*r); } });
    for(i=0;i<330;i++){ var b=R(); c.fillStyle=b>0.93 ? 'rgba(170,220,255,0.95)' : 'rgba(255,255,255,'+(0.15+R()*0.65)+')'; r=b>0.93 ? 1.8 : 0.9; c.beginPath(); c.arc(R()*W,R()*H,r,0,7); c.fill(); }
    for(i=0;i<7;i++){ x=R()*W; y=R()*330; r=7+R()*9; c.strokeStyle='rgba(255,255,255,0.75)'; c.lineWidth=1; c.beginPath(); c.moveTo(x-r,y); c.lineTo(x+r,y); c.moveTo(x,y-r); c.lineTo(x,y+r); c.stroke(); }
    /* l'astre éclipsé derrière le plateau */
    x=W/2; y=196; r=92; c.fillStyle=rad(c,x,y,r*0.8,r*2.7,[[0,'rgba(255,214,255,0.95)'],[0.12,'rgba(255,130,210,0.55)'],[0.45,'rgba(150,70,255,0.2)'],[1,'rgba(120,60,255,0)']]); c.fillRect(x-r*3,y-r*3,r*6,r*6);
    c.strokeStyle='rgba(255,230,255,0.13)'; c.lineWidth=3; for(i=0;i<28;i++){ a=i/28*Math.PI*2+R()*0.1; k=r*(1.25+R()*1.1); c.beginPath(); c.moveTo(x+Math.cos(a)*r,y+Math.sin(a)*r); c.lineTo(x+Math.cos(a)*k,y+Math.sin(a)*k); c.stroke(); }
    c.fillStyle='#060212'; c.beginPath(); c.arc(x,y,r,0,7); c.fill();
    c.strokeStyle='rgba(255,220,255,0.95)'; c.lineWidth=2.5; c.beginPath(); c.arc(x,y,r,0,7); c.stroke();
    c.save(); c.shadowColor='#fff'; c.shadowBlur=26; c.fillStyle='#fff'; c.beginPath(); c.arc(x+r*0.72,y-r*0.7,7,0,7); c.fill(); c.restore();
  }
  /* débris des autres terrains, à la dérive dans le vide de Destination finale */
  function debris(c, k){
    c.lineJoin='round'; c.lineWidth=2; c.strokeStyle='rgba(8,4,20,0.9)';
    function rock(w, col, top){ c.fillStyle=col; poly(c,[[-w,0],[w,0],[w*0.7,w*0.5],[w*0.2,w*0.9],[-w*0.3,w*0.75],[-w*0.8,w*0.35]]); c.fill(); c.stroke(); c.fillStyle=top; c.fillRect(-w,-3,2*w,4); }
    if(k===0){ rock(24,'#5a1020','#ff2a3c'); c.fillStyle='#1c0810'; c.fillRect(-13,-44,17,42); c.strokeRect(-13,-44,17,42); c.fillRect(6,-28,12,26); c.fillStyle='#ffd23a'; for(var i=0;i<8;i++) if(i%3) c.fillRect(-10+(i%2)*8,-40+Math.floor(i/2)*10,4,5); }
    else if(k===1){ c.fillStyle='#2f6fb2'; c.fillRect(-26,-10,52,21); c.strokeRect(-26,-10,52,21); c.strokeStyle='rgba(8,4,20,0.45)'; for(i=-20;i<26;i+=8){ c.beginPath(); c.moveTo(i,-8); c.lineTo(i,9); c.stroke(); } }
    else if(k===2){ rock(20,'#6a4a2a','#4ac05a'); c.strokeStyle='#5a3a1c'; c.lineWidth=5; c.beginPath(); c.moveTo(0,0); c.quadraticCurveTo(5,-18,1,-32); c.stroke(); c.fillStyle='#2f9a4a'; for(i=0;i<5;i++){ c.save(); c.translate(1,-32); c.rotate(-2.6+i*0.55); c.beginPath(); c.ellipse(13,0,14,4,0.2,0,7); c.fill(); c.restore(); } }
    else if(k===3){ rock(25,'#3d4a4a','#7c8c86'); c.fillStyle='#5c6a68'; c.fillRect(-14,-32,28,31); c.strokeRect(-14,-32,28,31); for(i=0;i<3;i++) c.fillRect(-16+i*12,-39,8,9); c.fillStyle='#ffd87a'; c.fillRect(-3,-22,6,10); }
    else if(k===4){ c.fillStyle='#dff4ff'; poly(c,[[-24,6],[-12,-22],[2,-10],[10,-26],[24,4],[8,16],[-12,14]]); c.fill(); c.stroke(); c.fillStyle='rgba(120,190,230,0.6)'; poly(c,[[-12,-22],[2,-10],[-6,12]]); c.fill(); }
    else { rock(22,'#c08a4a','#ffdc96'); c.fillStyle='#efe6d2'; c.fillRect(-7,-34,14,33); c.strokeRect(-7,-34,14,33); c.fillRect(-12,-39,24,6); c.strokeRect(-12,-39,24,6); }
  }
  /* ce qui bouge dans le décor (derrière le terrain), redessiné à chaque image. now=0 : image fixe. */
  function animate(c, key, now, seed){
    var t=now/1000, i, k, x, y, a, f;
    if(!ANIMATED[key]) return;
    c.save();
    if(key==='stadium'){
      /* projecteurs qui balaient, flashs dans la foule */
      for(i=0;i<4;i++){ x=90+i*260; a=Math.sin(t*0.5+i*1.9)*0.42+(i<2 ? 0.2 : -0.2); c.fillStyle=lin(c,x,0,x+Math.sin(a)*430,430,[[0,'rgba(255,246,210,0.26)'],[1,'rgba(255,246,210,0)']]); poly(c,[[x-5,0],[x+5,0],[x+Math.sin(a)*430+62,430],[x+Math.sin(a)*430-62,430]]); c.fill(); }
      for(i=0;i<9;i++){ f=(t*1.3+i*0.618)%1; k=Math.floor(t*1.3+i*0.618)*7+i*31; if(f>0.12 || !now) continue; x=hash(k,3)*W; y=236+hash(k,9)*120; c.globalAlpha=1-f/0.12; c.fillStyle='#fff'; c.beginPath(); c.arc(x,y,4.5,0,7); c.fill(); c.fillRect(x-11,y-0.8,22,1.6); }
    } else if(key==='scrap'){
      /* fumées des cheminées, étincelles des chalumeaux */
      for(i=0;i<10;i++){ f=(t*0.05+i*0.1)%1; x=120+(i%3)*330+f*90; y=300-f*170; c.globalAlpha=0.2*(1-f); c.fillStyle='#4a2c34'; c.beginPath(); c.arc(x,y,12+f*46,0,7); c.fill(); }
      c.fillStyle='#fff0b0'; for(i=0;i<12;i++){ f=(t*1.6+i*0.083)%1; if(Math.floor(t*0.7+i/6)%3) continue; x=(i%2 ? 372 : 838)+(hash(i,4)-0.5)*70*f; y=372-28*f+80*f*f; c.globalAlpha=1-f; c.fillRect(x,y,2.4,2.4); }
    } else if(key==='forge'){
      /* engrenages, coulées de métal, braises, lueur des vitraux */
      gear(c,W/2-232,336,60,14,t*0.22,'#241018','#0c0508'); gear(c,W/2-152,404,40,9,-t*0.34+0.2,'#2e1420','#0c0508');
      gear(c,W/2+232,336,60,14,-t*0.22,'#241018','#0c0508'); gear(c,W/2+152,404,40,9,t*0.34+0.2,'#2e1420','#0c0508');
      [-1,1].forEach(function(q){
        var px=W/2+q*206, w=13+Math.sin(t*2.1+q)*1.6;                      /* creuset, puis la coulée */
        c.fillStyle=rad(c,px,300,6,120,[[0,'rgba(255,170,60,0.4)'],[1,'rgba(255,120,30,0)']]); c.fillRect(px-120,120,240,360);
        c.fillStyle=lin(c,px-w/2,0,px+w/2,0,[[0,'#ff7a1a'],[0.35,'#fff2a8'],[0.6,'#ffd050'],[1,'#ff5a10']]); c.fillRect(px-w/2,96,w,394);
        c.fillStyle='rgba(255,255,230,0.75)'; for(k=0;k<9;k++){ y=96+((t*250+k*47)%394); c.fillRect(px-w/2+2+hash(k,q+5)*(w-5),y,2,16); }
        c.fillStyle='#160a10'; poly(c,[[px-30,66],[px+30,66],[px+21,100],[px-21,100]]); c.fill(); c.fillStyle='#ffb040'; c.fillRect(px-26,66,52,4); c.fillStyle='#160a10'; c.fillRect(px-34,60,68,6); c.fillRect(px-2,0,4,62);
      });
      a=0.5+0.5*Math.sin(t*1.7); c.fillStyle=rad(c,W/2,146,8,120,[[0,'rgba(255,190,90,'+(0.16+0.16*a)+')'],[1,'rgba(255,120,40,0)']]); c.fillRect(W/2-120,26,240,240);
      for(i=0;i<34;i++){ f=(t*(0.07+hash(i,1)*0.09)+hash(i,2))%1; x=hash(i,3)*W+Math.sin(t*1.2+i)*16; y=486-f*430; c.globalAlpha=Math.min(1,f*8)*(1-f); c.fillStyle=i%3 ? '#ffb040' : '#fff0a0'; c.beginPath(); c.arc(x,y,1+hash(i,4)*1.8,0,7); c.fill(); }
    } else if(key==='final'){
      /* couronne de l'éclipse, poussière d'étoiles aspirée, débris des mondes */
      c.save(); c.translate(W/2,196); c.rotate(t*0.05); c.strokeStyle='rgba(255,200,255,0.2)'; c.lineWidth=2; for(i=0;i<14;i++){ a=i/14*Math.PI*2; k=128+Math.sin(t*0.9+i*2.1)*17; c.beginPath(); c.moveTo(Math.cos(a)*98,Math.sin(a)*98); c.lineTo(Math.cos(a+0.05)*k,Math.sin(a+0.05)*k); c.stroke(); } c.restore();
      for(i=0;i<44;i++){ f=(t*(0.03+hash(i,7)*0.05)+hash(i,8))%1; a=hash(i,9)*Math.PI*2+f*2.2; k=(1-f)*560+60; x=W/2+Math.cos(a)*k; y=230+Math.sin(a)*k*0.55; c.globalAlpha=Math.min(1,f*5)*(1-f); c.fillStyle=i%4 ? '#e0d0ff' : '#8fe8ff'; c.beginPath(); c.arc(x,y,1.5,0,7); c.fill(); }
      c.globalAlpha=0.8; for(i=0;i<6;i++){ x=((hash(i,21)*1.2-0.1)*W+t*(3+i*1.4)+60)%(W+160)-80; y=76+((i*83)%230)+Math.sin(t*0.4+i*1.7)*9; if(i>2) y+=190; c.save(); c.translate(x,y); c.rotate(Math.sin(t*0.16+i)*0.45+(i%2 ? 0.25 : -0.2)); c.scale(0.62+(i%3)*0.16,0.62+(i%3)*0.16); debris(c,i); c.restore(); }
    }
    c.restore();
  }
  var ANIMATED={stadium:1, scrap:1, forge:1, final:1};
  /* live : l'écran redessine lui-même ce qui bouge (animate) ; sinon on le fige dans l'image */
  function paintBackground(c, key, seed, live){
    if(!ANIMATED[key]){ paintScene(c, key, seed); return; }
    c.save(); ({stadium:bgStadium, scrap:bgScrap, forge:bgForge, final:bgFinal})[key](c, rng(seed*7+3)); c.restore();
    if(!live) animate(c, key, 0, seed);
  }
  function paintScene(c, key, seed){
    var R=rng(seed*7+3), i, k, x, y, w, h, gr;
    c.save();
    if(key==='shibuya'){
      gr=c.createLinearGradient(0,0,0,H);
      gr.addColorStop(0,'#2a0510'); gr.addColorStop(0.55,'#12040a'); gr.addColorStop(1,'#050205');
      c.fillStyle=gr; c.fillRect(0,0,W,H);
      /* lune rouge */
      c.fillStyle='rgba(255,40,60,0.18)'; c.beginPath(); c.arc(760,110,92,0,Math.PI*2); c.fill();
      c.fillStyle='#ff2a3c'; c.beginPath(); c.arc(760,110,62,0,Math.PI*2); c.fill();
      c.fillStyle='#2a0510'; c.beginPath(); c.arc(785,95,56,0,Math.PI*2); c.fill();
      /* deux rangées d'immeubles */
      [[0.45,'#1c0810',260],[0.8,'#0b0306',330]].forEach(function(layer){
        x=-10;
        while(x<W){
          w=30+R()*70; h=layer[2]*0.35+R()*layer[2]*0.6;
          c.fillStyle=layer[1]; c.fillRect(x, H-h-60, w, h+60);
          for(var wy=H-h-50; wy<H-40; wy+=14) for(var wx=x+5; wx<x+w-8; wx+=11){
            if(R()<0.22){ c.fillStyle=R()<0.7?'rgba(255,230,0,'+layer[0]*0.6+')':'rgba(255,40,70,'+layer[0]*0.6+')'; c.fillRect(wx,wy,5,7); }
          }
          x+=w+4+R()*10;
        }
      });
      c.globalAlpha=0.08; c.strokeStyle='#ff0033'; c.lineWidth=16;
      for(x=-H;x<W;x+=70){ c.beginPath(); c.moveTo(x,0); c.lineTo(x+H,H); c.stroke(); }
    } else if(key==='prison'){
      gr=c.createLinearGradient(0,0,0,H);
      gr.addColorStop(0,'#1a1d26'); gr.addColorStop(1,'#0b0c10');
      c.fillStyle=gr; c.fillRect(0,0,W,H);
      /* mur de briques lointain */
      c.globalAlpha=0.35;
      for(y=0;y<H;y+=18){
        for(x=((y/18)%2)*20-20;x<W;x+=40){
          c.fillStyle='rgb('+(40+R()*14|0)+','+(42+R()*14|0)+','+(52+R()*14|0)+')';
          c.fillRect(x+1,y+1,38,16);
        }
      }
      c.globalAlpha=1;
      /* barreaux de cellules */
      for(i=0;i<6;i++){
        var bx0=60+i*150+R()*30, by0=40+Math.floor(R()*3)*140;
        c.fillStyle='rgba(0,0,0,0.5)'; c.fillRect(bx0-6,by0-6,92,92);
        c.fillStyle='#0d0e12'; c.fillRect(bx0,by0,80,80);
        c.strokeStyle='#5d6370'; c.lineWidth=4;
        for(x=bx0+8;x<bx0+80;x+=14){ c.beginPath(); c.moveTo(x,by0); c.lineTo(x,by0+80); c.stroke(); }
        c.fillStyle='#5d6370'; c.fillRect(bx0,by0+30,80,4);
      }
      /* faisceaux de projecteurs */
      [[200,0],[720,0]].forEach(function(s){
        gr=c.createRadialGradient(s[0],s[1],10,s[0],s[1],420);
        gr.addColorStop(0,'rgba(255,240,180,0.18)'); gr.addColorStop(1,'rgba(255,240,180,0)');
        c.fillStyle=gr; c.beginPath(); c.moveTo(s[0]-10,s[1]); c.lineTo(s[0]-160,H); c.lineTo(s[0]+160,H); c.closePath(); c.fill();
      });
      /* lampes rouges d'alarme */
      for(i=0;i<5;i++){ c.fillStyle='rgba(255,0,40,0.5)'; c.beginPath(); c.arc(100+i*190,26,5,0,Math.PI*2); c.fill(); }
    } else if(key==='ice'){
      gr=c.createLinearGradient(0,0,0,H);
      gr.addColorStop(0,'#081a33'); gr.addColorStop(0.6,'#1d4f7a'); gr.addColorStop(1,'#8fc4e6');
      c.fillStyle=gr; c.fillRect(0,0,W,H);
      /* aurore boréale */
      for(i=0;i<3;i++){
        c.strokeStyle='rgba('+(80+i*40)+',255,'+(170+i*20)+',0.18)'; c.lineWidth=26-i*6;
        c.beginPath();
        for(x=0;x<=W;x+=20){ y=80+i*26+Math.sin(x/120+i+R()*0.3)*30; if(x===0) c.moveTo(x,y); else c.lineTo(x,y); }
        c.stroke();
      }
      /* étoiles */
      for(i=0;i<70;i++){ c.fillStyle='rgba(255,255,255,'+(0.3+R()*0.6)+')'; c.fillRect(R()*W, R()*220, 2, 2); }
      /* montagnes de glace au loin */
      c.fillStyle='rgba(200,230,250,0.25)';
      c.beginPath(); c.moveTo(0,H);
      for(x=0;x<=W;x+=60){ c.lineTo(x, 300+R()*80); }
      c.lineTo(W,H); c.closePath(); c.fill();
      /* flocons */
      for(i=0;i<60;i++){ c.fillStyle='rgba(255,255,255,0.7)'; c.beginPath(); c.arc(R()*W, R()*H, 1+R()*1.5, 0, Math.PI*2); c.fill(); }
    } else if(key==='volcano'){
      gr=c.createLinearGradient(0,0,0,H);
      gr.addColorStop(0,'#120404'); gr.addColorStop(0.5,'#3a0b06'); gr.addColorStop(1,'#a32a0a');
      c.fillStyle=gr; c.fillRect(0,0,W,H);
      /* panache de fumée */
      for(i=0;i<9;i++){
        c.fillStyle='rgba(40,30,30,'+(0.25+R()*0.2)+')';
        c.beginPath(); c.arc(W/2+(R()-0.5)*200+i*14, 120-i*12, 50+R()*40, 0, Math.PI*2); c.fill();
      }
      /* volcans lointains */
      c.fillStyle='rgba(20,6,4,0.8)';
      [[150,330],[820,350]].forEach(function(v){
        c.beginPath(); c.moveTo(v[0]-200,H); c.lineTo(v[0]-30,v[1]); c.lineTo(v[0]+30,v[1]); c.lineTo(v[0]+200,H); c.closePath(); c.fill();
        c.fillStyle='rgba(255,90,20,0.6)'; c.fillRect(v[0]-20, v[1]-4, 40, 5); c.fillStyle='rgba(20,6,4,0.8)';
      });
      /* braises */
      for(i=0;i<80;i++){ c.fillStyle='rgba(255,'+(120+R()*100|0)+',30,'+(0.4+R()*0.5)+')'; c.fillRect(R()*W, R()*H, 2, 2); }
    } else if(key==='moon'){
      c.fillStyle='#04040a'; c.fillRect(0,0,W,H);
      for(i=0;i<160;i++){ c.fillStyle='rgba(255,255,255,'+(0.25+R()*0.75)+')'; var ss=R()<0.1?2.5:1.3; c.fillRect(R()*W, R()*H, ss, ss); }
      /* la Terre */
      gr=c.createRadialGradient(170,120,10,190,130,70);
      gr.addColorStop(0,'#7fd0ff'); gr.addColorStop(0.7,'#1f5fa8'); gr.addColorStop(1,'#0a2a55');
      c.fillStyle=gr; c.beginPath(); c.arc(190,130,62,0,Math.PI*2); c.fill();
      c.fillStyle='rgba(80,170,90,0.85)';
      [[170,110,22,14],[210,150,18,12],[195,95,12,8]].forEach(function(e){ c.beginPath(); c.ellipse(e[0],e[1],e[2],e[3],0.4,0,Math.PI*2); c.fill(); });
      c.fillStyle='rgba(255,255,255,0.35)'; c.beginPath(); c.ellipse(205,118,26,6,-0.3,0,Math.PI*2); c.fill();
      c.fillStyle='rgba(0,0,10,0.45)'; c.beginPath(); c.arc(215,140,62,0,Math.PI*2); c.fill();
      /* reliefs lointains */
      c.fillStyle='rgba(90,90,105,0.35)';
      c.beginPath(); c.moveTo(0,H);
      for(x=0;x<=W;x+=40){ c.lineTo(x, 330+R()*50); }
      c.lineTo(W,H); c.closePath(); c.fill();
    } else if(key==='desert'){
      gr=c.createLinearGradient(0,0,0,H);
      gr.addColorStop(0,'#ff8a3d'); gr.addColorStop(0.45,'#ffc06b'); gr.addColorStop(1,'#ffe3a8');
      c.fillStyle=gr; c.fillRect(0,0,W,H);
      c.fillStyle='rgba(255,250,220,0.95)'; c.beginPath(); c.arc(760,120,58,0,Math.PI*2); c.fill();
      c.fillStyle='rgba(255,240,180,0.35)'; c.beginPath(); c.arc(760,120,96,0,Math.PI*2); c.fill();
      /* pyramides et dunes au loin */
      c.fillStyle='rgba(170,100,50,0.35)';
      [[180,300,90],[300,320,60],[640,310,70]].forEach(function(pp){ c.beginPath(); c.moveTo(pp[0]-pp[2],pp[1]+pp[2]*0.9); c.lineTo(pp[0],pp[1]); c.lineTo(pp[0]+pp[2],pp[1]+pp[2]*0.9); c.closePath(); c.fill(); });
      c.fillStyle='rgba(200,130,70,0.35)';
      c.beginPath(); c.moveTo(0,H);
      for(x=0;x<=W;x+=30){ c.lineTo(x, 360+Math.sin(x/90+R()*0.2)*24); }
      c.lineTo(W,H); c.closePath(); c.fill();
      /* vautours */
      c.strokeStyle='rgba(70,30,10,0.6)'; c.lineWidth=2;
      for(i=0;i<4;i++){ x=120+R()*700; y=60+R()*120; c.beginPath(); c.moveTo(x-10,y); c.quadraticCurveTo(x-5,y-7,x,y); c.quadraticCurveTo(x+5,y-7,x+10,y); c.stroke(); }
    } else if(key==='factory'){
      gr=c.createLinearGradient(0,0,0,H);
      gr.addColorStop(0,'#1d120c'); gr.addColorStop(0.5,'#4a2a14'); gr.addColorStop(1,'#a05a1e');
      c.fillStyle=gr; c.fillRect(0,0,W,H);
      /* bâtiments et cheminées au loin, fumée */
      c.fillStyle='rgba(20,12,8,0.38)';
      x=0; while(x<W){ w=60+R()*90; h=70+R()*90; c.fillRect(x, H-h-80, w, h+80); if(R()<0.5){ c.fillRect(x+w*0.3, H-h-80-90, 14, 90); } x+=w+10+R()*30; }
      for(i=0;i<10;i++){ c.fillStyle='rgba(60,50,44,'+(0.18+R()*0.2)+')'; c.beginPath(); c.arc(R()*W, 60+R()*160, 30+R()*50, 0, Math.PI*2); c.fill(); }
      /* engrenages géants en silhouette */
      c.strokeStyle='rgba(30,18,10,0.55)'; c.lineWidth=10;
      [[150,170,60],[820,140,80],[470,90,40]].forEach(function(gg){
        c.beginPath(); c.arc(gg[0],gg[1],gg[2],0,Math.PI*2); c.stroke();
        for(var tt=0;tt<10;tt++){ var aa=tt*Math.PI/5; c.beginPath(); c.moveTo(gg[0]+Math.cos(aa)*gg[2],gg[1]+Math.sin(aa)*gg[2]); c.lineTo(gg[0]+Math.cos(aa)*(gg[2]+14),gg[1]+Math.sin(aa)*(gg[2]+14)); c.stroke(); }
      });
      /* lampes suspendues */
      for(i=0;i<6;i++){
        x=80+i*160+R()*30; y=40+R()*40;
        c.strokeStyle='rgba(0,0,0,0.6)'; c.lineWidth=1.5; c.beginPath(); c.moveTo(x,0); c.lineTo(x,y); c.stroke();
        gr=c.createRadialGradient(x,y+4,2,x,y+4,70); gr.addColorStop(0,'rgba(255,200,90,0.45)'); gr.addColorStop(1,'rgba(255,200,90,0)');
        c.fillStyle=gr; c.beginPath(); c.arc(x,y+4,70,0,Math.PI*2); c.fill();
        c.fillStyle='#ffd27a'; c.beginPath(); c.arc(x,y+4,4,0,Math.PI*2); c.fill();
      }
    } else if(key==='jungle'){
      gr=c.createLinearGradient(0,0,0,H);
      gr.addColorStop(0,'#0e2a16'); gr.addColorStop(0.5,'#1f5a2a'); gr.addColorStop(1,'#5f9a3a');
      c.fillStyle=gr; c.fillRect(0,0,W,H);
      /* rayons de soleil */
      c.fillStyle='rgba(255,250,190,0.08)';
      for(i=0;i<5;i++){ x=100+i*190+R()*40; c.beginPath(); c.moveTo(x,0); c.lineTo(x+40,0); c.lineTo(x+180,H); c.lineTo(x+90,H); c.closePath(); c.fill(); }
      /* temple lointain */
      c.fillStyle='rgba(20,50,25,0.6)';
      for(i=0;i<5;i++){ var tw=200-i*36; c.fillRect(620-tw/2, 330-i*26, tw, 26); }
      /* rangées d'arbres en silhouette */
      [['rgba(14,48,20,0.7)',300],['rgba(8,30,12,0.85)',370]].forEach(function(l){
        c.fillStyle=l[0];
        for(x=-20;x<W+40;x+=50+R()*40){ var r=40+R()*40; c.fillRect(x-4, l[1], 8, H-l[1]); c.beginPath(); c.arc(x, l[1]-r*0.4, r, 0, Math.PI*2); c.fill(); }
      });
      /* lianes */
      c.strokeStyle='rgba(20,70,25,0.8)'; c.lineWidth=3;
      for(i=0;i<9;i++){ x=R()*W; c.beginPath(); c.moveTo(x,0); c.quadraticCurveTo(x+(R()-0.5)*60, 80, x+(R()-0.5)*30, 60+R()*120); c.stroke(); }
      /* lucioles */
      for(i=0;i<40;i++){ c.fillStyle='rgba(230,255,120,'+(0.3+R()*0.6)+')'; c.beginPath(); c.arc(R()*W, 120+R()*300, 1.5, 0, Math.PI*2); c.fill(); }
    } else if(key==='sky'){
      gr=c.createLinearGradient(0,0,0,H);
      gr.addColorStop(0,'#3d6fd8'); gr.addColorStop(0.55,'#9cc8ff'); gr.addColorStop(1,'#ffd9ec');
      c.fillStyle=gr; c.fillRect(0,0,W,H);
      c.fillStyle='rgba(255,255,230,0.9)'; c.beginPath(); c.arc(140,100,46,0,Math.PI*2); c.fill();
      c.fillStyle='rgba(255,255,200,0.25)'; c.beginPath(); c.arc(140,100,86,0,Math.PI*2); c.fill();
      /* îles lointaines */
      c.fillStyle='rgba(110,120,190,0.35)';
      [[330,200,70],[600,150,50],[820,240,80]].forEach(function(f){
        c.beginPath(); c.moveTo(f[0]-f[2],f[1]); c.lineTo(f[0]+f[2],f[1]); c.lineTo(f[0]+f[2]*0.2,f[1]+f[2]*0.8); c.lineTo(f[0]-f[2]*0.3,f[1]+f[2]*0.6); c.closePath(); c.fill();
      });
      /* nuages */
      for(i=0;i<14;i++){
        x=R()*W; y=60+R()*380; var cs=20+R()*30;
        c.fillStyle='rgba(255,255,255,'+(0.35+R()*0.35)+')';
        c.beginPath(); c.arc(x,y,cs,0,Math.PI*2); c.arc(x+cs,y+6,cs*0.8,0,Math.PI*2); c.arc(x-cs,y+8,cs*0.7,0,Math.PI*2); c.fill();
      }
      /* oiseaux */
      c.strokeStyle='rgba(40,40,90,0.55)'; c.lineWidth=2;
      for(i=0;i<5;i++){ x=200+R()*600; y=50+R()*120; c.beginPath(); c.moveTo(x-7,y); c.quadraticCurveTo(x-3,y-5,x,y); c.quadraticCurveTo(x+3,y-5,x+7,y); c.stroke(); }
    } else if(key==='canyon'){
      gr=c.createLinearGradient(0,0,0,H);
      gr.addColorStop(0,'#3a1d4f'); gr.addColorStop(0.45,'#d8604a'); gr.addColorStop(1,'#ffc27a');
      c.fillStyle=gr; c.fillRect(0,0,W,H);
      c.fillStyle='rgba(255,220,150,0.9)'; c.beginPath(); c.arc(480,250,50,0,Math.PI*2); c.fill();
      /* buttes lointaines en deux plans */
      [['rgba(120,50,60,0.55)',260],['rgba(80,30,40,0.7)',320]].forEach(function(l){
        c.fillStyle=l[0]; x=-20;
        while(x<W){
          w=50+R()*120; h=40+R()*90;
          c.beginPath(); c.moveTo(x,H); c.lineTo(x+8,l[1]-h+6); c.lineTo(x+14,l[1]-h); c.lineTo(x+w-14,l[1]-h); c.lineTo(x+w-8,l[1]-h+6); c.lineTo(x+w,H); c.closePath(); c.fill();
          x+=w+20+R()*80;
        }
      });
      /* aigles */
      c.strokeStyle='rgba(50,20,30,0.7)'; c.lineWidth=2.5;
      for(i=0;i<3;i++){ x=150+R()*660; y=60+R()*110; c.beginPath(); c.moveTo(x-12,y+2); c.quadraticCurveTo(x-6,y-8,x,y); c.quadraticCurveTo(x+6,y-8,x+12,y+2); c.stroke(); }
    } else if(key==='cave'){
      gr=c.createLinearGradient(0,0,0,H);
      gr.addColorStop(0,'#05030c'); gr.addColorStop(0.6,'#140c2a'); gr.addColorStop(1,'#0a2430');
      c.fillStyle=gr; c.fillRect(0,0,W,H);
      /* lueurs des cristaux */
      for(i=0;i<9;i++){
        x=R()*W; y=120+R()*360;
        gr=c.createRadialGradient(x,y,2,x,y,90);
        var col=R()<0.5 ? '80,230,255' : '230,90,255';
        gr.addColorStop(0,'rgba('+col+',0.28)'); gr.addColorStop(1,'rgba('+col+',0)');
        c.fillStyle=gr; c.beginPath(); c.arc(x,y,90,0,Math.PI*2); c.fill();
        c.fillStyle='rgba('+col+',0.55)';
        c.beginPath(); c.moveTo(x,y-16); c.lineTo(x+5,y); c.lineTo(x,y+6); c.lineTo(x-5,y); c.closePath(); c.fill();
      }
      /* stalactites et stalagmites lointaines */
      c.fillStyle='rgba(30,20,50,0.8)';
      for(x=0;x<W;x+=30+R()*30){ h=30+R()*110; c.beginPath(); c.moveTo(x-12,0); c.lineTo(x,h); c.lineTo(x+12,0); c.closePath(); c.fill(); }
      for(x=0;x<W;x+=40+R()*40){ h=30+R()*90; c.beginPath(); c.moveTo(x-16,H); c.lineTo(x,H-h); c.lineTo(x+16,H); c.closePath(); c.fill(); }
      /* champignons lumineux */
      for(i=0;i<8;i++){
        x=R()*W; y=330+R()*140;
        c.fillStyle='rgba(200,255,230,0.35)'; c.fillRect(x-1,y,2,10);
        c.fillStyle='rgba(120,255,200,0.6)'; c.beginPath(); c.arc(x,y,6,Math.PI,0); c.fill();
      }
    } else if(key==='reef'){
      gr=c.createLinearGradient(0,0,0,H);
      gr.addColorStop(0,'#1d8fd0'); gr.addColorStop(0.5,'#0d4f8a'); gr.addColorStop(1,'#06223f');
      c.fillStyle=gr; c.fillRect(0,0,W,H);
      /* rais de lumière */
      c.fillStyle='rgba(200,240,255,0.08)';
      for(i=0;i<6;i++){ x=60+i*170+R()*40; c.beginPath(); c.moveTo(x,0); c.lineTo(x+50,0); c.lineTo(x+150,H); c.lineTo(x+70,H); c.closePath(); c.fill(); }
      /* algues géantes */
      c.strokeStyle='rgba(20,90,60,0.55)'; c.lineWidth=6;
      for(i=0;i<12;i++){
        x=R()*W; h=120+R()*200; c.beginPath(); c.moveTo(x,H);
        for(y=0;y<h;y+=20) c.lineTo(x+Math.sin(y/30+i)*12, H-y);
        c.stroke();
      }
      /* bancs de poissons */
      c.fillStyle='rgba(10,30,60,0.55)';
      for(i=0;i<4;i++){
        var fx=100+R()*760, fy=60+R()*200;
        for(var j=0;j<7;j++){
          x=fx+(R()-0.5)*80; y=fy+(R()-0.5)*40;
          c.beginPath(); c.ellipse(x,y,7,3,0,0,Math.PI*2); c.fill();
          c.beginPath(); c.moveTo(x+6,y); c.lineTo(x+11,y-4); c.lineTo(x+11,y+4); c.closePath(); c.fill();
        }
      }
      /* bulles */
      for(i=0;i<50;i++){ c.strokeStyle='rgba(220,245,255,'+(0.3+R()*0.4)+')'; c.lineWidth=1; c.beginPath(); c.arc(R()*W, R()*H, 1.5+R()*3, 0, Math.PI*2); c.stroke(); }
    } else if(key==='fort'){
      /* aube froide sur les montagnes */
      gr=c.createLinearGradient(0,0,0,H);
      gr.addColorStop(0,'#16282f'); gr.addColorStop(0.45,'#3d6a68'); gr.addColorStop(0.72,'#b9b987'); gr.addColorStop(1,'#e6cf96');
      c.fillStyle=gr; c.fillRect(0,0,W,H);
      for(i=0;i<40;i++){ c.fillStyle='rgba(235,245,230,'+(0.15+R()*0.4)+')'; c.fillRect(R()*W, R()*150, 1.5, 1.5); }
      /* projecteurs */
      [[150,0.25],[480,-0.12],[820,-0.3]].forEach(function(p){
        var a=-Math.PI/2+p[1]+(R()-0.5)*0.25, len=620;
        gr=c.createRadialGradient(p[0],400,10,p[0],400,len); gr.addColorStop(0,'rgba(250,250,200,0.34)'); gr.addColorStop(1,'rgba(250,250,200,0)');
        c.fillStyle=gr; c.beginPath(); c.moveTo(p[0],400); c.lineTo(p[0]+Math.cos(a-0.07)*len,400+Math.sin(a-0.07)*len); c.lineTo(p[0]+Math.cos(a+0.07)*len,400+Math.sin(a+0.07)*len); c.closePath(); c.fill();
      });
      /* deux chaînes de montagnes */
      [['rgba(70,104,104,0.75)',230,90],['rgba(44,70,72,0.9)',300,70]].forEach(function(l){
        c.fillStyle=l[0]; c.beginPath(); c.moveTo(0,H);
        for(x=0;x<=W;x+=40) c.lineTo(x, l[1]+l[2]*(R()-0.35)*((x/40)%2 ? 1 : 0.35));
        c.lineTo(W,H); c.closePath(); c.fill();
      });
      /* fortifications lointaines, avec les bannières au boulon */
      c.fillStyle='rgba(26,42,44,0.92)';
      c.fillRect(0,372,W,H-372);
      for(x=0;x<W;x+=22) c.fillRect(x,364,12,10);
      for(i=0;i<4;i++){
        x=70+i*245+R()*60; h=80+R()*50; w=46; y=372-h;
        c.fillStyle='rgba(26,42,44,0.95)'; c.fillRect(x,y,w,h); c.fillRect(x-5,y,w+10,10);
        for(var bi=0;bi<4;bi++) c.fillRect(x-5+bi*16,y-8,8,9);
        c.fillStyle='rgba(255,220,120,0.55)'; c.fillRect(x+w/2-3,y+22,6,10);
        c.fillRect(x+w/2-1,y-44,2,38);
        c.fillStyle='rgba(180,40,44,0.8)'; c.beginPath(); c.moveTo(x+w/2+1,y-44); c.lineTo(x+w/2+30,y-38); c.lineTo(x+w/2+24,y-31); c.lineTo(x+w/2+30,y-24); c.lineTo(x+w/2+1,y-22); c.closePath(); c.fill();
        c.fillStyle='rgba(255,215,90,0.9)'; c.beginPath(); for(var hx=0;hx<6;hx++) c.lineTo(x+w/2+12+Math.cos(hx*Math.PI/3)*5, y-33+Math.sin(hx*Math.PI/3)*5); c.closePath(); c.fill();
      }
      /* barbelés */
      c.strokeStyle='rgba(20,32,32,0.7)'; c.lineWidth=1.5;
      for(x=0;x<W;x+=16){ c.beginPath(); c.arc(x,396,9,0,Math.PI*2); c.stroke(); }
    } else if(key==='airship'){
      /* au-dessus de l'orage, au crépuscule */
      gr=c.createLinearGradient(0,0,0,H);
      gr.addColorStop(0,'#120c2c'); gr.addColorStop(0.4,'#3a2560'); gr.addColorStop(0.68,'#8a4a7c'); gr.addColorStop(0.86,'#e08a6a'); gr.addColorStop(1,'#5a3a6e');
      c.fillStyle=gr; c.fillRect(0,0,W,H);
      for(i=0;i<70;i++){ c.fillStyle='rgba(255,240,255,'+(0.2+R()*0.6)+')'; c.fillRect(R()*W, R()*230, 1.6, 1.6); }
      /* éclairs dans les nuages lointains */
      for(i=0;i<3;i++){
        x=60+i*330+R()*180; y=340+R()*30;
        gr=c.createRadialGradient(x,y,4,x,y,120); gr.addColorStop(0,'rgba(230,220,255,0.5)'); gr.addColorStop(1,'rgba(230,220,255,0)'); c.fillStyle=gr; c.fillRect(x-120,y-120,240,240);
        c.strokeStyle='rgba(250,245,255,0.85)'; c.lineWidth=2; c.beginPath(); c.moveTo(x,y-30);
        for(k=0,h=y-30;k<6;k++){ h+=16+R()*10; c.lineTo(x+(R()-0.5)*44,h); } c.stroke();
      }
      /* mer de nuages d'orage */
      [['rgba(74,48,104,0.75)',430,34],['rgba(52,34,82,0.9)',480,40]].forEach(function(l){
        c.fillStyle=l[0]; for(x=-20;x<W+40;x+=38){ c.beginPath(); c.arc(x+R()*20,l[1]+R()*16,l[2]*(0.7+R()*0.6),0,Math.PI*2); c.fill(); } c.fillRect(0,l[1]+6,W,H);
      });
      /* l'enveloppe géante, ses quartiers et ses cordages : décor seulement, sombre pour ne pas gêner la visée */
      var ex=W/2, ey=92, rx=410, ry=104, sd=airshipSide(seed) ? 1 : -1;
      c.strokeStyle='rgba(24,12,34,0.7)'; c.lineWidth=2;
      for(i=-5;i<=5;i++){ x=ex+i*72; h=ey+ry*Math.sqrt(Math.max(0,1-Math.pow(i*72/rx,2))); c.beginPath(); c.moveTo(x,h-4); c.lineTo(ex+i*76,372); c.stroke(); }
      c.fillStyle='#3a1430';                                               /* gouvernes, côté poupe */
      c.beginPath(); c.moveTo(ex+sd*(rx-70),ey-40); c.lineTo(ex+sd*(rx+52),ey-92); c.lineTo(ex+sd*(rx+44),ey+92); c.lineTo(ex+sd*(rx-70),ey+40); c.closePath(); c.fill();
      c.save(); c.beginPath(); c.ellipse(ex,ey,rx,ry,0,0,Math.PI*2); c.clip();
      gr=c.createLinearGradient(0,ey-ry,0,ey+ry); gr.addColorStop(0,'#6a2444'); gr.addColorStop(0.5,'#4a1838'); gr.addColorStop(1,'#1e0c22');
      c.fillStyle=gr; c.fillRect(ex-rx,ey-ry,rx*2,ry*2);
      c.fillStyle='rgba(212,160,70,0.13)'; [-0.62,-0.06,0.5].forEach(function(q){ c.beginPath(); c.ellipse(ex,ey+ry*(q+0.06),rx*1.02,ry*0.12,0,0,Math.PI*2); c.fill(); });
      c.strokeStyle='rgba(16,6,20,0.5)'; c.lineWidth=2;
      for(i=1;i<6;i++){ c.beginPath(); c.ellipse(ex,ey,rx*i/6,ry,0,0,Math.PI*2); c.stroke(); }
      c.restore();
      /* le boulon du Baron et son haut-de-forme */
      c.fillStyle='rgba(222,172,84,0.42)'; c.beginPath(); for(i=0;i<6;i++) c.lineTo(ex+Math.cos(i*Math.PI/3)*40, ey+8+Math.sin(i*Math.PI/3)*40); c.closePath(); c.fill();
      c.fillStyle='#3a1430'; c.beginPath(); c.arc(ex,ey+8,17,0,Math.PI*2); c.fill();
      c.fillStyle='rgba(222,172,84,0.42)'; c.fillRect(ex-34,ey-38,68,7); c.fillRect(ex-20,ey-70,40,33);
    } else {
      gr=c.createLinearGradient(0,0,0,H);
      gr.addColorStop(0,'#2b0b3a'); gr.addColorStop(0.45,'#b02a3a'); gr.addColorStop(0.75,'#ff9a3c'); gr.addColorStop(1,'#ffd27a');
      c.fillStyle=gr; c.fillRect(0,0,W,H);
      c.fillStyle='rgba(255,236,170,0.95)'; c.beginPath(); c.arc(300,330,70,0,Math.PI*2); c.fill();
      c.fillStyle='rgba(255,180,90,0.35)'; c.beginPath(); c.arc(300,330,110,0,Math.PI*2); c.fill();
      /* bateaux et grues en silhouette */
      c.fillStyle='rgba(40,10,40,0.75)';
      for(i=0;i<3;i++){
        x=80+i*320+R()*80; y=400;
        c.fillRect(x,y-18,150,18); c.fillRect(x+20,y-40,40,22); c.fillRect(x+90,y-30,30,12);
      }
      c.strokeStyle='rgba(40,10,40,0.8)'; c.lineWidth=6;
      [[560,150],[860,190]].forEach(function(cr){
        c.beginPath(); c.moveTo(cr[0],420); c.lineTo(cr[0],cr[1]); c.lineTo(cr[0]+120,cr[1]); c.stroke();
        c.beginPath(); c.moveTo(cr[0],cr[1]+30); c.lineTo(cr[0]+60,cr[1]); c.stroke();
        c.lineWidth=2; c.beginPath(); c.moveTo(cr[0]+100,cr[1]); c.lineTo(cr[0]+100,cr[1]+90); c.stroke(); c.lineWidth=6;
      });
      /* mouettes */
      c.strokeStyle='rgba(40,10,40,0.7)'; c.lineWidth=2;
      for(i=0;i<6;i++){
        x=100+R()*760; y=60+R()*140;
        c.beginPath(); c.moveTo(x-8,y); c.quadraticCurveTo(x-4,y-6,x,y); c.quadraticCurveTo(x+4,y-6,x+8,y); c.stroke();
      }
    }
    c.restore();
  }

  /* ===================== RENDU DU TERRAIN ===================== */
  /* Peint la zone [x0,x1[ x [y0,y1[ de l'image (960x540) à partir de la grille.
     k : finesse (2 = image de 1920x1080, contours plus nets : cinématiques sur grand écran). */
  function paintTerrain(img, g, key, x0, y0, x1, y1, k){
    var th=THEMES[key]||THEMES.shibuya, d=img.data, ol=th.outline;
    k=k||1;
    x0=Math.max(0,x0|0); y0=Math.max(0,y0|0); x1=Math.min(W,Math.ceil(x1)); y1=Math.min(H,Math.ceil(y1));
    function S(px,py){
      var gx=px/CELL-0.5, gy=py/CELL-0.5;
      var i=Math.floor(gx), j=Math.floor(gy), fx=gx-i, fy=gy-j;
      var i0=i<0?0:(i>=GW?GW-1:i), i1=i+1<0?0:(i+1>=GW?GW-1:i+1);
      var a=0,b=0,c=0,e=0;
      if(j>=0 && j<GH){ a=g[j*GW+i0]?1:0; b=g[j*GW+i1]?1:0; }
      else if(j>=GH){ a=1; b=1; }
      var j1=j+1;
      if(j1>=0 && j1<GH){ c=g[j1*GW+i0]?1:0; e=g[j1*GW+i1]?1:0; }
      else if(j1>=GH){ c=1; e=1; }
      return (a*(1-fx)+b*fx)*(1-fy)+(c*(1-fx)+e*fx)*fy;
    }
    for(var qy=y0*k;qy<y1*k;qy++){
      for(var qx=x0*k;qx<x1*k;qx++){
        var px=qx/k, py=qy/k, o=(qy*W*k+qx)*4;
        if(S(px+0.5,py+0.5)<0.5){ d[o+3]=0; continue; }
        var cx=Math.floor(px/CELL), cy=Math.floor(py/CELL);
        var m=g[cy*GW+cx];
        if(!m){
          m=get(g,cx+1,cy)||get(g,cx-1,cy)||get(g,cx,cy+1)||get(g,cx,cy-1)||DIRT;
        }
        var col;
        if(S(px-1.5,py+0.5)<0.5 || S(px+2.5,py+0.5)<0.5 || S(px+0.5,py-1.5)<0.5 || S(px+0.5,py+2.5)<0.5){
          col=ol;
        } else {
          var rim=S(px+0.5,py-5)<0.5, band=!rim && S(px+0.5,py-9)<0.5;
          var ix=px|0, iy=py|0, n=vnoise(px/9,py/9)*0.7+hash(ix,iy)*0.3;
          col=th.paint(m, ix, iy, rim, band, n);
        }
        d[o]=clamp8(col[0]); d[o+1]=clamp8(col[1]); d[o+2]=clamp8(col[2]); d[o+3]=255;
      }
    }
  }

  var MAPS={
    shibuya:{name:'SHIBUYA', ico:'🌃', desc:'Collines, îlots flottants et piliers sous la lune rouge.', gen:genShibuya, waterStart:516},
    prison:{name:'LA PRISON', ico:'⛓️', desc:'Bâtiment fermé sur 3 étages : trappes, cellules et murs à faire sauter.', gen:genPrison, waterStart:516},
    docks:{name:'LES DOCKS', ico:'⚓', desc:'Îles, quais et conteneurs au coucher du soleil. Gare au plongeon !', gen:genDocks, waterStart:468},
    ice:{name:'LA BANQUISE', ico:'🧊', desc:'Icebergs à pic, piliers et arche de glace sous l’aurore boréale.', gen:genIce, waterStart:480},
    volcano:{name:'LE VOLCAN', ico:'🌋', desc:'Un cratère au centre, des plateaux… et c’est la lave qui monte.', gen:genVolcano, waterStart:500, rise:'🌋 La lave monte !'},
    moon:{name:'LA LUNE', ico:'🌙', desc:'Gravité réduite : on saute plus haut, les obus vont plus loin. Cratères et astéroïdes.', gen:genMoon, waterStart:516, grav:0.55},
    desert:{name:'LE DÉSERT', ico:'🏜️', desc:'Dunes, cactus, une grande cuvette… et une pyramide avec sa chambre secrète.', gen:genDesert, waterStart:504},
    factory:{name:'L’USINE', ico:'🏭', desc:'Passerelles d’acier, monte-charges (téléporteurs) et une cuve d’acide au centre où l’on fond.', gen:genFactory, waterStart:470, rise:'🧪 L’acide monte !'},
    jungle:{name:'LA JUNGLE', ico:'🌴', desc:'Arbres géants (on tient sur la canopée), une rivière et un temple oublié.', gen:genJungle, waterStart:470},
    sky:{name:'CITÉ CÉLESTE', ico:'☁️', desc:'Îles flottantes et ponts de nuages, rien en dessous. Le vent y souffle plus fort.', gen:genSky, waterStart:504, windMul:1.35, rise:'☁️ Les nuages montent !'},
    canyon:{name:'LE CANYON', ico:'🏞️', desc:'Deux mesas de grès rayées de roche dure, un pont de planches et un canyon profond. Corniches pour remonter.', gen:genCanyon, waterStart:494},
    cave:{name:'GROTTE DE CRISTAL', ico:'💎', desc:'Caverne fermée : plafond bas, stalactites, géode flottante et deux portails. Pas de vent.', gen:genCave, waterStart:500, indoor:true},
    reef:{name:'LE RÉCIF', ico:'🐠', desc:'Le fond de la mer : coraux, arche de roche et une épave. Sous l’eau, gravité réduite.', gen:genReef, waterStart:500, grav:0.75, windMul:0.6, rise:'🦑 Les abysses montent !'},
    fort:{name:'LA FORTERESSE', ico:'🏰', desc:'Un donjon, deux remparts, des douves à pont-levis et des tranchées. À prendre d’assaut… ou à tenir.', gen:genFort, waterStart:492},
    airship:{name:'LE DIRIGEABLE', ico:'🎈', desc:'Le vaisseau du Baron au-dessus de l’orage : proue, cale, vigie et dunette. Percer la coque, c’est la chute.', gen:genAirship, waterStart:512, windMul:1.25, rise:'⛈️ L’orage monte !'},
    /* chapitre 3 : ouvertes dans le choix de la carte quand le défi « lock » est réussi */
    stadium:{name:'LE COLISÉE', ico:'🏟️', desc:'La finale de la Coupe : podium de marbre, colonnes, et deux fosses d’huile sous des passerelles fragiles.', gen:genStadium, waterStart:488, windMul:0.6, rise:'🛢️ L’huile monte !'},
    scrap:{name:'LA CASSE', ico:'🚗', desc:'Collines de ferraille, épaves en piles, la poutre d’une grue… et la fosse de la presse au milieu.', gen:genScrap, waterStart:498, rise:'🛢️ L’huile monte !'},
    forge:{name:'HAUT FOURNEAU', ico:'⛪', desc:'La cathédrale-forge d’OXYDE, au-dessus d’un lac de métal en fusion : trône, balcons, dalles pendues. L’acier noir ne casse pas.', gen:genForge, waterStart:488, indoor:true, rise:'🔥 Le métal monte !', lock:'c6'},
    final:{name:'DESTINATION FINALE', ico:'🌌', desc:'Un plateau plat dans le vide, une éclipse, et les débris de tous les autres terrains. Aucun abri, aucune excuse.', gen:genFinal, waterStart:532, windMul:0.5, rise:'🌌 Le vide monte !', lock:'c7'}
  };

  CG.botsMaps={
    MAPS:MAPS, ORDER:['shibuya','prison','docks','ice','volcano','moon','desert','factory','jungle','sky','canyon','cave','reef','fort','airship','stadium','scrap','forge','final'],
    LEAF:LEAF, CORE:CORE,
    EMPTY:EMPTY, DIRT:DIRT, STONE:STONE,
    generate:function(key, n, seed){ var r=MAPS[key].gen(n, rng(seed)); r.cands=lastCands; return r; },
    paintBackground:paintBackground,
    animate:function(c, key, now, seed){ if(ANIMATED[key]) animate(c, key, now, seed); },
    animated:function(key){ return !!ANIMATED[key]; },
    paintTerrain:paintTerrain,
    theme:function(key){ return THEMES[key]||THEMES.shibuya; }
  };
})();
