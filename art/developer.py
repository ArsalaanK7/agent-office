"""The developer room's person: the agents' own heads, hair and proportions, in the user's colours.
Three sets of parts: `crew` for the themes made with crew.py, `pocket` for the small people of pocket.py, `line` for Line Art.
Writes web/developer.json and art/preview/developer.png (drawn here by the same rules the app follows)."""
import json, pathlib
from types import SimpleNamespace
from px import Img, hx, hexs, mix
from crew import BF, Crew
from pocket import FRONT, Pocket
from lineart import BG, F, INK, LineArt, Pen
import handheld, library, lineart, neon, original, retro, space
MAKERS=[m.THEME for m in(original,retro,handheld,space,library,neon,lineart)]
HAIRS=['waves','curls','crop','buzz','bob','long','bun','none']; PATTERNS=['plain','stripes','checks','dots']
ORDER=['hairBack','bottom','shoes','top','head','beard','hair','glasses']
# Roles: o outline, k eye, s skin, t its shadow, u its light, a the colour of the part, b its shade, c its light, d the second
# colour, e hair where it meets the skin. The agents' own code draws with one odd colour for each, which is read back as its letter.
O,H,S,T,E,FRAME='#000000','#804020','#20a0c0','#2060c0','#c000c0','#4a4560'
LETTER={hx(O):'o',hx(H):'a',mix(H,O,.3):'b',mix(H,'#ffffff',.3):'c',hx(S):'s',hx(T):'t',mix(S,'#ffffff',.5):'u',hx(E):'k',hx(FRAME):'a'}
# ---- clothes. The rows of a top start at the chin, those of a bottom at the hip.
CREW=dict(hoodie=["..oa........ao..","..oabbbbbbbbao..","..oaaabbbbaaao..",".oaaadaaaadaaao.",".oabadaaaadabao.",".oabaabbbbaabao.",".osbabaaaababso.","..oobbbbbbbboo.."],
shirt=["................","...occsssscco...","..oaaccssccaao..",".oaaaacdbcaaaao.",".oabaaaabaaabao.",".odbaaadbaaabdo.",".osbaaaabaaabso.","..oobbbdbbbboo.."],
sweater=["................","...obbssssbbo...","..oaaabbbbaaao..",".oaaaaaaaaaaaao.",".oabaaaaaaaabao.",".obbaaaaaaaabbo.",".osbbababababso.","..oobababababoo.."],
jeans=["...oaaadbaaao...","...oaabooaabo...","...oaabooaabo...","...oaabooaabo...","...occcooccco...","...occcooccco..."],
slacks=["....obbddbbo....",*["....oabooabo...."]*5],
skirt=["....oabaabao....","...oabaaabaao...","..oabaaabaaaao..","..obbbbbbbbbbo..","..ooostoostooo..","....ostoosto...."],
shoes=["...oaaaooaaao...","..obbbboobbbbo..","..oooooooooooo.."])
POCKET=dict(hoodie=[".oa......ao.","..oabbbbao..",".oaadaadaao.",".oaadaadaao.",".osaaaaaaso."],shirt=["............","..oddssddo..",".oaaabdaaao.",".odaabaaado.",".osaabdaaso."],sweater=["............","..oabbbbao..",".oaaaaaaaao.",".obaaaaaabo.",".osbbbbbbso."],
jeans=["..oaadbaao..","..oaaooaao..","..oaaooaao..","..obboobbo.."],slacks=["..obbddbbo..",*["..oabooabo.."]*3],skirt=["..oabaabao..",".oabaaaabao.",".oossoossoo.","..ossoosso.."],shoes=[".oaaaooaaao.",".oooo..oooo."])
class Round(Img):
    def disc(s,x,y,r,c,trim=0): super().disc(x,y,r,c,1) # no hat covers the tips here
