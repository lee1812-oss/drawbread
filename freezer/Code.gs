/**
 * 빵을그리다 냉동고 지킴이 서버 v001 (Apps Script, drawbread01 계정)
 * - 공폰이 1분마다 보낸 온도·작은 사진을 구글 시트(월별 탭)와 드라이브(날짜별 폴더)에 저장
 * - 기준 온도 넘음 / 숫자 못 읽음 / 공폰 신호 끊김 → 「조조 비서」 텔레그램 알림 + 회복 알림
 * - 비밀 값(회사 열쇠·관리 열쇠의 해시, 텔레그램 봇 열쇠, 받는 대화방 번호)은 스크립트 속성에만 둔다. 소스에 적지 않는다.
 * 처음 설치: 편집기에서 setup() 한 번 실행 → 웹 앱 배포(모든 사용자) → 화면에서 claim(첫 등록)으로 열쇠 지정
 */
var TZ = 'Asia/Seoul', VER = 'v009';
/** 2026-12-31 v008 조조: 숫자 칸 원격 지정(이혜영 상무님 「카메라는 전체를 찍고, PC나 휴대폰에서 숫자 영역을 지정」).
 *  공폰 ↔ 지정 화면(roi.html) 사이 연락은 스크립트 속성 RMT 한 곳(기기별 {name,seen,app,wait,want,rroi,rd,cur})에만 둔다. DEVS·기록 시트는 건드리지 않음(기존 기능 그대로).
 *  전체 사진은 캐시에만 30분(드라이브·시트에 저장하지 않음, 직원이 찍힐 수 있어서). 새 액션: pull(공폰), rlist·getfull·want·roiset(지정 화면). post 응답에 want·rroi를 더함(옛 공폰은 무시). */
/** 2026-12-15 v007 조조: 관리 화면(setdev)에서 정한 이름은 공폰이 보내는 옛 이름으로 덮어쓰지 않음(nameFixed). */
/** 2026-12-15 v006 조조: 냉장고(냉장 창고 1번, 정상 0~10℃)용 아래 기준 lo 추가. lo가 있으면 lo 미만도 「낮음」으로 기록하고 기준 넘음과 같은 방식(지속 시간 minutes)으로 알림. 냉동고는 lo 없음(그대로). */
/** 2026-12-09 v004 조조: 웹캠이 영하 표시(-)를 놓쳐 -18.1을 18.1로 읽는 일이 생김(11:30~). 냉동고(기준 -5℃ 이하)에서 영상 값이 오면,
 *  이미 「기준 넘음」 알림이 나간 상태가 아니면 믿지 않고 「못읽음」으로 기록한다(값을 바꿔 넣지 않음). 앞서 잘못 받아들인 영상 값 때문에 쌓인 「기준 넘음」 시간도 지운다. */
var NOREAD_MIN = 30, LOST_MIN = 15, DAY_MAX = 20, PHOTO_EVERY_MIN = 10, DEF_MAX_MIN = 60;
/** 2026-12-09 v003 조조: 제상(성에 녹이기) 중에는 판넬에 숫자 대신 「dF」가 뜬다 → 「못읽음」이 아니라 「제상」으로 기록하고 못 읽음 알림 시간에서 뺀다.
 *  판단: 램프 둘째 자리(제상)가 1이고, 읽은 글자에 F가 있거나 비어 있을 때만. 제상 표시가 60분 넘게 계속되면 확인 알림 */
function isDefrost_(raw) { var s = String(raw || ''), p = s.split('~'), t = p[0] || '', lp = p[1] || ''; return lp.charAt(1) === '1' && (/F/i.test(t) || t === ''); }
var COLS = ['시각', 'ms', '기기ID', '기기이름', '온도', '읽은글자', '믿음도', '상태', '기준', '배터리', '사진'];
var EV_COLS = ['시각', 'ms', '기기ID', '기기이름', '종류', '내용', '텔레그램'];

function P_() { return PropertiesService.getScriptProperties(); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fmt_(ms, f) { return Utilities.formatDate(new Date(ms), TZ, f || 'yyyy-MM-dd HH:mm:ss'); }
function J_(s, d) { try { return s ? JSON.parse(s) : d; } catch (x) { return d; } }
function tstr_(v) { return v instanceof Date ? fmt_(v.getTime()) : String(v); } // 시트가 시각 글자를 날짜로 바꾸는 경우 대비
function clip_(s, n) { return String(s == null ? '' : s).slice(0, n); }
function hash_(s) {
  var salt = P_().getProperty('SALT') || '';
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + String(s), Utilities.Charset.UTF_8));
}

