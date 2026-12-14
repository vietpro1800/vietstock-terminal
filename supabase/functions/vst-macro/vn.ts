// Đọc "Biểu số liệu" tháng của Tổng cục Thống kê (file Excel kèm báo cáo tình hình kinh tế - xã hội hằng tháng, nso.gov.vn)
// và vài con số chỉ có trong lời văn báo cáo (FDI, thị trường xuất nhập khẩu lớn nhất, doanh nghiệp thành lập mới).
// Các hàm ở đây THUẦN (không gọi mạng): nhận bảng dạng mảng 2 chiều đã điền ô gộp → trả danh sách { s, p, v }.
// Quy ước: chỉ số "so với cùng kỳ (%)" của Tổng cục (vd 118,6) đổi thành % thay đổi (18,6); giá trị giữ đơn vị gốc
// (vốn đầu tư, bán lẻ: tỷ đồng; xuất nhập khẩu: triệu USD; khách quốc tế: lượt; FDI: tỷ USD; doanh nghiệp: nghìn).

export type Cell = string | number | null | undefined;
export type Row = { s: string; p: string; v: number };

export const NSO_HOST = 'www.nso.gov.vn';

export function norm(x: Cell): string {
  return String(x == null ? '' : x)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

// Số trong ô Excel (thường đã là số) hoặc chuỗi kiểu "701,535" / "26,80" / "7.343,0".
export function num(x: Cell): number | null {
  if (typeof x === 'number') return isFinite(x) ? x : null;
  let s = String(x == null ? '' : x).replace(/\s+/g, '');
  if (!s || !/^-?[\d.,]+$/.test(s)) return null;
  if (/^-?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
  else if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(',', '.');
  const v = Number(s);
  return isFinite(v) ? v : null;
}

// Số viết kiểu Việt Nam trong lời văn: "26,80" → 26.8; "7.343,0" → 7343.
export function viNum(s: string): number | null {
  const t = String(s || '').trim();
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const v = Number(t.replace(/\./g, '').replace(',', '.'));
  return isFinite(v) ? v : null;
}

export function ym(y: number, m: number): string {
  return y + '-' + String(m).padStart(2, '0') + '-01';
}

function prevMonth(y: number, m: number): [number, number] {
  return m === 1 ? [y - 1, 12] : [y, m - 1];
}

// Kỳ (tháng/năm) đoán từ tên file biểu số liệu tháng; null nếu không phải biểu tháng (CPI riêng, bản tiếng Anh, quý...).
export function filePeriod(url: string): { y: number; m: number } | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname !== NSO_HOST || !u.pathname.startsWith('/wp-content/uploads/')) return null;
  const name = decodeURIComponent(u.pathname.split('/').pop() || '');
  if (!/\.xlsx$/i.test(name)) return null;
  if (/(^|[-_. ])(en|eng)([-_. ]|$)|cpi|scoli|quy|q[1-4]\b|lao-dong|chuyen-de|kttg|du-bao|ksms|khung|xhkd|baocao|tong-quan/i.test(name)) return null;
  // Vd: 02.-Bieu-T11.2026-final.xlsx, 2.-Bieu-thang-9.2026.xlsx, 2.-So-lieu-T11.2025.xlsx, 2.-So-lieu-6-thang-2025.xlsx,
  // 02-Bieu-T1-2024-1.xlsx (tháng và năm cách nhau bằng "-").
  const mt = name.match(/^(?:\d+\.?-?\s*)?(?:bieu|so-lieu)-(?:so-lieu-)?(?:t|thang-)?(\d{1,2})(?:\.|-thang-|-)(20\d{2})(?:[-_.][^/]*)?\.xlsx$/i);
  if (mt) {
    const m = Number(mt[1]);
    const y = Number(mt[2]);
    return m >= 1 && m <= 12 ? { y, m } : null;
  }
  // Tên không ghi năm (vd 02.-Bieu-T2.xlsx, tải lên 2026/03): năm suy từ thư mục tải lên /uploads/YYYY/MM/ — biểu tháng m
  // được đăng trong tháng m hoặc tháng sau đó, nên tháng thư mục nhỏ hơn m nghĩa là biểu của năm trước (vd T12 đăng tháng 1).
  const mn = name.match(/^(?:\d+\.?-?\s*)?(?:bieu|so-lieu)-(?:so-lieu-)?(?:t|thang-)(\d{1,2})(?:-\d{1,2})?\.xlsx$/i);
  const dir = u.pathname.match(/^\/wp-content\/uploads\/(20\d{2})\/(\d{2})\//);
  if (!mn || !dir) return null;
  const m = Number(mn[1]);
  const fy = Number(dir[1]);
  const fm = Number(dir[2]);
  if (m < 1 || m > 12 || fm < 1 || fm > 12) return null;
  return { y: fm >= m ? fy : fy - 1, m };
}

// Tiêu đề file trên WordPress của bản tiếng Anh (vd "02. Table Report T1.2026") — tên file vẫn là "Bieu-..." nên phải lọc theo tiêu đề.
export function englishTitle(title: string): boolean {
  return /\b(table|report|eng|english)\b/i.test(String(title || ''));
}

// Điền nội dung ô gộp ("!merges" của SheetJS) để mỗi cột của dòng tiêu đề có nhãn đầy đủ.
export function fillMerges(aoa: Cell[][], merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] | undefined): Cell[][] {
  if (!merges) return aoa;
  for (const mg of merges) {
    const v = aoa[mg.s.r] ? aoa[mg.s.r][mg.s.c] : null;
    if (v == null || v === '') continue;
    for (let r = mg.s.r; r <= mg.e.r; r++) {
      if (!aoa[r]) aoa[r] = [];
      for (let c = mg.s.c; c <= mg.e.c; c++) if (aoa[r][c] == null || aoa[r][c] === '') aoa[r][c] = v;
    }
  }
  return aoa;
}

