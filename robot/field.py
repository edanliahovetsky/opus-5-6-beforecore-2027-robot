"""BeforeCore field from manual section 5 and Fig. 5-1..5-9 (the linked Onshape document is not public).

Field frame: origin at field centre on the carpet, +X toward the blue alliance wall, +Y toward the
scoring table. Red wall at -X. All inches.
"""
from .lib import *
from . import params as P

RED, BLUE = (.70, .20, .11), (.13, .22, .55)
TEAL, YEL = (.46, .68, .65), (.93, .80, .36)
WALL_X, SIDE_Y = P.FIELD_L / 2, P.FIELD_W / 2
DOOR_A, DOOR_B = (277.0, SIDE_Y), (WALL_X, 107.8)         # corner wall end points (from the top view)
DOOR_LEN = hypot(DOOR_B[0] - DOOR_A[0], DOOR_B[1] - DOOR_A[1])
DOOR_ANG = degrees(atan2(DOOR_A[1] - DOOR_B[1], DOOR_B[0] - DOOR_A[0]))
PORT_OFF = .30 * DOOR_LEN
SILO_FACE_Y = SIDE_Y - P.SILO_GUARD_GAP - P.SILO_D


def silo():
    """Local frame: centre of the front face on the floor, front faces -Y, interior toward +Y."""
    w, h, d, t = P.SILO_W / 2, P.SILO_H, P.SILO_D, P.SILO_T
    s = box(-w, w, 0, d, 0, h) - box(-w + t, w - t, t, d - t, -1, h - t)
    ring = []
    for sx in (1, -1):
        x = sx * P.SILO_HOLE_Y
        s = s - Cylinder(P.SILO_HOLE_D / 2 * IN, 3 * t * IN, rotation=(90, 0, 0)).moved(loc(x, 0, P.SILO_HOLE_Z))
        ex = P.SILO_EXIT[0] / 2
        s = s - box(sx * (w - t - 1.5 - ex) - ex, sx * (w - t - 1.5 - ex) + ex, -t, 2 * t, -1, P.SILO_EXIT[1])
        ring.append(cyl(P.SILO_HOLE_D / 2 + 2, .5, P.SILO_HOLE_D / 2).moved(along_y(x, -.5, P.SILO_HOLE_Z)))
    s = s + box(-1, 1, t, d - t, 40, h - t)
    ramp = Compound(children=[Box((2 * w - 2 * t) * IN, (d - 2 * t) * 1.05 * IN, .5 * IN).moved(loc(0, d / 2, 7.5, 24, 0, 0))])
    floors = [box(sx * (w / 2) - w / 2 + t / 2 + .3, sx * (w / 2) + w / 2 - t / 2 - .3, t + .2, d - t - .2, 38, 40) for sx in (1, -1)]
    return s, ring, floors, ramp


def barn_door():
    """Local frame: centre of the corner wall on the floor; field side is -Y."""
    L, T = DOOR_LEN / 2, 2.0
    s = box(-L, L, 0, T, 0, P.DOOR_H)
    for sx in (1, -1):
        s = s - box(sx * PORT_OFF - P.PORT_W / 2, sx * PORT_OFF + P.PORT_W / 2, -1, T + 1, P.PORT_Z, P.PORT_Z + P.PORT_H)
    s = s - box(-P.CHUTE_W / 2, P.CHUTE_W / 2, -1, T + 1, P.CHUTE_Z, P.CHUTE_Z + P.CHUTE_H)
    tray = box(-L, L, T, 20, 1.0, 1.5) + box(-L, L, 19.5, 20, 1, 16) + box(-L, -L + .5, T, 20, 1, 16) + box(L - .5, L, T, 20, 1, 16)
    chute = Box(P.CHUTE_W * IN, 17 * IN, .5 * IN).moved(loc(0, T + 7, P.CHUTE_Z + 4.5, 32, 0, 0))
    return s, tray, chute


def barn():
    """Local frame: back edge centre on the floor, ramp descends toward +X."""
    hw, fw, d, h = P.BARN_W / 2, P.BARN_FLAT_W / 2, P.BARN_D, P.BARN_H
    v = [(0, -hw, 0), (0, hw, 0), (d, fw, 0), (d, -fw, 0), (0, -fw, h), (0, fw, h)]
    faces = [(0, 3, 2, 1), (4, 3, 2, 5), (0, 4, 3), (1, 2, 5), (0, 1, 5, 4)]
    fs = [Face(Wire.make_polygon([Vector(*[c * IN for c in v[i]]) for i in f], close=True)) for f in faces]
    from build123d import Shell
    return Solid(Shell(fs))


