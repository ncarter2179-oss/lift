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
  const grows = e => ['lb', 'sec', 'reps', 'speed'].includes(e.prog);
  const usesW = e => e.prog === 'lb' || e.prog === 'speed';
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
    if (!real.length) return {v: usesW(e) ? S.start?.[e.id] ?? null : baseGoal(e), note: ''};
    const lastDay = real[real.length - 1], x = S.log[lastDay].ex[e.id];
    let v = valueOf(e, x), note = '';
    if (e.unit === 'min') { // the run: what it felt like decides
      if (x.feel === 'easy') { v += e.step; note = `up ${e.step}`; }
      if (x.feel === 'hard') { v -= e.step; note = `down ${e.step}`; }
    } else if (x.sets.every(n => n != null && n >= x.goal)) { v += e.step; note = `up ${e.step}`; }
    const m = missed(P, S, e.id, lastDay, s);
    if (m >= 2) {
      const best = Math.max(...real.map(d => valueOf(e, S.log[d].ex[e.id])));
      const floor = Math.ceil(best * 0.85 / e.step - 1e-9) * e.step;
      const low = Math.max(floor, v - (m - 1) * (e.drop || e.step));
      if (low < v) { v = low; note = `down, ${m} missed`; }
    }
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
  const weightNow = (S, today) => {
    const v = S.body.filter(b => b.date > addDays(today, -7)).map(b => b.lb);
    if (v.length) return v.reduce((a, c) => a + c) / v.length;
    return S.body.length ? S.body[S.body.length - 1].lb : +S.me.lb || 0;
  };
  const mode = (me, lb) => me.hi && lb > me.hi ? 'trim' : me.lo && lb < me.lo ? 'build' : 'hold';
  function calGoal(S, today) {
    const m = S.me, lb = weightNow(S, today);
    if (!m.age || !m.ft || !lb || !m.sex) return null;
    const bmr = 10 * lb * 0.4536 + 6.25 * (m.ft * 12 + (+m.inch || 0)) * 2.54 - 5 * m.age + (m.sex === 'f' ? -161 : 5); // Mifflin-St Jeor
    const md = mode(m, lb);
    const trim = m.pace === 'steady' ? -500 : -250; // about 1 lb or 1/2 lb a week
    const cal = Math.max(bmr * 1.2, bmr * 1.55 + {trim, hold: 0, build: 250}[md] + S.calAdj); // never below resting needs, given the training
    return {mode: md, cal: Math.round(cal / 10) * 10, protein: Math.round(lb * 0.9 / 5) * 5};
  }
  // Every week: how fast is weight really moving (best-fit line through the last 14 days of weigh-ins),
  // against the aim for the goal? About 500 calories a day = 1 lb a week, so the goal moves by the gap, at most 250 a week.
  function calCheck(S, today) {
    if (S.adjAt && daysBetween(S.adjAt, today) < 7) return null;
    const pts = S.body.filter(b => b.date > addDays(today, -14) && b.date <= today).map(b => [daysBetween(today, b.date), +b.lb]).filter(p => p[1] > 0);
    if (pts.length < 4 || pts[pts.length - 1][0] - pts[0][0] < 7) return null;
    const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const rate = Math.round(pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0) * 7 * 100) / 100; // lb a week
    const md = mode(S.me, my), aim = md === 'trim' ? (S.me.pace === 'steady' ? -1 : -0.5) : md === 'build' ? 0.25 : 0;
    const gap = rate - aim;
    let adj = Math.abs(gap) < 0.2 ? 0 : Math.max(-250, Math.min(250, Math.round(-gap * 500 / 10) * 10));
    adj = Math.max(-750, Math.min(750, (S.calAdj || 0) + adj)) - (S.calAdj || 0); // never more than 750 away from the formula
    return {adj, rate, aim};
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
  const GEM_SCHEMA = {type: 'object', properties: {items: {type: 'array', items: {type: 'object', properties: {name: {type: 'string'}, portion: {type: 'string'}, calories: {type: 'number'}, protein: {type: 'number'}}, required: ['name', 'portion', 'calories', 'protein']}}, note: {type: 'string'}}, required: ['items']};
  const GEM_RULES = 'You estimate calories and protein (grams) for a personal food log. The person\'s description is more reliable than the photo: use it for portions, cooking method and the restaurant. If you see a nutrition facts label, read its numbers per serving and multiply by the servings described. List each food separately with its portion. No totals. Give one best estimate, never a range. If there is no food, return no items and say why in note.';
  function gemBody(desc, b64, think) {
    const parts = [{text: GEM_RULES + '\nDescription: ' + (String(desc || '').slice(0, 500) || 'none')}];
    if (b64) parts.push({inline_data: {mime_type: 'image/jpeg', data: b64}});
    return {contents: [{role: 'user', parts}], generationConfig: {responseMimeType: 'application/json', responseJsonSchema: GEM_SCHEMA, ...(think ? {thinkingConfig: {thinkingLevel: 'LOW'}} : {})}};
  }
  // The same question for Google's newer Interactions API (used when the older one refuses the key).
  function ixBody(model, desc, b64, think) {
    const input = [{type: 'text', text: GEM_RULES + '\nDescription: ' + (String(desc || '').slice(0, 500) || 'none')}];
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
      .map(x => ({n: String((x && x.name) || 'Food').slice(0, 60), size: String((x && x.portion) || '').slice(0, 40), cal: Math.round(+x.calories), p: Math.round(+x.protein)}))
      .filter(x => isFinite(x.cal) && isFinite(x.p) && x.cal >= 0 && x.cal <= 5000 && x.p >= 0 && x.p <= 400);
    return {items, note: String((o && o.note) || '').slice(0, 200)};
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
    const share = Object.values(S.log[d].ex).reduce((a, x) => a + (x.sets.length ? x.sets.filter(v => v != null).length / x.sets.length : 0), 0) / exOn(P, S, d).length;
    return String(Math.max(1, Math.min(4, Math.ceil(share * 4 - 1e-9))));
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

  return {dayLevel, calCheck, modelLadder, gemBody, ixBody, parseGem, pickModel, parseOFF, menuWords, menuUrl, menuRows, widgetData, parseFood, iso, addDays, dayIdx, weekStart, daysBetween, abWeek, exOn, done, grows, usesW, baseGoal, missed, target, dayDone, streak, weightNow, calGoal};
})();
if (typeof module !== 'undefined') module.exports = R;
