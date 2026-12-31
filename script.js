/* ===== CONFIG ===== */
const API_URL = 'https://script.google.com/macros/s/AKfycbwYXqk3_92uBFAZ5GIdUptTMRrC2LmhPZTKdCvGV6TRDq1sneUlo5_MTBljl8vzqkGn/exec';   // ends in /exec
const TZ = 'Asia/Kolkata';

// Edit tasks here. Each list must total exactly 100. Array order = screen order.
// Keep an id for the same task forever; give new tasks a new id.
const todos = {
  weekdays: [
    { id: 1, task: 'Wake Up', time: '07:00', target: 'Wake up at 7 AM', points: 10 },
    { id: 2, task: 'Exercise / Walking', time: '07:30', target: 'Daily exercise or walking', points: 15 },
    { id: 3, task: 'Learning', time: '09:30', target: 'Minimum 1 hour', points: 15 },
    { id: 4, task: 'Read Book', time: 'Anytime', target: 'Daily reading', points: 10 },
    { id: 5, task: 'No Outside Food', time: 'All Day', target: 'Eat only homemade food', points: 10 },
    { id: 6, task: 'No Online Shopping', time: 'All Day', target: 'Avoid online shopping', points: 5 },
    { id: 7, task: 'No Smoking / Pan Masala', time: 'All Day', target: 'Complete avoidance', points: 10 },
    { id: 8, task: 'Sleep for 8 Hours', time: 'Night', target: 'Minimum 8 hours sleep', points: 10 },
    { id: 9, task: 'Mobile Screen Time', time: 'All Day', target: 'Less than 2 hours', points: 5 },
    { id: 10, task: 'Drink Water', time: 'All Day', target: '3 litres', points: 5 },
    { id: 11, task: 'Social Media Work', time: 'Anytime', target: 'Create / Share content', points: 5 }
  ],

  weekends: [
    { id: 1, task: 'Wake Up', time: '07:00', target: 'Wake up at 7 AM', points: 10 },
    { id: 2, task: 'Exercise / Walking', time: '07:30', target: 'Daily exercise or walking', points: 15 },
    { id: 3, task: 'Learning', time: '09:30', target: 'Minimum 2-3 hours', points: 25 },
    { id: 4, task: 'Read Book', time: 'Anytime', target: 'Daily reading', points: 10 },
    { id: 5, task: 'Play Game for Social Media', time: 'Anytime', target: 'Play game and create gaming content', points: 15 },
    { id: 6, task: 'Sleep for 8 Hours', time: 'Night', target: 'Minimum 8 hours sleep', points: 10 },
    { id: 7, task: 'Drink Water', time: 'All Day', target: '3 litres', points: 15 }
  ]
};

// Weekdays Total: 100 Points

/* ===== STATE (the Google Sheet is the source of truth) ===== */
let days = {}, tab = 'today', picked = null, filter = 'All', loaded = false;
let queue = Promise.resolve(), pending = new Map();
let today = isoToday(), month = today.slice(0, 7);

/* ===== HELPERS ===== */
function isoToday() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); }
const utc = d => new Date(d + 'T00:00:00Z');
const fmt = (d, o) => utc(d).toLocaleDateString('en-IN', { ...o, timeZone: 'UTC' });
const isWeekend = d => [0, 6].includes(utc(d).getUTCDay());
const esc = s => $('<i>').text(s).html();
const sum = a => a.reduce((n, t) => n + Number(t.points), 0);
const score = list => Math.min(100, sum(list.filter(t => t.status === 'Done')));
const message = p => p === 100 ? 'Perfect Day! 🎉' : p > 90 ? 'Excellent!' : p > 60 ? 'Almost There!' : p > 30 ? 'Good Progress!' : 'Keep Going!';

function validate() {
  for (const [name, list] of Object.entries(todos)) {
    if (sum(list) !== 100) return `The ${name} points total ${sum(list)}. Change them to total 100 in script.js.`;
    if (new Set(list.map(t => t.id)).size !== list.length) return `The ${name} list repeats an id.`;
  }
}

