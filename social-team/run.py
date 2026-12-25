"""Elliot's Social Media Team - free daily run (Ollama Cloud + Buffer).

Runs in GitHub Actions. Uses no Claude usage.
Secrets: OLLAMA_API_KEY, BUFFER_API_KEY. Optional: OLLAMA_MODEL.
Flow: research trends (Ollama web search) -> score -> write posts (Ollama model)
-> free AI image -> Buffer DRAFTS (Elliot approves in the Buffer app) -> log.
"""
import datetime as dt
import json
import os
import pathlib
import random
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

HERE = pathlib.Path(__file__).parent
LOG_DIR = HERE / "log"
OLLAMA = "https://ollama.com/api"
BUFFER = "https://api.buffer.com"
MODEL = os.environ.get("OLLAMA_MODEL", "gpt-oss:120b")
OKEY = os.environ.get("OLLAMA_API_KEY", "")
BKEY = os.environ.get("BUFFER_API_KEY", "")
TT = dt.timezone(dt.timedelta(hours=-4))
NOW = dt.datetime.now(TT)
TODAY = NOW.strftime("%Y-%m-%d")
MONTH = NOW.strftime("%B %Y")
POSTS = {"main": int(os.environ.get("POSTS_MAIN", "5")), "other": int(os.environ.get("POSTS_OTHER", "1"))}
report = {"date": TODAY, "model": MODEL, "errors": [], "clients": {}}


def http(url, data=None, headers=None, timeout=180, method=None):
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(url, data=body, method=method or ("POST" if body else "GET"),
                                 headers={"Content-Type": "application/json", **(headers or {})})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read().decode()
                return r.status, (json.loads(raw) if raw.strip().startswith(("{", "[")) else raw)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and attempt < 2:
                time.sleep(int(e.headers.get("Retry-After", 0) or 0) or 10 * (attempt + 1))
                continue
            return e.code, e.read().decode()[:500]
        except Exception as e:  # network
            if attempt < 2:
                time.sleep(10)
                continue
            return 0, str(e)[:300]


def err(msg):
    print("ERROR:", msg)
    report["errors"].append(msg)


# ---------------- Ollama ----------------
def search(q, n=5):
    if not OKEY or "search" in dead:
        return []
    code, res = http(f"{OLLAMA}/web_search", {"query": q, "max_results": n}, {"Authorization": f"Bearer {OKEY}"}, 60)
    if code != 200 or not isinstance(res, dict):
        err(f"search '{q}': {code} {str(res)[:120]}")
        if code in (401, 402, 403, 429):
            dead.add("search")  # out of free searches: writers use their own knowledge
        return []
    return [{"q": q, "title": r.get("title", ""), "url": r.get("url", ""), "text": (r.get("content") or "")[:600]}
            for r in res.get("results", [])]


# Writers, tried in order. A provider without a key is skipped; when one hits its free
# limit or fails, the next takes over. Model names can be changed with env vars.
OPENAI_STYLE = [
    ("Gemini", "GEMINI_API_KEY", "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
     os.environ.get("GEMINI_MODEL", "gemini-flash-latest")),
    ("Groq", "GROQ_API_KEY", "https://api.groq.com/openai/v1/chat/completions",
     os.environ.get("GROQ_MODEL", "openai/gpt-oss-120b")),
    ("OpenRouter", "OPENROUTER_API_KEY", "https://openrouter.ai/api/v1/chat/completions",
     os.environ.get("OPENROUTER_MODEL", "openrouter/free")),
]
dead = set()  # providers out of quota this run


def parse_json(text):
    try:
        return json.loads(text[text.find("{"): text.rfind("}") + 1])
    except Exception:
        return None


def ask_json(system, user):
    msgs = [{"role": "system", "content": system}, {"role": "user", "content": user}]
    if OKEY and "Ollama" not in dead:
        code, res = http(f"{OLLAMA}/chat", {"model": MODEL, "stream": False, "format": "json", "messages": msgs,
                                             "options": {"temperature": 0.8}}, {"Authorization": f"Bearer {OKEY}"}, 600)
        out = parse_json(res.get("message", {}).get("content", "")) if code == 200 and isinstance(res, dict) else None
        if out:
            report.setdefault("writers", []).append("Ollama")
            return out
        err(f"Ollama writer failed ({code}); trying next")
        if code in (401, 402, 403, 429):
            dead.add("Ollama")
    for name, env, url, model in OPENAI_STYLE:
        key = os.environ.get(env, "")
        if not key or name in dead:
            continue
        code, res = http(url, {"model": model, "messages": msgs, "temperature": 0.8,
                               "response_format": {"type": "json_object"}}, {"Authorization": f"Bearer {key}"}, 600)
        text = ""
        if code == 200 and isinstance(res, dict):
            text = ((res.get("choices") or [{}])[0].get("message") or {}).get("content") or ""
        out = parse_json(text)
        if out:
            report.setdefault("writers", []).append(name)
            return out
        err(f"{name} writer failed ({code}: {str(res)[:120]}); trying next")
        if code in (401, 402, 403, 429):
            dead.add(name)
    err("all writers failed")
    return None


