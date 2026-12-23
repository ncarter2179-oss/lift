// The screens. Rules are in rules.js, the workout plan is in plan.js.
const KEY = 'lift.v2';
const blank = () => ({anchor: R.weekStart(R.iso(new Date())), flip: false, start: {}, log: {}, food: {}, meals: [], body: [], codes: {}, fixes: [], phase: null, me: {}, calAdj: 0, adjAt: null});
let S = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || '{}'));
const save = () => { localStorage.setItem(KEY, JSON.stringify(S)); pushWidget(); };
const today = () => R.iso(new Date());
const fmt = s => new Date(s + 'T12:00').toLocaleDateString(undefined, {weekday: 'short', month: 'short', day: 'numeric'});
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const allEx = () => [...new Map(PLAN.days.flatMap(d => d.ex).map(e => [e.id, e])).values()];
const byId = id => allEx().find(e => e.id === id);

let widgetText = '';

let tab = 'work', day = null, seenDay = today(), warned = '';
const date = () => day || today();
const editable = s => s === today() || s === R.addDays(today(), -1); // yesterday stays open, in case you forgot to log

// ----- workout -----
const isRun = e => e.unit === 'min';
const isRound = e => e.reps === 'round';
const countsDown = e => ['lb', 'sec', 'reps'].includes(e.prog); // tap again = fewer reps; the others just tick on and off
const U = {sec: 's', min: ' min', reps: ''};
// Looking ahead, days that have not happened yet are not missed days.
const asOf = (e, s) => s <= today() ? s : R.done(S.log[today()]?.ex[e.id]) ? R.addDays(today(), 1) : today();
const goalFor = (e, s) => R.target(PLAN, S, e, asOf(e, s));
let noW = ''; // the exercise that was just asked for its weight
const wUnit = e => ({speed: 'mph', tempo: 'sec'})[e.prog] || PLAN.unit;
const swapOf = e => e.ab ? PLAN.days.flatMap(d => d.ex).find(o => o.slot === e.slot && o.ab !== e.ab) : null;
function fresh(e, s) {
  const t = goalFor(e, s);
  return {w: t.v != null && (R.usesW(e) || e.prog === 'manual') ? t.v : null,
    goal: e.prog === 'sec' || e.prog === 'reps' ? t.v : R.baseGoal(e),
    sets: Array(e.sets).fill(null), feel: '', effort: '', txt: t.txt || ''};
}
const peek = (e, s) => S.log[s]?.ex[e.id] || fresh(e, s);
function entry(e, s) { const l = S.log[s] ||= {ex: {}}; return l.ex[e.id] ||= fresh(e, s); }

