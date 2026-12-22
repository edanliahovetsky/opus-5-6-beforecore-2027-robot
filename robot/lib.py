"""Part registry plus small geometry helpers. All helper arguments are inches; shapes are mm."""
from __future__ import annotations
from dataclasses import dataclass, field
from functools import lru_cache
from math import sin, cos, radians, sqrt, pi, atan2, degrees, hypot, asin, acos

from build123d import (Location, Vector, Plane, Polygon, Circle, Rectangle, RegularPolygon,
                       revolve, Axis, Polyline, make_face, Compound, Solid, Box,
                       Cylinder, Align, RadiusArc, Line, Wire, Face, Edge, fillet, Torus, loft,
                       Text, FontStyle, Pos, Sphere, Cone, ThreePointArc)
from build123d import extrude as _extrude

IN = 25.4


def extrude(sketch, amount, **kw):
    """Always along +Z: build123d otherwise follows the winding of the polygon."""
    return _extrude(sketch, amount, dir=(0, 0, 1), **kw)


# name: (density lb/in^3, rgb, metalness, roughness). The viewer picks its shader by name.
MATERIALS = {
    # metals
    "6061, clear anodize": (0.0975, (0.74, 0.76, 0.79), 0.85, 0.38),
    "6061, black anodize": (0.0975, (0.055, 0.058, 0.065), 0.6, 0.42),
    "6061, bare": (0.0975, (0.80, 0.81, 0.83), 0.95, 0.30),
    "7075, red anodize": (0.101, (0.62, 0.035, 0.045), 0.8, 0.33),
    "7075, clear anodize": (0.101, (0.70, 0.72, 0.75), 0.85, 0.36),
    "Steel, zinc": (0.284, (0.66, 0.67, 0.68), 0.95, 0.28),
    "Steel, black oxide": (0.284, (0.07, 0.07, 0.075), 0.7, 0.42),
    "4130 steel": (0.284, (0.46, 0.47, 0.49), 0.95, 0.30),
    "Copper": (0.323, (0.80, 0.42, 0.25), 1.0, 0.30),
    # plastics and rubber
    "Polycarbonate, clear": (0.0433, (0.86, 0.93, 0.97), 0.0, 0.06),
    "Polycarbonate, smoked": (0.0433, (0.10, 0.11, 0.13), 0.0, 0.08),
    "UHMW": (0.0336, (0.93, 0.93, 0.90), 0.0, 0.55),
    "Printed nylon-CF": (0.042, (0.045, 0.046, 0.05), 0.0, 0.72),
    "Black plastic": (0.045, (0.05, 0.05, 0.055), 0.05, 0.5),
    "Colored plastic": (0.045, (0.5, 0.5, 0.5), 0.0, 0.45),
    "Silicone 45A, red": (0.041, (0.55, 0.05, 0.05), 0.0, 0.62),
    "Cat Tongue tape": (0.045, (0.075, 0.075, 0.08), 0.0, 0.95),
    "Flex wheel, 45A": (0.041, (0.10, 0.10, 0.11), 0.0, 0.8),
    "Vector wheel": (0.041, (0.09, 0.09, 0.10), 0.0, 0.75),
    "Wheel tread": (0.045, (0.06, 0.06, 0.065), 0.0, 0.95),
    "HTD belt": (0.045, (0.035, 0.035, 0.04), 0.0, 0.7),
    # bumpers
    "Baltic birch": (0.0246, (0.78, 0.62, 0.42), 0.0, 0.8),
    "PE foam": (0.0012, (0.90, 0.90, 0.92), 0.0, 0.95),
    "Cordura, red": (0.02, (0.56, 0.02, 0.035), 0.0, 0.92),
    "Cordura, blue": (0.02, (0.02, 0.10, 0.50), 0.0, 0.92),
    "White vinyl": (0.05, (0.95, 0.95, 0.95), 0.0, 0.6),
    # wiring
    "Wire, red": (0.15, (0.72, 0.03, 0.03), 0.0, 0.5),
    "Wire, black": (0.15, (0.03, 0.03, 0.03), 0.0, 0.5),
    "Wire, yellow": (0.12, (0.85, 0.68, 0.05), 0.0, 0.5),
    "Wire, green": (0.12, (0.05, 0.45, 0.13), 0.0, 0.5),
    "Wire, blue": (0.12, (0.05, 0.18, 0.65), 0.0, 0.5),
    "Braided sleeve": (0.05, (0.07, 0.07, 0.075), 0.0, 0.85),
    "LED, green": (0.05, (0.1, 1.0, 0.3), 0.0, 0.4),
    "LED, amber": (0.05, (1.0, 0.55, 0.05), 0.0, 0.4),
    # game
    "Seed foam": (0.0021, (0.42, 0.20, 0.075), 0.0, 0.85),
    "Seed lace": (0.0021, (0.93, 0.92, 0.88), 0.0, 0.8),
    "Field plastic": (0.03, (0.42, 0.66, 0.63), 0.0, 0.7),
    "Carpet": (0.01, (0.20, 0.205, 0.215), 0.0, 0.98),
}
for _old, _new in {"6061-T6 aluminum": "6061, bare", "Polycarbonate": "Polycarbonate, clear"}.items():
    MATERIALS[_old] = MATERIALS[_new]


