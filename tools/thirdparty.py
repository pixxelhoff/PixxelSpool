#!/usr/bin/env python3
"""Check the list "Software and data used" (Options › About, filament_tool/static/thirdparty.json) against what is really used:
Python packages incl. the ones they need, system packages (Dockerfile, install.sh), GitHub Actions, the firmware and shipped files.

    .venv/bin/python tools/thirdparty.py            compare; exit code 1 if something is missing or no longer used
    .venv/bin/python tools/thirdparty.py --links    also open every link

It also checks that every project shipped has its license text in the two files of tools/licenses.py.

tools/dev/smoke.py runs it too. Use a Python that has the packages of requirements.txt installed, otherwise the packages behind them cannot be checked.
"""
import json
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from importlib.metadata import PackageNotFoundError, requires
from pathlib import Path

import licenses

ROOT = Path(__file__).resolve().parent.parent
LIST = ROOT / "filament_tool" / "static" / "thirdparty.json"
REQ = ["requirements.txt", "windows/requirements-windows.txt", "macos/requirements-macos.txt"]
# What packages need that are not installed everywhere: those of the Windows and Mac app, and pyscard (from apt on the Pi).
# The helpers of the build tools themselves are not listed.
FIXED = {"pyscard": [], "pystray": ["pillow", "six"], "pyobjc-framework-cocoa": ["pyobjc-core"], "dmgbuild": []}
APP_KNOWN = {"six", "setuptools", "pyobjc-core", "pyobjc-framework-quartz"}
OLD_PYTHON = re.compile(r"python(?:_full)?_version\s*(?:<|==)\s*[\"']3\.(?:\d|1[01])[\"']")   # PixxelSpool runs on Python 3.11 and newer


def norm(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def pip_direct() -> dict:
    return {norm(m.group(0)): f for f in REQ for line in read(f).splitlines() if (m := re.match(r"[A-Za-z0-9][\w.\-]*", line))}


def pip_behind(direct: dict) -> tuple[dict, list]:
    """The packages the direct ones need, all levels, on every system."""
    found, absent, todo = {}, [], list(direct)
    while todo:
        name = todo.pop()
        try:
            deps = [d for d in requires(name) or [] if "extra ==" not in d and not OLD_PYTHON.search(d)]
        except PackageNotFoundError:
            deps = FIXED.get(name, [])
            if name not in FIXED and direct.get(name) == "requirements.txt":
                absent.append(name)
        for d in deps:
            dep = norm(re.match(r"[A-Za-z0-9][\w.\-]*", d).group(0))
            if dep not in direct and dep not in found:
                found[dep] = f"needed by {name}"
                todo.append(dep)
    return found, absent


def apt() -> dict:
    found = {}
    for f in ("Dockerfile", "install.sh"):
        for m in re.finditer(r"apt-get install ([^\n]*)", read(f)):
            words = re.sub(r"-o \S+", "", m.group(1)).split()
            found |= {norm(w): f for w in words if re.match(r"[a-z0-9]", w)}
    return found


def rest() -> dict:
    found = {}
    for f in sorted((ROOT / ".github" / "workflows").glob("*.yml")):
        text = f.read_text(encoding="utf-8")
        found |= {m.group(1).lower(): f.name for m in re.finditer(r"uses:\s*([\w-]+)/", text)}
        found |= {norm(m.group(1)): f.name for line in re.findall(r"pip install ([^\n]*)", text) for m in re.finditer(r"([A-Za-z][\w-]*)==", line)}
    fw = ROOT / "firmware" / "esphome-reader"
    for f in sorted(fw.glob("*.yaml")):
        text = f.read_text(encoding="utf-8")
        found |= {m.group(1).lower(): f.name for m in re.finditer(r"github(?:\.com/|://)[\w-]+/([\w-]+)", text)}
        found |= {m.group(1): f.name for m in re.finditer(r"framework:\s*\n\s*type:\s*([\w-]+)", text)}
        lib = re.search(r"^\s*(?:libraries|lib_deps):((?:\n\s+- [^\n]+)+)", text, re.M)
        if lib:
            found |= {norm(x.split("@")[0].split("/")[-1].strip(" \"'")): f.name for x in re.findall(r"- ([^\n]+)", lib.group(1))}
    for base in (ROOT / "filament_tool" / "static", fw / "web", fw / "device"):
        for f in base.rglob("*") if base.is_dir() else ():
            if "out" in f.relative_to(base).parts[:1]:
                continue
            if f.suffix in (".woff", ".woff2", ".ttf", ".otf", ".wasm") or ".min." in f.name:
                found[f.name.lower()] = str(f.relative_to(ROOT))
            elif f.suffix in (".html", ".js", ".css"):
                for m in re.finditer(r"(?:unpkg\.com|cdn\.jsdelivr\.net/npm|esm\.sh)/((?:@[\w-]+/)?[\w.-]+)", f.read_text(encoding="utf-8")):
                    found[m.group(1).lower()] = str(f.relative_to(ROOT))
    return found


def links(items: list) -> int:
    def get(x):
        try:
            req = urllib.request.Request(x["url"], headers={"User-Agent": "Mozilla/5.0 (link check)"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return None if r.status == 200 else f"{x['name']}: {x['url']} answers {r.status}"
        except Exception as e:
            return f"{x['name']}: {x['url']} {e}"
    with ThreadPoolExecutor(8) as pool:
        bad = [b for b in pool.map(get, items) if b]
    print("\n".join(["  link: " + b for b in bad] or [f"all {len(items)} links answer"]))
    return len(bad)


def main():
    items = [x for g in json.loads(LIST.read_text(encoding="utf-8"))["groups"] for x in g["items"]]
    bad = []
    for x in items:
        bad += [f"{x.get('name', '?')}: “{k}” is missing" for k in ("name", "for", "license", "url") if not x.get(k)]
        if not str(x.get("url", "")).startswith("https://"):
            bad.append(f"{x['name']}: the link is not https")
    names = [x["name"].lower() for x in items]
    bad += [f"{n}: listed twice" for n in sorted({n for n in names if names.count(n) > 1})]
    bad += licenses.problems()
    listed = {norm(p): x["name"] for x in items for p in x.get("pkg", [])}
    direct = pip_direct()
    behind, absent = pip_behind(direct)
    used = direct | behind | apt() | rest()
    bad += [f"{n} ({src}): not in the list" for n, src in sorted(used.items()) if n not in listed and norm(n) not in listed]
    known = {norm(n) for n in used} | APP_KNOWN
    if not absent:
        bad += [f"{listed[p]} (“{p}”): listed, but no longer used" for p in sorted(listed) if p not in known]
    print(f"{len(items)} entries, {len(used)} packages and tools compared")
    for b in bad:
        print("  " + b)
    if absent:
        print("  not installed here, the packages behind them are unchecked: " + ", ".join(sorted(absent)))
    n = len(bad) + len(absent) + (links(items) if "--links" in sys.argv else 0)
    print("ok" if not n else f"{n} to fix")
    sys.exit(1 if n else 0)


if __name__ == "__main__":
    main()
