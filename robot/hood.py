"""Hood: two geared 7075 ribs tied by three square tubes and a polycarb sheet, running on bearings in arc slots of the box plates.

Everything in group "hood" is modeled with the lip straight up (joint 0). Angles a are degrees behind the lip (use at(r, a)).
Drive: X44 12T to 60T gear, jackshaft, 18T:18T belt, pinion shaft, 16T pinions on both ribs (98.75:1). All teeth are phased for the stow
pose (hood 68), where the viewer has every drive shaft at zero.
"""
from .shooter import (ring, hull, seg, circ, solid_xz, pockets, radial, belt_angles, at_y, BELT, PIN_BLOCK, polar, Q, SINK, bolt_dirs)
from shapely.geometry import Polygon as SPoly
from shapely.ops import unary_union

from .lib import *
from . import params as P
from . import cots as C

at = lambda r, a: P.polar(r, 90.0 + a)
STEP = 360.0 / P.SECTOR_T
MESH = P.PIN_A - P.HOOD_MAX                     # polar angle that must hold a tooth center at joint 0
TUBE = .75
TUBE_H = (.75, .75, .50)                        # radial height; the third tube is flat so it passes the pinions
TUBE_R = [P.RIB_R0 + h / 2 + .005 for h in TUBE_H]               # tubes sit flat on the back of the sheet
TUBE_A = (3.4, 31.0, 47.0)                      # lip tube, second tube, third tube where the ribs leave the box plates
CORD_A, CORD_R = 109.5, 7.6                     # trip cord hole in the right rib tail
CORD_EYE = (-9.5, -0.76, 4.4)                   # eye of the hook latch lever (hooks.py)
_a = P.polar(CORD_R, 90 + P.HOOD_MAX + CORD_A)
CORD_PTS = [(_a[0], -4.93, _a[1]), (_a[0] - .12, -4.72, _a[1] - .12), (-6.6, -4.0, 4.42), (-7.9, -2.6, 4.36), (-8.75, -1.75, 3.41), (-9.38, -1.12, 4.25), CORD_EYE]      # stowed: 6.5 in with its slack
_cs = C.Spline(*[Vector(*p) for p in CORD_PTS])
CORD = dict(part="Hook trip cord", pts=[tuple(round(c, 3) for c in (_cs @ (i / 40))) for i in range(41)], hood=P.HOOD_MAX, taut=8.5, pull=11.0)     # how the viewers move it: straight at hood 8.5, then it turns the latch
RED, STEEL, BLK, ZN = "7075, red anodize", "4130 steel", "Steel, black oxide", "Steel, zinc"


def ex(r=0, y=0):
    """Explode vector of the hood group. The group turns, so the shared scheme's (-10, 0, 34) is turned back by the stow angle.
    r = extra inches toward the drum, along the middle of the sheet."""
    c, k, m = cos(radians(P.HOOD_MAX)), sin(radians(P.HOOD_MAX)), radians(125)
    return (-10 * c + 34 * k - r * cos(m), y, 10 * k + 34 * c - r * sin(m))


dx = lambda x=0, y=0, z=0: (-10 + x, y, 22 + z)                 # jackshaft and motor
px = lambda y=0, z=0: (-18, y, 23 + z)                           # pinion shaft: further back, so it stays clear of the hood


def inward(a, r, y):
    """Location on the inside of the hood: local +Z points at the drum axis (flat heads flush with the Seed side)."""
    x, z = at(r, a)
    A = radians(90 + a)
    return Plane(origin=(x * IN, y * IN, z * IN), x_dir=(0, 1, 0), z_dir=(-cos(A), 0, -sin(A))).location


