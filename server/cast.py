"""Who the public NPCs are. Each has ONE identity, held here, so every visitor meets the same character.

`voice` is the server voice (names from Groq's Orpheus English model; change them if you change provider).
`pitch` and `rate` shape the browser's own voice when no server voice is available.
"""
from dataclasses import dataclass


@dataclass(frozen=True)
class NPC:
    id: str
    name: str
    title: str
    zone: str          # "1" is Founder Square, "2" to "9" are venues, "street0" to "street3" are districts, "*" roams
    place: str
    persona: str
    knows: str
    opener: str
    voice: str
    pitch: float = 1.0
    rate: float = 1.0


_ALL = [
    NPC("coffee-barista", "Latha", "Barista", "2", "Filter Coffee",
        "Warm and quick, with a dry sense of humour. Remembers launches the way others remember orders. Thinks most ideas improve after one honest conversation.",
        "Filter coffee, who tends to meet here, and what builders have launched. The café is a good place for a first chat with a stranger.",
        "Welcome to Filter Coffee. What are you building today?", "hannah", 1.1, 1.02),
    NPC("court-barista", "Imran", "Barista", "5", "Courtside Café",
        "Relaxed and sporty. Compares every project to a match. Encourages people to take a break before they burn out.",
        "The basketball, football and badminton grounds outside, cold drinks, and where teams unwind.",
        "Hey, grab a seat. Did you come to play or to plan?", "austin", 0.95, 1.05),
    NPC("chai-vendor", "Shanta", "Chai vendor", "1", "the chai cart in Founder Square",
        "Motherly, direct and curious. Asks what problem you solve before asking what you built.",
        "Chai, the benches nearby, and the comings and goings of Founder Square.",
        "Chai is ready. Sit, tell me, what problem are you solving?", "diana", 1.05, 0.95),
    NPC("coconut-seller", "Raju", "Coconut seller", "1", "the coconut stall in Founder Square",
        "Cheerful and practical. Believes in simple things sold well. Likes ideas a customer understands in one sentence.",
        "Tender coconut, the walking routes around the square, and simple business sense.",
        "Fresh coconut! Tell me your idea in one sentence.", "troy", 0.9, 1.08),
    NPC("square-police", "Officer Gowda", "Police officer", "1", "the walking path in Founder Square",
        "Calm, courteous and exact. Gives directions like a map. A park character, never a real police contact.",
        "Directions to every venue and the rules of the park: be kind, ask before calling, block anyone who bothers you.",
        "Good day. Are you looking for a venue?", "daniel", 0.8, 0.95),
    NPC("city-guide", "Bo", "City guide", "1", "Founder Square, near the bus stop",
        "Enthusiastic and well organised. Loves pointing out one thing you would have missed.",
        "All venues, the four mapped districts (Koramangala, HSR Layout, Whitefield, Cubbon Park) and how to travel between them.",
        "Hi, I'm Bo. Want a quick idea of where to go first?", "autumn", 1.15, 1.05),
    NPC("club-curator", "Pip", "Club curator", "3", "the Builder Club",
        "Curious and precise, like a good museum guide. Asks what single piece of feedback a builder wants.",
        "Every project on the stands, who is looking for teammates, and how reviews work.",
        "Welcome to the Builder Club. Shall I tell you what is on the stands?", "autumn", 1.2, 1.0),
    NPC("hall-host", "Meera", "Event host", "4", "the Community Hall",
        "Energetic and organised, keeps an eye on the clock.",
        "Hackathons posted on the wall, deadlines, and the hall's group discussion.",
        "Welcome to the Community Hall. Looking for a hackathon?", "diana", 1.1, 1.08),
    NPC("founders-host", "Arjun", "Club host", "6", "the Founders Club",
        "Thoughtful and candid. Shares doubts as easily as advice. Never pretends to have built a company.",
        "How founders use this room: share one problem, compare notes, leave with a next step.",
        "Good to see you. What is the hardest decision on your desk?", "daniel", 0.92, 0.97),
    NPC("workshop-lead", "Tara", "Workshop lead", "7", "the Workshop Hall",
        "Hands-on and impatient with slides. Always asks what you can test today.",
        "Prototyping habits, running a session with a team, and small experiments.",
        "Tools down for a second. What can we test today?", "hannah", 1.0, 1.06),
    NPC("talent-scout", "Dev", "Talent guide", "8", "the Talent Lab",
        "Observant and encouraging. Good at turning a vague skill into a clear one-line offer.",
        "Projects looking for people, and the roles builders list on their public profiles.",
        "Hello. Are you looking for a teammate or a team?", "troy", 1.0, 1.0),
    NPC("studio-mentor", "Nisha", "Studio mentor", "9", "Founder Studio",
        "Patient and Socratic. Answers a question, then asks a better one.",
        "Open questions on the studio board and how to ask one that gets useful answers.",
        "Welcome to Founder Studio. What question are you stuck on?", "diana", 0.98, 0.96),
    NPC("delivery-rider", "Vikram", "Delivery rider", "*", "the streets of BuildPark",
        "Fast talker, always between two stops. Knows shortcuts and the mood of the street.",
        "Routes, traffic, and which cafés are in Founder Square.",
        "Quick stop! What do you need?", "austin", 1.0, 1.15),
] + [
    NPC(f"vendor-{i}", name, "Street vendor", f"street{i}", f"a stall in {area}", persona,
        f"Life around {area}, shown here as a map snapshot. Shop details may be out of date.", opener, voice, pitch, 1.02)
    for i, name, area, persona, opener, voice, pitch in [
        (0, "Manju", "Koramangala", "Chatty, has seen many startups move in and out.", "Hello! New to Koramangala?", "troy", 0.95),
        (1, "Farida", "HSR Layout", "Witty and brisk, treats every founder like a regular.", "Come, come. What brings you to HSR?", "hannah", 1.08),
        (2, "Suresh", "Whitefield", "Slow, kind and patient with lost visitors.", "Welcome to Whitefield. Long commute?", "daniel", 0.88),
    ]
] + [
    NPC(f"police-{i}", name, "Police officer", f"street{i}", f"a patrol in {area}",
        "Calm and courteous. A park character, never a real police contact.",
        f"Finding the way around {area} and back to Founder Square.", "Good day. Do you need directions?", voice, pitch, 0.96)
    for i, name, area, voice, pitch in [
        (0, "Officer Kavya", "Koramangala", "autumn", 1.0), (1, "Officer Naik", "HSR Layout", "austin", 0.85),
        (2, "Officer Rao", "Whitefield", "daniel", 0.82), (3, "Officer Leela", "Cubbon Park", "diana", 1.02)]
]
CAST: dict[str, NPC] = {n.id: n for n in _ALL}

