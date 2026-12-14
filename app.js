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

function seedRoutine() {  // 처음 켰을 때만 넣는 기본 라인업 (× 로 뺄 수 있음)
  const parts = [
    ['가슴', ['벤치프레스', '인클라인 벤치프레스', '딥스']],
    ['등', ['턱걸이', '랫풀다운', '바벨로우']],
    ['하체', ['스쿼트', '레그프레스', '루마니안 데드리프트']],
    ['어깨', ['오버헤드프레스', '사이드 레터럴 레이즈']],
    ['팔', ['바벨컬', '케이블 푸시다운']],
  ];
  return parts.map(([name, exs]) => ({ id: uid('p'), name, exercises: exs.map(n => ({ id: uid('e'), name: n })) }));
}

function normalize(d) {
  const out = { routine: [], logs: {}, days: {} };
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
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && f && (f.cardio || f.rest)) out.days[k] = { cardio: !!f.cardio, rest: !!f.rest };
    }
  }
  return out;
}

function load() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return { routine: seedRoutine(), logs: {}, days: {} };
  try {
    return normalize(JSON.parse(raw));
  } catch {
    localStorage.setItem(`${KEY}.broken.${Date.now()}`, raw);  // 읽지 못한 원본은 따로 보관
    setTimeout(() => alert('저장된 기록을 읽지 못했습니다. 원본은 따로 보관해 두었고, 빈 상태로 시작합니다. 백업 파일이 있으면 "기록 가져오기"로 되살리세요.'), 300);
    return { routine: seedRoutine(), logs: {}, days: {} };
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
if (!localStorage.getItem(KEY)) save();

// ---------------- 기록 다루기 ----------------
const entries = date => data.logs[date] || [];
const setsOf = e => (Array.isArray(e.sets) ? e.sets : []);
const hasSets = e => setsOf(e).length > 0;
function setEntries(date, arr) { if (arr.length) data.logs[date] = arr; else delete data.logs[date]; }
function dayParts(date) {  // 그날 고른 부위 (처음 넣은 순서)
  const seen = new Map();
  for (const e of entries(date)) if (!seen.has(e.partId)) seen.set(e.partId, e.partName);
  return [...seen].map(([id, name]) => ({ id, name }));
}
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
function setFlag(date, k, val) {
  const f = dayFlags(date);
  f[k] = val;
  if (!f.cardio && !f.rest) delete data.days[date]; else data.days[date] = f;
}

const routinePart = id => data.routine.find(p => p.id === id);
function partName(id) {
  const e = entries(st.date).find(x => x.partId === id);
  if (e && e.partName) return e.partName;
  const p = routinePart(id);
  return p ? p.name : '';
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
  sheet: null,          // 'part' | 'ex'
  sheetChecked: new Set(),
};

const SCREENS = { home: '#scrHome', part: '#scrPart', ex: '#scrEx', pr: '#scrPr', cal: '#scrCal' };
function go(screen) {
  st.screen = screen;
  for (const [k, sel] of Object.entries(SCREENS)) $(sel).hidden = k !== screen;
  render();
  window.scrollTo(0, 0);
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

// 길게 누르기 (0.55초). 짧게 누르면 onTap.
function pressable(node, onLong, onTap) {
  let timer = null, sx = 0, sy = 0, fired = false;
  const cancel = () => { if (timer) clearTimeout(timer); timer = null; node.classList.remove('pressing'); };
  node.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    fired = false; sx = e.clientX; sy = e.clientY;
    node.classList.add('pressing');
    timer = setTimeout(() => {
      timer = null; fired = true; node.classList.remove('pressing');
      if (navigator.vibrate) navigator.vibrate(20);
      onLong();
    }, 550);
  });
  node.addEventListener('pointermove', e => { if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 10) cancel(); });
  node.addEventListener('pointerup', cancel);
  node.addEventListener('pointercancel', cancel);
  node.addEventListener('pointerleave', cancel);
  node.addEventListener('contextmenu', e => e.preventDefault());
  node.addEventListener('click', e => {
    if (fired) { fired = false; e.preventDefault(); return; }
    if (onTap) onTap(e);
  });
}

const PENCIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/></svg>';
// 유산소·휴식 아이콘 (비상구 그림 같은 단색 픽토그램, 색은 글자색을 따라감)
const ICON_RUN = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="15.2" cy="3.9" r="2.3" fill="currentColor" stroke="none"/><path d="M13.6 8.2 10.9 13.6"/><path d="M13.4 8.6 16.3 10.6 18.6 9"/><path d="M13.2 8.4 9.8 9.4 7.8 11.8"/><path d="M10.9 13.6 14.4 15.6 13.6 20.3"/><path d="M10.9 13.6 9.4 17.4 5.2 18.2"/></svg>';
// 휴식: 팔 근육 + 오른쪽 아래 X 표시. --chk-bg(놓인 곳의 바탕색)로 테두리와 X를 그려 겹친 부분이 깔끔하게 보이게
const ICON_REST = '<svg viewBox="0 0 24 24" aria-hidden="true"><g transform="translate(-1.2 -1.6) scale(.86)"><path fill="currentColor" d="M2.5 21V16C2.5 12.3 5.3 9.7 8.7 9.7C10.9 9.7 12.4 10.9 13.2 12.7L13.5 9.5C12.3 8.7 11.9 7.1 12.6 5.7C13.5 3.9 15.8 3.3 17.7 4.1C19.7 5 20.6 7 20.2 9.1L19.5 17.4C19.3 19.5 17.6 21 15.4 21Z"/><path d="M6.6 14.2C7.6 13.3 9 13.1 10.2 13.6" fill="none" stroke="var(--chk-bg)" stroke-width="1.5" stroke-linecap="round"/></g><circle cx="18" cy="18" r="5.6" fill="currentColor" stroke="var(--chk-bg)" stroke-width="2"/><path d="M15.9 15.9 20.1 20.1M20.1 15.9 15.9 20.1" stroke="var(--chk-bg)" stroke-width="1.9" stroke-linecap="round"/></svg>';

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

// ---------------- 첫 화면 (오늘 부위) ----------------
function renderHome() {
  const list = $('#homeList');
  list.textContent = '';
  for (const p of dayParts(st.date)) {
    const exs = partExEntries(st.date, p.id);
    if (exs.some(hasSets)) {
      // 기록이 있는 부위: 카드를 펼쳐 운동별 세트와 볼륨
      const card = el('div', 'card');
      const head = el('div', 'card-head');
      head.append(el('span', 'name', p.name));
      const pv = volOf(exs.flatMap(setsOf)).v;  // 부위 볼륨: 맨몸(무게 0)은 더하지 않음
      if (pv > 0) head.append(el('span', 'vol', `${num(Math.round(pv))}kg`));
      pressable(head, () => removePart(p.id), () => openPart(p.id));
      card.append(head);
      const ordered = [...exs.filter(hasSets), ...exs.filter(e => !hasSets(e))];
      for (const e of ordered) {
        const line = el('div', 'ex-line' + (hasSets(e) ? '' : ' empty'));
        const main = el('div', 'ex-main');
        const title = el('div', 'ex-title');
        title.append(el('span', '', e.exerciseName), el('span', 'ex-vol', volText(volOf(setsOf(e)))));
        main.append(title);
        if (hasSets(e)) main.append(el('div', 'ex-sets', setsOf(e).map(setText).join('   ')));
        const pen = el('button', 'pencil');
        pen.type = 'button';
        pen.setAttribute('aria-label', `${e.exerciseName} 수정`);
        pen.innerHTML = PENCIL;
        pen.addEventListener('click', () => { st.partId = p.id; openEx(e.exerciseId); });
        line.append(main, pen);
        card.append(line);
      }
      card.append(el('div', 'card-pad'));
      list.append(card);
    } else {
      // 골랐지만 아직 기록이 없는 부위: 한 줄
      const row = el('div', 'row');
      row.append(el('span', 'name', p.name), el('span', 'sum', exs.map(e => e.exerciseName).join(', ')));
      pressable(row, () => removePart(p.id), () => openPart(p.id));
      list.append(row);
    }
  }
  const f = dayFlags(st.date);
  const weight = dayHasWeight(st.date);
  $('#homeAdd').disabled = f.rest;
  $('#chkCardio').setAttribute('aria-pressed', String(f.cardio));
  $('#chkRest').setAttribute('aria-pressed', String(f.rest));
  $('#chkRest').disabled = weight;
}