# ---------------- Buffer ----------------
def gql(query, variables=None):
    code, res = http(BUFFER, {"query": query, "variables": variables or {}}, {"Authorization": f"Bearer {BKEY}"}, 60)
    if code != 200 or not isinstance(res, dict):
        err(f"buffer {code}: {str(res)[:200]}")
        return {}
    if res.get("errors"):
        err("buffer: " + json.dumps(res["errors"])[:300])
    return res.get("data") or {}


def buffer_setup():
    d = gql("query { account { organizations { id name } } }")
    orgs = (d.get("account") or {}).get("organizations") or []
    if not orgs:
        return None, []
    org = orgs[0]["id"]
    d = gql("query($o: OrganizationId!) { channels(input: {organizationId: $o}) { id name service } }", {"o": org})
    if not d:  # some schemas type the id as String
        d = gql("query($o: String!) { channels(input: {organizationId: $o}) { id name service } }", {"o": org})
    return org, d.get("channels") or []


def pollinations_url(prompt):
    return ("https://image.pollinations.ai/prompt/" + urllib.parse.quote(prompt[:900]) +
            f"?width=1080&height=1350&nologo=true&seed={random.randint(1, 99999)}")


_last_img = [0.0]


def branded_image(c, p, i):
    """Brands with a template (Barback) get the photo with their headline layout on top.
    The free image service allows one image every ~45 s, so calls are spaced out.
    Returns a public URL of the finished image (pushed to this public repo), or None."""
    if c.get("template") != "barback":
        return None
    try:
        from brand_post import render_post
        wait = 47 - (time.time() - _last_img[0])
        if wait > 0:
            time.sleep(wait)
        _last_img[0] = time.time()
        out = HERE / "out" / TODAY
        out.mkdir(parents=True, exist_ok=True)
        photo = out / f"{c['slug']}-{i}-photo.jpg"
        req = urllib.request.Request(pollinations_url(p.get("image_prompt", c["name"])), headers={"User-Agent": "Mozilla/5.0"})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
            if data[:3] != b"\xff\xd8\xff" and data[:4] != b"\x89PNG":
                raise ValueError("not an image")
            photo.write_bytes(data)
            src = str(photo)
        except Exception as e:
            err(f"photo for {c['slug']} #{i} failed ({e}); using the white card layout")
            src = None
        final = out / f"{c['slug']}-{i}.jpg"
        render_post(str(final), p.get("headline") or p.get("hook") or c["name"], p.get("label") or "Barback",
                    photo=src, pill=p.get("pill") or "Swipe \u2192", icon=p.get("icon") or "cocktail")
        if src:
            photo.unlink(missing_ok=True)
        rel = final.relative_to(HERE.parent).as_posix()
        subprocess.run(["git", "add", rel], cwd=HERE.parent, check=False)
        subprocess.run(["git", "-c", "user.name=social-team-bot", "-c", "user.email=social-team-bot@users.noreply.github.com",
                        "commit", "-q", "-m", f"Post image {final.name}"], cwd=HERE.parent, check=False)
        subprocess.run(["git", "push", "-q"], cwd=HERE.parent, check=False)
        repo = os.environ.get("GITHUB_REPOSITORY", "maillardelliot25-max/elliot-office")
        ref = os.environ.get("GITHUB_REF_NAME", "feature/ai-empire")
        time.sleep(5)
        return f"https://raw.githubusercontent.com/{repo}/{ref}/{rel}"
    except Exception as e:
        err(f"branded image {c['slug']} #{i}: {e}")
        return None


def upload_image(org, prompt, name, url=None):
    url = url or pollinations_url(prompt)
    code, res = http("https://uploads.buffer.com/uploads/url",
                     {"url": url, "metadata": {"name": f"{name}.jpg", "organizationId": org}},
                     {"Authorization": f"Bearer {BKEY}", "Prefer": "wait=55"}, 90)
    if code not in (200, 202) or not isinstance(res, dict):
        err(f"image upload {code}: {str(res)[:150]}")
        return None
    aid, status, wait = res.get("id"), res.get("status"), 5
    while status == "processing" and wait <= 60:
        time.sleep(wait)
        d = gql("query($o: OrganizationId!, $i: [String!]) { assets(input:{organizationId:$o, ids:$i}) { edges { node { id status } } } }",
                {"o": org, "i": [aid]})
        edges = ((d.get("assets") or {}).get("edges")) or []
        status = edges[0]["node"]["status"] if edges else "failed"
        wait *= 2
    return aid if status == "ready" else None


