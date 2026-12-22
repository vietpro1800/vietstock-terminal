// Kiểm thử dải định giá kiểu Price Bands: node tests/pe-bands.test.js
globalThis.window = globalThis;
require('../js/config.js');
require('../js/data.js');
require('../js/pe-bands.js');
require('../js/snowflake.js');

const B = VST.peBands;
const VH = VST.ValuationHistorySource;
let pass = 0, fail = 0;
const queue = [];
function test(name, fn) { queue.push([name, fn]); }
function ok(c, msg) { if (!c) throw new Error(msg || 'sai'); }
function near(a, b, eps, msg) { if (!(Math.abs(a - b) <= (eps || 1e-9))) throw new Error((msg || '') + ' ' + a + ' ≠ ' + b); }
function eq(a, b, msg) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((msg || '') + ' ' + x + ' ≠ ' + y); }

// Nến ngày giả: mỗi ngày từ `from` (YYYY-MM-DD), giá theo hàm i → giá.
function makeBars(from, n, price) {
  const t0 = B.dayTime(from), out = [];
  for (let i = 0; i < n; i++) out.push({ time: t0 + i * 86400, open: 0, high: 0, low: 0, close: price(i), volume: 0 });
  return out;
}

test('dateKey / dayTime theo giờ VN, đảo ngược nhau', function () {
  eq(B.dateKey(B.dayTime('2024-03-15')), '2024-03-15');
  eq(B.dayTime('2024-01-01'), Date.UTC(2024, 0, 1) / 1000 - 7 * 3600);
});

test('monthsBack lùi tháng lịch, kẹp ngày cuối tháng', function () {
  eq(B.dateKey(B.monthsBack(B.dayTime('2024-05-31'), 3)), '2024-02-29');
  eq(B.dateKey(B.monthsBack(B.dayTime('2024-12-17'), 120)), '2014-12-17');
  eq(B.dateKey(B.monthsBack(B.dayTime('2024-01-15'), 1)), '2023-12-15');
});

test('periodOf: quý, năm (= quý 4), đối tượng', function () {
  eq(B.periodOf('2023Q2'), { y: 2023, q: 2, annual: false });
  eq(B.periodOf('2022'), { y: 2022, q: 4, annual: true });
  eq(B.periodOf({ year: 2021, quarter: 3 }), { y: 2021, q: 3, annual: false });
  eq(B.periodOf('abc'), null);
});

test('fromQuarterly: hiệu lực sau ngày kết thúc quý + lag, đổi đơn vị, quý thắng năm', function () {
  const s = B.fromQuarterly([
    { year: 2023, quarter: 4, eps: 2000 },
    { year: 2023, quarter: null, eps: 9999 },
    { year: 2023, quarter: 3, eps: 1500 },
    { year: 2022, quarter: null, eps: 1000 },
  ], 'eps', { lag: 45, scale: 1 / 1000 });
  eq(s.map((x) => x.v), [1, 1.5, 2]);
  eq(B.dateKey(s[1].t), '2023-11-14'); // 30/9 + 45 ngày
  eq(B.dateKey(s[2].t), '2024-02-14'); // 31/12 + 45 ngày
  eq(B.dateKey(s[0].t), '2023-02-14');
});

test('fromFiin đọc đúng cột của bảng FiinPro đã gói', function () {
  const vh = [['2023Q4', 2, 20, 3, 40], ['2024Q1', 2.5, 21, null, 42]];
  eq(B.fromFiin(vh, 'pb', { lag: 0 }).map((x) => x.v), [20, 21]);
  eq(B.fromFiin(vh, 'pcf', { lag: 0 }).map((x) => x.v), [3]);
  eq(B.fromFiin(vh, 'xx'), []);
});

test('fromRatios: fund = giá / bội số, giữ nguyên khi đổi nhỏ, bỏ bội số ≤ 0', function () {
  const bars = makeBars('2024-01-01', 10, (i) => (i < 5 ? 10 : 12));
  const rows = [
    { date: '2024-01-01', v: 10 },     // fund 1
    { date: '2024-01-02', v: 10.02 },  // fund ~0,998 → đổi < 0,5% nên giữ
    { date: '2024-01-03', v: -5 },     // lỗ → bỏ
    { date: '2024-01-07', v: 6 },      // giá 12 / 6 = 2
  ];
  const f = B.fromRatios(bars, rows);
  eq(f.length, 2);
  near(f[0].v, 1); near(f[1].v, 2);
  eq(B.dateKey(f[1].t), '2024-01-07');
});

