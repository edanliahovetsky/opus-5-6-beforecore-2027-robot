"""Two spring-loaded ramp hooks on one 3/4 axle, one over-center latch.

Modeled DEPLOYED (group "hooks" at 0). Stowed is -186 deg. The latch parts are drawn latched (group "latch" at 0); the hood cord turns them +11 deg.
Side view is (x, z) in inches. Ramp coordinates in the parked pose: rp(a, b) = a behind the Barn's top edge, b below it.
Loads and safety factors: analysis/hooks.py uses the outlines below, so the numbers follow the CAD.
"""
from math import sin, cos, radians, degrees, atan2, hypot, asin

from build123d import Helix, SweepFrame
from shapely.geometry import Polygon as SPoly, box as sbox
from shapely.ops import unary_union

from .cots import *
from .shooter import solid_xz, pockets, hull, circ, seg
from .bumpers import light

H = P.HPIV
STOW = P.HOOK_STOW
OUT = (-18, 0, 8)


def turn(p, deg, c=H):
    a = radians(deg)
    x, z = p[0] - c[0], p[1] - c[1]
    return c[0] + x * cos(a) - z * sin(a), c[1] + x * sin(a) + z * cos(a)


def polar(r, a, c=H):
    return c[0] + r * cos(radians(a)), c[1] + r * sin(radians(a))


# ---------------------------------------------------------------- ramp in the parked robot frame
A = radians(P.BARN_A)
W_, D_ = (-cos(A), -sin(A)), (sin(A), -cos(A))                # world horizontal (away from the ramp) and world down
rp = lambda a, b: (P.RIDGE[0] + W_[0] * a + D_[0] * b, P.RIDGE[1] + W_[1] * a + D_[1] * b)
RAMP = SPoly([P.RIDGE, (40, 0), (40, -60), rp(0, 60)])

# ---------------------------------------------------------------- arm: two identical 1/4 plates
Y_IN, Y_OUT, T_PL = P.HOOK_Y[0], P.HOOK_Y[1] - .25, .25       # inner faces of the two plates
GAP = Y_OUT - Y_IN - T_PL                                     # 0.40 between the plates
E3 = P.HOOK_PTS[3]                                            # elbow
_u = (P.HOOK_PTS[4][0] - E3[0], P.HOOK_PTS[4][1] - E3[1])
_l = hypot(*_u)
U = (_u[0] / _l, _u[1] / _l)                                  # along the beam, toward the hook
N = (U[1], -U[0])                                             # up
beam = lambda s, o: (E3[0] + U[0] * s + N[0] * o, E3[1] + U[1] * s + N[1] * o)
TOP, BOT = .48, lambda s: -.92 + .40 * s / 12.5               # beam edges: 1.40 deep at the elbow, 1.0 at the hook
MID = lambda s: (TOP + BOT(s)) / 2

ROOT_BOLTS = [(-13.36, 7.74), (-14.82, 7.95)]                 # 1/4-20 through plates and root block
S_STOP = (-13.42, 7.90)                                       # sleeved stud on the outer support
STOP_R, SLEEVE_R = .1875, .28                                 # 3/8 stud and dowel, urethane sleeve
_R = hypot(S_STOP[0] - H[0], S_STOP[1] - H[1])
_a = degrees(atan2(S_STOP[1] - H[1], S_STOP[0] - H[0])) - 2 * degrees(asin((SLEEVE_R + STOP_R) / 2 / _R))
M_STOP = polar(_R, _a - 6.0)                                  # dowel in the arm: meets the stud 6 deg past deployed
TIP_BOLTS = [rp(.45, .46), rp(.52, -.62)]
NOSE = rp(.47, 1.36)
SHOE_BOLTS = [(-32.35, .78), (-33.75, .78)]
RIBS = [1.15 + 1.90 * i for i in range(8)]                    # rib stations along the beam
POSTS = [beam(RIBS[i], MID(RIBS[i])) for i in (0, 2, 4)] + [(-16.35, 7.95)]


def _line(p, q, r, s):
    """Intersection of line p-q with line r-s."""
    x1, y1, x2, y2, x3, y3, x4, y4 = *p, *q, *r, *s
    d = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
    a, b = x1 * y2 - y1 * x2, x3 * y4 - y3 * x4
    return (a * (x3 - x4) - (x1 - x2) * b) / d, (a * (y3 - y4) - (y1 - y2) * b) / d


