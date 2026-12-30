"""Who may call which endpoint. Every endpoint of the app stands in one of the three lists below; a new one that is in none of them
fails here until somebody has decided who may use it. Then every single one is called by everyone there is, with a password set:
nobody signed in, a wireless reader, Home Assistant with its key, wrong and removed keys, a foreign web page, the signed-in owner."""
import re

from starlette.responses import JSONResponse
from starlette.routing import Route

from helper import Client, begin, done, ok
from filament_tool import auth, halink, settings, wireless_reader
from filament_tool.main import app

# without signing in: the page itself, signing in, and what checks a code or key of its own (below: "turned down inside")
NOBODY = """
/ GET
/api/auth GET
/api/auth/login POST
/api/auth/logout POST
/api/auth/off POST
/api/auth/passkey/login POST
/api/auth/passkey/options POST
/api/auth/passkeys GET POST
/api/auth/passkeys/options POST
/api/auth/passkeys/{pk_id} DELETE PATCH
/api/auth/password POST
/api/auth/recover POST
/api/auth/recovery-code POST
/api/ha/pair POST
/api/wreader/hello POST
/api/wreader/pair POST
/api/wreader/scan POST
/api/wreader/weight POST
/sw.js GET
"""

# also with the key of the paired Home Assistant integration (pixxelspool-hacs). A key that gets lost must never open more than this
HOME_ASSISTANT = """
/api/camera/snapshot GET
/api/camera/stream GET
/api/events GET
/api/ha/picture GET
/api/ha/state GET
/api/printer/ctl POST
/api/printer/home POST
/api/printer/light POST
/api/printer/move POST
/api/queue/next POST
"""

