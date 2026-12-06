#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""職場俯瞰図（簡易版）の書き出しコード FUKANZU1:... から PDF と Excel を作る。

使い方:
  python3 make_export.py code.txt                 # コードを書いたファイル
  pbpaste | python3 make_export.py -              # 標準入力から
  python3 make_export.py code.txt -o out --name floor --date 2026-12-06

出力: <out>/<name>.pdf（A4横）, <out>/<name>.xlsx, <out>/<name>_plan.png, <name>_iso.png
必要: python3, reportlab, svglib, openpyxl, pillow, pdftoppm（poppler）。日本語フォントは fonts/ の BIZ UDPゴシック（PDFに埋め込み）
幾何の計算はページ（職場俯瞰図：フロアをつくる）の TypeScript と同じ手順を移植したもの。
"""
import argparse, base64, datetime, html, json, math, os, re, subprocess, sys

OT, PT, MINR = 150, 100, 1500
T = {
 "desk": dict(name="事務机", w=1000, d=700, h=720, c="#e8c08a", s="机"),
 "chair": dict(name="椅子", w=500, d=500, h=880, c="#7f9fd6", s=""),
 "table": dict(name="会議テーブル", w=1800, d=900, h=700, c="#f1ede4", s="テーブル"),
 "shelf": dict(name="書棚", w=900, d=400, h=1350, c="#c99560", s="棚"),
 "cabinet": dict(name="キャビネット", w=900, d=400, h=1050, c="#dfe2e6", s="収納"),
 "whiteboard": dict(name="ホワイトボード", w=1800, d=100, h=1500, c="#ffffff", s=""),
 "printer": dict(name="複合機", w=650, d=700, h=1000, c="#e4e7eb", s="複合機"),
}
ROOM_COLORS = {"事務室": "#f3d6a4", "会議室": "#cfe1f3", "応接室": "#d5eacd", "給湯室": "#cdeaea", "倉庫": "#e2e2df", "廊下": "#ede1cc"}
SIDE_NAME = {"N": "北（上）の壁", "S": "南（下）の壁", "W": "西（左）の壁", "E": "東（右）の壁"}
STYLE_NAME = {"hinge": "開き戸", "slide": "引き戸", "auto": "自動ドア"}
FONT = "JP"


def jr(x): return math.floor(x + 0.5)  # JavaScript の Math.round
def clamp(v, a, b): return max(a, min(b, v))
def snapn(v, s): return jr(v / s) * s
def room_color(n): return ROOM_COLORS.get(n, "#f3e8d2")
def style_of(s): return s if s in ("slide", "auto") else "hinge"
def esc(s): return html.escape(str(s), quote=True)
def area(r): return (r["x1"] - r["x0"]) * (r["y1"] - r["y0"]) / 1e6


def shade(h, k):
    n = int(h[1:], 16)
    def f(v): return max(0, min(255, jr(v * (1 + k) if k < 0 else v + (255 - v) * k)))
    return "#%02x%02x%02x" % (f(n >> 16), f(n >> 8 & 255), f(n & 255))


# ===== コードの読み取り =====
def decode(text):
    t = text.strip()
    i = t.find("FUKANZU1:")
    if i < 0:
        raise SystemExit("コードの先頭に FUKANZU1: が見つかりません。ページの「書き出し」のコードを全部コピーしてください。")
    body = re.sub(r"\s+", "", t[i + 9:])
    if body.startswith("{"):
        return json.loads(body)
    body = body.replace("-", "+").replace("_", "/")
    body += "=" * (-len(body) % 4)
    try:
        return json.loads(base64.b64decode(body).decode("utf-8"))
    except Exception as e:  # 貼り付けで途中が欠けた場合など
        raise SystemExit("コードを読み取れませんでした（途中で切れていませんか？）: %s" % e)


def parse_tree(node):
    """JSON の木 → ページと同じ形（split は先行順に n0,n1.. の id）"""
    cnt = {"s": 0, "l": 0}
    def go(n):
        if isinstance(n, list):
            sid = "n%d" % cnt["s"]; cnt["s"] += 1
            a = go(n[3]); b = go(n[4])
            return dict(k="split", id=sid, dir=n[0], r=float(n[1]), wall=bool(n[2]), a=a, b=b)
        cnt["l"] += 1
        return dict(k="leaf", id="L%d" % cnt["l"])
    return go(node)


# ===== 部屋割り（分割の木） =====
def min_ext(n, axis):
    if n["k"] == "leaf": return MINR
    a, b = min_ext(n["a"], axis), min_ext(n["b"], axis)
    return a + b if n["dir"] == axis else max(a, b)


def layout_tree(root, W, D):
    rooms, bounds = [], []
    def walk(n, r):
        if n["k"] == "leaf":
            rooms.append(dict(id=n["id"], **r)); return
        v = n["dir"] == "v"
        s0, s1 = (r["x0"], r["x1"]) if v else (r["y0"], r["y1"])
        lo, hi = s0 + min_ext(n["a"], n["dir"]), s1 - min_ext(n["b"], n["dir"])
        at = s0 + (s1 - s0) * n["r"]
        want = at
        if hi >= lo: at = clamp(at, lo, hi)
        else: lo = hi = at
        at = clamp(jr(at), s0 + 1, s1 - 1)
        bounds.append(dict(id=n["id"], dir=n["dir"], at=at, a0=r["y0"] if v else r["x0"], a1=r["y1"] if v else r["x1"], wall=n["wall"], pr=r, lo=lo, hi=hi, want=want))
        walk(n["a"], dict(r, x1=at) if v else dict(r, y1=at))
        walk(n["b"], dict(r, x0=at) if v else dict(r, y0=at))
    walk(root, dict(x0=0, y0=0, x1=W, y1=D))
    return rooms, bounds


def spaces_of(rooms, bounds):
    par = {r["id"]: r["id"] for r in rooms}
    def f(x):
        while par[x] != x:
            par[x] = par[par[x]]; x = par[x]
        return x
    for b in bounds:
        if b["wall"]: continue
        v = b["dir"] == "v"
        A = [r for r in rooms if abs((r["x1"] if v else r["y1"]) - b["at"]) < 1]
        B = [r for r in rooms if abs((r["x0"] if v else r["y0"]) - b["at"]) < 1]
        for p in A:
            for q in B:
                ov = min(p["y1"] if v else p["x1"], q["y1"] if v else q["x1"], b["a1"]) - max(p["y0"] if v else p["x0"], q["y0"] if v else q["x0"], b["a0"])
                if ov > 1: par[f(p["id"])] = f(q["id"])
    return {r["id"]: f(r["id"]) for r in rooms}


def room_at(rooms, x, y):
    for r in rooms:
        if r["x0"] <= x < r["x1"] and r["y0"] <= y < r["y1"]: return r
    return None


# ===== ドア =====
def side_len(s, W, D): return W if s in "NS" else D


def doors_of(W, D, ents, pdoors, bounds):
    out = []
    for i, e in enumerate(ents):
        ln = side_len(e["side"], W, D)
        if ln < e["w"] + 100: continue
        pos = clamp(e["pos"], 0, ln - e["w"])
        d, c, sg = {"N": ("h", 0, 1), "S": ("h", D, -1), "W": ("v", 0, 1), "E": ("v", W, -1)}[e["side"]]
        out.append(dict(id="E%d" % (i + 1), kind="ent", ref=e["side"], dir=d, c=c, s0=pos, w=e["w"], sg=sg * (-1 if e["flip"] else 1), style=e["style"], thick=OT, src=e))
    for i, d in enumerate(pdoors):
        b = next((q for q in bounds if q["id"] == d["part"]), None)
        if not b or not b["wall"]: continue
        ln = b["a1"] - b["a0"]
        if ln < d["w"] + 100: continue
        out.append(dict(id="D%d" % (i + 1), kind="pdoor", ref=b["id"], dir=b["dir"], c=b["at"], s0=b["a0"] + clamp(d["pos"], 0, ln - d["w"]), w=d["w"], sg=-1 if d["flip"] else 1, style=d["style"], thick=PT, src=d))
    return out


def solids_of(W, D, bounds, doors):
    out = []
    def pieces(lo, hi, ref, mk, k):
        ops = sorted([(g["s0"], g["s0"] + g["w"]) for g in doors if g["ref"] == ref])
        cur = lo
        for a, b in ops:
            if a - cur > 1: out.append(dict(mk(cur, a), k=k, id=ref))
            cur = max(cur, b)
        if hi - cur > 1: out.append(dict(mk(cur, hi), k=k, id=ref))
    pieces(-OT, W + OT, "N", lambda a, b: dict(x0=a, x1=b, y0=-OT, y1=0), "outer")
    pieces(-OT, W + OT, "S", lambda a, b: dict(x0=a, x1=b, y0=D, y1=D + OT), "outer")
    pieces(0, D, "W", lambda a, b: dict(x0=-OT, x1=0, y0=a, y1=b), "outer")
    pieces(0, D, "E", lambda a, b: dict(x0=W, x1=W + OT, y0=a, y1=b), "outer")
    for s in bounds:
        if not s["wall"]: continue
        if s["dir"] == "v": mk = lambda a, b, s=s: dict(x0=s["at"] - PT / 2, x1=s["at"] + PT / 2, y0=a, y1=b)
        else: mk = lambda a, b, s=s: dict(x0=a, x1=b, y0=s["at"] - PT / 2, y1=s["at"] + PT / 2)
        pieces(s["a0"], s["a1"], s["id"], mk, "part")
    return out


def arc_path(g):
    if g["dir"] == "h":
        H = (g["s0"], g["c"]); Tp = (g["s0"], g["c"] + g["sg"] * g["w"]); E = (g["s0"] + g["w"], g["c"])
    else:
        H = (g["c"], g["s0"]); Tp = (g["c"] + g["sg"] * g["w"], g["s0"]); E = (g["c"], g["s0"] + g["w"])
    cr = (Tp[0] - H[0]) * (E[1] - H[1]) - (Tp[1] - H[1]) * (E[0] - H[0])
    return H, Tp, E, (1 if cr > 0 else 0)


def wall_band(g, a0, a1):
    t = min(g["thick"] * 0.72, 90); lo, hi = min(a0, a1), max(a0, a1)
    if g["dir"] == "h": return dict(x0=lo, x1=hi, y0=g["c"] - t / 2, y1=g["c"] + t / 2)
    return dict(y0=lo, y1=hi, x0=g["c"] - t / 2, x1=g["c"] + t / 2)


def leaf_rects(g):
    if g["style"] == "auto":
        pw, gap = g["w"] * 0.42, 50
        return [wall_band(g, g["s0"] + gap - pw, g["s0"] + gap), wall_band(g, g["s0"] + g["w"] - gap, g["s0"] + g["w"] - gap + pw)]
    pw = g["w"] * 0.85
    return [wall_band(g, g["s0"] - pw + 70, g["s0"] + 70)]


def front_zone(g, depth):
    if g["dir"] == "h":
        return dict(x0=g["s0"], x1=g["s0"] + g["w"], y0=g["c"] if g["sg"] > 0 else g["c"] - depth, y1=g["c"] + depth if g["sg"] > 0 else g["c"])
    return dict(y0=g["s0"], y1=g["s0"] + g["w"], x0=g["c"] if g["sg"] > 0 else g["c"] - depth, x1=g["c"] + depth if g["sg"] > 0 else g["c"])


def door_iso_boxes(g):
    t = max(40, g["thick"] * 0.5); z1 = 850
    col = {"auto": "#b8dceb", "slide": "#d8d4cc"}.get(g["style"], "#c98d5a")
    top = {"auto": "#d7f0f7", "slide": "#e8e4dc"}.get(g["style"], "#d6a06b")
    def box(a0, a1):
        if g["dir"] == "h": return dict(x0=a0, x1=a1, y0=g["c"] - t / 2, y1=g["c"] + t / 2, z0=0, z1=z1, col=col, top=top)
        return dict(y0=a0, y1=a1, x0=g["c"] - t / 2, x1=g["c"] + t / 2, z0=0, z1=z1, col=col, top=top)
    if g["style"] == "auto":
        m = g["s0"] + g["w"] / 2
        return [box(g["s0"], m - 20), box(m + 20, g["s0"] + g["w"])]
    return [box(g["s0"], g["s0"] + g["w"])]


# ===== 家具 =====
def fp(it):
    t = T[it["type"]]; sw = it["rot"] in (90, 270)
    return dict(x0=it["x"], y0=it["y"], x1=it["x"] + (t["d"] if sw else t["w"]), y1=it["y"] + (t["w"] if sw else t["d"]))


def local_box(it, u0, u1, v0, v1):
    f = fp(it); r = it["rot"]
    if r == 0: return dict(x0=f["x0"] + u0, x1=f["x0"] + u1, y0=f["y0"] + v0, y1=f["y0"] + v1)
    if r == 90: return dict(x0=f["x1"] - v1, x1=f["x1"] - v0, y0=f["y0"] + u0, y1=f["y0"] + u1)
    if r == 180: return dict(x0=f["x1"] - u1, x1=f["x1"] - u0, y0=f["y1"] - v1, y1=f["y1"] - v0)
    return dict(x0=f["x0"] + v0, x1=f["x0"] + v1, y0=f["y1"] - u1, y1=f["y1"] - u0)


def item_boxes(it):
    t = T[it["type"]]; w, d, h = t["w"], t["d"], t["h"]; o = []
    def B(u0, u1, v0, v1, z0, z1, col, top=None):
        o.append(dict(local_box(it, u0, u1, v0, v1), z0=z0, z1=z1, col=col, top=top))
    k = it["type"]
    if k == "desk": B(30, w - 30, 40, d - 40, 0, 690, "#dcd6cc"); B(0, w, 0, d, 690, 720, "#e9c28c"); B(w / 2 - 270, w / 2 + 270, 60, 90, 720, 1060, "#3a4556")
    elif k == "chair": B(w / 2 - 50, w / 2 + 50, d / 2 - 50, d / 2 + 50, 0, 380, "#5a6470"); B(40, w - 40, 40, d - 90, 380, 450, "#6f8fcf"); B(55, w - 55, d - 90, d, 380, 880, "#6f8fcf")
    elif k == "table": B(70, 120, 40, d - 40, 0, h - 30, "#a8a299"); B(w - 120, w - 70, 40, d - 40, 0, h - 30, "#a8a299"); B(0, w, 0, d, h - 30, h, "#f4f1ea")
    elif k == "shelf": B(0, w, 0, d, 0, h, "#c99560", "#d8a874")
    elif k == "cabinet": B(0, w, 0, d, 0, h, "#e1e4e8")
    elif k == "whiteboard": B(90, 150, 0, d, 0, 640, "#98a1ab"); B(w - 150, w - 90, 0, d, 0, 640, "#98a1ab"); B(0, w, 0, d, 640, h, "#ffffff")
    elif k == "printer": B(0, w, 0, d, 0, 820, "#e5e8ec"); B(40, w - 40, 50, d - 30, 820, 1000, "#f7f8f9")
    return o


# ===== 立体図（南東から見下ろす。ページと同じ投影・描画順） =====
CX, SY = math.cos(math.pi / 6), 0.5
def P(x, y, z): return ((x - y) * CX, (x + y) * SY - z)


def paint(bs):
    for b in bs:
        h0 = a0 = c0 = 1e18; h1 = a1 = c1 = -1e18
        for x in (b["x0"], b["x1"]):
            for y in (b["y0"], b["y1"]):
                for z in (b["z0"], b["z1"]):
                    sx, sy = (x - y) * CX, (x + y) * SY - z
                    a, c = -SY * sx + CX * sy, SY * sx + CX * sy
                    h0 = min(h0, sx); h1 = max(h1, sx); a0 = min(a0, a); a1 = max(a1, a); c0 = min(c0, c); c1 = max(c1, c)
        b["iv"] = (h0, h1, a0, a1, c0, c1)
    n = len(bs); adj = [[] for _ in range(n)]; deg = [0] * n; e = .5
    def behind(A, B):
        if A["x1"] <= B["x0"] + e: return -1
        if B["x1"] <= A["x0"] + e: return 1
        if A["y1"] <= B["y0"] + e: return -1
        if B["y1"] <= A["y0"] + e: return 1
        if A["z1"] <= B["z0"] + e: return -1
        if B["z1"] <= A["z0"] + e: return 1
        return 0
    for i in range(n):
        p = bs[i]["iv"]
        for j in range(i + 1, n):
            q = bs[j]["iv"]
            if p[0] >= q[1] - e or q[0] >= p[1] - e or p[2] >= q[3] - e or q[2] >= p[3] - e or p[4] >= q[5] - e or q[4] >= p[5] - e: continue
            r = behind(bs[i], bs[j])
            if r < 0: adj[i].append(j); deg[j] += 1
            elif r > 0: adj[j].append(i); deg[i] += 1
    key = lambda b: b["x0"] + b["y0"] + b["z0"] * .5
    ready = [i for i in range(n) if not deg[i]]; done = [False] * n; out = []
    while len(out) < n:
        if not ready:
            best = -1
            for i in range(n):
                if not done[i] and (best < 0 or key(bs[i]) < key(bs[best])): best = i
            ready.append(best)
        bi = 0
        for k in range(1, len(ready)):
            if key(bs[ready[k]]) < key(bs[ready[bi]]): bi = k
        i = ready.pop(bi)
        if done[i]: continue
        done[i] = True; out.append(bs[i])
        for j in adj[i]:
            if not done[j]:
                deg[j] -= 1
                if deg[j] == 0: ready.append(j)
    return out


def build_iso(W, D, rooms, names, solids, items, doors, bounds):
    polys = []; bb = [1e9, 1e9, -1e9, -1e9]
    def pr(x, y, z):
        p = P(x, y, z); bb[0] = min(bb[0], p[0]); bb[2] = max(bb[2], p[0]); bb[1] = min(bb[1], p[1]); bb[3] = max(bb[3], p[1]); return p
    def pg(a, fill): polys.append(dict(pts=a, fill=fill))
    def box(b):
        c = b["col"]; top = b.get("top") or c; lf = b.get("lf") or shade(c, -.07); rf = b.get("rf") or shade(c, -.17)
        pg([pr(b["x0"], b["y1"], b["z0"]), pr(b["x1"], b["y1"], b["z0"]), pr(b["x1"], b["y1"], b["z1"]), pr(b["x0"], b["y1"], b["z1"])], lf)
        pg([pr(b["x1"], b["y0"], b["z0"]), pr(b["x1"], b["y1"], b["z0"]), pr(b["x1"], b["y1"], b["z1"]), pr(b["x1"], b["y0"], b["z1"])], rf)
        pg([pr(b["x0"], b["y0"], b["z1"]), pr(b["x1"], b["y0"], b["z1"]), pr(b["x1"], b["y1"], b["z1"]), pr(b["x0"], b["y1"], b["z1"])], top)
    box(dict(x0=-OT, x1=W + OT, y0=-OT, y1=D + OT, z0=-200, z1=0, col="#ead8c4", lf="#e7a07f", rf="#d4855f"))
    for i, r in enumerate(rooms):
        pg([pr(r["x0"], r["y0"], 0), pr(r["x1"], r["y0"], 0), pr(r["x1"], r["y1"], 0), pr(r["x0"], r["y1"], 0)], shade(room_color(names[i]), -.04 if i % 2 else .02))
    for b in bounds:
        if not b["wall"]:
            pts = [pr(b["at"], b["a0"], 0), pr(b["at"], b["a1"], 0)] if b["dir"] == "v" else [pr(b["a0"], b["at"], 0), pr(b["a1"], b["at"], 0)]
            polys.append(dict(pts=pts, fill="none", line=True))
    bs = [dict(x0=s["x0"], x1=s["x1"], y0=s["y0"], y1=s["y1"], z0=0, z1=1000, col="#efe4d1", top="#fdf9f1", rf="#dfcfb5") for s in solids]
    for g in doors: bs.extend(door_iso_boxes(g))
    for it in items: bs.extend(item_boxes(it))
    for b in paint(bs): box(b)
    labels = [dict(p=P((r["x0"] + r["x1"]) / 2, (r["y0"] + r["y1"]) / 2, 0), t=names[i]) for i, r in enumerate(rooms)]
    return polys, labels, bb


def iso_svg(polys, labels, bb, width_mm):
    m = 250
    x0, y0, x1, y1 = bb[0] - m, bb[1] - m, bb[2] + m, bb[3] + m
    vw, vh = x1 - x0, y1 - y0
    sw = vw / 1100.0
    fs = vw / 70.0
    out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="%.1f %.1f %.1f %.1f" width="%.1fmm" height="%.1fmm" style="font-family:%s">' % (x0, y0, vw, vh, width_mm, width_mm * vh / vw, FONT)]
    for p in polys:
        pts = " ".join("%.1f,%.1f" % q for q in p["pts"])
        if p.get("line"):
            out.append('<polyline points="%s" fill="none" stroke="#6b7a8c" stroke-width="%.2f" stroke-dasharray="%.1f %.1f"/>' % (pts, sw * 1.4, sw * 7, sw * 5))
        else:
            out.append('<polygon points="%s" fill="%s" stroke="#6b5a49" stroke-width="%.2f" stroke-linejoin="round"/>' % (pts, p["fill"], sw * .7))
    for l in labels:
        w = max(fs * 2.2, fs * 1.05 * len(l["t"]) + fs * 1.2); h = fs * 1.7
        out.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" rx="%.1f" fill="#fffdf7" fill-opacity=".92" stroke="#5a4636" stroke-width="%.2f"/>' % (l["p"][0] - w / 2, l["p"][1] - h / 2, w, h, h / 2, sw))
        out.append('<text x="%.1f" y="%.1f" font-size="%.1f" font-weight="bold" text-anchor="middle" fill="#2e2620">%s</text>' % (l["p"][0], l["p"][1] + fs * .36, fs, esc(l["t"])))
    out.append("</svg>")
    return "".join(out)


# ===== 平面図（縮尺どおり。SVG の1単位 = 1mm（実寸）） =====
def nice_len(maxlen):
    for v in (10000, 5000, 2000, 1000, 500):
        if v <= maxlen: return v
    return 500


def plan_svg(g, width_mm, height_mm):
    W, D = g["W"], g["D"]
    vb = (-1500, -1450, W + 3000, D + 1450 + 1300)
    s = min(width_mm / vb[2], height_mm / vb[3])  # 紙の mm / 実寸 mm
    u = 1 / s  # 紙の1mm分の実寸mm
    fs = 3.3 * u   # 約9pt
    out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="%g %g %g %g" width="%.2fmm" height="%.2fmm" style="font-family:%s">' % (vb[0], vb[1], vb[2], vb[3], vb[2] * s, vb[3] * s, FONT)]
    sk = 0.25 * u  # 細線
    # 部屋
    for i, r in enumerate(g["rooms"]):
        out.append('<rect x="%g" y="%g" width="%g" height="%g" fill="%s"/>' % (r["x0"], r["y0"], r["x1"] - r["x0"], r["y1"] - r["y0"], room_color(g["names"][i])))
    # 壁
    for sd in g["solids"]:
        col = "#4a3a2c" if sd["k"] == "outer" else "#7a6650"
        out.append('<rect x="%g" y="%g" width="%g" height="%g" fill="%s"/>' % (sd["x0"], sd["y0"], sd["x1"] - sd["x0"], sd["y1"] - sd["y0"], col))
    for b in g["bounds"]:
        if not b["wall"]:
            x1, y1, x2, y2 = (b["at"], b["a0"], b["at"], b["a1"]) if b["dir"] == "v" else (b["a0"], b["at"], b["a1"], b["at"])
            out.append('<line x1="%g" y1="%g" x2="%g" y2="%g" stroke="#5b7aa6" stroke-width="%.1f" stroke-dasharray="%.0f %.0f"/>' % (x1, y1, x2, y2, 0.5 * u, 2.4 * u, 1.4 * u))
    # 家具
    for it in g["items"]:
        f = fp(it); t = T[it["type"]]
        rx = 60 if it["type"] != "chair" else min(f["x1"] - f["x0"], f["y1"] - f["y0"]) / 2
        out.append('<rect x="%g" y="%g" width="%g" height="%g" rx="%g" fill="%s" stroke="#6b5a49" stroke-width="%.1f"/>' % (f["x0"], f["y0"], f["x1"] - f["x0"], f["y1"] - f["y0"], rx, t["c"], 0.3 * u))
        if t["s"]:
            w, h = f["x1"] - f["x0"], f["y1"] - f["y0"]
            fz = min(fs * .8, w / max(1, len(t["s"])) * .9)
            if fz > fs * .35: out.append('<text x="%g" y="%g" font-size="%.0f" text-anchor="middle" fill="#3b3128">%s</text>' % ((f["x0"] + f["x1"]) / 2, (f["y0"] + f["y1"]) / 2 + fz * .35, fz, esc(t["s"])))
    # ドア
    sw_door = 0.45 * u
    for d in g["doors"]:
        if d["style"] == "hinge":
            H, Tp, E, sweep = arc_path(d)
            out.append('<path d="M%g %gA%g %g 0 0 %d %g %g" fill="none" stroke="#c98d5a" stroke-width="%.1f" stroke-dasharray="%.0f %.0f"/>' % (Tp[0], Tp[1], d["w"], d["w"], sweep, E[0], E[1], 0.3 * u, 1.6 * u, 0.9 * u))
            out.append('<line x1="%g" y1="%g" x2="%g" y2="%g" stroke="#a8683a" stroke-width="%.1f" stroke-linecap="round"/>' % (H[0], H[1], Tp[0], Tp[1], sw_door * 1.2))
            out.append('<line x1="%g" y1="%g" x2="%g" y2="%g" stroke="#a8683a" stroke-width="%.1f"/>' % (H[0], H[1], E[0], E[1], 0.2 * u))
        else:
            if d["style"] == "auto":
                z = front_zone(d, 900)
                out.append('<rect x="%g" y="%g" width="%g" height="%g" fill="#8fc9e0" fill-opacity=".18" stroke="#4aa3c7" stroke-width="%.1f" stroke-dasharray="%.0f %.0f"/>' % (z["x0"], z["y0"], z["x1"] - z["x0"], z["y1"] - z["y0"], 0.25 * u, 1.6 * u, 1.0 * u))
            fillc, strc = ("#b8dceb", "#2f7f9f") if d["style"] == "auto" else ("#e6e0d3", "#6b5a49")
            for r in leaf_rects(d):
                out.append('<rect x="%g" y="%g" width="%g" height="%g" fill="%s" stroke="%s" stroke-width="%.1f"/>' % (r["x0"], r["y0"], r["x1"] - r["x0"], r["y1"] - r["y0"], fillc, strc, 0.25 * u))
    # 部屋名
    for i, r in enumerate(g["rooms"]):
        cx, cy = (r["x0"] + r["x1"]) / 2, (r["y0"] + r["y1"]) / 2
        fz = min(fs * 1.25, max(fs * .6, (r["x1"] - r["x0"]) / max(4, len(g["names"][i]) + 1) * .9))
        out.append('<text x="%g" y="%g" font-size="%.0f" font-weight="bold" text-anchor="middle" fill="#2e2620" paint-order="stroke" stroke="#ffffff" stroke-opacity=".55" stroke-width="%.1f">%s</text>' % (cx, cy - fz * .2, fz, 0.8 * u, esc(g["names"][i])))
        out.append('<text x="%g" y="%g" font-size="%.0f" text-anchor="middle" fill="#2e2620">%.1f㎡　%.1f×%.1fm</text>' % (cx, cy + fz * 1.1, fz * .72, area(r), (r["x1"] - r["x0"]) / 1000, (r["y1"] - r["y0"]) / 1000))
    # ドア番号札
    for d in g["doors"]:
        mid = d["s0"] + d["w"] / 2; off = -d["sg"] * (d["thick"] / 2 + 330) if d["kind"] == "ent" else -d["sg"] * 0
        if d["dir"] == "h": cx, cy = mid, d["c"] + (off if d["kind"] == "ent" else 0)
        else: cx, cy = d["c"] + (off if d["kind"] == "ent" else 0), mid
        if d["kind"] == "pdoor":
            # 部屋の内側（スイングと反対側）に少しずらす
            sh = -d["sg"] * (d["thick"] / 2 + 330)
            if d["dir"] == "h": cy = d["c"] + sh
            else: cx = d["c"] + sh
        rr = fs * .62
        out.append('<circle cx="%g" cy="%g" r="%.0f" fill="#fff" stroke="#3b2f25" stroke-width="%.1f"/>' % (cx, cy, rr, 0.25 * u))
        out.append('<text x="%g" y="%g" font-size="%.0f" font-weight="bold" text-anchor="middle" fill="#3b2f25">%s</text>' % (cx, cy + fs * .3 * .85, fs * .7, d["id"]))
    # 寸法線
    def dim_h(x0, x1, y, label):
        o = []
        o.append('<line x1="%g" y1="%g" x2="%g" y2="%g" stroke="#333" stroke-width="%.1f"/>' % (x0, y, x1, y, 0.25 * u))
        for x in (x0, x1): o.append('<line x1="%g" y1="%g" x2="%g" y2="%g" stroke="#333" stroke-width="%.1f"/>' % (x, y - 250, x, y + 250, 0.25 * u))
        o.append('<text x="%g" y="%g" font-size="%.0f" text-anchor="middle" fill="#222" paint-order="stroke" stroke="#fff" stroke-width="%.1f">%s</text>' % ((x0 + x1) / 2, y - 160, fs, 0.6 * u, label))
        return o
    def dim_v(y0, y1, x, label):
        o = []
        o.append('<line x1="%g" y1="%g" x2="%g" y2="%g" stroke="#333" stroke-width="%.1f"/>' % (x, y0, x, y1, 0.25 * u))
        for y in (y0, y1): o.append('<line x1="%g" y1="%g" x2="%g" y2="%g" stroke="#333" stroke-width="%.1f"/>' % (x - 250, y, x + 250, y, 0.25 * u))
        cy = (y0 + y1) / 2
        o.append('<text transform="translate(%g %g) rotate(-90)" font-size="%.0f" text-anchor="middle" fill="#222">%s</text>' % (x - 160, cy, fs, label))
        return o
    out += dim_h(0, W, -OT - 700, "%s mm（%.1f m）" % (format(W, ","), W / 1000))
    out += dim_v(0, D, -OT - 700, "%s mm（%.1f m）" % (format(D, ","), D / 1000))
    # 縮尺バー
    L = nice_len(W * 0.3); bx, by = 0, D + OT + 800
    out.append('<rect x="%g" y="%g" width="%g" height="%g" fill="#222"/>' % (bx, by, L / 2, 120))
    out.append('<rect x="%g" y="%g" width="%g" height="%g" fill="#fff" stroke="#222" stroke-width="%.1f"/>' % (bx + L / 2, by, L / 2, 120, 0.2 * u))
    out.append('<text x="%g" y="%g" font-size="%.0f" fill="#222">0</text>' % (bx, by + 120 + fs * 1.05, fs * .85))
    out.append('<text x="%g" y="%g" font-size="%.0f" text-anchor="end" fill="#222">%g m</text>' % (bx + L, by + 120 + fs * 1.05, fs * .85, L / 1000))
    out.append('<text x="%g" y="%g" font-size="%.0f" fill="#555">縮尺 約 1:%d（A4横で印刷した場合）　上が北</text>' % (bx + L + 400, by + 100, fs * .85, round(u)))
    out.append("</svg>")
    return "".join(out), round(u)


# ===== モデルの組み立て =====
def build_model(code):
    W, D = int(code["W"]), int(code["D"])
    tree = parse_tree(code["t"])
    rooms, bounds = layout_tree(tree, W, D)
    rinfo = code.get("r") or []
    names = [(rinfo[i][0] if i < len(rinfo) and rinfo[i][0] else "部屋%d" % (i + 1)) for i in range(len(rooms))]
    warns = []
    if rinfo and len(rinfo) != len(rooms): warns.append("部屋数がコードと一致しません（コード %d / 再計算 %d）" % (len(rinfo), len(rooms)))
    for i, r in enumerate(rooms):
        if i < len(rinfo) and any(abs(a - b) > 2 for a, b in zip(rinfo[i][1:5], (r["x0"], r["y0"], r["x1"], r["y1"]))):
            warns.append("部屋『%s』の範囲がコードと再計算で食い違っています" % names[i])
    ents = [dict(side=e[0], pos=e[1], w=e[2], style=style_of(e[3]), flip=bool(e[4])) for e in code.get("e", [])]
    pd = [dict(part="n%d" % p[0], pos=p[1], w=p[2], style=style_of(p[3]), flip=bool(p[4])) for p in code.get("p", [])]
    items = [dict(type=i[0], x=i[1], y=i[2], rot=int(i[3])) for i in code.get("i", []) if i[0] in T]
    doors = doors_of(W, D, ents, pd, bounds)
    solids = solids_of(W, D, bounds, doors)
    space = spaces_of(rooms, bounds)
    g = dict(W=W, D=D, rooms=rooms, bounds=bounds, names=names, ents=ents, pdoors=pd, items=items, doors=doors, solids=solids, space=space, warns=warns)
    for it in items:
        f = fp(it); it["room"] = room_at(rooms, (f["x0"] + f["x1"]) / 2, (f["y0"] + f["y1"]) / 2)
    return g


def room_name(g, r): return g["names"][g["rooms"].index(r)] if r else "フロア外"
def seats_of(g, r): return sum(1 for it in g["items"] if it["type"] == "chair" and it["room"] is r)


def style_tally(lst):
    if not lst: return "0か所"
    c = {}
    for x in lst: c[STYLE_NAME[x["style"]]] = c.get(STYLE_NAME[x["style"]], 0) + 1
    return "%dか所（%s）" % (len(lst), "・".join("%s%d" % (k, v) for k, v in c.items()))


def door_rows(g):
    rows = []
    for d in g["doors"]:
        if d["kind"] == "ent":
            e = d["src"]; base = {"N": 1, "W": 1, "S": -1, "E": -1}[e["side"]]
            where = SIDE_NAME[e["side"]]; pos = "%s端から %d mm" % ("左" if e["side"] in "NS" else "上", e["pos"])
            swing = "—" if d["style"] != "hinge" else ("内開き" if d["sg"] == base else "外開き")
            rel = "外部 ⇔ " + room_name(g, room_at(g["rooms"], *(lambda m: ((m, 10) if e["side"] == "N" else (m, g["D"] - 10) if e["side"] == "S" else (10, m) if e["side"] == "W" else (g["W"] - 10, m)))(d["s0"] + d["w"] / 2)))
        else:
            b = next(q for q in g["bounds"] if q["id"] == d["ref"]); m = d["s0"] + d["w"] / 2
            pa = room_at(g["rooms"], b["at"] - 300, m) if b["dir"] == "v" else room_at(g["rooms"], m, b["at"] - 300)
            pb = room_at(g["rooms"], b["at"] + 300, m) if b["dir"] == "v" else room_at(g["rooms"], m, b["at"] + 300)
            rel = "%s ⇔ %s" % (room_name(g, pa), room_name(g, pb))
            where = "室内の壁（%s）" % rel
            pos = "壁の始点から %d mm" % (d["s0"] - b["a0"])
            toward = ("東" if d["sg"] > 0 else "西") if d["dir"] == "v" else ("南" if d["sg"] > 0 else "北")
            swing = "—" if d["style"] != "hinge" else "%s側へ開く" % toward
        rows.append(dict(id=d["id"], kind="出入口" if d["kind"] == "ent" else "室内ドア", style=STYLE_NAME[d["style"]], w=int(d["w"]), where=where, pos=pos, swing=swing, rel=rel))
    return rows


def item_rows(g):
    rows = []
    for k, it in enumerate(g["items"]):
        t = T[it["type"]]; f = fp(it)
        rows.append(dict(no=k + 1, name=t["name"], w=t["w"], d=t["d"], h=t["h"], x=it["x"], y=it["y"], rot=it["rot"], room=room_name(g, it["room"]), fw=f["x1"] - f["x0"], fd=f["y1"] - f["y0"]))
    return rows


def summary_rows(g, date):
    W, D = g["W"], g["D"]
    nsp = len(set(g["space"].values())); nl = sum(1 for b in g["bounds"] if not b["wall"])
    ents = [d for d in g["doors"] if d["kind"] == "ent"]; pds = [d for d in g["doors"] if d["kind"] == "pdoor"]
    chairs = sum(1 for i in g["items"] if i["type"] == "chair")
    return [
        ("作成日", date),
        ("フロア", "%.1fm × %.1fm（%.1f㎡）" % (W / 1000, D / 1000, W * D / 1e6)),
        ("フロアの寸法（mm）", "%s × %s" % (format(W, ","), format(D, ","))),
        ("部屋", "%d室" % len(g["rooms"])),
        ("壁で区切られた区画", "%d区画（区切り線だけの境目 %d本）" % (nsp, nl) if nl else "%d区画" % nsp),
        ("出入口", style_tally(ents)),
        ("室内ドア", style_tally(pds)),
        ("家具", "%d点（椅子 %d脚）" % (len(g["items"]), chairs)),
    ]


def room_rows(g):
    rows = []
    sp_ids = {}
    for i, r in enumerate(g["rooms"]):
        sid = g["space"][r["id"]]; sp_ids.setdefault(sid, len(sp_ids) + 1)
        n_it = sum(1 for it in g["items"] if it["room"] is r)
        rows.append(dict(no=i + 1, name=g["names"][i], area=round(area(r), 1), w=(r["x1"] - r["x0"]) / 1000, d=(r["y1"] - r["y0"]) / 1000, x0=r["x0"], y0=r["y0"], x1=r["x1"], y1=r["y1"], seats=seats_of(g, r), items=n_it, space=sp_ids[sid]))
    return rows


# ===== PDF（reportlab + svglib。フォントは fonts/ の BIZ UDPゴシックを埋め込む） =====
HERE = os.path.dirname(os.path.abspath(__file__))
def find_fonts():
    # 1) 環境変数 FUKANZU_FONT_DIR  2) このフォルダの fonts/  （どちらも BIZUDPGothic-Regular.ttf / -Bold.ttf を置く。fonts/README.md 参照）
    dirs = [d for d in (os.environ.get("FUKANZU_FONT_DIR"), os.path.join(HERE, "fonts")) if d]
    cands = [(os.path.join(d, "BIZUDPGothic-Regular.ttf"), os.path.join(d, "BIZUDPGothic-Bold.ttf")) for d in dirs]
    for r, b in cands:
        if os.path.exists(r) and os.path.exists(b): return r, b
    raise SystemExit("日本語フォント(TTF)が見つかりません。fonts/README.md を見て BIZUDPGothic-Regular.ttf / -Bold.ttf を fonts/ に置くか、環境変数 FUKANZU_FONT_DIR で場所を指定してください。")


_fonts_ready = False
def setup_fonts():
    global _fonts_ready
    if _fonts_ready: return
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.lib.fonts import addMapping
    from svglib.fonts import register_font
    r, b = find_fonts()
    pdfmetrics.registerFont(TTFont("JP", r)); pdfmetrics.registerFont(TTFont("JP-Bold", b))
    for bold, nm in ((0, "JP"), (1, "JP-Bold")):
        for it in (0, 1): addMapping("JP", bold, it, nm)
    register_font("JP", r, weight="normal"); register_font("JP", b, weight="bold")
    _fonts_ready = True


def to_drawing(svg):
    from svglib.svglib import svg2rlg
    import io
    return svg2rlg(io.BytesIO(svg.encode("utf-8")))


def scale_drawing(d, k):
    d.scale(k, k); d.width *= k; d.height *= k


def build_pdf(g, date, plan_svg_s, iso_svg_s, pdf_path):
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.units import mm
    from reportlab.lib import colors
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.platypus import BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, PageBreak, Table, TableStyle
    setup_fonts()
    PW, PH = landscape(A4); M = 10 * mm
    st = lambda n, **k: ParagraphStyle(n, **dict(dict(fontName="JP"), **k))
    H1 = st("h1", fontName="JP-Bold", fontSize=20, leading=24); SUB = st("sub", fontSize=10.5, leading=14, textColor=colors.HexColor("#555555"))
    H2 = st("h2", fontName="JP-Bold", fontSize=13, leading=17, spaceBefore=6 * mm, spaceAfter=2 * mm, textColor=colors.HexColor("#3b2f25"))
    CELL = st("cell", fontSize=9, leading=12); CELLB = st("cellb", fontName="JP-Bold", fontSize=9, leading=12, textColor=colors.white); WARN = st("warn", fontSize=10, leading=14, textColor=colors.HexColor("#aa3333"))
    CELLR = st("cellr", fontSize=9, leading=12, alignment=2)
    title = "フロア図　%.1fm × %.1fm（%.1f㎡）" % (g["W"] / 1000, g["D"] / 1000, g["W"] * g["D"] / 1e6)
    def deco(c, doc):
        c.saveState(); c.setFont("JP", 8); c.setFillColor(colors.HexColor("#888888"))
        c.drawString(M, 5 * mm, "職場俯瞰図（簡易版）から書き出し"); c.drawRightString(PW - M, 5 * mm, "%s　%d" % (date, doc.page)); c.restoreState()
    doc = BaseDocTemplate(pdf_path, pagesize=(PW, PH), leftMargin=M, rightMargin=M, topMargin=M, bottomMargin=10 * mm, title="職場フロア図", author="職場俯瞰図")
    FW, FH = PW - 2 * M, PH - M - 10 * mm
    doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(M, 10 * mm, FW, FH, leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)], onPage=deco)])
    def rule():
        t = Table([[""]], colWidths=[FW], rowHeights=[2]); t.setStyle(TableStyle([("LINEABOVE", (0, 0), (-1, 0), 1.2, colors.HexColor("#5a4636"))])); return t
    def tbl(headers, rows, widths, right=()):
        data = [[Paragraph(esc(h), CELLB) for h in headers]] + [[Paragraph(esc(c), CELLR if i in right else CELL) for i, c in enumerate(r)] for r in rows]
        t = Table(data, colWidths=[w * mm for w in widths], repeatRows=1, hAlign="LEFT")
        t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#5a4636")), ("GRID", (0, 0), (-1, -1), .4, colors.HexColor("#b9ad9c")), ("VALIGN", (0, 0), (-1, -1), "TOP"),
                               ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f7f1e6")]), ("TOPPADDING", (0, 0), (-1, -1), 2), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
        return t
    rr, dr, ir = room_rows(g), door_rows(g), item_rows(g)
    S = [Paragraph("職場フロア図", H1), Paragraph("%s　／　部屋 %d室　／　作成日 %s" % (esc(title), len(g["rooms"]), date), SUB), Spacer(1, 1.5 * mm), rule(), Spacer(1, 1 * mm)]
    pd_ = to_drawing(plan_svg_s)
    maxh = FH - 20 * mm
    if pd_.height > maxh: scale_drawing(pd_, maxh / pd_.height)
    S += [pd_, PageBreak()]
    S += [Paragraph("立体図", H1), Paragraph("南東から見下ろした図です。寸法は平面図と一覧を見てください。", SUB), Spacer(1, 1.5 * mm), rule(), Spacer(1, 2 * mm)]
    idr = to_drawing(iso_svg_s)
    if idr.height > FH - 24 * mm: scale_drawing(idr, (FH - 24 * mm) / idr.height)
    S += [idr, PageBreak()]
    S += [Paragraph("概要と一覧", H1), Spacer(1, 1.5 * mm), rule()]
    for w in g["warns"]: S.append(Paragraph("注意: " + esc(w), WARN))
    S.append(Paragraph("概要", H2))
    S.append(tbl(["項目", "内容"], [[k, v] for k, v in summary_rows(g, date)], [55, 120]))
    S.append(Paragraph("部屋", H2))
    S.append(tbl(["#", "部屋", "広さ(㎡)", "幅(m)", "奥行(m)", "席（椅子）", "家具(点)", "区画"], [[r["no"], r["name"], "%.1f" % r["area"], "%.1f" % r["w"], "%.1f" % r["d"], r["seats"], r["items"], r["space"]] for r in rr], [12, 60, 24, 22, 22, 26, 24, 18], right=(0, 2, 3, 4, 5, 6, 7)))
    if dr:
        S.append(Paragraph("出入口・ドア（番号は平面図の丸数字）", H2))
        S.append(tbl(["番号", "種類", "ドア", "幅(mm)", "場所", "位置", "開き方"], [[d["id"], d["kind"], d["style"], "{:,}".format(d["w"]), d["where"], d["pos"], d["swing"]] for d in dr], [16, 24, 24, 22, 100, 50, 38], right=(3,)))
    if ir:
        S.append(Paragraph("家具", H2))
        S.append(tbl(["#", "家具", "幅×奥行×高さ(mm)", "置き場所 x, y (mm)", "回転", "部屋"], [[r["no"], r["name"], "%d×%d×%d" % (r["w"], r["d"], r["h"]), "{:,}, {:,}".format(r["x"], r["y"]), "%d°" % r["rot"], r["room"]] for r in ir], [12, 50, 52, 52, 18, 60], right=(0,)))
    doc.build(S)


def drawing_to_png(svg, png_path, dpi=150):
    """図だけの1ページPDFを作り、pdftoppm で PNG にする（Excel 貼り付け用）"""
    from reportlab.pdfgen import canvas
    from reportlab.graphics import renderPDF
    d = to_drawing(svg)
    tmp = png_path + ".pdf"
    c = canvas.Canvas(tmp, pagesize=(d.width, d.height)); renderPDF.draw(d, c, 0, 0); c.save()
    subprocess.run(["pdftoppm", "-r", str(dpi), "-png", "-singlefile", tmp, png_path[:-4]], check=True)
    os.unlink(tmp)


# ===== Excel =====
def build_xlsx(g, date, path, plan_png, iso_png):
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
    from openpyxl.drawing.image import Image as XImage
    wb = Workbook()
    hf = Font(bold=True, color="FFFFFF"); hfill = PatternFill("solid", fgColor="5A4636"); thin = Side(style="thin", color="B9AD9C")
    bd = Border(left=thin, right=thin, top=thin, bottom=thin); cen = Alignment(vertical="center", wrap_text=True)
    def sheet(ws, headers, rows, widths, numfmt=None):
        ws.append(headers)
        for c in ws[1]: c.font = hf; c.fill = hfill; c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True); c.border = bd
        for r in rows: ws.append(r)
        for row in ws.iter_rows(min_row=2):
            for c in row: c.border = bd; c.alignment = cen
        for i, w in enumerate(widths): ws.column_dimensions[chr(65 + i)].width = w
        ws.freeze_panes = "A2"; ws.row_dimensions[1].height = 22
        if numfmt:
            for col, fmt in numfmt.items():
                for r in range(2, ws.max_row + 1): ws["%s%d" % (col, r)].number_format = fmt
    ws = wb.active; ws.title = "概要"
    sheet(ws, ["項目", "内容"], [list(r) for r in summary_rows(g, date)], [26, 46])
    for w in g["warns"]: ws.append(["注意", w])
    rr = room_rows(g); ws = wb.create_sheet("部屋")
    sheet(ws, ["番号", "部屋名", "広さ（㎡）", "幅（m）", "奥行（m）", "x0（mm）", "y0（mm）", "x1（mm）", "y1（mm）", "席（椅子）", "家具（点）", "区画番号"],
          [[r["no"], r["name"], r["area"], r["w"], r["d"], r["x0"], r["y0"], r["x1"], r["y1"], r["seats"], r["items"], r["space"]] for r in rr],
          [7, 18, 12, 10, 10, 11, 11, 11, 11, 11, 11, 11], {"C": "0.0", "D": "0.0", "E": "0.0", "F": "#,##0", "G": "#,##0", "H": "#,##0", "I": "#,##0"})
    ws = wb.create_sheet("出入口・ドア")
    sheet(ws, ["番号", "種類", "ドア", "幅（mm）", "場所", "位置", "開き方", "つながる部屋"],
          [[d["id"], d["kind"], d["style"], d["w"], d["where"], d["pos"], d["swing"], d["rel"]] for d in door_rows(g)], [8, 11, 11, 11, 34, 22, 14, 30], {"D": "#,##0"})
    ws = wb.create_sheet("家具")
    sheet(ws, ["番号", "家具", "幅（mm）", "奥行（mm）", "高さ（mm）", "x（mm）", "y（mm）", "回転（°）", "部屋"],
          [[r["no"], r["name"], r["w"], r["d"], r["h"], r["x"], r["y"], r["rot"], r["room"]] for r in item_rows(g)], [7, 18, 11, 11, 11, 11, 11, 10, 18], {"C": "#,##0", "D": "#,##0", "E": "#,##0", "F": "#,##0", "G": "#,##0"})
    if plan_png and os.path.exists(plan_png):
        from PIL import Image
        ws = wb.create_sheet("図")
        for name, p, row in (("平面図", plan_png, 1), ("立体図", iso_png, None)):
            if not p or not os.path.exists(p): continue
            im = Image.open(p); k = 900 / im.width; img = XImage(p); img.width, img.height = 900, int(im.height * k)
            if row is None: row = 3 + int(ws._images[-1].height / 20) + 2 if ws._images else 1
            ws["A%d" % row] = name; ws["A%d" % row].font = Font(bold=True, size=12)
            ws.add_image(img, "A%d" % (row + 1))
    wb.save(path)


def main():
    ap = argparse.ArgumentParser(description="FUKANZU1: コードから PDF と Excel を作る")
    ap.add_argument("code", nargs="?", default="-", help="コードを書いたファイル（- で標準入力）")
    ap.add_argument("-o", "--out", default="out"); ap.add_argument("--name", default=None); ap.add_argument("--date", default=None)
    a = ap.parse_args()
    text = sys.stdin.read() if a.code == "-" else open(a.code, encoding="utf-8").read()
    code = decode(text)
    date = a.date or datetime.date.today().isoformat()
    g = build_model(code)
    os.makedirs(a.out, exist_ok=True)
    name = a.name or "floor_" + date.replace("-", "")
    base = os.path.abspath(os.path.join(a.out, name))
    setup_fonts()
    plan, scale = plan_svg(g, 277, 158)
    polys, labels, bb = build_iso(g["W"], g["D"], g["rooms"], g["names"], g["solids"], g["items"], g["doors"], g["bounds"])
    iso = iso_svg(polys, labels, bb, 250)
    build_pdf(g, date, plan, iso, base + ".pdf")
    drawing_to_png(plan, base + "_plan.png"); drawing_to_png(iso, base + "_iso.png")
    build_xlsx(g, date, base + ".xlsx", base + "_plan.png", base + "_iso.png")
    print("PDF :", base + ".pdf"); print("XLSX:", base + ".xlsx"); print("PNG :", base + "_plan.png", base + "_iso.png")
    for w in g["warns"]: print("注意:", w)


if __name__ == "__main__":
    main()
