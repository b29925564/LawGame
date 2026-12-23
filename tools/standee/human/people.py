from cloth import *
def scale(b,k):
    b.v*=k; b.r[:,:3,3]*=k; b.T=b.r.copy()
def body(name,h):
    """h = standing height without shoes or hair, metres"""
    b=Body(name); scale(b,h/(b.v[:,2].max()-b.v[:,2].min())); return b
def scalp(b,thick,edge=.010,nape=.03,front=.0,side=.0,wob=0,seed=0,ears=1):
    """hair as a thicker scalp. thick(up, back, x) metres, up 1 at the crown … 0 at the hairline"""
    hd=b.rh('head'); top=b.v[:,2].max(); k=(top-hd[2])/.155; x=(b.v[:,0]-hd[0])/k; y=(b.v[:,1]-hd[1])/k; z=(top-b.v[:,2])/k
    w=b.wsum('head','neck')>.8; yb=st(-.06,.03,y); line=.052+front*(1-yb)+yb*(.075+side)+st(.035,.085,y)*(.045+nape)
    ed=1-st(line-edge,line+edge,z); up=1-np.clip(z/line,0,1); n=normals(smooth(b.v,6)); d=thick(up,y,x)*k
    rng=np.random.default_rng(seed); 
    if wob:
        ph=rng.uniform(0,6.28,6); d=d*(1+wob*(np.sin(95*x+ph[0])*np.sin(80*y+ph[1])+.6*np.sin(150*x+ph[2]+60*z)))
    ear=(np.abs(x)>.066)&(z>.075)&(z<.16)&(y>-.02)&(y<.045)
    if not ears:   # hair over the ears: press them flat, then grow the hair over them
        big=smooth(((np.abs(x)>.060)&(z>.065)&(z<.17)&(y>-.03)&(y<.055)&w).astype(float),2).clip(0,1); b.v=b.v+(smooth(b.v,60)-b.v)*big[:,None]; n=normals(smooth(b.v,6)); ear=ear&False
    m=np.where(w&~ear,ed,0); m=smooth(m.astype(float),1)
    b.v=b.v+n*(m*d)[:,None]
def blob(b,c,r,bone='head',R=np.eye(3),n=16):
    H=np.linalg.inv(b.r[IX[bone]]); k=(b.v0 if hasattr(b,'v0') else b.v)[:,2].max()-b.rh('head')[2]; k/=.155; v,f=ellipsoid(b.rh('head')+np.array(c)*k,np.array(r)*k,n,R); b.extra.append((v@H[:3,:3].T+H[:3,3],f,bone))
def tube(b,pts,rad,bone='head'):
    "a lock of hair: spheres swept along a polyline"
    P=np.array(pts,float); r=np.array(rad,float); t=np.linspace(0,len(P)-1,26)
    for u in t: i=min(int(u),len(P)-2); f=u-i; blob(b,P[i]*(1-f)+P[i+1]*f,[r[i]*(1-f)+r[i+1]*f]*3,bone,n=9)
def curlcap(b,amt=.018,r0=.012,r1=.018,gap=.017,nape=.03,front=0,seed=3):
    hd=b.rh('head'); top=b.v[:,2].max(); k=(top-hd[2])/.155; x,y,z=((b.v-[hd[0],hd[1],top])/k).T; z=-z
    yb=st(-.06,.03,y); line=.05+front*(1-yb)+yb*.075+st(.035,.085,y)*(.045+nape); idx=np.flatnonzero((b.wsum('head','neck')>.8)&(z<line)&~((np.abs(x)>.066)&(z>.08)))
    n=normals(smooth(b.v,6)); rng=np.random.default_rng(seed); pick=[]; H=np.linalg.inv(b.r[IX['head']])
    for i in rng.permutation(idx):
        if all(((b.v[i]-b.v[j])**2).sum()>(gap*k)**2 for j in pick): pick.append(i)
    V=[];Fs=[];m=0
    for i in pick:
        v,f=ellipsoid(b.v[i]+n[i]*amt*k*rng.uniform(.5,1.05),[k*rng.uniform(r0,r1)]*3,7); V.append(v);Fs.append(f+m);m+=len(v)
    V=np.vstack(V); b.extra.append((V@H[:3,:3].T+H[:3,3],np.vstack(Fs),'head'))
    b.v=b.v+n*(smooth(np.isin(np.arange(len(b.v)),idx).astype(float),2)*amt*.6*k)[:,None]
