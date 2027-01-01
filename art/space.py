"""Space Station: packs on their backs, floating screens, a station standing on a moon."""
from crew import *
from original import on_wall, tones
from sky import *
from extras import BIG, BREAK, brewer, cellar, earth, extras
O='#10131f'; HULL,SHADE,DEEP='#dfe6f2','#a9b4ca','#5a6684'; GLOW,DIM='#5fe3ff','#2b7f9c'; VOID='#070a18'; WALL=38; FLOOR=46
class Space(Crew):
    O=O; PANTS,BOOTS=['#c3ccdf','#aab8d0','#d8d4cc','#b4b0cc'],'#5a6684'; SOFA=('#5a5fb0','#7f86da','#3b3f80',HULL); SMOKE=('#9aa5bd','#5a6684')
    def tie(s,p): return '#ffffff' if p=='anthropic' else s.P[p][0]
    def outfit(s,g,L,cx,cy,kind):
        if kind=='boss': g.box(cx-1,cy+9,4,8,O,HULL); g.rect(cx,cy+11,2,1,L.c); g.rect(cx+3,cy+9,5,1,HULL)
        elif kind=='helper': g.box(cx,cy+8,3,5,O,HULL); g.rect(cx+3,cy+8,4,1,HULL)
        elif kind=='small': g.rect(cx+3,cy+9,6,1,HULL); g.rect(cx+5,cy+11,2,1,GLOW)
        else: g.rect(cx+4,cy+11,8,1,HULL); g.box(cx+5,cy+13,6,4,SHADE,HULL); g.px(cx+6,cy+14,'#ff5a4d'); g.px(cx+8,cy+14,GLOW)
    def chair(s,g,big):
        if big: g.box(1,33,4,10,O,SHADE,1); g.box(2,41,12,4,O,HULL,1); g.rect(4,46,8,1,GLOW); g.rect(6,47,4,1,DIM)
        else: g.box(8,41,9,4,O,HULL,1); g.rect(10,46,5,1,GLOW); g.rect(11,47,3,1,DIM)
    def desk(s,g,big,st,f,p):
        c=s.lamp(p); on=DIM if st=='idle' else {'asks':'#ffd23f','error':'#ff7a6b'}.get(kin(st),GLOW)
        x,y,w,h,sx,sy,sw,sh=(18,38,28,4,25,22,17,13) if big else (19,43,20,3,24,32,13,9)
        g.box(x,y,w,h,O,HULL,1); g.rect(x+2,y+h-2,w-4,1,c)
        if big:
            g.box(24,41,16,7,O,SHADE); g.rect(25,42,14,1,DEEP)
            for i,k in enumerate(('#ff5a4d','#ffd23f','#54e08a',GLOW)): g.rect(27+i*3,44,2,2,k)
        else: g.box(26,45,6,3,O,SHADE)
        g.box(sx,sy,sw,sh,on,'#0b2340',1); s.screen(g,sx+1,sy+1,sw-2,sh-2,st,f,c)
        for i in range(3): g.px(sx+sw//2-3+i*3,y-1,on)
    BACK,LIVELY=HULL,False
    PLATE=dict(boss=(4,38,40,9),bossTower=(18,39,28,9),helper=(10,39,28,9),helperTower=(17,40,27,8),rest=(5,39,38,9),meet=(0,39,19,9))
    # a repair crew: orange harness, white shell with a lamp, and an arm with a claw that reaches over from the pack
    VEST,HARD,TOOLS=('#ff8a2a','#ffe0a0'),('#ffffff',GLOW),(SHADE,HULL,GLOW)
    def helmet(s,g,x,y,w,side,big,c,ridge): super().helmet(g,x,y,w,side,big,c,ridge); a=x+w-3 if side else x+w//2-2; g.box(a,y-3,4,4,O,GLOW); g.px(a+1,y-2,'#ffffff')
    def kit(s,g,x,y):
        if y<40: g.rect(x+4,y-8,3,14,O); g.rect(x+5,y-7,1,13,SHADE); g.box(x+3,y-4,5,4,O,'#ff8a2a'); g.rect(x+2,y-10,7,3,O); g.rect(x+3,y-9,5,1,HULL); [g.box(x+q,y-14,3,5,O,HULL) for q in(1,7)]; g.box(x,y+4,11,4,O,HULL)
        else: super().kit(g,x,y)
    def furnish(s,g,big,st,f,p):
        """The hovering desk from the front. Its screen is glass, so from this side the text runs backwards."""
        c=s.lamp(p); on=DIM if st=='idle' else {'asks':'#ffd23f','error':'#ff7a6b'}.get(kin(st),GLOW)
        x,y,w,d,sx,sy,sw,sh=(3,33,42,3,30,18,14,13) if big else (10,36,28,2,28,26,11,9)
        g.box(x+6,y+d+2,w-12,46-y-d-2,O,SHADE); g.rect(x+7,y+d+3,w-14,1,DEEP); g.box(x,y,w,d+3,O,HULL,1); g.rect(x+1,y+d+1,w-2,1,c); g.rect(x+8,46,w-16,1,GLOW); g.rect(x+11,47,w-22,1,DIM)
        if big:
            for i,k in enumerate(('#ff5a4d','#ffd23f','#54e08a',GLOW)): g.rect(17+i*4,42,2,2,k)
            g.box(6,30,5,5,O,'#ffffff'); g.rect(7,32,3,1,c); g.rect(15,35,13,1,SHADE)
        g.box(sx,sy,sw,sh,on,'#0b2340',1); t=Img(sw-2,sh-2); s.screen(t,0,0,sw-2,sh-2,st,f,c); g.blit(t.flip(),sx+1,sy+1)
        for i in range(3): g.px(sx+sw//2-3+i*3,y-1,on)
    def card(s,g,x,y,lines): g.box(x,y,9,8,O,'#0b2340',1); [g.rect(x+2,y+2+i*2,n,1,GLOW) for i,n in enumerate(lines)]
    def monitor(s,g,st,f,p):
        on=DIM if st=='idle' else {'asks':'#ffd23f','error':'#ff7a6b'}.get(kin(st),GLOW); g.box(25,23,17,13,on,'#0b2340',1); s.screen(g,26,24,15,11,st,f,s.lamp(p))
        for i in range(3): g.px(30+i*3,37,on)
    def screen(s,g,x,y,w,h,st,f,acc):
        super().screen(g,x+1,y+1,w-2,h-2,st,f,acc)
def ring(g,x,y,r,rim,glass): g.disc(x,y,r,O); g.disc(x,y,r-1,rim); g.disc(x,y,r-3,O); g.disc(x,y,r-4,glass)
# sky from the top down, planet, its shade, hills; the base has a thin sky of its own
DAY={'dawn':(['#141a3c','#3a2f66','#8a4a7c','#f0906c'],'#c98a6a','#6a4668','#4a3a5c'),'morning':(['#2f5a94','#4f80b8','#86b0d4','#d0dce4'],'#f0c08a','#c88a5a','#8490b0'),
'afternoon':(['#2f7cc4','#4a98d8','#78b8e8','#b4def4'],'#ffd49a','#dc9c60','#8fa4c4'),'dusk':(['#2a1f4c','#6a2f62','#c8504c','#ffae4a'],'#e08a4a','#7a3a4a','#4a2c48'),
'evening':(['#0e1030','#1e1c4c','#3a2c6c','#5c4488'],'#b87a4c','#3a2848','#26264c'),'night':([VOID,VOID,'#0a1024','#101a38'],'#e0a062','#a9643a','#1c2340'),'latenight':(['#03040c','#04060f','#050a16','#081222'],'#141a30','#0c1020','#0c1222')}
SUN={'dawn':('#fff4d0','#f8b48c'),'morning':('#ffffff','#e4ecdc'),'afternoon':('#ffffff','#a8dcf4'),'dusk':('#fff0b0','#ff8a3c')}
def planet(g,p,x,y,r):
    """Lit from the side the sun is on; a thin slice in the evening; city lights on its dark face late at night."""
    _,lit,dark,_=DAY[p]; g.disc(x,y,r,dark)
    for j in range(-r,r+1):
        for i in range(-r,r+1):
            cut=dict(dawn=-.25,morning=.35,afternoon=.6,dusk=-.15,evening=-.55,night=.8,latenight=-2)[p]*r
            if i*i+j*j<=r*r and i<cut+(r*r-j*j)**.5*.35: g.px(x+i,y+j,lit)
    for k,(a,w) in enumerate(((-.45,.7),(-.05,1.3),(.35,.9))): p!='latenight' and g.rect(round(x-w*r*.6),round(y+a*r),round(w*r),max(1,r//11),mix(lit,dark,.45))
    if p=='latenight':
        q=random.Random(2)
        for _ in range(r): a,b=q.randrange(-r,r),q.randrange(-r,r); a*a+b*b<r*r*.8 and g.px(x+a,y+b,q.choice(('#f6e8be','#c89040','#7a6a50')))
    for i in range(-round(r*1.7),round(r*1.7)+1): # its ring
        j=round(max(0,(r*1.7)**2-i*i)**.5/6); g.px(x+i,y+j,'#f0d8a0' if p!='latenight' else '#2a3048'); abs(i)>r and g.px(x+i,y-j,'#b89a68' if p!='latenight' else '#1c2238')
def sky(p,w=480,h=200):
    colours,_,_,hill=DAY[p]; g=Img(w,h); r=random.Random(3); bands(g,colours,h-14,150)
    n=dict(dawn=50,evening=110,night=230,latenight=230,dusk=36).get(p,14); stars(g,r,n,150 if p in('night','latenight') else 80,('#ffffff','#8fa0d0','#4f5c90') if n>14 else ('#ffffff',))
    if p=='latenight': milky(g,r,150,('#2c3a68','#5a6cae','#a8b8ec'))
    kind,up=BODY[p]
    if kind=='sun': body(g,kind,17,h-up,9,*SUN[p])
    for x,y,k in((66,112,19),(300,128,8)): planet(g,p,x,h-y,k)
    if p in('evening','night','latenight'): g.disc(18,h-84,4,'#b4c2ea' if p!='latenight' else '#46527c')
    x=0
    for hw,hh in((60,18),(50,30),(70,14),(40,24),(80,16),(60,34),(50,18),(70,28)): # moon hills
        for i in range(hw): t=round(hh*(1-((i-hw/2)/(hw/2))**2)); g.rect(x+i,h-t-6,1,t+6,hill); g.px(x+i,h-t-6,mix(hill,'#ffffff',.16))
        x+=hw
    for x,rr in((22,7),(112,9),(206,6),(330,10),(438,7)): # far-off domes, lit after dark
        c=mix(hill,'#ffffff',.22); y=h-5; g.disc(x,y,rr,c); g.rect(x-rr-1,y,2*rr+3,5,c); on=dict(dusk='#ffd27a',evening='#ffd27a',night=GLOW).get(p,mix(c,'#ffffff',.3) if p!='latenight' else mix(c,O,.4))
        for i in range(-rr+3,rr-1,3): g.rect(x+i,y-2,1,2,on)
        g.rect(x,y-rr-4,1,4,c); g.px(x,y-rr-5,'#ff5a4d' if p in('evening','night','latenight','dusk') else c)
    return g
def window(g,p):
    ring(g,14,18,14,HULL,DAY[p][0][1]); t=Img(29,38); colours=DAY[p][0]
    for i,c in enumerate(colours): t.rect(0,8+i*6,29,30-i*6,c)
    r=random.Random(5)
    for _ in range(12 if p in('evening','night','latenight') else 3): t.px(4+r.randrange(20),8+r.randrange(14),'#ffffff')
    kind,up=BODY[p]
    if kind=='sun': t.disc(9,26-up//9,2,SUN[p][0])
    planet(t,p,18,20,5); t.rect(0,25,29,8,DAY[p][3])
    for j in range(38):
        for i in range(29):
            if (i-14)**2+(j-18)**2<=100: g.px(i,j,t.b[j][i])
    for x,y in((14,6),(26,18),(14,30),(2,18)): g.px(x,y,DEEP)
def art(g):
    g.box(0,5,22,26,O,DEEP); g.box(2,7,18,22,O,'#1a2350'); g.disc(5,25,4,'#e8a24a')
    g.rect(9,11,4,11,HULL); g.rect(10,9,2,2,'#ff5a4d'); g.rect(10,13,2,3,GLOW); g.rect(7,18,2,5,'#ff5a4d'); g.rect(13,18,2,5,'#ff5a4d'); g.rect(10,22,2,4,'#ff8a2a')
    for x,y in((5,10),(16,12),(17,24)): g.px(x,y,'#ffffff')
def saturn(g):
    """A photo of a ringed planet."""
    g.box(0,8,30,22,O,HULL); g.rect(2,10,26,18,'#0b0f22'); g.disc(15,19,6,'#e8c49a'); g.rect(10,17,11,1,'#d8a478'); g.rect(11,22,9,1,'#e07a3f')
    g.rect(4,21,6,1,HULL); g.rect(9,20,13,1,HULL); g.rect(21,19,5,1,HULL)
    for x,y in((5,12),(24,13),(22,25),(7,25)): g.px(x,y,'#ffffff')
def earthrise(g):
    """The Earth over the moon's edge."""
    g.box(0,7,34,24,O,SHADE); g.rect(2,9,30,20,'#0b0f22'); g.disc(21,17,5,'#5a8cf0'); g.rect(19,14,3,3,'#46c49a'); g.rect(23,19,2,2,'#46c49a'); g.rect(18,18,3,1,'#ffffff')
    g.rect(2,25,30,4,DIM); g.rect(8,24,12,1,DIM); g.rect(6,27,4,1,SHADE); g.rect(22,26,5,1,SHADE)
    for x,y in((5,12),(11,18),(28,11),(8,22)): g.px(x,y,'#ffffff')
def porthole(g):
    ring(g,11,18,11,HULL,'#0b0f22'); g.disc(11,18,8,'#1a2350'); g.disc(14,21,3,'#8d63d6'); g.rect(9,21,10,1,'#b6b0ff')
    for x,y in((7,14),(12,12),(6,20),(15,15)): g.px(x,y,'#ffffff')
    for x,y in((11,8),(11,28),(1,18),(21,18)): g.px(x,y,SHADE)
def rocket(g):
    """A model rocket on a wall bracket."""
    g.box(6,8,8,19,O,HULL); g.rect(8,5,4,3,'#ff5a4d'); g.rect(9,3,2,2,'#ff5a4d'); g.box(8,12,4,5,O,GLOW)
    g.rect(3,21,3,7,'#ff5a4d'); g.rect(14,21,3,7,'#ff5a4d'); g.rect(8,27,4,3,'#ff8a2a'); g.rect(9,30,2,2,'#ff8a2a'); g.rect(1,33,18,2,SHADE); g.rect(1,35,18,1,O)
def board(g):
    g.box(0,4,44,24,O,SHADE); g.box(2,6,40,20,O,'#0b2340')
    for r in(5,8): 
        for i in range(-r*2,r*2+1):
            j=round((r*r-(i/2)**2)**.5*.9); g.px(21+i,16+j,DIM); g.px(21+i,16-j,DIM)
    g.disc(21,16,2,'#f6e8be'); g.rect(30,12,3,3,'#e07a3f'); g.rect(12,18,2,2,GLOW); g.rect(5,8,6,1,HULL); g.rect(5,10,4,1,SHADE); g.rect(34,22,5,1,SHADE)
def door(g):
    g.box(0,3,32,35,O,DEEP); g.box(3,6,26,32,O,HULL); g.rect(15,7,2,31,O); g.rect(4,7,11,1,'#ffffff'); g.rect(17,7,11,1,'#ffffff')
    for x in(6,20): g.box(x,11,6,8,O,DIM); g.rect(x+1,12,2,2,GLOW)
    for i in range(4,28,4):
        if i!=16: g.rect(i,30,2,4,'#d8a478'); g.rect(i+2 if i!=12 else 14,30,1 if i==12 else 2,4,O)
    g.rect(13,4,6,1,'#54e08a')
def clock(g):
    ring(g,7,14,7,HULL,'#0b2340'); g.disc(7,14,4,'#0b2340'); g.rect(7,11,1,4,GLOW); g.rect(7,14,3,1,GLOW)
def shelf(g):
    g.box(0,5,42,33,O,SHADE); r=random.Random(9)
    for y in(7,17,27):
        g.rect(2,y,38,9,'#1a2140'); x=4
        while x<37:
            k=r.choice(('#e07a3f','#46c49a','#5a8cf0','#8d63d6','#d8a478',HULL))
            if r.random()<.6: g.rect(x,y+3,4,6,k); g.rect(x,y+2,4,1,HULL); g.rect(x+1,y+5,1,3,'#ffffff')
            else: g.box(x,y+3,6,6,DEEP,SHADE); g.rect(x+2,y+5,2,2,k); x+=2
            x+=6
        g.rect(2,y+9,38,1,HULL)
    g.rect(0,37,42,1,O)
def counter(g,x,y,w,h,c):
    g.box(x+1,y+3,w-2,h-3,O,SHADE); g.box(x,y,w,6,O,HULL,1); g.rect(x+1,y+4,w-2,1,DEEP); g.rect(x+3,y+h-3,w-6,1,c)
def level(tint,trim):
    g=Img(64,FLOOR,tint); hi,lo=mix(tint,'#ffffff',.09),mix(tint,O,.35)
    for x in(0,32): g.rect(x,0,1,FLOOR-3,lo); g.rect(x+1,0,1,FLOOR-3,hi)
    g.rect(0,27,64,1,lo); g.rect(0,28,64,1,trim); g.rect(0,29,64,FLOOR-32,lo)
    g.rect(0,FLOOR-3,64,1,SHADE); g.rect(0,FLOOR-2,64,1,DEEP); g.rect(0,FLOOR-1,64,1,O); return g
def decos():
    """What hangs on a tower floor's wall, where nothing stands in front: a porthole and photos, each different."""
    def photo(draw,frame=HULL):
        g=Img(18,15); g.box(0,0,18,15,O,frame); g.rect(2,2,14,11,'#0b0f22'); draw(g); return g
    def stars(g,*at):
        for x,y in at: g.px(x,y,'#ffffff')
    def porthole(g):
        g=Img(15,15); g.disc(7,7,7,O); g.disc(7,7,6,HULL); g.disc(7,7,4,'#0d1533'); stars(g,(5,6),(9,9)); return g
    def saturn(g): g.disc(9,7,3,'#e8c49a'); g.rect(3,8,13,1,HULL); g.rect(7,6,5,1,'#d8a478'); stars(g,(3,3),(14,11))
    def earth(g): g.disc(10,6,3,'#5a8cf0'); g.rect(8,5,2,2,'#46c49a'); g.rect(11,7,2,1,'#46c49a'); g.rect(2,10,14,3,DIM); g.rect(5,11,3,1,SHADE); stars(g,(4,4))
    def rocket(g): g.rect(7,4,4,6,HULL); g.rect(8,2,2,2,'#ff5a4d'); g.rect(8,5,2,2,GLOW); g.rect(5,8,2,3,'#ff5a4d'); g.rect(11,8,2,3,'#ff5a4d'); g.rect(8,10,2,3,'#ff8a2a'); stars(g,(3,3),(14,5))
    def nebula(g): g.disc(7,7,4,'#8d63d6'); g.disc(11,8,3,'#5a8cf0'); g.disc(8,8,2,'#e07a8f'); stars(g,(3,3),(8,6),(12,9),(14,3),(4,11))
    def astronaut(g): g.disc(9,5,3,HULL); g.rect(8,4,3,2,'#1a2350'); g.rect(7,8,5,4,HULL); g.rect(5,8,2,2,HULL); g.rect(12,7,2,2,HULL); g.rect(8,9,3,1,'#ff5a4d'); stars(g,(3,3),(14,11))
    def comet(g):
        for i,c in enumerate((SHADE,DIM,'#b6b0ff',GLOW)): g.rect(3+i*2,10-i*2,3,2,c)
        g.disc(12,4,2,'#ffffff'); stars(g,(4,4),(13,10))
    def galaxy(g):
        g.rect(5,5,7,1,'#b6b0ff'); g.rect(3,6,3,2,'#8d63d6'); g.rect(7,7,4,2,'#ffffff'); g.rect(12,7,3,2,'#8d63d6'); g.rect(6,9,7,1,'#b6b0ff'); stars(g,(3,3),(14,4),(4,11))
    def mars(g): g.disc(9,7,4,'#e07a3f'); g.rect(7,5,2,2,'#ff8a2a'); g.rect(10,8,2,1,'#d8a478'); g.rect(8,9,1,1,'#d8a478'); stars(g,(3,11),(14,3))
    def saucer(g): g.disc(9,6,3,GLOW); g.rect(4,7,11,2,HULL); g.rect(6,9,7,1,SHADE); [g.px(x,8,'#ff5a4d') for x in(6,9,12)]; g.rect(7,11,5,1,'#54e08a')
    shots=(saturn,earth,rocket,nebula,astronaut,comet,galaxy,mars,saucer)
    return [porthole(None)]+[photo(f,SHADE if i%3==1 else HULL) for i,f in enumerate(shots)]
def props():
    d=badges('#e8f1ff'); P=Space.P
    g=d['wallTile']=Img(32,WALL,'#2a3557'); g.rect(0,0,32,3,'#1a2140'); g.rect(0,3,32,1,'#46568a'); g.rect(0,4,1,27,'#1f2847'); g.rect(1,4,1,27,'#34416a'); g.rect(0,31,32,7,'#1a2140'); g.rect(0,31,32,1,DIM); g.rect(0,37,32,1,O)
    for x,y in((3,6),(29,6),(3,28),(29,28)): g.px(x,y,'#46568a')
    def plate(c):
        g=Img(16,16,c); lo,hi=mix(c,O,.3),mix(c,'#ffffff',.06); g.rect(0,0,16,1,lo); g.rect(0,0,1,16,lo); g.rect(1,1,15,1,hi)
        for x,y in((3,3),(13,3),(3,13),(13,13)): g.px(x,y,lo)
        return g
    d['floorTile']=plate(hx('#4a567c'))
    for p in PROVIDERS: c=P[p][1]; d['room.'+p]=plate(mix(c,'#141a30',.6)); d['level.'+p]=level(mix(c,'#1b2340',.62),mix(c,'#ffffff',.2))
    d['room.break']=plate(hx('#5b6a8f')); d['level.break']=level(hx('#33406a'),hx(DIM)); d['room.meeting']=plate(hx('#8792b2')); d['level.meeting']=level(hx('#46557e'),hx(GLOW)); d['room.dev']=plate(hx('#4a5f6e')); d['level.dev']=cellar(FLOOR,'#4b4a50','#38373e','#b08a4e','#dcb878',SHADE,O); d['earth']=earth('#4d5573','#646d90')
    for p in PHASES: d['skyTile.'+p]=sky(p); d['window.'+p]=on_wall(29,lambda g: window(g,p))
    g=d['ground']=Img(64,10,'#6a7394'); g.rect(0,0,64,1,'#a9b4ca'); g.rect(8,3,10,3,'#525a78'); g.rect(9,5,8,1,'#8790b0'); g.rect(38,5,14,3,'#525a78'); g.rect(39,7,12,1,'#8790b0'); g.rect(28,2,3,1,'#525a78'); g.rect(58,4,2,1,'#525a78')
    d['lift']=elevator(22,FLOOR,O,'#1f2847',HULL,DIM,GLOW,SHADE,GLOW)
    g=d['roof']=Img(128,30); g.disc(24,26,13,O); g.disc(24,26,12,'#2f6f8f'); g.disc(21,23,6,'#5fb6d0'); g.rect(9,25,31,1,HULL); g.rect(0,26,128,4,O); g.rect(0,27,128,2,SHADE)
    for x in(56,68): g.box(x,12,11,9,O,'#2c4a9c'); g.rect(x+5,13,1,7,GLOW); g.rect(x+1,16,9,1,GLOW)
    g.rect(66,21,2,5,SHADE); g.rect(104,14,2,12,SHADE); g.disc(102,10,6,O); g.disc(102,10,5,HULL); g.disc(104,8,4,SHADE); g.rect(105,4,3,3,'#ff5a4d')
    for k,w,f in(('art',22,art),('board',44,board),('door',32,door),('clock',15,clock),('shelf',42,shelf),('saturn',30,saturn),('earthrise',34,earthrise),('porthole',23,porthole),('rocket',20,rocket)): d[k]=on_wall(w,f)
    g=d['plant']=Img(14,22); g.disc(6,7,6,'#2b5f7c'); g.rect(0,7,13,7,'#2b5f7c'); g.rect(5,4,2,10,'#3f9b5a'); g.rect(3,6,2,3,'#6fcf7f'); g.rect(7,5,3,2,'#6fcf7f'); g.rect(8,9,2,3,'#3f9b5a'); g.rect(2,4,1,4,GLOW); g.box(0,14,13,8,O,HULL); g.rect(2,17,9,1,GLOW)
    g=d['coffee']=Img(36,32); counter(g,0,14,36,18,GLOW); brewer(g,2,0,17,17,O,HULL,'#9fdcec','#4a2612',GLOW); g.box(21,10,5,6,O,'#ffffff'); g.box(28,10,5,6,O,'#ffffff')
    g=d['game']=Img(22,36); g.box(0,0,22,36,O,HULL,1); g.rect(2,2,18,4,'#8d63d6'); g.box(2,8,18,13,O,'#120c30'); g.disc(11,14,3,'#f6e8be'); g.rect(5,11,2,2,GLOW); g.rect(15,17,2,1,'#ff5a4d'); g.box(1,23,20,4,O,SHADE); g.rect(4,24,2,2,'#ff5a4d'); g.rect(15,24,2,2,GLOW); g.rect(4,30,14,1,'#8d63d6')
    g=d['table']=Img(88,18); g.box(4,12,80,6,O,SHADE); [g.rect(x-1,14,1,3,DEEP) for x in(24,44,64)] # the meeting table, its light on
    g.box(0,8,88,6,O,HULL,1); g.rect(1,12,86,1,GLOW); g.rect(41,9,6,1,DIM); g.rect(40,0,8,7,'#0b2340'); g.rect(41,1,5,1,GLOW); g.rect(41,3,3,1,GLOW); g.rect(39,0,1,7,DIM); g.rect(48,0,1,7,DIM)
    g=d['front']=Img(56,17); counter(g,0,3,56,14,GLOW); g.box(17,9,22,6,O,Space.P['desk'][0]); g.rect(20,11,16,1,'#ffffff'); g.rect(45,0,4,3,'#ff5a4d'); g.box(4,0,8,5,O,'#0b2340'); g.rect(6,2,4,1,GLOW)
    for i,g in enumerate(decos()): d[f'deco.{i}']=g
    d.update(extras(BIG,o=O,wood=SHADE,top=HULL,dark=DEEP,case=HULL,shade=SHADE,glass='#0b2340',water=DIM,paper='#ffffff',bean='#5a5fb0',beanLight='#7f86da',beanDark='#3b3f80',glow=GLOW,goods=['#ff5a4d','#e8c49a',GLOW,'#8d63d6']))
    for k in('snackbar','vending','rack'): g=d[k]; g.rect(2,g.h-1,g.w-4,1,GLOW) # they hover, like the desks
    return d
THEME=dict(id='space',name='Space Station',scale=4,
    css={'--bg':VOID,'--panel':'#141b33','--panel2':'#1f2a49','--ink':'#e8f1ff','--muted':'#a9b8d8','--line':'#3b4a78','--accent':'#b6b0ff','--accentInk':'#0b0f22','--alert':'#ffd23f','--alertInk':'#1b1626','--good':'#7df0a8','--bad':'#ff9b93'},
    fonts=dict(head="'Press Start 2P', monospace",body="VT323, monospace",bodySize=22),provider=tones(Space()),fps=4,
    office=dict(wall=WALL,wallProps=['window','art','board','door','saturn','clock','shelf']),tower=dict(floor=FLOOR,lift=22),breakProps=BREAK,crew=Space(),props=props,phases=lights(.7))
