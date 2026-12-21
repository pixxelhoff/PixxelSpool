"""Timelapse videos of the printers: what lies in the folder /timelapse of their SD card or USB stick, fetched over FTPS
when somebody wants to watch one. Also the print recordings of X1 and H2 series (folder /ipcam, about ten minutes each,
when "Print recording" is on), to look up what went wrong. On the printer only remove() deletes something: the one video somebody asked for.

X1 and H2 series write MP4 (H.264), which every browser plays. A1 and P1 series write AVI (single JPEG pictures), which
none does: those are turned into MP4 once. Fetched videos stay in DATA_DIR/timelapse (at most LIMIT, the ones not
watched for the longest go first), the last list of each printer too, so both are there while a printer is off. The
printer's small pictures are fetched in the background, one connection per printer at a time, videos first.
"""
from __future__ import annotations

import ftplib
import hashlib
import json
import logging
import os
import re
import shutil
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from fractions import Fraction
from pathlib import Path
from typing import Optional

from . import bambu, db

log = logging.getLogger(__name__)

DIR = db.DATA_DIR / "timelapse"
FOLDER = "/timelapse"
RECORDINGS = "/ipcam"        # print recordings (X1, H2 series): a video's "dir" says which folder it is in
LIMIT = 1024 ** 3            # all fetched videos together
MAX_SIZE = 600 * 1024 ** 2   # one video
MAX_VIDEOS = 1000            # per printer and folder: the recordings come in parts of 10 minutes
FRESH = 60                   # seconds a list counts as new
KINDS = (".mp4", ".avi")

_lock = threading.Lock()     # _lists, _jobs
_lists: dict = {}            # printer id -> {"at", "videos", "error"}
_jobs: dict = {}             # video id -> {"state": "load"|"convert"|"error", "done", "size", "error", "printer"}
_ftp_lock: dict = {}         # printer id -> Lock: one connection at a time
_work = ThreadPoolExecutor(max_workers=2, thread_name_prefix="timelapse")
_convert = threading.Lock()  # one at a time: it takes a processor core
_urgent: dict = {}           # printer id -> videos waiting for its connection: the pictures make way
_pics: set = set()           # printers whose pictures are being fetched
on_change = lambda: None     # a picture came or a video is there (main tells the open pages)


class LapseError(Exception):
    pass


class _Stopped(LapseError):
    """Nobody wants to see it any more (stop())."""


# ---------------------------------------------------------------- the printer

def _time(name: str) -> Optional[str]:
    """The start of the recording as the printer puts it into the name: video_2026-12-19_14-30-05.mp4 (its own clock: zone())."""
    m = re.search(r"(\d{4})-(\d\d)-(\d\d)[_ T-](\d\d)-(\d\d)-(\d\d)", name)
    try:
        return datetime(*map(int, m.groups())).isoformat(sep=" ") if m else None
    except ValueError:
        return None


def _entries(f, folder: str) -> dict:
    """{file name: size} of a folder; {} when it is not there."""
    lines: list = []
    try:
        f.retrlines("LIST " + folder, lines.append)
    except ftplib.error_perm:
        return {}
    out = {}
    lines = [ln for ln in lines if ln.strip() and not re.match(r"total\b", ln)]
    if lines and not any(re.match(r"[-dl]\S{9}", ln) for ln in lines):      # only its shape: no names in the log
        log.info("Timelapse folder: unknown list format, %d lines like %s", len(lines), re.sub(r"[A-Za-z]", "a", re.sub(r"\d", "9", lines[0]))[:120])
        return _sizes(f, folder)
    for ln in lines[:MAX_VIDEOS * 4]:
        m = re.match(r"-\S{9}\S*\s+\d+\s+\S+\s+\S+\s+(\d+)\s+\w{3}\s+\d+\s+[\d:]+\s(.+)$", ln)
        if m:
            out[m[2].strip()] = int(m[1])
    return out


