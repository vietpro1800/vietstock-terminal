// Nguồn VNDirect giả cho các bài kiểm thử phần tính sẵn mỗi phiên (daily-job.test.js, mcp-scan.test.js): giá đi theo số giả ngẫu nhiên cố định.
module.exports = function (VST, ok) {
const J = VST.dailyJob, U = VST.universe.info, DAY = 86400000, LAST = '2026-12-28';
const DATES = []; for (let t = Date.parse('2025-10-01'); t <= Date.parse(LAST); t += DAY) if (new Date(t).getUTCDay() % 6) DATES.push(new Date(t).toISOString().slice(0, 10));
const ALL = Object.keys(U), liq = (s) => (ALL.indexOf(s) < 260 ? 1 : 0.0005), walk = {};
function series(s) {
  if (walk[s]) return walk[s];
  let x = Array.from(s).reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), p = 10 + (x % 40); const rnd = () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  return (walk[s] = DATES.map((d) => { const o = p; p = Math.max(2, p * (1 + (rnd() - 0.49) * 0.03)); return { code: s, date: d, adOpen: +o.toFixed(2), adHigh: +(Math.max(o, p) * 1.005).toFixed(2), adLow: +(Math.min(o, p) * 0.995).toFixed(2), adClose: +p.toFixed(2), nmVolume: Math.round((5e5 + rnd() * 1e6) * liq(s)) }; }));
}
// Chứng quyền giả: 6 cổ phiếu × 12 mã, giá = giá trị nội tại + phần thời gian, niêm yết lệch ngày nhau.
const CWT = []; ['HPG', 'VIC', 'FPT', 'MBB', 'VPB', 'MWG'].forEach((s, i) => { const b = series(s), n = b.length; for (let k = 0; k < 12; k++) { const j = (k * 17 + i * 5) % (n - 80); CWT.push({ code: 'C' + s + (2601 + k), cwType: 'C', issuer: 'SSI', exercisePrice: Math.round(b[j].adClose * 1000 * (0.9 + (k % 5) * 0.07)), exerciseRatio: '4:1', expiryDate: '2027-0' + (2 + k % 6) + '-15', lastTradingDate: '2027-0' + (2 + k % 6) + '-11', firstTradingDate: DATES[j], underlyingAsset: s }); } });
const cwWalk = {}, cwBars = (t) => cwWalk[t.code] || (cwWalk[t.code] = series(t.underlyingAsset).filter((b) => b.date >= t.firstTradingDate).map((b, i) => { const p = (c) => Math.max(0.03, +((Math.max(0, c * 1000 - t.exercisePrice) / 4 + c * 1000 * 0.012) / 1000).toFixed(2)); return { code: t.code, date: b.date, open: p(b.adOpen), close: p(b.adClose), nmVolume: 400000 + (i * 7919) % 900000 }; }));
const net = { empty: false, calls: 0 };
globalThis.fetch = async (u) => {
  u = decodeURIComponent(String(u)); net.calls++; const res = (data) => ({ ok: true, json: async () => ({ data }) });
  if (u.includes('/derivatives?')) return res(CWT);
  if (u.includes('/derivative_prices?')) { const g = /gte:([\d-]+)~date:lte:([\d-]+)/.exec(u), l = []; CWT.forEach((t) => cwBars(t).forEach((b) => { if (b.date >= g[1] && b.date <= g[2]) l.push(b); })); ok(l.length <= 20000); return res(l); }
  if (u.includes('vnmarket_prices')) return res(series('VCB').map((b) => ({ code: 'VNINDEX', date: b.date, close: b.adClose * 50 })));
  let m = /floor:(\w+)~date:([\d-]+)/.exec(u);
  if (m) return res(net.empty || !DATES.includes(m[2]) ? [] : ALL.filter((s) => U[s].exchange === m[1].toLowerCase()).map((s) => { const b = series(s).find((y) => y.date === m[2]); return { code: s, type: 'STOCK', close: b.adClose, nmVolume: b.nmVolume, nmValue: b.nmVolume * b.adClose * 1000 }; }));
  m = /code:([A-Z0-9,]+)~date:gte:([\d-]+)~date:lte:([\d-]+)/.exec(u);
  if (m) { const l = []; m[1].split(',').forEach((s) => series(s).forEach((b) => { if (b.date >= m[2] && b.date <= m[3]) l.push(b); })); ok(+/size=(\d+)/.exec(u)[1] >= l.length, 'size nhỏ hơn số dòng'); return res(l); }
  if (u.includes('financial_statements')) { const q = /fiscalDate:([\d-]+)/.exec(u)[1], k = Math.round(Date.parse(q) / DAY / 91); return res(ALL.map((s, i) => ({ code: s, itemCode: 23000, numericValue: 1e10 * (1 + ((i * 7 + k * k) % 13)) }))); }
  if (u.includes('/ratios')) return res(ALL.map((s, i) => ({ code: s, value: 5 + (i % 30) })));
  throw new Error('địa chỉ lạ ' + u);
};
Date.now = () => Date.parse('2026-12-28T10:00:00Z');

const store = {};
async function runAll(day) { // như lịch chạy: mỗi lượt một phần, giữa các lượt không còn gì trong bộ nhớ ngoài bảng
  const log = [];
  for (let i = 0; i < 60; i++) { const r = await J.step({ day, parts: Object.keys(store), ds: store.ds, tam: store.tam }); if (r.done || r.wait) return { log, r }; Object.assign(store, r.rows); log.push(r.part); }
  throw new Error('không dừng');
}
return { CWT, cwBars, DATES, ALL, LAST, DAY, series, net, store, runAll };
};
