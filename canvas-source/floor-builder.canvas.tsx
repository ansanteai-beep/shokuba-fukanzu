import { Page, Section, Text, Button, Input, Select, Segmented, Properties, Table, Callout, CodeBlock, useGrokTheme, useState, useMemo, useRef, useEffect } from "grok/canvas";
import type { PointerEvent } from "grok/canvas";

// ===== 型と定数 =====
type Side = "N" | "S" | "W" | "E";
type Rect = { x0: number; y0: number; x1: number; y1: number };
type Room = Rect & { id: string };
type DoorStyle = "hinge" | "slide" | "auto";
type Ent = { id: string; side: Side; pos: number; w: number; style: DoorStyle; flip: boolean };
type PDoor = { id: string; part: string; pos: number; w: number; flip: boolean; style: DoorStyle };
type Item = { id: string; type: string; x: number; y: number; rot: number };
type DoorG = { id: string; kind: "ent" | "pdoor"; ref: string; dir: "h" | "v"; c: number; s0: number; w: number; sg: number; style: DoorStyle; thick: number };
type Solid = Rect & { k: "outer" | "part"; id: string };
type Warn = { ids: string[]; t: string; l?: number[] };
// 部屋割りは「分割の木」。葉＝部屋、節＝境目（向き・位置の比率・壁の有無）
type Leaf = { k: "leaf"; id: string };
type Split = { k: "split"; id: string; dir: "v" | "h"; r: number; wall: boolean; a: TNode; b: TNode };
type TNode = Leaf | Split;
type Bound = { id: string; dir: "v" | "h"; at: number; a0: number; a1: number; wall: boolean; pr: Rect; lo: number; hi: number; want: number };
type Plan = { key: string; label: string; tree: TNode; preset: Record<string, string> };
type Op = "R" | "X" | "Y";

const OT = 150, PT = 100, MINR = 1500;
const T: Record<string, { name: string; w: number; d: number; h: number; c: string; block: boolean; s: string }> = {
 desk: { name: "事務机", w: 1000, d: 700, h: 720, c: "#e8c08a", block: true, s: "机" },
 chair: { name: "椅子", w: 500, d: 500, h: 880, c: "#7f9fd6", block: false, s: "" },
 table: { name: "会議テーブル", w: 1800, d: 900, h: 700, c: "#f1ede4", block: true, s: "テーブル" },
 shelf: { name: "書棚", w: 900, d: 400, h: 1350, c: "#c99560", block: true, s: "棚" },
 cabinet: { name: "キャビネット", w: 900, d: 400, h: 1050, c: "#dfe2e6", block: true, s: "収納" },
 whiteboard: { name: "ホワイトボード", w: 1800, d: 100, h: 1500, c: "#ffffff", block: true, s: "" },
 printer: { name: "複合機", w: 650, d: 700, h: 1000, c: "#e4e7eb", block: true, s: "複合機" },
};
const PRESETS = ["事務室", "会議室", "応接室", "給湯室", "倉庫", "廊下"];
const ROOM_COLORS: Record<string, string> = { 事務室: "#f3d6a4", 会議室: "#cfe1f3", 応接室: "#d5eacd", 給湯室: "#cdeaea", 倉庫: "#e2e2df", 廊下: "#ede1cc" };
const roomColor = (n: string) => ROOM_COLORS[n] || "#f3e8d2";
const SIDE_NAME: Record<Side, string> = { N: "北（上）の壁", S: "南（下）の壁", W: "西（左）の壁", E: "東（右）の壁" };
const STEPS = [
 { n: "外枠", tip: "フロアの幅と奥行（mm）を入れるか、右下の青い丸をドラッグします。" },
 { n: "部屋割り", tip: "部屋の数を選び、配置の案をタップします。向きは回転・反転で変えられます。境目（青い丸）はドラッグで動かし、タップすると壁あり／壁なしを切り替えられます。部屋をタップすると名前を付けられます。" },
 { n: "出入口・ドア", tip: "外壁（青い帯）をタップすると出入口、内側の壁をタップすると部屋のドアを置けます。開き戸・引き戸・自動ドアを選べて、ドラッグで壁に沿って動かせます。壁なしの境目にはドアは付けられません。" },
 { n: "家具", tip: "部屋をタップして家具を追加し、ドラッグで並べます。距離の色は、赤が600mm未満・黄が1,200mm未満・緑がそれ以上です。" },
 { n: "完成", tip: "できあがったフロアです。上のステップをタップすれば、どこからでも直せます。" },
];
const WIDTHS = ["800mm", "900mm", "1200mm", "1600mm"];
const DOOR_STYLES = ["開き戸", "引き戸", "自動ドア"];
const STYLE_NAME: Record<DoorStyle, string> = { hinge: "開き戸", slide: "引き戸", auto: "自動ドア" };
const styleOf = (s?: string): DoorStyle => s === "slide" || s === "auto" ? s : "hinge";
const styleFrom = (v: string): DoorStyle => v === "引き戸" ? "slide" : v === "自動ドア" ? "auto" : "hinge";
function styleTally(list: { style?: string }[]) {
 if (!list.length) return "0か所";
 const c: Record<string, number> = {};
 for (const x of list) { const n = STYLE_NAME[styleOf(x.style)]; c[n] = (c[n] || 0) + 1; }
 return `${list.length}か所（${Object.entries(c).map(([n, v]: [string, number]) => n + v).join("・")}）`;
}

let seq = 0;
const nid = (p: string) => p + (++seq) + Date.now().toString(36).slice(-4);
const snapN = (v: number, s: number) => Math.round(v / s) * s;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const hit = (a: Rect, b: Rect) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1;
const area = (r: Rect) => ((r.x1 - r.x0) * (r.y1 - r.y0) / 1e6).toFixed(1);
const mm = (v: number) => Math.round(v).toLocaleString("ja-JP");
function shade(h: string, k: number) { const n = parseInt(h.slice(1), 16), f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); return "#" + ((1 << 24) | (f(n >> 16) << 16) | (f(n >> 8 & 255) << 8) | f(n & 255)).toString(16).slice(1); }