def curtain(b,zend,off=.016,flare=.0,open_=62,start=.05,under=0,asym=0,wave=0):
    """hair that hangs: head sections from the crown down to zend (below the head joint +, m), open at the face. asym>0: his/her left side tucked behind the ear"""
    hd=b.rh('head'); top=b.v[:,2].max(); k=(top-hd[2])/.155; hs=b.wsum('head')>.6; Z=np.linspace(start,.155+zend,14); N=44; a0=np.radians(open_); ang=np.linspace(-np.pi/2+a0,1.5*np.pi-a0,N); R=[]
    for z in Z: 
        s=hs&(np.abs((top-b.v[:,2])/k-z)<.012)&(np.abs(b.v[:,0]-hd[0])/k<.080); q=(b.v[s][:,:2]-hd[:2])/k
        R.append(section(q-[0,.01],ang) if len(q)>20 else R[-1])
    R=np.array(R); 
    for i in range(1,len(R)): R[i]=np.maximum(R[i],R[i-1]*(1-.012*0))
    u=np.linspace(0,1,14)[:,None]; R=np.minimum(R,.108)+off*st(-.02,.35,u)+flare*u**2-under*st(.8,1,u)
    if wave: R=R+wave*np.sin(u*13+3*np.sin(ang*2)[None])*u**.5
    if asym: R-=st(0,.6,np.sign(asym)*np.cos(ang))[None]*abs(asym)*st(.15,.8,u)
    V=[]
    for inner in (0,1):
        for i,z in enumerate(Z): r=R[i]-inner*.022; V.append(np.c_[hd[0]+k*r*np.cos(ang),hd[1]+k*(.01+r*np.sin(ang)),np.full(N,top-k*z)])
    V=np.vstack(V); f=[]; g=lambda s,i,j:s*14*N+i*N+j
    for i in range(13):
        for j in range(N-1):
            for s in (0,1): f+=[[g(s,i,j),g(s,i,j+1),g(s,i+1,j)],[g(s,i,j+1),g(s,i+1,j+1),g(s,i+1,j)]]
    for j in range(N-1): f+=[[g(0,13,j),g(0,13,j+1),g(1,13,j)],[g(0,13,j+1),g(1,13,j+1),g(1,13,j)]]
    for i in range(13):
        for j in (0,N-1): f+=[[g(0,i,j),g(0,i+1,j),g(1,i,j)],[g(0,i+1,j),g(1,i+1,j),g(1,i,j)]]
    H=np.linalg.inv(b.r[IX['head']]); b.extra.append((V@H[:3,:3].T+H[:3,3],np.array(f),'head'))
def lucas_hair(b):
    "centre-parted curtain fringe over the top of the ears, lifted at the roots; layered back, the tips break the outline (a smooth outline reads as a cap)"
    scalp(b,lambda u,y,x:.005+.019*st(0,.55,u)*(1-.45*st(.03,.09,y)*(1-st(.3,.8,u)))-.010*np.exp(-(x/.012)**2)*st(.02,-.05,y)+.008*st(.02,-.05,y)*st(.55,.95,u),side=.012,nape=.028,front=.004,edge=.022,wob=.12,seed=2)
    for s in (1,-1):
        tube(b,[(s*.012,-.080,.146),(s*.042,-.092,.130),(s*.066,-.084,.092),(s*.076,-.064,.056),(s*.076,-.050,.034)],[.012,.015,.012,.007,.002])
        tube(b,[(s*.010,-.060,.160),(s*.040,-.070,.152),(s*.066,-.060,.120),(s*.080,-.036,.076)],[.010,.014,.012,.003])
    rng=np.random.default_rng(4)
    for a in np.linspace(-1.5,1.5,13):       # locks from ear to ear round the back: root on the bulge, tip at the nape
        x,y=np.sin(a),np.cos(a); t=rng.uniform(-.014,.014); o=rng.uniform(-.004,.006)
        tube(b,[(.074*x,.010+.080*y,.088+t),(.079*x,.012+(.084+o)*y,.050+t),((.074+o)*x,.012+(.078+o)*y,.018+t),((.071+o)*x,.014+(.075+o)*y,.000+t)],[.009,.0105,.008,.003])
    for a,h in ((-1.1,.0),(-.45,.004),(.2,.0),(.7,.005),(1.3,.0)):   # crown: short pieces that lift off the head
        q,c=np.sin(a),np.cos(a); tube(b,[(.022*q,.015+.026*c,.160+h),(.050*q,.018+.060*c,.158+h),(.070*q,.018+.080*c,.134),(.074*q,.018+.084*c,.108)],[.009,.012,.009,.004])
