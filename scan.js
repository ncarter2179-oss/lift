// Reads product barcodes (UPC-A, EAN-13, EAN-8, UPC-E) from camera pictures. No libraries: iPhone Safari has no built-in reader.
const SCAN = (() => {
  // Widths of the 4 bars/spaces of each digit, in modules (7 per digit). L starts with a space. G is L backwards.
  const L = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'].map(s => [...s].map(Number));
  const G = L.map(w => [...w].reverse());
  const FIRST = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const UPCE = ['GGGLLL', 'GGLGLL', 'GGLLGL', 'GGLLLG', 'GLGGLL', 'GLLGGL', 'GLLLGG', 'GLGLGL', 'GLGLLG', 'GLLGLG']; // number system 0

  function checkOk(code) { // works for 8, 12 and 13 digits
    let s = 0;
    for (let i = code.length - 2, w = 3; i >= 0; i--, w = 4 - w) s += +code[i] * w;
    return (10 - s % 10) % 10 === +code[code.length - 1];
  }
  function expandE(six, check) {
    const [a, b, c, d, e, f] = six;
    const body = f <= '2' ? a + b + f + '0000' + c + d + e : f === '3' ? a + b + c + '00000' + d + e : f === '4' ? a + b + c + d + '00000' + e : a + b + c + d + e + '0000' + f;
    return '0' + body + check;
  }

  // One line of brightness values -> run lengths, with edges placed between pixels.
  function runs(px) {
    const n = px.length, half = Math.max(24, n >> 5), wide = Math.max(60, n >> 2), mid = new Float32Array(n);
    const range = (i, r) => { let lo = 255, hi = 0; for (let k = Math.max(0, i - r), e = Math.min(n, i + r); k < e; k++) { if (px[k] < lo) lo = px[k]; if (px[k] > hi) hi = px[k]; } return [lo, hi]; };
    for (let i = 0; i < n; i += 4) { // local middle between dark and light, so shadows do not matter
      const [lo, hi] = range(i, half), [LO, HI] = range(i, wide);
      const m = hi - lo < Math.max(24, (HI - LO) * 0.4) ? lo - 1 : (hi + lo) / 2; // grain in a blank area is not bars
      for (let k = i; k < i + 4 && k < n; k++) mid[k] = m;
    }
    const at = [];
    let dark = px[0] < mid[0];
    const startDark = dark;
    for (let i = 1; i < n; i++) {
      const d = px[i] < mid[i];
      if (d === dark) continue;
      const a = px[i - 1] - mid[i - 1], b = px[i] - mid[i];
      at.push(a === b ? i - 0.5 : i - 1 + Math.min(1, Math.max(0, a / (a - b))));
      dark = d;
    }
    const w = [];
    let prev = 0;
    for (const x of at) { w.push(x - prev); prev = x; }
    w.push(n - prev);
    return {w, startDark};
  }

  function digit(w, i, sets) {
    const sum = w[i] + w[i + 1] + w[i + 2] + w[i + 3];
    let best = 9, second = 9, d = -1, set = '';
    for (const [name, table] of sets) for (let k = 0; k < 10; k++) {
      let err = 0;
      for (let j = 0; j < 4; j++) err += Math.abs(w[i + j] * 7 / sum - table[k][j]);
      if (err < best) { second = best; best = err; d = k; set = name; } else if (err < second) second = err;
    }
    return best < 1.7 && second - best > 0.15 ? {d, set, sum} : null;
  }
  const near = (x, m, tol) => Math.abs(x - m) <= tol * m;

  function parseAt(w, i) { // i = first bar of the start guard
    const unit = (w[i] + w[i + 1] + w[i + 2]) / 3;
    if (![0, 1, 2].every(k => near(w[i + k], unit, 0.55)) || w[i - 1] < unit * 3) return null;
    const both = [['L', L], ['G', G]], left = [['L', L]];
    const group = (at, count, sets) => {
      const out = [];
      for (let k = 0; k < count; k++) {
        const g = digit(w, at + 4 * k, sets);
        if (!g || !near(g.sum, unit * 7, 0.3)) return null;
        out.push(g);
      }
      return out;
    };
    const guard = (at, count) => { for (let k = 0; k < count; k++) if (!near(w[at + k], unit, 0.7)) return false; return true; };
    const str = g => g.map(x => x.d).join('');
    const six = w.length >= i + 34 ? group(i + 3, 6, both) : null;
    if (six) {
      const par = six.map(x => x.set).join('');
      // EAN-13 / UPC-A: 3 + 24 + 5 + 24 + 3 runs. The right half reads as L widths, starting with a bar.
      if (w.length > i + 59 && guard(i + 27, 5) && guard(i + 56, 3) && w[i + 59] >= unit * 3) {
        const right = group(i + 32, 6, left), first = FIRST.indexOf(par);
        if (right && first >= 0) { const c = first + str(six) + str(right); if (checkOk(c)) return first === 0 ? c.slice(1) : c; }
      }
      // UPC-E: 3 + 24 + 6 runs.
      const chk = UPCE.indexOf(par);
      if (chk >= 0 && guard(i + 27, 6) && w[i + 33] >= unit * 5) { const c = expandE(str(six), chk); if (checkOk(c)) return c; }
    }
    // EAN-8: 3 + 16 + 5 + 16 + 3 runs.
    if (w.length > i + 43 && guard(i + 19, 5) && guard(i + 40, 3) && w[i + 43] >= unit * 3) {
      const a = group(i + 3, 4, left), b = a && group(i + 24, 4, left);
      if (b) { const c = str(a) + str(b); if (checkOk(c)) return c; }
    }
    return null;
  }

  function readLine(px) {
    const {w, startDark} = runs(px);
    for (const rev of [false, true]) {
      const v = rev ? [...w].reverse() : w, dark0 = rev ? (w.length % 2 ? startDark : !startDark) : startDark;
      for (let i = dark0 ? 2 : 1; i + 33 < v.length; i += 2) { const c = parseAt(v, i); if (c) return c; }
    }
    return null;
  }

  // A whole picture ({data, width, height} in RGBA). Two lines must agree, so one bad line cannot win.
  function readImage(img, lines = 24) {
    const {data, width, height} = img, seen = {};
    const lum = (x, y) => { const o = (y * width + x) * 4; return (data[o] * 77 + data[o + 1] * 150 + data[o + 2] * 29) >> 8; };
    const vote = px => { const c = readLine(px); return c && (seen[c] = (seen[c] || 0) + 1) >= 2 ? c : null; };
    for (const across of [true, false]) {
      const len = across ? width : height, span = across ? height : width;
      for (let k = 0; k < lines; k++) {
        const at = Math.floor(span * (k + 0.5) / lines), px = new Float32Array(len);
        for (let i = 0; i < len; i++) { // average of 3 rows, to calm the grain
          let s = 0, c = 0;
          for (const o of [-1, 0, 1]) { const p = at + o; if (p < 0 || p >= span) continue; s += across ? lum(i, p) : lum(p, i); c++; }
          px[i] = s / c;
        }
        const got = vote(px);
        if (got) return got;
      }
    }
    return null;
  }

  return {readLine, readImage, checkOk, expandE, L, G, FIRST, UPCE};
})();
if (typeof module !== 'undefined') module.exports = SCAN;
