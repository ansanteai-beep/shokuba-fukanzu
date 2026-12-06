import pathlib
d = pathlib.Path(__file__).parent
css = (d/"style.css").read_text(); body = (d/"body.html").read_text()
js = "\n".join((d/f).read_text() for f in ("core.js", "app.js", "io.js"))
html = f"""<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>職場俯瞰図：フロアをつくる（簡易版）</title>
<!-- 単一ファイル・外部通信なし。構成: style / body / script（core=幾何ロジック, app=状態と画面, io=書き出し・読み込み）。README.md 参照 -->
<style>
{css}</style>
</head>
<body>
{body}
<script>
"use strict";
{js}
</script>
</body>
</html>
"""
(d.parent/"floor-builder.html").write_text(html)
print(len(html))
