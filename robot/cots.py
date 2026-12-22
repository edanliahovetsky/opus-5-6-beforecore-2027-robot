"""Bought parts and generators for standard hardware. Inches in, build123d shapes (mm) out.

Vendor models: X60(), X44() ... return Cots(key); frames are in cots_cad/INDEX.md (motors: mounting face z=0, shaft +Z, body -Z).
Generated parts have their axis on +Z starting at z=0 unless stated. Use on_y() to lay them along the robot's Y axis.
PN holds (part number, vendor, weight lb). 'n/v' = number not verified, look it up before ordering.
"""
from functools import lru_cache
from math import cos, sin, radians, degrees, pi, hypot, atan2, acos, sqrt, tan
from build123d import Spline, sweep, Plane, Vector, Polyline
from .lib import *
from .lib import _xz
from . import params as P

PN = {
    "x60": ("WCP-0940", "WCP / CTRE", 1.20), "x44": ("WCP-0941", "WCP / CTRE", 0.75),
    "mk5n": ("MK5n (R1 7.03:1)", "Swerve Drive Specialties", 3.9),
    "systemcore": ("Systemcore 4 GB", "Limelight / FIRST", 0.475), "pdp2": ("24-806880", "CTRE", 1.20), "radio": ("VH-109 (am-5583b)", "Vivid-Hosting", 0.43),
    "canivore": ("21-678682", "CTRE", 0.07), "pigeon2": ("21-737785", "CTRE", 0.067), "canrange": ("24-827871", "CTRE", 0.05), "cancoder": ("WCP-1484", "CTRE", 0.03),
    "candle": ("20-676876", "CTRE", 0.10), "limelight4": ("am-3833_4", "Limelight", 0.30), "battery": ("ES17-12 (am-0844)", "MK Battery", 12.89),
    "breaker120": ("CB285-120 (am-0282a)", "Eaton Bussmann", 0.24), "rsl": ("855PB-B12ME522", "Allen-Bradley", 0.09), "sb": ("SB120 (housing shown: SB50)", "Anderson", 0.25),
    "vector": ("WCP-0353 / WCP-0354", "WCP", 0.09), "flex3": ("WCP-1300", "WCP", 0.20), "brg_hex": ("WCP-0783", "WCP", 0.046), "brg_rhex": ("WCP-0785", "WCP", 0.046),
    "gusset90": ("WCP-1061", "WCP", 0.055), "gussetT": ("WCP-1070", "WCP", 0.07), "plug": ("WCP-0374", "WCP", 0.063), "gear60": ("WCP-0719", "WCP", 0.33), "pin12": ("WCP-1010", "WCP", 0.05),
    "collar": ("WCP-0800", "WCP", 0.044), "latch": ("R4-05-21-505-10", "Southco", 0.093), "striker": ("R4-0-61352", "Southco", 0.05), "cone": ("Custom, 7075 (like WCP-1109)", "Fabricated", 0.02),
    "rivet": ("am-1226", "AndyMark", 0.0094), "standoff": ("am-1702 (family)", "AndyMark", 0.02),
}
X60, X44 = (lambda: Cots("kraken_x60")), (lambda: Cots("kraken_x44"))
SPLINE_OD, SPLINE_REACH = 0.315, 1.25            # Kraken SplineXS shaft, usable length past the mounting face
X60_BC, X44_BC = 2.0, 1.375                      # 10-32 mounting bolt circles


def on_y(x, y, z, sign=1, roll=0):
    """Location that turns local +Z into world +Y (sign=1) or -Y (sign=-1), origin at (x, y, z) in."""
    return Location((x * IN, y * IN, z * IN), (-90 if sign > 0 else 90, 0, 0)) * Location((0, 0, 0), (0, 0, roll))


def on_x(x, y, z, sign=1, roll=0):
    return Location((x * IN, y * IN, z * IN), (0, 90 if sign > 0 else -90, 0)) * Location((0, 0, 0), (0, 0, roll))


def spun(r_bc, n, start=0.0):
    return [(r_bc * cos(radians(start + 360 / n * i)), r_bc * sin(radians(start + 360 / n * i))) for i in range(n)]


