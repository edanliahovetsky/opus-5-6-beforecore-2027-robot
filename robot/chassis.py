"""Chassis: 2x1 rails, tube plugs, gussets, belly pan ring with a drop-off under cover, skids and all their fasteners.

Layout (plan view, inches). The swerve wheels sweep a 2.3 in circle about their steer axes, so no tube can run through a corner:
every outer rail stops RAIL_END from the corner, coped to COPE_R, and is clamped there between the two MK5n plates.
The riveted belly pan is only a ring now: solid under the battery, a knee gusset at every joint, open under the electronics and the
mechanism motors. One clear sheet on ten quarter-turns closes that window from below; nothing is mounted on it or tied to it.
`python -m robot.chassis` prints the racking estimate before and after, and the load check of the cover.
"""
import json
from functools import lru_cache
from math import sin, cos, hypot, pi, tan, acos, atan2

from build123d import chamfer
from .cots import PN, many, rivet, screw
from .drivetrain import COPE_R, COTS, RAIL_END
from .lib import *
from . import params as P

HX, HY, Z0, Z1, WALL = P.HX, P.HY, P.RZ0, P.RZ1, 0.125
ZC = (Z0 + Z1) / 2
PAN_TOP = P.PAN_Z0 + P.PAN_T
ROWS = (Z0 + .5, ZC, Z1 - .5)                    # three hole rows on the 2 in faces
ENDS = (ROWS[0], ROWS[2])                        # the two rows used by joint screws
R10 = 0.1005                                     # #10 clearance
RIB = 0.20                                       # belly pan ribs
SPY = (P.SPINE_Y0 + P.SPINE_Y1) / 2              # 7.375
XRX = (P.XRAIL_X[0] + P.XRAIL_X[1]) / 2          # 3.7
CTX = (P.CROSS_X[0] + P.CROSS_X[1]) / 2          # -0.2
PASS_R, ACCESS_R = 0.45, 0.35
# holes agreed with the other subsystems (side 1 = left, -1 = right)
SPINE_PASS = P.BOX_PASS                                                      # wires
SPINE_ACCESS = {1: [P.M_F, P.M_R], -1: [P.M_F, P.M_K]}                    # motor shaft tips and Allen key access, r 0.35
SPINE_NOTCH = P.M_H                                                       # hood motor shaft, right rail: open upward
SPINE_POST = {1: [(1.75, 2.25), (-5.02, 2.25), (-10.0, 2.25)], -1: [(1.75, 2.25), (-4.55, 2.20), (-10.0, 2.25)]}   # 1/4-20 to the box plate posts
CONES = [(sx * P.CONE_X, sy * (HY - .5)) for sx in (1, -1) for sy in (1, -1)]
GAP = 0.03                                       # between the under cover and the pan ring
SEAL = 0.03125                                   # neoprene tape on the rails: seals the cover and stops rattles
SHEET = 0.118                                    # 3 mm polycarbonate
DBL = 0.063                                      # doubler that spreads each fastener into the sheet
CV1 = Z0 - SEAL; CV0 = CV1 - SHEET               # top and bottom of the cover: bottom face .024 below the pan
LEDGE = CV1 + DBL + .003                         # bottom of the ledges that hold the receptacle springs
OUT = 0.55                                       # quarter-turn center to rail face
KY = 2.0                                         # center keel, a 1 x 1/2 channel beside the roller motor
# window in the pan, counterclockwise from the rear right knee; the four diagonals are the knee gussets
WINDOW = [(-13.05, -4.4), (-10.2, -7.30), (1.3, -7.30), (3.76, -4.87), (3.76, 4.87), (1.5, 7.1), (1.5, 7.65), (3.76, 9.9), (3.76, 12.6), (2.5, 13.81),
          (-6.15, 13.81), (-6.15, 9.44), (-12.70, 9.44), (-12.70, 7.9), (-10.7, 7.9), (-10.7, 6.9), (-13.05, 4.4)]
# quarter-turns: (x, y, direction from the rail to the fastener in degrees, on a ledge?)
TURNS = [(-HX + 1 + OUT, -3.5, 0, 1), (-HX + 1 + OUT, 3.5, 0, 1), (-7.25, -P.SPINE_Y0 + OUT, 90, 1), (-7.25, P.SPINE_Y0 - OUT, -90, 1),
         (P.CROSS_X[1] + OUT, -4.0, 0, 1), (P.CROSS_X[1] + OUT, 4.0, 0, 1), (3.20, -3.4, 180, 0), (3.20, 3.4, 180, 0),
         (P.XRAIL_X[0] - OUT, 10.75, 180, 1), (-4.5, HY - 1 - OUT, -90, 1)]
# holes in the top wall, only where a fastener sits: brain plate, bumper strikers and cones, gussets, breaker plate, hook supports, shooter feet
TOP_SIDE = {1: (-6.5, -5.5, 5.5, 6.5, -4.5, 4.5, -3.5, -1.5, .5, 2.5), -1: (-6.5, -5.5, 5.5, 6.5, -4.5, 4.5, 1.5, 2.0, 2.5, 3.0, 3.5)}
TOP_SPINE = {1: (-12.25, -11.0, -10.0, -5.5, -3.5, -1.5, 0.0, 2.0), -1: (-12.25, -10.5, -10.0, 1.0, 1.5, 2.0, 2.5)}
TOP_CROSS = {1: (7.375, 10.5, 13.0), -1: (7.5, 8.0, 8.5, 10.0, 11.5, 12.0, 12.5, 13.0)}
TOP_REAR = (-7.5, -6.5, -1.0, 1.0, 6.5, 7.5)


# ---------------------------------------------------------------- 2-D helpers
def rounded(pts, r):
    """Closed wire through pts with true arcs in the corners. r: one radius or one per point; clipped where edges are short."""
    n = len(pts)
    rs = list(r) if isinstance(r, (list, tuple)) else [r] * n
    if sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n)) < 0:
        pts, rs = pts[::-1], rs[::-1]
    cor = []
    for i in range(n):
        a, b, c = pts[i - 1], pts[i], pts[(i + 1) % n]
        u, v = (a[0] - b[0], a[1] - b[1]), (c[0] - b[0], c[1] - b[1])
        lu, lv = hypot(*u), hypot(*v)
        u, v = (u[0] / lu, u[1] / lu), (v[0] / lv, v[1] / lv)
        half = acos(max(-1, min(1, u[0] * v[0] + u[1] * v[1]))) / 2
        t = min(rs[i] / tan(half), .48 * lu, .48 * lv) if rs[i] > 0 and half < pi / 2 - .01 else 0
        if t < 1e-3:
            cor.append((b, None, b))
            continue
        rr, w = t * tan(half), (u[0] + v[0], u[1] + v[1])
        lw, d = hypot(*w), rr / sin(half)
        mid = (b[0] + w[0] / lw * (d - rr), b[1] + w[1] / lw * (d - rr))
        cor.append(((b[0] + u[0] * t, b[1] + u[1] * t), mid, (b[0] + v[0] * t, b[1] + v[1] * t)))

    def V(p):
        return Vector(p[0] * IN, p[1] * IN, 0)
    ed = []
    for i in range(n):
        s, mid, e = cor[i]
        if mid:
            ed.append(Edge.make_three_point_arc(V(s), V(mid), V(e)))
        q = cor[(i + 1) % n][0]
        if hypot(q[0] - e[0], q[1] - e[1]) > 1e-5:
            ed.append(Edge.make_line(V(e), V(q)))
    return Wire(ed)


def circle(x, y, r):
    return Wire([Edge.make_circle(r * IN, Plane(origin=(x * IN, y * IN, 0)))])


def plate(outer, holes, z0, t):
    """Flat part from one outer wire and hole wires: no booleans, so hundreds of holes stay fast."""
    return Solid.extrude(Face(outer, holes), Vector(0, 0, t * IN)).moved(loc(0, 0, z0))


def clip(poly, planes):
    """Convex clipping: keep the part of poly where nx*x + ny*y <= d for every (nx, ny, d)."""
    for nx, ny, d in planes:
        out = []
        for i in range(len(poly)):
            a, b = poly[i], poly[(i + 1) % len(poly)]
            fa, fb = nx * a[0] + ny * a[1] - d, nx * b[0] + ny * b[1] - d
            if fa <= 1e-9:
                out.append(a)
            if (fa < -1e-9 and fb > 1e-9) or (fa > 1e-9 and fb < -1e-9):
                f = fa / (fa - fb)
                out.append((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f))
        poly = out
        if len(poly) < 3:
            return []
    return [p for i, p in enumerate(poly) if hypot(p[0] - poly[i - 1][0], p[1] - poly[i - 1][1]) > 1e-4]


