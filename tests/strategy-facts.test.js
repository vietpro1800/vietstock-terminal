// Kiểm thử js/strategy-facts.js (kết quả soát chiến lược trên giá thật). Chạy: `node tests/strategy-facts.test.js`.
const path = require('path'), assert = require('assert');
globalThis.window = globalThis;
['config', 'indicators', 'backtest', 'strategy-facts'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
const F = VST.strategyFacts, S = VST.backtest.STRATEGIES;
let fail = 0; const ok = (v, m) => { if (!v) { fail++; console.log('  ✗ ' + m); } };
Object.keys(S).forEach((id) => { const st = S[id]; if (st.derivativeOnly) return ok(!F.get(id), id + ' phái sinh không có số đo'); const f = F.get(id); ok(f && F.TABLE[id].length === 12 && F.VERDICTS[f.verdict], id + ' thiếu kết quả đo'); });
ok(Object.keys(F.TABLE).every((id) => S[id]), 'không có mã chiến lược lạ');
ok(F.get('calmHigh').verdict === 'edge' && F.get('retest').verdict === 'edge', 'hai chiến lược còn lợi thế');
ok(F.get('high52').verdict === 'faded' && F.get('rsi').verdict === 'none' && F.get('vcp').verdict === 'unsure', 'xếp loại');
ok(/^2014–2021: thắng 39%, lãi TB \+5,4%, so mức chung \+2,1% mỗi lệnh/.test(F.text('calmHigh')) && /^2017–2021/.test(F.text('relStrength')), 'câu mô tả');
ok(VST.config.signals.defaultStrategies.every((id) => F.get(id).verdict === 'edge'), 'mặc định Cảnh báo là chiến lược còn lợi thế');
ok(F.lib('weinstein').cls === 'up' && F.lib('near52').cls === 'ref' && F.lib('jt').cls === 'down' && F.lib('dogs') === null && /\+8,9% mỗi năm, có lúc lỗ sâu 46%, riêng từ 2022 \+1,8% mỗi năm/.test(F.lib('weinstein').text), 'Chiến lược nổi tiếng');
ok(F.rankNote('symbol').cls === 'down' && F.rankNote('vn30').cls === 'ref' && F.rankNote('all').cls === 'up' && F.rankNote('hnx') === null, 'độ bền bảng xếp hạng');
ok(F.factor('edge').cls === 'up' && F.factor('lowvol').cls === 'ref' && F.factor('momentum').cls === 'down' && F.factor('value') === null, 'kết quả từng nhân tố');
ok(Object.keys(F.SCORED).length === 58 && Object.keys(F.SCORED).every((id) => F.TABLE[id] && F.SCORED[id][2] <= F.SCORED[id][1] && F.SCORED[id][1] <= F.SCORED[id][3]), 'bảng đo với mã từ 80 điểm');
ok(Object.keys(F.SCORED).filter((id) => F.scored(id).good).length === 10 && F.scored('turtleSoup').cls === 'down' && F.scored('x') === null && /từ 2022 \+7,3% mỗi năm \(tùy bốc mã, \+4,1% đến \+9,1%\), từ 2014 \+19,9%/.test(F.scored('pocketPivot').text), 'câu mô tả với mã từ 80 điểm');
{ const b = []; let p = 20; for (let i = 0; i < 120; i++) { const up = i > 110 ? 1.02 : 1 + Math.sin(i / 5) * 0.002; const o = p; p *= up; b.push({ time: 1.7e9 + i * 86400, open: o, high: Math.max(o, p) * 1.002, low: Math.min(o, p) * 0.998, close: p, volume: i > 110 ? 3e6 : 1e6 }); }
  const a = F.agree(b); ok(Array.isArray(a) && a.every((id) => F.scored(id).good), 'đồng thuận chỉ lấy 10 chiến lược'); ok(F.agree(b.slice(0, 30)).length === 0 && F.agree(null).length === 0, 'thiếu nến'); ok(F.agree(b.slice(0, 113)).length >= 1, 'bứt phá có khối lượng thì có chiến lược báo'); }
{ // Phái sinh: đủ 59 chiến lược nến ngày và ORB, câu có cả hai giai đoạn
  const F = VST.strategyFacts, ids = Object.keys(VST.backtest.STRATEGIES); ids.forEach((id) => assert(F.deriv(id, false) && F.deriv(id, true), id));
  assert(/từ 2022 0,0% \(giữ/.test(F.deriv('basis', false).text), F.deriv('basis', false).text); assert.strictEqual(F.deriv('heikinAshi', true).cls, 'ref'); assert.strictEqual(F.deriv('basis', true).cls, 'down'); assert(/18 chiến lược/.test(F.deriv('heikinAshi', true).text)); assert.strictEqual(F.deriv('x'), null);
}
console.log(fail ? fail + ' lỗi' : 'đạt'); if (fail) process.exit(1);
