"""The harness: every run from real terminal to real wire exit, laid in lanes along the rails and through the grommets.

A run is one part: conductors, white labels, braided sleeve on the motor whips, lugs or plugs, and the zip ties it carries. Routes are
waypoints in robot inches; corners are rounded to the bend radius of the wire. `python -m robot.wiring` checks every run against the
moving parts, the Seed lane, the under cover, the motor poses and all other wires. No run is tied to the cover: it drops off without unplugging anything.
"""
from math import cos, sin, pi, hypot, acos, tan

import numpy as np
from shapely.geometry import Point as SPoint
from shapely.ops import unary_union
from scipy.spatial import cKDTree
from nanocct.BRep import BRep_Builder
from nanocct.Poly import Poly_Triangulation, Poly_Triangle
from nanocct.TopoDS import TopoDS_Face, TopoDS_Compound
from nanocct.gp import gp_Pnt

from . import params as P
from .lib import *
from build123d import SlotOverall
from .electrical import port, CHANNELS, PASS_L, PASS_R, POSTS, SLOT_IN, SLOT_OUT, _sk

XP = 2.75                                            # height of the holes in the outer cross rails
AX, AZ = PASS_L[0]                                   # left rear hole: battery cables, flywheels, hood, roller
BX, BZ = PASS_L[1]                                   # hole on both sides: right-hand modules, kicker, sensors
CX, CZ = PASS_R[0]                                   # right rear hole: battery cables
# gauge: outer diameter, bend radius at the center line, sides of the tube mesh, weight in lb per inch
WIRE = {"4 AWG": (.28, .55, 12, .0140), "10 AWG": (.155, .30, 7, .0036), "12 AWG": (.135, .26, 7, .0024), "18 AWG": (.085, .26, 6, .0008),
        "22 AWG": (.055, .22, 4, .0004), "Cat 6": (.20, .34, 8, .0021), "USB": (.15, .28, 10, .0018), "22 AWG twisted": (.11, .26, 4, .0008)}


# ---------------------------------------------------------------- geometry
def rounded(W, R):
    """Polyline with filleted corners -> segments [('l', p, q) | ('a', p, mid, q)], a dense list of points, the tightest radius used."""
    W = [np.array(w, float) for w in W]
    keep = [W[0]]
    for i, w in enumerate(W[1:-1], 1):               # drop repeated points and points on a straight line
        a, b = w - keep[-1], W[i + 1] - w
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        if la > .08 and lb > 1e-4 and a @ b < .9995 * la * lb:
            keep.append(w)
    W = keep + [W[-1]]
    n, seg, pts, cur, tight = len(W), [], [W[0]], W[0], (9.0, W[0])
    ln = [np.linalg.norm(W[i + 1] - W[i]) for i in range(n - 1)]

    def line(a, b):
        L = np.linalg.norm(b - a)
        if L > 1e-4:
            seg.append(("l", a, b))
            m = max(1, int(L / 1.6 + .5))
            pts.extend(a + (b - a) * j / m for j in range(1, m + 1))
    for i in range(1, n - 1):
        u, v = (W[i] - W[i - 1]) / ln[i - 1], (W[i + 1] - W[i]) / ln[i]
        th = acos(max(-1, min(1, float(u @ v))))
        if th < .03:
            continue
        room = min(ln[i - 1] * (1 if i == 1 else .5), ln[i] * (1 if i == n - 2 else .5)) * .98
        t = min(R * tan(th / 2), room)
        r = t / tan(th / 2)
        if r < tight[0]:
            tight = (r, W[i])
        a, b = W[i] - u * t, W[i] + v * t
        k = (v - u) / np.linalg.norm(v - u)
        c = W[i] + k * (r / cos(th / 2))
        line(cur, a)
        seg.append(("a", a, c - k * r, b))
        m, q = max(2, int(th / .26 + .99)), (a - c) / r
        pts.extend(c + r * (q * cos(th * j / m) + u * sin(th * j / m)) for j in range(1, m + 1))
        cur = b
    line(cur, W[-1])
    return seg, np.array(pts), tight


def frames(p):
    """Rotation-minimizing normals along points (double reflection)."""
    t = np.diff(p, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    t = np.concatenate([t[:1], t[1:] + t[:-1], t[-1:]])
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    a = np.array([0, 0, 1.0]) if abs(t[0][2]) < .8 else np.array([1.0, 0, 0])
    r = [np.cross(t[0], np.cross(a, t[0]))]
    r[0] /= np.linalg.norm(r[0])
    for i in range(len(p) - 1):
        v1 = p[i + 1] - p[i]
        c1 = v1 @ v1
        rl, tl = r[i] - 2 / c1 * (v1 @ r[i]) * v1, t[i] - 2 / c1 * (v1 @ t[i]) * v1
        v2 = t[i + 1] - tl
        c2 = v2 @ v2
        r.append(rl - 2 / c2 * (v2 @ rl) * v2 if c2 > 1e-12 else rl)
    r = np.array(r)
    return t, r, np.cross(t, r)


def arclen(p):
    return np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]


def resample(p, step=None, n=None):
    L = arclen(p)
    s = np.linspace(0, L[-1], n or max(2, int(L[-1] / step) + 1))
    return np.stack([np.interp(s, L, p[:, k]) for k in range(3)], 1)


def cut(p, s0, s1):
    """Part of a dense polyline between two arc lengths; negative = from the end."""
    L = arclen(p)
    s0, s1 = (s + L[-1] if s < 0 else s for s in (s0, s1))
    s = np.r_[s0, L[(L > s0 + .02) & (L < s1 - .02)], s1]
    return np.stack([np.interp(s, L, p[:, k]) for k in range(3)], 1)


def _face(V, T):
    tr = Poly_Triangulation(len(V), len(T), False)
    for i, v in enumerate(V):
        tr.SetNode(i + 1, gp_Pnt(*(float(c) * IN for c in v)))
    for i, t in enumerate(T):
        tr.SetTriangle(i + 1, Poly_Triangle(*(int(c) + 1 for c in t)))
    tr.Deflection(.01)
    f = TopoDS_Face()
    BRep_Builder().MakeFace(f, tr)
    return f


class Tubes:
    """Round tubes with their own light mesh for the viewer. `.moved()` returns the exact solids for the STEP file."""
    def __init__(self):
        self.f, self.items, self.volume, self._c = [], [], 0.0, np.zeros(3)

    def tube(self, p, r, sides, seg=None):
        _, u, v = frames(p)
        a = np.arange(sides) * 2 * pi / sides
        V = (p[:, None] + r * (np.cos(a)[None, :, None] * u[:, None] + np.sin(a)[None, :, None] * v[:, None])).reshape(-1, 3)
        T = [q for i in range(len(p) - 1) for j in range(sides) for k in ((j + 1) % sides,)
             for q in ((i * sides + j, i * sides + k, (i + 1) * sides + k), (i * sides + j, (i + 1) * sides + k, (i + 1) * sides + j))]
        self.f.append(_face(V, T))
        for i, s in ((0, -1), (len(p) - 1, 1)):
            self.f.append(_face(V[i * sides:(i + 1) * sides], [(0, k, k + 1) if s > 0 else (0, k + 1, k) for k in range(1, sides - 1)]))
        L = np.linalg.norm(np.diff(p, axis=0), axis=1)
        vol = pi * r * r * L.sum() * IN ** 3
        self._c += vol * ((p[1:] + p[:-1]) / 2 * L[:, None]).sum(0) / L.sum()
        self.volume += vol
        if seg is not False:
            self.items.append((p if seg is None else seg, r))
        return self

    @property
    def wrapped(self):
        if not hasattr(self, "_w"):
            self._w, b = TopoDS_Compound(), BRep_Builder()
            b.MakeCompound(self._w)
            for f in self.f:
                b.Add(self._w, f)
        return self._w

    def faces(self):
        return [Face(f) for f in self.f]

    def center(self):
        return Vector(*(self._c / self.volume * IN))

    def moved(self, at):
        out = []
        for seg, r in self.items:
            if isinstance(seg, np.ndarray):
                e = [Line(tuple(a * IN), tuple(b * IN)) for a, b in zip(seg, seg[1:])]
            else:
                e = [(Line if s[0] == "l" else ThreePointArc)(*(tuple(q * IN) for q in s[1:])) for s in seg]
            w = Wire(e)
            out.append(Solid.sweep(Wire(Circle(r * IN).moved(Plane(origin=w @ 0, z_dir=w % 0).location).edges()), path=w))
        return Compound(children=out).moved(at)


