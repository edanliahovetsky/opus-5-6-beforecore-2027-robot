# Shooter, rollers and power transmission: decisions for the final CAD

Research date 2026-12-21. Inches, pounds, unless noted. Coordinates and axis names (FW, KICK, L1, L2, R1, R2, M_F, M_K, M_R) are from `mockup/layout.py`.
**[S]** = read directly in the linked source. **[C]** = calculated here. **[U]** = unverified, check before relying on it.

## 1. Decisions

| Item | Decision | Why |
|---|---|---|
| Flywheel | **One 4.0 OD x 1/16 wall 6061 drum, 11 long, wrapped in Cat Tongue grip tape** | Same construction as 581 and 6328. Removes the gap the four wheels leave at the Seed's fattest point |
| Inertia | **Two 5.0 OD x 1/4 steel discs on the drum shaft, outside the plates** | 254, 2910, 6328 and 581 all add steel or brass. 359 measured worse spread without it. No extra axis needed at our fire rate |
| Flywheel drive | 2x Kraken X60, 24T to 30T HTD 5M, 15 mm (1.25:1) | 9 m/s exit needs about 3,400 drum rpm, which is 73% of motor free speed |
| Diameter | **Stay at 4** | 5 or 6 pushes the hood 0.5 to 1.0 further out, and the back plate is already 0.1 inside the frame |
| All four small rollers | **2.0 OD x 1/16 wall tube + 1/16 silicone 45A, 2.12 finished**, one common hub | 6328, 2056, 2910 and 581 all run 2 in rollers. One tube, one sleeve, one hub to spare |
| Intake roller R1 | Dead axle, 1.0 OD x .065 wall 4130, tied through both mouth plates | It is the only front tie, so it needs the steel |
| Centering roller R2 | Live 1/2 hex, mecanum outboard, silicone sleeve in the middle | 2056 designed 2 in mecanum into its first 2026 robot to neck Fuel from four wide to two. That robot never competed, so this is a design precedent, not a proven one |
| Roller belts | HTD 5M, fixed centers, no tensioners | 254, 2056, 6328 do this. Chain only pays off with ~10 rollers (2910) |
| Hood | 10T 10DP steel pinion on a jackshaft, 85T 10DP sector each side, X44, **about 100:1 total** | Copy of 254's layout. Fits the pinion radius already in the mockup |

## 2. Flywheel evidence, 2026 REBUILT (foam ball)

| Team | Main wheel | Drive | Added inertia | Hood roller | Lanes |
|---|---|---|---|---|---|
| 254 [S1] | 3 OD x .030 wall Al tube, 45A silicone sleeve | 4x X60, 16:24 belt | 5.125 steel, 52:14 speed-up | two 2 OD x .065 Al + silicone | 4 wide |
| 2910 Re-Blitz [S2] | 4 OD Al drum | not stated in binder | brass, 6.7:1 speed-up | 1.5 OD Al | 4 wide |
| 6328 [S3] | 4 Al drum, 1:1, **Cat Tongue** at week 0 [S27] | 4x X60 | 6 steel, 2.5 lb, 2:1 speed-up | 2 OD, half drum surface speed | 2.5, then wider |
| 581 [S4] | 4 OD x 1/16 wall Al drum, **Cat Tongue** | 4x X60 | geared up to 3:1 | two 2 OD x 1/16 Al, Cat Tongue | full width |
| 4414 [S5] | 3 stealth wheels, 1:1 | 4x X44 | 1/4 copper discs + mass in wheels | 1 wheel roller, 50% surface speed | single, turret |
| 2056 [S6] | 4 Fairlane wheel on 1-1/4 Al tube | 2x X60, 28:34 GT2 3M | none added [S7] | X44 backspin kicker, 1:1 | single, turret |
| 359 [S7] | 4, later 3 wheel | 2x X60, later 3x X44 | 3 steel discs added after spread got worse | added in V2 | single, turret |

