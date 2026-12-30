"""Rebuild every theme, check it against SPEC.md and draw the preview sheets: python3 art/build.py [theme ...]
Themes are made side by side, one process each. A theme only replaces the old one once it has passed every check."""
import json, os, pathlib, struct, sys, tempfile
sys.dont_write_bytecode=True
from concurrent.futures import ProcessPoolExecutor
from px import *
from crew import STATES, KINDS, PROVIDERS, PHASES, LOOKS, BADGE
from extras import DECOR
import handheld, icon, icons, library, lineart, neon, original, retro, space
HERE=pathlib.Path(__file__).resolve().parent; OUT=HERE.parent/'web'/'themes'; PREVIEW=HERE/'preview'
ROW=lambda f,row: f.replace('#',row).replace('*',row.split('.')[0]) # a sheet holds all of a provider, or with # one person
THEMES=[m.THEME for m in(original,retro,handheld,space,library,neon,lineart)]; N=len(STATES)
def rows_of(crew): return [f'{p}.{k}.{i}' for p in PROVIDERS for k in KINDS for i in [*range(crew.looks),'mcp']]+['desk.boss']
def office_of(crew): return [r for r in rows_of(crew) if r.split('.')[1] in('boss','helper')] # who sits on a sofa or at a table looks the same in both worlds, and is only in the tower's sheet
NEED=['wallTile','floorTile','ground','earth','lift','roof','door','clock','board','shelf','plant','coffee','game','snackbar','cooler','vending','beanbag','sofa','fountain','rack','bench','aquarium','lamp','cactus','pingpong','table','art','front']+[f'{a}.{p}' for a in('room','level') for p in PROVIDERS+['break','meeting','dev']]+[f'{a}.{p}' for a in('skyTile','window') for p in PHASES]+['badge.'+h for h in BADGE]+['mark.'+p for p in PROVIDERS]+['say.question','say.input','say.done','say.idle','flag.usage','flag.context']
CSS=['--bg','--panel','--panel2','--ink','--muted','--line','--accent','--accentInk','--good','--bad']

def parts(row): p=row.split('.'); return p[0],p[1],p[2] if p[2:]==['mcp'] else int(p[2]) if len(p)>2 else 0
def sheet(crew,view):
    w,h=crew.cell; n=crew.frames; rows=(office_of if view=='office' else rows_of)(crew); a=Img(w*n*N,h*len(rows)); a.rows=rows; a.parts={}
    for r,row in enumerate(rows):
        who,kind,look=parts(row); a.parts[row]=[]
        for i,st in enumerate(STATES):
            for f in range(n):
                g=None if kind=='rest' and st!='idle' else crew.draw(who,kind,look,st,f,view); a.parts[row].append(getattr(g,'parts',[]))
                if g: a.paste(g,(i*n+f)*w,r*h)
    return a
def flags(css,f):
    """What stands on a name plate when an agent has run out: an empty battery, or more paper than fits. f: how fine the theme is drawn."""
    o,r,p=css['--ink'],css['--bad'],css['--panel2']; a=Img(13,9); a.box(0,0,11,9,o,p); a.box(10,2,3,5,o,p); a.rect(2,2,1,5,r); b=Img(13,11)
    for x,y in((5,0),(3,1),(0,2)): b.box(x,y,8,9,o,p)
    for i in(4,6,8): b.rect(2,i,4,1,r)
    out={}
    for k,g in(('flag.usage',a),('flag.context',b)): out[k]=Img(g.w*f,g.h*f); [out[k].rect(x*f,y*f,f,f,c) for y,row in enumerate(g.b) for x,c in enumerate(row) if c[3]]
    return out
def scaled(j,k):
    """theme.json counts in the page's pixels; a finely drawn theme has several of its own to each."""
    if k==1: return j
    to=lambda v: [to(x) for x in v] if isinstance(v,list) else round(v*k); j=json.loads(json.dumps(j)); W=j['workers']
    W['cell']=to(W['cell'])
    for b in [W[x] for x in KINDS]+[W['meet']['say']]: b.update({x:to(b[x]) for x in 'xywh'})
    j['meeting']['seats']=[[to(x),left] for x,left in j['meeting']['seats']]; j['props']={n:to(r) for n,r in j['props'].items()}
    j['office']['wall']=to(j['office']['wall']); j['tower'].update({x:to(j['tower'][x]) for x in('floor','lift')}); return j
def split(a,d,name):
    """One sheet per provider, so the page only decodes the characters that are on screen."""
    h=a.h//len(a.rows)
    for p in PROVIDERS+['desk']:
        mine=[r for r,row in enumerate(a.rows) if parts(row)[0]==p]; o=Img(a.w,h*len(mine))
        for j,r in enumerate(mine): o.paste(a.crop(0,r*h,a.w,h),0,j*h)
        o.save(d/f'{name}-{p}.png')