class Cots:
    """Vendor geometry from cots_cad/<key>: mesh for the viewer, STEP solid for the CAD export. Frames: cots_cad/INDEX.md."""
    def __init__(self, key, step=None):
        self.key, self.step = key, step or key


@dataclass
class Body:
    shape: object
    color: tuple | None = None
    mat: str | None = None


@dataclass
class Part:
    name: str
    bodies: list
    loc: Location
    path: str                       # "Subsystem/Assembly"
    group: str = "chassis"          # moving group, see kinematics.py
    mat: str = "6061, clear anodize"
    pn: str = "Custom"
    vendor: str = "Fabricated"
    lb: float = 0.0                 # weight of ONE instance (all bodies)
    explode: tuple = (0, 0, 0)      # inches at full explode
    note: str = ""
    collide: bool = True            # False: skipped by the interference check
    fits: tuple = ()                # name fragments this part is designed to touch or sit inside
    qty: int = 1                    # pieces this part stands for (bolt sets)
    wire: dict | None = None        # electrical runs: a, b (part names at each end), kind, gauge, pts


def loc(x=0, y=0, z=0, rx=0, ry=0, rz=0):
    return Location((x * IN, y * IN, z * IN), (rx, ry, rz))


def along_y(x, y, z, roll=0):
    """Local +Z becomes world +Y; local XY plane becomes world X,-Z."""
    return Location((x * IN, y * IN, z * IN), (-90, 0, 0)) * Location((0, 0, 0), (0, 0, roll))


def volume_in3(shape):
    return abs(shape.volume) / IN**3


class Model:
    def __init__(self, subsystem, group="chassis", explode=(0, 0, 0)):
        self.sub, self.group, self.explode, self.parts = subsystem, group, explode, []

    def add(self, name, shape, at=None, asm="", *, mat="6061, clear anodize", color=None, pn="Custom", vendor="Fabricated",
            lb=None, group=None, explode=None, note="", collide=True, fits=(), qty=1, wire=None):
        """shape: a build123d shape in mm, a Cots(...), or a list of Body. at: one Location or a list (one part each).
        Everything is placed in WORLD coordinates at the zero pose of its group (see kinematics.py)."""
        bodies = shape if isinstance(shape, list) else [Body(shape, color, mat)]
        bodies = [Body(b.shape, b.color, b.mat or mat) for b in bodies]
        ats = at if isinstance(at, (list, tuple)) else [at or Location()]
        if lb is None:
            lb = sum(volume_in3(b.shape) * MATERIALS[b.mat][0] for b in bodies if not isinstance(b.shape, Cots))
        for i, a in enumerate(ats):
            nm = name if len(ats) == 1 else f"{name} {i + 1}"
            self.parts.append(Part(nm, bodies, a, f"{self.sub}/{asm}" if asm else self.sub, group or self.group, mat, pn, vendor,
                                   lb, explode or self.explode, note, collide, tuple(fits), qty, wire))
        return self


