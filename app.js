'use strict';
// 운동 기록 웹앱 — 서버 없이 localStorage에 JSON 하나로 저장한다.

const KEY = 'workoutlog.v1';                    // 같은 github.io 주소의 다른 프로젝트와 섞이지 않게 접두어
const KEY_EXPORT = 'workoutlog.v1.lastExport';  // 마지막으로 내보낸 날짜
const $ = s => document.querySelector(s);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

// ---------------- 날짜 (한국 시간 기준 YYYY-MM-DD) ----------------
// toISOString()은 UTC라 오전 9시 전에는 전날로 찍히므로 쓰지 않는다.
const KST = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
function todayKey() {
  const p = Object.fromEntries(KST.formatToParts(new Date()).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
const pad = n => String(n).padStart(2, '0');
const keyOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const ymd = key => key.split('-').map(Number);
const weekday = key => { const [y, m, d] = ymd(key); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
const WD = ['일', '월', '화', '수', '목', '금', '토'];
function dateLabel(key) {
  const [y, m, d] = ymd(key);
  const yy = y !== ymd(todayKey())[0] ? `${String(y).slice(2)}.` : '';
  return `${yy}${m}/${d} (${WD[weekday(key)]})`;
}
const shortDate = key => { const [y, m, d] = ymd(key); return `${String(y).slice(2)}.${pad(m)}.${pad(d)}`; };
function daysBetween(a, b) {
  const [ya, ma, da] = ymd(a), [yb, mb, db] = ymd(b);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86400000);
}

// ---------------- 숫자 표시 ----------------
const num = n => Number(n).toLocaleString('ko-KR', { maximumFractionDigits: 2 });
const kgK = v => (v < 1000 ? String(Math.round(v)) : `${(v / 1000).toFixed(1).replace(/\.0$/, '')}k`);  // 8200 → 8.2k

// ---------------- 저장/불러오기 ----------------
function uid(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

// 기본 라인업 (처음 켤 때, 그리고 예전 버전에서 넘어올 때 한 번). 이후에는 '수정' 버튼으로 바꾼다.
const DEFAULT_LINEUP = [
  ['가슴', ['벤치프레스', '어시스트딥스', '덤벨벤치프레스', '덤벨인클라인벤치프레스', '푸쉬업']],
  ['등', ['풀업', '랫풀다운', '시티드로우', '티바로우', '바벨로우', '하이로우', '케이블하이로우', '로우로우', '시티드로우(승모)']],
  ['어깨', ['오버헤드프레스', '덤벨숄더프레스', '사이드레터럴레이즈']],
  ['삼두', ['클로즈그립벤치프레스', '케이블푸쉬다운']],
  ['이두', ['바벨컬', '덤벨컬(해머컬)']],
  ['하체', ['아웃타이', '이너타이', '레그익스텐션', '스티프데드리프트', '레그프레스', '고블릿스쿼트']],
  ['복근', ['레그레이즈', 'ab슬라이드']],
];
const DATA_VER = 2;
function seedRoutine() {
  return DEFAULT_LINEUP.map(([name, exs]) => ({ id: uid('p'), name, exercises: exs.map(n => ({ id: uid('e'), name: n })) }));
}
const freshData = () => ({ ver: DATA_VER, routine: seedRoutine(), logs: {}, days: {} });

// 예전 버전(매일 부위를 골라 넣던 방식) → 지금 방식.
// 라인업은 새 기본값으로 바꾸되, 이름이 같은 부위·운동은 예전 번호를 그대로 써서 지난 기록·최고기록과 이어지게 한다.
// "골라만 두고 기록이 없는" 항목은 이제 필요 없어서 정리한다. (세트 기록은 하나도 지우지 않음)
function migrate(d) {
  const key = s => s.replace(/\s+/g, '').toLowerCase();
  const ALIAS = { '턱걸이': '풀업', '케이블푸시다운': '케이블푸쉬다운' };
  const oldParts = new Map(d.routine.map(p => [key(p.name), p.id]));
  const oldEx = new Map();
  for (const p of d.routine) for (const e of p.exercises) { const k = key(e.name); oldEx.set(ALIAS[k] || k, e.id); }
  for (const arr of Object.values(d.logs)) {
    for (const e of arr) if (e.exerciseId && e.exerciseName) { const k = key(e.exerciseName); if (!oldEx.has(ALIAS[k] || k)) oldEx.set(ALIAS[k] || k, e.exerciseId); }
  }
  const used = new Set();
  const pick = (id, prefix) => { if (id && !used.has(id)) { used.add(id); return id; } return uid(prefix); };
  d.routine = DEFAULT_LINEUP.map(([pn, exs]) => ({
    id: pick(oldParts.get(key(pn)), 'p'),
    name: pn,
    exercises: exs.map(n => ({ id: pick(oldEx.get(key(n)), 'e'), name: n })),
  }));
  for (const [date, arr] of Object.entries(d.logs)) {
    const kept = arr.filter(e => e.exerciseId && Array.isArray(e.sets) && e.sets.length);
    if (kept.length) d.logs[date] = kept; else delete d.logs[date];
  }
  d.ver = DATA_VER;
  return d;
}

function normalize(d) {
  const out = { ver: Number(d && d.ver) || 1, routine: [], logs: {}, days: {} };
  if (d && Array.isArray(d.routine)) {
    out.routine = d.routine
      .filter(p => p && p.id && p.name)
      .map(p => ({ id: String(p.id), name: String(p.name), exercises: (Array.isArray(p.exercises) ? p.exercises : []).filter(e => e && e.id && e.name).map(e => ({ id: String(e.id), name: String(e.name) })) }));
  }
  if (d && d.logs && typeof d.logs === 'object') {
    for (const [k, arr] of Object.entries(d.logs)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !Array.isArray(arr)) continue;
      const list = arr.filter(e => e && e.partId).map(e => {
        const o = { partId: String(e.partId), partName: String(e.partName || '') };
        if (e.exerciseId) {
          o.exerciseId = String(e.exerciseId);
          o.exerciseName = String(e.exerciseName || '');
          o.sets = (Array.isArray(e.sets) ? e.sets : [])
            .map(s => ({ weight: Number(s.weight), reps: Math.round(Number(s.reps)) }))
            .filter(s => Number.isFinite(s.weight) && s.weight >= 0 && Number.isFinite(s.reps) && s.reps >= 1);
        }
        return o;
      });
      if (list.length) out.logs[k] = list;
    }
  }
  if (d && d.days && typeof d.days === 'object') {
    for (const [k, f] of Object.entries(d.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !f || typeof f !== 'object') continue;
      const o = {};
      if (f.cardio) o.cardio = true;
      if (f.rest) o.rest = true;
      if (f.saved === true || f.saved === false) o.saved = f.saved;  // 저장한 날 / 저장했다가 수정 중인 날
      if (Object.keys(o).length) out.days[k] = o;
    }
  }
  return out;
}

function load() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return freshData();
  try {
    const d = normalize(JSON.parse(raw));
    if (d.ver < DATA_VER) {
      try { if (!localStorage.getItem(`${KEY}.before-v2`)) localStorage.setItem(`${KEY}.before-v2`, raw); } catch { /* 보관 실패는 무시 */ }
      migrate(d);
    }
    return d;
  } catch {
    localStorage.setItem(`${KEY}.broken.${Date.now()}`, raw);  // 읽지 못한 원본은 따로 보관
    setTimeout(() => alert('저장된 기록을 읽지 못했습니다. 원본은 따로 보관해 두었고, 빈 상태로 시작합니다. 백업 파일이 있으면 "기록 가져오기"로 되살리세요.'), 300);
    return freshData();
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (e) {
    alert(`저장하지 못했습니다 (${e.name}). 기록을 내보내 백업해 주세요.`);
  }
}

let data = load();
save();

// ---------------- 기록 다루기 ----------------
const entries = date => data.logs[date] || [];
const setsOf = e => (Array.isArray(e.sets) ? e.sets : []);
const hasSets = e => setsOf(e).length > 0;
function setEntries(date, arr) { if (arr.length) data.logs[date] = arr; else delete data.logs[date]; }
const partExEntries = (date, partId) => entries(date).filter(e => e.partId === partId && e.exerciseId);
const dayHasWeight = date => entries(date).some(hasSets);
function volOf(sets) {  // v: 기구 볼륨(kg), r: 맨몸(무게 0) 횟수
  let v = 0, r = 0;
  for (const s of sets) { if (s.weight > 0) v += s.weight * s.reps; else r += s.reps; }
  return { v, r };
}
function volText({ v, r }) {
  const parts = [];
  if (v > 0) parts.push(`${num(Math.round(v))}kg`);
  if (r > 0) parts.push(`${r}회`);
  return parts.join(' · ');
}
const setText = s => (s.weight > 0 ? `${num(s.weight)}×${s.reps}` : `${s.reps}회`);

function dayFlags(date) { const f = data.days[date] || {}; return { cardio: !!f.cardio, rest: !!f.rest }; }
function setFlag(date, k, val) {  // k: 'cardio' | 'rest' | 'saved' (saved는 true/false/undefined 세 가지)
  const f = { ...(data.days[date] || {}) };
  if (val === undefined || val === false && k !== 'saved') delete f[k]; else f[k] = val;
  if (Object.keys(f).length) data.days[date] = f; else delete data.days[date];
}

const routinePart = id => data.routine.find(p => p.id === id);
function partName(id) {
  const p = routinePart(id);
  if (p) return p.name;
  const e = entries(st.date).find(x => x.partId === id);
  return e ? e.partName : '';
}

// 날마다 보여 주는 방식
//  full  : 라인업 전체 (기록하는 날)
//  saved : 그날 한 것만, 손대지 않음 (저장한 날, 그리고 기록이 있는 지난 날은 저절로)
//  edit  : 그날 한 것만 + 필요한 것만 더해서 고침 (저장한 날을 '수정'으로 연 상태)
function dayMode(date) {
  const s = (data.days[date] || {}).saved;
  if (s === true) return 'saved';
  if (s === false) return 'edit';
  return date < todayKey() && dayHasWeight(date) ? 'saved' : 'full';
}

// 라인업 순서대로 줄 세우기 (라인업에 없는 건 뒤로, 원래 순서 유지)
function byLineup(items, orderOf) {
  return items.map((x, i) => [x, i]).sort((a, b) => {
    const ra = orderOf(a[0]), rb = orderOf(b[0]);
    return (ra < 0 ? 1e6 : ra) - (rb < 0 ? 1e6 : rb) || a[1] - b[1];
  }).map(([x]) => x);
}

// 첫 화면에 보일 부위
function homeParts(date, mode) {
  const ents = entries(date);
  const seen = new Map();
  for (const e of ents) if (!seen.has(e.partId)) seen.set(e.partId, e.partName);
  const done = new Set(ents.filter(hasSets).map(e => e.partId));
  if (mode === 'full') {
    const list = data.routine.map(p => ({ id: p.id, name: p.name }));
    for (const [id, name] of seen) if (!routinePart(id) && done.has(id)) list.push({ id, name });  // 라인업에서 뺐지만 그날 기록이 있는 부위
    return list;
  }
  const list = [...seen].filter(([id]) => mode === 'edit' || done.has(id)).map(([id, name]) => ({ id, name: (routinePart(id) || {}).name || name }));
  return byLineup(list, p => data.routine.findIndex(r => r.id === p.id));
}

// 부위 화면에 보일 운동: { id, name, entry }
function partExercises(date, partId, mode) {
  const ents = partExEntries(date, partId);
  const rp = routinePart(partId);
  const lineup = rp ? rp.exercises : [];
  if (mode === 'full') {
    const list = lineup.map(x => ({ id: x.id, name: x.name, entry: ents.find(e => e.exerciseId === x.id) || null }));
    for (const e of ents) if (!lineup.some(x => x.id === e.exerciseId) && hasSets(e)) list.push({ id: e.exerciseId, name: e.exerciseName, entry: e });
    return list;
  }
  const list = ents.filter(e => mode === 'edit' || hasSets(e)).map(e => ({ id: e.exerciseId, name: (lineup.find(x => x.id === e.exerciseId) || {}).name || e.exerciseName, entry: e }));
  return byLineup(list, x => lineup.findIndex(l => l.id === x.id));
}

// ---------------- 화면 상태 ----------------
const st = {
  date: todayKey(),
  lastToday: todayKey(),
  screen: 'home',
  partId: null,
  exId: null,
  prEx: null,           // 최고기록 상세로 연 운동
  calY: 0, calM: 0,
  calOff: new Set(),    // 볼륨 달력에서 체크를 뺀 부위
  sheet: null,          // { kind: 'part' | 'ex', mode: 'edit'(라인업 수정) | 'pick'(수정 중인 날에 추가) }
  sheetChecked: new Set(),
};

const SCREENS = { home: '#scrHome', part: '#scrPart', ex: '#scrEx', pr: '#scrPr', cal: '#scrCal' };
function go(screen) {
  st.screen = screen;
  closeDateMenu();
  for (const [k, sel] of Object.entries(SCREENS)) $(sel).hidden = k !== screen;
  render();
  window.scrollTo(0, 0);
  if (window.applyUpdate) window.applyUpdate();  // 기다리던 새 버전이 있으면 이때 바꾼다
}
function render() {
  renderTop();
  ({ home: renderHome, part: renderPart, ex: renderEx, pr: renderPr, cal: renderCal })[st.screen]();
}

function toast(msg, ms = 2200) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, ms);
}

const PENCIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/></svg>';
// 유산소·휴식 아이콘 (비상구 그림 같은 단색 픽토그램, 색은 글자색을 따라감)
const ICON_RUN = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="15.2" cy="3.9" r="2.3" fill="currentColor" stroke="none"/><path d="M13.6 8.2 10.9 13.6"/><path d="M13.4 8.6 16.3 10.6 18.6 9"/><path d="M13.2 8.4 9.8 9.4 7.8 11.8"/><path d="M10.9 13.6 14.4 15.6 13.6 20.3"/><path d="M10.9 13.6 9.4 17.4 5.2 18.2"/></svg>';
// 휴식: 번개 (모서리를 둥글게 해서 아기자기하게)
const ICON_REST = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.6 2.5 5.2 13.4H11.3L9.9 21.5 18.8 10H12.6Z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';

// ---------------- 맨 위 줄 ----------------
function renderTop() {
  const b = $('#tbPart');
  b.textContent = '';
  if (st.screen === 'home') {
    b.disabled = true;
  } else {
    b.disabled = false;
    b.append(el('span', 'back', '‹'));
    if (st.screen === 'part' || st.screen === 'ex') b.append(partName(st.partId));
  }
  $('#tbDate').textContent = dateLabel(st.date);
  $('#datePicker').value = st.date;
  $('#tbCal').classList.toggle('on', st.screen === 'cal');
  $('#tbPr').classList.toggle('on', st.screen === 'pr');
}

