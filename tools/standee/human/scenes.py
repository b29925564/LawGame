from people import *; from cams import CAM, floor, R as RES
import json; from PIL import Image
for k_,(h_,p_,l_) in json.load(open(os.path.join(HERE,'cameras.json'))).items():
    if k_!='s6-steps': CAM[k_]=Cam((0,0,h_),(0,10,h_+10*np.tan(np.radians(p_))),l_,RES)
CAM['s6-steps']=Cam((0,-21.5,1.6),(0,0,1.6),40,RES); CAM['s6-steps'].pp=(1152,1030)
def at(sid,who):
    P={p['name']:p for p in json.load(open(REPO+f'tools/standee/cfg-{sid}.json'))['people']}; return floor(CAM[sid],P[who]['feet_px'])[:2]
def facing(a,b): d=np.asarray(b)-a; return np.degrees(np.arctan2(d[0],-d[1]))
REPO=os.path.abspath(os.path.join(HERE,'..','..','..'))+os.sep
REPO=os.path.abspath(os.path.join(HERE,'..','..','..'))+os.sep
class Fig:
    """what the exporter needs: body + optional paper quad / props"""
    def __init__(s,b,paper=None,lines=(),table=None,front='finger1',pages=(),mitt=0): s.mitt=mitt; s.pages=pages; s.b=b; s.paper=paper; s.lines=lines; s.table=table; s.front=front
def sit(b,x,y,face,seat=.47,lean=4,knee=.09,foot=.40,neck=0,feet_z=.10,cross=0):
    """pelvis over (x, y) on a seat; everything in the person's own frame until the end (face -y), then turned"""
    b.move(-b.h('root')); droop(b,4)
    b.rot('root',rotv([1,0,0],np.radians(-6))); b.rot('spine05',rotv([1,0,0],np.radians(6+lean*.5))); b.rot('spine03',rotv([1,0,0],np.radians(lean*.5)))
    hz=seat+.085-.0; b.move([0,0,hz-b.h('upperleg01.L')[2]])
    for sd,s in (('.L',1),('.R',-1)):
        b.ik('upperleg01'+sd,'lowerleg01'+sd,'foot'+sd,[s*(knee+.01),-foot-.04,feet_z],[s*.10,-1,.75]); b.aim('foot'+sd,'toe2-1'+sd,[s*.12,-1,-.45])
    if neck: b.rot('neck01',rotv([1,0,0],np.radians(neck*.4))); b.rot('head',rotv([1,0,0],np.radians(neck*.6)))
    b.at=(x,y,face)
def place(b): x,y,f=b.at; b.turn(Rz(f)); b.move([x,y,0]); return b
def arm(b,sd,wrist,pole,fingers,back,curl=(16,28,16),thumb=.3):
    b.ik('upperarm01'+sd,'lowerarm01'+sd,'wrist'+sd,wrist,pole); b.hand(sd,fingers,back,curl,thumb)
def on_table(b,z,y=-.43,x=.10,clasp=0):
    s=1
    if clasp:
        arm(b,'.L',[.085,y,z+.03],[.55,.25,-.75],[-.88,-.46,-.02],[0,-.25,1],(14,26,16),.6); arm(b,'.R',[-.10,y+.005,z+.052],[-.55,.25,-.75],[.85,-.5,-.1],[-.1,-.35,1],(18,34,20),.6)
    else:
        arm(b,'.L',[x,y,z+.035],[.6,.3,-.7],[-.45,-1,-.10],[.15,-.1,1],(10,22,14),.3); arm(b,'.R',[-x-.02,y+.02,z+.035],[-.6,.3,-.7],[.45,-1,-.10],[-.15,-.1,1],(10,22,14),.3)
def box(c,sz,R):
    v=np.array([[a,b_,d] for a in(-.5,.5) for b_ in(-.5,.5) for d in(-.5,.5)])*sz@np.asarray(R).T+c
    f=np.array([[0,1,3],[0,3,2],[4,6,7],[4,7,5],[0,4,5],[0,5,1],[2,3,7],[2,7,6],[0,2,6],[0,6,4],[1,5,7],[1,7,3]]); return v,f
