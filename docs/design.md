# OPUS: why it is built this way

A low swerve robot for BeforeCore. It collects Seeds through a gap in its front bumper, carries two in line, shoots them over the same end, and hangs on the Barn with two spring-loaded hooks.
Full evidence with sources: [shooter and rollers](../research/shooter_rollers.md), [dynamics and failures](../research/dynamics.md), [chassis and bumpers](../research/chassis_bumpers.md), [electrical](../research/electrical.md). All dimensions: [robot/params.py](../robot/params.py).

## Strategy
- One robot holds at most two Seeds (G408), so points come from **short cycles**, not storage.
- A Silo pays 11 points for about 10 to 12 Seeds, 22 in auto. Its opening is 24 in wide at 57 in high, a big target. Seeds then fall out in front of it, which refills the same cycle.
- The robot shoots the way it collects, so it never turns around at the Silo.
- The Barn climb is worth 10 points and costs about 6 lb and no motor.

## Every decision, re-checked against real teams
| Decision | What top teams showed | What we did |
|---|---|---|
| Drum or wheels | 254, 2910, 6328 and 581 ran wide 4 in class drums on foam in 2026. 581 dropped stacked wheels for a taped drum because the wheels were not consistent. | One 4 in aluminum drum with Cat Tongue tape. A football touches it over about 4.5 in, and a row of wheels leaves a gap exactly there. |
| Flywheel inertia | 359 measured worse spread without added mass. 254 and 6328 add steel. | Two 5 in steel discs on the drum shaft, target 13 to 15 lb-in2. A 9 m/s shot costs under 4% speed. |
| Vibration | Runout and shafts located on hex flats were the usual causes in 2026. | Shaft located on round, bearings close to the drum, balance the finished rotor, critical speed at least twice running speed. |
| Hood | Hoods broke when hit from above or driven from one side. Track-guided hoods ran two seasons with almost no play. | Hood sits **inside** the side plates on bearings in arc slots, geared on both sides through one cross shaft, about 99:1. Stowed whenever it is not aiming. Urethane stops in the plates take hits, not the teeth. |
| Side plates | 1/4 in plates alone move about 0.3 in per 100 lb at the top. | A tie tube ahead of the drum cuts that to about 0.04. |
| Rollers | 254, 6328, 2056, 581 and 2910 use 1.5 to 3 in tubes with silicone. | One 2 in tube, sleeve and hub design everywhere. Polycarb at the intake because it survives hits, aluminum in the lane. |
| Turning the football broadside | Vectored wheels have centered pieces since 2020. Team 341's rule for odd shapes: remove every stable position but one. | Vectored wheels on the second roller, then a pair of 3 in flex wheels on each lane roller that hold the Seed by its shoulders. |
| Holding two Seeds | The usual indexer fault is a belted roller pair that keeps scrubbing the first piece while the second loads. | Two stages, a motor each. The intake stage (three front rollers) runs on a Kraken X60. The hold stage (last lane roller and kicker) runs on an X44 and stops as soon as the first Seed is in its pocket. The second Seed parks half an inch behind and never reaches the hold rollers. |
| Front axle | 2102 bent a 7/8 x 1/16 axle on a robot corner. | 1.0 x 0.120 wall 4130, clamped both ends, changed with two bolts. It is the only front tie, so no bar is needed under the bumper gap. |
| Belts | A 12 tooth 9 mm belt pulley is below the Gates tables at our load. | 15 mm, 24 tooth or larger on the drum. 15 mm, 18 tooth on the rollers. Fixed centers from real belt lengths, no tensioners. |
| Swerve | 2056, 2910 and 1690 all moved to the R1 ratio in 2026. | MK5n R1, Kraken X60 drive, X44 steer. |
| Bumpers | 1745 runs Southco slam latches, 4414 runs tapered cones. | One C-shaped piece per color: eight cones take side loads, four latches hold it down, one cord per side releases it. |
| Electronics | 111, 112, 4786 and 7840 mount power distribution upside down. Hook-and-loop covers fell off, exposed latches snagged. | PDP 2.0 upside down behind one clear 0.118 in polycarbonate cover on ten captive quarter-turns. Turn ten fasteners and it drops straight off, with nothing else in the way. The frame does not need it: a riveted ring pan and center keel carry the load. Controller, radio, main breaker and signal light stay upright and visible, as the rules ask. |
| Hook release | 846 used one light latch and no extra actuator in 2022. | One latch on the shared axle. The hood pulls it at 6 degrees, below every shooting angle, so gravity and hits from above push the other way. |

## Numbers from the finished model
Calculated from the CAD and hand formulas. Nothing here has been measured on hardware.

| Item | Value | Compare with |
|---|---|---|
| Weight | 91.7 lb bare, 113.7 lb with bumpers and battery | 115 lb and 135 lb limits |
| Center of mass | 5.1 in above the carpet, robot ready to drive | tips sideways on flat floor at 2.3 g |
| Drum inertia | 13.9 lb-in2 with both discs | target 13 to 15 |
| Hood holding torque | 13.7 lb-in at the joint, worst angle | motor can hold about 33 times that |
| Climb, hooks holding 2x the robot | arm plate safety factor 18, axle 24, bushings 10 | 1 is failure |
| Latch in a 20 g hit | 595 lb on the roller, safety factor 1.6 | lowest in a hit |
| Deploy springs, stowed | safety factor 1.3 | lowest on the robot, custom part |
| Moving clearances | no overlaps over the full travel of every joint, Seed path and cover removal included | `python -m robot.interference` |
| Two Seeds held | first Seed 2.7 in from the nearest turning roller, second Seed 1.5 in from the hold rollers | `python -m robot.export --no-step` |
| Pan with its center open | racks at most 0.0033 in under 100 lb. Center bay is about 29% as stiff as with the old closed pan | hand frame model |
| Wiring | 58 runs, about 104 ft, no wire through a part | `python -m robot.wiring` |

Reproduce with `python -m analysis.climb` and `python -m analysis.hooks`.

## Rule readings used
- Thread update of Oct 18 first, then 2027 previews and the 2026 manual, then the strictest reasonable reading.
- The gap in the front bumper is allowed under 2026 R401 with at least 5 in of bumper on each side of both corners. BeforeCore's own bumper section is missing, so **this is the largest rules risk**. If gaps were banned, the intake would need to reach over the bumper.
- The hooks stay inside the frame until the hood trips them, and reach about 22 in past it, under the 30 in limit.
- Systemcore is the 2027 controller. Its parts and rules can still change.

## Not proven, test these first
1. Shot speed, squeeze and spread with a real foam football. The model assumes exit speed is 45% of drum surface speed. Back plate and hood liner can be shimmed from 0.5 to 1.0 in of squeeze.
2. Whether shoulder wheels keep Seeds broadside. Roll 30 through and count.
3. Cones and slam latches together. Each is proven, the pair is not.
4. Fifty hook releases, ten of them after hitting the frame with a mallet, then climbs on a slick ramp.
