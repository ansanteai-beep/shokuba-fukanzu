/* ここから core.js（TSXから型注釈を外しただけのロジック。画面の挙動はページ版と同じ） */
// ===== 3. 定数・家具カタログ =====
// 壁の厚み: 外壁 OT=150mm / 室内壁 PT=100mm、部屋の最小辺 MINR=1500mm
// T: 家具の種類（w=幅 d=奥行 h=高さ mm, c=平面図の色, block=通路を塞ぐ家具か, s=平面図の略称）
const OT = 150, PT = 100, MINR = 1500;
const T = {
    desk: {
        name: "事務机",
        w: 1000,
        d: 700,
        h: 720,
        c: "#e8c08a",
        block: true,
        s: "机"
    },
    chair: {
        name: "椅子",
        w: 500,
        d: 500,
        h: 880,
        c: "#7f9fd6",
        block: false,
        s: ""
    },
    table: {
        name: "会議テーブル",
        w: 1800,
        d: 900,
        h: 700,
        c: "#f1ede4",
        block: true,
        s: "テーブル"
    },
    shelf: {
        name: "書棚",
        w: 900,
        d: 400,
        h: 1350,
        c: "#c99560",
        block: true,
        s: "棚"
    },
    cabinet: {
        name: "キャビネット",
        w: 900,
        d: 400,
        h: 1050,
        c: "#dfe2e6",
        block: true,
        s: "収納"
    },
    whiteboard: {
        name: "ホワイトボード",
        w: 1800,
        d: 100,
        h: 1500,
        c: "#ffffff",
        block: true,
        s: ""
    },
    printer: {
        name: "複合機",
        w: 650,
        d: 700,
        h: 1000,
        c: "#e4e7eb",
        block: true,
        s: "複合機"
    }
};
const PRESETS = [
    "事務室",
    "会議室",
    "応接室",
    "給湯室",
    "倉庫",
    "廊下"
];
const ROOM_COLORS = {
    事務室: "#f3d6a4",
    会議室: "#cfe1f3",
    応接室: "#d5eacd",
    給湯室: "#cdeaea",
    倉庫: "#e2e2df",
    廊下: "#ede1cc"
};
const roomColor = (n)=>ROOM_COLORS[n] || "#f3e8d2";
const SIDE_NAME = {
    N: "北（上）の壁",
    S: "南（下）の壁",
    W: "西（左）の壁",
    E: "東（右）の壁"
};
// 画面のステップ（n=名前, tip=説明）
const STEPS = [
    {
        n: "外枠",
        tip: "フロアの幅と奥行（mm）を入れるか、右下の青い丸をドラッグします。"
    },
    {
        n: "部屋割り",
        tip: "部屋の数を選び、配置の案をタップします。向きは回転・反転で変えられます。境目（青い丸）はドラッグで動かし、タップすると壁あり／壁なしを切り替えられます。部屋をタップすると名前を付けられます。"
    },
    {
        n: "出入口・ドア",
        tip: "外壁（青い帯）をタップすると出入口、内側の壁をタップすると部屋のドアを置けます。開き戸・引き戸・自動ドアを選べて、ドラッグで壁に沿って動かせます。壁なしの境目にはドアは付けられません。"
    },
    {
        n: "家具",
        tip: "部屋をタップして家具を追加し、ドラッグで並べます。距離の色は、赤が600mm未満・黄が1,200mm未満・緑がそれ以上です。"
    },
    {
        n: "完成",
        tip: "できあがったフロアです。上のステップをタップすれば、どこからでも直せます。"
    }
];
const WIDTHS = [
    "800mm",
    "900mm",
    "1200mm",
    "1600mm"
];
const DOOR_STYLES = [
    "開き戸",
    "引き戸",
    "自動ドア"
];
const STYLE_NAME = {
    hinge: "開き戸",
    slide: "引き戸",
    auto: "自動ドア"
};
const styleOf = (s)=>s === "slide" || s === "auto" ? s : "hinge";
const styleFrom = (v)=>v === "引き戸" ? "slide" : v === "自動ドア" ? "auto" : "hinge";
function styleTally(list) {
    if (!list.length) return "0か所";
    const c = {};
    for (const x of list){
        const n = STYLE_NAME[styleOf(x.style)];
        c[n] = (c[n] || 0) + 1;
    }
    return `${list.length}か所（${Object.entries(c).map(([n, v])=>n + v).join("・")}）`;
}
// ===== 4. 小さな道具 =====
let seq = 0;
const nid = (p)=>p + ++seq + Date.now().toString(36).slice(-4);
const snapN = (v, s)=>Math.round(v / s) * s;
const clamp = (v, a, b)=>Math.max(a, Math.min(b, v));
const hit = (a, b)=>Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1;
const area = (r)=>((r.x1 - r.x0) * (r.y1 - r.y0) / 1e6).toFixed(1);
const mm = (v)=>Math.round(v).toLocaleString("ja-JP");
function shade(h, k) {
    const n = parseInt(h.slice(1), 16), f = (v)=>Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
    return "#" + (1 << 24 | f(n >> 16) << 16 | f(n >> 8 & 255) << 8 | f(n & 255)).toString(16).slice(1);
}
// ===== 5. 部屋割り＝分割の木（split tree）=====
// 葉=部屋 {k:'leaf',id} / 節=境目 {k:'split',id,dir:'v'|'h',r:0..1,wall:boolean,a,b}
// dir='v' は縦の境目（左右に分ける）、'h' は横の境目（上下に分ける）。r は親の矩形に対する位置の比率。
// 平面図・立体図・チェック・書き出しはすべて layoutTree() の結果（rooms/bounds）から作る。
// minExt: 部屋の最小辺（1.5m）を保つのに必要な長さ
function minExt(n, axis) {
    if (n.k === "leaf") return MINR;
    const a = minExt(n.a, axis), b = minExt(n.b, axis);
    return n.dir === axis ? a + b : Math.max(a, b);
}
function leavesOf(n) {
    return n.k === "leaf" ? [
        n
    ] : leavesOf(n.a).concat(leavesOf(n.b));
}
function layoutTree(root, W, D) {
    const rooms = [], bounds = [];
    const walk = (n, r)=>{
        if (n.k === "leaf") {
            rooms.push({
                id: n.id,
                ...r
            });
            return;
        }
        const v = n.dir === "v", s0 = v ? r.x0 : r.y0, s1 = v ? r.x1 : r.y1;
        let lo = s0 + minExt(n.a, n.dir), hi = s1 - minExt(n.b, n.dir);
        let at = s0 + (s1 - s0) * n.r;
        const want = at;
        if (hi >= lo) at = clamp(at, lo, hi);
        else {
            lo = at;
            hi = at;
        }
        at = clamp(Math.round(at), s0 + 1, s1 - 1);
        bounds.push({
            id: n.id,
            dir: n.dir,
            at,
            a0: v ? r.y0 : r.x0,
            a1: v ? r.y1 : r.x1,
            wall: n.wall,
            pr: r,
            lo,
            hi,
            want
        });
        walk(n.a, v ? {
            ...r,
            x1: at
        } : {
            ...r,
            y1: at
        });
        walk(n.b, v ? {
            ...r,
            x0: at
        } : {
            ...r,
            y0: at
        });
    };
    walk(root, {
        x0: 0,
        y0: 0,
        x1: W,
        y1: D
    });
    return {
        rooms,
        bounds
    };
}
function mapNode(n, id, f) {
    if (n.k === "leaf") return n;
    if (n.id === id) return f(n);
    const a = mapNode(n.a, id, f), b = mapNode(n.b, id, f);
    return a === n.a && b === n.b ? n : {
        ...n,
        a,
        b
    };
}
function moveBound(root, b, pos) {
    const at = clamp(pos, b.lo, b.hi), s0 = b.dir === "v" ? b.pr.x0 : b.pr.y0, s1 = b.dir === "v" ? b.pr.x1 : b.pr.y1;
    return mapNode(root, b.id, (s)=>({
            ...s,
            r: (at - s0) / (s1 - s0)
        }));
}
const fitsFloor = (t, W, D)=>minExt(t, "v") <= W && minExt(t, "h") <= D;
// ---- 向きの変更：床の外形はそのまま、部屋割りの木だけを回転・反転する ----
function flipTree(n, ax) {
    if (n.k === "leaf") return n;
    const a = flipTree(n.a, ax), b = flipTree(n.b, ax);
    return ax === "x" && n.dir === "v" || ax === "y" && n.dir === "h" ? {
        ...n,
        r: 1 - n.r,
        a: b,
        b: a
    } : {
        ...n,
        a,
        b
    };
}
// 時計回りに90°：縦の境目は横に（左→上）、横の境目は縦に（上→右）
function rotTree(n) {
    if (n.k === "leaf") return n;
    const a = rotTree(n.a), b = rotTree(n.b);
    return n.dir === "v" ? {
        ...n,
        dir: "h",
        a,
        b
    } : {
        ...n,
        dir: "v",
        r: 1 - n.r,
        a: b,
        b: a
    };
}
const applyOps = (t, ops)=>ops.reduce((acc, o)=>o === "R" ? rotTree(acc) : flipTree(acc, o === "X" ? "x" : "y"), t);
function pushOp(ops, op) {
    const n = ops.length;
    if (op !== "R") return n && ops[n - 1] === op ? ops.slice(0, -1) : ops.concat([
        op
    ]);
    return n >= 3 && ops[n - 1] === "R" && ops[n - 2] === "R" && ops[n - 3] === "R" ? ops.slice(0, -3) : ops.concat([
        "R"
    ]);
}
// 室内ドアを新しい部屋割りに合わせて動かす（位置は壁の長さに対する割合で引き継ぐ）。既知の制限：回転・反転でちょうつがい側の入れ替えは未対応（README参照）
function xformDoors(pd, oldB, newB, op) {
    const out = [];
    let dropped = 0;
    for (const d of pd){
        const ob = oldB.find((q)=>q.id === d.part), nb = newB.find((q)=>q.id === d.part);
        if (!ob || !nb || !nb.wall) {
            dropped++;
            continue;
        }
        const ol = ob.a1 - ob.a0, nl = nb.a1 - nb.a0;
        if (nl < d.w + 100) {
            dropped++;
            continue;
        }
        const rev = op === "X" ? ob.dir === "h" : ob.dir === "v", tog = op === "X" ? ob.dir === "v" : ob.dir === "h";
        const fr = (clamp(d.pos, 0, Math.max(0, ol - d.w)) + d.w / 2) / ol, f2 = rev ? 1 - fr : fr;
        out.push({
            ...d,
            pos: clamp(snapN(f2 * nl - d.w / 2, 50), 0, nl - d.w),
            flip: tog ? !d.flip : d.flip
        });
    }
    return {
        doors: out,
        dropped
    };
}
// 部屋数 n に対する配置の案（縦並び・2段・大部屋＋小部屋・中央廊下…）。入りきらない案は除く
function proposals(n, W, D, gen, xf) {
    let c = 0, lc = 0;
    const nn = ()=>gen + "n" + ++c;
    const lf = ()=>({
            k: "leaf",
            id: gen + "L" + ++lc
        });
    const chain = (ns, dir)=>ns.length === 1 ? ns[0] : {
            k: "split",
            id: nn(),
            dir,
            r: 1 / ns.length,
            wall: true,
            a: ns[0],
            b: chain(ns.slice(1), dir)
        };
    const many = (k)=>Array.from({
            length: k
        }, ()=>lf());
    const sp = (dir, r, a, b)=>({
            k: "split",
            id: nn(),
            dir,
            r,
            wall: true,
            a,
            b
        });
    const out = [];
    const add = (key, label, mk, preset)=>{
        c = 0;
        lc = 0;
        const t0 = mk(), ids = leavesOf(t0).map((l)=>l.id), pm = {};
        for (const k of Object.keys(preset || {}))pm[ids[Number(k)]] = preset[Number(k)];
        out.push({
            key,
            label,
            tree: xf ? xf(t0) : t0,
            preset: pm
        });
    };
    if (n <= 1) {
        add("one", "ひと部屋", ()=>lf());
        return out;
    }
    add("cols", "横に並べる", ()=>chain(many(n), "v"));
    if (n >= 3) add("rows2", "2段に分ける", ()=>{
        const t = Math.ceil(n / 2);
        return sp("h", .5, chain(many(t), "v"), chain(many(n - t), "v"));
    });
    if (n >= 3) add("bigR", "大部屋＋小部屋（右）", ()=>{
        const big = lf();
        return sp("v", .62, big, chain(many(n - 1), "h"));
    });
    if (n >= 3 && D >= 3 * 1800) {
        const top = Math.ceil((n - 1) / 2), bot = n - 1 - top, cor = 1800;
        add("corr", "中央に廊下", ()=>{
            const tA = chain(many(top), "v"), corr = lf(), bB = bot ? chain(many(bot), "v") : null;
            return bB ? sp("h", (D - cor) / 2 / D, tA, sp("h", cor / ((D + cor) / 2), corr, bB)) : sp("h", (D - cor) / D, tA, corr);
        }, {
            [top]: "廊下"
        });
    }
    if (n >= 3) add("bigB", "大部屋＋小部屋（下）", ()=>{
        const big = lf();
        return sp("h", .6, big, chain(many(n - 1), "v"));
    });
    if (n >= 5) add("grid3", "3段に分ける", ()=>{
        const a = Math.ceil(n / 3), b2 = Math.ceil((n - a) / 2), c2 = n - a - b2;
        return sp("h", 1 / 3, chain(many(a), "v"), sp("h", .5, chain(many(b2), "v"), chain(many(c2), "v")));
    });
    add("rows", "縦に重ねる", ()=>chain(many(n), "h"));
    const over = (p)=>Math.max(0, minExt(p.tree, "v") - W) + Math.max(0, minExt(p.tree, "h") - D);
    const good = out.filter((p)=>over(p) === 0);
    if (good.length) return good.slice(0, 4);
    return out.slice().sort((p, q)=>over(p) - over(q)).slice(0, 1);
}
// 壁（平面図・立体図・チェックの共通データ）。壁なしの境目からは作らない。ドアの開口部は壁から抜く
function solidsOf(W, D, bounds, doors) {
    const out = [];
    const pieces = (lo, hi, ref, mk, k)=>{
        const ops = doors.filter((g)=>g.ref === ref).map((g)=>[
                g.s0,
                g.s0 + g.w
            ]).sort((a, b)=>a[0] - b[0]);
        let cur = lo;
        for (const [a, b] of ops){
            if (a - cur > 1) out.push({
                ...mk(cur, a),
                k,
                id: ref
            });
            cur = Math.max(cur, b);
        }
        if (hi - cur > 1) out.push({
            ...mk(cur, hi),
            k,
            id: ref
        });
    };
    pieces(-OT, W + OT, "N", (a, b)=>({
            x0: a,
            x1: b,
            y0: -OT,
            y1: 0
        }), "outer");
    pieces(-OT, W + OT, "S", (a, b)=>({
            x0: a,
            x1: b,
            y0: D,
            y1: D + OT
        }), "outer");
    pieces(0, D, "W", (a, b)=>({
            x0: -OT,
            x1: 0,
            y0: a,
            y1: b
        }), "outer");
    pieces(0, D, "E", (a, b)=>({
            x0: W,
            x1: W + OT,
            y0: a,
            y1: b
        }), "outer");
    for (const s of bounds){
        if (!s.wall) continue;
        pieces(s.a0, s.a1, s.id, s.dir === "v" ? (a, b)=>({
                x0: s.at - PT / 2,
                x1: s.at + PT / 2,
                y0: a,
                y1: b
            }) : (a, b)=>({
                x0: a,
                x1: b,
                y0: s.at - PT / 2,
                y1: s.at + PT / 2
            }), "part");
    }
    return out;
}
// 部屋の辺が壁に接しているか / 壁の内側の矩形（家具を置ける範囲）
function wallSide(r, bounds, side) {
    const v = side === "x0" || side === "x1", c = r[side];
    return bounds.some((b)=>b.wall && b.dir === "v" === v && Math.abs(b.at - c) < 1 && b.a0 <= (v ? r.y0 : r.x0) + 1 && b.a1 >= (v ? r.y1 : r.x1) - 1);
}
function innerOf(r, W, D, bounds) {
    const t = PT / 2;
    return {
        x0: r.x0 + (r.x0 > 0 && wallSide(r, bounds, "x0") ? t : 0),
        y0: r.y0 + (r.y0 > 0 && wallSide(r, bounds, "y0") ? t : 0),
        x1: r.x1 - (r.x1 < W && wallSide(r, bounds, "x1") ? t : 0),
        y1: r.y1 - (r.y1 < D && wallSide(r, bounds, "y1") ? t : 0)
    };
}
// 壁なしでつながる部屋を同じ「区画」にまとめる（union-find）
function spacesOf(rooms, bounds) {
    const par = {};
    for (const r of rooms)par[r.id] = r.id;
    const f = (x)=>par[x] === x ? x : par[x] = f(par[x]);
    for (const b of bounds){
        if (b.wall) continue;
        const v = b.dir === "v";
        const A = rooms.filter((r)=>Math.abs((v ? r.x1 : r.y1) - b.at) < 1), B = rooms.filter((r)=>Math.abs((v ? r.x0 : r.y0) - b.at) < 1);
        for (const p of A)for (const q of B){
            const ov = Math.min(v ? p.y1 : p.x1, v ? q.y1 : q.x1, b.a1) - Math.max(v ? p.y0 : p.x0, v ? q.y0 : q.x0, b.a0);
            if (ov > 1) par[f(p.id)] = f(q.id);
        }
    }
    const out = {};
    for (const r of rooms)out[r.id] = f(r.id);
    return out;
}
function isoWallBoxes(solids) {
    return solids.map((s)=>({
            x0: s.x0,
            x1: s.x1,
            y0: s.y0,
            y1: s.y1,
            z0: 0,
            z1: 1000
        }));
}
const roomAt = (rooms, x, y)=>rooms.find((r)=>x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1) || null;
// ===== 6. ドア =====
// 出入口(ent)は外壁 N/S/W/E 上、室内ドア(pdoor)は壁ありの境目上。どちらも DoorG に正規化して扱う。
// sg=開く向き(+1/-1), style=hinge(開き戸)/slide(引き戸)/auto(自動ドア)
const sideLen = (s, W, D)=>s === "N" || s === "S" ? W : D;
function doorsOf(W, D, ents, pdoors, bounds) {
    const out = [];
    for (const e of ents){
        const len = sideLen(e.side, W, D);
        if (len < e.w + 100) continue;
        const pos = clamp(e.pos, 0, len - e.w);
        const g = e.side === "N" ? {
            dir: "h",
            c: 0,
            sg: 1
        } : e.side === "S" ? {
            dir: "h",
            c: D,
            sg: -1
        } : e.side === "W" ? {
            dir: "v",
            c: 0,
            sg: 1
        } : {
            dir: "v",
            c: W,
            sg: -1
        };
        out.push({
            id: e.id,
            kind: "ent",
            ref: e.side,
            dir: g.dir,
            c: g.c,
            s0: pos,
            w: e.w,
            sg: g.sg * (e.flip ? -1 : 1),
            style: styleOf(e.style),
            thick: OT
        });
    }
    for (const d of pdoors){
        const b = bounds.find((q)=>q.id === d.part);
        if (!b || !b.wall) continue;
        const len = b.a1 - b.a0;
        if (len < d.w + 100) continue;
        out.push({
            id: d.id,
            kind: "pdoor",
            ref: b.id,
            dir: b.dir === "v" ? "v" : "h",
            c: b.at,
            s0: b.a0 + clamp(d.pos, 0, len - d.w),
            w: d.w,
            sg: d.flip ? -1 : 1,
            style: styleOf(d.style),
            thick: PT
        });
    }
    return out;
}
const swingArea = (g)=>g.dir === "h" ? {
        x0: g.s0,
        x1: g.s0 + g.w,
        y0: g.sg > 0 ? g.c : g.c - g.w,
        y1: g.sg > 0 ? g.c + g.w : g.c
    } : {
        y0: g.s0,
        y1: g.s0 + g.w,
        x0: g.sg > 0 ? g.c : g.c - g.w,
        x1: g.sg > 0 ? g.c + g.w : g.c
    };
