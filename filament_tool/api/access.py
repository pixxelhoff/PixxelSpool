"""Who may call the API: sign-in, Home Assistant's sidebar and keys, local names only, size limits of request bodies."""
from __future__ import annotations

import ipaddress
import logging
import os
import re
import time

from starlette.requests import Request
from starlette.responses import JSONResponse, PlainTextResponse, RedirectResponse

from .. import auth, halink, host, logic


async def no_stale_cache(request: Request, call_next):
    """Make the iPhone home-screen app always load the new UI after an update."""
    resp = await call_next(request)
    if request.url.path == "/" or request.url.path.startswith("/static/"):
        resp.headers["Cache-Control"] = "no-cache"
    return resp


_OPEN_PATHS = ("/static/", "/api/auth")


def ingress_prefix(request: Request) -> str:
    """Path prefix when opened through Home Assistant's sidebar (ingress), e.g. /api/hassio_ingress/<token>; else "".
    The Supervisor strips it before the request arrives, so routes stay the same; only redirects and links need it."""
    p = request.headers.get("x-ingress-path", "")
    return p.rstrip("/") if p.startswith("/api/hassio_ingress/") and "\n" not in p and "\r" not in p else ""


SUPERVISOR_PEER = "172.30.32.2"   # Home Assistant's Supervisor: the only sender of ingress (sidebar) requests


def from_ha_sidebar(request: Request) -> bool:
    """True only for requests through Home Assistant's sidebar while PixxelSpool runs as a Home Assistant app.
    Needs all three, so a header alone from the network never counts."""
    return host.HAAPP and (request.client.host if request.client else "") == SUPERVISOR_PEER \
        and bool(ingress_prefix(request))


def ha_user(request: Request) -> str:
    """Id of the Home Assistant user behind a sidebar request (set by the Supervisor), else ""."""
    uid = request.headers.get("x-remote-user-id", "") if from_ha_sidebar(request) else ""
    return uid if re.fullmatch(r"[A-Za-z0-9_-]{1,64}", uid) else ""


def _ha_key_path(request: Request) -> bool:
    return _HA_KEY_PATHS.get(request.url.path) == request.method or (request.method == "HEAD" and request.url.path in _HA_KEY_PATHS)


def ha_key_ok(request: Request) -> bool:
    """A paired integration's key, on a path the integration uses."""
    return _ha_key_path(request) and bool(halink.authenticate(request.headers.get("authorization", "")))


def sidebar_signed_in(request: Request) -> bool:
    """#194: Home Assistant signed the user in, but any Home Assistant user may open the sidebar (also one who is no
    administrator). With an app password, a Home Assistant user therefore signs in once with it; PixxelSpool then
    remembers that user. Without a password the sidebar is open, like the home network."""
    return from_ha_sidebar(request) and (not auth.enabled() or auth.ha_user_trusted(ha_user(request)))


# calls of wireless readers: they bring their own token (or the pairing code) instead of the login cookie
_READER_PATHS = ("/api/wreader/pair", "/api/wreader/hello", "/api/wreader/scan", "/api/wreader/weight")


def _reader_call(request: Request) -> bool:
    """Only as readers call them (POST): PATCH and DELETE on the same addresses are those of /api/wreader/{rid}."""
    return request.method == "POST" and request.url.path in _READER_PATHS


HA_PAIR = "/api/ha/pair"     # Home Assistant sends the pairing code here, before it has its key (halink.py)
# what the paired integration may reach with its key (pixxelspool-hacs api.py), nothing more: a leaked key must not be a
# full login (backups with the printers' access codes, settings, factory reset, new pairing codes)
_HA_KEY_PATHS = {"/api/ha/state": "GET", "/api/events": "GET", "/api/auth": "GET", "/api/printer/ctl": "POST",
                 "/api/printer/move": "POST", "/api/printer/home": "POST", "/api/printer/light": "POST", "/api/queue/next": "POST"}
api_log = logging.getLogger("api")


async def log_calls(request: Request, call_next):
    """Detailed log only: every API call that changes something, and failed ones (path and status, never the body)."""
    if not api_log.isEnabledFor(logging.DEBUG) or not request.url.path.startswith("/api/"):
        return await call_next(request)
    t0 = time.monotonic()
    resp = await call_next(request)
    if request.method != "GET" or resp.status_code >= 400:
        api_log.debug("%s %s -> %d (%d ms)", request.method, request.url.path, resp.status_code, (time.monotonic() - t0) * 1000)
    return resp


