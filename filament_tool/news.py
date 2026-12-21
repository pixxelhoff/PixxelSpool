"""Messages that open after the start: what a release brings, notes about a printer model, questions to everyone.

All of them are in NEWS below, each with its conditions. The server picks the one that is due (pick), the window is
drawn by newsWindow in static/js/news.js. At most one opens per start; while the setup assistant, the tour or another window is
open, it waits. Texts are English and translated in locales/*.json like all others.

    python3 tools/news.py           # checks the list: dates, icons, places, translations, and names what has run out

An entry:
    id          unique and never used again: it is how PixxelSpool remembers that the message was seen
                (seen: closed with its button. Who leaves through a tile gets it again at the next start)
    version     the version that brings the message. It also decides who is "new" and who has updated
    release     True: what's new in this version, in place of the plain changelog. Comes once on every device that has
                used an older version; of several releases that were skipped only the newest comes
    support     True: under the tiles the line about a spool of filament or a star, in place of the hint about early versions.
                Only for the bigger releases
    title, text the headline and one or two sentences
    tiles       [{"icon", "title", "tag", "text", "more", "go", "site", "size", "needs", "below", "pic", "maker"}], icon: a name from ICONS in js/options.js,
                pic: another moving picture than the one named like the icon, maker: the number of a model on MakerWorld (adds a link to it),
                more: two or three sentences, shown in the window when the tile is tapped, with a button to `go`
                (and a moving picture, NEWS_PICS in js/news.js, by the icon), site: "scale" adds a link to the build page,
                tag: a small label next to the title ("Beta"),
                size: "" | "big" (2 wide) | "tall" (2 high) | "hero" (2 × 2), with the moving picture in the tile; best when
                they add up to rows of four (the last one fills up the rest), below: "1.3.1-alpha.1":
                only for those who come from a version before this one, because the others know it already
    scene       "tree": a greeting with this animated picture on top (xmasScene in js/news.js), `lines` are its further
                paragraphs ([words] link to PixxelSpool on GitHub, [words](wish) to the form for a wish). It comes on its own before everything else, what's new follows right after it
                (if there is nothing new to show, for example on a new installation, its button says "Let's go")
                "year": the same with fireworks (yearScene), which write the year after `year`, and the numbers so far
                (nobody has used PixxelSpool for a whole year yet) when anything was printed.
                Two greetings never follow each other: the second one waits for the next start
    button      {"label", "go"} or {"label", "mail": subject}; go: the id of a section in Options, or "view:stats"

Conditions, all optional, all have to be met:
    who         "update": only installations that were set up before this version
                "new": only installations set up with this version or a later one
    came_from   ["1.0.0", "1.2.0"]: the version before the last update, from the first one up to below the second one
    start, end  "2027-01-15": first and last day
    hosts       ["haapp", "docker", "pi", "windows", "mac"]: where PixxelSpool runs (host.KIND)
    models      ["H3C"]: one of these printers is set up
    needs       ["orders", "!ha"]: what is in use, with ! what is not (the names are in FACTS)
    once        "device": once on every device. Without it: once for the installation, on whichever device is first

To look at a message without meeting its conditions: open PixxelSpool with ?news=<id>. That does not count as seen.
"""
from __future__ import annotations

from datetime import date
from typing import Optional

FACTS = ("printer", "ha", "orders", "reader", "control")     # api/system.py fills them in

