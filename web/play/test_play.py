"""Plays the game in headless Edge and checks it.  .venv/Scripts/python web/play/test_play.py [--url http://localhost:8036] [--only name,name] [--shots]
Starts its own server on port 8037 when no --url is given. Pictures go to build/previews/play_*.png."""
import argparse, http.server, json, math, os, subprocess, sys, threading, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "build" / "previews"
ARGS = ["--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"]
TESTS, LOG = [], []
# Headless Edge on Windows applies pointer lock to the real mouse of the PC. Tests get a stand-in that behaves the same for the page and leaves the mouse alone.
STUB = """(() => { let el = null; const fire = () => document.dispatchEvent(new Event('pointerlockchange'));
Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => el });
Element.prototype.requestPointerLock = function () { el = this; return Promise.resolve().then(fire); };
Document.prototype.exitPointerLock = function () { if (el) { el = null; Promise.resolve().then(fire); } };
addEventListener('keydown', e => { if (e.key === 'Escape') document.exitPointerLock(); }, true); })()"""


def new_page(browser, **kw):
    """Every page of every test comes from here: a context with the mouse stand-in, set before anything loads."""
    cx = browser.new_context(**kw); cx.add_init_script(STUB); return cx.new_page()


def test(f):
    TESTS.append(f)
    return f


def check(ok, what, got=""):
    LOG.append((bool(ok), what, got))
    print(("  ok    " if ok else "  FAIL  ") + what + (f"  [{got}]" if got != "" else ""), flush=True)


def js(pg, body, arg=None):
    return pg.evaluate("async (arg) => { const g = window.game, IN = .0254, wait = ms => new Promise(r => setTimeout(r, ms));" + body + "}", arg)


def snap(pg, name):
    OUT.mkdir(parents=True, exist_ok=True)
    pg.screenshot(path=str(OUT / f"play_{name}.png"))


@test
def easy(pg):
    """Easy driving with real key and mouse events, real time. This is what a new visitor gets."""
    r = js(pg, "return [g.opt.drive, g.opt.quality, document.getElementById('menu').innerText + document.getElementById('keysK').textContent]"); check(r[:2] == ["easy", "auto"] and "Assisted" in r[2] and "Q / E" not in r[2], "a new visitor gets Easy driving and Auto picture, and the key list shows only the Easy keys", r[:2]); snap(pg, "menu")
    pg.click("#goPractice"); pg.wait_for_timeout(500); js(pg, "g.sim.feeding = () => false; for (const s of g.sim.seeds) if (s.state === 'field') g.sim.place(s, 6, 3.4 * Math.sign(s.p.y || 1), .1, 0);")
    r = js(pg, "return [document.pointerLockElement?.id, document.getElementById('goal').innerText, document.getElementById('prompt').innerText]"); check(r[0] == "view" and "Silos" in r[1] and "Hold" in r[2] and "Space" in r[2], "the mouse is captured, one goal line and one prompt", r[1] + " / " + r[2].replace("\n", " ")); snap(pg, "easy")
    a = js(pg, "g.bot.reset({ x: -150 * IN, y: 0, yaw: 2 }); g.bot.enabled = true; return g.state()"); pg.keyboard.down("w"); pg.wait_for_timeout(800); b = js(pg, "return g.state()"); pg.keyboard.up("w"); check(b["x"] > a["x"] + 45 and abs(b["yaw"]) < 8, "W drives where the camera looks and the robot turns itself that way", f"{b['x'] - a['x']:.0f} in, heading 115 to {b['yaw']:.0f} deg")
    pg.mouse.move(900, 500); pg.wait_for_timeout(60); js(pg, "g.rig.home(0)"); pg.mouse.move(1461, 500, steps=12); pg.wait_for_timeout(60); y = js(pg, "return g.rig.yaw * 57.2958"); check(-95 < y < -85, "moving the mouse right looks right, no button held", f"{y:.0f} deg for 561 px"); js(pg, "g.bot.reset({ x: -60 * IN, y: 90 * IN, yaw: 0 }); g.bot.enabled = true;")
    pg.keyboard.down("w"); pg.wait_for_timeout(700); c = js(pg, "return g.state()"); pg.keyboard.up("w"); check(c["y"] < 60 and abs(c["yaw"] + 90) < 12, "forward follows the new view", f"dy {c['y'] - 90:.0f} in, heading {c['yaw']:.0f} deg"); js(pg, "g.bot.reset({ x: -60 * IN, y: 60 * IN, yaw: 1.2 }); g.bot.enabled = true;")
    pg.mouse.move(1470, 505); pg.wait_for_timeout(1100); y1 = js(pg, "return g.rig.yaw * 57.2958"); pg.wait_for_timeout(3600); y2 = js(pg, "return g.rig.yaw * 57.2958"); check(abs(y1 - y) < 4 and abs(y2 - 69) < 14, "the camera holds for 1.5 s after a look, then swings behind the robot", f"{y1:.0f} after 1.1 s, {y2:.0f} after 4.7 s, robot 69 deg")
    js(pg, "g.bot.reset({ x: -60 * IN, y: 0, yaw: 0 }); g.bot.enabled = true; g.rig.home(0);"); pg.keyboard.down("s"); pg.wait_for_timeout(900); d = js(pg, "return [g.state(), g.rig.yaw * 57.2958]"); pg.keyboard.up("s"); check(abs(abs(d[0]["yaw"]) - 180) < 12 and abs(d[1]) < 8 and d[0]["x"] < -80, "S turns the robot around and comes back, the camera waits", f"heading {d[0]['yaw']:.0f} deg, camera {d[1]:.0f} deg")
    js(pg, "g.start('practice', { seed: 5, floor: 0, preload: 2 }); g.sim.feeding = () => false; g.bot.reset({ x: -40 * IN, y: 100 * IN, yaw: 1.9 }); g.bot.enabled = true;"); pg.mouse.down(); pg.wait_for_timeout(3600); pg.mouse.up(); pg.wait_for_timeout(900); r = js(pg, "return [g.state().stats, g.rig.yaw * 57.2958]"); check(r[0]["shots"] == 2 and r[0]["silo"] == 2, "left click held: turns, drives into range, scores both Seeds", f"{r[0]['silo']} of {r[0]['shots']}")
    js(pg, "g.start('practice', { seed: 5 });"); pg.keyboard.down("Space"); say = set()
    for _ in range(40): pg.wait_for_timeout(250); say.add(js(pg, "return g.ui.say"))
    snap(pg, "easy_shot"); r = js(pg, "const n = g.state().stats.shots; await wait(700); return { ...g.state().stats, shots: n };"); pg.keyboard.down("s"); pg.wait_for_timeout(700); v = js(pg, "return [g.bot.v.x, g.bot.v.y, g.rig.yaw]"); pg.keyboard.up("s"); pg.keyboard.up("Space"); check(r["shots"] >= 4 and r["silo"] >= r["shots"] * .8, "Space held for 10 s: fetches and shoots by itself", f"{r['silo']} of {r['shots']}, prompts: {', '.join(sorted(say))}")
    back = -(v[0] * math.cos(v[2]) + v[1] * math.sin(v[2])) / .3048; check(back > 4, "the stick still wins while Space is held", f"{back:.1f} ft/s the driver's way")
    js(pg, "g.start('practice', { seed: 6 }); g.bot.reset({ x: 60 * IN, y: 60 * IN, yaw: 1 }); g.bot.enabled = true;"); pg.keyboard.down("d"); pg.wait_for_timeout(250); pg.keyboard.press("e"); pg.wait_for_timeout(250); pg.keyboard.up("d"); t = time.time(); pic = False
    while time.time() - t < 7 and not js(pg, "return g.assist.phase === 'hang'"):
        if not pic and js(pg, "return g.assist.phase === 'back' && g.bot.p.z > .05"): snap(pg, "climb_up"); pic = True
        pg.wait_for_timeout(30)
    took = time.time() - t; pg.wait_for_timeout(900); s = js(pg, "return [g.state(), g.ui.say]"); check(s[0]["climb"] == "supported" and all(s[0]["hooks"]["caught"]), "E, one press from across the field while still driving: hangs on the Barn", f"{took:.1f} s, then: {s[1]}"); snap(pg, "climb")
    pg.keyboard.press("e"); pg.wait_for_timeout(1700); s = js(pg, "return g.state()"); check(s["z"] < 1 and not s["hooks"]["out"], "E again: comes down and latches the hooks", f"x {s['x']:.0f} in"); pg.keyboard.press("e"); pg.wait_for_timeout(450); one = js(pg, "return g.assist.phase"); pg.keyboard.down("w"); pg.wait_for_timeout(300); pg.keyboard.up("w"); check(one and js(pg, "return g.assist.phase") is None, "driving cancels the climb", one)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(250); r = js(pg, "return [g.state().screen, !!document.pointerLockElement]"); check(r == ["pause", False], "Esc pauses and frees the mouse", r); f0 = js(pg, "return g.frames"); pg.wait_for_timeout(500); check(js(pg, "return g.frames") - f0 <= 1, "nothing is drawn while paused")
    pg.click("#resume"); pg.wait_for_timeout(1600); check(js(pg, "return [g.state().screen, document.pointerLockElement?.id].join()") == "play,view", "Resume captures it again"); js(pg, "document.exitPointerLock()"); pg.wait_for_timeout(250); check(js(pg, "return g.paused"), "losing the mouse (Esc in the browser, another window) pauses"); pg.click("#toMenu"); pg.wait_for_timeout(200)
    pg.click("#menu [data-opt=drive] button[value=full]"); r = js(pg, "return [JSON.parse(localStorage.getItem('play.opt')).drive, document.getElementById('keysK').textContent.includes('Q / E')]"); pg.reload(); pg.wait_for_function("document.body.dataset.ready === '1'", timeout=90000); check(r == ["full", True] and js(pg, "return g.opt.drive") == "full", "Full control is remembered and shows its own key list"); snap(pg, "menu_full"); js(pg, "g.opt.drive = 'easy'; localStorage.removeItem('play.opt'); g.mode()")


