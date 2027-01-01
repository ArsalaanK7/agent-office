"""Handheld: four greens and nothing else. Providers differ by outline, pattern and hat."""
from pocket import *
from crew import PHASES, badges
from sky import *
from extras import SMALL, BREAK, earth, extras
from scenes import hang
import random
A,B,C,E='#08200f','#1f4f2a','#9cc653','#dcf0a4'; WALL=32; FLOOR=36
THINGS=dict(vest=E,vestBand=A,tools=B,alert=A,alertInk=E,ink=A,white=E,case=C,glass=A,line=C,dim=B,yellow=E,alarm=E,lit=E,tick=A,cross=A,zed=A,smoke=A,smoke2=B,wood=B,woodLight=C,sofa=E,sofaBack=C)
def greens(letters): return [dict(A=A,B=B,C=C,E=E)[k] for k in letters]
# Colour is scarce, so who wears which green is chosen person by person, to keep any two of the ten apart
GREEN={'anthropic':(B,[E,C,B]),'openai':(E,greens('CBEBCEBCEB')),'google':(E,greens('CBECCECBEC')),'xai':(greens('EEEEECEECE'),greens('BCBBCABCAA')),'open':(greens('CCCBBBBCBB'),greens('EBAECAEBAE')),'other':(greens('EEEEEEEECE'),greens('CBECBEBBBC')),'desk':(B,[E])}
GC=dict(black=A,white=E,case=C,wood=B,yellow=E,red=B,lit=E,leaf=B,pot=E,cabinet=B,cyan=E,pink=C,sky=C,door=E)
def pattern(rows,colours):
    g=Img(len(rows[0]),len(rows)); g.spr(0,0,rows,colours); return g
ROOM={'anthropic':["................","................","...##...........","................","................","................","................","................","................","................","...........##...","................","................","................","................","................"],'openai':["........","..#.....",".###....","..#.....","........","......#.",".....###","......#."],
'google':["#.......","........","........","...#....","..#.#...","...#....","........","........"],'xai':["........","...#....","..#.....",".#......","........",".......#","......#.",".....#.."],
'open':["........","#...#...",".#.#.#.#","..#...#.","........","........","........","........"],'other':["........",".##.....",".##.....","........","........","........","........","........"],
'break':["#.......",*["........"]*3,"....#...",*["........"]*3],'meeting':["................"]*3+["...####........."]+["................"]*7+["...........####."]+["................"]*4,'dev':["........",".#......","..#.....",".#......","........",".....##.","........","........"]}
def furniture(c,line):
    d={}
    def prop(name,w,h,*shapes):
        g=Img(w,h)
        for x,y,a,b,k in shapes: g.rect(x,y,a,b,c[k])
        d[name]=g.outlined(line); return d[name]
    prop('board',30,32,(1,7,28,16,'wood'),(2,8,26,14,'black'),(4,10,10,1,'white'),(4,13,7,1,'yellow'),(4,16,9,1,'white'),(4,19,5,1,'white'),(17,18,2,3,'red'),(20,15,2,6,'yellow'),(23,11,2,10,'leaf'))
    prop('door',18,32,(1,7,16,25,'case'),(3,9,12,23,'red'),(5,11,8,6,'black'),(12,21,2,2,'yellow'))
    prop('clock',13,32,(3,7,7,11,'white'),(1,9,11,7,'white'),(2,8,9,9,'white'),(6,9,1,4,'black'),(6,12,3,1,'black'))
    books=[]; r=random.Random(4)
    for y in(9,17,25):
        for i in range(8): h=r.choice((4,5,6)); books.append((4+i*3,y+6-h,2,h,r.choice(('red','sky','yellow','white','leaf','pink'))))
    prop('shelf',30,32,(1,7,28,25,'wood'),*[(3,y,24,6,'black') for y in(9,17,25)],*books)
    prop('plant',11,15,(3,10,5,4,'pot'),(2,9,7,2,'pot'),(5,3,1,6,'leaf'),(2,2,3,2,'leaf'),(3,4,2,2,'leaf'),(6,1,3,2,'leaf'),(6,3,2,2,'leaf'),(1,6,3,2,'leaf'),(7,6,3,2,'leaf'))
    prop('coffee',20,21,(1,1,2,11,'red'),(1,1,12,2,'red'),(1,11,12,1,'red'),(6,3,3,1,'black'),(4,4,6,6,'white'),(5,6,4,3,'black'),(10,5,2,1,'white'),(11,6,1,2,'white'),(10,8,2,1,'white'),(15,8,3,3,'white'),(1,12,18,2,'case'),(2,14,16,6,'wood'))
    g=prop('game',15,25,(1,1,13,23,'cabinet'),(2,2,11,3,'yellow'),(3,7,9,7,'black'),(2,16,11,2,'case'),(3,16,2,1,'red'),(9,16,2,1,'yellow'),(4,20,7,3,'black')); g.spr(5,9,["..l..",".lll.","lllll","l.l.l"],{'l':c['lit']}); g.px(4,7,c['yellow']); g.px(10,8,c['white'])
    g=d['table']=Img(68,12); g.box(2,6,64,6,line,c['wood']); g.box(0,4,68,4,line,c['white']); g.rect(1,6,66,1,c['case']); g.box(32,0,5,5,line,c['white']); g.px(37,2,line)
    prop('art',20,32,(1,8,18,14,'yellow'),(3,10,14,10,'black'),(11,11,4,4,'red'),(3,16,6,4,'leaf'),(5,14,3,2,'leaf'),(9,18,8,2,'leaf'))
    prop('front',34,11,(1,3,32,2,'case'),(2,5,30,5,'wood'),(12,6,10,3,'cyan'),(26,1,4,2,'yellow'))
    return d
