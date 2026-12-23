from body3d import *
def st(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def suit(b,torso=.024,sleeve=.016,leg=.022,pad=.014,hem=.30,cuff=.93,collar=1,shoe=1,wide=0,skirt=None):
    b.v0=b.v.copy(); v=b.v; hand=b.wsum('wrist','finger','metacarpal'); la=b.wsum('lowerarm'); ua=b.wsum('upperarm','shoulder01'); arm=(la+ua+hand).clip(0,1); neck=b.wsum('neck','head','eye')
    lg=b.wsum('upperleg','lowerleg','pelvis'); foot=b.wsum('foot','toe'); tor=(1-arm-neck-lg-foot).clip(0,1)
    zc=b.rh('neck01')[2]; z=v[:,2]
    # calm the anatomy under cloth
    s30=smooth(v,90); s8=smooth(v,10)
    wt=smooth(((tor+lg*st(b.rh('lowerleg01.L')[2],b.rh('upperleg01.L')[2],z)+ua*.4)*(z<zc-.02)).clip(0,1),4)[:,None]; wl=smooth((lg+la+ua).clip(0,1)*(hand+foot<.3),2)[:,None]
    v=v+(s30-v)*wt; v=v+(s8-v)*wl*(1-wt); 
    n=normals(smooth(v,6))
    off=tor*torso+ua*(sleeve+.004)+la*sleeve*1.15
    hz=b.rh('root')[2]-hem*0  # legs below
    crotch=b.rh('upperleg01.L')[2]-.10
    off+=lg*np.where(z>crotch-.04,torso+.004,leg)
    shin=np.maximum(b.along('lowerleg01.L','foot.L'),0) if 0 else (b.rh('lowerleg01.L')[2]-z)/(b.rh('lowerleg01.L')[2]-b.rh('foot.L')[2])
    off+=lg*np.where(shin>0,shin.clip(0,1)*.012,0)
    off*=1-hand.clip(0,1)
    off=smooth(off,2)
    # sharp sleeve and trouser ends
    for sd in ('.L','.R'):
        t=b.along('lowerarm01'+sd,'wrist'+sd); side=(v[:,0]>0)==(sd=='.L'); a=(la+hand>.5)&side; off[a&(t>=cuff)]=np.where(t[a&(t>=cuff)]<cuff+.05,.006,0)
    f=(foot>.5)
    off[f]=0; trou=(lg>.4)&(shin>.8); off[trou]=np.maximum(off[trou],leg+.010); off[neck>.5]=0
    v=v+n*off[:,None]
    # shoulder pads: lift and square the shoulder line
    for sd,sg in (('.L',1),('.R',-1)):
        j=b.rh('upperarm01'+sd); d=np.linalg.norm((v-j-[0,0,.045])*[1,.8,1.3],axis=1); w=np.exp(-(d/.075)**2)*(neck<.5); v=v+w[:,None]*np.array([sg*pad*.8,0,pad*1.3])
    # shoes: no toes, sole and heel
    if shoe: b.v=v; shoes(b)
    b.v=v
    if collar:
        c=b.rh('neck01'); h=b.rh('head'); H=np.linalg.inv(b.r[IX['neck01']]); R=[]; f=[]
        # ring following the neck: sample the neck cross-section
        N=36; ang=np.linspace(0,2*np.pi,N,endpoint=False); rows=[]
        q0=c+(h-c)*.40; sl=(np.abs(b.v[:,2]-q0[2])<.012)&(b.wsum('head')<.7)&(np.abs(b.v[:,0])<.09); base=section(b.v[sl][:,:2]-q0[:2],ang)
        for t,o in ((-.30,.018),(-.1,.013),(.14,.007),(.17,.002)):
            p=c+(h-c)*t; r=base+o*(1-.55*np.clip(np.sin(ang),0,1))
            r=np.array(r); 
            for k in range(3): r=(np.roll(r,1)+r*2+np.roll(r,-1))/4
            tilt=.018*np.sin(ang)   # higher at the nape, lower at the front
            rows.append(np.c_[p[0]+r*np.cos(ang),p[1]+r*np.sin(ang),np.full(N,p[2])+tilt*(t>-.2)])
        V=np.vstack(rows); f=shell(len(rows),N)
        b.extra.append((V@H[:3,:3].T+H[:3,3],np.array(f),'neck01'))
def shell(rows,N):
    f=[]
    for i in range(rows-1):
        for j in range(N): a,b_,k,l=i*N+j,i*N+(j+1)%N,(i+1)*N+j,(i+1)*N+(j+1)%N; f+=[[a,b_,k],[b_,l,k]]
    return np.array(f)
def section(q,ang):
    """radius of the convex outline of the points q (about 0) along each angle"""
    h=cv2.convexHull(q.astype(np.float32))[:,0]; r=[]
    for a in ang:
        d=np.array([np.cos(a),np.sin(a)]); e=np.array([-d[1],d[0]]); best=.03
        for k in range(len(h)):
            p1,p2=h[k],h[(k+1)%len(h)]; s1,s2=p1@e,p2@e
            if (s1<=0)!=(s2<=0): t=s1/(s1-s2); best=max(best,(p1+t*(p2-p1))@d)
        r.append(best)
    return np.array(r)
def near_w(b,V,sel):
    from scipy.spatial import cKDTree
    i=np.flatnonzero(sel); d,j=cKDTree(b.v[i]).query(V,8); w=1/(d+.01); w/=w.sum(1,keepdims=True); W=np.einsum('vk,vkb->vb',w,b.W[i[j]]); keep=np.array([l.startswith(('spine','root','pelvis','clavicle','upperleg')) for l in L]); W=W*keep; return W/W.sum(1,keepdims=True)
def jacket(b,ease=.012,flare=.012,length=.17,waist=.35,n=16):
    """one shell from the armpits to a straight hem; waist 0 = boxy, 1 = follows the body"""
    arm=b.wsum('lowerarm','upperarm','wrist','finger','metacarpal','shoulder')<.25; N=56; ang=np.linspace(0,2*np.pi,N,endpoint=False)
    zr=b.rh('root')[2]; z0=b.rh('upperarm01.L')[2]-.03; z1=zr-length; Z=np.linspace(z0,z1,n); R=[]
    c0=np.array([0,b.v[(np.abs(b.v[:,2]-zr)<.05)&arm,1].mean()])
    for zz in Z: R.append(section(b.v[(np.abs(b.v[:,2]-zz)<.022)&arm][:,:2]-c0,ang))
    R=np.array(R); ih=int(np.argmin(np.abs(Z-(zr-.05)))) if z1<zr-.05 else n-1
    i0=int(np.argmin(np.abs(Z-(z0-.10)))); t=np.linspace(0,1,ih+1-i0)[:,None]; box=R[:ih+1].copy(); box[i0:]=np.maximum(R[i0]*(1-t)+R[ih]*t,R[i0:ih+1]); R[:ih+1]=box*(1-waist)+R[:ih+1]*waist
    for i in range(ih+1,n): R[i]=np.maximum(R[i],R[ih])
    u=np.clip((zr+.05-Z)/(length+.05+1e-6),0,1)[:,None]; R=R+ease*st(0,.35,np.linspace(0,1,n))[:,None]+flare*u
    for k in range(4): R=(np.roll(R,1,1)+2*R+np.roll(R,-1,1))/4; R[1:-1]=(R[:-2]+2*R[1:-1]+R[2:])/4
    V=np.vstack([np.c_[c0[0]+R[i]*np.cos(ang),c0[1]+R[i]*np.sin(ang),np.full(N,Z[i])] for i in range(n)])
    b.extra.append((V,shell(n,N),near_w(b,V,arm)))
def shoes(b,heel=.0,toe=.008,w=.007):
    from scipy.spatial import ConvexHull
    for sd,sg in (('.L',1),('.R',-1)):
        m=(b.wsum('foot','toe')>.5)&(b.v0[:,0]*sg>0); q=b.v0[m]; q=q[q[:,2]<b.rh('foot'+sd)[2]+.01]; c=q.mean(0); d=q-c; q=q+d/np.linalg.norm(d,axis=1,keepdims=True)*w; y0,y1=q[:,1].min(),q[:,1].max(); q[:,1]-=toe*st(y0+.08,y0,q[:,1])
        h=ConvexHull(q); H=np.linalg.inv(b.r[IX['foot'+sd]]); b.extra.append((q@H[:3,:3].T+H[:3,3],h.simplices,'foot'+sd))
def hairmask(b,front=.0,side=.0,back=.0):
    """smooth 0..1 weight on the scalp. Head frame: y back, z up, origin head joint"""
    top=b.v[:,2].max(); hd=b.rh('head'); y=b.v[:,1]-hd[1]; z=(top-b.v[:,2]); x=np.abs(b.v[:,0]); w=b.wsum('head')>.8
    yb=st(-.075,.03,y)                                  # 0 forehead … 1 back
    line=.048+front*(1-yb)+yb*(.105+side)+st(.03,.10,y)*(.05+back)
    return np.where(w,1-st(line-.012,line+.012,z),0),y,z,x
def hair(b,fn,n_=2,**k):
    w,y,z,x=hairmask(b,**k); n=normals(smooth(b.v,4)); d=fn(y,z,x)
    b.v=b.v+(smooth(w,1)*1.0)[:,None]*(d if d.ndim==2 else n*d[:,None])
def lucas_hair(b):
    "side parting, short back and sides"
    X=b.v[:,0]-b.rh('head')[0]
    def fn(y,z,x):
        top=1-st(.02,.085,z); part=st(-.045,-.025,X)          # parting on his right (x<0)
        return .007+top*(.013+.011*part*st(.05,-.06,y)+.006*np.sin(38*y+9)*part)
    hair(b,fn)
