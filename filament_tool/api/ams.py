"""What lies in the AMS, what fits the running print, assigning spools to slots."""
from __future__ import annotations

import re
from typing import Optional

from .. import amsmatch, bambu, db, jobnames, live, logic, notices, queries, settings, stats, wireless_reader
from ..live import broadcast, printer_label, printers
from ..web import Body, Router
from . import control, machines, spools

router = Router()


def current_job(pid: str) -> Optional[dict]:
    """Print job from the printer: state, progress and grams per slot (from the print file)."""
    if not machines.direct(pid):
        return None
    st = printers[pid].state
    j = st.get("job") or {}
    weights = st.get("weights") or {}
    if not weights or st.get("weights_task") != j.get("task"):
        return None
    return {"weights": weights, "fils": st.get("weights_fils") or {}, "from": st.get("weights_from"), "status": j.get("state"), "progress": j.get("progress"), "task": j.get("task"),
            "name": jobnames.shown(j.get("name")), "file": j.get("name"), "remaining_min": j.get("remaining_min"), "layer": j.get("layer"), "layers": j.get("layers")}


def line_issues(li: dict, cand: list, model: str, slot: Optional[str] = None) -> list:
    """What speaks against a Bambu Lab line (entry of bambu_linien.json) on these nozzles and this printer model.
    The nozzle rules only apply when every candidate nozzle is affected (unknown which one prints). slot: the AMS
    rules too (None = where the spool goes is not known yet)."""
    every = lambda test: bool(cand) and all(test(n) for n in cand)
    issues = []
    if li.get("n02") in ("no", "norec") and every(lambda n: n.get("diameter") is not None and abs(n["diameter"] - 0.2) < 0.01):
        issues.append({"code": "n02", "level": li["n02"]})
    if li.get("steel") in ("hard", "norec") and every(lambda n: n.get("material") == "stainless"):
        issues.append({"code": "steel", "level": "no" if li["steel"] == "hard" else "norec"})
    if li.get("encl") and model in bambu.NO_ENCLOSURE:
        issues.append({"code": "encl", "level": "no"})
    if slot is not None and slot.startswith("AMS"):
        ams = li.get("ams")
        if ams in ("external", "external_all", "none"):
            issues.append({"code": "ams", "level": "no"})
        elif ams == "ht" and not slot.startswith("AMS HT"):
            issues.append({"code": "ht", "level": "no"})
        elif ams in ("nolite", "glow", "limited") and model in bambu.AMS_LITE:
            issues.append({"code": "lite", "level": "no"})
    return issues


def _fit_issues(pid: str, slots: list, by_name: dict) -> list:
    """Filament that does not suit the nozzle or the printer (data per Bambu Lab line, bambu_linien.json): 0.2 mm
    nozzle, stainless steel nozzle, no enclosure, AMS lite, AMS at all, only the AMS HT. One entry per slot with its
    problems; "no" = not suitable, "norec" = not recommended."""
    info = (queries.line_info().get("lines") or {})
    t = printers.get(pid)
    if not t:
        return []
    model = bambu.model_name(t._serial)
    noz = bambu.slot_nozzles(t.state)
    out = []
    for slot in slots:
        tr = by_name.get(slot) or {}
        sp = tr.get("spool") or {}
        if sp and sp.get("brand"):      # lines of other brands: no data
            continue
        line = sp.get("line") or (tr.get("match") or {}).get("line")
        li = info.get(line or "")
        if not li:
            continue
        issues = line_issues(li, noz.get(slot) or noz.get("*") or [], model, slot)
        if issues:
            color = ((sp.get("name_de") if settings.lang() == "de" else sp.get("name_en")) or sp.get("color_name")) if sp else (tr.get("match") or {}).get("color")
            out.append({"slot": slot, "line": line, "color": color or "",
                        "hex": sp.get("hex") or tr.get("color"), "issues": issues})
    return out


AMS_SLACK = 30      # grams


def _tray_remain(t: dict) -> Optional[float]:
    """The percent the AMS reports for this slot, None when it does not know. Near the end of a spool its reading jumps
    by a few points and also goes below zero: -2 and less is a reading ("as good as empty"), only -1 says "not known"."""
    r = t.get("remain")
    return None if not isinstance(r, (int, float)) or -2 < r < 0 else max(0, r)


