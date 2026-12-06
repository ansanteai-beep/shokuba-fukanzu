/* ===== 11. 状態モデル =====
   state … 保存される内容（外枠 W×D、分割の木、ドア、家具、名前 など）。localStorage とプロジェクトJSONはこれだけを保存する。
   ui    … 一時的な画面状態（選択中、ドラッグ中、メモなど）。保存しない。
   画面は render() が state から毎回作り直す（部品ごとの差分更新はしない）。 */
const STORE_KEY = "fukanzu-floor-builder-1";
const PERSIST = ["step", "W", "D", "tree", "count", "ops", "planKey", "ents", "pdoors", "names", "items"];
const freshState = () => ({ step: 0, W: 12000, D: 8000, tree: { k: "leaf", id: "g0L1" }, count: 1, ops: [], planKey: "one", ents: [], pdoors: [], names: {}, items: [] });
const state = freshState();
const ui = { sel: null, note: "", focus: false, frozen: null, drag: null, gen: 0, u: 1, vb: [0, 0, 1, 1], planPx: 360, isoPx: 360 };
const FONT = "'Hiragino Sans','Hiragino Kaku Gothic ProN','Yu Gothic',YuGothic,Meiryo,'BIZ UDPGothic','Noto Sans CJK JP','Noto Sans JP',sans-serif"; // 属性値(style="")に入れるので内側は単引用符
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const WIDTH_MM = [800, 900, 1200, 1600];
const ROOM_NAMES_PRESET = PRESETS;

function resetState(obj) { const f = freshState(); for (const k of PERSIST) state[k] = obj && obj[k] !== undefined ? obj[k] : f[k]; ui.sel = null; ui.note = ""; ui.focus = false; ui.frozen = null; ui.drag = null; }

/* ---- 派生データ：state から幾何・チェック・一覧に必要なものを毎回計算する ---- */
function derive() {
  const { W, D, tree, ents, pdoors, items, names } = state;
  const L = layoutTree(tree, W, D);
  const space = spacesOf(L.rooms, L.bounds);
  const doors = doorsOf(W, D, ents, pdoors, L.bounds);
  const solids = solidsOf(W, D, L.bounds, doors);
  const nameOf = (r) => (!r ? "フロア外" : names[r.id] || `部屋${L.rooms.findIndex((q) => q.id === r.id) + 1}`);
  const warns = checks(items, L.rooms, nameOf, solids, doors, W, D, space);
  const roomOfItem = (it) => { const f = fp(it); return roomAt(L.rooms, (f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2); };
  const roomSeat = (r) => items.filter((it) => it.type === "chair" && roomOfItem(it) === r).length;
  const seats = {};
  for (const it of items) if (it.type === "chair") { const n = nameOf(roomOfItem(it)); seats[n] = (seats[n] || 0) + 1; }
  const nSpaces = new Set(Object.values(space)).size, nLines = L.bounds.filter((b) => !b.wall).length;
  // ドア記号：出入口は E1,E2…、室内ドアは D1,D2…（画面の並び順）
  const labels = {}; let ne = 0, nd = 0;
  for (const g of doors) labels[g.id] = g.kind === "ent" ? "E" + ++ne : "D" + ++nd;
  const sel = ui.sel;
  const selRoom = sel && sel.t === "room" ? L.rooms.find((r) => r.id === sel.id) || null : null;
  const selItem = sel && sel.t === "item" ? items.find((i) => i.id === sel.id) || null : null;
  const selEnt = sel && sel.t === "ent" ? ents.find((e) => e.id === sel.id) || null : null;
  const selBound = sel && sel.t === "bound" ? L.bounds.find((b) => b.id === sel.id) || null : null;
  const selPDoor = sel && sel.t === "pdoor" ? pdoors.find((d) => d.id === sel.id) || null : null;
  const itemRoom = selItem ? roomOfItem(selItem) : null;
  const ctxRoom = selRoom || itemRoom;
  const target = ctxRoom || L.rooms.slice().sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0))[0];
  return { W, D, L, space, doors, solids, nameOf, warns, roomOfItem, roomSeat, seats, nSpaces, nLines, labels, selRoom, selItem, selEnt, selBound, selPDoor, itemRoom, ctxRoom, target };
}

