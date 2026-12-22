"""One-piece C bumper: drops on from above over eight cones, four Southco R4 slam latches hold it down, two cords let it go.

Everything in group "bumpers" lifts straight up. Strikers and cones stay on the robot (group "chassis").
The Cordura skin is a set of B-spline patches: a section profile (t = distance out from the plywood, z) carried around the C,
with a valley at each corner seam, a little pillow between seams and a folded, sewn end beside the intake gap.
"""
from math import sin, cos, radians, pi, exp, sqrt, hypot, atan2, degrees

from build123d import Face, FilletPolyline
from nanocct.BRep import BRep_Tool
from nanocct.BRepBuilderAPI import BRepBuilderAPI_MakeFace
from nanocct.BRepMesh import BRepMesh_IncrementalMesh
from nanocct.Geom import Geom_BSplineSurface
from nanocct.NCollection import NCollection_Array1__double, NCollection_Array1__int, NCollection_Array2__gp_Pnt
from nanocct.Poly import Poly_TriangulationParameters
from nanocct.TopLoc import TopLoc_Location
from nanocct.gp import gp_Pnt

from .cots import *
from .lib import _extrude, _xz

XI, YI = P.HX + P.BUMPER_CLR, P.HY + P.BUMPER_CLR            # inner face of the plywood
XO, YO = XI + P.BUMPER_PLY, YI + P.BUMPER_PLY                # outer face of the plywood
YE = P.MOUTH                                                 # the returns stop here
ZB, ZT, ZM = P.BZ0, P.BZ1, (P.BZ0 + P.BZ1) / 2
FAB = 0.04
T_MAX = P.BUMPER_T - P.BUMPER_CLR - P.BUMPER_PLY             # fabric face, measured from the plywood's outer face
R_EDGE, R_CORNER = 0.52, 1.0                                 # foam edge radius, plan radius of the corners
CONE_R, CONE_H = 0.3125, 0.75
PLATE_CONE = P.CONE_PLATE                                   # on the module plates, front and rear, threaded on the module bolt
MOD_TOP = 3.94
BRK = 0.1875
LATCH_Z, BAR_Z = 4.55, 4.535
DROP = (-16, 0, 0)

SK = [(1, 1), (1, -1), (-1, 1), (-1, -1)]
WHERE = {(1, 1): "front left", (1, -1): "front right", (-1, 1): "rear left", (-1, -1): "rear right"}


def flip(s, sx, sy):
    """Mirror a part drawn for the front-left station to another corner."""
    if sx < 0:
        s = s.mirror(Plane.YZ)
    if sy < 0:
        s = s.mirror(Plane.XZ)
    return s