# ---------------------------------------------------------------- primitives
def box(x0, x1, y0, y1, z0, z1):
    s = Box((x1 - x0) * IN, (y1 - y0) * IN, (z1 - z0) * IN)
    return s.moved(Location(((x0 + x1) / 2 * IN, (y0 + y1) / 2 * IN, (z0 + z1) / 2 * IN)))


def cyl(r, h, bore=0.0):
    sk = Circle(r * IN)
    if bore:
        sk = sk - Circle(bore * IN)
    return extrude(sk, h * IN)


def hexagon(af):
    return RegularPolygon(af / 2 * IN, 6, major_radius=False)


@lru_cache(None)
def hex_shaft(length, af=0.5):
    return extrude(hexagon(af), length * IN)


@lru_cache(None)
def round_tube(length, od, wall):
    return cyl(od / 2, length, od / 2 - wall)


@lru_cache(None)
def rect_tube(length, w=1.0, h=2.0, wall=0.125, holes=0.0):
    """Tube along +Z, w in X, h in Y. `holes` = pitch of the #10 pattern through the w faces."""
    s = extrude(Rectangle(w * IN, h * IN) - Rectangle((w - 2 * wall) * IN, (h - 2 * wall) * IN),
                length * IN)
    if holes:
        n = int((length - 1.0) / holes)
        z0 = (length - n * holes) / 2
        cut = [Cylinder(0.0975 * IN, (w + 1) * IN, rotation=(0, 90, 0)).moved(
            Location((0, 0, (z0 + i * holes) * IN))) for i in range(n + 1)]
        s = s - cut
    return s


def tube_between(p, q, w=1.0, h=1.0, wall=0.0625, roll=0):
    """Rectangular tube whose axis runs p -> q (inches). Returns (shape, Location)."""
    d = [q[i] - p[i] for i in range(3)]
    ln = sqrt(sum(c * c for c in d))
    pl = Plane(origin=[c * IN for c in p], z_dir=d,
               x_dir=(0, 1, 0) if abs(d[1]) < 0.9 * ln else (1, 0, 0))
    return rect_tube(round(ln, 4), w, h, wall), pl.location * Location((0, 0, 0), (0, 0, roll))


def _xz(pts):
    return [(x * IN, -z * IN) for x, z in pts]


def tri_pocket(a, b, c, rib=0.35, rad=0.18):
    """Triangle inset by rib/2 with rounded corners: one truss pocket (x,z points)."""
    la, lb, lc = hypot(b[0] - c[0], b[1] - c[1]), hypot(a[0] - c[0], a[1] - c[1]), hypot(
        a[0] - b[0], a[1] - b[1])
    per = la + lb + lc
    ix = (la * a[0] + lb * b[0] + lc * c[0]) / per
    iz = (la * a[1] + lb * b[1] + lc * c[1]) / per
    area = abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2
    rin = 2 * area / per
    k = (rin - rib / 2) / rin
    if k <= 0.15:
        return None
    pts = [(ix + (p[0] - ix) * k, iz + (p[1] - iz) * k) for p in (a, b, c)]
    sk = Polygon(*_xz(pts), align=None)
    r = min(rad, rin * k * 0.45)
    try:
        return fillet(sk.vertices(), r * IN)
    except Exception:
        return sk


def plate_xz(pts, t, holes=(), pockets=(), corner=0.0, slots=()):
    """Plate in the X-Z plane, y from 0 to t. holes: (x, z, r). pockets: triangles or polygons."""
    sk = Polygon(*_xz(pts), align=None)
    if corner:
        try:
            sk = fillet(sk.vertices(), corner * IN)
        except Exception:
            pass
    for p in pockets:
        tri = len(p) == 3 or isinstance(p[-1], (int, float))
        cut = tri_pocket(*p) if tri else Polygon(*_xz(p), align=None)
        if cut is not None:
            sk = sk - cut
    for x, z, r in holes:
        sk = sk - Circle(r * IN).moved(Location((x * IN, -z * IN, 0)))
    return extrude(sk, t * IN).moved(Location((0, 0, 0), (-90, 0, 0)))


