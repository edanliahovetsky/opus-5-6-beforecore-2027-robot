# OPUS, a BeforeCore 2027 robot

**[Open the robot](https://edanliahovetsky.github.io/opus-5-6-beforecore-2027-robot/)** · [Film](https://edanliahovetsky.github.io/opus-5-6-beforecore-2027-robot/watch/index.html) · [Play](https://edanliahovetsky.github.io/opus-5-6-beforecore-2027-robot/play/index.html) · [Write-up](https://edanliahovetsky.github.io/opus-5-6-beforecore-2027-robot/how/index.html)

[![OPUS](web/shared/hub/start.jpg)](https://edanliahovetsky.github.io/opus-5-6-beforecore-2027-robot/)

An FRC robot for BeforeCore 2027, a mock game with foam footballs. Claude Opus 5.6 researched, designed, drew, checked and rendered it in a day. The write-up covers the prompt, the feedback, the sources and how it was verified.

**Nothing here has been built or tested.** Every number comes from the CAD and hand calculations.

| | |
|---|---|
| Weight | 91.7 lb, 113.7 lb with bumpers and battery |
| Size | 27.5 x 29 in frame, 15.6 in tall |
| Parts | 710, including 58 routed wires |
| Motors | 7 Kraken X60, 6 Kraken X44 |
| Shooter | One taped 4 in drum, hood from 12 to 68 degrees |
| Climber | Two spring-loaded hooks, no motor |

## Files
| Path | Contents |
|---|---|
| `robot/` | The CAD in Python with [build123d](https://github.com/gumyr/build123d). `params.py` holds every key dimension |
| `analysis/` | Climb and hook strength calculations |
| `docs/design.md` | Why each choice was made and what still needs a test |
| `research/` | What strong teams published, with sources |
| `web/` | Source of the viewer, film and game |
| `gh-pages` branch | The finished website, as published |

## Run it yourself
The website works offline from a small local server:
```
git clone --branch gh-pages --single-branch https://github.com/edanliahovetsky/opus-5-6-beforecore-2027-robot site
python -m http.server 8000 --directory site
```
Then open http://localhost:8000.

Rebuilding the CAD needs the vendors' own models of the motors, swerve modules, sensors and other bought parts. They belong to their makers, so they are not in this repo. `cots_cad/INDEX.md` lists each one and where it came from. The site shows simplified shapes of them.

Not affiliated with FIRST or with any team or vendor named here.
