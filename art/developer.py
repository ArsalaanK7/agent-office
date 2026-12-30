"""The developer room's person: one drawing, made for Line Art, in the user's colours.
Three sets of parts: `line` for Line Art itself, and the same drawing in pixels half as large as the agents' own: `pixel`, and `small` for the themes with small people.
Some themes add a little of their own: `gear`, and `boots` on the shoes.
Instead of the person there can be a rubber duck or a robot, `stand` with `figure` on it.
Writes web/developer.json and art/preview/developer.png (drawn here by the same rules the app follows)."""
import json, pathlib
from types import SimpleNamespace
from px import Img, hx, hexs, mix
from lineart import BG, F, INK, LineArt, Pen
import handheld, library, lineart, neon, original, retro, space
MAKERS=[m.THEME for m in(original,retro,handheld,space,library,neon,lineart)]
HAIRS=['waves','curls','crop','buzz','bob','long','bun','none']; PATTERNS=['plain','stripes','checks','dots']
ORDER=['stand','figure','hairBack','bottom','shoes','boots','top','gear','head','beard','hair','glasses']
FIGURES=dict(duck=['#ffd23f','#f28c28'],robot=['#9fb0c3','#5fe3ff']) # a and d of those who are not a person
CUT=dict(curls='curly',crop='short',none='bald')

# ---- the drawing, 78 by 108. Roles: o outline, k eye, s skin, a the colour of the part, b the lines in it, d the second colour.
A,B,D,K,G='#a0a0a1','#b0b0b1','#d0d0d1','#c0c0c1','#505051'; LINES={A:'a',B:'b',D:'d',K:'k',G:'s'}; ONE,TWO,THREE='#000001','#000002','#000003'; LETTER={hx(c):k for c,k in LINES.items()}|{hx(INK):'o',hx(ONE):'1',hx(TWO):'2',hx(THREE):'3'}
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
WIDE,HIGH=52,70
def pixels(strokes,WIDE=WIDE,HIGH=HIGH):
    """The drawing as rows of letters, a dot where there is nothing."""
    g=Pen(WIDE,HIGH)
    for pts,fill,ink,close,soft,w in strokes:
        q=[(x*WIDE/78,y*HIGH/108) for x,y in pts]; thin=fill and max(y for _,y in q)-min(y for _,y in q)<2 # no room for an outline
        g.path(q,fill,fill if thin else ink,close,soft,max(1,round(w*WIDE/78)))
    return [''.join(LETTER[c] if c[3] else '.' for c in r).rstrip('.') for r in g.b]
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
    def duck(g): g.path([(-20,42),(-32,54),(-26,71),(0,71),(24,71),(31,58),(33,38),(18,49),(2,46)],A,soft=True); g.path([(-8,55),(4,51),(20,55),(12,66),(-4,66)],A,B,soft=True)
    def duckHead(g): g.path([(-20,28),(-31,29),(-34,34),(-29,38),(-18,38)],D,soft=True); g.disc(-7,30,17,A); g.go(-30,33,-22,33,c=INK); g.path([(-15,23),(-12,23),(-12,28),(-15,28)],K,K)
    def treads(g): g.rect(-5,48,10,12,B); [(g.box(q,57,19,15,INK,A,4),g.go(q+4,64,q+14,64,c=B,w=3)) for q in(-21,2)]
    def robot(g):
        g.go(0,-21,0,-13,w=2); g.disc(0,-24,4,D); [g.box(q,-3,6,10,INK,A) for q in(-23,17)]; g.box(-18,-13,36,29,INK,A,4); g.box(-13,-6,26,12,INK,D,2); [g.rect(q,-3,4,6,K) for q in(-8,4)]; g.go(-7,11,7,11,c=B,w=2)
        g.box(-5,16,10,6,INK,A)
        for q in(-1,1): g.path([(q*17,25),(q*27,28),(q*27,42),(q*20,42),(q*17,36)],A); g.box(-28 if q<0 else 18,42,10,8,INK,D,2)
        g.box(-18,21,36,31,INK,A,3); g.box(-10,27,20,12,INK,D); g.go(-7,33,-3,33,0,30,3,36,6,33,c=K); [g.rect(q,44,4,3,B) for q in(-9,-2,5)]
    dress=lambda f,kinds: {k+(p!='plain')*f' {p}':tape(f(k,p)) for k in kinds for p in PATTERNS}
    return dict(stand=dict(duck=tape(duck),robot=tape(treads)),figure=dict(duck=tape(duckHead),robot=tape(robot)),hairBack={k:t for k in HAIRS if (t:=hair(k,0))},bottom=dress(bottom,('jeans','slacks','skirt')),shoes=dict(all=tape(shoes)),top=dress(top,('hoodie','shirt','sweater')),head=dict(all=tape(head)),
        beard={k:tape(beard(k)) for k in('goatee','full')},hair={k:t for k in HAIRS if (t:=hair(k,1))},glasses={k:tape(rims(k)) for k in('round','square','browline')})