PAD = """const pad = { id: 'Test pad (STANDARD GAMEPAD)', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }; window.pad = pad; navigator.getGamepads = () => [pad]; window.press = async (i, ms) => { pad.buttons[i] = { value: 1, pressed: true }; await new Promise(r => setTimeout(r, ms)); pad.buttons[i] = { value: 0, pressed: false }; await new Promise(r => setTimeout(r, 90)); };"""


@test
def easy_pad(pg):
    js(pg, PAD + "g.opt.drive = 'easy'; g.start('practice', { seed: 4, floor: 0, preload: 1 }); g.sim.feeding = () => false;"); r = js(pg, "pad.axes[0] = .02; pad.axes[3] = -.5; await wait(60); pad.axes[3] = 0; const a = g.rig.yaw; pad.axes[2] = -1; await wait(400); pad.axes[2] = 0; await wait(60); return [a, g.rig.yaw, g.ui.say]")
    check(r[1] - r[0] > .7 and "RT" in r[2], "right stick looks around, prompt names the pad button", f"{(r[1] - r[0]) * 57.3:.0f} deg left, {r[2]}"); a = js(pg, "g.rig.home(0); const a = g.state(); pad.axes[0] = 1; await wait(700); pad.axes[0] = 0; const b = g.state(); await wait(500); return [a, b]"); check(a[1]["y"] < a[0]["y"] - 30 and abs(a[1]["yaw"] + 90) < 25, "left stick right: goes right and turns itself", f"dy {a[1]['y'] - a[0]['y']:.0f} in, heading {a[1]['yaw']:.0f} deg")
    r = js(pg, "await press(7, 3000); await wait(800); return g.state().stats"); check(r["silo"] == 1, "right trigger held: scores"); r = js(pg, "await press(3, 60); await wait(4200); return g.state()"); check(r["climb"] == "supported", "Y: climbs", f"z {r['z']:.1f} in")
    js(pg, "await press(9, 60);"); p1 = js(pg, "return g.paused"); js(pg, "await press(0, 60);"); check(p1 and not js(pg, "return g.paused"), "Menu pauses, A resumes"); js(pg, "navigator.getGamepads = () => []; g.controls.device = 'keyboard'; g.menu()")


@test
def touch(pg):
    """A phone held sideways, two thumbs at once."""
    ph = new_page(pg.context.browser, viewport=dict(width=844, height=390), device_scale_factor=2, has_touch=True, is_mobile=True, user_agent="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36"); cx = ph.context; errs = []; ph.on("pageerror", lambda e: errs.append(str(e)[:200])); ph.goto(pg.url.split("?")[0] + "?keep=1&seed=5"); ph.wait_for_function("document.body.dataset.ready === '1'", timeout=90000)
    r = js(ph, "return [document.body.classList.contains('touch'), g.quality.weak, g.renderer.getPixelRatio(), g.quality.level, document.documentElement.scrollWidth <= innerWidth]"); check(r[0] and r[1] and r[2] <= 1 and r[4], "phone: touch layout, weak start level, pixel ratio at most 1", r); snap(ph, "phone_menu"); ph.tap("#goPractice"); ph.wait_for_timeout(700); js(ph, "g.sim.feeding = () => false"); cdp = cx.new_cdp_session(ph)
    def finger(kind, *pts): cdp.send("Input.dispatchTouchEvent", dict(type=kind, touchPoints=[dict(x=x, y=y, id=i) for i, x, y in pts]))
    a = js(ph, "return [g.state(), g.rig.yaw]"); finger("touchStart", (1, 130, 280)); finger("touchStart", (1, 130, 280), (2, 600, 150))
    for k in range(1, 9): finger("touchMove", (1, 130, 280 - 7 * k), (2, 600 + 12 * k, 150)); ph.wait_for_timeout(50)
    ph.wait_for_timeout(250); snap(ph, "phone"); b = js(ph, "return [g.state(), g.rig.yaw]"); finger("touchEnd"); check(math.hypot(b[0]["x"] - a[0]["x"], b[0]["y"] - a[0]["y"]) > 25 and b[1] < a[1] - .4, "left thumb drives while the right thumb looks", f"{math.hypot(b[0]['x'] - a[0]['x'], b[0]['y'] - a[0]['y']):.0f} in, camera {(b[1] - a[1]) * 57.3:.0f} deg")
    js(ph, "g.start('practice', { seed: 5, floor: 0, preload: 1 }); g.sim.feeding = () => false"); q = ph.locator("#tAct").bounding_box(); finger("touchStart", (3, q["x"] + 40, q["y"] + 40)); ph.wait_for_timeout(3600); finger("touchEnd"); ph.wait_for_timeout(800); r = js(ph, "return [g.state().stats.silo, document.getElementById('tAct').textContent]"); check(r == [1, "Get Seed"], "the big button shoots, then offers the next job", r)
    q = ph.locator("#tClimb").bounding_box(); finger("touchStart", (4, q["x"] + 30, q["y"] + 30)); finger("touchEnd"); ph.wait_for_timeout(5500); r = js(ph, "return [g.state().climb, document.getElementById('tClimb').textContent]"); check(r == ["supported", "Down"], "Climb hangs the robot", r); snap(ph, "phone_climb"); ph.tap("#tPause"); check(js(ph, "return g.paused"), "pause button"); ph.set_viewport_size(dict(width=390, height=844)); ph.tap("#resume"); ph.wait_for_timeout(500); snap(ph, "phone_tall"); check(not errs, "no errors on the phone", errs); cx.close()