def area(p):
    return abs(sum(p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1] for i in range(len(p)))) / 2


def diamonds(x0, x1, y0, y1, node, dx, dy, min_area=0.55):
    """Diamond grid in a rectangle: ribs run through `node` and cross every dx, dy. Pieces too small to be worth a cut stay solid."""
    rect, out = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], []
    k = hypot(1 / dx, 1 / dy)
    for i in range(-24, 25):
        for j in range(-24, 25):
            if (i + j) % 2 == 0:
                continue
            cx, cy = node[0] + i * dx / 2, node[1] + j * dy / 2          # diamond centers sit between the crossings
            if not (x0 - dx < cx < x1 + dx and y0 - dy < cy < y1 + dy):
                continue
            pl = [(sx / dx, sy / dy, sx * cx / dx + sy * cy / dy + .5 - RIB / 2 * k) for sx in (1, -1) for sy in (1, -1)]
            p = clip(rect, pl)
            if len(p) > 2 and area(p) > min_area:
                out.append(p)
    return out


def warren(x0, x1, y0, y1, n, along="x"):
    """Zigzag truss in a strip: n triangles standing on the lower edge, half ones at the ends."""
    L0, L1, H0, H1 = (x0, x1, y0, y1) if along == "x" else (y0, y1, x0, x1)
    s = (L1 - L0) / (2 * n)
    nodes = [(L0 + i * s, H0 if i % 2 == 0 else H1) for i in range(round(2 * n) + 1)]
    out = []
    for a in nodes:                                      # triangle whose apex is this node, base on the far edge
        base = H1 if a[1] == H0 else H0
        tri = [a, (min(L1, a[0] + s), base), (max(L0, a[0] - s), base)]
        pl = []
        for j in (1, 2):                                 # pull the two rib sides in by half a rib
            b, q = tri[j], tri[3 - j]
            if abs(b[0] - a[0]) < 1e-6:
                continue
            nx, ny = b[1] - a[1], -(b[0] - a[0])
            if nx * (q[0] - a[0]) + ny * (q[1] - a[1]) > 0:
                nx, ny = -nx, -ny
            ln = hypot(nx, ny)
            nx, ny = nx / ln, ny / ln
            pl.append((nx, ny, nx * a[0] + ny * a[1] - RIB / 2))
        p = clip(tri, pl)
        if len(p) > 2 and area(p) > .35:
            out.append(p if along == "x" else [(b, a_) for a_, b in p])
    return out


# ---------------------------------------------------------------- tubes
def near(p, spots):
    return any(hypot(p[0] - x, p[1] - y) < r for x, y, r in spots)


def grid(a, b, off=0.0, skip=()):
    """Multiples of 0.5 (plus off) between a and b, without those within r of a skipped spot (u, r)."""
    us = [k * .5 + off for k in range(-80, 81)]
    return [round(u, 4) for u in us if a - 1e-6 <= u <= b + 1e-6 and all(abs(u - s) > r for s, r in skip)]


def tube(axis, a, b, c, z0, z1, *, side=(), top=(), bores=(), flush=(), cope=(), wide=1.0):
    """2x1x1/8 tube along 'x' or 'y' from a to b, centered on c in the other direction. In its own frame it runs along x.
    side: (u, z) holes through both side walls. top: (u, v) holes in the top wall. bores: (u, z, r) big side holes.
    flush: (u, z, sign) screws countersunk in the outer wall on that side. cope: steer axes whose wheel circle is cut away."""
    w = wide / 2
    s = Box((b - a) * IN, 2 * w * IN, (z1 - z0) * IN)
    s = fillet(s.edges().filter_by(Axis.X), 0.035 * IN) - Box((b - a + 1) * IN, (2 * w - 2 * WALL) * IN, (z1 - z0 - 2 * WALL) * IN)
    s = s.moved(loc((a + b) / 2, 0, (z0 + z1) / 2))
    cut = [Cylinder(r * IN, (2 * w + .5) * IN).moved(loc(u, 0, z, rx=90)) for u, z, r in [(u, z, R10) for u, z in side] + list(bores)]
    cut += [Cylinder(R10 * IN, .4 * IN).moved(loc(u, v, z1)) for u, v in top]
    for u, z, sg in flush:
        cut.append(Cone(0.0, 0.20 * IN, 0.20 * IN).moved(loc(u, sg * (w - .0995), z, rx=-90 * sg)))
        cut.append(Cylinder(R10 * IN, (2 * w + .5) * IN).moved(loc(u, 0, z, rx=90)))
    s = (s - cut if cut else s).moved(loc(c, 0, 0, rz=90) if axis == "y" else loc(0, c, 0))      # 'y': local y -> robot -x
    return s - [Cylinder(COPE_R * IN, 6 * IN).moved(loc(x, y, 2)) for x, y in cope] if cope else s


def side_rail(sy):
    """Along x at y = +/-14. The outer face carries only the two flush joint screws."""
    e, y = HX - RAIL_END, sy * (HY - .5)
    s = tube("x", -e, e, y, Z0, Z1, side=[(x, z) for x in grid(-7.0, 7.0, 0, [(XRX, .62)]) for z in ROWS], top=[(x, 0) for x in TOP_SIDE[sy]],
             flush=[(XRX, z, sy) for z in ENDS], cope=[(x, sy * P.WY) for x in (P.WX, -P.WX)])
    return s - [Cylinder(R10 * IN, 3 * IN).moved(loc(x, y, ZC)) for x in (-9.25, -7.75, 7.75, 9.25)] - [      # module bolts
        Cylinder(R10 * IN, .5 * IN).moved(loc(x, y, Z0)) for x in (P.CONE_X, -P.CONE_X)]                      # cone screws come from below


def rear_rail():
    e = HY - RAIL_END                                    # local y -> robot -x, so the outer (rear) face is local +y
    s = tube("y", -e, e, -HX + .5, Z0, Z1, side=[(y, z) for y in grid(-8.5, 8.5, 0, [(SPY, .72), (-SPY, .72)]) for z in ROWS], top=[(y, 0) for y in TOP_REAR],
             flush=[(sy * SPY, z, 1) for sy in (1, -1) for z in ENDS], cope=[(-P.WX, y) for y in (P.WY, -P.WY)])
    return s - [Cylinder(R10 * IN, 3 * IN).moved(loc(-HX + .5, y, ZC)) for y in (-10.0, -8.5, 8.5, 10.0)]


def front_corner_rail(sy):
    a, b = sorted((sy * P.MOUTH, sy * (HY - RAIL_END)))
    return tube("y", a, b, HX - .5, Z0, Z1, cope=[(P.WX, sy * P.WY)]) - Cylinder(R10 * IN, 3 * IN).moved(loc(HX - .5, sy * 10.0, ZC))


def spine_rail(sy):
    bores = [(x, z, PASS_R) for x, z in SPINE_PASS[sy]] + [(x, z, ACCESS_R) for x, z in SPINE_ACCESS[sy]] + [(x, z, .133) for x, z in SPINE_POST[sy]]
    ledge = [(-7.25 + d, ROWS[0]) for d in (-.5, .5)]                                                  # rivets of the fastener ledge
    keep = [(x, z, r + .19) for x, z, r in bores] + ([(*SPINE_NOTCH, .56)] if sy < 0 else []) + [(x, z, .3) for x, z in ledge + [(1.2, ROWS[0])]]
    side = [(x, z) for x in grid(-11.5, 2.0) for z in ROWS if not near((x, z), keep) and not (abs(x - CTX) < 1.12 and z < 3.0)]
    side += [(x, z) for x in (P.SPINE_X[0] + .5, P.SPINE_X[1] - .5) for z in ENDS]                     # into the plugs
    side += [(CTX + d, Z0 + .5) for d in (-.5, .5)] + ledge                                            # center cross tube screws
    top = [(x, 0) for x in TOP_SPINE[sy]]
    s = tube("x", *P.SPINE_X, sy * SPY, Z0, Z1, side=side, top=top, bores=bores)
    if sy < 0:                                           # open slot for the hood motor shaft
        x, z = SPINE_NOTCH
        s = s - [Cylinder(ACCESS_R * IN, 1.5 * IN).moved(loc(x, sy * SPY, z, rx=90)), box(x - ACCESS_R, x + ACCESS_R, sy * SPY - .75, sy * SPY + .75, z, Z1 + .5)]
    return s