def _sizes(f, folder: str) -> dict:
    """The same with NLST and SIZE, for a printer whose LIST looks different."""
    out: dict = {}
    names = [n.rstrip("/").rsplit("/", 1)[-1] for n in f.nlst(folder)]
    f.voidcmd("TYPE I")
    for n in [n for n in names if _name_ok(n) and "." in n][:300]:
        try:
            out[n] = f.size(f"{folder}/{n}") or 0
        except ftplib.error_perm:
            pass
    return out


def _name_ok(n: str) -> bool:
    return 0 < len(n) <= 160 and not n.startswith(".") and not re.search(r"[/\\\x00-\x1f\x7f]", n)


def _dir(v: dict) -> str:
    return RECORDINGS if v.get("dir") == RECORDINGS else FOLDER


def _read(cfg: dict, was: list = ()) -> list:
    """The videos on a printer, newest first: timelapses and print recordings. was: the last list, its recordings stay when
    the printer does not show that folder (not every one has it)."""
    f = bambu._ftp(cfg)
    out = []
    try:
        for d in (FOLDER, RECORDINGS):
            try:
                files = _entries(f, d)
            except (ftplib.Error, OSError, EOFError) as e:
                if d == FOLDER:
                    raise
                log.info("Print recordings: %s", type(e).__name__)
                out += [v for v in was if _dir(v) == d and not v.get("gone")]
                break
            pics = {n.rsplit(".", 1)[0]: n for n in (_entries(f, d + "/thumbnail") if files else {})
                    if n.lower().endswith((".jpg", ".jpeg", ".png")) and _name_ok(n)}
            vs = [{"name": n, "size": s, "ts": _time(n), "pic": pics.get(n.rsplit(".", 1)[0]), **({"dir": d} if d != FOLDER else {})}
                  for n, s in files.items() if n.lower().endswith(KINDS) and _name_ok(n) and s > 0]
            out += sorted(vs, key=lambda v: (v["ts"] or "", v["name"]), reverse=True)[:MAX_VIDEOS]
    finally:
        _bye(f)
    out.sort(key=lambda v: (v["ts"] or "", v["name"]), reverse=True)
    return out


def _bye(f) -> None:
    try:
        f.quit()
    except Exception:
        f.close()


def _pull(f, path: str, target: Path, size: int, step=None) -> None:
    with open(target, "wb") as out:
        def take(chunk: bytes) -> None:
            if out.tell() + len(chunk) > size:      # it grew since the list was read
                raise LapseError("This video is still being recorded. Try again later.")
            out.write(chunk)
            if step:
                step(out.tell())
        f.retrbinary("RETR " + path, take, blocksize=128 * 1024)


def _get(cfg: dict, path: str, target: Path, size: int, step=None) -> None:
    f = bambu._ftp(cfg)
    try:
        _pull(f, path, target, size, step)
    except Exception:
        f.close()       # in the middle of a file the printer has no goodbye to give
        raise
    _bye(f)


# ---------------------------------------------------------------- lists

def _pid_ok(pid: str) -> bool:
    return bool(re.fullmatch(r"[A-Za-z0-9_-]{1,40}", pid or ""))


def vid(pid: str, v: dict) -> str:
    """Id of a video, also its file name here: another recording under the same name is another one."""
    return hashlib.sha1(f"{pid}|{v['name']}|{v['size']}{'|' + RECORDINGS if v.get('dir') == RECORDINGS else ''}".encode()).hexdigest()[:20]


def _known(pid: str) -> dict:
    """The last list of a printer, also from before the last start."""
    with _lock:
        if pid in _lists:
            return _lists[pid]
    try:
        d = json.loads((DIR / f"{pid}.json").read_text(encoding="utf-8"))
        vs = [{k: v.get(k) for k in ("name", "size", "ts", "pic", "gone", "dir")} for v in d["videos"] if _name_ok(v["name"]) and int(v["size"])]
        got = {"at": float(d["at"]), "videos": vs, "error": None}
    except (OSError, ValueError, KeyError, TypeError):
        got = {"at": 0.0, "videos": [], "error": None}
    with _lock:
        return _lists.setdefault(pid, got)


def _turn(pid: str) -> threading.Lock:
    """The lock of a printer's connection."""
    with _lock:
        return _ftp_lock.setdefault(pid, threading.Lock())