def poly_xz(pts, y0, y1):
    return plate_xz(pts, y1 - y0).moved(Location((0, y0 * IN, 0)))


def plate_xy(pts, z0, t, holes=()):
    sk = Polygon(*[(x * IN, y * IN) for x, y in pts], align=None)
    for x, y, r in holes:
        sk = sk - Circle(r * IN).moved(Location((x * IN, y * IN, 0)))
    return extrude(sk, t * IN).moved(Location((0, 0, z0 * IN)))


def arc_pts(cx, cz, r, a0, a1, n=24):
    return [(cx + r * cos(radians(a0 + (a1 - a0) * i / n)),
             cz + r * sin(radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def arc_band(cx, cz, r0, r1, a0, a1, y0, y1, n=20):
    return poly_xz(arc_pts(cx, cz, r0, a0, a1, n) + arc_pts(cx, cz, r1, a1, a0, n), y0, y1)


def gear_sector(cx, cz, rp, a0, a1, dp, y0, y1, inner):
    """Spur teeth (trapezoid approximation) on an arc, plus the web down to `inner`."""
    n = int(round((a1 - a0) / 360 * 2 * rp * dp))
    step = (a1 - a0) / n
    ro, rr = rp + 1 / dp, rp - 1.25 / dp
    pts = []
    for i in range(n):
        a = a0 + i * step
        for f, r in ((0.0, rr), (0.25, rr), (0.40, ro), (0.60, ro), (0.75, rr)):
            pts.append((cx + r * cos(radians(a + f * step)), cz + r * sin(radians(a + f * step))))
    return poly_xz(pts + arc_pts(cx, cz, inner, a1, a0, 24), y0, y1)


@lru_cache(None)
def spur(teeth, dp, width, bore=0.25):
    rp = teeth / dp / 2
    pts = []
    for i in range(teeth):
        a = 360 / teeth * i
        for f, r in ((0, rp - 1.25 / dp), (0.25, rp - 1.25 / dp), (0.4, rp + 1 / dp),
                     (0.6, rp + 1 / dp), (0.75, rp - 1.25 / dp)):
            t = radians(a + f * 360 / teeth)
            pts.append((r * cos(t) * IN, r * sin(t) * IN))
    return extrude(Polygon(*pts, align=None) - Circle(bore * IN), width * IN)


# ---------------------------------------------------------------- belts and chain
def pitch_r(teeth, pitch=5.0 / 25.4):
    return teeth * pitch / (2 * pi)


def sprocket_r(teeth, pitch=0.25):
    return pitch / 2 / sin(pi / teeth)


def loop_xz(c1, r1, c2, r2, y0, width, thick):
    """Open belt/chain loop around two pulleys; radii are to the belt's inner face."""
    d = hypot(c2[0] - c1[0], c2[1] - c1[1])
    base = degrees(atan2(c2[1] - c1[1], c2[0] - c1[0]))

    def outline(e):
        a, b = r1 + e, r2 + e
        phi = degrees(acos((a - b) / d))
        p = arc_pts(c1[0], c1[1], a, base + phi, base + 360 - phi, 18)
        return p + arc_pts(c2[0], c2[1], b, base - phi, base + phi, 18)
    sk = Polygon(*_xz(outline(thick)), align=None) - Polygon(*_xz(outline(0)), align=None)
    return extrude(sk, width * IN).moved(Location((0, y0 * IN, 0), (-90, 0, 0)))


def bolts(positions, head_r=0.156, head_h=0.19, shank=0.0):
    """Set of socket-head screws, heads on local +Z, as one compound."""
    out = []
    for x, y in positions:
        out.append(Cylinder(head_r * IN, head_h * IN, align=(Align.CENTER, Align.CENTER, Align.MIN))
                   .moved(Location((x * IN, y * IN, 0))))
    return Compound(children=out) if len(out) > 1 else out[0]


def bolt_ring(n, r, start=0.0):
    return [(r * cos(radians(start + 360 / n * i)), r * sin(radians(start + 360 / n * i)))
            for i in range(n)]
