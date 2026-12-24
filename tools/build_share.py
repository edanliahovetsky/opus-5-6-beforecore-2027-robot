#!/usr/bin/env python3
"""Make share/: the whole site as a plain static folder that runs on any web host, in any folder.

    python tools/build_share.py                             build share/ and check it
    python tools/build_share.py --url https://host/robot/   also give the link preview picture a full address (most sites want one)
    python tools/build_share.py --zip                       also write share.zip for hosts that take a zip file
    python tools/build_share.py --serve [port]              build, then serve it under /robot/ like a real host would

Needs the CAD build (python run.py --build-only) and Node.js 18 or newer. Nothing is uploaded.
"""
import argparse
import functools
import gzip
import hashlib
import html
import http.server
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
WEB, BUILD, OUT, NODE = ROOT / "web", ROOT / "build", ROOT / "share", ROOT / "tools" / "web"
PAGES = ["index.html", "inspect/index.html", "watch/index.html", "play/index.html", "how/index.html"]
BASE = re.compile(r'<base href="([^"]+)/">')                                          # the start page lives in / but its links are relative to inspect/
FILM = "film/robot_film.mp4"
MAX_FILE = 25_000_000                       # free hosts refuse larger files
ASSETS = {".css", ".jpg", ".jpeg", ".png", ".webp", ".avif", ".svg", ".gif", ".mp3", ".ogg", ".wav", ".m4a", ".woff2", ".txt"}
FROM_DISK = '''<script>if (location.protocol === 'file:') document.body.innerHTML = '<p style="max-width:520px;margin:18vh auto;padding:0 20px;color:#e7e9ec;font:15px/1.6 Segoe UI,system-ui,sans-serif">Browsers only load 3D pages from a web server. Put this folder on any static web host, or run <code>python -m http.server</code> inside it and open the address it prints.</p>'</script>'''
TEXT = {".html", ".css", ".js", ".json", ".svg", ".txt"}
MODELS = {"inspect": ["robot_light"], "play": ["robot_game", "robot_far"]}         # what each page loads first, see web/shared/robot.js
PRIVATE = [
    ("a Windows user path", re.compile(r"[a-z]:[\\/]+users[\\/]", re.I)), ("a home folder path", re.compile(r"/(?:home|Users)/(?!runner/)[a-z]", re.I)),
    ("a private name", re.compile(r"(?<![a-z])edan(?![a-z])|liahovetsky|edanl", re.I)),
    ("an email address", re.compile(r"[\w.+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?![\w(])", re.I)), ("a localhost link", re.compile(r"localhost|127\.0\.0\.1|0\.0\.0\.0", re.I)),
]


def stop(msg):
    sys.exit(f"build_share: {msg}")


def run(cmd, **kw):
    r = subprocess.run([str(c) for c in cmd], cwd=ROOT, text=True, encoding="utf-8", **kw)
    if r.returncode:
        stop(f"{Path(str(cmd[0])).name} failed" + (f"\n{r.stdout or ''}{r.stderr or ''}" if kw.get("stdout") else ""))
    return r


def copy(src, to):
    dst = OUT / to
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, dst)
    return dst


