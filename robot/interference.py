"""Overlap check over the full travel of every joint (developer tool, needs requirements-dev.txt).

    python -m robot.interference [module,module,...] [--quick]

FCL finds touching pairs; points on each surface, pulled 0.010 in into their own part, are then tested against the other part.
Any point inside both parts is a real overlap, so faces that only touch are not reported. Parts that are meant to share space say so
with `fits` in the model. The Seed is also swept along its whole path.
"""
import itertools
import sys
import time
from collections import defaultdict

import fcl
import numpy as np

from .assembly import available, full_joints, group_matrix
from .export import mesh_subsystem
from .kinematics import G
from . import params as P

SKIN, DENSITY, MIN_AREA = 0.010, 0.006, 0.02
BASE = {"bumpers": 0.0, "hood": P.HOOD_MAX, "hooks": P.HOOK_STOW}
rng = np.random.default_rng(7)
_a = np.array([.31, .52, .79]) / np.linalg.norm([.31, .52, .79])
_b = np.cross(_a, [0, 0, 1]); _b /= np.linalg.norm(_b)
RAYS = [np.stack([_b, np.cross(_a, _b), _a]), np.stack([_a, _b, np.cross(_a, _b)])]


def related(g, h):
    """Same moving group, or shafts that never move against each other."""
    return g == h


def allowed(a, b):
    return any(f in b["name"] for f in a["fits"]) or any(f in a["name"] for f in b["fits"])


def inside(pts, tri):
    """Which points are inside the closed triangle soup: ray parity in two skew directions, both must agree."""
    ok = np.ones(len(pts), bool)
    for R in RAYS:
        p, t = pts @ R.T, tri @ R.T
        lo, hi = t[:, :, :2].min(1), t[:, :, :2].max(1)
        keep = ~((lo > p[:, :2].max(0)).any(1) | (hi < p[:, :2].min(0)).any(1)) & (t[:, :, 2].max(1) > p[:, 2].min())
        t, lo, hi = t[keep], lo[keep], hi[keep]
        n = np.zeros(len(p), int)
        for i in range(0, len(t), 4000):
            a, b, c = t[i:i + 4000, 0], t[i:i + 4000, 1], t[i:i + 4000, 2]
            d = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
            d = np.where(np.abs(d) < 1e-14, np.inf, d)
            x, y = p[:, None, 0] - a[None, :, 0], p[:, None, 1] - a[None, :, 1]
            u = (x * (c[:, 1] - a[:, 1]) - y * (c[:, 0] - a[:, 0])) / d
            v = (y * (b[:, 0] - a[:, 0]) - x * (b[:, 1] - a[:, 1])) / d
            z = a[:, 2] + u * (b[:, 2] - a[:, 2]) + v * (c[:, 2] - a[:, 2])
            n += ((u >= 0) & (v >= 0) & (u + v <= 1) & np.isfinite(d) & (z > p[:, None, 2])).sum(1)
        ok &= n % 2 == 1
        if not ok.any():
            break
    return ok


def surface(tri, lo, hi, cap=1200):
    """Points on the triangles inside the box lo..hi, moved SKIN into the solid. Returns points and the area each stands for."""
    t = tri[~((tri.min(1) > hi).any(1) | (tri.max(1) < lo).any(1))]
    if not len(t):
        return np.zeros((0, 3)), 0
    n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    ar = np.linalg.norm(n, axis=1) / 2
    n = n / np.maximum(2 * ar[:, None], 1e-12)
    total = min(max(int(ar.sum() / DENSITY), 200), 150000)
    k = rng.choice(len(t), total, p=ar / ar.sum())
    r = rng.random((total, 2))
    s = np.sqrt(r[:, :1])
    q = t[k, 0] * (1 - s) + t[k, 1] * s * (1 - r[:, 1:]) + t[k, 2] * s * r[:, 1:] - n[k] * SKIN
    q = q[((q > lo) & (q < hi)).all(1)]
    each = ar.sum() / total
    if len(q) > cap:
        each *= len(q) / cap
        q = q[rng.choice(len(q), cap, False)]
    return q, each


