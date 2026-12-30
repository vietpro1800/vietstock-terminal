// Nguồn giả cho kiểm thử các công cụ MCP thêm sau (web.js, stock.js, market.js, …): nạp đúng danh sách file của supabase/functions/vst-mcp/index.ts, thay fetch bằng số giả cố định.
// Dùng: const F = require('./mcp-fake.js'); F.net.<tên> = false để giả nguồn hỏng; F.calls = các địa chỉ đã gọi; F.run([...]) chạy và in kết quả.
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..');
globalThis.window = globalThis;
const NOW = Date.parse('2026-12-29T03:00:00Z') - 86400000 + 9 * 3600000; // 28/12/2026 19:00 giờ VN, phiên đã chốt
const RealDate = Date; // máy chạy kiểm thử có thể ở ngày khác: giữ đúng ngày giả cho các hàm gọi Date.now()
class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
globalThis.Date = FakeDate;
const src = fs.readFileSync(path.join(ROOT, 'supabase/functions/vst-mcp/all.js'), 'utf8');
const files = Array.from(src.matchAll(/^import '(\.[^']+\.js)';/gm)).map((m) => path.posix.join('supabase/functions/vst-mcp', m[1]));

const DAY = 86400000, iso = (t) => new Date(t).toISOString().slice(0, 10), LAST = '2026-12-28';
const DATES = []; for (let t = Date.parse('2019-01-02'); t <= Date.parse(LAST); t += DAY) if (new Date(t).getUTCDay() % 6) DATES.push(iso(t));
const seedOf = (s) => Array.from(s).reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), walk = {};
const BASE = { VNINDEX: 1000, VN30: 1000, UPCOM: 90, HNX: 230, BTC: 60000, ETH: 3000 };
function series(s, n) { // nến ngày: { d, o, h, l, c, v }
  if (walk[s]) return walk[s];
  let x = seedOf(s), p = BASE[s] || 10 + (x % 40), m = 0; const p0 = p; const rnd = () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  return (walk[s] = DATES.map((d) => { m = m * 0.9 + (rnd() - 0.49) * 0.006; const o = p; p = Math.max(2, p * (1 + m + (rnd() - 0.5) * 0.02 - 0.004 * Math.log(p / p0))); const c = +p.toFixed(4), op = +o.toFixed(4); return { d, o: op, h: +(Math.max(op, c) * (1 + rnd() * 0.01)).toFixed(4), l: +(Math.min(op, c) * (1 - rnd() * 0.01)).toFixed(4), c, v: Math.round(1e6 + rnd() * 2e6) }; }));
}
const at = (s, d) => { const i = DATES.indexOf(d), l = series(s); return i < 0 ? null : Object.assign({ prev: i ? l[i - 1].c : l[i].o }, l[i]); };
const net = {}, calls = [], extra = [];
const json = (j) => new Response(JSON.stringify(j), { headers: { 'Content-Type': 'application/json' } }), text = (t) => new Response(t);
const listed = () => VST.universe.all;
const PERIODS = []; for (let y = 2020; y <= 2026; y++) for (let k = 1; k <= (y === 2026 ? 3 : 4); k++) PERIODS.push([y, k]);
const NEWS = (t, ty, c, x) => Object.assign({ newsId: t.slice(0, 12), newsType: ty, newsTitle: t, newsDate: '2026-12-20', newsTime: '14:53:00', newsSource: 'HOSE', tagCodes: t.split(':')[0], newsUrl: 'https://staticfile.hsx.vn/a.pdf', newsContent: '<p>' + c + '</p>' }, x);

