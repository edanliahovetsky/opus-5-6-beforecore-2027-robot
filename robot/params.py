"""Every key dimension of the robot and field. INCHES and DEGREES. No CAD imports here.

Robot frame: +X = front (collects and shoots this way), +Y = left, +Z = up, origin = frame center on the carpet.
SEED_L / SEED_D are the single source of truth for the game piece; every roller, the lane, the drum wrap and the
hood radius are derived from them. Side-view points are (x, z). Polar angles are about the drum axis, 0 = forward.
"""
from math import sqrt, sin, cos, radians, degrees, atan2, asin, pi, hypot

# ---------------------------------------------------------------- game piece
SEED_L, SEED_D, SEED_LB = 9.75, 5.65, 0.35
SR = SEED_D / 2

# ---------------------------------------------------------------- rules
MAX_PERIMETER, MAX_START_H, MAX_MATCH_H, MAX_EXTENSION = 114.0, 45.0, 75.0, 30.0
MAX_WEIGHT, MAX_WEIGHT_BUMPERS = 115.0, 135.0
MAX_MOTORS, MAX_PROPULSION, MAX_HELD = 18, 4, 2
BUMPER_ZONE, BUMPER_MIN_H, BUMPER_MAX_EXT = (2.5, 5.75), 4.5, 4.0
R207_CUBE = 30.0
TEAM = "OPUS"                                # lettering on bumpers, belly pan and shooter: a name, so it is no real team's number

# ---------------------------------------------------------------- chassis
FRAME_L, FRAME_W = 27.5, 29.0                # perimeter 113.0
HX, HY = FRAME_L / 2, FRAME_W / 2
RZ0, RZ1 = 1.75, 3.75                        # 2x1x1/8 on edge, clamped between the MK5n plates
PAN_T, PAN_Z0 = 0.125, 1.625                 # belly pan, under the rails
MOD_X, MOD_Y, MOD_H = 7.5, 5.0, 6.17         # MK5n: plates trimmed to 5.00 along the front so the mouth stays 19 wide
MOD_FLANGE = 6.25                            # untrimmed mounting leg length from the corner
MOD_PLATE_Z = (3.75, 3.94)                   # main plate, on top of the rails
WHEEL_OFF, WHEEL_R, WHEEL_W = 2.625, 2.0, 2.25
WX, WY = HX - WHEEL_OFF, HY - WHEEL_OFF
MOD_X60, MOD_X44, MOD_MOTOR_Z = (-3.692, 0.442), (-3.065, -1.509), 4.594   # layout A, from the steer axis; bodies hang down
DRIVE_RATIO, STEER_RATIO = 7.03, 26.09       # MK5n R1
MOUTH = HY - MOD_Y                           # 9.5: half width of the bumper gap
SPINE_Y0, SPINE_Y1 = 6.875, 7.875            # spine rails; the belt bay is between them and the box plates
SPINE_X = (-HX + 1.0, 3.2)
XRAIL_X = (3.2, 4.2)                         # outer cross rails, |y| SPINE_Y0 .. HY-1
CROSS_X = (-1.2, 0.8)                        # flat center cross tube, z RZ0 .. RZ0+1, |y| < SPINE_Y0

# ---------------------------------------------------------------- bumpers: one C per color, drops on from above
BZ0, BZ1 = 2.5, 7.0
BUMPER_CLR, BUMPER_PLY, BUMPER_FOAM, BUMPER_T = 0.125, 0.5, 2.75, 3.42
FACE = HX + BUMPER_T
LATCH_X, CONE_X = 6.0, 4.5                   # side stations, y = +/-14.0
CONE_PLATE = (13.25, 10.0)                   # cones on the module plates, front and rear

# ---------------------------------------------------------------- belts (HTD 5M)
P5 = 5.0 / 25.4


def pitch_r(t):
    return t * P5 / (2 * pi)


def belt_c(t1, t2, n):
    """Exact center distance for a two-pulley HTD 5M loop of n teeth."""
    a, b, lo, hi = pitch_r(t1), pitch_r(t2), abs(pitch_r(t1) - pitch_r(t2)) + 1e-6, 40.0
    for _ in range(80):
        c = (lo + hi) / 2
        al = asin((b - a) / c)
        lo, hi = (c, hi) if 2 * c * cos(al) + pi * (a + b) + 2 * al * (b - a) < n * P5 else (lo, c)
    return c


# ---------------------------------------------------------------- lane and rollers
ALPHA = 16.0                                 # lane slope
LIP = (10.4, 0.5)                            # front edge of the lane floor
_u = (-cos(radians(ALPHA)), sin(radians(ALPHA)))
_n = (sin(radians(ALPHA)), cos(radians(ALPHA)))
ROLL = 1.06                                  # 2.0 tube + 1/16 silicone, stretched
CRADLE_R, CRADLE_Y, CRADLE_W = 1.5, 2.8, 1.0 # 3 in flex wheels that hold the Seed broadside by its shoulders
VEC_R = 1.0                                  # 2 in vectored wheels on the centering roller
COMP_FLOOR, COMP_LANE = 0.66, 0.50


