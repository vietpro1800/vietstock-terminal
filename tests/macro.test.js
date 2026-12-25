// Kiểm thử js/macro.js (lịch kinh tế, chuỗi số liệu vĩ mô, tỷ giá, tin của trang Vĩ mô): node tests/macro.test.js
const path = require('path');
require(path.join(__dirname, '..', 'js', 'macro.js'));
const mc = globalThis.VST.macro;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function ok(cond, msg) { if (!cond) throw new Error(msg || 'sai'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'khác') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= tol)) throw new Error((msg || 'lệch') + ': ' + a + ' ≠ ' + b); }

const FF = [
  { title: 'CPI m/m', country: 'USD', date: '2026-12-10T08:30:00-05:00', impact: 'High', forecast: '0.3%', previous: '0.2%' },
  { title: 'Bank Holiday', country: 'JPY', date: '2026-12-09T00:00:00-05:00', impact: 'Holiday', forecast: '', previous: '' },
  { title: 'German ZEW Economic Sentiment', country: 'EUR', date: '2026-12-09T05:00:00-05:00', impact: 'Medium', forecast: '25.1', previous: '22.4' },
  { title: 'Unemployment Claims', country: 'USD', date: '2026-12-11T08:30:00-05:00', impact: 'Low', forecast: '220K', previous: '215K' },
  { title: 'Cash Rate', country: 'AUD', date: '2026-12-10T22:30:00-05:00', impact: 'High', forecast: '3.60%', previous: '3.60%' },
  { bad: 1 },
  { title: 'Ngày hỏng', country: 'USD', date: 'xx', impact: 'High' },
];

test('đọc lịch Forex Factory: giờ UTC, sao, nhóm, sắp xếp', function () {
  const ev = mc.parseCalendar(FF);
  eq(ev.length, 5, 'bỏ dòng hỏng');
  eq(ev[0].title, 'Bank Holiday');
  eq(ev[0].impact, 0); ok(ev[0].holiday);
  const cpi = ev.find(function (e) { return e.title === 'CPI m/m'; });
  eq(cpi.t, Date.UTC(2026, 11, 10, 13, 30), '08:30 New York = 13:30 UTC');
  eq(cpi.impact, 3); eq(cpi.group, 'US');
  eq(mc.vnTime(cpi.t), '20:30', 'giờ VN');
  eq(ev.find(function (e) { return e.cur === 'AUD'; }).group, 'OTHER');
  for (let i = 1; i < ev.length; i++) ok(ev[i - 1].t <= ev[i].t, 'theo giờ');
});

test('lọc lịch theo quốc gia, sao, hôm nay', function () {
  const ev = mc.parseCalendar(FF);
  const now = Date.UTC(2026, 11, 10, 3, 0); // 10:00 10/12 giờ VN
  eq(mc.filterCalendar(ev, { groups: ['US'], now: now }).length, 2);
  eq(mc.filterCalendar(ev, { minImpact: 3, now: now }).length, 2, 'chỉ 3 sao, bỏ nghỉ lễ');
  eq(mc.filterCalendar(ev, { minImpact: 1, now: now }).length, 5, 'tất cả kể cả nghỉ lễ');
  const today = mc.filterCalendar(ev, { range: 'today', now: now });
  ok(today.every(function (e) { return mc.vnDayKey(e.t) === '2026-12-10'; }));
  eq(today.length, 1, 'CPI 20:30 hôm nay; RBA 10:30 sáng mai giờ VN');
  eq(mc.filterCalendar(ev, { range: 'tomorrow', now: now }).length, 2);
  const days = mc.groupByDay(ev);
  ok(days.length >= 3); ok(/^Thứ/.test(days[0].label));
});

test('sự kiện kế tiếp và đếm ngược', function () {
  const ev = mc.parseCalendar(FF);
  const n = mc.nextEvent(ev, Date.UTC(2026, 11, 10, 3, 0));
  eq(n.title, 'CPI m/m');
  eq(mc.countdown(3723000), '01:02:03');
  eq(mc.countdown(90061000), '1 ngày 01:01:01');
  eq(mc.countdown(-5), '00:00:00');
});