/* ===== 12. 描画：平面図（編集画面用 SVG 文字列） ===== */
const NP = 'style="pointer-events:none"', VE = 'vector-effect="non-scaling-stroke"';
const INK = "#4a3e35", LABEL = "#7d6f60", BLUE = "#2f6fd6";
function currentVb(M) {
  const { W, D } = M, pad = 1300, full = [-pad, -pad, W + 2 * pad, D + 2 * pad];
  const f = ui.focus && M.ctxRoom && (state.step === 1 || state.step === 3) ? [M.ctxRoom.x0 - 900, M.ctxRoom.y0 - 900, M.ctxRoom.x1 - M.ctxRoom.x0 + 1800, M.ctxRoom.y1 - M.ctxRoom.y0 + 1800] : null;
  return ui.frozen || f || full;
}
function planEditorSvg(M) {
  const { W, D, L, doors, solids, warns, selRoom, selItem, selBound } = M, step = state.step, items = state.items, u = ui.u, fs = 12 * u, vb = ui.vb;
  const bad = new Set(); for (const w of warns) for (const id of w.ids) bad.add(id);
  const txt = (x, y, s, t, col, bold) => `<text x="${x}" y="${y + s * 0.36}" font-size="${s}" text-anchor="middle" fill="${col}" font-weight="${bold ? 700 : 500}" stroke="#fbf6ec" stroke-width="${s * 0.25}" paint-order="stroke" ${NP}>${esc(t)}</text>`;
  const dimLine = (l, g, col) => { const hz = Math.abs(l[1] - l[3]) < 1, mx = (l[0] + l[2]) / 2, my = (l[1] + l[3]) / 2;
    return `<g ${NP}><line x1="${l[0]}" y1="${l[1]}" x2="${l[2]}" y2="${l[3]}" stroke="${col}" stroke-width="2" ${VE}/>${txt(hz ? mx : mx + fs * 1.6, hz ? my - fs * 0.9 : my, fs * 0.95, mm(g), col, true)}</g>`; };
  const o = [];
  o.push(`<rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="#fbf6ec"/>`);
  // 部屋の床（タップで選択）
  for (const r of L.rooms) { const isSel = selRoom && selRoom.id === r.id;
    o.push(`<rect data-k="room:${r.id}" x="${r.x0}" y="${r.y0}" width="${r.x1 - r.x0}" height="${r.y1 - r.y0}" fill="${shade(roomColor(M.nameOf(r)), 0.35)}" stroke="${isSel ? BLUE : "none"}" stroke-width="${isSel ? 3 : 0}" ${VE}/>`); }
  // 1mグリッド
  o.push(`<g stroke="#000" stroke-opacity="0.07" ${NP}>`);
  for (let x = 1000; x < W; x += 1000) o.push(`<line x1="${x}" y1="0" x2="${x}" y2="${D}"/>`);
  for (let y = 1000; y < D; y += 1000) o.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}"/>`);
  o.push("</g>");
  // ドアの範囲（開き戸=開く範囲と弧、引き戸=手前600mm、自動ドア=センサー範囲）
  if (step >= 1 && step <= 3) for (const g of doors) {
    if (g.style === "hinge") { const s = swingArea(g); o.push(`<g ${NP}><rect x="${s.x0}" y="${s.y0}" width="${s.x1 - s.x0}" height="${s.y1 - s.y0}" fill="#d98c1f" fill-opacity="0.08"/><path d="${arcPath(g)}" fill="none" stroke="#7a6a5c" stroke-width="1" ${VE}/></g>`); continue; }
    const z = frontZone(g, 600), leaves = leafRects(g);
    if (g.style === "slide") o.push(`<g ${NP}><rect x="${z.x0}" y="${z.y0}" width="${z.x1 - z.x0}" height="${z.y1 - z.y0}" fill="#d98c1f" fill-opacity="0.06"/>${leaves.map((r) => `<rect x="${r.x0}" y="${r.y0}" width="${r.x1 - r.x0}" height="${r.y1 - r.y0}" fill="#d8d4cc" stroke="#8a8178" stroke-width="1" ${VE}/>`).join("")}</g>`);
    else o.push(`<g ${NP}><rect x="${z.x0}" y="${z.y0}" width="${z.x1 - z.x0}" height="${z.y1 - z.y0}" fill="#7aa3c4" fill-opacity="0.07" stroke="#5a8fa8" stroke-width="1" stroke-dasharray="80 60" ${VE}/>${leaves.map((r) => `<rect x="${r.x0}" y="${r.y0}" width="${r.x1 - r.x0}" height="${r.y1 - r.y0}" fill="#c5e6f3" stroke="#5a8fa8" stroke-width="1" ${VE}/>`).join("")}</g>`);
  }
  // 部屋名と広さ
  if (step !== 0) for (const r of L.rooms) { const n = M.nameOf(r), cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2, s = Math.min(fs * 1.1, (r.x1 - r.x0) / (Array.from(n).length * 1.15));
    const sub = `${area(r)}㎡`, s2 = Math.min(fs * 0.9, (r.x1 - r.x0) / (sub.length * 0.75));
    o.push(`<g>${txt(cx, cy - (step >= 1 ? s * 0.6 : 0), s, n, LABEL, true)}${step >= 1 ? txt(cx, cy + s * 0.75, s2, sub, LABEL) : ""}</g>`); }
  // 家具
  for (const it of items) { const t = T[it.type], f = fp(it), isSel = selItem && selItem.id === it.id;
    const det = it.type === "desk" ? localBox(it, t.w / 2 - 270, t.w / 2 + 270, 50, 100) : it.type === "chair" ? localBox(it, 55, t.w - 55, t.d - 90, t.d) : it.type === "shelf" ? localBox(it, 40, t.w - 40, 0, 80) : null;
    const sw = Math.min(f.x1 - f.x0, f.y1 - f.y0), ls = t.s ? Math.min(fs * 0.85, (f.x1 - f.x0) / (Array.from(t.s).length * 1.15), (f.y1 - f.y0) * 0.6) : 0;
    o.push(`<g ${step === 3 ? `data-k="item:${it.id}" style="pointer-events:auto"` : NP}>`
      + `<rect x="${f.x0}" y="${f.y0}" width="${f.x1 - f.x0}" height="${f.y1 - f.y0}" rx="${Math.min(35, sw / 4)}" fill="${t.c}" stroke="${isSel ? BLUE : bad.has(it.id) ? "#d14b3c" : "#6b5a4c"}" stroke-width="${isSel ? 3 : bad.has(it.id) ? 2.2 : 1}" ${VE}/>`
      + (det ? `<rect x="${det.x0}" y="${det.y0}" width="${det.x1 - det.x0}" height="${det.y1 - det.y0}" fill="${it.type === "desk" ? "#3a4556" : shade(t.c, -0.3)}"/>` : "")
      + (ls >= 7 * u ? txt((f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2, ls, t.s, "#3a2f27") : "") + "</g>"); }
  // 家具ステップ：すき間が狭い所を赤線で
  if (step === 3) for (const w of warns) if (w.l) o.push(dimLine(w.l, Math.abs(w.l[0] - w.l[2]) + Math.abs(w.l[1] - w.l[3]), "#d14b3c"));
  // 壁なしの境目（破線）と壁
  for (const b of L.bounds) if (!b.wall) o.push(`<line x1="${b.dir === "v" ? b.at : b.a0}" y1="${b.dir === "v" ? b.a0 : b.at}" x2="${b.dir === "v" ? b.at : b.a1}" y2="${b.dir === "v" ? b.a1 : b.at}" stroke="${INK}" stroke-opacity="0.7" stroke-width="1.6" stroke-dasharray="6 5" ${VE} ${NP}/>`);
  for (const s of solids) o.push(`<rect x="${s.x0}" y="${s.y0}" width="${s.x1 - s.x0}" height="${s.y1 - s.y0}" fill="${INK}" ${NP}/>`);
  const hw = Math.max(PT / 2, 16 * u), ht = Math.max(OT, 16 * u);
  const band = (b) => b.dir === "v" ? { x0: b.at - hw, x1: b.at + hw, y0: b.a0, y1: b.a1 } : { x0: b.a0, x1: b.a1, y0: b.at - hw, y1: b.at + hw };
  if (step === 2) o.push(`<g fill="${BLUE}" fill-opacity="0.18" ${NP}><rect x="${-OT}" y="${-OT}" width="${W + 2 * OT}" height="${OT}"/><rect x="${-OT}" y="${D}" width="${W + 2 * OT}" height="${OT}"/><rect x="${-OT}" y="0" width="${OT}" height="${D}"/><rect x="${W}" y="0" width="${OT}" height="${D}"/></g>`);
  if (step === 1) for (const b of L.bounds) { const on = selBound && selBound.id === b.id, r = band(b);
    const mx = b.dir === "v" ? b.at : (b.a0 + b.a1) / 2, my = b.dir === "v" ? (b.a0 + b.a1) / 2 : b.at;
    o.push(`<g data-k="bound:${b.id}"><rect x="${r.x0}" y="${r.y0}" width="${r.x1 - r.x0}" height="${r.y1 - r.y0}" fill="${BLUE}" fill-opacity="${on ? 0.35 : 0.001}"/>`
      + `<circle cx="${mx}" cy="${my}" r="${13 * u}" fill="${on ? BLUE : "#fff"}" stroke="${BLUE}" stroke-width="2.5" ${VE}/>`
      + `<path d="${b.dir === "v" ? `M${mx - 6 * u} ${my}h${12 * u}` : `M${mx} ${my - 6 * u}v${12 * u}`}" stroke="${on ? "#fff" : BLUE}" stroke-width="2.5" stroke-linecap="round" fill="none" ${VE}/></g>`); }
  if (step === 2) for (const b of L.bounds) if (b.wall) { const on = selBound && selBound.id === b.id, r = band(b);
    o.push(`<rect data-k="bound:${b.id}" x="${r.x0}" y="${r.y0}" width="${r.x1 - r.x0}" height="${r.y1 - r.y0}" fill="${BLUE}" fill-opacity="${on ? 0.4 : 0.18}"/>`); }
  if (step === 2) for (const g of doors) { const on = ui.sel && ui.sel.id === g.id;
    const r = g.dir === "h" ? { x0: g.s0, x1: g.s0 + g.w, y0: g.c - ht, y1: g.c + ht } : { y0: g.s0, y1: g.s0 + g.w, x0: g.c - ht, x1: g.c + ht };
    o.push(`<rect data-k="${g.kind}:${g.id}" x="${r.x0}" y="${r.y0}" width="${r.x1 - r.x0}" height="${r.y1 - r.y0}" rx="${ht / 2}" fill="${BLUE}" fill-opacity="${on ? 0.45 : 0.15}" stroke="${BLUE}" stroke-width="${on ? 2 : 1}" ${VE}/>`);
    const mx = g.dir === "h" ? g.s0 + g.w / 2 : g.c, my = g.dir === "h" ? g.c : g.s0 + g.w / 2;
    o.push(txt(mx, my, fs * 0.8, M.labels[g.id], "#1d4a96", true)); }
  // 家具ステップ：選択中の家具から壁・他の家具までの距離（赤<600 黄<1200 緑）
  if (step === 3 && selItem) { const a = fp(selItem), obs = items.filter((i) => i.id !== selItem.id).map(fp).concat(solids);
    for (const dir of ["L", "R", "U", "D"]) { const q = near(a, obs, dir); if (!q || q.g <= 0 || q.g > 5000) continue;
      o.push(dimLine(between(a, q.b, q.mid, dir).l, q.g, q.g < 600 ? "#d14b3c" : q.g < 1200 ? "#d98c1f" : "#3c9a5f")); } }
  // 外枠ステップ：寸法と、右下の青い丸（ドラッグでサイズ変更）
  if (step === 0) {
    o.push(txt(W / 2, -OT - fs * 1.4, fs * 1.1, `幅 ${mm(W)}mm`, INK, true));
    o.push(`<text x="${-OT - fs * 1.4}" y="${D / 2}" font-size="${fs * 1.1}" text-anchor="middle" fill="${INK}" font-weight="700" transform="rotate(-90 ${-OT - fs * 1.4} ${D / 2})" ${NP}>奥行 ${mm(D)}mm</text>`);
    o.push(txt(W / 2, D / 2, fs * 1.3, `${area({ x0: 0, y0: 0, x1: W, y1: D })}㎡`, LABEL, true));
    o.push(`<circle data-k="corner" cx="${W}" cy="${D}" r="${18 * u}" fill="${BLUE}" stroke="#fff" stroke-width="3" ${VE}/>`);
  }
  return o.join("");
}
function thumbSvg(p) {
  const lt = layoutTree(p.tree, state.W, state.D), W = state.W, D = state.D;
  return `<svg viewBox="${-OT} ${-OT} ${W + 2 * OT} ${D + 2 * OT}" aria-hidden="true"><rect x="${-OT}" y="${-OT}" width="${W + 2 * OT}" height="${D + 2 * OT}" fill="#4a3e35"/>`
    + lt.rooms.map((r) => `<rect x="${r.x0 + 60}" y="${r.y0 + 60}" width="${Math.max(0, r.x1 - r.x0 - 120)}" height="${Math.max(0, r.y1 - r.y0 - 120)}" fill="${p.preset[r.id] ? roomColor(p.preset[r.id]) : "#f6ecd9"}"/>`).join("") + "</svg>";
}

