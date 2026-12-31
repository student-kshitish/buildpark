// Proximity voice and private calls. Audio goes straight from browser to browser over WebRTC, through a TURN
// relay only when a direct path fails. The server passes set-up messages and never receives audio.
//
// Rules kept here:
//  - the microphone opens only after the person says yes, and never on page load
//  - nothing is sent to someone more than 15 metres away, or to anyone while muted, talking to an NPC or in a private call
//  - the farther side does not decide: we stop sending, instead of trusting them not to listen
export const CURVE = [[0, 1], [3, 1], [5, 0.8], [8, 0.5], [12, 0.2], [15, 0]];
export const HEAR = 15;
const NEAR = 18, FAR = 24, MAX_LINKS = 8;       // set up a link before it is audible, drop it well after

export function loudness(m) {
  if (!(m < HEAR)) return 0;
  for (let i = 1; i < CURVE.length; i++) {
    const [b, vb] = CURVE[i], [a, va] = CURVE[i - 1];
    if (m <= b) return va + ((vb - va) * (m - a)) / (b - a);
  }
  return 0;
}

export const canHear = () => !!(navigator.mediaDevices?.getUserMedia && window.RTCPeerConnection);

// ---------------------------------------------------------------- output
// Chrome cancels echo only for sound played by a media element, not by Web Audio. Without this loop, a person on
// speakers would hear themselves back. Sound leaves Web Audio, crosses a local connection and plays from an <audio>.
let ctx = null, master = null, ear = null;

export function audio() {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: "interactive" });
    master = ctx.createGain();
    const direct = () => master.connect(ctx.destination);
    if (navigator.userAgentData?.brands?.some((b) => b.brand === "Chromium")) loopback().catch(direct);
    else direct();
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}
async function loopback() {
  const out = ctx.createMediaStreamDestination();
  const a = new RTCPeerConnection(), b = new RTCPeerConnection();
  ear = new Audio();
  ear.autoplay = true;
  a.onicecandidate = (e) => e.candidate && b.addIceCandidate(e.candidate);
  b.onicecandidate = (e) => e.candidate && a.addIceCandidate(e.candidate);
  b.ontrack = (e) => ((ear.srcObject = e.streams[0]), ear.play().catch(() => {}));
  a.addTrack(out.stream.getAudioTracks()[0], out.stream);
  const stereo = (d) => ({ type: d.type, sdp: d.sdp.replace(/(a=fmtp:\d+ minptime=\d+[^\r\n]*)/g, "$1;stereo=1;sprop-stereo=1;maxaveragebitrate=128000") });
  const offer = await a.createOffer();
  await a.setLocalDescription(offer);
  await b.setRemoteDescription(stereo(offer));
  const answer = await b.createAnswer();
  await b.setLocalDescription(answer);
  await a.setRemoteDescription(stereo(answer));
  await new Promise((ok, no) => {
    const t = setTimeout(no, 4000);
    const seen = () => a.connectionState === "connected" && (clearTimeout(t), ok());
    a.onconnectionstatechange = seen;
    seen();
  });
  master.connect(out);
}
const glide = (param, v) => param.setTargetAtTime(v, ctx.currentTime, 0.06);

export function listenFrom([x, z], angle) {
  if (!ctx) return;
  const l = ctx.listener, set = { positionX: x, positionY: 1.6, positionZ: z, forwardX: -Math.sin(angle), forwardY: 0, forwardZ: -Math.cos(angle), upX: 0, upY: 1, upZ: 0 };
  if (l.positionX) for (const k in set) l[k].value = set[k];
  else (l.setPosition(x, 1.6, z), l.setOrientation(-Math.sin(angle), 0, -Math.cos(angle), 0, 1, 0));
}

// A sound with a place in the world. `mode` "near" follows the distance curve; "direct" is a phone call.
export function source(node) {
  const gain = ctx.createGain(), plain = ctx.createGain(), meter = ctx.createAnalyser();
  const pan = new PannerNode(ctx, { panningModel: "HRTF", distanceModel: "linear", rolloffFactor: 0 });
  gain.gain.value = plain.gain.value = 0;
  meter.fftSize = 512;
  node.connect(meter);
  node.connect(gain).connect(pan).connect(master);
  node.connect(plain).connect(master);
  const buf = new Float32Array(512);
  return {
    gain, plain, meter, pan,
    place([x, z], metres) {
      pan.positionX.value = x;
      pan.positionY.value = 1.6;
      pan.positionZ.value = z;
      glide(gain.gain, loudness(metres));
      glide(plain.gain, 0);
    },
    direct(on) { glide(gain.gain, 0); glide(plain.gain, on ? 1 : 0); },
    level() {
      meter.getFloatTimeDomainData(buf);
      let s = 0;
      for (const v of buf) s += v * v;
      return Math.sqrt(s / buf.length);
    },
    stop() { for (const n of [node, gain, plain, pan, meter]) n.disconnect(); },
  };
}