# ---------------------------------------------------------------- pages
def page(rel, url, bundles):
    """Copy one page. Scripts point at the bundle, css and scripts get a version so browsers never mix old and new files."""
    src = (WEB / rel).read_text(encoding="utf-8")
    here = Path(rel).parent / (m[1] if (m := BASE.search(src)) else "")
    up = "../" * len(here.parts)
    if "<!-- redirect" in src:
        bundles = {}
    src = re.sub(r'<script type="importmap">.*?</script>\s*', "", src, flags=re.S)
    src = re.sub(r'(href|src)="/(?!/)', lambda m: f'{m[1]}="{up or "./"}', src)
    src = src.replace('<link rel="icon" href="data:,">', f'<link rel="icon" href="{up}shared/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="{up}shared/icon-180.png">')
    if "og:image" not in src:
        t = re.search(r"<title>(.*?)</title>", src, re.S)[1].strip()
        d = re.search(r'<meta name="description" content="([^"]*)"', src)
        d = d[1] if d else t
        extra = "" if 'name="description"' in src else f'<meta name="description" content="{d}">'
        extra += f'<meta property="og:type" content="website"><meta property="og:title" content="{t}"><meta property="og:description" content="{d}"><meta property="og:image" content="{up}shared/hub/card.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">'
        src = src.replace("</title>", "</title>" + extra, 1)
    if url:
        folder = "" if rel == "index.html" else here.as_posix() + "/"
        src = re.sub(r'(<meta property="og:image" content=")[^"]*"', rf'\g<1>{url}shared/hub/card.jpg"', src)
        src = src.replace("</title>", f'</title><meta property="og:url" content="{url}{folder}">', 1)
    # preload what the first script needs, so the browser fetches it all at once
    for e, needs in bundles.items():
        if (OUT / e).parent.as_posix().startswith((OUT / here).as_posix()) and here != Path("."):
            key = json.loads((OUT / "build/manifest.json").read_text(encoding="utf-8"))["pack"]["key"]
            tag = "".join(f'<link rel="modulepreload" href="{up}{n}">' for n in needs)
            big = ["build/manifest.json", *(f"build/{m}.bin?v={key}" for m in MODELS[here.as_posix()])] + (["shared/rapier.bin"] if b"rapier.bin" in (OUT / e).read_bytes() else [])
            early = re.sub(r"^//.*\n", "", (NODE / "early.js").read_text(encoding="utf-8"), flags=re.M).replace("FILES", json.dumps({up + n: (OUT / n.split("?")[0]).stat().st_size for n in big}))
            src = re.sub(r'(<script[^>]*type="module")', lambda m: f"<script>\n{early.strip()}\n</script>\n{m[1]}", src, count=1)
            src = src.replace("</body>", FROM_DISK + "\n</body>", 1)
            src = src.replace("</head>", tag + "\n</head>", 1) if "</head>" in src else src.replace("</title>", "</title>" + tag, 1)

    def version(m):
        f = OUT / here / m[2]
        if re.match(r"[a-z]+:|//|#", m[2]) or "/js/" in m[2] and "shared/" in m[2] or not f.is_file():        # shared/js names already carry a hash
            return m[0]
        return f'{m[1]}="{m[2]}?v={hashlib.sha256(f.read_bytes()).hexdigest()[:8]}"'
    src = re.sub(r'(href|src)="([^"?#]+\.(?:css|js))"', version, src)
    (OUT / rel).parent.mkdir(parents=True, exist_ok=True)
    (OUT / rel).write_text(src, encoding="utf-8", newline="\n")


