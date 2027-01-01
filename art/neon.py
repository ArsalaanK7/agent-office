"""Night Arcade: jackets with neon stripes, glowing cabinets, a wet street at midnight."""
from crew import *
from original import on_wall, tones
from sky import *
from extras import BIG, BREAK, brewer, earth, extras
from scenes import backed, ground, ramp, rooms
O='#07050e'; CASE,EDGE,LOW='#2a1f4a','#43326f','#1a1230'; PINK,CYAN,GOLD,LIME='#ff4fb0','#28f0e4','#ffd23f','#7dff8a'; NIGHT='#0c0818'; WALL=40; FLOOR=46
class Neon(Crew):
    O=O; PANTS,BOOTS=['#3a2f66','#4a2f4e','#24446a','#4a4a66'],'#efe9ff'; SOFA=('#2a1f4a',PINK,'#140d26','#3a2a66'); SMOKE=('#8f86b5','#574c80'); Z=CYAN
    BUBBLE=dict(fill='#f6f0ff',asks=GOLD,r='#d0104c',g='#0c7a4a')
    P={'anthropic':('#ff7d33','#a83f12','#5a3524','#f2c39b'),'openai':('#2fe8a0','#12805c','#2b2433','#c98a5e'),'google':('#4a94ff','#1f4fb8','#8a5a34','#f2c39b'),
       'xai':('#b065ff','#6a2fb4','#e6e0f5','#f2c39b'),'open':('#4f6284','#2f3c56','#4a2b2b','#a86a48'),'other':('#b9b6cc','#6d6988','#6b3f26','#c98a5e'),'desk':('#28d8f0','#137a94','#a5603a','#f2c39b')}
    def tie(s,p): return '#ffd23f'
    def outfit(s,g,L,cx,cy,kind):
        c=L.c; J=['#241a40','#40203c','#1a3450','#3a3a52'][s.PANTS.index(L.pants)] # dark jacket, bright stripe
        if kind=='boss': g.rect(cx+3,cy+9,2,6,J); g.rect(cx+3,cy+10,3,1,J); g.rect(cx+5,cy+11,1,1,'#ffffff'); g.rect(cx+3,cy+14,6,1,J); g.rect(cx+5,cy+15,5,1,c)
        elif kind=='helper': g.rect(cx+3,cy+8,1,4,J); g.rect(cx+4,cy+12,3,1,c)
        elif kind=='small': g.rect(cx+3,cy+10,2,3,J); g.rect(cx+7,cy+10,2,3,J); g.rect(cx+5,cy+12,2,1,'#ffffff')
        else: g.rect(cx+4,cy+12,2,5,J); g.rect(cx+10,cy+12,2,5,J); g.rect(cx+6,cy+15,4,1,'#ffffff')
    def chair(s,g,big):
        if big: g.box(2,41,12,3,O,PINK,1); g.rect(7,44,2,3,EDGE); g.rect(4,47,8,1,EDGE)
        else: g.box(8,42,9,3,O,PINK,1); g.rect(12,45,1,2,EDGE); g.rect(10,47,5,1,EDGE)
    def monitor(s,g,st,f,p): c={'asks':GOLD,'error':'#ff4a5e','idle':EDGE}.get(kin(st),s.lamp(p)); g.box(25,22,18,14,O,CASE,1); g.box(26,23,16,12,c,O); s.screen(g,27,24,14,10,st,f,s.lamp(p)); g.rect(31,36,6,2,EDGE)
    def desk(s,g,big,st,f,p):
        c={'asks':GOLD,'error':'#ff4a5e','idle':EDGE}.get(kin(st),s.lamp(p)); lit='#574c80' if st=='idle' else '#ffffff'
        if big:
            g.box(24,16,21,32,O,CASE,1); g.rect(26,18,17,4,c); g.rect(28,19,3,2,lit); g.rect(33,19,5,1,lit); g.rect(33,20,3,1,lit)
            g.box(26,23,17,12,O,O); s.screen(g,27,24,15,10,st,f,s.lamp(p))
            g.box(18,36,27,4,O,EDGE,1); g.rect(19,38,24,1,c); g.rect(21,33,1,3,'#cfc6ea'); g.rect(20,32,3,2,'#ff4a5e')
            for i,k in enumerate((GOLD,CYAN,PINK)): g.rect(34+i*3,37,2,1,k)
            g.rect(43,24,1,11,c); g.rect(25,41,1,6,c); g.rect(43,41,1,6,c); g.box(31,42,8,4,O,LOW); g.rect(33,43,1,2,GOLD); g.rect(36,43,1,2,GOLD)
        else:
            g.box(23,31,15,17,O,CASE,1); g.rect(25,32,11,1,c); g.box(24,33,13,9,O,O); s.screen(g,25,34,11,7,st,f,s.lamp(p)); g.box(19,42,19,3,O,EDGE,1); g.rect(20,44,17,1,c); g.rect(21,40,1,2,'#cfc6ea'); g.px(21,39,'#ff4a5e'); g.rect(24,46,13,1,LOW)
    BACK,LIVELY=PINK,False
    PLATE=dict(boss=(5,38,38,9),bossTower=(18,39,28,9),helper=(10,39,28,9),helperTower=(17,40,27,8),rest=(5,39,38,9),meet=(0,39,19,9))
    # the cabinet technician: dark overalls edged in lime, a lamp on the cap, a panel with its wires out
    VEST,HARD,TOOLS=('#1f3a2a',LIME),('#1f3a2a',LIME),(LOW,EDGE,LIME)
    def helmet(s,g,x,y,w,side,big,c,ridge):
        super().helmet(g,x,y,w,side,big,'#1f3a2a' if c==s.HARD[0] else c,LIME); a=x+w-3 if side else x+w//2-2; g.box(a,y-3,4,4,O,'#ffffff'); g.rect(x-1,y+1,w+2+side,1,LIME)
    def kit(s,g,x,y): g.box(x,y-3,11,10,O,EDGE); g.rect(x+2,y-1,7,6,LOW); [g.rect(x+3+i*2,y-1,1,3+i%2*2,k) for i,k in enumerate((PINK,LIME,CYAN))]; g.rect(x+4,y-6,1,4,GOLD); g.rect(x+6,y-5,1,3,CYAN); g.rect(x+5,y-7,3,1,GOLD)
    def furnish(s,g,big,st,f,p):
        """An old cabinet laid flat makes the desk: stick, buttons, a bent tube on the front. The screen has its back to us and glows round the edge."""
        c={'asks':GOLD,'error':'#ff4a5e','idle':EDGE}.get(kin(st),s.lamp(p)); dark=mix(c,O,.62)
        x,y,w,d,sx,sy,sw,sh=(3,33,42,3,30,18,14,15) if big else (10,36,28,2,28,26,10,10)
        g.box(x+2,y+d+2,w-4,46-y-d,O,CASE,1); g.box(x+5,y+d+4,w-10,42-y-d,dark,LOW,1); g.box(x+6,y+d+5,w-12,40-y-d,c,LOW,0); g.box(x,y,w,d+3,O,EDGE,1); g.rect(x+1,y+d+1,w-2,1,c)
        g.rect(x+5,y-3,1,5,'#cfc6ea'); g.rect(x+4,y-5,3,3,'#ff4a5e'); g.rect(x+4,y+1,3,1,O)
        if big: [g.rect(12+i*8,y+3,2,1,k) for i,k in enumerate((GOLD,CYAN,PINK))]
        g.box(sx,sy,sw,sh,O,CASE,1); g.box(sx+1,sy+1,sw-2,sh-2,c,CASE); g.rect(sx+2,sy+sh-2,sw-4,1,CASE); [g.rect(sx+4,sy+4+i*2,sw-8,1,LOW) for i in range((sh-7)//2)]
    def card(s,g,x,y,lines): g.box(x,y,9,8,O,LOW,1); [g.rect(x+2,y+2+i*2,n,1,LIME) for i,n in enumerate(lines)]
    def couch(s,g):
        half=super().couch(g); next(half); g.rect(6,24,36,1,PINK); yield
        next(half,None); g.rect(9,45,30,1,CYAN); g.rect(3,29,3,1,PINK); g.rect(42,29,3,1,PINK)
def tube(g,x,y,w,h,c):
    """A neon box outline with a soft dark halo of the same colour."""
    g.box(x-1,y-1,w+2,h+2,mix(c,O,.72),None,1); g.box(x,y,w,h,c,None,1); g.box(x+1,y+1,w-2,h-2,mix(c,O,.72))
# sky from the top down, buildings, how many windows are lit; the signs come on at dusk
DAY={'dawn':(['#6a5aa8','#b870b8','#ff94a8','#ffd09a'],'#4c3a74',.1),'morning':(['#5c8ad8','#84b0ec','#b8d0f4','#ffd8e4'],'#7a80b8',.4),'afternoon':(['#2f8ad0','#48a8e0','#74ccec','#b8f0ec'],'#5a78b0',.45),
'dusk':(['#24103f','#5c1a62','#c43a7a','#ff9a4a'],'#1c0f34',.3),'evening':(['#150b38','#2c1260','#54208a','#9a3c9c'],'#120a2a',.55),'night':([NIGHT,'#150b2a','#24103f','#3a1454'],'#0f0a20',.34),'latenight':(['#04040c','#060814','#08101e','#0c1a2c'],'#070814',.04)}
SUN={'dawn':('#fff2c8','#ffb8a0'),'morning':('#ffffff','#d4e4fc'),'afternoon':('#ffffff','#94e0f0'),'dusk':(GOLD,PINK),'evening':('#ffd8f0','#c890c8'),'night':('#ffd8f0','#d8a0d0'),'latenight':('#9aa8c0','#7888a0')}
def sky(p,w=480,h=200):
    colours,wall,share=DAY[p]; g=Img(w,h); r=random.Random(6); bands(g,colours,h-20,150); on=p in('dusk','evening','night')
    if p in('evening','night','latenight'): stars(g,r,dict(evening=50,night=130,latenight=110)[p],110,('#ffffff','#9a86d8','#5f4a9c'))
    if p=='latenight': milky(g,r,140,('#1c3a58','#3a5c88','#88a8d8'))
    kind,up=BODY[p]
    if p in('dusk','dawn'): # the striped sun
        for j in range(-20,21):
            k=round((400-j*j)**.5)
            if j<2 or j%6<4: g.rect(max(0,20-k),h-64+j,20+k+1-max(0,20-k),1,mix(SUN[p][0],SUN[p][1],(j+20)/40))
    else: body(g,kind,17,h-up,10,*SUN[p])
    c={'dawn':('#ffc0c8','#e090b8'),'morning':('#ffffff','#d8dcf8'),'afternoon':('#ffffff','#c8ecf4'),'dusk':('#e8508a','#8a2a70')}.get(p)
    if c:
        for x,y,k in((60,140,38),(170,158,30),(280,136,46),(410,150,34)): cloud(g,x,h-y,k,*c)
    if p in('dawn','morning','afternoon'): city(g,9,h,mix(wall,colours[3],.5),None,('#ffffff','#ffffff'),0,56,104)
    x=0; r=random.Random(6)
    while x<w:
        bw=min(r.randrange(14,30),w-x); bh=r.randrange(16,34) if x<40 else r.randrange(30,92); g.rect(x,h-bh,bw,bh,wall); g.rect(x,h-bh,bw,1,mix(wall,'#8a78c8',.35)); k=r.random(); q=r.choice((PINK,CYAN,LIME,GOLD))
        if p=='latenight': q=mix(q,wall,.8)
        elif not on: q=mix(q,wall,.45)
        if k<.3 and bh>40: g.rect(x+4,h+6-bh,3,18,mix(q,wall,.6)); g.rect(x+5,h+7-bh,1,16,q)
        elif k<.5 and bw>16 and bh>30: g.box(x+4,h+5-bh,10,7,q); g.rect(x+7,h+8-bh,4,1,GOLD if on else q)
        for j in range(h+2-bh+(26 if k<.5 else 3),h-2,6):
            for i in range(x+3,x+bw-3,5):
                a,b=r.random(),r.choice(('#c060d8','#40c0e0','#f0c850') if p in('dusk','evening') else ('#7a3f8a','#2f7f94','#8a7a3a') if p in('night','latenight') else (mix(wall,'#ffffff',.4),mix(wall,'#ffffff',.25),mix(wall,'#ffffff',.55)))
                if a<share: g.rect(i,j,2,2,b)
        x+=bw
    if p=='latenight': haze(g,4,h,'#0e2438',6,46)
    return g
def window(g,p):
    colours,wall,_=DAY[p]; g.rect(1,6,28,22,O)
    for i,c in enumerate(colours): g.rect(2,7+i*5,26,20-i*5,c)
    kind,up=BODY[p]; k='#f4e4c4' if p=='dusk' else SUN[p][0]; y=26-up//9
    if kind=='crescent': g.spr(18,y-2,[".xx.","xx..","xx..",".xx."],{'x':k})
    else: g.disc(20,y,4 if p in('dusk','dawn') else 3,k)
    lit={'dusk':(CYAN,PINK,'#f4e4c4'),'evening':(CYAN,PINK,'#f4e4c4'),'night':(CYAN,PINK,'#f4e4c4')}.get(p)
    for i,h in enumerate((9,13,6,11,8,5,10,5)):
        x=3+i*3; g.rect(x,27-h,3,h,wall)
        if lit and (p!='night' or i%2): g.px(x+1,29-h,lit[i%3]); h>8 and g.px(x+1,33-h,lit[(i+1)%3])
    if p in('evening','night','latenight'): g.px(5,9,'#ffffff'); g.px(11,8,'#ffffff'); g.px(24,10,'#ffffff')
    g.rect(14,7,2,20,O); tube(g,1,6,28,22,CYAN)
def art(g):
    """A neon heart sign."""
    H=["..xxx...xxx..",".x...x.x...x.","x.....x.....x","x...........x","x...........x",".x.........x.","..x.......x..","...x.....x...","....x...x....",".....x.x.....","......x......"]
    g.box(0,5,25,24,O,LOW,1)
    for dx,dy in((1,0),(-1,0),(0,1),(0,-1)): g.spr(6+dx,11+dy,H,{'x':mix(PINK,O,.6)})
    g.spr(6,11,H,{'x':PINK}); g.rect(3,8,3,1,CYAN); g.rect(19,25,3,1,CYAN); g.px(12,3,EDGE); g.rect(12,0,1,5,EDGE)
def board(g):
    """High scores: a medal colour, a name bar and a score bar per row."""
    g.box(0,5,44,26,O,LOW); tube(g,1,6,42,24,PINK); g.rect(14,9,16,2,'#f4e4c4')
    for i,(c,a,b) in enumerate((('#f4e4c4',12,14),(CYAN,9,12),(LIME,13,9),('#b065ff',8,7))): y=14+i*4; g.rect(5,y,2,2,c); g.rect(9,y,a,2,'#cfc6ea'); g.rect(38-b,y,b,2,c)
def door(g):
    g.box(1,4,30,36,O,LOW); g.box(4,8,24,32,O,CASE); g.rect(15,9,2,31,O)
    for x in(7,19): g.box(x,12,6,14,O,'#1d1240'); g.rect(x+1,13,1,10,EDGE)
    g.rect(13,26,1,6,'#e8d0a8'); g.rect(18,26,1,6,'#e8d0a8'); g.rect(1,3,30,1,CYAN); g.rect(1,4,1,36,CYAN); g.rect(30,4,1,36,CYAN); g.rect(2,5,28,1,mix(CYAN,O,.6)); g.rect(2,5,1,35,mix(CYAN,O,.6)); g.rect(29,5,1,35,mix(CYAN,O,.6))
def clock(g):
    g.disc(8,15,8,mix(LIME,O,.7)); g.disc(8,15,7,LIME); g.disc(8,15,6,O); g.rect(8,11,1,5,'#ffffff'); g.rect(8,15,4,1,'#ffffff')
    for x,y in((8,10),(13,15),(8,20),(3,15)): g.px(x,y,PINK)
def shelf(g):
    """Prizes: balls, bears and boxes."""
    g.box(0,5,44,35,O,LOW); r=random.Random(12)
    for y in(7,18,29):
        g.rect(2,y,40,9,'#120b24'); x=4
        while x<37:
            c=r.choice((PINK,CYAN,GOLD,LIME,'#ff7d33','#4a94ff')); k=r.randrange(3)
            if k==0: g.disc(x+2,y+6,2,c); g.px(x+1,y+5,'#ffffff')
            elif k==1: g.rect(x,y+3,6,6,c); g.rect(x,y+2,2,1,c); g.rect(x+4,y+2,2,1,c); g.px(x+1,y+5,O); g.px(x+4,y+5,O); x+=1
            else: g.rect(x,y+3,5,6,c); g.rect(x+2,y+3,1,6,'#ffffff'); g.rect(x,y+5,5,1,'#ffffff')
            x+=7
        g.rect(2,y+9,40,1,(CYAN,PINK,CYAN)[y//11])
    g.rect(0,39,44,1,O)
def cabinet(c,w=22,h=38):
    g=Img(w,h); g.box(0,0,w,h,O,CASE,1); g.rect(2,2,w-4,5,c); g.rect(4,4,3,1,'#ffffff'); g.rect(9,4,w-13,1,'#ffffff'); g.box(2,9,w-4,13,O,O); g.box(1,24,w-2,4,O,EDGE); g.rect(4,25,2,1,'#f4e4c4'); g.rect(9,25,2,1,CYAN); g.rect(13,25,2,1,PINK); g.rect(1,29,1,h-31,c); g.rect(w-2,29,1,h-31,c); g.box(7,31,8,4,O,LOW); return g
def back_room():
    """The basement: the arcade's back room, loose cables over dead cabinets' circuit boards."""
    g=Img(64,FLOOR,'#140f22'); h=FLOOR; cyan,pink=mix(CYAN,O,.5),mix(PINK,O,.5)
    for x in range(0,64,8): g.rect(x,0,1,h-4,'#1f1836')
    for y in range(7,h-4,8): g.rect(0,y,64,1,'#1f1836')
    for x in range(64): y=3+abs(x%32-16)//4; g.px(x,7-y+3,pink); g.px(x,10-y+4,cyan)
    for x,c in((5,cyan),(37,pink)):
        g.box(x,17,22,17,c,'#0c0818'); g.rect(x+4,21,6,5,CASE); g.rect(x+13,28,5,3,CASE); g.rect(x+10,23,8,1,c); g.rect(x+17,23,1,5,c); g.rect(x+4,30,9,1,c); g.px(x+19,19,LIME)
    g.rect(0,h-4,64,1,mix(LIME,O,.3)); g.rect(0,h-3,64,2,'#251a3c'); g.rect(0,h-1,64,1,O); return g
def props():
    d=badges('#f4ecff'); P=Neon.P
    g=d['wallTile']=Img(32,WALL,'#1c1335')
    for j in range(0,32,5):
        g.rect(0,j,32,1,'#130c26')
        for x in range(0,32,8): g.rect(x+(4 if (j//5)%2 else 0),j,1,5,'#130c26')
    g.rect(0,1,32,1,mix(PINK,O,.6)); g.rect(0,2,32,1,PINK); g.rect(0,3,32,1,mix(PINK,O,.6)); g.rect(0,32,32,8,LOW); g.rect(0,32,32,1,CYAN); g.rect(0,33,32,1,mix(CYAN,O,.65)); g.rect(0,39,32,1,O)
    g=d['floorTile']=Img(16,16,'#1a1232'); g.rect(8,0,8,8,'#221840'); g.rect(0,8,8,8,'#221840'); g.px(10,2,'#33265c'); g.px(2,10,'#33265c')
    def carpet(p,c):
        """Arcade carpet: small shapes on near black."""
        g=Img(32,32,mix(P[p][1],'#0d0919',.76) if p!='break' else '#17102c'); a,b=c
        g.spr(4,4,["x....",".x.x.","..x.x"],{'x':a}); g.spr(21,8,["xxx",".x."],{'x':b}); g.spr(10,18,[".x.","x.x",".x."],{'x':b}); g.spr(25,24,["x..","x..","xx."],{'x':a}); g.px(17,2,a); g.px(2,27,b); g.px(18,28,a); g.px(29,16,a); return g
    def strip(g,p): c=P[p][0] if p in P else {'break':CYAN,'meeting':GOLD}[p]; g.rect(0,FLOOR-3,g.w,1,c); g.rect(0,FLOOR-2,g.w,1,mix(c,g.a,.72)); g.rect(0,FLOOR-1,g.w,1,O); return 3
    def tones(p,tower):
        if p in P: return ramp(mix(P[p][1],*(('#120b24',.68) if tower else ('#0d0919',.76))),O,P[p][0],CYAN if p=='xai' else PINK)
        return ramp({'break':('#17102c','#231745'),'meeting':('#17102c','#2c1c3e')}[p][tower],O,PINK if p=='break' else '#c04a9a',CYAN if p=='break' else GOLD)
    rooms(d,'neon',tones,FLOOR,strip,lambda p,t: (mix(t['a'],O,.45),mix(t['a'],t['e'],.3)))
    d['level.dev']=back_room(); d['room.dev']=backed(d['level.dev'],4,O); d['floor.dev']=ground('slab','#0f0b1b',mix(LIME,'#0f0b1b',.75)); d['earth']=earth('#0c0818','#251a3c')
    for p in PHASES: d['skyTile.'+p]=sky(p); d['window.'+p]=on_wall(30,lambda g: window(g,p),WALL)
    g=d['ground']=Img(64,10,'#120c22'); g.rect(0,0,64,1,'#4a3a7a'); g.rect(0,1,64,1,'#241a40')
    for x,y,w,c in((4,3,9,PINK),(20,5,7,CYAN),(34,3,11,CYAN),(50,6,9,PINK),(10,8,6,GOLD),(41,8,5,PINK)): g.rect(x,y,w,1,mix(c,'#120c22',.6))
    g=d['lift']=elevator(22,FLOOR,O,LOW,PINK,CASE,EDGE,O,CYAN)
    g=d['roof']=Img(128,34); g.rect(0,29,128,5,O); g.rect(0,31,128,1,PINK); g.rect(0,30,128,1,mix(PINK,O,.6)); g.rect(0,32,128,1,mix(PINK,O,.6))
    for x in(16,48): g.rect(x,22,2,7,EDGE)
    g.box(10,3,46,20,O,LOW); tube(g,12,5,42,16,CYAN); g.spr(17,8,["...x...","...x...","..xxx..","xxxxxxx",".xxxxx.","..x.x..",".x...x."],{'x':GOLD}); g.rect(28,9,21,2,PINK); g.rect(28,13,15,2,PINK); g.spr(46,11,["x..","xx.","xxx","xx.","x.."],{'x':LIME})
    g.box(78,20,18,10,O,CASE); g.rect(80,23,14,1,EDGE); g.rect(80,26,14,1,EDGE); g.rect(112,6,1,23,EDGE); g.rect(108,11,9,1,EDGE); g.rect(110,16,5,1,EDGE); g.rect(111,4,3,3,'#ff4a5e')
    for k,w,f in(('art',25,art),('board',44,board),('door',32,door),('clock',17,clock),('shelf',44,shelf)): d[k]=on_wall(w,f,WALL)
    g=d['plant']=Img(15,22); C=["....xx....","....xx....","xx..xx..xx","xx..xx..xx","xx..xx..xx","xxxxxxxxxx",".xxxxxxxx.","....xx....","....xx....","....xx....","....xx...."]
    for dx,dy in((1,0),(-1,0),(0,1),(0,-1)): g.spr(2+dx,2+dy,C,{'x':'#1a6a3a'})
    g.spr(2,2,C,{'x':LIME}); g.spr(3,3,["....x",".....",".....","....."],{'x':'#e8ffe0'}); g.box(2,13,10,9,O,'#ff7d33',0); g.rect(3,14,8,1,'#f4e4c4')
    g=d['coffee']=Img(24,38); g.box(1,20,22,18,O,CASE); g.box(0,17,24,5,O,EDGE,1); g.rect(1,22,22,1,CYAN); g.rect(11,24,1,13,O); g.rect(4,28,5,1,PINK); g.rect(15,28,5,1,PINK)
    brewer(g,1,1,17,18,O,'#a3215e','#9ff3ee','#5a2f16',LIME); g.rect(6,2,7,1,PINK); g.box(19,13,5,5,O,'#ffffff')
    g=d['game']=cabinet(CYAN); g.spr(8,16,["...x...","..xxx..",".xxxxx.","xx.x.xx"],{'x':LIME}); g.rect(11,13,1,2,'#ffffff') # a little ship and falling rocks
    for x,y,c in((5,11,PINK),(14,12,'#f4e4c4'),(9,10,EDGE),(17,17,PINK)): g.rect(x,y,2,2,c)
    g=d['table']=Img(88,18); g.box(4,12,80,6,O,CASE); g.rect(6,15,76,1,'#b065ff') # the meeting table: an old cabinet laid flat
    g.box(0,8,88,6,O,EDGE,1); g.rect(1,12,86,1,'#b065ff'); g.box(41,1,6,8,O,'#ff4a5e'); g.rect(42,2,4,1,'#ffffff'); g.rect(45,0,1,2,CYAN)
    for x in(12,30,51,69): g.rect(x,10,7,1,'#cfc6ea')
    g=d['front']=Img(56,18); g.box(1,7,54,11,O,CASE); g.box(0,4,56,6,O,EDGE,1); g.rect(1,8,54,1,CYAN); g.box(16,11,24,7,O,O)
    for i,c in enumerate((PINK,'#b065ff',LIME,CYAN)): g.disc(20+i*5,14,1,c)
    g.rect(4,12,8,1,PINK); g.rect(44,12,8,1,PINK); g.rect(4,14,8,1,PINK); g.rect(44,14,8,1,PINK); g.rect(44,3,8,1,O); g.rect(45,0,6,3,'#e8d0a8'); g.box(4,0,9,5,O,O); g.rect(6,2,5,1,LIME)
    d.update(extras(BIG,o=O,wood=CASE,top=PINK,dark=EDGE,case=EDGE,shade=CASE,glass='#12263a',water=CYAN,paper='#ffffff',bean='#8a3fe0',beanLight='#b065ff',beanDark='#4a2a8a',glow=CYAN,goods=[PINK,'#e8d0a8',LIME,'#ff7d33']))
    for k,c in(('snackbar',PINK),('vending',CYAN),('rack',LIME),('bench',PINK)): g=d[k]; g.rect(2,g.h-2,g.w-4,1,c)
    return d
THEME=dict(id='neon',name='Night Arcade',scale=4,
    css={'--bg':NIGHT,'--panel':'#191130','--panel2':'#261a45','--ink':'#f4ecff','--muted':'#c0b2e2','--line':'#4a3a7a','--accent':'#ce94f9','--accentInk':'#14061f','--alert':GOLD,'--alertInk':'#1b1626','--good':'#7dffb0','--bad':'#ff8fa6','--awake':'#d6124e'},
    fonts=dict(head="'Press Start 2P', monospace",body="VT323, monospace",bodySize=22),provider=tones(Neon()),fps=4,
    office=dict(wall=WALL,wallProps=['window','art','board','door','art','clock','shelf']),tower=dict(floor=FLOOR,lift=22),breakProps=BREAK,crew=Neon(),props=props,phases=lights(.7))
