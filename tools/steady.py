#!/usr/bin/env python3
"""Does the picture of the robot page stay the same when the camera starts and stops? Compares frames from the middle of a turn with the settled picture from
the same place, and follows the picture through the start and the stop of a turn.

    python tools/steady.py                              the project itself, on a port of its own, at the level Auto picks here
    python tools/steady.py http://host/robot/           a finished copy
    python tools/steady.py --quality light --view cut   another level, one view
    python tools/steady.py --save folder                keep the pairs of pictures

Differences are in steps of 255. "worst spot" is the block of 24 x 24 pixels whose average color differs most: grain cancels out there, a missing part,
another shadow or another shape does not. Needs requirements-dev.txt, Microsoft Edge and a graphics card.
"""
import base64
import io
import sys
import threading
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
MEAN, SPOT, POP, SPEEDS = 2, 12, 3, (.6, 1.5)                                  # allowed: mean and worst spot against the settled picture, change of one spot from one frame to the next. Speeds in degrees per frame
VIEWS = {
    "outside": ("", ""),
    "close": ("", "X.rig.to({ yaw: -60, pitch: 18, d: 1.1 }, 0)"),
    "exploded": ("#exploded", ""),
    "wiring": ("#electronics", ""),
    "cut": ("#section", ""),
    "xray": ("", "X.setXray(true)"),
    "edges": ("", "X.setEdges(true)"),
    "cycle": ("#match-cycle&t=6", ""),
}
TURN = """async ([js, step]) => { const I = inspector, X = I.app, s = X.studio, c = document.querySelector('#gl'); eval(js); await I.settle(); const y = X.rig.goal.yaw, draw = i => { X.rig.to({ yaw: y + i * step }, 0); X.rig.update(0); X.S.cuts(X.closed() && !s.best); s.frame(X.rig.cam, { moving: true, closed: X.closed() }); };
  s.scale = I.gpu.scale; for (let i = -40; i <= 0; i++) { draw(i); if (i % 4 === 0) await 0; } const a = c.toDataURL(), size = s.stats, tri = s.stats.triangles; I.orbit(y, X.rig.goal.pitch); await I.settle(); s.present(X.rig.cam, false); return [a, c.toDataURL(), size.size.join(' x '), tri]; }"""
# Average color of every block of 24 pixels, for each frame the page draws by itself while the camera turns, stops and settles; then while it creeps so slowly that only the way of drawing changes.
FOLLOW = """async () => { const I = inspector, X = I.app, s = X.studio, g = s.r.getContext(), f = s.frame, y = X.rig.goal.yaw, B = 24, bw = Math.floor(s.W / B), bh = Math.floor(s.H / B), px = new Uint8Array(s.W * s.H * 4), look = () => { g.readPixels(0, 0, s.W, s.H, g.RGBA, g.UNSIGNED_BYTE, px); const o = new Float32Array(bw * bh * 3); for (let j = 0; j < bh * B; j++) for (let i = 0; i < bw * B; i++) { const q = (j * s.W + i) * 4, k = ((j / B | 0) * bw + (i / B | 0)) * 3; o[k] += px[q]; o[k + 1] += px[q + 1]; o[k + 2] += px[q + 2]; } return o.map(v => v / B / B); };
  const log = []; s.frame = function (cam, o = {}) { const r = f.call(this, cam, o); log.push([!!o.moving, look()]); return r; }; await I.settle(); X.rig.to({ yaw: y + 12 }, .5); dispatchEvent(new Event('pointermove')); await new Promise(r => setTimeout(r, 200)); await I.settle(); const stop = log.splice(0), end = stop.at(-1)[1], first = stop.findLastIndex(q => q[0]);
  const y1 = X.rig.goal.yaw; for (let i = 0; i < 40; i++) { X.rig.to({ yaw: y1 + i * 1e-4 }, 0); dispatchEvent(new Event('pointermove')); await new Promise(requestAnimationFrame); } delete s.frame; const creep = log.filter(q => q[0]); await I.settle();
  const far = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; }, tail = stop.slice(first);
  const spot = creep.map(q => { let m = 0, k = 0; for (let i = 0; i < end.length; i++) { const d = Math.abs(q[1][i] - end[i]); if (d > m) { m = d; k = i; } } return [(k / 3 | 0) % bw * B, Math.floor(k / 3 / bw) * B, +m.toFixed(1)]; }).sort((a, b) => b[2] - a[2])[0];
  return { spot, moving: first + 1, rest: tail.length - 1, stopAll: tail.length > 1 ? far(tail[0][1], end) : 0, stopStep: Math.max(0, ...tail.slice(1).map((q, i) => far(q[1], tail[i][1]))), startAll: Math.max(...creep.map(q => far(q[1], end))), startStep: Math.max(far(creep[0][1], end), ...creep.slice(1).map((q, i) => far(q[1], creep[i][1]))) }; }"""


