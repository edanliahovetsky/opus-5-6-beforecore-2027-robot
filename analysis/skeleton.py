"""2-D layer check of the skeleton in robot/params.py: every side-view body with its y range, tested in all hood and hook poses.
    python -m analysis.skeleton [out.png]"""
import sys
from math import cos, sin, radians, hypot
from shapely.geometry import Polygon, Point, LineString, box
from shapely.ops import unary_union
from shapely import affinity
from robot import params as P

circ = lambda c, r: Point(c).buffer(r, 48)
def ring(r0, r1, a0, a1, c=P.FW, k=80):
    A = [a0 + (a1 - a0) * i / k for i in range(k + 1)]
    return Polygon([P.polar(r1, a, c) for a in A] + [P.polar(r0, a, c) for a in reversed(A)])
hull = lambda *cr: unary_union([circ(c, r) for c, r in cr]).convex_hull
def strap(a, ra, b, rb, t=.09): return hull((a, ra + t), (b, rb + t))
pr = lambda t: P.pitch_r(t) - .02
B = []
def add(name, shape, y0, y1, move="", mirror=False, tag=""):
    B.append((name, shape, y0, y1, move, tag))
    if mirror: B.append((name + "'", shape, -y1, -y0, move, tag))
P5 = 1.184
# frame
add("rear rail", box(-P.HX, P.RZ0, -P.HX + 1, P.RZ1), -13.5, 13.5)
add("spine rail", box(P.SPINE_X[0], P.RZ0, P.SPINE_X[1], P.RZ1), P.SPINE_Y0, P.SPINE_Y1, mirror=True)
add("outer cross rail", box(P.XRAIL_X[0], P.RZ0, P.XRAIL_X[1], P.RZ1), P.SPINE_Y0, 13.5, mirror=True)
add("center cross tube", box(P.CROSS_X[0], P.RZ0, P.CROSS_X[1], P.RZ0 + 1), -P.SPINE_Y0, P.SPINE_Y0)
add("bumper", box(-P.FACE, P.BZ0, -P.HX - P.BUMPER_CLR, P.BZ1), -17, 17)
# lane
floor = Polygon([P.lane(0, -.125), P.lane(P.SF, -.125), P.lane(P.SF), P.lane(0)])
add("lane floor", floor, -5.5, 5.5)
back = ring(P.BACK_R, P.BACK_R + P.BACK_T, *P.BACK_A)
add("back plate", back, -5.5, 5.5)
add("back rail", ring(P.BACK_R - .5, P.BACK_R, *P.BACK_A), *P.BACK_RAIL_Y, mirror=True)
# rollers
for n, c in (("L1", P.L1), ("L2", P.L2), ("KICK", P.KICK)):
    add(n + " sleeve", circ(c, P.ROLL), -5.3, 5.3); add(n + " cradle", circ(c, P.CRADLE_R), P.CRADLE_Y - .5, P.CRADLE_Y + .5, mirror=True)
add("R1", circ(P.R1, P.ROLL), -8.6, 8.6); add("R2", circ(P.R2, 1.0), -8.6, 8.6)
add("drum", circ(P.FW, P.DRUM_R), -P.DRUM_L / 2, P.DRUM_L / 2)
add("disc", circ(P.FW, P.DISC_R), P.DISC_Y - .02, P.DISC_Y + P.DISC_T, mirror=True)
add("drum shaft", circ(P.FW, .3), -7.0, 7.0)
add("L1 shaft", circ(P.L1, .3), 5.75, 9.45); add("L2 shaft", circ(P.L2, .3), 5.75, 7.0); add("kick shaft", circ(P.KICK, .3), -6.4, -5.75)
add("tie tube", circ(P.TIE, .5), -5.5, 5.5)
# motors and belts
for y in (1, -1):
    s = lambda a, b: (a, b) if y > 0 else (-b, -a)
    add("fly motor", circ(P.M_F, 1.25), *s(2.54, 5.5)); add("fly belt", strap(P.M_F, pr(24), P.FW, pr(30)), *s(5.8, 6.55))