# What a theme adds to him, painted with themes[...]['gear'].
def badge(g): g.rect(4,33,11,8,ONE); g.rect(6,35,3,2,TWO); g.rect(11,35,2,2,THREE); g.rect(6,38,7,1,THREE)
def cuffs(g): [g.rect(q,64,14,2,ONE) for q in(-15,2)]
def soles(g): g.rect(-18,70,16,2,ONE); g.rect(3,70,16,2,TWO)
def bands(g): g.rect(-27,39,9,2,ONE); g.rect(19,39,9,2,TWO)
def book(g): g.box(14,38,14,13,INK,ONE); g.rect(17,41,8,2,TWO); g.rect(17,45,8,1,TWO)
GEAR=dict(gear=dict(space=tape(badge),neon=tape(bands),library=tape(book)),boots=dict(space=tape(cuffs),neon=tape(soles)))

# ---- the colours, by the same rules as mac/App/Person.swift and web/world.js
C,L,Z,Q=handheld.A,handheld.B,handheld.C,handheld.E
# fine: how many of its pixels make one art unit. shift: how far down the upper body is in each of the theme's frames.
THEME={m['id']:dict(set='pixel',fine=2,shift=[0,0,1,1],ink=getattr(m['crew'],'O',None)) for m in MAKERS}
small=dict(set='small',fine=2,shift=[0,1])
THEME['retro']=dict(small,ink=retro.INK); THEME['handheld']=dict(small,ink=C,palette=[C,L,Z,Q],skins=[L,Z,Q],shade={C:L,L:Z,Z:L,Q:Z}); THEME['lineart']=dict(set='line',fine=F,shift=[0,2],ink=INK,ground=BG)
THEME['space']['gear']={'1':space.HULL,'2':'#ff5a4d','3':space.GLOW}; THEME['neon']['gear']={'1':neon.PINK,'2':neon.CYAN}; THEME['library']['gear']={'1':library.WALNUT,'2':library.BRASS}
THEME['library'].update(palette=[hexs(c) for c in library.PALETTE],skins=[library.SKIN,library.PINE,library.OAK,library.BARK])
WHITE=hx('#ffffff'); HAIRY=('hairBack','hair','beard')
def luma(c): return (3*c[0]+4*c[1]+2*c[2])/9
def gap(a,b): return (sum(k*(p-q)**2 for k,p,q in zip((3,4,2),a,b))/9)**.5
def times(c,*k): return tuple(min(255,round(v*f)) for v,f in zip(c,k))+(255,)
def near(c,pal): return min(map(hx,pal),key=lambda p: gap(p,[v+(luma(p)-luma(c))/2 for v in c])) # the hue counts more than the light
def colours(t,ch,layer):
    """What the letters of a layer are painted with."""
    if layer in('gear','boots'): return {k:hx(v) for k,v in t['gear'].items()}|dict(o=hx(t['ink']))
    ink=hx(t['ink']); line='ground' in t; ground=hx(t.get('ground'))
    def tone(c):
        if line: return ground if luma(c)<50 else ink if min(c[:3])>200 else c if layer in HAIRY else times(c,*[max(1,160/luma(c))]*3)
        return ink if luma(c)<=luma(ink) else near(c,t['palette']) if 'palette' in t else c
    def shade(c): k=t.get('shade',{}).get(hexs(c)); return hx(k) if k else mix(c,WHITE,.2) if luma(c)<60 else times(c,.7,.7,.7)
    skin=hx(ch['skin']); skin=near(skin,t['skins']) if 'skins' in t else skin
    eye=max(ink,ground,key=lambda c: gap(c,skin)) if line else ink if gap(ink,skin)>=50 else tone(mix(skin,WHITE,.7))
    def role(c):
        a=tone(c)
        if line: return dict(a=a,b=ground if a==ink else ink)
        b=tone(shade(a)); return dict(a=a,b=b if b!=a else tone(times(a,.5,.5,.5)))
    m=dict(o=ink,k=eye,s=skin)
    if layer=='glasses': c=hx(ch['glasses']['color']); c=c if line else tone(c); return {**m,'a':c if gap(c,skin)>=60 else eye}
    if layer in('stand','figure'): a,d=map(hx,FIGURES[ch['who']]); main=role(a); d=tone(d); return {**m,**main,'k':ground if line else ink,'d':main['b'] if d==main['a'] else d}
    if layer in('top','bottom'):
        apart=lambda c,other: role(c['b']) if 'palette' in t and c['a']==other else c # few colours: two of the user's may come out as one
        main=role(hx(ch[layer]['color'])); main=apart(main,tone(hx(ch['top']['color']))) if layer=='bottom' else main
        return {**m,**main,'d':apart(role(hx(ch[layer]['second'])),main['a'])['a']}
    return {**m,**role(hx(ch['shoes'] if layer=='shoes' else ch['hair']['color']))}
