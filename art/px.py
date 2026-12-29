"""A tiny image: rows of RGBA pixels, drawn with whole-pixel shapes and saved as a small PNG."""
import functools, struct, zlib
@functools.lru_cache(None)
def hx(c):
    if c is None: return (0,0,0,0)
    if isinstance(c,tuple): return c if len(c)==4 else c+(255,)
    c=c.lstrip('#'); c=''.join(ch*2 for ch in c) if len(c)==3 else c
    return tuple(int(c[i:i+2],16) for i in (0,2,4))+((int(c[6:8],16),) if len(c)==8 else (255,))
def hexs(c): return '#%02x%02x%02x'%hx(c)[:3]
@functools.lru_cache(None)
def mix(a,b,t):
    a,b=hx(a),hx(b); return tuple(round(a[i]*(1-t)+b[i]*t) for i in range(3))+(255,)
class Img:
    def __init__(s,w,h,c=None): s.w,s.h=w,h; s.b=[[hx(c)]*w for _ in range(h)]
    def px(s,x,y,c):
        if 0<=x<s.w and 0<=y<s.h:
            c=hx(c)
            if c[3]==255: s.b[y][x]=c
            elif c[3]:
                o=s.b[y][x]; t=c[3]/255
                s.b[y][x]=tuple(round(o[i]*(1-t)+c[i]*t) for i in range(3))+(max(o[3],c[3]),)
    def clear(s,x,y,w,h):
        for j in range(y,y+h): s.b[j][x:x+w]=[(0,0,0,0)]*w
    def rect(s,x,y,w,h,c):
        for j in range(y,y+h):
            for i in range(x,x+w): s.px(i,j,c)
    def box(s,x,y,w,h,o,f=None,cut=0):
        if f: s.rect(x+1,y+1,w-2,h-2,f)
        s.rect(x+cut,y,w-2*cut,1,o); s.rect(x+cut,y+h-1,w-2*cut,1,o); s.rect(x,y+cut,1,h-2*cut,o); s.rect(x+w-1,y+cut,1,h-2*cut,o)
    def disc(s,cx,cy,r,c,trim=0):
        """trim=1 loses the single pixels that stick out at the four ends."""
        for j in range(-r,r+1):
            for i in range(-r,r+1):
                if i*i+j*j<=r*r-trim: s.px(cx+i,cy+j,c)
    def spr(s,x,y,rows,m):
        for j,r in enumerate(rows):
            for i,ch in enumerate(r):
                if ch!='.': s.px(x+i,y+j,m[ch])
    def dye(s,x,y,w,h,old,new):
        """Recolours one colour inside a box: hair to scarf, skin to beard."""
        old,new=hx(old),hx(new)
        for j in range(max(0,y),min(s.h,y+h)):
            for i in range(max(0,x),min(s.w,x+w)):
                if s.b[j][i]==old: s.b[j][i]=new
    def flip(s): r=Img(s.w,s.h); r.b=[q[::-1] for q in s.b]; return r
    def blit(s,o,x,y):
        for j,row in enumerate(o.b):
            if not any(c[3] for c in row): continue
            for i,c in enumerate(row):
                if c[3]: s.px(x+i,y+j,c)
    def paste(s,o,x,y):
        """Copies onto an empty area. Glass gets the same tint that blit would give it."""
        for j,row in enumerate(o.b): s.b[y+j][x:x+o.w]=[c if c[3] in(0,255) else (*(round(v*c[3]/255) for v in c[:3]),c[3]) for c in row]
    def tile(s,o,x,y,w,h):
        for j in range(h):
            for i in range(w): s.px(x+i,y+j,o.b[j%o.h][i%o.w])
    def crop(s,x,y,w,h):
        r=Img(w,h); r.b=[row[x:x+w] for row in s.b[y:y+h]]; return r
    def outlined(s,c):
        """Same image with a 1 px line around every shape."""
        r=Img(s.w,s.h)
        for j in range(s.h):
            for i in range(s.w):
                if s.b[j][i][3]:
                    for dx,dy in((1,0),(-1,0),(0,1),(0,-1)): r.px(i+dx,j+dy,c)
        r.blit(s,0,0); return r
    def colours(s): return {c for r in s.b for c in r if c[3]}
    def bounds(s):
        ys=[j for j,r in enumerate(s.b) if any(c[3] for c in r)]; xs=[i for i in range(s.w) if any(r[i][3] for r in s.b)]
        return (min(xs),min(ys),max(xs)+1,max(ys)+1) if xs else None
    def save(s,p,k=1):
        pal=sorted({c for r in s.b for c in r},key=lambda c:c[3]); n={c:i for i,c in enumerate(pal)}; small=len(pal)<=256
        raw=b''.join((b'\0'+b''.join((bytes([n[c]]) if small else bytes(c))*k for c in r))*k for r in s.b)
        ch=lambda t,d: struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d))
        head=struct.pack('>IIBBBBB',s.w*k,s.h*k,8,3 if small else 6,0,0,0)
        extra=ch(b'PLTE',b''.join(bytes(c[:3]) for c in pal))+ch(b'tRNS',bytes(c[3] for c in pal)) if small else b''
        with open(p,'wb') as f: f.write(b'\x89PNG\r\n\x1a\n'+ch(b'IHDR',head)+extra+ch(b'IDAT',zlib.compress(raw,9))+ch(b'IEND',b''))
def elevator(w,h,line,wall,frame,door,shine,shade,lamp):
    """One floor of the tower's lift: a floor lamp over two sliding doors in a frame, on a sill."""
    g=Img(w,h,wall); g.rect(0,0,1,h,line); g.rect(w-1,0,1,h,line)
    g.box(w//2-5,2,10,7,line,line,1); g.spr(w//2-3,4,["..xx..",".xxxx.","xxxxxx"],{'x':lamp})
    g.box(2,11,w-4,h-11,line,frame); g.rect(3,12,w-6,1,shine)
    leaf=(w-8)//2
    for x,edge in((4,0),(w-4-leaf,leaf-1)):
        g.rect(x,14,leaf,h-16,door); g.rect(x+1,15,1,h-18,shine); g.rect(x+leaf-1-edge,14,1,h-16,shade)
        g.box(x+2,18,leaf-4,11,shade,line)
    g.rect(w//2-1,14,2,h-16,line); g.rect(1,h-2,w-2,1,shine); g.rect(1,h-1,w-2,1,line)
    return g
