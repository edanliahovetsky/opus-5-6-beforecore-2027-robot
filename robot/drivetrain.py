"""Four SDS MK5n swerve modules: vendor housing, plates and fork, our own molded spike wheel, Krakens and CANcoders.

FL is the "A" module, FR its mirror "B", RR is A turned 180, RL is B turned 180. Everything is laid out in the module frame
(origin = steer axis, frame corner toward +X and toward +Y for A, -Y for B) and then placed at the four corners.
Vendor pieces this file needs but the library does not have (housing without its cap, fork without the vendor wheel) are cut from the
library meshes on first use and kept in cots_cad under new names.
"""
import json
import os
from functools import lru_cache
from math import cos, sin, pi, radians, hypot
from pathlib import Path

from .cots import PN, X44, X60
from .lib import *
from . import params as P

COTS = Path(__file__).resolve().parent.parent / "cots_cad"
SWING_R = hypot(P.WHEEL_R, P.WHEEL_W / 2)        # 2.295: the wheel sweeps this circle about the steer axis
COPE_R = 2.42                                    # rails, corner blocks and skids stay outside this circle
RAIL_END = 4.25                                  # rails stop this far from each frame corner: the MK5n top plate is thicker from there on
CORNERS = {"fl": (1, 1, "a", "body_trim"), "fr": (1, -1, "b", "body_trim"), "rl": (-1, 1, "b", "body"), "rr": (-1, -1, "a", "body")}
# motor roll about its own axis, module frame of the A hand. Both land on the 30 degree bolt pattern of the MK5n and point the wire
# exit into the robot. The rear X60 is turned one step further from the electronics cover than the front one.
ROLL_X60, ROLL_X44 = {1: 290.0, -1: 320.0}, 263.0


def _roll(a, h):
    """Roll for either hand. The wire exit is on the motor's own -Y side, so its mirror image is 180 - a, not -a."""
    return a if h > 0 else 180 - a


def place(k):
    """Module frame -> robot frame for corner 'fl', 'fr', 'rl', 'rr'."""
    sx, sy, _, _ = CORNERS[k]
    return loc(sx * P.WX, sy * P.WY, 0, rz=0 if sx > 0 else 180)


# ---------------------------------------------------------------- vendor meshes, cut to what we need
def _derive(hand, kind):
    """Key of a derived vendor mesh, made on first use: 'body' / 'body_trim' = housing and plates without the cap over the encoder,
    'fork' = the steered parts without the vendor wheel. The B hand is the A hand mirrored in y: the library's own B split (cots_prep.py)
    went by body number and left the mounting leg untrimmed, the vendor tire on the fork and the fork screws in the fixed part."""
    key = f"mk5n_{hand}_{kind}"
    src = "mk5n_a_" + {"body": "static", "body_trim": "static_trim", "fork": "steer"}[kind]
    out, meta_in = COTS / f"{key}.npz", json.loads((COTS / f"{src}.json").read_text(encoding="utf8"))
    if out.exists() and (COTS / f"{key}.json").exists() and out.stat().st_mtime >= (COTS / f"{src}.npz").stat().st_mtime:
        return key
    import numpy as np
    z, arr, bodies = np.load(COTS / f"{src}.npz"), {}, []
    for i, b in enumerate(meta_in["bodies"]):
        rgb = tuple(b["rgb"])
        if rgb == (1.0, 1.0, 1.0) or (kind == "fork" and rgb == (.5, .5, .5)):      # encoder cap; in the fork: the vendor rim
            continue
        n, v, t = f"body{len(bodies):02d}", z[f"body{i:02d}_verts"], z[f"body{i:02d}_tris"]
        if kind == "body_trim":                          # the closing face of the trimmed leg spans a notch: pull it up to the plate
            cut = v[t].reshape(-1, 9)[:, 1::3].max(1) < -2.37
            v = np.concatenate([v, v[t[cut]].reshape(-1, 3)])
            new = np.arange(len(v) - 3 * cut.sum(), len(v))
            v[new, 2] = np.where((v[new, 2] > 3.6) & (v[new, 2] < 3.75), 3.75, v[new, 2])
            t = np.array(t)
            t[cut] = new.reshape(-1, 3)
        if hand == "b":
            v, t = v * np.array([1, -1, 1], "f4"), t[:, ::-1]
        arr[f"{n}_verts"], arr[f"{n}_tris"] = v, t
        bodies.append(dict(b, name=n, rgb=[.055, .055, .06] if rgb == (.5, .5, .5) else b["rgb"]))     # the real housing is black
    tmp = COTS / f"{key}.{os.getpid()}.npz"
    np.savez_compressed(tmp, **arr)
    (COTS / f"{key}.json").write_text(json.dumps(dict(part=f"MK5n {hand.upper()} {kind}", bodies=bodies)), encoding="utf8")
    os.replace(tmp, out)
    return key


