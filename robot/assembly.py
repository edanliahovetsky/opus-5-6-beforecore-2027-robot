"""Top-level assembly: which modules make the robot, joint transforms, and the rolled-up parts list."""
import importlib
import re
from collections import OrderedDict
from pathlib import Path
import numpy as np
from . import params as P
from .kinematics import G, RATIO

SUBSYSTEMS = ["drivetrain", "chassis", "bumpers", "intake", "lane", "shooter", "hood", "hooks", "electrical", "wiring"]
MISC_LB = 1.5                 # zip ties, threadlocker, tape, labels: allowance, not modeled


def available():
    return [n for n in SUBSYSTEMS if (Path(__file__).parent / f"{n}.py").exists()] or ["standin"]


def build_subsystem(name):
    if name == "seed":
        from .lib import Part, Location
        from .seed import seed_bodies
        return [Part("Seed", seed_bodies(), Location(), "Seed", "seed", "Seed foam", "9.75 in PE foam football", "Voit class", P.SEED_LB)]
    return importlib.import_module(f"robot.{name}").build()


def trans(v):
    m = np.eye(4)
    m[:3, 3] = v
    return m


def rot(axis, deg):
    x, y, z = np.asarray(axis, float) / np.linalg.norm(axis)
    c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg))
    m = np.eye(4)
    m[:3, :3] = [[c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s], [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
                 [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)]]
    return m


def full_joints(j):
    """Adds the gear-coupled shafts (hood pinion train) to a pose that only names real joints."""
    j = dict(j)
    for g, (drv, r) in RATIO.items():
        if drv == "hood":
            j.setdefault(g, r * (j.get("hood", 0) - P.HOOD_MAX))
    return j


def group_matrix(g, joints):
    """4x4 (inches, robot frame): modeled zero pose -> the pose in `joints` {group: value}."""
    k = G[g]
    q = joints.get(g, 0.0)
    o = np.array(k["origin"], float)
    m = trans(np.array(k["axis"], float) * q) if k["kind"] == "slide" else trans(o) @ rot(k["axis"], q) @ trans(-o) if q else np.eye(4)
    return group_matrix(k["parent"], joints) @ m if k["parent"] else m


def pose_matrix(p):
    return trans((p["x"], p["y"], p["z"])) @ rot((0, 0, 1), p["yaw"]) @ rot((0, 1, 0), p["pitch"])


def base_name(n):
    n = re.sub(r" \d+$", "", n)
    return re.sub(r" (FL|FR|RL|RR|L|R|left|right)$", "", n)


SHARED = "Used in several places"


def bom(parts):
    """Group identical items. `parts` are manifest dicts."""
    rows = OrderedDict()
    for p in parts:
        nm = base_name(p["name"])
        custom = p["pn"].startswith("Custom")
        key = (p["path"].split("/")[0] if custom else "", nm if custom else p["pn"], p["vendor"], p["mat"] if custom else "")
        sub = p["path"].split("/")[0]
        r = rows.setdefault(key, dict(sub=sub, name=nm, pn=p["pn"], vendor=p["vendor"], mat=p["mat"], qty=0, lb=0.0, ids=[]))
        if r["sub"] != sub:
            r["sub"] = SHARED
        r["qty"] += p["qty"]
        r["lb"] += p["lb"]
        r["ids"].append(p["id"])
    out = sorted(rows.values(), key=lambda r: r["sub"] == SHARED)   # shared rows last, the rest keep build order
    for r in out:
        r["lb"] = round(r["lb"], 3)
    return out