function title(aoa: Cell[][]): string {
  return norm((aoa.slice(0, 3).map((r) => (r || []).filter((x) => x != null && x !== '').join(' ')).join(' ')));
}

export const SHEETS: Record<string, RegExp> = {
  // Biểu tháng: "Chỉ số sản xuất công nghiệp phân theo ngành công nghiệp" / "... tháng 01 năm 2026"; biểu tháng 3 (kèm quý I)
  // chỉ ghi "Chỉ số sản xuất công nghiệp".
  iip: /chi so san xuat cong nghiep/,
  vdt: /von dau tu thuc hien tu nguon ngan sach/,
  retail: /tong muc ban le hang hoa/,
  xk: /hang hoa xuat khau/,
  nk: /hang hoa nhap khau/,
  cpi: /chi so gia tieu dung/,
  kqt: /khach quoc te den viet nam/,
};

export function sheetKind(aoa: Cell[][]): string | null {
  const t = title(aoa);
  if (/cac quy|dia phuong/.test(t)) return null; // bảng theo quý / theo tỉnh: không dùng
  for (const k of Object.keys(SHEETS)) if (SHEETS[k].test(t)) return k;
  return null;
}

// Nhãn dòng: chuỗi cuối cùng trong 3 cột đầu (vd ",Trong đó:,Lương thực" → "lương thực").
function rowLabel(r: Cell[]): string {
  let lab = '';
  for (let c = 0; c < 3 && c < r.length; c++) {
    const v = r[c];
    if (typeof v === 'string' && v.trim() && num(v) === null) lab = v;
  }
  return norm(lab).replace(/\s*\(\*\)\s*$/, '').replace(/[:;]$/, '').trim();
}

