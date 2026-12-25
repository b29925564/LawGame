from cloth import *
def scale(b,k):
    b.v*=k; b.r[:,:3,3]*=k; b.T=b.r.copy(); b.k*=k
def body(name,h):
    """h = standing height without shoes or hair, metres"""
    b=Body(name); scale(b,h/(b.v[:,2].max()-b.v[:,2].min())); return b
WARDROBE=dict(np.load(os.path.join(HERE,'wardrobe.npz'))) if os.path.exists(os.path.join(HERE,'wardrobe.npz')) else None
SUIT,DBL,FSUIT,FDBL='male_elegantsuit01','toigo_male_double-breasted_suit','toigo_female_suit','toigo_female_double-breasted_suit'
FSKIRT,WORK,FIELD,TEE,SHOE,PUMP='female_elegantsuit01','male_casualsuit01','male_casualsuit05','male_casualsuit06','shoes01','shoes05'
def wear(b,outfit,shoe=SHOE,hem=0):
    "real tailored clothes (CC0, make_wardrobe.py) over the body, moved by the same bones"
    foot=b.wsum('foot','toe')>.5
    for f in ('outfit_'+outfit,'shoes_'+shoe):
        W=np.zeros((len(WARDROBE[f+'|w']),len(L))); np.put_along_axis(W,WARDROBE[f+'|i'].astype(int),WARDROBE[f+'|w'].astype(float),1); W/=W.sum(1,keepdims=True)
        v=WARDROBE[f'{f}|{b.name}|v']*b.k; t=WARDROBE[f+'|f'].astype(int)
        if outfit in (FSUIT,FDBL) and f.startswith('outfit'): v=tailor(b,v,W)
        if hem and f.startswith('outfit'): v=short(b,v,t,W,hem)
        if f=='shoes_'+PUMP: v=court_shoe(b,v)
        b.extra.append((v,t,W)); b.real.append(v)
        h=np.zeros(len(b.v),bool); h[WARDROBE[f+'|hide']]=True; b.hide|=h&foot&(b.wsum('toe')>.02 if shoe==PUMP else True) if f.startswith('shoes') else h&~(b.wsum('head')>.3)
    return b
def tailor(b,v,W):
    "women's jackets: sleeves cut a little wider than the arm down to the cuff, the skirt of the jacket closer to the hip"
    v=v.copy(); arm=W[:,[i for i,l in enumerate(L) if l.startswith(('lowerarm','upperarm','wrist'))]].sum(1)
    for sd in ('.L','.R'):
        A,B=b.rh('upperarm01'+sd),b.rh('wrist'+sd); t=((v-A)@(B-A))/((B-A)@(B-A)); m=(arm>.5)&((v[:,0]>0)==(sd=='.L')); r=v-(A+t[:,None]*(B-A)); r/=np.linalg.norm(r,axis=1,keepdims=True).clip(1e-6)
        v[m]+=r[m]*(.004+.010*st(.25,.95,t[m]))[:,None]
    zr=b.rh('root')[2]; k=1-.07*st(zr+.06,zr-.10,v[:,2])*(arm<.3); v[:,0]*=k; return v
def short(b,v,t,W,hem):
    "a short jacket: everything of the jacket below the waist is drawn up, the hem ends `hem` higher; the trousers stay"
    n=len(v); l=np.arange(n); e=np.r_[t[:,[0,1]],t[:,[1,2]]]
    while 1:   # connected pieces
        m=l.copy(); np.minimum.at(m,e[:,0],l[e[:,1]]); np.minimum.at(m,e[:,1],l[e[:,0]])
        if (m==l).all(): break
        l=m
    leg=[i for i in np.unique(l) if v[l==i][:,2].min()<-.3*b.k]; arm=W[:,[i for i,q in enumerate(L) if q.startswith(('lowerarm','wrist','finger'))]].sum(1)
    m=~np.isin(l,leg)&(arm<.3)&(np.abs(v[:,0])<.32*b.k); z0,z1=v[m][:,2].min(),b.rh('root')[2]+.22*b.k; v=v.copy(); q=m&(v[:,2]<z1); v[q,2]=z1-(z1-v[q,2])*(z1-z0-hem)/(z1-z0); return v