def cross_rail(sy):
    a, b = sorted((sy * P.SPINE_Y0, sy * (HY - 1)))
    keep = [(sy * y, z, PASS_R + .20) for y, z in P.XPASS]
    side = [(y, z) for y in grid(a, b, .25) if 8.2 < abs(y) < 12.4 for z in ROWS if not near((y, z), keep)]
    side += [(sy * y, z) for y in (SPY, HY - 1.5) for z in ENDS]                                       # spine joint, side rail plug
    return tube("y", a, b, XRX, Z0, Z1, side=side, top=[(sy * y, 0) for y in TOP_CROSS[sy]], bores=[(sy * y, z, PASS_R) for y, z in P.XPASS])


def cross_tube():
    return tube("y", -P.SPINE_Y0, P.SPINE_Y0, CTX, Z0, Z0 + 1, side=[(y, Z0 + .5) for y in grid(-5.5, 5.5)] + [(sy * 6.3, Z0 + .5) for sy in (1, -1)],
                top=[(y, x) for y in (-6.5, 6.5) for x in (-.5, .5)], wide=2.0)      # shooter feet


PLUG = "tubeplug_2x1_gray"


def gray_plug():
    """The vendor file shows the plug in light blue; the part is bare aluminum. Recolored copy of the library mesh, made on first use."""
    src, out = COTS / "tubeplug_2x1_125.npz", COTS / f"{PLUG}.npz"
    if not out.exists() or not out.with_suffix(".json").exists():
        meta = json.loads(src.with_suffix(".json").read_text(encoding="utf8"))
        meta.update(key=PLUG, bodies=[dict(b, rgb=[.78, .79, .80]) for b in meta["bodies"]])
        out.with_suffix(".json").write_text(json.dumps(meta), encoding="utf8")
        out.write_bytes(src.read_bytes())
    return Cots(PLUG, step="tubeplug_2x1_125")


@lru_cache(None)
def scalloped_plug(sy):
    """WCP-0374 in the outer end of a cross rail, filed out where the wire hole passes. Robot frame."""
    y0, y1, z = HY - 1.75, HY - 1.0, ZC
    s = box(XRX - .3675, XRX + .3675, y0, y1, z - .8675, z + .8675)
    s = chamfer(s.edges().filter_by(Axis.Y), .04 * IN)
    cut = [Cylinder(.0795 * IN, IN).moved(loc(XRX, HY - 1.5, z + d, ry=90)) for d in (-.5, 0, .5)]
    cut += [cyl(.0795, 3).moved(loc(XRX, HY - 1.5, z - 1.5))] + [Cylinder(.0795 * IN, .4 * IN).moved(loc(XRX, y1, z + d, rx=90)) for d in (-.5, 0, .5)]
    s = s - cut - [Cylinder((PASS_R + .01) * IN, 2 * IN).moved(loc(XRX, y, zz, ry=90)) for y, zz in P.XPASS]
    return s if sy > 0 else s.mirror(Plane.XZ)


@lru_cache(None)
def tube_end_block(sy):
    """Plug for the flat center tube, cut from bar: the shooter foot screws at |y| 6.5 miss the tapped holes of a WCP plug by 1/8 in.
    The foot holes are tapped 1/4 deep, because the spine joint screws cross 0.03 below their tips. Robot frame."""
    y1, z = P.SPINE_Y0, Z0 + .5
    s = box(CTX - .8675, CTX + .8675, y1 - .75, y1, z - .3675, z + .3675)
    s = chamfer(s.edges().filter_by(Axis.Y), .04 * IN)
    s = s - [cyl(.0795, .3).moved(loc(CTX + d, 6.5, z + .3675 - .25)) for d in (-.5, .5)]
    s = s - [Cylinder(.0795 * IN, 2 * IN).moved(loc(CTX + d, y1, z, rx=90)) for d in (-.5, .5)] - [Cylinder(.0795 * IN, 2.5 * IN).moved(loc(CTX, 6.3, z, ry=90))]
    return s if sy > 0 else s.mirror(Plane.XZ)


def plug_at(p, inward, two_inch):
    """WCP-0374: vendor +Y points from the tube end into the tube, vendor X along the 2 in side."""
    return Plane(origin=[c * IN for c in p], x_dir=two_inch, z_dir=Vector(*two_inch).cross(Vector(*inward))).location


# ---------------------------------------------------------------- belly pan
def pan_outline():
    yn, xr, xf = HY - P.MOD_Y - .06, -HX + P.MOD_X + .06, HX - P.MOD_X - .17      # module notches; the front ones clear the rolled X60s
    lx, ly = -HX + 1.05, 8.19                                                      # the untrimmed rear plate legs reach further in
    w = WINDOW
    return [(-HX, -ly), (lx, -ly), (lx, -yn), (xr, -yn), (xr, -HY), (xf, -HY), (xf, -P.MOUTH), (P.XRAIL_X[1], -P.MOUTH),
            (P.XRAIL_X[1], P.MOUTH), (xf, P.MOUTH), (xf, HY), (w[10][0], HY)] + w[10::-1] + w[:12:-1] + [(lx, ly), (-HX, ly)]


def pan_pockets():
    s1 = P.SPINE_Y1 + .15                                  # solid band past the spine rail
    out = diamonds(-5.95, 3.05, -10.1, -s1, (-5.95, -s1), 2.25, 10.1 - s1)                               # row between spine and battery
    out += warren(1.65, 3.05, -13.35, -10.35, .5, "y")                                                   # ahead of the battery
    out += warren(-12.40, -6.50, -9.14, -s1, 2.5)                                                        # beside the rear right module
    for sy in (1, -1):
        out += [[(x, sy * y) for x, y in p] for p in warren(4.45, 5.80, 9.80, 13.35, 1, "y")]            # front ears
    return out


# pan fasteners: robot (x, y) of each head. Flush 10-32 where a tube plug sits above, rivets elsewhere.
RV_SPINE = [(x, -7.62) for x in (-11, -9, -7, -5, -3, -1, 1)] + [(-11.15, SPY)]
RV_CROSS = [(XRX, -y) for y in (8.5, 10.5, 12.5)] + [(3.98, y) for y in (8.5, 10.5, 12.4)]
RV_REAR = [(-HX + .5, y) for y in (-7.5, -6.35, 6.35, 7.5)]
RV_BAR = [(3.98, y) for y in (-6.4, -5.2, -3.4, -1.1, 1.1, 3.4, 5.2, 6.4)]
FLUSH = [(x, sy * SPY) for x in (P.SPINE_X[0] + .5, P.SPINE_X[1] - .5, XRX) for sy in (1, -1)]
TRAY = [(-5.4, -9.98), (.55, -9.98)]                       # flush screws of the battery tray, from below
SKID_Y = (-5.0, -2.5, 2.5, 5.0)
SKID_X = -HX + .36                                         # rear skid center line
SIDE_SKID = [(x, sy * 14.2) for sy in (1, -1) for x in (-5, -3, -1, 1, 3, 5)]


def csk(x, y, z):
    """Countersink for a flush 10-32 head whose face is at z, seen from below, plus its clearance hole."""
    return [Cone(.20 * IN, 0, .20 * IN).moved(loc(x, y, z + .0995)), cyl(R10, 1).moved(loc(x, y, z - .3))]


@lru_cache(None)
def belly_pan():
    fast = RV_SPINE + RV_CROSS + RV_REAR + RV_BAR
    holes = [circle(x, y, .098) for x, y in fast] + [circle(x, y, R10) for x, y in CONES + SIDE_SKID + [(SKID_X, y) for y in SKID_Y]]
    holes += [rounded(p, .16) for p in pan_pockets()]
    s = plate(rounded(pan_outline(), .19), holes, P.PAN_Z0, P.PAN_T) + [cyl(.36, P.PAN_T).moved(loc(x, y, P.PAN_Z0)) for x, y in TRAY]
    return s - [c for x, y in FLUSH + TRAY for c in csk(x, y, P.PAN_Z0)]


# ---------------------------------------------------------------- under cover
def turn_at(x, y, a, z):
    return loc(x, y, z, rz=a)