@lru_cache(None)
def rib_2d():
    R0, tail, root = P.RIB_R0 + .004, 94.0, P.SECTOR_R - 1.25 / P.SECTOR_DP
    body = unary_union([ring(R0, P.RIB_LEAD_R, 90, 90 + P.RIB_LEAD_A), ring(R0, root - .004, 90, 90 + tail), ring(R0 + .2, root - .004, 90 + tail - 2, 90 + P.HOOD_TAIL)])
    body = body.buffer(.30, Q).buffer(-.30, Q).buffer(-.09, Q).buffer(.09, Q)
    lead = ring(R0, P.RIB_LEAD_R, 90, 90 + P.RIB_LEAD_A + 1.5)
    keep = [body.difference(body.buffer(-.20, Q))] + [circ(at(r, a), .40) for r, a in zip(TUBE_R, TUBE_A)]
    keep += [seg(at(P.RIB_LEAD_R - .1, 11.5), at(R0 + .1, 17.2), .20), seg(at(R0 + .1, 17.2), at(P.RIB_LEAD_R - .1, 22.9), .20)]
    cut = pockets(body.intersection(lead), unary_union(keep), .10, .16)
    a0 = MESH - 2 * STEP
    teeth = SPoly(C.sector_pts(P.FW, P.SECTOR_T, a0, 90 + P.HOOD_TAIL - .5) + [P.polar(7.6, 90 + P.HOOD_TAIL - .4 - i) for i in range(int(90 + P.HOOD_TAIL - .4 - a0) + 1)] + [P.polar(7.6, a0 - .2)])
    return unary_union([body.difference(unary_union(cut)), teeth.buffer(0)])


TUBE_SCREW = [(r + d, a) for r, a in zip(TUBE_R[:2], TUBE_A) for d in (-.19, .19)] + [(TUBE_R[2], TUBE_A[2])]


@lru_cache(None)
def rib(side):
    y = P.RIB_Y if side > 0 else (-P.RIB_Y[1], -P.RIB_Y[0])
    holes = [(*at(r, a), .10) for r, a in TUBE_SCREW] + [(*at(P.GUIDE_R, a), .095) for a in P.GUIDE_A] + ([(*at(CORD_R, CORD_A), .08)] if side < 0 else [])      # only the right rib pulls the cord
    s = solid_xz(rib_2d(), *y, holes=holes)
    cone = Cone(.099 * IN, .20 * IN, .116 * IN, align=(Align.CENTER, Align.CENTER, Align.MAX))
    return s - [cone.moved(C.on_y(at(r, a)[0], side * P.RIB_Y[1], at(r, a)[1], side)) for r, a in TUBE_SCREW]


@lru_cache(None)
def csk_rivet():
    return Cone(.094 * IN, .17 * IN, .07 * IN, align=(Align.CENTER, Align.CENTER, Align.MAX)) + cyl(.094, .24).moved(loc(0, 0, -.30)) - cyl(.04, .05).moved(loc(0, 0, -.04))


@lru_cache(None)
def guide_bearing():
    """R4 (1/4 x 5/8 x .196) shielded ball bearing, z = 0 .. .196."""
    s = cyl(P.GUIDE_BRG, .196, .125)
    g = cyl(.262, .02, .185)
    return s - g - g.moved(loc(0, 0, .176))


@lru_cache(None)
def keyed(shape_key, turn, af, length):
    """Gear or pulley whose teeth are turned by `turn` degrees while its hex bore stays at zero. shape_key: ('pulley', teeth, mm) or ('gear', teeth, width, pocket)."""
    k = shape_key
    s = C.pulley(k[1], k[2], bore="round", idia=.2) if k[0] == "pulley" else C.gear(k[1], k[2], bore="round", idia=.2, pocket=k[3])
    return s.moved(Location((0, 0, 0), (0, 0, turn))) - extrude(hexagon(af + .001), 2 * length * IN).moved(loc(0, 0, -length / 2))