HEEL=.040
def court_shoe(b,v):
    "a low court shoe: narrow toe, cut low, a small block heel; stance() tips the foot so that the ball and the heel both touch the floor"
    v=v.copy(); b.heel=HEEL; z0=v[:,2].min()
    for sd,s in (('.L',1),('.R',-1)):
        m=(v[:,0]>0)==(s>0); q=v[m]; a=b.rh('foot'+sd); d=nrm((b.rh('toe2-1'+sd)-a)*[1,1,0]); n=np.array([-d[1],d[0],0]); y=(q-a)@d; x=(q-a)@n; c=np.median(x); y0,y1=y.min(),y.max(); t=(y-y0)/(y1-y0)
        w=.90-.34*st(.55,1.02,t); q=q+n*((x-c)*(w-1))[:,None]; q[:,2]=z0+(q[:,2]-z0)*(.92-.20*st(.35,.75,t)); q=q+d*(.012*st(.75,1,t))[:,None]; v[m]=q
        back=q[t<.25]; h=back.mean(0); p0=a+d*(y0+.030)+n*c; th=np.arcsin(HEEL/.17); H=np.linalg.inv(b.r[IX['foot'+sd]]); V=[]; N=16
        for zz,r in ((.012,.023),(-HEEL*.97,.015)):
            for u in np.linspace(0,2*np.pi,N,endpoint=False): e=p0+n*r*np.cos(u)+d*(r*np.sin(u)); e[2]=z0; off=np.array([0,0,zz]); off=off*np.cos(th)+d*(off[2]*-np.sin(th)); V.append(e+off)
        V=np.array(V+[np.mean(V[N:],0)]); f=[[i,(i+1)%N,N+i] for i in range(N)]+[[(i+1)%N,N+(i+1)%N,N+i] for i in range(N)]+[[N+i,N+(i+1)%N,2*N] for i in range(N)]; b.extra.append((V@H[:3,:3].T+H[:3,3],np.array(f),'foot'+sd))
    return v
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
    b.hairy=getattr(b,'hairy',False)|(np.linalg.norm(n*(m*d)[:,None],axis=1)>.0035)   # which skin the hair covers (cards.labels)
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
    b.hairy=getattr(b,'hairy',False)|np.isin(np.arange(len(b.v)),idx)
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
# ---- people on chairs: a real suit, not a blown-up body; the head a little smaller, the shoulders padded (designer, 12-25: they read as children) ----
def headk(b,k=.92):
    "smaller head, scaled about the top of the neck; hair and what hangs on the head go with it"
    c=b.rh('head'); w=smooth(b.wsum('head','eye'),2).clip(0,1)[:,None]; b.v=c+(b.v-c)*(1-(1-k)*w)
    b.extra=[((v*k if isinstance(q,str) and q=='head' else v),f,q) for v,f,q in b.extra]
def pads(b,out=.022,up=.014,r=.085):
    for i,(v,f,W) in enumerate(b.extra):
        if isinstance(W,str) or not any(v is q for q in b.real): continue
        n=v.copy()
        for sd,s in (('.L',1),('.R',-1)):
            j=b.rh('upperarm01'+sd); d=np.linalg.norm((v-j-[0,0,.03])*[1,.8,1.2],axis=1); w=np.exp(-(d/r)**2)[:,None]; n+=w*np.array([s*out,0,up])
        b.real=[n if q is v else q for q in b.real]; b.extra[i]=(n,f,W)
def neckw(b,k=1.07):
    "a grown man's neck: a little thicker"
    w=smooth((b.wsum('neck')),3).clip(0,1)[:,None]; a=b.rh('neck01'); h_=b.rh('head'); t=((b.v[:,2]-a[2])/(h_[2]-a[2])).clip(-.5,1.5)[:,None]; ax=a+(h_-a)*t; d=(b.v-ax)*[1,1,0]; b.v=b.v+d*(k-1)*w
def seat_cut(b,at=.02):
    "sitting on the skirt of the jacket: what hangs below the hips is under him, so it is left out (it would stand off the back as a tail)"
    v,f,W=next(e for e in b.extra if any(e[0] is q for q in b.real)); n=len(v); l=np.arange(n); e=np.r_[f[:,[0,1]],f[:,[1,2]]]
    while 1:
        m=l.copy(); np.minimum.at(m,e[:,0],l[e[:,1]]); np.minimum.at(m,e[:,1],l[e[:,0]])
        if (m==l).all(): break
        l=m
    leg=[i for i in np.unique(l) if v[l==i][:,2].min()<-.3*b.k]; arm_=W[:,[i for i,q in enumerate(L) if q.startswith(('lowerarm','wrist','finger'))]].sum(1); low=~np.isin(l,leg)&(arm_<.3)&(v[:,2]<b.rh('root')[2]+at)
    i=next(i for i,q in enumerate(b.extra) if q[0] is v); b.extra[i]=(v,f[~low[f].any(1)],W)
