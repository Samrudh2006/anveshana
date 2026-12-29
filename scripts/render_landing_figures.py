#!/usr/bin/env python3
"""Draw the two pictures the landing page shows, from the records they stand on.

A picture on this page is a figure like any other: it may not carry a number that
no committed record states, and it may not carry a number under the wrong label.
Both rules are already enforced for text by results/figures.json and for SVG text
by docs/svg-claims.json; this script is what keeps the drawings themselves honest,
because it reads the same files the page's prose reads and writes the shapes from
them. A cell in the check matrix is a row of tests/results/accuracy-*.json, and a
node in the run-cost strip is an entry of results/figures.json. Change the record
and the picture stops matching until this runs again.

    python3 scripts/render_landing_figures.py           # write art/*.svg
    python3 scripts/render_landing_figures.py --check   # fail when a drawing disagrees

Colours are the palette's own values, repeated here because a standalone SVG in an
<img> cannot resolve var() from the page that shows it. That is the same exception
art/register-band.svg already takes; the page's own stylesheets have no literals.
"""

from __future__ import annotations

import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

PAPER = "#FFFBF2"
INK = "#241A12"
MUTED = "#6E6050"
MUTED2 = "#A08B72"
SUNKEN = "#F4EAD8"
LINE = "#E2D3B8"
ACCENT = "#B04A16"
BAD = "#A3301C"

MONO = "'JetBrains Mono',ui-monospace,monospace"
SANS = "'Archivo',system-ui,sans-serif"
DISPLAY = "'Fraunces',Georgia,serif"

STYLE = """<style>
  text{font-family:%(mono)s;fill:%(muted)s}
  .k{font-size:11px;letter-spacing:.16em;text-transform:uppercase;fill:%(muted2)s}
  .lab{font-size:11px}
  .big{font-family:%(display)s;font-size:34px;fill:%(ink)s}
  .word{font-family:%(sans)s;font-size:13px;fill:%(ink)s}
  .huge{font-family:%(display)s;font-size:58px;fill:%(accent)s}
  .stat{font-family:%(display)s;font-size:32px;fill:%(ink)s}
  .flow{animation:flow 2.4s ease-in-out infinite}
  @keyframes flow{0%%,100%%{opacity:.55}50%%{opacity:1}}
  @media (prefers-reduced-motion:reduce){.flow{animation:none}}
</style>""" % dict(mono=MONO, display=DISPLAY, sans=SANS, muted=MUTED, muted2=MUTED2, ink=INK, accent=ACCENT)


def esc(text: str) -> str:
    return (str(text).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))


def run_record() -> dict:
    runs = sorted(os.path.relpath(p, ROOT) for p in
                  glob.glob(os.path.join(ROOT, "tests", "results", "accuracy-*.json")))
    if not runs:
        raise SystemExit("no run record at tests/results/accuracy-*.json")
    with open(os.path.join(ROOT, runs[-1]), encoding="utf-8") as fh:
        return json.load(fh)


def figures() -> dict:
    path = os.path.join(ROOT, "results", "figures.json")
    with open(path, encoding="utf-8") as fh:
        return {entry["name"]: entry["value"] for entry in json.load(fh)["figures"]}


def shorten(handle: str) -> str:
    """A handle with digits in it is drawn cut, the way the board above it draws them.

    A drawn number has to be owned by a figure, and a probe name is not a figure.
    """
    if not any(ch.isdigit() for ch in handle):
        return handle
    head = []
    for part in handle.split("-"):
        if any(ch.isdigit() for ch in part):
            break
        head.append(part)
    return "-".join(head) + "\u2026" if head else "\u2026"


# ---------------------------------------------------------------- check matrix

