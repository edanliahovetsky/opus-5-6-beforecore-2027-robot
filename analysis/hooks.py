"""Ramp hook strength: can the robot hang on them, and do the latch, springs and stops survive a match?
    python -m analysis.hooks            about 20 s

Sizes, outlines and weights come straight from robot/hooks.py, so the table follows the CAD.
The arm plates are checked with a small 2-D finite element model of the real pocketed outline, everything else by hand formulas.
Inches, pounds, ksi in the table. Safety factor = limit / stress at the load named in the row.
"""
from math import atan2, cos, degrees, hypot, pi, radians, sin, sqrt

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve
from scipy.spatial import Delaunay
from shapely import contains_xy
from shapely.geometry import Point

from robot import hooks as K, params as P

W, X = 135.0, 2.0                                                  # robot with bumpers and battery; load factor asked for
E_AL = 10.4e6
LIM = dict(al7075=73, al6061=35, cr4130=63, st4140=150, bolt_shear=100, dowel_shear=130, dowel_bend=180, oilite=8, urethane=1.5)     # ksi
H = K.H


# ---------------------------------------------------------------- plane stress model of one plate
class Plate:
    def __init__(self, h=.05):
        self.t, self.g = K.T_PL, K.arm_2d()
        for x, z, r in K.arm_holes():
            self.g = self.g.difference(Point(x, z).buffer(r, 16))
        pts = []
        for ring in [self.g.exterior, *self.g.interiors]:
            n = max(int(ring.length / h), 12)
            pts += [ring.interpolate(i / n, normalized=True).coords[0] for i in range(n)]
        x0, z0, x1, z1 = self.g.bounds
        gx, gz = np.meshgrid(np.arange(x0, x1, h), np.arange(z0, z1, h * .866))
        gx[1::2] += h / 2
        ok = contains_xy(self.g.buffer(-.55 * h), gx, gz)
        self.p = np.concatenate([np.array(pts), np.stack([gx[ok], gz[ok]], 1)])
        tri = Delaunay(self.p).simplices
        c = self.p[tri].mean(1)
        tri = tri[contains_xy(self.g, c[:, 0], c[:, 1])]
        a, b, c = (self.p[tri[:, i]] for i in range(3))
        A2 = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
        keep = A2 > 1e-7
        self.tri, self.A = tri[keep], A2[keep] / 2
        a, b, c = a[keep], b[keep], c[keep]
        B = np.zeros((len(self.tri), 3, 6))
        for i, (u, v) in enumerate(((b, c), (c, a), (a, b))):
            dn = np.stack([u[:, 1] - v[:, 1], v[:, 0] - u[:, 0]], 1) / (2 * self.A[:, None])
            B[:, 0, 2 * i] = B[:, 2, 2 * i + 1] = dn[:, 0]
            B[:, 1, 2 * i + 1] = B[:, 2, 2 * i] = dn[:, 1]
        self.D, self.B = E_AL / (1 - .33 ** 2) * np.array([[1, .33, 0], [.33, 1, 0], [0, 0, .335]]), B
        ke = np.einsum("nji,jk,nkl->nil", B, self.D, B) * (self.A * self.t)[:, None, None]
        self.dof = np.stack([2 * self.tri, 2 * self.tri + 1], 2).reshape(-1, 6)
        i, j = np.repeat(self.dof, 6, 1).ravel(), np.tile(self.dof, (1, 6)).ravel()
        self.K = coo_matrix((ke.ravel(), (i, j)), shape=(2 * len(self.p),) * 2).tocsr()
        self.share = np.bincount(self.tri.ravel(), np.repeat(self.A / 3, 3), len(self.p))       # plate area per node

    def hole(self, c, F):
        """Force F on the edge of the hole at c, spread like a pin pushing on one side."""
        d = self.p - np.array(c)
        r = np.hypot(*d.T)
        w = np.where(r < r.min() + .01, np.maximum(d @ np.array(F), 0), 0)
        return np.outer(w / w.sum(), F)

    def solve(self, f, quiet):
        """Peak von Mises stress (ksi) for nodal loads f that balance each other; `quiet` = loaded holes whose rims are left out."""
        s = f.sum(0)
        m = ((self.p[:, 0] - H[0]) * f[:, 1] - (self.p[:, 1] - H[1]) * f[:, 0]).sum()
        assert abs(s).max() < 1e-6 * abs(f).sum() and abs(m) < 1e-4 * abs(f).sum(), (s, m)
        r = np.hypot(self.p[:, 0] - H[0], self.p[:, 1] - H[1])
        i = np.argmin(r)
        j = np.argmin(np.hypot(self.p[:, 0] - 2 * H[0] + self.p[i, 0], self.p[:, 1] - 2 * H[1] + self.p[i, 1]))
        k = 0 if abs(self.p[i, 1] - self.p[j, 1]) > abs(self.p[i, 0] - self.p[j, 0]) else 1
        free = np.setdiff1d(np.arange(2 * len(self.p)), [2 * i, 2 * i + 1, 2 * j + k])
        u = np.zeros(2 * len(self.p))
        u[free] = spsolve(self.K[free][:, free].tocsc(), f.ravel()[free])
        sg = np.einsum("jk,nkl,nl->nj", self.D, self.B, u[self.dof]) / 1000
        nod = np.stack([np.bincount(self.tri.ravel(), np.repeat(sg[:, q] * self.A, 3), len(self.p)) for q in range(3)], 1) / (3 * self.share)[:, None]
        vm = np.sqrt(nod[:, 0] ** 2 - nod[:, 0] * nod[:, 1] + nod[:, 1] ** 2 + 3 * nod[:, 2] ** 2)
        for c in quiet:
            vm[np.hypot(*(self.p - np.array(c)).T) < .22] = 0
        b = vm.argmax()
        return vm[b], self.p[b], .5 * u @ f.ravel()


