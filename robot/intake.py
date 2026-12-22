"""The fixed intake in the bumper gap: two truss plates, rollers R1 and R2, the mouth floor and the guides that narrow the lane.

The plates are held four ways: three screws into the plug of the front corner rail, a foot angle on the outer cross rail, the
stiffener and cross tube under the mouth floor, and the dead steel axle of R1, which is the only tie across the mouth.
R1 comes out with two 3/8 bolts. R2 is a live hex shaft: vector wheels outboard, a gripped tube in the middle.
"""
from functools import lru_cache
from math import atan2, cos, hypot, radians, sin, sqrt

from build123d import Rectangle, Location, Polygon, Plane, Line, ThreePointArc, Wire, Face, Sketch, fillet, mirror, revolve, Axis

from . import params as P
from . import cots as C
from .lane import (ALU, BLK, STL, ZNC, SHAFT, PC, RUB, NYL, BELT, JOINT, JOINT_Y, at_y, belt_phase, circle, csk, hex_ring, hub, in_lane, inset, make_belt,
                   pockets, ring, round_path, shaft_ends, side, spring_pins, toothed)
from .lib import IN, Body, Model, box, cyl, extrude, hex_shaft, hexagon, loc, plate_xy, poly_xz, rect_tube, round_tube, _xz

Y0, Y1 = 9.2, 9.45                                       # mouth plate, inner and outer face
ALL, ROLL_E, FLOOR_E = (15, 0, 4), (18, 0, 8), (15, 0, 0)
END = 8.6                                                # rollers end here; the belts run outside of it
STEEL = "4130 steel"

# ---------------------------------------------------------------- mouth plate (x, z)
STIFF_S = 3.0                                            # 1/2 hex stiffener behind the lip
STIFF = P.lane(STIFF_S, -.405)
TUBE_H = -.5005                                          # center of the 1 x 3/4 cross tube under the joint of both floors
TUBE_BOLTS = [P.lane(JOINT + d, TUBE_H) for d in (-.28, .28)]
FRONT = [(13.25, z) for z in (2.25, 2.75, 3.25)]         # 10-32 into the WCP-0374 plug in the front corner rail
FOOT = [(x, z) for x in (4.70, 5.42) for z in (2.0, 3.5)]  # foot angle to plate
FOOT_RAIL = [(y, z) for y in (10.25, 10.75) for z in (2.25, 3.25)]   # foot angle to cross rail
RADIO = [(6.45, 8.08), (7.75, 7.69), (4.9, 6.45), (7.75, 6.35)]
GUIDE_BOLTS = [(9.42, 4.10), (9.80, 1.62)]               # guide wall to plate, tapped
SKID = (9.95, 1.0)                                       # the plate bottoms are sleds beside the lip
WINDOW = (5.15, 2.25, 3.25)                              # wire window around the cross-rail pass-through: to x, z0, z1
OUTLINE = [(4.62, 1.46, .35), (STIFF[0], STIFF[1], .42), (SKID[0], SKID[1], .48), (13.20, 2.27, .42), (P.R1[0], P.R1[1], .98), (P.R2[0], P.R2[1], .87), (P.L1[0], P.L1[1], .85)]


OUTLINE_R = OUTLINE[:-1] + [(4.74, 3.66, .46)]            # nothing reaches L1 on the right, so that plate stops at R2


@lru_cache(None)
def mouth_plate(left):
    """Left: carries the L1 shaft end, its belt and the radio. Right: only R1 and R2."""
    sk, segs = round_path(OUTLINE if left else OUTLINE_R)
    ft = (5.0, 3.68)
    r1, r2, l1, front = P.R1, P.R2, P.L1, (13.25, 2.9)
    up = lambda p, d: (p[0] + d * sin(radians(17)), p[1] + d * cos(radians(17)))
    ribs = [(up(l1, .28), up(r2, .28), 1.06), (r1, SKID, .28), (r2, SKID, .28), (r2, front, .26), (RADIO[1], RADIO[3], .28), (RADIO[3], STIFF, .28), (RADIO[2], RADIO[3], .26), (RADIO[3], ft, .26), (l1, RADIO[2], .28), (RADIO[2], ft, .34),
            ((5.5, 3.6), STIFF, .28), ((4.2, 2.75), (5.78, 2.75), 2.1), ((13.25, 1.8), (13.25, 3.72), .80)]
    if not left:
        ribs = [(r1, r2, .60), (r1, SKID, .28), (r2, SKID, .28), (r2, front, .26), (r2, STIFF, .28), (r2, ft, .30), ((5.5, 3.6), STIFF, .28), ((4.2, 2.75), (5.78, 2.75), 2.1), ((13.25, 1.8), (13.25, 3.72), .80)]
    lands = [(*r1, .70), (*r2, .86), (*STIFF, .42), (*SKID, .34)] + ([(*l1, .86)] if left else []) + [(x, z, .30) for x, z in (RADIO if left else []) + GUIDE_BOLTS] + [(x, z, .36) for x, z in TUBE_BOLTS]
    sk = sk - pockets(inset(segs, .32), ribs, lands)
    holes = [(*r2, .5625), (*r1, .1905), (*STIFF, .13)] + ([(*l1, .5625)] if left else []) + [(x, z, .1005) for x, z in FOOT + TUBE_BOLTS] + [(x, z, .095) for x, z in GUIDE_BOLTS] + ([(x, z, .098) for x, z in RADIO] if left else [])
    sk = sk - [circle(*h) for h in holes]
    x1, z0, z1 = WINDOW
    win = Rectangle(2.0 * IN, (z1 - z0) * IN)
    sk = sk - fillet(win.vertices(), .3 * IN).moved(Location(((x1 - 1.0) * IN, -(z0 + z1) / 2 * IN, 0)))
    p = side(sk, Y0, Y1)
    p = p - [csk("10-32", .25).moved(at_y(c, Y0, -1)) for c in FRONT] - csk("3/8-16", .25).moved(at_y(r1, Y1, 1))
    return p if left else mirror(p, about=Plane.XZ)


