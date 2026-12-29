"""The app icon: a cheerful worker at a desk, 26 big pixels wide, in the rounded square macOS uses."""
from px import *
SIZE,SIDE,DOT=1024,824,32; O='#2c2a44'
FACE=["....oooooooo....","...ohhhhhhhho...","..ohhHHhhhhhho..","..ohhhhhhhhhho..",".ohhhhshhhhhhho.",".ohhsssssshhhho.",".ohssssssssshho.",".osseesssseesso.",".osseesssseesso.",".oscsssssssscso.",".osssmssssmssso.","..osssmmmmssso..","...osssssssso...",
"..oottttttttoo..",".ottttwwwwtttto.","ottttttwwtttttto"]
def art():
    g=Img(26,26); sky=['#58b4f4','#74c4f8','#94d4fa','#b8e4f8','#dcf0ec']
    for i,c in enumerate(sky): g.rect(0,i*4,26,26-i*4,c)
    g.disc(22,5,3,'#fff0a0',1); g.rect(1,4,6,2,'#ffffff'); g.rect(2,3,3,1,'#ffffff')
    g.spr(3,3,FACE,{'o':O,'h':'#7a4630','H':'#a4684a','s':'#f8c8a0','e':O,'c':'#f09080','m':O,'t':'#ff8a4a','w':'#fff6e4'})
    g.rect(0,19,26,7,'#d8904c'); g.rect(0,18,26,1,O); g.rect(0,19,26,2,'#f4bc78'); g.rect(0,21,26,1,O)
    g.box(15,10,10,8,O,'#f0eee6'); g.rect(17,12,6,4,'#28406c'); g.rect(17,12,4,1,'#7cf0a8'); g.rect(17,14,5,1,'#7cf0a8'); g.rect(18,17,4,1,O)
    for x in(6,11): g.rect(x-1,17,4,3,O); g.rect(x,18,2,1,'#f8c8a0')
    return g
def save(path):
    g,small=Img(SIZE,SIZE),art(); m=(SIZE-SIDE)/2; r=SIDE/2; off=(SIZE-26*DOT)//2; rows=[]
    inside=lambda x,y: abs((x-SIZE/2)/r)**5+abs((y-SIZE/2)/r)**5<=1
    for y in range(SIZE):
        row=[(0,0,0,0)]*SIZE
        if m-1<=y<SIZE-m+1:
            left=next(x for x in range(SIZE) if inside(x+.5,y+.5) or x>=SIZE//2)
            for x in range(max(0,left-3),SIZE-max(0,left-3)):
                c=small.b[min(25,max(0,(y-off)//DOT))][min(25,max(0,(x-off)//DOT))]; edge=min(x,SIZE-1-x)<left+3 or min(y,SIZE-1-y)<m+6
                a=sum(inside(x+i/4+.125,y+j/4+.125) for i in range(4) for j in range(4))/16 if edge else 1
                if a: row[x]=(*c[:3],round(255*a))
        rows.append(row)
    g.b=rows; g.save(path)
