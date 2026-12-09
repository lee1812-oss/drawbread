/* 냉동고 지킴이 · 숫자 칸 자동 찾기 v001 (2026-12-09 조조)
   같은 모양 컨트롤 박스(빨간 7세그 「현재온도」 왼쪽 · 「설정온도」 오른쪽)에서
   카메라 위치가 바뀌어도 「현재온도」 숫자 칸을 스스로 다시 찾는다.
   안전 규칙: 빨간 숫자 묶음이 두 개(현재온도·설정온도) 다 읽힐 때만 왼쪽 것을 고른다.
   하나만 보이면 설정온도를 현재온도로 착각할 수 있으므로 칸을 바꾸지 않는다. */
(function (G) {
  var K = { w: 3.08, pr: 0.17, top: 0.04, h: 1.13, sep: [2.4, 3.6] };   // 칸 = 숫자 높이(Hd) 기준 비율 (12/09 공장 복도 수동 칸으로 맞춤)
  function grab(src, maxW) {
    var W = src.videoWidth || src.naturalWidth || src.width, H = src.videoHeight || src.naturalHeight || src.height;
    var s = Math.min(1, maxW / W), c = document.createElement('canvas');
    c.width = Math.round(W * s); c.height = Math.round(H * s);
    var x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, c.width, c.height);
    return { W: W, H: H, s: s, w: c.width, h: c.height, d: x.getImageData(0, 0, c.width, c.height).data };
  }
  function mask(g) {
    var n = g.w * g.h, m = new Uint8Array(n), d = g.d;
    for (var i = 0; i < n; i++) { var r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2]; m[i] = (r > 110 && r - Math.max(gg, b) > 55) ? 1 : 0; }
    return m;
  }
  // 빨간 점이 가장 많이 몰린 가로 띠(숫자 줄) 찾기
  function band(g, m) {
    var cnt = new Float32Array(g.h), y, x;
    for (y = 0; y < g.h; y++) { var c = 0; for (x = 0; x < g.w; x++) c += m[y * g.w + x]; cnt[y] = c; }
    var sm = new Float32Array(g.h), best = -1, by = 0;
    for (y = 0; y < g.h; y++) { var a = 0, k = 0; for (var j = -2; j <= 2; j++) if (y + j >= 0 && y + j < g.h) { a += cnt[y + j]; k++; } sm[y] = a / k; if (sm[y] > best) { best = sm[y]; by = y; } }
    if (best < 4) return null;
    var th = best * 0.12, T = by, B = by;
    while (T > 0 && sm[T - 1] > th) T--; while (B < g.h - 1 && sm[B + 1] > th) B++;
    return { T: T, B: B, Hd: B - T + 1 };
  }
  // 띠 안의 빨간 덩어리(숫자·부호) 오른쪽 끝 목록
  function ends(g, m, b) {
    var col = [], x, y, gap = Math.max(1, Math.round(b.Hd * 0.1)), out = [], on = false, last = -99, start = 0;
    for (x = 0; x < g.w; x++) { var c = 0; for (y = b.T; y <= b.B; y++) c += m[y * g.w + x]; col.push(c >= Math.max(1, b.Hd * 0.06)); }
    var runs = [];
    for (x = 0; x < g.w; x++) if (col[x]) { if (x - last > gap + 1) runs.push([x, x]); else runs[runs.length - 1][1] = x; last = x; }
    return runs;
  }
  function roiAt(g, b, xR) {   // xR: 축소 그림 좌표의 오른쪽 끝 → 원본 좌표 칸
    var s = g.s, Hd = b.Hd / s, R = xR / s + Hd * K.pr;
    var w = Hd * K.w, x = Math.max(0, R - w), y = Math.max(0, b.T / s - Hd * K.top), h = Math.min(g.H - y, Hd * K.h);
    return { x: Math.round(x), y: Math.round(y), w: Math.round(Math.min(w, g.W - x)), h: Math.round(h) };
  }
  function ok(r, dp) { if (!r || r.num === null || r.conf < 75 || r.num < -45 || r.num > 30) return false; return dp === 0 ? /^-?\d{1,2}$/.test(r.text) : /^-?\d{1,2}\.\d$/.test(r.text); }
  var JIT = [[0, 1, 0], [0, 1, -0.05], [0, 1, 0.05], [0.06, 0.95, 0], [-0.06, 1, -0.03], [0, 0.95, 0.08]];
  function readBest(src, roi, Hd, o) {
    var best = null, neg = null;
    for (var i = 0; i < JIT.length; i++) {
      var j = JIT[i], r2 = { x: Math.max(0, Math.round(roi.x + j[0] * Hd)), y: Math.max(0, Math.round(roi.y + j[2] * Hd)), w: Math.round(roi.w * j[1]), h: roi.h }, r;
      try { r = G.FzSeg7.read(src, { roi: r2, n: o.n || 4, dp: o.dp === undefined ? 1 : o.dp, ch: 'auto' }); } catch (e) { r = null; }
      if (r && (!best || (r.conf || 0) > best.r.conf)) best = { r: r, roi: r2 };
      if (r && r.num !== null && /^-/.test(r.text || '') && ok(r, o.dp) && (!neg || (r.conf || 0) > neg.r.conf)) neg = { r: r, roi: r2 };
      if (best && best.r.conf >= 90 && ok(best.r, o.dp) && /^-/.test(best.r.text || '')) break;
    }
    if (best) best.neg = neg;
    return best;
  }
  /* find(src, {n,dp}) → {ok, roi, val, conf, other, why} */
  function find(src, o) {
    o = o || {}; if (!G.FzSeg7) return { ok: false, why: 'no-reader' };
    var g = grab(src, 640), m = mask(g), b = band(g, m);
    if (!b || b.Hd < 6) return { ok: false, why: '빨간 숫자가 안 보임' };
    var Hd = b.Hd / g.s, runs = ends(g, m, b), cand = [];
    runs.forEach(function (rn) {
      var roi = roiAt(g, b, rn[1]); if (roi.w < 20) return;
      var bt = readBest(src, roi, Hd, o);
      if (bt && ok(bt.r, o.dp)) cand.push({ roi: bt.roi, val: bt.r.num, text: bt.r.text, conf: bt.r.conf, xR: rn[1] / g.s, neg: bt.neg ? { roi: bt.neg.roi, val: bt.neg.r.num, text: bt.neg.r.text, conf: bt.neg.r.conf } : null });
    });
    cand.sort(function (a, c) { return a.xR - c.xR; });
    var groups = [];
    cand.forEach(function (c) {   // 같은 숫자 묶음(겹치는 칸)에서는 믿음도 높은 것 하나만
      var gp = groups[groups.length - 1];
      if (gp && c.roi.x < gp.roi.x + gp.roi.w * 0.6) { if (c.conf > gp.conf) groups[groups.length - 1] = c; }
      else groups.push(c);
    });
    for (var i = 0; i < groups.length; i++) for (var k = i + 1; k < groups.length; k++) {
      var sep = (groups[k].xR - groups[i].xR) / Hd;
      /* v002 2026-12-09: 설정온도가 영하(-)인데 현재온도를 마이너스 없이 읽은 칸은 고르지 않는다(마이너스가 칸 밖으로 빠진 것). 마이너스까지 읽힌 칸이 있으면 그 칸을 쓰고, 없으면 칸을 바꾸지 않는다. */
      if (sep >= K.sep[0] && sep <= K.sep[1] && /^-/.test(groups[k].text) && !/^-/.test(groups[i].text)) { if (groups[i].neg) { var nn = groups[i].neg; return { ok: true, roi: nn.roi, val: nn.val, text: nn.text, conf: nn.conf, other: groups[k].text, sep: Math.round(sep * 100) / 100 }; } continue; }
      if (sep >= K.sep[0] && sep <= K.sep[1]) return { ok: true, roi: groups[i].roi, val: groups[i].val, text: groups[i].text, conf: groups[i].conf, other: groups[k].text, sep: Math.round(sep * 100) / 100 };
    }
    return { ok: false, why: groups.length ? '현재온도·설정온도 두 숫자가 함께 안 읽힘' : '숫자를 못 읽음', found: groups.map(function (x) { return x.text; }) };
  }
  G.FzAuto = { find: find, K: K, VER: 'v002' };
})(window);
