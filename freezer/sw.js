/* 냉동고 지킴이 서비스워커 v001: 화면 파일만 저장(서버 기록은 항상 인터넷으로) */
var C = 'fz-v056';
var FILES = ['./', './index.html', './cam.html', './live.html', './roi.html', './app.html', './app.webmanifest', './app-192.png', './app-512.png', './fz_common.js', './fz_seg7.js', './fz_auto.js', './manifest.webmanifest', './cam.webmanifest', './fz_install.js', './icon-192.png', './icon-512.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(C).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf('fz-') === 0 && k !== C; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.indexOf('/drawbread/freezer/') !== 0) return;
  // 새 버전 먼저, 안 되면 저장본
  e.respondWith(fetch(e.request).then(function (r) { var cp = r.clone(); caches.open(C).then(function (c) { c.put(e.request, cp); }); return r; }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
});
