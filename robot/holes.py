"""Finds holes with nothing in them: a leftover hole is a mistake or a missing fastener (developer tool, needs requirements-dev.txt).

    python -m robot.holes [module,module,...]

Every full round hole in every custom part is probed in its middle and just past both faces. If no other part reaches it at the start pose
and it is not on the list of deliberate openings, it is reported.
"""
import sys
import time
from collections import defaultdict

import numpy as np
from build123d import GeomType, Vector

from .assembly import available, build_subsystem, full_joints, group_matrix
from .export import mesh_subsystem
from .interference import BASE, inside
from .lib import Cots, IN

# part name fragment -> why an open hole is right there
OPEN = {
    "Inertia disc": "three shallow holes where the rotor was balanced",
    "Deploy stop": "filled by its own stud, which is the same part",
    "Hook release and reset lever": "finger ring",
    "Wheel ": "bevel gear screws, part of the vendor module",
}
MIN_R, MAX_R, TUBE = .05, 3.0, 4.0           # a bore longer than TUBE is the inside of a tube


def holes(shape):
    """(center, axis, radius, length) of every full round hole in a solid, inches, part frame."""
    got = defaultdict(lambda: [0.0, [], None])
    for f in shape.faces():
        if f.geom_type != GeomType.CYLINDER:
            continue
        r = f.radius / IN
        if not MIN_R <= r <= MAX_R:
            continue
        ax = f.axis_of_rotation
        o, d = np.array([*ax.position]) / IN, np.array([*ax.direction])
        if d[np.argmax(np.abs(d))] < 0:
            d = -d
        p = f.position_at(.5, .5)
        n = f.normal_at(p)
        q = np.array([*p]) / IN - o
        if np.dot(np.array([*n]), q - d * np.dot(q, d)) > 0:              # outside of a pin or a rounded corner
            continue
        foot = o - d * np.dot(o, d)
        b = f.bounding_box()
        c = np.array([[x, y, z] for x in (b.min.X, b.max.X) for y in (b.min.Y, b.max.Y) for z in (b.min.Z, b.max.Z)]) / IN
        vs = np.array([[*v] for v in (e.position_at(t) for e in f.edges() for t in (0, .25, .5, .75))]) / IN
        s = vs @ d
        k = (tuple(np.round(foot, 2)), tuple(np.round(d, 2)), round(r, 3))
        g = got[k]
        g[0] += f.area / IN**2
        g[1] += [s.min(), s.max()]
        g[2] = (foot, d, r)
    out = []
    for area, s, (foot, d, r) in got.values():
        ln = max(s) - min(s)
        if ln > .01 and area > .93 * 2 * np.pi * r * ln * .5 and area > .9 * 2 * np.pi * r * min(ln, .06):
            if area / (2 * np.pi * r * ln) > .9:
                out.append((foot + d * (max(s) + min(s)) / 2, d, r, ln))
    return out


def probe(c, d, r, ln):
    """Points in the hole and just past both of its ends."""
    a = np.cross(d, [1, 0, 0] if abs(d[0]) < .8 else [0, 1, 0]); a /= np.linalg.norm(a)
    b = np.cross(d, a)
    ring = [np.zeros(3)] + [f * r * (np.cos(t) * a + np.sin(t) * b) for f in (.2, .4, .58, .76, .93) for t in np.arange(8) * np.pi / 4 + .13]
    return np.array([c + d * h + q for h in (0, -ln * .35, ln * .35, -ln / 2 - .04, ln / 2 + .04) for q in ring])


def everything(pose):
    """Name, box and triangles of every part at the start pose, small hardware and wires included."""
    out = []
    for n in available():
        d = mesh_subsystem(n)
        for p in d["parts"]:
            m = group_matrix(p["group"], pose) @ p["m"]
            t = np.concatenate([(d["meshes"][q[0]]["v"] @ m[:3, :3].T + m[:3, 3])[d["meshes"][q[0]]["t"].astype(int)] for q in p["prims"]])
            out.append((p["name"], t.min((0, 1)), t.max((0, 1)), t))
    return out


def main(names=None):
    t0 = time.time()
    pose, bad, n = full_joints(BASE), [], 0
    obs = everything(pose)
    lo_all, hi_all = np.array([o[1] for o in obs]), np.array([o[2] for o in obs])
    for name in names or available():
        for p in build_subsystem(name):
            if p.wire or "Hardware" in p.path or "tape" in p.mat.lower():
                continue
            m = group_matrix(p.group, pose)
            q = p.loc.wrapped.Transformation()
            L = np.array([[q.Value(i, j) / (IN if j == 4 else 1) for j in range(1, 5)] for i in range(1, 4)] + [[0, 0, 0, 1]])
            m = m @ L
            for b in p.bodies:
                if isinstance(b.shape, Cots):
                    continue
                for c, d, r, ln in holes(b.shape):
                    if ln > TUBE:
                        continue
                    n += 1
                    pts = probe(m[:3, :3] @ c + m[:3, 3], m[:3, :3] @ d, r, ln)
                    lo, hi = pts.min(0), pts.max(0)
                    near = np.flatnonzero(~((lo_all > hi).any(1) | (hi_all < lo).any(1)))
                    used = any(obs[i][0] != p.name and inside(pts, obs[i][3]).any() for i in near)
                    if not used and not any(k in p.name for k in OPEN):
                        bad.append((p.path, p.name, np.round(m[:3, :3] @ c + m[:3, 3], 2), round(r * 2, 3)))
    for path, nm, at, dia in bad:
        print(f"EMPTY  {path}: {nm}   {dia:.3f} in hole at x {at[0]:.2f} y {at[1]:.2f} z {at[2]:.2f}")
    print(f"{n} round holes, {len(bad)} empty, {time.time() - t0:.0f} s")
    return len(bad)


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    from .slots import slot
    with slot():
        sys.exit(1 if main(a[0].split(",") if a else None) else 0)
