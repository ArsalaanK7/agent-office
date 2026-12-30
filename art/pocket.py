"""The small people of 8-Bit and Handheld: big heads, dark outlines, four colours each, two frames.
They are the same nine people as in crew.py, seen from the front in the office and from the side in the tower."""
from types import SimpleNamespace
from px import *
from crew import CLOUD, Crew, PEOPLE, FIRST, SIGN, PROVIDERS, LOOKS, kin
# o outline, h hair, s skin, e eye, t shirt, l legs
FRONT=["...oooooo...","..ohhhhhho..",".ohhhhhhhho.",".ohhhhhhhho.",".ohhsssshho.",".ohssssssho.",".osesssseso.",".osesssseso.",".osssssssso.","..osssssso..","...oooooo...",
"..otttttto..",".otttttttto.",".osttttttso.","..ollllllo..","..olloollo..","...oo..oo..."]
SMALL=["..oooooo..",".ohhhhhho.",".ohhhhhho.",".ohssssho.",".osesseso.",".osesseso.",".osssssso.","..oooooo..",".otttttto.",".osttttso.","..ollllo..","..oloolo..","...o..o..."]
SIDE=["...oooooo...","..ohhhhhho..",".ohhhhhhhho.",".ohhhhhhhho.",".ohhhhssso..",".ohhhsseso..",".ohhhssesso.",".oohssssso..","..ossssso...","...ooooo....",
"...ottto....","..ottttto...","..ottttosso.","..otttttoo..","..ollllllo..","..oooolllo..","......ollo..","......ooooo."]
TINY=["..ooooo...",".ohhhhho..",".ohhhhhho.",".ohhhsso..",".ohhseso..",".ohhsesso.",".oosssoo..","..oooo....","..ottto...","..ottsso..","..olllllo.","...ooollo.","......ooo."]
MARKS={'question':[".kkk.","kk.kk","...kk","..kk.",".....","..kk."],'input':["kk......",".kk.....","..kk....",".kk.....","kk..kkkk"],'alert':["kk","kk","kk","..","kk"],'done':["......g",".....gg","gg..gg.",".gggg..","..gg..."],'idle':["kkkkkk","...kk.","..kk..",".kk...","kk....","kkkkkk"],'error':["rr..rr",".rrrr.","..rr..","..rr..",".rrrr.","rr..rr"]}
ZED=[["zzzzz","...z.","..z..",".z...","zzzzz"],["zzzz","..z.",".z..","zzzz"]]
BOWS=["ooo.ooo","oaaoaao","oaaaaao","oaaoaao","ooo.ooo"]
class Pocket:
    """ink: the outline. uniform: {provider: (sign, [shirts])}, a list of signs means shades of it. c: colours of things.
    hairs: what fair hair becomes. With four colours each only Claude's people have one to spare for it, unless anyhair."""
    cell=(32,32); frames=2; looks=LOOKS
    PLATE=dict(boss=(1,23,30,9),bossTower=(13,23,19,9),helper=(1,23,27,9),helperTower=(10,25,19,7),rest=(2,23,28,9),meet=(0,23,16,9))
    def __init__(s,ink,skins,uniform,c,hairs,anyhair=False): s.o,s.skins,s.uniform,s.c,s.hairs,s.anyhair=ink,skins,uniform,c,hairs,anyhair
    def look(s,p,i):
        if i=='mcp': L=s.look(p,0); L.mcp=True; L.sign={'openai':'mic','google':'lamp','xai':'slim','open':'point','other':'lamp'}.get(p,L.sign); return L
        a,shirts=s.uniform[p]; a=a[i%len(a)] if isinstance(a,list) else a; o=s.o; L=SimpleNamespace(who=p,mcp=False,a=a,b=shirts[i%len(shirts)],sign=SIGN[p][i],cut='short',extra='',top='plain',skin=s.skins[{'openai':1 if s.anyhair else 3,'open':4,'other':3}.get(p,1)],hair=o)
        if i: k,h,L.cut,L.extra,L.top,_,_,_=PEOPLE[(i-1+FIRST[p])%9]; L.skin=s.skins[k]
        fair=s.hairs.get(h) if i else None
        L.shirt=L.b
        if fair and s.anyhair: L.hair=fair
        elif fair and p=='anthropic': L.hair=L.b=fair; L.shirt=a # four colours: fair hair takes the place of the orange shirt
        if p=='xai': L.hair=a
        if p=='open': L.hair=L.shirt=a
        if p=='desk': L.hair=a
        L.legs={'open':L.b,'other':L.b,'desk':L.b}.get(p,a if L.shirt!=a else L.b)
        if p=='google': L.cut={'long':'bob','pony':'swept','braids':'bob','bun':'short','curly':'short'}.get(L.cut,L.cut)
        if p=='open' and L.cut in('curly','bald','bun') or p=='xai' and L.cut=='bald': L.cut='short'
        return L
    def person(s,L,side,big,shut,x,y,rows=99):
        """Draws one worker with the head's top left at x, y. rows cuts off the legs."""
        g=Img(32,32); o=s.o; body=(SIDE if side else FRONT) if big else (TINY if side else SMALL); C=(9 if side else 10) if big else 7; w=10 if big else 8
        m=dict(o=o,h=L.hair,s=L.skin,e=L.skin if shut else o,t=L.shirt,l=L.legs); X=x+1
        s.hair(g,L,X,y,w,C,side,big,0); g.spr(x,y,body[:rows],m)
        for j,r in enumerate(body[:rows]):
            for i,ch in enumerate(r):
                if ch=='t' and (k:=s.cloth(L,i,j-C-1,side,big)): g.px(x+i,y+j,k)
        s.hair(g,L,X,y,w,C,side,big,1); s.face(g,L,X,y,w,C,side,big,shut); hat=lambda: getattr(s,'hat_'+L.who)(g,L,L.sign,X,y,w,C,side,big)
        if not L.mcp: hat(); return g
        # who works through an MCP server is a builder: a hard hat, a vest and a box of tools, with the provider's own sign
        v,band=s.c['vest'],s.c['vestBand']; t=y+C+1; n=(4 if side else 3) if big else 2
        for q in((1,) if side else (1,6) if big else (1,5)): g.rect(X+q,t,3 if big else 2,min(n,rows-C-1),v); g.rect(X+q,t+1,3 if big else 2,1,band)
        if L.who in('xai','open','other'): hat()
        if L.who!='other': j=y+(1 if L.who=='google' else 0); c,k=(L.a,s.c['white']) if L.who=='anthropic' else (s.c['white'],o if L.a==s.c['white'] else L.a); g.rect(X+2,j-3,w-4,1,o); g.rect(X,j-2,w,3,o); g.rect(X+2,j-2,w-4,1,c); g.rect(X+1,j-1,w-2,2,c); g.rect(X+w//2-1,j-2,2,3,k); g.rect(X-1,j+1,w+2,1,c); g.px(X+w+1,j+1,o); g.px(X-2,j+1,o); g.rect(X-1,j+2,w+2,1,o)
        if L.who in('openai','google'): hat()
        return g
    def cloth(s,L,i,j,side,big):
        """A second colour on the shirt, always one the person already has."""
        k=L.a if L.shirt!=L.a else L.b
        if L.who=='open': return L.b if (i in((4,7) if big else (4,5)) if not side else i==5) and j<2 else None
        if L.top=='stripe': return k if j%2 else None
        if L.top=='bow': return s.o if j==0 and (i in((5,6) if big else (4,5)) if not side else i>4) else None
        if L.top in('vest','cardigan'): return k if (i in((5,6) if big else (4,5)) if not side else i>4) else None
        if L.top=='dungarees': return k if j<2 and (i in((3,8) if big else (3,6)) if not side else i==4) else None
        if L.top=='scarf': return k if j==0 else None
        return None
    def hair(s,g,L,x,y,w,C,side,big,layer):
        h,o,cut=L.hair,s.o,L.cut; r=x+w; m=x+w//2
        if cut=='bald' and layer: g.dye(x+1,y+1,w-2,C-3,h,L.skin) if h!=o else [g.rect(x+2 if j==1 else x+1,y+j,w-4 if j==1 else w-2,1,L.skin) for j in((1,2,3) if big else (1,2))]; side and big and [g.rect(x+1,y+j,3,1,L.skin) for j in(4,5,6)]; side and not big and [g.rect(x+1,y+j,2,1,L.skin) for j in(3,4,5)]; return
        if not side:
            if cut=='long' and not layer: g.box(x-1,y+2,w+2,C+3,o,h,2)
            if cut=='bob' and not layer: g.box(x-1,y+2,w+2,C-1,o,h,1)
            if cut in('long','bob') and layer: g.rect(x,y+4,1,C-5,h); g.rect(r-1,y+4,1,C-5,h)
            if cut=='curly' and not layer:
                spots=((x,y+2),(r-1,y+2),(x-1,y+5),(r,y+5),(x+3,y),(r-4,y))
                for a,b in spots: g.disc(a,b,3 if big else 2,o)
                for a,b in spots: g.disc(a,b,2 if big else 1,h)
            if cut=='bun' and not layer: g.box(m-3,y-4,6,6,o,h,1)
            if cut=='pony' and not layer: g.box(r-2,y+2,5,8 if big else 6,o,h,1)
            if cut=='swept' and layer: g.rect(x+2,y+(4 if big else 3),w-5,1,h); big and g.rect(x+2,y+5,2,1,h)
            if cut=='braids' and layer:
                for a in(x-1,r-2): g.rect(a,y+C-3,3,6 if big else 5,o); g.rect(a+1,y+C-3,1,5 if big else 4,h); g.px(a+1,y+C+(1 if big else 0),o if h!=o else L.a)
        else:
            if cut=='long' and layer: g.box(x-1,y+3,5,C+3,o,h,1); g.rect(x+1,y+3,3,2,h)
            if cut=='bob' and layer: g.box(x-1,y+3,5,C-2,o,h,1); g.rect(x+1,y+3,3,2,h)
            if cut=='curly' and not layer:
                spots=((x+1,y+2),(x,y+5),(x+4,y),(r-3,y+1))
                for a,b in spots: g.disc(a,b,3 if big else 2,o)
                for a,b in spots: g.disc(a,b,2 if big else 1,h)
            if cut=='bun' and not layer: g.box(x-2,y-1,5,5,o,h,1)
            if cut=='pony' and not layer: g.box(x-2,y+2,4,8 if big else 6,o,h,1)
            if cut=='swept' and layer: g.rect(x+5,y+(4 if big else 3),2,1,h)
            if cut=='braids' and layer: g.rect(x,y+C-3,3,6 if big else 5,o); g.rect(x+1,y+C-3,1,5 if big else 4,h); g.px(x+1,y+C+(1 if big else 0),o if h!=o else L.a)
    def face(s,g,L,x,y,w,C,side,big,shut):
        o,e=s.o,L.extra; ey=y+(5 if side else 6) if big else y+4
        if L.who=='xai': return
        eyes=[x+(6 if big else 4)] if side else [x+2,x+w-3]
        if shut: [g.rect(a-(not side and a>x+3),ey+1,2,1,o) for a in eyes]
        if e=='glasses':
            if not big: g.rect(x+(2 if side else 1),ey,4 if side else w-2,1,o)
            else:
                for a in eyes: [g.px(a+i,ey+j,o) for i,j in((-1,0),(1,0),(0,-1),(0,1))]; g.px(a,ey,L.skin)
                g.rect(eyes[0]-3 if side else eyes[0]+2,ey,2,1,o)
        if e=='beard':
            k=L.hair if L.hair!=L.skin else o
            if side: g.rect(x+3,y+C-2,w-6 if big else 3,1,k); g.rect(x+3,y+C-1,w-6 if big else 2,1,k); s.anyhair and g.rect(x+3,y+C-3,2,1,k)
            else: g.rect(x+1,y+C-2,1 if big else 0,1,k); g.rect(x+w-2,y+C-2,1 if big else 0,1,k); g.rect(x+2,y+C-1,w-4,1,k); s.anyhair and [g.rect(q,y+C-3,1,2,k) for q in(x+1,x+w-2)] # a fuller beard where colour cannot tell people apart
        if e=='earring': g.px(x+(2 if side else 0),y+C-2,L.a if L.a!=L.hair else L.b)
    # ---- signs, in the provider's colour a
    def hat_anthropic(s,g,L,v,x,y,w,C,side,big):
        o,a=s.o,L.a; r=x+w; n=2 if big else 1
        if v in('beret','tilt'):
            k=1 if v=='beret' else -1
            g.rect(x+1,y-2,w-2,1,o); g.rect(x,y-1,w,n+1,a); g.rect(x-1,y-1,1,n+1,o); g.rect(r,y-1,1,n+1,o); g.rect(x,y+n,w,1,o); g.px(x+w//2-(k<0),y-3,o)
            if v=='tilt': b=x-2 if side else r; g.rect(b if side else b-1,y,2,2,a); g.rect(b-1 if side else b+1,y,1,2,o); g.rect(b if side else b-1,y+2,2,1,o); g.rect(b if side else b,y-1,1 if not side else 2,1,o)
        if v=='band':
            g.rect(x+1,y+(3 if big else 2),w-2,1,a); big and g.rect(x+1,y+2,w-2,1,a)
            if side: g.box(x-2,y+1,4,4,o,a); g.rect(x-2,y+5,2,2,a); g.px(x-3,y+6,o)
            else: g.box(r-2,y+1,4,4,o,a); g.rect(r,y+5,2,2,a)
        if v=='bow': g.spr(x-1 if side else r-6,y-3,BOWS,{'o':o,'a':a})
        if v=='beanie': g.rect(x+2,y-4,w-4,1,o); g.rect(x+1,y-3,w-2,1,a); g.px(x+1,y-3,o); g.px(r-2,y-3,o); g.rect(x,y-2,w,3+n-1,a); g.rect(x-1,y-2,1,2+n,o); g.rect(r,y-2,1,2+n,o); g.rect(x,y-1+n-1,w,1,o); g.rect(x,y+n+1,w,1,o); g.rect(x,y+n,w,1,a)
        if v=='bandana':
            for j in range(1,n+2): q=1 if j>1 else 2; g.rect(x+q,y+j,w-2*q-(side and not big and j==1),1,a)
            if side: g.box(x-2,y+2,3,3,o,a); g.rect(x-3,y+5,2,2,a)
            else: g.box(r-1,y+2,3,3,o,a); g.rect(r+1,y+5,1,2,a)
            g.px(x+3,y+2,L.skin); g.px(x+w-4,y+1,L.skin)
    def hat_openai(s,g,L,v,x,y,w,C,side,big):
        o,a=s.o,L.a; up=2 if L.cut=='curly' else 1; t=y-up
        g.rect(x+2,t-1,w-4,1,o); g.rect(x+1,t,w-2,1,a); g.px(x,t,o); g.px(x+w-1,t,o); g.rect(x,t+1,1,3,a); side or g.rect(x+w-1,t+1,1,3,a); g.rect(x-1,t+1,1,3,o); side or g.rect(x+w,t+1,1,3,o)
        if v=='twin': g.rect(x+1,t+1,w-2,1,L.b)
        k=5 if v=='big' else 4; e=y+(4 if big else 3)
        for q in ([x+1] if side else [x-2,x+w-1]): g.box(q,e,3 if not side else 4 if big else 3,k+(1 if big else 0),o,a); v=='big' and g.rect(q+1,e+2,1,2,L.b)
        if side: g.rect(x,t+1,1,3,a)
        if v=='mic': q=x+4 if side else x; g.rect(q,y+C-1,3,1,o); g.px(q+3,y+C-1,a)
    def hat_google(s,g,L,v,x,y,w,C,side,big):
        # the glass is behind the head, only its shine lies in front
        o,a=s.o,L.a; t=Img(32,32); t.box(x-2,y-2,w+4,C+4,o,a,2); t.px(x-1,y-1,o); t.px(x+w,y-1,o); t.px(x-1,y+C,o); t.px(x+w,y+C,o)
        for j in range(32):
            for i in range(32):
                if t.b[j][i][3] and not g.b[j][i][3]: g.b[j][i]=t.b[j][i]
        g.rect(x+1,y+1,2,1,a); g.rect(x,y+2,1,2,a)
        if v=='aerial': q=x+w//2; g.rect(q,y-5,1,3,o); g.box(q-1,y-7,3,3,o,L.b)
        if v=='lamp': g.box(x-3,y+3,3,4,o,L.b); side or g.box(x+w,y+3,3,4,o,L.b)
        if v=='stripe': g.rect(x+w//2-2,y-4,4,1,o); g.rect(x+w//2-2,y-3,4,2,L.b)
    def hat_xai(s,g,L,v,x,y,w,C,side,big):
        o,a=s.o,L.a; ey=y+(5 if side else 6) if big else y+4
        if v=='plain':
            for i in range(1,w-1,3): g.rect(x+i,y-1,2,1,o); g.px(x+i+(not side),y-2,o); g.rect(x+i,y,2,1,a); g.px(x+i+(not side),y-1,a)
        lo=x+3 if side else x+1; n=w-3 if side else w-2
        g.dye(lo,y+3,n,ey-y-3,L.skin,a) # hair down to the visor
        g.rect(lo,ey,n,2,o)
        if v=='goggles': [g.box(q,ey-1,4 if big else 3,4 if big else 3,o,L.b) for q in ([x+w-5] if side else [x+1,x+w-(5 if big else 4)])]
        elif v=='slim': g.rect(lo,ey,n,1,L.b)
        else: g.rect(lo+1,ey,2,1,L.b) if not side else g.rect(x+w-3,ey,2,1,L.b); side or g.rect(x+w-4,ey,2,1,L.b)
    def hat_open(s,g,L,v,x,y,w,C,side,big):
        o,a=s.o,L.a; r=x+w; t=Img(32,32); t.box(x-1,y-1,w+2,C+2,o,a,2); t.px(x,y,o); t.px(r-1,y,o); t.px(x,y+C-1,o); t.px(r-1,y+C-1,o)
        if v in('point','trim','stripe'): (t.rect(x-1,y-3,2,1,o),t.rect(x-2,y-2,1,2,o),t.rect(x-1,y-2,3,2,a),t.rect(x+1,y-3,2,1,o),t.rect(x+2,y-2,3,1,o)) if side else (t.rect(x+3,y-2,w-6,1,o),t.rect(x+3,y-1,w-6,1,a))
        else:
            for q in ([x+1] if side else [x-1,r-3]): t.box(q,y-3,4,4,o,a,1 if v=='bear' else 0); v=='cat' and (t.rect(q,y-3,4,1,None),[t.b[y-3].__setitem__(k,(0,0,0,0)) for k in range(q,q+4)],t.px(q+1,y-3,o),t.px(q,y-2,o))
        face=Img(32,32); fx=x+(4 if big else 3) if side else x+1; n=w-2 if not side else w-3
        for j in range(y+(4 if big else 3),y+C):
            for i in range(fx,x+w+1): face.b[j][i]=g.b[j][i]
        keep=[q[:] for q in g.b[y+C:]]; g.blit(t,0,0); g.blit(face,0,0)
        for j,q in enumerate(keep):
            for i,k in enumerate(q):
                if k[3]: g.b[y+C+j][i]=k
        if side: g.rect(x+w-1,y+1,1,2,a) if big else None
        top=y+(4 if big else 3) # the lining frames the face
        if side: g.rect(fx,top-1,w-4 if big else 4,1,L.b); g.rect(fx-1,top-1,1,C-(5 if big else 4),L.b); v=='trim' and g.rect(fx-2,top-1,1,C-(5 if big else 4),L.b)
        else: g.rect(x+2,top-(v=='trim'),w-4,1+(v=='trim'),L.b); g.rect(x+1,top,1,C-(6 if big else 4),L.b); g.rect(r-2,top,1,C-(6 if big else 4),L.b)
        if v=='stripe': g.rect(x+w//2-1,y-1,2,4 if big else 3,L.b) if not side else g.rect(x+2,y,2,4 if big else 3,L.b)
        if L.cut in('long','braids','pony'): [g.rect(q,y+C,1,4 if big else 2,o) for q in ([x+3,x+4] if side else [x+1,x+2,r-3,r-2])]
    def hat_other(s,g,L,v,x,y,w,C,side,big):
        o,a=s.o,L.a; r=x+w; g.rect(x+2,y-3,w-4,1,o); g.rect(x+1,y-2,w-2,3,a); g.rect(x,y-2,1,3,o); g.rect(r-1,y-2,1,3,o); g.px(x+1,y-2,o); g.px(r-2,y-2,o); g.rect(x-1,y+1,w+2+side,1,a); g.px(x-2,y+1,o); g.px(r+1+side,y+1,o); g.rect(x-1,y+2,w+2+side,1,o); g.rect(x,y,1,1,o)
        if v=='lamp': q=r-3 if side else x+w//2-2; g.box(q,y-3,4,4,o,L.b)
        if v=='stripe': g.rect(x+1,y,w-2,1,L.b)
        if v=='muffs': [g.box(q,y+4,3,4 if not big else 5,o,L.b) for q in ([x+2] if side else [x-2,r-1])]
    def hat_desk(s,g,L,v,x,y,w,C,side,big):
        o,a=s.o,L.a; g.box(x-1 if side else x+2,y-4,6,6,o,a,1); g.rect(x+1 if side else x+3,y+1,4,1,L.b)
    # ---- things
    def bubble(s,g,x,y,st,f,left=False):
        c=s.c; need=kin(st)=='asks'; y-=f if need else 0; fill,ink=c['alert' if need else 'white'],c['alertInk' if need else 'ink']
        if st=='thinking': g.spr(x,y,CLOUD,{'o':s.o,'f':fill}); [g.rect(x+2+i*3,y+5,2,2,ink) for i in range(3-2*f)]; return
        g.box(x,y,12,10,s.o,fill,1); t=x+7 if left else x; g.rect(t+2-left,y+9,2,1,fill); g.px(t+1,y+10,s.o); g.px(t+2,y+10,fill); g.px(t+3,y+10,s.o); g.px(t+2,y+11,s.o)
        rows=MARKS[st]; g.spr(x+(12-len(rows[0]))//2,y+(11-len(rows))//2,rows,{'k':ink,'g':c['tick'],'r':c['cross']})
    def zz(s,g,x,y,f):
        for i in range(2-f): g.spr(x+i*6,y-i*5,ZED[i],{'z':s.c['zed']})
    def smoke(s,g,x,y,f):
        for i,(dx,dy) in enumerate(((0,5),(2,2),(0,-1))): g.rect(x+(dx+f)%3,y+dy-f,2,2,s.c['smoke' if i%2 else 'smoke2'])
    def screen(s,g,x,y,w,h,st,f,p):
        c=s.c; g.box(x,y,w,h,s.o,c['case']); g.rect(x+2,y+2,w-4,h-4,c['glass']); L=[(4,2,5),(2,5,3)][f if st=='working' else 0]; k={'asks':c['yellow'],'error':c['alarm'],'done':c['lit'],'idle':c['dim']}.get(kin(st),c['line'])
        if st=='idle': g.px(x+3,y+h//2,k); return
        for i in range((h-3)//2): g.rect(x+3,y+2+i*2+(h%2),min(L[i%3],w-6),1,k)
    turned=False # does the computer on a desk that faces us show its back?
    def computer(s,g,x,y,w,h,st,f,p):
        if not s.turned: return s.screen(g,x,y,w,h,st,f,p)
        g.box(x,y,w,h,s.o,s.c['case']); [g.rect(x+3,y+2+i*2,w-6,1,s.o) for i in range((h-4)//2)]; g.rect(x+w-3,y+h-2,1,1,s.c['white' if st!='idle' and f else 'ink'])
    def draw(s,who,kind,look,st,f,view='tower'):
        g=s.scene(who,kind,look,st,f,view)
        if look=='mcp' and kind=='boss': x,y=(0,16) if view=='office' else (18,27); g.rect(x+2,y-1,3,1,s.o); g.box(x,y,7,5,s.o,s.c['tools']); g.rect(x+3,y+1,1,2,s.c['white'])
        return g
    def scene(s,who,kind,look,st,f,view):
        if kind=='meet': return s.meet(who,look,st,f)
        g=Img(32,32); L=s.look(who,look); o,c=s.o,s.c; big=kind=='boss'; shut=st=='idle'; k=s.uniform[who][1][0] if who in('google','openai','other','xai','desk') else s.look(who,0).a
        if kind=='rest':
            g.box(4,17,24,9,o,c['sofaBack'],1); g.blit(s.person(L,False,True,True,10,8+f,14),0,0)
            g.box(3,24,26,7,o,c['sofa'],1); g.box(1,20,6,11,o,c['sofa'],1); g.box(25,20,6,11,o,c['sofa'],1); g.rect(3,31,3,1,o); g.rect(26,31,3,1,o)
            for a in(12,16): g.box(a,23,4,7,o,L.legs if L.legs!=o else L.b); g.rect(a,29,4,2,o)
            s.zz(g,22,7,f); return g
        lift=1+f if who=='google' and not shut else 0; tap=f if st=='working' else 0
        if view=='office' and who=='desk':
            g.rect(8,24,8,8,o); g.blit(s.person(L,False,True,shut,6,10+(f if shut else 0)),0,0)
            if st=='alert': s.arm(g,L,17,20-f)
            else: g.box(16,14,9,9,o,c['white']); [g.rect(18,16+i*2,[(5,3),(3,5)][tap][i],1,o) for i in range(2)]; g.box(14,18+tap,4,3,o,L.skin)
            bx,by,sx,sy=18,1,1,13
        elif view=='office':
            a,b,dy=(6,9,22) if big else (5,14,24)
            g.blit(s.person(L,False,big,shut,a,b-lift+(f if shut else 0),14 if big else 11),0,0)
            if st=='alert': s.arm(g,L,a+(11 if big else 9),b+(11 if big else 8)-f)
            if big:
                g.box(1,dy,30,10,o,c['wood']); g.rect(2,dy+1,28,2,c['woodLight']); g.rect(1,dy+3,30,1,o); g.box(11,dy+5,10,4,o,k); s.computer(g,19,13,12,9,st,f,who); g.rect(23,21,4,1,o)
                g.box(2,dy-3,5,4,o,c['white'])
                if st!='alert': g.box(7,dy-1-(tap),4,3,o,L.skin); g.box(13,dy-1-(tap==0 and st=='working'),4,3,o,L.skin)
            else: g.box(2,dy,24,8,o,c['wood']); g.rect(3,dy+1,22,1,c['woodLight']); g.rect(2,dy+2,24,1,o); s.computer(g,14,17,11,8,st,f,who); st!='alert' and g.box(10,dy-1-tap,4,3,o,L.skin)
            bx,by,sx,sy=(18,1,1,10) if big else (14,4,1,14)
        else:
            y=(11 if who=='desk' else 14)-lift if big else 19-lift; y+=f if shut else 0
            if who=='desk': g.rect(1,26,9,2,o); g.rect(4,28,2,4,o)
            elif big: g.box(0,23,3,7,o,c['wood']); g.rect(1,29,9,1,o); g.rect(4,30,2,2,o)
            else: g.rect(1,30,6,1,o); g.rect(3,31,2,1,o)
            g.blit(s.person(L,True,big,shut,1,y),0,0)
            if tap: g.box(10,y+12,4,3,o,L.skin) if big else g.box(7,y+8,4,3,o,L.skin)
            if big:
                m=11 if who=='desk' else 14
                s.screen(g,17,m,13,10,st,f,who); g.rect(21,m+10,5,1,o); who=='desk' and g.rect(22,m+11,3,1,o)
                if who!='desk': g.box(13,25,18,4,o,c['woodLight']); g.rect(14,27,16,1,c['wood']); g.box(15,28,3,4,o,c['wood']); g.box(26,28,3,4,o,c['wood'])
                if st=='alert': s.arm(g,L,12,y+11-f)
                bx,by,sx,sy=(12,1,28,2) if who=='desk' else (12,2,28,5)
            else:
                s.screen(g,13,19,11,8,st,f,who); g.box(10,26,16,3,o,c['woodLight']); g.rect(12,29,1,3,o); g.rect(23,29,1,3,o)
                if st=='alert': s.arm(g,L,9,y+8-f)
                bx,by,sx,sy=9,7,22,11
        if shut: s.zz(g,bx,by+3,f)
        elif st!='working': s.bubble(g,bx,by,st,f)
        if st=='error': s.smoke(g,sx,sy,f)
        return g
    SAY=(3,0); says=Crew.says
    def meet(s,who,look,st,f):
        """On a chair at the meeting table, the bubble straight above the head."""
        g=Img(32,32); L=s.look(who,look); o,c=s.o,s.c; shut=st=='idle'
        g.box(0,23,3,7,o,c['wood']); g.rect(1,29,9,1,o); g.rect(4,30,2,2,o); g.blit(s.person(L,True,True,shut,1,14+(f if shut else 0)),0,0)
        if st=='alert': s.arm(g,L,12,25-f)
        elif st=='working' and f: g.box(10,26,4,3,o,L.skin)
        if st!='working': s.bubble(g,*s.SAY,st,f if st=='thinking' else 0)
        return g
    def arm(s,g,L,x,y):
        """Raised arm, y is the shoulder."""
        g.rect(x,y-5,4,6,s.o); g.rect(x+1,y-5,2,5,L.shirt); g.box(x,y-8,4,4,s.o,L.skin)
