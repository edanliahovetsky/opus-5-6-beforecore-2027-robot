"""Tessellation: CAD shape -> smooth-shaded triangles plus feature edges (float32, inches)."""
import numpy as np
from nanocct.BRep import BRep_Tool
from nanocct.BRepMesh import BRepMesh_IncrementalMesh
from nanocct.TopAbs import TopAbs_Orientation
from nanocct.TopLoc import TopLoc_Location

IN = 25.4


# Flat facets stay within TOL (mm) of the true curve, so big rounds get many sides (a 4 in drum about 110) and small screws at least 24.
TOL, ANG = 0.02, 0.26
BENT = (0.10, 0.28)          # wires and belts: the page bends them row by row, more rows bring nothing


def count(shape):
    return sum(t.NbTriangles() for t in (BRep_Tool.Triangulation_s(f.wrapped, TopLoc_Location()) for f in shape.faces()) if t is not None)


def tessellate(shape, tol=TOL, ang=ANG):
    """Returns (verts Nx3, normals Nx3, tris Mx3, edge segments Kx3 pairs)."""
    from nanocct.BRepTools import BRepTools
    while True:                                          # soft cloth and coil springs would take half a million triangles: step back until it is sane
        BRepTools.Clean_s(shape.wrapped)
        BRepMesh_IncrementalMesh(shape.wrapped, tol, False, ang, True)
        if tol > .09 or count(shape) < 45000:
            break
        tol, ang = tol * 1.6, min(ang * 1.1, .3)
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
