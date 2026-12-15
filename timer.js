'use strict';
// 휴식 타이머: 무선 이어폰 버튼(재생/일시정지) 한 번 → 휴식 시작. 끝나면 저절로 처음으로.
//  기본 타이머: 1분, 1분 30초, 2분에 한 번씩 알림 (2분에 끝)
//  시간을 고르면: 딱 그 시간에만 알림 (그 시간에 끝)
//  음악(선택): 휴식 중에만 저작권 없는 곡이 무작위로 흐르고, 끝나면 멈춘다. ♪에서 체크한 장르만 나온다.
//              음악이 안 들리면 = 타이머를 안 눌렀다는 뜻. 다시 누르면 처음부터 + 다른 곡.
//
// 아이폰 웹앱은 소리를 "재생 중"일 때만 이어폰 버튼을 받을 수 있다. 그래서 켜 두는 동안 거의 무음인 트랙을 틀어 둔다.
// 알림음은 그 트랙 안에 미리 넣어 둔다. 화면이 꺼져 스크립트가 느려져도 소리는 트랙과 함께 제때 난다.
//
// 트랙 구성 (T = 휴식 길이):
//   0 ~ T        휴식 구간: 0초 짧은 확인음, 알림음들, T초에 끝 알림
//   T+1 ~ 끝     대기 구간(무음): 이 구간을 되감아 반복하며 다음 버튼을 기다린다
(() => {
  const KEY_TIMER = 'workoutlog.v1.timer';
  const BASIC = 'basic';
  const BASIC_LEN = 120;
  const SR = 11025;      // 표본 주파수 (알림음 몇 개라 이 정도면 충분)
  const IDLE = 60;       // 대기 구간 길이(초)
  const CHOICES = [BASIC];
  for (let s = 30; s <= 300; s += 15) CHOICES.push(s);

  // 음악: music/<id>.m4a, 모두 앞 2분. 출처와 이용 조건은 music/CREDITS.md
  //  클래식: Musopen 퍼블릭 도메인 녹음 / 나머지 장르: Kevin MacLeod (incompetech.com), CC BY 4.0
  const KM = 'Kevin MacLeod';
  const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const km = (...titles) => titles.map(x => ['km-' + slug(x), KM, x]);
  const GENRES = [
    { id: 'classical', label: '클래식', songs: [
      ['grieg-morning', '그리그', "페르 귄트 '아침'"], ['grieg-mountain-king', '그리그', '산왕의 궁전에서'], ['grieg-anitra', '그리그', '아니트라의 춤'],
      ['mozart-sym40-1', '모차르트', '교향곡 40번 1악장'], ['mozart-magic-flute', '모차르트', '마술피리 서곡'], ['mozart-figaro', '모차르트', '피가로의 결혼 서곡'],
      ['beethoven-egmont', '베토벤', '에그몬트 서곡'], ['beethoven-eroica-1', '베토벤', "교향곡 3번 '영웅' 1악장"],
      ['brahms-sym3-3', '브람스', '교향곡 3번 3악장'], ['mendelssohn-italian-1', '멘델스존', "교향곡 4번 '이탈리아' 1악장"],
      ['mendelssohn-hebrides', '멘델스존', '핑갈의 동굴 서곡'], ['smetana-vltava', '스메타나', '몰다우'],
      ['dvorak-american-1', '드보르자크', "현악 4중주 '아메리카' 1악장"], ['borodin-nocturne', '보로딘', "현악 4중주 2번 '녹턴'"],
      ['bach-goldberg-aria', '바흐', "골드베르크 변주곡 '아리아'"], ['chopin-fantaisie-impromptu', '쇼팽', '즉흥 환상곡'],
      ['chopin-grande-valse', '쇼팽', '화려한 대왈츠'], ['chopin-nocturne-9-2', '쇼팽', '녹턴 Op.9 No.2'],
      ['chopin-heroic', '쇼팽', '영웅 폴로네즈'], ['chopin-waltz-64-2', '쇼팽', '왈츠 Op.64 No.2'],
    ] },
    { id: 'rock', label: '록', songs: km(
      "Metalmania", "Ready Aim Fire", "Summon the Rawk", "Exhilarate", "Motivator", "Breakdown", "Big Rock",
      "Cool Rock", "Hotrock", "Neolith", "Eighties Action", "El Magicia", "Welcome to the Show", "Rock Hybrid",
      "Bet You Can ver 2", "Highlight Reel", "Surf Shimmy", "Feelin Good", "Cool Hard Facts", "Delay Rock") },
    { id: 'electronic', label: '일렉트로닉', songs: km(
      "Cipher", "Ouroboros", "Club Diver", "Digital Lemonade", "Itty Bitty 8 Bit", "Rhinoceros", "Cut and Run",
      "Exit the Premises", "Raving Energy", "Voxel Revolution", "Blippy Trance", "Mega Hyper Ultrastorm", "Rocket",
      "Electrodoodle", "Shiny Tech", "Dance Monster", "Getting it Done", "Show Your Moves", "Laserpack", "Pamgaea") },
    { id: 'hiphop', label: '힙합 비트', songs: km(
      "Galactic Rap", "Basic Implosion", "Pyro Flow", "MTA", "Griphop", "Vicious", "Chillin Hard",
      "Lewis and Dekalb", "Slow Jam", "Crunk Knight", "Got Funk", "Dream Catcher", "Ice Flow", "Funkorama",
      "Loopster", "Funky Chunk", "Just Nasty", "Robobozo", "Canon In D Interstellar Mix", "Werq") },
    { id: 'epic', label: '에픽', songs: km(
      "Five Armies", "Volatile Reaction", "Killers", "Rynos Theme", "Undaunted", "Curse of the Scarab", "Clash Defiant",
      "Black Vortex", "The Descent", "Movement Proposition", "Hitman", "Firebrand", "Call to Adventure", "Unity",
      "Big Mojo", "Death and Axes", "Aggressor", "Heroic Age", "Prelude and Action", "Mountain Emperor") },
    { id: 'jazz', label: '재즈', songs: km(
      "Local Forecast - Elevator", "Bossa Antigua", "Hard Boiled", "Spy Glass", "Lobby Time", "Fuzzball Parade",
      "Deuces", "Apero Hour", "Backbay Lounge", "Smooth Lovin", "Kool Kats", "Airport Lounge", "George Street Shuffle",
      "Mining by Moonlight", "Faster Does It", "Hep Cats", "Zazie", "Off to Osaka", "Sidewalk Shade", "Rollin at 5") },
    { id: 'latin', label: '라틴', songs: km(
      "Del Rio Bravo", "Verano Sensual", "Arroz Con Pollo", "Wepa", "BossaBossa", "Casa Bossa Nova", "Cuban Sandwich",
      "Carnivale Intrigue", "Beachfront Celebration", "No Frills Cumbia", "Hackbeat", "Chee Zee Beach", "Tango de Manzana",
      "No Frills Comparsa", "Lagoa v2", "Laid Back Guitars", "Modern Jazz Samba", "No Frills Salsa", "Notanico Merengue",
      "Peppy Pepe") },
    // 팝·레게·디스코·블루스는 쓸 수 있는 곡이 20곡이 안 된다 (장르를 먼저 고르므로 장르끼리 나오는 비율은 같다)
    { id: 'pop', label: '팝', songs: km(
      "Aerosol of my Love", "Glitter Blast", "Android Sock Hop", "Bummin on Tremelo", "Life of Riley", "Guts and Bourbon",
      "Blown Away", "Sunshine", "Clear Air", "Somewhere Sunny (ver 2)", "Happy Alley", "Newer Wave") },
    { id: 'reggae', label: '레게', songs: km(
      "Sunday Dub", "Thief in the Night", "Blue Ska", "Upbeat Forever", "Maccary Bay", "Gonna Start v2", "Dub Feral",
      "Mandeville", "Montego", "Yallahs", "Stealth Groover", "Firmament", "Tea Roots", "Easy Jam") },
    { id: 'disco', label: '디스코', songs: km(
      "Realizer", "Disco Medusae", "Electro Cabello", "Aurea Carmina", "Disco con Tutti", "Who Likes to Party",
      "Overcast", "Disco Lounge", "Ether Disco", "Stringed Disco", "Your Call", "C-Funk", "Future Cha Cha") },
    { id: 'blues', label: '블루스', songs: km(
      "OctoBlues", "Hustle", "Whiskey on the Mississippi", "Nile's Blues", "Slow Burn", "Dirt Rhodes", "DD Groove",
      "Matt's Blues", "Porch Blues", "Happy Happy Game Show", "Boogie Party", "Five Card Shuffle") },
  ];
  const ALL_GENRES = GENRES.map(g => g.id);
  const FIRST_GENRES = ['classical', 'rock', 'electronic', 'hiphop'];  // 설정에 known이 없던 버전의 장르 목록
  // 화면 표시: 클래식은 '작곡가 · 곡', 나머지는 '곡 · 작곡가' (곡 이름이 먼저 보이게)
  const songLabel = x => (x.c === KM ? `${x.t} · ${x.c}` : `${x.c} · ${x.t}`);
  const MUSIC_CACHE = 'workoutlog-music2';  // 한 번 받은 곡은 폰에 저장 (헬스장 와이파이가 안 돼도 재생)

  const $ = s => document.querySelector(s);
  const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const choiceLabel = c => (c === BASIC ? '기본 (1분·1분30초·2분)'
    : c < 60 ? `${c}초` : (c % 60 ? `${Math.floor(c / 60)}분 ${c % 60}초` : `${c / 60}분`));

  const saved = loadPrefs();
  const tm = {
    choice: saved.choice,    // 'basic' 또는 초
    genres: saved.genres,    // 음악 장르 (비어 있으면 음악 끔)
    musicBroken: false,      // 이 폰에서 음악과 타이머를 같이 못 틀면 true
    on: false,
    arming: false,           // 켜는 중: 소리를 끈 채 대기 구간으로 옮기는 동안
    url: null, urlKey: '',
    tick: null,
    audio: new Audio(),      // 타이머 트랙 (이어폰 버튼을 받는 쪽)
    m: new Audio(),          // 음악
    next: null, cur: null, preparing: null, recent: [],
  };
  const a = tm.audio, m = tm.m;
  a.preload = 'auto';
  m.preload = 'auto';
  const musicOn = () => tm.genres.length > 0 && !tm.musicBroken;
  // 진짜 곡이 나오는 중인지 (소리 잠금 풀기용 무음이 잠깐 도는 것과 구분)
  const songPlaying = () => !m.paused && !!tm.cur && m.src === tm.cur.url;

  function loadPrefs() {
    let o = {};
    try { o = JSON.parse(localStorage.getItem(KEY_TIMER) || '{}') || {}; } catch (e) { o = {}; }
    const c = o.choice !== undefined ? o.choice : o.sec;  // 예전 버전은 sec
    return {
      choice: CHOICES.includes(c) && o.choice !== undefined ? c : BASIC,  // 예전 '2분 + 15초 전' 설정은 새 기본 타이머로
      genres: Array.isArray(o.genres) ? genresFrom(o)
        : (o.music === false ? [] : ALL_GENRES.slice()),  // 예전 버전은 music: 켬/끔
    };
  }
  // 새로 생긴 장르는 켠 채로 시작한다. 음악을 모두 꺼 둔 사람은 그대로 끔
  function genresFrom(o) {
    if (!o.genres.length) return [];
    const known = Array.isArray(o.known) ? o.known : FIRST_GENRES;
    return ALL_GENRES.filter(g => o.genres.includes(g) || !known.includes(g));
  }
  function savePrefs() {
    try {
      localStorage.setItem(KEY_TIMER, JSON.stringify({ choice: tm.choice, genres: tm.genres, known: ALL_GENRES }));
    } catch (e) { /* 무시 */ }
  }

  const restLen = () => (tm.choice === BASIC ? BASIC_LEN : tm.choice);
  const idleStart = () => restLen() + 1;
  const trackEnd = () => restLen() + 1 + IDLE;

  // ---------- 타이머 트랙 만들기 (WAV, 16비트 모노) ----------
  function buildTrack(choice) {
    const T = choice === BASIC ? BASIC_LEN : choice;
    const n = Math.round((T + 1 + IDLE) * SR);
    const buf = new ArrayBuffer(44 + n * 2);
    const v = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * 2, true);
    const pcm = new Int16Array(buf, 44, n);
    // 부드럽게 시작해서 서서히 줄어드는 음 (딱 끊기는 잡음 없이)
    const tone = (at, dur, freq, amp) => {
      const s0 = Math.round(at * SR), len = Math.round(dur * SR), att = Math.round(0.006 * SR);
      for (let i = 0; i < len && s0 + i < n; i++) {
        const env = Math.min(1, i / att) * Math.pow(1 - i / len, 1.6);
        const x = pcm[s0 + i] + Math.round(Math.sin(2 * Math.PI * freq * i / SR) * amp * env * 32767);
        pcm[s0 + i] = Math.max(-32768, Math.min(32767, x));
      }
    };
    const ding = at => tone(at, 0.35, 880, 0.55);
    const end = at => { tone(at, 0.3, 784, 0.6); tone(at + 0.22, 0.6, 1175, 0.6); };  // "띵-동"
    tone(0.03, 0.09, 1046, 0.2);   // 시작 확인: 아주 짧고 작게 "틱"
    if (choice === BASIC) {
      ding(60);                    // 1분: 띵
      ding(90); ding(90.3);        // 1분 30초: 띵띵
      end(120);                    // 2분: 띵-동 (끝)
    } else {
      end(T);                      // 고른 시간: 띵-동 (끝)
    }
    return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  }
  function ensureTrack() {
    const key = String(tm.choice);
    if (tm.url && tm.urlKey === key) return;
    if (tm.url) URL.revokeObjectURL(tm.url);
    tm.url = buildTrack(tm.choice);
    tm.urlKey = key;
  }

  // ---------- 음악 ----------
  // 장르를 먼저 고르고 그 안에서 곡을 고른다 (체크한 장르끼리 비슷하게 나오게). 최근 곡은 피한다.
  function pickSong() {
    const gs = GENRES.filter(g => tm.genres.includes(g.id));
    if (!gs.length) return null;
    const g = gs[Math.floor(Math.random() * gs.length)];
    const notNow = x => !tm.cur || tm.cur.id !== x[0];
    const fresh = g.songs.filter(x => notNow(x) && !tm.recent.includes(x[0]));
    const list = fresh.length ? fresh : g.songs.filter(notNow);
    const s = list[Math.floor(Math.random() * list.length)];
    return { id: s[0], c: s[1], t: s[2], g: g.id };
  }
  async function songUrl(id) {
    const url = `music/${id}.m4a`;
    let res = null;
    try {
      const c = await caches.open(MUSIC_CACHE);
      res = await c.match(url);
      if (!res) {
        res = await fetch(url);
        if (res.ok) await c.put(url, res.clone());
      }
    } catch (e) {
      res = await fetch(url);
    }
    if (!res || !res.ok) throw new Error('곡을 받지 못함');
    return URL.createObjectURL(await res.blob());
  }
  // 다음 곡을 미리 받아 둔다 (버튼을 누르는 순간 바로 틀 수 있게).
  // 이미 받는 중이면 그게 끝난 뒤 다시 확인한다 (그 사이 장르를 바꿨으면 바뀐 장르로 새로 받음).
  function prepareNext() {
    if (tm.next || !musicOn()) return Promise.resolve();
    if (tm.preparing) return tm.preparing.then(() => prepareNext());
    tm.preparing = (async () => {
      for (let tries = 0; tries < 3 && !tm.next && musicOn(); tries++) {
        const s = pickSong();
        if (!s) break;
        try {
          const url = await songUrl(s.id);
          if (tm.genres.includes(s.g) && !tm.next) tm.next = { ...s, url }; else URL.revokeObjectURL(url);  // 받는 사이 장르를 뺐으면 버림
        } catch (e) { tm.recent.push(s.id); }
      }
    })().catch(() => {}).finally(() => { tm.preparing = null; });
    return tm.preparing;
  }
  function startMusic() {
    if (!musicOn()) return;
    const nx = tm.next;
    if (!nx) {  // 아직 못 받았으면 받는 대로 (휴식이 많이 남아 있을 때만)
      prepareNext().then(() => { if (tm.next && state() === 'run' && a.currentTime < restLen() - 15 && !songPlaying()) startMusic(); });
      return;
    }
    tm.next = null;
    const old = tm.cur;
    tm.cur = nx;
    tm.recent.push(nx.id);
    if (tm.recent.length > 12) tm.recent.shift();
    m.src = nx.url;
    m.currentTime = 0;
    m.play().catch(() => {});
    if (old) setTimeout(() => URL.revokeObjectURL(old.url), 2000);
    setMeta();
    checkTogether();
    prepareNext();
  }
  function stopMusic() { if (!m.paused) m.pause(); }
  // 어떤 아이폰은 소리 두 개를 같이 못 틀 수도 있다. 음악 때문에 타이머가 멈췄으면 음악을 끄고 타이머를 살린다.
  function checkTogether() {
    setTimeout(() => {
      if (!tm.on || !a.paused || m.paused) return;
      m.pause();
      tm.musicBroken = true;
      a.play().catch(() => {});
      toast('이 폰에서는 음악과 타이머를 같이 틀 수 없어서 음악을 껐어요.', 3500);
      draw();
    }, 900);
  }
  // 음악용 소리 칸도 사용자가 누를 때 한 번 틀어 두어야 나중에 이어폰 버튼으로 틀 수 있다
  let silentUrl = null;
  function unlockMusic() {
    if (!silentUrl) {
      const n = 2205, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
      const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
      str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true);
      v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true);
      v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
      silentUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
    }
    if (!m.paused) return;
    m.src = silentUrl;
    m.play().then(() => { if (m.src === silentUrl) m.pause(); if (tm.on && a.paused) a.play().catch(() => {}); }).catch(() => {});
  }

  // ---------- 켜기 / 끄기 / 시작 ----------
  function turnOn() {
    ensureTrack();
    tm.on = true;
    tm.arming = true;
    a.muted = true;            // 대기 구간으로 옮기기 전, 맨 앞 확인음이 새지 않게
    a.src = tm.url;
    const p = a.play();
    if (p && p.catch) p.catch(() => { if (tm.on && a.paused) { turnOff(); toast('소리를 틀 수 없어서 타이머를 켜지 못했어요.'); } });
    clearTimeout(turnOn.safety);
    turnOn.safety = setTimeout(finishArming, 1500);
    if (musicOn()) { unlockMusic(); prepareNext(); }
    setupSession();
    startTick();
    draw();
  }
  function finishArming() {
    if (!tm.arming) return;
    tm.arming = false;
    a.muted = false;
    draw();
  }
  function turnOff() {
    tm.on = false;
    tm.arming = false;
    stopMusic();
    a.pause();
    a.removeAttribute('src');  // 꺼 둔 동안 이어폰 버튼이 이 트랙을 다시 틀지 않게 아예 비운다
    a.load();
    if ('mediaSession' in navigator) {
      try { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; } catch (e) { /* 무시 */ }
    }
    clearInterval(tm.tick);
    tm.tick = null;
    draw();
    if (window.applyUpdate) window.applyUpdate();  // 기다리던 새 버전이 있으면 이때 바꾼다
  }
  function startRest() {
    if (!tm.on) return;
    tm.arming = false;
    a.muted = false;
    a.currentTime = 0;
    if (a.paused) a.play().catch(() => {});
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = 'playing';
        navigator.mediaSession.setPositionState({ duration: restLen(), position: 0, playbackRate: 1 });
      } catch (e) { /* 지원 안 하면 무시 */ }
    }
    if (musicOn()) startMusic(); else setMeta();
    draw();
  }

  function setMeta() {
    if (!('mediaSession' in navigator)) return;
    const song = musicOn() && tm.cur && state() === 'run' ? tm.cur : null;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: song ? songLabel(song) : '휴식 타이머',
        artist: tm.choice === BASIC ? '이어폰 한 번 = 휴식 시작 (1분·1분30초·2분 알림)' : `이어폰 한 번 = ${fmt(restLen())} 휴식`,
        artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
      });
    } catch (e) { /* 무시 */ }
  }

  // 이어폰 버튼: 재생 중이면 "일시정지", 멈춰 있으면 "재생"으로 온다. 어느 쪽이든 "지금부터 휴식 시작".
  function setupSession() {
    if (!('mediaSession' in navigator)) return;
    setMeta();
    const ms = navigator.mediaSession;
    for (const act of ['play', 'pause', 'stop']) {
      try { ms.setActionHandler(act, () => startRest()); } catch (e) { /* 지원 안 하는 동작 */ }
    }
    for (const act of ['seekbackward', 'seekforward', 'previoustrack', 'nexttrack', 'seekto']) {
      try { ms.setActionHandler(act, null); } catch (e) { /* 무시 */ }
    }
  }

  // ---------- 대기 구간 되감기 + 화면 표시 ----------
  function keepIdleLoop() {
    if (!tm.on || tm.arming) return;
    if (state() !== 'run') stopMusic();  // 휴식이 끝나면 음악도 끝
    if (a.paused) return;
    if (a.currentTime >= trackEnd() - 3) a.currentTime = idleStart();
  }
  a.addEventListener('loadedmetadata', () => { if (tm.arming) a.currentTime = idleStart(); });
  a.addEventListener('seeked', () => { if (tm.arming && a.currentTime >= restLen()) finishArming(); });
  a.addEventListener('timeupdate', keepIdleLoop);
  a.addEventListener('ended', () => {
    // 되감기가 늦어 끝까지 간 경우: 대기 구간으로 돌려놓고 계속 튼다 (안 되면 다음 버튼 "재생"으로 시작됨)
    if (!tm.on) return;
    a.currentTime = idleStart();
    a.play().catch(() => {});
  });
  a.addEventListener('play', draw);
  a.addEventListener('pause', draw);

  function startTick() {
    clearInterval(tm.tick);
    tm.tick = setInterval(() => { keepIdleLoop(); draw(); }, 250);
  }

  function state() {
    if (!tm.on) return 'off';
    if (tm.arming) return 'idle';
    return a.currentTime < restLen() ? 'run' : 'idle';
  }
  function draw() {
    const s = state();
    const T = restLen();
    const basic = tm.choice === BASIC;
    const bar = $('#timerBar');
    bar.classList.toggle('on', s !== 'off');
    bar.classList.toggle('run', s === 'run');
    const el = s === 'run' ? Math.min(T, a.currentTime) : 0;
    bar.classList.toggle('warn', s === 'run' && !basic && T - el <= 15);
    // 기본 타이머는 지난 시간(0:00 → 2:00), 고른 시간은 남은 시간(3:00 → 0:00)
    $('#tmTime').textContent = s === 'run' ? (basic ? fmt(el) : fmt(Math.ceil(T - el))) : (basic ? '기본' : fmt(T));
    const song = musicOn() && songPlaying() ? `♪ ${songLabel(tm.cur)}` : '';
    $('#tmHint').textContent =
      s === 'off' ? (basic ? '1분·1분30초·2분 알림 · 눌러서 켜기' : '휴식 타이머 · 눌러서 켜기')
        : s === 'run' ? (song || (basic ? '1분·1분30초·2분에 알림' : '휴식 중 · 누르면 처음부터'))
          : (a.paused ? '이어폰을 한 번 누르면 시작 (멈춤)' : '이어폰을 한 번 누르면 시작');
    $('#tmProg').style.transform = `scaleX(${s === 'run' ? (basic ? el / T : (T - el) / T) : 0})`;
    $('#tmOff').hidden = s === 'off';
    $('#tmSel').value = String(tm.choice);
    const mb = $('#tmMusic');
    mb.setAttribute('aria-pressed', String(musicOn()));
    mb.setAttribute('aria-expanded', String(!$('#musicMenu').hidden));
  }

  // ---------- 화면 버튼 ----------
  const sel = $('#tmSel');
  for (const c of CHOICES) {
    const o = document.createElement('option');
    o.value = String(c);
    o.textContent = choiceLabel(c);
    sel.appendChild(o);
  }
  sel.addEventListener('change', () => {
    const v = sel.value === BASIC ? BASIC : Number(sel.value);
    if (!CHOICES.includes(v) || v === tm.choice) return;
    tm.choice = v;
    savePrefs();
    if (tm.on) { stopMusic(); turnOn(); } else draw();
    toast(v === BASIC ? '기본 타이머: 1분·1분30초·2분에 알림' : `${choiceLabel(v)} 타이머: ${choiceLabel(v)}에만 알림`, 2600);
  });
  $('#tmMain').addEventListener('click', () => (tm.on ? startRest() : turnOn()));
  $('#tmOff').addEventListener('click', turnOff);
  // ♪: 장르 고르기 창 (체크한 장르만 나온다, 모두 끄면 음악 없이 알림음만)
  const mmList = $('#mmList');
  for (const g of GENRES) {
    const lb = document.createElement('label');
    lb.className = 'mm-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = g.id;
    const nm = document.createElement('span');
    nm.textContent = g.label;
    const n = document.createElement('small');
    n.textContent = `${g.songs.length}곡`;
    lb.append(cb, nm, n);
    mmList.append(lb);
  }
  function syncMenu() {
    for (const cb of mmList.querySelectorAll('input')) cb.checked = tm.genres.includes(cb.value);
  }
  function setGenres(list) {
    tm.genres = ALL_GENRES.filter(g => list.includes(g));
    tm.musicBroken = false;
    savePrefs();
    if (tm.next && !tm.genres.includes(tm.next.g)) { URL.revokeObjectURL(tm.next.url); tm.next = null; }
    if (!musicOn() || (tm.cur && !tm.genres.includes(tm.cur.g))) stopMusic();  // 뺀 장르 곡이 나오고 있었으면 멈춤
    if (musicOn() && tm.on) {
      if (state() === 'run' && !songPlaying() && tm.next) startMusic();  // 받아 둔 곡이 있으면 누른 순간 바로 튼다
      else {
        unlockMusic();
        prepareNext().then(() => { if (state() === 'run' && !songPlaying()) startMusic(); });
      }
    }
    draw();
  }
  mmList.addEventListener('change', () => {
    setGenres([...mmList.querySelectorAll('input:checked')].map(cb => cb.value));
  });
  function closeMusicMenu() { $('#musicMenu').hidden = true; draw(); }
  $('#tmMusic').addEventListener('click', () => {
    const mm = $('#musicMenu');
    if (mm.hidden) { syncMenu(); mm.hidden = false; draw(); } else closeMusicMenu();
  });
  document.addEventListener('pointerdown', e => {
    if (!$('#musicMenu').hidden && !e.target.closest('#musicMenu, #tmMusic')) closeMusicMenu();
  });
  // 2분짜리 곡이 끝났는데 휴식이 더 남았으면 다음 곡
  m.addEventListener('ended', () => { if (tm.on && state() === 'run' && musicOn()) startMusic(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') draw(); });

  window.restTimer = { tm, startRest, turnOn, turnOff, state, pickSong };  // 테스트용
  draw();
})();
