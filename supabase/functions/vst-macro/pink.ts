// Hàm thuần đọc file "Monthly Prices" của World Bank (Commodity Price Data – The Pink Sheet, giấy phép CC BY 4.0) về JSON gọn cho kho Vĩ mô.
// Không mạng, không Deno: chạy được trong Node (kiểm thử: node tests/commodity.test.js).
export type PinkCell = string | number | null;

// Trang luôn có liên kết file mới nhất (địa chỉ file đổi mỗi năm); PINK_FILE chỉ dùng khi không đọc được trang.
export const PINK_PAGE = 'https://www.worldbank.org/en/research/commodity-markets';
export const PINK_FILE = 'https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Historical-Data-Monthly.xlsx';
const FILE_RE = /https:\/\/thedocs\.worldbank\.org\/[\w./-]+\/CMO-Historical-Data-Monthly\.xlsx/i;

export function pinkUrl(html: string): string {
  const m = String(html || '').match(FILE_RE);
  return m ? m[0] : '';
}

// Chỉ giữ các cột trang dùng. re khớp cả tên trong file Excel lẫn trong bản PDF; unit là đơn vị phải đúng, khác thì bỏ cột (không gắn nhầm đơn vị).
export const PINK_COLS: { id: string; re: RegExp; unit: RegExp }[] = [
  { id: 'coal', re: /^coal, australia/, unit: /^\$\/mt$/ },
  { id: 'lng', re: /^liquefied natural gas, japan/, unit: /^\$\/mmbtu$/ },
  { id: 'robusta', re: /^coffee, robusta/, unit: /^\$\/kg$/ },
  { id: 'palm', re: /^palm oil/, unit: /^\$\/mt$/ },
  { id: 'soymeal', re: /^soybean meal/, unit: /^\$\/mt$/ },
  { id: 'maize', re: /^maize/, unit: /^\$\/mt$/ },
  { id: 'ricevn', re: /^rice, viet ?nam/, unit: /^\$\/mt$/ },
  { id: 'sugar', re: /^sugar, world/, unit: /^\$\/kg$/ },
  { id: 'shrimp', re: /^shrimps?\b/, unit: /^\$\/kg$/ },
  { id: 'cotton', re: /^cotton/, unit: /^\$\/kg$/ },
  { id: 'rubber', re: /^rubber, tsr ?20/, unit: /^\$\/kg$/ },
  { id: 'urea', re: /^urea/, unit: /^\$\/mt$/ },
  { id: 'dap', re: /^dap\b/, unit: /^\$\/mt$/ },
  { id: 'potash', re: /^potassium chloride/, unit: /^\$\/mt$/ },
  { id: 'aluminum', re: /^alumini?um/, unit: /^\$\/mt$/ },
  { id: 'iron', re: /^iron ore/, unit: /^\$\/(dmtu?|mt)$/ },
  { id: 'copper', re: /^copper/, unit: /^\$\/mt$/ },
  { id: 'zinc', re: /^zinc/, unit: /^\$\/mt$/ },
  { id: 'silver', re: /^silver/, unit: /^\$\/(troy oz|toz)$/ },
];

const norm = (x: PinkCell | undefined) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().toLowerCase();
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

// Các dòng của sheet → { at (ngày World Bank ra bản này), from, to, s: { mã: [giá theo tháng liên tục từ from, thiếu = null] }, miss: [mã không đọc được] }.
// Không thấy bảng → null.
export interface Pink { at: string; from: string; to: string; s: Record<string, (number | null)[]>; miss: string[] }
export function parsePink(aoa: PinkCell[][], fromYear: number): Pink | null {
  const head = aoa.findIndex((r, i) => i < 20 && (r || []).some((c) => /^crude oil, brent/.test(norm(c))));
  if (head < 0) return null;
  let at = '';
  for (let i = 0; i < head; i++) {
    const m = (aoa[i] || []).map(norm).join(' ').match(/updated on ([a-z]+) (\d{1,2}), (\d{4})/);
    if (m && MONTHS.includes(m[1])) at = m[3] + '-' + String(MONTHS.indexOf(m[1]) + 1).padStart(2, '0') + '-' + m[2].padStart(2, '0');
  }
  const months: { k: string; row: PinkCell[] }[] = [];
  for (let i = head + 1; i < aoa.length; i++) {
    const m = String((aoa[i] || [])[0] ?? '').trim().match(/^(\d{4})M(\d{1,2})$/i);
    if (m && +m[1] >= fromYear) months.push({ k: m[1] + '-' + m[2].padStart(2, '0'), row: aoa[i] });
  }
  if (!months.length) return null;
  // Tháng phải liền nhau (trang tính ngày theo vị trí); đứt quãng thì coi như file hỏng.
  const idx = (k: string) => +k.slice(0, 4) * 12 + +k.slice(5) - 1;
  for (let i = 1; i < months.length; i++) if (idx(months[i].k) !== idx(months[i - 1].k) + 1) return null;
  const names = (aoa[head] || []).map(norm);
  // Đơn vị ở một trong 2 dòng ngay dưới tên cột.
  const unitOf = (c: number) => [1, 2].map((d) => norm((aoa[head + d] || [])[c]).replace(/[()]/g, '')).find((x) => /^(\$|¢)\s*\//.test(x)) || '';
  const s: Pink['s'] = {}, miss: string[] = [];
  PINK_COLS.forEach((p) => {
    const c = names.findIndex((n, i) => i > 0 && p.re.test(n));
    if (c < 0 || !p.unit.test(unitOf(c).replace(/^\$\s*\/\s*/, '$/'))) { miss.push(p.id); return; }
    const v = months.map((m) => { const x = m.row[c]; return typeof x === 'number' && isFinite(x) && x > 0 ? Math.round(x * 10000) / 10000 : null; });
    if (v.some((x) => x != null)) s[p.id] = v; else miss.push(p.id);
  });
  if (!Object.keys(s).length) return null;
  return { at, from: months[0].k, to: months[months.length - 1].k, s, miss };
}
