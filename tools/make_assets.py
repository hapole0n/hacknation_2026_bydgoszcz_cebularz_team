"""Draws the pictures of the documentation from the saved demo runs, so that everybody can make them again.

    pip install pillow numpy matplotlib                 (ffmpeg for films, gifsicle makes the GIF files smaller)
    python tools/make_assets.py score                   docs/assets/score.{en,pl}.gif
    python tools/make_assets.py demo en build/film-en   docs/assets/demo.en.webp from the frames of tools/capture.mjs
    python tools/make_assets.py swap en build/swap-en   docs/assets/swap.en.webp, the same way
    python tools/make_assets.py event FOLDER            banner.webp and event.webp

`demo` and `swap` also write an mp4 next to the frames. FOLDER holds two photos and a film of the hackathon,
stage.webp, mascot.webp and hall.ivf. The originals are not in the repository.
"""
from __future__ import annotations

import json
import subprocess
import sys
from collections import defaultdict
from collections.abc import Callable
from datetime import datetime, timedelta
from itertools import pairwise
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools" / "style"))
import ostre  # noqa: E402
from okna import BLACK, NAVY, WHITE, Box, Screen  # noqa: E402
from ostre import Ostry, kadr, klip  # noqa: E402

OUT = ROOT / "docs" / "assets"
RUN = json.loads((ROOT / "fixtures" / "runs" / "identifiers.json").read_text(encoding="utf-8"))
RULE_COUNT = sum(json.loads((ROOT / "results.json").read_text(encoding="utf-8"))["rules"].values())
ALERT = (138, 43, 14)
PALE = (120, 130, 190)


def short(address: str) -> str:
    return f"{address[:6]}..{address[-4:]}"


def address_of(link: dict) -> str:
    return link["address"]["address"]


def best_links() -> list[dict]:
    """The best link of every address: attributed ones first, best score first, then the ones that were ruled out."""
    best: dict[str, dict] = {}
    order: dict[str, int] = {}
    for i, link in enumerate(RUN["links"]):
        key = address_of(link)
        order[key] = i
        if key not in best or link["score"] > best[key]["score"]:
            best[key] = link
    return sorted(best.values(), key=lambda x: (x["excludedReason"] is not None, -x["score"], order[address_of(x)]))


def ease(t: float) -> float:
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


# ---- the banner -----------------------------------------------------------------------------------------------------

def page_icon(s: Screen, x: int, y: int, color=NAVY) -> None:
    s.d.rectangle([x, y, x + 7, y + 9], fill=WHITE, outline=color)
    s.d.point([(x + 6, y), (x + 7, y), (x + 7, y + 1)], fill=WHITE)
    s.d.line([(x + 5, y), (x + 5, y + 2), (x + 7, y + 2)], fill=color)
    for k in (4, 6):
        s.d.line([(x + 2, y + k), (x + 5, y + k)], fill=color)


def dashed(s: Screen, points: list[tuple[int, int]], color) -> None:
    for (x0, y0), (x1, y1) in pairwise(points):
        n = max(abs(x1 - x0), abs(y1 - y0))
        for i in range(n + 1):
            if i % 5 < 3:
                part = i / max(1, n)
                s.d.point((x0 + round((x1 - x0) * part), y0 + round((y1 - y0) * part)), fill=color)


PEOPLE = [("NICK", "jtestowy"), ("MESSENGER", "@jtestowy_pl"), ("EMAIL", "jan.testowy@..")]
START, FIND, COUNT = 6, 40, 16  # frames of the first stages: the person, the pages one by one, the points
RULE_OUT = START + FIND + COUNT  # from this frame on the excluded addresses are crossed out