def moving(m):
    s0, s1 = P.SHEET_R, P.SHEET_R + P.SHEET_T
    x = "Hood frame"
    m.add("Hood sheet, 3/32 polycarb", solid_xz(ring(s0, s1, 90, 90 + P.SHEET_TAIL), -5.25, 5.25), None, x, group="hood", mat="Polycarbonate, clear", pn="Custom, .093 polycarb", explode=ex(5), fits=("Seed",),
          note="Bends under a hit and springs back; the ribs and tubes carry the load.")
    lin = SPoly([at(s0 - P.LINER_T, a) for a in [.6 + i * 1.3 for i in range(21)]] + [at(s0 - .012, P.LINER_A + .4)] + [at(s0 - .012, a) for a in reversed([.6 + i * 1.3 for i in range(21)])])
    m.add("Hood liner, 1/8 HDPE", solid_xz(lin, -5.2, 5.2), None, x, group="hood", mat="Black plastic", lb=lin.area * 10.4 * .0347, pn="Custom, 1/8 HDPE", explode=ex(9), fits=("Seed",),
          note="Replaceable last 28 degrees. Smooth HDPE; a grippier strip can be swapped in for more spin.")
    for a, h, r, nm in zip(TUBE_A, TUBE_H, TUBE_R, ("Lip tube", "Second tube", "Third tube")):
        t = extrude(Rectangle(h * IN, TUBE * IN) - Rectangle((h - .125) * IN, (TUBE - .125) * IN), 9.99 * IN)
        plug = extrude(Rectangle((h - .127) * IN, (TUBE - .127) * IN), .6 * IN)
        q = at(r, a)
        m.add(f"{nm}, {'3/4 square' if h > .6 else '3/4 x 1/2'} x 1/16", [Body(t, None, "6061, black anodize"), Body(plug, None, "6061, bare"), Body(plug.moved(loc(0, 0, 9.39)), None, "6061, bare")], C.on_y(q[0], -4.995, q[1], 1, -(90 + a)), x, group="hood",
              mat="6061, black anodize", explode=ex(-5), fits=("Seed",), note="Ties both ribs into one box, so a side hit loads both plates." if a < 40 else "Ties the ribs right where they leave the box plates when the hood is raised.")
        ys = [-3.5 + 1.4 * i for i in range(6)]
        m.add(f"{nm} rivets, flush 3/16", C.many(csk_rivet(), [inward(a, s0 - .001, y) for y in ys]), asm="Hardware", group="hood", mat=ZN, pn="3/16 countersunk rivet", vendor="McMaster-Carr", lb=.05, qty=6, collide=False, explode=ex(7))
    m.add("Liner screws 8-32", C.many(C.screw("8-32", .5, "fhcs"), [inward(TUBE_A[0], s0 - P.LINER_T, y) for y in (-4.4, -2.8, 0, 2.8, 4.4)] + [inward(24.5, s0 - P.LINER_T, y) for y in (-4.4, -1.4, 1.4, 4.4)]),
          asm="Hardware", group="hood", mat=BLK, lb=.03, qty=9, collide=False, explode=ex(11))
    m.add("Liner nuts 8-32", C.many(C.nylock("8-32"), [radial(90 + 24.5, s1, y) for y in (-4.4, -1.4, 1.4, 4.4)]), asm="Hardware", group="hood", mat=ZN, lb=.012, qty=4, collide=False, explode=ex(-3))
    for s, n in ((1, "L"), (-1, "R")):
        Y = lambda a, b: (a, b) if s > 0 else (-b, -a)
        m.add(f"Hood rib {n}", rib(s), None, x, group="hood", mat=RED, pn="Custom, 1/4 7075", explode=ex(0, 5 * s), fits=("Hood pinion",),
              note="1/4 7075 with 20DP teeth cut in the edge (316T full circle). Deep lead section where it stands above the plates.")
        sp = [inward(6.5 + 10.6 * i, s0 - .001, s * 5.125) for i in range(9)]
        m.add(f"Hood sheet screws 6-32 {n}", C.many(C.screw("6-32", .3125, "fhcs"), sp), asm="Hardware", group="hood", mat=BLK, lb=.018, qty=9, collide=False, explode=ex(7, 0))
        sp = [C.on_y(at(r, a)[0], s * (P.RIB_Y[1] - SINK), at(r, a)[1], s) for r, a in TUBE_SCREW]
        m.add(f"Rib to tube screws 10-32 {n}", C.many(C.screw("10-32", .625, "fhcs"), sp), asm="Hardware", group="hood", mat=BLK, lb=.02, qty=5, collide=False, explode=ex(0, 8 * s))
        for i, a in enumerate(P.GUIDE_A):
            c = at(P.GUIDE_R, a)
            k = f"{n}{i + 1}"
            m.add(f"Guide bearing 5/8 OD {k}", guide_bearing(), at_y(c, s * 5.513, s), "Hood guides", group="hood", mat=ZN, pn="R4-2RS", vendor="Generic", lb=.012, explode=ex(0, 9 * s), fits=("shoulder screw",), note="Rolls in the arc slot of the box plate, .004 play.")
            pin = cyl(.18, .039).moved(loc(0, 0, .461)) + cyl(.1245, .25).moved(loc(0, 0, .211)) + cyl(.094, .46).moved(loc(0, 0, -.249)) - extrude(hexagon(.125), IN).moved(loc(0, 0, .44))
            m.add(f"Guide shoulder screw {k}", pin, at_y(c, s * 5.25, s), "Hood guides", group="hood", mat=BLK, pn="Custom, 1/4 shoulder", lb=.012, explode=ex(0, 10.5 * s), fits=("Guide", "Hood rib"))
            m.add(f"Guide spacer {k}", cyl(.195, .252, .126), at_y(c, s * 5.2555, s), "Hood guides", group="hood", mat="6061, bare", explode=ex(0, 7.5 * s), fits=("shoulder screw",))
            pad = ring(7.22, 7.97, 90 + a - 3.9, 90 + a + 3.9).buffer(-.12, Q).buffer(.12, Q)
            m.add(f"UHMW side pad {k}", solid_xz(pad, *Y(5.2505, 5.44), holes=[(*c, .20)]), None, "Hood guides", group="hood", mat="UHMW", pn="Custom, 3/16 UHMW", explode=ex(0, 6.5 * s), note="Keeps the hood centered between the plates with .06 per side.")
            sp = [C.on_y(at(7.46, a + d)[0], s * 5.436, at(7.46, a + d)[1], s) for d in (-2.7, 2.7)]
            m.add(f"Side pad screws 6-32 {k}", C.many(C.screw("6-32", .375, "fhcs"), sp), asm="Hardware", group="hood", mat=ZN, lb=.004, qty=2, collide=False, explode=ex(0, 7.5 * s))