/** 편집기에서 한 번 실행: 시트·사진 폴더·5분 점검 예약 만들기 */
function setup() {
  var P = P_();
  if (!P.getProperty('SALT')) P.setProperty('SALT', Utilities.getUuid());
  var ss;
  if (P.getProperty('SHEET_ID')) ss = SpreadsheetApp.openById(P.getProperty('SHEET_ID'));
  else { ss = SpreadsheetApp.create('빵을그리다 냉동고 지킴이 기록 (자동)'); P.setProperty('SHEET_ID', ss.getId()); }
  var ev = ss.getSheetByName('이상기록') || ss.insertSheet('이상기록');
  ev.getRange(1, 1, 1, EV_COLS.length).setValues([EV_COLS]).setFontWeight('bold').setBackground('#f3ead9'); ev.setFrozenRows(1);
  var s1 = ss.getSheetByName('Sheet1') || ss.getSheetByName('시트1');
  if (s1 && ss.getSheets().length > 1) ss.deleteSheet(s1);
  if (!P.getProperty('DIR_ID')) P.setProperty('DIR_ID', DriveApp.createFolder('냉동고 지킴이 사진 (자동)').getId());
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'watch') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('watch').timeBased().everyMinutes(5).create();
  Logger.log('OK ' + ss.getUrl());
}

function doGet(e) { return handle_(e && e.parameter ? e.parameter : {}); }
function doPost(e) { var b = J_(e && e.postData ? e.postData.contents : '', null); return handle_(b || {}); }

function handle_(b) {
  var a = String(b.a || 'ping');
  try {
    if (a === 'ping') return out_({ ok: true, ver: VER, ready: !!P_().getProperty('KEY_H'), now: Date.now() });
    if (a === 'claim') return out_(claim_(b));
    if (a === 'admin') return out_(admin_(b));
    if (!keyOk_(b.key)) return out_({ ok: false, err: 'key' });
    if (a === 'post') return out_(post_(b));
    if (a === 'list') return out_({ ok: true, ver: VER, now: Date.now(), devs: list_() });
    if (a === 'series') return out_({ ok: true, pts: series_(clip_(b.dev, 40), Math.min(168, Number(b.hours) || 24)) });
    if (a === 'events') return out_({ ok: true, evs: events_(Math.min(60, Number(b.days) || 7)) });
    if (a === 'thumb') { var tid = clip_(b.dev, 40), tm = thumbMeta_(tid); return out_({ ok: true, img: thumb_(tid), t: tm.t, v: tm.v, pv: tm.pv }); }
    if (a === 'setdev') return out_(setdev_(b));
    if (a === 'cmd') return out_(cmd_(b));
    if (a === 'day') return out_({ ok: true, day: daySummary_(clip_(b.date, 10) || fmt_(Date.now(), 'yyyy-MM-dd')) });
    if (a === 'pull') return out_(pull_(b));
    if (a === 'rlist') return out_({ ok: true, ver: VER, now: Date.now(), devs: list_(), rmt: rlist_() });
    if (a === 'getfull') return out_(getfull_(b));
    if (a === 'want') return out_(want_(b));
    if (a === 'roiset') return out_(roiset_(b));
    return out_({ ok: false, err: 'unknown' });
  } catch (x) { return out_({ ok: false, err: String(x && x.message || x).slice(0, 200) }); }
}