def rows(g): return [''.join(LETTER[c] if c[3] else '.' for c in r) for r in g.b]
def pixels(w,h,cx,cy,body,art,big,cut):
    """The parts of a person on a grid of w by h, whose picture starts at cx,cy and whose head is the top of `body`.
    cut(g, hair, layer): the agents' hair, layer 0 behind the body and layer 1 over it."""
    x=cx+(2 if big else 1); n=12 if big else 10; ey=cy+6; eyes=[x+3,x+8] if big else [x+2,x+7]; m=x+n//2; r=x+n
    bald=Img(w,h); bald.spr(cx,cy,body[:11],{'o':O,'h':S,'s':S,'S':T,'e':E}); head=rows(bald)
    def on(draw):
        """Only what `draw` changes on the bare head, with hair that touches skin marked."""
        g=bald.crop(0,0,w,h); draw(g); p=[''.join('.' if c==b else LETTER[c] for c,b in zip(*q)) for q in zip(g.b,bald.b)]
        skin=lambda i,j: 0<=j<h and 0<=i<w and p[j][i]=='.' and head[j][i] in 'st'
        return [''.join('e' if c=='a' and any(skin(i+a,j+b) for a,b in((1,0),(-1,0),(0,1),(0,-1))) else c for i,c in enumerate(q)) for j,q in enumerate(p)]
    def front(kind):
        def draw(g):
            g.spr(cx,cy,[''.join(c if c=='h' else '.' for c in q) for q in body[:11]],{'h':H}); dark,lit=mix(H,O,.3),mix(H,'#ffffff',.3)
            if kind=='buzz':
                g.dye(x+2,cy+3,n-4,3,H,S)
                for j in range(1,5): [g.dye(i,cy+j,1,1,H,dark) for i in range(x,r) if (i+j)%2]
            elif kind=='waves':
                g.dye(x,cy,n,5,O,H); g.rect(x+1,cy+4,n-5,1,H); big and g.rect(x+1,cy+5,2,1,H)
                for q,j in((2,-1),(3,0),(3,1),(2,2),(1,3),(1,4),(7,-1),(8,0),(8,1),(7,2),(6,3),(6,4)) if big else((2,0),(3,1),(2,2),(2,3),(6,0),(7,1),(6,2),(6,3)): g.dye(x+q,cy+j,1,1,H,dark)
                for q,j in((1,1),(2,0),(6,1),(7,0)) if big else(): g.dye(x+q,cy+j,1,1,H,lit)
            else: kind=='curls' and g.dye(x,cy,n,6,O,H); cut(g,kind,1); kind=='bun' and g.rect(m-2,cy,4,1,dark) # the band shows where the bun begins on hair as dark as the outline
        return on(draw)
    def back(kind):
        g=(Round if big else Img)(w,h)
        if kind=='waves':
            k=3 if big else 2; spots=((x+1,cy+2),(x+4,cy),(x+8,cy),(r-1,cy+2),(x,cy+5),(r-1,cy+5)) if big else ((x+1,cy+2),(x+3,cy),(x+6,cy),(r-1,cy+2),(x,cy+5),(r-1,cy+5))
            for q,c in((k,O),(k-1,H)): [g.disc(a,b,q,c,1) for a,b in spots]
        elif kind!='buzz': cut(g,kind,0)
        return rows(g)
    def rims(kind):
        def draw(g):
            bar=kind=='browline'; pale=mix(H,'#ffffff',.3) if bar else FRAME; glass=mix(S,'#ffffff',.5) if big else S; wide=2 if big else 1; low=2 if big or bar else 1
            for q,d in zip(eyes,(-1,1)): # d: away from the nose. The small ones have no room for an eye and a frame
                [g.px(q+i*d,ey+j,glass) for i in range(wide) for j in range(low) if i or not(big or bar)]
                for j in range(low): g.px(q-d,ey+j,pale); g.px(q+wide*d,ey+j,pale)
                for i in range(-1,wide+1): end=i in(-1,wide); end and kind=='round' or g.px(q+i*d,ey-1,FRAME); end and kind!='square' or g.px(q+i*d,ey+low,pale)
            g.rect(eyes[0]+2,ey-bar,eyes[1]-eyes[0]-3,1,FRAME)
        return [q.replace('e','a') for q in on(draw)]
    def beard(kind):
        def draw(g):
            b=cy+8
            if kind=='goatee': b-=not big; g.rect(m-2,b,4,3,H); g.rect(m-1,b+1,2,1,T)
            elif big: g.dye(x,b+1,n,2,S,H); g.dye(x,b,n,3,T,H); g.dye(x,b,2,2,S,H); g.dye(r-2,b,2,2,S,H); g.rect(m-1,b+1,2,1,T)
            else: g.dye(x,b,n,2,S,H); g.dye(x,b-1,2,1,S,H); g.dye(r-2,b-1,2,1,S,H); g.rect(m-1,b,2,1,T)
        return on(draw)
    def put(y,what): p=['.'*w]*h; p[y:y+len(what)]=[('.'*cx+q).ljust(w,'.') for q in what]; return p
    hip=cy+10+len(art['shirt']); behind={k:back(k) for k in HAIRS}
    return dict(hairBack={k:p for k,p in behind.items() if any(set(q)-{'.'} for q in p)},bottom={k:put(hip,art[k]) for k in('jeans','slacks','skirt')},shoes=dict(all=put(h-len(art['shoes']),art['shoes'])),
        top={k:put(cy+10,art[k]) for k in('hoodie','shirt','sweater')},head=dict(all=head),beard={k:beard(k) for k in('goatee','full')},hair={k:front(k) for k in HAIRS},glasses={k:rims(k) for k in('round','square','browline')})