def attach(b,v,f,bone): H=np.linalg.inv(b.T[IX[bone]]); b.extra.append((v@H[:3,:3].T+H[:3,3],f,bone))
def on_phone(b,pole,turn=-10,curl=(4,9,9)):
    """phone in the right hand, on the cheek under the fox's ear. Every call is seen from behind his right shoulder, so the head looks
    away from us, the hand lies over the lower half of the phone, the upper half stands out above the fingers,
    and the arm stands clear of the back with the elbow out in front (the body must never show its back and the face its side)"""
    b.rot('neck01',rotv([0,1,0],np.radians(-3))); b.rot('neck01',Rz(-.36*turn)); b.rot('head',Rz(-.64*turn)); T=Rz(-turn); h=b.h('head')
    d=nrm(T@[.02,.50,.86]); n=T@nrm([-1,0,.06]); n=nrm(n-(n@d)*d); e=np.cross(d,n); e=e if e@(T@[0,-1,0])>0 else -e   # d up the phone, n off the cheek, e its front edge
    c=h+T@[-.092,.024,.028]; g=nrm(d*.84+e*.45+n*.17)
    arm(b,'.R',c+n*.040-g*.098-e*.004-d*.046,pole,g,nrm(n-e*.12),curl,.45)
    for m,z,kind in ((.053,.054,PHONE),(-.022,.096,7)):   # the upper part shows above the fingers; the lower one is under the hand and prints as the hand
        v,f=box(c+d*m,[.014,.066,z],np.c_[n,np.cross(d,n),d]); attach(b,v,f,'wrist.R'); b.fur.append((len(b.extra)-1,np.full(len(f),kind)))
# ---- lucas's office: he faces the window (-y); camera behind his right shoulder
OX,OY=-.28,1.97
def office(kind):
    b=lucas(1); sit(b,OX+.07*(kind=='phone'),OY,0,lean=5,neck=3 if kind!='read' else 12)
    arm(b,'.L',[.17,-.44,.78],[.7,.3,-.6],[-.35,-1,-.1],[.15,-.1,1],(10,22,14))
    paper=None; lines=[]
    if kind=='back' or kind=='read': arm(b,'.R',[-.19,-.44,.78],[-.7,.3,-.6],[.35,-1,-.1],[-.15,-.1,1],(10,22,14))
    if kind=='phone':
        on_phone(b,[-.7,-.9,-4])
    if kind in('envelope','letter'):
        w,hh=(.235,.325) if kind=='envelope' else (.216,.279); c=np.array([-.30,-.44,1.06]); u=nrm([-1,-.05,.10]); up=nrm([-.08,-.20,1]); up=nrm(up-(up@u)*u); nn=np.cross(u,up); nn=nn if nn[1]>0 else -nn
        q=lambda a,d: c+u*a*w+up*d*hh
        paper=[q(-.5,-.5),q(.5,-.5),q(.5,.5),q(-.5,.5)]; b.pn=(c,nn)
        if kind=='envelope': lines=[[q(-.5,.5),q(-.44,.26),q(.44,.26),q(.5,.5)]]; b.clasp=q(0,.18)
        else: lines=[[q(-.5,.17),q(.5,.17)],[q(-.5,-.17),q(.5,-.17)]]
        # right hand under the lower edge: fingers behind the sheet, thumb in front
        g=q(-.02,-.5); arm(b,'.R',g+[.02,.045,-.075],[-.75,.25,-.6],[-.12,-.42,.9],[-.05,-1,-.35],(4,8,6),0)
        f3=nrm(b.h('finger1-3.R')-b.h('finger1-1.R')); b.rot('finger1-1.R',between(f3,[.15,-.1,1]))
    x,y,z=b.at; place(b)
    if paper: T=lambda p: np.asarray(p)+[x,y,0]; paper=[T(p) for p in paper]; lines=[[T(p) for p in l] for l in lines]; b.pn=(T(b.pn[0]),b.pn[1]); 
    if kind=='envelope': b.clasp=T(b.clasp)
    return Fig(b,paper,lines)
def jail_ethan():
    b=ethan(); sit(b,1.10,2.90,0,lean=14,neck=-2); on_table(b,.76,-.42,clasp=1); return Fig(place(b),table=(.76,corners((.7,1.9,1.8,2.6))))
def jail_video():
    "in front of the terminal: hands together in the lap, elbows out so the arms read, a little off square"
    b=ethan(); sit(b,0,1.3,-7,seat=.4575,lean=9,neck=4,knee=.13); b.rot('spine03',rotv([0,1,0],np.radians(2.5))); b.rot('neck01',rotv([0,1,0],np.radians(-5))); b.rot('head',rotv([0,0,1],np.radians(14)))
    arm(b,'.L',[.04,-.345,.675],[1,.08,-.08],[-.8,-.45,-.35],[.1,-.5,.85]); arm(b,'.R',[-.03,-.355,.695],[-1,.05,-.05],[.8,-.45,-.35],[-.1,-.5,.85]); return Fig(place(b))