def draft(channel, text, asset_id):
    inp = {"text": text, "channelId": channel["id"], "schedulingType": "automatic",
           "mode": "addToQueue", "saveToDraft": True}
    if asset_id:
        inp["assets"] = [{"image": {"id": asset_id}}]
    if channel.get("service") == "instagram":
        inp["metadata"] = {"instagram": {"type": "post", "shouldShareToFeed": True}}
    q = "mutation($i: CreatePostInput!) { createPost(input: $i) { ... on PostActionSuccess { post { id } } ... on MutationError { message } } }"
    d = gql(q, {"i": inp})
    if not d and "metadata" in inp:  # retry without metadata if the schema rejects it
        inp.pop("metadata")
        d = gql(q, {"i": inp})
    r = d.get("createPost") or {}
    if r.get("message"):
        err(f"draft {channel['name']}: {r['message']}")
    return (r.get("post") or {}).get("id")


def idea(org, title, text):
    q = "mutation($i: CreateIdeaInput!) { createIdea(input: $i) { ... on Idea { id } ... on MutationError { message } } }"
    d = gql(q, {"i": {"organizationId": org, "content": {"title": title[:100], "text": text}}})
    return (d.get("createIdea") or {}).get("id")


# ---------------- Team ----------------
TEAM = """You are Elliot Maillard's in-house social media team in Trinidad & Tobago: trend analyst,
strategist, senior copywriter, art director and growth lead. You are the best in the world at
short-form social content that reaches NEW people for free. Rules of reach you always apply:
- Instagram ranks Reels by watch time/completion first, then DM sends per reach, then likes.
  So every post must stop the scroll in the first 2 seconds and be worth SENDING to a friend.
- Original content only: remix the FORMAT of a trend, never copy someone's post, never reuse
  real people from a viral story. Invented generic people only.
- Funny first, but brand-safe: no politics, tragedy, crime, religion debates, minors, real private
  persons, mocking any group, sexual content, fake prices/reviews/stats/awards.
- Alcohol: adults only, responsible, never drink-driving. Fire: trained professionals only.
- Searchable captions: put the brand keywords naturally in the first 2 lines (Instagram search).
- Trini voice where the brand allows; UK/Trinidad spelling; max 3 emojis; never song lyrics.
Answer ONLY with valid JSON."""


def research(clients, used):
    lanes = [
        f"viral meme format {MONTH}", "TikTok trends this week", "Instagram Reels trends this week",
        f"brands jumping on viral trend {MONTH}", "new meme template brands remix",
        "Trinidad trending today", "Caribbean TikTok trend", f"soca new release {MONTH}",
        "Trinidad events this weekend", f"Trinidad and Tobago holidays {MONTH}",
        f"Instagram algorithm update {MONTH}", "funny marketing posts going viral this week",
    ]
    for c in clients:
        lanes.append(f"{c['pillars'][0]} trend {MONTH}")
    results = []
    for q in lanes[:20]:
        results += search(q)
        time.sleep(1)
    corpus = "\n".join(f"- [{r['title']}]({r['url']}) {r['text']}" for r in results)[:24000]
    out = ask_json(TEAM, f"""Today is {TODAY} in Trinidad. From these search results, list up to 15 CURRENT trends
or remixable formats a business could join this week. Skip anything unsafe. Recently used (avoid): {used[:40]}.
For each give: name, what (1 line), mechanic (the copyable template/format), source_url (from the results),
platform, velocity 1-5, shelf_life 1-5, safety 1-5, local 1-5, funny 1-5.
If RESULTS is empty, use evergreen and seasonal T&T formats you know are safe, with source_url "".
Return {{"trends": [...]}}.

RESULTS:
{corpus}""")
    trends = (out or {}).get("trends") or []
    for t in trends:
        t["base"] = 2 * t.get("velocity", 3) + t.get("shelf_life", 3) + 2 * t.get("safety", 3) + 1.5 * t.get("local", 3) + t.get("funny", 3)
    trends = [t for t in trends if t.get("safety", 0) >= 4]
    return sorted(trends, key=lambda t: -t["base"]), len(results)