# ---------------------------------------------------------------- hardware (axis Z; head on +Z side, seat at z=0, shank toward -Z)
SCREW = {"10-32": (0.19, 0.312, 0.190, 0.361, 0.101, 0.385), "1/4-20": (0.25, 0.375, 0.250, 0.437, 0.132, 0.507), "3/8-16": (0.375, 0.5625, 0.375, 0.656, 0.199, 0.762), "8-32": (0.164, 0.270, 0.164, 0.312, 0.087, 0.332), "6-32": (0.138, 0.226, 0.138, 0.262, 0.073, 0.279)}


@lru_cache(None)
def screw(size="10-32", length=0.5, head="bhcs"):
    d, sd, sh, bd, bh, fd = SCREW[size]
    if head == "fhcs":                                # flat head, top flush at z=0
        h = (fd - d) / 2
        s = Cylinder(fd / 2 * IN, 0.01 * IN, align=(Align.CENTER, Align.CENTER, Align.MAX)) + Cone(d / 2 * IN, fd / 2 * IN, h * IN, align=(Align.CENTER, Align.CENTER, Align.MAX)).moved(loc(0, 0, -0.01))
        return s + cyl(d / 2, length).moved(loc(0, 0, -length)) - extrude(hexagon(d * 0.62), 0.1 * IN).moved(loc(0, 0, -0.09))
    hd, hh = (sd, sh) if head == "shcs" else (bd, bh)
    top = cyl(hd / 2, hh)
    try:
        top = fillet(top.faces().sort_by(Axis.Z)[-1].edges(), hh * (0.55 if head == "bhcs" else 0.12) * IN)
    except Exception:
        pass
    return top - extrude(hexagon(d * (0.62 if head == "bhcs" else 0.8)), hh * IN).moved(loc(0, 0, hh * 0.45)) + cyl(d / 2, length).moved(loc(0, 0, -length))


@lru_cache(None)
def nylock(size="10-32"):
    d = SCREW[size][0]
    af, h = {"10-32": (0.375, 0.249), "1/4-20": (0.4375, 0.31), "3/8-16": (0.5625, 0.46), "8-32": (0.344, 0.23), "6-32": (0.3125, 0.18)}[size]
    return extrude(hexagon(af), h * 0.72 * IN) + cyl(af * 0.46, h) - cyl(d / 2, h)


@lru_cache(None)
def rivet():
    """3/16 blind rivet: domed head on +Z, short blind tail on -Z."""
    h = cyl(0.1875, 0.055)
    try:
        h = fillet(h.faces().sort_by(Axis.Z)[-1].edges(), 0.035 * IN)
    except Exception:
        pass
    return h + cyl(0.094, 0.30).moved(loc(0, 0, -0.30)) - cyl(0.035, 0.1)


@lru_cache(None)
def washer(idia=0.2, od=0.4375, t=0.05):
    return cyl(od / 2, t, idia / 2)


@lru_cache(None)
def standoff(length, af=0.375, bore=0.16):
    return extrude(hexagon(af), length * IN) - cyl(bore / 2, 0.5) - cyl(bore / 2, 0.5).moved(loc(0, 0, length - 0.5))


def many(shape, spots):
    """One compound of `shape` at several Locations: use for bolt sets, with qty=len(spots)."""
    return Compound(children=[shape.moved(a) for a in spots])


# ---------------------------------------------------------------- bearings and shafts (axis Z)
@lru_cache(None)
def bearing(idia, od=1.125, w=0.3125, flange=0.062, hexb=False, fod=None):
    """Flanged bearing: flange outer face at z=0, body toward -Z (seat the body in a plate hole)."""
    bore = extrude(hexagon(idia), 2 * w * IN).moved(loc(0, 0, -1.5 * w)) if hexb else cyl(idia / 2, 2 * w).moved(loc(0, 0, -1.5 * w))
    s = cyl(od / 2, w - flange).moved(loc(0, 0, -w)) + cyl((fod or od + 0.1) / 2, flange).moved(loc(0, 0, -flange))
    g = cyl(od / 2 - 0.085, 0.03, od / 2 - 0.2)
    return s - bore - g.moved(loc(0, 0, -0.03)) - g.moved(loc(0, 0, -w))


