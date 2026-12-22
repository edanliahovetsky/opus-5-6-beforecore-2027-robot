"""Electronics: two-sided brain plate in the left bay, inverted power distribution that is reached from below once the under cover (chassis.py)
is off, battery and main breaker in the right bay, radio, cameras and sensors.

Every device has a pose in POSE (device frame -> robot frame). PORTS holds the real wire entries, measured in the vendor meshes, in the
device frame: (point, outward direction). port("Systemcore", "PWR") gives the same in robot coordinates; wiring.py is built on that.
"""
from math import cos, sin, radians, hypot
from functools import lru_cache

from shapely.geometry import Polygon as SPoly, Point as SPoint, box as sbox, LineString
from shapely.ops import unary_union
from build123d import Vector

from . import params as P
from .lib import *
from .lib import _xz
from .cots import PN, screw, nylock, standoff, washer, many, on_y, on_x

# ---------------------------------------------------------------- layout (inches)
PLATE_Z = (3.75, 3.875)                              # brain plate, on top of the rails; it is also the left frame gusset
PLATE = [(-6.1, 6.9), (4.2, 6.9), (4.2, 13.4), (3.75, 13.4), (3.75, 14.2), (-3.75, 14.2), (-3.75, 13.4), (-6.1, 13.4)]
SLOT_IN, SLOT_OUT = (0.35, 1.3, 8.05, 8.72), (2.42, 3.12, 13.1, 13.48)   # wire slots in the brain plate, inboard and outboard
COVER_TOP = P.RZ0 - .03125                            # top face of the drop-off under cover, see chassis.py
POSTS = [(-1.2, 8.74), (-2.6, 13.28)]                # rubber-tipped posts that stop the cover from flexing into the breakers
IMU = (2.95, 8.62)                                   # over the left outer cross rail, next to its joint with the spine
PASS_L, PASS_R = P.BOX_PASS[1], P.BOX_PASS[-1]
RADIO_LANDS = [(6.45, 8.08), (7.75, 7.69), (4.9, 6.45), (7.75, 6.35)]    # (x, z) in the left mouth plate
BAT = (-2.425, -11.9, 1.875)                         # battery base center, on a 1/8 pad on the pan
BREAKER = (3.52, -11.95, 4.0)
SB_X, SB_Y, SB_Z = 1.735, -12.89, (6.1, 7.3)         # connector pair stands ahead of the battery: robot half, battery half
RSL_C = (2.98, 11.76)
LL_C, LL_YAW, LL_PITCH = (10.55, 11.6, 8.0), 15.0, 20.0


def _frame(x, y, z, ex, ez):
    """Location whose local X and Z axes point along ex and ez."""
    return Plane(origin=(x * IN, y * IN, z * IN), x_dir=ex, z_dir=ez).location


def _ll(sgn):
    a, b = radians(LL_YAW), radians(LL_PITCH)
    n = (cos(a) * cos(b), sin(a) * cos(b), sin(b))   # viewing direction; local +Y up, local +X to the left
    s = _frame(*LL_C, (-sin(a), cos(a), 0), n)
    return s if sgn > 0 else Location((0, 0, 0), (0, 0, 180)) * s


# motors: position and roll as built in drivetrain.py, shooter.py, lane.py and hood.py (checked by `python -m robot.wiring`)
_mod = {"FL": (0, 1, 290.0), "FR": (0, -1, 290.0), "RL": (180, -1, 320.0), "RR": (180, 1, 320.0)}


def _swerve(k, what):
    rz, h, r60 = _mod[k]
    base = loc(P.WX * (1 if rz == 0 else -1), P.WY * (1 if k in ("FL", "RL") else -1), 0, rz=rz)
    if what == "coder":
        return base * loc(0, 0, 5.18, rz=0 if h > 0 else 180)
    c, r = (P.MOD_X60, r60) if what == "x60" else (P.MOD_X44, 263.0)
    return base * loc(c[0], h * c[1], P.MOD_MOTOR_Z, rz=r if h > 0 else 180 - r)


POSE = {
    "PDP 2.0": loc(-1.5, 11.0, PLATE_Z[0], rx=180),                          # upside down, battery lugs at the rear, channel 0 rear outboard
    "Systemcore": loc(-1.6, 11.75, PLATE_Z[1] + 0.25),
    "CANivore": loc(-2.0, 9.4, PLATE_Z[1] + 0.06, rz=-90),
    "CANdle": loc(1.62, 11.55, PLATE_Z[1] + 0.32, rz=90),
    "RSL": loc(*RSL_C, PLATE_Z[1] + 2.25),
    "Radio VH-109": on_y(6.35, 10.075, 7.36, 1, 180),
    "Pigeon 2": loc(*IMU, PLATE_Z[1]),
    "Main breaker 120 A": loc(*BREAKER, rz=90),
    "Battery ES17-12": loc(*BAT),
    "SB connector, robot side": _frame(SB_X, SB_Y, SB_Z[0], (0, 0, -1), (0, 1, 0)),
    "SB connector, battery side": _frame(SB_X, SB_Y, SB_Z[1], (0, 0, 1), (0, 1, 0)),
    "CANrange rear": on_y(P.SENSE[0][0], -P.BOX_Y1 - 0.71, P.SENSE[0][1], 1, 0),
    "CANrange front": on_y(P.SENSE[1][0], -P.BOX_Y1 - 0.71, P.SENSE[1][1], 1, 0),
    "Limelight front": _ll(1), "Limelight rear": _ll(-1),
    "Sensor splice left": loc(0.45, 9.56, PLATE_Z[1]),
    "Sensor splice right": loc(0.55, -7.62, 3.75, rz=180),
    "Flywheel Kraken X60 L": on_y(P.M_F[0], 5.5, P.M_F[1], 1, 90), "Flywheel Kraken X60 R": on_y(P.M_F[0], -5.5, P.M_F[1], -1, 90),
    "Roller Kraken X60": on_y(P.M_R[0], 5.5, P.M_R[1], 1, -90), "Kicker Kraken X44": on_y(P.M_K[0], -5.5, P.M_K[1], -1, 90),
    "Hood Kraken X44": on_y(P.M_H[0], -5.5, P.M_H[1], -1, 90),
}
for _k in _mod:
    POSE[f"Drive Kraken X60 {_k}"], POSE[f"Steer Kraken X44 {_k}"], POSE[f"CANcoder {_k}"] = (_swerve(_k, w) for w in ("x60", "x44", "coder"))

