"""Climb statics with the exported robot: back up the 36.87 degree Barn ramp, front bumper dragging for the last inches, then hang on the hooks.
    python -m analysis.climb            uses weight and center of mass from build/manifest.json
"""
import json
from math import cos, degrees, radians, sin, sqrt
from pathlib import Path

import numpy as np

from robot import params as P

A, G = radians(P.BARN_A), 386.1
BC = (P.FACE - .1, P.BZ0 + .1)                            # front bumper bottom corner


def mass():
    m = json.loads((Path(__file__).resolve().parent.parent / "build" / "manifest.json").read_text())
    p = [q for q in m["parts"] if q["path"].split("/")[0] not in ("Field", "Seed")]
    w = sum(q["lb"] for q in p)
    return w + m["misc_lb"], tuple(sum(q["lb"] * q["c"][i] for q in p) / w for i in range(3))


W, CM = mass()
CG = (CM[0], CM[2])


def rotp(p, a):
    return p[0] * cos(a) - p[1] * sin(a), p[0] * sin(a) + p[1] * cos(a)


def pose(u, front):
    """Rear wheels u inches up the ramp, front wheel center at height `front`."""
    r = P.WHEEL_R
    rw = (-u * cos(A) + r * sin(A), u * sin(A) + r * cos(A))
    phi = np.arcsin((rw[1] - front) / (2 * P.WX))
    o = rotp((-P.WX, r), -phi)
    org = (rw[0] - o[0], rw[1] - o[1])
    return phi, (lambda p: tuple(np.add(rotp(p, -phi), org))), rw


def solve(u, mu_b=.35):
    """Grip the driven rear wheels need at this point of the climb."""
    low, lo, hi, mode = (lambda h: pose(u, h)[1](BC)[1]), P.WHEEL_R, 12.0, "wheels"
    if low(lo) < 0:
        mode = "bumper"
        for _ in range(50):
            m = (lo + hi) / 2
            lo, hi = (m, hi) if low(m) < 0 else (lo, m)
    else:
        hi = lo
    phi, w, rw = pose(u, hi)
    p1, cg = (rw[0] - P.WHEEL_R * sin(A), rw[1] - P.WHEEL_R * cos(A)), w(CG)
    p2 = (w((P.WX, P.WHEEL_R) if mode == "wheels" else BC)[0], 0.0)

    def lin(m2):
        a = np.array([[sin(A), -cos(A), m2], [cos(A), sin(A), 1], [0, 0, p2[0] - p1[0] + m2 * (p1[1] - p2[1])]])
        return np.linalg.solve(a, np.array([0, W, W * (cg[0] - p1[0])]))
    if mode == "wheels":
        a, b = 0.0, 2.0
        for _ in range(40):
            m = (a + b) / 2
            n1, f1, _n = lin(-m)
            a, b = (m, b) if f1 > m * n1 else (a, m)
        need = b
    else:
        n1, f1, _n = lin(mu_b)
        need = f1 / n1
    return dict(mode=mode, pitch=degrees(phi), need=need, n1=n1)


def entry(mu, mu_b=.35, ds=.1):
    """Speed (ft/s) at the foot of the ramp that carries the robot far enough for the hooks to drop in."""
    e = worst = 0.0
    for u in np.arange(16, 2 * P.WX, ds):
        r = solve(u, mu_b)
        e += (mu - r["need"]) * r["n1"] * ds if r["mode"] == "bumper" else 0
        worst = min(worst, e)
    for _ in np.arange(P.WX, P.PARK_S + .5, ds):
        e += W * (mu * cos(A) - sin(A)) * ds
        worst = min(worst, e)
    return sqrt(2 * G * -worst / W) / 12


if __name__ == "__main__":
    print(f"robot {W:.1f} lb with bumpers and battery, center of mass x {CM[0]:.2f} y {CM[1]:.2f} z {CM[2]:.2f}")
    for u in (2, 6, 10, 13, 15, 17, 19, 21, 22.2):
        r = solve(u)
        print(f"  rear wheels {u:5.1f} in up: {r['mode']:7s} pitch {r['pitch']:5.1f}, grip needed {r['need']:.2f}")
    for mu in (0, .2, .4, .6, .8):
        print(f"  ramp grip {mu}: entry speed {entry(mu):.1f} ft/s, with a grabby front bumper {entry(mu, .5):.1f} ft/s")
    print(f"hanging: hooks carry {W * sin(A):.0f} lb on a slick ramp ({W * sin(A) / 2:.0f} per hook), front bumper {(P.PARK_S - P.FACE) * sin(A) + P.BZ0 * cos(A):.1f} in above the carpet")
    tip = degrees(np.arctan2(P.WX - CG[0], CG[1]))
    print(f"rolling down over the front wheels needs {tip:.0f} degrees, ramp is {P.BARN_A:.0f}; tipping sideways on flat needs {P.WY / CG[1]:.2f} g")
