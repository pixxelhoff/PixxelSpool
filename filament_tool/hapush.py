"""Messages to phones through Home Assistant: its companion app shows them, no HTTPS address needed.

Home Assistant has one action per phone with its app, notify.mobile_app_<device>. Which phones get messages is chosen
under Options › Push notifications and kept in data/push.json ("ha"); the kinds of messages are the same as for the
direct way (push.py). As a Home Assistant app the Supervisor passes the call on, otherwise it goes to the address with
the token entered for the sensors. Only actions of that one form are called, nothing else in Home Assistant.
"""
from __future__ import annotations

import hashlib
import http.client
import itertools
import json
import logging
import re
import secrets
import threading
import time
import unicodedata
import urllib.error
import urllib.request
from datetime import datetime

from . import host

log = logging.getLogger(__name__)
PHONE = re.compile(r"mobile_app_[a-z0-9_]{1,200}")
ORIGIN = re.compile(r"https?://(?!localhost\b|127\.|\[::1\])[^\s/?#@]{1,250}")
PICTURES = "pixxelspool"     # folder in Home Assistant's media folder for the camera pictures of the messages
SHORT = re.compile(r"[A-Za-z0-9:@._%#-]{1,52}")     # with "pixxelspool-" at most 64 bytes, see _tag
_shot = itertools.count(int(time.time()))      # number of the next picture, see _picture
RETRY = (30, 120)       # seconds: Home Assistant restarts now and then, a message should not get lost by that
# texts that are commands for the companion app when a message consists of them (a print can have any name)
COMMAND = re.compile(r"(command_|clear_notification|remove_channel|delete_alert|clear_badge|request_location_update|update_\w+$|TTS$)", re.I)


class Off(ValueError):
    """Home Assistant is not connected or switched off."""


def _config() -> dict:
    from . import homeassistant, settings
    cfg = homeassistant.load_config()
    if not cfg:
        raise Off("not set up")
    if not settings.load().get("ha_on", True):
        raise Off("switched off")
    return cfg


