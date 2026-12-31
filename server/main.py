"""BuildPark server: the page, the live world, voice set-up and the talking NPCs. Run exactly one worker."""
import asyncio
import base64
import gzip
import hashlib
import hmac
import json
import logging
import os
import time
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")                       # before the imports below, which read it

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect  # noqa: E402
from fastapi.responses import JSONResponse, Response, StreamingResponse  # noqa: E402

from . import live, npc, rooms, speech, store  # noqa: E402
from .cast import CAST, NOVA  # noqa: E402
from .store import Refused, check  # noqa: E402

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("buildpark")
NPC_DAILY = int(os.getenv("NPC_DAILY_LIMIT", "2000"))
_spent = {"day": "", "turns": 0}


@asynccontextmanager
async def lifespan(_: FastAPI):
    clock = asyncio.create_task(live.run())
    log.info("model=%s ears=%s voice=%s turn=%s livekit=%s", speech.ready("LLM"), speech.ready("STT"), speech.ready("TTS"), turn_ready(), stage_ready())
    yield
    clock.cancel()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.exception_handler(Refused)
async def refused(_, e: Refused):
    return JSONResponse({"error": str(e)}, 400)


@app.middleware("http")
async def headers(req: Request, call_next):
    if req.method == "POST" and not same_site(req.headers.get("origin"), req.headers.get("host")):
        return JSONResponse({"error": "Wrong origin."}, 403)
    res = await call_next(req)
    res.headers["X-Content-Type-Options"] = "nosniff"
    res.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    res.headers["Permissions-Policy"] = "microphone=(self), camera=(), geolocation=()"
    return res


def same_site(origin: str | None, host: str | None) -> bool:
    return bool(origin) and (urlsplit(origin).netloc == host or origin in os.getenv("ALLOW_ORIGINS", "").split(","))


def ip_of(c) -> str:
    return c.client.host if c.client else "?"


async def body(req: Request, cap: int) -> bytes:
    data = b""
    async for chunk in req.stream():
        data += chunk
        if len(data) > cap:
            raise HTTPException(413, "That is too large.")
    return data


async def json_body(req: Request, cap: int = 8_000) -> dict:
    try:
        a = json.loads(await body(req, cap))
    except (ValueError, RecursionError):
        raise Refused("Bad request.")
    check(isinstance(a, dict))
    return a


def present(req: Request) -> str:
    """The caller, who must be connected to the live world."""
    who = store.identify(req.headers.get("x-builder"), req.headers.get("x-token"))
    check(who in live.people, "Reconnect to the park and try again.")
    return who


# ---------------------------------------------------------------- the page

_pages: dict[str, tuple[bytes, str]] = {}


def page(name: str, mime: str, req: Request) -> Response:
    if name not in _pages:
        path = ROOT / "web" / "dist" / name
        if not path.exists():
            raise HTTPException(404, "Build the page first: cd web && npm ci && python3 make.py")
        raw = path.read_bytes()
        _pages[name] = (gzip.compress(raw, 6), hashlib.sha256(raw).hexdigest()[:20])
    data, tag = _pages[name]
    head = {"ETag": f'"{tag}"', "Cache-Control": "no-cache", "Vary": "Accept-Encoding"}
    if req.headers.get("if-none-match", "").strip("W/") == f'"{tag}"':
        return Response(status_code=304, headers=head)
    if "gzip" in req.headers.get("accept-encoding", ""):
        return Response(data, media_type=mime, headers=head | {"Content-Encoding": "gzip"})
    return Response(gzip.decompress(data), media_type=mime, headers=head)


@app.get("/")
async def index(req: Request):
    return page("index.html", "text/html; charset=utf-8", req)


@app.get("/stage.js")
async def stage_js(req: Request):
    return page("stage.js", "text/javascript; charset=utf-8", req)


@app.get("/photo/{pid}")
async def photo(pid: str):
    r = store.db.execute("SELECT mime,data FROM photo WHERE id=?", (pid,)).fetchone()
    if not r:
        raise HTTPException(404)
    return Response(r["data"], media_type=r["mime"], headers={"Cache-Control": "public, max-age=31536000, immutable"})


@app.get("/health")
async def health():
    return {"ok": True, "people": len(live.people)}


# ---------------------------------------------------------------- shared data

@app.post("/sync")
async def sync(req: Request):
    a = await json_body(req, 710_000)
    who = store.identify(a.get("id"), a.get("token"))
    check(who in live.people, "Reconnect to the park and try again.")
    store.limit(("sync", who), 30, 60)
    try:
        rooms.process(who, a, lambda to, kind, data: live.mail(to, who, kind, data))
    except (KeyError, TypeError, IndexError):
        raise Refused("That request was not accepted.")
    except ValueError as e:
        raise e if isinstance(e, Refused) else Refused("That request was not accepted.")
    if str(a.get("op")).startswith("crew-"):
        live.state_changed(rooms.crew_of(a["idx"]))       # a team's room is nobody else's business
    elif a.get("op") != "dm":
        live.state_changed()
    return rooms.snapshot(who)


