// Hàm thuần (không gọi mạng) của máy chủ trung gian vst-us: ghép địa chỉ nguồn và đọc dữ liệu chứng khoán Mỹ về dạng gọn.
// Kiểm thử: node tests/us-fund.test.js (Node 22 tự bỏ kiểu TypeScript).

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

// ---------- SEC (cơ quan chứng khoán Mỹ): báo cáo tài chính và giao dịch của lãnh đạo ----------

// Mã cổ phiếu công ty (AAPL, BRK.B), không nhận chỉ số ^ và hợp đồng =F.
export function secSymbol(s: string): string | null {
  const x = String(s || '').toUpperCase();
  return /^[A-Z][A-Z0-9]{0,5}([.\-][A-Z])?$/.test(x) ? x.replace('.', '-') : null;
}

// company_tickers.json { "0": { cik_str, ticker, title } } → Map mã → số hồ sơ (CIK) 10 chữ số.
export function parseTickers(json: unknown): Map<string, string> {
  const out = new Map<string, string>();
  // deno-lint-ignore no-explicit-any
  for (const r of Object.values((json || {}) as any) as any[]) {
    if (r && r.ticker && r.cik_str > 0 && !out.has(String(r.ticker).toUpperCase())) out.set(String(r.ticker).toUpperCase(), String(r.cik_str).padStart(10, '0'));
  }
  return out;
}

// Dòng cần lấy → các tên trong hồ sơ theo thứ tự ưu tiên. Dòng tiền ghi theo lũy kế từ đầu năm tài chính.
const TAGS: Record<string, string[]> = {
  rev: ['RevenuesNetOfInterestExpense', 'Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'RevenueFromContractWithCustomerIncludingAssessedTax', 'SalesRevenueNet'],
  gross: ['GrossProfit'],
  op: ['OperatingIncomeLoss'],
  net: ['NetIncomeLoss', 'NetIncomeLossAvailableToCommonStockholdersBasic', 'ProfitLoss'],
  eps: ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted', 'EarningsPerShareBasic'],
  ocf: ['NetCashProvidedByUsedInOperatingActivities', 'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations'],
  capex: ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets'],
  cash: ['CashAndCashEquivalentsAtCarryingValue', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents'],
  sinv: ['MarketableSecuritiesCurrent', 'ShortTermInvestments', 'AvailableForSaleSecuritiesDebtSecuritiesCurrent'],
  debt: ['LongTermDebtNoncurrent', 'LongTermDebt'],
  equity: ['StockholdersEquity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'],
  dil: ['WeightedAverageNumberOfDilutedSharesOutstanding'],
};
export type Fact = [string | null, string, number]; // [từ ngày (null = số tại một ngày), tới ngày, giá trị]
export type SecFin = { name: string; cik: string; filed: string | null; form: string | null; f: Record<string, Fact[]>; shares: [string, number] | null };

const near = (a: number, b: number) => Math.abs(a - b) <= 0.005 * Math.max(Math.abs(a), Math.abs(b));
const zeros = (v: number) => (/0*$/.exec(String(Math.abs(v))) as RegExpExecArray)[0].length;
// Hồ sơ sau thắng hồ sơ trước, trừ khi nó chỉ nhắc lại số đó đã làm tròn (JPMorgan ghi "58,5 tỷ" thay cho 58,471 tỷ): khi đó giữ số chi tiết hơn.
function newer(had: number, val: number, later: boolean): boolean {
  const z = near(had, val) ? zeros(val) - zeros(had) : 0;
  return z >= 2 ? false : z <= -2 ? true : later;
}

// companyfacts → chỉ các dòng cần, từ ngày `since` trở lại đây, cùng kỳ thì lấy hồ sơ nộp sau cùng. null: không có báo cáo USD theo chuẩn Mỹ.
export function parseFacts(json: unknown, since: string): SecFin | null {
  // deno-lint-ignore no-explicit-any
  const j = json as any, gaap = j?.facts?.['us-gaap'];
  if (!gaap) return null;
  const out: SecFin = { name: String(j.entityName || ''), cik: String(j.cik || ''), filed: null, form: null, f: {}, shares: null };
  const read = (tag: string, unit: string): Fact[] => {
    const rows = gaap[tag]?.units?.[unit];
    if (!Array.isArray(rows)) return [];
    const best = new Map<string, { r: Fact; filed: string }>();
    for (const r of rows) {
      if (!r || typeof r.val !== 'number' || !r.end || r.end < since) continue;
      const k = (r.start || '') + '|' + r.end, had = best.get(k), filed = String(r.filed || '');
      if (!had || newer(had.r[2], r.val, filed >= had.filed)) best.set(k, { r: [r.start || null, r.end, r.val], filed });
      if (unit === 'USD' && /^10-[KQ]/.test(String(r.form || '')) && (!out.filed || filed > out.filed)) { out.filed = filed; out.form = String(r.form); }
    }
    return [...best.values()].map((x) => x.r).sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : (a[0] || '') < (b[0] || '') ? -1 : 1));
  };
  for (const k of Object.keys(TAGS)) {
    const unit = k === 'eps' ? 'USD/shares' : k === 'dil' ? 'shares' : 'USD';
    const lists = TAGS[k].map((t) => read(t, unit)).filter((l) => l.length);
    if (!lists.length) { out.f[k] = []; continue; }
    // Công ty có thể đổi tên dòng qua các năm: lấy dòng còn được dùng ở kỳ mới nhất làm chính, các dòng khác chỉ bù kỳ thiếu.
    const newest = lists.reduce((m, l) => (l[l.length - 1][1] > m ? l[l.length - 1][1] : m), '');
    const main = lists.find((l) => l[l.length - 1][1] === newest) as Fact[], seen = new Set(main.map((r) => r[0] + '|' + r[1])), rows = main.slice();
    const val = new Map(main.map((r) => [r[0] + '|' + r[1], r[2]]));
    for (const l of lists) {
      // Kỳ khuyết ở giữa chỉ bù bằng dòng nào khớp mọi kỳ trùng với dòng chính (lệch dưới 0,5%); kỳ cũ hơn dòng chính thì bù bằng dòng có sẵn.
      const both = l.filter((r) => val.has(r[0] + '|' + r[1])), same = both.length > 0 && both.every((r) => near(r[2], val.get(r[0] + '|' + r[1]) as number));
      for (const r of l) if ((same || r[1] < main[0][1]) && !seen.has(r[0] + '|' + r[1])) { seen.add(r[0] + '|' + r[1]); rows.push(r); }
    }
    out.f[k] = rows.sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  }
  if (!out.f.net.length && !out.f.rev.length) return null;
  const sh = j?.facts?.dei?.EntityCommonStockSharesOutstanding?.units?.shares;
  if (Array.isArray(sh)) for (const r of sh) if (r && r.val > 0 && r.end >= since && (!out.shares || r.end >= out.shares[0])) out.shares = [r.end, r.val];
  return out;
}