# ---------------------------------------------------------------- HTD 5M pulleys and belts
def _htd(t, n_arc=4):
    """Pulley outline points (mm): round tooth spaces cut into the pitch circle."""
    rp = t * 5 / 2 / pi
    ro, a, r = rp - 0.571, 2 * pi / t, 1.53
    pts, half = [], (r * 1.02) / ro
    for i in range(t):
        c = i * a
        for k in range(n_arc + 1):
            f = pi * (k / n_arc)
            pts.append(((ro - 2.06 * sin(f)) * cos(c - half * cos(f)), (ro - 2.06 * sin(f)) * sin(c - half * cos(f))))
    return pts


@lru_cache(None)
def pulley(teeth, width_mm=9, bore="hex", idia=0.5, flanges=(True, True), hub=0.0, pocket=True):
    """Toothed pulley, z = 0 .. pulley_w(width_mm). bore: 'hex' | 'round' | 'spline'. hub = extra boss length on +Z."""
    tw, fl = (width_mm + 1.0) / 25.4, 0.05
    s = extrude(Polygon(*_htd(teeth), align=None), tw * IN).moved(loc(0, 0, fl))
    rf = P.pitch_r(teeth) + 0.055
    s = s + cyl(rf if flanges[0] else P.pitch_r(teeth) - 0.09, fl) + cyl(rf if flanges[1] else P.pitch_r(teeth) - 0.09, fl).moved(loc(0, 0, tw + fl))
    if hub:
        s = s + cyl(min(0.45, P.pitch_r(teeth) - 0.1), hub).moved(loc(0, 0, tw + 2 * fl))
    h = tw + 2 * fl + hub
    if pocket and teeth >= 30:
        rm = (P.pitch_r(teeth) - 0.16 + 0.42) / 2
        for x, y in spun(rm, 6):
            s = s - cyl((P.pitch_r(teeth) - 0.16 - 0.42) / 2 * 0.95, h).moved(loc(x, y))
    if bore == "hex":
        return s - extrude(hexagon(idia), h * IN)
    return s - cyl((idia if bore == "round" else SPLINE_OD) / 2, h)


def pulley_w(width_mm):
    return (width_mm + 1.0) / 25.4 + 0.10


def belt(c1, t1, c2, t2, y0, width_mm, n_teeth=None):
    """Closed HTD 5M belt with teeth in the X-Z plane, y0 .. y0+width. Returned in world coordinates."""
    r1, r2 = P.pitch_r(t1), P.pitch_r(t2)
    d, base = hypot(c2[0] - c1[0], c2[1] - c1[1]), atan2(c2[1] - c1[1], c2[0] - c1[0])
    phi = acos((r1 - r2) / d)
    L = (2 * pi - 2 * phi) * r1 + 2 * phi * r2 + 2 * d * sin(phi)
    N = n_teeth or round(L / P.P5)
    lens = [(2 * pi - 2 * phi) * r1, d * sin(phi), 2 * phi * r2, d * sin(phi)]

    def at(s):                                        # arc length -> pitch point and outward normal
        s %= L
        if s < lens[0]:
            a = base + phi + s / r1
            return c1[0] + r1 * cos(a), c1[1] + r1 * sin(a), cos(a), sin(a)
        s -= lens[0]
        if s < lens[1]:
            a = base - phi
            p, q = (c1[0] + r1 * cos(a), c1[1] + r1 * sin(a)), (c2[0] + r2 * cos(a), c2[1] + r2 * sin(a))
            f = s / lens[1]
            return p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, cos(a), sin(a)
        s -= lens[1]
        if s < lens[2]:
            a = base - phi + s / r2
            return c2[0] + r2 * cos(a), c2[1] + r2 * sin(a), cos(a), sin(a)
        s -= lens[2]
        a = base + phi
        p, q = (c2[0] + r2 * cos(a), c2[1] + r2 * sin(a)), (c1[0] + r1 * cos(a), c1[1] + r1 * sin(a))
        f = s / lens[3]
        return p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, cos(a), sin(a)
    inn, out, st = [], [], L / N
    for i in range(N):
        for f, h in ((0.0, 0.0225), (0.22, 0.0225), (0.34, 0.085), (0.5, 0.105), (0.66, 0.085), (0.78, 0.0225)):
            x, z, nx, nz = at((i + f) * st)
            inn.append((x - nx * h, z - nz * h))
        for f in (0.0, 0.5):
            x, z, nx, nz = at((i + f) * st)
            out.append((x + nx * 0.045, z + nz * 0.045))
    sk = Polygon(*_xz(out), align=None) - Polygon(*_xz(inn), align=None)
    return extrude(sk, width_mm / 25.4 * IN).moved(Location((0, y0 * IN, 0), (-90, 0, 0)))


