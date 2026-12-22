"""Build every subsystem in parallel and write STEP, GLB and the data the viewer and game read.

    python -m robot.export [--fresh] [--no-step] [--only name,name]
Outputs in build/: robot.glb (one node per part), robot_lite.glb (merged per moving group and material, for the game and film),
field.glb, seed.glb, manifest.json (parts, joints, states, belts, limits, parts list, checks), robot.step
"""
import hashlib
import json
import os
import pickle
import re
import struct
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT, CACHE, COTS = ROOT / "build", ROOT / "build" / "cache", ROOT / "cots_cad"
SHARED = ["params", "lib", "cots", "mesh", "kinematics"]
IN = 25.4


def deps(name, seen=()):
    """The module and every robot module it imports, apart from the shared ones."""
    src = (ROOT / "robot" / f"{name}.py").read_text(encoding="utf8")
    found = set(re.findall(r"from \.(\w+) import", src)) | {w for g in re.findall(r"from \. import ([\w, ]+)", src) for w in re.findall(r"\w+", g)}
    out = [name]
    for n in sorted(found):
        if n not in SHARED and n not in (*seen, *out) and (ROOT / "robot" / f"{n}.py").exists():
            out += [d for d in deps(n, (*seen, *out)) if d not in out]
    return out


def key(name):
    h = hashlib.sha256()
    for n in SHARED + deps(name):
        h.update((ROOT / "robot" / f"{n}.py").read_bytes())
    return h.hexdigest()[:16]


def loc_matrix(loc):
    t = loc.wrapped.Transformation()
    m = np.eye(4)
    for r in range(3):
        for c in range(4):
            m[r, c] = t.Value(r + 1, c + 1)
    m[:3, 3] /= IN
    return m