function goBack() {
  if (st.screen === 'ex') go('part');
  else if (st.screen === 'pr' && st.prEx) { st.prEx = null; renderPr(); window.scrollTo(0, 0); }
  else go('home');
}

// ---------------- 날짜 버튼: 그날 운동 저장 / 수정 ----------------
function closeDateMenu() { $('#dateMenu').hidden = true; $('#tbDate').setAttribute('aria-expanded', 'false'); }
function toggleDateMenu() {
  const m = $('#dateMenu');
  if (!m.hidden) { closeDateMenu(); return; }
  const mode = dayMode(st.date);
  const btn = $('#dateMenuBtn');
  if (mode === 'saved') {
    $('#dateMenuText').textContent = '저장한 날이에요. 고치려면 수정을 누르세요.';
    btn.textContent = '수정';
    btn.disabled = false;
  } else {
    const has = dayHasWeight(st.date);
    $('#dateMenuText').textContent = has
      ? '이 날 한 운동만 남기고 저장해요. 나중에 라인업을 바꿔도 이 날 기록은 그대로예요.'
      : '아직 이 날 기록이 없어요.';
    btn.textContent = '저장';
    btn.disabled = !has;
  }
  m.hidden = false;
  $('#tbDate').setAttribute('aria-expanded', 'true');
}
function dateMenuAction() {
  if (dayMode(st.date) === 'saved') {
    setFlag(st.date, 'saved', false);
    toast('수정 중이에요. 다 고치면 날짜를 눌러 저장하세요.', 3000);
  } else {
    setEntries(st.date, entries(st.date).filter(hasSets));  // 한 것만 남김
    setFlag(st.date, 'saved', true);
    toast('저장했어요');
  }
  save();
  closeDateMenu();
  go('home');
}