type Map1 = [string, RegExp][];
const ROWS: Record<string, Map1> = {
  iip: [
    ['iip.total', /^toan nganh cong nghiep$/], ['iip.mining', /^khai khoang$/], ['iip.mfg', /^cong nghiep che bien, che tao$/],
    ['iip.power', /^san xuat va phan phoi dien/], ['iip.water', /^cung cap nuoc/],
  ],
  vdt: [['vdt.total', /^tong so$/], ['vdt.central', /^trung uong$/], ['vdt.local', /^dia phuong$/]],
  retail: [
    ['retail.total', /^tong so$/], ['retail.goods', /^ban le hang hoa$/], ['retail.accom', /^dich vu luu tru, an uong$/],
    ['retail.travel', /^du lich lu hanh$/], ['retail.other', /^dich vu khac$/],
  ],
  xk: [
    ['xk.total', /^tong tri gia$/], ['xk.dom', /^khu vuc kinh te trong nuoc$/], ['xk.fdi', /^khu vuc co von dau tu (nn|nuoc ngoai)/],
    ['xk.elec', /^dien tu, may tinh/], ['xk.phone', /^dien thoai/],
    ['xk.mach', /^may moc, thiet bi/], ['xk.textile', /^hang det/], ['xk.shoes', /^giay dep$/],
    ['xk.wood', /^go va san pham go$/], ['xk.seafood', /^thuy san$/], ['xk.coffee', /^ca phe$/], ['xk.rice', /^gao$/],
    ['xk.transport', /^phuong tien van tai va phu tung$/],
  ],
  nk: [
    ['nk.total', /^tong tri gia$/], ['nk.dom', /^khu vuc kinh te trong nuoc$/], ['nk.fdi', /^khu vuc co von dau tu (nn|nuoc ngoai)/],
    ['nk.elec', /^dien tu, may tinh/], ['nk.mach', /^may moc, thiet bi/], ['nk.fabric', /^vai$/],
    ['nk.fuel', /^xang dau$/], ['nk.steel', /^sat thep$/], ['nk.plastic', /^chat deo$/], ['nk.crude', /^dau tho$/], ['nk.coal', /^than da$/],
  ],
  kqt: [
    ['kqt.total', /^tong so$/], ['kqt.cn', /^(chnd trung hoa|trung quoc)$/], ['kqt.kr', /^han quoc$/], ['kqt.jp', /^nhat ban$/],
    ['kqt.tw', /^dai loan$/], ['kqt.us', /^hoa ky$/], ['kqt.ru', /^lien bang nga$/], ['kqt.in', /^an do$/], ['kqt.europe', /^chau au$/],
  ],
  cpi: [
    ['cpi.total', /^chi so gia tieu dung$/], ['cpi.food', /^hang an va dich vu an uong$/], ['cpi.grain', /^luong thuc$/],
    ['cpi.foodstuff', /^thuc pham$/], ['cpi.dining', /^an uong ngoai gia dinh$/], ['cpi.bev', /^do uong va thuoc la$/],
    ['cpi.cloth', /^may mac/], ['cpi.house', /^nha o/], ['cpi.hhold', /^thiet bi va do dung gia dinh$/],
    ['cpi.health', /^thuoc va dich vu y te$/], ['cpi.transport', /^giao thong$/], ['cpi.telecom', /^(thong tin va truyen thong|buu chinh vien thong)$/],
    ['cpi.edu', /^giao duc$/], ['cpi.culture', /^van hoa, giai tri va du lich$/], ['cpi.other', /^hang hoa va dich vu khac$/],
    ['cpi.gold', /^chi so gia vang$/], ['cpi.usd', /^chi so gia do la my$/], ['core', /^lam phat co ban$/],
  ],
};

// Nhãn cột = ghép các ô tiêu đề (đã điền ô gộp, rồi điền ngang ô trống trong từng dòng tiêu đề).
function columnLabels(head: Cell[][], width: number): string[] {
  // Bỏ dòng tiêu đề bảng (ô đầu có chữ, cả dòng chỉ một giá trị, thường là ô gộp) để không dính vào nhãn cột.
  const isTitle = (r: Cell[]) => {
    const vals = (r || []).filter((x) => x != null && String(x).trim() !== '').map((x) => norm(x));
    if (vals.length && vals.every((v) => /^(%|(nghin )?ty dong|trieu usd|luot( nguoi)?|nghin tan;? trieu usd|doanh nghiep)$/.test(v))) return true; // dòng đơn vị
    if (!r || r[0] == null || String(r[0]).trim() === '') return false;
    return new Set(vals).size <= 1;
  };
  const filled = head.filter((r) => !isTitle(r)).map((r) => {
    const out: string[] = [];
    let last = '';
    let seen = false;
    for (let c = 0; c < width; c++) {
      const v = r ? r[c] : null;
      const s = v == null ? '' : String(v).trim();
      if (s) { last = s; seen = true; }
      out.push(s || (seen ? last : ''));
    }
    return out;
  });
  const labs: string[] = [];
  for (let c = 0; c < width; c++) labs.push(norm(filled.map((r) => r[c]).filter(Boolean).join(' ')));
  return labs;
}

