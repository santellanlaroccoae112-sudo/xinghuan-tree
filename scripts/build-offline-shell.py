#!/usr/bin/env python3
"""构建暗夜黑金 3D 单张滑动版离线收礼模板（无编辑器、无私人数据、零外域 CDN）。"""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
ENGINE_JS = ROOT / "assets/obsidian-engine.js"
STYLES_CSS = ROOT / "styles.css"
TARGET = ROOT / "assets/offline-receiver.html"

RECEIVER_JS = r"""
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  const hidden = (id, v = true) => { const el = $(id); if (el) el.hidden = v; };
  const say = (id, s) => { const el = $(id); if (el) el.textContent = s; };
  const pressed = (id, v) => { const el = $(id); if (el) el.setAttribute('aria-pressed', String(v)); };

  const isWeChat = /MicroMessenger/i.test(navigator.userAgent);
  const browserTip = '点右上角，在浏览器打开可用手势';
  const { sin, cos, abs, min, max, exp, round, hypot, PI } = Math;
  const tau = 2 * PI;
  const clamp = x => max(0, min(1, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = x => (x = clamp(x), x * x * (3 - 2 * x));
  const step = (a, b, x) => smooth((x - a) / (b - a));
  const positive = (v, n) => n ? ((v % n) + n) % n : 0;

  const model = { to: '', from: '', title: '', letter: '', photos: [] };
  const canvas = $('night');
  let engine = null, webglOk = false;
  let mode = 'wrapped', level = 0, selected = 0, opened = 0, zoom = 0, ignite = 1;
  let cardEnter = 0, cardExit = 0, treeDimVal = 1, treeOffsetVal = 0;
  let swipeAnim = null, soloTrail = null, shockwave = 0, shootingStar = 0;
  let letterOpen3D = false, lastGatheredIndex = 0;
  let start = 0, last = 0, toastId;

  function decode(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('decode failed'));
      img.src = src;
    });
  }
  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  let wave, ac, source, muted = false;
  function score() {
    if (wave) return wave;
    const fs = 44100, n = fs * 14, parts = new Float32Array(n), track = new Int16Array(n * 2);
    function note(t, key, v, d) {
      const hz = 440 * 2 ** ((key - 69) / 12), r = tau * hz / fs, st = round(t * fs);
      for (let i = 0; i < min(n - st, fs * d * 6); i++) {
        const q = i / fs, w = r * i, e = exp(-q / d);
        parts[st + i] += v * (1 - exp(-q * 182)) * e * (sin(w) + .36 * sin(w * 2.003) * e + .12 * sin(w * 3.987) * e * e + .064 * sin(w * 5.49) * exp(-q * 15));
      }
    }
    for (const [a, k, v = .24, d = .58] of [
      [.09, 64], [.31, 71], [.49, 76], [.6, 80, .14], [.76, 83, .17], [1.01, 88, .12],
      [1.39, 90, .09], [2.44, 61, .15, 1], [2.75, 68, .17], [3.26, 71], [3.87, 76], [4.2, 78, .14],
      [5.21, 69, .18], [5.47, 73], [5.77, 76], [6.1, 83, .19, 1], [6.21, 52, .14, 1.12], [6.34, 59, .15, 1.02],
      [6.46, 68, .11, 1], [7.61, 80, .12], [8.36, 76, .14], [8.98, 71, .13], [9.49, 66, .14], [9.87, 71, .16],
      [10.34, 75, .17], [10.82, 78, .16], [11.16, 76, .23, 1], [11.25, 52, .16, 1.14], [11.32, 59, .14, 1],
      [11.42, 68, .14, .91], [11.57, 83, .12], [11.77, 88, .1]
    ]) note(a, k, v, d);
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
      let s = parts[i];
      for (let k = 1; k < 6; k++) s += (parts[i - round((.158 + j * .038) * k * fs)] || 0) * .32 ** k;
      track[i * 2 + j] = round(29100 * Math.tanh(s) * step(14, 13, i / fs));
    }
    return wave = track;
  }
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  function music() {
    silence();
    if (!AudioCtx || muted) return;
    try {
      if (!ac || ac.state === 'closed') ac = new AudioCtx();
      ac.resume()?.catch(() => {});
      const v = score(), buf = ac.createBuffer(2, v.length / 2, 44100);
      for (let j = 0; j < 2; j++) {
        const ch = buf.getChannelData(j);
        for (let i = 0; i < ch.length; i++) ch[i] = v[i * 2 + j] / 32768;
      }
      source = ac.createBufferSource();
      source.buffer = buf;
      source.connect(ac.destination);
      source.start();
    } catch { silence(); }
  }
  function silence() {
    if (!source) return;
    try { source.stop(); source.disconnect(); } catch {}
    source = null;
  }

  function toast(s) {
    say('toast', s); hidden('toast', false);
    clearTimeout(toastId); toastId = setTimeout(() => hidden('toast'), 4200);
  }
  function status(s = '') {
    say('live', s); hidden('live', !s);
  }

  const hasMP = (() => {
    const raw = ($('landmarks')?.textContent || '').trim();
    return raw.length > 100 && raw.includes('.') && !raw.startsWith('__');
  })();

  function dock() {
    const wrapped = mode === 'wrapped';
    const n = model.photos.length, hasLetter = !!(model.letter.trim() || model.title.trim());
    hidden('reform', wrapped);
    hidden('unwrap', !wrapped);
    hidden('dock', wrapped || (!n && !hasLetter));
    hidden('camera', wrapped || !n || !hasMP);
    hidden('hint', wrapped || !n);
    hidden('selected', wrapped || !level || !n);
    say('selected', '第 ' + (selected + 1) + ' / ' + n + ' 张');
    say('hint', level ? '左右滑动切牌 · 轻点放大 · 下滑聚拢' : '轻点展开第 1 张 · 点读信看烫金信笺');
    hidden('letterBtn', !hasLetter);
    hidden('prev', n < 2);
    hidden('next', n < 2);
    hidden('show', !n);
    hidden('fold', !level || !n);
    say('show', level === 2 ? '缩小' : level ? '放大' : '看照片');
    document.body.classList.toggle('zoomed', level === 2);
  }

  function action(nextLevel, nextIndex = selected) {
    if (mode === 'wrapped') return;
    const n = model.photos.length;
    const prev = level;
    level = n ? nextLevel : 0;
    selected = n ? positive(nextIndex, n) : 0;
    if (prev === 0 && level > 0) { ignite = 1; cardEnter = 0; cardExit = 0; swipeAnim = null; shockwave = 0; }
    else if (prev > 0 && level === 0) { lastGatheredIndex = selected; cardExit = 0.001; zoom = 0; swipeAnim = null; shockwave = 0.001; }
    dock();
  }

  function flip(dir) {
    if (mode === 'wrapped') { reveal(); return; }
    const n = model.photos.length;
    if (!n) return;
    if (level === 0) { action(1, selected); return; }
    if (n === 1) { soloTrail = { progress: 0.001, direction: dir >= 0 ? 1 : -1 }; return; }
    const fromIdx = swipeAnim ? swipeAnim.to : selected;
    const toIdx = positive(fromIdx + (dir >= 0 ? 1 : -1), n);
    selected = toIdx;
    cardEnter = 1; cardExit = 0;
    swipeAnim = { from: fromIdx, to: toIdx, direction: dir >= 0 ? 1 : -1, progress: 0.001, duration: 0.96 };
    dock();
  }

  function wrap() {
    closeCam(); silence();
    mode = 'wrapped'; start = performance.now();
    level = opened = zoom = selected = cardEnter = cardExit = shockwave = shootingStar = 0;
    ignite = 1; swipeAnim = soloTrail = null; letterOpen3D = false;
    dock();
  }
  function reveal() {
    mode = 'manual'; start = performance.now();
    swipeAnim = soloTrail = null; shockwave = shootingStar = 0;
    if (model.photos.length > 0) {
      ignite = 1; level = 1; selected = 0; opened = 0; zoom = 0; cardEnter = 0.001; cardExit = 0;
    } else {
      ignite = 0; level = 0; opened = 0; zoom = 0; cardEnter = cardExit = 0;
    }
    dock(); music();
  }

  // 完整离线版直接读取内嵌字节，不发起任何模型网络请求。
  let handLandmarkerCtor = null;
  function cameraBlocked() {
    return mode === 'wrapped' || !model.photos.length || !hasMP;
  }
  function prepareCameraPhotos() {}
  function loadEmbeddedHands() {
    const parts = $('landmarks').textContent.trim().split('.');
    if (parts.length !== 4) throw new Error('缺少手势模型');
    return parts.map(p => b64ToBytes(p).buffer);
  }
  const handAssets = loadEmbeddedHands;
  // SHARED CAMERA

  function openLetter() {
    if (mode === 'wrapped') return;
    closeCam(); silence(); letterOpen3D = true; shootingStar = 0.001;
    say('dear', '亲爱的' + (model.to.trim() || '你') + '，');
    say('words', model.letter || model.title || '');
    say('signed', model.from || '');
    const d = $('letter');
    try { if (typeof d.showModal === 'function') d.showModal(); else throw 0; }
    catch { d.setAttribute('open', ''); d.classList.add('open-fallback'); }
  }
  function closeLetter() {
    const d = $('letter');
    try { if (typeof d.close === 'function') d.close(); } catch {}
    d.removeAttribute('open'); d.classList.remove('open-fallback');
    letterOpen3D = false;
  }

  on('unwrap', reveal);
  on('reform', () => { closeCam(); mode = 'manual'; level = selected = opened = zoom = cardEnter = cardExit = shockwave = shootingStar = 0; ignite = 0; swipeAnim = soloTrail = null; start = performance.now(); dock(); music(); });
  on('mute', () => { muted = !muted; pressed('mute', muted); say('mute', muted ? '开启音乐' : '静音'); if (muted) silence(); else music(); });
  on('show', () => action(level === 2 ? 1 : level === 1 ? 2 : 1));
  on('prev', () => flip(-1));
  on('next', () => flip(1));
  on('fold', () => action(0));
  on('letterBtn', openLetter);
  on('back', closeLetter);
  on('again', () => { closeLetter(); wrap(); reveal(); });

  let down = null;
  canvas.onpointerdown = e => { if (e.isPrimary !== false) down = { x: e.clientX, y: e.clientY }; };
  canvas.onpointerup = e => {
    if (e.isPrimary === false || !down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y; down = null;
    if (mode === 'wrapped') { reveal(); return; }
    if (!model.photos.length) { if (model.letter.trim() || model.title.trim()) openLetter(); return; }
    if (abs(dx) > 30 && abs(dx) > abs(dy)) { flip(dx < 0 ? 1 : -1); return; }
    if (dy > 55 && abs(dy) > abs(dx)) { action(0); return; }
    if (level === 0) action(1, selected); else action(level === 2 ? 1 : 2, selected);
  };
  addEventListener('keydown', e => {
    if ($('letter').hasAttribute('open')) { if (e.key === 'Escape') closeLetter(); return; }
    if (e.key === 'ArrowLeft') flip(-1);
    if (e.key === 'ArrowRight') flip(1);
    if (e.key === 'Escape') action(0);
    if (e.key === 'Enter') { if (mode === 'wrapped') reveal(); else if (model.photos.length) action(level === 2 ? 1 : 2); else openLetter(); }
  });

  function fit() {
    if (camBusy) measurePreview();
    if (!engine) return;
    const cw = canvas.clientWidth || 360;
    const maxDpr = engine.isMobile ? 1.5 : 2;
    const w = min(engine.isMobile ? 720 : 1080, max(450, 9 * round(cw * min(devicePixelRatio || 1, maxDpr) / 9)));
    const h = round(w * 16 / 9);
    if (canvas.width !== w || canvas.height !== h) engine.resize(w, h);
  }

  function renderFrame(s, dt) {
    if (!engine) return;
    const aspect = engine.camera.aspect || (9 / 16);
    const n = model.photos.length;
    if (mode === 'wrapped') {
      const yaw = s * .24, dist = 17.1 + .45 * sin(s * .65);
      engine.setSceneState({
        time: s, igniteProgress: 1, vortexFactor: 0, explodeFactor: 0,
        cameraPos: [sin(yaw) * dist, 1.55 + .35 * sin(s * .45), cos(yaw) * dist], cameraTarget: [0, -.15, 0],
        treeDim: 1, treeOffsetZ: 0, cards: [], letter: { visible: false },
        hud: { topText: '亲爱的 ' + (model.to.trim() || '你'), topAlpha: 1, bottomText: model.from.trim() ? ('来自 ' + model.from.trim() + ' 的礼物') : '', bottomAlpha: model.from.trim() ? 0.96 : 0, topY: 0.115, bottomY: 0.785 }
      });
      engine.render(); return;
    }
    ignite = min(1, ignite + dt / 2.55);
    opened += max(-dt * 1.35, min(dt * 1.45, (level > 0 ? 1 : 0) - opened));
    zoom += max(-dt * 2.1, min(dt * 2.1, (level === 2 ? 1 : 0) - zoom));
    if (level > 0) { cardEnter = min(1, cardEnter + dt / 0.95); cardExit = 0; }
    else if (cardExit > 0) { cardExit = min(1, cardExit + dt / 0.65); if (cardExit >= 1) cardExit = 0; }
    let swipeTrail = null;
    if (swipeAnim) {
      swipeAnim.progress += dt / swipeAnim.duration;
      if (swipeAnim.progress >= 1) { selected = swipeAnim.to; swipeAnim = null; }
      else swipeTrail = { progress: clamp(swipeAnim.progress * 1.04), direction: swipeAnim.direction, y: .36 };
    } else if (soloTrail) {
      soloTrail.progress += dt / 0.85;
      if (soloTrail.progress >= 1) soloTrail = null;
      else swipeTrail = { progress: soloTrail.progress, direction: soloTrail.direction, y: .36 };
    }
    if (shockwave > 0) { shockwave += dt / 1.15; if (shockwave >= 1) shockwave = 0; }
    if (shootingStar > 0) { shootingStar += dt / 1.15; if (shootingStar >= 1) shootingStar = 0; }
    treeDimVal = lerp(treeDimVal, letterOpen3D ? 0.62 : 1, 1 - exp(-dt * 4.5));
    treeOffsetVal = lerp(treeOffsetVal, letterOpen3D ? -2.1 : 0, 1 - exp(-dt * 4.5));
    const b = smooth(opened), z = smooth(zoom), ig = smooth(ignite);
    const yaw = lerp(s * .22 + (1 - ig) * -2.2, .065 * sin(s * .52), b);
    const dist = 16.95 + (1 - ig) * 5.2 + 1.15 * b + (letterOpen3D ? 1.1 : 0);
    const eye = [sin(yaw) * dist, lerp(lerp(-2.4, 1.55, ig), 0.15, b), cos(yaw) * dist];
    const target = [0, lerp(-.18, .10, b), 0];
    let cardsState = [];
    if (n > 0 && (level > 0 || cardExit > 0)) {
      const place = cameraFraming(window.StarRing3D.computeFraming(eye, target, aspect, 46));
      const deckParams = swipeAnim
        ? { activeIndex: swipeAnim.from, nextIndex: swipeAnim.to, transition: swipeAnim.progress, enterProgress: 1, exitProgress: 0, direction: swipeAnim.direction, time: s, zoomBoost: z, cardCount: n }
        : { activeIndex: level > 0 ? selected : lastGatheredIndex, nextIndex: level > 0 ? selected : lastGatheredIndex, transition: 0, enterProgress: level > 0 ? cardEnter : 1, exitProgress: level > 0 ? 0 : cardExit, direction: 1, time: s, zoomBoost: z, cardCount: n };
      cardsState = window.StarRing3D.ObsidianGoldTreeEngine.computeSwipeDeckCards(deckParams, place);
    }
    const topTxt = (level === 2) ? '' : (model.title.trim() || (model.to.trim() ? ('送给 ' + model.to.trim()) : ''));
    engine.setSceneState({
      time: s, igniteProgress: ig, vortexFactor: 1 - ig, explodeFactor: b,
      cameraPos: eye, cameraTarget: target, treeDim: treeDimVal, treeOffsetZ: treeOffsetVal,
      shockwaveProgress: shockwave, shootingStarProgress: shootingStar, swipeTrail, cards: cardsState, letter: { visible: false },
      hud: { topText: (!letterOpen3D && ig > 0.65) ? topTxt : '', topAlpha: (!letterOpen3D && ig > 0.65 && topTxt) ? 0.85 : 0, bottomText: '', bottomAlpha: 0, topY: level > 0 ? 0.122 : 0.132 }
    });
    engine.render();
  }

  function tick(ms) {
    if (!document.hidden && ms - last >= 22) {
      const dt = min(.08, max(.001, (ms - last) / 1000));
      const s = max(0, (ms - start) / 1000);
      last = ms;
      if (webglOk) renderFrame(s, dt);
    }
    requestAnimationFrame(tick);
  }

  async function init() {
    const raw = ($('data')?.textContent || '').trim();
    if (!raw.startsWith('{')) return;
    const payload = JSON.parse(raw);
    model.to = payload.to || '';
    model.from = payload.from || '';
    model.title = payload.title || '';
    model.letter = payload.letter || '';
    for (const p of (payload.photos || [])) {
      try { model.photos.push({ caption: p.caption || '', image: await decode(p.src) }); } catch {}
    }
    try {
      const api = window.StarRing3D;
      if (!api || !api.isWebGLAvailable()) throw 0;
      const tier = api.detectTier();
      engine = new api.ObsidianGoldTreeEngine(canvas, { tier });
      const initW = tier === 'mobile' ? 540 : 720;
      engine.init({ width: initW, height: round(initW * 16 / 9) });
      if (model.photos.length) engine.updatePhotos(model.photos, model.title);
      webglOk = true;
    } catch {
      hidden('webglFallback', false);
    }
    wrap(); fit(); dock();
    start = last = performance.now();
    addEventListener('resize', fit);
    if (webglOk) renderFrame(0, 0.016);
    requestAnimationFrame(tick);
  }
  init();
})();
"""


