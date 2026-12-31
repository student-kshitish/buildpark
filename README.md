# BuildPark V6: live voice and talking NPCs

Your BuildPark world, with a server that can go online. Built from V5's source; V5 itself is unchanged.

## Run it

1. Install Python 3.11 or newer.
2. Windows: double-click `Start-Windows.cmd`. Mac or Linux: `./start.sh`. It asks for your Groq key once, then opens the park.
3. To try two players on one computer, open http://localhost:8000/?guest in a second tab.
4. To change the key later, edit the `.env` file and restart.

Browsers allow the microphone only on `localhost` or an `https` address.

## Put it online

On Railway: New Project, GitHub repo, pick this one, add the variable `LLM_API_KEY` with your Groq key, attach a volume at `/data`, then Generate Domain.

It is one container with one process and one database file: build the `Dockerfile` on any host that supports WebSockets, gives you
https, and lets you attach a disk at `/data`. Run **one instance with one worker**. Set the values from `.env.example` in the host's
settings. Without a disk, projects and profiles are lost on each restart.

To play with people on other devices from your own computer, double-click `Play-Together-Windows.cmd` (Mac or Linux: install cloudflared, then `./start.sh share`). It prints a temporary https link. Anyone with the link can enter while the window is open, and the link changes each time.

## Voice

| Distance | 1 m | 3 m | 5 m | 8 m | 12 m | 15 m and beyond |
|---|---|---|---|---|---|---|
| Volume | 100% | 100% | 80% | 50% | 20% | silent |

- The microphone opens only when a person presses the button. Both people must have voice on, be in the same place, and not have blocked each other. The server checks this itself before it passes any set-up message.
- Beyond 15 metres the sender's browser stops sending, so the rule does not depend on the listener.
- Audio goes browser to browser. The server never receives it. A TURN relay carries it, still encrypted, when no direct path exists.
- A private call silences you for everyone else, at any distance. It needs an answer.
- Each person connects to at most 8 others. For bigger groups, the Community Hall and Workshop Hall offer a LiveKit discussion, which appears when `LIVEKIT_*` is set.

## NPCs

`server/cast.py` holds the characters: 20 public NPCs, plus Nova. Edit names and personalities there, then run `web/make.py`.

```
visitor speaks -> speech to text -> prompt = personality + public memory + place + last 24 hours -> model -> voice at the NPC's position
```

- **Shared:** identity, what they are doing (listening, speaking), remarks over their heads, the square officer's position, and the public record.
- **Public record** (`public_event`): launches, reviews (not their words), questions, answers, hackathons, people who joined a team. The list of kinds is closed in `server/store.py`.
- **Never shared:** direct messages, calls, connections, declined requests, Nova's note, and what anyone says to an NPC. A visitor's talk is kept in memory for 30 minutes so the NPC can follow it, and is never written to disk. It does go to the AI provider you set.
- Buttons under a reply are chosen by the server from place and project names, never by the model.

## Check it

```
pip install -r requirements-dev.txt
python -m pytest tests          # server rules and privacy
python evals/run.py --plain     # NPC answers without a model
python evals/run.py             # NPC answers with your model: run before changing a model or prompt
```

## Change the world

`web/main.js` is V5's file with the live connection, voice and NPC parts added. `web/voice.js` and `web/npc.js` are new.
After a change: `cd web && npm ci && python3 make.py`. This also writes `web/dist/BuildPark-solo.html`, which opens offline without voice.

Map data © OpenStreetMap contributors (ODbL). Keep the credit line shown in the mapped districts.

## Known limits

- A player is a random id kept in the browser. There is no email or LinkedIn sign-in yet, so clearing the browser loses the player.
- Outside Founder Square, officers and riders walk separately in each person's browser. Who they are and what they know is still shared.
- Browser speech recognition is used when `STT_MODEL` is empty. It works in Chrome and Edge, not in Firefox.
- Direction is clearest with headphones.

## License

The code is MIT licensed: see `LICENSE`. Two parts keep their own terms:

- `web/districts.json` is map data © OpenStreetMap contributors, under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Keep the credit visible in the park.
- `web/NotoSansKannada-Bold.ttf` has its own font license in `web/FONT-LICENSE.txt`.
