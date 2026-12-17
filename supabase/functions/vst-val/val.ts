// Hàm thuần của vst-val (đọc phản hồi Vietcap IQ). Chạy được dưới Node (--experimental-strip-types) để kiểm thử.

// statistics-financial của một mã: { data: [{ year, quarter, ratioType, marketCap, numberOfSharesMktCap, pe, pb, ps, priceToCashFlow }] }
// → [[năm, quý, vốn hóa (đồng), số CP, P/E, P/B, P/S, P/CF]] cũ → mới (chỉ số liệu 4 quý gần nhất RATIO_TTM, quý 1–4; bội số ≤ 0 hay thiếu → null).
export type QRow = [number, number, number, number, number | null, number | null, number | null, number | null];
export function parseStats(json: any): QRow[] {
  const list = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
  const num = (v: unknown) => (v != null && v !== '' && isFinite(Number(v)) && Number(v) !== 0 ? Number(v) : null);
  const by = new Map<number, QRow>();
  for (const r of list) {
    if (!r || (r.ratioType && r.ratioType !== 'RATIO_TTM')) continue;
    const y = Number(r.yearReport ?? r.year), q = Number(r.quarter ?? r.lengthReport);
    const cap = Number(r.marketCap), sh = Number(r.numberOfSharesMktCap);
    if (!(y > 1990) || !(q >= 1 && q <= 4) || !(cap > 0) || !(sh > 0)) continue;
    by.set(y * 10 + q, [y, q, cap, sh, num(r.pe), num(r.pb), num(r.ps), num(r.priceToCashFlow)]);
  }
  return [...by.keys()].sort((a, b) => a - b).map((k) => by.get(k)!);
}

// market-watch/index-valuation: { data: { values: [{ date, value }] } } → [['YYYY-MM-DD', bội số]] cũ → mới (bội số > 0).
export function parseIndexSeries(json: any): [string, number][] {
  const list = Array.isArray(json?.data?.values) ? json.data.values : Array.isArray(json?.data) ? json.data : [];
  const by = new Map<string, number>();
  for (const r of list) {
    const d = String(r?.date ?? '').slice(0, 10), v = Number(r?.value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && v > 0 && isFinite(v)) by.set(d, v);
  }
  return [...by.keys()].sort().map((d) => [d, by.get(d)!]);
}
