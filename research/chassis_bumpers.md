# Chassis and bumpers: research and CAD numbers

Inches, pounds. Robot frame as in `mockup/layout.py` (x forward, y left, z up from the carpet).
Tags: **[V]** read from the vendor or primary source. **[S]** scaled off a vendor drawing, about +/-0.03. **[C]** calculated here. **[D]** our design choice, untested. **[U]** unverified.

## 1. Decisions
| Item | Decision | Why |
|---|---|---|
| Module | SDS MK5n, Kraken X60 drive + X44 steer, molded spike grip wheel | Fits the 5 in corner. 2056 and 2910 ran it in 2026 |
| Drive ratio | **R1 (7.03:1), 14.4 ft/s FOC.** Keep R2 as a pinion swap | 2056 chose R1; 2910 went R2 to R1; 1690 went from a faster ratio to R1 |
| Bumper | **One-piece C** (rear, both sides, both 5 in front returns), dropped on from above | Four continuous filled corners, no loose front pieces |
| Bumper attachment | **8 tapered cones take side loads, 4 Southco R4-05 slam latches hold it down** | No tools. Push down, it clicks. Pull a cord to release |
| Alliance colour | Two complete bumpers, one red, one blue | Fastest swap; no hook-and-loop to wear out |
| Backing | 1/2 in Baltic birch, 4.5 tall, z 2.5 to 7.0 | 254 ended on 1/2 in ply in 2025 |
| Belly pan | 1/8 in, pocketed, notched at the modules (the mockup has 3/16 solid) | Saves about 8 lb [C]. 254 used 1/8 in, 2056 used 1/16 in |
| Rail | 2x1x1/8, 1/2 in hole pitch, **z 1.75 to 3.75** | Fixed by the module drawing, see below |
### Three corrections to the mockup
1. **The rail is 0.25 too high.** Bolted under the MK5n main plate, a 2 in tall tube sits at z 1.75 to 3.75, not 2 to 4. [V]
2. **Module mounting tabs block the 19 in gap.** The plates reach 6.25 from the corner along the front, so each side intrudes 1.25 into the gap at z 3.75 and z 1.44. Trim both plates at 5.00 from the corner. Holes at 0.5, 1.0, 1.5, 4.0 and 4.5 remain on that edge. [C]
3. **The pan cannot be a full rectangle.** The module bottom plate fills z 1.44 to 1.75. Notch the pan about 5.06 x 7.56 at all four corners. [C]

## 2. Swerve module
### MK5n geometry (SDS layout drawing REV1, "B" hand shown; "A" is the mirror)
| Feature | Dimension | Tag |
|---|---|---|
| Footprint without tabs | 5.00 x 7.50 | V |
| Mounting plate legs | 6.25 along the short side, 6.25 along the long side, 1.00 wide | V (width S) |
| Housing | 4.00 x 6.50, starting 1.00 in from both outer faces | V |
| Overall height from carpet | 6.17 to screw heads, 5.94 to housing top | V |
| Main plate underside = rail top | z 3.75; plate about 0.19 thick, top about z 3.94 | V / S |
| Bottom plate | z 1.44 to 1.75, chamfered | V |
| Clear height between plates | 2.00 (takes a 2x1 on edge) | V |
| Wheel | 4.0 OD x 2.25 wide | sheet |
| Wheel (steer) axis from outer faces | 2.625, 2.625 | S (matches mockup) |
| X60 drive axis from outer corner | 2.20 across the short side, 6.32 along the long side | S |
| X44 steer axis from outer corner | 4.14 across the short side, 5.68 along the long side | S |
| Plate holes | 15x 10-32 tapped, 0.50 in from the outer edge | V |
| Hole positions from corner, each leg | 0.5 (shared), 1.0, 1.5, 4.0, 4.5, 5.0, 5.5, 6.0 | S |
| Housing accessory holes | 3x 10-32 tapped, on top | V |
| Fasteners to frame | 10-32 x 2.5 SHCS from below, through the rail, into the main plate; 4 typical | V |

