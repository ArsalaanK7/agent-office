"""Things for the break room and the developer room, one drawing each. A theme gives its colours and sizes, so they match its other furniture.
c: o outline, wood top dark (furniture), case shade (machines), glass, water, paper, bean beanLight beanDark, glow (lights and code), goods (four colours)."""
from px import *
def goods(g,c,x,y,w,step,wide,tall,first=0):
    """A shelf of things that stand on y."""
    for n,i in enumerate(range(x,x+w-wide+1,step)): h=tall-(n+first)%2; g.rect(i,y-h,wide,h,c['goods'][(n+first)%4])
def snackbar(c,w,h):
    """A counter with a glass case of snacks, a cookie jar and cups."""
    g=Img(w,h); o=c['o']; y=h//2; n=w*3//5; b=h-y
    g.box(1,0,n,y+1,o,c['glass']); goods(g,c,3,y//2,n-4,4,3,min(4,y//2-2)); g.rect(2,y//2,n-2,1,o); goods(g,c,4,y,n-5,5,3,min(4,y//2-2),2)
    j=max(5,w//7); g.box(n+3,y-j-1,j,j+2,o,c['paper']); g.rect(n+4,y-j//2,j-2,j//2,c['goods'][1]); g.rect(n+4,y-j-2,j-2,1,o); g.rect(n+3,y-j-1,j,1,o)
    k=n+j+5
    if w-k>4: g.box(k,y-4,min(6,w-k-1),5,o,c['goods'][0]); g.px(k+2,y-5,o)
    g.box(1,y+2,w-2,b-2,o,c['wood']); g.box(0,y,w,4,o,c['top'])
    for x in range(4,w-4,4): g.rect(x,y+5,2,b-7,c['dark'])
    return g
def cooler(c,w,h):
    """A water bottle upside down on its stand, with a cold and a warm tap."""
    g=Img(w,h); o=c['o']; b=h*2//5
    g.box(1,0,w-2,b,o,c['water'],1); g.rect(2,1,w-4,2,c['paper']); g.rect(3,4,1,b-6,c['paper']); g.rect(3,b-1,w-6,2,o)
    g.box(0,b+1,w,h-b-1,o,c['case']); g.rect(1,h-3,w-2,2,c['shade']); g.box(2,b+3,w-4,7,o,c['dark']); g.rect(3,b+4,2,2,c['goods'][2]); g.rect(w-5,b+4,2,2,c['goods'][0]); g.rect(w//2-1,b+7,2,2,c['paper']); return g
def vending(c,w,h):
    """The drink machine: a lit sign, three rows of cans, a coin slot and the hatch."""
    g=Img(w,h); o=c['o']; n=w*2//3; rows=3 if h>25 else 2; k=(h-15)//rows
    g.box(0,0,w,h,o,c['case'],1); g.rect(2,2,w-4,3,c['glow']); g.rect(1,h-2,w-2,1,c['shade']); g.box(2,6,n,k*rows+2,o,c['glass'])
    for i in range(rows): goods(g,c,4,6+k*(i+1),n-4,3,2,k-1,i); g.rect(3,6+k*(i+1),n-2,1,o)
    g.rect(n+3,8,w-n-5,3,o); g.rect(n+3,13,w-n-5,1,c['glow']); g.box(3,h-6,n-2,4,o,c['dark']); return g
def beanbag(c,w,h):
    g=Img(w,h); within=lambda x,y,a,b,r,s: ((x+.5-a*w)/(r*w))**2+((y+.5-b*h)/(s*h))**2<=1
    for y in range(h):
        for x in range(w):
            if within(x,y,.5,.7,.47,.29) or within(x,y,.38,.46,.27,.42): g.px(x,y,c['beanDark'] if y>h*.8 else c['beanLight'] if within(x,y,.33,.34,.14,.2) else c['bean'])
    g=g.outlined(c['o']); g.rect(w*3//8,0,2,2,c['o'])
    for x in range(w//2,w-4): g.px(x,h//2+1+(x-w//2)//5,c['beanDark']) # the fold of the seat
    return g
def sofa(c,w,h):
    """A lounge sofa for two: a back, two arms, two seat cushions."""
    g=Img(w,h); o=c['o']; y=h//2; a=w//7
    g.box(a//2,0,w-a,y+3,o,c['bean'],1); g.rect(w//2,2,1,y-2,c['beanDark']); g.rect(a//2+2,1,w-a-4,1,c['beanLight'])
    g.box(a-1,y,w-2*a+2,h-y-2,o,c['beanDark']); g.box(a-1,y,w//2-a+2,5,o,c['beanLight']); g.box(w//2,y,w//2-a+1,5,o,c['beanLight'])
    for x in(0,w-a): g.box(x,y-3,a,h-y+1,o,c['bean'],1); g.rect(x+1 if not x else w-3,h-2,2,2,o)
    return g
def fountain(c,w,h):
    """A small water feature: a jet that falls from a bowl into a stone basin."""
    g=Img(w,h); o=c['o']; m=w//2; b=h//4; t=h*2//5
    g.rect(m-1,1,2,t,c['water']); g.px(m-1,0,c['paper'])
    for d in(-1,1):
        for i in range(2,w//3): g.px(m+d*i-(d>0),2+(i-2)**2//3,c['water'])
    g.box(m-2,t,4,h-t-b+2,o,c['shade']); g.box(w//5,t,w-2*(w//5),5,o,c['case'],1); g.rect(w//5+2,t+1,w-2*(w//5)-4,1,c['water'])
    for x in(w//5+1,w-w//5-2): g.rect(x,t+5,1,h-t-b-5,c['water'])
    g.box(0,h-b,w,b,o,c['case'],1); g.rect(2,h-b+1,w-4,2,c['water']); g.rect(4,h-b+1,3,1,c['paper']); g.rect(1,h-2,w-2,1,c['shade']); return g
def aquarium(c,w,h):
    """A fish tank on its cabinet."""
    g=Img(w,h); o=c['o']; y=h*3//5
    g.box(0,0,w,y,o,c['water']); g.rect(1,1,w-2,2,c['case']); g.rect(2,y-3,w-4,2,c['shade'])
    for n,(x,j) in enumerate(((w//5,y//3),(w*3//5,y//2),(w*2//5,y*2//3))): g.rect(x,j,4,3,c['goods'][n]); g.rect(x-2 if n%2 else x+4,j,2,3,c['goods'][n]); g.px(x+(2 if n%2 else 1),j+1,o)
    for x in(w-6,w-4): g.rect(x,y//2+(x%3),1,y//2-3,c['beanDark'])
    g.box(1,y-1,w-2,h-y+1,o,c['wood']); g.rect(w//2,y+1,1,h-y-3,o); g.rect(w//2-3,(y+h)//2,2,1,c['top']); g.rect(w//2+2,(y+h)//2,2,1,c['top']); return g
def lamp(c,w,h):
    """A floor lamp."""
    g=Img(w,h); o=c['o']; m=w//2; s=h//4
    for j in range(s): k=m-2-(m-2)*j//s; g.rect(k,j,w-2*k,1,c['goods'][1]); g.px(k,j,o); g.px(w-k-1,j,o)
    g.rect(m-3,0,6+w%2,1,o); g.rect(0,s,w,1,o); g.rect(m-1,s+1,2,h-s-4,o); g.box(m-4,h-3,8+w%2,3,o,c['case']); return g
def cactus(c,w,h):
    """A tall cactus with two arms, in a pot."""
    g=Img(w,h); o=c['o']; m=w//2; p=h//4; a=max(3,w//4)
    g.box(m-a//2-1,0,a+2,h-p+1,o,c['beanDark'],1); g.box(0,h//4,a,h//4,o,c['beanDark'],1); g.box(0,h//2-3,m,3,o,c['beanDark'])
    g.box(w-a,h//8,a,h//4,o,c['beanDark'],1); g.box(m,h*3//8-3,w-m,3,o,c['beanDark'])
    for j in range(3,h-p-2,4): g.px(m,j,c['paper'])
    g.box(1,h-p,w-2,p,o,c['goods'][0]); g.box(0,h-p,w,3,o,c['goods'][0]); return g
def pingpong(c,w,h):
    """A table tennis table, two bats and a ball on it."""
    g=Img(w,h); o=c['o']; y=h*2//5
    g.box(w//2-1,y-6,3,7,o,c['paper'])
    for x,n in((5,0),(w-11,2)): g.box(x,y-7,6,6,o,c['goods'][n],1); g.rect(x+2,y-1,2,1,o)
    g.box(w//2+6,y-11,3,3,o,c['paper'])
    g.box(0,y,w,5,o,c['beanDark']); g.rect(1,y+1,w-2,1,c['paper'])
    for x in(4,w-7): g.box(x,y+4,3,h-y-4,o,c['case'])
    g.rect(6,h-5,w-12,1,o); return g
def rack(c,w,h):
    """A server rack, a light or two on every unit."""
    g=Img(w,h); o=c['o']; g.box(0,0,w,h-1,o,c['case']); g.rect(2,h-1,3,1,o); g.rect(w-5,h-1,3,1,o); g.box(2,2,w-4,h-5,o,c['glass'])
    for n,y in enumerate(range(4,h-7,5)): g.rect(4,y,w-8,3,c['shade']); g.rect(5,y+1,w//2-5,1,o); g.rect(w-7,y+1,1,1,c['glow']); g.rect(w-9,y+1,1,1,c['goods'][n%4])
    return g
def brewer(g,x,y,w,h,o,body,glass,coffee,lamp):
    """A drip coffee machine: a tank, a head over it, and a glass pot of coffee with a handle on the warming plate."""
    g.box(x,y,5,h,o,body); g.box(x,y,w,5,o,body); g.box(x,y+h-3,w,3,o,body); g.rect(x+1,y+1,3,h-2,body); g.px(x+w-3,y+2,lamp)
    a,b,p,q=x+5,y+5,w-8,h-8; g.rect(a+2,b,p-4,1,o); g.box(a,b+1,p,q-1,o,glass,1); g.rect(a+1,b+3,p-2,q-4,coffee)
    g.rect(a+p,b+2,2,1,o); g.rect(a+p+1,b+2,1,q-4,o); g.rect(a+p,b+q-3,2,1,o)
def bench(c,w,h):
    """A workbench: a screen full of code, a keyboard, a mug, drawers."""
    g=Img(w,h); o=c['o']; y=h*3//5; m=w//2; x=w//4
    g.box(x,0,m,y-2,o,c['case']); g.box(x+1,1,m-2,y-4,o if w>30 else c['glass'],c['glass']); # a small one has no room for a frame
    g.rect(w//2-2,y-2,4,2,o)
    for i,j in enumerate(range(3,y-5,2)): g.rect(x+3+(i%3)*2,j,m//(2+i%2)-3,1,c['goods'][i%4] if i%2 else c['glow'])
    g.box(w-7,y-4,5,5,o,c['paper']); g.px(w-2,y-2,o); w>30 and g.box(2,y-5,4,6,o,c['goods'][1])
    g.box(2,y+3,3,h-y-3,o,c['wood']); g.box(w-m+2,y+3,m-4,h-y-4,o,c['wood']); g.rect(w-m+3,(y+h)//2+1,m-6,1,o); g.rect(w-m//2-2,y+5,3,1,c['top']); g.rect(w-m+3,h-1,2,1,o); g.rect(w-5,h-1,2,1,o); g.box(0,y,w,4,o,c['top']); return g
def cellar(h,brick,seam,pipe,shine,floor,line):
    """The wall of the tower's basement: bricks, a pipe under the ceiling and a bare concrete floor. Brown and grey, so that no provider's floor looks like it."""
    g=Img(48,h,brick)
    for j,y in enumerate(range(6,h-4,6)):
        g.rect(0,y,48,1,seam); [g.rect(x,y+1,1,min(5,h-5-y),seam) for x in range(6*(j%2),48,12)]
    g.rect(0,1,48,3,pipe); g.rect(0,1,48,1,shine); [g.rect(x,0,2,5,line) for x in(10,34)]
    g.rect(0,h-4,48,1,line); g.rect(0,h-3,48,2,floor); g.rect(0,h-1,48,1,line); return g
def earth(soil,fleck):
    """What is around the basement."""
    g=Img(32,16,soil); [g.rect(x,y,w,1,fleck) for x,y,w in((3,2,2),(14,5,3),(25,3,1),(8,10,1),(20,12,2),(29,9,2),(2,14,1))]; return g
BIG=dict(sofa=(50,23),fountain=(28,30),snackbar=(46,32),cooler=(13,33),vending=(24,37),beanbag=(27,19),rack=(22,38),bench=(42,33),aquarium=(36,30),lamp=(15,34),cactus=(16,28),pingpong=(44,24)); SMALL=dict(sofa=(38,18),fountain=(22,24),snackbar=(34,25),cooler=(11,26),vending=(18,30),beanbag=(20,14),rack=(16,29),bench=(32,25),aquarium=(28,24),lamp=(11,26),cactus=(12,20),pingpong=(34,19))
TINY=dict(sofa=(30,14),fountain=(18,19),snackbar=(28,18),cooler=(11,20),vending=(15,21),beanbag=(16,11),rack=(12,20),bench=(24,19))
BREAK=['snackbar','cooler','vending','beanbag','coffee','game','plant']
DECOR=['fountain','aquarium','lamp','cactus','pingpong'] # for the office view only
def extras(size,**c): return {k:globals()[k](c,*wh) for k,wh in size.items()}