def foot_angle():
    """1-1/2 x 3/16 angle on the front face of the outer cross rail, with the wire window through it. Left side."""
    x0, t, z0, z1 = P.XRAIL_X[1] + .003, .1875, 1.80, 3.70
    y0 = Y1 + .003
    pts = [(x0, y0), (5.80, y0), (5.80, y0 + t), (x0 + t + .2, y0 + t), (x0 + t, y0 + t + .2), (x0 + t, 11.05), (x0, 11.05)]
    s = plate_xy(pts, z0, z1 - z0)
    win = box(x0 - .1, WINDOW[0], y0 - .5, 9.98, WINDOW[1], WINDOW[2])
    s = s - win
    s = s - [cyl(.1005, .5).moved(C.on_y(x, y0 - .1, z)) for x, z in FOOT] - [cyl(.1005, .5).moved(C.on_x(x0 - .1, y, z)) for y, z in FOOT_RAIL]
    try:
        s = fillet([e for e in s.edges().filter_by(Axis.Y) if e.center().X > 5.7 * IN] + [e for e in s.edges().filter_by(Axis.X) if e.center().Y > 11.0 * IN], .25 * IN)
    except Exception:
        pass
    return s


def plates(m):
    asm, hw = "Mouth plates", "Mouth plate Hardware"
    ang = foot_angle()
    shim = box(12.99, 13.51, Y1 + .001, 9.497, 2.02, 3.48) - [cyl(.1005, .5).moved(C.on_y(x, Y1 - .1, z)) for x, z in FRONT]
    for left, sgn, nm in ((True, 1, "left"), (False, -1, "right")):
        e, eo = (15, 6 * sgn, 4), (15, 9 * sgn, 4)
        m.add(f"Mouth plate {nm}", mouth_plate(left), asm=asm, mat=ALU, explode=e, fits=("bearing", "guide wall"), note="1/4 6061. Bolts to the front corner rail and, through the foot angle, to the outer cross rail" + (". Carries the radio" if left else ""))
        m.add(f"Mouth plate foot angle {nm}", ang if left else mirror(ang, about=Plane.XZ), asm=asm, mat=ALU, explode=eo, note="Wires from the bay pass through its window")
        m.add(f"Front rail shim {nm}", shim if left else mirror(shim, about=Plane.XZ), asm=hw, mat=ZNC, explode=eo, note="0.045 thick, fills the gap to the rail plug")
        m.add(f"Front rail screws 10-32 x 5/8 {nm}", C.many(C.screw("10-32", .60, "fhcs"), [at_y(c, sgn * Y0, -sgn) for c in FRONT]), asm=hw, mat=STL, pn="10-32 x 0.625 FHCS", vendor="McMaster-Carr", lb=.015, qty=3, collide=False, explode=(15, 2 * sgn, 4), note="Flush, so nothing snags a Seed")
        m.add(f"Foot angle screws 10-32 x 3/4 {nm}", C.many(C.screw("10-32", .75), [at_y(c, sgn * Y0, -sgn) for c in FOOT]), asm=hw, mat=STL, pn="10-32 x 0.75 BHCS", vendor="McMaster-Carr", lb=.02, qty=4, collide=False, explode=(15, 2 * sgn, 4))
        m.add(f"Foot angle nuts 10-32 {nm}", C.many(C.nylock(), [at_y(c, sgn * (Y1 + .191), sgn) for c in FOOT]), asm=hw, mat=ZNC, pn="10-32 nylock", vendor="McMaster-Carr", lb=.016, qty=4, collide=False, explode=(15, 11 * sgn, 4))
        m.add(f"Cross rail screws 10-32 x 1/2 {nm}", C.many(C.screw("10-32", .5), [C.on_x(P.XRAIL_X[1] + .191, sgn * y, z) for y, z in FOOT_RAIL]), asm=hw, mat=STL, pn="10-32 x 0.5 BHCS", vendor="McMaster-Carr", lb=.016, qty=4, collide=False, explode=(18, 9 * sgn, 4))
        m.add(f"Stiffener bolt 1/4-20 x 3/4 {nm}", C.screw("1/4-20", .75), at_y(STIFF, sgn * Y1, sgn), hw, mat=STL, pn="1/4-20 x 0.75 BHCS", vendor="McMaster-Carr", lb=.013, collide=False, explode=(15, 11 * sgn, 4))
        m.add(f"Cross tube screws 10-32 x 3/4 {nm}", C.many(C.screw("10-32", .75), [at_y(c, sgn * Y1, sgn) for c in TUBE_BOLTS]), asm=hw, mat=STL, pn="10-32 x 0.75 BHCS", vendor="McMaster-Carr", lb=.01, qty=2, collide=False, explode=(15, 11 * sgn, 4))


