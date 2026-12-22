"""The lane: polycarbonate floor on two hex posts and two keel ribs, rollers L1, L2 and the kicker, and their motors.

Every roller is the same stack on a live 1/2 hex shaft: bearing, spacer, 3 in flex wheel, 2 in tube roller, flex wheel, spacer,
bearing, pulled tight by a screw and washer in each shaft end. Shared roller and hole helpers at the top are used by intake.py too.
Side-view shapes are (x, z) in inches; lane shapes are (s, h) or (s, y, h): s up the lane from the lip, h above its floor.
"""
from functools import lru_cache
from math import asin, acos, atan2, cos, degrees, hypot, pi, radians, sin

from build123d import Rectangle, Location, Plane, Polygon, Circle, Line, ThreePointArc, Wire, Face, Sketch, Cone, Align, fillet
from shapely.geometry import LineString, Point, Polygon as Shape2
from shapely.ops import unary_union

from . import params as P
from . import cots as C
from .kinematics import BELTS
from .lib import IN, Model, box, cyl, extrude, hex_shaft, hexagon, loc, round_tube, _xz

ALU, BLK, STL, ZNC = "6061, clear anodize", "6061, black anodize", "Steel, black oxide", "Steel, zinc"
SHAFT, PC, RUB, NYL = "7075, clear anodize", "Polycarbonate, clear", "Silicone 45A, red", "Printed nylon-CF"
BELT = {b["name"]: b for b in BELTS}


# ---------------------------------------------------------------- frames
def in_lane(s=0.0, y=0.0, h=0.0, rz=0.0):
    """Location with local X up the lane and local Z out of its floor. `y` is the robot's Y (local Y points to -y)."""
    c, n = P._u, P._n
    x, z = P.lane(s, h)
    return Plane(origin=(x * IN, y * IN, z * IN), x_dir=(c[0], 0, c[1]), z_dir=(n[0], 0, n[1])).location * Location((0, 0, 0), (0, 0, rz))


def at_y(c, y, sign=1, roll=0):
    return C.on_y(c[0], y, c[1], sign, roll)


def side(sketch, y0, y1):
    """Extrude a sketch drawn in (x, -z) from y0 to y1."""
    return extrude(sketch, (y1 - y0) * IN).moved(Location((0, y0 * IN, 0), (-90, 0, 0)))


def circle(x, z, r):
    return Circle(r * IN).moved(Location((x * IN, -z * IN, 0)))


# ---------------------------------------------------------------- plate outlines with true arcs, truss pockets, countersinks
def round_path(circles):
    """Closed (x, z) outline that runs counter-clockwise around circles (x, z, r), joined by tangent lines. r < 0 = inside corner."""
    n, segs = len(circles), []
    for i in range(n):
        (x0, z0, r0), (x1, z1, r1) = circles[i], circles[(i + 1) % n]
        a = atan2(z1 - z0, x1 - x0) + asin((r0 - r1) / hypot(x1 - x0, z1 - z0))
        segs.append((a, (x0 + r0 * sin(a), z0 - r0 * cos(a)), (x1 + r1 * sin(a), z1 - r1 * cos(a))))
    f = lambda p: (p[0] * IN, -p[1] * IN)
    edges = []
    for i in range(n):
        a, p, q = segs[i]
        b, p2, _ = segs[(i + 1) % n]
        x, z, r = circles[(i + 1) % n]
        edges.append(Line(f(p), f(q)))
        t = (b - a) % (2 * pi) if r > 0 else -((a - b) % (2 * pi))
        m = a + t / 2
        edges.append(ThreePointArc(f(q), f((x + r * sin(m), z - r * cos(m))), f(p2)))
    return Sketch() + Face(Wire(edges)), segs


