#!/usr/bin/env python3
"""Fill the parts of README.md that come from the write-up, word for word.

    python tools/readme.py <post.md> <README.md>

Everything between "<!-- post: NAME -->" and "<!-- /post -->" is replaced. NAME is the start of a paragraph or the start of a dropdown title.
"""
import re
import sys
from pathlib import Path

THREAD = "https://www.chiefdelphi.com/t/525009"


def main():
    post, readme = Path(sys.argv[1]).read_text(encoding="utf-8"), Path(sys.argv[2])

    def fill(m):
        name = m[1]
        if d := re.search(r'\[details="(' + re.escape(name) + r'[^"]*)"\]\n(.*?)\n\[/details\]', post, re.S):
            text = f"<details>\n<summary><b>{d[1]}</b></summary>\n\n{d[2]}\n\n</details>"
        else:
            text = next((p for p in post.split("\n\n") if p.startswith(name)), None) or sys.exit(f"readme: nothing in the post starts with {name}")
        text = text.replace("@woodlands0412", f"[woodlands0412]({THREAD})")      # an @ would point to a GitHub account
        return f"<!-- post: {name} -->\n{text}\n<!-- /post -->"
    old = readme.read_text(encoding="utf-8")
    new, n = re.subn(r"<!-- post: (.+?) -->\n.*?<!-- /post -->", fill, old, flags=re.S)
    readme.write_text(new, encoding="utf-8", newline="\n")
    print(f"{n} parts filled")


if __name__ == "__main__":
    main()