def flange_wire(g=0.0):
    """Outline of the fastener flange, long side across the rail direction: local X points away from the rail."""
    a, b = .14 + g, .38 + g                                # radii at the rivets and in the middle
    k = acos((b - a) / .5)
    c, q = cos(k), sin(k)
    pts = [(q * b, c * b), (q * a, .5 + c * a), (0, .5 + a), (-q * a, .5 + c * a), (-q * b, c * b), (-b, 0),
           (-q * b, -c * b), (-q * a, -.5 - c * a), (0, -.5 - a), (q * a, -.5 - c * a), (q * b, -c * b), (b, 0)]
    V = [Vector(u * IN, v * IN, 0) for u, v in pts]
    arc = Edge.make_three_point_arc
    return Wire([Edge.make_line(V[0], V[1]), arc(V[1], V[2], V[3]), Edge.make_line(V[3], V[4]), arc(V[4], V[5], V[6]), Edge.make_line(V[6], V[7]),
                 arc(V[7], V[8], V[9]), Edge.make_line(V[9], V[10]), arc(V[10], V[11], V[0])])


RIV_D = [(sx * .34, sy * .84) for sx in (1, -1) for sy in (1, -1)]      # doubler to sheet


def inset(g):
    """The window moved in by g on every side."""
    w, n, out = WINDOW, len(WINDOW), []
    for i in range(n):
        a, b, c = w[i - 1], w[i], w[(i + 1) % n]
        n1, n2 = [(-(q[1] - p[1]) / hypot(q[0] - p[0], q[1] - p[1]), (q[0] - p[0]) / hypot(q[0] - p[0], q[1] - p[1])) for p, q in ((a, b), (b, c))]
        k = g / (1 + n1[0] * n2[0] + n1[1] * n2[1])
        out.append((b[0] + k * (n1[0] + n2[0]), b[1] + k * (n1[1] + n2[1])))
    return out


@lru_cache(None)
def under_cover():
    """One flat sheet that fills the window. The fastener flanges sit inside its thickness, so the underside is smooth."""
    holes = [flange_wire(.03).moved(turn_at(x, y, a, 0)) for x, y, a, _ in TURNS]
    s = plate(rounded(inset(GAP), .25), holes, CV0, SHEET)
    low = [e for e in s.edges() if abs(e.center().Z - CV0 * IN) < .01 and e.length > .6 * IN and all(hypot(e.center().X / IN - x, e.center().Y / IN - y) > .8 for x, y, *_ in TURNS)]
    s = chamfer(low, .05 * IN)
    return s - [q.moved(turn_at(x, y, a, CV0)) for x, y, a, _ in TURNS for u, v in RIV_D for q in (cyl(.064, .3).moved(loc(u, v, -.1)), Cone(.11 * IN, 0, .11 * IN).moved(loc(u, v, .055)))]


@lru_cache(None)
def doubler():
    s = fillet(Box(1.02 * IN, 1.96 * IN, DBL * IN, align=(Align.CENTER, Align.CENTER, Align.MIN)).edges().filter_by(Axis.Z), .12 * IN)
    return s - cyl(.315, 1).moved(loc(0, 0, -.3)) - [cyl(.064, 1).moved(loc(u, v, -.3)) for u, v in RIV_D + [(0, .5), (0, -.5)]]


@lru_cache(None)
def quarter_turn():
    """Self-ejecting quarter-turn, locked. z = 0 is the top of its flange. Sizes scaled from the vendor photo."""
    fl = Solid.extrude(Face(flange_wire(), [circle(0, 0, .27)]), Vector(0, 0, .05 * IN)).moved(loc(0, 0, -.05)) - [cyl(.064, 1).moved(loc(0, v, -.5)) for v in (.5, -.5)]
    fl = fl + cyl(.305, .13, .27).moved(loc(0, 0, -.05)) + cyl(.29, .035, .17).moved(loc(0, 0, .055))
    head = cyl(.255, .055).moved(loc(0, 0, -.105)) + cyl(.156, .49).moved(loc(0, 0, -.06)) - extrude(hexagon(.1875), .16 * IN).moved(loc(0, 0, -.11))
    head = head - box(-.04, .04, -.3, .3, .30, .5) - [Cylinder(.05 * IN, IN, rotation=(90, 0, 0)).moved(loc(0, 0, .27))]
    ring = [cyl(.22, .05, .175).moved(loc(0, 0, -.045))]        # eject spring, squeezed flat
    riv = [cyl(.11, .03).moved(loc(0, v, -.08)) + cyl(.062, .16).moved(loc(0, v, -.06)) for v in (.5, -.5)]
    return fl, head, ring, riv


@lru_cache(None)
def ledge():
    """1 x 1 x 1/8 angle, 1.4 long, riveted to a rail: heel at the rail face, foot pointing along +x. z as in the robot."""
    s = box(0, 1, -.7, .7, LEDGE, LEDGE + .125) + box(0, .125, -.7, .7, LEDGE, 2.56)
    heel = [e for e in s.edges().filter_by(Axis.Y) if abs(e.center().X - .125 * IN) < .1 and abs(e.center().Z - (LEDGE + .125) * IN) < .1]
    s = fillet(heel, .09 * IN)
    s = fillet([e for e in s.edges().filter_by(Axis.Z) if e.center().X > .9 * IN] + [e for e in s.edges().filter_by(Axis.X) if e.center().Z > 2.5 * IN], .18 * IN)
    return s - [cyl(.315, 1).moved(loc(OUT, 0, 1.5))] - [cyl(.064, 1).moved(loc(OUT, v, 1.5)) for v in (.5, -.5)] - [Cylinder(.098 * IN, .6 * IN).moved(loc(0, v, ROWS[0], ry=90)) for v in (.5, -.5)]


@lru_cache(None)
def receptacle():
    """Bent wire spring and its two 1/8 rivets; z = 0 is the face it is riveted to."""
    # flat-sided wire (8-gon) and rings: a few hundred triangles each in the viewer
    P_ = [(0, -.40, .032), (0, -.30, .032), (0, -.24, .09), (0, -.21, .17), (0, -.16, .20), (0, .16, .20), (0, .21, .17), (0, .24, .09), (0, .30, .032), (0, .40, .032)]
    out = []
    for a, b in zip(P_, P_[1:]):
        v = [b[i] - a[i] for i in range(3)]
        ln = hypot(*v)
        out.append(extrude(RegularPolygon(.031 * IN, 8), (ln + .012) * IN).moved(Plane(origin=[(c - .006 * q / ln) * IN for c, q in zip(a, v)], z_dir=v).location))
    out += [(extrude(RegularPolygon(.131 * IN, 12) - RegularPolygon(.069 * IN, 12), .058 * IN)).moved(loc(0, v, .003)) for v in (.5, -.5)]
    return out, [extrude(RegularPolygon(.115 * IN, 12), .035 * IN).moved(loc(0, v, .063)) + extrude(RegularPolygon(.062 * IN, 8), .28 * IN).moved(loc(0, v, -.215)) for v in (.5, -.5)]


@lru_cache(None)
def front_tie():
    """1/4 x 1-3/8 bar between the two spine joints: closes the open front edge and holds the two front receptacles in pockets."""
    y1, y2 = 5.38, 6.85
    o = [(2.82, -y1), (3.50, -y1), (3.50, -y2), (4.18, -y2), (4.18, y2), (3.50, y2), (3.50, y1), (2.82, y1)]
    s = plate(rounded(o, [.2, .12, .12, .12, .12, .12, .12, .2]), [circle(x, y, .098) for x, y in RV_BAR], Z0, .25)
    ribs = [fillet(box(2.4, 3.38, sy * 1.93 - .22, sy * 1.93 + .22, 1, 3).edges().filter_by(Axis.Z), .12 * IN) for sy in (1, -1)]                    # lane floor keel ribs
    s = s - ribs
    for x, y, a, on in TURNS:
        if not on:
            pocket = fillet(box(x - .45, x + .45, y - .72, y + .72, LEDGE + .125, 3).edges().filter_by(Axis.Z), .15 * IN)
            s = s - pocket - box(2, 3.74, y - 1.0, y + 1.0, 1, LEDGE) - [cyl(.315, 1).moved(loc(x, y, 1.5))] - [cyl(.064, 1).moved(loc(x, y + v, 1.5)) for v in (.5, -.5)]
    return s


