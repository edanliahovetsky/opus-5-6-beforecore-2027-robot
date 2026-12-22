"""Shooter: two truss-pocketed box plates, taped drum with steel inertia discs, fixed back plate, tie tube, belt covers, feet.

For other modules
    box_plate_profile(side)  outer outline of a box plate as a shapely polygon in (x, z) inches (side +1 = left, -1 = right)
    box_plate_holes(side)    {name: (x, z, r)} of every round hole in that plate (interface table in docs/SPEC.md)
    box_plate_2d(side)       the finished plate: outline minus pockets, arc slot and shim slots (round holes not cut)
    solid_xz(poly, y0, y1, holes)   2-D shape to solid with true arcs
Plates are at |y| 5.5 to 5.75. Pulleys in the belt bays start at |y| 5.80, belts at 5.88.
"""
from functools import lru_cache
from math import sin, cos, radians, degrees, hypot, atan2, pi, sqrt, asin

from shapely.geometry import Polygon as SPoly, Point, LineString, box as sbox
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

from build123d import Helix, sweep, chamfer, GeomType, SweepFrame

from .lib import *
from . import params as P
from . import cots as C

Q = 24                                          # points per quarter circle in 2-D buffers
circ = lambda c, r: Point(c).buffer(r, Q)
polar = P.polar


def ring(r0, r1, a0, a1, c=P.FW, k=None):
    """Annular sector about c; polar angles in degrees."""
    k = k or max(int(abs(a1 - a0) / 1.5), 8)
    A = [a0 + (a1 - a0) * i / k for i in range(k + 1)]
    return SPoly([P.polar(r1, a, c) for a in A] + [P.polar(r0, a, c) for a in reversed(A)])


def hull(*cr):
    return unary_union([circ(c, r) for c, r in cr]).convex_hull


def seg(a, b, w):
    return LineString([a, b]).buffer(w / 2, cap_style=2)


# ---------------------------------------------------------------- 2-D to solid, with true arcs
def _circle(a, b, c):
    d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]))
    if abs(d) < 1e-12:
        return None
    A, B, D = a[0]**2 + a[1]**2, b[0]**2 + b[1]**2, c[0]**2 + c[1]**2
    return (A * (b[1] - c[1]) + B * (c[1] - a[1]) + D * (a[1] - b[1])) / d, (A * (c[0] - b[0]) + B * (a[0] - c[0]) + D * (b[0] - a[0])) / d