def check_matrix() -> str:
    record = run_record()
    rows = record["rows"]
    summary = record["summary"]

    handles, sites = [], []
    for row in rows:
        if row["handle"] not in handles:
            handles.append(row["handle"])
        if row["site"] not in sites:
            sites.append(row["site"])

    grid = {}
    for row in rows:
        tool, truth = row["tool"], row["truth"]
        if tool == "error":
            kind = "error"
        elif truth == "unverifiable":
            kind = "unverifiable"
        elif tool == truth:
            kind = "present" if truth == "exists" else "absent"
        else:
            kind = "wrong"
        grid[(row["handle"], row["site"])] = kind

    counts = {k: sum(1 for v in grid.values() if v == k)
              for k in ("present", "absent", "unverifiable", "error", "wrong")}

    # The picture must agree with the record's own summary before it is drawn.
    expect = {"present": summary["tp"], "absent": summary["tn"],
              "unverifiable": summary["unverifiable"], "error": summary["toolErrors"],
              "wrong": summary["fp"] + summary["fn"]}
    for kind, want in expect.items():
        if counts[kind] != want:
            raise SystemExit("matrix disagrees with the record: %s drawn %d, summary says %d"
                             % (kind, counts[kind], want))

    cell, gap = 32, 8
    pitch = cell + gap
    label_w, card_w = 172, 1040
    grid_x = 30 + label_w
    grid_y = 182
    grid_w = len(sites) * pitch - gap
    grid_h = len(handles) * pitch - gap
    card_h = grid_y + grid_h + 128

    out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" '
           'role="img" aria-labelledby="t">' % (card_w, card_h, card_w, card_h),
           '<title id="t">Every check in the handle accuracy run, one cell per check, grouped by '
           'handle down the side and by service across the top.</title>',
           STYLE,
           '<rect x=".5" y=".5" width="%d" height="%d" rx="10" fill="%s" stroke="%s"/>'
           % (card_w - 1, card_h - 1, PAPER, LINE)]

    out.append('<g><text class="k" x="30" y="40">every check in the run, one cell each</text></g>')

    for i, site in enumerate(sites):
        x = grid_x + i * pitch + cell / 2
        out.append('<text class="lab" transform="translate(%g,%d) rotate(-90)" '
                   'text-anchor="start">%s</text>' % (x + 4, grid_y - 14, esc(site)))

    for r, handle in enumerate(handles):
        y = grid_y + r * pitch
        out.append('<text class="lab" x="%d" y="%g" text-anchor="end" fill="%s">%s</text>'
                   % (grid_x - 14, y + cell / 2 + 4, MUTED, esc(shorten(handle))))
        for c, site in enumerate(sites):
            kind = grid[(handle, site)]
            x = grid_x + c * pitch
            out.append('<rect x="%d" y="%d" width="%d" height="%d" rx="3" fill="%s"/>'
                       % (x, y, cell, cell, SUNKEN))
            if kind == "present":
                out.append('<rect x="%d" y="%d" width="%d" height="%d" rx="3" '
                           'fill="%s"/>' % (x, y, cell, cell, ACCENT))
            elif kind == "absent":
                out.append('<rect x="%g" y="%g" width="%d" height="%d" rx="3" '
                           'fill="none" stroke="%s" stroke-width="1.8"/>'
                           % (x + .9, y + .9, cell - 1.8, cell - 1.8, INK))
            elif kind == "wrong":
                out.append('<rect x="%d" y="%d" width="%d" height="%d" rx="3" '
                           'fill="%s"/>' % (x, y, cell, cell, BAD))
            elif kind == "error":
                cx, cy, arm = x + cell / 2, y + cell / 2, 6
                out.append('<path d="M%g %gL%g %gM%g %gL%g %g" stroke="%s" '
                           'stroke-width="1.8" stroke-linecap="round"/>'
                           % (cx - arm, cy - arm, cx + arm, cy + arm,
                              cx + arm, cy - arm, cx - arm, cy + arm, BAD))
            else:
                out.append('<circle cx="%g" cy="%g" r="3.4" fill="%s"/>'
                           % (x + cell / 2, y + cell / 2, MUTED2))

    # The reading, in the space the grid leaves: the headline numbers, then what the blocks mean.
    px = grid_x + grid_w + 56
    out.append('<g><text class="huge" x="%d" y="%d">%s</text>'
               '<text class="k" x="%d" y="%d">checks in the run</text></g>'
               % (px, grid_y + 44, esc(summary["checksRun"]), px, grid_y + 66))
    out.append('<g><text class="stat" x="%d" y="%d">%s</text>'
               '<text class="lab" x="%d" y="%d" fill="%s">scored, of the checks run</text></g>'
               % (px, grid_y + 112, esc(summary["scored"]), px, grid_y + 132, MUTED))
    out.append('<g><text class="stat" x="%d" y="%d">%s</text>'
               '<text class="lab" x="%d" y="%d" fill="%s">accuracy on those</text></g>'
               % (px, grid_y + 182, esc(summary["accuracy"]), px, grid_y + 202, MUTED))
    lines = ["The top six handles exist, and",
             "their block fills. The bottom six",
             "were invented, so a service that",
             "reports one has made a mistake.",
             "None did. Where a service could",
             "not settle a name it is a dot;",
             "where a request never answered,",
             "it is a cross. Both stay in the",
             "picture."]
    for i, line in enumerate(lines):
        out.append('<text class="lab" x="%d" y="%d" fill="%s">%s</text>'
                   % (px, grid_y + 250 + i * 21, MUTED, esc(line)))

    legend = [
        ("present", "%s confirmed present" % summary["tp"]),
        ("absent", "%s confirmed absent" % summary["tn"]),
        ("unverifiable", "%s no verdict possible" % summary["unverifiable"]),
        ("error", "%s source failed" % summary["toolErrors"]),
    ]
    lx, ly = 30, grid_y + grid_h + 56
    for kind, head in legend:
        if kind == "present":
            out.append('<rect x="%d" y="%d" width="15" height="15" rx="3" fill="%s"/>'
                       % (lx, ly - 12, ACCENT))
        elif kind == "absent":
            out.append('<rect x="%d" y="%d" width="13.5" height="13.5" rx="3" fill="none" '
                       'stroke="%s" stroke-width="1.8"/>' % (lx + 1, ly - 11, INK))
        elif kind == "error":
            out.append('<path d="M%g %gL%g %gM%g %gL%g %g" stroke="%s" stroke-width="1.8" '
                       'stroke-linecap="round"/>' % (lx + 2, ly - 10, lx + 13, ly + 1,
                                                     lx + 13, ly - 10, lx + 2, ly + 1, BAD))
        else:
            out.append('<circle cx="%d" cy="%d" r="3.4" fill="%s"/>' % (lx + 8, ly - 4, MUTED2))
        out.append('<g><text class="word" x="%d" y="%d">%s</text></g>'
                   % (lx + 26, ly, esc(head)))
        lx += 250

    out.append('<text class="lab" x="30" y="%d" fill="%s">One row per handle, one column per '
               'service, from the committed run record.</text>'
               % (card_h - 22, MUTED2))
    out.append("</svg>")
    return "\n".join(out) + "\n"