@test
def full(pg):
    """Full control with real key and mouse events, real time."""
    js(pg, "g.opt.drive = 'full'; g.opt.mouseTurn = false; g.opt.auto = 'drive'; g.opt.robots = 'none'; g.opt.alliance = 'red'; g.start('practice', { seed: 4, floor: 0, preload: 1 }); g.sim.feeding = () => false;")
    pg.wait_for_timeout(300)
    a = js(pg, "return g.state()")
    pg.keyboard.down("w"); pg.wait_for_timeout(700); b = js(pg, "return g.state()"); pg.keyboard.up("w"); pg.wait_for_timeout(900); c = js(pg, "return g.state()")
    check(b["x"] > a["x"] + 40 and b["v"] > 11, "W drives away from the red wall", f"{b['x'] - a['x']:.0f} in, {b['v']:.1f} ft/s")
    check(c["v"] < .3, "robot stops after the key is released", f"{c['v']:.2f} ft/s, {c['x'] - b['x']:.0f} in further")
    pg.keyboard.down("q"); pg.wait_for_timeout(450); pg.keyboard.up("q"); pg.wait_for_timeout(300); d = js(pg, "return g.state()")
    check(d["yaw"] > c["yaw"] + 30, "Q turns left", f"{d['yaw'] - c['yaw']:.0f} deg")
    pg.keyboard.down("a"); pg.wait_for_timeout(400); pg.keyboard.up("a"); pg.wait_for_timeout(500); e = js(pg, "return g.state()")
    check(e["y"] > d["y"] + 12 and abs(e["x"] - d["x"]) < 6 and abs(e["yaw"] - d["yaw"]) < 3, "A drives left of the view while the robot faces another way", f"dy {e['y'] - d['y']:.0f} in, dx {e['x'] - d['x']:.1f} in")
    pg.mouse.move(900, 500); pg.mouse.move(1461, 500, steps=12); pg.wait_for_timeout(60); y = js(pg, "g.bot.reset({ x: -60 * IN, y: 80 * IN, yaw: 0 }); g.bot.enabled = true; return g.rig.yaw * 57.2958"); pg.keyboard.down("w"); pg.wait_for_timeout(600); pg.keyboard.up("w"); pg.wait_for_timeout(500); f = js(pg, "return [g.state(), g.rig.yaw * 57.2958]")
    check(-95 < y < -85 and f[0]["y"] < 50 and abs(f[0]["yaw"]) < 3 and abs(f[1] - y) < 1, "the mouse looks around, W follows the view, heading and camera stay put", f"camera {y:.0f} deg, dy {f[0]['y'] - 80:.0f} in, heading {f[0]['yaw']:.0f} deg")
    pg.keyboard.press("1"); pg.wait_for_timeout(700); check(abs(js(pg, "return g.rig.yaw")) < .1, "1 again puts the camera behind the robot")
    pg.keyboard.press("v"); pg.keyboard.press("2"); pg.wait_for_timeout(200)
    check(js(pg, "return [g.ui.frame, g.rig.mode]") == ["robot", "station"], "V and 2 switch drive mode and camera"); pg.keyboard.press("v"); pg.keyboard.press("1"); hits = []
    for x, y, yaw in ((-105, -30, 0), (-105, -30, 3.1), (-60, 40, -2.4), (20, 10, 1.6), (-90, -90, 2.2)):
        js(pg, "g.start('practice', { seed: 4, floor: 0, preload: 1 }); g.sim.feeding = () => false; g.bot.reset({ x: arg[0] * IN, y: arg[1] * IN, yaw: arg[2] }); g.bot.enabled = true;", [x, y, yaw]); pg.keyboard.down("Space"); pg.wait_for_timeout(1600); pg.keyboard.up("Space"); pg.wait_for_timeout(900); s = js(pg, "return g.state()"); hits.append([s["stats"]["shots"], s["stats"]["silo"], s["why"]])
    check(sum(h[1] for h in hits) >= 4 and hits[0][1] == hits[1][1] == 1, "Space turns to the target from any heading, fires and hits", json.dumps(hits))
    js(pg, "g.opt.mouseTurn = true; g.start('practice', { seed: 4, floor: 0, preload: 0 }); g.sim.feeding = () => false; g.bot.reset({ x: -105 * IN, y: -30 * IN, yaw: 0 }); g.bot.enabled = true;"); pg.wait_for_timeout(200); lock = js(pg, "return !!document.pointerLockElement"); pg.mouse.move(960, 540); pg.mouse.move(1500, 300, steps=8); pg.wait_for_timeout(700); y1 = js(pg, "return g.state().yaw"); pg.mouse.move(420, 300, steps=8); pg.wait_for_timeout(700); y2 = js(pg, "return g.state().yaw")
    check(not lock and y1 < -10 and y2 > 10, "option: the robot faces the mouse", f"{y1:.0f} then {y2:.0f} deg"); js(pg, "g.opt.mouseTurn = false; g.start('practice', { seed: 4, floor: 0, preload: 1 }); g.sim.feeding = () => false;")
    pg.keyboard.press("p"); pg.wait_for_timeout(100); t0 = js(pg, "return [g.sim.time, g.state().screen]"); pg.wait_for_timeout(300); t1 = js(pg, "return g.sim.time")
    check(t0[1] == "pause" and t0[0] == t1, "P pauses the simulation"); pg.keyboard.press("p"); pg.wait_for_timeout(200); check(js(pg, "return g.sim.time") > t1, "P resumes")
    pg.keyboard.press("m"); check(js(pg, "return localStorage.getItem('play.muted')") == "1", "M mutes"); pg.keyboard.press("m"); hung = []
    for x, y, yaw, keys in ((-245, 0, 0, "s"), (-245, 40, .6, "s"), (-240, -50, -.7, "s"), (-250, 20, .35, "sa"), (-235, -30, -.3, "sd"), (-245, 60, .9, "s"), (-250, -10, -1.0, "s"), (-240, 30, 0, "sq")):
        js(pg, "g.start('practice', { seed: 4, floor: 0, preload: 0 }); g.sim.feeding = () => false; g.bot.reset({ x: arg[0] * IN, y: arg[1] * IN, yaw: arg[2] }); g.bot.enabled = true;", [x, y, yaw]); pg.keyboard.press("c"); pg.wait_for_timeout(250)
        for k in keys: pg.keyboard.down(k)
        pg.wait_for_timeout(450); [pg.keyboard.up(k) for k in keys[1:]]; pg.wait_for_timeout(2300); pg.keyboard.up("s"); pg.wait_for_timeout(500); hung.append(js(pg, "return g.state().climb === 'supported' && g.state().hooks.caught.every(Boolean)"))
    check(all(hung), "C, then S held down, from eight crooked starts: all hang", hung); pg.keyboard.press("c"); pg.wait_for_timeout(100); check(not js(pg, "return g.state().hooks.out"), "C latches the hooks again in practice"); js(pg, "g.opt.drive = 'easy'; g.menu()")


@test
def gamepad(pg):
    """Full control on a gamepad."""
    js(pg, PAD + "g.opt.drive = 'full'; g.start('practice', { seed: 4, floor: 0, preload: 1 }); g.sim.feeding = () => false;")
    a = js(pg, "return g.state()"); js(pg, "pad.axes[1] = -1; await wait(600); pad.axes[1] = 0; await wait(700);"); b = js(pg, "return g.state()"); check(b["x"] > a["x"] + 40, "left stick up drives downfield", f"{b['x'] - a['x']:.0f} in")
    js(pg, "pad.axes[2] = 1; await wait(200); pad.axes[2] = 0; await wait(300);"); c = js(pg, "return g.state()"); check(c["yaw"] < b["yaw"] - 30, "right stick turns right", f"{c['yaw'] - b['yaw']:.0f} deg")
    js(pg, "g.bot.reset({ x: -105 * IN, y: -30 * IN, yaw: 2 }); g.bot.enabled = true; await press(7, 1300); await wait(900);"); d = js(pg, "return g.state().stats"); check(d["shots"] == 1 and d["silo"] == 1, "right trigger aims and scores")
    js(pg, "await press(9, 80)"); p1 = js(pg, "return g.paused"); js(pg, "await press(0, 80)"); check(p1 and not js(pg, "return g.paused"), "Menu pauses, A resumes")
    js(pg, "navigator.getGamepads = () => []; g.controls.device = 'keyboard'; g.opt.drive = 'easy'; g.menu()")


