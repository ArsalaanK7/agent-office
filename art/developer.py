"""The developer room's worker: parts on a 28x46 grid as colour-role letters, coloured by the app.
Writes web/developer.json and art/preview/developer.png (drawn here by the same rules the app follows)."""
import json, os
from px import Img, hx, hexs
W,H,FRAMES=28,46,4
ORDER=['hairBack','legs','bottom','shoes','body','top','head','beard','hair','glasses','hands']
SHIFT={k:[0,0,1,1] for k in('hairBack','body','top','head','beard','hair','glasses','hands')}
class Part(dict):
    """One layer: (x,y) -> role letter."""
    def span(s,y,x0,x1,ch='a'):
        for x in range(x0,x1+1): s[x,y]=ch
    def rows(s,y,*spans,ch='a'):
        """One (x0,x1) per row from y down."""
        for j,(a,b) in enumerate(spans): s.span(y+j,a,b,ch)
    def sym(s,y,*lefts,ch='a'):
        """Rows mirrored about the middle: each number is the left end."""
        for j,a in enumerate(lefts): s.span(y+j,a,W-1-a,ch)
    def art(s,x,y,*rows):
        for j,r in enumerate(rows):
            for i,c in enumerate(r):
                if c!='.': s[x+i,y+j]=c
    def paint(s,cells,ch,only=None):
        """Recolours cells that are already filled."""
        for p in cells:
            if p in s and (only is None or s[p] in only): s[p]=ch
    def line(s,ch='o',skip=()):
        """A 1 px line around the shape, except where `skip` (the head) is underneath."""
        for x,y in list(s):
            for p in((x+1,y),(x-1,y),(x,y+1),(x,y-1)):
                if p not in s and p not in skip and 0<=p[0]<W and 0<=p[1]<H: s.setdefault(('line',p),ch)
        for k in [k for k in s if k[0]=='line']: s[k[1]]=s.pop(k)
        return s
    def edge(s,dx,dy,n=1):
        """Filled cells whose neighbour towards (dx,dy) is empty."""
        return [(x,y) for x,y in s if (x+dx*n,y+dy*n) not in s]
    def strings(s): return [''.join(s.get((x,y),'.') for x in range(W)) for y in range(H)]
def mirror(cells): return list(cells)+[(W-1-x,y) for x,y in cells]

# ---- the person: head, neck, legs, hands
def head_shape():
    p=Part(); p.sym(5,11,9,8,ch='s'); p.sym(8,*[7]*10,ch='s'); p.sym(18,8,9,ch='s'); p.sym(20,11,ch='s')
    return p
SKULL=set(head_shape())
def head(blink=False):
    p=head_shape()
    p.paint([(x,y) for x,y in p.edge(1,0) if y>8],'t')            # light from the top left
    p.paint([(20,y) for y in range(10,18)]+[(x,20) for x in range(11,17)]+[(17,19),(18,19),(19,18)],'t')
    p.paint([(9,8),(10,8),(11,8),(9,9),(10,9),(8,10),(8,11)],'u')
    p.line()
    for x in(5,22): p.art(x,13,'o','o','o')
    p.art(5,12,'.o'); p.art(21,12,'o.')
    p.art(6,13,'s','t','s'); p.art(21,13,'t','t','t'); p.art(5,16,'.o'); p.art(21,16,'o.')
    for x in(10,16):
        p.art(x+(x>14),14 if blink else 13,*(['k'] if blink else ['k','k']))
    p.paint([(13,15),(14,15)],'t')
    p.art(13,17,'mm')
    return p
def body():
    p=Part()
    for y in range(19,27): p.span(y,11,16,'s')
    p.span(19,11,16,'t'); p.span(20,11,16,'t'); p.span(21,11,16,'t')
    p.line(skip=SKULL)
    return p
def legs():
    p=Part()
    for x in(10,15):
        for y in range(32,43): p.span(y,x,x+2,'s'); p[x+2,y]='t'
    p.paint([(11,39),(16,39)],'u')
    return p.line()
def hands():
    p=Part()
    for x in(6,19):
        p.rows(31,(x,x+2),(x,x+2),(x+(x>14),x+1+(x>14)),ch='s')
    p.paint([(8,31),(8,32),(21,31),(21,32),(7,33),(21,33)],'t')
    return p.line()