# ---------------------------------------------------------------- route description
class R:
    """Waypoints: R(device, port).to(z=2).to(x=5)...end(device, port). Coordinates not named stay as they were."""
    def __init__(self, dev, name, lead=.35, off=(0, 0, 0)):
        a, d = port(dev, name)
        self.d = np.array(d)
        a = np.array(a) + np.array(off, float)
        self.w = [a, a + self.d * lead]

    def exit(self, z):
        """Run on along the exit direction down to height z (PDP terminals)."""
        self.w[1] = self.w[0] + self.d * ((z - self.w[0][2]) / self.d[2])
        return self

    @property
    def x(self):
        return self.w[-1][0]

    @property
    def y(self):
        return self.w[-1][1]

    def to(self, x=None, y=None, z=None):
        q = self.w[-1].copy()
        for i, c in enumerate((x, y, z)):
            if c is not None:
                q[i] = c
        self.w.append(q)
        return self

    def thru(self, *pts):
        self.w += [np.array(p, float) for p in pts]
        return self

    def end(self, dev, name, lead=.35, off=(0, 0, 0)):
        return self.w + R(dev, name, lead, off).w[::-1]


def mir(k, *pts):
    """Points given for the front-left corner -> corner k."""
    sx, sy = (1 if k[0] == "F" else -1), (1 if k[1] == "L" else -1)
    return [np.array((sx * x, sy * y, z), float) for x, y, z in pts]


rev = lambda w: list(reversed(w))
pol = lambda s: "+" if s > 0 else "-"
RUNS, TIES = [], []


def run(name, a, b, kind, gauge, wires, breaker="", colors=("red", "black"), sleeve=None, label=(.42, .74), end_label=False, plugs=()):
    """wires: one waypoint list per conductor. sleeve: (from, to) inches measured back from the far end."""
    RUNS.append(dict(name=name, a=a, b=b, kind=kind, gauge=gauge, wires=wires, breaker=breaker, colors=colors, sleeve=sleeve, label=label, end_label=end_label, plugs=plugs))


def tie(x, y, z, axis, r=.42):
    """Zip tie around whatever passes through this spot."""
    TIES.append((np.array([x, y, z], float), axis, r))


def battery_cables():
    B, SR, SB, MB = "Battery ES17-12", "SB connector, robot side", "SB connector, battery side", "Main breaker 120 A"
    run("Battery cable, positive", B, SB, "battery", "4 AWG", [[(.60, -13.1, 8.40), (.60, -13.1, 8.95), (.75, -13.12, 9.35), (1.60, -13.28, 9.35), *rev(R(SB, "+", .55).w)]], colors=("red",), label=None,
        plugs=(("lug", (.60, -13.1, 8.29), "z", "x"),))
    run("Battery cable, negative", B, SB, "battery", "4 AWG", [[(-5.10, -13.1, 8.40), (-5.10, -13.1, 9.22), (-4.40, -12.84, 9.22), (-3.62, -12.48, 8.73), *rev(R(SB, "-", .62).w)]], colors=("black",), label=None,
        plugs=(("lug", (-5.10, -13.1, 8.29), "z", "x"),))
    run("Main cable, connector to breaker", SR, MB, "battery", "4 AWG", [[R(SR, "+").w[0], (1.735, -13.26, 4.56), (2.45, -13.07, 4.56)]], colors=("red",), label=None, plugs=(("lug", (3.0, -13.07, 4.50), "x", "z"),))
    run("Main cable, breaker to PDP", MB, "PDP 2.0", "battery", "4 AWG",
        [[(3.62, -10.36, 4.56), (3.30, -9.98, 4.56), (2.62, -9.72, 4.40), (2.45, -9.62, 2.85), (CX - .143, -9.62, CZ + .15), (CX - .143, -2.1, CZ + .15), (AX - .143, 2.3, AZ + .18), (AX - .143, 8.1, AZ + .18), (-5.78, 9.7, 2.80), (-5.78, 11.35, 2.78)]],
        colors=("red",), label=None, breaker="120 A", plugs=(("lug", (4.04, -10.83, 4.50), "xy", "z"),))
    run("Main cable, connector to PDP", SR, "PDP 2.0", "battery", "4 AWG",
        [[*R(SR, "-", .5).w, (1.735, -12.48, 3.2), (1.735, -9.30, 2.85), (CX + .143, -9.30, CZ + .15), (CX + .143, -2.2, CZ + .15), (AX + .143, 2.2, AZ + .18), (AX + .143, 7.95, AZ + .18), (-5.27, 8.72, 2.82), (-5.27, 9.15, 2.78)]],
        colors=("black",), label=None)


def motor_power():
    D, S = (lambda k: f"Drive Kraken X60 {k}"), (lambda k: f"Steer Kraken X44 {k}")

    def feed(ch, name, b, gauge, fn, **kw):
        run(name, "PDP 2.0", b, "power", gauge, [fn(R("PDP 2.0", f"{ch}{pol(s)}"), s) for s in (1, -1)], breaker=f"{CHANNELS[ch][1]} A", end_label=True, **kw)

    # ---- inboard terminals to the rear hole: flywheels, hood, roller
    def rear(r, s, lane, dx):
        z, zc = (2.06, AZ - .045) if s > 0 else (1.90, AZ - .195)
        r.exit(z)
        return r.to(x=r.x - max(.48, .9 * abs(r.y - lane)), y=lane).to(x=-4.55).to(x=-5.25, z=zc).to(x=AX + dx).to(y=5.0)
    FL, FR, HO, RO, KI = "Flywheel Kraken X60 L", "Flywheel Kraken X60 R", "Hood Kraken X44", "Roller Kraken X60", "Kicker Kraken X44"
    feed(21, "Power, Flywheel L", FL, "10 AWG", lambda r, s: rear(r, s, 8.54, -.235).to(y=3.75).thru((-6.42, 3.2, 3.2 if s > 0 else 2.50)).end(FL, pol(s), .8))
    feed(20, "Power, Hood", HO, "12 AWG", lambda r, s: rear(r, s, 8.38, -.078).to(y=2.6).to(x=-6.22, y=1.6, z=2.46 + .075 * s).to(y=-1.72)
         .thru((-7.2, -1.72, 2.46 + .075 * s), (-8.0, -1.72 + .10 * s, 2.46), (-8.8, -1.72, 2.46 - .075 * s), (-9.65, -1.72, 2.5 - .075 * s), (-9.95, -2.3, 3.2 - .33 * s)).end(HO, pol(s), .85), sleeve=(1.9, 7.2))
    feed(19, "Power, Flywheel R", FR, "10 AWG", lambda r, s: rear(r, s, 8.22, .078).to(y=2.8).to(x=-5.80, y=1.9, z=2.45 + .08 * s)
         .thru((-5.80 + .115 * s, .9, 2.45), (-5.80, -.1, 2.45 - .08 * s), (-5.85, -.95, 2.45 - .08 * s), (-6.55, -1.95, 2.72 - .23 * s), (-6.86, -2.45, 3.05 - .5 * s)).end(FR, pol(s), .66), sleeve=(1.9, 6.0))
    feed(18, "Power, Roller", RO, "10 AWG", lambda r, s: (rear(r, s, 8.06, .235).to(y=4.5).thru((-5.50, 3.75, 2.50), (-5.45, 3.2, 2.40)) if s > 0 else
                                                         rear(r, s, 8.06, .235).to(y=3.5).thru((-5.62, 2.95, 2.62), (-5.60, 2.72, 3.2))).end(RO, pol(s), .75))

    # ---- rear left module, under the battery lugs
    def rl(r, row, lane):
        r.exit(2.40)
        return r.to(y=lane + .02, z=row + .12).to(x=r.x - .2, y=lane, z=row)
    feed(22, "Power, steer RL", S("RL"), "12 AWG", lambda r, s: rl(r, 1.90, 8.79 - .08 * s).to(x=-5.45).to(x=-5.80, z=2.03).to(x=-6.05).thru((-6.50 - .05 * s, 9.55 - .06 * s, 2.0)).end(S("RL"), pol(s), .70), sleeve=(.95, 2.3))
    feed(23, "Power, drive RL", D("RL"), "10 AWG", lambda r, s: rl(r, 2.06, 8.79 + .08 * s).to(x=-5.35).to(x=-5.80, z=2.27).thru((-6.34 - .02 * s, 9.45 + .06 * s, 2.30), (-6.42 - .08 * s, 10.55, 2.24)).end(D("RL"), pol(s), .55), sleeve=(1.15, 2.6))

    # ---- inboard terminals to the crossing hole: right-hand modules and the kicker
    ROW = [BZ + .24, BZ + .08, BZ - .08, BZ - .24]
    XROW = [XP + .2325, XP + .0775, XP - .0775, XP - .2325]

    def cross(r, row, lane):
        r.exit(row - .35)
        return r.to(x=min(r.x - .12, r.x - .3 * (r.y - lane)), y=lane).to(x=-.75).to(x=-1.36, z=row).to(x=BX + 8.36 - lane)

    def fr(r, i):
        return cross(r, ROW[i], 8.20).to(y=-8.10).to(x=1.75).to(x=3.0, y=-9.4, z=XROW[i]).to(x=4.46)
    feed(13, "Power, drive FR", D("FR"), "10 AWG", lambda r, s: fr(r, 0 if s > 0 else 1).thru((4.88, -10.05, 2.80 + .08 * s), (5.55 + .1 * s, -11.25 + .1 * s, 2.08 + .08 * s)).end(D("FR"), pol(s), .70), sleeve=(1.3, 3.0))
    feed(14, "Power, steer FR", S("FR"), "12 AWG", lambda r, s: fr(r, 2 if s > 0 else 3).thru((4.98, -9.98, 2.56 + .07 * s), (6.0, -10.35 + .05 * s, 1.98 + .06 * s)).end(S("FR"), pol(s), .62), sleeve=(1.1, 2.9))

    def rr(r, i):
        return cross(r, ROW[i], 8.36).to(y=-8.28).to(x=-2.35).to(x=-3.05, z=ROW[i] - .24).to(x=-5.55)
    feed(15, "Power, drive RR", D("RR"), "10 AWG", lambda r, s: rr(r, 0 if s > 0 else 1).thru((-6.28, -9.25, 2.45 + .08 * s), (-6.40 + .08 * s, -10.55, 2.30)).end(D("RR"), pol(s), .55), sleeve=(1.15, 2.6))
    feed(16, "Power, steer RR", S("RR"), "12 AWG", lambda r, s: rr(r, 2 if s > 0 else 3).thru((-6.45, -9.5, 2.06 + .07 * s)).end(S("RR"), pol(s), .70), sleeve=(.95, 2.3))

    def kick(r, s):
        r.exit(BZ - .16 - .08 * s)
        return r.to(x=r.x - .14, y=8.52).to(x=BX - .16).to(y=-2.70).to(x=-4.05).to(x=-4.3, z=2.72 - .30 * s).end(KI, pol(s), .75)
    feed(17, "Power, Kicker", KI, "12 AWG", kick)

    # ---- outboard terminals: front left module
    def fl(r, i):
        z = (2.43, 2.27, 2.11, 1.95)[i]
        r.exit(2.40).to(x=r.x + .26, y=13.24, z=z + .02).to(x=2.55, y=13.25, z=z).to(x=3.05, y=12.4, z=XROW[i])
        return r.to(x=4.4)
    feed(11, "Power, drive FL", D("FL"), "10 AWG", lambda r, s: fl(r, 0 if s > 0 else 1).thru((5.25, 12.05 + .06 * s, 2.35 + .06 * s)).end(D("FL"), pol(s), .75), sleeve=(1.1, 2.3))
    feed(10, "Power, steer FL", S("FL"), "12 AWG", lambda r, s: fl(r, 2 if s > 0 else 3).thru((5.15, 11.75, 2.10 + .07 * s), (6.35, 10.45 + .16 * s, 1.93)).end(S("FL"), pol(s), .6), sleeve=(1.1, 3.0))


