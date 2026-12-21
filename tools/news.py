#!/usr/bin/env python3
"""Check the messages that open after the start (filament_tool/news.py).

    python3 tools/news.py            # check the list and show every message with its conditions

Reported as errors: ids used twice, unknown fields, versions or dates that cannot be read, icons and places that do not
exist, missing translations. A message past its last day is named, so that it can be deleted.
"""
from __future__ import annotations

import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from filament_tool.news import FACTS, NEWS, _day  # noqa: E402

STATIC = ROOT / "filament_tool/static"
FIELDS = {"id", "support", "version", "release", "title", "text", "tiles", "button", "who", "came_from", "start", "end", "hosts", "models", "needs", "once", "scene", "lines", "year"}
TILE = {"icon", "title", "tag", "text", "more", "go", "site", "size", "needs", "below", "pic", "maker"}
HOSTS = {"haapp", "docker", "pi", "windows", "mac", "desktop"}
VER = re.compile(r"\d+\.\d+\.\d+(-(alpha|beta|rc|patch)\.\d+)?")


def check() -> tuple:
    app = "".join((STATIC / f).read_text(encoding="utf-8") for f in json.loads((STATIC / "bundles.json").read_text(encoding="utf-8"))["app.js"])
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    icons = set(re.findall(r"^  (\w+):", app[app.index("const ICONS = {"):app.index("const icon = ")], re.M))
    places = set(re.findall(r'id="(\w+)"', html)) | {"view:" + v for v in re.findall(r'data-view="(\w+)"', html)} | {"view:prints", "view:timelapses", "view:control", "view:recordings"}
    words = {f.stem: json.loads(f.read_text(encoding="utf-8")) for f in (ROOT / "filament_tool/locales").glob("*.json")}
    bad, over, seen = [], [], set()
    for n in NEWS:
        nid = n.get("id") or "?"
        say = lambda t: bad.append(f"{nid}: {t}")
        if nid in seen:
            say("id used twice")
        seen.add(nid)
        for k in (set(n) - FIELDS) | {k for t in n.get("tiles", []) for k in set(t) - TILE}:
            say(f"unknown field {k}")
        for v in [n.get("version"), *(n.get("came_from") or []), *(t["below"] for t in n.get("tiles", []) if t.get("below"))]:
            if not VER.fullmatch(v or ""):
                say(f"version {v}")
        for k in ("start", "end"):
            if n.get(k) and not _day(n[k]):
                say(f"{k} is not a date: {n[k]}")
        if n.get("who") not in (None, "update", "new") or n.get("once") not in (None, "device"):
            say("who or once has a value that does not exist")
        if not n.get("release") and not n.get("title"):
            say("needs a title")
        for h in set(n.get("hosts") or []) - HOSTS:
            say(f"unknown host {h}")
        b = n.get("button") or {}
        for x in (n, *n.get("tiles", [])):
            for f in x.get("needs") or []:
                if f.lstrip("!") not in FACTS:
                    say(f"unknown condition {f}")
        for t in n.get("tiles", []):
            if t.get("go") and not t.get("more"):
                say(f"{t.get('title')}: without `more` the tile cannot be opened, so its place is never reached")
            for m in t.get("more", []):
                for lang, d in words.items():
                    if not d.get(m):
                        say(f"not translated ({lang}): {m[:60]}")
            if t.get("icon") not in icons:
                say(f"unknown icon {t.get('icon')}")
        for g in [t.get("go") for t in n.get("tiles", [])] + [b.get("go")]:
            if g and g not in places:
                say(f"place {g} does not exist")
        if n.get("scene") not in (None, "tree", "year") or bool(n.get("year")) != (n.get("scene") == "year") or (n.get("scene") and (n.get("release") or not b.get("label"))):
            say("scene: \"tree\", or \"year\" with the field year, not for a release, and with a button label")
        for m in n.get("lines", []):
            for lang, d in words.items():
                if not d.get(m):
                    say(f"not translated ({lang}): {m[:60]}")
        for x in (n, *n.get("tiles", []), b):
            for k in ("title", "text", "label"):
                for lang, d in words.items():
                    if x.get(k) and not d.get(x[k]):
                        say(f"not translated ({lang}): {x[k][:60]}")
        if _day(n.get("end")) and _day(n["end"]) < date.today():
            over.append(f"{nid}: its last day was {n['end']}, it can be deleted")
    return bad, over


def main():
    for n in NEWS:
        cond = [f"{k}={n[k]}" for k in ("who", "came_from", "start", "end", "hosts", "models", "needs", "once") if n.get(k)]
        print(f"{n['id']:<18} {'release' if n.get('release') else 'note':<8} {', '.join(cond) or 'everyone'}   ?news={n['id']}")
    bad, over = check()
    for t in over:
        print("  over:  ", t)
    for t in bad:
        print("  error: ", t)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
