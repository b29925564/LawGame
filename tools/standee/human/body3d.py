"""CC0 人體（MakeHuman / MPFB2 的網格、骨架、權重）擺姿勢、投影成輪廓。只要 numpy、opencv、scipy。
座標：公尺，z 向上，人面向 -y，他的左手在 +x。"""
import os
import numpy as np, cv2
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.environ.get('OUT','/tmp')
D=dict(np.load(os.path.join(HERE,'bodies.npz')))   # read in full: worker processes would share one open file
L=[str(x) for x in D['labels']]; IX={l:i for i,l in enumerate(L)}
PAR=D['parents']; F=D['faces']; WI=D['wi']; WW=D['ww']
DESC=[[] for _ in L]
for j in range(len(L)):
    k=j
    while k>=0: DESC[k].append(j); k=PAR[k]
def nrm(v): v=np.asarray(v,float); return v/np.linalg.norm(v)
def rotv(ax,a):
    ax=nrm(ax); K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]]); return np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K
def between(a,b):
    a,b=nrm(a),nrm(b); c=np.cross(a,b); s=np.linalg.norm(c)
    if s<1e-7: return np.eye(3)
    return rotv(c,np.arctan2(s,a@b))
def edges():
    e=np.vstack([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]); return np.unique(np.sort(e,1),axis=0)
E_=edges()
def smooth(x,n):
    d=np.bincount(E_.ravel(),minlength=len(WI)).clip(1)
    for _ in range(n):
        s=np.zeros_like(x); np.add.at(s,E_[:,0],x[E_[:,1]]); np.add.at(s,E_[:,1],x[E_[:,0]]); x=.5*x+.5*(s.T/d).T
    return x
def normals(v):
    f=np.cross(v[F[:,1]]-v[F[:,0]],v[F[:,2]]-v[F[:,0]]); n=np.zeros_like(v)
    for i in range(3): np.add.at(n,F[:,i],f)
    return n/np.linalg.norm(n,axis=1,keepdims=True).clip(1e-12)
def relax(rest,v,f,n=40):
    "cloth: smooth only where the pose stretched or crushed it (armpits), so no pinched holes"
    e=np.unique(np.sort(np.vstack([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]),1),axis=0); l=lambda x: np.linalg.norm(x[e[:,0]]-x[e[:,1]],axis=1)
    d=np.bincount(e.ravel(),minlength=len(v)).clip(1); s=lambda q: (np.stack([np.bincount(e[:,0],q[e[:,1],k],len(v))+np.bincount(e[:,1],q[e[:,0],k],len(v)) for k in range(q.shape[1])],1).T/d).T
    r=np.abs(np.log(np.maximum(l(v),1e-6)/np.maximum(l(rest),1e-6))); w=(np.bincount(e[:,0],r,len(v))+np.bincount(e[:,1],r,len(v)))/d; w=np.clip((w-.22)/.25,0,1)[:,None]
    for _ in range(5): w=np.maximum(w,.85*s(w))
    for _ in range(n): v=v+(s(v)-v)*w*.6
    return v