# ------------------------------------------------------------------ vendor meshes
def crisp(v, t, deg=35.0):
    """Vertex normals that keep edges sharper than `deg`."""
    _, w = np.unique(np.round(v * 2000).astype(np.int64), axis=0, return_inverse=True)
    w = w.reshape(-1)[t]
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    un = fn / np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    cw, cf = w.reshape(-1), np.repeat(np.arange(len(t)), 3)
    order = np.argsort(cw, kind="stable")
    out = np.zeros((len(cw), 3))
    starts = np.flatnonzero(np.r_[True, np.diff(cw[order]) > 0, True])
    ct = np.cos(np.radians(deg))
    for a, b in zip(starts[:-1], starts[1:]):
        idx = order[a:b]
        f = cf[idx]
        out[idx] = ((un[f] @ un[f].T) > ct) @ fn[f]
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)
    raw = np.concatenate([v[t.reshape(-1)], out], axis=1)
    _, first, inv = np.unique(np.round(raw * 4000).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    return raw[first, :3].astype("f4"), raw[first, 3:].astype("f4"), inv.reshape(-1, 3).astype("u4")


def cots_material(rgb):
    hi, lo = max(rgb), min(rgb)
    if hi - lo > .28:
        return "Colored plastic"
    return "Black plastic" if hi < .4 else "7075, clear anodize" if hi < .95 else "White vinyl" if lo > .97 else "6061, bare"


def cots_meshes(k):
    f = CACHE / f"cots-{k}.pkl"
    src = COTS / "round" / f"{k}.npz"                       # finer mesh of the same solid, made by robot.cots_round
    src = src if src.exists() else COTS / f"{k}.npz"
    if f.exists() and f.stat().st_mtime > src.stat().st_mtime:
        return pickle.loads(f.read_bytes())
    from .mesh import feature_edges
    z, meta, out = np.load(src), json.loads((COTS / f"{k}.json").read_text(encoding="utf8")), []
    for i, b in enumerate(meta["bodies"]):
        v, t = z[f"body{i:02d}_verts"], z[f"body{i:02d}_tris"].astype(int)
        if not len(t):
            continue
        V, N, T = crisp(v, t)
        rgb = tuple(b.get("rgb") or (.1, .1, .1))
        if rgb[0] > .5 and .05 < rgb[2] - rgb[0] < .4:      # CAD-default steel blue: the real parts are bare aluminum or steel
            rgb = (.77, .78, .80)
        out.append(dict(v=V, n=N, t=T, e=feature_edges(v, t, 50.0).astype("f4"), rgb=rgb, mat=cots_material(rgb)))
    CACHE.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(f".{os.getpid()}")
    tmp.write_bytes(pickle.dumps(out))
    os.replace(tmp, f)
    return out


def mesh_subsystem(name):
    """Worker: build one subsystem and tessellate each distinct shape once. Returns picklable data."""
    f = CACHE / f"{name}-{key(name)}.pkl"
    if f.exists():
        return pickle.loads(f.read_bytes())
    from .assembly import build_subsystem
    from .lib import MATERIALS, Cots
    from .mesh import ANG, BENT, TOL, tessellate
    parts, t0 = build_subsystem(name), time.time()
    fine = name != "field"
    meshes, ids, out = [], {}, []
    for p in parts:
        prims, com, vol, cots = [], np.zeros(3), 0.0, None
        for b in p.bodies:
            if isinstance(b.shape, Cots):
                cots = b.shape.key
                if cots not in ids:
                    ids[cots] = []
                    for cm in cots_meshes(cots):
                        ids[cots].append((len(meshes), cm["rgb"], cm["mat"]))
                        meshes.append(dict(v=cm["v"], n=cm["n"], t=cm["t"], e=cm["e"]))
                prims += [(i, tuple(round(float(x), 4) for x in rgb), mat) for i, rgb, mat in ids[cots]]
                v = np.concatenate([meshes[i]["v"] for i, _, _ in ids[cots]])
                c, w = (v.min(0) + v.max(0)) / 2, max(p.lb, 1e-6)
            else:
                k = id(b.shape)
                if k not in ids:
                    ids[k] = len(meshes)
                    v, n, t, e = tessellate(b.shape, *(((BENT if b.mat.startswith(("Wire", "HTD belt", "Braided")) else (TOL, ANG)) if fine else (0.2, 0.2))))
                    ce = b.shape.center()
                    meshes.append(dict(v=v, n=n, t=t, e=e, vol=abs(b.shape.volume), c=np.array([ce.X, ce.Y, ce.Z]) / IN))
                me = meshes[ids[k]]
                d, rgb, _, _ = MATERIALS[b.mat]
                prims.append((ids[k], tuple(round(float(x), 4) for x in (b.color or rgb)), b.mat))
                c, w = me["c"], me["vol"] * d
            com += c * w
            vol += w
        out.append(dict(name=p.name, path=p.path, group=p.group, mat=p.mat, pn=p.pn, vendor=p.vendor, lb=float(p.lb), note=p.note, explode=p.explode,
                        fits=p.fits, collide=p.collide, qty=p.qty, wire=p.wire, cots=cots, prims=prims, m=loc_matrix(p.loc), com=com / max(vol, 1e-9)))
    data = dict(name=name, parts=out, meshes=meshes)
    CACHE.mkdir(parents=True, exist_ok=True)
    for old in CACHE.glob(f"{name}-*.pkl"):
        old.unlink()
    f.write_bytes(pickle.dumps(data))
    print(f"  {name}: {len(out)} parts, {sum(len(m['t']) for m in meshes) // 1000}k unique triangles, meshed in {time.time() - t0:.0f} s", flush=True)
    return data


# ------------------------------------------------------------------ GLB
class Glb:
    def __init__(self):
        self.j = dict(asset=dict(version="2.0", generator="build123d robot exporter"), scene=0, scenes=[dict(nodes=[0])],
                      nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[], buffers=[])
        self.bin, self.mats, self.meshes, self.geo = bytearray(), {}, {}, {}

    def acc(self, a, target=None):
        ct = {"f4": 5126, "u4": 5125}[a.dtype.str[1:]]
        self.bin += b"\0" * (-len(self.bin) % 4)
        bv = dict(buffer=0, byteOffset=len(self.bin), byteLength=a.nbytes)
        if target:
            bv["target"] = target
        self.j["bufferViews"].append(bv)
        self.bin += a.tobytes()
        d = dict(bufferView=len(self.j["bufferViews"]) - 1, componentType=ct, count=len(a), type="VEC3" if a.ndim == 2 else "SCALAR")
        if a.ndim == 2:
            d.update(min=[float(x) for x in a.min(0)], max=[float(x) for x in a.max(0)])
        self.j["accessors"].append(d)
        return len(self.j["accessors"]) - 1

    def material(self, rgb, mat):
        """Material name = the key in lib.MATERIALS ('edge' for outline segments); color may be overridden per body."""
        k = (rgb, mat)
        if k not in self.mats:
            from .lib import MATERIALS
            _, _, metal, rough = MATERIALS.get(mat, (0, 0, 0.0, 1.0))
            lin = [((c + .055) / 1.055) ** 2.4 if c > .04045 else c / 12.92 for c in rgb]
            a = {"Polycarbonate, clear": .28, "Polycarbonate, smoked": .55}.get(mat, 1.0)
            m = dict(name=mat, doubleSided=True, pbrMetallicRoughness=dict(baseColorFactor=[*lin, a], metallicFactor=metal, roughnessFactor=rough))
            if a < 1:
                m["alphaMode"] = "BLEND"
            self.mats[k] = len(self.j["materials"])
            self.j["materials"].append(m)
        return self.mats[k]

    def prim(self, gkey, me, rgb, mat, edges=True):
        if gkey not in self.geo:
            self.geo[gkey] = (self.acc(me["v"], 34962), self.acc(me["n"], 34962), self.acc(me["t"].reshape(-1), 34963),
                              self.acc(me["e"], 34962) if edges and len(me["e"]) else None)
        v, n, t, e = self.geo[gkey]
        ps = [dict(attributes=dict(POSITION=v, NORMAL=n), indices=t, material=self.material(rgb, mat))]
        if e is not None:
            ps.append(dict(attributes=dict(POSITION=e), mode=1, material=self.material((.03, .035, .045), "edge")))
        return ps

    def mesh(self, sub, prims, meshes, edges=True):
        k = (sub, tuple(prims))
        if k not in self.meshes:
            self.j["meshes"].append(dict(primitives=[q for mi, rgb, mat in prims for q in self.prim((sub, mi), meshes[mi], rgb, mat, edges)]))
            self.meshes[k] = len(self.j["meshes"]) - 1
        return self.meshes[k]

    def node(self, name, parent=None, m=None, **kw):
        n = dict(name=name, **kw)
        if m is not None and not np.allclose(m, np.eye(4)):
            n["matrix"] = [float(x) for x in np.asarray(m).T.reshape(-1)]
        self.j["nodes"].append(n)
        i = len(self.j["nodes"]) - 1
        if parent is not None:
            self.j["nodes"][parent].setdefault("children", []).append(i)
        return i

    def write(self, path):
        self.bin += b"\0" * (-len(self.bin) % 4)
        self.j["buffers"] = [dict(byteLength=len(self.bin))]
        js = json.dumps(self.j, separators=(",", ":")).encode()
        js += b" " * (-len(js) % 4)
        Path(path).write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(self.bin)) + struct.pack("<II", len(js), 0x4E4F534A) + js +
                               struct.pack("<II", len(self.bin), 0x004E4942) + self.bin)


