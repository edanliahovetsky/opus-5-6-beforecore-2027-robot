"""Rule, weight and envelope checks on the real meshes in every pose. Interference lives in robot/interference.py."""
import numpy as np
from . import params as P
from .kinematics import G


def seed_clearance(seed, at, roller):
    """Smallest gap in inches between a Seed mesh centered at (x, z) and a lane roller. Negative means squeeze."""
    c = getattr(P, {"r1": "R1", "r2": "R2", "l1": "L1", "l2": "L2", "kicker": "KICK"}[roller])
    y = np.abs(seed[:, 1])
    r = np.full(len(seed), P.VEC_R if roller == "r2" else P.ROLL)
    if roller in ("l1", "l2", "kicker"):
        r[np.abs(y - P.CRADLE_Y) <= P.CRADLE_W / 2] = P.CRADLE_R
    return float((np.hypot(seed[:, 0] + at[0] - c[0], seed[:, 2] + at[1] - c[1]) - r).min())


def run(data, man):
    from .assembly import full_joints, group_matrix, pose_matrix
    robot = [(d, p) for d in data if d["name"] not in ("field", "seed") for p in d["parts"]]
    rules, per = [], {}

    def add(rule, value, limit, ok, state=""):
        rules.append(dict(rule=rule, value=value, limit=limit, ok=bool(ok), state=state))
    # vertices in the zero pose, merged per group (bumpers separate)
    vs, lb = {}, {}
    for d, p in robot:
        k = (p["group"], d["name"] == "bumpers" and p["group"] == "bumpers")
        for pr in p["prims"]:
            v = d["meshes"][pr[0]]["v"]
            vs.setdefault(k, []).append((v @ p["m"][:3, :3].T + p["m"][:3, 3], p["name"]))
        c = (p["m"] @ np.append(p["com"], 1))[:3]
        a = lb.setdefault(p["group"], [0.0, np.zeros(3)])
        a[0] += p["lb"]
        a[1] += p["lb"] * c
    batt = sum(p["lb"] for _, p in robot if p["name"].startswith("Battery ES17"))
    bump = sum(p["lb"] for _, p in robot if p["group"] == "bumpers")
    total = sum(p["lb"] for _, p in robot) + man["misc_lb"]
    bare = total - batt - bump
    add("R104 frame perimeter", f"{2 * (P.FRAME_L + P.FRAME_W):.1f} in", f"{P.MAX_PERIMETER:.0f} in", 2 * (P.FRAME_L + P.FRAME_W) <= P.MAX_PERIMETER)
    add("R103 weight, no bumpers or battery", f"{bare:.1f} lb", f"{P.MAX_WEIGHT:.0f} lb", bare <= P.MAX_WEIGHT)
    add("R408 weight with bumpers", f"{bare + bump:.1f} lb", f"{P.MAX_WEIGHT_BUMPERS:.0f} lb", bare + bump <= P.MAX_WEIGHT_BUMPERS)
    mot = [p["name"] for _, p in robot if "Kraken" in p["name"]]
    add("2027 motor limit", f"{len(mot)}", f"{P.MAX_MOTORS}", len(mot) <= P.MAX_MOTORS)
    prop = [n for n in mot if n.startswith("Drive ")]
    add("R502 propulsion motors", f"{len(prop)}", f"{P.MAX_PROPULSION}", len(prop) <= P.MAX_PROPULSION)
    add("R405 bumper zone covered", f"{P.BZ0:.2f} to {P.BZ1:.2f} in", "2.5 to 5.75 in", P.BZ0 <= 2.5 and P.BZ1 >= 5.75)
    add("R403 bumper depth", f"{P.BUMPER_T:.2f} in", f"{P.BUMPER_MAX_EXT:.1f} in", P.BUMPER_T <= P.BUMPER_MAX_EXT)
    add("R401 bumper each side of a front corner", f"{P.HY - P.MOUTH:.2f} in", "5.0 in or more", P.HY - P.MOUTH >= 5.0)
    sd = next(d for d in data if d["name"] == "seed")
    seed = np.concatenate([sd["meshes"][q[0]]["v"] @ p["m"][:3, :3].T + p["m"][:3, 3] for p in sd["parts"] for q in p["prims"]])
    turning = [r for r, g in P.STAGE.items() if g == "intake"]                      # these keep turning while the second Seed loads
    c1 = {r: seed_clearance(seed, P.S1, r) for r in turning}
    near = min(c1, key=c1.get)
    add("First Seed clear of turning rollers", f"{c1[near]:.2f} in ({near.upper()})", "0.25 in or more", c1[near] >= .25)
    c2 = min(seed_clearance(seed, P.S2, r) for r, g in P.STAGE.items() if g == "hold")
    add("Second Seed clear of the hold rollers", f"{c2:.2f} in", "0.25 in or more", c2 >= .25)
    gap = float(np.hypot(P.S1[0] - P.S2[0], P.S1[1] - P.S2[1])) - P.SEED_D
    add("Gap between two held Seeds", f"{gap:.2f} in", "0.25 in or more", gap >= .25)
    for s in man["states"]:
        j = full_joints(s["joints"])
        ext, top, who, low, cg = 0.0, 0.0, "", 99.0, np.zeros(3)
        for (g, isb), items in vs.items():
            m = group_matrix(g, j)
            for v, name in items:
                w = v @ m[:3, :3].T + m[:3, 3]
                top, low = max(top, float(w[:, 2].max())), min(low, float(w[:, 2].min()))
                if not isb:
                    e = float(max((np.abs(w[:, 0]) - P.HX).max(), (np.abs(w[:, 1]) - P.HY).max()))
                    if e > ext:
                        ext, who = e, name
        for g, (w, mc) in lb.items():
            m = group_matrix(g, j)
            cg += m[:3, :3] @ mc + m[:3, 3] * w
        cg /= max(total - man["misc_lb"], 1e-6)
        n = len([1 for q in s["seeds"] if q["frame"] == "robot" and abs(q["x"]) < P.HX - 2 and q["z"] < P.FW[1]])
        per[s["id"]] = dict(height=round(top, 2), extension=round(ext, 2), by=who, low=round(low, 2), cg=[round(float(c), 2) for c in cg], held=n)
        lim = 0.0 if s["id"] == "start" else P.MAX_EXTENSION
        add(f"Extension, {s['title']}", f"{ext:.2f} in" + (f" ({who})" if ext > .03 else ""), f"{lim:.0f} in", ext <= lim + .03, s["id"])
        lim = P.MAX_START_H if s["id"] == "start" else P.MAX_MATCH_H
        add(f"Height, {s['title']}", f"{top:.1f} in", f"{lim:.0f} in", top <= lim, s["id"])
        add(f"G408 Seeds held, {s['title']}", f"{n}", f"{P.MAX_HELD}", n <= P.MAX_HELD, s["id"])
    return dict(rules=rules, states=per, weight=dict(bare=round(bare, 1), bumpers=round(bump, 1), battery=round(batt, 1), total=round(total, 1)), motors=len(mot))