# ---------------------------------------------------------------- wheel (axis +Z, centered on z = 0, +Z is the bevel gear side)
@lru_cache(None)
def wheel_tread(rows=54, cols=10):
    """Molded spike tread: square blocks standing on a ring. A block is centered at -90 degrees, so the tire meets the carpet."""
    r0, r1, w = 1.885, P.WHEEL_R, P.WHEEL_W
    pts, step = [], 2 * pi / rows
    for i in range(rows):
        a = -pi / 2 + i * step
        for f, r in ((-.36, r0), (-.27, r1), (.27, r1), (.36, r0)):
            pts.append((r * cos(a + f * step) * IN, r * sin(a + f * step) * IN))
    s = extrude(Polygon(*pts, align=None) - Circle(1.80 * IN), w * IN).moved(loc(0, 0, -w / 2))
    p = w / cols
    ring = cyl(2.2, 0.075, r0 - 0.03)             # a little deeper than the tooth roots: no coincident faces
    return s - [ring.moved(loc(0, 0, -w / 2 + k * p - .0375)) for k in range(1, cols)]


@lru_cache(None)
def wheel_hub():
    """Dished hub: the fork and bevel gear run inside the +Z side, the fork leg and axle nut on the -Z side."""
    prof = [(0.20, -.895), (0.72, -.895), (0.72, -.42), (0.95, -.36), (1.42, -.36), (1.56, -.55), (1.64, -1.125), (1.80, -1.125),
            (1.80, 1.125), (1.66, 1.125), (1.58, .10), (1.42, -.10), (0.66, -.10), (0.66, .50), (0.20, .50)]
    face = make_face(Polyline(*[Vector(r * IN, 0, z * IN) for r, z in prof], close=True))
    s = revolve(face, Axis.Z)
    cut = []
    for i in range(6):                                   # six windows between spokes
        a = 60 * i + 30
        w = [(0.86, -17), (1.44, -21), (1.44, 21), (0.86, 17)]
        sk = Polygon(*[(r * cos(radians(a + t)) * IN, r * sin(radians(a + t)) * IN) for r, t in w], align=None)
        cut.append(extrude(fillet(sk.vertices(), 0.11 * IN), 1.0 * IN).moved(loc(0, 0, -.8)))
    for x, y in [(0.52 * cos(radians(120 * i)), 0.52 * sin(radians(120 * i))) for i in range(3)]:
        cut.append(cyl(0.085, 2.0).moved(loc(x, y, -1)))  # bevel gear screws
    return s - cut


@lru_cache(None)
def cap():
    """Smoked cover over the CANcoder, in place of the vendor's opaque mesh. Flat below: the CAN wires leave under it."""
    s = cyl(1.074, 0.095)
    s = fillet(s.faces().sort_by(Axis.Z)[-1].edges(), 0.05 * IN)
    return (s - [cyl(0.125, 0.2).moved(loc(x, 0, -.05)) for x in (-.844, .844)]).moved(loc(0, 0, 5.94))


@lru_cache(None)
def encoder_seat():
    """Dark shelf under the CANcoder with the magnet bore."""
    return (cyl(1.03, 0.08, 0.16) - [cyl(0.055, 0.2).moved(loc(x, y, -.05)) for x, y in ((.25, .15), (-.25, -.15))]).moved(loc(0, 0, 5.10))


@lru_cache(None)
def corner_block(h=1):
    """Printed block that fills the open corner between the plates, around the vendor spacer: backs the bumper, clears the wheel."""
    c, a = 2.625, 0.90
    sk = Polygon(*[(x * IN, y * IN) for x, y in ((a, a), (c, a), (c, c), (a, c))], align=None) - Circle(COPE_R * IN)
    s = extrude(sk, 1.99 * IN).moved(loc(0, 0, 1.755))
    corner = [e for e in s.edges().filter_by(Axis.Z) if hypot(e.center().X, e.center().Y) > 3.6 * IN]
    s = fillet(corner, 0.24 * IN) - cyl(0.196, 3).moved(loc(2.125, 2.125, 1))
    s = s - cyl(0.17, 1).moved(loc(1.6875, 1.6875, 3.60))                       # housing screw boss under the top plate
    m0, m1, z0, z1, d = 1.02, 2.42, 1.87, 3.63, 0.20    # deep truss pockets on both outer faces
    cut = []
    for t in ([(m0, z0), (m1, z0), (m1, z1)], [(m0, z0), (m1, z1), (m0, z1)]):
        p = extrude(tri_pocket(*t, rib=0.16, rad=0.10), (d + .01) * IN).moved(Location((0, 0, 0), (-90, 0, 0)))   # x-z pocket, y 0 .. d
        p = p.moved(loc(0, c - d, 0))
        cut += [p, p.mirror(Plane(origin=(0, 0, 0), z_dir=(1, -1, 0)))]     # the other face is the mirror image about the diagonal
    s = s - cut
    return s if h > 0 else s.mirror(Plane.XZ)