# ------------------------------------------------------------------ run cost

def run_cost() -> str:
    figs = figures()
    nodes = [
        ("public endpoints", figs["Public endpoints queried"], "asked about one subject", ACCENT),
        ("requests in a full test run", figs["Source requests in a full test run"],
         "every one recorded", INK),
        ("bytes gzipped, in the run", figs["Total payload gzipped"], "for the whole subject", INK),
        ("bytes stored on a server", figs["Server-side storage"], "cases live in the browser", ACCENT),
    ]
    def headline(value: str) -> str:
        """The number itself: the unit is the node's label, not part of the value."""
        found = re.search(r"\d[\d,]*(?:\.\d+)?", str(value))
        return found.group(0) if found else str(value)

    card_w, card_h = 1040, 236
    node_w, node_h, gap = 214, 108, 48
    x0 = (card_w - (len(nodes) * node_w + (len(nodes) - 1) * gap)) / 2
    y0 = 62

    out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" '
           'role="img" aria-labelledby="t">' % (card_w, card_h, card_w, card_h),
           '<title id="t">What one run costs: the public endpoints it asks, the requests it '
           'sends, the payload it downloads and the bytes it leaves on a server.</title>',
           STYLE,
           '<rect x=".5" y=".5" width="%d" height="%d" rx="10" fill="%s" stroke="%s"/>'
           % (card_w - 1, card_h - 1, PAPER, LINE),
           '<g><text class="k" x="30" y="38">what one run costs</text></g>']

    for i, (label, value, note, colour) in enumerate(nodes):
        x = x0 + i * (node_w + gap)
        out.append('<g><rect x="%g" y="%d" width="%d" height="%d" rx="8" fill="%s" stroke="%s"/>'
                   '<text class="k" x="%g" y="%d" style="font-size:10px">%s</text>'
                   '<text class="big" x="%g" y="%d" fill="%s">%s</text>'
                   '<text class="lab" x="%g" y="%d" fill="%s">%s</text></g>'
                   % (x, y0, node_w, node_h, PAPER, LINE,
                      x + 18, y0 + 26, esc(label),
                      x + 18, y0 + 66, colour, esc(headline(value)),
                      x + 18, y0 + 90, MUTED2, esc(note)))
        if i < len(nodes) - 1:
            ax = x + node_w + 10
            out.append('<path class="flow" d="M%g %gH%gM%g %gL%g %gM%g %gL%g %g" stroke="%s" '
                       'stroke-width="1.4" fill="none" stroke-linecap="round"/>'
                       % (ax, y0 + node_h / 2, ax + gap - 20,
                          ax + gap - 26, y0 + node_h / 2 - 5, ax + gap - 20, y0 + node_h / 2,
                          ax + gap - 26, y0 + node_h / 2 + 5, ax + gap - 20, y0 + node_h / 2,
                          MUTED2))

    out.append('<text class="lab" x="30" y="%d" fill="%s">FACTS.md, from npm test. '
               'The four numbers are the whole cost of a subject.</text>'
               % (card_h - 20, MUTED2))
    out.append("</svg>")
    return "\n".join(out) + "\n"


