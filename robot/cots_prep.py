"""Splits the vendor MK5n meshes into what stays still and what steers, and trims the mounting leg that would block the
intake mouth on the front modules. Run once: python -m robot.cots_prep"""
import json
from pathlib import Path
import numpy as np
import trimesh

D = Path(__file__).resolve().parent.parent / "cots_cad"
TRIM = 5.0 - 2.625                                   # leg kept to 5.00 in from the corner


def clip_leg(m, sgn):
    """Cut the leg at sgn*y = -TRIM and cap it."""
    n = [0, sgn, 0]
    c = trimesh.intersections.slice_mesh_plane(m, n, [0, -sgn * TRIM, 0])
    z0, z1 = m.bounds[0][2], m.bounds[1][2]
    y = -sgn * TRIM
    v = np.array([[1.625, y, z0], [2.625, y, z0], [2.625, y, z1], [1.625, y, z1]])
    f = [[0, 1, 2], [0, 2, 3]] if sgn > 0 else [[2, 1, 0], [3, 2, 0]]
    return trimesh.util.concatenate([c, trimesh.Trimesh(v, f, process=False)])


def main():
    for k, sgn in (("a", 1), ("b", -1)):
        z, meta = np.load(D / f"mk5n_{k}.npz"), json.loads((D / f"mk5n_{k}.json").read_text())
        out = {n: [] for n in ("static", "static_trim", "steer")}
        for i, b in enumerate(meta["bodies"]):
            m = trimesh.Trimesh(z[f"body{i:02d}_verts"], z[f"body{i:02d}_tris"], process=False)
            m.merge_vertices(digits_vertex=4)
            for c in m.split(only_watertight=False):
                if len(c.faces) < 4:
                    continue
                lo, hi = c.bounds
                r = np.hypot(c.vertices[:, 0], c.vertices[:, 1]).max()
                wheel = i == 4 and hi[2] < 4.1
                if wheel:
                    continue                          # replaced by our own spiked wheel
                steer = r < 2.75 and hi[2] < 4.12 and np.hypot(*((lo + hi) / 2)[:2]) < 2.0 and i != 2 and not (i == 2)
                if steer:
                    out["steer"].append((c, b["rgb"]))
                    continue
                out["static"].append((c, b["rgb"]))
                if i == 2 and hi[0] - lo[0] > 5:
                    out["static_trim"].append((clip_leg(c, sgn), b["rgb"]))
                elif not (sgn * hi[1] < -TRIM if sgn > 0 else lo[1] > TRIM):
                    out["static_trim"].append((c, b["rgb"]))
        for n, cs in out.items():
            by = {}
            for c, rgb in cs:
                by.setdefault(tuple(rgb), []).append(c)
            arr, bodies = {}, []
            for j, (rgb, ms) in enumerate(by.items()):
                m = trimesh.util.concatenate(ms)
                arr[f"body{j:02d}_verts"], arr[f"body{j:02d}_tris"] = m.vertices.astype("f4"), m.faces.astype("u4")
                bodies.append(dict(name=f"body{j:02d}", rgb=list(rgb), tris=len(m.faces)))
            np.savez_compressed(D / f"mk5n_{k}_{n}.npz", **arr)
            (D / f"mk5n_{k}_{n}.json").write_text(json.dumps(dict(part=f"MK5n {k.upper()} {n}", bodies=bodies)))
            print(k, n, sum(b["tris"] for b in bodies))


def solids():
    """The same split for the STEP export: housing without the vendor wheel (front ones with the short leg), and the steering fork."""
    from build123d import Color, Compound, Shell, Solid, export_brep, import_step
    from .lib import box
    for k, sgn in (("a", 1), ("b", -1)):
        parts = list(import_step(str(D / f"mk5n_{k}.step")))
        span = lambda q: q.bounding_box()
        fork = [q for q in parts if isinstance(q, Shell)]
        body = [q for q in parts if isinstance(q, Solid) and span(q).min.Z > 1]
        y0, y1 = sorted((-sgn * TRIM, -sgn * 3.8))
        leg, trim = box(1.5, 2.8, y0, y1, 1.3, 4.3), []
        for q in body:
            b = span(q)
            if b.min.Y / 25.4 > y0 and b.max.Y / 25.4 < y1:
                continue                                  # bolt in the part of the leg that is cut off
            trim.append(q - leg if (b.min.Y if sgn > 0 else -b.max.Y) / 25.4 < -TRIM else q)
        for n, qs in (("body", body), ("body_trim", trim), ("fork", fork)):
            export_brep(Compound(children=qs), str(D / f"mk5n_{k}_{n}.brep"))
            print(k, n, len(qs))


if __name__ == "__main__":
    import sys
    solids() if "--solids" in sys.argv else main()
