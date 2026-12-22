"""Tessellation: CAD shape -> smooth-shaded triangles plus feature edges (float32, inches)."""
import numpy as np
from nanocct.BRep import BRep_Tool
from nanocct.BRepMesh import BRepMesh_IncrementalMesh
from nanocct.TopAbs import TopAbs_Orientation
from nanocct.TopLoc import TopLoc_Location

IN = 25.4


def tessellate(shape, tol=0.12, ang=0.30):
    """Returns (verts Nx3, normals Nx3, tris Mx3, edge segments Kx3 pairs)."""
    BRepMesh_IncrementalMesh(shape.wrapped, tol, False, ang, True)
    V, N, T, off = [], [], [], 0
    for face in shape.faces():
        lc = TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(face.wrapped, lc)
        if tri is None:
            continue
        n = tri.NbNodes()
        pts = np.array([(q.X(), q.Y(), q.Z()) for q in (tri.Node(i + 1) for i in range(n))], float)
        if not lc.IsIdentity():
            t = lc.Transformation()
            m = np.array([[t.Value(r, c) for c in range(1, 5)] for r in range(1, 4)])
            pts = pts @ m[:, :3].T + m[:, 3]
        tr = np.array(tri.InternalTriangles()).astype(int) - 1
        if face.wrapped.Orientation() == TopAbs_Orientation.TopAbs_REVERSED:
            tr = tr[:, ::-1]
        fn = np.cross(pts[tr[:, 1]] - pts[tr[:, 0]], pts[tr[:, 2]] - pts[tr[:, 0]])
        vn = np.zeros_like(pts)
        for k in range(3):
            np.add.at(vn, tr[:, k], fn)
        ln = np.linalg.norm(vn, axis=1, keepdims=True)
        vn = vn / np.where(ln < 1e-12, 1, ln)
        V.append(pts / IN); N.append(vn); T.append(tr + off)
        off += n
    V, N, T = np.concatenate(V), np.concatenate(N), np.concatenate(T)
    return V.astype("f4"), N.astype("f4"), T.astype("u4"), feature_edges(V, T).astype("f4")


def feature_edges(V, T, deg=28.0):
    """Edges whose neighbouring facets differ by more than `deg` (position-welded)."""
    key = np.round(V * 4000).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    w = np.sort(inv[e], axis=1)
    face = np.tile(np.arange(len(T)), 3)
    ok = w[:, 0] != w[:, 1]
    e, w, face = e[ok], w[ok], face[ok]
    order = np.lexsort((w[:, 1], w[:, 0]))
    e, w, face = e[order], w[order], face[order]
    same = np.all(w[1:] == w[:-1], axis=1)
    first = np.concatenate([[True], ~same])
    nxt = np.concatenate([same, [False]])
    idx = np.nonzero(first)[0]
    paired = nxt[idx]
    j = np.minimum(idx + 1, len(e) - 1)
    dot = np.sum(fn[face[idx]] * fn[face[j]], axis=1)
    sel = idx[(~paired) | (dot < np.cos(np.radians(deg)))]
    return V[e[sel]].reshape(-1, 3)
