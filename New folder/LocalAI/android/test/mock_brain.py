"""
A scripted stand-in brain for the emulator test (OpenAI-style chat API, like Gemini or Friday).

It reads the real screen Jarvis sends each step (the item list and screenshot) and walks through:
open Settings -> tap "Search settings" -> type "wifi" -> fill the saved test secret -> scroll -> Back ->
tap a point by coordinates -> done. Every request is logged for check_agent_test.py.

    python3 mock_brain.py 8979 mock-log.jsonl
"""
import json
import re
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

PORT, LOG = int(sys.argv[1]), sys.argv[2]
step = 0


def screen_text(messages):
    """Text of the newest screen message (the last user message)."""
    for m in reversed(messages):
        if m.get("role") == "user":
            c = m["content"]
            return c if isinstance(c, str) else " ".join(p.get("text", "") for p in c if p.get("type") == "text")
    return ""


def items(text):
    """[(n, kind, label, x, y)] from lines like: 3. button: "Search settings" at (640,120)"""
    out = []
    for m in re.finditer(r'^(\d+)\. ([^:\n]+?)(?:: "(.*)")? at \((\d+),(\d+)\)$', text, re.M):
        out.append((int(m[1]), m[2], m[3] or "", int(m[4]), int(m[5])))
    return out


def size(text):
    m = re.search(r"\((\d+)x(\d+) px", text)
    return (int(m[1]), int(m[2])) if m else (1080, 2400)


def decide(messages):
    global step
    text = screen_text(messages)
    its = items(text)
    w, h = size(text)
    step += 1
    if step == 1:
        return "open_app", {"name": "Settings"}
    if step == 2:
        search = next((i for i in its if "search" in i[2].lower()), None)
        if search:
            return "tap_element", {"n": search[0]}
        return "tap", {"x": w // 2, "y": int(h * 0.12)}     # where Settings' search bar usually is
    if step == 3:
        return "type_text", {"text": "wifi"}
    if step == 4:
        return "fill_secret", {"name": "Test secret"}
    if step == 5:
        return "swipe", {"x1": w // 2, "y1": int(h * 0.7), "x2": w // 2, "y2": int(h * 0.3)}
    if step == 6:
        return "press", {"key": "back"}
    if step == 7:
        target = next((i for i in its if i[2]), None)
        x, y = (target[3], target[4]) if target else (w // 2, h // 2)
        return "tap", {"x": x, "y": y}
    return "done", {"summary": "test complete"}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        name, args = decide(body["messages"])
        with open(LOG, "a") as f:
            f.write(json.dumps({"step": step, "auth": self.headers.get("Authorization"), "messages": body["messages"],
                                "tools": [t["function"]["name"] for t in body.get("tools", [])], "reply": [name, args]}) + "\n")
        msg = {"role": "assistant", "content": None,
               "tool_calls": [{"id": f"call{step}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}
        out = json.dumps({"id": f"r{step}", "object": "chat.completion",
                          "choices": [{"index": 0, "finish_reason": "tool_calls", "message": msg}]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)


HTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