const QUARTER_1 = /(^|[^a-z])quy i(?![iv])/;

type Col = { c: number; mnum: number | null; ytd: boolean; growth: boolean; mom: boolean; plan: boolean; pct: boolean; share: boolean; value: boolean; qty: boolean };

// m: tháng báo cáo. Biểu tháng 3 ghi cột lũy kế là "Quý I năm 2025" (= 3 tháng đầu năm) thay vì "3 tháng".
export function classify(lab: string, c: number, m = 0): Col {
  const mm = lab.match(/(?:^|[^\d])thang (\d{1,2})(?!\d)/);
  const q1 = m === 3 && QUARTER_1.test(lab);
  // Bảng tháng 12: cột cả năm ghi "Năm 2024", "Ước tính năm 2024", "Sơ bộ năm 2024".
  const head = lab.replace(/^((uoc tinh|so bo|thuc hien|chinh thuc|ca)\s+)+/, '');
  return {
    c,
    mnum: mm ? Number(mm[1]) : null,
    ytd: /(^|[^\d])\d{1,2} thang(?! \d)/.test(lab) || /(uoc tinh|so bo|ca|chinh thuc) nam \d{4}/.test(lab) || /^nam 20\d{2}/.test(head) || (q1 && !mm),
    growth: (/cung ky|nam truoc/.test(lab) || /so voi (thang \d{1,2} )?nam 20\d{2}/.test(lab)) && /so voi|%/.test(lab),
    mom: /thang truoc/.test(lab),
    plan: /ke hoach/.test(lab),
    pct: /so voi|%/.test(lab),
    share: /co cau/.test(lab),
    value: /tri gia/.test(lab),
    qty: /\bluong\b/.test(lab) && !/tri gia/.test(lab),
  };
}

// Kỳ báo cáo: "ước tính tháng 11 ... năm 2026" ở tiêu đề bảng IIP (hoặc bảng xuất khẩu).
export function reportPeriod(aoa: Cell[][]): { y: number; m: number } | null {
  const t = norm(aoa.slice(0, 10).map((r) => (r || []).join(' ')).join(' '));
  const m = t.match(/uoc tinh thang (\d{1,2})(?!\d)/) || t.match(/thang (\d{1,2}) (va ca )?nam 20\d{2}/) || t.match(/so bo thang (\d{1,2})(?!\d)/);
  const y = t.match(/nam (20\d{2})/);
  if (!m || !y) return null;
  return { y: Number(y[1]), m: Number(m[1]) };
}

// Kỳ báo cáo khi tiêu đề không ghi "ước tính tháng N" (file "Số liệu"): tháng/năm muộn nhất trong nhãn các cột.
export function headerPeriod(aoa: Cell[][], kind: string): { y: number; m: number } | null {
  const r0 = firstDataRow(aoa, kind);
  if (r0 < 1) return null;
  const width = Math.max(...aoa.slice(0, r0 + 5).map((r) => (r ? r.length : 0)));
  let best: { y: number; m: number } | null = null;
  for (const lab of columnLabels(aoa.slice(0, r0), width)) {
    const re = /thang (\d{1,2}) nam (20\d{2})/g;
    let mt: RegExpExecArray | null;
    while ((mt = re.exec(lab))) {
      const m = Number(mt[1]);
      const y = Number(mt[2]);
      if (m >= 1 && m <= 12 && (!best || y * 12 + m > best.y * 12 + best.m)) best = { y, m };
    }
  }
  return best;
}

function firstDataRow(aoa: Cell[][], kind: string): number {
  const map = ROWS[kind];
  for (let r = 0; r < aoa.length && r < 40; r++) {
    const lab = rowLabel(aoa[r] || []);
    if (lab && map.some(([, re]) => re.test(lab))) return r;
  }
  return -1;
}