- **The split is by lane count.** Wide shooters use drums. Single-ball turrets still use wheels. We are single lane, so "top teams use drums" is not enough of a reason on its own.
- **The Seed shape is the reason.** At 0.3 in local squash the contact patch on a 9.75 x 5.65 football is about **4.5 in long** [C], centered on the fat middle. The mockup wheels sit at y = -4.4, -2.0, 0.4 and 2.8, each 1.6 wide, so there is **no rubber from y = -0.4 to +0.4**, and the outer two barely touch. The Seed can also sit 0.6 off center in the 11 in box. A drum gives the same grip at every offset.
- **581 is the closest test.** Their prototype was stacked Stealth wheels on the drum and "didn't yield the consistency we expected". The robot that followed used the taped aluminum drum. [S4] They changed other things too, so this is not a clean comparison.
- Chief Delphi advice on drums: aluminum over polycarb because it deflects less, silicone sleeve or Cat Tongue on top. [S8] One reply there says a spaced row of 4 in wheels is still valid. That is the fallback.
- **Tape over silicone for the drum only.** Our drum surface runs at 18 m/s. Tape does not grow with speed and can be changed in the pit. Both coatings are proven on foam. The stock sleeve sizes stop at 2.5 OD, so a 4 in sleeve would be a special order.
- 2022, 2020: WCP's GreyT 9.5 shooter for Infinite Recharge and Rapid React used a 4 in wheel and 1:1, 1.5:1 or 1:1.5 gears. [S9] I did not research 2024 note shooters, which squeeze a flat ring and do not transfer.

## 3. Flywheel numbers [C]

Assumes exit speed = half the surface speed (no slip, fixed back plate). Real slip on smooth polycarb can move this, so tune it on a prototype.

| Exit | Surface | 3 in rpm | **4 in rpm** | 5 in rpm | 6 in rpm |
|---|---|---|---|---|---|
| 5 m/s | 10 m/s | 2,506 | **1,880** | 1,504 | 1,253 |
| 7 m/s | 14 m/s | 3,509 | **2,632** | 2,105 | 1,754 |
| 9 m/s | 18 m/s | 4,511 | **3,384** | 2,707 | 2,256 |

X60 with FOC is 5,800 rpm free. At 1.25:1 the drum tops out at 4,640 rpm, so 9 m/s sits at 73%.

A Seed leaving at 9 m/s carries about 9 J including spin. The wheel gives up about twice that (18 J).

| Setup | Inertia, lb in2 | Speed lost per 9 m/s shot, no motor help |
|---|---|---|
| Bare drum | 4.4 | 11.8% |
| Drum + two WCP 4 in stainless wheels | 9.8 | 5.1% |
| **Drum + two 5.0 x 1/4 steel discs** | **13.1** | **3.8%** |
| Drum + two 5.0 x 3/8 steel discs | 17.5 | 2.8% |

Two X60s at 80 A each put back 18 J in roughly 15 ms, so the disc only has to cover the contact itself. Spin-up from rest is about 0.35 s. A second geared-up flywheel axis is for 24 to 34 balls/s machines.

Compression: 6328 settled on about **0.9** at the hood roller and saw more wheel slowdown above that [S10]. 4414 runs 0.8 to 0.9 on the hood backing [S5]. The mockup has 0.6. **Make the back plate and hood radius shimmable from 0.5 to 1.0.** Foam footballs are not Fuel, so only a test settles it.
Feed: 6328 calls a constant entry speed from the kicker "one of the most impactful things most teams overlook" [S10]. The kicker needs velocity control.
Back plate: 2910 put Teflon on its backing boards and got better consistency [S2].

