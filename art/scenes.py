"""The scene behind the people in each room: eight to a theme, the same place in both worlds. lineart.py holds its own.
A scene is drawn on one canvas that wraps from left to right, so its tile joins whatever the width of the room."""
import math
from px import *
ROOMS=['anthropic','openai','google','xai','open','other','break','meeting']
W=96
class Scene(Img):
    """k d a l m: darkest to lightest of one wall colour; e the room's accent, f a second one, both quiet."""
    def __init__(s,h,G,t): super().__init__(W,h,t['a']); s.G=G; s.__dict__.update(t)
    def px(s,x,y,c): super().px(x%s.w,y,c)
    def hl(s,y,c,n=1): s.rect(0,y,W,n,c)
    def dots(s,pts,c): [s.px(x,y,c) for x,y in pts]
    def seg(s,x,y,x2,y2,c):
        n=max(abs(x2-x),abs(y2-y),1)
        for i in range(n+1): s.px(round(x+(x2-x)*i/n),round(y+(y2-y)*i/n),c)
    def arc(s,cx,cy,r,c,a=0,b=360):
        for i in range(a,b,2): s.px(round(cx+r*math.cos(math.radians(i))),round(cy-r*math.sin(math.radians(i))),c)
    def dome(s,x,y,w,h,c):
        """A round-topped shape."""
        r=w/2
        for i in range(w): q=round(r-math.sqrt(max(0,r*r-(i+.5-r)**2))); s.rect(x+i,y+q,1,h-q,c)
    def gothic(s,x,y,w,h,c):
        for i in range(w): q=round(abs(i+.5-w/2)**1.5*(w*.75)/(w/2)**1.5); s.rect(x+i,y+q,1,h-q,c)
