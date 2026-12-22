"""Render modules to PNG with the same shaders as the viewer (developer tool, needs playwright and Edge or Chrome).

    python -m robot.preview shooter,hood out.png [--view iso,left,top,1,-1,.6] [--hide text] [--only text] [--group hood]
                            [--joints hood=30,hooks=0] [--zoom 1.5] [--at x,y,z] [--explode .6] [--size 1500x1000] [--edges]
--view takes one or more named views separated by '/', for example iso/left/top: writes out-iso.png, out-left.png ...
or a direction 'x,y,z' pointing from the robot to the camera. --at centers the camera on a robot point (inches).
"""
import functools
import http.server
import json
import os
import sys
import tempfile
import threading
from pathlib import Path

from .assembly import available
from .export import ROOT, mesh_subsystem, write_glb

NAMED = dict(iso="1,-1,.75", iso2="-1,-1,.75", iso3="1,1,.75", iso4="-1,1,.75", front="1,0,0", back="-1,0,0", left="0,1,0", right="0,-1,0", top="0.001,0,1", bottom="0.001,0,-1", low="1,-1,-.6")


def main(argv):
    pos = [a for i, a in enumerate(argv) if not a.startswith("--") and not (i and argv[i - 1].startswith("--") and argv[i - 1] != "--edges")]
    opt = {argv[i][2:]: (argv[i + 1] if i + 1 < len(argv) else "") for i, a in enumerate(argv) if a.startswith("--")}
    names = available() if pos[0] == "all" else pos[0].split(",")
    data, k = [], 0
    for n in names:
        try:
            d = mesh_subsystem(n)
        except Exception as e:
            if len(names) == 1:
                raise
            print(f"skipped {n}: {type(e).__name__} {e}")
            continue
        data.append(d)
        for p in d["parts"]:
            p["id"] = k
            k += 1
    from . import params as P
    from .kinematics import BELTS, G, RATIO
    tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
    write_glb(Path(tmp.name) / "robot.glb", data)
    parts = [dict(id=p["id"], name=p["name"], path=p["path"], group=p["group"], explode=p["explode"]) for d in data for p in d["parts"]]
    (Path(tmp.name) / "manifest.json").write_text(json.dumps(dict(parts=parts, groups=G, ratio=RATIO, belts=BELTS, dims=dict(HOOD_MAX=P.HOOD_MAX, HOOK_STOW=P.HOOK_STOW))))

    class H(http.server.SimpleHTTPRequestHandler):
        extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript"}

        def translate_path(self, path):
            path = path.split("?")[0]
            return str(Path(tmp.name) / path[7:]) if path.startswith("/build/") else str(ROOT / "web" / path.lstrip("/"))

        def log_message(self, *a):
            pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    from playwright.sync_api import sync_playwright
    w, h = (int(x) for x in opt.get("size", "1500x1000").split("x"))
    out = Path(pos[1] if len(pos) > 1 else "preview.png")
    out.parent.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="msedge", headless=True, args=["--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist"])
        pg = b.new_page(viewport=dict(width=w, height=h))
        pg.on("pageerror", lambda e: print("page error:", e))
        pg.goto(f"http://127.0.0.1:{srv.server_address[1]}/dev/preview.html")
        pg.wait_for_function("window.ready", timeout=60000)
        views = opt.get("view", "iso").split("/")
        for v in views:
            j = {q.split("=")[0]: float(q.split("=")[1]) for q in opt["joints"].split(",")} if "joints" in opt else {}
            pg.evaluate("o => window.shot(o)", dict(dir=[float(x) for x in NAMED.get(v, v).split(",")], hide=opt.get("hide", ""), only=opt.get("only", ""), group=opt.get("group", ""), joints=j,
                                                    zoom=float(opt.get("zoom", 1)), at=[float(x) for x in opt["at"].split(",")] if "at" in opt else None, explode=float(opt.get("explode", 0)), edges="edges" in opt))
            f = out if len(views) == 1 else out.with_name(f"{out.stem}-{v if v in NAMED else views.index(v)}{out.suffix}")
            pg.screenshot(path=str(f))
            print(f"wrote {os.path.abspath(f)}")
        b.close()
    srv.shutdown()


if __name__ == "__main__":
    from .slots import slot
    with slot():
        main(sys.argv[1:])
