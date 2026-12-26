// Hàm thuần (không gọi mạng) của máy chủ trung gian vst-us: ghép địa chỉ nguồn và đọc dữ liệu chứng khoán Mỹ về dạng gọn.
// Kiểm thử: node tests/us-proxy.test.js (Node 22 tự bỏ kiểu TypeScript).

export type Bars = {
  s: string; name: string; ex: string; cur: string; tz: string; gmt: number;
  price: number | null; prev: number | null;
  t: number[]; o: number[]; h: number[]; l: number[]; c: number[]; v: number[];
};

// Mã Mỹ: chữ, số, dấu chấm / gạch (BRK.B, BRK-B), chỉ số bắt đầu bằng ^ (^GSPC), hợp đồng =F (ES=F).
export function validSymbol(s: string): boolean {
  return /^\^?[A-Z0-9][A-Z0-9.\-]{0,11}(=F)?$/.test(String(s || ''));
}

// Yahoo viết lớp cổ phiếu bằng gạch (BRK-B), Nasdaq bằng dấu chấm hoặc gạch chéo.
export function yahooSymbol(s: string): string {
  return String(s || '').toUpperCase().replace(/\./g, '-');
}

export function chartUrl(host: string, s: string, o: { range?: string; interval: string; from?: number; to?: number }): string {
  const q = o.range
    ? 'range=' + o.range
    : 'period1=' + Math.floor(o.from || 0) + '&period2=' + Math.floor(o.to || Date.now() / 1000 + 86400);
  return 'https://' + host + '.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(yahooSymbol(s)) +
    '?' + q + '&interval=' + o.interval + '&includePrePost=false&events=div%2Csplit';
}

export function sparkUrls(list: string[]): string[] {
  const s = list.map(yahooSymbol).map(encodeURIComponent).join(',');
  return [
    'https://query1.finance.yahoo.com/v7/finance/spark?symbols=' + s + '&range=5d&interval=1d',
    'https://query2.finance.yahoo.com/v8/finance/spark?symbols=' + s + '&range=5d&interval=1d',
  ];
}

function round(x: unknown, d = 4): number | null {
  const v = Number(x);
  if (x == null || !isFinite(v)) return null;
  const k = Math.pow(10, d);
  return Math.round(v * k) / k;
}

// Kết quả chart v8 → nến gọn (bỏ nến thiếu giá). null nếu không có dữ liệu.
export function parseYahooChart(json: unknown): Bars | null {
  // deno-lint-ignore no-explicit-any
  const res = (json as any)?.chart?.result?.[0];
  if (!res || !res.meta) return null;
  const m = res.meta;
  const ts: number[] = Array.isArray(res.timestamp) ? res.timestamp : [];
  const q = res.indicators?.quote?.[0] || {};
  const out: Bars = {
    s: String(m.symbol || '').replace(/-/g, '.'), name: String(m.longName || m.shortName || ''),
    ex: String(m.fullExchangeName || m.exchangeName || ''), cur: String(m.currency || 'USD'),
    tz: String(m.exchangeTimezoneName || 'America/New_York'), gmt: Number(m.gmtoffset) || 0,
    price: round(m.regularMarketPrice), prev: round(m.chartPreviousClose ?? m.previousClose),
    t: [], o: [], h: [], l: [], c: [], v: [],
  };
  for (let i = 0; i < ts.length; i++) {
    const c = round(q.close?.[i]);
    if (c == null || !(c > 0)) continue;
    const o = round(q.open?.[i]) ?? c;
    out.t.push(ts[i]);
    out.o.push(o);
    out.h.push(Math.max(round(q.high?.[i]) ?? c, o, c));
    out.l.push(Math.min(round(q.low?.[i]) ?? c, o, c));
    out.c.push(c);
    out.v.push(Math.max(0, Math.round(Number(q.volume?.[i]) || 0)));
  }
  if (!out.t.length && out.price == null) return null;
  return out;
}