// ---------------- 첫 화면 (부위) ----------------
function renderHome() {
  const mode = dayMode(st.date);
  const note = $('#homeNote');
  note.hidden = mode === 'full';
  note.textContent = mode === 'saved' ? '저장한 날 · 고치려면 날짜를 누르세요' : '수정 중 · 다 고치면 날짜를 눌러 저장';
  note.classList.toggle('editing', mode === 'edit');

  const list = $('#homeList');
  list.textContent = '';
  const parts = homeParts(st.date, mode);
  const open = id => (mode === 'saved' ? toast('고치려면 날짜를 누르고 "수정"을 누르세요') : openPart(id));
  for (const p of parts) {
    const rp = routinePart(p.id);
    const done = byLineup(partExEntries(st.date, p.id).filter(hasSets), e => (rp ? rp.exercises.findIndex(x => x.id === e.exerciseId) : -1));
    if (done.length) {
      // 기록이 있는 부위: 카드로 펼쳐 기록한 운동만
      const card = el('div', 'card');
      const head = el('div', 'card-head');
      head.append(el('span', 'name', p.name));
      const pv = volOf(done.flatMap(setsOf)).v;  // 부위 볼륨: 맨몸(무게 0)은 더하지 않음
      if (pv > 0) head.append(el('span', 'vol', `${num(Math.round(pv))}kg`));
      head.addEventListener('click', () => open(p.id));
      card.append(head);
      for (const e of done) {
        const line = el('div', 'ex-line');
        const main = el('div', 'ex-main');
        const title = el('div', 'ex-title');
        title.append(el('span', '', e.exerciseName), el('span', 'ex-vol', volText(volOf(setsOf(e)))));
        main.append(title, el('div', 'ex-sets', setsOf(e).map(setText).join('   ')));
        line.append(main);
        if (mode !== 'saved') {
          const pen = el('button', 'pencil');
          pen.type = 'button';
          pen.setAttribute('aria-label', `${e.exerciseName} 세트 고치기`);
          pen.innerHTML = PENCIL;
          pen.addEventListener('click', () => { st.partId = p.id; openEx(e.exerciseId); });
          line.append(pen);
        }
        card.append(line);
      }
      card.append(el('div', 'card-pad'));
      list.append(card);
    } else {
      const row = el('div', 'row');
      row.append(el('span', 'name', p.name));
      row.addEventListener('click', () => open(p.id));
      list.append(row);
    }
  }
  if (!parts.length) list.append(el('p', 'empty-note', mode === 'full' ? '라인업이 비어 있어요. 아래 수정을 눌러 부위를 넣으세요.' : '이 날 기록이 없어요'));

  const f = dayFlags(st.date);
  $('#homeAdd').hidden = mode !== 'edit';
  $('#homeEdit').hidden = mode !== 'full';
  $('#chkCardio').setAttribute('aria-pressed', String(f.cardio));
  $('#chkRest').setAttribute('aria-pressed', String(f.rest));
  $('#chkRest').disabled = dayHasWeight(st.date);
}

function openPart(id) { st.partId = id; go('part'); }

// ---------------- 부위 화면 (운동) ----------------
function renderPart() {
  const mode = dayMode(st.date);
  const list = $('#partList');
  list.textContent = '';
  const exs = partExercises(st.date, st.partId, mode);
  for (const x of exs) {
    const row = el('div', 'row' + (x.entry && hasSets(x.entry) ? ' done' : ''));
    row.append(el('span', 'name', x.name), el('span', 'sum', x.entry ? setsOf(x.entry).map(setText).join('  ') : ''));
    if (mode !== 'saved') row.addEventListener('click', () => openEx(x.id));
    list.append(row);
  }
  if (!exs.length) list.append(el('p', 'empty-note', mode === 'full' ? '운동 라인업이 비어 있어요. 아래 수정을 눌러 넣으세요.' : '아래 +로 운동을 더하세요'));
  $('#partAdd').hidden = mode !== 'edit';
  $('#partEdit').hidden = mode !== 'full' || !routinePart(st.partId);
}

// ---------------- 운동 화면 (세트 입력) ----------------
function exEntry() { return entries(st.date).find(e => e.partId === st.partId && e.exerciseId === st.exId); }
function exName() {
  const e = exEntry();
  if (e) return e.exerciseName;
  const p = routinePart(st.partId);
  const x = p && p.exercises.find(y => y.id === st.exId);
  return x ? x.name : '';
}

function openEx(exId) {
  st.exId = exId;
  const e = exEntry();
  const rows = $('#setRows');
  rows.textContent = '';
  const sets = e ? setsOf(e) : [];
  if (sets.length) sets.forEach(s => addSetRow(s)); else addSetRow();
  $('#exMsg').hidden = true;
  go('ex');
}

function renderEx() { $('#exName').textContent = exName(); }

function addSetRow(s) {
  const rows = $('#setRows');
  const row = el('div', 'set-row');
  const w = el('input');
  w.type = 'text'; w.inputMode = 'decimal'; w.className = 'w'; w.setAttribute('aria-label', '무게(kg)');
  const r = el('input');
  r.type = 'text'; r.inputMode = 'numeric'; r.className = 'r'; r.setAttribute('aria-label', '횟수');
  if (s) { w.value = String(s.weight); r.value = String(s.reps); }
  const del = el('button', 'del', '×');
  del.type = 'button';
  del.setAttribute('aria-label', '이 세트 지우기');
  del.addEventListener('click', () => { row.remove(); renumber(); });
  row.append(el('span', 'no'), w, r, del);
  rows.append(row);
  renumber();
  return row;
}
function renumber() { [...$('#setRows').children].forEach((row, i) => { row.querySelector('.no').textContent = String(i + 1); }); }