# Budgets for a thin laptop, at 1920 x 1080 with the settings a new visitor gets. An Iris Xe is about 5 to 6 times slower than an RX 6600 XT, a UHD 620 about 20 to 25 times.
BUDGET = dict(none=300_000, full=500_000, calls=200, gpu_ms=1.5, fps4=60, fps6=40)
# A model computer for the Auto picture. P: milliseconds its graphics card needs for the laptop look with one robot, load: how much more six robots take, known: the browser tells the time, extra(s): work of other programs
MODEL = """const q = g.quality, LAPTOP = q.laptop, keep = [q.timer, q.found, q.seen, q.weak, q.time, q.fine], NAMES = ['top', 'high', 'laptop', 'light', 'fast', 'bare']; g.manual(true);
const run = async (P, { known = true, load = 2, secs = 60, extra = () => 0, js = 4, weak = false } = {}) => { q.timer = { ms: null, reset() { this.ms = null; }, begin() { }, end() { } }; Object.assign(q, { found: null, seen: null, weak, tired: false, mode: 'auto' }); q.reset(); const card = () => P * q.cost() / q.cost(LAPTOP, 1); await q.probe(null, async () => { }, () => js / 2 + card());
  const first = NAMES[q.level], size0 = +q.k.toFixed(2), T = performance.now() + 2000, looks = new Set([q.level]), ks = [q.k], when = []; let t = T, n = 0, bad = 0, early = 0; while (t - T < secs * 1000) { const s = (t - T) / 1000, gpu = card() * load, ms = Math.max(1, Math.ceil(Math.max(gpu + extra(s), js) / 16.7 - .02)) * 16.7; if (known) q.timer.ms = gpu; t += ms; q.tell(ms, js, 60, t); q.moved = false; looks.add(q.level); if (q.k !== ks.at(-1)) { ks.push(q.k); when.push(+s.toFixed(2)); } if (s > 5) { n++; bad += ms > 17; } }
  const o = { first, size0, looks: looks.size, steps: ks.length - 1, at: when[0] ?? null, done: when.length ? when[ks.indexOf(Math.min(...ks)) - 1] : null, small: +Math.min(...ks).toFixed(2), jump: +Math.max(0, ...ks.slice(1).map((k, i) => Math.abs(k / ks[i] - 1))).toFixed(3), slow: +(bad / n).toFixed(3), end: +q.k.toFixed(2) }, px = q.pixels(q.level, q.k); q.between(); o.next = NAMES[q.level]; o.px = +(q.pixels(q.level, q.k) / px).toFixed(2); return o; };"""


@test
def picture(pg):
    """Auto picture on model computers: a good one has the top look before the first picture and keeps it, a weak one gets smaller drawings in tiny steps, and no look changes during a game. Then the pace of drawing."""
    r = js(pg, MODEL + """const busy = (a, b) => s => s > a && s < b ? 45 : 0, o = { strong: await run(.8), strongBlind: await run(.8, { known: false }), burst: await run(.8, { extra: busy(20, 23), secs: 40 }), burstBlind: await run(1.5, { known: false, extra: busy(20, 28), secs: 60 }), mid: await run(2.8), iris: await run(5), irisBlind: await run(5, { known: false }), irisBurst: await run(5, { extra: busy(20, 23) }), uhd: await run(18, { weak: true, load: 1.6 }), uhdBlind: await run(18, { weak: true, load: 1.6, known: false, secs: 200 }), cpu: await run(3, { js: 30 }) };
      [q.timer, q.found, q.seen, q.weak, q.time, q.fine] = keep; q.tired = false; q.set('best'); o.best = [q.look.name, g.renderer.getPixelRatio()]; q.set('fast'); o.fast = [q.look.name, +g.renderer.getPixelRatio().toFixed(2)]; q.set('auto'); g.manual(false); return o;""")
    say = lambda *k: "; ".join(f"{n}: {r[n]['first']}{'' if r[n]['size0'] == 1 else ' at ' + str(round(r[n]['size0'] * 100)) + '%'}, {r[n]['steps']} size steps, smallest {r[n]['small'] * 100:.0f}%, slow pictures {r[n]['slow'] * 100:.1f}%" for n in k)
    check(all(r[k]["first"] == "top" and r[k]["size0"] == 1 and r[k]["steps"] == 0 for k in ("strong", "strongBlind")), "a good computer has the top look before play starts and keeps it, with or without a card that tells its time", say("strong", "strongBlind"))
    check(r["burst"]["steps"] == 0 and r["burstBlind"]["steps"] == 0, "other programs may stutter for 3 or 8 seconds: the top look stays", say("burst", "burstBlind")); check(all(v["looks"] == 1 for v in r.values() if isinstance(v, dict)), "no computer changes the look during a game")
    check(r["mid"]["first"] in ("top", "high") and r["mid"]["steps"] == 0 and r["mid"]["slow"] == 0, "a middle one settles in between", say("mid")); check(all(r[k]["first"] == "laptop" and r[k]["slow"] < .06 and r[k]["steps"] == 0 for k in ("iris", "irisBlind")) and r["irisBurst"]["end"] > .9, "a thin laptop gets the laptop look and holds 60", say("iris", "irisBlind", "irisBurst"))
    check(r["uhd"]["at"] is not None and r["uhd"]["at"] < 1 and r["uhd"]["done"] < 2.5 and r["uhd"]["jump"] <= .055 and r["uhd"]["slow"] == 0 and r["uhdBlind"]["jump"] <= .055, "too much for the card: the drawing gets smaller within a second or two, at most 5% at a time", f"first step after {r['uhd']['at']} s, there after {r['uhd']['done']} s; {say('uhd', 'uhdBlind')}"); check(r["uhd"]["next"] != r["uhd"]["first"] and .9 < r["uhd"]["px"] < 1.1, "the simpler look comes with the next game, at the same size", f"{r['uhd']['first']}, then {r['uhd']['next']}")
    check(r["cpu"]["steps"] == 0, "a slow processor does not ruin the picture"); check(r["best"] == ["top", 1] and r["fast"][0] == "fast", "Best and Fast are fixed", f"{r['best']} {r['fast']}")
    r = js(pg, """g.start('practice', { seed: 3 }); const rate = async ms => { const a = g.frames, t = performance.now(); await wait(ms); return +((g.frames - a) / (performance.now() - t) * 1000).toFixed(1); }; await wait(1200); const play = await rate(2000); g.pause(true); await wait(300); const paused = await rate(800); g.pause(false); g.sim.phase = 'over'; document.getElementById('restart'); await wait(100); g.menu(); await wait(500); const menu = await rate(2000); return { play, paused, menu };""")
    check(r["play"] < 63 and r["menu"] < 26 and r["paused"] == 0, "at most 60 pictures a second in play, 24 behind the menu, none while paused", json.dumps(r))
    r = js(pg, "g.start('practice', { seed: 3 }); await wait(300); document.getElementById('endPractice').click(); const s = g.state().screen; await wait(5200); const a = g.frames; await wait(1000); const n = g.frames - a; g.menu(); return [s, n]"); check(r[0] == "over" and r[1] == 0, "the result page stops drawing after 4 s", r)


GPU = """const gl = g.renderer.getContext(), E = gl.getExtension('EXT_disjoint_timer_query_webgl2'); if (!E) return null; const real = g.quality.timer, ch = new MessageChannel(), turn = () => new Promise(r => { ch.port1.onmessage = r; ch.port2.postMessage(0); }), out = {}; g.manual(true); if (arg !== null) g.quality.hold(arg); g.quality.timer = { ms: null, reset() { }, begin() { }, end() { } };
      const shot = () => { const q = gl.createQuery(); gl.beginQuery(E.TIME_ELAPSED_EXT, q); g.draw(1 / 60); gl.endQuery(E.TIME_ELAPSED_EXT); return q; }, ready = async (q, rest) => { let n = 0; while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && n++ < 3000) await rest(); }, mid = l => { const t = l.map(q => gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6).sort((a, b) => a - b); for (const q of l) gl.deleteQuery(q); return +t[t.length >> 1].toFixed(2); };
      for (const k of ['none', 'full']) { g.opt.robots = k; g.start('practice', { seed: 3 }); g.camera('chase'); g.step(90); const l = []; for (let i = 0; i < 260; i++) { l.push(shot()); if (i % 6 === 5) await ready(l[i - 2], turn); } await ready(l.at(-1), turn); for (const q of l.splice(0, 120)) gl.deleteQuery(q); out[k] = mid(l); for (let i = 0; i < 40; i++) { l[i] = shot(); await ready(l[i], () => wait(8)); } out[k + 'Rest'] = mid(l.slice(0, 40)); const i = g.renderer.info.render; out[k + 'Tris'] = i.triangles; }
      out.size = [gl.drawingBufferWidth, gl.drawingBufferHeight]; g.quality.timer = real; g.opt.robots = 'none'; g.quality.set('auto'); g.manual(false); return out;"""


