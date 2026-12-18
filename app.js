// 星环引力 | 原创程序使用 MIT 许可，内嵌素材单独说明。
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const on = (id, fn) => $(id).onclick = fn;
  const hidden = (id, value = true) => $(id).hidden = value;
  const config = window.STAR_RING_CONFIG;
  const query = new URLSearchParams(location.search);
  const author = !query.has('g');
  const isWeChat = /MicroMessenger/i.test(navigator.userAgent);
  const browserTip = '点右上角，在浏览器打开可用手势';
  const assets = ['vision_bundle.mjs', 'vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'hand_landmarker.task'];
  const apiBase = () => ((config.getApiBase ? config.getApiBase() : config.apiBase) || '').replace(/\/+$/, '');
  const workshop = location.origin + location.pathname;
  const model = {style: 1, to: '', from: '', title: '', letter: '', photos: []};
  let cards = [], hits = [], handLandmarkerCtor = null;
  let mode = author ? 'manual' : 'wrapped', level = 0, selected = 0, pos = 0, opened = 0, zoom = 0;
  let start = 0, born = 0, last = 0, busy = false, importing = false, exporting = false, toastId;
  const pressed = (id, value) => $(id).setAttribute('aria-pressed', String(value));
  const say = (id, message) => $(id).textContent = message;

  function decode(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('图片解码失败'));
      image.src = src;
    });
  }
  async function fetchAsset(path) {
    const response = await fetch('./assets/' + path, {mode: 'same-origin'});
    if (!response.ok) throw new Error('本地资源不可用');
    return response;
  }

  // 画布、发光材质和通用数学函数
  const W = 1080, H = 1920, X = 514, pi = Math.PI, tau = 2 * pi;
  const {sin, cos, abs, min, max, exp, floor, round, hypot} = Math;
  const canvas = $('night');
  let out = canvas.getContext('2d', {alpha: false});
  let ctx = out, seed = 87325;
  const proxy = surface(540, 960), proxyCtx = proxy.getContext('2d'); proxyCtx.scale(.5, .5);
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223)>>>0;
    return seed / 4294967296
  }
  const range = (l, h) => l + (h - l) * rand(), clamp = x => max(0, min(1, x)), lerp = (a, b, t) => a + (b - a) * t, smooth =
    x => (x = clamp(x), x * x * (3 - 2 * x)), step = (a, b, x) => smooth((x - a) / (b - a)), mod = x => x - floor(x);
  function rgb(h) {
    const a = parseInt(h.slice(1), 16);
    return [a>>16, (a>>8) & 255, a & 255]
  }
  const col = (a, k = 1) => 'rgba(' + a.map(v => round(min(255, max(0, v)))).join(',') + ',' + clamp(k) + ')';
  const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  const rgba = (h, k) => col(rgb(h), k);
  const gold = rgb('#ffa62e'), ice = rgb('#d4efff');
  function surface(w = W, h = H) {
    const e = document.createElement('canvas');
    e.width = w;
    e.height = h;
    return e
  }
  function build(w, h, draw, e = surface(w, h)) {
    const prev = ctx;
    ctx = e.getContext('2d');
    try { draw(); } finally { ctx = prev; }
    return e
  }
  function stops(g, s) {
    for (let i = 0; i < s.length; i++) {
      const z = s[i];
      if (typeof z === 'string')g.addColorStop(i / (s.length - 1), z);
      else g.addColorStop(z[0], z[1])
    }
    return g
  }
  const lin = (x, y, u, v, s) => stops(ctx.createLinearGradient(x, y, u, v), s), rad = (x, y, r, s) => stops(ctx.createRadialGradient(x,
    y, 0, x, y, r), s);
  function rect(x, y, w, h, c) {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h)
  }
  function dot(x, y, r, c) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fillStyle = c;
    ctx.fill()
  }
  function path(p) {
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2)ctx.lineTo(p[i], p[i + 1])
  }
  function poly(p, c) {
    path(p);
    ctx.closePath();
    ctx.fillStyle = c;
    ctx.fill()
  }
  function stroke(c, w) {
    ctx.lineWidth = w;
    ctx.strokeStyle = c;
    ctx.stroke()
  }
  function line(p, c, w = 1) {
    path(p);
    stroke(c, w)
  }
  function haze(x, y, w, h, c, k) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w, h);
    rect(-1, -1, 2, 2, rad(0, 0, 1, [col(c, k), [.28, col(c, k * .76)], [.66, col(c, k * .25)], col(c, 0)]));
    ctx.restore()
  }
  function sprite(s, x, y, r, a = 1, b = r) {
    if (a <= 0 || r <= 0)return;
    ctx.globalAlpha = clamp(a);
    ctx.drawImage(s, x - r, y - b, r * 2, b * 2);
    ctx.globalAlpha = 1
  }
  function bloom(c, p = 1) {
    return build(240, 240, () => {
      const s = [];
      for (let i = 0; i <= 40; i++) {
        let t = i / 40;
        s.push([t, col(mix(c, [255, 250, 208], .72 * exp(-t * 11)), p * (exp(-t * 6.2) * .72 + .26 * exp(-t * 21) + .12 * (1 - t) ** 2) * (1 - t))])
      }
      rect(0, 0, 240, 240, rad(120, 120, 120, s))
    })
  }
  const glow = bloom(gold), cool = bloom(ice), amber = bloom([255, 113, 24]), white = bloom([255, 247, 207]);
  function gleam(x, y, r, a, rot = 0, b = 1.22) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(r, r * b);
    ctx.globalAlpha = clamp(a);
    poly([0, -1, .054, -.115, 1, 0, .054, .095, 0, 1, -.056, .1, -1, 0, -.057, -.1], '#fffbe4');
    ctx.restore()
  }
  // 光场、透视与镜面。所有材质都在本地生成。
  const S = 516, SY = 889, lilac = bloom([159, 69, 255], 1.4);
  let background, A = 0, F = 0;
  const sparkle = build(136, 136, () => {
    sprite(white, 68, 68, 68, .85);
    gleam(68, 68, 48, .92, -.08);
    gleam(68, 68, 26, .88, .72)
  });
  function light(x, y, r, s = glow, k = 1) {
    sprite(s, x, y, r, k)
  }
  function cross(x, y, r, k = 1) {
    sprite(sparkle, x, y, r, k)
  }
  function pt(x, y, z) {
    let k = 2350 / (2350 - z);
    return [S + x * k, SY + (y - SY) * k, z, k]
  }
  function polar(r, y, angle) {
    return pt(r * sin(angle), y, r * cos(angle))
  }
  let vault;
  function backplate() {
    const s0 = seed;
    seed = 17432;
    let bg = build(W, H, () => {
      ctx.drawImage(vault, 0, 0, W, H);
      haze(S, 960, 521, 730, rgb('#422284'), .14);
      for (let j = 0; j < 861; j++) {
        let x = rand() * W, y = rand() * 1460, d = rand() ** 6;
        dot(x, y, .4 + d * 1.55, col(ice, rand() * .75));
        if (d > .83)light(x, y, 21, cool, .47);
        if (j % 43 === 1)cross(x, y, range(7, 18), .57)
      }
    });
    seed = s0;
    return bg
  }
  let raindrops = Array.from({length : 196}, () => [rand(), rand(), rand(), rand()]);
  function world(s, f) {
    A = s;
    F = f;
    ctx = out;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if (!background) background = backplate();
    ctx.drawImage(background, -11 + sin(s * .67) * 9, -3, 1102, 1923);
    ctx.globalCompositeOperation = 'lighter';
    for (let [x, y, d, r] of raindrops) {
      let u = x * 1140 - 30 + 33 * sin(s * .5 + d * 26), v = mod(y - s * (.024 + .046 * r)) * 1590;
      light(u, v, d * 28 + 3, r > .5 ? glow : cool, .36);
      if (r > .84)cross(u, v, 19 * d, .5)
    }
    ctx.globalCompositeOperation = 'source-over'
  }
  const burstBits = Array.from({length : 184}, () => [rand() * tau, rand(), rand(), rand()]);
  function explosion(x, y, q, s = glow, extent = 1) {
    if (q <= 0 || q > 2.5)return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const a = step(0, .17, q) * (1 - step(.2, 1.02, q));
    light(x, y, 583, s, a);
    light(x, y, 187, white, a);
    gleam(x, y, 145, a, .13, 1);
    for (let [ang, r, d, n] of burstBits) {
      let k = q * (.73 + .94 * d), L = extent * r * 486 * (1 - Math.exp(-2 * k)), p = x + cos(ang) * L, v = y + sin(ang) * L * .66 + 86 * k * k,
        b = 1 - step(.58, 1.97, k);
      if (!b)continue;
      line([p, v, p - cos(ang) * r * 19 * b, v - sin(ang) * r * 15 * b - 8 * k], col(ice, b * .7), n * 2 + .3);
      light(p, v, 35 * n, s, .65 * b);
      if (r > .83)cross(p, v, 19 * n, b)
    }
    ctx.restore()
  }
  function topStar(q, y = 381) {
    if (q <= 0)return;
    const x = S + 6 * sin(A * 1.27), r = (84 + sin(A * 3) * 3) * q;
    ctx.save();
    ctx.translate(x, y + 4 * cos(A * 2));
    ctx.globalCompositeOperation = 'lighter';
    light(0, 0, r * 4.3, glow, .88);
    light(0, 0, r * 1.86, white, .5);
    ctx.globalCompositeOperation = 'source-over';
    const tips = [], c = ['#d7732b', '#ffe28e', '#fffea3'];
    for (let j = 0; j < 10; j++) {
      let b = j * pi / 5 - pi * .5, d = j % 2 === 0 ? r : r * .44;
      tips.push([d * cos(b) * (.94 + .06 * cos(2 * A)), d * sin(b), d * sin(b + A)])
    }
    for (let j = 0; j < 10; j++) {
      let [a, b, z] = tips[j], [u, v] = tips[(j + 1) % 10], center = [sin(A * 2) * r * .21, cos(2 * A) * r * .12];
      poly([...center, a, b, u, v], lin(a, b, ...center, j % 2 ? ['#ffffff', c[2], c[0]] : [c[0], c[1], '#ffffff']));
      line([...center, a, b, u, v], '#fffce7ec', 1.8);
      if (j % 2 === 0)cross(a, b, r * .46, .85)
    }
    ctx.globalCompositeOperation = 'lighter';
    cross(0, 0, r * .68, .85);
    ctx.restore()
  }
  function beam(p, q, color, w = 1) {
    line([p[0], p[1], q[0], q[1]], color, w)
  }
  function strand(pts, c, w = 1) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let j = 1; j < pts.length; j++)ctx.lineTo(pts[j][0], pts[j][1]);
    stroke(c, w)
  }
  function fireline(pts, shade, core, w = 1, a = 1) {
    if (w >= 2) {
      ctx.globalAlpha = .15 * a;
      strand(pts, shade, w * 8)
    }
    ctx.globalAlpha = .51 * a;
    strand(pts, shade, w * 3.4);
    ctx.globalAlpha = a;
    strand(pts, core, w);
    ctx.globalAlpha = 1
  }
  const sprites = ['#39eaff', '#a7ffff', '#7eafff', '#fff5ba', '#ff962b', '#ee9bff', '#ff92aa', '#ffffff'].map(h => build(96,
    96, () => {
    let colr = rgb(h);
    rect(0, 0, 96, 96, rad(48, 48, 48, [col(ice, 1), [.095, h], [.23, col(colr, .85)], [.43, col(colr, .33)], [.67, col(colr,
      .09)], col(colr, 0)]));
  }));
  function pixel(x, y, r, h, a = 1) {
    if (a < .01 || x < -60 || x > 1140 || y < 0 || y > 1810)return;
    ctx.globalAlpha = clamp(a);
    ctx.drawImage(sprites[h], x - r, y - r, 2 * r, 2 * r);
    ctx.globalAlpha = 1
  }
  function twinkle(p, r, h, b) {
    pixel(p[0], p[1], r * p[3], h, b)
  }
  function stillScatter(p, q, z, amount) {
    if (amount < .001)return p;
    let ang = q + A * (z - .44), s = sin(pi * amount);
    return [lerp(p[0], 520 + sin(ang) * z * 1060, amount) + s * 130 * cos(q), lerp(p[1], 900 + cos(q * 4) * 842, amount) - s * 121,
      p[2], p[3]]
  }
  // 引力场中的尘埃盘。每道旋臂根据质量与半径从倾斜星盘提升。
  const worlds = [['#f9cb7e', '#ffedd9', '#ab442e', '#390e46'], ['#7349fc', '#f0a6ff', '#4624b3', '#251452'], ['#2073ce',
    '#b6faff', '#3822a8', '#0a1235'], ['#df7860', '#ffdf9a', '#c54458', '#500d43']].map(([base, high, dark, rim], n) => build(356,
    356, () => {
    const x = 178, y = 178;
    ctx.translate(x, y);
    ctx.rotate(-.43 + n * .25);
    dot(0, 0, 149, rad(-47, -66, 235, [high, base, dark, rim]));
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, 148, 0, tau);
    ctx.clip();
    for (let k = -160; k < 160; k += .94) {
      let bright = sin(k * .27 + sin(k * .04) * 6) + sin(k * .085) + range(-.86, .86);
      let pts = [];
      for (let x = -158; x <= 160; x += 4)pts.push(x, k + sin(x * .06 + k * .15) * 3 + 24 * cos(x * .009) + 3 * sin(k * .4 + x * .16))
      line(pts, rgba(bright > 0 ? high : dark, abs(bright) * .19), 1.9)
    }
    haze(70, 72, 207, 179, rgb(rim), .91);
    haze(-82, -94, 120, 110, rgb(high), .63);
    ctx.beginPath();
    ctx.arc(0, 0, 145, pi * .87, pi * 1.79);
    stroke(high, 7);
    ctx.beginPath();
    ctx.arc(0, 0, 147, pi * .88, pi * 1.79);
    stroke('#fffbe3', 2.4);
    ctx.restore()
  }));
  const grains = Array.from({length : 11200}, (_, j) => {
    let u = rand() ** .674, b = rand(), w = (rand() + rand() + rand() - 1.5) * (j % 5 === 2 ? 2.2 : 1), q = rand(), ang =
      rand() * tau;
    return {u, b, w, q, ang, id : j, phi : (j % 4) * pi / 2 + u * 6.98 + w * .61}
  });
  const visibleGrains = grains.filter(g => g.id % 3 === 0 || g.id % 89 === 0 || g.id % 37 === 0);
  function gain(u, t) {
    return step(.71 + (1 - u) * 1.45, 3.97 + (1 - u) * 1.36, t)
  }
  function constellation(u, b, w, phi, t) {
    const k = gain(u, t), a = lerp(phi + t * (.52 + .43 * (1 - u)), u * 37.67 + t * .92 + sin(u * 10) * .6 + w * 1.72 + (b > .63
      ? b * 9 : 0), k), r = lerp(u * 447, 22 + u * 387 + sin(u * 31 + 1) * 18, k) * (1 + w * .17 - (b > .63 ? (.64 - b) * (-1.55) * k
      : 0));
    const x = sin(a) * r, z = cos(a) * r;
    const y = lerp(926 - .39 * x + z * .394 + w * 53, 425 + u * 937 + z * .067 + w * (32 + 86 * u), k);
    return pt(x, y, z)
  }
  function saturnOrbit(t, front, opacity) {
    if (opacity <= 0)return;
    let tilt = -.416 + .092 * sin(t * .99);
    for (let j = 0; j < 27; j++) {
      let r = 419 + j * 3.92 + (j > 18 ? 16 : j > 12 ? 10 : 0), list = [];
      for (let n = 0; n <= 146; n++) {
        let b = pi * (n / 146 - .5) + (front ? 0 : pi), z = r * cos(b), x = r * sin(b), a = z * .173;
        list.push(pt(x * cos(tilt) - a * sin(tilt), 984 + x * sin(tilt) + a * cos(tilt), z))
      }
      let k = (j % 5 === 0 ? 1 : .13 + .46 * cos(37.5 * j) ** 2) * opacity;
      if (j % 7 === 0)fireline(list, '#ff761b', '#fff4b1', 2.5, k);
      else {
        ctx.globalAlpha = k;
        strand(list, j % 3 === 0 ? '#ff8d42' : '#ffe59a', 1.85);
        ctx.globalAlpha = 1
      }
      for (let n = 0; n < 16; n++) {
        let p = list[(n * 47 + round(t * 19) + j * 59) % 146];
        twinkle(p, 4 + sin(8 * j + n) * 2, 4, opacity * .55);
        if (n === 11 && j % 6 === 0)cross(p[0], p[1], 18, opacity * .8)
      }
    }
  }
  function planets(t, front) {
    const p = step(.7, 4.7, t);
    for (let [j, u, r, id] of [[1, .34, 60, 1], [2, .55, 47, 2], [3, .68, 48, 0], [4, .83, 38, 3], [5, .16, 38, 0], [6, .75,
      32, 2], [7, .94, 41, 1]]) {
      let a = j * 2.43 + t * (.24 + .07 * j), d = (.72 + .14 * sin(j)) * p;
      let h = lerp(302 + j * 26, 117 + 372 * u, d), x = sin(a) * h, z = cos(a) * h;
      if (front !== (z >= 0))continue;
      let [v, y, dep, k] = pt(x, lerp(942 - x * .37 + z * .577, 426 + u * 949 + z * .28, p), z);
      let size = k * r * (1 - .8 * F);
      ctx.globalCompositeOperation = 'source-over';
      light(v, y, size * 2.9, j % 2 ? lilac : glow, .71);
      sprite(worlds[id], v, y, size * 1.18, 1 - F);
      cross(v - size * .6, y - size * .75, size * .58, 1 - F);
      ctx.globalCompositeOperation = 'lighter'
    }
  }
  function galaxy(t) {
    const k = step(1.1, 5.1, t);
    ctx.globalCompositeOperation = 'lighter';
    saturnOrbit(t, false, k * (1 - F));
    planets(t, false);
    let n = 1 - step(1.41, 3.53, t);
    light(S, 921, 538, glow, n);
    light(S, 921, 226, white, n * .85);
    for (let j = 0; j < 15; j++) {
      let r = j * 25 + 163, pts = [];
      for (let i = 0; i <= 105; i++) {
        let u = i * tau / 105;
        pts.push(pt(sin(u) * r, 926 - .39 * sin(u) * r + cos(u) * r * .394, cos(u) * r))
      }
      ctx.globalAlpha = n * (j % 3 ? .26 : .58);
      strand(pts, '#ffa339', j % 3 ? 1.2 : 2.3);
      ctx.globalAlpha = 1
    }
    for (let q = 0; q < 18; q++) {
      let v = q / 18, sp = t * .39 + q * 2.4;
      light(S + 36 * v * cos(sp), 424 + v * 986, 103 + 364 * v, q % 3 ? amber : lilac, k * .25 * (1 - F));
    }
    for (const g of visibleGrains) {
      let {u, b, w, q, ang, id, phi} = g;
      let p = constellation(u, b, w, phi, t), [x, y, z, d] = stillScatter(p, ang, b, F);
      let heat = (.49 + .18 * sin(t * 4.35 + ang) + .14 * cos(phi * 43.3)) * d * (1 - .66 * F);
      if (id % 37 === 0)light(x, y, 131, id % 4 ? amber : lilac, heat * .48);
      if (id % 89 === 0)cross(x, y, 33 * q + 10, heat);
      if (id % 13 === 0)beam([x, y], constellation(u, b, w, phi, t - .082), rgba(id % 2 ? '#e590ff' : '#ffb04b', heat * .42 * (1 - F)),
        1.3);
      pixel(x, y, (2.42 + q ** 3 * 10.15) * d, id % 11 === 0 ? 5 : id % 13 === 0 ? 2 : id % 5 === 0 ? 3 : 4, heat)
    }
    ctx.globalCompositeOperation = 'source-over';
    for (let j = 0; j < 900; j++) {
      let {u, b, w, phi, ang} = grains[j], p = constellation(u, b, w, phi, t);
      let v = (.8 + sin(ang + t * 4) * .18) * (1 - F);
      pixel(p[0], p[1], 5.6 + 9.5 * b, j % 3 === 0 ? 3 : 4, v)
    }
    for (let j = 0; j < 5; j++) {
      let a = [];
      for (let i = 0; i <= 440; i++) {
        let u = i / 440, ang = t * .92 + u * 37.67 + sin(10 * u) * .6 + j * .092;
        a.push(polar((28 + 411 * u) * (1.03 + j * .012), 427 + u * 941 + cos(ang) * (21 + 41 * u), ang))
      }
      fireline(a, '#f37634', '#fff5a3', j ? 1 : 2.2, (1 - F) * k * (j ? .15 : .54))
    }
    saturnOrbit(t, true, k * (1 - F));
    planets(t, true);
    if (t > 2.05 && t < 5.56) {
      let p = step(2.05, 5.21, t), tail = [];
      for (let i = 0; i < 89; i++) {
        let u = clamp(1 - p + i * .002), a = 21 * u + 4.5;
        tail.push(polar(467 * u, 374 + 1020 * u, a))
      }
      const opacity = 1 - step(5.25, 5.54, t);
      ctx.globalCompositeOperation = 'lighter';
      fireline(tail, '#fb8521', '#fff6cd', 4, opacity);
      for (let j = 0; j < 89; j += 3)light(tail[j][0], tail[j][1], 90, glow, .48 * (1 - j / 89) * opacity);
      cross(...tail[0].slice(0, 2), 84, opacity)
    }
    ctx.globalCompositeOperation = 'source-over';
    topStar(step(4.84, 5.4, t) * (1 - F), 358);
    explosion(S, 379, t - 5.16, glow)
  }
  // 相纸排版、手指命中和景深投影
  const serif = '"Songti SC","STSong","Noto Serif CJK SC","SimSun",serif';
  function textAt(t, x, y, s, width, c = '#122f58', font = serif, bold = 600) {
    ctx.save();
    ctx.font = bold + ' ' + s + 'px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (ctx.measureText(t).width > width)ctx.font = bold + ' ' + max(24, Math.floor(s * width / ctx.measureText(t).width)) + 'px ' + font;
    ctx.fillStyle = c;
    ctx.fillText(t, x, y, width);
    ctx.restore()
  }
  function lines(t, x, y, s, w, count, color) {
    ctx.save();
    ctx.font = '600 ' + s + 'px ' + serif;
    const arr = [];
    let line = '';
    for (let c of Array.from(t)) {
      if (c === '\n' || ctx.measureText(line + c).width > w) {
        arr.push(line);
        line = ''
      }
      if (c !== '\n')line += c
    }
    arr.push(line);
    arr.slice(0, count).forEach((l, i) => textAt(l + (i === count - 1 && arr.length > count ? '…' : ''), x, y + (i - (min(arr.length,
      count) - 1) / 2) * s * 1.28, s, w, color));
    ctx.restore()
  }
  function cacheCards(only = -1) {
    cards = model.photos.map(({image: pic}, i) => {
      if (only >= 0 && i !== only && cards[i]) return cards[i];
      return build(760, 906, () => {
        rect(0, 0, 760, 906, lin(0, 0, 760, 906, ['#fffef9', '#fff8ea', '#fffdf6']));
        const z = min(702 / pic.naturalWidth, 696 / pic.naturalHeight), w = pic.naturalWidth * z, h = pic.naturalHeight * z;
        ctx.save();
        ctx.beginPath();
        ctx.rect(29, 30, 702, 696);
        ctx.clip();
        // 无论浏览器是否支持模糊，原图只画一次。横竖余白均用暖色相纸。
        rect(29, 30, 702, 696, lin(29, 30, 610, 736, ['#faecd6', '#fff9ee', '#f5e5ce']));
        if (h < 582) {
          for (const yy of [30 + (696 - h) * .25, 726 - (696 - h) * .25]) {
            line([281, yy, 360, yy], '#c39960', 1.8);
            line([400, yy, 479, yy], '#c39960', 1.8);
            poly([380, yy - 12, 383, yy - 3, 391, yy, 383, yy + 3, 380, yy + 12, 377, yy + 3, 369, yy, 377, yy - 3], '#b9894a');
          }
        }
        ctx.drawImage(pic, 380 - w / 2, 378 - h / 2, w, h);
        ctx.restore();
        const msg = model.photos[i]?.caption || model.title || '';
        const count = Array.from(msg).length;
        const balanced = (count > 14 && count <= 26 && msg.includes('，')) ? msg.replace('，', '，\n') : msg;
        const font = count <= 25 ? 46 : count <= 34 ? 37 : count <= 50 ? 30 : 25;
        lines(balanced, 380, 805, font, 673, font < 30 ? 3 : 2, '#67442c');
        line([341, 875, 419, 875], '#b78953', 2);
      }, cards[i]);
    });
  }
  function positive(v, n) {
    return ((v % n) + n) % n
  }
  function carousel(tm, f, slot, zoom, opacity = 1) {
    hits = [];
    const n = cards.length, active = positive(round(slot), n), parts = [];
    for (let j = 0; j < n; j++) {
      const offset = j - floor((n - 1) / 2), i = positive(round(slot) + offset, n);
      const ang = (round(slot) + offset - slot) * tau / n, z = cos(ang), front = i === active;
      const deck = [X + sin(j * 2.46) * (103 + j * 23), 680 + j * 610 / (n - 1), .143 * cos(j * 2.46)];
      let x = lerp(deck[0], X + 335 * sin(ang), f);
      let y = lerp(deck[1], 825 + z * 151 + 18 * sin(i * 3 + tm * 1.35), f);
      let w = lerp(132, max(189, 288 + 177 * z), f);
      let angle = lerp(deck[2] + .036 * sin(tm * 1.34639685 + i * 3.1), .16 * sin(ang) + .043 * cos(tm * 1.34639685 + i), f);
      let alpha = opacity * (front ? 1 : 1 - zoom * .94);
      if (front) {
        x = lerp(x, X, zoom);
        y = lerp(y, 825, zoom);
        w = lerp(w, 779, zoom);
        angle *= 1 - zoom
      }
      parts.push({i, x, y, w, angle, alpha, z : lerp(1, z, f)})
    }
    for (let it of parts.sort((a, b) => a.z - b.z)) {
      let {i, x, y, w, angle, alpha} = it;
      if (alpha < .01)continue;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(w / 760, w / 760);
      if (f < .45) {
        line([0, -436, 0, -651], '#e49928', 8);
        dot(0, -653, 23, '#ffefa2')
      }
      ctx.shadowColor = 'rgba(10,45,83,.47)';
      ctx.shadowBlur = w * .07;
      ctx.shadowOffsetY = w * .036;
      ctx.drawImage(cards[i], -380, -453);
      ctx.shadowColor = 'transparent';
      if (f < .45) {
        rect(-31, -498, 60, 87, lin(-31, 0, 29, 0, ['#a96429', '#fff5c8', '#d89f36']));
        dot(0, -461, 12, '#fff0b0')
      }
      ctx.restore();
      hits.push({i, x, y, w})
    }
  }
  // 三或四张相纸展开为独立的悬浮位置。按顺序高亮，选中的相片始终最后绘制。
  function orbit(tm, f, slot, zoom, opacity = 1) {
    if (cards.length > 4) {
      carousel(tm, f, slot, zoom, opacity);
      return
    }
    hits = [];
    const n = cards.length;
    if (!n)return;
    const active = positive(round(slot), n);
    const openPositions = [
    [],
    [[519, 838, 569, -.04]],
    [[301, 713, 389, -.088], [763, 967, 390, .078]],
    [[300, 609, 361, -.071], [754, 629, 356, .073], [521, 1135, 385, -.036]],
    [[286, 602, 363, -.057], [754, 607, 362, .067], [284, 1137, 366, .046], [754, 1136, 360, -.045]]
    ][n];
    const treePositions = [
    [], [[510, 832, -.08]], [[419, 735, -.11], [620, 1082, .1]],
    [[445, 677, -.11], [666, 931, .12], [369, 1170, -.102]],
    [[400, 708, -.1], [630, 798, .105], [343, 1092, -.09], [656, 1201, .077]]
    ][n];
    const group = [];
    for (let i = 0; i < n; i++) {
      const [ox, oy, ow, oa] = openPositions[i], [tx, ty, ta] = treePositions[i];
      const depth = cos((i - slot) * tau / n), pulse = sin(tm * 1.48 + i * 2);
      const distance = abs(positive(i - slot + n / 2, n) - n / 2);
      const focus = 1 - smooth(min(1, distance));
      const front = active === i;
      const arc = sin(pi * f);
      let x = lerp(tx + 7 * pulse, ox + 7 * sin(i * 2 + tm), f) + arc * (i % 2 ? 65 : -65);
      let y = lerp(ty + 10 * cos(tm + i), oy + 8 * pulse - 8 * focus, f) - arc * (48 + 21 * i);
      let w = lerp(n === 4 ? 178 : 193, ow + 43 * focus + 5 * depth, f);
      let angle = lerp(ta + .033 * pulse, oa + .012 * pulse, f) + arc * (i % 2 ? .21 : -.2);
      const alpha = opacity * (front ? 1 : 1 - zoom);
      if (front) {
        x = lerp(x, X, zoom);
        y = lerp(y, 825, zoom);
        w = lerp(w, 779, zoom);
        angle *= 1 - zoom;
      }
      group.push({i, x, y, w, angle, alpha, focus, front});
    }
    for (const item of group.sort((a, b) => a.focus - b.focus)) {
      const {i, x, y, w, angle, alpha, focus, front} = item;
      if (alpha < .015)continue;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(w / 760, w / 760);
      if (f < .52) {
        line([0, -436, 0, -651], '#ffcc68', 7);
        dot(0, -653, 22, '#ffefa2');
      }
      ctx.shadowColor = 'rgba(11,5,53,.68)';
      ctx.shadowBlur = w * .077;
      ctx.shadowOffsetY = w * .028;
      ctx.drawImage(cards[i], -380, -453);
      ctx.shadowColor = 'transparent';
      ctx.shadowOffsetY = 0;
      if (f < .52) {
        rect(-31, -498, 60, 87, lin(-31, 0, 29, 0, ['#a96429', '#fff5c8', '#d89f36']));
        dot(0, -461, 12, '#fff0b0');
      }
      if (f > .32 && zoom < .94) {
        ctx.globalAlpha = alpha * step(.32, .88, f) * (1 - zoom);
        if (front) {
          ctx.strokeStyle = '#ffdf84';
          ctx.lineWidth = 11;
          ctx.shadowColor = '#ffbe2f';
          ctx.shadowBlur = 23;
          ctx.strokeRect(-394, -467, 788, 934);
          ctx.shadowBlur = 0;
        }
        dot(-336, -411, 53, front ? '#ffe397' : '#212044');
        textAt(String(i + 1), -336, -407, 55, 82, front ? '#61370f' : '#fffaf0', 'Georgia,serif', 700);
      }
      ctx.restore();
      hits.push({i, x, y, w});
    }
  }
  function heading(text, y, size, opacity = 1) {
    if (!text || opacity < .001)return;
    ctx.save();
    ctx.globalAlpha = clamp(opacity);
    ctx.shadowColor = '#19477e';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 3;
    textAt(text, X, y, size, 889, '#fffdef');
    ctx.restore()
  }
  function phrase(text, y, alpha = 1, size = 49) {
    if (!text || alpha < .01)return;
    ctx.save();
    ctx.globalAlpha = clamp(alpha);
    haze(X, y, 555, 116, [255, 249, 242], .98);
    ctx.shadowColor = '#fff8ee';
    ctx.shadowBlur = 7;
    textAt(text, X, y, size, 849, '#19375c');
    ctx.restore()
  }
  function draw(tm, f, pos, z, show = 1) {
    scene(tm, f);
    orbit(tm, f, pos, z, show);
  }
  // 原创钟琴。用鼓槌触键、非整数倍泛音和左右声道回声合成，音频不向外部请求。
  let wave, ac, source, muted = false;
  function score() {
    if (wave)return wave;
    const fs = 44100, n = fs * 14, parts = new Float32Array(n), track = new Int16Array(n * 2);
    function note(t, key, v, d) {
      const hz = 440 * 2 ** ((key - 69) / 12), r = tau * hz / fs, start = round(t * fs);
      for (let i = 0; i < min(n - start, fs * d * 6); i++) {
        const q = i / fs, w = r * i, e = exp(-q / d);
        parts[start + i] += v * (1 - exp(-q * 182)) * e * (sin(w) + .36 * sin(w * 2.003) * e + .12 * sin(w * 3.987) * e * e + .064 * sin(w * 5.49) * exp(-q * 15))
      }
    }
    for (let [a, k, v = .24, d = .58] of [[.09, 64], [.31, 71], [.49, 76], [.6, 80, .14], [.76, 83, .17], [1.01, 88, .12],
      [1.39, 90, .09], [2.44, 61, .15, 1], [2.75, 68, .17], [3.26, 71], [3.87, 76], [4.2, 78, .14], [5.21, 69, .18], [5.47,
      73], [5.77, 76], [6.1, 83, .19, 1], [6.21, 52, .14, 1.12], [6.34, 59, .15, 1.02], [6.46, 68, .11, 1], [7.61, 80, .12],
      [8.36, 76, .14], [8.98, 71, .13], [9.49, 66, .14], [9.87, 71, .16], [10.34, 75, .17], [10.82, 78, .16], [11.16, 76, .23,
      1], [11.25, 52, .16, 1.14], [11.32, 59, .14, 1], [11.42, 68, .14, .91], [11.57, 83, .12], [11.77, 88, .1]])note(a, k,
      v, d);
    for (let i = 0; i < n; i++)for (let j = 0; j < 2; j++) {
      let s = parts[i];
      for (let k = 1; k < 6; k++)s += (parts[i - round((.158 + j * .038) * k * fs)] || 0) * .32 ** k;
      track[i * 2 + j] = round(29100 * Math.tanh(s) * step(14, 13, i / fs))
    }
    return wave = track
  }
  const Audio = window.AudioContext || window.webkitAudioContext;
  function music(dest = null, repeat = false, force = false) {
    silence();
    if (!Audio || (muted && !force)) return;
    try {
      if (!ac || ac.state === 'closed') ac = new Audio();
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

  // MediaPipe Hand Landmarker。模型仅在用户点击后加载，摄像头画面仅作瞬时特征提取。
  let camBusy = false, stream = null, mp, loading, epoch = 0, camTimer, video = null, prevTS = 0;
  let stableLost = false, candidate = '', held = 0, stable = '', lastSeen = 0, lastMove = 0, anchor = .5, fx = .5;
  function camText(s) {
    $('camera').setAttribute('aria-pressed', String(camBusy));
    if (author)$('gesture').setAttribute('aria-pressed', String(camBusy));
    $('camera').textContent = s;
    if (author)$('gesture').textContent = s
  }
  function closeCam() {
    epoch++;
    camBusy = false;
    clearTimeout(camTimer);
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      stream = null
    }
    if (video) {
      video.pause();
      video.srcObject = null;
      video = null
    }
    stableLost = false;
    status();
    candidate = stable = '';
    held = 0;
    camText('开启手势');
    dock()
  }
  function handAssets() {
    return Promise.all(assets.map(async file => (await fetchAsset('mediapipe/' + file)).arrayBuffer()));
  }
  async function loadHands() {
    if (mp) return mp;
    if (!loading) loading = (async () => {
      const [lib, js, wasm, task] = await handAssets();
      const urls = [lib, js, wasm].map((data, i) => URL.createObjectURL(new Blob([data], {
        type: i === 2 ? 'application/wasm' : 'text/javascript'
      })));
      try {
        const {HandLandmarker} = await import(urls[0]);
        handLandmarkerCtor = HandLandmarker;
        return await HandLandmarker.createFromOptions({
          wasmLoaderPath: urls[1], wasmBinaryPath: urls[2]
        }, {
          baseOptions: {modelAssetBuffer: new Uint8Array(task), delegate: 'CPU'},
          runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: 0.57,
          minHandPresenceConfidence: 0.55, minTrackingConfidence: 0.54
        });
      } finally { urls.forEach(url => URL.revokeObjectURL(url)); }
    })();
    try { return mp = await loading; }
    finally { loading = null; }
  }
  function suggestBrowser() {
    status(browserTip);
    toast(browserTip);
  }
  function classify(p, aspect = 4 / 3) {
    const d = (a, b) => hypot((p[a].x - p[b].x) * aspect, p[a].y - p[b].y), span = max(.0001, (d(0, 9) + d(5, 17)) * .5);
    const long = [8, 12, 16, 20].filter(i => d(i, 0) > 1.17 * d(i - 2, 0) && d(i, i - 3) > .58 * span).length;
    if (long < 1 && [8, 12, 16, 20].every(i => d(i, 0) < 1.32 * span))return 'fist';
    if (d(4, 8) / span < (stable === 'pinch' ? .41 : .30))return 'pinch';
    if (long >= 3)return 'open';
    return ''
  }
  function feed(p, now, aspect) {
    if (!p) {
      if (now - lastSeen > 470) {
        stable = candidate = '';
        held = 0;
        status('将手掌放在画面中央 · 也可直接点按')
      }
      if (now - lastSeen > 2200 && level && stableLost) {
        stableLost = false;
        action(0)
      }
      return
    }
    lastSeen = now;
    stableLost = true;
    let g = classify(p, aspect), x = 1 - (p[5].x + p[17].x + p[9].x) / 3;
    fx = lerp(fx, x, .37);
    if (g !== candidate) {
      candidate = g;
      held = now;
      return
    }
    if (!g || now - held < 153)return;
    if (stable !== g) {
      stable = g;
      anchor = fx = x;
      action(g === 'fist' ? 0 : g === 'pinch' ? 2 : 1);
      status(g === 'fist' ? '已聚拢 · 张掌散开' : g === 'pinch' ? '正在看相片 · 握拳聚拢' : '手掌左右移动选图 · 捏合放大')
    }
    if (g === 'open' && abs(fx - anchor) > .126 && now - lastMove > 330) {
      flip(fx > anchor ? 1 : -1);
      anchor = x;
      lastMove = now
    }
  }
  async function camera() {
    if (isWeChat) return suggestBrowser();
    if (camBusy) {
      closeCam();
      return
    }
    if (busy || importing || exporting || mode === 'wrapped')return;
    if (!cards.length) {
      toast('请先添加照片，再开启手势');
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      toast('此浏览器无法调用相机。请使用点按，或在新版 Chrome 打开');
      return
    }
    camBusy = true;
    const key = ++epoch;
    camText('关闭手势');
    action(0);
    status('正在加载手势模型 · 仅本机处理，不收音');
    try {
      const detector = await loadHands();
      if (key !== epoch)return;
      const media = await navigator.mediaDevices.getUserMedia({audio : false, video : {facingMode : 'user', width : {ideal
        : 640}, height : {ideal : 480} } });
      if (key !== epoch) {
        media.getTracks().forEach(t => t.stop());
        return
      }
      stream = media;
      video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = media;
      media.getVideoTracks()[0].onended = () => {
        if (key === epoch)closeCam()
      };
      await video.play();
      if (key !== epoch)return;
      lastSeen = performance.now();
      status('请张开手掌');
      function check() {
        if (key !== epoch)return;
        try {
          if (video.readyState >= 2) {
            prevTS = max(prevTS + 1, performance.now());
            const r = detector.detectForVideo(video, prevTS);
            feed(r.landmarks[0], prevTS, video.videoWidth / video.videoHeight)
          }
          camTimer = setTimeout(check, 58)
        } catch (e) {
          closeCam();
          toast('手势识别已停止，仍可点按和左右滑动')
        }
      }
      check()
    } catch (e) {
      if (key === epoch) {
        closeCam();
        if (isWeChat) return suggestBrowser();
        toast('手势未开启。可直接点按、滑动，或在系统浏览器中允许相机权限后重试。')
      }
    }
  }
  on('camera', camera);
  on('gesture', camera);
  addEventListener('pagehide', () => { closeCam(); silence(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && camBusy)closeCam()
  });

  window.__starRingTest = {
    getState: () => ({ mode, level, selected, cardsCount: cards.length, isWeChat, camBusy }),
    getHandLandmarkerClass: () => handLandmarkerCtor
  };

  function fileStem() {
    const name = model.to.normalize('NFKC')
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, '')
    .replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '');
    return (name ? Array.from(name).slice(0, 24).join('') + '的' : '') + '星环礼物';
  }
  function ready() {
    if (importing || busy || exporting) {
      toast('请等当前操作完成');
      return false;
    }
    return true;
  }
  function feedback(msg) {
    $('result').textContent = msg;
    toast(msg);
  }
  function save(blob, name = blob?.name) {
    try {
      if (!blob?.size)throw Error();
      const a = document.createElement('a');
      if (!('download' in a))throw Error();
      const url = URL.createObjectURL(blob);
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      try {
        a.click();
      } finally {
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
      feedback('已请求保存「' + name + '」。请查看下载列表。若没有文件，请在电脑浏览器中打开工坊再试。');
    } catch {
      feedback('当前窗口无法下载。请用电脑浏览器打开工坊文件，再生成并保存。');
    }
  }
  async function record() {
    if (!ready()) return;
    if (!Audio || !window.MediaRecorder || !canvas.captureStream) {
      toast('此浏览器不支持录制，可保存贺卡或使用 Chrome');
      return
    }
    closeCam();
    busy = true;
    dock();
    let media, rec, old = canvas.width, button = $('movie');
    const lock = [...document.querySelectorAll('button,input,textarea')];
    const disabled = lock.map(e => e.disabled);
    lock.forEach(e => e.disabled = true);
    try {
      const mime = ['video/mp4;codecs=avc1.420028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(v => MediaRecorder.isTypeSupported(v));
      if (!mime)throw Error('无兼容格式');
      size(1080);
      paginate();
      demo(0);
      media = canvas.captureStream(30);
      if (!ac || ac.state === 'closed') ac = new Audio();
      await Promise.race([ac.resume(), new Promise((_, fail) => setTimeout(fail, 4000))]);
      if (ac.state !== 'running') throw Error('无法开启音乐');
      const dest = ac.createMediaStreamDestination();
      media.addTrack(dest.stream.getAudioTracks()[0]);
      const chunks = [];
      rec = new MediaRecorder(media, {mimeType : mime, videoBitsPerSecond : 9500000, audioBitsPerSecond : 144000});
      const done = new Promise((ok, fail) => {
        rec.ondataavailable = e => {
          if (e.data.size)chunks.push(e.data)
        };
        rec.onstop = ok;
        rec.onerror = fail
      });
      score();
      rec.start();
      music(dest, true, true);
      const st = performance.now();
      await new Promise((resolve, reject) => {
        done.then(resolve, reject);
        function frame() {
          if (rec.state !== 'recording') return;
          try {
            const tm = (performance.now() - st) * .001;
            if (tm >= duration()) return rec.stop();
            demo(tm);
            button.textContent = '请留在本页 · ' + Math.ceil(duration() - tm) + ' 秒';
            requestAnimationFrame(frame);
          } catch (error) { reject(error); }
        }
        frame();
      });
      if (!chunks.length)throw Error();
      save(new Blob(chunks, {type : rec.mimeType}), fileStem() + '.' + (mime.includes('mp4') ? 'mp4' : 'webm'))
    } catch {
      toast('此浏览器未能录制，可改用桌面 Chrome 或保存贺卡')
    }
    finally {
      try { if (rec?.state === 'recording') rec.stop(); } catch { /* 编码器已关闭 */ }
      if (media)media.getTracks().forEach(t => t.stop());
      silence();
      size(old);
      button.textContent = '导出短片';
      busy = false;
      lock.forEach((e, i) => e.disabled = disabled[i]);
      dock()
    }
  }
  // 短片和贺卡。按实测的字宽分行，每页留出称呼与署名的位置。
  let pages = [];
  function paginate() {
    pages = [];
    if (!model.letter.trim())return;
    ctx.save();
    ctx.font = '500 47px ' + serif;
    let lines = [];
    const segments = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', {granularity : 'grapheme'}) : null;
    for (const para of model.letter.split(/\r?\n/)) {
      let row = '';
      for (const c of segments ? Array.from(segments.segment(para), p => p.segment) : Array.from(para)) {
        if (row && ctx.measureText(row + c).width > 705) {
          lines.push(row);
          row = '';
        }
        row += c;
      }
      lines.push(row);
    }
    while (lines.length)pages.push(lines.splice(0, 9));
    ctx.restore();
  }
  function letterPage(index, op) {
    if (op < .001)return;
    const page = pages[index], height = 394 + page.length * 77, top = 927 - height / 2;
    ctx.save();
    ctx.globalAlpha = op;
    rect(0, 0, W, H, '#0f092665');
    ctx.translate(X, 927 + 52 * (1 - op));
    ctx.rotate(-.049 * (1 - op));
    ctx.scale(.9 + .1 * op, .9 + .1 * op);
    ctx.translate(-X, -927);
    ctx.shadowColor = '#130a39a8';
    ctx.shadowBlur = 51;
    ctx.shadowOffsetY = 26;
    const left = X - 423;
    ctx.beginPath();
    rounded(left, top, 846, height, 30);
    ctx.fillStyle = lin(left, top, left + 820, top + height, ['#fffdf2', '#fff8ec', '#ffedcf']);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#c9976365';
    ctx.lineWidth = 2;
    ctx.beginPath();
    rounded(left + 15, top + 15, 816, height - 30, 22);
    ctx.stroke();
    line([X - 297, top + 78, X - 41, top + 78], '#c7985c', 1.8);
    line([X + 41, top + 78, X + 297, top + 78], '#c7985c', 1.8);
    poly([X, top + 52, X + 7, top + 71, X + 26, top + 78, X + 7, top + 85, X, top + 104, X - 7, top + 85, X - 26, top + 78,
      X - 7, top + 71], '#be803d');
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#693c25';
    ctx.font = '600 53px ' + serif;
    ctx.fillText('亲爱的' + (model.to || '你') + '，', left + 68, top + 157, 710);
    ctx.font = '500 47px ' + serif;
    page.forEach((row, i) => ctx.fillText(row, left + 68, top + 268 + 77 * i, 710));
    ctx.textAlign = 'right';
    ctx.font = '600 45px ' + serif;
    if (index === pages.length - 1)ctx.fillText(model.from, left + 772, top + height - 108, 690);
    if (pages.length > 1)textAt((index + 1) + ' / ' + pages.length, X, top + height - 54, 27, 200, '#a5663f');
    ctx.restore();
  }
  function letterStart() {
    return 7.3 + (cards.length ? 4.2 * cards.length : .4)
  }
  function duration() {
    return letterStart() + max(pages.length * 6.4, 2.3) + .8
  }
  function demo(s) {
    const tm = s < 8 ? s : 8 + 1.8 * sin((s - 8) / 1.8), begin = letterStart();
    const clock = max(0, s - 7.1) / 4.2, idx = min(max(0, cards.length - 1), floor(clock)), progress = clamp(clock - idx);
    const next = idx < cards.length - 1 ? step(.84, 1, progress) : 0;
    const f = cards.length ? step(6.72, 7.68, s) * (1 - step(begin - .57, begin + .56, s)) : 0;
    let z = cards.length ? step(7.1, 7.95, s) * (1 - step(begin - .37, begin + .18, s)) : 0;
    if (idx < cards.length - 1)z *= 1 - step(.77, .89, progress);
    if (idx)z *= step(0, .16, progress);
    const alpha = step(5.95, 6.58, s) * (1 - step(begin - .34, begin + .36, s));
    draw(tm, f, idx + next, z, alpha);
    heading(model.to ? '送给 ' + model.to : '', 262, 57, alpha);
    phrase(model.title, lerp(1460, 1370, z), alpha, 52);
    if (!pages.length)phrase(model.from ? '来自 ' + model.from : '', 1493, alpha, 40);
    if (s >= begin - .2 && pages.length) {
      const elapsed = s - begin + .2, i = min(pages.length - 1, floor(elapsed / 6.4)), t = elapsed - 6.4 * i;
      const op = step(0, .56, t) * (1 - step(i === pages.length - 1 ? 6.48 : 6.19, i === pages.length - 1 ? 7.2 : 6.4, t));
      letterPage(i, op);
    }
    if (!pages.length && s > begin) {
      const op = step(begin, begin + .8, s);
      heading(model.title || model.to, 260, 54, op);
      phrase(model.from, 1505, op, 44);
    }
  }
  function still() {
    draw(7, cards.length ? 1 : 0, selected, !!cards.length);
    heading('致 ' + (model.to || '你'), 251, 57);
    phrase(model.title, cards.length ? 1340 : 1560, 1, 54);
    phrase(model.from ? '来自 ' + model.from : '', cards.length ? 1468 : 1660, 1, 39)
  }
  function rounded(x, y, w, h, r) {
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
  }
  on('reform', () => {
    if (busy)return;
    closeCam();
    mode = 'manual';
    level = selected = pos = opened = zoom = 0;
    start = born = performance.now();
    dock();
    music()
  });
  function future(s, f) {
    world(s, f);
    galaxy(s)
  }
  function scene(s, f) {
    if (!busy) {
      future(s, f);
      return
    }
    // 录制时用独立的辉光缓冲区。相纸与文字仍在原始像素尺寸绘制。
    const screenCtx = out;
    out = proxyCtx;
    try {
      future(s, f)
    }
    finally {
      out = ctx = screenCtx
    }
    ctx.drawImage(proxy, 0, 0, W, H)
  }
  function toast(s) {
    $('toast').textContent = s;
    hidden('toast', false);
    clearTimeout(toastId);
    toastId = setTimeout(() => hidden('toast'), 4300)
  }
  function status(s = '') {
    if ($('live').textContent === s && $('live').hidden === !s) return;
    $('live').textContent = s;
    hidden('live', !s)
  }
  function dock() {
    const wrapped = mode === 'wrapped', view = document.body.classList.contains('view');
    const n = cards.length, hasLetter = !!(model.letter.trim() || model.title.trim());
    hidden('reform', wrapped || busy);
    hidden('unwrap', !wrapped);
    hidden('dock', wrapped || busy || (!n && !hasLetter));
    hidden('camera', !view || wrapped);
    hidden('hint', wrapped || busy || !n);
    hidden('selected', wrapped || busy || !level || !n);
    say('selected', '第 ' + (selected + 1) + ' / ' + n + ' 张');
    hidden('letterBtn', !hasLetter);
    hidden('prev', n < 2);
    hidden('next', n < 2);
    hidden('show', !n);
    hidden('fold', !level || !n);
    hidden('stageNote', !!n || hasLetter || busy);
    say('show', level === 2 ? '缩小' : level ? '放大' : '看照片');
    hidden('exit', !author || !view);
    say('scatter', level ? '聚拢成树' : '散开照片');
  }
  function action(l, i = selected) {
    if (busy || mode === 'wrapped')return;
    if (!l && level > 0) {
      born = performance.now() - 6780;
      zoom = 0
    }
    if (l > 0)born = performance.now() - 6850;
    mode = 'manual';
    level = cards.length ? l : 0;
    selected = cards.length ? positive(i, cards.length) : 0;
    dock()
  }
  function tick(ms) {
    if (document.hidden || document.querySelector('dialog[open]') || ms - last < 30) {
      requestAnimationFrame(tick);
      return
    }
    const dt = min(.09, (ms - last) / 1000), s = max(0, (ms - start) / 1000);
    last = ms;
    if (!busy && (document.body.classList.contains('view') || canvas.getBoundingClientRect().bottom >= 0)) {
      if (mode === 'wrapped') {
        draw(7.6 + sin(s * .56) * 1.16, 0, 0, 0, 0);
        rect(0, 0, W, H, lin(0, 0, 0, H, ['#173b613b', '#173b6107', '#1a397a1c']));
        heading('亲爱的 ' + (model.to || '你'), 238, 66);
        if (model.from)phrase('来自 ' + model.from + ' 的礼物', 1516, .97, 44);
      } else {
        const target = level > 0 ? 1 : 0, large = level > 1 ? 1 : 0;
        opened += max(-dt * 1.13, min(dt * 1.13, target - opened));
        zoom += max(-dt * 1.63, min(dt * 1.63, large - zoom));
        if (cards.length) {
          while (selected - pos > cards.length / 2)pos += cards.length;
          while (selected - pos < -cards.length / 2)pos -= cards.length;
        }
        pos += (selected - pos) * (1 - exp(-dt * 6.8));
        const age = max(0, (ms - born) * .001), clock = age < 8.0 ? age : 8.0 + 1.8 * sin((age - 8) / 1.8);
        draw(clock, smooth(opened), pos, smooth(zoom), step(5.5, 6.54, age));
        if (age < 5.3 && level === 0) {
          requestAnimationFrame(tick);
          return
        }
        heading(zoom > .5 ? '致 ' + (model.to || '你') : model.title, 202, 50);
        if (zoom > .5)phrase(model.title, 1346, step(.5, 1, zoom), 46);
        if (!cards.length && model.letter.trim())phrase('一封信，藏在星光里', 1520, 1, 43)
      }
    }
    requestAnimationFrame(tick)
  }
  function wrap() {
    closeCam();
    silence();
    mode = 'wrapped';
    start = performance.now();
    level = 0;
    opened = zoom = selected = pos = 0;
    dock()
  }
  function reveal() {
    mode = 'manual';
    born = start = performance.now();
    dock();
    music()
  }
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
  }
  function letter() {
    if (mode === 'wrapped' || busy)return;
    closeCam();
    silence();
    $('dear').textContent = '亲爱的' + (model.to || '你') + '，';
    $('words').textContent = model.letter || model.title || '';
    $('signed').textContent = model.from || '';
    openDialog('letter');
  }
  function flip(d) {
    action(max(1, level), selected + d)
  }
  on('back', () => closeDialog('letter')); on('again', () => {
    closeDialog('letter');
    wrap();
    reveal()
  });
  on('unwrap', reveal); on('show', () => action(level === 2 ? 1 : level === 1 ? 2 : 1));
  on('prev', () => flip(-1)); on('next', () => flip(1)); on('fold', () => action(0)); on('letterBtn', letter);
  on('mute', () => {
    muted = !muted;
    pressed('mute', muted);
    $('mute').textContent = muted ? '开启音乐' : '静音';
    if (muted)silence();
    else music()
  });
  let down = null;
  function pointerStart(e) {
    if (!vault || busy || e.isPrimary === false) return;
    down = {x: e.clientX, y: e.clientY};
    if (e.pointerId != null) {
      try { canvas.setPointerCapture?.(e.pointerId); } catch { /* 触摸回退 */ }
    }
  }
  function pointerEnd(e) {
    if (e.isPrimary === false) return;
    if (!down || busy)return;
    let dx = e.clientX - down.x, dy = e.clientY - down.y;
    down = null;
    if (mode === 'wrapped') {
      reveal();
      return
    }
    if (!cards.length) {
      if (model.letter.trim() || model.title.trim())letter();
      return
    }
    if (abs(dx) > 30 && abs(dx) > abs(dy)) {
      flip(dx < 0 ? 1 : -1);
      return
    }
    if (dy > 55) {
      action(0);
      return
    }
    let box = canvas.getBoundingClientRect(), x = (e.clientX - box.left) / box.width * W, y = (e.clientY - box.top) / box.height * H;
    let item = hits.slice().reverse().find(h => abs(h.x - x) < h.w * .55 && abs(h.y - y) < h.w * .65);
    if (item)action(level === 2 && item.i === selected ? 1 : 2, item.i);
    else action(level ? 0 : 1)
  };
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
    if (busy || !vault || document.body.classList.contains('loading') || !$('giftError').hidden) return;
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
      else if (cards.length) action(2);
      else if (model.letter || model.title) letter();
    }
  });
  function size(w) {
    canvas.width = w;
    canvas.height = w * 16 / 9;
    out.setTransform(w / W, 0, 0, w / W, 0, 0)
  }

  // 工坊只保留重新绘制过的照片。原文件名和相机元数据都不进入礼物。
  function encode(surface, mime, quality) {
    return new Promise((resolve, reject) => {
      try { surface.toBlob(resolve, mime, quality); }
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
      const blob = await encode(cv, 'image/webp', smaller ? 0.67 : 0.84).catch(() => null);
      if (blob && blob.size && blob.type === 'image/webp') return blob;
      const jpeg = await encode(cv, 'image/jpeg', smaller ? 0.7 : 0.85);
      if (!jpeg?.size || jpeg.type !== 'image/jpeg') throw new Error('无法压缩照片');
      return jpeg;
    } finally { cv.width = cv.height = 1; }
  }
  async function photoFrom(blob, caption) {
    const src = URL.createObjectURL(blob);
    try { return {blob, src, caption, image: await decode(src)}; }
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
    say('recipient', model.to.trim() ? '送给 ' + model.to.trim() : '你的星环礼物');
    const bytes = model.photos.reduce((sum, p) => sum + p.blob.size, 0);
    say('info', n + ' 张照片 · 轻量离线文件约 ' + (0.16 + bytes * 4 / 3 / 1048576).toFixed(1) + ' MB');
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
    if (matchMedia('(max-width: 800px)').matches) $('tools').scrollIntoView({block: 'start'});
  }
  let replaceIndex = 0;
  function markEdited() {
    if (links.length) say('linkResult', '草稿已修改。下方链接仍包含之前的内容，请重新生成链接。');
  }
  function refresh(l = 0, index = 0) {
    markEdited();
    if (camBusy) closeCam();
    cacheCards();
    list();
    born = performance.now() - 6900;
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
      photo.image.alt = '放大第 ' + (i + 1) + ' 张照片';
      thumb.append(photo.image);
      thumb.onclick = () => {
        action(2, i);
        if (matchMedia('(max-width: 800px)').matches) $('stage').scrollIntoView({block: 'center'});
      };
      const wrap = document.createElement('div'), input = document.createElement('input');
      input.value = photo.caption;
      input.maxLength = 58;
      input.autocomplete = 'off';
      input.placeholder = '给照片写一句话…';
      input.setAttribute('aria-label', '第 ' + (i + 1) + ' 张的寄语');
      input.oninput = () => {
        markEdited();
        photo.caption = input.value;
        cacheCards(i);
        action(2, i);
      };
      const controls = document.createElement('div');
      controls.className = 'row mini';
      function button(label, fn) {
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
      if (i) button('上移', () => swap(i - 1));
      if (i + 1 < model.photos.length) button('下移', () => swap(i + 1));
      button('替换', () => { replaceIndex = i; $('replace').click(); });
      button('删除', () => { removePhoto(i); refresh(); });
      wrap.append(input, controls);
      row.append(thumb, wrap);
      box.append(row);
    });
  }
  async function addImages(input, replace = false) {
    if (!ready()) return;
    const examples = ['窗边看雪的猫', '海边日落与帆船', '夜空里的烟花'];
    const files = input ? Array.from(input.files) : examples;
    if (input) input.value = '';
    const total = min(files.length, replace ? 1 : 6 - model.photos.length);
    if (!total) return;
    closeCam();
    importing = true;
    writeInfo();
    let errors = 0;
    try {
      for (let i = 0; i < total; i++) {
        say('count', '处理中 ' + (i + 1) + ' / ' + total);
        try {
          const file = input ? files[i] : await (await fetchAsset('demo/demo-' + (i + 1) + '.jpg')).blob();
          const photo = await importPhoto(file, replace ? model.photos[replaceIndex].caption : input ? '' : examples[i]);
          if (replace) {
            removePhoto(replaceIndex);
            model.photos.splice(replaceIndex, 0, photo);
          } else model.photos.push(photo);
        } catch { errors++; }
      }
      if (errors) toast(errors + ' 张照片读取失败，请使用 JPG、PNG 或 WebP，单张不超过 55 MB');
      else if (files.length > total) toast('最多添加 6 张照片，已保留前 6 张');
    } finally {
      importing = false;
      refresh(0, replace ? replaceIndex : 0);
    }
  }

  // 仅序列化礼物字段，避免把页面、对象地址或撤销凭据写进离线文件。
  function fields() {
    const {style, to, from, title, letter} = model;
    return {style, to, from, title, letter};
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
    feedback(full ? '正在打包本地手势资源，请稍候…' : '正在生成轻量离线礼物…');
    try {
      const shell = await (await fetchAsset('offline-receiver.html')).text();
      if (!['__TITLE__', '__PAYLOAD__', '__MP__'].every(key => shell.includes(key))) throw new Error();
      const photos = await Promise.all(model.photos.map(async p => ({caption: p.caption, src: await dataUrl(p.blob)})));
      let mp = '';
      if (full) {
        const parts = [];
        for (const data of await handAssets()) {
          const url = await dataUrl(new Blob([data]));
          parts.push(url.slice(url.indexOf(',') + 1));
        }
        mp = parts.join('.');
      }
      const values = {
        TITLE: '星环引力 · ' + (full ? '手势礼物' : '星树礼物'),
        PAYLOAD: JSON.stringify({...fields(), photos}).replace(/</g, '\\u003c'),
        MP: mp
      };
      const html = shell.replace(/__(TITLE|PAYLOAD|MP)__/g, (_, key) => values[key]);
      save(new Blob([html], {type: 'text/html;charset=utf-8'}), fileStem() + (full ? '-手势版.html' : '-轻量版.html'));
    } catch { feedback('离线文件生成失败，请检查网络与可用存储空间，再试一次。'); }
    finally { exporting = false; }
  }
  function picture() {
    const old = canvas.width;
    try {
      size(1080);
      still();
      canvas.toBlob(blob => save(blob, fileStem() + '.jpg'), 'image/jpeg', 0.97);
    } catch { feedback('此窗口无法保存图片，请换用系统浏览器。'); }
    finally { size(old); }
  }
  function fileAction(fn) {
    return () => {
      if (isWeChat) return feedback('点右上角，选择「在浏览器打开」后再下载文件。');
      if (ready()) return fn();
    };
  }

  // 请求只用 API 路径，不带当前页面的查询串、片段或来源地址。
  const maxCipherBytes = config.maxCipherBytes || 8 * 1024 * 1024;
  const noBackend = '在线加密链接存储后端待接入；现在可直接点击下方「下载离线礼物 HTML」发送给对方。';
  const keyError = '无法解密这份礼物：链接缺少密钥或密钥已被改动，请确认复制了包含 # 后的完整链接。';
  const expired = '这份礼物已过期（超过 30 天）或已被制作人撤销。';
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const giftAPI = (base, id = '') => base + '/api/gifts' + (id ? '/' + encodeURIComponent(id) : '');
  async function request(url, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const response = await fetch(url, {
        ...options, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        redirect: 'error', signal: controller.signal
      });
      if (!response.ok) throw Object.assign(new Error('请求失败'), {status: response.status});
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
      photos.push({caption: p.caption, mime: blob.type, bytes: new Uint8Array(await blob.arrayBuffer())});
    }
    return window.StarRingCrypto.encryptGift({...fields(), photos});
  }
  // 只在当前页面内存保留撤销能力，重复生成时仍能撤销之前的版本。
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
      await request(giftAPI(item.base, item.id), {method: 'DELETE', headers: {'X-Delete-Token': item.deleteToken}});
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
      const {id, expiresAt, deleteToken} = await request(giftAPI(base), {
        method: 'POST', headers: {'Content-Type': 'application/octet-stream'}, body: encrypted.cipherBytes
      });
      if (!/^[\w-]{16}$/.test(id) || !/^[\w-]{43}$/.test(deleteToken)) throw new Error();
      const url = new URL(workshop);
      url.searchParams.set('g', id);
      if (local && base !== location.origin && query.has('api')) url.searchParams.set('api', base);
      url.hash = 'k=' + encrypted.keyB64Url;
      const expiry = new Date(expiresAt || Date.now() + config.ttlDays * 86400000).toLocaleDateString('zh-CN');
      links.unshift({base, id, url: url.href, expiry, deleteToken});
      renderLinks();
      say('linkResult', '链接已生成，请只发给收礼人。');
    } catch (error) {
      say('linkResult', error.status === 429 ? '生成次数已达上限，请稍后重试。' : error.status === 413 ? tooLarge :
        '暂时无法生成链接，请检查网络后再试，或下载离线礼物。');
    } finally { $('createLink').disabled = exporting = false; }
  }
  async function copyLink() {
    const input = $('shareUrl');
    try { await navigator.clipboard.writeText(input.value); }
    catch {
      input.focus();
      input.select();
      input.setSelectionRange(0, input.value.length);
      try { if (!document.execCommand('copy')) throw new Error(); }
      catch { return toast('已选中完整链接，请长按复制'); }
    }
    toast('已复制完整链接');
  }

  function initEditor() {
    $('repo').href = config.repoUrl;
    $('doubao').href = config.doubaoZipUrl;
    for (const [id, key] of [['to', 'to'], ['from', 'from'], ['title', 'title'], ['letterText', 'letter']]) {
      $(id).value = '';
      $(id).oninput = () => {
        markEdited();
        model[key] = $(id).value;
        if (key === 'title') cacheCards();
        action(0);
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
      born = performance.now() - 6900;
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
    const canRecord = !!(window.MediaRecorder && Audio && canvas.captureStream);
    say('compat', canRecord ? '录制期间请留在此页。优先保存 MP4，浏览器不支持时保存 WebM。' :
      '当前浏览器无法录制。请保存贺卡，或使用电脑上的新版 Chrome 导出短片。');
    $('movie').disabled = !isWeChat && !canRecord;
    list();
  }
  function fit() {
    if (busy) return;
    const w = min(1080, max(630, 9 * round((canvas.clientWidth || 360) * (devicePixelRatio || 1) / 9)));
    if (canvas.width !== w) size(w);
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
      return showError([404, 410].includes(error.status) ? expired : '暂时无法读取礼物，请检查网络后刷新重试。');
    }
    try {
      const gift = await crypto.decryptGift(cipher, key);
      const photos = [];
      for (const p of gift.photos) photos.push(await photoFrom(new Blob([p.bytes], {type: p.mime}), p.caption));
      Object.assign(model, gift, {photos});
      cacheCards();
      return true;
    } catch { return showError(keyError); }
  }
  async function init() {
    $('goWorkshop').href = $('makeOne').href = workshop;
    if (!author && !(await receive())) return;
    vault = await decode('./assets/sky.jpg');
    if (author) initEditor();
    else wrap();
    fit();
    dock();
    hidden('giftLoading');
    document.body.classList.remove('loading');
    born = start = last = performance.now();
    addEventListener('resize', fit);
    requestAnimationFrame(tick);
  }
  init().catch(() => showError('资源加载失败，请检查网络后刷新页面。'));
})();