def arm_outline():
    up, dn = 8.43, 7.47
    top = lambda z: _line(beam(0, TOP), beam(9, TOP), (0, z), (1, z))
    bot = lambda z: _line(beam(0, BOT(0)), beam(12.5, BOT(12.5)), (0, z), (1, z))
    throat = _line(rp(.12, 0), rp(.12, 1), (0, .36), (1, .36))
    pts = [(-12.40, H[1]), (-12.45, 7.2), (-12.60, up), top(up), top(1.34), (-34.95, 1.27), rp(.98, -1.12), rp(.98, .88), rp(.12, .88),
           throat, bot(.36), bot(dn), (-13.70, dn), (-13.70, H[1])]
    g = unary_union([SPoly(pts), circ(H, .65)])
    g = g.buffer(-.30, 24).buffer(.30, 24)                    # outside corners
    return g.buffer(.28, 24).buffer(-.28, 24)                 # inside corners


def arm_holes():
    return [(*H, .377)] + [(*p, .128) for p in ROOT_BOLTS + TIP_BOLTS] + [(*M_STOP, STOP_R + .0005)] + [(*p, .098) for p in POSTS + SHOE_BOLTS]


def arm_2d():
    o = arm_outline()
    keep = [circ(p, .30) for p in POSTS] + [circ(p, .34) for p in ROOT_BOLTS]
    for i, s in enumerate(RIBS):
        d = .62 if i % 2 else -.62
        keep.append(seg(beam(s + d, 1.0 + MID(s)), beam(s - d, -1.0 + MID(s)), .22))
    root = SPoly([(-11, 4), (-11, 10), (-15.35, 10), (-15.35, 4)])
    end = SPoly([beam(RIBS[-1], 3), beam(30, 3), beam(30, -12), beam(RIBS[-1], -12)])
    keep += [root, end, seg((-17.05, 9.0), (-17.55, 6.4), .22)]
    return o.difference(unary_union(pockets(o.buffer(-.25, 24), unary_union(keep), .14, .5)))


def tip_2d():
    c = [(rp(.42, 1.36), .34), (rp(.42, -.05), .32), (rp(.52, -.62), .31)]
    g = unary_union([hull(c[0], c[1]), hull(c[1], c[2])])
    return g.buffer(.3, 24).buffer(-.3, 24).difference(RAMP.buffer(.02))


def root_2d():
    g = arm_outline().buffer(-.05, 24).intersection(sbox(-15.25, 5, -12, 9))
    g = unary_union([g, circ(H, .64)]).buffer(-.12, 24).buffer(.12, 24)
    return g.difference(hull(((-13.98, 7.95), .20), ((-14.28, 7.95), .20)))


def shoe():
    """UHMW slider: 0.9 wide foot on the ramp, tongue bolted between the plates."""
    foot = SPoly([(-34.20, .33), (-34.02, .02), (-31.95, .02), (-31.62, .17), (-31.62, .33)]).buffer(-.04, 12).buffer(.04, 12)
    tongue = unary_union([sbox(-34.05, .20, -32.0, .72), hull((SHOE_BOLTS[0], .24), (SHOE_BOLTS[1], .24))]).buffer(-.05, 12).buffer(.05, 12)
    s = solid_xz(foot, 0, .90) + solid_xz(tongue, .255, .645)
    return s - [cyl(.098, 1).moved(on_y(x, -.05, z)) for x, z in SHOE_BOLTS]


CROSS_A = 48.0                                                # cross bolts enter on this side when deployed, so their heads never sweep past the bumper


def cross_bolt(y, r_seat, a=CROSS_A, size="1/4-20", ln=1.0, head="shcs"):
    """Bolt through hub and axle; its head sits at radius r_seat from the axle center."""
    x, z = polar(r_seat, a)
    return screw(size, ln, head).moved(Plane(origin=(x * IN, y * IN, z * IN), z_dir=(cos(radians(a)), 0, sin(radians(a)))).location)


def drill(y, a, r, r_seat, seat_r):
    """Hole for a cross bolt from one side, tapped at its far end, with a spot face."""
    pl = Plane(origin=(H[0] * IN, y * IN, H[1] * IN), z_dir=(cos(radians(a)), 0, sin(radians(a)))).location
    return cyl(r, 1.8).moved(pl * loc(0, 0, -.54)) + cyl(seat_r, 1.2).moved(pl * loc(0, 0, r_seat))