# ---------------------------------------------------------------- R1: tube roller on a dead axle
@lru_cache(None)
def r1_hub(driven):
    """Outer face at z = 0, plug toward -Z. Driven: bearing pocket inside, open bore for the axle, pulley follows at z > 0."""
    s = cyl(1.0, .05).moved(loc(0, 0, -.05)) + cyl(.933, .80).moved(loc(0, 0, -.85))
    if driven:
        s = s - cyl(.525, 2).moved(loc(0, 0, -1)) - cyl(.7285, .34).moved(loc(0, 0, -.86))
    else:
        s = s - cyl(.58, 2).moved(loc(0, 0, -1)) - cyl(.7285, .33).moved(loc(0, 0, -.32)) - cyl(.80, .2).moved(loc(0, 0, -.85))
    return s - [cyl(.08, .5).moved(Location((0, 0, -.27 * IN), (0, 90, 0))).moved(Location((0, 0, 0), (0, 0, a))).moved(Location((.65 * cos(radians(a)) * IN, .65 * sin(radians(a)) * IN, 0))) for a in (45, 135, 225, 315)]


BRG_ID, BRG_OD, BRG_W = 25 / 25.4, 37 / 25.4, 7 / 25.4   # 6805-2RS


def roller_1(m):
    c, grp, asm, hw, e = P.R1, "r1", "R1 intake roller", "R1 intake roller Hardware", ROLL_E
    seat = 7.76                                          # the axle is turned to 25 mm from here out
    ax = cyl(.5, 2 * seat).moved(loc(0, 0, -seat)) + cyl(BRG_ID / 2, 9.19 - seat).moved(loc(0, 0, seat)) + cyl(BRG_ID / 2, 9.19 - seat).moved(loc(0, 0, -9.19))
    ax = ax - cyl(.38, 20).moved(loc(0, 0, -10))
    m.add("R1 dead axle, 4130 1.0 x .120", ax, at_y(c, 0), asm, mat=STEEL, explode=e, fits=("bearing", "plug", "Seed"), note="Clamped between the plates: the only tie across the mouth, and it takes the hits. Two 3/8 bolts and the roller is out")
    m.add("R1 axle end plug", cyl(.379, 1.0) - cyl(.16, 1.0), [at_y(c, 8.19), at_y(c, -8.19, -1)], asm, mat=STEEL, explode=e, fits=("axle",), note="Turned steel, welded in, tapped 3/8-16")
    m.add("R1 clamp bolt 3/8-16 x 1", C.screw("3/8-16", 1.0, "fhcs"), [at_y(c, Y1), at_y(c, -Y1, -1)], hw, mat=STL, pn="3/8-16 x 1.0 FHCS, grade 8", vendor="McMaster-Carr", lb=.045, collide=False, explode=(15, 0, 4), note="Two of these free the whole roller")
    m.add("R1 roller tube", round_tube(2 * END - .10, 2.0, .0625), at_y(c, -END + .05), asm, mat=PC, group=grp, explode=e, fits=("hub", "Seed", "screws"), note="Polycarbonate: takes a bumper hit without denting")
    m.add("R1 silicone sleeve", ring(2 * P.ROLL, 2.0, 16.1), at_y(c, -8.05), asm, mat=RUB, pn="Silicone tube 2.0 x 1/16, 45A", vendor="WCP", lb=.28, group=grp, explode=e, fits=("Seed",))
    m.add("R1 idler hub", r1_hub(False), at_y(c, END), asm, mat=ALU, group=grp, explode=e, fits=("tube", "bearing", "screws", "Seed"))
    a = belt_phase(BELT["r2_r1"])[1]
    pul = toothed(24, 9, a, -1, "spline") - cyl(.525, 2)
    m.add("R1 drive hub with 24T pulley", [Body(r1_hub(True)), Body((cyl(.80, .072) - cyl(.525, .072))), Body(pul.moved(loc(0, 0, .07)))], at_y(c, -END, -1), asm, mat=ALU, group=grp, explode=e, fits=("tube", "bearing", "belt", "screws", "Seed"), note="Pulley and hub machined in one piece")
    brg = cyl(BRG_OD / 2 - .002, BRG_W, .57) + cyl(.555, BRG_W, BRG_ID / 2 + .001) + cyl(.60, BRG_W - .05, .54).moved(loc(0, 0, .025))
    b = dict(mat=ZNC, pn="6805-2RS", vendor="any", lb=.049, explode=e, fits=("axle", "hub"))
    m.add("R1 bearing 6805 left", brg, at_y(c, END - .315), asm, **b)
    m.add("R1 bearing 6805 right", brg, at_y(c, -END + .60), asm, **b)
    snap = cyl(.727, .038, .62)
    m.add("R1 snap ring", snap, [at_y(c, END - .0385), at_y(c, -7.77)], hw, mat=STL, pn="37 mm internal ring", vendor="McMaster-Carr", lb=.008, group=grp, explode=e, fits=("hub", "bearing"))
    m.add("R1 axle spacer, left", ring(1.13, 1.0, round(9.19 - END + .038, 4)), at_y(c, END - .038), asm, mat=BLK, explode=e, fits=("axle", "bearing"), note="Sets the roller's side position from this plate; the other bearing floats")
    m.add("R1 axle washer, right", ring(1.40, 1.0, .022), at_y(c, -9.192), hw, mat="UHMW", explode=e, fits=("axle",))
    m.add("R1 hub screws 10-32 x 1/4", C.many(radial_screws(), [at_y(c, END - .27), at_y(c, -END + .27, -1)]), asm=hw, mat=STL, pn="10-32 x 0.25 BHCS", vendor="McMaster-Carr", lb=.024, group=grp, qty=8, collide=False, explode=e)