# ---------------------------------------------------------------- 20DP gears
def _gear_pts(teeth, dp, n=5, pa=20.0):
    rp, rb = teeth / dp / 2, teeth / dp / 2 * cos(radians(pa))
    ro, rr = rp + 1 / dp, rp - 1.25 / dp
    inv = lambda r: 0.0 if r <= rb else sqrt((r / rb) ** 2 - 1) - acos(rb / r)
    half = pi / 2 / teeth + inv(rp)
    fl = []
    for k in range(n + 1):
        r = max(rb, rr) + (ro - max(rb, rr)) * k / n
        fl.append((r, half - inv(r)))
    return [(rr, fl[0][1])] + fl if rr < rb else fl


@lru_cache(None)
def gear(teeth, width=0.5, bore="hex", idia=0.5, dp=20, pocket=False):
    prof = _gear_pts(teeth, dp)
    pts = []
    for i in range(teeth):
        c = 2 * pi * i / teeth
        pts += [(r * cos(c - a) * IN, r * sin(c - a) * IN) for r, a in prof] + [(r * cos(c + a) * IN, r * sin(c + a) * IN) for r, a in reversed(prof)]
    s = extrude(Polygon(*pts, align=None), width * IN)
    if pocket:
        ri, ro = 0.55, teeth / dp / 2 - 0.2
        for x, y in spun((ri + ro) / 2, 6):
            s = s - cyl((ro - ri) / 2 * 0.95, width).moved(loc(x, y))
    return s - (extrude(hexagon(idia), width * IN) if bore == "hex" else cyl((SPLINE_OD if bore == "spline" else idia) / 2, width))


def sector_pts(c, teeth, a0, a1, dp=20):
    """Outer toothed edge of a gear sector, as (x, z) points from polar a0 to a1 about c. A tooth is centered on a0."""
    prof, out = _gear_pts(teeth, dp), []
    step, i = 360 / teeth, 0
    while a0 + i * step <= a1 + 1e-6:
        a = radians(a0 + i * step)
        out += [(c[0] + r * cos(a - t), c[1] + r * sin(a - t)) for r, t in prof] + [(c[0] + r * cos(a + t), c[1] + r * sin(a + t)) for r, t in reversed(prof)]
        i += 1
    return out


# ---------------------------------------------------------------- wheels and rollers (axis Z, from z = 0)
@lru_cache(None)
def flex_wheel(od=3.0, width=1.0, idia=0.5):
    s = cyl(od / 2, width)
    try:
        s = fillet(s.edges(), 0.06 * IN)
    except Exception:
        pass
    n, rm = 12, (od / 2 + 0.55) / 2
    for x, y in spun(rm, n):
        s = s - cyl(min((od / 2 - 0.14 - 0.55) / 2, rm * sin(pi / n) * 0.82), width).moved(loc(x, y))
    return s - extrude(hexagon(idia), width * IN)


@lru_cache(None)
def vector_wheel(hand=1, od=2.0, width=1.0, idia=0.5, n=8):
    """2 in vectored intake wheel: angled rubber vanes around a hub. hand = +1/-1 mirrors the vane angle."""
    s = cyl(0.62, width)
    v = box(0.45, od / 2, -0.085, 0.085, -0.75, 0.75).moved(Location((0, 0, 0), (45 * hand, 0, 0)))
    ring = cyl(od / 2, width)
    vs = [(v.moved(loc(0, 0, width / 2)) & ring).moved(Location((0, 0, 0), (0, 0, 360 / n * i))) for i in range(n)]
    return s.fuse(*vs) - extrude(hexagon(idia), width * IN)


# ---------------------------------------------------------------- wires
def wire(pts, od=0.16):
    """Round wire through (x, y, z) inch points as a smooth sweep, world coordinates."""
    v = [Vector(*[c * IN for c in p]) for p in pts]
    path = Spline(*v) if len(v) > 2 else Line(*v)
    pl = Plane(origin=path @ 0, z_dir=path % 0)
    return sweep(pl * Circle(od / 2 * IN), path=path)