# ---- the cast -------------------------------------------------------------------------------
def lucas(sit=0,coat=1):
    b=body('lucas',1.775); b.v0=b.v.copy()
    lucas_hair(b)
    suit(b); jacket(b,length=-.0 if sit else .165); return b
def hale(sit=0):
    b=body('bigman',1.80); scalp(b,lambda u,y,x:.006+.017*st(0,.5,u)+.006*st(0,.06,y),front=-.012,nape=.026,wob=.03)
    suit(b,torso=.02,pad=.02); jacket(b,length=0 if sit else .175,waist=.2,ease=.012); return b
def logan(sit=0):
    b=body('man',1.80); scalp(b,lambda u,y,x:.005+.018*st(.1,.6,u)*(1+.5*st(-.03,.0,x)),nape=.02); suit(b); jacket(b,length=0 if sit else .165); return b
def ethan(free=0):
    b=body('ethan',1.72); curlcap(b)
    if free: suit(b,torso=.018,pad=.0,collar=0); jacket(b,length=.10,flare=.0,waist=.3,ease=.014)
    else: jumpsuit(b)
    return b
def jumpsuit(b,loose=.024):
    suit(b,torso=loose,sleeve=loose,leg=.028,pad=0,collar=0,shoe=1,cuff=2)
def devin(sit=0):
    b=body('ethan',1.69); curlcap(b,amt=.024,r0=.014,r1=.022,gap=.02,nape=.035); suit(b,torso=.014,sleeve=.012,pad=0,collar=1); jacket(b,length=.09,flare=0,waist=.4); return b
def morrow(sit=0,tail=0):
    "smooth hair tied low at the nape: a trial lawyer's ponytail, not a girl's"
    b=body('morrow',1.70); scalp(b,lambda u,y,x:.006+.012*st(.25,1,u)*st(-.10,-.03,y)+.007*st(-.035,.02,y)*st(.8,.0,u)+.006*st(.0,.06,y),nape=.02,front=-.004,side=.085,edge=.045,ears=0)
    for q in (-1,1): blob(b,(q*.054,.008,.050),(.028,.056,.068))   # hair swept back over the ears: no cap edge at the temples from the front
    blob(b,(0,.094,.004),(.020,.018,.018))
    if tail: tube(b,[(0,.094,.006),(tail*.034,.096,-.018),(tail*.064,.066,-.060),(tail*.086,.024,-.100),(tail*.094,-.03,-.140),(tail*.090,-.07,-.19)],[.015,.024,.031,.031,.024,.007])
    else: tube(b,[(0,.094,.006),(0,.114,-.012),(0,.124,-.060),(0,.122,-.115),(0,.114,-.160)],[.014,.021,.024,.018,.005])
    suit(b,torso=.012,sleeve=.010,leg=.016,pad=.004); jacket(b,length=0 if sit else .12,waist=.75,flare=.01,ease=.010); return b
def rachel(sit=0):
    b=body('rachel',1.66); scalp(b,lambda u,y,x:.010+.012*st(0,.5,u),side=.02,nape=.03,ears=0); curtain(b,.048,off=.017,flare=.006,open_=60,start=.02,under=.010,asym=.012)
    suit(b,torso=.012,sleeve=.010,leg=.014,pad=.004,collar=0); return b
def whitlock(sit=0):
    b=body('woman',1.67); scalp(b,lambda u,y,x:.008+.024*st(0,1,u)*(1+.3*st(-.02,.02,x))+.006*st(.0,.06,y),nape=.012,front=.004,side=.05,edge=.022,wob=.08,ears=0); suit(b,torso=.010,sleeve=.008,leg=.0,pad=.0); jacket(b,length=.12,waist=.8,flare=.006,ease=.010)
    jacket(b,length=.43,waist=1,flare=-.012,ease=.012); return b
def rosa():
    b=body('woman',1.62); curlcap(b,amt=.015,r0=.009,r1=.013,gap=.013,nape=.04,front=-.008)
    for q in (-1,1): blob(b,(q*.054,.012,.056),(.026,.050,.064))   # over the ears, gathered in a low bun: no cap edge
    blob(b,(0,.112,.030),(.036,.030,.034)); suit(b,torso=.018,sleeve=.018,leg=.02,pad=.0); jacket(b,length=.05,waist=.4,flare=0); return b
