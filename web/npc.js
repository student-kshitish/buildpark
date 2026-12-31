// Spoken conversations with NPCs. The words go to the park server, which answers as that NPC, sentence by sentence.
// Ears: the server's speech recognition when it is set up, else the browser's own, else typing.
// Voice: the server's voice, placed in the world where the NPC stands, else the browser's own voice.
import { audio, source, openMic, closeMic, mic, micLevel, voice, loudness, route, canHear } from "./voice.js";

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let hooks = {}, talk = null;
export const current = () => talk;
export function setup(h) { hooks = h; }

const LANGS = [[/[\u0C80-\u0CFF]/, "kn-IN"], [/[\u0900-\u097F]/, "hi-IN"], [/[\u0B80-\u0BFF]/, "ta-IN"], [/[\u0C00-\u0C7F]/, "te-IN"], [/[\u3040-\u30FF]/, "ja-JP"]];
const langOf = (s) => LANGS.find(([r]) => r.test(s))?.[1] || "en-IN";
export const ears = () => (hooks.web?.hears() ? "web" : hooks.server().ears && canHear() && window.MediaRecorder ? "server" : Recognition ? "browser" : "none");

export function begin(npc) {
  if (talk?.npc.id === npc.id) return;
  end();
  talk = { npc, doing: "idle", heard: "", said: "", links: [], hands: false, turn: 0, queue: [], playing: false };
  const t = talk;
  hooks.draw(t);
  hooks.tell(npc.id, "here");                     // the NPC stays with you, for everyone, until you leave
  hooks.hello(npc).then((h) => {
    if (talk !== t || t.turn) return;
    t.said = h.text;
    t.queue.push(h);
    play(t);
  }, () => {});
}

export function end() {
  if (!talk) return;
  const t = talk;
  talk = null;
  hush(t);
  t.stopListening?.(false);
  release();
  hooks.tell(t.npc.id, null);
  hooks.draw(null);
}
function release() {
  voice.held = false;
  if (!voice.on && !voice.call) closeMic();
  route();
}
function become(t, doing) {
  if (talk !== t || t.doing === doing) return;
  t.doing = doing;
  hooks.tell(t.npc.id, doing === "idle" ? "here" : doing);
  hooks.draw(t);
}

// ---------------------------------------------------------------- listening
export async function listen() {
  const t = talk;
  if (!t || voice.call) return;
  if (t.doing === "listening") return (t.hands = false), t.stopListening?.(true);
  hush(t);                                        // tapping while the NPC speaks interrupts it
  t.hands = true;
  t.turn++;
  const how = ears();
  if (how === "none") return hooks.say("This browser cannot turn speech into text. Type your message instead.");
  voice.held = true;                              // people nearby stop hearing you while you talk to an NPC
  route();
  try {
    const text = how === "web" ? await listenWeb(t) : how === "server" ? await record(t) : await recognise(t);
    if (talk !== t) return;
    release();
    if (text === null) return become(t, "idle");
    if (!text) return (t.hands = false), hooks.say("I didn't catch that. Tap the microphone and try again."), become(t, "idle");
    await ask(text);
  } catch (e) {
    if (talk !== t) return;
    t.hands = false;
    release();
    become(t, "idle");
    hooks.say(e.message);
  }
}

async function record(t) {
  await openMic();
  if (talk !== t) return null;
  become(t, "listening");
  const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(mic.stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : {}), parts = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const heard = await new Promise((done) => {
    let floor = 0.006, loud = 0, last = 0;
    const from = performance.now();
    const poll = setInterval(() => {
      const v = micLevel(), now = performance.now();
      if (v > Math.max(0.014, floor * 2.8)) (loud += 50), (last = now);
      else if (!loud) floor += (v - floor) * 0.1;
      if ((loud > 200 && now - last > 900) || now - from > 15000) stop(loud > 200);
      else if (loud <= 200 && now - from > 8000) stop(false);
    }, 50);
    function stop(ok) {
      clearInterval(poll);
      t.stopListening = null;
      rec.onstop = () => done(ok);
      rec.state === "inactive" ? done(ok) : rec.stop();
    }
    t.stopListening = (use) => stop(use && loud > 100);
    rec.start(250);
  });
  if (talk !== t || !heard) return null;
  become(t, "thinking");
  return (await hooks.hear(t.npc.id, new Blob(parts, { type: rec.mimeType.split(";")[0] }))).text;
}

function listenWeb(t) {
  t.hands = false;                                // each turn needs its own click here
  t.stopListening = () => hooks.web.stopListening();
  const words = hooks.web.listen((text) => ((t.heard = text), hooks.draw(t)));
  become(t, "listening");
  return words.finally(() => (t.stopListening = null));
}

