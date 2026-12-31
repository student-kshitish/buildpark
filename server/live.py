"""The live world: who is where, who may hear whom, voice signalling, private calls and NPC state."""
import asyncio
import json
import logging
import math
import os
import re
import time
from collections import deque

from . import npc, rooms, store
from .cast import CAST
from .store import Refused, check

log = logging.getLogger("buildpark.live")
MAX_PEOPLE = int(os.getenv("MAX_PEOPLE", "60"))
HEAR, LINK = 15.0, 26.0              # metres: silent beyond HEAR; no voice link is set up beyond LINK
RING_TIME = 35
COORDS = ("x", "z", "r", "walk")
people: dict[str, dict] = {}         # id -> {"me": public fields, "out": queue, "ip", ...}
calls: dict[str, dict] = {}          # id -> {"with", "active", "caller", "at"}; one entry for each side
_mail: dict[str, deque] = {}


def public(p: dict) -> dict:
    return p["me"] | {"voice": p["voice"], "call": bool(calls.get(p["me"]["id"], {}).get("active"))}


def parse_me(who: str, a: dict) -> dict:
    check(isinstance(a, dict))
    check(re.fullmatch("#[0-9a-fA-F]{6}", str(a.get("color"))) and re.fullmatch("street[0-3]|[1-9]", str(a.get("zone"))))
    check(all(type(a.get(k)) in (int, float) and math.isfinite(a[k]) and abs(a[k]) < 50_000 for k in COORDS))
    check(all(type(a.get(k)) is bool for k in ("sit", "wave", "profile")))
    me = {"id": who} | {k: a[k] for k in ("color", "zone", *COORDS, "sit", "wave", "profile")}
    me |= {k: round(me[k], 2) for k in COORDS}
    me["name"] = store.text(a, "name", 24)
    for k in ("role", "goal", "link"):
        me[k] = store.text(a, k, 180, False) if me["profile"] else ""
    check(not me["link"] or re.fullmatch(r"https://(www\.)?linkedin\.com/in/[^\s\"'<>]+", me["link"]))
    return me


def send(who: str, msg: dict) -> None:
    p = people.get(who)
    if p:
        try:
            p["out"].put_nowait(json.dumps(msg, ensure_ascii=False))
        except asyncio.QueueFull:            # a stalled browser: drop it, it will reconnect with a fresh state
            p["out"].get_nowait()
            p["out"].put_nowait(None)


def mail(to: str, actor: str, kind: str, data) -> None:
    note = {"actor": actor, "name": store.person(actor)["name"] or "Guest", "kind": kind, "data": data}
    if to in people:
        send(to, {"t": "mail", "item": note})
    else:
        _mail.setdefault(to, deque(maxlen=80)).append(note)      # kept in memory until they return


def state_changed(only: list[str] | None = None) -> None:
    for who in people if only is None else [i for i in only if i in people]:
        send(who, {"t": "state", **rooms.snapshot(who)})


def show_npc(i: str) -> None:
    for who in people:
        send(who, {"t": "npc", **npc.state(i)})


# ---------------------------------------------------------------- who may hear whom

def distance(a: str, b: str) -> float:
    x, y = people[a]["me"], people[b]["me"]
    return math.hypot(x["x"] - y["x"], x["z"] - y["z"]) if x["zone"] == y["zone"] else math.inf


def in_call(a: str, b: str) -> bool:
    c = calls.get(a)
    return bool(c and c["active"] and c["with"] == b)


def may_link(a: str, b: str) -> bool:
    """The server's own check before it passes any voice set-up message between two people."""
    if a == b or a not in people or b not in people or store.blocked(a, b):
        return False
    if in_call(a, b):
        return True
    on = all(people[i]["voice"] != "off" and not calls.get(i, {}).get("active") for i in (a, b))
    return on and distance(a, b) <= LINK


def end_call(who: str, reason: str = "ended") -> None:
    c = calls.pop(who, None)
    if not c:
        return
    calls.pop(c["with"], None)
    for i in (who, c["with"]):
        send(i, {"t": "call", "state": "ended", "reason": reason})
        if i in people:
            people[i]["fresh"] = True


def call(who: str, kind: str, to: str) -> None:
    if kind == "hangup":
        return end_call(who, "ended" if calls.get(who, {}).get("active") else "declined")
    if kind == "invite":
        check(to in people and to != who and not store.blocked(who, to), "That person is not available.")
        check(rooms.friends(who, to) or distance(who, to) <= HEAR, "Connect first, or move within 15 metres to call.")
        check(who not in calls, "End your current call first.")
        check(to not in calls, "That person is on another call.")
        check(store.allow(("call", who, to), 3, 120), "Give them a moment before calling again.")
        now = time.monotonic()
        calls[who] = {"with": to, "active": False, "caller": True, "at": now}
        calls[to] = {"with": who, "active": False, "caller": False, "at": now}
        send(who, {"t": "call", "state": "calling", "id": to, "name": people[to]["me"]["name"]})
        send(to, {"t": "call", "state": "ringing", "id": who, "name": people[who]["me"]["name"]})
    elif kind == "accept":
        c = calls.get(who)
        check(c and not c["caller"] and not c["active"] and c["with"] == to and to in people, "This call has ended.")
        for i, j in ((who, to), (to, who)):
            calls[i]["active"] = people[i]["fresh"] = True
            send(i, {"t": "call", "state": "active", "id": j, "name": people[j]["me"]["name"]})
    else:
        raise Refused("Unknown call request.")


# ---------------------------------------------------------------- messages from one browser