/* ===== 13. 描画：立体図（画面・印刷・SVG書き出しで共通） ===== */
function isoSvg(M, o) {
  const iso = buildIso(M.W, M.D, M.L.rooms, M.nameOf, M.solids, state.items, M.doors, M.L.bounds);
  const spanW = iso.b[2] - iso.b[0] + 1200, fs = 12.5 * spanW / Math.max(200, o.widthPx);
  const vb = [iso.b[0] - 600, iso.b[1] - 600 - fs * 2, spanW, iso.b[3] - iso.b[1] + 1200 + fs * 2];
  const sw = o.fixedStroke ? spanW / 900 : 1, ve = o.fixedStroke ? "" : VE;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(" ")}" ${o.attrs || ""} role="img" aria-label="フロアの立体イラスト" style="font-family:${FONT}">`;
  if (o.fixedStroke) s += `<rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="#fff"/>`;
  s += `<g stroke="#4a3b31" stroke-width="${sw}" stroke-linejoin="round">`;
  for (const p of iso.polys) s += p.line ? `<polyline points="${p.pts}" fill="none" stroke="#8a7a68" stroke-width="${o.fixedStroke ? sw * 1.4 : 1.4}" stroke-dasharray="${o.fixedStroke ? spanW / 150 + " " + spanW / 180 : "6 5"}" ${ve}/>` : `<polygon points="${p.pts}" fill="${p.fill}" ${ve}/>`;
  s += "</g>";
  for (const l of iso.labels) { const n = Array.from(l.t).length, w = n * fs * 1.05 + fs * 1.1, h = fs * 1.8;
    s += `<g><rect x="${l.p[0] - w / 2}" y="${l.p[1] - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="#fffdf7" fill-opacity="0.92" stroke="#5a4636" stroke-width="${o.fixedStroke ? sw * 1.4 : 1.4}" ${ve}/><text x="${l.p[0]}" y="${l.p[1] + fs * 0.36}" font-size="${fs}" font-weight="700" text-anchor="middle" fill="#2e2620">${esc(l.t)}</text></g>`; }
  return { svg: s + "</svg>", vb };
}