# only signed in
OWNER = """
/api/3mf/jobs POST
/api/3mf/jobs/{jid} DELETE GET
/api/3mf/kept/{tok}/thumb GET
/api/3mf/kept/{tok}/toolpath GET
/api/ams/adopt POST
/api/ams/assign GET POST
/api/ams/off POST
/api/ams/candidates GET
/api/ams/skip POST
/api/archive DELETE GET
/api/archive/checked/{token} POST
/api/archive/upload POST
/api/archive/{sha} DELETE PATCH
/api/archive/{sha}/file GET
/api/archive/{sha}/load POST
/api/archive/{sha}/plan GET
/api/archive/{sha}/print POST
/api/archive/{sha}/thumb GET
/api/archive/{sha}/toolpath GET
/api/audit GET
/api/audit/confirm POST
/api/audit/free POST
/api/audit/goto POST
/api/audit/guess POST
/api/audit/start POST
/api/audit/stop POST
/api/backup/download GET POST
/api/backup/restore POST
/api/backups GET
/api/backups/restore POST
/api/bambu/config DELETE GET PUT
/api/bambu/printers/{pid}/on POST
/api/bambu/raw GET
/api/batch GET
/api/batch/cancel POST
/api/batch/discard POST
/api/batch/finish POST
/api/batch/remove POST
/api/batch/start POST
/api/brands GET
/api/brands/color POST
/api/brands/color/{product_id} DELETE
/api/brands/line POST
/api/brands/line/{line_id} DELETE
/api/cache GET
/api/cache/previews DELETE
/api/cache/timelapse DELETE
/api/camera GET
/api/catalog GET
/api/claims POST
/api/claims/{cid} DELETE
/api/climate GET
/api/containers/{cid}/checked POST
/api/credits POST
/api/credits/history POST
/api/deliveries GET PUT
/api/diag GET
/api/events/recent GET
/api/export/{what}.csv GET
/api/factory-reset POST
/api/fit POST
/api/ha/config DELETE GET PUT
/api/ha/links GET
/api/ha/links/code POST
/api/ha/links/{lid} DELETE
/api/ha/meters GET
/api/ha/region GET
/api/ha/sensors GET
/api/ha/switches GET
/api/ha/sync POST
/api/ha/tariffs GET
/api/habuttons GET
/api/habuttons/learn POST
/api/habuttons/stop POST
/api/habuttons/{pid} DELETE
/api/insights GET
/api/invoice/apply POST
/api/invoice/read POST
/api/job/name POST
/api/layout GET POST
/api/linktag/cancel POST
/api/logs GET
/api/logs/download GET
/api/map POST
/api/milestones GET
/api/minstock POST
/api/news GET
/api/news/seen POST
/api/notices DELETE GET
/api/notices/read POST
/api/notices/{notice_id} DELETE
/api/offsite DELETE GET PUT
/api/offsite/run POST
/api/offsite/trust POST
/api/orders GET POST
/api/orders/color/{pid} GET
/api/orders/export/{year}.zip GET
/api/orders/shop POST
/api/orders/shop/read POST
/api/orders/shop/spools GET
/api/orders/{oid} DELETE PATCH
/api/orders/{oid}/again POST
/api/orders/{oid}/arrived POST
/api/orders/{oid}/goods GET
/api/orders/{oid}/invoice DELETE GET POST
/api/orders/{oid}/lines GET
/api/orders/{oid}/parcel POST
/api/orders/{oid}/unpack POST
/api/overview GET
/api/parcels POST
/api/parts GET POST
/api/parts/{pid} DELETE
/api/phone GET
/api/prices GET PUT
/api/prices/last/{product_id} GET
/api/print-tags GET POST
/api/print-tags/{tag} DELETE PATCH
/api/printer GET
/api/printer/kvalues GET
/api/printer/messages GET POST
/api/printer/messages/hide POST
/api/printer/objects GET
/api/printer/objects/pick GET
/api/printer/plug POST
/api/printer/reread POST
/api/printer/skip POST
/api/printer/{pid}/firmware DELETE GET POST
/api/printer/{pid}/image DELETE GET PUT
/api/printer/{pid}/job_done/hide POST
/api/printer/{pid}/layer_note DELETE PUT
/api/prints GET
/api/prints/list GET
/api/prints/mark/{key} PUT
/api/prints/trash GET
/api/prints/{print_id} DELETE PATCH
/api/prints/{print_id}/restore POST
/api/prints/{print_id}/skipped GET
/api/prints/{print_id}/skipped/pick GET
/api/prints/{print_id}/thumb GET
/api/prints/{print_id}/usage PUT
/api/products GET
/api/products/{product_id}/stickers GET POST
/api/products/{product_id}/stickers/{uid} DELETE
/api/projects GET
/api/propose/{product_id} GET
/api/push GET
/api/push/ha GET PUT
/api/push/ha/test POST
/api/push/kinds PUT
/api/push/subscribe POST
/api/push/test POST
/api/push/unsubscribe POST
/api/queue GET POST
/api/queue/again POST
/api/queue/for/{spool_id} GET
/api/queue/load POST
/api/queue/order PUT
/api/queue/{qid} DELETE PATCH
/api/queue/{qid}/drying GET
/api/reader/ports GET
/api/reader/test POST
/api/remote GET POST
/api/reorg GET
/api/rescue GET
/api/reset POST
/api/search GET
/api/settings GET PUT
/api/setup/done POST
/api/shoplist POST
/api/shoplist/order POST
/api/simulate POST
/api/slot_letters POST
/api/slots/keep POST
/api/slots/lock POST
/api/spending GET
/api/spoolman/commit POST
/api/spoolman/fetch POST
/api/spoolman/file POST
/api/spools POST
/api/spools/bulk POST
/api/spools/bulk/undo POST
/api/spools/manual POST
/api/spools/moves POST
/api/spools/{spool_id} DELETE GET PATCH
/api/spools/{spool_id}/ams DELETE GET POST
/api/spools/{spool_id}/ams-value POST
/api/spools/{spool_id}/container POST
/api/spools/{spool_id}/dried POST
/api/spools/{spool_id}/dryer POST
/api/spools/{spool_id}/empty POST
/api/spools/{spool_id}/linktag POST
/api/spools/{spool_id}/live POST
/api/spools/{spool_id}/move POST
/api/spools/{spool_id}/notmine POST
/api/spools/{spool_id}/order GET POST
/api/spools/{spool_id}/price POST
/api/spools/{spool_id}/refill-on-spool POST
/api/reserve/order POST
/api/spools/{spool_id}/reserve POST
/api/spools/{spool_id}/return POST
/api/spools/{spool_id}/return/undo POST
/api/spools/{spool_id}/stickers GET POST
/api/spools/{spool_id}/stickers/{uid} DELETE
/api/spools/{spool_id}/swapwith POST
/api/spools/{spool_id}/take POST
/api/spools/{spool_id}/unassign POST
/api/spools/{spool_id}/weigh POST
/api/stats GET
/api/suppliers GET POST
/api/suppliers/{sid} DELETE
/api/system GET POST
/api/tidy GET
/api/tidy/back POST
/api/tidy/way GET
/api/timelapse GET
/api/timelapse/{vid} DELETE GET POST
/api/timelapse/{vid}/picture GET
/api/timelapse/{vid}/stop POST
/api/timelapse/{vid}/video GET
/api/trash/spools GET
/api/trash/spools/{trash_id}/restore POST
/api/update GET POST
/api/usage POST
/api/usedup GET
/api/vprinter GET PUT
/api/vprinter/ca.pem GET
/api/vprinter/original GET PUT
/api/wreader GET
/api/wreader/code POST
/api/wreader/find POST
/api/wreader/find/pair POST
/api/wreader/new POST
/api/wreader/new/close POST
/api/wreader/ng POST
/api/wreader/{rid} DELETE PATCH
/api/wreader/{rid}/check/{what} POST
/api/wreader/{rid}/live GET
/api/wreader/{rid}/scale POST
/api/wreader/{rid}/test POST
/api/wreader/{rid}/update POST
/api/wreader/{rid}/weight/{what} POST
/api/yields GET
/labels GET
/labels/qr GET
"""


def table(text):
    return {(m, line.split()[0]) for line in text.split("\n") if line for m in line.split()[1:]}