# ---------------------------------------------------------------- the live connection

@app.websocket("/live")
async def live_socket(ws: WebSocket):
    if not same_site(ws.headers.get("origin"), ws.headers.get("host")):
        return await ws.close(4003)
    await ws.accept()
    ip = ip_of(ws)
    try:
        hello = json.loads(await asyncio.wait_for(ws.receive_text(), 10))
        check(isinstance(hello, dict) and hello.get("t") == "hello")
        check(store.allow(("join", ip), int(os.getenv("JOINS_PER_MINUTE", "60")), 60), "Too many connections. Wait a minute.")
        who = store.identify(hello.get("id"), hello.get("token"), create=True)
        out = live.join(who, live.parse_me(who, hello.get("me")), ip)
    except Refused as e:
        await ws.send_text(json.dumps({"t": "refused", "why": str(e)}))
        return await ws.close(4000)
    except (ValueError, asyncio.TimeoutError, WebSocketDisconnect, KeyError):
        return await ws.close(4000) if ws.client_state.name == "CONNECTED" else None

    live.send(who, {"t": "welcome", "npcs": [npc.state(i) for i in CAST], "blocks": store.blocks_of(who),
                    "model": speech.ready("LLM"), "ears": speech.ready("STT"), "turn": turn_ready(), "stage": stage_ready()})
    live.send(who, {"t": "state", **rooms.snapshot(who)})

    async def pump():
        while (msg := await out.get()) is not None:
            await ws.send_text(msg)
        await ws.close(4001)                                  # opened in another tab, or this one stalled

    sender = asyncio.create_task(pump())
    try:
        while True:
            raw = await ws.receive_text()
            check(len(raw) < 30_000)
            if live.people.get(who, {}).get("out") is not out:
                break
            if not store.allow(("live", who), 400, 10):       # normal play sends about 100 in 10 seconds
                break
            try:
                m = json.loads(raw)
                live.handle(who, m if isinstance(m, dict) else {})
            except Refused as e:
                live.send(who, {"t": "refused", "why": str(e)})
            except (ValueError, TypeError, KeyError, RecursionError):
                continue
    except (WebSocketDisconnect, RuntimeError, Refused):
        pass
    finally:
        live.leave(who, out)
        sender.cancel()


# ---------------------------------------------------------------- voice set-up

def turn_ready() -> bool:
    return bool(os.getenv("CLOUDFLARE_TURN_KEY_ID") or os.getenv("TURN_URL"))


@app.post("/api/ice")
async def ice(req: Request):
    """Addresses a browser needs to connect voice, with relay passwords that expire."""
    who = present(req)
    store.limit(("ice", who), 20, 600)
    stun = [{"urls": os.getenv("STUN_URL") or "stun:stun.cloudflare.com:3478"}]
    if key := os.getenv("CLOUDFLARE_TURN_KEY_ID"):
        try:
            async with httpx.AsyncClient(timeout=8) as http:
                r = await http.post(f"https://rtc.live.cloudflare.com/v1/turn/keys/{key}/credentials/generate-ice-servers",
                                    headers={"Authorization": "Bearer " + os.getenv("CLOUDFLARE_TURN_API_TOKEN", "")}, json={"ttl": 14_400})
                r.raise_for_status()
                return {"servers": r.json()["iceServers"], "seconds": 14_400}
        except (httpx.HTTPError, KeyError, ValueError) as e:
            log.error("Cloudflare TURN failed: %s", type(e).__name__)
    if url := os.getenv("TURN_URL"):
        user, word = os.getenv("TURN_USERNAME", ""), os.getenv("TURN_CREDENTIAL", "")
        if secret := os.getenv("TURN_SECRET"):               # coturn's use-auth-secret mode
            user = f"{int(time.time()) + 14_400}:{who[:12]}"
            word = base64.b64encode(hmac.new(secret.encode(), user.encode(), hashlib.sha1).digest()).decode()
        return {"servers": [*stun, {"urls": url.split(","), "username": user, "credential": word}], "seconds": 14_400}
    return {"servers": stun, "seconds": 14_400}


STAGES = {"4": "community-hall", "7": "workshop-hall"}


def stage_ready() -> bool:
    return all(os.getenv(k) for k in ("LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"))