# ---------------------------------------------------------------- measured wire entries, device frame: point just inside the terminal, way out
_X60 = {"+": ((-.56, -.80, -2.62), (0, -1, 0)), "-": ((.56, -.80, -2.62), (0, -1, 0)), "can": ((.25, -.80, -2.60), (0, -1, 0)), "can2": ((-.25, -.80, -2.60), (0, -1, 0))}
_X44 = {"+": ((-.43, -.55, -2.66), (0, -1, 0)), "-": ((.43, -.55, -2.66), (0, -1, 0)), "can": ((.22, -.66, -2.62), (0, -1, 0)), "can2": ((-.22, -.66, -2.62), (0, -1, 0))}
_UP = (0, 0, 1)
PORTS = {
    "Systemcore": {"PWR": ((-1.504, 1.036, .95), _UP), "RSL": ((-2.354, -.85, .95), _UP), "ETH": ((2.05, .253, 1.0), _UP), "I2C": ((2.02, -.75, .95), _UP),
                   **{f"USB{i}": ((.33 + .44 * i, -.924, 1.05), _UP) for i in range(4)}, **{f"S{i}": ((-.194 + .5395 * i, 1.129, .95), _UP) for i in range(5)}},
    "CANivore": {"USB": ((0, -1.04, .39), (0, -1, 0)), "CAN": ((.137, 1.10, .372), (0, 1, 0)), "CAN2": ((-.137, 1.10, .372), (0, 1, 0))},
    "CANdle": {"PWR": ((.85, .225, .02), (0, 0, -1)), "CAN": ((-.85, .225, .02), (0, 0, -1)), "CAN2": ((-.85, -.225, .02), (0, 0, -1))},
    "RSL": {"SIG": ((0, 0, -1.2), (0, 0, -1))},
    "Radio VH-109": {"ETH0": ((2.2, -.53, .53), (1, 0, 0)), "ETH1": ((2.2, .035, .53), (1, 0, 0)), "PWR": ((2.2, .545, .48), (1, 0, 0)),
                     "ETH2": ((-2.2, -.28, .53), (-1, 0, 0)), "ETH3": ((-2.2, .28, .53), (-1, 0, 0))},
    "Pigeon 2": {"CAN": ((-.2, .90, .23), (0, 1, 0)), "PWR": ((.2, .90, .23), (0, 1, 0))},
    "Main breaker 120 A": {"BAT": ((-1.12, .52, .47), (0, 0, 1)), "AUX": ((1.12, -.52, .47), (0, 0, 1))},
    "Battery ES17-12": {"+": ((2.85, -1.2, 6.41), (0, 0, 1)), "-": ((-2.85, -1.2, 6.41), (0, 0, 1))},
    "SB connector, robot side": {"+": ((.80, 0, -.41), (1, 0, 0)), "-": ((.80, 0, .41), (1, 0, 0))},
    "SB connector, battery side": {"+": ((.80, 0, -.41), (1, 0, 0)), "-": ((.80, 0, .41), (1, 0, 0))},
    "Limelight": {"ETH": ((.85, -.90, .67), (0, -1, 0)), "PWR": ((1.53, .44, .56), (1, 0, 0))},
    "CANrange": {"PWR": ((-.137, .72, .365), (0, 1, 0)), "CAN": ((.137, .72, .365), (0, 1, 0))},
    "CANcoder": {"CAN": ((-.09, -.58, .34), (0, -1, 0)), "PWR": ((.09, -.58, .34), (0, -1, 0))},      # the window above its circuit board
}
_c, _s = .667, .745                                  # the PDP spring terminals look outward and up at 48 degrees
PDP_X = [-3.12 + .5911 * i for i in range(6)] + [.48 + .5911 * i for i in range(6)]
PORTS["PDP 2.0"] = {"LUG+": ((-4.28, -.55, .97), (0, 1, 0)), "LUG-": ((-3.77, 1.55, .97), (0, 1, 0))}
for _i, _x in enumerate(PDP_X):                      # channels 0-11 on the -Y side: black then red; 23-12 on the +Y side: red then black
    PORTS["PDP 2.0"].update({f"{_i}-": ((_x, -1.78, .934), (0, -_c, _s)), f"{_i}+": ((_x + .2955, -1.78, .934), (0, -_c, _s)),
                             f"{23 - _i}+": ((_x, 1.78, .934), (0, _c, _s)), f"{23 - _i}-": ((_x + .2955, 1.78, .934), (0, _c, _s))})
PDP_SLOT = {**{i: (-2.78 + .5911 * i if i < 6 else .823 + .5911 * (i - 6), -.47) for i in range(12)},
            **{23 - i: (-3.165 + .5911 * i if i < 6 else .441 + .5911 * (i - 6), .47) for i in range(12)}}
SPLICE_X = [-.42, -.21, 0, .21, .42]                 # five-way lever splice: wire entries along local X, looking -Y; row 0 = +12 V (top), 1 = ground
for _sd in ("left", "right"):
    PORTS[f"Sensor splice {_sd}"] = {f"{i}{'+-'[r]}": ((x, -.28, .30 + .40 * r), (0, -1, 0)) for i, x in enumerate(SPLICE_X) for r in (0, 1)}