@lru_cache(None)
def radial_screws(n=4, r=1.0, start=45):
    """Button heads around a 2 in tube, in the plane z = 0."""
    s = C.screw("10-32", .24).moved(loc(0, 0, r)).moved(Location((0, 0, 0), (0, 90, 0)))
    return C.many(s, [Location((0, 0, 0), (0, 0, start + 360 / n * i)) for i in range(n)])


# ---------------------------------------------------------------- R2: vector wheels push Seeds to the middle
@lru_cache(None)
def vector_wheel(hand):
    """2 in vectored wheel, z = 0..1: eight barrel rollers at 45 degrees in a nylon body. Returns (body, rollers).
    hand = +1, placed with on_y(sign=1): on the underside each roller axis runs back and toward -Y, so the wheel pushes toward -Y."""
    n, rc, L, w = 8, .805, .37, .985
    prof = [(0, -L)] + [(sqrt(1 - (t * L) ** 2 / 2) - rc, t * L) for t in (-1, -.5, 0, .5, 1)] + [(0, L)]
    barrel = revolve(Polygon(*[(r * IN, z * IN) for r, z in prof], align=None), Axis.Y).moved(Location((0, 0, 0), (90, 0, 0)))
    tilt = Location((0, rc * IN, .5 * IN), (0, 45 * hand, 0))
    lug = box(-.09, .09, -.30, .06, L + .012, L + .13) + box(-.09, .09, -.30, .06, -L - .13, -L - .012)
    turn = [Location((0, 0, 0), (0, 0, 360 / n * i)) for i in range(n)]
    keep = cyl(.93, w).moved(loc(0, 0, .5 - w / 2))
    disc = cyl(.80, .06)
    body = cyl(.55, w).moved(loc(0, 0, .5 - w / 2)).fuse(disc.moved(loc(0, 0, .5 - w / 2)), disc.moved(loc(0, 0, .44 + w / 2)), *[(lug.moved(tilt) & keep).moved(t) for t in turn])
    return body - extrude(hexagon(.503), 2 * IN).moved(loc(0, 0, -.5)), C.many(barrel.moved(tilt), turn)