def pin(M, d=.25):
    return 32 * M / (pi * d ** 3) / 1000


def cross(p, F):
    return (p[0] - H[0]) * F[1] - (p[1] - H[1]) * F[0]


def split(p, F, q0, q1):
    """Force F at p carried by two bolts q0, q1: equal shares plus the couple."""
    c, d = (np.array(q0) + q1) / 2, np.array(q1) - q0
    m = (p[0] - c[0]) * F[1] - (p[1] - c[1]) * F[0]
    q = m / (d @ d) * np.array([-d[1], d[0]])
    return np.array(F) / 2 - q, np.array(F) / 2 + q


def arm_mass():
    """Weight and center (deployed) of the left arm, and what else turns with the axle."""
    from robot.slots import slot
    with slot():
        parts = K.build()
    w, c = 0, np.zeros(2)
    for p in parts:
        if p.group == "hooks" and (p.name.endswith("left") or "left" in p.name) and not any(s in p.name for s in ("Spring collar", "Collar bolt", "Axle spacer")):
            q = p.bodies[0].shape.moved(p.loc).center()
            w += p.lb
            c += p.lb * np.array([q.X, q.Z]) / 25.4
    tot = {"hooks": sum(p.lb for p in parts if p.group == "hooks"), "chassis": sum(p.lb for p in parts if p.group != "hooks")}
    return w, c / w, tot


