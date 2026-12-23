from body3d import *
def sheet(b,out,at,size=.5,W=600,H=600,views=((0,-1,.25),(1,-.1,.2),(.75,-.66,.12),(0,-.2,1))):
    v,f=b.posed(); at=np.array(at,float); I=[]
    for d in views: c=Cam(at+nrm(d)*4,at,36*4/size,(W,H)); I.append(shaded(v,f,c))
    cv2.imwrite(out,np.hstack(I))
