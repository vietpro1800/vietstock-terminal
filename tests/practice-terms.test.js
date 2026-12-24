// Kiểm thử từ điển của Luyện đọc đồ thị (js/practice-terms.js): node tests/practice-terms.test.js
const path = require('path'), fs = require('fs');
globalThis.window = globalThis; globalThis.VST = {};
const root = path.join(__dirname, '..'), js = (f) => require(path.join(root, 'js', f));
js('indicators.js'); js('backtest.js'); js('patterns.js'); js('practice-quiz.js'); js('practice-terms.js');
const { practiceTerms: T, practiceQuiz: Q, patterns: P } = globalThis.VST;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); } }
function ok(v, m) { if (!v) throw new Error(m || 'sai'); }
test('mỗi mục đủ tên, giải thích, nhóm; id không trùng; không ký hiệu định dạng', () => {
  const l = T.all(), ids = new Set(); ok(l.length > 140, 'ít mục: ' + l.length);
  l.forEach((t) => { ok(!ids.has(t.id), 'trùng ' + t.id); ids.add(t.id); ok(t.name && t.text.length > 25, t.id); ok(T.GROUPS.some((g) => g.id === t.g), t.id); ok(!/\*\*|undefined|<\/?[a-z]/.test(t.name + t.text + t.more), t.id); });
  T.GROUPS.forEach((g) => ok(l.filter((t) => t.g === g.id).length >= 5, g.id)); ok(l.filter((t) => t.g === 'pat').length === P.LIST.length);
});
test('link tới trang và tab có thật, bài luyện có thật', () => {
  const lab = fs.readdirSync(path.join(root, 'js')).filter((f) => /^lab-/.test(f)).map((f) => fs.readFileSync(path.join(root, 'js', f), 'utf8')).join('\n');
  T.all().forEach((t) => {
    if (t.link) {
      const [p, q] = t.link[0].split('?'), f = path.join(root, p); ok(fs.existsSync(f), t.link[0]); const h = fs.readFileSync(f, 'utf8'); ok(!/location\.replace/.test(h), 'trang chuyển hướng ' + p);
      if (q) { const tab = q.replace('tab=', ''); ok(p === 'lab.html' ? lab.indexOf("id: '" + tab + "', label") >= 0 : h.indexOf('data-tab="' + tab + '"') >= 0, 'không có tab ' + t.link[0]); }
    }
    if (t.quiz) { ok(Q.KINDS.some((k) => k.id === t.quiz.kind), t.id); if (t.quiz.sub) ok(Q.READS.concat(Q.MONEY).indexOf(t.quiz.sub) >= 0, t.id); if (t.quiz.group) ok(Q.GROUPS.some((g) => g.id === t.quiz.group)); }
  });
});
test('tìm không dấu, tên đúng lên đầu', () => {
  ok(T.search('rsi')[0].id === 'rsi'); ok(T.search('cat lo')[0].id === 'stop'); ok(T.search('CỐC TAY CẦM')[0].id === 'p-cupHandle'); ok(T.search('stop loss')[0].id === 'stop'); ok(T.search('p/e')[0].id === 'pe');
  ok(T.search('zzzzz').length === 0); ok(T.search('', 'risk').every((t) => t.g === 'risk'));
  ok(T.search('pe')[0].id === 'pe', 'pe → P/E trước Supertrend'); ok(T.search('t2')[0].id === 't2' || T.search('t2')[0].name === 'T+2'); ok(T.search('het room')[0].id === 'room'); ok(T.search('vcp').length > 0, 'vcp');
  ok(T.search('ma')[0].id === 'ma', 'ma → Đường trung bình (MA) trước MACD'); ok(T.search('cw')[0].id === 'cw'); ok(T.search('bollinger')[0].id === 'bb');
});
test('hình minh họa: đủ cho mẫu giá và mẫu nến, nến hợp lệ', () => {
  P.LIST.filter((p) => p.group === 'price' || p.group === 'candle').forEach((p) => ok(/^<svg/.test(T.sketch(p.id)) && !/NaN/.test(T.sketch(p.id)), 'thiếu hình ' + p.id));
  Object.keys(T.SK).forEach((k) => { ok(P.get(k), k); if (Array.isArray(T.SK[k])) T.SK[k].forEach((c) => ok(c[1] >= Math.max(c[0], c[3]) && c[2] <= Math.min(c[0], c[3]), k)); });
});
console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
