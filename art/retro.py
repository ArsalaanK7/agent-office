"""8-Bit: a sunny little town office in line art. Dark outlines, flat pastel fills, four colours to a tile and to a person."""
from pocket import *
from crew import PHASES, badges
import random
from original import on_wall
from sky import *
from extras import SMALL, BREAK, brewer, earth, extras
from scenes import hang
INK,W,PAPER,SAND='#2c3148','#ffffff','#fff6dc','#f4dfae'; WOOD,LIGHT,DEEP='#e0a060','#f6cc8c','#b06a3c'; RED,YEL,GRN,LEAF,BLU,PINK='#e0503c','#fcd048','#48b068','#8cd880','#6cb0ec','#f49cb8'
WALL=36; FLOOR=40
FAMILY={'anthropic':('#e04a34',['#f59a4a','#fbbf7c','#c9713a','#f2c04e']),'openai':('#ffffff',['#4cc498','#8be0b8','#2f9a86','#5cc4c8']),'google':('#dcf2ff',['#4a8ce8','#86baf4','#3468c0','#58c0e0']),
'xai':(['#d4d6e6','#f4f4fa','#b4b8cc'],['#9068dc','#b898f0','#6c4cb4','#d07cd4']),'open':(['#4a5a70','#66789a','#3c4a66','#4a6c78'],['#ffffff','#c4d0e2','#9fb2cc','#f4ecd4']),'other':('#fcd048',['#9aa4b8','#c0c8d4','#6f7a94','#8cb0a0']),'desk':('#a8623c',['#38b4c4'])}
MAIN={'anthropic':'#cc5420','openai':'#1b8560','google':'#2f6ad0','xai':'#7a4ac8','open':'#44546c','other':'#667088','desk':'#157e90'}
FLOORS={'anthropic':('#ffe8d4','#ffd8b8'),'openai':('#def6e6','#c4ecd2'),'google':('#e0eefe','#c6defa'),'xai':('#eee6fc','#dccff6'),'open':('#ccd6e4','#b8c6d8'),'other':('#eef0f4','#dadee8'),'break':('#fff4d6','#f8e4b0'),'meeting':('#ffe6f0','#fcd0e2'),'dev':('#dcecf0','#c0dae2')}
STRIP={'anthropic':'#ffd2ac','openai':'#b4e8c8','google':'#b8d6f8','xai':'#d6c6f4','open':'#a4b4ca','other':'#d0d6e2','desk':'#aee4ea'}
THINGS=dict(vest='#c8ec48',vestBand=W,tools=RED,alert=YEL,alertInk=INK,ink=INK,white=W,case='#e4e8f0',glass='#34507c',line='#a8e8c0',dim='#6c84ac',yellow=YEL,alarm='#ff8a7a',lit='#7cf09c',tick='#1e8a48',cross='#d8342c',zed=INK,smoke='#b4bccc',smoke2='#8089a0',wood=WOOD,woodLight=LIGHT,sofa='#7cc4e4',sofaBack='#4c9cc8')
# one pattern per provider, soft enough to sit next to itself ten times
ROOM={'anthropic':["................","................","...#............","..#.#...........","...#............","................","................","................","................","................","................","...........#....","..........#.#...","...........#....","................","................"],
'openai':["####....","####....","####....","####....","....####","....####","....####","....####"],'google':["........",".##.....",".##.....","........","........",".....##.",".....##.","........"],'xai':["#......#",".#....#.","..#..#..","...##...","...##...","..#..#..",".#....#.","#......#"],
'open':["..#.....",".###....","..#.....","........","......#.",".....###","......#.","........"],'other':["########","#.......","#.......","#.......","#.......","#.......","#.......","#......."],
'break':["########","........","........","........","########","........","........","........"],'meeting':["........"]*3+["...##..."]*2+["........"]*3,'dev':["........",".#......","..#.....",".#......","........",".....##.","........","........"]}
def tiled(rows,back,colour):
    g=Img(len(rows[0]),len(rows),back); g.spr(0,0,rows,{'#':colour}); return g