function saveEx() {
  const msg = $('#exMsg');
  const sets = [];
  const rows = [...$('#setRows').children];
  for (let i = 0; i < rows.length; i++) {
    const ws = rows[i].querySelector('.w').value.trim().replace(',', '.');
    const rs = rows[i].querySelector('.r').value.trim();
    if (!ws && !rs) continue;  // 빈 줄은 무시
    const w = Number(ws), r = Number(rs);
    if (ws === '' || !Number.isFinite(w) || w < 0 || w > 2000) { msg.textContent = `${i + 1}번 세트 무게를 확인해 주세요 (맨몸 운동은 0).`; msg.hidden = false; return; }
    if (rs === '' || !Number.isInteger(r) || r < 1 || r > 10000) { msg.textContent = `${i + 1}번 세트 횟수는 1 이상인 정수로 넣어 주세요.`; msg.hidden = false; return; }
    sets.push({ weight: w, reps: r });
  }
  let arr = [...entries(st.date)];
  const i = arr.findIndex(x => x.partId === st.partId && x.exerciseId === st.exId);
  if (!sets.length) {
    if (i >= 0) arr.splice(i, 1);  // 세트를 다 지우면 그 운동 기록도 없앰
  } else if (i >= 0) {
    arr[i] = { ...arr[i], sets };
  } else {
    const name = exName();
    if (!name) return go('home');
    arr.push({ partId: st.partId, partName: partName(st.partId), exerciseId: st.exId, exerciseName: name, sets });
  }
  if (sets.length) arr = arr.filter(x => x.partId !== st.partId || x.exerciseId);  // 부위만 더해 두었던 표시는 이제 필요 없음
  setEntries(st.date, arr);
  if (sets.length) setFlag(st.date, 'rest', false);  // 웨이트 기록이 생기면 휴식은 해제
  save();
  go('home');
}

// ---------------- 아래에서 올라오는 창 ----------------
// edit: 라인업 수정 (순서 ↑↓, 이름 누르면 이름 바꾸기, × 빼기, 아래 칸에서 추가) — 날짜와 상관없이 계속 유지
// pick: 수정 중인 날에 라인업에서 골라 더하기
function openSheet(kind, mode) {
  st.sheet = { kind, mode };
  st.sheetChecked = new Set();
  $('#sheetNewName').value = '';
  $('#sheetBack').hidden = false;
  $('#sheet').hidden = false;
  closeDateMenu();
  renderSheet();
}
function closeSheet() {
  st.sheet = null;
  $('#sheetBack').hidden = true;
  $('#sheet').hidden = true;
  render();
  if (window.applyUpdate) window.applyUpdate();
}

function lineupList() {
  if (st.sheet.kind === 'part') return data.routine;
  const p = routinePart(st.partId);
  return p ? p.exercises : [];
}
function dayHas() {  // 이 날에 이미 있는 부위/운동
  if (st.sheet.kind === 'part') return new Set(entries(st.date).map(e => e.partId));
  return new Set(partExEntries(st.date, st.partId).map(e => e.exerciseId));
}

function renderSheet() {
  const { kind, mode } = st.sheet;
  const isPart = kind === 'part';
  const list = $('#sheetList');
  list.textContent = '';
  list.classList.toggle('editing', mode === 'edit');
  $('#sheetNewName').placeholder = isPart ? '새 부위 이름' : '새 운동 이름';
  const empty = $('#sheetEmpty');
  const items = lineupList();

  if (mode === 'edit') {
    $('#sheetTitle').textContent = isPart ? '부위 라인업 수정' : `${partName(st.partId)} 운동 라인업 수정`;
    $('#sheetOk').textContent = '완료';
    items.forEach((it, i) => {
      const li = el('li');
      const name = el('button', 'lu-name', it.name);
      name.type = 'button';
      name.setAttribute('aria-label', `${it.name} 이름 바꾸기`);
      name.addEventListener('click', () => renameLineup(it));
      const up = el('button', 'lu-btn', '↑');
      up.type = 'button'; up.disabled = i === 0; up.setAttribute('aria-label', `${it.name} 위로`);
      up.addEventListener('click', () => moveLineup(i, -1));
      const down = el('button', 'lu-btn', '↓');
      down.type = 'button'; down.disabled = i === items.length - 1; down.setAttribute('aria-label', `${it.name} 아래로`);
      down.addEventListener('click', () => moveLineup(i, 1));
      const x = el('button', 'lu-btn x', '×');
      x.type = 'button'; x.setAttribute('aria-label', `${it.name} 라인업에서 빼기`);
      x.addEventListener('click', () => removeFromLineup(it));
      li.append(name, up, down, x);
      list.append(li);
    });
    empty.hidden = items.length > 0;
    empty.textContent = '비어 있어요. 아래 칸에 이름을 넣고 추가를 누르세요.';
    return;
  }

  // pick
  $('#sheetTitle').textContent = isPart ? '이 날에 부위 더하기' : `이 날에 ${partName(st.partId)} 운동 더하기`;
  $('#sheetOk').textContent = '더하기';
  const has = dayHas();
  const left = items.filter(it => !has.has(it.id));
  for (const it of left) {
    const li = el('li');
    const lab = el('label');
    const cb = el('input');
    cb.type = 'checkbox';
    cb.checked = st.sheetChecked.has(it.id);
    cb.addEventListener('change', () => { if (cb.checked) st.sheetChecked.add(it.id); else st.sheetChecked.delete(it.id); });
    lab.append(cb, el('span', '', it.name));
    li.append(lab);
    list.append(li);
  }
  empty.hidden = left.length > 0;
  empty.textContent = '라인업에서 더할 게 없어요. 아래 칸에 새 이름을 넣어 추가하세요.';
}