def lucas_hair(b,seed=4,h=1.2,bk=.45):
    "side parting, height over the forehead falling to the crown, loose tips; short, tapered nape (no flat top, no cap edge)"
    scalp(b,lambda u,y,x:.004+.020*st(0,.6,u)*(1-(1-bk)*st(.02,.08,y))+.008*st(.0,-.06,y)*st(.4,.95,u),side=.0,nape=-.012,front=.004,edge=.026,wob=.08,seed=2)
    rng=np.random.default_rng(seed)
    for x0,y0,ln,lift in ((-.052,-.046,.060,.010),(-.032,-.060,.072,.018),(-.008,-.066,.080,.023),(.016,-.066,.076,.019),(.038,-.056,.064,.012),(.056,-.038,.050,.006)):
        j=rng.uniform(-.006,.006,3); tube(b,[(x0,y0-.004,.120),(x0*1.02+j[0],y0-.014+j[1],.136+lift*.6*h),(x0*.98+j[2],y0+ln*.5,.151+lift*h),(x0*.9,y0+ln*1.25,.153+lift*.2*h+j[1]*.5)],[.006,.011,.012,.003])
    for a,r,up in ((-1.0,.052,.003),(-.5,.060,.006),(0,.058,.001),(.45,.060,.007),(1.0,.055,.003)):
        q,c=np.sin(a),np.cos(a); tube(b,[(.4*r*q,.010+.4*r*c,.156),(r*.8*q,.012+r*.85*c,.146+up*h),(r*1.10*q,.014+r*1.22*c,.118+up*h),(r*1.2*q,.014+r*1.32*c,.094)],[.008,.011,.009,.002])
def seat(b,outfit,shoe=SHOE,head=.92,out=.022,up=.014,cut=.02):
    wear(b,outfit,shoe); seat_cut(b,cut); b.hide&=~(b.wsum('pelvis','root','spine','upperleg')>.5); headk(b,head); pads(b,out,up); return b
