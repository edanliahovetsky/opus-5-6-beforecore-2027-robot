# Electrical and controls research, robot v2
Researched 2026-12-21 from public sources only. Inches and pounds. Frame coordinates match `mockup/layout.py` (x forward, y left, z up from carpet).
**U** = unverified (not confirmed in a primary source). **D** = my design choice or estimate, not a sourced fact. The 2027 game manual is not out, so rule numbers are 2026 rules plus the two official 2027 preview posts.

## 1. Decisions
| Item | Pick | Why |
|---|---|---|
| Controller | Limelight Systemcore 4 GB | Only legal 2027 main controller [1] |
| Power distribution | CTRE PDP 2.0, inverted | 1.70 tall with breakers in, so it fits the 2.0 rail height. Input lugs can leave sideways. PDH input wires leave the short end and need about 1.4 more length |
| Electronics layout | Two-sided "brain plate" on top of the rails, left bay | PD hangs under it, serviced through a flush bottom cover. Controller, radio and RSL stay upright on top |
| Radio | VH-109 V2 | New 2027 radio, 4 gigabit ports, about 20 C cooler than V1 [6][7] |
| Main leads | 4 AWG, SB120 | 1.5 mOhm loop vs 2.4 for 6 AWG (D, estimated 6.2 ft) |
| CAN | CANivore for drive, Systemcore S0 for mechanisms | CANivore is legal in 2027 only as an interim. Build the harness so drive can move to S1 |
| Vision | 2x Limelight 4 on swerve housings | No coprocessor, no network switch |
| Swerve steer | Kraken X44, not X60 | SDS listing names X44 as the MK5n steer motor. Saves 1.8 lb across 4 |

### Problems in the current block model
1. **No power distribution device I could size fits the left bay as drawn.** The bay is 7.65 (x -6.25 to 1.4) by 6.75 (y 6.75 to 13.5). The "Power distribution" block is 7.2 x 5.3, but the real parts are 8.88 (PDH), 9.25 (PDP 2.0) and 9.14 (PowerHub) long. None fits either way round. AMPD size is unverified.
2. **The battery bay has no room for its connector.** The battery is 7.13 long in the same 7.65 opening.
3. **Fix for both:** move the two outer cross rails from x 1.4-2.4 to **x 3.2-4.2**. Bays become 9.45 long. The spine ends at x 3.2, so tie the rail to it with the brain plate above and a 1/8 gusset below. Below z 4.2 the mouth plate foot must start at x 3.2, not 1.4. Above z 4.2 it is unchanged.
4. **Belts run through the spine tubes.** The flywheel, kicker, roller and hood belts sit at |y| 5.8-6.75 and their motor pulleys at z 3.0-3.3, inside the spine rails (|y| 5.75-6.75, z 2-4). Not an electrical fix, but the spine needs to move, be cut or be slotted.

