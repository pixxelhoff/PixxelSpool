#!/usr/bin/env python3
"""A tiny stand-in for Home Assistant's ingress proxy, to test PixxelSpool under a path prefix.

    python3 tools/dev/ingress_proxy.py [listen_port] [upstream_port]     # default 8099 -> 8000

http://localhost:8099/ shows PixxelSpool in an iframe like the HA sidebar does; the app itself is served under
/api/hassio_ingress/<token>/ with the prefix stripped and the X-Ingress-Path header set, like the Supervisor.
Every request outside the prefix is answered with 404 and logged ("OUTSIDE"), so absolute paths in the app show up.
Needs only starlette + uvicorn (already in requirements.txt).
"""
import asyncio
import sys

import uvicorn
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import HTMLResponse, PlainTextResponse, StreamingResponse
from starlette.routing import Route

LISTEN = int(sys.argv[1]) if len(sys.argv) > 1 else 8099
UPSTREAM = int(sys.argv[2]) if len(sys.argv) > 2 else 8000
PREFIX = "/api/hassio_ingress/Xy7tEsT0k3n"
HOP = {"connection", "keep-alive", "transfer-encoding", "upgrade", "proxy-connection", "te", "trailer", "host",
       "content-length"}
outside = []


async def frame(request: Request):
    return HTMLResponse(f"""<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{{margin:0;display:flex;height:100vh;font-family:sans-serif}}nav{{width:56px;background:#03a9f4}}
iframe{{flex:1;border:0}}</style></head><body><nav></nav><iframe src="{PREFIX}/" allow="fullscreen"></iframe></body></html>""")


async def proxy(request: Request):
    path = request.url.path
    if not path.startswith(PREFIX + "/") and path != PREFIX:
        outside.append(path)
        print("OUTSIDE", request.method, path, flush=True)
        return PlainTextResponse("outside ingress: " + path, status_code=404)
    rest = path[len(PREFIX):] or "/"
    if request.url.query:
        rest += "?" + request.url.query
    body = await request.body()
    reader, writer = await asyncio.open_connection("127.0.0.1", UPSTREAM)
    head = [f"{request.method} {rest} HTTP/1.0", f"Host: 172.30.33.5:{UPSTREAM}",
            f"X-Ingress-Path: {PREFIX}", "X-Forwarded-For: 192.168.1.50", "X-Hass-Source: core.ingress"]
    for k, v in request.headers.items():
        if k.lower() not in HOP:
            head.append(f"{k}: {v}")
    head.append(f"Content-Length: {len(body)}")
    writer.write(("\r\n".join(head) + "\r\n\r\n").encode("latin-1") + body)
    await writer.drain()
    status_line = await reader.readline()
    status = int(status_line.split()[1])
    headers = {}
    raw_headers = []
    while True:
        line = (await reader.readline()).decode("latin-1").rstrip("\r\n")
        if not line:
            break
        k, _, v = line.partition(":")
        if k.lower() not in HOP:
            raw_headers.append((k.strip().lower().encode("latin-1"), v.strip().encode("latin-1")))
            headers[k.strip().lower()] = v.strip()
    if status in (301, 302, 303, 307, 308):
        print("REDIRECT", path, "->", headers.get("location"), flush=True)

    async def stream():
        try:
            while True:
                chunk = await reader.read(65536)
                if not chunk:
                    break
                yield chunk
        finally:
            writer.close()

    resp = StreamingResponse(stream(), status_code=status)
    resp.raw_headers = [h for h in resp.raw_headers if h[0] != b"content-type"] + raw_headers
    return resp


app = Starlette(routes=[Route("/", frame), Route("/{p:path}", proxy, methods=["GET", "POST", "PUT", "DELETE", "PATCH"])])

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=LISTEN, log_level="warning")