@test
def laptop(pg):
    """The laptop budgets: triangles, draw calls, graphics time, a slowed processor, alone and in 3v3. Graphics time and frame rates only count while nothing else uses the card."""
    cdp = pg.context.new_cdp_session(pg)
    for robots in ("none", "full"):
        r = js(pg, """g.opt.robots = arg; const most = [0, 0], see = () => { const i = g.renderer.info.render; most[0] = Math.max(most[0], i.triangles); most[1] = Math.max(most[1], i.calls); }; g.manual(true); g.quality.hold(g.quality.laptop);
          for (const kind of ['practice', 'match']) { g.start(kind, { seed: 3 }); g.pilot(new g.Driver({ slot: 0 })); for (const c of ['chase', 'front', 'top', 'station', 'chase']) { g.camera(c); for (let i = 0; i < 14; i++) { g.step(60); see(); } } } for (let l = g.quality.laptop; l <= g.quality.last; l++) { g.quality.hold(l); g.draw(); see(); } g.quality.set('auto'); g.pilot(null); g.opt.robots = 'none'; g.manual(false); return most;""", robots)
        check(r[0] <= BUDGET[robots] and r[1] <= BUDGET["calls"], f"triangles and draw calls with shadows, laptop look and below, other robots: {robots}", f"{r[0]:,} of {BUDGET[robots]:,} triangles, {r[1]} of {BUDGET['calls']} calls, all cameras")
    r = js(pg, GPU, js(pg, "return g.quality.laptop"))
    if r: check(max(r["none"], r["full"]) <= BUDGET["gpu_ms"], "graphics time per picture with the laptop look, card at full clock", f"{r['none']} ms, 3v3 {r['full']} ms, budget {BUDGET['gpu_ms']} ms, drawn at {r['size'][0]} x {r['size'][1]}; with the card resting between pictures, so at a low clock, {r['noneRest']} and {r['fullRest']} ms")
    else: print("        this browser does not tell graphics time")
    for rate, want in ((4, BUDGET["fps4"]), (6, BUDGET["fps6"])):                                     # without the game's own limit of about 60: a 165 Hz screen shows every third refresh, which is 55
        cdp.send("Emulation.setCPUThrottlingRate", dict(rate=rate)); r = js(pg, """const o = {}; g.quality.hold(g.quality.laptop); for (const k of ['none', 'full']) for (const free of [true, false]) { g.quality.uncapped = free; g.opt.robots = k; g.start('practice', { seed: 3 }); g.pilot(new g.Driver({ slot: 0 })); await wait(2500); const n = g.frames, s = g.sim.time, t = performance.now(); await wait(5000); const T = (performance.now() - t) / 1000; o[k + (free ? '' : 'Cap')] = [+((g.frames - n) / T).toFixed(1), +((g.sim.time - s) / T).toFixed(2)]; } g.quality.uncapped = false; g.quality.set('auto'); g.pilot(null); g.opt.robots = 'none'; g.menu(); return o;"""); cdp.send("Emulation.setCPUThrottlingRate", dict(rate=1))
        check((min(r["none"][0], r["full"][0]) if rate == 4 else r["none"][0]) >= want and r["none"][1] > .97 and (rate > 4 or r["full"][1] > .97), f"processor slowed {rate} times: can draw at least {want} pictures a second{', 3v3 included' if rate == 4 else ''}", f"{r['none'][0]}, 3v3 {r['full'][0]}; with the game's limit on this screen {r['noneCap'][0]} and {r['fullCap'][0]}; game speed {r['none'][1]} and {r['full'][1]}")


@test
def top(pg):
    """A good computer, at the size of its real screens: the top look before play starts, then nothing changes while the camera and the robots move, 3v3 included. This PC draws at the size of a MacBook Pro screen; a real Mac was not there."""
    for w, h, d in ((1920, 1080, 1), (1920, 1107, 1.8), (1571, 822, 2.2)):
        p = new_page(pg.context.browser, viewport=dict(width=w, height=h), device_scale_factor=d); p.goto(pg.url.split("?")[0] + "?seed=5"); p.wait_for_function("document.body.dataset.ready === '1'", timeout=90000)
        r = js(p, """const q = g.quality, first = [q.look.name, q.k], c0 = q.changes; g.opt.robots = 'full'; g.start('match', { seed: 3 }); const c1 = q.changes, gl = g.renderer.getContext(), box = () => [gl.drawingBufferWidth, gl.drawingBufferHeight, g.renderer.shadowMap.enabled, g.arena.look.key.shadow.mapSize.x, g.arena.look.key.shadow.camera.right, ...g.arena.look.key.target.position.toArray(), g.arena.stands.geometry.drawRange.count, ...g.views.map(v => v.batch.meshes[0].geometry.id), g.arena.batches.every(b => b.fine)].join(), a = box(), seen = new Set(), f = [], best = g.views.map(v => v.batch.meshes[0].geometry.attributes.position.count);
          let n = g.frames, l = performance.now(); const T = l; await new Promise(done => { const s = () => { const t = performance.now(), e = (t - T) / 1000; if (g.frames !== n) { n = g.frames; if (e > 1) f.push(t - l); l = t; g.rig.turn(.05 * Math.sin(e * 2), .01 * Math.cos(e)); if (e > 8) g.camera(['chase', 'front', 'top', 'station'][Math.floor(e) % 4]); seen.add(box()); } e < 14 ? requestAnimationFrame(s) : done(); }; requestAnimationFrame(s); }); f.sort((x, y) => x - y); return { first, changes: q.changes - c1, same: seen.size === 1 && seen.has(a), best: best.every(v => v === best[0]), size: a.split(',').slice(0, 2), med: f[f.length >> 1], p99: f[Math.floor(f.length * .99)], n: f.length };""")
        gpu = js(p, GPU, None); check(r["first"] == ["top", 1] and r["changes"] == 0 and r["same"] and r["best"], f"{w} x {h} at {d}: top look before play, and 14 s of 3v3 without any change in size, models, shadows or detail", f"drawn at {' x '.join(r['size'])}, every robot with the best model"); check(r["med"] < 18.6 and r["p99"] < 34, "    and it holds its pace", f"median {r['med']:.1f} ms, slowest 1% {r['p99']:.1f} ms; graphics time at full clock {gpu['none']} ms alone, {gpu['full']} ms in 3v3 ({gpu['fullTris']:,} triangles); at a low clock {gpu['noneRest']} and {gpu['fullRest']}" if gpu else ""); p.context.close()