// ── 열쇠
function keyOk_(k) {
  if (!k) return false;
  var C = CacheService.getScriptCache(), bad = Number(C.get('BAD') || 0);
  if (bad >= 30) return false; // 1시간에 30번 넘게 틀리면 잠시 잠금
  var ok = hash_(k) === P_().getProperty('KEY_H');
  if (!ok) C.put('BAD', String(bad + 1), 3600);
  return ok;
}
function adminOk_(k) { return !!k && hash_(k) === P_().getProperty('ADMIN_H'); }
/** 첫 등록: 아직 열쇠가 없을 때만 회사 열쇠·관리 열쇠를 정한다 */
function claim_(b) {
  var P = P_(), L = LockService.getScriptLock(); L.waitLock(10000);
  try {
    if (P.getProperty('KEY_H')) return { ok: false, err: 'already' };
    if (String(b.key || '').length < 8 || String(b.admin || '').length < 12) return { ok: false, err: 'short' };
    if (!P.getProperty('SALT')) P.setProperty('SALT', Utilities.getUuid());
    P.setProperty('KEY_H', hash_(b.key)); P.setProperty('ADMIN_H', hash_(b.admin));
    return { ok: true };
  } finally { L.releaseLock(); }
}
/** 관리: 텔레그램 봇 열쇠·대화방 지정, 시험 알림, 기기 지우기, 회사 열쇠 바꾸기 */
function admin_(b) {
  if (!adminOk_(b.admin)) return { ok: false, err: 'admin' };
  var P = P_();
  if (b.op === 'tg') { if (b.token) P.setProperty('TG_TOKEN', String(b.token)); if (b.chat) P.setProperty('TG_CHAT', String(b.chat)); return { ok: true, set: !!P.getProperty('TG_TOKEN') && !!P.getProperty('TG_CHAT') }; }
  if (b.op === 'testtg') return { ok: true, tg: tg_('🧪 냉동고 지킴이 시험\n알림이 잘 옵니다', null) };
  if (b.op === 'deldev') { var D = devs_(); delete D[String(b.dev)]; saveDevs_(D); return { ok: true }; }
  if (b.op === 'rekey') { if (String(b.key || '').length < 8) return { ok: false, err: 'short' }; P.setProperty('KEY_H', hash_(b.key)); return { ok: true }; }
  if (b.op === 'rmtdel') { var L3 = LockService.getScriptLock(); L3.waitLock(10000); try { var R3 = rmt_(); delete R3[String(b.dev)]; saveRmt_(R3); } finally { L3.releaseLock(); } return { ok: true }; }
  if (b.op === 'reset_alerts') { var D2 = devs_(); Object.keys(D2).forEach(function (k) { D2[k].al = {}; D2[k].day = {}; }); saveDevs_(D2); return { ok: true }; }
  return { ok: false, err: 'op' };
}

// ── 기기 상태(스크립트 속성 DEVS 한 곳에 JSON)
function devs_() { return J_(P_().getProperty('DEVS'), {}); }
function saveDevs_(D) { P_().setProperty('DEVS', JSON.stringify(D)); }
function newDev_(id, name) {
  return { id: id, name: name || '냉동고', limit: -18, minutes: 10, interval: 1, created: Date.now(), seen: 0, lastOk: 0, v: null, vt: 0, raw: '', conf: 0,
    lo: null, overSince: 0, st: '', al: {}, day: {}, photo: '', photoAt: 0, cmd: '', batt: null, chg: null };
}

