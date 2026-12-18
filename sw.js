// 오프라인 실행용 서비스 워커. 코드를 고쳐 올릴 때는 아래 CACHE 이름의 숫자를 올린다.
// 숫자가 바뀌면 앱을 열 때 새 버전을 받아 두고, 다 받으면 앱이 저절로 새로고침된다 (app.js 맨 아래).
const CACHE = 'workoutlog-v7';
const FILES = ['./', './index.html', './style.css', './app.js', './timer.js', './manifest.json', './icons/icon-180.png', './icons/icon-512.png'];
const OLD_MUSIC = ['workoutlog-music', 'workoutlog-music2'];  // 예전 음악 캐시 (v7에서 음악을 뺐으므로 폰 저장 공간에서 지움)

self.addEventListener('install', e => {
  // cache: 'reload' = 폰에 남은 옛 파일 말고 서버에서 새로 받는다
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(k => (k.startsWith('workoutlog-v') && k !== CACHE) || OLD_MUSIC.includes(k))
        .map(k => caches.delete(k))))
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
