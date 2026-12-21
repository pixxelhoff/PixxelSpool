"""The thin layer between PixxelSpool's API and Starlette, the web server toolkit.

    router = Router()

    @router.post("/api/spools/{spool_id}/weigh")
    def weigh(spool_id: int, payload: dict = Body()): ...

A function gets its arguments by name: path parameters and the query string are converted to the annotated type (str, int, float,
bool), `Body()` is the JSON object of the request, a parameter annotated with `Request` the request itself. What does not fit is
answered with 422. A plain `def` runs in a worker thread (database, files), an `async def` on the event loop and must not block.
Dicts and lists become JSON, a `Response` is sent as it is.
"""
from __future__ import annotations

import inspect
import json
import re
import typing
from contextlib import asynccontextmanager

from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import ClientDisconnect, Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

_NONE = object()
_BOOL = {"1": True, "true": True, "on": True, "yes": True, "0": False, "false": False, "off": False, "no": False}


class Body:
    """Marks the parameter that gets the JSON object of the request; `Body({})`: the body may be missing."""

    def __init__(self, default=_NONE):
        self.default = default


class Query:
    """A value of the query string whose name is no Python name: `frm: str = Query("", alias="from")`."""

    def __init__(self, default=_NONE, alias: str = ""):
        self.default, self.alias = default, alias


class Invalid(Exception):
    """A value of the request that does not fit (answered with 422)."""


def _convert(text: str, kind: type, name: str):
    try:
        if kind is int:
            if not re.fullmatch(r"\s*[+-]?[0-9]+\s*", text):
                raise ValueError
            return int(text)
        if kind is float:
            return float(text)
        if kind is bool:
            return _BOOL[text.strip().lower()]
    except (ValueError, KeyError):
        raise Invalid(name)
    return text


async def _json_object(request: Request, default):
    data = await request.body()
    if not data:
        if default is _NONE:
            raise Invalid("body")
        return dict(default)
    ctype = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if ctype != "application/json" and not re.fullmatch(r"application/[^/]+\+json", ctype):
        raise Invalid("body")
    try:
        data = json.loads(data)
    except (ValueError, RecursionError):
        raise Invalid("body")
    if not isinstance(data, dict):
        raise Invalid("body")
    return data


def _other(value):
    """JSON for what the json module does not know."""
    if isinstance(value, (set, frozenset)):
        return list(value)
    if hasattr(value, "isoformat"):
        return value.isoformat()
    if hasattr(value, "keys"):          # a database row
        return dict(value)
    return str(value)


def to_json(value) -> bytes:
    """Strict: infinite numbers raise ValueError, browsers cannot read them."""
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"), default=_other).encode("utf-8")


def _endpoint(func, path: str):
    """The Starlette endpoint around an API function: collects its arguments, calls it, turns the result into a response."""
    hints = typing.get_type_hints(func)
    in_path = set(re.findall(r"\{(\w+)", path))
    plan = []
    for p in inspect.signature(func).parameters.values():
        kind, default = hints.get(p.name, str), p.default
        if kind is Request:
            plan.append((p.name, "request", None, None, None))
        elif isinstance(default, Body):
            plan.append((p.name, "body", None, None, default.default))
        elif p.name in in_path:
            plan.append((p.name, "path", p.name, kind, None))
        elif kind in (str, int, float, bool):
            q = default if isinstance(default, Query) else Query(_NONE if default is p.empty else default)
            plan.append((p.name, "query", q.alias or p.name, kind, q.default))
        else:
            raise RuntimeError(f'{path}: {func.__name__} cannot get its parameter {p.name} from a request')
    is_async = inspect.iscoroutinefunction(func)

    async def endpoint(request: Request) -> Response:
        args = {}
        for name, source, key, kind, default in plan:
            if source == "request":
                args[name] = request
            elif source == "body":
                args[name] = await _json_object(request, default)
            elif source == "path":
                args[name] = _convert(str(request.path_params[key]), kind, key)
            elif key in request.query_params:
                args[name] = _convert(request.query_params[key], kind, key)
            elif default is _NONE:
                raise Invalid(key)
            else:
                args[name] = default
        out = await func(**args) if is_async else await run_in_threadpool(func, **args)
        return out if isinstance(out, Response) else Response(to_json(out), media_type="application/json")
    return endpoint


class Router:
    """Collects the API functions of one topic; the app takes them over with `include`."""

    def __init__(self):
        self.routes: list[Route] = []

    def _add(self, method: str, path: str):
        def add(func):
            route = Route(path, _endpoint(func, path), methods=[method], name=func.__name__)
            route.methods = {method}        # Starlette adds HEAD to GET
            self.routes.append(route)
            return func
        return add

    def get(self, path: str):
        return self._add("GET", path)

    def post(self, path: str):
        return self._add("POST", path)

    def put(self, path: str):
        return self._add("PUT", path)

    def patch(self, path: str):
        return self._add("PATCH", path)

    def delete(self, path: str):
        return self._add("DELETE", path)


class App(Starlette):
    def __init__(self):
        self._start, self._stop = [], []

        @asynccontextmanager
        async def lifespan(_app):
            for f in self._start:
                await f()
            yield
            for f in self._stop:
                await f()
        super().__init__(lifespan=lifespan)

        @self.on_error(Invalid)
        async def invalid(_request, _exc):
            return JSONResponse({"error": "Invalid request"}, status_code=422)

        @self.on_error(ClientDisconnect)        # it broke off in the middle, or was larger than allowed
        async def gone(_request, _exc):
            return JSONResponse({"error": "Invalid request"}, status_code=400)

        @self.on_error(HTTPException)
        async def http_error(_request, exc):
            return JSONResponse({"detail": exc.detail}, status_code=exc.status_code, headers=exc.headers)

    def include(self, router: Router) -> None:
        self.router.routes.extend(router.routes)

    def on_start(self, func):
        self._start.append(func)
        return func

    def on_stop(self, func):
        self._stop.append(func)
        return func

    def on_error(self, kind: type):
        def add(func):
            self.add_exception_handler(kind, func)
            return func
        return add

    def check(self, func):
        """A middleware: `async def name(request, call_next)`. The one added last sees a request first."""
        self.add_middleware(BaseHTTPMiddleware, dispatch=func)
        return func