function post_(b) {
  var L = LockService.getScriptLock(); L.waitLock(15000);
  var res;
  try {
    var now = Date.now(), id = clip_(b.dev, 40);
    if (!id) return { ok: false, err: 'dev' };
    var D = devs_(), d = D[id] || newDev_(id, clip_(b.name, 30));
    if (b.name && !d.nameFixed) d.name = clip_(b.name, 30);
    var wasLost = d.al.lost;
    d.seen = now; d.batt = (b.batt == null ? null : Number(b.batt)); d.chg = (b.chg == null ? null : !!b.chg); d.app = clip_(b.ver, 12);
    var v = (typeof b.v === 'number' && isFinite(b.v) && b.v > -60 && b.v < 80) ? Math.round(b.v * 10) / 10 : null;
    var prevSt = d.st, st;
    var minusMiss = (v !== null && v > 0 && d.limit <= -5 && !d.al.over);
    if (minusMiss) v = null;
    if (v !== null) {
      d.v = v; d.vt = now; d.raw = clip_(b.raw, 12); d.conf = Number(b.conf) || 0; d.lastOk = now; d.defSince = 0; if (d.al.deflong) d.al.deflong = false;
      if (d.al.noread) { d.al.noread = false; alert_(d, 'noread_ok', '✅ ' + d.name + '\n숫자 다시 읽힘 ' + v + '℃'); }
      if (v > d.limit) { if (!d.overSince) d.overSince = now; st = '높음'; }
      else if (typeof d.lo === 'number' && v < d.lo) { if (!d.overSince) d.overSince = now; st = '낮음'; }
      else { st = '정상'; if (d.al.over) { d.al.over = false; alert_(d, 'over_ok', '✅ ' + d.name + ' ' + v + '℃\n' + (typeof d.lo === 'number' ? '정상 범위로 회복' : '기준 아래로 회복')); } d.overSince = 0; }
    } else {
      d.raw = clip_(b.raw, 12); d.conf = Number(b.conf) || 0;
      if (isDefrost_(b.raw)) { st = '제상'; if (!d.defSince) d.defSince = now; d.defAt = now; }
      else { st = '못읽음'; d.defSince = 0; if (d.al.deflong) d.al.deflong = false; if (minusMiss && !d.al.over && d.v > 0) { d.overSince = 0; d.v = null; } }
    }
    if (wasLost) { d.al.lost = false; alert_(d, 'lost_ok', '✅ ' + d.name + '\n공폰 다시 연결됨'); }
    evaluate_(d, now);
    // 사진: 최근 것은 캐시(빠른 보기), 10분마다·상태 바뀔 때 드라이브에 보관
    var link = '';
    if (b.thumb && String(b.thumb).length < 90000) {
      CacheService.getScriptCache().put('TH_' + id, String(b.thumb), 21600);
      try { CacheService.getScriptCache().put('THM_' + id, JSON.stringify({ t: Number(b.pt) || now, v: v, pv: (typeof b.pv === 'number' ? b.pv : null) }), 21600); } catch (x) { }
      if (now - (d.photoAt || 0) >= PHOTO_EVERY_MIN * 60000 || st !== prevSt) {
        try { link = savePhoto_(id, d.name, b.thumb, now, st); d.photo = link; d.photoAt = now; } catch (x) { }
      }
    }
    d.st = st;
    var cmd = d.cmd || ''; d.cmd = '';
    D[id] = d; saveDevs_(D);
    res = { ok: true, st: st, cfg: { name: d.name, limit: d.limit, lo: (typeof d.lo === 'number' ? d.lo : null), minutes: d.minutes, interval: d.interval }, cmd: cmd, alarm: !!d.al.over, overMin: d.overSince ? Math.floor((now - d.overSince) / 60000) : 0 };
    try { var RR = rmt_()[id]; if (RR) { res.want = (RR.want || 0) > now ? RR.want : 0; res.rroi = (RR.rroi && !RR.rroi.ack) ? RR.rroi : null; } } catch (x) { } /* v008 원격 칸 지정 */
    // 기록 줄(락 밖에서 써도 되지만 순서 보장 위해 안에서)
    sheetFor_(now).appendRow([fmt_(now), now, id, d.name, v === null ? '' : v, d.raw, d.conf, st, d.limit, d.batt == null ? '' : d.batt, link]);
  } finally { L.releaseLock(); }
  return res;
}

function evaluate_(d, now) {
  if (d.overSince && !d.al.over && now - d.overSince >= d.minutes * 60000) {
    d.al.over = true;
    alert_(d, 'over', '🚨 ' + d.name + ' ' + d.v + '℃\n' + ((typeof d.lo === 'number' && d.v < d.lo) ? '기준 ' + d.lo + '℃ 아래 ' : '기준 ' + d.limit + '℃ 넘음 ') + Math.floor((now - d.overSince) / 60000) + '분', true);
  }
  if (d.defSince && !d.al.deflong && now - d.defSince >= DEF_MAX_MIN * 60000) {
    d.al.deflong = true;
    alert_(d, 'deflong', '⚠ ' + d.name + '\n제상 표시가 ' + Math.floor((now - d.defSince) / 60000) + '분째 계속됨\n냉동고 판넬 확인', true);
  }
  if (d.defSince) return; // 제상 중에는 못 읽음 시간을 세지 않음
  var base = Math.max(d.lastOk || d.created, d.defAt || 0);
  if (!d.al.noread && d.seen && now - d.seen < LOST_MIN * 60000 && now - base >= NOREAD_MIN * 60000) {
    d.al.noread = true;
    alert_(d, 'noread', '⚠ ' + d.name + '\n숫자 못 읽음 ' + Math.floor((now - base) / 60000) + '분\n카메라 위치 확인', true);
  }
}