def jade():
    b=body('woman',1.64); curlcap(b,amt=.042,r0=.014,r1=.021,gap=.018,nape=.045); suit(b,torso=.012,sleeve=.012,leg=.014,pad=.004); jacket(b,length=.12,waist=.7,flare=.004); return b
def bailiff():
    b=body('man',1.80); scalp(b,lambda u,y,x:.004+.008*st(.5,.8,u),nape=.0); suit(b,torso=.014,sleeve=.016,leg=.022,pad=.004); jacket(b,length=.03,waist=.6,flare=0)
    prop(b,(-.190,.0,-.03),(.035,.065,.15),'root'); prop(b,(.185,.02,.015),(.030,.07,.08),'root'); prop(b,(0,.0,.045),(.37,.27,.045),'root')
    return b
def sister():
    b=body('woman',1.65); scalp(b,lambda u,y,x:.010+.010*u,side=.03,nape=.03,ears=0); curtain(b,.17,off=.016,flare=.012,open_=58,start=.02,under=.012)
    suit(b,torso=.012,sleeve=.012,leg=0,pad=0); jacket(b,length=.10,waist=.6,flare=.006); jacket(b,length=.36,waist=1,flare=.02,ease=.012); return b
def judge(sit=1):
    b=body('bigman',1.74); scalp(b,lambda u,y,x:.004+.006*st(.0,.05,y)*(1-st(.6,1,u)),nape=.02,front=-.05); suit(b,torso=.045,sleeve=.040,pad=.02,leg=.05); jacket(b,length=0,waist=0,ease=.05); return b
def prop(b,c,sz,bone,R=np.eye(3)):
    "a box in the rest pose, offset from the bone's joint"
    from scenes import box
    v,f=box(b.rh(bone)+np.array(c),np.array(sz),R); H=np.linalg.inv(b.r[IX[bone]]); b.extra.append((v@H[:3,:3].T+H[:3,3],f,bone))
# ---- poses ----------------------------------------------------------------------------------
def clasp_front(b,z=-.02):
    "standing, one hand over the other wrist in front"
    r=b.h('root'); 
    for sd,s,w,f in (('.L',1,[.055,-.215,z],[-.8,-.25,-.55]),('.R',-1,[-.045,-.235,z+.02],[.8,-.2,-.55])):
        b.ik('upperarm01'+sd,'lowerarm01'+sd,'wrist'+sd,r+w,[s*.7,.45,-.4]); b.hand(sd,f,[0,-1,.25],(18,30,18),.7)
def Rz(deg): return rotv([0,0,1],np.radians(deg))
def droop(b,deg):
    for sd,s in (('.L',1),('.R',-1)): b.rot('clavicle'+sd,rotv([0,1,0],np.radians(deg*s)))
def stand(b,arms=(.13,.05),feet=.0,curl=(22,38,22),look=0,weight=0):
    b.move(-b.h('root')); droop(b,5)
    for sd,s in (('.L',1),('.R',-1)):
        b.aim('upperleg01'+sd,'lowerleg01'+sd,[s*(.0+feet),-.02,-1]); b.aim('lowerleg01'+sd,'foot'+sd,[s*(.0+feet),.04,-1]); 
        b.rot('foot'+sd,b.r[IX['foot'+sd]][:3,:3]@np.linalg.inv(b.T[IX['foot'+sd]][:3,:3])); b.rot('foot'+sd,Rz(s*3))
        b.aim('upperarm01'+sd,'lowerarm01'+sd,[s*arms[0],arms[1],-1]); b.aim('lowerarm01'+sd,'wrist'+sd,[-s*.0,-.17,-1]); b.hand(sd,[-s*.05,-.14,-1],[s*1,-.45,0],curl,.7)
    if look: b.rot('neck02',Rz(look*.4)); b.rot('head',Rz(look*.6))
def ground(b,x,y,z=0,face=0):
    "face: 0 = toward -y, degrees counter-clockwise"
    b.turn(Rz(face)); v,_=b.posed(); b.move([x,y,z-v[:,2].min()])
def world(x,y,face,v): return np.array([x,y,0])+Rz(face)@np.asarray(v,float)