# ------------------------------------------------------------- head to head

def compare_bars() -> str:
    path = os.path.join(ROOT, "tests", "results", "head-to-head-2026-12-27.json")
    with open(path, encoding="utf-8") as fh:
        scores = json.load(fh)["scores"]
    tools = [("anveshana", "anveshana", ACCENT),
             ("sherlock", "Sherlock", INK),
             ("maigret", "Maigret", INK)]

    card_w, card_h = 1040, 348
    track_x, track_w, bar_h = 214, 640, 18
    out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" '
           'role="img" aria-labelledby="t">' % (card_w, card_h, card_w, card_h),
           '<title id="t">The same handles put through this tool, Sherlock and Maigret on one '
           'machine, drawn as the share of the checks each got right.</title>',
           STYLE,
           '<rect x=".5" y=".5" width="%d" height="%d" rx="10" fill="%s" stroke="%s"/>'
           % (card_w - 1, card_h - 1, PAPER, LINE),
           '<g><text class="k" x="30" y="40">share of the checks each tool got right</text></g>']

    for i, (key, label, colour) in enumerate(tools):
        y = 96 + i * 74
        pct = float(scores[key]["accuracy"])
        # One group per row, so the number and the name it belongs to are read together.
        out.append('<g><text class="word" x="30" y="%d">%s</text>'
                   '<rect x="%d" y="%d" width="%d" height="%d" rx="3" fill="%s"/>'
                   '<rect x="%d" y="%d" width="%.1f" height="%d" rx="3" fill="%s"/>'
                   '<text class="stat" x="%d" y="%d">%.1f%%</text></g>'
                   % (y + 14, esc(label),
                      track_x, y, track_w, bar_h, SUNKEN,
                      track_x, y, track_w * pct / 100.0, bar_h, colour,
                      track_x + track_w + 26, y + 18, pct))

    out.append('<text class="lab" x="30" y="%d" fill="%s">Each bar is the share of the checks '
               'that tool got right, out of the rows it could score at all.</text>'
               % (card_h - 46, MUTED))
    out.append('<text class="lab" x="30" y="%d" fill="%s">COMPARISON.md carries the method, the '
               'conditions and the rows this tool lost.</text>' % (card_h - 24, MUTED2))
    out.append("</svg>")
    return "\n".join(out) + "\n"