def make_posts(c, n, trends, used):
    return ask_json(TEAM, f"""Brand bible: {json.dumps(c)}
Today: {TODAY} ({NOW.strftime('%A')}). Trends available (scored): {json.dumps(trends[:12])}
Already used for this brand in the last 14 days (do not repeat): {used[:30]}

Create {n} posts for this brand for today. Mix: at least {max(1, n // 2)} built on a trend (best brand fit),
the rest evergreen pillar posts. At least half must be funny. Mix formats: Reel concept, carousel, single image, Story.
For EACH post return:
 trend (or "evergreen: <pillar>"), source_url, why_now, fit 1-5,
 format, hooks (3 options under 12 words: curiosity / "POV:" / bold or local joke), hook (best one),
 caption (Instagram-ready: hook first line, keywords in first 2 lines, 2-4 short lines, ONE CTA
   such as "send this to your lime crew", "save for the weekend", "link in bio", then 5-10 hashtags incl.
   #Trinidad #868 and niche tags; under 1500 characters),
 reel_script (if Reel: 3-6 shots with seconds, on-screen text, "use trending audio in-app"),
 image_prompt (photoreal or bold illustration, specific T&T setting, brand colours {c['colours']}, composition,
   lighting, mood, "no text, no logos, no real or identifiable people", vertical 4:5),
 alt_text, best_time (Trinidad time, weekdays 11:30-13:00 or 18:30-20:30; Sat 10-12 or 19-21; Sun 15-18),
 engagement_prompt (a question or "tag someone who..." to trigger comments and DM sends),
 collab_idea (a type of local page this could be a Collab post with, no real names),
 qa (list the checks passed).
{('For this brand ALSO return for each post: headline (the cover text, max 8 words, wrap exactly ONE word in *stars* for the gold italic accent, e.g. "Pre-chill the *night* before"), label (2-3 word category such as "Behind the bar", "Christmas Eve", "Carnival 2027", "Bar tips"), pill (short button text such as "Swipe →" or "Link in bio →"), icon (cocktail, glasses or calculator; used only if no photo). Make image_prompt a photoreal scene with empty space in the lower half for text. Brand post style to follow: ' + c['style']) if c.get('template') else ''}
Return {{"posts": [...]}}.""")


def main():
    if not (OKEY or any(os.environ.get(p[1]) for p in OPENAI_STYLE)):
        sys.exit("Add at least one key: OLLAMA_API_KEY, GEMINI_API_KEY, GROQ_API_KEY or OPENROUTER_API_KEY")
    clients = [c for c in json.loads((HERE / "clients.json").read_text()) if c.get("active")]
    LOG_DIR.mkdir(exist_ok=True)
    recent = []
    for f in sorted(LOG_DIR.glob("*.json"))[-14:]:
        try:
            recent.append(json.loads(f.read_text()))
        except Exception:
            pass
    used_all = [p.get("trend") for r in recent for c in r.get("clients", {}).values() for p in c.get("posts", [])]
    trends, nres = research(clients, used_all)
    report["search_results"], report["trends"] = nres, trends
    org, channels = (buffer_setup() if BKEY else (None, []))
    report["buffer_channels"] = [f"{c['name']} ({c['service']})" for c in channels]
    for c in clients:
        used = [p.get("trend") for r in recent for p in r.get("clients", {}).get(c["slug"], {}).get("posts", [])]
        n = POSTS.get(c.get("tier", "other"), 1)
        out = make_posts(c, n, trends, used) or {}
        posts = (out.get("posts") or [])[:n]
        chans = [ch for ch in channels if any(k in (ch.get("name") or "").lower().replace(".", "").replace(" ", "")
                                                for k in c["buffer_match"])]
        for i, p in enumerate(posts, 1):
            text = p.get("caption") or ""
            notes = (f"\n\n---\nFORMAT: {p.get('format')} | BEST TIME: {p.get('best_time')}\n"
                     f"TREND: {p.get('trend')} {p.get('source_url', '')}\nHOOK OPTIONS: {p.get('hooks')}\n"
                     f"REEL SCRIPT: {p.get('reel_script', '')}\nCOMMENT STARTER: {p.get('engagement_prompt')}\n"
                     f"COLLAB IDEA: {p.get('collab_idea')}")
            p["buffer"] = []
            if org and chans:
                aid = upload_image(org, p.get("image_prompt", c["name"]), f"{c['slug']}-{TODAY}-{i}", branded_image(c, p, i))
                for ch in chans:
                    pid = draft(ch, text, aid)
                    p["buffer"].append({"channel": ch["name"], "draft_id": pid, "image": bool(aid)})
            elif org:
                p["buffer"].append({"idea_id": idea(org, f"{c['name']} {TODAY} #{i}: {p.get('hook', '')}", text + notes)})
        report["clients"][c["slug"]] = {"name": c["name"], "channels": [ch["name"] for ch in chans], "posts": posts}
    (LOG_DIR / f"{TODAY}.json").write_text(json.dumps(report, indent=1, ensure_ascii=False))
    made = sum(len(v["posts"]) for v in report["clients"].values())
    drafts = sum(1 for v in report["clients"].values() for p in v["posts"] for b in p.get("buffer", []) if b.get("draft_id"))
    print(f"Done {TODAY}: {len(trends)} trends, {made} posts written, {drafts} Buffer drafts, {len(report['errors'])} errors")


if __name__ == "__main__":
    main()