## 2. Parts
### Control and power
| Part | PN | L x W x H | Mounting | lb | Source |
|---|---|---|---|---|---|
| Systemcore | FIRST Storefront, PN not listed | 5.33 x 2.81 x 1.11 (135.5 x 71.5 x 28.1 mm) | 4x dia 4.5 mm on 128.0 x 64.0 mm (5.039 x 2.520), measured from the vendor STEP | 0.475 (alpha) | [2][3] |
| PDP 2.0 | 24-806880, WCP-1690 | 9.25 x 4.11 x 1.40, **1.70 with breakers** | 4x dia .196 on 8.750 x 3.620 | 1.20 | [4] |
| REV PDH | REV-11-1850 | 8.88 (8.94 over levers) x 4.38 x 1.56 | 4x dia .20 on 8.50 x 4.00 | 1.14 | [5] |
| Thrifty PowerHub | TTB-0375 | 9.138 x 4.611 x 1.213 (breaker height U) | #10 on 0.5 grid | 1.24 | [8] |
| AndyMark AMPD | am-5754 | U | #10 on 0.5 grid | 1.25 | [9] |
| Main breaker 120 A | CB285-120, am-0282a | 2.9 x 1.9 x 1.5 | M6 studs, hole spacing U | 0.24 | [10] |
| Battery | MK ES17-12, am-0844 | 7.13 x 2.99 x 6.57 | n/a | 12.89 | [11] |
| Radio VH-109 V2 | am-5583b, WCP-2212 | V2 size **U**. V1: 4.525 x 2.126 x 1.181 | V1 has zip-tie slots 3.031 apart and no bolt holes | 0.43 (AndyMark listing) | [6][7][12] |
| CANivore | 21-678682, WCP-1522 | 2.17 x 1.55 x 0.76 | U | 0.07 | [13] |
| CANdle | 20-676876 | 2.7 x 1.0, height U | spacers supplied | 0.10 | [14] |
| RSL | 855PB-B12ME522 | dia 1.77 x 2.83 tall | 22.5 mm panel hole | 0.09 | [15] |
| RSL alternative | am-3583 | 3.23 tall | panel stem | 0.11 | [16] |
| 40 A breaker, ATO | am-4947 (AT2 style) | n/a | not am-0288, which does not fit PDP 2.0 or PDH | 0.01 | [17] |
| 30 / 20 / 10 A breaker | am-0290 / am-0289 / am-2097 | n/a | n/a | 0.01 | [17] |

Notes
- Systemcore: 5 CAN interfaces, 6 smart I/O at 3.3 V, 2 I2C, 4 USB 3.0, gigabit Ethernet, RSL port, onboard IMU, 0.96 OLED, 5-26 V input, 40 W max. These figures are from the alpha spec sheet [2].
- Production units differ from that sheet. The Weidmuller power and CAN terminals are gone. Power enters the Micro-Fit+ bridge port and CAN uses 2-pin Molex SL [18]. The shipping photo shows ports S0-S4 and **every connector facing up** [19].
- $550, on sale from 3 Dec 2026, one in each team's kickoff kit [1][20].
- Motioncore is the FTC power and CAN board. It is not needed on this robot [18].
- New for 2027: 18-motor limit, PowerHub legal, Littelfuse 185120 legal as main breaker, COTS connectors required on motor circuits [21][22].
- PDP 2.0 has no current logging. TalonFX reports supply current per motor, so little is lost. PowerHub does log, but its page still shows a render and says it ships before kickoff, so keep it as a later swap.
### Sensors and vision
| Part | PN | Size | Mounting | lb | Source |
|---|---|---|---|---|---|
| Pigeon 2.0 | 21-737785 | 1.77 x 1.77 x 0.51 | hole spacing U | 0.067 | [23] |
| Pigeon 3.0 (pre-order) | 26-737785 | U | U | U | [24] |
| CANcoder, wired / Molex SL | 22-676768 / 26-676768 | U. Recessed inside the MK5n | in module | U | [25] |
| CANrange | 24-827871 | 1.36 x 0.71 x 1.45, 6-16 V supply | 2 holes at 1.0 | U | [26] |
| Limelight 4 | am-3833_4 | 3.154 x 1.894 x 1.160, FOV 82 x 56.2 deg | #10/M4 through, 2x M3 rear | 0.30 | [27] |
| Limelight 3G | LL3G | 3.154 x 1.894 x 1.160 | same thru-holes | 0.24 | [28] |
| ThriftyCam | TTB-0241 | U | 2x 10-32 at 2.0 | U | [29] |
| Arducam OV9281 | am-5749 | U, 70 deg HFOV | U | 0.10 | [30] |
| SWYFT OV9281 | am-5990 | U, 81 x 52 deg | clearance holes, U | 0.08 | [31] |

