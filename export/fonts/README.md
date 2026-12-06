# フォントについて / Fonts

PDF書き出し（`make_export.py`）は日本語フォント **BIZ UDPゴシック**（SIL Open Font License 1.1）を使います。
サイズ（約9MB）の都合で、このリポジトリには**含めていません**。

1. https://github.com/googlefonts/morisawa-biz-ud-gothic の `fonts/ttf/` から
   `BIZUDPGothic-Regular.ttf` と `BIZUDPGothic-Bold.ttf` をダウンロード
2. このフォルダ（`export/fonts/`）に置く。または別の場所に置いて `FUKANZU_FONT_DIR=/path/to/dir` を指定
3. `python3 make_export.py ../export/sample_code.txt -o out`

フォントはOFLにより再配布できます。同梱する場合は OFL.txt（ライセンス全文）も一緒に置いてください。
`floor-builder.html` 自体（ブラウザ版）はフォント不要・外部通信なしで動きます。