def headless(job, seeds, parts=4, **env):
    """tune.mjs plays without a picture, in a few processes side by side. Gives one dict for each seed."""
    n = -(-seeds // parts); ps = [subprocess.Popen(["node", "tune.mjs", job], cwd=Path(__file__).parent, stdout=subprocess.PIPE, text=True, encoding="utf-8", env={**os.environ, "JSON": "1", "SEEDS": f"{i * n + 1}-{min(seeds, i * n + n)}", **env}) for i in range(parts)]
    return [json.loads(l[5:]) for p in ps for l in p.communicate()[0].splitlines() if l.startswith("JSON ")]


@test
def three(pg):
    """Whole 3v3 matches without a picture. The player is an Easy driver who only holds the button, three quarters of the time, and presses Climb once."""
    t = time.time(); L = headless("three", 24, HOLD=".75"); t = time.time() - t; n = len(L); q = lambda k: sum(o[k] for o in L); check(n == 24, "24 matches with 24 seeds", f"{t:.0f} s for {n * 159 / 60:.0f} minutes of play, {q('ms') / n:.2f} ms a step")
    check(q("nan") == 0 and q("out") == 0 and q("lost") == 0, "no bad numbers, nobody leaves the field, no Seed is lost"); check(not any(o["stuck"] for o in L), "no robot is stuck for more than 4 s", f"longest {max(o['most'] for o in L)} s"); check(max(o["overlap"] for o in L) < 1.5 and max(o["wall"] for o in L) < 2, "bumpers give way a little, nothing drives through anything", f"robot into robot {max(o['overlap'] for o in L):.1f} in, robot into wall or Silo {max(o['wall'] for o in L):.1f} in, the most in {n} matches")
    bad = [f for o in L for f in o["fouls"] if not f["human"]]; check(not bad, "no rule broken by a computer driver", bad[:3] or f"robots touch for {sum(o['touch'][0] for o in L) / n:.0f} s (partners) and {sum(o['touch'][1] for o in L) / n:.0f} s (opponents) of a match, summed over all pairs")
    up = [sum(o["climbs"][i] for o in L) for i in range(6)]; check(all(o["mine"] > 11 and o["theirs"] > 11 for o in L), "both alliances score in every match", f"mean {q('mine') / n:.0f} to {q('theirs') / n:.0f}"); check(min(up) >= .9 * n and sum(up) >= .95 * 6 * n, "climbs that succeed: player, two partners, three opponents", " ".join(f"{v}/{n}" for v in up))
    won, tie = sum(o["mine"] > o["theirs"] for o in L), sum(o["mine"] == o["theirs"] for o in L); check(.3 <= (won + tie / 2) / n <= .7, "an ordinary Easy player wins about half", f"{won} won, {tie} tied, {n - won - tie} lost")


@test
def hang_together(pg):
    """The player climbs while both partners climb and three opponents play on, from 100 random places."""
    L = headless("hang3", 100); ok = sum(o["climbs"][0] for o in L); check(len(L) == 100 and ok >= 95, "100 climbs with one press, partners climbing at the same time: at least 95 succeed", f"{ok} of {len(L)}; partners {sum(o['climbs'][1] + o['climbs'][2] for o in L)} of {2 * len(L)}")


@test
def robots(pg):
    """The menu, real clicks: old saved choices, every choice of other robots, the start, the numbers, both alliances on the result page."""
    was = [js(pg, "localStorage.setItem('play.opt', JSON.stringify({ robots: arg })); return 1", v) and (pg.reload(), pg.wait_for_function("document.body.dataset.ready === '1'", timeout=90000), js(pg, "return g.opt.robots"))[2] for v in ("opponent", "partner", "both", "nonsense")]; check(was == ["opponents", "teammates", "full", "none"], "old saved choices still mean the same", was)
    js(pg, "g.opt.drive = 'easy'; g.mode()"); got = {}
    for v in ("teammates", "opponents", "full"):
        pg.click(f"#menu [data-opt=robots] button[value={v}]"); skill = pg.is_visible("#menu [data-opt=skill]"); pg.click("#goMatch"); pg.wait_for_timeout(300)
        r = js(pg, """const A = g.sim.active, a = g.bot.alliance, line = b => { const s = b.alliance === 'red' ? -1 : 1, x = [1, -1].flatMap(i => [1, -1].map(j => b.toWorld(i * b.D.FACE * IN, j * b.SY * IN, 0).x / IN * s)); return Math.min(...x) < 217.5 && Math.max(...x) > 215.5; }; let near = 1e9; A.forEach((p, i) => A.forEach((q, j) => { if (j > i) near = Math.min(near, Math.hypot(p.p.x - q.p.x, p.p.y - q.p.y) / IN); }));
          return { mine: A.filter(b => b.alliance === a).length, theirs: A.filter(b => b.alliance !== a).length, held: A.every(b => b.held.length === 1), line: A.every(line), near, numbers: A.map(b => b.number), stock: g.sim.field.doors.map(d => d.stock.length), mark: g.arena.zup.children.some(o => o.geometry?.type === 'RingGeometry' && o.visible), theirsShown: !document.getElementById('theirs').classList.contains('off') };"""); got[v] = r
        check([r["mine"], r["theirs"]] == {"teammates": [3, 1 - 1], "opponents": [1, 3], "full": [3, 3]}[v] and skill == (v != "teammates") and r["held"] and r["line"] and r["near"] > 48 and len(set(r["numbers"])) == len(r["numbers"]) and r["numbers"][0] == "OPUS" and r["mark"] and r["theirsShown"] == (v != "teammates"), f"{v}: {r['mine']} against {r['theirs']}, one Seed each, on the starting line, own numbers, floor mark", f"{r['numbers']}, at least {r['near']:.0f} in apart, Seeds with the human players {r['stock']}"); pg.keyboard.press("Escape"); pg.wait_for_timeout(250); pg.click("#toMenu"); pg.wait_for_timeout(200)
    check(js(pg, "return JSON.parse(localStorage.getItem('play.opt')).robots") == "full" and sum(got["full"]["stock"]) == 54, "the choice is saved, and 60 Seeds are in play")
    snap(pg, "menu_3v3"); pg.click("#goMatch"); pg.wait_for_timeout(1300); snap(pg, "3v3_start"); r = js(pg, """g.manual(true); g.quality.settle(1e9); const s = g.sim, A = g.assist; g.ui.autoPilot = new g.Driver({ slot: 0 }); let n = 0; while (s.phase !== 'teleop' || s.clock > 74) { g.step(1, false); if (n++ > 2e4) break; } g.draw(); return n;"""); snap(pg, "3v3_middle")
    js(pg, "g.pilot(new g.Driver({ slot: 0 })); const s = g.sim; while (s.clock > 7) g.step(1, false); for (let i = 0; i < 40; i++) g.step(2);"); snap(pg, "3v3_last_seconds")
    r = js(pg, "const s = g.sim; while (s.phase !== 'over') g.step(1, false); g.draw(); await wait(1700); const T = document.getElementById('over').innerText; return { text: T, red: s.total('red'), blue: s.total('blue'), rows: [...document.querySelectorAll('#sumBots tr')].length, parts: s.score };"); snap(pg, "3v3_results"); win = "Tie" if r["red"] == r["blue"] else ("Red" if r["red"] > r["blue"] else "Blue") + " wins"
    check(win in r["text"] and str(r["red"]) in r["text"] and str(r["blue"]) in r["text"] and "Auto: Silos" in r["text"] and r["rows"] == 7 and all(sum(v.values()) == r[k] for k, v in r["parts"].items()), "the result page shows both alliances, who won, the parts and all six robots", f"red {r['red']}, blue {r['blue']}"); pg.click("#toMenu2")
    js(pg, "g.manual(false); g.pilot(null); g.quality.settle(500); g.start('practice', { seed: 2 }); await wait(600);"); a = js(pg, "return g.sim.active.length"); pg.wait_for_timeout(2500); r = js(pg, "return g.sim.active.slice(1).map(b => b.stats.dist)"); check(a == 6 and sum(v > .5 for v in r) >= 4, "practice with other robots: they play too", [round(v, 1) for v in r]); js(pg, "g.opt.robots = 'none'; localStorage.removeItem('play.opt'); g.menu()")


@test
def phones(pg):
    """3v3 on a phone, sideways and upright: nothing cut off, every button in reach, pictures to look at."""
    for name, w, h in (("sideways", 844, 390), ("upright", 390, 844)):
        ph = new_page(pg.context.browser, viewport=dict(width=w, height=h), device_scale_factor=2, has_touch=True, is_mobile=True, user_agent="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36"); ph.goto(pg.url.split("?")[0] + "?seed=5"); ph.wait_for_function("document.body.dataset.ready === '1'", timeout=90000); ph.tap("#menu [data-opt=robots] button[value=full]"); ph.wait_for_timeout(150)
        FIT = "const p = document.querySelector(arg + ' .panel'), r = p.getBoundingClientRect(); return p.scrollWidth <= p.clientWidth && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && [...p.querySelectorAll('button')].every(b => { const q = b.getBoundingClientRect(); return !q.width || q.left >= r.left && q.right <= r.right; })"
        a = js(ph, FIT, "#menu"); snap(ph, f"3v3_phone_{name}_menu"); ph.tap("#goMatch"); ph.wait_for_timeout(1300); n = js(ph, "return g.sim.active.length"); snap(ph, f"3v3_phone_{name}_start")
        js(ph, "g.manual(true); g.quality.settle(1e9); g.ui.autoPilot = new g.Driver({ slot: 0 }); const s = g.sim; while (s.phase !== 'teleop' || s.clock > 74) g.step(1, false); g.pilot(new g.Driver({ slot: 0 })); for (let i = 0; i < 30; i++) g.step(2); await wait(1500); g.draw();"); snap(ph, f"3v3_phone_{name}_middle")
        js(ph, "const s = g.sim; while (s.clock > 7) g.step(1, false); for (let i = 0; i < 40; i++) g.step(2);"); snap(ph, f"3v3_phone_{name}_last_seconds")
        js(ph, "const s = g.sim; while (s.phase !== 'over') g.step(1, false); g.draw(); await wait(1700);"); b = js(ph, FIT, "#over"); c = js(ph, "return ['again', 'toMenu2'].every(i => { const r = document.getElementById(i).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })"); snap(ph, f"3v3_phone_{name}_results"); ph.tap("#toMenu2"); ph.wait_for_timeout(200)
        check(a and b and c and n == 6 and js(ph, "return g.state().screen") == "menu", f"phone {name}: menu and results fit, all buttons in reach, six robots", [a, b, c, n]); ph.context.close()


@test
def foreign(pg):
    """Browser extensions put their own blocks into the page. Layout and input must not care."""
    p = new_page(pg.context.browser, viewport=dict(width=1440, height=900)); p.goto(pg.url.split("?")[0] + "?seed=5"); p.wait_for_function("document.body.dataset.ready === '1'", timeout=90000)
    BOX = "return ['view', 'menu', 'goMatch', 'goPractice', 'hud', 'bar', 'silos', 'robot', 'prompt', 'hint'].map(i => { const r = document.getElementById(i).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); })"
    ADD = """for (const [css, at] of [['height:300px;background:#f00', 'afterbegin'], ['position:fixed;inset:0;pointer-events:none;z-index:9', 'afterbegin'], ['height:500px;width:3000px;display:grid', 'beforeend'], ['position:fixed;right:0;bottom:0;width:12px;height:12px', 'beforeend'], ['position:absolute;top:2000px;height:900px;width:20px', 'beforeend']]) { const d = document.createElement('div'); d.style.cssText = css; d.className = 'foreign'; document.body.insertAdjacentElement(at, d); }"""
    menu = js(p, BOX); js(p, ADD); check(js(p, BOX) == menu, "foreign blocks, static and fixed, before and after ours: the menu stays where it is"); p.click("#goPractice"); p.wait_for_timeout(700); js(p, "g.sim.feeding = () => false; g.manual(true); g.draw();"); a = js(p, BOX); js(p, "document.querySelectorAll('.foreign').forEach(e => e.remove()); g.draw();"); check(js(p, BOX) == a, "the game too"); js(p, ADD + "g.manual(false);")
    r = js(p, "return [g.state().x, g.state().y, g.rig.yaw, document.pointerLockElement?.id, scrollY]"); p.keyboard.down("w"); p.wait_for_timeout(600); p.keyboard.up("w"); p.mouse.move(700, 400); p.wait_for_timeout(60); r[2] = js(p, "return g.rig.yaw"); p.mouse.move(1000, 400, steps=6); p.wait_for_timeout(80); e = js(p, "return [g.state().x, g.state().y, g.rig.yaw, scrollY]"); check(math.hypot(e[0] - r[0], e[1] - r[1]) > 25 and abs(e[2] - r[2]) > .3 and r[3] == "view" and e[3] == 0, "and keys, mouse and mouse capture work", f"drove {math.hypot(e[0] - r[0], e[1] - r[1]):.0f} in, camera {(e[2] - r[2]) * 57.3:.0f} deg"); p.context.close()


@test
def memory(pg):
    """Ten minutes of play with restarts, stepped quickly: nothing may pile up."""
    cdp = pg.context.new_cdp_session(pg); cdp.send("HeapProfiler.enable")
    def heap(): cdp.send("HeapProfiler.collectGarbage"); return cdp.send("Runtime.getHeapUsage")["usedSize"] / 1e6
    js(pg, "g.manual(true); g.opt.robots = 'full'; g.start('match', { seed: 4 }); g.pilot(new g.Driver({ slot: 0 })); for (let i = 0; i < 90; i++) g.step(8);"); log = []; info = "const m = g.renderer.info; return [m.memory.geometries, m.memory.textures, m.programs.length, g.arena.scene.children.length + g.arena.zup.children.length]"; first = js(pg, info)
    for m in range(5): js(pg, "for (let i = 0; i < 1800; i++) g.step(8); g.start(arg % 2 ? 'match' : 'practice', { seed: arg + 5 });", m); log.append(heap())
    last = js(pg, info); js(pg, "g.pilot(null); g.opt.robots = 'none'; g.manual(false); g.menu()"); check(first == last and log[-1] - log[0] < 3, "10 minutes with six robots: memory stays level", f"script memory {', '.join(f'{v:.1f}' for v in log)} MB; geometries, textures, programs, nodes {last}")


@test
def no_card(pg):
    """A browser without a graphics card gets a picture and a way in, not a frozen page."""
    b = pg.context.browser.browser_type.launch(channel="msedge", headless=True, args=["--disable-gpu", "--enable-unsafe-swiftshader"]); p = new_page(b, viewport=dict(width=1280, height=720)); p.goto(pg.url.split("?")[0]); p.wait_for_timeout(4000); r = p.evaluate("[document.getElementById('loading').innerText, !!window.game]"); check(not r[1] and ("Open anyway" in r[0] or "not available" in r[0]), "without a graphics card: explains itself and stops", r[0].split("\n")[0]); snap(p, "no_card"); b.close()


@test
def subfolder(pg):
    """The same page from a subfolder of some website: every address must be relative."""
    class H(http.server.SimpleHTTPRequestHandler):
        extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm"}
        def translate_path(self, path):
            p = path.split("?")[0]; at = "/some/where/"
            if not p.startswith(at): return str(ROOT / "nothing here")
            p = p[len(at):]; return str(ROOT / p if p.startswith("build/") else ROOT / "web" / p)
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); p = new_page(pg.context.browser); bad = []; p.on("response", lambda r: bad.append(r.url) if r.status >= 400 else None); p.on("pageerror", lambda e: bad.append(str(e)[:200])); size = []; p.on("response", lambda r: size.append(int(r.headers.get("content-length") or 0)))
    p.goto(f"http://127.0.0.1:{srv.server_port}/some/where/play/index.html"); p.wait_for_function("document.body.dataset.ready === '1'", timeout=90000); p.click("#goPractice"); p.wait_for_timeout(500); check(js(p, "return g.state().screen") == "play" and not bad, "runs from /some/where/play/", f"{sum(size) / 1e6:.1f} MB loaded {'; '.join(bad[:3])}"); p.context.close(); srv.shutdown()


