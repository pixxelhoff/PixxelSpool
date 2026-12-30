"""A price per kWh that changes during the day: what a print and a drying cost then, and what counts when Home Assistant has no price."""
from helper import Client, begin, done, ok
from filament_tool import amsdry, db, energy, main, settings, stats

ENT = "sensor.tibber"
begin(meters={"p1": "sensor.a"}, kwh_price=0.30, kwh_entity=ENT)
conn = db.connect()
near = lambda a, b, t=.002: a is not None and abs(a - b) <= t
T = [1_790_000_000.0]
val = [10.0]


def st(state, unit, ent="sensor.x"):
    return {"entity_id": ent, "state": state, "attributes": {"unit_of_measurement": unit}}


# units
for unit, state, want in (("EUR/kWh", "0.3192", .3192), ("€/kWh", "-0.05", -.05), ("ct/kWh", "31.9", .319), ("Cent/kWh", "20", .2), ("EUR/MWh", "85", .085), ("kr/kWh", "1.5", 1.5),
                          ("öre/kWh", "150", 1.5), ("€/Wh", "0.0003", .3), ("g/kWh", "188", None), ("gCO2eq/kWh", "188", None), ("kWh", "5", None), ("€", "5", None),
                          ("EUR/kWh", "unavailable", None), ("EUR/kWh", "nan", None), (None, "1", None)):
    ok(f"unit {unit} {state}", energy.per_kwh(st(state, unit)) == want, energy.per_kwh(st(state, unit)))
ok("picker", [x["entity"] for x in energy.tariffs([st("1", "EUR/kWh"), st("188", "g/kWh", "sensor.co2"), st("1", "€/kWh", "input_number.p"), st("on", "€/kWh", "switch.p")])] == ["input_number.p", "sensor.x"])

# settings
c = Client(main.app)
for v, want in (("input_number.p", "input_number.p"), ("switch.p", "input_number.p"), ("", ""), (ENT, ENT)):
    c.put("/api/settings", json={"kwh_entity": v})
    ok(f"setting {v!r}", settings.load()["kwh_entity"] == want, settings.load()["kwh_entity"])


def go(minutes, kw=0.0, price=None, coarse=0.0, step=30, heard=True):
    """The print goes on: kw at the meter, which shows it in steps of "coarse" kWh."""
    for _ in range(int(minutes * 60 / step)):
        T[0] += step
        val[0] += kw * step / 3600
        if heard and price is not None:
            energy.heard(ENT, price, T[0])
        shown = int(val[0] / coarse + 1e-6) * coarse if coarse else val[0]
        energy.count(conn, "p1", "t", "sensor.a", round(shown, 5), False, T[0])


def start(price):
    T[0] += 86400
    val[0] = 10.0
    conn.execute("DELETE FROM energy")
    if price is not None:
        energy.heard(ENT, price, T[0])
    energy.count(conn, "p1", "t", "sensor.a", 10.0, True, T[0])


end = lambda: energy.finish(conn, "p1", "t")

start(.20)
go(60, .1, .20)
go(60, .3, .40)
u = end()
ok("two prices", near(u.kwh, .4) and near(u.cost, .1 * .2 + .3 * .4), u)

start(.20)
go(90, .1, .20, coarse=.1)
go(90, .1, .40, coarse=.1)
u = end()
ok("a meter in steps of 0.1 kWh: the one over the change has both prices", near(u.kwh, .3) and near(u.cost, .3 * .3, .004), u)

start(.20)
go(60, .1, .20)
go(60, .1, -.10)
u = end()
ok("a price below 0", near(u.cost, .02 - .01), u)

start(0.0)
go(60, .1, 0.0)
u = end()
ok("for free is not unknown", u.cost == 0.0, u)

start(.20)
go(60, .1, .20)
go(60, .1, heard=False)
ok("no answer: the last price", near(end().cost, .04))

start(.20)
go(60, .1, .20)
go(300, .1, heard=False)
u = end()
ok("no answer for long: from 2 hours on the price entered", near(u.cost, .1 * .2 * 3 + .1 * .3 * 3, .006), u)

