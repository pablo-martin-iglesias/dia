(() => {
'use strict';

/* ───────── utilidades ───────── */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const toMin = hm => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + (m || 0); };
const toHM = m => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
const today = () => ymd(new Date());
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const fmtDay = (s, opt) => parseYmd(s).toLocaleDateString('es-ES', opt);
const dur = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + pad(m % 60) : ''}`;
const durHTML = m => m < 60
  ? `${m}<small>min</small>`
  : `${Math.floor(m / 60)}<small>h</small> ${pad(m % 60)}<small>min</small>`;

const COLORS = { coral: '#ff6b5e', ambar: '#ffb547', lima: '#c6f24e', menta: '#4fe0b0', cielo: '#5cb8ff', violeta: '#a58bff', rosa: '#ff7ac3', arena: '#f0e4c8' };
const KEYS = Object.keys(COLORS);
const ALIAS = { rojo: 'coral', naranja: 'ambar', amarillo: 'ambar', verde: 'lima', azul: 'cielo', morado: 'violeta', lila: 'violeta', turquesa: 'menta', beige: 'arena', blanco: 'arena', rosado: 'rosa' };
function colorOf(t) {
  if (t.cal) return COLORS.cielo;
  const c = String(t.color || '').trim().toLowerCase();
  if (COLORS[c]) return COLORS[c];
  if (COLORS[ALIAS[c]]) return COLORS[ALIAS[c]];
  if (/^#[0-9a-f]{6}$/.test(c)) return c;
  let h = 0; for (const ch of String(t.titulo || t.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[KEYS[h % KEYS.length]];
}

/* ───────── estado ───────── */
const KEY = 'dia.v1';
const DEMO = new URLSearchParams(location.search).has('demo');
const blank = () => ({
  tasks: [], events: [], sessions: [], outbox: [], orders: [],
  timer: { phase: 'focus', focusMin: 25, total: 1500, remaining: 1500, endsAt: null, startedAt: null, taskId: null, cycle: 0 },
  cfg: { url: '', token: '', last: 0, err: '' },
});
function demoState() {
  const s = blank(), d = today(), t = (titulo, a, b, color, hecha) => ({ id: uid(), titulo, fecha: d, inicio: a, fin: b, color, hecha: !!hecha });
  s.tasks = [t('Gimnasio', '07:30', '08:30', 'lima', true), t('Revisar leads LinkedIn', '09:00', '10:30', 'cielo'), t('Llamada Marta', '11:00', '11:45', 'coral'),
    t('Propuesta Juan', '13:00', '14:30', 'violeta'), t('Comer', '14:30', '15:15', 'arena'), t('Contenido Instagram', '17:00', '18:00', 'rosa'), t('Estudiar', '20:30', '21:30', 'ambar')];
  const st = Date.now() - 3600e3;
  s.sessions = [{ id: uid(), date: d, start: st - 5400e3, min: 25, taskId: null, title: 'Revisar leads LinkedIn' }, { id: uid(), date: d, start: st - 2700e3, min: 25, taskId: null, title: '' }, { id: uid(), date: addDays(d, -1), start: st - 86400e3, min: 50, taskId: null, title: '' }, { id: uid(), date: addDays(d, -2), start: st - 172800e3, min: 75, taskId: null, title: '' }];
  return s;
}
let S;
try { S = DEMO ? demoState() : Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { S = blank(); }
S.cfg = Object.assign(blank().cfg, S.cfg); S.timer = Object.assign(blank().timer, S.timer);
const ui = { view: 'hoy', day: today(), statDay: today(), statMode: 'dia', color: 'cielo' };
const save = () => { if (!DEMO) try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const changed = () => { save(); render(); scheduleSync(); };

/* ───────── tareas ───────── */
function addTask(t) { S.tasks.push(t); S.outbox.push({ t: 'task', task: t }); changed(); }
function updateTask(id, patch) { const t = S.tasks.find(x => x.id === id); if (!t) return; Object.assign(t, patch); S.outbox.push({ t: 'task', task: t }); changed(); }
function delTask(id) { S.tasks = S.tasks.filter(x => x.id !== id); S.outbox.push({ t: 'del', id }); changed(); }
// Las reuniones del Google Calendar (las trae el script) salen en el día como bloques de solo lectura
const dayTasks = d => S.tasks.concat(S.events || []).filter(t => t.fecha === d).sort((a, b) => toMin(a.inicio) - toMin(b.inicio));

/* ───────── vista Hoy ───────── */
const HOUR = 124;
function renderHoy() {
  const d = ui.day, isToday = d === today(), tasks = dayTasks(d);
  $('#hoyTitulo').textContent = isToday ? 'Hoy' : d === addDays(today(), 1) ? 'Mañana' : d === addDays(today(), -1) ? 'Ayer' : fmtDay(d, { weekday: 'long' });
  $('#hoyFecha').textContent = fmtDay(d, { weekday: 'long', day: 'numeric', month: 'long' });
  const el = $('#timeline');
  const mins = tasks.flatMap(t => [toMin(t.inicio), toMin(t.fin)]);
  const h0 = Math.max(0, Math.min(6, Math.floor(Math.min(...mins, 6 * 60) / 60)));
  const h1 = Math.min(24, Math.max(23, Math.ceil(Math.max(...mins, 0) / 60)) + 1);
  const y = m => (m - h0 * 60) / 60 * HOUR;
  el.style.height = (h1 - h0) * HOUR + 'px';
  let html = '';
  for (let h = h0; h <= h1; h++) html += `<div class="hour-row" style="top:${(h - h0) * HOUR}px"><span>${pad(h % 24)}:00</span></div>`;
  if (!tasks.length) html += `<div class="blocks" style="top:${y(8 * 60)}px"><p class="empty">Día libre. Dile a Illo qué toca y aparecerá aquí.</p></div>`;

  // columnas para tareas solapadas
  const cols = []; let clusterEnd = -1, cluster = [];
  const flush = () => { const n = Math.max(1, ...cluster.map(c => c.col + 1)); cluster.forEach(c => c.n = n); cluster = []; };
  const placed = tasks.map(t => ({ t, a: toMin(t.inicio), b: Math.max(toMin(t.fin), toMin(t.inicio) + 15) }));
  placed.forEach(p => {
    if (p.a >= clusterEnd) { flush(); cols.length = 0; clusterEnd = -1; }
    let c = cols.findIndex(end => end <= p.a); if (c < 0) { c = cols.length; cols.push(0); }
    cols[c] = p.b; p.col = c; cluster.push(p); clusterEnd = Math.max(clusterEnd, p.b);
  });
  flush();
  html += '<div class="blocks">';
  for (const p of placed) {
    const top = y(p.a), h = Math.max(40, (p.b - p.a) / 60 * HOUR - 4), short = h < 70;
    const w = 100 / p.n;
    html += `<button class="block${short ? ' short' : ''}${p.t.hecha ? ' done' : ''}${p.t.cal ? ' cal' : ''}" data-id="${esc(p.t.id)}" style="--c:${colorOf(p.t)};top:${top + 2}px;height:${h}px;left:calc(${p.col * w}% + ${p.col ? 4 : 0}px);width:calc(${w}% - ${p.n > 1 ? 4 : 0}px)"><b>${esc(p.t.titulo)}</b><small>${p.t.inicio}–${p.t.fin}${short ? '' : ' · ' + dur(p.b - p.a)}</small></button>`;
  }
  // huecos libres entre tareas
  let maxEnd = placed.length ? placed[0].b : 0;
  for (let i = 1; i < placed.length; i++) {
    const gap = placed[i].a - maxEnd;
    if (gap >= 30) html += `<div class="gap-label" style="top:${y(maxEnd)}px;height:${gap / 60 * HOUR}px">libre · ${dur(gap)}</div>`;
    maxEnd = Math.max(maxEnd, placed[i].b);
  }
  html += '</div>';
  if (isToday) { const n = new Date(), m = n.getHours() * 60 + n.getMinutes(); if (m >= h0 * 60 && m <= h1 * 60) html += `<div class="now" style="top:${y(m)}px"><span>${toHM(m)}</span></div>`; }
  el.innerHTML = html;
}
function scrollToNow(force) {
  if (ui.view !== 'hoy') return;
  const now = $('.now'), first = $('.block');
  const target = now || first; if (!target) { scrollTo(0, 0); return; }
  const top = target.getBoundingClientRect().top + scrollY;
  scrollTo({ top: Math.max(0, top - innerHeight * 0.32), behavior: force ? 'auto' : 'smooth' });
}

/* ───────── hoja de acciones ───────── */
function openSheet(html) { $('#sheetBody').innerHTML = html; $('#sheet').hidden = false; }
function closeSheet() { $('#sheet').hidden = true; }
function taskSheet(id) {
  const ev = (S.events || []).find(x => x.id === id);
  if (ev) return openSheet(`<h3>${esc(ev.titulo)}</h3><p>${fmtDay(ev.fecha, { weekday: 'long', day: 'numeric', month: 'long' })} · ${ev.inicio}–${ev.fin}</p><p class="sub">Del calendario${ev.calendario ? ' «' + esc(ev.calendario) + '»' : ''}. Se cambia en Google Calendar.</p>${ev.enlace ? `<a class="btn primary" href="${esc(ev.enlace)}" target="_blank" rel="noreferrer">Entrar a la reunión</a>` : ''}<button class="btn" data-act="focus" data-id="${esc(id)}">Empezar focus</button>`);
  const t = S.tasks.find(x => x.id === id); if (!t) return;
  openSheet(`<h3>${esc(t.titulo)}</h3><p>${fmtDay(t.fecha, { weekday: 'long', day: 'numeric', month: 'long' })} · ${t.inicio}–${t.fin}</p>
    <button class="btn primary" data-act="focus" data-id="${esc(id)}">Empezar focus</button>
    <button class="btn" data-act="done" data-id="${esc(id)}">${t.hecha ? 'Marcar como pendiente' : 'Marcar como hecha'}</button>
    <button class="btn danger" data-act="del" data-id="${esc(id)}">Borrar</button>`);
}
function chooseTaskSheet() {
  const list = dayTasks(today());
  openSheet(`<h3>Tarea del focus</h3><p>Se apunta en el registro de hoy</p>
    <button class="btn" data-act="pick" data-id="">Sin tarea</button>
    ${list.map(t => `<button class="btn" data-act="pick" data-id="${esc(t.id)}">${esc(t.titulo)}</button>`).join('')}`);
}
$('#sheet').addEventListener('click', e => {
  if (e.target.matches('[data-close-sheet]')) return closeSheet();
  const b = e.target.closest('[data-act]'); if (!b) return;
  const id = b.dataset.id, a = b.dataset.act;
  closeSheet();
  if (a === 'done') { const t = S.tasks.find(x => x.id === id); updateTask(id, { hecha: !t.hecha }); }
  if (a === 'del') delTask(id);
  if (a === 'focus') { S.timer.taskId = id; go('focus'); timerReset(); timerStart(); }
  if (a === 'pick') { S.timer.taskId = id || null; changed(); }
});
$('#timeline').addEventListener('click', e => { const b = e.target.closest('.block'); if (b) taskSheet(b.dataset.id); });

/* ───────── vista Tareas ───────── */
function renderTareas() {
  const t0 = today();
  const list = S.tasks.filter(t => t.fecha >= t0).sort((a, b) => a.fecha.localeCompare(b.fecha) || toMin(a.inicio) - toMin(b.inicio));
  const groups = {}; list.forEach(t => (groups[t.fecha] ||= []).push(t));
  const html = Object.keys(groups).map(f => `<div class="day-group"><h2>${f === t0 ? 'Hoy' : fmtDay(f, { weekday: 'long', day: 'numeric', month: 'short' })}</h2>${groups[f].map(t =>
    `<button class="task-row${t.hecha ? ' done' : ''}" style="--c:${colorOf(t)};width:100%;text-align:left" data-id="${esc(t.id)}"><i></i><span class="t"><b>${esc(t.titulo)}</b><small>${t.inicio}–${t.fin} · ${dur(toMin(t.fin) - toMin(t.inicio))}</small></span></button>`).join('')}</div>`).join('');
  $('#taskList').innerHTML = html || '<p class="empty">Nada pendiente. Añade algo arriba o díselo a Illo.</p>';
}
$('#taskList').addEventListener('click', e => { const b = e.target.closest('.task-row'); if (b) taskSheet(b.dataset.id); });
$('#fColores').innerHTML = KEYS.map(k => `<button type="button" class="swatch" role="radio" aria-label="${k}" aria-checked="false" data-k="${k}" style="--c:${COLORS[k]}"></button>`).join('');
function pickColor(k) { ui.color = k; $$('.swatch').forEach(s => s.setAttribute('aria-checked', s.dataset.k === k)); }
$('#fColores').addEventListener('click', e => { const s = e.target.closest('.swatch'); if (s) pickColor(s.dataset.k); });
function formDefaults() {
  const n = new Date(); let m = Math.ceil((n.getHours() * 60 + n.getMinutes() + 1) / 30) * 30; if (m > 23 * 60) m = 9 * 60;
  $('#fFecha').value = ui.day; $('#fInicio').value = toHM(m); $('#fFin').value = toHM(m + 60);
  pickColor(KEYS[S.tasks.length % KEYS.length]);
}
$('#taskForm').addEventListener('submit', e => {
  e.preventDefault();
  const a = $('#fInicio').value, b = $('#fFin').value;
  if (toMin(b) <= toMin(a)) { $('#fFin').setCustomValidity('El fin debe ser después del inicio'); $('#fFin').reportValidity(); return; }
  addTask({ id: uid(), titulo: $('#fTitulo').value.trim(), fecha: $('#fFecha').value, inicio: a, fin: b, color: ui.color, hecha: false });
  ui.day = $('#fFecha').value; $('#fTitulo').value = ''; formDefaults();
});
$('#fFin').addEventListener('input', e => e.target.setCustomValidity(''));

/* ───────── focus: temporizador ───────── */
let tick = null, wake = null;
const rem = () => S.timer.endsAt ? Math.max(0, Math.ceil((S.timer.endsAt - Date.now()) / 1000)) : S.timer.remaining;
function timerStart() {
  const T = S.timer; if (T.endsAt) return;
  T.endsAt = Date.now() + T.remaining * 1000; T.startedAt ||= Date.now();
  getWake(); save(); render(); startTick();
}
function timerPause() { const T = S.timer; T.remaining = rem(); T.endsAt = null; releaseWake(); save(); render(); }
function timerReset(phase = 'focus') {
  const T = S.timer, m = phase === 'focus' ? T.focusMin : (T.cycle % 4 === 0 && T.cycle ? 15 : 5);
  Object.assign(T, { phase, total: m * 60, remaining: m * 60, endsAt: null, startedAt: null }); releaseWake(); save(); render();
}
function logSession(min) {
  if (min < 1) return;
  const t = S.tasks.find(x => x.id === S.timer.taskId), start = S.timer.startedAt || Date.now() - min * 60e3;
  const s = { id: uid(), date: ymd(new Date(start)), start, min, taskId: t?.id || null, title: t?.titulo || '' };
  S.sessions.push(s); S.outbox.push({ t: 'focus', s });
}
function timerFinish() {
  const T = S.timer;
  if (T.phase === 'focus') { logSession(Math.round(T.total / 60)); T.cycle++; beep(); timerReset('break'); }
  else { beep(); timerReset('focus'); }
  changed();
}
function timerStop() {
  const T = S.timer;
  if (T.phase === 'focus' && T.startedAt) logSession(Math.round((T.total - rem()) / 60));
  timerReset('focus'); changed();
}
function startTick() { clearInterval(tick); tick = setInterval(() => { if (S.timer.endsAt && rem() <= 0) timerFinish(); paintTimer(); }, 250); }
async function getWake() { try { wake = await navigator.wakeLock?.request('screen'); } catch {} }
function releaseWake() { try { wake?.release(); } catch {} wake = null; }
function beep() {
  try { navigator.vibrate?.([200, 100, 200]); const c = new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.setValueAtTime(.2, c.currentTime); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + .8); o.start(); o.stop(c.currentTime + .8); } catch {}
}
function paintTimer() {
  const r = rem(); $('#timeText').textContent = `${pad(Math.floor(r / 60))}:${pad(r % 60)}`;
  document.title = S.timer.endsAt ? `${$('#timeText').textContent} · Día` : 'Día';
}
$('#tMain').addEventListener('click', () => { S.timer.endsAt ? timerPause() : timerStart(); });
$('#tStop').addEventListener('click', timerStop);
$('#taskChip').addEventListener('click', chooseTaskSheet);
$('#durChips').innerHTML = [15, 25, 45, 60].map(m => `<button class="chip" role="radio" aria-checked="false" data-m="${m}">${m}</button>`).join('');
$('#durChips').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b || S.timer.startedAt || S.timer.phase !== 'focus') return;
  S.timer.focusMin = +b.dataset.m; timerReset('focus');
});
function renderTimer() {
  const T = S.timer, running = !!T.endsAt, started = !!T.startedAt;
  $('#timer').className = 'timer' + (running ? ' running' : '') + (T.phase === 'break' ? ' pausa' : '');
  $('#focusModo').textContent = T.phase === 'break' ? (T.total >= 900 ? 'Descanso largo' : 'Descanso corto') : running ? 'Concentrado' : started ? 'En pausa' : 'Listo para empezar';
  $('#tMain').textContent = running ? 'Pausa' : started ? 'Seguir' : T.phase === 'break' ? 'Empezar descanso' : 'Empezar';
  $('#tStop').hidden = !(started || T.phase === 'break'); $('#tStop').textContent = T.phase === 'break' ? 'Saltar' : 'Terminar';
  $$('#durChips .chip').forEach(c => { c.setAttribute('aria-checked', +c.dataset.m === T.focusMin); c.disabled = started || T.phase !== 'focus'; c.style.opacity = c.disabled && +c.dataset.m !== T.focusMin ? .35 : 1; });
  const t = S.tasks.find(x => x.id === T.taskId);
  $('#taskChip').style.setProperty('--c', t ? colorOf(t) : '#3a3a40');
  $('#taskChip').innerHTML = `<i></i><span>${t ? esc(t.titulo) : 'Sin tarea · toca para elegir'}</span>`;
  paintTimer();
}

/* ───────── focus: estadística ───────── */
const monday = s => { const d = parseYmd(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); };
function renderStats() {
  $('#segDia').setAttribute('aria-selected', ui.statMode === 'dia'); $('#segSemana').setAttribute('aria-selected', ui.statMode === 'semana');
  const nav = `<div class="daynav"><button class="icon-btn" data-nav="-1" aria-label="Anterior"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button><button class="icon-btn" data-nav="1" aria-label="Siguiente"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button></div>`;
  let html;
  if (ui.statMode === 'dia') {
    const d = ui.statDay, ss = S.sessions.filter(s => s.date === d).sort((a, b) => a.start - b.start), tot = ss.reduce((a, s) => a + s.min, 0);
    html = `<div class="stat-head"><div><div class="stat-big">${durHTML(tot)}</div><div class="stat-note">${d === today() ? 'hoy' : fmtDay(d, { weekday: 'long', day: 'numeric', month: 'short' })} · ${ss.length} ${ss.length === 1 ? 'sesión' : 'sesiones'}</div></div>${nav}</div>` +
      (ss.length ? ss.map(s => { const t = S.tasks.find(x => x.id === s.taskId); return `<div class="sess" style="--c:${t ? colorOf(t) : 'var(--accent)'}"><i></i><span class="t">${esc(s.title || 'Focus')}</span><span class="m">${new Date(s.start).toTimeString().slice(0, 5)} · ${s.min} min</span></div>`; }).join('') : '<p class="empty">Sin focus este día.</p>');
  } else {
    const m0 = monday(ui.statDay), days = Array.from({ length: 7 }, (_, i) => addDays(m0, i));
    const vals = days.map(d => S.sessions.filter(s => s.date === d).reduce((a, s) => a + s.min, 0)), max = Math.max(60, ...vals), tot = vals.reduce((a, b) => a + b, 0);
    html = `<div class="stat-head"><div><div class="stat-big">${durHTML(tot)}</div><div class="stat-note">semana del ${fmtDay(m0, { day: 'numeric', month: 'short' })}</div></div>${nav}</div>` +
      days.map((d, i) => `<div class="week-row${d === today() ? ' hoy' : ''}"><span class="d">${fmtDay(d, { weekday: 'short' }).replace('.', '')}</span><span class="bar"><b style="width:${vals[i] / max * 100}%"></b></span><span class="v">${vals[i] ? dur(vals[i]) : '–'}</span></div>`).join('');
  }
  $('#stats').innerHTML = html;
}
$('#segDia').onclick = () => { ui.statMode = 'dia'; renderStats(); };
$('#segSemana').onclick = () => { ui.statMode = 'semana'; renderStats(); };
$('#stats').addEventListener('click', e => { const b = e.target.closest('[data-nav]'); if (!b) return; ui.statDay = addDays(ui.statDay, +b.dataset.nav * (ui.statMode === 'semana' ? 7 : 1)); renderStats(); });
$('#hoyPrev').onclick = () => { ui.day = addDays(ui.day, -1); renderHoy(); scrollTo(0, 0); };
$('#hoyNext').onclick = () => { ui.day = addDays(ui.day, 1); renderHoy(); scrollTo(0, 0); };

/* ───────── menú y navegación ───────── */
function go(v) {
  ui.view = v; closeDrawer();
  $$('.view').forEach(s => s.hidden = s.id !== 'view-' + v);
  $$('.drawer-item').forEach(b => b.dataset.go === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (v === 'tareas') formDefaults();
  if (v === 'hoy') ui.day = today();
  render(); scrollTo(0, 0);
  if (v === 'hoy') requestAnimationFrame(() => scrollToNow(true));
  try { history.replaceState(null, '', DEMO ? '?demo#' + v : '#' + v); } catch {}
}
function openDrawer() { $('#drawer').hidden = false; $('#menuBtn').setAttribute('aria-expanded', 'true'); }
function closeDrawer() { $('#drawer').hidden = true; $('#menuBtn').setAttribute('aria-expanded', 'false'); }
$('#menuBtn').onclick = () => $('#drawer').hidden ? openDrawer() : closeDrawer();
$('#drawer').addEventListener('click', e => { if (e.target.matches('[data-close]')) closeDrawer(); const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });
addEventListener('keydown', e => { if (e.key === 'Escape') { closeDrawer(); closeSheet(); } });

function render() {
  if (ui.view === 'hoy') renderHoy();
  if (ui.view === 'tareas') renderTareas();
  if (ui.view === 'focus') { renderTimer(); renderStats(); }
  $('#syncState').textContent = syncText();
}

/* ───────── sincronización con la hoja ───────── */
const syncText = () => !S.cfg.url ? 'Sin conectar con la hoja' : S.cfg.err ? 'Sin conexión con la hoja' : S.cfg.last ? `Sincronizado a las ${new Date(S.cfg.last).toTimeString().slice(0, 5)}` : 'Conectando…';
let syncTimer = null, syncing = false;
const scheduleSync = () => { clearTimeout(syncTimer); if (S.cfg.url) syncTimer = setTimeout(sync, 900); };
async function api(method, body) {
  const u = new URL(S.cfg.url); u.searchParams.set('token', S.cfg.token);
  const r = method === 'GET'
    ? await fetch(u + '&action=pull')
    : await fetch(u, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: S.cfg.token, ...body }) });
  const j = await r.json(); if (j.error) throw new Error(j.error); return j;
}
async function sync() {
  if (!S.cfg.url || syncing || DEMO) return; syncing = true;
  try {
    if (S.outbox.length) { const ops = S.outbox.slice(); await api('POST', { action: 'push', ops }); S.outbox = S.outbox.slice(ops.length); }
    const d = await api('GET');
    const known = new Set(S.outbox.filter(o => o.t === 'task').map(o => o.task.id)), gone = new Set(S.outbox.filter(o => o.t === 'del').map(o => o.id));
    const mine = S.tasks.filter(t => known.has(t.id));
    S.tasks = (d.tareas || []).filter(t => t.id && t.titulo && !gone.has(t.id) && !known.has(t.id)).map(t => ({ id: String(t.id), titulo: String(t.titulo), fecha: String(t.fecha), inicio: String(t.inicio), fin: String(t.fin), color: t.color || '', hecha: ['si', 'sí', 'true', 'x', '1'].includes(String(t.hecha).toLowerCase()) })).concat(mine);
    S.events = (d.eventos || []).filter(e => e.id && e.fecha && e.inicio).map(e => ({ id: String(e.id), titulo: String(e.titulo || '(sin título)'), fecha: String(e.fecha), inicio: String(e.inicio), fin: String(e.fin || e.inicio), color: 'cal', cal: true, hecha: false, calendario: String(e.calendario || ''), enlace: /^https:\/\//.test(e.enlace || '') ? String(e.enlace) : '' }));
    const have = new Set(S.sessions.map(s => s.id));
    (d.focus || []).forEach(f => { if (f.id && !have.has(String(f.id))) S.sessions.push({ id: String(f.id), date: String(f.fecha), start: +f.inicio || Date.parse(f.fecha + 'T12:00'), min: +f.minutos || 0, taskId: null, title: String(f.tarea || '') }); });
    for (const o of d.ordenes || []) runOrder(o);
    S.cfg.last = Date.now(); S.cfg.err = '';
    save(); render();
    if (S.outbox.length) scheduleSync();
  } catch (e) { S.cfg.err = String(e.message || e); save(); render(); }
  syncing = false;
  $('#cEstado').textContent = S.cfg.err ? 'No he podido conectar: ' + S.cfg.err : syncText();
}
function runOrder(o) {
  if (S.orders.includes(String(o.id))) return;
  S.orders.push(String(o.id)); S.orders = S.orders.slice(-100); S.outbox.push({ t: 'orden', id: String(o.id) });
  if (String(o.orden).toLowerCase().startsWith('focus')) {
    const m = Math.min(120, Math.max(5, +o.minutos || 25)), q = String(o.tarea || '').toLowerCase();
    const t = q && dayTasks(today()).find(x => x.id === q || x.titulo.toLowerCase().includes(q));
    S.timer.focusMin = m; S.timer.taskId = t?.id || null; timerReset('focus'); timerStart(); go('focus');
  }
}
$('#cSave').onclick = () => { S.cfg.url = $('#cUrl').value.trim(); S.cfg.token = $('#cToken').value.trim(); S.cfg.err = ''; save(); $('#cEstado').textContent = 'Conectando…'; sync(); };
$('#cUrl').value = S.cfg.url; $('#cToken').value = S.cfg.token;
setInterval(() => { if (!document.hidden && S.cfg.url) sync(); }, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (S.timer.endsAt && rem() <= 0) timerFinish(); if (S.timer.endsAt) { startTick(); getWake(); } render(); sync(); } });
setInterval(() => { if (!document.hidden && ui.view === 'hoy' && ui.day === today()) { const n = $('.now'); if (n) renderHoy(); } }, 60000);

/* ───────── arranque ───────── */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
const first = ['hoy', 'tareas', 'focus'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'hoy';
go(first);
if (S.timer.endsAt) { if (rem() <= 0) timerFinish(); else { startTick(); getWake(); } }
sync();
})();