# ---------------------------------------------------------------- checks
def check():
    bad, files = [], sorted(p for p in OUT.rglob("*") if p.is_file())
    allowed = {".html", ".js", ".bin", ".mp4", ".json"} | ASSETS
    for f in files:
        rel, raw = f.relative_to(OUT).as_posix(), f.read_bytes()
        if f.suffix not in allowed or re.search(r"(^|/)(test_|_dev|dev/|archive|mockup|research|cots_cad)|\.(step|stp|glb|py|mjs|md|map)$", rel, re.I):
            bad.append(f"{rel}: this file does not belong in the shared site")
        if len(raw) > MAX_FILE:
            bad.append(f"{rel}: {len(raw) / 1e6:.1f} MB, the limit is {MAX_FILE / 1e6:.0f} MB")
        data = gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw
        text = data.decode("utf-8" if f.suffix in TEXT else "latin-1", "replace")
        if f.suffix == ".html":                                            # the public address and the code link are meant to be there
            text = re.sub(r"https://(?:github\.com/[\w-]+|[\w-]+\.github\.io)/[\w.-]+", "https://public.site/x", text)
        for what, pat in PRIVATE:
            if what == "an email address" and f.suffix not in TEXT:
                text_ = " ".join(re.findall(r"[ -~]{12,}", text)) if f.suffix != ".mp4" else ""       # random bytes look like addresses now and then
                hit = re.search(r"[\w.+-]{3,}@[a-z0-9-]{3,}\.(?:com|org|net|edu|io|dev|us|ca)\b", text_, re.I)
            elif what == "a private name" and f.suffix not in TEXT:
                hit = re.search(r"(?<![A-Za-z0-9])(?:edan|Edan|EDAN)(?![A-Za-z0-9])[ -~]{3}|liahovetsky|edanl", text)
            else:
                hit = pat.search(text)
            if hit:
                bad.append(f"{rel}: contains {what}: ...{text[max(0, hit.start() - 30):hit.end() + 20]!r}")
        if f.suffix in {".html", ".css", ".json"} and re.search(r"(?<![\d.])9999(?![\d.])", text):
            bad.append(f"{rel}: still carries 9999, a real team's number")
        if f.suffix in {".html", ".css"}:
            for m in re.finditer(r'\b(?:src|href|poster)="([^"]*)"|url\(([^)]*)\)', text):
                u = html.unescape(m[1] if m[1] is not None else m[2].strip("'\""))
                if text[text.rfind("<", 0, m.start()):].startswith("<base"):
                    continue
                if u.startswith("/"):
                    bad.append(f"{rel}: absolute path {u}")
                elif re.match(r"https?:", u):
                    tag = text[text.rfind("<", 0, m.start()):m.start()]
                    if not tag.startswith("<a"):
                        bad.append(f"{rel}: loads from another site: {u}")
                elif u and not u.startswith(("#", "data:", "mailto:", "blob:")) and "${" not in u:
                    b = BASE.search(text)
                    t = (f.parent / (b[1] if b else "") / unquote(urlsplit(u).path)).resolve()
                    if not (t.is_file() or (t / "index.html").is_file()) or OUT.resolve() not in t.parents:
                        bad.append(f"{rel}: link to a missing file: {u}")
        if f.suffix in {".html", ".js"}:
            for m in re.finditer(r'''(["'`])/(?:shared|build|build_standin|inspect|play|film|how)(?:/[^"'`]*)?\1''', text):
                bad.append(f"{rel}: absolute path {m[0]}")
            for m in re.finditer(r'''(?:fetch|import|Worker)\(\s*["'`](?:https?:)?//[^"'`]+''', text):
                bad.append(f"{rel}: loads from another site: {m[0]}")
    for f in ["build/manifest.json", "build/robot.bin", "build/robot_light.bin", "build/robot_game.bin", "build/robot_far.bin", "build/field.bin", "build/seed.bin", "shared/hub/card.jpg", "shared/licenses.txt", *PAGES]:
        if not (OUT / f).is_file():
            bad.append(f"{f}: missing")
    return bad, files


def sizes(files, bundles):
    n = lambda *fs: sum((OUT / f).stat().st_size for f in fs if (OUT / f).is_file()) / 1e6
    js = lambda e: [e, *bundles.get(e, [])]
    pack = [f for f in ("shared/js/" + p.name for p in (OUT / "shared/js").glob("*.js")) if b"RBT1" in (OUT / f).read_bytes()]
    entry = {e.split("/")[0]: e for e in bundles}
    first = lambda d: n(f"{d}/index.html", f"{d}/style.css", *js(entry.get(d, "")), *pack, "build/manifest.json", *(f"build/{m}.bin" for m in MODELS[d]), "build/field.bin", "build/seed.bin")
    hub = sorted(p.relative_to(OUT).as_posix() for p in (OUT / "shared/hub").glob("*.jpg") if p.name != "card.jpg")
    print("\nDownload, as sent by a host without compression")
    print(f"  start page, 3D view  {first('inspect') + n('index.html', 'shared/hub/start.jpg'):6.2f} MB, {n('index.html', 'inspect/style.css', 'shared/site.css', 'shared/hub/start.jpg'):.2f} MB to the first picture, plus {n('build/robot.bin'):.2f} MB for full detail")
    print(f"  game                 {first('play') + n('shared/rapier.bin'):6.2f} MB")
    print(f"  write-up             {sum(p.stat().st_size for p in (OUT / 'how').rglob('*') if p.is_file()) / 1e6:6.2f} MB")
    print(f"  film                 {n(FILM):6.2f} MB, only when played")
    print(f"  whole folder         {sum(f.stat().st_size for f in files) / 1e6:6.2f} MB in {len(files)} files, largest {max(f.stat().st_size for f in files) / 1e6:.1f} MB")


