# 職場俯瞰図（フロアビルダー簡易版）

オフィスのフロアを「大きなものから決める」手順で組み立て、立体イラストと一覧にできる、ブラウザだけで動く小さなツールです。
**Grok（Grok Bot）と一緒に作りました。**

![平面図の例](docs/sample_floor_plan.png)
![立体図の例](docs/sample_floor_iso.png)

## 何ができるか
1. **外枠** … 幅・奥行（mm）でざっくり四角い空間を決める
2. **部屋割り** … 部屋数と配置案を選び、回転・反転・境目のドラッグで調整。壁なしの「名前だけのエリア」も可
3. **出入口・ドア** … 開き戸／引き戸／自動ドア
4. **家具** … 机・椅子・テーブル・書棚など7種を置く（通路幅を色でチェック：赤＜600mm、橙＜1200mm、緑≧1200mm）
5. **完成** … 立体図・平面図・一覧を **Excel / PDF（印刷）/ PNG・SVG** で書き出し。プロジェクトの保存・読込も可

> これは無料の「簡易版」です。細かい作り込み用の本番版は将来別に作る想定です（未着手）。
> 距離の色分けは一般的な目安で、法令の基準そのものではありません。

## 開き方
- **`floor-builder.html` をダブルクリック**（PC・スマホのブラウザ）。インストール不要。
- **外部通信なし・ライブラリなし**の単一HTMLです。入力内容はあなたのブラウザ（localStorage）にだけ保存されます。
- 別ツール `shokuba-fukanzu.html`（家具の写真→パーツJSON→立体表示）も同じく単体で動きます。パーツJSONの形式は [`part-spec.md`](part-spec.md)。

## フォルダ構成
| パス | 内容 |
|---|---|
| `floor-builder.html` | 本体（単一ファイル） |
| `shokuba-fukanzu.html` | 家具パーツ版ツール |
| `part-spec.md` | 家具パーツJSONの仕様 |
| `export/` | コマンドラインでPDF/Excelを作るスクリプト（`make_export.py`）とサンプル |
| `dev/` | `floor-builder.html` を組み立てる分割ソースと `build.py` |
| `canvas-source/` | 元になった Grok Bot の Page（`.canvas.tsx`）のソース |

## 注意
- 例に出てくる部屋名・寸法・家具はすべて**架空のサンプル**です。
- ライセンスは [MIT License](LICENSE) です。日本語フォント（BIZ UDPゴシック）は別ライセンス（SIL OFL 1.1）で、このリポジトリには含めていません。

---

## English

**Office Floor Overview (lite builder)** — a small, single-file browser tool for sketching an office floor step by step:
outer rectangle → room layout → doors (swing / sliding / automatic) → furniture → export to Excel, PDF (print), PNG/SVG.
Built together with Grok (Grok Bot).

- **Open it:** just double-click `floor-builder.html` in any modern browser. No install, no build step, **no network access, no libraries**. Data stays in your browser's localStorage.
- `export/make_export.py` optionally builds PDF/Excel from the `FUKANZU1:` code shown on the final screen (needs Python, reportlab, svglib, openpyxl, pillow, poppler; Japanese font is fetched separately — see `export/fonts/README.md`).
- All room names, dimensions and furniture in the samples are fictional.
- Licensed under the [MIT License](LICENSE).
