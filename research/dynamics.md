# Dynamics: measured data, failure modes and design rules

Research 2026-12-21. Tags: **[M]** a team or vendor measured or reported it, **[C]** calculated here for this robot, **[G]** guess or judgement.
Sources are listed at the end. "CD" is Chief Delphi, cited as thread/post. Companion file: `shooter_rollers.md` (product choices). Where they overlap I say so.

## 0. The rules, numbers first

| # | Rule | Number | Confidence |
|---|---|---|---|
| 1 | Keep first critical speed of the shooter rotor at 2x running speed or more | run 3,800 rpm, so 7,600+ | High |
| 2 | Runout of anything on the flywheel axis | under .003 in TIR at the rim, reject at .008 | High |
| 3 | Balance the finished rotor, not the parts | residual under 1.5 g at the disc rim (about G16), try for 0.6 g (G6.3) | High on doing it, medium on the number |
| 4 | Size the wheel for 2x the ball's energy, not 1x | 19 J per 9 m/s Seed | Medium-high |
| 5 | Flywheel MOI, all on the drum shaft | 13 to 15 lb-in2 total | High |
| 6 | Fastest shot at 60 to 75% of motor free speed | 3,500 to 4,300 motor rpm | High |
| 7 | Design surface speed from exit speed / 0.45 | 20 m/s for 9 m/s, 3,760 rpm on a 4 in drum | Medium |
| 8 | Shooter squeeze, adjustable | nominal .75 in (13%), shims for .5 to 1.0 | Medium, no football data exists |
| 9 | Lane squeeze | .25 to .4 in on a rigid roller | Medium |
| 10 | Hood runs inside the plates on bearings in arc slots, driven both sides | slot play .005 to .010, side gap .06 | High |
| 11 | Tie the two plates above the lane | cuts side deflection about 8x | High |
| 12 | Hood ratio | 85 to 140:1, never under 60:1 | High |
| 13 | Flywheel belts | HTD 5M, 15 mm, 24T or larger | High |
| 14 | Any motor pulley | 18T or larger, 6+ teeth in mesh | High |
| 15 | Belt centers | -.000 to -.003 on motor stages, -.015 to -.020 on rollers | High |
| 16 | Intake roller surface speed | 2x free drive speed for one top roller | High |
| 17 | Hook release | one latch on the common axle, tripped by a move that hits and gravity cannot cause | Medium |

## 1. Vibration

**What caused it, with evidence**
- **Hex runout.** REV measured .040 in worst case on early Vortex shafts, aimed for .003, accepts .010. Their ordinary hex shafts average .008 and MAXPlanetary shafts .003. Fix: clock the shaft through all six positions, file the hex, add bearings. [M] [R1]
- **Bent or slightly bent shaft.** One 2026 team traced "a lot of vibration" mostly to a very slightly bent shaft, not the flywheel. [M] CD 515130/1
- **Long thin shaft, many wheels, one bearing per end.** 2026 team: shaking at every speed and much worse at certain speeds, enough to walk the shaft out of its bearing and throw collars. Advice given: steel shaft, center support, clamp the whole stack through large-diameter spacers, two bearings per end. It then stopped by itself, so the cause was never proven. CD 515665
- **Bad bearings.** Same thread mentions a recalled batch of off-center hex bearings. Second-hand. CD 515665/3
- **Belt too tight on a flexible frame.** 2026 prototype: noise dropped when tension was relieved. The belt was bending the plywood. Fix: standoff at the motor, shorter centers. [M] CD 511634
- **Loosening hubs.** 2910's steel flywheel started loosening on the hex at DCMP, even with a designed interference fit. For Champs they machined a brass flywheel with the pulley in one piece on an 8 mm dowel pin. [M] CD 516325/100
- **Direct coupling.** A posted theory for shattered Falcon magnets in 2022 is vibration from an unbalanced directly coupled wheel. Unproven. CD 406019/6
- **Uncut plasma steel discs** shook a stapled plywood hood apart in 2020/21. [M] CD 391809/8
- I found no 2024 team that published vibration spectra. The 2024 evidence is mostly the Vortex shaft.

