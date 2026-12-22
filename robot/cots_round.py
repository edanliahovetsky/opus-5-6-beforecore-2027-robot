"""Meshes the vendor parts again from their CAD solids, fine enough to look round up close. Run after cots_cad changes:

    python -m robot.cots_round cots_cad/round kraken_x60 kraken_x44 ...      TOL (mm) and ANG (rad) can be set as environment variables

Every face takes the color group of the old mesh it lies on. Faces the old mesh had left out, because nobody can see them, stay out.
Order matters for the front swerve modules: mk5n_a_body before mk5n_a_body_trim. The motors and the PDP use TOL=.05 ANG=.35.
"""
import sys,json,time,numpy as np; from pathlib import Path; from scipy.spatial import cKDTree
from build123d import import_step, import_brep
from nanocct.BRepMesh import BRepMesh_IncrementalMesh
from nanocct.BRep import BRep_Tool
from nanocct.TopLoc import TopLoc_Location
from nanocct.TopAbs import TopAbs_Orientation
D=Path('cots_cad'); OUT=Path(sys.argv[1]); TOL,ANG=float(__import__("os").environ.get("TOL",.03)),float(__import__("os").environ.get("ANG",.28))
for k in sys.argv[2:]:
    t0=time.time(); f=D/f'{k}.step'; sh=import_step(str(f)) if f.exists() else import_brep(str(D/f'{k}.brep'))
    z=np.load(D/f'{k}.npz'); meta=json.loads((D/f'{k}.json').read_text(encoding='utf8')); nb=len(meta['bodies'])
    P,Nn,B=[],[],[]; old=0
    ref=[z]+([np.load(OUT/f"{k.replace('_trim','')}.npz")] if k.endswith('_trim') else [])
    for zz,i in [(q,i) for q in ref for i in range(nb)]:
        v,t=zz[f'body{i:02d}_verts'].astype(float),zz[f'body{i:02d}_tris'].astype(int); old+=len(t)*(zz is z)
        if not len(t): continue
        a,b,c=v[t[:,0]],v[t[:,1]],v[t[:,2]]; n=np.cross(b-a,c-a); A=np.linalg.norm(n,axis=1)/2; n/=np.maximum(2*A[:,None],1e-12)
        m=np.maximum(1,np.ceil(A/.0004)).astype(int).clip(max=4000); r=np.repeat(np.arange(len(t)),m); rng=np.random.default_rng(1); u=rng.random((len(r),2)); q=u.sum(1)>1; u[q]=1-u[q]
        P.append(a[r]+u[:,:1]*(b-a)[r]+u[:,1:]*(c-a)[r]); Nn.append(n[r]); B.append(np.full(len(r),i))
    P,Nn,B=np.concatenate(P),np.concatenate(Nn),np.concatenate(B); tree=cKDTree(P)
    BRepMesh_IncrementalMesh(sh.wrapped,TOL,False,ANG,True); parts={i:([],[]) for i in range(nb)}; off=dict.fromkeys(range(nb),0); drop=0; new=0; faces=0
    for face in sh.faces():
        lc=TopLoc_Location(); tri=BRep_Tool.Triangulation_s(face.wrapped,lc)
        if tri is None: continue
        faces+=1; n=tri.NbNodes(); pts=np.array([(q.X(),q.Y(),q.Z()) for q in (tri.Node(i+1) for i in range(n))],float)
        if not lc.IsIdentity():
            tr=lc.Transformation(); m=np.array([[tr.Value(r,c) for c in range(1,5)] for r in range(1,4)]); pts=pts@m[:,:3].T+m[:,3]
        pts/=25.4
        if k.endswith('_trim'): g=pts[:,0]>1.4; pts[g,1]=np.maximum(pts[g,1],-2.375) if '_a_' in k else np.minimum(pts[g,1],2.375)
        t=np.array(tri.InternalTriangles()).astype(int)-1
        if face.wrapped.Orientation()==TopAbs_Orientation.TopAbs_REVERSED: t=t[:,::-1]
        a,b,c=pts[t[:,0]],pts[t[:,1]],pts[t[:,2]]; fn=np.cross(b-a,c-a); A=np.linalg.norm(fn,axis=1); fn/=np.maximum(A[:,None],1e-12)
        w=np.array([[1/3,1/3,1/3],[.6,.2,.2],[.2,.6,.2],[.2,.2,.6]]); S=(w[:,0,None,None]*a+w[:,1,None,None]*b+w[:,2,None,None]*c).reshape(-1,3); sn=np.tile(fn,(4,1)); sa=np.tile(A,4)
        d,j=tree.query(S,k=12,distance_upper_bound=.07); j=np.minimum(j,len(P)-1); good=(d<.07)&(np.abs((Nn[j]*sn[:,None]).sum(2))>.75); hit=good.any(1); g=good.argmax(1); body=B[j[np.arange(len(j)),g]]
        if (sa*hit).sum()<.35*sa.sum(): drop+=1; continue
        i=int(np.argmax(np.bincount(body[hit],weights=sa[hit]+1e-12,minlength=nb))); parts[i][0].append(pts); parts[i][1].append(t+off[i]); off[i]+=n; new+=len(t)
    arr={}
    for i,(V,T) in parts.items(): arr[f'body{i:02d}_verts']=np.concatenate(V).astype('f4') if V else z[f'body{i:02d}_verts']; arr[f'body{i:02d}_tris']=np.concatenate(T).astype('u4') if T else z[f'body{i:02d}_tris']
    lo=np.min([arr[f'body{i:02d}_verts'].min(0) for i in range(nb) if len(arr[f'body{i:02d}_verts'])],0); hi=np.max([arr[f'body{i:02d}_verts'].max(0) for i in range(nb) if len(arr[f'body{i:02d}_verts'])],0)
    # how much of the old surface the new one covers
    Q=np.concatenate([arr[f'body{i:02d}_verts'][arr[f'body{i:02d}_tris'].astype(int)].mean(1) for i in range(nb) if len(arr[f'body{i:02d}_tris'])]+[arr[f'body{i:02d}_verts'] for i in range(nb)]); 
    np.savez_compressed(OUT/f'{k}.npz',**arr)
    print(f'{k:22} {old:6}->{new:6} tris, faces {faces}, left out {drop}, bodies empty {[i for i in range(nb) if not parts[i][0]]}, box diff {np.abs(np.r_[lo-P.min(0),hi-P.max(0)]).max():.3f}, {time.time()-t0:.0f}s',flush=True)
