// Hàm thuần cho kho số liệu Vĩ mô dùng chung (bảng macro_store, mục 11b supabase/schema.sql): khóa, mốc bắt đầu, làm gọn và kiểm nội dung,
// giãn cách lấy lại theo nguồn. Không mạng, không Deno: chạy được trong Node (kiểm thử: node tests/macro-store.test.js).
// Khóa và mốc phải trùng với MacroSource.plan trong js/data.js (bài kiểm thử so hai bên).

export type Params = Record<string, string>;

// Nguồn có tham số "from": mỗi chuỗi chỉ giữ một bản, bắt đầu từ 1/1 của (năm nay − số năm này); trang cần ngắn hơn thì tự cắt.
export const SPAN: Record<string, number> = { fred: 12, bis: 12, ecb: 5 };

// Giãn cách lấy lại (giây). Lịch chạy 5 phút/lần nên tin để 240 giây cho kịp mỗi lượt.
export const EVERY: Record<string, number> = {
  rss: 240, vcb: 900, ff: 1500, fred: 3600, ecb: 3 * 3600, bis: 12 * 3600, imf: 24 * 3600, wb: 24 * 3600, vn: 6 * 3600,
  pink: 12 * 3600, usda: 12 * 3600,
};

const pad = (n: number) => (n < 10 ? '0' : '') + n;

export function spanFrom(src: string, now: number): string {
  const y = new Date(now).getUTCFullYear() - (SPAN[src] || 0);
  return src === 'bis' ? y + '-01' : y + '-01-01';
}

// Tham số của một lượt gọi → { key, params } trong kho; null = lượt này không dùng chung được (hỏi xa hơn mốc của kho).
export function plan(src: string, params: Params, now: number): { key: string; params: Params } | null {
  const p: Params = {};
  Object.keys(params).forEach((k) => { if (k !== 'src' && k !== 'from' && params[k] !== '') p[k] = String(params[k]); });
  if (SPAN[src]) {
    // Trình duyệt và máy chủ có thể lệch vài giờ quanh giao thừa → chấp nhận cả mốc của năm trước.
    if (!params.from || params.from < spanFrom(src, now - 86400_000)) return null;
  }
  return { key: storeKey(src, p), params: p };
}

export function storeKey(src: string, p: Params): string {
  return src + '?' + Object.keys(p).filter((k) => k !== 'from').sort().map((k) => k + '=' + p[k]).join('&');
}

// Tham số để gọi nguồn cho một dòng của kho.
export function fetchParams(src: string, p: Params, now: number): URLSearchParams {
  const q = new URLSearchParams({ src, ...p });
  if (SPAN[src]) q.set('from', spanFrom(src, now));
  return q;
}

function csvCells(line: string): string[] {
  const out: string[] = [];
  const re = /"((?:[^"]|"")*)"(?:,|$)|([^,]*)(?:,|$)/g;
  let m: RegExpExecArray | null;
  while (re.lastIndex < line.length && (m = re.exec(line))) {
    out.push(m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2]);
    if (!m[0]) break;
  }
  return out;
}

function json(body: string): unknown {
  try { return JSON.parse(body); } catch { return null; }
}