- **Motors are inverted.** Both hang down inside the frame, nothing stands above 6.17. How far they hang is [U]; import the SDS Parasolid file before fixing nearby parts.
- Weight: 3.9 bare, **5.9 with X60 + X44** (community comparison sheet, not SDS). The mockup uses 4.9 + wheel 0.6 = 5.5.
- Steering: 287:11 = 26.09:1. [V]
- Part numbers: AndyMark `am-5742_AKSXXU` (A) and `am-5742_BKSXXU` (B), unassembled, $395. Order two of each. Spike tread is a separate spare listing, 0.28 lb.
- Tread options: molded spike grip, billet with neoprene, Colson.
- Encoder and its 0.250 x 0.500 magnet are not included.
- Not chosen: `am-5785` lift kit raises module and chassis 1 in. It adds clearance but raises the CoM.
### Ratios, Kraken X60 [V]
| | Pinion | Ratio | Free speed FOC / non-FOC | 57 ft from rest [C] | Ramp stator A per motor [C] |
|---|---|---|---|---|---|
| **R1** | 12T | 7.03 | 14.4 / 14.9 ft/s | 4.5 s | 41 |
| R2 | 14T | 6.03 | 16.8 / 17.4 ft/s | 3.9 s | 48 |
| R3 | 16T | 5.27 | 19.2 / 19.9 ft/s | 3.5 s | 55 |

Model: 147.6 lb with battery, 60 A supply limit per motor, tire friction 1.3 [U], 93% efficiency. All three pinions ship in the kit.
- **Why R1:** the ramp needs 89 lbf along the slope and friction of at least 0.75. R1 draws the least current for that. Free launch grip is similar for all three at high current limits.
- **What it costs:** about 0.6 s per full-field crossing against R2. If the game plan is mostly full-length runs, test R2. It is a pinion swap.
### What top teams ran
| Team | Setup | Reason they gave |
|---|---|---|
| 2056, 2026 | MK5n R1, X60, 15 ft/s, spike grip | "balance between speed and acceleration" for short cycles |
| 2910, 2026 | Blitz: MK5n R2. Rebuilt robot: MK5n **R1** | "Lowest gear ratio to minimize current draw" |
| 1690, 2026 | Started fast on plain tread, moved to MK5 **R1** + spikes | Peak speed was unreachable; spikes gripped much better. Keep spikes fresh |
| 254, 2025 | WCP X2i, 10T X1, 13.2 ft/s, 2 in wide grip wheel | Short cycles, pushing power |
### Alternatives (community sheet)
| Module | Outside footprint | Height with motors | Weight with X60 + X44 | Steer |
|---|---|---|---|---|
| **MK5n** | 5.0 x 7.5 | 6.17 | 5.9 | 26.09 |
| MK5i | 7.45 x 7.45 | 6.17 | 6.1 | 26 |
| MK4n | 5.0 x 9.0 | 6.81 | 6.1 | 18.75 |
| WCP X2t | 5.0 x 9.0 | 6.585 | 6.3 | 12.1 |
| WCP X2St (3.5 wheel) | 4.5 x 7.19 | 6.0 | 5.8 | 25.9 |

## 3. Quick-release bumpers
### What teams actually use
| System | Who | Evidence | Verdict here |
|---|---|---|---|
| Stud in grooved plate + flange nut ("Citrus") | 1678, 6328, 3512, many | Very strong. Needs a tool. 6328 called theirs very difficult to remove in 2026 | Strong, slow |
| **Rotary slam latch on wire striker** | **1745** | Southco R4-05-21-505-10 + R4-0-61352, strikers on top of the 2x1 | **Chosen hold-down** |
| Tapered cone + knob | 4414 in 2026 (4 + 2 cones), others | WCP-1109. Self-aligning. Knob needs a 3/8 wrench | **Cone idea chosen**, no knob |
| Slot plates + 2 draw latches | 6324 in 2026, after 125 | No tools, no detachments all season; robot lifted by the bumpers | Best fallback, but suits a split bumper |
| Air-hose coupler on a stud | 5000 | One person, about 10 s. About 0.1 in vertical play | Good fallback |
| 2 draw latches + 4 pins | CD poster, 2026 | Two people, under 30 s. Latches mounted on top sagged | Shows 30 s is normal |
| Slide/snap latch (McMaster 1872A71 [U], AndyMark am-5286a, 0.084 lb) | Many | Mixed: several teams report slipping under upward load or breaking | Reject, we climb a ramp |
| Quick-release pins | Several | Mixed: some report shearing and poor alignment | Backup only |
### Recommended system [D]
The parts are proven separately. **The combination of cones and R4 latches is ours and untested**, so prototype one station first.

**How it goes on.** Two people hold the C level above the robot and lower it straight down. Cones centre it in the last 0.75 in, then the latches click. To remove: pull one cord per side and lift. Expected 10 to 15 s (estimate, not measured).
Requirement: from above, nothing on the robot may stick out past the frame when stowed.