# ---- time of day: sky from the top down, far hills, near hills, cloud, sun or moon, its halo
DAY={'dawn':(['#b8c0f0','#f0c8dc','#ffe0c0'],'#c0a8d0','#90b098','#fff0e8','#fff2a8','#ffc8a0'),'morning':(['#90d4fc','#bce8fc','#f0fae8'],'#b0dcc0','#88cc84',W,'#fff0a0','#fff8d8'),
'afternoon':(['#58b8f8','#80ccfc','#b4e4fc'],'#94d0a4','#68bc68',W,'#fff4b0','#c8f0fc'),'dusk':(['#9080cc','#f09090','#ffc478'],'#a06898','#6c6888','#ffb8a0','#fff090','#ff9858'),
'evening':(['#4c509c','#7868b4','#b888c4'],'#5c5494','#40447c','#8c80c4','#fff4c8','#e8dca8'),'night':(['#28346c','#34447c','#48588c'],'#303c70','#242c54','#4c5c94','#fff4c8','#e8d8a0'),'latenight':(['#101830','#141e3a','#1c2a48'],'#18243e','#0e1628','#1e2c4c','#dce0e8','#a8b0c0')}
def tree(g,x,base,c,k): g.disc(x,base-9,6,INK,1); g.disc(x,base-9,5,c,1); g.rect(x-3,base-12,3,1,k); g.rect(x-1,base-3,3,3,INK)
def cottage(g,x,base,wall,roof,lit,smoke=None):
    g.box(x,base-11,18,11,INK,wall)
    for j in range(8): g.rect(x-2+j,base-11-j,22-2*j,1,INK); j and g.rect(x-1+j,base-11-j,20-2*j,1,roof)
    g.box(x+3,base-8,5,5,INK,lit); g.box(x+11,base-8,4,8,INK,mix(wall,DEEP,.6)); g.rect(x+13,base-20,3,5,INK); smoke and [g.rect(x+14+j%2,base-23-j*4,2,2,smoke) for j in range(3)]
