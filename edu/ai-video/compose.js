/* compose.js — 선생님 컴퓨터 브라우저에서 이야기 영상(mp4 또는 webm)을 만듭니다. 서버에 올리지 않습니다.
   장면 그림을 올린 장면은 그 그림을 천천히 확대하고, 없는 장면은 학생 손그림을 막대 인형처럼 움직입니다.
   수업 규칙: 느린 움직임, 번쩍임 없음, 큰 자막, 단순한 색. */
window.AVC = (function () {
  'use strict';
  var W = 1280, H = 720, FPS = 30, TITLE = 3.5, SCENE = 6, FADE = 0.8;

  function loadImg(src) {
    return new Promise(function (res, rej) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = rej; i.src = src; });
  }

  // 손그림 사진 → 종이 배경을 투명하게, 그림만 잘라 막대를 붙입니다.
  // 종이 색은 사진 가장자리에서 재고, 그와 비슷하고 색이 옅은 픽셀을 지웁니다.
  function makePuppet(img) {
    var s = Math.min(1, 900 / Math.max(img.width, img.height));
    var c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    var x = c.getContext('2d');
    x.drawImage(img, 0, 0, c.width, c.height);
    var d = x.getImageData(0, 0, c.width, c.height), p = d.data, w = c.width, h = c.height;
    var pr = 0, pg = 0, pb = 0, n = 0;
    for (var i = 0; i < w; i += 4) [0, h - 1].forEach(function (y) { var k = (y * w + i) * 4; pr += p[k]; pg += p[k + 1]; pb += p[k + 2]; n++; });
    for (var j = 0; j < h; j += 4) [0, w - 1].forEach(function (xx) { var k = (j * w + xx) * 4; pr += p[k]; pg += p[k + 1]; pb += p[k + 2]; n++; });
    pr /= n; pg /= n; pb /= n;
    for (var k = 0; k < p.length; k += 4) {
      var r = p[k], g = p[k + 1], b = p[k + 2];
      var dist = Math.abs(r - pr) + Math.abs(g - pg) + Math.abs(b - pb);
      var sat = Math.max(r, g, b) - Math.min(r, g, b);
      if (dist < 60 && sat < 28) p[k + 3] = 0; // 종이와 아주 비슷하고 색이 거의 없는 곳만 (연한 분홍 같은 옅은 색은 남김)
    }
    x.putImageData(d, 0, 0);
    // 가장 큰 덩어리(주인공)만 고릅니다: 8px 칸으로 나눠 이웃 칸을 이어 붙이고, 가장 큰 덩어리의 범위로 자릅니다.
    // 해·땅선처럼 떨어져 있는 다른 그림은 빠집니다. 범위 안의 눈·입 같은 작은 선은 그대로 둡니다.
    var G = 8, gw = Math.ceil(w / G), gh = Math.ceil(h / G), cnt = new Uint16Array(gw * gh);
    for (var k2 = 3; k2 < p.length; k2 += 4) {
      if (!p[k2]) continue;
      var q = (k2 - 3) / 4, py = (q / w) | 0, px = q % w;
      cnt[((py / G) | 0) * gw + ((px / G) | 0)]++;
    }
    var lab = new Int32Array(gw * gh).fill(-1), best = null;
    for (var c0 = 0; c0 < cnt.length; c0++) {
      if (cnt[c0] < 3 || lab[c0] >= 0) continue;
      var stack = [c0], comp = { n: 0, x0: gw, y0: gh, x1: 0, y1: 0 }; lab[c0] = c0;
      while (stack.length) {
        var cc = stack.pop(), gx = cc % gw, gy = (cc / gw) | 0;
        comp.n += cnt[cc]; comp.x0 = Math.min(comp.x0, gx); comp.y0 = Math.min(comp.y0, gy); comp.x1 = Math.max(comp.x1, gx); comp.y1 = Math.max(comp.y1, gy);
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var nx = gx + dx, ny = gy + dy, nn = ny * gw + nx;
          if (nx >= 0 && ny >= 0 && nx < gw && ny < gh && lab[nn] < 0 && cnt[nn] >= 3) { lab[nn] = c0; stack.push(nn); }
        }
      }
      if (!best || comp.n > best.n) best = comp;
    }
    if (!best) return null;
    var cx = [best.x0 * G, Math.min(w - 1, best.x1 * G + G - 1)], cy = [best.y0 * G, Math.min(h - 1, best.y1 * G + G - 1)];
    var cw = cx[1] - cx[0] + 1, ch = cy[1] - cy[0] + 1, stick = Math.round(ch * 0.6);
    var o = document.createElement('canvas');
    o.width = cw; o.height = ch + stick;
    var ox = o.getContext('2d');
    ox.fillStyle = '#a0703f';
    var sw = Math.max(10, cw * 0.05);
    ox.fillRect(cw / 2 - sw / 2, ch * 0.7, sw, ch * 0.3 + stick);
    ox.drawImage(c, cx[0], cy[0], cw, ch, 0, 0, cw, ch);
    o.bodyH = ch;
    return o;
  }

  // 장소별 단순한 배경 (사진이 없을 때)
  function drawBackground(x, place, gloomy, t) {
    var sky = gloomy ? '#c3ccd4' : '#d6ecf8';
    x.fillStyle = sky; x.fillRect(0, 0, W, H);
    if (!gloomy) { x.fillStyle = '#ffe17a'; x.beginPath(); x.arc(1110, 130, 56, 0, Math.PI * 2); x.fill(); }
    if (place === 'forest') {
      x.fillStyle = gloomy ? '#86a58b' : '#9ed39a'; x.beginPath(); x.ellipse(300, 560, 520, 200, 0, 0, Math.PI * 2); x.ellipse(1000, 580, 560, 210, 0, 0, Math.PI * 2); x.fill();
      [140, 360, 900, 1140].forEach(function (tx) {
        x.fillStyle = '#8a6a48'; x.fillRect(tx - 12, 330, 24, 140);
        x.fillStyle = gloomy ? '#5f8a66' : '#5fb36b'; x.beginPath(); x.arc(tx, 310, 70, 0, Math.PI * 2); x.fill();
      });
      x.fillStyle = gloomy ? '#9bb59a' : '#b8e0a8'; x.fillRect(0, 600, W, 120);
    } else if (place === 'school') {
      x.fillStyle = '#f2d7b6'; x.fillRect(760, 230, 420, 280);
      x.fillStyle = '#d9467a'; x.beginPath(); x.moveTo(740, 235); x.lineTo(970, 140); x.lineTo(1200, 235); x.fill();
      x.fillStyle = '#9cc8f0'; for (var c = 0; c < 3; c++) for (var r = 0; r < 2; r++) x.fillRect(800 + c * 130, 280 + r * 100, 80, 60);
      x.fillStyle = gloomy ? '#c9b99a' : '#e8d3a8'; x.fillRect(0, 510, W, 210);
    } else {
      x.fillStyle = gloomy ? '#8fb3c9' : '#7cbfe6'; x.fillRect(0, 380, W, 140);
      x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 5; x.beginPath();
      for (var wx = 0; wx <= W; wx += 80) { x.moveTo(wx, 400); x.quadraticCurveTo(wx + 20, 386, wx + 40, 400); x.quadraticCurveTo(wx + 60, 414, wx + 80, 400); }
      x.stroke();
      x.fillStyle = '#f3e3b6'; x.fillRect(0, 500, W, 220);
    }
    if (gloomy) { // 천천히 내리는 비
      x.strokeStyle = 'rgba(90,140,190,.8)'; x.lineWidth = 4; x.lineCap = 'round';
      for (var gx = 40; gx < W; gx += 90) for (var gy = 0; gy < 5; gy++) {
        var yy = ((gy * 150 + gx * 0.7 + t * 60) % 760) - 40;
        x.beginPath(); x.moveTo(gx, yy); x.lineTo(gx - 8, yy + 26); x.stroke();
      }
    }
  }

  // 막대 인형 움직임 (모두 느리게)
  var MOVES = {
    enter: function (t) { var k = Math.min(1, t / 2.5); k = 1 - Math.pow(1 - k, 3); return { dx: (k - 1) * (W / 2 + 300), dy: 0, rot: 0.07 * Math.sin(2 * Math.PI * t / 1.6) }; },
    sway: function (t) { return { dx: 0, dy: 0, rot: 0.07 * Math.sin(2 * Math.PI * t / 1.6) }; },
    dance: function (t) { return { dx: 40 * Math.sin(2 * Math.PI * t / 3), dy: 0, rot: 0.11 * Math.sin(2 * Math.PI * t / 1.5) }; },
    hop: function (t) { return { dx: 0, dy: -26 * Math.abs(Math.sin(Math.PI * t / 0.9)), rot: 0.03 * Math.sin(2 * Math.PI * t / 1.8) }; },
    droop: function (t) { return { dx: 0, dy: 8, rot: 0.035 * Math.sin(2 * Math.PI * t / 2.6) }; },
    walk: function (t) { return { dx: -120 + 240 * Math.min(1, t / SCENE), dy: -6 * Math.abs(Math.sin(Math.PI * t / 0.6)), rot: 0.05 * Math.sin(2 * Math.PI * t / 1.2) }; }
  };

  function wrap(x, text, maxW) {
    var lines = [], cur = '';
    Array.from(text).forEach(function (ch) {
      if (x.measureText(cur + ch).width > maxW && cur) {
        var cut = cur.lastIndexOf(' ');
        if (cut > 0) { lines.push(cur.slice(0, cut)); cur = cur.slice(cut + 1) + ch; } else { lines.push(cur); cur = ch; }
      } else cur += ch;
    });
    lines.push(cur);
    return lines;
  }
  var FONT = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
  function drawSubtitle(x, text) {
    x.font = '600 40px ' + FONT;
    var lines = wrap(x, text, W - 200), lh = 54, pad = 22, bh = lh * lines.length + pad * 2;
    x.fillStyle = 'rgba(255,255,255,.9)';
    roundRect(x, 60, 28, W - 120, bh, 24); x.fill();
    x.fillStyle = '#28222a'; x.textAlign = 'center'; x.textBaseline = 'top';
    lines.forEach(function (ln, i) { x.fillText(ln, W / 2, 28 + pad + i * lh + 4); });
  }
  function roundRect(x, l, t, w, h, r) {
    x.beginPath(); x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r); x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath();
  }

  function drawTitle(x, o) {
    x.fillStyle = '#fbf8f3'; x.fillRect(0, 0, W, H);
    if (o.titleImg) {
      var s = Math.min(380 / o.titleImg.width, 380 / o.titleImg.height);
      x.drawImage(o.titleImg, (W - o.titleImg.width * s) / 2, 80 + (380 - o.titleImg.height * s) / 2, o.titleImg.width * s, o.titleImg.height * s);
    }
    x.textAlign = 'center'; x.textBaseline = 'top';
    x.fillStyle = '#d9467a'; x.font = '700 60px ' + FONT; x.fillText(o.title, W / 2, 500);
    x.fillStyle = '#5b6270'; x.font = '500 30px ' + FONT; x.fillText(o.byline, W / 2, 590);
  }

  function drawScene(x, sc, t, place) {
    if (sc.image) { // 올린 장면 그림: 천천히 확대
      var z = 1 + 0.06 * t / SCENE, iw = sc.image.width, ih = sc.image.height, s = Math.max(W / iw, H / ih) * z;
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
      x.drawImage(sc.image, (W - iw * s) / 2, (H - ih * s) / 2, iw * s, ih * s);
    } else {
      drawBackground(x, place, sc.gloomy, t);
      if (sc.puppet) {
        var m = MOVES[sc.move](t), pu = sc.puppet, sc2 = (H * 0.5) / pu.bodyH;
        x.save();
        x.translate(W / 2 + m.dx, H * 0.88 + m.dy);
        x.rotate(m.rot);
        x.drawImage(pu, -pu.width * sc2 / 2, -pu.bodyH * sc2, pu.width * sc2, pu.height * sc2);
        x.restore();
      }
    }
    drawSubtitle(x, sc.text);
    // 대사: 장면 시간을 나눠 한 마디씩 말풍선으로 (첫 1초는 내레이션만)
    if (sc.lines && sc.lines.length) {
      var span = (SCENE - 1.2) / sc.lines.length, idx = Math.floor((t - 1) / span);
      if (t >= 1 && idx >= 0 && idx < sc.lines.length) drawBubble(x, sc.lines[idx], !sc.image);
    }
  }
  function drawBubble(x, text, nearPuppet) {
    x.font = '600 34px ' + FONT;
    var lines = wrap(x, text, 420), lh = 44, pad = 18, bw = 0;
    lines.forEach(function (l) { bw = Math.max(bw, x.measureText(l).width); });
    bw += pad * 2; var bh = lh * lines.length + pad * 2;
    var bx = nearPuppet ? W / 2 + 170 : W - bw - 60, by = nearPuppet ? H * 0.34 : H - bh - 40;
    bx = Math.min(bx, W - bw - 30);
    x.fillStyle = '#fff'; x.strokeStyle = '#28222a'; x.lineWidth = 3;
    roundRect(x, bx, by, bw, bh, 22); x.fill(); x.stroke();
    if (nearPuppet) { // 인형 쪽으로 향한 꼬리
      x.beginPath(); x.moveTo(bx + 30, by + bh - 4); x.lineTo(bx - 30, by + bh + 34); x.lineTo(bx + 70, by + bh - 4); x.closePath(); x.fill();
      x.beginPath(); x.moveTo(bx + 30, by + bh); x.lineTo(bx - 30, by + bh + 34); x.lineTo(bx + 70, by + bh); x.stroke();
    }
    x.fillStyle = '#28222a'; x.textAlign = 'left'; x.textBaseline = 'top';
    lines.forEach(function (l, i) { x.fillText(l, bx + pad, by + pad + i * lh + 3); });
  }

  // 잔잔한 배경음: 도-미-솔-미 (0.5초마다, 작게)
  function music(total) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext, ac = new AC(), dest = ac.createMediaStreamDestination();
      var master = ac.createGain(); master.gain.value = 0.5; master.connect(dest);
      var notes = [261.63, 329.63, 392.0, 329.63], t0 = ac.currentTime + 0.1;
      for (var i = 0; i * 0.5 < total; i++) {
        var o = ac.createOscillator(), g = ac.createGain(), st = t0 + i * 0.5;
        o.type = 'sine'; o.frequency.value = notes[i % 4];
        var fade = Math.min(1, (i * 0.5) / 1, (total - i * 0.5) / 1.5);
        g.gain.setValueAtTime(0.0001, st); g.gain.exponentialRampToValueAtTime(0.12 * Math.max(0.05, fade), st + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, st + 0.48);
        o.connect(g); g.connect(master); o.start(st); o.stop(st + 0.5);
      }
      return { track: dest.stream.getAudioTracks()[0], close: function () { ac.close(); } };
    } catch (e) { return null; }
  }

  function pickMime() {
    var list = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
    for (var i = 0; i < list.length; i++) if (window.MediaRecorder && MediaRecorder.isTypeSupported(list[i])) return list[i];
    return '';
  }

  // o: { title, byline, place, titleSrc, scenes:[{text, imageSrc?, drawingSrc?, move, gloomy}], music, onProgress }
  function make(o) {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return Promise.reject(new Error('unsupported'));
    var puppets = {};
    var jobs = [o.titleSrc ? loadImg(o.titleSrc).then(function (i) { o.titleImg = i; }) : null];
    o.scenes.forEach(function (sc) {
      if (sc.imageSrc) jobs.push(loadImg(sc.imageSrc).then(function (i) { sc.image = i; }));
      else if (sc.drawingSrc) {
        if (!puppets[sc.drawingSrc]) puppets[sc.drawingSrc] = loadImg(sc.drawingSrc).then(makePuppet);
        jobs.push(puppets[sc.drawingSrc].then(function (p) { sc.puppet = p; }));
      }
    });
    return Promise.all(jobs).then(function () {
      var canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
      var x = canvas.getContext('2d');
      var starts = o.scenes.map(function (_, i) { return TITLE - FADE + i * (SCENE - FADE); });
      var total = starts[starts.length - 1] + SCENE;
      function frame(T) {
        x.globalAlpha = 1;
        if (T < TITLE) drawTitle(x, o);
        o.scenes.forEach(function (sc, i) {
          var t = T - starts[i];
          if (t < 0 || t > SCENE) return;
          x.globalAlpha = Math.min(1, t / FADE);
          drawScene(x, sc, t, o.place);
        });
        var end = Math.max(0, (T - (total - 1.2)) / 1.2); // 마지막에 천천히 어두워짐
        if (end > 0) { x.globalAlpha = Math.min(1, end); x.fillStyle = '#000'; x.fillRect(0, 0, W, H); }
        x.globalAlpha = 1;
      }
      frame(0);
      var stream = canvas.captureStream(FPS), mime = pickMime(), audio = o.music ? music(total) : null;
      if (audio && audio.track) stream.addTrack(audio.track);
      var rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 5000000 } : undefined), chunks = [];
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      return new Promise(function (res, rej) {
        rec.onerror = function (e) { rej(e.error || new Error('record')); };
        rec.onstop = function () {
          if (audio) audio.close();
          var type = (mime || 'video/webm').split(';')[0];
          res({ blob: new Blob(chunks, { type: type }), ext: /mp4/.test(type) ? 'mp4' : 'webm', seconds: total });
        };
        rec.start(500);
        var t0 = performance.now();
        // requestAnimationFrame 은 다른 탭으로 가면 멈추므로 타이머로 그립니다
        var timer = setInterval(function () {
          var T = (performance.now() - t0) / 1000;
          if (T >= total) { clearInterval(timer); frame(total); setTimeout(function () { rec.stop(); }, 200); return; }
          frame(T);
          if (o.onProgress) o.onProgress(T / total);
        }, 1000 / FPS);
      });
    });
  }

  return { make: make, makePuppet: makePuppet, SCENE: SCENE };
})();