**What fixed it**
- 254 (Dec 2026): thin wall aluminum tube is much stiffer and often lighter than polycarb. Polycarb needs 1/8 wall "to not flex or vibrate so much". A flexing drum gives variable squeeze, so different exit speed. [M] CD 516252/176
- 3128: 18 in, 4.1 lb drum to 4,000 rpm, no significant vibration, even with printed end caps. [M] CD 510269/138
- 2910: about 12,000 rpm on 8 mm ID 608 bearings. Credits round bearings, a very short shaft, press fits, and drilling weight off the heavy side. [M] CD 516325/105, /109
- SWYFT ran unbalanced laser-cut steel discs to 6,000 rpm with a clamping hub and saw no added vibration. They advise against running without the hub. [M, vendor] CD 505086/113
- 254's hopper: 1/2 hex deflected too much even on a 6 in span. A dead axle split by a set screw came apart in a final. Use one continuous axle. [M] CD 516252/105

**Critical speed of this shooter [C]** (beam model, bearings at y = 5.6, plate + bearing stiffness 20,000 lb/in, discs outboard)

| Rotor | 1st critical | Ratio to 3,800 rpm |
|---|---|---|
| Four wheels on 1/2 hex, 7075 | 5,300 to 5,500 rpm | 1.4x, bad |
| Same on 1/2 hex, steel | 8,400 to 8,600 | 2.2x, just passes |
| Same on 5/8 round steel | 11,200 | 3x |
| Same on 1 in x 1/8 wall aluminum tube | 14,900 | 3.9x |

A 4 in aluminum drum with hubs close to the bearings is stiffer than all of these. The shaft becomes two short stubs. This supports the drum in `shooter_rollers.md`.

**Runout to force [C].** 4.8 lb rotor at 3,800 rpm: .002 in off center gives 4 lbf rotating (G20). .008 in, the average hex, gives 16 lbf (G81). .020 gives 39 lbf. So hex fit alone can be the whole problem.

**Build rules**
1. Drum hubs located on a **round** ground or ThunderHex bearing surface. Hex only carries torque. Turn or skim the drum OD on its own shaft if a lathe is available.
2. Discs bolt to a hub with a pilot bore and 6 screws, or clamp. No loose hex slip fit on a disc. Threadlocker and witness marks.
3. Short stub outside the plate: bearing, pulley, disc. Disc center within 1.4 in of the bearing.
4. Shaft clamped axially at **one** end only. The other bearing floats, .02 in end play. A squeezed shaft bows (CD 515665/12).
5. Balance: degreased bearings, let the finished rotor settle, drill the heavy side, repeat until it stops anywhere. CD 515130/2. A 5 lb rotor at G16 allows about 88 g-mm, which is 1.4 g at 2.4 in radius [C]. Grade formula from ISO 1940/21940, secondary source [R5].
6. Pulleys: Gates allows .0025 TIR up to 2 in OD, .003 from 2 to 4 in, static balance to 1/8 oz. [R2 p.77]
7. Motors drive through belts, not shaft to shaft. Accept test on video: sweep 0 to 4,500 rpm in 250 rpm steps, log IMU RMS, and skip or fix any peak.

## 2. Flywheel inertia

**Measured in 2026**

| Team | Inertia | Result |
|---|---|---|
| 694 | 4 lb-in2 brass added, 2x X60, .625 in hard + .25 soft squeeze | dip 900 rpm without, **200 with**. Recovery 90 ms without, 180 ms with, on untuned gains. CD 517020/1 |
| 2910 | 1 lb, 6 in steel, about 6 lb-in2, geared 3.44:1 then 6.7:1 | more momentum, more consistent. CD 516325/100 |
| 2910 Champs | 1.65 lb brass, about 8.5 lb-in2 at 6.7:1 | about **+5% accuracy** over the steel one. /118 |
| 2910 early | drum weight 1 to 8 lb | "greatly improved", poor use of weight. /118 |
| 6328 | 1.5 lb 6 in ring, 8.2 lb-in2 by their calc, 2:1 | chosen for level rpm. CD 509595/683, /689 |
| 5000 | dip 500 rpm against 70 predicted | top roller gears were installed **upside down**. 50 rpm after the fix. CD 514242 |

