// Kiểm thử khám nhanh: node tests/quick-check.test.js
'use strict';
const assert = require('assert');
['market-clock', 'lab-core', 'season', 'precedent', 'risk-profile', 'calc', 'quick-check'].forEach((f) => { try { require('../js/' + f + '.js'); } catch (e) { if (f !== 'market-clock') throw e; } });
const V = globalThis.VST;
function rng(s) { return () => { s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
const r = rng(5), bars = []; let p = 20;
for (let t = Date.UTC(2014, 0, 1) / 1000; t < Date.UTC(2026, 11, 22) / 1000; t += 86400) { const w = new Date(t * 1000).getUTCDay(); if (!w || w === 6) continue; const o = p; p *= 1 + (r() - 0.49) * 0.04; bars.push({ time: t, open: o, high: Math.max(o, p) * 1.01, low: Math.min(o, p) * 0.99, close: p, volume: 1000 + r() * 500 }); }
// Cú rơi 12% trong 3 phiên cuối → phải nhận ra "đang xảy ra".
const crash = bars.slice(0, -3).concat(bars.slice(-3).map((b, i) => { const c = bars[bars.length - 4].close * (1 - 0.04 * (i + 1)); return Object.assign({}, b, { open: c * 1.03, high: c * 1.04, low: c * 0.99, close: c }); }));
const run = (b, o) => V.quickCheck.run(Object.assign({ bars: b, ppy: 250, today: V.season.dayOf(Date.UTC(2026, 11, 22) / 1000), px: (v) => v.toFixed(2), hasVol: true }, o));
let n = 0, bad = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { bad++; console.log('✗ ' + name + '\n  ' + e.stack.split('\n').slice(0, 3).join('\n  ')); } };
t('Đủ các mục, chữ đầy đủ, không có số lỗi', () => {
  const x = run(bars, { value: { upside: 0.2, n: 5 } });
  assert.ok(x.length >= 8, String(x.length));
  x.forEach((i) => { assert.ok(i.title && i.value && i.text && i.tool); assert.ok(!/NaN|undefined|Infinity|null/.test(i.title + i.value + i.text), i.title + ': ' + i.value + ' ' + i.text); });
  assert.ok(/^Tăng \d+\/\d+ năm.*tăng \d+\/\d+ năm/.test(x.find((i) => i.tool === 'season').text), x.find((i) => i.tool === 'season').text);
  ['season', 'analog', 'profile', 'risk', 'value', 'event'].forEach((k) => assert.ok(x.some((i) => i.tool === k), k));
});
t('Nhận ra cú rơi vừa xảy ra, kèm tình huống để mở tiếp', () => {
  const x = run(crash).find((i) => i.cond || i.value === 'Bình thường');
  assert.ok(x.cond && V.precedent.cond(x.cond[0].id), JSON.stringify(x));
});
t('Ít dữ liệu thì không kết luận; không có định giá thì bỏ mục', () => {
  assert.deepStrictEqual(run(bars.slice(-200)), []); assert.ok(!run(bars).some((i) => i.tool === 'value'));
});
t('lab.parseNum: số kiểu Việt Nam và đuôi tr, tỷ, k', () => {
  const P = V.lab.parseNum;
  if (P('0.125') !== 0.125) throw new Error('0.125 → ' + P('0.125'));
  [['500tr', 5e8], ['1,5 tỷ', 1.5e9], ['94k', 94000], ['94.000', 94000], ['100.000.000', 1e8], ['250 triệu', 2.5e8], ['0,15', 0.15], ['5%', 5], ['20 nghìn', 20000]]
    .forEach((x) => assert.strictEqual(P(x[0]), x[1], x[0]));
  assert.strictEqual(P('abc'), null); assert.strictEqual(P('tr'), null); assert.strictEqual(P(''), null);
});
t('Cổ phiếu Việt Nam: nói rõ kết quả đo cả thị trường', () => {
  const x = run(crash, { vn: true, limit: 0.07 }), g = (k) => x.find((i) => i.tool === k).text;
  assert.ok(/không báo trước được/.test(g('season'))); assert.ok(/51%/.test(g('analog'))); assert.ok(/cả thị trường/.test(x.find((i) => i.cond).text));
});
console.log(n + '/' + (n + bad) + ' đạt');
process.exit(bad ? 1 : 0);