def ring_edges(ring_pts, tol=4e-4, arcs=True):
    """Closed ring (inches) to edges: runs of points on one circle become arcs, the rest stay lines."""
    p = [tuple(q[:2]) for q in SPoly(ring_pts).simplify(6e-5).exterior.coords[:-1]]
    n = len(p)
    ln = [hypot(p[(i + 1) % n][0] - p[i][0], p[(i + 1) % n][1] - p[i][1]) for i in range(n)]
    s = max(range(n), key=lambda i: ln[i])                      # start on the longest straight
    p = p[s:] + p[:s]
    p.append(p[0])
    ln = [hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(p, p[1:])]
    E, i, N = [], 0, len(p) - 1
    v = lambda q: (q[0] * IN, -q[1] * IN)
    while i < N:
        best = i + 1
        for j in range(i + 2, min(N, i + 400) + 1):
            c = _circle(p[i], p[(i + j) // 2], p[j])
            if not arcs or c is None:
                break
            r = hypot(p[i][0] - c[0], p[i][1] - c[1])
            if max(ln[i:j])**2 > .016 * r or sum(ln[i:j]) > radians(300) * r or any(abs(hypot(q[0] - c[0], q[1] - c[1]) - r) > tol for q in p[i:j + 1]):
                break
            best = j
        if best - i >= 3:
            E.append(Edge.make_three_point_arc(v(p[i]), v(p[(i + best) // 2]), v(p[best])))
        else:
            best = i + 1
            E.append(Edge.make_line(v(p[i]), v(p[best])))
        i = best
    return E


def solid_xz(poly, y0, y1, holes=(), arcs=True):
    """Extrude a shapely polygon in (x, z) inches from y0 to y1. holes: (x, z, r) cut as true circles."""
    out = []
    for g in (poly.geoms if hasattr(poly, "geoms") else [poly]):
        if g.area < 1e-3:
            continue
        g = orient(g, -1.0)                                     # (x, -z) flips the sense: outer loop must end up counter-clockwise, holes clockwise
        inner = [Wire(ring_edges(h.coords, arcs=arcs)) for h in g.interiors]
        inner += [Wire([Edge.make_circle(r * IN, Plane((x * IN, -z * IN, 0), x_dir=(1, 0, 0), z_dir=(0, 0, -1)))]) for x, z, r in holes if g.contains(Point(x, z))]
        s = extrude(Face(Wire(ring_edges(g.exterior.coords, arcs=arcs)), inner), (y1 - y0) * IN)
        out.append(s.moved(Location((0, y0 * IN, 0), (-90, 0, 0))))
    return out[0] if len(out) == 1 else Compound(children=out)


def pockets(area, solid, rad=0.16, small=0.6):
    """Free area between ribs and bosses, corners rounded to `rad`, tiny leftovers dropped."""
    g = area.difference(solid).buffer(-rad, Q).buffer(rad, Q)
    return [q for q in (g.geoms if hasattr(g, "geoms") else [g]) if q.area >= small]


# ---------------------------------------------------------------- box plate: outline, holes, truss
SINK = 0.006                                    # flat heads sit just below the surface
STOP_PLUG = 0.17                                # urethane between the upper slot end and the first guide bearing
_deg = lambda s, r=P.GUIDE_R: degrees(s / r)
SLOT_HW = P.GUIDE_BRG + 0.004
SLOT = (P.SLOT_A[0] - _deg(STOP_PLUG), P.SLOT_A[1] + 0.6)        # slot end centers (polar)
TIP_A = SLOT[0] - _deg(SLOT_HW + 0.34)                           # upper tip of the plate
RING_R = 8.15
BAND = 0.36                                     # solid metal on both sides of the hood slot
SHIM_A = (193.0, 214.5, 236.0)                 # back-rail bolts: radial slots, so squeeze can go from 0.70 to 1.0
SHIM_R = 6.45
PIN_BLOCK = [(-13.26, 9.50), (-12.62, 8.27), (-13.34, 8.20)]     # 10-32 screws of the pinion-shaft bearing blocks
COVER = [polar(2.90, 193), polar(2.86, 5), (-9.12, 4.90), (-6.08, 5.85)]     # standoffs that carry the belt-bay covers, clear of disc, belts, gears
SPINE_POST = {1: [(1.75, 2.25), (-5.02, 2.25), (-10.0, 2.25)], -1: [(1.75, 2.25), (-4.55, 2.20), (-10.0, 2.25)]}   # 1/2 hex to the spine rail
REAR_FOOT = [(-12.32, 2.50), (-12.32, 3.00)]                      # angle on the front face of the rear rail
REAR_TOP = [(-13.4, 4.375), (-12.9, 4.375)]                      # angle on top of the rear rail
CROSS_FOOT = [(-0.7, 3.25), (0.3, 3.25)]                         # angle on top of the center cross tube
TAIL_STOP = [(-5.00, 4.42), (-4.60, 4.36)]                       # lower hood stop block
TIP_STOP = [polar(7.96, 158.6), polar(6.96, 158.6)]               # 8-32 screws of the cap over the upper hood stop

# motor: center, bolt circle, bolt directions in the side view. All cable bumps point to +X.
MOUNT = {"M_F": (P.M_F, C.X60_BC, (60, 150, 240, 330)), "M_R": (P.M_R, C.X60_BC, (30, 120, 210, 300)),
         "M_K": (P.M_K, C.X44_BC, (30, 120, 210, 300)), "M_H": (P.M_H, C.X44_BC, (60, 150, 240, 330))}
CSK = ("M_K", "M_H")                            # flat heads: a pulley or gear runs right over these


def bolt_dirs(name):
    c, bc, an = MOUNT[name]
    return [(c[0] + bc / 2 * cos(radians(a)), c[1] + bc / 2 * sin(radians(a))) for a in an]


@lru_cache(None)
def box_plate_holes(side=1):
    h = dict(drum=(*P.FW, .5625), kick=(*P.KICK, .5625), l2=(*P.L2, .5625), l1=(*P.L1, .5625), jack=(*P.JACK, .5625),
             pin=(*P.PIN, .23), hook=(*P.HPIV, .4375), tie=(*P.TIE, .195))
    for n, pts, r in (("lane post", P.LANE_POSTS, .13), ("pin block", PIN_BLOCK, .1), ("cover", COVER, .1), ("spine post", SPINE_POST[side], .13), ("rear foot", REAR_FOOT, .1),
                      ("rear top", REAR_TOP, .1), ("cross foot", CROSS_FOOT, .1), ("tail stop", TAIL_STOP, .1), ("tip stop", TIP_STOP, .082)):
        for i, p in enumerate(pts):
            h[f"{n} {i + 1}"] = (*p, r)
    h["pass 1"] = (*P.BOX_PASS[1 if side > 0 else -1][0], .50)
    h["pass 2"] = (*P.BOX_PASS[1 if side > 0 else -1][1], .50)
    if side < 0:
        for i, p in enumerate(P.SENSE):
            h[f"sense {i + 1}"] = (*p, .30)
            h[f"sense {i + 1} a"], h[f"sense {i + 1} b"] = (p[0] - .5, p[1], .098), (p[0] + .5, p[1], .098)
    for n in (("M_F", "M_R") if side > 0 else ("M_F", "M_K", "M_H")):
        h[f"{n} pilot"] = (*MOUNT[n][0], .38)
        for i, p in enumerate(bolt_dirs(n)):
            h[f"{n} screw {i + 1}"] = (*p, .101)
    return h


def _slot():
    return unary_union([ring(P.GUIDE_R - SLOT_HW, P.GUIDE_R + SLOT_HW, *SLOT)] + [circ(polar(P.GUIDE_R, a), SLOT_HW) for a in SLOT])


def _shims():
    return [unary_union([seg(polar(SHIM_R - .25, a), polar(SHIM_R + .05, a), .20), circ(polar(SHIM_R - .25, a), .10), circ(polar(SHIM_R + .05, a), .10)]) for a in SHIM_A]


@lru_cache(None)
def box_plate_profile(side=1):
    """Outer outline only (rail notches included, no holes)."""
    g = unary_union([
        hull((P.FW, 1.25), (P.KICK, .90)), hull((P.KICK, .90), (P.L2, .90), (P.L1, .90)), hull((P.FW, 1.25), (P.TIE, .62)), hull((P.KICK, .90), (P.TIE, .62)),
        ring(.01, RING_R, TIP_A, 258), hull((P.PIN, .75), (P.FW, 1)), hull((P.HPIV, .65), (P.PIN, .75), (PIN_BLOCK[0], .42)),
        SPoly([(-P.HX + .05, P.RZ0), (3.2, P.RZ0), (3.4, 4.0), (P.L1[0] + .95, 6.6), (P.L1[0] + .90, P.L1[1]), P.L2, P.KICK, P.FW, (-P.HX + .05, 6.6)])])
    g = g.intersection(sbox(-P.HX + .05, P.RZ0, 9, 30)).buffer(-.28, Q).buffer(.28, Q).buffer(.45, Q).buffer(-.45, Q)
    notch = unary_union([sbox(-P.HX - 1, 0, -P.HX + 1.01, P.RZ1 + .01), sbox(P.CROSS_X[0] - .01, 0, P.CROSS_X[1] + .01, P.RZ0 + 1.01)])
    return g.difference(notch)


@lru_cache(None)
def box_plate_2d(side=1):
    """Finished plate without its round holes: outline, truss pockets, hood slot, back-rail shim slots."""
    out, H = box_plate_profile(side), box_plate_holes(side)
    n = {k: v[:2] for k, v in H.items()}
    s1, s2 = P.SENSE
    slot, shims = _slot(), _shims()
    keep = [out.difference(out.buffer(-.32, Q)), slot.buffer(BAND, Q)] + [q.buffer(.21, Q) for q in shims]
    wall = dict(drum=.36, kick=.28, l2=.28, l1=.28, jack=.30, pin=.36, hook=.31, tie=.32)
    for k, (x, z, r) in H.items():
        if k.endswith("pilot"):
            keep.append(circ((x, z), MOUNT[k[:3]][1] / 2 + .27))
        elif "screw" not in k:
            keep.append(circ((x, z), r + wall.get(k, .25 if r > .2 else .18)))

    def R(*pts, w=.24):
        keep.extend(seg(a, b, w) for a, b in zip(pts, pts[1:]))
    fw, k_, l2, l1, tie, c3, c4 = n["drum"], n["kick"], n["l2"], n["l1"], n["tie"], COVER[2], COVER[3]
    mid, big = (-3.45, 6.55), .30                               # truss joint above the motors; rib width in the load paths
    # drum bearing to slot band, to the feet, and to the tie tube
    for a in (*SHIM_A, 173.5):
        R(polar(.6, a), polar(SHIM_R + .5, a), w=.28)
    R(fw, c4, (-7.35, 4.75), w=big), R(fw, tie, k_, fw, w=big), R(c4, k_, mid, w=.26), R(mid, n["lane post 2"], w=.26)
    # slot band to the feet
    R(n["jack"], polar(P.GUIDE_R, 222), w=big), R(n["jack"], P.M_F, w=big), R(n["jack"], n["hook"], n["pin"], w=.28), R(n["jack"], n["rear top 2"], w=big)
    R(n["jack"], (-10.0, 2.25), w=.28)
    # lane truss
    R(k_, l2, l1, w=.26), R(k_, s1, l2), R(c4, mid, s1, s2), R(l2, s2, l1), R(s1, n["lane post 2"]), R(s2, n["lane post 1"]), R(s1, n["cross foot 2"], s2)
    if side > 0:
        R(mid, P.M_R, w=.28), R(c4, P.M_R), R(c4, n["pass 1"]), R(n["jack"], (-12.5, 3.3), w=.28)
    else:
        R(mid, n["pass 1"], w=.28), R(c4, P.M_K, w=.28), R(mid, P.M_K)
    cut = pockets(out, unary_union(keep).buffer(.17, Q).buffer(-.17, Q))
    return out.difference(unary_union(cut + [slot] + shims))


@lru_cache(None)
def box_plate(side=1):
    """Solid box plate in world coordinates. Countersunk outside where a gear or pulley covers the motor screws, inside under the standoffs."""
    y = (P.BOX_Y0, P.BOX_Y1) if side > 0 else (-P.BOX_Y1, -P.BOX_Y0)
    s = solid_xz(box_plate_2d(side), *y, holes=list(box_plate_holes(side).values()))
    cone = lambda r0, r1: Cone(r0 * IN, r1 * IN, (r1 - r0) / .869 * IN, align=(Align.CENTER, Align.CENTER, Align.MAX))     # 82 degrees
    c10, c25 = cone(.099, .200), cone(.129, .262)
    cut = [c10.moved(C.on_y(x, side * P.BOX_Y0, z, -side)) for x, z in COVER] + [c25.moved(C.on_y(x, side * P.BOX_Y0, z, -side)) for x, z in SPINE_POST[side]]
    if side < 0:
        cut += [c10.moved(C.on_y(x, -P.BOX_Y1, z, -1)) for n in CSK for x, z in bolt_dirs(n)]
    return s - cut


# ---------------------------------------------------------------- helpers shared with hood.py
def radial(a, r, y, spin=0):
    """Location at polar angle a, radius r from the drum axis, local +Z pointing outward."""
    x, z = polar(r, a)
    return Plane(origin=(x * IN, y * IN, z * IN), x_dir=(0, 1, 0), z_dir=(cos(radians(a)), 0, sin(radians(a)))).location * Location((0, 0, 0), (0, 0, spin))


def belt_angles(b):
    """World angles (x-z plane) at which each pulley of a kinematics.BELTS entry must have a tooth space, so belt and pulley teeth mesh."""
    r1, r2 = P.pitch_r(b["t1"]), P.pitch_r(b["t2"])
    c1, c2 = b["c1"], b["c2"]
    d, base = hypot(c2[0] - c1[0], c2[1] - c1[1]), atan2(c2[1] - c1[1], c2[0] - c1[0])
    phi = acos((r1 - r2) / d)
    l0, l1 = (2 * pi - 2 * phi) * r1, d * sin(phi)
    st = (2 * l1 + l0 + 2 * phi * r2) / b["teeth"]
    k = int((l0 + l1) / st) + 1
    return degrees(base + phi + .5 * st / r1), degrees(base - phi + ((k + .5) * st - l0 - l1) / r2)


def at_y(c, y, side, world=0.0):
    """Axis along Y through c at y, growing outward on that side; the local 0 degree direction points at `world` in the x-z plane."""
    return C.on_y(c[0], y, c[1], side, -world if side > 0 else world)


BELT = {b["name"]: b for b in __import__("robot.kinematics", fromlist=["BELTS"]).BELTS}
THEX_R = 13.75 / 2 / 25.4                       # ThunderHex: 1/2 hex with corners ground to 13.75 mm round


def thex(extra=0.0):
    return hexagon(.5 + 2 * extra) & Circle((THEX_R + extra) * IN)


def rounded(pts, r):
    return Polygon(*[(x * IN, y * IN) for x, y in pts], align=None) if not r else fillet(Polygon(*[(x * IN, y * IN) for x, y in pts], align=None).vertices(), r * IN)


@lru_cache(None)
def angle(length, a, b, t=.125, holes_a=(), holes_b=(), r=.12):
    """Extruded L bracket. Length along local X (centered); leg A stands up in +Z against the Y = 0 plane, leg B lies along +Y on Z = 0."""
    h = length / 2
    A = extrude(rounded([(-h, 0), (h, 0), (h, a), (-h, a)], 0), t * IN).moved(Location((0, t * IN, 0), (90, 0, 0)))
    B = extrude(rounded([(-h, 0), (h, 0), (h, b), (-h, b)], 0), t * IN)
    s = A + B
    try:
        s = fillet([e for e in s.edges().filter_by(Axis.Y) if e.center().Z > (a - .01) * IN] + [e for e in s.edges().filter_by(Axis.Z) if e.center().Y > (b - .01) * IN], r * IN * 1.5)
        s = fillet([e for e in s.edges().filter_by(Axis.X) if abs(e.center().Y) < .01 and abs(e.center().Z) < .01], t * .9 * IN)
    except Exception:
        pass
    for x, z in holes_a:
        s = s - Cylinder(.1 * IN, IN, rotation=(90, 0, 0)).moved(loc(x, 0, z))
    for x, y in holes_b:
        s = s - Cylinder(.1 * IN, IN).moved(loc(x, y, 0))
    return s


# ---------------------------------------------------------------- drum
HUB_T, HUB_Y = .50, P.DRUM_L / 2                # plug hub depth, outer face
TAPE_Y = 4.86                                   # half width of the grip tape; the radial screws sit outside it
PUL_Y, PUL_W = 5.81, C.pulley_w(15)             # flywheel pulleys start here
DISC_IN, DISC_HUB, DISC_BORE, DISC_BC = 1.76, 1.02, .50, .72     # disc: rim inner radius, web hub radius, pilot radius, screw circle radius


@lru_cache(None)
def drum_hub():
    """Plug hub, outer face at z = 0, body toward -Z: rim for six radial 10-32 screws, spoked web, long boss located on the round of the shaft."""
    ri = P.DRUM_R - .02 - .0625 - .002                          # slip fit in the tube
    web = circ((0, 0), ri - .20).difference(circ((0, 0), .56))
    arms = unary_union([seg((0, 0), (ri * cos(radians(a)), ri * sin(radians(a))), .26) for a in range(0, 360, 60)])
    cut = unary_union(pockets(web, arms, .14, .2))
    f = solid_xz(circ((0, 0), ri).difference(cut), 0, .22).moved(Location((0, 0, 0), (-90, 0, 0)))     # local Y -> -Z
    rim = cyl(ri, HUB_T, ri - .22).moved(loc(0, 0, -HUB_T))
    s = f + rim + cyl(.56, HUB_T).moved(loc(0, 0, -HUB_T))
    s = s - extrude(thex(.0005), 2 * IN).moved(loc(0, 0, -1.5))
    return s - [Cylinder(.08 * IN, .6 * IN, rotation=(0, 90, 0)).moved(Location((0, 0, -HUB_T / 2 * IN), (0, 0, 60 * i + 30)) * loc(ri - .1)) for i in range(6)]


@lru_cache(None)
def tape():
    """Cat Tongue wrap with one spiral seam."""
    s = cyl(P.DRUM_R, 2 * TAPE_Y, P.DRUM_R - .02)
    hx = Helix(pitch=11.5 * IN, height=2.2 * TAPE_Y * IN, radius=(P.DRUM_R - .005) * IN)
    pl = Plane(origin=hx @ 0, x_dir=(1, 0, 0), z_dir=hx % 0)
    try:
        cut = sweep(pl * Rectangle(.05 * IN, .035 * IN), path=hx, frame=SweepFrame.FRENET).moved(loc(0, 0, -.1 * TAPE_Y))
        r = s - cut
        if r.is_valid and 0.9 < r.volume / s.volume < 1:
            return r
    except Exception:
        pass
    return s


@lru_cache(None)
def disc():
    """Steel inertia disc: 5.0 OD x 5/16, heavy rim, six spokes, pilot bore, six countersunk screws, drilled balance marks. World frame of the left side at y = 0."""
    c = P.FW
    web = circ(c, DISC_IN).difference(circ(c, DISC_HUB))
    arms = unary_union([seg(c, polar(DISC_IN + .1, a), .34) for a in range(15, 375, 60)])
    g = circ(c, P.DISC_R).difference(unary_union(pockets(web, arms, .15, .2)))
    s = solid_xz(g, 0, P.DISC_T, holes=[(*c, DISC_BORE)])
    try:
        s = chamfer([e for e in s.edges() if e.geom_type == GeomType.CIRCLE and e.radius > (P.DISC_R - .01) * IN], .035 * IN)
    except Exception:
        pass
    k = Cone(.10 * IN, .1925 * IN, .1064 * IN, align=(Align.CENTER, Align.CENTER, Align.MAX))
    for a in range(0, 360, 60):
        q = polar(DISC_BC, a)
        s = s - Cylinder(.10 * IN, 2 * IN, rotation=(90, 0, 0)).moved(loc(q[0], 0, q[1])) - k.moved(C.on_y(q[0], P.DISC_T, q[1], 1))
    for a in (101, 108, 115):                                   # balance drilling
        q = polar(2.2, a)
        s = s - Cylinder(.09 * IN, .2 * IN, rotation=(90, 0, 0)).moved(loc(q[0], P.DISC_T, q[1]))
    return s


@lru_cache(None)
def disc_pulley(turn=0.0):
    """30T pulley with a pilot boss that centers the disc and six tapped holes that carry its torque. z = 0 at the inner flange."""
    s = C.pulley(30, 15, bore="round", idia=.40, pocket=False).moved(Location((0, 0, 0), (0, 0, turn)))       # teeth phased to the belt, bore to the shaft
    s = s + cyl(.90, P.DISC_Y - PUL_Y - PUL_W).moved(loc(0, 0, PUL_W)) + cyl(DISC_BORE - .001, P.DISC_Y + P.DISC_T - PUL_Y - PUL_W).moved(loc(0, 0, PUL_W))
    return s - extrude(thex(.0005), 2 * IN)


def drum(m):
    c, x = P.FW, "Drum"
    m.add("Drum tube 4.0 x 1/16", cyl(P.DRUM_R - .02, P.DRUM_L, P.DRUM_R - .0825), C.on_y(c[0], -P.DRUM_L / 2, c[1]), x, group="drum", mat="6061, bare", explode=(0, 0, 26),
          fits=("Seed",), note="4.0 OD x 1/16 wall 6061. Stiff, light and gripping at every Seed offset. Skimmed on its own shaft, runout under .003.")
    m.add("Cat Tongue tape wrap", tape(), C.on_y(c[0], -TAPE_Y, c[1]), x, group="drum", mat="Cat Tongue tape", pn="Cat Tongue grip sheet", vendor="WCP", explode=(0, 0, 26),
          fits=("Seed", "Drum tube"), note="Grips foam and does not grow with speed. One sheet re-wraps the drum three times.")
    m.add("Drum shaft, 1/2 ThunderHex", extrude(thex(), 13.80 * IN), C.on_y(c[0], -6.90, c[1]), x, group="drum", mat="4130 steel", pn="ThunderHex steel, 13.8 long", vendor="WCP", explode=(0, 0, 26),
          note="Hubs and bearings locate on the ground round; the hex only carries torque.")
    for s, n in ((1, "L"), (-1, "R")):
        m.add(f"Drum hub {n}", drum_hub(), at_y(c, s * HUB_Y, s, 0), x, group="drum", explode=(0, 5 * s, 26), note="6061 plug hub, six radial screws. Match drilled to the tube.")
        gap = .0625 if s > 0 else .0425                          # right side floats .02
        m.add(f"Drum spacer, inner {n}", cyl(.36, gap, .275), at_y(c, s * HUB_Y, s), x, group="drum", mat="Steel, zinc", pn="1/2 ThunderHex shim", vendor="WCP", explode=(0, 7 * s, 26))
        m.add(f"Drum bearing {n}", Cots("bearing_rhex_1125"), C.on_y(c[0], s * (P.BOX_Y0 - .062), c[1], -s), x, pn=C.PN["brg_rhex"][0], vendor="WCP", lb=C.PN["brg_rhex"][2], explode=(0, 9 * s, 26),
              fits=("Box plate",), note="Located on the round. The right one floats .02 so the shaft is never squeezed." if s < 0 else "Located on the round.")
        m.add(f"Drum spacer, outer {n}", cyl(.36, PUL_Y - 5.7505, .275), at_y(c, s * 5.7505, s), x, group="drum", mat="Steel, zinc", pn="1/2 ThunderHex shim", vendor="WCP", explode=(0, 11 * s, 26))
        wa = belt_angles(BELT["fly_l"])[1]
        m.add(f"Drum pulley and disc hub 30T {n}", disc_pulley(-s * wa), at_y(c, s * PUL_Y, s), x, group="drum", mat="6061, black anodize", explode=(0, 13 * s, 26),
              note="30T HTD 5M, 15 mm, one piece with the pilot that centers the disc.")
        m.add(f"Inertia disc 5.0 x 5/16 {n}", disc(), Location((0, P.DISC_Y * IN, 0)) if s > 0 else Location((0, -P.DISC_Y * IN, 2 * P.FW[1] * IN), (180, 0, 0)), x, group="drum", mat="Steel, zinc", pn="Custom, laser-cut steel",
              explode=(0, 17 * s, 26), note="Holds speed: a 9 m/s shot costs about 3 percent. Rotor balanced as an assembly (drill marks in the rim).")
        spots = [C.on_y(polar(DISC_BC, a)[0], s * (P.DISC_Y + P.DISC_T - SINK), 2 * c[1] - polar(DISC_BC, a)[1] if s < 0 else polar(DISC_BC, a)[1], s) for a in range(0, 360, 60)]
        m.add(f"Disc screws 10-32 {n}", C.many(C.screw("10-32", .5, "fhcs"), spots), asm="Hardware", group="drum", mat="Steel, black oxide", lb=.024, qty=6, collide=False, explode=(0, 19 * s, 26), note="Threadlocker and witness marks.")
        m.add(f"Drum shaft washer {n}", C.washer(.26, 1.0, .0625), at_y(c, s * (P.DISC_Y + P.DISC_T), s), "Hardware", group="drum", mat="Steel, zinc", lb=.013, pn="1/4 fender washer", vendor="McMaster-Carr", explode=(0, 20 * s, 26))
        m.add(f"Drum shaft screw 1/4-20 {n}", C.screw("1/4-20", .75), at_y(c, s * (P.DISC_Y + P.DISC_T + .0625), s), "Hardware", group="drum", mat="Steel, black oxide", lb=.013, collide=False, explode=(0, 21.5 * s, 26))
        y = s * (HUB_Y - HUB_T / 2)
        m.add(f"Drum radial screws 10-32 {n}", C.many(C.screw("10-32", .375), [radial(60 * i + 30, P.DRUM_R - .02, y) for i in range(6)]), asm="Hardware", group="drum", mat="Steel, black oxide", lb=.02, qty=6, collide=False, explode=(0, 5 * s, 26))


def flywheel_drive(m):
    c, x = P.M_F, "Flywheel drive"
    a1 = belt_angles(BELT["fly_l"])[0]
    for s, n, g in ((1, "L", "m_fly_l"), (-1, "R", "m_fly_r")):
        m.add(f"Flywheel Kraken X60 {n}", C.X60(), C.on_y(c[0], s * P.BOX_Y0, c[1], s, 90), x, pn=C.PN["x60"][0], vendor=C.PN["x60"][1], lb=C.PN["x60"][2], explode=(0, 4 * s, 20), fits=("Box plate", "Motor screws", "pulley", "spacer"))
        m.add(f"Flywheel motor pulley 24T {n}", C.pulley(24, 15, bore="spline"), at_y(c, s * PUL_Y, s, a1), x, group=g, mat="6061, black anodize", pn="HTD 5M 24T, 15 mm, SplineXS", vendor="WCP", lb=.10,
              explode=(0, 13 * s, 20), note="24 teeth keep more than ten in mesh, so the belt does not skip on spin-up.", fits=("Kraken",))
        m.add(f"Flywheel motor spacer, inner {n}", cyl(.25, PUL_Y - 5.69, .16), at_y(c, s * 5.69, s), x, group=g, mat="6061, bare", lb=.002, pn="8 mm SplineXS spacer", vendor="WCP", explode=(0, 12 * s, 20), fits=("Kraken",))
        m.add(f"Flywheel motor spacer, outer {n}", cyl(.25, 6.975 - PUL_Y - PUL_W, .16), at_y(c, s * (PUL_Y + PUL_W), s), x, group=g, mat="6061, bare", lb=.007, pn="8 mm SplineXS spacer", vendor="WCP", explode=(0, 14.5 * s, 20), fits=("Kraken",))
        m.add(f"Flywheel pulley screw {n}", [Body(C.washer(.2, .4375, .05), None, "Steel, zinc"), Body(C.screw("10-32", .4).moved(loc(0, 0, .05)), None, "Steel, black oxide")], at_y(c, s * 6.975, s), "Hardware", group=g,
              lb=.006, collide=False, explode=(0, 16 * s, 20))
        b = BELT["fly_l" if s > 0 else "fly_r"]
        m.add(f"Flywheel belt 125T x 15 {n}", C.belt(b["c1"], b["t1"], b["c2"], b["t2"], b["y"][0], 15, b["teeth"]), None, x, mat="HTD belt", pn="HTD 5M, 625 mm x 15 mm", vendor="WCP", lb=.10, explode=(0, 14.5 * s, 23), fits=("pulley",),
              note="Fixed centers, 0.002 under nominal, no tensioner. 15 mm wide: carries 80 A of motor torque with a 1.5 service factor.")
        sp = [C.on_y(px, s * P.BOX_Y1, pz, s) for px, pz in bolt_dirs("M_F")]
        m.add(f"Motor screws 10-32 {n}", C.many(C.screw("10-32", .5), sp), asm="Hardware", mat="Steel, black oxide", lb=.016, qty=4, collide=False, explode=(0, 11 * s, 20))


# ---------------------------------------------------------------- fixed back plate, rails, tie tube
def back(m):
    x, (a0, a1), r1 = "Back plate", P.BACK_A, P.BACK_R + P.BACK_T
    m.add("Back plate, 1/8 polycarb", solid_xz(ring(P.BACK_R, r1, a0, a1), -5.49, 5.49), None, x, mat="Polycarbonate, clear", pn="Custom, 1/8 polycarb", explode=(-5, 0, 20), fits=("Seed",),
          note="Smooth, 66 degrees of wrap. Squeeze is 0.75 in and shims to 1.0.")
    lobes = [circ(polar(SHIM_R, a), .30) for a in SHIM_A]
    g = unary_union([ring(P.BACK_R - .5, P.BACK_R, a0 + .4, a1 - .3)] + lobes).buffer(.35, Q).buffer(-.35, Q)
    for s, n in ((1, "L"), (-1, "R")):
        y = P.BACK_RAIL_Y if s > 0 else (-P.BACK_RAIL_Y[1], -P.BACK_RAIL_Y[0])
        m.add(f"Back rail {n}", solid_xz(g, *y, holes=[(*polar(SHIM_R, a), .08) for a in SHIM_A]), None, x, pn="Custom, 1/4 6061", explode=(-5, 4 * s, 20), note="Bolted through radial slots in the box plate, so the squeeze is adjustable.")
        k = 6
        sp = [radial(a0 + 3 + (a1 - a0 - 6) * i / (k - 1), r1 + .004, s * 5.375) for i in range(k)]
        m.add(f"Back plate screws 6-32 {n}", C.many(C.screw("6-32", .375, "fhcs"), sp), asm="Hardware", mat="Steel, black oxide", lb=.012, qty=k, collide=False, explode=(-7, 0, 20))
        sp = [C.on_y(*(lambda q: (q[0], s * (P.BOX_Y1 + .05), q[1]))(polar(SHIM_R, a)), s) for a in SHIM_A]
        m.add(f"Shim slot screws 10-32 {n}", C.many(C.washer().moved(loc(0, 0, -.05)) + C.screw("10-32", .5), sp), asm="Hardware", mat="Steel, black oxide", lb=.021, qty=3, collide=False, explode=(0, 11 * s, 20))
    t = cyl(.5, 10.99, .375) + [cyl(.376, .9, .15).moved(loc(0, 0, z)) for z in (0, 10.09)]
    m.add("Tie tube, 1.0 x 1/8", t, C.on_y(P.TIE[0], -5.495, P.TIE[1]), x, mat="6061, black anodize", explode=(4, 0, 26), note="Ties the plates above the lane: about 8 times less side deflection.")
    for s, n in ((1, "L"), (-1, "R")):
        m.add(f"Tie tube screw 3/8-16 {n}", C.screw("3/8-16", 1.0), C.on_y(P.TIE[0], s * P.BOX_Y1, P.TIE[1], s), "Hardware", mat="Steel, black oxide", lb=.045, collide=False, explode=(4, 13 * s, 26))


# ---------------------------------------------------------------- belt covers, stops, feet
def covers(m):
    g = unary_union([circ(P.FW, 2.86), unary_union([circ(q, .34) for q in COVER]).convex_hull]).buffer(.6, Q).buffer(-.6, Q)
    g = unary_union([g, hull((COVER[2], .34), (COVER[3], .34), ((-7.7, 4.45), .5))]).buffer(.4, Q).buffer(-.4, Q)
    for s, n in ((1, "L"), (-1, "R")):
        y = (7.0, 7.125) if s > 0 else (-7.125, -7.0)
        m.add(f"Belt bay cover {n}", solid_xz(g, *y, holes=[(*P.FW, .72)] + [(*q, .1) for q in COVER]), None, "Belt covers", mat="Polycarbonate, clear", pn="Custom, 1/8 polycarb", explode=(0, 22 * s, 20),
              note="Finger guard over pulley and disc. Four screws, belt change without touching the drum.")
        t = extrude(Text(P.TEAM, 1.15 * IN, font="Arial", font_style=FontStyle.BOLD, align=(Align.CENTER, Align.CENTER)), .012 * IN)
        m.add(f"{P.TEAM} lettering {n}", t, Plane(origin=(-6.75 * IN, s * 7.1255 * IN, 8.15 * IN), x_dir=(-s, 0, 0), z_dir=(0, s, 0)).location, "Belt covers", mat="White vinyl", pn="Vinyl decal", lb=.002, collide=False, explode=(0, 22 * s, 20))
        m.add(f"Cover standoffs 3/8 hex {n}", C.many(C.standoff(1.25), [C.on_y(q[0], s * P.BOX_Y1, q[1], s) for q in COVER]), asm="Hardware", mat="6061, bare", pn="10-32 x 1.25 hex standoff", vendor="AndyMark", lb=.08, qty=4, explode=(0, 13 * s, 20))
        sc = C.many(C.screw("10-32", .375), [C.on_y(q[0], s * 7.125, q[1], s) for q in COVER])
        sf = C.many(C.screw("10-32", .5, "fhcs"), [C.on_y(q[0], s * (P.BOX_Y0 + SINK), q[1], -s) for q in COVER])
        m.add(f"Cover screws 10-32 {n}", sc, asm="Hardware", mat="Steel, black oxide", lb=.016, qty=4, collide=False, explode=(0, 24 * s, 20))
        m.add(f"Standoff screws 10-32 {n}", sf, asm="Hardware", mat="Steel, black oxide", lb=.016, qty=4, collide=False, explode=(0, 7 * s, 20))


def stops(m):
    x = "Hood hard stops"
    plug = _slot().intersection(ring(6.9, 8.1, SLOT[0] - 5, P.SLOT_A[0])).difference(circ(polar(P.GUIDE_R, P.SLOT_A[0]), P.GUIDE_BRG + .003)).buffer(-.004)
    cap = hull(*[(q, .20) for q in TIP_STOP], (polar(P.GUIDE_R, SLOT[0] - .3), .30))
    pad = SPoly([(-5.407, 4.37), (-5.407, 4.74), (-5.225, 4.70), (-5.225, 4.37)])
    blk = SPoly([(-5.22, 4.12), (-5.22, 4.70), (-4.30, 4.44), (-4.30, 4.19)]).buffer(-.05, Q).buffer(.05, Q)
    for s, n in ((1, "L"), (-1, "R")):
        Y = lambda a, b: (a, b) if s > 0 else (-b, -a)
        m.add(f"Upper hood stop, urethane {n}", solid_xz(plug, *Y(5.505, 5.745)), None, x, mat="Black plastic", pn="Custom, 80A urethane", explode=(0, 9.0 * s, 20), note="Catches the guide bearing at 5 degrees.")
        m.add(f"Upper hood stop cap {n}", solid_xz(cap, *Y(P.BOX_Y1, 5.875)), None, x, pn="Custom, 1/8 6061", explode=(0, 11 * s, 20))
        m.add(f"Lower hood stop block {n}", solid_xz(blk, *Y(5.0, 5.497)), None, x, pn="Custom, 6061", explode=(0, 6 * s, 18), note="Takes top hits on the stowed hood into the plate, not through the gear teeth.")
        m.add(f"Lower hood stop pad, urethane {n}", solid_xz(pad, *Y(5.0, 5.45)), None, x, mat="Black plastic", pn="Custom, 80A urethane", explode=(-1.5, 6 * s, 18))
        sp = [C.on_y(q[0], s * P.BOX_Y1, q[1], s) for q in TAIL_STOP]
        m.add(f"Stop block screws 10-32 {n}", C.many(C.screw("10-32", .625), sp), asm="Hardware", mat="Steel, black oxide", lb=.009, qty=2, collide=False, explode=(0, 11 * s, 20))
        sp = [C.on_y(q[0], s * 5.875, q[1], s) for q in TIP_STOP]
        m.add(f"Stop cap screws 8-32 {n}", C.many(C.screw("8-32", .375), sp), asm="Hardware", mat="Steel, black oxide", lb=.006, qty=2, collide=False, explode=(0, 12.5 * s, 20))


def feet(m):
    x, e = "Frame mounts", lambda s: (0, 13 * s, 14)
    for s, n in ((1, "L"), (-1, "R")):
        y = s * P.BOX_Y1
        flip = 0 if s > 0 else 180
        # front face of the rear rail: length vertical, leg A on the plate, leg B on the rail
        a = angle(1.75, .69, 1.0, holes_a=((-.25, .425), (.25, .425)), holes_b=((-.5, .75), (.5, .75)))
        L = Plane(origin=((1 - P.HX) * IN, y * IN, 2.75 * IN), x_dir=(0, 0, -s), z_dir=(1, 0, 0)).location
        m.add(f"Rear foot angle {n}", a, L, x, pn="Custom, 1/8 6061 angle", explode=e(s), fits=("rail",))
        b = angle(1.1, .95, 1.0, holes_a=((-.25 * s, .62), (.25 * s, .62)), holes_b=(((13.65 - P.HX) * s, .75),))
        m.add(f"Rear top angle {n}", b, Location((-13.15 * IN, y * IN, 3.755 * IN), (0, 0, flip)), x, pn="Custom, 1/8 6061 angle", explode=e(s), fits=("rail",))
        d = angle(1.8, .85, 1.0, holes_a=((-.5, .495), (.5, .495)), holes_b=((-.5, .75), (.5, .75)))
        m.add(f"Cross tube angle {n}", d, Location((-.2 * IN, y * IN, 2.755 * IN), (0, 0, flip)), x, pn="Custom, 1/8 6061 angle", explode=e(s), fits=("tube",))
        pts = [C.on_y(px, s * (P.BOX_Y1 + .125), pz, s) for px, pz in (*REAR_FOOT, *REAR_TOP, *CROSS_FOOT)]
        m.add(f"Foot to plate screws 10-32 {n}", C.many(C.screw("10-32", .375), pts), asm="Hardware", mat="Steel, black oxide", lb=.024, qty=6, collide=False, explode=(0, 15 * s, 14))
        rail = [C.on_x(1.125 - P.HX, s * 6.5, z) for z in (2.25, 3.25)] + [loc(px, s * 6.5, pz) for px, pz in ((.5 - P.HX, 3.88), (-.7, 2.88), (.3, 2.88))]      # on the 1/2 in hole grid of the tubes
        m.add(f"Foot to rail screws 10-32 {n}", C.many(C.screw("10-32", .5), rail), asm="Hardware", mat="Steel, black oxide", lb=.02, qty=5, collide=False, explode=(0, 13 * s, 16))
        sp = SPINE_POST[s]
        m.add(f"Spine posts 1/2 hex {n}", C.many(C.standoff(1.122, .5, .2), [C.on_y(px, s * P.BOX_Y1, pz, s) for px, pz in sp]), asm="Hardware", mat="6061, bare", pn="1/4-20 x 1-1/8 hex standoff", vendor="AndyMark", lb=.06, qty=3, explode=(0, 14 * s, 12),
              note="Tie the plate to the spine rail so the belt bay cannot close up.", fits=("rail",))
        bo = [C.on_y(px, s * P.SPINE_Y1, pz, s) for px, pz in sp]
        fl = [C.on_y(px, s * (P.BOX_Y0 + SINK), pz, -s) for px, pz in sp]
        m.add(f"Spine post bolts 1/4-20 {n}", C.many(C.screw("1/4-20", 1.5), bo), asm="Hardware", mat="Steel, black oxide", lb=.06, qty=3, collide=False, explode=(0, 16 * s, 12))
        m.add(f"Spine post flat heads 1/4-20 {n}", C.many(C.screw("1/4-20", .625, "fhcs"), fl), asm="Hardware", mat="Steel, black oxide", lb=.035, qty=3, collide=False, explode=(0, 6 * s, 20))


def rotor_report(parts):
    """Weight (lb) and inertia (lb in2) of everything in the drum group, about the drum axis."""
    W, J, rows = 0.0, 0.0, []
    for p in parts:
        if p.group != "drum":
            continue
        w = j = 0.0
        for b in p.bodies:
            q = b.shape.moved(p.loc)
            for s in (q.solids() or [q]):
                k = MATERIALS[b.mat][0]
                v, c = s.volume / IN**3, s.center()
                w += v * k
                j += k * (s.matrix_of_inertia[1][1] / IN**5 + v * ((c.X / IN - P.FW[0])**2 + (c.Z / IN - P.FW[1])**2))
        f = p.lb / w if w else 1
        rows.append((p.name, p.lb, j * f)); W += p.lb; J += j * f
    return W, J, rows


def build():
    m = Model("Shooter")
    for s, nm in ((1, "Left"), (-1, "Right")):
        m.add(f"Box plate {nm[0]}", box_plate(s), asm="Box plates", explode=(0, 9 * s, 20), pn="Custom, 1/4 6061",
              note="Router-cut 1/4 in 6061. Carries every bearing, motor and the hood slot of its side.", fits=("bearing", "bushing", "Kraken", "rail", "tube"))
    drum(m), flywheel_drive(m), back(m), covers(m), stops(m), feet(m)
    return m.parts


if __name__ == "__main__":
    import time
    t0 = time.time()
    parts = build()
    W, J, rows = rotor_report(parts)
    for n, w, j in rows:
        print(f"  {n:40s} {w:6.3f} lb {j:7.3f} lb in2")
    print(f"drum rotor {W:.2f} lb, {J:.2f} lb in2")
    print(f"shooter: {len(parts)} parts, {sum(p.lb for p in parts):.2f} lb, built in {time.time() - t0:.0f} s")
    for p in sorted(parts, key=lambda p: -p.lb)[:14]:
        print(f"  {p.lb:6.3f}  {p.name}")
