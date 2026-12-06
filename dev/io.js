/* ===== 17. 一覧データ（Excel と 印刷の両方で使う表） =====
   各表は {title, headers, rows, fmts, widths}。fmts: 'i'=整数(桁区切り) 'd'=小数1桁 null=文字。単位は見出しに入れる。 */
const todayStr = () => { const d = new Date(), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
function buildTables(M) {
  const { W, D, L } = M, items = state.items;
  const ents = M.doors.filter((g) => g.kind === "ent"), pds = M.doors.filter((g) => g.kind === "pdoor");
  const chairs = items.filter((i) => i.type === "chair").length, fa = (W * D / 1e6);
  const summaryShown = [
    { label: "フロア", value: `${(W / 1000).toFixed(1)}m × ${(D / 1000).toFixed(1)}m（${area({ x0: 0, y0: 0, x1: W, y1: D })}㎡）` },
    { label: "部屋", value: `${L.rooms.length}室` },
    { label: "壁で区切られた区画", value: M.nLines ? `${M.nSpaces}区画（区切り線だけの境目 ${M.nLines}本）` : `${M.nSpaces}区画` },
    { label: "出入口", value: styleTally(state.ents) },
    { label: "室内ドア", value: styleTally(state.pdoors) },
    { label: "家具", value: `${items.length}点（椅子 ${chairs}脚）` },
    { label: "要確認", value: M.warns.length ? `${M.warns.length}件（画面の「家具」ステップで確認できます）` : "なし" },
  ];
  const summary = { title: "概要", headers: ["項目", "値", "単位"], fmts: [null, null, null], widths: [24, 40, 8], rows: [
    ["作成日", todayStr(), ""], ["フロアの幅", W, "mm"], ["フロアの奥行", D, "mm"], ["フロアの面積", Math.round(fa * 10) / 10, "㎡"],
    ["部屋数", L.rooms.length, "室"], ["壁で区切られた区画", M.nSpaces, "区画"], ["壁なし（区切り線だけ）の境目", M.nLines, "本"],
    ["出入口", styleTally(state.ents), ""], ["室内ドア", styleTally(state.pdoors), ""], ["家具", items.length, "点"], ["うち椅子", chairs, "脚"], ["要確認（配置チェック）", M.warns.length, "件"],
  ] };
  summary.fmts = [null, "x", null]; // 値の列は行ごとに数値/文字が混在（数値セルは整数または小数で出す）
  const spaceNo = {}; let sn = 0;
  const rooms = { title: "部屋", headers: ["No", "部屋名", "広さ(㎡)", "幅(mm)", "奥行(mm)", "X0(mm)", "Y0(mm)", "X1(mm)", "Y1(mm)", "席数", "家具数", "区画No"], fmts: ["i", null, "d", "i", "i", "i", "i", "i", "i", "i", "i", "i"], widths: [6, 16, 10, 10, 10, 10, 10, 10, 10, 8, 8, 8],
    rows: L.rooms.map((r, i) => { const sid = M.space[r.id]; if (!spaceNo[sid]) spaceNo[sid] = ++sn;
      return [i + 1, M.nameOf(r), Math.round((r.x1 - r.x0) * (r.y1 - r.y0) / 1e5) / 10, r.x1 - r.x0, r.y1 - r.y0, r.x0, r.y0, r.x1, r.y1, M.roomSeat(r), items.filter((it) => M.roomOfItem(it) === r).length, spaceNo[sid]]; }) };
  const BASE = { N: 1, W: 1, S: -1, E: -1 };
  const doorsT = { title: "出入口・ドア", headers: ["記号", "種類", "開閉方式", "幅(mm)", "場所", "位置の基準", "位置(mm)", "開き方", "つながる部屋"], fmts: [null, null, null, "i", null, null, "i", null, null], widths: [8, 12, 12, 10, 34, 18, 10, 14, 28],
    rows: M.doors.map((g) => {
      if (g.kind === "ent") { const e = state.ents.find((q) => q.id === g.id), m = g.s0 + g.w / 2;
        const p = e.side === "N" ? [m, 10] : e.side === "S" ? [m, D - 10] : e.side === "W" ? [10, m] : [W - 10, m];
        return [M.labels[g.id], "出入口", STYLE_NAME[g.style], g.w, SIDE_NAME[e.side], e.side === "N" || e.side === "S" ? "左端から" : "上端から", Math.round(g.s0), g.style !== "hinge" ? "—" : g.sg === BASE[e.side] ? "内開き" : "外開き", "外部 ⇔ " + M.nameOf(roomAt(L.rooms, p[0], p[1]))]; }
      const b = L.bounds.find((q) => q.id === g.ref), m = g.s0 + g.w / 2;
      const pa = b.dir === "v" ? roomAt(L.rooms, b.at - 300, m) : roomAt(L.rooms, m, b.at - 300), pb = b.dir === "v" ? roomAt(L.rooms, b.at + 300, m) : roomAt(L.rooms, m, b.at + 300);
      const rel = `${M.nameOf(pa)} ⇔ ${M.nameOf(pb)}`, toward = g.dir === "v" ? (g.sg > 0 ? "東" : "西") : (g.sg > 0 ? "南" : "北");
      return [M.labels[g.id], "室内ドア", STYLE_NAME[g.style], g.w, "室内の壁", "壁の始点から", Math.round(g.s0 - b.a0), g.style !== "hinge" ? "—" : toward + "側へ開く", rel]; }) };
  const itemsT = { title: "家具", headers: ["No", "名称", "部屋", "幅(mm)", "奥行(mm)", "高さ(mm)", "回転(°)", "占有幅(mm)", "占有奥行(mm)", "X(mm)", "Y(mm)"], fmts: ["i", null, null, "i", "i", "i", "i", "i", "i", "i", "i"], widths: [6, 16, 16, 10, 10, 10, 9, 12, 12, 10, 10],
    rows: items.map((it, k) => { const t = T[it.type], f = fp(it); return [k + 1, t.name, M.nameOf(M.roomOfItem(it)), t.w, t.d, t.h, it.rot, f.x1 - f.x0, f.y1 - f.y0, Math.round(it.x) + 0, Math.round(it.y) + 0]; }) };
  return { summaryShown, summary, rooms, doors: doorsT, items: itemsT, all: [summary, rooms, doorsT, itemsT] };
}

/* ===== 18. Excel（.xlsx）をライブラリなしで作る =====
   XLSX は ZIP。無圧縮（stored）＋CRC32 で書く最小実装。文字は inlineStr、数値は数値セル。 */
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zipStore(files) { // files: [{name, data: Uint8Array}] → Uint8Array
  const enc = new TextEncoder(), chunks = [], cd = []; let off = 0;
  const u16 = (v) => [v & 255, (v >> 8) & 255], u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
  const dt = 0x0021, dd = 0x0021 | 0; // 1980-01-01 00:00（固定。再現性のため）
  for (const f of files) {
    const nm = enc.encode(f.name), crc = crc32(f.data), sz = f.data.length;
    const lh = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(dd), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(nm.length), ...u16(0)]);
    chunks.push(lh, nm, f.data);
    cd.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(dd), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(nm.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nm);
    off += lh.length + nm.length + sz;
  }
  let cdLen = 0; for (const c of cd) cdLen += c.length;
  const end = new Uint8Array([0x50, 0x4b, 5, 6, ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cdLen), ...u32(off), ...u16(0)]);
  const all = chunks.concat(cd, [end]); let n = 0; for (const c of all) n += c.length;
  const out = new Uint8Array(n); let p = 0; for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}