add("roller motor", circ(P.M_R, 1.2), 2.54, 5.5); add("roller belt", strap(P.M_R, pr(18), P.L2, pr(30)), 5.8, 6.5)
add("L2-L1 belt", strap(P.L2, pr(24), P.L1, pr(24)), 6.52, 6.95); add("L1-R2 belt", strap(P.L1, pr(24), P.R2, pr(24)), 8.7, 9.12); add("R2-R1 belt", strap(P.R2, pr(24), P.R1, pr(24)), -9.12, -8.7)
add("kick motor", circ(P.M_K, .93), -5.5, -2.54); add("kick belt", strap(P.M_K, pr(18), P.KICK, pr(36)), -6.3, -5.8)
add("hood motor", circ(P.M_H, .93), -5.5, -2.54); add("hood gears", unary_union([circ(P.M_H, .35), circ(P.JACK, 1.55)]), -6.25, -5.8)
add("jackshaft", circ(P.JACK, .29), -6.8, 5.7); add("hood belt", strap(P.JACK, pr(18), P.PIN, pr(18)), -6.72, -6.3)
add("pinion shaft", circ(P.PIN, .22), -6.8, 5.9); add("pinion", circ(P.PIN, .45), P.RIB_Y[0], P.RIB_Y[1] + .1, mirror=True, tag="mesh")
# hood at th = 0 (lip at 90 deg)
rib = unary_union([ring(P.RIB_R0, P.SECTOR_R - .06, 90, 90 + 94), ring(P.RIB_R0 + .2, P.SECTOR_R - .06, 183, 90 + P.HOOD_TAIL), ring(P.RIB_R0, P.RIB_LEAD_R, 90, 90 + P.RIB_LEAD_A)])
add("hood rib", rib, *P.RIB_Y, "hood", True, "mesh")
add("hood sheet", ring(P.SHEET_R, P.SHEET_R + P.SHEET_T, 90, 90 + P.SHEET_TAIL), -5.25, 5.25, "hood")
add("hood liner", ring(P.SHEET_R - P.LINER_T, P.SHEET_R, 90, 90 + P.LINER_A), -5.2, 5.2, "hood")
for a in P.GUIDE_A: add("guide bolt", circ(P.polar(P.GUIDE_R, 90 + a), P.GUIDE_BRG), 5.25, 5.76, "hood", True, "slot")
add("lip tube", circ(P.polar(7.65, 92.8), .375), -5.0, 5.0, "hood"); add("hood tube 2", circ(P.polar(7.65, 90 + 31), .375), -5.0, 5.0, "hood")
# box plate
plate = unary_union([hull((P.FW, 1.3), (P.KICK, .95)), hull((P.KICK, .95), (P.L2, .95), (P.L1, .95)), hull((P.FW, 1.3), (P.TIE, .75)), hull((P.KICK, .95), (P.TIE, .75)),
    ring(.01, 8.10, P.SLOT_A[0] - 3.5, 256), hull((P.PIN, .75), (P.FW, 1)), hull((P.HPIV, .6), (P.PIN, .75)), 
    Polygon([(-P.HX + .1, P.RZ0), (3.2, P.RZ0), (3.4, 4.0), (P.L1[0] + 1.0, 6.4), (P.L1[0] + .95, P.L1[1]), P.L2, P.KICK, P.FW, (-P.HX + .1, 6.4)])])