test('so thực tế với dự báo (đảo chiều cho thất nghiệp)', function () {
  eq(mc.surprise('0.4%', '0.3%', false), 1);
  eq(mc.surprise('0.2%', '0.3%', false), -1);
  eq(mc.surprise('0.3%', '0.3%', false), 0);
  eq(mc.surprise('230K', '220K', mc.isInverse('Unemployment Claims')), -1);
  eq(mc.surprise('', '0.3%', false), null);
  eq(mc.parseNum('-1.2B').v, -1.2); eq(mc.parseNum('215K').unit, 'K'); eq(mc.parseNum(''), null);
});

test('tên tiếng Việt cho sự kiện', function () {
  eq(mc.viTitle('Core CPI m/m'), 'CPI lõi (so tháng trước)');
  eq(mc.viTitle('Non-Farm Employment Change'), 'Việc làm phi nông nghiệp (NFP)');
  eq(mc.viTitle('German Manufacturing PMI'), 'Đức: PMI sản xuất');
  eq(mc.viTitle('Fed Chair Powell Speaks'), 'Fed Chair Powell phát biểu');
  eq(mc.viTitle('German Prelim CPI m/m'), 'Đức: CPI (so tháng trước) (sơ bộ)');
  eq(mc.viTitle('Flash Services PMI'), 'PMI dịch vụ (sơ bộ)');
  eq(mc.viTitle('Something Odd'), '');
});

test('đọc CSV FRED (bỏ ô trống và dấu chấm)', function () {
  const s = mc.parseFredCsv('observation_date,DGS10\n2026-12-08,4.10\n2026-12-09,\n2026-12-10,.\n2026-12-11,4.15\n');
  eq(s.length, 2); eq(s[1][0], Date.UTC(2026, 11, 11)); eq(s[1][1], 4.15);
  eq(mc.parseFredCsv('<html>lỗi</html>').length, 0);
});

test('đọc CSV BIS có ngoặc kép', function () {
  const csv = 'FREQ,REF_AREA,UNIT_MEASURE,TITLE,TIME_PERIOD,OBS_VALUE\n' +
    'M,US,368,"Policy rate, United States",2026-10,4.125\n' +
    'M,US,368,"Policy rate, United States",2026-11,3.875\n' +
    'M,XM,368,"Policy rate, Euro area",2026-11,2\n';
  const o = mc.parseBisCsv(csv);
  eq(o.US.length, 2); eq(o.US[1][1], 3.875); eq(o.US[1][0], Date.UTC(2026, 10, 1)); eq(o.XM[0][1], 2);
  eq(mc.parseCsv('a,"b ""c"", d"\n')[0][1], 'b "c", d');
});

test('đọc IMF và World Bank', function () {
  const imf = mc.parseImf({ values: { NGDP_RPCH: { USA: { 2024: 2.8, 2025: 2.0, 2026: 1.9 }, VNM: { 2025: 7.1 } } } }, 'NGDP_RPCH', ['USA', 'VNM', 'XXX']);
  eq(imf.USA.length, 3); eq(imf.VNM[0][1], 7.1); ok(!imf.XXX);
  const wb = mc.parseWb([{ page: 1 }, [
    { countryiso3code: 'VNM', date: '2024', value: 405.1 }, { countryiso3code: 'VNM', date: '2023', value: 380 },
    { countryiso3code: 'VNM', date: '2025', value: null }]]);
  eq(wb.VNM.length, 2); eq(wb.VNM[0][1], 380);
  eq(Object.keys(mc.parseWb({ message: 'lỗi' })).length, 0);
});

test('ô năm của bảng: năm gần nhất đã có + dự báo năm nay', function () {
  const s = [[Date.UTC(2024, 0, 1), 2.8], [Date.UTC(2025, 0, 1), 2.0], [Date.UTC(2026, 0, 1), 1.9], [Date.UTC(2027, 0, 1), 2.1]];
  const c = mc.annualCell(s, Date.UTC(2026, 11, 12));
  eq(c.v, 2.0); eq(mc.periodLabel(c.t, 'A'), '2025'); eq(c.next.v, 1.9);
  eq(mc.periodLabel(Date.UTC(2026, 6, 1), 'Q'), 'Q3/2026'); eq(mc.periodLabel(Date.UTC(2026, 10, 1), 'M'), 'T11/2026');
});