// ---------------------------------------------------------------- microphone
export const mic = { stream: null, track: null, meter: null, denied: false };

export async function openMic() {
  if (mic.track?.readyState === "live") return true;
  if (!canHear()) throw Error("Voice needs a secure (https) address and a browser with microphone support.");
  try {
    mic.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  } catch (e) {
    mic.denied = e.name === "NotAllowedError";
    throw Error(mic.denied ? "Microphone access is blocked. Allow it in your browser's address bar, then try again." : "No microphone was found.");
  }
  mic.track = mic.stream.getAudioTracks()[0];
  mic.track.onended = () => hooks.micLost?.();
  audio();
  const node = ctx.createMediaStreamSource(mic.stream);
  mic.node = node;
  mic.meter = ctx.createAnalyser();
  mic.meter.fftSize = 1024;
  node.connect(mic.meter);
  return true;
}
export function closeMic() {
  mic.node?.disconnect();
  if (mic.track) mic.track.onended = null;
  mic.stream?.getTracks().forEach((t) => t.stop());
  mic.stream = mic.track = mic.meter = mic.node = null;
}
const mbuf = new Float32Array(1024);
export function micLevel() {
  if (!mic.meter) return 0;
  mic.meter.getFloatTimeDomainData(mbuf);
  let s = 0;
  for (const v of mbuf) s += v * v;
  return Math.sqrt(s / mbuf.length);
}

// ---------------------------------------------------------------- links between people
let hooks = {};
let ice = null, iceUntil = 0;
const links = new Map();        // id -> {pc, sid, starter, sender, src, queue, tries}
export const voice = { on: false, muted: false, held: false, stage: false, call: null };
// voice.call = {id, name, state: "calling" | "ringing" | "active"}; held = the mic is being used to talk to an NPC

export function setup(h) { hooks = h; }

async function servers() {
  if (!ice || Date.now() > iceUntil) {
    const r = await hooks.post("/api/ice", {});
    ice = r.servers;
    iceUntil = Date.now() + (r.seconds - 600) * 1000;
  }
  return ice;
}
const inCall = (id) => voice.call?.state === "active" && (id === undefined || voice.call.id === id);

function maySend(id) {
  if (!mic.track || voice.muted || voice.held || hooks.silenced(id)) return false;
  if (inCall()) return inCall(id);
  const v = hooks.person(id);
  return voice.on && !voice.stage && !!v && v.voice !== "off" && !v.call && hooks.metres(v) < HEAR;
}

async function open(id, sid, starter) {
  drop(id, false);
  const link = { id, sid, starter, queue: [], since: Date.now(), sending: undefined, pc: null };
  links.set(id, link);
  const list = await servers();
  if (links.get(id) !== link) return null;
  audio();
  const pc = (link.pc = new RTCPeerConnection({ iceServers: list, bundlePolicy: "max-bundle", iceTransportPolicy: hooks.relayOnly() ? "relay" : "all" }));
  const tell = (kind, data) => links.get(id) === link && hooks.send({ t: "signal", to: id, kind, data: { sid, ...data } });
  pc.onicecandidate = (e) => e.candidate && tell("ice", { ice: e.candidate.toJSON() });
  pc.ontrack = (e) => {
    const stream = new MediaStream([e.track]);
    link.tag = new Audio();                    // Chrome feeds Web Audio from a remote stream only while an element holds it
    link.tag.muted = true;
    link.tag.srcObject = stream;
    link.tag.play().catch(() => {});
    link.src?.stop();
    link.src = source(ctx.createMediaStreamSource(stream));
    route();
  };
  pc.onconnectionstatechange = () => {
    if (links.get(id) !== link) return;
    if (pc.connectionState === "connected") link.ok = true;
    if (pc.connectionState === "failed") {
      // The side that started tries again with a fresh link; a relay, if there is one, gets another chance.
      const again = starter && (link.tries = (failures.get(id) || 0) + 1) <= 4;
      drop(id);
      failures.set(id, link.tries || 0);
      if (!again && starter) hooks.failed?.(id);
      wait.set(id, Date.now() + 2500 * (link.tries || 1));
    }
    hooks.changed?.();
  };
  link.tell = tell;
  return link;
}
const failures = new Map(), wait = new Map();

async function begin(id) {
  const sid = crypto.randomUUID().slice(0, 12), link = await open(id, sid, true);
  if (!link) return;
  link.sender = link.pc.addTransceiver("audio", { direction: "sendrecv" }).sender;
  await link.pc.setLocalDescription(await link.pc.createOffer());
  link.tell("offer", { sdp: link.pc.localDescription.sdp });
  route();
}