def lane(s, h=0.0):
    """Point s up the lane from the lip, h above its floor."""
    return LIP[0] + _u[0] * s + _n[0] * h, LIP[1] + _u[1] * s + _n[1] * h


def lane_s(p):
    return (p[0] - LIP[0]) * _u[0] + (p[1] - LIP[1]) * _u[1]


def lane_h(p):
    return (p[0] - LIP[0]) * _n[0] + (p[1] - LIP[1]) * _n[1]


def _behind(p, h, c):
    """s of the axis at height h above the lane, distance c behind point p."""
    return lane_s(p) + sqrt(c * c - (h - lane_h(p)) ** 2)


C_R12 = belt_c(24, 24, 64) - 0.017           # 320-5M
C_LANE = belt_c(24, 24, 63) - 0.017          # 315-5M
_hr, _hv = SEED_D - COMP_LANE + ROLL, SEED_D - COMP_LANE + VEC_R
R1 = (12.64, SEED_D - COMP_FLOOR + ROLL)     # intake roller, inside the frame
SR2 = _behind(R1, _hv, C_R12); R2 = lane(SR2, _hv)          # centering roller
SL1 = _behind(R2, _hr, C_LANE); L1 = lane(SL1, _hr)
SK = SL1 + C_LANE + 3.75; KICK = lane(SK, _hr)              # kicker: meters Seeds into the drum
SL2 = SK - C_LANE; L2 = lane(SL2, _hr)
# Two stages with a motor each. Intake stage: R1, R2, L1. Hold stage: L2 and the kicker.
# Seed 1 parks in the pocket between L2 and the kicker, both stopped. Seed 2 loads without touching either of them.
SS1 = SK - C_LANE / 2; S1 = lane(SS1, SR)    # held Seeds
HOLD_GAP = 0.50                              # between two held Seeds: stopping distance for the second
SS2 = SS1 - SEED_D - HOLD_GAP; S2 = lane(SS2, SR)
STAGE = {"r1": "intake", "r2": "intake", "l1": "intake", "l2": "hold", "kicker": "hold"}
S_NECK = SL1 - 2.0                           # lane is one Seed wide from here back
LANE_Y = 5.5                                 # inner faces of the box plates

# ---------------------------------------------------------------- drum shooter
DRUM_R, DRUM_L = 2.02, 10.75                 # 4.0 x 1/16 wall 6061 + Cat Tongue tape
COMP_SHOOT = 0.75
BACK_R = DRUM_R + SEED_D - COMP_SHOOT        # inner face of the fixed back plate
SF = SK + 3.75; FW = lane(SF, BACK_R)        # drum axis; the lane floor runs tangent into the back plate
RHO = DRUM_R + SR - COMP_SHOOT / 2           # Seed center radius
BACK_A = (188.0, 270.0 - ALPHA)              # polar span of the fixed back plate
BACK_T = 0.125
BACK_RAIL_Y = (5.25, 5.5)                    # curved 1/4 rails that carry the back plate, radially shimmable
DISC_R, DISC_T, DISC_Y = 2.5, 0.3125, 6.62   # steel inertia discs, one per side, in the belt bays

BOX_Y0, BOX_Y1 = 5.5, 5.75                   # box plates
TIE = (FW[0] + 2.45, FW[1] + 1.15)           # 1 in tie tube just ahead of the drum

# ---------------------------------------------------------------- hood: rides in arc slots, geared on both sides
HOOD_MIN, HOOD_MAX = 12.0, 68.0              # launch angle; 68 is also the stow
HOOD_TRIP, HOOD_STOP = 6.0, (5.0, 69.0)      # 6 pulls the hook latch
SHEET_R, SHEET_T = 7.10, 0.094               # polycarb hood sheet, telescopes behind the back plate
LINER_T, LINER_A = 0.125, 28.0               # replaceable liner, first 28 deg behind the lip
RIB_Y = (5.0, 5.25)
RIB_R0 = SHEET_R + SHEET_T
RIB_LEAD_R, RIB_LEAD_A = 8.2, 34.0           # deep part of the rib, above the plates when raised
HOOD_TAIL, SHEET_TAIL = 111.0, 96.0          # arc lengths behind the lip: toothed ribs, sheet
SECTOR_T, SECTOR_DP = 316, 20
SECTOR_R = SECTOR_T / SECTOR_DP / 2          # 7.90
SECTOR_A = (43.0, 111.0)                     # toothed part, measured from the lip
PIN_T, PIN_A = 16, 204.0                     # pinion teeth, polar position
PIN = (FW[0] + (SECTOR_R + PIN_T / SECTOR_DP / 2) * cos(radians(PIN_A)),
       FW[1] + (SECTOR_R + PIN_T / SECTOR_DP / 2) * sin(radians(PIN_A)))
GUIDE_R, GUIDE_BRG = 7.46, 0.3125            # arc slot center radius, guide bearing radius
GUIDE_A = (66.0, 92.0)                       # guide bearings, measured from the lip
SLOT_A = (90 + HOOD_STOP[0] + GUIDE_A[0], 90 + HOOD_STOP[1] + GUIDE_A[1])
HOOD_LIP = lambda th: 90.0 + th              # polar angle of the lip at launch angle th