# ---------------------------------------------------------------- fabric skin
def _smooth(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


def profile():
    """Section of the cover from the top hem on the back, over the foam, to the bottom hem: (t, z, nt, nz)."""
    face = lambda z: T_MAX - 0.075 * ((z - ZM) / 1.9) ** 2
    top = lambda t: ZT - 0.05 * (max(t - 1.15, 0) / 1.2) ** 2
    up = [(-P.BUMPER_PLY - FAB, z) for z in (5.85, 6.3, 6.7, 6.84)]
    c = (-P.BUMPER_PLY - FAB + .06, 6.935)
    up += [(c[0] - .065 * cos(radians(a)), c[1] + .07 * sin(radians(a))) for a in (0, 45, 90)]
    zt, tf = top(T_MAX - R_EDGE), face(ZT - R_EDGE)
    up += [(t, top(t)) for t in (-.38, -.2, .05, .3, .6, .9, 1.2, 1.5, 1.8, 2.05)]
    c = (tf - R_EDGE, zt - R_EDGE)
    up += [(c[0] + R_EDGE * sin(radians(a)), c[1] + R_EDGE * cos(radians(a))) for a in range(5, 90, 16)]
    up += [(face(z), z) for z in (6.25, 5.95, 5.65, 5.35, 5.05)]
    pts = up + [(face(ZM), ZM)] + [(t, 2 * ZM - z) for t, z in reversed(up)]
    out = []
    for i, (t, z) in enumerate(pts):
        a, b = pts[max(i - 1, 0)], pts[min(i + 1, len(pts) - 1)]
        dt, dz = b[0] - a[0], b[1] - a[1]
        n = hypot(dt, dz)
        out.append((t, z, -dz / n, dt / n))
    return out


PROF = profile()


def corner_r(t):
    return .03 if t <= 0 else .03 + (R_CORNER - .03) * (t / T_MAX) ** 1.25


# legs of the right-hand half: outward normal n, direction of travel d, plywood corner where the leg starts and ends
LEG = {
    "return": dict(n=(1, 0), d=(0, -1), a=(XO, -YE), b=(XO, -YO)),
    "side": dict(n=(0, -1), d=(-1, 0), a=(XO, -YO), b=(-XO, -YO)),
    "rear": dict(n=(-1, 0), d=(0, 1), a=(-XO, -YO), b=(-XO, YO)),
}


def skin_point(leg, t, z, nt, nz, where, dist, sink=True, end=None):
    """World point of the skin and its outward normal.
    where = 'a' or 'b': at arc distance `dist` from the corner seam at that end of the leg; 'm': fraction `dist` of the straight."""
    n, d, A, B = LEG[leg]["n"], LEG[leg]["d"], LEG[leg]["a"], LEG[leg]["b"]
    L, r = abs(B[0] - A[0]) + abs(B[1] - A[1]), corner_r(t)
    q = r * pi / 4
    s1 = L + t - r
    s0 = 0.0 if leg == "return" else -(t - r)
    seam, s, w = 9.0, None, n
    if where == "m":
        s = s0 + (s1 - s0) * dist
    elif where == "s":                                       # absolute distance from the free end
        s = dist
    else:
        seam = dist
        sgn = 1 if where == "b" else -1
        if dist < q:
            f = radians(45) - dist / r                        # angle away from this leg's normal
            m = (d[0] * sgn, d[1] * sgn)                      # normal of the neighbouring leg
            w = (n[0] * cos(f) + m[0] * sin(f), n[1] * cos(f) + m[1] * sin(f))
            s = s1 if sgn > 0 else s0
        else:
            s = s1 - (dist - q) if sgn > 0 else s0 + (dist - q)
    if w is n:
        x, y = A[0] + d[0] * s + n[0] * t, A[1] + d[1] * s + n[1] * t
    else:
        x, y = A[0] + d[0] * s + n[0] * (t - r) + w[0] * r, A[1] + d[1] * s + n[1] * (t - r) + w[1] * r
    if sink:
        body = _smooth((t + .1) / .5)                         # nothing moves where the cloth lies on the plywood
        k = 0.0
        if seam < 3:
            k += .085 * exp(-(seam / .13) ** 2) * body                                         # stitched valley
            k += .016 * sin(2 * pi * (z * .8 + t * .6)) * exp(-((seam - .55) / .5) ** 2) * body   # gathers beside it
        else:
            c = x if leg == "side" else y
            calm = _smooth((abs(c) - 7.2) / 2.5) if leg != "return" else 0.0                    # flat behind the numbers
            k += .014 * sin(2 * pi * c / 4.7 + 1.3 * t + .5 * z) * calm * body
        x, y, z = x - k * nt * w[0], y - k * nt * w[1], z - k * nz
    return (x, y, z), (nt * w[0], nt * w[1], nz)


ARC = (0.0, .06, .13, .22, .34, .50, .70, .95, 1.3, 1.8)


def rows(leg):
    """Control net, one list of points per station along the leg."""
    out = []
    put = lambda w, g: out.append([skin_point(leg, *p, w, g)[0] for p in PROF])
    if leg == "return":
        x0 = XO
        def at(t, z, back):                                   # back = distance in from the end plane
            return (x0 + t, -(YE - FAB) - back, z)
        re = [.06 + .34 * _smooth((t - .0) / .7) for t, *_ in PROF]
        end = [(t - nt * r, z - nz * r) for (t, z, nt, nz), r in zip(PROF, re)]
        for f in (1.0, .96, .88, .74, .58, .42, .26, .12, .03):
            dome = -.03 * sin(pi * min(f, .9)) + (.035 if f > .94 else 0)
            out.append([at(t, ZM + (z - ZM) * (1 - f), dome * _smooth((t + .1) / .5)) for t, z in end])
        for a in (90, 72, 54, 36, 18, 0):
            out.append([at(t - nt * r * (1 - cos(radians(a))), z - nz * r * (1 - cos(radians(a))), r * (1 - sin(radians(a)))) for (t, z, nt, nz), r in zip(PROF, re)])
        for g in (.6, 1.1, 1.7, 2.4, 3.1):
            put("s", g)
        for g in reversed(ARC):
            put("b", g)
        return out
    for g in ARC:
        put("a", g)
    n = 15
    for i in range(1, n):
        put("m", .045 + .91 * i / n)
    for g in reversed(ARC):
        put("b", g)
    return out


def bspline(net, deg=2):
    """Smooth surface with `net` (inches) as its control net: smooth, no ripples."""
    nu, nv = len(net), len(net[0])
    poles = NCollection_Array2__gp_Pnt(1, nu, 1, nv)
    for i, row in enumerate(net):
        for j, (x, y, z) in enumerate(row):
            poles.SetValue(i + 1, j + 1, gp_Pnt(x * IN, y * IN, z * IN))

    def knots(n, deg):
        k = n - deg + 1
        kn, mu = NCollection_Array1__double(1, k), NCollection_Array1__int(1, k)
        for i in range(k):
            kn.SetValue(i + 1, float(i))
            mu.SetValue(i + 1, deg + 1 if i in (0, k - 1) else 1)
        return kn, mu
    ku, mu = knots(nu, deg)
    kv, mv = knots(nv, deg)
    return Face(BRepBuilderAPI_MakeFace(Geom_BSplineSurface(poles, ku, kv, mu, mv, deg, deg), 1e-6).Face())


def light(shape, tol=.3, ang=.45):
    """Pre-mesh soft parts coarser than the exporter would. OCC reuses a mesh whose stored parameters match what it is asked for,
    so the exporter's settings (0.10 mm, 0.28 rad) are written onto the coarse mesh."""
    def each():
        lc = TopLoc_Location()
        for f in shape.faces():
            t = BRep_Tool.Triangulation_s(f.wrapped, lc)
            if t is not None:
                yield t, [BRep_Tool.PolygonOnTriangulation_s(e.wrapped, t, lc) for e in f.edges()]
    BRepMesh_IncrementalMesh(shape.wrapped, tol, False, ang, True)
    for t, es in each():
        t.Parameters(Poly_TriangulationParameters(.10, .28, .010))
        for q in es:
            if q:
                q.Deflection(.10)
    return shape


def cover():
    half = [rows(k) for k in ("return", "side")]
    left = [[[(x, -y, z) for x, y, z in r] for r in reversed(net)] for net in half]
    return light(Compound(children=[bspline(n) for n in half + left + [rows("rear")]]))


def dash(o, u, n, ln=.13, w=.03, h=.016):
    pl = Plane(origin=[c * IN for c in o], x_dir=u, z_dir=n)
    return Box(ln * IN, w * IN, h * IN).moved(pl.location)


def stitches():
    """Two rows of topstitching along every corner seam and one pair across each closed end."""
    prof = [p for p in PROF if p[0] > .22]
    out = []
    lines = [("return", "b"), ("side", "a"), ("side", "b"), ("rear", "a")]
    for leg, end in lines:
        pts = [skin_point(leg, *p, end, .20) for p in prof]
        acc, nxt = 0.0, .1
        for (a, na), (b, nb) in zip(pts, pts[1:]):
            v = [b[i] - a[i] for i in range(3)]
            ln = sqrt(sum(c * c for c in v))
            while nxt <= acc + ln:
                f = (nxt - acc) / ln
                o = [a[i] + v[i] * f + na[i] * .004 for i in range(3)]
                out.append(dash(o, v, na))
                nxt += .2
            acc += ln
    for i in range(9):
        for dz in (-.13, .13):
            out.append(dash((XO + .35 + .2 * i, -(YE - FAB) + .012, ZM + dz), (1, 0, 0), (0, 1, 0)))
    return Compound(children=out + [s.mirror(Plane.XZ) for s in out])


def numbers():
    """4 in vinyl letters cut from a thin shell that follows the face of the cover."""
    f = lambda e: [((t + nt * e) * IN, (z + nz * e) * IN) for t, z, nt, nz in PROF if t > T_MAX - .45]
    a, b = f(.004), f(.026)
    sk = make_face([Spline(*a), Line(a[-1], b[-1]), Spline(*b[::-1]), Line(b[0], a[0])])
    out = []
    for o, xd, zd in (((-XO, 0), (0, -1, 0), (-1, 0, 0)), ((0, YO), (-1, 0, 0), (0, 1, 0)), ((0, -YO), (1, 0, 0), (0, -1, 0))):
        # shell section lives in the (outward, up) plane
        pl = Plane(origin=(o[0] * IN, o[1] * IN, 0), x_dir=zd, z_dir=Vector(*zd).cross(Vector(0, 0, 1)))
        shell = _extrude(pl * sk, 8 * IN, both=True)
        t = Text(P.TEAM, font_size=5.42 * IN, font_path="C:/Windows/Fonts/ariblk.ttf", align=(Align.CENTER, Align.CENTER))
        bb = t.bounding_box()
        t = t.scale(3.86 * IN / bb.size.Y)
        bb = t.bounding_box()
        t = t.moved(Location((-bb.center().X, -bb.center().Y, 0)))
        tp = Plane(origin=((o[0] + zd[0] * 2) * IN, (o[1] + zd[1] * 2) * IN, ZM * IN), x_dir=xd, z_dir=zd)
        out.append(shell & _extrude(tp * t, 1.2 * IN))
    return out





# ---------------------------------------------------------------- foam, plywood, hem
def c_ring(t0, t1, z0, z1, ye, r=0.0):
    """Plan of the C between two distances from the plywood face, extruded."""
    out = [(XO + t1, ye), (XO + t1, YO + t1), (-XO - t1, YO + t1), (-XO - t1, -YO - t1), (XO + t1, -YO - t1), (XO + t1, -ye)]
    inn = [(XO + t0, -ye), (XO + t0, -YO - t0), (-XO - t0, -YO - t0), (-XO - t0, YO + t0), (XO + t0, YO + t0), (XO + t0, ye)]
    s = extrude(Polygon(*[(x * IN, y * IN) for x, y in out + inn], align=None), (z1 - z0) * IN).moved(loc(0, 0, z0))
    if r:
        e = [q for q in s.edges().filter_by(Axis.Z) if abs(abs(q.center().X) - (XO + t1) * IN) < 1 and abs(abs(q.center().Y) - (YO + t1) * IN) < 1]
        s = fillet(e, 1.2 * IN)
        lim = lambda q: max(abs(q.center().X) - (XO + t1 - .5) * IN, abs(q.center().Y) - (YO + t1 - .5) * IN) > 0
        far = lambda q: abs(q.center().Z - ZM * IN) > 1 * IN
        e = [q for q in s.edges() if lim(q) and q.length > 3 * IN and far(q)]
        e += [q for q in s.edges() if q.length < 2.1 * IN and q.geom_type.name == "CIRCLE" and far(q)]
        e += [q for q in s.edges() if abs(abs(q.center().Y) - ye * IN) < .1 and q.center().X > (XO + t0 + .1) * IN]
        s = fillet(e, r * IN)
    return s


def plywood():
    """Five boards of 1/2 in Baltic birch with finger joints at the four corners."""
    z0, z1, n = ZB + .05, ZT - .05, 5
    h = (z1 - z0) / n
    side = [box(-XO, XO, YI, YO, z0, z1), box(-XO, XO, -YO, -YI, z0, z1)]
    cross = [box(-XO, -XI, -YO, YO, z0, z1), box(XI, XO, YE, YO, z0, z1), box(XI, XO, -YO, -YE, z0, z1)]
    for sx in (1, -1):
        for sy in (1, -1):
            lo = lambda a, b: (min(a, b), max(a, b))
            for i in range(n):
                c = box(*lo(sx * XI, sx * XO), *lo(sy * YI, sy * YO), z0 + i * h, z0 + (i + 1) * h)
                if i % 2:
                    side[0 if sy > 0 else 1] -= c
                else:
                    k = 0 if sx < 0 else 1 if sy > 0 else 2
                    cross[k] -= c
    return Compound(children=side + cross)


def inner_strip(z0, z1, d0, d1):
    """Flat strip lying against the inside of the plywood, d0..d1 off its face, all around the C."""
    a, b = XI - d1, YI - d1
    A, B = XI - d0, YI - d0
    ps = [box(-a, a, b, B, z0, z1), box(-a, a, -B, -b, z0, z1), box(-A, -a, -B, B, z0, z1), box(a, A, YE, B, z0, z1), box(a, A, -B, -YE, z0, z1)]
    return ps


def staples(z):
    """Crowns at 1 in pitch, slightly crooked like the real thing."""
    out, k = [], 0
    d = FAB + .012
    s = Box(.46 * IN, .03 * IN, .024 * IN)
    def put(x, y, nx, ny):
        nonlocal k
        k += 1
        tilt = (12, -8, 5, -15, 9, -4, 17)[k % 7] + 90 * (k % 2)
        pl = Plane(origin=(x * IN, y * IN, (z + .03 * ((k * 5) % 3 - 1)) * IN), x_dir=(-ny, nx, 0), z_dir=(nx, ny, 0))
        out.append(s.moved(pl.location * Location((0, 0, 0), (0, 0, tilt * .35 + (90 if k % 3 == 0 else 0)))))
    for i in range(-13, 14):
        put(i, YI - d - .008, 0, -1)
        put(i, -YI + d + .008, 0, 1)
        put(-XI + d + .008, i, 1, 0)
    for y in (10.1, 11.0, 12.0, 13.0, 14.0):
        put(XI - d - .008, y, -1, 0)
        put(XI - d - .008, -y, -1, 0)
    return out


# ---------------------------------------------------------------- quick release
def cone():
    """7075 cone: straight base, long taper, tapped 10-32 from below."""
    pts = [(.08, 0), (CONE_R, 0), (CONE_R, .19), (.20, CONE_H - .05), (.16, CONE_H), (.08, CONE_H)]
    return revolve(Plane.XZ * Polygon(*[(r * IN, z * IN) for r, z in pts], align=None), Axis.Z)


def angle(x0, x1, xh1, y_in, y_ply, z0, z_top, hole):
    """3/16 angle bracket standing against the plywood: horizontal leg x0..xh1 with the cone hole, tall leg x0..x1."""
    v = box(x0, x1, y_ply - BRK, y_ply, z0, z_top)
    v = fillet([e for e in v.edges().filter_by(Axis.Y) if e.center().Z > (z_top - .01) * IN], .3 * IN)
    h = box(x0, xh1, y_in, y_ply, z0, z0 + BRK)
    h = fillet([e for e in h.edges().filter_by(Axis.Z) if e.center().Y < (y_in + .01) * IN], .28 * IN)
    s = v + h
    try:
        e = [q for q in s.edges().filter_by(Axis.X) if abs(q.center().Y - (y_ply - BRK) * IN) < .1 and abs(q.center().Z - (z0 + BRK) * IN) < .1]
        s = fillet(e, .12 * IN)
    except Exception:
        pass
    return s - cyl(hole[2], 1).moved(loc(hole[0], hole[1], z0 - .3))


def latch():
    """Southco R4-05 class slam latch, mouth down, closed on the striker. Front-left station, world coordinates."""
    X, Z, y0 = P.LATCH_X, LATCH_Z, 13.80
    b = BAR_Z - Z
    o = [(-.905, -.37), (.905, -.37), (.905, .28), (.74, .46), (-.905, .46)]
    sk = Polygon(*_xz(o), align=None)
    sk = fillet(sk.vertices(), .07 * IN)
    mouth = Rectangle(.42 * IN, 1.0 * IN).moved(Location((0, (-b + .5) * IN))) + Circle(.21 * IN).moved(Location((0, -b * IN)))
    plate = extrude(sk - mouth, .06 * IN).moved(Location((0, 0, 0), (-90, 0, 0)))
    bosses = [cyl(.17, .43, .085).moved(on_y(sx * .5, -.0205, 0)) for sx in (-1, 1)]
    web = box(-.905, .905, 0, .3875, .40, .46)
    shell = (plate.moved(loc(0, 0, 0)) + plate.moved(loc(0, .3275, 0)) + web).fuse(*bosses)
    cam = make_hull_xz([(.5, 0, .26), (.02, b, .33)]) - Circle(.15 * IN).moved(Location((0, -b * IN))) - Rectangle(.5 * IN, .22 * IN).moved(Location((-.25 * IN, (-b + .02) * IN)))
    cam = extrude(cam, .16 * IN).moved(Location((0, .125 * IN, 0), (-90, 0, 0)))
    ear = make_hull_xz([(-.5, 0, .24), (-.475, .73, .2)]) - Circle(.125 * IN).moved(Location((-.475 * IN, -.73 * IN)))
    ear = extrude(ear, .1 * IN).moved(Location((0, .155 * IN, 0), (-90, 0, 0)))
    ear = ear - box(-.36, .4, 0, 1, -.4, .30)
    at = lambda s: s.moved(loc(X, y0, Z))
    return [at(shell), at(cam), at(ear)]


def make_hull_xz(cs):
    """Belt-shaped outline around two circles (x, z, r), as a sketch in the plate_xz convention."""
    (x1, z1, r1), (x2, z2, r2) = cs
    d, a = hypot(x2 - x1, z2 - z1), atan2(z2 - z1, x2 - x1)
    f = acos((r1 - r2) / d)
    q = lambda x, z, r, s: ((x + r * cos(a + s * f)) * IN, -(z + r * sin(a + s * f)) * IN)
    return Polygon(q(x1, z1, r1, 1), q(x2, z2, r2, 1), q(x2, z2, r2, -1), q(x1, z1, r1, -1), align=None) + Circle(r1 * IN).moved(Location((x1 * IN, -z1 * IN))) + Circle(r2 * IN).moved(Location((x2 * IN, -z2 * IN)))


def striker():
    """Wire-form striker: 1.5 x 1.0 base on the rail top, loop across the rail."""
    b = fillet(box(-.75, .75, -.5, .5, 0, .09).edges().filter_by(Axis.Z), .12 * IN)
    for x in (-.5, .5):
        b -= cyl(.09, 1).moved(loc(x, 0, -.5))
    h = (BAR_Z - P.RZ1) * IN
    w = .305 * IN
    path = FilletPolyline((0, -w, 0), (0, -w, h), (0, w, h), (0, w, 0), radius=.18 * IN)
    return b, sweep(Plane(origin=(0, -w, 0), z_dir=(0, 0, 1)) * Circle(.125 * IN), path=path)


def cords(sy):
    """Red paracord from both latch eyes of one side to a pull loop in the middle."""
    e, z, y = P.LATCH_X - .475, LATCH_Z + .73, 14.005
    a = [(e, y, z), (e - .35, y + .06, z + .06), (3.4, 14.42, 5.36), (1.8, 14.43, 5.33), (.62, 14.43, 5.42)]
    r = .082
    loop = [(.62, 14.43, 5.42), (.36, 14.40, 5.62), (.40, 14.36, 6.25), (0, 14.33, 6.60), (-.40, 14.36, 6.25), (-.36, 14.40, 5.62), (-.62, 14.43, 5.42)]
    def rope(pts, rad):
        v = [tuple(c * IN for c in p) for p in pts]
        path = FilletPolyline(*v, radius=rad * IN)
        return sweep(Plane(origin=path @ 0, z_dir=path % 0) * Circle(r * IN), path=path)
    run = rope(a, .30)
    s = [run, run.mirror(Plane.YZ), rope(loop, .17)]
    s += [Sphere(.14 * IN).moved(loc(sx * (e + .03), y - .12, z)) for sx in (1, -1)]
    c = Compound(children=s)
    return c if sy > 0 else c.mirror(Plane.XZ)


def cord_guide():
    """Printed holder: keeps the cords flat on the plywood and the pull loop clipped inside the bumper."""
    g = box(-.95, .95, 14.27, YI, 5.12, 5.72)
    g = fillet(g.edges().filter_by(Axis.Y), .16 * IN)
    g = g - box(-.52, .52, 14.2, 14.54, 5.0, 5.9)
    g = g - cyl(.12, 3).moved(on_x(-1.5, 14.43, 5.42))
    return g - many(cyl(.1, 1), [on_y(x, 14.0, 5.23) for x in (-.76, .76)])


def build(blue=False):
    m = Model("Bumpers", group="bumpers", explode=DROP)
    red = "Cordura, blue" if blue else "Cordura, red"
    note = "Drops on from above over eight cones; push down and four latches click. Pull one cord per side and lift."
    # ---- soft parts
    m.add("Bumper cover", cover(), asm="Cover and padding", mat=red, pn="am-2676" if blue else "am-2675", vendor="AndyMark", lb=0.72, collide=False, note="1000D nylon, sewn corner seams, stapled behind the plywood")
    hem = inner_strip(5.85, ZT - .25, 0, FAB) + inner_strip(ZB + .25, 2 * ZM - 5.85, 0, FAB)
    m.add("Cover hem", Compound(children=hem), asm="Cover and padding", mat=red, pn="Custom, part of the cover", lb=0.06, collide=False)
    tape = inner_strip(5.62, 6.18, FAB, FAB + .012) + inner_strip(2 * ZM - 6.18, 2 * ZM - 5.62, FAB, FAB + .012)
    m.add("Edge tape", Compound(children=tape), asm="Cover and padding", mat="Black plastic", lb=0.04, collide=False)
    m.add("Seam topstitching", stitches(), asm="Cover and padding", mat="Black plastic", pn="Custom, part of the cover", lb=0.01, collide=False)
    vinyl = numbers()
    for nm, s in zip(("rear", "left side", "right side"), vinyl):
        m.add(f"{P.TEAM} lettering, {nm}", s, asm="Cover and padding", mat="White vinyl", lb=0.03, collide=False, note="4 in heat-transfer vinyl")
    m.add("Bumper foam, inner layer", c_ring(.0, 1.0, ZB + .15, ZT - .15, YE + .14), asm="Cover and padding", mat="PE foam", pn="1 in XLPE, 3 lb/ft3", vendor="Foam supplier", collide=False)
    m.add("Bumper foam, outer layer", c_ring(1.0, T_MAX - .15, ZB + .15, ZT - .15, YE + .03, .44), asm="Cover and padding", mat="PE foam", pn="1.75 in XLPE, 2 lb/ft3", vendor="Foam supplier", fits=("Bumper cover",))
    # ---- backing
    m.add("Bumper backing boards", plywood(), asm="Backing", mat="Baltic birch", note="1/2 in Baltic birch, finger jointed and glued", fits=("foam", "corner angle", "bracket"))
    ang = box(XI - 1.3, XI, YI - .0625, YI, 3.95, 5.55) + box(XI - .0625, XI, YI - 1.3, YI, 3.95, 5.55)
    for sx, sy in SK:
        m.add(f"Bumper corner angle, {WHERE[sx, sy]}", flip(ang, sx, sy), asm="Backing", mat="6061, clear anodize", note="1/16 in, glued and riveted")
    # ---- brackets, latches
    side = angle(3.95, 7.2, 5.05, 13.52, YI, P.RZ1, 5.25, (P.CONE_X, 14.0, CONE_R + .022))
    side = side - box(5.15, 7.5, 14.3, YI + .1, P.RZ1 - .1, P.RZ1 + .15)                            # tall leg passes over the striker base
    pb = box(XI - BRK, XI, 9.56, 11.56, MOD_TOP, 5.44)
    pb = fillet([e for e in pb.edges().filter_by(Axis.X) if e.center().Z > 5.43 * IN], .3 * IN)
    ph = extrude(Polygon(*[(x * IN, y * IN) for x, y in ((13.06, 10.65), (12.80, 10.22), (12.80, 9.86), (13.07, 9.56), (XI, 9.56), (XI, 10.65))], align=None), BRK * IN).moved(loc(0, 0, MOD_TOP))
    ph = fillet([e for e in ph.edges().filter_by(Axis.Z) if e.center().X < 13.1 * IN], .10 * IN)      # both corners cut back: module bolt pattern below, wheel guard above
    pb = pb + ph
    pb = fillet([q for q in pb.edges().filter_by(Axis.Y) if abs(q.center().X - (XI - BRK) * IN) < .1 and abs(q.center().Z - (MOD_TOP + BRK) * IN) < .1], .12 * IN)
    pb = pb - cyl(CONE_R + .022, 1).moved(loc(*PLATE_CONE, MOD_TOP - .3))
    shell, cam, ear = latch()
    st_base, st_loop = striker()
    c = cone()
    spacer = many(cyl(.2, .25, .085), [on_y(P.LATCH_X + d, 14.1875, LATCH_Z) for d in (-.5, .5)])
    screws8 = many(screw("8-32", .95, "fhcs"), [on_y(P.LATCH_X + d, YI + .02, LATCH_Z) for d in (-.5, .5)])
    side_nuts = [(4.28, 4.32), (4.72, 5.0), (7.0, 5.02)]
    plate_nuts = [(9.95, 5.1), (11.2, 5.1), (11.2, 4.3)]
    snut = many(nylock(), [on_y(x, YI - BRK, z, -1) for x, z in side_nuts])
    pnut = many(nylock(), [on_x(XI - BRK, y, z, -1) for y, z in plate_nuts])
    sbolt = many(screw("10-32", .92, "fhcs"), [on_y(x, YO - .01, z) for x, z in side_nuts])
    pbolt = many(screw("10-32", .92, "fhcs"), [on_x(XO - .01, y, z) for y, z in plate_nuts])
    for sx, sy in SK:
        w = WHERE[sx, sy]
        f = lambda s: flip(s, sx, sy)
        m.add(f"Bumper bracket, side {w}", f(side), asm="Quick release", mat="6061, clear anodize", note="3/16 in angle: cone hole and latch mount", fits=("cone", "Slam latch", "backing"))
        m.add(f"Bumper bracket, {'front' if sx > 0 else 'rear'} {'left' if sy > 0 else 'right'}", f(pb), asm="Quick release", mat="6061, clear anodize", note="3/16 in angle on the module plate cone", fits=("cone", "backing"))
        m.add(f"Slam latch, {w}", [Body(f(shell), None, "Steel, zinc"), Body(f(cam), None, "Steel, black oxide"), Body(f(ear), None, "Steel, black oxide")],
              asm="Quick release", mat="Steel, zinc", pn=PN["latch"][0], vendor=PN["latch"][1], lb=PN["latch"][2], note="Clicks shut on the rail striker; the cord pulls its eye", fits=("Striker", "bracket", "Latch spacers"))
        m.add(f"Latch spacers, {w}", f(spacer), asm="Hardware", mat="6061, bare", lb=0.004, qty=2, collide=False)
        m.add(f"Latch screws, {w}", f(screws8), asm="Hardware", mat="Steel, zinc", pn="8-32 x 1 FHCS", vendor="McMaster-Carr", lb=0.012, qty=2, collide=False)
        m.add(f"Bracket screws, {w}", Compound(children=[f(sbolt), f(pbolt)]), asm="Hardware", mat="Steel, zinc", pn="10-32 x 0.9 FHCS", vendor="McMaster-Carr", lb=0.036, qty=6, collide=False)
        m.add(f"Bracket nuts, {w}", Compound(children=[f(snut), f(pnut)]), asm="Hardware", mat="Steel, zinc", pn="10-32 nylock", vendor="McMaster-Carr", lb=0.024, qty=6, collide=False)
        # robot side
        up = (0, 0, 3)
        m.add(f"Striker, {w}", [Body(st_base), Body(st_loop)], loc(sx * P.LATCH_X, sy * 14.0, P.RZ1), asm="Robot side", mat="Steel, zinc", pn=PN["striker"][0], vendor=PN["striker"][1], lb=PN["striker"][2],
              group="chassis", explode=up, fits=("rail",))
        m.add(f"Striker screws, {w}", many(screw("8-32", .5), [loc(sx * P.LATCH_X + d, sy * 14.0, P.RZ1 + .09) for d in (-.5, .5)]), asm="Hardware", mat="Steel, zinc", pn="8-32 x 0.5 BHCS", vendor="McMaster-Carr",
              lb=0.006, qty=2, group="chassis", explode=up, collide=False)
        m.add(f"Bumper cone, side rail {w}", c, loc(sx * P.CONE_X, sy * 14.0, P.RZ1), asm="Robot side", mat="7075, clear anodize", pn=PN["cone"][0], lb=None, group="chassis", explode=up, note="Takes the side loads; bolted through the rail from below", fits=("rail",))
        m.add(f"Bumper cone, module {w}", c, loc(sx * PLATE_CONE[0], sy * PLATE_CONE[1], MOD_TOP), asm="Robot side", mat="7075, clear anodize", pn=PN["cone"][0], lb=None, group="chassis", explode=up, note="Threads onto the module bolt", fits=("MK5n", "odule"))
        m.add(f"Cone screw, {w}", screw("10-32", 2.6, "shcs"), Location((sx * P.CONE_X * IN, sy * 14.0 * IN, (P.PAN_Z0) * IN), (180, 0, 0)), asm="Hardware", mat="Steel, black oxide", pn="10-32 x 2.75 SHCS", vendor="McMaster-Carr", lb=0.02, group="chassis", explode=(0, 0, -9), collide=False)
    # ---- release cords
    for sy, nm in ((1, "left"), (-1, "right")):
        m.add(f"Release cord, {nm}", cords(sy), asm="Quick release", mat=red, pn="550 paracord", vendor="Generic", lb=0.02, collide=False, note="Pull the loop: both latches on this side let go")
        g = cord_guide()
        m.add(f"Cord holder, {nm}", g if sy > 0 else g.mirror(Plane.XZ), asm="Quick release", mat="Printed nylon-CF", note="Keeps the pull loop clipped inside the bumper", fits=("backing",))
    # ---- small hardware
    st = staples(5.92) + staples(2 * ZM - 5.92)
    m.add("Cover staples", Compound(children=st), asm="Hardware", mat="Steel, zinc", pn="T50 3/8 in", vendor="Arrow", lb=0.06, qty=len(st), collide=False)
    pads = [box(x0, x0 + 1.9, YI - .11, YI - .055, 2.62, 3.62) for x0 in (4.4, -6.3)]
    pads += [p.mirror(Plane.XZ) for p in pads] + [box(-XI + .055, -XI + .11, y0, y0 + 1.9, 2.62, 3.62) for y0 in (-5.95, 4.05)]
    m.add("Bumper rub pads", Compound(children=pads), asm="Hardware", mat="Black plastic", pn="Black UHMW strip, 1/16 in", lb=0.03, qty=len(pads), collide=False, note="Take up the 1/8 in gap to the frame rails")
    m.parts[0].note += ". " + note
    return m.parts
