"""Watches the whole film for things that pass through each other: robot against field, robot against loose Seeds, Seeds against field.

    python tools/film_check.py [--step 0.1] [--from 0] [--to 95] [--base build]
Needs requirements-dev.txt plus playwright and Edge. Wheels, skids and hooks may rest on the carpet and the Barn; how deep they sink is measured.
"""
import argparse
import sys
import threading
import time
from collections import defaultdict
from pathlib import Path

import fcl
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from robot import params as P                                      # noqa: E402
from robot.assembly import available, group_matrix, trans          # noqa: E402
from robot.export import mesh_subsystem                            # noqa: E402
from robot.kinematics import G                                     # noqa: E402

SINK = .12                                                         # inches a resting part may sink into carpet or ramp
RESTS = ("Wheel", "skid", "Ramp slider", "Nose slider", "Hook tip", "Hook arm")


def bvh(v, t):
    g = fcl.BVHModel()
    g.beginModel(len(v), len(t)); g.addSubModel(v.astype(float), t.astype(int)); g.endModel()
    return g


def merged(parts, meshes):
    V, T, n = [], [], 0
    for p in parts:
        for q in p["prims"]:
            me = meshes[q[0]]
            V.append(me["v"] @ p["m"][:3, :3].T + p["m"][:3, 3]); T.append(me["t"].astype(int) + n); n += len(me["v"])
    return np.concatenate(V), np.concatenate(T)


def poses(o):
    import run
    from playwright.sync_api import sync_playwright
    srv = run.make_server(0)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="msedge", headless=True, args=["--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist"])
        pg = b.new_page(viewport=dict(width=640, height=360))
        pg.goto(f"http://127.0.0.1:{srv.server_address[1]}/film/?w=320&h=180&base=/{o.base.strip('/')}&render=1")
        pg.wait_for_function("window.film", timeout=60000)
        t1 = min(o.t1 or 1e9, pg.evaluate("film.duration") - .001)
        ts = [float(t) for t in np.arange(o.t0, t1, o.step)]
        out = [pg.evaluate("t => film.where(t)", t) for t in ts]
        b.close()
    return list(zip(ts, out))


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--step", type=float, default=.1)
    a.add_argument("--from", dest="t0", type=float, default=0)
    a.add_argument("--to", dest="t1", type=float)
    a.add_argument("--base", default="build")
    o = a.parse_args()
    s0 = time.time()
    mat = lambda m: np.array(m).reshape(4, 4).T
    R = []                                                         # robot: one mesh per (subsystem, group), resting parts on their own
    for n in available():
        d = mesh_subsystem(n)
        by = defaultdict(list)
        for p in d["parts"]:
            if "Hardware" in p["path"] or n == "wiring":
                continue
            k = next((r for r in RESTS if r.lower() in p["name"].lower()), "")
            by[(p["group"], p["name"] if k else p["path"], bool(k))].append(p)
        for (g, nm, rest), L in by.items():
            v, t = merged(L, d["meshes"])
            v = v - np.array(G[g]["origin"])
            hull = v[np.unique(np.concatenate([np.argsort(v @ u)[:40] for u in np.random.default_rng(1).normal(size=(60, 3))]))]
            R.append(dict(g=g, name=nm, rest=rest, geo=bvh(v, t), v=v if rest else hull, lo=v.min(0), hi=v.max(0)))
    d = mesh_subsystem("field")
    F = [(p["name"], *merged([p], d["meshes"])) for p in d["parts"] if "Floor" not in p["path"]]
    F = [(n, fcl.CollisionObject(bvh(v, t)), v.min(0), v.max(0)) for n, v, t in F]
    sd = mesh_subsystem("seed")
    sv, st = merged(sd["parts"], sd["meshes"])
    sgeo, sr = bvh(sv, st), P.SEED_L / 2
    foot, top = -P.FIELD_L / 2 + P.BARN_GAP + P.BARN_D, -P.FIELD_L / 2 + P.BARN_GAP
    sa, ca = np.sin(np.radians(P.BARN_A)), np.cos(np.radians(P.BARN_A))
    bad, sink, when, hit = {}, defaultdict(float), {}, lambda x, y: fcl.collide(x, y, fcl.CollisionRequest(), fcl.CollisionResult())

    def note(k, t, w):
        q = bad.setdefault(k, [t, t, w])
        q[1] = t
    for t, w in poses(o):
        parts = []
        for r in R:
            m = mat(w["groups"][r["g"]])
            c = np.array([[x, y, z, 1] for x in (r["lo"][0], r["hi"][0]) for y in (r["lo"][1], r["hi"][1]) for z in (r["lo"][2], r["hi"][2])]) @ m.T
            parts.append((r, m, c[:, :3].min(0), c[:, :3].max(0), fcl.CollisionObject(r["geo"], fcl.Transform(m[:3, :3], m[:3, 3]))))
        if w["field"]:
            for r, m, lo, hi, ob in parts:
                v = r["v"] @ m[:3, :3].T + m[:3, 3]
                low = -v[:, 2].min()
                if low > .02:
                    sink[(w["scene"], r["name"] if r["rest"] else "BODY " + r["name"], "carpet")] = max(low, sink[(w["scene"], r["name"] if r["rest"] else "BODY " + r["name"], "carpet")])
                for n, fo, a0, a1 in F:
                    if (lo > a1).any() or (a0 > hi).any() or not hit(ob, fo):
                        continue
                    if r["rest"] and n == "Red Barn":
                        q = v[(v[:, 0] > top) & (v[:, 0] < foot)]
                        dep = np.minimum((foot - q[:, 0]) * sa - q[:, 2] * ca, q[:, 0] - top).max() if len(q) else 0
                        k = (w["scene"], r["name"], n)
                        if dep > sink[k]:
                            sink[k], when[k] = dep, w["u"]
                        continue
                    note((w["scene"], "robot " + r["name"], n), t, w["u"])
        for i, m in w["seeds"]:
            m = mat(m); c = m[:3, 3]
            so = fcl.CollisionObject(sgeo, fcl.Transform(m[:3, :3], c))
            if w["field"]:
                if c[2] < P.SR - .06 and w["field"]:
                    note((w["scene"], f"Seed {i}", "carpet"), t, w["u"])
                for n, fo, a0, a1 in F:
                    if not ((c - sr > a1).any() or (a0 > c + sr).any()) and hit(so, fo):
                        note((w["scene"], f"Seed {i}", n), t, w["u"])
            for r, _, lo, hi, ob in parts:
                if r["g"] in ("bumpers",) or r["name"].startswith(("Drivetrain", "Chassis", "Electrical", "Wheel")):
                    if not ((c - sr > hi).any() or (lo > c + sr).any()) and hit(so, ob):
                        note((w["scene"], f"Seed {i}", "robot " + r["name"]), t, w["u"])
    for (sc, x, y), (a0, a1, u) in bad.items():
        print(f"CLIP  {sc}: {x} in {y}, {a0:.1f} to {a1:.1f} s (from {u:.1f} s into the scene)")
    deep = {k: v for k, v in sink.items() if v > SINK or (k[1].startswith("BODY") and v > .02)}
    for (sc, x, y), v in deep.items():
        print(f"SINK  {sc}: {x} sinks {v:.2f} in into {y}" + (f", {when[(sc, x, y)]:.1f} s into the scene" if (sc, x, y) in when else ""))
    print(f"{len(bad)} clips, {len(deep)} parts sink too deep, deepest resting contact {max(sink.values(), default=0):.2f} in, {time.time() - s0:.0f} s")
    return len(bad) + len(deep)


if __name__ == "__main__":
    sys.exit(1 if main() else 0)