// Bảng thường (IIP, vốn đầu tư, bán lẻ, xuất/nhập khẩu, khách quốc tế) → các dòng số liệu.
export function parseTable(aoa: Cell[][], kind: string, y: number, m: number): Row[] {
  const out: Row[] = [];
  const r0 = firstDataRow(aoa, kind);
  if (r0 < 0) return out;
  const width = Math.max(...aoa.slice(0, r0 + 40).map((r) => (r ? r.length : 0)));
  const cols = columnLabels(aoa.slice(0, r0), width).map((lab, c) => classify(lab, c, m));
  const [py, pm] = prevMonth(y, m);
  const trade = kind === 'xk' || kind === 'nk';
  const okTrade = (k: Col) => !trade || k.value;
  const pick = (f: (k: Col) => boolean) => { const k = cols.find((x) => x.c >= 1 && f(x)); return k ? k.c : -1; };
  const C = {
    m: pick((k) => k.mnum === m && !k.ytd && !k.growth && !k.mom && !k.share && !k.plan && okTrade(k)),
    prev: pick((k) => k.mnum === pm && !k.ytd && !k.growth && !k.mom && !k.share && okTrade(k)),
    ytd: pick((k) => k.ytd && !k.growth && !k.share && !k.plan && !k.mom && okTrade(k)),
    m_yoy: pick((k) => k.mnum === m && !k.ytd && k.growth && !k.mom && okTrade(k)),
    prev_yoy: pick((k) => k.mnum === pm && !k.ytd && k.growth && okTrade(k)),
    ytd_yoy: pick((k) => k.ytd && k.growth && !k.plan && okTrade(k)),
    mom: pick((k) => k.mom && (k.mnum === m || k.mnum === null)),
    ytd_plan: pick((k) => k.plan && k.pct),
    plan_amt: pick((k) => k.plan && !k.pct && !k.growth),
  };
  // Tháng 1: không có cột lũy kế của năm nay; cột "Năm 2025" (cả năm trước) không phải lũy kế → bỏ, dùng lại số tháng 1.
  if (m === 1) { C.ytd = -1; C.ytd_yoy = -1; }
  const P = ym(y, m);
  const PP = ym(py, pm);
  const done = new Set<string>();
  for (let r = r0; r < aoa.length; r++) {
    const row = aoa[r] || [];
    const lab = rowLabel(row);
    if (!lab) continue;
    const hit = ROWS[kind].find(([s, re]) => !done.has(s) && re.test(lab));
    if (!hit) continue;
    const s = hit[0];
    done.add(s);
    const put = (meas: string, col: number, per: string, idx: boolean) => {
      if (col < 0) return;
      const v = num(row[col]);
      if (v === null) return;
      out.push({ s: s + '.' + meas, p: per, v: idx ? Math.round((v - 100) * 1000) / 1000 : Math.round(v * 1000) / 1000 });
    };
    put('m', C.m, P, false);
    put('m', C.prev, PP, false);
    put('ytd', C.ytd, P, false);
    put('yoy', C.m_yoy, P, true);
    put('yoy', C.prev_yoy, PP, true);
    put('ytd_yoy', C.ytd_yoy, P, true);
    put('mom', C.mom, P, true);
    put('ytd_plan', C.ytd_plan, P, false);
    // Không có cột "% so với kế hoạch" (biểu tháng 1 chỉ ghi số kế hoạch năm) → tỷ lệ = lũy kế / kế hoạch × 100.
    if (C.ytd_plan < 0 && C.plan_amt >= 0) {
      const plan = num(row[C.plan_amt]);
      const acc = num(row[C.ytd >= 0 ? C.ytd : C.m]);
      if (plan && acc !== null) out.push({ s: s + '.ytd_plan', p: P, v: Math.round(acc / plan * 100000) / 1000 });
    }
    // Tháng 1: biểu chỉ có cột tháng 1, mà lũy kế từ đầu năm đến hết tháng 1 chính là tháng 1 → dùng lại số tháng (không ước tính).
    if (m === 1) {
      if (C.ytd < 0) put('ytd', C.m, P, false);
      if (C.ytd_yoy < 0) put('ytd_yoy', C.m_yoy, P, true);
    }
  }
  if (kind === 'vdt') {
    // Bảng tháng 12 không có dòng tổng "Địa phương" (chỉ có cấp tỉnh/huyện/xã) → địa phương = tổng số − trung ương.
    const key = (r: Row) => r.s.split('.').pop() + '|' + r.p;
    const has = new Set(out.filter((r) => r.s.startsWith('vdt.local.')).map(key));
    const cen = new Map(out.filter((r) => r.s.startsWith('vdt.central.')).map((r) => [key(r), r.v] as [string, number]));
    for (const r of out.filter((x) => x.s === 'vdt.total.m' || x.s === 'vdt.total.ytd')) {
      const k = key(r);
      if (!has.has(k) && cen.has(k)) out.push({ s: r.s.replace('total', 'local'), p: r.p, v: Math.round((r.v - (cen.get(k) as number)) * 1000) / 1000 });
    }
  }
  return out;
}