def build():
    m = Model("Drivetrain")
    hub, tread = wheel_hub(), wheel_tread()
    for k, (sx, sy, hand, body) in CORNERS.items():
        at, K, h = place(k), k.upper(), 1 if hand == "a" else -1
        asm = f"Module {K}"

        def ex(z, more=0.0):
            return (sx * (11 + more), sy * (11 + more), z)
        x60, x44 = P.MOD_X60, P.MOD_X44
        m.add(f"MK5n module {K}", Cots(_derive(hand, body), step=f"mk5n_{hand}_{body}"), at, asm, pn=PN["mk5n"][0], vendor=PN["mk5n"][1], lb=2.53, explode=ex(0),
              fits=("Side rail", "Rear rail", "Front corner rail", "CANcoder", "Kraken", "Encoder", "Steer fork", "Tube plug"),
              note=f"{'A' if h > 0 else 'B'} hand, R1 {P.DRIVE_RATIO}:1 drive, {P.STEER_RATIO}:1 steer." + (" Mounting leg trimmed to 5.00 in to keep the mouth 19 in wide." if "trim" in body else ""))
        m.add(f"Steer fork {K}", Cots(_derive(hand, "fork"), step=f"mk5n_{hand}_fork"), at, asm, pn=PN["mk5n"][0], vendor=PN["mk5n"][1], lb=0.80, group=f"steer_{k}", explode=ex(-2.5),
              fits=("Wheel", "MK5n module"), note="Turns with the wheel on a thin-section bearing.")
        # wheel axis along robot Y; the bevel gear side of the wheel is the +Y side of the A module frame
        m.add(f"Wheel {K}", [Body(tread, None, "Wheel tread"), Body(hub, None, "6061, black anodize")], at * loc(0, 0, P.WHEEL_R, rx=-90 * h), asm, group=f"wheel_{k}",
              mat="Wheel tread", pn="MK5n spike wheel", vendor="Swerve Drive Specialties", lb=0.55, explode=ex(-5), fits=("Steer fork",), note="4.0 x 2.25 in molded spike tread.")
        m.add(f"Drive Kraken X60 {K}", X60(), at * loc(x60[0], h * x60[1], P.MOD_MOTOR_Z, rz=_roll(ROLL_X60[sx], h)), asm, pn=PN["x60"][0], vendor=PN["x60"][1], lb=PN["x60"][2], explode=ex(-4.5),
              fits=("MK5n module",), note=f"Drives the wheel through {P.DRIVE_RATIO}:1, 14.4 ft/s free with FOC.")
        m.add(f"Steer Kraken X44 {K}", X44(), at * loc(x44[0], h * x44[1], P.MOD_MOTOR_Z, rz=_roll(ROLL_X44, h)), asm, pn=PN["x44"][0], vendor=PN["x44"][1], lb=PN["x44"][2], explode=ex(-4.5),
              fits=("MK5n module",), note=f"Turns the fork through {P.STEER_RATIO}:1.")
        m.add(f"Encoder shelf {K}", encoder_seat(), at, asm, mat="Black plastic", pn=PN["mk5n"][0], vendor=PN["mk5n"][1], lb=0.0, explode=ex(0), fits=("MK5n module", "CANcoder"))
        m.add(f"CANcoder {K}", Cots("cancoder"), at * loc(0, 0, 5.18, rz=0 if h > 0 else 180), asm, pn=PN["cancoder"][0], vendor=PN["cancoder"][1], lb=PN["cancoder"][2], explode=ex(2.5),
              fits=("MK5n module", "Encoder"), note="Reads the magnet on the steer axis: absolute wheel angle at power-up. Wires leave through the groove in the housing.")
        m.add(f"Encoder cap {K}", cap(), at, asm, mat="Polycarbonate, smoked", pn=PN["mk5n"][0], vendor=PN["mk5n"][1], lb=0.02, explode=ex(4), fits=("MK5n module",))
        m.add(f"Corner block {K}", corner_block(h), at, asm, mat="Printed nylon-CF", explode=ex(0, 3), fits=("MK5n module",),
              note="Fills the open corner between the module plates, so the bumper backing bears on the frame right up to the corner.")
    return m.parts