- Inertia cuts the dip. It does not cut the energy lost, so recovery time is set by motor power and gains. CD 511326/14, 517020/6
- **ReCalc undercounts.** It treats transfer as 100% efficient. A corrected analysis gives 50% at most for a hooded single wheel from rest, and says a moving entry raises efficiency a lot. Not validated by test. [R3]
- 2910 dropped spokes because of air drag at high rpm. At our 3,800 rpm this does not matter. [G]
- Rotors are small here: about 6e-5 kg-m2 per X60, one community estimate (CD 526408), .4 lb-in2 for two.

**This robot [C].** Seed .35 lb at 9 m/s: 6.4 J linear + 3.2 J spin = 9.6 J. Wheel gives up as much as 19.3 J.

| Total MOI | Dip per shot, 19 J / 10 J | Spin-up at 2x 80 A |
|---|---|---|
| 7.5 (mockup now) | 5.4% / 2.7% | .30 s |
| 12 | 3.4% / 1.7% | .47 s |
| **14** | **2.9% / 1.5%** | **.54 s** |
| 18 | 2.3% / 1.1% | .69 s |

- Two X60s at 80 A refill 19 J in about 16 ms of full torque. Real recovery will be 50 to 180 ms. Shots .3 s apart do not stack up.
- **Recommendation: 14 lb-in2.** The 13.1 in `shooter_rollers.md` (drum + two 5.0 x 1/4 steel discs) is close enough. For the last bit use ring discs: 5.0 OD, 3.5 ID, 3/8 thick steel is 5.0 lb-in2 for 1.07 lb each before the web, against 4.35 for 1.39 lb solid. [C]
- Why under 3%: the mockup's own shot study allows only +-3% speed at 12 ft (+-7% at 6 ft).
- **Put it on the drum shaft.** Upgearing pays for 20+ balls/s. Here it adds an axis, a belt and a 7,600+ rpm balance problem to save about 1 lb.
- **Steel.** Brass is only about 8% denser. It is worth it only when OD and width are both capped.

## 3. Exit speed, squeeze, wrap, spin

- **Ideal exit is half the surface speed** for one wheel against a still hood. Forum estimates of real shooters run 20 to 45%. CD 394940/2, /13. Two opposed driven wheels approach full surface speed.
- **Slip, filmed at 480 fps by team 95** (2020, 7 in ball, 2 in squeeze, 25 deg wrap): HDPE hood 38 mph and 25 rev/s, about 18% slip on the hood. PTFE 42 mph and 23 rev/s, about 31% slip. Slick hood: about 10% faster, about 10% less spin. [M] CD 368912/78
- **Filmed at 1,000 fps** (2021, metal wheel): in a good shooter the ball slips first, then grips and leaves locked to wheel speed. If it never locks, small wear changes in the ball give wildly different exit speeds. [M] CD 511326/16. So wrap and grip buy consistency, not just speed.
- **Choice for this hood:** smooth polycarb or HDPE first, long wrap (100+ deg). Keep PTFE and thin foam liners as test pieces. 2910 put Teflon on its backing boards (binder, via `shooter_rollers.md`), others use grippy backing. Both work, but not mixed on one hood.
- **Squeeze used on 5.9 in Fuel:** .625 + .25 soft (694), .75 raised to .9 (CD 518722/8), .8 drum and .4 feeder (2910, /83), about 1 in (CD 518722/16). 4481 went the other way, 20 mm to 10 mm, with more MOI, because heavy squeeze caused the rpm drop (CD 507296/520). 2020 7 in ball: 1 to 2.5 in seen working, 1.5 one mentor's favorite (CD 385380/4).
- **Foam changes during an event.** A team at .615 in squeeze saw 2 to 3 m/s of change between hard and worn balls. A team at 1 in needed about 3% rpm for heat and humidity. Another trims up to 100 rpm (8 to 10%) as wheels wear. [M] CD 518722. **That is as big as our whole 12 ft tolerance**, so the driver station needs a speed trim.
- **Contact width on a football [C].** The Seed tapers, so squeeze only touches the middle: +-2.2 in at .6, +-2.5 at .8, +-2.8 at 1.0. The mockup's outer wheels (y = 2.8 to 4.4) touch nothing. Drum, or wheels packed inside |y| < 2.8.
- **Backspin [C]:** about 1,300 rpm at 9 m/s, around the long axis. That is the stable minimum-inertia axis, so a square launch should stay square. A yawed one will wobble. [G]
- **Football data:** none found from FRC. Throwing machines use two angled wheels for a spiral (CD 509619), which this box cannot do. **Exit ratio, squeeze and yaw all need a one-day plywood test.**
- **Team 95, 2024 Note tests:** varied wheel layout over six setups. Setups with more wheels, speed and inertia beat the light ones. Rings, so do not copy the numbers. CD 442176/191

