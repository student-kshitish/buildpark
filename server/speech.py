"""The model, the ears and the voice. Any OpenAI-compatible provider. Nothing here is stored or logged."""
import json
import logging
import os
import re
import time

import httpx

log = logging.getLogger("buildpark.speech")
SENTENCE = re.compile(r"(.{12,}?[.!?।]+[\"')]?)(\s+|$)", re.S)


# With only a Groq key set, as on a fresh host, these fill the rest. Any value you set yourself wins, even an empty one.
GROQ = {
    "LLM_BASE_URL": "https://api.groq.com/openai/v1",
    "LLM_MODEL": "openai/gpt-oss-120b,openai/gpt-oss-20b",
    "LLM_EXTRA": '{"reasoning_effort":"low"}',
    "STT_MODEL": "whisper-large-v3-turbo,whisper-large-v3",
    "TTS_MODEL": "canopylabs/orpheus-v1-english",
}


def _env(key: str) -> str:
    groq = os.getenv("LLM_API_KEY", "").strip().startswith("gsk_") and os.getenv("LLM_BASE_URL") in (None, GROQ["LLM_BASE_URL"])
    return os.getenv(key, GROQ.get(key, "") if groq else "").strip()


def _provider(kind: str) -> tuple[str, dict, str]:
    """LLM_*, STT_* or TTS_*. Speech falls back to the LLM's address and key, so one provider needs one key."""
    base = _env(f"{kind}_BASE_URL") or _env("LLM_BASE_URL")
    key = _env(f"{kind}_API_KEY") or _env("LLM_API_KEY")
    return base.rstrip("/"), ({"Authorization": f"Bearer {key}"} if key else {}), _env(f"{kind}_MODEL")


def _models(kind: str) -> list[str]:
    """LLM_MODEL, STT_MODEL and TTS_MODEL may list several, best first. Providers often count limits per model,
    so when one is used up the next takes over."""
    base, _, names = _provider(kind)
    return [m.strip() for m in names.split(",") if m.strip() and time.monotonic() > _resting.get((kind, m.strip()), 0)] if base else []


def ready(kind: str) -> bool:
    return bool(_models(kind))


_resting: dict[tuple[str, str], float] = {}         # after a refusal, leave a model alone for a while instead of failing every turn


def _failed(kind: str, model: str, e: Exception) -> None:
    seconds, why = 10.0, type(e).__name__
    if isinstance(e, httpx.HTTPStatusError):
        r = e.response
        why = str(r.status_code)
        if r.is_closed and r.is_stream_consumed:
            why += " " + r.text[:300]                 # the provider's reason, such as terms that need accepting
        seconds = 300.0 if r.status_code in (400, 401, 402, 403, 404) else 10.0
        if r.status_code == 429:
            try:
                seconds = min(3600.0, max(5.0, float(r.headers.get("retry-after", 60))))
            except ValueError:
                seconds = 60.0
    log.warning("%s model %s failed, resting it for %.0f s: %s", kind, model, seconds, why)
    _resting[kind, model] = time.monotonic() + seconds


async def think(messages: list[dict]):
    """Yield the reply a sentence at a time, from the first model that answers. Raises when none does."""
    for model in _models("LLM"):
        spoke = False
        try:
            async for sentence in _think(model, messages):
                spoke = True
                yield sentence
            if spoke:
                return
        except (httpx.HTTPError, ValueError) as e:
            _failed("LLM", model, e)
            if spoke:                                 # half an answer is out already: do not start a second one
                return
    raise RuntimeError("model unavailable")


async def _think(model: str, messages: list[dict]):
    base, headers, _ = _provider("LLM")
    body = {"model": model, "stream": True, "messages": messages, "max_tokens": int(_env("LLM_MAX_TOKENS") or 500)}
    body |= json.loads(_env("LLM_EXTRA") or "{}")
    buf = ""
    async with httpx.AsyncClient(timeout=httpx.Timeout(30, connect=6)) as http:
        async with http.stream("POST", base + "/chat/completions", json=body, headers=headers) as r:
            if r.is_error:
                await r.aread()
            r.raise_for_status()
            async for line in r.aiter_lines():
                if not line.startswith("data:") or line.strip() == "data: [DONE]":
                    continue
                try:
                    choices = json.loads(line[5:]).get("choices") or []
                except ValueError:
                    continue
                buf += (choices[0].get("delta", {}).get("content") or "") if choices else ""
                while (m := SENTENCE.match(buf)) and m.end() < len(buf):
                    yield m[1].strip()
                    buf = buf[m.end():]
    if buf.strip():
        yield buf.strip()


async def hear(audio: bytes, mime: str) -> str:
    base, headers, _ = _provider("STT")
    ext = {"audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4", "audio/wav": "wav"}[mime]
    for model in _models("STT"):
        data = {"model": model, "response_format": "json"} | ({"language": _env("STT_LANGUAGE")} if _env("STT_LANGUAGE") else {})
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(20, connect=6)) as http:
                r = await http.post(base + "/audio/transcriptions", headers=headers, data=data, files={"file": ("speech." + ext, audio, mime)})
            if r.status_code == 400:                  # a bad recording is not the model's fault
                log.warning("STT could not read a recording: %s", r.text[:200])
                return ""
            r.raise_for_status()
            return str(r.json().get("text", "")).strip()[:500]
        except (httpx.HTTPError, ValueError) as e:
            _failed("STT", model, e)
    raise RuntimeError("speech recognition unavailable")


_greetings: dict[tuple[str, str], bytes] = {}       # the NPCs' fixed opening lines, so repeats do not use up the voice limit


async def greet(line: str, voice: str) -> bytes | None:
    clip = await say(line, voice)
    if clip:
        _greetings[voice, line] = clip
    return clip


async def say(sentence: str, voice: str) -> bytes | None:
    """WAV or MP3 bytes, or None when the browser should speak instead."""
    if re.search(r"[^\x00-\u024F\u2000-\u20CF]", sentence):     # the server voice speaks Latin-script text only
        return None
    base, headers, _ = _provider("TTS")
    if len(sentence) > int(_env("TTS_MAX_CHARS") or 200):
        return None
    if (voice, sentence) in _greetings:
        return _greetings[voice, sentence]
    for model in _models("TTS"):
        body = {"model": model, "voice": _env("TTS_VOICE") or voice, "input": sentence, "response_format": _env("TTS_FORMAT") or "wav"}
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(15, connect=5)) as http:
                r = await http.post(base + "/audio/speech", headers=headers, json=body)
            r.raise_for_status()
            return r.content if len(r.content) < 3_000_000 else None
        except httpx.HTTPError as e:
            _failed("TTS", model, e)
    return None