/** 5분마다 자동 실행: 공폰 신호 끊김 확인 */
function watch() {
  var L = LockService.getScriptLock(); if (!L.tryLock(20000)) return;
  try {
    var D = devs_(), now = Date.now(), ch = false;
    Object.keys(D).forEach(function (k) {
      var d = D[k]; d.al = d.al || {};
      if (d.seen && !d.al.lost && now - d.seen >= LOST_MIN * 60000) {
        d.al.lost = true; ch = true;
        alert_(d, 'lost', '📵 ' + d.name + '\n공폰 신호 끊김 ' + Math.floor((now - d.seen) / 60000) + '분\n배터리·와이파이 확인' + (d.batt != null ? '\n마지막 배터리 ' + d.batt + '%' : ''));
      }
    });
    if (ch) saveDevs_(D);
  } finally { L.releaseLock(); }
}

/** 알림 보내기 + 이상기록. 기기마다 하루 DAY_MAX번까지 */
function alert_(d, kind, text, withPhoto) {
  var now = Date.now(), today = fmt_(now, 'yyyy-MM-dd');
  if (!d.day || d.day.date !== today) d.day = { date: today, n: 0 };
  var sent = '';
  if (d.day.n < DAY_MAX) {
    d.day.n++;
    var t = text + (d.day.n === DAY_MAX ? '\n(오늘 알림이 많아 여기까지 보냅니다)' : '');
    sent = tg_(t, withPhoto ? CacheService.getScriptCache().get('TH_' + d.id) : null);
  } else sent = '한도';
  try { evSheet_().appendRow([fmt_(now), now, d.id, d.name, kind, text.replace(/\n/g, ' / '), sent]); } catch (x) { }
}

function tg_(text, thumbB64) {
  var P = P_(), tok = P.getProperty('TG_TOKEN'), chat = P.getProperty('TG_CHAT');
  if (!tok || !chat) return '설정 안 됨';
  try {
    var r;
    if (thumbB64) {
      var blob = Utilities.newBlob(Utilities.base64Decode(String(thumbB64).replace(/^data:image\/\w+;base64,/, '')), 'image/jpeg', 'fz.jpg');
      r = UrlFetchApp.fetch('https://api.telegram.org/bot' + tok + '/sendPhoto', { method: 'post', payload: { chat_id: chat, caption: text, photo: blob }, muteHttpExceptions: true });
    } else {
      r = UrlFetchApp.fetch('https://api.telegram.org/bot' + tok + '/sendMessage', { method: 'post', contentType: 'application/json', payload: JSON.stringify({ chat_id: chat, text: text }), muteHttpExceptions: true });
    }
    return r.getResponseCode() === 200 ? '보냄' : '실패 ' + r.getResponseCode();
  } catch (x) { return '실패'; }
}

// ── 시트·사진
function ss_() { return SpreadsheetApp.openById(P_().getProperty('SHEET_ID')); }
function sheetFor_(ms) {
  var name = '기록_' + fmt_(ms, 'yyyy-MM'), ss = ss_(), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name, 0); sh.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold').setBackground('#f3ead9'); sh.setFrozenRows(1); }
  return sh;
}
function evSheet_() { return ss_().getSheetByName('이상기록'); }
function savePhoto_(id, name, b64, ms, st) {
  var root = DriveApp.getFolderById(P_().getProperty('DIR_ID')), day = fmt_(ms, 'yyyy-MM-dd');
  var it = root.getFoldersByName(day), f = it.hasNext() ? it.next() : root.createFolder(day);
  var blob = Utilities.newBlob(Utilities.base64Decode(String(b64).replace(/^data:image\/\w+;base64,/, '')), 'image/jpeg', fmt_(ms, 'HHmmss') + '_' + name + '_' + st + '.jpg');
  return f.createFile(blob).getId();
}
/** 2026-12-10 조조: 사진을 찍은 시각(t, ms)과 그 장면의 판독값(v)을 사진과 함께 돌려준다. 캐시가 없고 드라이브 사진을 쓰면 t=사진 저장 시각, v=null. */
function thumbMeta_(id) {
  try { var m = CacheService.getScriptCache().get('THM_' + id); if (m) return JSON.parse(m); } catch (x) { }
  var d = devs_()[id]; return { t: d && d.photoAt ? d.photoAt : null, v: null, pv: null };
}
function thumb_(id) {
  var c = CacheService.getScriptCache().get('TH_' + id);
  if (c) return c;
  var d = devs_()[id];
  if (d && d.photo) { try { return 'data:image/jpeg;base64,' + Utilities.base64Encode(DriveApp.getFileById(d.photo).getBlob().getBytes()); } catch (x) { } }
  return '';
}