NEWS = [
    {"id": "xmas-2026", "version": "1.4.0-beta.1", "end": "2027-01-01", "scene": "tree",
     "title": "Happy holidays!",
     "text": "What a start: PixxelSpool has already been downloaded more than 200 times. Thank you all for being part of it!",
     "lines": ["PixxelSpool is a hobby project, and your ideas keep making it better. What's still missing? Put it on the [wish list on GitHub](wish). Not everything happens right away, so thank you for your patience!",
               "The tree already has its star. PixxelSpool is still collecting some [on GitHub]. 😉",
               "All the best to you and your loved ones, and a happy new year!"],
     "button": {"label": "See what's new"}},
    {"id": "year-2026", "version": "1.4.0-beta.1", "start": "2026-12-31", "end": "2027-01-04", "scene": "year", "year": 2026,
     "title": "Here's to a great 2027!",
     "text": "2026 is printed. Thank you for being part of PixxelSpool!",
     "lines": ["Have fun printing in the new year!"],
     "button": {"label": "Let's go"}},
    {"id": "1.4.1-beta.1", "version": "1.4.1-beta.1", "release": True,
     "text": "More control over your printer, and a clock that joins in:", "support": True,
     "tiles": [
         {"icon": "pixelclock", "title": "Pixel clock", "size": "hero", "go": "readertool",
          "text": "Your clock with AWTRIX NG shows spools, weights and prints.",
          "more": ["Scan a spool, and the clock shows its slot. On the PixxelScale it shows the weight.",
                   "Print progress and the climate of the room run between its own apps.",
                   "For the TC001 and the TC002. AWTRIX NG is a project of its own by Blueforcer."]},
         {"icon": "layers", "title": "Skip objects", "size": "big", "go": "view:printerview", "needs": ["control"],
          "text": "One part failed? The rest goes on printing.",
          "more": ["Tap the objects on the picture of the build plate or choose them in the list.",
                   "The print needs at least two objects.",
                   "Switch on “Label objects” in the slicer."]},
         {"icon": "sliders", "pic": "options", "title": "Print options", "go": "view:control", "needs": ["control"],
          "text": "AI detections, sounds and calibration.",
          "more": ["You find them in the window “Control” on the printer card.",
                   "You choose how sensitive the detections are.",
                   "PixxelSpool shows what your printer offers."]},
         {"icon": "drop", "pic": "flow", "title": "Flow dynamics", "go": "view:printerview", "needs": ["control"],
          "text": "Choose the K value for each AMS slot.",
          "more": ["Tap an AMS slot and choose one of the printer's profiles.",
                   "The spool remembers its profile and gets it back in the AMS.",
                   "For printers with one nozzle."]},
         {"icon": "pixxelscale", "title": "The scale asks", "size": "big", "go": "readertool", "maker": 3860877,
          "text": "A window after weighing, with “Undo”.",
          "more": ["You see at once what is left and how much was used.",
                   "If a spool is clearly heavier than in your stock, PixxelSpool asks first.",
                   "The final version of the PixxelScale neo is on MakerWorld."]},
         {"icon": "film", "title": "Print recordings", "go": "view:recordings", "needs": ["printer"],
          "text": "The whole print on video, not only a short timelapse.",
          "more": ["The camera of the X1 and H2 series films along, onto the SD card or USB stick in the printer.",
                   "Did a print fail? Open it under Jobs › Prints and watch what went wrong.",
                   "Switch it on in the window “Control”: “Print recording”."]},
         {"icon": "bell", "pic": "push", "title": "Push with a picture", "go": "warntool", "needs": ["ha"],
          "text": "See at once why the print is paused.",
          "more": ["Messages about a print through Home Assistant show the camera picture.",
                   "A tap opens what the message is about."]},
         {"icon": "home", "pic": "sensor", "title": "One sensor for each spool", "go": "haouttool",
          "text": "What is left, right in Home Assistant.",
          "more": ["Switch it on under Options › Entities in Home Assistant.",
                   "It needs version 0.6.0 of the integration."]},
         {"icon": "search", "pic": "models", "title": "Find models", "go": "view:print",
          "text": "MakerWorld and Printables, one tap away.",
          "more": ["The menu on the page Jobs opens the sites in a new window.",
                   "It also explains how a model gets to PixxelSpool."]},
         {"icon": "video", "pic": "films", "title": "New films", "go": "layouttool",
          "text": "Shorter, and with the real PixxelSpool.",
          "more": ["The film about the storage opens with the question mark.",
                   "The other one is in the setup assistant.",
                   "Switch to the dark look and watch the window."]},
     ]},
    {"id": "1.4.0-beta.1", "version": "1.4.0-beta.1", "release": True,
     "text": "Our biggest update so far. The highlights at a glance:",
     "tiles": [
         {"icon": "pixxelscale", "title": "PixxelScale neo", "size": "hero", "go": "readertool", "site": "scale",
          "text": "Hang your spool on it, and PixxelSpool knows how much is left.",
          "more": ["Our own scale to build yourself: it recognizes your spool and weighs it.",
                   "No more guessing: you see what is left live on the printer card.",
                   "As a table stand or for the wall. The holder for the H2 series is still to come, more Bambu Lab printers follow bit by bit."]},
         {"icon": "film", "title": "Watch timelapses", "size": "big", "go": "view:timelapses", "needs": ["printer"],
          "text": "The videos of your printers play right in PixxelSpool.",
          "more": ["All videos from the SD cards and USB sticks, with the name and date of the print.",
                   "With speed, full screen and zoom. In the card of a print, its video is one click away.",
                   "Download or delete videos. Deleting removes them from the printer, too."]},
         {"icon": "lock", "title": "More secure",
          "text": "Gaps in sign-in, files and backups are closed.",
          "more": ["Crafted print files, invoices and backups can no longer bring the app down.",
                   "The brute-force protection of the sign-in can no longer be bypassed.",
                   "Signing out also ends connections that are still open."]},
         {"icon": "eye", "title": "Picture-in-picture", "go": "view:printerview", "needs": ["printer"],
          "text": "The camera stays in front on every page.",
          "more": ["Start it with the PiP button in the camera picture (computer and tablet).",
                   "Position and size are up to you, saved per device.",
                   "The large view zooms with the mouse wheel or a pinch."]},
         {"icon": "file", "title": "PixxelSpool reads your invoices", "size": "tall", "go": "ordertool",
          "text": "Add the PDF from Bambu Lab: shipping, credits and the real price end up on every spool.",
          "more": ["All on the new page Shopping: orders, parcels, shopping list, suppliers and spare parts.",
                   "Shipping, credits and gifts are shared out over the spools.",
                   "Export all receipts of a year as a ZIP with a table."]},
         {"icon": "home", "title": "PixxelSpool in Home Assistant", "size": "big", "go": "haouttool",
          "text": "New cards for your dashboard: printers, AMS, your storage as a shelf of colors and more.",
          "more": ["Install the integration from the Marketplace and pair it once with a code.",
                   "Small cards such as Next print, Find a spool and Nearly empty fit anywhere.",
                   "Printers, spools and the print queue are entities too, for your automations."]},
         {"icon": "power", "title": "Electricity per print", "go": "hatool",
          "text": "With a measuring plug in Home Assistant.",
          "more": ["Choose the energy entity of your printer and enter your price per kWh.",
                   "Every print then shows what it used and what that cost.",
                   "The statistics add it up per month and project."]},
         {"icon": "list", "title": "Jobs", "go": "view:print",
          "text": "Queue, history and files in one place.",
          "more": ["Collect print files and start them one after the other.",
                   "Every print shows its picture in the color it was really printed in.",
                   "The start window tells you when the filament is getting short, and where a spare spool is."]},
         {"icon": "drop", "title": "Colors and storage", "go": "view:catalog",
          "text": "Tidied up, easier to read on the phone.",
          "more": ["Colors by line or by hue, with what you still have and a + for the shopping list.",
                   "The storage as a list: sort by tapping the column, search right in the list.",
                   "Create your own color gradients with up to 8 colors, or take the ready-made “Rainbow”."]},
         {"icon": "spool", "title": "Spool empty?", "go": "warntool",
          "text": "Noticed and checked out with one tap.",
          "more": ["When a spool runs out during a print, PixxelSpool splits the print between the old and the new one.",
                   "After a cancelled print it asks whether you want to weigh what is left.",
                   "Messages of your printers that you do not need can be switched off one by one."]},
     ]},
    # printer models just out and not tried with PixxelSpool yet (by the last day they should work)
    *({"id": f"model-{m}", "version": "1.3.0-beta.1", "models": [m], "end": "2027-06-12", "title": f"New printer: {m}",
       "text": "This is a new model with new functions and has not been tested with PixxelSpool yet. Most things should work, but something may not yet. If you notice anything, write us an email: we will get back to you and improve it together.",
       "button": {"label": "Write an email", "mail": f"PixxelSpool – {m}"}} for m in ("H3C", "P3C")),
]
# 1.4.0-beta.1 was only offered to those who take pre-releases: the others get its highlights with 1.4.1-beta.1
_beta = {t["icon"]: t for t in next(n for n in NEWS if n["id"] == "1.4.0-beta.1")["tiles"]}
next(n for n in NEWS if n["id"] == "1.4.1-beta.1")["tiles"] += [{**_beta[i], "size": size, "below": "1.4.0-beta.1"}
                                                         for i, size in (("pixxelscale", "big"), ("file", "big"), ("home", "big"), ("power", ""), ("list", ""))]


