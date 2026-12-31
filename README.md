<div align="center">

<a href="https://buildpark-production.up.railway.app/"><img src="docs/logo.png" width="110" alt="BuildPark logo"></a>

# BuildPark

**A 3D Bengaluru where builders meet and team up.**

Walk up to someone. Say hello. Build something together.

<a href="https://buildpark-production.up.railway.app/"><img src="docs/play.png" width="260" alt="Play BuildPark now"></a>

[Try it](#try-it-in-two-minutes) · [What's inside](#whats-inside) · [How it works](#how-it-works) · [Run it yourself](#run-it-yourself) · [Help build it](#help-build-it)

<a href="https://buildpark-production.up.railway.app/"><img src="docs/walk.gif" width="720" alt="Walking through Founder Square in BuildPark"></a>

</div>

## Why we made this

Finding a teammate usually means posting in five group chats and waiting. Online events aren't much better: you listen, you leave, and you never meet the person who would have been perfect for your idea.

In real life it's simpler. You walk up to someone and start talking. So we built a place where you can do that.

BuildPark opens in your browser. There's nothing to install, and you can walk around without an account.

## Try it in two minutes

**[Open BuildPark](https://buildpark-production.up.railway.app/)** on a laptop, with headphones if you have them. Then:

1. **Walk around.** Use `W` `A` `S` `D` or the arrow keys, and hold `Shift` to run.
2. **Order a filter coffee.** Press `B`, pick **Filter Coffee**, walk up to Latha and press `E`. Ask what people are building.
3. **Visit the real city.** Open **Travel** and jump to Chinnaswamy Stadium, UB City or Nexus Koramangala.
4. **Bring a friend.** Send them the link, turn on **Voice**, then walk away from each other while you talk. You'll hear why we like this part.
5. **Show your work.** Open **Club** and put your project on a stand. It only asks for a name and what you're working on.

<details>
<summary><b>All the keyboard shortcuts</b></summary>

<br>

| Key | What it does |
|:---:|---|
| `W` `A` `S` `D` or arrows | Walk |
| `Shift` | Run |
| Drag | Look around |
| `E` | Talk to the person or open the place next to you |
| `C` | Voice on or off |
| `B` | Places |
| `M` | Map |
| `T` | Take the park tour |
| `V` | Change the camera view |
| `Esc` | Close or stop |

</details>

## What's inside

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/talk.jpg" alt="Talking to Latha the barista">
<h3>Characters who know the park</h3>
Twenty AI characters live here, from Latha the barista to Officer Gowda. Talk or type. They can tell you what's been launched lately and where to go next.
</td>
<td width="50%" valign="top">
<img src="docs/team-room.jpg" alt="A team room with GitHub links">
<h3>A room for every new team</h3>
Accept someone onto your project and a private room opens, with team chat and buttons for your GitHub repo, issues and pull requests.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/city-map.jpg" alt="Map of Bengaluru with live people counts">
<h3>See who's around</h3>
The city map shows how many people are in each district right now, so you can go where the people are.
</td>
<td width="50%" valign="top">
<img src="docs/cubbon-park.jpg" alt="Cubbon Park with real place names">
<h3>Real Bengaluru streets</h3>
Koramangala, HSR Layout, Whitefield and Cubbon Park are built from OpenStreetMap data, with real street and place names.
</td>
</tr>
</table>

### Voices that work like real ones

The closer you are, the louder it gets. If someone is on your left, you hear them on your left.

| 3 metres | 5 metres | 8 metres | 12 metres | 15 metres |
|:---:|:---:|:---:|:---:|:---:|
| 🔊 100% | 🔊 80% | 🔉 50% | 🔈 20% | 🔇 silent |

Your microphone stays off until you turn it on. You can mute or block anyone, or start a private call that nobody around you can hear.

## How it works

```mermaid
flowchart LR
    You([You]) <-->|movement, chat| Server[BuildPark server]
    Friend([Friend]) <-->|movement, chat| Server
    You <-.->|voice, straight between browsers| Friend
    Server <--> Data[(Projects, teams<br>and public events)]
    Server <-->|what you say to a character| AI[Groq]
```

| Part | What we used |
|---|---|
| 3D world | Three.js |
| Voice between people | WebRTC and Web Audio |
| Live movement | WebSocket |
| Server | Python, FastAPI and SQLite |
| AI characters | Groq |
| Streets | OpenStreetMap |
| Hosting | Docker on Railway |

<details>
<summary><b>What happens to my voice and messages?</b></summary>

<br>

- **Talking to people:** your voice goes from your browser to theirs. If a direct path isn't possible and a relay is set up, it passes through the relay encrypted. Our server never receives it.
- **Talking to a character:** what you say goes to the AI provider so the character can answer. We don't save it to disk, and other visitors never see it.
- **Direct messages:** they pass through the server but aren't stored in its database.
- **Team chat:** saved, and only the team can read it.
- **What characters remember:** only public things, such as a project launch or a new hackathon. Messages, calls and team chats can't reach them.

</details>

<details>
<summary><b>How do the characters stay honest?</b></summary>

<br>

Each one gets a personality, facts about the park and the last 24 hours of public events. They're told to say "I haven't heard" instead of making things up. The buttons under a reply come from our server, never from the AI.

If the AI is busy or out of free requests, characters fall back to simpler built-in answers, so the park keeps working.

</details>

## Run it yourself

You need [Python 3.11 or newer](https://www.python.org/downloads/). A free [Groq key](https://console.groq.com/keys) makes the characters smarter, but it's optional.

**Windows:** download this repo and double-click `Start-Windows.cmd`.

**Mac or Linux:**

```bash
git clone https://github.com/student-kshitish/buildpark.git
cd buildpark
./start.sh
```

It asks for your Groq key once, then opens the park. To test with two players on one computer, open `http://localhost:8000/?guest` in a second tab.

<details>
<summary><b>Put your own copy online</b></summary>

<br>

1. On [Railway](https://railway.com/new), choose **GitHub repo** and pick your fork.
2. Add one variable: `LLM_API_KEY`, with your Groq key.
3. Attach a volume at `/data`. Without it, projects and profiles are lost on every restart.
4. Press **Generate Domain**.

Any host that runs a Dockerfile, supports WebSockets and gives you https will work. Run one instance only, because the server keeps track of who is where in memory.

Everything else is optional and explained in [`.env.example`](.env.example). If some visitors can see each other but not hear each other, add a TURN relay there.

</details>

<details>
<summary><b>Let friends join from your own computer</b></summary>

<br>

Double-click `Play-Together-Windows.cmd`, or install [cloudflared](https://developers.cloudflare.com/tunnel/setup/) and run `./start.sh share`. You'll get a temporary link to send. Anyone with the link can come in until you close the window.

</details>

<details>
<summary><b>Find your way around the code</b></summary>

<br>

| Look in | To change |
|---|---|
| `server/cast.py` | Characters: names, personalities, where they stand |
| `server/npc.py` | How characters think and what they may know |
| `server/rooms.py` | Projects, teams, hackathons and team rooms |
| `server/live.py` | Movement, who can hear whom, calls |
| `web/main.js` | The 3D world and the panels |
| `web/voice.js` | Voice between people |

After changing anything in `web/`, or a character:

```bash
cd web && npm ci && python3 make.py
```

Before you push:

```bash
pip install -r requirements-dev.txt
python -m pytest tests
python evals/run.py --plain
```

</details>

## Where we are

- [x] Founder Square, eight places to step inside and four Bengaluru districts
- [x] Voice that fades with distance, plus private calls
- [x] Twenty talking characters and Nova, your guide
- [x] Projects, feedback, team requests and team rooms
- [x] Live people counts
- [ ] Sign in, so your profile follows you to another device
- [ ] San Francisco, Hyderabad, Delhi, New York and Tokyo

**Good to know:** your profile lives in your browser for now, so clearing browser data removes it. Founder Square is a place we made up, and the shop signs around it are scenery, not partners.

## Help build it

Found a bug or have an idea? [Open an issue](https://github.com/student-kshitish/buildpark/issues/new). Want to change something? Fork the repo and send a pull request. Adding a new character in `server/cast.py` is a fun first one.

Built for HACKMAS 2026 by [@student-kshitish](https://github.com/student-kshitish) and [@betalguese2004](https://github.com/betalguese2004).

## License

The code is under the [MIT License](LICENSE). Two parts keep their own terms: the map data is © OpenStreetMap contributors under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/), and the Kannada font has [its own license](web/FONT-LICENSE.txt).

<div align="center">
<br>

**[Come say hello →](https://buildpark-production.up.railway.app/)**

</div>