def device_power():
    PD, MF, ML, RD, SC = "PDP 2.0", "Limelight front", "Limelight rear", "Radio VH-109", "Systemcore"

    def low(ch, s, k):
        """k-th column of the ribbon under the outboard terminals (0 = outermost)."""
        r = R(PD, f"{ch}{pol(s)}").exit(2.28)
        return r.to(y=13.24, z=2.02).to(x=r.x + .22, y=13.06 - .095 * k, z=1.935 if s > 0 else 1.85)

    def up(ch, s, k):
        return low(ch, s, k).to(x=2.56 + .13 * k).to(y=13.29 - .045 * s).to(z=4.03)

    def feed(ch, name, b, fn, plug=None):
        run(name, PD, b, "camera" if "Limelight" in b else "power", "18 AWG", [fn(s) for s in (1, -1)], breaker=f"{CHANNELS[ch][1]} A", label=(.40, .66), plugs=(("block", b, "PWR", *plug),) if plug else ())
    cam = lambda s: [(9.0, 12.98 - .045 * s, 6.30), (10.05, 13.42, 6.75), (10.40 + .03 * s, 13.60, 7.6)]
    feed(9, "Power, CANdle", "CANdle", lambda s: up(9, s, 0).to(x=2.2, y=13.29 - .045 * s, z=3.96).to(x=1.395 + .045 * s).end("CANdle", "PWR", .24, (.045 * s, 0, 0)))
    feed(8, "Power, Systemcore", SC, lambda s: up(8, s, 1).to(x=2.62, y=13.49 - .045 * s, z=4.02).to(x=2.2, z=3.95).to(x=-3.104 + .06 * s).to(y=13.40, z=4.3).to(z=5.45).end(SC, "PWR", .5, (.06 * s, 0, 0)), ((.36, .26, .42), "black"))
    feed(6, "Power, Radio", RD, lambda s: up(6, s, 3).to(x=3.35, y=13.25 - .045 * s, z=4.0).to(x=4.03 - .045 * s, z=3.95).to(y=11.10 + .045 * s).to(z=7.905 + .045 * s).to(x=3.62, y=10.70).end(RD, "PWR", .42, (0, 0, .045 * s)), ((.30, .24, .40), "green"))
    feed(7, "Power, Limelight front", MF, lambda s: up(7, s, 2).to(x=3.05, y=13.38 - .045 * s, z=4.06).to(x=4.35, z=3.97).thru((5.75, 13.02 - .045 * s, 5.95), (6.4, 12.98 - .045 * s, 6.28), *cam(s)).end(MF, "PWR", .38, (0, 0, .045 * s)), ((.30, .24, .34), "black"))

    def rearcam(s):
        dx, dz = (-.13, .275) if s > 0 else (-.215, .245)
        r = low(5, s, 4).to(x=2.72 + .045 * s).to(y=11.95, z=2.255).to(y=9.1).to(x=2.35, y=8.36 - dx, z=BZ + dz - .1).to(x=1.6, z=BZ + dz).to(x=BX + dx).to(y=-8.28 - dx).to(x=-2.45).to(x=-3.05, z=BZ + dz - .24).to(x=-5.7)
        y = -11.04 - .045 * s
        return r.thru((-6.36, -9.3, 2.80), (-6.72, y, 3.4), (-6.72, y - .02, 6.14), *mir("RR", (7.1, 11.40 + .04 * s, 6.27), (8.7, 12.4, 6.30), *cam(-s))).end(ML, "PWR", .38, (0, 0, .045 * s))
    feed(5, "Power, Limelight rear", ML, rearcam, ((.30, .24, .34), "black"))


def lanes(k, what):
    """Groove x and lane y on the housing for the power (0) or CAN (1, 2) leads of an encoder, front-left frame."""
    side = 1 if abs(port(f"CANcoder {k}", "PWR")[0][0]) > P.WX else -1
    o = side * (1, -1, 0)[what]
    return P.WX + .09 * o, 10.56 - .115 * o


def whip(k, s, tail):
    """Encoder power leads for corner k, listed toward the encoder: up behind the steer motor, over the housing, down its groove."""
    (gx, gy), o = lanes(k, 0), .028 * s
    return mir(k, *tail, (6.62, gy + .35 + o, 6.05), (7.40, gy + .47 + o, 6.10), (8.35, gy + .16 + o, 6.06), (9.1, gy + o, 6.045), (gx + o, gy + o, 6.045), (gx + o, 10.78, 5.83), (gx + o, 11.02, 5.74)) + rev(
        R(f"CANcoder {k}", "PWR", .12, mir(k, (o, 0, 0))[0]).w)


