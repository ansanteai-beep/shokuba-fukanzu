import { Page, Section, Text, Button, Toggle, Select, Segmented, Steps, Table, Callout, Floating, Properties, Grid, useGrokTheme, useState, useMemo, useRef, useEffect } from "grok/canvas";
import type { MouseEvent, PointerEvent } from "grok/canvas";

// ===== マイパーツ（Grokが写真から作ったパーツ）。ここに1件ずつ追加する =====
// 座標：u=幅（正面から見て左0→右w）、v=奥行（背面0→正面d）、z=高さ（床0→上h）。単位mm。
// kind: desk / whiteboard / printer / shelf / cabinet / table / chair / other
const PARTS: any[] = [
  {
    id: "ryosode", name: "両袖机", kind: "desk", w: 1400, d: 700, h: 720, sizeGuess: true,
    boxes: [
      { u0: 0, u1: 400, v0: 20, v1: 680, z0: 0, z1: 690, color: "#d8d3cb", lines: [230, 460] },
      { u0: 1000, u1: 1400, v0: 20, v1: 680, z0: 0, z1: 690, color: "#d8d3cb", lines: [230, 460] },
      { u0: 400, u1: 1000, v0: 20, v1: 60, z0: 200, z1: 690, color: "#cfc9c0" },
      { u0: 0, u1: 1400, v0: 0, v1: 700, z0: 690, z1: 720, color: "#e2bf8c", top: "#ecd0a4" },
    ],
    note: "一般的な両袖机のサイズで推定",
  },
];

// ===== 最初の配置。[種類, x, y, 向き(0/90/180/270), 補足] =====
// 補足：椅子は "m" で会議室色。パーツを置くときは ["custom", x, y, 向き, "パーツのid"]
type LT = [string, number, number, number, string?];
const LAYOUT: LT[] = [
 ["desk",1300,1650,180],["chair",1550,1100,180],["desk",1300,2350,0],["chair",1550,3100,0],
 ["desk",2300,1650,180],["chair",2550,1100,180],["desk",2300,2350,0],["chair",2550,3100,0],
 ["desk",3300,1650,180],["chair",3550,1100,180],["desk",3300,2350,0],["chair",3550,3100,0],
 ["desk",5900,1650,180],["chair",6150,1100,180],["desk",5900,2350,0],["chair",6150,3100,0],
 ["desk",6900,1650,180],["chair",7150,1100,180],["desk",6900,2350,0],["chair",7150,3100,0],
 ["desk",7900,1650,180],["chair",8150,1100,180],["desk",7900,2350,0],["chair",8150,3100,0],
 ["mdesk",4100,4600,0],["chair",4550,5350,0],["cabinet",100,1000,90],["cabinet",100,1900,90],
 ["cabinet",100,2800,90],["copier",9740,3600,270],["whiteboard",10560,2050,90],["lectern",11300,2650,90],
 ["ftable",12200,750,270],["chair",12700,800,270,"m"],["chair",12700,1400,270,"m"],
 ["chair",12700,2000,270,"m"],["ftable",12200,3350,270],["chair",12700,3400,270,"m"],
 ["chair",12700,4000,270,"m"],["chair",12700,4600,270,"m"],["ftable",13400,750,270],
 ["chair",13900,800,270,"m"],["chair",13900,1400,270,"m"],["chair",13900,2000,270,"m"],
 ["ftable",13400,3350,270],["chair",13900,3400,270,"m"],["chair",13900,4000,270,"m"],
 ["chair",13900,4600,270,"m"],["ftable",14600,750,270],["chair",15100,800,270,"m"],
 ["chair",15100,1400,270,"m"],["chair",15100,2000,270,"m"],["ftable",14600,3350,270],
 ["chair",15100,3400,270,"m"],["chair",15100,4000,270,"m"],["chair",15100,4600,270,"m"],
 ["ftable",15800,750,270],["chair",16300,800,270,"m"],["chair",16300,1400,270,"m"],
 ["chair",16300,2000,270,"m"],["ftable",15800,3350,270],["chair",16300,3400,270,"m"],
 ["chair",16300,4000,270,"m"],["chair",16300,4600,270,"m"],["counter",100,6060,180],["sofa2",100,8200,90],
 ["plant",3040,10500,0],["mat",1100,10300,0],["sofa",5100,8550,180],["lowtable",5350,9450,0],
 ["sofa",5100,10150,0],["plant",7540,10500,0],["kitchen",8060,10250,0],["fridge",9860,10250,0],
 ["shelf",10560,10500,0],["shelf",11460,10500,0],["shelf",12360,10500,0],["shelf",13540,8700,270],
 ["shelf",13540,9600,270],["shelf",11200,8800,180],["shelf",11200,9200,0],["shelf",12100,8800,180],
 ["shelf",12100,9200,0],["stackT",14060,10300,0],["stackC",16900,9900,0],["stackC",16900,10400,0],
 ["stackC",17400,9900,0],["stackC",17400,10400,0],
];

// ===== 部屋・壁・家具の種類 =====
type Item = { id: string; type: string; x: number; y: number; rot: number; v?: string; part?: string };
type Part = { id: string; name: string; kind: string; w: number; d: number; h: number; boxes: any[]; guess: boolean; note: string; main: string };
type TD = { name: string; w: number; d: number; h: number; block?: number; pc: string; s?: string };