# versions that open no window after the update, for those who had at least the version behind them (small fixes)
QUIET = {"1.4.1-beta.2": "1.4.1-beta.1", "1.4.1-beta.3": "1.4.1-beta.1"}


def quiet(version: str, since: str, ver) -> bool:
    low, had = ver(QUIET.get(version, "")), ver(since)
    return bool(low and had and had >= low)


def _day(s) -> Optional[date]:
    try:
        return date.fromisoformat(str(s))
    except ValueError:
        return None


def applies(n: dict, c: dict, ver) -> bool:
    """Is this message due? c: the facts of this installation and of the device that asks (see pick)."""
    v = ver(n["version"])
    if not c["setup_done"] or v > ver(c["version"]):
        return False
    if (n.get("start") and c["today"] < _day(n["start"])) or (n.get("end") and c["today"] > _day(n["end"])):
        return False
    if n.get("release"):
        since = ver(c["since"])
        if not since or since >= v:         # a device that is new here has nothing to catch up on
            return False
    elif n["id"] in (c["device_seen"] if n.get("once") == "device" else c["seen"]):
        return False
    first = ver(c["first_version"])         # empty for installations from before this was remembered: those have updated
    is_new = bool(first and first >= v)
    if (n.get("who") == "update" and is_new) or (n.get("who") == "new" and not is_new):
        return False
    if n.get("came_from"):
        low, below = n["came_from"]
        prev = ver(c["prev_version"])
        if not prev or not ver(low) <= prev < ver(below):
            return False
    if n.get("hosts") and c["host"] not in n["hosts"]:
        return False
    if n.get("models") and not set(n["models"]) & set(c["models"]):
        return False
    return _needs(n, c)