# Names under which PixxelSpool is reached at home: IP addresses, names without a dot ("pixxelspool") and names of
# the local network. Public domains are not, because they can be pointed at the Pi by a foreign web page (DNS
# rebinding, see below). Own names (reverse proxy, DynDNS) can be added: PIXXELSPOOL_HOSTS="spool.example.com,nas.de"
_LOCAL_SUFFIXES = (".local", ".lan", ".home", ".home.arpa", ".internal", ".intranet", ".localdomain", ".localhost",
                   ".fritz.box", ".speedport.ip", ".ts.net", ".test")


def _local_host(host: str) -> bool:
    h = host.strip().lower()
    if h.startswith("["):                       # [IPv6]:port
        h = h[1:h.find("]")] if "]" in h else h[1:]
    elif h.count(":") == 1:                     # name:port (a bare IPv6 address has several colons)
        h = h.rsplit(":", 1)[0]
    h = h.rstrip(".")
    if not h or "." not in h and ":" not in h:
        return True
    try:
        ipaddress.ip_address(h)
        return True
    except ValueError:
        pass
    if h.endswith(_LOCAL_SUFFIXES):
        return True
    own = [x.strip().lower().lstrip(".") for x in os.environ.get("PIXXELSPOOL_HOSTS", "").split(",") if x.strip()]
    return any(h == x or h.endswith("." + x) for x in own)


async def local_names_only(request: Request, call_next):
    """DNS rebinding: a foreign web page can point its own domain name at the Pi's address and then talk to
    PixxelSpool as if it were its own site, the browser lets it read the answers. Without an app password that would
    be everything (data, backups with the printer's access code, factory reset). So without a password only names of
    the home network are accepted. With a password the foreign name has no login cookie and gets nowhere anyway."""
    if not auth.enabled() and not _local_host(request.headers.get("host", "")) and not from_ha_sidebar(request):
        text = ("PixxelSpool: this address is not accepted without an app password. Open PixxelSpool by its IP "
                "address or its local name, or set an app password (Options › System), or add the name to "
                "PIXXELSPOOL_HOSTS.")
        if request.url.path.startswith("/api/"):
            return JSONResponse({"error": text}, status_code=403)
        return PlainTextResponse(text, status_code=403)
    return await call_next(request)


DIRECT = host.direct_access()


async def ha_direct_access(request: Request, call_next):
    """Home Assistant app with "Direct access" switched off in its options: only Home Assistant's sidebar gets in.
    The port in the home network answers with a note; the page's files stay open (Docker's health check fetches one).
    #196: wireless readers stay allowed: they sign in with their own token (or the pairing code) and only reach this port."""
    if not DIRECT and not request.url.path.startswith("/static/") and not _reader_call(request) \
            and request.url.path != HA_PAIR and not ha_key_ok(request) \
            and (request.client.host if request.client else "") != SUPERVISOR_PEER:
        text = ("PixxelSpool: direct access is switched off. Open PixxelSpool from the Home Assistant sidebar, or "
                "switch on “Direct access” in Home Assistant under Settings › Apps › PixxelSpool › Configuration.")
        if request.url.path.startswith("/api/"):
            return JSONResponse({"error": text}, status_code=403)
        return PlainTextResponse(text, status_code=403)
    return await call_next(request)


async def same_origin_only(request: Request, call_next):
    """Changes only from PixxelSpool's own pages: a foreign web page open in the same browser must not be able to
    send requests that empty spools, start a bulk inventory and so on (CSRF). Browsers mark such requests with
    Sec-Fetch-Site; apps, scripts and Home Assistant send none. The Host header is not compared on purpose: reverse
    proxies often rewrite it.
    SIC-1/COD-7/OPT-15: "same-site" is blocked as well (another app on the same host, e.g. on another port). Browsers
    without Sec-Fetch-Site (Safari before 16.4) may post only what a foreign page cannot send without asking first:
    PixxelSpool's own page always sends JSON or a file type, a form or a plain-text post from elsewhere is blocked.
    Apps, scripts, wireless readers and Home Assistant send no browser headers and are not affected."""
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        h = request.headers
        sfs = h.get("sec-fetch-site", "")
        blocked = sfs in ("cross-site", "same-site") or h.get("origin") == "null"
        if not blocked and request.method == "POST" and sfs not in ("same-origin", "none") \
                and (h.get("origin") or h.get("referer") or "Mozilla/" in h.get("user-agent", "")):
            ctype = h.get("content-type", "").split(";")[0].strip().lower()
            blocked = not ctype or ctype in _SIMPLE_TYPES
        if blocked:
            return JSONResponse({"error": "Request from another website blocked"}, status_code=403)
    resp = await call_next(request)
    # no framing ban on purpose: people show PixxelSpool in a Home Assistant dashboard
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "same-origin")
    return resp