def shoes():
    p=Part()
    p.rows(42,(10,12),(9,12),(9,12)); p.rows(42,(15,17),(15,18),(15,18))
    p.paint([(10,42),(9,43),(10,43),(15,42),(15,43),(16,43)],'c')
    p.span(44,9,12,'b'); p.span(44,15,18,'b')
    return p.line()

# ---- tops
def torso(hem=31):
    """Shoulders, body and both sleeves, with the lines that part the arms from the body."""
    p=Part(); p.sym(22,10,8,7)
    for y in range(25,hem+1): p.span(y,10,17)
    for y in range(25,31): p.span(y,6,8); p.span(y,19,21)
    p.paint([(8,23),(7,24),(6,25),(6,26),(6,27),(6,28),(8,24),(9,23),(10,22),(11,22)],'c')
    p.paint([(10,y) for y in range(26,hem)],'c')
    p.paint([(x,y) for x in(17,21) for y in range(24,32)]+[(19,24),(20,23)],'b')
    p.line()
    for y in range(25,31): p[9,y]=p[18,y]='o'
    return p
def hoodie():
    p=torso()
    for y,a in((19,8),(20,7),(21,6),(22,6)):                          # the hood, lying behind the neck
        p.span(y,a,W-1-a,'a'); p[a-1,y]=p[W-a,y]='o'
        p.span(y,a+2,W-3-a,'b')
    p.span(18,8,19,'o'); p[7,19]=p[20,19]='o'; p.art(8,19,'c'); p.art(7,20,'c'); p.art(6,21,'c','c')
    p[6,23]=p[21,23]='o'
    for y,x in((21,9),(22,10),(23,11),(24,12)): p[x,y]=p[W-1-x,y]='c'   # its rim meets at the chest
    p[13,24]=p[14,24]='c'
    for y in(25,26): p[12,y]=p[15,y]='d'                                # strings
    p[12,27]=p[15,27]='e'
    p.span(28,12,15,'o'); p.span(29,12,15,'c')                          # kangaroo pocket
    for x,y in((11,29),(10,30),(16,29),(17,30)): p[x,y]='o'
    p.span(31,10,17,'b')
    for x in(6,19): p.span(30,x,x+2,'b')
    return p
def shirt():
    p=torso()
    p.art(10,21,'cc....cc','cccssccc','.ccttcc.','..c..c..')
    for x,y in((9,21),(18,21),(10,23),(17,23),(11,24),(16,24),(13,24),(14,24),(12,23),(15,23),(13,21),(14,21)): p[x,y]='o' if x not in(13,14) else 's'
    p[13,23]=p[14,23]='t'; p[13,24]=p[14,24]='o'
    for y in range(25,32): p[13,y]='c'; p[14,y]='b'
    for y in(26,28,30): p[14,y]='d'
    p.span(27,15,16,'b')                                             # chest pocket
    for x in(6,19): p.span(29,x,x+2,'d'); p.span(30,x,x+2,'e')
    return p
def sweater():
    p=torso()
    p.span(21,10,17,'a'); p.span(21,12,15,'t')
    for x in range(10,18): p[x,22]='c' if x%2==0 else 'b'             # the knit collar
    p[12,22]=p[15,22]='c'; p[13,22]=p[14,22]='c'
    p.span(23,12,15,'b'); p[10,23]=p[11,23]=p[16,23]=p[17,23]='a'
    p[9,22]=p[18,22]='o'
    p.span(28,10,17,'b')
    for x in range(10,18):
        for y in(29,30,31): p[x,y]='c' if x%2==0 else 'b'
    for x in(6,19):
        p.span(28,x,x+2,'b')
        for y in(29,30): p[x,y]='c'; p[x+1,y]='b'; p[x+2,y]='c'
    return p
# ---- bottoms
def jeans():
    p=Part()
    for y in range(30,36): p.span(y,10,17)
    for y in range(36,42): p.span(y,9,12); p.span(y,15,18)
    p.span(36,10,13); p.span(36,14,17); p[9,36]=p[18,36]='a'
    p.paint([(17,y) for y in range(33,39)]+[(18,y) for y in range(36,39)]+[(12,y) for y in range(37,39)],'b')
    p.line()
    p[13,33]='d'; p[14,33]='e'                                           # waist button
    for x,y in((10,34),(11,35),(17,34),(16,35)): p[x,y]='c'              # pocket stitching
    p[13,34]=p[13,35]='b'                                                # fly
    for y in range(34,39): p[10,y]='c'
    for x in(9,15):
        p.span(39,x,x+3,'b'); p.span(40,x,x+3,'c'); p.span(41,x,x+3,'c') # turned up: the pale side of the denim
        p[x+3,40]=p[x+3,41]='a'
    return p