// Bỏ phần trang không đọc: BIS chỉ giữ 3 cột, IMF chỉ giữ nước được hỏi (nguồn trả mọi nước), World Bank bỏ tên và ghi chú,
// RSS bỏ toàn văn bài, giữ `max` tin mới nhất và bỏ giờ dựng file (để không báo "đổi" khi không có tin mới). Không đọc được → giữ nguyên văn.
export function slim(src: string, p: Params, body: string): string {
  if (src === 'bis') {
    const lines = body.split(/\r?\n/);
    const h = csvCells(lines[0] || '').map((x) => x.trim().toUpperCase());
    const a = h.indexOf('REF_AREA'), t = h.indexOf('TIME_PERIOD'), v = h.indexOf('OBS_VALUE');
    if (a < 0 || t < 0 || v < 0) return body;
    const out = ['REF_AREA,TIME_PERIOD,OBS_VALUE'];
    for (let i = 1; i < lines.length; i++) {
      if (!lines[i]) continue;
      const c = csvCells(lines[i]);
      if (c[a] && c[t] && c[v] !== '' && isFinite(Number(c[v]))) out.push([c[a].trim(), c[t].trim(), c[v].trim()].join(','));
    }
    return out.join('\n');
  }
  if (src === 'imf') {
    const j = json(body) as { values?: Record<string, Record<string, unknown>> } | null;
    const all = j && j.values && j.values[p.ind];
    if (!all) return body;
    const keep: Record<string, unknown> = {};
    (p.c || '').split(',').forEach((c) => { if (all[c]) keep[c] = all[c]; });
    return JSON.stringify({ values: { [p.ind]: keep } });
  }
  if (src === 'wb') {
    const j = json(body) as [unknown, { countryiso3code?: string; country?: { id?: string }; date?: string; value?: number | null }[]] | null;
    if (!Array.isArray(j) || !Array.isArray(j[1])) return body;
    return JSON.stringify([{}, j[1].filter((r) => r && r.value != null)
      .map((r) => ({ countryiso3code: r.countryiso3code || (r.country && r.country.id) || '', date: r.date, value: r.value }))]);
  }
  if (src === 'rss') return slimRss(body);
  return body;
}