def main():
    hang, other = [], []
    w_arm, cg, tot = arm_mass()
    r_cg = hypot(cg[0] - H[0], cg[1] - H[1])
    plate = Plate()

    # ------------------------------------------------ hanging: slick ramp, vertical Barn face pushes on the tip, slider rides the ramp
    A = radians(P.BARN_A)
    N1 = W * sin(A) / cos(A)                                          # whole robot on one hook, 1x: the face is vertical, so its push is level
    d_hook = np.array(K.W_)
    tip = np.array(K.rp(.12, .80))                                    # lower part of the contact face
    slide = np.array((-33.0, 0.0))

    def case(N):
        F = N * d_hook
        R = -cross(tip, F) / cross(slide, (0, 1.0))
        return F, np.array((0, R)), -(F + (0, R))                     # hook, slider, axle on the arm
    F, R, Q = case(X * N1 / 2)
    f = np.zeros_like(plate.p)
    for q, v in zip(K.TIP_BOLTS, split(tip, F / 2, *K.TIP_BOLTS)):
        f += plate.hole(q, v)
    for q, v in zip(K.SHOE_BOLTS, split(slide, R / 2, *K.SHOE_BOLTS)):
        f += plate.hole(q, v)
    f += plate.hole(H, -f.sum(0))
    m = ((plate.p[:, 0] - H[0]) * f[:, 1] - (plate.p[:, 1] - H[1]) * f[:, 0]).sum()       # rounding of the pin loads only
    f += _couple(plate, -m)
    vm, at, _ = plate.solve(f, K.TIP_BOLTS + K.SHOE_BOLTS + [H])
    hang.append((f"Arm plate, peak at x {at[0]:.1f} z {at[1]:.1f}", "7075 yield", vm, LIM["al7075"]))
    q_ax = hypot(*Q)
    ro, ri = .375, .375 - K.AXLE_WALL
    S, J = pi / 4 * (ro ** 4 - ri ** 4) / ro, pi / 2 * (ro ** 4 - ri ** 4)
    y_arm, y_sup, y_box = (K.Y_IN + K.Y_OUT + K.T_PL) / 2, sum(K.SUP) / 2, P.BOX_Y0 + .125
    r_out = q_ax * (y_arm - y_box) / (y_sup - y_box)
    hang.append(("Axle bending at the outer support", "4130 yield", q_ax * (y_arm - y_sup) / S / 1000, LIM["cr4130"]))
    hang.append(("Axle on the arm plate bores", "7075 bearing", q_ax / 2 / (.75 * K.T_PL) / 1000, 1.4 * LIM["al7075"]))
    hang.append(("Bronze bushing, outer support", "Oilite static", r_out / (.75 * .25) / 1000, LIM["oilite"]))
    b1 = max(hypot(*v) for v in split(tip, F, *K.TIP_BOLTS))
    hang.append(("Tip bolts 1/4 on the plates", "7075 bearing", b1 / 2 / (.25 * K.T_PL) / 1000, 1.4 * LIM["al7075"]))
    hang.append(("Tip bolts, double shear", "alloy bolt", b1 / 2 / .0318 / 1000, LIM["bolt_shear"]))
    nose = np.array(K.rp(.12, 1.36))
    neck, th = .64, K.GAP - .01                                       # narrowest tip section, less the 1/4 bolt hole
    st = th * (neck ** 3 - .256 ** 3) / 12 / (neck / 2)
    hang.append(("Steel tip, load at its very end", "4140 yield", hypot(*F) * hypot(*(nose - K.rp(.12, .46))) / st / 1000, LIM["st4140"]))
    legs = r_out * (H[1] - P.RZ1 - .6) / 2.4 / (.27 * .25)            # web legs 2.4 apart at the foot
    hang.append(("Outer support legs", "6061 yield", (legs + r_out / (2 * .27 * .25)) / 1000, LIM["al6061"]))
    arms = [[x + 13.69 for x, _ in b] for b in K.FOOT_BOLTS.values()]  # the support tips back over its rear edge
    t_foot = max(r_out * (H[1] - P.RZ1) * max(d) / sum(q * q for q in d) for d in arms)
    hang.append(("Support bolt threads in the 1/8 rail", "6061 shear", t_foot / (pi * .19 * .125 * .6) / 1000, .577 * LIM["al6061"]))

    # ------------------------------------------------ springs
    k = 30e6 * K.SPR_D ** 4 / (64 * 2 * K.SPR_R * K.SPR_N)            # lb-in per radian: E d^4 / (64 D n)
    swing = radians(-K.STOW)
    free = radians(PRELOAD)
    t_stow, t_dep = k * (swing + free), k * free
    C = 2 * K.SPR_R / K.SPR_D
    ki = (4 * C * C - C - 1) / (4 * C * (C - 1))
    other.append(("Deploy spring wire, stowed", "music wire, 78% Sut", pin(t_stow, K.SPR_D) * ki, .78 * 2211 / (K.SPR_D * 25.4) ** .145 / 6.895))
    worst = 9e9
    a0 = atan2(cg[1] - H[1], cg[0] - H[0])
    for a in np.radians(np.arange(K.STOW, .1, 2)):
        g = -w_arm * r_cg * cos(a0 + a)                               # gravity torque in the deploying direction (counterclockwise)
        if g < -.5:
            worst = min(worst, k * (free - a) / -g)

    # ------------------------------------------------ latch: springs plus a 20 g hit on both stowed arms
    T_sh = 20 * w_arm * r_cg
    T_all = 2 * (T_sh + t_stow)
    F_l = T_all / K.SEAR_R
    F_rest = 2 * t_stow / K.SEAR_R
    p0 = sqrt(F_l / .375 * 30e6 / (2 * (1 - .3 ** 2)) / (pi * K.ROLL_R)) / 1000
    other.append(("Latch roller on the pawl tooth, 20 g", "hardened contact", p0, 300))
    other.append(("Latch roller pin 1/4 bending, 20 g", "alloy dowel", pin(F_l / 2 * (.316 - .094)), LIM["dowel_bend"]))
    other.append(("Pawl shaft 3/8 bending, 20 g", "alloy shaft", pin(F_l / 2 * (sum(K.CHEEK) / 2 - .19), .375), LIM["cr4130"] * 1.6))
    other.append(("Latch cheeks at the pawl shaft, 20 g", "6061 bearing", F_l / 2 / (.5 * .1875) / 1000, 1.4 * LIM["al6061"]))
    other.append(("Latch fork bolt 1/4, 20 g", "alloy bolt shear", T_all / .75 / .0318 / 1000, LIM["bolt_shear"]))
    other.append(("Same bolt on the axle wall, 20 g", "4130 bearing", T_all / .75 / (.25 * K.AXLE_WALL) / 1000, 1.5 * LIM["cr4130"]))
    other.append(("Axle twist, 20 g", "4130 shear", (T_all / 2) * ro / J / 1000, .577 * LIM["cr4130"]))
    other.append(("Latch bracket bolts, 4 x 10-32, 20 g", "alloy bolt shear", F_l / 4 / .0175 / 1000, LIM["bolt_shear"]))

    # arm plate: 20 g across the stowed arm, held by the root bolts and the axle
    def inertia(field, tip_field):
        """Nodal loads of one plate for an acceleration field in g; the arm's other parts ride at the tip bolts."""
        own = plate.share * plate.t * .101
        f = field(plate.p) * own[:, None]
        rest = w_arm / 2 - own.sum()
        far = [plate.hole(q, tip_field * rest / 2) for q in K.TIP_BOLTS]
        return f + far[0] + far[1]
    a_dir = np.array((-(cg[1] - H[1]), cg[0] - H[0])) / r_cg
    f = inertia(lambda p: np.tile(20 * a_dir, (len(p), 1)), 20 * a_dir)
    f = _hold(plate, f, K.ROOT_BOLTS)
    vm, at, _ = plate.solve(f, K.TIP_BOLTS + K.ROOT_BOLTS + [H])
    other.append((f"Arm plate, 20 g stowed, x {at[0]:.1f}", "7075 yield", vm, LIM["al7075"]))

    # ------------------------------------------------ bumped sideways while the arms are out
    side = 30.0
    chord = 2 * .25                                                   # two chords per plate beside a pocket
    other.append(("Axle bending, 30 lb sideways at one tip", "4130 yield", side * (H[0] - tip[0]) / S / 1000, LIM["cr4130"]))
    other.append(("Arm plates, same, no help from the posts", "7075 yield", side * (K.E3[0] - tip[0]) / (2 * chord * K.T_PL ** 2 / 6) / 1000, LIM["al7075"]))

    # ------------------------------------------------ released in free air (robot on blocks): both arms swing into the stops
    e_spring = .5 * (t_stow + t_dep) * swing
    dz = r_cg * (sin(a0 + radians(K.STOW)) - sin(a0 + radians(6)))
    e = e_spring + w_arm * dz
    f = inertia(lambda p: np.stack([-(p[:, 1] - H[1]), p[:, 0] - H[0]], 1), np.array((-(K.TIP_BOLTS[0][1] - H[1]), K.TIP_BOLTS[0][0] - H[0])))
    T1 = ((plate.p[:, 0] - H[0]) * f[:, 1] - (plate.p[:, 1] - H[1]) * f[:, 0]).sum()
    f = _hold(plate, f, [K.M_STOP])
    vm, at, u = plate.solve(f, K.TIP_BOLTS + [K.M_STOP, H])
    r_st = hypot(K.M_STOP[0] - H[0], K.M_STOP[1] - H[1])
    c_arm = 2 * u / T1 ** 2 / 2                                       # twist per lb-in at the root, two plates
    c_stop = 1 / (K_STOP * r_st ** 2)
    T_st = sqrt(2 * e / (c_arm + c_stop))
    F_st = T_st / r_st
    other.append((f"Arm plate, free-air release, x {at[0]:.1f}", "7075 yield", vm * T_st / 2 / T1, LIM["al7075"]))
    other.append(("Stop dowel bending, free-air release", "alloy dowel", pin(F_st * .20, 2 * K.STOP_R), LIM["dowel_bend"]))
    other.append(("Stop stud on the support web", "6061 bearing", F_st / (2 * K.STOP_R * .25) / 1000, 1.6 * LIM["al6061"]))

    # ------------------------------------------------ report
    print(f"hooks {tot['hooks']:.2f} lb moving + {tot['chassis']:.2f} lb fixed; one arm {w_arm:.2f} lb, center {r_cg:.1f} in from the axle")
    print(f"robot {W:.0f} lb on a slick {P.BARN_A:.1f} deg ramp: {W * sin(A):.0f} lb along the slope, {N1:.0f} lb on the Barn face, {N1 / 2:.0f} per hook\n")
    print(f"HANGING, {X:.0f}x load                                                    ksi   limit    SF   SF if one hook carries all")
    for nm, lim, s, L in hang:
        print(f"  {nm:42s}{lim:22s}{s:7.1f}{L:8.0f}{L / s:7.1f}{L / s / 2:7.1f}")
    print("\nLATCH, SPRINGS, STOPS, 1x of the named event                         ksi   limit    SF")
    for nm, lim, s, L in other:
        print(f"  {nm:42s}{lim:22s}{s:7.1f}{L:8.0f}{L / s:7.1f}")
    lift = degrees(atan2(*(np.array(H) - tip)[::-1]))
    print(f"\nself-engaging: the axle pulls {lift:.1f} deg above the ramp, the hook face lets go only above {P.BARN_A:.1f}; it holds without any friction")
    print(f"springs: {t_stow:.0f} lb-in each stowed, {t_dep:.0f} deployed; at least {worst:.1f}x gravity while lifting")
    arm = hypot(K.EYE[0] - K.Q[0], K.EYE[1] - K.Q[1])
    face = abs((K.K[0] - K.Q[0]) * K.F_DIR[0] + (K.K[1] - K.Q[1]) * K.F_DIR[1])
    over = abs((K.K[0] - K.Q[0]) * K.F_DIR[1] - (K.K[1] - K.Q[1]) * K.F_DIR[0])
    trip = (F_rest * (over + .15 * face) + 1.0) / arm
    print(f"latch: {F_rest:.0f} lb at rest, {F_l:.0f} lb in a 20 g hit; line of force {over:.2f} in to the closing side of the pivot; hood cord needs {trip:.0f} lb to trip it")
    print(f"free-air release: {e:.0f} lb-in per arm, {F_st:.0f} lb on each stop")
    low = min([L / s / 2 for _, _, s, L in hang] + [L / s for _, _, s, L in other])
    print(f"lowest safety factor {low:.2f}: {'PASS' if low >= 1 else 'FAIL'}")
    return low