**How the loads go in.** Hits inward: ply bears on the rail face. Sideways and outward: cones, in shear. Upward: latches. Lifting the 148 lb robot by its bumpers is 37 lb per latch against a 590 lbf catalogue ultimate load.

**Stations** (rail top z 3.75; rail centreline 0.50 inside the frame face):
| Station | Qty | Position | Contents |
|---|---|---|---|
| Side | 4 | Striker at x = +/-6.0, cone at x = +/-4.5, y = +/-14.0 | Cone + latch |
| Rear | 2 | x = -13.25, y = +/-7.0 | Cone only. Fits between box plate (5.75) and module tab (8.25) |
| Front return | 2 | x = +13.25, y = +/-10.0, into the module plate's tapped hole 4.5 from the corner, z about 3.94 | Cone only. Stops the open ends of the C from spreading |

Module tabs end at x = +/-7.5 on the side rails, so the side stations clear them.

**Latch: Southco R4-05-21-505-10** (single stage, 8-32 threaded, steel) [V]
- Body 1.81 long x 0.83 high x 0.39 thick. Mounting holes 1.00 apart, 0.37 from the open edge. Weight 0.093 (measured by a team).
- Mount with the mouth down: body along x, hole line at z 4.55, body z 4.18 to 5.01 [C].
- Release eye 0.25 hole, 0.73 above the hole line, 0.43 from the end. Pull along the rail.
- Shim the latch 7/16 off the ply (3/16 bracket leg + 1/4 spacer) so its cam sits over the striker loop [C].
- Check before buying: whether it mounts from either face. If not, one latch per side needs its cord routed around a post. [U]

**Striker: Southco R4-0-61352 wire form** [V]
- Base 1.50 x 1.00, two 0.18 holes 1.00 apart along the rail, loop 0.86 wide x 0.91 tall overall.
- Two 8-32 screws into the rail top with nylock nuts inside, or rivnuts.

**Cone (make 8)** [D]: 7075, 0.75 dia x 0.19 straight base, then taper to 0.44 dia at 0.75 tall, The 6 on rails are tapped 10-32 and pulled down by a 10-32 x 2.75 SHCS from below, through pan and rail. The 2 on module plates are drilled 0.201 and bolted from above into the plate. WCP-1109 is the bought equivalent, but its page says "reference only", so stock is [U].

**Bumper brackets** [D], 3/16 in 6061 angle:
- Side (4): vertical leg 3.50 long x 1.50 tall carrying the latch; horizontal leg 1.00 wide x 1.45 long, cone end only, resting on the rail.
- Rear and front (2 + 2): 1.50 long, 1.50 tall x 1.00 wide.
- Cone holes: rear left 0.765 round, rear right 0.765 slotted 0.12 along y, other six 0.81.
- Each held by 10-32 flat heads from the foam side.

**Safety catch:** cord ends clip into a printed holder inside the bumper so nothing can snag them in a match.

## 4. Bumper construction
### Rules read (2026 manual, section 8.4)
Check the mock game manual where it differs. General tolerance is 0.25, but design to nominal.
- R401: one gap over 1.25 allowed if 5.0 of perimeter each side of each corner is covered.
- R402: padding at least 2.25 deep and 4.5 tall; backing at least 4.5 tall. Foam: polyethylene 1.5 to 3.0 lb/ft3, EVA 2.0 to 6.0 lb/ft3, solid noodles or backer rod, floor tiles. Rigid fastening, no hook-and-loop to the frame.
- R403: at most 4.0 out. R404: hard parts at most 1.25 out; padding at least 2.0 beyond hard parts.
- R405: padding and backing fill 2.5 to 5.75. R406: corners filled, uncompressed, 2.25 from the corner; mitred covers do not count.
- R408: 135 with bumpers. R410: removable by 2 people in under 5 minutes.
- R412: number in 3 places about 90 degrees apart, white, at least 3.75 tall, 0.5 stroke.
### Section, from the frame outwards [D]
| Layer | Thickness | Running total |
|---|---|---|
| Clearance (UHMW pads at the stations) | 0.125 | 0.125 |
| 1/2 in Baltic birch, 4.5 tall | 0.50 | 0.625 |
| Foam: 1 in of 3 lb XLPE inside, 1.75 in of 2 lb outside | 2.75 | 3.375 |
| 1000D nylon | 0.04 | **3.42** (limit 4.0) |

