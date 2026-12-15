// Bộ lọc nhanh, bộ lọc đã lưu, so sánh mã và xuất CSV cho trang Xếp hạng cơ bản (hàm thuần, không DOM, không mạng).
// Dòng xếp hạng: { rank, symbol, exchange, sector, total, groups: { id: điểm 0–10 }, price (nghìn đồng), iv (đồng), pe, pb }.
(function (root) {
  'use strict';
  const VST = (root.VST = root.VST || {});

  // Tiêu chí lọc nhanh: min = "≥", max = "≤", flag = bật/tắt.
  const FIELDS = [
    { key: 'total', label: 'Tổng ≥', type: 'min', lo: 0, hi: 100 },
    { key: 'gmin', label: 'Mọi nhóm ≥', type: 'min', lo: 0, hi: 10 },
    { key: 'pe', label: 'P/E ≤', type: 'max', lo: 0, hi: 1000 },
    { key: 'pb', label: 'P/B ≤', type: 'max', lo: 0, hi: 100 },
    { key: 'under', label: 'Giá ≤ giá trị nội tại', type: 'flag' },
  ];
  // Bộ lọc mẫu (bấm để áp dụng).
  const PRESETS = [
    { name: 'Điểm cao', f: { total: 70 } },
    { name: 'Đều các nhóm', f: { gmin: 5 } },
    { name: 'P/E thấp', f: { pe: 10 } },
    { name: 'Dưới giá trị NT', f: { under: true } },
    { name: 'Tốt và rẻ', f: { total: 60, pe: 12, under: true } },
  ];
  const MAX_SAVED = 20, MAX_NAME = 40, MAX_CMP = 4;

  function toNum(v) {
    if (v == null || v === '') return null;
    const n = typeof v === 'number' ? v : +String(v).trim().replace(',', '.');
    return isFinite(n) ? n : null;
  }

  // Dọn bộ lọc (đọc từ ô nhập / localStorage): chỉ giữ khóa đã biết, số trong khoảng, cờ là true.
  function clean(f) {
    const out = {};
    if (!f || typeof f !== 'object') return out;
    FIELDS.forEach(function (d) {
      if (d.type === 'flag') { if (f[d.key] === true) out[d.key] = true; return; }
      const n = toNum(f[d.key]);
      if (n != null && n >= d.lo && n <= d.hi) out[d.key] = n;
    });
    return out;
  }

  function isEmpty(f) { return !Object.keys(clean(f)).length; }

  // Một dòng có khớp bộ lọc không. Thiếu số liệu cho tiêu chí đang bật → không khớp.
  function match(r, f) {
    if (f.total != null && !(r.total >= f.total)) return false;
    if (f.gmin != null) {
      const g = r.groups ? Object.keys(r.groups).map((k) => r.groups[k]) : [];
      if (!g.length || g.some((v) => !(v >= f.gmin))) return false;
    }
    if (f.pe != null && !(r.pe > 0 && r.pe <= f.pe)) return false;
    if (f.pb != null && !(r.pb > 0 && r.pb <= f.pb)) return false;
    if (f.under && !(r.price > 0 && r.iv > 0 && r.price * 1000 <= r.iv)) return false;
    return true;
  }

  function apply(rows, f) {
    const c = clean(f);
    if (!Object.keys(c).length) return (rows || []).slice();
    return (rows || []).filter((r) => r && match(r, c));
  }

  // Mô tả ngắn để hiện trên nút bộ lọc đã lưu.
  function describe(f) {
    const c = clean(f);
    return FIELDS.filter((d) => c[d.key] != null).map((d) => (d.type === 'flag' ? d.label : d.label + ' ' + String(c[d.key]).replace('.', ','))).join(', ');
  }

  // Bộ lọc đã lưu: [{ name, f }] (tối đa 20; trùng tên thì ghi đè và lên đầu).
  const saved = {
    clean: function (list) {
      const seen = {};
      return (Array.isArray(list) ? list : []).map(function (x) {
        const name = x && typeof x.name === 'string' ? x.name.trim().slice(0, MAX_NAME) : '';
        const f = clean(x && x.f);
        return name && Object.keys(f).length ? { name: name, f: f } : null;
      }).filter((x) => x && !seen[x.name.toLowerCase()] && (seen[x.name.toLowerCase()] = true)).slice(0, MAX_SAVED);
    },
    save: function (list, name, f) {
      const n = String(name || '').trim().slice(0, MAX_NAME), c = clean(f);
      if (!n || !Object.keys(c).length) return saved.clean(list);
      return saved.clean([{ name: n, f: c }].concat(saved.clean(list).filter((x) => x.name.toLowerCase() !== n.toLowerCase())));
    },
    remove: function (list, name) {
      const n = String(name || '').toLowerCase();
      return saved.clean(list).filter((x) => x.name.toLowerCase() !== n);
    },
  };

  // Danh sách mã so sánh từ chuỗi nhập ("HPG, FPT hsg") → tối đa 4 mã, không trùng, chữ hoa.
  function parseSymbols(text) {
    const out = [];
    String(text || '').toUpperCase().split(/[^A-Z0-9]+/).forEach(function (s) {
      if (s && s.length >= 2 && s.length <= 10 && out.indexOf(s) < 0 && out.length < MAX_CMP) out.push(s);
    });
    return out;
  }

  // Bảng so sánh: groups = [{ id, label }] (GROUPS của mô hình). → { symbols, missing, rows: [{ label, values, best (chỉ số cột tốt nhất | -1), fmt }] }.
  // Số cao hơn là tốt (điểm, tổng, tiềm năng); P/E, P/B, hạng thấp hơn là tốt (chỉ so số > 0).
  function compare(allRows, symbols, groups) {
    const by = {};
    (allRows || []).forEach((r) => { if (r && r.symbol) by[r.symbol] = r; });
    const list = (symbols || []).filter((s) => by[s]).map((s) => by[s]);
    const missing = (symbols || []).filter((s) => !by[s]);
    const pick = function (label, get, better, fmt) {
      const values = list.map((r) => { const v = get(r); return v != null && isFinite(v) ? v : null; });
      let best = -1;
      if (better && list.length > 1) {
        values.forEach(function (v, i) {
          if (v == null || (better === 'low' && !(v > 0))) return;
          if (best < 0 || (better === 'high' ? v > values[best] : v < values[best])) best = i;
        });
      }
      return { label: label, values: values, best: best, fmt: fmt };
    };
    const rows = [
      pick('Hạng', (r) => r.rank, 'low', 'int'),
      pick('Tổng điểm', (r) => r.total, 'high', 'd1'),
    ].concat((groups || []).map((g) => pick(g.label, (r) => (r.groups ? r.groups[g.id] : null), 'high', 'mark'))).concat([
      pick('Giá (nghìn đồng)', (r) => r.price, null, 'd2'),
      pick('Giá trị nội tại (nghìn đồng)', (r) => (r.iv > 0 ? r.iv / 1000 : null), null, 'd1'),
      pick('Tiềm năng so với giá', (r) => (r.iv > 0 && r.price > 0 ? r.iv / 1000 / r.price - 1 : null), 'high', 'pct'),
      pick('P/E', (r) => r.pe, 'low', 'd1'),
      pick('P/B', (r) => r.pb, 'low', 'd2'),
    ]);
    return { symbols: list.map((r) => r.symbol), info: list.map((r) => ({ exchange: r.exchange, sector: r.sector })), missing: missing, rows: rows };
  }

  // CSV (BOM UTF-8, dấu phẩy, số dấu chấm thập phân): cols = [{ label, get(r) }].
  function toCsv(rows, cols) {
    const cell = function (v) {
      if (v == null || (typeof v === 'number' && !isFinite(v))) return '';
      const s = typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v);
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const lines = [cols.map((c) => cell(c.label)).join(',')].concat((rows || []).map((r) => cols.map((c) => cell(c.get(r))).join(',')));
    return '﻿' + lines.join('\r\n');
  }

  VST.prScreen = { FIELDS: FIELDS, PRESETS: PRESETS, MAX_CMP: MAX_CMP, clean: clean, isEmpty: isEmpty, match: match, apply: apply,
    describe: describe, saved: saved, parseSymbols: parseSymbols, compare: compare, toCsv: toCsv };
})(typeof window !== 'undefined' ? window : globalThis);
