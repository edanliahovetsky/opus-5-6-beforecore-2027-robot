"""Moving groups. Every part is modeled in world coordinates with all joints at zero; a joint then turns its group about
`origin`/`axis` (right-hand rule, degrees) or slides it (inches).

Zero pose: hood lip straight up (polar 90, so launch angle th = joint value), hooks deployed, wheels pointing forward.
Side-view rotations that go +X toward +Z (counter-clockwise when seen with +X right, +Z up) use axis (0, -1, 0).
Rollers, drum and wheels use axis (0, 1, 0): positive = the way that feeds Seeds in and up, or drives the robot forward.
"""
from . import params as P

UP, SPIN, Y3 = (0, -1, 0), (0, 1, 0), lambda p: (p[0], 0.0, p[1])
G = {
    "chassis": dict(parent=None, kind="fixed", origin=(0, 0, 0), axis=(0, 0, 1)),
    "bumpers": dict(parent="chassis", kind="slide", origin=(0, 0, 0), axis=(0, 0, 1), range=(0, 14)),
    "undercover": dict(parent="chassis", kind="slide", origin=(0, 0, 0), axis=(0, 0, 1), range=(-14, 0)),       # belly pan cover, drops off
    "hood": dict(parent="chassis", kind="turn", origin=Y3(P.FW), axis=UP, range=P.HOOD_STOP),
    "latch": dict(parent="chassis", kind="turn", origin=Y3((-11.60, 4.50)), axis=UP, range=(-1, 17)),
    "hooks": dict(parent="chassis", kind="turn", origin=Y3(P.HPIV), axis=UP, range=(P.HOOK_STOW, 6)),
}
for _n, _c in dict(drum=P.FW, kicker=P.KICK, l2=P.L2, l1=P.L1, r2=P.R2, r1=P.R1, jack=P.JACK, pinion=P.PIN, m_fly_l=P.M_F, m_fly_r=P.M_F,
                   m_kick=P.M_K, m_roll=P.M_R, m_hood=P.M_H).items():
    G[_n] = dict(parent="chassis", kind="spin", origin=Y3(_c), axis=SPIN)
for _n, _sx, _sy in (("fl", 1, 1), ("fr", 1, -1), ("rl", -1, 1), ("rr", -1, -1)):
    G[f"steer_{_n}"] = dict(parent="chassis", kind="turn", origin=(_sx * P.WX, _sy * P.WY, 0), axis=(0, 0, 1))
    G[f"wheel_{_n}"] = dict(parent=f"steer_{_n}", kind="spin", origin=(_sx * P.WX, _sy * P.WY, P.WHEEL_R), axis=SPIN)

# The intake stage (r1, r2, l1) and the hold stage (l2, kicker) have a motor each, so a parked Seed only ever touches stopped rollers.
# shaft speed of each spinning group relative to its driver group (sign included)
_hs = P.SECTOR_T / P.PIN_T
RATIO = {
    "drum": ("drum", 1.0), "m_fly_l": ("drum", P.FLY_T[1] / P.FLY_T[0]), "m_fly_r": ("drum", P.FLY_T[1] / P.FLY_T[0]),
    "kicker": ("kicker", 1.0), "m_kick": ("kicker", P.KICK_T[1] / P.KICK_T[0]),
    "l2": ("kicker", 1.0), "l1": ("rollers", 1.0), "r2": ("rollers", 1.0), "r1": ("rollers", 1.0), "m_roll": ("rollers", P.ROLL_T[1] / P.ROLL_T[0]),
    # hood joint is about (0,-1,0); the sector is external, so the pinion turns the other way: + about (0,1,0)
    "pinion": ("hood", _hs), "jack": ("hood", _hs), "m_hood": ("hood", -_hs * P.HOOD_GEAR[1] / P.HOOD_GEAR[0]),
}
# belts, for animation: two pulleys, teeth, y range, group whose rotation drives them
_b = lambda n, c1, t1, c2, t2, belt, y, g: dict(name=n, c1=c1, t1=t1, c2=c2, t2=t2, teeth=belt, y=y, group=g)
BELTS = [
    _b("fly_l", P.M_F, 24, P.FW, 30, 125, (5.88, 6.47), "drum"), _b("fly_r", P.M_F, 24, P.FW, 30, 125, (-6.47, -5.88), "drum"),
    _b("kick", P.M_K, 18, P.KICK, 36, 115, (-6.24, -5.88), "kicker"), _b("roll", P.M_R, 18, P.L1, 30, 130, (5.88, 6.47), "l1"),
    _b("k_l2", P.KICK, 24, P.L2, 24, 63, (-6.68, -6.32), "l2"), _b("l1_r2", P.L1, 24, P.R2, 24, 63, (8.74, 9.10), "r2"),
    _b("r2_r1", P.R2, 24, P.R1, 24, 64, (-9.10, -8.74), "r1"), _b("hood", P.JACK, 18, P.PIN, 18, 60, (-6.70, -6.34), "pinion"),
]