test('tỷ giá Vietcombank', function () {
  const x = '<ExrateList><DateTime>12/12/2026 12:09:00 PM</DateTime>' +
    '<Exrate CurrencyCode="USD" CurrencyName="US DOLLAR" Buy="25,840.00" Transfer="25,870.00" Sell="26,250.00" />' +
    '<Exrate CurrencyCode="KWD" Buy="-" Transfer="84,000.00" Sell="87,000.00" /></ExrateList>';
  const v = mc.parseVcb(x);
  eq(v.rates.USD.sell, 26250); eq(v.rates.USD.transfer, 25870); eq(v.rates.KWD.buy, null);
  eq(v.time, Date.UTC(2026, 11, 12, 5, 9), '12:09 trưa giờ VN = 05:09 UTC');
  eq(mc.parseVcb('<x/>').rates.USD, undefined);
});

test('DXY tính từ tỷ giá ECB', function () {
  // EURUSD 1.08, USDJPY 150, GBPUSD 1.27, USDCAD 1.36, USDSEK 10.5, USDCHF 0.88 → DXY ≈ 104
  const r = { EUR: 1 / 1.08, JPY: 150, GBP: 1 / 1.27, CAD: 1.36, SEK: 10.5, CHF: 0.88 };
  near(mc.dxy(r), 104.0, 1.0);
  eq(mc.dxy({ EUR: 1 }), null);
  const s = mc.dxySeries({ base: 'USD', start_date: '2026-12-01', rates: { '2026-12-02': r, '2026-12-01': r } });
  eq(s.length, 2); ok(s[0][0] < s[1][0]);
  eq(mc.dxySeries({ base: 'USD', date: '2026-12-11', rates: r }).length, 1);
});

test('biến đổi chuỗi: so tháng trước, so cùng kỳ, chênh lệch', function () {
  const s = [];
  for (let i = 0; i < 14; i++) s.push([Date.UTC(2025, i, 1), 100 + i]);
  const mom = mc.transform(s, 'mom');
  near(mom[0][1], 1, 1e-9); eq(mom.length, 13);
  const yoy = mc.transform(s, 'yoy');
  eq(yoy.length, 2); near(yoy[0][1], 12, 1e-9);
  eq(mc.transform(s, 'diff')[0][1], 1);
  const l = mc.latest(s);
  eq(l.v, 113); eq(l.chg, 1);
});

test('số thực tế lịch Mỹ từ FRED', function () {
  const cpi = [];
  for (let i = 0; i < 12; i++) cpi.push([Date.UTC(2026, i, 1), 300 + i * 0.6]);
  const ev = mc.parseCalendar(FF).find(function (e) { return e.title === 'CPI m/m'; });
  eq(mc.usActual(ev, cpi, ev.t - 1), '', 'chưa tới giờ');
  eq(mc.usActual(ev, cpi, ev.t + 1000), (0.6 / 306 * 100).toFixed(1) + '%', 'kỳ tháng 11');
  const claims = [[Date.UTC(2026, 11, 5), 231000], [Date.UTC(2026, 10, 28), 215000]].reverse();
  const cl = mc.parseCalendar(FF).find(function (e) { return e.title === 'Unemployment Claims'; });
  eq(mc.usActual(cl, claims, cl.t + 1000), '231K', 'tuần kết thúc 5/12');
  eq(mc.usActualSpec({ cur: 'EUR', title: 'CPI m/m' }), null);
});