export async function signal({ from, kind, data }) {
  try {
    let link = links.get(from);
    if (kind === "offer") {
      if (!mic.track || (!inCall(from) && !(voice.on && !voice.stage && !inCall()))) return;    // no consent, no link
      if (hooks.silenced(from) === "blocked") return;
      link = await open(from, data.sid, false);
      if (!link) return;
      await link.pc.setRemoteDescription({ type: "offer", sdp: data.sdp });
      const tr = link.pc.getTransceivers()[0];
      tr.direction = "sendrecv";
      link.sender = tr.sender;
      await link.pc.setLocalDescription(await link.pc.createAnswer());
      link.tell("answer", { sdp: link.pc.localDescription.sdp });
    } else if (!link || link.sid !== data?.sid) return;
    else if (kind === "answer") await link.pc.setRemoteDescription({ type: "answer", sdp: data.sdp });
    else if (kind === "bye") return drop(from, false);
    else if (kind === "ice") {
      if (link.pc?.remoteDescription) await link.pc.addIceCandidate(data.ice);
      else link.queue.push(data.ice);
      return;
    }
    for (const c of link.queue.splice(0)) await link.pc.addIceCandidate(c);
    route();
  } catch (e) {
    console.warn("voice link failed", e);
    drop(from);
    wait.set(from, Date.now() + 4000);
  }
}

export function drop(id, tell = true) {
  const link = links.get(id);
  if (!link) return;
  if (tell) link.tell?.("bye", {});
  links.delete(id);
  link.src?.stop();
  if (link.tag) link.tag.srcObject = null;
  if (link.pc) {
    link.pc.onconnectionstatechange = null;
    link.pc.close();
  }
}

// Who gets our microphone, and how loud each person is. Runs several times a second.
export function route() {
  if (!ctx) return;
  listenFrom(hooks.me(), hooks.angle());
  for (const [id, link] of links) {
    const v = hooks.person(id), send = maySend(id);
    if (link.sender && link.sending !== send) {
      link.sending = send;
      link.sender.replaceTrack(send ? mic.track : null).catch(() => (link.sending = undefined));
    }
    if (!link.src) continue;
    const quiet = hooks.silenced(id);
    if (inCall()) link.src.direct(inCall(id) && !quiet);
    else link.src.place(v ? [v.x, v.z] : [0, 0], quiet || !v || v.call || !voice.on || voice.stage ? Infinity : hooks.metres(v));
  }
}

let busy = false;
export async function tick() {
  if (busy) return;
  busy = true;
  try {
    const want = new Set();
    if (inCall()) want.add(voice.call.id);
    else if (voice.on && !voice.stage && mic.track)
      hooks.people()
        .filter((v) => v.voice !== "off" && !v.call && hooks.silenced(v.id) !== "blocked")
        .map((v) => [hooks.metres(v), v.id])
        .filter(([m, id]) => m < (links.has(id) ? FAR : NEAR))
        .sort((a, b) => a[0] - b[0])
        .slice(0, MAX_LINKS)
        .forEach(([, id]) => want.add(id));
    for (const [id, link] of links) {
      const v = hooks.person(id);
      const stay = want.has(id) || (!inCall() && voice.on && !voice.stage && v && v.voice !== "off" && !v.call && hooks.metres(v) < FAR);
      if (!stay) drop(id);
      else if (link.starter && !link.ok && Date.now() - link.since > 15000) (drop(id), wait.set(id, Date.now() + 3000));
    }
    for (const id of want)
      if (!links.has(id) && hooks.myId < id && !(wait.get(id) > Date.now())) await begin(id).catch((e) => (console.warn(e), drop(id), wait.set(id, Date.now() + 4000)));
    route();
  } finally {
    busy = false;
  }
}

export function speakingNow() {
  const out = new Set();
  for (const [id, l] of links) if (l.src && (l.src.gain.gain.value > 0.02 || l.src.plain.gain.value > 0.02) && l.src.level() > 0.012) out.add(id);
  return out;
}
export const linkState = (id) => links.get(id)?.pc?.connectionState || "none";
export const linkCount = () => [...links.values()].filter((l) => l.pc?.connectionState === "connected").length;
export function levels() {                      // for tests: what each person sounds like after distance and direction
  return Object.fromEntries([...links].map(([id, l]) => [id, { state: l.pc?.connectionState, sending: l.sending, near: l.src?.gain.gain.value, call: l.src?.plain.gain.value, raw: l.src?.level() }]));
}
export function dropAll() { for (const id of [...links.keys()]) drop(id); }