def handle(who: str, m: dict) -> None:
    p, t = people[who], m.get("t")
    if t == "move":
        before, p["me"] = p["me"], parse_me(who, m.get("me"))
        if (before["name"], before["profile"]) != (p["me"]["name"], p["me"]["profile"]):
            save_person(p["me"])
        p["fresh"] = p["fresh"] or before != p["me"]
        if before["zone"] != p["me"]["zone"]:
            p["resend"] = p["announce"] = True
            for i in npc.forget_visitor(who):
                show_npc(i)
    elif t == "voice":
        check(m.get("state") in ("off", "on", "muted"))
        p["voice"], p["fresh"] = m["state"], True
    elif t == "signal":
        to, kind, data = m.get("to"), m.get("kind"), m.get("data")
        check(kind in ("offer", "answer", "ice", "bye") and len(json.dumps(data)) < 24_000)
        if kind == "bye" and to in people and not store.blocked(who, to) or may_link(who, to):
            send(to, {"t": "signal", "from": who, "kind": kind, "data": data})
    elif t == "call":
        call(who, str(m.get("kind")), str(m.get("to")))
    elif t == "block":
        to, on = str(m.get("to")), m.get("on") is True
        store.set_block(who, to, on)
        if on and calls.get(who, {}).get("with") == to:
            end_call(who)
        send(who, {"t": "blocks", "list": store.blocks_of(who)})
        for a, b in ((who, to), (to, who)):
            if on:
                send(a, {"t": "gone", "ids": [b]})
            elif b in people:
                people[b]["fresh"] = True
    elif t == "npc":
        i, doing = m.get("id"), m.get("doing")
        check(i in CAST and doing in (None, "here", "listening", "thinking", "speaking"))
        if (doing is None or CAST[i].zone in ("*", p["me"]["zone"])) and npc.set_activity(i, who, doing):
            show_npc(i)


def save_person(me: dict) -> None:
    with store.db:
        store.db.execute("UPDATE person SET name=?,profile=?,seen=? WHERE id=?", (me["name"], int(me["profile"]), time.time(), me["id"]))


def join(who: str, me: dict, ip: str) -> asyncio.Queue:
    old = people.get(who)
    check(old or len(people) < MAX_PEOPLE, "The park is full. Try again soon.")
    if old:
        old["out"].put_nowait(None) if not old["out"].full() else old["out"].get_nowait()
        end_call(who)
    people[who] = {"me": me, "out": asyncio.Queue(400), "voice": "off", "fresh": True, "resend": True, "ip": ip}
    save_person(me)
    for note in _mail.pop(who, ()):
        send(who, {"t": "mail", "item": note})
    return people[who]["out"]


def leave(who: str, out: asyncio.Queue) -> None:
    if people.get(who, {}).get("out") is not out:            # already replaced by a newer connection
        return
    end_call(who, "left")
    del people[who]
    for i in npc.forget_visitor(who):
        show_npc(i)
    for i in people:
        send(i, {"t": "gone", "ids": [who]})


def around(who: str) -> list[dict]:
    """Public profile fields of the people in the same place, for an NPC."""
    zone = people[who]["me"]["zone"]
    return [p["me"] for i, p in people.items() if i != who and p["me"]["zone"] == zone and p["me"]["profile"] and not store.blocked(i, who)]


# ---------------------------------------------------------------- the clock

class Patrol:
    """The officer in Founder Square walks on the server, so everyone sees them in the same spot."""
    s, dir, hold = -4.0, 1, 0.0

    def step(self, dt: float) -> None:
        if npc.state("square-police")["with"] or self.hold > 0:
            self.hold = max(0.0, self.hold - dt)
            return
        self.s += self.dir * 0.82 * dt
        if abs(self.s) >= 27:
            self.s, self.dir, self.hold = math.copysign(27, self.s), -self.dir, 2.0

    def packet(self) -> dict:
        moving = not (npc.state("square-police")["with"] or self.hold)
        return {"t": "patrol", "s": round(self.s, 2), "dir": self.dir, "moving": moving}


patrol = Patrol()


def tick(n: int, dt: float) -> None:
    fresh = [i for i, p in people.items() if p["fresh"]]
    movers = {i for i, p in people.items() if p.pop("announce", False)}      # changed place: everyone needs to know
    for i in fresh:
        people[i]["fresh"] = False
    for who, p in people.items():
        everyone = p.pop("resend", False) or n % 40 == 0
        zone = p["me"]["zone"]
        # People in the same place get every move. Others get the full list every few seconds, for the People panel.
        ids = [i for i in (people if everyone else fresh) if i != who and (everyone or people[i]["me"]["zone"] == zone or i in movers) and not store.blocked(i, who)]
        if ids or everyone:
            send(who, {"t": "players", "full": everyone, "list": [public(people[i]) for i in ids]})
    patrol.step(dt)
    if n % 10 == 0:
        for who, p in people.items():
            if p["me"]["zone"] == "1":
                send(who, patrol.packet())
        now = time.monotonic()
        for who in [i for i, c in calls.items() if c["caller"] and not c["active"] and now - c["at"] > RING_TIME]:
            end_call(who, "no answer")
    if n % 250 == 0:
        for zone in {p["me"]["zone"] for p in people.values()}:
            here = [c for c in CAST.values() if c.zone == zone and npc.state(c.id)["doing"] == "idle"]
            if here:
                c = here[(n // 250) % len(here)]
                line = npc.remark(c)
                for who, p in people.items():
                    if p["me"]["zone"] == zone:
                        send(who, {"t": "remark", "id": c.id, "text": line})


async def run() -> None:
    n, last = 0, time.monotonic()
    while True:
        await asyncio.sleep(0.1)
        now = time.monotonic()
        n += 1
        try:
            tick(n, min(1.0, now - last))
        except Exception:
            log.exception("world tick failed")
        last = now