def graph_frames(n: int) -> list[Callable[[Screen, Box], str]]:
    """The links of the demo case in the order in which the program found them, one function for every frame.

    Such a function draws its frame into a box and returns the text of the status bar.
    """
    links = best_links()
    rows = {address_of(link): k for k, link in enumerate(links)}
    of_person = defaultdict(list)
    for link in RUN["links"]:
        of_person[link["identifier"]["type"]].append(address_of(link))
    pages = [[t["address"] for t in RUN["traces"] if t["evidenceId"] == e["id"]] for e in RUN["evidence"]]
    pages = [p for p in pages if p]
    page_at = [START + round(k * FIND / len(pages)) for k in range(len(pages))]
    found_at: dict[str, int] = {}
    marks: list[tuple[int, str, int]] = []  # frame, address, how many pages had it before
    seen: dict[str, int] = defaultdict(int)
    for at, addresses in zip(page_at, pages, strict=True):
        for a in addresses:
            found_at.setdefault(a, at)
            marks.append((at, a, seen[a]))
            seen[a] += 1

    def excluded(address: str) -> bool:
        return links[rows[address]]["excludedReason"] is not None

    def draw(s: Screen, c: Box, i: int) -> str:
        s.rect(c, WHITE)
        ax, pw, out = c.x + 104, 84, i >= RULE_OUT
        px = [c.y + 38, c.y + 70, c.y + 102]

        def y_of(address: str) -> int:
            return int(c.y + 3 + rows[address] * 17.6)

        for k, (kind, _) in enumerate(PEOPLE):
            if i < k * 2:
                continue
            lane = c.x + 90 + k * 4
            for a in of_person[kind]:
                if i < found_at.get(a, 10**6):
                    continue
                wire = [(c.x + 86, px[k] + 7), (lane, px[k] + 7), (lane, y_of(a) + 7), (ax, y_of(a) + 7)]
                if out and excluded(a):
                    dashed(s, wire, ALERT)
                else:
                    s.d.line(wire, fill=NAVY if out else PALE)
        for k, (_, name) in enumerate(PEOPLE):
            if i >= k * 2:
                s.rect(Box(c.x + 3, px[k], 84, 15), NAVY)
                s.text(c.x + 7, px[k] + 1, name, "small", WHITE)
        for at, a, k in marks:
            if i >= at:
                page_icon(s, ax + pw + 34 + k * 11, y_of(a) + 2, NAVY if i > at + 1 else ALERT)
        for link in links:
            a = address_of(link)
            if i < found_at.get(a, 10**6):
                continue
            b, bad = Box(ax, y_of(a), pw, 15), excluded(a)
            s.rect(b, WHITE)
            if bad and out:
                dashed(s, [(b.x, b.y), (b.r - 1, b.y), (b.r - 1, b.b - 1), (b.x, b.b - 1), (b.x, b.y)], ALERT)
            else:
                s.d.rectangle([b.x, b.y, b.r - 1, b.b - 1], outline=NAVY)
            s.text(b.x + 4, b.y + 1, short(a), "small", ALERT if bad and out else BLACK)
            if bad and out:
                s.text(b.r + 27, b.y + 1, "out", "small", ALERT, anchor="ra")
            elif not bad and i >= START + FIND:
                points = round(link["score"] * ease((i - START - FIND) / (COUNT - 1)))
                s.text(b.r + 27, b.y + 1, str(points), "uib", NAVY, anchor="ra")
        if i < START + FIND:
            read, found = sum(i >= t for t in page_at), sum(i >= t for t in found_at.values())
            return f"{read} pages searched, {found} addresses found"
        if not out:
            return "scoring by written rules"
        high = sum(link["score"] >= 95 for link in links)
        return f"{high} at 95 or more, {sum(excluded(address_of(link)) for link in links)} ruled out"

    return [lambda s, c, i=i: draw(s, c, i) for i in range(n)]


def push_in(im: Image.Image, n: int, box: tuple[int, int], cx: float, cy: float, a: float, b: float) -> list:
    """A still photo that slowly gets larger: n pictures for a box in units, zoom from a to b."""
    return [kadr(im, *box, cx, cy, a + (b - a) * i / max(1, n - 1)) for i in range(n)]