test('compute: TB, σ, 5 dải = fund hiện tại × mức bội số', function () {
  // fund cố định 2; bội số lần lượt 8, 12 (σ = 2, TB = 10).
  const bars = makeBars('2024-01-01', 40, (i) => (i % 2 ? 24 : 16));
  const fund = [{ t: bars[0].time, v: 2 }];
  const r = B.compute(bars, fund, { span: 'ALL', metric: 'pe' });
  ok(r.enough, 'đủ điểm');
  near(r.mean, 10); near(r.sd, 2); eq(r.n, 40);
  eq(r.levels.map((L) => L.id), ['p2', 'p1', 'm', 'n1', 'n2']);
  eq(r.levels.map((L) => L.mult), [14, 12, 10, 8, 6]);
  eq(r.levels.map((L) => L.px), [28, 24, 20, 16, 12]);
  near(r.current, 12); eq(r.price, 24); eq(r.fund, 2);
  eq(B.zone(r), 'p1');
  near(B.bandAt(r, r.points[0], -2), 12);
});

test('compute: khung thời gian cắt đúng, thiếu điểm thì không có dải', function () {
  const bars = makeBars('2023-01-01', 400, (i) => 10 + (i % 7));
  const fund = [{ t: bars[0].time, v: 1 }];
  const all = B.compute(bars, fund, { span: 'ALL', metric: 'pe' });
  const m3 = B.compute(bars, fund, { span: '3M', metric: 'pe' });
  eq(all.points.length, 400);
  ok(m3.points.length >= 89 && m3.points.length <= 93, 'khoảng 3 tháng: ' + m3.points.length);
  ok(m3.from >= B.monthsBack(bars[399].time, 3));
  const short = B.compute(bars.slice(0, 10), fund, { span: 'ALL', metric: 'pe' });
  ok(!short.enough && short.levels.length === 0, 'ít hơn 20 điểm');
});

test('compute: không dùng số liệu tương lai, bỏ phiên lỗ và bội số quá cao', function () {
  const bars = makeBars('2024-01-01', 60, () => 10);
  const fund = [{ t: bars[0].time, v: 1 }, { t: bars[30].time, v: -1 }, { t: bars[40].time, v: 0.05 }, { t: bars[50].time, v: 2 }];
  const r = B.compute(bars, fund, { span: 'ALL', metric: 'pe' });
  eq(r.points[29].fund, 1); eq(r.points[30].fund, -1);
  eq(r.points[30].mult, null);      // lỗ
  eq(r.points[45].mult, null);      // 10 / 0,05 = 200 > 100
  eq(r.points[55].mult, 5);
  eq(r.n, 40);
  // Fund chỉ có hiệu lực từ t: nến trước đó không có fund.
  const late = B.compute(bars, [{ t: bars[10].time, v: 1 }], { span: 'ALL', metric: 'pe' });
  eq(late.points[0].t, bars[10].time);
});

test('table: đủ 4 dòng, dòng thiếu số liệu đánh dấu', function () {
  const bars = makeBars('2024-01-01', 40, (i) => (i % 2 ? 24 : 16));
  const rows = B.table(bars, { pe: [{ t: bars[0].time, v: 2 }], pb: [{ t: bars[30].time, v: 10 }] }, 'ALL');
  eq(rows.map((r) => r.id), ['pe', 'pb', 'pcf', 'ps']);
  near(rows[0].mean, 10); near(rows[0].plus, 12); near(rows[0].minus, 8);
  near(rows[0].pxMean, 20); near(rows[0].pxPlus, 24); near(rows[0].pxMinus, 16);
  ok(rows[1].missing && rows[1].short, 'P/B chỉ có 10 phiên');
  ok(rows[2].missing && !rows[2].short, 'P/CF không có số liệu');
});

test('downsample giữ điểm đầu, cuối và điểm đổi bậc', function () {
  const pts = [];
  for (let i = 0; i < 1000; i++) pts.push({ t: i, fund: i < 501 ? 1 : 2 });
  const d = B.downsample(pts, 100);
  ok(d.length < 200, 'ít điểm hơn');
  eq(d[0].t, 0); eq(d[d.length - 1].t, 999);
  ok(d.some((p) => p.t === 501), 'giữ phiên đổi bậc');
  eq(B.downsample(pts.slice(0, 50), 100).length, 50);
});

test('parseTcbs: lịch sử quý cũ → mới, bỏ dòng không có số', function () {
  const rows = VH.parseTcbs([
    { year: 2024, quarter: 1, earningPerShare: 3000, bookValuePerShare: 25000, priceToEarning: 9, priceToBook: 1.1 },
    { year: 2023, quarter: 4, earningPerShare: 2800, bookValuePerShare: 24000 },
    { year: 2023, quarter: 3 },
  ]);
  eq(rows.map((r) => r.year + 'Q' + r.quarter), ['2023Q4', '2024Q1']);
  eq(rows[1].eps, 3000);
});