# Size of a request body: files only where files are uploaded, everything else is small JSON. Checked by the
# Content-Length and while reading (a body sent in chunks has none), so nobody can fill the Pi's memory.
_BODY_MAX = 8 * 1024 * 1024
_UPLOADS = ((re.compile(r"^/api/(3mf(/jobs)?|archive/upload)$"), 150 * 1024 * 1024), (re.compile(r"^/api/backup/restore$"), 2048 * 1024 * 1024),
            (re.compile(r"^/api/printer/[^/]+/image$"), 2 * 1024 * 1024),
            (re.compile(r"^/api/(orders/shop/read|invoice/read|orders/[^/]+/invoice)$"), 20 * 1024 * 1024))        # invoice.MAX_BYTES
# without a login only a few KB are ever needed (password, passkey, pairing code, a scanned tag): many big requests at
# the sign-in would fill the memory, the password lock comes after reading them
_BODY_OPEN = 64 * 1024
# content types a foreign web page can send without asking the browser first (CORS "simple" requests)
_SIMPLE_TYPES = ("text/plain", "multipart/form-data", "application/x-www-form-urlencoded")


class BodyGuard:
    """Pure ASGI wrapper (it has to see the body before the app reads it into memory). Also: file uploads must say
    what they are (PixxelSpool's own page always does), so an old browser without Sec-Fetch-Site cannot be made to
    post a backup from a foreign page either."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] in ("GET", "HEAD", "OPTIONS"):
            return await self.app(scope, receive, send)
        path = scope.get("path", "")
        limit, upload = next(((n, True) for pat, n in _UPLOADS if pat.match(path)), (_BODY_MAX, False))
        if path.startswith("/api/auth") or path in _READER_PATHS or path == HA_PAIR:
            limit, upload = _BODY_OPEN, False
        headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])}
        ctype = headers.get("content-type", "").split(";")[0].strip().lower()
        error = None
        if upload and scope["method"] != "DELETE" and (not ctype or ctype in _SIMPLE_TYPES):
            error = (415, str(logic.InventoryError("Unsupported file upload")))      # (InventoryError: for i18n.py)
        try:
            if int(headers.get("content-length") or 0) > limit:
                error = (413, str(logic.InventoryError("File too large")))
        except ValueError:
            error = (400, "Invalid request")
        if error:
            resp = JSONResponse({"error": error[1]}, status_code=error[0])
            return await resp(scope, receive, send)
        seen = 0

        async def counted():
            nonlocal seen
            msg = await receive()
            if msg["type"] == "http.request":
                seen += len(msg.get("body", b""))
                if seen > limit:              # stop reading: the request ends as if the client had gone away
                    return {"type": "http.disconnect"}
            return msg
        return await self.app(scope, counted, send)


async def require_login(request: Request, call_next):
    """With an app password (Options › System) everything except the page itself, its files and the login needs a
    valid login cookie. Without a password nothing changes."""
    path = request.url.path
    if _ha_key_path(request) and re.match(r"\s*Bearer\s+psk_", request.headers.get("authorization", "")) \
            and not halink.authenticate(request.headers.get("authorization", "")):
        # a key no link has (any more): also without an app password, so the integration notices and asks to pair again
        return JSONResponse({"error": "Pair Home Assistant again: Options › Devices and connections › Home Assistant", "pair": True}, status_code=401)
    request.state.ha_key = ha_key_ok(request)
    if path in ("/", "/sw.js", "/favicon.ico") or _reader_call(request) or path == HA_PAIR or path.startswith(_OPEN_PATHS) \
            or sidebar_signed_in(request) or request.state.ha_key:
        return await call_next(request)
    tok = request.cookies.get(auth.COOKIE, "")
    if auth.valid(tok):     # SIC-2: only cookies with a session; those from before sessions sign in once more
        return await call_next(request)
    if path.startswith("/api/"):
        return JSONResponse({"error": "login", "login": True}, status_code=401)
    return RedirectResponse(ingress_prefix(request) + "/")


def install(app) -> None:
    """Every request passes these, from the last one to the first."""
    for check in (no_stale_cache, log_calls, local_names_only, ha_direct_access, same_origin_only, require_login):
        app.check(check)
    app.add_middleware(BodyGuard)
