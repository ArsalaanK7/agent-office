"""Line Art: a one-bit computer drawing. One ink on a flat dark ground and one accent per provider. Everything is small, so its sheets take little memory."""
from pocket import *
from crew import PHASES, badges
from extras import TINY, BREAK, extras
from original import on_wall
from sky import BODY
import icons, random
BG,INK,DIM='#0f1412','#e9f0e4','#2c3630'; WALL=24; FLOOR=27
ACCENT=dict(anthropic='#ff9a62',openai='#5fe0a0',google='#7db8ff',xai='#cf9bff',open='#9db4d6',other='#e2cf7a',desk='#62dede')
# hair, shirt, cut and top of the eight looks, picked so that no two are alike: i ink, g ground, a accent
WEAR={k:v.split(',') for k,v in dict(anthropic='i g long stripe,g a bun vest,i i bun vest,g i bob vest,g g curly bow,g a braids plain,g g long scarf,g g long scarf',
openai='i i curly bow,g i pony scarf,i i long plain,i g bun plain,i i braids scarf,g g curly stripe,g i bun stripe,g i long plain',
google='i a swept scarf,g i bob stripe,i i bob stripe,g i bob scarf,g g swept stripe,g i swept vest,i g bob plain,i i bob scarf',
xai='a g pony vest,a g bob bow,a g braids stripe,a a long plain,a a pony vest,a i curly scarf,a i swept bow,a g bun scarf',
open='a g long scarf,a a pony scarf,a a swept bow,a a long bow,a i pony plain,a g pony scarf,a i bob scarf,a i swept scarf',
other='g g pony plain,i i long vest,i g bun plain,i i curly vest,g g long plain,i a swept bow,g a bun bow,g i bob stripe',
desk='i a bun plain').items()}
SMALLMARKS={'question':[".kkk.","k...k","..kk.",".....","..k.."],'input':["k....",".k...","..k..",".k...","k..kk"],'alert':["..k..","..k..","..k..",".....","..k.."],'done':["....k","...kk","k.kk.","kkk..",".k..."],'error':["k...k",".k.k.","..k..",".k.k.","k...k"],'idle':["kkkkk","...k.","..k..",".k...","kkkkk"]}
PUFF=["..oo.oo..",".offoffo.","offfffffo","offfffffo","offfffffo",".ooooooo.",".........","..oo.....",".........",".o......."]
class LineArt(Pocket):
    cell=(24,24); looks=8; SAY=(4,0)
    def __init__(s): super().__init__(INK,[BG]*6,{p:(a,[INK,BG]) for p,a in ACCENT.items()},dict(zed=INK),{})
    def look(s,p,i):
        L=super().look(p,i); tone=dict(i=INK,g=BG,a=ACCENT[p]); hair,shirt,cut,top=WEAR[p][i].split()
        L.hair,L.shirt,L.legs,L.cut,L.top=tone[hair],tone[shirt],BG,cut,top; L.b=BG if L.shirt==INK or p=='xai' else INK; return L
    def bubble(s,g,x,y,st,f,left=False):
        if st=='thinking': g.spr(x,y,PUFF,{'o':INK,'f':BG}); [g.px(x+2+i*2,y+3,INK) for i in range(3-2*f)]; return
        a=s.a; edge,fill,ink=dict(question=(INK,BG,INK),input=(INK,INK,BG),alert=(a,a,BG),done=(INK,BG,INK),idle=(INK,BG,INK),error=(a,BG,INK))[st]; y+=1-f if kin(st)=='asks' else 0
        g.box(x,y,9,8,edge,fill,1); g.px(x+(5 if left else 3),y+8,edge); g.px(x+(6 if left else 2),y+9,edge)
        g.spr(x+2,y+2-(st=='alert'),SMALLMARKS[st],{'k':ink})
    a=INK
    def screen(s,g,x,y,w,h,st,f):
        k=kin(st); g.box(x,y,w,h,s.o,s.a if k=='asks' else BG)
        if k=='idle': return
        if k=='error': [g.rect(x+2+i,y+2+i%2,1,1,s.a) for i in range(w-4)]; return
        for i in range((h-2)//2): g.rect(x+2,y+2+i*2-(h<6),(w-4,w//2-2)[(i+f)%2 if st=='working' else i%2],1,BG if k=='asks' else s.a)
    def draw(s,who,kind,look,st,f,view='tower'):
        g=Img(24,24); L=s.look(who,look); o=s.o; s.a=L.a; shut=st=='idle'; big=kind=='boss'; nod=f if shut else 0; tap=f if st=='working' else 0; body=lambda side,x,y,rows=99: g.blit(s.person(L,side,False,shut,x,y+nod,rows),0,0)
        if kind=='rest':
            g.box(2,12,20,9,o,BG,1); body(False,7,7,10); g.box(1,18,22,5,o,BG,1); g.rect(6,18,12,1,BG); g.box(8,16,8,3,o,L.shirt); g.rect(3,23,2,1,o); g.rect(19,23,2,1,o); g.spr(18,5-4*f,ZED[0],{'z':o}); return g
        if kind=='meet':
            body(True,1,11); g.rect(1,23,7,1,o); g.rect(0,17,1,7,o); bx,by=s.SAY
            if tap: g.rect(9,20,3,2,o)
        elif view=='office':
            x,y,desk=(3,7,16) if big else (2,9,18); body(False,x,y-(who=='desk'),13 if who=='desk' else 11); bx,by=(14,0) if big else (12,0)
            if who=='desk': g.box(14,12,8,9,o,BG); [g.rect(16,14+i*2,(4,3)[(i+f)%2],1,s.a) for i in range(3)]; g.rect(3,23,18,1,o)
            elif big: g.box(0,desk,24,8,o,BG); g.rect(1,desk+2,22,1,o); g.rect(9,desk+4,6,1,s.a); s.screen(g,14,10,9,7,st,f); tap and g.rect(5,desk-1,3,1,o); tap or g.rect(9,desk-1,3,1,o)
            else: g.box(1,desk,18,6,o,BG); g.rect(2,desk+2,16,1,o); s.screen(g,11,13,8,6,st,f); g.rect(3+tap*3,desk-1,3,1,o)
        else:
            body(True,1,10 if who=='desk' else 11); g.rect(1,23,7,1,o); bx,by=(12,0) if big else (10,1)
            if big: g.rect(0,17,1,7,o); s.screen(g,14,11,10,7,st,f); g.rect(18,18,2,1,o); g.rect(11,19,13,1,o); g.rect(13,20,1,4,o); g.rect(22,20,1,4,o)
            else: s.screen(g,13,14,8,5,st,f); g.rect(11,19,10,1,o); g.rect(12,20,1,4,o); g.rect(19,20,1,4,o)
            if tap: g.rect(9,18,3,1,o)
        if shut and kind!='meet': g.spr(bx+2,by+4-3*f,ZED[0],{'z':o})
        elif st!='working': s.bubble(g,bx,by,st,f)
        return g
ROOM=dict(anthropic="...#....",openai=".#...#..",google="..#..#..",xai="#.......",open=".##.....",other="#...#...",meeting="..##....",dev=".#.#....",**{'break':"......#."})
SKY=dict(dawn='#2b2433',morning='#1d3139',afternoon='#1b2c42',dusk='#38221f',evening='#241d3a',night='#131832',latenight='#0a0c16')
def orb(g,p,x,y,r):
    kind,_=BODY[p]; g.disc(x,y,r,INK,1)
    if kind!='moon': g.disc(x+(r//2 if kind=='crescent' else 0),y,r-1,SKY[p],1)
    if kind=='sun' and r>4: [g.rect(x+a*(r+3)-(b==0),y+b*(r+3)-(a==0),3 if b==0 else 1,3 if a==0 else 1,INK) for a,b in((1,0),(-1,0),(0,1),(0,-1))]
def sky(p,w=160,h=72):
    g=Img(w,h,SKY[p]); r=random.Random(3); dark=p in('evening','night','latenight'); orb(g,p,11,h-round(BODY[p][1]*.45),6); x=0
    if dark: [g.px(r.randrange(w),r.randrange(2,h-24),INK) for _ in range(dict(evening=10,night=34,latenight=22)[p])]
    else: [(g.rect(a,b,14,1,INK),g.rect(a+4,b-3,6,1,INK),g.px(a+3,b-2,INK),g.px(a+10,b-2,INK),g.px(a+1,b-1,INK),g.px(a+12,b-1,INK)) for a,b in((44,24),(92,34),(132,18))]
    while x<w: # houses and blocks, outlines only
        n=min(r.randrange(8,18),w-x); b=r.randrange(4,8) if x<20 else r.randrange(8,24); g.box(x,h-b,n+1,b+1,INK,SKY[p])
        for i in range(x+3,x+n-2,4):
            for j in range(h-b+3,h-2,5):
                if r.random()<dict(dusk=.4,evening=.6,night=.35,latenight=.05).get(p,.2): g.rect(i,j,2,1,INK)
        x+=n
    return g
def window(g,p): g.box(0,3,20,17,INK,SKY[p]); orb(g,p,14,min(14,16-BODY[p][1]//12),2); g.rect(1,16,6,1,INK); g.rect(6,14,1,2,INK); g.rect(6,13,5,1,INK); g.rect(10,14,1,5,INK); g.rect(11,17,8,1,INK); g.rect(0,21,20,1,INK)
def board(g): g.box(0,4,24,14,INK,BG); [g.rect(3,7+i*3,n,1,INK) for i,n in enumerate((8,5,7))]; [g.box(x,14-h,3,h+1,INK) for x,h in((13,3),(16,5),(19,7))]
def art(g): g.box(0,4,16,13,INK,BG); [(g.px(3+i,13-i,INK),g.px(8+i,9+i,INK)) for i in range(5)]; g.rect(11,7,2,2,INK)
def door(g): g.box(0,3,14,21,INK,BG); g.box(3,6,8,6,INK); g.box(3,14,8,7,INK); g.rect(11,13,1,2,INK)
def clock(g): g.box(0,5,11,11,INK,BG,2); g.rect(5,7,1,4,INK); g.rect(5,10,3,1,INK)
def shelf(g):
    g.box(0,3,24,21,INK,BG); r=random.Random(4)
    for y in(10,17,23):
        g.rect(0,y,24,1,INK); x=2
        while x<21: n=3; t=r.choice((4,5)); r.random()<.8 and g.box(x,y-t,n,t,INK,INK if r.random()<.3 else BG); x+=n+(r.random()<.3)
def props():
    d=badges(INK)
    for p,row in ROOM.items():
        g=d['room.'+p]=Img(8,8,BG); g.spr(0,2,[row],{'#':DIM}); g.spr(0,6,[row[4:]+row[:4]],{'#':DIM})
        g=d['level.'+p]=Img(8,FLOOR,BG); g.spr(0,5,[row],{'#':DIM}); g.spr(0,13,[row[4:]+row[:4]],{'#':DIM}); g.rect(0,FLOOR-3,8,1,DIM); g.rect(0,FLOOR-1,8,1,INK)
    g=d['wallTile']=Img(8,WALL,BG); g.rect(0,0,8,1,INK); g.rect(0,WALL-1,8,1,INK); g.rect(0,WALL-3,8,1,DIM); g=d['floorTile']=Img(8,8,BG); g.px(1,1,DIM); g.px(5,5,DIM)
    for p in PHASES: d['skyTile.'+p]=sky(p); d['window.'+p]=on_wall(20,lambda g: window(g,p),WALL)
    g=d['ground']=Img(16,6,BG); g.rect(0,0,16,1,INK); g.rect(2,3,5,1,DIM); g.rect(10,4,3,1,DIM)
    g=d['lift']=Img(14,FLOOR,BG); g.box(0,6,14,21,INK); g.rect(6,7,2,19,INK); g.rect(7,7,1,19,BG); g.spr(4,1,["..xx..",".xxxx.","xxxxxx"],{'x':INK})
    g=d['roof']=Img(64,16); g.box(0,13,64,3,INK,BG); g.box(5,5,11,9,INK,BG); g.box(4,3,13,3,INK,BG); g.box(28,8,14,6,INK,BG); g.rect(30,10,10,1,INK); g.rect(54,1,1,12,INK); g.rect(51,4,7,1,INK); g.rect(52,7,5,1,INK)
    for k,n,f in(('board',24,board),('art',16,art),('door',14,door),('clock',11,clock),('shelf',24,shelf)): d[k]=on_wall(n,f,WALL)
    g=d['plant']=Img(11,16); g.spr(0,0,["....xxx....","....x.x....",".xx.x.x.xx.","x..xx.xx..x","x...x.x...x",".x..x.x..x.","..xxx.xxx..","....x.x....",".....x....."],{'x':INK}); g.box(2,9,7,3,INK,BG); g.box(3,11,5,5,INK,BG)
    g=d['coffee']=Img(20,18); g.box(0,9,20,9,INK,BG); g.rect(1,11,18,1,INK); g.rect(10,12,1,5,INK); g.box(2,0,8,10,INK,BG); g.rect(4,2,4,1,INK); g.box(4,5,4,4,INK); g.box(13,6,4,4,INK,BG); g.px(17,7,INK)
    g=d['game']=Img(13,21); g.box(0,0,13,21,INK,BG,1); g.rect(2,2,9,1,INK); g.box(2,4,9,7,INK); g.spr(4,6,["..x..",".xxx.","x.x.x"],{'x':INK}); g.rect(1,12,11,1,INK); g.px(4,14,INK); g.rect(7,14,2,1,INK); g.box(4,16,5,3,INK)
    g=d['table']=Img(46,8); g.box(3,4,40,4,INK,BG); g.box(0,2,46,3,INK,BG); g.box(21,0,4,3,INK,BG)
    g=d['front']=Img(30,10); g.box(1,3,28,7,INK,BG); g.box(0,2,30,3,INK,BG); g.rect(10,6,10,2,ACCENT['desk']); g.rect(23,0,4,2,INK)
    d.update(extras(TINY,o=INK,wood=BG,top=BG,dark=DIM,case=BG,shade=BG,glass=BG,water=BG,paper=BG,bean=BG,beanLight=INK,beanDark=DIM,glow=INK,goods=[INK]*4)); return d
class Pen(icons.Flat):
    """Only the outline of a mark in the accent, its inside empty."""
    def body(s,p,x,y,m,face): return s.tones[p][0] if any(q not in m for q in((x+1,y),(x-1,y),(x,y+1),(x,y-1))) or face and face(x,y)=='left' and (x+y)%2 else BG
    def dot(s,p): return s.tones[p][0]
THEME=dict(id='lineart',name='Line Art',scale=7,
    css={'--bg':BG,'--panel':'#161c19','--panel2':'#232c27','--ink':INK,'--muted':'#aebbac','--line':'#56645a','--accent':'#9cf0a6','--accentInk':BG,'--good':'#9cf0a6','--bad':'#ffa398'},
    fonts=dict(head="'Press Start 2P', monospace",body="VT323, monospace",bodySize=22),provider={p:dict(main=a,dark='#161c19') for p,a in ACCENT.items()},fps=2,icon=dict(n=23,style=Pen(BG,{p:(a,a,a) for p,a in ACCENT.items()}),frames=(0,10),fps=1),
    office=dict(wall=WALL,wallProps=['window','art','board','door','clock','shelf']),tower=dict(floor=FLOOR,lift=14),breakProps=BREAK,
    crew=LineArt(),props=props,phases={p:dict(light=[0,0,0,0]) for p in PHASES})
