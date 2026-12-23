// Lift streak widget for the Scriptable app. It updates itself: nothing to tap.
// One square a day, one column a week (Monday on top). Brighter = more of that day's workout done. Works as small or medium.
const TOPIC = '__TOPIC__';
const WEEKS = 22, BASE = (WEEKS - 1) * 7; // Lift sends this many weeks, this week last

const good = d => d && Number.isInteger(d.n) && typeof d.last === 'string' && /^\d{4}-\d\d-\d\d$/.test(d.mon) && /^[01]{7}$/.test(d.done) && Array.isArray(d.titles) && d.titles.length === 7;
let data = null;
if (Keychain.contains('lift')) { try { data = JSON.parse(Keychain.get('lift')); } catch (e) {} }
if (!good(data)) data = null;
try { // the newest streak Lift sent; with no signal the last one is kept
  const r = new Request(`https://ntfy.sh/${TOPIC}/json?poll=1&since=latest`);
  r.timeoutInterval = 10;
  for (const l of (await r.loadString()).split('\n')) {
    if (!l.trim()) continue;
    const m = JSON.parse(l);
    if (m.event !== 'message') continue;
    const d = JSON.parse(m.message);
    if (good(d)) { data = d; Keychain.set('lift', JSON.stringify(d)); }
  }
} catch (e) {}

// Days are compared at noon, so clock changes do not matter.
const real = new Date(), now = new Date(real.getFullYear(), real.getMonth(), real.getDate(), 12);
const idx = (now.getDay() + 6) % 7; // 0 = Monday
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const between = (a, b) => Math.round((b - a) / 864e5);

let n = 0, doneToday = false, missed = 0; // missed = whole days since the last day the streak covers
if (data && data.last) {
  const gap = between(parse(data.last), now);
  doneToday = gap === 0;
  missed = Math.max(0, gap - 1);
  if (missed <= (data.left || 0)) n = data.n; // revives left cover them
}
const heat = !data ? '' : /^[0-4r.]+$/.test(data.heat || '') && data.heat.length === WEEKS * 7 ? data.heat
  : '0'.repeat(BASE) + [...data.done].map(c => c === '1' ? '4' : '0').join('');
const shift = data ? between(parse(data.mon), now) - idx : 0; // days since the week Lift last sent
function level(off) { // off = days from today. '.' = not here yet, 'r' = revived, 0 to 4 = how full the day was
  if (off > 0) return '.';
  const c = heat[BASE + shift + idx + off];
  if (c && c !== '.' && c !== '0') return c;
  return n > 0 && off < 0 && off >= -missed ? 'r' : '0';
}

const BG = new Color('#0b0b0f'), TEXT = new Color('#f2f2f5'), DIM = new Color('#8b8b96'), ORANGE = new Color('#ff6b2c');
const FILL = {'.': new Color('#15151b'), r: BG, 0: new Color('#2c2c36'), 1: new Color('#6b3018'), 2: new Color('#a34720'), 3: new Color('#d15a26'), 4: ORANGE};
const w = new ListWidget();
w.backgroundColor = BG;
const put = (box, text, font, color) => { const t = box.addText(text); t.font = font; t.textColor = color; t.lineLimit = 1; t.minimumScaleFactor = 0.6; return t; };

if (!data) {
  w.setPadding(14, 14, 14, 14);
  put(w, 'LIFT', Font.boldSystemFont(12), ORANGE);
  w.addSpacer(6);
  put(w, 'Open Lift and', Font.systemFont(13), TEXT);
  put(w, 'finish a workout', Font.systemFont(13), TEXT);
} else {
  // Widget sizes by screen height; the smaller guess is used when unsure, so nothing is cut off.
  const s = Device.screenSize(), h = Math.max(s.width, s.height), wide = !!config.widgetFamily && config.widgetFamily !== 'small';
  const [small, medium] = h >= 912 ? [170, 364] : h >= 890 ? [169, 360] : h >= 840 ? [158, 338] : h >= 700 ? [155, 329] : [148, 321];
  const PAD = 12, GAP = 2.5, LET = 10, room = small - 2 * PAD, across = (wide ? medium : small) - 2 * PAD - LET;
  const tall = (room - 43 - 6 * GAP) / 7;
  const cell = Math.floor((wide ? tall : Math.min(tall, across / 9 - GAP)) * 2) / 2;
  const cols = wide ? Math.min(WEEKS, Math.floor(across / (cell + GAP))) : 9;
  w.setPadding(PAD, PAD, PAD, PAD);

  const head = w.addStack();
  head.centerAlignContent();
  put(head, `${n > 0 ? '🔥 ' : ''}${n} ${n === 1 ? 'day' : 'days'}`, Font.boldSystemFont(14), doneToday ? ORANGE : TEXT);
  head.addSpacer();
  put(head, real.toLocaleDateString([], {month: 'short', day: 'numeric'}), Font.mediumSystemFont(11), DIM);
  w.addSpacer(6);

  const grid = w.addStack();
  grid.spacing = Math.min(4, across / cols - cell);
  const box = parent => { const c = parent.addStack(); c.size = new Size(cell, cell); return c; };
  const column = () => { const c = grid.addStack(); c.layoutVertically(); c.spacing = GAP; return c; };
  const names = column();
  for (const l of 'MTWTFSS') { const c = names.addStack(); c.size = new Size(LET, cell); c.centerAlignContent(); put(c, l, Font.mediumSystemFont(8), DIM); }
  for (let k = cols - 1; k >= 0; k--) {
    const c = column();
    for (let day = 0; day < 7; day++) {
      const off = day - idx - 7 * k, v = level(off), q = box(c);
      q.cornerRadius = 2.5;
      q.backgroundColor = FILL[v];
      if (v === 'r') { q.borderWidth = 1; q.borderColor = ORANGE; } else if (off === 0 && v === '0') { q.borderWidth = 1; q.borderColor = TEXT; }
    }
  }
  w.addSpacer();

  const foot = w.addStack(), age = data.at ? (Date.now() - data.at) / 36e5 : 0;
  foot.centerAlignContent();
  const text = age > 24 ? 'Open Lift to update' : doneToday ? 'Done today' : (wide ? 'Today: ' : '') + data.titles[idx];
  put(foot, text, Font.mediumSystemFont(10), TEXT);
  foot.addSpacer();
  if (data.at && age <= 24 && (wide || text.length <= 20)) put(foot, (wide ? 'Updated ' : '') + new Date(data.at).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}), Font.systemFont(9), DIM);
}
w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
if (!config.runsInWidget) await w.presentSmall(); else Script.setWidget(w);
Script.complete();