// Bảng CPI: cột "so với" tháng cùng kỳ (yoy), tháng 12 năm trước (ytd), tháng trước (mom), bình quân (avg).
export function parseCpi(aoa: Cell[][], y: number, m: number): Row[] {
  const out: Row[] = [];
  const r0 = firstDataRow(aoa, 'cpi');
  if (r0 < 0) return out;
  const width = Math.max(...aoa.slice(0, r0 + 30).map((r) => (r ? r.length : 0)));
  const labs = columnLabels(aoa.slice(0, r0), width);
  const [py, pm] = prevMonth(y, m);
  const C: Record<string, number> = {};
  labs.forEach((lab, c) => {
    if (c < 1 || !lab) return;
    // "Bình quân quý I" chỉ là bình quân từ đầu năm ở biểu tháng 3.
    if (/binh quan/.test(lab)) { if (C.avg == null && (!/quy/.test(lab) || (m === 3 && QUARTER_1.test(lab)))) C.avg = c; return; }
    if (m === 12 && /^nam 20\d{2} so voi nam/.test(lab)) { if (C.avg == null) C.avg = c; return; } // bình quân cả năm
    const part = lab.split('so voi').pop() || '';
    const t = part.match(/thang (\d{1,2}) nam (20\d{2})/);
    if (!t) return;
    const tm = Number(t[1]);
    const ty = Number(t[2]);
    if (tm === m && ty === y - 1 && C.yoy == null) C.yoy = c;
    if (tm === 12 && ty === y - 1 && C.ytd == null) C.ytd = c;
    if (tm === pm && ty === py && C.mom == null) C.mom = c;
  });
  const P = ym(y, m);
  const done = new Set<string>();
  for (let r = r0; r < aoa.length; r++) {
    const row = aoa[r] || [];
    const lab = rowLabel(row);
    if (!lab) continue;
    const hit = ROWS.cpi.find(([s, re]) => !done.has(s) && re.test(lab));
    if (!hit) continue;
    const s = hit[0];
    done.add(s);
    const pct = s === 'core'; // lạm phát cơ bản đã ở dạng %
    for (const meas of ['yoy', 'mom', 'ytd', 'avg']) {
      const c = C[meas];
      if (c == null) continue;
      const v = num(row[c]);
      if (v === null) continue;
      out.push({ s: s + '.' + meas, p: P, v: pct ? Math.round(v * 1000) / 1000 : Math.round((v - 100) * 1000) / 1000 });
    }
    // Tháng 1: bình quân từ đầu năm so với cùng kỳ = chính tháng 1 so với cùng kỳ (theo định nghĩa, không ước tính).
    if (m === 1 && C.avg == null && C.yoy != null) {
      const v = num(row[C.yoy]);
      if (v !== null) out.push({ s: s + '.avg', p: P, v: pct ? Math.round(v * 1000) / 1000 : Math.round((v - 100) * 1000) / 1000 });
    }
  }
  return out;
}