function finfo(u, q) {
  const code = (/code:([A-Z0-9,]+)/.exec(u) || [])[1], from = (/ate:gte:([\d-]+)/.exec(u) || [])[1] || '0', to = (/ate:lte:([\d-]+)/.exec(u) || [])[1] || '9', one = (/[dD]ate:([\d-]{10})/.exec(u) || [])[1], ok = (d) => d >= from && d <= to;
  const row = (s, b, i, l) => ({ code: s, type: 'STOCK', date: b.d, floor: ((VST.universe.info[s] || {}).exchange || 'hose').toUpperCase(), basicPrice: i ? l[i - 1].c : b.o, ceilingPrice: +(b.c * 1.07).toFixed(2), floorPrice: +(b.c * 0.93).toFixed(2), open: b.o, high: b.h, low: b.l, close: b.c, adOpen: b.o, adHigh: b.h, adLow: b.l, adClose: b.c, nmVolume: b.v, nmValue: b.v * b.c * 1000, ptVolume: b.v / 10, ptValue: b.v * b.c * 100 });
  if (u.includes('/stock_prices')) {
    const fl = (/floor:(\w+)/.exec(u) || [])[1];
    if (one && code && (/~date:([\d,-]+)/.exec(u) || [])[1]) { const ds = /~date:([\d,-]+)/.exec(u)[1].split(','); return { data: series(code).map((b, i, l) => (ds.includes(b.d) ? row(code, b, i, l) : null)).filter(Boolean), totalPages: 1 }; }
    if (one) { const i = DATES.indexOf(one); if (i < 0) return { data: [], totalPages: 1 }; const l = listed().filter((s) => !fl || (VST.universe.info[s].exchange || '').toUpperCase() === fl); return { data: l.map((s) => row(s, series(s)[i], i, series(s))), totalPages: 1 }; }
    return { data: code.split(',').flatMap((s) => series(s).map((b, i, l) => (ok(b.d) ? row(s, b, i, l) : null)).filter(Boolean)), totalPages: 1 };
  }
  if (u.includes('/vnmarket_prices')) return { data: code.split(',').flatMap((s) => (/^(VNINDEX|VN30|HNX|UPCOM)$/.test(s) ? series(s).filter((b) => ok(b.d)).map((b) => ({ code: s, date: b.d, open: b.o, high: b.h, low: b.l, close: b.c, nmVolume: b.v * 300, nmValue: b.v * 5e6 })) : [])), totalPages: 1 };
  if (u.includes('/foreigns')) { const one2 = (/tradingDate:([\d-]{10})/.exec(u) || [])[1], mk = (s, b, i) => ({ code: s, floor: 'HOSE', type: 'STOCK', tradingDate: b.d, buyVol: 3e5, sellVol: 2e5 + (i % 5) * 1e5, buyVal: 9e9, sellVal: 6e9 + (i % 5) * 3e9, totalRoom: 49e7, currentRoom: 2e8 + 5e5 * Math.floor(i / 5) - 1e5 * ((i % 5) + 1) * (1 - (i % 5) / 2) });
    const l = code ? code.split(',') : listed().slice(0, 60); return { data: l.flatMap((s) => series(s).map((b, i) => ((one2 ? b.d === one2 : ok(b.d)) ? mk(s, b, i) : null)).filter(Boolean)).reverse(), totalPages: 1 }; }
  if (u.includes('/ratios')) {
    if (u.includes('ratioCode:MARKETCAP')) return { data: series(code).filter((b) => u.includes(b.d)).map((b) => ({ reportDate: b.d, value: 1e9 * b.c * 1000 })), totalPages: 1 };
    const l = code ? code.split(',') : listed().slice(0, 900), its = Array.from(u.matchAll(/510(06|12)/g)).map((m) => '510' + m[1]);
    return { data: l.flatMap((s) => (its.length ? its : ['51006']).map((c) => ({ code: s, itemCode: c, value: c === '51006' ? 8 + (seedOf(s) % 12) : 1 + (seedOf(s) % 20) / 10, reportDate: LAST }))), totalPages: 1 };
  }
  if (u.includes('/financial_statements')) { const its = (/itemCode:([\d,]+)/.exec(u) || [])[1] || '23000', l = code ? code.split(',') : listed().slice(0, 400); return { data: l.flatMap((s) => PERIODS.slice(-7).map((p, i) => ({ code: s, itemCode: +its.split(',')[0], fiscalDate: p[0] + '-' + ['03-31', '06-30', '09-30', '12-31'][p[1] - 1], numericValue: 1e11 * (1 + i * 0.1 * (seedOf(s) % 3)), reportType: 'QUARTER', modelType: 1 }))), totalPages: 1 }; }
  if (u.includes('/stocks')) return { data: listed().map((s) => ({ code: s, type: 'STOCK', status: 'listed', shortName: s === 'HPG' ? 'Tập đoàn Hòa Phát' : 'Công ty ' + s, companyName: 'CTCP ' + s, floor: 'HOSE' })), totalPages: 1 };
  if (u.includes('/news')) return { data: [NEWS('HPG: Báo cáo kết quả giao dịch cổ phiếu của Người nội bộ Đặng Ngọc Khánh', 'investor_transaction', 'Đặng Ngọc Khánh báo cáo kết quả giao dịch cổ phiếu'),
    NEWS('HPG: Thông báo kết quả giao dịch cổ phiếu của Người nội bộ Trần Tuấn Dương', 'investor_transaction', 'Trần Tuấn Dương báo cáo kết quả giao dịch cổ phiếu', { newsId: 'iq1' }),
    NEWS('HPG: Nguyễn Thị Hoa - Trưởng Ban kiểm soát - đăng ký bán 530.000 CP', 'investor_trans_register', '- Tên cá nhân thực hiện giao dịch: Nguyễn Thị Hoa <br/>- Chức vụ hiện nay tại TCNY: Trưởng Ban kiểm soát<br/>- Mã chứng khoán: HPG<br/>- Số lượng cổ phiếu nắm giữ trước khi thực hiện giao dịch: 530.000 CP (tỷ lệ 4,53%)<br/>- Số lượng cổ phiếu đăng ký bán: 530.000 CP<br/>- Mục đích thực hiện giao dịch: Cơ cấu<br/>- Phương thức giao dịch: Khớp lệnh<br/>- Ngày dự kiến bắt đầu giao dịch: 29/12/2026<br/>- Ngày dự kiến kết thúc giao dịch: 20/01/2027.', { newsSource: 'UPCOM' })].filter((x) => u.includes(x.newsType)), totalPages: 1 };
  if (u.includes('/shareholders')) return { data: [{ shareholderName: 'Trần Đình Long', roleType: 'Chủ tịch HĐQT', numberOfShares: 1.98e9, ownershipPct: 25.8, effectiveDate: '2026-09-30' }, { shareholderName: 'Vũ Thị Hiền', roleType: 'Vợ của Chủ tịch HĐQT', numberOfShares: 5.28e8, ownershipPct: 6.88, effectiveDate: '2026-09-30' }], totalPages: 1 };
  if (u.includes('/events')) return { data: [{ code: 'HPG', type: 'DIVIDEND', dividend: 500, ratio: 5, effectiveDate: '2027-01-06', disclosureDate: '2026-12-15' }, { code: 'HPG', type: 'STOCKDIV', ratio: 20, effectiveDate: '2026-06-10' }, { code: 'HPG', type: 'MEETING', effectiveDate: '2026-04-20' }].filter((x) => u.includes(x.type) || !/type:/.test(u)), totalPages: 1 };
  if (u.includes('/derivative')) return { data: [], totalPages: 1 };
  return { data: [], totalPages: 1 };
}