function moveLineup(i, d) {
  const arr = lineupList();
  const j = i + d;
  if (j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  save();
  renderSheet();
}
function renameLineup(it) {
  const v = prompt('새 이름', it.name);
  if (v == null) return;
  const name = v.trim().replace(/\s+/g, ' ');
  if (!name || name === it.name) return;
  if (lineupList().some(x => x !== it && x.name.toLowerCase() === name.toLowerCase())) { toast('이미 있는 이름이에요'); return; }
  it.name = name;  // 지난 기록에는 그때 이름이 그대로 남는다
  save();
  renderSheet();
}
function addToLineup(raw) {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name) return;
  const list = lineupList();
  if (st.sheet.kind === 'ex' && !routinePart(st.partId)) return;
  if (list.some(x => x.name.toLowerCase() === name.toLowerCase())) { toast('이미 라인업에 있어요'); return; }
  const item = st.sheet.kind === 'part' ? { id: uid('p'), name, exercises: [] } : { id: uid('e'), name };
  list.push(item);  // 라인업에도 넣어 두어 다음부터 계속 보이게
  if (st.sheet.mode === 'pick') st.sheetChecked.add(item.id);  // 이 날에 더할 것으로 바로 체크
  save();
  $('#sheetNewName').value = '';
  renderSheet();
  const ul = $('#sheetList');
  ul.scrollTop = ul.scrollHeight;
}
function removeFromLineup(it) {
  if (!confirm(`'${it.name}'을(를) 라인업에서 뺄까요?\n지난 기록은 그대로 남아요.`)) return;
  if (st.sheet.kind === 'part') data.routine = data.routine.filter(p => p.id !== it.id);
  else { const p = routinePart(st.partId); if (p) p.exercises = p.exercises.filter(e => e.id !== it.id); }
  save();
  renderSheet();
}

function sheetOk() {
  if (st.sheet && st.sheet.mode === 'pick') {
    const has = dayHas();
    const picked = lineupList().filter(it => st.sheetChecked.has(it.id) && !has.has(it.id));
    if (picked.length) {
      let arr = [...entries(st.date)];
      if (st.sheet.kind === 'part') {
        for (const p of picked) arr.push({ partId: p.id, partName: p.name });
      } else {
        const pname = partName(st.partId);
        arr = arr.filter(e => e.partId !== st.partId || e.exerciseId);
        for (const x of picked) arr.push({ partId: st.partId, partName: pname, exerciseId: x.id, exerciseName: x.name, sets: [] });
      }
      setEntries(st.date, arr);
      save();
    }
  }
  closeSheet();
}

// ---------------- 최고기록 ----------------
function computePr() {
  const map = new Map();  // exerciseId → { name, partId, partName, best: Map(무게 → {reps, date}) }
  for (const date of Object.keys(data.logs).sort()) {
    for (const e of data.logs[date]) {
      if (!e.exerciseId || !hasSets(e)) continue;
      let x = map.get(e.exerciseId);
      if (!x) { x = { id: e.exerciseId, best: new Map() }; map.set(e.exerciseId, x); }
      x.name = e.exerciseName; x.partId = e.partId; x.partName = e.partName;  // 가장 최근 이름
      for (const s of setsOf(e)) {
        const b = x.best.get(s.weight);
        if (!b || s.reps > b.reps) x.best.set(s.weight, { reps: s.reps, date });  // 같은 기록은 처음 세운 날만
      }
    }
  }
  return map;
}

function orderIndex() {  // 라인업 순서대로 정렬하기 위한 번호
  const pi = new Map(), ei = new Map();
  data.routine.forEach((p, i) => { pi.set(p.id, i); p.exercises.forEach((e, j) => ei.set(e.id, j)); });
  return { pi, ei };
}

function renderPr() {
  const listBox = $('#prList'), detail = $('#prDetail');
  const map = computePr();
  if (st.prEx && map.has(st.prEx)) {
    const x = map.get(st.prEx);
    listBox.hidden = true;
    detail.hidden = false;
    detail.textContent = '';
    detail.append(el('h1', 'pr-title', x.name));
    const t = el('table', 'pr-table');
    const hr = el('tr');
    hr.append(el('th', '', '무게'), el('th', '', '최고 횟수'), el('th', '', '처음 세운 날'));
    t.append(hr);
    for (const [w, b] of [...x.best].sort((a, c) => c[0] - a[0])) {
      const tr = el('tr');
      tr.append(el('td', '', `${num(w)}kg`), el('td', '', `${b.reps}회`), el('td', '', shortDate(b.date)));
      t.append(tr);
    }
    detail.append(t);
    $('#backupBox').hidden = true;
    return;
  }
  st.prEx = null;
  detail.hidden = true;
  listBox.hidden = false;
  $('#backupBox').hidden = false;
  listBox.textContent = '';
  const { pi, ei } = orderIndex();
  const groups = new Map();
  for (const x of map.values()) {
    if (!groups.has(x.partId)) groups.set(x.partId, { name: x.partName, items: [] });
    groups.get(x.partId).items.push(x);
  }
  const rank = (m, id, name) => (m.has(id) ? m.get(id) : 1e6);
  const gs = [...groups].sort((a, b) => rank(pi, a[0]) - rank(pi, b[0]) || a[1].name.localeCompare(b[1].name, 'ko'));
  if (!gs.length) listBox.append(el('p', 'empty-note', '아직 기록이 없어요'));
  for (const [, g] of gs) {
    const box = el('div', 'pr-group');
    box.append(el('h2', '', g.name));
    g.items.sort((a, b) => rank(ei, a.id) - rank(ei, b.id) || a.name.localeCompare(b.name, 'ko'));
    for (const x of g.items) {
      const maxW = Math.max(...x.best.keys());
      const row = el('div', 'row');
      const right = maxW > 0 ? `${num(maxW)}kg` : `맨몸 ${x.best.get(0).reps}회`;
      row.append(el('span', 'name', x.name), el('span', 'sum', right));
      row.addEventListener('click', () => { st.prEx = x.id; renderPr(); window.scrollTo(0, 0); });
      box.append(row);
    }
    listBox.append(box);
  }
  renderLastExport();
  renderAppVersion();
}