@lru_cache(None)
def keel():
    """1 x 1/2 x 1/8 channel, open upward, from the rear rail to the center tube. The cover rests on it beside the roller motor."""
    x0, x1 = -HX + 1.01, P.CROSS_X[0] - .01
    s = box(x0, x1, KY - .5, KY + .5, Z0, Z0 + .5) - box(x0 - 1, x1 + 1, KY - .375, KY + .375, Z0 + .125, 3)
    s = s - box(-2.7, x1 + 1, 0, 4, Z0 + .375, 3)                      # lower beside the crossing loom
    return s - [cyl(.098, 1).moved(loc(x, KY, 1.5)) for x in (x0 + .5, x1 - .5)]


@lru_cache(None)
def keel_clip():
    """1 x 1 x 1/8 angle, 0.70 wide: heel at the rail face, foot along +x inside the keel."""
    z = Z0 + .13
    s = box(.01, .95, -.35, .35, z, z + .125) + box(0, .125, -.35, .35, z, 2.55)
    s = fillet([e for e in s.edges().filter_by(Axis.Y) if abs(e.center().X - .125 * IN) < .1 and abs(e.center().Z - (z + .125) * IN) < .1], .09 * IN)
    return s - [cyl(.098, 1).moved(loc(.51, 0, 1.5)), Cylinder(.098 * IN, .6 * IN).moved(loc(0, 0, ROWS[0], ry=90))]


@lru_cache(None)
def pan_text():
    """The name under the battery, read from below: a shallow engraving filled with black paint."""
    return extrude(Text(P.TEAM, 1.05 * IN, font_style=FontStyle.BOLD), .012 * IN).mirror(Plane.YZ).moved(loc(-2.35, -11.85, P.PAN_Z0 - .010))


# ---------------------------------------------------------------- gussets, angles, skids
def gusset_spine():
    """Right spine to right cross rail, on top."""
    o = [(4.2, -6.875), (0.75, -6.875), (0.75, -7.875), (2.55, -7.875), (3.2, -8.45), (3.2, -9.0), (4.2, -9.0)]
    rv = [(1.0, -SPY), (1.5, -SPY), (2.0, -SPY), (2.5, -SPY), (XRX, -7.5), (XRX, -8.0), (XRX, -8.5)]
    return plate(rounded(o, [.2, .2, .2, .3, .3, .2, .2]), [circle(x, y, .098) for x, y in rv], Z1, .125), rv


def gusset_side():
    """Right cross rail to right side rail, on top; stops short of the bumper cone at x 4.5."""
    o = [(4.2, -10.9), (4.2, -13.46), (3.74, -13.46), (3.74, -14.5), (1.25, -14.5), (1.25, -13.5), (2.55, -13.5), (3.2, -12.85), (3.2, -10.9)]
    rv = [(XRX, -y) for y in (11.5, 12.0, 12.5, 13.0)] + [(x, -14.0) for x in (1.5, 2.0, 2.5, 3.0, 3.5)]
    return plate(rounded(o, [.2, .12, .12, .2, .2, .2, .3, .3, .2]), [circle(x, y, .098) for x, y in rv], Z1, .125), rv


ANG_Z = (Z0 + .25, Z1 - .25)                             # rear corner angles, 1.5 tall


@lru_cache(None)
def corner_angle():
    """1 x 1 x 1/8 angle in the corner of two faces: heel at the origin, legs along +x and +y, z as in the robot."""
    s = extrude(Polygon(*[(x * IN, y * IN) for x, y in ((0, 0), (1, 0), (1, .125), (.125, .125), (.125, 1), (0, 1))], align=None), (ANG_Z[1] - ANG_Z[0]) * IN)
    heel = [e for e in s.edges().filter_by(Axis.Z) if abs(e.center().X - .125 * IN) < .1 and abs(e.center().Y - .125 * IN) < .1]
    s = fillet(heel, .1 * IN).moved(loc(0, 0, ANG_Z[0]))
    return s - [Cylinder(R10 * IN, .6 * IN).moved(loc(.5, 0, z, rx=90)) for z in ENDS] - [Cylinder(R10 * IN, .6 * IN).moved(loc(0, .625, z, ry=90)) for z in ENDS]


@lru_cache(None)
def tube_angle():
    """1 x 1 x 1/8 angle in the corner of center tube and spine rail (left): heel at the origin, long leg along -y, short leg along +x."""
    s = box(0, .125, -1, 0, 1.87, 2.63) + box(0, .60, -.125, 0, 1.87, 2.63)
    s = fillet([e for e in s.edges().filter_by(Axis.Z) if abs(e.center().X - .125 * IN) < .1 and abs(e.center().Y + .125 * IN) < .1], .09 * IN)
    return s - [Cylinder(R10 * IN, .6 * IN).moved(loc(0, 6.3 - P.SPINE_Y0, ROWS[0], ry=90)), Cylinder(.098 * IN, .6 * IN).moved(loc(.40, 0, ROWS[0], rx=90))]


def skid(x0, x1, y0, y1, screws, ends):
    """1/4 UHMW strip under the pan, 1/16 below the MK5n plates so it touches first. ends: the edges with a ramp."""
    z = P.PAN_Z0 - .25
    s = box(x0, x1, y0, y1, z, P.PAN_Z0)
    s = chamfer([e for e in s.edges() if abs(e.center().Z - z * IN) < .01 and e.length > .3 * IN], .10 * IN)
    s = chamfer([e for e in s.edges().filter_by(ends) if abs(e.center().Z - z * IN) < .01], .08 * IN) if ends else s
    return s - [c for x, y in screws for c in csk(x, y, z)]


@lru_cache(None)
def rear_skid():
    return skid(-HX + .05, -HX + .67, -6.0, 6.0, [(SKID_X, y) for y in SKID_Y], None)


@lru_cache(None)
def side_skid(sy):
    """Keeps the crest of a ramp off the under cover: together with the module plates and end skids it closes the ring."""
    y0, y1 = sorted((sy * 13.84, sy * 14.46))
    s = skid(-5.95, 5.75, y0, y1, [p for p in SIDE_SKID if p[1] * sy > 0], None)
    return s - [cyl(.22, 1).moved(loc(x, sy * 14.0, 1)) for x in (P.CONE_X, -P.CONE_X)]


@lru_cache(None)
def front_skid(sy):
    """1/8 UHMW shoe under the leading edge of each front module plate."""
    z, y0, y1 = 1.4375, 9.56, 14.24
    sk = Polygon(*[(x * IN, sy * y * IN) for x, y in ((12.80, y0), (13.73, y0), (13.73, y1), (12.80, y1))], align=None) - Circle(2.45 * IN).moved(loc(P.WX, sy * P.WY))
    s = extrude(sk, .125 * IN).moved(loc(0, 0, z - .125))
    return chamfer([e for e in s.edges().filter_by(Axis.Y) if e.center().X > 13.7 * IN and e.center().Z < (z - .06) * IN], .09 * IN)


