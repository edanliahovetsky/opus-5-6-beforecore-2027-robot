#!/usr/bin/env python3
"""One command: make the environment, build the CAD, open the inspector, film and game.

    python run.py                 build what changed, then serve http://localhost:8027
    python run.py --port 9000     another port
    python run.py --fresh         rebuild everything
    python run.py --build-only    CAD only
"""
import argparse
import functools
import hashlib
import http.server
import io
import os
import shutil
import subprocess
import sys
import venv
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VENV = ROOT / ".venv"
PY = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def ensure_env():
    if not (3, 10) <= sys.version_info[:2] <= (3, 14) and not PY.exists():
        sys.exit("Python 3.10 to 3.14 is needed (build123d wheels).")
    if not PY.exists():
        print("creating .venv")
        venv.create(VENV, with_pip=True)
    req = ROOT / "requirements.txt"
    stamp, want = VENV / ".requirements", hashlib.sha256(req.read_bytes()).hexdigest()
    if not stamp.exists() or stamp.read_text() != want:
        print("installing requirements (first run only)")
        subprocess.check_call([str(PY), "-m", "pip", "install", "-q", "--disable-pip-version-check", "-r", str(req)])
        stamp.write_text(want)


def pack():
    """Small, light models for the browser. Only with Node.js and its packages already here; without them the pages load the plain .glb files."""
    web, build = ROOT / "tools/web", ROOT / "build"
    node, info = shutil.which("node"), build / "web/info.json"
    src = [*(build / f"{n}.glb" for n in ("robot", "field", "seed")), *(web / f"{n}.mjs" for n in ("pack", "see", "glb"))]
    if not node or not (web / "node_modules/meshoptimizer").is_dir() or not all(f.exists() for f in src):
        return
    if info.exists() and info.stat().st_mtime >= max(f.stat().st_mtime for f in src):
        return
    print("packing the models for the browser (about 2 minutes, only after a change)", flush=True)
    if subprocess.call([node, str(web / "pack.mjs"), str(build)], cwd=ROOT, stdout=subprocess.DEVNULL):
        print("packing failed, the pages use the plain models", flush=True)


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128          # the default of 5 drops connections when a browser opens 6 at once
    daemon_threads = True

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], ConnectionError):        # browsers drop requests whenever the film is scrubbed
            super().handle_error(request, client_address)


class Handler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript", ".glb": "model/gltf-binary", ".json": "application/json", ".wasm": "application/wasm", ".mp4": "video/mp4", ".hdr": "application/octet-stream"}

    def translate_path(self, path):
        clean = path.split("?")[0].split("#")[0]
        sub = clean if clean.startswith(("/build/", "/build_standin/")) else "/web" + clean
        return super().translate_path(sub)

    def send_head(self):
        """Adds byte ranges, which browsers need to scrub the film."""
        rng, path = self.headers.get("Range"), self.translate_path(self.path)
        if not rng or not rng.startswith("bytes=") or not os.path.isfile(path):
            return super().send_head()
        size = os.path.getsize(path)
        a, _, b = rng[6:].split(",")[0].partition("-")
        lo, hi = (int(a), min(int(b), size - 1) if b else size - 1) if a else (max(size - int(b), 0), size - 1)
        hi = min(hi, lo + (1 << 25) - 1)                       # hand out at most 32 MB at a time
        if lo >= size:
            self.send_error(416)
            return None
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Content-Range", f"bytes {lo}-{hi}/{size}")
        self.send_header("Content-Length", str(hi - lo + 1))
        self.end_headers()
        with open(path, "rb") as f:
            f.seek(lo)
            return io.BytesIO(f.read(hi - lo + 1))

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Accept-Ranges", "bytes")
        super().end_headers()

    def log_message(self, *a):
        pass


def make_server(port):
    return Server(("127.0.0.1", port), functools.partial(Handler, directory=str(ROOT)))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=8027)
    ap.add_argument("--fresh", action="store_true")
    ap.add_argument("--build-only", action="store_true")
    ap.add_argument("--serve-only", action="store_true")
    a = ap.parse_args()
    if not a.serve_only:
        ensure_env()
        r = subprocess.call([str(PY), "-m", "robot.export"] + (["--fresh"] if a.fresh else []), cwd=ROOT)
        if r:
            sys.exit(r)
        pack()
    if a.build_only:
        return
    srv = make_server(a.port)
    print(f"robot: http://localhost:{a.port}  (Ctrl+C to stop)", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