test('chuỗi lịch sử cho sự kiện', function () {
  eq(mc.historyFor({ cur: 'USD', title: 'CPI y/y' }).id, 'CPIAUCNS');
  const r = mc.historyFor({ cur: 'AUD', title: 'Cash Rate' });
  eq(r.kind, 'bis'); eq(r.area, 'AU');
  eq(mc.historyFor({ cur: 'EUR', title: 'German Prelim CPI m/m' }).ind, 'PCPIPCH');
  eq(mc.historyFor({ cur: 'JPY', title: 'Unemployment Rate' }).ind, 'LUR');
  eq(mc.historyFor({ cur: 'GBP', title: 'Claimant Count Change' }), null);
});

test('tin vĩ mô: gắn chủ đề, bỏ trùng, bỏ tin ngoài chủ đề', function () {
  const items = [
    { title: 'Fed holds rates steady as inflation cools', link: 'https://a.com/1?x=1', time: 100, source: 'A' },
    { title: 'Fed holds rates steady as inflation cools', link: 'https://b.com/2', time: 90, source: 'B' },
    { title: 'Giá dầu tăng mạnh, tỷ giá USD/VND hạ nhiệt', link: 'https://c.vn/3', time: 200, source: 'C' },
    { title: 'Celebrity wedding', link: 'https://d.com/4', time: 300, source: 'D' },
    { title: 'Press release: board meeting', link: 'https://fed.gov/5', time: 50, source: 'Fed', always: true },
    { title: 'Lỗi', link: 'javascript:x', time: 400 },
  ];
  const out = mc.mergeNews(items, 10);
  eq(out.length, 3); eq(out[0].source, 'C');
  ok(out[0].topics.indexOf('oil') >= 0 && out[0].topics.indexOf('fx') >= 0);
  ok(out[1].topics.indexOf('fed') >= 0 && out[1].topics.indexOf('inflation') >= 0);
  eq(mc.ago(100, 100 + 7200), '2 giờ trước');
});

test('tin vĩ mô: số tiền không phải tỷ giá, tin Trung Quốc phải có ngữ cảnh kinh tế, một chữ trong tóm tắt không đủ', function () {
  const t = (title, summary) => (mc.mergeNews([{ title: title, summary: summary, link: 'https://x.vn/a', time: 1, source: 'X' }], 5)[0] || { topics: null }).topics;
  eq(t('Ukraine chi 35 triệu euro, thao luyện đánh cầu Crimea ở châu Âu'), null);
  eq(t('Elon Musk đăng ảnh 2 cổ phiếu SpaceX trị giá 308 USD trong tài khoản trẻ em'), null);
  eq(t('Paraguay plans $2 billion global bond sale').join(), 'rates');
  eq(t('Điểm bất thường trong ba ca mắc MERS ở Trung Quốc'), null);
  eq(t('Vì sao xuất khẩu của Trung Quốc tăng mạnh').join(), 'china');
  eq(t('Trả lương theo giá trị', 'Chính sách mới hỗ trợ tăng trưởng'), null);
  eq(t('Dollar slips ahead of data').join(), 'fx');
  eq(t('Tỷ giá USD/VND hôm nay: 26.270 đồng').join(), 'fx');
  eq(t('USD giảm giá').join(), 'fx');
});

test('transform mom: thiếu một tháng thì bỏ điểm ngay sau chỗ trống', function () {
  const M = (m) => Date.UTC(2025, m, 1);
  const s = [[M(5), 100], [M(6), 101], [M(7), 102], [M(8), 103], [M(10), 105], [M(11), 106]];
  const r = mc.transform(s, 'mom');
  eq(r.length, 4); ok(!r.some((p) => p[0] === M(10)));
});

test('lịch họp NHTW kế tiếp', function () {
  const m = mc.nextMeetings([{ bank: 'Fed', at: '2027-01-27T19:00:00Z' }, { bank: 'Fed', at: '2027-03-17T18:00:00Z' },
    { bank: 'ECB', at: '2026-12-17T13:15:00Z' }], Date.UTC(2026, 11, 12));
  eq(m.Fed.t, Date.UTC(2027, 0, 27, 19)); eq(m.ECB.t, Date.UTC(2026, 11, 17, 13, 15));
});

