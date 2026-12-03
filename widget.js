// Lift streak widget for the Scriptable app. Name this script exactly: Lift Streak
// Lift sends it the streak through a link; it shows it on the home screen.
const p = args.queryParameters || {};
if (p.d) {
  let j = p.d;
  try { JSON.parse(j); } catch (e) { j = decodeURIComponent(j); }
  JSON.parse(j); // stops here if the link was cut off, so old data is kept
  Keychain.set('lift', j);
}
const data = Keychain.contains('lift') ? JSON.parse(Keychain.get('lift')) : null;

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const now = new Date();
const today = iso(now);
const yesterday = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
const idx = (now.getDay() + 6) % 7; // 0 = Monday
const monday = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - idx));

const alive = data && (data.last === today || data.last === yesterday);
const n = alive ? data.n : 0;
const doneToday = data && data.last === today;
const week = data && data.mon === monday ? data.done : '0000000';

const BG = new Color('#0b0b0f'), TEXT = new Color('#f2f2f5'), DIM = new Color('#8b8b96'), ORANGE = new Color('#ff6b2c'), LINE = new Color('#2c2c36');
const w = new ListWidget();
w.backgroundColor = BG;
w.setPadding(14, 14, 14, 14);
const line = (text, font, color) => { const t = w.addText(text); t.font = font; t.textColor = color; t.lineLimit = 1; t.minimumScaleFactor = 0.6; return t; };

if (!data) {
  line('LIFT', Font.boldSystemFont(12), ORANGE);
  w.addSpacer(6);
  line('Open Lift and', Font.systemFont(13), TEXT);
  line('tap Update widget', Font.systemFont(13), TEXT);
} else {
  line(n > 0 ? 'STREAK 🔥' : 'STREAK', Font.boldSystemFont(12), DIM);
  w.addSpacer(2);
  line(String(n), Font.boldSystemFont(44), doneToday ? ORANGE : TEXT);
  line(n === 1 ? 'day' : 'days', Font.systemFont(13), DIM);
  w.addSpacer();
  const row = w.addStack();
  row.spacing = 5;
  for (let i = 0; i < 7; i++) {
    const d = row.addStack();
    d.size = new Size(11, 11);
    d.cornerRadius = 5.5;
    d.backgroundColor = week[i] === '1' ? ORANGE : LINE;
    if (i === idx && week[i] !== '1') { d.borderWidth = 1; d.borderColor = ORANGE; }
  }
  w.addSpacer(6);
  line(doneToday ? 'Done today' : 'Today: ' + data.titles[idx], Font.mediumSystemFont(12), TEXT);
}
w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);
if (!config.runsInWidget) await w.presentSmall(); else Script.setWidget(w);
Script.complete();