# ---- Lucas is the fox of his portrait (src/ui/cast/lucas), also in the scenes (user, 12-25) ----
THROAT,PALE,DARK,CHEEK,TOP,EAR,NAPE,PHONE,ON=2,4,6,9,10,11,12,13,16   # dress.py: how each face of the fox prints; ON, 2*ON, 3*ON: laid on the skin, one over the other
def fox(b,mood='plain'):
    """the human head out, a low-poly fox head on the same bone, after his portrait (tools/lucas/plain.svg); sizes in metres about the head joint of a head .155 high.
    Every face says what it is, dress.py picks the ink: the half of the face turned to us is light, the other one dark"""
    b.hide|=b.wsum('head','eye')>.5; hd=b.rh('head'); k=(b.v0[:,2].max()-hd[2])/.155; H=np.linalg.inv(b.r[IX['head']])
    def add(v,f,kind):
        v=np.asarray(v,float); f=np.array(f); far=(v[f].mean(1)[:,0]<0)*64; v=v*k+hd; b.extra.append((v@H[:3,:3].T+H[:3,3],f,'head')); b.fur=getattr(b,'fur',[])+[(len(b.extra)-1,np.broadcast_to(kind,len(f))+far)]
    # rings from the back of the head to the nose: y, half width and height of the crown, the cheek, the jaw. Widest at the eyes, then in to a narrow muzzle
    R=[(.098,.030,.105,.050,.050,.020,.010),(.070,.050,.142,.080,.046,.028,-.030),(.022,.050,.160,.104,.036,.026,-.060),(-.030,.046,.156,.116,.032,.024,-.068),(-.080,.034,.128,.084,.012,.022,-.070),(-.118,.022,.078,.050,-.008,.019,-.069),(-.175,.014,.030,.028,-.026,.014,-.064),(-.205,.011,.004,.019,-.030,.010,-.058)]
    V=[]
    for y,a,za,c,zc,j,zj in R: V+=[(0,y,za+.004),(a,y,za),((a+c)*.54,y,za*.62+zc*.38),(c,y,zc),(c*.46+j*.54,y,zc*.42+zj*.58),(j,y,zj),(0,y,zj-.004),(-j,y,zj),(-c*.46-j*.54,y,zc*.42+zj*.58),(-c,y,zc),(-(a+c)*.54,y,za*.62+zc*.38),(-a,y,za)]
    n=12; f=[]
    for i in range(len(R)-1):
        for m in range(n):
            o=(m+1)%n; A,B,C,E=i*n+m,i*n+o,(i+1)*n+m,(i+1)*n+o; f+=[[A,C,B],[B,C,E]] if m<6 else [[A,E,B],[A,C,E]]
    for i,s in ((0,1),(len(R)-1,-1)): V.append((0,R[i][0]+.004*s,(R[i][2]+R[i][6])/2)); f+=[[len(V)-1,i*n+m,i*n+(m+1)%n][::s] for m in range(n)]
    V=np.array(V); f=np.array(f); T=V[f]
    def front(x,z,out):   # the point of the face straight behind (x, z) of the portrait
        d=lambda p,q:(q[:,0]-p[:,0])*(z-p[:,2])-(q[:,2]-p[:,2])*(x-p[:,0]); w=np.stack([d(T[:,1],T[:,2]),d(T[:,2],T[:,0]),d(T[:,0],T[:,1])],1); g=w.sum(1); w=w/np.where(abs(g)<1e-9,1,g)[:,None]; ok=(w>-1e-6).all(1)&(abs(g)>1e-9); return x,(w*T[:,:,1]).sum(1)[ok].min()-out,z
    F=T
    for _ in range(5): a_,b_,c_=F[:,0],F[:,1],F[:,2]; ab,bc,ca=(a_+b_)/2,(b_+c_)/2,(c_+a_)/2; F=np.concatenate([np.stack(t,1) for t in ((a_,ab,ca),(ab,b_,bc),(ca,bc,c_),(ab,bc,ca))])
    x,y,z=F.mean(1).T; x=abs(x); top=np.interp(x,[.013,.020,.032,.074,.116],[-.036,-.020,.016,.040,.034]); pale=(z<top)&(y<.020-(.034-z)*1.15)   # the pale cheek: from its tip in to the muzzle, behind it cut on the slant
    add(F.reshape(-1,3),np.arange(len(F)*3).reshape(-1,3),np.where(pale,CHEEK,np.where(y>.034,NAPE,TOP)))
    v,g=ellipsoid([0,-.208,-.014],[.017,.015,.013],9); add(v,g,DARK)   # the nose; what lies on the skin is wound outwards: dress.py leaves it out when it faces away
    c=(b.rh('neck01')-hd)/k; v,g=ellipsoid([0,c[1]*.5-.012,c[2]*.5-.012],[.052,.052,abs(c[2])*.5+.026],10); add(v,g,THROAT)   # the human jaw is out: without this one looks down into the neck and sees the collar behind
    P=lambda q:[((404-u)*.00044,.160-(w-268)*.00044) for u,w in q]   # from the drawing
    lid,brow,mouth={'plain':(6,0,0),'hard':(-4,1,-5)}[mood]
    for s in (1,-1):   # ears: a broad wedge, dark inside with an edge; eyes, pupils and brows as on the portrait
        o,i_,bk,tip=(s*.096,-.012,.088),(s*.018,-.034,.154),(s*.060,.062,.130),(s*.106,.004,.244); add([o,i_,bk,tip],[[0,2,3],[1,3,2],[0,1,2],[0,1,3]],[TOP,TOP,TOP,EAR])
        c=np.mean([o,i_,tip],0); add([c+(np.array(p)-c)*.66+[0,-.004,0] for p in (o,i_,tip)],[[0,1,2][::s]],DARK+ON)
        q4=lambda q,out,kind,at=front: add([at(s*x_,z_,out) for x_,z_ in P(q)],[[0,3,1][::s],[1,3,2][::s]],kind)
        eye=[(203,480+lid),(377,512-lid),(359,576),(266,576)]; c=np.array([front(s*x_,z_,0) for x_,z_ in P(eye)]); w=np.linalg.lstsq(np.c_[c[:,0],c[:,2],np.ones(4)],c[:,1],rcond=None)[0]; flat=lambda x_,z_,out: (x_,w@[x_,z_,1]-out,z_)   # one plane, so the pupil stays in the white from every side
        q4(eye,.002,DARK+ON,flat); q4([(240,511),(358,528),(349,562),(280,562)],.004,PALE+2*ON,flat); q4([(290,505),(334,512),(331,572),(298,572)],.006,DARK+3*ON,flat)
        q4([(214,440),(350,466),(353,488),(218,464)] if not brow else [(222,412),(350,470),(353,497),(226,440)],.002,DARK+ON)
        q4([(352,713-mouth),(404,713),(404,725),(352,725-mouth)],.003,DARK+ON)   # the mouth, short and flat