# ---------------------------------------------------------------- run
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--url", default="", help="public address of the site")
    ap.add_argument("--zip", action="store_true")
    ap.add_argument("--serve", nargs="?", type=int, const=8040)
    a = ap.parse_args()
    url = a.url.rstrip("/") + "/" if a.url else ""
    node, npm = shutil.which("node"), shutil.which("npm")
    if not node:
        stop("Node.js is needed (nodejs.org)")
    for f in ("robot.glb", "field.glb", "seed.glb", "manifest.json"):
        if not (BUILD / f).is_file():
            stop(f"build/{f} is missing, run: python run.py --build-only")
    if not (NODE / "node_modules" / "esbuild").is_dir() or not (NODE / "node_modules" / "meshoptimizer").is_dir():
        print("installing build tools")
        subprocess.run([npm, "ci", "--no-audit", "--no-fund", "--silent"], cwd=NODE, check=True)

    packed = [BUILD / "web" / n for n in ("robot.bin", "robot_light.bin", "robot_game.bin", "robot_far.bin", "field.bin", "seed.bin", "manifest.json")]
    newest = max(p.stat().st_mtime for p in [*BUILD.glob("*.glb"), BUILD / "manifest.json", NODE / "pack.mjs", NODE / "glb.mjs", NODE / "see.mjs"])
    if not all(p.is_file() and p.stat().st_mtime > newest for p in packed):
        print("packing the models")
        run([node, NODE / "pack.mjs", BUILD])

    if OUT.exists():
        shutil.rmtree(OUT)
    for p in packed:
        copy(p, f"build/{p.name}")
    used = "".join((WEB / f).read_text(encoding="utf-8") for f in [*PAGES, "inspect/style.css", "inspect/app.js", "play/js/main.js"])
    for d in ("shared/hub", "inspect", "play", "how"):
        for f in sorted((WEB / d).rglob("*")):
            if f.is_file() and (f.suffix.lower() in ASSETS or d == "how" and f.suffix == ".mp4") and (d != "shared/hub" or f.name in used):
                copy(f, f.relative_to(WEB).as_posix())
    for f in ("site.css", "icon.svg", "icon-180.png", "licenses.txt"):
        copy(WEB / "shared" / f, f"shared/{f}")
    film = next((f for f in (WEB / "film/robot_film_web.mp4", WEB / FILM) if f.is_file()), None)
    if film:
        copy(film, FILM)
    else:
        print("no film yet: the film entry will say so")

    entries = []
    for p in PAGES:
        for s in re.findall(r'<script[^>]*type="module"[^>]*src="([^"]+)"', (WEB / p).read_text(encoding="utf-8")):
            b = BASE.search((WEB / p).read_text(encoding="utf-8"))
            f = WEB / s.lstrip("/") if s.startswith("/") else (WEB / p).parent / (b[1] if b else "") / s
            entries.append(f.resolve().relative_to(WEB.resolve()).as_posix())
    out = json.loads(run([node, NODE / "bundle.mjs", WEB, OUT, *entries], stdout=subprocess.PIPE).stdout.splitlines()[-1])
    needs = {o["file"]: o["needs"] for o in out}

    def deep(f):
        seen, todo = [], list(needs[f])
        while todo:
            k = todo.pop()
            if k not in seen:
                seen.append(k)
                todo += needs[k]
        return seen
    bundles = {re.sub(r"\.mjs$", ".js", e): deep(re.sub(r"\.mjs$", ".js", e)) for e in entries}
    for p in PAGES:
        page(p, url, bundles)

    bad, files = check()
    sizes(files, bundles)
    if bad:
        stop("the check found problems, do not share this folder:\n  " + "\n  ".join(dict.fromkeys(bad)))
    print(f"\nChecked {len(files)} files: no private names, paths, emails or local links, nothing loaded from other sites, every link resolves.\nReady: {OUT}")
    if not url:
        print("Link previews on most sites need a full address: run again with --url once you know it.")
    if a.zip:
        print("Zip:", shutil.make_archive(str(ROOT / "share"), "zip", OUT))
    if a.serve:
        serve(a.serve)


def serve(port, prefix="/robot/"):
    """A deliberately plain static server: no compression, files only under /robot/."""
    class H(http.server.SimpleHTTPRequestHandler):
        def translate_path(self, path):
            return super().translate_path(path[len(prefix) - 1:]) if path.startswith(prefix) else str(OUT / "not-found")

        def log_message(self, *_):
            pass
    print(f"http://127.0.0.1:{port}{prefix}  (Ctrl+C to stop)", flush=True)
    try:
        http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(H, directory=str(OUT))).serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