def build():
    css = STYLES_CSS.read_text(encoding="utf-8")
    app = (ROOT / "app.js").read_text(encoding="utf-8")
    # 与在线版共用相机生命周期、模型初始化、反馈文案和手势阈值。
    start = app.index("  // BEGIN SHARED CAMERA")
    end = app.index("  // END SHARED CAMERA", start)
    receiver = RECEIVER_JS.replace("  // SHARED CAMERA", app[start:end])
    engine_code = ENGINE_JS.read_text(encoding="utf-8").replace("</script>", "<\\/script>")
    html = f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="theme-color" content="#05070e">
  <title>__TITLE__</title>
  <link rel="icon" href="data:,">
  <style>
{css}
  </style>
</head>
<body class="view">
  <main>
    <section id="stage" aria-label="暗夜黑金 3D 星环礼物">
      <canvas id="night" width="720" height="1280" aria-label="轻点拆开礼物，左右滑动星尘切牌，轻点放大，下滑聚拢"></canvas>
      <div id="webglFallback" hidden>
        <i class="star">✦</i>
        <p>当前浏览器暂不支持 3D WebGL 渲染</p>
        <small>请用 Safari、Chrome 或系统浏览器打开此离线文件。</small>
      </div>
      <div id="topBar">
        <button id="reform" hidden>重播成形</button>
        <button id="camera" hidden aria-pressed="false">开启手势</button>
        <button id="mute" aria-label="音乐开关">静音</button>
      </div>
      <div id="camPip" hidden aria-label="手势摄像头预览">
        <video id="camVideo" autoplay playsinline webkit-playsinline muted></video>
        <div id="camBadge"><i class="cam-dot" aria-hidden="true"></i><span id="camState">摄像头连接中</span></div>
        <div id="camProgress" hidden><div id="camProgressBar"></div></div>
      </div>
      <button id="unwrap" hidden>✉ 拆开礼物</button>
      <div id="dock" hidden>
        <button id="prev" aria-label="上一张">‹</button>
        <button id="show">看照片</button>
        <button id="next" aria-label="下一张">›</button>
        <button id="fold">聚拢</button>
        <button id="letterBtn">读信</button>
      </div>
      <div id="live" role="status" hidden></div>
      <div id="hint" hidden>左右滑动切牌 · 轻点放大 · 下滑聚拢</div>
      <div id="selected" role="status" hidden></div>
    </section>
  </main>
  <dialog id="letter" aria-labelledby="dear">
    <div class="letter-frame">
      <div class="letter-ornament" aria-hidden="true"><span></span><i>✦</i><span></span></div>
      <h2 id="dear"></h2>
      <p id="words"></p>
      <p id="signed"></p>
      <div class="pair"><button id="again">再看一次</button><button id="back">回到树下</button></div>
    </div>
  </dialog>
  <div id="toast" role="status" hidden></div>
  <script id="data" type="application/json">__PAYLOAD__</script>
  <script id="landmarks" type="text/plain">__MP__</script>
  <script>
{engine_code}
  </script>
  <script>
{receiver}
  </script>
</body>
</html>
"""
    for token in ("__TITLE__", "__PAYLOAD__", "__MP__"):
        if html.count(token) != 1:
            raise ValueError(f"Placeholder count mismatch for {token}: {html.count(token)}")
    if re.search(r'id="tools"|initEditor|class="writer"', html):
        raise ValueError("Offline template contains forbidden editor markers!")
    TARGET.write_text(html, encoding="utf-8")
    print(f"Built {TARGET.name}: {len(html.encode('utf-8'))} bytes")


if __name__ == "__main__":
    build()