def drive(m):
    x, J, N, MH = "Hood drive", P.JACK, P.PIN, P.M_H
    u = degrees(atan2(J[1] - MH[1], J[0] - MH[0]))              # motor to jackshaft
    wj, wn = u + 180 + 3.0, P.PIN_A + 180 + 180 / P.PIN_T        # tooth centers: 60T gear, 16T pinions. The shaft hexes share these angles
    bj, bn = belt_angles(BELT["hood"])
    yb = 6.27                                                   # belt pulleys start here on the right side
    m.add("Hood Kraken X44", C.X44(), C.on_y(MH[0], -P.BOX_Y0, MH[1], -1, 90), x, pn=C.PN["x44"][0], vendor=C.PN["x44"][1], lb=C.PN["x44"][2], explode=dx(0, 6, -4), fits=("Box plate", "spacer", "Hood motor"),
          note="98.75:1 to the hood. Holds position at a few amps.")
    m.add("Hood motor screws 10-32", C.many(C.screw("10-32", .5, "fhcs"), [C.on_y(px, -(P.BOX_Y1 - SINK), pz, -1) for px, pz in bolt_dirs("M_H")]), asm="Hardware", mat=BLK, lb=.016, qty=4, collide=False, explode=(0, -12, 20))
    m.add("Hood motor spacer, inner", cyl(.22, .07, .16), at_y(MH, -5.692, -1), x, group="m_hood", mat="6061, bare", lb=.001, pn="8 mm SplineXS spacer", vendor="WCP", explode=dx(0, -3, -4), fits=("Kraken",))
    m.add("Hood motor pinion 12T 20DP", C.gear(12, .5, bore="spline"), at_y(MH, -5.765, -1, u), x, group="m_hood", mat=STEEL, pn=C.PN["pin12"][0], vendor="WCP", lb=C.PN["pin12"][2], explode=dx(0, -4, -4), fits=("Hood gear", "Kraken"))
    m.add("Hood motor spacer, outer", cyl(.22, .705, .16), at_y(MH, -6.268, -1), x, group="m_hood", mat="6061, bare", lb=.007, pn="8 mm SplineXS spacer", vendor="WCP", explode=dx(0, -5.5, -4), fits=("Kraken",))
    m.add("Hood motor pinion screw", [Body(C.washer(.2, .4375, .05), None, ZN), Body(C.screw("10-32", .4).moved(loc(0, 0, .05)), None, BLK)], at_y(MH, -6.975, -1), "Hardware", group="m_hood", lb=.006, collide=False, explode=dx(0, -7, -4))
    # jackshaft
    m.add("Hood jackshaft, 1/2 hex", hex_shaft(12.53), at_y(J, -6.755, 1, wj), x, group="jack", mat="7075, clear anodize", pn="1/2 hex 7075, 12.5 long", vendor="WCP", explode=dx(), fits=("collar", "bearing"), note="Crosses to the left plate so the gear load is carried on two bearings 11 in apart.")
    for s, n in ((1, "L"), (-1, "R")):
        m.add(f"Jackshaft bearing {n}", Cots("bearing_hex_1125"), at_y(J, s * (P.BOX_Y0 - .062), -s, wj + 30), x, pn=C.PN["brg_hex"][0], vendor="WCP", lb=C.PN["brg_hex"][2], explode=dx(0, 3 * s), fits=("Box plate", "jackshaft"))
        m.add(f"Jackshaft collar {n}", Cots("hex_collar"), at_y(J, s * 5.245, s, wj), x, group="jack", pn=C.PN["collar"][0], vendor="WCP", lb=C.PN["collar"][2], explode=dx(0, 1.5 * s), fits=("jackshaft",))
    m.add("Hood gear 60T 20DP", keyed(("gear", 60, .5, True), 0.0, .5, 1.0), at_y(J, -5.765, -1, wj), x, group="jack", mat="7075, clear anodize", pn=C.PN["gear60"][0], vendor="WCP", lb=.21, explode=dx(0, -5), fits=("Hood motor pinion",))
    m.add("Hood pulley 18T, jackshaft", keyed(("pulley", 18, 9), bj - wj, .5, 1.0), at_y(J, -yb, -1, wj), x, group="jack", mat="6061, black anodize", pn="HTD 5M 18T, 9 mm, 1/2 hex", vendor="WCP", lb=.05, explode=dx(0, -7), fits=("Hood belt",))
    m.add("Jackshaft end screw", [Body(C.washer(.26, .75, .0625), None, ZN), Body(C.screw("1/4-20", .75).moved(loc(0, 0, .0625)), None, BLK)], at_y(J, -6.766, -1), "Hardware", group="jack", lb=.02, collide=False, explode=dx(0, -9))
    b = BELT["hood"]
    m.add("Hood belt 60T x 9", C.belt(b["c1"], b["t1"], b["c2"], b["t2"], b["y"][0], 9, b["teeth"]), None, x, mat="HTD belt", pn="HTD 5M, 300 mm x 9 mm", vendor="WCP", lb=.03, explode=dx(0, -7.5, 2), fits=("pulley",),
          note="The slipping part in a crash: it skips before the gear teeth see the load. The hood re-zeros on its hard stop.")
    # pinion shaft, clamped as one stack
    m.add("Hood pinion shaft, 3/8 hex", hex_shaft(13.18, .375), at_y(N, -6.755, 1, wn), x, group="pinion", mat=STEEL, pn="3/8 hex steel, 13.2 long", vendor="WCP", explode=px(0), fits=("bearing", "collar"), note="Steel, so both ribs move together.")
    m.add("Hood pinion spacer tube", cyl(.28, 9.68, .2185), C.on_y(N[0], -4.84, N[1]), x, group="pinion", mat="6061, black anodize", pn="Custom, .56 OD", explode=px(0, 3), note="Holds the pinions apart and stiffens the shaft.")
    blk = hull((N, .60), *[(q, .24) for q in PIN_BLOCK]).buffer(.0)
    for s, n in ((1, "L"), (-1, "R")):
        y = (5.75, 6.0) if s > 0 else (-6.0, -5.75)
        m.add(f"Hood pinion 16T 20DP {n}", C.gear(16, .40, "hex", .376), at_y(N, s * 4.848, s, wn), x, group="pinion", mat=STEEL, pn="16T 20DP steel, 3/8 hex", vendor="WCP", lb=.05, explode=px(3 * s), fits=("Hood rib",))
        m.add(f"Hood pinion spacer {n}", cyl(.265, .236, .2185), at_y(N, s * 5.257, s), x, group="pinion", mat="6061, bare", explode=px(4 * s))
        m.add(f"Pinion bearing block {n}", solid_xz(blk, *y, holes=[(*N, .4375)] + [(*q, .10) for q in PIN_BLOCK]), None, x, pn="Custom, 1/4 6061", explode=px(5.5 * s), fits=("bearing",))
        m.add(f"Pinion shaft bearing {n}", C.bearing(.375, .875, .28, .05, hexb=True).moved(Location((0, 0, 0), (0, 0, 0))), at_y(N, s * 6.05, s, wn), x, mat=ZN, pn="3/8 hex x 7/8 OD flanged", vendor="WCP", lb=.03, explode=px(7 * s), fits=("shaft", "block"))
        m.add(f"Pinion block screws 10-32 {n}", C.many(C.screw("10-32", .5), [C.on_y(q[0], s * 6.0, q[1], s) for q in PIN_BLOCK]), asm="Hardware", mat=BLK, lb=.012, qty=3, collide=False, explode=px(8 * s))
    m.add("Pinion shaft collar L", cyl(.40, .36) - extrude(hexagon(.376), IN) - box(-.5, 0, -.02, .02, 0, 1), at_y(N, 6.058, 1, wn), x, group="pinion", mat="6061, black anodize", pn="3/8 hex split collar", vendor="WCP", lb=.02, explode=px(9))
    m.add("Pinion shaft spacer R", cyl(.27, yb - 6.052, .2185), at_y(N, -6.051, -1), x, group="pinion", mat="6061, bare", explode=px(-9))
    m.add("Hood pulley 18T, pinion shaft", keyed(("pulley", 18, 9), bn - wn, .375, 1.0), at_y(N, -yb, -1, wn), x, group="pinion", mat="6061, black anodize", pn="HTD 5M 18T, 9 mm, 3/8 hex", vendor="WCP", lb=.05, explode=px(-10), fits=("Hood belt",))
    m.add("Pinion shaft end screw", [Body(C.washer(.2, .5625, .05), None, ZN), Body(C.screw("10-32", .5).moved(loc(0, 0, .05)), None, BLK)], at_y(N, -6.766, -1), "Hardware", group="pinion", lb=.01, collide=False, explode=px(-12))
    # trip cord, drawn slack at stow
    m.add("Hook trip cord", C.wire(CORD_PTS, .125), None, "Hook trip", mat="Wire, yellow", pn="1/8 Dyneema, 6.5 long", vendor="Generic", lb=.004, collide=True, explode=(-10, 0, 14),
          note="Slack over the whole shooting range. Goes tight at about hood 8.5 and lets the hook latch go near 7, which gravity and top hits cannot do.")
    m.add("Trip cord ferrule", Cylinder(.12 * IN, .26 * IN, rotation=(90, 0, 0)), Location((at(CORD_R, CORD_A)[0] * IN, -4.86 * IN, at(CORD_R, CORD_A)[1] * IN)), "Hook trip", group="hood", mat=ZN, pn="Crimp ferrule", vendor="McMaster-Carr", lb=.004, collide=False, explode=ex(0, -4))