- Limelight 4 has no PoE input, so it needs its own 12 V circuit [27].
- Radio ports: Systemcore, two cameras, one left for tether. A third camera needs a gigabit switch.
- Camera counts seen in public 2026 code: 6328 configures 4 (one rides on its hopper), 2910's main robot config has 1 [32][33].
- AndyMark's MK5n listing says the housing has spare 10-32 holes meant for camera mounting [34].
### Motors
Kraken X60 WCP-0940: dia 2.37 (2.50 over the bump) x 2.96, 1.2 lb. Kraken X44 WCP-0941: dia 1.73 (1.87 over the bump) x 2.96, 0.75 lb [35][36]. Model the bump.

## 3. Upside-down electronics
**Who does it**
- 111 and 112 (WildStang) have done it for several years and call it a "brainpan". 111's 2025 robot had the PDH facing down behind smoked polycarb with draw latches; in 2023 they used an aluminum cover screwed into rivnuts [37].
- 4786 did it in 2025 and 2026. 7840 did it in 2025. 503 did it from about 2022. Team 27 used both sides of the plate in 2023 [37][38][39].
- Team 22 tried it in 2026 and disliked it: first-year wiring faults meant tipping the robot often [38].
**What they learned**
- Velcro covers fall off. Draw latches and bolt heads catch on field bumps. 7840 dropped its cover during a match [37][38].
- The cover needs cross-support or it flexes into the electronics [38].
- Plan wire holes and grommets in CAD, more than seems necessary, above all near the PD [37].
- Inspectors dislike hidden status lights. Several posters say to keep the radio on top and visible [37].
- Seat breakers carefully: badly inserted ones have worked loose, including at championships [39].
**Is it worth it here?** Partly. Their main reason is mechanisms burying the electronics. Our side bays are open from above except for the hook arm at y 7.6-8.5. The gain here is using both faces of one plate, which is the only way everything fits in one bay.

| Component | Invert? | Reason |
|---|---|---|
| PDP 2.0, breakers, motor leads, splices | Yes | Fits 2.0 rail height with 0.30 to spare |
| Systemcore | **No** | 1.11 body plus about 1.2 of plug (D) exceeds 2.0. Screen and LEDs should be visible |
| Radio | **No** | R708 requires visible lights. Vendor wants metal backing and 12 in clear in front [12] |
| Main breaker | **No** | R612 bars putting it behind a panel or next to moving parts |
| RSL | **No** | R709: visible from 36 in on at least one side |
| Battery | **No** | Must lift straight out |

R613 allows a covered PD as long as the team can show it at inspection.

## 4. Recommended layout (D)
All coordinates assume the outer cross rails move to x 3.2-4.2.

**Brain plate:** 1/8 5052 aluminum, x -6.2 to 4.2, y 6.25 to 14.5, z 4.00-4.125, riveted to spine, side rail and cross rail. The inner edge stays outside the roller belt (y 5.8-6.15). Notch the front inner corner for the lane guide. About 1.1 lb solid, 0.7 pocketed. Also replaces shear stiffness lost when the pan is opened.

**Below the plate, facing down**
| Item | x | y | z |
|---|---|---|---|
| PDP 2.0, lug end forward | -6.15 to 3.10 | 7.95 to 12.06 | 2.30 to 4.00 |
| Inboard wire channel | -6.2 to 3.2 | 6.75 to 7.95 | 2.1 to 4.0 |
| Outboard wire channel | -6.2 to 3.2 | 12.06 to 13.5 | 2.1 to 4.0 |

- PDP hole centers: (-5.90, 8.20), (2.85, 8.20), (-5.90, 11.82), (2.85, 11.82), nominal.
- Mounted this way, channels 0-11 face the spine and 12-23 face the side rail. Channels 0 and 23 are at the front. Check this against the part before wiring.
**Bottom cover:** 3/16 smoked polycarb, x -6.75 to 3.7, y 6.25 to 14.0, z 1.81-2.00, **flush with the belly pan**. The pan is cut away there and each takes half of the 1 in rail face. Six 10-32 flat heads, countersunk flush, into steel rivnuts in the rails. Two 2.0 posts at mid-span, one in each wire channel, stop it flexing into the breakers. Nothing sits below z 1.81.