# PDP 2.0 channels: number -> (circuit, breaker A). Unlisted channels are spare
CHANNELS = {23: ("RL drive", 40), 22: ("RL steer", 40), 21: ("Flywheel L", 40), 20: ("Hood", 30), 19: ("Flywheel R", 40), 18: ("Roller", 40), 17: ("Kicker", 40),
            16: ("RR steer", 40), 15: ("RR drive", 40), 14: ("FR steer", 40), 13: ("FR drive", 40), 12: ("Sensors", 10),
            11: ("FL drive", 40), 10: ("FL steer", 40), 9: ("CANdle", 10), 8: ("Systemcore", 10), 7: ("Limelight front", 10), 6: ("Radio", 10), 5: ("Limelight rear", 10)}


def _ports(dev):
    if dev in PORTS:
        return PORTS[dev]
    return _X60 if "X60" in dev else _X44 if "X44" in dev else PORTS[next(k for k in ("Limelight", "CANrange", "CANcoder") if dev.startswith(k))]


def world(dev, p):
    """Device point (inches) -> robot frame."""
    q = POSE[dev] * Location(tuple(c * IN for c in p))
    return tuple(c / IN for c in q.position)


def port(dev, name):
    """((x, y, z), (dx, dy, dz)): wire entry and the direction a wire leaves it, robot frame."""
    p, d = _ports(dev)[name]
    a, b = world(dev, p), world(dev, [p[i] + d[i] for i in range(3)])
    return a, tuple(b[i] - a[i] for i in range(3))


# ---------------------------------------------------------------- helpers
def _sk(g):
    """Shapely polygon (inches) -> build123d sketch (mm)."""
    s = Polygon(*[(x * IN, y * IN) for x, y in list(g.exterior.coords)[:-1]], align=None)
    for r in g.interiors:
        s = s - Polygon(*[(x * IN, y * IN) for x, y in list(r.coords)[:-1]], align=None)
    return s


def _rnd(g, r, n=4):
    return g.buffer(-r, n).buffer(2 * r, n).buffer(-r, n)


def diamond_plate(outline, keep, holes, t, pitch=1.75, rib=0.2, border=0.38, r=0.14):
    """Plate with a grid of diamond pockets. keep: shapely areas that stay solid. holes: (x, y, r)."""
    pl = _rnd(SPoly(outline), 0.2)
    solid = unary_union([pl.exterior.buffer(border)] + list(keep) + [SPoint(x, y).buffer(q + 0.24) for x, y, q in holes])
    x0, y0, x1, y1 = pl.bounds
    cut, h = [], pitch / 2
    for i in range(-1, int((x1 - x0) / h) + 2):
        for j in range(-1, int((y1 - y0) / h) + 2):
            if (i + j) % 2:
                continue
            cx, cy, k = x0 + i * h, y0 + j * h, h - rib * 0.7071
            d = SPoly([(cx - k, cy), (cx, cy - k), (cx + k, cy), (cx, cy + k)]).difference(solid)
            for g in getattr(d, "geoms", [d]):
                g = g.buffer(-r, 3).buffer(r, 3)
                for q in getattr(g, "geoms", [g]):
                    if q.area > 0.55 and q.area > 0.88 * q.convex_hull.area:
                        cut.append(q.simplify(0.004))
    sk = _sk(pl.simplify(0.003))
    for q in cut:
        sk = sk - _sk(q)
    for x, y, q in holes:
        sk = sk - Circle(q * IN).moved(loc(x, y))
    return sk


def slot_poly(s, r=0.14):
    return sbox(s[0], s[2], s[1], s[3]).buffer(-r).buffer(r, 6)


def edge_trim(s, z0, z1, w=0.07, lip=0.09, both=True):
    """Rubber edge grommet around a slot in a plate."""
    o = slot_poly(s)
    ring = _sk(o.buffer(lip, 6)) - _sk(o.buffer(-w, 6))
    neck = _sk(o.buffer(0, 6)) - _sk(o.buffer(-w, 6))
    g = extrude(ring, 0.06 * IN).moved(loc(0, 0, z1)) + extrude(neck, (z1 - z0) * IN).moved(loc(0, 0, z0))
    return g + extrude(ring, 0.06 * IN).moved(loc(0, 0, z0 - 0.06)) if both else g


@lru_cache(None)
def blade_breaker():
    """Snap-action ATO breaker, blades toward -Z, z=0 at the panel face."""
    s = Box(0.21 * IN, 0.76 * IN, 0.80 * IN, align=(Align.CENTER, Align.CENTER, Align.MIN)).moved(loc(0, 0, 0.09))
    s = fillet(s.edges().filter_by(Axis.Z) + s.faces().sort_by(Axis.Z)[-1].edges(), 0.045 * IN)
    s = s + box(-.085, .085, -.30, .30, 0.02, 0.1)
    s = s - box(-.05, .05, -.09, .09, 0.86, 0.9)
    return s


@lru_cache(None)
def blades():
    return Compound(children=[box(-.016, .016, y - .10, y + .10, -0.30, 0.03) for y in (-.2, .2)])


def splice():
    """Two five-way lever splices (221-415 class) in a printed holder: wire side -Y, levers up. Upper body is ground."""
    out, lev = [], []
    for r in (0, 1):
        z = 0.12 + 0.40 * r
        b = box(-.59, .59, -.34, .39 - .0, z, z + .33)
        b = fillet(b.edges().filter_by(Axis.Z), 0.04 * IN)
        for x in SPLICE_X:
            b = b - Cylinder(.062 * IN, .3 * IN, rotation=(90, 0, 0)).moved(loc(x, -.34, z + .18))
            lev.append(box(x - .085, x + .085, -.10, .33, z + .33, z + .37))
        out.append(b)
    h = box(-.70, .70, -.22, .52, 0, .10) + box(-.70, -.61, -.22, .52, .1, .78) + box(.61, .70, -.22, .52, .1, .78) + box(-.70, .70, .41, .52, .1, .78)
    return Compound(children=out), Compound(children=lev), h