def roller_2(m):
    c, grp, asm, hw, e = P.R2, "r2", "R2 centering roller", "R2 centering roller Hardware", ROLL_E
    mid = END - 4.0                                      # wheels fill 4.6 .. 8.6 on both sides
    m.add("R2 shaft, 1/2 hex", hex_shaft(19.0), at_y(c, -9.50), asm, mat=SHAFT, group=grp, explode=e, fits=("bearing",), note="7075 hex, 1/4-20 tapped both ends")
    m.add("R2 roller tube", round_tube(2 * mid - .10, 2.0, .0625), at_y(c, -mid + .05), asm, mat="6061, bare", group=grp, explode=e, fits=("hub", "Seed"))
    m.add("R2 silicone sleeve", ring(2 * P.ROLL, 2.0, 8.3), at_y(c, -4.15), asm, mat=RUB, pn="Silicone tube 2.0 x 1/16, 45A", vendor="WCP", lb=.15, group=grp, explode=e, fits=("Seed",))
    m.add("R2 roller hub", hub(), [at_y(c, mid), at_y(c, -mid, -1)], asm, mat=ALU, group=grp, explode=e, fits=("tube", "shaft", "Seed"))
    m.add("R2 hub spring pins", C.many(spring_pins(), [at_y(c, mid - .25), at_y(c, -mid + .25, -1)]), asm=hw, mat=ZNC, pn="3/16 x 7/16 spring pin", vendor="McMaster-Carr", lb=.012, group=grp, qty=6, collide=False, explode=e)
    for hand, nm, pn in ((1, "left", "WCP-0353"), (-1, "right", "WCP-0354")):
        b, r = vector_wheel(hand)
        spots = [at_y(c, hand * (mid + i), hand) for i in range(4)]
        m.add(f"R2 vector wheel {nm}", [Body(b, None, "Black plastic"), Body(r, (.40, .41, .43), "Vector wheel")], spots, asm, mat="Vector wheel", pn=pn, vendor="WCP", lb=C.PN["vector"][2], group=grp, explode=e, fits=("Seed", "shaft"),
              note="Rollers angled so the underside pushes Seeds toward the middle. Check the hand when rebuilding")
    a, b = belt_phase(BELT["l1_r2"]), belt_phase(BELT["r2_r1"])
    y = 8.67
    w = C.pulley_w(9)
    m.add("R2 pulley 24T x 9 mm left", toothed(24, 9, a[1]), at_y(c, y), asm, mat=ALU, pn="24T HTD 5M x 9, 1/2 hex", vendor="WCP", group=grp, explode=e, fits=("belt", "shaft"))
    m.add("R2 pulley 24T x 9 mm right", toothed(24, 9, b[0], -1), at_y(c, -y, -1), asm, mat=ALU, pn="24T HTD 5M x 9, 1/2 hex", vendor="WCP", group=grp, explode=e, fits=("belt", "shaft"))
    m.add("R2 inner shim", hex_ring(.9, .064), [at_y(c, END + .003), at_y(c, -END - .003, -1)], hw, mat=ZNC, group=grp, explode=e, fits=("shaft",))
    m.add("R2 bearing shim", hex_ring(.75, .030), [at_y(c, y + w + .003), at_y(c, -y - w - .003, -1)], hw, mat=ZNC, group=grp, explode=e, fits=("shaft", "bearing"))
    brg = C.bearing(.5, hexb=True)
    m.add("R2 bearing", brg, [at_y(c, Y1 + .062), at_y(c, -Y1 - .062, -1)], asm, mat=ZNC, pn=C.PN["brg_hex"][0], vendor="WCP", lb=C.PN["brg_hex"][2], explode=e, fits=("shaft", "plate"), note="Flange outside, pulled in by the shaft end screw")
    shaft_ends(m, "R2", c, grp, -9.518, 9.518, asm, e)
    # drive line: L1 to R2 on the left, R2 to R1 on the right
    d = "Roller belts"
    el, er = (17, 4, 7), (18, -4, 8)
    m.add("L1 pulley 24T x 9 mm, outer", toothed(24, 9, a[0]), at_y(P.L1, y), d, mat=ALU, pn="24T HTD 5M x 9, 1/2 hex", vendor="WCP", group="l1", explode=el, fits=("belt", "shaft"))
    m.add("L1 outer shaft collar", C.Cots("hex_collar"), at_y(P.L1, y - .003 - .1875), d, mat=ALU, pn=C.PN["collar"][0], vendor="WCP", lb=C.PN["collar"][2], group="l1", explode=el, fits=("shaft",))
    m.add("L1 outer bearing shim", hex_ring(.75, .030), at_y(P.L1, y + w + .003), d + " Hardware", mat=ZNC, group="l1", explode=el, fits=("shaft", "bearing"))
    m.add("L1 outer bearing", brg, at_y(P.L1, Y1 + .062), d, mat=ZNC, pn=C.PN["brg_hex"][0], vendor="WCP", lb=C.PN["brg_hex"][2], explode=el, fits=("shaft", "plate"))
    make_belt(m, "l1_r2", "L1 to R2 belt 315-5M-9", d, "315-5M-9 (63T)", .02, el, "Fixed centers, 0.017 under nominal: turns freely, no tensioner")
    make_belt(m, "r2_r1", "R2 to R1 belt 320-5M-9", d, "320-5M-9 (64T)", .02, er, "Fixed centers, 0.017 under nominal: turns freely, no tensioner")