**Above the plate, facing up**
| Item | x | y | z |
|---|---|---|---|
| Systemcore, long side fore-aft | -4.27 to 1.07 | 10.50 to 13.31 | 4.13 to 5.25, plugs to about 6.6 |
| CANivore | -2.7 to -0.5 | 8.72 to 10.27 | 4.13 to 4.9 |
| CANdle | 1.25 to 3.95 | 9.8 to 10.8 | 4.13 to about 4.6 |
| RSL | 2.7 center | 12.6 center | 4.13 to about 6.4 |

- Keep y 7.6-8.5 empty up to the hook arm. The stowed arm's lower edge is z 4.97 at x -6 and rises going forward.
- Clear 1/16 polycarb lid over the Systemcore side, not over the radio.
**Elsewhere**
| Item | Position | Notes |
|---|---|---|
| Radio | x 4.0-8.5, y 10.0-11.2, z 6.45-8.6 | Lights facing out (+y). On a 1/8 aluminum sheet on 0.5 standoffs off the left mouth plate, clearing the L1 and R2 axle ends. Uses V1 size |
| Battery | x -5.95 to 1.2, y -13.4 to -6.85, z 2-5 | Unchanged. Foam-lined tray, front stop, two 1 in cam-buckle straps. Straps are my pick, not sourced |
| SB120 pair | x 1.3 to 3.1, y -13 to -9 | Uses space freed by moving the rail |
| Main breaker | x 4.2-6.1, y -13.3 to -10.4, z 4.13-5.6 | Button up, guard on three sides, label. Reachable over the bumper |
| Pigeon | (-6.0, 0), z 2.00-2.51 | On the pan between the motors |
| CANrange rear | (-1.50, z 6.54), y -5.75 to -7.2 | At held Seed 1, looking through the **right** box plate. The left side has the roller belt |
| CANrange front | (4.17, z 4.91), y -6.4 to -7.85 | At held Seed 2, looking through a slot in the right lane guide |
| Limelight front | (12.6, 12.0), z 6.5-8.4 | On the front-left module housing, 20 deg up, yawed outward |
| Limelight rear | (-12.6, -12.0), z 6.5-8.4 | On the rear-right module housing. Diagonal pair |

**Hood absolute encoder: not resolved.** The gap at the pinion shaft end, between the hood arm (y 6.04) and the flywheel belt (y 6.35), is only 0.31. Suggest a CANcoder on the inner face of the box plate, driven 1:1 off the pinion shaft behind the back plate.

**Wire crossings under the lane:** 4 AWG pair at x 0.85-1.9, z 2.0-2.5 (lane underside is 2.8 there). Motor and CAN bundle for the right side at x -3.2 to -1.3, z 2.0-3.7. Both need grommeted holes through the box plates and spine rails. Nothing can cross at the front because the mouth is open.

**Clash check:** boxes above were tested against `layout.py` at hood 12 and 68 deg. The hook arm was also swept from stowed to deployed. Remaining hits are the cross rails and mouth plate feet that must move, the wire holes, and the front CANrange slot in the lane guide. Wire bends and plugs were not modeled.

## 5. Wiring schedule
Main path: battery, SB120, 120 A breaker, PDP 2.0 (+). Negative runs SB120 to PDP 2.0 (-). All 4 AWG, crimped M6 lugs, booted, 2.5 Nm at the PDP. R609 minimum is 6 AWG. FIRST spare batteries use SB50, so carry an SB120-to-SB50 adapter (am-3856).