@app.post("/api/stage")
async def stage(req: Request):
    """A short pass to the LiveKit room of the hall this person is standing in."""
    who = present(req)
    store.limit(("stage", who), 20, 600)
    me = live.people[who]["me"]
    check(stage_ready(), "Group discussion is not set up on this server.")
    check(me["zone"] in STAGES, "Go to the Community Hall or Workshop Hall first.")
    now, b64 = int(time.time()), lambda x: base64.urlsafe_b64encode(x).rstrip(b"=")
    claims = {"iss": os.environ["LIVEKIT_API_KEY"], "sub": who, "name": me["name"], "nbf": now - 10, "exp": now + 600,
              "video": {"room": STAGES[me["zone"]], "roomJoin": True, "canPublish": True, "canSubscribe": True,
                        "canPublishData": False, "canPublishSources": ["microphone"]}}
    head = b64(b'{"alg":"HS256","typ":"JWT"}') + b"." + b64(json.dumps(claims).encode())
    sig = b64(hmac.new(os.environ["LIVEKIT_API_SECRET"].encode(), head, hashlib.sha256).digest())
    return {"url": os.environ["LIVEKIT_URL"], "token": (head + b"." + sig).decode()}


# ---------------------------------------------------------------- talking to NPCs

def npc_here(who: str, i: str):
    if i == NOVA.id:
        return NOVA
    check(i in CAST, "Nobody by that name works here.")
    c = CAST[i]
    zone = live.people[who]["me"]["zone"]
    check(c.zone == zone or (c.zone == "*" and (zone == "1" or zone.startswith("street"))), f"Walk over to {c.name} first.")
    return c


def budget() -> bool:
    """A daily ceiling on paid model calls. Beyond it NPCs still answer, from the public record."""
    today = datetime.now(npc.IST).strftime("%F")
    if _spent["day"] != today:
        _spent.update(day=today, turns=0)
    _spent["turns"] += 1
    return _spent["turns"] <= NPC_DAILY


_hello: dict[str, str | None] = {}


@app.post("/api/npc/{i}/hello")
async def hello_npc(i: str, req: Request):
    """The greeting. Its audio is made once per NPC and reused."""
    who = present(req)
    c = npc_here(who, i)
    store.limit(("hello", who), 30, 60)
    if not _hello.get(i) and speech.ready("TTS"):
        clip = await speech.greet(c.opener, c.voice)
        _hello[i] = base64.b64encode(clip).decode() if clip else None
    return {"text": c.opener, "audio": _hello.get(i)}


@app.post("/api/npc/{i}/hear")
async def hear(i: str, req: Request):
    """Turn a short recording into text. The recording is never written anywhere."""
    who = present(req)
    npc_here(who, i)
    store.limit(("hear", who), 12, 60)
    store.limit(("hear-ip", ip_of(req)), 60, 60)
    check(speech.ready("STT"), "Speech recognition is resting. Type instead.")
    mime = req.headers.get("content-type", "").split(";")[0]
    check(mime in ("audio/webm", "audio/ogg", "audio/mp4", "audio/wav"), "This browser's recording format is not supported.")
    audio = await body(req, 1_500_000)
    check(len(audio) > 500, "I didn't catch that.")
    try:
        return {"text": await speech.hear(audio, mime)}
    except RuntimeError:
        raise Refused("Speech recognition is not answering. Type instead.")


@app.post("/api/npc/{i}/talk")
async def talk(i: str, req: Request):
    """Stream a reply: one JSON line per sentence, each with its audio when a server voice is set up."""
    who = present(req)
    c = npc_here(who, i)
    a = await json_body(req)
    message = " ".join(store.text(a, "text", 500).split())
    store.limit(("talk", who), 12, 60)
    store.limit(("talk-ip", ip_of(req)), 60, 60)
    use_model, me = budget(), live.people[who]["me"]
    around, wants_audio = live.around(who), a.get("audio") is True
    note = store.text(a, "note", 180, False) if c is NOVA else ""

    async def lines():
        said = []
        async for s in npc.reply(c, me, around, message, use_model, note):
            said.append(s)
            clip = await speech.say(s, c.voice) if wants_audio else None
            yield json.dumps({"text": s, "audio": base64.b64encode(clip).decode() if clip else None}, ensure_ascii=False) + "\n"
        yield json.dumps({"end": True, "links": npc.links(c, message + " . " + " ".join(said))}, ensure_ascii=False) + "\n"

    return StreamingResponse(lines(), media_type="application/x-ndjson", headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


@app.post("/api/npc/{i}/forget")
async def forget(i: str, req: Request):
    """Visitors can wipe what an NPC remembers of their own talk."""
    npc.clear_thread(i, present(req))
    return {"ok": True}