def compose(data,theme,ch,frame=0):
    t=data['themes'][theme]; s=data['sets'][t['set']]; line=t['set']=='line'; g=(Pen if line else Img)(*s['size'])
    kinds=dict(stand=ch['who'],figure=ch['who'],hairBack=ch['hair']['kind'],hair=ch['hair']['kind'],beard=ch['beard'],glasses=ch['glasses']['kind'],top=ch['top']['kind'],bottom=ch['bottom']['kind'],gear=theme,boots=theme)
    for l in data['order']:
        if (l in('stand','figure'))==(ch['who']=='person'): continue
        kind=kinds.get(l,'all'); parts=s['parts'].get(l,{}); part=parts.get(f"{kind} {ch[l]['pattern']}" if l in('top','bottom') else kind) or parts.get(kind); down=0 if l in data['still'] else t['shift'][frame]
        if not part: continue
        m=colours(t,ch,l)
        if line: play(g,part,{c:hexs(m[k]) for c,k in LINES.items() if k in m},down); continue
        for y,r in enumerate(part): [g.px(x,y+down,m[c]) for x,c in enumerate(r) if c!='.']
    return g

# ---- the preview: people of every theme with the developer beside them, all skins, and clothes
SKINS=['#f7d7c4','#f0c2a0','#e0ac69','#c68642','#a86f3d','#8d5524','#6b3f1f','#4a2c17']
USUAL=dict(who='person',skin='#c68642',hair=dict(kind='waves',color='#2b1b14'),beard='none',glasses=dict(kind='none',color='#1b1626'),top=dict(kind='hoodie',color='#2f7d73',second='#f6f2e4',pattern='plain'),bottom=dict(kind='jeans',color='#3d5a8c',second='#e0a43a',pattern='plain'),shoes='#f6f2e4')
def look(**kw): return {k:{**v,**(kw.get(k,{}) if isinstance(kw.get(k,{}),dict) else {'kind':kw[k]})} if isinstance(v,dict) else kw.get(k,v) for k,v in USUAL.items()}
def looks():
    hair=('#2b1b14','#1b1626','#c1622d','#5a3822','#d9b56a','#2b1b14','#8a4b2a','#1b1626'); cloth=lambda k,c,p='plain',d='#f6f2e4': dict(kind=k,color=c,second=d,pattern=p)
    yield [look(hair=dict(kind=k,color=c),skin=SKINS[i]) for k,c,i in zip(HAIRS,hair,(3,5,0,1,0,3,2,4))]
    yield [look(skin=k,hair=dict(kind='crop',color='#1b1626'),bottom='skirt') for k in SKINS]+[look(skin=k,hair=dict(kind='buzz',color='#1b1626' if i%2 else '#5a3822'),beard=('none','full','goatee')[i%3],glasses=('round','square','browline')[i%3]) for i,k in enumerate(SKINS)]
    yield [look(who=k) for k in FIGURES]
    yield [look(hair='crop',top=cloth(t,c,p),bottom=cloth(b,'#3d5a8c',q,'#e0a43a')) for t,c in(('hoodie','#a8463c'),('shirt','#e0a43a'),('sweater','#7a4b7d')) for b,p,q in(('jeans','plain','plain'),('slacks','stripes','plain'),('skirt','checks','dots'),('jeans','dots','stripes'))]+[look(hair='crop',top=cloth(t,c,d='#3d5a8c'),bottom=cloth(b,c),shoes=c) for t,b,c in(('hoodie','slacks','#2e2b38'),('shirt','skirt','#2e2b38'),('shirt','slacks','#f6f2e4'),('sweater','jeans','#f6f2e4'))]