// ===== 部屋割り（分割の木）：すべての図とチェックはここから作る =====
function minExt(n: TNode, axis: "v" | "h"): number {
 if (n.k === "leaf") return MINR;
 const a = minExt(n.a, axis), b = minExt(n.b, axis);
 return n.dir === axis ? a + b : Math.max(a, b);
}
function leavesOf(n: TNode): Leaf[] { return n.k === "leaf" ? [n] : leavesOf(n.a).concat(leavesOf(n.b)); }
function layoutTree(root: TNode, W: number, D: number) {
 const rooms: Room[] = [], bounds: Bound[] = [];
 const walk = (n: TNode, r: Rect) => {
  if (n.k === "leaf") { rooms.push({ id: n.id, ...r }); return; }
  const v = n.dir === "v", s0 = v ? r.x0 : r.y0, s1 = v ? r.x1 : r.y1;
  let lo = s0 + minExt(n.a, n.dir), hi = s1 - minExt(n.b, n.dir);
  let at = s0 + (s1 - s0) * n.r;
  const want = at;
  if (hi >= lo) at = clamp(at, lo, hi); else { lo = at; hi = at; }
  at = clamp(Math.round(at), s0 + 1, s1 - 1);
  bounds.push({ id: n.id, dir: n.dir, at, a0: v ? r.y0 : r.x0, a1: v ? r.y1 : r.x1, wall: n.wall, pr: r, lo, hi, want });
  walk(n.a, v ? { ...r, x1: at } : { ...r, y1: at });
  walk(n.b, v ? { ...r, x0: at } : { ...r, y0: at });
 };
 walk(root, { x0: 0, y0: 0, x1: W, y1: D });
 return { rooms, bounds };
}
function mapNode(n: TNode, id: string, f: (s: Split) => TNode): TNode {
 if (n.k === "leaf") return n;
 if (n.id === id) return f(n);
 const a = mapNode(n.a, id, f), b = mapNode(n.b, id, f);
 return a === n.a && b === n.b ? n : { ...n, a, b };
}
function moveBound(root: TNode, b: Bound, pos: number): TNode {
 const at = clamp(pos, b.lo, b.hi), s0 = b.dir === "v" ? b.pr.x0 : b.pr.y0, s1 = b.dir === "v" ? b.pr.x1 : b.pr.y1;
 return mapNode(root, b.id, (s: Split) => ({ ...s, r: (at - s0) / (s1 - s0) }));
}
const fitsFloor = (t: TNode, W: number, D: number) => minExt(t, "v") <= W && minExt(t, "h") <= D;
// ---- 向きの変更：床の外形はそのまま、部屋割りの木だけを回転・反転する ----
function flipTree(n: TNode, ax: "x" | "y"): TNode {
 if (n.k === "leaf") return n;
 const a = flipTree(n.a, ax), b = flipTree(n.b, ax);
 return (ax === "x" && n.dir === "v") || (ax === "y" && n.dir === "h") ? { ...n, r: 1 - n.r, a: b, b: a } : { ...n, a, b };
}
// 時計回りに90°：縦の境目は横に（左→上）、横の境目は縦に（上→右）
function rotTree(n: TNode): TNode {
 if (n.k === "leaf") return n;
 const a = rotTree(n.a), b = rotTree(n.b);
 return n.dir === "v" ? { ...n, dir: "h", a, b } : { ...n, dir: "v", r: 1 - n.r, a: b, b: a };
}
const applyOps = (t: TNode, ops: Op[]): TNode => ops.reduce((acc: TNode, o: Op) => o === "R" ? rotTree(acc) : flipTree(acc, o === "X" ? "x" : "y"), t);
function pushOp(ops: Op[], op: Op): Op[] {
 const n = ops.length;
 if (op !== "R") return n && ops[n - 1] === op ? ops.slice(0, -1) : ops.concat([op]);
 return n >= 3 && ops[n - 1] === "R" && ops[n - 2] === "R" && ops[n - 3] === "R" ? ops.slice(0, -3) : ops.concat(["R"]);
}
// 室内ドアを新しい部屋割りに合わせて動かす（位置は壁の長さに対する割合で引き継ぐ）
function xformDoors(pd: PDoor[], oldB: Bound[], newB: Bound[], op: Op) {
 const out: PDoor[] = []; let dropped = 0;
 for (const d of pd) {
  const ob = oldB.find((q: Bound) => q.id === d.part), nb = newB.find((q: Bound) => q.id === d.part);
  if (!ob || !nb || !nb.wall) { dropped++; continue; }
  const ol = ob.a1 - ob.a0, nl = nb.a1 - nb.a0;
  if (nl < d.w + 100) { dropped++; continue; }
  const rev = op === "X" ? ob.dir === "h" : ob.dir === "v", tog = op === "X" ? ob.dir === "v" : ob.dir === "h";
  const fr = (clamp(d.pos, 0, Math.max(0, ol - d.w)) + d.w / 2) / ol, f2 = rev ? 1 - fr : fr;
  out.push({ ...d, pos: clamp(snapN(f2 * nl - d.w / 2, 50), 0, nl - d.w), flip: tog ? !d.flip : d.flip });
 }
 return { doors: out, dropped };
}
function proposals(n: number, W: number, D: number, gen: string, xf?: (t: TNode) => TNode): Plan[] {
 let c = 0, lc = 0;
 const nn = () => gen + "n" + (++c);
 const lf = (): Leaf => ({ k: "leaf", id: gen + "L" + (++lc) });
 const chain = (ns: TNode[], dir: "v" | "h"): TNode => ns.length === 1 ? ns[0] : { k: "split", id: nn(), dir, r: 1 / ns.length, wall: true, a: ns[0], b: chain(ns.slice(1), dir) };
 const many = (k: number) => Array.from({ length: k }, () => lf());
 const sp = (dir: "v" | "h", r: number, a: TNode, b: TNode): Split => ({ k: "split", id: nn(), dir, r, wall: true, a, b });
 const out: Plan[] = [];
 const add = (key: string, label: string, mk: () => TNode, preset?: Record<number, string>) => { c = 0; lc = 0; const t0 = mk(), ids = leavesOf(t0).map((l: Leaf) => l.id), pm: Record<string, string> = {};
  for (const k of Object.keys(preset || {})) pm[ids[Number(k)]] = (preset as Record<number, string>)[Number(k)];
  out.push({ key, label, tree: xf ? xf(t0) : t0, preset: pm }); };
 if (n <= 1) { add("one", "ひと部屋", () => lf()); return out; }
 add("cols", "横に並べる", () => chain(many(n), "v"));
 if (n >= 3) add("rows2", "2段に分ける", () => { const t = Math.ceil(n / 2); return sp("h", .5, chain(many(t), "v"), chain(many(n - t), "v")); });
 if (n >= 3) add("bigR", "大部屋＋小部屋（右）", () => { const big = lf(); return sp("v", .62, big, chain(many(n - 1), "h")); });
 if (n >= 3 && D >= 3 * 1800) { const top = Math.ceil((n - 1) / 2), bot = n - 1 - top, cor = 1800;
  add("corr", "中央に廊下", () => { const tA = chain(many(top), "v"), corr = lf(), bB = bot ? chain(many(bot), "v") : null;
   return bB ? sp("h", (D - cor) / 2 / D, tA, sp("h", cor / ((D + cor) / 2), corr, bB)) : sp("h", (D - cor) / D, tA, corr); }, { [top]: "廊下" }); }
 if (n >= 3) add("bigB", "大部屋＋小部屋（下）", () => { const big = lf(); return sp("h", .6, big, chain(many(n - 1), "v")); });
 if (n >= 5) add("grid3", "3段に分ける", () => { const a = Math.ceil(n / 3), b2 = Math.ceil((n - a) / 2), c2 = n - a - b2; return sp("h", 1 / 3, chain(many(a), "v"), sp("h", .5, chain(many(b2), "v"), chain(many(c2), "v"))); });
 add("rows", "縦に重ねる", () => chain(many(n), "h"));
 const over = (p: Plan) => Math.max(0, minExt(p.tree, "v") - W) + Math.max(0, minExt(p.tree, "h") - D);
 const good = out.filter((p: Plan) => over(p) === 0);
 if (good.length) return good.slice(0, 4);
 return out.slice().sort((p: Plan, q: Plan) => over(p) - over(q)).slice(0, 1);
}
// 壁（平面図・立体図・チェックの共通データ）。壁なしの境目からは作らない
function solidsOf(W: number, D: number, bounds: Bound[], doors: DoorG[]): Solid[] {
 const out: Solid[] = [];
 const pieces = (lo: number, hi: number, ref: string, mk: (a: number, b: number) => Rect, k: "outer" | "part") => {
  const ops = doors.filter((g: DoorG) => g.ref === ref).map((g: DoorG) => [g.s0, g.s0 + g.w]).sort((a: number[], b: number[]) => a[0] - b[0]);
  let cur = lo; for (const [a, b] of ops) { if (a - cur > 1) out.push({ ...mk(cur, a), k, id: ref }); cur = Math.max(cur, b); }
  if (hi - cur > 1) out.push({ ...mk(cur, hi), k, id: ref });
 };
 pieces(-OT, W + OT, "N", (a: number, b: number) => ({ x0: a, x1: b, y0: -OT, y1: 0 }), "outer");
 pieces(-OT, W + OT, "S", (a: number, b: number) => ({ x0: a, x1: b, y0: D, y1: D + OT }), "outer");
 pieces(0, D, "W", (a: number, b: number) => ({ x0: -OT, x1: 0, y0: a, y1: b }), "outer");
 pieces(0, D, "E", (a: number, b: number) => ({ x0: W, x1: W + OT, y0: a, y1: b }), "outer");
 for (const s of bounds) { if (!s.wall) continue;
  pieces(s.a0, s.a1, s.id, s.dir === "v" ? (a: number, b: number) => ({ x0: s.at - PT / 2, x1: s.at + PT / 2, y0: a, y1: b }) : (a: number, b: number) => ({ x0: a, x1: b, y0: s.at - PT / 2, y1: s.at + PT / 2 }), "part"); }
 return out;
}
function wallSide(r: Rect, bounds: Bound[], side: "x0" | "x1" | "y0" | "y1") {
 const v = side === "x0" || side === "x1", c = r[side];
 return bounds.some((b: Bound) => b.wall && (b.dir === "v") === v && Math.abs(b.at - c) < 1 && b.a0 <= (v ? r.y0 : r.x0) + 1 && b.a1 >= (v ? r.y1 : r.x1) - 1);
}
function innerOf(r: Rect, W: number, D: number, bounds: Bound[]): Rect {
 const t = PT / 2;
 return { x0: r.x0 + (r.x0 > 0 && wallSide(r, bounds, "x0") ? t : 0), y0: r.y0 + (r.y0 > 0 && wallSide(r, bounds, "y0") ? t : 0), x1: r.x1 - (r.x1 < W && wallSide(r, bounds, "x1") ? t : 0), y1: r.y1 - (r.y1 < D && wallSide(r, bounds, "y1") ? t : 0) };
}
// 壁なしでつながる部屋を同じ「区画」にまとめる
function spacesOf(rooms: Room[], bounds: Bound[]): Record<string, string> {
 const par: Record<string, string> = {}; for (const r of rooms) par[r.id] = r.id;
 const f = (x: string): string => par[x] === x ? x : (par[x] = f(par[x]));
 for (const b of bounds) { if (b.wall) continue; const v = b.dir === "v";
  const A = rooms.filter((r: Room) => Math.abs((v ? r.x1 : r.y1) - b.at) < 1), B = rooms.filter((r: Room) => Math.abs((v ? r.x0 : r.y0) - b.at) < 1);
  for (const p of A) for (const q of B) { const ov = Math.min(v ? p.y1 : p.x1, v ? q.y1 : q.x1, b.a1) - Math.max(v ? p.y0 : p.x0, v ? q.y0 : q.x0, b.a0); if (ov > 1) par[f(p.id)] = f(q.id); } }
 const out: Record<string, string> = {}; for (const r of rooms) out[r.id] = f(r.id); return out;
}
function isoWallBoxes(solids: Solid[]) { return solids.map((s: Solid) => ({ x0: s.x0, x1: s.x1, y0: s.y0, y1: s.y1, z0: 0, z1: 1000 })); }
const roomAt = (rooms: Room[], x: number, y: number) => rooms.find((r: Room) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1) || null;

// ===== ドア =====
const sideLen = (s: Side, W: number, D: number) => s === "N" || s === "S" ? W : D;
function doorsOf(W: number, D: number, ents: Ent[], pdoors: PDoor[], bounds: Bound[]): DoorG[] {
 const out: DoorG[] = [];
 for (const e of ents) { const len = sideLen(e.side, W, D); if (len < e.w + 100) continue; const pos = clamp(e.pos, 0, len - e.w);
  const g = e.side === "N" ? { dir: "h", c: 0, sg: 1 } : e.side === "S" ? { dir: "h", c: D, sg: -1 } : e.side === "W" ? { dir: "v", c: 0, sg: 1 } : { dir: "v", c: W, sg: -1 };
  out.push({ id: e.id, kind: "ent", ref: e.side, dir: g.dir as "h" | "v", c: g.c, s0: pos, w: e.w, sg: g.sg * (e.flip ? -1 : 1), style: styleOf(e.style), thick: OT }); }
 for (const d of pdoors) { const b = bounds.find((q: Bound) => q.id === d.part); if (!b || !b.wall) continue; const len = b.a1 - b.a0; if (len < d.w + 100) continue;
  out.push({ id: d.id, kind: "pdoor", ref: b.id, dir: b.dir === "v" ? "v" : "h", c: b.at, s0: b.a0 + clamp(d.pos, 0, len - d.w), w: d.w, sg: d.flip ? -1 : 1, style: styleOf(d.style), thick: PT }); }
 return out;
}
const swingArea = (g: DoorG): Rect => g.dir === "h" ? { x0: g.s0, x1: g.s0 + g.w, y0: g.sg > 0 ? g.c : g.c - g.w, y1: g.sg > 0 ? g.c + g.w : g.c } : { y0: g.s0, y1: g.s0 + g.w, x0: g.sg > 0 ? g.c : g.c - g.w, x1: g.sg > 0 ? g.c + g.w : g.c };
const frontZone = (g: DoorG, depth: number): Rect => g.dir === "h" ? { x0: g.s0, x1: g.s0 + g.w, y0: g.sg > 0 ? g.c : g.c - depth, y1: g.sg > 0 ? g.c + depth : g.c } : { y0: g.s0, y1: g.s0 + g.w, x0: g.sg > 0 ? g.c : g.c - depth, x1: g.sg > 0 ? g.c + depth : g.c };
function arcPath(g: DoorG) {
 const H = g.dir === "h" ? [g.s0, g.c] : [g.c, g.s0], Tp = g.dir === "h" ? [g.s0, g.c + g.sg * g.w] : [g.c + g.sg * g.w, g.s0], E = g.dir === "h" ? [g.s0 + g.w, g.c] : [g.c, g.s0 + g.w];
 const cr = (Tp[0] - H[0]) * (E[1] - H[1]) - (Tp[1] - H[1]) * (E[0] - H[0]);
 return `M${H[0]} ${H[1]}L${Tp[0]} ${Tp[1]}A${g.w} ${g.w} 0 0 ${cr > 0 ? 1 : 0} ${E[0]} ${E[1]}`;
}
function wallBand(g: DoorG, a0: number, a1: number): Rect {
 const t = Math.min(g.thick * 0.72, 90), lo = Math.min(a0, a1), hi = Math.max(a0, a1);
 return g.dir === "h" ? { x0: lo, x1: hi, y0: g.c - t / 2, y1: g.c + t / 2 } : { y0: lo, y1: hi, x0: g.c - t / 2, x1: g.c + t / 2 };
}
function leafRects(g: DoorG): Rect[] {
 if (g.style === "auto") { const pw = g.w * 0.42, gap = 50; return [wallBand(g, g.s0 + gap - pw, g.s0 + gap), wallBand(g, g.s0 + g.w - gap, g.s0 + g.w - gap + pw)]; }
 const pw = g.w * 0.85; return [wallBand(g, g.s0 - pw + 70, g.s0 + 70)];
}
function doorIsoBoxes(g: DoorG): any[] {
 const t = Math.max(40, g.thick * 0.5), z1 = 850;
 const col = g.style === "auto" ? "#b8dceb" : g.style === "slide" ? "#d8d4cc" : "#c98d5a";
 const top = g.style === "auto" ? "#d7f0f7" : g.style === "slide" ? "#e8e4dc" : "#d6a06b";
 const box = (a0: number, a1: number) => g.dir === "h" ? { x0: a0, x1: a1, y0: g.c - t / 2, y1: g.c + t / 2, z0: 0, z1, col, top } : { y0: a0, y1: a1, x0: g.c - t / 2, x1: g.c + t / 2, z0: 0, z1, col, top };
 if (g.style === "auto") { const m = g.s0 + g.w / 2; return [box(g.s0, m - 20), box(m + 20, g.s0 + g.w)]; }
 return [box(g.s0, g.s0 + g.w)];
}