def report(parts):
    """Moving weight, center of gravity and holding torque against the motor."""
    W, X, Z = 0.0, 0.0, 0.0
    for p in parts:
        if p.group != "hood":
            continue
        w = cx = cz = 0.0
        for b in p.bodies:
            q = b.shape.moved(p.loc)
            for s in (q.solids() or [q]):
                k = s.volume / IN**3 * MATERIALS[b.mat][0]
                c = s.center()
                w += k; cx += k * c.X / IN; cz += k * c.Z / IN
        W += p.lb; X += p.lb * cx / w; Z += p.lb * cz / w
    X, Z = X / W - P.FW[0], Z / W - P.FW[1]
    r, a0 = hypot(X, Z), degrees(atan2(Z, X))
    tq = [(abs(W * r * cos(radians(a0 + th))), th) for th in range(5, 70)]
    return W, r, a0 - 90, max(tq), W * r * cos(radians(a0 + P.HOOD_MAX))


def build():
    m = Model("Hood")
    moving(m), drive(m)
    return m.parts


if __name__ == "__main__":
    import time
    t0 = time.time()
    parts = build()
    W, r, a, (T, th), Ts = report(parts)
    kt, eff = 5.01 / 329 * 8.851, .85                           # X44 with FOC, lb-in per A
    print(f"moving hood {W:.2f} lb, center of gravity {r:.2f} in from the drum axis, {a:.1f} deg behind the lip")
    print(f"worst holding torque {T:.1f} lb-in at hood {th} deg = {T / P.HOOD_RATIO / eff / kt:.2f} A; at stow {abs(Ts):.1f} lb-in")
    print(f"X44 at 40 A gives {40 * kt * P.HOOD_RATIO * eff:.0f} lb-in at the hood ({40 * kt * P.HOOD_RATIO * eff / T:.0f}x), stall {5.01 * 8.851 * P.HOOD_RATIO * eff:.0f} lb-in, ratio {P.HOOD_RATIO:.2f}:1")
    print(f"hood module: {len(parts)} parts, {sum(p.lb for p in parts):.2f} lb with motor and drive, built in {time.time() - t0:.0f} s")
    for p in sorted(parts, key=lambda p: -p.lb)[:14]:
        print(f"  {p.lb:6.3f}  {p.name}")
