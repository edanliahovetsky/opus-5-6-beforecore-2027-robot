"""Shot model: drag, gravity, Seed long axis across the shot. Gives hood angle and exit speed for every distance."""
from functools import lru_cache
from math import atan, cos, degrees, pi, radians, sin, sqrt
from . import params as P

M, G, RHO, CD = P.SEED_LB * 0.45359, 9.81, 1.20, 0.55
IN = 0.0254
K = 0.5 * RHO * CD * pi / 4 * P.SEED_L * P.SEED_D * IN**2 / M          # drag accel per v^2
EXIT_RATIO = 0.45                                                       # exit speed / drum surface speed (research/dynamics.md)


def fly(rel, th, v, xw, dt=0.002, pts=None):
    x, z, vx, vz = rel[0] * IN, rel[1] * IN, v * cos(radians(th)), v * sin(radians(th))
    while x < xw * IN and z > -0.2:
        s = sqrt(vx * vx + vz * vz)
        vx -= K * s * vx * dt
        vz -= (G + K * s * vz) * dt
        x += vx * dt
        z += vz * dt
        if pts is not None:
            pts.append((x / IN, z / IN))
    return z / IN, vz / vx


def speed_for(th, xw, zt):
    rel, lo, hi = P.release(th), 0.8, 14.0
    if fly(rel, th, hi, xw)[0] < zt:
        return None
    for _ in range(28):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if fly(rel, th, m, xw)[0] < zt else (lo, m)
    return hi


def window(th, v, xw, zt, half_h):
    ok = []
    for i in range(-150, 151, 5):
        z, s = fly(P.release(th), th, v * (1 + i / 1000), xw)
        if abs(z - zt) < half_h - P.SEED_D / 2 * sqrt(1 + s * s):
            ok.append(i / 10)
    return (min(ok), max(ok)) if ok else (0, 0)


def rpm(v):
    return v / EXIT_RATIO / (P.DRUM_R * IN) * 30 / pi


@lru_cache(None)
def table(target="silo"):
    """Rows by gap (bumper face to target face, in): gap, hood, v (m/s), drum rpm, +/- speed window (%)."""
    zt, half, ths, gaps = (P.SILO_HOLE_Z, P.SILO_HOLE_D / 2 - 1.0, range(40, 69), (0, 6, 12, 24, 36, 48, 72, 96, 120, 144)) if target == "silo" else (P.PORT_Z + P.PORT_H / 2, P.PORT_H / 2, range(12, 31, 3), (0, 6, 12, 24, 36))
    out = []
    for gap in gaps:
        xw, best = P.FACE + gap, None
        for th in ths:
            v = speed_for(th, xw, zt)
            if not v:
                continue
            a, b = window(th, v, xw, zt, half)
            w = min(-a, b)
            if best is None or (min(w, 7), -v) > (min(best[4], 7), -best[2]):
                best = (gap, th, round(v, 2), round(rpm(v)), round(w, 1))
        if best:
            out.append(best)
    return out


if __name__ == "__main__":
    for t in ("silo", "door"):
        print(t, "(gap in, hood deg, exit m/s, drum rpm, +/- %)")
        for r in table(t):
            print("  ", r)
