// Kiểm thử js/forex.js: node tests/forex.test.js
const path = require('path');
require(path.join(__dirname, '..', 'js', 'forex.js'));
const fx = globalThis.VST.forex;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function ok(cond, msg) { if (!cond) throw new Error(msg || 'sai'); }
function eq(a, b, msg) { ok(a === b, (msg || '') + ' ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }
function near(a, b, eps, msg) { ok(a != null && Math.abs(a - b) <= (eps || 1e-6), (msg || '') + ' ' + a + ' ≠ ' + b); }

const R = { USD: 1, EUR: 0.8, JPY: 150, GBP: 0.75, CHF: 0.9, AUD: 1.5, CAD: 1.35, NZD: 1.6, SEK: 10, XAU: 0.0005 };

test('danh sách cặp, nhóm, đồng tiền', function () {
  eq(fx.MAJORS.length, 8);
  eq(fx.GROUPS.length, 4);
  ok(fx.PAIRS.indexOf('EURUSD') >= 0 && fx.PAIRS.indexOf('USDPLN') >= 0);
  eq(new Set(fx.PAIRS).size, fx.PAIRS.length, 'không trùng');
  ok(fx.CURRENCIES.indexOf('IDR') >= 0 && fx.CURRENCIES.indexOf('USD') >= 0);
  fx.CURRENCIES.forEach(function (c) { ok(fx.NAMES[c], 'có tên ' + c); });
  eq(fx.label('eurusd'), 'EUR/USD');
});

test('rate: tỷ giá chéo từ bảng theo USD', function () {
  near(fx.rate('EURUSD', R), 1.25);
  near(fx.rate('USDJPY', R), 150);
  near(fx.rate('EURJPY', R), 187.5);
  near(fx.rate('GBPUSD', R), 1 / 0.75);
  near(fx.rate('EURGBP', R), 0.75 / 0.8);
  near(fx.rate('XAUUSD', R), 2000);
  eq(fx.rate('USDVND', R), null, 'thiếu đồng');
  eq(fx.rate('EUR', R), null, 'mã sai');
  eq(fx.rate('EURUSD', null), null);
});

test('decimals và pip', function () {
  eq(fx.decimals('EURUSD'), 5);
  eq(fx.decimals('USDJPY'), 3);
  eq(fx.decimals('USDIDR'), 0);
  eq(fx.decimals('USDKRW'), 2);
  eq(fx.decimals('USDCNY'), 4);
  eq(fx.decimals('XAUUSD'), 2);
  eq(fx.pip('EURUSD'), 0.0001);
  eq(fx.pip('GBPJPY'), 0.01);
  eq(fx.pip('XAUUSD'), 0.1);
  eq(fx.fmtRate('EURUSD', 1.083456), '1,08346');
  eq(fx.fmtRate('USDJPY', 151.2), '151,200');
});

const ECB = {
  amount: 1, base: 'USD', start_date: '2025-01-02', end_date: '2026-12-14',
  rates: {
    '2025-12-12': { EUR: 0.82, JPY: 140, GBP: 0.78, CHF: 0.92, AUD: 1.55, CAD: 1.38, NZD: 1.7, SEK: 10.5 },
    '2026-11-13': { EUR: 0.81, JPY: 145, GBP: 0.76, CHF: 0.91, AUD: 1.52, CAD: 1.36, NZD: 1.65, SEK: 10.2 },
    '2026-12-07': { EUR: 0.805, JPY: 148, GBP: 0.755, CHF: 0.905, AUD: 1.51, CAD: 1.355, NZD: 1.62, SEK: 10.1 },
    '2026-12-11': { EUR: 0.802, JPY: 149, GBP: 0.752, CHF: 0.902, AUD: 1.505, CAD: 1.352, NZD: 1.61, SEK: 10.05 },
    '2026-12-14': { EUR: 0.8, JPY: 150, GBP: 0.75, CHF: 0.9, AUD: 1.5, CAD: 1.35, NZD: 1.6, SEK: 10 },
    'bad': { EUR: 1 },
  },
};

test('seriesFromEcb: chuỗi thời gian theo USD, sắp xếp, bỏ ngày hỏng', function () {
  const s = fx.seriesFromEcb(ECB);
  eq(s.dates.length, 5);
  eq(s.dates[0], '2025-12-12');
  eq(s.rates.EUR[4], 0.8);
  eq(s.rates.USD[0], 1);
  // Gốc EUR → đổi về gốc USD.
  const e = fx.seriesFromEcb({ base: 'EUR', rates: { '2026-01-02': { USD: 1.25, JPY: 187.5 } } });
  near(e.rates.EUR[0], 0.8);
  near(e.rates.JPY[0], 150);
  // Bản mới nhất.
  const l = fx.seriesFromEcb({ base: 'USD', date: '2026-12-14', rates: { EUR: 0.8 } });
  eq(l.dates[0], '2026-12-14');
  eq(fx.seriesFromEcb(null).dates.length, 0);
});

test('parseCoinbase, parseKlines, parseTicker', function () {
  const r = fx.parseCoinbase({ data: { currency: 'USD', rates: { EUR: '0.8', JPY: '150', XAU: '0.0005', BAD: 'x' } } });
  eq(r.EUR, 0.8);
  eq(r.USD, 1);
  eq(r.BAD, undefined);
  eq(fx.parseCoinbase({}), null);
  const k = fx.parseKlines([[1765497600000, '2000', '2010', '1990', '2005.5', '10'], ['x'], null]);
  eq(k.length, 1);
  eq(k[0][1], 2005.5);
  const t = fx.parseTicker({ lastPrice: '2010.5', priceChangePercent: '-0.75', highPrice: '2020', lowPrice: '1995' });
  eq(t.price, 2010.5);
  eq(t.chg, -0.75);
  eq(fx.parseTicker({ lastPrice: '0' }), null);
});

test('changes: so với mốc 1 ngày / 1 tuần / 1 tháng / 1 năm', function () {
  const s = fx.seriesFromEcb(ECB);
  const c = fx.changes('USDJPY', s, null);
  near(c.price, 150);
  near(c.d1, (150 / 149 - 1) * 100, 1e-9, 'd1 so với phiên trước');
  near(c.w1, (150 / 148 - 1) * 100, 1e-9, 'w1');
  near(c.m1, (150 / 145 - 1) * 100, 1e-9, 'm1');
  near(c.y1, (150 / 140 - 1) * 100, 1e-9, 'y1');
  // Có giá live ngày 15/12 → 1 ngày so với phiên 14/12.
  const live = { rates: Object.assign({}, R, { JPY: 151.5 }), at: Date.UTC(2026, 11, 15, 3) };
  const c2 = fx.changes('USDJPY', s, live);
  near(c2.price, 151.5);
  near(c2.d1, 1, 1e-9);
  eq(fx.changes('USDVND', s, live).d1, null);
});

test('strength và matrix', function () {
  const now = { USD: 1, EUR: 0.8, JPY: 150, GBP: 0.75, CHF: 0.9, AUD: 1.5, CAD: 1.35, NZD: 1.6 };
  const then = Object.assign({}, now, { JPY: 148.5 }); // yên mất giá 1% so với mọi đồng
  const st = fx.strength(now, then);
  eq(st.length, 8);
  eq(st[7].ccy, 'JPY', 'yếu nhất');
  ok(st[7].value < -0.9, 'yên giảm ~1%');
  ok(st[0].value > 0 && st[0].value < 0.2);
  eq(fx.strength(now, null).length, 0);
  const m = fx.matrix(now, then);
  eq(m.cells[0][0], null);
  const iu = m.ccys.indexOf('USD'), ij = m.ccys.indexOf('JPY');
  near(m.cells[iu][ij], (150 / 148.5 - 1) * 100, 1e-9);
  ok(m.cells[ij][iu] < 0);
});

test('snapshot và bucket', function () {
  const s = fx.seriesFromEcb(ECB);
  const sn = fx.snapshot(s, null, 'w1');
  eq(sn.date, '2026-12-07');
  eq(sn.now.JPY, 150);
  eq(fx.bucket(null, 'd1'), null);
  eq(fx.bucket(0.001, 'd1'), 'z');
  eq(fx.bucket(0.3, 'd1'), 'u3');
  eq(fx.bucket(-2, 'd1'), 'd5');
  eq(fx.bucket(0.85, 'corr'), 'u5');
  eq(fx.bucket(-0.3, 'corr'), 'd2');
});

test('pearson và correlation', function () {
  near(fx.pearson([1, 2, 3, 4], [2, 4, 6, 8]), 1);
  near(fx.pearson([1, 2, 3, 4], [8, 6, 4, 2]), -1);
  eq(fx.pearson([1, 1, 1], [1, 2, 3]), null);
  // Chuỗi giả: EUR và GBP cùng chiều, USDCHF ngược chiều EURUSD.
  const dates = [], eur = [], gbp = [], chf = [];
  let e = 0.9;
  for (let i = 0; i < 80; i++) {
    const d = new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString().slice(0, 10);
    e *= 1 + Math.sin(i * 1.7) * 0.004;
    dates.push(d); eur.push(e); gbp.push(e * 0.9); chf.push(e * 1.05);
  }
  const s = { dates: dates, rates: { USD: dates.map(() => 1), EUR: eur, GBP: gbp, CHF: chf } };
  const c = fx.correlation(['EURUSD', 'GBPUSD', 'USDCHF'], s, 60);
  near(c.m[0][1], 1, 1e-9);
  near(c.m[0][2], -1, 1e-9);
  eq(c.m[1][1], 1);
  eq(c.m[0][1], c.m[1][0]);
});

test('withGold, pairSeries', function () {
  const s = fx.seriesFromEcb(ECB);
  const g = fx.withGold(s, [[Date.UTC(2026, 11, 14), 2000], [Date.UTC(2026, 11, 11), 1980]]);
  near(fx.rate('XAUUSD', fx.ratesAt(g, 4)), 2000);
  eq(g.rates.XAU[0], null);
  const ps = fx.pairSeries('XAUUSD', g);
  eq(ps.length, 2);
  eq(s.rates.XAU, undefined, 'không sửa chuỗi gốc');
});

test('utcOffset: giờ mùa hè EU, Mỹ, Úc', function () {
  eq(fx.utcOffset('london', Date.UTC(2026, 0, 15)), 0);
  eq(fx.utcOffset('london', Date.UTC(2026, 6, 15)), 1);
  eq(fx.utcOffset('london', Date.UTC(2026, 2, 29, 0, 30)), 0, 'trước 01:00 UTC Chủ nhật cuối tháng 3/2026 (29/3)');
  eq(fx.utcOffset('london', Date.UTC(2026, 2, 29, 1, 30)), 1);
  eq(fx.utcOffset('newyork', Date.UTC(2026, 0, 15)), -5);
  eq(fx.utcOffset('newyork', Date.UTC(2026, 2, 8, 8)), -4, 'Chủ nhật thứ 2 tháng 3/2026 = 8/3');
  eq(fx.utcOffset('newyork', Date.UTC(2026, 10, 1, 7)), -5, 'Chủ nhật đầu tháng 11/2026 = 1/11');
  eq(fx.utcOffset('sydney', Date.UTC(2026, 0, 15)), 11);
  eq(fx.utcOffset('sydney', Date.UTC(2026, 6, 15)), 10);
  eq(fx.utcOffset('tokyo', Date.UTC(2026, 6, 15)), 9);
});

test('holidayNote: Giáng sinh, Năm mới theo ngày New York', function () {
  ok(fx.holidayNote(Date.UTC(2026, 11, 25, 15)).id === 'closed', '25/12 10h New York');
  ok(fx.holidayNote(Date.UTC(2026, 11, 25, 3)).id === 'thin', '25/12 10h sáng VN vẫn là tối 24/12 ở New York');
  ok(fx.holidayNote(Date.UTC(2027, 0, 1, 14)).id === 'closed');
  ok(fx.holidayNote(Date.UTC(2026, 11, 31, 14)).id === 'thin');
  ok(fx.holidayNote(Date.UTC(2026, 11, 23, 14)) === null);
});
test('sessions: trạng thái mở/đóng, giờ VN, giao thoa London – New York', function () {
  // Thứ Ba 15/12/2026 14:00 UTC = 21:00 VN: London (8–17 giờ London = 15:00–24:00 VN) và New York (8:00 NY = 13:00 UTC = 20:00 VN) cùng mở.
  const now = Date.UTC(2026, 11, 15, 14);
  const s = fx.sessions(now);
  const by = {};
  s.list.forEach(function (x) { by[x.id] = x; });
  ok(by.london.isOpen, 'London mở');
  ok(by.newyork.isOpen, 'New York mở');
  ok(!by.tokyo.isOpen, 'Tokyo đóng');
  eq(by.london.openVn, '15:00');
  eq(by.newyork.openVn, '20:00');
  eq(by.newyork.closeVn, '05:00');
  eq(by.tokyo.openVn, '07:00');
  const ov = s.overlaps.filter((o) => o.a === 'london' && o.b === 'newyork')[0];
  ok(ov && ov.active, 'đang giao thoa');
  eq(ov.startVn, '20:00');
  eq(ov.endVn, '00:00');
  ok(s.marketOpen);
  // Mùa hè: London mở 14:00 VN.
  const sum = fx.sessions(Date.UTC(2026, 6, 14, 8));
  eq(sum.list.filter((x) => x.id === 'london')[0].openVn, '14:00');
  // Thứ Bảy: thị trường nghỉ, không phiên nào mở.
  const sat = fx.sessions(Date.UTC(2026, 11, 19, 12));
  ok(!sat.marketOpen);
  ok(sat.list.every((x) => !x.isOpen));
  // Sydney mở phiên thứ Hai vào tối Chủ nhật giờ UTC.
  const sun = fx.sessions(Date.UTC(2026, 11, 20, 21, 30));
  ok(sun.list.filter((x) => x.id === 'sydney')[0].isOpen, 'Sydney mở sáng thứ Hai giờ Úc');
  ok(sun.marketOpen);
});

test('positionSize: khối lượng lệnh theo rủi ro', function () {
  const p = fx.positionSize({ balance: 10000, riskPct: 1, stopPips: 50, pair: 'EURUSD' });
  near(p.riskUsd, 100);
  near(p.pipValue, 10);
  near(p.lots, 0.2);
  near(p.units, 20000);
  const j = fx.positionSize({ balance: 10000, riskPct: 1, stopPips: 50, pair: 'USDJPY', usdRates: R });
  near(j.pipValue, 1000 / 150);
  near(j.lots, 100 / (50 * 1000 / 150));
  const j2 = fx.positionSize({ balance: 10000, riskPct: 1, stopPips: 50, pair: 'USDJPY', price: 150 });
  near(j2.lots, j.lots, 1e-9, 'dùng giá cặp khi thiếu bảng');
  const g = fx.positionSize({ balance: 10000, riskPct: 2, stopPips: 100, pair: 'XAUUSD' });
  near(g.pipValue, 10);
  near(g.lots, 0.2);
  eq(fx.positionSize({ balance: 0, riskPct: 1, stopPips: 50, pair: 'EURUSD' }), null);
  eq(fx.positionSize({ balance: 1000, riskPct: 1, stopPips: 50, pair: 'EURGBP' }), null, 'thiếu tỷ giá GBP');
});

test('convert, goldVnd', function () {
  near(fx.convert(100, 'EUR', 'JPY', R), 18750);
  near(fx.convert(1, 'USD', 'EUR', R), 0.8);
  eq(fx.convert(1, 'USD', 'VND', R), null);
  const g = fx.goldVnd(2000, 25000);
  near(g.perOz, 5e7);
  near(g.perLuong, 5e7 / 31.1034768 * 37.5);
  near(g.perChi, g.perLuong / 10);
  eq(fx.goldVnd(0, 25000), null);
});

test('parseVnGold, toLuong, vnGoldRows', function () {
  const json = {
    data: [
      { masp: 'N24K', tensp: 'Nhẫn Trơn PNJ 999.9', giamua: 15200, giaban: 15500 },
      { masp: 'SJC', tensp: 'Vàng miếng SJC 999.9', giamua: 15600, giaban: 15800 },
      { masp: 'X', tensp: 'Trang sức 18K', giamua: 10000, giaban: 11000 },
      { masp: 'Y', tensp: 'Hỏng' },
    ],
    updateDate: '15/12/2026 09:30',
  };
  const p = fx.parseVnGold(json);
  eq(p.items.length, 3);
  eq(p.time, '15/12/2026 09:30');
  eq(p.items[1].sell, 15800);
  // Giá theo nghìn đồng/chỉ, tham chiếu thế giới ~150 triệu/lượng → ×10.000.
  near(fx.toLuong(15800, 150e6), 158e6);
  near(fx.toLuong(158000000, 150e6), 158e6);
  eq(fx.toLuong(5, 150e6), null, 'quá xa tham chiếu');
  near(fx.toLuong(15800), 158e6, 1e-6, 'đoán theo độ lớn');
  const rows = fx.vnGoldRows(p, 150e6);
  eq(rows[0].kind, 'sjc');
  eq(rows[1].kind, 'ring');
  near(rows[0].buy, 156e6);
  // Chuỗi số có dấu chấm nghìn.
  const q = fx.parseVnGold({ items: [{ name: 'SJC', buy: '156.000.000', sell: '158.000.000' }] });
  eq(q.items[0].buy, 156000000);
  eq(fx.parseVnGold(null).items.length, 0);
  eq(fx.parseVnGold({ a: 1 }).items.length, 0);
});

test('carry, lastMove', function () {
  const c = fx.carry({ US: 4.5, JP: 0.5, XM: 2.15, AU: 3.85 });
  eq(c[0].area, 'US');
  near(c.filter((x) => x.area === 'JP')[0].diff, -4);
  eq(fx.carry(null).length, 0);
  const m = fx.lastMove([[1, 4.5], [2, 4.5], [3, 4.25], [4, 4.25]]);
  eq(m.t, 3);
  near(m.diff, -0.25);
  eq(fx.lastMove([[1, 1], [2, 1]]), null);
});

test('định dạng số', function () {
  eq(fx.fmtNum(1234567.891, 2), '1.234.567,89');
  eq(fx.fmtPct(0.123), '+0,12%');
  eq(fx.fmtPct(-1.5, 1), '-1,5%');
  eq(fx.fmtPct(null), '—');
  eq(fx.fmtMil(158000000), '158,00 triệu');
  eq(fx.parseNum('1.000'), 1000);
  eq(fx.parseNum('0.125'), 0.125, 'số 0 đứng đầu là số lẻ');
  eq(fx.parseNum('1,5'), 1.5);
  eq(fx.parseNum('2%'), 2);
  eq(fx.parseNum('abc'), null);
  eq(fx.sign(0.1), 'up');
  eq(fx.sign(-0.1), 'down');
  eq(fx.sign(0), 'ref');
  eq(fx.sparkPath([1, 2, 3], 100, 20).slice(0, 1), 'M');
  eq(fx.sparkPath([1], 100, 20), '');
});

test('pairStats, related: thống kê một cặp', function () {
  // EURUSD: EUR theo USD = 1 / giá; dựng giá 1,00 → 1,20 qua 2 năm lịch.
  const dates = [], eur = [], jpy = [];
  for (let i = 0; i < 300; i++) {
    const d = new Date(Date.UTC(2025, 5, 1) + i * 2 * 86400000).toISOString().slice(0, 10);
    dates.push(d);
    const px = 1 + 0.2 * i / 299 + (i % 2 ? 0.002 : -0.002);
    eur.push(1 / px);
    jpy.push(150 - 10 * i / 299);
  }
  const series = { dates: dates, rates: { EUR: eur, JPY: jpy } };
  const st = fx.pairStats('EURUSD', series, null);
  ok(st && Math.abs(st.now - (1.2 + 0.002)) < 1e-9, 'giá hiện tại = điểm cuối');
  ok(Math.abs(st.hi - st.now) < 1e-9 && st.pos === 1, 'đang ở đỉnh 52 tuần');
  ok(st.n === 260 && st.lo < st.hi);
  ok(st.vol > 0 && st.avgPips > 30 && st.avgPips < 50, 'biên độ TB ~40 pip');
  ok(st.ytd > 0, 'tăng từ đầu năm');
  ok(fx.pairStats('EURUSD', { dates: [], rates: {} }, null) === null);
  const rel = fx.related('EURUSD', ['USDJPY', 'EURUSD'], series, 3);
  ok(rel.length === 1 && rel[0].pair === 'USDJPY' && rel[0].r != null);
});

console.log((fail ? '✗' : '✓') + ' forex: ' + pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
