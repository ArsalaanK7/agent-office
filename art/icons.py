"""The marks that can stand in for the people: one per provider. A ring runs round the mark while it works; every other state turns it into a sign.
Shapes are drawn by formula at the size a theme asks for, so both sizes stay the same mark. Only used to say whose tool it is."""
import functools, math
from px import *
from crew import PROVIDERS, STATES
FRAMES,FPS,RING=16,8,2; WAY=[1]*8+[.66,.33]+[0]*4+[.33,.66] # how far from the mark (0) to the sign (1) each frame is
def line(x,y,a,b,c,d,w):
    t=max(0,min(1,((x-a)*(c-a)+(y-b)*(d-b))/((c-a)**2+(d-b)**2))); return math.hypot(x-a-t*(c-a),y-b-t*(d-b))<=w
def ray(x,y,turn,r,w,start=0): return line(x,y,start*math.cos(turn),start*math.sin(turn),(r-w)*math.cos(turn),(r-w)*math.sin(turn),w)
def inside(x,y,r=1): return abs(x)<=r and abs(y)<=r
# every shape is a question about a point between -1 and 1; k is one pixel
def spark(x,y,k): n=10 if k<.1 else 8; return any(ray(x,y,math.pi/2+i*2*math.pi/n,(1,.84,.94,.88)[i%4],1.05*k) for i in range(n)) # fewer rays where there is no room between them
def knot(x,y,k):
    six=[i*math.pi/3 for i in range(6)]; r=math.hypot(x,y); edge=min(math.hypot(x-.54*math.cos(a+math.pi/6),y-.54*math.sin(a+math.pi/6)) for a in six); at=lambda a,r: (r*math.cos(a),r*math.sin(a))
    return r>.45 and .46-1.6*k<=edge<=.46 or any(line(x,y,*at(a-.6,.34),*at(a,.62),.7*k) or line(x,y,*at(a-.6,.34),*at(a-.6+math.pi/3,.34),.7*k) for a in six)
def star(x,y,k): return abs(x)**.62+abs(y)**.62<=1.03
def slash(x,y,k): return line(x,y,-.69,.69,.69,-.69,.75*k) or .76-2.6*k<=math.hypot(x,y)<=.76 and abs(x+y)/2**.5>3.3*k
def crate(x,y,k): return abs(x)<=.9 and -1+abs(x)/2<=y<=1-abs(x)/2
PIECE=[".....###.........","....#####........","....#####........",".....###.........","#############....","#############....","#############....","#############....","#..##########.##.","....#############","....#############","....#############","#..##########.##.",
"#####...#####....","####.....####....",".###.....####....","..###...#####...."] # curves this small have to be placed by hand
def cloud(x,y,k): return y<=.6 and (any(math.hypot(x-a,y-b)<=r for a,b,r in((-.2,-.18,.5),(.4,.0,.38),(-.62,.24,.37),(.62,.24,.37))) or abs(x)<=.62 and y>0)
def ask(x,y,k): x/=.68; return y<.12 and abs(math.hypot(x,(y+.45)*1.18)-.68)<=.27 and (y<-.42 or x>0) and not(x<0 and y>-.4) or line(x*.68,y,.18,-.02,0,.2,.17) or line(x*.68,y,0,.2,0,.34,.17) or inside(x*.68,y-.78,.19)
def prompt(x,y,k): return line(x,y,-.8,-.68,-.22,0,.2) or line(x,y,-.8,.68,-.22,0,.2)
def alert(x,y,k): return y<=.4 and y>=-1 and abs(x)<=.29-.1*max(0,y+.3) or inside(x,y-.78,.24)
def tick(x,y,k): return line(x,y,-.7,.08,-.25,.55,.21) or line(x,y,-.25,.55,.7,-.5,.21)
def cross(x,y,k): return line(x,y,-.62,-.62,.62,.62,.22) or line(x,y,-.62,.62,.62,-.62,.22)
def zed(x,y,a,b,r,w): return inside(x-a,y-b,r) and (abs(y-b)>=r-2*w or abs(x-a+y-b)<=w*1.5)
def sleep(x,y,k): return zed(x,y,-.33,.38,.6,.14) or zed(x,y,.62,-.6,.36,.06)
MARK=dict(anthropic=spark,openai=knot,google=star,xai=slash,open=crate); SIGN=dict(thinking=cloud,question=ask,input=prompt,alert=alert,done=tick,idle=sleep,error=cross)
@functools.lru_cache(None)
def mask(shape,size,n):
    """The pixels a shape covers for at least half, in the middle of a square of n."""
    s=[(i+.5)/6 for i in range(6)]; o=(n-size)//2
    return frozenset((x+o,y+o) for x in range(size) for y in range(size) if sum(shape((x+a)/size*2-1,(y+b)/size*2-1,2/size) for a in s for b in s)>=18)