STARS=[(5,7),(14,16),(23,5),(31,12),(44,8),(52,19),(61,5),(70,14),(79,9),(88,18),(38,21),(92,4)]
# ---------------------------------------------------------------- Original
def records(s):
    s.hl(33,s.d)
    for y in(4,18): # sleeves on two rails
        for i,x in enumerate((3,17,31)):
            c=(s.e,s.l,s.f,s.m,s.e,s.l)[(i+(y>9)*2)%6]; s.box(x,y,12,11,s.k,c); k=(i+(y>9))%3
            if k==0: s.disc(x+6,y+5,3,s.k); s.px(x+6,y+5,s.m)
            elif k==1: [s.rect(x+2,y+2+q*3,8,1,s.k) for q in range(3)]
            else: s.seg(x+2,y+8,x+9,y+2,s.k); s.seg(x+2,y+5,x+6,y+2,s.k)
        s.rect(1,y+11,44,1,s.m)
    s.disc(61,12,9,s.k); s.arc(61,12,7,s.l); s.arc(61,12,5,s.d); s.disc(61,12,3,s.e); s.px(61,12,s.k) # a big record
    s.rect(49,28,27,2,s.m); s.rect(50,30,25,s.G-30,s.d); [s.rect(x,32,2,s.G-33,(s.e,s.l,s.f,s.m)[x//3%4]) for x in range(52,73,3)]
    s.box(53,23,19,5,s.k,s.l); s.rect(56,22,10,1,s.m); s.seg(70,20,66,22,s.m)
    s.box(79,9,15,s.G-9,s.k,s.l); s.disc(86,16,4,s.k); s.disc(86,16,2,s.m); s.disc(86,29,6,s.k); s.disc(86,29,4,s.d); s.disc(86,29,2,s.m) # speaker
def billiards(s):
    for x in range(0,W,12): s.rect(x,31,1,s.G-31,s.d)
    s.hl(30,s.d); s.hl(31,s.m)
    s.box(4,4,20,25,s.k,s.l); s.rect(6,8,16,1,s.k); s.rect(6,23,16,1,s.k) # cue rack
    for i,x in enumerate((7,11,15,19)): s.rect(x,6,1,20,s.f); s.rect(x,19,1,7,s.e if i%2 else s.m)
    for x in(44,62): s.rect(x,0,1,5,s.k); [s.rect(x-2-i,5+i,5+2*i,1,s.e) for i in range(5)]; s.rect(x-4,10,9,1,s.f)
    s.rect(30,23,46,3,s.f); s.rect(32,22,42,1,s.e); s.rect(31,26,44,5,s.k); s.rect(34,31,4,s.G-31,s.k); s.rect(68,31,4,s.G-31,s.k)
    for x,c in((40,s.m),(50,s.f),(53,s.m),(56,s.f),(66,s.e)): s.rect(x,20,2,2,c)
    s.disc(85,13,8,s.k); s.disc(85,13,7,s.l); s.disc(85,13,5,s.d); s.arc(85,13,4,s.f); s.seg(80,13,90,13,s.k); s.seg(85,8,85,18,s.k); s.disc(85,13,1,s.e) # dartboard
def classroom(s):
    s.rect(6,5,56,25,s.m); s.rect(8,7,52,21,s.k); s.rect(6,30,56,1,s.d); s.rect(16,28,5,1,s.m)
    c=s.m; s.seg(13,22,20,11,c); s.seg(20,11,27,22,c); s.seg(13,22,27,22,c); s.arc(38,17,5,c); s.seg(38,17,42,13,c)
    for y,n in((11,8),(14,6),(17,9),(20,5)): s.rect(48,y,n,1,s.e)
    s.rect(77,23,11,2,s.f); s.rect(81,25,3,4,s.f); s.disc(82,15,7,s.e); s.rect(78,11,5,4,s.m); s.rect(83,16,4,3,s.m); s.arc(82,15,9,s.f,-70,110)
    s.rect(70,29,26,2,s.m); s.hl(33,s.d)
def nightloft(s):
    s.rect(4,3,88,30,s.k); s.disc(74,10,4,s.m); s.disc(76,9,3,s.k); s.dots([(10,7),(22,5),(36,9),(50,6),(60,12),(88,7)],s.m)
    for x,y,w in((4,20,9),(13,14,8),(21,23,9),(30,17,11),(41,10,8),(49,21,10),(59,16,9),(68,24,8),(76,18,9),(85,22,7)):
        s.rect(x,y,w,33-y,s.a); [s.px(x+2+i,y+3+j,s.f) for i in range(0,w-3,3) for j in range(0,30-y,4) if (x+i*5+j*3)%7<3]
    s.rect(0,0,4,33,s.l); s.rect(92,0,4,33,s.l); [s.rect(x,3,1,30,s.l) for x in(32,62)]; s.hl(2,s.l); s.hl(33,s.m,2)
def garage(s):
    s.rect(3,4,50,26,s.l); [s.px(x,y,s.d) for x in range(6,52,4) for y in range(7,29,4)]
    s.rect(9,8,3,15,s.e); s.rect(7,6,7,4,s.e); s.rect(9,6,3,2,s.l) # wrench
    s.rect(21,10,2,14,s.f); s.rect(17,8,10,4,s.m) # hammer
    s.seg(32,10,46,10,s.m); [s.rect(32,10+i,14-i,1,s.m) for i in range(5)]; s.rect(44,9,5,8,s.f) # saw
    s.arc(38,23,4,s.e); s.arc(38,23,3,s.e)
    s.rect(60,6,33,s.G-6,s.k); [s.rect(61,y,31,4,s.l) for y in range(7,s.G,5)]; s.rect(73,24,6,1,s.m)
def filing(s):
    for x,y in((3,12),(23,18),(43,12),(71,18)):
        s.rect(x,y,18,s.G-y,s.k)
        for j in range(y+1,s.G-3,8): s.rect(x+1,j,16,7,s.l); s.rect(x+6,j+2,6,2,s.m); s.rect(x+7,j+5,4,1,s.k)
    for x,y in((25,16),(73,16)): s.rect(x,y,13,2,s.m); s.rect(x+1,y-2,11,1,s.e); s.rect(x,y-3,12,1,s.m)
    s.rect(48,5,8,7,s.e); s.rect(46,10,12,2,s.d); s.disc(82,7,5,s.m); s.disc(82,7,4,s.d); s.rect(82,4,1,4,s.m); s.rect(82,7,3,1,s.m)
def kitchen(s):
    [s.hl(y,s.l) for y in range(20,34,5)]; [s.rect(x,20,1,14,s.l) for x in range(0,W,8)]
    s.hl(16,s.m,2); s.hl(18,s.d)
    for i,x in enumerate(range(4,26,9)): s.rect(x,11 if i%2 else 9,6,5 if i%2 else 7,(s.e,s.m,s.f)[i%3]); i%2 or s.rect(x+1,8,4,1,s.k); i%2 and s.rect(x+6,12,1,2,s.m)
    s.disc(36,8,6,s.k); s.disc(36,8,5,s.m); s.rect(36,4,1,5,s.k); s.rect(36,8,4,1,s.k) # clock
    s.box(46,2,20,13,s.m,s.k); [s.rect(49,5+i*3,n,1,s.m) for i,n in enumerate((6,7,5))]; s.rect(58,6,5,4,s.f); s.rect(63,7,1,2,s.f)
    s.box(69,2,15,13,s.k,s.m); s.rect(71,4,11,9,s.f); s.disc(78,7,1,s.m); s.rect(71,10,11,3,s.e); s.rect(73,9,4,1,s.e) # a painting
    for x in(90,): s.rect(x,0,1,5,s.k); [s.rect(x-1-i,5+i,3+2*i,1,s.f) for i in range(5)]; s.rect(x-1,10,3,1,s.m)
    s.hl(34,s.d,2)
def whiteboard(s):
    s.rect(5,4,58,25,s.k); s.rect(6,5,56,23,s.m); s.rect(6,29,56,1,s.l)
    s.seg(12,22,19,15,s.e); s.seg(19,15,25,18,s.e); s.seg(25,18,33,9,s.e); s.rect(10,8,1,16,s.d); s.rect(10,24,25,1,s.d)
    for i,(x,y) in enumerate(((41,8),(49,8),(41,16),(49,16))): s.rect(x,y,6,6,(s.f,s.l,s.l,s.e)[i])
    s.rect(70,3,20,27,s.l); [s.rect(70,y,20,1,s.d) for y in range(4,28,3)]; s.rect(70,29,20,2,s.m); s.rect(87,4,1,15,s.k)
    s.hl(34,s.d)
# ---------------------------------------------------------------- Space
def photo(s,x,y,kind,w=14,h=11):
    """The station's own pictures of planets, as quiet as the wall they hang on."""
    q=lambda c: mix(s.a,c,.5); s.box(x,y,w,h,s.m,s.k); cx,cy=x+w//2,y+h//2; s.dots([(x+2,y+2),(x+w-3,y+h-3),(x+w-4,y+2)],s.m)
    if kind=='saturn': s.disc(cx,cy,2,q('#e8c49a')); s.seg(cx-4,cy+1,cx+4,cy-1,q('#dfe6f2'))
    elif kind=='earth': s.disc(cx,cy,3,q('#5a8cf0')); s.rect(cx-2,cy-1,2,2,q('#46c49a')); s.px(cx+1,cy+1,q('#46c49a'))
    elif kind=='mars': s.disc(cx,cy,3,q('#e07a3f')); s.rect(cx-1,cy-1,2,1,q('#d8a478'))
    elif kind=='galaxy': s.rect(cx-3,cy-1,5,1,q('#b6b0ff')); s.rect(cx-1,cy,3,1,q('#ffffff')); s.rect(cx-1,cy+1,5,1,q('#8d63d6'))
    elif kind=='comet': s.seg(cx-4,cy+2,cx+1,cy-1,q('#5fe3ff')); s.disc(cx+2,cy-1,1,q('#ffffff'))
    else: s.rect(cx-1,cy-3,2,5,q('#dfe6f2')); s.rect(cx-2,cy,1,2,q('#ff8a7a')); s.rect(cx+1,cy,1,2,q('#ff8a7a')); s.px(cx-1,cy+2,q('#ff8a2a'))
def panels(s):
    for x in(0,48): s.rect(x,0,1,s.G,s.d)
    s.hl(s.G-8,s.d)
def hangar(s):
    panels(s); s.box(5,3,86,29,s.m,s.k,3); s.rect(7,5,82,25,s.d)
    for x in range(7,89): y=round(20+2.5*math.sin(x/9)+1.5*math.sin(x/4)); s.rect(x,y,1,30-y,s.e); z=round(25+2*math.sin(x/12+2)); s.rect(x,z,1,30-z,s.l)
    s.disc(76,11,3,s.f); s.seg(54,13,60,10,s.l); s.disc(61,10,1,s.m)
    s.rect(28,19,20,5,s.m); s.rect(30,18,13,1,s.k); [s.disc(x,26,2,s.k) for x in(30,38,46)]; s.rect(43,11,1,8,s.m); s.rect(41,9,6,3,s.m); s.px(45,10,s.k); s.rect(25,15,3,1,s.m); s.rect(27,16,1,4,s.m)
    for x in range(0,W,8): [s.rect(x+i,33+i,4,1,s.f) for i in range(3)]
def hydro(s):
    panels(s)
    for y in(13,27):
        s.rect(3,y-11,46,1,s.f); s.rect(3,y-10,46,1,s.l); s.rect(3,y,46,3,s.m); s.rect(3,y+3,46,1,s.k)
        for i,x in enumerate(range(7,48,8)):
            n=(5,7,4,6)[(i+y)%4]; s.rect(x,y-n,1,n,s.e); s.rect(x-2,y-n,2,2,s.e); s.rect(x+1,y-n+1,2,2,s.e); n>5 and s.rect(x-1,y-n-1,3,1,s.e)
    [s.rect(x,1,1,31,s.k) for x in(3,48)]; photo(s,53,4,'saturn'); photo(s,53,19,'mars')
    s.box(72,4,18,28,s.k,s.m,2); s.rect(75,7,12,22,s.k); s.rect(75,13,12,16,s.l); s.rect(75,13,12,1,s.f); s.dots([(78,18),(83,16),(80,23),(85,25)],s.f); s.seg(81,28,79,20,s.e); s.seg(81,28,84,19,s.e)
def observatory(s):
    panels(s); s.disc(30,18,17,s.m); s.disc(30,18,15,s.k); s.dots([(21,9),(26,6),(36,7),(41,13),(18,16),(43,18)],s.m)
    for y in range(4,33):
        for x in range(16,45):
            if (x-30)**2+(y-18)**2<=200 and (x-25)**2+(y-37)**2<=380: s.px(x,y,s.e if (x-25)**2+(y-37)**2<=330 else s.f)
    s.rect(22,21,6,4,s.l); s.rect(24,25,3,3,s.l); s.rect(33,24,5,3,s.l)
    for i in range(20): s.rect(62+i,20-i*3//5,3,5,s.m) # telescope
    s.rect(81,6,4,8,s.f); s.rect(60,20,3,5,s.k); s.rect(71,20,2,8,s.k); s.seg(72,27,65,s.G-1,s.k); s.seg(72,27,79,s.G-1,s.k); photo(s,78,20,'saturn')
def airlock(s):
    panels(s); s.rect(0,6,W,18,s.k); s.hl(5,s.m); s.hl(24,s.m)
    for x,y,r,c in((6,15,5,s.l),(13,12,4,s.e),(19,17,4,s.l),(80,13,5,s.l),(87,16,4,s.e),(92,11,3,s.l),(72,18,3,s.l)): s.disc(x,y,r,c)
    s.rect(0,0,W,5,s.a); s.hl(5,s.m); s.disc(77,14,3,s.f); s.seg(72,16,82,12,s.m); s.dots([(4,9),(12,20),(22,9),(25,20),(70,9),(76,21),(90,21),(84,8)],s.f)
    s.disc(47,19,18,s.d); s.disc(47,19,16,s.m); s.disc(47,19,13,s.l); s.arc(47,19,8,s.k); s.arc(47,19,7,s.k); [s.seg(47,19,47+a,19+b,s.k) for a,b in((7,0),(-7,0),(0,7),(0,-7))]; s.disc(47,19,2,s.f)
    [s.px(47+round(14.5*math.cos(i*math.pi/4)),19+round(14.5*math.sin(i*math.pi/4)),s.k) for i in range(8)]
def cargo(s):
    panels(s); s.hl(2,s.m,2); s.hl(4,s.k); s.rect(70,4,1,8,s.m); s.rect(67,12,7,3,s.m); s.arc(70,17,3,s.f,180,400)
    def crate(x,y,w,h,c,kind):
        s.box(x,y,w,h,s.k,c); s.box(x+2,y+2,w-4,h-4,s.d,c)
        if kind==0: s.seg(x+3,y+3,x+w-4,y+h-4,s.d); s.seg(x+w-4,y+3,x+3,y+h-4,s.d)
        elif kind==1: s.rect(x+w//3,y+1,2,h-2,s.d); s.rect(x+w*2//3,y+1,2,h-2,s.d)
        else: s.rect(x+4,y+4,6,4,s.f); s.rect(x+5,y+h-5,w-10,1,s.d)
    photo(s,38,8,'comet'); crate(3,24,18,s.G-24,s.l,0); crate(21,24,24,s.G-24,s.m,1); crate(9,9,20,15,s.l,2); crate(47,28,15,s.G-28,s.l,0); crate(62,22,28,s.G-22,s.l,1)
def bunks(s):
    panels(s)
    for x in(3,53):
        for y in(3,19):
            s.box(x,y,38,14,s.m,s.k,2); s.rect(x+2,y+9,34,3,s.l); s.rect(x+4,y+7,8,3,s.m); s.rect(x+13,y+8,22,4,s.e); s.rect(x+30,y+3,4,1,s.f)
    s.rect(3+28,4,8,12,s.l); [s.rect(x,4,1,12,s.d) for x in(33,36)]
    photo(s,13,4,'galaxy',11,7); photo(s,63,20,'rocket',11,8)
    for x in(44,49): s.rect(x,2,1,s.G-2,s.m)
    [s.rect(44,y,6,1,s.m) for y in range(5,s.G,5)]
def galley(s):
    panels(s)
    s.box(2,2,15,12,s.d,s.l); s.rect(7,11,5,1,s.m); s.disc(41,7,6,s.k); s.disc(41,7,5,s.m); s.disc(41,7,4,s.k); s.rect(41,4,1,4,s.f); s.rect(41,7,3,1,s.f) # a cupboard, a clock
    photo(s,18,2,'earth',15,12)
    s.hl(28,s.m); s.hl(29,s.d)
    s.box(52,8,22,15,s.d,s.m,1); s.rect(54,10,13,10,s.k); s.rect(69,10,3,2,s.f); s.rect(69,14,3,1,s.d); s.rect(69,17,3,1,s.d); s.rect(57,16,7,2,s.l) # oven
    for i,x in enumerate((5,13,21,29)): s.rect(x,19,6,9,(s.e,s.m,s.f,s.m)[i]); s.rect(x+1,18,4,1,s.d); s.rect(x+1,22,4,2,s.a) # food pouches
    s.rect(40,21,7,7,s.m); s.rect(47,23,2,3,s.m)
    s.box(80,4,12,24,s.d,s.l,1); [s.rect(83,y,6,3,c) for y,c in((7,s.e),(13,s.f),(19,s.e))]
def bridge(s):
    s.rect(0,3,W,19,s.k); s.hl(2,s.m); s.hl(22,s.m); s.dots([(x,y) for x,y in STARS if 3<y<21],s.m)
    s.disc(66,13,6,s.e); s.seg(57,16,75,10,s.f); s.seg(57,17,75,11,s.f); s.disc(16,10,2,s.l); s.seg(40,15,46,12,s.l); s.disc(47,11,1,s.m)
    for x in(0,32,80): [s.rect(x+(y-3)//4,y,2,1,s.m) for y in range(3,22)]
    s.hl(25,s.l,7); s.hl(32,s.d)
    for i,x in enumerate((4,28,52,76)):
        s.box(x,24,16,8,s.d,s.k,1)
        if i%2: [s.rect(x+3+q*3,30-n,2,n,s.f) for q,n in enumerate((2,4,3,5))]
        else: s.seg(x+2,29,x+6,26,s.e); s.seg(x+6,26,x+9,29,s.e); s.seg(x+9,29,x+13,26,s.e)
# ---------------------------------------------------------------- Neon
def jukebox(s):
    s.hl(30,s.d)
    for j in range(16):
        w=round(math.sqrt(256-(15-j)**2)) if j<16 else 0
        if j<7 or j%3: s.rect(28-w,14+j,2*w,1,s.e if j<8 else s.f)
    for x in(3,52): s.seg(x,30,x+2,12,s.k); s.seg(x+1,30,x+3,12,s.k); [s.seg(x+3,12,x+3+a,12+b,s.k) for a,b in((-7,3),(-6,-3),(7,3),(6,-3),(0,-5))]
    s.dome(68,4,22,s.G-4,s.m); s.dome(70,6,18,s.G-8,s.k); s.dome(72,8,14,12,s.e); s.dome(75,11,8,9,s.k); s.rect(72,23,14,1,s.f); [s.rect(x,26,1,s.G-30,s.l) for x in range(73,86,3)]
def laser(s):
    for x,w,h in((4,16,18),(40,12,24),(68,20,16)): s.rect(x,s.G-h,w,h,s.k); s.rect(x,s.G-h,w,1,s.e); s.rect(x,s.G-h,1,h,s.l); s.rect(x+3,s.G-h+4,w-6,2,s.l)
    s.seg(0,4,95,27,s.e); s.seg(0,25,95,2,s.f); s.seg(20,0,62,30,s.l)
    for x,y in((28,20),(84,10)): s.disc(x,y,6,s.a); s.arc(x,y,6,s.m); s.arc(x,y,3,s.e); s.px(x,y,s.f)
def aquarium(s):
    fish=["..xx..x",".xxxxxx","xoxxxx.",".xxxxxx","..xx..x"]; octo=["..xxx..",".xxxxx.","xxoxoxx","xxxxxxx",".x.x.x.","x.x.x.x"]; crab=["x.....x",".x...x.",".xxxxx.","xxoxoxx","xxxxxxx",".x...x."]
    for n,(x,w) in enumerate(((3,42),(51,42))):
        s.box(x,1,w,6,s.m,s.k,1); s.rect(x+4,3,w-8,2,s.f if n else s.e) # lit sign, like a cabinet's
        s.box(x,7,w,25,s.m,s.k); s.rect(x+1,8,w-2,1,s.e); s.rect(x+1,28,w-2,3,s.l)
        s.rect(x,32,w,s.G-32,s.k); s.rect(x+w//2-3,35,2,3,s.f); s.rect(x+w//2+2,35,2,3,s.f)
        for a,h in((4,9),(8,6),(w-7,11),(w-11,6)): [s.px(x+a+(j//2)%2,27-j,s.e) for j in range(h)]
    def put(x,y,r,c,flip=0): s.spr(x,y,[q[::-1] for q in r] if flip else r,{'x':c,'o':s.k})
    put(10,12,fish,s.f); put(29,15,fish,s.e,1); put(19,21,crab,s.f)
    put(68,11,octo,s.f); put(58,18,fish,s.e); put(80,20,fish,s.f,1)
    for x,y in((21,12),(22,16),(20,18),(41,10),(56,13),(79,12),(80,16),(64,25)): s.px(x,y,s.m)
def drive(s):
    H=24; s.rect(0,0,W,H,s.d); s.dots([(x,y) for x,y in STARS if y<15],s.m)
    for j in range(13):
        w=round(math.sqrt(169-(12-j)**2)); 
        if j<6 or j%3: s.rect(48-w,H-13+j,2*w,1,s.e)
    for x in range(W): y=min(abs((x-14)%96)*6//10 if (x-14)%96<48 else (96-(x-14)%96)*6//10,8+abs(x%22-11)//2); (x<30 or x>66) and s.rect(x,H-10+y if y<10 else H-1,1,max(1,10-y),s.k)
    s.rect(0,H,W,s.h-H,s.k); s.hl(H,s.f)
    for y in(26,29,33,38): s.hl(y,s.l)
    for i in range(-10,11): d=s.h-H; n=min(d,max(0,47-abs(i*5))*d//max(1,abs(i*9))); s.seg(48+i*5,H+1,48+i*5+i*9*n//d,H+max(1,n-1),s.l)
def diy(s):
    def cab(x,done):
        c=s.m; g=s.G; s.rect(x,6,20,g-6,s.k if done else s.a); s.box(x,6,20,g-6,c,None); s.rect(x,12,20,1,c); s.box(x+3,14,14,10,c,s.d); s.rect(x,27,20,1,c)
        if done: s.rect(x+2,8,16,3,s.e); s.rect(x+4,28,2,2,s.f)
        else: s.seg(x+1,g-1,x+18,28,s.l); s.seg(x+5,16,x+9,21,s.f); s.seg(x+9,21,x+8,30,s.f); s.seg(x+12,18,x+13,31,s.e)
    cab(3,0); cab(70,1)
    s.rect(28,24,36,2,s.m); s.rect(30,26,2,s.G-26,s.l); s.rect(60,26,2,s.G-26,s.l); s.box(34,16,12,8,s.m,s.k); s.rect(36,18,8,4,s.e); s.rect(50,21,9,3,s.f); s.rect(53,18,2,3,s.m)
    s.rect(30,4,34,1,s.m); s.rect(34,5,2,7,s.l); s.rect(33,9,4,3,s.f); s.rect(43,5,2,8,s.e); s.arc(54,9,3,s.m); s.arc(54,9,4,s.m,30,300)
def prizes(s):
    for n,y in enumerate((14,29)):
        s.hl(y,s.m); s.hl(y+1,s.k,2)
        for i in range(8):
            x=3+i*12+n*5; c=(s.e,s.f,s.l)[(i+n)%3]; k=(i+n*2)%4
            if k==0: s.rect(x,y-7,7,7,c); s.rect(x,y-9,2,2,c); s.rect(x+5,y-9,2,2,c); s.px(x+2,y-5,s.k); s.px(x+4,y-5,s.k)
            elif k==1: s.disc(x+3,y-4,3,c); s.px(x+2,y-5,s.m)
            elif k==2: s.rect(x,y-6,7,6,c); s.rect(x+3,y-8,1,8,s.m); s.rect(x+1,y-8,5,1,s.m)
            else: s.rect(x+1,y-8,4,3,c); s.rect(x,y-5,6,3,c); s.rect(x+1,y-2,1,2,c); s.rect(x+4,y-2,1,2,c)
    for x in range(0,W,12): s.rect(x,s.G-9,10,5,s.l); s.px(x,s.G-7,s.a); s.px(x+9,s.G-7,s.a); s.rect(x+3,s.G-7,4,1,s.m)
def snack(s):
    for x in range(0,W,12): s.rect(x,0,6,5,s.e); s.rect(x+6,0,6,5,s.m); s.rect(x+1,5,4,1,s.e); s.rect(x+7,5,4,1,s.m)
    s.box(4,10,22,s.G-14,s.m,s.k); s.rect(4,10,22,4,s.f); [s.disc(x,y,2,s.m) for x,y in((9,27),(13,25),(17,27),(21,26),(11,29),(19,29))]; s.rect(12,17,6,3,s.l) # popcorn
    s.box(33,10,30,16,s.f,s.k,1); s.rect(37,17,16,4,s.e); s.rect(36,16,18,2,s.m); s.rect(36,20,18,2,s.m); s.seg(55,14,59,14,s.m); s.rect(56,17,4,1,s.m); s.rect(56,20,3,1,s.m) # hot dog sign
    for x,c in((70,s.e),): [s.rect(x+j//5,15+j,9-2*(j//5),1,c) for j in range(13)]; s.rect(x-1,14,11,1,s.m); s.rect(x+5,8,1,6,s.m); s.rect(x+2,19,5,3,s.m)
    s.arc(88,16,6,s.f); s.arc(88,16,5,s.f); s.rect(88,12,1,5,s.m); s.rect(88,16,3,1,s.m) # a neon clock
    s.hl(29,s.m); s.hl(30,s.d)
def vip(s):
    for y in range(s.G):
        for x in range(W):
            if (x+y)%16==0 or (x-y)%16==0: s.px(x,y,s.d)
    for x in range(0,W,16): [s.px(x+8*(j%2),j*8,s.m) for j in range(6)]
    for x in(0,84): [s.rect(x+i,0,1,s.G,(s.k,s.l,s.e,s.l)[i%4]) for i in range(12)]; s.rect(x,18,12,2,s.f)
    s.disc(48,11,8,s.k); s.arc(48,11,8,s.f); s.spr(43,6,["....x....","....x....","xxxxxxxxx",".xxxxxxx.","..xxxxx..",".xxx.xxx.",".x.....x."],{'x':s.f})
    s.rect(20,26,56,s.G-26,s.l); s.rect(20,25,56,1,s.m); [s.rect(x,27,1,s.G-27,s.d) for x in range(30,76,9)]
# ---------------------------------------------------------------- Library
def books(s,x,y,w,h,c=None):
    c=c or(s.l,s.m,s.e); i=x; n=0
    while i<x+w: q=(3,2,3,4)[n*7%4]; t=(n*5)%3; s.rect(i,y+t,min(q,x+w-i),h-t,c[(n*3+n//4)%len(c)]); i+=q+(1 if n%5==4 else 0); n+=1; s.rect(i-1,y+t,1,h-t,s.k)
def bakery(s):
    s.dome(4,8,38,s.G-8,s.l); s.arc(23,27,18,s.m,0,180); s.dome(11,17,24,16,s.k); s.dome(15,23,16,10,s.e); s.dome(19,27,8,6,s.f); s.rect(3,33,40,2,s.m) # oven
    s.rect(20,0,6,9,s.l); s.rect(13,38,20,s.G-38,s.k)
    s.rect(50,3,42,s.G-3,s.k)
    for n,y in enumerate((13,24,35)):
        s.rect(50,y,42,2,s.m)
        if n==1: books(s,52,y-8,38,8); continue # cookbooks: still a library
        for x in(53,66,79):
            if n==0: s.dome(x,y-6,11,6,s.p); [s.seg(x+q,y-4,x+q-1,y-2,s.m) for q in(3,6,9)] # loaves
            else: [s.rect(x+1+q,y-6+(q%2),2,6-(q%2),s.p) for q in(0,3,6)]; s.rect(x,y-3,11,3,s.m) # baguettes in a basket
def lamps(s):
    for x in(4,36,68): s.dome(x,2,20,24,s.k); s.dome(x+1,3,18,22,s.d); s.rect(x+10,3,1,22,s.k); s.rect(x,14,20,1,s.k)
    s.hl(33,s.m,2); s.hl(35,s.k)
    for x in(28,60,92): s.rect(x-5,22,12,4,s.e); s.rect(x-4,21,10,1,s.e); s.rect(x,26,2,6,s.f); s.rect(x-3,32,8,1,s.f)
def stained(s):
    for n,x in enumerate((4,36,68)):
        s.gothic(x,1,24,31,s.m); s.gothic(x+2,4,20,27,s.k)
        for y in range(6,31):
            for i in range(20):
                if (abs(i-9.5)**1.5*15/9.5**1.5)+4<y-1:
                    u,v=(i+y)//6,(i-y+60)//6
                    if (i+y)%6 and (i-y)%6: s.px(x+2+i,y,(s.e,s.l,s.d,s.g,s.d,s.l)[(u*2+v+n)%6])
        s.rect(x-1,32,26,2,s.m)
def clocktower(s):
    for x in(2,72): s.gothic(x,3,22,s.G-3,s.d); s.gothic(x+2,6,18,s.G-6,s.k); s.rect(x+10,8,2,s.G,s.d)
    s.disc(48,18,17,s.k); s.disc(48,18,16,s.m); s.disc(48,18,13,s.d)
    for i in range(12): a=i*math.pi/6; s.rect(48+round(11*math.cos(a)),18+round(11*math.sin(a)),1,1,s.m)
    s.rect(47,10,2,9,s.e); s.seg(48,18,55,22,s.e); s.seg(48,19,55,23,s.e)
    for x,y,r in((12,25,5),(85,20,6)): s.disc(x,y,r,s.l); s.disc(x,y,2,s.k); [s.rect(x+round((r+1)*math.cos(i*math.pi/4)),y+round((r+1)*math.sin(i*math.pi/4)),1,1,s.l) for i in range(8)]
def press(s):
    s.rect(6,8,4,s.G-8,s.m); s.rect(34,8,4,s.G-8,s.m); s.rect(3,5,38,5,s.m); s.rect(20,2,4,16,s.e); [s.rect(20,y,4,1,s.k) for y in range(3,18,2)]; s.rect(12,18,20,4,s.m); s.rect(24,14,14,1,s.e); s.rect(4,28,36,3,s.m); s.rect(13,26,18,2,s.e)
    for x in range(46,92): s.px(x,4+(x-46)*(92-x)//260,s.l)
    for x in(49,64,79): s.rect(x,6,11,14,s.e); [s.rect(x+2,y,7 if y<16 else 4,1,s.d) for y in(9,11,13,16)]; s.rect(x+5,5,1,2,s.k)
    s.rect(47,25,46,s.G-25,s.k); [s.rect(48+i*9,26+j*5,8,4,s.l) for i in range(5) for j in range(4)]; [s.rect(51+i*9,28+j*5,2,1,s.m) for i in range(5) for j in range(4)]
def cards(s):
    s.hl(3,s.m,2); s.hl(5,s.k)
    for j,y in enumerate(range(6,s.G-4,9)):
        for x in range(0,W,16): s.rect(x,y,16,9,s.k); s.rect(x+1,y,14,8,s.l); s.rect(x+5,y+2,6,2,s.e); s.rect(x+7,y+5,2,1,s.m)
    s.rect(33,15,14,8,s.k); s.rect(34,17,12,7,s.m); [s.rect(35,16+i,10,1,s.e) for i in(0,2)] # one drawer is open
def parlour(s):
    for x in range(0,W,8): s.rect(x,0,2,31,s.l)
    s.box(6,4,40,s.G-4,s.k,s.m)
    for y in(15,26):
        s.rect(7,y,38,1,s.k); [s.disc(x,y-4,3,s.l) or s.arc(x,y-4,2,s.d) for x in((12,21,30,39) if y==15 else (12,39))]
    s.rect(20,21,10,5,s.e); s.rect(22,20,6,1,s.e); s.px(25,19,s.k); s.rect(30,22,2,1,s.e); s.rect(32,21,1,1,s.e); s.rect(18,22,1,3,s.e); s.rect(19,22,1,1,s.e)
    s.rect(71,0,1,7,s.k); s.dome(62,7,20,8,s.f); [s.rect(x,15,1,1,s.k) for x in range(63,82,3)]
    s.rect(58,28,26,2,s.m); s.rect(70,30,2,s.G-30,s.m); s.rect(61,24,5,4,s.e); s.rect(75,24,5,4,s.e); s.rect(66,25,1,2,s.e); s.rect(80,25,1,2,s.e)
    s.box(85,7,13,16,s.k,s.m); s.rect(87,9,9,12,s.e); s.seg(91,11,91,19,s.k); [s.seg(91,y+2,91+q,y,s.k) for y in(11,14) for q in(-3,3)] # a pressed fern
    s.rect(48,6,9,s.G-6,s.k); s.rect(49,7,7,s.G-8,s.m); s.rect(47,5,11,1,s.k); s.disc(52,11,2,s.e); s.px(52,11,s.k); s.px(52,10,s.k); s.rect(50,16,5,14,s.k); s.rect(52,17,1,9,s.e); s.disc(52,27,1,s.e) # a grandfather clock
def roundtable(s):
    for x in(2,50): s.rect(x,2,8,s.G-2,s.l); s.rect(x-2,0,12,3,s.m); s.rect(x-2,s.G-4,12,4,s.m); s.rect(x+2,4,1,s.G-9,s.d); s.rect(x+5,4,1,s.G-9,s.d)
    s.rect(18,4,24,1,s.k); [s.rect(19,5+j,22 if j<14 else 22-2*(j-13),1,s.e) if j<14 else s.rect(19+j-13,5+j,22-2*(j-13),1,s.e) for j in range(23)]; s.spr(26,9,["x.x.x.x","xxxxxxx",".xxxxx.",".xxxxx."],{'x':s.f})
    s.disc(76,13,9,s.k); s.disc(76,13,8,s.g); s.rect(75,5,2,17,s.m); s.rect(68,12,17,2,s.m)
def hang(d,floor,tones,line,boards):
    """For a theme whose walls are a plain pattern: its picture and its clock on every floor of the tower, as faint drawings.
    tones(room): what their dark, middle and light parts become. The office has the same walls, over a floor.
    line: where they meet. boards(room): the floor's two colours."""
    for room in ROOMS:
        wall=d['level.'+room]; g=Img(W,floor); assert W%wall.w==0,f'{room} would not join'; g.tile(wall,0,0,W,floor)
        for k,x in(('art',14),('clock',64)):
            for y,row in enumerate(d[k].b):
                for i,c in enumerate(row): c[3] and g.px(x+i,y,tones(room)[sum(c[:3])//256])
        d['level.'+room]=g
    for room in ROOMS+['dev']: d['room.'+room]=backed(d['level.'+room],4,line); d['floor.'+room]=ground('slab' if room=='dev' else 'check' if room=='break' else 'plank',*boards(room))
SCENES=dict(original=[records,billiards,classroom,nightloft,garage,filing,kitchen,whiteboard],space=[hangar,hydro,observatory,airlock,cargo,bunks,galley,bridge],
    neon=[jukebox,laser,aquarium,drive,diy,prizes,snack,vip],library=[bakery,lamps,stained,clocktower,press,cards,parlour,roundtable])
KIND={t:dict(zip(ROOMS,k.split())) for t,k in dict(original='plank carpet plank slab slab carpet check carpet',space='plate mesh plate plate slab plate check plate',neon='carpet mesh check mesh slab check check carpet',
    library='plank carpet slab slab plank plank plank slab',lineart='plank mesh slab mesh slab plank check plank').items()}
def ground(kind,a,b):
    """An office floor seen from a little above: everything on it is wider than it is deep. a: the floor, b: its seams or second colour."""
    g=Img(*dict(plank=(48,12),carpet=(16,8),slab=(32,16),check=(16,8),plate=(32,12),mesh=(12,6))[kind],a)
    if kind=='plank': g.rect(0,5,48,1,b); g.rect(0,11,48,1,b); g.rect(12,0,1,5,b); g.rect(36,6,1,5,b)
    elif kind=='slab': g.rect(0,7,32,1,b); g.rect(0,15,32,1,b); g.rect(4,0,1,7,b); g.rect(20,8,1,7,b)
    elif kind=='check': g.rect(0,0,8,4,b); g.rect(8,4,8,4,b)
    elif kind=='plate': g.rect(0,11,32,1,b); g.rect(31,0,1,12,b); [g.px(x,y,b) for x in(2,28) for y in(2,8)]
    elif kind=='mesh': g.rect(0,5,12,1,b); g.rect(11,0,1,6,b)
    else: g.rect(3,2,2,1,b); g.rect(11,6,2,1,b)
    return g
def backed(level,strip,line):
    """An office wall from a tower floor: the same place without its boards."""
    g=level.crop(0,0,level.w,level.h-strip+1); Img.rect(g,0,g.h-1,g.w,1,line); return g
def ramp(wall,dark,accent,second,k=.42):
    """The quiet colours of one wall: nothing in a scene stands out as much as the people in front of it."""
    return dict(a=hx(wall),k=mix(wall,dark,.5),d=mix(wall,dark,.25),l=mix(wall,'#ffffff',.08),m=mix(wall,'#ffffff',.18),e=mix(wall,accent,k),f=mix(wall,second,k-.02))
def rooms(d,theme,tones,floor,strip,boards):
    """Puts room.*, floor.* and level.* in d: the office's wall and floor, and a whole floor of the tower. tones(room, tower): the wall's colours.
    strip(image, room): draws the tower's floor on the lowest rows and says how many there are. boards(room, tones): the office floor's two colours."""
    for room,scene in zip(ROOMS,SCENES[theme]):
        t=tones(room,False); g=d['room.'+room]=Scene(46,45,t); scene(g); g.rect(0,45,W,1,t['k']); d['floor.'+room]=ground(KIND[theme][room],*boards(room,t))
        t=tones(room,True); g=Scene(floor,floor-strip(Scene(floor,floor,t),room),t); scene(g); strip(g,room); d['level.'+room]=g