test('parseVnd: tách P/E, P/B theo itemCode, cần ≥ 20 ngày', function () {
  const data = [];
  for (let i = 1; i <= 25; i++) {
    const d = '2024-02-' + String(i).padStart(2, '0');
    data.push({ itemCode: '51006', value: 10 + i / 10, reportDate: d }, { itemCode: '51012', value: 1.5, reportDate: d });
  }
  const r = VH.parseVnd({ data: data });
  eq(r.pe.length, 25); eq(r.pb.length, 25);
  eq(r.pe[0], { date: '2024-02-01', v: 10.1 });
  eq(VH.parseVnd({ data: data.slice(0, 10) }), null);
});

test('parseTcbsEval: lấy indexPe / indexPb khi là chỉ số', function () {
  const data = [];
  for (let i = 1; i <= 22; i++) data.push({ from: '2024-03-' + String(i).padStart(2, '0'), pe: 8, pb: 1, indexPe: 13, indexPb: 1.7 });
  const s = VH.parseTcbsEval({ data: data }, false), x = VH.parseTcbsEval({ data: data }, true);
  eq(s.pe[0].v, 8); eq(x.pe[0].v, 13); eq(x.pb[0].v, 1.7);
});

test('ValuationHistorySource: thử VNDirect trước, lỗi thì sang TCBS, hết nguồn thì báo lỗi tiếng Việt', async function () {
  const realFetch = globalThis.fetch;
  const calls = [];
  const vndData = [];
  for (let i = 1; i <= 25; i++) vndData.push({ itemCode: '51006', value: 12, reportDate: '2024-04-' + String(i).padStart(2, '0') });
  const tcbs = [1, 2, 3, 4, 1].map((q, i) => ({ year: 2023 + (i === 4 ? 1 : 0), quarter: q, earningPerShare: 1000 + i }));
  function res(body, status) {
    return { ok: !status, status: status || 200, json: async () => body, text: async () => JSON.stringify(body) };
  }
  try {
    globalThis.fetch = async function (url) {
      calls.push(url);
      if (/VNINDEX/.test(url) && /api-finfo/.test(url)) return res({ data: vndData });
      if (/financialratio/.test(url) && /HPG/.test(url)) return res(tcbs);
      return res({}, 404);
    };
    const src = new VH({ cache: new Map() });
    const ix = await src.get('VNINDEX');
    eq(ix.sources, ['VNDirect']); eq(ix.daily.pe.length, 25); eq(ix.quarterly, null);
    const st = await src.get('hpg');
    eq(st.sources, ['TCBS']); eq(st.quarterly.length, 5);
    ok(calls.some((u) => /ratios\?q=code:HPG/.test(u)), 'đã thử VNDirect cho HPG trước');
    let err = null;
    try { await src.get('ZZZ'); } catch (e) { err = e; }
    ok(err && /Chưa lấy được lịch sử P\/E, P\/B của mã ZZZ/.test(err.message), 'báo lỗi');
    // Bộ nhớ: gọi lại không tải lần nữa.
    const n = calls.length;
    await src.get('VNINDEX');
    eq(calls.length, n);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('parseVietcap: quý → số liệu mỗi cổ phiếu theo số CP hiện tại; ngày → { date, v }', function () {
  const q = VH.parseVietcap({ quarterly: [
    [2024, 2, 2000e9, 200e6, 10, 2, 0, null],
    [2024, 1, 1000e9, 100e6, 10, 2, 1, -5],
    [2023, 4, 900e9, 100e6, -9, 1.5, 1, 9],
    [2023, 3, 800e9, 100e6, 8, 1.6, 1, 8],
    [2023, 2, 0, 100e6, 8, 1.6, 1, 8],
  ] });
  eq(q.daily, null);
  eq(q.quarterly.length, 4);
  eq(q.quarterly.map((r) => r.year * 10 + r.quarter), [20233, 20234, 20241, 20242]);
  const last = q.quarterly[3];
  eq(last.eps, 1000); eq(last.bvps, 5000); eq(last.sps, null); eq(last.cfps, null);
  eq(q.quarterly[1].eps, -500);                 // lỗ giữ dấu âm (dải tự bỏ phiên lỗ)
  eq(q.quarterly[2].cfps, -1000);
  eq(VH.parseVietcap({ quarterly: [[2024, 1, 1, 1, 1, 1, 1, 1]] }), null);
  const days = [];
  for (let i = 1; i <= 21; i++) days.push(['2024-05-' + String(i).padStart(2, '0'), 12 + i / 100]);
  const d = VH.parseVietcap({ daily: { pe: days.concat([['xx', 3], ['2024-06-01', 0]]), pb: [] } });
  eq(d.quarterly, null); eq(d.daily.pe.length, 21); eq(d.daily.pe[0], { date: '2024-05-01', v: 12.01 }); eq(d.daily.pb, []);
  eq(VH.parseVietcap({ daily: { pe: days.slice(0, 5) } }), null);
  eq(VH.parseVietcap({ error: 'upstream' }), null);
});

test('ValuationHistorySource: máy chủ vst-val trước (gửi token + apikey), lỗi thì sang nguồn dự phòng', async function () {
  const realFetch = globalThis.fetch;
  const calls = [];
  function res(body, status) {
    return { ok: !status, status: status || 200, json: async () => body, text: async () => JSON.stringify(body) };
  }
  const rows = [1, 2, 3, 4].map((qq) => [2024, qq, 1000e9, 100e6, 10, 2, 1, 5]);
  try {
    globalThis.fetch = async function (url, init) {
      calls.push({ url: url, h: (init && init.headers) || {} });
      if (/vst-val\?symbol=HPG/.test(url)) return res({ symbol: 'HPG', source: 'vietcap', quarterly: rows });
      if (/vst-val/.test(url)) return res({ error: 'upstream' }, 502);
      return res({}, 404);
    };
    const src = new VH({ cache: new Map(), proxyUrl: 'https://x.supabase.co/functions/v1/vst-val', apikey: 'pk', token: async () => 'tok' });
    const st = await src.get('HPG');
    eq(st.sources, ['Vietcap']); eq(st.quarterly.length, 4); eq(st.quarterly[0].eps, 1000);
    eq(calls[0].h.Authorization, 'Bearer tok'); eq(calls[0].h.apikey, 'pk');
    let err = null;
    try { await src.get('VNINDEX'); } catch (e) { err = e; }
    ok(err && /VN-Index/.test(err.message), 'hết nguồn thì báo lỗi');
    ok(calls.some((c) => /api-finfo/.test(c.url)), 'đã thử nguồn dự phòng');
    const noTok = new VH({ cache: new Map(), proxyUrl: 'https://x.supabase.co/functions/v1/vst-val', token: async () => null });
    calls.length = 0;
    try { await noTok.get('HPG'); } catch (e) { /* dự phòng lỗi */ }
    ok(!calls.some((c) => /vst-val/.test(c.url)), 'chưa đăng nhập thì không gọi máy chủ');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('compute: σ lớn hơn trung bình hoặc đang lỗ → mức bội số / giá âm để trống', function () {
  const bars = [], t0 = Date.UTC(2025, 0, 1) / 1000;
  for (let i = 0; i < 120; i++) bars.push({ time: t0 + i * 86400, close: i % 10 === 0 ? 90 : 2 });
  const r = B.compute(bars, [{ t: t0 - 86400, v: 1 }], { span: 'ALL', metric: 'pe' });
  ok(r.sd > r.mean, 'dữ liệu mẫu có σ > TB');
  const lo = r.levels.find((l) => l.k === -2);
  eq(lo.mult, null); eq(lo.px, null);
  eq(B.bandAt(r, r.points[5], -2), null);
  ok(B.bandAt(r, r.points[5], 1) > 0);
  eq(B.bandAt(r, { fund: -1 }, 1), null, 'đang lỗ');
  const row = B.table(bars, { pe: [{ t: t0 - 86400, v: 1 }] }, 'ALL').find((x) => x.id === 'pe');
  eq(row.minus, null); eq(row.pxMinus, null);
});

test('snowflake.perShareHistory: 4 quý gần nhất, số năm cho quý 4, sổ sách trừ CĐKKS', function () {
  const c = {
    shares: 1000000,
    v: {
      niP: { '2023Q1': 1e9, '2023Q2': 1e9, '2023Q3': 1e9, '2023Q4': 2e9, '2022': 3e9 },
      cfo: { '2023Q1': 5e8, '2023Q2': 5e8, '2023Q3': 5e8, '2023Q4': 5e8 },
      rev: { '2023': 2e10 },
      eq: { '2023Q4': 2e10, '2022': 1.8e10 },
      mi: { '2023Q4': 2e9 },
    },
  };
  const h = VST.snowflake.perShareHistory(c, 'corp');
  const row = h.find((r) => r[0] === '2023Q4');
  eq(row, ['2023Q4', 5, 18, 2, 20]);           // EPS 5 nghìn, BVPS (20 − 2) tỷ / 1 triệu CP, CFPS 2, SPS từ số năm
  const y22 = h.find((r) => r[0] === '2022Q4');
  eq(y22[1], 3); eq(y22[2], 18);
  ok(!h.some((r) => r[0] === '2023Q2'), 'quý chưa đủ 4 quý và không có sổ sách thì bỏ');
  eq(VST.snowflake.perShareHistory({ v: {}, shares: 0 }), null);
});

(async function () {
  for (const [name, fn] of queue) {
    try { await fn(); pass++; console.log('  ✓ ' + name); } catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + e.message); }
  }
  console.log('\n' + pass + ' đạt, ' + fail + ' lỗi');
  if (fail) process.exit(1);
})();