test('hộp biểu đồ: tóm tắt kỳ mới nhất, giá trị tại thời điểm, CSV nhiều chuỗi', function () {
  const M = (y, m) => Date.UTC(y, m - 1, 1);
  const s = [[M(2026, 1), 3], [M(2026, 2), 5], [M(2026, 3), -1], [M(2026, 4), 4]];
  const r = mc.seriesSummary(s);
  eq(r.last, 4); eq(r.prev, -1); eq(r.chg, 5); eq(r.pct, 5); eq(r.hi, 5); eq(r.hiT, M(2026, 2)); eq(r.lo, -1); eq(r.n, 4);
  eq(mc.seriesSummary([]), null);
  eq(mc.seriesSummary([[M(2026, 1), 2]]).chg, null);
  eq(mc.valueAt(s, M(2026, 2) + 5)[1], 5); eq(mc.valueAt(s, M(2025, 1)), null); eq(mc.valueAt(s, M(2027, 1))[1], 4);
  const csv = mc.seriesCsv([{ title: 'CPI, %', series: s.slice(0, 2), freq: 'M', unit: ' %' },
    { title: 'Lãi suất', series: [[M(2026, 2), 4.5]], freq: 'M' }]);
  eq(csv.charCodeAt(0), 0xfeff);
  const lines = csv.slice(1).trim().split('\r\n');
  eq(lines[0], 'Kỳ,"CPI, % (%)",Lãi suất');
  eq(lines[1], 'T1/2026,3,'); eq(lines[2], 'T2/2026,5,4.5'); eq(lines.length, 3);
});

test('bảng tỷ giá Vietcombank: thứ tự, bỏ mã thiếu, chênh lệch mua bán', function () {
  const v = { rates: { EUR: { buy: 27000, transfer: 27100, sell: 28000 }, USD: { buy: 25000, transfer: 25100, sell: 25500 },
    KRW: { buy: null, transfer: 17, sell: 20 }, XYZ: { buy: 1, transfer: 1, sell: 2 }, JPY: { buy: 160, transfer: null, sell: 170 }, GBP: { buy: 1, transfer: 1, sell: null } } };
  const r = mc.vcbRows(v);
  eq(r.map(x => x.code).join(','), 'USD,EUR,JPY,KRW');
  eq(r[0].name, 'Đô la Mỹ'); eq(+r[0].spread.toFixed(4), +((400 / 25500) * 100).toFixed(4));
  eq(+r[2].spread.toFixed(4), +((10 / 170) * 100).toFixed(4));
  eq(mc.vcbRows(null).length, 0);
  eq(mc.vcbRows(v, ['EUR']).length, 1);
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);

// toIcs: tệp lịch hợp lệ, giờ UTC, ký tự đặc biệt được thoát, dòng dài được gấp, nhắc trước 15 phút
{
  const M = globalThis.VST.macro;
  const ics = M.toIcs([{ id: 'US|1|CPI', t: Date.UTC(2026, 11, 26, 13, 30), title: 'USD ★★★ CPI; tháng, rất dài ' + 'x'.repeat(80), desc: 'Dự báo: 0,3%' }, { t: NaN, title: 'bỏ' }], { now: 0 });
  const lines = ics.split('\r\n');
  if (lines[0] !== 'BEGIN:VCALENDAR' || lines[lines.length - 2] !== 'END:VCALENDAR') throw new Error('ics frame');
  if (ics.indexOf('DTSTART:20261226T133000Z') < 0 || ics.indexOf('DTEND:20261226T140000Z') < 0) throw new Error('ics time');
  if (ics.indexOf('CPI\\; tháng') < 0 || ics.indexOf('0\\,3%') < 0) throw new Error('ics escape');
  if ((ics.match(/BEGIN:VEVENT/g) || []).length !== 1) throw new Error('ics skip bad');
  if (ics.indexOf('TRIGGER:-PT15M') < 0) throw new Error('ics alarm');
  if (lines.some((l) => Buffer.byteLength(l) > 75)) throw new Error('ics fold');
  if (M.toIcs([], {}).indexOf('BEGIN:VEVENT') >= 0) throw new Error('ics empty');
  console.log('toIcs ok');
}
