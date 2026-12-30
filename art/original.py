"""The approved look: front view in the office, side view in the tower."""
from crew import *
from sky import *
from extras import BIG, BREAK, cellar, earth, extras
import icons
class Original(Crew):
    def front(s,p,kind,look,st,f):
        g=Img(48,48); big=kind=='boss'; L=s.look(p,look); O,WOOD,WD,WL=s.O,s.WOOD,s.WD,s.WL; c,d=s.lamp(p),s.P[p][1]
        fl=-1-(f in(1,2)) if p=='google' and st!='idle' else 0; dip=1 if st=='idle' and f>1 else 0
        h=[(0,1),(1,1),(1,0),(1,1)][f] if st=='working' else (1,1)
        if big:
            cx,cy=14,15+fl+dip; g.rect(cx+1,cy+9,14,10,'#2c2b40'); s.person(g,L,BF,cx,cy,False,True,st=='idle','front')
            if st=='alert': u=f%2; g.rect(cx+14,cy+5-u,3,9,O); g.rect(cx+15,cy+5-u,1,8,L.c); g.box(cx+13,cy+1-u,5,5,O,L.skin)
            g.rect(4,33,40,1,O); g.rect(4,34,40,3,WL); g.rect(4,37,40,1,WD); g.rect(5,38,38,9,WOOD); g.rect(4,34,1,14,O); g.rect(43,34,1,14,O); g.rect(5,47,38,1,O); g.rect(6,40,8,5,WD); g.rect(34,40,8,5,WD); g.px(10,42,WL); g.px(38,42,WL)
            g.box(16,39,16,6,O,c); g.rect(18,41,12,1,CREAM)
            g.box(31,24,12,10,O,'#cfc8b4'); g.rect(33,26,8,1,'#a59e8c'); g.rect(33,28,8,1,'#a59e8c'); g.rect(40,31,1,1,{'asks':'#ffd23f','error':'#ff5a4d','idle':'#6b6575'}.get(kin(st),'#54e08a' if f%2 else '#2a8a50'))
            g.box(6,30,5,5,O,CREAM); g.rect(7,31,3,1,'#7a4529'); g.px(11,32,O)
            if st!='alert': g.box(16,31+h[0],4,3,O,L.skin)
            g.box(23,31+h[1],4,3,O,L.skin); g.rect(17,35,10,1,'#e9e3d0')
            if st=='working':
                for i,(a,b) in enumerate([(33,21),(37,18),(35,14)]):
                    if (i+f)%3!=2: g.rect(a,b-f%2,3 if i!=1 else 2,1,'#bff5d4')
            if st=='error': s.smoke(g,36,21,f)
            if st=='idle': s.zz(g,29,5,f)
            if st=='error': s.bubble(g,1,5,st,f)
            elif st in s.SAYS: s.bubble(g,31 if st=='alert' else 30,4,st,f)
        else:
            cx,cy=18,22+fl+dip; s.person(g,L,SF,cx,cy,False,False,st=='idle','small')
            if st=='alert': u=f%2; g.rect(cx+10,cy+4-u,3,8,O); g.rect(cx+11,cy+4-u,1,7,L.c); g.box(cx+9,cy+1-u,5,4,O,L.skin)
            g.rect(10,36,28,1,O); g.rect(10,37,28,2,WL); g.rect(10,39,28,1,WD); g.rect(11,40,26,7,WOOD); g.rect(10,37,1,11,O); g.rect(37,37,1,11,O); g.rect(11,47,26,1,O); g.rect(13,42,22,3,WD)
            g.box(18,30,12,7,O,d); g.rect(23,33,2,1,CREAM if f%2 or st!='working' else c)
            g.box(15,33+h[0],3,3,O,L.skin); g.box(30,33+h[1],3,3,O,L.skin)
            if st=='working':
                for i,(a,b) in enumerate([(31,28),(34,25)]):
                    if (i+f)%3!=2: g.rect(a,b-f%2,3-i,1,'#bff5d4')
            if st=='error': s.smoke(g,13,27,f)
            if st=='idle': s.zz(g,29,12,f)
            if st in s.SAYS: s.bubble(g,28,11,st,f)
        return g
