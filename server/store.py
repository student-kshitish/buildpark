"""Database, identity and the public record. One SQLite file, one server process."""
import hashlib
import json
import os
import re
import secrets
import sqlite3
import time
from pathlib import Path

from fastapi import HTTPException

ROOT = Path(__file__).resolve().parent.parent
PATH = Path(os.getenv("DB_PATH") or ROOT / "data" / "buildpark.db")
PATH.parent.mkdir(parents=True, exist_ok=True)

db = sqlite3.connect(PATH, check_same_thread=False)
db.row_factory = sqlite3.Row
db.executescript("""
PRAGMA journal_mode=WAL;
PRAGMA busy_timeout=4000;
CREATE TABLE IF NOT EXISTS person(id TEXT PRIMARY KEY, proof TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', profile INTEGER NOT NULL DEFAULT 0, seen REAL NOT NULL);
CREATE TABLE IF NOT EXISTS doc(kind TEXT NOT NULL, idx INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(kind, idx));
CREATE TABLE IF NOT EXISTS edge(a TEXT NOT NULL, b TEXT NOT NULL, state TEXT NOT NULL, PRIMARY KEY(a, b));
CREATE TABLE IF NOT EXISTS block(who TEXT NOT NULL, target TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(who, target));
CREATE TABLE IF NOT EXISTS photo(id TEXT PRIMARY KEY, mime TEXT NOT NULL, data BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS public_event(id INTEGER PRIMARY KEY, kind TEXT NOT NULL, text TEXT NOT NULL, actor TEXT NOT NULL, created REAL NOT NULL);
""")


class Refused(ValueError):
    """The request was understood and not allowed. The message is safe to show."""


def check(ok: object, why: str = "That request was not accepted.") -> None:
    if not ok:
        raise Refused(why)


def text(a: dict, key: str, cap: int = 180, required: bool = True) -> str:
    v = a.get(key, "")
    check(isinstance(v, str) and len(v) <= cap, f"{key} is too long.")
    v = "".join(c for c in v if c >= " " or c == "\n").strip()
    check(v or not required, f"{key} is missing.")
    return v


# ---------------------------------------------------------------- identity
# Each browser makes a random id (public) and a random token (secret). We keep only a hash of the token.

def identify(who: object, token: object, create: bool = False) -> str:
    check(isinstance(who, str) and re.fullmatch("[0-9a-f]{24}", who), "Bad player id.")
    check(isinstance(token, str) and re.fullmatch("[0-9a-f]{48}", token), "Bad player token.")
    proof = hashlib.sha256(token.encode()).hexdigest()
    row = db.execute("SELECT proof FROM person WHERE id=?", (who,)).fetchone()
    if row:
        check(secrets.compare_digest(row["proof"], proof), "Wrong token for this player.")
    else:
        check(create, "Join the world first.")
        with db:
            db.execute("INSERT INTO person(id,proof,seen) VALUES(?,?,?)", (who, proof, time.time()))
    return who


def person(who: str) -> dict:
    r = db.execute("SELECT id,name,profile FROM person WHERE id=?", (who,)).fetchone()
    return dict(r) if r else {"id": who, "name": "Someone", "profile": 0}


# ---------------------------------------------------------------- blocks

def blocked(a: str, b: str) -> bool:
    """True when either person has blocked the other."""
    return frozenset((a, b)) in _blocks


def blocks_of(who: str) -> list[dict]:
    return [dict(r) for r in db.execute("SELECT target id,name FROM block WHERE who=? ORDER BY name", (who,))]


def set_block(who: str, target: str, on: bool) -> None:
    check(who != target and re.fullmatch("[0-9a-f]{24}", target or ""))
    with db:
        if on:
            db.execute("INSERT OR IGNORE INTO block VALUES(?,?,?)", (who, target, person(target)["name"] or "Someone"))
        else:
            db.execute("DELETE FROM block WHERE who=? AND target=?", (who, target))
    _load_blocks()


_blocks: set[frozenset] = set()


def _load_blocks() -> None:
    _blocks.clear()
    _blocks.update(frozenset((r["who"], r["target"])) for r in db.execute("SELECT who,target FROM block"))


_load_blocks()

# ---------------------------------------------------------------- the public record
# This is the ONLY thing NPCs can remember about other people. The list of kinds is closed on purpose:
# messages, calls, connections, talks with an NPC and companion notes have no kind here, so they cannot get in.

PUBLIC_KINDS = {"project", "review", "discussion", "answer", "hackathon", "team"}


def record(kind: str, sentence: str, actor: str) -> None:
    if kind not in PUBLIC_KINDS:
        raise ValueError(f"{kind!r} is not a public event")
    with db:
        db.execute("INSERT INTO public_event(kind,text,actor,created) VALUES(?,?,?,?)",
                   (kind, " ".join(sentence.split())[:300], actor, time.time()))


def public_events(hours: float = 24, limit: int = 15) -> list[dict]:
    return [dict(r) for r in db.execute(
        "SELECT kind,text,created FROM public_event WHERE created>? ORDER BY id DESC LIMIT ?",
        (time.time() - hours * 3600, limit))]


# ---------------------------------------------------------------- shared documents

def load(kind: str) -> list[dict]:
    return [json.loads(r["body"]) for r in db.execute("SELECT body FROM doc WHERE kind=? ORDER BY idx", (kind,))]


def keep(kind: str, idx: int, body: dict) -> None:
    with db:
        db.execute("INSERT INTO doc VALUES(?,?,?) ON CONFLICT(kind,idx) DO UPDATE SET body=excluded.body",
                   (kind, idx, json.dumps(body, ensure_ascii=False)))


# ---------------------------------------------------------------- rate limits

_hits: dict[tuple, list[float]] = {}


def allow(key: tuple, limit: int, seconds: float) -> bool:
    now = time.monotonic()
    hits = [t for t in _hits.get(key, ()) if now - t < seconds]
    if len(hits) >= limit:
        _hits[key] = hits
        return False
    hits.append(now)
    _hits[key] = hits
    if len(_hits) > 5000:
        for k in [k for k, v in _hits.items() if now - v[-1] > 3600]:
            del _hits[k]
    return True


def limit(key: tuple, count: int, seconds: float) -> None:
    if not allow(key, count, seconds):
        raise HTTPException(429, "Too many requests. Wait a moment and try again.")