def cwhip(k, up, tail):
    """The same for the CAN leads. The first pair (up = 0) goes into the encoder. The second pair (up = 1) joins it in a heat-shrink splice on top of the housing."""
    gx, gy = lanes(k, 1 + up)
    w = mir(k, *tail, (6.55 + .13 * up, gy + .35, 6.02 + .1 * up), (7.40, gy + .47, 6.10), (8.35, gy + .16, 6.06), (9.1, gy, 6.045))
    if up:
        y0 = lanes(k, 1)[1]
        return w + mir(k, (9.95, gy, 6.045), (10.2, y0 + (gy - y0) * .75, 6.06), (10.42, y0 + (gy - y0) * .75, 6.06))
    return w + mir(k, (gx, gy, 6.045), (gx, 10.78, 5.83), (gx, 11.02, 5.74)) + rev(R(f"CANcoder {k}", "CAN", .12).w)


def sensor_power():
    SL, SR = "Sensor splice left", "Sensor splice right"

    def pair(name, a, b, fn, gauge="22 AWG", label=(.45, .72), **kw):
        run(name, a, b, "power", gauge, [fn(s) for s in (1, -1)], label=label, **kw)

    def feed(s):
        return R("PDP 2.0", f"12{pol(s)}").exit(2.62).to(x=1.13 + .045 * s, y=8.80, z=2.78).to(y=8.44, z=3.1).to(z=4.0 if s > 0 else 4.25).to(y=8.7, z=4.1 if s > 0 else 4.5).end(SL, f"4{pol(s)}", .28)
    pair("Power, sensor splice", "PDP 2.0", SL, feed, "18 AWG", (.40, .66), breaker=f"{CHANNELS[12][1]} A")

    def down(i, s, x, y=8.2):
        """From splice entry i over the edge into the inboard slot."""
        return R(SL, f"{i}{pol(s)}", .28).to(x=x, y=y + .28, z=4.12 if s > 0 else 4.45).to(y=y, z=3.95 if s > 0 else 4.1).to(z=3.3)
    pair("Sensor power, CANcoder FL", SL, "CANcoder FL", lambda s: down(3, s, .98 + .03 * s).to(z=3.05).to(x=2.35, y=8.5, z=2.98).to(x=3.05, y=9.38 + .03 * s, z=2.76).to(x=4.5).w + whip("FL", s, [(4.9, 9.95, 2.85), (5.9, 10.35, 3.05), (6.62, 10.96, 4.2)]))
    pair("Sensor power, CANcoder RL", SL, "CANcoder RL", lambda s: down(0, s, .53 + .03 * s).w[:-1] + R(SL, f"0{pol(s)}").to(x=.51 + .03 * s, y=8.20, z=3.50).to(x=-.1, y=8.04 + .03 * s).to(x=-5.95).w[2:] + whip("RL", s, [(6.45, 9.0, 3.6), (6.62, 10.96, 4.2)]))
    def imu(s):
        r = R(SL, f"1{pol(s)}", .28)
        r = r.to(x=.42, y=9.0, z=3.95) if s > 0 else r.to(x=.30, y=8.90, z=4.2).to(x=.50, y=8.90, z=3.95)
        return r.to(x=1.66, z=3.94).to(x=1.90 - .035 * s, y=9.72).to(x=2.25, y=10.08 + .03 * s).to(x=3.15 + .03 * s).end("Pigeon 2", "PWR", .3, (.03 * s, 0, 0))
    pair("Sensor power, Pigeon 2", SL, "Pigeon 2", imu, label=(.35, .6))
    pair("Sensor power, right splice", SL, SR, lambda s: down(2, s, .80 + .045 * s).to(z=2.9).to(x=.35, y=8.07, z=BZ + .045 * s).to(x=BX + .29).to(y=-5.98).to(x=-1.30, y=-6.22, z=2.95 + .045 * s).to(x=-.35, z=3.25 + .045 * s).to(x=.13, y=-6.76 - .045 * s, z=3.30).to(z=4.05 if s > 0 else 4.45).end(SR, f"4{pol(s)}", .2), "18 AWG")

    def right(i, s, lane):
        return R(SR, f"{i}{pol(s)}", .3).to(y=lane, z=4.05 if s > 0 else 4.45)
    pair("Sensor power, CANcoder FR", SR, "CANcoder FR", lambda s: right(2, s, -6.52).to(x=-.45).to(x=-1.1, z=3.0).to(x=BX + .29, z=BZ + .03 * s).to(y=-7.97).to(x=1.70).to(x=3.0, y=-9.10 - .03 * s, z=XP + .02).to(x=4.45).w + whip("FR", s, [(4.8, 9.85, 2.95), (5.9, 10.35, 3.2), (6.62, 10.96, 4.2)]))
    pair("Sensor power, CANcoder RR", SR, "CANcoder RR", lambda s: right(3, s, -6.64).to(x=-.6).to(x=-1.45, z=2.3).to(x=BX - .1875 + .0275 * s, z=BZ - .285).to(y=-8.0925 - .0275 * s).to(x=-2.5).to(x=-3.05, z=2.03).to(x=-5.6).w + whip("RR", s, [(6.35, 9.4, 2.9), (6.62, 10.96, 4.0)]))
    pair("Sensor power, CANrange rear", SR, "CANrange rear", lambda s: right(1, s, -6.36).to(x=-.55, z=4.42 - .18 * s).to(x=-1.2 + .03 * s, y=-6.12).end("CANrange rear", "PWR", .5, (.03 * s, 0, 0)), label=(.35, .6))
    pair("Sensor power, CANrange front", SR, "CANrange front", lambda s: right(0, s, -6.45 - .03 * s).to(x=1.6, z=4.1 + .03 * s).to(x=3.46 + .03 * s).end("CANrange front", "PWR", .45, (.03 * s, 0, 0)), label=(.35, .6))