def _keep(pid: str, at: float, videos: list) -> None:
    with _lock:
        _lists[pid] = {"at": at, "videos": videos, "error": None}
    DIR.mkdir(parents=True, exist_ok=True)
    tmp = DIR / f"{pid}.tmp"
    tmp.write_text(json.dumps({"at": at, "videos": videos}), encoding="utf-8")
    tmp.replace(DIR / f"{pid}.json")


def _ask(pid: str, cfg: dict) -> None:
    lk = _turn(pid)
    if not lk.acquire(timeout=8):       # a video is on its way: what is known has to do
        return
    try:
        was = _known(pid)
        if time.time() - was["at"] < 3 and not was["error"]:      # somebody else just asked
            return
        try:
            vs = _read(cfg, was["videos"])
        except Exception as e:
            log.info("Timelapses, %s: %s", bambu.name_of(pid), type(e).__name__)
            with _lock:
                _lists[pid] = {**was, "error": "The printer did not answer. Is it switched on?"}
            return
        now = {vid(pid, v) for v in vs}
        for v in was["videos"]:         # no longer on the printer: it stays while the video is here
            i = vid(pid, v)
            if i not in now:
                if (DIR / f"{i}.mp4").exists():
                    vs.append({**v, "gone": True})
                else:
                    (DIR / f"{i}.jpg").unlink(missing_ok=True)
        vs.sort(key=lambda v: (v["ts"] or "", v["name"]), reverse=True)
        _keep(pid, time.time(), vs)
    finally:
        lk.release()
    _pictures(pid, cfg)


def listing(printers: dict, fresh: bool = True) -> list:
    """[{"printer", "error", "videos"}]; printers: {id: its connection data, or None when it cannot be reached now}.
    fresh: ask those whose list is older than a minute (else only what is known)."""
    if fresh:
        todo = [(p, c) for p, c in printers.items() if c and time.time() - _known(p)["at"] > FRESH]
        if todo:
            with ThreadPoolExecutor(max_workers=len(todo)) as pool:
                list(pool.map(lambda x: _ask(*x), todo))
    out = []
    for pid, cfg in printers.items():
        k, vs = _known(pid), []
        for v in k["videos"]:
            i = vid(pid, v)
            here = (DIR / f"{i}.mp4").exists()
            if here or not v.get("gone"):
                vs.append({"id": i, "name": v["name"], "size": v["size"], "ts": v["ts"], "here": here, "gone": bool(v.get("gone")),
                           "kind": "recording" if v.get("dir") == RECORDINGS else "timelapse",
                           "pic": (DIR / f"{i}.jpg").exists()})
        out.append({"printer": pid, "error": k["error"] if cfg else "off", "at": k["at"], "videos": vs})
    return out


def find(i: str, pids: list) -> tuple:
    """(printer id, video) of an id from listing()."""
    if re.fullmatch(r"[0-9a-f]{20}", i or ""):
        for pid in pids:
            v = next((v for v in _known(pid)["videos"] if vid(pid, v) == i), None)
            if v:
                return pid, v
    raise LapseError("This video is no longer on the printer.")


# ---------------------------------------------------------------- deleting

