"""Barback post template: white + reflective gold, laid out like a modern bar-brand carousel cover.

Layout (1080x1350, Instagram 4:5):
  - small BARBACK wordmark top-left
  - photo full-bleed with a soft dark fade at the bottom (photo variant), or a white card
    with a big gold line drawing (card variant, used when no photo is available)
  - small gold category label ("• BEHIND THE BAR")
  - big bold headline; one word wrapped in *stars* is set in italic reflective gold
  - gold "Swipe →" pill

render_post(out_path, headline, label, photo=None, pill="Swipe →", icon="cocktail")
"""
import os
import re
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H = 1080, 1350
HERE = os.path.dirname(os.path.abspath(__file__))
FONT_DIR = os.environ.get("BRAND_FONTS", os.path.join(HERE, "fonts"))
STOPS = [(0, (138, 106, 31)), (.22, (217, 178, 76)), (.42, (255, 243, 196)), (.55, (231, 196, 92)), (.78, (167, 125, 36)), (1, (241, 215, 126))]


def _font(name, size, weight=None):
    f = ImageFont.truetype(os.path.join(FONT_DIR, name), size)
    if weight:
        try:
            f.set_variation_by_axes([weight])
        except Exception:
            pass
    return f


def _metal(w, h):
    """Diagonal reflective-gold gradient image."""
    g = Image.new("RGB", (w, h))
    px = g.load()
    for x in range(w):
        for y in range(0, h, 1):
            t = min(1, max(0, (x + y * 0.6) / (w + h * 0.6)))
            for i in range(len(STOPS) - 1):
                a, ca = STOPS[i]
                b, cb = STOPS[i + 1]
                if a <= t <= b:
                    k = (t - a) / (b - a)
                    px[x, y] = tuple(int(ca[j] + (cb[j] - ca[j]) * k) for j in range(3))
                    break
    return g


def _gold_text(img, xy, text, font):
    xy = (int(xy[0]), int(xy[1]))
    d = ImageDraw.Draw(img)
    box = [int(v) for v in d.textbbox(xy, text, font=font)]
    w, h = box[2] - box[0] + 4, box[3] - box[1] + 4
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).text((xy[0] - box[0], xy[1] - box[1]), text, font=font, fill=255)
    img.paste(_metal(w, h), (box[0], box[1]), mask)
    return box[2] - xy[0]


def _cover(photo):
    im = Image.open(photo).convert("RGB")
    s = max(W / im.width, H / im.height)
    im = im.resize((int(im.width * s) + 1, int(im.height * s) + 1), Image.LANCZOS)
    l, t = (im.width - W) // 2, (im.height - H) // 2
    return im.crop((l, t, l + W, t + H))


def _icon(img, kind):
    """Big gold line drawing for the card variant."""
    layer = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(layer)
    s = 26
    if kind == "glasses":
        for i, x in enumerate((330, 540, 750)):
            d.line([(x - 70, 250), (x + 70, 250), (x, 420), (x - 70, 250)], fill=255, width=s, joint="curve")
            d.line([(x, 420), (x, 560)], fill=255, width=s)
            d.line([(x - 60, 570), (x + 60, 570)], fill=255, width=s)
    elif kind == "calculator":
        d.rounded_rectangle([400, 200, 680, 600], 30, outline=255, width=s)
        d.rounded_rectangle([445, 245, 635, 320], 10, fill=255)
        for x in (465, 540, 615):
            for y in (390, 460, 530):
                d.ellipse([x - 18, y - 18, x + 18, y + 18], fill=255)
    else:  # cocktail
        d.line([(370, 220), (710, 220), (540, 430), (370, 220)], fill=255, width=s, joint="curve")
        d.line([(540, 430), (540, 590)], fill=255, width=s)
        d.line([(460, 600), (620, 600)], fill=255, width=s)
        d.ellipse([660, 170, 750, 260], fill=255)
    layer = layer.filter(ImageFilter.GaussianBlur(0.6))
    img.paste(_metal(W, H), (0, 0), layer)


def _wrap(parts, fonts, maxw, draw):
    """parts: [(word, is_gold)], returns lines of parts."""
    lines, cur, cw = [], [], 0
    for word, gold in parts:
        f = fonts[gold]
        ww = draw.textlength(word + " ", font=f)
        if cur and cw + ww > maxw:
            lines.append(cur)
            cur, cw = [], 0
        cur.append((word, gold))
        cw += ww
    if cur:
        lines.append(cur)
    return lines


def render_post(out_path, headline, label, photo=None, pill="Swipe \u2192", icon="cocktail"):
    dark = bool(photo)
    if dark:
        img = _cover(photo)
        fade = Image.new("L", (1, H))
        for y in range(H):
            fade.putpixel((0, y), int(max(0, (y - H * 0.38) / (H * 0.62)) ** 1.2 * 235))
        img.paste(Image.new("RGB", (W, H), (10, 8, 6)), (0, 0), fade.resize((W, H)))
    else:
        img = Image.new("RGB", (W, H), (255, 255, 255))
        ImageDraw.Draw(img).rectangle([0, 0, W, H], fill=(250, 247, 240))
        ImageDraw.Draw(img).rounded_rectangle([40, 40, W - 40, H - 40], 36, fill=(255, 255, 255), outline=(234, 223, 198), width=3)
        _icon(img, icon)
    d = ImageDraw.Draw(img)
    ink = (255, 255, 255) if dark else (28, 24, 16)
    # wordmark
    _gold_text(img, (80, 78), "BARBACK", _font("Montserrat.ttf", 34, 800))
    # headline
    parts = []
    for m in re.finditer(r"\*([^*]+)\*|(\S+)", headline):
        if m.group(1):
            parts += [(w, True) for w in m.group(1).split()]
        else:
            parts.append((m.group(2), False))
    size = 104
    while True:
        fonts = {False: _font("Montserrat.ttf", size, 800), True: _font("PlayfairDisplay-Italic.ttf", int(size * 1.05), 700)}
        lines = _wrap(parts, fonts, W - 160, d)
        if len(lines) <= 3 or size < 70:
            break
        size -= 6
    lh = int(size * 1.08)
    y = H - 150 - lh * len(lines)
    # label above headline
    lf = _font("Montserrat.ttf", 28, 700)
    _gold_text(img, (80, y - 58), "\u2022 " + label.upper(), lf)
    for line in lines:
        x = 80
        for word, gold in line:
            f = fonts[gold]
            if gold:
                x += _gold_text(img, (x, y + (0 if not gold else -4)), word, f)
            else:
                d.text((x, y), word, font=f, fill=ink)
                x += d.textlength(word, font=f)
            x += d.textlength(" ", font=fonts[False])
        y += lh
    # pill
    pf = _font("Montserrat.ttf", 30, 700)
    pw = int(d.textlength(pill, font=pf)) + 56
    pill_img = _metal(pw, 62)
    m = Image.new("L", (pw, 62), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, pw - 1, 61], 31, fill=255)
    img.paste(pill_img, (80, H - 120), m)
    d.text((80 + 28, H - 120 + 13), pill, font=pf, fill=(42, 31, 8))
    img.save(out_path, quality=92)
    return out_path


if __name__ == "__main__":
    import sys
    render_post(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else None)
