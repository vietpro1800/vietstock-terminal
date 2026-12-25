// Nhật ký lệnh (journal.html) — phần tính toán thuần (VST.journal): không đụng DOM, không gọi mạng, chạy được trong Node.
// Sổ là danh sách "dòng" (fill) người dùng tự ghi; vị thế và lãi lỗ luôn dựng lại từ các dòng (build), không lưu kết quả.
//   dòng = { id, sym, side, date 'YYYY-MM-DD', at (thứ tự ghi), price, qty, fee, setup, reason, stop, target, mood, exit, note }
//   side: B mua, S bán, M dời cắt lỗ / chốt lời, D cổ tức tiền (price = nghìn đồng mỗi cổ phiếu), X cổ phiếu thưởng / chia tách (qty = số cổ phiếu nhận thêm).
// Giá cổ phiếu, chứng quyền tính theo nghìn đồng; hợp đồng tương lai theo điểm; tiền theo đồng.
// Phí, thuế dùng chung công thức với backtest của web (VST.backtest.buyCost / sellProceeds), giá vốn bình quân gia quyền.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const bt = VST.backtest;

  const KEY = 'vst.journal.v1', BAK_KEY = 'vst.journal.bak.v1';
  const APP = 'thaochi-nhat-ky-lenh';
  const MAX_FILLS = 4000, MAX_TEXT = 600, MAX_SETUPS = 40;
  const DIV_TAX = 0.05; // thuế thu nhập từ cổ tức tiền mặt

  const SIDES = { B: 'Mua', S: 'Bán', M: 'Dời mức', D: 'Cổ tức tiền', X: 'Cổ phiếu thưởng' };
  const MOODS = [
    { id: 'calm', label: 'Bình tĩnh' }, { id: 'sure', label: 'Tự tin' }, { id: 'fomo', label: 'Sợ lỡ sóng' },
    { id: 'fear', label: 'Lo sợ' }, { id: 'greedy', label: 'Tham' }, { id: 'revenge', label: 'Muốn gỡ' }, { id: 'tired', label: 'Mệt, vội' },
  ];
  const EXITS = [
    { id: 'stop', label: 'Chạm cắt lỗ' }, { id: 'target', label: 'Đạt chốt lời' }, { id: 'trail', label: 'Thủng mức giữ lãi' },
    { id: 'signal', label: 'Chiến lược báo bán' }, { id: 'time', label: 'Giữ lâu không chạy' }, { id: 'market', label: 'Thị trường chung xấu' },
    { id: 'fear', label: 'Sợ, bán theo cảm xúc' }, { id: 'swap', label: 'Đổi sang mã khác' }, { id: 'cash', label: 'Cần tiền' }, { id: 'other', label: 'Lý do khác' },
  ];
  const SETUPS = ['Vượt đỉnh', 'Mua khi điều chỉnh về hỗ trợ', 'Theo xu hướng', 'Bắt đáy', 'Mẫu hình giá', 'Theo tin tức', 'Định giá rẻ', 'Lướt sóng ngắn', 'Người khác giới thiệu'];
  const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

  // Ngưỡng của các quy tắc nhận lỗi (hiện nguyên văn trên trang).
  const RULES = {
    minBase: 10,      // ít hơn chừng này lệnh xét được thì không kết luận
    often: 0.3,       // từ 30% số lệnh xét được (và ≥ 3 lần) → "hay gặp"
    stopSlip: 0.01,   // bán thấp hơn cắt lỗ quá 1% giá
    freshSess: 3,     // chưa quá 3 phiên: hàng chưa về, không tính lỗi cắt lỗ trễ
    holdTimes: 1.5,   // giữ lệnh lỗ lâu gấp 1,5 lần lệnh lãi
    chaseRun: 0.1, chaseMa: 0.12, // giá mua đã tăng ≥ 10% sau 5 phiên, hoặc cao hơn MA20 ≥ 12%
    afterSess: 10, afterRise: 0.08, // sau khi bán lãi, trong 10 phiên giá đóng cửa lên thêm ≥ 8%
    gaveBack: 0.07,   // từng lãi ≥ 7% rồi thành lỗ
    avgDown: 0.03,    // mua thêm khi giá dưới giá vốn ≥ 3%
    revengeSess: 2, revengeSize: 1.3, // mở lệnh trong 2 phiên sau một lệnh lỗ, giá trị ≥ 1,3 lần mức thường dùng
    riskPct: 0.02, sizePct: 0.3,  // rủi ro quá 2% vốn hoặc một mã quá 30% vốn
  };

  // ---------- Đọc chữ người dùng gõ ----------
  function plain(s) {
    return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  }
  // Số kiểu Việt hoặc quốc tế: "25.400", "25,4", "1.250,5", "1,250.5", "10 000".
  function parseNum(s) {
    if (typeof s === 'number') return isFinite(s) ? s : null;
    let t = String(s == null ? '' : s).replace(/[\s\u00a0₫đ%]/gi, '');
    if (!t || !/^[-+]?[\d.,]+$/.test(t)) return null;
    const dot = t.lastIndexOf('.'), com = t.lastIndexOf(',');
    if (dot >= 0 && com >= 0) {
      const dec = dot > com ? '.' : ',';
      t = t.split(dec === '.' ? ',' : '.').join('');
      if (dec === ',') t = t.replace(',', '.');
      if ((t.match(/\./g) || []).length > 1) return null;
    } else if (dot >= 0 || com >= 0) {
      const c = dot >= 0 ? '.' : ',';
      const re = c === '.' ? /^[-+]?[1-9]\d{0,2}(\.\d{3})+$/ : /^[-+]?[1-9]\d{0,2}(,\d{3})+$/;
      if (re.test(t)) t = t.split(c).join('');
      else if (t.split(c).length > 2) return null;
      else t = t.replace(',', '.');
    }
    const n = Number(t);
    return isFinite(n) ? n : null;
  }
  // Giá cổ phiếu: gõ 25,4 hoặc 25.400 đều là 25,4 nghìn đồng (từ 500 trở lên hiểu là đồng; chứng quyền giá nhỏ nên từ 30 trở lên). Phái sinh: điểm, giữ nguyên.
  function parsePrice(s, o) {
    const n = parseNum(s);
    if (n == null || !(n > 0)) return null;
    if (o && o.deriv) return n;
    const v = (o && o.dong) || n >= (o && o.cw ? 30 : 500) ? n / 1000 : n;
    return Math.round(v * 1e6) / 1e6;
  }
  // Chữ điền lại vào ô giá: đọc lại bằng parsePrice phải ra đúng số cũ.
  function priceText(p, sym) {
    if (p == null) return '';
    const k = kindOf(sym || ''), dong = k !== 'deriv' && p >= (k === 'cw' ? 30 : 500);
    return (dong ? p * 1000 : p).toLocaleString('vi-VN', { maximumFractionDigits: 6, useGrouping: dong });
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(y, m, d) {
    y = +y; m = +m; d = +d;
    if (y < 100) y += 2000;
    const t = new Date(Date.UTC(y, m - 1, d));
    if (!(y >= 1990 && y <= 2200) || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
    return y + '-' + pad(m) + '-' + pad(d);
  }
  function parseDate(s) {
    const t = String(s == null ? '' : s).trim();
    let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t);
    if (m) return iso(m[1], m[2], m[3]);
    m = /^(?:\d{1,2}:\d{2}(?::\d{2})?\s+)?(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/.exec(t);
    if (m) return iso(m[3], m[2], m[1]);
    if (/^\d{5}(\.\d+)?$/.test(t) && +t > 32874 && +t < 73050) return new Date(Date.UTC(1899, 11, 30) + Math.floor(+t) * 86400000).toISOString().slice(0, 10); // số ngày của Excel
    return null;
  }
  function dayMs(d) { return Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)); }
  function dayOf(ms) { return new Date(ms + 7 * 3600000).toISOString().slice(0, 10); } // ngày giờ VN
  function fmtDay(d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : ''; }

  // ---------- Lịch phiên ----------
  function isTradingDay(d) {
    const w = new Date(dayMs(d)).getUTCDay();
    if (!w || w === 6) return false;
    return VST.marketClock && VST.marketClock.isTradingDay ? VST.marketClock.isTradingDay(dayMs(d)) : true;
  }
  const sessCache = { from: null, to: null, cum: [] };
  // Số phiên giao dịch sau ngày a tới hết ngày b (a = b → 0).
  function sessions(a, b) {
    if (!a || !b || b <= a) return 0;
    const c = sessCache;
    if (c.from == null || a < c.from || b > c.to) {
      const lo = dayMs(c.from == null || a < c.from ? a : c.from), hi = dayMs(c.to == null || b > c.to ? b : c.to) + 40 * 86400000;
      c.cum = [];
      let n = 0;
      for (let t = lo; t <= hi; t += 86400000) { if (isTradingDay(new Date(t).toISOString().slice(0, 10))) n++; c.cum.push(n); }
      c.from = new Date(lo).toISOString().slice(0, 10);
      c.to = new Date(hi).toISOString().slice(0, 10);
    }
    const base = dayMs(c.from);
    return c.cum[(dayMs(b) - base) / 86400000] - c.cum[(dayMs(a) - base) / 86400000];
  }

  // ---------- Dọn dữ liệu ----------
  const SYM_RE = /^[A-Z][A-Z0-9]{2,11}$/;
  function text(v, max) { return String(v == null ? '' : v).replace(/\r/g, '').trim().slice(0, max || MAX_TEXT); }
  function pos(v) { const n = typeof v === 'number' ? v : parseNum(v); return n != null && n > 0 && isFinite(n) ? n : null; }
  const has = function (list, id) { return list.some(function (x) { return x.id === id; }); };
  let seq = 0;
  function newId() { return Date.now().toString(36) + (seq++ % 1296).toString(36) + Math.random().toString(36).slice(2, 7); }

  // Một dòng hợp lệ hoặc null. Không báo lỗi (dùng khi đọc lại dữ liệu đã lưu / khôi phục).
  function cleanFill(f) {
    if (!f || typeof f !== 'object') return null;
    const side = SIDES[f.side] ? f.side : null, sym = String(f.sym || '').trim().toUpperCase(), date = parseDate(f.date);
    if (!side || !SYM_RE.test(sym) || !date) return null;
    const out = { id: /^[\w-]{1,40}$/.test(f.id || '') ? f.id : newId(), sym: sym, side: side, date: date, at: isFinite(f.at) && f.at > 0 ? +f.at : 0 };
    const price = pos(f.price), qty = pos(f.qty);
    if (side === 'B' || side === 'S') { if (!price || !qty) return null; out.price = price; out.qty = Math.round(qty); if (!out.qty) return null; }
    if (side === 'D') { if (!price) return null; out.price = price; }
    if (side === 'X') { if (!qty || !Math.round(qty)) return null; out.qty = Math.round(qty); }
    if (side === 'B' || side === 'S') { const fee = typeof f.fee === 'number' ? f.fee : f.fee ? parseNum(f.fee) : null; if (fee != null && fee >= 0) out.fee = Math.round(fee); }
    if (side !== 'D' && side !== 'X') {
      if (pos(f.stop)) out.stop = pos(f.stop);
      if (pos(f.target)) out.target = pos(f.target);
    }
    if (side === 'M' && !out.stop && !out.target) return null;
    if (text(f.setup, 60)) out.setup = text(f.setup, 60);
    if (text(f.reason)) out.reason = text(f.reason);
    if (has(MOODS, f.mood)) out.mood = f.mood;
    if (has(EXITS, f.exit)) out.exit = f.exit;
    if (text(f.note)) out.note = text(f.note);
    return out;
  }
  const DEF_SET = { buyFee: 0.15, sellFee: 0.15, sellTax: 0.1, capital: 0 }; // phí, thuế theo %
  function cleanSettings(s) {
    const out = Object.assign({}, DEF_SET);
    ['buyFee', 'sellFee', 'sellTax'].forEach(function (k) { const v = s && s[k] != null && s[k] !== '' ? parseNum(s[k]) : null; if (v != null && v >= 0 && v <= 5) out[k] = v; });
    const c = s && s.capital ? parseNum(s.capital) : null;
    if (c > 0) out.capital = Math.round(c);
    const lm = s && s.lossMonth != null && s.lossMonth !== '' ? parseNum(s.lossMonth) : null; // giới hạn lỗ mỗi tháng, % vốn (0 = không đặt)
    if (lm > 0 && lm <= 50) out.lossMonth = lm;
    if (s && s.backupAt > 0) { out.backupAt = +s.backupAt; out.backupN = Math.max(0, +s.backupN || 0); }
    return out;
  }
  // Ghi chú phiên (tab "Ghi chú" của trang): { 'YYYY-MM-DD': chữ }, tối đa MAX_DAYS ngày gần nhất, mỗi ngày DAY_LEN ký tự, giữ xuống dòng.
  const MAX_DAYS = 400, DAY_LEN = 2000;
  function cleanDays(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.keys(raw).filter(function (k) { return /^\d{4}-\d{2}-\d{2}$/.test(k); }).sort().reverse().forEach(function (k) {
      const t = String(raw[k] == null ? '' : raw[k]).replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, DAY_LEN);
      if (t && Object.keys(out).length < MAX_DAYS) out[k] = t;
    });
    return out;
  }
  // Đặt / xóa (chữ rỗng) ghi chú của một ngày → state mới. Hàm thuần.
  function setDay(state, date, txt) {
    const d = Object.assign({}, state && state.days);
    d[date] = txt;
    return Object.assign({}, state, { days: cleanDays(d) });
  }
  function clean(raw) {
    const seen = {}, fills = [];
    (raw && Array.isArray(raw.fills) ? raw.fills : []).forEach(function (f) {
      const c = cleanFill(f);
      if (!c || fills.length >= MAX_FILLS) return;
      if (seen[c.id]) c.id = newId();
      seen[c.id] = 1;
      fills.push(c);
    });
    const setups = [];
    (raw && Array.isArray(raw.setups) ? raw.setups : []).forEach(function (s) { s = text(s, 60); if (s && setups.indexOf(s) < 0 && setups.length < MAX_SETUPS) setups.push(s); });
    return { v: 1, fills: fills, setups: setups, settings: cleanSettings(raw && raw.settings), days: cleanDays(raw && raw.days) };
  }
  // Tên chiến lược gợi ý: của người dùng (gần dùng trước) rồi tới danh sách mẫu.
  function setupList(state) {
    const out = [];
    const add = function (s) { if (s && !out.some(function (x) { return plain(x) === plain(s); })) out.push(s); };
    state.fills.slice().sort(function (a, b) { return b.at - a.at; }).forEach(function (f) { if (f.side === 'B' || f.side === 'S') add(f.setup); });
    (state.setups || []).forEach(add);
    SETUPS.forEach(add);
    return out.slice(0, 60);
  }

  // ---------- Loại mã, phí ----------
  function kindOf(sym) {
    if (/^(VN30F|V?41I1|VN100F)/.test(sym)) return 'deriv';
    if (/^C[A-Z]{3}\d{4}$/.test(sym)) return 'cw';
    return 'stock';
  }
  function sectorOf(sym) {
    const k = kindOf(sym);
    if (k === 'deriv') return 'Phái sinh';
    if (k === 'cw') return 'Chứng quyền';
    const i = VST.universe && VST.universe.info && VST.universe.info[sym];
    return i ? i.sector : 'Khác';
  }
  function costsOf(sym, settings) {
    const s = settings || DEF_SET;
    if (kindOf(sym) === 'deriv') {
      const d = (VST.config && VST.config.derivatives) || null;
      const c = d && d.contracts && d.contracts.length ? bt.costsFor(d.contracts[0].symbol, d) : null;
      if (c) return Object.assign({}, bt.DEFAULT_COSTS, c);
    }
    return Object.assign({}, bt.DEFAULT_COSTS, { buyFee: s.buyFee / 100, sellFee: s.sellFee / 100, sellTax: s.sellTax / 100 });
  }
  // Phí + thuế của một lượt khớp (đồng).
  function chargeOf(side, price, qty, costs) {
    if (side === 'B') return { fee: bt.buyCost(price, qty, costs).fee, tax: 0 };
    const p = bt.sellProceeds(price, qty, costs);
    return { fee: p.fee, tax: p.tax };
  }

  // ---------- Kiểm tra một dòng trước khi ghi ----------
  // raw: chữ từ ô nhập. Trả { fill, errors: { ô: câu }, warns: [câu] }.
  function check(raw, state, today) {
    const e = {}, w = [];
    const side = SIDES[raw.side] ? raw.side : 'B';
    const sym = String(raw.sym || '').trim().toUpperCase();
    const k = kindOf(sym), deriv = k === 'deriv';
    if (!sym) e.sym = 'Nhập mã.';
    else if (!SYM_RE.test(sym)) e.sym = 'Mã không hợp lệ.';
    const date = parseDate(raw.date);
    if (!date) e.date = 'Nhập ngày.';
    else if (today && date > today) e.date = 'Ngày này chưa tới.';
    const f = { id: raw.id || newId(), sym: sym, side: side, date: date, at: raw.at || Date.now() };
    const needPrice = side === 'B' || side === 'S' || side === 'D', needQty = side === 'B' || side === 'S' || side === 'X';
    if (needPrice) { f.price = parsePrice(raw.price, { deriv: deriv, cw: k === 'cw', dong: side === 'D' }); if (!f.price) e.price = side === 'D' ? 'Nhập số đồng mỗi cổ phiếu.' : 'Nhập giá khớp.'; }
    if (needQty) { f.qty = Math.round(parseNum(raw.qty) || 0); if (!(f.qty > 0)) e.qty = 'Nhập số lượng.'; }
    const lv = function (k2, name) {
      if (raw[k2] == null || String(raw[k2]).trim() === '') return null;
      const v = parsePrice(raw[k2], { deriv: deriv, cw: k === 'cw' });
      if (!v) e[k2] = name + ' không đọc được.';
      return v;
    };
    if (side === 'B' || side === 'S' || side === 'M') { f.stop = lv('stop', 'Giá cắt lỗ'); f.target = lv('target', 'Giá chốt lời'); }
    if (side === 'M' && !e.stop && !e.target && !f.stop && !f.target) e.stop = 'Nhập mức cắt lỗ hoặc chốt lời mới.';
    if ((side === 'B' || side === 'S') && raw.fee != null && String(raw.fee).trim() !== '') {
      const fee = parseNum(raw.fee);
      if (fee == null || fee < 0) e.fee = 'Phí không đọc được.'; else f.fee = fee;
    }
    ['setup', 'reason', 'mood', 'exit', 'note'].forEach(function (x) { f[x] = raw[x]; });
    if (Object.keys(e).length) return { fill: null, errors: e, warns: w };

    const others = state.fills.filter(function (x) { return x.id !== f.id; });
    const before = build(others.filter(function (x) { return x.sym === sym; }), state.settings, { until: date, same: f });
    const held = before.open.filter(function (p) { return p.sym === sym; })[0];
    if (!deriv) {
      if (side === 'S' && (!held || held.qty < f.qty)) e.qty = held ? 'Đến ngày này trong sổ chỉ còn ' + held.qty.toLocaleString('vi-VN') + ' ' + sym + '.' : 'Đến ngày này trong sổ chưa có ' + sym + '. Hãy ghi lệnh mua trước.';
      if ((side === 'D' || side === 'X' || side === 'M') && !held) e.sym = 'Đến ngày này trong sổ không giữ ' + sym + '.';
    } else if (side !== 'B' && side !== 'S' && !held) e.sym = 'Đến ngày này trong sổ không giữ ' + sym + '.';
    if (Object.keys(e).length) return { fill: null, errors: e, warns: w };
    if (k === 'stock' && VST.universe && VST.universe.info && !VST.universe.info[sym]) w.push(sym + ' không có trong danh sách cổ phiếu Việt Nam, xem lại nếu gõ nhầm.');
    if ((side === 'B' || side === 'S') && !isTradingDay(date)) w.push('Ngày ' + fmtDay(date) + ' sàn nghỉ, xem lại ngày khớp.');
    if (side === 'S' && held && !deriv && held.settled < f.qty) w.push('Có cổ phiếu chưa đủ T+2 vào ngày ' + fmtDay(date) + ', xem lại ngày mua hoặc ngày bán.');
    const opening = side === 'B' ? 1 : deriv && side === 'S' ? -1 : 0;
    if (opening && !(deriv && held && held.side !== opening)) {
      if (f.stop && opening * (f.price - f.stop) <= 0) w.push('Cắt lỗ đang ' + (opening > 0 ? 'cao' : 'thấp') + ' hơn giá vào, nên lệnh này không tính được bội số R.');
      if (f.target && opening * (f.target - f.price) <= 0) w.push('Chốt lời đang ' + (opening > 0 ? 'thấp' : 'cao') + ' hơn giá vào.');
    }
    return { fill: cleanFill(f), errors: e, warns: w };
  }

  // ---------- Dựng vị thế ----------
  const RANK = { X: 0, D: 1, M: 2, S: 3, B: 4 };
  // Thứ tự trong ngày: quyền trước, bán trước mua (cổ phiếu mua hôm nay chưa bán được); phái sinh theo thứ tự ghi.
  function ordered(fills) {
    return fills.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.sym === b.sym && kindOf(a.sym) !== 'deriv' && RANK[a.side] !== RANK[b.side]) return RANK[a.side] - RANK[b.side];
      return a.at - b.at || (a.id < b.id ? -1 : 1);
    });
  }
  // → { trades: vị thế đã đóng hết, open: đang nắm, events: lãi lỗ chốt từng lần bán / cổ tức, issues: dòng không khớp được }
  // o.until: chỉ tính các dòng tới ngày đó (o.same: dòng đang sửa, cùng ngày thì chỉ tính các dòng đứng trước nó).
  function build(fills, settings, o) {
    const book = {}, trades = [], events = [], issues = [];
    let list = ordered(fills);
    if (o && o.until) {
      const probe = o.same;
      list = ordered(list.concat(probe)).filter(function (f) { return f.date <= o.until; });
      const i = list.indexOf(probe);
      if (i >= 0) list = list.slice(0, i);
    }
    const begin = function (f, side, costs) {
      return { id: f.id, sym: f.sym, side: side, costs: costs, openDate: f.date, at: f.at, firstPrice: f.price, setup: f.setup || '', reason: f.reason || '', mood: f.mood || '',
        qty: 0, cost: 0, feeIn: 0, inQty: 0, inVal: 0, outQty: 0, outVal: 0, fees: 0, tax: 0, div: 0, realized: 0, risk: 0, maxCost: 0,
        stop0: f.stop || null, target0: f.target || null, stop: f.stop || null, target: f.target || null, adds: [], lots: [], loosened: 0, exits: [], bonus: 0, fills: [], notes: [] };
    };
    const enter = function (p, f, qty, charge) {
      const c = p.costs, val = f.price * c.unit * qty;
      if (p.qty) p.adds.push({ date: f.date, price: f.price, avg: p.cost / p.qty / c.unit, qty: qty });
      const st = f.stop || p.stop;
      if (p.stop0 && st && p.side * (f.price - st) > 0) p.risk += Math.abs(f.price - st) * c.unit * qty;
      if (f.stop) p.stop = f.stop;
      if (f.target) p.target = f.target;
      if (!p.setup && f.setup) p.setup = f.setup;
      p.qty += qty; p.cost += val; p.inQty += qty; p.inVal += val; p.feeIn += charge; p.fees += charge;
      p.maxCost = Math.max(p.maxCost, p.cost);
      p.lots.push({ date: f.date, qty: qty });
    };
    const leave = function (p, f, qty, fee, tax) {
      const c = p.costs, val = f.price * c.unit * qty, part = qty / p.qty;
      const costPart = p.cost * part, feePart = p.feeIn * part;
      const pnl = p.side * (val - costPart) - feePart - fee - tax;
      p.cost -= costPart; p.feeIn -= feePart; p.qty -= qty; p.outQty += qty; p.outVal += val; p.fees += fee; p.tax += tax; p.realized += pnl;
      p.exits.push({ date: f.date, price: f.price, qty: qty, exit: f.exit || '', mood: f.mood || '', stop: p.stop, target: p.target });
      let left = qty;
      p.lots.forEach(function (l) { const x = Math.min(l.qty, left); l.qty -= x; left -= x; });
      p.lots = p.lots.filter(function (l) { return l.qty > 0; });
      events.push({ date: f.date, at: f.at, sym: p.sym, pnl: pnl, id: p.id });
      if (p.qty === 0) { p.closeDate = f.date; trades.push(finish(p)); delete book[p.sym]; }
    };
    const touch = function (p, f) { p.fills.push(f.id); if (f.note) p.notes.push({ date: f.date, text: f.note }); };

    // Cổ phiếu: bán nhiều hơn đang giữ mà cùng ngày có dòng mua thì tính dòng mua trước.
    const queue = list.slice();
    for (let i = 0; i < queue.length; i++) {
      const f = queue[i];
      const deriv = kindOf(f.sym) === 'deriv';
      let p = book[f.sym];
      const costs = p ? p.costs : costsOf(f.sym, settings);
      if (f.side === 'M') {
        if (!p) { issues.push({ id: f.id, text: 'Dời mức ' + f.sym + ' ngày ' + fmtDay(f.date) + ' nhưng lúc đó không giữ mã này.' }); continue; }
        if (f.stop) { if (p.stop && p.side * (f.stop - p.stop) < 0) p.loosened++; p.stop = f.stop; if (!p.stop0) p.lateStop = true; }
        if (f.target) p.target = f.target;
        touch(p, f);
        continue;
      }
      if (f.side === 'X') {
        if (!p) { issues.push({ id: f.id, text: 'Cổ phiếu thưởng ' + f.sym + ' ngày ' + fmtDay(f.date) + ' nhưng lúc đó không giữ mã này.' }); continue; }
        const r = p.qty / (p.qty + f.qty); // giá tham chiếu giảm theo tỷ lệ, các mức cũng giảm theo
        p.qty += f.qty; p.bonus += f.qty;
        ['stop', 'target'].forEach(function (k) { if (p[k]) p[k] *= r; });
        p.lots.push({ date: f.date, qty: f.qty });
        touch(p, f);
        continue;
      }
      if (f.side === 'D') {
        if (!p) { issues.push({ id: f.id, text: 'Cổ tức ' + f.sym + ' ngày ' + fmtDay(f.date) + ' nhưng lúc đó không giữ mã này.' }); continue; }
        const net = Math.round(f.price * p.costs.unit * p.qty * (1 - DIV_TAX));
        p.div += net; p.realized += net;
        events.push({ date: f.date, at: f.at, sym: f.sym, pnl: net, id: p.id, div: true });
        touch(p, f);
        continue;
      }
      const dir = f.side === 'B' ? 1 : -1;
      const ch = f.fee != null ? { fee: f.fee, tax: 0 } : chargeOf(f.side, f.price, f.qty, costs);
      if (!deriv) {
        if (dir > 0) {
          if (!p) p = book[f.sym] = begin(f, 1, costs);
          touch(p, f);
          enter(p, f, f.qty, ch.fee);
          continue;
        }
        if (!p || p.qty < f.qty) {
          const j = queue.findIndex(function (g, k) { return k > i && g.sym === f.sym && g.side === 'B' && g.date === f.date; });
          if (j > 0) { queue.splice(i, 0, queue.splice(j, 1)[0]); i--; continue; }
          issues.push({ id: f.id, text: 'Bán ' + f.qty.toLocaleString('vi-VN') + ' ' + f.sym + ' ngày ' + fmtDay(f.date) + ' nhưng trong sổ ' + (p ? 'chỉ còn ' + p.qty.toLocaleString('vi-VN') : 'chưa có cổ phiếu') + '. Dòng này chưa được tính.' });
          continue;
        }
        touch(p, f);
        leave(p, f, f.qty, ch.fee, ch.tax);
        continue;
      }
      // Phái sinh: ngược chiều thì đóng trước, phần dư mở vị thế mới.
      let left = f.qty;
      if (p && p.side !== dir) {
        const q = Math.min(left, p.qty), part = q / f.qty;
        touch(p, f);
        leave(p, f, q, Math.round(ch.fee * part), Math.round(ch.tax * part));
        left -= q;
        p = book[f.sym];
      }
      if (left > 0) {
        if (!p) p = book[f.sym] = begin(left < f.qty ? Object.assign({}, f, { id: f.id + '-2' }) : f, dir, costs);
        touch(p, f);
        enter(p, f, left, Math.round(ch.fee * left / f.qty));
      }
    }
    const last = o && o.until ? o.until : null;
    const open = Object.keys(book).map(function (s) {
      const p = book[s], u = p.costs.unit;
      return { id: p.id, sym: p.sym, side: p.side, openDate: p.openDate, at: p.at, setup: p.setup, reason: p.reason, mood: p.mood, qty: p.qty,
        avg: p.cost / p.qty / u, avgFee: (p.cost + p.side * p.feeIn) / p.qty / u, cost: p.cost, feeIn: p.feeIn, stop: p.stop, target: p.target, stop0: p.stop0,
        risk: p.risk, realized: p.realized, div: p.div, costs: p.costs, adds: p.adds, exits: p.exits, fills: p.fills, notes: p.notes, kind: kindOf(s), sector: sectorOf(s),
        settled: last ? settledQty(p, last) : null, lots: p.lots };
    }).sort(function (a, b) { return b.cost - a.cost; });
    trades.sort(function (a, b) { return a.closeDate === b.closeDate ? a.at - b.at : a.closeDate < b.closeDate ? -1 : 1; });
    return { trades: trades, open: open, events: events, issues: issues };
  }
  function settledQty(p, date) {
    const need = p.costs.settleDays || 0;
    return p.lots.reduce(function (s, l) { return s + (sessions(l.date, date) >= need ? l.qty : 0); }, 0);
  }
  function finish(p) {
    const u = p.costs.unit, last = p.exits[p.exits.length - 1];
    const base = p.maxCost * p.costs.margin;
    const pnl = Math.round(p.realized);
    // Lý do bán: của lần bán nhiều cổ phiếu nhất.
    const main = p.exits.slice().sort(function (a, b) { return b.qty - a.qty; })[0];
    const out = {
      id: p.id, sym: p.sym, side: p.side, kind: kindOf(p.sym), sector: sectorOf(p.sym), setup: p.setup, reason: p.reason, mood: p.mood,
      openDate: p.openDate, closeDate: p.closeDate, at: p.at, sess: sessions(p.openDate, p.closeDate), days: Math.round((dayMs(p.closeDate) - dayMs(p.openDate)) / 86400000),
      qty: p.inQty, avgIn: p.inVal / p.inQty / u, avgOut: p.outVal / p.outQty / u, value: p.inVal, base: base, fees: p.fees, tax: p.tax, div: p.div, bonus: p.bonus,
      pnl: pnl, pct: base ? pnl / base : 0, risk: p.risk, R: p.risk > 0 ? pnl / p.risk : null,
      stop0: p.stop0, target0: p.target0, stopEnd: last.stop, targetEnd: last.target, rr: null,
      adds: p.adds, exits: p.exits, loosened: p.loosened, exit: main.exit || last.exit, moodOut: main.mood || last.mood, firstPrice: p.firstPrice, lastPrice: last.price, fills: p.fills, notes: p.notes, unit: u,
    };
    const room = p.side * (out.avgIn - p.stop0); // tỷ lệ lời / lỗ dự kiến theo giá vào bình quân
    if (p.stop0 && p.target0 && !p.bonus && room > 0) out.rr = p.side * (p.target0 - out.avgIn) / room;
    return out;
  }
  // Vị thế đang nắm theo giá hiện tại (đã trừ phí mua còn lại và phí, thuế nếu bán hết ở giá đó).
  function mark(p, price) {
    if (!(price > 0)) return null;
    const val = price * p.costs.unit * p.qty, ch = chargeOf(p.side > 0 ? 'S' : 'B', price, p.qty, p.costs);
    const pnl = p.side * (val - p.cost) - p.feeIn - ch.fee - ch.tax;
    const base = p.cost * p.costs.margin;
    return { price: price, value: val, pnl: Math.round(pnl), pct: base ? pnl / base : 0, R: p.risk > 0 ? (pnl + p.realized) / p.risk : null,
      toStop: p.stop ? p.side * (price - p.stop) / price : null, toTarget: p.target ? p.side * (p.target - price) / price : null,
      broke: !!(p.stop && p.side * (price - p.stop) < 0) };
  }

  // ---------- Thống kê ----------
  const sum = function (a) { return a.reduce(function (s, x) { return s + x; }, 0); };
  const mean = function (a) { return a.length ? sum(a) / a.length : null; };
  function median(a) {
    if (!a.length) return null;
    const s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  // Khoảng tin cậy 95% của một tỷ lệ (Wilson).
  function wilson(k, n) {
    if (!n) return null;
    const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
    return [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)];
  }
  function stats(trades) {
    const n = trades.length;
    const win = trades.filter(function (t) { return t.pnl > 0; }), loss = trades.filter(function (t) { return t.pnl < 0; });
    const out = { n: n, wins: win.length, losses: loss.length, even: n - win.length - loss.length };
    if (!n) return out;
    const P = trades.map(function (t) { return t.pnl; }), pc = trades.map(function (t) { return t.pct; });
    const g = sum(win.map(function (t) { return t.pnl; })), l = -sum(loss.map(function (t) { return t.pnl; }));
    out.net = sum(P); out.gross = g; out.lost = l;
    out.winRate = win.length / n; out.winRange = wilson(win.length, n);
    out.avgWin = win.length ? g / win.length : null; out.avgLoss = loss.length ? l / loss.length : null;
    out.avgWinPct = mean(win.map(function (t) { return t.pct; })); out.avgLossPct = loss.length ? -mean(loss.map(function (t) { return t.pct; })) : null;
    out.payoff = win.length && loss.length ? out.avgWinPct / out.avgLossPct : null; // theo % để lệnh to nhỏ khác nhau vẫn so được
    out.needRate = out.payoff ? 1 / (1 + out.payoff) : null;
    out.expect = out.net / n; out.expectPct = mean(pc);
    out.pf = l > 0 ? g / l : g > 0 ? Infinity : null;
    const sd = n > 1 ? Math.sqrt(sum(pc.map(function (x) { return Math.pow(x - out.expectPct, 2); })) / (n - 1)) : 0;
    out.t = sd > 0 ? out.expectPct / (sd / Math.sqrt(n)) : null;
    const rs = trades.filter(function (t) { return t.R != null; }).map(function (t) { return t.R; });
    out.nR = rs.length; out.avgR = mean(rs); out.sumR = rs.length ? sum(rs) : null;
    out.holdWin = median(win.map(function (t) { return t.sess; })); out.holdLoss = median(loss.map(function (t) { return t.sess; })); out.hold = median(trades.map(function (t) { return t.sess; }));
    out.fees = sum(trades.map(function (t) { return t.fees + t.tax; }));
    out.feeShare = g > 0 ? out.fees / (g + out.fees) : null;
    out.best = trades.reduce(function (a, b) { return b.pnl > a.pnl ? b : a; }); out.worst = trades.reduce(function (a, b) { return b.pnl < a.pnl ? b : a; });
    // Chuỗi thắng / thua theo thứ tự đóng lệnh; lệnh hòa ngắt cả hai.
    let w = 0, x = 0; out.maxWin = 0; out.maxLoss = 0;
    trades.forEach(function (t) { if (t.pnl > 0) { w++; x = 0; } else if (t.pnl < 0) { x++; w = 0; } else { w = 0; x = 0; } out.maxWin = Math.max(out.maxWin, w); out.maxLoss = Math.max(out.maxLoss, x); });
    out.streak = w || -x;
    // 2 lệnh lãi nhiều nhất chiếm bao nhiêu tổng lãi ròng.
    const top = win.map(function (t) { return t.pnl; }).sort(function (a, b) { return b - a; }).slice(0, 2);
    out.top2 = out.net > 0 && win.length >= 3 ? sum(top) / out.net : null;
    return out;
  }
  // Đường lãi lỗ cộng dồn theo ngày chốt + sụt giảm lớn nhất (đồng; tỷ lệ so với vốn + lãi đã có ở đỉnh nếu có khai vốn).
  function curve(events, capital) {
    const by = {};
    events.forEach(function (e) { by[e.date] = (by[e.date] || 0) + e.pnl; });
    let c = 0, peak = 0, peakDate = null;
    const dd = { value: 0, pct: null, from: null, to: null };
    const pts = Object.keys(by).sort().map(function (d) {
      c += by[d];
      if (c >= peak) { peak = c; peakDate = d; }
      if (peak - c > dd.value) { dd.value = peak - c; dd.from = peakDate; dd.to = d; dd.pct = capital > 0 ? (peak - c) / (capital + peak) : null; }
      return { date: d, day: by[d], total: c, dd: c - peak };
    });
    return { pts: pts, dd: dd, total: c };
  }
  // Lịch lãi lỗ theo ngày: `months` tháng (tính đến tháng có lệnh chốt cuối cùng), mỗi tháng các tuần từ thứ Hai đến thứ Sáu.
  // → [{ month 'YYYY-MM', pnl, weeks: [{ days: [null | { date, pnl, n, syms }] ×5, pnl, n }] }] mới nhất trước; ngày cuối tuần dồn vào thứ Sáu trước đó.
  function calendar(events, months) {
    const by = {};
    (events || []).forEach(function (e) {
      let d = e.date; const wd = new Date(dayMs(d)).getUTCDay();
      if (wd === 0 || wd === 6) d = new Date(dayMs(d) - (wd === 6 ? 1 : 2) * 86400000).toISOString().slice(0, 10);
      const x = by[d] = by[d] || { date: d, pnl: 0, n: 0, syms: [], list: [] };
      x.pnl += e.pnl; x.n++; if (x.syms.indexOf(e.sym) < 0) x.syms.push(e.sym);
      x.list.push(e);
    });
    const keys = Object.keys(by).sort();
    if (!keys.length) return [];
    let y = +keys[keys.length - 1].slice(0, 4), m = +keys[keys.length - 1].slice(5, 7);
    const out = [];
    for (let i = 0; i < (months || 3); i++) {
      const mk = y + '-' + String(m).padStart(2, '0'), weeks = [];
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      let wk = null, total = 0;
      for (let dd = 1; dd <= last; dd++) {
        const t = Date.UTC(y, m - 1, dd), wd = new Date(t).getUTCDay();
        if (wd === 0 || wd === 6) continue;
        if (!wk || wd === 1) { wk = { days: [null, null, null, null, null], pnl: 0, n: 0 }; weeks.push(wk); }
        const date = mk + '-' + String(dd).padStart(2, '0'), x = by[date];
        wk.days[wd - 1] = x || { date: date, pnl: 0, n: 0, syms: [], list: [] };
        if (x) { wk.pnl += x.pnl; wk.n += x.n; total += x.pnl; }
      }
      out.push({ month: mk, pnl: total, weeks: weeks });
      if (--m === 0) { m = 12; y--; }
      if (mk < keys[0].slice(0, 7)) break;
    }
    return out.filter(function (x) { return x.month >= keys[0].slice(0, 7); });
  }
  // Giới hạn lỗ mỗi tháng do người dùng tự đặt (% vốn): lãi lỗ đã chốt trong tháng của ngày `day` so với giới hạn.
  // → null khi chưa khai vốn hoặc chưa đặt giới hạn; { month, pnl, limit (đồng), used (phần giới hạn đã dùng, 0..), level: 'stop' | 'warn' | '' }.
  // 'stop' khi đã lỗ bằng hoặc quá giới hạn, 'warn' khi từ 70% giới hạn.
  function monthGuard(events, settings, day) {
    const cap = settings && settings.capital, lm = settings && settings.lossMonth;
    if (!(cap > 0) || !(lm > 0)) return null;
    const month = String(day || '').slice(0, 7);
    const pnl = (events || []).reduce(function (a, e) { return e.date && e.date.slice(0, 7) === month ? a + e.pnl : a; }, 0);
    const limit = cap * lm / 100, used = pnl < 0 ? -pnl / limit : 0;
    return { month: month, pnl: pnl, limit: limit, pct: lm, used: used, level: used >= 1 ? 'stop' : used >= 0.7 ? 'warn' : '' };
  }
  function monthly(events) {
    const by = {};
    events.forEach(function (e) { const k = e.date.slice(0, 7); by[k] = by[k] || { month: k, pnl: 0, n: 0 }; by[k].pnl += e.pnl; if (!e.div) by[k].n++; });
    const keys = Object.keys(by).sort();
    if (!keys.length) return [];
    const out = [];
    let y = +keys[0].slice(0, 4), m = +keys[0].slice(5, 7);
    const end = keys[keys.length - 1];
    for (let i = 0; i < 600; i++) {
      const k = y + '-' + pad(m);
      out.push(by[k] || { month: k, pnl: 0, n: 0 });
      if (k === end) break;
      m++; if (m > 12) { m = 1; y++; }
    }
    return out;
  }
  const HOLD = [[3, 'Tới 3 phiên'], [10, '4–10 phiên'], [20, '11–20 phiên'], [60, '21–60 phiên'], [Infinity, 'Trên 60 phiên']];
  const labelOf = function (list, id) { const x = list.filter(function (y) { return y.id === id; })[0]; return x ? x.label : ''; };
  const GROUPS = {
    setup: { label: 'Chiến lược', of: function (t) { return t.setup || 'Chưa ghi'; } },
    sector: { label: 'Ngành', of: function (t) { return t.sector; } },
    weekday: { label: 'Thứ vào lệnh', of: function (t) { return WEEKDAYS[new Date(dayMs(t.openDate)).getUTCDay()]; }, order: WEEKDAYS },
    hold: { label: 'Thời gian giữ', of: function (t) { return HOLD.filter(function (h) { return t.sess <= h[0]; })[0][1]; }, order: HOLD.map(function (h) { return h[1]; }) },
    mood: { label: 'Cảm xúc khi vào', of: function (t) { return labelOf(MOODS, t.mood) || 'Chưa ghi'; } },
    exit: { label: 'Lý do bán', of: function (t) { return labelOf(EXITS, t.exit) || 'Chưa ghi'; } },
    stop: { label: 'Có đặt cắt lỗ', of: function (t) { return t.stop0 ? 'Có đặt trước' : 'Không đặt'; } },
    sym: { label: 'Mã', of: function (t) { return t.sym; } },
  };
  function groups(trades, by) {
    const g = GROUPS[by], map = {};
    trades.forEach(function (t) { const k = g.of(t); (map[k] = map[k] || []).push(t); });
    return Object.keys(map).map(function (k) { return Object.assign({ key: k, trades: map[k] }, stats(map[k])); })
      .sort(g.order ? function (a, b) { return g.order.indexOf(a.key) - g.order.indexOf(b.key); } : function (a, b) { return b.net - a.net; });
  }

  VST.journal = {
    cleanDays: cleanDays, setDay: setDay, MAX_DAYS: MAX_DAYS, DAY_LEN: DAY_LEN, WEEKDAYS: WEEKDAYS,
    KEY: KEY, BAK_KEY: BAK_KEY, APP: APP, MAX_FILLS: MAX_FILLS, SIDES: SIDES, MOODS: MOODS, EXITS: EXITS, SETUPS: SETUPS, RULES: RULES, GROUPS: GROUPS, DEF_SET: DEF_SET, DIV_TAX: DIV_TAX,
    plain: plain, parseNum: parseNum, parsePrice: parsePrice, priceText: priceText, parseDate: parseDate, dayMs: dayMs, dayOf: dayOf, fmtDay: fmtDay, isTradingDay: isTradingDay, sessions: sessions,
    newId: newId, cleanFill: cleanFill, clean: clean, cleanSettings: cleanSettings, monthGuard: monthGuard, setupList: setupList, kindOf: kindOf, sectorOf: sectorOf, costsOf: costsOf, chargeOf: chargeOf, labelOf: labelOf,
    check: check, build: build, mark: mark, stats: stats, curve: curve, monthly: monthly, calendar: calendar, groups: groups, median: median, wilson: wilson,
  };
})(typeof window !== 'undefined' ? window : globalThis);
