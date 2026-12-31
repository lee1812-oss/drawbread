/* 빵을그리다 냉동고 지킴이 — 7세그먼트 숫자 읽기 엔진 v003 (2026-12-08)
 * v003: ① 자리 간격이 넓은 온도판(간격/높이 1.0 넘음)도 읽게 시험 범위를 넓힘
 *       ③ 켜진 획으로 설명되지 않는 빛이 많으면 감점(8을 3으로 읽던 문제)
 *       ② 숫자 왼쪽에 따로 있는 「-」 표시등을 찾아 영하로 읽음(전에는 빠뜨리고 감점까지 해서 엉뚱한 숫자를 고름)
 * 브라우저 안에서만 계산한다(사진을 밖으로 보내지 않고 숫자를 읽음).
 * 방법: 숫자 칸 네모를 잘라 → 색(빨강/초록 LED·어두운 LCD) 골라 밝기 보정 → 흑백으로 나눔 →
 *       자리마다 7개 획(a~g) 위치의 밝기를 재서 켜짐/꺼짐 → 글자로 바꿈.
 * 기울어진 글꼴·자리 간격·약간 돌아간 화면은 여러 값을 시험해 가장 또렷한 것을 고른다.
 */
(function (G) {
  'use strict';
  // 획 순서 a b c d e f g (a=위, b=오른위, c=오른아래, d=아래, e=왼아래, f=왼위, g=가운데)
  var TABLE = {
    '1111110': '0', '0110000': '1', '1101101': '2', '1111001': '3', '0110011': '4',
    '1011011': '5', '1011111': '6', '0011111': '6', '1110000': '7', '1110010': '7',
    '1111111': '8', '1111011': '9', '1110011': '9', '0000001': '-', '0000000': ' ',
    '1001111': 'E', '1000111': 'F', '0111101': 'd', '0110111': 'H', '0001110': 'L',
    '1100111': 'P', '0000101': 'r', '0011101': 'o', '0010101': 'n', '1110111': 'A'
  };
  var DIGITS = '0123456789';
  // 자리 안 위치(가로 u 0~1, 세로 v 0~1)에서 획마다 재는 점들
  function segPts() {
    var S = [], i, j;
    function H(v) { var a = []; for (i = 0; i < 5; i++) for (j = -1; j <= 1; j++) a.push([0.3 + i * 0.1, v + j * 0.025]); return a; }
    function V(u, v0) { var a = []; for (i = 0; i < 5; i++) for (j = -1; j <= 1; j++) a.push([u + j * 0.035, v0 + i * 0.05]); return a; }
    S.push(H(0.06));        // a
    S.push(V(0.90, 0.17));  // b
    S.push(V(0.90, 0.63));  // c
    S.push(H(0.94));        // d
    S.push(V(0.10, 0.63));  // e
    S.push(V(0.10, 0.17));  // f
    S.push(H(0.50));        // g
    return S;
  }
  var PTS = segPts();

  // ── 1. 잘라내기: 원본(비디오/캔버스/이미지)에서 네모 영역을 높이 H 픽셀로 잘라 돌림 보정
  function crop(src, roi, rot, H) {
    H = H || 72;
    var sc = H / roi.h, W = Math.max(8, Math.round(roi.w * sc));
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingEnabled = true;
    x.translate(W / 2, H / 2);
    if (rot) x.rotate(-rot * Math.PI / 180);
    x.scale(sc, sc);
    x.drawImage(src, -(roi.x + roi.w / 2), -(roi.y + roi.h / 2));
    return x.getImageData(0, 0, W, H);
  }

  // ── 2. 색 고르기: 숫자가 밝게 나오는 값 한 장(0~255)
  function channel(img, ch) {
    var d = img.data, n = img.width * img.height, o = new Float32Array(n), i, r, g, b;
    for (i = 0; i < n; i++) {
      r = d[i * 4]; g = d[i * 4 + 1]; b = d[i * 4 + 2];
      if (ch === 'red') o[i] = Math.max(0, r - Math.max(g, b) * 0.85);         // 흰 반사는 빠짐
      else if (ch === 'ledr') o[i] = Math.max(0, r - Math.min(g, b) - 20) * 0.6 + Math.max(0, r - 170) * 1.2; /* v006 2027-01-01: 붉은 LED의 흰 심까지 채워 읽음(짧은 노출 여러 장 겹친 사진용) */
      else if (ch === 'green') o[i] = Math.max(0, g - Math.max(r, b) * 0.85);
      else if (ch === 'dark') o[i] = 255 - (0.3 * r + 0.59 * g + 0.11 * b);   // LCD 어두운 숫자
      else o[i] = Math.max(r, g, b);                                         // 일반 LED
    }
    return o;
  }
  function guessChannel(img) {
    // 가장 밝은 10% 점의 색으로 LED 색을 짐작
    var d = img.data, n = img.width * img.height, arr = [], i;
    for (i = 0; i < n; i++) arr.push([Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]), i]);
    arr.sort(function (a, b) { return b[0] - a[0]; });
    var k = Math.max(1, Math.floor(n * 0.1)), R = 0, Gg = 0, B = 0, lum = 0;
    for (i = 0; i < k; i++) { var p = arr[i][1] * 4; R += d[p]; Gg += d[p + 1]; B += d[p + 2]; }
    R /= k; Gg /= k; B /= k;
    for (i = 0; i < n; i++) lum += d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2];
    lum /= n * 3;
    if (lum > 120 && Math.abs(R - Gg) < 40 && Math.abs(Gg - B) < 50) return 'dark';
    if (R > Gg * 1.35 && R > B * 1.35) return 'red';
    if (Gg > R * 1.25 && Gg > B * 1.1) return 'green';
    return 'max';
  }

  // ── 3. 밝기 보정: 넓은 배경(반사·그림자)을 빼고 0~1로 펼침
  function boxBlur(a, W, H, r) {
    var t = new Float32Array(W * H), o = new Float32Array(W * H), x, y, s, k;
    for (y = 0; y < H; y++) { s = 0; for (x = -r; x <= r; x++) s += a[y * W + Math.min(W - 1, Math.max(0, x))];
      for (x = 0; x < W; x++) { t[y * W + x] = s / (2 * r + 1); k = Math.min(W - 1, x + r + 1); s += a[y * W + k] - a[y * W + Math.max(0, x - r)]; } }
    for (x = 0; x < W; x++) { s = 0; for (y = -r; y <= r; y++) s += t[Math.min(H - 1, Math.max(0, y)) * W + x];
      for (y = 0; y < H; y++) { o[y * W + x] = s / (2 * r + 1); k = Math.min(H - 1, y + r + 1); s += t[k * W + x] - t[Math.max(0, y - r) * W + x]; } }
    return o;
  }
  function otsu(a) {
    var h = new Array(64).fill(0), n = a.length, i, mx = 0;
    for (i = 0; i < n; i++) if (a[i] > mx) mx = a[i];
    if (mx <= 0) return { t: 1, mx: 0 };
    for (i = 0; i < n; i++) h[Math.min(63, Math.floor(a[i] / mx * 63.999))]++;
    var sum = 0, sB = 0, wB = 0, best = 0, th = 32;
    for (i = 0; i < 64; i++) sum += i * h[i];
    for (i = 0; i < 64; i++) { wB += h[i]; if (!wB) continue; var wF = n - wB; if (!wF) break; sB += i * h[i];
      var mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF); if (v > best) { best = v; th = i; } }
    return { t: (th + 0.5) / 64 * mx, mx: mx };
  }
  function prep(img, ch) {
    var W = img.width, H = img.height, a = channel(img, ch), i;
    var bg = boxBlur(a, W, H, Math.max(3, Math.round(H * 0.45)));
    var lo = new Float32Array(W * H);
    for (i = 0; i < a.length; i++) lo[i] = Math.max(0, a[i] - bg[i] * 0.6);
    var o = otsu(lo), bin = new Uint8Array(W * H), on = 0;
    for (i = 0; i < lo.length; i++) if (lo[i] > o.t) { bin[i] = 1; on++; }
    return { W: W, H: H, bin: bin, frac: on / (W * H), contrast: o.mx };
  }

  // ── 4. 숫자 높이(위·아래 끝)와 오른쪽 끝 찾기
  function vBounds(P) {
    var W = P.W, H = P.H, rows = [], y, x, c, top = -1, bot = -1, lim = Math.max(2, W * 0.03);
    for (y = 0; y < H; y++) { c = 0; for (x = 0; x < W; x++) c += P.bin[y * W + x]; rows.push(c); }
    for (y = 0; y < H; y++) if (rows[y] >= lim) { top = y; break; }
    for (y = H - 1; y >= 0; y--) if (rows[y] >= lim) { bot = y; break; }
    if (top < 0 || bot - top < H * 0.3) return { top: 0, bot: H - 1 };
    return { top: top, bot: bot };
  }
  function edges(P, vb, s) {
    // 기울기 s를 펴고 본 숫자 묶음의 왼쪽·오른쪽 끝
    var W = P.W, OFF = 40, yc = (vb.top + vb.bot) / 2, cols = new Float32Array(W + OFF * 2), x, y, xx;
    for (y = vb.top; y <= vb.bot; y++) for (x = 0; x < W; x++) if (P.bin[y * W + x]) { xx = Math.round(x - (yc - y) * s) + OFF; if (xx >= 0 && xx < W + OFF * 2) cols[xx]++; }
    var lim = Math.max(2, (vb.bot - vb.top) * 0.08), R = W - 1, L = 0;
    for (x = W + OFF * 2 - 1; x >= 0; x--) if (cols[x] >= lim) { R = x - OFF + 0.5; break; }
    for (x = 0; x < W + OFF * 2; x++) if (cols[x] >= lim) { L = x - OFF - 0.5; break; }
    return { L: L, R: R };
  }

  // ── 5. 자리 하나 읽기
  function sampleCell(P, vb, s, xR, pitch, wr, idx) {
    // idx: 오른쪽에서 몇 번째 자리(0=맨 오른쪽)
    var Hd = vb.bot - vb.top + 1, dw = pitch * wr, x0 = xR - idx * pitch - dw, yc = (vb.top + vb.bot) / 2;
    var fr = [], k, p, on, tot, u, v, X, Y;
    for (k = 0; k < 7; k++) {
      on = 0; tot = 0;
      for (p = 0; p < PTS[k].length; p++) {
        u = PTS[k][p][0]; v = PTS[k][p][1];
        Y = Math.round(vb.top + v * (Hd - 1));
        X = Math.round(x0 + u * dw + (yc - Y) * s);
        tot++;
        if (X >= 0 && X < P.W && Y >= 0 && Y < P.H && P.bin[Y * P.W + X]) on++;
      }
      fr.push(on / tot);
    }
    var bits = fr.map(function (f) { return f > 0.5 ? '1' : '0'; }).join('');
    var clar = fr.reduce(function (a, f) { return a + Math.abs(2 * f - 1); }, 0) / 7;
    var ch = TABLE[bits], near = false;
    /* v004 조조: 윗획(a)이 짧고 오른쪽에 붙은 「7」을 「1」로 읽던 문제(공장 복도 컨트롤러) — b·c만 켜졌는데 윗획 자리에 잉크가 조금이라도(20% 이상) 있으면 7 */
    if (ch === '1' && fr[0] >= 0.2) ch = '7';
    if (ch === undefined) {
      // 한 획만 다르면 가까운 숫자로(믿음도 깎음)
      var best = null, bd = 9;
      Object.keys(TABLE).forEach(function (key) { var dd = 0; for (var i = 0; i < 7; i++) if (key[i] !== bits[i]) dd++; if (dd < bd && DIGITS.indexOf(TABLE[key]) >= 0) { bd = dd; best = TABLE[key]; } });
      if (bd === 1) { ch = best; near = true; } else ch = '?';
    }
    return { ch: ch, clar: clar, near: near, bits: bits };
  }

  function format(chars, dp) {
    // 앞쪽 빈칸 제거, 소수점 끼우기
    var s = chars.join('');
    var lead = s.match(/^ */)[0].length, body = s.slice(lead);
    var bad = 0;
    if (/ /.test(body)) bad++;
    if (body.indexOf('-') > 0) bad++;
    if (/\?/.test(body)) bad += 2;
    var txt = body.replace(/ /g, '');
    if (dp > 0 && /^-?\d+$/.test(txt) && txt.replace('-', '').length > dp) txt = txt.slice(0, txt.length - dp) + '.' + txt.slice(txt.length - dp);
    var num = /^-?\d+(\.\d+)?$/.test(txt) ? parseFloat(txt) : null;
    return { text: txt, num: num, bad: bad };
  }

  // v003: 첫 숫자 왼쪽에 납작한 가로 막대(따로 있는 「-」 표시등)가 있는지
  function minusLeft(P, vb, s, xLim, pitch) {
    var W = P.W, Hd = vb.bot - vb.top + 1, yc = (vb.top + vb.bot) / 2, y, x, xx, n = 0, x1 = 1e9, x2 = -1e9, y1 = 1e9, y2 = -1e9;
    var yA = Math.max(0, Math.round(vb.top - Hd * 0.1)), yB = Math.min(P.H - 1, vb.bot);
    for (y = yA; y <= yB; y++) for (x = 0; x < W; x++) if (P.bin[y * W + x]) {
      xx = x - (yc - y) * s; if (xx >= xLim || xx < xLim - pitch * 1.6) continue;
      n++; if (xx < x1) x1 = xx; if (xx > x2) x2 = xx; if (y < y1) y1 = y; if (y > y2) y2 = y;
    }
    if (n < 3) return false;
    var h = y2 - y1 + 1, w = x2 - x1 + 1, mid = ((y1 + y2) / 2 - vb.top) / Hd;
    if (h <= Hd * 0.3 && w >= h * 0.9 && mid > 0.25 && mid < 0.75 && n <= w * h * 1.01) return true;
    return !!(G.FzSeg7 && G.FzSeg7.barOnly) && minusBar(P, vb, s, xLim, pitch);
  }
  /* v005 2026-12-31 조조: 밤에 「-」 바로 아래로 불빛이 비치면(냉동창고 A) 빛과 「-」가 한 덩어리로 계산돼 부호를 놓침 → 이어진 덩어리마다 따로 보고 납작한 가로 막대가 꼭 하나 있으면 「-」로 인정. 영하 냉동고(barOnly)에서만 */
  function minusBar(P, vb, s, xLim, pitch) {
    var W = P.W, H = P.H, Hd = vb.bot - vb.top + 1, yc = (vb.top + vb.bot) / 2, seen = new Uint8Array(W * H), hit = 0, y, x;
    for (y = vb.top; y <= vb.bot; y++) for (x = 0; x < W; x++) {
      var i0 = y * W + x; if (!P.bin[i0] || seen[i0]) continue;
      var st = [i0], n = 0, x1 = 1e9, x2 = -1, y1 = 1e9, y2 = -1; seen[i0] = 1;
      while (st.length) { var i = st.pop(), cx = i % W, cy = (i - cx) / W; n++; if (cx < x1) x1 = cx; if (cx > x2) x2 = cx; if (cy < y1) y1 = cy; if (cy > y2) y2 = cy;
        if (cx > 0 && P.bin[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; st.push(i - 1); } if (cx < W - 1 && P.bin[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; st.push(i + 1); }
        if (cy > 0 && P.bin[i - W] && !seen[i - W]) { seen[i - W] = 1; st.push(i - W); } if (cy < H - 1 && P.bin[i + W] && !seen[i + W]) { seen[i + W] = 1; st.push(i + W); } }
      var h = y2 - y1 + 1, w = x2 - x1 + 1, my = (y1 + y2) / 2, mid = (my - vb.top) / Hd, xr = x2 - (yc - my) * s, xl = x1 - (yc - my) * s;
      if (xr >= xLim || xl < xLim - pitch * 1.6) continue;
      if (h >= Hd * 0.08 && h <= Hd * 0.3 && w >= h * 1.1 && w <= pitch * 0.7 && mid > 0.33 && mid < 0.62 && n >= w * h * 0.55) hit++;
    }
    return hit === 1;
  }

  // v003: 켜진 획으로 설명되지 않는 빛의 비율(8을 3으로 읽는 것처럼 획을 빠뜨린 해석을 걸러냄)
  var REG = { a: [.12, .88, -.04, .16], b: [.74, 1.08, .06, .52], c: [.74, 1.08, .48, .94], d: [.12, .88, .84, 1.04], e: [-.08, .26, .48, .94], f: [-.08, .26, .06, .52], g: [.12, .88, .4, .6] };
  var SEGK = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  function unexplained(P, vb, s, xR, pitch, wr, cells, first) {
    var W = P.W, Hd = vb.bot - vb.top + 1, yc = (vb.top + vb.bot) / 2, dw = pitch * wr, n = cells.length, y, x, xx, j, k, tot = 0, bad = 0;
    var xS = xR - (n - 1 - first) * pitch - dw - dw * 0.08;
    for (y = vb.top; y <= vb.bot; y++) { var v = (y - vb.top) / Math.max(1, Hd - 1);
      for (x = 0; x < W; x++) { if (!P.bin[y * W + x]) continue; xx = x - (yc - y) * s; if (xx < xS || xx > xR + 1) continue; tot++;
        var ok = false;
        for (j = first; j < n && !ok; j++) { var bits = cells[j].bits, x0 = xR - (n - 1 - j) * pitch - dw, u = (xx - x0) / dw;
          if (u < -0.15 || u > 1.15) continue;
          for (k = 0; k < 7; k++) if (bits[k] === '1') { var R = REG[SEGK[k]]; if (u >= R[0] && u <= R[1] && v >= R[2] && v <= R[3]) { ok = true; break; } } }
        if (!ok) bad++; } }
    return tot ? bad / tot : 0;
  }

  function decode(P, vb, o) {
    var E = o.E || edges(P, vb, o.s), xR = E.R, Hd = vb.bot - vb.top + 1, pitch = Hd * o.p, cells = [], i;
    for (i = 0; i < o.n; i++) cells.unshift(sampleCell(P, vb, o.s, xR, pitch, o.wr, i));
    // 맨 왼쪽 글자보다 더 왼쪽에 켜진 점이 남으면(부호·숫자를 빠뜨림) 감점
    var first = -1; for (i = 0; i < cells.length; i++) if (cells[i].ch !== ' ') { first = i; break; }
    var leftMiss = 0, minus = false;
    if (first >= 0) {
      var x0 = xR - (o.n - 1 - first) * pitch - pitch * o.wr;
      minus = cells[first].ch !== '-' && minusLeft(P, vb, o.s, x0 - pitch * 0.04, pitch);
      if (!minus) { if (E.L < x0 - pitch * 0.25) leftMiss = 1; if (E.L < xR - o.n * pitch - pitch * 0.3) leftMiss = 1; }
    }
    var unexp = first >= 0 ? unexplained(P, vb, o.s, xR, pitch, o.wr, cells, first) : 0;
    var f = format(cells.map(function (c) { return c.ch; }), o.dp);
    if (minus && f.num !== null && f.text.charAt(0) !== '-') { f.text = '-' + f.text; f.num = -f.num; }
    var clar = cells.reduce(function (a, c) { return a + c.clar; }, 0) / cells.length;
    var score = clar - unexp * 1.5 - f.bad * 0.25 - cells.filter(function (c) { return c.near; }).length * 0.15 - leftMiss * 0.4;
    if (f.num === null) score -= 0.3;
    if (o.n === 3 && o.dp && G.FzSeg7 && G.FzSeg7.barOnly && !/^-?\d\d\.\d$/.test(f.text)) score -= 0.2; /* v006: 냉동창고 A는 「-18.6」처럼 두 자리+소수 꼴이 기본 */
    // 숫자 자리가 하나도 없으면 실격
    if (!/\d/.test(f.text)) score -= 0.5;
    return { text: f.text, num: f.num, score: score, clar: clar, cells: cells };
  }

  var S_LIST = [-0.05, 0, 0.05, 0.1, 0.15, 0.2, 0.25];
  var P_LIST = [0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.35, 1.4];
  var WR_LIST = [0.5, 0.6, 0.7, 0.8, 0.9];

  /**
   * read(src, cfg) → { text, num, conf(0~100), params }
   * cfg: { roi:{x,y,w,h}(원본 픽셀), n:자리 수, dp:소수 자리(0/1), ch:'auto'|'red'|'green'|'max'|'dark',
   *        tune:{ch,rot,s,p,wr}(맞춤 값, 있으면 그 근처만 시험) }
   */
  function read(src, cfg) {
    var tune = cfg.tune || null, rots = tune ? [tune.rot || 0] : (cfg.rots || [0, -2.5, 2.5]);
    var best = null;
    rots.forEach(function (rot) {
      var img = crop(src, cfg.roi, rot, 72);
      var chs = tune ? [tune.ch] : (cfg.ch && cfg.ch !== 'auto' ? String(cfg.ch).split(',') : uniq([guessChannel(img), 'max', 'dark']));
      chs.forEach(function (ch) {
        var P = prep(img, ch); if (P.frac < 0.01 || P.frac > 0.7) return;
        var vb = vBounds(P);
        var sL = tune ? near3(tune.s, 0.03) : S_LIST, pL = tune ? near3(tune.p, 0.04) : P_LIST, wL = tune ? [tune.wr] : WR_LIST;
        sL.forEach(function (s) { var E = edges(P, vb, s); pL.forEach(function (p) { wL.forEach(function (wr) {
          var r = decode(P, vb, { s: s, p: p, wr: wr, n: cfg.n, dp: cfg.dp || 0, E: E });
          if (!best || r.score > best.score) { r.params = { ch: ch, rot: rot, s: s, p: p, wr: wr }; best = r; }
        }); }); });
      });
    });
    if (!best) return { text: '', num: null, conf: 0, params: null };
    var conf = Math.max(0, Math.min(100, Math.round(best.score * 100)));
    if (best.num === null) conf = Math.min(conf, 30);
    return { text: best.text, num: best.num, conf: conf, params: best.params };
  }
  function near3(v, d) { return [v - d, v, v + d]; }
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }

  /** 맞추기: 사람이 알려 준 지금 온도(예 "-18.5")와 똑같이 읽히는 설정 중 가장 또렷한 것 */
  function tune(src, cfg, truth) {
    var want = String(truth).trim().replace(/\s/g, ''), best = null, anyBest = null;
    [-4, -2, 0, 2, 4].forEach(function (rot) {
      var img = crop(src, cfg.roi, rot, 72);
      (G.FzSeg7 && G.FzSeg7.barOnly ? ['ledr', 'red', 'max'] : ['red', 'green', 'max', 'dark']).forEach(function (ch) {
        var P = prep(img, ch); if (P.frac < 0.01 || P.frac > 0.7) return;
        var vb = vBounds(P);
        [-0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3].forEach(function (s) {
          var E = edges(P, vb, s);
          for (var p = 0.5; p <= 1.51; p += 0.025) WR_LIST.concat([0.75, 0.85]).forEach(function (wr) {
            var r = decode(P, vb, { s: s, p: p, wr: wr, n: cfg.n, dp: cfg.dp || 0, E: E });
            r.params = { ch: ch, rot: rot, s: s, p: Math.round(p * 1000) / 1000, wr: wr };
            if (!anyBest || r.score > anyBest.score) anyBest = r;
            if (r.text === want && (!best || r.score > best.score)) best = r;
          });
        });
      });
    });
    if (!best) return { ok: false, got: anyBest ? anyBest.text : '', params: anyBest ? anyBest.params : null, score: anyBest ? anyBest.score : 0 }; /* v015: 정답 없이 부르면 가장 그럴듯한 판독과 그 설정을 돌려줌(자동 보정용) */
    return { ok: true, tune: best.params, conf: Math.round(Math.max(0, best.score) * 100) };
  }

  /** 여러 장을 읽어 다수결(LED 깜빡임 대비) */
  function vote(results) {
    var cnt = {}, best = null;
    results.forEach(function (r) { if (!r || r.num === null) return; var k = r.text; cnt[k] = (cnt[k] || 0) + 1; });
    Object.keys(cnt).forEach(function (k) { if (!best || cnt[k] > cnt[best]) best = k; });
    if (!best) { var r0 = results.slice().sort(function (a, b) { return (b.conf || 0) - (a.conf || 0); })[0]; return { text: r0 ? r0.text : '', num: null, conf: 0, agree: 0, total: results.length }; }
    var same = results.filter(function (r) { return r && r.text === best; });
    var conf = Math.round(same.reduce(function (a, r) { return a + r.conf; }, 0) / same.length * (0.5 + 0.5 * same.length / results.length));
    return { text: best, num: same[0].num, conf: conf, agree: same.length, total: results.length };
  }

  /** 흑백 그림(보조 읽기·화면 확인용) */
  function binCanvas(src, cfg) {
    var t = cfg.tune || {}, img = crop(src, cfg.roi, t.rot || 0, 72), P = prep(img, t.ch || guessChannel(img));
    var c = document.createElement('canvas'); c.width = P.W; c.height = P.H;
    var x = c.getContext('2d'), o = x.createImageData(P.W, P.H);
    for (var i = 0; i < P.bin.length; i++) { var v = P.bin[i] ? 0 : 255; o.data[i * 4] = o.data[i * 4 + 1] = o.data[i * 4 + 2] = v; o.data[i * 4 + 3] = 255; }
    x.putImageData(o, 0, 0); return c;
  }

  /** 보조 읽기(Tesseract.js, 필요할 때만 불러옴). 실패하면 null */
  var tessP = null;
  function tesseract(src, cfg) {
    if (!tessP) tessP = new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.onload = function () { G.Tesseract.createWorker('eng').then(function (w) { return w.setParameters({ tessedit_char_whitelist: '-.0123456789', tessedit_pageseg_mode: '7' }).then(function () { ok(w); }); }).catch(no); };
      s.onerror = no; document.head.appendChild(s);
    });
    return tessP.then(function (w) { return w.recognize(binCanvas(src, cfg)); }).then(function (r) {
      var t = String(r.data.text || '').replace(/[^\-.0-9]/g, '');
      if (!/^-?\d{1,3}(\.\d)?$/.test(t)) return null;
      return { text: t, num: parseFloat(t), conf: Math.min(45, Math.round(r.data.confidence * 0.5)), by: 'tesseract' };
    }).catch(function () { return null; });
  }

  G.FzSeg7 = { read: read, tune: tune, vote: vote, crop: crop, binCanvas: binCanvas, tesseract: tesseract, TABLE: TABLE };
})(window);
