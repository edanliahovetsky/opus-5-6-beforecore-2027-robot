#!/usr/bin/env python3
"""Laptop budgets: what the robot page and the report may cost, and that browser extensions cannot push the pages apart.

    python tools/budgets.py                        the project itself, on a port of its own
    python tools/budgets.py http://host/robot/     a finished copy, for example share/ behind any web server
    python tools/budgets.py --only inspector       one part: load, modes, inspector, pages, layout

Needs requirements-dev.txt, Microsoft Edge and a graphics card. GPU times come from timer queries on this card. As a rough guide an RX 6600 XT is 5 to 6
times faster than Iris Xe and 20 to 25 times faster than UHD 620, so 2 ms here is about 11 ms and 45 ms there (which then draws fewer pixels while moving).
"""
import subprocess
import sys
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
MAX = dict(triangles=1_400_000, calls=200, gpu=3.2, load=5.0, block=200, memory=600, explode=30)
FAILED, NOISE = [], []

# Steps the camera by hand and times each frame on the card.
TIME = """async () => { const I = inspector, X = I.app, st = X.studio, gl = st.r.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), y0 = X.rig.goal.yaw, qs = []; let calls = 0, tris = 0; await I.settle();
  for (let i = 0; i < 48; i++) { X.rig.to({ yaw: y0 + i * 7.5 }, 0); X.rig.update(0); X.S.cuts(X.closed()); const q = ext && gl.createQuery(); if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q); st.scale = I.gpu.scale; st.frame(X.rig.cam, { moving: true, closed: X.closed() }); if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); qs.push(q); } calls = Math.max(calls, st.stats.calls); tris = Math.max(tris, st.stats.triangles); if (i % 2) await new Promise(r => setTimeout(r)); }
  await new Promise(r => setTimeout(r, 400)); const t = qs.map(q => gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) ? gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6 : NaN).filter(isFinite).sort((a, b) => a - b); X.rig.to({ yaw: y0 }, 0); X.wake(); return { calls, tris, ms: t.length ? t[t.length >> 1] : null }; }"""
FULLVIEW = "body{display:block!important}#view{position:fixed!important;inset:0!important}#index,#drawer{display:none!important}"
BLOCKS = "window.__blocks = []; new PerformanceObserver(l => { for (const e of l.getEntries()) __blocks.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true });"
# Drags a slider back and forth for two seconds and returns frames drawn per second.
DRAG = """async n => { const r = [...document.querySelectorAll('#dock input[type=range], #sheet input[type=range]')][n], a = +r.min, b = +r.max, st = inspector.app.studio, f = st.frame; let drawn = 0; st.frame = function (...x) { drawn++; return f.apply(this, x); }; const t0 = performance.now(); let t = t0;
  while (t - t0 < 2000) { r.value = a + (b - a) * (.5 - .5 * Math.cos((t - t0) / 320)); r.dispatchEvent(new Event('input', { bubbles: true })); t = await new Promise(requestAnimationFrame); } delete st.frame; return drawn / (t - t0) * 1000; }"""

# Extensions put empty blocks of their own into <body>, before or after the page's. Nothing of the page may move.
LAYOUT = """async () => { const kids = [...document.body.children].filter(e => !/SCRIPT|STYLE/.test(e.tagName)), all = kids.flatMap(e => [e, ...e.querySelectorAll('*')]).slice(0, 400), box = () => all.map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); }), a = box();
  for (let i = 0; i < 3; i++) { document.body.prepend(document.createElement('div')); document.body.append(document.createElement('extension-root')); } for (const e of document.querySelectorAll('extension-root')) e.style.display = 'block'; await new Promise(r => setTimeout(r, 400)); const b = box(); return a.filter((v, i) => v !== b[i]).length; }"""


def check(name, value, limit, unit="", least=False):
    ok = value is not None and (value >= limit if least else value <= limit)
    if not ok:
        FAILED.append(name)
    print(f"{'ok  ' if ok else 'FAIL'} {name}: {value if value is None else round(value, 2):,}{unit} ({'at least' if least else 'at most'} {limit:,.4g})" if value is not None else f"FAIL {name}: no value", flush=True)


def watch(page):
    page.on("pageerror", lambda e: NOISE.append(str(e)[:300]))
    page.on("console", lambda m: NOISE.append(m.text[:300]) if m.type == "error" or "GL_" in m.text or "THREE." in m.text else None)
    return page


