// TSXのロジック部分（型と定数〜書き出しコード）から型注釈を外して core.js を作る（一度きりの変換）
import fs from "node:fs"; import m from "node:module";
const s = fs.readFileSync("../src/floor-builder.canvas.tsx", "utf8").split("\n");
const a = s.findIndex(l => l.startsWith("// ===== 型と定数")), b = s.findIndex(l => l.startsWith("export default function App"));
let out = m.stripTypeScriptTypes(s.slice(a, b).join("\n"), { mode: "transform" });
const marks = [
 [/^const OT = /m, "// ===== 3. 定数・家具カタログ =====\n// 壁の厚み: 外壁 OT=150mm / 室内壁 PT=100mm、部屋の最小辺 MINR=1500mm\n// T: 家具の種類（w=幅 d=奥行 h=高さ mm, c=平面図の色, block=通路を塞ぐ家具か, s=平面図の略称）"],
 [/^const STEPS = /m, "// 画面のステップ（n=名前, tip=説明）"],
 [/^let seq = 0/m, "// ===== 4. 小さな道具 ====="],
 [/^function minExt/m, "// ===== 5. 部屋割り＝分割の木（split tree）=====\n// 葉=部屋 {k:'leaf',id} / 節=境目 {k:'split',id,dir:'v'|'h',r:0..1,wall:boolean,a,b}\n// dir='v' は縦の境目（左右に分ける）、'h' は横の境目（上下に分ける）。r は親の矩形に対する位置の比率。\n// 平面図・立体図・チェック・書き出しはすべて layoutTree() の結果（rooms/bounds）から作る。\n// minExt: 部屋の最小辺（1.5m）を保つのに必要な長さ"],
 [/^function flipTree/m, "// ---- 向きの変更：床の外形はそのまま、部屋割りの木だけを回転・反転する ----"],
 [/^function rotTree/m, "// 時計回りに90°：縦の境目は横に（左→上）、横の境目は縦に（上→右）"],
 [/^function xformDoors/m, "// 室内ドアを新しい部屋割りに合わせて動かす（位置は壁の長さに対する割合で引き継ぐ）。既知の制限：回転・反転でちょうつがい側の入れ替えは未対応（README参照）"],
 [/^function proposals/m, "// 部屋数 n に対する配置の案（縦並び・2段・大部屋＋小部屋・中央廊下…）。入りきらない案は除く"],
 [/^function solidsOf/m, "// 壁（平面図・立体図・チェックの共通データ）。壁なしの境目からは作らない。ドアの開口部は壁から抜く"],
 [/^function wallSide/m, "// 部屋の辺が壁に接しているか / 壁の内側の矩形（家具を置ける範囲）"],
 [/^function spacesOf/m, "// 壁なしでつながる部屋を同じ「区画」にまとめる（union-find）"],
 [/^const sideLen/m, "// ===== 6. ドア =====\n// 出入口(ent)は外壁 N/S/W/E 上、室内ドア(pdoor)は壁ありの境目上。どちらも DoorG に正規化して扱う。\n// sg=開く向き(+1/-1), style=hinge(開き戸)/slide(引き戸)/auto(自動ドア)"],
 [/^function fp\(/m, "// ===== 7. 家具の形（平面の占有矩形・立体の直方体）=====\n// 回転 rot は 0/90/180/270。u=幅方向 v=奥行方向（正面側が v 大）"],
 [/^function gapOf/m, "// ===== 8. 配置チェック（目安）=====\n// すき間 600mm未満=赤 / 1200mm未満=黄 / それ以上=緑。画面の『家具』ステップと配置チェックで使う（PDF/Excelには含めない）"],
 [/^function freeSpot/m, "// 家具を追加するときの空き位置を探す（部屋の中心から渦巻き状に）"],
 [/^const CX = /m, "// ===== 9. 立体図（南東から見下ろす等角図）=====\n// paint(): 直方体どうしの前後関係をトポロジカルソートして描画順を決める。視点は固定"],
 [/^function b64Utf8/m, "// ===== 10. FUKANZU1: コード（ページ版と共通の1行文字列）=====\n// FUKANZU1:<base64(UTF-8 JSON)>  JSON = {v:1,W,D,t,e,p,i,r}（README参照）"],
];
for (const [re, c] of marks) { if (!re.test(out)) console.error("NO MATCH", re); out = out.replace(re, c + "\n$&"); }
out = out.replace("const idx = {}", "const idx = {}");
fs.writeFileSync("core.js", "/* ここから core.js（TSXから型注釈を外しただけのロジック。画面の挙動はページ版と同じ） */\n" + out + "\n/* ここまで core.js */\n");