def can_buses():
    def can(name, a, b, w):
        sp = [("splice", w[e], w[e + d]) for e, d in ((0, 1), (-1, -1)) if abs(w[e][2] - 6.06) < .001]
        run(name, a, b, "can", "22 AWG twisted", [w], colors=("yellow", "green"), plugs=sp)
    D, S, C = (lambda k: f"Drive Kraken X60 {k}"), (lambda k: f"Steer Kraken X44 {k}"), (lambda k: f"CANcoder {k}")
    V, G = "CANivore", "Pigeon 2"
    # ---- drive bus on the CANivore: Pigeon 2, FL, RL, RR, FR (terminated there)
    can("CAN drive bus, CANivore to Pigeon 2", V, G, R(V, "CAN", .3).to(x=-.30, y=9.12, z=4.0).to(x=0, z=3.94).to(x=1.72).to(x=1.80, y=9.60).to(x=2.15, y=9.90, z=4.0).end(G, "CAN", .33, (-.06, 0, 0)))
    can("CAN drive bus, Pigeon 2 to FL", G, D("FL"), R(G, "CAN", .55, (.06, 0, 0)).to(y=10.60, z=3.98).to(x=4.46).to(x=4.52, z=3.1).thru((5.45, 11.0, 2.5), (5.9, 11.45, 2.35)).end(D("FL"), "can", .6))
    can("CAN drive bus, FL drive to steer", D("FL"), S("FL"), R(D("FL"), "can2", .8).thru((5.7, 11.55, 2.45), (6.3, 10.6, 2.4)).end(S("FL"), "can", .6))
    can("CAN drive bus, FL steer to CANcoder", S("FL"), C("FL"), R(S("FL"), "can2", .5).w + cwhip("FL", 0, [(6.55, 10.92, 2.5)]))
    can("CAN drive bus, FL to RL", C("FL"), C("RL"), rev(cwhip("FL", 1, [(4.5, 9.22, 2.64), (4.95, 9.85, 2.70), (5.75, 10.1, 3.05), (6.68, 10.92, 4.0)]))
        + [(3.05, 9.22, 2.62), (2.35, 8.44, 2.95), (1.9, 7.985, 3.45), (-5.95, 7.985, 3.45)] + cwhip("RL", 1, [(6.35, 9.0, 3.6), (6.68, 10.92, 4.2)]))
    can("CAN drive bus, RL CANcoder to steer", C("RL"), S("RL"), rev(cwhip("RL", 0, [(6.55, 10.92, 2.6)])) + rev(R(S("RL"), "can2", .45).w))
    can("CAN drive bus, RL steer to drive", S("RL"), D("RL"), R(S("RL"), "can", .55).end(D("RL"), "can2", .65))
    can("CAN drive bus, RL to RR", D("RL"), D("RR"), R(D("RL"), "can", .7).thru((-6.15, 10.4, 2.04), (-6.15, 8.6, 2.32), (AX, 8.1, AZ - .32), (AX, 5.0, AZ - .32), (AX, 2.6, AZ - .22), (CX - .02, -2.4, CZ - .22), (CX - .02, -7.95, CZ - .22), (-3.85, -8.30, 2.30), (-5.65, -8.30, 2.22))
        .thru((-6.18, -9.2, 2.2), (-6.22, -10.5, 2.05)).end(D("RR"), "can2", .5))
    can("CAN drive bus, RR drive to steer", D("RR"), S("RR"), R(D("RR"), "can", .65).end(S("RR"), "can2", .55))
    can("CAN drive bus, RR steer to CANcoder", S("RR"), C("RR"), R(S("RR"), "can", .45).w + cwhip("RR", 0, [(6.55, 10.92, 2.6)]))
    can("CAN drive bus, RR to FR", C("RR"), C("FR"), rev(cwhip("RR", 1, [(4.6, 8.46, 2.15), (5.5, 8.62, 2.85), (6.2, 9.6, 2.95), (6.68, 10.92, 3.6)])) + [(1.6, -8.46, 2.15), (2.95, -9.72, 2.72), (4.5, -9.72, 2.78)] + cwhip("FR", 1, [(5.75, 10.25, 3.05), (6.68, 10.92, 4.0)]))
    can("CAN drive bus, FR CANcoder to steer", C("FR"), S("FR"), rev(cwhip("FR", 0, [(6.55, 10.92, 2.5)])) + rev(R(S("FR"), "can", .5).w))
    can("CAN drive bus, FR steer to drive", S("FR"), D("FR"), R(S("FR"), "can2", .6).thru((6.0, -10.35, 1.9), (5.6, -11.4, 1.95)).end(D("FR"), "can", .8))
    # ---- mechanism bus on Systemcore port S0: CANdle, Roller, Flywheels, Hood, Kicker, CANranges (terminated there)
    RO, FL, FR, HO, KI, N1, N2 = "Roller Kraken X60", "Flywheel Kraken X60 L", "Flywheel Kraken X60 R", "Hood Kraken X44", "Kicker Kraken X44", "CANrange rear", "CANrange front"
    can("CAN S0, Systemcore to CANdle", "Systemcore", "CANdle", R("Systemcore", "S0", .45).to(y=13.33).to(z=3.96).to(x=1.18).to(y=10.95).end("CANdle", "CAN", .24))
    can("CAN S0, CANdle to Roller", "CANdle", RO, R("CANdle", "CAN2", .25).to(x=1.9, y=10.4, z=3.96).to(y=9.95).to(x=1.27, y=9.72).to(y=9.0, z=4.05).to(x=.80, y=8.54, z=4.05).to(z=3.1).to(x=.5, y=8.62, z=BZ + .05).to(x=-.5, y=8.48, z=BZ + .08).to(x=BX - .30).to(y=2.33).to(x=-2.6, z=2.22).to(x=-5.25)
        .to(x=-5.45, y=2.75, z=2.62).end(RO, "can2", .75))
    can("CAN S0, Roller to Flywheel L", RO, FL, R(RO, "can", .75).to(x=-5.38, y=2.30, z=2.7).to(x=-5.55, y=2.12, z=2.18).to(x=-6.55).to(x=-6.72, y=2.5, z=2.6).end(FL, "can", .75))
    can("CAN S0, Flywheel L to R", FL, FR, R(FL, "can2", .72).to(x=-6.72, y=2.4, z=3.2).to(y=-2.4).end(FR, "can", .72))
    can("CAN S0, Flywheel R to Hood", FR, HO, R(FR, "can2", .72).to(x=-6.78, y=-2.35, z=2.75).to(x=-7.3, y=-2.18).to(x=-9.5).to(x=-9.95, y=-2.6, z=3.5).end(HO, "can", .7))
    can("CAN S0, Hood to Kicker", HO, KI, R(HO, "can2", .7).to(x=-9.75, y=-2.35, z=3.05).to(x=-9.4, y=-2.12, z=2.98).to(x=-4.75).to(x=-4.30, y=-2.45).end(KI, "can", .72))
    can("CAN S0, Kicker to CANrange rear", KI, N1, R(KI, "can2", .62).to(x=-4.2, y=-3.35, z=2.55).to(x=CX, y=-4.6, z=CZ - .14).to(y=-6.0).to(x=-2.8, y=-6.05, z=3.15).to(x=-1.3).to(x=-.93, z=3.9).end(N1, "CAN", .5, (-.06, 0, 0)))
    can("CAN S0, CANrange rear to front", N1, N2, R(N1, "CAN", .5, (.06, 0, 0)).to(x=-.75, z=4.85).to(x=-.3, z=4.72).to(x=3.2, y=-6.12, z=4.35).end(N2, "CAN", .45))


def data():
    SC, RD, MF, ML = "Systemcore", "Radio VH-109", "Limelight front", "Limelight rear"
    run("USB, Systemcore to CANivore", SC, "CANivore", "data", "USB", [R(SC, "USB0", .72).to(x=-1.6, y=10.35, z=6.0).to(x=-3.55, y=9.42, z=5.5).to(x=-3.85, y=9.4, z=4.75).end("CANivore", "USB", .72)], colors=("black",), plugs=(("usb", SC, "USB0"), ("usbc", "CANivore", "USB")))
    eth = dict(colors=("blue",))
    run("Ethernet, Systemcore to radio", SC, RD, "data", "Cat 6", [R(SC, "ETH", .95).to(x=.55, y=11.35, z=6.35).to(x=1.0, y=10.62, z=6.45).to(x=2.3, z=6.6).end(RD, "ETH1", 1.25)], plugs=(("rj45", SC, "ETH"), ("rj45", RD, "ETH1")), **eth)
    run("Ethernet, radio to Limelight front", RD, MF, "camera", "Cat 6", [R(RD, "ETH2", .95).thru((9.75, 11.2, 6.75), (10.75, 12.2, 6.42)).end(MF, "ETH", .95)], plugs=(("rj45", RD, "ETH2"), ("rj45", MF, "ETH")), **eth)
    r = R(RD, "ETH0", .95).to(x=3.15, y=10.55, z=6.0).to(x=3.30, y=10.50, z=4.5).to(x=3.75, y=10.42, z=4.15).to(x=4.55, y=10.25).to(x=4.66, y=9.95, z=3.5).to(x=4.72, y=9.92, z=2.94).to(x=4.62, y=9.40, z=2.94).to(x=3.05, y=9.38).to(x=2.72, y=8.95, z=2.66).to(x=2.1, y=8.50, z=BZ + .1)
    r = r.to(x=BX - .20).to(y=-8.08).to(x=-3.0, z=2.41).to(x=-5.7).thru((-6.22, -9.35, 2.6), (-6.42, -10.78, 3.3), (-6.42, -10.78, 5.9), *mir("RR", (6.95, 11.0, 6.42), (8.6, 11.15, 6.42), (9.75, 11.5, 6.55), (10.75, 12.2, 6.42)))
    run("Ethernet, radio to Limelight rear", RD, ML, "camera", "Cat 6", [r.end(ML, "ETH", .95)], plugs=(("rj45", RD, "ETH0"), ("rj45", ML, "ETH")), **eth)
    run("Signal light", SC, "RSL", "data", "18 AWG", [R(SC, "RSL", .42, (0, .045 * s, 0)).to(x=-4.45).to(z=3.98).to(y=13.36 + .045 * s).to(x=-4.0).to(x=-3.5, y=13.68 + .045 * s).to(x=2.0).to(x=2.55, y=13.55 + .045 * s, z=4.42).to(x=2.98 + .045 * s, y=13.05, z=4.46).to(y=12.05).end("RSL", "SIG", .42, (.045 * s, 0, 0)) for s in (1, -1)], label=(.45, .72))


def ties():
    for x in (-5.0, -3.9, -2.75):
        tie(x, 8.3, 2.0 if x > -4.5 else 2.4, "x", .5)
    for y in (6.3, 4.6, 1.2, -.9, -3.7, -5.1):
        tie(BX, y, BZ, "y", .5)
    tie(AX, 4.7, 2.7, "y", .5)
    tie(-4.95, .15, 2.87, "y", .32)
    tie(CX, -3.6, 2.85, "y", .32)
    for x in (.3, 1.2):
        tie(x, -8.1, BZ, "x", .4)
    for x in (-3.6, -4.8):
        tie(x, -8.2, 2.32, "x", .4)
    for x in (.9, -1.0):
        tie(x, -9.45, 2.85, "x", .34)
    tie(1.95, 13.25, 2.14, "x", .3)
    for x in (1.2, -.3):
        tie(x, 12.88, 1.85, "x", .28)
    for x in (-2.4, -.6, .9):
        tie(x, 13.55, 3.94, "x", .2)
    for x in (-4.6, -3.0, -1.4):
        tie(x, 8.03, 3.49, "x", .2)
    for k in ("FL", "FR", "RL", "RR"):
        for (x, y, z), ax, r in zip(mir(k, (6.62, 10.93, 4.3), (9.05, 10.58, 6.02)), "zx", (.32, .22)):
            tie(x, y, z, ax, r)
    tie(-8.6, -1.72, 2.46, "x", .2)
    tie(1.3, -6.45, 4.1, "x", .12)