def _needs(n: dict, c: dict) -> bool:
    return all((f[1:] not in c["facts"]) if f.startswith("!") else (f in c["facts"]) for f in n.get("needs") or [])


def pick(c: dict, ver, notes: str = "", items: Optional[list] = None) -> Optional[dict]:
    """The one message that is due now, or None. After an update what's new comes first (as tiles, or the plain
    changelog `notes` when the version has no entry here), only a greeting (scene) is shown before it; everything else waits for the next start, in the order of
    the list. c: version, since (what the device saw last), first_version, prev_version, setup_done, today, seen,
    device_seen, host, models, facts."""
    due = [n for n in (NEWS if items is None else items) if applies(n, c, ver)]
    hello = None if c.get("greeted") else next((n for n in due if n.get("scene")), None)
    if hello:
        return hello
    due = [n for n in due if not n.get("scene")]
    rel = [n for n in due if n.get("release")]
    if rel:
        return max(rel, key=lambda n: ver(n["version"]))
    return None if notes else next(iter(due), None)


def find(nid: str, version: str, ver) -> Optional[dict]:
    """A message by its id, whatever its conditions say; "latest": the newest release note up to the running version."""
    if nid == "latest":
        rel = [n for n in NEWS if n.get("release") and ver(n["version"]) <= ver(version)]
        return max(rel, key=lambda n: ver(n["version"])) if rel else None
    return next((n for n in NEWS if n["id"] == nid), None)


def shown(n: dict, c: dict, ver) -> dict:
    """What the browser needs of it: without the conditions, and without tiles that do not fit this installation."""
    out = {k: n[k] for k in ("id", "version", "release", "support", "title", "text", "lines", "scene", "button", "once") if n.get(k)}
    since = ver(c["since"])         # none when the message is opened by hand: then with all tiles
    out["tiles"] = [{k: t[k] for k in ("icon", "pic", "title", "tag", "text", "more", "go", "site", "maker", "size") if t.get(k)} for t in n.get("tiles") or []
                    if _needs(t, c) and not (t.get("below") and since and since >= ver(t["below"]))]
    return out