def pack(props,f):
    """Rows of props, tallest first, 2 px apart (f times that in a fine theme), on the sheet with the fewest pixels."""
    def fill(width):
        x=y=row=0; at={}
        for name,p in sorted(props.items(),key=lambda kv:(-kv[1].h,kv[0])):
            if x+p.w>width: x,y,row=0,y+row+2*f,0
            at[name]=[x,y,p.w,p.h]; x+=p.w+2*f; row=max(row,p.h)
        return width*(y+row),width,y+row,at
    least=max(p.w for p in props.values()); _,w,h,at=min((fill(w) for w in range(least,4*least,8*f)),key=lambda f: f[0]); a=Img(w,h)
    for name,p in props.items(): a.paste(p,*at[name][:2])
    return a,at
def cell(a,crew,row,i): w,h=crew.cell; return a.crop(i*w,a.rows.index(row)*h,w,h)
def box(sheets,crew,kind):
    """Smallest box that holds every pose of this kind of worker."""
    b=[x for a in sheets for row in a.rows if parts(row)[1]==kind for i in range(N*crew.frames) if (x:=cell(a,crew,row,i).bounds())]
    l,t,r,d=min(x[0] for x in b),min(x[1] for x in b),max(x[2] for x in b),max(x[3] for x in b); f=getattr(crew,'fine',1); l,t=l//f*f,t//f*f; return dict(x=l,y=t,w=-(-(r-l)//f)*f,h=-(-(d-t)//f)*f)
