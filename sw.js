// 오프라인 실행용 서비스 워커. 코드를 고쳐 올렸는데 폰에 바로 안 바뀌면 아래 CACHE 이름의 숫자를 올린다.
const CACHE = 'workoutlog-v4';
const FILES = ['./', './index.html', './style.css', './app.js', './timer.js', './manifest.json', './icons/icon-180.png', './icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('workoutlog-v') && k !== CACHE  /* 음악 캐시(workoutlog-music)는 남김 */).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 캐시에 있으면 캐시로 (헬스장 와이파이가 안 돼도 열림), 없으면 네트워크
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request))
  );
});
