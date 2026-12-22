"""The Seed: a junior PE foam football. Long axis on Y so it matches the lane (broadside)."""
from math import sqrt
from .lib import IN, Body, Polygon, revolve, Axis, Location, box, Compound, fillet
from . import params as P

_A, _B = P.SEED_L / 2, P.SEED_D / 2
_R = (_A**2 + _B**2) / (2 * _B)


def radius_at(y):
    """Seed radius at distance y from its middle (circular-arc meridian, blunt tips)."""
    y = min(abs(y), _A)
    return max(sqrt(_R**2 - y**2) - (_R - _B), 0.0)


def seed_bodies():
    n, tip = 22, 0.93
    pts = [(0.0, -_A)]
    for i in range(n + 1):
        y = -_A * tip + 2 * _A * tip * i / n
        pts.append((radius_at(y) + (0.12 if abs(y) > _A * 0.92 else 0.0), y))
    pts.append((0.0, _A))
    body = revolve(Polygon(*[(r * IN, y * IN) for r, y in pts], align=None), Axis.Y)
    lace = [box(-0.06, 0.06, -1.9, 1.9, _B - 0.05, _B + 0.05)]
    lace += [box(-0.32, 0.32, -1.6 + 0.64 * i - 0.05, -1.6 + 0.64 * i + 0.05, _B - 0.09, _B + 0.06)
             for i in range(6)]
    return [Body(body, None, "Seed foam"), Body(Compound(children=lace), None, "Seed lace")]