class Body:
    def __init__(s,name):
        s.v=D[name+'_v'].astype(float).copy(); s.r=D[name+'_b'].astype(float); s.T=s.r.copy(); s.name=name; s.k=1.; s.hide=np.zeros(len(s.v),bool); s.fin=None; s.real=[]; s.extra=[]   # hide: skin under real clothes; extra: (verts, faces, bone)
        s.W=np.zeros((len(s.v),len(L))); np.put_along_axis(s.W,WI,0,1); np.add.at(s.W,(np.arange(len(s.v))[:,None].repeat(WI.shape[1],1),WI),WW)
    def h(s,b): return s.T[IX[b]][:3,3].copy()
    def rh(s,b): return s.r[IX[b]][:3,3].copy()
    def rot(s,b,R,at=None):
        c=s.h(b) if at is None else at
        for j in DESC[IX[b]]:
            s.T[j][:3,:3]=R@s.T[j][:3,:3]; s.T[j][:3,3]=R@(s.T[j][:3,3]-c)+c
    def aim(s,b,ch,d): s.rot(b,between(s.h(ch)-s.h(b),d))
    def twist(s,b,ch,deg): s.rot(b,rotv(s.h(ch)-s.h(b),np.radians(deg)))
    def move(s,t): s.T[:,:3,3]+=np.asarray(t,float)
    def turn(s,R): 
        for j in range(len(L)): s.T[j][:3,:3]=R@s.T[j][:3,:3]; s.T[j][:3,3]=R@s.T[j][:3,3]
    def ik(s,a,m,e,target,pole):
        """two-bone: a joint, m joint, e end; pole = direction the middle joint goes"""
        A=s.h(a); l1=np.linalg.norm(s.h(m)-A); l2=np.linalg.norm(s.h(e)-s.h(m)); t=np.asarray(target,float)-A; d=min(np.linalg.norm(t),(l1+l2)*.999); t=nrm(t)
        x=(l1*l1-l2*l2+d*d)/(2*d); y=np.sqrt(max(l1*l1-x*x,0)); p=np.asarray(pole,float); p=nrm(p-(p@t)*t); M=A+t*x+p*y
        s.aim(a,m,M-A); s.aim(m,e,A+t*d-s.h(m))
    def hand(s,sd,d,back,curl=(20,25,15),thumb=0,spread=0,dist=.6):
        """hand: fingers along d, back of the hand facing `back`. dist = share of the twist taken by the forearm"""
        w='wrist'+sd
        def fr():
            f=nrm(s.h('finger3-1'+sd)-s.h(w)); q=s.h('finger2-1'+sd)-s.h('finger5-1'+sd); q=nrm(q-(q@f)*f); return f,(np.cross(q,f) if sd=='.L' else np.cross(f,q))
        d=nrm(d); back=np.asarray(back,float); back=nrm(back-(back@d)*d)
        # twist through the forearm first
        fa=nrm(s.h(w)-s.h('lowerarm01'+sd)); f,b=fr(); R0=between(f,d); b1=R0@b; ang=np.degrees(np.arctan2(np.cross(b1,back)@d,b1@back))
        if dist: s.twist('lowerarm02'+sd,w,ang*dist*(1 if fa@d>0 else -1))
        f,b=fr(); s.rot(w,between(f,d)); f,b=fr(); s.rot(w,rotv(d,np.arctan2(np.cross(b,back)@d,b@back)))
        f,b=fr(); ax=np.cross(b,f) if 1 else 0
        for k in '2345':
            for j,c in zip('123',curl): s.rot(f'finger{k}-{j}{sd}',rotv(-ax*1.0,-np.radians(c*(1+.06*(int(k)-3)))))
            if spread: s.rot(f'finger{k}-1{sd}',rotv(b,np.radians(spread*(int(k)-3.5)*(1 if sd=='.L' else -1))))
        if thumb:   # 0 = as modelled … 1 = laid along the hand
            c=nrm(s.h('finger1-3'+sd)-s.h('finger1-1'+sd)); t=nrm(f+b*-.35+.0*c); s.rot('finger1-1'+sd,between(c,nrm(c*(1-thumb)+t*thumb)))
    def along(s,a,b):
        A,B=s.rh(a),s.rh(b); return ((s.v-A)@(B-A))/((B-A)@(B-A))
    def wsum(s,*pre): return s.W[:,[i for i,l in enumerate(L) if l.startswith(pre)]].sum(1)
    def inflate(s,off,sm=6):
        n=normals(smooth(s.v,8)); s.v=s.v+n*(smooth(off,sm) if sm else off)[:,None]
    def posed(s):
        M=s.T@np.linalg.inv(s.r); vh=np.c_[s.v,np.ones(len(s.v))]; o=np.einsum('vb,bij,vj->vi',s.W,M[:,:3,:],vh,optimize=True)
        V=[o]; FF=[F[~s.hide[F].any(1)]]; n=len(o)
        for ev,ef,b in s.extra:
            if isinstance(b,str): m=s.T[IX[b]]; V.append(ev@m[:3,:3].T+m[:3,3])
            else:
                w=np.einsum('vb,bij,vj->vi',b,M[:,:3,:],np.c_[ev,np.ones(len(ev))],optimize=True); V.append(relax(ev,w,ef) if any(ev is q for q in s.real) else w)
            FF.append(ef+n); n+=len(ev)
        V=np.vstack(V)
        if s.fin: k,at,t=s.fin; V=(V-at)*k+at+t   # scenes.standing: keep the crown where it was
        return V,np.vstack(FF)
    def head_faces(s):
        "True for faces of skin and hair (same order as posed()): only cloth takes light, so no face or hand reads"
        o=[np.ones((~s.hide[F].any(1)).sum(),bool)]
        for ev,ef,b in s.extra: o.append(np.full(len(ef),isinstance(b,str) and b.startswith(('head','neck'))))
        return np.concatenate(o)
class Cam:
    def __init__(c,cp,ct,lens,res,sensor=36.):
        c.p=np.asarray(cp,float); f=nrm(np.asarray(ct,float)-c.p); r=nrm(np.cross(f,[0,0,1])); u=np.cross(r,f); c.R=np.array([r,u,f]); c.k=lens/sensor*res[0]; c.res=res
    def __call__(c,v):
        q=(np.asarray(v,float)-c.p)@c.R.T; cx,cy=getattr(c,'pp',(c.res[0]/2,c.res[1]/2)); return np.c_[cx+c.k*q[:,0]/q[:,2],cy-c.k*q[:,1]/q[:,2],q[:,2]]
