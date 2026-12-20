#!/usr/bin/env python3
"""Collect the license texts of everything PixxelSpool ships in two files (both are committed, so every build has them):

    filament_tool/static/licenses.txt             app on every system (Windows, Mac, Docker, Raspberry Pi)
    firmware/esphome-reader/web/licenses.txt      firmware and its install page

    .venv/bin/python tools/licenses.py            fetch the texts and write both files (about a minute, needs the internet)

Names, licenses and links come from filament_tool/static/thirdparty.json; where the texts come from stands in SOURCES.
Run it after a package was added or PyAV or ESPHome was updated; tools/thirdparty.py says when. Use a Python with the packages of
requirements.txt, otherwise the newest version of the packages behind them is taken.
"""
import io
import json
import re
import sys
import tarfile
import tomllib
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from importlib.metadata import PackageNotFoundError, version
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIST = ROOT / "filament_tool" / "static" / "thirdparty.json"
APP = ROOT / "filament_tool" / "static" / "licenses.txt"
FIRMWARE = ROOT / "firmware" / "esphome-reader" / "web" / "licenses.txt"
REQ = ["requirements.txt", "windows/requirements-windows.txt", "macos/requirements-macos.txt"]
APP_GROUPS = ["Server", "Needed by the server packages", "Video (parts of PyAV)", "App for Windows and Mac"]
FW_GROUPS = ["PixxelScale and wireless NFC readers"]
NOT_SHIPPED = {"dmgbuild"}

RAW = "https://raw.githubusercontent.com/"
VLC = "https://code.videolan.org/videolan/"
FREE = "https://gitlab.freedesktop.org/"
# Versions behind the sources below. fetch() checks them: PyAV names the build of its libraries, ESPHome its ESP-IDF.
PYAV_FFMPEG = "8.1.1-2"          # github.com/PyAV-Org/pyav-ffmpeg: sources and patches of the libraries in PyAV
ESP_IDF = "5.5.6"
X264 = "b35605ace3ddf7c1a5d67a2eb553f034aef41d55"
FF = RAW + "FFmpeg/FFmpeg/n8.1.1/"
IDF = RAW + f"espressif/esp-idf/v{ESP_IDF}/"
GPL2, GPL3, LGPL21, LGPL3 = FF + "COPYING.GPLv2", FF + "COPYING.GPLv3", FF + "COPYING.LGPLv2.1", FF + "COPYING.LGPLv3"