def _counted(t: dict) -> bool:
    """PixxelSpool counts along for the spool in this slot: weighed, assigned by hand or in an AMS lite (can't measure)."""
    sp = t.get("spool") or {}
    return bool(sp) and sp["status"] != "empty" and bool(sp.get("weighed") or _tray_remain(t) is None and (sp["ams_bound"] or t.get("measures") is False))


def tray_left(t: dict) -> Optional[int]:
    """Grams of filament left in this AMS slot (a tray of _ams_view), None when nobody knows."""
    sp = t.get("spool") or {}
    remain = _tray_remain(t)
    try:
        full = float(t.get("tray_weight") or 0) or 1000.0
    except (TypeError, ValueError):
        full = 1000.0
    if _counted(t):
        remain = sp["remain_pct"] if sp["remain_pct"] is not None else 100
        full = float(sp["weight_g"] or sp["net_g"] or 1000) * (t.get("yield") or 1)     # in grams of the print files, like the need
    elif not remain and sp and sp["status"] != "empty" and sp["remain_pct"] is not None:
        remain = sp["remain_pct"]       # just put in, or the AMS does not know it right now: what it said last (homeassistant.settled)
    return round(full * remain / 100) if remain is not None else None


def tray_slack(t: dict) -> int:
    """The AMS tells whole percents only (10 g on a 1 kg spool) and its reading jumps by up to 3 points: up to this many
    grams missing by it are "tight", not "not enough" (an almost empty spool often still had enough on it)."""
    return 0 if _counted(t) or tray_left(t) is None else AMS_SLACK


def tray_low(t: dict) -> bool:
    """Almost empty by the reading of the AMS, which is too rough there to name grams."""
    g = tray_left(t)
    return g is not None and not _counted(t) and g <= AMS_SLACK


def same_filament(a: dict, b: dict) -> bool:
    """The AMS switches to another slot with the same filament when one runs out (AMS filament backup)."""
    pa, pb = (a.get("spool") or {}).get("product_id"), (b.get("spool") or {}).get("product_id")
    if pa and pb:
        return pa == pb
    return bool(a.get("material_id")) and a.get("material_id") == b.get("material_id") and a.get("color") == b.get("color")


def job_view(pid: str) -> Optional[dict]:
    """Check this printer's job against the filament left in its AMS and suggest a replacement spool when short."""
    job = current_job(pid)
    if not job or not job.get("weights"):
        return None
    active = job.get("status") in machines.ACTIVE_JOB
    prog = (job.get("progress") or 0) if active else 0
    trays = view(pid)
    by_name = {t["name"]: t for t in trays}
    tight = 1 + settings.load().get("tight_pct", 15) / 100
    left = lambda grams: round(grams * (1 - min(max(prog, 0), 100) / 100), 1)

    # counted along: taken off only when the print is over, but what it already used is gone
    whole = [{"slot": slot, "spool_id": ((by_name.get(slot) or {}).get("spool") or {}).get("id"), "grams": g} for slot, g in job["weights"].items()]
    taken = live.watch.taken(pid, job.get("task") or job.get("file"), whole, prog) if live.watch and prog else {}

    def have_of(t: dict) -> Optional[float]:
        g = tray_left(t)
        return g if g is None or not _counted(t) else round(max(0.0, g - taken.get(t["spool"]["id"], 0)))

    def used_of(slot: str) -> float:
        grams = job["weights"].get(slot, 0)
        return round(grams - left(grams), 1)

    def state_of(have, need, t) -> str:
        slack = tray_slack(t)
        return "unknown" if have is None else "ok" if have >= need * tight + 5 else "tight" if have + slack >= need else "short"

    rows = []
    with db.session() as conn:
        for slot, grams in job["weights"].items():
            t = by_name.get(slot) or {}
            need = left(grams)
            have = own = have_of(t)
            state = state_of(have, need, t)
            backup = []
            if state in ("tight", "short") and t.get("ams"):
                # filament backup: same filament in another AMS slot takes over, minus what the job needs from it itself
                for o in trays:
                    if o is t or not o.get("ams") or not same_filament(t, o):
                        continue
                    oh = have_of(o)
                    if oh is None:
                        continue
                    spare_g = oh - left(job["weights"].get(o["name"], 0))
                    if spare_g > 0:
                        backup.append(o["name"]); have += spare_g
                if backup:
                    state = state_of(have, need, t)
            if job.get("status") == "finish":
                state = "ok"        # it is done: there was enough, however little is left now
            sp = t.get("spool")
            spare = None
            if sp and state in ("tight", "short"):
                r = conn.execute(logic.SPOOL_SELECT + " WHERE s.product_id = ? AND s.id != ? AND s.status = 'stored' "
                                 "ORDER BY s.in_cabinet DESC, s.id LIMIT 1", (sp["product_id"], sp["id"])).fetchone()
                spare = dict(r) if r else None
            rows.append({"slot": slot, "need_g": need, "have_g": own, "state": state, "used_g": used_of(slot), "low": tray_low(t),
                         "weighed": bool(sp and sp["status"] != "empty" and sp.get("weighed")),
                         "spool": sp, "label": t.get("label"), "spare": spare, "backup": backup,
                         "fils": (job.get("fils") or {}).get(slot) or []})
    return {"printer": pid, "printer_name": printer_label(pid), "status": job.get("status"), "progress": job.get("progress"),
            "active": active, "rows": rows, "task": job.get("task"), "fit": _fit_issues(pid, list(job["weights"]), by_name), "name": job.get("name"), "remaining_min": job.get("remaining_min"),
            "layer": job.get("layer"), "layers": job.get("layers"), "from": job.get("from"), "file": job.get("file"),
            "project": jobnames.get(job.get("file")).get("project", "")}


