from cams import *; from scipy.optimize import least_squares
def cam(h,pitch,L): return C((0,0,h),(0,10,h+10*np.tan(np.radians(pitch))),L)
out={}
for s,L0,h0 in (('hale-office-1520',24,1.55),('s1-a1',24,1.55),('meeting-b-1000',35,1.4),('corr-1900',28,1.58),('corr-e2-1730',28,1.58),('corr-e2-1840',28,1.58),('s2-corr-am',28,1.58),('s2-copy-devin',24,1.62),('s2-copy-ethics',32,1.66),('holding-door',28,1.45),('s6-steps',40,1.6)):
    P=json.load(open(os.path.join(HERE,'..',f'cfg-{s}.json')))['people']
    def res(q):
        c=cam(*q); r=[]
        for p in P:
            f=floor(c,p['feet_px'])
            if not 0<f[1]<80: r+=[1e3,1e3]; continue
            r+=list((c([f+[0,0,p['h']]])[0][:2]-p['crown_px'])/3)
        return np.array(r+[(q[0]-h0)*3,(q[2]-L0)*.5])
    b=min((least_squares(res,(h0,p0,L0),bounds=((.3,-40,15),(3,40,90))) for p0 in(-15,-5,0,8)),key=lambda r:r.cost); q=b.x; c=cam(*q); out[s]=list(map(float,q))
    print(s,q.round(2),'err',np.abs(res(q)[:-2]*3).max().round(1),[(p['name'],floor(c,p['feet_px'])[:2].round(2).tolist()) for p in P])
json.dump(out,open(os.path.join(HERE,'cameras.json'),'w'))