# name in thirdparty.json: where its texts are. "pypi:name" = license files in its packages on PyPI, "crates:url" = those of the
# Rust libraries in a Cargo.lock, "…#comment" = the license at the top of a source file, "text:…" = the text itself.
SOURCES = {
    "Python": [RAW + "python/cpython/3.12/LICENSE", RAW + "python/cpython/3.12/Doc/license.rst", RAW + "tukaani-project/xz/master/COPYING",
               RAW + "tukaani-project/xz/master/COPYING.0BSD", "https://sourceware.org/git/?p=bzip2.git;a=blob_plain;f=LICENSE"],
    "SQLite": ["text:SQLite is in the public domain: https://www.sqlite.org/copyright.html"],
    "OpenSSL": [RAW + "openssl/openssl/openssl-4.0.3/LICENSE.txt"],
    "cryptography": ["pypi:cryptography", "crates:pyca/cryptography/{version}/Cargo.lock"],
    "Pydantic, pydantic-core": ["pypi:pydantic", "pypi:pydantic-core", "crates:pydantic/pydantic/v{version}/pydantic-core/Cargo.lock"],
    "cbor2": ["pypi:cbor2", "crates:agronholm/cbor2/{version}/rust/Cargo.lock"],
    "pySerial": [RAW + "pyserial/pyserial/v3.5/LICENSE.txt"],
    "FFmpeg": [FF + "LICENSE.md", LGPL3, LGPL21, GPL3, GPL2, RAW + "FFmpeg/nv-codec-headers/n13.0.19.0/include/ffnvcodec/nvEncodeAPI.h#comment",
               RAW + "GPUOpen-LibrariesAndSDKs/AMF/v1.5.0/LICENSE.txt"],
    "x264": [VLC + f"x264/-/raw/{X264}/COPYING", VLC + f"x264/-/raw/{X264}/AUTHORS"],
    "x265": [RAW + "videolan/x265/master/COPYING"],
    "dav1d": [VLC + "dav1d/-/raw/1.5.3/COPYING"],
    "SVT-AV1": ["https://gitlab.com/AOMediaCodec/SVT-AV1/-/raw/v4.1.0/" + f for f in ("LICENSE.md", "PATENTS.md")],
    "libvpx": [RAW + "webmproject/libvpx/v1.16.0/" + f for f in ("LICENSE", "PATENTS")],
    "oneVPL": [RAW + "intel/libvpl/v2.16.0/LICENSE"],
    "libwebp": [RAW + "webmproject/libwebp/v1.6.0/" + f for f in ("COPYING", "PATENTS")],
    "Opus": [RAW + "xiph/opus/v1.6.1/COPYING"],
    "LAME": ["https://sources.debian.org/data/main/l/lame/3.100-6/" + f for f in ("LICENSE", "COPYING")],
    "OpenCORE AMR": [RAW + "BelledonneCommunications/opencore-amr/master/LICENSE"],
    "GnuTLS": [RAW + "gnutls/gnutls/3.8.13/COPYING.LESSERv2"],
    "Nettle": [LGPL3, GPL2],
    "GMP": [LGPL3, GPL2],
    "libunistring": [LGPL3, GPL2],
    "ALSA library": [RAW + "alsa-project/alsa-lib/v1.2.14/COPYING"],
    "libxcb, libXau": [FREE + "xorg/lib/libxcb/-/raw/master/COPYING", FREE + "xorg/lib/libxau/-/raw/master/COPYING"],
    "libdrm": [FREE + "mesa/libdrm/-/raw/libdrm-2.4.125/xf86drm.h#comment"],
    "MinGW-w64": [RAW + "mingw-w64/mingw-w64/master/" + f for f in (
        "COPYING", "COPYING.MinGW-w64-runtime/COPYING.MinGW-w64-runtime.txt", "mingw-w64-libraries/winpthreads/COPYING")] + [RAW + "gcc-mirror/gcc/master/COPYING.RUNTIME", GPL3],
    "libiconv": [LGPL21],
    "zlib": [RAW + "madler/zlib/master/LICENSE"],
    "PyObjC": [RAW + "ronaldoussoren/pyobjc/v13.0/pyobjc-core/License.txt"],
    "Inno Setup": [RAW + "jrsoftware/issrc/main/license.txt"],
    "ESPHome": [RAW + "esphome/esphome/{version}/LICENSE"],
    "ESP-IDF": [IDF + "LICENSE", IDF + "docs/en/COPYRIGHT.rst", IDF + "components/http_parser/LICENSE.txt", RAW + "gcc-mirror/gcc/master/COPYING.RUNTIME", GPL3],
    "FreeRTOS": [IDF + "components/freertos/FreeRTOS-Kernel/LICENSE.md"],
    "lwIP": [RAW + "espressif/esp-lwip/2.2.0-esp/COPYING"],
    "Mbed TLS": [RAW + "espressif/mbedtls/mbedtls-3.6.5-idf/LICENSE"],
    "Newlib": [IDF + "components/newlib/COPYING.NEWLIB"],
    "wpa_supplicant": [IDF + "components/wpa_supplicant/" + f for f in ("COPYING", "README")],
    "ArduinoJson": [RAW + "bblanchon/ArduinoJson/v7.4.3/LICENSE.txt"],
    "multipart-parser": [RAW + "zorxx/multipart-parser/master/LICENSE"],
    "mDNS": [RAW + "espressif/esp-protocols/mdns-v1.15.0/components/mdns/LICENSE"],
    "Improv Wi-Fi SDK": [RAW + "improv-wifi/sdk-cpp/v1.2.7/LICENSE"],
    "ESP Web Tools": [RAW + "esphome/esp-web-tools/10.4.0/LICENSE"],
    "esptool-js": [RAW + "espressif/esptool-js/main/LICENSE"],
}
LICENSE_FILE = re.compile(r"(^|/)(licen[cs]es?|copying|notice|copyright|unlicense)([-_.][^/]*)?$", re.I)
OFFER = f"""Source code
-----------
The libraries in PyAV (FFmpeg, x264, x265, LAME and the others listed under "Video") are used unchanged as PyAV ships them. Their
exact source archives, the patches and the build scripts:
  https://github.com/PyAV-Org/pyav-ffmpeg/tree/{PYAV_FFMPEG}   (scripts/pkg.py lists every archive)
  https://ffmpeg.org/releases/ffmpeg-8.1.1.tar.xz
  {VLC}x264/-/archive/{X264}/x264-{X264}.tar.bz2
  https://bitbucket.org/multicoreware/x265_git/downloads/x265_4.2.tar.gz
All other projects: see their links below. PixxelSpool itself: https://github.com/pixxelhoff/PixxelSpool"""