# glTF is meters and Y-up; everything below the root stays in inches and Z-up
ROOT_M = np.array([[.0254, 0, 0, 0], [0, 0, .0254, 0], [0, -.0254, 0, 0], [0, 0, 0, 1.0]])


def group_nodes(g, root, used):
    """Nested joint nodes. Each joint node sits at its origin with identity rotation = zero pose."""
    from .assembly import trans
    from .kinematics import G
    gn, org = {}, {}

    def make(k):
        if k in gn:
            return
        d = G[k]
        par = d["parent"]
        if par:
            make(par)
        o = np.array(d["origin"], float)
        gn[k] = g.node(f"group:{k}", gn[par] if par else root, trans(o - org[par]) if par else trans(o))
        org[k] = o
    for k in used:
        make(k)
    return gn, org


def write_glb(path, data, plain=False):
    from .assembly import trans
    g = Glb()
    root = g.node("root", m=ROOT_M)
    gn, org = ({}, {}) if plain else group_nodes(g, root, {p["group"] for d in data for p in d["parts"]} | {"chassis"})
    for d in data:
        for p in d["parts"]:
            m = p["m"] if plain else trans(-org[p["group"]]) @ p["m"]
            g.node(p["name"], root if plain else gn[p["group"]], m, mesh=g.mesh(d["name"], p["prims"], d["meshes"]), extras=dict(id=p["id"]))
    g.write(path)