def remove(i: str, pid: str, v: dict, cfg: Optional[dict]) -> None:
    """Delete one video for good: on the printer, with its picture, and the copy here. Nothing is deleted here when the
    printer did not do it. v is from find(), so its name is one the printer itself listed."""
    with _lock:
        if _jobs.get(i, {}).get("state") in ("load", "convert"):
            raise LapseError("This video is being fetched. Please wait a moment.")
    if not v.get("gone") and not cfg:
        raise LapseError("The printer did not answer. Is it switched on?")
    lk = _turn(pid)
    with _lock:
        _urgent[pid] = _urgent.get(pid, 0) + 1      # the pictures make way
    got = lk.acquire(timeout=20)
    with _lock:
        _urgent[pid] -= 1
    if not got:
        raise LapseError("Another video is being fetched from this printer. Please wait a moment.")
    try:
        if not v.get("gone"):
            try:
                f = bambu._ftp(cfg)
            except Exception as e:
                log.info("Deleting a timelapse, %s: %s", bambu.name_of(pid), type(e).__name__)
                raise LapseError("The printer did not answer. Is it switched on?")
            try:
                d = _dir(v)
                there = _entries(f, d)
                if v["name"] in there and there[v["name"]] != v["size"]:      # another recording has this name by now
                    raise LapseError("This video has changed on the printer. Open the list again.")
                if v["name"] in there:
                    f.delete(f"{d}/{v['name']}")
                    if v["name"] in _entries(f, d):
                        raise LapseError("The printer did not delete the video.")
                if v.get("pic"):
                    try:
                        f.delete(f"{d}/thumbnail/{v['pic']}")
                    except ftplib.Error:
                        pass
            except LapseError:
                raise
            except Exception as e:
                log.info("Deleting a timelapse, %s: %s", bambu.name_of(pid), type(e).__name__)
                raise LapseError("The printer did not delete the video.")
            finally:
                _bye(f)
            log.info("Timelapse deleted on %s", bambu.name_of(pid))
        with _lock:
            _jobs.pop(i, None)
        for ext in (".mp4", ".jpg"):
            (DIR / f"{i}{ext}").unlink(missing_ok=True)
        k = _known(pid)
        _keep(pid, k["at"], [x for x in k["videos"] if vid(pid, x) != i])
    finally:
        lk.release()
    if cfg:
        _pictures(pid, cfg)


# ---------------------------------------------------------------- fetching

def state(i: str) -> dict:
    if (DIR / f"{i}.mp4").exists():
        return {"state": "ready"}
    with _lock:
        return dict(_jobs.get(i) or {"state": "none"})


def load(i: str, pid: str, v: dict, cfg: Optional[dict]) -> dict:
    """Start fetching a video (nothing to do when it is here or on its way). Returns state()."""
    if (DIR / f"{i}.mp4").exists():
        os.utime(DIR / f"{i}.mp4")       # watched now: kept the longest
        return {"state": "ready"}
    if not cfg:
        raise LapseError("The printer did not answer. Is it switched on?")
    if v["size"] > MAX_SIZE:
        raise LapseError("The video is too large.")
    DIR.mkdir(parents=True, exist_ok=True)
    if shutil.disk_usage(DIR).free < 2 * v["size"] + 300 * 1024 ** 2:
        raise LapseError("Not enough disk space for this video.")
    with _lock:
        if _jobs.get(i, {}).get("state") not in ("load", "convert"):
            if sum(j["state"] in ("load", "convert") for j in _jobs.values()) >= 6:
                raise LapseError("Several videos are being fetched already. Please wait a moment.")
            _jobs[i] = {"state": "load", "done": 0, "size": v["size"]}
            _urgent[pid] = _urgent.get(pid, 0) + 1
            _work.submit(_fetch, i, pid, v, cfg)
        else:
            _jobs[i].pop("stop", None)      # wanted again before it had stopped
        return dict(_jobs[i])


def stop(i: str) -> dict:
    """Give up fetching a video (its window was closed); what is there of it so far goes."""
    with _lock:
        if _jobs.get(i, {}).get("state") in ("load", "convert"):
            _jobs[i]["stop"] = True
    return {"state": "none"}