def roof(c):
    g=Img(80,19); g.rect(0,16,80,3,c['case']); g.rect(0,18,80,1,c['black'])
    g.rect(8,5,14,9,c['wood']); g.rect(9,4,12,1,c['wood']); g.rect(12,2,6,2,c['wood']); g.rect(8,8,14,1,c['black']); g.rect(9,14,2,2,c['wood']); g.rect(19,14,2,2,c['wood'])
    g.rect(42,11,12,5,c['case']); g.rect(44,13,8,1,c['black']); g.rect(68,3,1,13,c['case']); g.rect(66,7,5,1,c['case']); g.rect(67,1,3,3,c['red']); return g
def lift(c,back): return elevator(18,FLOOR,c['black'],back,c['case'],c['door'],c['yellow'],c['case'],c['yellow'])
def dither(g,y0,y1,c,step):
    """Every step-th dot in a checker, the only half-tone there is."""
    r=max(1,step//4)
    for y in range(y0,y1,r):
        for x in range(y//r%2*step//2,g.w,step): g.px(x,y,c)
# sky, buildings, lit windows, how many are lit
DAY={'dawn':(E,B,C,.1),'morning':(E,C,E,.5),'afternoon':(C,E,B,.45),'dusk':(C,A,E,.3),'evening':(B,A,E,.6),'night':(B,A,C,.35),'latenight':(A,B,C,.03)}
def sky(p,w=320,h=144):
    """Told apart by shade, pattern and what is in the sky: half light at dawn, rays in the morning, clouds, dots at dusk, stars."""
    back,wall,lit,share=DAY[p]; g=Img(w,h,back); r=random.Random(11); kind,up=BODY[p]; y=h-round(up*.85)
    if p=='dawn': g.rect(0,0,w,76,C); dither(g,70,76,E,4); g.rect(0,84,w,1,C); g.rect(0,96,w,1,C)
    if p=='dusk': dither(g,2,72,B,2); dither(g,72,h,E,2)
    if p=='evening': dither(g,2,50,C,4); dither(g,50,77,C,2); g.rect(0,77,w,h-77,C); dither(g,77,h,B,8)
    if p=='night': [g.px(r.randrange(w),r.randrange(2,110),E) for _ in range(70)]
    if p=='latenight': [g.px(r.randrange(w),r.randrange(2,110),C) for _ in range(50)]; milky(g,r,108,(B,C,C)); [(g.rect(x-1,k,3,1,E),g.rect(x,k-1,1,3,E)) for x,k in((44,24),(120,50),(200,20),(270,60))]
    if kind=='sun':
        if p in('morning','afternoon'): [g.rect(17+a*13-(a!=0 and b==0)*2,y+b*13-(b!=0 and a==0)*2,5 if b==0 else 1 if a==0 else 2,5 if a==0 else 1 if b==0 else 2,B) for a,b in((-1,0),(1,0),(0,-1),(0,1),(1,1),(-1,-1),(1,-1),(-1,1))]
        g.disc(17,y,10,A,1); g.disc(17,y,9,C if p in('morning','dawn') else E,1)
    else: g.disc(17,y,10,A,1) if p=='evening' else None; body(g,kind,17,y,8,E,C)
    if p in('afternoon','morning'):
        for x,k in ((52,60),(130,34),(200,66),(282,42)) if p=='afternoon' else ((90,40),(230,58)):
            for q,a in((A,1),(E,0)):
                for dx,dy,rr in((0,0,5),(9,-4,7),(20,-1,5)): g.disc(x+dx,k+dy,rr+a,q,1)
            g.rect(x-4,k+1,29,5,E); g.rect(x-4,k+6,29,1,A)
    x=0
    while x<w:
        bw=min(8*r.randrange(1,4),w-x); bh=8*(r.randrange(1,3) if x<34 else r.randrange(2,7)); g.rect(x,h-bh,bw,bh,wall); g.rect(x,h-bh,bw,1,A if p!='latenight' else C); g.rect(x,h-bh,1,bh,A if p!='latenight' else B)
        for j in range(h-bh+3,h-2,4):
            for i in range(x+2,x+bw-2,4):
                if r.random()<share: g.rect(i,j,2,2,lit)
        x+=bw
    if p=='morning': g.rect(0,h-3,w,3,B)
    return g
def window(g,p):
    back,wall,lit,_=DAY[p]; g.box(0,6,28,23,A,E); g.box(2,8,24,18,A,back); kind,_=BODY[p]
    if p=='dawn': g.rect(3,9,22,8,C)
    if p in('dusk','evening'):
        for y in range(9,17): [g.px(x,y,B if p=='dusk' else C) for x in range(3+y%2,25,2)]
    if p in('night','latenight'): [g.px(x,y,E) for x,y in((5,11),(8,15),(16,11),(23,17),(11,12))]
    y=dict(dawn=20,morning=15,afternoon=12,dusk=19,evening=13,night=13,latenight=17)[p]
    if kind=='crescent': g.spr(18,y-2,[".aa.","aa..","aa..",".aa."],{'a':E})
    else: g.disc(20,y,3,A); g.disc(20,y,2,E if p!='morning' else C)
    if p=='afternoon': g.box(4,12,8,4,A,E,1)
    for i,k in enumerate((3,6,4,7,3,5)): g.rect(3+i*4,25-k,min(4,22-i*4),k,wall); p in('dusk','evening','night') and k>3 and g.px(4+i*4,25-k+1+i%2,lit)
    g.rect(13,8,2,18,A); g.rect(0,28,28,3,A); g.rect(1,29,26,1,E)
def pipes():
    """The basement: a maze of pipes, as in the handheld's own games."""
    g=Img(32,FLOOR,C); h=FLOOR
    def run(x,y,w,t): g.rect(x,y,w,t,B)
    run(0,5,32,3); run(6,5,3,19); run(6,21,17,3); run(20,12,3,12); run(20,12,12,3); run(0,12,3,3)
    for x,y in((5,4),(19,11),(5,20),(19,20)): g.box(x,y,5,5,A,B); g.px(x+2,y+2,E)
    g.rect(0,h-4,32,1,A); g.rect(0,h-3,32,2,B); g.rect(0,h-1,32,1,A); return g
def props():
    d={**badges(A),**furniture(GC,A)}
    for p,rows in ROOM.items():
        d['room.'+p]=pattern([r.replace('.','o') for r in rows],{'#':E,'o':C})
        n=len(rows); g=d['level.'+p]=Img(n,FLOOR,C); g.tile(d['room.'+p],0,0,n,FLOOR-4); g.rect(0,FLOOR-4,n,1,A); g.rect(0,FLOOR-3,n,2,B); g.rect(0,FLOOR-1,n,1,A)
        for i in range(3,n,8): g.rect(i,FLOOR-3,1,2,A)
    d['level.dev']=pipes(); d['earth']=earth(A,B)
    g=d['wallTile']=Img(8,WALL,C)
    for j in range(0,WALL-4,8): g.rect(0,j+7,8,1,B); g.rect(7 if j%16 else 3,j,1,7,B)
    g.rect(0,WALL-5,8,5,B); g.rect(0,WALL-5,8,1,A); g.rect(0,WALL-1,8,1,A)
    d['floorTile']=pattern(["oooooooo","oooooooo","oooooooo","ooo#oooo","oooooooo","oooooooo","oooooooo","ooooooo#"],{'#':A,'o':B})
    for p in PHASES:
        d['skyTile.'+p]=sky(p); g=d['window.'+p]=Img(28,WALL); window(g,p)
    g=d['ground']=Img(16,8,B); g.rect(0,0,16,1,A); g.rect(0,1,16,1,E); g.px(3,4,C); g.px(11,6,C)
    r=roof(GC); r.rect(0,16,80,3,B); r.rect(0,16,80,1,A); d['roof']=r.outlined(A); d['lift']=lift(GC,B)
    d.update(extras(SMALL,o=A,wood=B,top=E,dark=A,case=E,shade=C,glass=A,water=C,paper=E,bean=B,beanLight=C,beanDark=A,glow=E,goods=[C,E,C,E])); hang(d,FLOOR,lambda p: (E,C,C),A,lambda p: (E,C)); return d
CREW=Pocket(A,[E,E,C,C,C,C],GREEN,THINGS,{'#b8602c':C,'#d9b25c':E,'#a3a2ad':C,'#7a4a2c':B,'#3a2a2a':B},True); CREW.turned=True
THEME=dict(id='handheld',name='Handheld',scale=5,maxColours=4,
    css={'--bg':C,'--panel':E,'--panel2':C,'--ink':A,'--muted':B,'--line':A,'--accent':A,'--accentInk':E,'--alert':A,'--alertInk':E,'--good':B,'--bad':A,'--awake':'#8a2b1c'},
    fonts=dict(head="'Press Start 2P', monospace",body="VT323, monospace",bodySize=22),provider={p:dict(main=A,dark=E) for p in GREEN},fps=3,
    office=dict(wall=WALL,wallProps=['window','art','board','door','art','clock','shelf']),tower=dict(floor=FLOOR,lift=18),breakProps=BREAK,
    # the hour shows in the patterns: a light on top would make a fifth green
    crew=CREW,props=props,phases={p:dict(light=[0,0,0,0]) for p in PHASES})