/* ===== API ===== */
function getKey() {
  let k = localStorage.getItem('dailyKey');
  if (!k) { k = prompt('Enter your app passcode') || ''; localStorage.setItem('dailyKey', k); }
  return k;
}
function check(res) {
  if (!res.ok) {
    if (res.error === 'Wrong passcode') localStorage.removeItem('dailyKey');
    throw new Error(res.error);
  }
  days = res.days; loaded = true; $('#error').prop('hidden', true);
}
function fail(e) {
  const why = e.message || 'Check your connection and the web app URL.';
  $('#error').html(`Couldn’t sync. ${esc(why)} <button class="back" id="retry">Retry</button>`).prop('hidden', false);
  $('#sync').text('Not saved');
}
// Requests run one at a time, so responses can't arrive out of order.
function send(change) {
  queue = queue.then(async () => {
    $('#sync').text('Saving…');
    try {
      // text/plain avoids a CORS preflight, which Apps Script can't answer
      check(await $.ajax({ url: API_URL, method: 'POST', dataType: 'json', timeout: 30000,
        contentType: 'text/plain;charset=utf-8',
        data: JSON.stringify({ key: getKey(), schedule: todos, ...change }) }));
      $('#sync').text('Saved');
    } catch (e) { fail(e); }
    if (change.id) pending.delete(change.id);
    render();
  });
}
function load() {
  $('#sync').text('Loading…');
  queue = queue.then(() => $.ajax({ url: API_URL, dataType: 'json', timeout: 30000, data: { key: getKey() } }))
    .then(res => { check(res); render(); send({}); })   // send({}) creates today's rows
    .catch(fail);
}

/* ===== VIEWS ===== */
function todayList() {
  const saved = days[today] || [];
  return todos[isWeekend(today) ? 'weekends' : 'weekdays'].map(t => ({
    id: t.id, name: t.task, time: t.time, points: t.points,
    status: pending.has(t.id) ? (pending.get(t.id) ? 'Done' : 'Pending')   // still saving
      : (saved.find(s => s.id === t.id) || {}).status || 'Pending'
  }));
}

function dayView(date) {
  const list = date === today ? todayList() : (days[date] || []);
  if (!list.length) return `<div class="card empty">No record for this date.</div>`;
  const p = score(list), done = list.filter(t => t.status === 'Done').length;
  const other = date === today ? 'Pending' : 'Missed';
  const shown = list.filter(t => filter === 'All' || (filter === 'Done') === (t.status === 'Done'));
  const rows = shown.map(t => {
    const isDone = t.status === 'Done', busy = pending.has(t.id);
    return `<div class="row ${t.status.toLowerCase()} ${busy ? 'saving' : ''}">
      <button class="check" data-id="${t.id}" aria-pressed="${isDone}" aria-label="${esc(t.name)}"
        ${date !== today || busy || !loaded ? 'disabled' : ''}><i class="fa-solid fa-check"></i></button>
      <span><b class="name">${esc(t.name)}</b><small>${esc(t.time)}, ${t.points} points</small></span>
      <em class="tag">${t.status}</em></div>`;
  }).join('');
  return `<div class="card hero">
      <div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52"/>
        <circle class="fill" cx="60" cy="60" r="52" pathLength="100" style="stroke-dashoffset:${100 - p}"/></svg><b>${p}%</b></div>
      <div style="flex:1"><div class="score">${p}/100</div><div class="msg">${message(p)}</div>
        <small>${100 - p} points left<br>${done} completed, ${list.length - done} ${other.toLowerCase()}</small>
        <div class="bar"><i style="width:${p}%"></i></div></div></div>
    <div class="seg">${['All', 'Done', other].map(f =>
      `<button data-filter="${f}" class="${filter === f || (filter === 'Open' && f === other) ? 'on' : ''}">${f}</button>`).join('')}</div>
    <div class="card">${rows || '<div class="empty">Nothing here.</div>'}</div>`;
}

function historyView() {
  const rows = Object.keys(days).sort().reverse().map(d => {
    const list = days[d], done = list.filter(t => t.status === 'Done').length;
    return `<button class="row" data-date="${d}"><span><b>${fmt(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</b>
      <small>${done} done, ${list.length - done} ${d === today ? 'pending' : 'missed'}</small></span><b>${score(list)}%</b></button>`;
  }).join('');
  return `<div class="card">${rows || '<div class="empty">Tick a task to start your history.</div>'}</div>`;
}