@test
def pieces(pg):
    """Scripted input, stepped by hand: collect, shoot, Silo release, Barn Door, climb."""
    js(pg, "g.manual(true); g.start('practice', { seed: 9, floor: 0, preload: 0 }); g.sim.feeding = () => false;")
    r = js(pg, """const s = g.sim, take = () => { for (const d of s.field.doors) if (d.stock.length) return d.stock.pop(); }, lay = (x, y, yaw) => { const e = take(); e.state = 'field'; s.place(e, x * IN, y * IN, .075, yaw); return e; };
      lay(-150, 0, .4); lay(-128, 3, 1.3); const side = lay(-150, 15.5, 0), y0 = side.p.y; g.bot.reset({ x: -200 * IN, y: 0, yaw: 0 }); g.bot.enabled = true; g.input({ vx: .5 }); let most = 0; for (let i = 0; i < 260; i++) { g.step(1, false); most = Math.max(most, g.bot.held.length); } return { held: g.bot.held.length, state: side.state, moved: Math.hypot(side.p.x + 150 * IN, side.p.y - y0) / IN };""")
    check(r["held"] == 2, "two Seeds in the path are collected", f"held {r['held']}"); check(r["state"] == "field" and r["moved"] > 6, "a Seed beside the gap is pushed by the bumper", f"moved {r['moved']:.0f} in")
    r = js(pg, """const s = g.sim, o = s.field.openings.find(o => o.alliance === 'red' && o.name === 'Near Silo'), log = []; s.on((t, d) => { if (t === 'shot') log.push(+s.time.toFixed(2)); });
      g.bot.reset({ x: o.x, y: o.y + o.ny * 90 * IN, yaw: 0 }); g.bot.enabled = true; g.input({ shoot: true }); const t0 = s.time; g.step(300, false); return { log: log.map(t => +(t - t0).toFixed(2)), silo: g.bot.stats.silo, count: o.count };""")
    check(r["silo"] == 2 and r["count"] == 2, "both go into the Silo and are counted", f"shots at {r['log']} s")
    r = js(pg, """const s = g.sim, o = s.field.openings.find(o => o.alliance === 'red' && o.name === 'Near Silo'), need = o.need, before = s.total('red'); let n = 0; while (o.releases === 0 && n++ < 14) { const e = (() => { for (const d of s.field.doors) if (d.stock.length) return d.stock.pop(); })(); s.stash(e, s.field.doors[0]); s.field.doors[0].stock.pop(); e.state = 'held'; e.where = g.bot; g.bot.held.push({ seed: e, s: g.bot.s1, v: 0, oy: 0, oz: 0, qr: { x: 0, y: 0, z: 0, w: 1 }, spin: 0, rel: { x: 0, y: 0, z: 0 } }); g.input({ shoot: true, intake: 'off' }); g.step(170, false); }
      g.step(90, false); g.input({ intake: 'off' }); g.step(700, false); return { need, releases: o.releases, pts: s.score.red.siloTele, floor: s.seeds.filter(e => e.state === 'field' && Math.hypot(e.p.x - o.x, e.p.y - o.y) < 3).length, inside: s.seeds.filter(e => e.state === 'inner').length };""")
    check(r["releases"] == 1 and r["pts"] == 11, "the opening releases for 11 points", f"after {r['need']} Seeds"); check(r["floor"] >= r["need"] - 1, "released Seeds roll out in front", f"{r['floor']} on the floor, {r['inside']} still inside")
    r = js(pg, """const s = g.sim, p = s.field.ports.find(p => p.alliance === 'red'); g.start('practice', { seed: 9, floor: 0, preload: 2 }); s.feeding = () => false; g.bot.reset({ x: p.x + p.nx * .75, y: p.y + p.ny * .75, yaw: Math.atan2(-p.ny, -p.nx) + .25 }); g.bot.enabled = true; g.input({ shoot: true, target: 'door' }); g.step(420, false); return { door: g.bot.stats.door, pts: s.score.red.door };""")
    check(r["door"] == 2 and r["pts"] == 2, "Barn Door port counts 1 point per Seed", json.dumps(r))
    r = js(pg, """const s = g.sim; g.start('practice', { seed: 9, floor: 0, preload: 0 }); s.feeding = () => false; g.bot.reset({ x: -240 * IN, y: 20 * IN, yaw: .15 }); g.bot.enabled = true; g.input({ hooks: true }); g.step(110, false); const out = g.bot.hooks.out; g.input({ vx: -.7 }); let n = 0; while (!g.bot.hooks.caught.every(Boolean) && n++ < 500) g.step(1, false); g.input({}); g.step(60, false); g.bot.enabled = false; g.step(400, false); return { out, n, ...g.state() };""")
    check(r["out"] and all(r["hooks"]["caught"]), "hooks release and catch the Barn's top edge", f"{r['n'] / 120:.1f} s from the carpet"); check(r["climb"] == "supported" and abs(r["x"] + 315.84) < .6 and abs(r["z"] - 9.3) < .5, "robot rests where the CAD pose says, power off", f"x {r['x']:.1f} (CAD -315.8), z {r['z']:.1f} (CAD 9.3)")
    js(pg, "g.manual(false); g.input(null)")


