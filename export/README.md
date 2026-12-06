# 書き出し（PDF・Excel）スクリプト

`floor-builder.html` の完成画面に出る `FUKANZU1:...` のコードから、A4横PDFとExcel(.xlsx)を作ります。
（ブラウザ版だけでもExcel・PDF印刷・PNG/SVGの書き出しはできます。これはコードからコマンドラインで作りたいとき用です。）

    python3 make_export.py sample_code.txt -o out --name floor --date 2026-12-06
    pbpaste | python3 make_export.py - -o out

出力: `<name>.pdf`（平面図・立体図・概要/部屋/ドア/家具の一覧）, `<name>.xlsx`, `<name>_plan.png`, `<name>_iso.png`
必要: python3, reportlab, svglib, openpyxl, pillow, pdftoppm（poppler）。
フォント: `fonts/README.md` を参照（BIZ UDPゴシックを別途用意）。
`sample_code.txt` = 12000×8000mm・3室の例。`stress_code.txt` = 5室・各ドア種類・家具8点の例。出力例は `sample/`。
