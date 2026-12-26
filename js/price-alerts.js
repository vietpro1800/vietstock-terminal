// Cảnh báo theo mức giá (như cảnh báo giá của TradingView), hàm thuần — không DOM, không mạng.
// Mỗi cảnh báo: { id, symbol, op, value, note, created, firedAt, firedPrice, until?, line? }. Kích hoạt một lần rồi dừng (bật lại được).
// line (không bắt buộc): { t1, p1, t2, p2 } (ms, giá): cảnh báo theo đường xu hướng vẽ trên biểu đồ, mức = giá của đường tại lúc kiểm tra.
// until (ms, không bắt buộc): quá thời điểm này cảnh báo hết hạn, không báo nữa (đặt ở tab Cảnh báo, ô "Hết hạn").
// Giá theo nghìn đồng như bảng giá; kiểm tra trên từng tin giá realtime (trang Cảnh báo đang mở).
window.VST = window.VST || {};

VST.priceAlerts = (function () {
  const MAX = 50;
  const SYMBOL_RE = /^[A-Z0-9]{2,10}$/;
  // pct: theo % thay đổi so với tham chiếu trong phiên (value là số %, dương).
  const OPS = [
    { id: 'gte', label: 'Giá ≥', unit: 'price' },
    { id: 'lte', label: 'Giá ≤', unit: 'price' },
    { id: 'up', label: 'Giá cắt lên', unit: 'price' },
    { id: 'down', label: 'Giá cắt xuống', unit: 'price' },
    { id: 'pctUp', label: 'Tăng từ (%)', unit: 'pct' },
    { id: 'pctDown', label: 'Giảm từ (%)', unit: 'pct' },
  ];
  const BY_ID = {};
  OPS.forEach((o) => { BY_ID[o.id] = o; });

  function clean(a) {
    if (!a || typeof a !== 'object') return null;
    const symbol = String(a.symbol || '').trim().toUpperCase();
    const value = Number(a.value);
    if (!SYMBOL_RE.test(symbol) || !BY_ID[a.op] || !(value > 0) || !Number.isFinite(value)) return null;
    return Object.assign({
      id: String(a.id || symbol + '-' + a.op + '-' + value + '-' + (a.created || 0)).slice(0, 80),
      symbol: symbol, op: a.op, value: value,
      note: String(a.note || '').slice(0, 120),
      created: Number(a.created) || 0,
      firedAt: Number(a.firedAt) || 0,
      firedPrice: Number(a.firedPrice) || 0,
    }, a.until > 0 && Number.isFinite(+a.until) ? { until: +a.until } : {}, cleanLine(a.line, a.op) ? { line: cleanLine(a.line, a.op) } : {});
  }
  function cleanLine(l, op) {
    if (!l || typeof l !== 'object' || !BY_ID[op] || BY_ID[op].unit !== 'price') return null;
    const t1 = Number(l.t1), p1 = Number(l.p1), t2 = Number(l.t2), p2 = Number(l.p2);
    if (![t1, p1, t2, p2].every(Number.isFinite) || !(p1 > 0) || !(p2 > 0) || t1 === t2) return null;
    return { t1: t1, p1: p1, t2: t2, p2: p2 };
  }
  // Mức giá của cảnh báo tại thời điểm now (ms): cảnh báo theo đường xu hướng thì kéo dài đường tới now; còn lại là value. Hàm thuần.
  function levelAt(a, now) {
    const l = a && a.line;
    if (!l) return a ? a.value : NaN;
    const t = now == null ? Date.now() : now;
    const v = l.p1 + (l.p2 - l.p1) * (t - l.t1) / (l.t2 - l.t1);
    return v > 0 ? v : NaN;
  }
  // Lựa chọn ô "Hết hạn" dùng chung các hộp đặt cảnh báo: [giá trị (số phiên cho untilAfter, '' = không hạn), nhãn].
  const UNTILS = [['', 'Không hết hạn'], ['1', 'Hết phiên hôm nay'], ['5', 'Sau 1 tuần'], ['10', 'Sau 2 tuần'], ['21', 'Sau 1 tháng']];
  // Ngày dd/mm (giờ VN) của hạn, cho dòng mô tả.
  function untilText(a) { if (!a || !(a.until > 0)) return ''; const d = new Date(a.until + 7 * 3600000); return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0'); }
  function untilSelect(cls) { return '<select class="' + (cls || '') + '" aria-label="Hết hạn">' + UNTILS.map((u) => '<option value="' + u[0] + '">' + u[1] + '</option>').join('') + '</select>'; }
  function expired(a, now) { return !!(a && a.until > 0 && (now == null ? Date.now() : now) > a.until); }
  // Hạn sau n phiên (n = 1: hết phiên hôm nay, hoặc phiên kế nếu hôm nay là cuối tuần): 23:59:59 giờ VN của ngày thứ n
  // (bỏ thứ Bảy, Chủ nhật; không biết ngày lễ). → ms. Hàm thuần.
  function untilAfter(n, now) {
    let d = Math.floor(((now == null ? Date.now() : now) + 7 * 3600000) / 86400000), left = Math.max(1, Math.round(n) || 1);
    for (;;) { const wd = new Date(d * 86400000).getUTCDay(); if (wd !== 0 && wd !== 6 && --left === 0) break; d++; }
    return (d + 1) * 86400000 - 7 * 3600000 - 1000;
  }

  function normalize(list) {
    const seen = {};
    return (Array.isArray(list) ? list : []).map(clean).filter(function (a) {
      if (!a || seen[a.id]) return false;
      seen[a.id] = true;
      return true;
    }).slice(0, MAX);
  }

  // prev: giá khớp trước đó của mã (null nếu chưa có); q: { price, pct }. Cảnh báo đã kích hoạt thì không báo nữa.
  function check(a, prev, q, now) {
    if (!a || a.firedAt || !q || !(q.price > 0) || expired(a, now)) return false;
    const p = q.price, v = BY_ID[a.op] && BY_ID[a.op].unit === 'price' ? levelAt(a, now) : a.value;
    if (!Number.isFinite(v)) return false;
    switch (a.op) {
      case 'gte': return p >= v;
      case 'lte': return p <= v;
      case 'up': return prev > 0 && prev < v && p >= v;
      case 'down': return prev > 0 && prev > v && p <= v;
      case 'pctUp': return Number.isFinite(q.pct) && q.pct >= v;
      case 'pctDown': return Number.isFinite(q.pct) && q.pct <= -v;
      default: return false;
    }
  }

  // Giá dưới 1 (coin như SHIB, tỷ giá) giữ đủ chữ số có nghĩa thay vì làm tròn về 0,00.
  function fmt(v, d) {
    if (d === 2 && v > 0 && v < 1) return v.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumSignificantDigits: 4 });
    return v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function describe(a) {
    const o = BY_ID[a.op];
    if (!o) return '';
    if (a.line) return a.symbol + ' ' + o.label + ' đường xu hướng (hiện ' + fmt(levelAt(a) || a.value, 2) + ')';
    return a.symbol + ' ' + o.label.replace(' (%)', '') + ' ' + (o.unit === 'pct' ? fmt(a.value, 2) + '%' : fmt(a.value, 2));
  }

  // Cổ phiếu VN tính giá theo nghìn đồng. Gõ theo đồng (25400 khi giá đang 25,4) thì cảnh báo không bao giờ báo.
  // Mức giá gấp từ 200 lần giá hiện tại mà chia 1.000 lại gần giá hiện tại (1/3 đến 3 lần) → hiểu là đồng, trả về mức theo nghìn đồng; còn lại null.
  function inThousands(a, price) {
    if (!a || !BY_ID[a.op] || BY_ID[a.op].unit !== 'price' || !(price > 0) || !(a.value > 0)) return null;
    const k = a.value / 1000 / price;
    return a.value / price >= 200 && k >= 1 / 3 && k <= 3 ? Math.round(a.value) / 1000 : null;
  }

  // Tài sản giá USD (Forex, coin, cổ phiếu Mỹ): gõ dấu chấm thập phân kiểu tiếng Anh ("1.085" khi EUR/USD 1,08) bị đọc thành 1085.
  // Chữ gõ chỉ có một dấu chấm, không có dấu phẩy, và mức đọc ra gấp ~1000 lần giá → số đúng (1.085 → 1,085); không thì null.
  function dotDecimal(a, raw, price) {
    const t = String(raw == null ? '' : raw).trim();
    if (!/^\d+\.\d+$/.test(t) || inThousands(a, price) == null) return null;
    return parseFloat(t);
  }

  // Ngược lại, cho ô đọc số kiểu tiếng Anh (Thị Trường Mỹ: "1.700" → 1,7): mã giá quanh 1.700 USD thì đó là dấu chấm nghìn → 1700.
  function dotThousands(a, raw, price) {
    const t = String(raw == null ? '' : raw).trim();
    if (!a || !BY_ID[a.op] || BY_ID[a.op].unit !== 'price' || !(price > 0) || !/^[1-9]\d{0,2}\.\d{3}$/.test(t)) return null;
    const v = Number(t.replace('.', '')), k = v / price;
    return a.value / price <= 1 / 200 && k >= 1 / 3 && k <= 3 ? v : null;
  }

  // Số gõ kiểu Việt cho ô mức giá: "1.250" (VN-Index) → 1250, "1.250,5" → 1250,5, "25,4" → 25,4, "25.4" → 25,4, "0.125" → 0,125.
  // Trả về chuỗi số (PA.clean đọc tiếp); chữ không phải số giữ nguyên để clean báo lỗi.
  function parseVn(raw) {
    const t = String(raw == null ? '' : raw).trim().replace(/\s/g, '');
    if (t.indexOf(',') >= 0) return t.replace(/\./g, '').replace(',', '.');
    if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) return t.replace(/\./g, '');
    return t;
  }

  // Cổ phiếu VN: như inThousands; ngoài ra mức từ 1.000 trở lên chắc chắn là gõ theo đồng (không cổ phiếu nào giá 1.000 nghìn),
  // kể cả khi chưa có giá hay mức cách xa giá ("25.400" khi giá 118,8 → 25,4).
  function stockValue(a, price) {
    const k = inThousands(a, price);
    if (k != null) return k;
    return a && BY_ID[a.op] && BY_ID[a.op].unit === 'price' && a.value >= 1000 ? Math.round(a.value) / 1000 : null;
  }

  return { OPS: OPS, MAX: MAX, clean: clean, normalize: normalize, check: check, levelAt: levelAt, expired: expired, untilAfter: untilAfter, UNTILS: UNTILS, untilText: untilText, untilSelect: untilSelect, describe: describe, inThousands: inThousands, dotDecimal: dotDecimal, dotThousands: dotThousands, parseVn: parseVn, stockValue: stockValue, op: (id) => BY_ID[id] || null };
})();

if (typeof module !== 'undefined') module.exports = VST.priceAlerts;
