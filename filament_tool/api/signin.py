"""Password, recovery code and passkeys."""
from __future__ import annotations

import ipaddress
import logging
import time

from starlette.requests import Request
from starlette.responses import JSONResponse

from .. import auth, db, host, logic, notices, remote, settings
from ..live import broadcast
from ..web import Body, Router
from . import access

router = Router()


def client_key(request: Request) -> str:
    """SIC-4: who is guessing, for the brute-force lock (auth._throttle): the Home Assistant user in the sidebar, else
    the device's address. Behind a reverse proxy on the same machine the last X-Forwarded-For entry (set by the proxy)."""
    if access.from_ha_sidebar(request):
        return "ha:" + access.ha_user(request)
    peer = request.client.host if request.client else ""
    fwd = (request.headers.get("x-forwarded-for") or "").split(",")[-1].strip()
    who = fwd[:64] if fwd and peer in ("127.0.0.1", "::1") else peer
    try:                                # IPv6: a line has a whole /64 network, each address would get its own tries
        ip = ipaddress.ip_address(who.split("%")[0].strip("[]"))
        if ip.version == 6:
            return str(ip.ipv4_mapped or ipaddress.ip_network(f"{ip}/64", strict=False))
    except ValueError:
        pass
    return who


def _login_cookie(request: Request, resp, remember: bool = True):
    days = auth.DAYS if remember else 1
    resp.set_cookie(auth.COOKIE, auth.token(days), max_age=days * 86400 if remember else None, httponly=True,
                    samesite="lax", secure=(request.headers.get("x-forwarded-proto") or request.url.scheme) == "https")
    return resp


@router.get("/api/auth")
def auth_state(request: Request):
    on, sidebar = auth.enabled(), access.from_ha_sidebar(request)
    return {"enabled": on, "needed": password_needed(), "ok": access.sidebar_signed_in(request) or auth.valid(request.cookies.get(auth.COOKIE, "")),
            "sidebar": sidebar,  # opened in Home Assistant's sidebar: no cookie, no passkeys; one sign-in per HA user
            "host": host.KIND,   # the sign-in screen shows only the reset way that fits this platform
            "passkeys": auth.passkeys_count() if on else 0, "passkey_lib": auth.passkeys_available()}


@router.post("/api/auth/login")
def auth_login(request: Request, payload: dict = Body()):
    if not auth.enabled():
        return {"ok": True}
    try:
        ok = auth.check_password(str(payload.get("password") or ""), client_key(request))
    except auth.Locked as e:
        raise logic.InventoryError(str(e))
    if not ok:
        raise logic.InventoryError("Wrong password")
    if access.ha_user(request):     # #194: no cookie for Home Assistant's address, PixxelSpool remembers the HA user
        auth.trust_ha_user(access.ha_user(request))
        return {"ok": True}
    return _login_cookie(request, JSONResponse({"ok": True}), bool(payload.get("remember", True)))


@router.post("/api/auth/logout")
def auth_logout(request: Request):
    auth.end_session(request.cookies.get(auth.COOKIE, ""))      # SIC-2: the cookie stops working on the server, too
    resp = JSONResponse({"ok": True})
    resp.delete_cookie(auth.COOKIE)
    return resp


def _auth_change_allowed(request: Request, payload: dict) -> None:
    """Changing the password needs a valid login and, when one is set, the current password (also in Home Assistant's
    sidebar). A forgotten password is reset with the app option "Reset password" (supervisor.on_start)."""
    try:
        signed_in = access.sidebar_signed_in(request) or auth.valid(request.cookies.get(auth.COOKIE, ""))
        if auth.enabled() and not (signed_in and auth.check_password(str(payload.get("current") or ""), client_key(request))):
            raise logic.InventoryError("Wrong password")
    except auth.Locked as e:
        raise logic.InventoryError(str(e))


def password_needed() -> bool:
    """Without an app password everyone in the network gets in. Not so in the Home Assistant app with direct access
    off: there only Home Assistant's sidebar opens it, behind Home Assistant's own sign-in (readers and the paired
    integration come in with their own keys)."""
    return not (host.KIND == "haapp" and not access.DIRECT)


def adv_pw_error() -> logic.InventoryError:
    return logic.InventoryError("Advanced control needs an app password: set one in Options › System first."
                                if host.KIND != "haapp" else
                                "Advanced control needs an app password, or direct access switched off in the app's configuration in Home Assistant.")


