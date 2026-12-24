from body3d import *
import json
R=(2304,1440); C=lambda a,b,l:Cam(a,b,l,R)
CAM={'da-office-1530':C((0,-3.1,1.25),(.12,1,1.05),32),'hale-office-1520':C((.25,-2.25,1.55),(3.3,-.2,1.1),24),'jail-visit-1630':C((2.3,.3,1.45),(.7,2.95,1.12),45),
'lucas-office-0940':C((-1.15,3.85,1.48),(.15,.35,1.02),24),'lobby-0800':C((3.6,2,1.1),(8.4,12,2.4),22),'court3-corridor-0920':C((5.6,-1.2,1.5),(12.5,1.4,1.4),40),
'sentencing-1000':C((-3.4,-4.6,1.5),(-2.35,5,1.28),50),'s1-a1':C((3.25,4.75,1.55),(-2.2,.7,1.05),24)}
CAM['jail-video-am']=C((0,.03,1.24),(0,2,1.24),30); CAM['jail-video-am'].pp=(1152,720-.07*2304)   # lens shift
for k in ('brooks','priya','omar'): CAM['court3-corridor-def-'+k]=C((5.9,.95,1.4),(9.3,-1.2,1.0),26)
CAM['holding-cell-def']=C((1.75,-1.25,1.4),(1.05,2.9,1.4),30); CAM['holding-cell-def'].pp=(1152,720-.06*2304)   # lens shift
for k in ('1030','1610','2130','2215','envelope','envelope-jade','letter','read','smear'): CAM['lucas-office-'+k]=CAM['lucas-office-0940']
CAM['court-gallery']=Cam((.75,3.3,1.15),(2.25,-.3,1.15),50,(1920,1080)); CAM['holding-cell-mon']=CAM['holding-cell-def']; CAM['lucas-apartment-2352']=C((-.75,3.95,1.32),(.42,0,1.06),25)
def floor(c,px):
    q=np.array([(px[0]-c.res[0]/2)/c.k,-(px[1]-c.res[1]/2)/c.k,1.]); d=c.R.T@q; return c.p-d*c.p[2]/d[2]
if __name__=='__main__':
    for s,c in CAM.items():
        J=json.load(open(os.path.join(HERE,'..',f'cfg-{s}.json')))
        for p in J['people']:
            f=floor(c,p['feet_px']); print(s,p['name'],f.round(2),'crown pred',c([f+[0,0,p['h']]])[0][:2].round(0),'cfg',p['crown_px'])
