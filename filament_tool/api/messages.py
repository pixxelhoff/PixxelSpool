"""Notices and push messages."""
from __future__ import annotations

import re

from .. import bambu, logic, notices, push
from ..live import broadcast, printers
from ..web import Body, Router

router = Router()


def _push_state() -> dict:
    return {"key": push.public_key(), "devices": push.devices(), "kinds": push.kinds(), "ha_phones": len(push.ha_load().get("phones") or [])}


@router.get("/api/push")
def push_get():
    return _push_state()


@router.post("/api/push/subscribe")
def push_subscribe(payload: dict = Body()):
    try:
        res = push.subscribe(payload.get("subscription") or {}, payload.get("name") or "")
    except ValueError as e:
        raise logic.InventoryError(str(e))
    return {**_push_state(), "id": res["id"]}


@router.post("/api/push/unsubscribe")
def push_unsubscribe(payload: dict = Body()):
    push.unsubscribe(str(payload.get("id") or ""), str(payload.get("endpoint") or ""))
    return _push_state()


@router.post("/api/push/test")
def push_test(payload: dict = Body({})):
    res = push.send("✅ " + push._tr("Push works"), push._tr("This is how PixxelSpool messages look."), "/", "test", "normal",
                    str(payload.get("id") or ""))
    if not res["sent"]:
        raise logic.InventoryError("The message could not be delivered")
    return {**_push_state(), "result": res}


@router.get("/api/push/ha")
def push_ha_get():
    """Phones with the Home Assistant app; asks Home Assistant, so it can take a moment."""
    from .. import hapush
    return hapush.state()


@router.put("/api/push/ha")
def push_ha_put(payload: dict = Body()):
    from .. import hapush
    try:
        hapush.choose(str(payload.get("id") or ""), bool(payload.get("on")), str(payload.get("origin") or ""))
    except ValueError as e:
        raise logic.InventoryError(str(e))
    return hapush.state()


@router.post("/api/push/ha/test")
def push_ha_test(payload: dict = Body()):
    from .. import hapush
    res = hapush.send("✅ " + push._tr("Push works"), push._tr("This is how PixxelSpool messages look."), "/", "test", "normal",
                      str(payload.get("id") or "-"))
    if not res["sent"]:
        raise logic.InventoryError("The message could not be delivered")
    return hapush.state()


@router.put("/api/push/kinds")
def push_kinds(payload: dict = Body()):
    push.set_kinds(payload.get("kinds") or [])
    return _push_state()


@router.get("/api/notices")
def get_notices(limit: int = 60):
    return notices.listing(max(1, min(limit, 200)))


@router.post("/api/notices/read")
def read_notices(payload: dict = Body({})):
    notices.mark_read(payload.get("ids"))
    return notices.unread()


@router.get("/api/printer/messages")
def printer_messages():
    """The last messages of the printers, to switch single ones off."""
    return {"items": [{**m, "printer": bambu.name_of(m["printer"]) if m["printer"] else ""} for m in notices.messages()]}


@router.post("/api/printer/messages")
def printer_message_off(payload: dict = Body()):
    if not notices.set_muted(str(payload.get("ecode") or ""), bool(payload.get("off"))):
        raise logic.InventoryError("Message not found")
    broadcast({"type": "changed"})
    return printer_messages()


@router.post("/api/printer/messages/hide")
def printer_message_hide(payload: dict = Body()):
    """{"printer", "ecode", "on"}: not on the printer's card any more until the printer takes the message back."""
    pid, ecode = str(payload.get("printer") or ""), str(payload.get("ecode") or "")
    if pid not in printers or not re.fullmatch(r"[0-9A-F]{8}(?:[0-9A-F]{8})?", ecode):
        raise logic.InventoryError("Message not found")
    notices.set_hidden(pid, ecode, payload.get("on") is not False)
    broadcast({"type": "changed"})
    return {"ok": True}


@router.delete("/api/notices")
def clear_notices():
    notices.clear()
    return notices.unread()


@router.delete("/api/notices/{notice_id}")
def delete_notice(notice_id: int):
    notices.hide(notice_id)
    return notices.unread()
