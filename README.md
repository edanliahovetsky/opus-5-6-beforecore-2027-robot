# OPUS, a BeforeCore 2027 robot

[![The finished robot](web/shared/hub/start.jpg)](https://edanliahovetsky.github.io/opus-5-6-beforecore-2027-robot/)

**[3D viewer](https://edanliahovetsky.github.io/opus-5-6-beforecore-2027-robot/)** | **[Play the game](https://edanliahovetsky.github.io/opus-5-6-beforecore-2027-robot/play/index.html)** | **[Full film](https://edanliahovetsky.github.io/opus-5-6-beforecore-2027-robot/watch/index.html)** | **[Write-up](https://edanliahovetsky.github.io/opus-5-6-beforecore-2027-robot/how/index.html)**

<!-- post: On the day -->
On the day [Opus 5.6](https://www.anthropic.com/news/claude-opus-5-6) launched, I threw it at my benchmark based on [BeforeCore](https://www.chiefdelphi.com/t/525009), 7691's 2027 mock game. Thank you to [woodlands0412](https://www.chiefdelphi.com/t/525009) and 7691 for putting the game together! This isn't an entry in their CAD competition. The task is to design an entire robot, and here are the results:
<!-- /post -->

| Build | Intake and shoot | Climb |
|:---:|:---:|:---:|
| ![The robot assembles itself](docs/img/build.gif) | ![The robot collects and shoots footballs](docs/img/intake-shoot.gif) | ![The hooks swing up and the robot climbs](docs/img/climb.gif) |

<!-- post: The whole website -->
The whole website was also built by Opus 5.6, including a custom renderer, the film and a playable game with real physics.
<!-- /post -->

## The robot
| | |
|---|---|
| Weight | 91.7 lb, 113.7 lb with bumpers and battery |
| Size | 27.5 x 29 in frame, 15.6 in tall |
| Parts | 710, including 58 routed wires |
| Motors | 7 Kraken X60, 6 Kraken X44 |
| Shooter | One taped 4 in drum, hood from 12 to 68 degrees |
| Climber | Two spring-loaded hooks, no motor |

**Nothing here has been built or tested.** All numbers come from CAD and hand calculations.

## How it was made
![The first design, the mockup and the final robot at the same scale](web/how/img/stages.jpg)

*First design, mockup and final robot. The full story is in the [write-up](https://edanliahovetsky.github.io/opus-5-6-beforecore-2027-robot/how/index.html).*

<!-- post: The prompt -->
<details>
<summary><b>The prompt (shortened and cleaned up)</b></summary>

**Design a championship-winning FRC robot for BeforeCore in build123d, viewable in a local web viewer.**

You are the lead mechanical designer on a top-tier FRC team. Design the robot you believe would be the meta robot and win the championship. Work autonomously end to end and don't stop to ask me questions.

**The game:** Read the BeforeCore thread, manual and field CAD. The thread's Oct 18 update overrides the manual. Use the official 2027 rule previews and the latest FRC manual for general robot rules, and otherwise take the most restrictive reasonable reading.

**Goals, in order**
1. Win. Pick a concept that is credibly the meta, given the scoring, the two-piece limit, auto, endgame and defense.
2. Be legal.
3. Be buildable by an elite team. Use real COTS parts with part numbers, real tube sizes, correct belt and gear center distances, gusseted joints, and clearance for wiring and battery swaps.

**Research:** Study past seasons thoroughly before designing, and draw on what has proven to work.
- Shooters and holding multiple pieces: 2016, 2020/2021, 2022, 2024, 2026
- Awkward game pieces and intakes: 2014, 2019, 2023, 2024, plus football-throwing machines
- Low scoring and ramp or platform endgames: 2012, 2016, 2019, 2022, 2024, 2025
- Reveals, CAD releases, binders and Open Alliance threads from elite teams (254, 1678, 971, 1690, 2910, 4414, 6328, 3847, 1323, 2056)

Decide which mechanisms are proven meta and which this game uniquely demands, especially centering, indexing and launching a football repeatably.

**CAD:** Parametric Python, one module per subsystem, with fasteners, bearings, belts, wiring, electronics, battery and bumpers. Show the robot starting, intaking, holding two, scoring at each target and climbing. Export STEP and GLB.

**Viewer:** One command to run. Orbit, hide and isolate subsystems, click a part for its name, material and part number, switch states, explode the robot, overlay the rule limits, and show the field at true scale.

**Bar for done:** An experienced FRC mentor looking at it would believe it could be built and would compete for an Einstein win.

The goal is not to get every nitpick right. It's to make a cohesive design, since this is primarily to benchmark your architectural ability.

</details>
<!-- /post -->

<!-- post: All the feedback -->
<details>
<summary><b>All the feedback I gave it (my words, cleaned up)</b></summary>

**After the first design:**

> This design is pretty bad. You're not really following FRC design standards and the meta. The proportions aren't right and the center of mass is too high. It's not structurally rigid enough or robust against collisions, especially the intake.
>
> Redesign the whole thing. Go online, spin up parallel research, and figure out the best metas from every season related to this game for the past five years. 2024 is a great example of how robots were structured and built, and 1690's robot is a really great simple example. For the intake, look at the 2025 floor intakes for Coral, maybe 2056's. For the climb, find a good reference. Prioritize simplicity, rigidity and the general aesthetics of how FRC robots are made. It's almost like an art form. Explain back to me what you think my intent is.

> Yes, that sounds correct. Give me a mockup of the architecture before you fully CAD it, so I can give you a go/no-go.

**On the mockup:**

> How do you climb?

> Add the hook.

> The front crash bar is a little unnecessary. Make it thinner or remove it, since it's under the bumper intake.

**Go-ahead for the full CAD:**

> This is directionally correct. There's still room for improvement, and that's up to your discretion. CAD the entire robot as an FRC team would build it, and reevaluate all the design decisions first, like flywheel size, materials and COTS parts. Use Kraken X60s and X44s. Some things I suggest evaluating:
> - Roller material and how you're routing the belts and pulleys
> - Swapping the individual wheels for a drum, and what wheel types teams were using
> - Upside-down electronics on the belly pan, which teams did in 2026
> - Hot-swappable bumpers with quick latches
> - MK5n modules
>
> Then make a 3D inspector, a video, and a game where I can drive it. Parallelize the work.

> Back up every complex mechanism, and anything that touches game pieces, with actual research. That includes linkages, belt slip, belt routing and flywheel inertia. Vibration was a big issue in 2024 and 2026, so look at how those shooters were designed. The hood also looks fragile if it gets hit from the side. Download any COTS CAD you need.

> Make sure I can see the electronics and wiring in the viewer, in the exploded view and in the belly pan.

**On the full CAD and film:**

> When you intake your second game piece, you're friction burning the first one, because the second roller in that pair is still running against it. You need to change the geometry.
>
> The belly pan isn't removable. Teams in 2026 could take that cover off very easily, which is pretty important for getting to the electronics.
>
> One of the intake plates has a free-floating hole for no reason.
>
> The film is sloppy. Things aren't assembled in the right order, the robot clips through the field, and you didn't show how the climber works in detail, which I think is the coolest part.

Everything else was about the website and the game, like easier controls, an assisted driving mode, the robot skidding off during the climb, 3v3, and running well on a laptop.

</details>
<!-- /post -->

<!-- post: Technical details -->
<details>
<summary><b>Technical details: how Opus 5.6 built and verified it</b></summary>

One main thread orchestrated 17 subagents over about nine hours, using Opus 5.6 on extra high effort in Claude Code. Ten did research, five did the CAD, and two built the viewer and the game, all working from one shared dimensions file. I would occasionally pop in and check on the work, and after the initial output I gave the guidance above. It used about 10% of a week's usage on a $100 plan, with the [current promotion for 2x usage limits](https://support.claude.com/en/articles/19096155-holiday-2026-usage-promotion). High effort might have been better, but I haven't compared the two.

Verification was a mix of scripts and visual QA. As the design changed, scripts rechecked the rules, weight, strength, wiring, and collisions through the full travel of every joint. The agents also rendered the robot and looked at about 800 pictures to catch what the numbers miss.

The website's renderer is custom, built on top of three.js, and it also made the film. The game uses the Rapier physics engine, and the agents tested everything by driving a real browser.

</details>
<!-- /post -->

<!-- post: Why build123d -->
<details>
<summary><b>Why build123d, and can this be moved into regular CAD?</b></summary>

build123d is a Python CAD library, and it's great for this benchmark and for displaying capability. It's much quicker, agents are very familiar with it, and it lets them verify their own work.

If this was used during an actual season, an agent could rebuild the initial design in Inventor as something more final that can be iterated on, via native computer use or tool calls over the Inventor API, as was done in the [GPT-6 Astra post](https://www.chiefdelphi.com/t/523880).

</details>
<!-- /post -->

<!-- post: A lot of the design reference -->
A lot of the design reference material comes from teams that share their work, like [254](https://media.team254.com/2026/12/c0cb3d22-2026-technical-binder.pdf) and [581](https://www.chiefdelphi.com/t/581-blazing-bulldogs-2026-cad-and-code-release/521762) (shooter drum), [2910](https://www.chiefdelphi.com/t/2910-cad-and-tech-binder-release-2026/521705) (upside-down electronics) and [846](https://www.chiefdelphi.com/t/406008/18) (climb hook release). Thank you!
<!-- /post -->

## Files
| Path | Contents |
|---|---|
| `robot/` | The CAD in Python with [build123d](https://github.com/gumyr/build123d). `params.py` holds every key dimension |
| `analysis/` | Climb and hook strength calculations |
| `docs/design.md` | Why each choice was made and what still needs a test |
| `research/` | What strong teams published, with sources |
| `web/` | Source of the viewer, film, game and write-up |
| `gh-pages` branch | The finished website, as published |

## Run it yourself
The website works offline from a small local server:
```
git clone --branch gh-pages --single-branch https://github.com/edanliahovetsky/opus-5-6-beforecore-2027-robot site
python -m http.server 8000 --directory site
```
Then open http://localhost:8000.

Rebuilding the CAD needs the vendors' own models of the motors, swerve modules, sensors and other bought parts. They belong to their makers, so they are not in this repo. `cots_cad/INDEX.md` lists each one and where it came from. The site shows simplified shapes of them.

BeforeCore 2027 is a mock game. Not affiliated with FIRST or with any team or vendor named here.