@test
def match(pg):
    """A whole match, driven by the scripted driver and stepped as fast as the PC allows."""
    r = js(pg, """delete g.sim.feeding; g.manual(true); g.opt.robots = 'none'; g.start('match', { seed: 21 }); const s = g.sim, seen = []; s.on((t, d) => { if (t === 'phase') seen.push([d, +s.time.toFixed(2)]); }); g.pilot(new g.Pilot('cycle')); g.ui.autoPilot = new g.Pilot('auto'); const t0 = performance.now(); let n = 0, early = null; while (s.phase !== 'over' && n++ < 30000) { g.step(1, false); if (s.phase === 'teleop' && s.clock < 1 && !early) early = g.state(); } g.draw(); await wait(200); return { seen, ms: performance.now() - t0, end: g.state(), early, html: document.getElementById('sumTotal').textContent };""")
    e = r["end"]; p = e["parts"]; rel = sum(o["releases"] for o in e["openings"] if o["alliance"] == "red"); times = dict(r["seen"])
    check(abs(times["gap"] - times["auto"] - 15) < .05 and abs(times["settle"] - times["teleop"] - 135) < .05, "15 s auto and 2:15 teleop", json.dumps(r["seen"])); check(p["leave"] == 2, "left the starting area in auto: 2 points"); check(rel >= 2 and p["siloTele"] == 11 * rel, "Silo points = 11 x releases", f"{rel} releases"); check(p["barn"] == 10 and e["climb"] == "supported", "10 points for the Barn, given after the match ends", f"at 1 s left: {r['early']['parts']['barn']}")
    check(e["score"] == 2 + 11 * rel + 10 + p["door"] == int(r["html"]), "total matches its parts and the results screen", e["score"]); check(e["stats"]["silo"] + e["stats"]["door"] <= e["stats"]["shots"] and sum(e["seeds"].values()) == 60, "all 60 Seeds accounted for", json.dumps(e["seeds"])); print("        stats", json.dumps({k: v for k, v in e["stats"].items() if k != "cycles"}), f"simulated in {r['ms'] / 1000:.1f} s"); snap(pg, "results"); js(pg, "g.pilot(null); g.manual(false); g.menu()")


@test
def hidden(pg):
    js(pg, "g.start('practice', { seed: 2 }); await wait(200); Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange'));"); t = js(pg, "return g.sim.time"); pg.wait_for_timeout(500)
    check(js(pg, "return g.sim.time") == t, "hidden tab stops the simulation"); js(pg, "Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); await wait(200);"); check(js(pg, "return g.state().screen") == "pause", "and comes back paused"); js(pg, "g.pause(false)")


@test
def speed(pg):
    """Frame rate at 2560 x 1440 with the Best picture and a robot playing, for one and for six robots. Not vsynced in headless Edge, so it can pass 60."""
    pg.set_viewport_size(dict(width=2560, height=1440)); info = js(pg, "const gl = g.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'unknown'"); print("        GPU:", info)
    for robots in ("none", "full"):
        r = js(pg, """g.opt.robots = arg; g.quality.set('best'); g.quality.uncapped = true; g.start('practice', { seed: 3 }); g.camera('chase'); g.pilot(new g.Pilot('cycle')); await wait(1500); const t = []; let l = performance.now(); await new Promise(d => { const f = n => { t.push(n - l); l = n; t.length > 420 ? d() : requestAnimationFrame(f); }; requestAnimationFrame(f); }); t.shift(); t.sort((a, b) => a - b); const i = g.renderer.info.render; return { med: t[t.length >> 1], p99: t[Math.floor(t.length * .99)], tris: i.triangles, calls: i.calls, pr: g.renderer.getPixelRatio() };""", robots)
        check(r["med"] < 16.9 and r["p99"] < 34, f"60 fps at 1440p, other robots: {robots}", f"median {1000 / r['med']:.0f} fps, slowest 1% {1000 / r['p99']:.0f} fps, {r['tris'] / 1e6:.2f}M triangles, {r['calls']} calls, scale {r['pr']:.2f}")
    js(pg, "g.quality.uncapped = false; g.quality.set('auto'); g.pilot(null); g.opt.robots = 'none'; g.menu()"); pg.set_viewport_size(dict(width=1920, height=1080))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--url"); ap.add_argument("--only"); a = ap.parse_args(); srv = None; url = a.url
    if not url:
        url = "http://localhost:8037"; srv = subprocess.Popen([sys.executable, str(ROOT / "run.py"), "--serve-only", "--port", "8037"], cwd=ROOT)
        for _ in range(50):
            try: urllib.request.urlopen(url + "/play/", timeout=1).read(1); break
            except OSError: time.sleep(.1)
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(channel="msedge", headless=True, args=ARGS); pg = new_page(b, viewport=dict(width=1920, height=1080)); errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" else None); ext = []; pg.on("request", lambda r: ext.append(r.url) if not r.url.startswith((url, "data:", "blob:")) else None)
            t = time.time(); pg.goto(url + "/play/?keep=1"); pg.wait_for_function("document.body.dataset.ready === '1'", timeout=90000); print(f"loaded in {time.time() - t:.1f} s from {js(pg, 'return g.base')}")
            if "native code" in js(pg, "return Element.prototype.requestPointerLock.toString()"): sys.exit("the mouse stand-in is missing: stopping before the PC's real mouse gets captured")
            for f in TESTS:
                if a.only and f.__name__ not in a.only.split(","): continue
                print(f.__name__); f(pg)
            check(not errs, "no page errors", "; ".join(errs[:3])); check(not ext, "no request leaves this PC", "; ".join(ext[:3])); b.close()
    finally:
        if srv: srv.terminate()
    bad = [w for ok, w, _ in LOG if not ok]; print(f"\n{len(LOG) - len(bad)} of {len(LOG)} checks passed" + (": FAILED " + "; ".join(bad) if bad else "")); sys.exit(bool(bad))


if __name__ == "__main__":
    main()