def jail_video_low():
    "he will not go on: the chair pushed back from the terminal, elbows on his knees, eyes on the floor"
    b=ethan(); sit(b,0,1.72,-7,seat=.4575,lean=34,neck=26,knee=.15); arm(b,'.L',[.05,-.50,.60],[1,.10,-.2],[-.75,-.55,-.45],[.1,-.5,.85]); arm(b,'.R',[-.04,-.51,.62],[-1,.10,-.2],[.75,-.55,-.45],[-.1,-.5,.85]); return Fig(place(b))
def jail_lucas():
    b=lucas(1); sit(b,1.30,1.48,180,lean=4,neck=2); on_table(b,.76,-.36,clasp=1); return Fig(place(b))
def da_lucas():
    b=lucas(1); sit(b,-.70,1.0,90,lean=6,neck=0,foot=.34); on_table(b,DAT,-.47,.09); return Fig(place(b))
DAT=.74
def da_morrow():
    b=morrow(1); sit(b,.70,1.0,-90,lean=1,neck=2,foot=.38,feet_z=.128); on_table(b,DAT,-.40,clasp=1); return Fig(place(b))
def rigid(A,B):
    A,B=np.asarray(A,float),np.asarray(B,float); a,b=A.mean(0),B.mean(0); U,_,Vt=np.linalg.svd((A-a).T@(B-b)); R=(U@np.diag([1,np.sign(np.linalg.det(U@Vt))])@Vt).T; return lambda p:(np.asarray(p,float)-a)@R.T+b
def lap(b): arm(b,'.L',[.10,-.33,.66],[.6,.35,-.7],[-.7,-.7,-.2],[.1,-.3,1]); arm(b,'.R',[-.10,-.34,.68],[-.6,.35,-.7],[.7,-.7,-.2],[-.1,-.3,1])
def seated(sid,who,mk,to=None,face=None,pose=lap,table=None,shift=(0,0),**k):
    b=mk(1); p=at(sid,who)+np.array(shift); f=face if face is not None else facing(p,at(sid,to)); sit(b,*p,f,**k); pose(b); return Fig(place(b),table=table)
def ho_desk():
    s='hale-office-1520'; T=rigid([(3.45,-.35),(1.78,-.20),(3.30,.90)],[at(s,'hale'),at(s,'lucas'),at(s,'whitlock')]); return (.745,T(corners((2.475,3.325,-1.25,.55))))
def keep_crown(b,mk,p,z,f):
    "same height and the head over the same spot as the old straight pose: subtitles and phone crops were set with it"
    o=mk(); stand(o); ground(o,*p,z,f); a,b_=o.posed()[0],b.posed()[0]; k=(a[:,2].max()-z-getattr(o,'heel',0))/(b_[:,2].max()-z); at=np.array([*p,z]); d=(o.h('head')-[0,0,getattr(o,'heel',0)])-((b.h('head')-at)*k+at); b.fin=(k,at,np.array([d[0],d[1],0]))
def standing(sid,who,mk,to=None,face=0,look=0,z=0,xy=None,hands=0,**k):
    b=mk(); p=at(sid,who) if xy is None else xy; f=facing(p,at(sid,to)) if to else face; stance(b,look=look,**k)
    if hands: clasp_front(b)
    ground(b,*p,z,f); keep_crown(b,mk,p,z,f); return Fig(b)