### Drum build for CAD
- Tube 4.000 OD x 3.875 ID x 11.0, 0.83 lb. Two CNC 6061 plug hubs, 3.870 OD, 3/8 thick, 1/2 hex bore, 6x #10-32 radial, ~0.28 lb each after pocketing [C]. Print or CNC, no COTS 4 in hub found.
- 2910's assembly method: fit hub 1, transfer its hole positions to the tube, drill, screw, slide in the hex shaft, then use the shaft to clock hub 2. [S11]
- Shaft: 1/2 ThunderHex through both hubs. Bearings WCP-0785 flanged, 13.75 mm ID x 1.125 OD x .313 wide. [S9]
- Discs: 5.0 OD x 1/4 steel, hex or bolt-on hub, 1.39 lb each, laser cut. Mount beyond the plates and cover with a guard.
- Total rotating set about 4.5 lb with shaft, against 4.8 lb for the mockup's wheels, shaft and discs. No weight penalty.

## 4. Rollers

| Team | Rollers |
|---|---|
| 254 [S1] | Intake 3 OD thin Al + 1/16 45A silicone, 2 upper roller, 12:30 and 12:18. Feeder three 1.25 OD Al + .065 silicone, 14:20, mixed dead and live axles |
| 6328 [S3] | Intake 2 OD x 1/16 **polycarb**, 2:1, 2x X60. Indexer 1.5 OD x 1/16 polycarb + WCP silicone. Kicker 2.5, 1:1 X60 |
| 2056 [S6] | Intake two 2 polycarb + WCP silicone, 12:30 HTD. Floor 1.5 polycarb + WCP silicone. Shooter feed dual 2 stealth |
| 2910 [S2] | Intake 2 OD main + two 1.25 OD dead axle. Wall raised from .063 to **.083** on the lower one after failures |
| 581 [S4] | Intake 3 and 2 polycarb, Cat Tongue, dead axle, 1:2. Feeder three 1.5 OD x 1/16 Al + silicone. **Aluminum hex adapters inside printed hubs** |
| 4414 [S5] | Printed hubs with steel shear pins and aluminum shear tubes |

No team above used carbon for a driven gripping roller. 254 uses 1 OD carbon tubes on 3/8 bearings to hold floor-belt pulleys.

| Roller | Tube | Axle | Hub | Drive |
|---|---|---|---|---|
| R1 intake, 17.3 long | 2.0 OD x 1/16 **polycarb**, 0.28 lb (survives hits) | Dead, 1.0 x .065 wall 4130, 1.0 lb, tapped 3/8-16 end plugs | Two 6805-2RS bearings (25 x 37 x 7 mm), axle turned to 25 mm at the seats | 24T HTD pulley built into one hub |
| R2 centering, 17.3 long | 9 in center section 2.0 OD, mecanum both sides | Live 1/2 hex | Common hub | 24T hex pulleys |
| L1, L2 lane, 10.6 long | 2.0 OD x 1/16 **aluminum**, 0.39 lb | Live 1/2 hex. L1 shaft runs on to the +y mouth plate | Common hub | 24T hex pulleys |
| KICK, 10.6 long | Same as lane | Live 1/2 hex | Common hub | 24T hex pulley |

- **Finished OD is 2.12, not 2.0.** The 1.875 ID sleeve stretches over a 2.0 tube and thins slightly [C]. Set `ROLL = 1.06` or lift the axes 0.06.
- Common hub: 1.870 OD, 1/2 hex bore, 4x #10-32 radial, printed nylon-carbon with an aluminum hex insert as 581 does. No COTS hub for 1.875 ID was verified.
- COTS fallback for lane rollers: 1.25 OD x 1.125 ID tube, 1.36 finished, on WCP stub hubs. All parts are in the table below. Lane axes would drop 0.32.
- Handedness: both mecanum banks must push the Seed inward **on the underside of the roller**. Check this in CAD, the hands are easy to swap.

## 5. COTS parts