## 4. Hood robustness

**What broke**
- 254's pit crew list, 2026: hoods and anything raised "saw a lot of damage" when robots passed under or into the trench. CD 520595. Another team had its hood sheared by the trench and replaced plates (CD 519922/41). One hood broke when the robot was tipped back upright (CD 518382/23).
- 2022: hood on a cantilever, driven on one side: "almost no rigidity" and lots of backlash. CD 407682/1
- NEO 550 cooked holding a hood up (CD 518360/1). Reply: add a second rack, and shim sloppy churro.
- So the killers are **top and front hits while raised**, one-sided drive, and flex. I found no report of a hood lost to a bumper-height side hit.

**What worked**
- Aluminum pins riding in tracks cut in the side plates (2767 style, 2020 to 2022): backlash "effectively non existent", ran two seasons. CD 516426/7
- 1768: 20DP rack made of a 1/4 printed segment between two 1/16 aluminum plates, no tooth failures. CD 525192/17
- 900: 10DP sector at 100:1, .001 shim stock on hex gears cut the backlash. CD 511177/6. 6328 also uses 10DP because it is tougher. CD 509595/127
- 2910 in 2022 hung climber hooks on its hood (CD 518552/24), so a hood can be structural.
- Forum advice is 200 to 400:1 so recoil cannot backdrive it. Built robots sit at 58 to 141:1.

**Exposure here [C].** Hood is 6.0 in off center. The bumper face is 17.9 in out and 7 in tall. A side hit has to reach 12 in past our bumper, above it. **The rear is the real risk:** the hood sheet is only 3.8 in inside the rear bumper face. Up at 12 deg, 83% of the sector is outside the plate outline and the robot is 20.1 in tall. At 68 deg it is 29% and 15.4 in.

**Faults in the current mockup [C], checked against `layout.py`**
- **The hood pinion shaft runs through the Seed path.** It sits 4.75 in from the drum axis at polar 246 deg and spans the full width. The Seed's center passes at 4.53 in, from 254 to 188 deg. Every shot would hit it.
- **The hood sheet cuts through the box plates** at every hood angle: sheet to y = +-5.85, plates at 5.50 to 5.75, same radius.
- The arms (5.85 to 6.04) hang outside the plates, where a hit lands.

**Recommended pattern**
1. **Hood inside the plates.** 1/4 in 7075 (or 6061) arms at |y| = 5.17 to 5.42. Leaves 10.3 in for a 9.75 in Seed. 1/16 UHMW tape on the outer faces so a bent plate slides instead of binding. The fixed back plate blocks the arms from reaching the sheet between 188 and 254 deg, so join arms to sheet only in the leading 28 deg, at the lip tube and a second tube.
2. **No hub on the flywheel shaft.** Two 5/8 or 3/4 OD bearings per side on 3/8 shoulder bolts, in arc slots centered on the drum axis at about 6.4 in radius, 30 deg apart (3.4 in). Slot = bearing + .005 to .010, which is about .15 deg of play. This also keeps shaft vibration out of the hood.
3. Plates 1/4 in 6061. Extend the arc from 176 to about 156 deg so the slots fit. Plate top lands at 15.4 in, equal to the stow height.
4. **Tie tubes.** Plates alone move about .32 in per 100 lbf of side load at the top. Tied there, about .04. [C] One 3/4 or 1 in tube just ahead of the drum at about (-3.0, 13.2), plus the 2x2 rear tie. It clears the Seed by 1.1 in at 12 deg, the kicker by 1.2 and the drum by .5. No room exists behind the hood.
5. **Hood is its own box:** lip tube 3/4 x 1/16 aluminum, second tube 28 deg back, 3/32 or 1/8 polycarb sheet riveted every 1.5 in along both. Sheet bends and returns, arms carry load.
6. **Sector both sides, 10DP, 1/4 in, steel pinions.** About 450 lbf per side at 6061 yield, 2x a 20DP tooth. [C] Each pinion sits on a **short stub through its plate**. The shaft that ties left to right crosses **below the lane floor** and drives both stubs by equal belts or gears.
7. **Hard stops in the plates,** both ends, both sides: 3/8 steel pin with urethane. Hits go hood to plate, not through teeth.
8. **Fuse.** Recoil is small, about 13 lb-in average, 40 peak [C, peak factor G]. X44 at 102:1 and 40 A holds about 425 lb-in, or 56 lbf at the lip. In a fast hit the rotor behind 102:1 looks several times heavier than the hood, so it acts locked. Keep the 9 mm belt stage upstream as the slipping part, and re-zero on the hard stop.
9. **Stow at 68 deg by default.** Raise only when aiming. This is the cheapest protection of all.
10. 1/8 aluminum outer cover on standoffs over belt and disc at y = 7.4. It is a finger guard and takes a hit.