# ---------------------------------------------------------------- mouth floor
FLOOR_Y = 9.17
STIFF_Y = (-4.9, -1.65, 1.65, 4.9)                        # the guide brackets add one screw at each end
TUBE_Y = JOINT_Y + (-8.2, 8.2)


def mouth_floor(m):
    asm, hw = "Mouth floor", "Mouth floor Hardware"
    s1, t, r, s0, a = JOINT - .01, .125, .30, .34, radians(48)
    # side profile (s, h) with the lip rolled down over a 0.3 radius
    q = lambda rr, b: (s0 - rr * sin(b), -r + rr * cos(b))
    f = lambda p: (p[0] * IN, p[1] * IN)
    o, i = q(r, a), q(r - t, a)
    tip = q(r - t / 2, a + .22)
    prof = Sketch() + Face(Wire([Line(f((s1, 0)), f((s0, 0))), ThreePointArc(f((s0, 0)), f(q(r, a / 2)), f(o)), ThreePointArc(f(o), f(tip), f(i)), ThreePointArc(f(i), f(q(r - t, a / 2)), f((s0, -t))),
                                 Line(f((s0, -t)), f((s1, -t))), Line(f((s1, -t)), f((s1, 0)))]))
    # sketch plane is (s, h); extrude along the robot's Y
    fl = extrude(prof, 2 * FLOOR_Y * IN).moved(Location((0, FLOOR_Y * IN, 0), (90, 0, 0)))
    scr = [(STIFF_S, y) for y in STIFF_Y] + [(JOINT - .27, y) for y in TUBE_Y]
    fl = fl - [csk("10-32", .13).moved(loc(s, -y)) for s, y in scr] - [cyl(.1005, .3).moved(loc(s, k * y, -.2)) for s, y in FOOT_SPOTS for k in (1, -1)]
    m.add("Mouth floor, 1/8 polycarbonate", fl, in_lane(), asm, mat=PC, explode=FLOOR_E, fits=("Seed",), note="Lip rolled over a 0.3 radius, 0.4 off the carpet; flexes and springs back")
    m.add("Mouth floor screws 10-32 x 1/2", C.many(C.screw("10-32", .5, "fhcs"), [in_lane(s, y) for s, y in scr]), asm=hw, mat=STL, pn="10-32 x 0.5 FHCS", vendor="McMaster-Carr", lb=.004 * len(scr), qty=len(scr), collide=False, explode=(15, 0, 2))
    m.add("Mouth floor stiffener, 1/2 hex", hex_shaft(18.38), at_y(STIFF, -9.19, 1, P.ALPHA), asm, mat=ALU, explode=(15, 0, -2.5), fits=("pad",), note="Same stock and same tapped ends as the lane posts")
    m.add("Mouth floor stiffener pad", box(-.13, .13, -9.1, 9.1, 0, .026), in_lane(STIFF_S, 0, -.152), asm, mat="Black plastic", pn="1/32 neoprene strip", vendor="McMaster-Carr", lb=.015, explode=(15, 0, -1.2), fits=("stiffener", "floor"))
    tube = rect_tube(18.38, 1.0, .75, .0625)
    # rect_tube runs along +Z, w in X, h in Y
    at = in_lane(JOINT, 0, TUBE_H) * Location((0, 9.19 * IN, 0), (90, 0, 0))
    m.add("Floor cross tube, 1 x 3/4 x 1/16", tube, at, asm, mat=ALU, explode=(15, 0, -2.5), fits=("plug",), note="Both floors land on it and it ties the plates low, below the Seed path")
    plug = box(-.43, .43, -.305, .305, 0, .75) - [cyl(.08, .8).moved(loc(x, 0, -.02)) for x in (-.28, .28)]
    m.add("Floor cross tube plug", plug, [at, at * Location((0, 0, 18.38 * IN), (180, 0, 0))], asm, mat=ALU, explode=(15, 0, -2.5), fits=("tube",), note="Machined, two 10-32 taps")