globalThis.fetch = async (u, o) => {
  u = String(u && u.url ? u.url : u); try { u = decodeURIComponent(u); } catch (e) { /* giữ nguyên */ } calls.push(u); const host = new URL(u).host, q = (k) => (new RegExp('[?&]' + k + '=([^&]*)').exec(u) || [])[1];
  for (const k of Object.keys(net)) if (net[k] === false && u.includes(k)) throw new TypeError('mạng');
  for (const f of extra) { const r = await f(u, o, q); if (r !== undefined) return r instanceof Response ? r : json(r); }
  if (host.startsWith('dchart')) {
    const s = q('symbol'), a = +q('from'), b = +q('to'), r = q('resolution') || 'D';
    let l = series(s).map((x) => ({ t: Date.parse(x.d) / 1000, ...x }));
    if (r !== 'D') { const step = +r * 60; l = l.filter((x) => x.t >= a - 86400 && x.t <= b).flatMap((x) => { const out = []; let p = x.o; for (let t = 9 * 3600 + 900; t < 14.75 * 3600; t += step) { if (t >= 11.5 * 3600 && t < 13 * 3600) continue; const f = (t - 9 * 3600) / (5.75 * 3600), c = +(x.o + (x.c - x.o) * f + Math.sin(t) * 0.002 * x.o).toFixed(4); out.push({ t: x.t - 7 * 3600 + t, o: p, h: Math.max(p, c), l: Math.min(p, c), c, v: Math.round(x.v * step / 15300) }); p = c; } return out; }); }
    l = l.filter((x) => x.t >= a && x.t <= b); return json({ s: l.length ? 'ok' : 'no_data', t: l.map((x) => x.t), o: l.map((x) => x.o), h: l.map((x) => x.h), l: l.map((x) => x.l), c: l.map((x) => x.c), v: l.map((x) => x.v) });
  }
  if (/finfo/.test(host)) return json(finfo(u, q));
  if (host.startsWith('iq.vietcap')) {
    if (u.includes('/insider-transaction')) return json({ data: { content: u.includes('/HPG/') ? [{ publicDate: '2026-12-20T00:00:00', startDate: '2026-12-01T00:00:00', endDate: '2026-12-18T00:00:00', actionTypeCode: 'S', tradeStatusVi: 'Đã thực hiện xong', shareRegister: 200000, shareAcquire: -150000, shareBeforeTrade: 1000000, shareAfterTrade: 850000, ownershipAfterTrade: 0.0011, traderNameVi: 'Trần Tuấn Dương', traderPositionVi: 'Phó Chủ tịch HĐQT' }] : [] } });
    if (u.includes('index-valuation')) return json({ data: { values: series('VNINDEX').map((b) => ({ date: b.d, value: u.endsWith('PE') ? b.c / 100 : b.c / 700 })) } });
    return json({ data: PERIODS.map((p) => ({ year: p[0], quarter: p[1], ratioType: 'RATIO_TTM', marketCap: 2e13, numberOfSharesMktCap: 1e9, pe: 10, pb: 2, ps: 1.5, pcf: 8 })) });
  }
  if (host.startsWith('trading.vietcap')) { const b = at(JSON.parse(o.body).symbol, LAST), t0 = Date.parse(LAST) / 1000 - 7 * 3600; if (JSON.parse(o.body).truncTime) return json([]); return json(Array.from({ length: 80 }, (_, i) => ({ id: i, truncTime: t0 + 9.25 * 3600 + i * 60, matchPrice: Math.round((b.o + (b.c - b.o) * i / 80) * 1000), matchVol: 1000 * (1 + (i % 9) * 10), matchType: i % 3 ? 'b' : 's' }))); }
  if (u.includes('vnstock-js/master/data/ratios.json')) return json({ ratios: listed().map((s, i) => ({ symbol: s, period: '2026-Q3', shares: 1e8 + (seedOf(s) % 900) * 1e6, roe: 0.05 + (seedOf(s) % 20) / 100, roa: 0.05, grossMargin: 0.2, netMargin: 0.1, debtToEquity: 0.8, dividendYield: 0.02, currentRatio: 1.4 })) });
  if (u.includes('news-crawler')) { const d = (/(\d\d)-(\d\d)-(\d{4})\.json/.exec(u) || []), day = d[3] + '-' + d[1] + '-' + d[2]; return json([{ title: 'Hòa Phát (HPG) báo lãi quý 4', summary: 'Lợi nhuận tăng', link: 'https://vietstock.vn/' + day, source: 'Vietstock', pubDate: day + 'T03:00:00Z', published: day + 'T03:00:00Z', time: Date.parse(day + 'T03:00:00Z') / 1000 }, { title: 'VN-Index tăng điểm, thanh khoản cải thiện', summary: 'Thị trường chứng khoán', link: 'https://vnexpress.net/' + day, source: 'VnExpress', pubDate: day + 'T04:00:00Z', published: day + 'T04:00:00Z' }]); }
  // Thế giới: Yahoo (chỉ số, cổ phiếu Mỹ), Binance (coin, vàng PAXG), Frankfurter, FRED, SJC. Coin có cả cuối tuần.
  if (/finance\.yahoo/.test(host) && u.includes('/chart/')) {
    const s = /chart\/([^?]+)/.exec(u)[1], a = +q('period1'), b = +q('period2'), iv = q('interval') || '1d'; let l = series('US' + s).map((x) => ({ t: Date.parse(x.d) / 1000 + 14.5 * 3600, ...x })).filter((x) => x.t >= a - 86400 && x.t <= b);
    if (iv !== '1d') l = l.slice(-60).flatMap((x) => Array.from({ length: 26 }, (_, i) => { const c = x.o + (x.c - x.o) * (i + 1) / 26 + Math.sin(i + x.t) * 0.001 * x.o; return { t: x.t + i * 900, o: x.o + (x.c - x.o) * i / 26, h: Math.max(x.o, x.c), l: Math.min(x.o, x.c), c, v: x.v / 26 }; }));
    return json({ chart: { result: [{ meta: { symbol: s, currency: 'USD', gmtoffset: -18000, exchangeTimezoneName: 'America/New_York', regularMarketPrice: l.length ? l[l.length - 1].c : null, chartPreviousClose: l.length ? l[0].o : null, regularMarketTime: l.length ? l[l.length - 1].t : 0 }, timestamp: l.map((x) => x.t), indicators: { quote: [{ open: l.map((x) => x.o), high: l.map((x) => x.h), low: l.map((x) => x.l), close: l.map((x) => x.c), volume: l.map((x) => x.v) }] } }], error: null } });
  }
  if (host.startsWith('data-api.binance') && u.includes('/klines')) {
    const s = q('symbol').replace(/USDT$/, ''), a = +q('startTime') || 0, b = +q('endTime') || 9e15, lim = +q('limit') || 500, iv = q('interval') || '1d', k = [];
    series(s).forEach((x, i, l) => { const t = Date.parse(x.d), gap = i + 1 < l.length ? (Date.parse(l[i + 1].d) - t) / DAY : 1; for (let g = 0; g < gap; g++) k.push([t + g * DAY, x.o, x.h, x.l, x.c, x.v]); });
    let l = k.filter((r) => r[0] >= a && r[0] <= b); if (iv !== '1d') { const m = /m$/.test(iv) ? parseInt(iv, 10) : parseInt(iv, 10) * 60, n = 1440 / m; l = k.filter((r) => r[0] >= a - DAY && r[0] <= b).flatMap((r) => Array.from({ length: n }, (_, i) => [r[0] + i * m * 60000, r[1] + (r[4] - r[1]) * i / n, r[2], r[3], r[1] + (r[4] - r[1]) * (i + 1) / n * (1 + Math.sin(i) * 0.001), r[5] / n])).filter((r) => r[0] >= a && r[0] <= b); }
    return json((q('startTime') ? l.slice(0, lim) : l.slice(-lim)).map((r) => [r[0], String(r[1]), String(r[2]), String(r[3]), String(r[4]), String(r[5]), r[0] + 1, String(r[5] * r[4]), 1, '0', '0', '0']));
  }
  if (host === 'api.frankfurter.dev') {
    const base = q('base') || 'EUR', want = (q('symbols') || q('quotes') || 'USD,EUR,GBP,JPY,AUD,NZD,CAD,CHF,CNY,SGD,HKD,KRW,THB,SEK,NOK').split(','), PX = { USD: 1, EUR: 0.9, GBP: 0.78, JPY: 150, AUD: 1.5, NZD: 1.65, CAD: 1.38, CHF: 0.85, CNY: 7.1, XAG: 0.03, XAU: 0.0004 }, rate = (c, b) => (PX[c] || 5 + (seedOf(c) % 50)) * (b.c / BASE.VNINDEX) ** (c === 'USD' ? 0 : 0.2), m = /v1\/(\d{4}-\d\d-\d\d|latest)(?:\.\.(\d{4}-\d\d-\d\d)?)?/.exec(u), from = m ? (m[1] === 'latest' ? LAST : m[1]) : q('from') || '2019-01-01';
    const l = series('VNINDEX').filter((b) => b.d >= from); if (u.includes('/v2/')) return json(l.flatMap((b) => want.map((c) => ({ date: b.d, base, quote: c, rate: rate(c, b) / rate(base, b) }))));
    const row = (b) => Object.fromEntries(want.filter((c) => c !== base).map((c) => [c, rate(c, b) / rate(base, b)])); return json(m[1] === 'latest' ? { base, date: LAST, rates: row(l[l.length - 1]) } : { base, rates: Object.fromEntries(l.map((b) => [b.d, row(b)])) });
  }
  if (host === 'fred.stlouisfed.org') { const id = q('id'); return text('observation_date,' + id + '\n' + series('FRED' + id).filter((b) => b.d >= (q('cosd') || '0')).map((b) => b.d + ',' + b.c).join('\n')); }
  if (u.includes('sjc_gold_prices')) return text('date,time,gia_mua,gia_ban\n' + series('SJC').map((b) => b.d + ',09:00,' + Math.round(b.c * 3000) + ',' + Math.round(b.c * 3060)).join('\n'));
  return new Response('không có nguồn giả: ' + u, { status: 404 });
};