def plant():
    """A leafy plant in a terracotta pot. Each leaf is outlined on its own, so the ones in front stay readable."""
    g=Img(22,30); m={'d':'#2c7350','g':'#3f9b5a','l':'#6fcf7f'}
    up=['..l..','.llg.','llgdd','llgdd','lggdd','.lgd.','..g..']
    side=['lll....','llllg..','.ggggg.','..dddgg','....dd.']
    def leaf(rows,x,y,flip=False):
        a=Img(len(rows[0])+2,len(rows)+2); a.spr(1,1,rows,m); a=a.outlined(O); g.blit(a.flip() if flip else a,x-1,y-1)
    def stem(*at):
        for x,y in at: g.px(x,y,'#2c7350'); g.px(x+1,y,O)
    stem(*[(10,y) for y in range(7,22)],(9,13),(8,12),(7,11),(12,14),(13,13),(14,12),(9,18),(8,17),(12,19),(13,18))
    leaf(up,8,1)
    leaf(side,1,7); leaf(side,14,8,True)
    leaf(side,2,14); leaf(side,13,15,True)
    g.box(5,21,12,4,O,'#c9643c'); g.rect(6,22,10,1,'#e08a5c')
    g.box(6,24,10,6,O,'#c9643c'); g.rect(7,25,1,4,'#e08a5c'); g.rect(14,25,1,4,'#a44c32'); return g
O=Crew.O; WALL=38; FLOOR=48
def on_wall(w,draw,h=WALL):
    """Wall props are as tall as the wall, so they line up whichever edge the page aligns them to."""
    g=Img(w,h); draw(g); return g
# top of the sky first; then buildings, their edge, lit windows, how many are lit
DAY={'dawn':(['#7d86c8','#b79ad0','#f0a8a8','#ffd0a0'],'#6a6296',None,('#ffe08a','#8a80b0'),.12),
'morning':(['#7cc0ea','#9ad2f0','#c4e6f2','#f8ecc8'],'#7fa3c0',None,('#a9c6da','#94b4cc'),.5),
'afternoon':(['#4f9fe0','#66b0ea','#86c4f0','#b8e0f4'],'#6f94b4',None,('#a4c8e0','#86a9c6'),.55),
'dusk':(['#5a4a8c','#a85a8a','#ee7a5a','#ffb84e'],'#43315c',None,('#ffd070','#c8763c'),.3),
'evening':(['#262a5e','#3a3a7a','#5c4a8c','#86609a'],'#20204a',None,('#ffd87a','#e0a850'),.62),
'night':(['#14162e','#191c3a','#1e2145','#222650'],'#1b1e40',None,('#8f8548','#e8cc6a'),.4),
'latenight':(['#080a1a','#0a0e22','#0d142c','#122036'],'#0c1024',None,('#5d5a3c','#3a3a34'),.05)}
SUN={'dawn':('#fff0b8','#ffc890'),'morning':('#fff6c8','#d8ecd8'),'afternoon':('#fffbe0','#a0d8f4'),'dusk':('#fff0a0','#ff9a4a'),'evening':('#f4e9c1','#d9caa0'),'night':('#f4e9c1','#d9caa0'),'latenight':('#c8c4b0','#a8a490')}
def sky(p,w=480,h=236):
    colours,wall,edge,lit,share=DAY[p]; g=Img(w,h); r=random.Random(7); bands(g,colours,h-20,170)
    if p in('evening','night','latenight'): stars(g,r,dict(evening=50,night=170,latenight=120)[p],170 if p!='evening' else 100,('#ffffff','#8c90c0','#5c6096'))
    if p=='latenight': milky(g,r,190,('#3a4670','#55649a','#8c98c8'))
    if p=='dawn': stars(g,r,24,70,('#c8c4ee',))
    kind,up=BODY[p]; body(g,kind,17,h-up,11,*SUN[p])
    c={'dawn':('#ffd8c8','#e8a8b8'),'morning':('#ffffff','#d4e8f0'),'afternoon':('#ffffff','#cfe6f6'),'dusk':('#ff9a78','#c05a7a'),'evening':('#4c4688','#3c3a78')}.get(p)
    if c:
        for x,y,k in ((52,130,40),(118,165,30),(190,112,48),(262,150,34),(330,120,44),(420,160,36)) if p!='afternoon' else ((60,150,28),(230,170,36),(390,140,30)): cloud(g,x,h-y,k,*c)
    if p in('dawn','latenight'): city(g,5,h,mix(wall,colours[3],.45),None,lit,0,56,104)
    city(g,7,h,wall,edge,lit,share,40,96)
    if p=='latenight': haze(g,4,h,'#1c2c48',6,52,40)
    if p=='dawn': haze(g,4,h,'#f0b8bc',8,44)
    return g