| Part | Vendor, PN | Dimensions | lb | Price |
|---|---|---|---|---|
| Kraken X60 | WCP-0940 [S12] | 2.37 dia (2.50 over wire bump) x 2.96 long | 1.2 | [U] |
| Kraken X44 | WCP-0941 [S13] | 1.73 dia (1.866 over bump) x 2.96 long | 0.75 | [U] |
| 12T HTD 5M motor pulley, SplineXS | WCP-1017 (9 mm), WCP-1018 (15 mm) [S14] | PD .752 | [U] | [U] |
| 24T HTD 5M motor pulley, SplineXS | WCP, PN [U], size listed [S15] | PD 1.504, 9 or 15 mm | [U] | [U] |
| 24T, 30T, 36T HTD pulley, 1/2 hex | WCP, PN [U], sizes listed [S15] | PD 1.504, 1.880, 2.256 | [U] | [U] |
| 16T GT2 motor pulley, SplineXS | WCP-1178 (9 mm), WCP-1179 (15 mm) [S14] | PD .602 | [U] | [U] |
| 10T 20DP motor pinion | WCP-1008 [S14] | cut on 12T center distance | [U] | [U] |
| 10T 10DP motor pinion | WCP-1005 [S14] | PD 1.000 | [U] | [U] |
| Vector intake wheel 2 in | WCP-0353 left, WCP-0354 right [S16] | 2.0 OD, 1/2 hex, width [U] | .090 | $11.49 |
| HD mecanum vectored wheel | AndyMark am-4418L, am-4418R [S17] | 2.25 OD, 1/2 hex | .22 | from $24 |
| Silicone sleeve 1/16 wall, 45A, 47 long | WCP-1261 .75 OD, WCP-1262 1.0 OD, WCP-1263 1.25 OD [S18] | 1.5, 2.0, 2.5 OD also sold [S19], PN [U] | [U] | $13.99 (small sizes) |
| Cat Tongue grip sheet | WCP, PN [U] [S19] | **11 x 44**, so one sheet wraps our 11 in drum three times | [U] | [U] |
| 4 in stainless flywheel | WCP, PN [U] [S19] | 4.0 x .5, 1/2 hex, 2.7 lb in2 | .98 | [U] |
| 4 in brass flywheel | SDS via AndyMark [S20] | 3.95 x .75, 4.0 lb in2, **sold out** | 1.54 | $90 to $99 |
| 4 in steel flywheel | SWYFT, hub SR-HUB-01 [S21] | 4.0 x .244, 1/2 hex, 1.4 lb in2 | .565 | [U] |
| 4 in Stealth wheel (fallback) | AndyMark am-2647, 80A [S22] | 4.0 OD, 1/2 hex, 35A to 80A | [U] | $8.25 |
| Stub roller hub, 1-1/8 | WCP-1746 plain, WCP-1748 with 20T HTD pulley [S23] | for 1.125 ID tube, 2x .500 x .875 x .281 bearings | [U] | [U] |
| Stub shaft, 1/2 OD, 2-pack | WCP-1741 (1.75), WCP-1742 (2.25), WCP-1743 (2.75) [S23] | #10 clearance hole | [U] | [U] |
| Live tube roller kit | Thrifty Bot TTB-0097 [S24] | 1.125 ID x 1.25 OD tube | [U] | $12.99 |
| Dead axle kit, 24T HTD pulley | Thrifty Bot TTB-0098 [S24] | 1.125 ID tube | [U] | [U] |
| 3/4 dead axle set | REV-21-2510 tube, REV-21-2382-PK10 nuts, REV-21-2386 needle bearing [S25] | 5/8 tube ID, bearing 3/4 x 1 | [U] | [U] |

WCP, CTRE store, AndyMark and Thrifty Bot product pages returned 429, so most prices and piece weights are missing.

## 6. Belts and centers

HTD 5M for everything here. WCP suggests GT2 for motor-to-flywheel [S15], and 2056 and 1690 use GT2 3M there. The catch is WCP's only GT2 motor pulley is 16T, which is .60 PD. 2910 says pulleys must now be "substantially larger" to stop skipping with these motors [S11]. A 24T HTD is 2.5 times that size.

Centers calculated for belts WCP stocks [C]:

| Run | Pulleys, belt | Belt center | Mockup | Change |
|---|---|---|---|---|
| M_F to FW, each side | 24T:30T, 130T 15 mm | 10.136 | 10.328 | move motor .19 closer |
| M_K to KICK | 12T:24T, 110T 9 mm | 9.047 | 9.056 | none in practice |
| M_R to L2 | 12T:24T, 104T 15 mm | 8.456 | 8.466 | none in practice |
| L2 to L1, L1 to R2 | 24T:24T, 65T 9 mm | 4.035 | 4.000 | open to 4.018 |
| R2 to R1 | 24T:24T, 64T 9 mm | 3.937 | 3.862 | open to 3.920 |
| M_K jackshaft to hood pinion shaft | 18T:36T, 80T 9 mm | 5.186 | 5.191 | none, but the motor moves 1.80 off the jackshaft, section 7 |

- Subtract .000 to .003 on motor stages and .015 to .020 on roller runs (WCP) [S15]. 6328 went .030 under on ten rollers to cut drag [S3]. The roller rows above already include that.
- Surface speed: rollers turn 2,900 rpm free, 27 ft/s at 2.12 OD, so a Seed rolls in at about 13 ft/s. Teams in section 4 sit between 20 and 30 ft/s [C]. Go to 15T if pickup at full drive speed matters.
- **Chain:** 2910 found chain has clearly less drag across a 10-roller floor, and also said it behaves badly at high speed. Not for the drum. We have three short runs.

**Clashes to fix in the CAD:**
1. Two 9 mm belts (.354 each) do not fit in the .55 gap between the R1 and R2 roller ends (8.65) and the mouth plate (9.2). Shorten both rollers about 0.4 on the drive side.
2. Kraken shafts are only 1.25 long, ending near y = 6.75. A 15 mm flywheel pulley must sit against the plate, so the flywheel and hood belts cannot share that side at the current offsets. They cross in side view.
3. Motor cans need the bump radius, X60 1.25 and X44 .933. The mockup uses 1.18 and .87.

## 7. Hood

| Team | Motor | Total ratio | Gear |
|---|---|---|---|
| 254 [S1] | 1 X44 | 141:1 | 10T 10DP on a jackshaft, sector both sides, CANcoder geared off the 10T |
| 581 [S4] | 1 X44 | 120:1 | |
| 4414 [S5] | 1 X44 | 85.3:1 | 20DP sector, two layers of 1/8 7075 |
| 2056 [S6] | 1 X44 | 77.5:1 | 8:40, then 10:155 |

- **The mockup has only the sector stage plus a 1:1 belt, 8.5:1. That is about ten times too little.**
- Fix: 10T:60T 20DP gears at the motor (6:1, 1.80 centers), 18T:36T belt (2:1), 10T:85T sector (8.5:1) = **102:1**. The 56 degree sweep takes about 0.2 s [C].
- Geometry already fits. 10T 10DP pitch radius .5 plus 85T pitch radius 4.25 = 4.75, the pinion radius in `layout.py`.
- Pinion: WCP sells a 4140 steel 10T 10DP made to drive team-cut 10DP gears [S26], hex-bore PN [U]. Sector: 1/4 7075, or 6061 if cut in house.

## 8. Kraken X60 and X44

| | X60 [S12] | X44 [S13] |
|---|---|---|
| Mounting | 11x #10-32, 2.000 bolt circle, 30 deg apart, .250 deep | 11x #10-32, 1.375 bolt circle, 30 deg apart, .250 deep |
| Pilot | 3/4 dia x .1875 | same |
| Shaft | SplineXS, 8 mm OD x 1.250, 15T module 0.5, 30 deg, #10-32 tapped end | same |
| Free speed, trap / FOC | 6,000 / 5,800 rpm | 7,758 / 7,368 rpm |
| Stall torque, trap / FOC | 7.09 / 9.37 Nm | 4.11 / 5.01 Nm |
| Peak power, trap / FOC | 1,108 / 1,405 W | 835 / 966 W |
| Stall current, trap / FOC | 366 / 483 A | 279 / 329 A |