def sky(p,w=320,h=144):
    colours,far,near,puff,core,glow=DAY[p]; g=Img(w,h); r=random.Random(4); bands(g,colours,h-16,112); dark=p in('evening','night','latenight'); kind,up=BODY[p]; up=round(up*.82)
    if dark:
        for _ in range(dict(evening=16,night=60,latenight=46)[p]): g.px(r.randrange(w),r.randrange(2,100),W if r.random()<.5 else glow)
        for x,y in((48,30),(120,52),(196,24),(262,58)): p!='evening' and (g.rect(x-1,y,3,1,W),g.rect(x,y-1,1,3,W))
    if p=='latenight': milky(g,r,108,('#3a4c78','#6078a8','#a8bce0'))
    if kind=='sun':
        g.disc(17,h-up,12,INK if p in('morning','afternoon') else glow,1); g.disc(17,h-up,11,glow,1); g.disc(17,h-up,8,core,1)
    else: body(g,kind,17,h-up,9,core,glow)
    if p!='latenight':
        for x,y,k in((56,96,26),(128,112,34),(214,92,28),(280,108,24)):
            y=h-y; line=INK if not dark and p!='dusk' else puff # outlined puffs by day
            for a,b,q in((0,0,5),(k//3,-3,6),(k*2//3,-1,5),(k,1,4)): g.disc(x+a,y+b,q,line,1)
            g.rect(x-4,y+1,k+8,5,line)
            for a,b,q in((0,0,4),(k//3,-3,5),(k*2//3,-1,4),(k,1,3)): g.disc(x+a,y+b,q,puff,1)
            g.rect(x-3,y+1,k+6,4,puff)
    for col,step,hh,k,least in((far,80,32,0,10),(near,64,18,24,14)): # round hills with an outline
        for x in range(w): t=(((x+k)%step)/step-.5)*2; m=round(hh*(1-t*t)**.5)+least; g.rect(x,h-m,1,m,col); g.px(x,h-m,mix(col,INK,.62) if not dark else mix(col,W,.18)); g.px(x,h-m-1,mix(col,INK,.62)) if not dark and abs(t)>.9 else None
    lit={'dusk':YEL,'evening':YEL,'night':YEL,'dawn':'#fff0a8'}.get(p); shade={'dusk':.3,'evening':.5,'night':.62,'latenight':.8,'dawn':.12}.get(p,0); tone=DAY[p][2]
    m=lambda c: mix(c,tone,shade)
    for i,(x,wall,roof) in enumerate(((8,PAPER,RED),(74,W,BLU),(138,PAPER,GRN),(206,W,RED),(268,PAPER,'#a878d8'))):
        cottage(g,x,h,m(wall),m(roof),lit if lit and (p!='night' or i%2==0) else m('#a8dcf4') if not dark else mix(tone,INK,.4),m(W) if p in('dawn','morning','evening') else None)
    for x in(40,54,112,126,180,248,304): tree(g,x,h,m(GRN),m(LEAF))
    if p=='latenight': haze(g,5,h,'#2a3c5c',4,34,18)
    if p=='dawn': haze(g,5,h,'#ffe8dc',22,46,12)
    return g
def window(g,p):
    colours,far,near,puff,core,glow=DAY[p]; g.box(0,6,28,23,INK,W); g.box(2,8,24,18,INK); dark=p in('evening','night','latenight')
    for i,c in enumerate(colours): g.rect(3,9+i*5,22,16-i*5,c)
    kind,up=BODY[p]; y=max(12,24-up//8)
    if kind=='crescent': g.spr(18,y-2,[".aa.","aa..","aa..",".aa."],{'a':core})
    else: g.disc(20,y,3,core,1 if kind=='moon' else 0)
    if dark: [g.px(x,yy,W) for x,yy in((5,11),(9,15),(12,10),(16,12),(24,17))[:3 if p=='evening' else 5]]
    elif p in('morning','afternoon'): g.rect(5,12,6,2,W); g.rect(6,11,3,1,W)
    for x in range(22): m=4+round(3*(1-abs(((x+4)%14)/7-1))); g.rect(3+x,25-m,1,m,near); g.px(3+x,25-m,mix(near,INK,.4) if not dark else mix(near,W,.2))
    if p in('dusk','evening','night'): g.rect(6,22,2,2,PAPER)
    g.rect(13,8,2,18,INK); g.rect(0,28,28,3,INK); g.rect(1,29,26,1,W)
def board(g):
    g.box(0,7,34,20,INK,WOOD); g.box(2,9,30,16,INK,W); g.rect(5,12,10,1,INK); g.rect(5,15,7,1,INK); g.rect(5,18,9,1,INK); g.rect(5,21,6,1,INK); g.rect(18,20,3,4,RED); g.rect(22,17,3,7,BLU); g.rect(26,13,3,11,BLU); g.rect(18,24,12,1,INK)
def art(g):
    g.box(0,7,22,18,INK,LIGHT); g.box(2,9,18,14,INK,'#bce8fc'); g.disc(14,14,2,W,0)
    for j in range(6): g.rect(8-j,16+j,2+2*j,1,GRN)
    g.px(8,15,INK); g.px(9,15,INK); [(g.px(7-j,16+j,INK),g.px(10+j,16+j,INK)) for j in range(6)]
def door(g):
    g.box(0,4,22,32,INK,PAPER); g.box(2,6,18,30,INK,WOOD); g.box(5,9,12,9,INK,'#bce8fc'); g.rect(6,10,3,1,W); g.box(5,21,12,11,INK,LIGHT); g.rect(16,20,2,2,PAPER); g.px(17,22,INK)
def clock(g): g.disc(7,14,7,INK,1); g.disc(7,14,6,W,1); g.rect(7,10,1,5,INK); g.rect(7,14,3,1,INK); [g.px(x,y,RED) for x,y in((7,9),(12,14),(7,19),(2,14))]
def shelf(g):
    g.box(0,6,34,30,INK,WOOD); r=random.Random(4)
    for y in(8,17,26):
        g.rect(2,y,30,8,DEEP); x=3
        while x<29:
            bw,bh=r.choice((3,4)),r.choice((5,6,7))
            if r.random()<.86: g.rect(x-1,y+7-bh,bw+1,bh+1,INK); g.rect(x,y+8-bh,bw-1,bh,r.choice((RED,BLU,'#f09060',W,GRN,PINK)))
            x+=bw
        g.rect(x if x<32 else 31,y,0,0,INK); g.rect(1,y+8,32,1,INK)
def workshop():
    """The basement: a workshop, tools hung on a pegboard."""
    g=Img(48,FLOOR,'#e2d8cc'); h=FLOOR
    for y in range(3,h-6,4):
        for x in range(2,48,4): g.px(x,y,'#b4b8c4')
    g.box(5,6,11,5,INK,'#b4b8c4'); g.box(9,10,3,16,INK,WOOD)
    g.disc(26,11,5,INK); g.disc(26,11,4,'#b4b8c4'); g.rect(25,5,3,5,'#e2d8cc'); g.box(24,15,5,13,INK,'#b4b8c4')
    g.box(35,6,8,8,INK,WOOD); g.box(37,13,4,14,INK,'#b4b8c4')
    g.rect(0,h-4,48,1,INK); g.rect(0,h-3,48,2,'#b4b8c4'); g.rect(0,h-1,48,1,INK); return g
def props():
    d=badges(INK)
    for p,rows in ROOM.items():
        a,b=FLOORS[p]; d['room.'+p]=r=tiled(rows,a,b); g=d['level.'+p]=Img(len(rows[0]),FLOOR,a); n=g.w; g.tile(r,0,0,n,FLOOR-12)
        g.rect(0,FLOOR-12,n,8,b); g.rect(0,FLOOR-12,n,1,mix(MAIN.get(p,DEEP),W,.35)); g.rect(0,FLOOR-4,n,1,INK); g.rect(0,FLOOR-3,n,2,LIGHT); g.rect(0,FLOOR-1,n,1,INK)
        for i in range(4,n,8): g.rect(i,FLOOR-11,1,7,a)
    d['level.dev']=workshop(); d['earth']=earth('#b98a62','#9f7450')
    g=d['wallTile']=Img(8,WALL,PAPER); g.rect(3,0,2,WALL,SAND); g.rect(0,0,8,3,'#8cc8e4'); g.rect(0,3,8,1,INK); g.rect(0,WALL-5,8,1,INK); g.rect(0,WALL-4,8,3,LIGHT); g.rect(0,WALL-1,8,1,INK)
    g=d['floorTile']=Img(16,16,'#f8dca4')
    for i,y in enumerate((0,8)): g.rect(0,y+7,16,1,'#e2ba78'); g.rect(4+8*i,y,1,7,'#e2ba78')
    for p in PHASES: d['skyTile.'+p]=sky(p); d['window.'+p]=on_wall(28,lambda g: window(g,p),WALL)
    g=d['ground']=Img(32,10,'#8cd478'); g.rect(0,0,32,1,INK); g.rect(0,1,32,1,'#c0ec9c'); [(g.px(x,y,'#4ca858'),g.px(x+1,y-1,'#4ca858'),g.px(x+2,y,'#4ca858')) for x,y in((3,5),(13,8),(20,4),(27,7))]
    d['lift']=elevator(20,FLOOR,INK,PAPER,SAND,'#8cc8e4','#b8d8f0',INK,PAPER)
    g=d['roof']=Img(80,28) # a tiled edge, a chimney, a little garden and a flag
    g.rect(0,18,80,10,INK); g.rect(0,19,80,8,RED)
    for i in range(0,80,8): g.rect(i+3,19,1,4,INK); g.rect(i+7,23,1,4,INK)
    g.rect(0,23,80,1,INK); g.box(8,5,11,14,INK,PAPER); g.box(6,3,15,4,INK,RED); g.box(34,13,16,6,INK,WOOD); [g.disc(x,10,4,INK,1) or g.disc(x,10,3,GRN,1) for x in(37,42,47)]; g.px(37,9,PINK); g.px(43,10,YEL); g.px(47,8,PINK)
    g.rect(66,1,1,18,INK); g.box(66,1,11,8,INK,YEL); g.rect(68,4,6,1,W)
    for k,wd,f in(('board',34,board),('art',22,art),('door',22,door),('clock',15,clock),('shelf',34,shelf)): d[k]=on_wall(wd,f,WALL)
    g=d['plant']=Img(14,20); [g.disc(x,y,4,INK,1) for x,y in((4,8),(9,7),(7,4))]; [g.disc(x,y,3,GRN,1) for x,y in((4,8),(9,7),(7,4))]; g.px(6,3,LEAF); g.px(3,7,LEAF); g.px(9,6,LEAF); g.box(2,11,10,3,INK,'#f09060'); g.box(3,13,8,7,INK,'#f09060')
    g=d['coffee']=Img(30,26); g.box(0,13,30,13,INK,WOOD); g.rect(1,14,28,2,W); g.rect(0,16,30,1,INK); g.rect(15,17,1,8,INK); g.px(12,20,PAPER); g.px(18,20,PAPER); brewer(g,1,0,16,15,INK,RED,W,'#6b3a1c',W); g.box(18,9,5,5,INK,W); g.box(24,9,5,5,INK,W)
    g=d['game']=Img(26,26); g.box(1,17,24,9,INK,WOOD); g.box(3,1,20,14,INK,'#d4d8e4'); g.box(5,3,13,10,INK,'#4470b0'); g.rect(7,10,9,1,LEAF); g.rect(9,8,3,2,RED); g.rect(13,5,2,1,W); g.px(20,5,RED); g.px(20,8,INK); g.rect(8,15,2,2,INK); g.rect(16,15,2,2,INK); g.box(4,19,9,4,INK,W); g.rect(15,20,7,3,INK); g.px(17,21,RED); g.px(20,21,W)
    g=d['table']=Img(68,12); g.box(2,6,64,6,INK,WOOD); g.box(0,4,68,4,INK,LIGHT); [g.rect(x,4,5,1,W) for x in(10,23,40,53)]; g.box(32,0,5,5,INK,W); g.px(37,2,INK)
    g=d['front']=Img(40,14); g.box(0,2,40,4,INK,W); g.box(1,5,38,9,INK,WOOD); g.box(14,7,12,5,INK,'#38b4c4'); g.rect(17,9,6,1,W); g.rect(4,8,7,3,DEEP); g.rect(29,8,7,3,DEEP); g.box(31,0,6,3,INK,SAND)
    d.update(extras(SMALL,o=INK,wood=WOOD,top=W,dark=DEEP,case='#d4d8e4',shade='#a8b0c8',glass='#34507c',water='#8cc8f4',paper=W,bean=PINK,beanLight='#fcc8dc',beanDark='#d86c94',glow=LEAF,goods=[RED,SAND,BLU,W])); hang(d,FLOOR,lambda p: (mix(FLOORS[p][1],INK,.22),FLOORS[p][1],FLOORS[p][0]),INK,lambda p: (mix(FLOORS[p][1],LIGHT,.5),mix(FLOORS[p][1],WOOD,.5))); return d
THEME=dict(id='retro',name='8-Bit',scale=6,tileColours=4,
    css={'--bg':'#cdeafa','--panel':'#fffdf4','--panel2':'#f1efe0','--ink':INK,'--muted':'#565e78','--line':INK,'--accent':'#3f30d6','--accentInk':W,'--alert':YEL,'--alertInk':INK,'--good':'#1a7442','--bad':'#b82c2c','--awake':'#d0342c'},
    fonts=dict(head="'Press Start 2P', monospace",body="VT323, monospace",bodySize=22),provider={p:dict(main=MAIN[p],dark=STRIP[p]) for p in MAIN},fps=3,
    office=dict(wall=WALL,wallProps=['window','art','board','door','art','clock','shelf']),tower=dict(floor=FLOOR,lift=20),breakProps=BREAK,
    crew=Pocket(INK,['#ffe2c4','#fccca0','#eab080','#d09464','#b47848','#9a6040'],FAMILY,THINGS,{'#b8602c':'#c06a34','#d9b25c':'#f0c050','#a3a2ad':'#b8b8c4','#7a4a2c':'#90583a'}),props=props,phases=lights(.8))