- z 2.5 to 7.0. Do not go lower: the bumper already hits the 36.87 deg ramp first, with an approach angle near 24 deg [C]. A bottom edge at 1.75 cuts that to 17.
- Front returns 5.05 long measured on the frame. Leave the foam square at the corners, with a 0.5 edge radius at most (R407, no wedges).
- Ply corners: finger joint, glue, and a 1/8 in aluminium angle inside. The COTS steel corner `am-3233b` is 0.7 lb each, too heavy.
- Fabric: 1000D Cordura-type, `am-2675` red, `am-2676` blue (160 x 20). Staples at about 1 in pitch on the inside face, black edge tape over the raw edge as 6324 does.
- Numbers: 4.0 in white HTV on the rear and both sides.
### Other builds seen in 2025 and 2026
- **4414, 2026:** folded aluminium C-channel backing (poster quotes 0.06), truss pockets, foam pressed in, cloth **riveted** on, holes melted with a soldering iron. Best looking, needs a brake.
- 254, 2025: tried steel, settled on 1/2 in ply plus low steel bars as ballast. Prefers slick fabric and low bumpers.
- 3847, 2025: HDPE backing, stapled. No trouble reported.
### Weight, one C [C]
Ply 4.7, foam 1.5, fabric 0.7, brackets and corners 1.8, latches 0.4, hardware 0.5 = **9.6 lb**. With 3/4 in ply, 12.0. The mockup carries 14.0. Robot side (cones, strikers, bolts): 0.5.

## 5. The finished look, 2026
Sources: 2910 and 2056 binders (2026), 254 binder (2025), 4414 and 6324 photos. **Not found:** usable 2026 chassis detail for 1678, 118 or 254, so nothing here is attributed to them.