export function slimRss(xml: string, max = 40): string {
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi);
  if (!items) return xml;
  const time = (s: string) => {
    const m = s.match(/<(?:pubDate|dc:date)[^>]*>(?:\s*<!\[CDATA\[)?\s*([^<\]]+)/i);
    const t = m ? Date.parse(m[1].trim()) : NaN;
    return isFinite(t) ? t : 0;
  };
  const rows = items.map((s, i) => ({ s, i, t: time(s) }));
  rows.sort((a, b) => b.t - a.t || a.i - b.i);
  const ns = (xml.match(/<rss[^>]*>/i) || ['<rss version="2.0">'])[0];
  return ns + '<channel>\n' + rows.slice(0, max).map((r) => r.s
    .replace(/<(content:encoded|media:[a-z]+|enclosure|source|guid|author|dc:creator|category)\b[^>]*?(?:\/>|>[\s\S]*?<\/\1>)/gi,
      (x, tag) => (/^guid$/i.test(tag) && !/<link>\s*(?:<!\[CDATA\[)?\s*http/i.test(r.s) ? x : ''))
    .replace(/<description>([\s\S]{1200,}?)<\/description>/i, (_x, d) => '<description>' + shortText(d) + '</description>')
    .replace(/>\s+</g, '><')).join('\n') + '\n</channel></rss>';
}

// Tóm tắt dài (HTML trong CDATA hoặc đã thoát ký tự) → chữ thường 400 ký tự, không để lại thẻ hay ký tự làm hỏng XML.
function shortText(d: string): string {
  const s = d.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<[^>]*>/g, ' ').replace(/[<>]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, 400).join('').replace(/&[#\w]*$/, '').replace(/&(?!(?:#\d+|#x[\da-f]+|\w+);)/gi, '&amp;');
}

// Số điểm số liệu đọc được trong nội dung (đã làm gọn); 0 = rỗng hoặc hỏng → không được ghi đè bản tốt đang có.
export function points(src: string, p: Params, body: string): number {
  if (!body) return 0;
  if (src === 'rss') return (body.match(/<(item|entry)[\s>]/gi) || []).length;
  if (src === 'vcb') return /CurrencyCode="USD"/i.test(body) ? (body.match(/<Exrate\b/gi) || []).length : 0;
  if (src === 'fred') {
    const l = body.split(/\r?\n/);
    return /^(observation_date|DATE)\s*,/i.test(l[0]) ? l.filter((x) => /^\d{4}-\d{2}-\d{2},-?[\d.]*\d/.test(x)).length : 0;
  }
  if (src === 'bis') return /^REF_AREA,TIME_PERIOD,OBS_VALUE/.test(body) ? body.split('\n').length - 1 : 0;
  const j = json(body) as Record<string, unknown> | unknown[] | null;
  if (!j) return 0;
  if (src === 'ff') return Array.isArray(j) ? j.filter((e) => e && (e as { title?: string }).title && (e as { date?: string }).date).length : 0;
  if (src === 'ecb') return Object.keys(((j as { rates?: object }).rates) || {}).length;
  if (src === 'imf') {
    const v = ((j as { values?: Record<string, Record<string, object>> }).values || {})[p.ind] || {};
    return Object.keys(v).reduce((n, c) => n + Object.keys(v[c] || {}).length, 0);
  }
  if (src === 'pink') {
    const s = (j as { s?: Record<string, (number | null)[]> }).s || {};
    return Object.keys(s).reduce((n, k) => n + s[k].filter((v) => v != null).length, 0);
  }
  if (src === 'usda') return Array.isArray(j) ? j.filter((r) => r && (r as { date?: string }).date && Number((r as { gulf_to_japan?: string }).gulf_to_japan) > 0).length : 0;
  if (src === 'wb') return Array.isArray(j) && Array.isArray(j[1]) ? j[1].filter((r: { value?: unknown }) => r && r.value != null).length : 0;
  return 0;
}

// Bản mới có đáng tin để thay bản cũ không. Chuỗi số chỉ dài ra; hụt quá 30% so với bản cũ thường là nguồn trả thiếu → giữ bản cũ,
// trừ khi bản cũ đã quá 7 ngày. → '' nếu được, ngược lại là lý do.
export function reject(src: string, neu: number, old: number, oldAgeMs: number): string {
  if (!(neu > 0)) return 'noi_dung_rong';
  if (['fred', 'bis', 'ecb', 'imf', 'wb', 'pink', 'usda'].includes(src) && old > 0 && neu < old * 0.7 && oldAgeMs < 7 * 86400_000) return 'thieu_so ' + neu + '/' + old;
  return '';
}

// Số giây tới lượt lấy lại: thành công = EVERY; lỗi = 5, 10, 20… phút, không quá EVERY (tối thiểu 4 phút).
export function nextIn(src: string, fails: number): number {
  const every = EVERY[src] || 3600;
  if (!fails) return every;
  return Math.max(240, Math.min(every, 300 * Math.pow(2, Math.min(8, fails - 1)) - 60));
}

// Kho dự phòng của lãi suất BIS (stats.bis.org có lúc trả 503 nhiều giờ): bản dựng lại hằng tuần từ chính file BIS ở datahub.io (CC-BY 4.0),
// cột date,country_code,country,rate → 3 cột như BIS.
export const BIS_MIRROR = 'https://datahub.io/core/central-bank-policy-rates/_r/-/data/monthly.csv';
export function mirrorToBis(csv: string, areas: string[], from: string): string {
  const lines = csv.split(/\r?\n/);
  const h = csvCells(lines[0] || '').map((x) => x.trim());
  const d = h.indexOf('date'), c = h.indexOf('country_code'), r = h.indexOf('rate');
  if (d < 0 || c < 0 || r < 0) return '';
  const out = ['REF_AREA,TIME_PERIOD,OBS_VALUE'];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const x = csvCells(lines[i]);
    const m = String(x[d] || '').slice(0, 7);
    if (areas.includes(x[c]) && m >= from && x[r] !== '' && isFinite(Number(x[r]))) out.push([x[c], m, x[r]].join(','));
  }
  return out.length > 1 ? out.join('\n') : '';
}

// File biểu tháng của Tổng cục Thống kê chưa đọc, mới nhất trước — cùng luật với VST.macroVn.pendingFiles (js/macro-vn.js).
export interface VnFile { url: string; date: string; post: number; y: number; m: number }
export function pendingVn(list: VnFile[], done: { url: string; ok: boolean; processed_at?: string }[], now: number): VnFile[] {
  const seen = new Map(done.map((f) => [f.url, f]));
  const by = new Map<string, VnFile[]>();
  list.forEach((f) => { const k = f.y + '-' + pad(f.m); by.set(k, (by.get(k) || []).concat(f)); });
  const pick = new Set<string>();
  by.forEach((files) => {
    let retry = '';
    for (const f of files.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))) {
      const d = seen.get(f.url);
      if (!d) { pick.add(f.url); return; }
      if (d.ok) return;
      if (!retry && now - Date.parse(d.processed_at || '1970-01-01') > 7 * 86400_000) retry = f.url;
    }
    if (retry) pick.add(retry);
  });
  return list.filter((f) => pick.has(f.url)).sort((a, b) => (b.y - a.y) || (b.m - a.m));
}