// submissions → các hồ sơ Form 4 (lãnh đạo, hội đồng quản trị, cổ đông trên 10%) mới nhất: [{ id, date, url }], total = số hồ sơ từ ngày `since`.
export function form4List(json: unknown, since: string, max: number): { list: { id: string; date: string; url: string }[]; total: number } {
  // deno-lint-ignore no-explicit-any
  const j = json as any, r = j?.filings?.recent, out: { id: string; date: string; url: string }[] = [];
  let total = 0;
  const cik = String(Number(j?.cik) || '');
  if (!r || !Array.isArray(r.form) || !cik) return { list: out, total };
  for (let i = 0; i < r.form.length; i++) {
    if (r.form[i] !== '4' || !(r.filingDate[i] >= since)) continue;
    const id = String(r.accessionNumber[i] || ''), doc = String(r.primaryDocument[i] || '').replace(/^xsl[A-Za-z0-9]+\//, '');
    if (!/^\d{10}-\d{2}-\d{6}$/.test(id) || !/^[\w.\-]+\.xml$/i.test(doc)) continue;
    total++;
    if (out.length < max) out.push({ id, date: r.filingDate[i], url: 'https://www.sec.gov/Archives/edgar/data/' + cik + '/' + id.replace(/-/g, '') + '/' + doc });
  }
  return { list: out, total };
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const tag = (x: string, name: string): string => {
  const m = new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>').exec(x);
  if (!m) return '';
  const v = /<value>([\s\S]*?)<\/value>/.exec(m[1]);
  return (v ? v[1] : /</.test(m[1]) ? '' : m[1]).replace(/&(amp|lt|gt|quot|apos);/g, (_, e) => ENT[e]).trim();
};
const yes = (v: string) => v === '1' || v.toLowerCase() === 'true';

// Một Form 4 → [người, chức danh, vai trò (o lãnh đạo, d hội đồng quản trị, t cổ đông trên 10%), ngày, mã giao dịch, số cổ phiếu, giá, A nhận / D chuyển đi, theo lịch đặt sẵn].
// Chỉ bảng cổ phiếu thường (nonDerivativeTable); quyền mua chưa thực hiện thì bỏ.
export type Deal = [string, string, string, string, string, number, number | null, string, boolean];
// Hồ sơ của một công ty lẫn cả giao dịch mà chính nó là cổ đông của công ty khác (Berkshire mua cổ phiếu nơi khác): chỉ nhận khi công ty phát hành đúng là `cik`.
export function parseForm4(xml: string, cik: string): Deal[] {
  if (Number(tag(xml, 'issuerCik')) !== Number(cik)) return [];
  const owner = tag(xml, 'rptOwnerName'), role = yes(tag(xml, 'isOfficer')) ? 'o' : yes(tag(xml, 'isDirector')) ? 'd' : yes(tag(xml, 'isTenPercentOwner')) ? 't' : '';
  const plan = yes(tag(xml, 'aff10b5One')), title = tag(xml, 'officerTitle'), out: Deal[] = [];
  for (const m of xml.matchAll(/<nonDerivativeTransaction>([\s\S]*?)<\/nonDerivativeTransaction>/g)) {
    const x = m[1], n = Number(tag(x, 'transactionShares')), px = Number(tag(x, 'transactionPricePerShare')), date = tag(x, 'transactionDate').slice(0, 10), code = tag(x, 'transactionCode');
    if (!(n > 0) || !/^\d{4}-\d\d-\d\d$/.test(date) || !code) continue;
    out.push([owner.slice(0, 80), title.slice(0, 80), role, date, code, n, px > 0 ? px : null, tag(x, 'transactionAcquiredDisposedCode'), plan]);
  }
  return out;
}

// ---------- Số cổ phiếu của mọi công ty (SEC frames) → vốn hóa khi không có bảng giá Nasdaq ----------

// n quý dương lịch gần nhất tính tới `ms` (quý đang chạy trước): ['CY2026Q4', 'CY2026Q3', …].
export function lastQuarters(ms: number, n: number): string[] {
  const d = new Date(ms), out: string[] = [];
  let y = d.getUTCFullYear(), q = Math.floor(d.getUTCMonth() / 3) + 1;
  for (let i = 0; i < n; i++) { out.push('CY' + y + 'Q' + q); if (--q < 1) { q = 4; y--; } }
  return out;
}

// Các frame { data: [{ cik, end, val }] } → Map số hồ sơ → giá trị của kỳ mới nhất.
export function latestFrame(frames: unknown[]): Map<number, number> {
  const best = new Map<number, { end: string; val: number }>();
  for (const f of frames) {
    // deno-lint-ignore no-explicit-any
    for (const r of ((f as any)?.data || []) as any[]) {
      if (!(r && r.cik > 0 && r.val > 0 && r.end)) continue;
      const h = best.get(r.cik);
      if (!h || r.end > h.end) best.set(r.cik, { end: r.end, val: r.val });
    }
  }
  return new Map([...best].map(([k, v]) => [k, v.val]));
}

// Số cổ phiếu dùng để nhân giá: số ở trang bìa hồ sơ (mới nhất, đã gồm chia tách), thấp hơn bình quân pha loãng trên 25% thì lấy bình quân
// (nhiều loại cổ phiếu mà trang bìa chỉ ghi một loại, hoặc ghi nhầm đơn vị).
export function pickShares(cover: number | undefined, avg: number | undefined): number | null {
  if (!cover || !avg) return cover || avg || null;
  return cover < avg * 0.75 ? avg : cover;
}

// → { mã SEC (BRK-B): số cổ phiếu, nghìn }. Berkshire tính theo cổ phiếu loại A, 1 A = 1.500 B.
export function sharesTable(tickers: Map<string, string>, cover: Map<number, number>, avg: Map<number, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [t, cik] of tickers) {
    let n = pickShares(cover.get(Number(cik)), avg.get(Number(cik)));
    if (!n) continue;
    if (t === 'BRK-B') { if (n > 3e6) continue; n *= 1500; }
    const k = Math.round(n / 1000);
    if (k >= 100) out[t] = k;
  }
  return out;
}
