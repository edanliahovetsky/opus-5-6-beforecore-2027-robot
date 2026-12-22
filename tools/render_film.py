"""Render the film: a page draws each frame exactly, frames stream into ffmpeg.

    python tools/render_film.py [--from 0] [--to 95] [--fps 60] [--size 1920x1080] [--samples 16] [--out web/film/robot_film.mp4] [--base /build]
    python tools/render_film.py --stills 3,12.5,30 --out folder      single frames as PNG
Needs ffmpeg on PATH plus playwright and Edge.
"""
import argparse
import base64
import subprocess
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--from", dest="t0", type=float, default=0)
    a.add_argument("--to", dest="t1", type=float)
    a.add_argument("--fps", type=int, default=60)
    a.add_argument("--size", default="1920x1080")
    a.add_argument("--samples", type=int, default=16)
    a.add_argument("--out", default=str(ROOT / "web" / "film" / "robot_film.mp4"))
    a.add_argument("--stills")
    a.add_argument("--base", default="build", help="folder with the exported model")
    a.add_argument("--crf", default="17")
    o = a.parse_args()
    import run
    srv = run.make_server(0)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    from playwright.sync_api import sync_playwright
    w, h = (int(x) for x in o.size.split("x"))
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="msedge", headless=True, args=["--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist"])
        pg = b.new_page(viewport=dict(width=1280, height=720))
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: print("console:", m.text, flush=True) if m.type == "error" else None)
        pg.goto(f"http://127.0.0.1:{srv.server_address[1]}/film/?w={w}&h={h}&base=/{o.base.strip("/")}&render=1")
        for _ in range(120):
            if errs:
                sys.exit("page error: " + errs[0])
            if pg.evaluate("!!window.film"):
                break
            pg.wait_for_timeout(250)
        dur = pg.evaluate("film.duration")
        if o.stills:
            Path(o.out).mkdir(parents=True, exist_ok=True)
            for t in o.stills.split(","):
                s = pg.evaluate("([t, n]) => film.grab(t, n, 'image/png')", [float(t), o.samples])
                f = Path(o.out) / f"film-{float(t):06.2f}.png"
                f.write_bytes(base64.b64decode(s.split(",")[1]))
                print(f, flush=True)
            b.close()
            return
        t1 = min(o.t1 or dur, dur)
        n = int(round((t1 - o.t0) * o.fps))
        ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", str(o.fps), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", o.crf,
                               "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-g", str(o.fps // 2), "-movflags", "+faststart", o.out], stdin=subprocess.PIPE)
        s0 = time.time()
        for i in range(n):
            s = pg.evaluate("([t, n, f]) => film.grab(t, n, 'image/jpeg', f)", [o.t0 + i / o.fps, o.samples, o.fps])
            ff.stdin.write(base64.b64decode(s.split(",")[1]))
            if i % 120 == 119:
                r = (i + 1) / (time.time() - s0)
                print(f"{i + 1}/{n} frames, {r:.1f} per s, {(n - i) / r / 60:.1f} min left", flush=True)
        ff.stdin.close()
        ff.wait()
        b.close()
        print(f"{o.out}: {n / o.fps:.1f} s, {Path(o.out).stat().st_size / 1e6:.0f} MB, rendered in {(time.time() - s0) / 60:.1f} min")


if __name__ == "__main__":
    main()