const esc = (s: string) => String(s).replace(/[&<>"']/g, (c: string) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as Record<string, string>)[c]);
const W = 18000, D = 11000, WALL_H = 1200, SLAB = 250, SNAP = 50;
const CX = Math.cos(Math.PI / 6), SY = 0.5;
const DIRS = ["南東から見下ろした図", "南西から見下ろした図", "北西から見下ろした図", "北東から見下ろした図"];
const ZOOMS = [1, 1.5, 2, 3];
const FV: Record<number, number[]> = { 0: [0, -1], 90: [1, 0], 180: [0, 1], 270: [-1, 0] };

type Room = { name: string; x0: number; y0: number; x1: number; y1: number; c: string; dot: string; pat?: string; lx: number; ly: number; ix?: number; minor?: number };
const ROOMS: Room[] = [
 { name: "事務室", x0: 0, y0: 0, x1: 10500, y1: 6000, c: "#f3d6a4", dot: "#d6963f", pat: "plank", lx: 2500, ly: 4400 },
 { name: "会議室", x0: 10500, y0: 0, x1: 18000, y1: 6000, c: "#cfe1f3", dot: "#4a88cf", pat: "grid", lx: 14300, ly: 5560 },
 { name: "受付・ロビー", x0: 0, y0: 6000, x1: 3500, y1: 11000, c: "#f3e8d2", dot: "#c99d55", pat: "tile", lx: 1750, ly: 7500 },
 { name: "廊下", x0: 3500, y0: 6000, x1: 18000, y1: 7800, c: "#ede1cc", dot: "#b09572", minor: 1, lx: 14800, ly: 7380, ix: 15800 },
 { name: "応接室", x0: 3500, y0: 7800, x1: 8000, y1: 11000, c: "#d5eacd", dot: "#58a85c", pat: "grid", lx: 6000, ly: 8200 },
 { name: "給湯室", x0: 8000, y0: 7800, x1: 10500, y1: 11000, c: "#cdeaea", dot: "#36a1a1", pat: "tile", lx: 9250, ly: 9400 },
 { name: "書庫", x0: 10500, y0: 7800, x1: 14000, y1: 11000, c: "#e1d9ef", dot: "#8469c2", lx: 12100, ly: 10080 },
 { name: "備品倉庫", x0: 14000, y0: 7800, x1: 18000, y1: 11000, c: "#e2e2df", dot: "#8a8a84", lx: 15900, ly: 9650 },
];
const WALLS: any[] = [
 { dir: "h", at: 0, from: -100, to: 18100, t: 200, open: [{ a: 600, b: 9900, k: "win" }, { a: 11100, b: 17400, k: "win" }] },
 { dir: "h", at: 11000, from: -100, to: 18100, t: 200, open: [{ a: 1000, b: 2600, k: "door", swing: 1, dbl: 1, glass: 1, out: 1 }, { a: 4100, b: 7400, k: "win" }] },
 { dir: "v", at: 0, from: 100, to: 10900, t: 200, open: [{ a: 900, b: 5100, k: "win" }] },
 { dir: "v", at: 18000, from: 100, to: 10900, t: 200, open: [{ a: 900, b: 5100, k: "win" }] },
 { dir: "h", at: 6000, from: 100, to: 17900, t: 120, open: [{ a: 2200, b: 3100, k: "door", swing: 1, hinge: "a" }, { a: 9400, b: 10300, k: "door", swing: -1, hinge: "b" }, { a: 10800, b: 11700, k: "door", swing: -1, hinge: "a" }, { a: 16950, b: 17850, k: "door", swing: -1, hinge: "b" }] },
 { dir: "v", at: 10500, from: 100, to: 5940, t: 120 },
 { dir: "h", at: 7800, from: 3440, to: 17900, t: 120, open: [{ a: 3800, b: 4700, k: "door", swing: 1, hinge: "a" }, { a: 8800, b: 9600, k: "door", swing: 1, hinge: "a" }, { a: 11500, b: 12300, k: "door", swing: 1, hinge: "a" }, { a: 15000, b: 16200, k: "door", swing: 1, hinge: "a" }] },
 { dir: "v", at: 3500, from: 7860, to: 10900, t: 120 },
 { dir: "v", at: 8000, from: 7860, to: 10900, t: 120 },
 { dir: "v", at: 10500, from: 7860, to: 10900, t: 120 },
 { dir: "v", at: 14000, from: 7860, to: 10900, t: 120 },
];
const GROUND: { p: number[][]; c: string }[] = [{ p: [[2900, 11100], [8400, 11100], [8400, 12900], [2900, 12900]], c: "#c3e1aa" }, { p: [[700, 11100], [2900, 11100], [2900, 12900], [700, 12900]], c: "#e2ded6" }];
const STEP = { x0: 900, x1: 2700, y0: 11100, y1: 11450, z0: -SLAB, z1: -120, col: "#ebe7df" };
const ROUTE: number[][] = [[1800, 12500, -240], [1800, 11120, -240], [1800, 11000, 8], [1800, 6900, 8], [11250, 6900, 8], [11250, 5200, 8]];

const T: Record<string, TD> = {
 desk: { name: "事務机", w: 1000, d: 700, h: 720, block: 1, pc: "#e8c08a", s: "机" },
 mdesk: { name: "役席の机", w: 1400, d: 700, h: 720, block: 1, pc: "#d9a56b", s: "役席" },
 chair: { name: "椅子", w: 500, d: 500, h: 880, pc: "#7f9fd6" },
 ftable: { name: "長机", w: 1800, d: 450, h: 700, block: 1, pc: "#f1ede4", s: "長机" },
 table: { name: "会議テーブル", w: 1800, d: 900, h: 700, block: 1, pc: "#f1ede4", s: "テーブル" },
 cabinet: { name: "キャビネット", w: 900, d: 400, h: 1050, block: 1, pc: "#dfe2e6", s: "収納" },
 shelf: { name: "書棚", w: 900, d: 400, h: 1350, block: 1, pc: "#c99560", s: "棚" },
 copier: { name: "複合機", w: 650, d: 700, h: 1000, block: 1, pc: "#e4e7eb", s: "複合機" },
 sofa: { name: "ソファ", w: 1600, d: 750, h: 760, block: 1, pc: "#e1846b", s: "ソファ" },
 sofa2: { name: "ソファ（2人掛け）", w: 1400, d: 700, h: 760, block: 1, pc: "#4fa79a", s: "ソファ" },
 lowtable: { name: "ローテーブル", w: 1100, d: 500, h: 400, pc: "#b98457", s: "卓" },
 whiteboard: { name: "ホワイトボード", w: 1800, d: 80, h: 1500, block: 1, pc: "#ffffff" },
 lectern: { name: "演台", w: 600, d: 450, h: 1000, block: 1, pc: "#c48a55", s: "演台" },
 counter: { name: "受付カウンター", w: 1800, d: 500, h: 1000, block: 1, pc: "#d79f68", s: "受付" },
 kitchen: { name: "流し台", w: 1800, d: 650, h: 850, block: 1, pc: "#e8eaec", s: "流し" },
 fridge: { name: "冷蔵庫", w: 580, d: 650, h: 1400, block: 1, pc: "#eef4f9", s: "冷" },
 stackT: { name: "長机（収納中）", w: 1800, d: 600, h: 900, block: 1, pc: "#ecebe5", s: "長机" },
 stackC: { name: "椅子（重ねて収納）", w: 500, d: 500, h: 1200, block: 1, pc: "#7f9fd6", s: "椅子" },
 plant: { name: "観葉植物", w: 400, d: 400, h: 1100, pc: "#79bf6f" },
 mat: { name: "玄関マット", w: 1400, d: 600, h: 15, pc: "#9a9ea5" },
};
const ADD = ["desk", "chair", "ftable", "table", "cabinet", "shelf", "copier", "sofa", "lowtable", "whiteboard", "lectern", "plant"];

const PIECES: any[] = [];
for (const w of WALLS) {
 const add = (a: number, b: number, k: string, o?: any) => { if (b - a < 1) return; const r = w.dir === "h" ? { x0: a, x1: b, y0: w.at - w.t / 2, y1: w.at + w.t / 2 } : { x0: w.at - w.t / 2, x1: w.at + w.t / 2, y0: a, y1: b }; PIECES.push(Object.assign(r, { k, o, dir: w.dir, at: w.at, t: w.t })); };
 let cur = w.from;
 for (const o of (w.open || []).slice().sort((p: any, q: any) => p.a - q.a)) { add(cur, o.a, "solid"); add(o.a, o.b, o.k, o); cur = o.b; }
 add(cur, w.to, "solid");
}
const SOLIDS = PIECES.filter((p: any) => p.k !== "door");
const DOORS = PIECES.filter((p: any) => p.k === "door");

// ===== パーツの検証（normPart） =====
const KINDS = ["desk", "whiteboard", "printer", "shelf", "cabinet", "table", "chair", "other"];
const hex = (v: any) => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim().toLowerCase() : null;
const num = (v: any) => { const n = typeof v === "number" ? v : parseFloat(v); return Number.isFinite(n) ? n : NaN; };
function mainColor(bs: any[]) { let best: any = null, ba = -1; for (const b of bs) { const a = (b.u1 - b.u0) * (b.v1 - b.v0) + b.z1 * 1e-3; if (a > ba) { ba = a; best = b; } } return best ? (best.t || best.c) : "#d9d4cc"; }
function normPart(o: any, idx: number): Part | null {
 if (!o || typeof o !== "object" || Array.isArray(o) || o.error) return null;
 const w = num(o.w), d = num(o.d), h = num(o.h);
 if (!(w >= 100 && w <= 6000 && d >= 20 && d <= 4000 && h >= 10 && h <= 3000)) return null;
 const bs: any[] = [];
 for (const b of (Array.isArray(o.boxes) ? o.boxes.slice(0, 24) : [])) {
  if (!b || typeof b !== "object") continue;
  const v = ["u0", "u1", "v0", "v1", "z0", "z1"].map((k: string) => num(b[k])); if (v.some(Number.isNaN)) continue;
  const u0 = Math.max(0, Math.min(v[0], v[1])), u1 = Math.min(w, Math.max(v[0], v[1])), v0 = Math.max(0, Math.min(v[2], v[3])), v1 = Math.min(d, Math.max(v[2], v[3])), z0 = Math.max(0, Math.min(v[4], v[5])), z1 = Math.min(h, Math.max(v[4], v[5]));
  if (u1 - u0 < 5 || v1 - v0 < 5 || z1 - z0 < 2) continue;
  const c = hex(b.color || b.c) || "#d9d4cc", t = hex(b.top || b.t);
  const l = (Array.isArray(b.lines) ? b.lines : Array.isArray(b.l) ? b.l : []).map(num).filter((z: number) => z > z0 + 5 && z < z1 - 5).slice(0, 8);
  bs.push(Object.assign({ u0: Math.round(u0), u1: Math.round(u1), v0: Math.round(v0), v1: Math.round(v1), z0: Math.round(z0), z1: Math.round(z1), c }, t ? { t } : {}, l.length ? { l: l.map(Math.round) } : {}));
 }
 if (!bs.length) return null;
 const name = typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 16) : "パーツ";
 return { id: typeof o.id === "string" && o.id ? o.id : "p" + idx, name, kind: KINDS.includes(o.kind) ? o.kind : "other", w: Math.round(w), d: Math.round(d), h: Math.round(h), boxes: bs, guess: o.sizeGuess !== false, note: typeof o.note === "string" ? o.note.slice(0, 120) : "", main: mainColor(bs) };
}
const MYPARTS: Part[] = PARTS.map((o: any, i: number) => normPart(o, i)).filter((p: Part | null): p is Part => !!p);
const partOf = (id?: string) => MYPARTS.find((p: Part) => p.id === id);

// ===== 形と位置 =====
const td = (it: Item): TD => { if (it.type !== "custom") return T[it.type]; const p = partOf(it.part); return p ? { name: p.name, w: p.w, d: p.d, h: p.h, block: p.kind !== "chair" ? 1 : 0, pc: p.main, s: esc(p.name.slice(0, 4)) } : T.desk; };
const snap = (v: number) => Math.round(v / SNAP) * SNAP;
function shade(h: string, k: number) { const n = parseInt(h.slice(1), 16), f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); return "#" + ((1 << 24) | (f(n >> 16) << 16) | (f(n >> 8 & 255) << 8) | f(n & 255)).toString(16).slice(1); }
function fp(it: Item) { const t = td(it), sw = it.rot === 90 || it.rot === 270, fw = sw ? t.d : t.w, fh = sw ? t.w : t.d; return { x0: it.x, y0: it.y, x1: it.x + fw, y1: it.y + fh }; }
const roomOf = (f: any) => { const x = (f.x0 + f.x1) / 2, y = (f.y0 + f.y1) / 2; return ROOMS.find((r: Room) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1) || null; };
function localBox(it: Item, u0: number, u1: number, v0: number, v1: number, z0: number, z1: number) {
 const f = fp(it); let a, b, c, d;
 if (it.rot === 0) { a = f.x0 + u0; b = f.x0 + u1; c = f.y1 - v1; d = f.y1 - v0; }
 else if (it.rot === 180) { a = f.x1 - u1; b = f.x1 - u0; c = f.y0 + v0; d = f.y0 + v1; }
 else if (it.rot === 90) { a = f.x0 + v0; b = f.x0 + v1; c = f.y0 + u0; d = f.y0 + u1; }
 else { a = f.x1 - v1; b = f.x1 - v0; c = f.y1 - u1; d = f.y1 - u0; }
 return { x0: a, x1: b, y0: c, y1: d, z0, z1 } as any;
}
function itemBoxes(it: Item) {
 const t = td(it), w = t.w, d = t.d, h = t.h, o: any[] = [], fv = FV[it.rot];
 const B = (u0: number, u1: number, v0: number, v1: number, z0: number, z1: number, col: string, x?: any) => { const b = localBox(it, u0, u1, v0, v1, z0, z1); b.col = col; b.id = it.id; if (x) Object.assign(b, x); o.push(b); };
 switch (it.type) {
  case "desk": case "mdesk":
   B(30, w - 30, 40, d - 40, 0, 690, "#dcd6cc"); B(0, w, 0, d, 690, 720, it.type === "mdesk" ? "#d9a56b" : "#e9c28c");
   B(w / 2 - 40, w / 2 + 40, d - 170, d - 120, 720, 770, "#6a7380");
   B(w / 2 - 270, w / 2 + 270, d - 130, d - 100, 770, 1090, "#3a4556", { deco: "screen", front: [-fv[0], -fv[1]] }); break;
  case "chair": { const c = it.v === "m" ? "#4aa39a" : "#6f8fcf";
   B(w / 2 - 55, w / 2 + 55, d / 2 - 55, d / 2 + 55, 0, 380, "#5a6470"); B(40, w - 40, 70, d - 30, 380, 450, c); B(55, w - 55, 0, 80, 450, 880, c); break; }
  case "ftable": case "table":
   B(70, 120, 40, d - 40, 0, h - 30, "#a8a299"); B(w - 120, w - 70, 40, d - 40, 0, h - 30, "#a8a299"); B(0, w, 0, d, h - 30, h, "#f4f1ea"); break;
  case "cabinet": B(0, w, 0, d, 0, h, "#e1e4e8", { deco: "cab", front: fv }); break;
  case "shelf": B(0, w, 0, d, 0, h, "#c99560", { deco: "books", front: fv, top: "#d8a874" }); break;
  case "copier": B(0, w, 0, d, 0, 820, "#e5e8ec"); B(40, w - 40, 50, d - 30, 820, 1000, "#f7f8f9"); B(w - 230, w - 50, d - 150, d - 40, 1000, 1030, "#56657a"); break;
  case "sofa": case "sofa2": { const c = it.type === "sofa2" ? "#4fa79a" : "#e1846b";
   B(0, w, 0, d, 0, 420, c); B(0, w, 0, 190, 420, 760, c); B(0, 150, 190, d, 420, 610, c); B(w - 150, w, 190, d, 420, 610, c); break; }
  case "lowtable": B(0, w, 0, d, 0, h, "#b98457", { top: "#c99467" }); break;
  case "whiteboard": B(90, 150, 0, d, 0, 640, "#98a1ab"); B(w - 150, w - 90, 0, d, 0, 640, "#98a1ab"); B(0, w, 10, d - 10, 640, h, "#ffffff", { lf: "#f1f3f5", rf: "#e4e8ec" }); break;
  case "lectern": B(0, w, 0, d, 0, h, "#c48a55", { top: "#d6a06b" }); break;
  case "counter": B(0, w, 0, d, 0, h - 30, "#d79f68"); B(0, w, 0, d, h - 30, h, "#f2e4cc"); break;
  case "kitchen": B(0, w, 0, d, 0, h - 30, "#f3f3f1"); B(0, w, 0, d, h - 30, h, "#c8cdd4"); B(w * .3, w * .62, 120, d - 160, h, h + 4, "#9ea8b2"); B(w * .46 - 20, w * .46 + 20, 30, 70, h, h + 200, "#b8bfc7"); break;
  case "fridge": B(0, w, 0, d, 0, h, "#edf3f8", { deco: "hl", zs: [880] }); break;
  case "stackT": B(0, w, 0, d, 0, h, "#efede6", { deco: "hl", zs: [150, 300, 450, 600, 750] }); break;
  case "stackC": B(0, w, 0, d, 0, h, "#7f9fd6", { deco: "hl", zs: [200, 400, 600, 800, 1000] }); break;
  case "plant": B(w / 2 - 130, w / 2 + 130, d / 2 - 130, d / 2 + 130, 0, 320, "#c97b52"); B(0, w, 0, d, 320, 1120, "#67b46a", { plant: 1 }); break;
  case "custom": { const p = partOf(it.part); if (!p) break;
   for (const b of p.boxes) B(b.u0, b.u1, b.v0, b.v1, b.z0, b.z1, b.c, Object.assign({}, b.t ? { top: b.t } : {}, b.l && b.l.length ? { deco: "hl", zs: b.l } : {})); break; }
 }
 return o;
}
function wallBoxes(p: any): any[] {
 if (p.k === "door") { const o = p.o, c = p.at, b = p.dir === "h" ? { x0: p.x0 + 10, x1: p.x1 - 10, y0: c - 25, y1: c + 25 } : { x0: c - 25, x1: c + 25, y0: p.y0 + 10, y1: p.y1 - 10 };
  return [Object.assign(b, { z0: 0, z1: WALL_H - 150, col: o.glass ? "#bfe0f1" : "#c98d5a", deco: o.dbl ? "door2" : "door" })]; }
 return [{ x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1, z0: 0, z1: WALL_H, top: "#fdf9f1", lf: "#efe4d1", rf: "#dfcfb5", deco: p.k === "win" ? "win" : "" }];
}
const P = (x: number, y: number, z: number) => [(x - y) * CX, (x + y) * SY - z];

