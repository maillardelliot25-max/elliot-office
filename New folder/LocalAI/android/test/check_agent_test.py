"""
Checks what the Jarvis Agent really did on the emulator, from the stand-in brain's request log and the app's log.

    python3 check_agent_test.py mock-log.jsonl agent-log.txt
"""
import json
import sys

reqs = [json.loads(line) for line in open(sys.argv[1])]
log = open(sys.argv[2]).read()
raw = open(sys.argv[1]).read()
failures, notes = [], []


def check(ok, what):
    print(("PASS  " if ok else "FAIL  ") + what)
    if not ok:
        failures.append(what)


def tool_results(r):
    return [m["content"] for m in r["messages"] if m.get("role") == "tool"]


def screens(r):
    """Each user message: (text, has_image)."""
    out = []
    for m in r["messages"]:
        if m.get("role") == "user" and isinstance(m["content"], list):
            text = " ".join(p.get("text", "") for p in m["content"] if p.get("type") == "text")
            out.append((text, any(p.get("type") == "image_url" for p in m["content"])))
    return out


check(len(reqs) >= 8, f"the task ran all its steps ({len(reqs)} brain requests)")
last = reqs[-1] if reqs else {"messages": []}
results = tool_results(last)
print("      tool results:", results)
shots = screens(last)
for i, (t, img) in enumerate(shots):   # what Jarvis saw at each step, for the record
    print(f"      screen {i} ({'with' if img else 'no'} screenshot): " + t[:600].replace("\n", " | "))

check(any(r.startswith("Opened Settings") for r in results), "open_app opened Settings")
check(any("com.android.settings" in t for t, _ in shots[1:]), "the next screen came from the Settings app")
check(any(r.startswith("Tapped item") or r.startswith("Tapped (") for r in results[1:2]), "tapped the search bar")
check("Typed." in results, "typed \"wifi\" into the search box")
check("Filled Test secret." in results, "filled the saved secret into the box (after the automatic Allow)")
check("S3cr3t-Value-42" not in raw, "the secret's value never reached the brain")
after_fill = [t for t, _ in shots[4:6]]
check(any("•••• (private)" in t or "Screenshot hidden" in t for t in after_fill), "the filled secret was hidden on the next screen")
check("Swiped." in results, "swipe (scroll) went through")
check("Pressed Back." in results, "Back button worked")
check(any(r.startswith("Tapped (") for r in results[6:]), "a tap by screen coordinates went through")
with_images = sum(1 for _, img in shots if img)
check(all(img or "Screenshot hidden" in t for t, img in shots), "every screen had a screenshot, or said it was hidden for a private detail")
check(with_images >= len(shots) // 2, f"screenshots were really sent ({with_images} of {len(shots)} screens)")
check(all(t.count(" at (") >= 1 for t, _ in shots), "every screen listed on-screen items with coordinates")
check(all(r["auth"] == "Bearer test-key" for r in reqs), "the key was sent to the brain")
check("FINISHED: test complete" in log, "the task finished with the brain's summary")
check("task: Open Settings, search for wifi, then go back" in log, "the whole task text arrived")
check("tablet control connected" in log, "the accessibility service connected")
check("confirm: May I do this, sir? Fill your \"Test secret\"" in log, "Jarvis asked for permission before filling the secret")

print()
print("RESULT:", "all checks passed" if not failures else f"{len(failures)} failed: " + "; ".join(failures))
sys.exit(1 if failures else 0)