# ---------------------------------------------------------------- lane guides
G_IN, G_T, G_R = 5.37, .125, .55                          # inner face beside the box plates, wall, bend radius
G_PTS = [(3.35, G_IN), (5.58, G_IN), (9.02, 9.07), (10.62, 9.07)]   # inner face, plan view (x, y)
G_H = 3.8


def slab(h0, h1, s0=-1.0, s1=9.0):
    return poly_xz([P.lane(s0, h0), P.lane(s1, h0), P.lane(s1, h1), P.lane(s0, h1)], 4.5, 9.4)


def _bend(prev, p, nxt, d):
    """Arc for a bend at p on a path offset d to the left (+) of prev -> p -> nxt. Returns start, mid, end; bend radius G_R on the inner side."""
    a0, a1 = atan2(p[1] - prev[1], p[0] - prev[0]), atan2(nxt[1] - p[1], nxt[0] - p[0])
    turn = a1 - a0
    sg = 1 if turn > 0 else -1
    rad = G_R + (.0 if sg > 0 else G_T)                  # radius of the d = 0 face
    k = rad / cos(turn / 2)
    m = (a0 + a1) / 2 + sg * radians(90)
    cx, cy = p[0] + k * cos(m), p[1] + k * sin(m)
    r = rad - sg * d
    at = lambda a: (cx + sg * r * sin(a), cy - sg * r * cos(a))
    return at(a0), at((a0 + a1) / 2), at(a1)


@lru_cache(None)
def guide_wall():
    """One heat-bent sheet: flat on the box plate, across the mouth, flat on the mouth plate. Left side, world coordinates."""
    f = lambda p: (p[0] * IN, p[1] * IN)
    edges, faces = [], []
    for d in (0.0, G_T):
        b1, b2 = _bend(*G_PTS[0:3], d), _bend(*G_PTS[1:4], d)
        faces.append((f((G_PTS[0][0], G_PTS[0][1] + d)), [f(p) for p in b1], [f(p) for p in b2], f((G_PTS[3][0], G_PTS[3][1] + d))))
    for p, b1, b2, q in faces:
        edges += [Line(p, b1[0]), ThreePointArc(*b1), Line(b1[2], b2[0]), ThreePointArc(*b2), Line(b2[2], q)]
    edges += [Line(faces[0][0], faces[1][0]), Line(faces[0][3], faces[1][3])]
    s = extrude(Sketch() + Face(Wire(edges)), 9 * IN)
    x_f, x_b = G_PTS[3][0], G_PTS[0][0]
    prof = [(x_f, floor_z(x_f, .03)), (x_b, floor_z(x_b, .03)), (x_b, floor_z(x_b, G_H)), (x_f, floor_z(x_f, G_H))]
    cut = Polygon(*_xz(prof), align=None)
    top = [q for q in cut.vertices() if -q.Y / IN > 3.5]
    cut = fillet(top, .8 * IN)
    s = s & side(cut, 4, 9.4)
    s = s - [csk("10-32", .13).moved(at_y(c, G_PTS[3][1], -1)) for c in GUIDE_BOLTS]
    return s - [csk("10-32", .13).moved(l) for l in pad_screws()]


# brackets stand on the mouth floor behind the slanted part of the wall
_A = atan2(G_PTS[2][1] - G_PTS[1][1], G_PTS[2][0] - G_PTS[1][0])
_D, _N = (cos(_A), sin(_A)), (-sin(_A), cos(_A))
_LEN = hypot(G_PTS[2][0] - G_PTS[1][0], G_PTS[2][1] - G_PTS[1][1])
BRK_T, PAD_W, FOOT_N, PAD_H = 2.9, 2.5, 1.10, 2.7         # bracket center along the slanted part, width, foot depth, pad height
GUSSETS, FOOT_D = (-.52, .34), (-1.0, -.04, .72)         # along the wall from the bracket center; the last foot screw goes into the stiffener


def g_at(t, n):
    """Plan point t along the slanted wall and n outside its inner face, left side."""
    return G_PTS[1][0] + _D[0] * t + _N[0] * n, G_PTS[1][1] + _D[1] * t + _N[1] * n


def floor_z(x, h=0.0):
    return P.LIP[1] + ((P.LIP[0] - x) * sin(radians(P.ALPHA)) + h) / cos(radians(P.ALPHA))


def pad_screws():
    """Flat heads from the lane side into the bracket: head faces the lane."""
    out = []
    for d, dz in ((-.95, .75), (.95, .75), (-.95, 2.1), (.95, 2.1)):
        x, y = g_at(BRK_T + d, 0)
        out.append(Plane(origin=(x * IN, y * IN, (floor_z(x) + dz) * IN), z_dir=(-_N[0], -_N[1], 0)).location)
    return out


