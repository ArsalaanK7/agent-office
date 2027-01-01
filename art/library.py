"""The Library: writing desks, open books, quill and ink. One palette of 24 colours, light from the top left, flat planes with one shadow.
The office is seen from the front and a little above: people face us, every top shows as a strip, floors are floors. The tower is seen from the side."""
from crew import *
from crew import SKIN as SKINS
from original import on_wall
from sky import BODY, body, lights, cloud
import functools, random
from extras import BIG, BREAK, brewer, earth, extras
from scenes import backed, ground, rooms
INK,WALNUT,BARK,OAK,PINE,PAPER,VELLUM,SKIN,BRASS,NIGHT,HAZE='#241c1a','#3f2c24','#6b4530','#935f3c','#c4935c','#f4e9d0','#d3bf96','#efc49c','#e3b24e','#1c2333','#bcd6e6'
TINT=dict(anthropic=('#dc8452','#6f3d30'),openai=('#74b08c','#2e5446'),google=('#74a2d4','#304b76'),xai=('#ab8dc8','#53416a'),open=('#8799b0','#323d4d'),other=('#a9a193','#4d4842'),desk=(BRASS,OAK)); HOODIE='#4a5a70'
GREEN,LEAF=TINT['openai'][1],TINT['openai'][0]; SLATE,STONE=TINT['open'][0],TINT['other'][0]
PALETTE=[hx(c) for c in dict.fromkeys([INK,WALNUT,BARK,OAK,PINE,PAPER,VELLUM,SKIN,BRASS,NIGHT,HAZE,HOODIE,*(c for t in TINT.values() for c in t)])]
WALL=42; FLOOR=52
@functools.lru_cache(None)
def near(c): return c if not c[3] else min(PALETTE,key=lambda p: sum(k*(a-b)**2 for k,a,b in zip((3,4,2),p,c)))
def quill(g,x,y,lean=1):
    """A feather with its nib at x, y."""
    for i,(a,w) in enumerate(((0,1),(0,1),(1,2),(1,3),(2,3),(2,3),(3,2),(4,1))): g.rect(x+(a if lean>0 else -a-w+1),y-i,w,1,PAPER if i>1 else VELLUM)
