"""Starts BuildPark on this computer. The first time, it asks for a Groq key and writes the .env file.

With the word "share", it also opens a temporary https link through Cloudflare, so people on other devices can join.
"""
import atexit
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

os.chdir(Path(__file__).resolve().parent)
env = Path(".env")
if not env.exists():
    print("\nPaste your Groq key and press Enter. It is saved only in the .env file in this folder.")
    print("No key? Just press Enter: the park works, with simpler NPC answers.\n")
    key = input("Groq key: ").strip().strip("\"'")
    text = Path(".env.example").read_text(encoding="utf-8")
    if key:
        env.write_text(text.replace("LLM_API_KEY=\n", f"LLM_API_KEY={key}\n", 1), encoding="utf-8")


def free(port: int) -> bool:
    with socket.socket() as s:
        return s.connect_ex(("127.0.0.1", port)) != 0


port = next((p for p in range(8000, 8020) if free(p)), 8000)
address = f"http://localhost:{port}"


share = "share" in sys.argv[1:]


def tunnel_program() -> str | None:
    places = [os.path.join(os.getenv(v, ""), "cloudflared", "cloudflared.exe") for v in ("ProgramFiles(x86)", "ProgramFiles")]
    links = os.path.join(os.getenv("LOCALAPPDATA", ""), "Microsoft", "WinGet", "Links", "cloudflared.exe")
    return shutil.which("cloudflared") or next((p for p in [*places, links] if os.path.isfile(p)), None)


def open_link() -> None:
    """Runs cloudflared and prints the link once Cloudflare has accepted the connection."""
    program = tunnel_program()
    if not program:
        print("The link needs Cloudflare's free tool, cloudflared. Install it, then run this again:\n"
              "  Windows: winget install --id Cloudflare.cloudflared\n  Mac:     brew install cloudflared\n")
        return
    print("Opening your link. This takes about 10 seconds...")
    run = subprocess.Popen([program, "tunnel", "--no-autoupdate", "--url", f"http://127.0.0.1:{port}"],
                           stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
    atexit.register(run.terminate)
    link, shown, last = None, False, []
    for line in run.stderr:
        last = [*last[-5:], line.rstrip()]
        found = re.search(r"https://(?!api\.)[a-z0-9-]+\.trycloudflare\.com", line)
        link = link or (found and found[0])
        if link and not shown and "Registered tunnel connection" in line:
            shown = True
            os.environ["ALLOW_ORIGINS"] = ",".join(filter(None, [os.getenv("ALLOW_ORIGINS"), link]))
            time.sleep(4)  # the new name needs a moment before browsers can find it
            print(f"\n  SEND THIS LINK:  {link}\n\nAnyone with the link can enter while this window is open. Close the window to end it.\n"
                  "Open the same link yourself. If it does not load at first, wait 20 seconds and refresh.\n")
            webbrowser.open(link)
    print("The link has closed." if shown else "The link did not open. What the tool said:\n  " + "\n  ".join(last))


def show() -> None:
    while free(port):
        time.sleep(0.3)
    print(f"\nBuildPark is running.\n  On this computer: {address}\n  Second player:    {address}/?guest\nKeep this window open. Close it to stop.\n")
    if share:
        open_link()
    else:
        webbrowser.open(address)


threading.Thread(target=show, daemon=True).start()
import uvicorn  # noqa: E402

uvicorn.run("server.main:app", host="127.0.0.1", port=port, log_level="warning")