CUT=dict(curls='curly',crop='short',none='bald')
def like(kind): return SimpleNamespace(hair=H,skin=S,S=T,cut=CUT.get(kind,kind),who='you',a=H)
def crew_hair(g,kind,layer): c=Crew(); c.O=O; c.hair(g,like(kind),5,6,12,False,True,layer)
def pocket_hair(g,kind,layer): Pocket(O,[],{},{},{}).hair(g,like(kind),4,5,10,10,False,True,layer)

# ---- Line Art: the same roles as colours in curly brackets, in drawings of 78 by 108 thirds of a unit
A,B,D,K,G='#a0a0a1','#b0b0b1','#d0d0d1','#c0c0c1','#505051'; LINES={A:'a',B:'b',D:'d',K:'k',G:'s'}
class Bare(LineArt):
    """Only the hair of a person: what is behind the body, then the rest."""
    def clothes(s,g,L,side): g.cut()
    def hat(s,g,L,side): pass
class Tape(Pen):
    """Keeps what is drawn, to draw it again as a file with letters for colours or in the colours of someone."""
    def path(s,pts,fill=None,line=INK,close=True,soft=False,w=1): s.parts[-1].append(([(x+s.o[0],y+s.o[1]) for x,y in pts],fill,line,close,soft,w))
def tape(draw,part=0): g=Tape(1,1); g.o=(39,36); draw(g); return g.parts[part]
def play(g,strokes,c={},down=0): [g.path([(x,y+down) for x,y in pts],c.get(fill,fill),c.get(ink,ink),*how) for pts,fill,ink,*how in strokes]
def svg(strokes):
    g=Pen(78,108); play(g,strokes); t=''.join(g.parts[0])
    for c,k in LINES.items(): t=t.replace(c,'{'+k+'}')
    return t