begin()
nobody, ha, owner = table(NOBODY), table(HOME_ASSISTANT), table(OWNER)
known = nobody | ha | owner
routes = [r for r in app.routes if isinstance(r, Route)]
there = {(m, r.path) for r in routes for m in r.methods if m != "HEAD"}
ok("every endpoint is in a list: decide who may use the new one and add it", not there - known, sorted(there - known))
ok("no list names one that is gone", not known - there, sorted(known - there))
ok("each in one list only", len(nobody) + len(ha) + len(owner) == len(known))
ok("nothing else answers", {r.path for r in app.routes if not isinstance(r, Route)} == {"/static"}, [r.path for r in app.routes if not isinstance(r, Route)])

# ------------------------------------------------------------ turned down inside: open for everyone, but with a code or key of their own
settings.save({"setup_done": True})
c = Client(app, "192.168.1.77")
code = wireless_reader.new_code()["code"]
reader = {"authorization": "Bearer " + wireless_reader.pair(code, "Reader")["token"]}
ok("a reader's code works once", c.post("/api/wreader/pair", json={"code": code}).status_code >= 400)
gone = {"authorization": "Bearer " + wireless_reader.pair(wireless_reader.new_code()["code"], "Gone")["token"]}
wireless_reader.remove(next(r["id"] for r in wireless_reader.entries() if r["name"] == "Gone"))
code = halink.new_code()["code"]
key = {"authorization": "Bearer " + halink.pair(code, "Home")["key"]}
ok("Home Assistant's code works once", c.post("/api/ha/pair", json={"code": code}).status_code >= 400)
old_key = {"authorization": "Bearer " + halink.pair(halink.new_code()["code"], "Old")["key"]}
halink.remove(next(x["id"] for x in halink.listing()["links"] if x["name"] == "Old"))
auth.set_password("test-pw-1")
cookie = lambda: {"cookie": f"{auth.COOKIE_HTTP}={auth.token()}"}
for path in ("hello", "scan", "weight"):
    for who, h in (("nobody", {}), ("a removed reader", gone), ("Home Assistant", key), ("the page", cookie())):
        r = c.post("/api/wreader/" + path, json={"uid": "04AA0000000001", "g": 1}, headers=h)
        ok(f"wreader/{path}: not for {who}", r.status_code == 401, (r.status_code, r.text[:80]))
    ok(f"wreader/{path}: for a reader", c.post("/api/wreader/" + path, json={"uid": "04AA0000000001", "g": 1}, headers=reader).status_code != 401)
for m, path in (("POST", "password"), ("POST", "off"), ("POST", "recovery-code"), ("POST", "passkeys/options"), ("POST", "passkeys"), ("GET", "passkeys"),
                ("PATCH", "passkeys/1"), ("DELETE", "passkeys/1")):
    for who, h in (("nobody", {}), ("a reader", reader), ("Home Assistant", key)):
        r = c.request(m, "/api/auth/" + path, json={"password": "another-pw-2", "current": "wrong", "name": "x"}, headers=h)
        ok(f"{m} auth/{path}: not for {who}", r.status_code >= 400, (r.status_code, r.text[:80]))
ok("the password is still the same", auth.enabled() and auth.check_password("test-pw-1", "test"))

# ------------------------------------------------------------ who gets as far as the endpoint. None of them does anything from here on
for route in routes:
    async def reached(scope, receive, send):
        await JSONResponse({"reached": True})(scope, receive, send)
    route.app = reached


def reach(headers):
    return {(m, p) for m, p in known if '"reached"' in c.request(m, re.sub(r"{[^}]*}", "1", p), headers=headers, **({} if m == "GET" else {"json": {}})).text}


def same(name, headers, expected):
    got = reach(headers)
    ok(f"{name}: too much", not got - expected, sorted(got - expected))
    ok(f"{name}: too little", not expected - got, sorted(expected - got))


out = cookie()
auth.end_session(out["cookie"].partition("=")[2])
same("nobody", {}, nobody)
same("a reader", reader, nobody)
same("a removed reader", gone, nobody)
same("Home Assistant", key, nobody | ha)
same("Home Assistant, removed", old_key, nobody - {("GET", "/api/auth")})       # there it hears that it has to pair again
same("signed out", out, nobody)
same("Home Assistant's sidebar, only said so", {"x-ingress-path": "/api/hassio_ingress/x", "x-remote-user-id": "1"}, nobody)
same("signed in", cookie(), known)
foreign = {"user-agent": "Mozilla/5.0", "origin": "http://evil.example", "sec-fetch-site": "cross-site"}
for name, h in (("signed in", cookie()), ("Home Assistant", key)):
    got = {x for x in reach({**h, **foreign}) if x[0] != "GET"}
    ok(f"a foreign page changes nothing, {name}", not got, sorted(got))

# without a password everyone at home gets in, but no foreign name for this address (DNS rebinding)
auth.disable()
same("no password", {}, known)
same("no password, a foreign name", {"host": "evil.example"}, set())
done()
