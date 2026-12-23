// Kiểm thử bài đoán của Luyện đọc đồ thị (js/practice-quiz.js) và hàm thuần của biểu đồ (js/practice-chart.js): node tests/practice-quiz.test.js
const path = require('path');
globalThis.window = globalThis;
globalThis.VST = {};
const js = (f) => require(path.join(__dirname, '..', 'js', f));
js('indicators.js'); js('backtest.js'); js('patterns.js'); js('practice.js'); js('practice-quiz.js'); js('practice-chart.js');
const { practice: PR, practiceQuiz: Q, patterns: P, practiceChart: CH, backtest: BT } = globalThis.VST;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n  ')); } }
function eq(a, b, m) { if (a !== b) throw new Error((m ? m + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function near(a, b, m, e) { if (!(Math.abs(a - b) <= (e || 1e-9))) throw new Error((m ? m + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function ok(v, m) { if (!v) throw new Error(m || 'sai'); }
function walk(seed, n) {
  const r = PR.rng(seed), g = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
  let p = 20, dr = 0; const out = [];
  for (let i = 0; i < n; i++) { if (r() < 0.04) dr = g() * 0.006; const o = p * (1 + g() * 0.004), p0 = p; p *= Math.exp(dr + g() * 0.017); out.push({ time: 86400 * (15000 + i), open: o, high: Math.max(o, p) * (1 + r() * 0.01), low: Math.min(o, p) * (1 - r() * 0.01), close: p, volume: Math.round(1e6 * Math.exp(g() * 0.4 + Math.abs(p / p0 - 1) * 14)) }); }
  return out;
}
const data = Array.from({ length: 10 }, (_, k) => walk(k + 1, 1100));
const many = (kind, n, o) => { const out = []; for (let k = 0; k < n; k++) { const b = data[k % 10], q = Q.make(kind, b, Object.assign({ rnd: PR.rng(k * 7 + 3) }, o || {})); if (q) out.push([q, b]); } return out; };

test('mọi loại câu hỏi: đủ đáp án khác nhau, có lời giải, phần xem trước không có ngày, không có nến sau', () => {
  Q.KINDS.forEach((K) => {
    const l = many(K.id, 60); ok(l.length > 45, K.id + ' chỉ ra ' + l.length + ' câu');
    l.forEach(([q, b]) => {
      ok(q.options.length >= 3 && new Set(q.options).size === q.options.length, K.id + ' trùng đáp án: ' + q.options.join('|'));
      ok(q.answer >= 0 && q.answer < q.options.length); ok(q.reveal.notes.length && q.reveal.notes.every((x) => typeof x === 'string' && x.length > 10 && !/undefined|NaN|Infinity/.test(x)), q.reveal.notes.join());
      if (!q.view) return;
      ok(!q.view.dates && !q.view.d.t, 'lộ ngày'); const i = b.findIndex((x) => x.time === q.t), n = q.view.d.n;
      const f = q.view.d.c[n - 1] / b[i].close; near(q.view.d.c[n - 2], b[i - 1].close * f, 'nến cuối là phiên hỏi', 1e-6); ['o', 'h', 'l', 'c', 'v'].forEach((k) => eq(q.view.d[k].length, n));
      ok(q.view.show <= n && q.reveal.dates.length === q.reveal.d.n); ok(q.view.d.c[n - 1] >= 12 && q.view.d.c[n - 1] <= 60, 'giá đã đổi mức');
    });
  });
});

test('mẫu hình: đáp án đúng là tín hiệu bộ quét báo đúng phiên đó, các đáp án sai không được báo gần đó', () => {
  const seen = new Set();
  many('pattern', 120).forEach(([q, b]) => {
    const res = P.scan(b, {}), i = b.findIndex((x) => x.time === q.t);
    ok(res.events.some((e) => e.i === i && e.id === q.id), 'không khớp bộ quét'); eq(q.options[q.answer], P.get(q.id).label);
    q.options.forEach((t, k) => { if (k === q.answer) return; const x = P.LIST.find((p) => p.label === t); ok(!res.events.some((e) => e.id === x.id && e.i <= i && e.i >= i - 8), 'đáp án sai cũng đúng: ' + t); ok(!Q.twin(x.id, q.id)); });
    seen.add(q.id);
  });
  ok(seen.size >= 20, 'ít loại mẫu: ' + seen.size);
  many('pattern', 20, { group: 'candle' }).forEach(([q]) => eq(P.get(q.id).group, 'candle'));
  many('pattern', 20, { ids: ['hammer'] }).forEach(([q]) => eq(q.id, 'hammer'));
});

test('10 phiên tới: đáp án khớp giá thật sau đó', () => {
  const c = [0, 0, 0];
  many('next', 100).forEach(([q, b]) => {
    const i = b.findIndex((x) => x.time === q.t), ch = (b[i + 10].close / b[i].close - 1) * 100, num = (s) => Number(/([\d,]+)%/.exec(s)[1].replace(',', '.'));
    const hi = num(q.options[0]), lo = -num(q.options[2]); eq(q.answer, ch > hi ? 0 : ch < lo ? 2 : 1); c[q.answer]++;
    const n = q.view.d.n; near(q.reveal.d.c[n + 9] / q.reveal.d.c[n - 1], b[i + 10].close / b[i].close, '', 1e-9); eq(q.reveal.split, n);
  });
  ok(Math.min(...c) >= 15, 'các đáp án lệch: ' + c);
});

test('đọc đồ thị: tính lại chỉ báo ra cùng đáp án, đủ mọi dạng', () => {
  Q.READS.forEach((id) => ok(many('read', 30, { sub: id }).length >= 8, 'thiếu dạng ' + id));
  many('read', 40, { sub: 'rsi' }).forEach(([q, b]) => { const i = b.findIndex((x) => x.time === q.t), v = VST.indicators.rsi(b.map((x) => x.close), 14)[i]; eq(q.answer, v < 30 ? 0 : v < 50 ? 1 : v < 70 ? 2 : 3); });
  many('read', 40, { sub: 'vol' }).forEach(([q, b]) => { const i = b.findIndex((x) => x.time === q.t), m = b.slice(i - 20, i).reduce((a, x) => a + x.volume, 0) / 20, v = b[i].volume / m; eq(q.answer, v < 0.7 ? 0 : v < 1.5 ? 1 : v < 2.5 ? 2 : 3); });
  many('read', 30, { sub: 'level' }).forEach(([q]) => { const l = q.view.levels; eq(l.length, 3); ok(l[0].price > l[1].price && l[1].price > l[2].price); q.reveal.geo.dots.forEach((p) => ok(Math.abs(p[1] / l[q.answer].price - 1) < 0.05)); });
});

test('tính vốn: đáp án đúng luật T+2, phí thuế, rủi ro', () => {
  Q.MONEY.forEach((id) => { for (let k = 0; k < 40; k++) { const q = Q.make('money', null, { rnd: PR.rng(k), sub: id }); ok(q && new Set(q.options).size === 4, id + ' ' + (q && q.options.join('|'))); } });
  const D = ['thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu'];
  for (let k = 0; k < 40; k++) {
    const q = Q.make('money', null, { rnd: PR.rng(k), sub: 'settle' }), b = D.findIndex((d) => q.q.indexOf('sáng ' + d) >= 0), a = q.options[q.answer];
    ok(a.indexOf(D[(b + 2) % 5]) >= 0, q.q + ' → ' + a); eq(/tuần sau/.test(a), b >= 3);
  }
  for (let k = 0; k < 40; k++) {
    const q = Q.make('money', null, { rnd: PR.rng(k), sub: 'size' }), m = /Vốn (\d+) triệu.*lỗ (\d)% vốn. Mua giá ([\d,]+), cắt lỗ ([\d,]+)/.exec(q.q), v = (s) => Number(s.replace(',', '.'));
    const n = Number(q.options[q.answer].replace(/\D/g, '')), per = (v(m[3]) - v(m[4])) * 1000; ok(n * per <= m[1] * 1e6 * m[2] / 100 + 1 && (n + 100) * per > m[1] * 1e6 * m[2] / 100, q.q);
  }
  const e = 25, b = BT.buyCost(e, 1000).total; ok(BT.sellProceeds(e * 1.0041, 1000).net >= b && BT.sellProceeds(e * 1.0035, 1000).net < b, 'hòa vốn ~0,4%');
});

test('điểm: đếm theo loại, so với đoán bừa, chuỗi đúng, mẫu hay nhầm', () => {
  const l = []; for (let k = 0; k < 40; k++) l.push({ k: 'next', s: '', ok: k % 3 === 0, n: 3 });
  l.push({ k: 'pattern', s: 'price', id: 'vcp', ok: false, n: 4 }, { k: 'pattern', s: 'price', id: 'hammer', ok: true, n: 4 }, { k: 'x', ok: true, n: 4 }, null);
  const c = Q.cleanLog(l); eq(c.length, 42); const s = Q.score(c);
  eq(s.by.next.verdict, 'same'); eq(s.by.pattern.verdict, 'few'); eq(s.weak.length, 1); eq(s.weak[0].id, 'vcp'); eq(s.streak, 1);
  eq(Q.score(Array.from({ length: 30 }, () => ({ k: 'next', ok: true, n: 3 }))).by.next.verdict, 'better'); eq(Q.score([]).by.next.rate, null); eq(Q.cleanLog('x').length, 0);
});

test('biểu đồ: khoảng nến, nhãn trục không đè nhau', () => {
  const R = CH.range(200, 600, 6, 5); eq(R.b, 199); near(R.to, 204); near(R.from, 105); eq(R.a, 105);
  const l = CH.spread([{ y: 50 }, { y: 52 }, { y: 55 }, { y: 198 }, { y: 199 }], 17, 8, 200).sort((a, b) => a.ty - b.ty); l.forEach((q, k) => { if (k) ok(q.ty - l[k - 1].ty >= 17 - 1e-9); ok(q.ty <= 200 && q.ty >= 8); });
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