def get(url: str, start: int | None = None, end: int | None = None) -> bytes:
    head = {"User-Agent": "license-collector"} | ({"Range": f"bytes={start}-{end}"} if start is not None else {})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=head), timeout=40) as r:
                return r.read()
        except OSError:
            if attempt == 2:
                print("not reachable:", url, file=sys.stderr)
                raise


class Remote(io.RawIOBase):
    """A file on a server of which only the parts read are loaded: the license files of a package without the whole package."""

    def __init__(self, url: str, size: int):
        self.url, self.size, self.pos = url, size, 0
        self.tail_at = max(0, size - 65536)
        self.tail = get(url, self.tail_at, size - 1)

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else (self.pos if whence == 1 else self.size) + off
        return self.pos

    def readinto(self, buf):
        a, n = self.pos, min(len(buf), self.size - self.pos)
        if n <= 0:
            return 0
        buf[:n] = self.tail[a - self.tail_at:a - self.tail_at + n] if a >= self.tail_at else get(self.url, a, a + n - 1)
        self.pos += n
        return n


def norm(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def versions() -> dict:
    """Versions pinned in the requirements."""
    return {norm(m.group(1)): m.group(2) for f in REQ for m in re.finditer(r"^([A-Za-z0-9][\w.\-]*)==([\w.]+)", (ROOT / f).read_text(encoding="utf-8"), re.M)}


PINNED = versions()


def version_of(pkg: str) -> str:
    if norm(pkg) in PINNED:
        return PINNED[norm(pkg)]
    if norm(pkg).startswith("pyobjc"):
        return PINNED["pyobjc-framework-cocoa"]
    try:
        return version(pkg)
    except PackageNotFoundError:
        return json.loads(get(f"https://pypi.org/pypi/{pkg}/json"))["info"]["version"]


def pypi(pkg: str) -> list:
    """License files in the packages for Linux, Mac and Windows (Pillow ships other libraries on each)."""
    files = [f for f in json.loads(get(f"https://pypi.org/pypi/{pkg}/{version_of(pkg)}/json"))["urls"] if f["packagetype"] == "bdist_wheel"]
    out = []
    for system in ("none-any", "manylinux", "macosx", "win_amd64"):
        fit = [f for f in files if system in f["filename"]]
        fit = [f for f in fit if "cp312" in f["filename"]] or fit
        if not fit:
            continue
        f = fit[0]
        with zipfile.ZipFile(io.BufferedReader(Remote(f["url"], f["size"]), 65536)) as z:
            out += [z.read(n).decode("utf-8", "replace") for n in sorted(z.namelist()) if ".dist-info/" in n and not n.endswith(("/", ".py"))
                    and (LICENSE_FILE.search(n) or ".dist-info/licenses/" in n)]
    if not out:
        raise SystemExit(f"{pkg}: no license file in its packages, add a source in SOURCES")
    return out


def crates(path: str) -> list:
    """(name, texts) of the Rust libraries built into a package."""
    lock = tomllib.loads(get(RAW + path).decode())

    def one(p):
        data = get(f"https://static.crates.io/crates/{p['name']}/{p['name']}-{p['version']}.crate")
        with tarfile.open(fileobj=io.BytesIO(data)) as t:
            found = [t.extractfile(m).read().decode("utf-8", "replace") for m in t.getmembers() if m.isfile() and m.name.count("/") == 1 and LICENSE_FILE.search(m.name)]
            toml = tomllib.loads(next(t.extractfile(m).read().decode() for m in t.getmembers() if m.name.count("/") == 1 and m.name.endswith("/Cargo.toml")))["package"]
        who = ", ".join(toml.get("authors", []))
        return f"{p['name']} {p['version']} ({toml.get('license', 'see text')})", found or [f"License: {toml.get('license')}. {('Authors: ' + who) if who else ''}".strip()]
    with ThreadPoolExecutor(8) as pool:
        return list(pool.map(one, [p for p in lock["package"] if "crates.io" in p.get("source", "")]))


def clean(text: str) -> str:
    return "\n".join(x.rstrip() for x in text.replace("\r\n", "\n").replace("\f", "").expandtabs(4).strip("\n").split("\n"))


def fetch(item: dict) -> list:
    """[(what, [texts])] of an entry."""
    name, pkg = item["name"], item.get("pkg", [])
    out = []
    for s in SOURCES.get(name) or [f"pypi:{p}" for p in pkg if not p.startswith("python3-")]:
        if "{version}" in s:
            s = s.replace("{version}", esphome() if name == "ESPHome" else version_of(pkg[0]))
        if s.startswith("pypi:"):
            out.append((name, pypi(s[5:])))
        elif s.startswith("crates:"):
            out += crates(s[7:])
        elif s.startswith("text:"):
            out.append((name, [s[5:]]))
        else:
            text = get(s.removesuffix("#comment")).decode("utf-8", "replace")
            if s.endswith("#comment"):
                text = re.sub(r"^\s*(?:/\*+|\*+)[ \t]?", "", next(c for c in re.findall(r"/\*.*?\*/", text, re.S) if "Permission" in c).removesuffix("*/"), flags=re.M)
            if s.endswith(".rst"):
                text = re.sub(r"^\.\. (?:highlight|_).*\n", "", text, flags=re.M)      # markup only
            out.append((name, [text]))
    return out


def esphome() -> str:
    return re.search(r"esphome==([\w.]+)", (ROOT / ".github" / "workflows" / "reader-firmware.yml").read_text(encoding="utf-8")).group(1)


def stamp() -> dict:
    """What the two files were made for: checked by tools/thirdparty.py."""
    return {APP: f"PyAV {PINNED['av']}", FIRMWARE: f"ESPHome {esphome()}"}


def shipped() -> dict:
    groups = {g["title"]: g["items"] for g in json.loads(LIST.read_text(encoding="utf-8"))["groups"]}
    return {APP: [x for t in APP_GROUPS for x in groups[t] if x["name"] not in NOT_SHIPPED], FIRMWARE: [x for t in FW_GROUPS for x in groups[t]]}


def problems() -> list:
    """Without the internet: does every shipped project stand in its file, and is the file made for the current versions?"""
    bad = []
    for path, items in shipped().items():
        text = path.read_text(encoding="utf-8") if path.exists() else ""
        rel = path.relative_to(ROOT)
        if stamp()[path] not in text:
            bad.append(f"{rel}: not made for {stamp()[path]}, run tools/licenses.py")
        bad += [f"{rel}: no license text for {x['name']}, run tools/licenses.py" for x in items if f"\n{x['name']}  [" not in text]
    return bad


def build(items: list, title: str, intro: str) -> str:
    with ThreadPoolExecutor(8) as pool:
        got = list(pool.map(fetch, items))
    number, texts, users = {}, [], []          # the same text (e.g. Apache-2.0) stands in the file once
    index, inside = [], []

    def add(what, text):
        key = re.sub(r"\W+", " ", clean(text)).strip().lower()
        if key not in number:
            number[key] = len(texts) + 1
            texts.append(clean(text))
            users.append([])
        n = number[key]
        if what not in users[n - 1]:
            users[n - 1].append(what)
        return n
    for x, parts in zip(items, got):
        own = sorted({add(x["name"], t) for who, ts in parts if who == x["name"] for t in ts})
        lic = x["license"] if isinstance(x["license"], str) else x["license"][0]
        index.append(f"{x['name']}  [{', '.join(map(str, own))}]\n    {lic}\n    {x['url']}")
        libs = [(who, sorted({add(who, t) for t in ts})) for who, ts in parts if who != x["name"]]
        if libs:
            inside.append(f"Rust libraries in {x['name']}\n" + "\n".join(f"    {who}  [{', '.join(map(str, ns))}]" for who, ns in libs))
    line = "=" * 100
    body = "\n\n".join(f"{line}\n[{i}]  {', '.join(users[i - 1])}\n{line}\n\n{t}" for i, t in enumerate(texts, 1))
    return (f"{title}\n{'=' * len(title)}\n\n{intro}\n\nThe numbers in brackets lead to the license texts below.\n\n"
            + "\n\n".join(index + inside) + f"\n\n\n{body}\n")


def main():
    latest = json.loads(get(RAW + f"PyAV-Org/PyAV/v{PINNED['av']}/scripts/ffmpeg-latest.json"))["url"]
    if f"/{PYAV_FFMPEG}/" not in latest:
        raise SystemExit(f"PyAV {PINNED['av']} uses other libraries: {latest}\nAdjust PYAV_FFMPEG and the sources of the group “Video” (scripts/pkg.py there).")
    idf = get(RAW + f"esphome/esphome/{esphome()}/esphome/components/esp32/__init__.py").decode()
    used = ".".join(re.search(r'ESP_IDF_FRAMEWORK_VERSION_LOOKUP = \{\s*"recommended": cv\.Version\((\d+), (\d+), (\d+)\)', idf).groups())
    if used != ESP_IDF:
        raise SystemExit(f"ESPHome {esphome()} uses ESP-IDF {used}: adjust ESP_IDF and check the sources of the firmware.")
    items, mark = shipped(), stamp()
    APP.write_text(build(items[APP], "PixxelSpool: licenses of the software it uses", (
        f"PixxelSpool itself is under the GNU AGPL-3.0 (see LICENSE). It uses the software below, each under its own license.\n"
        f"Made for {mark[APP]}. Not every system contains every part.\nThe system packages in the Docker image and on the Raspberry Pi come from Debian with their own license files in /usr/share/doc.\n\n" + OFFER)), encoding="utf-8")
    FIRMWARE.write_text(build(items[FIRMWARE], "PixxelScale and wireless NFC readers: licenses of the firmware", (
        f"The firmware is made with {mark[FIRMWARE]} and contains the software below. ESP Web Tools and esptool-js belong to the install page.\n\n"
        "Source code\n-----------\nThe configuration and own components of the firmware (GNU AGPL-3.0) and the script that builds it:\n"
        "  https://github.com/pixxelhoff/PixxelSpool/tree/main/firmware/esphome-reader\n"
        f"ESPHome: https://github.com/esphome/esphome/tree/{esphome()}\nESP-IDF: https://github.com/espressif/esp-idf/tree/v{ESP_IDF}")), encoding="utf-8")
    for p in (APP, FIRMWARE):
        print(f"{p.relative_to(ROOT)}: {p.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