// Toàn bộ workbook (đã chuyển thành { tên sheet: mảng 2 chiều }) → kỳ báo cáo + các dòng số liệu.
export function parseWorkbook(sheets: Record<string, Cell[][]>): { period: { y: number; m: number } | null; rows: Row[]; found: string[] } {
  const kinds: Record<string, Cell[][]> = {};
  for (const name of Object.keys(sheets)) {
    const k = sheetKind(sheets[name]);
    if (k && !kinds[k]) kinds[k] = sheets[name];
  }
  const per = (kinds.iip && reportPeriod(kinds.iip)) || (kinds.xk && reportPeriod(kinds.xk))
    || (kinds.iip && headerPeriod(kinds.iip, 'iip')) || (kinds.xk && headerPeriod(kinds.xk, 'xk')) || null;
  const rows: Row[] = [];
  if (per) {
    for (const k of Object.keys(kinds)) {
      if (k === 'cpi') rows.push(...parseCpi(kinds[k], per.y, per.m));
      else rows.push(...parseTable(kinds[k], k, per.y, per.m));
    }
  }
  return { period: per, rows, found: Object.keys(kinds) };
}

// Lời văn báo cáo (HTML đã bỏ thẻ) → FDI lũy kế, thị trường xuất khẩu/nhập khẩu lớn nhất, doanh nghiệp thành lập mới.
export function parseReportText(text: string, y: number, m: number): Row[] {
  const t = String(text || '').replace(/\s+/g, ' ');
  const P = ym(y, m);
  const out: Row[] = [];
  const sign = (w: string) => (/giam/.test(norm(w)) ? -1 : 1);
  const add = (s: string, v: number | null) => { if (v !== null && isFinite(v)) out.push({ s, p: P, v }); };
  let mt = t.match(/[Vv]ốn đầu tư trực tiếp nước ngoài thực hiện tại Việt Nam[^.]{0,120}?(?:ước )?đạt ([\d.,]+) tỷ USD,? (tăng|giảm) ([\d.,]+)%/);
  if (mt) { add('fdi.real.ytd', viNum(mt[1])); const g = viNum(mt[3]); add('fdi.real.ytd_yoy', g === null ? null : sign(mt[2]) * g); }
  mt = t.match(/[Tt]ổng vốn đầu tư nước ngoài đăng ký vào Việt Nam[^]{0,400}?đạt ([\d.,]+) tỷ USD,? (tăng|giảm) ([\d.,]+)%/);
  if (mt) { add('fdi.reg.ytd', viNum(mt[1])); const g = viNum(mt[3]); add('fdi.reg.ytd_yoy', g === null ? null : sign(mt[2]) * g); }
  mt = t.match(/Hoa Kỳ là thị trường xuất khẩu lớn nhất[^.]{0,80}?đạt ([\d.,]+) tỷ USD/);
  if (mt) add('mkt.xk_us.ytd', viNum(mt[1]));
  mt = t.match(/Trung Quốc là thị trường nhập khẩu lớn nhất[^.]{0,80}?đạt ([\d.,]+) tỷ USD/);
  if (mt) add('mkt.nk_cn.ytd', viNum(mt[1]));
  mt = t.match(/có (?:gần |hơn |khoảng )?([\d.,]+) nghìn doanh nghiệp (?:đăng ký )?thành lập mới/);
  if (mt) add('dn.new.m', viNum(mt[1]));
  return out;
}

// HTML → chữ (bỏ script/style/thẻ, giải mã vài thực thể thường gặp).
export function htmlText(html: string): string {
  return String(html || '')
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#8211;/g, '-').replace(/&#8230;/g, '...')
    .replace(/\s+/g, ' ');
}

// Danh sách file biểu tháng từ WordPress REST (media). Mỗi mục: { url, date, post, y, m }.
// Bỏ bản tiếng Anh nhận ra qua tiêu đề (title.rendered của WordPress).
export function pickFiles(media: { source_url?: string; date?: string; post?: number; title?: { rendered?: string } | string }[], since = '2023-12-01'): { url: string; date: string; post: number; y: number; m: number }[] {
  const seen = new Set<string>();
  const out: { url: string; date: string; post: number; y: number; m: number }[] = [];
  for (const it of media || []) {
    const url = String(it && it.source_url || '');
    const per = filePeriod(url);
    if (!per || seen.has(url)) continue;
    const t = it.title;
    if (englishTitle(typeof t === 'string' ? t : (t && t.rendered) || '')) continue;
    if (ym(per.y, per.m) < since) continue;
    seen.add(url);
    out.push({ url, date: String(it.date || ''), post: Number(it.post) || 0, y: per.y, m: per.m });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