SC={'jail-visit-1630':{'ethan':jail_ethan,'lucas':jail_lucas},'jail-video-am':{'ethan':jail_video,'ethan-low':jail_video_low},'da-office-1530':{'lucas':da_lucas,'morrow':da_morrow}}
for k,v in {'0940':'phone','2130':'phone','1030':'back','1610':'back','2215':'back','envelope':'envelope','envelope-jade':'envelope','letter':'letter','read':'read','smear':'back'}.items(): SC['lucas-office-'+k]={'lucas':(lambda v=v: office(v))}
SS=2; TL=1
SC['hale-office-1520']={'whitlock':lambda:standing('hale-office-1520','whitlock',whitlock,face=12,hands=1),'hale':lambda:seated('hale-office-1520','hale',hale,'lucas',pose=lambda b:on_table(b,.745,-.42,clasp=1),table=ho_desk(),lean=5),'lucas':lambda:seated('hale-office-1520','lucas',lucas,'hale',lean=-7,shift=(-.05,-.06))}
SC['s1-a1']={'hale':lambda:seated('s1-a1','hale',hale,'lucas',lean=3),'whitlock':lambda:standing('s1-a1','whitlock',whitlock,'lucas',hands=1),'lucas':lambda:seated('s1-a1','lucas',lucas,'hale',lean=3)}
def two(sid,who,mk,**k): SC.setdefault(sid,{})[who]=lambda: standing(sid,who,mk,**k)
two('corr-1900','rosa',rosa,to='lucas',lead=-1,step=.06); two('corr-1900','lucas',lucas,to='rosa',lead=-1)
two('corr-1900-whitlock','whitlock',whitlock,to='lucas',hands=1,lead=-1,step=.06); two('corr-1900-whitlock','lucas',lucas,to='whitlock',lead=-1)   # she stops him on the way out: take the subpoena back
two('corr-1900-hale','hale',hale,to='lucas',lead=-1,free=.28); two('corr-1900-hale','lucas',lucas,to='hale',lead=-1)   # a week later, after the hearing: well done
two('corr-e2-1730','logan',logan,to='lucas'); two('corr-e2-1730','lucas',lucas,to='logan')
two('corr-e2-1840','devin',devin,to='lucas'); two('corr-e2-1840','lucas',lucas,to='devin')
two('s2-corr-am','hale',hale,face=0,lead=-1,free=.28); two('s2-corr-am','lucas',lucas,face=180)
two('s2-copy-devin','lucas',lucas,to='devin'); two('s2-copy-devin','devin',devin,face=70,lead=-1)
two('s2-copy-ethics','devin',devin,to='lucas'); two('s2-copy-ethics','lucas',lucas,to='devin',xy=np.array([-.59,1.13]),look=-28)   # far enough from us for both ears, turned enough for the eyes
two('holding-door','lucas',lucas,face=172)
two('court3-corridor-0920','ethan',lambda:ethan(1),to='lucas',lead=-1,step=.06,open_=14); two('court3-corridor-0920','lucas',lucas,to='ethan')
two('lobby-0800','logan',logan,to='lucas'); two('lobby-0800','hale',hale,to='lucas',lead=-1,free=.28)
two('lobby-0800','whitlock',whitlock,to='lucas',hands=1,lead=-1,step=.06); two('lobby-0800','lucas',lucas,to='hale')
for k,w,m in (('1030','devin',devin),('2215','logan',logan),('envelope','hale',hale),('envelope','jade',jade),('envelope-jade','jade',jade),('smear','jade',jade)): two('lucas-office-'+k,w,m,to='lucas',lead=-1)   # the loose leg on the window side: the desk would hide it
def cuffed(b):
    r=b.h('root')
    for sd,s in (('.L',1),('.R',-1)): b.ik('upperarm01'+sd,'lowerarm01'+sd,'wrist'+sd,r+[s*.045,-.26,.03],[s*.6,.5,-.5]); b.hand(sd,[-s*.35,-.75,-.45],[s*.5,-.3,.8],(30,40,25),.8)
def hd_ethan(): b=ethan(1); stance(b,lead=-1,step=.05,open_=14); cuffed(b); b.rot('neck01',rotv([1,0,0],np.radians(8))); b.rot('head',rotv([1,0,0],np.radians(8))); ground(b,*at('holding-door','ethan'),0,-12); return Fig(b)
def hd_bailiff():
    b=bailiff(); stance(b,lead=1,open_=20); r=b.h('root'); b.ik('upperarm01.R','lowerarm01.R','wrist.R',r+[-.20,-.36,.20],[-.7,.3,-.6]); b.hand('.R',[.2,-1,.0],[-.8,0,.5],(35,45,30),.8); ground(b,*at('holding-door','bailiff'),0,-14); return Fig(b)
SC['holding-door'].update(ethan=hd_ethan,bailiff=hd_bailiff)
def s6(mk,x,y,z,face,look=0,bag=0,**k):
    b=mk(); stance(b,look=look,**k)
    if bag: v,f=box(b.h('root')+[-.25,.0,.02],np.array([.10,.32,.25]),np.eye(3)); attach(b,v,f,'root')
    ground(b,x,y,z,face); return Fig(b)
SC['s6-steps']={'lucas':lambda:s6(lucas,-.6,.6,2.1,20),'ethan':lambda:s6(lambda:ethan(1),-1.2,-2.275,1.2,75,65),'sister':lambda:s6(sister,2.4,-5.6,0,228,bag=1)}
def sen_judge():
    sid='sentencing-1000'; c=CAM[sid]; b=judge(); sit(b,0,0,0,lean=4,neck=6); arm(b,'.L',[.26,-.36,.80],[.8,.3,-.4],[-.6,-.8,0],[0,0,1]); arm(b,'.R',[-.26,-.36,.80],[-.8,.3,-.4],[.6,-.8,0],[0,0,1]); v,_=b.posed(); d=3200/((849.7-410)/1.43)
    q=np.array([(1529.1-1152)/c.k*d,-(410-720)/c.k*d,d]); p=c.p+c.R.T@q; b.at=(p[0],p[1],-6); place(b); b.move([0,0,p[2]-v[:,2].max()]); return Fig(b)