def grown(g,k): r=Img(g.w*k,g.h*k); r.b=[[c for c in q for _ in range(k)] for q in g.b for _ in range(k)]; return r
def sheet(data,path):
    """Every theme in the pixels of its own developer, 450 by 165 art units of it."""
    rows=[]
    for m in MAKERS:
        t=data['themes'][m['id']]; f=t['fine']; k=f//getattr(m['crew'],'fine',1); g=Img(450*f,164*f); g.tile(grown(m['props']()['room.dev'],k),0,0,g.w,g.h); cw,ch=(v*k for v in m['crew'].cell); x=0
        for p,kind,i in(('anthropic','boss',0),('openai','boss',4),('other','boss',3),('open','rest',1)): g.blit(grown(m['crew'].draw(p,kind,i,*(('idle',0,'tower') if kind=='rest' else ('working',0,'office'))),k),x,50*f-ch); x+=cw+f
        w,h=data['sets'][t['set']]['size']
        for j,row in enumerate(looks()):
            for i,c in enumerate(row): g.blit(compose(data,m['id'],c),(0 if j else x)+i*(w+2*f)+f,(50+j*38)*f-h)
        rows+=[r+[hx('#808080')]*(450*F-g.w) for r in g.b]+[[hx('#808080')]*450*F]*F
    out=Img(450*F,len(rows)); out.b=rows; out.save(path)
if __name__=='__main__':
    root=pathlib.Path(__file__).resolve().parent.parent
    parts=line(); each=lambda f: {l:{k:f(p) for k,p in kinds.items()} for l,kinds in parts.items()}
    sets=dict(pixel=dict(size=[WIDE,HIGH],parts=each(pixels)|{l:{k:pixels(p) for k,p in v.items()} for l,v in GEAR.items()}),small=dict(size=[38,52],parts=each(lambda p: pixels(p,38,52))),line=dict(size=[78,108],parts=parts))
    data=dict(order=ORDER,figures=FIGURES,still=['stand','bottom','shoes','boots'],themes={k:{a:b for a,b in t.items() if b} for k,t in THEME.items()},sets=sets); sheet(data,root/'art'/'preview'/'developer.png')
    sets['line']={**sets['line'],'parts':each(lambda p: [svg(p)])}
    (root/'web'/'developer.json').write_text(json.dumps(data,separators=(',',':'))+'\n')