def mask(p,faces,res,ss=2):
    m=np.zeros((res[1]*ss,res[0]*ss),np.uint8); q=np.round(p[:,:2]*ss*16).astype(np.int32)
    t=q[faces]
    for a in t: cv2.fillConvexPoly(m,a,255,cv2.LINE_AA if 0 else 8,4)
    return m
def clip_plane(v,faces,z,keep=1):
    """triangles cut at height z, keeping the part above (keep=1) or below (-1)"""
    d=(v[:,2]-z)*keep; q=d[faces]; allin=(q>=0).all(1); cross=~allin&(q>0).any(1); V=[]; T=[]; n=len(v)
    for f in faces[cross]:
        P=[]
        for i in range(3):
            a,b=f[i],f[(i+1)%3]
            if d[a]>=0: P.append(v[a])
            if (d[a]>=0)!=(d[b]>=0): t=d[a]/(d[a]-d[b]); P.append(v[a]+t*(v[b]-v[a]))
        for i in range(1,len(P)-1): T.append([n,n+i,n+i+1])
        V+=P; n+=len(P)
    return (np.vstack([v,V]) if V else v),(np.vstack([faces[allin],T]) if T else faces[allin])
def corners(rect): x0,x1,y0,y1=rect; return [[x0,y0],[x1,y0],[x1,y1],[x0,y1]]
def quad_mask(cam,top,quad,ss=2):
    q=cam([[*p,top] for p in quad])[:,:2]*ss*16; m=np.zeros((cam.res[1]*ss,cam.res[0]*ss),np.uint8); cv2.fillPoly(m,[np.round(q).astype(np.int32)],255,8,4); return m
def table_mask(v,f,cam,top,rect,ss=2):
    """silhouette with everything under the table top hidden where the top covers it"""
    va,fa=clip_plane(v,f,top); vb,fb=clip_plane(v,f,top,-1)
    m=mask(cam(vb),fb,cam.res,ss)*(1-quad_mask(cam,top,rect,ss)//255); return np.maximum(m,mask(cam(va),fa,cam.res,ss))
def ellipsoid(c,r,n=24,R=np.eye(3)):
    u=np.linspace(0,np.pi,n); w=np.linspace(0,2*np.pi,2*n,endpoint=False); v=np.array([[np.sin(a)*np.cos(b),np.sin(a)*np.sin(b),np.cos(a)] for a in u for b in w])*r@np.asarray(R).T+c
    m=2*n; f=[]
    for i in range(n-1):
        for j in range(m): a,b,k,l=i*m+j,i*m+(j+1)%m,(i+1)*m+j,(i+1)*m+(j+1)%m; f+=[[a,b,k],[b,l,k]]
    return v,np.array(f)

def shaded(v,f,cam,ss=1):
    p=cam(v); im=np.full((cam.res[1]*ss,cam.res[0]*ss,3),230,np.uint8); n=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); n/=np.linalg.norm(n,axis=1,keepdims=True).clip(1e-12)
    g=60+150*np.clip(n@nrm([.4,-.5,.8]),0,1)+30*np.abs(n[:,0]); q=np.round(p[:,:2]*ss*16).astype(np.int32)[f]
    for i in np.argsort(-p[:,2][f].mean(1)): cv2.fillConvexPoly(im,q[i],(int(g[i]),)*3,8,4)
    return im

def tess(v,f,levels=2,a=.7):
    """Phong tessellation: rounds the outline of the low-poly mesh without moving its vertices"""
    for _ in range(levels):
        fn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); n=np.zeros_like(v)
        for i in range(3): np.add.at(n,f[:,i],fn)
        n/=np.linalg.norm(n,axis=1,keepdims=True).clip(1e-12)
        e=np.sort(np.vstack([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]),1); u,inv=np.unique(e,axis=0,return_inverse=True); inv=inv.reshape(-1)
        p,q=v[u[:,0]],v[u[:,1]]; m=(p+q)/2; pr=lambda x,o,nn: x-((x-o)*nn).sum(1,keepdims=True)*nn
        c=(n[u[:,0]]*n[u[:,1]]).sum(1,keepdims=True); w=a*np.clip((c-.2)/.4,0,1)     # sharp creases stay sharp
        m=m*(1-w)+w*(pr(m,p,n[u[:,0]])+pr(m,q,n[u[:,1]]))/2
        k=len(v); F_=len(f); ab,bc,ca=k+inv[:F_],k+inv[F_:2*F_],k+inv[2*F_:]; v=np.vstack([v,m])
        f=np.vstack([np.c_[f[:,0],ab,ca],np.c_[ab,f[:,1],bc],np.c_[ca,bc,f[:,2]],np.c_[ab,bc,ca]])
    return v,f