def build():
    m = Model("Chassis")
    black, clear = "6061, black anodize", "6061, clear anodize"
    mod = ("MK5n module", "Tube plug", "Cone", "Bumper", "Corner block")
    sides = {1: "L", -1: "R"}
    # ------------------------------------------------ rails
    for sy, S in sides.items():
        m.add(f"Side rail {S}", side_rail(sy), asm="Frame rails", mat=black, fits=mod, note="6061-T6 2x1x1/8, 19.00 long, ends coped R 2.42 for the wheels. Clamped between the MK5n plates.")
        m.add(f"Spine rail {S}", spine_rail(sy), asm="Frame rails", mat=black, fits=("Tube plug",), note="6061-T6 2x1x1/8. Large holes pass the wire bundles; the 0.70 holes clear motor shafts and take an Allen key.")
        m.add(f"Outer cross rail {S}", cross_rail(sy), asm="Frame rails", mat=black, fits=("Tube plug",), note="6061-T6 2x1x1/8, 6.63 long.")
        m.add(f"Front corner rail {S}", front_corner_rail(sy), asm="Frame rails", mat=black, fits=mod, note="6061-T6 2x1x1/8 stub in the front module leg, 0.75 long around its plug. The mouth plate bolts into the plug.")
    m.add("Rear rail", rear_rail(), asm="Frame rails", mat=black, fits=mod, note="6061-T6 2x1x1/8, 20.50 long, ends coped R 2.42 for the wheels.")
    m.add("Center cross tube", cross_tube(), asm="Frame rails", mat=black, fits=("Tube plug",), note="6061-T6 2x1x1/8 laid flat under the lane. Carries the box plates.")
    # ------------------------------------------------ tube plugs
    X, Y, Z, h = (1, 0, 0), (0, 1, 0), (0, 0, 1), .375

    def neg(v):
        return tuple(-c for c in v)
    plugs = []
    for sy in (1, -1):
        d = Y if sy > 0 else neg(Y)
        plugs += [((P.SPINE_X[0] + h, sy * SPY, ZC), X, Z), ((P.SPINE_X[1] - h, sy * SPY, ZC), neg(X), Z),
                  ((XRX, sy * (P.SPINE_Y0 + h), ZC), d, Z),
                  ((HX - .5, sy * (P.MOUTH + h), ZC), d, Z)]
    m.add("Tube plug", gray_plug(), [plug_at(*p) for p in plugs], "Tube plugs", pn=PN["plug"][0], vendor=PN["plug"][1], lb=.063,
          fits=("rail", "Center cross tube", "MK5n module"), note="10-32 tapped on every face; makes each butt joint bolt together.")
    for sy, S in sides.items():
        m.add(f"Tube plug, scalloped {S}", scalloped_plug(sy), asm="Tube plugs", mat="6061, bare", pn=PN["plug"][0], vendor=PN["plug"][1], lb=.060, fits=("rail",),
              note="Same plug, filed out where the wire hole passes.")
        m.add(f"Center tube end block {S}", tube_end_block(sy), asm="Tube plugs", mat="6061, bare", fits=("Center cross tube",), note="Holds the spine joint screws and the shooter foot screws.")
    # ------------------------------------------------ belly pan ring, tie, keel
    U = "Belly pan"
    m.add("Belly pan", [Body(belly_pan()), Body(pan_text(), None, "Black plastic")], asm=U, mat=clear, explode=(0, 0, -8), note="1/8 in 6061-T6, one routed sheet: solid under the battery, knee gussets at the frame joints, open under everything that needs service.")
    m.add("Front tie", front_tie(), asm=U, mat=clear, explode=(0, 0, -5), fits=("Belly pan",), note="1/4 in 6061 bar between the spine joints. Replaces the pan as the front crossbar and holds two receptacles.")
    m.add("Center keel", keel(), asm=U, mat=clear, explode=(0, 0, -4), fits=("Keel clip",), note="1 x 1/2 x 1/8 channel, rear rail to center tube. Backs the under cover beside the roller motor.")
    kc = keel_clip()
    m.add("Keel clip", kc, [loc(-HX + 1, KY, 0), loc(P.CROSS_X[0], KY, 0, rz=180)], U, mat=clear, explode=(0, 0, -3), fits=("Center keel",), note="1 x 1 x 1/8 angle, 0.70 wide.")
    lg = [t for t in TURNS if t[3]]
    m.add("Fastener ledge", ledge(), [loc(x - OUT * cos(a * pi / 180), y - OUT * sin(a * pi / 180), 0, rz=a) for x, y, a, _ in lg], U, mat=clear, explode=(0, 0, -3), note="1 x 1 x 1/8 angle, 1.40 long, two rivets. Holds one receptacle spring.")
    sp, rs = receptacle()
    seats = [turn_at(x, y, a, LEDGE + .125) for x, y, a, _ in TURNS]
    m.add("Receptacle springs", [Body(many(Compound(children=sp), seats), None, "Steel, zinc"), Body(many(Compound(children=rs), seats), None, "Steel, zinc")], asm=U, mat="Steel, zinc", pn="TMR-2990K (springs)", vendor="Tim McAmis",
          lb=.008 * len(seats), qty=len(seats), explode=(0, 0, -2), collide=False, note="Wire springs of the quarter-turn kit, riveted to the ledges and the front tie. They stay on the robot.")
    tape = [box(-13.0, -12.77, -4.2, 4.2, CV1, Z0), box(-10.1, 1.2, -7.24, -6.9, CV1, Z0), box(-10.6, 1.4, 6.9, 7.85, CV1, Z0), box(3.22, 3.48, 9.95, 12.55, CV1, Z0), box(-6.0, 2.4, 13.52, 13.76, CV1, Z0),
            box(P.CROSS_X[0] + .03, P.CROSS_X[1] - .03, -6.8, 6.8, CV1, Z0), box(-12.7, -1.25, KY - .45, KY + .45, CV1, Z0)]
    m.add("Edge seal tape", Compound(children=tape), asm=U, mat="Black plastic", pn="Neoprene tape, 1/32 in", vendor="McMaster-Carr", explode=(0, 0, -9), collide=False, note="On the rails, not on the cover. Keeps carpet fuzz out and stops rattles.")
    # ------------------------------------------------ under cover: everything here drops off together
    uc = dict(group="undercover", explode=(0, 0, -16))
    m.add("Under cover", under_cover(), asm=U, mat="Polycarbonate, clear", fits=("Fastener doubler",), **uc,
          note="0.118 in clear polycarbonate, one piece. Ten captive quarter-turns, about 20 s to remove. Nothing is mounted on it or tied to it.")
    m.add("Cover edge stripe", plate(rounded(inset(GAP + .02), .25), [rounded(inset(GAP + .32), .15)], CV1 + .002, .008), asm=U, mat="White vinyl", color=(.62, .035, .045), pn="Red vinyl tape, 5/16 in", vendor="McMaster-Carr", collide=False, **uc,
          note="On the inside face, so it cannot wear off. Makes the clear sheet easy to see when it is off, and shows from below that it is on.")
    m.add("Fastener doubler", doubler(), [turn_at(x, y, a, CV1) for x, y, a, _ in TURNS], U, mat=clear, fits=("Under cover",), **uc, note="1/16 in 6061 on the inside of the cover: carries the fastener so its flange stays inside the sheet.")
    fl, hd, ring, rv8 = quarter_turn()
    tz = [turn_at(x, y, a, CV1) for x, y, a, _ in TURNS]
    m.add("Fastener flanges", [Body(many(fl, tz), None, "Steel, black oxide"), Body(many(Compound(children=ring), tz), None, "Steel, zinc"), Body(many(Compound(children=rv8), tz), None, "6061, bare")], asm=U, mat="Steel, black oxide", pn="TMR-2990K (flanges)", vendor="Tim McAmis", lb=.012 * len(TURNS), qty=len(TURNS),
          collide=False, **uc, note="Riveted to the doublers; keep the fasteners captive and inside the thickness of the sheet.")
    m.add("Under cover quarter-turns", [Body(many(hd, tz), None, "Steel, black oxide")],
          asm=U, mat="Steel, black oxide", pn="TMR-2990K", vendor="Tim McAmis", lb=.018 * len(TURNS), qty=len(TURNS), collide=False, **uc,
          note="5/16 in self-ejecting Allen-head quarter-turns, 0.500 grip code, kit of 10. Captive, flush with the underside. Part number checked on the vendor page; head size, weight and fit to our 0.24 in stack are estimates: check with one in hand.")
    dr = cyl(.105, .02).moved(loc(0, 0, .002)) + cyl(.062, .22).moved(loc(0, 0, .01))
    m.add("Doubler rivets", many(dr, [turn_at(x, y, a, CV0) * loc(u, v, 0) for x, y, a, _ in TURNS for u, v in RIV_D]), asm=U, mat="6061, bare", pn="1/8 in countersunk rivet", vendor="McMaster-Carr", lb=.0012 * 4 * len(TURNS), qty=4 * len(TURNS), collide=False, **uc)
    # ------------------------------------------------ skids
    m.add("Rear skid", rear_skid(), asm="Skids", mat="UHMW", explode=(0, 0, -11), note="1/4 in UHMW, stands 1/16 below the module plates so the ramp crest rides on plastic.")
    for sy, S in sides.items():
        m.add(f"Side skid {S}", side_skid(sy), asm="Skids", mat="UHMW", explode=(0, sy * 2, -11), note="1/4 in UHMW under the side rail. Carries the robot over a ramp crest, so the crest cannot press on the under cover.")
    for sy, S in sides.items():
        m.add(f"Front skid {S}", front_skid(sy), asm="Skids", mat="UHMW", explode=(14.5, sy * 11, -1), fits=("MK5n module",), note="1/8 UHMW shoe with a ramped leading edge, bonded with VHB tape.")
    # ------------------------------------------------ gussets
    (g1, r1), (g2, r2), ang = gusset_spine(), gusset_side(), corner_angle()
    m.add("Gusset, spine to cross rail", g1, asm="Gussets", mat=clear, explode=(0, 0, 2.5))
    m.add("Gusset, cross to side rail", g2, asm="Gussets", mat=clear, explode=(0, 0, 2.5))
    m.add("Rear corner angle L", ang, loc(-HX + 1, P.SPINE_Y1, 0), "Gussets", mat=clear, explode=(2, 2.5, 0), note="1 x 1 x 1/8 angle, 1.50 tall.")
    m.add("Rear corner angle R", ang.mirror(Plane.XZ), loc(-HX + 1, -P.SPINE_Y1, 0), "Gussets", mat=clear, explode=(2, -2.5, 0), note="1 x 1 x 1/8 angle, 1.50 tall.")
    ta = tube_angle()
    m.add("Center tube angle L", ta, loc(P.CROSS_X[1], P.SPINE_Y0, 0), "Gussets", mat=clear, explode=(2, 0, 1), note="1 x 1 x 1/8 angle, 0.76 tall. Takes over from the pan rivets that used to hold this joint.")
    m.add("Center tube angle R", ta.mirror(Plane.XZ), loc(P.CROSS_X[1], -P.SPINE_Y0, 0), "Gussets", mat=clear, explode=(2, 0, 1), note="1 x 1 x 1/8 angle, 0.76 tall.")
    # ------------------------------------------------ hardware
    HW, rv = "Frame Hardware", rivet()

    def dn(x, y, z):
        return loc(x, y, z, rx=180)

    def rivets(name, spots, ex):
        m.add(name, many(rv, spots), asm=HW, mat="Steel, black oxide", pn=PN["rivet"][0], vendor=PN["rivet"][1], lb=PN["rivet"][2] * len(spots), qty=len(spots), explode=ex, collide=False)
    for name, pts in (("Pan rivets, spine rails", RV_SPINE), ("Pan rivets, cross rails", RV_CROSS), ("Pan rivets, rear rail", RV_REAR), ("Pan rivets, front tie", RV_BAR)):
        rivets(name, [dn(x, y, P.PAN_Z0) for x, y in pts], (0, 0, -10))
    out = [turn_at(x, y, a, 0) * loc(.125 - OUT, v, ROWS[0], ry=90) for x, y, a, _ in lg for v in (.5, -.5)]
    out += [loc(-HX + 1.125, KY, ROWS[0], ry=90), loc(P.CROSS_X[0] - .125, KY, ROWS[0], ry=-90)] + [loc(P.CROSS_X[1] + .40, sy * (P.SPINE_Y0 - .125), ROWS[0], rx=90 * sy) for sy in (1, -1)]
    rivets("Ledge, keel and angle rivets", out + [dn(x, KY, Z0) for x in (-HX + 1.51, P.CROSS_X[0] - .51)], (0, 0, -3))
    rivets("Gusset rivets", [loc(x, y, Z1 + .125) for x, y in r1 + r2], (0, 0, 4.5))

    def screws(where, size, head, spots, lb, ex):
        kind = {"fhcs": "flat head", "bhcs": "button head"}[head]
        m.add(f"10-32 x {size:g} {kind}, {where}", many(screw("10-32", size, head), spots), asm=HW, mat="Steel, black oxide", pn=f"10-32 x {size:g} {kind}", vendor="McMaster-Carr",
              lb=lb * len(spots), qty=len(spots), explode=ex, collide=False)
    screws("rear joints", 1.5, "fhcs", [loc(-HX, sy * SPY, z, ry=-90) for sy in (1, -1) for z in ENDS], .010, (-3, 0, 0))
    fx = [loc(P.XRAIL_X[1], sy * SPY, z, ry=90) for sy in (1, -1) for z in ENDS]
    screws("spine front joints", 1.5, "bhcs", fx, .010, (3, 0, 0))
    screws("cross rail plugs", .5, "bhcs", [loc(P.XRAIL_X[1], sy * (HY - 1.5), z, ry=90) for sy in (1, -1) for z in ENDS], .004, (3, 0, 0))
    screws("rear angles to rear rail", .5, "bhcs", [loc(-HX + 1.125, sy * (P.SPINE_Y1 + .625), z, ry=90) for sy in (1, -1) for z in ENDS], .004, (4, 0, 0))
    for sy, S in sides.items():
        def at(x, y, z):
            return loc(x, sy * y, z, rx=-90 * sy)
        screws(f"side rail joint {S}", 1.5, "fhcs", [at(XRX, HY, z) for z in ENDS], .010, (0, sy * 3, 0))
        screws(f"center tube {S}", 1.5, "bhcs", [at(CTX + d, P.SPINE_Y1, Z0 + .5) for d in (-.5, .5)], .010, (0, sy * 3, 0))
        screws(f"spine plugs {S}", .5, "bhcs", [at(P.SPINE_X[1] - .5, P.SPINE_Y1, z) for z in ENDS] + [at(P.SPINE_X[0] + .5, P.SPINE_Y1 + .125, z) for z in ENDS], .004, (0, sy * 4, 0))
    screws("center tube angles", .5, "bhcs", [loc(P.CROSS_X[1] + .125, sy * 6.3, ROWS[0], ry=90) for sy in (1, -1)], .004, (4, 0, 1))
    screws("pan to tube plugs", .5, "fhcs", [dn(x, y, P.PAN_Z0) for x, y in FLUSH], .004, (0, 0, -10))
    screws("skids", 1.0, "fhcs", [dn(SKID_X, y, P.PAN_Z0 - .25) for y in SKID_Y] + [dn(x, y, P.PAN_Z0 - .25) for x, y in SIDE_SKID], .007, (0, 0, -13))
    return m.parts