// ---------------- 내보내기/가져오기 ----------------
function renderLastExport() {
  const last = localStorage.getItem(KEY_EXPORT);
  const p = $('#lastExport');
  if (!last) { p.textContent = '아직 내보낸 적이 없어요. 기록은 이 폰에만 있으니 일주일에 한 번 내보내 두세요.'; return; }
  const n = daysBetween(last, todayKey());
  p.textContent = `마지막 내보내기: ${shortDate(last)} (${n === 0 ? '오늘' : `${n}일 전`})`;
}

function exportData() {
  const name = `workout-log-${todayKey()}.json`;
  const body = JSON.stringify({ app: 'workoutlog', version: 1, exportedAt: new Date().toISOString(), data });
  const file = new File([body], name, { type: 'application/json' });
  const done = () => { localStorage.setItem(KEY_EXPORT, todayKey()); renderLastExport(); };
  // 아이폰: 공유 시트 → "파일에 저장"으로 iCloud Drive에 둘 수 있다
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: name })
      .then(done)
      .catch(err => { if (err && err.name !== 'AbortError') toast(`내보내지 못했습니다: ${err.message}`); });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  done();
}

async function importData(file) {
  let obj;
  try { obj = JSON.parse(await file.text()); } catch { alert('JSON 파일을 읽지 못했습니다.'); return; }
  const src = obj && obj.data && obj.data.logs ? obj.data : obj;
  if (!src || !Array.isArray(src.routine) || typeof src.logs !== 'object') { alert('운동 기록 백업 파일이 아닙니다.'); return; }
  const next = normalize(src);
  if (next.ver < DATA_VER) migrate(next);  // 예전 버전에서 내보낸 파일
  const n = Object.keys(next.logs).length, cur = Object.keys(data.logs).length;
  if (!confirm(`지금 기록을 이 파일로 덮어쓸까요?\n파일: 기록 ${n}일 / 지금: 기록 ${cur}일\n덮어쓰면 되돌릴 수 없어요.`)) return;
  data = next;
  save();
  toast('가져왔습니다');
  st.prEx = null;
  go('home');
}

// ---------------- 볼륨 달력 ----------------
function calPartList() {
  const m = new Map();
  for (const p of data.routine) m.set(p.id, p.name);
  for (const date of Object.keys(data.logs).sort()) for (const e of data.logs[date]) if (!m.has(e.partId) || !routinePart(e.partId)) m.set(e.partId, e.partName);
  return [...m].map(([id, name]) => ({ id, name }));
}

function openCal() {
  const [y, m] = ymd(st.date);
  st.calY = y; st.calM = m;
  st.calOff = new Set();  // 열 때마다 전부 체크
  go('cal');
}

function renderCal() {
  $('#calTitle').textContent = `${st.calY}년 ${st.calM}월`;
  const chips = $('#calParts');
  chips.textContent = '';
  for (const p of calPartList()) {
    const lab = el('label');
    const cb = el('input');
    cb.type = 'checkbox';
    cb.checked = !st.calOff.has(p.id);
    cb.addEventListener('change', () => { if (cb.checked) st.calOff.delete(p.id); else st.calOff.add(p.id); renderCalGrid(); });
    lab.append(cb, el('span', '', p.name));
    chips.append(lab);
  }
  renderCalGrid();
}

function renderCalGrid() {
  const grid = $('#calGrid');
  grid.textContent = '';
  const y = st.calY, m = st.calM;
  const first = weekday(keyOf(y, m, 1));
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = todayKey();
  const allOn = st.calOff.size === 0;
  for (let i = 0; i < first; i++) grid.append(el('div', 'cal-cell blank'));
  for (let d = 1; d <= days; d++) {
    const key = keyOf(y, m, d);
    const cell = el('div', 'cal-cell' + (key === today ? ' today' : '') + (key === st.date ? ' sel' : ''));
    cell.append(el('span', 'd', String(d)));
    const sets = entries(key).filter(e => !st.calOff.has(e.partId)).flatMap(setsOf);
    const { v, r } = volOf(sets);
    if (v > 0) cell.append(el('span', 'v', kgK(v)));
    if (r > 0) cell.append(el('span', 'r', `${r}개`));
    if (allOn) {
      const f = dayFlags(key);
      if (f.cardio || f.rest) {
        const ic = el('span', 'ic');
        if (f.rest) ic.insertAdjacentHTML('beforeend', ICON_REST);
        if (f.cardio) ic.insertAdjacentHTML('beforeend', ICON_RUN);
        cell.append(ic);
      } else if (!dayHasWeight(key) && key <= today) cell.append(el('span', 'none', '-'));
    }
    cell.addEventListener('click', () => { st.date = key; go('home'); });
    grid.append(cell);
  }
}