def slacks():
    p=Part()
    for y in range(30,36): p.span(y,10,17)
    for y in range(36,44): p.span(y,10,12); p.span(y,15,17)
    p.span(36,10,13); p.span(36,14,17)
    p.paint([(17,y) for y in range(33,44)]+[(12,y) for y in range(37,44)],'b')
    p.line()
    p.span(33,10,17,'b'); p[13,33]=p[14,33]='d'; p[10,34]=p[10,35]=p[10,36]='c'   # belt and buckle
    p[13,34]=p[13,35]='b'
    for y in range(34,42): p[11,y]='c'; p[16,y]='c'                     # the crease
    return p
def skirt():
    p=Part(); p.sym(30,10,10,10,10,9,9,8,8,7,7)
    p.paint([(x,y) for x,y in p.edge(1,0)],'b'); p.paint(p.edge(-1,0),'c')
    p.line()
    p.span(33,10,17,'b'); p[10,33]='c'
    for y in range(35,40):
        d=(y-35)//2
        p[11-d,y]='b'; p[12-d,y]='c'; p[16+d,y]='b'; p[17+d,y]='c' if y<37 else 'a'
        p[13,y]='a' if y<36 else 'b'; p[14,y]='a' if y<36 else 'c'
    p.paint([(x,39) for x in range(7,21)],'b',only='a')
    return p

