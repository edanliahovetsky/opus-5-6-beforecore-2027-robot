#!/usr/bin/env python3
"""Make web/how/index.html from the text of the forum post. Run it again after the text changes, then tools/build_share.py.

    python tools/writeup.py <folder with post.md and its pictures> [--clips]

The words are copied as they are, without the P.S. [details="..."] becomes a dropdown, [DRAG IN file] the picture or clip. --clips cuts the three clips from the film again
(needs ffmpeg): the same moments and speeds as the GIFs of the post, in full quality.
"""
import html
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOW, FILM = ROOT / "web/how", next((p for p in (ROOT / "web/film/robot_film.mp4", ROOT / "share/film/robot_film.mp4") if p.is_file()), None)
SITE = "https://edanliahovetsky.github.io/opus-5-6-beforecore-2027-robot/"
THREAD = "https://www.chiefdelphi.com/t/525009"                         # the mention of its author links to the game's thread
# film start, end (seconds) and speed of every piece
CLIPS = {"1-build.gif": ("build", "The robot assembles itself", [(.55, 3.1, 1.5), (7.32, 41.3, 4)]),
         "2-intake-shoot.gif": ("intake-shoot", "The robot collects and shoots footballs", [(56.58, 64.58, 2), (71.08, 77.0, 1.833), (82.03, 87.63, 2)]),
         "3-climb.gif": ("climb", "The hooks swing up and the robot climbs", [(103.07, 107.07, 2), (109.62, 129.1, 3)])}
STILLS = {"4-stages.jpg": ("stages.jpg", 2400, 800, "The first design, the mockup and the final robot at the same scale"),
          "5-past-attempts.jpg": ("past-attempts.jpg", 2292, 1406, "The robots of Claude Opus 5.5, Claude Fable 5.2, GPT-6.2 Astra, GPT-6.3 Astra (two runs) and Claude Opus 5.6")}


def clips():
    out = HOW / "clips"
    out.mkdir(exist_ok=True)
    for name, _, parts in CLIPS.values():
        f = ";".join(f"[0:v]trim={a}:{b},setpts=(PTS-STARTPTS)/{v},fps=30[v{i}]" for i, (a, b, v) in enumerate(parts))
        f += ";" + "".join(f"[v{i}]" for i in range(len(parts))) + f"concat=n={len(parts)}:v=1,scale=1280:720:flags=lanczos,format=yuv420p[o]"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", FILM, "-filter_complex", f, "-map", "[o]", "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-profile:v", "high", "-movflags", "+faststart", "-map_metadata", "-1", out / f"{name}.mp4"], check=True)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", out / f"{name}.mp4", "-frames:v", "1", "-q:v", "3", out / f"{name}.jpg"], check=True)


def inline(t):
    def link(m):
        u = m[2]
        if u.startswith(SITE):
            u = "../" + (u[len(SITE):] or "index.html")
        return f'<a href="{u}">{m[1]}</a>'
    t = html.escape(t, quote=False)
    t = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", link, t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    return t.replace("@woodlands0412", f'<a href="{THREAD}">@woodlands0412</a>')


def media(name):
    if name in CLIPS:
        n, alt, _ = CLIPS[name]
        return f'<video class="clip" src="clips/{n}.mp4" poster="clips/{n}.jpg" width="1280" height="720" muted loop playsinline preload="none" aria-label="{alt}"></video>'
    n, w, h, alt = STILLS[name]
    return f'<a class="pic" href="img/{n}"><img src="img/{n}" width="{w}" height="{h}" loading="lazy" alt="{alt}"></a>'


def blocks(lines):
    """Paragraphs, lists, quotes, tables, pictures and dropdowns: what the post uses. Anything else stops the run."""
    out, i = [], 0
    while i < len(lines):
        s = lines[i].strip()
        if not s:
            i += 1
        elif m := re.fullmatch(r'\[details="(.+)"\]', s):
            j = next(k for k in range(i, len(lines)) if lines[k].strip() == "[/details]")
            out.append(f'<details id="{re.sub(r"[^a-z0-9]+", "-", re.split(r"[(:]", m[1])[0].lower()).strip("-")}"><summary>{inline(m[1])}</summary><div class="in">\n{blocks(lines[i + 1:j])}\n</div></details>')
            i = j + 1
        elif m := re.fullmatch(r"\[DRAG IN (.+)\]", s):
            out.append(media(m[1]))
            i += 1
        elif s.startswith("[") and not re.match(r"\[[^\]]+\]\(", s):
            sys.exit(f"writeup: unknown mark {s}")
        else:
            kind = lambda q: "quote" if q.startswith(">") else "table" if q.startswith("|") else "ul" if q.startswith("- ") else "ol" if re.match(r"\d+\. ", q) else "mark" if q.startswith(("[details", "[/details", "[DRAG")) else "p"
            k, j = kind(s), i
            while j < len(lines) and lines[j].strip() and kind(lines[j].strip()) == k:
                j += 1
            part = [q.strip() for q in lines[i:j]]
            if k == "quote":
                out.append(f"<blockquote>\n{blocks([re.sub(r'^> ?', '', q) for q in part])}\n</blockquote>")
            elif k == "table":
                rows = [[c.strip() for c in q.strip("|").split("|")] for q in part]
                out.append('<div class="scroll"><table><tr>' + "".join(f"<th>{inline(c)}</th>" for c in rows[0]) + "</tr>" + "".join("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>" for r in rows[2:]) + "</table></div>")
            elif k in ("ul", "ol"):
                out.append(f"<{k}>" + "".join(f"<li>{inline(re.sub(r'^(- |[0-9]+[.] )', '', q))}</li>" for q in part) + f"</{k}>")
            else:
                out.append("<p>" + "<br>".join(inline(q) for q in part) + "</p>")
            i = j
    return "\n".join(out)


def main():
    src = Path(next(a for a in sys.argv[1:] if not a.startswith("--")))
    if "--clips" in sys.argv:
        clips()
    for f, (n, *_) in STILLS.items():
        if not (HOW / "img" / n).is_file() or (src / f).read_bytes() != (HOW / "img" / n).read_bytes():
            if n == "stages.jpg":
                sys.exit("writeup: stages.jpg is used by others and must not change")
            shutil.copyfile(src / f, HOW / "img" / n)
    body = blocks([l for l in (src / "post.md").read_text(encoding="utf-8").splitlines() if not l.startswith("P.S.")])     # the P.S. is only for the forum
    subs = "".join(f'<a class="sub l0" href="#{i}">{re.sub("<[^>]+>", "", t)}</a>' for i, t in re.findall(r'<details id="([^"]+)"><summary>(.*?)</summary>', body))
    page = (ROOT / "tools/writeup.html").read_text(encoding="utf-8").replace("{{subs}}", subs).replace("{{body}}", body)
    (HOW / "index.html").write_text(page, encoding="utf-8", newline="\n")
    print(f"web/how/index.html: {len(re.sub('<[^>]+>', ' ', body).split())} words, {body.count('<details')} dropdowns, {body.count('<video')} clips, {body.count('<img')} pictures")


if __name__ == "__main__":
    main()