def hall(src: Path, n: int, fps: int, w: int, h: int) -> list[Image.Image]:
    """n pictures of the hall: the first 1.8 s of the film, slower, there and back. Later people walk up to the camera."""
    slower = 1.3
    there = klip(src / "hall.ivf", 0, 1.8 * slower, fps, w, h, cx=.42, cy=.42, zoom=1.2, ostrosc=.25, wolniej=slower)
    return (there + there[-2:0:-1])[:n]


def banner(src: Path) -> None:
    """The name, the link graph of the demo case and the hackathon: the stage, the hall, the mascot."""
    fps = 8
    w, h = Screen.picture_size(292, 226)
    parts = [
        ("stage.bmp", "22.11.2026", push_in(Image.open(src / "stage.webp"), 34, (w, h), .60, .45, 1.25, 1.5)),
        ("hall.avi", "21.11.2026", hall(src, 30, fps, w, h)),
        ("mascot.bmp", "21.11.2026", push_in(Image.open(src / "mascot.webp"), 22, (w, h), .55, .42, 1.12, 1.0)),
    ]
    pictures = [(name, day, i / (len(clip) - 1), i, im) for name, day, clip in parts for i, im in enumerate(clip)]
    n = len(pictures)
    late = 14  # the graph starts later, so the first picture of the file shows the finished one
    graph = graph_frames(n)
    base = Ostry(840, 280)
    status = ["HackNation 2026", "Bydgoszcz, 21-22.11.2026"]
    c = base.window(6, 10, 264, 236, "kropka", "kropka", menu=["File", "View", "Help"], status=status)
    base.text(c.x + 10, c.y + 4, "KROPKA", "h1", NAVY)
    lead = ["Finds who stands behind a crypto", "address, in public sources only."]
    base.lines(c.x + 11, c.y + 50, lead, "lead", step=19)
    facts = [
        ("globe", "Bitcoin, Ethereum and TRON"),
        ("chart", f"{RULE_COUNT} rules, every point has a reason"),
        ("power", "cash-out in PLN at central bank rates"),
    ]
    for k, (icon, text) in enumerate(facts):
        base.icon(icon, c.x + 11, c.b - 62 + k * 20, 16)
        base.text(c.x + 34, c.b - 60 + k * 20, text, "ui")
    frames = []
    for i, (name, day, part, k, picture) in enumerate(pictures):
        s = base.copy()
        draw = graph[(i - late) % n]
        text = draw(Screen(10, 10), Box(0, 0, 10, 10))  # the status bar is a part of the window, so it comes first
        g = s.window(274, 16, 268, 226, "links.net", "chart", active=False, status=text)
        s.sunken(g)
        draw(s, g.pad(2))
        icon = "camera" if name.endswith("avi") else "camera_photo"
        s.player(542, 24, 292, 226, name, icon, picture, part, f"00:{k // fps:02d}")
        s.taskbar([("kropka", "kropka"), ("chart", "links.net"), (icon, name)], day, active=2)
        frames.append(s.gotowa())
    print("banner", n, "frames", ostre.zapisz(frames, OUT / "banner.webp", 1000 // fps, quality=78))


def event(folder: str) -> None:
    """Everything that is made from the photos and the film of the hackathon."""
    src = Path(folder)
    banner(src)
    base = Ostry(840, 486)
    for x, y, w, h, cx, cy, zoom, name, status in (
        (8, 8, 536, 470, .62, .5, 1.12, "stage", "22.11.2026, 15:23, on the stage"),
        (552, 8, 280, 232, .55, .40, 1.0, "mascot", "21.11.2026, 14:43, with the mascot"),
    ):
        c = base.window(x, y, w, h, f"{name}.bmp", "camera_photo", active=w > 500, status=status)
        base.foto(c, kadr(Image.open(src / f"{name}.webp"), c.w, c.h, cx, cy, zoom))
    fps, w, h = 10, 280, 232
    clip = hall(src, 46, fps, *Screen.picture_size(w, h))
    frames = []
    for i, picture in enumerate(clip):
        s = base.copy()
        s.player(552, 246, w, h, "hall.avi", "camera", picture, i / (len(clip) - 1), f"00:{i // fps:02d}", active=False)
        frames.append(s.gotowa())
    print("event", len(frames), "frames", ostre.zapisz(frames, OUT / "event.webp", 1000 // fps, quality=80))


# ---- the films of the program ---------------------------------------------------------------------------------------

def program(name: str, lang: str, folder: str) -> None:
    """A film from the pictures of tools/capture.mjs, each with its own duration and its own part of the page."""
    src = Path(folder)
    d = json.loads((src / "frames.json").read_text(encoding="utf-8"))
    w = 640
    h = round(w * d["height"] / d["width"])
    total, passed, frames = sum(f["ms"] for f in d["frames"]), 0, []
    page, opened = None, ""
    for f in d["frames"]:
        if f["file"] != opened:
            page, opened = Image.open(src / f["file"]).convert("RGB"), f["file"]
        x, y, vw, vh = f["view"]
        k = page.width / d["width"]
        part = page.resize((2 * w, 2 * h), Image.LANCZOS, box=(x * k, y * k, (x + vw) * k, (y + vh) * k))
        s = Ostry(w + 20, h + 61)
        c = s.window(4, 4, w + 12, s.h - 8, f"kropka_{name}.avi", "kropka")
        s.text(c.x + 6, c.y + 4, f["step"], "leadb", NAVY)
        s.progress(Box(c.r - 146, c.y + 3, 142, 19), passed / total)
        pic = Box(c.x + 2, c.y + 26, w, h)
        s.foto(pic, part)
        px, py = (f["pointer"][0] - x) * w / vw, (f["pointer"][1] - y) * h / vh
        if 0 <= px < w - 10 and 0 <= py < h - 16:
            s.cursor(pic.x + round(px), pic.y + round(py))
        passed += f["ms"]
        frames.append(s.gotowa())
    ms = [f["ms"] for f in d["frames"]]
    size = ostre.zapisz(frames, OUT / f"{name}.{lang}.webp", ms, quality=50, method=6)
    print(name, lang, len(frames), "frames", size)
    mp4(frames, ms, src / f"kropka_{name}.{lang}.mp4")


def mp4(frames: list[np.ndarray], ms: list[int], path: Path, fps: int = 25) -> None:
    """The same film in H.264, for places that do not play animated pictures."""
    h, w = frames[0].shape[:2]
    size = ["-s", f"{w}x{h}", "-r", str(fps), "-i", "-"]
    code = ["-vf", "crop=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p"]
    command = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", *size, *code]
    with subprocess.Popen([*command, "-movflags", "+faststart", str(path)], stdin=subprocess.PIPE) as p:
        due = 0.0
        shown = 0
        for picture, t in zip(frames, ms, strict=True):
            due += t * fps / 1000
            while shown < round(due):
                p.stdin.write(picture.tobytes())
                shown += 1
        p.stdin.close()
    if p.returncode:
        raise RuntimeError(f"ffmpeg stopped with code {p.returncode}")
    print(path.name, path.stat().st_size)


# ---- the score, rule by rule, and the money that went to cash-out services ------------------------------------------

RULES = {
    "BASE_OFFICIAL_PROFILE": ("own profile", "własny profil"),
    "BASE_P2P_OFFER": ("P2P offer", "oferta P2P"),
    "BASE_FORUM_DISCUSSION": ("forum post", "wpis na forum"),
    "BASE_GIVEAWAY": ("giveaway", "rozdanie"),
    "CHAIN_NEVER_USED": ("never used", "nieużywany"),
    "TRACE_OLDER_THAN_3Y": ("old page", "stary ślad"),
    "IDENT_NICK_OTHER_PLATFORM": ("other site", "inny serwis"),
    "ADDRESS_MULTI_IDENTITY": ("three claimants", "trzy osoby"),
}
WHY_OUT = {
    "EXCL_CEX": ("exchange wallet", "portfel giełdy"),
    "EXCL_CONTRACT": ("smart contract", "smart kontrakt"),
    "EXCL_CHARITY": ("fundraising address", "adres zbiórki"),
    "EXCL_SERVICE": ("exchange office", "kantor"),
}
BLUE, ORANGE, BRICK, ROSE, CUT, GREY = "#000080", "#c47622", "#8a2b0e", "#e9a59d", "#a9aec4", "#555555"
MONO = "Liberation Mono"


def cash_out_steps(chain: dict) -> tuple[list[datetime], list[float]]:
    """Times and the running sum in EUR of the transfers to cash-out services."""
    targets = {e["address"].lower() for e in chain["indicators"]["cashOut"]["endpoints"]}
    total, times, sums = 0.0, [], []
    for flow in sorted(chain["flows"], key=lambda f: f["time"]):
        if flow["direction"] == "out" and flow["counterparty"]["address"].lower() in targets:
            total += flow["valueEur"] or 0
            times.append(datetime.fromisoformat(flow["time"].replace("Z", "+00:00")).replace(tzinfo=None))
            sums.append(total)
    return times, sums


def draw_scores(ax, links: list[dict], step: float, final: bool, pl: bool) -> None:
    """One bar for every address. `step` counts the rules: at 1.5 the first one is drawn and the second one half."""
    top = len(links) - 1
    for row, link in enumerate(links):
        y = top - row
        ax.text(-3, y, short(address_of(link)), ha="right", va="center", fontsize=8.5, family=MONO)
        if link["excludedReason"]:
            if step > 1:
                why = f"{'wykluczony:' if pl else 'ruled out:'} {WHY_OUT[link['excludedReason']][pl]}"
                ax.text(1.5, y, why, va="center", fontsize=8.5, color=BRICK)
                ax.text(128, y, "0", ha="right", va="center", fontsize=11, fontweight="bold", color=BRICK)
            continue
        rules = [(e["ruleId"], e["kind"], e["delta"]) for e in link["breakdownJson"] if e["kind"] != "clamp"]
        part = [ease(step - k) for k in range(len(rules))]
        peak = sum(delta * p for (_, _, delta), p in zip(rules, part, strict=True) if delta > 0)
        lost = sum(-delta * p for (_, _, delta), p in zip(rules, part, strict=True) if delta < 0)
        x = 0.0
        for (rule, kind, delta), p in zip(rules, part, strict=True):
            if delta < 0 or p <= 0:
                continue
            width = delta * p
            inside = min(width, max(0.0, 100 - x))
            bar = {"height": .62, "edgecolor": "#ffffff", "linewidth": 1.2}
            ax.barh(y, inside, left=x, color=BLUE, **bar)
            ax.barh(y, width - inside, left=x + inside, color=CUT, **bar)
            free = min(x + width, peak - lost, 100) - x  # what stays visible after the deductions and below the limit
            if p == 1 and delta >= 10 and free > 7:
                label = f"+{delta} {RULES[rule][pl]}" if kind == "base" and free > 24 else f"+{delta}"
                ax.text(x + free / 2, y, label, ha="center", va="center", fontsize=7.5, color="#ffffff")
            x += width
        if lost > 0:
            ax.barh(y, lost, left=peak - lost, height=.62, color=ROSE, edgecolor="#ffffff", linewidth=1.2)
            shown = [(r, d) for (r, _, d), p in zip(rules, part, strict=True) if d < 0 and p > .5]
            reasons = ", ".join(f"{delta} {RULES[rule][pl]}" for rule, delta in shown)
            ax.text(peak + 1.5, y, reasons, va="center", fontsize=7.5, color=BRICK)
        if final:
            ax.text(128, y, str(link["score"]), ha="right", va="center", fontsize=11, fontweight="bold", color=BLUE)
    ax.axvline(100, color="#808080", linewidth=1, linestyle=(0, (4, 3)))
    ax.text(101, top + .5, "do 100" if pl else "cut at 100", ha="left", va="center", fontsize=7.5, color=GREY)
    ax.set(
        xlim=(0, 130), ylim=(-.6, top + .9), yticks=[], xticks=[0, 20, 40, 60, 80, 100],
        xlabel="punkty" if pl else "points",
        title="Ocena 10 adresów, reguła po regule" if pl else "Score of the 10 addresses, rule by rule",
    )
    ax.grid(axis="y", visible=False)
    ax.spines["left"].set_visible(True)


def draw_money(ax, money: list[tuple[str, list[datetime], list[float]]], part: float, final: bool, pl: bool) -> None:
    """The running sums as steps, up to the day that `part` (0 to 1) stands for."""
    first, last = datetime(2026, 10, 1), datetime(2026, 11, 12)
    now = first + (last - first) * part
    for level in (1000, 10000, 15000):
        ax.axhline(level, color="#808080", linewidth=1, linestyle=(0, (4, 3)))
        text = f"{level:,} EUR".replace(",", " " if pl else ",")
        ax.text(first + timedelta(hours=12), level + 220, text, fontsize=7.5, color=GREY, va="bottom")
    for (name, times, sums), color, side in zip(money, (BLUE, ORANGE), ("left", "right"), strict=True):
        px, py = [first], [0.0]
        for day, value in zip(times, sums, strict=True):
            if day <= now:
                px += [day, day]
                py += [py[-1], value]
        px.append(now)
        py.append(py[-1])
        ax.plot(px, py, color=color, linewidth=2)
        if final:
            at = times[-1] if side == "left" else px[-1]
            look = {"textcoords": "offset points", "ha": side, "fontsize": 8.5, "family": MONO}
            ax.annotate(name, (at, py[-1]), xytext=(-2, 5), color="#000000", **look)
    ticks = [datetime(2026, 10, 10), datetime(2026, 10, 24), datetime(2026, 11, 7)]
    ax.set(
        xlim=(first, last), ylim=(0, 17500), xticks=ticks, xticklabels=[f"{d.day}.{d.month:02d}" for d in ticks],
        yticks=[0, 5000, 10000, 15000], yticklabels=["0", "5", "10", "15"],
        ylabel="tys. EUR" if pl else "thousand EUR",
        title="Wysłane do usług wypłaty" if pl else "Sent to cash-out services",
    )


def score(lang: str) -> None:
    from wykres import _obraz, animacja, plt

    pl, links = lang == "pl", best_links()
    cashed = [c for c in RUN["chain"] if c["indicators"]["cashOut"]["detected"]]
    money = [(short(c["address"]["address"]), *cash_out_steps(c)) for c in cashed]
    most = max(sum(e["kind"] != "clamp" for e in link["breakdownJson"]) for link in links if not link["excludedReason"])
    per_rule, still = 6, 6  # frames for one rule, frames at the end that do not move
    n = most * per_rule + still
    frames = []
    for i in range(n):
        fig, (left, right) = plt.subplots(1, 2, figsize=(8.4, 4.1), width_ratios=[1.75, 1])
        step = (i + 1) / per_rule
        draw_scores(left, links, step, i >= n - still + 1, pl)
        draw_money(right, money, ease(i / (n - still)), i >= n - still + 1, pl)
        frames.append(_obraz(fig, 840))
    ms = [120] * (n - 1) + [4500]
    version = RUN["run"]["rulesVersion"]
    if pl:
        status = [f"sprawa demonstracyjna, dane syntetyczne, reguły {version}", "progi AML: 1 000, 10 000 i 15 000 EUR"]
    else:
        status = [f"demo case, synthetic data, rules {version}", "AML thresholds: 1,000, 10,000 and 15,000 EUR"]
    look = {"fps": ms, "status": status, "kolory": 40, "szer": 840, "lossy": 20}
    size = animacja(frames, OUT / f"score.{lang}.gif", "ocena.csv" if pl else "score.csv", "chart", **look)
    print("score", lang, n, "frames", size)


if __name__ == "__main__":
    what, *args = sys.argv[1:] or ["score"]
    if what == "score":
        for language in args or ["en", "pl"]:
            score(language)
    elif what == "event":
        event(*args)
    else:
        program(what, *args)