def write_lite(path, data):
    """One mesh per (moving group, material, color): a few dozen draw calls. Small hardware is left out."""
    from .assembly import trans
    buckets = {}
    for d in data:
        for p in d["parts"]:
            if "Hardware" in p["path"]:
                continue
            for mi, rgb, mat in p["prims"]:
                buckets.setdefault((p["group"], mat, rgb), []).append((d["meshes"][mi], p["m"]))
    g = Glb()
    root = g.node("root", m=ROOT_M)
    gn, org = group_nodes(g, root, {k[0] for k in buckets} | {"chassis"})
    for (grp, mat, rgb), items in buckets.items():
        V, N, T, off = [], [], [], 0
        for me, m in items:
            m = trans(-org[grp]) @ m
            V.append(me["v"] @ m[:3, :3].T + m[:3, 3])
            N.append(me["n"] @ m[:3, :3].T)
            T.append(me["t"] + off)
            off += len(me["v"])
        me = dict(v=np.concatenate(V).astype("f4"), n=np.concatenate(N).astype("f4"), t=np.concatenate(T).astype("u4"), e=())
        g.j["meshes"].append(dict(primitives=g.prim((grp, mat, rgb), me, rgb, mat, False)))
        g.node(f"{grp}|{mat}", gn[grp], mesh=len(g.j["meshes"]) - 1)
    g.write(path)
    return sum(len(me["t"]) for v in buckets.values() for me, _ in v)


# ------------------------------------------------------------------ STEP
def write_step(names):
    """Worker: the robot in its starting pose as a colored, named STEP assembly, vendor solids included."""
    from build123d import Color, Compound, Location, export_step, import_brep, import_step
    from .assembly import build_subsystem, full_joints, group_matrix
    from .lib import MATERIALS, Cots
    from .states import BASE
    f, stamp = OUT / "robot.step", OUT / ".step"
    sig = "".join(key(n) for n in names) + key("states")
    if f.exists() and stamp.exists() and stamp.read_text() == sig:
        return f
    joints, vend, subs = full_joints(BASE), {}, []
    from nanocct.gp import gp_Trsf

    def to_loc(m):
        t = gp_Trsf()
        t.SetValues(*[float(x) * (IN if c == 3 else 1) for r in range(3) for c, x in enumerate(m[r])])
        return Location(t)
    for name in names:
        kids = []
        for p in build_subsystem(name):
            at = to_loc(group_matrix(p.group, joints)) * p.loc
            for i, b in enumerate(p.bodies):
                if isinstance(b.shape, Cots):
                    k = b.shape.step
                    src = next((COTS / f"{k}{x}" for x in (".step", ".brep") if (COTS / f"{k}{x}").exists()), None)
                    if src is None:
                        continue
                    if k not in vend:
                        vend[k] = import_brep(str(src)) if src.suffix == ".brep" else import_step(str(src))
                    s = vend[k].moved(at)
                    s.label = p.name
                else:
                    s = b.shape.moved(at)
                    s.label = p.name if len(p.bodies) == 1 else f"{p.name} / {i + 1}"
                    s.color = Color(*(b.color or MATERIALS[b.mat][1]))
                kids.append(s)
        subs.append(Compound(label=name, children=kids))
    export_step(Compound(label="OPUS", children=subs), str(f))
    stamp.write_text(sig)
    return f