function recognise(t) {
  become(t, "listening");
  return new Promise((ok, no) => {
    const r = new Recognition();
    let text = "", over = false;
    r.lang = navigator.language || "en-IN";
    r.interimResults = true;
    r.onresult = (e) => {
      text = [...e.results].map((x) => x[0].transcript).join(" ").trim();
      t.heard = text;
      hooks.draw(t);
    };
    r.onerror = (e) => {
      if (over || ["no-speech", "aborted"].includes(e.error)) return;
      over = true;
      no(Error(e.error === "not-allowed" ? "Microphone access is blocked. Allow it in your browser's address bar, or type." : "Speech recognition is not available here. Type your message instead."));
    };
    r.onend = () => {
      t.stopListening = null;
      if (!over) ok(text ? text.slice(0, 500) : null);
    };
    t.stopListening = (use) => (use ? r.stop() : r.abort());
    r.start();
  });
}

// ---------------------------------------------------------------- asking and speaking
export async function ask(text) {
  const t = talk;
  if (!t || !text.trim()) return;
  hush(t);
  t.stopListening?.(false);
  const turn = ++t.turn;
  Object.assign(t, { heard: text, said: "", links: [], finished: false });
  become(t, "thinking");
  hooks.draw(t);
  try {
    for await (const line of hooks.reply(t.npc, text)) {
      if (talk !== t || t.turn !== turn) return;
      if (line.end) t.links = line.links || [];
      else {
        t.said += (t.said ? " " : "") + line.text;
        t.queue.push(line);
        play(t);
      }
      hooks.draw(t);
    }
  } catch (e) {
    if (talk !== t || t.turn !== turn) return;
    t.said ||= e.message || "Sorry, I lost my train of thought. Try again.";
    t.hands = false;
  }
  t.finished = true;
  if (!t.playing) after(t);
}
function after(t) {
  if (talk !== t || !t.finished || t.queue.length) return;
  become(t, "idle");
  hooks.draw(t);
  if (t.hands) setTimeout(() => talk === t && t.doing === "idle" && t.hands && listen(), 250);
}

async function play(t) {
  if (t.playing) return;
  t.playing = true;
  const turn = t.turn;
  while (t.queue.length && talk === t && t.turn === turn) {
    const line = t.queue.shift();
    become(t, "speaking");
    try {
      if (!hooks.muted()) await (line.audio ? clip(t, line.audio) : hooks.web?.speaks() ? webVoice(t, line.text) : browserVoice(t, line.text));
    } catch (e) {
      console.warn("npc voice", e);
    }
  }
  if (t.turn !== turn) return;
  t.playing = false;
  if (!t.finished && talk === t && t.turn === 0) return become(t, "idle");
  after(t);
}

async function webVoice(t, text) {
  t.cut = () => hooks.web.hush();
  await hooks.web.speak(t.npc, text);
  t.cut = null;
}

async function clip(t, b64) {
  const ctx = audio(), raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const node = ctx.createBufferSource();
  node.buffer = await ctx.decodeAudioData(raw.buffer);
  const src = source(node);
  const put = () => src.place(hooks.where(t.npc), hooks.metres(t.npc));
  put();
  const follow = setInterval(put, 100);
  await new Promise((done) => {
    node.onended = done;
    t.cut = () => (node.stop(), done());
    node.start();
  });
  t.cut = null;
  clearInterval(follow);
  src.stop();
}

function browserVoice(t, text) {
  if (!window.speechSynthesis) return;
  return new Promise((done) => {
    const u = new SpeechSynthesisUtterance(text), lang = langOf(text), all = speechSynthesis.getVoices();
    // The neural voices in Edge and Chrome sound far better than the ones built into Windows, so use only the best kind present.
    const rank = (v) => (/natural|neural|premium|enhanced|siri/i.test(v.name) ? 3 : /google|online/i.test(v.name) ? 2 : v.localService ? 0 : 1);
    const same = all.filter((v) => v.lang.startsWith(lang.slice(0, 2)) && !/multilingual/i.test(v.name)), best = Math.max(0, ...same.map(rank));
    const top = same.filter((v) => rank(v) === best), local = top.filter((v) => v.lang.replace("_", "-") === lang);
    const pool = local.length > 1 ? local : top;
    if (pool.length) u.voice = pool[[...t.npc.id].reduce((a, c) => a + c.charCodeAt(0), 0) % pool.length];
    u.lang = u.voice?.lang || lang;
    u.pitch = best > 1 ? 1 : t.npc.pitch || 1;                     // shifting a neural voice makes it sound like a machine
    u.rate = best > 1 ? Math.min(1.08, Math.max(0.95, t.npc.rate || 1)) : t.npc.rate || 1;
    u.volume = Math.max(0.05, loudness(hooks.metres(t.npc)));
    const guard = setTimeout(finish, 2500 + text.length * 110);     // some browsers never report the end
    function finish() { clearTimeout(guard); t.cut = null; done(); }
    u.onend = u.onerror = finish;
    t.cut = () => (speechSynthesis.cancel(), finish());
    speechSynthesis.speak(u);
  });
}

function hush(t) {
  t.queue.length = 0;
  t.playing = false;
  t.finished = false;
  t.turn++;
  const cut = t.cut;
  t.cut = null;
  cut?.();
}

if (window.speechSynthesis) speechSynthesis.getVoices();             // asks the browser to load its list before the first talk