// ===== 家具の形 =====
function fp(it: Item): Rect { const t = T[it.type], sw = it.rot === 90 || it.rot === 270; return { x0: it.x, y0: it.y, x1: it.x + (sw ? t.d : t.w), y1: it.y + (sw ? t.w : t.d) }; }
function localBox(it: Item, u0: number, u1: number, v0: number, v1: number): Rect {
 const f = fp(it);
 if (it.rot === 0) return { x0: f.x0 + u0, x1: f.x0 + u1, y0: f.y0 + v0, y1: f.y0 + v1 };
 if (it.rot === 90) return { x0: f.x1 - v1, x1: f.x1 - v0, y0: f.y0 + u0, y1: f.y0 + u1 };
 if (it.rot === 180) return { x0: f.x1 - u1, x1: f.x1 - u0, y0: f.y1 - v1, y1: f.y1 - v0 };
 return { x0: f.x0 + v0, x1: f.x0 + v1, y0: f.y1 - u1, y1: f.y1 - u0 };
}
function itemBoxes(it: Item): any[] {
 const t = T[it.type], w = t.w, d = t.d, h = t.h, o: any[] = [];
 const B = (u0: number, u1: number, v0: number, v1: number, z0: number, z1: number, col: string, top?: string) => o.push({ ...localBox(it, u0, u1, v0, v1), z0, z1, col, top });
 if (it.type === "desk") { B(30, w - 30, 40, d - 40, 0, 690, "#dcd6cc"); B(0, w, 0, d, 690, 720, "#e9c28c"); B(w / 2 - 270, w / 2 + 270, 60, 90, 720, 1060, "#3a4556"); }
 else if (it.type === "chair") { B(w / 2 - 50, w / 2 + 50, d / 2 - 50, d / 2 + 50, 0, 380, "#5a6470"); B(40, w - 40, 40, d - 90, 380, 450, "#6f8fcf"); B(55, w - 55, d - 90, d, 380, 880, "#6f8fcf"); }
 else if (it.type === "table") { B(70, 120, 40, d - 40, 0, h - 30, "#a8a299"); B(w - 120, w - 70, 40, d - 40, 0, h - 30, "#a8a299"); B(0, w, 0, d, h - 30, h, "#f4f1ea"); }
 else if (it.type === "shelf") B(0, w, 0, d, 0, h, "#c99560", "#d8a874");
 else if (it.type === "cabinet") B(0, w, 0, d, 0, h, "#e1e4e8");
 else if (it.type === "whiteboard") { B(90, 150, 0, d, 0, 640, "#98a1ab"); B(w - 150, w - 90, 0, d, 0, 640, "#98a1ab"); B(0, w, 0, d, 640, h, "#ffffff"); }
 else if (it.type === "printer") { B(0, w, 0, d, 0, 820, "#e5e8ec"); B(40, w - 40, 50, d - 30, 820, 1000, "#f7f8f9"); }
 return o;
}

// ===== チェック =====
function gapOf(a: Rect, b: Rect) {
 const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0), ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
 if (oy >= 300) { const m = (Math.max(a.y0, b.y0) + Math.min(a.y1, b.y1)) / 2; if (b.x0 >= a.x1) return { g: b.x0 - a.x1, l: [a.x1, m, b.x0, m], R: { x0: a.x1, x1: b.x0, y0: Math.max(a.y0, b.y0), y1: Math.min(a.y1, b.y1) } }; if (a.x0 >= b.x1) return { g: a.x0 - b.x1, l: [b.x1, m, a.x0, m], R: { x0: b.x1, x1: a.x0, y0: Math.max(a.y0, b.y0), y1: Math.min(a.y1, b.y1) } }; }
 if (ox >= 300) { const m = (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2; if (b.y0 >= a.y1) return { g: b.y0 - a.y1, l: [m, a.y1, m, b.y0], R: { y0: a.y1, y1: b.y0, x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1) } }; if (a.y0 >= b.y1) return { g: a.y0 - b.y1, l: [m, b.y1, m, a.y0], R: { y0: b.y1, y1: a.y0, x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1) } }; }
 return null;
}
function near(a: Rect, obs: Rect[], dir: string) { let best: { g: number; mid: number; b: Rect } | null = null;
 for (const b of obs) {
  if (dir === "L" || dir === "R") { const ov = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); if (ov < 100) continue; const g = dir === "R" ? b.x0 - a.x1 : a.x0 - b.x1; if (g < 0) continue; if (!best || g < best.g) best = { g, b, mid: (Math.max(a.y0, b.y0) + Math.min(a.y1, b.y1)) / 2 }; }
  else { const ov = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0); if (ov < 100) continue; const g = dir === "D" ? b.y0 - a.y1 : a.y0 - b.y1; if (g < 0) continue; if (!best || g < best.g) best = { g, b, mid: (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2 }; } }
 return best; }
function between(a: Rect, b: Rect, m: number, dir: string) {
 if (dir === "L") return { l: [b.x1, m, a.x0, m], R: { x0: b.x1, x1: a.x0, y0: a.y0, y1: a.y1 } };
 if (dir === "R") return { l: [a.x1, m, b.x0, m], R: { x0: a.x1, x1: b.x0, y0: a.y0, y1: a.y1 } };
 if (dir === "U") return { l: [m, b.y1, m, a.y0], R: { x0: a.x0, x1: a.x1, y0: b.y1, y1: a.y0 } };
 return { l: [m, a.y1, m, b.y0], R: { x0: a.x0, x1: a.x1, y0: a.y1, y1: b.y0 } };
}
function checks(items: Item[], rooms: Room[], nameOf: (r: Room | null) => string, solids: Solid[], doors: DoorG[], W: number, D: number, space: Record<string, string>): Warn[] {
 const res: Warn[] = [], F = new Map<string, Rect>(items.map((i: Item) => [i.id, fp(i)] as [string, Rect]));
 const rmOf = (f: Rect) => roomAt(rooms, (f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2);
 const rn = (f: Rect) => nameOf(rmOf(f)), nm = (i: Item) => T[i.type].name;
 for (const it of items) { const f = F.get(it.id) as Rect;
  if (f.x0 < 0 || f.y0 < 0 || f.x1 > W || f.y1 > D) res.push({ ids: [it.id], t: `${nm(it)}がフロアの外にはみ出しています` });
  else if (solids.some((s: Solid) => hit(f, s))) res.push({ ids: [it.id], t: `${rn(f)}：${nm(it)}が壁にかかっています` }); }
 for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) { const a = F.get(items[i].id) as Rect, b = F.get(items[j].id) as Rect;
  if (hit(a, b)) res.push({ ids: [items[i].id, items[j].id], t: `${rn(a)}：${nm(items[i])}と${nm(items[j])}が重なっています` }); }
 for (const g of doors) { const label = g.kind === "ent" ? "出入口" : "ドア";
  if (g.style === "hinge") { const s = swingArea(g); for (const it of items) { const f = F.get(it.id) as Rect; if (hit(f, s)) res.push({ ids: [it.id], t: `${rn(f)}：${label}の開く範囲に${nm(it)}がかかっています` }); } }
  else if (g.style === "slide") { const s = frontZone(g, 600); for (const it of items) { const f = F.get(it.id) as Rect; if (hit(f, s)) res.push({ ids: [it.id], t: `${rn(f)}：${label}の手前（約600mm）に${nm(it)}がかかっています` }); } } }
 const blk = items.filter((i: Item) => T[i.type].block);
 for (let i = 0; i < blk.length; i++) { const a = F.get(blk[i].id) as Rect, ra = rmOf(a); if (!ra) continue;
  for (let j = i + 1; j < blk.length; j++) { const b = F.get(blk[j].id) as Rect, rb = rmOf(b); if (!rb || space[rb.id] !== space[ra.id]) continue; const g = gapOf(a, b); if (!g || g.g <= 0 || g.g >= 600) continue;
   if (items.some((o: Item) => o.id !== blk[i].id && o.id !== blk[j].id && hit(F.get(o.id) as Rect, g.R))) continue;
   res.push({ ids: [blk[i].id, blk[j].id], l: g.l, t: `${rn(a)}：${nm(blk[i])}と${nm(blk[j])}のすき間が${mm(g.g)}mm（通るには狭い目安）` }); }
  for (const dir of ["L", "R", "U", "D"]) { const q = near(a, solids, dir); if (!q || q.g <= 0 || q.g >= 600) continue; const s = between(a, q.b, q.mid, dir);
   if (items.some((o: Item) => o.id !== blk[i].id && hit(F.get(o.id) as Rect, s.R))) continue;
   res.push({ ids: [blk[i].id], l: s.l, t: `${rn(a)}：${nm(blk[i])}と壁のすき間が${mm(q.g)}mm（通るには狭い目安）` }); } }
 return res;
}
function freeSpot(n: Rect, w: number, d: number, obs: Rect[]) {
 const cx = (n.x0 + n.x1) / 2, cy = (n.y0 + n.y1) / 2;
 for (const mg of [300, 100, 0]) for (let r = 0; r <= 9000; r += 200) { const k = r ? Math.max(8, Math.round(r / 150)) : 1;
  for (let i = 0; i < k; i++) { const t = i / k * 2 * Math.PI, x = snapN(cx + r * Math.cos(t) - w / 2, 50), y = snapN(cy + r * Math.sin(t) - d / 2, 50);
   if (x < n.x0 || y < n.y0 || x + w > n.x1 || y + d > n.y1) continue;
   if (!obs.some((o: Rect) => hit({ x0: x - mg, y0: y - mg, x1: x + w + mg, y1: y + d + mg }, o))) return [x, y]; } }
 return [clamp(snapN(cx - w / 2, 50), n.x0, n.x1 - w), clamp(snapN(cy - d / 2, 50), n.y0, n.y1 - d)];
}