def main():
    args = sys.argv[1:]
    get = lambda k: args[args.index(k) + 1] if k in args else None
    base, only, save, quality = next((a for a in args if a.startswith("http")), None), get("--view"), get("--save"), get("--quality") or "auto"
    if not base:
        import run
        web = run.make_server(0)
        threading.Thread(target=web.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{web.server_port}/"
    failed, noise = [], []
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge", headless=True, args=["--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist"])
        for name, (at, js) in VIEWS.items():
            if only and name not in only.split(","):
                continue
            g = b.new_page(viewport=dict(width=1920, height=1080))
            g.on("pageerror", lambda e: noise.append(str(e)[:300]))
            g.on("console", lambda m: noise.append(m.text[:300]) if m.type == "error" or "GL_" in m.text or "THREE." in m.text else None)
            g.goto(f"{base}index.html?quality={quality}{at}")
            g.wait_for_function("window.inspector?.ready", timeout=60000)
            g.evaluate("inspector.settle()")
            for step in SPEEDS:
                a, z, size, tris = g.evaluate(TURN, [js if step == SPEEDS[0] else "", step])
                a, z = [Image.open(io.BytesIO(base64.b64decode(u.split(",")[1]))).convert("RGB") for u in (a, z)]
                x, y = [np.asarray(i, float) for i in (a, z)]
                B, (h, w) = 24, x.shape[:2]
                blocks = lambda v: v[:h // B * B, :w // B * B].reshape(h // B, B, w // B, B, 3).mean((1, 3))
                d = np.abs(blocks(x) - blocks(y)).max(2)
                j, i = np.unravel_index(d.argmax(), d.shape)
                mean, spot = np.abs(x - y).mean(), d.max()
                ok = mean <= MEAN and spot <= SPOT
                ok or failed.append(name)
                print(f"{'ok  ' if ok else 'FAIL'} {name}, {step} degrees a frame: mean difference {mean:.2f}, worst spot {spot:.1f} at {i * B},{j * B}, pixels off by more than 24: {(np.abs(x - y).max(2) > 24).mean() * 100:.2f} %, drawn {size}, {tris:,} triangles", flush=True)
                if save:
                    out = Path(save)
                    out.mkdir(parents=True, exist_ok=True)
                    a.save(out / f"{name}_{step}_moving.png")
                    z.save(out / f"{name}_{step}_settled.png")
                    c = [min(max(i * B + 12 - 160, 0), w - 320), min(max(j * B + 12 - 130, 0), h - 260)]
                    s = Image.new("RGB", (1288, 520))
                    [s.paste(q.crop((*c, c[0] + 320, c[1] + 260)).resize((640, 520), Image.NEAREST), (648 * k, 0)) for k, q in enumerate((a, z))]
                    s.save(out / f"{name}_{step}_worst.png")
            r = g.evaluate(FOLLOW)
            ok = max(r["stopStep"], r["startStep"]) <= POP and max(r["stopAll"], r["startAll"]) <= SPOT
            ok or failed.append(name)
            print(f"{'ok  ' if ok else 'FAIL'} {name}, start and stop: worst change of a spot from one frame to the next {r['startStep']:.1f} and {r['stopStep']:.1f}, in total {r['startAll']:.1f} and {r['stopAll']:.1f} ({r['moving']} moving, {r['rest']} resting frames), worst at {r['spot'][0]},{r['spot'][1]}", flush=True)
            print("    ", g.evaluate("(({ quality, best, fine, probe, scale, size }) => `${quality}: ${best ? 'best' : 'light'}, ${fine ? 'detailed' : 'light'} model, ${size.join(' x ')}, one frame ${probe.toFixed(1)} ms`)(inspector.gpu)"))
            g.close()
        b.close()
    for n in dict.fromkeys(noise):
        failed.append("console")
        print("FAIL console:", n)
    sys.exit(f"\nnot steady: {', '.join(dict.fromkeys(failed))}" if failed else print("\nsteady"))


if __name__ == "__main__":
    main()