def _fetch(i: str, pid: str, v: dict, cfg: dict) -> None:
    raw, out, waits = DIR / f"{i}.part", DIR / f"{i}.mp4", True

    def say(**k) -> None:
        with _lock:
            if _jobs[i].get("stop") and k.get("state") != "error":
                raise _Stopped
            _jobs[i].update(k)
    try:
        with _turn(pid):
            say()
            _get(cfg, f"{_dir(v)}/{v['name']}", raw, v["size"], lambda n: say(done=n))
        with _lock:
            _urgent[pid] -= 1
        waits = False
        if raw.stat().st_size < v["size"]:
            raise LapseError("The connection to the printer broke off.")
        if plays(raw):
            raw.replace(out)
        else:
            say(state="convert", done=0, size=0)
            with _convert:
                tmp = DIR / f"{i}.new"
                try:
                    convert(raw, tmp, lambda n, of: say(done=n, size=of))
                    tmp.replace(out)
                except LapseError:
                    raise
                except Exception as e:
                    log.info("Timelapse of %s: %s", bambu.name_of(pid), type(e).__name__)
                    raise LapseError("This video is damaged or not finished yet.")
                finally:
                    tmp.unlink(missing_ok=True)
        if not (DIR / f"{i}.jpg").exists():
            still(out, DIR / f"{i}.jpg")
        _tidy(keep=i)
        with _lock:
            _jobs.pop(i, None)
        on_change()
    except _Stopped:
        with _lock:
            _jobs.pop(i, None)
    except Exception as e:
        text = str(e) if isinstance(e, LapseError) else "The video could not be fetched from the printer."
        log.info("Timelapse of %s: %s %s", bambu.name_of(pid), type(e).__name__, e)
        say(state="error", error=text)
    finally:
        raw.unlink(missing_ok=True)
        if waits:
            with _lock:
                _urgent[pid] -= 1
        _pictures(pid, cfg)


def _pictures(pid: str, cfg: dict) -> None:
    """Fetch the printer's pictures of its videos that are not here yet, in the background."""
    todo = [(DIR / f"{vid(pid, v)}.jpg", f"{_dir(v)}/thumbnail/{v['pic']}") for v in _known(pid)["videos"] if v.get("pic") and not v.get("gone")]
    todo = [x for x in todo if not x[0].exists()][:300]
    with _lock:
        if not todo or pid in _pics or _urgent.get(pid):
            return
        _pics.add(pid)

    def run() -> None:
        f, n = None, 0
        try:
            with _turn(pid):
                f = bambu._ftp(cfg)
                for target, name in todo:
                    if _urgent.get(pid):
                        break
                    tmp = target.with_suffix(".part")
                    try:
                        _pull(f, name, tmp, 4 * 1024 ** 2)
                        with open(tmp, "rb") as t:
                            if t.read(4).startswith((b"\xff\xd8\xff", b"\x89PNG")):
                                tmp.replace(target)
                                n += 1
                    except (ftplib.error_perm, LapseError):
                        pass
                    finally:
                        tmp.unlink(missing_ok=True)
                    if n and not n % 12:
                        on_change()
        except Exception as e:
            log.info("Pictures of the timelapses, %s: %s", bambu.name_of(pid), type(e).__name__)
        finally:
            if f:
                _bye(f)
            with _lock:
                _pics.discard(pid)
            if n:
                on_change()
    threading.Thread(target=run, daemon=True, name="timelapse-pictures").start()


def picture(i: str) -> Optional[Path]:
    p = DIR / f"{i}.jpg"
    return p if re.fullmatch(r"[0-9a-f]{20}", i or "") and p.exists() else None


def video(i: str) -> Optional[Path]:
    p = DIR / f"{i}.mp4"
    return p if re.fullmatch(r"[0-9a-f]{20}", i or "") and p.exists() else None


def faster(path: Path, k: int = 2) -> list:
    """Safari shows only the key frames above 2x. So 4x is the same video at 2x whose clock runs twice as fast: only the
    time scales (mvhd, mdhd) change, no picture is touched. Returns [(offset, 4 bytes)], empty if it cannot be done."""
    out = []

    def walk(f, pos: int, end: int) -> None:
        while pos + 8 <= end:
            f.seek(pos)
            h = f.read(16)
            size, kind, head = int.from_bytes(h[:4], "big"), h[4:8], 8
            if size == 1:
                size, head = int.from_bytes(h[8:16], "big"), 16
            elif size == 0:
                size = end - pos
            if size < head or pos + size > end:
                raise ValueError
            if kind in (b"moov", b"trak", b"mdia"):
                walk(f, pos + head, pos + size)
            elif kind in (b"mvhd", b"mdhd"):
                f.seek(pos + head)
                at = pos + head + (20 if f.read(1) == b"\x01" else 12)      # version 1 has 64-bit times before it
                f.seek(at)
                out.append((at, (int.from_bytes(f.read(4), "big") * k).to_bytes(4, "big")))
            pos += size

    try:
        with open(path, "rb") as f:
            walk(f, 0, path.stat().st_size)
    except (OSError, ValueError, OverflowError, RecursionError):
        return []
    return out if len(out) > 1 else []