## 5. Belts

Kraken X60 with FOC: .0194 N-m/A (CD 514242/15). 80 A = 13.7 lb-in, 120 A = 20.6. Gates asks for a service factor of 1.5 to 2.

| Rated torque, lb-in [R2] | 3,600 rpm | 5,000 rpm | 80 A x 1.5 = 20.6 | 120 A x 1.5 = 30.9 |
|---|---|---|---|---|
| HTD 5M, 9 mm, 18T | 12.7 | 11.6 | **fails** (under 13.7 even with no factor) | fails |
| HTD 5M, 9 mm, 24T | 17.6 | 15.9 | short | fails |
| HTD 5M, 15 mm, 18T | 24.0 | 21.9 | OK | fails |
| **HTD 5M, 15 mm, 24T** | **33.3** | **30.1** | **OK** | OK, at the limit |
| GT3 5MGT, 9 mm, 18T | 28.7 | 26.5 | OK | short |
| GT3 5MGT, 15 mm, 24T | 90 | 85 | OK | OK |

- Gates ratings are for industrial life. FRC belts run hours at partial load, so 9 mm 18T often survives. It is not what I would sign off for the flywheel.
- Width factors: HTD 9 mm = 1.00, 15 mm = 1.89. GT3 15 mm = 1.00, 9 mm = .54. GT3 needs GT3 pulleys. WCP's GT2/GT3 parts are 3 mm pitch. [R2, R4]
- Teeth in mesh: 6+ full rating, 5 = .8, 4 = .6, 3 = .4, 2 = redesign. [R2] HTD 5M tables start at 14T. Another maker wants 16T minimum, 20T if the belt bends backward. [R6]
- **Conflict with `shooter_rollers.md`:** 12T motor pulleys on kicker and roller drives. 12T is below the Gates table and has 5.8 teeth in mesh. About 12 lb-in at 15 mm [C, extrapolated] against 13.7 from the X60 at 80 A. A jam will skip it. Use **18T:36T**, or limit that motor to 40 A.
- Failures seen: racks and intakes driven by belts lost teeth or slipped on hits, and 254 and 4414 both moved to gears there (CD 520595, 519602/103). 254 also saw MK4i module belts fail repeatedly.
- Low speed and high load, no center reduction. High speed and low load, go short to cut drag. CD 386702/10. WCP's numbers are rule 15. [R4]
- **Same-direction rollers:** plain loops, one per pair, staggered on alternate sides. **Opposite direction:** gear pair or double-sided belt with 20T+ on the back side. Avoid crossed toothed belts. [G]
- Flanges: one pulley both sides, or both on opposite sides. [R2]

## 6. Intake and lane