// 重なって見える箱の前後を決めて、奥から順に並べる
function paint(bs: any[]) {
 for (const b of bs) { let h0 = 1e18, h1 = -1e18, a0 = 1e18, a1 = -1e18, c0 = 1e18, c1 = -1e18;
  for (const x of [b.x0, b.x1]) for (const y of [b.y0, b.y1]) for (const z of [b.z0, b.z1]) { const sx = (x - y) * CX, sy = (x + y) * SY - z, a = -SY * sx + CX * sy, c = SY * sx + CX * sy;
   if (sx < h0) h0 = sx; if (sx > h1) h1 = sx; if (a < a0) a0 = a; if (a > a1) a1 = a; if (c < c0) c0 = c; if (c > c1) c1 = c; }
  b.iv = [h0, h1, a0, a1, c0, c1]; }
 const n = bs.length, adj: number[][] = Array.from({ length: n }, () => []), deg = new Int32Array(n), e = .5;
 const behind = (A: any, B: any) => A.x1 <= B.x0 + e ? -1 : B.x1 <= A.x0 + e ? 1 : A.y1 <= B.y0 + e ? -1 : B.y1 <= A.y0 + e ? 1 : A.z1 <= B.z0 + e ? -1 : B.z1 <= A.z0 + e ? 1 : 0;
 for (let i = 0; i < n; i++) { const A = bs[i], p = A.iv; for (let j = i + 1; j < n; j++) { const B = bs[j], q = B.iv;
  if (p[0] >= q[1] - e || q[0] >= p[1] - e || p[2] >= q[3] - e || q[2] >= p[3] - e || p[4] >= q[5] - e || q[4] >= p[5] - e) continue;
  const r = behind(A, B); if (r < 0) { adj[i].push(j); deg[j]++; } else if (r > 0) { adj[j].push(i); deg[i]++; } } }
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

// 立体図の描き方一式（向き r、線画、選択中の家具）
function kit(r: number, line: boolean, sel: string | null): any {
 const K: any = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
 const vp = K.vp = (x: number, y: number) => r === 0 ? [x, y] : r === 1 ? [y, W - x] : r === 2 ? [W - x, D - y] : [D - y, x];
 const vv = (x: number, y: number) => r === 0 ? [x, y] : r === 1 ? [y, -x] : r === 2 ? [-x, -y] : [-y, x];
 K.vb = (b: any) => { const p = vp(b.x0, b.y0), q = vp(b.x1, b.y1); return Object.assign({}, b, { x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), y0: Math.min(p[1], q[1]), y1: Math.max(p[1], q[1]) }); };
 const F = K.F = (c: string) => line ? "#ffffff" : c;
 const pr = K.pr = (x: number, y: number, z: number) => { const p = P(x, y, z); if (p[0] < K.x0) K.x0 = p[0]; if (p[0] > K.x1) K.x1 = p[0]; if (p[1] < K.y0) K.y0 = p[1]; if (p[1] > K.y1) K.y1 = p[1]; return p; };
 K.wp = (x: number, y: number, z: number) => { const v = vp(x, y); return pr(v[0], v[1], z); };
 const ps = K.ps = (a: number[][]) => a.map((p: number[]) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
 const pg = K.pg = (a: number[][], c: string, ex = "") => `<polygon points="${ps(a)}" fill="${c}"${ex}/>`;
 const ln = K.ln = (p: number[], q: number[], ex = "") => `<line x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${q[0].toFixed(1)}" y2="${q[1].toFixed(1)}"${ex}/>`;
 const fpt = (b: any, f: string, a: number, z: number) => f === "L" ? pr(a, b.y1, z) : pr(b.x1, a, z);
 const span = (b: any, f: string) => f === "L" ? [b.x0, b.x1] : [b.y0, b.y1];
 const ff = (b: any) => { if (!b.front) return ""; const v = vv(b.front[0], b.front[1]); return v[0] > 0 ? "R" : v[1] > 0 ? "L" : ""; };
 const deco = (b: any) => {
  let s = ""; const k = b.deco;
  if (k === "win" || k === "door" || k === "door2") {
   const f = (b.x1 - b.x0) >= (b.y1 - b.y0) ? "L" : "R", [a0, a1] = span(b, f);
   if (k === "win") { const A = a0 + 70, Z = a1 - 70, lo = 330, hi = WALL_H - 150; if (Z - A < 200) return "";
    s += pg([fpt(b, f, A, lo), fpt(b, f, Z, lo), fpt(b, f, Z, hi), fpt(b, f, A, hi)], F("#cfe8f6"), ' stroke="#7fa3b8"');
    const n = Math.max(1, Math.round((Z - A) / 1500));
    for (let i = 1; i < n; i++) { const a = A + (Z - A) * i / n; s += ln(fpt(b, f, a, lo), fpt(b, f, a, hi), ' stroke="#7fa3b8"'); }
    if (!line) s += ln(fpt(b, f, A + 150, lo + 90), fpt(b, f, A + 420, hi - 60), ' stroke="#ffffff" stroke-width="2"'); }
   else if (k === "door2") { const m = (a0 + a1) / 2; s += ln(fpt(b, f, m, 20), fpt(b, f, m, b.z1 - 20)); }
   else { const p = fpt(b, f, a0 + (a1 - a0) * .82, 880); s += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="45" fill="${F("#f2d08a")}"/>`; }
   return s; }
  if (k === "hl") { for (const f of ["L", "R"]) { const [a0, a1] = span(b, f); for (const z of b.zs) s += ln(fpt(b, f, a0, z), fpt(b, f, a1, z), ' stroke-opacity=".55"'); } return s; }
  const f = ff(b); if (!f) return ""; const [a0, a1] = span(b, f);
  if (k === "screen") s += pg([fpt(b, f, a0 + 25, b.z0 + 25), fpt(b, f, a1 - 25, b.z0 + 25), fpt(b, f, a1 - 25, b.z1 - 25), fpt(b, f, a0 + 25, b.z1 - 25)], F("#6d93c7"));
  else if (k === "cab") { const m = (a0 + a1) / 2; s += ln(fpt(b, f, m, 60), fpt(b, f, m, b.z1 - 60)); }
  else if (k === "books") { const cols = ["#e06c5a", "#5d9bd9", "#7fbf6a", "#f2c14e", "#9a7fd1", "#e89a5c"], rows = [[90, b.z1 / 2 - 40], [b.z1 / 2 + 30, b.z1 - 80]]; let ci = 0;
   for (const [lo, hi] of rows) { let a = a0 + 50, wi = 0; while (a < a1 - 90) { const bw = [110, 85, 130, 95, 120][wi % 5], e = Math.min(a + bw, a1 - 50), top = hi - [0, 40, 15, 60, 25][wi % 5]; wi++;
    s += pg([fpt(b, f, a, lo), fpt(b, f, e, lo), fpt(b, f, e, top), fpt(b, f, a, top)], F(cols[ci++ % 6]), ' stroke-width=".6"'); a = e + 12; } } }
  return s; };
 K.box = (b: any) => {
  const hl = b.id && b.id === sel, ex = (b.id ? ` data-id="${b.id}"` : "") + (hl ? ' stroke="#2f6fd6" stroke-width="2.4"' : "");
  if (b.plant) { const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, p = pr(cx, cy, 760), rr = (b.x1 - b.x0) * .86; pr(cx, cy, 1150);
   return `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${rr.toFixed(0)}" fill="${F("#67b46a")}"${ex}/>` + (line ? "" : `<circle cx="${(p[0] - rr * .28).toFixed(1)}" cy="${(p[1] - rr * .3).toFixed(1)}" r="${(rr * .42).toFixed(0)}" fill="#93d18c" stroke="none"/>`); }
  const c = b.col || "#cccccc", top = b.top || c, lf = b.lf || shade(c, -.07), rf = b.rf || shade(c, -.17);
  let s = pg([pr(b.x0, b.y1, b.z0), pr(b.x1, b.y1, b.z0), pr(b.x1, b.y1, b.z1), pr(b.x0, b.y1, b.z1)], F(lf), ex)
   + pg([pr(b.x1, b.y0, b.z0), pr(b.x1, b.y1, b.z0), pr(b.x1, b.y1, b.z1), pr(b.x1, b.y0, b.z1)], F(rf), ex)
   + pg([pr(b.x0, b.y0, b.z1), pr(b.x1, b.y0, b.z1), pr(b.x1, b.y1, b.z1), pr(b.x0, b.y1, b.z1)], F(top), ex);
  if (b.deco) s += deco(b);
  return s; };
 return K;
}

function isoMarkup(items: Item[], r: number, line: boolean, route: boolean, sel: string | null, cw: number) {
 const upp = ((W + D + 200) * CX + 1400) / cw;
 const fs = Math.max(320, Math.min(1100, 12.5 * upp));
 const K = kit(r, line, sel), { F, pg, ln, wp, ps, box } = K, o: string[] = [];
 for (const g of GROUND) o.push(pg(g.p.map(([x, y]: number[]) => wp(x, y, -SLAB)), F(g.c)));
 o.push(box(K.vb({ x0: -100, x1: W + 100, y0: -100, y1: D + 100, z0: -SLAB, z1: 0, top: "#ead8c4", lf: "#e7a07f", rf: "#d4855f" })));
 o.push(box(K.vb(STEP)));
 for (const rm of ROOMS) {
  o.push(pg([[rm.x0, rm.y0], [rm.x1, rm.y0], [rm.x1, rm.y1], [rm.x0, rm.y1]].map(([x, y]: number[]) => wp(x, y, 0)), F(rm.c)));
  if (!line && rm.pat) { const st = rm.pat === "plank" ? 300 : rm.pat === "grid" ? 500 : 450; let l = "";
   if (rm.pat !== "plank") for (let x = rm.x0 + st; x < rm.x1 - 1; x += st) l += ln(wp(x, rm.y0, 0), wp(x, rm.y1, 0));
   for (let y = rm.y0 + st; y < rm.y1 - 1; y += st) l += ln(wp(rm.x0, y, 0), wp(rm.x1, y, 0));
   o.push(`<g stroke="${shade(rm.c, -.1)}" stroke-width=".7">${l}</g>`); }
 }
 for (const it of items) if (it.type === "mat") { const f = fp(it);
  o.push(pg([[f.x0, f.y0], [f.x1, f.y0], [f.x1, f.y1], [f.x0, f.y1]].map(([x, y]: number[]) => wp(x, y, 4)), F("#7e838b"), ` data-id="${it.id}"` + (it.id === sel ? ' stroke="#2f6fd6" stroke-width="2.4"' : ""))); }
 if (route) { const p = ROUTE.map(([x, y, z]: number[]) => wp(x, y, z)), col = line ? "#2e2620" : "#efab1c";
  o.push(`<polyline points="${ps(p)}" fill="none" stroke="${col}" stroke-width="3.2" stroke-dasharray="9 7"/>`);
  const a = p[p.length - 2], b = p[p.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, z = 330;
  o.push(pg([[b[0] + ux * z * .6, b[1] + uy * z * .6], [b[0] - ux * z * .5 - uy * z * .55, b[1] - uy * z * .5 + ux * z * .55], [b[0] - ux * z * .5 + uy * z * .55, b[1] - uy * z * .5 - ux * z * .55]], col, ' stroke="none"'));
  o.push(`<circle cx="${p[0][0].toFixed(1)}" cy="${p[0][1].toFixed(1)}" r="120" fill="${col}" stroke="none"/>`); }
 const bs: any[] = []; for (const p of PIECES) bs.push(...wallBoxes(p)); for (const it of items) if (it.type !== "mat") bs.push(...itemBoxes(it));
 for (const b of paint(bs.map(K.vb))) o.push(box(b));
 const tag = (t: string, p: number[], s: number, dot: string) => { const n = Array.from(t).length, pw = n * s * 1.02 + s * 1.05 + (dot ? s * .85 : 0), ph = s * 1.8, x = p[0] - pw / 2, y = p[1] - ph / 2;
  let h = `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${pw.toFixed(0)}" height="${ph.toFixed(0)}" rx="${(ph / 2).toFixed(0)}" fill="${line ? "#ffffff" : "#fffdf7"}" stroke="#5a4636" stroke-width="1.6"/>`;
  let tx = x + s * .52;
  if (dot) { h += `<circle cx="${(tx + s * .3).toFixed(0)}" cy="${p[1].toFixed(0)}" r="${(s * .3).toFixed(0)}" fill="${line ? "#ffffff" : dot}" stroke="#5a4636" stroke-width="1.2"/>`; tx += s * .85; }
  return h + `<text x="${tx.toFixed(0)}" y="${(p[1] + s * .36).toFixed(0)}" font-size="${s.toFixed(0)}" font-weight="700" fill="#2e2620">${t}</text>`; };
 const Lb: string[] = [];
 for (const rm of ROOMS) { const v = K.vp(rm.ix || (rm.x0 + rm.x1) / 2, (rm.y0 + rm.y1) / 2); Lb.push(tag(rm.name, P(v[0], v[1], WALL_H + 520), rm.minor ? fs * .82 : fs, rm.dot)); }
 { const v = K.vp(1800, 12350); Lb.push(tag("入口", P(v[0], v[1], -SLAB + 420), fs * .9, "#3c9a5f")); }
 const m = 450, tp = fs * 1.4;
 return {
  vb: `${(K.x0 - m).toFixed(0)} ${(K.y0 - m - tp).toFixed(0)} ${(K.x1 - K.x0 + 2 * m).toFixed(0)} ${(K.y1 - K.y0 + 2 * m + tp).toFixed(0)}`,
  html: `<style>polygon,polyline,line,rect,circle{vector-effect:non-scaling-stroke}</style><g stroke="#4a3b31" stroke-width="1" stroke-linejoin="round" stroke-linecap="round">${o.join("")}</g><g>${Lb.join("")}</g>`,
 };
}

// パーツ単体の小さな立体図（正面を手前に向けて描く）
function partMarkup(p: Part) {
 const K = kit(0, false, null), it: Item = { id: "_pv", type: "custom", part: p.id, x: 0, y: 0, rot: 180 };
 const shadow = K.pg([K.pr(-60, -60, 0), K.pr(p.w + 60, -60, 0), K.pr(p.w + 60, p.d + 60, 0), K.pr(-60, p.d + 60, 0)], "#efe5d4", ' stroke="none"');
 const body = paint(itemBoxes(it).map((b: any) => { const c = Object.assign({}, b); delete c.id; return c; })).map(K.box).join("");
 const m = Math.max(p.w, p.d, p.h) * .1 + 60;
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(K.x0 - m).toFixed(0)} ${(K.y0 - m).toFixed(0)} ${(K.x1 - K.x0 + 2 * m).toFixed(0)} ${(K.y1 - K.y0 + 2 * m).toFixed(0)}" width="100%" aria-hidden="true"><style>polygon,line,circle{vector-effect:non-scaling-stroke}</style><g stroke="#4a3b31" stroke-width="1" stroke-linejoin="round">${shadow}${body}</g></svg>`;
}

// ===== 配置チェック =====
function gapOf(a: any, b: any) {
 const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0), ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
 if (oy >= 300) { const m = (Math.max(a.y0, b.y0) + Math.min(a.y1, b.y1)) / 2; if (b.x0 >= a.x1) return { g: b.x0 - a.x1, l: [a.x1, m, b.x0, m] }; if (a.x0 >= b.x1) return { g: a.x0 - b.x1, l: [b.x1, m, a.x0, m] }; }
 if (ox >= 300) { const m = (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2; if (b.y0 >= a.y1) return { g: b.y0 - a.y1, l: [m, a.y1, m, b.y0] }; if (a.y0 >= b.y1) return { g: a.y0 - b.y1, l: [m, b.y1, m, a.y0] }; }
 return null;
}
const hit = (a: any, b: any) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1;
function swingArea(p: any) { const o = p.o, len = p.dir === "h" ? p.x1 - p.x0 : p.y1 - p.y0, dp = o.dbl ? len / 2 : len;
 if (p.dir === "h") { const y = o.swing > 0 ? p.y1 : p.y0; return { x0: p.x0, x1: p.x1, y0: o.swing > 0 ? y : y - dp, y1: o.swing > 0 ? y + dp : y }; }
 const x = o.swing > 0 ? p.x1 : p.x0; return { y0: p.y0, y1: p.y1, x0: o.swing > 0 ? x : x - dp, x1: o.swing > 0 ? x + dp : x }; }
type Check = { ids: string[]; t: string; door?: any; g?: number; l?: number[] };
function checks(items: Item[]): Check[] {
 const res: Check[] = [], its = items.filter((i: Item) => i.type !== "mat"), Fm = new Map(its.map((i: Item) => [i.id, fp(i)] as [string, any]));
 const rn = (f: any) => { const r = roomOf(f); return r ? r.name : "屋外"; }, nm = (i: Item) => td(i).name;
 for (let i = 0; i < its.length; i++) for (let j = i + 1; j < its.length; j++) { const a = Fm.get(its[i].id), b = Fm.get(its[j].id);
  if (hit(a, b)) res.push({ ids: [its[i].id, its[j].id], t: `${rn(a)}：${nm(its[i])}と${nm(its[j])}が重なっています` }); }
 for (const it of its) { const a = Fm.get(it.id); if (SOLIDS.some((p: any) => hit(a, p))) res.push({ ids: [it.id], t: `${rn(a)}：${nm(it)}が壁にかかっています` }); }
 for (const p of DOORS) { if (p.o.out) continue; const s = swingArea(p);
  for (const it of its) { const a = Fm.get(it.id); if (hit(a, s)) res.push({ ids: [it.id], door: s, t: `${rn(a)}：ドアの開く範囲に${nm(it)}がかかっています` }); } }
 const blk = its.filter((i: Item) => td(i).block), all: any[] = blk.map((i: Item) => ({ id: i.id, f: Fm.get(i.id) })).concat(SOLIDS.map((p: any, k: number) => ({ id: "w" + k, f: p }))), found = new Map<string, any>();
 const tryGap = (A: any, B: any, ids: string[], label: (g: string) => string) => { const g = gapOf(A.f, B.f); if (!g || g.g <= 0 || g.g >= 600) return;
  const a = A.f, b = B.f, hz = g.l[1] === g.l[3];
  const Rg = hz ? { x0: g.l[0], x1: g.l[2], y0: Math.max(a.y0, b.y0), y1: Math.min(a.y1, b.y1) } : { x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1), y0: g.l[1], y1: g.l[3] };
  const others = all.filter((o: any) => o.id !== A.id && o.id !== B.id);
  if (others.some((o: any) => hit(o.f, Rg))) return;
  const len = hz ? Rg.x1 - Rg.x0 : Rg.y1 - Rg.y0, cov = (o: any, e: any) => hz ? Math.min(o.x1, e.x1) - Math.max(o.x0, e.x0) : Math.min(o.y1, e.y1) - Math.max(o.y0, e.y0);
  const ends = hz ? [{ x0: Rg.x0, x1: Rg.x1, y0: Rg.y0 - 60, y1: Rg.y0 }, { x0: Rg.x0, x1: Rg.x1, y0: Rg.y1, y1: Rg.y1 + 60 }] : [{ x0: Rg.x0 - 60, x1: Rg.x0, y0: Rg.y0, y1: Rg.y1 }, { x0: Rg.x1, x1: Rg.x1 + 60, y0: Rg.y0, y1: Rg.y1 }];
  if (ends.some((e: any) => others.some((o: any) => hit(o.f, e) && cov(o.f, e) >= len * .7))) return;
  const key = hz ? "x:" + Rg.x0 + ":" + Rg.x1 : "y:" + Rg.y0 + ":" + Rg.y1, f = found.get(key);
  if (f) { if (hz) { f.R.y0 = Math.min(f.R.y0, Rg.y0); f.R.y1 = Math.max(f.R.y1, Rg.y1); } else { f.R.x0 = Math.min(f.R.x0, Rg.x0); f.R.x1 = Math.max(f.R.x1, Rg.x1); } for (const id of ids) if (!f.ids.includes(id)) f.ids.push(id); return; }
  found.set(key, { ids: ids.slice(), R: Rg, g: g.g, hz, t: label(g.g.toLocaleString("ja-JP")) }); };
 for (let i = 0; i < blk.length; i++) { const A = all[i], ra = roomOf(A.f);
  for (let j = i + 1; j < blk.length; j++) { const B = all[j]; if (roomOf(B.f) !== ra) continue;
   tryGap(A, B, [A.id, B.id], (g: string) => `${rn(A.f)}：${nm(blk[i])}と${nm(blk[j])}のすき間が${g}mm（通るには狭い目安）`); }
  SOLIDS.forEach((p: any, k: number) => tryGap(A, all[blk.length + k], [A.id], (g: string) => `${rn(A.f)}：${nm(blk[i])}と壁のすき間が${g}mm（通るには狭い目安）`)); }
 for (const f of found.values()) { const R = f.R, my = (R.y0 + R.y1) / 2, mx = (R.x0 + R.x1) / 2; res.push({ ids: f.ids, g: f.g, t: f.t, l: f.hz ? [R.x0, my, R.x1, my] : [mx, R.y0, mx, R.y1] }); }
 return res;
}
function near(a: any, obs: any[], dir: string) { let best: any = null;
 for (const ob of obs) { const b = ob.f;
  if (dir === "L" || dir === "R") { const ov = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); if (ov < 100) continue; const g = dir === "R" ? b.x0 - a.x1 : a.x0 - b.x1; if (g < 0) continue;
   if (!best || g < best.g) best = { g, ob, mid: (Math.max(a.y0, b.y0) + Math.min(a.y1, b.y1)) / 2 }; }
  else { const ov = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0); if (ov < 100) continue; const g = dir === "D" ? b.y0 - a.y1 : a.y0 - b.y1; if (g < 0) continue;
   if (!best || g < best.g) best = { g, ob, mid: (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2 }; } }
 return best; }