def part(path: Path, a: int, b: int, patches: list):
    """Bytes a to b (included) of the file with the patches in them, in pieces."""
    with open(path, "rb") as f:
        f.seek(a)
        while a <= b:
            chunk = bytearray(f.read(min(262144, b - a + 1)))
            if not chunk:
                return
            for at, new in patches:
                for i, c in enumerate(new):
                    if 0 <= at + i - a < len(chunk):
                        chunk[at + i - a] = c
            yield bytes(chunk)
            a += len(chunk)


# ---------------------------------------------------------------- video files (PyAV)

def _av():
    from . import camera
    if camera.av is None:
        raise LapseError("This video format cannot be played here.")
    return camera.av


def plays(path: Path) -> bool:
    """Does a browser play it as it is? MP4 with H.264."""
    with open(path, "rb") as f:
        head = f.read(12)
    if head[4:8] != b"ftyp":
        return False
    try:
        with _av().open(str(path)) as c:
            return bool(c.streams.video) and c.streams.video[0].codec_context.name == "h264"
    except LapseError:
        return True


def convert(src: Path, dst: Path, step=None) -> None:
    av = _av()
    codec = next((c for c in ("libx264", "h264_videotoolbox", "libopenh264") if c in av.codecs_available), None)
    if not codec:
        raise LapseError("This video format cannot be played here.")
    with av.open(str(src)) as inp, av.open(str(dst), "w", format="mp4", options={"movflags": "+faststart"}) as out:
        if not inp.streams.video:
            raise LapseError("This file is not a video.")
        vin = inp.streams.video[0]
        w, h = vin.codec_context.width, vin.codec_context.height
        if not 16 <= w <= 4096 or not 16 <= h <= 4096:
            raise LapseError("This file is not a video.")
        rate = vin.average_rate or vin.guessed_rate or Fraction(24)
        rate = Fraction(rate).limit_denominator(1000) if 1 <= rate <= 120 else Fraction(24)
        s = out.add_stream(codec, rate=rate)
        s.width, s.height, s.pix_fmt = w // 2 * 2, h // 2 * 2, "yuv420p"
        s.codec_context.thread_count = 2
        if codec == "libx264":
            s.options = {"preset": "veryfast", "crf": "20"}
        else:
            s.bit_rate = 6_000_000
        total, n = vin.frames or 0, 0
        for pkt in inp.demux(vin):
            try:
                frames = pkt.decode()
            except av.error.InvalidDataError:       # a damaged picture is left out
                continue
            for fr in frames:
                fr = fr.reformat(s.width, s.height, "yuv420p")
                fr.pts, fr.time_base = n, 1 / rate
                out.mux(s.encode(fr))
                n += 1
                if n > 50000:
                    raise LapseError("The video is too large.")
                if step and not n % 10:
                    step(n, total)
        if not n:
            raise LapseError("This file is not a video.")
        out.mux(s.encode(None))


