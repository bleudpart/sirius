import asyncio
from secrets import token_hex
from time import monotonic
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict

import cloud_link


Phase = Literal["off", "idle", "listening", "thinking", "speaking"]
OFF = {"phase": "off", "revision": "off"}
SHARE_TTL = 25
POLL_TIMEOUT = 20
MAX_ACTIVE_SHARES = 2048


class PortraitUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    phase: Phase


def make_portrait_router(db, require_user, is_direct_local):
    router = APIRouter(prefix="/portrait", tags=["portrait"])
    frames: dict[str, tuple[dict[str, str], float]] = {}
    updates = asyncio.Condition()

    async def account(request: Request) -> str:
        user = await require_user(request, db)
        if not user.get("user_id"):
            raise HTTPException(401, "Session ΣIRIUS invalide.")
        return user["user_id"]

    def snapshot(key: str) -> dict[str, str]:
        frame = frames.get(key)
        if frame and frame[1] > monotonic():
            return frame[0]
        frames.pop(key, None)
        return OFF

    @router.post("/state")
    async def publish(update: PortraitUpdate, request: Request):
        key = await account(request)
        if cloud_link.relay_allowed():
            if not is_direct_local(request):
                raise HTTPException(403, "Le partage du portrait est réservé à ce PC.")
            if not cloud_link.linked():
                raise HTTPException(409, "Reliez d'abord le PC à votre compte ΣIRIUS Cloud.")
            return await cloud_link.relay_json("/api/portrait/state", update.model_dump())

        async with updates:
            previous = snapshot(key)
            if update.phase == "off":
                frames.pop(key, None)
                state = OFF
            else:
                now = monotonic()
                if key not in frames:
                    for expired in [k for k, (_, expiry) in frames.items() if expiry <= now]:
                        del frames[expired]
                    if len(frames) >= MAX_ACTIVE_SHARES:
                        raise HTTPException(503, "Trop d'écrans déportés sont actifs ; réessayez.")
                state = previous if previous["phase"] == update.phase else {
                    "phase": update.phase, "revision": token_hex(8),
                }
                frames[key] = (state, now + SHARE_TTL)
            if state != previous:
                updates.notify_all()
            return state

    @router.get("/state")
    async def listen(
        request: Request, response: Response,
        after: Annotated[str | None, Query(max_length=16)] = None,
    ):
        key = await account(request)
        response.headers["Cache-Control"] = "private, no-store"
        async with updates:
            if after == snapshot(key)["revision"]:
                # Wake at lease expiry even when the PC disappears without sending « off ».
                frame = frames.get(key)
                wait = min(POLL_TIMEOUT, max(0, frame[1] - monotonic())) if frame else POLL_TIMEOUT
                try:
                    await asyncio.wait_for(updates.wait_for(lambda: snapshot(key)["revision"] != after), wait)
                except asyncio.TimeoutError:
                    pass
            return snapshot(key)

    return router