files.forEach((f) => require(path.join(ROOT, f)));
const M = VST.mcp, db = {};
M.host = { rest: async (p) => { const t = p.split('?')[0]; return db[t] ? db[t](p) : []; }, list: async () => [], file: async () => { throw new Error('không có'); }, rpc: async () => null, sign: async (t) => 'k' + t.length, sec: async () => null };

let pass = 0, bad = 0; const jobs = [];
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }, ok = (x, m) => { if (!x) throw new Error(m || 'sai'); };
const near = (a, b, e, m) => { if (!(Math.abs(a - b) <= e)) throw new Error((m || '') + ' mong đợi gần ' + b + ', nhận ' + a); };
const rejects = async (p, re) => { try { await p; } catch (e) { if (!e.user || !re.test(e.message)) throw new Error('lỗi khác: ' + (e.stack || e.message)); return; } throw new Error('đáng ra phải lỗi'); };
// Mọi câu trả lời: không NaN / undefined ẩn, có nguồn, có danh sách thiếu, không quá dài.
const shape = (r, max) => { const s = JSON.stringify(r); ok(r.nguon, 'thiếu nguon'); ok(Array.isArray(r.thieu), 'thiếu mảng thieu'); ok(s.length < (max || 60000), 'dài ' + s.length); ok(!/undefined|NaN|\[object/.test(s), 'có giá trị hỏng: ' + (/.{60}(undefined|NaN|\[object).{40}/.exec(s) || [''])[0]); return r; };
async function run() {
  if (process.argv[2]) { const r = await M.call(process.argv[2], JSON.parse(process.argv[3] || '{}'), NOW); const s = JSON.stringify(r, null, 1); console.log(s.slice(0, +process.argv[4] || 20000)); console.log('dài', JSON.stringify(r).length); return; }
  for (const [n, f] of jobs) { try { await f(); pass++; } catch (e) { bad++; console.error('✗ ' + n + '\n  ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n  ')); } }
  console.log(pass + ' đạt, ' + bad + ' hỏng'); if (bad) process.exitCode = 1;
}
module.exports = { M, K: M.kit, NOW, LAST, DATES, DAY, series, at, seedOf, net, calls, extra, db, json, text, iso, files, eq, ok, near, rejects, shape, test: (n, f) => jobs.push([n, f]), call: (n, a, now) => M.call(n, a || {}, now || NOW), run };