# ---------------------------------------------------------------- axle, springs, latch (latch drawn in the stowed pose)
AXLE_L, AXLE_WALL = 17.16, .12
SEAR_R, ROLL_R, SEAR_A = 1.35, .25, 272.0                     # stowed polar position of the latch roller
C_ROLL = polar(SEAR_R, SEAR_A)
Q = (-11.60, 4.50)                                            # pawl pivot
BETA = radians(24.0)                                          # tooth face angle: the load line passes 0.10 to the closing side of the pivot
F_DIR, T_DIR = (cos(BETA), -sin(BETA)), (sin(BETA), cos(BETA))
K = (C_ROLL[0] + ROLL_R * F_DIR[0], C_ROLL[1] + ROLL_R * F_DIR[1])      # roller contact on the tooth
BITE = .105
EYE = (-9.50, 4.40)                                           # hood trip cord
LEVER_Y = (-.855, -.6675)                                     # between the latch cheek and the spring, so it can swing 17 deg before it meets the axle
CHEEK = (.47, .6575)
SPR_R, SPR_D, SPR_N = .53, .135, 16.3                         # torsion spring: mean radius, wire, turns
SPR_Y = (.90, 3.08)
POST = (H[0] + SPR_R - SPR_D / 2 - .125, 4.75)                # the fixed spring leg pushes on this screw
SUP = (6.93, 7.18)                                            # outer support web
FOOT_BOLTS = {1: [(-13.25, 7.5), (-12.25, 7.375), (-11.0, 7.375), (-10.0, 7.375)],      # left; x -12.25 threads into the tube plug
              -1: [(-13.25, 7.5), (-12.25, 7.375), (-10.5, 7.375), (-10.0, 7.375)]}     # right: clear of the hood motor slot in the rail top


def pawl_2d():
    top = (K[0] + T_DIR[0] * BITE, K[1] + T_DIR[1] * BITE)
    low = (K[0] - T_DIR[0] * .34, K[1] - T_DIR[1] * .34)
    g = unary_union([SPoly([top, (-11.70, 4.815), (-11.62, 4.18), (-12.35, 4.42), low]), circ(Q, .33)])
    return g.buffer(.15, 16).buffer(-.15, 16).buffer(-.025, 16).buffer(.025, 16)


def lever_2d():
    grip = (-11.65, 7.32)
    g = unary_union([circ(Q, .36), hull((Q, .20), ((-11.66, 5.5), .17)), hull(((-11.66, 5.5), .17), (grip, .17)), circ(grip, .36), hull((Q, .20), (EYE, .15)), circ(EYE, .23)])
    return g.buffer(.12, 16).buffer(-.12, 16).difference(circ(grip, .20))


def cheek_2d():
    g = unary_union([hull((Q, .36), ((-12.5, 4.45), .42)), SPoly([(-13.69, 3.80), (-13.69, 5.46), (-13.42, 5.46), (-13.20, 4.90), (-12.4, 4.86), (-12.4, 4.05), (-12.5625, 3.80)])])
    g = g.buffer(.12, 16).buffer(-.12, 16)
    return g.difference(SPoly([(-13.42, 4.18), (-13.42, 4.66), (-13.05, 4.66), (-12.98, 4.18)]).buffer(-.1, 12).buffer(.1, 12))


def bracket():
    """Machined latch clevis: sits on the rear rail and wraps over its front face."""
    f = box(-13.69, -12.5625, -1.4, 1.4, P.RZ1, P.RZ1 + .1875)
    f = fillet([e for e in f.edges().filter_by(Axis.Z) if e.center().X < -13.6 * IN], .20 * IN)
    lip = box(-12.75, -12.5625, -1.4, 1.4, 2.28, P.RZ1 + .1875)
    lip = fillet([e for e in lip.edges().filter_by(Axis.X) if e.center().Z < 2.3 * IN], .25 * IN)
    arch = box(-13, -12, -.62, .62, 1, 3.45)
    lip = lip - fillet([e for e in arch.edges().filter_by(Axis.X) if e.center().Z > 3.4 * IN], .35 * IN)
    s = f + lip + box(-13.69, -13.50, -.5, .5, 3.9, 5.40)
    ch = cheek_2d()
    for y in ((-CHEEK[1], -CHEEK[0]), CHEEK):
        s = s + solid_xz(ch, *y)
    return s - [cyl(.25, 3).moved(on_y(Q[0], -1.5, Q[1]))] - [cyl(.1, 1).moved(loc(-13.25, y, 3.5)) for y in (-1, 1)] - [cyl(.1, 1).moved(on_x(-13, y, 2.75)) for y in (-1, 1)]