def inset(segs, d):
    """Straight-sided polygon d inside the tangent lines of round_path (convex outlines)."""
    out = []
    for (a, p, _), (b, q, _) in zip(segs, segs[1:] + segs[:1]):
        p, q = (p[0] - d * sin(a), p[1] + d * cos(a)), (q[0] - d * sin(b), q[1] + d * cos(b))
        k = cos(a) * sin(b) - sin(a) * cos(b)
        if abs(k) < .03:
            continue
        t = ((q[0] - p[0]) * sin(b) - (q[1] - p[1]) * cos(b)) / k
        out.append((p[0] + t * cos(a), p[1] + t * sin(a)))
    return out


def _arcs(ring):
    """Dense (x, z) ring -> sketch edges: runs of short steps become true arcs, the rest lines."""
    p = ring[:-1] if ring[0] == ring[-1] else list(ring)
    n = len(p)
    step = [hypot(p[(i + 1) % n][0] - p[i][0], p[(i + 1) % n][1] - p[i][1]) for i in range(n)]
    k = max(range(n), key=lambda i: step[i])
    p, step = p[k:] + p[:k] + [p[k]], step[k:] + step[:k]
    f = lambda q: (q[0] * IN, -q[1] * IN)

    def fits(i, j):
        (x1, y1), (x2, y2), (x3, y3) = p[i], p[(i + j) // 2], p[j]
        d = 2 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2))
        if abs(d) < 1e-7:
            return False
        a, b, c = x1 * x1 + y1 * y1, x2 * x2 + y2 * y2, x3 * x3 + y3 * y3
        cx, cy = (a * (y2 - y3) + b * (y3 - y1) + c * (y1 - y2)) / d, (a * (x3 - x2) + b * (x1 - x3) + c * (x2 - x1)) / d
        r = hypot(x1 - cx, y1 - cy)
        return all(abs(hypot(q[0] - cx, q[1] - cy) - r) < 8e-4 for q in p[i:j + 1])
    out, i = [], 0
    while i < n:
        j = i + 1
        if step[i] < .03:
            while j < n and step[j] < .03 and (j - i < 2 or fits(i, j + 1)):
                j += 1
        if j - i >= 3 and fits(i, j):
            out.append(ThreePointArc(f(p[i]), f(p[(i + j) // 2]), f(p[j])))
        else:
            j = i + 1
            out.append(Line(f(p[i]), f(p[j])))
        i = j
    return out


def pockets(poly, ribs, lands, rad=.19, least=.6):
    """Truss pockets: `poly` minus ribs (a, b, width) and round lands (x, z, r). Every corner gets radius `rad`; slivers stay solid."""
    cell = Shape2(poly) - unary_union([LineString([a, b]).buffer(w / 2, cap_style="flat") for a, b, w in ribs] + [Point(x, z).buffer(r, quad_segs=64) for x, z, r in lands])
    cell = cell.buffer(-rad, quad_segs=24).buffer(rad, quad_segs=24)
    return [Face(Wire(_arcs(list(g.exterior.coords)))) for g in getattr(cell, "geoms", [cell]) if g.area >= least]


@lru_cache(None)
def csk(size="10-32", t=.25):
    """Cutter for a flat-head screw: clearance hole t deep plus its cone, seat at z = 0, going to -Z."""
    d, fd = C.SCREW[size][0], C.SCREW[size][5]
    cone = Cone(d / 2 * IN, (fd / 2 + .012) * IN, ((fd - d) / 2 + .012) * IN, align=(Align.CENTER, Align.CENTER, Align.MAX))
    return cone.moved(loc(0, 0, .002)) + cyl(d / 2 + .006, t + .1).moved(loc(0, 0, -t - .05))


# ---------------------------------------------------------------- round parts, axis on Z from z = 0
@lru_cache(None)
def ring(od, idia, h):
    return cyl(od / 2, h, idia / 2)


@lru_cache(None)
def hex_ring(od, h, af=.503):
    return cyl(od / 2, h) - extrude(hexagon(af), h * IN)


@lru_cache(None)
def hub(plug=.5, od=2.0, wall=.0625, flange=.05):
    """Machined end hub: a shouldered plug for a 2 in tube with a 1/2 hex bore. Outer face at z = 0, plug toward -Z."""
    r, L = od / 2 - wall - .003, flange + plug
    s = cyl(od / 2, flange).moved(loc(0, 0, -flange)) + cyl(r, plug).moved(loc(0, 0, -L))
    s = s - cyl(r - .14, plug - .22, .46).moved(loc(0, 0, -L))
    s = s - [cyl(.14, 2).moved(loc(x, y, -1)) for x, y in C.spun(.63, 6, 30)]
    return s - extrude(hexagon(.503), 2 * IN).moved(loc(0, 0, -1))


@lru_cache(None)
def spring_pins(n=3, r=1.0, length=.42):
    """Radial 3/16 pins flush with the tube, in the plane z = 0."""
    p = cyl(.094, length, .05).moved(loc(0, 0, r - length + .001)).moved(Location((0, 0, 0), (0, 90, 0)))
    return C.many(p, [Location((0, 0, 0), (0, 0, 360 / n * i)) for i in range(n)])


def belt_phase(b):
    """Robot-frame polar angle (deg) of one belt tooth on each pulley, so pulley grooves can be lined up with it."""
    r1, r2 = P.pitch_r(b["t1"]), P.pitch_r(b["t2"])
    dx, dz = b["c2"][0] - b["c1"][0], b["c2"][1] - b["c1"][1]
    d, base = hypot(dx, dz), atan2(dz, dx)
    phi = acos((r1 - r2) / d)
    l0, l1 = (2 * pi - 2 * phi) * r1, d * sin(phi)
    st = (l0 + 2 * l1 + 2 * phi * r2) / b["teeth"]
    k = int((l0 + l1 + phi * r2) / st)
    return degrees(base + phi + 6.5 * st / r1), degrees(base - phi + ((k + .5) * st - l0 - l1) / r2)


def toothed(teeth, width, angle, sign=1, bore="hex", trim=False):
    """cots.pulley whose grooves match a belt tooth at robot angle `angle`. trim: leave off the first flange (it shares its neighbor's)."""
    s = C.pulley(teeth, width, bore="round" if bore == "hex" else bore, idia=.3).moved(Location((0, 0, 0), (0, 0, -angle if sign > 0 else angle)))
    if trim:
        s = s - cyl(3, .05)
    return s - extrude(hexagon(.503), 2 * IN) if bore == "hex" else s


def make_belt(m, key, name, asm, pn, lb, explode, note=""):
    b = BELT[key]
    s = C.belt(b["c1"], b["t1"], b["c2"], b["t2"], b["y"][0], 15 if b["y"][1] - b["y"][0] > .5 else 9, b["teeth"])
    m.add(name, s, asm=asm, mat="HTD belt", pn=pn, vendor="WCP / Gates", lb=lb, explode=explode, note=note, fits=("pulley", "hub"))


# ---------------------------------------------------------------- model
IN_FACE, BRG_IN = P.LANE_Y, P.LANE_Y - .0625             # bearing flange sits on the inside face of the box plate
TUBE = 2.25                                              # half length of the roller tube between the flex wheels
UP, OUT = (2, 0, 17), 9.0
FLOOR = (0, 0, 9)


def shaft_ends(m, name, c, grp, y_right, y_left, asm, explode):
    """A 1/4-20 screw and washer in each end of the hex shaft: they clamp the stack through the bearing inner races."""
    spots = [at_y(c, y_left + .062), at_y(c, y_right - .062, -1)]
    m.add(f"{name} shaft end screws 1/4-20 x 3/4", C.many(C.screw("1/4-20", .75), spots), asm=asm + " Hardware", mat=STL, pn="1/4-20 x 0.75 BHCS", vendor="McMaster-Carr", lb=.026, group=grp, qty=2, collide=False, explode=explode)
    spots = [at_y(c, y_left), at_y(c, y_right, -1)]
    m.add(f"{name} shaft end washers", C.many(C.washer(.26, .75, .06), spots), asm=asm + " Hardware", mat=ZNC, pn="1/4 x 3/4 OD washer", vendor="McMaster-Carr", lb=.012, group=grp, qty=2, fits=("bearing", "shaft"), explode=explode)


def lane_roller(m, name, c, grp, y_right, y_left):
    """One cradle roller. y_right / y_left: where the outside end washers sit."""
    asm, e = f"{name} roller", UP
    m.add(f"{name} shaft, 1/2 hex", hex_shaft(round(y_left - y_right - .02, 4)), at_y(c, y_right + .01), asm, mat=SHAFT, group=grp, explode=e, fits=("bearing", "collar"), note="7075 hex, 1/4-20 tapped both ends")
    m.add(f"{name} roller tube", round_tube(2 * TUBE, 2.0, .0625), at_y(c, -TUBE), asm, mat="6061, bare", group=grp, explode=e, fits=("hub", "Seed"))
    m.add(f"{name} silicone sleeve", ring(2 * P.ROLL, 2.0, 3.8), at_y(c, -1.9), asm, mat=RUB, pn="Silicone tube 2.0 x 1/16, 45A", vendor="WCP", lb=.10, group=grp, explode=e, fits=("Seed",))
    m.add(f"{name} roller hub", hub(), [at_y(c, TUBE + .05), at_y(c, -TUBE - .05, -1)], asm, mat=ALU, group=grp, explode=e, fits=("tube", "shaft", "Seed"))
    m.add(f"{name} hub spring pins", C.many(spring_pins(), [at_y(c, 2.07), at_y(c, -2.07, -1)]), asm=asm + " Hardware", mat=ZNC, pn="3/16 x 7/16 spring pin", vendor="McMaster-Carr", lb=.012, group=grp, qty=6, collide=False, explode=e,
          note="Flush drive pins: nothing sticks out to cut the foam")
    m.add(f"{name} flex wheel 3 in", C.flex_wheel(2 * P.CRADLE_R, P.CRADLE_W, .503), [at_y(c, P.CRADLE_Y - .5), at_y(c, -P.CRADLE_Y + .5, -1)], asm, mat="Flex wheel, 45A", pn=C.PN["flex3"][0], vendor="WCP", lb=C.PN["flex3"][2], group=grp, explode=e,
          fits=("Seed", "shaft"), note="The pair cradles the football's shoulders so it stays broadside")
    m.add(f"{name} shaft spacer", hex_ring(.75, round(BRG_IN - 3.31, 4)), [at_y(c, 3.30), at_y(c, -3.30, -1)], asm, mat=BLK, group=grp, explode=e, fits=("shaft",))
    m.add(f"{name} bearing", C.bearing(.5, hexb=True), [at_y(c, BRG_IN, -1), at_y(c, -BRG_IN)], asm, mat=ZNC, pn=C.PN["brg_hex"][0], vendor="WCP", lb=C.PN["brg_hex"][2], explode=e, fits=("shaft", "plate"),
          note="Flange on the inside face: the roller stack keeps it seated")
    shaft_ends(m, name, c, grp, y_right, y_left, asm, e)


def motor_pulley(m, name, c, grp, sign, teeth, width, angle, asm, explode):
    """Spline pulley on a Kraken shaft: spacer, pulley, spacer and a flush retaining cap that stays inside the belt bay."""
    w, y = C.pulley_w(width), lambda v: sign * v
    hw = dict(asm=asm + " Hardware", group=grp, explode=explode)
    m.add(f"{name} motor pulley {teeth}T", toothed(teeth, width, angle, sign, "spline"), at_y(c, y(P.BAY + .01), sign), asm, mat=ALU, pn=f"{teeth}T HTD 5M x {width}, SplineXS", vendor="WCP", group=grp, explode=explode, fits=("belt", "Kraken"))
    m.add(f"{name} motor spacer, inner", ring(.56, .32, .11), at_y(c, y(5.698), sign), mat=ZNC, fits=("Kraken",), **hw)
    m.add(f"{name} motor spacer, outer", ring(.56, .32, round(6.754 - P.BAY - .012 - w, 4)), at_y(c, y(P.BAY + .012 + w), sign), mat=ZNC, fits=("Kraken",), **hw)
    m.add(f"{name} motor shaft cap", ring(.56, .20, .085) - csk("10-32", .085).moved(loc(0, 0, .085)), at_y(c, y(6.755), sign), mat=ZNC, fits=("Kraken",), **hw)
    m.add(f"{name} motor shaft screw 10-32 x 3/8", C.screw("10-32", .375, "fhcs"), at_y(c, y(6.84), sign), mat=STL, pn="10-32 x 0.375 FHCS", vendor="McMaster-Carr", lb=.003, collide=False, **hw)


BOLT_ANGLES = (30, 120, 210, 300)                        # robot-frame polar angles of the motor bolts, both motors


def motor_bolts(c, r, y, sign, shape):
    return C.many(shape, [at_y((c[0] + r * cos(radians(a)), c[1] + r * sin(radians(a))), y, sign) for a in BOLT_ANGLES])


KEEL_Y = (1.80, 2.05)
RIB_SCREW_S = (8.75, 13.45, 15.4, 17.35)
POST_SCREW_Y = (-4.4, 0.0, 4.4)
JOINT = P.S_NECK                                         # mouth floor and lane floor meet here, on the rear cross tube of the intake
JOINT_Y = (-4.6, -2.3, 0.0, 2.3, 4.6)
POST_S = [P.lane_s(p) for p in P.LANE_POSTS]


def floor_and_posts(m):
    s0, s1, w = JOINT + .01, P.SF - .015, 5.475
    screws8 = [(s, sy * sum(KEEL_Y) / 2) for s in RIB_SCREW_S for sy in (1, -1)]
    screws10 = [(s, y) for s in POST_S for y in POST_SCREW_Y] + [(JOINT + .27, y) for y in JOINT_Y]
    f = extrude(fillet(Rectangle((s1 - s0) * IN, 2 * w * IN).vertices(), .12 * IN), .125 * IN).moved(loc((s0 + s1) / 2, 0, -.125))
    f = f - [csk("8-32", .13).moved(loc(s, -y)) for s, y in screws8] - [csk("10-32", .13).moved(loc(s, -y)) for s, y in screws10]
    m.add("Lane floor, 1/8 polycarbonate", f, in_lane(), "Lane floor", mat=PC, explode=FLOOR, fits=("Seed",), note="Runs straight into the fixed back plate at the tangent point")
    m.add("Lane floor screws 8-32 x 1/2", C.many(C.screw("8-32", .5, "fhcs"), [in_lane(s, y) for s, y in screws8]), asm="Lane floor Hardware", mat=STL, pn="8-32 x 0.5 FHCS", vendor="McMaster-Carr", lb=.003 * len(screws8), qty=len(screws8), collide=False, explode=(0, 0, 11))
    m.add("Lane floor screws 10-32 x 1/2", C.many(C.screw("10-32", .5, "fhcs"), [in_lane(s, y) for s, y in screws10]), asm="Lane floor Hardware", mat=STL, pn="10-32 x 0.5 FHCS", vendor="McMaster-Carr", lb=.004 * len(screws10), qty=len(screws10), collide=False, explode=(0, 0, 11))
    post = hex_shaft(10.99)
    for i, p in enumerate(P.LANE_POSTS):
        n = ("front", "rear")[i]
        m.add(f"Lane floor post, {n}", post, at_y(p, -5.495, 1, P.ALPHA), "Lane floor", mat=ALU, explode=(0, 0, 6), fits=("keel", "pad"), note="1/2 hex, 1/4-20 tapped ends, also ties the box plates below the lane")
        m.add(f"Lane floor pad, {n}", box(-.13, .13, -5.4, 5.4, 0, .026), in_lane(POST_S[i], 0, -.1525), "Lane floor", mat="Black plastic", pn="1/32 neoprene strip", vendor="McMaster-Carr", lb=.01, explode=(0, 0, 7.5), fits=("post", "floor", "keel"))
        m.add(f"Lane post bolts 1/4-20 x 3/4, {n}", C.many(C.screw("1/4-20", .75), [at_y(p, 5.75), at_y(p, -5.75, -1)]), asm="Lane floor Hardware", mat=STL, pn="1/4-20 x 0.75 BHCS", vendor="McMaster-Carr", lb=.026, qty=2, collide=False, explode=(0, 0, 6))
    # keel ribs: carry the floor over the motors to the back plate, clear of the cross tube and the hood rib tails
    (ax, az), (bx, bz) = P.LANE_POSTS
    end = P.SF - .55
    pts = [P.lane(POST_S[0] - .52, -.126), P.lane(end, -.126), P.lane(end, -.50), (-6.3, 4.62), (-2.45, 3.40), (bx - .30, bz - .43), (bx + .30, bz - .43), (P.CROSS_X[0] + .05, 2.84), (P.CROSS_X[1] + .15, 2.82), (ax - .42, az - .43), (ax + .35, az - .43), (ax + .50, az - .15)]
    sk = Polygon(*_xz(pts), align=None)
    try:
        sk = fillet(sk.vertices(), .08 * IN)
    except Exception:
        print("keel rib corners left sharp")
    sk = sk - [hexagon(.506).moved(Location((x * IN, -z * IN, 0), (0, 0, P.ALPHA))) for x, z in P.LANE_POSTS]
    rib = side(sk, 0, KEEL_Y[1] - KEEL_Y[0])
    m.add("Lane floor keel rib", rib, [loc(0, KEEL_Y[0]), loc(0, -KEEL_Y[1])], "Lane floor", mat=ALU, explode=(0, 0, 4), fits=("post",), note="Holds the floor flat between the rear post and the back plate")


def build():
    m = Model("Lane")
    floor_and_posts(m)
    y_brg = P.BOX_Y1 + .006
    w9, w15 = C.pulley_w(9), C.pulley_w(15)
    y2 = P.BAY + .01                                         # first pulley in a belt bay
    y3 = y2 + w9 - .05                                       # second one, right bay: shares a flange with the first
    lane_roller(m, "L1", P.L1, "l1", -y_brg, 9.518)
    lane_roller(m, "L2", P.L2, "l2", -(y3 + w9 + .003), y_brg)
    lane_roller(m, "Kicker", P.KICK, "kicker", -(y3 + w9 + .003), y_brg)
    # left bay: the intake stage. One motor turns L1, and L1 turns R2 and R1 through the belts outside the mouth plates.
    a, b, out = belt_phase(BELT["roll"]), belt_phase(BELT["k_l2"]), (2, OUT, 17)
    asm, shim = "Roller drive", hex_ring(.75, .054)
    m.add("L1 bearing shim", shim, at_y(P.L1, 5.753), asm + " Hardware", mat=ZNC, group="l1", explode=out, fits=("shaft", "bearing"))
    m.add("L1 pulley 30T x 15 mm", toothed(30, 15, a[1]), at_y(P.L1, y2), asm, mat=ALU, pn="30T HTD 5M x 15, 1/2 hex", vendor="WCP", group="l1", explode=out, fits=("belt", "shaft"))
    m.add("L1 shaft collar", C.Cots("hex_collar"), at_y(P.L1, y2 + w15 + .003 + .1875), asm, mat=ALU, pn=C.PN["collar"][0], vendor="WCP", lb=C.PN["collar"][2], group="l1", explode=out, fits=("shaft",))
    make_belt(m, "roll", "Roller belt 650-5M-15", asm, "650-5M-15 (130T)", .065, out, "18T to 30T on the exact center distance, so no tensioner")
    mot = (0, OUT, 4)
    m.add("Roller Kraken X60", C.X60(), at_y(P.M_R, P.LANE_Y, 1, -90), asm, mat="Black plastic", pn=C.PN["x60"][0], vendor=C.PN["x60"][1], lb=C.PN["x60"][2], explode=(0, 5, 4), fits=("plate", "pulley", "motor s"), note="Intake stage: turns L1, R2 and R1. Stops while two Seeds are parked")
    m.add("Roller motor bolts 10-32 x 1/2", motor_bolts(P.M_R, C.X60_BC / 2, P.BOX_Y1, 1, C.screw("10-32", .5)), asm=asm + " Hardware", mat=STL, pn="10-32 x 0.5 BHCS", vendor="McMaster-Carr", lb=.016, qty=4, collide=False, explode=mot)
    motor_pulley(m, "Roller", P.M_R, "m_roll", 1, P.ROLL_T[0], 15, a[0], asm, mot)
    # right bay: the hold stage. The kicker motor also turns L2, so the first Seed sits between two stopped rollers while the second loads.
    k, out = belt_phase(BELT["kick"]), (2, -OUT, 17)
    asm = "Kicker drive"
    m.add("Kicker bearing shim", shim, at_y(P.KICK, -5.753, -1), asm + " Hardware", mat=ZNC, group="kicker", explode=out, fits=("shaft", "bearing"))
    m.add("Kicker pulley 36T x 9 mm", toothed(36, 9, k[1], -1), at_y(P.KICK, -y2, -1), asm, mat=ALU, pn="36T HTD 5M x 9, 1/2 hex", vendor="WCP", group="kicker", explode=out, fits=("belt", "shaft"))
    m.add("Kicker pulley 24T x 9 mm", toothed(24, 9, b[0], -1, trim=True), at_y(P.KICK, -y3, -1), asm, mat=ALU, pn="24T HTD 5M x 9, 1/2 hex", vendor="WCP", group="kicker", explode=out, fits=("belt", "shaft"))
    m.add("L2 bay spacer", hex_ring(.75, round(y3 - 5.756, 4)), at_y(P.L2, -5.753, -1), asm, mat=BLK, group="l2", explode=out, fits=("shaft", "bearing"))
    m.add("L2 pulley 24T x 9 mm", toothed(24, 9, b[1], -1), at_y(P.L2, -y3, -1), asm, mat=ALU, pn="24T HTD 5M x 9, 1/2 hex", vendor="WCP", group="l2", explode=out, fits=("belt", "shaft"))
    make_belt(m, "k_l2", "Kicker to L2 belt 315-5M-9", asm, "315-5M-9 (63T)", .02, out, "Center distance 0.017 under nominal: turns freely, no tensioner")
    make_belt(m, "kick", "Kicker belt 575-5M-9", asm, "575-5M-9 (115T)", .036, out, "18T to 36T on the exact center distance, so no tensioner")
    mot = (0, -OUT, 4)
    m.add("Kicker Kraken X44", C.X44(), at_y(P.M_K, -P.LANE_Y, -1, 90), asm, mat="Black plastic", pn=C.PN["x44"][0], vendor=C.PN["x44"][1], lb=C.PN["x44"][2], explode=(0, -5, 4), fits=("plate", "pulley", "motor s"), note="Holds the first Seed, then meters it into the drum")
    m.add("Kicker motor bolts 10-32 x 1/2", motor_bolts(P.M_K, C.X44_BC / 2, -P.BOX_Y1, -1, C.screw("10-32", .5, "fhcs")), asm=asm + " Hardware", mat=STL, pn="10-32 x 0.5 FHCS", vendor="McMaster-Carr", lb=.016, qty=4, collide=False, explode=mot)
    motor_pulley(m, "Kicker", P.M_K, "m_kick", -1, P.KICK_T[0], 9, k[0], asm, mot)
    return m.parts