def limelight_mount():
    """Printed camera bracket in robot coordinates, front-left: bolts to the three 10-32 inserts on top of the module housing."""
    pads = [(P.WX - 1.5, P.WY - 1.75), (P.WX - 1.5, P.WY + 1.0), (P.WX + 1.0, P.WY - 1.75)]
    base = unary_union([LineString(pads[:2]).buffer(.36), LineString([pads[0], pads[2]]).buffer(.25), SPoint(pads[2]).buffer(.34)]).buffer(.15).buffer(-.15)
    s = extrude(_sk(base.simplify(.004)), .22 * IN).moved(loc(0, 0, 5.94))
    s = s - [cyl(.10, 1).moved(loc(x, y, 5.6)) for x, y in pads] - box(9.0, 10.2, 10.36, 10.77, 5.9, 6.11)      # tunnel for the encoder leads
    back = _ll(1)
    plate = fillet(Box(3.15 * IN, 1.89 * IN, .20 * IN, align=(Align.CENTER, Align.CENTER, Align.MAX)).edges().filter_by(Axis.Z), .16 * IN)
    plate = plate - fillet(Box(2.2 * IN, 1.0 * IN, IN).edges().filter_by(Axis.Z), .2 * IN) - [cyl(.10, 1).moved(loc(x, y, -.5)) for x in (-1.42, 1.42) for y in (-.79, .79)]
    front = Box(8 * IN, 8 * IN, 4 * IN, align=(Align.CENTER, Align.CENTER, Align.MIN)).moved(back * loc(0, 0, -.12))
    ribs = []
    for y in (10.38, 12.55):
        prof = [(9.28, 6.1), (10.02, 6.1), (11.4, 7.1), (10.6, 9.0), (10.05, 9.0), (9.28, 6.7)]
        rib = plate_xz(prof, .20, corner=.12).moved(loc(0, y, 0)) - front
        win = plate_xz([(9.62, 6.45), (9.98, 6.45), (10.35, 7.45), (10.1, 8.2)], .4).moved(loc(0, y - .1, 0))
        ribs.append(rib - win)
    return s.fuse(plate.moved(back), *ribs), pads