def sear():
    """Fork on the axle that carries the latch roller, drawn deployed."""
    r = turn(C_ROLL, -STOW)
    side = unary_union([hull((H, .50), (r, .27)), circ(H, .63)]).buffer(.2, 16).buffer(-.2, 16)
    s = solid_xz(side, -.41, -.2225, [(*r, .126)]) + solid_xz(side, .2225, .41, [(*r, .126)]) + cyl(.63, .5).moved(on_y(H[0], -.25, H[1]))
    s = s - cyl(.377, 2).moved(on_y(H[0], -1, H[1]))
    return s - drill(0, SEAR_A - STOW, .128, .50, .205)


def coil(r, d, turns, y0, y1, leg=0.0, tang=0.0):
    """Torsion spring on the hook axle direction. Starts at +x at y0 with a leg hanging down, winds up toward +y in the +x to +z sense."""
    hx = Helix((y1 - y0) / turns * IN, (y1 - y0) * IN, r * IN, lefthand=True)
    s = [sweep(Plane(origin=hx @ 0, z_dir=hx % 0) * Circle(d / 2 * IN), path=hx, frame=SweepFrame.FRENET)]
    a = -radians(360 * turns)
    if leg:
        s += [cyl(d / 2, leg).moved(Location((r * IN, 0, 0), (-90, 0, 0)))]
    if tang:
        e = (r * cos(a), r * sin(a), y1 - y0)
        s += [cyl(d / 2, tang).moved(loc(*e)), Sphere(d / 2 * IN).moved(loc(*e))]
    # local Z -> world +y, local Y -> world -z
    return Compound(children=[q.moved(loc(0, y0, 0) * Location((0, 0, 0), (-90, 0, 0))) for q in s])


def support_2d():
    foot = sbox(-13.69, P.RZ1, -9.95, P.RZ1 + .22)
    g = unary_union([hull((H, .64), ((-13.40, 4.05), .29), ((-10.75, 4.02), .25)), hull((H, .60), (S_STOP, .32)), foot])
    g = g.buffer(.30, 24).buffer(-.30, 24).intersection(sbox(-13.70, P.RZ1, -9, 9))
    solid = unary_union([circ(H, .70), sbox(-14, 3, -9, 4.16), sbox(-15, 6.6, -9, 9), seg((-13.0, 6.0), (-12.25, 4.0), .22)])
    return g.difference(unary_union(pockets(g.buffer(-.27, 24), solid, .13, .3)))


def support(bolts):
    """One machined piece: 1/4 web with the axle bushing, 3/16 foot that doubles as the top gusset of the rail joint."""
    w = solid_xz(support_2d(), *SUP, [(*H, .4375), (*S_STOP, STOP_R + .0005)])
    f = box(-13.69, -9.75, 6.85, 7.86, P.RZ1, P.RZ1 + .1875)
    f = fillet(f.edges().filter_by(Axis.Z), .2 * IN)
    return w + f - [cyl(.1, 1).moved(loc(x, y, 3.5)) for x, y in bolts]


def bushing(length, flange):
    return cyl(.4375, length, .3755) + cyl(.5625, flange, .3755).moved(loc(0, 0, -flange))