def _ams_match(conn, tray: dict) -> Optional[dict]:
    prods = amsmatch.ams_products(conn, tray)
    if not prods:
        return None
    p = conn.execute("SELECT p.id, p.color_name, p.name_en, p.name_de, p.bambu_no, l.name AS line FROM products p "
                     "JOIN lines l ON l.id = p.line_id WHERE p.id = ?", (prods[0],)).fetchone()
    seed = conn.execute("SELECT slot_id FROM spools WHERE product_id = ? AND tray_uid IS NULL AND status != 'empty' "
                        "AND ams_slot IS NULL ORDER BY in_cabinet DESC, (opened_at IS NOT NULL) DESC, is_refill, id LIMIT 1",
                        (p["id"],)).fetchone()
    de = settings.lang() == "de"
    return {"product_id": p["id"], "line": p["line"], "bambu_no": p["bambu_no"],
            "color": (p["name_de"] if de else p["name_en"]) or p["color_name"] or "",
            "color_name": p["color_name"], "name_en": p["name_en"], "name_de": p["name_de"],
            "seed_slot": seed["slot_id"] if seed else None, "has_seed": seed is not None}


def view(only: str = "") -> list:
    """AMS slots of all connected printers (or only one), each with the spool from the stock if known."""
    out = []
    scale_at = {(r["at"]["printer"], r["at"]["slot"]): r["id"] for r in wireless_reader.entries() if r.get("at")}
    with db.session() as conn:
        for pid, t in list(printers.items()):
            if (only and pid != only) or not machines.direct(pid):
                continue
            name = printer_label(pid)
            mine = []
            for tr in t.state.get("trays") or []:
                sp = None
                extra = {}
                if tr.get("tray_uuid"):
                    r = conn.execute(logic.SPOOL_SELECT + " WHERE s.tray_uid = ?", (tr["tray_uuid"],)).fetchone()
                    sp = dict(r) if r else None
                    if sp is None:   # unknown Bambu spool: which color it is and whether an unscanned spool waits for it
                        extra = {"match": _ams_match(conn, tr),     # DRU-9: "Not now" on any device, also over a restart
                                 "skipped": conn.execute("SELECT 1 FROM notices WHERE key = ?",
                                                         (f"newspool-skip:{tr['tray_uuid']}",)).fetchone() is not None}
                elif amsmatch.no_tag_tray(tr):   # no Bambu tag: a spool assigned by hand?
                    r = conn.execute(logic.SPOOL_SELECT + " WHERE s.ams_bound = 1 AND s.ams_slot = ? AND s.printer_id = ? "
                                     "AND s.status != 'empty'", (tr["name"], pid)).fetchone()
                    sp = dict(r) if r else None
                    extra = {"assignable": sp is None}
                if (pid, tr.get("name")) in scale_at:       # a PixxelScale is this external holder
                    extra["scale"] = scale_at[(pid, tr["name"])]
                if sp and _counted({**tr, "spool": sp}):
                    extra["yield"] = stats.yield_of(conn, sp["line_id"])
                mine.append({**tr, "spool": sp, "printer": pid, "printer_name": name, **extra})
            # #166: a loaded filament that does not suit the nozzle or the printer gets its reasons along (⚠ in the slot)
            try:
                fit = {f["slot"]: f["issues"] for f in _fit_issues(pid, [x["name"] for x in mine if x.get("name")], {x["name"]: x for x in mine if x.get("name")})}
            except Exception:  # noqa: BLE001 - a hint must never break the AMS view
                fit = {}
            out.extend({**x, "fit": fit.get(x.get("name"), [])} for x in mine)
    return out