two('sentencing-1000','bailiff',bailiff,face=50,hands=1,step=.04); two('sentencing-1000','lucas',lucas,face=186); two('sentencing-1000','ethan',lambda:ethan(1),face=176,lead=-1); SC['sentencing-1000']['judge']=sen_judge
MB=(.745,np.array([[-1.56,2.672],[2.2,1.70],[1.70,.53],[-1.446,1.333]]))   # the conference table, read off the plate (tools/standee/human/cameras.json space)
SC['meeting-b-1000']={'morrow':lambda:seated('meeting-b-1000','morrow',morrow,face=-46,lean=2,pose=lambda b:(lap(b),tilt(b,2,-50))),'rachel':lambda:seated('meeting-b-1000','rachel',rachel,face=-14,lean=7,pose=lambda b:on_table(b,.745,-.315,clasp=1),table=MB),'lucas':lambda:seated('meeting-b-1000','lucas',lucas,'rachel',shift=(-.30,.35),lean=4)}
# ---- day 3, the defence witnesses: outside courtroom 3 and the cell next to it
def who(pid,coat=0,dress=None,**k):
    "a witness dressed as in the court cameras (cast.json)"
    import bust; c=json.load(open(REPO+'src/ui/jury/cast.json')); return bust.person({**next(p for p in c['main']+c['secondary'] if p['id']==pid),**k},coat,dress)[0]
def morrow_file(tail=0,nod=2,look=60,face=-110,dx=.02,fw=.28):
    "in the corridor: the case file under her left arm, seen from the side, her head turned back to them: ponytail and folder both read"
    b=morrow(0,tail); stance(b,lead=-1,step=.08); r=b.h('root'); v,f=box(r+[.205+dx,-.03,.17],[.035,fw,.31],rotv([1,0,0],np.radians(-6))); arm(b,'.L',r+[.225,-.115,.015],[.75,.55,-.35],[-.25,-.55,.35],[.95,-.1,.1],(30,40,24),.5); attach(b,v,f,'spine04'); tilt(b,nod,look); ground(b,13.75,.12,0,facing((13.75,.12),(10.82,.74))+face); return Fig(b)
def hale_walk():
    "coming down the corridor: mid-stride"
    b=hale(); b.move(-b.h('root')); droop(b,5); za=b.h('foot.L')[2]; b.rot('spine05',rotv([1,0,0],np.radians(3))); b.move([0,0,-.022])
    for sd,q,y,z,p in (('.L',1,-.30,.015,-14),('.R',-1,.26,.055,24)):
        rf=b.r[IX['foot'+sd]][:3,:3]; b.ik('upperleg01'+sd,'lowerleg01'+sd,'foot'+sd,[q*.055,y,za+z],[q*.05,-1,0]); b.rot('foot'+sd,rf@np.linalg.inv(b.T[IX['foot'+sd]][:3,:3])); b.rot('foot'+sd,rotv([1,0,0],np.radians(p)))
        if p>0: [b.rot(f'toe{k}-1{sd}',rotv([1,0,0],np.radians(-p))) for k in '12345']
        s=-q; b.aim('upperarm01'+sd,'lowerarm01'+sd,[q*.13,.30*q,-1]); b.aim('lowerarm01'+sd,'wrist'+sd,[-q*.03,.30*q-.30,-1]); b.hand(sd,[-q*.05,.28*q-.3,-1],[q,-.4,0],(26,42,26),.7)
    ground(b,14.6,.22,0,facing((14.6,.22),(11.2,.6))); return Fig(b)
def tilt(b,nod=0,look=0):
    b.rot('neck02',Rz(look*.4)); b.rot('head',Rz(look*.6)); a=b.h('eye.L')-b.h('eye.R'); b.rot('neck01',rotv(a,np.radians(nod*.4))); b.rot('head',rotv(a,np.radians(nod*.6)))