def off(x,y,n): return math.hypot(x-n//2,y-n//2)
@functools.lru_cache(None)
def mark(p,n):
    """The provider's mark, as large as fits inside the ring with its outline."""
    if p=='other': o=(n-17)//2; return frozenset((x+o,y+o) for y,r in enumerate(PIECE) for x,q in enumerate(r) if q=='#')
    return next(m for m in(mask(MARK[p],size,n) for size in range(n-6,8,-2)) if max(off(x,y,n) for x,y in m)<=n//2-RING-.7)
@functools.lru_cache(None)
def far(m,n):
    """Distance to the edge of a shape, negative inside: halfway between two of these is halfway between two shapes."""
    out=[(x,y) for x in range(-1,n+1) for y in range(-1,n+1) if (x,y) not in m]
    return {(x,y):-min(math.hypot(x-a,y-b) for a,b in out) if (x,y) in m else min(math.hypot(x-a,y-b) for a,b in m) for x in range(n) for y in range(n)}
def solid(m,n):
    """A shape without its holes, so that lines melt into a sign as one piece."""
    out,todo=set(),[(-1,-1)]
    while todo:
        x,y=q=todo.pop()
        if q not in out and q not in m and -1<=x<=n and -1<=y<=n: out.add(q); todo+=[(x+1,y),(x-1,y),(x,y+1),(x,y-1)]
    return frozenset((x,y) for x in range(n) for y in range(n) if (x,y) not in out)
def between(a,b,t,n): p,q=far(a,n),far(b,n); return frozenset(k for k in p if p[k]*(1-t)+q[k]*t<=0)
def typed(st,f): return (3,1,2,3)[f//2%4] if st in('thinking','input') else 0
def block(x,y,w): return {(x+i,y+j) for i in range(w) for j in range(w)}
def icon(style,p,st,f,n):
    """The body takes the theme's colours; the ring and the dots in the cloud are flat."""
    m=mark(p,n); c=n//2; ring,dots,t=(),(),0; face=faces(m,p)
    if st=='working': ring={(x,y) for x in range(n) for y in range(n) if c+.5-RING<=off(x,y,n)<c+.5 and (math.atan2(y-c,x-c)/math.tau-f/FRAMES)%1<.75}
    else:
        t=WAY[f]; s=mask(SIGN[st],n-4,n); k=typed(st,f)
        if st=='thinking' and t==1: dots=set().union(*(block(c-6+i*5,c+1,3) for i in range(k)))
        if st=='input': s=s.union(*(block(c-2+i*5,c+5,4) for i in range(k if t==1 else 3)))
        m=s if t==1 else between(solid(m,n),s,t,n) if t else m
    g=Img(n+3,n+3)
    for x,y in m: g.px(x+1,y+1,style.body(p,x,y,m,None if t else face))
    for x,y in ring: g.px(x+1,y+1,style.tones[p][-1])
    for x,y in dots: g.px(x+1,y+1,style.dot(p))
    return g.outlined(style.edge(p))
def faces(m,p):
    """Which side of the crate a pixel is on, for the one mark that is drawn as a solid thing."""
    if p!='open': return None
    xs,ys=[x for x,_ in m],[y for _,y in m]; c=(min(xs)+max(xs))/2; top=min(ys); h=(max(xs)-min(xs))/2
    def side(x,y):
        a=abs(x-c)/2; y-=top
        return ('hole' if a+2<=y<=h-a-1.5 else 'top') if y<=h-a+.5 else 'left' if x<=c else 'right'
    return side
class Flat:
    """Flat colour, one row of shadow under every shape, a dark line around it. tones per provider: main, shadow, light, and the ring where it is not the light one."""
    def __init__(s,O,tones): s.O,s.tones=O,tones
    def body(s,p,x,y,m,face):
        c,d,l=s.tones[p][:3]
        return {'top':l,'left':c,'right':d,'hole':s.O}[face(x,y)] if face else c if (x,y+1) in m else d
    def dot(s,p): return s.O
    def edge(s,p): return s.O
class Beam(Flat):
    """Projected in the air: every other row is lighter."""
    def body(s,p,x,y,m,face):
        c,d,l=s.tones[p][:3]; a=mix(c,l,.4) if y%2 else c
        return {'top':l,'left':a,'right':d if y%2 else mix(c,d,.6),'hole':s.O}[face(x,y)] if face else a
class Tube(Flat):
    """A bent neon tube with a dark halo."""
    def body(s,p,x,y,m,face):
        c=s.tones[p][0]; side=lambda *q: face(*q).replace('hole','top'); rim=any(q not in m for q in((x+1,y),(x-1,y),(x,y+1),(x,y-1))) or face and any(side(x,y)!=side(*q) for q in((x-1,y),(x,y-1)))
        return c if rim else mix(c,s.O,.62)
    def dot(s,p): return s.tones[p][0]
    def edge(s,p): return mix(s.tones[p][1],s.O,.45)
def sheet(style,n,frames=range(FRAMES),fps=FPS):
    """A theme that wants a smaller sheet names the few frames it shows."""
    cell=n+3; k=len(frames); g=Img(cell*k*len(STATES),cell*len(PROVIDERS))
    for r,p in enumerate(PROVIDERS):
        for i,st in enumerate(STATES):
            for j,f in enumerate(frames): g.paste(icon(style,p,st,f,n),(i*k+j)*cell,r*cell)
    return g
