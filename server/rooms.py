"""Shared park data: projects, reviews, team requests, discussions, hackathons, connections and messages."""
import base64
import hashlib
import json
import re
import time
from datetime import date

from . import store
from .store import Refused, check, db, text

posts: list[dict] = store.load("post")
topics: list[dict] = store.load("topic")
events: list[dict] = store.load("event")
# Team rooms: one per project, private to the builder and the people they accepted. Never part of the public record.
crews: dict[int, dict] = {r["idx"]: json.loads(r["body"]) for r in db.execute("SELECT idx,body FROM doc WHERE kind='crew'")}
edges: dict[tuple, str] = {(r["a"], r["b"]): r["state"] for r in db.execute("SELECT * FROM edge")}
version = int(time.time() * 1000)       # grows across restarts, so open pages always accept newer data


def news() -> list[dict]:
    return [{"msg": e["text"], "time": int(e["created"] * 1000)} for e in store.public_events(24 * 7, 20)]


def crew_of(i: int) -> list[str]:
    """The builder first, then everyone they accepted."""
    p = posts[i]
    return [p["by"], *(who for who, t in p["team"].items() if t["status"] == "accepted")]


def snapshot(me: str) -> dict:
    mine = {str(i): crews.get(i) or {"repo": "", "github": {}, "chat": []} for i in range(len(posts)) if len(crew_of(i)) > 1 and me in crew_of(i)}
    return dict(crews=mine, version=version, posts=posts, topics=topics, events=events, news=news(),
                edges={b if a == me else a: s for (a, b), s in edges.items() if me in (a, b)})


def friends(a: str, b: str) -> bool:
    return edges.get(tuple(sorted((a, b)))) == "friends"


def save_photo(data: str) -> str:
    if not data:
        return ""
    m = re.fullmatch(r"data:image/(png|jpeg|webp);base64,([a-zA-Z0-9+/]+=*)", data)
    check(m, "Use a PNG, JPEG or WebP image.")
    raw = base64.b64decode(m[2], validate=True)
    magic = {"png": raw[:8] == b"\x89PNG\r\n\x1a\n", "jpeg": raw[:3] == b"\xff\xd8\xff", "webp": raw[:4] == b"RIFF" and raw[8:12] == b"WEBP"}
    check(len(raw) <= 500_000 and magic[m[1]], "Use a PNG, JPEG or WebP image under 500 KB.")
    pid = hashlib.sha256(raw).hexdigest()[:32]
    with db:
        db.execute("INSERT OR IGNORE INTO photo VALUES(?,?,?)", (pid, "image/" + m[1], raw))
    return "/photo/" + pid


def index(a: dict, items: list) -> int:
    i = a.get("idx")
    check(type(i) is int and 0 <= i < len(items), "That item no longer exists.")
    return i