// ===== 平面図 =====
const VX = -700, VY = -700, VW = W + 1400, VH = D + 2300;
// top=false：動かない背景（部屋・壁・ドア・ルート）、top=true：家具・距離線・選択枠。分けて描くとドラッグ中の描き直しが軽くなる
function planMarkup(items: Item[], ck: Check[], route: boolean, sel: string | null, cw: number, top: boolean) {
 const u = VW / cw;
 const fR = Math.min(13 * u, 700), fI = 10.5 * u, fD = Math.min(12 * u, 640), o: string[] = [];
 const R = (f: any, a: string) => `<rect x="${f.x0}" y="${f.y0}" width="${f.x1 - f.x0}" height="${f.y1 - f.y0}"${a}/>`;
 const tx = (x: number, y: number, s: number, t: string, a = "") => `<text x="${x.toFixed(0)}" y="${(y + s * .36).toFixed(0)}" font-size="${s.toFixed(0)}" text-anchor="middle"${a}>${t}</text>`;
 const dim = (x1: number, y1: number, x2: number, y2: number, g: number, col: string) => { const hz = y1 === y2, mx = (x1 + x2) / 2, my = (y1 + y2) / 2, k = 90;
  return `<g stroke="${col}" stroke-width="2"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>` + (hz ? `<line x1="${x1}" y1="${y1 - k}" x2="${x1}" y2="${y1 + k}"/><line x1="${x2}" y1="${y2 - k}" x2="${x2}" y2="${y2 + k}"/>` : `<line x1="${x1 - k}" y1="${y1}" x2="${x1 + k}" y2="${y1}"/><line x1="${x2 - k}" y1="${y2}" x2="${x2 + k}" y2="${y2}"/>`) + "</g>"
   + tx(hz ? mx : mx + fD * 1.5, hz ? my - fD * .85 : my, fD, Math.round(g).toLocaleString("ja-JP"), ` fill="${col}" font-weight="700" stroke="#fbf6ec" stroke-width="${(fD * .3).toFixed(0)}" stroke-linejoin="round" paint-order="stroke"`); };
 o.push(R({ x0: 2900, y0: 11100, x1: 8400, y1: 12900 }, ' fill="#d4ebc4"'), R({ x0: 700, y0: 11100, x1: 2900, y1: 12900 }, ' fill="#e7e3dc"'));
 for (const r of ROOMS) o.push(R(r, ` fill="${shade(r.c, .35)}"`));
 let g = ""; for (let x = 1000; x < W; x += 1000) g += `<line x1="${x}" y1="0" x2="${x}" y2="${D}"/>`; for (let y = 1000; y < D; y += 1000) g += `<line x1="0" y1="${y}" x2="${W}" y2="${y}"/>`;
 o.push(`<g stroke="#000000" stroke-opacity=".08">${g}</g>`);
 for (const r of ROOMS) { const n = Array.from(r.name).length, sz = Math.min(r.minor ? fR * .85 : fR, (r.x1 - r.x0) / (n * 1.05)); o.push(tx(r.lx, r.ly, sz, r.name, ' fill="#7d6f60" font-weight="700"')); }
 o.push(tx(1800, 12300, fR, "入口", ' fill="#3c7a52" font-weight="700"'));
 for (const p of SOLIDS) { o.push(R(p, ' fill="#4a3e35"'));
  if (p.k === "win") o.push(R(p.dir === "h" ? { x0: p.x0, x1: p.x1, y0: p.at - p.t * .16, y1: p.at + p.t * .16 } : { x0: p.at - p.t * .16, x1: p.at + p.t * .16, y0: p.y0, y1: p.y1 }, ' fill="#cfe8f6"')); }
 let dd = "";
 for (const p of DOORS) { const q = p.o, h = p.dir === "h", a = h ? p.x0 : p.y0, b = h ? p.x1 : p.y1, base = q.swing > 0 ? (h ? p.y1 : p.x1) : (h ? p.y0 : p.x0), sg = q.swing;
  const lv: number[][] = q.dbl ? [[a, (a + b) / 2], [b, (a + b) / 2]] : [q.hinge === "b" ? [b, a] : [a, b]];
  for (const [hh, ee] of lv) { const r = Math.abs(ee - hh), H = h ? [hh, base] : [base, hh], Tp = h ? [hh, base + sg * r] : [base + sg * r, hh], E = h ? [ee, base] : [base, ee];
   const cr = (Tp[0] - H[0]) * (E[1] - H[1]) - (Tp[1] - H[1]) * (E[0] - H[0]);
   dd += `<path d="M${H[0]} ${H[1]}L${Tp[0]} ${Tp[1]}A${r} ${r} 0 0 ${cr > 0 ? 1 : 0} ${E[0]} ${E[1]}"/>`; } }
 o.push(`<g fill="none" stroke="#7a6a5c" stroke-width="1">${dd}</g>`);
 if (route) { o.push(`<polyline points="${ROUTE.map((p: number[]) => p[0] + "," + p[1]).join(" ")}" fill="none" stroke="#e6a51a" stroke-width="2.6" stroke-dasharray="8 6"/>`);
  const [ax, ay] = ROUTE[ROUTE.length - 2], [bx, by] = ROUTE[ROUTE.length - 1], L = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / L, uy = (by - ay) / L, z = 300;
  o.push(`<polygon points="${bx + ux * z * .6},${by + uy * z * .6} ${bx - ux * z * .5 - uy * z * .55},${by - uy * z * .5 + ux * z * .55} ${bx - ux * z * .5 + uy * z * .55},${by - uy * z * .5 - ux * z * .55}" fill="#e6a51a"/>`); }
 if (!top) return `<style>rect,line,path,polyline,polygon,circle{vector-effect:non-scaling-stroke}</style>${o.join("")}`;
 o.length = 0;
 for (const c of ck) if (c.door) o.push(R(c.door, ' fill="#d14b3c" fill-opacity=".16" stroke="#d14b3c" stroke-dasharray="5 4"'));
 const bad = new Set<string>(); for (const c of ck) for (const id of c.ids) bad.add(id);
 for (const it of items) { const t = td(it), f = fp(it), st = bad.has(it.id) ? ' stroke="#d14b3c" stroke-width="2.2"' : ' stroke="#6b5a4c" stroke-width="1"';
  let s = `<g data-id="${it.id}">`;
  if (it.type === "plant") s += `<circle cx="${(f.x0 + f.x1) / 2}" cy="${(f.y0 + f.y1) / 2}" r="190" fill="#79bf6f"${st}/>`;
  else if (it.type === "mat") s += R(f, ' fill="#9a9ea5" fill-opacity=".55" stroke="#6b6f75" stroke-dasharray="4 3"');
  else { const pc = it.v === "m" ? "#4aa39a" : t.pc; s += R(f, ` fill="${pc}" rx="35"${st}`);
   const mk = (u0: number, u1: number, v0: number, v1: number, c: string) => { s += R(localBox(it, u0, u1, v0, v1, 0, 0), ` fill="${c}"`); };
   if (it.type === "chair") mk(55, t.w - 55, 0, 90, shade(pc, -.3));
   if (it.type === "sofa" || it.type === "sofa2") mk(0, t.w, 0, 190, shade(pc, -.2));
   if (it.type === "desk" || it.type === "mdesk") mk(t.w / 2 - 270, t.w / 2 + 270, t.d - 140, t.d - 95, "#3a4556");
   if (it.type === "shelf") mk(40, t.w - 40, t.d - 120, t.d - 40, "#8a5e38");
   if (it.type === "whiteboard") mk(0, t.w, 0, t.d, "#9aa3ad");
   if (it.type === "kitchen") mk(t.w * .3, t.w * .62, 120, t.d - 160, "#9ea8b2");
   if (it.type === "custom") mk(0, t.w, t.d - Math.min(80, t.d * .25), t.d, shade(pc, -.35));
   if (t.s) { const n = Array.from(t.s).length, fw = f.x1 - f.x0, fh = f.y1 - f.y0, z = Math.min(fI, fh * .55, fw / (n * 1.12));
    if (z >= 3.5 * u) s += tx((f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2, z, t.s, ' fill="#3a2f27"'); } }
  o.push(s + "</g>"); }
 for (const c of ck) if (c.l) o.push(dim(c.l[0], c.l[1], c.l[2], c.l[3], c.g || 0, "#d14b3c"));
 const si = items.find((i: Item) => i.id === sel);
 if (si) { const a = fp(si), soft = !td(si).block;
  o.push(R({ x0: a.x0 - 60, y0: a.y0 - 60, x1: a.x1 + 60, y1: a.y1 + 60 }, ' fill="none" stroke="#2f6fd6" stroke-width="2.6" rx="70"'));
  const obs = items.filter((i: Item) => i.id !== si.id && i.type !== "mat").map((i: Item) => ({ f: fp(i), soft: !td(i).block })).concat(SOLIDS.map((p: any) => ({ f: p, soft: false })));
  for (const dir of ["L", "R", "U", "D"]) { const n = near(a, obs, dir); if (!n || n.g <= 0 || n.g > 4000) continue;
   const col = (soft || n.ob.soft) ? "#8a7f74" : n.g < 600 ? "#d14b3c" : n.g < 1200 ? "#d98c1f" : "#3c9a5f", m = n.mid, b = n.ob.f;
   const Ln = dir === "L" ? [b.x1, m, a.x0, m] : dir === "R" ? [a.x1, m, b.x0, m] : dir === "U" ? [m, b.y1, m, a.y0] : [m, a.y1, m, b.y0];
   o.push(dim(Ln[0], Ln[1], Ln[2], Ln[3], n.g, col)); } }
 return `<style>rect,line,path,polyline,polygon,circle{vector-effect:non-scaling-stroke}</style>${o.join("")}`;
}

function freeSpot(items: Item[], x: number, y: number, w: number, d: number) {
 const obs = items.filter((i: Item) => i.type !== "mat").map(fp).concat(SOLIDS, DOORS.filter((p: any) => !p.o.out).map(swingArea));
 for (const mg of [600, 300, 100]) for (let r = 0; r <= 6000; r += 250) { const n = r ? Math.max(8, Math.round(r / 150)) : 1;
  for (let k = 0; k < n; k++) { const t = k / n * 2 * Math.PI, cx = snap(x + r * Math.cos(t) - w / 2), cy = snap(y + r * Math.sin(t) - d / 2);
   if (cx < 0 || cy < 0 || cx + w > W || cy + d > D) continue;
   const f = { x0: cx - mg, y0: cy - mg, x1: cx + w + mg, y1: cy + d + mg }; if (!obs.some((o: any) => hit(f, o))) return [cx, cy]; } }
 return [Math.max(0, Math.min(W - w, snap(x - w / 2))), Math.max(0, Math.min(D - d, snap(y - d / 2)))];
}

// 自前で組み立てたSVG文字列を、決まったタグと属性だけのReact要素に直す
const SVG_TAGS = new Set(["svg", "g", "polygon", "polyline", "line", "circle", "rect", "text", "path", "style"]);
const SVG_ATTRS = new Set(["viewBox", "width", "height", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "d", "points", "fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-opacity", "fill-opacity", "stroke-linejoin", "stroke-linecap", "font-size", "font-weight", "text-anchor", "paint-order", "data-id", "aria-hidden"]);
type SNode = { tag: string; attrs: Record<string, string>; kids: (SNode | string)[] };
const unent = (s: string) => s.replace(/&(amp|lt|gt|quot|#39);/g, (_m: string, k: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" } as Record<string, string>)[k]);
function parseSvg(src: string): (SNode | string)[] {
 const root: SNode = { tag: "root", attrs: {}, kids: [] }, stack: SNode[] = [root];
 const re = /<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>|([^<]+)/g; let m: RegExpExecArray | null;
 while ((m = re.exec(src))) {
  const top = stack[stack.length - 1];
  if (m[5] !== undefined) { top.kids.push(unent(m[5])); continue; }
  const tag = m[2];
  if (m[1]) { if (stack.length > 1 && top.tag === tag) stack.pop(); continue; }
  const attrs: Record<string, string> = {}; const ar = /([a-zA-Z:-]+)="([^"]*)"/g; let a: RegExpExecArray | null;
  while ((a = ar.exec(m[3]))) if (SVG_ATTRS.has(a[1])) attrs[a[1]] = unent(a[2]);
  const node: SNode = { tag, attrs, kids: [] };
  if (SVG_TAGS.has(tag)) top.kids.push(node);
  if (!m[4]) stack.push(node);
 }
 return root.kids;
}
const propName = (k: string) => k.startsWith("data-") || k.startsWith("aria-") ? k : k.replace(/-([a-z])/g, (_m: string, c: string) => c.toUpperCase());
function renderSvg(nodes: (SNode | string)[]): any[] {
 return nodes.map((n: SNode | string, i: number) => {
  if (typeof n === "string") return n;
  const props: Record<string, string> = {}; for (const k of Object.keys(n.attrs)) props[propName(k)] = n.attrs[k];
  const Tag: any = n.tag;
  return <Tag key={i} {...props}>{renderSvg(n.kids)}</Tag>;
 });
}

function initialItems(): Item[] {
 return LAYOUT.map((t: LT, i: number) => {
  const it: Item = { id: "s" + (i + 1), type: t[0], x: t[1], y: t[2], rot: t[3] };
  if (t[0] === "custom") it.part = t[4]; else if (t[4]) it.v = t[4];
  return it;
 }).filter((i: Item) => (i.type === "custom" ? !!partOf(i.part) : !!T[i.type]) && FV[i.rot] !== undefined);
}
let uid = 0;
const nid = () => "u" + Date.now().toString(36) + (uid++);

export default function App() {
 const theme = useGrokTheme();
 const [items, setItems] = useState<Item[]>(initialItems);
 const [hist, setHist] = useState<string[]>([]);
 const [sel, setSel] = useState<string | null>(null);
 const [rot, setRot] = useState(0);
 const [line, setLine] = useState(false);
 const [route, setRoute] = useState(true);
 const [iz, setIz] = useState(0);
 const [pz, setPz] = useState(0);
 const [isoW, setIsoW] = useState(800);
 const [planW, setPlanW] = useState(600);
 const isoBox = useRef<HTMLDivElement>(null);
 const planBox = useRef<HTMLDivElement>(null);
 const planSvg = useRef<SVGSVGElement>(null);
 const [live, setLive] = useState<{ id: string; x: number; y: number } | null>(null);
 const drag = useRef<any>(null);
 const tap = useRef<any>(null);

 useEffect(() => {
  const upd = () => { if (isoBox.current) setIsoW(isoBox.current.clientWidth || 800); if (planBox.current) setPlanW(planBox.current.clientWidth || 600); };
  upd();
  if (planBox.current && planBox.current.clientWidth > 0 && planBox.current.clientWidth < 520) setPz(2);
  const ro = new ResizeObserver(upd);
  if (isoBox.current) ro.observe(isoBox.current);
  if (planBox.current) ro.observe(planBox.current);
  return () => ro.disconnect();
 }, []);

 const ck = useMemo(() => checks(items), [items]);
 const iso = useMemo(() => isoMarkup(items, rot, line, route, sel, isoW * ZOOMS[iz]), [items, rot, line, route, sel, isoW, iz]);
 const shown = useMemo(() => live ? items.map((i: Item) => i.id === live.id ? { ...i, x: live.x, y: live.y } : i) : items, [items, live]);
 const planBase = useMemo(() => renderSvg(parseSvg(planMarkup([], [], route, null, planW * ZOOMS[pz], false))), [route, planW, pz]);
 const planTop = useMemo(() => renderSvg(parseSvg(planMarkup(shown, live ? [] : ck, route, sel, planW * ZOOMS[pz], true))), [shown, live, ck, route, sel, planW, pz]);
 const isoNodes = useMemo(() => renderSvg(parseSvg(iso.html)), [iso]);
 const partNodes = useMemo(() => MYPARTS.map((p: Part) => renderSvg(parseSvg(partMarkup(p)))), []);
 const cur = items.find((i: Item) => i.id === sel) || null;

 const apply = (next: Item[]) => { setHist((h: string[]) => h.concat([JSON.stringify(items)]).slice(-60)); setItems(next); };
 const undo = () => { if (!hist.length) return; const prev: Item[] = JSON.parse(hist[hist.length - 1]); setHist(hist.slice(0, -1)); setItems(prev); if (sel && !prev.some((i: Item) => i.id === sel)) setSel(null); };
 const reset = () => { apply(initialItems()); setSel(null); };
 const move = (dx: number, dy: number) => { if (!cur) return; apply(items.map((i: Item) => i.id === cur.id ? { ...i, x: i.x + dx, y: i.y + dy } : i)); };
 const act = (a: string) => {
  if (!cur) return;
  if (a === "rot") { const f = fp(cur), cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2, n: Item = { ...cur, rot: (cur.rot + 90) % 360 }, g = fp(n);
   n.x = Math.round((cx - (g.x1 - g.x0) / 2) / 10) * 10; n.y = Math.round((cy - (g.y1 - g.y0) / 2) / 10) * 10;
   apply(items.map((i: Item) => i.id === cur.id ? n : i)); }
  else if (a === "dup") { const n: Item = { ...cur, id: nid(), x: cur.x + 300, y: cur.y + 300 }; apply(items.concat([n])); setSel(n.id); }
  else if (a === "del") { apply(items.filter((i: Item) => i.id !== cur.id)); setSel(null); }
 };
 const toW = (cx: number, cy: number) => { const svg = planSvg.current; const m = svg && svg.getScreenCTM(); if (!m) return [0, 0]; const p = new DOMPoint(cx, cy).matrixTransform(m.inverse()); return [p.x, p.y]; };
 const addItem = (type: string, w: number, d: number, part?: string) => {
  let mx = W / 2, my = D / 2;
  const box = planBox.current;
  if (box) { const v = box.getBoundingClientRect(); [mx, my] = toW(v.left + v.width / 2, v.top + v.height / 2); }
  const [x, y] = freeSpot(items, mx, my, w, d);
  const it: Item = { id: nid(), type, x, y, rot: 0 }; if (part) it.part = part;
  apply(items.concat([it])); setSel(it.id);
 };

 const onDown = (e: PointerEvent<SVGSVGElement>) => {
  const ne: any = e.nativeEvent;
  const g = (e.target as Element).closest("[data-id]");
  if (!g) { tap.current = { x: e.clientX, y: e.clientY }; return; }
  const id = g.getAttribute("data-id") || "";
  if (ne.pointerType !== "mouse" && sel !== id) { setSel(id); return; }
  if (sel !== id) setSel(id);
  const it = items.find((i: Item) => i.id === id); if (!it) return;
  const [x, y] = toW(e.clientX, e.clientY);
  const f0 = fp(it);
  drag.current = { id, sx: x, sy: y, ox: it.x, oy: it.y, fw: f0.x1 - f0.x0, fh: f0.y1 - f0.y0, nx: it.x, ny: it.y, moved: false, snap: JSON.stringify(items) };
  if (planSvg.current) planSvg.current.setPointerCapture(ne.pointerId);
  e.preventDefault();
 };
 // ドラッグ中は平面図だけ動かし、指を離したときに配置を確定する（立体図とチェックは離したあとに更新）
 const endDrag = () => {
  const dg = drag.current; if (!dg) return;
  drag.current = null;
  if (dg.moved) { setHist((h: string[]) => h.concat([dg.snap]).slice(-60)); setItems((prev: Item[]) => prev.map((i: Item) => i.id === dg.id ? { ...i, x: dg.nx, y: dg.ny } : i)); }
  setLive(null);
 };
 const onMove = (e: PointerEvent<SVGSVGElement>) => {
  const dg = drag.current; if (!dg) return;
  const [x, y] = toW(e.clientX, e.clientY);
  const nx = Math.max(-100, Math.min(W + 100 - dg.fw, dg.ox + snap(x - dg.sx))), ny = Math.max(-100, Math.min(D + 100 - dg.fh, dg.oy + snap(y - dg.sy)));
  if (nx === dg.nx && ny === dg.ny) return;
  dg.nx = nx; dg.ny = ny; dg.moved = true; setLive({ id: dg.id, x: nx, y: ny });
 };
 const onUp = (e: PointerEvent<SVGSVGElement>) => {
  const dg = drag.current;
  if (dg) endDrag();
  else if (tap.current) { if (Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) < 8 && sel) setSel(null); tap.current = null; }
 };
 const onCancel = () => { endDrag(); tap.current = null; };
 const onIsoClick = (e: MouseEvent<SVGSVGElement>) => { const g = (e.target as Element).closest("[data-id]"); if (g) setSel(g.getAttribute("data-id")); };

 const seats: Record<string, number> = {};
 for (const it of items) if (it.type === "chair") { const r = roomOf(fp(it)), n = r ? r.name : "屋外"; seats[n] = (seats[n] || 0) + 1; }
 const stats = Object.entries(seats).map(([n, c]: [string, number]) => ({ label: n, value: `${c}席` })).concat([{ label: "家具", value: `${items.length}点` }]);

 const view = { background: "#fbf6ec", border: `1px solid ${theme.border.default}`, borderRadius: theme.radius.lg, overflow: "auto", maxHeight: "74vh", WebkitOverflowScrolling: "touch" } as any;
 const row = { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" } as any;
 const small = { fontSize: theme.font.label.fontSize, lineHeight: theme.font.label.lineHeight, color: theme.text.secondary } as any;
 const curT = cur ? td(cur) : null, curRoom = cur ? roomOf(fp(cur)) : null;
 const zoomOpts = ZOOMS.map((z: number) => z * 100 + "%");
 // 配置チェックの「見る」：その家具を選び、平面図の中でも見える位置へ動かす
 const showOnPlan = (id: string) => {
  setSel(id);
  const it = items.find((i: Item) => i.id === id), box = planBox.current;
  if (it && box) { const f = fp(it), sw = box.clientWidth * ZOOMS[pz], sh = sw * VH / VW;
   box.scrollLeft = ((f.x0 + f.x1) / 2 - VX) / VW * sw - box.clientWidth / 2; box.scrollTop = ((f.y0 + f.y1) / 2 - VY) / VH * sh - box.clientHeight / 2;
   box.scrollIntoView({ block: "center", behavior: "smooth" }); }
 };

 return (
  <Page title="職場俯瞰図" lang="ja" width="wide" summary="部屋と家具の寸法から立体イラストを描き、平面図で動かすと配置チェックもその場で変わります。閉じると最初の配置に戻ります。">
   <Section heading="つかいかた" collapsible defaultOpen>
    <Steps steps={[
     { title: "家具をタップして選ぶ", detail: "立体イラストでも平面図でも選べます。スマホでは一度タップして選んでから動かします。" },
     { title: "平面図でドラッグして動かす", detail: "まわりの壁や家具までの距離（mm）が出ます。選択中は図が動かないので、スクロールしたいときは「選択解除」を押します。" },
     { title: "配置チェックで確かめる", detail: "重なりや狭いすき間が一覧に出ます。写真から作ったパーツは「マイパーツ」から置けます。" },
    ]} />
   </Section>

   <Grid columns={2}>
   <Section heading="立体イラスト" caption={DIRS[rot]}>
    <Segmented options={["イラスト", "線画"]} value={line ? "線画" : "イラスト"} onChange={(v: string) => setLine(v === "線画")} />
    <Segmented options={zoomOpts} value={zoomOpts[iz]} onChange={(v: string) => setIz(Math.max(0, zoomOpts.indexOf(v)))} />
    <div style={row}>
     <Button label="向きを変える" icon="refresh" onClick={() => setRot((rot + 1) % 4)} />
     <Toggle label="案内ルート" value={route} onChange={setRoute} />
    </div>
    <div ref={isoBox} style={view}>
     <svg viewBox={iso.vb} role="img" aria-label="フロアの立体イラスト" onClick={onIsoClick}
      style={{ display: "block", width: ZOOMS[iz] * 100 + "%", height: "auto", fontFamily: theme.font.family, cursor: "pointer", userSelect: "none" }}
      >{isoNodes}</svg>
    </div>
   </Section>

   <Section heading="平面図で配置を編集" caption="薄い線の1マスが1m">
    <div style={row}>
     <Select label="家具を追加" placeholder="＋ 家具を追加" value="" options={ADD.map((k: string) => ({ value: k, label: T[k].name }))} onChange={(k: string) => { if (T[k]) addItem(k, T[k].w, T[k].d); }} />
     <Button label="元に戻す" onClick={undo} disabled={!hist.length} />
     <Button label="最初の配置" onClick={reset} />
    </div>
    <Segmented options={zoomOpts} value={zoomOpts[pz]} onChange={(v: string) => setPz(Math.max(0, zoomOpts.indexOf(v)))} />
    <div ref={planBox} style={view}>
     <svg ref={planSvg} viewBox={`${VX} ${VY} ${VW} ${VH}`} role="img" aria-label="編集できる平面図"
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}
      style={{ display: "block", width: ZOOMS[pz] * 100 + "%", height: "auto", fontFamily: theme.font.family, touchAction: sel ? "none" : "auto", userSelect: "none", cursor: "pointer" }}
      >{planBase}{planTop}</svg>
    </div>
    {cur && curT ? (
     <div style={{ display: "grid", gap: 10 }}>
      <Properties items={[{ label: "選択中", value: curT.name }, { label: "大きさ", value: `${curT.w.toLocaleString("ja-JP")}×${curT.d.toLocaleString("ja-JP")}mm` }, { label: "場所", value: curRoom ? curRoom.name : "屋外" }]} />
      <div style={row}>
       <span style={small}>50mmずつ動かす</span>
       <Button label="←" onClick={() => move(-SNAP, 0)} />
       <Button label="↑" onClick={() => move(0, -SNAP)} />
       <Button label="↓" onClick={() => move(0, SNAP)} />
       <Button label="→" onClick={() => move(SNAP, 0)} />
      </div>
     </div>
    ) : (
     <Text>家具をタップすると選べます。</Text>
    )}
    <div style={{ ...row, gap: "4px 16px" }}>
     {[["#d14b3c", "600mm未満：人が通れない目安"], ["#d98c1f", "600〜1,199mm：1人が通れる"], ["#3c9a5f", "1,200mm以上：すれ違える"]].map((k: string[]) => (
      <span key={k[0]} style={small}><i style={{ display: "inline-block", width: 22, height: 4, borderRadius: 2, marginRight: 6, verticalAlign: "middle", background: k[0] }} />{k[1]}</span>
     ))}
    </div>
   </Section>
   </Grid>

   <Grid columns={2}>
    <Section heading="配置チェック" caption={ck.length ? `要確認 ${ck.length}件・数値は目安です` : "数値は目安です"}>
     <Properties items={stats} />
     {ck.length ? (
      <Table columns={["気になる配置", ""]} align={["start", "end"]}
       rows={ck.map((c: Check, k: number) => [c.t, <Button key={k} label="見る" onClick={() => showOnPlan(c.ids[0])} />])} />
     ) : (
      <Callout tone="success">気になる配置は見つかりませんでした（目安の範囲内です）。</Callout>
     )}
    </Section>

    <Section heading="マイパーツ">
     <Text>家具の写真をGrokのチャットに送ると、ここにパーツを追加します。</Text>
     <div style={{ display: "grid", gap: 12 }}>
      {MYPARTS.map((p: Part, pi: number) => (
       <div key={p.id} style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", paddingTop: 8, borderTop: `1px solid ${theme.border.subtle}` }}>
        <div style={{ width: 150, maxWidth: "45%", background: "#fbf6ec", borderRadius: theme.radius.md, padding: 4 }}>{partNodes[pi]}</div>
        <div style={{ flex: "1 1 10em", display: "grid", gap: 4 }}>
         <b style={{ fontWeight: theme.weight.semibold, color: theme.text.primary }}>{p.name}</b>
         <span style={small}>{p.w.toLocaleString("ja-JP")}×{p.d.toLocaleString("ja-JP")}×{p.h.toLocaleString("ja-JP")}mm{p.guess ? "（推定）" : ""}</span>
         {p.note ? <span style={small}>{p.note}</span> : null}
         <div style={row}><Button label="フロアに置く" icon="plus" variant="primary" onClick={() => { addItem("custom", p.w, p.d, p.id); if (planBox.current) planBox.current.scrollIntoView({ block: "center", behavior: "smooth" }); }} /></div>
        </div>
       </div>
      ))}
     </div>
    </Section>
   </Grid>

   <Text>部屋の寸法と家具はサンプルです。距離の色分けは一般的な目安で、法令の基準そのものではありません（実際の基準は消防署や建物管理に確認が必要です）。</Text>
   {cur && curT ? (
    <Floating edge="bottom" align="center">
     <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "center", padding: "8px 12px", background: theme.bg.elevated, border: `1px solid ${theme.border.default}`, borderRadius: theme.radius.xl }}>
      <span style={{ color: theme.text.primary, fontWeight: theme.weight.semibold }}>{curT.name}</span>
      <Button label="回転" icon="refresh" onClick={() => act("rot")} />
      <Button label="複製" icon="plus" onClick={() => act("dup")} />
      <Button label="削除" onClick={() => act("del")} />
      <Button label="選択解除" onClick={() => setSel(null)} />
     </div>
    </Floating>
   ) : null}
  </Page>
 );
}