def adv_why() -> str:
    """Why advanced control (starting prints, axes, heating …) can't be used right now, "" if it can. Checked at each
    use, not only when it is switched on: settings from a backup, or a password reset, must not leave the printers
    open to anyone in the network."""
    if not settings.load().get("lan_control"):
        return str(logic.InventoryError("Turn on advanced control in the options first"))
    if password_needed() and not auth.enabled():
        return str(adv_pw_error())
    return ""


def adv_allowed() -> bool:
    return not adv_why()


def adv_check() -> None:
    why = adv_why()
    if why:
        raise logic.InventoryError(why)


NOPW_KEYS = ("nopassword", "nopassword-adv", "nopassword-2", "nopassword-adv-2")
NOPW_AGAIN_DAYS = 7


def password_hint() -> bool:
    """A note in the bell while no app password is set. Removed from the bell it comes back once a week later, then
    no more (until a password was set and removed again). With advanced control on it says that anyone in the network
    can control the printers. True if a note was added."""
    st = settings.load()
    if auth.enabled() or not password_needed() or not st.get("setup_done"):
        return False
    with db.session() as conn:
        if conn.execute(f"SELECT 1 FROM notices WHERE hidden = 0 AND key IN ({','.join('?' * len(NOPW_KEYS))})", NOPW_KEYS).fetchone():
            return False        # still in the bell
    h, now = st.get("nopw_hint") or {}, int(time.time())
    n = int(h.get("n") or 0)
    if n >= 2 or (n == 1 and now - int(h.get("at") or 0) < NOPW_AGAIN_DAYS * 86400):
        return False
    adv, sfx = st.get("lan_control"), "-2" if n else ""
    if adv:
        new = notices.add("system", "nopassword-adv" + sfx, str(logic.InventoryError("Advanced control is paused until you set an app password: otherwise anyone in your network could control your printers. Set one in Options › System.")),
                          level="warn", link="opt:authtool", push_too=False)
    else:
        new = notices.add("system", "nopassword" + sfx, str(logic.InventoryError("No app password set: anyone in your network can open PixxelSpool. Set one in Options › System if others use your network.")),
                          level="info", link="opt:authtool", push_too=False)
    settings.save({"nopw_hint": {"n": n + 1, "at": now}})     # also when the key was there already (shown before)
    return new


def password_hint_watch() -> None:
    """Looks now and then whether the note is due again (a week after it was removed from the bell)."""
    while True:
        time.sleep(6 * 3600)
        try:
            if password_hint():
                broadcast({"type": "notices", **notices.unread()})
        except Exception as e:  # never stop the loop
            logging.getLogger("auth").warning("Password note: %s", e)


def _password_hint_gone() -> None:
    with db.session() as conn:
        conn.execute(f"DELETE FROM notices WHERE key IN ({','.join('?' * len(NOPW_KEYS))})", NOPW_KEYS)
    settings.save({"nopw_hint": {"n": 0, "at": 0}})     # a password removed later: the note may come again
    broadcast({"type": "notices", **notices.unread()})


@router.post("/api/auth/password")
def auth_password(request: Request, payload: dict = Body()):
    """Turn the password on or change it. Returns the new recovery code (shown once)."""
    _auth_change_allowed(request, payload)
    try:
        code = auth.set_password(str(payload.get("password") or ""))
    except ValueError as e:
        raise logic.InventoryError(str(e))
    _password_hint_gone()
    if access.ha_user(request):     # no cookie for Home Assistant's address: remember the HA user instead
        auth.trust_ha_user(access.ha_user(request))
        return {"ok": True, "code": code}
    return _login_cookie(request, JSONResponse({"ok": True, "code": code}))


@router.post("/api/auth/recovery-code")
def auth_recovery_code(request: Request, payload: dict = Body()):
    _auth_change_allowed(request, payload)
    return {"code": auth.new_recovery_code()}


@router.post("/api/auth/off")
def auth_off(request: Request, payload: dict = Body()):
    if settings.load().get("lan_control") and password_needed():
        raise logic.InventoryError("Turn off advanced control first (Options › Advanced control): without a password anyone in your network could control your printers.")
    if _remote_serving():
        raise logic.InventoryError("Turn off remote access first (Options › System): without a password anyone with its address could open PixxelSpool.")
    _auth_change_allowed(request, payload)
    auth.disable()
    password_hint()
    return {"ok": True}


