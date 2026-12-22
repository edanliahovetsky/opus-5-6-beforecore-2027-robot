"""Blocky stand-in from the 2-D skeleton, so the viewer and game can be built before the real modules exist. Not used once they do."""
from .lib import *
from . import params as P


def build():
    from analysis import skeleton as S
    m = Model("Stand-in")
    grp = {"drum": "drum", "disc": "drum", "drum shaft": "drum", "KICK sleeve": "kicker", "KICK cradle": "kicker", "L1 sleeve": "l1", "L1 cradle": "l1", "L2 sleeve": "l2", "L2 cradle": "l2", "R1": "r1", "R2": "r2", "bumper": "bumpers", "pinion": "pinion"}
    polys = [(n.rstrip("'"), s, y0, y1, {"hood": "hood", "hook": "hooks"}.get(mv) or grp.get(n.rstrip("'"), "chassis")) for n, s, y0, y1, mv, t in S.B] + [("Box plate", S.plate_s, 5.5, 5.75, "chassis"), ("Box plate", S.plate_s, -5.75, -5.5, "chassis")]
    for i, (n, s, y0, y1, g) in enumerate(polys):
        for q in (s.geoms if hasattr(s, "geoms") else [s]):
            sk = Polygon(*_pts(q.exterior), align=None)
            for h in q.interiors:
                sk = sk - Polygon(*_pts(h), align=None)
            mat = "7075, red anodize" if g in ("hood", "hooks") else "Cordura, red" if g == "bumpers" else "Silicone 45A, red" if g in ("r1", "r2", "l1", "l2", "kicker") else "HTD belt" if "belt" in n else "6061, clear anodize"
            m.add(f"{n} {i}", extrude(sk, (y1 - y0) * IN).moved(Location((0, y0 * IN, 0), (-90, 0, 0))), group=g, mat=mat, lb=1.0)
    for nm, sx, sy in (("fl", 1, 1), ("fr", 1, -1), ("rl", -1, 1), ("rr", -1, -1)):
        m.add(f"Wheel {nm}", cyl(P.WHEEL_R, P.WHEEL_W).moved(Location((sx * P.WX * IN, (sy * P.WY - P.WHEEL_W / 2) * IN, P.WHEEL_R * IN), (-90, 0, 0))), group=f"wheel_{nm}", mat="Wheel tread", lb=.8)
        m.add(f"Fork {nm}", box(-.8, .8, -1.45, 1.45, 4.1, 4.4).moved(loc(sx * P.WX, sy * P.WY)), group=f"steer_{nm}", lb=.8)
    return m.parts


def _pts(ring):
    c = [(x * IN, -z * IN) for x, z in ring.simplify(.01).coords]
    return c[:-1]