def book(g,x,y,p,h,c,lines=(),mark=None,blot=False):
    """An open book that faces you: pages p wide that dip into the fold, on a cover of colour c. lines: how long each written line is, left page first."""
    b=Img(2*p+5,h+2); f=p+2
    b.rect(1,2,2*p+3,h-1,c)
    for q in(2,f+1): b.rect(q+1,1,p-2,1,PAPER); b.rect(q,2,p,h-3,PAPER); b.rect(q,h-1,p,1,VELLUM)
    b.rect(f,2,1,h-2,VELLUM)
    for i,n in enumerate(lines): b.rect((2 if i<len(lines)//2 else f+1)+1,3+i%(len(lines)//2)*2,min(n,p-2),1,OAK)
    if mark: b.rect(2*p+1,1,2,4,mark)
    if blot: b.rect(f+3,3,3,3,INK); b.px(f+2,4,INK); b.px(f+6,5,INK); b.px(f+4,6,INK)
    b=b.outlined(INK); b.clear(f,0,1,1); g.blit(b,x,y)
def spread(g,x,y,p,h,c,lines=0,mark=None,blot=False):
    """The same book lying open on a desk, seen from the front and a little above. h rows of page, then the cover. lines: how much of the left page is written."""
    b=Img(2*p+5,h+3); f=p+2
    b.rect(1,h+1,2*p+3,1,c)
    for q in(2,f+1): b.rect(q+(q<f),1,p-1,1,PAPER); b.rect(q,2,p,h-1,PAPER); b.rect(q+1,2,p-2,1,OAK)
    b.rect(f,1,1,h,VELLUM); b.rect(3+lines,2,p-2-lines,1,PAPER)
    if mark: b.rect(2*p,1,2,h,mark)
    if blot: b.rect(f+2,1,p-3,2,INK); b.px(f+1,2,INK)
    g.blit(b.outlined(INK),x,y)
def shut(g,x,y,w,c): g.box(x,y,w,5,INK,c); g.rect(x+1,y+3,w-2,1,PAPER)
def bench(g,x,y,w,deep,drawers,top=PINE):
    """Any piece of furniture from the front: the top as a strip, its edge, then the front board down to the floor. drawers: [(x, width)]."""
    g.box(x+1,y+deep+2,w-2,g.h-y-deep-2,INK,OAK); g.box(x,y,w,deep+3,INK,top); g.rect(x+1,y+deep+1,w-2,1,OAK)
    for a,b in drawers: g.rect(x+a,y+deep+4,b,g.h-y-deep-6,BARK)
class Library(Crew):
    O=INK; PANTS,BOOTS=[HOODIE,BARK,'#4d4842',WALNUT],INK; SOFA=(OAK,PINE,BARK,OAK); BUBBLE=dict(fill=PAPER,asks=BRASS,r=TINT['anthropic'][1],g=GREEN); Z=PAPER; WOOD,WD,WL=OAK,BARK,PINE
    BERET=(TINT['anthropic'][0],SKIN); SIGNAL={}; FLOATS=False
    P={'anthropic':(*TINT['anthropic'],BARK,SKINS[1]),'openai':(*TINT['openai'],INK,SKINS[3]),'google':(*TINT['google'],OAK,SKINS[1]),'xai':(*TINT['xai'],PAPER,SKINS[1]),'open':(*TINT['open'],BARK,SKINS[4]),'other':(*TINT['other'],BARK,SKINS[3]),'desk':(*TINT['desk'],BARK,SKINS[1])}
    def tie(s,p): return TINT['google'][1] if p!='google' else TINT['anthropic'][1]
    def look(s,p,i):
        known=(p,i) in s.known; L=super().look(p,i)
        if known or i=='mcp': return L
        n=SKINS.index(L.skin); L.skin=(SKIN,SKIN,PINE,PINE,OAK,BARK)[n]; L.S=(PINE,PINE,OAK,OAK,BARK,WALNUT)[n]; L.shut=(OAK,OAK,BARK,BARK,WALNUT,INK)[n]
        L.c,L.d=(HOODIE,TINT['open'][1]) if p=='open' and i%3!=1 else (TINT['open'][0],HOODIE) if p=='open' else TINT[p]; L.light=PAPER; L.scarf=TINT[p][1]
        if L.top=='vest': L.c,L.d=L.d,L.c # the vest shows the colour, the sleeves are white
        if p=='xai': L.hair=(PAPER,STONE,SLATE)[i%3]
        return L
    def draw(s,*a):
        g=super().draw(*a)
        for r in g.b: r[:]=[near(c) for c in r]
        return g
    def smoke(s,g,x,y,f): pass # trouble here is a spilt inkwell
    # ---- hats anyone might wear: a clerk's green eyeshade, a flat cap, a straw hat
    def hat_openai(s,g,L,v,x,y,w,side,big):
        O=INK; c,d=TINT['openai']; j=y+(2 if big else 1); r=x+w
        if side: g.rect(x+1,j,w-2,2,c); g.rect(r-2,j+1,4,1,O); g.rect(r-4,j+2,6,1,c); g.rect(r-4,j+3,6,1,O); g.px(r+2,j+2,O)
        else: g.rect(x+1,j,w-2,2,c); g.rect(x-1,j+2,w+2,1,c); g.rect(x-1,j+3,w+2,1,O); g.px(x-2,j+2,O); g.px(r+1,j+2,O)
        if v=='twin': g.rect(x+1,j,w-2-(side),1,PAPER)
        if v=='mic': g.rect(x+(3 if side else -1),y+(6 if big else 4),4 if side else 2,1,BRASS); g.px(x+(7 if side else -1),y+(6 if big else 4),O) # a pencil behind the ear
        if v=='big': g.rect(x+1,j+1,w-2-3*side,1,d)
    def hat_google(s,g,L,v,x,y,w,side,big):
        O=INK; c,d=TINT['google']; r=x+w
        g.rect(x+3,y-3,w-6,1,O); g.rect(x+1,y-2,w-2,1,O); g.rect(x+3,y-2,w-6,1,c); g.rect(x,y-1,w,2,c); g.rect(x-1,y-1,1,3,O); g.rect(r,y-1,1,3,O); g.rect(x,y+1,w,1,d); g.rect(x,y+2,w,1,O)
        if side: g.rect(r,y+1,3,1,O); g.rect(r-3,y+2,6,1,c); g.rect(r-3,y+3,6,1,O); g.px(r+3,y+2,O)
        else: g.rect(x+1,y+2,w-2,1,c); g.rect(x+1,y+3,w-2,1,O)
        if v=='aerial': a=x+w//2; g.rect(a-1,y-5,3,2,O); g.px(a,y-4,PAPER)
        if v=='stripe': [g.rect(a,y-1,1,2,PAPER) for a in range(x+2,r-1,3)]
        if v=='lamp': g.rect(x,y+3,2,4,c); g.rect(x+2,y+3,1,4,O); g.rect(x,y+7,2,1,O); side or (g.rect(r-2,y+3,2,4,c),g.rect(r-3,y+3,1,4,O),g.rect(r-2,y+7,2,1,O))
    def hat_xai(s,g,L,v,x,y,w,side,big):
        """Silver hair and dark glasses."""
        ey=y+(4 if side else 6 if big else 5); n=dict(plain=3,goggles=4,slim=3)[v]; t=2 if v=='slim' else 3; g.rect(x+3,y-1,w-6,1,INK); g.rect(x+3,y,w-6,1,L.hair)
        for a in([x+w-5] if side else [x+(2 if big else 1),x+w-(2 if big else 1)-n]): g.rect(a,ey,n,t,INK); g.px(a+1,ey+(t>2),TINT['xai'][0])
        g.rect(x+3,ey,w-7,1,INK) if side else g.rect(x+4,ey,w-8,1,INK)
    def hat_other(s,g,L,v,x,y,w,side,big):
        O=INK; r=x+w; band={'plain':TINT['anthropic'][1],'lamp':GREEN,'stripe':TINT['google'][1],'muffs':PAPER}[v]
        g.rect(x+1,y-4,w-2,1,O); g.rect(x,y-3,1,4,O); g.rect(r-1,y-3,1,4,O); g.rect(x+1,y-3,w-2,2,VELLUM); g.rect(x+1,y-1,w-2,1,band); g.rect(x-2,y,w+4,1,O); g.rect(x-2,y+1,w+4,1,VELLUM); g.px(x-3,y+1,O); g.px(r+2,y+1,O); g.rect(x-2,y+2,w+4,1,O)
        if v=='lamp': g.rect(x+2,y-6,2,5,PAPER); g.rect(x+1,y-6,1,3,O); g.rect(x+2,y-7,2,1,O); g.rect(x+4,y-6,1,2,O)
        if v=='stripe': g.rect(x+1,y-2,w-2,1,band); g.rect(x+1,y-1,w-2,1,PAPER)
    # ---- the bookbinder: a pale apron, a mallet and a screw press
    def dress(s,g,L,cx,x,y,w,side,big): s.work(g,L,cx,y,side,big); s.hat(g,L,x,y,w,side,big)
    def work(s,g,L,cx,y,side,big):
        for a,b,c,d,k in(([(3,9,1,2,BARK),(5,10,3,1,BARK),(3,11,5,5,PAPER),(3,14,5,1,VELLUM),(6,12,1,2,OAK)] if big else [(3,8,3,4,PAPER)]) if side else [(4,11,1,2,BARK),(11,11,1,2,BARK),(4,12,8,6,PAPER),(4,15,8,1,VELLUM),(6,13,1,2,OAK),(9,13,1,2,TINT['anthropic'][1])] if big else [(3,9,1,1,BARK),(8,9,1,1,BARK),(3,10,6,3,PAPER)]): g.rect(cx+a,y+b,c,d,k)
        if side or not big: a,b=(cx+(13 if big else 10),y+3) if side else (cx-4,y+1); g.box(a-2,b,5,4,INK,PINE); g.rect(a-1,b+4,3,6 if big else 5,INK); g.rect(a,b+4,1,5 if big else 4,OAK)
    def kit(s,g,x,y):
        if y>40: return super().kit(g,x,y)
        g.rect(x+2,y-9,7,1,INK); g.rect(x+4,y-8,3,5,INK); g.rect(x+5,y-8,1,5,BRASS); g.box(x,y-4,11,3,INK,OAK); g.box(x+1,y-1,9,3,INK,TINT['anthropic'][1]); g.rect(x+2,y+1,7,1,PAPER); g.box(x+1,y+2,9,3,INK,GREEN); g.box(x,y+4,11,4,INK,OAK); g.rect(x,y-3,1,8,INK); g.rect(x+10,y-3,1,8,INK)
    VEST,HARD,TOOLS=None,None,(BARK,OAK,BRASS)
    # ---- furniture
    def chair(s,g,big):
        if big: g.box(0,29,3,19,INK,OAK); g.box(1,41,13,3,INK,OAK); g.box(10,43,3,5,INK,BARK)
        else: g.box(7,36,3,12,INK,OAK); g.box(8,43,10,3,INK,OAK); g.rect(15,45,2,3,INK)
    def page(s,st,f): return {'working':(5,5,3,5,(0,2,5,5)[f],(0,0,0,3)[f]),'thinking':(5,5,3,0,0,0),'error':(5,5,3,0,0,0)}.get(st,(5,5,3,5,5,2))
    def monitor(s,g,st,f,p):
        """The book on its stand, open while there is work in it."""
        c=TINT[p][0]; x,y=28,27
        if st in('done','idle'): # closed, lying flat
            g.box(x,33,16,5,INK,c); g.rect(x+1,35,14,1,PAPER); g.rect(x+1,36,14,1,TINT[p][1] if p!='desk' else OAK); return
        book(g,x,y,7,9,c,s.page(st,f),BRASS if kin(st)=='asks' else None,st=='error')
    def well(s,g,x,y,st):
        """The inkwell. The quill stands in it unless someone is writing."""
        if st=='error': g.box(x-1,y+1,5,3,INK,PAPER); g.rect(x+3,y+3,4,1,INK); return
        if st!='working': quill(g,x+2,y,-1)
        g.box(x,y,5,4,INK,PAPER); g.rect(x+3,y+1,1,2,VELLUM)
    def desk(s,g,big,st,f,p):
        c=TINT[p][0]
        if big:
            g.box(19,41,3,7,INK,OAK); g.box(42,41,3,7,INK,OAK); g.box(23,41,18,4,INK,OAK); g.rect(31,42,2,1,BRASS); g.box(17,38,30,4,INK,PINE); g.rect(18,40,28,1,OAK)
            s.monitor(g,st,f,p); g.rect(17,37,5,1,PAPER); s.well(g,22,34,st)
            if st=='working': quill(g,16+f%2,36)
        else:
            g.rect(21,45,2,3,INK); g.rect(34,45,2,3,INK); g.box(19,43,19,3,INK,PINE)
            if st in('done','idle'): g.box(25,39,11,4,INK,c); g.rect(26,41,9,1,PAPER)
            else: book(g,24,34,4,8,c,(2,2,2)+(2,(0,1,2,2)[f],(0,0,0,1)[f]) if st=='working' else (2,2,2,0,0,0) if st in('thinking','error') else (2,2,2,2,2,1),BRASS if kin(st)=='asks' else None)
            if st=='error': g.rect(31,37,3,3,INK); g.px(30,38,INK); g.rect(20,42,4,1,INK)
            if st=='working': quill(g,18+f%2,41)
    def front(s,p,kind,look,st,f):
        """At a writing desk, facing us."""
        g=Img(48,48); big=kind=='boss'; L=s.look(p,look); c=TINT[p][0]; dip=st=='idle' and f>1; rests=st in('done','idle'); w=(0,1,2,1)[f] if st=='working' else 0
        if big: cx,cy,x,y,hand=14,14+dip,12,32,((14,31),(26,31)); g.box(cx+1,cy+6,14,14,INK,BARK); s.person(g,L,BF,cx,cy,False,True,st=='idle','front'); bench(g,4,32,40,5,[(3,8),(14,12),(29,8)]); [g.rect(a,42,2,1,BRASS) for a in(10,23,36)]; lampshade(g,32,34)
        else: cx,cy,x,y,hand=18,22+dip,17,35,((17,34),(27,34)); s.person(g,L,SF,cx,cy,False,False,st=='idle','small'); bench(g,10,35,28,3,[(3,22)])
        if rests: shut(g,x+2,y-(not big),15 if big else 9,c)
        else: spread(g,x,y,7 if big else 4,3 if big else 2,c,{'working':(1,2,4,5)[f] if big else (0,1,2,2)[f],'thinking':0}.get(st,9)%(6 if big else 3),BRASS if kin(st)=='asks' else None,st=='error')
        s.well(g,*((6,31) if big else (11,33)),st)
        for i,(a,b) in enumerate(hand):
            if st!='alert' or not i: g.box(a+(w if not i else 0),b,4 if big else 3,3,INK,L.skin)
        if st=='working': quill(g,hand[0][0]+w,hand[0][1]+(1 if big else 0),-1)
        if st=='alert': s.hand(g,*((cx+14,cy+6) if big else (cx+11,cy+4)),L,f%2)
        if st=='idle': s.zz(g,*((29,4) if big else (29,12)),f)
        elif st!='working': s.bubble(g,*((30,4) if big else (28,11)),st,f)
        return g
    def hostess(s,st,f):
        """The receptionist stands behind her counter, the prop `front`, with the register open on it."""
        g=Img(48,48); L=s.look('desk',0); cx,cy=11,18+(st=='idle' and f>1); w=(0,1,2,1)[f] if st=='working' else 0
        g.rect(cx+3,cy+18,8,48-cy-18,INK); s.person(g,L,BF,cx,cy,False,True,st=='idle','front'); spread(g,9,31,7,3,BRASS,(1,2,4,5)[f] if st=='working' else 5)
        g.box(11+w,30,4,3,INK,L.skin); st=='alert' or g.box(23,30,4,3,INK,L.skin)
        if st=='working': q=Img(48,48); quill(q,11+w,31,-1); g.blit(q.outlined(INK),0,0)
        if st=='alert': s.hand(g,cx+14,cy+5,L,f%2)
        s.Z=INK; s.zz(g,cx+15,cy-9,f) if st=='idle' else st!='working' and s.bubble(g,cx+16,cy-13,st,f); s.Z=PAPER
        return g
    def clerk(s,st,f): s.Z=INK; g=super().clerk(st,f); s.Z=PAPER; return g # dark letters on the light wall
    def rest(s,p,look,f):
        s.Z=INK; g=super().rest(p,look,f); s.Z=PAPER; spread(g,17,33,5,3,TINT[p][0],9%4); return g
def row(g,x,y,h,books,end):
    """Books on one shelf, shoulder to shoulder, bottoms on y. books: letters for colour and height, a space for a gap."""
    m=dict(b=(BARK,8),o=(OAK,7),g=(GREEN,8),r=(TINT['anthropic'][1],7),n=(TINT['google'][1],8),p=(TINT['xai'][1],7),v=(VELLUM,6),s=(HOODIE,7),a=(TINT['anthropic'][0],7),l=(LEAF,8),w=(PAPER,6),y=(SKIN,6))
    for k in books:
        if x+3>end: break
        if k!=' ': c,t=m[k]; t+=h-8; g.rect(x,y-t,3,t,c)
        x+=4 if k!=' ' else 2
def window(g,p):
    colours,far,close,lit=DAY[p]; g.box(0,3,26,29,INK,VELLUM); g.rect(2,5,22,24,INK)
    for i,c in enumerate(colours): g.rect(3,6+i*22//len(colours),20,22-i*22//len(colours),c)
    kind,up=BODY[p]; y=max(9,26-up//7)
    if kind=='crescent': g.spr(17,y-2,[".xx","xx.","xx.",".xx"],{'x':PAPER})
    else: g.box(16,y-2,5,5,PAPER,PAPER,1)
    if p in('evening','night','latenight'): [g.px(x,yy,PAPER) for x,yy in((5,8),(9,11),(14,7),(6,15),(21,14))[:5 if p!='evening' else 2]]
    for x,w,h,c in((9,8,6,far),(3,7,5,close),(15,8,4,close)): # three roofs
        g.rect(x,28-h,w,h,c); [g.rect(x+i,27-h-i,w-2*i,1,c) for i in(1,2,3) if w>2*i]
        lit and c==close and g.rect(x+4 if x<9 else x+3,30-h,2,2,lit)
    g.rect(12,5,2,24,INK); g.rect(2,13,22,1,INK); g.rect(2,21,22,1,INK); g.box(0,30,26,3,INK,VELLUM)
DAY={'dawn':([TINT['xai'][0],SKIN,PAPER],SLATE,TINT['xai'][1],PAPER),'morning':([HAZE,HAZE,PAPER],SLATE,HOODIE,None),'afternoon':([TINT['google'][0],TINT['google'][0],HAZE],SLATE,HOODIE,None),'dusk':([TINT['xai'][1],TINT['anthropic'][0],SKIN],TINT['anthropic'][1],WALNUT,PAPER),
'evening':([TINT['xai'][1],TINT['xai'][1],TINT['xai'][0]],TINT['google'][1],NIGHT,PAPER),'night':([TINT['google'][1],TINT['google'][1],HOODIE],TINT['open'][1],NIGHT,PAPER),'latenight':([NIGHT,NIGHT,TINT['open'][1]],WALNUT,INK,None)}
def house(g,x,base,w,h,c,lit,every):
    """A gabled house in one flat colour."""
    g.rect(x,base-h,w,h,c); r=w//2
    for j in range(r): g.rect(x+j,base-h-j-1,w-2*j,1,c)
    g.rect(x+w-6,base-h-r+1,3,r-2,c)
    if lit:
        for i,a in enumerate(range(x+4,x+w-4,7)):
            for j,b in enumerate(range(base-h+4,base-6,10)):
                if (i*2+j+x)%every==0: g.rect(a,b,3,4,lit)
def sky(p,w=480,h=200):
    colours,far,close,lit=DAY[p]; g=Img(w,h,colours[0]); n=len(colours)
    for i,c in enumerate(colours): y=h-150+i*46; i and g.rect(0,y,w,h-y,c)
    kind,up=BODY[p]
    if p in('evening','night','latenight'):
        r=random.Random(5)
        for _ in range(dict(evening=14,night=44,latenight=60)[p]): g.px(r.randrange(w),r.randrange(4,110),PAPER if p!='evening' else TINT['xai'][0])
    if kind=='sun': g.disc(17,h-up,10,BRASS if p in('dawn','dusk') else PAPER,1)
    else: body(g,kind,17,h-up,10,PAPER,VELLUM)
    if p in('dawn','morning','afternoon'):
        for x,y,k in((70,150,40),(210,168,30),(330,140,46)): cloud(g,x,h-y,k,PAPER,HAZE if p!='dawn' else SKIN)
    for x,b,t in((44,30,40),(96,24,52),(150,34,36),(214,26,56),(262,30,42),(318,24,48),(366,34,38),(424,28,54)): house(g,x,h,b,t,far,None,1)
    for x,b,t in((0,28,14),(32,24,20),(62,32,24),(100,26,30),(132,30,20),(168,26,28),(200,34,22),(240,26,32),(272,32,20),(310,26,28),(342,30,24),(378,26,32),(410,32,20),(448,30,16)): house(g,x,h,b,t,close,lit,{'dusk':3,'evening':1,'night':3,'dawn':5}.get(p,1))
    return g
LEAVES=["......oo......",".oo..olgo..oo.","olgo.olgo.olgo","olggoolgoolggo",".olgoolgoolgo.",".olggolgolggo.","..olgolgolgo..","..olggggggo...","...olggggo....","....olggo.....",".....oggo.....",".....oggo....."]
def art(g):
    """A pressed leaf in a plain frame."""
    g.box(0,6,20,22,INK,OAK); g.rect(2,8,16,18,INK); g.rect(3,9,14,16,PAPER)
    g.rect(9,11,1,12,GREEN)
    for y,w in((12,2),(14,3),(16,4),(18,4),(20,3)): g.rect(9-w,y,w,1,LEAF); g.rect(10,y-1,w,1,LEAF)
def lampshade(g,x,y,foot=BRASS):
    """A reading lamp: green shade, brass foot. x, y is its foot's left end."""
    g.box(x-1,y-10,11,5,INK,LEAF); g.rect(x,y-7,9,1,GREEN); g.rect(x+4,y-5,1,4,foot); g.rect(x+3,y-5,1,4,INK); g.rect(x+5,y-5,1,4,INK); g.box(x+1,y-2,7,3,INK,foot)
def drawers(g):
    """The card catalogue."""
    g.box(1,20,34,20,INK,BARK); g.box(0,16,36,6,INK,VELLUM); g.rect(1,20,34,1,OAK); g.rect(3,39,2,3,INK); g.rect(31,39,2,3,INK); lampshade(g,4,18,VELLUM)
    for y in(24,29,34):
        for x in(3,11,19,27): g.rect(x,y,6,4,OAK); g.rect(x+1,y+1,4,1,PAPER); g.rect(x+2,y+3,2,1,VELLUM)
def door(g):
    g.box(0,4,26,38,INK,VELLUM); g.rect(3,7,20,35,INK); g.rect(4,8,18,34,BARK)
    for y,h in((10,11),(24,14)):
        for x in(6,14): g.rect(x,y,6,h,OAK); g.rect(x,y,6,1,WALNUT); g.rect(x,y,1,h,WALNUT)
    g.rect(19,22,2,2,VELLUM)
def clock(g):
    g.box(0,4,14,3,INK,VELLUM); g.box(1,6,12,12,INK,OAK); g.disc(7,12,4,INK,1); g.disc(7,12,3,PAPER,1); g.rect(7,10,1,3,INK); g.rect(7,12,2,1,INK)
    g.box(2,17,10,18,INK,OAK); g.rect(4,19,6,14,INK); g.rect(6,19,1,9,VELLUM); g.rect(5,28,3,3,VELLUM); g.box(0,34,14,8,INK,OAK)
def shelf(g):
    """A bookcase with its ladder on a rail."""
    g.box(0,2,54,3,INK,VELLUM); g.box(1,4,52,38,INK,OAK); g.rect(3,6,48,34,INK)
    for y,b in((14,'bbgggrr vnnob'),(26,'ooppssvv bbrr'),(38,'ggnnabb orrpp')): row(g,4,y,8,b,50); g.rect(3,y,48,2,OAK); g.rect(3,y+1,48,1,BARK)
    g.rect(1,5,52,1,VELLUM)
    for x in(32,41): g.rect(x-1,5,4,37,INK); g.rect(x,5,2,37,VELLUM)
    for y in range(9,41,5): g.rect(34,y,7,2,VELLUM); g.rect(34,y+2,7,1,INK)
# The scenes' colours, all from the theme's own few. k d l m: lines, shade, light, trim; e f: the room's own and a second one; p bread, g glass.
_t=lambda a,k,d,l,m,e,f,**more: {n:hx(c) for n,c in dict(a=a,k=k,d=d,l=l,m=m,e=e,f=f,**more).items()}
SCENE=dict(anthropic=_t(TINT['anthropic'][1],WALNUT,WALNUT,BARK,OAK,TINT['anthropic'][0],BRASS,p=PINE),openai=_t(GREEN,WALNUT,TINT['open'][1],HOODIE,BARK,LEAF,OAK),
    google=_t(TINT['google'][1],NIGHT,TINT['open'][1],HOODIE,TINT['open'][1],TINT['google'][0],BRASS,g=TINT['xai'][1]),xai=_t(TINT['xai'][1],NIGHT,TINT['open'][1],HOODIE,HOODIE,TINT['xai'][0],BRASS),
    open=_t(TINT['open'][1],NIGHT,NIGHT,HOODIE,HOODIE,SLATE,OAK),other=_t(TINT['other'][1],WALNUT,WALNUT,TINT['other'][1],BARK,STONE,BRASS),
    meeting=_t(STONE,TINT['other'][1],SLATE,VELLUM,VELLUM,SLATE,VELLUM,g=SLATE),**{'break':_t(VELLUM,STONE,STONE,PAPER,PINE,PAPER,PINE)})
def strip(g,p):
    """The foot of a tower floor: planks, right under the scene, so that its furniture stands on them like everything else."""
    w=g.w; g.rect(0,48,w,1,INK); g.rect(0,49,w,2,OAK); g.rect(0,51,w,1,INK); [g.rect(x,49,1,2,BARK) for x in(23,71)]; return 4
def archive():
    """The basement: the archive, boxed papers on iron racks over flagstones."""
    g=Img(48,FLOOR,WALNUT); h=FLOOR
    for j,y in enumerate((14,28,42)):
        for i,x in enumerate(range(3,45,11)):
            t=(i+j)%3; g.box(x,y-10+t,10,10-t,INK,(BARK,OAK,PINE)[(i*2+j)%3]); g.rect(x+3,y-6+t//2,4,2,VELLUM)
        g.rect(0,y,48,2,PINE); g.rect(0,y+2,48,1,INK)
    for x in(0,47): g.rect(x,0,1,h-4,INK)
    g.rect(0,h-4,48,1,INK); g.rect(0,h-3,48,2,STONE); g.rect(23,h-3,1,2,INK); g.rect(0,h-1,48,1,INK); return g
def props():
    d=badges(PAPER)
    g=d['wallTile']=Img(24,WALL,VELLUM); g.rect(0,0,24,2,BARK); g.rect(0,2,24,1,INK); g.rect(0,31,24,1,INK); g.rect(0,32,24,1,PINE); g.rect(0,33,24,8,OAK); g.rect(0,33,1,8,BARK); g.rect(0,40,24,1,BARK); g.rect(0,41,24,1,INK)
    g=d['floorTile']=Img(32,16,BARK); g.rect(0,7,32,1,WALNUT); g.rect(0,15,32,1,WALNUT); g.rect(8,0,1,7,WALNUT); g.rect(24,8,1,7,WALNUT)
    rooms(d,'library',lambda p,tower: SCENE[p],FLOOR,strip,lambda p,t: {'break':(PINE,OAK),'meeting':(SLATE,HOODIE),'openai':(BARK,WALNUT),'google':(HOODIE,NIGHT),'open':(TINT['other'][1],WALNUT)}.get(p,(BARK,WALNUT)))
    d['level.dev']=archive(); d['room.dev']=backed(d['level.dev'],4,INK); d['floor.dev']=ground('slab',TINT['other'][1],STONE); d['earth']=earth(WALNUT,BARK)
    for p in PHASES: d['skyTile.'+p]=sky(p); d['window.'+p]=on_wall(26,lambda g: window(g,p),WALL)
    g=d['ground']=Img(48,10,STONE); g.rect(0,0,48,1,INK); g.rect(0,4,48,1,TINT['other'][1]); g.rect(0,5,48,5,TINT['other'][1]); g.rect(12,1,1,3,TINT['other'][1]); g.rect(36,1,1,3,TINT['other'][1])
    d['lift']=elevator(22,FLOOR,INK,WALNUT,OAK,VELLUM,PAPER,BARK,PAPER) # panelled wood
    g=d['roof']=Img(128,32); g.rect(0,24,128,8,INK); g.rect(0,25,128,2,PAPER); g.rect(0,28,128,3,VELLUM) # a stone ledge, a skylight over the reading room, a chimney
    g.box(20,18,44,7,INK,VELLUM)
    for j in range(9): g.rect(24+j,17-j,36-2*j,1,INK); g.rect(25+j,17-j,34-2*j,1,HAZE)
    for x in(33,42,51): g.rect(x-1,9,1,9,INK)
    g.rect(32,8,20,1,INK); g.box(92,8,14,17,INK,TINT['anthropic'][1]); g.box(90,6,18,4,INK,VELLUM); g.box(94,1,4,6,INK,TINT['anthropic'][0]); g.box(100,1,4,6,INK,TINT['anthropic'][0])
    for k,w,f in(('art',20,art),('board',36,drawers),('door',26,door),('clock',14,clock),('shelf',54,shelf)): d[k]=on_wall(w,f,WALL)
    g=d['plant']=Img(14,22); g.box(2,13,10,9,INK,TINT['anthropic'][0]); g.rect(3,19,8,2,TINT['anthropic'][1]); g.box(1,11,12,4,INK,TINT['anthropic'][0]); g.rect(2,12,10,1,BARK)
    g.spr(0,0,LEAVES,{'o':INK,'l':LEAF,'g':GREEN})
    g=d['coffee']=Img(36,28); bench(g,0,13,36,2,[(4,11),(21,11)],VELLUM); g.rect(17,18,1,9,INK); g.px(15,22,VELLUM); g.px(19,22,VELLUM)
    brewer(g,2,0,17,16,INK,TINT['anthropic'][0],PAPER,BARK,LEAF); g.box(21,10,5,5,INK,PAPER); g.box(28,10,5,5,INK,PAPER)
    g=d['game']=Img(26,26); g.box(11,15,4,9,INK,OAK); g.box(5,23,16,3,INK,OAK); g.box(0,10,26,6,INK,VELLUM); g.rect(1,14,24,1,OAK) # a chess table
    for x in range(5,21,2): g.rect(x,11+x//2%2,2,1,BARK); g.rect(x,13-x//2%2,2,1,BARK)
    for x,h,c in((3,4,PAPER),(8,7,PAPER),(15,4,INK),(20,7,INK)): g.box(x-1,11-h,4,h+1,INK,c)
    g=d['table']=Img(88,21); bench(g,0,11,88,3,[(6,22),(33,22),(60,22)],VELLUM); lampshade(g,39,13,VELLUM) # the reading table
    for x in(11,27,52,68): g.rect(x+1,12,8,1,PAPER); g.rect(x,13,9,1,PAPER)
    g=d['front']=Img(56,19); bench(g,0,4,56,3,[(4,14),(21,14),(38,14)],VELLUM)
    g.box(44,2,7,4,INK,VELLUM,1); g.box(3,0,12,5,INK,TINT['anthropic'][0]); g.rect(4,2,10,1,PAPER); g.rect(4,3,10,1,TINT['google'][0])
    d.update(extras(BIG,o=INK,wood=OAK,top=VELLUM,dark=BARK,case=VELLUM,shade=OAK,glass=WALNUT,water=HAZE,paper=PAPER,bean=GREEN,beanLight=LEAF,beanDark=NIGHT,glow=PAPER,goods=[TINT['anthropic'][0],VELLUM,TINT['google'][0],PAPER])); return d
THEME=dict(id='library',name='The Library',scale=4,maxColours=25,
    css={'--bg':INK,'--panel':WALNUT,'--panel2':BARK,'--ink':PAPER,'--muted':VELLUM,'--line':INK,'--accent':'#b48cf8','--accentInk':INK,'--alert':BRASS,'--alertInk':INK,'--good':LEAF,'--bad':TINT['anthropic'][0],'--awake':'#a03028'},
    fonts=dict(head="'Pixelify Sans', monospace",body="VT323, monospace",bodySize=22),provider={p:dict(main=a,dark=b if p!='desk' else BARK) for p,(a,b) in TINT.items()},fps=4,
    office=dict(wall=WALL,wallProps=['window','art','board','door','art','clock','shelf']),tower=dict(floor=FLOOR,lift=22),breakProps=BREAK,crew=Library(),props=props,phases=lights())