PRELOAD = 44.0                                                    # degrees left in the springs when deployed
K_STOP = 45000.0                                                  # lb/in, urethane sleeve on a 3/8 stud (estimate)


def _couple(pl, m):
    """A pure moment m, spread over the axle bore."""
    d = pl.p - np.array(H)
    r = np.hypot(*d.T)
    rim = r < r.min() + .01
    f = np.zeros_like(pl.p)
    f[rim] = np.stack([-d[rim, 1], d[rim, 0]], 1)
    return f * m / (r[rim] ** 2).sum()


def _hold(pl, f, holes):
    """Balance f with tangential forces at `holes` (moment) and a push on the axle bore."""
    m = ((pl.p[:, 0] - H[0]) * f[:, 1] - (pl.p[:, 1] - H[1]) * f[:, 0]).sum()
    d = [np.array(q) - H for q in holes]
    s = -m / sum(v @ v for v in d)
    for q, v in zip(holes, d):
        f = f + pl.hole(q, s * np.array((-v[1], v[0])))
    f = f + pl.hole(H, -f.sum(0))
    m = ((pl.p[:, 0] - H[0]) * f[:, 1] - (pl.p[:, 1] - H[1]) * f[:, 0]).sum()
    return f + _couple(pl, -m)


if __name__ == "__main__":
    raise SystemExit(0 if main() >= 1 else 1)