function moveMonth(delta) {
  let m = st.calM + delta, y = st.calY;
  if (m < 1) { m = 12; y--; } else if (m > 12) { m = 1; y++; }
  st.calY = y; st.calM = m;
  renderCalGrid();
  $('#calTitle').textContent = `${y}년 ${m}월`;
}

$('#chkCardio').innerHTML = ICON_RUN;
$('#chkRest').innerHTML = ICON_REST;

// ---------------- 이벤트 ----------------
$('#tbPart').addEventListener('click', goBack);
$('#tbCal').addEventListener('click', () => (st.screen === 'cal' ? go('home') : openCal()));
$('#tbPr').addEventListener('click', () => { st.prEx = null; go(st.screen === 'pr' ? 'home' : 'pr'); });
$('#datePicker').addEventListener('change', e => {
  if (!e.target.value) { e.target.value = st.date; return; }
  st.date = e.target.value;
  go('home');
});
$('#tbDate').addEventListener('click', toggleDateMenu);
$('#dateMenuBtn').addEventListener('click', dateMenuAction);
document.addEventListener('pointerdown', e => {  // 바깥을 누르면 날짜 창 닫기
  if (!$('#dateMenu').hidden && !e.target.closest('#dateMenu, #tbDate')) closeDateMenu();
});
$('#homeAdd').addEventListener('click', () => openSheet('part', 'pick'));
$('#partAdd').addEventListener('click', () => openSheet('ex', 'pick'));
$('#homeEdit').addEventListener('click', () => openSheet('part', 'edit'));
$('#partEdit').addEventListener('click', () => openSheet('ex', 'edit'));
$('#chkCardio').addEventListener('click', () => { setFlag(st.date, 'cardio', !dayFlags(st.date).cardio); save(); renderHome(); });
$('#chkRest').addEventListener('click', () => {
  if (dayHasWeight(st.date)) return;
  setFlag(st.date, 'rest', !dayFlags(st.date).rest);
  save();
  renderHome();
});
$('#setAdd').addEventListener('click', () => { const row = addSetRow(); row.querySelector('.w').focus(); });
$('#exSave').addEventListener('click', saveEx);
$('#sheetBack').addEventListener('click', closeSheet);
$('#sheetOk').addEventListener('click', sheetOk);
$('#sheetClose').addEventListener('click', closeSheet);
$('#sheetNewForm').addEventListener('submit', e => { e.preventDefault(); addToLineup($('#sheetNewName').value); });
$('#calPrev').addEventListener('click', () => moveMonth(-1));
$('#calNext').addEventListener('click', () => moveMonth(1));
$('#exportBtn').addEventListener('click', exportData);
$('#importFile').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (f) importData(f);
});

// 자정을 넘겨 다시 열었을 때, 오늘을 보고 있었다면 새 날짜로
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const t = todayKey();
  if (t === st.lastToday) return;
  const wasToday = st.date === st.lastToday;
  st.lastToday = t;
  if (wasToday && st.screen === 'home') st.date = t;
  render();  // 어제가 '지난 날'이 되면서 저절로 저장된 모습으로 바뀌므로 다시 그림
});

// ---------------- 새 버전 받기 ----------------
// 앱을 열면 저장해 둔 옛 버전이 먼저 뜨고, 그 사이 새 버전을 받는다. 다 받으면 바로 새로고침해서 바꾼다.
// 단, 타이머가 켜져 있거나 세트를 입력 중이거나 목록 수정 창이 열려 있으면 기다렸다가 바꾼다.
// (기록은 폰 저장 공간에 따로 있어서 새로고침해도 그대로다)
const KEY_UPDATED = 'workoutlog.updated';
let updateReady = false;
function safeToReload() {
  const timerOn = window.restTimer && window.restTimer.tm.on;
  return !timerOn && st.screen !== 'ex' && !st.sheet && $('#dateMenu').hidden;
}
function applyUpdate() {
  if (!updateReady || !safeToReload()) return;
  updateReady = false;
  sessionStorage.setItem(KEY_UPDATED, '1');
  location.reload();
}
window.applyUpdate = applyUpdate;  // 타이머를 끌 때도 부른다 (timer.js)
async function appVersion() {
  try {
    const keys = await caches.keys();
    const v = keys.map(k => /^workoutlog-v(\d+)$/.exec(k)).filter(Boolean).map(x => Number(x[1]));
    return v.length ? `v${Math.max(...v)}` : '';
  } catch (e) { return ''; }
}
async function renderAppVersion() {
  const v = await appVersion();
  $('#appVer').textContent = v ? `앱 버전 ${v}` : '';
}
if ('serviceWorker' in navigator) {
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; }  // 처음 설치될 때는 바꿀 게 없음
    updateReady = true;
    applyUpdate();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then(reg => {
      // 아이폰은 홈 화면 앱을 완전히 끄지 않는 일이 많아서, 다시 볼 때마다 새 버전이 있는지 확인한다
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        reg.update().catch(() => {});
        applyUpdate();
      });
    }).catch(() => {});
  });
}
if (sessionStorage.getItem(KEY_UPDATED)) {
  sessionStorage.removeItem(KEY_UPDATED);
  appVersion().then(v => toast(`새 버전${v ? ` (${v})` : ''}으로 바꿨어요. 기록은 그대로예요.`, 3000));
}

go('home');