| Ch | Circuit | Device | Breaker | AWG | About ft one way (D) |
|---|---|---|---|---|---|
| 0 | FR drive | X60 | 40 | 10 | 4.0 |
| 1 | FR steer | X44 | 40 | 12 | 4.0 |
| 4 | Intake roller | X60 | 40 | 10 | 1.0 |
| 6 | Kicker | X44 | 40 | 12 | 1.0 |
| 7 | Hood | X44 | 30 | 12 | 1.8 |
| 8 | Flywheel left | X60 | 40 | 10 | 1.2 |
| 9 | Flywheel right | X60 | 40 | 10 | 2.0 |
| 10 | RR steer | X44 | 40 | 12 | 3.0 |
| 11 | RR drive | X60 | 40 | 10 | 3.0 |
| 12 | RL drive | X60 | 40 | 10 | 1.3 |
| 13 | RL steer | X44 | 40 | 12 | 1.3 |
| 14 | CANcoders, Pigeon, CANranges | sensor branch | 10 | 18 | 1.0 |
| 15 | Limelight rear | LL4 | 10 | 18 | 3.0 |
| 17 | CANdle and LED strip | CANdle | 10 | 18 | 1.0 |
| 18 | Radio, 12 V input | VH-109 V2 | 10, nothing else on it | 18 | 1.5 |
| 19 | Systemcore | bridge port cable | 10, nothing else on it | 18 | 1.0 |
| 21 | Limelight front | LL4 | 10 | 18 | 1.8 |
| 22 | FL steer | X44 | 40 | 12 | 1.5 |
| 23 | FL drive | X60 | 40 | 10 | 1.5 |
| 2, 3, 5, 16, 20 | Spare | n/a | none | n/a | n/a |

- Rule minimums: 12 AWG at 40 A, 14 at 30 A, 18 at 6-20 A (R622). 10 AWG is the largest PDP 2.0 output wire [4]. One 2026 Championship team reported 10 AWG on high-power motors and 12 AWG on steer [40].
- Terminals: strip 3/8, bare strand or crimped ferrule, never tinned [4][40]. One wire per terminal (R618).
- WAGO 221 levers for the sensor branch only (D). Use COTS connectors on motor circuits. Kraken lead termination is U; check the WCP guide.
- The CANivore runs on USB power. Signal: Systemcore USB to CANivore, Systemcore Ethernet to the radio's robot port, RSL port to RSL.

## 6. CAN map
| Bus | Order from controller to terminator | IDs |
|---|---|---|
| "drive" (CANivore, CAN FD) | Pigeon, FL, RL, RR, FR, 120 ohm | Drive FL 1, FR 2, RL 3, RR 4. Steer 11-14. CANcoder 21-24, same order. Pigeon 30 |
| S0 (Systemcore) | CANrange front, CANrange rear, roller, kicker, hood, flywheel R, flywheel L, hood CANcoder, CANdle, 120 ohm | Roller 40, kicker 41, hood 42, flywheel L 43, R 44, hood CANcoder 45, CANrange front 46, rear 47, CANdle 48 |
| S1 | Reserved as the drive bus once Systemcore CAN FD is proven | n/a |
| S2-S4 | Spare | n/a |

- Daisy chain, 22 AWG twisted yellow and green. The drive bus runs FL, RL, RR, FR because nothing crosses the mouth.
- FIRST calls the 2027 CANivore allowance interim, to give time for Systemcore CAN FD testing. From 2028 every bus must start at Systemcore [21]. I found no public statement that Phoenix 6 devices run CAN FD on native Systemcore buses today.
- The spec sheet lists built-in 120 ohm termination on Systemcore [2]. Whether it can be switched off is U.

## 7. Current limits
Public 2026 code, amps. Limits marked torque act like stator limits.
| Team | Drive | Steer | Flywheel | Feed / kicker | Intake | Hood |
|---|---|---|---|---|---|---|
| 6328 [32] | 80 torque, supply 5-35 dynamic, 50 auto | 40 torque, 15 supply | 40 supply | 30 supply | 70 supply | 12 supply |
| 1678 [41] | 80 / 40, teleop 60 / 30 | 60 stator | 80 / 30 | 50 / 25 | 80 / 50 | 25 / 25 |
| 2910 [33] | 40 supply | 70 / 20 | not read | not read | not read | not read |

**Recommended (D), stator / supply:** drive 80 / 40 (50 in auto), steer 40 / 15, flywheel 80 / 40 each, roller 80 / 40, kicker 60 / 30, hood 30 / 12.

