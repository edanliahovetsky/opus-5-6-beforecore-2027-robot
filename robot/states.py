"""Named poses for the viewer, the checks and the film. Joint names are the groups in kinematics.py."""
from math import atan2, cos, degrees, hypot, radians, sin
from . import params as P
from .ballistics import table, fly, speed_for

WALL_X = P.FIELD_L / 2
SILO_Y = P.FIELD_W / 2 - P.SILO_GUARD_GAP - P.SILO_D        # front face of the blue-side Silo, |y|
BASE = {"bumpers": 0.0, "hood": P.HOOD_MAX, "hooks": P.HOOK_STOW, "undercover": 0.0}


def seed(x, z, y=0.0, frame="robot", yaw=0.0, pitch=0.0):
    """Seed center; long axis on Y when yaw = 0. pitch spins it about its long axis."""
    return dict(frame=frame, x=round(x, 3), y=round(y, 3), z=round(z, 3), yaw=yaw, pitch=pitch)


def seed_path(th=None):
    """Seed center line through the robot, robot frame, carpet to release."""
    th = P.HOOD_MAX if th is None else th
    s0 = (P.LIP[1] + P._n[1] * P.SR - P.SR) / -P._u[1]
    pts = [(28.0, P.SR), (P.lane(s0, P.SR)[0], P.SR), P.S2, P.S1, P.lane(P.SF - 1.2, P.SR - .2)]
    pts += [P.polar(P.RHO, a) for a in range(int(P.BACK_A[1]), int(90 + th), -6)] + [P.release(th)]
    return [[round(x, 3), round(z, 3)] for x, z in pts]


def _barn(s):
    a = radians(P.BARN_A)
    foot = -WALL_X + P.BARN_GAP + P.BARN_D
    return dict(x=foot - s * cos(a), y=0.0, z=s * sin(a), yaw=0.0, pitch=P.BARN_A)


def _door(gap):
    """Red Barn Door on the scoring-table side: corner wall from (-277, 158.5) to the alliance wall."""
    a, b = (-277.0, P.FIELD_W / 2), (-WALL_X, 107.8)
    ln = hypot(b[0] - a[0], b[1] - a[1])
    t = ((b[0] - a[0]) / ln, (b[1] - a[1]) / ln)
    n = (-t[1], t[0]) if -t[1] * a[0] + t[0] * a[1] < 0 else (t[1], -t[0])          # toward the field
    px, py = (a[0] + b[0]) / 2 - t[0] * .30 * ln, (a[1] + b[1]) / 2 - t[1] * .30 * ln
    d = P.FACE + gap
    return dict(x=px + n[0] * d, y=py + n[1] * d, z=0.0, yaw=degrees(atan2(-n[1], -n[0])), pitch=0.0)


def build_states():
    held = [seed(*P.S1), seed(*P.S2)]
    silo = {r[0]: r for r in table("silo")}
    door = {r[0]: r for r in table("door")}
    at = lambda gap: dict(x=P.SILO_X - P.SILO_HOLE_Y, y=SILO_Y - gap - P.FACE, z=0.0, yaw=90.0, pitch=0.0)
    home = dict(x=-250.0, y=20.0, z=0.0, yaw=0.0, pitch=0.0)

    def st(id, title, desc, joints=None, pose=home, seeds=(), **kw):
        return dict(id=id, title=title, desc=desc, joints={**BASE, **(joints or {})}, pose=pose, seeds=list(seeds), **kw)

    def flight(gap, row, f=.55):
        pts = []
        fly(P.release(row[1]), row[1], row[2], P.FACE + gap + 6, pts=pts)
        x, z = pts[int(len(pts) * f)]
        return seed(x, z)
    out = [
        st("start", "Start", "Inside the frame, one Seed preloaded, hood stowed, hooks latched.", seeds=held[:1]),
        st("intake", "Intake", "Seeds enter through the bumper gap. Rollers turn faster than the robot drives, so it can collect at full speed.",
           seeds=[seed(P.R1[0] + 2.2, P.SR), seed(30, P.SR, 6, yaw=35), seed(41, P.SR, -7, yaw=70), seed(38, P.SR, 13, yaw=-20)], spin="intake"),
        st("hold", "Hold two", "Two Seeds in line. The first sits between two stopped rollers with their own motor, so loading the second never rubs it.", seeds=held),
        st("silo_near", "Silo, 2 ft", "Hood at %d degrees, over its own intake." % silo[24][1], {"hood": silo[24][1]}, at(24), [held[0], flight(24, silo[24])], spin="shoot", shot=dict(target="silo", gap=24, th=silo[24][1], v=silo[24][2])),
        st("silo_far", "Silo, 10 ft", "Same shot from 10 ft: flatter hood, faster drum.", {"hood": silo[120][1]}, at(120), [held[0], flight(120, silo[120])], spin="shoot", shot=dict(target="silo", gap=120, th=silo[120][1], v=silo[120][2])),
        st("door", "Barn Door", "Hood all the way over at %d degrees for a soft lob through the port." % door[6][1], {"hood": door[6][1]}, _door(6), [held[0], flight(6, door[6], .6)], spin="shoot", shot=dict(target="door", gap=6, th=door[6][1], v=door[6][2])),
        st("hooks_out", "Hooks released", "The hood tips past its shooting range and pulls the latch. Springs swing both hooks over the back.", {"hood": P.HOOD_TRIP, "hooks": -4.9}),           # sliders resting on the carpet
        st("climbed", "Climbed", "Hanging on the Barn's top edge, front bumper off the carpet, motors off.", {"hooks": 0.0}, _barn(P.PARK_S)),
        st("bumper_swap", "Bumper swap", "Pull one cord per side and lift. The whole C comes off as one piece.", {"bumpers": 12.0}),
        st("service", "Belly up", "Tipped up with the clear under cover off: every breaker, controller and connector is in reach.", {"undercover": -12.0}, dict(home, x=-250.0, y=20.0, z=22.0, pitch=-75.0)),
    ]
    return out