DRAWINGS = {
    os.path.join("art", "check-matrix.svg"): check_matrix,
    os.path.join("art", "run-cost.svg"): run_cost,
    os.path.join("art", "compare-bars.svg"): compare_bars,
}


def main(argv: list[str]) -> int:
    check = "--check" in argv
    drift = 0
    for rel, build in DRAWINGS.items():
        path = os.path.join(ROOT, rel)
        want = build()
        have = open(path, encoding="utf-8").read() if os.path.isfile(path) else ""
        if want == have:
            print("ok    %s" % rel)
            continue
        if check:
            print("DRIFT %s: the drawing does not match the records it is built from" % rel)
            drift += 1
            continue
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(want)
        print("wrote %s" % rel)
    if check and drift:
        return 1
    return 0




# ------------------------------------------------------------- phone layouts

# A 1040px drawing on a 390px screen either shrinks to unreadable or scrolls
# sideways, and both read as a broken band. Each drawing gets a narrow layout
# instead: same records, same numbers, stacked so it fits the phone without
# scrolling. <picture> swaps them at 720px.

PHONE = 390


def phone_style() -> str:
    return """<style>
  text{font-family:%(mono)s;fill:%(muted)s}
  .k{font-size:10px;letter-spacing:.14em;text-transform:uppercase;fill:%(muted2)s}
  .lab{font-size:11px}
  .stat{font-family:%(display)s;font-size:26px;fill:%(ink)s}
  .huge{font-family:%(display)s;font-size:40px;fill:%(accent)s}
  .word{font-family:%(sans)s;font-size:13px;fill:%(ink)s}
  .flow{animation:flow 2.4s ease-in-out infinite}
  @keyframes flow{0%%,100%%{opacity:.55}50%%{opacity:1}}
  @media (prefers-reduced-motion:reduce){.flow{animation:none}}
</style>""" % dict(mono=MONO, display=DISPLAY, sans=SANS, muted=MUTED, muted2=MUTED2, ink=INK, accent=ACCENT)


def _phone_shell(height: int, title: str):
    return ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" '
            'role="img" aria-labelledby="t">' % (PHONE, height, PHONE, height),
            '<title id="t">%s</title>' % esc(title),
            phone_style(),
            '<rect x=".5" y=".5" width="%d" height="%d" rx="10" fill="%s" stroke="%s"/>'
            % (PHONE - 1, height - 1, PAPER, LINE)]