// ===== 立体図（南東から見下ろす） =====
const CX = Math.cos(Math.PI / 6), SY = 0.5;
const P = (x: number, y: number, z: number) => [(x - y) * CX, (x + y) * SY - z];
function paint(bs: any[]) {
 for (const b of bs) { let h0 = 1e18, h1 = -1e18, a0 = 1e18, a1 = -1e18, c0 = 1e18, c1 = -1e18;
  for (const x of [b.x0, b.x1]) for (const y of [b.y0, b.y1]) for (const z of [b.z0, b.z1]) { const sx = (x - y) * CX, sy = (x + y) * SY - z, a = -SY * sx + CX * sy, c = SY * sx + CX * sy;
   if (sx < h0) h0 = sx; if (sx > h1) h1 = sx; if (a < a0) a0 = a; if (a > a1) a1 = a; if (c < c0) c0 = c; if (c > c1) c1 = c; }
  b.iv = [h0, h1, a0, a1, c0, c1]; }
 const n = bs.length, adj: number[][] = Array.from({ length: n }, () => []), deg = new Int32Array(n), e = .5;
 const behind = (A: any, B: any) => A.x1 <= B.x0 + e ? -1 : B.x1 <= A.x0 + e ? 1 : A.y1 <= B.y0 + e ? -1 : B.y1 <= A.y0 + e ? 1 : A.z1 <= B.z0 + e ? -1 : B.z1 <= A.z0 + e ? 1 : 0;
 for (let i = 0; i < n; i++) { const p = bs[i].iv; for (let j = i + 1; j < n; j++) { const q = bs[j].iv;
  if (p[0] >= q[1] - e || q[0] >= p[1] - e || p[2] >= q[3] - e || q[2] >= p[3] - e || p[4] >= q[5] - e || q[4] >= p[5] - e) continue;
  const r = behind(bs[i], bs[j]); if (r < 0) { adj[i].push(j); deg[j]++; } else if (r > 0) { adj[j].push(i); deg[i]++; } } }
 const key = (b: any) => b.x0 + b.y0 + b.z0 * .5, ready: number[] = [], done = new Uint8Array(n), out: any[] = [];
 for (let i = 0; i < n; i++) if (!deg[i]) ready.push(i);
 while (out.length < n) {
  if (!ready.length) { let best = -1; for (let i = 0; i < n; i++) if (!done[i] && (best < 0 || key(bs[i]) < key(bs[best]))) best = i; ready.push(best); }
  let bi = 0; for (let k = 1; k < ready.length; k++) if (key(bs[ready[k]]) < key(bs[ready[bi]])) bi = k;
  const i = ready.splice(bi, 1)[0]; if (done[i]) continue; done[i] = 1; out.push(bs[i]);
  for (const j of adj[i]) if (!done[j] && --deg[j] === 0) ready.push(j);
 }
 return out;
}
function buildIso(W: number, D: number, rooms: Room[], nameOf: (r: Room | null) => string, solids: Solid[], items: Item[], doors: DoorG[], bounds: Bound[]) {
 const polys: { pts: string; fill: string; line?: boolean }[] = []; let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
 const pr = (x: number, y: number, z: number) => { const p = P(x, y, z); bx0 = Math.min(bx0, p[0]); bx1 = Math.max(bx1, p[0]); by0 = Math.min(by0, p[1]); by1 = Math.max(by1, p[1]); return p; };
 const pts = (a: number[][]) => a.map((p: number[]) => p[0].toFixed(0) + "," + p[1].toFixed(0)).join(" ");
 const pg = (a: number[][], fill: string) => polys.push({ pts: pts(a), fill });
 const box = (b: any) => { const c = b.col, top = b.top || c, lf = b.lf || shade(c, -.07), rf = b.rf || shade(c, -.17);
  pg([pr(b.x0, b.y1, b.z0), pr(b.x1, b.y1, b.z0), pr(b.x1, b.y1, b.z1), pr(b.x0, b.y1, b.z1)], lf);
  pg([pr(b.x1, b.y0, b.z0), pr(b.x1, b.y1, b.z0), pr(b.x1, b.y1, b.z1), pr(b.x1, b.y0, b.z1)], rf);
  pg([pr(b.x0, b.y0, b.z1), pr(b.x1, b.y0, b.z1), pr(b.x1, b.y1, b.z1), pr(b.x0, b.y1, b.z1)], top); };
 box({ x0: -OT, x1: W + OT, y0: -OT, y1: D + OT, z0: -200, z1: 0, col: "#ead8c4", lf: "#e7a07f", rf: "#d4855f" });
 rooms.forEach((r: Room, i: number) => pg([pr(r.x0, r.y0, 0), pr(r.x1, r.y0, 0), pr(r.x1, r.y1, 0), pr(r.x0, r.y1, 0)], shade(roomColor(nameOf(r)), i % 2 ? -.04 : .02)));
 for (const b of bounds) if (!b.wall) polys.push({ pts: pts(b.dir === "v" ? [pr(b.at, b.a0, 0), pr(b.at, b.a1, 0)] : [pr(b.a0, b.at, 0), pr(b.a1, b.at, 0)]), fill: "none", line: true });
 const bs: any[] = isoWallBoxes(solids).map((s: any) => ({ ...s, col: "#efe4d1", top: "#fdf9f1", rf: "#dfcfb5" }));
 for (const g of doors) bs.push(...doorIsoBoxes(g));
 for (const it of items) bs.push(...itemBoxes(it));
 for (const b of paint(bs)) box(b);
 // 名前札は床の中心（高さ0）に置き、平面図の部屋と位置を一致させる
 const labels = rooms.map((r: Room) => ({ id: r.id, p: P((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 0), t: nameOf(r) }));
 return { polys, labels, b: [bx0, by0, bx1, by1] };
}

// ===== 書き出しコード（FUKANZU1:）：フロア全体を1行の文字列にする =====
function b64Utf8(s: string): string {
 const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
 const q = encodeURIComponent(s), by: number[] = [];
 for (let i = 0; i < q.length; i++) { if (q.charAt(i) === "%") { by.push(parseInt(q.slice(i + 1, i + 3), 16)); i += 2; } else by.push(q.charCodeAt(i)); }
 let o = "";
 for (let i = 0; i < by.length; i += 3) {
  const a = by[i], b = i + 1 < by.length ? by[i + 1] : 0, c = i + 2 < by.length ? by[i + 2] : 0, n = (a << 16) | (b << 8) | c;
  o += A.charAt((n >> 18) & 63) + A.charAt((n >> 12) & 63) + (i + 1 < by.length ? A.charAt((n >> 6) & 63) : "=") + (i + 2 < by.length ? A.charAt(n & 63) : "=");
 }
 return o;
}
function encodeFloor(W: number, D: number, tree: TNode, rooms: Room[], rname: string[], seats: number[], ents: Ent[], pdoors: PDoor[], items: Item[]): string {
 const idx: Record<string, number> = {}; let c = 0;
 const enc = (n: TNode): unknown => {
  if (n.k === "leaf") return 0;
  idx[n.id] = c++;
  const a = enc(n.a), b = enc(n.b);
  return [n.dir, Math.round(n.r * 1e6) / 1e6, n.wall ? 1 : 0, a, b];
 };
 const t = enc(tree);
 const data = {
  v: 1, W: Math.round(W), D: Math.round(D), t,
  e: ents.map((e: Ent) => [e.side, Math.round(e.pos), e.w, styleOf(e.style), e.flip ? 1 : 0]),
  p: pdoors.filter((d: PDoor) => idx[d.part] !== undefined).map((d: PDoor) => [idx[d.part], Math.round(d.pos), d.w, styleOf(d.style), d.flip ? 1 : 0]),
  i: items.map((it: Item) => [it.type, Math.round(it.x), Math.round(it.y), it.rot]),
  r: rooms.map((r: Room, k: number) => [rname[k], Math.round(r.x0), Math.round(r.y0), Math.round(r.x1), Math.round(r.y1), seats[k]]),
 };
 return "FUKANZU1:" + b64Utf8(JSON.stringify(data));
}

export default function App() {
 const theme = useGrokTheme();
 const [step, setStep] = useState(0);
 const [W, setW] = useState(12000);
 const [D, setD] = useState(8000);
 const [wTxt, setWTxt] = useState("12000");
 const [dTxt, setDTxt] = useState("8000");
 const [ents, setEnts] = useState<Ent[]>([]);
 const [tree, setTree] = useState<TNode>({ k: "leaf", id: "g0L1" });
 const [count, setCount] = useState(1);
 const [ops, setOps] = useState<Op[]>([]);
 const [planKey, setPlanKey] = useState("one");
 const [pdoors, setPdoors] = useState<PDoor[]>([]);
 const [names, setNames] = useState<Record<string, string>>({});
 const [items, setItems] = useState<Item[]>([]);
 const [sel, setSel] = useState<{ t: string; id: string } | null>(null);
 const [custom, setCustom] = useState("");
 const [note, setNote] = useState("");
 const [focus, setFocus] = useState(false);
 const [frozen, setFrozen] = useState<number[] | null>(null);
 const [planW, setPlanW] = useState(360);
 const [isoW, setIsoW] = useState(360);
 const planBox = useRef<HTMLDivElement>(null);
 const isoBox = useRef<HTMLDivElement>(null);
 const planSvg = useRef<SVGSVGElement>(null);
 const drag = useRef<any>(null);
 const gen = useRef(0);

 useEffect(() => {
  const upd = () => { if (planBox.current && planBox.current.clientWidth) setPlanW(planBox.current.clientWidth); if (isoBox.current && isoBox.current.clientWidth) setIsoW(isoBox.current.clientWidth); };
  upd(); const ro = new ResizeObserver(upd);
  if (planBox.current) ro.observe(planBox.current); if (isoBox.current) ro.observe(isoBox.current);
  return () => ro.disconnect();
 }, [step]);

 const L = useMemo(() => layoutTree(tree, W, D), [tree, W, D]);
 const space = useMemo(() => spacesOf(L.rooms, L.bounds), [L]);
 const doors = useMemo(() => doorsOf(W, D, ents, pdoors, L.bounds), [W, D, ents, pdoors, L]);
 const solids = useMemo(() => solidsOf(W, D, L.bounds, doors), [W, D, L, doors]);
 const nameOf = (r: Room | null) => { if (!r) return "フロア外"; return names[r.id] || `部屋${L.rooms.findIndex((q: Room) => q.id === r.id) + 1}`; };
 const warns = useMemo(() => checks(items, L.rooms, nameOf, solids, doors, W, D, space), [items, L, names, solids, doors, W, D, space]);
 const iso = useMemo(() => step === 4 ? buildIso(W, D, L.rooms, nameOf, solids, items, doors, L.bounds) : null, [step, W, D, L, names, solids, items, doors]);
 const props = useMemo(() => proposals(count, W, D, "view", (t: TNode) => applyOps(t, ops)), [count, W, D, ops]);
 const nSpaces = new Set(Object.values(space)).size, nLines = L.bounds.filter((b: Bound) => !b.wall).length;

 const selRoom = sel && sel.t === "room" ? L.rooms.find((r: Room) => r.id === sel.id) || null : null;
 const selItem = sel && sel.t === "item" ? items.find((i: Item) => i.id === sel.id) || null : null;
 const selEnt = sel && sel.t === "ent" ? ents.find((e: Ent) => e.id === sel.id) || null : null;
 const selBound = sel && sel.t === "bound" ? L.bounds.find((b: Bound) => b.id === sel.id) || null : null;
 const selPDoor = sel && sel.t === "pdoor" ? pdoors.find((d: PDoor) => d.id === sel.id) || null : null;
 const itemRoom = selItem ? roomAt(L.rooms, (fp(selItem).x0 + fp(selItem).x1) / 2, (fp(selItem).y0 + fp(selItem).y1) / 2) : null;
 const ctxRoom = selRoom || itemRoom;
 const target = ctxRoom || L.rooms.slice().sort((a: Room, b: Room) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0))[0];

 const pad = 1300;
 const vbFull = [-pad, -pad, W + 2 * pad, D + 2 * pad];
 const vbFocus = focus && ctxRoom && (step === 1 || step === 3) ? [ctxRoom.x0 - 900, ctxRoom.y0 - 900, ctxRoom.x1 - ctxRoom.x0 + 1800, ctxRoom.y1 - ctxRoom.y0 + 1800] : null;
 const vb = frozen || vbFocus || vbFull;
 const u = vb[2] / Math.max(200, planW), fs = 12 * u;

 const goStep = (s: number) => { setStep(clamp(s, 0, 4)); setSel(null); setFocus(false); setNote(""); };
 const toW = (cx: number, cy: number) => { const svg = planSvg.current; const m = svg && svg.getScreenCTM(); if (!m) return [0, 0]; const p = new DOMPoint(cx, cy).matrixTransform(m.inverse()); return [p.x, p.y]; };
 const along = (s: Side, x: number, y: number) => s === "N" || s === "S" ? x : y;
 const nearSide = (x: number, y: number): Side | null => {
  const tol = Math.max(500, 30 * u), c: [Side, number][] = [];
  if (x >= 0 && x <= W) { c.push(["N", Math.abs(y)]); c.push(["S", Math.abs(y - D)]); }
  if (y >= 0 && y <= D) { c.push(["W", Math.abs(x)]); c.push(["E", Math.abs(x - W)]); }
  c.sort((a: [Side, number], b: [Side, number]) => a[1] - b[1]);
  return c.length && c[0][1] <= tol ? c[0][0] : null;
 };

 // 部屋割りの案を適用（名前は順番どおりに引き継ぐ）
 const applyPlan = (n: number, key: string | null) => {
  gen.current += 1;
  const ps = proposals(n, W, D, "g" + gen.current + "_", (t: TNode) => applyOps(t, ops));
  const p = ps.find((q: Plan) => q.key === key) || ps[0];
  const oldNames = leavesOf(tree).map((l: Leaf) => names[l.id] || "");
  const nn: Record<string, string> = {};
  leavesOf(p.tree).forEach((l: Leaf, i: number) => { const old = oldNames[i] || "", v = p.preset[l.id] || (old !== "廊下" ? old : ""); if (v) nn[l.id] = v; });
  setTree(p.tree); setNames(nn); setCount(n); setPlanKey(p.key); setSel(null); setFocus(false);
  if (pdoors.length) { setNote(`部屋割りを変えたので、室内ドア${pdoors.length}枚を外しました。`); setPdoors([]); } else setNote("");
 };
 const setWall = (b: Bound, wall: boolean) => {
  setTree(mapNode(tree, b.id, (s: Split) => ({ ...s, wall })));
  const gone = pdoors.filter((d: PDoor) => d.part === b.id);
  if (!wall && gone.length) { setPdoors(pdoors.filter((d: PDoor) => d.part !== b.id)); setNote(`壁なしにしたので、この境目のドア${gone.length}枚を外しました。`); } else setNote("");
 };

 const doOp = (op: Op) => {
  const nt = op === "R" ? rotTree(tree) : flipTree(tree, op === "X" ? "x" : "y");
  if (!fitsFloor(nt, W, D)) { setNote("この向きにすると1.5m未満の部屋ができるので、回転しませんでした。"); return; }
  const nl = layoutTree(nt, W, D), r = xformDoors(pdoors, L.bounds, nl.bounds, op);
  const cl = (bs: Bound[]) => bs.filter((b: Bound) => Math.abs(b.at - b.want) > 25).length;
  const msg: string[] = [];
  if (r.dropped) msg.push(`室内ドア${r.dropped}枚を外しました（置ける長さがなくなったため）`);
  if (cl(nl.bounds) > cl(L.bounds)) msg.push("部屋が1.5m未満にならないよう、境目を少し調整しました");
  setTree(nt); setPdoors(r.doors); setOps(pushOp(ops, op)); setSel(null); setFocus(false);
  setNote(msg.length ? msg.join("。") + "。" : "");
 };
 const onDown = (e: PointerEvent<SVGSVGElement>) => {
  const ne: any = e.nativeEvent;
  const el = (e.target as Element).closest("[data-k]"), k = el ? el.getAttribute("data-k") || "" : "", [t, id] = k.split(":");
  const [x, y] = toW(e.clientX, e.clientY);
  const start = (d: any) => { drag.current = d; setFrozen(vb); if (planSvg.current) planSvg.current.setPointerCapture(ne.pointerId); e.preventDefault(); };
  if (step === 0) { if (t === "corner") start({ t: "corner" }); return; }
  if (step === 2) {
   setNote("");
   if (t === "pdoor") { const d = pdoors.find((q: PDoor) => q.id === id), b = d && L.bounds.find((q: Bound) => q.id === d.part); if (!d || !b) return; setSel({ t: "pdoor", id }); start({ t: "pdoor", id, off: (b.dir === "v" ? y : x) - b.a0 - clamp(d.pos, 0, b.a1 - b.a0 - d.w) }); return; }
   if (t === "bound") { setSel({ t: "bound", id }); return; }
   if (t === "ent") { const en = ents.find((q: Ent) => q.id === id); if (!en) return; setSel({ t: "ent", id }); start({ t: "ent", id, off: along(en.side, x, y) - clamp(en.pos, 0, sideLen(en.side, W, D) - en.w) }); return; }
   const s = nearSide(x, y);
   if (s) { const w = 900, len = sideLen(s, W, D); if (len < w + 100) return; const en: Ent = { id: nid("e"), side: s, pos: clamp(snapN(along(s, x, y) - w / 2, 50), 0, len - w), w, style: "hinge", flip: false };
    setEnts(ents.concat([en])); setSel({ t: "ent", id: en.id }); start({ t: "ent", id: en.id, off: along(s, x, y) - en.pos }); }
   else setSel(null);
   return;
  }
  if (step === 1) {
   setNote("");
   if (t === "bound") { setSel({ t: "bound", id }); start({ t: "bound", id }); return; }
   if (t === "room") { setSel({ t: "room", id }); return; }
   setSel(null); return;
  }
  if (step === 3) {
   if (t === "item") { const it = items.find((q: Item) => q.id === id); if (!it) return; setSel({ t: "item", id }); start({ t: "item", id, dx: x - it.x, dy: y - it.y }); return; }
   if (t === "room") { setSel({ t: "room", id }); return; }
   setSel(null);
  }
 };
 const onMove = (e: PointerEvent<SVGSVGElement>) => {
  const dg = drag.current; if (!dg) return;
  const [x, y] = toW(e.clientX, e.clientY);
  if (dg.t === "corner") { const nw = clamp(snapN(x, 100), 3000, 40000), nd = clamp(snapN(y, 100), 3000, 40000); if (nw !== W || nd !== D) { setW(nw); setD(nd); setWTxt(String(nw)); setDTxt(String(nd)); } }
  else if (dg.t === "ent") setEnts((prev: Ent[]) => prev.map((en: Ent) => en.id === dg.id ? { ...en, pos: clamp(snapN(along(en.side, x, y) - dg.off, 50), 0, sideLen(en.side, W, D) - en.w) } : en));
  else if (dg.t === "bound") { const b = L.bounds.find((q: Bound) => q.id === dg.id); if (!b) return; const nt = moveBound(tree, b, snapN(b.dir === "v" ? x : y, 50)); if (nt !== tree) setTree(nt); }
  else if (dg.t === "pdoor") { setPdoors((prev: PDoor[]) => prev.map((d: PDoor) => { if (d.id !== dg.id) return d; const b = L.bounds.find((q: Bound) => q.id === d.part); if (!b) return d;
   return { ...d, pos: clamp(snapN((b.dir === "v" ? y : x) - b.a0 - dg.off, 50), 0, b.a1 - b.a0 - d.w) }; })); }
  else if (dg.t === "item") { setItems((prev: Item[]) => prev.map((it: Item) => { if (it.id !== dg.id) return it;
   const f0 = fp(it), fw = f0.x1 - f0.x0, fh = f0.y1 - f0.y0; let nx = snapN(x - dg.dx, 50), ny = snapN(y - dg.dy, 50);
   const r = roomAt(L.rooms, nx + fw / 2, ny + fh / 2);
   if (r) { const n = innerOf(r, W, D, L.bounds); if (Math.abs(nx - n.x0) < 150) nx = n.x0; if (Math.abs(nx + fw - n.x1) < 150) nx = n.x1 - fw; if (Math.abs(ny - n.y0) < 150) ny = n.y0; if (Math.abs(ny + fh - n.y1) < 150) ny = n.y1 - fh; }
   return nx === it.x && ny === it.y ? it : { ...it, x: nx, y: ny }; })); }
 };
 const onUp = () => { drag.current = null; setFrozen(null); };

 const setWidth = (v: string, which: "w" | "d") => { if (which === "w") setWTxt(v); else setDTxt(v); const n = Math.round(Number(v)); if (n >= 3000 && n <= 40000) { if (which === "w") setW(n); else setD(n); } };
 const addPDoor = () => { if (!selBound || !selBound.wall) return; const w = 800, len = selBound.a1 - selBound.a0; if (len < w + 100) return; const d: PDoor = { id: nid("d"), part: selBound.id, pos: snapN((len - w) / 2, 50), w, flip: false, style: "hinge" }; setPdoors(pdoors.concat([d])); setSel({ t: "pdoor", id: d.id }); };
 const nameRoom = (n: string) => { if (!selRoom || !n.trim()) return; setNames({ ...names, [selRoom.id]: n.trim().slice(0, 12) }); };
 const addItem = (type: string) => { if (!target || !T[type]) return; const t = T[type], n = innerOf(target, W, D, L.bounds);
  const obs = items.map(fp).concat(doors.filter((g: DoorG) => g.style === "hinge").map(swingArea), doors.filter((g: DoorG) => g.style === "slide").map((g: DoorG) => frontZone(g, 600))); const [x, y] = freeSpot(n, t.w, t.d, obs);
  const it: Item = { id: nid("i"), type, x, y, rot: 0 }; setItems(items.concat([it])); setSel({ t: "item", id: it.id }); };
 const actItem = (a: string) => { if (!selItem) return;
  if (a === "rot") { const f = fp(selItem), cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2, nIt: Item = { ...selItem, rot: (selItem.rot + 90) % 360 }, g = fp(nIt);
   nIt.x = Math.round((cx - (g.x1 - g.x0) / 2) / 10) * 10; nIt.y = Math.round((cy - (g.y1 - g.y0) / 2) / 10) * 10; setItems(items.map((i: Item) => i.id === selItem.id ? nIt : i)); }
  else if (a === "dup") { const nIt: Item = { ...selItem, id: nid("i"), x: selItem.x + 300, y: selItem.y + 300 }; setItems(items.concat([nIt])); setSel({ t: "item", id: nIt.id }); }
  else if (a === "del") { setItems(items.filter((i: Item) => i.id !== selItem.id)); setSel(null); } };

 // ===== 平面図 =====
 const bad = new Set<string>(); for (const w of warns) for (const id of w.ids) bad.add(id);
 const ink = "#4a3e35", label = "#7d6f60", blue = "#2f6fd6";
 const txt = (x: number, y: number, s: number, t: string, col: string, bold?: boolean, key?: string) => <text key={key} x={x} y={y + s * .36} fontSize={s} textAnchor="middle" fill={col} fontWeight={bold ? 700 : 500} stroke="#fbf6ec" strokeWidth={s * .25} paintOrder="stroke" style={{ pointerEvents: "none" }}>{t}</text>;
 const dimLine = (l: number[], g: number, col: string, key: string) => { const hz = Math.abs(l[1] - l[3]) < 1, mx = (l[0] + l[2]) / 2, my = (l[1] + l[3]) / 2;
  return <g key={key} style={{ pointerEvents: "none" }}><line x1={l[0]} y1={l[1]} x2={l[2]} y2={l[3]} stroke={col} strokeWidth={2} vectorEffect="non-scaling-stroke" />{txt(hz ? mx : mx + fs * 1.6, hz ? my - fs * .9 : my, fs * .95, mm(g), col, true)}</g>; };
 const roomsEls = L.rooms.map((r: Room) => {
  const n = nameOf(r), isSel = selRoom && selRoom.id === r.id;
  return <rect key={"r" + r.id} data-k={`room:${r.id}`} x={r.x0} y={r.y0} width={r.x1 - r.x0} height={r.y1 - r.y0} fill={shade(roomColor(n), .35)} stroke={isSel ? blue : "none"} strokeWidth={isSel ? 3 : 0} vectorEffect="non-scaling-stroke" />;
 });
 const grid: JSX.Element[] = []; for (let x = 1000; x < W; x += 1000) grid.push(<line key={"gx" + x} x1={x} y1={0} x2={x} y2={D} />); for (let y = 1000; y < D; y += 1000) grid.push(<line key={"gy" + y} x1={0} y1={y} x2={W} y2={y} />);
 const roomLabels = step === 0 ? [] : L.rooms.map((r: Room) => { const n = nameOf(r), cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2, s = Math.min(fs * 1.1, (r.x1 - r.x0) / (Array.from(n).length * 1.15));
  const sub = `${area(r)}㎡`, s2 = Math.min(fs * .9, (r.x1 - r.x0) / (sub.length * .75));
  return <g key={"rl" + r.id}>{txt(cx, cy - (step >= 1 ? s * .6 : 0), s, n, label, true)}{step >= 1 ? txt(cx, cy + s * .75, s2, sub, label) : null}</g>; });
 const itemEls = items.map((it: Item) => { const t = T[it.type], f = fp(it), isSel = selItem && selItem.id === it.id;
  const det = it.type === "desk" ? localBox(it, t.w / 2 - 270, t.w / 2 + 270, 50, 100) : it.type === "chair" ? localBox(it, 55, t.w - 55, t.d - 90, t.d) : it.type === "shelf" ? localBox(it, 40, t.w - 40, 0, 80) : null;
  const sw = Math.min(f.x1 - f.x0, f.y1 - f.y0), ls = t.s ? Math.min(fs * .85, (f.x1 - f.x0) / (Array.from(t.s).length * 1.15), (f.y1 - f.y0) * .6) : 0;
  return <g key={"i" + it.id} data-k={step === 3 ? `item:${it.id}` : undefined} style={{ pointerEvents: step === 3 ? "auto" : "none" }}>
   <rect x={f.x0} y={f.y0} width={f.x1 - f.x0} height={f.y1 - f.y0} rx={Math.min(35, sw / 4)} fill={t.c} stroke={isSel ? blue : bad.has(it.id) ? "#d14b3c" : "#6b5a4c"} strokeWidth={isSel ? 3 : bad.has(it.id) ? 2.2 : 1} vectorEffect="non-scaling-stroke" />
   {det ? <rect x={det.x0} y={det.y0} width={det.x1 - det.x0} height={det.y1 - det.y0} fill={it.type === "desk" ? "#3a4556" : shade(t.c, -.3)} /> : null}
   {ls >= 7 * u ? txt((f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2, ls, t.s, "#3a2f27") : null}
  </g>; });
 const nearEls: JSX.Element[] = [];
 if (step === 3 && selItem) { const a = fp(selItem);
  const obs = items.filter((i: Item) => i.id !== selItem.id).map(fp).concat(solids);
  for (const dir of ["L", "R", "U", "D"]) { const q = near(a, obs, dir); if (!q || q.g <= 0 || q.g > 5000) continue; const col = q.g < 600 ? "#d14b3c" : q.g < 1200 ? "#d98c1f" : "#3c9a5f";
   nearEls.push(dimLine(between(a, q.b, q.mid, dir).l, q.g, col, "n" + dir)); } }
 const hw = Math.max(PT / 2, 16 * u), ht = Math.max(OT, 16 * u);
 const lineEls = L.bounds.filter((b: Bound) => !b.wall).map((b: Bound) => <line key={"bl" + b.id} x1={b.dir === "v" ? b.at : b.a0} y1={b.dir === "v" ? b.a0 : b.at} x2={b.dir === "v" ? b.at : b.a1} y2={b.dir === "v" ? b.a1 : b.at} stroke={ink} strokeOpacity={0.7} strokeWidth={1.6} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" style={{ pointerEvents: "none" }} />);

 const planSvgEl = (
  <svg ref={planSvg} viewBox={vb.join(" ")} role="img" aria-label="フロアの平面図" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
   style={{ display: "block", width: "100%", height: "auto", touchAction: "none", userSelect: "none", fontFamily: theme.font.family }}>
   <rect x={vb[0]} y={vb[1]} width={vb[2]} height={vb[3]} fill="#fbf6ec" />
   {roomsEls}
   <g stroke="#000000" strokeOpacity={0.07} style={{ pointerEvents: "none" }}>{grid}</g>
   {step >= 1 && step <= 3 ? doors.map((g: DoorG) => {
    if (g.style === "hinge") { const s = swingArea(g); return <g key={"zn" + g.id} style={{ pointerEvents: "none" }}><rect x={s.x0} y={s.y0} width={s.x1 - s.x0} height={s.y1 - s.y0} fill="#d98c1f" fillOpacity={0.08} /><path d={arcPath(g)} fill="none" stroke="#7a6a5c" strokeWidth={1} vectorEffect="non-scaling-stroke" /></g>; }
    const z = frontZone(g, 600), leaves = leafRects(g);
    if (g.style === "slide") return <g key={"zn" + g.id} style={{ pointerEvents: "none" }}><rect x={z.x0} y={z.y0} width={z.x1 - z.x0} height={z.y1 - z.y0} fill="#d98c1f" fillOpacity={0.06} />{leaves.map((r: Rect, i: number) => <rect key={i} x={r.x0} y={r.y0} width={r.x1 - r.x0} height={r.y1 - r.y0} fill="#d8d4cc" stroke="#8a8178" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}</g>;
    return <g key={"zn" + g.id} style={{ pointerEvents: "none" }}><rect x={z.x0} y={z.y0} width={z.x1 - z.x0} height={z.y1 - z.y0} fill="#7aa3c4" fillOpacity={0.07} stroke="#5a8fa8" strokeWidth={1} strokeDasharray="80 60" vectorEffect="non-scaling-stroke" />{leaves.map((r: Rect, i: number) => <rect key={i} x={r.x0} y={r.y0} width={r.x1 - r.x0} height={r.y1 - r.y0} fill="#c5e6f3" stroke="#5a8fa8" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}</g>;
   }) : null}
   {roomLabels}
   {itemEls}
   {step === 3 ? warns.filter((w: Warn) => !!w.l).map((w: Warn, i: number) => dimLine(w.l as number[], Math.abs((w.l as number[])[0] - (w.l as number[])[2]) + Math.abs((w.l as number[])[1] - (w.l as number[])[3]), "#d14b3c", "w" + i)) : null}
   {lineEls}
   {solids.map((s: Solid, i: number) => <rect key={"s" + i} x={s.x0} y={s.y0} width={s.x1 - s.x0} height={s.y1 - s.y0} fill={ink} style={{ pointerEvents: "none" }} />)}
   {step === 2 ? <g fill={blue} fillOpacity={0.18} style={{ pointerEvents: "none" }}><rect x={-OT} y={-OT} width={W + 2 * OT} height={OT} /><rect x={-OT} y={D} width={W + 2 * OT} height={OT} /><rect x={-OT} y={0} width={OT} height={D} /><rect x={W} y={0} width={OT} height={D} /></g> : null}
   {step === 1 ? L.bounds.map((b: Bound) => { const on = selBound && selBound.id === b.id; const r = b.dir === "v" ? { x0: b.at - hw, x1: b.at + hw, y0: b.a0, y1: b.a1 } : { x0: b.a0, x1: b.a1, y0: b.at - hw, y1: b.at + hw };
    const mx = b.dir === "v" ? b.at : (b.a0 + b.a1) / 2, my = b.dir === "v" ? (b.a0 + b.a1) / 2 : b.at;
    return <g key={"bh" + b.id} data-k={`bound:${b.id}`}><rect x={r.x0} y={r.y0} width={r.x1 - r.x0} height={r.y1 - r.y0} fill={blue} fillOpacity={on ? 0.35 : 0.001} />
     <circle cx={mx} cy={my} r={13 * u} fill={on ? blue : "#ffffff"} stroke={blue} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
     <path d={b.dir === "v" ? `M${mx - 6 * u} ${my}h${12 * u}` : `M${mx} ${my - 6 * u}v${12 * u}`} stroke={on ? "#ffffff" : blue} strokeWidth={2.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" /></g>; }) : null}
   {step === 2 ? L.bounds.filter((b: Bound) => b.wall).map((b: Bound) => { const on = selBound && selBound.id === b.id; const r = b.dir === "v" ? { x0: b.at - hw, x1: b.at + hw, y0: b.a0, y1: b.a1 } : { x0: b.a0, x1: b.a1, y0: b.at - hw, y1: b.at + hw };
    return <rect key={"bw" + b.id} data-k={`bound:${b.id}`} x={r.x0} y={r.y0} width={r.x1 - r.x0} height={r.y1 - r.y0} fill={blue} fillOpacity={on ? 0.4 : 0.18} />; }) : null}
   {step === 2 ? doors.map((g: DoorG) => { const on = sel && sel.id === g.id;
    const r = g.dir === "h" ? { x0: g.s0, x1: g.s0 + g.w, y0: g.c - ht, y1: g.c + ht } : { y0: g.s0, y1: g.s0 + g.w, x0: g.c - ht, x1: g.c + ht };
    return <rect key={"dh" + g.id} data-k={`${g.kind}:${g.id}`} x={r.x0} y={r.y0} width={r.x1 - r.x0} height={r.y1 - r.y0} rx={ht / 2} fill={blue} fillOpacity={on ? 0.45 : 0.15} stroke={blue} strokeWidth={on ? 2 : 1} vectorEffect="non-scaling-stroke" />; }) : null}
   {nearEls}
   {step === 0 ? <g>
    {txt(W / 2, -OT - fs * 1.4, fs * 1.1, `幅 ${mm(W)}mm`, ink, true)}
    <text x={-OT - fs * 1.4} y={D / 2} fontSize={fs * 1.1} textAnchor="middle" fill={ink} fontWeight={700} transform={`rotate(-90 ${-OT - fs * 1.4} ${D / 2})`} style={{ pointerEvents: "none" }}>{`奥行 ${mm(D)}mm`}</text>
    {txt(W / 2, D / 2, fs * 1.3, `${area({ x0: 0, y0: 0, x1: W, y1: D })}㎡`, label, true)}
    <circle data-k="corner" cx={W} cy={D} r={18 * u} fill={blue} stroke="#ffffff" strokeWidth={3} vectorEffect="non-scaling-stroke" />
   </g> : null}
  </svg>
 );

 // 案のサムネイル
 const thumb = (p: Plan) => { const lt = layoutTree(p.tree, W, D), on = p.key === planKey;
  return <button key={p.key} onClick={() => applyPlan(count, p.key)} aria-pressed={on}
   style={{ display: "grid", gap: 6, padding: 8, borderRadius: theme.radius.lg, border: `${on ? 2 : 1}px solid ${on ? theme.fill.primary : theme.border.default}`, background: "transparent", color: theme.text.primary, font: "inherit", fontSize: theme.font.label.fontSize, cursor: "pointer", textAlign: "center" }}>
   <svg viewBox={`${-OT} ${-OT} ${W + 2 * OT} ${D + 2 * OT}`} style={{ display: "block", width: "100%", height: "auto" }} aria-hidden="true">
    <rect x={-OT} y={-OT} width={W + 2 * OT} height={D + 2 * OT} fill="#4a3e35" />
    {lt.rooms.map((r: Room) => <rect key={r.id} x={r.x0 + 60} y={r.y0 + 60} width={Math.max(0, r.x1 - r.x0 - 120)} height={Math.max(0, r.y1 - r.y0 - 120)} fill={p.preset[r.id] ? roomColor(p.preset[r.id]) : "#f6ecd9"} />)}
   </svg>
   <span>{p.label}</span>
  </button>; };

 // ===== 画面 =====
 const row = { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" } as any;
 const frame = { background: "#fbf6ec", border: `1px solid ${theme.border.default}`, borderRadius: theme.radius.lg, overflow: "hidden" } as any;
 const seats: Record<string, number> = {};
 for (const it of items) if (it.type === "chair") { const f = fp(it), n = nameOf(roomAt(L.rooms, (f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2)); seats[n] = (seats[n] || 0) + 1; }
 const roomSeat = (r: Room) => items.filter((it: Item) => { if (it.type !== "chair") return false; const f = fp(it); return roomAt(L.rooms, (f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2) === r; }).length;
 const curName = selRoom ? names[selRoom.id] || "" : "";
 const isoFs = iso ? 12.5 * ((iso.b[2] - iso.b[0]) + 1200) / Math.max(200, isoW) : 0;
 const tooSmall = !fitsFloor(tree, W, D);

 return (
  <Page title="職場俯瞰図：フロアをつくる（試作）" lang="ja" width="column" summary="外枠 → 部屋割り → 出入口・ドア → 家具の順に、大きいものから決めていきます。どの段階にも戻って直せます（閉じると最初からになります）。">
   <Section>
    <div style={row}>
     {STEPS.map((s: { n: string; tip: string }, i: number) => { const on = i === step, done = i < step;
      return <button key={s.n} onClick={() => goStep(i)} aria-current={on ? "step" : undefined}
       style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 44, padding: "6px 12px 6px 6px", borderRadius: theme.radius.full, border: `1px solid ${on ? theme.fill.primary : theme.border.default}`, background: on ? theme.fill.primary : "transparent", color: on ? theme.text.onPrimary : theme.text.primary, font: "inherit", fontSize: theme.font.body2.fontSize, cursor: "pointer" }}>
       <span style={{ display: "inline-grid", placeItems: "center", width: 28, height: 28, borderRadius: 14, background: on ? "transparent" : done ? theme.fill.accentSubtle : theme.bg.subtle, fontWeight: theme.weight.semibold, border: on ? `1px solid ${theme.text.onPrimary}` : "none" }}>{i < 4 ? i + 1 : "✓"}</span>{s.n}
      </button>; })}
    </div>
    <Text>{STEPS[step].tip}</Text>
   </Section>

   {step < 4 ? (
    <Section heading={`${step + 1}. ${STEPS[step].n}`}>
     <div ref={planBox} style={frame}>{planSvgEl}</div>
     {(step === 1 || step === 3) && ctxRoom ? <div style={row}><Button label={focus ? "全体を表示" : "この部屋を拡大"} onClick={() => setFocus(!focus)} /></div> : null}

     {step === 0 ? (
      <div style={{ display: "grid", gap: 10 }}>
       <div style={row}>
        <Input label="幅（mm）" type="number" value={wTxt} onChange={(v: string) => setWidth(v, "w")} placeholder="例：12000" />
        <Input label="奥行（mm）" type="number" value={dTxt} onChange={(v: string) => setWidth(v, "d")} placeholder="例：8000" />
       </div>
       <Properties items={[{ label: "広さ", value: `${area({ x0: 0, y0: 0, x1: W, y1: D })}㎡（${(W / 1000).toFixed(1)}m × ${(D / 1000).toFixed(1)}m）` }]} />
      </div>
     ) : null}

     {step === 2 ? (selEnt ? (
      <div style={{ display: "grid", gap: 10 }}>
       <Properties items={[{ label: "場所", value: SIDE_NAME[selEnt.side] }, { label: "幅", value: `${mm(selEnt.w)}mm` }, { label: "種類", value: STYLE_NAME[styleOf(selEnt.style)] }]} />
       <Segmented options={DOOR_STYLES} value={STYLE_NAME[styleOf(selEnt.style)]} onChange={(v: string) => setEnts(ents.map((q: Ent) => q.id === selEnt.id ? { ...q, style: styleFrom(v) } : q))} />
       <Segmented options={WIDTHS} value={`${selEnt.w}mm`} onChange={(v: string) => { const w = parseInt(v, 10); setEnts(ents.map((q: Ent) => q.id === selEnt.id ? { ...q, w, pos: clamp(q.pos, 0, sideLen(q.side, W, D) - w) } : q)); }} />
       <div style={row}>
        {styleOf(selEnt.style) === "hinge" ? <Button label="開く向きを変える" icon="refresh" onClick={() => setEnts(ents.map((q: Ent) => q.id === selEnt.id ? { ...q, flip: !q.flip } : q))} /> : null}
        <Button label="この出入口を削除" onClick={() => { setEnts(ents.filter((q: Ent) => q.id !== selEnt.id)); setSel(null); }} />
       </div>
      </div>
     ) : selPDoor ? (
      <div style={{ display: "grid", gap: 10 }}>
       <Properties items={[{ label: "場所", value: "部屋の間の壁" }, { label: "幅", value: `${mm(selPDoor.w)}mm` }, { label: "種類", value: STYLE_NAME[styleOf(selPDoor.style)] }]} />
       <Segmented options={DOOR_STYLES} value={STYLE_NAME[styleOf(selPDoor.style)]} onChange={(v: string) => setPdoors(pdoors.map((q: PDoor) => q.id === selPDoor.id ? { ...q, style: styleFrom(v) } : q))} />
       <Segmented options={WIDTHS} value={`${selPDoor.w}mm`} onChange={(v: string) => { const w = parseInt(v, 10); setPdoors(pdoors.map((q: PDoor) => q.id === selPDoor.id ? { ...q, w } : q)); }} />
       <div style={row}>
        {styleOf(selPDoor.style) === "hinge" ? <Button label="開く向きを変える" icon="refresh" onClick={() => setPdoors(pdoors.map((q: PDoor) => q.id === selPDoor.id ? { ...q, flip: !q.flip } : q))} /> : null}
        <Button label="このドアを削除" onClick={() => { setPdoors(pdoors.filter((q: PDoor) => q.id !== selPDoor.id)); setSel(null); }} />
       </div>
      </div>
     ) : selBound ? (
      <div style={{ display: "grid", gap: 10 }}>
       <Text>{`この壁（長さ ${mm(selBound.a1 - selBound.a0)}mm）にドアを付けられます。`}</Text>
       <div style={row}><Button label="ドアを付ける" icon="plus" disabled={selBound.a1 - selBound.a0 < 900} onClick={addPDoor} /><Button label="選択解除" onClick={() => setSel(null)} /></div>
      </div>
     ) : <Text>{`出入口 ${ents.length}か所・室内ドア ${pdoors.length}枚。` + (ents.length ? "" : "外壁（青い帯）をタップして出入口を置きます。") + (L.bounds.some((b: Bound) => b.wall) ? "内側の壁（青い帯）をタップするとドアを付けられます。" : "")}</Text>) : null}

     {step === 1 ? (
      <div style={{ display: "grid", gap: 12 }}>
       {note ? <Callout tone="info">{note}</Callout> : null}
       {selRoom ? (
        <div style={{ display: "grid", gap: 10 }}>
         <Properties items={[{ label: "部屋", value: nameOf(selRoom) }, { label: "大きさ", value: `${((selRoom.x1 - selRoom.x0) / 1000).toFixed(1)}m × ${((selRoom.y1 - selRoom.y0) / 1000).toFixed(1)}m` }, { label: "広さ", value: `${area(selRoom)}㎡` }]} />
         <div style={row}>{PRESETS.map((p: string) => <Button key={p} label={p} variant={curName === p ? "primary" : undefined} onClick={() => nameRoom(p)} />)}</div>
         <Input label="ほかの名前" value={custom} onChange={setCustom} placeholder="例：受付" action={{ label: "付ける", onClick: () => { nameRoom(custom); setCustom(""); } }} />
         <div style={row}><Button label="選択解除" onClick={() => setSel(null)} /></div>
        </div>
       ) : selBound ? (
        <div style={{ display: "grid", gap: 10 }}>
         <Properties items={[{ label: "境目", value: `${selBound.dir === "v" ? "縦" : "横"}・長さ ${mm(selBound.a1 - selBound.a0)}mm` }, { label: "区切り方", value: selBound.wall ? "壁あり" : "壁なし（区切り線だけ）" }]} />
         <Segmented options={["壁あり", "壁なし"]} value={selBound.wall ? "壁あり" : "壁なし"} onChange={(v: string) => setWall(selBound, v === "壁あり")} />
         <Text>{selBound.wall ? "ドラッグで位置を動かせます（どの部屋も1.5m以上を保ちます）。ドアは次のステップで付けます。" : "壁なしは、呼び名だけ分けた区画です。立体図では床の色だけが変わり、家具のすき間チェックでも壁として扱いません。ドアは付けられません。"}</Text>
         <div style={row}><Button label="選択解除" onClick={() => setSel(null)} /></div>
        </div>
       ) : (
        <div style={{ display: "grid", gap: 10 }}>
         <Text>部屋の数</Text>
         <div style={row}>{[1, 2, 3, 4, 5, 6, 7, 8].map((n: number) => <Button key={n} label={`${n}`} variant={count === n ? "primary" : undefined} onClick={() => applyPlan(n, null)} />)}</div>
         {props.length > 1 ? <Text>配置の案（タップで切り替え）</Text> : null}
         {props.length > 1 ? <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))" }}>{props.map((p: Plan) => thumb(p))}</div> : null}
         {tooSmall ? <Callout tone="warning">このフロアの広さでは、1.5m未満の部屋ができます。部屋の数を減らすか、外枠を広げてください。</Callout> : null}
         {count >= 2 ? <Text>向きを変える（部屋割りをそのまま回転・反転）</Text> : null}
         {count >= 2 ? <div style={row}><Button label="90°回転" icon="refresh" onClick={() => doOp("R")} /><Button label="左右反転" onClick={() => doOp("X")} /><Button label="上下反転" onClick={() => doOp("Y")} /></div> : null}
         <Text>{`部屋 ${L.rooms.length}室・壁で区切られた区画 ${nSpaces}つ。境目の青い丸をドラッグ、またはタップで壁の有無を切り替えます。部屋をタップすると名前を付けられます。ドアは次のステップで付けます。`}</Text>
        </div>
       )}
      </div>
     ) : null}

     {step === 3 ? (
      <div style={{ display: "grid", gap: 10 }}>
       <div style={row}>
        <Select label={target ? `家具を追加（${nameOf(target)}へ）` : "家具を追加"} placeholder="＋ 家具を選ぶ" value="" options={Object.keys(T).map((k: string) => ({ value: k, label: T[k].name }))} onChange={(k: string) => addItem(k)} />
       </div>
       {selItem ? (
        <div style={{ display: "grid", gap: 10 }}>
         <Properties items={[{ label: "選択中", value: T[selItem.type].name }, { label: "大きさ", value: `${mm(T[selItem.type].w)}×${mm(T[selItem.type].d)}mm` }, { label: "部屋", value: nameOf(itemRoom) }]} />
         <div style={row}><Button label="回転" icon="refresh" onClick={() => actItem("rot")} /><Button label="複製" icon="plus" onClick={() => actItem("dup")} /><Button label="削除" onClick={() => actItem("del")} /><Button label="選択解除" onClick={() => setSel(null)} /></div>
        </div>
       ) : null}
      </div>
     ) : null}

     <div style={row}>
      <Button label="戻る" onClick={() => goStep(step - 1)} disabled={step === 0} />
      <Button label={step === 3 ? "完成を見る" : "次へ"} variant="primary" onClick={() => goStep(step + 1)} />
     </div>
    </Section>
   ) : null}

   {step === 3 && items.length ? (
    <Section heading="配置チェック" caption="数値は目安です">
     <Properties items={Object.entries(seats).map(([n, c]: [string, number]) => ({ label: n, value: `${c}席` })).concat([{ label: "家具", value: `${items.length}点` }])} />
     {warns.length ? (
      <Table columns={["気になる配置", ""]} align={["start", "end"]} rows={warns.map((w: Warn, i: number) => [w.t, <Button key={i} label="見る" onClick={() => setSel({ t: "item", id: w.ids[0] })} />])} />
     ) : <Callout tone="success">気になる配置は見つかりませんでした（目安の範囲内です）。</Callout>}
    </Section>
   ) : null}

   {step === 4 && iso ? (
    <Section heading="立体イラスト">
     <div ref={isoBox} style={frame}>
      <svg viewBox={`${iso.b[0] - 600} ${iso.b[1] - 600 - isoFs * 2} ${iso.b[2] - iso.b[0] + 1200} ${iso.b[3] - iso.b[1] + 1200 + isoFs * 2}`} role="img" aria-label="できあがったフロアの立体イラスト" style={{ display: "block", width: "100%", height: "auto", fontFamily: theme.font.family }}>
       <g stroke="#4a3b31" strokeWidth={1} strokeLinejoin="round">{iso.polys.map((p: { pts: string; fill: string; line?: boolean }, i: number) => p.line ? <polyline key={i} points={p.pts} fill="none" stroke="#8a7a68" strokeWidth={1.4} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" /> : <polygon key={i} points={p.pts} fill={p.fill} vectorEffect="non-scaling-stroke" />)}</g>
       {iso.labels.map((l: { id: string; p: number[]; t: string }) => { const n = Array.from(l.t).length, w = n * isoFs * 1.05 + isoFs * 1.1, h = isoFs * 1.8;
        return <g key={l.id}><rect x={l.p[0] - w / 2} y={l.p[1] - h / 2} width={w} height={h} rx={h / 2} fill="#fffdf7" fillOpacity={0.92} stroke="#5a4636" strokeWidth={1.4} vectorEffect="non-scaling-stroke" /><text x={l.p[0]} y={l.p[1] + isoFs * .36} fontSize={isoFs} fontWeight={700} textAnchor="middle" fill="#2e2620">{l.t}</text></g>; })}
      </svg>
     </div>
    </Section>
   ) : null}

   {step === 4 ? (
    <Section heading="完成">
     <Properties items={[
      { label: "フロア", value: `${(W / 1000).toFixed(1)}m × ${(D / 1000).toFixed(1)}m（${area({ x0: 0, y0: 0, x1: W, y1: D })}㎡）` },
      { label: "部屋", value: `${L.rooms.length}室` },
      { label: "壁で区切られた区画", value: nLines ? `${nSpaces}区画（区切り線だけの境目 ${nLines}本）` : `${nSpaces}区画` },
      { label: "出入口", value: styleTally(ents) },
      { label: "室内ドア", value: styleTally(pdoors) },
      { label: "家具", value: `${items.length}点（椅子 ${items.filter((i: Item) => i.type === "chair").length}脚）` },
      { label: "要確認", value: warns.length ? `${warns.length}件（4. 家具で確認できます）` : "なし" },
     ]} />
     <Table columns={["部屋", "広さ", "大きさ", "席"]} rows={L.rooms.map((r: Room) => [nameOf(r), `${area(r)}㎡`, `${((r.x1 - r.x0) / 1000).toFixed(1)}×${((r.y1 - r.y0) / 1000).toFixed(1)}m`, `${roomSeat(r)}`])} />
     <div style={row}><Button label="戻る" onClick={() => goStep(3)} /><Button label="最初のステップへ" onClick={() => goStep(0)} /></div>
    </Section>
   ) : null}

   {step === 4 ? (
    <Section heading="書き出し（PDF・Excel）">
     <Text>下のコードの右上の「コピー」をタップして（出ないときは枠をタップ）、このチャットに貼り付けて送ってください。PDF（A4横）とExcelにしてお返しします。</Text>
     <CodeBlock maxHeight={140}>{encodeFloor(W, D, tree, L.rooms, L.rooms.map((r: Room) => nameOf(r)), L.rooms.map((r: Room) => roomSeat(r)), ents, pdoors, items)}</CodeBlock>
    </Section>
   ) : null}
  </Page>
 );
}