def seats(table,w,gap=6):
    """Where the visible boxes of up to six people start, from the left end of the table, and who faces left. The first two sit in the middle and look at each other, the last two have their knees under the ends."""
    return [x for i in range(1,4) for k in [3*(i==3)] for x in([table//2-gap//2-i*w+k,0],[table-table//2+gap//2+(i-1)*w-k,1])]
def build(t):
    crew=t['crew']; d=t['dir']; f=getattr(crew,'fine',1); people=['workers-office-*.png','workers-*.png']
    tower=sheet(crew,'tower'); office=sheet(crew,'office')
    props,at=pack({**t['props'](),**crew.says(),**flags(t['css'],f)},f); props.save(d/'props.png')
    if f==1: split(tower,d,'workers'); split(office,d,'workers-office')
    else:
        people=['people/office.#.svg','people/tower.#.svg']; (d/'people').mkdir()
        for a,name in zip((office,tower),people): [(d/ROW(name,row)).write_text(lineart.vector(cells,*crew.cell)) for row,cells in a.parts.items()]
    cw=t['icon']['n']+3; icons.sheet(**t['icon']).save(d/'icons.png')
    j={k:t[k] for k in('id','name','scale','css','fonts','provider','phases')}
    j['workers']=dict(cell=list(crew.cell),frames=crew.frames,fps=t['fps'],looks=crew.looks,officeImage=people[0],towerImage=people[1],rows=rows_of(crew),officeRows=office_of(crew),states=STATES,**{k:box([office,tower],crew,k) for k in KINDS}); j['workers']['meet']['say']=dict(zip('xywh',(*crew.SAY,*at['say.done'][2:])))
    j['icons']=dict(image='icons.png',cell=[cw,cw],frames=len(t['icon'].get('frames',range(icons.FRAMES))),fps=t['icon'].get('fps',icons.FPS),rows=PROVIDERS,states=STATES); j['meeting']=dict(seats=[[x*f,left] for x,left in seats(at['table'][2]//f,j['workers']['meet']['w']//f)])
    j['props']=at; j['office']={**t['office'],'breakProps':t['breakProps']+DECOR}; j['tower']={**t['tower'],'breakProps':t['breakProps']}
    j=scaled(j,1/f)
    for name,(x,y,pw,ph) in crew.PLATE.items(): # from the pose's box, like the overlay that goes there
        k=name.removesuffix('Tower'); b=j['workers'][k]; b['plate' if k==name else 'towerPlate']=[x-b['x'],y-b['y'],pw,ph]
    if f>1: j['fine']=f
    (d/'theme.json').write_text(json.dumps(j,separators=(',',':'))+'\n'); return office,tower,props

def lum(c): return sum(k*((v/255/12.92) if v/255<=.03928 else ((v/255+.055)/1.055)**2.4) for k,v in zip((.2126,.7152,.0722),hx(c)))
def contrast(a,b): a,b=sorted((lum(a),lum(b))); return (b+.05)/(a+.05)
def differ(a,b): return sum(p!=q for r,s in zip(a.b,b.b) if r!=s for p,q in zip(r,s))
def check(t,office,tower,props):
    d=t['dir']; crew=t['crew']; F=getattr(crew,'fine',1); j=scaled(json.loads((d/'theme.json').read_text()),F); w=j['workers']; errs=[]
    def ok(good,msg):
        if not good: errs.append(f"{t['id']}: {msg}")
    size=lambda f: struct.unpack('>II',(d/f).read_bytes()[16:24])
    cw,ch=w['cell']; n=w['frames']; views=[office,tower]
    if F>1: ok(all((d/ROW(w[f],row)).exists() for f,rows in(('officeImage','officeRows'),('towerImage','rows')) for row in w[rows]),'a person has no file')
    else:
      for f,rows in((w['officeImage'],w['officeRows']),(w['towerImage'],w['rows'])): [ok(size(f.replace('*',p))==(cw*n*N,ch*sum(parts(r)[0]==p for r in rows)),f'{f} for {p} has the wrong size') for p in PROVIDERS+['desk']]
    ok(w['rows']==rows_of(crew) and w['officeRows']==office_of(crew) and w['states']==STATES and w['looks']>=8,'rows, looks or states differ from the spec')
    for a in views:
        for row in a.rows:
            first=[]; who,kind,look=parts(row)
            for i in range(N*n):
                if kind=='rest' and i//n!=STATES.index('idle'): continue
                c=cell(a,crew,row,i); b=c.bounds(); ok(b and b[3]==ch,f'{row} column {i} is empty or does not stand on the bottom edge')
                if i%n==0: first.append((STATES[i//n],c))
            for x in range(len(first)):
                for y in range(x): ok(differ(first[x][1],first[y][1])>=12,f'{row}: {first[x][0]} and {first[y][0]} look the same when still')
        for p in PROVIDERS:
            for kind in KINDS if a is tower else('boss','helper'):
                col=STATES.index('idle' if kind=='rest' else 'working')*n; c=[cell(a,crew,f'{p}.{kind}.{i}',col) for i in [*range(crew.looks),'mcp']]
                for x in range(crew.looks+1):
                    for y in range(x): ok(differ(c[x],c[y])>=(min(24,24*cw*ch//1024) if kind!='helper' else 10),f'{p}.{kind}: looks {y} and {x} are twins ({differ(c[x],c[y])} pixels)')
    for k in KINDS: b=w[k]; ok(b['x']>=0 and b['y']>=0 and b['x']+b['w']<=cw and b['y']+b['h']<=ch,f'{k} box leaves the cell')
    for k in KINDS:
        for q in [w[k].get('plate')]+([w[k].get('towerPlate')] if k in('boss','helper') else []): ok(q and q[2]>=15 and q[3]>=7,f'{k} has no room for the level plate')
    ic=j['icons']; ok(size('icons.png')==(ic['cell'][0]*ic['frames']*N,ic['cell'][1]*len(PROVIDERS)) and ic['states']==STATES,'icons.png has the wrong size')
    marks=icons.sheet(**t['icon']); c=ic['cell'][0]; first={(p,st):marks.crop(i*ic['frames']*c,y*c,c,c) for y,p in enumerate(PROVIDERS) for i,st in enumerate(STATES)}
    for p in PROVIDERS:
        for i,st in enumerate(STATES):
            for q in STATES[:i]: ok(differ(first[p,st],first[p,q])>=40,f'icon {p}: {st} and {q} look the same when still')
        for q in PROVIDERS[:PROVIDERS.index(p)]: ok(differ(first[p,'working'],first[q,'working'])>=60,f'the marks of {p} and {q} look alike')
    P=j['props']; pw,ph=size('props.png'); get=lambda k: props.crop(*P[k])
    for name in NEED: ok(name in P,f'prop {name} is missing')
    for name,(x,y,a,b) in P.items(): ok(x>=0 and y>=0 and a>0 and b>0 and x+a<=pw and y+b<=ph and get(name).bounds(),f'prop {name} is empty or outside the image')
    wall,floor,lift=j['office']['wall'],j['tower']['floor'],j['tower']['lift']
    ok(floor>=w['boss']['h']+3,f"a floor of {floor} is too low for a manager of {w['boss']['h']}"); ok(P['wallTile'][3]==wall,'wallTile is not as tall as the wall'); ok(P['lift'][2:]==[lift,floor],'lift has the wrong size')
    for name in P:
        if name.startswith('level.'): ok(P[name][3]==floor,f'{name} is not one floor high')
        if name.startswith(('level.','room.','skyTile.')) or name in('wallTile','floorTile'): ok(all(c[3]==255 for r in get(name).b for c in r),f'{name} has holes')
    # the seven times of day
    for k in('skyTile','window'): ok(len({tuple(P[f'{k}.{p}'][2:]) for p in PHASES})==1,f'{k} changes size during the day')
    ok(list(j['phases'])==PHASES,'phases differ from the spec'); skies={p:get('skyTile.'+p) for p in PHASES}
    for p,g in skies.items():
        ok(len(set(g.b[0]))==1,f'the top row of skyTile.{p} is not one colour, the page stretches it upwards'); l=j['phases'][p]['light']; ok(len(l)==4 and all(0<=v<=255 for v in l[:3]) and 0<=l[3]<=.45,f'the light at {p} hides the scene')
    for x,p in enumerate(PHASES):
        for q in PHASES[:x]:
            for k in('skyTile','window'): a,b=get(f'{k}.{p}'),get(f'{k}.{q}'); same=1-differ(a,b)/(a.w*a.h); ok(same<(.55 if k=='skyTile' else .94),f'{k}: {p} looks like {q} ({same:.2f})')
    marks=[get('badge.'+h) for h in BADGE]+[get('mark.'+p) for p in PROVIDERS]
    for i,m in enumerate(marks):
        ok(len(m.colours())==1 and max(m.w,m.h)<=9*F,'badges must be tiny and one colour'); ok(m.colours()<={hx(j['css']['--ink'])},'badges must use --ink')
        for k in range(i): ok(differ(m,marks[k])>=16,f'badges or marks {i} and {k} look alike')
    for name in j['office']['wallProps']: name={'window':'window.morning'}.get(name,name); ok(name in P and P[name][3]==wall,f'wall prop {name} is not as tall as the wall')
    for name in j['office']['breakProps']+j['tower']['breakProps']: ok(name in P,f'break prop {name} is missing')
    c=j['css']; ok(list(c)==CSS,'css names differ from the spec')
    for a,bs in(('--ink',('--panel','--panel2','--bg')),('--muted',('--panel','--panel2')),('--accentInk',('--accent',)),('--good',('--panel',)),('--bad',('--panel',))):
        for b in bs: ok(contrast(c[a],c[b])>=4.5,f'{a} on {b} is only {contrast(c[a],c[b]):.2f}')
    ok(list(j['provider'])==PROVIDERS+['desk'],'provider names differ from the spec')
    for h,x in j['provider'].items():
        ok(contrast(x['main'],c['--bg'])>=3,f"{h} main on --bg is only {contrast(x['main'],c['--bg']):.2f}"); ok(contrast(c['--ink'],x['dark'])>=4.5,f"--ink on {h} dark is only {contrast(c['--ink'],x['dark']):.2f}")
    ok(j['fonts']['bodySize']>=(20 if 'VT323' in j['fonts']['body'] else 15),'body text is too small')
    used=len(office.colours()|tower.colours()|props.colours()|{hx(v) for v in c.values()}|{hx(v) for x in j['provider'].values() for v in x.values()})
    if 'maxColours' in t: ok(used<=t['maxColours'],f"{used} colours, allowed {t['maxColours']}")
    if 'tileColours' in t: # line art: few colours in every 8x8 tile and on every person
        for name in ['wallTile','floorTile','ground']+[k for k in P if k.startswith(('room.','level.'))]:
            g=get(name)
            for y in range(0,g.h,8):
                for x in range(0,g.w,8): m=len(g.crop(x,y,min(8,g.w-x),min(8,g.h-y)).colours()); ok(m<=t['tileColours'],f'{name} has {m} colours in one tile')
        for p in PROVIDERS+['desk']:
            for i in range(LOOKS if p!='desk' else 1):
                for side in(0,1):
                    for big in(0,1): m=len(crew.person(crew.look(p,i),side,big,False,8,10).colours()); ok(m<=t['tileColours'],f'{p} look {i} wears {m} colours')
    kb=sum(f.stat().st_size for f in d.iterdir() if f.is_file())//1024; ok(kb<=520,f'{kb} KB is too heavy'); most=max((f.stat().st_size for f in d.glob('people/*')),default=0)//1024; ok(most<=20,f'{most} KB is too heavy for one person')
    mb=sum(a*b*4 for a,b in(size(f.name) for f in d.glob('*.png')))/1e6; assert not errs,'\n'.join(errs[:30])
    return f"{t['id']}: ok, {used} colours, {kb} KB, {mb:.1f} MB decoded"

class Stage:
    """Draws rooms and floors the way the page does, from the finished files' coordinates only."""
    def __init__(s,t,office,tower,props,phase='afternoon'):
        s.f=getattr(t['crew'],'fine',1); s.j=scaled(json.loads((t['dir']/'theme.json').read_text()),s.f); s.crew,s.sheets,s.props=t['crew'],dict(office=office,tower=tower),props; s.phase=phase
        s.W=s.j['workers']; s.css=s.j['css']; s.wall=s.j['office']['wall']; s.floor,s.lift=s.j['tower']['floor'],s.j['tower']['lift']; s.n,(s.cw,s.ch)=s.W['frames'],s.W['cell']; s.people=True
    def prop(s,k): return s.props.crop(*s.j['props'][f'{k}.{s.phase}' if k in('window','skyTile') else k])
    def colour(s,p): return s.j['provider'].get(p,dict(main=s.css['--muted'],dark=s.css['--panel']))
    def cut(s,view,row,i): p,k,n=parts(row); row=row if p=='desk' or n=='mcp' else f'{p}.{k}.{n%s.crew.looks}'; return cell(s.sheets[view if row in s.sheets[view].rows else 'tower'],s.crew,row,i)
    def worker(s,g,view,row,st,x,floor,f=0,left=0):
        """x is the left of the visible box, floor the line the feet stand on. Returns the next free x."""
        b=s.W[row.split('.')[1]]
        if s.people:
            c=s.cut(view,row,STATES.index(st)*s.n+f); g.blit(c.flip() if left else c,x-(s.cw-b['x']-b['w'] if left else b['x']),floor-s.ch)
            if left and 'say.'+st in s.j['props']: q=b['say']; g.blit(s.prop('say.'+st),x+b['x']+b['w']-q['x']-q['w'],floor-s.ch+q['y'])
        return x+b['w']+3
    def stand(s,g,k,x,floor):
        p=s.prop(k)
        if not s.people or k=='front': g.blit(p,x,floor-p.h)
        return x+p.w+4
    def meeting(s,g,view,x,floor,people):
        """People from the middle outwards, then the table in front of them."""
        t=s.prop('table')
        for (dx,left),(row,st) in reversed(list(zip(s.j['meeting']['seats'],people))): p,look=row.split('.'); s.worker(g,view,f'{p}.meet.{look}',st,x+dx,floor,left=left)
        s.people and g.blit(t,x,floor-t.h)
    def desk(s,g,view,st,x,floor): s.worker(g,view,'desk.boss',st,x+4,floor-3); return s.stand(g,'front',x,floor)
    def light(s,g):
        r,gr,b,a=s.j['phases'][s.phase]['light']
        if a:
            seen={}
            for row in g.b: row[:]=[seen.get(c) or seen.setdefault(c,(*(round(v*(1-a)+q*a) for v,q in zip(c[:3],(r,gr,b))),255)) for c in row]
    def office(s,w,rows):
        """rows: [[(provider, share of the width, draw(g,x,w,floor), height)]]. First the furniture, then the light, then the people."""
        g=Img(w,s.wall+4+sum(max(r[3] for r in row)+14 for row in rows),s.css['--bg']); g.tile(s.prop('floorTile'),0,s.wall,w,g.h-s.wall); g.tile(s.prop('wallTile'),0,0,w,s.wall)
        names=s.j['office']['wallProps']; names=names+['window','art','window']; free=w-sum(s.prop(k).w for k in names)
        while free<4*len(names): free+=s.prop(names.pop()).w
        gap=free//(len(names)+1); x=gap
        for k in names: p=s.prop(k); g.blit(p,x,0); x+=p.w+gap
        spots=[]; y=s.wall+3
        for row in rows:
            h=max(r[3] for r in row)+11; x=3; total=sum(r[1] for r in row)
            for i,(p,share,draw,_) in enumerate(row):
                rw=(w-3*(len(row)+1))*share//total if i<len(row)-1 else w-3-x; spots.append((s.colour(p),draw,x,y,rw,h)); c=s.colour(p)
                g.rect(x,y,rw,h,c['main']); g.tile(s.prop('room.'+(p if p in PROVIDERS+['meeting'] else 'break')),x+1,y+9,rw-2,h-10); x+=rw+3
            y+=h+3
        for s.people in(False,True):
            for c,draw,x,y,rw,h in spots: s.people and g.rect(x+1,y+1,rw-2,8,c['dark']); draw(g,x,rw,y+h-3)
            s.people or s.light(g)
        return g
    def tower(s,w,bw,floors):
        """floors, top first: [[(provider, share, draw(g,x,w,floor))]]"""
        tag=7; pitch=s.floor+tag; roof,gr,sky=s.prop('roof'),s.prop('ground'),s.prop('skyTile'); g=Img(w,pitch*len(floors)+roof.h+gr.h+10,s.css['--bg']); base=g.h-gr.h; X=(w-bw)//2
        for k in range(base): g.b[k]=[sky.b[max(0,k-base+sky.h)][i%sky.w] for i in range(w)]
        g.tile(gr,0,base,w,gr.h); y=base-pitch*len(floors); spots=[]
        for i in range(bw):
            for k in range(roof.h):
                if roof.b[k][i%roof.w][3]: g.px(X+i,y-roof.h+k,roof.b[k][i%roof.w])
        g.rect(X,y,bw,pitch*len(floors),s.css['--line'])
        for row in floors:
            x=X+s.lift+2; inner=bw-s.lift-3; total=sum(r[1] for r in row); g.blit(s.prop('lift'),X+1,y+tag)
            for i,(p,share,draw) in enumerate(row):
                rw=inner*share//total if i<len(row)-1 else X+bw-1-x; g.tile(s.prop('level.'+(p if p in PROVIDERS+['meeting'] else 'break')),x,y+tag,rw,s.floor)
                if i: g.rect(x,y,1,pitch,s.css['--line'])
                spots.append((s.colour(p),draw,x,y,rw)); x+=rw
            y+=pitch
        for s.people in(False,True):
            for c,draw,x,y,rw in spots: s.people and g.rect(x,y,rw,tag,c['dark']); draw(g,x+1,rw,y+pitch)
            s.people or s.light(g)
        return g
def side_by_side(*images,gap=6,back='#808080'):
    g=Img(sum(i.w+gap for i in images)-gap,max(i.h for i in images),back); x=0
    for i in images: g.paste(i,x,0); x+=i.w+gap
    return g
def preview(t,*made):
    s=Stage(t,*made); B,H,R=s.W['boss'],s.W['helper'],s.W['rest']; F=s.prop('front').w; k=1 if s.f>1 else 3 if s.cw>40 else 4; a='anthropic'; save=lambda g,name,k: g.save(PREVIEW/f"{t['id']}-{name}.png",k); PREVIEW.mkdir(exist_ok=True)
    def solo(view,p,look,st,left=(),right=()):
        def draw(g,x,w,f):
            l=x+4; b=x+w-4; m=x+(w-B['w'])//2 if view=='office' else x+4
            for q in left: l=s.stand(g,q,l,f)
            for q in right: b-=s.prop(q).w; s.stand(g,q,b,f); b-=4
            s.worker(g,view,f'{p}.boss.{look}',st,m,f)
        return draw
    def team(view,p,look,st,crew):
        def draw(g,x,w,f):
            step=min(H['w']+6,(w-4)//len(crew)); l=x+(w-step*len(crew))//2+(step-H['w'])//2
            if view=='office': s.worker(g,view,f'{p}.boss.{look}',st,x+(w-B['w'])//2,f-H['h']-1)
            else: l=s.worker(g,view,f'{p}.boss.{look}',st,x,f); step=H['w']+3
            for i,(q,n) in enumerate(crew): s.worker(g,view,f'{p}.helper.{n}',q,l+i*step,f,i%2)
        return draw
    def desk(view,st): return lambda g,x,w,f: s.desk(g,view,st,x+(w-F)//2 if view=='office' else x+2,f)
    def lounge(left,rest,right):
        def draw(g,x,w,f):
            l=x+3; b=x+w-3
            for q in left: l=s.stand(g,q,l,f) if l+s.prop(q).w<x+w else l
            for q in rest: l=s.worker(g,'tower',q,'idle',l,f) if l+R['w']<x+w else l
            for q in right:
                if b-s.prop(q).w>=l: b-=s.prop(q).w; s.stand(g,q,b,f); b-=4
        return draw
    one,two,low=B['h'],B['h']+H['h']+1,max(R['h'],B['h']+3); w=3*(H['w']+6)+2*(B['w']+24)
    # Claude only: ten managers, no two alike
    st=['thinking','working','alert','working','done','working','working','error','working']; dress=[(['plant'],[]),([],['plant']),([],[]),(['plant'],[]),([],['plant'])]
    room=lambda v,i: solo(v,a,i,st[i-1],*dress[i%5])
    o=s.office(w,[[(a,5,team('office',a,0,'working',[('working',4),('thinking',7),('done',2)]),two),(a,3,room('office',1),one),(a,3,room('office',2),one)],[(a,1,room('office',i),one) for i in(3,4,5,6)],[(a,2,room('office',i),one) for i in(7,8,9)],
        [('desk',3,desk('office','working'),low),(None,7,lounge(['coffee'],[a+'.rest.5',a+'.rest.8'],['game','plant']),low)]])
    bw=s.lift+B['w']+3*(H['w']+3)+20; full=max(bw,s.lift+3*(B['w']+22)+6)
    lobby=lambda st,rest,right: [('desk',2,desk('tower',st)),(None,3,lounge([],rest,right))]
    high=s.tower(full+60,full,[[(a,1,room('tower',i)) for i in row] for row in((1,2,3),(4,5,6),(7,8,9))]+[[(a,1,team('tower',a,0,'working',[('working',4),('thinking',7),('done',2)]))],lobby('working',[a+'.rest.5'],['coffee','plant','game'])]); save(side_by_side(o,high),'claude',k)
    # every provider
    o=s.office(w,[[(a,3,team('office',a,0,'working',[('thinking',1),('working',5),('done',9)]),two),('openai',2,team('office','openai',4,'question',[('idle',1),('error',7)]),two)],[('google',1,solo('office','google',6,'working'),one),('xai',1,solo('office','xai',4,'thinking'),one),('open',1,solo('office','open',1,'done'),one),('other',1,solo('office','other',3,'error'),one)],[(None,1,lounge(['coffee','game'],[a+'.rest.2','open.rest.6'],['plant']),low)]])
    high=s.tower(bw+60,bw,[[('xai',1,solo('tower','xai',3,'done')),('other',1,solo('tower','other',5,'error'))],[('open',1,team('tower','open',1,'alert',[('working',3),('error',5)]))],[('google',1,team('tower','google',6,'working',[('working',1),('thinking',3),('done',5)]))],[('openai',1,team('tower','openai',4,'thinking',[('working',8),('idle',2),('question',7)]))],lobby('question',['xai.rest.4'],['plant','coffee'])])
    marks=Img(len(BADGE)*15+1,15,s.css['--panel'])
    for i,h in enumerate(BADGE): marks.blit(s.prop('badge.'+h),3+i*15,3)
    o2=Img(o.w,o.h+18,s.css['--panel']); o2.blit(o,0,0); o2.blit(marks,0,o.h+2); save(side_by_side(o2,high),'all',k)
    # the meeting room: a review, a manager with a helper from elsewhere, a full table
    T=s.prop('table').w; side=-s.j['meeting']['seats'][4][0]; low=s.W['meet']['h']
    def meet(view,*people): return lambda g,x,w,f: s.meeting(g,view,x+(w-T)//2,f,people)
    two=[('anthropic.1','working'),('openai.4','thinking')]; four=[('google.6','question'),('open.0','working'),('xai.3','working'),('open.5','done')]; six=[('anthropic.0','working'),('other.4','alert'),('google.2','done'),('openai.8','working'),('open.6','error'),('xai.5','idle')]
    mw=2*(T+2*side+12)+9; o=s.office(mw,[[('meeting',1,meet('office',*two),low),('meeting',1,meet('office',*four),low)],[('meeting',1,meet('office',*six),low),(a,1,solo('office',a,5,'working',['plant'],['shelf']),low)]])
    high=s.tower(T+2*side+s.lift+60,T+2*side+s.lift+16,[[('meeting',1,meet('tower',*q))] for q in(two,four,six)]); save(side_by_side(o,high),'meeting',k)
    # the seven times of day, office above, tower below
    tops,lows=[],[]; pw=2*B['w']+34
    for p in PHASES:
        q=Stage(t,*made,p); old=s; s=q
        tops.append(q.office(pw,[[(a,1,solo('office',a,2,'working',['plant']),one)]])); lows.append(q.tower(pw,pw-34,[[(a,1,solo('tower',a,4,'working'))],[('desk',1,desk('tower','working'))]])); s=old
    x,y=side_by_side(*tops,gap=4),side_by_side(*lows,gap=4); g=Img(x.w,x.h+y.h+4,'#808080'); g.paste(x,0,0); g.paste(y,0,x.h+4); save(g,'phases',{1:1,3:2}.get(k,3))
    # every look, then every state
    views=['office','tower']; lines=[('boss',v) for v in views]+[('helper',v) for v in views]+[('rest','tower'),('meet','tower')]; back=lambda p: s.prop('room.'+(p if p!='desk' else 'break'))
    g=Img((LOOKS+1)*s.cw,len(PROVIDERS)*len(lines)*s.ch); y=0
    for p in PROVIDERS:
        g.tile(back(p),0,y,g.w,len(lines)*s.ch)
        for kind,v in lines:
            for i in [*range(LOOKS),'mcp']: g.blit(s.cut(v,f'{p}.{kind}.{i}',STATES.index('idle' if kind=='rest' else 'working')*s.n),(LOOKS if i=='mcp' else i)*s.cw,y)
            y+=s.ch
    save(g,'crew',2 if s.f==1 else 1); cols=[]
    for v in views:
        rows=[f'{p}.{kind}.{i%LOOKS}' for i,(p,kind) in enumerate((p,kind) for p in PROVIDERS for kind in('boss','helper','meet'))]+['desk.boss']; q=Img(N*s.cw,len(rows)*s.ch)
        for i,row in enumerate(rows):
            q.tile(back(row.split('.')[0]),0,i*s.ch,q.w,s.ch)
            for n in range(N): q.blit(s.cut(v,row,n*s.n),n*s.cw,i*s.ch)
        cols.append(q)
    save(side_by_side(*cols),'states',2 if s.f==1 else 1)
def make(id):
    t=next(t for t in THEMES if t['id']==id)
    with tempfile.TemporaryDirectory(dir=HERE) as tmp:
        t['dir']=pathlib.Path(tmp); made=build(t); preview(t,*made); says=check(t,*made); d=OUT/id; d.mkdir(parents=True,exist_ok=True)
        new=[f.relative_to(t['dir']) for f in sorted(t['dir'].rglob('*')) if f.is_file()]
        for f in new: (d/f).parent.mkdir(exist_ok=True); os.replace(t['dir']/f,d/f)
        for f in list(d.rglob('*')): f.is_file() and f.relative_to(d) not in new and f.unlink()
    return says
FONT=dict(zip('ABCDEFGHIJKLMNOPQRSTUVWXYZ8-',('.xx.x..xxxxxx..xx..x xxx.x..xxxx.x..xxxx. .xxxx...x...x....xxx xxx.x..xx..xx..xxxx. xxxxx...xxx.x...xxxx xxxxx...xxx.x...x... .xxxx...x.xxx..x.xxx x..xx..xxxxxx..xx..x xxx..x...x...x..xxx. ...x...x...xx..x.xx. x..xx.x.xx..x.x.x..x x...x...x...x...xxxx x..xxxxxxxxxx..xx..x x..xxx.xx.xxx..xx..x .xx.x..xx..xx..x.xx. xxx.x..xxxx.x...x... .xx.x..xx..xx.x..x.x xxx.x..xxxx.x.x.x..x .xxxx....xx....xxxx. xxx..x...x...x...x.. x..xx..xx..xx..x.xx. x..xx..xx..x.xx..xx. x..xx..xxxxxxxxxx..x x..xx..x.xx.x..xx..x x..xx..x.xxx...x.xx. xxxx..x..x..x...xxxx .xx.x..x.xx.x..x.xx. ........xxxx........').split()))
def write(g,x,y,text,c,k=1):
    for ch in text.upper():
        for i,q in enumerate(FONT.get(ch,'')):
            if q=='x': g.rect(x+i%4*k,y+i//4*k,k,k,c)
        x+=(5 if ch!=' ' else 3)*k
def review():
    """icons.png: every mark in every state and theme on its own room; below them the ring, the cloud and the prompt as they move."""
    names=dict(anthropic='Claude',openai='OpenAI',google='Gemini',xai='Grok',open='Open',other='Other'); blocks=[]; P,Q,L,K=34,44,46,len(STATES)+1; rest=icons.WAY.index(0)
    strips=[('ring',0,'working',range(0,2*K,2)),('cloud',1,'thinking',(rest,14,15,0,2,4,6,8,9)),('prompt',2,'input',(rest,14,15,0,2,4,6,8,9))]
    for t in THEMES:
        n=t['icon']['n']; c=n+3; a=icons.sheet(t['icon']['style'],n); props=t['props'](); g=Img(L+K*Q,34+9*P+8,'#24262e'); write(g,2,4,t['name'],'#ffffff',2)
        for i,h in enumerate(['mark']+STATES): write(g,L+i*Q+(Q-5*len(h))//2,20,h,'#aeb4c4')
        rows=[(names[p],p,[(STATES.index('done'),rest)]+[(i,0) for i in range(N)]) for p in PROVIDERS]+[(h,PROVIDERS[q],[(STATES.index(st),f%icons.FRAMES) for f in fs]) for h,q,st,fs in strips]
        for r,(h,p,cells) in enumerate(rows):
            y=28+r*P+6*(r>=len(PROVIDERS)); write(g,2,y+P//2-2,h,'#aeb4c4'); g.tile(props['room.'+p],L,y,K*Q,P)
            for i,(s,f) in enumerate(cells): g.blit(a.crop((s*icons.FRAMES+f)*c,PROVIDERS.index(p)*c,c,c),L+i*Q+(Q-c)//2,y+(P-c)//2)
        blocks.append(g)
    w,h=blocks[0].w+10,blocks[0].h+8; g=Img(2*w+10,-(-len(blocks)//2)*h+8,'#24262e')
    for i,b in enumerate(blocks): g.paste(b,10+i%2*w,8+i//2*h)
    g.save(PREVIEW/'icons.png',3)
if __name__=='__main__':
    picked=[t['id'] for t in THEMES if t['id'] in sys.argv[1:] or len(sys.argv)==1]; OUT.mkdir(parents=True,exist_ok=True); icon.save(HERE.parent/'mac'/'icon.png')
    with ProcessPoolExecutor() as pool:
        for line in pool.map(make,picked): print(line,flush=True)
    (OUT/'index.json').write_text(json.dumps([{k:t[k] for k in('id','name')} for t in THEMES],indent=1)+'\n'); review()
