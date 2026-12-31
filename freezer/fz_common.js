/* 빵을그리다 냉동고 지킴이 — 공통(서버 주소, 열쇠 보관, 시험용 가짜 자료) v001 */
(function (G) {
  'use strict';
  var FZ_VER = 'v058';
  // 서버(Apps Script 웹 앱) 주소. 열쇠가 없으면 아무것도 못 읽고 못 쓴다.
  var FZ_API = 'https://script.google.com/macros/s/AKfycbx1HPzq2ET-snCvGVhN3yU3K-Xi9FEQVUFCe9D9PjVICYGt4n-fh3pGRW1oxlxOalFO/exec';
  var SLOT = ((location.search.match(/[?&]cam=(\d)/) || [])[1]) || '1';
  /* v035 2026-12-14 조조: 한 PC에 웹캠 여러 대 → cam.html?cam=2 처럼 열면 저장 칸·기기ID가 따로 생김(회사 열쇠는 기본 칸에서 복사) */
  var LS = 'drawbread.freezer.v1' + (SLOT !== '1' ? '.c' + SLOT : '');
  try { if (SLOT !== '1') { var _o = JSON.parse(localStorage.getItem(LS) || '{}'); if (!_o.key) { var _b = JSON.parse(localStorage.getItem('drawbread.freezer.v1') || '{}'); if (_b.key) { _o.key = _b.key; localStorage.setItem(LS, JSON.stringify(_o)); } } } } catch (e) {}
  function load() { try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) { return {}; } }
  function save(o) { localStorage.setItem(LS, JSON.stringify(o)); }
  function get(k, d) { var o = load(); return o[k] === undefined ? d : o[k]; }
  function set(k, v) { var o = load(); o[k] = v; save(o); }
  var demo = /[?&]demo=1/.test(location.search);

  function api(body) {
    if (demo) return Promise.resolve(fake(body));
    body.key = body.key || get('key', '');
    return fetch(FZ_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); });
  }

  // ── 시험 화면용 가짜 자료(?demo=1)
  function fake(b) {
    var now = Date.now();
    if (b.a === 'list') return { ok: true, now: now, devs: [
      { id: 'd1', name: '급속냉동고 1', v: -21.4, vt: now - 40000, raw: '-21.4', conf: 96, st: '정상', seen: now - 40000, limit: -18, minutes: 10, interval: 1, batt: 85, chg: true },
      { id: 'd2', name: '냉동 창고', v: -15.2, vt: now - 70000, raw: '-15.2', conf: 91, st: '높음', seen: now - 70000, limit: -18, minutes: 10, interval: 1, overMin: 14, alarm: true, batt: 62, chg: true },
      { id: 'd3', name: '쇼케이스 냉동', v: -19.0, vt: now - 25 * 60000, raw: '-19.0', conf: 88, st: '끊김', seen: now - 25 * 60000, limit: -18, minutes: 10, interval: 1, batt: 4, chg: false }] };
    if (b.a === 'series') {
      var pts = [], i, base = b.dev === 'd2' ? -19 : -21;
      for (i = 24 * 60; i >= 0; i -= 5) {
        var t = now - i * 60000, h = new Date(t).getHours(), v = base + Math.sin(i / 37) * 0.8 + (h === 3 ? 4 : 0);
        if (b.dev === 'd2' && i < 40) v = -19 + (40 - i) / 10;
        pts.push([t, i % 290 === 0 ? null : Math.round(v * 10) / 10, i % 290 === 0 ? '못읽음' : (v > -18 ? '높음' : '정상')]);
      }
      return { ok: true, pts: pts };
    }
    if (b.a === 'events') return { ok: true, evs: [
      { t: fmtT(now - 4 * 60000), name: '냉동 창고', kind: 'over', text: '🚨 냉동 창고 -15.2℃ / 기준 -18℃ 넘음 10분', tg: '보냄' },
      { t: fmtT(now - 10 * 60000), name: '쇼케이스 냉동', kind: 'lost', text: '📵 쇼케이스 냉동 / 공폰 신호 끊김 15분', tg: '보냄' },
      { t: fmtT(now - 20 * 3600000), name: '급속냉동고 1', kind: 'over_ok', text: '✅ 급속냉동고 1 -19.5℃ / 기준 아래로 회복', tg: '보냄' },
      { t: fmtT(now - 21 * 3600000), name: '급속냉동고 1', kind: 'over', text: '🚨 급속냉동고 1 -16.8℃ / 기준 -18℃ 넘음 10분 (제상 시간)', tg: '보냄' }] };
    if (b.a === 'thumb') return { ok: true, img: G.FZ_DEMO_IMG || '' };
    if (b.a === 'pull' || b.a === 'want') return { ok: true, now: now, want: 0, rroi: null }; /* v056 원격 칸 지정(시험 화면) */
    if (b.a === 'post') return { ok: true, st: (b.v !== null && b.v > -18) ? '높음' : '정상', cfg: { limit: -18, minutes: 10, interval: 1 }, cmd: '' };
    return { ok: true };
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtT(ms) { var d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function ago(ms) {
    if (!ms) return '기록 없음';
    var s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 90) return '방금';
    if (s < 3600) return Math.round(s / 60) + '분 전';
    if (s < 86400) return Math.floor(s / 3600) + '시간 ' + Math.round(s % 3600 / 60) + '분 전';
    return Math.floor(s / 86400) + '일 전';
  }
  function rid(n) { var a = new Uint8Array(n), s = '', c = 'abcdefghjkmnpqrstuvwxyz23456789'; crypto.getRandomValues(a); for (var i = 0; i < n; i++) s += c[a[i] % c.length]; return s; }

  // 상태별 색·말
  var ST = {
    '정상': { c: '#1a7f37', bg: '#e8f5ec', t: '정상' },
    '높음': { c: '#c62828', bg: '#fdecec', t: '기준 넘음' },
    '낮음': { c: '#c62828', bg: '#fdecec', t: '기준보다 낮음' }, /* v039 2026-12-15: 냉장고 0℃ 아래 */
    '못읽음': { c: '#b45309', bg: '#fff4e5', t: '숫자 못 읽음' },
    '제상': { c: '#1d4ed8', bg: '#e8f0fe', t: '제상 중' }, /* 2026-12-09 v006: 판넬 「dF」+제상 램프 = 성에 녹이는 중 (고장 아님) */
    '끊김': { c: '#4b5563', bg: '#eef0f3', t: '공폰 신호 끊김' },
    '': { c: '#4b5563', bg: '#eef0f3', t: '기다리는 중' }
  };

  function isDef(raw) { var p = String(raw || '').split('~'), t = p[0] || '', lp = p[1] || ''; return lp.charAt(1) === '1' && (/F/i.test(t) || t === ''); }
  G.Fz = { SLOT: SLOT, VER: FZ_VER, API: FZ_API, api: api, get: get, set: set, load: load, save: save, demo: demo, ago: ago, fmtT: fmtT, rid: rid, ST: ST, isDef: isDef };
})(window);
