// All the rules, with no screen code, so they can be tested with node (test.js).
// Saved data S: {anchor: Monday of the first A week, flip, start: {id: first weight}, log: {date: {finished, ex: {id: entry}}}, ...}
// entry: {w: weight or mph, goal: the target for each set, sets: [done or null], feel, effort, txt}
// Targets are worked out from the log each time, so fixing a logged day fixes everything after it.
const R = (() => {
  const iso = d => { const t = new Date(d); t.setMinutes(t.getMinutes() - t.getTimezoneOffset()); return t.toISOString().slice(0, 10); };
  const addDays = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return iso(d); };
  const dayIdx = s => (new Date(s + 'T12:00').getDay() + 6) % 7; // 0 = Monday
  const weekStart = s => addDays(s, -dayIdx(s));
  const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);
  const tidy = v => Math.round(v * 100) / 100;

  const abWeek = (S, s) => (Math.abs(daysBetween(S.anchor, weekStart(s)) / 7) + (S.flip ? 1 : 0)) % 2 ? 'B' : 'A';
  const exOn = (P, S, s) => P.days[dayIdx(s)].ex.filter(e => !e.ab || e.ab === abWeek(S, s));
  const done = x => !!x && x.sets.some(v => v != null);
  const grows = e => ['lb', 'sec', 'reps', 'speed', 'tempo'].includes(e.prog);
  const usesW = e => ['lb', 'speed', 'tempo'].includes(e.prog); // x.w = lb, mph or seconds per rep
  const baseGoal = e => typeof e.reps === 'number' ? e.reps : 1;
  const valueOf = (e, x) => usesW(e) ? x.w : x.goal;

  // Scheduled days for this exercise after `last` and before `s`.
  function missed(P, S, id, last, s) {
    let n = 0;
    for (let d = addDays(last, 1); d < s; d = addDays(d, 1)) if (exOn(P, S, d).some(e => e.id === id)) n++;
    return n;
  }

  // Every set hit: up one step. Not hit: same. One missed day: same.
  // Each missed day after that: down `drop`. Never under 85% of the best.
  function target(P, S, e, s) {
    const days = Object.keys(S.log).filter(d => d < s && done(S.log[d].ex[e.id])).sort();
    if (!grows(e)) {
      const last = days.length ? S.log[days[days.length - 1]].ex[e.id] : null;
      return {v: last?.w ?? S.start?.[e.id] ?? null, note: '', txt: last ? last.txt || '' : '', last};
    }
    const real = days.filter(d => valueOf(e, S.log[d].ex[e.id]) != null);
    if (!real.length) return {v: usesW(e) ? S.start?.[e.id] ?? e.start ?? null : baseGoal(e), note: ''};
    const lastDay = real[real.length - 1], x = S.log[lastDay].ex[e.id];
    let v = valueOf(e, x), note = '';
    if (e.unit === 'min') { // the run: what it felt like decides
      if (x.feel === 'easy') { v += e.step; note = `up ${e.step}`; }
      if (x.feel === 'hard') { v -= e.step; note = `down ${e.step}`; }
    } else if (x.sets.every(n => n != null && n >= (e.need || x.goal)) && !(e.prog === 'lb' && baseGoal(e) > x.goal) && !(e.max && v >= e.max)) { v += e.step; note = `up ${e.step}`; }
    // (when the plan asks for more reps than last time, the weight waits one time)
    const m = missed(P, S, e.id, lastDay, s);
    if (m >= 2) {
      const best = Math.max(...real.map(d => valueOf(e, S.log[d].ex[e.id])));
      const floor = Math.ceil(best * 0.85 / e.step - 1e-9) * e.step;
      const low = Math.max(floor, v - (m - 1) * (e.drop || e.step));
      if (low < v) { v = low; note = `down, ${m} missed`; }
    }
    if (e.prog === 'lb' && v % 5 === 2.5) v -= 2.5; // left over from the old 2.5 lb steps: back to a weight that can be loaded
    return {v: tidy(v), note};
  }

  // A day counts once it is finished. A past day also counts if any set was logged.
  const dayDone = (S, d, today) => { const l = S.log[d]; return !!l && Object.values(l.ex).some(done) && (!!l.finished || d < today); };
  // Streak = days in a row trained. Today never breaks it until it is over.
  // Up to REVIVES missed days a month are covered by themselves, but only when they save the streak (a long break uses none).
  const REVIVES = 4;
  function streak(S, today) {
    const done = Object.keys(S.log).filter(d => dayDone(S, d, today)).sort(), used = {}, revived = new Set(), mon = d => d.slice(0, 7);
    const span = (a, b) => { const out = []; for (let g = addDays(a, 1); g < b; g = addDays(g, 1)) out.push(g); return out; };
    const cover = gap => {
      const need = {};
      for (const g of gap) need[mon(g)] = (need[mon(g)] || 0) + 1;
      if (!Object.keys(need).every(m => (used[m] || 0) + need[m] <= REVIVES)) return false;
      for (const g of gap) { used[mon(g)] = (used[mon(g)] || 0) + 1; revived.add(g); }
      return true;
    };
    let run = 0, best = 0, prev = null;
    for (const d of done) {
      if (prev) { const gap = span(prev, d); if (gap.length && !cover(gap)) run = 0; }
      run++; best = Math.max(best, run); prev = d;
    }
    let through = prev || '';
    if (prev) { const gap = span(prev, today); if (gap.length) { if (cover(gap)) through = addDays(today, -1); else { run = 0; through = ''; } } }
    return {n: run, best, left: REVIVES - (used[mon(today)] || 0), through, revived};
  }

  // ----- food -----
  // Goal = resting + daily life + training really done + trim or build + what the scale has taught us.
  const LIFE = {sit: 1.3, some: 1.4, feet: 1.55}; // daily life without workouts, as a multiple of resting
  const KEEP = 0.72; // the body makes up for about 28% of training calories by burning less elsewhere (Careau 2021)
  const ten = v => Math.round(v / 10) * 10 || 0;
  const byDate = (a, b) => a.date < b.date ? -1 : 1;
  const weightNow = (S, day) => {
    const b = S.body.filter(x => x.date <= day && +x.lb > 0).sort(byDate), v = b.filter(x => x.date > addDays(day, -7)).map(x => +x.lb);
    if (v.length) return v.reduce((a, c) => a + c) / v.length;
    return +(b[b.length - 1] || S.body[0] || S.me).lb || 0;
  };
  const resting = (m, lb) => 10 * lb * 0.4536 + 6.25 * (m.ft * 12 + (+m.inch || 0)) * 2.54 - 5 * m.age + (m.sex === 'f' ? -161 : 5); // Mifflin-St Jeor
  // Trim (or build) until a little inside the range, so the goal does not jump back and forth at its edge.
  function phase(me, lb, prev) {
    const room = me.lo && me.hi ? Math.min(2, (me.hi - me.lo) / 3) : 2;
    if (me.hi && lb > me.hi - (prev === 'trim' ? room : 0)) return 'trim';
    if (me.lo && lb < me.lo + (prev === 'build' ? room : 0)) return 'build';
    return 'hold';
  }
  // Calories a day's workout adds. P.days has minutes and effort (MET); the run uses its own speed and minutes.
  function dayShare(P, S, d) {
    const l = S.log[d], all = exOn(P, S, d).length;
    return l && all ? Math.min(1, Object.values(l.ex).reduce((a, x) => a + (x.sets.length ? x.sets.filter(v => v != null).length / x.sets.length : 0), 0) / all) : 0;
  }
  function trainBurn(P, S, d, lb, planned) {
    const day = P.days[dayIdx(d)], kg = lb * 0.4536, run = exOn(P, S, d).find(e => e.unit === 'min');
    if (!run) return (day.met - 1) * kg * day.min / 60 * (planned ? 1 : dayShare(P, S, d)) * KEEP;
    const x = S.log[d] && S.log[d].ex[run.id];
    if (!planned && !done(x)) return 0;
    const mph = Math.min(12, (!planned && x.w) || target(P, S, run, d).v || 5.5), min = Math.min(240, planned ? run.reps : x.sets[0] || 0);
    return (mph >= 4.5 ? 0.9 : 0.55) * kg * mph * 1.609 * min / 60 * KEEP;
  }
  const firstLog = S => Object.keys(S.log).filter(d => Object.values(S.log[d].ex).some(done)).sort()[0];
  const lifeOf = m => LIFE[m.life] || LIFE.some;
  // A training day with nothing logged counts as a lazy day: no workout, and less moving around too (as if mostly sitting).
  function lazy(P, S, d, lb, first) {
    if (!first || d < first || Object.values((S.log[d] || {ex: {}}).ex).some(done) || trainBurn(P, S, d, lb, true) < 100) return 0;
    return resting(S.me, lb) * Math.min(0.1, lifeOf(S.me) - 1.2);
  }
  // Workout calories, and lazy-day calories to take off, over the days `ds` with weights `ws`. Days before the first log count as planned.
  function moved(P, S, ds, ws, lb) {
    const first = firstLog(S), all = ws.reduce((a, c) => a + c, 0);
    let train = 0, less = 0;
    ds.forEach((d, i) => { train += ws[i] / all * trainBurn(P, S, d, lb, !first || d < first); less += ws[i] / all * lazy(P, S, d, lb, first); });
    return {train, less};
  }
  const RECENT = [0.45, 0.2, 0.1, 0.07, 0.06, 0.06, 0.06]; // yesterday counts most, then the day before, and so on for 7 days
  function calGoal(P, S, day, now = day) {
    const m = S.me, lb = weightNow(S, day);
    if (!m.age || !m.ft || !lb || !m.sex) return null;
    const bmr = resting(m, lb), md = phase(m, lb, S.phase), l = S.log[day], first = firstLog(S);
    const {train: avg, less} = moved(P, S, RECENT.map((_, i) => addDays(day, -1 - i)), RECENT, lb);
    // Half from the last 7 days, half from today's own workout as its sets are logged: bigger days get more, skipped ones less.
    const full = trainBurn(P, S, day, lb, true), own = !first || day < first ? full : trainBurn(P, S, day, lb, false);
    const parts = {rest: ten(bmr), life: ten(bmr * (lifeOf(m) - 1)), train: ten(avg), day: ten((own - avg) / 2), lazy: ten(-less),
      aim: {trim: m.pace === 'steady' ? -500 : -250, hold: 0, build: 250}[md], learned: ten(S.calAdj || 0)};
    const all = Object.values(parts).reduce((a, c) => a + c, 0), floor = ten(bmr * 1.2); // never below this, given the training
    const cal = Math.max(floor, all), after = Math.max(floor, all - parts.day + ten((full - avg) / 2)); // after = once today's workout is done
    return {mode: md, cal, ...(day === now && !(l && l.finished) && after > cal ? {after} : {}), floor, low: all < floor, off: lazy(P, S, addDays(day, -1), lb, first) > 0, protein: Math.round(lb * 0.9 / 5) * 5, parts};
  }
  const eaten = (S, d) => (S.food[d] || []).reduce((a, f) => a + (+f.cal || 0), 0);
  function trend(S, from, to) { // weight change in lb a week (best-fit line), and how unsure it is
    const p = S.body.filter(b => b.date >= from && b.date <= to && +b.lb > 0).sort(byDate).map(b => ({d: b.date, x: daysBetween(from, b.date), y: +b.lb})), n = p.length;
    if (n < 4 || p[n - 1].x - p[0].x < 7) return null;
    const mx = p.reduce((a, q) => a + q.x, 0) / n, my = p.reduce((a, q) => a + q.y, 0) / n, sxx = p.reduce((a, q) => a + (q.x - mx) ** 2, 0);
    const k = p.reduce((a, q) => a + (q.x - mx) * (q.y - my), 0) / sxx, sse = p.reduce((a, q) => a + (q.y - my - k * (q.x - mx)) ** 2, 0);
    return {rate: k * 7, se: Math.max(0.8, Math.sqrt(sse / (n - 2))) / Math.sqrt(sxx) * 7, lb: my, n, from: p[0].d, to: p[n - 1].d};
  }
  // Once a week, learn from the scale. 1 lb a week = about 500 calories a day.
  // With enough food logged: what you logged minus what your weight did = what you really burn, in your own log's numbers.
  // So if photos or guesses run low or high, the goal shifts to match. Without it: the scale against the aim.
  // Few or jumpy weigh-ins count for less. At most 250 a week and 750 in all.
  function calCheck(P, S, today) {
    if (S.adjAt && daysBetween(S.adjAt, today) < 7) return null;
    const m = S.me, goal = calGoal(P, S, today), long = trend(S, addDays(today, -27), today), adj = +S.calAdj || 0;
    if (!goal || !long) return null;
    const aimAt = lb => ({trim: m.pace === 'steady' ? -1 : -0.5, hold: 0, build: 0.25}[phase(m, lb, S.phase)]);
    const bmr = resting(m, long.lb), span = daysBetween(long.from, long.to), days = [];
    for (let i = 0; i < span; i++) { const c = eaten(S, addDays(long.from, i)); if (c >= bmr * 0.8) days.push(c); } // a lower total is a day not fully logged
    let t = long, step, burn = null;
    const sure = q => 1 / (1 + (q.se * 500 / 200) ** 2);
    if (days.length >= 8 && days.length / span >= 0.6) {
      burn = days.reduce((a, c) => a + c, 0) / days.length - long.rate * 500;
      const ds = [...Array(span)].map((_, i) => addDays(long.from, i)), mv = moved(P, S, ds, ds.map(() => 1), long.lb);
      step = sure(long) * (burn - (bmr * lifeOf(m) + mv.train - mv.less) - adj);
    } else {
      t = trend(S, addDays(today, -13), today);
      if (!t) return null;
      const gap = t.rate - aimAt(t.lb);
      step = Math.abs(gap) < 0.2 ? 0 : -sure(t) * gap * 500;
    }
    step = Math.max(-250, Math.min(250, Math.abs(step) < 30 ? 0 : step));
    step = Math.max(-750, Math.min(750, adj + step)) - adj;
    const base = Object.values(goal.parts).reduce((a, c) => a + c, 0);
    if (step < 0) step = Math.max(step, Math.min(0, goal.floor - base)); // nothing to gain below the lowest goal
    return {adj: ten(step), rate: Math.round(t.rate * 100) / 100, aim: aimAt(t.lb), n: t.n, days: days.length, burn: burn && ten(burn)};
  }

  // ----- food lookups -----
  const numOr = v => v === '' || v == null || isNaN(+v) ? null : +v;
  // Open Food Facts answer -> {n, cal, p, size, warn}. People type these in, so odd numbers get a warning.
  function parseOFF(j) {
    const x = j && j.product;
    if (!x || !(j.status === 1 || String(j.status).startsWith('success'))) return null;
    const m = x.nutriments || {}, warn = [];
    let k100 = numOr(m['energy-kcal_100g']);
    if (k100 == null && numOr(m.energy_100g) != null) k100 = m.energy_100g / 4.184;
    const ks = numOr(m['energy-kcal_serving']), ps = numOr(m.proteins_serving), p100 = numOr(m.proteins_100g), g = numOr(x.serving_quantity);
    const brand = (Array.isArray(x.brands) ? x.brands[0] : String(x.brands || '').split(',')[0] || '').trim(), name = String(x.product_name || '').trim();
    const n = (brand && !name.toLowerCase().includes(brand.toLowerCase()) ? brand + ' ' : '') + name;
    let cal = null, p = null, size = '';
    if (ks != null) { cal = ks; p = ps != null ? ps : p100 != null && g ? p100 * g / 100 : null; size = String(x.serving_size || '1 serving'); }
    else if (k100 != null) { cal = k100; p = p100; size = '100 g'; warn.push('No serving size listed. These numbers are for 100 g.'); }
    if (cal == null) warn.push('No calories listed. Type them from the label.');
    else if (p == null) warn.push('No protein listed. Type it from the label.');
    if (ks != null && g && g < 10) warn.push('The serving size looks very small.');
    if (ks != null && k100 != null && g && Math.abs(ks - k100 * g / 100) > Math.max(15, ks * 0.25)) warn.push('The numbers do not agree with each other.');
    if (k100 != null && k100 > 920) warn.push('The calories look too high.');
    return {n: n.slice(0, 60) || 'Food', cal, p, size: size.slice(0, 40), warn};
  }
  // "mcdonalds big mac" -> a question for New York City's MenuStat data (96 chains, newest year 2018).
  function menuWords(text) {
    return String(text).toUpperCase().replace(/CHICK ?-?FIL ?-?A\b/g, 'CHICK FIL').replace(/['’.]/g, '').split(/[^A-Z0-9]+/)
      .filter(w => w && !['AND', 'THE', 'WITH', 'A', 'AT', 'FROM'].includes(w)).map(w => w.length > 3 && w.endsWith('S') ? w.slice(0, -1) : w).slice(0, 7);
  }
  function menuUrl(text) {
    const words = menuWords(text);
    if (!words.length) return null;
    const f = "upper(replace(replace(replace(restaurant_item_name,'''',''),'-',' '),'.',''))";
    const where = "year='2018' AND calories IS NOT NULL AND " + words.map(w => `${f} like '%${w}%'`).join(' AND ');
    return 'https://data.cityofnewyork.us/resource/qgc5-ecnb.json?' + new URLSearchParams({$select: 'restaurant,item_name,serving_size_household,calories,protein', $where: where, $limit: '300'});
  }
  function menuRows(rows, text = '') {
    const seen = new Set(), first = menuWords(text)[0] || '', away = r => r.n.toUpperCase().startsWith(first) ? 0 : 1; // the restaurant named first, first
    return rows.map(r => ({n: `${r.restaurant || ''} ${r.item_name || ''}`.trim().slice(0, 80), cal: numOr(r.calories), p: numOr(r.protein), size: String(r.serving_size_household || '1 order').slice(0, 40), warn: ['From 2018. The menu may have changed.'].concat(numOr(r.protein) == null ? ['No protein listed.'] : [])}))
      .filter(r => r.cal != null && r.cal <= 5000 && !seen.has(r.n + r.cal) && seen.add(r.n + r.cal)).sort((a, b) => away(a) - away(b) || a.n.length - b.n.length).slice(0, 30);
  }

  // ----- Google Gemini (free tier), for meal photos and food questions -----
  const num1 = {type: 'number'}, str1 = {type: 'string'};
  const GEM_SCHEMA = {type: 'object', properties: {items: {type: 'array', items: {type: 'object', properties: {name: str1, portion: str1, calories: num1, low: num1, high: num1, protein: num1}, required: ['name', 'portion', 'calories', 'low', 'high', 'protein']}}, ask: str1, note: str1}, required: ['items']};
  const GEM_RULES = 'You estimate calories and protein (grams) for a personal food log. The person\'s description beats the photo: use it for portions, cooking method, what was left uneaten, and the restaurant (use its published numbers if you know them). If you see a nutrition facts label, read its numbers per serving and multiply by the servings described. '
    + 'Work out each portion in grams or ounces first, using plates, cutlery, hands and packaging for scale, then the calories. Fat is what people miss: list cooking oil, butter, dressing, sauce, cheese and sweet drinks as their own items when you see them or the dish normally has them. List each food separately with its portion. No totals. '
    + 'calories is your single best estimate for that portion; low and high are the range you are 80% sure of. ask: one short question, only if the answer would change the total by more than 10%, otherwise empty. If there is no food, return no items and say why in note.';
  // fixes: numbers this person corrected before, so the same food comes out right next time
  const gemText = (desc, fixes) => GEM_RULES + ((fixes || []).length ? '\nNumbers this person corrected before. Use them when the same food shows up, scaled to the portion: ' + fixes.slice(0, 25).map(f => `${f.n}${f.size ? ` (${f.size})` : ''} = ${f.cal} calories, ${f.p} g protein`).join('; ') + '.' : '')
    + '\nDescription: ' + (String(desc || '').slice(0, 500) || 'none');
  function gemBody(desc, b64, think, fixes) {
    const parts = [{text: gemText(desc, fixes)}];
    if (b64) parts.push({inline_data: {mime_type: 'image/jpeg', data: b64}});
    return {contents: [{role: 'user', parts}], generationConfig: {responseMimeType: 'application/json', responseJsonSchema: GEM_SCHEMA, ...(think ? {thinkingConfig: {thinkingLevel: 'LOW'}} : {})}};
  }
  // The same question for Google's newer Interactions API (used when the older one refuses the key).
  function ixBody(model, desc, b64, think, fixes) {
    const input = [{type: 'text', text: gemText(desc, fixes)}];
    if (b64) input.push({type: 'image', data: b64, mime_type: 'image/jpeg'});
    return {model, input, response_format: {type: 'text', mime_type: 'application/json', schema: GEM_SCHEMA}, ...(think ? {generation_config: {thinking_level: 'low'}} : {})};
  }
  // Google's answer (either API) -> {items: [{n, cal, p, size}], note} or {err, code, reason}
  function parseGem(j) {
    if (Array.isArray(j)) j = j[0]; // some errors come wrapped in a list
    if (!j || typeof j !== 'object') return {err: 'No answer came back. Try again.'};
    if (j.error) return {err: String(j.error.message || 'Google said no.'), code: j.error.code, reason: (j.error.details || []).map(d => d.reason).find(Boolean) || j.error.status};
    if (j.promptFeedback && j.promptFeedback.blockReason) return {err: 'Google would not read this one.'};
    const c = (j.candidates || [])[0];
    const text = (Array.isArray(j.steps)
      ? j.steps.filter(st => st && st.type === 'model_output').flatMap(st => st.content || []).filter(x => x && x.type === 'text' && typeof x.text === 'string').map(x => x.text)
      : ((c && c.content && c.content.parts) || []).filter(p => !p.thought && typeof p.text === 'string').map(p => p.text)).join('').trim();
    if (!text) return {err: c && c.finishReason === 'SAFETY' ? 'Google would not read this one.' : 'No answer came back. Try again.'};
    let o;
    try { o = JSON.parse(text.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '')); } catch (e) { return {err: 'The answer could not be read. Try again.'}; }
    const items = (o && Array.isArray(o.items) ? o.items : []).slice(0, 20)
      .map(x => ({n: String((x && x.name) || 'Food').slice(0, 60), size: String((x && x.portion) || '').slice(0, 40), cal: Math.round(+x.calories), p: Math.round(+x.protein), lo: Math.round(+x.low), hi: Math.round(+x.high)}))
      .filter(x => isFinite(x.cal) && isFinite(x.p) && x.cal >= 0 && x.cal <= 5000 && x.p >= 0 && x.p <= 400)
      .map(({lo, hi, ...x}) => lo >= 0 && lo <= x.cal && hi >= x.cal && hi > lo && hi <= 8000 ? {...x, lo, hi} : x);
    const ask = String((o && o.ask) || '').trim().slice(0, 140);
    return {items, note: String((o && o.note) || '').slice(0, 200), ...(ask ? {ask} : {})};
  }
  // Free models to try in turn: Flash newest first, then Flash-Lite (lighter, usually less busy).
  function modelLadder(j) {
    const names = ((j && j.models) || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => String(m.name).replace(/^models\//, ''));
    const by = re => names.map(n => [n, re.exec(n)]).filter(x => x[1]).sort((a, b) => +b[1][1] - +a[1][1]).map(x => x[0]);
    return [...by(/^gemini-(\d+(?:\.\d+)?)-flash$/).slice(0, 2), ...by(/^gemini-(\d+(?:\.\d+)?)-flash-lite$/).slice(0, 2)];
  }
  // Newest plain Flash model the key can use.
  function pickModel(j) {
    const names = ((j && j.models) || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => String(m.name).replace(/^models\//, ''));
    const ver = names.map(n => [n, /^gemini-(\d+(?:\.\d+)?)-flash$/.exec(n)]).filter(x => x[1]).sort((a, b) => +b[1][1] - +a[1][1]);
    return ver.length ? ver[0][0] : names.includes('gemini-flash-latest') ? 'gemini-flash-latest' : null;
  }

  // What the home-screen widget needs: the streak, the last finished day and this week's dots.
  // A day's square: '.' not here yet, 0 nothing, r revived, 1 to 4 = how much of that day's workout was done.
  function dayLevel(P, S, d, today, revived) {
    if (d > today) return '.';
    if (!dayDone(S, d, today)) return revived.has(d) ? 'r' : '0';
    return String(Math.max(1, Math.min(4, Math.ceil(dayShare(P, S, d) * 4 - 1e-9))));
  }
  const WEEKS = 22; // squares sent to the widget (same number in widget.js)
  function widgetData(P, S, today) {
    const n = streak(S, today), mon = weekStart(today);
    // last = the last day the streak covers (trained or revived), so the widget keeps it alive
    const heat = Array.from({length: WEEKS * 7}, (_, i) => dayLevel(P, S, addDays(mon, i - (WEEKS - 1) * 7), today, n.revived)).join('');
    return {n: n.n, best: n.best, last: n.through, left: n.left, heat, mon, done: P.days.map((_, i) => dayDone(S, addDays(mon, i), today) ? 1 : 0).join(''), titles: P.days.map(d => d.title)};
  }
  // Lines like "Chicken bowl | 650 | 45" from Claude -> {items, bad}. bad = lines that looked like food but could not be read.
  function parseFood(text) {
    const items = []; let bad = 0;
    for (const l of String(text).split(/\r?\n/)) {
      const c = l.split('|').map(x => x.replace(/[*_`]/g, '').trim()).filter(x => x);
      if (c.length < 3 || /^[-: ]+$/.test(c[0]) || /^(sub)?totals?\b/i.test(c[0]) || /^(calories|cal|kcal)\b/i.test(c[1])) continue; // table lines, totals, headings
      const num = t => { const m = /^[~≈]?\s*([\d,]+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*([\d,]+(?:\.\d+)?))?\s*(?:k?cals?|calories|g|grams)?$/i.exec(t); if (!m) return null;
        const a = +m[1].replace(/,/g, ''), b = m[2] ? +m[2].replace(/,/g, '') : a; return Math.round((a + b) / 2); };
      const cal = num(c[1]), p = num(c[2]), n = c[0].replace(/^([-•]\s+|\d+[.)]\s+)/, '').slice(0, 60);
      if (cal == null || p == null || !n || cal > 5000 || p > 400 || items.length >= 20) { bad++; continue; }
      items.push({n, cal, p});
    }
    return {items, bad};
  }

  return {dayLevel, dayShare, trainBurn, phase, eaten, trend, resting, calCheck, modelLadder, gemBody, ixBody, parseGem, pickModel, parseOFF, menuWords, menuUrl, menuRows, widgetData, parseFood, iso, addDays, dayIdx, weekStart, daysBetween, abWeek, exOn, done, grows, usesW, baseGoal, missed, target, dayDone, streak, weightNow, calGoal};
})();
if (typeof module !== 'undefined') module.exports = R;