def check_matrix_phone() -> str:
    record = run_record()
    rows, summary = record["rows"], record["summary"]
    handles, sites = [], []
    for row in rows:
        if row["handle"] not in handles:
            handles.append(row["handle"])
        if row["site"] not in sites:
            sites.append(row["site"])
    grid = {}
    for row in rows:
        tool, truth = row["tool"], row["truth"]
        grid[(row["handle"], row["site"])] = (
            "error" if tool == "error" else
            "unverifiable" if truth == "unverifiable" else
            ("present" if truth == "exists" else "absent") if tool == truth else "wrong")

    cell, gap = 17, 5
    pitch = cell + gap
    label_w = 82
    grid_x = 14 + label_w
    grid_y = 138
    grid_w = len(sites) * pitch - gap
    grid_h = len(handles) * pitch - gap
    height = grid_y + grid_h + 128
    out = _phone_shell(height, "Every check in the handle accuracy run, one cell each, at phone width.")

    out.append('<g><text class="k" x="14" y="28">every check in the run</text>'
               '<text class="huge" x="14" y="72">%s</text>'
               '<text class="lab" x="%d" y="70" style="fill:%s">checks in the run,<tspan x="%d" dy="15">'
               '%s of them scored</tspan></text></g>'
               % (esc(summary["checksRun"]), 14 + 76, MUTED, 14 + 76, esc(summary["scored"])))

    for i, site in enumerate(sites):
        x = grid_x + i * pitch + cell / 2
        out.append('<text transform="translate(%g,%d) rotate(-90)" text-anchor="start" '
                   'style="font-size:8px;fill:%s">%s</text>'
                   % (x + 3, grid_y - 8, MUTED2, esc(site[:10])))
    for r, handle in enumerate(handles):
        y = grid_y + r * pitch
        out.append('<text x="%d" y="%g" text-anchor="end" style="font-size:9.5px">%s</text>'
                   % (grid_x - 8, y + cell / 2 + 3.5, esc(shorten(handle)[:13])))
        for c, site in enumerate(sites):
            kind = grid[(handle, site)]
            x = grid_x + c * pitch
            out.append('<rect x="%d" y="%d" width="%d" height="%d" rx="2" fill="%s"/>'
                       % (x, y, cell, cell, SUNKEN))
            if kind == "present":
                out.append('<rect x="%d" y="%d" width="%d" height="%d" rx="2" fill="%s"/>'
                           % (x, y, cell, cell, ACCENT))
            elif kind == "absent":
                out.append('<rect x="%g" y="%g" width="%d" height="%d" rx="2" fill="none" '
                           'stroke="%s" stroke-width="1.4"/>'
                           % (x + .7, y + .7, cell - 1.4, cell - 1.4, INK))
            elif kind == "wrong":
                out.append('<rect x="%d" y="%d" width="%d" height="%d" rx="2" fill="%s"/>'
                           % (x, y, cell, cell, BAD))
            elif kind == "error":
                cx, cy, arm = x + cell / 2, y + cell / 2, 3.6
                out.append('<path d="M%g %gL%g %gM%g %gL%g %g" stroke="%s" stroke-width="1.4" '
                           'stroke-linecap="round"/>'
                           % (cx - arm, cy - arm, cx + arm, cy + arm,
                              cx + arm, cy - arm, cx - arm, cy + arm, BAD))
            else:
                out.append('<circle cx="%g" cy="%g" r="2" fill="%s"/>'
                           % (x + cell / 2, y + cell / 2, MUTED2))

    ly = grid_y + grid_h + 34
    for i, (kind, head) in enumerate([
            ("present", "%s confirmed present" % summary["tp"]),
            ("absent", "%s confirmed absent" % summary["tn"]),
            ("unverifiable", "%s no verdict" % summary["unverifiable"]),
            ("error", "%s source failed" % summary["toolErrors"])]):
        lx = 14 + (i % 2) * 186
        y = ly + (i // 2) * 30
        if kind == "present":
            out.append('<rect x="%d" y="%d" width="12" height="12" rx="2" fill="%s"/>' % (lx, y - 10, ACCENT))
        elif kind == "absent":
            out.append('<rect x="%d" y="%d" width="10.5" height="10.5" rx="2" fill="none" stroke="%s" '
                       'stroke-width="1.4"/>' % (lx + 1, y - 9, INK))
        elif kind == "error":
            out.append('<path d="M%g %gL%g %gM%g %gL%g %g" stroke="%s" stroke-width="1.4" '
                       'stroke-linecap="round"/>' % (lx + 2, y - 8, lx + 10, y,
                                                     lx + 10, y - 8, lx + 2, y, BAD))
        else:
            out.append('<circle cx="%d" cy="%d" r="2" fill="%s"/>' % (lx + 6, y - 4, MUTED2))
        out.append('<g><text class="lab" x="%d" y="%d">%s</text></g>' % (lx + 20, y, esc(head)))

    out.append('<text class="lab" x="14" y="%d" style="fill:%s">One row per handle, one column per '
               'service.</text>' % (height - 16, MUTED2))
    out.append("</svg>")
    return "\n".join(out) + "\n"


def run_cost_phone() -> str:
    figs = figures()
    nodes = [
        ("public endpoints", figs["Public endpoints queried"], ACCENT),
        ("requests in a full test run", figs["Source requests in a full test run"], INK),
        ("bytes gzipped", figs["Total payload gzipped"], INK),
        ("bytes stored on a server", figs["Server-side storage"], ACCENT),
    ]
    node_h, gap = 62, 26
    height = 54 + len(nodes) * node_h + (len(nodes) - 1) * gap + 26
    out = _phone_shell(height, "What one run costs, stacked: the endpoints it asks, the requests it "
                               "sends, the payload it downloads and the bytes it leaves on a server.")
    out.append('<g><text class="k" x="14" y="30">what one run costs</text></g>')
    for i, (label, value, colour) in enumerate(nodes):
        y = 50 + i * (node_h + gap)
        found = re.search(r"\d[\d,]*(?:\.\d+)?", str(value))
        out.append('<g><rect x="14" y="%d" width="%d" height="%d" rx="8" fill="%s" stroke="%s"/>'
                   '<text class="k" x="28" y="%d" style="font-size:9px">%s</text>'
                   '<text class="stat" x="28" y="%d" fill="%s">%s</text></g>'
                   % (y, PHONE - 28, node_h, PAPER, LINE,
                      y + 22, esc(label), y + 48, colour, esc(found.group(0) if found else value)))
        if i < len(nodes) - 1:
            cx = PHONE / 2
            out.append('<path class="flow" d="M%g %gV%gM%g %gL%g %gM%g %gL%g %g" stroke="%s" '
                       'stroke-width="1.3" fill="none" stroke-linecap="round"/>'
                       % (cx, y + node_h + 4, y + node_h + gap - 6,
                          cx - 5, y + node_h + gap - 12, cx, y + node_h + gap - 6,
                          cx + 5, y + node_h + gap - 12, cx, y + node_h + gap - 6, MUTED2))
    out.append("</svg>")
    return "\n".join(out) + "\n"


def compare_bars_phone() -> str:
    path = os.path.join(ROOT, "tests", "results", "head-to-head-2026-12-27.json")
    with open(path, encoding="utf-8") as fh:
        scores = json.load(fh)["scores"]
    tools = [("anveshana", "anveshana", ACCENT), ("sherlock", "Sherlock", INK),
             ("maigret", "Maigret", INK)]
    row_h = 66
    height = 60 + len(tools) * row_h + 24
    out = _phone_shell(height, "The share of the checks each tool got right: this tool, Sherlock and "
                               "Maigret on the same handles.")
    out.append('<g><text class="k" x="14" y="30">share of the checks each got right</text></g>')
    for i, (key, label, colour) in enumerate(tools):
        y = 50 + i * row_h
        pct = float(scores[key]["accuracy"])
        out.append('<g><text class="word" x="14" y="%d">%s</text>'
                   '<text class="stat" x="%d" y="%d" text-anchor="end">%.1f%%</text>'
                   '<rect x="14" y="%d" width="%d" height="12" rx="2" fill="%s"/>'
                   '<rect x="14" y="%d" width="%.1f" height="12" rx="2" fill="%s"/></g>'
                   % (y + 12, esc(label), PHONE - 14, y + 12, pct,
                      y + 24, PHONE - 28, SUNKEN, y + 24, (PHONE - 28) * pct / 100.0, colour))
    out.append("</svg>")
    return "\n".join(out) + "\n"


DRAWINGS[os.path.join("art", "check-matrix-phone.svg")] = check_matrix_phone
DRAWINGS[os.path.join("art", "run-cost-phone.svg")] = run_cost_phone
DRAWINGS[os.path.join("art", "compare-bars-phone.svg")] = compare_bars_phone


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
