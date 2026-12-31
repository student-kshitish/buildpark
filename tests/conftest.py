import os
import sys
import tempfile
from pathlib import Path

os.environ.update(JOINS_PER_MINUTE="1000", DB_PATH=tempfile.mkdtemp() + "/test.db", LLM_BASE_URL="", LLM_MODEL="", STT_MODEL="", TTS_MODEL="", TURN_URL="",
                  CLOUDFLARE_TURN_KEY_ID="", LIVEKIT_URL="", LIVEKIT_API_KEY="", LIVEKIT_API_SECRET="")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