const xmlEsc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const colName = (i) => { let s = ""; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
function sheetXml(t) {
  const cell = (v, r, c, st) => { const ref = colName(c) + r; return typeof v === "number" && isFinite(v) ? `<c r="${ref}"${st ? ` s="${st}"` : ""}><v>${v}</v></c>` : `<c r="${ref}"${st ? ` s="${st}"` : ""} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`; };
  let rows = `<row r="1" ht="22" customHeight="1">${t.headers.map((h, c) => cell(h, 1, c, 1)).join("")}</row>`;
  t.rows.forEach((row, i) => { rows += `<row r="${i + 2}">${row.map((v, c) => { const f = t.fmts[c]; const st = typeof v === "number" ? (f === "d" || (f === "x" && !Number.isInteger(v)) ? 3 : 2) : 0; return cell(v, i + 2, c, st); }).join("")}</row>`; });
  const cols = t.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${colName(t.headers.length - 1)}${t.rows.length + 1}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${rows}</sheetData></worksheet>`;
}
function xlsxBytes(tables) {
  const enc = new TextEncoder(), X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const files = [
    { name: "[Content_Types].xml", s: `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${tables.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>` },
    { name: "_rels/.rels", s: `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", s: `${X}<workbook xmlns="${NS}" xmlns:r="${R}"><sheets>${tables.map((t, i) => `<sheet name="${xmlEsc(t.title)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", s: `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tables.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${tables.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", s: `${X}<styleSheet xmlns="${NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Yu Gothic"/></font><font><b/><sz val="11"/><name val="Yu Gothic"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3E8D2"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBBBBBB"/></left><right style="thin"><color rgb="FFBBBBBB"/></right><top style="thin"><color rgb="FFBBBBBB"/></top><bottom style="thin"><color rgb="FFBBBBBB"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
  ];
  tables.forEach((t, i) => files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, s: sheetXml(t) }));
  return zipStore(files.map((f) => ({ name: f.name, data: enc.encode(f.s) })));
}

/* ===== 19. 平面図（印刷・PNG・SVG用）：縮尺つき。1px=1mmの実寸座標系に、紙の mm 基準の太さ・文字サイズで描く ===== */
const arcParts = (g) => { const H = g.dir === "h" ? [g.s0, g.c] : [g.c, g.s0], Tp = g.dir === "h" ? [g.s0, g.c + g.sg * g.w] : [g.c + g.sg * g.w, g.s0], E = g.dir === "h" ? [g.s0 + g.w, g.c] : [g.c, g.s0 + g.w];
  const cr = (Tp[0] - H[0]) * (E[1] - H[1]) - (Tp[1] - H[1]) * (E[0] - H[0]); return { H, Tp, E, sweep: cr > 0 ? 1 : 0 }; };
const SCALES = [50, 60, 75, 100, 125, 150, 200, 250, 300, 400, 500, 600, 800, 1000, 1500, 2000];
const PLAN_BOX = { w: 277, h: 164, mx: 18, mt: 18, mb: 12 }; // 紙面の描画範囲(mm)と余白(mm)
function pickScale(W, D) { for (const s of SCALES) if (W / s + 2 * PLAN_BOX.mx <= PLAN_BOX.w && D / s + PLAN_BOX.mt + PLAN_BOX.mb <= PLAN_BOX.h) return s; return SCALES[SCALES.length - 1]; }
function planPrintSvg(M, o) {
  o = o || {}; const { W, D, L, doors, solids } = M, items = state.items, s = pickScale(W, D), u = s, fs = 3.3 * u, e = (x) => Math.round(x * 100) / 100;
  const vb = [-PLAN_BOX.mx * s, -PLAN_BOX.mt * s, W + 2 * PLAN_BOX.mx * s, D + (PLAN_BOX.mt + PLAN_BOX.mb) * s];
  const wmm = vb[2] / s, hmm = vb[3] / s, size = o.px ? `width="${o.px}" height="${Math.round(o.px * hmm / wmm)}"` : `width="${e(wmm)}mm" height="${e(hmm)}mm"`;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.map(e).join(" ")}" ${size} style="font-family:${FONT};overflow:visible">`];
  if (o.bg) out.push(`<rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="#fff"/>`);
  // 部屋の床 → 壁 → 壁なしの破線
  L.rooms.forEach((r) => out.push(`<rect x="${r.x0}" y="${r.y0}" width="${r.x1 - r.x0}" height="${r.y1 - r.y0}" fill="${roomColor(M.nameOf(r))}"/>`));
  for (const sd of solids) out.push(`<rect x="${sd.x0}" y="${sd.y0}" width="${sd.x1 - sd.x0}" height="${sd.y1 - sd.y0}" fill="${sd.k === "outer" ? "#4a3a2c" : "#7a6650"}"/>`);
  for (const b of L.bounds) if (!b.wall) { const [x1, y1, x2, y2] = b.dir === "v" ? [b.at, b.a0, b.at, b.a1] : [b.a0, b.at, b.a1, b.at];
    out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#5b7aa6" stroke-width="${0.5 * u}" stroke-dasharray="${2.4 * u} ${1.4 * u}"/>`); }
  // 家具
  for (const it of items) { const f = fp(it), t = T[it.type], rx = it.type !== "chair" ? 60 : Math.min(f.x1 - f.x0, f.y1 - f.y0) / 2;
    out.push(`<rect x="${f.x0}" y="${f.y0}" width="${f.x1 - f.x0}" height="${f.y1 - f.y0}" rx="${rx}" fill="${t.c}" stroke="#6b5a49" stroke-width="${0.3 * u}"/>`);
    if (t.s) { const w = f.x1 - f.x0, fz = Math.min(fs * 0.8, w / Math.max(1, Array.from(t.s).length) * 0.9);
      if (fz > fs * 0.35) out.push(`<text x="${(f.x0 + f.x1) / 2}" y="${(f.y0 + f.y1) / 2 + fz * 0.35}" font-size="${fz}" text-anchor="middle" fill="#3b3128">${esc(t.s)}</text>`); } }
  // ドア：開き戸=扉の線と開く弧 / 引き戸=壁に沿った扉板 / 自動ドア=左右のガラス扉とセンサー範囲（破線）
  for (const g of doors) {
    if (g.style === "hinge") { const { H, Tp, E, sweep } = arcParts(g);
      out.push(`<path d="M${Tp[0]} ${Tp[1]}A${g.w} ${g.w} 0 0 ${sweep} ${E[0]} ${E[1]}" fill="none" stroke="#c98d5a" stroke-width="${0.3 * u}" stroke-dasharray="${1.6 * u} ${0.9 * u}"/>`);
      out.push(`<line x1="${H[0]}" y1="${H[1]}" x2="${Tp[0]}" y2="${Tp[1]}" stroke="#a8683a" stroke-width="${0.54 * u}" stroke-linecap="round"/><line x1="${H[0]}" y1="${H[1]}" x2="${E[0]}" y2="${E[1]}" stroke="#a8683a" stroke-width="${0.2 * u}"/>`); continue; }
    if (g.style === "auto") { const z = frontZone(g, 900);
      out.push(`<rect x="${z.x0}" y="${z.y0}" width="${z.x1 - z.x0}" height="${z.y1 - z.y0}" fill="#8fc9e0" fill-opacity=".18" stroke="#4aa3c7" stroke-width="${0.25 * u}" stroke-dasharray="${1.6 * u} ${1.0 * u}"/>`); }
    const [fc, sc] = g.style === "auto" ? ["#b8dceb", "#2f7f9f"] : ["#e6e0d3", "#6b5a49"];
    for (const r of leafRects(g)) out.push(`<rect x="${r.x0}" y="${r.y0}" width="${r.x1 - r.x0}" height="${r.y1 - r.y0}" fill="${fc}" stroke="${sc}" stroke-width="${0.25 * u}"/>`);
  }
  // 部屋名・広さ
  for (const r of L.rooms) { const n = M.nameOf(r), cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2, fz = Math.min(fs * 1.25, Math.max(fs * 0.6, (r.x1 - r.x0) / Math.max(4, Array.from(n).length + 1) * 0.9));
    out.push(`<text x="${cx}" y="${cy - fz * 0.2}" font-size="${fz}" font-weight="bold" text-anchor="middle" fill="#2e2620" paint-order="stroke" stroke="#fff" stroke-opacity=".55" stroke-width="${0.8 * u}">${esc(n)}</text>`);
    out.push(`<text x="${cx}" y="${cy + fz * 1.1}" font-size="${fz * 0.72}" text-anchor="middle" fill="#2e2620">${area(r)}㎡　${((r.x1 - r.x0) / 1000).toFixed(1)}×${((r.y1 - r.y0) / 1000).toFixed(1)}m</text>`); }
  // ドア記号（E1/D1）
  for (const g of doors) { const mid = g.s0 + g.w / 2, sh = -g.sg * (g.thick / 2 + fs), cx = g.dir === "h" ? mid : g.c + sh, cy = g.dir === "h" ? g.c + sh : mid;
    out.push(`<circle cx="${cx}" cy="${cy}" r="${fs * 0.62}" fill="#fff" stroke="#3b2f25" stroke-width="${0.25 * u}"/><text x="${cx}" y="${cy + fs * 0.26}" font-size="${fs * 0.7}" font-weight="bold" text-anchor="middle" fill="#3b2f25">${M.labels[g.id]}</text>`); }
  // 寸法線（全体の幅・奥行）
  const q = 0.25 * u, off = OT + 8 * u, tk = 1.5 * u, ln = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#333" stroke-width="${q}"/>`;
  out.push(ln(0, -off, W, -off), ln(0, -off - tk, 0, -off + tk), ln(W, -off - tk, W, -off + tk));
  out.push(`<text x="${W / 2}" y="${-off - fs * 0.5}" font-size="${fs}" text-anchor="middle" fill="#222">${mm(W)} mm（${(W / 1000).toFixed(1)} m）</text>`);
  out.push(ln(-off, 0, -off, D), ln(-off - tk, 0, -off + tk, 0), ln(-off - tk, D, -off + tk, D));
  out.push(`<text transform="translate(${-off - fs * 0.5} ${D / 2}) rotate(-90)" font-size="${fs}" text-anchor="middle" fill="#222">${mm(D)} mm（${(D / 1000).toFixed(1)} m）</text>`);
  // 縮尺バー・凡例
  const nice = [10000, 5000, 2000, 1000, 500].find((v) => v <= W * 0.3) || 500, bx = 0, by = D + OT + 4 * u;
  out.push(`<rect x="${bx}" y="${by}" width="${nice / 2}" height="${1.2 * u}" fill="#222"/><rect x="${bx + nice / 2}" y="${by}" width="${nice / 2}" height="${1.2 * u}" fill="#fff" stroke="#222" stroke-width="${0.2 * u}"/>`);
  out.push(`<text x="${bx}" y="${by + 1.2 * u + fs * 1.05}" font-size="${fs * 0.85}" fill="#222">0</text><text x="${bx + nice}" y="${by + 1.2 * u + fs * 1.05}" font-size="${fs * 0.85}" text-anchor="end" fill="#222">${nice / 1000} m</text>`);
  out.push(`<text x="${bx + nice + 4 * u}" y="${by + 1.0 * u}" font-size="${fs * 0.85}" fill="#555">縮尺 1:${s}（A4横）　上が北　E=出入口 D=室内ドア　実線=壁 破線=壁なしの区切り</text>`);
  out.push("</svg>");
  return { svg: out.join(""), scale: s, wmm, hmm };
}

/* ===== 20. 印刷（PDF）：#print にA4横の3ページ分を組み立てて window.print() =====
   p.1 平面図（縮尺つき）／p.2 立体図／p.3 概要・部屋・出入口ドア・家具の表（長いときは自動で次のページへ）。 */
function tableHtml(t) {
  const fmt = (v, f) => typeof v !== "number" ? esc(v) : (v = Object.is(v, -0) ? 0 : v, f === "d" || (f === "x" && !Number.isInteger(v)) ? v.toFixed(1) : v.toLocaleString("ja-JP"));
  return `<div class="pt">${esc(t.title)}</div><table class="t"><thead><tr>${t.headers.map((h, c) => `<th class="${t.fmts[c] ? "r" : ""}">${esc(h)}</th>`).join("")}</tr></thead><tbody>${t.rows.length ? t.rows.map((r) => `<tr>${r.map((v, c) => `<td class="${typeof v === "number" ? "r" : ""}">${fmt(v, t.fmts[c])}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${t.headers.length}">（なし）</td></tr>`}</tbody></table>`;
}
function buildPrintView() {
  const M = derive(), T4 = buildTables(M), plan = planPrintSvg(M), iso = isoSvg(M, { widthPx: 1000, attrs: 'width="277mm" height="166mm"' });
  const head = (t) => `<div class="ph"><h1>${esc(t)}</h1><span>職場俯瞰図（簡易版）　フロア ${(state.W / 1000).toFixed(1)}m × ${(state.D / 1000).toFixed(1)}m　作成日 ${todayStr()}</span></div>`;
  $("print").innerHTML = `<section class="pg fixed">${head("平面図")}${plan.svg}</section><section class="pg fixed">${head("立体図")}${iso.svg}</section><section class="pg">${head("概要と一覧")}${T4.all.map(tableHtml).join("")}</section>`;
  return { scale: plan.scale };
}
function exportPdf() { buildPrintView(); toast("印刷画面が開きます。送信先で「PDFとして保存」を選んでください（A4横）。"); setTimeout(() => window.print(), 80); }

/* ===== 21. ダウンロード（Excel / PNG / SVG / プロジェクト） ===== */
const stamp = () => todayStr().replace(/-/g, "");
function downloadBlob(name, blob) { const a = document.createElement("a"), url = URL.createObjectURL(blob); a.href = url; a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500); }
function exportXlsx() { const bytes = xlsxBytes(buildTables(derive()).all); downloadBlob(`floor-${stamp()}.xlsx`, new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })); toast("Excelを書き出しました。"); }
function exportPlanSvg() { downloadBlob(`floor-plan-${stamp()}.svg`, new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + planPrintSvg(derive(), { bg: true }).svg], { type: "image/svg+xml" })); toast("平面図SVGを書き出しました。"); }
function exportIsoSvg() { downloadBlob(`floor-iso-${stamp()}.svg`, new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + isoSvg(derive(), { widthPx: 1000, fixedStroke: true }).svg], { type: "image/svg+xml" })); toast("立体図SVGを書き出しました。"); }
function planPngBlob(px) {
  return new Promise((res, rej) => { const svg = planPrintSvg(derive(), { bg: true, px }).svg, img = new Image();
    img.onload = () => { const c = document.createElement("canvas"); c.width = img.naturalWidth || px; c.height = img.naturalHeight || Math.round(px * 0.6); const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/png"); };
    img.onerror = () => rej(new Error("SVG画像を読み込めませんでした"));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); });
}
async function exportPlanPng() { try { downloadBlob(`floor-plan-${stamp()}.png`, await planPngBlob(2400)); toast("平面図PNGを書き出しました。"); } catch (e) { toast("PNGにできませんでした：" + e.message, true); } }
function saveProjectJson() { const o = { app: "fukanzu-floor-builder", version: 1, savedAt: new Date().toISOString(), state: Object.fromEntries(PERSIST.map((k) => [k, state[k]])) };
  downloadBlob(`floor-project-${stamp()}.json`, new Blob([JSON.stringify(o, null, 1)], { type: "application/json" })); toast("プロジェクトを保存しました（.json）。"); }

/* ===== 22. 読み込み：プロジェクトJSON / FUKANZU1: コード。入力は必ず検証してから state に入れる ===== */
function toast(msg, err) { const t = $("toast"); t.textContent = msg; t.className = err ? "err" : ""; t.style.display = "block"; clearTimeout(toast.h); toast.h = setTimeout(() => (t.style.display = "none"), err ? 6000 : 3200); }
function copyText(s) { const done = () => toast("コピーしました。"); if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(done, () => fallbackCopy(s)); else fallbackCopy(s); }
function fallbackCopy(s) { const t = $("codeOut") || document.createElement("textarea"); t.value = s; t.select(); try { document.execCommand("copy"); toast("コピーしました。"); } catch (_) { toast("コピーできませんでした。枠を長押しして全選択してください。", true); } }
function unb64Utf8(b) { const bin = atob(b.replace(/-/g, "+").replace(/_/g, "/")); const by = Uint8Array.from(bin, (c) => c.charCodeAt(0)); return new TextDecoder().decode(by); }
function decodeFloorCode(text) { // FUKANZU1:<base64 JSON>（生JSONも可）→ state の部品
  const i = text.indexOf("FUKANZU1:"); if (i < 0) throw new Error("FUKANZU1: で始まるコードが見つかりません");
  let body = text.slice(i + 9).replace(/\s+/g, ""), j;
  try { j = body.startsWith("{") ? JSON.parse(body) : JSON.parse(unb64Utf8(body + "=".repeat((4 - (body.length % 4)) % 4))); } catch (e) { throw new Error("コードを読み取れませんでした（途中で切れていませんか？）"); }
  let sc = 0, lc = 0;
  const go = (n, d) => { if (d > 24) throw new Error("木が深すぎます");
    if (Array.isArray(n)) { const id = "n" + sc++; if (n[0] !== "v" && n[0] !== "h") throw new Error("境目の向きが不正です"); return { k: "split", id, dir: n[0], r: clamp(Number(n[1]), 0.01, 0.99), wall: !!n[2], a: go(n[3], d + 1), b: go(n[4], d + 1) }; }
    return { k: "leaf", id: "L" + ++lc }; };
  const tree = go(j.t, 0), leaves = leavesOf(tree), names = {};
  (j.r || []).forEach((r, k) => { if (leaves[k] && typeof r[0] === "string" && r[0] && r[0] !== `部屋${k + 1}`) names[leaves[k].id] = r[0].slice(0, 12); });
  return { W: j.W, D: j.D, tree, count: leaves.length, ops: [], planKey: "",
    ents: (j.e || []).map((e) => ({ id: nid("e"), side: e[0], pos: e[1], w: e[2], style: e[3], flip: !!e[4] })),
    pdoors: (j.p || []).map((p) => ({ id: nid("d"), part: "n" + p[0], pos: p[1], w: p[2], style: p[3], flip: !!p[4] })),
    items: (j.i || []).map((i) => ({ id: nid("i"), type: i[0], x: i[1], y: i[2], rot: i[3] })), names };
}
const isNum = (v) => typeof v === "number" && isFinite(v);
function sanitizeState(o) { // 外から来たデータの検証・正規化。不正なら Error
  if (!o || typeof o !== "object") throw new Error("データの形が違います");
  const W = Math.round(Number(o.W)), D = Math.round(Number(o.D));
  if (!(W >= 3000 && W <= 40000 && D >= 3000 && D <= 40000)) throw new Error("フロアの寸法が範囲外です（3,000〜40,000mm）");
  const ids = new Set(), splits = new Set(); let nl = 0;
  const chk = (n, d) => { if (!n || d > 24 || typeof n.id !== "string" || ids.has(n.id)) throw new Error("部屋割りのデータが不正です"); ids.add(n.id);
    if (n.k === "leaf") { if (++nl > 64) throw new Error("部屋が多すぎます"); return { k: "leaf", id: n.id }; }
    if (n.k !== "split" || (n.dir !== "v" && n.dir !== "h") || !isNum(n.r)) throw new Error("部屋割りのデータが不正です");
    splits.add(n.id); return { k: "split", id: n.id, dir: n.dir, r: clamp(n.r, 0.01, 0.99), wall: !!n.wall, a: chk(n.a, d + 1), b: chk(n.b, d + 1) }; };
  const tree = chk(o.tree, 0), leafIds = new Set(leavesOf(tree).map((l) => l.id));
  const names = {}; for (const k of Object.keys(o.names || {})) if (leafIds.has(k) && typeof o.names[k] === "string") names[k] = o.names[k].slice(0, 12);
  const idOf = (v, p) => (typeof v === "string" && /^[\w-]+$/.test(v) ? v : nid(p));
  const ents = (o.ents || []).filter((e) => e && "NSWE".includes(e.side) && e.side.length === 1 && isNum(e.pos) && isNum(e.w) && e.w >= 300 && e.w <= 3000).map((e) => ({ id: idOf(e.id, "e"), side: e.side, pos: e.pos, w: e.w, style: styleOf(e.style), flip: !!e.flip }));
  const pdoors = (o.pdoors || []).filter((d) => d && splits.has(d.part) && isNum(d.pos) && isNum(d.w) && d.w >= 300 && d.w <= 3000).map((d) => ({ id: idOf(d.id, "d"), part: d.part, pos: d.pos, w: d.w, style: styleOf(d.style), flip: !!d.flip }));
  const items = (o.items || []).filter((i) => i && T[i.type] && isNum(i.x) && isNum(i.y) && [0, 90, 180, 270].includes(i.rot)).map((i) => ({ id: idOf(i.id, "i"), type: i.type, x: i.x, y: i.y, rot: i.rot }));
  return { step: Number.isInteger(o.step) ? clamp(o.step, 0, 4) : 0, W, D, tree, names, ents, pdoors, items, count: nl, ops: (o.ops || []).filter((x) => x === "R" || x === "X" || x === "Y"), planKey: typeof o.planKey === "string" ? o.planKey : "" };
}
function loadFromText(text, label) {
  try {
    const t = String(text).trim(); let s, fromCode = false;
    if (t.includes("FUKANZU1:")) { s = sanitizeState(decodeFloorCode(t)); fromCode = true; }
    else { const j = JSON.parse(t); s = sanitizeState(j && j.state ? j.state : j); }
    resetState(s); if (fromCode) state.step = 4;
    $("pasteBox").hidden = true; $("pasteText").value = ""; render(); toast(`${label} を読み込みました。`);
  } catch (e) { toast("読み込めませんでした：" + (e instanceof SyntaxError ? "JSON または FUKANZU1: のコードとして読めません" : e.message), true); }
}

/* ===== 23. 自動保存（localStorage）と「新規」 ===== */
let saveTimer = 0;
function persistSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(PERSIST.map((k) => [k, state[k]])))); } catch (_) { /* 容量不足・プライベートモードなどは黙って無視 */ } }, 300); }
function loadAutosave() { try { const raw = localStorage.getItem(STORE_KEY); if (raw) resetState(sanitizeState(JSON.parse(raw))); } catch (_) { try { localStorage.removeItem(STORE_KEY); } catch (__) {} } }
function newProject() { if (!confirm("今の内容を消して、最初からやり直しますか？\n（先に「プロジェクト保存」でファイルに残せます）")) return; clearTimeout(saveTimer); try { localStorage.removeItem(STORE_KEY); } catch (_) {} resetState(); render(); toast("新規にしました。"); }

// テスト・検証用に内部を公開
window.FloorBuilder = { state, ui, derive, render, buildTables, xlsxBytes, zipStore, crc32, planPrintSvg, isoSvg, buildPrintView, decodeFloorCode, sanitizeState, loadFromText, encodeFloor, applyPlan, doOp, planPngBlob, STEPS };