def polar(r, a, c=None):
    c = c or FW
    return c[0] + r * cos(radians(a)), c[1] + r * sin(radians(a))


def release(th):
    return polar(RHO, 90.0 + th)


# ---------------------------------------------------------------- shared holes, so modules by different hands line up
LANE_POST_X = (2.75, -1.6)                   # 1/2 hex posts under the lane floor, bolted through both box plates
LANE_POSTS = [(x, LIP[1] + (LIP[0] - x) * _u[1] / -_u[0] - 0.42) for x in LANE_POST_X]
BOX_PASS = {1: [(-6.05, 2.70), (-1.9, 2.55)], -1: [(-3.55, 2.70), (-1.9, 2.55)]}   # wire holes, left and right, in the box plates (r 0.50) and spine rails (r 0.45)
XPASS = [(9.4, 2.75), (12.4, 2.75)]          # (|y|, z) wire holes through the outer cross rails, r 0.45
SENSE = [(S1[0], S1[1]), (3.6, 5.7)]         # CANrange windows in the right box plate, r 0.30

# ---------------------------------------------------------------- motors and drives
def _low(target, c, z):
    """Motor at height z whose belt center distance to `target` is c, behind it."""
    return target[0] - sqrt(c * c - (target[1] - z) ** 2), z


FLY_T, FLY_BELT = (24, 30), 125              # 625-5M-15, one per side
M_F = _low(FW, belt_c(24, 30, 125) - 0.002, 3.05)            # Kraken X60, both sides
KICK_T, KICK_BELT = (18, 36), 115            # 575-5M-9, right side
M_K = _low(KICK, belt_c(18, 36, 115) - 0.002, 2.72)          # Kraken X44, right side: hold stage
ROLL_T, ROLL_BELT = (18, 30), 130            # 650-5M-15, left side
M_R = _low(L1, belt_c(18, 30, 130) - 0.002, 2.95)            # Kraken X60, left side: intake stage
HOOD_GEAR = (12, 60)                         # 20DP, motor to jackshaft
HOOD_BELT_T, HOOD_BELT = 18, 60              # 300-5M-9, jackshaft to pinion shaft
C_HB = belt_c(18, 18, 60) - 0.002
JACK = (-11.0, PIN[1] - sqrt(C_HB**2 - (PIN[0] + 11.0) ** 2))
M_H = (-11.52, JACK[1] - sqrt(1.8**2 - 0.52**2))             # Kraken X44, right side
HOOD_RATIO = HOOD_GEAR[1] / HOOD_GEAR[0] * SECTOR_T / PIN_T
BAY = 5.80                                   # inner face of every pulley in the belt bays

# ---------------------------------------------------------------- ramp hooks: spring loaded, one latch
BARN_W, BARN_H, BARN_D, BARN_FLAT_W, BARN_GAP = 200.0, 30.0, 40.0, 153.0, 2.0
BARN_A = degrees(atan2(BARN_H, BARN_D))      # 36.87
BARN_SLOPE = hypot(BARN_H, BARN_D)           # 50.0
PARK_S = 15.5                                # robot center up the slope when the hooks hold it
RIDGE = (-(BARN_SLOPE - PARK_S), 0.0)        # Barn top edge in the robot frame then
HPIV = (-13.05, 6.6)                         # common 3/4 axle, turns with both arms
HOOK_PTS = [HPIV, (-13.25, 7.45), (-14.1, 7.95), (-17.9, 7.95), (RIDGE[0] + 3.2, 1.05)]  # arm centerline, deployed
HOOK_Y = (7.6, 8.5)
HOOK_STOW = -186.0                           # rotation from deployed to stowed

# ---------------------------------------------------------------- field (manual section 5)
SILO_W, SILO_H, SILO_D, SILO_T = 80.0, 74.0, 36.0, 2.0
SILO_HOLE_D, SILO_HOLE_Z = 24.0, SILO_H - 17.0
SILO_HOLE_Y = SILO_W / 2 - SILO_T - 17.5
SILO_SHELF, SILO_EXIT, SILO_GUARD_GAP, SILO_X = 32.0, (20.0, 13.0), 17.0, 85.0
DOOR_H, PORT_W, PORT_H, PORT_Z = 48.0, 13.0, 12.0, 3.0
CHUTE_H, CHUTE_W, CHUTE_Z = 12.0, 79.0, PORT_Z + PORT_H + 8.0
FIELD_L, FIELD_W = 690.875, 317.0

if __name__ == "__main__":
    for k in "R1 R2 L1 L2 KICK FW S1 S2 TIE PIN JACK M_F M_K M_R M_H HPIV".split():
        print(f"{k:5s} ({globals()[k][0]:7.3f}, {globals()[k][1]:7.3f})")
    print("back plate R", BACK_R, " hood ratio", round(HOOD_RATIO, 1), " slot", SLOT_A, " centers", round(C_R12, 3), round(C_LANE, 3), round(C_HB, 3))