function openPart(id) { st.partId = id; go('part'); }

function removePart(id) {
  const arr = entries(st.date);
  if (arr.some(e => e.partId === id && hasSets(e)) && !confirm('기록도 같이 삭제할까요?')) return;
  setEntries(st.date, arr.filter(e => e.partId !== id));
  save();
  render();
}

// ---------------- 부위 화면 (오늘 운동) ----------------
function renderPart() {
  const list = $('#partList');
  list.textContent = '';
  for (const e of partExEntries(st.date, st.partId)) {
    const row = el('div', 'row');
    row.append(el('span', 'name', e.exerciseName), el('span', 'sum', setsOf(e).map(setText).join('  ')));
    pressable(row, () => removeEx(e.exerciseId), () => openEx(e.exerciseId));
    list.append(row);
  }
}

function removeEx(exId) {
  const arr = [...entries(st.date)];
  const i = arr.findIndex(e => e.partId === st.partId && e.exerciseId === exId);
  if (i < 0) return;
  if (hasSets(arr[i]) && !confirm('기록도 같이 삭제할까요?')) return;
  const [gone] = arr.splice(i, 1);
  // 부위의 마지막 운동을 빼도 부위는 오늘 목록에 남긴다
  if (!arr.some(e => e.partId === st.partId)) arr.splice(i, 0, { partId: gone.partId, partName: gone.partName });
  setEntries(st.date, arr);
  save();
  render();
}

// ---------------- 운동 화면 (세트 입력) ----------------
function exEntry() { return entries(st.date).find(e => e.partId === st.partId && e.exerciseId === st.exId); }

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

function renderEx() {
  const e = exEntry();
  $('#exName').textContent = e ? e.exerciseName : '';
}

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
  const arr = [...entries(st.date)];
  let e = arr.find(x => x.partId === st.partId && x.exerciseId === st.exId);
  if (!e) return go('home');
  e.sets = sets;
  setEntries(st.date, arr);
  if (sets.length) setFlag(st.date, 'rest', false);  // 웨이트 기록이 생기면 휴식은 해제
  save();
  go('home');
}

// ---------------- 라인업 창 ----------------
function openSheet(kind) {
  st.sheet = kind;
  st.sheetChecked = new Set();
  $('#sheetNewForm').hidden = true;
  $('#sheetNewName').value = '';
  $('#sheetBack').hidden = false;
  $('#sheet').hidden = false;
  renderSheet();
}
function closeSheet() { st.sheet = null; $('#sheetBack').hidden = true; $('#sheet').hidden = true; }

function sheetItems() {
  if (st.sheet === 'part') return data.routine;
  const p = routinePart(st.partId);
  return p ? p.exercises : [];
}
function sheetPresent() {
  if (st.sheet === 'part') return new Set(dayParts(st.date).map(p => p.id));
  return new Set(partExEntries(st.date, st.partId).map(e => e.exerciseId));
}