# ---- the cast -------------------------------------------------------------------------------
def lucas(sit=0):
    b=body('lucas',1.775); b.v0=b.v.copy()
    fox(b); neckw(b,1.08)
    if sit: return seat(b,SUIT)
    wear(b,SUIT); headk(b,.94); return b
def hale(sit=0):
    b=body('bigman',1.80); scalp(b,lambda u,y,x:.006+.017*st(0,.5,u)+.006*st(0,.06,y),front=-.012,nape=.026,wob=.03)
    if not sit: return wear(b,DBL)
    return seat(b,DBL,head=.95,out=.014,up=.010)
def logan(sit=0):
    b=body('man',1.80); scalp(b,lambda u,y,x:.005+.018*st(.1,.6,u)*(1+.5*st(-.03,.0,x)),nape=.02); return wear(b,SUIT)
def ethan(free=0):
    b=body('ethan',1.72); curlcap(b)
    if free: return wear(b,SUIT)
    jumpsuit(b); return b
def jumpsuit(b,loose=.024):
    suit(b,torso=loose,sleeve=loose,leg=.028,pad=0,collar=0,shoe=1,cuff=2)
def devin(sit=0):
    b=body('ethan',1.69); curlcap(b,amt=.024,r0=.014,r1=.022,gap=.02,nape=.035); return wear(b,FIELD)
def morrow(sit=0,tail=0):
    "smooth hair tied low at the nape: a trial lawyer's ponytail, not a girl's"
    b=body('morrow',1.70); scalp(b,lambda u,y,x:.006+.012*st(.25,1,u)*st(-.10,-.03,y)+.007*st(-.035,.02,y)*st(.8,.0,u)+.006*st(.0,.06,y),nape=.02,front=-.004,side=.085,edge=.045,ears=0)
    for q in (-1,1): blob(b,(q*.054,.008,.050),(.028,.056,.068))   # hair swept back over the ears: no cap edge at the temples from the front
    if sit:   # low and short, close to the neck
        blob(b,(0,.086,-.012),(.024,.018,.018))
        if tail: tube(b,[(0,.086,-.012),(tail*.036,.086,-.034),(tail*.066,.058,-.066),(tail*.080,.020,-.100),(tail*.084,-.020,-.140)],[.018,.024,.024,.020,.006])
        else: tube(b,[(0,.086,-.010),(0,.102,-.034),(0,.106,-.076),(0,.098,-.128)],[.018,.022,.021,.006])
        return seat(b,FDBL,PUMP,out=-.008,up=.002)
    blob(b,(0,.094,.004),(.020,.018,.018))
    if tail: tube(b,[(0,.094,.006),(tail*.034,.096,-.018),(tail*.064,.066,-.060),(tail*.086,.024,-.100),(tail*.094,-.03,-.140),(tail*.090,-.07,-.19)],[.015,.024,.031,.031,.024,.007])
    else: tube(b,[(0,.094,.006),(0,.114,-.012),(0,.124,-.060),(0,.122,-.115),(0,.114,-.160)],[.014,.021,.024,.018,.005])
    return wear(b,FDBL,PUMP)
def rachel(sit=0):
    b=body('rachel',1.66); scalp(b,lambda u,y,x:.010+.012*st(0,.5,u),side=.02,nape=.03,ears=0); curtain(b,.048,off=.017,flare=.006,open_=60,start=.02,under=.010,asym=.012)
    if sit is None: return wear(b,FDBL,PUMP)   # on her feet in the gallery (epilogue)
    return seat(b,FDBL,PUMP,out=-.008,up=.002)
def whitlock(sit=0):
    b=body('woman',1.67); scalp(b,lambda u,y,x:.008+.024*st(0,1,u)*(1+.3*st(-.02,.02,x))+.006*st(.0,.06,y),nape=.012,front=.004,side=.05,edge=.022,wob=.08,ears=0); return wear(b,FSUIT,PUMP)
