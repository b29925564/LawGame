"""bodies.npz 的來源：Anny（Apache-2.0，只在這裡用）產生的 MakeHuman / MPFB2 人體（CC0 1.0）。
只有要換體型時才重跑：pip install anny torch。用預設的 anny 拓樸；不要用 smpl / smplx（非商用授權）。"""
import os,sys
import numpy as np
B=dict(
 ethan=(.0,.5,.45,.4,.5,.5), lucas=(.0,.6,.55,.45,.6,.6), man=(.0,.65,.5,.6,.5,.5), hale=(.0,.85,.45,.7,.5,.4),
 woman=(1.,.6,.5,.45,.5,.6), morrow=(1.,.65,.55,.4,.6,.7), rachel=(1.,.62,.45,.5,.5,.6), bigman=(.0,.7,.6,.85,.55,.4), oldw=(1.,.85,.4,.65,.4,.4))
if __name__=='__main__':
  import torch,anny
  m=anny.Anny().to(dtype=torch.float32)
  P=torch.eye(4)[None,None].repeat(1,m.bone_count,1,1)
  K=m.phenotype_labels
  out={}
  for n,v in B.items():
    o=m(pose_parameters=P,phenotype_kwargs={k:torch.tensor([x]) for k,x in zip(K,v)})
    out[n+'_v']=o['rest_vertices'][0].numpy(); out[n+'_b']=o['rest_bone_poses'][0].numpy()
    z=out[n+'_v'][:,2]; print(n,z.max()-z.min())
  np.savez_compressed(os.path.join(os.path.dirname(os.path.abspath(__file__)),'bodies.npz'),faces=m.faces.numpy(),labels=np.array(m.bone_labels),parents=np.array([-1 if p is None else int(p) for p in m.bone_parents]),wi=m.vertex_bone_indices.numpy(),ww=m.vertex_bone_weights.numpy(),**out)