def build():
    m = Model("Ramp hooks", group="hooks", explode=OUT)
    red, clear, steel, blk, bronze = "7075, red anodize", "6061, clear anodize", "Steel, zinc", "Steel, black oxide", dict(mat="Copper", color=(.62, .43, .22))
    mc, fixed = dict(vendor="McMaster-Carr"), dict(group="chassis")
    ex = lambda y, dz=0.0, dx=0.0: (OUT[0] + dx, y, OUT[2] + dz)
    # ------------------------------------------------ arms
    plate = solid_xz(arm_2d(), 0, T_PL, arm_holes())
    tip = solid_xz(tip_2d(), 0, GAP - .01, [(*p, .128) for p in TIP_BOLTS + [NOSE]])
    root = solid_xz(root_2d(), 0, GAP - .005, [(*H, .376), (*M_STOP, STOP_R + .0005)] + [(*p, .128) for p in ROOT_BOLTS]) - drill((GAP - .005) / 2, CROSS_A, .128, .54, .1925)
    slider = shoe()
    puck = cyl(.45, .25)
    puck = fillet(puck.edges(), .05 * IN) - cyl(.128, 1).moved(loc(0, 0, -.5))
    post = standoff(GAP, .375, .16)
    small = [on_y(x, 0, z) for x, z in POSTS]
    big = many(screw("1/4-20", .875), [on_y(x, 0, z) for x, z in ROOT_BOLTS + TIP_BOLTS + [NOSE]])
    pt = many(screw("10-32", .375), small)
    st = many(screw("10-32", .82), [on_y(x, 0, z) for x, z in SHOE_BOLTS])
    face = lambda s, y, sgn: (s if sgn > 0 else s.mirror(Plane.XZ)).moved(loc(0, y, 0))      # heads on the outside of the arm
    for sy, nm in ((1, "left"), (-1, "right")):
        low = lambda a, b: a if sy > 0 else -b                                    # low side of a band |y| a..b
        mir = lambda s: s if sy > 0 else s.mirror(Plane.XZ)
        arm, o, out = f"{nm.title()} arm", 8.0 * sy, sy * (Y_OUT + T_PL)
        g0 = low(Y_IN + T_PL, Y_OUT)
        for k, (nk, a) in enumerate((("inner", Y_IN), ("outer", Y_OUT))):
            m.add(f"Hook arm plate, {nk} {nm}", plate, loc(0, low(a, a + T_PL), 0), asm=arm, mat=red, explode=ex(o + 3 * sy * k), note="Four identical 1/4 in plates", fits=("Hook posts", "Stop dowel"))
            m.add(f"Nose slider, {nk} {nm}", puck, on_y(NOSE[0], low(a, a + T_PL), NOSE[1]), asm=arm, mat="UHMW", explode=ex(o + 3 * sy * k, -3), note="Slides up the ramp so the steel tip never touches it")
        m.add(f"Hook root block, {nm}", root, loc(0, g0 + .0025, 0), asm=arm, mat="7075, clear anodize", explode=ex(o + 1.5 * sy), note="Carries the arm moment into the axle", fits=("Hook axle", "Stop dowel"))
        m.add(f"Hook tip, {nm}", tip, loc(0, g0 + .005, 0), asm=arm, mat=blk, explode=ex(o + 1.5 * sy, -3), note="Hardened 4140, replaceable: two bolts")
        m.add(f"Ramp slider, {nm}", slider, loc(0, low(Y_IN, Y_OUT + T_PL), 0), asm=arm, mat="UHMW", explode=ex(o + 1.5 * sy, -3), note="Rides the ramp just ahead of its top edge", fits=("Hook arm plate",))
        m.add(f"Stop dowel, {nm}", cyl(STOP_R, 1.235), on_y(M_STOP[0], low(7.26, 8.495), M_STOP[1]), asm=arm, mat=steel, pn="3/8 x 1-1/4 dowel", explode=ex(o), fits=("Hook root", "Hook arm plate"), **mc)
        m.add(f"Hook posts, {nm}", many(post, small), loc(0, g0, 0), asm="Hardware", mat="6061, bare", pn="3/8 hex x 0.40, 10-32", lb=.006 * len(small), qty=len(small), explode=ex(o + 1.5 * sy), **mc)
        m.add(f"Arm bolts 1/4-20, {nm}", face(big, out, sy), asm="Hardware", mat=blk, pn="1/4-20 x 7/8 BHCS", lb=.075, qty=5, collide=False, explode=ex(o + 5 * sy), **mc)
        m.add(f"Post screws 10-32, {nm}", Compound(children=[face(pt, out, sy), face(pt, sy * Y_IN, -sy), face(st, out, sy)]), asm="Hardware", mat=blk, pn="10-32 x 3/8 BHCS", lb=.035, qty=2 * len(small) + 2, collide=False, explode=ex(o + 5 * sy), **mc)
        m.add(f"Arm cross bolt, {nm}", cross_bolt(sy * (Y_IN + T_PL + GAP / 2), .54), asm="Hardware", mat=blk, pn="1/4-20 x 1 SHCS", lb=.022, collide=False, explode=ex(o + 1.5 * sy, 2), note="Pins the arm to the axle, so both arms move as one", **mc)
        m.add(f"Axle spacer, {nm}", cyl(.52, .335, .3765), on_y(H[0], low(7.255, 7.59), H[1]), asm="Axle", explode=ex(6.8 * sy))
        # ------------------------------------------------ outer support, bushings, stop: fixed to the frame
        m.add(f"Hook support, {nm}", mir(support(FOOT_BOLTS[sy])), asm="Supports", explode=ex(5 * sy, -3), note="Foot doubles as the top gusset of the spine rail joint", fits=("rail", "gusset"), **fixed)
        m.add(f"Support bolts, {nm}", many(screw("10-32", .5), [loc(x, sy * yy, P.RZ1 + .1875) for x, yy in FOOT_BOLTS[sy]]), asm="Hardware", mat=blk, pn="10-32 x 0.5 BHCS", lb=.016, qty=4, collide=False, explode=ex(5 * sy, -1), **mc, **fixed)
        m.add(f"Axle bushing, support {nm}", bushing(.25, .0625), on_y(H[0], sy * SUP[1], H[1], -sy), asm="Axle", pn="Oilite 3/4 x 7/8 flanged", lb=.02, explode=ex(5.8 * sy, -1.5), fits=("Hook support", "Hook axle"), **bronze, **mc, **fixed)
        m.add(f"Axle bushing, box plate {nm}", bushing(.25, .0625), on_y(H[0], sy * P.BOX_Y0, H[1], sy), asm="Axle", pn="Oilite 3/4 x 7/8 flanged", lb=.02, explode=ex(4.2 * sy), fits=("Box plate", "Hook axle"), **bronze, **mc, **fixed)
        m.add(f"Deploy stop, {nm}", [Body(cyl(STOP_R, .62).moved(loc(0, 0, -.25)), None, steel), Body(cyl(SLEEVE_R, .35, STOP_R + .001).moved(loc(0, 0, .01)), None, "Flex wheel, 45A")], on_y(S_STOP[0], sy * SUP[1], S_STOP[1], sy), asm="Supports", mat=steel,
              pn="3/8 stud, urethane sleeve", lb=.03, explode=ex(5 * sy, -3), note="Stops the arm 6 deg past the ramp pose", fits=("Hook support",), **mc, **fixed)
        # ------------------------------------------------ deploy spring and its collar
        m.add(f"Deploy spring, {nm}", light(mir(coil(SPR_R, SPR_D, SPR_N, *SPR_Y, leg=2.05, tang=.34)).moved(loc(H[0], 0, H[1])), .2, .6), asm="Axle", mat=blk, pn="Custom, .135 music wire", vendor="Spring shop", lb=.22,
              explode=ex(1.6 * sy), note="Shown wound (arms stowed)", fits=("Spring collar", "Spring post", "Hook axle"), **fixed)
        end = 360 * SPR_N - STOW                                                  # tang direction when stowed, turned back to the deployed drawing
        col = cyl(.64, .42, .3765).moved(on_y(H[0], 3.14, H[1]))
        col = col - box(SPR_R - .085, 1, 3.0, 3.7, -.085, .085).moved(loc(H[0], 0, H[1]) * Location((0, 0, 0), (0, -end, 0))) - drill(3.35, CROSS_A, .1, .52, .19)
        m.add(f"Spring collar, {nm}", mir(col), asm="Axle", explode=ex(3.2 * sy), note="Cross-bolted to the axle; the spring tang drives this slot", fits=("Hook axle",))
        m.add(f"Collar bolt, {nm}", cross_bolt(sy * 3.35, .52, size="10-32", ln=1.0, head="bhcs"), asm="Hardware", mat=blk, pn="10-32 x 1 BHCS", lb=.008, collide=False, explode=ex(3.2 * sy, 2), **mc)
        sc = cyl(.125, .50).moved(on_y(POST[0], .60, POST[1])) + cyl(.19, .09).moved(on_y(POST[0], 1.06, POST[1]))
        m.add(f"Spring post, {nm}", mir(sc), asm="Hardware", mat=blk, pn="1/4 shoulder screw", lb=.012, explode=ex(1.6 * sy, -5), fits=("Latch bracket",), **mc, **fixed)
    # ------------------------------------------------ axle and latch fork
    m.add("Hook axle", round_tube(AXLE_L, .75, AXLE_WALL), on_y(H[0], -AXLE_L / 2, H[1]), asm="Axle", mat="4130 steel", pn="3/4 x .120 wall 4130", explode=ex(0), note="Turns with both arms on four bronze bushings", fits=("Hook arm plate", "Axle spacer"), **mc)
    m.add("Latch fork", sear(), asm="Axle", mat=red, explode=ex(0, 3), note="Cross-bolted to the axle: one latch holds both arms", fits=("Hook axle", "Latch roller"))
    m.add("Latch fork bolt", cross_bolt(0, .50, SEAR_A - STOW), asm="Hardware", mat=blk, pn="1/4-20 x 1 SHCS", lb=.022, collide=False, explode=ex(0, 5), **mc)
    r = turn(C_ROLL, -STOW)
    m.add("Latch roller", cyl(ROLL_R, .43).moved(on_y(r[0], -.215, r[1])) + cyl(.125, .86).moved(on_y(r[0], -.43, r[1])), asm="Axle", mat=steel, pn="1/2 OD hardened roller, 1/4 dowel", explode=ex(0, 5), fits=("Latch fork", "Latch pawl", "rest pad"), **mc)
    # ------------------------------------------------ latch on the rear rail
    m.add("Latch bracket", bracket(), asm="Latch", explode=ex(0, -5), note="Machined clevis, bolted to the top and front of the rear rail", fits=("rail",), **fixed)
    m.add("Latch rest pad", box(-13.50, C_ROLL[0] - ROLL_R - .005, -.2, .2, 5.02, 5.38), asm="Latch", mat="Flex wheel, 45A", pn="Urethane, 60A", explode=ex(0, -5), note="Keeps the stowed arms from rattling", **mc, **fixed)
    pw = solid_xz(pawl_2d(), -.1875, .1875) + cyl(.30, .86).moved(on_y(Q[0], -.43, Q[1])) - cyl(.1885, 2).moved(on_y(Q[0], -1, Q[1]))
    m.add("Latch pawl", pw, asm="Latch", mat=blk, pn="Custom, 4140 heat treated", explode=ex(0, -2, 3), note="Over center: the deploy springs hold it shut until the lever is pulled", group="latch")
    m.add("Pawl shaft", cyl(.1875, 1.92).moved(on_y(Q[0], -1.12, Q[1])), asm="Latch", mat=steel, pn="3/8 ground shaft", explode=ex(3.5, -4, 3), fits=("Pawl bushing", "Latch pawl", "Hook release"), **mc, group="latch")
    m.add("Pawl bushing", cyl(.25, .1875, .188), [on_y(Q[0], CHEEK[0], Q[1]), on_y(Q[0], -CHEEK[1], Q[1])], asm="Latch", pn="Oilite 3/8 x 1/2", lb=.005, explode=ex(0, -5), fits=("Latch bracket",), **bronze, **mc, **fixed)
    lv = solid_xz(lever_2d(), *LEVER_Y, [(*EYE, .10)]) + cyl(.30, .16).moved(on_y(Q[0], LEVER_Y[0] - .15, Q[1])) - cyl(.1885, 3).moved(on_y(Q[0], -2, Q[1]))
    m.add("Hook release and reset lever", lv, asm="Latch", mat=red, explode=ex(-4, -2, 3), note="The hood cord pulls the front eye up. By hand, pull the ring toward you. Push the arms down to relatch.", fits=("Hook trip cord",), group="latch")
    m.add("Latch bracket bolts", many(screw("10-32", .5), [loc(-13.25, y, P.RZ1 + .1875) for y in (-1, 1)] + [on_x(-12.5625, y, 2.75) for y in (-1, 1)]), asm="Hardware", mat=blk, pn="10-32 x 0.5 BHCS", lb=.016, qty=4, collide=False,
          explode=ex(0, -3), **mc, **fixed)
    m.add("Pawl spring", light(coil(.24, .05, 4.25, .68, .92, leg=.5), .2, .7), loc(Q[0], 0, Q[1]), asm="Latch", mat=steel, pn="Light torsion spring", lb=.004, explode=ex(2.5, -4, 3), collide=False, **mc, **fixed)
    return m.parts


if __name__ == "__main__":
    tot = {}
    for p in build():
        tot[p.group] = tot.get(p.group, 0) + p.lb
        print(f"{p.lb:6.3f}  {p.group:8s} {p.name}")
    print({k: round(v, 2) for k, v in tot.items()}, "total", round(sum(tot.values()), 2))