| State | Supply A (all at limit) |
|---|---|
| Drive hard and intake | 160 + 60 + 40 = 260 |
| Shoot on the move, drive cut to 20 each | 80 + 60 + 80 + 30 + 40 + 12 = 302 |

- These are ceilings. Steer rarely sits at its limit. Target a 240 A sustained total by lowering the drive limit while shooting, as 6328 does.
- At about 20 mOhm total (D) 240 A sags roughly 4.8 V, leaving 7.9 V. Alpha Systemcore brownout is 6.3 V, configurable [2].
- The same team as in section 5 reported peaks above 350 A in 2026 [40]. The 120 A breaker trip curve was not checked (U).

## 8. Open items
1. Move the outer cross rails, or accept an upright PD above the rails. This changes structure, so it is the lead's call.
2. V2 radio size, breaker hole spacing and CANcoder size: pull vendor CAD before modeling.
3. Hood encoder location.
4. Recheck every rule against the 2027 manual at kickoff.

## Sources
1 firstinspires.org/community-blog/2026-systemcore-pricing-and-availability and /2026-systemcore-on-sale-date-update | 2 downloads.limelightvision.io/documents/systemcore_specifications_june15_2025_alpha.pdf | 3 downloads.limelightvision.io/cad/SYSTEMCORE_SIMPLIFIED_STEP.step
4 ctre.download/files/user-manual/PDP%202.0%20User's%20Guide.pdf | 5 revrobotics.com/content/docs/REV-11-1850-DR.pdf | 6 chiefdelphi.com/t/517417 | 7 andymark.com/products/vivid-hosting-vh-109-frc-radio-v2
8 thethriftybot.com/products/thrifty-powerhub | 9 andymark.com/products/ampd-andymark-power-distribution | 10 andymark.com/products/surface-mount-120-amp-breaker-by-eaton-bussmann | 11 andymark.com/products/mk-es17-12-12v-sla-battery-set-of-2
12 frc-radio.vivid-hosting.net (overview/mounting-your-radio, tech-specs/cad-files-and-drawings) | 13 ctre.download CANivore User's Guide | 14 ctre.download CANdle User's Guide | 15 rockwellautomation.com/en-us/products/details.855PB-B12ME522.html
16 andymark.com/products/robot-signal-light | 17 andymark.com/products/snap-action-breakers | 18 firstinspires.org/community-blog/control-system-update-first-tech-challenge-edition | 19 firstinspires.org/community-blog/2026-systemcore-shipping-details  | 20 see 1
21 firstinspires.org/community-blog/2026-event-robot-rule-preview-for-2027-season-part-1 | 22 same, part-2 | 23 ctre.download Pigeon2 User's Guide | 24 store.ctr-electronics.com/products/pigeon-3-0 | 25 store.ctr-electronics.com/products/cancoder | 26 ctre.download CANrange User's Guide
27 docs.limelightvision.io/docs/docs-limelight/getting-started/limelight-4 | 28 same, limelight-3g | 29 thethriftybot.com/products/thriftycam | 30 andymark.com/products/arducam-camera | 31 andymark.com/products/swyft-usb-camera
32 github.com/Mechanical-Advantage/RobotCode2026Public (CurrentLimits, DriveConstants, VisionConstants) | 33 github.com/FRCTeam2910/2026CompetitionRobot-Public (ReBlitz.java) | 34 andymark.com/products/sds-mk5n-swerve-module
35 docs.wcproducts.com Kraken X60 physical specifications | 36 docs.wcproducts.com Kraken X44 physical specifications | 37 chiefdelphi.com/t/511502 | 38 chiefdelphi.com/t/521244 | 39 chiefdelphi.com/t/470364 and /t/424381 | 40 chiefdelphi.com/t/520882
41 github.com/frc1678/C2026-Public | Rules R606-R717: firstfrc.blob.core.windows.net/frc2026/Manual/2026GameManual.pdf