- **Rails:** 2x1 with a 1/2 in hole grid, dark in 2910's CAD, bare aluminium gussets and module plates for contrast. 6324's real rails are bare. Whether 2910's are anodized or powder coated is [U].
- **Electronics:** 2910 hung them upside down under a "brainpan" on the centre rails, with a clear polycarbonate shield below. For the rebuilt robot they moved some on top for access.
- **Pocketing:** 2910's brainpan is a diamond grid, thin straight ribs, a solid hole border and small corner radii. Use 0.20 ribs, 0.40 border, 0.125 radii, bosses 0.45 dia at holes [D].
- **Gussets:** 1/8 in plates on top of each rail joint, rivets on the 1/2 in grid. Bearing and motor plates 1/4 in.
- **Standoffs:** hex posts at module corners and rail joints carry the superstructure and floor.
- **Battery:** TPU printed cradle in a rail bay for shock and debris (2910), plus a strap [D].
- **Wiring:** large bushed holes through the centre rails (visible in 2910's CAD), sleeved wire, CAN run on top of the power wires (254 thread).
- **Underside:** smooth polycarbonate or skid plates. 2910 added skid plates after trouble on the 2026 bump. We have a ramp, so add 1/8 in UHMW skids under the front and rear rails [D].
- **Lifting:** 6324 lifts by the bumpers. Do the same; add two hand slots in the box plates for when bumpers are off [D].
- **Colour plan [D]:** black rails, clear-anodized plates, red for moving parts only, black printed parts, zinc or black fasteners, one type per area. Mask bearing bores and the module mating faces.
- **Pan riveting [D]:** 3/16 rivets at 2.0 pitch along the rails, 1.0 pitch for the last 3 in, and bolted corners as 2056 does.

## 6. Standard parts
| Part | Vendor PN | Dimensions | Weight | Tag |
|---|---|---|---|---|
| Flanged bearing, 1/2 hex | am-2986 | 1.125 OD x 0.313 wide, flange 0.062 thick | 0.046 | V |
| Flanged bearing, 1/2 round | am-0030 | 1.125 OD x 0.313, flange 0.062 thick (1.225 OD on the sealed FR82RS) | 0.08 | V |
| Flanged bearing, 3/8 round | am-0028 | 0.875 OD x 0.280, flange 0.062 | 0.024 to 0.05 (page disagrees) | V |
| Needle bearing | WCP, PN [U] | 0.750 ID x 1.000 OD | | V size |
| X-contact bearing | WCP, PN [U] | 1.000 ID x 1.375 OD | | V size |
| Hex shaft, steel | am-0856-xxxx | 0.500 across flats | 0.74/ft | V |
| Hex shaft, 7075 | [U] | 0.500 across flats | 0.26/ft | C |
| Shaft collar, 1/2 hex | am-1526 | 0.5 wide, 10-32 clamp | 0.044 | V |
| 2x1x1/8 tube, drilled 4 faces, 47 in | am-5180 | 10-32 clearance, 0.5 pitch | 2.82 | V |
| 2x1x1/8 plain | any 6061-T6 | | 0.80/ft | C |
| 2x1x1/16, drilled, 47 in | am-5179 | | 1.45 | V |
| 1x1x1/16, drilled, 47 in | am-5177 | | 0.97 | V |
| Tube plug | WCP, PN [U] | Fits 2x1 and 1x1, 1/16 to 1/8 wall, 10-32 on 5 faces | 0.011 | V |
| Gusset, 90 deg | am-3860 (1 in pitch), am-3860a (1/2 in) | 0.125 thick | 0.079 / 0.060 | V |
| Rivet, 3/16 steel | am-1226 | Grip 0.126 to 0.25, #11 drill, hole 0.192 to 0.196, head about 0.375 dia x 0.06 | 0.0094 | V |
| Rivet, 3/16 black steel | AndyMark | Grip 0.251 to 0.375, shear 540 lb | | V |
| Rivet nut, 10-32 | am-1577 | 0.336 hole | 0.009 | V |
| Rivet nut, 1/4-20 | am-1573 | 25/64 drill, 0.38 long set | 0.009 | V |
| Tee nut, 1/4-20 | am-1079 | 0.305 barrel x 0.438, 0.75 flange | 0.009 | V |
| Nylock, 10-32 | am-1042 | 3/8 hex x 0.249 | 0.004 | V |
| Jam nylock, 10-32 | am-1063 | 3/8 hex x 0.187 | | V |
| Jam nylock, 1/4-20 | am-1102 | 7/16 hex x 0.218 | | V |
| Standoff, 10-32 x 2 in | am-1702 | 0.375 dia | 0.02 | V |
| Cable tie holder | am-2410 (#6), am-4615 (#10) | 0.6 x 0.4 x 0.3 / 0.9 x 0.6 x 0.43 | | V |
| Battery, 12 V 18 Ah | am-0844 (MK ES17-12, pair), am-5682 (Energizer EN18-12) | 7.13 long; 3.0 x 6.6 from the mockup [U] | 12.89 | V |

Screw heads, standard ASME sizes from memory, not looked up [U]:
| Screw | Head dia x height | Drive | Clearance hole |
|---|---|---|---|
| 10-32 SHCS | 0.312 x 0.190 | 5/32 | 0.201 |
| 10-32 BHCS | 0.361 x 0.101 | 1/8 | 0.201 |
| 1/4-20 SHCS | 0.375 x 0.250 | 3/16 | 0.266 |
| 1/4-20 BHCS | 0.437 x 0.132 | 5/32 | 0.266 |

WCP's store refused automated requests, so WCP part numbers for bearings, plugs and rivets are left [U] rather than guessed.

## 7. Sources
- MK5n: swervedrivespecialties.com/products/mk5n-swerve-module (layout drawing, ratio table, assembly guide, Parasolid files linked there); andymark.com/products/sds-mk5n-swerve-module; andymark.com/products/sds-mk5-riser-kit
- Module comparison sheet: docs.google.com/spreadsheets/d/1DTL-V0EpPffi6Cb1ChoG6MpOLXeMtztuFjFrIvT1b2s
- 2056 binder p6: 2056.ca/wp-content/uploads/2026/10/OPR26-B-2056-Technical-Binder.pdf
- 254 binder p12: media.team254.com/2025/09/985607eb-2025-Tech-Binder-254.pdf; bumper posts: chiefdelphi.com/t/506115 (#134 to #136)
- 2910 binders: linked from chiefdelphi.com/t/521705. 1690 ratio and tread: chiefdelphi.com/t/520673 (#16 on). 4414 bumpers: chiefdelphi.com/t/519602 (#113, #146)
- Latches: 1745 chiefdelphi.com/t/415516/145; weight chiefdelphi.com/t/514986/21; Southco R4 catalogue marek.eu/katalog-obrazku/produkt-27975/66617-r4-r-en.pdf (first page)
- Bumper mounts: chiefdelphi.com/t/519096, /t/525262 (6324 at #48), /t/508812 (5000), /t/437632/59 (1678), /t/509954 (slide latch trouble), /t/509595/684 (6328)
- WCP: docs.wcproducts.com, pages "Cone Bumper Mount", "Hardware", "Fasteners", "Misc. Hardware"
- 2026 manual: firstfrc.blob.core.windows.net/frc2026/Manual/HTML/2026GameManual.htm, section 8.4. Bumper guide: firstinspires.org/hubfs/web/program/frc/resources/bumper-guide.pdf
- AndyMark parts: andymark.com, search the am- number
