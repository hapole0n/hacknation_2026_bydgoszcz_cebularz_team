"""Draws the pictures of the documentation from the saved demo runs, so that everybody can make them again.

    pip install pillow numpy matplotlib                    (ffmpeg for the banner, gifsicle makes the files smaller)
    python tools/make_assets.py score                      docs/assets/score.{en,pl}.gif
    python tools/make_assets.py demo en build/film-en      docs/assets/demo.en.gif from the frames of tools/capture.mjs
    python tools/make_assets.py banner HALL.mp4 STAGE.mp4  docs/assets/banner.gif (the clips are not in the repository)
    python tools/make_assets.py photo PHOTO                docs/assets/stage.jpg
"""
from __future__ import annotations

import json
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
import film  # noqa: E402
import okna as o  # noqa: E402
from okna import BLACK, NAVY, TEAL, WHITE, Box, Screen  # noqa: E402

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


def banner(hall: str, stage: str) -> None:
    fps = 8
    pw, ph = Screen.picture_size(268, 226)
    look = {"colors": 26, "strength": 22, "eq": "contrast=1.08:saturation=1.1"}
    clip = film.clip(hall, 0.0, 6.6, fps, pw, ph, cx=.5, cy=.5, **look)
    clip += film.clip(stage, 0.3, 3.9, fps, pw, ph, cx=.5, cy=.52, **look)
    n = len(clip)
    graph = graph_frames(n)
    base = Screen(840, 280)
    status = ["HackNation 2026", "Bydgoszcz, 21-22.11.2026"]
    c = base.window(10, 10, 292, 236, "kropka", "kropka", menu=["File", "View", "Help"], status=status)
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
    for i in range(n):
        s = base.copy()
        text = graph[i](Screen(10, 10), Box(0, 0, 10, 10))  # the status bar is a part of the window, so it comes first
        g = s.window(294, 16, 268, 226, "links.net", "chart", active=False, status=text)
        s.sunken(g)
        graph[i](s, g.pad(2))
        s.player(566, 24, 268, 226, "hall.avi", "camera", clip[i], i / (n - 1), f"00:{i // fps:02d}")
        s.taskbar([("kropka", "kropka"), ("chart", "links.net"), ("camera", "hall.avi")], "21.11.2026", active=2)
        frames.append(s)
    print("banner", n, "frames", film.save_gif(frames, OUT / "banner.gif", 1000 // fps, lossy=30))


# ---- the film of the program ----------------------------------------------------------------------------------------

def demo(lang: str, folder: str) -> None:
    src = Path(folder)
    d = json.loads((src / "frames.json").read_text(encoding="utf-8"))
    w, h = d["width"], d["height"]
    raw = np.stack([np.asarray(Image.open(src / f["file"]).convert("RGB")) for f in d["frames"]])
    pictures = film.dither_all(raw, 72, 0)
    del raw
    ms = [f["ms"] for f in d["frames"]]
    passed, frames = 0, []
    for f, picture in zip(d["frames"], pictures, strict=True):
        s = Screen(w + 24, h + 69, TEAL)
        c = s.window(6, 6, w + 12, s.h - 12, "kropka_demo.avi", "kropka")
        s.text(c.x + 8, c.y + 5, f["step"], "leadb", NAVY)
        s.progress(Box(c.r - 236, c.y + 4, 230, 19), passed / sum(ms))
        pic = Box(c.x + 2, c.y + 28, w, h)
        s.photo(pic, picture)
        s.cursor(pic.x + f["pointer"][0], pic.y + f["pointer"][1])
        passed += f["ms"]
        frames.append(s)
    print("demo", lang, len(frames), "frames", film.save_gif(frames, OUT / f"demo.{lang}.gif", ms, k=1, lossy=20))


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


def photo(path: str) -> None:
    from wykres import okno

    im = o.fit(Image.open(path).convert("RGB"), 1200, 720, .5, .45)
    okno(im, OUT / "stage.jpg", "hacknation_2026.bmp", "camera_photo", status=["Bydgoszcz, 22.11.2026"], szer=1200)


if __name__ == "__main__":
    what, *args = sys.argv[1:] or ["score"]
    if what == "score":
        for language in args or ["en", "pl"]:
            score(language)
    else:
        {"banner": banner, "demo": demo, "photo": photo}[what](*args)