// ── 보는 화면용
function list_() {
  var D = devs_(), now = Date.now();
  return Object.keys(D).map(function (k) {
    var d = D[k], st = d.st || '';
    if (d.seen && now - d.seen >= LOST_MIN * 60000) st = '끊김';
    return { id: d.id, name: d.name, v: d.v, vt: d.vt, raw: d.raw, conf: d.conf, st: st, seen: d.seen, limit: d.limit, lo: (typeof d.lo === 'number' ? d.lo : null), minutes: d.minutes, interval: d.interval,
      overMin: d.overSince ? Math.floor((now - d.overSince) / 60000) : 0, alarm: !!(d.al && d.al.over), noread: !!(d.al && d.al.noread), batt: d.batt, chg: d.chg, app: d.app || '',
      defMin: (st === '제상' && d.defSince) ? Math.floor((now - d.defSince) / 60000) : 0 };
  });
}
function series_(id, hours) {
  var now = Date.now(), from = now - hours * 3600000, pts = [];
  var n = Object.keys(devs_()).length || 1, need = Math.ceil(hours * 60 * n * 1.3) + 50;
  [fmt_(from, 'yyyy-MM'), fmt_(now, 'yyyy-MM')].filter(function (x, i, a) { return a.indexOf(x) === i; }).forEach(function (m) {
    var sh = ss_().getSheetByName('기록_' + m); if (!sh) return;
    var last = sh.getLastRow(); if (last < 2) return;
    var start = Math.max(2, last - need + 1), vals = sh.getRange(start, 2, last - start + 1, 7).getValues();
    vals.forEach(function (r) { if (String(r[1]) === id && Number(r[0]) >= from) pts.push([Number(r[0]), r[3] === '' ? null : Number(r[3]), String(r[6]), String(r[4])]); /* 2026-12-08: 4번째 = raw(끝 ~1010 = 램프 콤프·제상·에바팬·이상) */ });
  });
  pts.sort(function (a, b) { return a[0] - b[0]; });
  if (pts.length > 720) { var step = Math.ceil(pts.length / 720); pts = pts.filter(function (p, i, a) { return i % step === 0 || p[2] !== '정상' || (i > 0 && String(p[3]).split('~')[1] !== String(a[i - 1][3]).split('~')[1]); }); /* 램프가 바뀐 기록은 줄이지 않음 */ }
  return pts;
}
function events_(days) {
  var sh = evSheet_(), last = sh.getLastRow(); if (last < 2) return [];
  var from = Date.now() - days * 86400000, start = Math.max(2, last - 299);
  return sh.getRange(start, 1, last - start + 1, 7).getValues().filter(function (r) { return Number(r[1]) >= from; })
    .map(function (r) { return { t: tstr_(r[0]), ms: Number(r[1]), dev: String(r[2]), name: String(r[3]), kind: String(r[4]), text: String(r[5]), tg: String(r[6]) }; }).reverse();
}
function setdev_(b) {
  var L = LockService.getScriptLock(); L.waitLock(10000);
  try {
    var D = devs_(), d = D[String(b.dev)]; if (!d) return { ok: false, err: 'nodev' };
    if (b.name) { d.name = clip_(b.name, 30); d.nameFixed = true; }
    if (b.limit !== undefined && isFinite(Number(b.limit))) d.limit = Math.max(-40, Math.min(15, Number(b.limit)));
    if (b.lo !== undefined) d.lo = (b.lo === null || b.lo === '' || !isFinite(Number(b.lo))) ? null : Math.max(-40, Math.min(15, Number(b.lo)));
    if (b.minutes !== undefined && isFinite(Number(b.minutes))) d.minutes = Math.max(1, Math.min(240, Math.round(Number(b.minutes))));
    if (b.interval !== undefined && isFinite(Number(b.interval))) d.interval = Math.max(1, Math.min(30, Math.round(Number(b.interval))));
    d.cmd = 'cfg'; D[d.id] = d; saveDevs_(D);
    return { ok: true };
  } finally { L.releaseLock(); }
}
function cmd_(b) {
  var L = LockService.getScriptLock(); L.waitLock(10000);
  try { var D = devs_(), d = D[String(b.dev)]; if (!d) return { ok: false }; d.cmd = clip_(b.cmd, 10); saveDevs_(D); return { ok: true }; }
  finally { L.releaseLock(); }
}
// ── v008 숫자 칸 원격 지정 (공폰 = pull, 지정 화면 = rlist·getfull·want·roiset)
function rmt_() { return J_(P_().getProperty('RMT'), {}); }
function saveRmt_(R) { P_().setProperty('RMT', JSON.stringify(R)); }
function n01_(x) { x = Number(x); return isFinite(x) ? Math.max(0, Math.min(1, Math.round(x * 10000) / 10000)) : null; }
function pull_(b) {
  var id = clip_(b.dev, 40); if (!id) return { ok: false, err: 'dev' };
  var now = Date.now(), C = CacheService.getScriptCache();
  if (b.img && String(b.img).length < 99000) { try { C.put('FULL_' + id, String(b.img), 1800); C.put('FULLM_' + id, JSON.stringify({ t: now, w: Number(b.w) || 0, h: Number(b.h) || 0 }), 1800); } catch (x) { } }
  var L = LockService.getScriptLock(); L.waitLock(15000);
  try {
    var R = rmt_(), r = R[id] || { at: now };
    r.name = clip_(b.name, 30) || r.name || ''; r.seen = now; r.app = clip_(b.ver, 12); r.wait = !!b.wait; r.run = !!b.run;
    if (b.img) r.imgAt = now;
    if (b.cur && typeof b.cur === 'object' && n01_(b.cur.nw)) r.cur = { nx: n01_(b.cur.nx), ny: n01_(b.cur.ny), nw: n01_(b.cur.nw), nh: n01_(b.cur.nh), n: Number(b.cur.n) || 4, dp: Number(b.cur.dp) ? 1 : 0 };
    else if (b.cur === null) r.cur = null;
    if (b.rack && r.rroi && r.rroi.id === String(b.rack) && !r.rroi.ack) { r.rroi.ack = now; r.want = 0; }
    if (b.rd && typeof b.rd === 'object' && r.rroi && r.rroi.id === String(b.rid)) { var v = Number(b.rd.v); r.rd = { v: (b.rd.v === null || !isFinite(v)) ? null : Math.round(v * 10) / 10, text: clip_(b.rd.text, 12), conf: Number(b.rd.conf) || 0, by: clip_(b.rd.by, 30), t: now, k: ((r.rd && r.rd.k) || 0) + 1 }; }
    Object.keys(R).forEach(function (k) { if (k !== id && now - (R[k].seen || R[k].at || 0) > 7 * 86400000) delete R[k]; });
    R[id] = r; saveRmt_(R);
    return { ok: true, now: now, want: (r.want || 0) > now ? r.want : 0, rroi: (r.rroi && !r.rroi.ack) ? r.rroi : null };
  } finally { L.releaseLock(); }
}
function rlist_() {
  var R = rmt_(), o = {};
  Object.keys(R).forEach(function (k) { var r = R[k]; o[k] = { name: r.name || '', seen: r.seen || 0, app: r.app || '', wait: !!r.wait, run: !!r.run, imgAt: r.imgAt || 0, want: r.want || 0 }; });
  return o;
}
function getfull_(b) {
  var id = clip_(b.dev, 40), C = CacheService.getScriptCache(), m = J_(C.get('FULLM_' + id), null);
  var r = rmt_()[id] || null, d = devs_()[id] || null, now = Date.now();
  var noImg = Number(b.since) && m && m.t <= Number(b.since);
  return { ok: true, now: now, img: noImg ? '' : (C.get('FULL_' + id) || ''), meta: m, same: !!noImg,
    rmt: r ? { name: r.name || '', seen: r.seen || 0, app: r.app || '', wait: !!r.wait, run: !!r.run, want: r.want || 0, rroi: r.rroi || null, rd: r.rd || null, cur: r.cur || null, imgAt: r.imgAt || 0 } : null,
    dev: d ? { name: d.name, v: d.v, vt: d.vt, raw: d.raw, conf: d.conf, st: d.st, app: d.app || '', seen: d.seen, limit: d.limit, lo: (typeof d.lo === 'number' ? d.lo : null) } : null };
}
function want_(b) {
  var id = clip_(b.dev, 40); if (!id) return { ok: false, err: 'dev' };
  var L = LockService.getScriptLock(); L.waitLock(10000);
  try {
    var R = rmt_(), r = R[id] || { at: Date.now(), name: (devs_()[id] || {}).name || '' }, now = Date.now();
    r.want = b.on ? now + Math.max(1, Math.min(15, Number(b.min) || 10)) * 60000 : 0; r.wantBy = clip_(b.by, 30);
    R[id] = r; saveRmt_(R); return { ok: true, want: r.want };
  } finally { L.releaseLock(); }
}
function roiset_(b) {
  var id = clip_(b.dev, 40); if (!id) return { ok: false, err: 'dev' };
  var nx = n01_(b.nx), ny = n01_(b.ny), nw = n01_(b.nw), nh = n01_(b.nh), n = Math.round(Number(b.n)), dp = Number(b.dp) ? 1 : 0;
  if (nx === null || ny === null || !(nw >= 0.01) || !(nh >= 0.01) || nx + nw > 1.001 || ny + nh > 1.001) return { ok: false, err: 'roi' };
  if (!(n >= 2 && n <= 5)) return { ok: false, err: 'n' };
  var L = LockService.getScriptLock(); L.waitLock(10000);
  try {
    var R = rmt_(), now = Date.now(), r = R[id] || { at: now, name: (devs_()[id] || {}).name || '' };
    var tr = String(b.truth || '').trim(); if (!/^-?\d{1,2}(\.\d)?$/.test(tr)) tr = ''; var ex = String(b.expo === undefined || b.expo === null ? '' : b.expo); if (ex !== 'auto') ex = /^\d{1,2}$/.test(ex) ? String(Math.min(10, Number(ex))) : ''; /* v009 2026-12-31 조조: 맞추기 숫자·카메라 밝기도 같이 넘김 */
    r.rroi = { id: 'r' + now.toString(36), nx: nx, ny: ny, nw: nw, nh: nh, n: n, dp: dp, by: clip_(b.by, 30), at: now, ack: 0, truth: tr, expo: ex }; r.rd = null;
    if ((r.want || 0) < now + 5 * 60000) r.want = now + 5 * 60000; /* 공폰이 자주 묻게 해서 빨리 받게 함(받으면 바로 꺼짐) */
    R[id] = r; saveRmt_(R); return { ok: true, id: r.rroi.id };
  } finally { L.releaseLock(); }
}
/** K-HACCP 「냉동 보관 온도」 일지용 하루 요약(나중에 일지 자동 작성에 사용) */
function daySummary_(date) {
  var sh = ss_().getSheetByName('기록_' + date.slice(0, 7)); if (!sh || sh.getLastRow() < 2) return [];
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 9).getValues(), by = {};
  vals.forEach(function (r) {
    var ts = tstr_(r[0]);
    if (ts.slice(0, 10) !== date) return;
    var id = String(r[2]), o = by[id] || (by[id] = { dev: id, name: String(r[3]), n: 0, ok: 0, min: null, max: null, sum: 0, over: 0, am: null, pm: null, limit: r[8] });
    o.n++; if (r[4] === '') return;
    var v = Number(r[4]), hm = ts.slice(11, 16); o.ok++; o.sum += v;
    o.min = o.min === null ? v : Math.min(o.min, v); o.max = o.max === null ? v : Math.max(o.max, v);
    if (String(r[7]) === '높음' || String(r[7]) === '낮음') o.over++;
    if (hm >= '09:00' && !o.am) o.am = { t: hm, v: v };
    if (hm >= '15:00' && !o.pm) o.pm = { t: hm, v: v };
  });
  return Object.keys(by).map(function (k) { var o = by[k]; o.avg = o.ok ? Math.round(o.sum / o.ok * 10) / 10 : null; delete o.sum; return o; });
}