settings.save({"kwh_price": 0})
start(None)
go(60, .1)
go(60, .1, .20)
u = end()
ok("nothing known at first: costs as much as the rest", near(u.kwh, .2) and near(u.cost, .04), u)
start(None)
go(60, .1)
u = end()
ok("no price at all", near(u.kwh, .1) and u.cost is None, u)
settings.save({"kwh_price": 0.30})

# a restart: the database keeps it, the price is asked for anew
start(.20)
go(60, .1, .20)
conn.commit()
conn.close()
conn = db.connect()
energy._heard = {"entity": "", "price": None, "at": 0.0}
go(60, .1, .40)
ok("restart", near(end().cost, .02 + .04))

start(.20)
before = conn.total_changes
go(60, 0, .20, step=5)
ok("not a write at every look", conn.total_changes - before <= 13, conn.total_changes - before)
end()

# without the entity: as before, the price at the end for all of it
settings.save({"kwh_entity": ""})
start(None)
go(60, .1)
settings.save({"kwh_price": 0.50})
u = end()
ok("one price", near(u.cost, .05), u)
settings.save({"kwh_price": 0.30, "kwh_entity": ENT})

# booked, and in the statistics with the drying
conn.execute("INSERT INTO prints (ts, task, name, state, grams, cost) VALUES (datetime('now', 'localtime'), 'a', 'x', 'finish', 10, 0.2)")
pid = conn.execute("SELECT id FROM prints WHERE task = 'a'").fetchone()[0]
energy.book(conn, pid, energy.Used(.4, .14))
r = conn.execute("SELECT kwh, power_cost FROM prints WHERE id = ?", (pid,)).fetchone()
ok("booked", tuple(r) == (.4, .14), tuple(r))
conn.commit()
d = stats.overview(conn)
ok("average in the statistics", near(d["kwh_avg"], .35, .0001) and near(d["prints_total"]["power"], .14), d.get("kwh_avg"))

# drying at the printer's meter while it prints: its part of the kWh and of the cost leaves the print
unit = lambda left: {"ams": {"ams": [{"id": "0", "info": "1003", "dry_time": left, "dry_setting": {"dry_temperature": 65, "dry_duration": 2, "dry_filament": "PETG"}, "tray": []}]}}
val[0] = 10.0
w = amsdry.Watch(lambda k: val[0], lambda e: val[0])
start(.20)
# what this AMS usually takes is known from an earlier drying: 0.1 kW
conn.execute("INSERT INTO dryings (ts, ended, start, seen, pid, unit, ams, temp, at, clean_kwh, clean_h) VALUES ('2026-01-01 10:00:00', '2026-01-01 12:00:00', 0, 0, 'p1', 0, 'AMS 1', 65, 0, .2, 2)")
w.look(conn, "p1", "H2C", unit(0), True, T[0])
for i in range(240):
    T[0] += 30
    val[0] += .3 * 30 / 3600
    energy.heard(ENT, .20 if i < 120 else .40, T[0])
    energy.count(conn, "p1", "t", "sensor.a", val[0], False, T[0])
    w.look(conn, "p1", "H2C", unit(max(1, 120 - i / 2) if i < 239 else 0), True, T[0])
u, r = end(), conn.execute("SELECT kwh, power_cost FROM dryings ORDER BY id DESC LIMIT 1").fetchone()
ok("print and drying share kWh and cost", r["kwh"] and near(u.kwh + r["kwh"], .6, .006) and near(u.cost + r["power_cost"], .3 * .2 + .3 * .4, .004), (u, tuple(r)))
ok("both at the average of the two hours", near(u.cost / u.kwh, .3, .02) and near(r["power_cost"] / r["kwh"], .3, .02), (u, tuple(r)))

# a database from before, with a print running
NEW = {"cost", "priced", "rate", "rated", "rate_sum", "rate_s"}
start(.20)
conn.commit()
for t in ("energy", "dryings"):
    for col in NEW:
        conn.execute(f"ALTER TABLE {t} DROP COLUMN {col}")
conn.commit()
conn.close()
db.init()
conn = db.connect()
for t in ("energy", "dryings"):
    cols = {r["name"] for r in conn.execute(f"PRAGMA table_info({t})")}
    ok(f"columns of {t}", NEW <= cols, cols)
go(60, .1, .20)
ok("its running print goes on", near(end().cost, .02))
done()