def process(me: str, a: dict, mail) -> None:
    """Apply one change. `mail(to, kind, data)` delivers a private note to one person."""
    global version
    op, who = a.get("op"), store.person(me)
    name = who["name"] or "Guest"

    if op in ("contact", "dm"):
        to = text(a, "to", 24)
        check(to != me and not store.blocked(me, to), "That person is not available.")
        check(db.execute("SELECT 1 FROM person WHERE id=?", (to,)).fetchone(), "That person is not available.")
        key = tuple(sorted((to, me)))
        if op == "dm":
            check(edges.get(key) == "friends", "Connect with this person first.")
            mail(to, "dm", text(a, "text", 400))
            return
        check(who["profile"], "Create your profile first.")
        if edges.get(key) == to:
            edges[key] = "friends"
        else:
            check(key not in edges, "You have already asked.")
            edges[key] = me
        with db:
            db.execute("INSERT INTO edge VALUES(?,?,?) ON CONFLICT(a,b) DO UPDATE SET state=excluded.state", (*key, edges[key]))
        mail(to, "contact", edges[key])
        version += 1
        return

    check(who["profile"], "Create your profile first.")
    if op == "publish":
        check(len(posts) < 200 and sum(p["by"] == me for p in posts) < 5, "You can show five projects.")
        p = {k: text(a, k, 180, k not in ("link", "needs")) for k in ("title", "ask", "desc", "link", "needs")}
        check(not p["link"] or re.fullmatch(r"https://[^\s\"'<>]+", p["link"]), "The link must start with https://")
        p.update(photo=save_photo(text(a, "photo", 670_000, False)), by=me, name=name, ratings={}, team={})
        posts.append(p)
        store.keep("post", len(posts) - 1, p)
        store.record("project", f"{name} launched {p['title']}: {p['desc']}", me)
    elif op == "topic":
        check(len(topics) < 300, "The studio board is full.")
        t = dict(by=me, name=name, question=text(a, "question"), answers=[])
        topics.append(t)
        store.keep("topic", len(topics) - 1, t)
        store.record("discussion", f"{name} asked in Founder Studio: {t['question']}", me)
    elif op == "reply":
        i = index(a, topics)
        t = topics[i]
        check(len(t["answers"]) < 80, "This discussion is full.")
        t["answers"].append(dict(by=me, name=name, text=text(a, "text")))
        store.keep("topic", i, t)
        store.record("answer", f"{name} answered a question in Founder Studio: {t['question']}", me)
        if t["by"] != me:
            mail(t["by"], "topic", i)
    elif op == "event":
        check(len(events) < 100, "The event wall is full.")
        e = {k: text(a, k) for k in ("title", "date", "needs")}
        date.fromisoformat(e["date"])
        events.append(dict(e, by=me, name=name))
        store.keep("event", len(events) - 1, events[-1])
        store.record("hackathon", f"{name} is hosting {e['title']}, deadline {e['date']}, looking for {e['needs']}", me)
    elif op in ("decide", "rate", "join"):
        i = index(a, posts)
        p, owner = posts[i], posts[i]["by"]
        if op == "decide":
            to = text(a, "to", 24)
            check(me == owner and p["team"].get(to, {}).get("status") == "pending" and a.get("status") in ("accepted", "declined"))
            p["team"][to]["status"] = a["status"]
            if a["status"] == "accepted":                      # a declined request stays private
                store.record("team", f"{p['team'][to]['name']} joined the team building {p['title']}", to)
            mail(to, "crew" if a["status"] == "accepted" else "project", i)
        else:
            check(me != owner and not store.blocked(me, owner), "You cannot do that on this project.")
            if op == "rate":
                check(me not in p["ratings"], "You have already reviewed this.")
                try:
                    stars = {k: int(a[k]) for k in ("u", "d", "o")}
                except (KeyError, TypeError, ValueError):
                    raise Refused("Give all three scores.")
                check(all(1 <= v <= 5 for v in stars.values()), "Scores go from 1 to 5.")
                p["ratings"][me] = dict(stars, note=text(a, "note"), name=name)
                store.record("review", f"{p['title']} received a review", me)      # the words stay on the project page
            else:
                check(me not in p["team"], "You have already asked.")
                p["team"][me] = dict(name=name, status="pending")
            mail(owner, "project", i)
        store.keep("post", i, p)
    elif op in ("crew-say", "crew-repo", "crew-github"):
        i = index(a, posts)
        members = crew_of(i)
        check(me in members and len(members) > 1, "This room is for the project's team.")
        c = crews.setdefault(i, {"repo": "", "github": {}, "chat": []})
        if op == "crew-say":
            line = dict(by=me, name=name, text=text(a, "text", 500), at=int(time.time() * 1000))
            c["chat"] = [*c["chat"][-199:], line]
            for to in members:
                if to != me and not store.blocked(me, to):
                    mail(to, "crew", i)
        elif op == "crew-repo":
            check(me == members[0], "Only the project's builder can set the repository.")
            url = text(a, "repo", 140, False).rstrip("/").removesuffix(".git")
            check(not url or re.fullmatch(r"https://github\.com/[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}", url),
                  "Paste a repository link like https://github.com/name/project")
            c["repo"] = url
        else:
            user = text(a, "github", 39).lstrip("@")
            check(re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})", user), "That is not a GitHub username.")
            c["github"][me] = user
        store.keep("crew", i, c)
    else:
        raise Refused("Unknown request.")
    version += 1