# ---------------------------------------------------------------- the module
def build():
    m = Model("Electrical")
    pn = lambda k: dict(pn=PN[k][0], vendor=PN[k][1], lb=PN[k][2])
    foam = dict(mat="PE foam", collide=False, pn="Neoprene foam tape", vendor="McMaster-Carr")
    BHCS, SHCS = screw("10-32", 0.5), screw("10-32", 0.5, "shcs")

    # ---- brain plate
    A, up = "Brain plate", (0, 13, 5)
    sc, iv, cd, pd = POSE["Systemcore"], POSE["CANivore"], POSE["CANdle"], POSE["PDP 2.0"]
    rail = [(x, 7.375) for x in (-5.5, -3.5, -1.5, 0.0, 2.0)] + [(x, 14.0) for x in (-3.5, -1.5, 0.5, 2.5)] + [(3.7, y) for y in (7.375, 10.5, 13.0)]
    pdp_h = [world("PDP 2.0", (x, y, 0))[:2] for x in (-4.36, 4.39) for y in (-1.81, 1.81)]
    sc_h = [world("Systemcore", (x, y, 0))[:2] for x in (-2.52, 2.52) for y in (-1.26, 1.26)]
    iv_h = [world("CANivore", (-.45, -.8, 0))[:2], world("CANivore", (.45, .8, 0))[:2]]
    cd_h = [world("CANdle", (x, 0, 0))[:2] for x in (-1.25, 1.25)]
    rs_h = [(RSL_C[0] + .60 * cos(radians(a)), RSL_C[1] + .60 * sin(radians(a))) for a in (0, 90, 180, 270)]
    holes = [(x, y, .10) for x, y in rail + pdp_h] + [(x, y, .09) for x, y in sc_h + iv_h + cd_h + rs_h] + [(x, y, .09) for x, y in POSTS] + [(*world("Pigeon 2", (d, d, 0))[:2], .075) for d in (-.57, .57)]
    keep = [slot_poly(s).buffer(.28) for s in (SLOT_IN, SLOT_OUT)] + [sbox(-6.2, 6.8, 4.3, 7.95), sbox(-3.8, 13.42, 3.8, 14.3), sbox(3.15, 6.8, 4.3, 13.5), sbox(2.0, 7.6, 4.3, 9.6)]
    sk = diamond_plate(PLATE, keep, holes, .125)
    for s in (SLOT_IN, SLOT_OUT):
        sk = sk - _sk(slot_poly(s))
    m.add("Brain plate", extrude(sk, .125 * IN), loc(0, 0, PLATE_Z[0]), A, explode=up, fits=("rail", "gusset", "rivet"),
          note="1/8 in 6061. Carries power distribution underneath and the controls on top, and ties the spine, side and cross rails together.")
    m.add("Brain plate screws", many(BHCS, [loc(x, y, PLATE_Z[1]) for x, y in rail]), None, "Hardware", mat="Steel, black oxide", pn="10-32 x 1/2 BHCS", vendor="McMaster-Carr",
          lb=.004 * len(rail), qty=len(rail), explode=(0, 13, 7), collide=False)
    for s, nm in ((SLOT_IN, "inboard"), (SLOT_OUT, "outboard")):
        m.add(f"Edge grommet {nm}", edge_trim(s, *PLATE_Z, both=nm == "inboard"), None, A, mat="Black plastic", pn="Edge grommet, 1/8 in panel", vendor="McMaster-Carr", lb=.01, explode=up, fits=("Brain plate",))

    tip = .20
    ln = PLATE_Z[0] - COVER_TOP - .03 - tip
    post = [Body(standoff(ln, .25, .12).moved(loc(0, 0, tip)), None, "6061, black anodize"), Body(cyl(.14, tip), None, "Black plastic")]
    m.add("Rubber-tipped post", post, [loc(x, y, COVER_TOP + .03) for x, y in POSTS], "Power distribution", mat="6061, black anodize", pn="8-32 standoff, 1/4 hex, 1.8 long, rubber tip", vendor="McMaster-Carr", lb=.012, explode=(0, 13, -2),
          note="Hangs from the brain plate and ends 0.03 above the under cover, so the sheet cannot flex into the breakers. Not attached to the cover.", fits=("Brain plate",))
    m.add("Post screws", many(screw("8-32", .5), [loc(x, y, PLATE_Z[1]) for x, y in POSTS]), None, "Hardware", mat="Steel, black oxide", pn="8-32 x 1/2 BHCS", vendor="McMaster-Carr", lb=.006, qty=2, explode=(0, 13, 7), collide=False)

    # ---- power distribution, upside down
    B, dn = "Power distribution", (0, 13, -4)
    m.add("PDP 2.0", Cots("pdp2"), pd, B, **pn("pdp2"), explode=dn, note="Inverted under the brain plate. Channels 23-12 face the spine, 0-11 the side rail.", fits=("breaker", "Brain plate"))
    amps = {}
    for ch, (_, a) in CHANNELS.items():
        amps.setdefault(a, []).append(pd * loc(*PDP_SLOT[ch], .80))
    for a, col, no in ((40, (.95, .38, .04), "am-4947"), (30, (.10, .42, .14), "am-0290"), (10, (.62, .03, .04), "am-2097")):
        m.add(f"PDP breakers {a} A", [Body(many(blade_breaker(), amps[a]), col, "Colored plastic"), Body(many(blades(), amps[a]), None, "Steel, zinc")], None, B, mat="Colored plastic", pn=no, vendor="AndyMark",
              lb=.012 * len(amps[a]), qty=len(amps[a]), explode=(0, 13, -7), fits=("PDP 2.0",), note="Snap action, self resetting.")
    m.add("PDP screws", many(BHCS, [loc(x, y, PLATE_Z[0] - .25, rx=180) for x, y in pdp_h]), None, "Hardware", mat="Steel, black oxide", pn="10-32 x 1/2 BHCS", vendor="McMaster-Carr", lb=.016, qty=4, explode=(0, 13, -6), collide=False)
    m.add("PDP nuts", many(nylock("10-32"), [loc(x, y, PLATE_Z[1]) for x, y in pdp_h]), None, "Hardware", mat="Steel, zinc", pn="10-32 nylock", vendor="McMaster-Carr", lb=.016, qty=4, explode=(0, 13, 7), collide=False)

    # ---- on top of the brain plate
    T = "Controls"
    m.add("Systemcore", Cots("systemcore"), sc, T, **pn("systemcore"), explode=(0, 13, 12), note="2027 robot controller. Every port faces up.")
    iso = cyl(.21, .25, .09)
    m.add("Systemcore isolator", iso, [loc(x, y, PLATE_Z[1]) for x, y in sc_h], T, mat="Black plastic", pn="Rubber grommet mount", vendor="McMaster-Carr", lb=.004, explode=(0, 13, 8), note="Rubber: keeps shooter vibration out of the onboard IMU.")
    m.add("Systemcore screws", many(screw("8-32", 1.5, "shcs"), [loc(x, y, PLATE_Z[1] + .25 + .913) for x, y in sc_h]), None, "Hardware", mat="Steel, black oxide", pn="8-32 x 1-1/2 SHCS", vendor="McMaster-Carr", lb=.028, qty=4, explode=(0, 13, 14), collide=False)
    m.add("CANivore", Cots("canivore"), iv, T, **pn("canivore"), explode=(0, 13, 10), note="CAN FD bus for the drivetrain, on USB from Systemcore.")
    m.add("CANivore pad", box(-.74, .74, -1.02, 1.02, 0, .06), loc(-2.0, 9.4, PLATE_Z[1], rz=-90), T, **foam, explode=(0, 13, 7))
    m.add("CANivore screws", many(screw("6-32", .75), [loc(x, y, PLATE_Z[1] + .06 + .59) for x, y in iv_h]), None, "Hardware", mat="Steel, black oxide", pn="6-32 x 3/4 BHCS", vendor="McMaster-Carr", lb=.006, qty=2, explode=(0, 13, 12), collide=False)
    m.add("CANdle", Cots("candle"), cd, T, **pn("candle"), explode=(0, 13, 11), note="Status lights: ready to shoot, Seed held, hooks armed.")
    m.add("CANdle spacer", cyl(.17, .32, .09), [loc(x, y, PLATE_Z[1]) for x, y in cd_h], T, mat="Black plastic", pn="Nylon spacer", vendor="McMaster-Carr", lb=.002, explode=(0, 13, 8))
    m.add("CANdle screws", many(screw("8-32", .75), [loc(x, y, PLATE_Z[1] + .32 + .125) for x, y in cd_h]), None, "Hardware", mat="Steel, black oxide", pn="8-32 x 3/4 BHCS", vendor="McMaster-Carr", lb=.006, qty=2, explode=(0, 13, 13), collide=False)
    tower = Cone(.80 * IN, .70 * IN, 2.25 * IN, align=(Align.CENTER, Align.CENTER, Align.MIN)) + cyl(.84, .16).moved(loc(0, 0, 2.09)) - cyl(.47, 3).moved(loc(0, 0, -.1)) - cyl(.58, 1.93).moved(loc(0, 0, .14))
    tower = tower - [fillet(box(-1.2, 1.2, -.27, .27, .14, 1.55).edges().filter_by(Axis.X), .12 * IN).moved(loc(0, 0, 0, rz=a)) for a in (0, 90)]
    tower = tower - [cyl(.09, 1).moved(loc(x - RSL_C[0], y - RSL_C[1], -.2)) for x, y in rs_h]
    m.add("RSL tower", tower, loc(*RSL_C, PLATE_Z[1]), T, mat="Printed nylon-CF", explode=(0, 13, 9), fits=("RSL",), note="Lifts the signal light above the bumper so it is seen from every side.")
    m.add("RSL", Cots("rsl"), POSE["RSL"], T, **pn("rsl"), explode=(0, 13, 13), fits=("RSL tower",), note="Robot signal light.")
    m.add("RSL tower screws", many(screw("8-32", .5), [loc(x, y, PLATE_Z[1] + .14) for x, y in rs_h]), None, "Hardware", mat="Steel, black oxide", pn="8-32 x 1/2 BHCS", vendor="McMaster-Carr", lb=.012, qty=4, explode=(0, 13, 11), collide=False)
    b, lv, hd = splice()
    for sd, ex, nt in (("left", (0, 13, 9), "Feeds the FL and RL CANcoders, the Pigeon 2 and the right-hand splice from one 10 A breaker."), ("right", (0, -12, 6), "Feeds the FR and RR CANcoders and both CANranges.")):
        m.add(f"Sensor splice {sd}", [Body(b, (.62, .64, .66), "Colored plastic"), Body(lv, (.95, .38, .04), "Colored plastic"), Body(hd, None, "Printed nylon-CF")], POSE[f"Sensor splice {sd}"], T if sd == "left" else "Right bay",
              mat="Colored plastic", pn="221-415", vendor="WAGO", lb=.03, explode=ex, note=nt + " Held with VHB tape.", fits=("rail", "gusset"))

    # ---- radio on the left mouth plate, lights outward
    R, ro = "Radio", (0, 18, 6)
    rl = [(x, z) for x, z in RADIO_LANDS]
    sh = extrude(Rectangle(4.0 * IN, 2.3 * IN), .125 * IN)
    sh = fillet(sh.edges().filter_by(Axis.Z), .25 * IN)
    for x, z in rl:
        sh = sh - cyl(.10, 1).moved(loc(x - 6.35, 7.28 - z, -.3))
    for dx in (-1.52, 1.52):
        for s in (-1, 1):
            sh = sh - fillet(Box(.55 * IN, .10 * IN, IN).edges().filter_by(Axis.Z), .045 * IN).moved(loc(dx, s * 1.08))
    m.add("Radio plate", sh, on_y(6.35, 9.95, 7.28), R, explode=(0, 16, 6), fits=("Radio standoff",), note="Also the heat sink the vendor asks for.")
    m.add("Radio standoff", standoff(.5), [on_y(x, 9.45, z) for x, z in rl], "Hardware", mat="6061, black anodize", pn=PN["standoff"][0], vendor=PN["standoff"][1], lb=.006, explode=(0, 15, 6), fits=("mouth plate", "Mouth plate"))
    m.add("Radio standoff screws", many(screw("10-32", .5, "fhcs"), [on_y(x, 9.2, z, -1) for x, z in rl] + [on_y(x, 10.075, z, 1) for x, z in rl]), None, "Hardware", mat="Steel, black oxide", pn="10-32 x 1/2 FHCS", vendor="McMaster-Carr", lb=.03, qty=8, explode=(0, 17, 6), collide=False)
    m.add("Radio VH-109", Cots("radio_vh109"), POSE["Radio VH-109"], R, **pn("radio"), explode=ro, note="Status lights face out over the bumper.", fits=("Radio strap", "Radio plate"))
    strap = extrude(fillet((Rectangle(2.36 * IN, 1.42 * IN)).vertices(), .1 * IN) - fillet(Rectangle(2.27 * IN, 1.33 * IN).vertices(), .06 * IN), .5 * IN)
    m.add("Radio strap", strap, [_frame(6.35 + dx - .25, 10.61, 7.36, (0, 0, 1), (1, 0, 0)) for dx in (-1.52, 1.52)], R, mat="Black plastic", pn="Hook and loop strap, 1/2 in", vendor="McMaster-Carr", lb=.01, explode=(0, 20, 6), fits=("Radio",))

    # ---- Pigeon where the spine, the cross rail and the brain plate are bolted together: stiff, and clear of the under cover
    m.add("Pigeon 2", Cots("pigeon2"), POSE["Pigeon 2"], "IMU", **pn("pigeon2"), explode=(0, 13, 9), note="Screwed hard to the left outer cross rail through the brain plate, at the joint with the spine rail. Not on the belly pan any more, so no cable crosses the under cover.", fits=("Brain plate",))
    m.add("Pigeon 2 screws", many(screw("6-32", .75), [world_loc("Pigeon 2", (d, d, .37)) for d in (-.57, .57)]), None, "Hardware", mat="Steel, black oxide", pn="6-32 x 3/4 BHCS", vendor="McMaster-Carr", lb=.006, qty=2, explode=(0, 13, 11), collide=False)

    # ---- battery, tray, strap
    Q = "Battery"
    x0, x1, y0, y1 = BAT[0] - 3.55, BAT[0] + 3.55, BAT[1] - 1.5, BAT[1] + 1.5
    m.add("Battery ES17-12", Cots("battery_es17_12"), POSE["Battery ES17-12"], Q, **pn("battery"), explode=(0, -14, 3), note="12 V 18 Ah. Stands on its narrow side, lifts straight up.")
    tray = box(x0 - .16, x1 + .16, y0 - .09, y1 + .20, 1.76, 3.25) - box(x0 - .03, x1 + .03, y0 - .02, y1 + .08, 1.70, 3.4)
    tray = tray - [fillet(box(cx - w / 2, cx + w / 2, -20, 0, 2.15, 4.0).edges().filter_by(Axis.Y), .2 * IN) for cx, w in ((BAT[0] - 2.05, 1.5), (BAT[0], 1.45), (BAT[0] + 2.05, 1.5))]
    tray = tray - fillet(box(-20, 20, y0 + .55, y1 - .45, 2.15, 4.0).edges().filter_by(Axis.X), .2 * IN)
    tray = tray - box(x0 - 1, x0 + .2, y0 - 1, y0 + 2.4, 1.7, 2.45)         # rear corner open for the RR drive motor leads
    lugs = [(x, y1 + .42) for x in (-5.4, .55)]
    tray = tray + [box(x - .33, x + .33, y1 + .15, y1 + .75, 1.76, 2.10) for x, _ in lugs] - [cyl(.085, 1).moved(loc(x, y, 1.6)) for x, y in lugs]
    m.add("Battery tray", tray, None, Q, mat="Printed nylon-CF", explode=(0, -14, -3), fits=("Side rail", "Belly pan"), note="Printed, screwed to the belly pan from below into threaded inserts.")
    m.add("Battery tray screws", many(screw("10-32", .5, "fhcs"), [loc(x, y, P.PAN_Z0, rx=180) for x, y in lugs]), None, "Hardware", mat="Steel, black oxide", pn="10-32 x 1/2 FHCS", vendor="McMaster-Carr", lb=.008, qty=2, explode=(0, -14, 0), collide=False)
    m.add("Battery floor pad", box(x0, x1, y0, y1, 1.755, 1.875), None, Q, **foam, explode=(0, -14, -1), note="Shock pad under the battery.")
    m.add("Battery side pads", Compound(children=[box(x0 + .1, x1 - .1, y1, y1 + .07, 1.9, 3.15), box(x1, x1 + .03, y0 + .1, y1 - .1, 1.9, 3.15)]), None, Q, **foam, explode=(0, -14, -1))
    top, sx = BAT[2] + 6.58, BAT[0]
    loop = [(y0 - .055, 1.80), (y0 - .055, top - .1), (y0 + .06, top + .055), (y1 - .06, top + .055), (y1 + .105, top - .1), (y1 + .105, 1.80)]
    st = LineString(loop).buffer(.032, cap_style=2, join_style=1)
    strap = extrude(_sk(st.simplify(.002)), 1.0 * IN)
    m.add("Battery strap", strap, _frame(sx - .5, 0, 0, (0, 1, 0), (1, 0, 0)), Q, mat="Black plastic", pn="1 in cam-buckle strap", vendor="Strapworks", lb=.09, explode=(0, -14, 8), fits=("Battery tray", "Side rail", "Battery ES17-12", "Belly pan"))
    bk = fillet(Box(1.3 * IN, .22 * IN, 1.35 * IN).edges().filter_by(Axis.Y), .12 * IN) - box(-.42, .42, -1, 1, .32, .42) + fillet(Box(1.1 * IN, .16 * IN, .75 * IN).edges().filter_by(Axis.Y), .1 * IN).moved(loc(0, .13, -.12, rx=-10))
    m.add("Cam buckle", bk, loc(sx, y1 + .24, 6.6), Q, mat="Steel, zinc", pn="1 in cam buckle", vendor="Strapworks", lb=.07, explode=(0, -11, 8), fits=("Battery strap",))

    # ---- main breaker and battery connector, ahead of the battery and reachable over the bumper
    S = "Right bay"
    bh = [world("Main breaker 120 A", (x, y, 0))[:2] for x, y in ((-1.12, -.52), (1.12, .52))]
    bp = SPoly([(2.12, -14.15), (3.72, -14.15), (3.72, -13.4), (4.4, -13.4), (4.4, -9.72), (3.3, -9.72), (3.3, -10.42), (2.12, -10.42)])
    anch = [(2.5, -14.0), (3.5, -14.0), (3.7, -10.0)]
    sb_h = [(2.33, -12.05), (2.33, -13.75)]
    bs = _sk(bp.buffer(-.2).buffer(.2, 5).simplify(.003))
    for x, y, q in [(x, y, .10) for x, y in anch + bh + sb_h]:
        bs = bs - Circle(q * IN).moved(loc(x, y))
    bs = bs - _sk(sbox(2.72, -12.75, 3.4, -11.2).buffer(-.14).buffer(.14, 4))
    m.add("Breaker plate", extrude(bs, .125 * IN), loc(0, 0, 3.875), S, explode=(0, -12, 3), fits=("rail", "gusset", "rivet"), note="1/8 in 6061 on the outer cross rail and side rail.")
    m.add("Breaker plate spacers", many(cyl(.25, .125, .10), [loc(x, y, 3.75) for x, y in anch]), None, "Hardware", mat="6061, bare", pn="1/8 in spacer", vendor="McMaster-Carr", lb=.006, qty=3, explode=(0, -12, 1), collide=False)
    m.add("Breaker plate screws", many(screw("10-32", .75), [loc(x, y, 4.0) for x, y in anch]), None, "Hardware", mat="Steel, black oxide", pn="10-32 x 3/4 BHCS", vendor="McMaster-Carr", lb=.015, qty=3, explode=(0, -12, 5), collide=False)
    m.add("Main breaker 120 A", Cots("main_breaker_120a"), POSE["Main breaker 120 A"], S, **pn("breaker120"), explode=(0, -12, 8), note="Main power switch. Button up, reached over the right bumper.")
    m.add("Main breaker screws", many(screw("10-32", .75, "shcs"), [loc(x, y, 4.40) for x, y in bh]), None, "Hardware", mat="Steel, black oxide", pn="10-32 x 3/4 SHCS", vendor="McMaster-Carr", lb=.012, qty=2, explode=(0, -12, 10), collide=False)
    nut = extrude(hexagon(.40), .16 * IN) - cyl(.12, 1).moved(loc(0, 0, -.2))
    m.add("Terminal nuts", many(nut, [loc(*world("Main breaker 120 A", (x, y, .53))) for x, y in ((-1.12, .52), (1.12, -.52))]), None, "Hardware", mat="Steel, zinc", pn="M6 flange nut", vendor="McMaster-Carr", lb=.012, qty=2, explode=(0, -12, 10), collide=False)
    zc = SB_Z[0]
    mt = box(2.07, 2.27, -13.72, -12.06, 4.0, zc + .55) + box(2.07, 2.53, -13.98, -13.52, 4.0, 4.16) + box(2.07, 2.53, -12.26, -11.8, 4.0, 4.16)
    mt = mt - fillet(box(1.9, 2.4, -13.52, -12.26, 3.9, zc - 1.02).edges().filter_by(Axis.X), .14 * IN)
    sbolt = [(zc - .75), zc]
    mt = mt - [Cylinder(.075 * IN, IN, rotation=(0, 90, 0)).moved(loc(2.1, SB_Y, z)) for z in sbolt] - [cyl(.10, 1).moved(loc(x, y, 3.8)) for x, y in sb_h]
    m.add("SB connector mount", mt, None, S, mat="Printed nylon-CF", explode=(0, -12, 6), fits=("SB connector", "Breaker plate"), note="Holds the robot half at a height where the battery half can be pulled straight up.")
    m.add("SB mount screws", many(screw("10-32", .5), [loc(x, y, 4.16) for x, y in sb_h]) , None, "Hardware", mat="Steel, black oxide", pn="10-32 x 1/2 BHCS", vendor="McMaster-Carr", lb=.008, qty=2, explode=(0, -12, 8), collide=False)
    m.add("SB clamp screws", many(screw("6-32", 1.0), [on_x(SB_X - .316, SB_Y, z, -1) for z in sbolt]), None, "Hardware", mat="Steel, zinc", pn="6-32 x 1 BHCS", vendor="McMaster-Carr", lb=.008, qty=2, explode=(0, -13, 8), collide=False)
    for sd, ex in (("robot", (0, -12, 9)), ("battery", (0, -13, 13))):
        m.add(f"SB connector, {sd} side", Cots("sb50"), POSE[f"SB connector, {sd} side"], S if sd == "robot" else Q, pn=PN["sb"][0], vendor=PN["sb"][1], lb=PN["sb"][2] / 2, explode=ex, fits=("SB connector",), note="Quick disconnect between the battery and the robot.")

    # ---- Seed sensors, outside the right box plate
    for nm, (x, z) in zip(("rear", "front"), P.SENSE):
        m.add(f"CANrange {nm}", Cots("canrange"), POSE[f"CANrange {nm}"], "Seed sensors", **pn("canrange"), explode=(0, -13, 20), fits=("box plate", "Box plate"), note=f"Sees the {'first' if nm == 'rear' else 'second'} held Seed through a window in the box plate.")
        m.add(f"CANrange {nm} screws", many(screw("10-32", 1.0, "shcs"), [on_y(x + d, -P.BOX_Y1 - .67, z, -1) for d in (-.5, .5)]), None, "Hardware", mat="Steel, black oxide", pn="10-32 x 1 SHCS", vendor="McMaster-Carr", lb=.012, qty=2, explode=(0, -15, 20), collide=False)
        m.add(f"CANrange {nm} nuts", many(extrude(hexagon(.375), .125 * IN) - cyl(.095, 1).moved(loc(0, 0, -.2)), [on_y(x + d, -P.BOX_Y0, z, 1) for d in (-.5, .5)]), None, "Hardware", mat="Steel, zinc", pn="10-32 thin nut", vendor="McMaster-Carr", lb=.004, qty=2, explode=(0, -8, 20), collide=False)

    # ---- cameras on the front-left and rear-right modules
    mount, pads = limelight_mount()
    for nm, at, s in (("front", Location(), 1), ("rear", Location((0, 0, 0), (0, 0, 180)), -1)):
        ex = lambda z, k=0: (s * (11 + k), s * (11 + k), z)
        m.add(f"Limelight {nm} mount", mount, at, "Cameras", mat="Printed nylon-CF", explode=ex(8), fits=("MK5n module", "Encoder cap"), note="Bolts to the three threaded inserts on the module housing. 20 degrees up, 15 out.")
        m.add(f"Limelight {nm}", Cots("limelight4"), POSE[f"Limelight {nm}"], "Cameras", **pn("limelight4"), explode=ex(11, 2), fits=(f"Limelight {nm} mount",), note="AprilTag camera with its own processor.")
        m.add(f"Limelight {nm} mount screws", many(BHCS, [at * loc(x, y, 6.16) for x, y in pads]), None, "Hardware", mat="Steel, black oxide", pn="10-32 x 1/2 BHCS", vendor="McMaster-Carr", lb=.012, qty=3, explode=ex(10), collide=False)
        m.add(f"Limelight {nm} screws", many(screw("8-32", 1.5), [POSE[f"Limelight {nm}"] * loc(x, y, 1.024) for x in (-1.42, 1.42) for y in (-.79, .79)]), None, "Hardware", mat="Steel, black oxide", pn="M4 x 35 BHCS", vendor="McMaster-Carr", lb=.024, qty=4, explode=ex(13, 4), collide=False)
    return m.parts


def world_loc(dev, p):
    return POSE[dev] * loc(*p)