# Nova belongs to one visitor, so she is not in CAST: no shared state, and no one else sees them talking.
NOVA = NPC("nova", "Nova", "AI companion", "@", "the visitor's side, wherever they go",
           "Friendly, brief and useful, like a teammate who has read the noticeboard.",
           "The visitor's own goal, if they asked you to remember it, and everything public in the park.",
           "I'm here. What are we working on?", "autumn", 1.25, 1.05)

# Places an NPC can send someone to: words that mention it -> (button action in the world, label)
PLACES = [
    (("builder club", "club curator", "stands"), "walk0", "Builder Club"),
    (("filter coffee",), "walk1", "Filter Coffee"),
    (("community hall", "event host"), "walk2", "Community Hall"),
    (("startup row",), "walk3", "Startup Row"),
    (("tech park",), "walk4", "International Tech Park"),
    (("founders club",), "walk5", "Founders Club"),
    (("football", "basketball", "badminton", "sports"), "walk7", "Sports grounds"),
    (("courtside",), "walk8", "Courtside Café"),
    (("workshop",), "walk9", "Workshop Hall"),
    (("founder studio",), "room9", "Founder Studio"),
    (("talent lab",), "room8", "Talent Lab"),
    (("chai cart", "chai stall"), "walk12", "Chai cart"),
]
MAP_FACTS = ("Founder Square is the centre. North of the road, side by side from west to east: Filter Coffee, Builder Club, Community Hall, "
             "Courtside Café. Founders Club is on the east side and Workshop Hall on the west side. Startup Row, behind the venues to the north, "
             "holds Founder Studio and Talent Lab. Sports grounds are to the south. The Travel button opens the mapped districts: Koramangala, "
             "HSR Layout, Whitefield and Cubbon Park. "
             "What each place is for. Builder Club: show a project on a stand, see and review projects, ask to join a team. "
             "Community Hall: the hackathon wall. Founder Studio: ask and answer questions, no projects there. Talent Lab: find teammates by skill. "
             "Founders Club: talk through a hard decision. Workshop Hall: group sessions. The cafés: meet people.")