# ---- hair
def hair_line(p): return p.line(skip=SKULL)
def waves():
    """2c: loose S waves swept from a parting; a soft, wavy edge."""
    p=Part()
    p.rows(2,(11,15),(9,19),(7,20),(7,21),(6,22),(6,21),(5,21))
    p.span(3,17,18)
    p.rows(9,(5,11),(6,9),(6,8),(5,7),(5,7),(6,7))
    for y,a,b in((9,19,22),(10,20,22),(11,20,21),(12,20,21),(13,20,22),(14,20,22)): p.span(y,a,b)
    p.span(8,5,22); p.span(9,13,15)
    hair_line(p)
    bend=[0,1,2,2,1,0,-1,-1]                             # one S, repeated: light lock, shade beside it
    for x0,y0 in((11,2),(16,2),(6,4),(20,6)):
        for j in range(13):
            x,y=x0+bend[j%8]-(j//5 if x0<14 else 0),y0+j
            if 9<=x<=18 and y>9: continue
            p.paint([(x,y)],'c',only='abc'); p.paint([(x+1,y),(x+2,y)],'b',only='abc')
    return p
def curls():
    """3a: round ringlets, each one shaded on its own, so the edge is bumpy."""
    p=Part()
    ring=['.cca.','cabaa','cbbca','aacab','.abb.']          # light arc around the dark eye of the curl
    at=[(9,0),(14,0),(5,2),(18,2),(12,3),(3,6),(20,6),(8,5),(15,5),(4,10),(19,10)]
    for x,y in at:
        for j,r in enumerate(ring):
            for i,c in enumerate(r):
                if c!='.': p[x+i,y+j]=c
    for x in range(8,20):
        for y in(6,7,8): p.setdefault((x,y),'a')
    for x,y in [k for k in p]:
        if (9<=x<=18 and y>=10) or (7<=x<=20 and y>=13): del p[x,y]
    for x,y,c in((9,9,'b'),(10,10,'a'),(10,9,'c'),(13,9,'b'),(16,9,'b'),(17,10,'b')): p[x,y]=c
    return hair_line(p)
def crop():
    p=Part()
    p.rows(4,(10,18),(8,20),(7,20),(7,20),(7,20))
    p.rows(9,(7,8),(7,7)); p.rows(9,(19,20),(20,20)); p.span(9,10,11); p.span(9,13,15); p.span(9,17,18)
    hair_line(p)
    p.paint([(x,y) for x,y in((10,5),(11,5),(12,5),(9,6),(10,6),(8,7),(13,4),(14,5),(15,6))],'c')
    p.paint([(x,y) for x,y in((19,6),(20,7),(20,8),(19,8),(20,9),(12,8),(16,8),(17,7),(18,8))],'b')
    return p
def buzz():
    p=Part(); p.sym(5,11,9,8,7)
    p.rows(9,(7,8),(7,7),(7,7)); p.rows(9,(19,20),(20,20),(20,20))
    for x,y in list(p):
        if (x+y)%2 and y>5: p[x,y]='b'
    for x,y in((11,6),(10,6),(9,7),(12,5),(13,5)): p[x,y]='c'
    return hair_line(p)
def bob():
    p=Part(); p.sym(3,10,8,7,6,5,5)
    p.span(9,10,12,'a')
    for y in range(9,20): p.span(y,4 if y>11 else 5,8); p.span(y,19,23 if y>11 else 22)
    p.span(9,9,13); p.span(9,16,18); p.span(10,9,9); p.span(10,18,18)
    for y in(20,): p.span(y,5,9); p.span(y,18,22)
    for x in(8,19):
        for y in(17,18,19): p[x+(1 if x<14 else -1),y]='a'
    hair_line(p)
    for x,y in((10,4),(11,4),(9,5),(10,5),(8,6),(7,7),(6,9),(6,10),(5,12),(5,13),(5,14),(5,15),(6,11),(12,4),(20,8),(21,10)): p.paint([(x,y)],'c')
    for x,y in [(7,y) for y in range(12,19)]+[(21,y) for y in range(11,19)]+[(22,y) for y in range(14,20)]+[(12,8),(13,9),(16,9),(15,8),(14,7),(6,19),(7,20),(8,20),(19,20),(20,19),(9,19),(18,19)]: p.paint([(x,y)],'b')
    return p
def long():
    p=Part(); p.sym(3,10,8,7,6,6,5)
    for y in range(9,28):
        a=5 if y<16 else 4 if y<25 else 5
        p.span(y,a,8 if y<20 else 9); p.span(y,19 if y<20 else 18,W-1-a)
    p.span(9,9,11); p.span(10,9,9); p.span(9,17,18); p.span(10,18,18)
    for y in(28,): p.span(y,6,8); p.span(y,19,21)
    hair_line(p)
    for x,y in((10,4),(11,4),(9,5),(10,5),(8,6),(7,7),(7,8),(12,4),(13,5),(20,8),(21,10)): p.paint([(x,y)],'c')
    p.paint([(5,y) for y in range(11,17)]+[(6,y) for y in range(20,26)]+[(21,y) for y in range(21,25)],'c')
    p.paint([(7,y) for y in range(12,22)]+[(8,y) for y in range(22,28)]+[(21,y) for y in range(11,20)]+[(20,y) for y in range(20,28)]+[(22,y) for y in range(17,23)]+[(14,3),(14,4),(14,5),(14,6),(14,7),(14,8),(13,7)],'b')
    return p
def long_back():
    p=Part()
    for y in range(10,30): p.sym(y,5 if y<27 else y-22,ch='b')
    return p.line()
def bob_back():
    p=Part(); p.sym(12,*[6]*8,7,ch='b'); return p.line()
def bun():
    p=Part()
    p.rows(0,(12,15),(11,16),(11,16),(11,16),(12,15))
    cap=Part(); cap.sym(5,10,8,7,7)
    cap.rows(9,(7,8),(7,7),(7,7)); cap.rows(9,(19,20),(20,20),(20,20))
    p.update(cap); hair_line(p)
    p.span(4,12,15,'o')                                                  # where the bun is tied
    p.paint([(12,1),(13,0),(13,1),(12,2),(10,6),(9,7),(11,6),(8,8)],'c')
    p.paint([(15,1),(16,2),(16,3),(15,3),(14,2),(19,7),(20,8),(13,6),(14,5),(15,6),(18,8),(9,8)],'b')
    return p

# ---- beards
def goatee():
    p=Part()
    p.art(11,16,'baaaab')
    p.art(12,18,'.aa.','abba','.bb.')
    p[13,21]=p[14,21]='o'
    return p
def full():
    p=Part()
    for y in(12,13,14): p.span(y,7,7); p.span(y,20,20)
    p.rows(15,(7,8),(7,9),(7,11),(8,11),(9,18),(11,16))
    p.rows(15,(19,20),(18,20),(16,20),(16,19))
    p.span(16,10,17); p.span(17,10,11); p.span(17,16,17); p.span(18,12,15)
    p.line(skip=SKULL)
    p.paint([(8,16),(9,17),(9,18),(10,18),(12,16),(13,16),(11,19),(12,19),(7,15),(7,13)],'c')
    p.paint([(20,y) for y in range(12,18)]+[(19,18),(18,19),(17,19),(16,20),(15,20),(14,20),(19,17),(14,18),(15,18)],'b')
    return p

# ---- glasses
def both(left,y,x):
    p=Part()
    for j,r in enumerate(left):
        for i,c in enumerate(r):
            if c!='.': p[x+i,y+j]=c; p[W-1-x-i,y+j]=c
    return p
def glint(p):
    """A touch of light on the glass, so the frame and the eye behind it stay apart."""
    p[9,13]=p[16,13]='u'; return p
def round_():
    p=both(['.aaa.','a...a','a...a','a...a','.aaa.'],y=11,x=8)
    p.art(13,13,'aa'); p[7,13]=p[20,13]='a'
    return glint(p)
def square():
    p=both(['aaaaaa','a....a','a....a','a....a','aaaaaa'],y=11,x=7)
    p.art(13,12,'aa'); p[6,12]=p[21,12]='a'
    return glint(p)
def browline():
    """A heavy brow bar, kicked up at the outer ends, over thin paler rims."""
    p=both(['aaa..','aaaaa','c...c','c...c','.ccc.'],y=11,x=8)
    p.art(13,12,'aa'); p[7,11]=p[20,11]='a'
    return glint(p)

def one(p): return {'rows':[p.strings()]}
def parts():
    h=[head(f==2).strings() for f in range(FRAMES)]
    return {
     'hairBack':{'bob':one(bob_back()),'long':one(long_back())},
     'legs':{'all':one(legs())},
     'bottom':{'jeans':one(jeans()),'slacks':one(slacks()),'skirt':one(skirt())},
     'shoes':{'all':one(shoes())},
     'body':{'all':one(body())},
     'top':{'hoodie':one(hoodie()),'shirt':one(shirt()),'sweater':one(sweater())},
     'head':{'all':{'rows':h}},
     'beard':{'goatee':one(goatee()),'full':one(full())},
     'hair':{'waves':one(waves()),'curls':one(curls()),'crop':one(crop()),'buzz':one(buzz()),'bob':one(bob()),'long':one(long()),'bun':one(bun())},
     'glasses':{'round':one(round_()),'square':one(square()),'browline':one(browline())},
     'hands':{'all':one(hands())}}

# ---- the format, followed to the letter, for the preview
def shade(c): return tuple(round(v*.76) for v in c[:3])+(255,)
def light(c): return tuple(round(v+(255-v)*.22) for v in c[:3])+(255,)
def patterned(kind,x,y):
    if kind=='stripes': return y%4==0
    if kind=='checks': return (x//2+y//2)%2==0
    if kind=='dots': return y%3==0 and x%4==(2 if y%6==3 else 0)
    return False
DEFAULT=dict(skin='#c68642',hair=dict(kind='waves',color='#2b1b14'),beard='none',glasses=dict(kind='none',color='#1b1626'),
    top=dict(kind='hoodie',color='#5a8cf0',second='#f6f2e4',pattern='plain'),bottom=dict(kind='jeans',color='#3d5a80',second='#d9b25c',pattern='plain'),shoes='#f6f2e4')
def compose(data,ch,frame=0,bg=None):
    g=Img(W,H,bg); skin=hx(ch['skin'])
    for layer in data['order']:
        kind={'hair':ch['hair']['kind'],'hairBack':ch['hair']['kind'],'beard':ch['beard'],'glasses':ch['glasses']['kind'],'top':ch['top']['kind'],'bottom':ch['bottom']['kind']}.get(layer,'all')
        part=data['parts'][layer].get(kind)
        if not part: continue
        rows=part['rows'][frame%len(part['rows'])]; dy=data['shift'].get(layer,[0]*FRAMES)[frame]
        cloth=ch.get(layer) if layer in('top','bottom') else None
        base={'hair':ch['hair']['color'],'hairBack':ch['hair']['color'],'beard':ch['hair']['color'],'glasses':ch['glasses']['color'],'shoes':ch['shoes']}.get(layer) or (cloth['color'] if cloth else '#ff00ff')
        a=hx(base); d=hx(cloth['second'] if cloth else '#ffffff')
        fixed=dict(o=hx('#1b1626'),d=d,e=shade(d),s=skin,t=shade(skin),u=light(skin),w=hx('#fffdf4'),k=hx('#1b1626'),m=hx('#a34a3e'))
        for y,r in enumerate(rows):
            for x,c in enumerate(r):
                if c=='.': continue
                if c in 'abc':
                    m=d if cloth and patterned(cloth['pattern'],x,y) else a
                    g.px(x,y+dy,{'a':m,'b':shade(m),'c':light(m)}[c])
                else: g.px(x,y+dy,fixed[c])
    return g
def look(**kw):
    ch=json.loads(json.dumps(DEFAULT))
    for k,v in kw.items():
        if isinstance(ch[k],dict): ch[k].update(v if isinstance(v,dict) else {'kind':v})
        else: ch[k]=v
    return ch
def sheet(data,grid,path,k,bg='#66748b'):
    g=Img(max(map(len,grid))*30+2,len(grid)*48+2,bg)
    for j,row in enumerate(grid):
        for i,c in enumerate(row):
            ch,f=c if isinstance(c,tuple) else (c,0)
            g.blit(compose(data,ch,f),2+i*30,2+j*48)
    g.save(path,k)
SKINS=['#f8d8ba','#c68642','#6b4030']
HAIRS=['waves','curls','crop','buzz','bob','long','bun']
def contact():
    g=[]
    for skin,col in zip(SKINS,('#b8602c','#2b1b14','#141018')):
        g.append([look(skin=skin,hair=dict(kind=h,color=col)) for h in HAIRS]+[look(skin=skin,hair='none')])
    g.append([look(top=t,bottom=b) for t in('hoodie','shirt','sweater') for b in('jeans','slacks','skirt')])
    for t,b,c in(('#2a2735','#1f2430','#3a3442'),('#f4f1e6','#e9e3d0','#ffd23f')):
        g.append([look(top=dict(kind=x,color=t,second=c),bottom=dict(kind=y,color=b,second=c),shoes=t) for x in('hoodie','shirt','sweater') for y in('jeans','slacks','skirt')])
    for beard in('none','goatee','full'):
        g.append([look(skin=s,beard=beard,hair=dict(kind='crop',color=h),glasses=dict(kind=k,color=gc)) for s,h,gc in(('#f2c39b','#5a3524','#1b1626'),('#8a5942','#2b1b14','#d8433b'),) for k in('none','round','square','browline')])
    g.append([look(top=dict(kind=t,pattern=p,color='#b2486a'),bottom=dict(kind=b,pattern=p,color='#3f6f6a',second='#f6f2e4')) for p,t,b in(('plain','shirt','skirt'),('stripes','hoodie','jeans'),('checks','shirt','skirt'),('dots','sweater','slacks'),('stripes','sweater','skirt'),('checks','hoodie','slacks'),('dots','shirt','jeans'))])
    g.append([(look(hair='long',beard='goatee',glasses='round',top='sweater',bottom='skirt'),f) for f in range(FRAMES)])
    return g
def check(data):
    known=set('.oabcdestuwkm')
    for l,kinds in data['parts'].items():
        for k,v in kinds.items():
            assert len(v['rows']) in(1,4),(l,k)
            for fr in v['rows']:
                assert len(fr)==H and all(len(r)==W and set(r)<=known for r in fr),(l,k)
    want=dict(hair=HAIRS,hairBack=['bob','long'],beard=['goatee','full'],glasses=['round','square','browline'],top=['hoodie','shirt','sweater'],bottom=['jeans','slacks','skirt'])
    for l in ORDER: assert set(data['parts'][l])==set(want.get(l,['all'])),l
if __name__=='__main__':
    root=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')
    data=dict(size=[W,H],frames=FRAMES,fps=2,order=ORDER,shift=SHIFT,parts=parts())
    check(data)
    with open(os.path.join(root,'web','developer.json'),'w') as f: json.dump(data,f,separators=(',',':'))
    sheet(data,contact(),os.path.join(root,'art','preview','developer.png'),4)
