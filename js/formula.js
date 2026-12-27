// Ngôn ngữ công thức của Quant (VST.formula): gõ "mua = …" và "ban = …" như AmiBroker, không dùng eval.
// Mỗi dòng một phép gán; dòng "ten = số" là tham số (khung Tối ưu tham số quét được). Mọi hàm chỉ nhìn về quá khứ.
// compile(code) → { params: [{ name, label, value }], needsIndex, lookback(p), run(bars, { index, params }) → { entry, exit, vars } }. Sai thì ném FormulaError có số dòng.
(function () {
  const VST = window.VST = window.VST || {};
  const MAX_LEN = 4000, MAX_N = 400;
  function fail(msg, line) { const e = new Error((line ? 'Dòng ' + line + ': ' : '') + msg); e.name = 'QuantError'; e.line = line || 0; throw e; }
  const fold = function (s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase(); };

  // ---------- Tách từ ----------
  const own = function (o) { return Object.assign(Object.create(null), o); }; // bảng tra không dính thuộc tính có sẵn của Object
  const WORD = own({ va: 'and', hoac: 'or', khong: 'not', and: 'and', or: 'or', not: 'not' });
  function lex(code) {
    const out = []; let i = 0, line = 1, depth = 0, at0 = 0;
    const push = function (t, v, raw) { out.push({ t: t, v: v, raw: raw || v, line: line, at: at0 }); }; // at: vị trí trong công thức
    while (i < code.length) {
      const c = code[i];
      at0 = i;
      if (c === '\n') { if (!depth) push('nl', '\n'); line++; i++; continue; }
      if (/\s/.test(c)) { i++; continue; }
      if (c === '/' && code[i + 1] === '/' || c === '#') { while (i < code.length && code[i] !== '\n') i++; continue; }
      if (c === ';') { push('nl', ';'); i++; continue; }
      let m = /^(\d+(?:\.\d+)?|\.\d+)/.exec(code.slice(i, i + 30));
      if (m) {
        i += m[0].length;
        if (code[i] === ',' && /\d/.test(code[i + 1] || '') && !depth) fail('số lẻ viết bằng dấu chấm, ví dụ 1.5', line);
        push('num', Number(m[0])); continue;
      }
      m = /^[\p{L}_][\p{L}\p{M}\p{N}_]*/u.exec(code.slice(i, i + 60));
      if (m) { i += m[0].length; const f = fold(m[0]); if (WORD[f]) push('op', WORD[f], m[0]); else push('id', f, m[0]); continue; }
      const two = code.slice(i, i + 2);
      if (['>=', '<=', '==', '!=', '<>', '&&', '||'].indexOf(two) >= 0) { push('op', { '==': '=', '<>': '!=', '&&': 'and', '||': 'or' }[two] || two, two); i += 2; continue; }
      if ('+-*/><=(),[]'.indexOf(c) >= 0) { if (c === '(' || c === '[') depth++; if (c === ')' || c === ']') depth = Math.max(0, depth - 1); push('op', c); i++; continue; }
      if (c === '×') { push('op', '*'); i++; continue; }
      if (c === '≥' || c === '≤') { push('op', c === '≥' ? '>=' : '<='); i++; continue; }
      fail('không hiểu ký tự "' + c + '"', line);
    }
    at0 = i; push('nl', '\n');
    // Dòng kết thúc hoặc bắt đầu bằng phép tính thì nối với dòng kế bên.
    const cont = function (x) { return x && x.t === 'op' && ['and', 'or', '+', '-', '*', '/', '>', '<', '>=', '<=', '=', '!='].indexOf(x.v) >= 0; };
    return out.filter(function (x, k) {
      if (x.t !== 'nl' || x.v === ';') return true;
      let p = k - 1; while (p >= 0 && out[p].t === 'nl') p--;
      let q = k + 1; while (q < out.length && out[q].t === 'nl') q++;
      return !((p >= 0 && (cont(out[p]) || (out[p].t === 'op' && out[p].v === 'not'))) || (out[q] && cont(out[q]) && out[q].v !== '-'));
    });
  }

  // ---------- Hàm và biến có sẵn ----------
  const ind = function () { return VST.indicators; };
  const N = function (v) { return v == null ? NaN : v; };
  const arr = function (n, fn) { const o = new Array(n); for (let i = 0; i < n; i++) o[i] = fn(i); return o; };
  const at = function (x, i) { return typeof x === 'number' ? x : x[i]; };
  const ser = function (x, n) { return typeof x === 'number' ? arr(n, function () { return x; }) : x; };
  const yes = function (v) { return v === v && v !== 0; };
  const nulls = function (a) { return a.map(function (v) { return v === v ? v : null; }); };
  // Cửa sổ n phiên gần nhất; thiếu một giá trị thì chưa có kết quả.
  function roll(x, n, f) { const o = new Array(x.length); let ok = 0; for (let i = 0; i < x.length; i++) { ok = x[i] === x[i] ? ok + 1 : 0; o[i] = ok >= n ? f(i) : NaN; } return o; }
  function sum(x, n) { const p = [0]; for (let i = 0; i < x.length; i++) p.push(p[i] + (x[i] === x[i] ? x[i] : 0)); return roll(x, n, function (i) { return p[i + 1] - p[i + 1 - n]; }); }
  function ext(x, n, s) { let first = 0; while (first < x.length && x[first] !== x[first]) first++;
    const y = x.slice(first); if (y.some(function (v) { return v !== v; })) return roll(x, n, function (i) { let m = x[i]; for (let j = i - n + 1; j < i; j++) if (s * x[j] > s * m) m = x[j]; return m; });
    return arr(first, function () { return NaN; }).concat((s > 0 ? ind().highest(y, n) : ind().lowest(y, n)).map(N)); }
  function std(x, n) { const m = sum(x, n), q = sum(x.map(function (v) { return v * v; }), n); return m.map(function (s, i) { return Math.sqrt(Math.max(0, q[i] / n - s * s / n / n)); }); }

  // args: 's' chuỗi (hoặc số), 'n' chu kỳ (số nguyên cố định), 'k' số cố định. ? = bỏ được (giá trị mặc định trong def). look: số phiên cần.
  const FN = own({
    ma: { a: ['s', 'n'], d: 'trung bình n phiên', f: function (c, x, n) { return sum(x, n).map(function (v) { return v / n; }); } },
    ema: { a: ['s', 'n'], d: 'trung bình lũy thừa', x: 3, f: function (c, x, n) { return ind().ema(nulls(x), n).map(N); } },
    hhv: { a: ['s', 'n'], d: 'cao nhất n phiên', f: function (c, x, n) { return ext(x, n, 1); } },
    llv: { a: ['s', 'n'], d: 'thấp nhất n phiên', f: function (c, x, n) { return ext(x, n, -1); } },
    sum: { a: ['s', 'n'], d: 'tổng n phiên', f: function (c, x, n) { return sum(x, n); } },
    stdev: { a: ['s', 'n'], d: 'độ lệch chuẩn', f: function (c, x, n) { return std(x, n); } },
    roc: { a: ['s', 'n'], d: '% thay đổi so với n phiên trước', f: function (c, x, n) { return arr(c.n, function (i) { return i >= n && x[i - n] ? (x[i] / x[i - n] - 1) * 100 : NaN; }); } },
    ref: { a: ['s', 'k'], d: 'giá trị k phiên trước (viết ref(x, -1) hoặc x[1])', f: function (c, x, k, node) { const p = Math.abs(k); if (k > 0) fail('ref(x, ' + k + ') là nhìn trước tương lai. Dùng số âm, ví dụ ref(x, -1)', node.line); if (p !== Math.floor(p)) fail('số phiên lùi lại phải là số nguyên', node.line); return arr(c.n, function (i) { return i >= p ? x[i - p] : NaN; }); } },
    rsi: { a: ['n?'], def: [14], d: 'RSI', x: 3, f: function (c, n) { return ind().rsi(c.v('close'), n).map(N); } },
    atr: { a: ['n?'], def: [14], d: 'biên độ dao động trung bình', x: 3, f: function (c, n) { return ind().atr(c.v('high'), c.v('low'), c.v('close'), n).map(N); } },
    adx: { a: ['n?'], def: [14], d: 'độ mạnh xu hướng', x: 4, f: function (c, n) { return ind().dmi(c.v('high'), c.v('low'), c.v('close'), n).adx.map(N); } },
    pdi: { a: ['n?'], def: [14], d: '+DI', x: 3, f: function (c, n) { return ind().dmi(c.v('high'), c.v('low'), c.v('close'), n).plus.map(N); } },
    mdi: { a: ['n?'], def: [14], d: '-DI', x: 3, f: function (c, n) { return ind().dmi(c.v('high'), c.v('low'), c.v('close'), n).minus.map(N); } },
    macd: { a: ['n?', 'n?'], def: [12, 26], d: 'đường MACD', x: 3, f: function (c, f, s) { return ind().macd(c.v('close'), f, s, 9).macd.map(N); } },
    signal: { a: ['n?', 'n?', 'n?'], def: [12, 26, 9], d: 'đường tín hiệu MACD', x: 3, f: function (c, f, s, g) { return ind().macd(c.v('close'), f, s, g).signal.map(N); } },
    bbtop: { a: ['n?', 'k?'], def: [20, 2], d: 'dải Bollinger trên', f: function (c, n, k) { return ind().bollinger(c.v('close'), n, k).upper.map(N); } },
    bbbot: { a: ['n?', 'k?'], def: [20, 2], d: 'dải Bollinger dưới', f: function (c, n, k) { return ind().bollinger(c.v('close'), n, k).lower.map(N); } },
    mfi: { a: ['n?'], def: [14], d: 'dòng tiền MFI', f: function (c, n) { return ind().mfi(c.v('high'), c.v('low'), c.v('close'), c.v('volume'), n).map(N); } },
    obv: { a: [], d: 'khối lượng tích lũy', f: function (c) { return ind().obv(c.v('close'), c.v('volume')).map(N); } },
    stoch: { a: ['n?', 'n?'], def: [14, 3], d: '%K Stochastic', f: function (c, n, k) { return ind().stochastic(c.v('high'), c.v('low'), c.v('close'), n, 3, k).k.map(N); } },
    cross: { a: ['s', 's'], d: 'a cắt lên b', plus: 1, f: function (c, x, y) { return arr(c.n, function (i) { return i > 0 && x[i] > y[i] && x[i - 1] <= y[i - 1] ? 1 : 0; }); } },
    count: { a: ['s', 'n'], d: 'số phiên đúng điều kiện trong n phiên', f: function (c, x, n) { return sum(x.map(function (v) { return yes(v) ? 1 : 0; }), n); } },
    barssince: { a: ['s'], d: 'số phiên từ lần đúng gần nhất', plus: 60, f: function (c, x) { let k = NaN; return x.map(function (v) { k = yes(v) ? 0 : k + 1; return k; }); } },
    valuewhen: { a: ['s', 's'], d: 'giá trị của x ở lần điều kiện đúng gần nhất', plus: 60, f: function (c, x, y) { let k = NaN; return x.map(function (v, i) { if (yes(v)) k = y[i]; return k; }); } },
    iif: { a: ['s', 's', 's'], d: 'nếu đúng lấy a, sai lấy b', f: function (c, q, x, y) { return arr(c.n, function (i) { return q[i] !== q[i] ? NaN : q[i] ? x[i] : y[i]; }); } },
    max: { a: ['s', 's'], d: 'số lớn hơn', f: function (c, x, y) { return arr(c.n, function (i) { return Math.max(x[i], y[i]); }); } },
    min: { a: ['s', 's'], d: 'số nhỏ hơn', f: function (c, x, y) { return arr(c.n, function (i) { return Math.min(x[i], y[i]); }); } },
    abs: { a: ['s'], d: 'trị tuyệt đối', f: function (c, x) { return x.map(Math.abs); } },
  });
  const ALIAS = own({ sma: 'ma', tb: 'ma', dinh: 'hhv', day: 'llv', highest: 'hhv', lowest: 'llv', bbandtop: 'bbtop', bbandbot: 'bbbot', stddev: 'stdev', cat: 'cross', dem: 'count', neu: 'iif', stochk: 'stoch' });
  const VAR = own({ open: 'giá mở cửa', high: 'giá cao nhất', low: 'giá thấp nhất', close: 'giá đóng cửa', volume: 'khối lượng', value: 'giá trị giao dịch, tỷ đồng', vnindex: 'VN-Index đóng cửa' });
  const VALIAS = own({ o: 'open', h: 'high', l: 'low', c: 'close', v: 'volume', gia: 'close', kl: 'volume', gtgd: 'value', index: 'vnindex' });
  const SIDE = own({ mua: 'mua', buy: 'mua', ban: 'ban', sell: 'ban' });
  const SCAN = own({ loc: 'loc', filter: 'loc' }); // kind 'scan' (tab Lọc mã): một dòng loc = …

  function near(w, list) { // gợi ý tên gần giống
    let best = '', bd = 3;
    list.forEach(function (x) {
      const d = arr(x.length + 1, function (i) { return i; });
      for (let i = 1; i <= w.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= x.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (w[i - 1] === x[j - 1] ? 0 : 1)); p = t; } }
      if (d[x.length] < bd && d[x.length] < Math.max(w.length, x.length) - 0) { bd = d[x.length]; best = x; }
    });
    return best ? '. Có phải "' + best + '"?' : '';
  }

  // ---------- Phân tích cú pháp ----------
  function parse(code, scan) {
    const T = lex(code), stmts = [], known = own({});
    let k = 0;
    const peek = function () { return T[k]; }, isOp = function (v) { return T[k] && T[k].t === 'op' && T[k].v === v; };
    const show = function (x) { return !x || x.t === 'nl' ? 'hết dòng' : '"' + x.raw + '"'; };
    const need = function (v) { if (!isOp(v)) fail('thiếu dấu ' + v + ' trước ' + show(peek()), (peek() || T[T.length - 1]).line); k++; };
    const bin = function (next, ops) { return function () { let a = next(); while (peek() && peek().t === 'op' && ops.indexOf(peek().v) >= 0) { const o = T[k++]; a = { t: 'bin', op: o.v, a: a, b: next(), line: o.line }; } return a; }; };
    function prim() {
      const x = T[k];
      if (!x || x.t === 'nl') fail('công thức chưa viết xong', x ? x.line : 0);
      if (x.t === 'num') { k++; return { t: 'num', v: x.v, line: x.line }; }
      if (isOp('(')) { k++; const e = or(); need(')'); return e; }
      if (x.t === 'id') {
        k++;
        if (isOp('(')) {
          const name = ALIAS[x.v] || x.v, d = FN[name] || null;
          if (!d) fail('không có hàm "' + x.raw + '"' + near(x.v, Object.keys(FN)), x.line);
          k++; let args = [];
          if (!isOp(')')) { args.push(or()); while (isOp(',')) { k++; args.push(or()); } }
          need(')');
          if (d.a[0] === 'n?' && args.length && args[0].t === 'var' && args[0].v === 'close') args = args.slice(1); // rsi(close, 14) cũng như rsi(14)
          const req = d.a.filter(function (q) { return !/\?/.test(q); }).length;
          if (args.length < req || args.length > d.a.length) fail(name + '() cần ' + (req === d.a.length ? req : req + ' đến ' + d.a.length) + ' giá trị, đang có ' + args.length, x.line);
          return { t: 'fn', v: name, args: args, line: x.line };
        }
        if (known[x.v]) return { t: 'ref', v: x.v, line: x.line };
        const v = VALIAS[x.v] || x.v;
        if (!VAR[v]) {
          if (FN[ALIAS[x.v] || x.v]) fail('hàm ' + x.raw + ' cần ngoặc, ví dụ ' + x.raw + '(' + (FN[ALIAS[x.v] || x.v].a[0] === 's' ? 'close, 20' : '14') + ')', x.line);
          fail('không hiểu "' + x.raw + '"' + near(x.v, Object.keys(VAR).concat(Object.keys(known))), x.line);
        }
        return { t: 'var', v: v, line: x.line };
      }
      return fail('không đặt ' + show(x) + ' ở đây được', x.line);
    }
    function post() { let a = prim(); while (isOp('[')) { const l = T[k++].line; const e = or(); need(']'); a = { t: 'fn', v: 'ref', args: [a, { t: 'neg', a: { t: 'back', a: e, line: l }, line: l }], line: l }; } return a; }
    function unary() { if (isOp('-')) { const l = T[k++].line; return { t: 'neg', a: unary(), line: l }; } if (isOp('+')) { k++; return unary(); } return post(); }
    const mul = bin(unary, ['*', '/']), add = bin(mul, ['+', '-']);
    function cmp() { let a = add(); if (peek() && peek().t === 'op' && ['>', '<', '>=', '<=', '=', '!='].indexOf(peek().v) >= 0) { const o = T[k++]; a = { t: 'bin', op: o.v, a: a, b: add(), line: o.line };
      if (peek() && peek().t === 'op' && ['>', '<', '>=', '<='].indexOf(peek().v) >= 0) fail('viết từng so sánh rồi nối bằng "and", ví dụ rsi(14) > 40 and rsi(14) < 70', peek().line); } return a; }
    function not() { if (isOp('not')) { const l = T[k++].line; return { t: 'not', a: not(), line: l }; } return cmp(); }
    const and = bin(not, ['and']), or = bin(and, ['or']);
    while (k < T.length) {
      if (T[k].t === 'nl') { k++; continue; }
      const id = T[k];
      if (id.t !== 'id' || !(T[k + 1] && T[k + 1].t === 'op' && T[k + 1].v === '=')) fail('mỗi dòng viết dạng tên = công thức, ví dụ mua = close > ma(close, 20)', id.line);
      k += 2;
      const name = (scan ? SCAN : SIDE)[id.v] || id.v;
      if (known[name]) fail('"' + id.raw + '" đã đặt ở trên rồi', id.line);
      if (VAR[name] || (VALIAS[name] && name.length > 1)) fail('"' + id.raw + '" là tên có sẵn, đặt tên khác', id.line);
      const start = k, e = or();
      if (T[k] && T[k].t !== 'nl') fail('thừa ' + show(T[k]) + (T[k].t === 'id' || T[k].t === 'num' ? ', thiếu phép tính hoặc "and" ở giữa?' : ''), T[k].line);
      const lit = e.t === 'num' ? e.v : e.t === 'neg' && e.a.t === 'num' ? -e.a.v : null;
      const from = T[start].at, to = T[k] ? T[k].at : code.length;
      stmts.push({ name: name, label: id.raw, e: e, lit: lit, line: id.line, src: code.slice(from, to).split('\n').map(function (x) { return x.replace(/(\/\/|#).*/, '').trim(); }).join(' ').trim(), from: from, to: to, id: id.at, idLen: id.raw.length });
      known[name] = true;
    }
    if (scan && !known.loc) fail('chưa có dòng "loc = …" (điều kiện lọc)');
    if (!scan) ['mua', 'ban'].forEach(function (s) { if (!known[s]) fail('chưa có dòng "' + s + ' = …" (điều kiện ' + (s === 'mua' ? 'mua' : 'bán') + ')'); });
    return stmts;
  }

  // ---------- Tính ----------
  const OP = { '+': function (a, b) { return a + b; }, '-': function (a, b) { return a - b; }, '*': function (a, b) { return a * b; }, '/': function (a, b) { return b === 0 ? NaN : a / b; },
    '>': function (a, b) { return a > b ? 1 : 0; }, '<': function (a, b) { return a < b ? 1 : 0; }, '>=': function (a, b) { return a >= b ? 1 : 0; }, '<=': function (a, b) { return a <= b ? 1 : 0; },
    '=': function (a, b) { return a === b ? 1 : 0; }, '!=': function (a, b) { return a === a && b === b && a !== b ? 1 : 0; },
    and: function (a, b) { return yes(a) && yes(b) ? 1 : 0; }, or: function (a, b) { return yes(a) || yes(b) ? 1 : 0; } };

  function evalNode(e, c) {
    switch (e.t) {
      case 'num': return e.v;
      case 'var': return c.v(e.v);
      case 'ref': return c.env[e.v];
      case 'neg': { const a = evalNode(e.a, c); return typeof a === 'number' ? -a : a.map(function (v) { return -v; }); }
      case 'back': { const a = evalNode(e.a, c); if (typeof a !== 'number' || a < 0 || a !== Math.floor(a)) fail('trong ngoặc vuông là số phiên lùi lại, số nguyên từ 0, ví dụ close[1]', e.line); return a; }
      case 'not': { const a = evalNode(e.a, c); return typeof a === 'number' ? (yes(a) ? 0 : 1) : a.map(function (v) { return v !== v ? 0 : v ? 0 : 1; }); }
      case 'bin': { const a = evalNode(e.a, c), b = evalNode(e.b, c), f = OP[e.op]; if (typeof a === 'number' && typeof b === 'number') return f(a, b); return arr(c.n, function (i) { return f(at(a, i), at(b, i)); }); }
      default: {
        const d = FN[e.v], args = d.a.map(function (q, k) {
          if (k >= e.args.length) return d.def[k];
          const v = evalNode(e.args[k], c);
          if (q[0] === 's') return ser(v, c.n);
          if (typeof v !== 'number') fail('giá trị thứ ' + (k + 1) + ' của ' + e.v + '() phải là một số cố định', e.line);
          if (q[0] === 'n' && !(v >= 1 && v <= MAX_N && v === Math.floor(v))) fail('chu kỳ của ' + e.v + '() phải là số nguyên từ 1 đến ' + MAX_N + ', đang là ' + v, e.line);
          return v;
        });
        return d.f.apply(null, [c].concat(args, [e]));
      }
    }
  }
  function look(e, env, par) {
    switch (e.t) {
      case 'num': case 'var': return 1;
      case 'ref': return env[e.v] || 1;
      case 'neg': case 'not': case 'back': return look(e.a, env, par);
      case 'bin': return Math.max(look(e.a, env, par), look(e.b, env, par));
      default: {
        const d = FN[e.v]; let base = 1, n = 0;
        const val = function (x) { return x.t === 'num' ? x.v : x.t === 'neg' || x.t === 'back' ? Math.abs(val(x.a)) : x.t === 'ref' && par[x.v] != null ? Math.abs(par[x.v]) : 50; };
        d.a.forEach(function (q, k) { if (q[0] === 's') base = Math.max(base, look(e.args[k], env, par)); else n = Math.max(n, k < e.args.length ? val(e.args[k]) : d.def[k]); });
        return base + Math.ceil(n * (d.x || 1)) + (d.plus || 0);
      }
    }
  }
  function uses(e, name) { return !!e && typeof e === 'object' && ((e.t === 'var' && e.v === name) || uses(e.a, name) || uses(e.b, name) || (e.args || []).some(function (x) { return uses(x, name); })); }

  // Biểu thức cho kết quả đúng/sai (không đáng hiện thành cột số).
  const LOGIC = ['>', '<', '>=', '<=', '=', '!=', 'and', 'or'];
  function isBool(e, bools) { return e.t === 'not' || (e.t === 'bin' && LOGIC.indexOf(e.op) >= 0) || (e.t === 'ref' && !!bools[e.v]) || (e.t === 'fn' && (e.v === 'cross' || (e.v === 'ref' && isBool(e.args[0], bools)))); }

  const memo = new Map();
  // kind 'scan': công thức lọc mã, run trả { pass, vars }, cols là các dòng đặt tên có giá trị số.
  function compile(code, kind) {
    code = String(code || '');
    const scan = kind === 'scan', key = (scan ? 's' : 'q') + code;
    if (memo.has(key)) return memo.get(key);
    if (!code.trim()) fail(scan ? 'Chưa có công thức. Cần một dòng: loc = …' : 'Chưa có công thức. Cần ít nhất hai dòng: mua = … và ban = …');
    if (code.length > MAX_LEN) fail('Công thức dài quá ' + MAX_LEN + ' ký tự.');
    const S = parse(code, scan), ends = scan ? ['loc'] : ['mua', 'ban'], srcOf = function (n) { const s = S.find(function (x) { return x.name === n; }); return s ? s.src : ''; }, bools = own({});
    S.forEach(function (s) { bools[s.name] = isBool(s.e, bools); });
    const params = S.filter(function (s) { return s.lit != null && ends.indexOf(s.name) < 0; }).map(function (s) { return { name: s.name, label: s.label, value: s.lit }; });
    const parOf = function (p) { const o = own({}); params.forEach(function (x) { o[x.name] = p && p[x.name] != null ? +p[x.name] : x.value; }); return o; };
    const out = {
      code: code, params: params, src: { mua: srcOf('mua'), ban: srcOf('ban') },
      // Công thức lọc viết lại thành chiến lược: dòng loc thành mua, chưa có dòng ban thì bán khi đóng cửa dưới MA20.
      strategy: function () { const s = S.find(function (x) { return x.name === 'loc'; }); return code.slice(0, s.id) + 'mua' + code.slice(s.id + s.idLen).replace(/\s*$/, '') + (S.some(function (x) { return x.name === 'ban' || x.name === 'sell'; }) ? '' : '\nban = close < ma(close, 20)'); },
      cols: S.filter(function (s) { return s.lit == null && ends.indexOf(s.name) < 0 && !bools[s.name]; }).map(function (s) { return { name: s.name, label: s.label }; }),
      // Công thức với tham số name đổi thành v (chỉ thay con số ở dòng gán).
      withParams: function (p) { let c = code; S.slice().reverse().forEach(function (s) { if (s.lit != null && p[s.name] != null) c = c.slice(0, s.from) + p[s.name] + c.slice(s.from + /^-?\s*[\d.]+/.exec(c.slice(s.from))[0].length); }); return c; }, needsIndex: S.some(function (s) { return uses(s.e, 'vnindex'); }), needsVolume: S.some(function (s) { return uses(s.e, 'volume') || uses(s.e, 'value') || /"v":"(obv|mfi)"/.test(JSON.stringify(s.e)); }),
      lookback: function (p) { const env = own({}), par = parOf(p); let m = 2; S.forEach(function (s) { env[s.name] = look(s.e, env, par); m = Math.max(m, env[s.name]); }); return Math.min(m, 1200); },
      run: function (bars, o) {
        o = o || {};
        const n = bars.length, cache = {}, par = parOf(o.params), env = own({});
        const c = { n: n, env: env, v: function (k) {
          if (cache[k]) return cache[k];
          let s;
          if (k === 'value') s = bars.map(function (b) { return b.close * VST.backtest.PRICE_UNIT * b.volume / 1e9; });
          else if (k === 'vnindex') s = (VST.backtest.alignIndex(bars, o.index) || arr(n, function () { return null; })).map(N);
          else s = bars.map(function (b) { return N(b[k]); });
          return (cache[k] = s);
        } };
        S.forEach(function (s) { env[s.name] = par[s.name] != null ? par[s.name] : evalNode(s.e, c); });
        const bool = function (x) { return arr(n, function (i) { return yes(at(x, i)); }); };
        return scan ? { pass: bool(env.loc), vars: env } : { entry: bool(env.mua), exit: bool(env.ban), vars: env };
      },
    };
    // Chạy thử trên 60 nến giả để bắt lỗi chu kỳ, kiểu giá trị ngay lúc gõ.
    out.run(arr(60, function (i) { const p = 20 + Math.sin(i / 5); return { time: 1.6e9 + i * 86400, open: p, high: p + 0.3, low: p - 0.3, close: p + 0.1, volume: 1e6 }; }), {});
    if (memo.size > 50) memo.clear();
    memo.set(key, out);
    return out;
  }

  // Bộ mẫu để bắt đầu: { id, name, code }.
  const SAMPLES = [
    { id: 'break', name: 'Vượt nền có khối lượng', code: 'n = 20\nhe_so = 1.5\ndinh_cu = hhv(high, n)[1]          // đỉnh n phiên trước, chưa tính hôm nay\nkl_nen = ma(volume, 20)[1]\n\nmua = close > dinh_cu and volume > he_so * kl_nen and close > ma(close, 50)\nban = close < llv(low, 10)[1]' },
    { id: 'pull', name: 'Kéo về MA20 trong xu hướng tăng', code: 'nhanh = 20\ncham = 100\nxu_huong = ma(close, nhanh) > ma(close, cham) and ma(close, cham) > ma(close, cham)[20]\ncham_ma = low <= ma(close, nhanh) * 1.01\n\nmua = xu_huong and cham_ma and close > open and rsi(14) > 45\nban = close < ma(close, 50)' },
    { id: 'rs', name: 'Mạnh hơn VN-Index', code: 'n = 60\nmanh_hon = roc(close, n) - roc(vnindex, n)\n\nmua = manh_hon > 10 and close > ma(close, 50) and value > 10\nban = manh_hon < 0 or close < ma(close, 50)' },
  ];

  const SCANS = [
    { id: 'tight', name: 'Nén hẹp, cạn khối lượng', code: 'bien_do = (hhv(high, 10) - llv(low, 10)) / close * 100   // biên độ 10 phiên, %\ncan_kl = ma(volume, 5) / ma(volume, 50)\n\nloc = bien_do < 6 and can_kl < 0.7 and close > ma(close, 50) and ma(value, 20) > 5' },
    { id: 'spike', name: 'Nổ khối lượng sau nền dài', code: 'nen = (hhv(high, 40)[1] / llv(low, 40)[1] - 1) * 100   // nền 40 phiên trước rộng bao nhiêu %\nkl_lan = volume / ma(volume, 50)[1]\n\nloc = nen < 20 and kl_lan > 2 and close > open and ma(value, 20) > 2' },
    { id: 'dip', name: 'RSI thấp trong xu hướng dài hạn tăng', code: 'rsi_14 = rsi(14)\ncach_ma200 = (close / ma(close, 200) - 1) * 100\n\nloc = rsi_14 < 40 and cach_ma200 > 0' },
  ];

  VST.formula = { compile: compile, FN: FN, VAR: VAR, SAMPLES: SAMPLES, SCANS: SCANS, MAX_LEN: MAX_LEN };
})();