def _remote_serving() -> bool:
    """PixxelSpool's remote access (Tailscale HTTPS address) is on. Not known (Tailscale missing or not answering): off."""
    try:
        return bool(remote._ts()) and remote.serve_on()
    except Exception:       # noqa: BLE001 - Tailscale not answering
        return False


# ------------------------------------------------------------ passkeys (only while the password is on)
def _rp(request: Request) -> tuple:
    """The address the browser uses (e.g. pi.tail1234.ts.net behind Tailscale HTTPS): passkeys are bound to it."""
    hostport = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip().lower()
    name = hostport
    if name.startswith("["):
        name = name[1:].split("]", 1)[0]
    elif name.count(":") == 1:
        name = name.split(":", 1)[0]
    return name, hostport


def _passkeys_ready() -> None:
    if not auth.enabled():
        raise logic.InventoryError("Passkeys can only be used while the password is on")
    if not auth.passkeys_available():
        raise logic.InventoryError("Passkeys are not available: a package is missing. Please run the update again.")


def _need_login(request: Request) -> None:
    _passkeys_ready()
    if not auth.valid(request.cookies.get(auth.COOKIE, "")):
        raise logic.InventoryError("Please sign in first")


@router.post("/api/auth/passkey/options")
def auth_passkey_options(request: Request):
    """Sign-in with a passkey, step 1: a fresh challenge for the browser."""
    _passkeys_ready()
    return auth.passkey_login_options(_rp(request)[0])


@router.post("/api/auth/passkey/login")
def auth_passkey_login(request: Request, payload: dict = Body()):
    """Sign-in with a passkey, step 2: check the browser's answer, then the same login cookie as with the password."""
    _passkeys_ready()
    rp_id, hostport = _rp(request)
    try:
        auth.passkey_login(rp_id, hostport, str(payload.get("ticket") or ""), payload.get("credential") or {}, client_key(request))
    except ValueError as e:
        raise logic.InventoryError(str(e))
    return _login_cookie(request, JSONResponse({"ok": True}), bool(payload.get("remember", True)))


@router.get("/api/auth/passkeys")
def auth_passkeys(request: Request):
    _need_login(request)
    return {"passkeys": auth.passkeys_list(), "rp_id": _rp(request)[0]}


@router.post("/api/auth/passkeys/options")
def auth_passkeys_add_options(request: Request, payload: dict = Body()):
    """Add a passkey, step 1: needs the current password, like every other change of the sign-in."""
    _need_login(request)
    _auth_change_allowed(request, payload)
    return auth.passkey_register_options(_rp(request)[0])


@router.post("/api/auth/passkeys")
def auth_passkeys_add(request: Request, payload: dict = Body()):
    """Add a passkey, step 2: the ticket from step 1 shows that the password was entered."""
    _need_login(request)
    rp_id, hostport = _rp(request)
    try:
        return auth.passkey_register(rp_id, hostport, str(payload.get("ticket") or ""), payload.get("credential") or {},
                                     str(payload.get("name") or ""))
    except ValueError as e:
        raise logic.InventoryError(str(e))


@router.patch("/api/auth/passkeys/{pk_id}")
def auth_passkeys_rename(request: Request, pk_id: int, payload: dict = Body()):
    _need_login(request)
    try:
        auth.passkey_rename(pk_id, str(payload.get("name") or ""))
    except ValueError as e:
        raise logic.InventoryError(str(e))
    return {"ok": True}


@router.delete("/api/auth/passkeys/{pk_id}")
def auth_passkeys_remove(request: Request, pk_id: int):
    _need_login(request)
    auth.passkey_remove(pk_id)
    return {"ok": True}


@router.post("/api/auth/recover")
def auth_recover(request: Request, payload: dict = Body()):
    """Forgotten password: recovery code plus a new password."""
    try:
        code = auth.recover(str(payload.get("code") or ""), str(payload.get("password") or ""), client_key(request))
    except ValueError as e:
        raise logic.InventoryError(str(e))
    if access.ha_user(request):
        auth.trust_ha_user(access.ha_user(request))
        return {"ok": True, "code": code}
    return _login_cookie(request, JSONResponse({"ok": True, "code": code}))