/* ===== 14. ステップ画面（操作パネル） ===== */
const seg = (act, opts, cur) => `<div class="seg" role="group">${opts.map((o) => `<button data-act="${act}" data-v="${esc(o.v)}" aria-pressed="${o.v === cur}">${esc(o.l)}</button>`).join("")}</div>`;
const props = (items) => `<dl class="props">${items.map((i) => `<dt>${esc(i.label)}</dt><dd>${esc(i.value)}</dd>`).join("")}</dl>`;
const btn = (label, act, extra) => `<button data-act="${act}" ${extra || ""}>${esc(label)}</button>`;

function panelHtml(M) {
  const step = state.step, { W, D } = state, s = [];
  const doorBlock = (d, setAct, wAct, flipAct, delAct, where) => {
    s.push(props([{ label: "記号", value: M.labels[d.id] || "—" }, { label: "場所", value: where }, { label: "幅", value: `${mm(d.w)}mm` }, { label: "種類", value: STYLE_NAME[styleOf(d.style)] }]));
    s.push(seg(setAct, DOOR_STYLES.map((n) => ({ v: n, l: n })), STYLE_NAME[styleOf(d.style)]));
    s.push(seg(wAct, WIDTH_MM.map((w) => ({ v: String(w), l: w + "mm" })), String(d.w)));
    s.push(`<div class="row">${styleOf(d.style) === "hinge" ? btn("開く向きを変える", flipAct) : ""}${btn(delAct === "entDel" ? "この出入口を削除" : "このドアを削除", delAct)}</div>`);
  };
  if (step === 0) {
    s.push(`<div class="row"><label class="fld">幅（mm）<input id="inW" type="number" inputmode="numeric" value="${W}" placeholder="例：12000"></label><label class="fld">奥行（mm）<input id="inD" type="number" inputmode="numeric" value="${D}" placeholder="例：8000"></label></div>`);
    s.push(`<div id="dimInfo">${props([{ label: "広さ", value: `${area({ x0: 0, y0: 0, x1: W, y1: D })}㎡（${(W / 1000).toFixed(1)}m × ${(D / 1000).toFixed(1)}m）` }])}</div>`);
    s.push(`<p class="sub">3,000〜40,000mm。右下の青い丸のドラッグでも変えられます（100mm刻み）。</p>`);
  }
  if (step === 1) {
    if (ui.note) s.push(`<div class="callout">${esc(ui.note)}</div>`);
    if (M.selRoom) {
      const r = M.selRoom, cur = state.names[r.id] || "";
      s.push(props([{ label: "部屋", value: M.nameOf(r) }, { label: "大きさ", value: `${((r.x1 - r.x0) / 1000).toFixed(1)}m × ${((r.y1 - r.y0) / 1000).toFixed(1)}m` }, { label: "広さ", value: `${area(r)}㎡` }]));
      s.push(`<div class="row">${ROOM_NAMES_PRESET.map((p) => `<button data-act="nameRoom" data-v="${p}" ${cur === p ? 'class="primary"' : ""}>${p}</button>`).join("")}</div>`);
      s.push(`<div class="row"><label class="fld">ほかの名前<input id="customName" type="text" maxlength="12" placeholder="例：受付"></label><button data-act="nameCustom" style="align-self:end">付ける</button></div>`);
      s.push(`<div class="row">${btn("選択解除", "deselect")}</div>`);
    } else if (M.selBound) {
      const b = M.selBound;
      s.push(props([{ label: "境目", value: `${b.dir === "v" ? "縦" : "横"}・長さ ${mm(b.a1 - b.a0)}mm` }, { label: "区切り方", value: b.wall ? "壁あり" : "壁なし（区切り線だけ）" }]));
      s.push(seg("wall", [{ v: "壁あり", l: "壁あり" }, { v: "壁なし", l: "壁なし" }], b.wall ? "壁あり" : "壁なし"));
      s.push(`<p>${b.wall ? "ドラッグで位置を動かせます（どの部屋も1.5m以上を保ちます）。ドアは次のステップで付けます。" : "壁なしは、呼び名だけ分けた区画です。立体図では床の色だけが変わり、家具のすき間チェックでも壁として扱いません。ドアは付けられません。"}</p>`);
      s.push(`<div class="row">${btn("選択解除", "deselect")}</div>`);
    } else {
      const ps = proposals(state.count, W, D, "view", (t) => applyOps(t, state.ops));
      s.push(`<p>部屋の数</p><div class="row">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<button data-act="count" data-v="${n}" ${state.count === n ? 'class="primary"' : ""}>${n}</button>`).join("")}</div>`);
      if (ps.length > 1) s.push(`<p>配置の案（タップで切り替え）</p><div class="thumbs">${ps.map((p) => `<button data-act="plan" data-v="${p.key}" aria-pressed="${p.key === state.planKey}">${thumbSvg(p)}<span>${esc(p.label)}</span></button>`).join("")}</div>`);
      if (!fitsFloor(state.tree, W, D)) s.push(`<div class="callout warn">このフロアの広さでは、1.5m未満の部屋ができます。部屋の数を減らすか、外枠を広げてください。</div>`);
      if (state.count >= 2) s.push(`<p>向きを変える（部屋割りをそのまま回転・反転）</p><div class="row">${btn("90°回転", "op", 'data-v="R"')}${btn("左右反転", "op", 'data-v="X"')}${btn("上下反転", "op", 'data-v="Y"')}</div>`);
      s.push(`<p class="sub">部屋 ${M.L.rooms.length}室・壁で区切られた区画 ${M.nSpaces}つ。境目の青い丸をドラッグして位置を動かします。境目をタップすると壁の有無を切り替えられます。部屋をタップすると名前を付けられます。ドアは次のステップで付けます。</p>`);
    }
  }
  if (step === 2) {
    if (M.selEnt) doorBlock(M.selEnt, "entStyle", "entWidth", "entFlip", "entDel", SIDE_NAME[M.selEnt.side]);
    else if (M.selPDoor) doorBlock(M.selPDoor, "pdStyle", "pdWidth", "pdFlip", "pdDel", "部屋の間の壁");
    else if (M.selBound) { const len = M.selBound.a1 - M.selBound.a0;
      s.push(`<p>この壁（長さ ${mm(len)}mm）にドアを付けられます。</p><div class="row"><button data-act="addPDoor" ${len < 900 ? "disabled" : ""}>＋ ドアを付ける</button>${btn("選択解除", "deselect")}</div>`); }
    else s.push(`<p>${esc(`出入口 ${state.ents.length}か所・室内ドア ${state.pdoors.length}枚。` + (state.ents.length ? "" : "外壁（青い帯）をタップして出入口を置きます。") + (M.L.bounds.some((b) => b.wall) ? "内側の壁（青い帯）をタップするとドアを付けられます。" : ""))}</p>`);
  }
  if (step === 3) {
    s.push(`<label class="fld">${esc(M.target ? `家具を追加（${M.nameOf(M.target)}へ）` : "家具を追加")}<select data-change="addItem"><option value="">＋ 家具を選ぶ</option>${Object.keys(T).map((k) => `<option value="${k}">${esc(T[k].name)}</option>`).join("")}</select></label>`);
    if (M.selItem) { const t = T[M.selItem.type];
      s.push(props([{ label: "選択中", value: t.name }, { label: "大きさ", value: `${mm(t.w)}×${mm(t.d)}mm` }, { label: "部屋", value: M.nameOf(M.itemRoom) }]));
      s.push(`<div class="row">${btn("回転", "itemRot")}${btn("複製", "itemDup")}${btn("削除", "itemDel")}${btn("選択解除", "deselect")}</div>`); }
  }
  return s.join("");
}
function navHtml() {
  const step = state.step;
  return `<div class="row">${btn("戻る", "go", `data-v="${step - 1}" ${step === 0 ? "disabled" : ""}`)}<button class="primary" data-act="go" data-v="${step + 1}">${step === 3 ? "完成を見る" : "次へ"}</button></div>`;
}
function checksHtml(M) {
  const rows = M.warns.map((w, i) => `<tr><td>${esc(w.t)}</td><td class="r"><button class="small" data-act="viewWarn" data-v="${w.ids[0]}">見る</button></td></tr>`).join("");
  return `<h2>配置チェック <span class="sub">数値は目安です</span></h2>`
    + props(Object.entries(M.seats).map(([n, c]) => ({ label: n, value: `${c}席` })).concat([{ label: "家具", value: `${state.items.length}点` }]))
    + (M.warns.length ? `<div class="tblwrap"><table class="t"><thead><tr><th>気になる配置</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="callout ok">気になる配置は見つかりませんでした（目安の範囲内です）。</div>`);
}
function doneHtml(M) {
  const { W, D } = state, T4 = buildTables(M);
  return `<h2>完成</h2>` + props(T4.summaryShown) + `<div class="tblwrap"><table class="t"><thead><tr><th>部屋</th><th class="r">広さ</th><th>大きさ</th><th class="r">席</th></tr></thead><tbody>${M.L.rooms.map((r) => `<tr><td>${esc(M.nameOf(r))}</td><td class="r">${area(r)}㎡</td><td>${((r.x1 - r.x0) / 1000).toFixed(1)}×${((r.y1 - r.y0) / 1000).toFixed(1)}m</td><td class="r">${M.roomSeat(r)}</td></tr>`).join("")}</tbody></table></div>`
    + `<div class="row">${btn("戻る", "go", 'data-v="3"')}${btn("最初のステップへ", "go", 'data-v="0"')}</div>`;
}
function exportHtml(M) {
  const code = encodeFloor(M.W, M.D, state.tree, M.L.rooms, M.L.rooms.map((r) => M.nameOf(r)), M.L.rooms.map((r) => M.roomSeat(r)), state.ents, state.pdoors, state.items);
  return `<h2>書き出し</h2><p class="sub">PDF は「印刷」画面で保存先に『PDFとして保存』を選びます（A4横・3ページ：平面図／立体図／一覧）。</p>`
    + `<div class="row"><button class="primary" data-act="xlsx">Excel（.xlsx）</button><button class="primary" data-act="pdf">PDF（印刷）</button><button data-act="planPng">平面図 PNG</button><button data-act="planSvg">平面図 SVG</button><button data-act="isoSvg">立体図 SVG</button><button data-act="saveJson">プロジェクト保存（.json）</button></div>`
    + `<p class="sub" style="margin-top:12px">書き出しコード（FUKANZU1:）。ページ版・Pythonの書き出しスクリプトと共通です。</p><textarea id="codeOut" readonly rows="4">${esc(code)}</textarea><div class="row" style="margin-top:6px">${btn("コードをコピー", "copyCode")}</div>`;
}

/* ===== 15. 画面全体の再描画 ===== */
function measure() {
  const pb = $("planBox"), ib = $("isoBox");
  if (pb && pb.clientWidth) ui.planPx = pb.clientWidth;
  if (ib && ib.clientWidth) ui.isoPx = ib.clientWidth;
}
function renderPlanOnly(M) {
  const svg = $("plan");
  ui.vb = currentVb(M); ui.u = ui.vb[2] / Math.max(200, ui.planPx);
  svg.setAttribute("viewBox", ui.vb.join(" "));
  svg.innerHTML = planEditorSvg(M);
}
function render() {
  measure();
  const M = derive(), step = state.step;
  $("stepper").innerHTML = STEPS.map((s, i) => `<button data-act="go" data-v="${i}" ${i === step ? 'aria-current="step"' : ""} class="${i < step ? "done" : ""}"><span class="n">${i < 4 ? i + 1 : "✓"}</span>${esc(s.n)}</button>`).join("");
  $("tip").textContent = STEPS[step].tip;
  $("secPlan").hidden = step >= 4;
  if (step < 4) {
    $("planH").textContent = `${step + 1}. ${STEPS[step].n}`;
    renderPlanOnly(M);
    $("focusRow").innerHTML = (step === 1 || step === 3) && M.ctxRoom ? `<div class="row" style="margin-top:8px">${btn(ui.focus ? "全体を表示" : "この部屋を拡大", "focus")}</div>` : "";
    $("panel").innerHTML = panelHtml(M);
    $("nav").innerHTML = navHtml();
  }
  $("secChecks").hidden = !(step === 3 && state.items.length);
  if (!$("secChecks").hidden) $("secChecks").innerHTML = checksHtml(M);
  $("secIso").hidden = step !== 4;
  if (step === 4) { $("isoBox").innerHTML = isoSvg(M, { widthPx: Math.max(200, ui.isoPx) }).svg; measure(); }
  $("secDone").hidden = step !== 4;
  $("secExport").hidden = step !== 4;
  if (step === 4) { $("secDone").innerHTML = doneHtml(M); $("secExport").innerHTML = exportHtml(M); }
  persistSoon();
}

/* ===== 16. 操作（ステップ画面のロジック。ページ版 App の関数をそのまま移したもの） ===== */
function goStep(s) { state.step = clamp(s, 0, 4); ui.sel = null; ui.focus = false; ui.note = ""; render(); }
function toW(cx, cy) { const svg = $("plan"), m = svg.getScreenCTM(); if (!m) return [0, 0]; const p = new DOMPoint(cx, cy).matrixTransform(m.inverse()); return [p.x, p.y]; }
const along = (s, x, y) => (s === "N" || s === "S" ? x : y);
function nearSide(x, y) {
  const { W, D } = state, tol = Math.max(500, 30 * ui.u), c = [];
  if (x >= 0 && x <= W) { c.push(["N", Math.abs(y)]); c.push(["S", Math.abs(y - D)]); }
  if (y >= 0 && y <= D) { c.push(["W", Math.abs(x)]); c.push(["E", Math.abs(x - W)]); }
  c.sort((a, b) => a[1] - b[1]);
  return c.length && c[0][1] <= tol ? c[0][0] : null;
}
// 部屋割りの案を適用（名前は順番どおりに引き継ぐ）
function applyPlan(n, key) {
  ui.gen += 1;
  const { W, D } = state, ps = proposals(n, W, D, "g" + ui.gen + "_", (t) => applyOps(t, state.ops));
  const p = ps.find((q) => q.key === key) || ps[0];
  const oldNames = leavesOf(state.tree).map((l) => state.names[l.id] || ""), nn = {};
  leavesOf(p.tree).forEach((l, i) => { const old = oldNames[i] || "", v = p.preset[l.id] || (old !== "廊下" ? old : ""); if (v) nn[l.id] = v; });
  state.tree = p.tree; state.names = nn; state.count = n; state.planKey = p.key; ui.sel = null; ui.focus = false;
  if (state.pdoors.length) { ui.note = `部屋割りを変えたので、室内ドア${state.pdoors.length}枚を外しました。`; state.pdoors = []; } else ui.note = "";
  render();
}
function setWall(b, wall) {
  state.tree = mapNode(state.tree, b.id, (s) => ({ ...s, wall }));
  const gone = state.pdoors.filter((d) => d.part === b.id);
  if (!wall && gone.length) { state.pdoors = state.pdoors.filter((d) => d.part !== b.id); ui.note = `壁なしにしたので、この境目のドア${gone.length}枚を外しました。`; } else ui.note = "";
  render();
}
function doOp(op) {
  const { W, D } = state, L = layoutTree(state.tree, W, D);
  const nt = op === "R" ? rotTree(state.tree) : flipTree(state.tree, op === "X" ? "x" : "y");
  if (!fitsFloor(nt, W, D)) { ui.note = "この向きにすると1.5m未満の部屋ができるので、回転しませんでした。"; render(); return; }
  const nl = layoutTree(nt, W, D), r = xformDoors(state.pdoors, L.bounds, nl.bounds, op);
  const cl = (bs) => bs.filter((b) => Math.abs(b.at - b.want) > 25).length, msg = [];
  if (r.dropped) msg.push(`室内ドア${r.dropped}枚を外しました（置ける長さがなくなったため）`);
  if (cl(nl.bounds) > cl(L.bounds)) msg.push("部屋が1.5m未満にならないよう、境目を少し調整しました");
  state.tree = nt; state.pdoors = r.doors; state.ops = pushOp(state.ops, op); ui.sel = null; ui.focus = false;
  ui.note = msg.length ? msg.join("。") + "。" : "";
  render();
}
function setDims(w, d, which) { // 外枠の数値入力
  const n = Math.round(Number(which === "w" ? w : d));
  if (n >= 3000 && n <= 40000) { if (which === "w") state.W = n; else state.D = n; return true; } return false;
}
function addPDoor(M) {
  const b = M.selBound; if (!b || !b.wall) return; const w = 800, len = b.a1 - b.a0; if (len < w + 100) return;
  const d = { id: nid("d"), part: b.id, pos: snapN((len - w) / 2, 50), w, flip: false, style: "hinge" };
  state.pdoors.push(d); ui.sel = { t: "pdoor", id: d.id }; render();
}
function nameRoom(M, n) { if (!M.selRoom || !String(n).trim()) return; state.names = { ...state.names, [M.selRoom.id]: String(n).trim().slice(0, 12) }; render(); }
function addItem(M, type) {
  if (!M.target || !T[type]) return; const t = T[type], n = innerOf(M.target, M.W, M.D, M.L.bounds);
  const obs = state.items.map(fp).concat(M.doors.filter((g) => g.style === "hinge").map(swingArea), M.doors.filter((g) => g.style === "slide").map((g) => frontZone(g, 600)));
  const [x, y] = freeSpot(n, t.w, t.d, obs), it = { id: nid("i"), type, x, y, rot: 0 };
  state.items.push(it); ui.sel = { t: "item", id: it.id }; render();
}
function actItem(M, a) {
  const s = M.selItem; if (!s) return;
  if (a === "rot") { const f = fp(s), cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2, nIt = { ...s, rot: (s.rot + 90) % 360 }, g = fp(nIt);
    nIt.x = Math.round((cx - (g.x1 - g.x0) / 2) / 10) * 10; nIt.y = Math.round((cy - (g.y1 - g.y0) / 2) / 10) * 10; state.items = state.items.map((i) => (i.id === s.id ? nIt : i)); }
  else if (a === "dup") { const nIt = { ...s, id: nid("i"), x: s.x + 300, y: s.y + 300 }; state.items.push(nIt); ui.sel = { t: "item", id: nIt.id }; }
  else if (a === "del") { state.items = state.items.filter((i) => i.id !== s.id); ui.sel = null; }
  render();
}
const patch = (list, id, p) => list.map((q) => (q.id === id ? { ...q, ...p } : q));

/* ---- 平面図上のポインタ操作（タップ選択・ドラッグ） ---- */
function onDown(e) {
  const M = derive(), step = state.step, { W, D } = state;
  const el = e.target.closest("[data-k]"), k = el ? el.getAttribute("data-k") || "" : "", [t, id] = k.split(":");
  const [x, y] = toW(e.clientX, e.clientY);
  const start = (d) => { ui.drag = d; ui.frozen = ui.vb.slice(); try { $("plan").setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); };
  const L = M.L;
  if (step === 0) { if (t === "corner") start({ t: "corner" }); return; }
  if (step === 2) {
    ui.note = "";
    if (t === "pdoor") { const d = state.pdoors.find((q) => q.id === id), b = d && L.bounds.find((q) => q.id === d.part); if (!d || !b) return; ui.sel = { t: "pdoor", id }; start({ t: "pdoor", id, off: (b.dir === "v" ? y : x) - b.a0 - clamp(d.pos, 0, b.a1 - b.a0 - d.w) }); render(); return; }
    if (t === "bound") { ui.sel = { t: "bound", id }; render(); return; }
    if (t === "ent") { const en = state.ents.find((q) => q.id === id); if (!en) return; ui.sel = { t: "ent", id }; start({ t: "ent", id, off: along(en.side, x, y) - clamp(en.pos, 0, sideLen(en.side, W, D) - en.w) }); render(); return; }
    const s = nearSide(x, y);
    if (s) { const w = 900, len = sideLen(s, W, D); if (len < w + 100) return;
      const en = { id: nid("e"), side: s, pos: clamp(snapN(along(s, x, y) - w / 2, 50), 0, len - w), w, style: "hinge", flip: false };
      state.ents.push(en); ui.sel = { t: "ent", id: en.id }; start({ t: "ent", id: en.id, off: along(s, x, y) - en.pos }); render(); }
    else { ui.sel = null; render(); }
    return;
  }
  if (step === 1) {
    ui.note = "";
    if (t === "bound") { ui.sel = { t: "bound", id }; start({ t: "bound", id }); render(); return; }
    if (t === "room") { ui.sel = { t: "room", id }; render(); return; }
    ui.sel = null; render(); return;
  }
  if (step === 3) {
    if (t === "item") { const it = state.items.find((q) => q.id === id); if (!it) return; ui.sel = { t: "item", id }; start({ t: "item", id, dx: x - it.x, dy: y - it.y }); render(); return; }
    if (t === "room") { ui.sel = { t: "room", id }; render(); return; }
    ui.sel = null; render();
  }
}
function onMove(e) {
  const dg = ui.drag; if (!dg) return;
  const { W, D } = state, L = layoutTree(state.tree, W, D), [x, y] = toW(e.clientX, e.clientY);
  if (dg.t === "corner") { const nw = clamp(snapN(x, 100), 3000, 40000), nd = clamp(snapN(y, 100), 3000, 40000);
    if (nw !== W || nd !== D) { state.W = nw; state.D = nd; if ($("inW")) { $("inW").value = nw; $("inD").value = nd; } updateDimInfo(); } }
  else if (dg.t === "ent") state.ents = state.ents.map((en) => (en.id === dg.id ? { ...en, pos: clamp(snapN(along(en.side, x, y) - dg.off, 50), 0, sideLen(en.side, W, D) - en.w) } : en));
  else if (dg.t === "bound") { const b = L.bounds.find((q) => q.id === dg.id); if (!b) return; const nt = moveBound(state.tree, b, snapN(b.dir === "v" ? x : y, 50)); if (nt !== state.tree) state.tree = nt; }
  else if (dg.t === "pdoor") state.pdoors = state.pdoors.map((d) => { if (d.id !== dg.id) return d; const b = L.bounds.find((q) => q.id === d.part); if (!b) return d; return { ...d, pos: clamp(snapN((b.dir === "v" ? y : x) - b.a0 - dg.off, 50), 0, b.a1 - b.a0 - d.w) }; });
  else if (dg.t === "item") state.items = state.items.map((it) => { if (it.id !== dg.id) return it;
    const f0 = fp(it), fw = f0.x1 - f0.x0, fh = f0.y1 - f0.y0; let nx = snapN(x - dg.dx, 50), ny = snapN(y - dg.dy, 50);
    const r = roomAt(L.rooms, nx + fw / 2, ny + fh / 2);
    if (r) { const n = innerOf(r, W, D, L.bounds); if (Math.abs(nx - n.x0) < 150) nx = n.x0; if (Math.abs(nx + fw - n.x1) < 150) nx = n.x1 - fw; if (Math.abs(ny - n.y0) < 150) ny = n.y0; if (Math.abs(ny + fh - n.y1) < 150) ny = n.y1 - fh; }
    return nx === it.x && ny === it.y ? it : { ...it, x: nx, y: ny }; });
  renderPlanOnly(derive()); persistSoon();   // ドラッグ中は平面図だけ描き直す（パネルは離したときに更新）
}
function onUp() { if (!ui.drag) return; ui.drag = null; ui.frozen = null; render(); }
function updateDimInfo() { const el = $("dimInfo"); if (el) el.innerHTML = props([{ label: "広さ", value: `${area({ x0: 0, y0: 0, x1: state.W, y1: state.D })}㎡（${(state.W / 1000).toFixed(1)}m × ${(state.D / 1000).toFixed(1)}m）` }]); }

/* ---- クリック・変更のイベント（data-act / data-change で振り分け） ---- */
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]"); if (!el || el.disabled) return;
  const a = el.getAttribute("data-act"), v = el.getAttribute("data-v"), M = derive(), S = M.selEnt || M.selPDoor;
  switch (a) {
    case "go": goStep(Number(v)); break;
    case "deselect": ui.sel = null; render(); break;
    case "focus": ui.focus = !ui.focus; render(); break;
    case "count": applyPlan(Number(v), null); break;
    case "plan": applyPlan(state.count, v); break;
    case "op": doOp(v); break;
    case "wall": if (M.selBound) setWall(M.selBound, v === "壁あり"); break;
    case "nameRoom": nameRoom(M, v); break;
    case "nameCustom": { const i = $("customName"); if (i) nameRoom(M, i.value); break; }
    case "entStyle": if (M.selEnt) { state.ents = patch(state.ents, M.selEnt.id, { style: styleFrom(v) }); render(); } break;
    case "entWidth": if (M.selEnt) { const w = parseInt(v, 10); state.ents = state.ents.map((q) => (q.id === M.selEnt.id ? { ...q, w, pos: clamp(q.pos, 0, sideLen(q.side, state.W, state.D) - w) } : q)); render(); } break;
    case "entFlip": if (M.selEnt) { state.ents = patch(state.ents, M.selEnt.id, { flip: !M.selEnt.flip }); render(); } break;
    case "entDel": if (M.selEnt) { state.ents = state.ents.filter((q) => q.id !== M.selEnt.id); ui.sel = null; render(); } break;
    case "pdStyle": if (M.selPDoor) { state.pdoors = patch(state.pdoors, M.selPDoor.id, { style: styleFrom(v) }); render(); } break;
    case "pdWidth": if (M.selPDoor) { state.pdoors = patch(state.pdoors, M.selPDoor.id, { w: parseInt(v, 10) }); render(); } break;
    case "pdFlip": if (M.selPDoor) { state.pdoors = patch(state.pdoors, M.selPDoor.id, { flip: !M.selPDoor.flip }); render(); } break;
    case "pdDel": if (M.selPDoor) { state.pdoors = state.pdoors.filter((q) => q.id !== M.selPDoor.id); ui.sel = null; render(); } break;
    case "addPDoor": addPDoor(M); break;
    case "itemRot": actItem(M, "rot"); break;
    case "itemDup": actItem(M, "dup"); break;
    case "itemDel": actItem(M, "del"); break;
    case "viewWarn": ui.sel = { t: "item", id: v }; render(); break;
    case "xlsx": exportXlsx(); break;
    case "pdf": exportPdf(); break;
    case "planPng": exportPlanPng(); break;
    case "planSvg": exportPlanSvg(); break;
    case "isoSvg": exportIsoSvg(); break;
    case "saveJson": saveProjectJson(); break;
    case "copyCode": copyText($("codeOut").value); break;
    case "new": newProject(); break;
    case "loadJson": $("fileIn").click(); break;
    case "pasteToggle": $("pasteBox").hidden = !$("pasteBox").hidden; if (!$("pasteBox").hidden) $("pasteText").focus(); break;
    case "pasteLoad": loadFromText($("pasteText").value, "コード"); break;
  }
});
document.addEventListener("change", (e) => {
  const el = e.target;
  if (el.matches && el.matches('[data-change="addItem"]')) { if (el.value) addItem(derive(), el.value); }
});
document.addEventListener("input", (e) => { // 外枠の数値入力：入力中はパネルを作り直さない（フォーカスを保つ）
  if (e.target.id === "inW" || e.target.id === "inD") {
    setDims($("inW").value, $("inD").value, e.target.id === "inW" ? "w" : "d"); updateDimInfo();
    renderPlanOnly(derive()); persistSoon();
  }
});
document.addEventListener("DOMContentLoaded", () => {
  const svg = $("plan");
  svg.addEventListener("pointerdown", onDown); svg.addEventListener("pointermove", onMove);
  svg.addEventListener("pointerup", onUp); svg.addEventListener("pointercancel", onUp);
  $("fileIn").addEventListener("change", async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; loadFromText(await f.text(), f.name); });
  let lastW = 0;
  const ro = new ResizeObserver(() => { const w = $("planBox").clientWidth + 10000 * $("isoBox").clientWidth; if (w !== lastW) { lastW = w; if (!ui.drag) render(); } });
  ro.observe($("planBox")); ro.observe($("isoBox"));
  loadAutosave(); render();
});