const frontZone = (g, depth)=>g.dir === "h" ? {
        x0: g.s0,
        x1: g.s0 + g.w,
        y0: g.sg > 0 ? g.c : g.c - depth,
        y1: g.sg > 0 ? g.c + depth : g.c
    } : {
        y0: g.s0,
        y1: g.s0 + g.w,
        x0: g.sg > 0 ? g.c : g.c - depth,
        x1: g.sg > 0 ? g.c + depth : g.c
    };
function arcPath(g) {
    const H = g.dir === "h" ? [
        g.s0,
        g.c
    ] : [
        g.c,
        g.s0
    ], Tp = g.dir === "h" ? [
        g.s0,
        g.c + g.sg * g.w
    ] : [
        g.c + g.sg * g.w,
        g.s0
    ], E = g.dir === "h" ? [
        g.s0 + g.w,
        g.c
    ] : [
        g.c,
        g.s0 + g.w
    ];
    const cr = (Tp[0] - H[0]) * (E[1] - H[1]) - (Tp[1] - H[1]) * (E[0] - H[0]);
    return `M${H[0]} ${H[1]}L${Tp[0]} ${Tp[1]}A${g.w} ${g.w} 0 0 ${cr > 0 ? 1 : 0} ${E[0]} ${E[1]}`;
}
function wallBand(g, a0, a1) {
    const t = Math.min(g.thick * 0.72, 90), lo = Math.min(a0, a1), hi = Math.max(a0, a1);
    return g.dir === "h" ? {
        x0: lo,
        x1: hi,
        y0: g.c - t / 2,
        y1: g.c + t / 2
    } : {
        y0: lo,
        y1: hi,
        x0: g.c - t / 2,
        x1: g.c + t / 2
    };
}
function leafRects(g) {
    if (g.style === "auto") {
        const pw = g.w * 0.42, gap = 50;
        return [
            wallBand(g, g.s0 + gap - pw, g.s0 + gap),
            wallBand(g, g.s0 + g.w - gap, g.s0 + g.w - gap + pw)
        ];
    }
    const pw = g.w * 0.85;
    return [
        wallBand(g, g.s0 - pw + 70, g.s0 + 70)
    ];
}
function doorIsoBoxes(g) {
    const t = Math.max(40, g.thick * 0.5), z1 = 850;
    const col = g.style === "auto" ? "#b8dceb" : g.style === "slide" ? "#d8d4cc" : "#c98d5a";
    const top = g.style === "auto" ? "#d7f0f7" : g.style === "slide" ? "#e8e4dc" : "#d6a06b";
    const box = (a0, a1)=>g.dir === "h" ? {
            x0: a0,
            x1: a1,
            y0: g.c - t / 2,
            y1: g.c + t / 2,
            z0: 0,
            z1,
            col,
            top
        } : {
            y0: a0,
            y1: a1,
            x0: g.c - t / 2,
            x1: g.c + t / 2,
            z0: 0,
            z1,
            col,
            top
        };
    if (g.style === "auto") {
        const m = g.s0 + g.w / 2;
        return [
            box(g.s0, m - 20),
            box(m + 20, g.s0 + g.w)
        ];
    }
    return [
        box(g.s0, g.s0 + g.w)
    ];
}
// ===== 7. 家具の形（平面の占有矩形・立体の直方体）=====
// 回転 rot は 0/90/180/270。u=幅方向 v=奥行方向（正面側が v 大）
function fp(it) {
    const t = T[it.type], sw = it.rot === 90 || it.rot === 270;
    return {
        x0: it.x,
        y0: it.y,
        x1: it.x + (sw ? t.d : t.w),
        y1: it.y + (sw ? t.w : t.d)
    };
}
function localBox(it, u0, u1, v0, v1) {
    const f = fp(it);
    if (it.rot === 0) return {
        x0: f.x0 + u0,
        x1: f.x0 + u1,
        y0: f.y0 + v0,
        y1: f.y0 + v1
    };
    if (it.rot === 90) return {
        x0: f.x1 - v1,
        x1: f.x1 - v0,
        y0: f.y0 + u0,
        y1: f.y0 + u1
    };
    if (it.rot === 180) return {
        x0: f.x1 - u1,
        x1: f.x1 - u0,
        y0: f.y1 - v1,
        y1: f.y1 - v0
    };
    return {
        x0: f.x0 + v0,
        x1: f.x0 + v1,
        y0: f.y1 - u1,
        y1: f.y1 - u0
    };
}
function itemBoxes(it) {
    const t = T[it.type], w = t.w, d = t.d, h = t.h, o = [];
    const B = (u0, u1, v0, v1, z0, z1, col, top)=>o.push({
            ...localBox(it, u0, u1, v0, v1),
            z0,
            z1,
            col,
            top
        });
    if (it.type === "desk") {
        B(30, w - 30, 40, d - 40, 0, 690, "#dcd6cc");
        B(0, w, 0, d, 690, 720, "#e9c28c");
        B(w / 2 - 270, w / 2 + 270, 60, 90, 720, 1060, "#3a4556");
    } else if (it.type === "chair") {
        B(w / 2 - 50, w / 2 + 50, d / 2 - 50, d / 2 + 50, 0, 380, "#5a6470");
        B(40, w - 40, 40, d - 90, 380, 450, "#6f8fcf");
        B(55, w - 55, d - 90, d, 380, 880, "#6f8fcf");
    } else if (it.type === "table") {
        B(70, 120, 40, d - 40, 0, h - 30, "#a8a299");
        B(w - 120, w - 70, 40, d - 40, 0, h - 30, "#a8a299");
        B(0, w, 0, d, h - 30, h, "#f4f1ea");
    } else if (it.type === "shelf") B(0, w, 0, d, 0, h, "#c99560", "#d8a874");
    else if (it.type === "cabinet") B(0, w, 0, d, 0, h, "#e1e4e8");
    else if (it.type === "whiteboard") {
        B(90, 150, 0, d, 0, 640, "#98a1ab");
        B(w - 150, w - 90, 0, d, 0, 640, "#98a1ab");
        B(0, w, 0, d, 640, h, "#ffffff");
    } else if (it.type === "printer") {
        B(0, w, 0, d, 0, 820, "#e5e8ec");
        B(40, w - 40, 50, d - 30, 820, 1000, "#f7f8f9");
    }
    return o;
}
// ===== 8. 配置チェック（目安）=====
// すき間 600mm未満=赤 / 1200mm未満=黄 / それ以上=緑。画面の『家具』ステップと配置チェックで使う（PDF/Excelには含めない）
function gapOf(a, b) {
    const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0), ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    if (oy >= 300) {
        const m = (Math.max(a.y0, b.y0) + Math.min(a.y1, b.y1)) / 2;
        if (b.x0 >= a.x1) return {
            g: b.x0 - a.x1,
            l: [
                a.x1,
                m,
                b.x0,
                m
            ],
            R: {
                x0: a.x1,
                x1: b.x0,
                y0: Math.max(a.y0, b.y0),
                y1: Math.min(a.y1, b.y1)
            }
        };
        if (a.x0 >= b.x1) return {
            g: a.x0 - b.x1,
            l: [
                b.x1,
                m,
                a.x0,
                m
            ],
            R: {
                x0: b.x1,
                x1: a.x0,
                y0: Math.max(a.y0, b.y0),
                y1: Math.min(a.y1, b.y1)
            }
        };
    }
    if (ox >= 300) {
        const m = (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2;
        if (b.y0 >= a.y1) return {
            g: b.y0 - a.y1,
            l: [
                m,
                a.y1,
                m,
                b.y0
            ],
            R: {
                y0: a.y1,
                y1: b.y0,
                x0: Math.max(a.x0, b.x0),
                x1: Math.min(a.x1, b.x1)
            }
        };
        if (a.y0 >= b.y1) return {
            g: a.y0 - b.y1,
            l: [
                m,
                b.y1,
                m,
                a.y0
            ],
            R: {
                y0: b.y1,
                y1: a.y0,
                x0: Math.max(a.x0, b.x0),
                x1: Math.min(a.x1, b.x1)
            }
        };
    }
    return null;
}
function near(a, obs, dir) {
    let best = null;
    for (const b of obs){
        if (dir === "L" || dir === "R") {
            const ov = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
            if (ov < 100) continue;
            const g = dir === "R" ? b.x0 - a.x1 : a.x0 - b.x1;
            if (g < 0) continue;
            if (!best || g < best.g) best = {
                g,
                b,
                mid: (Math.max(a.y0, b.y0) + Math.min(a.y1, b.y1)) / 2
            };
        } else {
            const ov = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
            if (ov < 100) continue;
            const g = dir === "D" ? b.y0 - a.y1 : a.y0 - b.y1;
            if (g < 0) continue;
            if (!best || g < best.g) best = {
                g,
                b,
                mid: (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2
            };
        }
    }
    return best;
}
function between(a, b, m, dir) {
    if (dir === "L") return {
        l: [
            b.x1,
            m,
            a.x0,
            m
        ],
        R: {
            x0: b.x1,
            x1: a.x0,
            y0: a.y0,
            y1: a.y1
        }
    };
    if (dir === "R") return {
        l: [
            a.x1,
            m,
            b.x0,
            m
        ],
        R: {
            x0: a.x1,
            x1: b.x0,
            y0: a.y0,
            y1: a.y1
        }
    };
    if (dir === "U") return {
        l: [
            m,
            b.y1,
            m,
            a.y0
        ],
        R: {
            x0: a.x0,
            x1: a.x1,
            y0: b.y1,
            y1: a.y0
        }
    };
    return {
        l: [
            m,
            a.y1,
            m,
            b.y0
        ],
        R: {
            x0: a.x0,
            x1: a.x1,
            y0: a.y1,
            y1: b.y0
        }
    };
}
function checks(items, rooms, nameOf, solids, doors, W, D, space) {
    const res = [], F = new Map(items.map((i)=>[
            i.id,
            fp(i)
        ]));
    const rmOf = (f)=>roomAt(rooms, (f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2);
    const rn = (f)=>nameOf(rmOf(f)), nm = (i)=>T[i.type].name;
    for (const it of items){
        const f = F.get(it.id);
        if (f.x0 < 0 || f.y0 < 0 || f.x1 > W || f.y1 > D) res.push({
            ids: [
                it.id
            ],
            t: `${nm(it)}がフロアの外にはみ出しています`
        });
        else if (solids.some((s)=>hit(f, s))) res.push({
            ids: [
                it.id
            ],
            t: `${rn(f)}：${nm(it)}が壁にかかっています`
        });
    }
    for(let i = 0; i < items.length; i++)for(let j = i + 1; j < items.length; j++){
        const a = F.get(items[i].id), b = F.get(items[j].id);
        if (hit(a, b)) res.push({
            ids: [
                items[i].id,
                items[j].id
            ],
            t: `${rn(a)}：${nm(items[i])}と${nm(items[j])}が重なっています`
        });
    }
    for (const g of doors){
        const label = g.kind === "ent" ? "出入口" : "ドア";
        if (g.style === "hinge") {
            const s = swingArea(g);
            for (const it of items){
                const f = F.get(it.id);
                if (hit(f, s)) res.push({
                    ids: [
                        it.id
                    ],
                    t: `${rn(f)}：${label}の開く範囲に${nm(it)}がかかっています`
                });
            }
        } else if (g.style === "slide") {
            const s = frontZone(g, 600);
            for (const it of items){
                const f = F.get(it.id);
                if (hit(f, s)) res.push({
                    ids: [
                        it.id
                    ],
                    t: `${rn(f)}：${label}の手前（約600mm）に${nm(it)}がかかっています`
                });
            }
        }
    }
    const blk = items.filter((i)=>T[i.type].block);
    for(let i = 0; i < blk.length; i++){
        const a = F.get(blk[i].id), ra = rmOf(a);
        if (!ra) continue;
        for(let j = i + 1; j < blk.length; j++){
            const b = F.get(blk[j].id), rb = rmOf(b);
            if (!rb || space[rb.id] !== space[ra.id]) continue;
            const g = gapOf(a, b);
            if (!g || g.g <= 0 || g.g >= 600) continue;
            if (items.some((o)=>o.id !== blk[i].id && o.id !== blk[j].id && hit(F.get(o.id), g.R))) continue;
            res.push({
                ids: [
                    blk[i].id,
                    blk[j].id
                ],
                l: g.l,
                t: `${rn(a)}：${nm(blk[i])}と${nm(blk[j])}のすき間が${mm(g.g)}mm（通るには狭い目安）`
            });
        }
        for (const dir of [
            "L",
            "R",
            "U",
            "D"
        ]){
            const q = near(a, solids, dir);
            if (!q || q.g <= 0 || q.g >= 600) continue;
            const s = between(a, q.b, q.mid, dir);
            if (items.some((o)=>o.id !== blk[i].id && hit(F.get(o.id), s.R))) continue;
            res.push({
                ids: [
                    blk[i].id
                ],
                l: s.l,
                t: `${rn(a)}：${nm(blk[i])}と壁のすき間が${mm(q.g)}mm（通るには狭い目安）`
            });
        }
    }
    return res;
}
// 家具を追加するときの空き位置を探す（部屋の中心から渦巻き状に）
function freeSpot(n, w, d, obs) {
    const cx = (n.x0 + n.x1) / 2, cy = (n.y0 + n.y1) / 2;
    for (const mg of [
        300,
        100,
        0
    ])for(let r = 0; r <= 9000; r += 200){
        const k = r ? Math.max(8, Math.round(r / 150)) : 1;
        for(let i = 0; i < k; i++){
            const t = i / k * 2 * Math.PI, x = snapN(cx + r * Math.cos(t) - w / 2, 50), y = snapN(cy + r * Math.sin(t) - d / 2, 50);
            if (x < n.x0 || y < n.y0 || x + w > n.x1 || y + d > n.y1) continue;
            if (!obs.some((o)=>hit({
                    x0: x - mg,
                    y0: y - mg,
                    x1: x + w + mg,
                    y1: y + d + mg
                }, o))) return [
                x,
                y
            ];
        }
    }
    return [
        clamp(snapN(cx - w / 2, 50), n.x0, n.x1 - w),
        clamp(snapN(cy - d / 2, 50), n.y0, n.y1 - d)
    ];
}
// ===== 9. 立体図（南東から見下ろす等角図）=====
// paint(): 直方体どうしの前後関係をトポロジカルソートして描画順を決める。視点は固定
const CX = Math.cos(Math.PI / 6), SY = 0.5;
const P = (x, y, z)=>[
        (x - y) * CX,
        (x + y) * SY - z
    ];
function paint(bs) {
    for (const b of bs){
        let h0 = 1e18, h1 = -1e18, a0 = 1e18, a1 = -1e18, c0 = 1e18, c1 = -1e18;
        for (const x of [
            b.x0,
            b.x1
        ])for (const y of [
            b.y0,
            b.y1
        ])for (const z of [
            b.z0,
            b.z1
        ]){
            const sx = (x - y) * CX, sy = (x + y) * SY - z, a = -SY * sx + CX * sy, c = SY * sx + CX * sy;
            if (sx < h0) h0 = sx;
            if (sx > h1) h1 = sx;
            if (a < a0) a0 = a;
            if (a > a1) a1 = a;
            if (c < c0) c0 = c;
            if (c > c1) c1 = c;
        }
        b.iv = [
            h0,
            h1,
            a0,
            a1,
            c0,
            c1
        ];
    }
    const n = bs.length, adj = Array.from({
        length: n
    }, ()=>[]), deg = new Int32Array(n), e = .5;
    const behind = (A, B)=>A.x1 <= B.x0 + e ? -1 : B.x1 <= A.x0 + e ? 1 : A.y1 <= B.y0 + e ? -1 : B.y1 <= A.y0 + e ? 1 : A.z1 <= B.z0 + e ? -1 : B.z1 <= A.z0 + e ? 1 : 0;
    for(let i = 0; i < n; i++){
        const p = bs[i].iv;
        for(let j = i + 1; j < n; j++){
            const q = bs[j].iv;
            if (p[0] >= q[1] - e || q[0] >= p[1] - e || p[2] >= q[3] - e || q[2] >= p[3] - e || p[4] >= q[5] - e || q[4] >= p[5] - e) continue;
            const r = behind(bs[i], bs[j]);
            if (r < 0) {
                adj[i].push(j);
                deg[j]++;
            } else if (r > 0) {
                adj[j].push(i);
                deg[i]++;
            }
        }
    }
    const key = (b)=>b.x0 + b.y0 + b.z0 * .5, ready = [], done = new Uint8Array(n), out = [];
    for(let i = 0; i < n; i++)if (!deg[i]) ready.push(i);
    while(out.length < n){
        if (!ready.length) {
            let best = -1;
            for(let i = 0; i < n; i++)if (!done[i] && (best < 0 || key(bs[i]) < key(bs[best]))) best = i;
            ready.push(best);
        }
        let bi = 0;
        for(let k = 1; k < ready.length; k++)if (key(bs[ready[k]]) < key(bs[ready[bi]])) bi = k;
        const i = ready.splice(bi, 1)[0];
        if (done[i]) continue;
        done[i] = 1;
        out.push(bs[i]);
        for (const j of adj[i])if (!done[j] && --deg[j] === 0) ready.push(j);
    }
    return out;
}
function buildIso(W, D, rooms, nameOf, solids, items, doors, bounds) {
    const polys = [];
    let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
    const pr = (x, y, z)=>{
        const p = P(x, y, z);
        bx0 = Math.min(bx0, p[0]);
        bx1 = Math.max(bx1, p[0]);
        by0 = Math.min(by0, p[1]);
        by1 = Math.max(by1, p[1]);
        return p;
    };
    const pts = (a)=>a.map((p)=>p[0].toFixed(0) + "," + p[1].toFixed(0)).join(" ");
    const pg = (a, fill)=>polys.push({
            pts: pts(a),
            fill
        });
    const box = (b)=>{
        const c = b.col, top = b.top || c, lf = b.lf || shade(c, -.07), rf = b.rf || shade(c, -.17);
        pg([
            pr(b.x0, b.y1, b.z0),
            pr(b.x1, b.y1, b.z0),
            pr(b.x1, b.y1, b.z1),
            pr(b.x0, b.y1, b.z1)
        ], lf);
        pg([
            pr(b.x1, b.y0, b.z0),
            pr(b.x1, b.y1, b.z0),
            pr(b.x1, b.y1, b.z1),
            pr(b.x1, b.y0, b.z1)
        ], rf);
        pg([
            pr(b.x0, b.y0, b.z1),
            pr(b.x1, b.y0, b.z1),
            pr(b.x1, b.y1, b.z1),
            pr(b.x0, b.y1, b.z1)
        ], top);
    };
    box({
        x0: -OT,
        x1: W + OT,
        y0: -OT,
        y1: D + OT,
        z0: -200,
        z1: 0,
        col: "#ead8c4",
        lf: "#e7a07f",
        rf: "#d4855f"
    });
    rooms.forEach((r, i)=>pg([
            pr(r.x0, r.y0, 0),
            pr(r.x1, r.y0, 0),
            pr(r.x1, r.y1, 0),
            pr(r.x0, r.y1, 0)
        ], shade(roomColor(nameOf(r)), i % 2 ? -.04 : .02)));
    for (const b of bounds)if (!b.wall) polys.push({
        pts: pts(b.dir === "v" ? [
            pr(b.at, b.a0, 0),
            pr(b.at, b.a1, 0)
        ] : [
            pr(b.a0, b.at, 0),
            pr(b.a1, b.at, 0)
        ]),
        fill: "none",
        line: true
    });
    const bs = isoWallBoxes(solids).map((s)=>({
            ...s,
            col: "#efe4d1",
            top: "#fdf9f1",
            rf: "#dfcfb5"
        }));
    for (const g of doors)bs.push(...doorIsoBoxes(g));
    for (const it of items)bs.push(...itemBoxes(it));
    for (const b of paint(bs))box(b);
    const labels = rooms.map((r)=>({
            id: r.id,
            p: P((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 0),
            t: nameOf(r)
        }));
    return {
        polys,
        labels,
        b: [
            bx0,
            by0,
            bx1,
            by1
        ]
    };
}
// ===== 10. FUKANZU1: コード（ページ版と共通の1行文字列）=====
// FUKANZU1:<base64(UTF-8 JSON)>  JSON = {v:1,W,D,t,e,p,i,r}（README参照）
function b64Utf8(s) {
    const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const q = encodeURIComponent(s), by = [];
    for(let i = 0; i < q.length; i++){
        if (q.charAt(i) === "%") {
            by.push(parseInt(q.slice(i + 1, i + 3), 16));
            i += 2;
        } else by.push(q.charCodeAt(i));
    }
    let o = "";
    for(let i = 0; i < by.length; i += 3){
        const a = by[i], b = i + 1 < by.length ? by[i + 1] : 0, c = i + 2 < by.length ? by[i + 2] : 0, n = a << 16 | b << 8 | c;
        o += A.charAt(n >> 18 & 63) + A.charAt(n >> 12 & 63) + (i + 1 < by.length ? A.charAt(n >> 6 & 63) : "=") + (i + 2 < by.length ? A.charAt(n & 63) : "=");
    }
    return o;
}
function encodeFloor(W, D, tree, rooms, rname, seats, ents, pdoors, items) {
    const idx = {};
    let c = 0;
    const enc = (n)=>{
        if (n.k === "leaf") return 0;
        idx[n.id] = c++;
        const a = enc(n.a), b = enc(n.b);
        return [
            n.dir,
            Math.round(n.r * 1e6) / 1e6,
            n.wall ? 1 : 0,
            a,
            b
        ];
    };
    const t = enc(tree);
    const data = {
        v: 1,
        W: Math.round(W),
        D: Math.round(D),
        t,
        e: ents.map((e)=>[
                e.side,
                Math.round(e.pos),
                e.w,
                styleOf(e.style),
                e.flip ? 1 : 0
            ]),
        p: pdoors.filter((d)=>idx[d.part] !== undefined).map((d)=>[
                idx[d.part],
                Math.round(d.pos),
                d.w,
                styleOf(d.style),
                d.flip ? 1 : 0
            ]),
        i: items.map((it)=>[
                it.type,
                Math.round(it.x),
                Math.round(it.y),
                it.rot
            ]),
        r: rooms.map((r, k)=>[
                rname[k],
                Math.round(r.x0),
                Math.round(r.y0),
                Math.round(r.x1),
                Math.round(r.y1),
                seats[k]
            ])
    };
    return "FUKANZU1:" + b64Utf8(JSON.stringify(data));
}

/* ここまで core.js */