def def_brooks():
    "on the bench, reading the autopsy report: a folder held up by its two sides, its back to us, so one plain sheet with fingers round the edges"
    b=who('ellen'); sit(b,8.45,-1.19,196,seat=.465,lean=8,neck=20,knee=.05); t=np.radians(58); w,hh=.235,.315; c=np.array([.0,-.375,.90]); up=np.array([0,-np.cos(t),np.sin(t)]); q=lambda a,d:c+np.array([a*w,0,0])+up*d*hh
    for sd,s in (('.L',1),('.R',-1)): arm(b,sd,q(s*.5,-.22)+[s*.095,.045,-.055],[s*.75,.45,-.6],[-s*.72,-.50,.42],[s*.55,-.80,-.25],(12,22,14),.35)
    x,y,f=b.at; T=lambda p:Rz(f)@np.asarray(p)+[x,y,0]; place(b); F_=[f'finger{i}-{j}{sd}' for i in '2345' for j in '123' for sd in ('.L','.R')]
    return Fig(b,[T(q(*p)) for p in((-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5))],[],front=F_,mitt=1)
DEF_AT=(8.25,-.62)
def def_priya():
    "laptop held flat against the chest with both forearms"
    b=who('priya',dress=(FDBL,PUMP),hair='wavy-side',acc=[]); stance(b,lead=-1); r=b.h('root'); z=.25; v,f=box(r+[0,-.175,z+.055],[.325,.022,.23],rotv([1,0,0],np.radians(-12))@rotv([0,1,0],np.radians(5)))
    arm(b,'.L',r+[-.075,-.225,z-.03],[.6,.25,-.75],[-1,.10,.18],[-.05,-1,.1],(14,24,14),.4); arm(b,'.R',r+[.055,-.24,z+.055],[-.6,.25,-.75],[1,.12,.22],[.05,-1,.1],(14,24,14),.4); attach(b,v,f,'spine02'); tilt(b,-1,12); ground(b,*DEF_AT,0,172); return Fig(b)
def def_omar():
    "hands folded in front, nodding to someone going past; shirt, no jacket"
    b=who('omar',dress=(WORK,)); stance(b,lead=1,step=.07); b.rot('spine03',rotv([1,0,0],np.radians(4))); clasp_front(b,.0); tilt(b,14,10); ground(b,*DEF_AT,0,176); return Fig(b)
def def_ethan():
    "both hands at the collar button, elbows down, chin up a little"
    b=ethan(1); stance(b,lead=-1); n=b.h('neck01'); 
    for sd,s in (('.L',1),('.R',-1)): arm(b,sd,n+[s*.050,-.180,-.085],[s*.42,-.12,-.90],[-s*.62,.35,.70],[s*.55,-.75,.35],(38,48,26),.9)
    tilt(b,-10,0); ground(b,1.42,1.75,0,-64); return Fig(b)
def cell_wait():
    "before he answers: arms down, head low (def_ethan is the next beat, straightening the collar)"
    b=ethan(1); stance(b,lead=-1,step=.05,open_=12); tilt(b,14,0); ground(b,1.42,1.75,0,-64); return Fig(b)
def cop(x,y,face,lead,look=0): b=bailiff(); stance(b,lead=lead,step=.05,look=look); ground(b,x,y,0,face); return Fig(b)
def rachel_rise():
    "on her feet in the gallery, both hands closing the jacket button"
    b=rachel(None); stance(b,lead=1,step=.05); r=b.h('root')
    for sd,s in (('.L',1),('.R',-1)): arm(b,sd,r+[s*.045,-.20,.135],[s*.80,.30,-.45],[-s*.80,-.45,.10],[s*.10,-.9,.25],(34,46,26),.8)
    tilt(b,16,0); ground(b,1.68,-3.05,0,176); return Fig(b)
SC['court-gallery']={'cop1':lambda:cop(2.98,-4.0,166,1),'cop2':lambda:cop(2.35,-3.95,174,-1,6),'rachel':rachel_rise}   # court3, prosecution camera (tools/standee/gallery.py)
APT=(-.38,.66)
def apt(call):
    "his own flat, 23:52: at the window with his back to the ringing phone; then the phone at his ear, face to the glass"
    b=lucas(); stance(b,lead=1,step=.06)
    if call:
        on_phone(b,[-.7,-.9,-4],-20,(-16,-24,-14)); tilt(b,6,0)
    else: tilt(b,-2,24)
    ground(b,*APT,0,-30 if call else 10); return Fig(b)
SC['lucas-apartment-2352']={'lucas':lambda:apt(1),'lucas-ring':lambda:apt(0)}
def office_wait():
    "the desk phone has just lit up: his right hand still in his lap, so the phone shows beside him"
    f=office('back'); b=f.b; arm(b,'.R',b.h('root')+[-.10,-.30,.12],[-.4,.3,-.8],[.4,-1,-.1],[-.15,-.1,1],(10,22,14)); return f