function calendarView() {
  const first = utc(month + '-01');
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  let cells = [...'SMTWTFS'].map(x => `<small>${x}</small>`).join('') + '<i></i>'.repeat(first.getUTCDay());
  for (let n = 1; n <= count; n++) {
    const d = `${month}-${String(n).padStart(2, '0')}`, list = days[d];
    cells += `<button data-pick="${d}" class="${list ? 'has' : ''} ${d === picked ? 'sel' : ''}" style="--a:${list ? .15 + score(list) / 150 : 0}">${n}</button>`;
  }
  return `<div class="monthbar"><button data-step="-1" aria-label="Previous month">‹ Prev</button>
    <b>${fmt(month + '-01', { month: 'long', year: 'numeric' })}</b><button data-step="1" aria-label="Next month">Next ›</button></div>
    <div class="card cal">${cells}</div>${picked ? `<h2>${fmt(picked, { day: 'numeric', month: 'long' })}</h2>${dayView(picked)}` : ''}`;
}

function statsView() {
  const all = Object.keys(days);
  const from = new Date(utc(today) - 6 * 864e5).toISOString().slice(0, 10);
  const week = all.filter(d => d >= from && d <= today);
  const avg = week.length ? Math.round(week.reduce((n, d) => n + score(days[d]), 0) / week.length) : 0;
  const best = all.sort((a, b) => score(days[b]) - score(days[a]))[0];
  const total = all.filter(d => d.startsWith(today.slice(0, 7))).reduce((n, d) => n + score(days[d]), 0);
  const tile = (v, l) => `<div class="card"><b>${v}</b><small>${l}</small></div>`;
  return `<div class="grid">${tile(avg + '%', '7-day average')}${tile(total, 'Points this month')}
    ${tile(best ? score(days[best]) + '%' : '0%', best ? 'Best day: ' + fmt(best, { day: 'numeric', month: 'short' }) : 'Best day')}
    ${tile(all.length, 'Days tracked')}</div>`;
}

function render() {
  const views = { today: () => dayView(today), history: () => picked ? `<button class="back" data-date="">‹ History</button><h2>${fmt(picked, { dateStyle: 'full' })}</h2>${dayView(picked)}` : historyView(),
    calendar: calendarView, stats: statsView };
  $('#view').html(views[tab]());
}

function tick() {
  const now = isoToday();
  if (now !== today) { today = now; month = now.slice(0, 7); picked = null; load(); }
  $('#day').text(fmt(today, { weekday: 'long' }));
  $('#date').text(fmt(today, { day: 'numeric', month: 'long', year: 'numeric' }));
  $('#clock').text(new Date().toLocaleTimeString('en-IN', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }));
}

/* ===== EVENTS ===== */
$(function () {
  const bad = validate();
  if (bad) return $('#error').text(bad).prop('hidden', false);
  $('nav button').on('click', function () {
    tab = $(this).data('tab'); picked = null; filter = 'All';
    $(this).addClass('on').siblings().removeClass('on'); render();
  });
  $(document)
    .on('click', '.check', function () {
      const id = Number($(this).data('id'));
      if (pending.has(id)) return;                       // blocks double taps
      const done = $(this).attr('aria-pressed') !== 'true';
      pending.set(id, done);                             // instant feedback
      render();
      send({ date: today, id, done });
    })
    .on('click', '[data-filter]', function () { filter = $(this).data('filter'); if (filter !== 'All' && filter !== 'Done') filter = 'Open'; render(); })
    .on('click', '[data-date]', function () { picked = $(this).attr('data-date') || null; filter = 'All'; render(); })
    .on('click', '[data-pick]', function () { picked = $(this).attr('data-pick'); render(); })
    .on('click', '[data-step]', function () {
      const d = utc(month + '-01'); d.setUTCMonth(d.getUTCMonth() + Number($(this).data('step')));
      month = d.toISOString().slice(0, 7); picked = null; render();
    })
    .on('click', '#retry', load);
  tick(); setInterval(tick, 1000); render(); load();
  // refresh when you come back to the app
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !pending.size) load(); });
});
