// 星环引力 · 暗夜黑金 3D 单张滑动工坊 | 原创程序采用 MIT 许可，第三方组件见 THIRD_PARTY_AND_ASSETS.md
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  const hidden = (id, value = true) => { const el = $(id); if (el) el.hidden = value; };
  const pressed = (id, value) => { const el = $(id); if (el) el.setAttribute('aria-pressed', String(value)); };
  const say = (id, message) => { const el = $(id); if (el) el.textContent = message; };

  const config = window.STAR_RING_CONFIG || {};
  const query = new URLSearchParams(location.search);
  const author = !query.has('g');
  const isWeChat = /MicroMessenger/i.test(navigator.userAgent);
  const isFileProto = location.protocol === 'file:';
  const browserTip = '点右上角，在浏览器打开可用手势';
  const mpFiles = ['vision_bundle.mjs', 'vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'hand_landmarker.task'];
  const apiBase = () => ((config.getApiBase ? config.getApiBase() : config.apiBase) || '').replace(/\/+$/, '');
  const workshop = isFileProto ? location.href.split(/[?#]/)[0] : (location.origin + location.pathname);

  const model = { style: 1, to: '', from: '', title: '', letter: '', photos: [] };
  const { sin, cos, abs, min, max, exp, floor, round, hypot, PI } = Math;
  const tau = 2 * PI;
  const clamp = x => max(0, min(1, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = x => (x = clamp(x), x * x * (3 - 2 * x));
  const step = (a, b, x) => smooth((x - a) / (b - a));
  const positive = (v, n) => n ? ((v % n) + n) % n : 0;

  let engine = null;
  let webglOk = false;
  let handLandmarkerCtor = null;
  let mode = author ? 'manual' : 'wrapped';
  let level = 0; // 0 = 聚拢星树, 1 = 展开单张滑牌, 2 = 放大特写
  let selected = 0;
  let opened = 0;
  let zoom = 0;
  let ignite = 1;
  let cardEnter = 0;
  let cardExit = 0;
  let treeDimVal = 1;
  let treeOffsetVal = 0;
  let swipeAnim = null; // { from, to, direction, progress, duration }
  let soloTrail = null; // { progress, direction }
  let shockwave = 0;
  let shootingStar = 0;
  let letterOpen3D = false;
  let start = 0, last = 0, busy = false, importing = false, exporting = false, toastId;
  let lastGatheredIndex = 0;

  const canvas = $('night');

  function decode(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('图片解码失败'));
      image.src = src;
    });
  }

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function loadLocalScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('本地脚本加载失败'));
      document.head.appendChild(s);
    });
  }

  async function fetchAsset(path, signal) {
    const response = await fetch('./assets/' + path, { mode: 'same-origin', signal });
    if (!response.ok) throw new Error('本地资源不可用');
    return response;
  }

  // 原创钢片琴/钟琴合成音频（完全本地实时生成，无外部音频依赖）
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
  function music(dest = null, repeat = false, force = false) {
    silence();
    if (!AudioCtx || (muted && !force)) return;
    try {
      if (!ac || ac.state === 'closed') ac = new AudioCtx();
      ac.resume()?.catch(() => {});
      const v = score(), buffer = ac.createBuffer(2, v.length / 2, 44100);
      for (let j = 0; j < 2; j++) {
        const samples = buffer.getChannelData(j);
        for (let i = 0; i < samples.length; i++) samples[i] = v[i * 2 + j] / 32768;
      }
      source = ac.createBufferSource();
      source.buffer = buffer;
      source.loop = repeat;
      source.connect(dest || ac.destination);
      source.start();
    } catch { silence(); }
  }
  function silence() {
    if (!source) return;
    try { source.stop(); source.disconnect(); } catch { /* 声道可能已关闭 */ }
    source = null;
  }

  function toast(s) {
    say('toast', s);
    hidden('toast', false);
    clearTimeout(toastId);
    toastId = setTimeout(() => hidden('toast'), 4300);
  }
  function status(s = '') {
    if ($('live').textContent === s && $('live').hidden === !s) return;
    say('live', s);
    hidden('live', !s);
  }

  function sync3DPhotos(onlyIndex = -1) {
    if (!engine) return;
    if (onlyIndex >= 0 && engine.cardEntries.length === model.photos.length) {
      engine.updateSinglePhotoCaption(onlyIndex, model.photos[onlyIndex], model.title);
    } else {
      engine.updatePhotos(model.photos, model.title);
    }
  }
  function sync3DLetter() {
    if (!engine) return;
    engine.updateLetter({ to: model.to, text: model.letter || model.title || '', from: model.from });
  }

  function dock() {
    const wrapped = mode === 'wrapped', view = document.body.classList.contains('view');
    const n = model.photos.length, hasLetter = !!(model.letter.trim() || model.title.trim());
    hidden('reform', wrapped || busy);
    hidden('unwrap', !wrapped);
    hidden('dock', wrapped || busy || (!n && !hasLetter));
    hidden('camera', !view || wrapped || (!author && !n));
    hidden('hint', wrapped || busy || !n);
    hidden('selected', wrapped || busy || !level || !n);
    say('selected', '第 ' + (selected + 1) + ' / ' + n + ' 张');
    say('hint', level ? '左右滑动切牌 · 轻点放大 · 下滑聚拢' : '轻点展开第 1 张 · 点读信看烫金信笺');
    hidden('letterBtn', !hasLetter);
    hidden('prev', n < 2);
    hidden('next', n < 2);
    hidden('show', !n);
    hidden('fold', !level || !n);
    hidden('stageNote', !!n || hasLetter || busy);
    say('show', level === 2 ? '缩小' : level ? '放大' : '看照片');
    document.body.classList.toggle('zoomed', level === 2);
    hidden('exit', !author || !view);
    if ($('scatter')) say('scatter', level ? '聚拢成树' : '散开照片');
  }

  function action(nextLevel, nextIndex = selected) {
    if (busy || mode === 'wrapped') return;
    const n = model.photos.length;
    const prevLevel = level;
    mode = 'manual';
    level = n ? nextLevel : 0;
    selected = n ? positive(nextIndex, n) : 0;
    if (prevLevel === 0 && level > 0) {
      ignite = 1;
      cardEnter = 0;
      cardExit = 0;
      swipeAnim = null;
      shockwave = 0;
    } else if (prevLevel > 0 && level === 0) {
      lastGatheredIndex = selected;
      cardExit = 0.001;
      zoom = 0;
      swipeAnim = null;
      shockwave = 0.001;
    } else if (prevLevel > 0 && level > 0 && nextIndex !== selected) {
      swipeAnim = null;
      cardEnter = 1;
      cardExit = 0;
    }
    dock();
  }

  function flip(dir) {
    if (busy) return;
    if (mode === 'wrapped') { reveal(); return; }
    const n = model.photos.length;
    if (!n) return;
    if (level === 0) {
      action(1, selected);
      return;
    }
    if (n === 1) {
      soloTrail = { progress: 0.001, direction: dir >= 0 ? 1 : -1 };
      return;
    }
    const fromIdx = swipeAnim ? swipeAnim.to : selected;
    const toIdx = positive(fromIdx + (dir >= 0 ? 1 : -1), n);
    selected = toIdx;
    cardEnter = 1;
    cardExit = 0;
    swipeAnim = {
      from: fromIdx,
      to: toIdx,
      direction: dir >= 0 ? 1 : -1,
      progress: 0.001,
      duration: 0.96
    };
    dock();
  }

  function wrap() {
    closeCam();
    silence();
    mode = 'wrapped';
    start = performance.now();
    level = 0;
    opened = zoom = selected = cardEnter = cardExit = shockwave = shootingStar = 0;
    ignite = 1;
    swipeAnim = soloTrail = null;
    letterOpen3D = false;
    dock();
  }

  function reveal() {
    mode = 'manual';
    start = performance.now();
    swipeAnim = soloTrail = null;
    shockwave = shootingStar = 0;
    if (model.photos.length > 0) {
      // 点击「拆开礼物」→ 星树散开并只滑出第 1 张（1 / N）
      ignite = 1;
      level = 1;
      selected = 0;
      opened = 0;
      zoom = 0;
      cardEnter = 0.001;
      cardExit = 0;
    } else {
      ignite = 0;
      level = 0;
      opened = 0;
      zoom = 0;
      cardEnter = cardExit = 0;
    }
    dock();
    music();
  }

  on('reform', () => {
    if (busy) return;
    closeCam();
    mode = 'manual';
    level = selected = opened = zoom = cardEnter = cardExit = shockwave = shootingStar = 0;
    ignite = 0;
    swipeAnim = soloTrail = null;
    start = performance.now();
    dock();
    music();
  });

  // 3D 主渲染循环
  function renderInteractiveFrame(s, dt) {
    if (!engine) return;
    const aspect = engine.camera.aspect || (9 / 16);
    const n = model.photos.length;

    if (mode === 'wrapped') {
      ignite = 1;
      opened = 0;
      zoom = 0;
      treeDimVal = lerp(treeDimVal, 1, 1 - exp(-dt * 4));
      treeOffsetVal = lerp(treeOffsetVal, 0, 1 - exp(-dt * 4));
      const yaw = s * .24;
      const dist = 17.1 + .45 * Math.sin(s * .65);
      const eye = [Math.sin(yaw) * dist, 1.55 + .35 * Math.sin(s * .45), Math.cos(yaw) * dist];
      const target = [0, -.15, 0];
      engine.setSceneState({
        time: s,
        igniteProgress: 1,
        vortexFactor: 0,
        explodeFactor: 0,
        cameraPos: eye,
        cameraTarget: target,
        treeDim: 1,
        treeOffsetZ: 0,
        shockwaveProgress: 0,
        shootingStarProgress: 0,
        swipeTrail: null,
        cards: [],
        letter: { visible: false },
        hud: {
          topText: '亲爱的 ' + (model.to.trim() || '你'),
          topAlpha: 1,
          bottomText: model.from.trim() ? ('来自 ' + model.from.trim() + ' 的礼物') : '',
          bottomAlpha: model.from.trim() ? 0.96 : 0,
          topY: 0.115,
          bottomY: 0.785
        }
      });
      engine.render();
      return;
    }

    // 交互态平滑插值
    ignite = min(1, ignite + dt / 2.55);
    const targetBurst = level > 0 ? 1 : 0;
    const targetZoom = level === 2 ? 1 : 0;
    opened += max(-dt * 1.35, min(dt * 1.45, targetBurst - opened));
    zoom += max(-dt * 2.1, min(dt * 2.1, targetZoom - zoom));

    if (level > 0) {
      cardEnter = min(1, cardEnter + dt / 0.95);
      cardExit = 0;
    } else if (cardExit > 0) {
      cardExit = min(1, cardExit + dt / 0.65);
      if (cardExit >= 1) cardExit = 0;
    }

    let swipeTrail = null;
    if (swipeAnim) {
      swipeAnim.progress += dt / swipeAnim.duration;
      if (swipeAnim.progress >= 1) {
        selected = swipeAnim.to;
        swipeAnim = null;
      } else {
        swipeTrail = { progress: clamp(swipeAnim.progress * 1.04), direction: swipeAnim.direction, y: .36 };
      }
    } else if (soloTrail) {
      soloTrail.progress += dt / 0.85;
      if (soloTrail.progress >= 1) soloTrail = null;
      else swipeTrail = { progress: soloTrail.progress, direction: soloTrail.direction, y: .36 };
    }

    if (shockwave > 0) {
      shockwave += dt / 1.15;
      if (shockwave >= 1) shockwave = 0;
    }
    if (shootingStar > 0) {
      shootingStar += dt / 1.15;
      if (shootingStar >= 1) shootingStar = 0;
    }

    const wantDim = letterOpen3D ? 0.62 : 1;
    const wantOffset = letterOpen3D ? -2.1 : 0;
    treeDimVal = lerp(treeDimVal, wantDim, 1 - exp(-dt * 4.5));
    treeOffsetVal = lerp(treeOffsetVal, wantOffset, 1 - exp(-dt * 4.5));

    const b = smooth(opened);
    const zSmooth = smooth(zoom);
    const ig = smooth(ignite);

    // 3D 环绕镜头：聚拢时轻柔环视星树，展开单张滑牌时优雅居中聚焦
    const treeYaw = s * .22 + (1 - ig) * -2.2;
    const cardYaw = .065 * Math.sin(s * .52);
    const yaw = lerp(treeYaw, cardYaw, b);
    const dist = 16.95 + (1 - ig) * 5.2 + 1.15 * b + (letterOpen3D ? 1.1 : 0);
    const eyeY = lerp(mix(-2.4, 1.55, ig), 0.15, b);
    const eye = [Math.sin(yaw) * dist, eyeY, Math.cos(yaw) * dist];
    const target = [0, lerp(-.18, .10, b), 0];

    let cardsState = [];
    if (n > 0 && (level > 0 || cardExit > 0)) {
      const place = cameraFraming(window.StarRing3D.computeFraming(eye, target, aspect, 46));
      const deckParams = swipeAnim ? {
        activeIndex: swipeAnim.from,
        nextIndex: swipeAnim.to,
        transition: swipeAnim.progress,
        enterProgress: 1,
        exitProgress: 0,
        direction: swipeAnim.direction,
        time: s,
        zoomBoost: zSmooth,
        cardCount: n
      } : {
        activeIndex: level > 0 ? selected : lastGatheredIndex,
        nextIndex: level > 0 ? selected : lastGatheredIndex,
        transition: 0,
        enterProgress: level > 0 ? cardEnter : 1,
        exitProgress: level > 0 ? 0 : cardExit,
        direction: 1,
        time: s,
        zoomBoost: zSmooth,
        cardCount: n
      };
      cardsState = window.StarRing3D.ObsidianGoldTreeEngine.computeSwipeDeckCards(deckParams, place);
    }

    const topHudText = (level === 2)
      ? ''
      : (model.title.trim() || (model.to.trim() ? ('送给 ' + model.to.trim()) : ''));
    const showHudTop = !letterOpen3D && ig > 0.65 && !!topHudText;
    const showNoPhotoHint = !letterOpen3D && !n && !!model.letter.trim() && ig > 0.7;

    engine.setSceneState({
      time: s,
      igniteProgress: ig,
      vortexFactor: 1 - ig,
      explodeFactor: b,
      cameraPos: eye,
      cameraTarget: target,
      treeDim: treeDimVal,
      treeOffsetZ: treeOffsetVal,
      shockwaveProgress: shockwave,
      shootingStarProgress: shootingStar,
      swipeTrail,
      cards: cardsState,
      letter: { visible: false },
      hud: {
        topText: showHudTop ? topHudText : '',
        topAlpha: showHudTop ? (level === 0 ? 0.94 : 0.80) : 0,
        bottomText: showNoPhotoHint ? '一封烫金信笺，藏在星光里' : '',
        bottomAlpha: showNoPhotoHint ? 0.92 : 0,
        topY: level > 0 ? 0.122 : 0.132,
        bottomY: 0.78
      }
    });
    engine.render();
  }

  function mix(a, b, t) { return a + (b - a) * t; }

  function tick(ms) {
    if (document.hidden || ms - last < 22) {
      requestAnimationFrame(tick);
      return;
    }
    const dt = min(.08, max(.001, (ms - last) / 1000));
    const s = max(0, (ms - start) / 1000);
    last = ms;
    if (!busy && webglOk && (document.body.classList.contains('view') || canvas.getBoundingClientRect().bottom >= -40)) {
      renderInteractiveFrame(s, dt);
    }
    requestAnimationFrame(tick);
  }

  // MediaPipe 隔空挥手手势（仅在点击「开启手势」时按需懒加载本站静态资源）
  // 模型与完整离线礼物共用原始字节。缓存不可用时仍能从同源加载。
  const mpSizes = [137735, 204284, 9574032, 7819105];
  const mpFileCache = mpFiles.map(() => null);
  let mpAssetBuffers = null;

  async function handAssets(onProgress = () => {}, signal, onActivity = () => {}) {
    if (mpAssetBuffers) return mpAssetBuffers;
    if (isFileProto && !window.STAR_RING_LOCAL_MP) await loadLocalScript('./assets/doubao-mediapipe.js');
    if (window.STAR_RING_LOCAL_MP) {
      return mpAssetBuffers = mpFiles.map(f => b64ToBytes(window.STAR_RING_LOCAL_MP[f]).buffer);
    }
    if (isFileProto) throw new Error('缺少本地手势资源');

    let cache;
    try { cache = await caches.open('xinghuan-mediapipe-v1'); } catch {}
    const received = mpFiles.map(() => 0), totals = mpSizes.slice();
    const sum = values => values.reduce((a, b) => a + b, 0);
    function report(i, size) {
      received[i] = size;
      onActivity();
      onProgress(min(99, floor(100 * sum(received) / sum(totals))));
    }
    const buffers = await Promise.all(mpFiles.map(async (file, i) => {
      if (mpFileCache[i]) {
        report(i, mpFileCache[i].byteLength);
        return mpFileCache[i];
      }
      const path = './assets/mediapipe/' + file;
      if (cache) {
        try {
          const hit = await cache.match(path);
          if (hit) {
            const data = await hit.arrayBuffer();
            if (data.byteLength === mpSizes[i]) {
              mpFileCache[i] = data;
              report(i, data.byteLength);
              return data;
            }
          }
        } catch {}
      }
      const response = await fetch(path, { mode: 'same-origin', signal });
      if (!response.ok) throw new Error('手势资源不可用');
      onActivity();
      const length = Number(response.headers.get('Content-Length'));
      if (!response.headers.get('Content-Encoding') && length >= mpSizes[i]) totals[i] = length;
      let data;
      if (response.body?.getReader) {
        const reader = response.body.getReader();
        // 四份静态文件的解压后大小已知，直接写入目标缓冲区，避免在手机上保留两份大文件。
        const bytes = new Uint8Array(mpSizes[i]);
        let size = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (size + value.byteLength > bytes.length) {
              reader.cancel().catch(() => {});
              throw new Error('手势资源尺寸异常');
            }
            bytes.set(value, size);
            size += value.byteLength;
            report(i, size);
          }
        } finally { reader.releaseLock(); }
        if (size !== bytes.length) throw new Error('手势资源不完整');
        data = bytes.buffer;
      } else {
        data = await response.arrayBuffer();
        if (data.byteLength !== mpSizes[i]) throw new Error('手势资源不完整');
        report(i, data.byteLength);
      }
      mpFileCache[i] = data;
      // 只持久化完整的解压后内容，避免缓存截断的文件或错误页。
      if (cache) {
        try { await cache.put(path, new Response(data)); } catch {}
      }
      return data;
    }));
    return mpAssetBuffers = buffers;
  }

  function cameraBlocked() {
    return busy || importing || exporting || mode === 'wrapped';
  }

  function prepareCameraPhotos(signal) {
    if (author && !model.photos.length) {
      return addImages(null, false, { keepCamera: true, targetLevel: 0, signal });
    }
  }

  // BEGIN SHARED CAMERA
  // 此段也由离线模板构建脚本内联。仅手势资源来源和示例图准备由宿主提供。
  const pip = $('camPip'), video = $('camVideo');
  let camBusy = false, stream = null, mp = null, epoch = 0, camTimer = null, prevTS = 0;
  let gestureEngine = 'none';
  let instantLoadState = 'loading';
  let camController = null, lastProgressPct = 0, cardInset = 0;
  let stableLost = false, candidate = '', held = 0, stable = '', lastSeen = 0, lastSwipe = 0, cooldownFrames = 0, anchor = .5, fx = .5;
  const waveHist = [];

  function camText(s) {
    for (const id of ['camera', 'gesture']) {
      pressed(id, camBusy);
      say(id, s);
    }
  }

  // 放大时卡片上缘距顶部约 18%。小舞台只收窄取景范围，保留底部操作区。
  function measurePreview() {
    cardInset = camBusy && canvas.clientHeight ? max(0, (pip.offsetTop + pip.offsetHeight + 5) / canvas.clientHeight - .18) : 0;
  }
  function cameraFraming(place) {
    if (!cardInset) return place;
    const scale = max(.5, 1 - cardInset / .62);
    return (x, y, depth, width, physicalWidth, rotation) =>
      place(x, .8 + (y - .8) * scale, depth, width * scale, physicalWidth, rotation);
  }

  function closeCam() {
    epoch++;
    camBusy = false;
    gestureEngine = 'none';
    clearTimeout(camTimer);
    camController?.abort();
    camController = null;
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      stream = null;
    }
    video.pause();
    video.srcObject = null;
    hidden('camPip');
    hidden('camProgress');
    $('camProgressBar').style.width = '0%';
    pip.classList.remove('loading', 'ready', 'detected');
    $('stage').classList.remove('camera-on');
    say('camState', '摄像头连接中');
    cardInset = 0;
    stableLost = false;
    status();
    candidate = stable = '';
    held = lastSwipe = cooldownFrames = 0;
    waveHist.length = 0;
    camText('开启手势');
    dock();
  }

  async function loadHands(onProgress, signal, onActivity = () => {}) {
    if (mp) return mp;
    const [lib, js, wasm, task] = await handAssets(onProgress, signal, onActivity);
    if (signal.aborted) throw new DOMException('', 'AbortError');
    onActivity();
    onProgress(99);
    const urls = [lib, js, wasm].map((data, i) => URL.createObjectURL(new Blob([data], {
      type: i === 2 ? 'application/wasm' : 'text/javascript'
    })));
    try {
      const { HandLandmarker } = await import(urls[0]);
      if (signal.aborted) throw new DOMException('', 'AbortError');
      handLandmarkerCtor = HandLandmarker;
      const detector = await HandLandmarker.createFromOptions({
        wasmLoaderPath: urls[1], wasmBinaryPath: urls[2]
      }, {
        baseOptions: { modelAssetBuffer: new Uint8Array(task), delegate: 'CPU' },
        runningMode: 'VIDEO', numHands: 1,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45
      });
      if (signal.aborted) {
        detector.close();
        throw new DOMException('', 'AbortError');
      }
      return mp = detector;
    } finally { urls.forEach(url => URL.revokeObjectURL(url)); }
  }

  function cameraError(err) {
    switch (err?.name) {
      case 'NotAllowedError': case 'PermissionDeniedError':
        return '相机权限被拒绝，请在浏览器地址栏或系统设置中允许相机权限后重试，或直接滑动点按';
      case 'NotFoundError': case 'DevicesNotFoundError':
        return '未检测到可用前置摄像头，请检查设备权限或直接滑动点按';
      case 'NotReadableError': case 'TrackStartError':
        return '摄像头正被其他应用占用，请关闭占用后重试，或直接滑动点按';
      case 'AbortError': case 'TimeoutError':
        return '摄像头启动中断或超时，请重试或直接滑动点按';
      case 'SecurityError':
        return '当前环境受限，无法调用摄像头，请使用系统浏览器打开或直接滑动点按';
      default:
        return '手势未开启（' + (err?.name || '环境或网络受限') + '），请重试或直接滑动点按';
    }
  }

  function cameraMessage(message) {
    status(message);
    toast(message);
  }

  function suggestBrowser() {
    cameraMessage(browserTip);
  }

  function gestureFeedback(text, badge) {
    say('camState', badge);
    status(text);
  }

  function classify(p, aspect = 4 / 3) {
    const d = (a, b) => hypot((p[a].x - p[b].x) * aspect, p[a].y - p[b].y);
    const span = max(.0001, (d(0, 9) + d(5, 17)) * .5);
    const long = [8, 12, 16, 20].filter(i => d(i, 0) > 1.17 * d(i - 2, 0) && d(i, i - 3) > .58 * span).length;
    if (long < 1 && [8, 12, 16, 20].every(i => d(i, 0) < 1.32 * span)) return 'fist';
    if (d(4, 8) / span < (stable === 'pinch' ? .41 : .30)) return 'pinch';
    if (long >= 3) return 'open';
    return '';
  }

  function feed(p, now, aspect) {
    if (!p) {
      if (now - lastSeen > 520 && pip.classList.contains('detected')) {
        pip.classList.remove('detected');
        say('camState', '等待入镜');
        stable = candidate = '';
        held = 0;
        waveHist.length = 0;
        status('将手掌放在画面中央 · 也可直接滑动点按');
      }
      if (now - lastSeen > 2600 && level && stableLost) {
        stableLost = false;
        action(0);
      }
      return;
    }
    lastSeen = now;
    stableLost = true;
    if (!pip.classList.contains('detected')) {
      pip.classList.add('detected');
      if ($('camState').textContent === '等待入镜') gestureFeedback('已检测到手掌 · 张开手掌或握拳', '已检测到手掌');
    }
    const g = classify(p, aspect);
    const x = 1 - (p[5].x + p[17].x + p[9].x) / 3;
    fx = lerp(fx, x, .42);

    if (g !== candidate) {
      candidate = g;
      held = now;
      return;
    }
    if (now - held < 145) return;
    if (!g) {
      // 松开捏合后允许再次捏合还原，短暂的分类抖动不算松手。
      stable = '';
      return;
    }

    if (stable !== g) {
      stable = g;
      anchor = fx = x;
      waveHist.length = 0;
      if (g === 'fist') {
        action(0);
        gestureFeedback('握拳聚树 · 张开手掌滑出第 1 张', '握拳聚树');
      } else if (level === 2 && (g === 'pinch' || g === 'open')) {
        action(1, selected);
        lastSwipe = now;
        gestureFeedback('已还原照片 · 左右挥手切牌 · 握拳聚树', '已还原');
      } else if (g === 'pinch') {
        action(2, selected);
        gestureFeedback('捏合放大 · 张开手掌还原 · 握拳聚树', '捏合放大');
      } else if (g === 'open' && level === 0) {
        action(1, 0);
        lastSwipe = now;
        gestureFeedback('已检测到手掌 · 张开滑出第 1 张 · 左右挥手切牌', '张掌展开');
      }
      return;
    }

    // 水平挥手切牌：速度阈值 + 位移阈值 + 750ms/2帧 双重冷却防抖，确保挥一下稳切一张，回手不反弹
    if (g === 'open' && level >= 1) {
      if (now - lastSwipe < 750 || cooldownFrames > 0) {
        if (cooldownFrames > 0) cooldownFrames--;
        anchor = fx = x;
        waveHist.length = 0;
        return;
      }
      waveHist.push({ x, t: now });
      while (waveHist.length > 1 && now - waveHist[0].t > 420) waveHist.shift();

      let triggerDir = 0;
      const oldest = waveHist[0];
      const dtMs = now - oldest.t;
      if (dtMs >= 80) {
        const dxFast = x - oldest.x;
        const velocity = abs(dxFast) / (dtMs / 1000);
        if (abs(dxFast) > 0.10 && velocity > 0.28) {
          triggerDir = dxFast > 0 ? 1 : -1;
        }
      }
      if (!triggerDir && abs(fx - anchor) > 0.11) {
        triggerDir = fx > anchor ? 1 : -1;
      }
      if (triggerDir) {
        flip(triggerDir);
        anchor = fx = x;
        waveHist.length = 0;
        lastSwipe = now;
        cooldownFrames = 2;
        const count = (selected + 1) + '/' + model.photos.length;
        gestureFeedback('挥手切牌 · 第 ' + count + ' 张 · 捏合放大', '挥手 ' + count);
      }
    }
  }

  function instantIdleStatus() {
    if (instantLoadState === 'failed') {
      return '当前使用即时挥手（左右切牌 · 上挥放大 · 下挥聚树）· 也可直接点按';
    }
    return '即时挥手已就绪（左右切牌 · 上挥放大 · 下挥聚树）· 握拳/捏合精准模型后台加载 ' + lastProgressPct + '%（首次下完会自动缓存）';
  }

  function startInstantWave(key) {
    gestureEngine = 'instant';
    pip.classList.remove('loading', 'detected');
    pip.classList.add('ready');
    gestureFeedback(instantIdleStatus(), '挥手已就绪');

    const surface = document.createElement('canvas');
    surface.width = 64;
    surface.height = 48;
    const ctx = surface.getContext('2d', { willReadFrequently: true });
    const prevLuma = new Uint8Array(64 * 48);
    let seeded = false, lastMotionSwipe = -Infinity;
    const startedAt = performance.now();
    // 500ms 窗口最多约 8 个采样点，循环复用，额外留余量给计时误差。
    const samples = Array.from({ length: 10 }, () => ({ x: 0, y: 0, t: 0 }));
    const motionHist = [];
    let nextSample = 0;

    function sampleFrame(now) {
      if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
      let pixels;
      try {
        ctx.drawImage(video, 0, 0, 64, 48);
        pixels = ctx.getImageData(0, 0, 64, 48).data;
      } catch {
        // 移动端切换视频尺寸时，下一帧重新建立亮度基准。
        seeded = false;
        motionHist.length = 0;
        return;
      }
      let changed = 0, sumX = 0, sumY = 0;
      for (let p = 0, i = 0; p < prevLuma.length; p++, i += 4) {
        const luma = (pixels[i] * 77 + pixels[i + 1] * 150 + pixels[i + 2] * 29) >> 8;
        if (abs(luma - prevLuma[p]) > 24) {
          changed++;
          sumX += 1 - ((p % 64) + .5) / 64;
          sumY += (((p / 64) | 0) + .5) / 48;
        }
        prevLuma[p] = luma;
      }
      if (!seeded) { seeded = true; return; }
      if (now - startedAt < 500) { motionHist.length = 0; return; }
      const ratio = changed / prevLuma.length;
      if (ratio < .025 || ratio > .48) return;

      const cx = sumX / changed, cy = sumY / changed;
      const sample = samples[nextSample];
      nextSample = (nextSample + 1) % samples.length;
      sample.x = cx;
      sample.y = cy;
      sample.t = now;
      motionHist.push(sample);
      if (now - lastMotionSwipe < 980 || motionHist.length < 2 || now - motionHist[0].t < 60) return;
      const dx = cx - motionHist[0].x, dy = cy - motionHist[0].y;
      let totalAbsStepX = 0, totalAbsStepY = 0;
      for (let i = 1; i < motionHist.length; i++) {
        totalAbsStepX += abs(motionHist[i].x - motionHist[i - 1].x);
        totalAbsStepY += abs(motionHist[i].y - motionHist[i - 1].y);
      }
      const horizontal = abs(dx) > abs(dy) * 1.25 && abs(dx) > .16
        && totalAbsStepX > 0 && abs(dx) / totalAbsStepX >= .65;
      const vertical = abs(dy) > abs(dx) * 1.25 && abs(dy) > .15
        && totalAbsStepY > 0 && abs(dy) / totalAbsStepY >= .65;
      if (!horizontal && !vertical) return;
      const down = vertical && dy > 0;
      if (down && level < 1) return;

      lastMotionSwipe = now;
      motionHist.length = 0;
      pip.classList.add('detected');
      if (down) {
        action(0);
        gestureFeedback('下挥已聚拢星树 · 左右或上挥再展第 1 张', '下挥聚树');
        return;
      }
      if (!model.photos.length) return;
      if (horizontal) {
        if (level === 0) {
          action(1, 0);
          gestureFeedback('挥手展开第 1 张 · 左右切牌 · 上挥放大 · 下挥聚树', '挥手展开');
        } else {
          const dir = dx > 0 ? 1 : -1;
          flip(dir);
          const count = (selected + 1) + '/' + model.photos.length;
          gestureFeedback('即时挥手切牌 · 第 ' + count + ' 张 · 上挥放大 · 下挥聚树', '挥手 ' + count);
        }
      } else if (level === 0) {
        action(1, 0);
        gestureFeedback('上挥展开第 1 张 · 再上挥放大 · 下挥聚树', '上挥展开');
      } else if (level === 1) {
        action(2, selected);
        gestureFeedback('上挥放大特写 · 再上挥还原 · 下挥聚树', '上挥放大');
      } else {
        action(1, selected);
        gestureFeedback('上挥已还原 · 左右切牌 · 下挥聚树', '上挥还原');
      }
    }

    function check() {
      if (key !== epoch || gestureEngine !== 'instant') return;
      const now = performance.now();
      while (motionHist.length && now - motionHist[0].t > 500) motionHist.shift();
      if (lastMotionSwipe !== -Infinity && now - lastMotionSwipe > 650) {
        pip.classList.remove('detected');
        if (now - lastMotionSwipe > 1000) {
          gestureFeedback(instantIdleStatus(), '挥手已就绪');
          lastMotionSwipe = -Infinity;
        }
      }
      sampleFrame(now);
      camTimer = setTimeout(check, 65);
    }
    if (ctx) check();
  }

  async function upgradeGestures(key, cameraSignal) {
    // 模型超时只取消下载，不中断摄像头或并行载入的示例图。
    const download = new AbortController();
    const { signal } = download;
    const cancel = () => download.abort();
    cameraSignal.addEventListener('abort', cancel, { once: true });
    const aborted = new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('', 'AbortError')), { once: true });
    });
    const hardTimer = setTimeout(cancel, 180000);
    let idleTimer;
    function touchTimeout() {
      if (key !== epoch || signal.aborted || gestureEngine !== 'instant') return;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(cancel, 45000);
    }
    function onProgress(pct) {
      if (key !== epoch || signal.aborted || gestureEngine !== 'instant') return;
      if (pct <= lastProgressPct && !$('camProgress').hidden) return;
      lastProgressPct = pct;
      $('camProgressBar').style.width = pct + '%';
      hidden('camProgress', false);
      if ($('camState').textContent === '挥手已就绪') status(instantIdleStatus());
    }

    let detector;
    try {
      touchTimeout();
      onProgress(0);
      detector = await Promise.race([loadHands(onProgress, signal, touchTimeout), aborted]);
    } catch {
      cancel();
      if (key !== epoch) return;
      instantLoadState = 'failed';
      hidden('camProgress');
      gestureFeedback(instantIdleStatus(), '挥手已就绪');
      return;
    } finally {
      clearTimeout(idleTimer);
      clearTimeout(hardTimer);
      cameraSignal.removeEventListener('abort', cancel);
    }
    if (key !== epoch) return;
    clearTimeout(camTimer);
    gestureEngine = 'mediapipe';
    pip.classList.remove('detected');
    lastProgressPct = 100;
    $('camProgressBar').style.width = '100%';
    hidden('camProgress');
    lastSeen = lastSwipe = performance.now();
    gestureFeedback('精准手势已就绪 · 张掌展开 / 挥手切牌 / 捏合放大 / 握拳聚树（已缓存，下次秒开）', '精准手势就绪');

    function check() {
      if (key !== epoch || gestureEngine !== 'mediapipe') return;
      try {
        if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
          prevTS = max(prevTS + 1, performance.now());
          const r = detector.detectForVideo(video, prevTS);
          if (model.photos.length) feed(r.landmarks[0], prevTS, video.videoWidth / video.videoHeight);
        }
        camTimer = setTimeout(check, 55);
      } catch {
        // 运行中识别器异常也保留当前视频流，退回即时挥手。
        mp = null;
        try { detector.close(); } catch {}
        instantLoadState = 'failed';
        startInstantWave(key);
      }
    }
    check();
  }

  function toggleCamera() {
    if (isWeChat) return suggestBrowser();
    if (camBusy) { closeCam(); return; }
    if (cameraBlocked()) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      return cameraMessage(!window.isSecureContext
        ? '当前页面非 HTTPS 安全环境，无法调用相机。请使用 HTTPS 打开或直接滑动点按'
        : '此浏览器暂不支持调用相机。请直接滑动点按，或在系统浏览器中打开');
    }
    camBusy = true;
    camText('关闭手势');
    const key = ++epoch;
    return camera(key).catch(err => {
      if (key !== epoch) return;
      closeCam();
      cameraMessage(cameraError(err));
    });
  }

  // 必须在点击事件的同步调用栈中申请权限，不能先等待图片或模型。
  async function camera(key) {
    const mediaPromise = navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }
    });
    camController = new AbortController();
    const { signal } = camController;
    instantLoadState = 'loading';
    lastProgressPct = 0;
    hidden('camPip', false);
    pip.classList.add('loading');
    $('stage').classList.add('camera-on');
    gestureFeedback('正在请求摄像头权限 · 仅本机处理，不上传、不录音', '摄像头连接中…');
    action(0);
    measurePreview();
    const demoPromise = prepareCameraPhotos(signal);
    if (demoPromise) {
      const checkPhotos = () => {
        if (key === epoch && !model.photos.length) toast('示例图载入失败，请手动添加照片体验');
      };
      demoPromise.then(checkPhotos, checkPhotos);
    }
    let media;
    try { media = await mediaPromise; }
    catch (err) {
      if (key !== epoch) return;
      if (!['OverconstrainedError', 'ConstraintNotSatisfiedError'].includes(err.name)) throw err;
      media = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user' } });
    }
    if (key !== epoch) { media.getTracks().forEach(t => t.stop()); return; }
    stream = media;
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('autoplay', '');
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.setAttribute('x5-playsinline', 'true');
    video.srcObject = media;
    media.getVideoTracks()[0].onended = () => {
      if (key !== epoch) return;
      closeCam();
      cameraMessage('摄像头连接已中断，请重新开启手势，或直接滑动点按');
    };

    const playTimeout = new Promise((_, reject) => {
      camTimer = setTimeout(() => reject(new DOMException('', 'TimeoutError')), 45000);
    });
    await Promise.race([video.play(), playTimeout]);
    if (key !== epoch) return;
    clearTimeout(camTimer);
    startInstantWave(key);
    void upgradeGestures(key, signal);
  }
  on('camera', toggleCamera);
  on('gesture', toggleCamera);
  addEventListener('pagehide', () => { closeCam(); silence(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && camBusy) closeCam(); });
  // END SHARED CAMERA

  window.__starRingTest = {
    getState: () => ({
      mode, level, selected,
      cardsCount: model.photos.length,
      isWeChat, camBusy, webglOk, gestureEngine,
      camPipVisible: !pip.hidden, lastProgressPct, hasCachedMp: !!mpAssetBuffers,
      tier: engine?.tier || 'none',
      useBloom: !!engine?.useBloom,
      swiping: !!swipeAnim
    }),
    getHandLandmarkerClass: () => handLandmarkerCtor
  };

  // 对话框与 3D 烫金信笺
  function openDialog(id) {
    const d = $(id);
    if (d.hasAttribute('open')) return;
    try {
      if (typeof d.showModal !== 'function') throw new Error();
      d.showModal();
    } catch {
      d.setAttribute('open', '');
      d.classList.add('open-fallback');
      d.setAttribute('role', 'dialog');
      d.setAttribute('aria-modal', 'true');
      document.body.classList.add('dialog-open');
      d.querySelector('button')?.focus();
    }
    d.scrollTop = 0;
  }
  function closeDialog(id) {
    const d = $(id);
    try { if (typeof d.close === 'function') d.close(); } catch { /* 旧版内核 */ }
    d.removeAttribute('open');
    d.classList.remove('open-fallback');
    d.removeAttribute('aria-modal');
    document.body.classList.remove('dialog-open');
    if (id === 'letter') letterOpen3D = false;
  }
  function openLetter() {
    if (mode === 'wrapped' || busy) return;
    closeCam();
    silence();
    letterOpen3D = true;
    shootingStar = 0.001;
    say('dear', '亲爱的' + (model.to.trim() || '你') + '，');
    say('words', model.letter || model.title || '');
    say('signed', model.from || '');
    openDialog('letter');
  }

  on('back', () => closeDialog('letter'));
  on('again', () => { closeDialog('letter'); wrap(); reveal(); });
  on('unwrap', reveal);
  on('show', () => action(level === 2 ? 1 : level === 1 ? 2 : 1));
  on('prev', () => flip(-1));
  on('next', () => flip(1));
  on('fold', () => action(0));
  on('letterBtn', openLetter);
  on('mute', () => {
    muted = !muted;
    pressed('mute', muted);
    say('mute', muted ? '开启音乐' : '静音');
    if (muted) silence(); else music();
  });

  // 触控与鼠标交互（左右滑星尘切牌、轻点放大/还原、下滑磁吸聚树）
  let down = null;
  function pointerStart(e) {
    if (busy || e.isPrimary === false) return;
    down = { x: e.clientX, y: e.clientY };
    if (e.pointerId != null) {
      try { canvas.setPointerCapture?.(e.pointerId); } catch { /* 触摸回退 */ }
    }
  }
  function pointerEnd(e) {
    if (e.isPrimary === false || !down || busy) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    down = null;
    if (mode === 'wrapped') { reveal(); return; }
    if (!model.photos.length) {
      if (model.letter.trim() || model.title.trim()) openLetter();
      return;
    }
    if (abs(dx) > 30 && abs(dx) > abs(dy)) {
      flip(dx < 0 ? 1 : -1);
      return;
    }
    if (dy > 55 && abs(dy) > abs(dx)) {
      action(0);
      return;
    }
    if (level === 0) action(1, selected);
    else action(level === 2 ? 1 : 2, selected);
  }
  if (window.PointerEvent) {
    canvas.onpointerdown = pointerStart;
    canvas.onpointerup = pointerEnd;
    canvas.onpointercancel = () => { down = null; };
  } else {
    canvas.ontouchstart = e => pointerStart(e.touches[0]);
    canvas.ontouchend = e => { e.preventDefault(); pointerEnd(e.changedTouches[0]); };
    canvas.ontouchcancel = () => { down = null; };
    canvas.onmousedown = pointerStart;
    canvas.onmouseup = pointerEnd;
  }

  window.addEventListener('keydown', e => {
    if (busy || document.body.classList.contains('loading') || !$('giftError').hidden) return;
    const dialog = document.querySelector('dialog[open]');
    if (dialog) {
      if (e.key === 'Escape') closeDialog(dialog.id);
      return;
    }
    if (e.target.matches('textarea,input') || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowLeft') flip(-1);
    if (e.key === 'ArrowRight') flip(1);
    if (e.key === 'Escape') action(0);
    if (e.key === 'Enter' && !e.target.matches('button,a')) {
      if (mode === 'wrapped') reveal();
      else if (model.photos.length) action(level === 2 ? 1 : 2);
      else if (model.letter.trim() || model.title.trim()) openLetter();
    }
  });

  function fit() {
    if (camBusy) measurePreview();
    if (busy || !engine) return;
    const clientW = canvas.clientWidth || 360;
    const maxDpr = engine.isMobile ? 1.5 : 2;
    const capW = engine.isMobile ? 720 : 1080;
    const minW = engine.isMobile ? 450 : 540;
    const w = min(capW, max(minW, 9 * round(clientW * min(devicePixelRatio || 1, maxDpr) / 9)));
    const h = round(w * 16 / 9);
    if (canvas.width !== w || canvas.height !== h) {
      engine.resize(w, h);
    }
  }

  // 导出短片与保存贺卡（3D 实时引擎驱动）
  function fileStem() {
    const name = model.to.normalize('NFKC')
      .replace(/[\\/:*?"<>|\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, '')
      .replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '');
    return (name ? Array.from(name).slice(0, 24).join('') + '的' : '') + '星环3D礼物';
  }
  function ready() {
    if (importing || busy || exporting) { toast('请等当前操作完成'); return false; }
    return true;
  }
  function feedback(msg) { say('result', msg); toast(msg); }
  function save(blob, name = blob?.name) {
    try {
      if (!blob?.size) throw Error();
      const a = document.createElement('a');
      if (!('download' in a)) throw Error();
      const url = URL.createObjectURL(blob);
      a.href = url; a.download = name;
      document.body.appendChild(a);
      try { a.click(); }
      finally { a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
      feedback('已请求保存「' + name + '」。请查看下载列表。若没有文件，请在电脑浏览器中打开工坊再试。');
    } catch {
      feedback('当前窗口无法下载。请用电脑浏览器打开工坊再保存。');
    }
  }

  function renderExportFrame(t) {
    if (!engine) return;
    const n = model.photos.length;
    const hasLetter = !!(model.letter.trim() || model.title.trim());
    const cardDur = 3.2;
    const swipeDur = 1.05;
    const photoStart = 4.6;
    const photoEnd = n ? (photoStart + n * cardDur) : photoStart;
    const gatherEnd = photoEnd + 2.2;
    const ig = step(0, 2.4, t);
    const burst = n ? step(photoStart - .4, photoStart + .6, t) * (1 - step(photoEnd - .2, photoEnd + 1.1, t)) : 0;
    const ending = hasLetter ? step(gatherEnd - .4, gatherEnd + 1.4, t) : 0;

    const yaw = mix(-2.8, 0.45, step(0, 4.4, t)) * (1 - burst) + .06 * Math.sin(t * .6) * burst;
    const dist = 16.9 + (1 - ig) * 5.2 + 1.1 * burst + 1.0 * ending;
    const eye = [Math.sin(yaw) * dist, mix(-2.2, 1.55, ig) * (1 - burst) + .12 * burst, Math.cos(yaw) * dist];
    const target = [0, -.15 + .22 * burst, 0];
    const place = window.StarRing3D.computeFraming(eye, target, engine.camera.aspect || (9 / 16), 46);

    let cardsState = [];
    let swipeTrail = null;
    if (n && t >= photoStart - .1 && t <= photoEnd + .5) {
      const elapsed = max(0, t - photoStart);
      const idx = min(n - 1, floor(elapsed / cardDur));
      const localT = elapsed - idx * cardDur;
      const inSwipe = idx < n - 1 && localT > (cardDur - swipeDur);
      const tr = inSwipe ? clamp((localT - (cardDur - swipeDur)) / swipeDur) : 0;
      if (inSwipe) swipeTrail = { progress: tr, direction: 1, y: .36 };
      cardsState = window.StarRing3D.ObsidianGoldTreeEngine.computeSwipeDeckCards({
        activeIndex: idx,
        nextIndex: inSwipe ? idx + 1 : idx,
        transition: tr,
        enterProgress: idx === 0 ? clamp(localT / 1.0) : 1,
        exitProgress: idx === n - 1 ? clamp((t - (photoEnd - .45)) / .65) : 0,
        direction: 1,
        time: elapsed,
        zoomBoost: idx === n - 1 ? step(0.4, 2.0, localT) * 0.45 : 0,
        cardCount: n
      }, place);
    }

    const opening = hasLetter ? step(gatherEnd, gatherEnd + 1.1, t) : 0;
    const letterState = opening > 0 ? {
      visible: true,
      opacity: step(0, .55, opening),
      revealProgress: clamp((t - (gatherEnd + .4)) / 3.0),
      sheenPhase: (t - gatherEnd) / 2.4,
      ...place(.50, .46 + .14 * (1 - opening), 12 - 4.4 * opening, .68 * opening, 3.2,
        [-1.15 * (1 - opening), .28 * (1 - opening) + .03 * Math.sin(t * 1.4), -.08 * (1 - opening)])
    } : { visible: false };

    engine.setSceneState({
      time: t,
      igniteProgress: ig,
      vortexFactor: 1 - ig,
      explodeFactor: burst,
      cameraPos: eye,
      cameraTarget: target,
      treeDim: 1 - .34 * ending,
      treeOffsetZ: -2.0 * ending,
      shockwaveProgress: clamp((t - (photoEnd + .8)) / 1.1),
      shootingStarProgress: hasLetter ? clamp((t - (gatherEnd - .5)) / 1.1) : 0,
      swipeTrail,
      cards: cardsState,
      letter: letterState,
      hud: {
        topText: t < gatherEnd ? (model.to.trim() ? '送给 ' + model.to.trim() : model.title.trim()) : '',
        topAlpha: step(.6, 1.4, t) * (1 - step(gatherEnd - .4, gatherEnd, t)),
        bottomText: '',
        bottomAlpha: 0
      }
    });
    engine.render();
  }

  function exportDuration() {
    const n = model.photos.length;
    const hasLetter = !!(model.letter.trim() || model.title.trim());
    return 4.6 + n * 3.2 + 2.2 + (hasLetter ? 5.2 : 1.5);
  }

  async function record() {
    if (!ready() || !webglOk) return;
    if (!AudioCtx || !window.MediaRecorder || !canvas.captureStream) {
      toast('此浏览器不支持录制，可保存贺卡或使用 Chrome');
      return;
    }
    closeCam();
    sync3DLetter();
    busy = true;
    dock();
    let media, rec;
    const oldW = canvas.width, oldH = canvas.height, button = $('movie');
    const lock = [...document.querySelectorAll('button,input,textarea')];
    const disabled = lock.map(e => e.disabled);
    lock.forEach(e => e.disabled = true);
    try {
      const mime = ['video/mp4;codecs=avc1.420028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
        .find(v => MediaRecorder.isTypeSupported(v));
      if (!mime) throw Error('无兼容格式');
      engine.resize(720, 1280);
      renderExportFrame(0);
      media = canvas.captureStream(30);
      if (!ac || ac.state === 'closed') ac = new AudioCtx();
      await Promise.race([ac.resume(), new Promise((_, fail) => setTimeout(fail, 4000))]);
      if (ac.state !== 'running') throw Error('无法开启音乐');
      const dest = ac.createMediaStreamDestination();
      media.addTrack(dest.stream.getAudioTracks()[0]);
      const chunks = [];
      rec = new MediaRecorder(media, { mimeType: mime, videoBitsPerSecond: 8000000, audioBitsPerSecond: 144000 });
      const done = new Promise((ok, fail) => {
        rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        rec.onstop = ok;
        rec.onerror = fail;
      });
      score();
      rec.start();
      music(dest, true, true);
      const st = performance.now();
      const totalDur = exportDuration();
      await new Promise((resolve, reject) => {
        done.then(resolve, reject);
        function frame() {
          if (rec.state !== 'recording') return;
          try {
            const tm = (performance.now() - st) * .001;
            if (tm >= totalDur) return rec.stop();
            renderExportFrame(tm);
            button.textContent = '请留在本页 · ' + Math.ceil(totalDur - tm) + ' 秒';
            requestAnimationFrame(frame);
          } catch (error) { reject(error); }
        }
        frame();
      });
      if (!chunks.length) throw Error();
      save(new Blob(chunks, { type: rec.mimeType }), fileStem() + '.' + (mime.includes('mp4') ? 'mp4' : 'webm'));
    } catch {
      toast('此浏览器未能录制，可改用桌面 Chrome 或保存贺卡');
    } finally {
      try { if (rec?.state === 'recording') rec.stop(); } catch { /* 已关闭 */ }
      if (media) media.getTracks().forEach(t => t.stop());
      silence();
      engine.resize(oldW, oldH);
      button.textContent = '导出短片';
      busy = false;
      lock.forEach((e, i) => e.disabled = disabled[i]);
      dock();
    }
  }

  function picture() {
    if (!webglOk || !engine) { feedback('当前环境无法保存 3D 贺卡'); return; }
    const oldW = canvas.width, oldH = canvas.height;
    try {
      engine.resize(1080, 1920);
      const eye = [0, model.photos.length ? .15 : 1.5, 17.2];
      const target = [0, 0, 0];
      const place = window.StarRing3D.computeFraming(eye, target, 9 / 16, 46);
      const cardsState = model.photos.length ? window.StarRing3D.ObsidianGoldTreeEngine.computeSwipeDeckCards({
        activeIndex: selected, nextIndex: selected, transition: 0, enterProgress: 1, exitProgress: 0,
        direction: 1, time: 3.2, zoomBoost: 0.35, cardCount: model.photos.length
      }, place) : [];
      engine.setSceneState({
        time: 4.5, igniteProgress: 1, vortexFactor: 0, explodeFactor: model.photos.length ? 1 : 0,
        cameraPos: eye, cameraTarget: target, treeDim: 1, treeOffsetZ: 0,
        cards: cardsState, letter: { visible: false },
        hud: {
          topText: '致 ' + (model.to.trim() || '你'),
          topAlpha: 1,
          bottomText: model.title.trim() || (model.from.trim() ? ('来自 ' + model.from.trim()) : ''),
          bottomAlpha: (model.title.trim() || model.from.trim()) ? 0.95 : 0,
          topY: 0.095,
          bottomY: 0.84
        }
      });
      engine.render();
      canvas.toBlob(blob => save(blob, fileStem() + '.jpg'), 'image/jpeg', 0.95);
    } catch {
      feedback('此窗口无法保存图片，请换用系统浏览器。');
    } finally {
      engine.resize(oldW, oldH);
    }
  }

  // 照片压缩与管理（仅本机重绘，清除原文件名、EXIF 与 GPS）
  function surface(w, h) {
    const e = document.createElement('canvas');
    e.width = w; e.height = h;
    return e;
  }
  function encodeBlob(cv, mime, quality) {
    return new Promise((resolve, reject) => {
      try { cv.toBlob(resolve, mime, quality); }
      catch (error) { reject(error); }
    });
  }
  async function compress(image, smaller = false) {
    const width = image.naturalWidth, height = image.naturalHeight;
    const scale = min(1, (smaller ? 1120 : 1600) / max(width, height));
    const cv = surface(max(1, round(width * scale)), max(1, round(height * scale)));
    try {
      const c = cv.getContext('2d');
      c.fillStyle = '#fff';
      c.fillRect(0, 0, cv.width, cv.height);
      c.drawImage(image, 0, 0, cv.width, cv.height);
      const blob = await encodeBlob(cv, 'image/webp', smaller ? 0.67 : 0.84).catch(() => null);
      if (blob && blob.size && blob.type === 'image/webp') return blob;
      const jpeg = await encodeBlob(cv, 'image/jpeg', smaller ? 0.7 : 0.85);
      if (!jpeg?.size || jpeg.type !== 'image/jpeg') throw new Error('无法压缩照片');
      return jpeg;
    } finally { cv.width = cv.height = 1; }
  }
  async function photoFrom(blob, caption) {
    const src = URL.createObjectURL(blob);
    try { return { blob, src, caption, image: await decode(src) }; }
    catch (error) { URL.revokeObjectURL(src); throw error; }
  }
  async function importPhoto(file, caption) {
    if (file.type === 'image/svg+xml' || file.size > 55 * 1048576) throw new Error('格式或尺寸超限');
    const url = URL.createObjectURL(file);
    try { return await photoFrom(await compress(await decode(url)), caption); }
    finally { URL.revokeObjectURL(url); }
  }

  function writeInfo() {
    const n = model.photos.length;
    say('count', n + ' / 6');
    hidden('scatter', !n);
    hidden('clear', !n);
    $('add').disabled = n >= 6 || importing;
    $('loadDemo').disabled = n > 3 || importing;
    say('recipient', model.to.trim() ? '送给 ' + model.to.trim() : '你的暗夜黑金 3D 星环礼物');
    const bytes = model.photos.reduce((sum, p) => sum + p.blob.size, 0);
    say('info', n + ' 张照片 · 轻量 3D 离线文件约 ' + (0.65 + bytes * 4 / 3 / 1048576).toFixed(1) + ' MB');
  }
  function stepTo(send) {
    if (!ready()) return;
    closeCam();
    hidden('form', send);
    hidden('delivery', !send);
    pressed('write', !send);
    pressed('send', send);
    say('advance', send ? '返回制作' : '下一步 · 送出');
    writeInfo();
    $('tools').scrollTop = 0;
    if (matchMedia('(max-width: 800px)').matches) $('tools').scrollIntoView({ block: 'start' });
  }

  let replaceIndex = 0;
  function markEdited() {
    if (links.length) say('linkResult', '草稿已修改。下方链接仍包含之前的内容，请重新生成链接。');
  }
  function refresh(l = 0, index = 0, keepCamera = false) {
    markEdited();
    if (camBusy && !keepCamera) closeCam();
    sync3DPhotos();
    list();
    action(l, index);
  }
  function removePhoto(index) {
    const [removed] = model.photos.splice(index, 1);
    URL.revokeObjectURL(removed.src);
  }

  function list() {
    const box = $('photoList');
    box.textContent = '';
    writeInfo();
    model.photos.forEach((photo, i) => {
      const row = document.createElement('div'), thumb = document.createElement('button');
      row.className = 'entry';
      thumb.className = 'thumb';
      photo.image.alt = '查看第 ' + (i + 1) + ' 张照片';
      thumb.append(photo.image);
      thumb.onclick = () => {
        action(2, i);
        if (matchMedia('(max-width: 800px)').matches) $('stage').scrollIntoView({ block: 'center' });
      };
      const wrapDiv = document.createElement('div'), input = document.createElement('input');
      input.value = photo.caption;
      input.maxLength = 58;
      input.autocomplete = 'off';
      input.placeholder = '给照片写一句话…';
      input.setAttribute('aria-label', '第 ' + (i + 1) + ' 张的寄语');
      input.oninput = () => {
        markEdited();
        photo.caption = input.value;
        sync3DPhotos(i);
        action(1, i);
      };
      const controls = document.createElement('div');
      controls.className = 'row mini';
      function mkBtn(label, fn) {
        const b = document.createElement('button');
        b.textContent = label;
        b.onclick = () => { if (ready()) fn(); };
        controls.append(b);
      }
      function swap(j) {
        const a = model.photos;
        [a[i], a[j]] = [a[j], a[i]];
        refresh(1, j);
      }
      if (i) mkBtn('上移', () => swap(i - 1));
      if (i + 1 < model.photos.length) mkBtn('下移', () => swap(i + 1));
      mkBtn('替换', () => { replaceIndex = i; $('replace').click(); });
      mkBtn('删除', () => { removePhoto(i); refresh(); });
      wrapDiv.append(input, controls);
      row.append(thumb, wrapDiv);
      box.append(row);
    });
  }

  async function demoPhotoBlob(idx, signal) {
    if (window.STAR_RING_LOCAL_BUNDLE?.demos?.[idx]) {
      return new Blob([b64ToBytes(window.STAR_RING_LOCAL_BUNDLE.demos[idx])], { type: 'image/jpeg' });
    }
    return (await fetchAsset('demo/demo-' + (idx + 1) + '.jpg', signal)).blob();
  }

  async function addImages(input, replace = false, { keepCamera = false, targetLevel = 1, signal } = {}) {
    if (!ready()) return;
    const examples = ['初雪落满窗台的瞬间', '海边金色日落与帆影', '零点夜空里并肩看烟花'];
    const files = input ? Array.from(input.files) : examples;
    if (input) input.value = '';
    const total = min(files.length, replace ? 1 : 6 - model.photos.length);
    if (!total) return;
    if (!keepCamera) closeCam();
    importing = true;
    writeInfo();
    // 自动导入过程中关闭相机时，不留下只加载了一半的示例图。
    const added = keepCamera ? [] : model.photos;
    let errors = 0;
    try {
      // 仅小体积示例图并发读取，用户原图仍逐张压缩，限制手机峰值内存。
      const demos = input ? null : await Promise.allSettled(examples.slice(0, total).map((_, i) => demoPhotoBlob(i, signal)));
      for (let i = 0; i < total; i++) {
        if (signal?.aborted) return;
        say('count', '处理中 ' + (i + 1) + ' / ' + total);
        try {
          if (demos?.[i].status === 'rejected') throw demos[i].reason;
          const file = input ? files[i] : demos[i].value;
          const photo = await importPhoto(file, replace ? model.photos[replaceIndex].caption : input ? '' : examples[i]);
          if (replace) {
            removePhoto(replaceIndex);
            model.photos.splice(replaceIndex, 0, photo);
          } else {
            added.push(photo);
          }
        } catch { errors++; }
      }
      if (signal?.aborted) return;
      if (keepCamera) model.photos.push(...added);
      if (keepCamera && !errors) toast('已自动载入 3 张示例图体验手势');
      else if (keepCamera && errors) toast('部分示例图读取失败，请检查网络或自行添加照片');
      else if (errors) toast(errors + ' 张照片读取失败，请使用 JPG、PNG 或 WebP，单张不超过 55 MB');
      else if (files.length > total) toast('最多添加 6 张照片，已保留前 6 张');
    } finally {
      if (keepCamera && signal?.aborted) added.forEach(photo => URL.revokeObjectURL(photo.src));
      importing = false;
      refresh(model.photos.length ? targetLevel : 0, replace ? replaceIndex : 0, keepCamera);
    }
  }

  function fields() {
    const { style, to, from, title, letter } = model;
    return { style, to, from, title, letter };
  }
  function dataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function downloadGift(full) {
    exporting = true;
    feedback(full ? '正在打包本地手势资源与 3D 引擎，请稍候…' : '正在生成轻量 3D 离线礼物…');
    try {
      const shell = window.STAR_RING_LOCAL_BUNDLE?.offlineShell
        || await (await fetchAsset('offline-receiver.html')).text();
      if (!['__TITLE__', '__PAYLOAD__', '__MP__'].every(key => shell.includes(key))) throw new Error();
      const photos = await Promise.all(model.photos.map(async p => ({ caption: p.caption, src: await dataUrl(p.blob) })));
      let mpStr = '';
      if (full) {
        const parts = [];
        for (const data of await handAssets()) {
          const url = await dataUrl(new Blob([data]));
          parts.push(url.slice(url.indexOf(',') + 1));
        }
        mpStr = parts.join('.');
      }
      const values = {
        TITLE: '星环引力 · 暗夜黑金 3D ' + (full ? '手势礼物' : '星树礼物'),
        PAYLOAD: JSON.stringify({ ...fields(), photos }).replace(/</g, '\\u003c'),
        MP: mpStr
      };
      const html = shell.replace(/__(TITLE|PAYLOAD|MP)__/g, (_, key) => values[key]);
      save(new Blob([html], { type: 'text/html;charset=utf-8' }), fileStem() + (full ? '-3D手势版.html' : '-3D轻量版.html'));
    } catch {
      feedback('离线文件生成失败，请检查网络与可用存储空间，再试一次。');
    } finally { exporting = false; }
  }

  function fileAction(fn) {
    return () => {
      if (isWeChat) return feedback('点右上角，选择「在浏览器打开」后再下载文件。');
      if (ready()) return fn();
    };
  }

  // AES-256-GCM 端到端加密礼物链接 + 30 天过期 + 随时撤销
  const maxCipherBytes = config.maxCipherBytes || 8 * 1024 * 1024;
  const noBackend = '在线加密链接存储后端未启用；现在可直接点击下方「下载轻量 3D 离线礼物 HTML」发送给对方。';
  const keyError = '无法解密这份礼物：链接缺少密钥或密钥已被改动，请确认复制了包含 # 后的完整链接。';
  const expired = '这份礼物已过期（超过 30 天）或已被制作人撤销。';
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const giftAPI = (base, id = '') => base + '/api/gifts' + (id ? '/' + encodeURIComponent(id) : '');

  async function request(url, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      const response = await fetch(url, {
        ...options, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        redirect: 'error', signal: controller.signal
      });
      if (!response.ok) throw Object.assign(new Error('请求失败'), { status: response.status });
      if (options.method === 'DELETE') return;
      if (options.method === 'POST') return await response.json();
      if (Number(response.headers.get('Content-Length')) > maxCipherBytes) throw new Error();
      const cipher = await response.arrayBuffer();
      if (cipher.byteLength > maxCipherBytes) throw new Error();
      return cipher;
    } finally { clearTimeout(timer); }
  }

  async function encrypt(smaller = false) {
    const photos = [];
    for (const p of model.photos) {
      const blob = smaller ? await compress(p.image, true) : p.blob;
      photos.push({ caption: p.caption, mime: blob.type, bytes: new Uint8Array(await blob.arrayBuffer()) });
    }
    return window.StarRingCrypto.encryptGift({ ...fields(), photos });
  }

  const links = [];
  function renderLinks() {
    const current = links[0];
    hidden('linkBox', !current);
    $('shareUrl').value = current?.url || '';
    say('expiry', current ? '有效至 ' + current.expiry + ' · 离开本页后将无法主动撤销，请妥善保管完整链接。' : '');
    const previous = $('previousLinks');
    previous.textContent = '';
    for (const item of links.slice(1)) {
      const row = document.createElement('div'), button = document.createElement('button');
      row.className = 'apart';
      button.textContent = '撤销旧链接';
      button.onclick = () => revoke(item, button);
      row.append('旧版本 · ' + item.id.slice(-6) + ' · ' + item.expiry, button);
      previous.append(row);
    }
  }
  async function revoke(item, button) {
    if (!item || !ready()) return;
    button.disabled = exporting = true;
    try {
      await request(giftAPI(item.base, item.id), { method: 'DELETE', headers: { 'X-Delete-Token': item.deleteToken } });
    } catch (error) {
      if (![404, 410].includes(error.status)) {
        say('linkResult', '未能撤销，请保留本页，稍后重试。');
        return;
      }
    } finally { button.disabled = exporting = false; }
    links.splice(links.indexOf(item), 1);
    renderLinks();
    say('linkResult', '礼物已撤销或过期。各地同步可能稍有延迟。' + (links.length ? '下方为仍保留的链接。' : ''));
  }
  async function createLink() {
    if (!ready()) return;
    const base = apiBase();
    if (!base) return say('linkResult', noBackend);
    if (!window.crypto?.subtle) return say('linkResult', '当前环境无法加密，请用系统浏览器打开 HTTPS 页面。');
    $('createLink').disabled = exporting = true;
    const tooLarge = '加密后仍超过大小限制，请减少照片或缩短文字，也可下载离线礼物。';
    try {
      say('linkResult', '正在本机加密…');
      let encrypted = await encrypt();
      if (encrypted.cipherBytes.byteLength > maxCipherBytes) {
        say('linkResult', '正在缩小照片并重新加密…');
        encrypted = await encrypt(true);
      }
      if (encrypted.cipherBytes.byteLength > maxCipherBytes) return say('linkResult', tooLarge);
      say('linkResult', '正在上传密文…');
      const { id, expiresAt, deleteToken } = await request(giftAPI(base), {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: encrypted.cipherBytes
      });
      if (!/^[\w-]{16}$/.test(id) || !/^[\w-]{43}$/.test(deleteToken)) throw new Error();
      const url = new URL(workshop);
      url.searchParams.set('g', id);
      if (local && base !== location.origin && query.has('api')) url.searchParams.set('api', base);
      url.hash = 'k=' + encrypted.keyB64Url;
      const expiry = new Date(expiresAt || Date.now() + (config.ttlDays || 30) * 86400000).toLocaleDateString('zh-CN');
      links.unshift({ base, id, url: url.href, expiry, deleteToken });
      renderLinks();
      say('linkResult', '链接已生成，请只发给收礼人。');
    } catch (error) {
      let message = '暂时无法生成链接，请检查网络后再试，或下载离线礼物。';
      if (error.status === 429) message = '生成次数已达上限，请稍后重试。';
      else if (error.status === 413) message = tooLarge;
      else if (error.status === 415 || error.status === 400) message = '密文格式校验未通过，请刷新页面后重试，或下载离线礼物。';
      else if (error.status === 403) message = '当前来源未获存储服务授权，请检查配置，或下载离线礼物。';
      else if (error.status >= 500) message = '加密存储服务暂时繁忙（HTTP ' + error.status + '），请稍后重试，或下载离线礼物。';
      else if (error.name === 'AbortError' || !error.status) message = '连接加密服务超时或当前网络受限，请稍后重试，或下载离线礼物。';
      say('linkResult', message);
    } finally { $('createLink').disabled = exporting = false; }
  }
  async function copyLink() {
    const input = $('shareUrl');
    try { await navigator.clipboard.writeText(input.value); }
    catch {
      input.focus(); input.select(); input.setSelectionRange(0, input.value.length);
      try { if (!document.execCommand('copy')) throw new Error(); }
      catch { return toast('已选中完整链接，请长按复制'); }
    }
    toast('已复制完整链接');
  }

  function initEditor() {
    if ($('repo') && config.repoUrl) $('repo').href = config.repoUrl;
    if ($('doubao') && config.doubaoZipUrl) $('doubao').href = config.doubaoZipUrl;
    for (const [id, key] of [['to', 'to'], ['from', 'from'], ['title', 'title'], ['letterText', 'letter']]) {
      $(id).value = '';
      $(id).oninput = () => {
        markEdited();
        model[key] = $(id).value;
        if (key === 'title' && model.photos.length) sync3DPhotos();
      };
    }
    on('guide', () => { closeCam(); openDialog('help'); });
    on('closeHelp', () => closeDialog('help'));
    on('write', () => stepTo(false));
    on('send', () => stepTo(true));
    on('advance', () => stepTo($('delivery').hidden));
    on('add', () => { if (ready()) $('files').click(); });
    on('loadDemo', () => addImages(null));
    $('files').onchange = () => addImages($('files'));
    $('replace').onchange = () => addImages($('replace'), true);
    on('scatter', () => action(level ? 0 : 1));
    on('clear', () => {
      if (!ready()) return;
      while (model.photos.length) removePhoto(0);
      refresh();
    });
    let before = 0;
    on('preview', () => {
      if (!ready()) return;
      before = scrollY;
      document.body.className = 'view previewing';
      wrap();
      window.scrollTo(0, 0);
      fit();
    });
    on('exit', () => {
      closeCam();
      silence();
      document.body.className = 'writer';
      mode = 'manual';
      ignite = 1;
      action(0);
      window.scrollTo(0, before);
      fit();
    });
    on('createLink', createLink);
    on('copyLink', copyLink);
    on('deleteGift', () => revoke(links[0], $('deleteGift')));
    on('giveLight', fileAction(() => downloadGift(false)));
    on('give', fileAction(() => downloadGift(true)));
    on('picture', fileAction(picture));
    on('movie', fileAction(record));
    const canRecord = !!(window.MediaRecorder && AudioCtx && canvas.captureStream && webglOk);
    say('compat', canRecord ? '录制期间请留在此页。优先保存 MP4，浏览器不支持时保存 WebM。' :
      '当前浏览器无法录制。请保存贺卡，或使用电脑上的新版 Chrome 导出短片。');
    $('movie').disabled = !isWeChat && !canRecord;
    list();
  }

  function showError(message) {
    hidden('stage');
    say('errorText', message);
    hidden('giftError', false);
    hidden('giftLoading');
    document.body.classList.remove('loading');
    $('goWorkshop').focus();
  }

  async function receive() {
    const id = query.get('g'), key = location.hash.slice(1).replace(/^k=/, '');
    const base = apiBase() || (local ? location.origin : '');
    const crypto = window.StarRingCrypto;
    try {
      if (key.length !== 43 || crypto.base64UrlToBytes(key).length !== 32) throw new Error();
    } catch { return showError(keyError); }
    if (!id || !/^[\w-]{16}$/.test(id)) return showError(expired);
    if (!base) return showError('此站点暂未接入礼物存储，请向制作人索取离线文件。');
    if (!window.crypto?.subtle) return showError('当前环境无法解密，请在系统浏览器中打开完整 HTTPS 链接。');
    let cipher;
    try { cipher = await request(giftAPI(base, id)); }
    catch (error) {
      if ([404, 410].includes(error.status)) return showError(expired);
      if (error.name === 'AbortError' || !error.status) {
        return showError('连接加密服务超时或当前网络受限，请检查网络后刷新重试，或向制作人索取离线礼物。');
      }
      return showError('暂时无法读取礼物（HTTP ' + error.status + '），请稍后刷新重试。');
    }
    try {
      const gift = await crypto.decryptGift(cipher, key);
      const photos = [];
      for (const p of gift.photos) photos.push(await photoFrom(new Blob([p.bytes], { type: p.mime }), p.caption));
      Object.assign(model, gift, { photos });
      return true;
    } catch { return showError(keyError); }
  }

  function init3DEngine() {
    try {
      const api = window.StarRing3D;
      if (!api || !api.isWebGLAvailable()) throw new Error('WebGL unavailable');
      const tier = api.detectTier();
      engine = new api.ObsidianGoldTreeEngine(canvas, { tier });
      const initW = tier === 'mobile' ? 540 : 720;
      engine.init({ width: initW, height: round(initW * 16 / 9) });
      webglOk = true;
      hidden('webglFallback', true);
    } catch {
      webglOk = false;
      engine = null;
      hidden('webglFallback', false);
    }
  }

  async function init() {
    if (!isFileProto) {
      $('goWorkshop').href = $('makeOne').href = workshop;
    }
    if (!author && !(await receive())) return;
    init3DEngine();
    if (model.photos.length) sync3DPhotos();
    if (author) initEditor();
    else wrap();
    fit();
    dock();
    hidden('giftLoading');
    document.body.classList.remove('loading');
    start = last = performance.now();
    addEventListener('resize', fit);
    if (webglOk) renderInteractiveFrame(0, 0.016);
    requestAnimationFrame(tick);
  }

  init().catch(() => showError('资源加载失败，请检查网络后刷新页面。'));
})();