// spark (v7: { spark: { result: [{ symbol, response: [{ meta, timestamp, indicators }] }] } };
// v8: { AAPL: { symbol, timestamp, close, chartPreviousClose } }) → [[mã, giá cuối, đóng cửa phiên trước, thời điểm giây]].
export function parseSpark(json: unknown): [string, number, number | null, number | null][] {
  const out: [string, number, number | null, number | null][] = [];
  const push = (sym: string, closes: unknown[], ts: number[], price: unknown, prevMeta: unknown, at: unknown) => {
    const pts: [number, number][] = [];
    for (let i = 0; i < closes.length; i++) {
      const c = round(closes[i]);
      if (c != null && c > 0) pts.push([ts[i] || 0, c]);
    }
    const last = pts.length ? pts[pts.length - 1] : null;
    const p = round(price) ?? (last ? last[1] : null);
    if (p == null) return;
    const prev = pts.length >= 2 ? pts[pts.length - 2][1] : round(prevMeta);
    out.push([String(sym).toUpperCase().replace(/-/g, '.'), p, prev, Number(at) || (last ? last[0] : null)]);
  };
  // deno-lint-ignore no-explicit-any
  const j = json as any;
  if (j && j.spark && Array.isArray(j.spark.result)) {
    for (const r of j.spark.result) {
      const x = r && r.response && r.response[0];
      if (!x) continue;
      push(r.symbol, x.indicators?.quote?.[0]?.close || [], x.timestamp || [], x.meta?.regularMarketPrice, x.meta?.chartPreviousClose, x.meta?.regularMarketTime);
    }
    return out;
  }
  if (j && typeof j === 'object') {
    for (const k of Object.keys(j)) {
      const x = j[k];
      if (!x || !Array.isArray(x.close)) continue;
      push(x.symbol || k, x.close, x.timestamp || [], null, x.chartPreviousClose ?? x.previousClose, null);
    }
  }
  return out;
}

// "$1,234.50" / "-0.50%" / "1,234,567" / "NA" → số hoặc null.
export function num(x: unknown): number | null {
  if (typeof x === 'number') return isFinite(x) ? x : null;
  const s = String(x == null ? '' : x).replace(/[$,%\s]/g, '');
  if (!s || !/^[-+]?\d*\.?\d+$/.test(s)) return null;
  const v = Number(s);
  return isFinite(v) ? v : null;
}

// Nasdaq screener → [[mã, tên, giá, thay đổi, %, KL, vốn hóa, ngành, nhóm ngành]] (bỏ mã không có giá; mã lớp "BRK/B" → "BRK.B").
export function parseScreener(json: unknown): (string | number | null)[][] {
  // deno-lint-ignore no-explicit-any
  const rows = (json as any)?.data?.rows || (json as any)?.data?.table?.rows || [];
  const out: (string | number | null)[][] = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const sym = String(r.symbol || '').trim().toUpperCase().replace(/[\/^]/g, '.');
    const price = num(r.lastsale);
    if (!sym || !/^[A-Z0-9.\-]{1,12}$/.test(sym) || price == null || !(price > 0)) continue;
    const name = String(r.name || '').replace(/\s+(Common Stock|Class [A-Z] (Common|Ordinary) Shares?|Ordinary Shares|American Depositary Shares.*)$/i, '').trim();
    out.push([sym, name.slice(0, 80), price, num(r.netchange), num(r.pctchange), num(r.volume), num(r.marketCap),
      String(r.sector || '').trim(), String(r.industry || '').trim().slice(0, 80)]);
  }
  return out;
}

function ymd(sec: number): string {
  return new Date(sec * 1000).toISOString().slice(0, 10);
}

export function nasdaqHistUrl(s: string, cls: string, from: number, to: number): string {
  return 'https://api.nasdaq.com/api/quote/' + encodeURIComponent(String(s).replace(/[.\-]/g, '/')) + '/historical?assetclass=' + cls +
    '&fromdate=' + ymd(from) + '&todate=' + ymd(to || Math.floor(Date.now() / 1000)) + '&limit=9999';
}

