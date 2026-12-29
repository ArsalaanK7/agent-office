"""Seven times of day: skies that tile sideways, the view from a window, and the light laid over the scene."""
import random
from px import *
from crew import PHASES
LIGHT={'dawn':[255,176,150,.12],'morning':[255,236,190,.06],'afternoon':[255,255,255,0],'dusk':[255,120,60,.16],'evening':[84,60,170,.2],'night':[24,32,110,.3],'latenight':[10,16,70,.42]}
def lights(k=1): return {p:dict(light=[*LIGHT[p][:3],round(LIGHT[p][3]*k,2)]) for p in PHASES}
# How high the sun or moon stands above the street, and what it is. It stands near the left edge, which every window size shows.
BODY={'dawn':('sun',50),'morning':('sun',92),'afternoon':('sun',122),'dusk':('sun',46),'evening':('crescent',84),'night':('moon',112),'latenight':('crescent',62)}
def bands(g,colours,base,top):
    """Flat bands from `top` px above the base down to it, joined by a row of dots. In between go mixed ones."""
    c=[colours[0]]
    for k in colours[1:]: c+=[mix(c[-1],k,.5),k]
    n=len(c)-1; g.rect(0,0,g.w,g.h,c[0])
    for i,k in enumerate(c[1:]):
        y=base-top+round(top*i/n); g.rect(0,y,g.w,g.h-y,k)
        for x in range(0,g.w,2): g.px(x,y-1,k)
def body(g,kind,x,y,r,core,glow):
    if kind=='sun': g.disc(x,y,r+3,glow,1); g.disc(x,y,r,core,1)
    if kind=='moon':
        g.disc(x,y,r,core,1)
        for a,b,k in((-4,-5,4),(3,2,5),(-6,4,3)): g.rect(x+a*r//11,y+b*r//11,max(1,k*r//11),max(1,(k-1)*r//11),glow)
    if kind=='crescent':
        for j in range(-r,r+1):
            for i in range(-r,r+1):
                if i*i+j*j<r*r and (i-r*.55)**2+(j+r*.35)**2>(r*.82)**2: g.px(x+i,y+j,core)
def stars(g,r,n,low,colours):
    for _ in range(n): g.px(r.randrange(g.w),r.randrange(2,low),r.choice(colours))
def cloud(g,x,y,w,c,shade):
    """A flat-bottomed cloud."""
    h=max(3,w//6)
    for a,b,k in((0,h,w),(w//6,h//2,w*2//3),(w//3,0,w//3)): g.rect(x+a,y+b,k,h+1,c)
    g.rect(x+w//8,y+2*h,w-w//5,1,shade)
def milky(g,r,low,colours):
    """A slanting band of small stars, only in the dead of night."""
    for x in range(g.w):
        y=low*.55+(low*.3)*(1 if (x//(g.w//2))%2 else -1)*(((x%(g.w//2))/(g.w//2))-.5)
        for _ in range(2 if x%3 else 1): g.px(x,max(2,round(y+r.gauss(0,low*.07))),r.choice(colours))
def city(g,seed,base,colour,edge,lit,share,low,high,left=34,unit=1):
    """A skyline with lit windows. Buildings at the far left stay low, so the sun and moon show."""
    r=random.Random(seed); x=0
    while x<g.w:
        bw=min(r.randrange(12,26)//unit*unit,g.w-x); bh=(r.randrange(low//2,low) if x<left else r.randrange(low,high))//unit*unit; g.rect(x,base-bh,bw,bh,colour)
        if edge: g.rect(x,base-bh,bw,1,edge)
        for j in range(base-bh+4,base-4,6):
            for i in range(x+2,x+bw-2,5):
                a,b=r.random(),r.random()
                if a<share: g.rect(i,j,2,3 if unit==1 else 2,lit[0] if b<.7 else lit[1])
        x+=bw
def haze(g,seed,base,c,low,high,n=26):
    """Strips of mist near the ground."""
    r=random.Random(seed)
    for i in range(n): x,y,w=r.randrange(-30,g.w-40),base-r.randrange(low,high),r.randrange(30,80); g.rect(max(0,x),y,w+min(0,x),1,c); g.rect(max(0,x+8),y+1,max(0,w-20+min(0,x+8)),1,c)