- **2x drive speed** for a single roller on top, since the ball rolls in at half roller speed. 254 used it in 2026. Top and bottom driven: about 1 to 1.5x is enough. CD 516252/176, 449657/8, /9
- 254 also geared too fast, drew too much current and had to regear mid-season. Start from a proven ratio and keep pulley swaps easy. /176
- **Fixed entry speed matters.** Added guides reduced entry scatter (4481). If the Seed is still gripped by the kicker when the drum takes it, the two fight. Match kicker surface to 70 to 100% of roll-in speed. [G on the number]
- **Oblong pieces.** 341 on Coral: "remove all stable positions" except the one you want. They used ramps, a shaped edge and passive vertical rollers. [M] CD 500739/36
- **Risk here [C]:** flat rollers touch the Seed only within +-2.2 in, so nothing holds it broadside. The 11 in box does not either, because a turned Seed is narrower, not wider. Drag on one end spins it. Fix to prototype: stepped lane rollers, +.8 to +1.2 in diameter at |y| = 2.5 to 3, so each end is cradled. Low-friction side guides, no rubber on them.
- Never leave a gap between rollers where a Seed can rest untouched. Contact pitch 4 in on a 5.65 in piece is fine.
- **Hits.** 2102 bent a 7/8 x 1/16 dead axle about 15 deg on a robot corner, through the roller. CD 468927/3. A 25 in long, 2 in roller bent head-on, and that team carried a dozen spares. CD 457743/4. 254's list: bent bars, destroyed rollers, cracked side plates.
- **Our fixed roller R1 [C]:** it is 1 in behind the frame line in a 19 in gap, so a corner can reach it. 1.0 x .065 4130 yields near 600 lbf at midspan if pinned, 1,200 if clamped. **1.0 x .120 wall gives about 900 / 1,800** for .8 lb more. Clamp the ends, and make it a two-bolt swap.
- Printed roller hubs: 2910 broke a drive pulley and moved to aluminum hubs. /118

## 7. Latched hooks

- **Best precedent: 846, 2022.** Hooks stow on a light over-center latch. The gas springs that deploy the hook also hold the latch shut. The climber's first rotation pops it. No extra actuator. [M] CD 406008/18
- 95, 2022: surgical tubing too close to the pivot had too little lever arm to deploy. CD 398263/142. 4481, 2025: first latch did not swing out far enough and the printed pin was expected to fail. CD 472303/440
- I found no measured latch failure rates.
- **Problem with the current plan:** the hood trips the hooks at 74 deg, just past its 68 deg stow. Gravity and any top hit push the hood that way, so a hit can deploy the hooks mid-match. [C, G]
- **Better:** trip at the **other** end, about 6 deg, past the 12 deg shooting limit, through a short steel cable. Gravity and top hits work against it. If the height limit forbids raising the hood at the end, use a servo or solenoid pin.
- Pin both arms to the 3/4 axle and use **one** latch, so one arm cannot deploy alone.
- Latch: 1/4 in hardened pin, sear with 5 to 10 deg of hook-in. Size for 20 g: about 290 lb-in on one arm, or 95 lbf at 3 in radius, 190 for two. [C, 20 g is G]
- Deploy torque at least 2x gravity and friction through the full swing. Gravity is about 14 lb-in per arm. [C] Test 50 releases, 10 of them after hitting the frame with a mallet.

## 8. Test before trusting this
1. Plywood shooter with adjustable squeeze (.5 to 1.0) and three hood liners, 20 shots each, 240+ fps. Gives exit ratio, spread, yaw.
2. Roll 30 Seeds through flat and stepped lane rollers. Count the turned ones.
3. Rotor spin sweep. 4. Hood drop and rear shove at 60 and 100 lbf.

## Sources
CD links are `https://www.chiefdelphi.com/t/<thread>/<post>`, for example https://www.chiefdelphi.com/t/516325/100. Threads read: 516325, 509595, 517020, 514242, 514284, 515665, 515130, 511634, 518722, 520595, 516252, 519602, 526408, 507296, 511326, 394940, 368912, 442176, 516426, 407682, 512064, 512512, 518360, 519922, 525192, 511177, 386702, 449657, 468927, 457743, 500739, 406008, 398263, 472303, 509619, 510269, 505086, 385380. Single search excerpts only: 406019, 518552.
- R1 https://www.revrobotics.com/blog/neo-vortex-shaft-runout-issue/
- R2 Gates Light Power & Precision manual: https://www.maxiparts.com.au/Documents/Supplier/Gates/light-power-and-precision-manual.pdf (5M HTD and 5MGT torque tables, mesh factors, runout)
- R3 Blair Robotics, Flywheel Shot Analysis, 2026: https://robot.mbhs.edu/media/whitepapers/2026/flywheel-calculations-latest.pdf
- R4 https://docs.wcproducts.com/frc-build-system/belts-chain-and-gears/belts-and-pulleys
- R5 https://vibromera.eu/?p=130 (search excerpt) · R6 https://www.tyma.eu/pdf/elatech-htd-5m-timing-belts.pdf (search excerpt)