# ---------------------------------------------------------------- numbers: python -m robot.chassis
def racking():
    """Hand estimate, same formula before and after. Sheets carry shear: k = A b / L, with b the width along the load and L the depth across
    it. A = G t for solid sheet, 2 E w t / p sin^2 cos^2 for a lattice of ribs w wide, p apart. Rails add bending: k = 12 E I f / L^3, where
    f is the joint fixity: 0.5 for a plug joint, 0.7 with a knee gusset or angle (their only credit). The clear cover counts as zero."""
    E_, G_ = 10e6, 3.8e6

    def lattice(w, t, dx, dy):
        th = atan2(dy, dx)
        return 2 * E_ * w * t / (dx * sin(th)) * (sin(th) * cos(th)) ** 2
    solid, old, brain = G_ * .125, lattice(.20, .125, 2.0, 2.29), lattice(.20, .125, 1.7, 1.7)

    def rail(I, L, f):
        return 12 * E_ * I * f / L ** 3
    I2, If = .105, .332                                     # 2x1x1/8 tube bent across its 1 in side, and laid flat
    right = (solid * 4.0 + old * 2.5) / 9.9                 # pan in the right bay: solid under the battery, lattice strip beside it
    left = brain * 6.5 / 9.0                                # brain plate
    side = {"before": [("center pan lattice", old * 13.75 / 16.0), ("right bay pan", right), ("brain plate", left), ("four rails", 4 * rail(I2, 16.0, .5))],
            "after": [("right bay pan", right), ("brain plate", left), ("four rails", 4 * rail(I2, 16.0, .7))]}
    bay = {"before": [("center pan lattice", old * 16.0 / 13.75), ("center tube", rail(If, 13.75, .5)), ("rear rail", rail(I2, 13.75, .5)), ("front bar 1/4 x 5/8", rail(.0051, 13.75, .5))],
           "after": [("center tube with angles", rail(If, 13.75, .7)), ("rear rail between knees", rail(I2, 8.8, .7)), ("front tie and strap between knees", rail(.077, 9.74, .7))]}
    print("RACKING ESTIMATE (lb/in)", racking.__doc__.split(".", 1)[1].replace("\n   ", ""))
    print(f"  shear stiffness per width: solid sheet {solid / 1e3:.0f}e3, old pan lattice {old / 1e3:.0f}e3, brain plate lattice {brain / 1e3:.0f}e3 lb/in")
    out = {}
    for nm, what, d in (("sideways", "front pushed sideways against the rear", side), ("fore-aft", "left half pushed forward against the right half, center bay only", bay)):
        for k, rows in d.items():
            out[nm, k] = sum(v for _, v in rows)
            print(f"  {nm:8s} {k:6s} {out[nm, k] / 1e3:6.0f}e3   " + ", ".join(f"{n} {v / 1e3:.1f}e3" for n, v in rows))
        a, b = out[nm, "before"], out[nm, "after"]
        print(f"           {what}: {b / a:.0%} of before; 100 lb moves it {100 / a:.4f} in before, {100 / b:.4f} in after")
    return out