def routes():
    if not RUNS:
        for f in (battery_cables, motor_power, device_power, sensor_power, can_buses, data, ties):
            f()
        for q in RUNS:
            q["path"] = [rounded(w, WIRE[q["gauge"]][1]) for w in q["wires"]]
            q["ties"] = []
        settle()
        for q in RUNS:
            q["mid"] = midline(q["path"])
        hosts()
    return RUNS


def midline(path):
    """Center line of a run: midway between the two conductors, or the single conductor itself."""
    a = resample(path[0][1], .12)
    if len(path) == 1:
        return a
    b = resample(path[1][1], .03)
    if np.linalg.norm(a[0] - b[0]) + np.linalg.norm(a[-1] - b[-1]) > np.linalg.norm(a[0] - b[-1]) + np.linalg.norm(a[-1] - b[0]):
        b = b[::-1]
    i = np.maximum.accumulate(cKDTree(b).query(a)[1])
    m = (a + b[i]) / 2
    m[0], m[-1] = (a[0] + b[0]) / 2, (a[-1] + b[-1]) / 2
    for _ in range(3):
        m[1:-1] = (m[2:] + 2 * m[1:-1] + m[:-2]) / 4
    return m


# holes the looms pass: axis, the two walls along it, center in the plane, clear radius
def holes():
    out = []
    for sy, side in ((1, PASS_L), (-1, PASS_R)):
        for x, z in side:
            out += [(1, sy * y, .16, (x, z), .385) for y in (5.625, 6.94, 7.815)]
    return out + [(0, x, .16, (y, XP), .385) for y in (12.4, 9.4, -9.4) for x in (3.265, 4.135)]


POST_R = .14                                         # 1/4 hex post and its rubber tip


def on_plate(X):
    """Points resting on the brain plate, away from its two wire slots."""
    x, y, z = X.T
    f = (x > -6.15) & (x < 4.25) & (y > 6.9) & (y < 14.2) & (z > 3.8) & (z < 4.3)
    for x0, x1, y0, y1 in (SLOT_IN, SLOT_OUT):
        f &= ~((x > x0 - .05) & (x < x1 + .05) & (y > y0 - .05) & (y < y1 + .05))
    return f


def settle(steps=130, h=.1):
    """Lay the wires against each other: overlapping wires push apart, grommets and the pan push back, and every push is spread
    smoothly along the wire, so looms stay combed and corners stay round."""
    X, rad, wire, free, span = [], [], [], [], []
    for q in RUNS:
        for j, (_, p, _) in enumerate(q["path"]):
            x = resample(p, h)
            d = np.minimum(np.arange(len(x)), len(x) - 1 - np.arange(len(x))) * h
            n0 = sum(map(len, X))
            span.append((q, j, n0, n0 + len(x)))
            X.append(x)
            rad.append(np.full(len(x), WIRE[q["gauge"]][0] / 2))
            wire.append(np.full(len(x), len(span)))
            free.append(np.clip((d - .3) / .4, 0, 1))
    X0, rad, wire, free = np.concatenate(X), np.concatenate(rad), np.concatenate(wire), np.concatenate(free)[:, None]
    seed = np.random.default_rng(3).normal(0, 1, (len(span) + 1, 3))      # wires on the same guide line start apart in one direction
    U = seed[wire] * .008 * free
    H = holes()
    for it in range(steps):
        X = X0 + U
        if it % 3 == 0:
            pr = cKDTree(X).query_pairs(.32, output_type="ndarray")
            i, j = pr[wire[pr[:, 0]] != wire[pr[:, 1]]].T
        t = np.roll(X, -1, 0) - np.roll(X, 1, 0)     # across the wire only: what counts is the gap between the two center lines
        t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
        d = X[i] - X[j]
        s = (d * t[i]).sum(1)
        d = d - s[:, None] * t[i]
        n = np.linalg.norm(d, axis=1)
        pen = rad[i] + rad[j] + .004 - n
        k = (pen > 0) & (np.abs(s) < .6 * h)
        a, b, d, pen = i[k], j[k], d[k] / np.maximum(n[k], 1e-6)[:, None], pen[k][:, None]
        w = free[a] + free[b] + 1e-6
        push, cnt = np.zeros_like(X), np.zeros((len(X), 1))
        np.add.at(push, a, d * pen * free[a] / w)
        np.add.at(push, b, -d * pen * free[b] / w)
        np.add.at(cnt, a, 1)
        np.add.at(cnt, b, 1)
        soft = it < steps - 40
        U = U * (.985 if soft else 1) + 1.3 * push / np.maximum(cnt, 1) ** .6
        for _ in range(3 if soft else 1):            # smooth the displacement along each wire
            L = (np.roll(U, 1, 0) + np.roll(U, -1, 0)) / 2
            ok = (np.roll(wire, 1) == wire) & (np.roll(wire, -1) == wire)
            U[ok] += (.5 if soft else .3) * (L - U)[ok]
        U *= free > 0
        X = X0 + U
        for ax, c, t, (u, v), r in H:
            o = [k for k in range(3) if k != ax]
            f = np.abs(X[:, ax] - c) < t
            e = X[f][:, o] - (u, v)
            m = np.linalg.norm(e, axis=1)
            near = m < .8
            g = np.nonzero(f)[0][near]
            lim = r - rad[g]
            sc = np.minimum(1, lim / np.maximum(m[near], 1e-6))
            U[np.ix_(g, o)] += e[near] * (sc - 1)[:, None]
        for c in POSTS:                              # posts under the brain plate
            e = X[:, :2] - c
            m = np.maximum(np.linalg.norm(e, axis=1), 1e-6)
            U[:, :2] += e / m[:, None] * (np.maximum(POST_R + .02 + rad - m, 0) * (X[:, 2] < 3.75) * (free[:, 0] > 0))[:, None]
        X = X0 + U
        floor = np.where((abs(X[:, 0]) > 6.2) & (abs(X[:, 1]) > 9.5), 1.80, 1.86)      # module plates, under cover
        floor[on_plate(X)] = 3.93
        U[:, 2] += np.maximum(floor + rad - X[:, 2], 0) * (free[:, 0] > 0)
    X = X0 + U
    for q, j, a, b in span:
        q["path"][j] = (q["path"][j][0], X[a:b], q["path"][j][2])