SC['lucas-office-0940']['lucas-wait']=office_wait
SC['lucas-office-envelope']['lucas-open']=lambda:office('letter')
SC['lucas-office-envelope']['lucas-empty']=lambda:office('back')   # the envelope is locked in the drawer
SC['court3-corridor-0920'].update(morrow=morrow_file,hale=hale_walk)
SC.update({'court3-corridor-def-brooks':{'brooks':def_brooks},'court3-corridor-def-priya':{'priya':def_priya},'court3-corridor-def-omar':{'omar':def_omar},'holding-cell-def':{'ethan':def_ethan},'holding-cell-mon':{'ethan-wait':cell_wait,'ethan':def_ethan}})
def render(fig,cam):
    """masks at 2× the render size: body, paper, fold, front (body parts nearer than the paper)"""
    v0,f0=fig.b.posed(); v,f=tess(v0,f0,TL); W=(cam.res[1]*SS,cam.res[0]*SS)
    m=table_mask(v,f,cam,*fig.table,SS) if fig.table else mask(cam(v),f,cam.res,SS); out={'body':m}
    if fig.paper is not None:
        P=lambda pts: np.round(cam(pts)[:,:2]*SS*16).astype(np.int32)
        pm=np.zeros(W,np.uint8); [cv2.fillPoly(pm,[P(q)],255,8,4) for q in (fig.paper,*fig.pages)]; gm=np.zeros(W,np.uint8); [cv2.fillPoly(gm,[P(q)],255,8,4) for q in fig.pages]; fm=np.zeros(W,np.uint8)
        for l in fig.lines: cv2.polylines(fm,[P(l)],False,255,SS*2,cv2.LINE_AA,4)
        if hasattr(fig.b,'clasp'): c=P([fig.b.clasp])[0]/16; cv2.circle(fm,(int(c[0]),int(c[1])),SS*5,255,-1,cv2.LINE_AA)
        th=np.flatnonzero(fig.b.wsum(*np.atleast_1d(fig.front))>.5); near=np.isin(F,th).all(1); tv,tf=tess(v0[:len(WI)],F[near],2); fr=mask(cam(tv),tf,cam.res,SS); fr=cv2.morphologyEx(fr,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(15*SS|1,)*2)) if fig.mitt else fr; out.update(paper=pm,page=gm,fold=fm&pm,front=fr)
    return out
def soften(m,r=2.2):
    "round off what is left of the facets: blur, then cut at the middle again (keeps thin things: anything the blur would lose stays)"
    b=cv2.GaussianBlur(m,(0,0),r*SS); s=np.clip((b.astype(np.float32)-127.5)*(r*SS*1.1)+127.5,0,255).astype(np.uint8); thin=cv2.morphologyEx(m,cv2.MORPH_TOPHAT,np.ones((int(r*SS*5)|1,)*2,np.uint8)); return np.maximum(s,thin)
def preview(sid,out,who=None,crop=None,w=1100):
    J=json.load(open(REPO+f'tools/standee/cfg-{sid}.json')); pl=J['plates'][0]
    f=REPO+f'src/ui/plates/{pl}-desktop.jpg'; f=f if os.path.exists(f) else REPO+f'src/ui/plates/{sid}-desktop.jpg'; f=f if os.path.exists(f) else REPO+f'src/ui/plates/{pl}-zh-desktop.jpg'; f=f if os.path.exists(f) else REPO+'src/ui/plates/lucas-office-0940-desktop.jpg'
    im=np.asarray(Image.open(f).convert('RGB').resize(RES)).astype(float); c=CAM[sid]; H=[]
    for p in J['people']:
        if p['name'] not in SC[sid] or p.get('when',{}).get('option',0)!=0: continue
        fg=SC[sid][p['name']](); o=render(fg,c); occ=Image.open(REPO+'tools/standee/'+p['occ']).convert('L') if p.get('occ') else None
        ds=lambda m: cv2.resize(m,RES,interpolation=cv2.INTER_AREA)/255.; oc=1-(np.asarray(occ.resize(RES))/255. if occ else 0)
        if fg.table: oc=np.maximum(oc,ds(quad_mask(c,*fg.table,SS)))
        a=ds(soften(o['body']))*oc; im=im*(1-a[...,None])+np.array([7,9,12])*a[...,None]
        if 'paper' in o:
            for k,col in (('paper',(168,134,88)),('fold',(110,84,52)),('front',(7,9,12))): a=ds(o[k])*oc*(1 if k!='front' else 1); im=im*(1-a[...,None])+np.array(col)*a[...,None]
    I=Image.fromarray(im.clip(0,255).astype(np.uint8)); 
    if crop: I=I.crop(crop)
    I=I.resize((w,round(w*I.height/I.width)),Image.LANCZOS); 
    if out: I.save(out)
    return I