FOOT_SPOTS = [((P.LIP[0] - x) / cos(radians(P.ALPHA)), y) for x, y in (g_at(BRK_T + d, .72) for d in FOOT_D)]     # (s, y), left side


@lru_cache(None)
def guide_bracket():
    """Printed: pad on the wall, foot on the sloped floor, two gussets between the foot screws. Left side, world coordinates."""
    def block(t0, t1, n0, n1, r=0.0):
        sk = Polygon(*[(x * IN, y * IN) for x, y in (g_at(BRK_T + a, b) for a, b in ((t0, n0), (t1, n0), (t1, n1), (t0, n1)))], align=None)
        if r:
            far = sorted(sk.vertices(), key=lambda v: v.X * _N[0] + v.Y * _N[1])[-2:]
            sk = fillet(far, r * IN)
        return extrude(sk, 7 * IN)
    n0, w = G_T + .003, PAD_W / 2
    foot = block(-w, w, n0, n0 + FOOT_N, .35) & slab(.003, .21)
    pad = block(-w, w, n0, n0 + .21) & slab(.003, PAD_H)
    try:                                                 # round the two top corners of the pad
        pad = fillet(sorted([e for e in pad.edges() if abs(e.length - .21 * IN) < .3], key=lambda e: e.center().Z)[-2:], .35 * IN)
    except Exception:
        print("bracket pad corners left sharp")
    s = foot.fuse(pad)
    for d in GUSSETS:
        x0, y0 = g_at(BRK_T + d, n0)
        z0 = floor_z(x0)
        pl = Plane(origin=(x0 * IN, y0 * IN, 0), x_dir=(_N[0], _N[1], 0), z_dir=(-_D[0], -_D[1], 0))
        tri = Polygon(*[(a * IN, b * IN) for a, b in ((.05, z0 - .6), (FOOT_N - .05, z0 - .6), (FOOT_N - .05, z0 + .62), (.21, z0 + PAD_H - .5), (.05, z0 + PAD_H - .5))], align=None)
        s = s.fuse((pl.location * Location((0, 0, -.10 * IN)) * extrude(tri, .20 * IN)) & slab(.003, 5))
    s = s - [cyl(.1, .6).moved(in_lane(a, y, -.1)) for a, y in FOOT_SPOTS]
    return s - [cyl(.1, .35).moved(l * loc(0, 0, -.45)) for l in pad_screws()]


def guides(m):
    asm, hw = "Lane guides", "Lane guide Hardware"
    wall, br = guide_wall(), guide_bracket()
    flip = lambda s: mirror(s, about=Plane.XZ)
    pad = C.many(C.screw("10-32", .5, "fhcs"), pad_screws())
    foot = C.many(C.screw("10-32", .625), [in_lane(s, y, .21) for s, y in FOOT_SPOTS])
    nuts = C.many(C.nylock(), [in_lane(s, y, -.127) * Location((0, 0, 0), (180, 0, 0)) for s, y in FOOT_SPOTS[:2]])
    front = C.many(C.screw("10-32", .36, "fhcs"), [at_y(c, G_PTS[3][1], -1) for c in GUIDE_BOLTS])
    for sgn, nm in ((1, "left"), (-1, "right")):
        k = (lambda s: s) if sgn > 0 else flip
        e = lambda y, z: (15, y * sgn, z)
        m.add(f"Lane guide wall {nm}", k(wall), asm=asm, mat=PC, explode=e(1.5, 5), fits=("Seed", "mouth plate"), note="One bent 1/8 sheet: bolts flat to the mouth plate, ends flat inside the box plate")
        m.add(f"Lane guide bracket {nm}", k(br), asm=asm, mat=NYL, explode=e(3, 3), fits=("mouth floor",), note="Printed, two gussets, heat-set inserts for the wall")
        c = dict(asm=hw, mat=STL, vendor="McMaster-Carr", collide=False)
        m.add(f"Guide wall screws 10-32 x 1/2 {nm}", k(pad), qty=4, lb=.016, pn="10-32 x 0.5 FHCS", explode=e(0, 5), **c)
        m.add(f"Guide foot screws 10-32 x 5/8 {nm}", k(foot), qty=3, lb=.014, pn="10-32 x 0.625 BHCS", explode=e(3, 4.5), **c)
        m.add(f"Guide foot nuts 10-32 {nm}", k(nuts), qty=2, lb=.008, pn="10-32 nylock", explode=e(0, -2), **c)
        m.add(f"Guide front screws 10-32 x 3/8 {nm}", k(front), qty=2, lb=.006, pn="10-32 x 0.375 FHCS", explode=e(0, 5), **c)


def build():
    m = Model("Intake", explode=ALL)
    plates(m)
    roller_1(m)
    roller_2(m)
    mouth_floor(m)
    guides(m)
    return m.parts