def overlap(x, y):
    """Area (in^2) of either surface that lies inside the other part, and where."""
    lo, hi = np.maximum(x[2], y[2]) - .01, np.minimum(x[3], y[3]) + .01
    best = (0.0, None)
    for a, b in ((x, y), (y, x)):
        q, each = surface(a[5], lo, hi)
        if len(q):
            i = inside(q, b[5])
            if i.any() and i.sum() * each > best[0]:
                best = (i.sum() * each, q[i].mean(0))
    return best


def load(names):
    items = []
    for n in names:
        try:
            d = mesh_subsystem(n)
        except Exception as e:                               # another worker may be mid-edit
            print(f"skipped {n}: {e}")
            continue
        for p in d["parts"]:
            if not p["collide"]:
                continue
            v, t, off = [], [], 0
            for q in p["prims"]:
                me = d["meshes"][q[0]]
                v.append(me["v"]); t.append(me["t"].astype(int) + off); off += len(me["v"])
            v, t = np.concatenate(v).astype(float), np.concatenate(t)
            g = fcl.BVHModel()
            g.beginModel(len(v), len(t)); g.addSubModel(v, t); g.endModel()
            lo, hi = v.min(0), v.max(0)
            box = np.array([[x, y, z, 1] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
            items.append(dict(sub=n, name=p["name"], fits=p["fits"], group=p["group"], m=p["m"], geo=g, box=box, tri=v[t]))
    return items


def placed(L, joints):
    pose, o = {}, []
    joints = full_joints(joints)
    for it in L:
        if it["group"] not in pose:
            pose[it["group"]] = group_matrix(it["group"], joints)
        m = pose[it["group"]] @ it["m"]
        c = (it["box"] @ m.T)[:, :3]
        o.append([it, m, c.min(0) + .004, c.max(0) - .004, fcl.CollisionObject(it["geo"], fcl.Transform(m[:3, :3], m[:3, 3])), None])
    return o


def world_tri(x):
    if x[5] is None:
        x[5] = x[0]["tri"] @ x[1][:3, :3].T + x[1][:3, 3]
    return x


def compare(A, B, joints, tag, hits):
    a = placed(A, joints)
    b = None if B is A else placed(B, joints)
    for x, y in (itertools.combinations(a, 2) if b is None else itertools.product(a, b)):
        if (x[2] > y[3]).any() or (y[2] > x[3]).any() or allowed(x[0], y[0]):
            continue
        k = (x[0]["sub"], x[0]["name"], y[0]["sub"], y[0]["name"])
        if hits.get(k, (0,))[0] > 0.5 or not fcl.collide(x[4], y[4], fcl.CollisionRequest(), fcl.CollisionResult()):
            continue
        area, at = overlap(world_tri(x), world_tri(y))
        if area > MIN_AREA and area > hits.get(k, (0,))[0]:
            hits[k] = (area, tag, at)


def seed_sweep(items):
    """Roll a full-size Seed down its path and out at several hood angles; list parts it should not touch."""
    from .states import seed_path
    d = mesh_subsystem("seed")["meshes"][0]
    g = fcl.BVHModel()
    g.beginModel(len(d["v"]), len(d["t"])); g.addSubModel(d["v"].astype(float), d["t"].astype(int)); g.endModel()
    hit = {}
    for th in (P.HOOD_MAX, 40, P.HOOD_MIN):
        path = seed_path(th)
        ux, uz = np.cos(np.radians(th)), np.sin(np.radians(th))
        path += [[path[-1][0] + ux * s, path[-1][1] + uz * s] for s in (4, 8, 14, 22)]
        pts = [(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f) for a, b in zip(path, path[1:]) for f in np.arange(0, 1, 1 / max(int(np.hypot(b[0] - a[0], b[1] - a[1]) / .4), 1))]
        obs = placed([i for i in items if "Seed" not in i["fits"]], {**BASE, "hood": th})
        for x, z in pts:
            o = fcl.CollisionObject(g, fcl.Transform(np.eye(3), np.array([x, 0, z])))
            lo, hi = np.array([x - P.SR, -P.SEED_L / 2, z - P.SR]), np.array([x + P.SR, P.SEED_L / 2, z + P.SR])
            for it, _, a, b, ob, _ in obs:
                if it["name"] not in hit and not ((a > hi).any() or (b < lo).any()) and fcl.collide(o, ob, fcl.CollisionRequest(), fcl.CollisionResult()):
                    hit[it["name"]] = f"hood {th:.0f}, Seed at x {x:.1f}, z {z:.1f}"
    return hit


def wires_in_parts(items):
    """Center line of every wire against every solid part: a wire may only be inside the devices it plugs into."""
    from .wiring import resample, routes
    out, obs = [], [world_tri(o) for o in placed(items, BASE)]
    for q in routes():
        p = np.concatenate([resample(w, step=.12) for _, w, _ in q["path"]])
        for o in obs:
            if o[0]["name"] in (q["a"], q["b"]):
                continue
            k = p[((p > o[2]) & (p < o[3])).all(1)]
            if len(k):
                i = inside(k, o[5])
                if i.any():
                    out.append(f"WIRE {q['name']} runs through {o[0]['name']}   [{i.sum()} points, at {np.round(k[i].mean(0), 1)}]")
    return out


def main(names=None, quick=False):
    t0 = time.time()
    items = load(names or available())
    by, hits = defaultdict(list), {}
    for it in items:
        by[it["group"]].append(it)
    compare(items, items, BASE, "stowed", hits)
    print(f"{len(items)} parts, stowed pose checked in {time.time() - t0:.0f} s", flush=True)

    def sweep(groups, values, tag, extra=None):
        mine = [i for i in items if i["group"] in groups]
        rest = [i for i in items if i["group"] not in groups]
        for v in values:
            compare(mine, rest, {**BASE, **(extra or {}), **{g: v for g in groups}}, f"{tag} {v:.0f}", hits)
    n = 5 if quick else 1
    sweep(["hood"], np.arange(P.HOOD_STOP[0], P.HOOD_STOP[1], 3 * n), "hood")
    sweep(["latch"], [0, 3, 6, 9, 11], "latch", {"hood": P.HOOD_TRIP})
    sweep(["hooks"], np.arange(P.HOOK_STOW, 1, 6 * n), "hooks", {"hood": P.HOOD_TRIP, "latch": 11})
    sweep(["bumpers"], [.3, 1, 2, 4, 7], "bumpers up")
    if "undercover" in by:
        sweep(["undercover"], [-.1, -.3, -.6, -1, -2, -4, -8], "under cover down")
    for s in ("fl", "fr", "rl", "rr"):
        sweep([f"steer_{s}", f"wheel_{s}"][:1], np.arange(15, 360, 15 * n), f"steer {s}")
        mine, rest = by[f"wheel_{s}"], [i for i in items if i["group"] not in (f"steer_{s}", f"wheel_{s}")]
        for v in np.arange(15, 360, 15 * n):
            compare(mine, rest, {**BASE, f"steer_{s}": v}, f"steer {s} {v:.0f}", hits)
    spin = [g for g in by if G[g]["kind"] == "spin" and not g.startswith("wheel")]
    mine, rest = [i for i in items if i["group"] in spin], [i for i in items if i["group"] not in spin]
    for v in (11, 23):
        compare(mine, rest, {**BASE, **{g: v for g in spin}}, f"shafts turned {v}", hits)
    out = sorted(((v, k) for k, v in hits.items()), key=lambda r: -r[0][0])
    for (area, tag, at), (sa, a, sb, b) in out:
        print(f"{area:7.2f} in2  {sa}: {a}  x  {sb}: {b}   [{tag}, at x {at[0]:.1f} y {at[1]:.1f} z {at[2]:.1f}]")
    seeds = seed_sweep(items)
    for nm, tag in sorted(seeds.items()):
        print(f"SEED hits {nm}   [{tag}]")
    wires = wires_in_parts(items) if "wiring" in (names or available()) else []
    print("\n".join(wires))
    print(f"{len(out)} overlaps, {len(wires)} wires through parts, {len(seeds)} unintended Seed contacts, {time.time() - t0:.0f} s")
    return len(out) + len(wires) + len(seeds)


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    from .slots import slot
    with slot():
        bad = main(a[0].split(",") if a else None, "--quick" in sys.argv)
    sys.exit(1 if bad else 0)
