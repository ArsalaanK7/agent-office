"""Line Art: thin light lines on a dark ground, one accent per provider. Everything is drawn three times as fine as the other themes.
The people are vector drawings, one small file per person, because sheets this fine would take hundreds of megabytes; `Pen` keeps the strokes for those files and paints them too, for the checks and the furniture."""
from px import *
from crew import FIRST, PHASES, PEOPLE, badges, kin
from extras import BREAK
from scenes import KIND, ROOMS, backed, ground
from sky import BODY
import math, random
from types import SimpleNamespace
BG,INK,DIM='#0f1412','#eef4ea','#36423b'; F=3; WALL,FLOOR,LIFT=36*F,50*F,20*F; FAR=143
ACCENT=dict(anthropic='#ff9a62',openai='#5fe0a0',google='#7db8ff',xai='#cf9bff',open='#9db4d6',other='#e2cf7a',desk='#62dede')
# hair, shirt, cut and top of the eight looks, picked so that no two are alike: i ink, g ground, a accent
WEAR={k:[x.split() for x in v.split(',')] for k,v in dict(anthropic='i g long stripe,g a bun vest,i i bun vest,g i bob vest,g g curly bow,g a braids plain,i g short scarf,g i long scarf',
openai='i g curly bow,g i pony scarf,i i long plain,i g bun plain,i a braids scarf,g g curly stripe,g i bun stripe,g a long plain',
google='i a swept scarf,g i bob stripe,i i bob stripe,g g bob scarf,g g swept stripe,g i swept vest,i g bob plain,i i swept scarf',
xai='a g pony vest,a g bob bow,a g braids stripe,a a long plain,a i pony vest,a i curly scarf,a i swept bow,a g bun scarf',
open='a g long scarf,a a short scarf,a i swept bow,a a long bow,a i braids plain,a g short stripe,a i long stripe,a g swept plain',
other='g g pony plain,i i long vest,i g bun plain,i i curly vest,g g long plain,i a swept bow,g a bun bow,g i bob stripe',
desk='i a bun plain').items()}
class Pen(Img):
    def __init__(s,w,h,c=None): super().__init__(w,h,c); s.parts=[[]]; s.k,s.down,s.o=1,0,(0,0)
    def scale(s,k): s.k,s.down=k,FAR*(1-k)+1 # smaller, but on the same floor
    def cut(s): s.parts.append([]) # what is drawn between two cuts is written once and used again
    def path(s,pts,fill=None,line=INK,close=True,soft=False,w=1):
        """A line through the points; a soft one only leans towards them."""
        P=[(round((x+s.o[0])*s.k,1),round((y+s.o[1])*s.k+s.down,1)) for x,y in pts]; mid=lambda a,b: (round((a[0]+b[0])/2,1),round((a[1]+b[1])/2,1)); n=len(P); w=max(1,round(w*s.k,1)); at=lambda *q: ' '.join(f'{v:g}' for p in q for v in p)
        if soft:
            bends=[(P[i],mid(P[i],P[(i+1)%n])) for i in range(n)] if close else [(P[i],mid(P[i],P[i+1]) if i<n-2 else P[-1]) for i in range(1,n-1)]
            here=mid(P[-1],P[0]) if close else P[0]; d='M'+at(here); Q=[here]
            for c,e in bends: d+='Q'+at(c,e); Q+=[tuple((1-t)**2*here[i]+2*t*(1-t)*c[i]+t*t*e[i] for i in(0,1)) for t in(.25,.5,.75,1)]; here=e
        else: Q=P; d='M'+at(*P)
        if fill: s.fill(Q,hx(fill))
        if line: [s.line(a,b,line,round(w)) for a,b in zip(Q,Q[1:]+Q[:1] if close else Q[1:])]
        s.parts[-1].append(f'<path d="{d}{"z" if close else ""}"'+(f' fill="{fill}"' if fill else '')+(f' stroke="{line or "none"}"' if line!=INK else '')+(f' stroke-width="{w:g}"' if w!=1 and line else '')+'/>')
    def fill(s,Q,c):
        for y in range(max(0,math.ceil(min(p[1] for p in Q))),min(s.h-1,int(max(p[1] for p in Q)))+1):
            xs=sorted(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]) for a,b in zip(Q,Q[1:]+Q[:1]) if (a[1]<=y)!=(b[1]<=y))
            for a,b in zip(xs[::2],xs[1::2]): a,b=max(0,math.ceil(a)),min(s.w-1,int(b)); s.b[y][a:b+1]=[c]*max(0,b+1-a)
    def line(s,a,b,c,w):
        n=max(1,round(max(abs(b[0]-a[0]),abs(b[1]-a[1])))); o=(w-1)//2
        for i in range(n+1):
            x,y=round(a[0]+(b[0]-a[0])*i/n)-o,round(a[1]+(b[1]-a[1])*i/n)-o
            if w==1: s.px(x,y,c)
            else: Img.rect(s,x,y,w,w,c)
    def go(s,*xy,c=INK,w=1,soft=False): s.path(list(zip(xy[::2],xy[1::2])),None,c,False,soft,w)
    def box(s,x,y,w,h,o=INK,f=BG,cut=0): r,b=x+w-1,y+h-1; k=cut; s.path([(x+k,y),(r-k,y),(r,y+k),(r,b-k),(r-k,b),(x+k,b),(x,b-k),(x,y+k)] if k else [(x,y),(r,y),(r,b),(x,b)],f,o)
    def rect(s,x,y,w,h,c): s.path([(x,y),(x+w-1,y),(x+w-1,y+h-1),(x,y+h-1)],c,c)
    def disc(s,x,y,r,f=BG,line=INK,tall=1): r*=1.08; s.path([(x+r*math.cos(i*math.pi/4),y+tall*r*math.sin(i*math.pi/4)) for i in range(8)],f,line,soft=True)
