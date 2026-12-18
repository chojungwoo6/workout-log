'use strict';
// 휴식 타이머: 무선 이어폰 버튼(재생/일시정지) 한 번 → 휴식 시작. 끝나면 저절로 처음으로.
//  기본 타이머: 1분, 1분 30초, 2분에 한 번씩 알림 (2분에 끝)
//  시간을 고르면: 딱 그 시간에만 알림 (그 시간에 끝)
//  휴식 중에는 2초마다 "째깍" 소리가 난다. 째깍이 안 들리면 = 타이머를 안 눌렀다는 뜻.
//
// 아이폰 웹앱은 소리를 "재생 중"일 때만 이어폰 버튼을 받을 수 있다. 그래서 켜 두는 동안 거의 무음인 트랙을 틀어 둔다.
// 알림음과 째깍 소리는 그 트랙 안에 미리 넣어 둔다. 화면이 꺼져 스크립트가 느려져도 소리는 트랙과 함께 제때 난다.
//
// 트랙 구성 (T = 휴식 길이):
//   0 ~ T        휴식 구간: 0초 짧은 확인음, 2초마다 째깍, 알림음들, T초에 끝 알림
//   T+1 ~ 끝     대기 구간(무음): 이 구간을 되감아 반복하며 다음 버튼을 기다린다
(() => {
  const KEY_TIMER = 'workoutlog.v1.timer';
  const BASIC = 'basic';
  const BASIC_LEN = 120;
  const SR = 11025;      // 표본 주파수 (알림음·째깍 소리라 이 정도면 충분)
  const IDLE = 60;       // 대기 구간 길이(초)
  const TICK_EVERY = 2;  // 째깍 간격(초)
  const CHOICES = [BASIC];
  for (let s = 30; s <= 300; s += 15) CHOICES.push(s);

  const $ = s => document.querySelector(s);
  const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const choiceLabel = c => (c === BASIC ? '기본 (1분·1분30초·2분)'
    : c < 60 ? `${c}초` : (c % 60 ? `${Math.floor(c / 60)}분 ${c % 60}초` : `${c / 60}분`));

  const tm = {
    choice: loadChoice(),    // 'basic' 또는 초
    on: false,
    arming: false,           // 켜는 중: 소리를 끈 채 대기 구간으로 옮기는 동안
    url: null, urlKey: '',
    tick: null,
    audio: new Audio(),      // 타이머 트랙 (이어폰 버튼을 받는 쪽)
  };
  const a = tm.audio;
  a.preload = 'auto';

  function loadChoice() {
    let o = {};
    try { o = JSON.parse(localStorage.getItem(KEY_TIMER) || '{}') || {}; } catch (e) { o = {}; }
    // 예전 버전은 sec('2분 + 15초 전') → 새 기본 타이머로. 예전 음악 설정(genres 등)은 무시
    return o.choice !== undefined && CHOICES.includes(o.choice) ? o.choice : BASIC;
  }
  function savePrefs() {
    try { localStorage.setItem(KEY_TIMER, JSON.stringify({ choice: tm.choice })); } catch (e) { /* 무시 */ }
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
    const add = (i, x) => { pcm[i] = Math.max(-32768, Math.min(32767, pcm[i] + Math.round(x * 32767))); };
    // 부드럽게 시작해서 서서히 줄어드는 음 (딱 끊기는 잡음 없이)
    const tone = (at, dur, freq, amp) => {
      const s0 = Math.round(at * SR), len = Math.round(dur * SR), att = Math.round(0.006 * SR);
      for (let i = 0; i < len && s0 + i < n; i++) {
        const env = Math.min(1, i / att) * Math.pow(1 - i / len, 1.6);
        add(s0 + i, Math.sin(2 * Math.PI * freq * i / SR) * amp * env);
      }
    };
    // 째깍: 아주 짧게 탁 치고 바로 사라지는 소리 (시계 초침처럼). 높은 음과 낮은 음을 번갈아 "째-깍"
    const click = (at, freq, amp) => {
      const s0 = Math.round(at * SR), len = Math.round(0.045 * SR);
      for (let i = 0; i < len && s0 + i < n; i++) {
        const env = Math.min(1, i / 8) * Math.exp(-i / (0.007 * SR));
        const w = Math.sin(2 * Math.PI * freq * i / SR) + 0.45 * Math.sin(2 * Math.PI * freq * 1.52 * i / SR);
        add(s0 + i, w * amp * env);
      }
    };
    const ding = at => tone(at, 0.35, 880, 0.55);
    const end = at => { tone(at, 0.3, 784, 0.6); tone(at + 0.22, 0.6, 1175, 0.6); };  // "띵-동"
    tone(0.03, 0.09, 1046, 0.2);   // 시작 확인: 아주 짧고 작게 "틱"
    const alerts = choice === BASIC ? [60, 90, 120] : [T];
    if (choice === BASIC) {
      ding(60);                    // 1분: 띵
      ding(90); ding(90.3);        // 1분 30초: 띵띵
      end(120);                    // 2분: 띵-동 (끝)
    } else {
      end(T);                      // 고른 시간: 띵-동 (끝)
    }
    // 2초마다 째깍 (알림음과 겹치는 자리는 건너뜀)
    for (let t = TICK_EVERY, k = 0; t < T; t += TICK_EVERY, k++) {
      if (alerts.some(x => Math.abs(x - t) < 1)) continue;
      click(t, k % 2 ? 1500 : 2000, 0.3);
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
    setMeta();
    draw();
  }

  function setMeta() {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: '휴식 타이머',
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
    if (!tm.on || tm.arming || a.paused) return;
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
    $('#tmHint').textContent =
      s === 'off' ? (basic ? '1분·1분30초·2분 알림 · 눌러서 켜기' : '휴식 타이머 · 눌러서 켜기')
        : s === 'run' ? (basic ? '째깍… 1분·1분30초·2분에 알림' : '째깍… 휴식 중 · 누르면 처음부터')
          : (a.paused ? '이어폰을 한 번 누르면 시작 (멈춤)' : '이어폰을 한 번 누르면 시작');
    $('#tmProg').style.transform = `scaleX(${s === 'run' ? (basic ? el / T : (T - el) / T) : 0})`;
    $('#tmOff').hidden = s === 'off';
    $('#tmSel').value = String(tm.choice);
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
    if (tm.on) turnOn(); else draw();
    toast(v === BASIC ? '기본 타이머: 1분·1분30초·2분에 알림' : `${choiceLabel(v)} 타이머: ${choiceLabel(v)}에만 알림`, 2600);
  });
  $('#tmMain').addEventListener('click', () => (tm.on ? startRest() : turnOn()));
  $('#tmOff').addEventListener('click', turnOff);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') draw(); });

  window.restTimer = { tm, startRest, turnOn, turnOff, state, buildTrack };  // 테스트용
  draw();
})();
