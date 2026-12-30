"""The 48x48 worker: ten different people per provider, their hats, bubbles, and the front and side views.
A theme changes clothes and furniture by subclassing Crew. Look 0 is the approved drawing."""
from types import SimpleNamespace
from px import *
PROVIDERS=['anthropic','openai','google','xai','open','other']
STATES=['working','thinking','question','input','alert','done','idle','error']; KINDS=['boss','helper','rest','meet']
PHASES=['dawn','morning','afternoon','dusk','evening','night','latenight']
LOOKS=10; CREAM='#fbf7ea'
def kin(st): return 'asks' if st in('question','input','alert') else st # all three wait for the user, so screens and bubbles share a colour
# Letters: o outline, h hair, s skin, S skin shadow, e eye, w collar, t tie, c shirt, C shirt shadow, p trousers, b shoes
BF=["....oooooooo....","...ohhhhhhhho...","..ohhhhhhhhhho..","..ohhhhhhhhhho..","..ohhsshhsshho..","..ohssssssssho..",
"..ossessssesso..","..ossessssesso..","..osSssssssSso..","...osssSSssso...","....oSSSSSSo....","...occwttwcco...","..occcwttwccco..",
".occcccttccccco.",".ocCcccttcccCco.",".ocCcccttcccCco.",".osCccccccccCso.","..ooCCCCCCCCoo.."]
SF=["...oooooo...","..ohhhhhho..",".ohhhhhhhho.",".ohsshhssho.",".osssssssso.",".osesssseso.",".osesssseso.","..osssssso..",
"...oSSSSo...","..occcccco..",".occcccccco.",".ocCccccCco.",".osCccccCso."]
BS=["..ooooooo.....",".ohhhhhhho....","ohhhhhhhhho...","ohhhhhsssso...","ohhhsssesso...","ohhhsssessso..","ohhssssssso...",".ohssssSso....","..ooSSSoo.....",
"...occcco.....","..occcccco....","..occCcccoooo.","..occCCCCcsso.","..occccccoooo.","..occcccco....","..opppppppo...","..oppppppppo..","..oooooopppo..",".......opppo..",".......opppo..",".......obbbbo.",".......ooooo.."]
SS=["..oooooo...",".ohhhhhho..","ohhhhhhhho.","ohhhsssso..","ohhssseso..","ohhssseso..",".ohsssso...","..oSSSo....",
"..occcco...","..occccooo.","..occCCsso.","..occccooo.","..opppppo..","..oppppppo.","...ooooppo.","......obbo."]
# The open models' hood, drawn over the head. h hood, H hood lining, a dot lets the face show
HOOD={'boss-front':(-4,-4,["........oooo........",".......ohhhho.......","......ohhhhhho......","....oohhhhhhhhoo....","...ohhhhhhhhhhhho...","..ohhhhhhhhhhhhhho..","..ohhhhHHHHHHhhhho..","..ohhhHHHHHHHHhhho..",
 "..ohhHH......HHhho..","..ohhH........Hhho..","..ohhH........Hhho..","..ohhH........Hhho..","..ohhHH......HHhho..","...ohhHHHHHHHHhho...","....oohhhhhhhhoo...."]),
'helper-front':(-2,-3,[".....oooo.....","....ohhhho....","...ohhhhhho...","..ohhhhhhhho..",".ohhhHHHHhhho.",".ohhHHHHHHhho.",".ohH......Hho.",".ohH......Hho.",".ohH......Hho.",".ohhH....Hhho.","..ohhHHHHhho..","...oohhhhoo..."]),
'boss-side':(-2,-3,["ooo...........","ohhoooooo.....",".ohhhhhhhoo...",".ohhhhhhhhho..",".ohhhhhhhhhho.",".ohhhhhhHHHHo.",".ohhhhhH......",".ohhhhH.......",".ohhhhH.......",".ohhhhH.......",".ohhhhhH......","..ohhhhhHoo...","...ooooooo...."]),
'helper-side':(-2,-2,["ooo.........","ohhoooo.....",".ohhhhhoo...",".ohhhhhhho..",".ohhhhHHHHo.",".ohhhH......",".ohhH.......",".ohhH.......",".ohhhH......","..ohhhHo...."])}
BOW=["oo...oo","orororo","orrorro","orororo","oo...oo"]
MARK={'question':(3,2,[".rrr.","rr.rr","...rr","..rr.",".....","..rr."]),'input':(2,2,["rr......",".rr.....","..rr....",".rr.....","rr..rrrr"]),'alert':(5,2,["rr","rr","rr","..","rr"]),'error':(4,3,["r..r",".rr.",".rr.","r..r"]),'done':(3,3,[".....g","....g.","g..g..",".gg..."]),'idle':(4,3,["zzzz","..z.",".z..","zzzz"])}
# A thought: the same cloud as the icon, with a puff that leads to the head
CLOUD=["....oooo.....","...offffooo..","..offffffffo.",".ooffffffffo.","offfffffffffo","offfffffffffo","offfffffffffo","offfffffffffo",".ooooooooooo.","..oo.........",".offo........","..oo........."]
# One sign per harness, our own shapes: pen, code brackets, lift-off, bolt, plug, gear. Copilot has the face with goggles people know it by
BADGE={'claude':[".......x.","......xxx",".....xxx.","....xxx..","...xxx...","..xxx....",".x.x.....",".xx......","x........"],
'codex':[".........","..x...x..",".xx...xx.","xx.....xx","x.......x","xx.....xx",".xx...xx.","..x...x..","........."],
'antigravity':["....x....","...xxx...","..xxxxx..",".xxxxxxx.","...xxx...","...xxx...",".........","xxxxxxxxx","........."],
'grok':["....xxxx.","...xxxx..","..xxxx...",".xxxxxxx.","....xxx..","...xxx...","...xx....","..xx.....","..x......"],
'opencode':["..x...x..","..x...x..","xxxxxxxxx","xxxxxxxxx",".xxxxxxx.","..xxxxx..","....x....","....x....","....xxx.."],
'copilot':["..xx.xx..",".x..x..x.",".x..x..x.","xxxx.xxxx","x.......x","x..x.x..x","x..x.x..x","xx.....xx","..xxxxx.."],
'other':["...x.x...",".xxxxxxx.",".xxxxxxx.","xxx...xxx",".xx...xx.","xxx...xxx",".xxxxxxx.",".xxxxxxx.","...x.x..."]}
# Each maker's mark at the size of a badge: whose model it is
TINYMARK={'anthropic':["....x....",".x..x..x.","..x.x.x..","...xxx...","xxxxxxxxx","...xxx...","..x.x.x..",".x..x..x.","....x...."],
'openai':["...xxx...",".xxx.xxx.","xx.x.x.xx","x..x.x..x","xxx...xxx","x..x.x..x","xx.x.x.xx",".xxx.xxx.","...xxx..."],
'google':["....x....","....x....","...xxx...","..xxxxx..","xxxxxxxxx","..xxxxx..","...xxx...","....x....","....x...."],
'xai':["........x","..xxxx.x.",".x....x..",".x...x.x.",".x..x..x.",".x.x...x.","..x....x.",".x.xxxx..","x........"],
'open':["....x....","..xx.xx..","xx.....xx","x.xx.xx.x","x...x...x","x...x...x","xx..x..xx","..xx.xx..","....x...."],
'other':["..xxx....","..xxx....","xxxxxxx..","xxxxxxxx.","xxxxxxxxx","xxxxxxxx.","xxxxxxx..","xxx.xxx..","xx...xx.."]}
def badges(ink):
    d={}
    for kind,signs in(('badge.',BADGE),('mark.',TINYMARK)):
        for k,rows in signs.items(): d[kind+k]=Img(9,9); d[kind+k].spr(0,0,rows,{'x':ink})
    return d