def vector(cells,w,h):
    """One person in every state as a single row of drawings."""
    all=[''.join(p) for c in cells for p in c]; ids={p:f'p{i}' for i,p in enumerate(dict.fromkeys(p for p in all if len(p)>60 and all.count(p)>1))}
    body=''.join(f'<g transform="translate({i*w+.5:g} .5)">'+''.join(f'<use href="#{ids[p]}"/>' if p in ids else p for p in map(''.join,c))+'</g>' for i,c in enumerate(cells) if any(c))
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{len(cells)*w}" height="{h}" viewBox="0 0 {len(cells)*w} {h}" fill="none" stroke="{INK}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><defs>'+''.join(f'<g id="{i}">{p}</g>' for p,i in ids.items())+'</defs>'+body+'</svg>\n'
class LineArt:
    fine=F; cell=(48*F,48*F); frames=2; looks=8; SAY=(15,9)
    PLATE=dict(boss=(4,38,40,9),bossTower=(21,35,27,9),helper=(2,38,34,9),helperTower=(17,38,27,8),rest=(5,38,38,9),meet=(0,39,22,9))
    def look(s,p,i):
        a=ACCENT[p]; tone=dict(i=INK,g=BG,a=a); mcp=i=='mcp'; hair,shirt,cut,top=('a' if p in('xai','open') else 'g','g','short','mcp') if mcp else WEAR[p][i]
        return SimpleNamespace(who=p,a=a,hair=tone[hair],shirt=tone[shirt],cut=cut,top=top,mcp=mcp,i=0 if mcp else i,beard=not mcp and i and p!='xai' and PEOPLE[(i-1+FIRST[p])%9][3]=='beard',glasses=not mcp and i and p!='xai' and PEOPLE[(i-1+FIRST[p])%9][3]=='glasses')
    # ---- people, around the middle of the head
    def person(s,g,L,x,y,side,shut):
        g.o=(x,y); a,h,cut=L.a,L.hair,L.cut; line=INK if h!=INK else BG
        if L.who=='google': g.disc(0,-1,28,BG,a)
        # hair behind
        if side:
            if cut=='long': g.path([(-8,-20),(-24,-12),(-25,34),(-10,36),(-2,8)],h,soft=True)
            if cut=='bob': g.path([(-8,-20),(-25,-14),(-26,22),(-10,20),(-2,6)],h,soft=True)
            if cut=='pony': g.path([(-10,-16),(-30,-14),(-33,18),(-24,34),(-18,6)],h,soft=True)
            if cut=='bun': g.disc(-18,-16,8,h)
            if cut=='curly': [g.disc(q,r,8,h) for q,r in((-17,10),(-20,-2),(-15,-14),(-3,-20),(9,-18))]
        else:
            if cut=='long': g.path([(-14,-24),(-30,-4),(-24,42),(24,42),(30,-4),(14,-24)],h,soft=True)
            if cut=='bob': g.path([(-14,-24),(-32,-2),(-24,24),(24,24),(32,-2),(14,-24)],h,soft=True)
            if cut=='pony': g.path([(8,-18),(34,-16),(33,14),(26,36),(18,8)],h,soft=True)
            if cut=='bun': g.disc(0,-25,9,h)
            if cut=='curly': [g.disc(q,r,8,h) for q,r in((-19,8),(19,8),(-21,-4),(21,-4),(-16,-16),(16,-16),(-6,-22),(6,-22))]
        s.clothes(g,L,side)
        if L.who=='open' : g.path([(-10,-26),(-25,-22),(-26,20),(-10,26),(10,24),(20,18),(17,-20),(8,-27)] if side else [(-12,-27),(-27,-18),(-26,18),(-12,26),(12,26),(26,18),(27,-18),(12,-27)],a,soft=True)
        g.disc(1 if side else 0,1,17 if L.who!='open' else 15,BG,tall=1.08)
        if side: g.path([(17 if L.who!='open' else 15,0),(21,6),(16,8)],BG,close=False)
        if L.who!='open':
            fringe=[(17,-6),(9,-12),(1,-8),(-4,2),(-5,14),(-14,15)] if side else [(18,0),(15,-7),(6,-9),(-14,-10),(-17,1)] if cut!='swept' else [(18,2),(15,-10),(4,-12),(-10,0),(-18,2)]
            g.path([(-20,6),(-22,-12),(-9,-22),(9,-22),(20,-14)]+fringe if side else [(-20,-14),(-9,-22),(9,-22),(20,-14)]+fringe,h,soft=True)
        elif cut in('long','braids'): [g.path([(q,12),(q+7,12),(q+6,34),(q+1,34)],INK) for q in((6,) if side else (-17,10))]
        if cut=='braids' and L.who!='open': [[g.disc(q,12+i*8,5,h) for i in range(3)] and g.rect(q-3,34,6,3,a if h!=a else INK) for q in((-12,) if side else (-20,20))]
        eyes=(9,) if side else (-7,7)
        if L.beard: g.path([(-2,8),(8,10),(17,9),(14,20),(4,21)] if side else [(-15,7),(-6,10),(6,10),(15,7),(11,21),(-11,21)],INK if h==BG else h,soft=True)
        elif not side: g.go(-3,11,0,12,3,11)
        else: g.go(12,11,15,10)
        if L.who!='xai':
            for q in eyes: g.go(q-3,4,q,6,q+3,4,w=2) if shut else g.path([(q-1,1),(q+1,1),(q+1,5),(q-1,5)],INK)
            if L.glasses: [g.disc(q,3,5.5,None) for q in eyes]; g.go(3,2,-6,1) if side else g.go(-2,3,2,3)
        s.hat(g,L,side); g.o=(0,0)
    def clothes(s,g,L,side):
        a,c,top=L.a,L.shirt,L.top; k=a if c!=a else BG
        g.path([(-8,18),(-16,27),(-18,66),(12,66),(13,36),(6,20)] if side else [(-8,18),(-8,23),(-22,27),(-28,37),(-28,66),(28,66),(28,37),(22,27),(8,23),(8,18)],c)
        if top=='stripe': [g.go(-17 if side else -27,y,12 if side else 27,y,c=k,w=3) for y in(37,46,55)]
        if top=='vest': g.path([(4,22),(12,36),(12,65),(4,65)] if side else [(-7,24),(7,24),(5,65),(-5,65)],k)
        if top=='bow': g.path([(6,28),(14,23),(14,33)],a if c!=a else BG) if side else g.path([(0,29),(-9,24),(-9,34),(0,29),(9,24),(9,34)],a if c!=a else BG)
        if top=='scarf': g.path([(-12,20),(10,20),(12,28),(-14,29)] if side else [(-13,20),(13,20),(15,29),(-15,29)],k); g.box(4 if side else 5,28,7,16,INK,k)
        if top=='plain': g.path([(2,20),(9,30),(9,21)] if side else [(-8,21),(0,31),(8,21)],BG)
        if top=='mcp': # a safety vest: broad straps, a bright band
            [g.path(p,a) for p in([[(-13,24),(-3,20),(1,65),(-17,65)]] if side else [[(-22,28),(-11,25),(-8,65),(-24,65)],[(22,28),(11,25),(8,65),(24,65)]])]; g.box(-17 if side else -28,46,30 if side else 57,7,INK,INK)
        elif not side: g.go(-18,44,-18,65,c=INK if c!=INK else BG); g.go(18,44,18,65,c=INK if c!=INK else BG)
    def helmet(s,g,side,c,stripe):
        g.path([(-22,-8),(-21,-22),(-9,-32),(9,-32),(21,-22),(22,-8)],c); g.path([(-4,-31),(4,-31),(4,-9),(-4,-9)],stripe); g.box(-24 if side else -27,-11,55,5,INK,c)
    def hat(s,g,L,side):
        a,v,p=L.a,L.i%2,L.who
        if L.mcp and p!='google': s.helmet(g,side,*((a,INK) if p in('anthropic','other') else (INK,a)))
        if p=='anthropic' and not L.mcp:
            if v: g.path([(-21,-7),(-20,-24),(-6,-31),(6,-31),(20,-24),(21,-7)],a,soft=False); g.box(-23,-13,46,8,INK,a); [g.go(x,-11,x,-7,c=BG) for x in range(-18,20,6)]; g.disc(0,-32,3,INK)
            else: g.path([(-26,-8),(-30,-22),(-6,-31),(24,-29),(28,-12),(14,-9)],a,soft=True); g.go(0,-28,2,-33,w=2)
        if p=='openai':
            t=-32 if L.mcp else -27; g.go(-2,-2,-4,t,4,t,2,-2,c=a,w=3) if side else g.go(-22,2,-25,t-1,25,t-1,22,2,c=a,w=3,soft=True)
            [g.box(x,-4,w,16,INK,a,2) for x,w in(((-6,12),) if side else ((-26,9),(18,9)))]
            if v: g.go(*((2,12,6,17,15,15) if side else (-22,12,-18,18,-6,17)),c=a,w=2)
        if p=='google':
            if L.mcp: g.path([(-17,-8),(-15,-20),(-6,-24),(6,-24),(15,-20),(17,-8)],INK); g.rect(-3,-23,6,13,a); g.box(-19,-10,42 if side else 39,4,INK,INK)
            g.go(-23,-6,-20,-17,-12,-23,c=INK,w=2,soft=True)
            if v or L.mcp: g.go(0,-29,0,-31,c=a); g.disc(0,-32,2.5,a)
            else: g.box(-6,-33,13,5,a,a)
        if p=='xai':
            if not L.mcp: g.path([(-20,-10),(-22,-27),(-12,-20),(0,-33),(12,-20),(22,-27),(20,-10)],a)
            g.path([(-6,-3),(20,-3),(21,6),(-6,6)] if side else [(-19,-3),(19,-3),(17,7),(3,7),(0,4),(-3,7),(-17,7)],BG if v else INK); g.go(*((4,1,16,1) if side else (-13,1,13,1)),c=INK if v else BG,w=2)
        if p=='open' and not L.mcp:
            for x in((-8,) if side else (-17,17)): g.disc(x,-24,6,a) if v else g.path([(x-7,-18),(x-3 if x<0 else x+3,-34),(x+7,-20)],a)
            g.go(*((12,-16,16,-6) if side else (-13,-12,0,-17,13,-12)),c=BG,soft=not side)
        if p=='other' and not L.mcp: g.path([(-18,-10),(-15,-28),(15,-28),(18,-10)],a); g.rect(-17,-15,34,4,BG if v else INK); g.box(-29,-11,59,5,INK,a,2)
        if p=='desk': g.disc(-12 if side else 0,-25,9,a); g.box(2 if side else 10,42,12,6,INK,INK)
    # ---- signs
    def bubble(s,g,x,y,st,f,a,left=False):
        g.cut(); g.o=(x,y); asks=kin(st)=='asks'
        fill,edge,ink={'input':(INK,INK,BG),'alert':(a,a,BG),'error':(BG,a,a)}.get(st,(BG,INK,INK))
        if st=='thinking':
            g.path([(7,29),(-3,29),(-3,12),(8,13),(6,0),(22,-2),(26,7),(34,2),(41,8),(37,14),(45,16),(43,29),(33,29)],BG,soft=True); g.disc(5,32,2.5); [g.disc(12+i*8,16,2.2,INK) for i in range(3-2*f)]; g.o=(0,0); return
        tail=[(33,28),(37,37),(24,28)] if left else [(15,28),(3,37),(6,28)]; y-=2*f if asks else 0; g.o=(x,y)
        g.path([(4,0),(35,0),(39,4),(39,24),(35,28)]+tail+[(4,28),(0,24),(0,4)],fill,edge); go=lambda *q,**k: g.go(*q,c=ink,w=3,**k)
        if st=='question': go(14,9,15,4,20,4,27,6,25,14,19,14,19,18,soft=True); go(19,23,19,24)
        if st=='input': go(9,8,16,14,9,20); go(20,21,30,21)
        if st=='alert': go(20,6,20,16); go(20,22,20,23)
        if st=='done': go(11,15,17,21,29,8)
        if st=='error': go(13,8,26,21); go(26,8,13,21)
        if st=='idle': go(13,8,26,8,13,21,26,21)
        g.o=(0,0)
    def zz(s,g,x,y,f,c=INK): g.cut(); [g.go(x+a,y+b,x+a+n,y+b,x+a,y+b+n,x+a+n,y+b+n,w=2,c=c) for a,b,n in((0,16-2*f,9),(14,2-2*f,13))[:2-f]]
    def says(s):
        """The bubbles for who sits on the right: mirrored, with the sign the right way."""
        d={}
        for st in('question','input','done','idle'): g=Pen(42,39); s.bubble(g,1,1,st,0,INK,True); d['say.'+st]=g
        for st in('thinking','question','input','alert','done','idle','error'): g=Pen(42,39); s.bubble(g,1,1,st,0,INK); d['legend.'+st]=g
        return d
    # ---- furniture and views
    def screen(s,g,x,y,w,h,st,f,a):
        g.cut(); k=kin(st); g.box(x,y,w,h,INK,a if k=='asks' else BG,2)
        if k=='idle': return g.go(x+6,y+h//2,x+10,y+h//2,c=DIM,w=2)
        if k=='error': return g.go(*(v for i in range(6) for v in(x+7+i*(w-14)/5,y+h/2+(-5,5)[i%2])),c=a,w=2)
        for i,n in enumerate((.65,.4,.75)[:(h-8)//8]): j=y+8+i*8; n=(n,.75,.45)[(i+f)%3] if st=='working' else n; g.go(x+7,j,x+7+(w-14)*n,j,c=BG if k=='asks' else a if i%2==0 else INK,w=2)
    def arm(s,g,x,y,L,f): g.path([(x,y),(x+2,y-32-2*f),(x+10,y-32-2*f),(x+10,y+2)],L.shirt); g.disc(x+6,y-38-2*f,6)
    def reach(s,g,x,y,L,f): u=2*f; g.path([(x-5,y+6),(x+2,y-2),(x+23,y+9),(x+24,y-16-u),(x+31,y-16-u),(x+32,y+20),(x+24,y+21)],L.shirt); g.disc(x+28,y-21-u,5)
    def draw(s,who,kind,look,st,f,view='tower'):
        g=Pen(*s.cell); L=s.look(who,look); a=L.a; shut=st=='idle'; nod=2*f if shut else 0; tap=3*f if st=='working' else 0; big=kind=='boss'
        g.scale(.8 if kind=='helper' else 1)
        if kind=='rest':
            g.box(14,66,116,50,INK,BG,8); g.cut(); s.person(g,L,72,48+nod,False,True); g.cut()
            for x in(58,74): g.path([(x,100),(x+13,100),(x+12,134),(x+1,134)],BG); g.path([(x-2,134),(x+12,134),(x+12,142),(x-2,142)],INK)
            g.box(26,108,31,22,INK,BG,4); g.box(88,108,31,22,INK,BG,4); [g.box(x,86,20,50,INK,BG,7) for x in(6,118)]; g.go(12,136,12,142); g.go(132,136,132,142); s.zz(g,104,24,f); return g
        if kind=='meet':
            g.box(3,96,5,47); g.box(5,133,34,5); g.go(35,138,35,142); s.person(g,L,33,68+nod,True,shut); g.cut(); s.reach(g,32,101,L,f) if st=='alert' else s.sleeve(g,L,33,68,tap)
            st=='working' or s.bubble(g,*s.SAY,st,f if st=='thinking' else 0,a); return g
        if view=='office' and who=='desk':
            g.path([(34,100),(66,100),(64,142),(36,142)],BG); g.go(50,112,50,142); s.person(g,L,50,46+nod,False,shut); g.cut()
            if st=='alert': s.arm(g,74,84,L,f)
            else: g.box(66,72,26,32,INK,BG,2); g.box(74,69,10,6,INK,a); [g.go(71,82+i*7,71+(16,10,14)[(i+tap)%3],82+i*7,w=2) for i in range(3)]; g.disc(66,94,4.5)
            bx,by=84,18
        elif view=='office':
            s.person(g,L,50,54+nod,False,shut); g.cut(); g.box(8,103,126,40); g.box(3,97,136,7,INK,BG,1); g.box(54,115,34,8,INK,a); g.go(8,136,133,136,c=DIM)
            if L.mcp: g.path([(4,96),(13,68),(22,96)],BG); g.path([(7,87),(10,78),(16,78),(19,87)],a); g.go(2,96,24,96,w=2) # a traffic cone
            if big: g.go(112,90,112,97,w=3); g.go(103,97,121,97,w=2)
            else: g.go(84,96,132,96,w=3)
            s.screen(g,*((88,58,48,33) if big else (88,65,42,31)),st,f,a); g.cut()
            s.arm(g,72,92,L,f) if st=='alert' else g.disc(66,95-(tap or 0),4.5); g.disc(38,95-(3-tap if st=='working' else 0),4.5); bx,by=90,16 if big else 23
        else:
            g.box(3,82,5,38,INK,BG,1); g.box(5,120,34,5,INK,BG,1); g.go(21,125,21,140,w=2); g.go(8,142,34,142,w=2); y=45+nod
            g.path([(16,y+62),(44,105),(57,107),(59,136),(50,136),(48,119),(20,120)],BG); g.path([(49,136),(60,136),(68,142),(49,142)],INK); s.person(g,L,34,y,True,shut); g.cut()
            g.box(56,98,82,5); g.go(76,103,76,142); g.go(133,103,133,142)
            if L.mcp: g.box(86,124,38,18,INK,a,2); g.box(97,118,16,7,INK,None); g.box(101,128,8,6,INK,BG) # a toolbox
            elif big: g.box(104,103,24,22); g.go(112,113,120,113,w=2)
            if big: g.go(108,87,108,98,w=3); g.go(99,97,117,97,w=2)
            else: g.go(80,96,128,96,w=3)
            s.screen(g,*((82,52,52,36) if big else (86,64,42,31)),st,f,a); g.cut(); s.reach(g,33,78,L,f) if st=='alert' else s.sleeve(g,L,34,y,tap); bx,by=62,13 if big else 16
        if shut: s.zz(g,bx+6,by+4,f)
        elif st!='working': s.bubble(g,bx,by,st,f,a)
        return g
    def sleeve(s,g,L,x,y,tap): g.path([(x-6,y+34),(x+2,y+31),(x+9,y+44),(x+24,y+47-tap),(x+24,y+54-tap),(x+4,y+53)],L.shirt if L.top!='mcp' else BG); g.disc(x+27,y+50-tap,4.5)
# ---- rooms
SKY=dict(dawn='#2b2433',morning='#1d3139',afternoon='#1b2c42',dusk='#38221f',evening='#241d3a',night='#131832',latenight='#0a0c16')
def dots(g,row,y): [Img.rect(g,i*F,(y+dy)*F,2,2,DIM) for dy in(0,4) for i,ch in enumerate(row if not dy else row[4:]+row[:4]) if ch=='#']
def orb(g,p,x,y,r):
    kind,_=BODY[p]; g.disc(x,y,r,SKY[p] if kind!='moon' else INK)
    if kind=='crescent': g.disc(x,y,r,INK); g.disc(x+r//2,y-r//6,r-1,SKY[p],SKY[p])
    if kind=='sun' and r>10: [g.go(*(v for q in(r+5,r+11) for v in(x+q*math.cos(i*math.pi/4),y+q*math.sin(i*math.pi/4)))) for i in range(8)]
def sky(p):
    w,h=960,432; g=Pen(w,h,SKY[p]); r=random.Random(3); soft=mix(SKY[p],INK,.45); soft=hexs(soft); orb(g,p,36,h-round(BODY[p][1]*1.3),18); x=0
    if p in('evening','night','latenight'): [Img.rect(g,r.randrange(w),r.randrange(4,h-90),2,2,INK) for _ in range(dict(evening=30,night=110,latenight=70)[p])]
    else: [g.path([(a,b),(a+4,b-10),(a+14,b-9),(a+22,b-18),(a+34,b-9),(a+46,b-9),(a+48,b)],SKY[p],soft,soft=True) for a,b in((130,250),(290,190),(470,280),(640,215),(820,260))]
    while x<w: # houses and blocks, outlines only
        n=min(r.randrange(26,54),w-x); b=r.randrange(12,24) if x<70 else r.randrange(26,76); g.box(x,h-b,n+1,b+4,soft,SKY[p])
        for i in range(x+8,x+n-8,11):
            for j in range(h-b+9,h-6,13):
                if r.random()<dict(dusk=.4,evening=.6,night=.35,latenight=.05).get(p,.2): Img.rect(g,i,j,4,5,INK if p in('dusk','evening','night') else soft)
        x+=n
    return g
def window(g,p): g.box(0,12,72,78,INK,BG); g.box(5,17,62,68,INK,SKY[p]); orb(g,p,50,min(50,44-BODY[p][1]//9),8); g.path([(5,84),(5,66),(18,66),(18,56),(34,56),(34,70),(50,70),(50,62),(66,62),(66,84)],BG); g.go(36,17,36,84); g.box(0,90,72,5)
def board(g): g.box(0,18,102,60,INK,BG,2); [g.go(12,32+i*11,12+n,32+i*11,w=2) for i,n in enumerate((30,20,26,16))]; [g.box(x,67-h,9,h+1) for x,h in((56,12),(69,22),(82,33))]
def picture(g): g.box(0,20,66,54); g.box(5,25,56,44); g.path([(6,68),(24,42),(36,58),(43,50),(59,68)],BG,close=False); g.disc(46,37,5)
def door(g): g.box(0,8,60,100); g.box(5,13,50,95); g.box(13,22,34,30); g.box(13,62,34,34); g.disc(50,60,2.5,INK)
def clock(g): g.disc(21,44,19); g.go(21,44,21,31,w=2); g.go(21,44,30,48,w=2); [g.go(21+16*x,44+16*y,21+18*x,44+18*y) for x,y in((0,1),(0,-1),(1,0),(-1,0))]
def shelf(g):
    g.box(0,12,96,96); r=random.Random(4)
    for y in(43,75,107):
        x=6
        while x<80:
            n=r.choice((7,8,10)); t=r.choice((17,20,23)); r.random()<.85 and g.box(x,y-t,n,t+1,INK,INK if r.random()<.2 else BG); x+=n+(8 if r.random()<.25 else 0)
        g.go(0,y,95,y)
class Sheet(Pen):
    """A wide sheet for a room's scene, which wraps from left to right so that its tile joins. d l m: faint to clear, all darker than any line in front."""
    def __init__(s,h,G,t): super().__init__(288,h,t['a']); s.G=G; s.__dict__.update(t); s.bg=t['a']
    def px(s,x,y,c): super().px(x%s.w,y,c)
    def bx(s,x,y,w,h,c=None,cut=0): s.box(x,y,w,h,c or s.l,s.bg,cut)
    def g_(s,*q,c=None): s.go(*q,c=c or s.l)
    def circ(s,x,y,r,c=None,f=None):
        n=max(12,int(r)); s.path([(x+r*math.cos(i*2*math.pi/n),y+r*math.sin(i*2*math.pi/n)) for i in range(n)],f,c or s.l)
def drafts(s):
    s.path([(24,54),(70,20),(116,54)],s.bg,s.m); s.bx(32,54,76,54,s.m); s.bx(60,76,20,32); s.bx(40,64,14,14); s.bx(88,64,14,14); s.g_(47,64,47,78); s.g_(95,64,95,78)
    s.g_(32,118,108,118); s.g_(32,114,32,122); s.g_(108,114,108,122); s.g_(124,20,124,108); s.g_(120,20,128,20); s.g_(120,108,128,108)
    s.bx(152,24,108,78,s.m); s.g_(200,24,200,66,152,66); s.g_(200,80,200,102); s.g_(260,66,226,66); s.go(226,66,226,80,c=s.l); s.path([(200,80),(210,76),(214,66)],None,s.l,False,True); s.bx(162,34,26,14); s.bx(216,34,30,18); s.circ(234,86,8)
    s.g_(152,112,260,112); s.g_(152,108,152,116); s.g_(260,108,260,116)
def glass(s):
    for x in(0,144):
        s.path([(x+8,48),(x+72,10),(x+136,48)],None,s.m,False); s.g_(x+8,48,x+8,s.G,c=s.m); s.g_(x+136,48,x+136,s.G,c=s.m); s.g_(x+8,48,x+136,48); [s.g_(x+q,round(48-38*(1-abs(q-72)/64)),x+q,s.G) for q in(40,72,104)]; s.g_(x+8,92,x+136,92)
    for x,b,n in((56,132,62),(198,132,54),(122,132,38),(250,132,44)):
        y=b-n; s.g_(x,b,x,y,c=s.m); [s.path([(x,y+q),(x+d*12,y+q-14),(x+d*26,y+q-8),(x+d*13,y+q-2)],s.bg,s.m,soft=True) for q in(4,20) for d in(-1,1)]; s.bx(x-9,b-10,18,16,s.m)
def starchart(s):
    for r in(18,36,54): s.circ(76,66,r)
    s.g_(14,66,138,66); s.g_(76,6,76,126); [s.circ(76+r*math.cos(a),66-r*math.sin(a),4,s.m,s.m if r==36 else s.bg) for r,a in((18,.7),(36,2.3),(54,5.6))]
    def con(*p): s.g_(*[v for q in p for v in q]); [s.circ(x,y,3,s.m,s.m) for x,y in p]
    con((160,34),(178,24),(196,36),(214,30),(226,52),(250,56),(252,36),(226,32)); con((164,100),(184,84),(204,96),(224,82),(246,98))
    [(s.g_(x-3,y,x+3,y),s.g_(x,y-3,x,y+3)) for x,y in((150,62),(188,60),(270,22),(272,78),(146,14),(208,112))]
def rocketplan(s):
    [s.go(x,0,x,s.G,c=s.d) for x in range(0,288,24)]; [s.go(0,y,288,y,c=s.d) for y in range(14,s.G,24)]
    s.path([(30,62),(50,40),(150,40),(190,62),(150,84),(50,84)],s.bg,s.m); s.g_(150,40,150,84); s.g_(86,40,86,84); s.circ(118,62,10,s.m,s.bg); s.path([(50,40),(28,20),(64,20),(84,40)],s.bg,s.m); s.path([(50,84),(28,104),(64,104),(84,84)],s.bg,s.m); s.path([(34,54),(16,50),(16,74),(34,70)],s.bg,s.m)
    s.g_(30,114,190,114); s.g_(30,110,30,118); s.g_(190,110,190,118); s.circ(238,58,24,s.m,s.bg); s.circ(238,58,14); s.circ(238,58,4,s.m); s.g_(206,58,270,58); s.g_(238,26,238,90)
def circuit(s):
    for a in((0,22,40,22,52,34,110,34),(170,34,200,34,212,22,288,22),(0,62,70,62),(174,50,230,50,242,62,288,62),(0,104,36,104,54,86,100,86,110,76),(170,76,196,76,222,104,288,104),(138,0,138,26),(138,84,138,118,84,118)): s.g_(*a)
    s.bx(110,26,60,58,s.m); [(s.bx(x,20,6,6),s.bx(x,84,6,6)) for x in(118,137,156)]; s.circ(122,38,3); s.g_(128,62,152,62); s.g_(128,70,146,70)
    s.bx(22,54,30,16,s.m); [s.g_(x,54,x,70) for x in(30,37,44)]; s.g_(252,92,252,116,c=s.m); s.g_(258,92,258,116,c=s.m); s.path([(252,104),(258,104)],None,s.bg)
    [s.circ(x,y,4,s.m,s.bg) for x,y in((84,118),(54,86),(230,50),(212,22),(52,34),(70,62))]
def skyline(s):
    for x,y,w,k in((0,70,34,0),(34,40,30,1),(64,84,28,0),(92,26,34,2),(126,62,30,0),(156,48,26,1),(182,78,36,0),(218,34,30,3),(248,58,40,0)):
        s.bx(x,y,w+1,s.G-y+2,s.m); [s.bx(x+6+i*10,y+10+j*16,5,7) for i in range((w-6)//10) for j in range((s.G-y-20)//16) if (x+i*3+j*5)%4]
        if k==1: s.path([(x,y),(x+w//2,y-18),(x+w,y)],s.bg,s.m)
        if k==2: s.bx(x+8,y-8,18,9,s.m); s.g_(x+17,y-8,x+17,y-22)
        if k==3: s.g_(x+15,y,x+15,y-16); s.g_(x+10,y-8,x+20,y-8)
    s.circ(200,22,10)
def awning(s):
    s.g_(0,6,288,6,c=s.m); s.g_(0,30,288,30)
    for x in range(0,288,24): s.g_(x,6,x,30); s.path([(x,30),(x+4,44),(x+20,44),(x+24,30)],None,s.m,False,True); x%48 or [s.g_(x+q,6,x+q,36) for q in(6,12,18)]
    s.bx(24,58,92,50,s.m); s.g_(70,58,70,108); s.bx(40,88,16,12); s.path([(56,90),(62,90),(62,97),(56,97)],None,s.l); [s.path([(q,84),(q-3,79),(q+3,75),(q,70)],None,s.l,False,True) for q in(45,51)]; s.path([(80,100),(104,100),(99,88),(85,88)],None,s.l)
    s.bx(144,56,40,s.G-56,s.m); s.bx(150,64,28,30); s.circ(177,106,2)
    s.circ(196,62,9,s.m); s.g_(196,62,196,56); s.g_(196,62,200,62); s.bx(121,56,19,22,s.m); s.g_(123,74,128,66,132,72,135,68,138,74)
    s.bx(208,60,56,40,s.m); [s.g_(216,y,216+n,y) for y,n in((70,24),(78,32),(86,18))]; s.circ(252,74,5); s.g_(222,60,236,48,250,60)
def pinups(s):
    s.bx(8,10,272,98,s.m,4)
    def pin(x,y,w,h): s.bx(x,y,w,h,s.m); s.circ(x+w/2,y+4,2,s.m,s.m)
    pin(22,20,54,40); s.g_(30,50,42,38,52,44,68,30); pin(90,26,36,48); [s.g_(96,y,96+n,y) for y,n in((38,22),(46,16),(54,24),(62,12))]
    pin(146,18,56,44); [s.bx(154+i*12,54-n,8,n) for i,n in enumerate((10,18,14,26))]; pin(218,28,46,46); s.circ(241,54,14); s.g_(241,54,241,40); s.g_(241,54,253,61)
    pin(30,70,40,28); s.g_(38,84,60,84); s.g_(38,90,54,90); pin(150,72,48,28); s.g_(158,90,170,80,180,88,190,78)
SCENES=dict(zip(ROOMS,(drafts,glass,starchart,rocketplan,circuit,skyline,awning,pinups)))
def lines(kind,c):
    """An office floor in thin lines."""
    m=ground('plank' if kind=='check' else kind,BG,c); g=Img(m.w*F,m.h*F,BG); c=hx(c)
    for y,row in enumerate(m.b):
        for x,q in enumerate(row):
            if q==c: across=any(row[n%m.w]==c for n in(x-1,x+1)); down=any(m.b[n%m.h][x]==c for n in(y-1,y+1)); across and g.rect(x*F,y*F+1,F,1,c); down and g.rect(x*F+1,y*F,1,F,c)
    return g
def props():
    d={}; P=lambda k,w,h,c=None: d.setdefault(k,Pen(w*F,h*F,c))
    for k,m in badges(INK).items():
        g=d[k]=Img(9*F,9*F); [g.rect(i*F,j*F,F,F,c) for j,r in enumerate(m.b) for i,c in enumerate(r) if c[3]]
    for p,scene in SCENES.items():
        a=ACCENT.get(p,'#9fb0a4'); t=dict(a=hx(BG),d=mix(BG,a,.12),l=mix(BG,a,.24),m=mix(BG,a,.38))
        g=d['room.'+p]=Sheet(46*F,46*F-1,t); scene(g); g.rect(0,46*F-1,288,1,t['m']); d['floor.'+p]=lines(KIND['lineart'][p],t['l'])
        g=d['level.'+p]=Sheet(FLOOR,FLOOR-10,t); scene(g); Img.rect(g,0,FLOOR-10,288,10,BG); g.rect(0,FLOOR-10,288,1,DIM); g.rect(0,FLOOR-1,288,1,INK)
    g=P('wallTile',8,WALL//F,BG); g.rect(0,WALL-8,24,1,DIM); g.rect(0,WALL-1,24,1,INK); dots(P('floorTile',8,8,BG),'.#......',1)
    for p in PHASES: d['skyTile.'+p]=sky(p); window(P('window.'+p,25,WALL//F),p)
    g=d['level.dev']=Pen(24*F,FLOOR,BG) # the basement: a wiring drawing
    for y,x in((18,18),(39,48),(60,30)): g.rect(0,y,x,1,DIM); g.rect(x,y,1,21,DIM); g.rect(x,y+21,72-x,1,DIM); g.disc(x,y,3,BG,DIM)
    g.box(6,93,24,30,DIM); g.box(45,99,18,24,DIM); g.rect(30,108,15,1,DIM)
    g.rect(0,6,72,1,INK); g.rect(0,FLOOR-10,72,1,INK); g.rect(0,FLOOR-1,72,1,INK)
    d['room.dev']=backed(g,10,DIM); d['floor.dev']=lines('slab',DIM)
    dots(P('earth',8,8,BG),'#...#...',3)
    g=P('ground',16,8,BG); g.rect(0,0,48,1,INK); g.go(6,10,22,10,c=DIM); g.go(30,16,40,16,c=DIM)
    g=P('lift',LIFT//F,FLOOR//F,BG); g.box(3,30,54,120); g.box(7,35,46,115); g.go(30,35,30,149); g.path([(22,20),(38,20),(30,10)],INK); g.go(24,88,24,98); g.go(36,88,36,98)
    g=P('roof',64,22); g.box(0,55,192,11); g.box(18,18,34,37); g.box(14,11,42,8); g.box(84,38,50,17); g.go(90,44,128,44); g.go(164,4,164,55); g.go(152,12,176,12); g.go(156,20,172,20)
    for k,w,f in(('board',34,board),('art',22,picture),('door',20,door),('clock',14,clock),('shelf',32,shelf)): f(P(k,w,WALL//F))
    g=P('plant',19,28); g.go(28,58,28,20); [g.path([(28,b),(28+q*4,b-14),(28+q*24,b-20),(28+q*22,b-4)],BG,soft=True) for q,b in((-1,54),(1,50),(-1,38),(1,34))]; g.path([(28,26),(18,14),(28,0),(38,14)],BG,soft=True); g.path([(14,62),(42,62),(38,83),(18,83)],BG); g.box(11,56,35,7)
    g=P('coffee',34,31); g.box(2,54,98,39); g.box(0,48,102,7); g.go(51,55,51,92); g.box(4,1,13,47); g.box(4,1,48,11); g.box(4,42,48,6); g.disc(44,6,2); g.go(24,15,38,15,w=2); g.path([(23,18),(39,18),(43,40),(19,40)],BG); g.path([(22,27),(40,27),(42,39),(20,39)],INK); g.path([(40,21),(49,21),(48,33),(42,33)],close=False,w=2); [g.path([(x,34),(x+14,34),(x+12,48),(x+2,48)],BG) for x in(60,82)]; g.go(64,28,66,23,64,18); g.go(86,28,88,23,86,18)
    g=P('game',22,36); g.box(3,0,60,108,INK,BG,3); g.box(9,6,48,11); g.box(9,23,48,34); g.path([(22,48),(33,32),(44,48)],BG); g.go(33,28,33,25,w=2); g.box(3,64,60,12); g.go(18,64,18,58); g.disc(18,57,3,INK); [g.disc(x,70,2.5) for x in(36,46)]; g.box(22,84,22,16)
    g=P('snackbar',46,32); g.box(3,54,132,42); [g.go(x,61,x,95,c=DIM) for x in range(14,132,12)]; g.box(0,48,138,7); g.box(5,8,74,41,INK,BG,3); g.go(5,28,78,28)
    [g.path([(x,27),(x+2,17),(x+12,17),(x+14,27)],BG) for x in(12,34,56)]; [g.disc(x,41,6) for x in(20,42,63)]; [g.disc(x,41,2) for x in(20,42,63)]; g.box(88,22,20,27,INK,BG,3); g.box(86,17,24,6); g.disc(95,40,4); g.disc(101,31,4); g.path([(118,34),(132,34),(130,48),(120,48)],BG)
    g=P('cooler',14,34); g.box(1,40,40,62,INK,BG,2); g.box(6,3,30,37,INK,BG,5); g.go(8,16,33,16); g.disc(16,26,2); g.disc(24,31,2); g.box(8,48,26,18); g.go(15,51,15,56,w=3); g.go(27,51,27,56,w=3)
    g=P('vending',25,37); g.box(1,0,73,111,INK,BG,3); g.box(7,7,44,72); [g.go(7,y,50,y) or [g.box(x,y-15,7,15) for x in(12,25,38)] for y in(29,53,77)]; g.box(56,14,13,18); g.go(59,40,66,40,w=2); g.box(13,88,34,14)
    g=P('beanbag',27,19); g.path([(4,56),(-2,34),(18,20),(26,-4),(48,2),(60,24),(84,36),(76,56)],BG,soft=True); g.go(26,22,40,34,62,32,soft=True)
    g=P('sofa',50,23); g.box(12,0,126,42,INK,BG,8); g.go(75,6,75,36,c=DIM); g.box(16,36,118,24); g.go(75,36,75,60); [g.box(x,24,22,38,INK,BG,7) for x in(0,128)]; [g.go(x,62,x,68,w=3) for x in(8,141)]
    g=P('fountain',28,30); g.go(42,36,42,4); [g.go(42,6,42+d*14,2,42+d*22,30,soft=True) for d in(-1,1)]; g.box(37,36,10,40); g.box(16,34,52,9,INK,BG,2); g.box(0,73,84,17,INK,BG,4); g.go(10,79,74,79,c=DIM)
    g=P('aquarium',36,30); g.box(0,0,108,56,INK,BG,2); g.go(6,9,101,9,c=DIM); [g.path([(x,y),(x+10*d,y-6),(x+22*d,y),(x+10*d,y+6)],BG) or g.go(x,y,x-6*d,y-6,x-6*d,y+6,x,y) for x,y,d in((30,22,1),(78,38,-1))]; g.go(94,52,90,40,96,30,soft=True); g.box(3,55,102,35); g.go(54,60,54,86)
    g=P('lamp',15,34); g.path([(12,3),(32,3),(42,28),(2,28)],BG); g.go(22,28,22,96); g.box(9,95,26,6)
    g=P('cactus',16,28); g.box(17,2,14,64,INK,BG,7); g.go(17,44,6,44,6,22,w=3); g.go(31,34,42,34,42,12,w=3); g.path([(8,62),(40,62),(36,83),(12,83)],BG)
    g=P('pingpong',44,24); g.box(0,36,132,10); g.go(66,36,66,20); g.go(56,20,76,20); [g.disc(x,22,8) or g.go(x,28,x,34,w=3) for x in(24,108)]; g.disc(88,12,3,INK); g.go(12,46,12,71); g.go(119,46,119,71); g.go(12,62,119,62,c=DIM)
    g=P('rack',22,38); g.box(1,0,64,110,INK,BG,2); [(g.box(7,6+i*17,52,13),g.go(13,12+i*17,32,12+i*17,w=2),g.disc(44,12+i*17,1.5,INK),g.disc(52,12+i*17,1.5,INK if i%2 else BG)) for i in range(6)]; g.go(8,110,8,113); g.go(57,110,57,113)
    g=P('bench',42,33); g.box(30,0,64,46,INK,BG,2); [g.go(38+x,9+i*8,38+x+n,9+i*8,w=2) for i,(x,n) in enumerate(((0,26),(8,32),(8,18),(0,34)))]; g.go(62,46,62,56,w=3); g.go(48,56,76,56,w=2); g.box(104,42,13,15); g.go(8,65,8,98); g.box(74,64,46,34); g.go(74,81,119,81); g.go(92,72,102,72,w=2); g.go(92,89,102,89,w=2); g.box(0,58,126,7)
    g=P('table',64,13); g.box(9,17,174,22); g.box(0,11,192,7,INK,BG,1); g.box(90,1,12,11)
    g=P('front',50,14); g.box(4,14,142,28); g.box(0,7,150,8,INK,BG,1); g.box(55,21,40,12,INK,ACCENT['desk']); g.path([(118,7),(118,3),(132,3),(132,7)],BG); return d
READ="ui-monospace, Menlo, monospace"
THEME=dict(id='lineart',name='Line Art',scale=4,
    css={'--bg':BG,'--panel':'#161c19','--panel2':'#232c27','--ink':INK,'--muted':'#bccaba','--line':'#56645a','--accent':'#9b7dff','--accentInk':BG,'--alert':'#ffd75e','--alertInk':BG,'--good':'#9cf0a6','--bad':'#ffa398','--awake':'#ff6b5e'},
    fonts=dict(head=READ,body=READ,bodySize=15),provider={p:dict(main=a,dark='#161c19') for p,a in ACCENT.items()},fps=2,
    office=dict(wall=WALL,wallProps=['window','art','board','door','art','clock','shelf']),tower=dict(floor=FLOOR,lift=LIFT),breakProps=BREAK,
    crew=LineArt(),props=props,phases={p:dict(light=[0,0,0,0]) for p in PHASES})
