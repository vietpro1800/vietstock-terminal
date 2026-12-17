// Gói nến ngày toàn thị trường (tính sẵn bằng GitHub Actions, xem .github/workflows/market-data.yml).
// Chạy: `node tools/market-data/build.mjs [thư-mục-ra]` (Node ≥ 20, không cần npm).
// Tải nến ngày dchart VNDirect của mọi mã trong js/universe.js + chỉ số + phái sinh, ghi:
//   daily.json — { v, built, last, days, scale, t: [mốc phiên], s: { mã: { a, g?, c, o, h, l, v } } }
//     t = lịch phiên (Unix giây, theo VN-Index); a = chỉ số phiên đầu tiên của mã; g = các phiên trong khoảng mà mã không có nến;
//     c = giá đóng cửa × scale (phần tử đầu là giá trị, các phần tử sau là chênh lệch so với phiên trước);
//     o = (đóng − mở) × scale, h = (cao − đóng) × scale, l = (đóng − thấp) × scale; v = khối lượng.
//   meta.json  — { v, built, last, days, count, bytes } (nhỏ, trang web đọc trước để biết có bản mới không).
// Trình duyệt giải mã bằng VST.MarketBundle.decode (js/data.js) — đổi định dạng thì đổi cả hai và tăng v.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'out-market-data'));
const DAYS = +(process.env.MD_DAYS || 560);        // ngày lịch: đủ RRG (550), Lọc (420), % mã trên MA (~525)
const CONCURRENCY = +(process.env.MD_CONCURRENCY || 8);
const LIMIT = +(process.env.MD_LIMIT || 0);         // chỉ để thử: tải N mã đầu
const SCALE = 100;
const EXTRA = ['VNINDEX', 'VN30', 'HNX', 'HNX30', 'UPCOM', 'VN100', 'VN30F1M', 'VN30F2M'];
const BASE = 'https://dchart-api.vndirect.com.vn/dchart/history';

function loadUniverse() {
  const src = fs.readFileSync(path.join(ROOT, 'js/universe.js'), 'utf8');
  const ctx = { window: {} };
  ctx.VST = ctx.window.VST = {};
  vm.runInNewContext(src.replace(/^window\.VST = window\.VST \|\| \{\};/m, ''), ctx);
  return ctx.window.VST.universe.all.slice();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchBars(symbol, from, to) {
  const url = BASE + '?resolution=D&symbol=' + encodeURIComponent(symbol) + '&from=' + from + '&to=' + to;
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await sleep(1000 * attempt);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20000);
    try {
      const res = await fetch(url, {
        signal: ctl.signal,
        headers: { 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0 (vietstock-terminal market-data)' },
      });
      if (res.status === 404) return null;
      if (!res.ok) { lastErr = new Error('HTTP ' + res.status); continue; }
      const j = await res.json();
      if (!j || j.s === 'no_data' || !Array.isArray(j.t) || !j.t.length) return null;
      const bars = [];
      for (let i = 0; i < j.t.length; i++) {
        const b = { time: +j.t[i], open: +j.o[i], high: +j.h[i], low: +j.l[i], close: +j.c[i], volume: +(j.v && j.v[i]) || 0 };
        if (isFinite(b.time) && isFinite(b.open) && isFinite(b.close)) bars.push(b);
      }
      bars.sort((a, b) => a.time - b.time);
      return bars;
    } catch (e) {
      lastErr = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr || new Error('lỗi');
}

export function dayKey(t) { return new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10); }

// Mã hóa nến của một mã theo lịch phiên (hàm thuần, kiểm thử ở tests/market-bundle.test.js).
export function encodeSymbol(bars, calKeys, scale) {
  const idx = new Map(calKeys.map((k, i) => [k, i]));
  const byIdx = new Map();
  bars.forEach((b) => {
    const i = idx.get(dayKey(b.time));
    if (i != null && b.close > 0) byIdx.set(i, b); // nến trùng ngày: giữ nến sau
  });
  if (!byIdx.size) return null;
  const keys = [...byIdx.keys()].sort((a, b) => a - b);
  const a = keys[0], z = keys[keys.length - 1];
  const out = { a: a, c: [], o: [], h: [], l: [], v: [] };
  const g = [];
  let prev = 0;
  for (let i = a; i <= z; i++) {
    const b = byIdx.get(i);
    if (!b) { g.push(i); continue; }
    const c = Math.round(b.close * scale);
    out.c.push(out.c.length ? c - prev : c);
    prev = c;
    out.o.push(c - Math.round(b.open * scale));
    out.h.push(Math.round(b.high * scale) - c);
    out.l.push(c - Math.round(b.low * scale));
    out.v.push(Math.max(0, Math.round(b.volume)));
  }
  if (g.length) out.g = g;
  return out;
}

async function main() {
  const t0 = Date.now();
  const to = Math.floor(Date.now() / 1000);
  const from = to - DAYS * 86400;
  let symbols = EXTRA.concat(loadUniverse().filter((s) => EXTRA.indexOf(s) < 0));
  if (LIMIT) symbols = symbols.slice(0, LIMIT);

  const index = await fetchBars('VNINDEX', from, to);
  if (!index || index.length < 50) throw new Error('Không tải được VN-Index — dừng, không ghi đè bản cũ.');
  const cal = [];
  const seen = new Set();
  index.forEach((b) => { const k = dayKey(b.time); if (!seen.has(k)) { seen.add(k); cal.push({ k: k, t: b.time }); } });

  const res = {};
  let next = 0, failed = 0, empty = 0;
  const errors = {};
  async function worker() {
    while (next < symbols.length) {
      const s = symbols[next++];
      try {
        const bars = s === 'VNINDEX' ? index : await fetchBars(s, from, to);
        if (bars && bars.length) res[s] = bars; else empty++;
      } catch (e) {
        failed++;
        const m = String(e && e.message || e);
        errors[m] = (errors[m] || 0) + 1;
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const keys = cal.map((x) => x.k);
  const s = {};
  Object.keys(res).forEach((sym) => { const e = encodeSymbol(res[sym], keys, SCALE); if (e) s[sym] = e; });
  const count = Object.keys(s).length;
  // An toàn: lỗi hơn 10% mã thì không ghi (giữ bản cũ trên nhánh dữ liệu).
  if (count < symbols.length * 0.9) {
    console.error('Chỉ có', count, '/', symbols.length, 'mã. Lỗi:', JSON.stringify(errors));
    process.exit(2);
  }
  const built = new Date().toISOString();
  const doc = { v: 1, built: built, last: keys[keys.length - 1], days: DAYS, from: from, scale: SCALE, t: cal.map((x) => x.t), s: s };
  const body = JSON.stringify(doc);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'daily.json'), body);
  const meta = { v: 1, built: built, last: doc.last, days: DAYS, count: count, bytes: body.length };
  fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta));
  console.log(JSON.stringify(Object.assign({}, meta, { symbols: symbols.length, failed: failed, empty: empty, errors: errors, sessions: cal.length, seconds: Math.round((Date.now() - t0) / 1000) })));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
}