X44 jobs in 2026: swerve steering (2910, 581, 6328), hood (254, 2910 Blitz, 581, 4414, 2056), intake deploy (254, 581, 2056), turret (2056, 4414), light feeders (2056). X60 jobs: drive, intake rollers, drums. **Our split already matches: X60 on drive, drum and rollers. X44 on steering, hood and kicker.** Our X44 weight in the mockup (1.0) can drop to 0.75 plus hardware.

## 9. Open items
- Prototype first: 4 in drum, Seed, back plate gap at 0.5 to 1.0 squash, measure exit speed against rpm. The half-speed rule and the grip of tape on this foam are both assumptions.
- 1678 and 1323 published nothing I could reach. Seen only through teams that credit 1678.

## Sources
- S1 254 binder https://media.team254.com/2026/12/c0cb3d22-2026-technical-binder.pdf (p.13 to 17)
- S2 2910 Re-Blitz binder https://drive.google.com/file/d/1r-6zR4afbr_BpeZfWwcM5XL1N74FjScI/view (p.10)
- S3 6328 binder https://drive.google.com/file/d/1jdVGivUltPaQ3_wGDXRlkQZBLpTBDL2V/view (p.9)
- S4 581 https://www.chiefdelphi.com/t/581-blazing-bulldogs-2026-cad-and-code-release/521762
- S5 4414 binder https://2026.team4414.com/ · S6 2056 binder https://2056.ca/wp-content/uploads/2026/10/OPR26-B-2056-Technical-Binder.pdf (p.14)
- S7 359, also the source for 2056 adding no mass https://www.chiefdelphi.com/t/team-359-hawaiian-kids-2026-cad-release-q-a/521575
- S8 https://www.chiefdelphi.com/t/full-width-drum-shooter-using-what-materials/519644
- S9 https://docs.wcproducts.com/welcome/greyt/greyt-shooter-9.5/overview-and-features (and its ratio-options, individual-components pages)
- S10 https://www.chiefdelphi.com/t/frc-6328-mechanical-advantage-2026-build-thread/509595/250 · S11 https://www.chiefdelphi.com/t/2910-cad-and-tech-binder-release-2026/521705 (posts 25, 70)
- S12, S13 https://docs.wcproducts.com/welcome/electronics/kraken-x60/kraken-x60-motor/overview-and-features (X44: same path with x44)
- S14 https://docs.wcproducts.com/welcome/electronics/kraken-x60/accessories/splinexs-bore · S15 https://docs.wcproducts.com/welcome/frc-build-system/belts-chain-and-gears/belts-and-pulleys
- S16 https://store.ctr-electronics.com/products/plastic-vector-intake-wheels (search excerpt) · S17 https://andymark.com/products/2-25-in-hd-mecanum-vectored-intake-wheel (search excerpt)
- S18 https://store.ctr-electronics.com/products/silicone-tubing-47-length-45a (search excerpt) · S19 https://docs.wcproducts.com/welcome/frc-build-system/wheels-and-hubs/roller-and-shooter-systems
- S20 https://andymark.com/products/sds-4-in-brass-flywheel (search excerpt) · S21 https://swyftrobotics.com/motion/steel-flywheels · S22 https://www.andymark.com/product-p/am-2647.htm (search excerpt)
- S23 https://docs.wcproducts.com/welcome/system-and-structure/wcp-stub-rollers/general-info/individual-components · S24 https://www.thethriftybot.com/products/thrifty-dead-axle-tube-roller-kit (search excerpt)
- S27 https://www.chiefdelphi.com/t/frc-6328-mechanical-advantage-2026-build-thread/509595/395
- S25 https://docs.revrobotics.com/ion-build-system/motion/tubes-bushings-axles · S26 https://docs.wcproducts.com/welcome/frc-build-system/belts-chain-and-gears/gears