def still(src: Path, dst: Path) -> None:
    """The last picture of a video (the finished print) as its preview."""
    from . import camera
    try:
        with _av().open(str(src)) as c:
            s = c.streams.video[0]
            if s.duration:
                c.seek(max(0, int(s.duration - 1 / s.time_base)), stream=s)
            last = None
            for last in c.decode(s):
                pass
            if last is not None:
                w = min(640, last.width)
                dst.write_bytes(camera._Jpeg(w // 2 * 2, last.height * w // last.width // 2 * 2, 4).encode(last))
    except Exception as e:          # only the preview
        log.info("Preview of a timelapse: %s", type(e).__name__)


# ---------------------------------------------------------------- disk space

def _tidy(keep: str = "") -> None:
    fs = sorted(((f.stat().st_mtime, f.stat().st_size, f) for f in DIR.glob("*.mp4")), key=lambda x: x[0])
    total = sum(x[1] for x in fs)
    for _, size, f in fs:
        if total <= LIMIT:
            break
        if f.stem != keep:
            f.unlink(missing_ok=True)
            total -= size


def usage() -> dict:
    fs = [f.stat().st_size for f in DIR.glob("*.mp4")] if DIR.exists() else []
    return {"count": len(fs), "bytes": sum(fs)}


def clear() -> int:
    """Delete the fetched videos (they stay on the printers)."""
    n = 0
    for f in DIR.glob("*") if DIR.exists() else []:
        if f.suffix in (".mp4", ".jpg"):
            n += f.suffix == ".mp4"
            f.unlink(missing_ok=True)
    return n


def forget(pid: str) -> None:
    """A printer was removed: its list and videos go."""
    if not _pid_ok(pid):
        return
    for v in _known(pid)["videos"]:
        for ext in (".mp4", ".jpg"):
            (DIR / f"{vid(pid, v)}{ext}").unlink(missing_ok=True)
    with _lock:
        _lists.pop(pid, None)
    (DIR / f"{pid}.json").unlink(missing_ok=True)


def start() -> None:
    """Leftovers of a fetch cut off by a restart."""
    for pat in ("*.part", "*.new", "*.tmp"):
        for f in DIR.glob(pat) if DIR.exists() else []:
            f.unlink(missing_ok=True)


# ---------------------------------------------------------------- which print it shows

CHINA = timezone(timedelta(hours=8))
ZONES = {"local": None, "china": CHINA, "utc": timezone.utc}


def local(ts: str, zone: str) -> str:
    """A time of a printer's clock as the time here."""
    t = datetime.fromisoformat(ts)
    return ts if not ZONES[zone] else t.replace(tzinfo=ZONES[zone]).astimezone().replace(tzinfo=None).isoformat(sep=" ")


def zone(videos: list, prints: list) -> str:
    """Which time a printer writes into the names. An H2C was seen to use Chinese time whatever is set on it, so: the one
    of local, Chinese and universal time that fits the recorded prints best: the most prints with a video of their own (with
    the wrong time several fall on one print), and start + duration = end. Never one that puts a video into the future."""
    ends = [(datetime.fromisoformat(p["ts"]), p["minutes"]) for p in prints if (p["minutes"] or 0) >= 10 and p["ts"]]
    now, best = datetime.now() + timedelta(minutes=10), ("local", -1)
    raw = [{"id": i, "ts": v["ts"]} for i, v in enumerate(videos[:200]) if v["ts"]]
    for z in ZONES:
        vs = [{**v, "ts": local(v["ts"], z)} for v in raw]
        ts = [datetime.fromisoformat(v["ts"]) for v in vs]
        if ts and max(ts) > now:
            continue
        # (a recording starts with the first layer, some minutes into the print)
        hits = len(match(vs, prints)) + sum(any(abs((e - t).total_seconds() / 60 - m) <= max(15, .08 * m) for e, m in ends) for t in ts)
        if hits > best[1]:
            best = (z, hits)
    return best[0]


def match(videos: list, prints: list, many: bool = False) -> dict:
    """{video id: print id}: a recording starts with the print, so it belongs to the one it lies in: its start plus the
    duration is the print's end. prints: [{"id", "ts" (its end), "minutes"}] of the same printer. Nothing when in doubt;
    of two videos for one print only the closer one, unless many (the ten-minute parts of a print recording)."""
    best: dict = {}                     # print id -> (distance, video id)
    out: dict = {}
    for v in videos:
        if not v["ts"]:
            continue
        t, hits = datetime.fromisoformat(v["ts"]), []
        for p in prints:
            try:
                left = (datetime.fromisoformat(p["ts"]) - t).total_seconds() / 60      # from the start of the video to the end of the print
            except (TypeError, ValueError):
                continue
            mins = p["minutes"] or 0
            if -3 <= left <= (mins * 1.25 + 30 if mins else 24 * 60):
                hits.append((left, p["id"]))
        if hits:
            hits.sort()                 # the first print that ended after the recording began
            d, pid = hits[0]
            if many:
                out[v["id"]] = pid
            elif pid not in best or d < best[pid][0]:
                best[pid] = (d, v["id"])
    return out if many else {v: p for p, (_, v) in best.items()}
