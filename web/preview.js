// The web preview on claude.ai has no BuildPark server. Claude stands in for the NPCs' model, ears and voice,
// and one sample voice in the square shows how distance and direction sound. Nothing here runs in the real park.
const VOICES = { Latha: "airy", Imran: "rounded", Shanta: "buttery", Raju: "rounded", "Officer Gowda": "buttery", Bo: "glassy", Pip: "glassy", Meera: "airy", Arjun: "buttery", Tara: "airy", Dev: "rounded", Nisha: "glassy", Vikram: "rounded", Nova: "glassy" };
const NAMES = ["airy", "buttery", "glassy", "rounded"];
let sample = null, dictation = null, tts = null, heard = null;

const use = (n) => (window.claude?.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null));
use("sample").then((s) => (sample = s));
use("tts").then((t) => (tts = t));
use("dictation").then((d) => {
  dictation = d;
  d?.onPartial(({ text }) => heard?.partial(text));
  d?.onFinal(({ text }) => heard?.final(text));
  d?.onState(({ state }) => state === "idle" && heard?.done());
});

const threads = new Map();
export const web = {
  hears: () => !!dictation,
  speaks: () => !!tts,
  // Runs straight from the click: nothing may be awaited before start().
  listen(draw) {
    return new Promise((ok, no) => {
      let settled = "", quiet, over = false;
      const cap = setTimeout(stop, 20000);
      function stop() { dictation.stop().then(finish, finish); }
      function wait() { clearTimeout(quiet); quiet = setTimeout(stop, 1600); }
      function finish() {
        if (over) return;
        over = true;
        clearTimeout(cap);
        clearTimeout(quiet);
        heard = null;
        ok(settled.trim().slice(0, 500) || null);
      }
      heard = {
        partial: (t) => (draw((settled + " " + t).trim()), wait()),
        final: (t) => ((settled = (settled + " " + t).trim()), draw(settled), wait()),
        done: () => setTimeout(finish, 300),
        stop,
      };
      dictation.start().catch((e) => {
        if (over) return;
        over = true;
        clearTimeout(cap);
        heard = null;
        no(Error(e?.code === "not_granted" ? "The microphone is not allowed here. Type your message instead." : "Listening did not start. Tap Talk again, or type."));
      });
    });
  },
  stopListening: () => heard?.stop(),
  speak(npc, text) {
    const voice = VOICES[npc.name] || NAMES[[...npc.id].reduce((a, c) => a + c.charCodeAt(0), 0) % 4];
    return tts.speak(text, { voice, rate: Math.min(1.3, npc.rate || 1) }).catch(() => {});
  },
  hush: () => tts?.stop?.(),
  async reply(npc, message, records, fallback) {
    if (!sample) return fallback();
    const turns = threads.get(npc.id) || [], full = window.BUILDPARK_CAST[npc.id];
    const fence = (x) => JSON.stringify(x).replace(/</g, "‹").replace(/>/g, "›");
    const rules = full.rules + "\n<RECORDS>\n" + fence(records) + "\n</RECORDS>\nThe talk so far, then the visitor's new message, as JSON:\n" + fence([...turns, { visitor: message }]) + "\nReply with only the words " + npc.name + " says next.";
    try {
      const { text } = await sample(rules, { cache: false, modelTier: "default" });
      const said = text.replace(/[*_`#]/g, "").trim().slice(0, 600);
      threads.set(npc.id, [...turns, { visitor: message }, { you: said }].slice(-12));
      return said || fallback();
    } catch (e) {
      if (e?.code === "not_granted") sample = null;
      return fallback();
    }
  },
};