def thin(p, tol=.004, gap=1.6):
    """Fewer points along a dense line: Douglas-Peucker, but never more than `gap` apart (long spans must be able to bend in the viewer)."""
    keep, L = {0, len(p) - 1}, arclen(p)
    st = [(0, len(p) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2:
            continue
        d = seg_dist(p[a + 1:b], p[a], p[b])
        k = int(d.argmax())
        k = a + 1 + k if d[k] > tol else (a + b) // 2 if L[b] - L[a] > gap else None
        if k:
            keep.add(k)
            st += [(a, k), (k, b)]
    return p[sorted(keep)]


def hosts():
    """Give every zip tie its outline (hull of the wires it holds) and the run that carries it."""
    for at, ax, rmax in TIES:
        k = "xyz".index(ax)
        u, v = [i for i in range(3) if i != k]
        held, best = [], None
        for q in RUNS:
            od = WIRE[q["gauge"]][0]
            for _, p, _ in q["path"]:
                s = p[:, k] - at[k]
                for i in np.nonzero(s[1:] * s[:-1] <= 0)[0]:
                    f = s[i] / (s[i] - s[i + 1]) if s[i] != s[i + 1] else 0
                    c = p[i] + f * (p[i + 1] - p[i])
                    if hypot(c[u] - at[u], c[v] - at[v]) < rmax:
                        held.append(SPoint(c[u], c[v]).buffer(od / 2 + .006, 4))
                        if best is None or od > best[0]:
                            best = (od, q)
        if held:
            best[1]["ties"].append((at, k, unary_union(held).convex_hull))


# ---------------------------------------------------------------- hardware on the wires
def along(d, up=(0, 0, 1)):
    d = np.array(d, float)
    return (0, 0, 1) if abs(d[2]) < .7 else (1, 0, 0)


def at_port(dev, name, ez=None):
    """Frame at a port: +Z leaves the terminal."""
    a, d = port(dev, name)
    return Plane(origin=[c * IN for c in a], x_dir=along(d), z_dir=d).location


def tie_shape(at, k, hull):
    ring = hull.buffer(.04, 4).simplify(.004).difference(hull.simplify(.004))
    w = .10
    head = max(hull.exterior.coords, key=lambda c: c[0] * .6 + c[1])
    # local X, Y are the two in-plane axes in xyz order; the sketch is extruded along the bundle
    ex, ey = [e for i, e in enumerate(((1, 0, 0), (0, 1, 0), (0, 0, 1))) if i != k]
    n = np.cross(ex, ey)
    pl = Plane(origin=[(at[i] - (w / 2) * n[i]) * IN if i == k else 0 for i in range(3)], x_dir=ex, z_dir=tuple(float(c) for c in n))
    s = extrude(_sk(ring), w * IN)
    hd = Box(.17 * IN, .13 * IN, .17 * IN).moved(loc(head[0], head[1], w / 2))
    return Compound(children=[s.moved(pl.location), hd.moved(pl.location)])


def spec_side(e):
    """+1 when the joined pair lies on the +Y side of the encoder pair it is spliced to."""
    k = ("F" if e[0] > 0 else "R") + ("L" if e[1] > 0 else "R")
    return 1 if e[1] > mir(k, (0, lanes(k, 1)[1], 0))[0][1] else -1


def plug(spec):
    """Bodies for one connector or lug."""
    kind = spec[0]
    if kind == "lug":                                # ring lug: hole center, direction of the barrel, normal of the tongue
        _, c, d, n = spec
        ax = dict(x=(-1, 0, 0), z=(0, 0, 1), xy=(-.7071, .7071, 0))[d]
        nz = dict(x=(1, 0, 0), z=(0, 0, 1))[n]
        pl = Plane(origin=[q * IN for q in c], x_dir=ax, z_dir=nz).location
        tongue = cyl(.27, .07).moved(loc(0, 0, -.035)) + box(0, .42, -.20, .20, -.035, .035) - cyl(.13, 1).moved(loc(0, 0, -.5))
        bar = Cylinder(.17 * IN, .42 * IN, rotation=(0, 90, 0)).moved(loc(.53, 0, .04))
        return [Body((tongue + bar).moved(pl), None, "Copper")]
    if kind == "splice":                             # adhesive shrink over the joint of two twisted pairs
        _, e, q = spec
        d = 1 if q[0] > e[0] else -1
        c = (e[0] + .10 * d, e[1] - spec_side(e) * .043, e[2] - .006)
        return [Body(extrude(SlotOverall(.225 * IN, .135 * IN), .42 * IN).moved(Plane(origin=[(c[0] - .21) * IN, c[1] * IN, c[2] * IN], x_dir=(0, 1, 0), z_dir=(1, 0, 0)).location), None, "Black plastic")]
    _, dev, nm, *rest = spec
    f = at_port(dev, nm)
    if kind == "block":                              # pluggable terminal block
        (a, b, h), col = rest
        s = Box(a * IN, b * IN, h * IN, align=(Align.CENTER, Align.CENTER, Align.MIN))
        s = fillet(s.edges().filter_by(Axis.Z), .03 * IN)
        return [Body(s.moved(f * loc(0, 0, -.05)), (.05, .05, .055) if col == "black" else (.07, .42, .16), "Colored plastic")]
    if kind == "rj45":
        s = box(-.23, .23, -.16, .16, -.15, .30) + box(-.05, .05, .16, .22, -.05, .28)
        b = loft([Rectangle(.46 * IN, .40 * IN).moved(loc(0, 0, .30)), Circle(.13 * IN).moved(loc(0, 0, .82))])
        return [Body(s.moved(f), (.80, .84, .88), "Colored plastic"), Body(b.moved(f), (.05, .18, .65), "Wire, blue")]
    w, t = (.56, .30) if kind == "usb" else (.44, .25)
    s = fillet(Box(w * IN, t * IN, .55 * IN, align=(Align.CENTER, Align.CENTER, Align.MIN)).edges().filter_by(Axis.Z), .06 * IN).moved(loc(0, 0, .06))
    return [Body(s.moved(f), None, "Black plastic"), Body(box(-w / 2 + .05, w / 2 - .05, -t / 2 + .05, t / 2 - .05, -.12, .07).moved(f), None, "Steel, zinc")]


# ---------------------------------------------------------------- the module
def bodies(q):
    od, rad, sides, lbin = WIRE[q["gauge"]]
    out, white = [], Tubes()
    if q["gauge"] == "22 AWG twisted":
        seg, p, _ = q["path"][0]
        L = arclen(p)[-1]
        turns = max(1, round(L / 1.25))
        s = resample(p, n=turns * 5 + 1)
        _, u, v = frames(s)
        a = 2 * pi * np.arange(len(s)) / 5
        for i, col in enumerate(q["colors"]):
            h = s + .029 * (np.cos(a + i * pi)[:, None] * u + np.sin(a + i * pi)[:, None] * v)
            out.append(Body(Tubes().tube(h, .0275, sides, seg if i == 0 else False), None, f"Wire, {col}"))
            if i:
                out[-1].shape.items.append((seg, .02))
        bare = [e > 0 for e, dev in ((1, q["a"]), (-1, q["b"])) if dev.startswith("CANcoder") and np.linalg.norm(p[0 if e > 0 else -1] - port(dev, "CAN")[0]) < .05]
        for a0, a1 in ((.5, .78), (-.78, -.5)):      # no marks on the short bend inside an encoder pocket
            if (L > 2.2 or a0 > 0) and (a0 > 0) not in bare:
                white.tube(cut(p, a0, a1), od / 2 + .012, 7)
        for a0, a1 in ((.80, 1.05), (-1.05, -.80)):  # black shrink where the pair is dressed out
            if L > 3 and (a0 > 0) not in bare:
                out.append(Body(Tubes().tube(cut(p, a0, a1), od / 2 + .008, 7), None, "Black plastic"))
    else:
        for (seg, p, _), col in zip(q["path"], q["colors"]):
            out.append(Body(Tubes().tube(thin(p, .006), od / 2, sides, seg), None, f"Wire, {col}"))
            if q["label"]:
                white.tube(cut(p, *q["label"]), od / 2 + .013, 8)
        if q["gauge"] == "4 AWG":                    # heat shrink over the lug barrels, in the polarity color
            t = Tubes()
            p = q["path"][0][1]
            for _, c, *_ in q["plugs"]:
                e = arclen(p)[-1]
                t.tube(cut(p, 0, .75) if np.linalg.norm(p[0] - np.array(c)) < np.linalg.norm(p[-1] - np.array(c)) else cut(p, e - .75, e), od / 2 + .035, 10)
            if t.items:
                out.append(Body(t, None, "Wire, red" if q["colors"][0] == "red" else "Black plastic"))
            white.tube(cut(q["path"][0][1], 1.3, 1.75) if arclen(q["path"][0][1])[-1] > 5 else cut(q["path"][0][1], .9, 1.2), od / 2 + .014, 10)
    if q["sleeve"]:
        a, b = q["sleeve"]
        r = od + .014
        p = cut(q["mid"], -b, -a)
        out.append(Body(Tubes().tube(thin(p, .004), r, 10), None, "Braided sleeve"))
        shrink = Tubes().tube(cut(p, 0, .32), r + .014, 9).tube(cut(p, -.32, arclen(p)[-1]), r + .014, 9)
        out.append(Body(shrink, None, "Black plastic"))
        if q["end_label"]:
            white.tube(cut(p, -.78, -.40), r + .012, 9)
    if white.f:
        out.append(Body(white, None, "White vinyl"))
    for sp in q["plugs"]:
        out += plug(sp)
    if q["ties"]:
        out.append(Body(Compound(children=[tie_shape(*t) for t in q["ties"]]), None, "Black plastic"))
    lb = lbin * sum(arclen(p)[-1] for _, p, _ in q["path"]) + .003 * len(q["ties"]) + .02 * len(q["plugs"])
    return out, lb


PN_ = {"4 AWG": ("4 AWG UltraFlex", "Windy City Wire"), "10 AWG": ("10 AWG silicone, red/black", "BNTECHGO"), "12 AWG": ("12 AWG silicone, red/black", "BNTECHGO"), "18 AWG": ("18 AWG bonded pair", "CTR Electronics"),
       "22 AWG": ("22 AWG bonded pair", "CTR Electronics"), "22 AWG twisted": ("22 AWG twisted CAN pair", "CTR Electronics"), "Cat 6": ("Slim Cat 6 patch", "Monoprice"), "USB": ("USB-A to USB-C", "CTR Electronics")}
ASM = dict(battery="Battery cables", power="Power", can="CAN bus", data="Data", camera="Cameras")


def build():
    m = Model("Wiring")
    for q in routes():
        b, lb = bodies(q)
        mid = resample(q["mid"], n=min(60, max(12, int(arclen(q["mid"])[-1] / .55))))
        pts = [[round(float(c), 3) for c in p] for p in mid]
        L = sum(arclen(p)[-1] for _, p, _ in q["path"]) / len(q["path"])
        note = f"{L:.0f} in run."
        if q["breaker"]:
            note += f" {q['breaker']} breaker" + (f", PDP channel {next(c for c, _ in CHANNELS.items() if abs(port('PDP 2.0', f'{c}+')[0][0] - q['wires'][0][0][0]) < .01 and abs(port('PDP 2.0', f'{c}+')[0][1] - q['wires'][0][0][1]) < .01)}." if q["a"] == "PDP 2.0" else ".")
        m.add(q["name"], b, None, ASM[q["kind"]], mat=b[0].mat, pn=PN_[q["gauge"]][0], vendor=PN_[q["gauge"]][1], lb=round(lb, 4), collide=False, note=note, wire=dict(a=q["a"], b=q["b"], kind=q["kind"], gauge=q["gauge"], breaker=q["breaker"], pts=pts))
    # rubber grommets in every hole a loom passes through
    g = cyl(.45, .12, .385) + cyl(.53, .06, .385).moved(loc(0, 0, -.06)) + cyl(.53, .06, .385).moved(loc(0, 0, .12))
    side = {1: PASS_L, -1: PASS_R}
    for sy, nm in ((1, "left"), (-1, "right")):
        for i, (x, z) in enumerate(side[sy]):
            for what, y in (("box plate", P.BOX_Y0), ("spine, inner", 6.88), ("spine, outer", 7.755)):
                m.add(f"Grommet, {what}, {nm} {i + 1}", g, along_y(x, sy * y if sy > 0 else -y - .12, z), "Grommets", mat="Black plastic", pn="Rubber grommet, 0.9 in hole", vendor="McMaster-Carr", lb=.008, collide=False,
                      explode=(0, 9 * sy, 20) if what == "box plate" else (0, 0, 0))
    for y in (12.4, 9.4, -9.4):
        for x in (3.205, 4.075):
            m.add(f"Grommet, cross rail {'L' if y > 0 else 'R'}{1 if abs(y) > 10 else 2}{'r' if x < 4 else 'f'}", g, Plane(origin=(x * IN, y * IN, XP * IN), x_dir=(0, 1, 0), z_dir=(1, 0, 0)).location, "Grommets", mat="Black plastic", pn="Rubber grommet, 0.9 in hole",
                  vendor="McMaster-Carr", lb=.008, collide=False)
    return m.parts


# ---------------------------------------------------------------- self check
def seg_dist(p, a, b):
    d = b - a
    t = np.clip(((p - a) @ d) / (d @ d), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * d), axis=1)


def check():
    from .kinematics import BELTS
    bad = []
    runs = routes()
    dense = []                                       # (run, conductor, points, radius)
    for i, q in enumerate(runs):
        od = WIRE[q["gauge"]][0]
        for j, (_, p, tight) in enumerate(q["path"]):
            dense.append((i, j, resample(p, step=.05), od / 2))
            if tight[0] < .85 * od:
                bad.append(f"bend  {q['name']} [{j}]: radius {tight[0]:.2f} in at {np.round(tight[1], 2)}")
    for q in runs:                                   # nothing a run carries may sit away from its own path
        tr = cKDTree(np.concatenate([p for _, p, _ in q["path"]]))
        for b in [b for sp in q["plugs"] for b in plug(sp)] + [Body(tie_shape(*t)) for t in q["ties"]]:
            c = b.shape.bounding_box().center()
            d = tr.query([c.X / IN, c.Y / IN, c.Z / IN])[0]
            if d > 1.5:
                bad.append(f"stray {q['name']}: {b.mat or 'tie'} {d:.1f} in off the wire")
    for i, j, p, r in dense:
        nm = runs[i]["name"]
        for b in BELTS:
            a, c = np.array(b["c1"]), np.array(b["c2"])
            r1, r2 = (b[k] * 5 / 25.4 / 2 / pi + .12 for k in ("t1", "t2"))      # pitch radius, half a belt and 0.05 of air
            h = np.clip((p[:, [0, 2]] - a) @ (c - a) / ((c - a) @ (c - a)), 0, 1)
            f = (np.linalg.norm(p[:, [0, 2]] - (a + h[:, None] * (c - a)), axis=1) < r1 + (r2 - r1) * h + r) & (p[:, 1] > b["y"][0] - .1 - r) & (p[:, 1] < b["y"][1] + .1 + r)
            if f.any():
                bad.append(f"belt  {nm} near {b['name']} at {np.round(p[f][0], 2)}")
        z = p[:, 2] - r
        z = z + .05 * ((abs(p[:, 0]) > 6.2) & (abs(p[:, 1]) > 9.5))
        if z.min() < 1.80:                           # top of the under cover is 1.72, of the module plates 1.63
            bad.append(f"low   {nm}: z {z.min():.2f} at {np.round(p[z.argmin()], 2)}")
        for c in POSTS:
            f = (np.linalg.norm(p[:, :2] - c, axis=1) < POST_R + r) & (p[:, 2] < 3.75)
            if f.any():
                bad.append(f"post  {nm} at {np.round(p[f][0], 2)}")
        lane = .5 + (10.4 - p[:, 0]) * .2867         # lane floor
        f = (abs(p[:, 1]) < 5.5) & (p[:, 2] + r > np.minimum(lane, 12) - .1) & (p[:, 0] < 10)
        if f.any():
            bad.append(f"Seed  {nm} at {np.round(p[f][0], 2)}")
        f = (abs(p[:, 1]) < 1.5 + r) & (p[:, 0] < -9.2) & (p[:, 2] > 2.2) & (p[:, 2] < 8.3)
        if f.any():
            bad.append(f"latch {nm} at {np.round(p[f][0], 2)}")
        lo = np.interp(p[:, 0], [-13, -8.4, -6.1, 5], [4.27, 4.27, 5.1, 9.5])
        f = (abs(p[:, 1]) > 7.4) & (abs(p[:, 1]) < 8.7) & (p[:, 2] + r > lo - .1) & (p[:, 0] < 5)
        if f.any():
            bad.append(f"hooks {nm} at {np.round(p[f][0], 2)}")
    tr = [cKDTree(d[2]) for d in dense]
    for a in range(len(dense)):
        for b in range(a + 1, len(dense)):
            (i, _, p, r), (k, _, q, s) = dense[a], dense[b]
            if (p.min(0) - q.max(0) > .3).any() or (q.min(0) - p.max(0) > .3).any():
                continue
            d, _ = tr[b].query(p, distance_upper_bound=r + s)
            f = d < r + s - .015
            if runs[i]["kind"] == runs[k]["kind"] == "can" and i != k:             # two pairs joined in a splice
                f &= np.minimum(np.arange(len(p)), len(p) - 1 - np.arange(len(p))) > 9
                e = np.minimum(np.linalg.norm(p - q[0], axis=1), np.linalg.norm(p - q[-1], axis=1))
                f &= e > .45
            if i == k:                               # a pair may touch near its own terminals
                f &= np.minimum(np.arange(len(p)), len(p) - 1 - np.arange(len(p))) > 6
            if f.any():
                w = np.where(f, r + s - d, 0).argmax()
                bad.append(f"cross {(r + s - d[w]):.3f}  {runs[i]['name']}  x  {runs[k]['name']}  at {np.round(p[w], 2)}  ({f.sum() * .05:.1f} in)")
    print("\n".join(bad))
    print(f"{len(runs)} runs, {sum(len(d[2]) for d in dense) * .05 / 12:.0f} ft of wire, {len(TIES)} zip ties, {len(bad)} faults")
    return bad


if __name__ == "__main__":
    import sys
    sys.exit(1 if check() else 0)