@router.post("/api/ams/adopt")
def ams_adopt(payload: dict = Body()):
    trays = view()
    tray = next((t for t in trays if t.get("entity") == payload.get("entity")
                 and (not payload.get("printer") or t["printer"] == payload["printer"])), None)
    if tray is None:
        raise logic.InventoryError("AMS slot not found")
    pid = payload.get("product_id")
    with db.session() as conn:
        fo = payload.get("from_order")      # the answer to "did it come with your order?", missing when no order is open
        sp = amsmatch.adopt_ams(conn, tray, int(pid) if pid else None, fo if isinstance(fo, bool) else None, spools.order_arg(payload))
    broadcast({"type": "changed"})
    return sp


@router.post("/api/ams/skip")
def ams_skip(payload: dict = Body()):
    """DRU-9: "Not now" in the dialog "New spool detected": the server remembers it for this Bambu tag, so no device
    asks again (also after a restart). Adding the spool by hand or scanning it still works."""
    uuid = str(payload.get("tray_uuid") or "").strip()
    if not re.fullmatch(r"[0-9A-Fa-f]{8,64}", uuid):
        raise logic.InventoryError("AMS slot not found")
    notices.remember("newspool", f"newspool-skip:{uuid}", "New spool detected", [])
    broadcast({"type": "changed"})
    return {"ok": True}


@router.get("/api/ams/assign")
def ams_assign_list(entity: str, printer: str = ""):
    """Spools from storage to choose from for an AMS slot without a Bambu tag."""
    tray = next((t for t in view() if t.get("entity") == entity and (not printer or t["printer"] == printer)), None)
    if tray is None:
        raise logic.InventoryError("AMS slot not found")
    # refilled during a print: the AMS reads the chip only later, so a Bambu spool from the reserve is the likely one
    pid = tray.get("printer") or "p1"
    printing = machines.direct(pid) and ((printers[pid].state.get("job") or {}).get("state") or "") in machines.ACTIVE_JOB
    with db.session() as conn:
        return {"tray": tray, "printing": bool(printing), "spools": amsmatch.assign_candidates(conn, tray, refill=bool(printing))}


@router.post("/api/ams/assign")
def ams_assign(payload: dict = Body()):
    tray = next((t for t in view() if t.get("entity") == payload.get("entity")
                 and (not payload.get("printer") or t["printer"] == payload["printer"])), None)
    if tray is None:
        raise logic.InventoryError("AMS slot not found")
    with db.session() as conn:
        sp = amsmatch.assign_ams(conn, tray, int(payload.get("spool_id") or 0))
    broadcast({"type": "changed"})
    control.send_slot(tray)
    return sp


@router.post("/api/spools/{spool_id}/unassign")
def ams_unassign(spool_id: int):
    with db.session() as conn:
        sp = amsmatch.unassign_ams(conn, spool_id)
    broadcast({"type": "changed"})
    return {"spool": sp}


@router.get("/api/ams/candidates")
def ams_candidates(entity: str, printer: str = ""):
    """Colors to choose from when an AMS spool's color is not in the catalog."""
    tray = next((t for t in view() if t.get("entity") == entity and (not printer or t["printer"] == printer)), None)
    if tray is None:
        raise logic.InventoryError("AMS slot not found")
    with db.session() as conn:
        return {"tray": tray, "candidates": amsmatch.ams_candidates(conn, tray)}