def _call(cfg: dict, method: str, path: str, body: dict = None, timeout: float = 10, raw: bytes = None, ctype: str = ""):
    """Home Assistant's REST API; returns the parsed answer, raises ValueError with a readable text. raw: a body other
    than JSON, of the type ctype."""
    if cfg.get("managed"):
        from . import supervisor
        try:
            status, data = supervisor.request(method, "/core" + path, body, timeout, raw, ctype)
        except (OSError, http.client.HTTPException) as e:
            raise ValueError(f"Home Assistant not reachable ({e})")
    else:
        req = urllib.request.Request(cfg["url"].rstrip("/") + path, method=method,
                                     data=raw if raw is not None else json.dumps(body).encode() if body is not None else None,
                                     headers={"Authorization": "Bearer " + cfg["token"], "Content-Type": ctype or "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                status, data = r.status, r.read()
        except urllib.error.HTTPError as e:
            status, data = e.code, b""
        except (OSError, http.client.HTTPException) as e:       # also broken off while it restarts
            raise ValueError(f"Home Assistant not reachable ({getattr(e, 'reason', e)})")
    if status in (401, 403):
        raise ValueError("Token rejected by Home Assistant")
    if status not in (200, 201):
        raise ValueError(f"Home Assistant responds with {status}")
    try:
        return json.loads(data)
    except ValueError:
        raise ValueError("Home Assistant sent an unreadable answer")


def _slug(name: str) -> str:
    """A device name the way Home Assistant turns it into the name of the action."""
    name = name.replace("ß", "ss").replace("’", "'")
    name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "_", name).strip("_")


def _plain_name(phone: str) -> str:
    words = phone[len("mobile_app_"):].replace("_", " ").strip()
    return re.sub(r"\bip(hone|ad)\b", r"iP\1", words[:1].upper() + words[1:], flags=re.I) or phone


def phones() -> dict:
    """The phones Home Assistant knows: {action: name}. Raises Off or ValueError."""
    cfg = _config()
    services = _call(cfg, "GET", "/api/services")
    found = [a for d in services if isinstance(d, dict) and d.get("domain") == "notify"
             for a in (d.get("services") or {}) if PHONE.fullmatch(a)] if isinstance(services, list) else []
    if not found:
        return {}
    names = {}
    try:        # nicer names: the same device also has an entity notify.…, with its name as the user wrote it
        for s in _call(cfg, "GET", "/api/states"):
            name = str((s.get("attributes") or {}).get("friendly_name") or "")
            if str(s.get("entity_id", "")).startswith("notify.") and name:
                names["mobile_app_" + _slug(name)] = name[:80]
    except (ValueError, AttributeError, TypeError):
        pass
    return {a: names.get(a) or _plain_name(a) for a in sorted(found)}


def state() -> dict:
    """For the options: {"on", "why", "phones": [{id, name, on, known, last_ok, error}]}."""
    from . import push
    ha = push.ha_load()
    chosen, names, log_ = (ha.get(k) or {} for k in ("phones", "names", "log"))
    known, why, on = {}, "", True
    try:
        known = phones()
    except Off as e:
        on, why = False, str(e)
    except ValueError as e:
        why = str(e)
    return {"on": on, "why": why, "phones": [
        {"id": a, "name": known.get(a) or names.get(a) or _plain_name(a), "on": a in chosen, "known": a in known or bool(why),
         **{k: (log_.get(a) or {}).get(k, "") for k in ("last_ok", "error")}} for a in sorted({*known, *chosen})]}


def choose(phone: str, on: bool, origin: str = "") -> None:
    """Switch one phone on or off. origin: address this PixxelSpool was opened with, a tap on a message opens it."""
    from . import push
    if not PHONE.fullmatch(phone):
        raise ValueError("Unknown phone")
    name = phones().get(phone) if on else ""
    if on and not name:
        raise ValueError("Home Assistant doesn't know this phone any more")
    with push.ha_edit() as ha:
        ha["phones"] = [p for p in ha.get("phones") or [] if p != phone] + ([phone] if on else [])
        for k in ("names", "log"):
            ha[k] = {p: v for p, v in (ha.get(k) or {}).items() if p in ha["phones"]}
        if on:
            ha["names"][phone] = name
        if ORIGIN.fullmatch(origin or ""):
            ha["origin"] = origin


def _target(origin: str, url: str) -> str:
    """What a tap opens: PixxelSpool in Home Assistant's sidebar, or the address it was set up with."""
    if host.HAAPP:
        to = host.ha_panel()        # what to open ("#queue") behind it: PixxelSpool reads it from the address of HA's page
        return to + url[url.find("#"):] if to and "#" in url else to
    return origin + url if origin else ""


def _tag(key: str) -> str:
    """The name of a message; a new one with the same name replaces it. Apple takes 64 bytes at most and plain
    characters only, and drops the whole message otherwise, while Home Assistant still answers 200. Keys with the name
    of a file in them (a print started at the printer) are longer: they become a hash."""
    return "pixxelspool-" + (key if SHORT.fullmatch(key) else hashlib.sha256(key.encode()).hexdigest()[:32])


def message(title: str, body: str, url: str, tag: str, high: bool, origin: str = "") -> dict:
    if not body:
        title, body = "PixxelSpool", title
    if COMMAND.match(body.strip()):
        body = f"“{body.strip()}”"
    data = {"group": "PixxelSpool", "channel": "PixxelSpool"}
    if tag:
        data["tag"] = _tag(tag)
    to = _target(origin, url)
    if to:
        data.update(url=to, clickAction=to)         # iPhone, Android
    if high:
        data.update(ttl=0, priority="high")         # Android: also while the phone sleeps
    return {"title": title, "message": body, "data": data}


def _picture(pid: str) -> str:
    """A printer's camera picture now, put into Home Assistant's media folder (media/pixxelspool/<printer>-<0 to 9>.jpg: ten
    per printer take turns, as phones keep pictures; no "?" behind the name, the iPhone app up to 2026.12 breaks it). Returns the address the companion app loads it from
    (with Home Assistant's sign-in), "" without a camera picture or when Home Assistant does not take it: uploading
    needs an administrator, which a token of another user is not."""
    from . import push
    try:
        jpg = push.picture(pid)
    except Exception as e:
        log.info("Push picture: %s", type(e).__name__)
        jpg = None
    if not jpg:
        return ""
    name = f"{re.sub(r'[^a-z0-9_-]', '', pid.lower())[:40] or 'printer'}-{next(_shot) % 10}.jpg"
    b = "pixxelspool" + secrets.token_hex(12)
    raw = (f'--{b}\r\nContent-Disposition: form-data; name="media_content_id"\r\n\r\nmedia-source://media_source/local/{PICTURES}\r\n'
           f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="{name}"\r\nContent-Type: image/jpeg\r\n\r\n').encode() \
        + jpg + f"\r\n--{b}--\r\n".encode()
    try:
        _call(_config(), "POST", "/api/media_source/local_source/upload", raw=raw, ctype="multipart/form-data; boundary=" + b, timeout=8)
    except (Off, ValueError) as e:
        log.info("Push picture not taken by Home Assistant: %s", e)
        return ""
    return f"/media/local/{PICTURES}/{name}"


def send(title: str, body: str = "", url: str = "/", tag: str = "", urgency: str = "normal", only: str = "",
         retry: tuple = (), printer: str = "") -> dict:
    """Send to the chosen phones (or only one of them). printer: with a picture of its camera."""
    from . import push
    ha = push.ha_load()
    todo = [p for p in ha.get("phones") or [] if not only or p == only]
    total, err = len(todo), {}
    msg = message(title, body, url, tag, urgency == "high", ha.get("origin") or "")
    pic = _picture(printer) if printer and todo else ""
    if pic:
        msg["data"]["image"] = pic
    for wait in (0, *retry):
        if not todo:
            break
        time.sleep(wait)
        for p in list(todo):
            try:
                _call(_config(), "POST", "/api/services/notify/" + p, msg, 20)
            except Off:
                return {"sent": 0, "failed": 0}
            except ValueError as e:
                err[p] = "Home Assistant doesn't know this phone any more" if str(e).endswith(" 400") else str(e)[:160]
            else:
                todo.remove(p)
                err.pop(p, None)
        with push.ha_edit() as now:
            for p in now.get("phones") or []:
                if p in err:
                    now.setdefault("log", {}).setdefault(p, {})["error"] = err[p]
                elif not only or p == only:
                    now.setdefault("log", {})[p] = {"last_ok": datetime.now().isoformat(timespec="seconds"), "error": ""}
            still = now.get("phones") or []
        todo = [p for p in todo if p in still]      # switched off in the meantime
    if todo:
        log.warning("Push through Home Assistant: %d of %d not delivered (%s)", len(todo), total, err.get(todo[0], ""))
    return {"sent": total - len(todo), "failed": len(todo)}


def send_later(*args, printer: str = "") -> None:
    threading.Thread(target=send, args=args, kwargs={"retry": RETRY, "printer": printer}, daemon=True, name="ha-push").start()
