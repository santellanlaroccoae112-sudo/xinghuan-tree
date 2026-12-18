#!/usr/bin/env python3
"""从同一工作区的离线工坊构建无编辑器、无数据的收礼模板。"""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parents[1] / "work/twin2/output/星环引力工坊/星环引力-手势工坊.html"
TARGET = ROOT / "assets/offline-receiver.html"


def once(html, old, new):
    if html.count(old) != 1:
        raise ValueError(f"源文件结构有变，请检查 {old[:40]}")
    return html.replace(old, new, 1)


def build(html):
    for start, end in [("// 制作区起点", "// 制作区终点"), ("<!--作者起-->", "<!--作者止-->")]:
        a = html.index(start)
        b = html.index(end, a) + len(end)
        html = html[:a] + html[b:]
    html = once(html, 'class="writer"', 'class="view"')
    for before, after, field in [
        ("<title>", "</title>", "__TITLE__"),
        ('id="data">', "</script>", "__PAYLOAD__"),
        ('id="landmarks">', "</script>", "__MP__"),
    ]:
        a = html.index(before) + len(before)
        b = html.index(after, a)
        html = html[:a] + field + html[b:]
        if html.count(field) != 1:
            raise ValueError(field)

    html = once(html, "  async function camera() {", """  const isWeChat = /MicroMessenger/i.test(navigator.userAgent);
  function suggestBrowser() {
    const message = '点右上角，在浏览器打开可用手势';
    status(message);
    toast(message);
  }
  async function camera() {
    if (isWeChat) return suggestBrowser();""")
    html = once(html, "        console.warn(e);", "        if (isWeChat) return suggestBrowser();")
    html = once(html, "    $('letter').showModal();", """    const dialog = $('letter');
    try {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open','');
    } catch { dialog.setAttribute('open',''); }""")
    html = html.replace("$('letter').close()", "closeLetter()")
    html = once(html, "  function letter() {", """  function closeLetter() {
    const dialog = $('letter');
    if (typeof dialog.close === 'function') dialog.close();
    dialog.removeAttribute('open');
  }
  function letter() {""")
    html = once(html, "$('letter').open", "$('letter').hasAttribute('open')")
    html = once(html, "</style>", """#letter:not([open]) {display:none}
#letter[open] {display:block;position:fixed;inset:0;margin:auto;overflow:auto;z-index:20;height:fit-content}
#stage button {min-width:44px;min-height:44px}
#stage #dock button {min-height:44px;padding:5px 8px}
#stage #prev,#stage #next {min-width:44px}
#stage #dock {bottom:max(2%,env(safe-area-inset-bottom))}
#stage #camera,#stage #mute,#stage #reform {top:max(2%,env(safe-area-inset-top))}
#stage #live,#stage #hint {bottom:max(12%,calc(54px + env(safe-area-inset-bottom)))}
</style>""")
    html = once(html, "    if (!window.AudioContext)return;", """    try { playScore(dest, repeat, force); } catch { silence(); }
  }
  function playScore(dest, repeat, force) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext)return;""")
    html = once(html, "    ac.resume();", "    ac.resume()?.catch(() => {});")
    html = once(html, "      source.stop();\n      source.disconnect();",
                "      try { source.stop(); source.disconnect(); } catch {}")
    html = once(html, "    await img.decode();", """    if (img.decode) await img.decode();
    else if (!img.naturalWidth) await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; });""")
    start = html.index("    if (author) {\n      initEditor();")
    html = html[:start] + html[html.index("    size(min(1080", start):]
    # 未填充模板被直接访问时不尝试解码占位符。
    html = once(html, "  init().catch", "  if ($('data').textContent.startsWith('{')) init().catch")
    if len(html.encode()) >= 250_000 or re.search(r'pageLayout|id="tools"|initEditor|class="writer"', html):
        raise ValueError("模板过大或含有制作区")
    return html


if __name__ == "__main__":
    result = build(SOURCE.read_text(encoding="utf-8"))
    TARGET.write_text(result, encoding="utf-8")
    print(TARGET.name, len(result.encode()), "bytes")