plate = plate.intersection(box(-P.HX + .05, P.RZ0, 9, 30)).buffer(-.3).buffer(.3).buffer(.4).buffer(-.4)
slot = ring(P.GUIDE_R - P.GUIDE_BRG - .004, P.GUIDE_R + P.GUIDE_BRG + .004, *P.SLOT_A)
slot = unary_union([slot, circ(P.polar(P.GUIDE_R, P.SLOT_A[0]), P.GUIDE_BRG + .004), circ(P.polar(P.GUIDE_R, P.SLOT_A[1]), P.GUIDE_BRG + .004)])
rear_notch = box(-P.HX, 0, -P.HX + 1.0, P.RZ1); cross_notch = box(P.CROSS_X[0] - .01, 0, P.CROSS_X[1] + .01, P.RZ0 + 1.01)
plate = plate.difference(unary_union([rear_notch, cross_notch]))
plate_s = plate.difference(slot)
# hooks: deployed shape
A = radians(P.BARN_A); w, d = (-cos(A), -sin(A)), (sin(A), -cos(A))
rp = lambda a, b, up=0.: (P.RIDGE[0] + w[0] * a + d[0] * b, P.RIDGE[1] + w[1] * a + d[1] * b + up)
ramp = Polygon([P.RIDGE, (40, 0), (40, -60), rp(0, 60)]).buffer(.06)
pts = P.HOOK_PTS
arm = unary_union([LineString(pts).buffer(.48), circ(P.HPIV, .66), hull((pts[-1], .6), (rp(.62, -.55), .5)), hull((rp(.62, -.55), .5), (rp(.62, 1.35), .42))]).difference(ramp).buffer(-.12).buffer(.12)
add("hook arm", arm, *P.HOOK_Y, "hook", True); add("hook axle", circ(P.HPIV, .375), -9.0, 9.0)
add("mouth plate top", LineString([P.R1, P.R2, P.L1]).buffer(.9), 9.2, 9.45, mirror=True)
add("module", box(-P.HX, 1.5, -P.HX + 7.5, 6.17), 9.5, 14.5, mirror=True); add("module front", box(P.HX - 7.5, 1.5, P.HX, 6.17), 9.5, 14.5, mirror=True)
add("module flange rear", box(-P.HX, 3.75, -P.HX + 1, 3.94), 8.25, 9.5, mirror=True)
add("brain plate", box(-6.1, 3.75, 4.2, 3.875), 6.875, 14.0); add("battery", box(-6.0, 1.75, 1.15, 8.35), -13.4, -10.4)

def at(shape, move, th, hk):
    if move == "hood": return affinity.rotate(shape, th, origin=P.FW)
    if move == "hook": return affinity.rotate(shape, hk, origin=P.HPIV)
    return shape
OK = [{"hood rib", "hood sheet", "hood liner", "lip tube", "hood tube 2", "guide bolt"}, {"back plate", "back rail", "lane floor"}, {"drum", "drum shaft", "disc", "fly belt"}, {"jackshaft", "hood gears", "hood belt", "hood motor"},
      {"pinion", "pinion shaft", "hood belt"}, {"pinion", "hood rib"}, {"L1 sleeve", "L1 cradle", "L1 shaft", "L2-L1 belt", "L1-R2 belt"}, {"L2 sleeve", "L2 cradle", "L2 shaft", "L2-L1 belt", "roller belt"}, {"KICK sleeve", "KICK cradle", "kick shaft", "kick belt"},
      {"R2", "L1-R2 belt", "R2-R1 belt"}, {"R1", "R2-R1 belt"}, {"hook arm", "hook axle"}, {"mouth plate top", "L1 shaft"}, {"spine rail", "brain plate"}, {"outer cross rail", "brain plate"}, {"rear rail", "module flange rear"}, {"rear rail", "module"}, {"spine rail", "rear rail"}, {"module", "module flange rear"}, {"fly motor", "fly belt"}, {"roller motor", "roller belt"}, {"kick motor", "kick belt"}]