NOOCC={('jail-visit-1630','ethan')}
def sheet_(L,out,w=950,per=2):
    I=[preview(s,None,crop=c,w=w) for s,c in L]; h=max(i.height for i in I); S=Image.new('RGB',(w*per,h*(-(-len(I)//per))))
    for k,i in enumerate(I): S.paste(i,((k%per)*w,k//per*h))
    S.save(out)
PINHOLE=300   # 2x mask pixels
def polys(m,eps=.45,amin=30):
    "outlines of a 2x mask as closed polygons in render pixels; a hole is joined to its outline by a slit; pinholes (a glint between arm and side) are filled"
    cs,h=cv2.findContours((m>127).astype(np.uint8),cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE); out=[]
    for i,c in enumerate(cs):
        if h[0][i][3]!=-1 or cv2.contourArea(c)<amin: continue
        P=cv2.approxPolyDP(c,eps*SS,True)[:,0].astype(float); j=h[0][i][2]
        while j!=-1:
            if cv2.contourArea(cs[j])>=PINHOLE:
                Q=cv2.approxPolyDP(cs[j],eps*SS,True)[:,0].astype(float); d=((P[:,None]-Q[None])**2).sum(2); a,b_=np.unravel_index(d.argmin(),d.shape); P=np.vstack([P[:a+1],Q[b_:],Q[:b_+1],P[a:]])
            j=h[0][j][0]
        out.append(P/SS)
    return out
def export(only=None):
    "only: ['set', 'set:who,who'] — with names, just those people"
    pick={a.split(':')[0]:(a.split(':')[1].split(',') if ':' in a else None) for a in only or []}
    D_=REPO+'tools/standee/'; fj=D_+'figs3d.json'; J=json.load(open(fj)) if os.path.exists(fj) else {}
    for sid in SC:
        if only and sid not in pick: continue
        cf=D_+f'cfg-{sid}.json'; cfg=json.load(open(cf)); c=CAM[sid]
        for p in cfg['people']:
            if p['name'] not in SC[sid] or (pick.get(sid) and p['name'] not in pick[sid]): continue
            fg=SC[sid][p['name']](); o=render(fg,c); body=polys(soften(o['body'])); fx,fy=p['feet_px']; k=(fy-p['crown_px'][1])/p['h']; allp=np.vstack(body); top=allp[:,1].min(); near=allp[allp[:,1]<top+.10*k]; cx=float((near[:,0].min()+near[:,0].max())/2)
            H=fy-top; M=lambda P:[[round(float((x-fx-(cx-fx)*(fy-y)/H)/k),4),round(float((fy-y)/k),4)] for x,y in P]
            parts=[['poly',M(q)] for q in body]
            if 'paper' in o: parts+=[['paper',M(q)] for q in polys(o['paper'],.2)]+[['page',M(q)] for q in polys(o['page'],.2)]+[['fold',M(q)] for q in polys(o['fold'],.3,8)]+[['poly',M(q)] for q in polys(o['front'])]
            nm=f'3d/{sid}/{p["name"]}'; J[nm]=parts; p.update(fig=nm,h=round(H/k,3),crown_px=[round(cx,1),round(float(top),1)])
            if fg.table and p.get('occ'):
                a=np.asarray(Image.open(D_+p['occ']).convert('L')).copy(); a[quad_mask(c,*fg.table,2)>0]=0; Image.fromarray(a).save(D_+p['occ'],optimize=True)
            print(nm,len(parts),sum(len(q) for _,q in parts),p['h'])
        json.dump(cfg,open(cf,'w'),ensure_ascii=False,indent=2)
    json.dump(J,open(fj,'w'),separators=(',',':'))
if __name__=='__main__':
    import sys; A=sys.argv[1:]
    if A[0]=='export': export(A[1:]); sys.exit()
    if A[0]=='shade':
        import sheet as sh; b=SC[A[1]][A[2]]().b; sh.sheet(b,OUT+'/s1.png',b.h(A[3]),float(A[4])); sys.exit()
    sheet_([(a.split('@')[0],tuple(map(int,a.split('@')[1].split(','))) if '@' in a else None) for a in A],OUT+'/sc.png')