// Nasdaq historical (rows mới → cũ, ngày "MM/DD/YYYY") → nến gọn cũ → mới, mốc 9:30 New York xấp xỉ 14:30 UTC.
export function parseNasdaqHist(json: unknown, s: string): Bars | null {
  // deno-lint-ignore no-explicit-any
  const rows = (json as any)?.data?.tradesTable?.rows;
  if (!Array.isArray(rows)) return null;
  const out: Bars = { s, name: '', ex: '', cur: 'USD', tz: 'America/New_York', gmt: -18000, price: null, prev: null, t: [], o: [], h: [], l: [], c: [], v: [] };
  const list = rows.map((r) => {
    const m = String(r.date || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    const c = num(r.close);
    if (!m || c == null) return null;
    const o = num(r.open) ?? c;
    return { t: Date.UTC(+m[3], +m[1] - 1, +m[2], 14, 30) / 1000, o, h: Math.max(num(r.high) ?? c, o, c), l: Math.min(num(r.low) ?? c, o, c), c, v: num(r.volume) || 0 };
  }).filter(Boolean).sort((a, b) => a!.t - b!.t);
  for (const b of list) { out.t.push(b!.t); out.o.push(b!.o); out.h.push(b!.h); out.l.push(b!.l); out.c.push(b!.c); out.v.push(b!.v); }
  if (out.c.length) { out.price = out.c[out.c.length - 1]; out.prev = out.c.length > 1 ? out.c[out.c.length - 2] : null; }
  return out;
}

// Mẫu địa chỉ số liệu công ty / lịch sự kiện của api.nasdaq.com. Mã lớp "BRK.B" → "BRK/B".
const NQ = 'https://api.nasdaq.com/api/';
const NQ_SYM: Record<string, (s: string) => string> = {
  fq: (s) => 'company/' + s + '/financials?frequency=2',
  fy: (s) => 'company/' + s + '/financials?frequency=1',
  sur: (s) => 'company/' + s + '/earnings-surprise',
  next: (s) => 'analyst/' + s + '/earnings-date',
  tgt: (s) => 'analyst/' + s + '/targetprice',
  div: (s) => 'quote/' + s + '/dividends?assetclass=stocks&limit=12',
  short: (s) => 'quote/' + s + '/short-interest?assetClass=stocks',
  ins: (s) => 'company/' + s + '/insider-trades?limit=100&type=ALL&sortColumn=lastDate&sortOrder=DESC',
};
const NQ_DAY: Record<string, string> = { earn: 'calendar/earnings?date=', xd: 'calendar/dividends?date=' };

// k: danh sách loại; s: mã | d: các ngày | m: tháng → [{ key, url }], null nếu tham số sai.
export function nasdaqInfo(k: string, a: { s: string; d: string; m: string }): { key: string; url: string }[] | null {
  const kinds = String(k || '').split(',').filter(Boolean);
  if (!kinds.length || kinds.length > 8 || new Set(kinds).size !== kinds.length) return null;
  const out: { key: string; url: string }[] = [];
  const s = String(a.s || '').toUpperCase();
  const days = String(a.d || '').split(',').filter(Boolean);
  for (const x of kinds) {
    if (Object.hasOwn(NQ_SYM, x)) {
      if (!/^[A-Z][A-Z0-9]{0,5}([.\-][A-Z])?$/.test(s)) return null;
      out.push({ key: x + '|' + s, url: NQ + NQ_SYM[x](encodeURIComponent(s.replace(/[.\-]/g, '/'))) });
    } else if (Object.hasOwn(NQ_DAY, x)) {
      if (!days.length || days.length > 7 || !days.every((d) => /^20\d{2}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(d))) return null;
      for (const d of days) out.push({ key: x + '|' + d, url: NQ + NQ_DAY[x] + d });
    } else if (x === 'ipo') {
      if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(a.m)) return null;
      out.push({ key: 'ipo|' + a.m, url: NQ + 'ipo/calendar?date=' + a.m });
    } else return null;
  }
  return out;
}
