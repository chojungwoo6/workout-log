'use strict';
// 휴식 타이머: 무선 이어폰 버튼(재생/일시정지) 한 번 → 휴식 시간 시작, 15초 전 한 번 + 끝날 때 한 번 소리, 끝나면 저절로 처음 시간으로.
//
// 아이폰 웹앱은 소리를 "재생 중"일 때만 이어폰 버튼을 받을 수 있다. 그래서 타이머를 켜 두는 동안 거의 무음인 트랙을 틀어 둔다.
// 알림음은 그 트랙 안에 미리 넣어 둔다. 화면이 꺼져 스크립트가 느려져도 소리는 트랙과 함께 제때 난다.
//
// 트랙 구성 (T = 휴식 시간):
//   0 ~ T        휴식 구간: 0초에 짧은 확인음, T-15초에 알림 한 번, T초에 끝 알림(두 음)
//   T+1 ~ 끝     대기 구간(무음): 이 구간을 되감아 반복하며 다음 버튼을 기다린다
// 버튼을 누르면 트랙 맨 앞(0초)으로 옮긴다. 되감기가 멈춰 트랙이 끝나 버려도 다음 버튼은 "재생"으로 와서 똑같이 시작된다.
(() => {
  const KEY_TIMER = 'workoutlog.v1.timer';
  const SR = 11025;      // 표본 주파수 (알림음 두세 개라 이 정도면 충분)
  const WARN = 15;       // 끝나기 몇 초 전에 알릴지
  const IDLE = 60;       // 대기 구간 길이(초)
  const CHOICES = [];
  for (let s = 30; s <= 300; s += 15) CHOICES.push(s);

  const $ = s => document.querySelector(s);
  const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  const tm = {
    sec: loadSec(),
    on: false,
    arming: false,       // 켜는 중: 소리를 끈 채 대기 구간으로 옮기는 동안
    url: null,
    urlSec: 0,
    tick: null,
    audio: new Audio(),
  };
  const a = tm.audio;
  a.preload = 'auto';

  function loadSec() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY_TIMER) || '{}').sec;
      if (CHOICES.includes(v)) return v;
    } catch (e) { /* 기본값 사용 */ }
    return 120;
  }
  function saveSec() {
    try { localStorage.setItem(KEY_TIMER, JSON.stringify({ sec: tm.sec })); } catch (e) { /* 저장 실패는 무시 */ }
  }

  const idleStart = () => tm.sec + 1;
  const trackEnd = () => tm.sec + 1 + IDLE;

  // ---------- 트랙 만들기 (WAV, 16비트 모노) ----------
  function buildTrack(T) {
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
        const t = i / len;
        const env = Math.min(1, i / att) * Math.pow(1 - t, 1.6);
        pcm[s0 + i] += Math.round(Math.sin(2 * Math.PI * freq * i / SR) * amp * env * 32767);
      }
    };
    tone(0.03, 0.09, 1046, 0.22);                        // 시작 확인: 아주 짧고 작게 "틱"
    if (T >= WARN + 10) tone(T - WARN, 0.35, 880, 0.55);  // 15초 전: "띵" 한 번
    tone(T, 0.3, 784, 0.6);                              // 끝: "띵-동" (올라가는 두 음)
    tone(T + 0.22, 0.6, 1175, 0.6);
    return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  }
  function ensureTrack() {
    if (tm.url && tm.urlSec === tm.sec) return;
    if (tm.url) URL.revokeObjectURL(tm.url);
    tm.url = buildTrack(tm.sec);
    tm.urlSec = tm.sec;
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
    if (a.readyState >= 1) a.currentTime = idleStart();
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
        navigator.mediaSession.setPositionState({ duration: tm.sec, position: 0, playbackRate: 1 });
      } catch (e) { /* 지원 안 하면 무시 */ }
    }
    draw();
  }

  // 이어폰 버튼: 재생 중이면 "일시정지", 멈춰 있으면 "재생"으로 온다. 어느 쪽이든 "지금부터 휴식 시작".
  function setupSession() {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      ms.metadata = new MediaMetadata({
        title: '휴식 타이머',
        artist: `이어폰 한 번 = ${fmt(tm.sec)} 휴식`,
        artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
      });
    } catch (e) { /* 무시 */ }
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
  a.addEventListener('seeked', () => { if (tm.arming && a.currentTime >= tm.sec) finishArming(); });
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
    return a.currentTime < tm.sec ? 'run' : 'idle';
  }
  function draw() {
    const s = state();
    const bar = $('#timerBar');
    bar.classList.toggle('on', s !== 'off');
    bar.classList.toggle('run', s === 'run');
    const left = s === 'run' ? Math.max(0, tm.sec - a.currentTime) : tm.sec;
    bar.classList.toggle('warn', s === 'run' && left <= WARN);
    $('#tmTime').textContent = fmt(s === 'run' ? Math.ceil(left) : left);
    $('#tmHint').textContent =
      s === 'off' ? '휴식 타이머 · 눌러서 켜기'
        : s === 'run' ? '휴식 중 · 누르면 처음부터'
          : (a.paused ? '이어폰을 한 번 누르면 시작 (멈춤)' : '이어폰을 한 번 누르면 시작');
    $('#tmProg').style.transform = `scaleX(${s === 'run' ? left / tm.sec : 0})`;
    $('#tmOff').hidden = s === 'off';
    $('#tmSel').value = String(tm.sec);
  }

  // ---------- 화면 버튼 ----------
  const sel = $('#tmSel');
  for (const s of CHOICES) {
    const o = document.createElement('option');
    o.value = String(s);
    o.textContent = s < 60 ? `${s}초` : (s % 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s / 60}분`);
    sel.appendChild(o);
  }
  sel.addEventListener('change', () => {
    const v = Number(sel.value);
    if (!CHOICES.includes(v) || v === tm.sec) return;
    tm.sec = v;
    saveSec();
    if (tm.on) turnOn(); else draw();
    toast(`휴식 시간 ${fmt(v)}`);
  });
  $('#tmMain').addEventListener('click', () => (tm.on ? startRest() : turnOn()));
  $('#tmOff').addEventListener('click', turnOff);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') draw(); });

  window.restTimer = { tm, startRest, turnOn, turnOff };  // 테스트용
  draw();
})();
