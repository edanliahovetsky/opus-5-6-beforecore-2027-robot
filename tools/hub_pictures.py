#!/usr/bin/env python3
"""Still pictures of the robot from the current model. Run it after a CAD change, then tools/build_share.py.

    python tools/hub_pictures.py [name ...]        start card exploded wires section

start (shown when the browser has no 3D) and card (link preview) go to web/shared/hub, the others to web/how/img. A picture with a graphics error in the
console, or one that is mostly empty, is not written and the run fails. Needs requirements-dev.txt and Microsoft Edge. film.jpg is a frame of the film and
play.jpg a picture of the game, both made by hand.
"""
import functools
import http.server
import io
import sys
import threading
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
HUB = ROOT / "web/shared/hub"
HOW = {"exploded", "wires", "section"}          # these go to web/how/img, 1200x750
CSS = "body{display:block!important}#view{position:fixed!important;inset:0!important}#view:before,.site,.sitebar,#title,#labels,#tools,#more,#cube,#dock,#drawer,#tip{display:none!important}"
FONT = "'Segoe UI Variable Display','Segoe UI',sans-serif"
FILLED = {"start": .13, "exploded": .08, "wires": .13, "section": .1, "card": .13}          # less than this share of the picture filled: something is missing
SHOTS = {                                   # name: (address, camera), all without the interface
    "start": ("", ""),
    "exploded": ("#exploded", "I.orbit(X.rig.goal.yaw, X.rig.goal.pitch, X.rig.goal.d * .86);"),
    "wires": ("#electronics", ""),
    "section": ("#section", "I.orbit(X.rig.goal.yaw, X.rig.goal.pitch, X.rig.goal.d * .9);"),
    "card": ("", """X.fit(-38, 17, 0); await I.settle(); const g = X.rig.goal, a = g.yaw * Math.PI / 180; g.d *= 1.2; g.t.x += Math.sin(a) * .23; g.t.z += Math.cos(a) * .23; g.t.y += .01; I.orbit(g.yaw, g.pitch);
        const d = document.createElement('div'); d.innerHTML = `<div style="position:fixed;inset:0;background:linear-gradient(90deg,#08090af0 0,#08090a99 24%,#08090a00 46%);z-index:50"></div><div style="position:fixed;left:60px;top:50%;transform:translateY(-50%);z-index:51;font:750 104px/1 FONT;letter-spacing:-.045em;color:#f3f4f6">OPUS<div style="font:400 27px/1.3 FONT;letter-spacing:-.005em;color:#a9afb7;margin:16px 0 0 5px">BeforeCore 2027 robot</div><div style="width:44px;height:4px;border-radius:2px;background:#ffb224;margin:26px 0 0 6px"></div></div>`; document.body.append(d);""".replace("FONT", FONT)),
}


class Files(http.server.SimpleHTTPRequestHandler):
    """web/ at the root and build/ next to it, as in run.py."""
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript", ".js": "text/javascript"}

    def translate_path(self, path):
        path = path.split("?")[0].split("#")[0]
        return super().translate_path(path if path.startswith("/build/") else "/web" + path)

    def log_message(self, *_):
        pass


def solid(im):
    """Share of the picture that is clearly not background."""
    h = im.convert("L").resize((400, 250)).histogram()
    return sum(h[48:]) / sum(h)


def main():
    names = [n for n in sys.argv[1:] if n in SHOTS] or list(SHOTS)
    web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Files, directory=str(ROOT)))
    threading.Thread(target=web.serve_forever, daemon=True).start()
    failed = []
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge", headless=True, args=["--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist"])
        for n in names:
            at, camera = SHOTS[n]
            errors = []
            pg = b.new_page(viewport=dict(width=1200, height=630) if n == "card" else dict(width=1600, height=1000))
            pg.on("pageerror", lambda e: errors.append(str(e)))
            pg.on("console", lambda m: errors.append(m.text) if m.type == "error" or "GL_" in m.text or "WebGL" in m.text else None)
            pg.add_init_script(f"addEventListener('DOMContentLoaded', () => {{ const s = document.createElement('style'); s.textContent = `{CSS}`; document.head.append(s); }})")
            pg.goto(f"http://127.0.0.1:{web.server_port}/index.html?detail=full{at}")
            pg.wait_for_function("window.inspector?.ready", timeout=90000)
            pg.evaluate(f"async () => {{ const I = inspector, X = I.app; await I.settle(); {camera} await Promise.race([I.settle(), new Promise(r => setTimeout(r, 15000))]); }}")
            im = Image.open(io.BytesIO(pg.screenshot(type="png"))).convert("RGB")
            pg.close()
            share = solid(im)
            if errors or share < FILLED[n]:
                failed.append(n)
                print(f"{n}: not written, {share:.0%} of it is filled.", *(e[:300] for e in dict.fromkeys(errors)), sep="\n  ", flush=True)
                continue
            to = ROOT / f"web/how/img/{n}.jpg" if n in HOW else HUB / f"{n}.jpg"
            (im.resize((1200, 750), Image.LANCZOS) if n in HOW else im).save(to, quality=86, optimize=True)
            print(f"{to.name} {to.stat().st_size // 1024} KB, {share:.0%} filled", flush=True)
        b.close()
    web.shutdown()
    if failed:
        sys.exit("failed: " + ", ".join(failed))


if __name__ == "__main__":
    main()