def private_mb(pids):
    """Private memory of these processes. Windows only."""
    r = subprocess.run(["powershell", "-NoProfile", "-Command", f"(Get-Process -Id {','.join(map(str, pids))} | measure PrivateMemorySize64 -Sum).Sum"], capture_output=True, text=True)
    return float(r.stdout.strip() or 0) / 1e6


def main():
    args = sys.argv[1:]
    only = args[args.index("--only") + 1] if "--only" in args else None
    base = next((a for a in args if a.startswith("http")), None)
    if not base:
        import run
        web = run.make_server(0)
        threading.Thread(target=web.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{web.server_port}/"
    want = lambda part: only in (None, part)
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge", headless=True, args=["--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-webgl-developer-extensions"])
        root = b.new_browser_cdp_session()
        procs = lambda: {q["id"]: q["type"] for q in root.send("SystemInfo.getProcessInfo")["processInfo"]}
        size = dict(width=1920, height=1080)
        # The display clock of this browser: everything else is measured against it.
        page = b.new_page(viewport=size)
        hz = page.evaluate("async () => { const t0 = performance.now(); let n = 0; while (performance.now() - t0 < 1000) { await new Promise(requestAnimationFrame); n++; } return n / (performance.now() - t0) * 1000; }")
        before = private_mb([i for i, t in procs().items() if t == "GPU"]) if want("inspector") else 0
        smooth = .85 * min(60, hz / max(1, round(hz / 60)))                    # the pages draw about 60 frames a second on any display
        print(f"{base}, this browser shows {hz:.0f} frames a second, so {smooth:.0f} counts as smooth\n")
        if want("inspector"):
            page = watch(b.new_page(viewport=size))
            old = set(procs())
            page.goto(base + "index.html?detail=light")
            page.wait_for_function("window.inspector?.ready", timeout=60000)
            page.wait_for_timeout(5000)
            page.evaluate("inspector.settle()")
            page.wait_for_timeout(300)
            drawn = page.evaluate("async () => { const st = inspector.app.studio, n = {}; for (const k of ['frame', 'present']) { const f = st[k]; n[k] = 0; st[k] = function (...a) { n[k]++; return f.apply(this, a); }; } await new Promise(r => setTimeout(r, 3000)); delete st.frame; delete st.present; return n.frame + n.present; }")
            check("frames drawn in 3 s without input", drawn, 0)
            now = procs()
            mine = [i for i, t in now.items() if t == "renderer" and i not in old] or [i for i, t in now.items() if t == "renderer"]
            page.context.new_cdp_session(page).send("HeapProfiler.collectGarbage")
            page.wait_for_timeout(500)
            memory = lambda: private_mb(mine) + private_mb([i for i, t in now.items() if t == "GPU"]) - before
            check("memory of the robot page, with its share of the graphics process", memory(), MAX["memory"], " MB")
            page.evaluate("async () => { await inspector.setDetail(true); await inspector.settle(); }")
            page.context.new_cdp_session(page).send("HeapProfiler.collectGarbage")
            page.wait_for_timeout(1500)
            print(f"     with full detail, which only loads on a computer that proved to be quick: {memory():.0f} MB")
            page.close()
        if want("modes"):
            page = watch(b.new_page(viewport=size))
            page.goto(base + "index.html?detail=light")
            page.add_style_tag(content=FULLVIEW)
            page.wait_for_function("window.inspector?.ready", timeout=60000)
            for name, js in [("orbit", ""), ("orbit, electronics", "inspector.mode('electronics')"), ("orbit, power train", "inspector.mode('power')"), ("orbit, X-ray", "inspector.mode('model'); inspector.app.setXray(true)"), ("orbit, exploded", "inspector.app.setXray(false); inspector.explode(1); inspector.app.fit()"), ("orbit, cut open", "inspector.explode(0); inspector.cut('y', 0); inspector.app.fit()")]:
                page.evaluate(f"async () => {{ {js}; await inspector.settle(); }}")
                r = page.evaluate(TIME)
                check(f"{name}, triangles", r["tris"], MAX["triangles"])
                check(f"{name}, draw calls", r["calls"], MAX["calls"])
                if r["ms"] is None:
                    print("     no GPU timer here")
                else:
                    check(f"{name}, GPU time of a frame at 1920x1080", r["ms"], MAX["gpu"], " ms")
            page.close()
        if want("load"):
            page = watch(b.new_page(viewport=size))
            page.add_init_script(BLOCKS)
            cpu = page.context.new_cdp_session(page)
            cpu.send("Emulation.setCPUThrottlingRate", dict(rate=4))
            page.goto(base + "index.html#positions")
            page.wait_for_function("window.inspector?.ready", timeout=90000)
            start = page.evaluate("inspector.stats().loadMs")
            check("4x slower CPU: usable after", start / 1000, MAX["load"], " s")
            page.wait_for_timeout(9000)
            page.evaluate("inspector.settle()")
            at = page.evaluate("performance.now()")
            for name, js, n, least in [("hood slider", "inspector.go('positions'); inspector.app.ui.openPane('joints')", "Hood", smooth), ("exploded slider", "inspector.go('exploded')", "Exploded", MAX["explode"])]:
                page.evaluate(js)
                page.wait_for_timeout(300)
                k = page.evaluate("n => [...document.querySelectorAll('#dock input[type=range], #sheet input[type=range]')].findIndex(r => r.closest('.sl')?.textContent.startsWith(n))", n)
                check(f"4x slower CPU: {name}", page.evaluate(DRAG, k), least, " frames a second", least=True)
            page.evaluate("async () => { inspector.explode(0); await inspector.settle(); inspector.play(); await new Promise(r => setTimeout(r, 1500)); inspector.resetStats(); await new Promise(r => setTimeout(r, 6000)); }")
            s = page.evaluate("inspector.stats()")
            check("4x slower CPU: match cycle", s["frames"] / 6 if s["frames"] < 240 else s["fpsMedian"], smooth, " frames a second", least=True)
            blocks = page.evaluate("__blocks")
            page.wait_for_timeout(100)
            late = [d for t, d in blocks if t > start + 100]
            print("     long tasks after the start:", sorted(late, reverse=True)[:8], "of them while playing:", max([d for t, d in blocks if t > at] or [0]))
            check("4x slower CPU: longest block after the start", max(late or [0]), MAX["block"], " ms")
            page.close()
        if want("pages"):
            for name, path in [("report", "how/index.html")]:
                page = watch(b.new_page(viewport=size))
                got = []
                page.on("request", lambda r: got.append(r.url))
                page.add_init_script("window.__raf = 0; const q = requestAnimationFrame; window.requestAnimationFrame = f => { __raf++; return q(f); };")
                page.goto(base + path)
                page.wait_for_timeout(1500)
                n0 = page.evaluate("__raf")
                page.wait_for_timeout(1500)
                check(f"{name}: animation frames asked for at rest", page.evaluate("__raf") - n0, 0)
                check(f"{name}: endless animations", page.evaluate("document.getAnimations().filter(a => a.playState === 'running').length"), 0)
                check(f"{name}: 3D canvases", page.evaluate("document.querySelectorAll('canvas').length"), 0)
                check(f"{name}: film files fetched before play", sum(".mp4" in u for u in got), 0)
                check(f"{name}: pictures without a size", page.evaluate("[...document.images].filter(i => !(i.getAttribute('width') && i.getAttribute('height')) && getComputedStyle(i).aspectRatio === 'auto' && getComputedStyle(i).position !== 'absolute').length"), 0)
                page.close()
        if want("layout"):
            for w, h in ((1920, 1107), (390, 844)):
                for name, path in [("robot", "index.html?detail=light"), ("film", "watch/index.html"), ("report", "how/index.html"), ("game", "play/index.html")]:
                    page = watch(b.new_page(viewport=dict(width=w, height=h)))
                    page.goto(base + path)
                    page.wait_for_function("window.inspector?.ready", timeout=60000) if name == "robot" else page.wait_for_timeout(1500)
                    if name == "robot":                                          # the opening move ends first
                        page.evaluate("inspector.settle()")
                    if name == "film":
                        page.evaluate("document.querySelector('video').pause()")
                    page.wait_for_timeout(700)
                    full = page.evaluate("(document.querySelector('#view') || document.body).getBoundingClientRect().bottom - innerHeight") if name in ("robot", "game") else 0
                    check(f"{name}, {w} x {h}: pixels of the window left empty", max(0, -full), 1)
                    check(f"{name}, {w} x {h}: elements moved by an extension", page.evaluate(LAYOUT), 0)
                    page.close()
        b.close()
    for n in dict.fromkeys(NOISE):
        FAILED.append("console")
        print("FAIL console:", n)
    sys.exit(f"\n{len(FAILED)} over budget: {', '.join(FAILED)}" if FAILED else print("\nall within budget"))


if __name__ == "__main__":
    main()