def manifest(data):
    from . import params as P
    from .assembly import MISC_LB, bom
    from .ballistics import EXIT_RATIO, table
    from .kinematics import BELTS, G, RATIO
    from .states import build_states, seed_path
    try:
        from .hood import CORD
    except ImportError:
        CORD = None
    parts = []
    for d in data:
        for p in d["parts"]:
            c = (p["m"] @ np.append(p["com"], 1))[:3]
            parts.append(dict(id=p["id"], name=p["name"], path=p["path"], group=p["group"], mat=p["mat"], pn=p["pn"], vendor=p["vendor"], lb=round(p["lb"], 4),
                              note=p["note"], explode=p["explode"], qty=p["qty"], c=[round(float(x), 2) for x in c], **(dict(wire=p["wire"]) if p["wire"] else {})))
    robot = [p for p in parts if p["path"].split("/")[0] not in ("Field", "Seed")]
    lim = dict(perimeter=P.MAX_PERIMETER, frame=[P.FRAME_L, P.FRAME_W], bumper_t=P.BUMPER_T, bumper_z=[P.BZ0, P.BZ1], start_h=P.MAX_START_H, match_h=P.MAX_MATCH_H, ext=P.MAX_EXTENSION,
               weight=P.MAX_WEIGHT, weight_bumpers=P.MAX_WEIGHT_BUMPERS, motors=P.MAX_MOTORS, cube=P.R207_CUBE)
    keys = "R1 R2 L1 L2 KICK FW S1 S2 PIN JACK HPIV RIDGE HOOD_MIN HOOD_MAX HOOD_TRIP HOOK_STOW DRUM_R RHO MOUTH FACE WX WY WHEEL_R PARK_S BARN_A DRIVE_RATIO STEER_RATIO ALPHA LIP HX HY".split()
    fkeys = "FIELD_L FIELD_W SILO_W SILO_H SILO_D SILO_T SILO_HOLE_D SILO_HOLE_Z SILO_HOLE_Y SILO_SHELF SILO_EXIT SILO_GUARD_GAP SILO_X DOOR_H PORT_W PORT_H PORT_Z CHUTE_H CHUTE_W CHUTE_Z BARN_W BARN_H BARN_D BARN_FLAT_W BARN_GAP BARN_SLOPE".split()
    return dict(parts=parts, groups=G, ratio=RATIO, belts=BELTS, cord=CORD, states=build_states(), limits=lim, bom=bom(robot), misc_lb=MISC_LB, seed=dict(L=P.SEED_L, D=P.SEED_D, lb=P.SEED_LB),
                seed_path=seed_path(), dims={k: getattr(P, k) for k in keys}, field={k: getattr(P, k) for k in fkeys}, shots=dict(silo=table("silo"), door=table("door"), exit_ratio=EXIT_RATIO))


def main(fresh=False, step=True, only=None):
    from .assembly import available
    t0 = time.time()
    CACHE.mkdir(parents=True, exist_ok=True)
    if fresh:
        for f in [*CACHE.glob("*.pkl"), *OUT.glob(".step*")]:
            f.unlink()
    robot = [n for n in available() if not only or n in only]
    names = robot + ["field", "seed"]
    miss = [n for n in names if not (CACHE / f"{n}-{key(n)}.pkl").exists()]
    if miss:
        print(f"building {', '.join(miss)}", flush=True)
    with ProcessPoolExecutor(min(5, max(2, (os.cpu_count() or 4) // 2))) as ex:
        st = ex.submit(write_step, robot) if step and not only else None
        data = list(ex.map(mesh_subsystem, names)) if miss else [mesh_subsystem(n) for n in names]
        i = 0
        for d in data:
            for p in d["parts"]:
                p["id"] = i
                i += 1
        by = {d["name"]: d for d in data}
        rd = [by[n] for n in robot]
        write_glb(OUT / "robot.glb", rd)
        tri = write_lite(OUT / "robot_lite.glb", rd)
        write_glb(OUT / "field.glb", [by["field"]], plain=True)
        write_glb(OUT / "seed.glb", [by["seed"]], plain=True)
        man = manifest(data)
        from .checks import run as run_checks
        man["checks"] = run_checks(data, man)
        (OUT / "manifest.json").write_text(json.dumps(man, separators=(",", ":")))
        print(f"meshes and manifest ready in {time.time() - t0:.0f} s: {sum(len(d['parts']) for d in rd)} parts, lite model {tri // 1000}k triangles, robot.glb {(OUT / 'robot.glb').stat().st_size / 1e6:.0f} MB", flush=True)
        if st:
            print(f"STEP: {st.result().name} {(OUT / 'robot.step').stat().st_size / 1e6:.0f} MB ({time.time() - t0:.0f} s)", flush=True)
    return man


if __name__ == "__main__":
    only = next((a.split("=")[1].split(",") for a in sys.argv if a.startswith("--only=")), None)
    m = main("--fresh" in sys.argv, "--no-step" not in sys.argv, only)
    for c in m["checks"]["rules"]:
        print(("PASS " if c["ok"] else "FAIL ") + f"{c['rule']:<40} {c['value']:<34} limit {c['limit']}")