def view(g,p,x,y,w,h):
    """The same sky, small, behind a window: x, y, w, h is the glass."""
    colours,wall,_,lit,share=DAY[p]
    for i,c in enumerate(colours): g.rect(x,y+h*i//4,w,h-h*i//4,c)
    kind,up=BODY[p]; top=max(y+3,y+h-3-up*h//150); core,glow=SUN[p]; r=random.Random(3)
    if p in('evening','night','latenight'):
        for _ in range(4 if p=='evening' else 9): g.px(x+r.randrange(w),y+r.randrange(h//2+1),'#ffffff')
    a=x+w*3//4; g.disc(a,top,3 if kind=='sun' else 2,core)
    if kind=='crescent': g.disc(a+1,top-1,1,colours[1])
    if p in('morning','afternoon'): g.rect(x+2,y+4,6,2,'#ffffff'); g.rect(x+4,y+3,3,1,'#ffffff')
    for i,b in enumerate((4,7,3,8,5,6,4)):
        if x+i*4<x+w: g.rect(x+i*4,y+h-b,min(4,x+w-x-i*4),b,mix(wall,'#ffffff',.08) if i%2 else wall)
        if p in('dusk','evening','night') and b>4 and i*4+2<w: g.px(x+i*4+1,y+h-b+2,lit[0] if p!='night' else lit[1]); g.px(x+i*4+(2 if i%2 else 1),y+h-b+4,lit[0] if p!='night' else lit[1])
def window(g,p):
    g.box(0,5,30,20,O); view(g,p,1,6,28,18)
    if p=='morning': # the approved one
        g.rect(1,6,28,18,'#f7b267'); g.rect(1,6,28,6,'#6fb7d6'); g.rect(1,12,28,4,'#a9d6d8'); g.rect(1,16,28,3,'#f6d79a')
        for i,h in enumerate((4,7,3,8,5,6,4)): g.rect(1+i*4,24-h,4,h,'#3d5f7a' if i%2 else '#50758f')
    g.rect(14,5,2,20,'#e9e3d0'); g.rect(0,25,30,2,'#e9e3d0'); g.rect(0,27,30,1,O)
def board(g):
    g.box(0,5,44,21,O,'#f4f1e6'); g.rect(1,24,42,1,'#a9a8ba')
    for a,b,w,c in((4,8,14,'#e07a3f'),(4,11,10,'#a9a8ba'),(4,14,12,'#a9a8ba'),(22,8,7,'#46c49a'),(31,8,8,'#ffd23f'),(22,17,7,'#5a8cf0'),(31,17,8,'#ff8f8f')): g.rect(a,b,w,1 if w>9 else 6,c)
    g.rect(4,18,12,1,'#a9a8ba')
def door(g):
    g.box(0,4,30,34,O,'#8f98a6'); g.rect(2,7,13,30,'#c3cad4'); g.rect(15,7,13,30,'#b3bbc7'); g.rect(14,7,1,30,O); g.rect(3,8,1,28,'#e6ebf0'); g.rect(10,5,10,1,'#ffd23f'); g.box(33,17,4,7,O,'#e9e3d0'); g.px(34,19,'#ff5a4d')
def clock(g): g.box(0,5,13,13,O,'#f4f1e6',2); g.rect(6,8,1,4,O); g.rect(6,11,4,1,O)
def art(g):
    g.box(0,5,26,20,O,'#c98a55'); g.box(2,7,22,16,O,'#f7b267'); g.rect(3,8,20,4,'#6fb7d6'); g.disc(16,12,3,'#fbf7ea')
    for i,h in enumerate((3,4,6,7,6,4,3,2,3,4)): g.rect(3+i*2,22-h,2,h,'#3f6f6a')
    for i,h in enumerate((2,2,1,2,3,4,5,5,4,3)): g.rect(3+i*2,22-h,2,h,'#2c4a4e')
def table():
    """The meeting table, seen from the front like the desks. People bring their chairs; the sheets lie where they sit."""
    g=Img(88,16); g.box(3,8,82,8,O,'#a8683f')
    for x in(6,33,60): g.rect(x,11,22,3,'#7a4529')
    g.box(0,6,88,4,O,'#c98a55'); g.rect(1,7,86,1,'#e0a876')
    for x in(12,30,51,69): g.rect(x,6,7,1,CREAM)
    g.box(41,2,5,5,O,CREAM); g.px(46,4,O); return g
def shelf(g):
    g.box(0,4,46,33,O,'#7a4529')
    for sy in(6,16,26):
        g.rect(2,sy,42,8,'#4a2817'); x=2; r=random.Random(sy)
        while x<41:
            w=r.choice((2,3,3,4)); h=r.choice((5,6,7))
            if r.random()<.85: g.rect(x,sy+8-h,w,h,r.choice(('#e07a3f','#46c49a','#5a8cf0','#f4f1e6','#8d63d6','#ffd23f','#b2486a')))
            x+=w+(r.random()<.2)
        g.rect(2,sy+8,42,1,'#a8683f')
    g.rect(0,37,46,1,O)
def props():
    d=badges('#f6f2e4')
    w=d['wallTile']=Img(8,WALL,'#2f4a5e'); w.rect(0,0,8,2,'#20333f'); w.rect(0,30,8,7,'#20333f'); w.rect(0,30,8,1,'#476a82'); w.rect(0,37,8,1,O)
    t=d['floorTile']=Img(16,16,'#73909a'); t.rect(8,0,8,8,'#6b8791'); t.rect(0,8,8,8,'#6b8791')
    for p in PROVIDERS:
        c=Crew.P[p][1]; b=mix(c,O,.45); l=mix(c,'#ffffff',.18); r=d['room.'+p]=Img(8,8,b)
        for x,y in((2,2),(6,6)): r.px(x,y,mix(b,l,.3)); r.px((x+1)%8,y,mix(b,l,.3)) # soft, so ten rooms in a row stay calm
        d['level.'+p]=level(mix(c,O,.55),mix(c,'#ffffff',.15))
    r=d['room.break']=Img(12,12,'#cba873'); r.rect(6,0,6,6,'#d9b98a'); r.rect(0,6,6,6,'#d9b98a')
    d['level.break']=level(hx('#5c3d30'),hx('#b98f72'))
    r=d['room.meeting']=Img(12,12,'#a3b1b4'); r.rect(6,0,6,6,'#adbabd'); r.rect(0,6,6,6,'#adbabd'); d['level.meeting']=level(hx('#4c5f68'),hx('#9fb4ba'))
    r=d['room.dev']=Img(12,12,'#5d6a80'); r.rect(6,0,6,6,'#66748b'); r.rect(0,6,6,6,'#66748b'); d['level.dev']=cellar(FLOOR,'#5a4f48','#463c37','#a8683f','#d08a58','#8f98a6',O); d['earth']=earth('#2a1d1a','#402d27')
    for p in PHASES: d['skyTile.'+p]=sky(p); d['window.'+p]=on_wall(30,lambda g: window(g,p))
    g=d['ground']=Img(16,8,'#0f1022'); g.rect(0,0,16,1,'#3a3f70'); g.rect(0,1,16,2,'#1b1d38'); g.rect(15,1,1,2,'#0f1022')
    d['lift']=elevator(22,FLOOR,O,'#2a2d45','#6d7390','#8f98a6','#c3cad4','#5d6472','#ffd23f')
    g=d['roof']=Img(128,26); g.rect(0,22,128,4,O); g.rect(0,23,128,2,'#6d7390')
    g.box(14,8,22,14,O,'#a8683f'); g.rect(15,12,20,1,'#7a4529'); g.rect(15,17,20,1,'#7a4529'); g.rect(13,6,24,2,O)
    g.box(56,15,18,8,O,'#8f98a6'); g.rect(58,17,14,1,'#5d6472'); g.rect(58,19,14,1,'#5d6472')
    g.rect(104,4,1,18,'#8a879c'); g.rect(100,8,9,1,'#8a879c'); g.rect(102,12,5,1,'#8a879c'); g.rect(103,2,3,3,'#ff5a4d')
    d['door']=on_wall(37,door); d['clock']=on_wall(13,clock); d['board']=on_wall(44,board); d['shelf']=on_wall(46,shelf); d['art']=on_wall(26,art); d['plant']=plant(); d['table']=table()
    g=d['coffee']=Img(36,30); g.box(0,10,36,20,O,'#a8683f'); g.rect(1,11,34,3,'#e9e3d0'); g.rect(1,14,34,1,O); g.rect(17,15,1,14,'#7a4529')
    g.box(4,0,12,12,O,'#c33d3d'); g.rect(6,2,8,3,'#2a2233'); g.rect(8,7,4,4,CREAM); g.px(13,6,'#54e08a'); g.box(21,6,5,5,O,CREAM); g.box(28,6,5,5,O,CREAM)
    g=d['game']=Img(20,36); g.box(0,0,20,36,O,'#5f3fa3'); g.rect(2,2,16,4,'#ffd23f'); g.box(2,8,16,12,O,'#12263a'); g.rect(5,11,2,2,'#46c49a'); g.rect(10,11,2,2,'#46c49a'); g.rect(8,16,3,2,'#ffd23f'); g.rect(1,22,18,3,'#8d63d6'); g.px(5,23,'#ff5a4d'); g.px(13,23,'#54e08a'); g.rect(4,29,12,5,'#3c2768')
    g=d['front']=Img(56,17); g.box(1,5,54,12,O,'#a8683f'); g.rect(0,3,56,4,O); g.rect(1,4,54,2,'#e9e3d0'); g.rect(4,9,8,5,'#7a4529'); g.rect(44,9,8,5,'#7a4529'); g.box(17,8,22,7,O,'#3fb9cc'); g.rect(20,11,16,1,CREAM)
    g.rect(44,2,6,1,O); g.rect(45,0,4,2,'#ffd23f'); g.box(4,0,8,5,O,CREAM,0); g.rect(6,2,4,1,'#a59e8c')
    d.update(extras(BIG,o=O,wood='#a8683f',top='#e9e3d0',dark='#7a4529',case='#cfc8b4',shade='#8f98a6',glass='#12263a',water='#8fd0f0',paper=CREAM,bean='#5a8cf0',beanLight='#86acf8',beanDark='#365fc0',glow='#54e08a',goods=['#ff5a4d','#ffd23f','#6fb7d6','#ff8f8f']))
    return d
def level(wall,trim):
    """Back wall of a tower floor, with the floorboards along the bottom."""
    g=Img(42,FLOOR,wall); y=FLOOR-3
    for i in range(0,42,6): g.rect(i,0,1,y,mix(wall,'#ffffff',.05))
    g.rect(0,y-8,42,8,mix(wall,O,.35)); g.rect(0,y-8,42,1,trim); g.rect(24,0,1,2,O)
    g.rect(0,y,42,1,'#b98f72'); g.rect(0,y+1,42,1,'#8a6a55'); g.rect(0,y+2,42,1,O); return g
def tones(crew,deep=.72): return {p:dict(main=hexs(crew.lamp(p)),dark=hexs(mix(c[1],crew.O,deep))) for p,c in crew.P.items()}
def icon_tones(crew): return {p:(crew.lamp(p),c[1] if p!='open' else c[0],mix(crew.lamp(p),'#ffffff',.55)) for p,c in crew.P.items()}
THEME=dict(id='original',name='Original',scale=4,
    css={'--bg':'#14162e','--panel':'#262b42','--panel2':'#2f3550','--ink':'#f6f2e4','--muted':'#b9bdd6','--line':'#1b1626','--accent':'#ffd23f','--accentInk':'#1b1626','--good':'#6fe0a0','--bad':'#ff9a8f'},
    fonts=dict(head="'Press Start 2P', monospace",body="VT323, monospace",bodySize=22),provider=tones(Original()),icon=dict(style=icons.Flat(O,icon_tones(Original())),n=27),fps=4,
    office=dict(wall=WALL,wallProps=['window','art','board','door','art','clock','shelf']),tower=dict(floor=FLOOR,lift=22),breakProps=BREAK,
    crew=Original(),props=props,phases=lights())