SKIN=['#f8d8ba','#f2c39b','#dfa97e','#c98a5e','#a86a48','#8a5942']
# The nine people besides look 0: skin, hair colour, hair cut, extra, clothes, build (-1 slim, 1 broad), height, trousers
PEOPLE=[(5,'#2a2230','curly','glasses','stripe',0,0,0),(0,'#b8602c','long','blush','cardigan',-1,0,1),(4,'#3a2a2a','bun','earring','plain',0,-1,2),
(2,'#d9b25c','bob','','bow',0,0,0),(5,'#2a2230','short','beard','vest',1,1,3),(1,'#7a4a2c','pony','blush','dungarees',-1,-1,1),
(3,'#4a3026','bald','beard','stripe',1,0,2),(1,'#a3a2ad','swept','glasses','suit',0,1,3),(4,'#3a2a2a','braids','earring','scarf',-1,0,0)]
FIRST={'anthropic':0,'openai':2,'google':5,'xai':7,'open':3,'other':6} # who comes first, so providers do not repeat each other
# How each look wears its provider's sign
SIGN={'anthropic':['beret','band','tilt','bow','beret','beanie','bandana','tilt','beret','band'],'openai':['plain','mic','big','plain','twin','mic','big','twin','plain','mic'],
'google':['plain','aerial','stripe','lamp','plain','stripe','aerial','lamp','stripe','plain'],'xai':['plain','goggles','slim','plain','goggles','slim','plain','slim','goggles','plain'],
'open':['point','bear','trim','cat','stripe','point','bear','trim','cat','stripe'],'other':['plain','lamp','stripe','muffs','plain','lamp','muffs','stripe','lamp','plain'],'desk':['bun']}
SILVER=['#d9d4e6','#f3f1f8','#b7b3c8','#c9d6e6']; LEAN={'anthropic':'#f0c040','openai':'#3a9ad0','google':'#58d8e8','xai':'#e070c8','open':'#4a7a80','other':'#7fae90','desk':'#ffffff'}
class Crew:
    cell=(48,48); frames=4; looks=LOOKS; O='#1b1626'; BOOTS='#241d2e'; PANTS=['#3b4460','#54483f','#2f5058','#5a5a68']
    BUBBLE=dict(fill=CREAM,asks='#ffd23f',r='#c22b2b',g='#1f7a4d'); Z=CREAM; SMOKE=('#8a879c','#5b5870')
    P={ # shirt, shirt shadow, hair, skin of look 0
     'anthropic':('#e07a3f','#b0532a','#5a3524','#f2c39b'),'openai':('#46c49a','#2a8a72','#2b2433','#c98a5e'),
     'google':('#5a8cf0','#365fc0','#8a5a34','#f2c39b'),'xai':('#8d63d6','#5f3fa3','#d9d4e6','#f2c39b'),
     'open':('#4a5a70','#34414f','#4a2b2b','#a86a48'),'other':('#8b93a3','#626a7a','#6b3f26','#c98a5e'),
     'desk':('#3fb9cc','#26808f','#a5603a','#f2c39b')}
    BACK='#2c2b40'; LIVELY=True # False: sleepers at a desk keep still and only an alert hops, which makes the sheets a tenth smaller
    FLOATS=True # Gemini's people hang just above their chairs
    BERET=('#a63d2f','#cf5a45'); SIGNAL={'open':'#7d95b8'}; SAYS=('question','input','alert','thinking','done','error') # the hoodie is too dark for lights and signs
    def __init__(s): s.known={}
    # Where the sign with the model's level may hang (x, y, w, h in the cell): a desk front, under a table top, the sofa's front, the table
    PLATE=dict(boss=(5,38,38,9),bossTower=(18,39,28,9),helper=(10,38,28,9),helperTower=(17,40,27,8),rest=(5,39,38,9),meet=(0,39,19,9))
    def lamp(s,p): return s.SIGNAL.get(p,s.P[p][0])
    def look(s,p,i):
        """Who wears look i of a provider: 0 is the approved worker, the rest come from PEOPLE."""
        if (p,i) in s.known: return s.known[p,i]
        if i=='mcp': # at work on somebody else's machines: the clothes of the trade, under the provider's own sign
            L=SimpleNamespace(**vars(s.look(p,0))); L.mcp=True; L.sign={'openai':'mic','google':'lamp','xai':'slim','open':'point','other':'lamp'}.get(p,L.sign); s.known[p,i]=L; return L
        c,d,h,k=s.P[p]; L=SimpleNamespace(who=p,c=c,d=d,hair=h,skin=k,cut='short',extra='',top='hoodie' if p=='open' else 'suit',build=0,tall=0,pants=s.PANTS[0],sign=SIGN[p][i],mcp=False)
        if i:
            k,h,L.cut,L.extra,top,L.build,L.tall,trousers=PEOPLE[(i-1+FIRST[p])%9]; L.skin=SKIN[k]; L.pants=s.PANTS[trousers]
            L.hair=SILVER[i%4] if p=='xai' else h
            L.top={'open':'hoodie'}.get(p,top)
            # hair has to fit in a helmet or under a hood, and silver hair is the sign itself
            L.cut={'google':{'long':'bob','pony':'swept','braids':'bob','bun':'short','curly':'short'},'open':{'curly':'short','pony':'long','bun':'braids'},'xai':{'bald':'short'}}.get(p,{}).get(L.cut,L.cut)
            if i%4==1: L.c,L.d=mix(c,'#ffffff',.3 if p!='open' else .16),mix(d,'#ffffff',.14)
            if i%4==2: L.c,L.d=mix(c,d,.75),mix(d,s.O,.3)
            if i%4==3: L.c,L.d=mix(c,LEAN[p],.42),mix(d,LEAN[p],.3)
        L.S=mix(L.skin,'#7a3b2a',.35); L.shut=mix(L.skin,'#7a3b2a' if not i else '#5a2a22',.55); L.light=mix(L.c,'#ffffff',.6); L.scarf={'anthropic':'#a63d2f'}.get(p,mix(L.d,s.O,.2)); L.tie=s.tie(p)
        s.known[p,i]=L; return L
    def tie(s,p): return '#2c4a6e' if p=='anthropic' else '#d8433b'
    # ---- people
    def cloth(s,L,ch,i,j,mid,side):
        """Colour of one shirt pixel. i from the left, j from the shoulders, mid is the middle column (or the front in side view)."""
        c,d=L.c,L.d; plain={'c':c,'C':d,'w':c,'t':c}[ch]; t=L.top; arm=(j in(2,3) and i>mid-3) if side else abs(i-mid)>4; front=i>=mid if side else abs(i-mid)<=1
        if t=='suit': return {'c':c,'C':d,'w':CREAM,'t':L.tie}[ch]
        if t=='hoodie': return {'c':c,'C':d,'w':c,'t':d}[ch]
        if t=='stripe': return L.light if j%2 and ch!='C' else plain
        if t=='cardigan': return CREAM if front and not arm else plain
        if t=='bow': return (d if j<1 else CREAM) if front and not arm else plain
        if t=='vest': return ('#d8d2c4' if ch=='C' else CREAM) if arm else (L.tie if ch=='t' and not side else d)
        if t=='dungarees': return plain if (j>1 and not arm) or (i==mid-1 if side else abs(i-mid)==2) else ('#d8d2c4' if ch=='C' else CREAM)
        if t=='scarf': return L.scarf if j<2 and not arm else plain
        return L.skin if ch in'wt' and j<1 else plain # plain, open collar
    def body(s,L,rows,head,torso,mid,side):
        """Applies build and height, returns the rows and where they start relative to the usual corner."""
        rows=list(rows); dx=0
        if L.build:
            for j in range(head,head+torso):
                r=rows[j]
                if side: r=r[:4]+r[4]+r[4:] if L.build>0 else r[:4]+r[5:]
                else: r=r[:mid]+r[mid-1:mid+1]+r[mid:] if L.build>0 else r[:mid-2]+r[mid-1:mid+1]+r[mid+2:]
                rows[j]=r
            dx=-L.build
        if L.tall>0: rows.insert(head+1,rows[head+1])
        if L.tall<0: del rows[head+1]
        return rows,dx,-L.tall
    def person(s,g,L,rows,cx,cy,side,big,shut,kind):
        """Draws head, clothes, hair and sign. Returns the top row of the head."""
        head,torso=((9,6) if big else (8,4)) if side else ((11,7) if big else (9,4)); mid=(8 if big else 7) if side else (8 if big else 6)
        body,dx,dy=s.body(L,rows,head,torso,mid,side); y=cy+dy; x=cx if side else cx+(2 if big else 1); w=(11 if big else 9) if side else (12 if big else 10)
        s.hair(g,L,x,y,w,side,big,0); m={'o':s.O,'h':L.hair,'s':L.skin,'S':L.S,'e':L.shut if shut else s.O,'p':L.pants,'b':s.BOOTS}; n=torso+L.tall
        for j,r in enumerate(body):
            in_torso=head<=j<head+n; k=j-head-(L.tall>0 and j>head+1)+(L.tall<0 and j>head)
            for i,ch in enumerate(r):
                if ch=='.': continue
                X=cx+i+(dx if in_torso else 0)
                g.px(X,y+j,m[ch] if ch in m else s.cloth(L,ch,X-cx if side else i-(L.build>0 and i>=mid),k,mid if side else mid-.5,side))
        s.outfit(g,L,cx,y,kind); s.hair(g,L,x,y,w,side,big,1); s.face(g,L,x,y,w,side,big); s.dress(g,L,cx,x,y,w,side,big) if L.mcp else s.hat(g,L,x,y,w,side,big); return y
    def hair(s,g,L,x,y,w,side,big,layer):
        """Hair beyond the short cut: layer 0 goes behind the body, layer 1 over it."""
        h,O,cut=L.hair,s.O,L.cut; dark=mix(h,O,.3); C=(8 if big else 7) if side else (10 if big else 8); r=x+w; m=x+w//2
        if cut in('short','bald','swept') and not layer: return
        if cut=='bald' and L.who!='open': g.dye(x,y,w,C-1,h,L.skin); g.px(m,y+1,mix(L.skin,'#ffffff',.5)); return
        if not side:
            if cut=='long':
                if not layer: g.box(x-2,y+2,w+4,C+5,O,h,2)
                else: g.rect(x,y+4,2,C-2,h); g.rect(r-2,y+4,2,C-2,h); g.rect(x-1,y+C,1,4,dark); g.rect(r,y+C,1,4,dark)
            if cut=='bob':
                if not layer: g.box(x-1,y+1,w+2,C+1,O,h,1)
                else: g.rect(x,y+4,2,C-4,h); g.rect(r-2,y+4,2,C-4,h); g.rect(x+2,y+4,w-6,1,h)
            if cut=='curly' and not layer:
                k=3 if big else 2; spots=((x,y+2),(r-1,y+2),(x-1,y+6),(r,y+6),(x+3,y-1),(r-4,y-1),(m,y-2))
                for a,b in spots: g.disc(a,b,k+1,O)
                for a,b in spots: g.disc(a,b,k,h)
            if cut=='curly' and layer: g.dye(x,y+2,2,5,O,h); g.dye(r-2,y+2,2,5,O,h); [g.px(a,b,dark) for a,b in((x+3,y+1),(r-4,y+2),(x-1,y+5),(r,y+4))]
            if cut=='bun' and not layer: g.box(m-4,y-5,8,7,O,h,2); g.px(m-2,y-3,mix(h,'#ffffff',.3))
            if cut=='pony' and not layer: g.box(r-2,y+3,6,10 if big else 8,O,h,2); g.rect(r+1,y+5,1,5,dark)
            if cut=='swept' and layer: g.rect(x+1,y+4,w-5,1,h); g.rect(x+1,y+5,3,1,h)
            if cut=='braids' and layer:
                for a in(x-1,r-3): g.rect(a,y+C-3,4,10 if big else 7,O); g.rect(a+1,y+C-3,2,9 if big else 6,h); [g.rect(a+1,y+C-1+i*3,2,1,dark) for i in range(2)]; g.rect(a+1,y+C+(5 if big else 2),2,1,L.scarf)
        else:
            if cut=='long' and layer: g.box(x-1,y+3,5,C+5,O,h,1); g.rect(x+1,y+3,3,3,h); g.rect(x+1,y+C,1,5,dark)
            if cut=='bob' and layer: g.box(x-1,y+3,5,C,O,h,1); g.rect(x+1,y+3,3,3,h); g.rect(x+4,y+3,2,1,h)
            if cut=='curly' and not layer:
                k=3 if big else 2; spots=((x+1,y+1),(x,y+5),(x+5,y-1),(r-4,y))
                for a,b in spots: g.disc(a,b,k+1,O)
                for a,b in spots: g.disc(a,b,k,h)
            if cut=='curly' and layer: g.dye(x,y+1,2,6,O,h); [g.px(a,b,dark) for a,b in((x+2,y+1),(x,y+4),(x+5,y+1))]
            if cut=='bun' and not layer: g.box(x-3,y-2,7,6,O,h,2); g.px(x-1,y,mix(h,'#ffffff',.3))
            if cut=='pony' and not layer: g.box(x-3,y+2,5,10 if big else 8,O,h,1); g.rect(x-1,y+5,1,5,dark)
            if cut=='swept' and layer: g.dye(x+5,y+3,4,1,L.skin,h); g.px(r-1,y+2,h)
            if cut=='braids' and layer: a=x+1; g.rect(a,y+C-2,4,10 if big else 7,O); g.rect(a+1,y+C-2,2,9 if big else 6,h); [g.rect(a+1,y+C+i*3,2,1,dark) for i in range(2)]; g.rect(a+1,y+C+(6 if big else 3),2,1,L.scarf)
    def face(s,g,L,x,y,w,side,big):
        e=L.extra; r=x+w; ey=y+(4 if side else 6 if big else 5); eyes=[x+(7 if big else 6)] if side else [x+3,r-4] if big else [x+2,r-3]
        if e=='glasses':
            k='#4a4560' if L.skin!=SKIN[5] else '#d8c890'
            for a in eyes: [g.px(a+i,ey+j,k) for i,j in((-1,0),(-1,1),(1,0),(1,1),(0,-1),(0,2))]
            if side: g.rect(eyes[0]-3,ey,2,1,k)
            else: g.rect(eyes[0]+2,ey,eyes[1]-eyes[0]-3,1,k)
        if e=='beard':
            k=mix(L.hair,L.skin,.12)
            if side: g.dye(x+3,y+6,w,3,L.skin,k); g.dye(x+2,y+6,w,3,L.S,k); g.px(x+(8 if big else 6),y+6,L.S)
            else: b=y+(8 if big else 6); g.dye(x,b+1,w,2,L.skin,k); g.dye(x,b,w,3,L.S,k); g.dye(x,b,2,2,L.skin,k); g.dye(r-2,b,2,2,L.skin,k); g.rect(x+w//2-1,b+1,2,1,L.S)
        if e=='blush':
            k=mix(L.skin,'#e0604c',.45)
            if side: g.px(eyes[0]-1,ey+2,k)
            else: g.px(eyes[0]-1,ey+2,k); g.px(eyes[1]+1,ey+2,k)
        if e=='earring' and side: g.px(x+3,y+(7 if big else 6),'#ffd23f')
        if e=='earring' and not side: g.px(x,y+(9 if big else 7),'#ffd23f'); g.px(r-1,y+(9 if big else 7),'#ffd23f')
    # ---- who works through an MCP server: a builder with a hard hat, a vest and a box of tools
    VEST,HARD,TOOLS=('#d4f04a','#ffffff'),(CREAM,'#e07a3f'),('#d8433b','#f08a6a','#ffd23f')
    def dress(s,g,L,cx,x,y,w,side,big):
        s.work(g,L,cx,y,side,big); p=L.who; hard=s.BERET if p=='anthropic' else (s.HARD[0],L.c)
        if p in('xai','open','other'): s.hat(g,L,x,y,w,side,big)
        if p!='other': s.helmet(g,x,y+(2 if p=='google' else 0),w,side,big,*hard)
        if p in('openai','google'): s.hat(g,L,x,y,w,side,big)
    def work(s,g,L,cx,y,side,big):
        v,band=s.VEST
        for a,b,c,d in(([(3,10,3,5),(6,10,2,1),(6,14,2,1)] if big else [(2,9,3,3)]) if side else [(3,11,4,7),(9,11,4,7)] if big else [(3,9,2,4),(7,9,2,4)]): g.rect(cx+a,y+b,c,d,v)
        for a,b,c in(([(3,13,5)] if big else [(2,10,3)]) if side else [(3,15,4),(9,15,4)] if big else [(3,11,2),(7,11,2)]): g.rect(cx+a,y+b,c,1,band)
    def helmet(s,g,x,y,w,side,big,c,ridge):
        O=s.O; g.rect(x+3,y-4,w-6,1,O); g.rect(x+1,y-3,w-2,1,O); g.rect(x,y-2,w,3,O); g.rect(x+3,y-3,w-6,1,c); g.rect(x+1,y-2,w-2,3,c); g.rect(x+w//2-1,y-4,2,5,ridge); g.rect(x-1,y+1,w+2+side,1,c); g.px(x-2,y+1,O); g.px(x+w+1+side,y+1,O); g.rect(x-1,y+2,w+2+side,1,O)
    def kit(s,g,x,y):
        O=s.O; c,l,k=s.TOOLS; g.rect(x+3,y-2,5,1,O); g.px(x+3,y-1,O); g.px(x+7,y-1,O); g.box(x,y,11,7,O,c); g.rect(x+1,y+1,9,1,l); g.rect(x+1,y+3,9,1,O); g.rect(x+4,y+3,3,2,k)
    # ---- the provider's sign on the head
    def hat(s,g,L,x,y,w,side,big): getattr(s,'hat_'+L.who)(g,L,L.sign,x,y,w,side,big)
    def hat_anthropic(s,g,L,v,x,y,w,side,big):
        O=s.O; R,H=s.BERET; r=x+w
        if v in('beret','tilt'):
            t=Img(w+4,8); a,b=2,4; flip=v=='tilt' # a tilted one flops the other way and has a pin
            t.rect(a+1,b-2,w-3,1,O); t.rect(a,b-1,w-1,3,R); t.rect(a-1,b,1,2,O); t.rect(a+w-1,b,1,2,O); t.rect(a+1,b-1,w-5,1,H); t.rect(a,b+2,w-1,1,O); t.px(a+w//2-1,b-3,O)
            if v=='tilt': t.rect(a,b+1,3,1,O); t.px(a+w-4,b+1,'#ffd23f')
            g.blit(t.flip() if flip and not side else t,x-2-(flip and not side),y-4)
            if flip and side: g.rect(x-2,y,2,3,R); g.rect(x-3,y,1,3,O); g.rect(x-2,y+3,2,1,O); g.rect(x-2,y-1,2,1,O)
        if v=='band':
            g.dye(x,y+2,w,2,L.hair,R); g.dye(x,y+2,w,1,R,H)
            if side: g.box(x-2,y+2,4,4,O,R); g.rect(x-3,y+5,2,3,R); g.px(x-1,y+3,H)
            else: g.rect(x+1,y+3,w-2,1,R); g.box(r-2,y+1,4,4,O,R); g.rect(r,y+5,2,3,R); g.px(r-1,y+2,H)
        if v=='bow': g.rect(x+1,y+2,w-2,1,R) if not side else g.dye(x,y+2,w,1,L.hair,R); g.spr(x+(0 if side else w-6),y-3,BOW,{'o':O,'r':H})
        if v=='beanie':
            g.rect(x+3,y-4,w-6,1,O); g.rect(x+2,y-3,w-4,1,R); g.px(x+2,y-3,O); g.px(r-3,y-3,O); g.rect(x+1,y-2,w-2,4,R); g.rect(x,y-2,1,3,O); g.rect(r-1,y-2,1,3,O); g.rect(x,y+1,w,2,H); g.rect(x-1,y+1,1,2,O); g.rect(r,y+1,1,2,O); g.rect(x,y+3,w,1,O)
            for i in range(x+2,r-1,3): g.px(i,y+2,R); g.px(i,y-1,H)
        if v=='bandana':
            g.dye(x,y,w,4,L.hair,R)
            for i,j in((3,1),(7,1),(1,2),(5,2),(9,2)): g.dye(x+i,y+j,1,1,R,CREAM)
            if side: g.box(x-2,y+2,3,3,O,R); g.rect(x-3,y+5,2,3,R)
            else: g.box(r-1,y+2,3,3,O,R); g.rect(r+1,y+5,1,3,R)
    def hat_openai(s,g,L,v,x,y,w,side,big):
        O,W=s.O,'#f4f1e6'; up=2 if L.cut=='curly' else 0
        g.rect(x+2,y-1-up,w-4,1,O); g.rect(x+1,y-up,w-2,1,W)
        if v=='twin': g.rect(x+2,y+1-up,w-4,1,L.c)
        if up: g.rect(x,y+1-up,1,4,W); side or g.rect(x+w-1,y+1-up,1,4,W)
        for cx in ([x+w//2-3] if side else [x-1,x+w-2]):
            if v=='big': g.box(cx-side,y+3,3+side,7,O,W); g.rect(cx+1,y+5,1,3,L.c)
            else: g.box(cx,y+4,3,5,O,W)
        if v=='mic': cx=x+w//2-3 if side else x-1; g.rect(cx+1,y+8,1,2,O); g.rect(cx+2,y+(8 if side and not big else 9),4 if side else 3,1,O); g.px(cx+(6 if side else 4),y+(8 if side and not big else 9),W)
    def hat_google(s,g,L,v,x,y,w,side,big):
        h=w-1; R='#dcecff'
        g.rect(x+1,y-2,w-2,1,R); g.rect(x+1,y+h-1,w-2,1,R); g.rect(x-2,y+1,1,h-4,R); g.rect(x+w+1,y+1,1,h-4,R)
        for cx,cy in((x-1,y),(x,y-1),(x+w,y),(x+w-1,y-1),(x-1,y+h-3),(x,y+h-2),(x+w,y+h-3),(x+w-1,y+h-2)): g.px(cx,cy,R)
        g.rect(x-1,y+1,w+2,h-4,'#9cc4ff38'); g.rect(x+1,y+1,1,3,'#ffffff'); g.px(x+2,y,'#ffffff')
        if v=='aerial': a=x+w//2+1; g.rect(a,y-5,1,3,R); g.box(a-1,y-7,3,3,s.O,'#ffd23f')
        if v=='lamp': a=x-3 if not side else x-2; g.box(a,y+2,3,4,s.O,'#ffd23f'); side or g.box(x+w,y+2,3,4,s.O,'#ffd23f')
        if v=='stripe': g.rect(x+w//2-2,y-3,4,2,L.c); g.rect(x+w//2-2,y-4,4,1,s.O)
    def hat_xai(s,g,L,v,x,y,w,side,big):
        O,G,h=s.O,'#c9b2ff',L.hair; ey=y+(5 if big else 4)
        if v=='plain':
            for i in range(0,w-2,3): g.px(x+1+i,y-1,O); g.px(x+2+i,y-1,h); g.px(x+2+i,y-2,O)
        else: g.rect(x+3,y-1,w-6,1,O); g.rect(x+3,y,w-6,1,h)
        if v=='goggles':
            if side: g.rect(x+1,ey,w-3,1,O); g.box(x+w-6,ey-2,5,5,O,'#6f4fc0'); g.px(x+w-4,ey-1,G)
            else:
                g.rect(x,ey,w,1,O)
                for a in(x+1,x+w-5): g.box(a,ey-1,4,4,O,'#6f4fc0'); g.px(a+1,ey,G)
        elif v=='slim':
            if side: g.rect(x+2,ey-1,w-2,1,O); g.rect(x+w//2,ey,w//2,1,G); g.rect(x+w//2,ey+1,w//2,1,O)
            else: g.rect(x,ey,w,1,O); g.rect(x+1,ey+1,w-2,1,G); g.rect(x,ey+2,w,1,O)
        elif side: g.rect(x+w//2-1,ey-1,w//2+2,3,O); g.rect(x+w-3,ey-1,2,1,G)
        else: g.rect(x,ey,w,3,O); g.rect(x+2,ey,2,1,G); g.rect(x+w-4,ey,2,1,G)
    def hat_open(s,g,L,v,x,y,w,side,big):
        O=s.O; dx,dy,rows=HOOD[('boss' if big else 'helper')+('-side' if side else '-front')]; lining=L.d if v!='trim' else CREAM
        ears={'bear':["ooo","oho","ooo"],'cat':[".o..","oho.","ohho"]}.get(v)
        if ears:
            for a in([x+2] if side else [x-1,x+w-(2 if v=='bear' else 3)]): g.spr(a,y-(4 if big and not side else 3),ears if a<x+3 else [r[::-1] for r in ears],{'o':O,'h':L.c})
            if side: rows=['','...oooooo.....' if big else '..ooooo.....',*rows[2:]] # ears instead of the point
        g.spr(x+dx,y+dy,rows,{'o':O,'h':L.c,'H':lining})
        if v=='stripe': g.dye(x+(1 if side else w//2-1),y-3,2 if not side else 2,5,L.c,CREAM)
        if L.cut in('long','braids','bob'):
            n=7 if big else 4
            for a in([x+3] if side else [x+1,x+w-3]): g.rect(a-1,y+w-(2 if side else 1),1,n,O); g.rect(a+2,y+w-(2 if side else 1),1,n,O); g.rect(a,y+w-(2 if side else 1),2,n,L.hair); g.rect(a,y+w+n-(2 if side else 1),2,1,O)
        elif big and not side: g.rect(x+3,y+12,1,3,CREAM); g.rect(x+8,y+12,1,4,CREAM)
    def hat_other(s,g,L,v,x,y,w,side,big):
        O=s.O; g.rect(x+2,y-2,w-4,1,O); g.rect(x+1,y-1,w-2,3,'#f2c53d'); g.rect(x+w//2-1,y-2,2,4,'#fbe48a'); g.rect(x-1,y+2,w+2,1,'#b98a1c')
        if v=='lamp': a=x+w-3 if side else x+w//2-2; g.box(a,y-2,4,4,O,'#ffffff'); g.px(a+1,y-1,'#9fe8ff')
        if v=='stripe': g.rect(x+1,y,w-2,1,'#d8433b')
        if v=='muffs':
            for a in([x+w//2-3] if side else [x-2,x+w-1]): g.box(a,y+3,3,5,O,'#d8433b')
    def hat_desk(s,g,L,v,x,y,w,side,big):
        O,h=s.O,L.hair
        if side: g.box(x-2,y-4,8,7,O,h,2); g.rect(x-1,y-2,6,2,h); g.rect(x,y-2,2,1,mix(h,'#ffffff',.35)); g.rect(x+2,y+1,4,1,L.c)
        else: g.box(x+2,y-5,8,6,O,h,2); g.rect(x+3,y-3,6,2,h); g.rect(x+4,y-3,2,1,mix(h,'#ffffff',.35)); g.rect(x+3,y,6,1,L.c); g.rect(x+1,y+2,3,1,mix(h,'#ffffff',.35))
    # ---- bubbles
    def bubble(s,g,x,y,st,f,left=False):
        O=s.O; asks=kin(st)=='asks'; fill=s.BUBBLE['asks' if asks else 'fill']
        if asks and (s.LIVELY or st=='alert'): y+=[0,-1,0,0][f]
        if st=='thinking':
            g.spr(x,y,CLOUD,{'o':O,'f':fill}); [g.rect(x+2+i*3,y+5,2,2,O) for i in range((3,1,2,3)[f])]; return
        g.rect(x+1,y,11,1,O); g.rect(x+1,y+9,11,1,O); g.rect(x,y+1,1,8,O); g.rect(x+12,y+1,1,8,O); g.rect(x+1,y+1,11,8,fill)
        t=x+8 if left else x; g.rect(t+2-left,y+9,2,1,fill); g.px(t+1,y+10,O); g.px(t+2,y+10,fill); g.px(t+3,y+10,O); g.px(t+2,y+11,O)
        dx,dy,rows=MARK[st]; g.spr(x+dx,y+dy,rows,{'r':O if asks else s.BUBBLE['r'],'g':s.BUBBLE['g'],'z':O})
    def zz(s,g,x,y,f):
        f=(3,1,2,2)[f]
        for i,(dx,dy) in enumerate([(0,6),(4,1)]):
            if f>i: X,Y=x+dx,y+dy-(f>2); g.spr(X,Y,["zzzz","..z.",".z..","zzzz"],{'z':s.Z})
    def smoke(s,g,x,y,f):
        for i,(dx,dy,r) in enumerate([(0,0,2),(2,-4,3),(-1,-8,3)]):
            if (i+f)%4!=3: g.rect(x+dx+(f%2),y+dy-f%2,r,r,s.SMOKE[i%2])
    # ---- furniture and clothes: the parts a theme replaces
    WOOD,WD,WL='#a8683f','#7a4529','#c98a55'
    def outfit(s,g,L,cx,cy,kind): pass
    def screen(s,g,x,y,w,h,st,f,acc):
        g.rect(x,y,w,h,{'error':'#5a1620','asks':'#4a3a08','idle':'#15131f'}.get(kin(st),'#12263a'))
        if st=='idle': g.px(x+1+f*2,y+h//2,'#54506a'); return
        c={'error':'#ff7a6b','asks':'#ffd23f'}.get(kin(st),acc); N=[5,8,3,7,6,9,4]
        for i in range(h//2):
            n=N[(i+(f if st=='working' else 0))%7]; g.rect(x+1+(i%2),y+i*2+(h%2),min(n,w-3),1,c if i%2 else mix(c,'#ffffff',.55))
    def chair(s,g,big):
        O=s.O
        if big: g.rect(2,31,2,11,O); g.rect(2,41,12,2,O); g.rect(7,43,2,4,O); g.rect(3,47,10,1,O)
        else: g.rect(8,35,1,9,O); g.rect(8,43,9,1,O); g.rect(12,44,1,4,O)
    def monitor(s,g,st,f,p): g.box(25,23,17,13,s.O,'#cfc8b4'); s.screen(g,27,25,13,9,st,f,s.lamp(p)); g.rect(31,36,5,2,s.O)
    def desk(s,g,big,st,f,p):
        O,WOOD,WD,WL=s.O,s.WOOD,s.WD,s.WL; c,d=s.lamp(p),s.P[p][1]
        if big:
            g.rect(18,38,27,1,O); g.rect(18,39,27,2,WL); g.rect(18,41,27,1,O); g.rect(20,42,2,6,WD); g.rect(41,42,2,6,WD); g.box(34,41,10,6,O,WOOD); g.rect(38,43,3,1,WL)
            s.monitor(g,st,f,p); g.rect(20,37,5,1,'#e9e3d0')
        else:
            g.rect(19,43,19,1,O); g.rect(19,44,19,1,WL); g.rect(19,45,19,1,O); g.rect(21,46,1,2,O); g.rect(35,46,1,2,O)
            g.box(24,34,12,9,O,d); s.screen(g,25,35,10,7,st,f,c)
    def hand(s,g,x,y,L,u):
        """The raised arm."""
        g.rect(x,y+1-u,3,10,s.O); g.rect(x+1,y+1-u,1,9,L.c); g.box(x-1,y-3-u,5,5,s.O,L.skin)
    # ---- the views
    def side(s,p,kind,look,st,f):
        g=Img(48,48); big=kind=='boss'; L=s.look(p,look); O=s.O
        fl=-1-(f in(1,2)) if p=='google' and s.FLOATS and st!='idle' else 0; dip=1 if st=='idle' and f>1 and s.LIVELY else 0; tap=f%2 if st=='working' else 0
        s.chair(g,big)
        cx,cy=(3,25+fl+dip) if big else (8,32+fl+dip); s.person(g,L,BS if big else SS,cx,cy,True,big,st=='idle',kind)
        if big and tap: g.box(cx+9,cy+11,5,3,O,L.skin)
        if not big: g.box(cx+7,cy+9+tap,4,3,O,L.skin)
        s.desk(g,big,st,f,p)
        if st=='alert' and big: s.hand(g,cx+12,cy+1,L,f%2)
        if st=='alert' and not big: u=f%2; g.rect(cx+10,cy+3-u,3,9,O); g.rect(cx+11,cy+3-u,1,8,L.c); g.box(cx+9,cy-u,5,4,O,L.skin) # beside the face, not across it
        if st=='error': s.smoke(g,*((33,19) if big else (29,29)),f)
        if st=='idle': s.zz(g,*((15,15) if big else (18,21)),f)
        if st in s.SAYS: s.bubble(g,*((12,10) if big else (15,18)),st,f)
        return g
    SOFA=('#b2486a','#d0688a','#8c3452','#c45878') # cushion, light, seam, arm
    def couch(s,g):
        """The sofa in two halves: yields where the sleeper goes."""
        O=s.O; c,l,d,arm=s.SOFA
        g.box(4,24,40,16,O,c,1); g.rect(5,25,38,2,l); g.rect(23,27,1,10,d)
        yield
        g.box(3,35,42,10,O,c,1); g.rect(4,36,40,2,l); g.box(1,29,7,17,O,arm,1); g.box(40,29,7,17,O,arm,1); g.rect(5,46,3,2,O); g.rect(40,46,3,2,O)
    def rest(s,p,look,f):
        g=Img(48,48); L=s.look(p,look); d=1 if f>1 else 0; sofa=s.couch(g); next(sofa)
        s.person(g,L,BF,16,16+d,False,True,True,'front')
        next(sofa,None)
        g.rect(18,34,5,6,L.pants); g.rect(25,34,5,6,L.pants); g.box(17,39,7,4,s.O,s.BOOTS); g.box(24,39,7,4,s.O,s.BOOTS); s.zz(g,31,8,f); return g
    SAY=(5,7) # the bubble at the meeting table
    def meet(s,p,look,st,f):
        """On a chair at the meeting table, which is the prop `table` and hides the legs. The bubble hangs straight above the head."""
        g=Img(48,48); L=s.look(p,look); cx,cy=3,25+(st=='idle' and f and s.LIVELY); s.chair(g,True); s.person(g,L,BS,cx,cy,True,True,st=='idle','boss')
        if st=='alert': s.hand(g,cx+12,cy+1,L,f%2)
        elif st=='working' and f%2: g.box(cx+9,cy+11,5,3,s.O,L.skin)
        if st!='working': s.bubble(g,*s.SAY,st,f if st=='thinking' else 0)
        return g
    def says(s):
        """The page mirrors who sits on the right, which turns these signs around. The props are the same bubbles, mirrored, with the sign the right way."""
        d={}
        for st in('question','input','done','idle'): g=Img(48,48); s.bubble(g,2,2,st,0,True); x,y,r,b=g.bounds(); d['say.'+st]=g.crop(x,y,r-x,b-y)
        for st in('thinking','question','input','alert','done','idle','error'): g=Img(48,48); s.bubble(g,2,2,st,0); x,y,r,b=g.bounds(); d['legend.'+st]=g.crop(x,y,r-x,b-y)
        return d
    def clerk(s,st,f):
        """The receptionist in side view, on a high stool at a screen. The counter is the separate prop `front`, drawn over the legs."""
        g=Img(48,48); O=s.O; L=s.look('desk',0); cx,cy=3,21+(st=='idle' and f>1)
        g.rect(2,37,10,2,O); g.rect(6,39,2,8,O); g.rect(3,47,8,1,O)
        s.person(g,L,BS,cx,cy,True,True,st=='idle','boss')
        if st=='working' and f%2: g.box(cx+9,cy+11,5,3,O,L.skin)
        t=Img(48,48); s.monitor(t,st,f,'desk'); g.blit(t,0,-2); g.rect(18,36,28,1,O)
        if st=='alert': s.hand(g,cx+12,cy+1,L,f%2)
        if st=='error': s.smoke(g,33,17,f)
        if st=='idle': s.zz(g,15,11,f)
        if st in s.SAYS: s.bubble(g,12,6,st,f)
        return g
    # ---- the office: everyone faces us
    def furnish(s,g,big,st,f,p): pass
    def front(s,p,kind,look,st,f):
        """Behind a desk. A theme draws the desk and what stands on it in `furnish`; its top starts at row 33, or 36 for helpers."""
        g=Img(48,48); big=kind=='boss'; L=s.look(p,look); O=s.O; h=[(0,1),(1,1),(1,0),(1,1)][f] if st=='working' else (1,1)
        fl=-1-(f in(1,2)) if p=='google' and s.FLOATS and st!='idle' else 0; dip=1 if st=='idle' and f>1 and s.LIVELY else 0; cx,cy=(14,15+fl+dip) if big else (18,22+fl+dip)
        if big: g.box(cx+1,cy+8,14,14,O,s.BACK,1)
        s.person(g,L,BF if big else SF,cx,cy,False,big,st=='idle','front' if big else 'small'); s.furnish(g,big,st,f,p)
        if st=='alert': s.hand(g,*((cx+14,cy+5) if big else (cx+11,cy+4)),L,f%2)
        for i,x in enumerate((16,23) if big else (19,26)):
            if st!='alert' or i==0: g.box(x,(31 if big else 34)+h[i],4 if big else 3,3,O,L.skin)
        if st=='error': s.smoke(g,*((36,16) if big else (32,24)),f); s.bubble(g,*((1,7) if big else (6,11)),st,f)
        elif st=='idle': s.zz(g,29,7 if big else 12,f)
        elif st!='working': s.bubble(g,*((30,6) if big else (28,11)),st,f)
        return g
    def card(s,g,x,y,lines):
        """The receptionist's clipboard."""
        g.box(x,y,9,8,s.O,CREAM); g.rect(x+3,y-1,3,2,'#8a879c'); [g.rect(x+2,y+3+i*2,n,1,'#7a7690') for i,n in enumerate(lines)]
    def hostess(s,st,f):
        """The office receptionist: stands, faces you, holds a clipboard. The counter is the separate prop `front`."""
        g=Img(48,48); O=s.O; L=s.look('desk',0); cx,cy=11,21+(st=='idle' and f>1)
        for j in range(cy+18,47): g.spr(cx,j,["....oppooppo...."],{'o':O,'p':L.pants})
        g.spr(cx,46,["...obbo..obbo...","...oooo..oooo..."],{'o':O,'b':s.BOOTS}); s.person(g,L,BF,cx,cy,False,True,st=='idle','front')
        if st=='alert': s.hand(g,cx+14,cy+5,L,f%2)
        else:
            y=cy+11; s.card(g,cx+8,y,[(5,3,4,2)[(i*2+(f if st=='working' else 0))%4] for i in range(2)]); g.box(cx+6,y+4+(f%2 if st=='working' else 0),4,3,O,L.skin)
        if st=='error': s.smoke(g,cx+15,cy+7,f); s.bubble(g,0,cy-13,st,f)
        if st=='idle': s.zz(g,cx+14,cy-4,f)
        elif st in s.SAYS and st!='error': s.bubble(g,cx+17,cy-13,st,f)
        return g
    def draw(s,who,kind,look,st,f,view='tower'):
        g=s.scene(who,kind,look,st,f,view)
        if look=='mcp' and kind=='boss': s.kit(g,*((4,27) if view=='office' else (22,41)))
        return g
    def scene(s,who,kind,look,st,f,view):
        if view=='office' and kind in('boss','helper'): return s.hostess(st,f) if who=='desk' else s.front(who,kind,look,st,f)
        if who=='desk': return s.clerk(st,f)
        return s.rest(who,look,f) if kind=='rest' else s.meet(who,look,st,f%2) if kind=='meet' else s.side(who,kind,look,st,f)