def rosa():
    b=body('woman',1.62); curlcap(b,amt=.015,r0=.009,r1=.013,gap=.013,nape=.04,front=-.008)
    for q in (-1,1): blob(b,(q*.054,.012,.056),(.026,.050,.064))   # over the ears, gathered in a low bun: no cap edge
    blob(b,(0,.112,.030),(.036,.030,.034)); return wear(b,FDBL,SHOE,hem=.10)   # an investigator: trousers, flat shoes, a short jacket
def jade():
    b=body('woman',1.64); curlcap(b,amt=.042,r0=.014,r1=.021,gap=.018,nape=.045); return wear(b,FDBL,PUMP)
def bailiff():
    b=body('man',1.80); scalp(b,lambda u,y,x:.004+.008*st(.5,.8,u),nape=.0); wear(b,WORK)
    prop(b,(-.190,.0,-.03),(.035,.065,.15),'root'); prop(b,(.185,.02,.015),(.030,.07,.08),'root'); prop(b,(0,.0,.045),(.37,.27,.045),'root')
    return b
def sister():
    b=body('woman',1.65); scalp(b,lambda u,y,x:.010+.010*u,side=.03,nape=.03,ears=0); curtain(b,.17,off=.016,flare=.012,open_=58,start=.02,under=.012)
    return wear(b,FSUIT,PUMP)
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
def stance(b,lead=1,shift=.034,step=.10,open_=24,wide=.10,arms=(.12,.06),bend=.17,curl=(24,40,24),look=0,nod=0,turn=5,free=.0):
    """standing the way people do: the weight on one leg (lead 1 = his left), that hip out and up, the other knee loose and the foot turned out,
    shoulders tipped the other way. step = how far forward the free foot is"""
    s=lead; b.move(-b.h('root')); droop(b,5); za=b.h('foot.L')[2]
    b.rot('root',rotv([0,1,0],np.radians(-3.2*s))); b.rot('root',Rz(-turn*s)); b.rot('spine05',rotv([0,1,0],np.radians(2.4*s))); b.rot('spine03',rotv([0,1,0],np.radians(3.0*s))); b.rot('spine02',Rz(turn*1.4*s)); b.rot('neck02',rotv([0,1,0],np.radians(-1.6*s)))
    b.rot('spine05',rotv([1,0,0],np.radians(1.5))); b.move([s*shift,0,-.004])
    for sd,q in (('.L',1),('.R',-1)):
        on=q==s; f0=b.T[IX['foot'+sd]][:3,:3].copy(); b.rot('foot'+sd,b.r[IX['foot'+sd]][:3,:3]@np.linalg.inv(f0))
        x,y,out=(s*.062,.012,7) if on else (q*(wide+.03),-step,open_)
        b.ik('upperleg01'+sd,'lowerleg01'+sd,'foot'+sd,[x,y,za],[q*(.05 if on else .30),-1,0]); b.rot('foot'+sd,b.r[IX['foot'+sd]][:3,:3]@np.linalg.inv(b.T[IX['foot'+sd]][:3,:3])); b.rot('foot'+sd,Rz(q*out))
        if getattr(b,'heel',0):   # on a heel: the foot tips forward, the toes stay flat
            d=nrm((b.h('toe2-1'+sd)-b.h('foot'+sd))*[1,1,0]); ax=np.cross(d,[0,0,1]); th=np.arcsin(b.heel/.17); b.rot('foot'+sd,rotv(ax,-th))
            for k in '12345': b.rot(f'toe{k}-1{sd}',rotv(ax,th))
        a=arms[0]*(1.0 if on else .75); e=bend*(1 if on else 1.5)+free*(not on)
        b.aim('upperarm01'+sd,'lowerarm01'+sd,[q*a,arms[1]*(1 if on else -.4),-1]); b.aim('lowerarm01'+sd,'wrist'+sd,[-q*.04,-e,-1]); b.hand(sd,[-q*.06,-e*.8,-1],[q*1,-.5,0],curl,.7)
    if look: b.rot('neck02',Rz(look*.4)); b.rot('head',Rz(look*.6))
    if nod: b.rot('neck01',rotv([1,0,0],np.radians(nod*.4))); b.rot('head',rotv([1,0,0],np.radians(nod*.6)))
def ground(b,x,y,z=0,face=0):
    "face: 0 = toward -y, degrees counter-clockwise"
    b.turn(Rz(face)); v,_=b.posed(); b.move([x,y,z-v[:,2].min()])
def world(x,y,face,v): return np.array([x,y,0])+Rz(face)@np.asarray(v,float)