function card(e, s) {
  const x = peek(e, s), t = goalFor(e, s), swap = swapOf(e), off = editable(s) ? '' : 'disabled', u = U[e.unit] ?? '';
  const per = e.per ? ` / ${e.per}` : '';
  const amount = isRound(e) ? `${e.sets} rounds` : e.reps === 'fail' ? `${e.sets} × to failure` : isRun(e) ? `${e.reps} min` : `${e.sets} × ${x.goal}${u}${per}`;
  let aim = '';
  if ((e.prog === 'lb' || e.prog === 'manual') && x.w == null && t.v == null && !e.parts) aim = 'first time: enter your weight';
  if (e.prog === 'speed' && x.w == null && t.v == null) aim = 'first time: enter your speed';
  if (e.prog === 'tempo') aim = 'seconds per rep';
  if (e.prog === 'max' && t.last) aim = `beat ${Math.max(...t.last.sets.map(v => v || 0))}${u}`;
  const note = ''; // the weight changes by itself in the box; no notes about it
  const hr = isRun(e) && S.me.age ? `<div class="target">Zone 2 is about ${Math.round((220 - S.me.age) * .6)}-${Math.round((220 - S.me.age) * .7)} bpm (estimate)</div>` : '';
  const offW = editable(s) || s > today() ? '' : 'disabled'; // the weight box also works on days ahead
  const num = (k, v, ph, label, dis = off) => `<input class="w-in" type="number" step="any" inputmode="decimal" value="${v ?? ''}" placeholder="${ph}" aria-label="${esc(e.name)} ${label}" data-in="${k}" data-id="${e.id}" ${dis}>`;
  const box = e.prog === 'lb' || (e.prog === 'manual' && !e.parts) ? num('w', x.w, PLAN.unit, 'weight', offW) : e.prog === 'speed' ? num('w', x.w, 'mph', 'speed', offW) : e.prog === 'tempo' ? num('w', x.w, 'sec', 'seconds per rep', offW) : '';
  let body;
  if (isRun(e)) body = `<div class="sets">${num('s0', x.sets[0], 'min', 'minutes')}${[['easy', 'Too easy'], ['zone', 'In zone 2'], ['hard', 'Too hard']].map(([k, l]) =>
    `<button class="set ${x.feel === k ? 'full' : ''}" data-act="feel" data-id="${e.id}" data-k="${k}" ${off}>${l}</button>`).join('')}</div>`;
  else if (e.reps === 'fail') body = `<div class="sets">${x.sets.map((v, i) => num('s' + i, v, e.unit === 'sec' ? 'sec' : 'reps', 'set ' + (i + 1))).join('')}</div>`;
  else body = `<div class="sets">${x.sets.map((v, i) => `<button class="set ${v == null ? '' : v >= x.goal ? 'full' : 'part'}" data-act="set" data-id="${e.id}" data-i="${i}" aria-label="${esc(e.name)} set ${i + 1}" ${off}>${isRound(e) ? 'R' + (i + 1) : (v ?? x.goal) + u}</button>`).join('')}</div>`;
  const effort = e.prog === 'effort' ? `<label style="margin-top:10px">How hard, 1 to 10<select data-in="effort" data-id="${e.id}" ${off}><option value=""></option>${[...Array(10)].map((_, i) => `<option ${+x.effort === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>` : '';
  const parts = e.parts ? `<ul class="parts">${e.parts.map(p => `<li>${esc(p)}</li>`).join('')}</ul><input data-in="txt" data-id="${e.id}" value="${esc(x.txt || '')}" placeholder="Weights used (optional)" aria-label="${esc(e.name)} weights" ${off}>` : '';
  const links = off ? '' : `<div class="row" style="justify-content:flex-end;margin-top:4px">${R.done(x) ? `<button class="link" data-act="clear" data-id="${e.id}">Clear</button>` : ''}<button class="chip" style="min-height:44px;padding:0 18px" data-act="all" data-id="${e.id}">All done</button></div>`;
  if (x.shut && !off && R.done(x)) { // closed with All done: one line, only the sets that were tapped count
    const n = x.sets.filter(v => v != null).length;
    return `<div class="card shut"><div class="row"><div><div class="name"><span class="up">✓</span> ${esc(e.name)}</div><div class="target">${isRun(e) ? `${x.sets[0]} min` : `${n} of ${e.sets} ${isRound(e) ? 'rounds' : 'sets'}`}${x.w != null ? ` · ${x.w} ${wUnit(e)}` : ''}</div></div><button class="link" data-act="unshut" data-id="${e.id}">Change</button></div></div>`;
  }
  return `<div class="card"><div class="row"><div><div class="name">${esc(e.name)}</div>${swap ? `<div class="swap">Week ${e.ab}. In week ${swap.ab}: ${esc(swap.name)}</div>` : ''}
    <div class="target">${amount}${aim ? ' · ' + aim : ''}${note}</div>${e.cue ? `<div class="target">${esc(e.cue)}</div>` : ''}${hr}</div>${box}</div>${parts}${body}${effort}${links}</div>`;
}

function dots(s) {
  const mon = R.weekStart(s), rev = R.streak(S, today()).revived;
  return `<div class="week">${PLAN.days.map((d, i) => { const x = R.addDays(mon, i);
    return `<button class="wd ${x === s ? 'sel' : ''} ${R.dayDone(S, x, today()) ? 'on' : rev.has(x) ? 'rev' : ''}" data-act="day" data-d="${x}" aria-label="${fmt(x)}">${d.day[0]}<b>${+x.slice(8)}</b><i></i></button>`; }).join('')}</div>`;
}

const md = s => new Date(s + 'T12:00').toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
const range = mon => `${md(mon)} to ${md(R.addDays(mon, 6))}`;
function viewWork() {
  const s = date(), d = PLAN.days[R.dayIdx(s)], l = S.log[s];
  const state = s === today() ? '' : s > today() ? 'Coming up. You can change a weight now and log the sets on the day.' : editable(s) ? 'Yesterday. You can still log it.' : 'This day is closed.';
  const wk = R.daysBetween(R.weekStart(today()), R.weekStart(s)) / 7;
  const label = wk === 0 ? 'This week' : wk === 1 ? 'Next week' : wk === -1 ? 'Last week' : wk > 0 ? `In ${wk} weeks` : `${-wk} weeks ago`;
  return `<header><div><div class="sub">${fmt(s)}</div><h1>${esc(d.title)}</h1></div><div class="chip">🔥 ${R.streak(S, today()).n}</div></header>
    <div class="row wknav"><button data-act="wk" data-n="-7" aria-label="Week before"><i class="chev l"></i></button><span>${label} · <b>Week ${R.abWeek(S, s)}</b><small>${range(R.weekStart(s))}</small></span><button data-act="wk" data-n="7" aria-label="Week after"><i class="chev r"></i></button></div>
    ${dots(s)}${state ? `<div class="banner">${state}</div>` : ''}${R.exOn(PLAN, S, s).map(e => card(e, s)).join('')}
    ${editable(s) ? l?.finished ? '<button class="btn done" data-act="reopen">Done. Tap to change it</button>' : '<button class="btn" data-act="finish">Finish workout</button>' : ''}
    <p class="sub" style="text-align:center">Tap each set when you finish it, again for fewer reps. Then tap All done. Sets you do not tap count as not done.</p>`;
}

function finish() {
  const s = date(), list = R.exOn(PLAN, S, s), l = S.log[s];
  if (!l || !list.some(e => R.done(l.ex[e.id]))) return toast('Log at least one set first.');
  const need = list.filter(e => R.usesW(e) && R.done(l.ex[e.id]) && l.ex[e.id].w == null);
  if (need.length && warned !== s) { warned = s; return toast(`No ${need[0].prog === 'speed' ? 'speed' : 'weight'} entered for ${need.map(e => e.name).join(', ')}. Add it, or tap Finish again.`); }
  l.finished = true; save(); render();
  toast('Saved.');
}

// ----- widget: Lift sends the streak, the Scriptable widget picks it up -----
// Only R.widgetData leaves the phone (streak, how much of each day's workout was done, workout names). The topic is a long random secret.
let sending = false;
async function pushWidget() {
  if (!S.widget || !S.topic || sending || !navigator.onLine) return;
  const base = JSON.stringify(R.widgetData(PLAN, S, today())), body = JSON.stringify({...JSON.parse(base), at: Date.now()});
  if (S.sent && S.sent.body === base && Date.now() - S.sent.t < 36e5) return; // messages last 12 hours, so send again every hour Lift is open
  sending = true;
  let ok = false;
  try {
    const r = await fetch('https://ntfy.sh/' + S.topic, {method: 'POST', body, keepalive: true, signal: AbortSignal.timeout(12000)});
    if (r.ok) { ok = true; S.sent = {body: base, t: Date.now()}; S.sendErr = ''; localStorage.setItem(KEY, JSON.stringify(S)); } else S.sendErr = 'ntfy.sh said ' + r.status;
  } catch (e) { S.sendErr = String(e.message || e.name).slice(0, 60); /* tried again on the next change, or when Lift is opened */ }
  sending = false;
  if (ok) pushWidget(); // in case something changed while it was sending
}
const newTopic = () => 'lift-' + [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
window.addEventListener('online', pushWidget);
document.addEventListener('visibilitychange', () => { if (!document.hidden) pushWidget(); });

// Weekly calorie check from the weight trend (also run when Lift opens).
function weekly() {
  const g = R.calGoal(PLAN, S, today());
  if (g) S.phase = g.mode;
  const c = R.calCheck(PLAN, S, today());
  if (!c) return;
  S.calAdj = (S.calAdj || 0) + c.adj; S.adjAt = today(); S.check = {...c, date: today()};
  // no message: the new goal shows under Body weight
}
// ----- food -----
// The Food tab can also show and change the last 6 days.
let foodDay = null, warnLb = 0;
const fday = () => foodDay || today();
const nf = n => Math.round(n).toLocaleString(), sg = n => (n > 0 ? '+' : n < 0 ? '−' : '') + nf(Math.abs(n)), sg1 = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
const dayName = d => d === today() ? 'today' : d === R.addDays(today(), -1) ? 'yesterday' : fmt(d);
const otherDay = () => foodDay ? `<div class="banner row"><span>Adding to ${dayName(foodDay)}.</span><button class="chip" data-act="fday" data-d="${today()}">Back to today</button></div>` : '';

// Seven days: bar = eaten, line = that day's goal. Tap a day to open it.
function weekBars(sel) {
  const days = [...Array(7)].map((_, i) => R.addDays(today(), i - 6)).map(d => ({d, cal: R.eaten(S, d), goal: R.calGoal(PLAN, S, d, today())?.cal || 0}));
  const top = Math.max(1, ...days.flatMap(x => [x.cal, x.goal])), past = days.slice(0, 6).filter(x => x.cal > 0);
  return `<div class="bars">${days.map(x => `<button class="bd ${x.d === sel ? 'sel' : ''}" data-act="fday" data-d="${x.d}" aria-label="${fmt(x.d)}: ${x.cal} of ${x.goal} calories"><span class="plot"><i style="height:${(x.cal / top * 100).toFixed(1)}%"></i><em style="bottom:${(x.goal / top * 100).toFixed(1)}%"></em></span>${x.d === today() ? 'Today' : new Date(x.d + 'T12:00').toLocaleDateString(undefined, {weekday: 'short'})}</button>`).join('')}</div>
    <div class="sub" style="margin-top:6px">Bar is what you ate, line is the goal. ${past.length ? `Last ${past.length} logged day${past.length === 1 ? '' : 's'}: ${nf(past.reduce((a, x) => a + x.cal, 0) / past.length)} a day.` : 'Tap a day to add or fix food.'}</div>`;
}
function goalWhy(g) {
  const p = g.parts, row = (l, v, first) => `<div class="row" style="padding:5px 0"><span>${l}</span><b>${first ? nf(v) : sg(v)}</b></div>`;
  return sec('why', 'How this goal is made', '', row('Resting', p.rest, true) + row('Daily life', p.life) + row('Workouts, last 7 days', p.train) + (p.lazy ? row('Missed workout days', p.lazy) : '') + (p.day ? row(g.after ? 'Today\'s workout, not done yet' : p.day > 0 ? 'Bigger workout day' : 'Lighter workout day', p.day) : '')
    + (p.aim ? row(p.aim < 0 ? 'To lose weight' : 'To gain weight', p.aim) : '') + (p.learned ? row('Learned from your scale', p.learned) : '')
    + `<div class="sub" style="margin-top:6px">${g.low ? `Lift never goes below ${nf(g.floor)}. If the scale is not moving, the log is probably missing food, like oil, sauces, drinks or bites. ` : ''}Yesterday counts most, then the days before it. A training day with nothing logged counts as a lazy day, so the next days go down. Workouts count as you log them, and only about 70% of what they burn, because the body saves some back.</div>`);
}
function viewFood() {
  const d = fday(), g = R.calGoal(PLAN, S, d, today()), list = S.food[d] || [], m = S.me, lastBw = S.body[S.body.length - 1], c = S.check;
  const cal = list.reduce((a, f) => a + f.cal, 0), pro = list.reduce((a, f) => a + f.p, 0), pct = (a, b) => Math.min(100, a / b * 100);
  const f = (k, l) => `<label>${l}<input type="number" step="any" inputmode="decimal" data-me="${k}" value="${m[k] ?? ''}"></label>`;
  const opts = (k, list, def) => `<select data-me="${k}">${list.map(([v, l]) => `<option value="${v}" ${(m[k] ?? def) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const why = {trim: m.pace === 'steady' ? 'Steady trim to your range' : 'Slow trim to your range', hold: 'Holding your weight', build: 'Back up to your range'};
  return `<header><div><h1>Food</h1><div class="sub">${fmt(d)}</div></div></header>${otherDay()}
    ${g ? `<div class="card"><div class="row"><div><div class="sub">Calories</div><div style="font-size:30px;font-weight:800">${nf(cal)} <span class="sub">/ ${nf(g.cal)}</span></div></div>
      <div style="text-align:right"><div class="sub">${cal > g.cal ? 'Over' : 'Left'}</div><div style="font-size:22px;font-weight:700">${nf(Math.abs(g.cal - cal))}</div></div></div>
      <div class="bar"><i style="width:${pct(cal, g.cal)}%"></i></div>${g.after ? `<div class="sub" style="margin-top:6px">Goes to ${nf(g.after)} once today's workout is done.</div>` : ''}<div class="sub" style="margin-top:12px">Protein ${nf(pro)} / ${g.protein} g</div>
      <div class="bar"><i style="width:${pct(pro, g.protein)}%;background:var(--good)"></i></div><div class="sub" style="margin-top:10px">${why[g.mode]}${g.off ? `. Lower because no workout was logged the day before` : ''}</div>${weekBars(d)}</div>${goalWhy(g)}`
      : '<div class="banner">Fill in Your details at the bottom to get your daily goal.</div>'}
    ${checkCard()}${waitCard()}${shot ? photoCard() : `<div class="grid2" style="margin:14px 0 6px"><button class="btn" data-act="photo">Photo</button>
      <button class="btn ghost" data-act="look">Look up food</button></div><label class="link filebtn" style="display:inline-flex;font-size:14px;color:var(--dim)">Upload a photo<input type="file" accept="image/*" data-file="1" aria-label="Upload a photo"></label>`}
    ${S.meals.length ? `<h2>Quick add</h2><div class="meals">${S.meals.map((x, i) => `<button class="chip" data-act="meal" data-i="${i}">${esc(x.n)} · ${x.cal}</button>`).join('')}</div>` : ''}
    <h2>${d === today() ? 'Today' : fmt(d)}</h2>${list.length ? list.map((x, i) => `<div class="card"><div class="name">${esc(x.n)}</div><div class="row"><span class="target">${x.cal} cal · ${x.p} g protein</span>
      <span style="white-space:nowrap"><button class="link" data-act="fedit" data-i="${i}">Edit</button><button class="link" data-act="star" data-i="${i}">Save</button><button class="link" data-act="delfood" data-i="${i}">Remove</button></span></div></div>`).join('') : `<p class="sub">Nothing logged ${d === today() ? 'yet today' : 'this day'}.</p>`}
    <h2>Body weight</h2><div class="card"><div class="row"><input id="bw" type="number" step="any" inputmode="decimal" placeholder="Today's weight (${PLAN.unit})" aria-label="Today's weight"><button class="btn" style="width:auto;padding:0 20px;height:44px" data-act="bw">Save</button></div>
      <div class="sub" style="margin-top:8px">${lastBw ? `Last: ${lastBw.lb} ${PLAN.unit}, ${fmt(lastBw.date)}. ` : ''}${c ? `Trend ${sg1(c.rate)} lb a week, aim ${sg1(c.aim)}. ${c.burn ? `From ${c.days} days of food and ${c.n} weigh-ins, you burn about ${nf(c.burn)} a day going by your own log. ` : ''}${c.adj ? `Goal moved ${sg(c.adj)}` : 'Goal kept'} on ${fmt(c.date)}. Next check ${fmt(R.addDays(c.date, 7))}. ` : 'Lift checks the scale every week once you have 4 weigh-ins over a week or more. '}Weigh in 3 or 4 mornings a week and log your food, and the goal gets more exact.</div></div>
    <h2>Your details</h2><div class="card"><div class="grid2">${f('age', 'Age')}<label>Sex${opts('sex', [['', ''], ['m', 'Male'], ['f', 'Female']], '')}</label>
      ${f('ft', 'Height (ft)')}${f('inch', 'Height (in)')}${S.body.length ? '' : f('lb', `Weight (${PLAN.unit})`)}${f('lo', `Stay above (${PLAN.unit})`)}${f('hi', `Stay below (${PLAN.unit})`)}
      <label class="wide">Trim speed${opts('pace', [['slow', 'Slow, about 1/2 lb a week'], ['steady', 'Steady, about 1 lb a week']], 'slow')}</label>
      <label class="wide">Outside workouts${opts('life', [['sit', 'Mostly sitting'], ['some', 'Some walking'], ['feet', 'On my feet most of the day']], 'some')}</label></div></div>`;
}

// ----- Gemini: the photo is read inside Lift. The key stays in this phone's storage, never in backups or anywhere else. -----
const GKEY = 'lift.gkey', GAPI = 'https://generativelanguage.googleapis.com/v1beta/models';
const gem = () => { try { const g = JSON.parse(localStorage.getItem(GKEY)); return g && g.key && g.model ? g : null; } catch { return null; } };
let gemErr = '';
// One small test question picks the way in: the older generateContent, or the newer Interactions API (new "AQ." keys).
async function gemCall(g, desc, b64, think) {
  const h = {'content-type': 'application/json', 'x-goog-api-key': g.key}, signal = AbortSignal.timeout(40000);
  const r = g.api === 'ix'
    ? await fetch(GAPI.replace('/models', '/interactions'), {method: 'POST', headers: h, body: JSON.stringify(R.ixBody(g.model, desc, b64, think, S.fixes)), signal})
    : await fetch(`${GAPI}/${g.model}:generateContent`, {method: 'POST', headers: h, body: JSON.stringify(R.gemBody(desc, b64, think, S.fixes)), signal});
  return {r, out: R.parseGem(await r.json().catch(() => null))};
}
async function gemSetup(key) {
  key = String(key || '').replace(/\s+/g, '');
  if (!/^[!-~]{20,300}$/.test(key)) return toast('That does not look like a key. Copy it again from Google AI Studio.');
  gemErr = ''; toast('Checking the key...');
  let model = 'gemini-flash-latest', why = '';
  try { const r = await fetch(GAPI + '?pageSize=200', {headers: {'x-goog-api-key': key}, signal: AbortSignal.timeout(15000)}); if (r.ok) model = R.pickModel(await r.json()) || model; } catch {}
  for (const api of ['gc', 'ix']) {
    try {
      const {r, out} = await gemCall({key, model, api}, 'one banana');
      if (r.ok && !out.err) { localStorage.setItem(GKEY, JSON.stringify({key, model, api})); toast('Photo AI is on.'); return render(); }
      why = out.err + (out.reason ? ` (${out.reason})` : '') + ` [${r.status}]`;
    } catch { why = 'Could not reach Google. Check your signal.'; }
  }
  gemErr = 'Google said: ' + why; toast('Google did not accept the key. The reason is under the box.'); render();
}
let gemLast = ''; // Google's last refusal, kept on screen so it can be read or sent
let gemNote = null; // shows which model is being tried
// Busy, slow or out of free requests on one model: try the next free model. Wrong format: try the other way in.
async function askGem(desc, b64) {
  const g = gem();
  gemLast = '';
  if (!g) { toast('Set up Photo AI first (free). It is in Progress.'); tab = 'prog'; openSecs.add('ai'); render(); $('#sec-ai')?.scrollIntoView(); return null; }
  if (!g.models) { try { const r0 = await fetch(GAPI + '?pageSize=200', {headers: {'x-goog-api-key': g.key}, signal: AbortSignal.timeout(10000)}); if (r0.ok) g.models = R.modelLadder(await r0.json()); } catch {} }
  const ladder = [...new Set([g.model, ...(g.models || []), 'gemini-flash-lite-latest'])].slice(0, 5);
  let tries = 0; // counted, not timed: time spent outside Lift should not use up the tries
  let last = null;
  for (const model of ladder) {
    for (const api of [g.api || 'gc', g.api === 'ix' ? 'gc' : 'ix']) {
      for (const think of [true, false]) {
        if (++tries > 8) break;
        gemNote?.((model === ladder[0] ? 'Gemini is reading your photo...' : 'Google is busy. Trying a lighter model...') + ' You can use the rest of Lift meanwhile. Do not switch apps.');
        let r, out;
        try { ({r, out} = await gemCall({...g, model, api}, desc, b64, think)); }
        catch (e) { // a dropped connection is tried again on the next model; only a phone with no signal stops here
          if (!navigator.onLine) { gemLast = 'Your phone is offline. Try again when you have signal, or type it in.'; toast(gemLast); return null; }
          last = e.name === 'TimeoutError' ? 'Google took too long to answer.' : `The connection to Google dropped (${String(e.message || e.name).slice(0, 60)}).`;
          await new Promise(z => setTimeout(z, 600)); break; }
        if (!out.err) { localStorage.setItem(GKEY, JSON.stringify({...g, model, api})); return out; }
        last = (out.reason === 'API_KEY_INVALID' || r.status === 401 || r.status === 403 ? 'Your Gemini key stopped working. Check it in Progress.' : r.status === 429 ? 'The free limit is used up for now.' : 'Google said: ' + out.err) + ` (${[out.reason, r.status, model].filter(Boolean).join(', ')})`;
        if (r.status === 401 || r.status === 403) { gemLast = last; toast(last); return null; }
        if (r.status === 400 && think && /think/i.test(out.err)) continue; // this model has no thinking setting: ask again without it
        if (r.status === 400 || r.status === 404) break; // try the other way in
        api === 'gc' && (r.status === 429 || r.status >= 500) && await new Promise(z => setTimeout(z, 800));
        break;
      }
      if (/(429|50\d), /.test(last || '') || /too long|dropped/.test(last || '')) break; // busy or out: next model, not the other way in
    }
  }
  gemLast = (last || 'Google did not answer.') + ' Try again in a minute, or type it in.';
  toast(gemLast);
  return null;
}
function jpeg64(b, max) {
  const k = Math.min(1, max / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}
const fromGem = (out, what, quiet, more) => {
  if (!out.items.length) return toast(out.note || 'No food found. Try a closer photo, or add a description.');
  $('#toast').classList.remove('show');
  choose(out.items.map(x => ({...x, g: {cal: x.cal, p: x.p}, warn: x.p * 4 > x.cal + 30 ? ['The protein looks too high for the calories.'] : []})), `Gemini's estimate from your ${what}. Check the numbers.` + (out.note ? ' ' + out.note : ''), quiet, {...more, what, ask: out.ask});
};

// ----- photo, look up, check and add -----
let picks = null, found = null, rq = '', asked = 0, shot = null, sub = '';
const ASK = 'Estimate the calories and protein for this food for my food log. Trust my description over the photo, and use the restaurant if I name one. If it is a nutrition label, read it. Reply with only one line per food, no total line and no ranges, exactly like this: name | calories | protein in grams';
const question = d => ASK + (d ? '. My description: ' + d : '');
// items: [{n, cal, p, size, warn, code}] where cal and p are for one
function choose(items, src, quiet, more) {
  picks = {day: fday(), ...more, src, items: items.map(x => ({warn: [], qty: 1, size: '', ...x}))};
  if (quiet) { render(); return toast('Your meal is ready. Check it in Food.'); } // you moved on: no jumping back
  tab = 'food'; sub = ''; render(); $('#pick')?.scrollIntoView({block: 'start'});
}
// The photo being read is also kept in storage, so Lift can finish it if the iPhone closes Lift meanwhile.
const PEND = 'lift.pending';
function dropShot() { if (shot?.url?.startsWith('blob:')) URL.revokeObjectURL(shot.url); shot = null; localStorage.removeItem(PEND); }
async function getJSON(url) {
  const r = await fetch(url, {signal: AbortSignal.timeout(12000)});
  if (!r.ok && r.status !== 404) throw new Error(r.status);
  return r.json();
}
async function lookup(code) { // true when it was found
  code = String(code).replace(/[^0-9]/g, '');
  if (![8, 12, 13].includes(code.length) || !SCAN.checkOk(code)) { toast('That number does not look like a barcode. Check the digits.'); return false; }
  if (S.codes[code]) { choose([{...S.codes[code], code}], 'Your own numbers from last time'); return true; }
  toast('Looking it up...');
  const empty = {n: '', cal: null, p: null, size: '1 serving', code};
  try {
    const x = R.parseOFF(await getJSON(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=product_name,brands,serving_size,serving_quantity,nutriments`));
    toast(x ? 'Found it. Check it against the label.' : 'Not in the list. Type it from the label once and Lift remembers it.');
    choose([x ? {...x, code} : empty], x ? 'Open Food Facts (typed in by people, so check the label)' : 'Not found. Type it from the label, or ask Claude with your photo.');
    return !!x;
  } catch { toast('Could not look it up. Check your signal, or type it in.'); choose([empty], 'No connection'); return false; }
}
async function findMenu() {
  rq = ($('#rq').value || '').trim();
  const url = R.menuUrl(rq), mine = ++asked;
  if (!url) return toast('Type a restaurant and a food.');
  found = 'Searching...'; render();
  let out;
  try { out = R.menuRows(await getJSON(url), rq); } catch { out = 'Could not search. Check your signal.'; }
  if (mine !== asked) return; // a newer search is running
  found = Array.isArray(out) && !out.length ? 'Nothing found. Try fewer words, or ask Claude.' : out;
  if (tab === 'food') render();
}

// One photo for everything: a barcode is read here for free; a meal goes to the Claude app.
async function onPhoto(file) {
  dropShot(); picks = null; sub = '';
  const me = shot = {url: URL.createObjectURL(file), file, desc: '', day: fday(), code: null, ready: false};
  render();
  try {
    const b = await createImageBitmap(file);
    me.code = SCAN.readImage(pixels(b, b.width, b.height, 1), 60) || SCAN.readImage(pixels(b, b.width, b.height, 0.35), 60);
    me.bitmap = b;
  } catch { me.bad = true; }
  me.ready = true;
  if (shot === me) { if (tab === 'food') render(); }
}
// The question is written under the picture, so the photo alone is enough to send.
function photoFor(me) {
  const b = me.bitmap, k = Math.min(1, 1400 / Math.max(b.width, b.height)), w = Math.max(700, Math.round(b.width * k)), h = Math.round(b.height * k), c = document.createElement('canvas'), x = c.getContext('2d');
  const font = '26px sans-serif'; x.font = font;
  const lines = []; let line = '';
  for (const word of question(me.desc).split(/\s+/)) { if (line && x.measureText(line + ' ' + word).width > w - 40) { lines.push(line); line = word; } else line = line ? line + ' ' + word : word; }
  lines.push(line);
  c.width = w; c.height = h + 30 + lines.length * 36;
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(b, (w - b.width * k) / 2, 0, b.width * k, h);
  x.fillStyle = '#000'; x.font = font;
  lines.forEach((l, i) => x.fillText(l, 20, h + 40 + i * 36));
  const bin = atob(c.toDataURL('image/jpeg', 0.85).split(',')[1]); // no waiting, so the share menu still counts as your tap
  return new File([Uint8Array.from(bin, ch => ch.charCodeAt(0))], 'lift-food.jpg', {type: 'image/jpeg'});
}
async function toClaude(data, desc) {
  navigator.clipboard?.writeText(question(desc)).catch(() => {});
  if (!navigator.share || (data.files && !navigator.canShare?.(data))) { toast('Sharing does not work here. Your question is copied: open Claude, add the photo and paste.'); S.wait = {desc, t: Date.now()}; save(); return render(); }
  try { await navigator.share(data); } catch (err) { if (err.name !== 'AbortError') toast('The share menu did not open. Try again.'); return; }
  S.wait = {desc, t: Date.now()}; dropShot(); picks = null; sub = ''; save(); render();
}
async function processShot() {
  if (!shot?.ready) return;
  if (shot.bad) return toast('That photo could not be opened. Take another.');
  if (shot.code) { const me = shot, ok = await lookup(shot.code); if (shot === me) { if (ok) dropShot(); else shot.code = null; render(); } return; }
  if (!gem()) { tab = 'prog'; openSecs.add('ai'); render(); $('#sec-ai')?.scrollIntoView(); return toast('Set up Photo AI first. It is free and takes a minute.'); }
  const me = shot; me.busy = true; me.err = ''; render();
  gemNote = t => { me.note = t; if (shot === me && tab === 'food') { const el = $('#busynote'); if (el) el.textContent = t; } };
  me.b64 ||= jpeg64(me.bitmap, 1024);
  try { localStorage.setItem(PEND, JSON.stringify({desc: me.desc, b64: me.b64, day: me.day, t: Date.now()})); } catch {}
  const out = await askGem(me.desc, me.b64), more = {day: me.day || today(), redo: {desc: me.desc, b64: me.b64}};
  if (!out) localStorage.removeItem(PEND);
  gemNote = null; me.busy = false;
  if (shot !== me) return;
  me.err = out ? '' : gemLast;
  const away = tab !== 'food' || sub !== '';
  if (out) { if (out.items.length) dropShot(); fromGem(out, 'photo', away, more); render(); } else { if (away) toast(gemLast); render(); }
}
function useAnswer(text) {
  const {items, bad} = R.parseFood(text);
  if (!items.length) return toast('No food found in that. Copy Claude\'s whole answer and try again.');
  S.wait = null; save(); $('#toast').classList.remove('show');
  choose(items, 'Claude\'s estimate' + (bad ? `. ${bad} line${bad > 1 ? 's' : ''} could not be read, so check nothing is missing.` : ''));
}

function photoCard() {
  return `<div class="card" style="margin-top:14px"><img class="shot" src="${shot.url}" alt="Your photo">
    <div class="sub" style="margin:8px 0">${!shot.ready ? 'Looking for a barcode...' : shot.code ? `Barcode found: ${shot.code}` : shot.busy ? `<span id="busynote">${esc(shot.note || 'Gemini is reading your photo...')}</span>` : 'Add a quick description, then tap Process. Gemini reads it right here, free.'}</div>
    ${shot.err ? `<div class="down" style="font-size:14px;margin-bottom:8px">${esc(shot.err)}</div>` : ''}
    <textarea data-desc="1" rows="2" placeholder="Quick description, like 6 oz chicken, 1 cup rice, no oil" aria-label="Description">${esc(shot.desc)}</textarea>
    <button class="btn" style="margin-top:8px" data-act="process" ${shot.ready && !shot.busy ? '' : 'disabled'}>${!shot.ready ? 'Reading...' : shot.busy ? 'Working...' : shot.code ? 'Look it up' : gem() ? 'Process' : 'Set up Photo AI'}</button>
    <div class="row" style="margin-top:6px"><button class="link" data-act="shotx">Cancel</button>${shot.ready && shot.code ? '<button class="link" data-act="nocode">Ask Claude instead</button>' : ''}</div></div>`;
}
function waitCard() {
  return !S.wait || picks ? '' : `<div class="card" style="border-color:var(--accent);margin-top:14px"><div class="name">Waiting for Claude's answer</div>
    <div class="sub" style="margin:6px 0">In Claude, send the photo. Copy the answer, come back, and tap Paste answer.</div>
    <button class="btn" data-act="pastein">Paste answer</button>
    <textarea id="ans" rows="2" style="margin-top:8px" placeholder="Or hold here and paste" aria-label="Claude's answer"></textarea>
    <div class="row" style="margin-top:6px"><button class="link" data-act="waitx">Cancel</button><button class="link" data-act="useans">Use what I pasted</button></div></div>`;
}
function checkCard() {
  if (!picks) return '';
  const v = (x, k) => x[k] == null ? '' : Math.round(x[k] * x.qty), sum = k => picks.items.reduce((a, x) => a + (v(x, k) || 0), 0);
  return `<div class="card" id="pick" style="border-color:var(--accent);margin-top:14px"><div class="name">${picks.edit != null ? 'Change this' : `Check and add${picks.day !== today() ? ` to ${dayName(picks.day)}` : ''}`}</div><div class="sub">${esc(picks.src)}</div>
    ${picks.items.map((x, i) => `<div class="item">${x.warn.map(w => `<div class="down" style="font-size:14px">${esc(w)}</div>`).join('')}
      <label>Food<input data-p="n" data-i="${i}" value="${esc(x.n)}"></label>
      <div class="grid3" style="margin-top:8px"><label>How many<input type="number" step="any" inputmode="decimal" data-p="qty" data-i="${i}" value="${x.qty}"></label>
        <label>Calories<input type="number" step="any" inputmode="decimal" data-p="cal" data-i="${i}" value="${v(x, 'cal')}"></label><label>Protein (g)<input type="number" step="any" inputmode="decimal" data-p="p" data-i="${i}" value="${v(x, 'p')}"></label></div>
      <div class="row"><span class="sub">${x.size ? 'One is ' + esc(x.size) + '. ' : ''}<span id="rng-${i}">${likely(x)}</span></span>${picks.items.length > 1 ? `<button class="link" data-act="pdrop" data-i="${i}">Remove</button>` : ''}</div></div>`).join('')}
    ${picks.redo ? `<div class="item"><div class="sub">${esc(picks.ask || 'Something off? Add a detail and Gemini looks again.')}</div><div class="row" style="margin-top:6px"><input id="more" placeholder="Like cooked in butter, ate half" aria-label="More detail"><button class="chip" data-act="redo" ${picks.busy ? 'disabled' : ''}>${picks.busy ? 'Looking...' : 'Look again'}</button></div></div>` : ''}
    ${picks.items.length > 1 ? `<div class="name" id="psum">${sum('cal')} calories · ${sum('p')} g protein</div>` : ''}
    <div class="grid2" style="margin-top:10px"><button class="btn ghost" data-act="pcancel">Cancel</button><button class="btn" data-act="padd">${picks.edit != null ? 'Save' : 'Add'}</button></div></div>`;
}
const likely = x => x.hi ? `Likely ${nf(x.lo * x.qty)} to ${nf(x.hi * x.qty)}.` : '';
function viewLook() {
  const list = Array.isArray(found) ? found.map((x, i) => `<button class="res" data-act="mpick" data-i="${i}"><span>${esc(x.n)}</span><span class="sub">${x.cal} cal${x.p == null ? '' : ` · ${x.p} g`}</span></button>`).join('') : found ? `<div class="sub" style="margin-top:10px">${esc(found)}</div>` : '';
  return `<header><div><button class="link" style="padding:0;color:var(--accent)" data-act="lookx">Back to Food</button><h1>Look up food</h1></div></header>${otherDay()}
    <div class="card"><input id="rq" value="${esc(rq)}" placeholder="Like chipotle chicken" aria-label="Food or restaurant" enterkeyhint="search">
      <div class="grid2" style="margin-top:8px"><button class="btn" data-act="find">Search</button><button class="btn ghost" data-act="askmenu">Ask AI</button></div>
      <div class="sub" style="margin-top:8px">Search: 96 big US chains, numbers from 2018. Ask AI: any food or restaurant, Gemini's estimate (free).</div>${list}</div>
    <h2>Type it in</h2><div class="card"><input id="fn" placeholder="What did you eat?" aria-label="Food">
      <div class="grid2" style="margin-top:8px"><input id="fc" type="number" inputmode="numeric" placeholder="Calories" aria-label="Calories"><input id="fp" type="number" inputmode="numeric" placeholder="Protein (g)" aria-label="Protein"></div>
      <button class="btn" style="margin-top:10px" data-act="addfood">Add</button></div>
    <h2>Barcode</h2><div class="card grid2"><button class="btn ghost" data-act="scan">Scan</button><button class="btn ghost" data-act="scantype">Type the number</button></div>`;
}

let cam = null, lastCode = '';
async function openScan() {
  $('#toast').classList.remove('show'); $('#scan').hidden = false; $('#scanmsg').textContent = 'Barcode: hold it in the box and it reads by itself. Meal: tap the white button.'; lastCode = '';
  const me = cam = {on: true};
  try {
    const st = await navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: {ideal: 'environment'}, width: {ideal: 1920}, height: {ideal: 1080}}});
    if (!me.on) return st.getTracks().forEach(t => t.stop()); // closed while asking
    me.stream = st;
    const v = $('#cam'); v.srcObject = st; await v.play();
    scanLoop(me);
  } catch { if (me.on) $('#scanmsg').textContent = 'Lift needs your OK to use the camera. Allow it when asked, or tap Upload.'; }
}
function closeScan() { if (cam) { cam.on = false; cam.stream?.getTracks().forEach(t => t.stop()); cam = null; } $('#cam').srcObject = null; $('#scan').hidden = true; }
function pixels(src, w, h, crop) {
  const k = Math.min(1, 1600 / w), sh = Math.round(h * crop), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(sh * k);
  const x = c.getContext('2d', {willReadFrequently: true});
  x.drawImage(src, 0, (h - sh) / 2, w, sh, 0, 0, c.width, c.height);
  return x.getImageData(0, 0, c.width, c.height);
}
function scanLoop(me) {
  if (!me.on) return;
  const v = $('#cam');
  if (v.readyState >= 2 && v.videoWidth) {
    const code = SCAN.readImage(pixels(v, v.videoWidth, v.videoHeight, 0.6), 16);
    if (code && code === lastCode) { closeScan(); return lookup(code); } // the same answer twice in a row
    if (code) lastCode = code;
  }
  setTimeout(() => scanLoop(me), 120);
}
// The white button takes the photo inside Lift, from the live camera.
function snap() {
  const v = $('#cam');
  if (!cam?.stream || !v.videoWidth) return toast('The camera is not ready. Upload a photo instead.');
  const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  c.toBlob(b => { closeScan(); if (b) onPhoto(new File([b], 'photo.jpg', {type: 'image/jpeg'})); else toast('Could not take the photo. Try again.'); }, 'image/jpeg', 0.9);
}
document.addEventListener('visibilitychange', () => { if (document.hidden && cam?.stream) closeScan(); });
document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.id === 'rq') { ev.preventDefault(); ev.target.blur(); findMenu(); } });

// ----- progress -----
// Drop-down sections. What is open stays open when the page redraws.
const openSecs = new Set();
const sec = (id, title, right, body) => `<details class="card sec" id="sec-${id}" data-sec="${id}" ${openSecs.has(id) ? 'open' : ''}><summary class="row"><span class="name">${title}</span><span class="secr">${right}<i class="chev"></i></span></summary>${body}</details>`;
document.addEventListener('toggle', ev => { const k = ev.target.dataset?.sec; if (k) ev.target.open ? openSecs.add(k) : openSecs.delete(k); }, true);

function viewProg() {
  const st = R.streak(S, today()), days = Object.keys(S.log).filter(d => Object.values(S.log[d].ex).some(R.done)).sort().reverse();
  const show = (e, x) => (x.w != null ? `${x.w} ${wUnit(e)} · ` : '') + x.sets.map(v => v ?? '-').join(', ') + (x.feel ? ` · ${{easy: 'too easy', zone: 'in zone 2', hard: 'too hard'}[x.feel]}` : '') + (x.effort ? ` · effort ${x.effort}` : '');
  let ups = 0, downs = 0;
  const exRow = e => {
    const ds = days.filter(d => R.done(S.log[d].ex[e.id]));
    if (!ds.length) return '';
    const t = goalFor(e, R.addDays(today(), 1)), up = t.note.startsWith('up'), down = !up && !!t.note, k = 'ex-' + e.id;
    if (up) ups++; if (down) downs++;
    const next = R.grows(e) && t.v != null ? `${t.v}${R.usesW(e) ? ' ' + wUnit(e) : U[e.unit] || ''}` : '';
    return `<details class="exrow" data-sec="${k}" ${openSecs.has(k) ? 'open' : ''}><summary class="row"><span>${esc(e.name)}</span><span class="secr"><b>${next}</b>${up ? '<span class="up">▲</span>' : down ? '<span class="down">▼</span>' : ''}<i class="chev"></i></span></summary>
      <div class="hist">${ds.slice(0, 26).map(d => `<div class="row target"><span>${fmt(d)}</span><span>${esc(show(e, S.log[d].ex[e.id]))}</span></div>`).join('')}</div></details>`;
  };
  const seen = new Set();
  const logs = PLAN.days.map(d => { const rows = d.ex.filter(e => !seen.has(e.id) && seen.add(e.id)).map(exRow).join(''); return rows ? `<div class="dayh">${d.day} · ${esc(d.title)}</div>${rows}` : ''; }).join('');
  const begin = allEx().filter(e => e.prog !== 'tempo' && (R.usesW(e) || (e.prog === 'manual' && !e.parts)) && !days.some(d => R.done(S.log[d].ex[e.id]) && S.log[d].ex[e.id].w != null));
  const g = gem(), ab = R.abWeek(S, today());
  return `<header><div><h1>Progress</h1></div></header>
    <div class="card"><div class="sub">Streak</div><div class="big">${st.n} <span style="font-size:22px">day${st.n === 1 ? '' : 's'}</span></div>
      <div class="sub" style="margin:8px 0 12px">Best: ${st.best} · Revives left this month: ${st.left} of 4</div>${dots(today())}
      <div class="sub">A missed day uses a revive by itself (hollow dot).</div></div>
    ${sec('log', 'Exercise weights', logs ? (ups ? `<span class="up">▲ ${ups}</span>` : '') + (downs ? `<span class="down">▼ ${downs}</span>` : '') : 'None yet',
      logs ? `<div class="sub" style="margin-top:6px">Next weight on the right. Tap an exercise for its history.</div>${logs}` : '<div class="sub" style="margin-top:6px">Log a workout and it shows here.</div>')}
    ${begin.length ? sec('start', 'Starting weights', `${begin.length} left`, `<div class="sub" style="margin:6px 0">What you lift now. Once you log an exercise, it leaves this list.</div>${begin.map(e =>
      `<label class="row" style="padding-top:8px;color:var(--text);font-size:15px"><span>${esc(e.name)}</span><input class="w-in" style="flex:none" type="number" step="any" inputmode="decimal" placeholder="${e.prog === 'speed' ? 'mph' : PLAN.unit}" data-start="${e.id}" value="${S.start[e.id] ?? ''}"></label>`).join('')}`) : ''}
    ${sec('ai', 'Photo AI', g ? 'On' : 'Off', `${g ? `<div class="row" style="margin-top:8px"><span>Google Gemini (${esc(g.model)}${g.api === 'ix' ? ', new way' : ''})</span><button class="chip" data-act="gemoff">Remove key</button></div>`
      : `<div class="sub" style="margin-top:6px">Reads meal photos inside Lift, free.</div><ol class="parts"><li>Open <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style="color:var(--accent)">Google AI Studio</a> and sign in with Google.</li><li>Tap Create API key and copy it.</li><li>Paste it here and tap Save.</li></ol>
      <div class="row"><input id="gk" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste your key" aria-label="Gemini key"><button class="chip" data-act="gemsave">Save</button></div>${gemErr ? `<div class="down" style="font-size:14px;margin-top:8px">${esc(gemErr)}</div>` : ''}`}
      <div class="sub" style="margin-top:8px">Free, with a daily limit. Google may use these photos and descriptions to improve its products. Numbers you fix are sent with later photos, so it learns your food. The key stays on this phone and is never in your backup.</div>`)}
    ${sec('wid', 'Widget', !S.widget ? 'Off' : S.sendErr ? '<span class="down">Not sending</span>' : 'On', `<div class="row" style="margin-top:8px;justify-content:flex-start"><button class="chip" data-act="copyw">Copy script</button>${S.widget ? '<button class="chip" data-act="wsend">Send now</button><button class="chip" data-act="woff">Turn off</button>' : ''}</div>
      <div class="sub" style="margin-top:8px">${S.widget ? (S.sent ? 'Last sent ' + new Date(S.sent.t).toLocaleString([], {weekday: 'short', hour: 'numeric', minute: '2-digit'}) + '.' : 'Nothing sent yet.') + (S.sendErr ? ' Last try failed: ' + esc(S.sendErr) + '.' : '') : ''}</div>
      <div class="sub">To set it up, with the free Scriptable app:</div><ol class="parts"><li>Tap Copy script.</li><li>In Scriptable: + at the top right, paste, name it Lift Streak, Done.</li><li>On your home screen: hold, Edit, Add Widget, Scriptable, small or medium.</li><li>Hold the widget, Edit Widget, choose Lift Streak.</li></ol>
      <div class="sub">One square a day, one column a week. Brighter means more of that day's workout done; an outline is a revive. It sends only your streak, how much of each day's workout you did, and workout names, through ntfy.sh.</div>`)}
    ${sec('set', 'Settings', `Week ${ab}`, `<div class="row" style="margin-top:8px"><span>This is week ${ab}</span><button class="chip" data-act="flip">Switch to ${ab === 'A' ? 'B' : 'A'}</button></div>
      <div class="row" style="margin-top:12px"><span>Backup</span><span><button class="chip" data-act="backup">Copy</button> <button class="chip" data-act="restore">Restore</button></span></div>
      <div class="sub" style="margin-top:8px">Your data is only on this phone. Copy it now and then, and paste it in Notes.</div>`)}`;
}

// ----- wiring -----
function render() {
  if (seenDay !== today()) { seenDay = today(); day = null; foodDay = null; } // a new day opens on its own workout
  $('#app').innerHTML = tab === 'work' ? viewWork() : tab === 'food' ? (sub === 'look' ? viewLook() : viewFood()) : viewProg();
  document.querySelectorAll('nav button').forEach(b => { b.classList.toggle('on', b.dataset.tab === tab); b.classList.toggle('dot', b.dataset.tab === 'food' && tab !== 'food' && !!(picks || shot?.busy)); });
}
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 4500); }
const prune = (s, id) => { const l = S.log[s]; if (l && l.ex[id] && !R.done(l.ex[id])) { delete l.ex[id]; if (!Object.values(l.ex).some(R.done)) l.finished = false; } };

document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act, e = byId(b.dataset.id), i = +b.dataset.i, s = date();
  if (a === 'tab') { closeScan(); sub = ''; if (!shot && !picks) foodDay = null; tab = b.dataset.tab; day = null; scrollTo(0, 0); return render(); }
  if (a === 'wk') { day = R.addDays(date(), +b.dataset.n); if (day === today()) day = null; return render(); }
  if (a === 'day') { day = b.dataset.d; tab = 'work'; scrollTo(0, 0); return render(); }
  if (a === 'finish') return finish();
  if (a === 'reopen') S.log[s].finished = false;
  if (e && !editable(s)) return;
  if (a === 'set') { const x = entry(e, s), v = x.sets[i], st = e.prog === 'sec' ? 5 : 1;
    x.sets[i] = v == null ? x.goal : !countsDown(e) || v - st <= 0 ? null : v - st; }
  if (a === 'all') { // closes the exercise; sets you did not tap stay not done
    const x = peek(e, s);
    if (!R.done(x)) return toast(isRun(e) ? 'Add your minutes first.' : e.reps === 'fail' ? 'Type what you got in each set first.' : `Tap each ${isRound(e) ? 'round' : 'set'} you did first.`);
    if (R.usesW(e) && x.w == null && noW !== e.id + s) { noW = e.id + s; return toast(`Add the ${e.prog === 'speed' ? 'speed' : 'weight'} you used, or tap All done again.`); }
    entry(e, s).shut = true;
  }
  if (a === 'unshut') entry(e, s).shut = false;
  if (a === 'clear') { const x = entry(e, s); x.sets = x.sets.map(() => null); x.feel = ''; x.effort = ''; x.shut = false; prune(s, e.id); }
  if (a === 'feel') { const x = entry(e, s); x.feel = x.feel === b.dataset.k ? '' : b.dataset.k; if (x.sets[0] == null) x.sets[0] = e.reps; }
  if (a === 'look') { sub = 'look'; found = null; scrollTo(0, 0); return render(); }
  if (a === 'lookx') { sub = ''; scrollTo(0, 0); return render(); }
  if (a === 'process') { processShot(); return; }
  if (a === 'gemsave') { gemSetup($('#gk').value); return; }
  if (a === 'gemoff') { localStorage.removeItem(GKEY); toast('Key removed from this phone.'); }
  if (a === 'shotx') { dropShot(); return render(); }
  if (a === 'nocode') { shot.code = null; return render(); }
  if (a === 'scan' || a === 'photo') { openScan(); return; }
  if (a === 'snap') { snap(); return; }
  if (a === 'scanclose') { closeScan(); return; }
  if (a === 'scantype') { const n = prompt('Type the numbers under the barcode.'); if (n) { closeScan(); lookup(n); } return; }
  if (a === 'find') { findMenu(); return; }
  if (a === 'askmenu') { rq = ($('#rq').value || '').trim(); if (!rq) return toast('Type the food first.'); b.disabled = true; b.textContent = 'Asking...'; askGem(rq + ' (no photo)').then(out => { if (out) fromGem(out, 'description', false, {redo: {desc: rq + ' (no photo)', b64: null}}); else { found = gemLast; render(); } }); return; }
  if (a === 'pastein') { (navigator.clipboard?.readText ? navigator.clipboard.readText() : Promise.reject()).then(useAnswer, () => { toast('Hold in the box below and tap Paste.'); $('#ans')?.focus(); }); return; }
  if (a === 'useans') { useAnswer($('#ans').value); return; }
  if (a === 'waitx') S.wait = null;
  if (a === 'mpick') return choose([found[i]], 'MenuStat, New York City Health Department');
  if (a === 'pcancel') { picks = null; return render(); }
  if (a === 'pdrop') { picks.items.splice(i, 1); return render(); }
  if (a === 'padd') {
    if (picks.items.some(x => x.cal == null)) return toast('Add the calories first.');
    let total = 0;
    const adds = [], day = picks.day, edit = picks.edit;
    for (const x of picks.items) {
      const n = (x.n || 'Food').trim(), cal = Math.round(x.cal * x.qty), p = Math.round((x.p || 0) * x.qty);
      adds.push({n: x.qty === 1 ? n : `${n} × ${x.qty}`, cal, p}); total += cal;
      if (x.g && (Math.abs(x.cal - x.g.cal) > Math.max(15, x.g.cal * 0.05) || Math.abs((x.p || 0) - x.g.p) > 3)) // you fixed the scanner: remember it for next time
        S.fixes = [{n, size: x.size, cal: Math.round(x.cal), p: Math.round(x.p || 0)}, ...S.fixes.filter(f => f.n.toLowerCase() !== n.toLowerCase())].slice(0, 25);
      if (x.code) S.codes[x.code] = {n, cal: x.cal, p: x.p, size: x.size};
    }
    const l = S.food[day] ||= [];
    if (edit != null) l.splice(edit, 1, ...adds); else l.push(...adds);
    picks = null; if (edit == null) dropShot(); toast(edit != null ? 'Saved.' : `Added ${nf(total)} calories${day === today() ? '' : ' to ' + dayName(day)}.`);
  }
  if (a === 'redo') { const p = picks, more = ($('#more').value || '').trim(); if (!more) return toast('Add a detail first.');
    p.redo.desc = [p.redo.desc, more].filter(Boolean).join('. '); p.busy = true; render();
    askGem(p.redo.desc, p.redo.b64).then(out => { p.busy = false; if (picks !== p) return; if (out && out.items.length) fromGem(out, p.what, tab !== 'food', {day: p.day, redo: p.redo}); else render(); }); return; }
  if (a === 'fday') { foodDay = b.dataset.d === today() ? null : b.dataset.d; if (picks?.edit != null) picks = null; return render(); }
  if (a === 'fedit') { const f = S.food[fday()][i]; picks = {day: fday(), edit: i, src: 'Fix the name or numbers, then tap Save.', items: [{n: f.n, cal: f.cal, p: f.p, qty: 1, size: '', warn: []}]}; render(); $('#pick')?.scrollIntoView({block: 'start'}); return; }
  if (a === 'copyw') { if (!widgetText) return toast('Not ready yet. Try again in a moment.');
    S.topic ||= newTopic(); S.widget = true; S.sent = null;
    navigator.clipboard.writeText(widgetText.replace('__TOPIC__', S.topic)).then(() => toast('Copied. Paste it in Scriptable.'), () => toast('Could not copy.')); }
  if (a === 'wsend') { S.sent = null; S.sendErr = ''; pushWidget().then(() => { toast(S.sendErr ? 'Could not send: ' + S.sendErr : 'Sent. The widget picks it up within about 15 to 30 minutes.'); render(); }); return; }
  if (a === 'woff') { S.widget = false; S.topic = null; S.sent = null; toast('Widget off. Delete the script in Scriptable too.'); }
  if (a === 'flip') S.flip = !S.flip;
  if (a === 'backup') { navigator.clipboard.writeText(JSON.stringify(S)).then(() => toast('Copied. Paste it in Notes.'), () => toast('Could not copy.')); return; }
  if (a === 'restore') { const t = prompt('Paste your backup. It replaces what is on this phone.'); if (!t) return;
    try { const n = JSON.parse(t); if (!n.log || !n.me || !n.anchor) throw 0; S = Object.assign(blank(), n); toast('Restored.'); } catch { return toast('That is not a backup.'); } }
  if (a === 'addfood') { const n = $('#fn').value.trim() || 'Food', cal = Math.max(0, +$('#fc').value || 0), p = Math.max(0, +$('#fp').value || 0);
    if (!cal && !p) return toast('Add calories or protein.');
    (S.food[fday()] ||= []).push({n, cal, p}); sub = ''; toast(`Added ${cal} calories.`); }
  if (a === 'meal') (S.food[fday()] ||= []).push({...S.meals[i]});
  if (a === 'delfood') { S.food[fday()].splice(i, 1); if (picks?.edit != null) picks = null; }
  if (a === 'star') { const f = S.food[fday()][i]; if (!S.meals.some(m => m.n === f.n)) S.meals.push({...f}); toast(`${f.n} saved to quick add.`); }
  if (a === 'bw') { const lb = +$('#bw').value; if (!(lb > 0)) return;
    const was = +(S.body[S.body.length - 1] || S.me).lb || 0;
    if (was && Math.abs(lb - was) > was * 0.06 && warnLb !== lb) { warnLb = lb; return toast(`That is ${Math.round(Math.abs(lb - was))} lb ${lb > was ? 'more' : 'less'} than last time. If it is right, tap Save again.`); }
    S.body = S.body.filter(x => x.date !== today()); S.body.push({date: today(), lb}); S.me.lb = lb;
    weekly(); }
  save(); render();
});
document.addEventListener('change', ev => {
  const t = ev.target, k = t.dataset.in, e = byId(t.dataset.id);
  if (t.dataset.me) { S.me[t.dataset.me] = t.tagName === 'SELECT' ? t.value : t.value === '' ? null : +t.value; save(); return render(); }
  if (t.dataset.file) { const f = t.files[0]; t.value = ''; closeScan(); if (f) { tab = 'food'; sub = ''; onPhoto(f); } return; }
  if (t.dataset.p && picks) { const k2 = t.dataset.p, v2 = t.value === '' ? null : +t.value, x2 = picks.items[+t.dataset.i];
    if (k2 === 'n') x2.n = t.value;
    else if (k2 === 'qty') { x2.qty = v2 > 0 ? v2 : 1; const rg = $('#rng-' + t.dataset.i); if (rg) rg.textContent = likely(x2); for (const c of ['cal', 'p']) $(`[data-p=${c}][data-i="${t.dataset.i}"]`).value = x2[c] == null ? '' : Math.round(x2[c] * x2.qty); }
    else x2[k2] = v2 == null || v2 < 0 ? null : v2 / x2.qty;
    const s2 = $('#psum'); if (s2) s2.textContent = ['cal', 'p'].map(k => picks.items.reduce((a, x) => a + Math.round((x[k] || 0) * x.qty), 0)).map((n, j) => n + (j ? ' g protein' : ' calories')).join(' · ');
    return; }
  if (t.dataset.start) { if (t.value === '') delete S.start[t.dataset.start]; else S.start[t.dataset.start] = +t.value; return save(); }
  if (!k || !e || !(editable(date()) || (k === 'w' && date() > today()))) return;
  const x = entry(e, date()), v = t.value === '' ? null : +t.value;
  if (k === 'w' && v == null && !R.done(x)) { prune(date(), e.id); save(); return render(); } // an emptied box goes back to the automatic weight
  if (k === 'w') { const aim = goalFor(e, date()).v; x.w = v; if (aim && v > aim * 2) toast(`${v} is more than double ${aim}. Check for a typo.`); }
  else if (k === 'txt') x.txt = t.value;
  else if (k === 'effort') x.effort = t.value;
  else x.sets[+k.slice(1)] = v;
  save();
});
document.addEventListener('input', ev => { if (ev.target.dataset.desc && shot) shot.desc = ev.target.value; });
document.addEventListener('visibilitychange', () => { if (!document.hidden && seenDay !== today()) render(); });
if (S.widget && !S.topic) S.widget = false; // set up before the widget updated itself
weekly();
if (S.wait && Date.now() - S.wait.t < 2 * 36e5) tab = 'food'; else S.wait = null; // back from Claude
// Back after the iPhone closed Lift in the middle of a photo: pick it up again.
try {
  const p0 = JSON.parse(localStorage.getItem(PEND) || 'null');
  if (p0 && p0.b64 && Date.now() - p0.t < 3 * 36e5 && gem()) { shot = {url: 'data:image/jpeg;base64,' + p0.b64, b64: p0.b64, desc: p0.desc || '', day: p0.day, ready: true, code: null, note: 'Finishing your last photo...'}; tab = 'food'; setTimeout(processShot, 300); }
  else localStorage.removeItem(PEND);
} catch { localStorage.removeItem(PEND); }
save(); render();
fetch('widget.js').then(r => r.text()).then(t => { widgetText = t; }, () => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
