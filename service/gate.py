"""The door of the service: who is it, and how much comes? Both are asked before anything of a request is read.

FastAPI reads the body first and looks at a `Depends` afterwards. So this is a layer of its own in front of all endpoints,
and a new endpoint is behind it without doing anything. Only /health is open.
"""
from __future__ import annotations

from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from auth import require_user

OPEN = ("/health",)
MB = 1024 * 1024


class Gate:
    """`limits`: path -> (the most bytes, what people are told when it is more). Without a limit a request has no body."""

    def __init__(self, app: ASGIApp, limits: dict[str, tuple[int, str]]) -> None:
        self.app, self.limits = app, limits

    async def _check(self, scope: Scope) -> None:
        headers = Headers(scope=scope)
        await run_in_threadpool(require_user, headers.get("authorization"))  # it may ask the database
        most, words = self.limits.get(scope["path"], (0, "This request has too much in it."))
        length = headers.get("content-length")
        if length is None and "transfer-encoding" in headers:
            raise HTTPException(411, "This request doesn't say how long it is.")  # browsers always say it
        if int(length or 0) > most:  # the server refuses a length that isn't a number, and reads no more than it says
            raise HTTPException(413, words)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["path"] not in OPEN:
            try:
                await self._check(scope)
            except HTTPException as no:
                await JSONResponse({"detail": no.detail}, no.status_code)(scope, receive, send)
                return
        await self.app(scope, receive, send)