def cover_check(h=.5):
    """Upward push on the cover: 12-dof plate elements on a square grid, free edges, one-sided contact with the rails, box plates, keel and
    posts, fasteners as two-way springs. Linear plate theory, so real deflections past one thickness (0.12 in) are smaller."""
    import numpy as np
    from scipy.sparse import coo_matrix, diags
    from scipy.sparse.linalg import splu
    from shapely.geometry import Polygon as SP, box as sb
    from shapely import contains_xy
    from .electrical import POSTS
    from .wiring import WIRE, cut, resample, routes
    poly = SP(WINDOW).buffer(-GAP)
    D = 345e3 * SHEET ** 3 / 12 / (1 - .37 ** 2)
    X, Y = np.meshgrid(np.arange(-13.0, 3.75 + h, h), np.arange(-7.25, 13.76 + h, h), indexing="ij")
    nx, ny = X.shape
    cx, cy = X[:-1, :-1] + h / 2, Y[:-1, :-1] + h / 2
    I, J = np.nonzero(contains_xy(poly, cx, cy))
    mono = [(0, 0), (1, 0), (0, 1), (2, 0), (1, 1), (0, 2), (3, 0), (2, 1), (1, 2), (0, 3), (3, 1), (1, 3)]
    d = lambda x, y, a, b: np.array([(np.prod(range(p - a + 1, p + 1)) * np.prod(range(q - b + 1, q + 1)) * x ** (p - a) * y ** (q - b)) if p >= a and q >= b else 0. for p, q in mono])
    C = np.array([d(x, y, a, b) for x, y in ((0, 0), (h, 0), (h, h), (0, h)) for a, b in ((0, 0), (1, 0), (0, 1))])
    Dm = D * np.array([[1, .37, 0], [.37, 1, 0], [0, 0, .315]])
    g, w = np.polynomial.legendre.leggauss(3)
    K = sum(wa * wb * h * h / 4 * B.T @ Dm @ B for a, wa in zip(g, w) for b, wb in zip(g, w)
            for B in [np.array([d(h * (a + 1) / 2, h * (b + 1) / 2, 2, 0), d(h * (a + 1) / 2, h * (b + 1) / 2, 0, 2), 2 * d(h * (a + 1) / 2, h * (b + 1) / 2, 1, 1)])])
    Ci = np.linalg.inv(C)
    K = Ci.T @ K @ Ci
    nd = np.stack([I * ny + J, (I + 1) * ny + J, (I + 1) * ny + J + 1, I * ny + J + 1], 1)
    used, inv = np.unique(nd, return_inverse=True)
    nd = inv.reshape(nd.shape)
    dof = (nd[:, :, None] * 3 + np.arange(3)).reshape(len(nd), 12)
    n = len(used) * 3
    KK = coo_matrix((np.tile(K.ravel(), len(nd)), (np.repeat(dof, 12, 1).ravel(), np.tile(dof, (1, 12)).ravel())), (n, n)).tocsc()
    x, y = X.ravel()[used], Y.ravel()[used]
    ay = abs(y)
    gap = np.full(len(x), 9.0)                              # air above the sheet before it is supported
    for m, v in ((x < -12.74, 0), ((ay > 6.87) & (ay < 7.88), 0), ((x > -1.21) & (x < .81) & (ay < 6.88), 0), ((x > 3.19) & (y > 6.87), 0), (y > 13.49, 0), ((x > 2.84) & (ay < 5.38), 0),
                 ((abs(ay - 5.625) < .13) & (x < 3.1), SEAL), ((abs(y - KY) < .51) & (x < -1.2), 0)):
        gap[m] = np.minimum(gap[m], v)
    for px, py in POSTS:
        gap[np.argmin((x - px) ** 2 + (y - py) ** 2)] = .03
    hold = [np.argmin((x - tx) ** 2 + (y - ty) ** 2) for tx, ty, *_ in TURNS]
    kc = 2e4

    base = np.zeros(n)
    base[np.array(hold) * 3] = 5e3
    lu = splu((KK + diags(base + 1e-7)).tocsc())
    can = np.nonzero(gap < 8)[0]                            # nodes that can rest against something
    e = np.zeros((n, len(can)))
    e[can * 3, np.arange(len(can))] = 1
    W = lu.solve(e)[::3]

    def solve(f):
        u0 = lu.solve(f)[::3]
        act, u = np.zeros(len(can), bool), u0
        for _ in range(60):
            lam = np.zeros(len(can))
            if act.any():
                lam[act] = np.linalg.solve(W[np.ix_(can[act], np.nonzero(act)[0])] + np.eye(act.sum()) / kc, (u0[can] - gap[can])[act])
            u = u0 - W @ lam
            new = (act & (lam > 0)) | (~act & (u[can] > gap[can] + 1e-6))
            if (new == act).all():
                break
            act = new
        return u
    zones = {"roller motor": ((x > -3.9) & (x < -3.3) & (y > 2.56) & (y < 5.45), 1.767), "flywheel and kicker motors": ((x > -8.7) & (x < -5.5) & (ay > 2.56) & (ay < 5.45), 1.854),
             "PDP breakers": ((y > 10.15) & (y < 11.85) & (x > -4.8) & (x < 2.4), 2.06)}
    wz = np.full(len(x), 9.0)                               # lowest wire surface over each node, sleeves included
    for q in routes():
        r = WIRE[q["gauge"]][0]
        for t, rr in [(t, r / 2) for _, t, _ in q["path"]] + ([(cut(q["mid"], -q["sleeve"][1], -q["sleeve"][0]), r + .03)] if q["sleeve"] else []):
            t = resample(t, .1)
            t = t[t[:, 2] < 3]
            i = np.round((t[:, :2] - (-13.0, -7.25)) / h).astype(int)
            ok = (i >= 0).all(1) & (i[:, 0] < nx) & (i[:, 1] < ny)
            k = np.searchsorted(used, i[ok, 0] * ny + i[ok, 1]).clip(0, len(used) - 1)
            hit = used[k] == i[ok, 0] * ny + i[ok, 1]
            np.minimum.at(wz, k[hit], (t[ok, 2] - rr)[hit])
    zones["wires"] = (wz < 3, wz[wz < 3])
    print(f"  lowest wire over the cover: z {wz[gap > 8].min():.2f}, {wz[gap > 8].min() - CV1:.2f} above the sheet")
    print("\nUNDER COVER,", cover_check.__doc__.replace("\n   ", ""))
    print(f"  Ramp crest: rides on the skids at z {P.PAN_Z0 - .25:.3f} and the module plates at 1.438; the cover starts at z {CV0:.3f}, so a straight crest stays {CV0 - 1.4375:.2f} to {CV0 - P.PAN_Z0 + .25:.2f} in below it.")
    print("  Something small pushed up, 1 x 1 in patch: deflection under the load, and the push at which the sheet first touches anything soft")
    for nm, px, py in (("under the roller motor", -3.6, 4.0), ("center bay, right of the keel", -6.6, -2.8), ("center bay, beside the keel", -6.5, 0), ("front bay", 1.9, 0.0), ("left bay, between the posts", -1.9, 11.0), ("left bay, rear edge", -5.6, 10.8), ("left bay, front", 1.5, 11.2)):
        f0 = np.zeros(n)
        k = (abs(x - px) < .51) & (abs(y - py) < .51)
        f0[np.nonzero(k)[0] * 3] = 1 / k.sum()
        u10 = solve(f0 * 10)[k].max()
        lo, hi, what = 0.0, 200.0, "nothing"
        for _ in range(9):
            m = (lo + hi) / 2
            u = solve(f0 * m)
            t = [z for z, (q, zz) in zones.items() if (u[q] > zz - CV1).any()]
            lo, hi, what = (lo, m, t[0]) if t else (m, hi, what)
        print(f"    {nm:32s} 10 lb: {u10:.3f} in    touches at {lo:4.0f} lb" + (f" ({what})" if what != "nothing" else " or more"))


if __name__ == "__main__":
    racking()
    cover_check()