def line():
    def hair(kind,layer):
        def draw(g):
            if kind=='waves' and not layer: g.path([(-15,9),(-25,6),(-21,-2),(-27,-9),(-19,-14),(-19,-25),(-8,-23),(-1,-30),(7,-23),(18,-25),(19,-14),(27,-9),(21,-2),(25,6),(15,9)],A,soft=True)
            elif kind=='waves': g.path([(-19,2),(-20,-14),(-9,-22),(9,-22),(20,-14),(19,2),(14,-2),(13,-9),(7,-5),(1,-12),(-6,-4),(-11,-10),(-14,0)],A,soft=True); g.go(-4,-20,-1,-16,-5,-12,c=B,soft=True); g.go(8,-20,11,-15,8,-11,c=B,soft=True)
            elif kind=='buzz': layer and g.path([(-18,-4),(-18,-13),(-9,-19),(9,-19),(18,-13),(18,-4),(13,-12),(0,-14),(-13,-12)],A,soft=True)
            elif kind=='none': layer and g.go(-9,-11,-5,-14,w=2)
            else: Bare().person(g,SimpleNamespace(who='you',a=A,hair=A,cut=CUT.get(kind,kind),beard=False,glasses=False),39,36,False,False)
        agents=kind not in('waves','buzz','none'); return tape(draw,1)[1:2] if agents and layer else tape(draw)
    def head(g): g.disc(0,1,17,G,tall=1.08); [g.path([(q-1,1),(q+1,1),(q+1,5),(q-1,5)],K,K) for q in(-7,7)]; g.go(-3,11,0,12,3,11,c=K)
    def beard(kind): return lambda g: (g.path([(-15,7),(-6,10),(6,10),(15,7),(11,21),(-11,21)],A,soft=True),g.go(-3,14,3,14,c=B)) if kind=='full' else (g.path([(-7,14),(-5,9),(5,9),(7,14),(5,20),(-5,20)],A,soft=True),g.path([(-3,13),(3,13),(2,15),(-2,15)],G))
    def rims(kind):
        def draw(g):
            for q in(-7,7):
                if kind=='round': g.disc(q,3,5.5,None,A)
                else: g.path([(q-5,-2),(q+5,-2),(q+5,8),(q-5,8)] if kind=='square' else [(q-5,-1),(q+5,-1),(q+3,8),(q-3,8)],None,A)
                if kind=='browline': g.go(q-6,-3,q+6,-3,c=A,w=3)
            g.go(-2,2,2,2,c=A,w=1 if kind!='browline' else 2)
        return draw
    def pattern(g,kind,spots):
        for x,y,w in spots:
            if kind=='stripes': g.go(x,y+3,x+w,y+3,c=D,w=3)
            else: [g.rect(x+i*6,y,6,6,D) if kind=='checks' and (i+y//6)%2 else kind=='dots' and (i+y//6)%2 and g.rect(x+i*6+2,y+2,2,2,D) for i in range(w//6)]
    def top(kind,pat):
        def draw(g):
            [g.disc(q,45,4.5,G) for q in(-23,23)]
            if kind=='hoodie': g.path([(-17,10),(-21,22),(-12,30),(12,30),(21,22),(17,10)],A,soft=True)
            else: g.path([(-7,16),(-7,25),(7,25),(7,16)],G)
            g.path([(-8,23),(-22,26),(-28,34),(-28,43),(-18,43),(-18,48),(18,48),(18,43),(28,43),(28,34),(22,26),(8,23),*([] if kind=='hoodie' else [(0,31 if kind=='shirt' else 27)])],A)
            pattern(g,pat,((-18,27,36),(-24,33,48),(-18,39,36)))
            [g.go(q,34,q,43,c=B) for q in(-18,18)]
            if kind=='hoodie': g.path([(-17,18),(-13,28),(0,33),(13,28),(17,18)],None,B,False,True); [g.go(q,30,q,37,c=D,w=2) for q in(-6,6)]; g.go(-10,48,-7,41,7,41,10,48,c=B)
            if kind=='shirt': [g.path([(q*8,21),(0,31),(q*7,35),(q*13,25)],A,B) for q in(-1,1)]; g.go(0,31,0,48,c=B); [g.rect(3,y,2,2,D) for y in(37,43)]; [g.rect(q,39,9,3,D) for q in(-28,19)]
            if kind=='sweater': g.go(-9,23,0,30,9,23,c=B,w=2,soft=True); g.go(-18,43,18,43,c=B); [g.go(q,43,q,48,c=B) for q in range(-12,18,6)]; [g.go(q,39,q+10,39,c=B) for q in(-28,18)]
        return draw
    def bottom(kind,pat):
        def draw(g):
            if kind=='skirt':
                [g.path([(q,55),(q+7,55),(q+7,68),(q,68)],G) for q in(-11,4)]; g.path([(-15,46),(15,46),(22,59),(-22,59)],A); pattern(g,pat,((-15,48,30),(-18,54,36))); [g.go(q,50,q*1.6,59,c=B) for q in(-8,0,8)]; return
            a,b=(16,1) if kind=='jeans' else (13,3)
            for q in(-1,1): g.path([(q*a,46),(q*b,46),(q*b,67),(q*a,67)],A)
            for q in(-a,b): pattern(g,pat,((q+(a-b-12)//2,48,12),(q+(a-b-12)//2,54,12),(q+(a-b-12)//2,60,12)))
            if kind=='jeans': [g.go(q*a,62,q*b,62,c=B,w=2) for q in(-1,1)]; g.rect(-1,50,2,2,D)
            else: [g.go(q*8,52,q*8,66,c=B) for q in(-1,1)]; g.go(-a,50,a,50,c=D,w=2)
        return draw
    def shoes(g): [g.path([(q*2,64),(q*13,64),(q*18,71),(q*2,71)],A) for q in(-1,1)]
    dress=lambda f,kinds: {k+(p!='plain')*f' {p}':tape(f(k,p)) for k in kinds for p in PATTERNS}
    return dict(hairBack={k:t for k in HAIRS if (t:=hair(k,0))},bottom=dress(bottom,('jeans','slacks','skirt')),shoes=dict(all=tape(shoes)),top=dress(top,('hoodie','shirt','sweater')),head=dict(all=tape(head)),
        beard={k:tape(beard(k)) for k in('goatee','full')},hair={k:t for k in HAIRS if (t:=hair(k,1))},glasses={k:tape(rims(k)) for k in('round','square','browline')})

# ---- the colours, by the same rules as mac/App/Person.swift and web/world.js
C,L,Z,Q=handheld.A,handheld.B,handheld.C,handheld.E
THEME={m['id']:dict(set='crew',ink=getattr(m['crew'],'O',None)) for m in MAKERS}
THEME['retro']=dict(set='pocket',ink=retro.INK); THEME['handheld']=dict(set='pocket',ink=C,palette=[C,L,Z,Q],skins=[L,Z,Q],shade={C:L,L:Z,Z:L,Q:Z}); THEME['lineart']=dict(set='line',ink=INK,ground=BG)
THEME['library'].update(palette=[hexs(c) for c in library.PALETTE],skins=[library.SKIN,library.PINE,library.OAK,library.BARK])
WHITE=hx('#ffffff'); HAIRY=('hairBack','hair','beard')
def luma(c): return (3*c[0]+4*c[1]+2*c[2])/9
def gap(a,b): return (sum(k*(p-q)**2 for k,p,q in zip((3,4,2),a,b))/9)**.5
def times(c,*k): return tuple(min(255,round(v*f)) for v,f in zip(c,k))+(255,)
def near(c,pal): return min(map(hx,pal),key=lambda p: gap(p,[v+(luma(p)-luma(c))/2 for v in c])) # the hue counts more than the light
def colours(t,ch,layer):
    """What the letters of a layer are painted with, and what those of the cloth turn into where the pattern falls."""
    ink=hx(t['ink']); line='ground' in t; ground=hx(t.get('ground'))
    def tone(c):
        if line: return ground if luma(c)<50 else ink if min(c[:3])>200 else c if layer in HAIRY else times(c,*[max(1,160/luma(c))]*3)
        return ink if luma(c)<=luma(ink) else near(c,t['palette']) if 'palette' in t else c
    def shade(c): k=t.get('shade',{}).get(hexs(c)); return hx(k) if k else mix(c,WHITE,.2) if luma(c)<60 else times(c,.7,.7,.7)
    skin=hx(ch['skin']); skin=near(skin,t['skins']) if 'skins' in t else skin; pale=mix(skin,WHITE,.7)
    eye=max(ink,ground,key=lambda c: gap(c,skin)) if line else ink if gap(ink,skin)>=50 else tone(pale)
    def role(c):
        a=tone(c); b=tone(shade(a))
        return dict(a=a,b=ground if a==ink else ink,c=a) if line else dict(a=a,b=b if b!=a else tone(times(a,.5,.5,.5)),c=tone(mix(a,WHITE,.3)))
    m=dict(o=ink,k=eye,s=skin,t=skin if line else tone(shade(skin) if 'shade' in t else times(skin,.83,.76,.74)),u=skin if line else tone(mix(skin,WHITE,.3)))
    if layer=='glasses':
        c=hx(ch['glasses']['color']); fits=lambda c: gap(c,skin)>=60 and gap(c,eye)>=36; tries=[c,shade(c),mix(c,WHITE,.35),mix(c,WHITE,.6),times(c,.5,.5,.5)]
        if line: return {**m,'a':c if gap(c,skin)>=60 else eye},{}
        a=next(filter(fits,map(tone,tries)),eye); return {**m,'a':a,'c':tone(mix(a,WHITE,.3))},{}
    if layer in('top','bottom'):
        apart=lambda c,other: role(c['b']) if 'palette' in t and c['a']==other else c # few colours: two of the user's may come out as one
        main=role(hx(ch[layer]['color'])); main=apart(main,tone(hx(ch['top']['color']))) if layer=='bottom' else main; second=apart(role(hx(ch[layer]['second'])),main['a']); m|=main
        return {**m,'d':second['a']},second
    if layer=='shoes': return {**m,**role(hx(ch['shoes']))},{}
    m|=role(hx(ch['hair']['color'])); a=m['a']
    m['e']=a if line or gap(a,skin)>=36 else m['b'] if 'shade' in t or luma(a)>=60 else tone(times(skin,1.6,1.6,1.6))
    return m,{}
PATTERN=dict(stripes=lambda x,y: y%2==0,checks=lambda x,y: (x//2+y//2)%2==0,dots=lambda x,y: y%2==0 and (x+y)%4==0)
def compose(data,theme,ch,frame=0):
    t=data['themes'][theme]; s=data['sets'][t['set']]; line=t['set']=='line'; g=(Pen if line else Img)(*s['size'])
    kinds=dict(hairBack=ch['hair']['kind'],hair=ch['hair']['kind'],beard=ch['beard'],glasses=ch['glasses']['kind'],top=ch['top']['kind'],bottom=ch['bottom']['kind'])
    for l in data['order']:
        kind=kinds.get(l,'all'); cloth=l in('top','bottom'); pattern=ch[l]['pattern'] if cloth else 'plain'; parts=s['parts'][l]; part=parts.get(f'{kind} {pattern}') or parts.get(kind); down=0 if l in data['still'] else s['shift'][frame]
        if not part: continue
        m,other=colours(t,ch,l)
        if line: play(g,part,{c:hexs(m[k]) for c,k in LINES.items() if k in m},down); continue
        for y,r in enumerate(part):
            for x,c in enumerate(r):
                if c!='.': g.px(x,y+down,other.get(c,m[c]) if pattern!='plain' and PATTERN[pattern](x,y) else m[c])
    return g

# ---- the preview: people of every theme with the developer beside them, all skins, and clothes
SKINS=['#f7d7c4','#f0c2a0','#e0ac69','#c68642','#a86f3d','#8d5524','#6b3f1f','#4a2c17']
USUAL=dict(skin='#c68642',hair=dict(kind='waves',color='#2b1b14'),beard='none',glasses=dict(kind='none',color='#1b1626'),top=dict(kind='hoodie',color='#2f7d73',second='#f6f2e4',pattern='plain'),bottom=dict(kind='jeans',color='#3d5a8c',second='#e0a43a',pattern='plain'),shoes='#f6f2e4')
def look(**kw): return {k:{**v,**(kw.get(k,{}) if isinstance(kw.get(k,{}),dict) else {'kind':kw[k]})} if isinstance(v,dict) else kw.get(k,v) for k,v in USUAL.items()}
def looks():
    hair=('#2b1b14','#1b1626','#c1622d','#5a3822','#d9b56a','#2b1b14','#8a4b2a','#1b1626'); cloth=lambda k,c,p='plain',d='#f6f2e4': dict(kind=k,color=c,second=d,pattern=p)
    yield [look(hair=dict(kind=k,color=c),skin=SKINS[i]) for k,c,i in zip(HAIRS,hair,(3,5,0,1,0,3,2,4))]
    yield [look(skin=k,hair=dict(kind='crop',color='#1b1626'),bottom='skirt') for k in SKINS]+[look(skin=k,hair=dict(kind='buzz',color='#1b1626' if i%2 else '#5a3822'),beard=('none','full','goatee')[i%3],glasses=('round','square','browline')[i%3]) for i,k in enumerate(SKINS)]
    yield [look(hair='crop',top=cloth(t,c,p),bottom=cloth(b,'#3d5a8c',q,'#e0a43a')) for t,c in(('hoodie','#a8463c'),('shirt','#e0a43a'),('sweater','#7a4b7d')) for b,p,q in(('jeans','plain','plain'),('slacks','stripes','plain'),('skirt','checks','dots'),('jeans','dots','stripes'))]+[look(hair='crop',top=cloth(t,c,d='#3d5a8c'),bottom=cloth(b,c),shoes=c) for t,b,c in(('hoodie','slacks','#2e2b38'),('shirt','skirt','#2e2b38'),('shirt','slacks','#f6f2e4'),('sweater','jeans','#f6f2e4'))]
def sheet(data,path):
    out=Img(1350,7*381,'#808080')
    for n,m in enumerate(MAKERS):
        f=getattr(m['crew'],'fine',1); g=Img(1350*f//3,378*f//3); g.tile(m['props']()['room.dev'],0,0,g.w,g.h); cw,ch=m['crew'].cell; x=0
        for p,kind,i in(('anthropic','boss',0),('openai','boss',4),('other','boss',3),('open','rest',1)): g.blit(m['crew'].draw(p,kind,i,*(('idle',0,'tower') if kind=='rest' else ('working',0,'office'))),x,50*f-ch); x+=cw+f
        w,h=data['sets'][data['themes'][m['id']]['set']]['size']
        for j,row in enumerate(looks()):
            for i,c in enumerate(row): g.blit(compose(data,m['id'],c),(0 if j else x)+i*(w+2*f)+f,(50+j*38)*f-h)
        for y,r in enumerate(g.b):
            for k in range(3//f): out.b[n*381+y*3//f+k]=[c for c in r for _ in range(3//f)][:out.w]+[hx('#808080')]*(out.w-len(r)*3//f)
    out.save(path)
if __name__=='__main__':
    root=pathlib.Path(__file__).resolve().parent.parent
    sets=dict(crew=dict(size=[22,33],shift=[0,0,1,1],parts=pixels(22,33,3,6,BF,CREW,True,crew_hair)),pocket=dict(size=[18,26],shift=[0,1],parts=pixels(18,26,3,5,FRONT,POCKET,False,pocket_hair)),line=dict(size=[78,108],fine=F,shift=[0,2],parts=line()))
    data=dict(order=ORDER,still=['bottom','shoes'],themes={k:{a:b for a,b in t.items() if b} for k,t in THEME.items()},sets=sets); sheet(data,root/'art'/'preview'/'developer.png')
    sets['line']={**sets['line'],'parts':{l:{k:[svg(p)] for k,p in kinds.items()} for l,kinds in sets['line']['parts'].items()}}
    (root/'web'/'developer.json').write_text(json.dumps(data,separators=(',',':'))+'\n')