function renderSheet() {
  const isPart = st.sheet === 'part';
  $('#sheetTitle').textContent = isPart ? '부위' : `${partName(st.partId)} 운동`;
  $('#sheetNewName').placeholder = isPart ? '새 부위 이름 (예: 복근)' : '새 운동 이름';
  const list = $('#sheetList');
  list.textContent = '';
  const present = sheetPresent();
  const items = sheetItems();
  for (const it of items) {
    const li = el('li');
    const lab = el('label');
    const cb = el('input');
    cb.type = 'checkbox';
    if (present.has(it.id)) { cb.checked = true; cb.disabled = true; } else cb.checked = st.sheetChecked.has(it.id);
    cb.addEventListener('change', () => { if (cb.checked) st.sheetChecked.add(it.id); else st.sheetChecked.delete(it.id); });
    lab.append(cb, el('span', '', it.name));
    if (present.has(it.id)) lab.append(el('span', 'already', '오늘 있음'));
    const x = el('button', 'x', '×');
    x.type = 'button';
    x.setAttribute('aria-label', `${it.name} 라인업에서 빼기`);
    x.addEventListener('click', () => removeFromLineup(it));
    li.append(lab, x);
    list.append(li);
  }
  const empty = $('#sheetEmpty');
  empty.hidden = items.length > 0;
  empty.textContent = '라인업이 비어 있어요. 오른쪽 위 +로 추가하세요.';
}

function addToLineup(name) {
  name = name.trim().replace(/\s+/g, ' ');
  if (!name) return;
  const isPart = st.sheet === 'part';
  let list;
  if (isPart) list = data.routine;
  else {
    let p = routinePart(st.partId);
    if (!p) { p = { id: st.partId, name: partName(st.partId), exercises: [] }; data.routine.push(p); }  // 라인업에서 빠졌던 부위면 다시 넣음
    list = p.exercises;
  }
  if (list.some(x => x.name.toLowerCase() === name.toLowerCase())) { toast('이미 라인업에 있어요'); return; }
  const item = isPart ? { id: uid('p'), name, exercises: [] } : { id: uid('e'), name };
  list.push(item);
  st.sheetChecked.add(item.id);  // 새로 넣은 건 바로 체크해 둠
  save();
  $('#sheetNewName').value = '';
  $('#sheetNewForm').hidden = true;
  renderSheet();
}

function removeFromLineup(it) {
  if (!confirm(`'${it.name}'을(를) 라인업에서 뺄까요?\n지난 기록은 그대로 남아요.`)) return;
  if (st.sheet === 'part') data.routine = data.routine.filter(p => p.id !== it.id);
  else { const p = routinePart(st.partId); if (p) p.exercises = p.exercises.filter(e => e.id !== it.id); }
  st.sheetChecked.delete(it.id);
  save();
  renderSheet();
}

function sheetOk() {
  const picked = sheetItems().filter(it => st.sheetChecked.has(it.id) && !sheetPresent().has(it.id));
  if (picked.length) {
    const arr = [...entries(st.date)];
    if (st.sheet === 'part') {
      for (const p of picked) arr.push({ partId: p.id, partName: p.name });
    } else {
      const pname = partName(st.partId);
      const add = picked.map(x => ({ partId: st.partId, partName: pname, exerciseId: x.id, exerciseName: x.name, sets: [] }));
      const only = arr.findIndex(e => e.partId === st.partId && !e.exerciseId);
      if (only >= 0) arr.splice(only, 1, ...add);  // 부위만 있던 자리를 운동으로 바꿈
      else {
        let last = -1;
        arr.forEach((e, i) => { if (e.partId === st.partId) last = i; });
        arr.splice(last + 1, 0, ...add);
      }
    }
    setEntries(st.date, arr);
    save();
  }
  closeSheet();
  render();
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
$('#homeAdd').addEventListener('click', () => openSheet('part'));
$('#partAdd').addEventListener('click', () => openSheet('ex'));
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
$('#sheetNew').addEventListener('click', () => {
  const f = $('#sheetNewForm');
  f.hidden = !f.hidden;
  if (!f.hidden) $('#sheetNewName').focus();
});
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
  if (wasToday && st.screen === 'home') { st.date = t; render(); }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

go('home');