def build():
    m = Model("Field")
    fp = "Field plastic"
    k = dict(collide=False, lb=0, pn="Field element", vendor="BeforeCore")
    corners = [(-DOOR_A[0], -SIDE_Y), (DOOR_A[0], -SIDE_Y), (WALL_X, -DOOR_B[1]), (WALL_X, DOOR_B[1]), (DOOR_A[0], SIDE_Y),
               (-DOOR_A[0], SIDE_Y), (-WALL_X, DOOR_B[1]), (-WALL_X, -DOOR_B[1])]
    m.add("Carpet", plate_xy(corners, -.25, .25), asm="Floor", mat="Carpet", **k)
    # alliance area / starting lines, 2 in tape
    for s, col, nm in ((-1, RED, "Red"), (1, BLUE, "Blue")):
        t, z = 1.0, .02
        a, b, y = 216.5, 141.5, 90.0
        seg = [box(-a - t, -a + t, -SIDE_Y, y + t, 0, z), box(-a - t, -b + t, y - t, y + t, 0, z), box(-b - t, -b + t, y - t, SIDE_Y, 0, z)]
        m.add(f"{nm} starting line", Compound(children=seg), loc(0, 0, 0, 0, 0, 0 if s < 0 else 180), "Floor", mat=fp, color=col, **k)
    m.add("Centre line", box(-WALL_X, WALL_X, -.15, .15, 0, .015), asm="Floor", mat=fp, color=(.1, .1, .1), **k)

    s, rings, floors, ramp = silo()
    for sg, nm in ((1, "blue side"), (-1, "red side")):
        at = loc(sg * P.SILO_X, sg * SILO_FACE_Y, 0, 0, 0, 0 if sg > 0 else 180)
        a = f"Silo, {nm}"
        m.add(f"Silo shell {nm}", s, at, a, mat=fp, color=TEAL, note=f"{P.SILO_W:.0f} W x {P.SILO_H:.0f} H x {P.SILO_D:.0f} D, 24 in openings centred at z = {P.SILO_HOLE_Z:.0f}", **k)
        # the ring nearer each alliance wall belongs to that alliance
        for i, r in enumerate(rings):
            wx = sg * P.SILO_X + sg * (1 if i == 0 else -1) * P.SILO_HOLE_Y
            other = sg * P.SILO_X - sg * (1 if i == 0 else -1) * P.SILO_HOLE_Y
            m.add(f"{'Blue' if wx > other else 'Red'} opening {nm}", r, at, a, mat=fp, color=BLUE if wx > other else (.90, .38, .24), **k)
        for i, f in enumerate(floors):
            m.add(f"Trapdoor {nm} {i + 1}", f, at, a, mat=fp, color=(.78, .72, .56), **k)
        m.add(f"Release ramp {nm}", ramp, at, a, mat=fp, color=TEAL, **k)
    b = barn()
    m.add("Red Barn", b, loc(-WALL_X + P.BARN_GAP, 0, 0), "Barn", mat=fp, color=YEL, note="30 in high, 40 in deep, 36.9 deg, 2 in off the wall", **k)
    m.add("Blue Barn", b, loc(WALL_X - P.BARN_GAP, 0, 0, 0, 0, 180), "Barn", mat=fp, color=YEL, **k)
    wall, tray, chute = barn_door()
    cx, cy = (DOOR_A[0] + DOOR_B[0]) / 2, (DOOR_A[1] + DOOR_B[1]) / 2
    for sx in (-1, 1):
        for sy in (-1, 1):
            nm = f"{'Red' if sx < 0 else 'Blue'} Barn Door {'table' if sy > 0 else 'far'} side"
            rz = {(1, 1): -DOOR_ANG, (-1, 1): DOOR_ANG, (-1, -1): 180 - DOOR_ANG, (1, -1): 180 + DOOR_ANG}[(sx, sy)]
            at, col = loc(sx * cx, sy * cy, 0, 0, 0, rz), RED if sx < 0 else BLUE
            m.add(f"{nm} wall", wall, at, "Barn Doors", mat=fp, color=col, note="Two 13 x 12 in ports, sill 3 in off the floor", **k)
            m.add(f"{nm} chute", chute, at, "Barn Doors", mat=fp, color=tuple(min(1, c * 1.25) for c in col), **k)
            m.add(f"{nm} catch tray", tray, at, "Barn Doors", mat=fp, color=tuple(c * .7 for c in col), **k)
    # perimeter
    gl = 2 * DOOR_A[0]
    rail = Compound(children=[box(-gl / 2, gl / 2, 0, 1.5, 0, 2), box(-gl / 2, gl / 2, 0, 1.5, 18.5, 20)] +
                    [box(-gl / 2 + i * gl / 10 - .75, -gl / 2 + i * gl / 10 + .75, 0, 1.5, 2, 18.5) for i in range(11)])
    m.add("Guardrail frame", rail, [loc(0, SIDE_Y, 0), loc(0, -SIDE_Y, 0, 0, 0, 180)], "Perimeter", mat="6061-T6 aluminum", **k)
    m.add("Guardrail panel", box(-gl / 2, gl / 2, .5, .75, 2, 18.5), [loc(0, SIDE_Y, 0), loc(0, -SIDE_Y, 0, 0, 0, 180)], "Perimeter", mat="Polycarbonate", **k)
    wy = DOOR_B[1]
    m.add("Alliance wall base", box(0, 2, -wy, wy, 0, 36.75), [loc(WALL_X, 0, 0), loc(-WALL_X, 0, 0, 0, 0, 180)], "Perimeter", mat="6061-T6 aluminum", **k)
    m.add("Alliance wall glass", box(.8, 1.1, -wy, wy, 36.75, 78.75), [loc(WALL_X, 0, 0), loc(-WALL_X, 0, 0, 0, 0, 180)], "Perimeter", mat="Polycarbonate", **k)
    posts = Compound(children=[box(0, 2, y - 1, y + 1, 36.75, 78.75) for y in (-wy + 1, -wy / 3, wy / 3, wy - 1)] + [box(0, 2, -wy, wy, 77.5, 79.5)])
    m.add("Alliance wall frame", posts, [loc(WALL_X, 0, 0), loc(-WALL_X, 0, 0, 0, 0, 180)], "Perimeter", mat="6061-T6 aluminum", **k)
    return m.parts