def check(gap=.06):
    bad = set()
    poses = [(th, P.HOOK_STOW) for th in (5, 6, 12, 25, 40, 55, 68, 69)] + [(68, h) for h in range(-180, 1, 12)] + [(6, h) for h in range(-180, 1, 12)]
    for th, hk in poses:
        S = [(n, at(s, m, th, hk), y0, y1, m) for n, s, y0, y1, m, t in B]
        for i in range(len(S)):
            for j in range(i + 1, len(S)):
                a, b = S[i], S[j]; na, nb = a[0].rstrip("'"), b[0].rstrip("'")
                if na == nb or min(a[3], b[3]) - max(a[2], b[2]) < -.03 or any(na in g and nb in g for g in OK): continue
                if not (a[4] or b[4]) and (th, hk) != poses[0]: continue
                dd = a[1].distance(b[1])
                if dd < gap: bad.add((na, nb, "overlap" if a[1].intersection(b[1]).area > .003 else f"gap {dd:.3f}", f"hood {th}" if "hood" in (a[4], b[4]) else f"hook {hk}" if "hook" in (a[4], b[4]) else ""))
    return sorted(bad)
if __name__ == "__main__":
    seen = {}
    for a, b, k, pz in check(): seen.setdefault((a, b), []).append((k, pz))
    for k, v in seen.items(): print("CLASH", k, v[:4], len(v))
    print("pairs flagged:", len(seen))
    for th in (6, 12, 42, 68):
        z = max(at(s, m, th, P.HOOK_STOW).bounds[3] for n, s, _, _, m, _ in B); x = min(at(s, m, th, P.HOOK_STOW).bounds[0] for n, s, _, _, m, _ in B if n != "bumper"); print(f"hood {th}: top {max(z, plate.bounds[3]):.2f}, rearmost {x:.2f}")
    print("plate bounds", [round(v, 2) for v in plate.bounds], "hook stowed", [round(v, 2) for v in at(arm, 'hook', 0, P.HOOK_STOW).bounds], "deployed past frame", round(-P.HX - arm.bounds[0], 1))
    # Seed sweep through the wrap at each hood angle
    for th in (12, 40, 68):
        path = [P.S1, P.lane(P.SK + .5, P.SR - .2)] + [P.polar(P.RHO, a) for a in range(254, int(90 + th), -3)]
        core = LineString(path + [tuple(p + 8 * q for p, q in zip(P.release(th), (cos(radians(th)), sin(radians(th)))))]).buffer(P.SR - .45)
        for n, s, y0, y1, m, t in B:
            if y0 < 4.6 and y1 > -4.6 and at(s, m, th, P.HOOK_STOW).intersection(core).area > .02 and not any(k in n for k in ("KICK", "L2", "L1", "R2", "R1")): print("SEED hits", n, "hood", th)
    if len(sys.argv) > 1:
        from PIL import Image, ImageDraw
        k = 34; W, H = int(56 * k), int(24 * k); im = Image.new("RGB", (W, H * 2), "white")
        for row, (th, hk) in enumerate(((68, P.HOOK_STOW), (12, 0))):
            d_ = ImageDraw.Draw(im, "RGBA"); X = lambda x, z: ((x + 37) * k, H * (row + 1) - (z + 1) * k)
            def draw(s, fill, line):
                for g in (s.geoms if hasattr(s, "geoms") else [s]):
                    if g.is_empty or g.geom_type != "Polygon": continue
                    d_.polygon([X(*p) for p in g.exterior.coords], fill=fill, outline=line)
                    for h in g.interiors: d_.line([X(*p) for p in h.coords], fill=line, width=2)
            draw(plate_s, (120, 130, 145, 60), (60, 70, 90)); 
            for n, s, y0, y1, m, t in B:
                c = (210, 50, 40) if m == "hood" else (230, 120, 20) if m == "hook" else (40, 90, 200) if "belt" in n or "motor" in n else (40, 40, 40)
                draw(at(s, m, th, hk), c + (50,), c)
            for c in (P.S1, P.S2, P.release(th)): draw(circ(c, P.SR), (180, 110, 40, 60), (150, 90, 30))
            d_.line([X(-37, 0), X(19, 0)], fill="black", width=2)
        im.save(sys.argv[1])
