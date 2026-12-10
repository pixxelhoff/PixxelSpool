"""Start PixxelSpool.  Usage: python run.py [--port 8000] [--lan]"""
import argparse
import webbrowser
import threading

from filament_tool import guard, host

guard.on_start()     # after an update: go back to the old version if the new one keeps failing to start

import uvicorn  # noqa: E402
from filament_tool import portcheck  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--port", type=int, default=8000)
ap.add_argument("--lan", action="store_true", help="auch im Heimnetz erreichbar (iPad)")
ap.add_argument("--no-browser", action="store_true")
a = ap.parse_args()
portcheck.check("0.0.0.0" if a.lan else "127.0.0.1", a.port)      # used by another service: say so and end

if not a.no_browser:
    threading.Timer(1.5, lambda: webbrowser.open(f"http://localhost:{a.port}")).start()
# As a Home Assistant app no proxy headers are believed: the app shares the host's network (and 127.0.0.1) with Home
# Assistant and other apps, and the sign-in through HA's sidebar depends on the real sender (main.from_ha_sidebar).
# timeout_graceful_shutdown: open live connections (the page's event stream) would otherwise keep a stop waiting forever
uvicorn.run("filament_tool.main:app", host="0.0.0.0" if a.lan else "127.0.0.1", port=a.port,
            proxy_headers=not host.HAAPP, timeout_graceful_shutdown=5)
