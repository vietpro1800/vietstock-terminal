// Phòng phân tích – phần dùng chung (VST.lab), nạp TRƯỚC các công cụ js/lab-<tên>.js: định dạng số, đọc số gõ tay, chuẩn hóa mã, tên hiển thị,
// kho nhớ lựa chọn (makeStore), nến ngày dùng chung (makeData), tải file (download). Khung trang và tab: js/lab-page.js (nạp SAU cùng).
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  VST.labTools = VST.labTools || [];

  // ---------- Định dạng số kiểu Việt Nam ----------
  const fmt = {
    num: function (v, d) { return v == null || !isFinite(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); },
    // v là tỷ lệ (0,05 = 5%).
    pct: function (v, d) { return v == null || !isFinite(v) ? '–' : (v * 100).toFixed(d == null ? 1 : d).replace('.', ',') + '%'; },
    signed: function (v, d) {
      if (v == null || !isFinite(v)) return '–';
      const t = (Math.abs(v) * 100).toFixed(d == null ? 1 : d);
      return (Number(t) === 0 ? '' : v > 0 ? '+' : '−') + t.replace('.', ',') + '%';
    },
    // Nhãn trục phần trăm: thêm 1 chữ số lẻ khi mốc không tròn (2,5%).
    axis: function (v) { return fmt.signed(v, Math.abs(v * 100 - Math.round(v * 100)) > 0.01 ? 1 : 0); },
    dec: function (v, d) { return v == null || !isFinite(v) ? '–' : (v < 0 ? '−' : '') + Math.abs(v).toFixed(d == null ? 2 : d).replace('.', ','); },
    cls: function (v) { return v == null || !isFinite(v) || v === 0 ? '' : v > 0 ? 'up' : 'down'; },
    // Tiền đồng rút gọn: 1.250.000.000 → 1,25 tỷ.
    vnd: function (v) {
      if (v == null || !isFinite(v)) return '–';
      const a = Math.abs(v);
      if (a >= 1e9) return fmt.trim(v / 1e9, 2) + ' tỷ';
      if (a >= 1e6) return fmt.trim(v / 1e6, 1) + ' triệu';
      return Math.round(v).toLocaleString('vi-VN') + ' đ';
    },
    trim: function (v, d) { return v.toLocaleString('vi-VN', { maximumFractionDigits: d }); },
  };

  // Đơn vị tiền theo thị trường: VN = đồng, còn lại = USD.
  function money(mk, v) {
    if (mk === 'vn') return fmt.vnd(v);
    if (v == null || !isFinite(v)) return '–';
    const a = Math.abs(v);
    return (a >= 1e6 ? fmt.trim(v / 1e6, 2) + ' triệu' : v.toLocaleString('vi-VN', { maximumFractionDigits: a < 100 ? 2 : 0 })) + ' USD';
  }

  // Đọc số người dùng gõ: "1.250.000,5" (kiểu VN) hoặc "1250000.5"; rỗng / sai → null.
  // Nhận cả đuôi đơn vị kiểu Việt Nam: "500tr", "1,5 tỷ", "94k" → 500.000.000, 1.500.000.000, 94.000.
  const SUFFIX = [[/(tỷ|tỉ|ty)$/i, 1e9], [/(triệu|trieu|tr)$/i, 1e6], [/(nghìn|nghin|ngàn|ngan|k)$/i, 1e3]];
  function parseNum(s) {
    s = String(s == null ? '' : s).trim().replace(/\s|đồng|đ|%|usd/gi, '').replace(/−/g, '-');
    if (!s) return null;
    const suf = SUFFIX.find(function (x) { return x[0].test(s); });
    if (suf) { const v = parseNum(s.replace(suf[0], '')); return v == null ? null : Math.round(v * suf[1] * 1e6) / 1e6; }
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // "0.125" là số lẻ, không phải 125
    const v = Number(s);
    return isFinite(v) ? v : null;
  }

  // Ô nhập số: hiện dấu chấm nghìn khi rời ô, gọi fn(giá trị) khi đổi hợp lệ; sai thì trả lại số cũ. opts: { min, max, d (số chữ số lẻ), empty (cho để trống) }.
  function bindNumber(input, value, opts, fn) {
    opts = opts || {};
    let cur = value;
    const show = function () { input.value = cur == null ? '' : cur.toLocaleString('vi-VN', { maximumFractionDigits: opts.d == null ? 2 : opts.d }); };
    input.setAttribute('inputmode', 'decimal');
    show();
    const commit = function () {
      let v = parseNum(input.value);
      if (v == null && !(opts.empty && !input.value.trim())) { show(); return; }
      if (v != null && opts.min != null) v = Math.max(opts.min, v);
      if (v != null && opts.max != null) v = Math.min(opts.max, v);
      const ch = v !== cur;
      cur = v;
      show();
      if (ch) fn(v);
    };
    input.addEventListener('change', commit);
    input.addEventListener('focus', function () { setTimeout(function () { input.select(); }, 0); });
    return function (v) { cur = v; show(); };
  }

  // ---------- Kho nhớ lựa chọn (localStorage, mỗi thị trường một khóa) ----------
  function makeStore(mk) {
    const KEY = 'vst.lab.' + mk + '.v1';
    let o = null;
    try { o = JSON.parse(localStorage.getItem(KEY)); } catch (e) { o = null; }
    o = o && typeof o === 'object' ? o : {};
    return {
      get: function (k, d) { return o[k] === undefined || o[k] === null ? d : o[k]; },
      set: function (k, v) { o[k] = v; try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* đầy: bỏ qua */ } },
    };
  }

  // ---------- Nến ngày dùng chung cho mọi công cụ ----------
  // load(mã, số năm | 0 = toàn bộ) → Promise<nến>; bản dài hơn đã tải thì cắt ra dùng. many(mã[], năm, onProgress) → { mã: { bars } | { error } }.
  const MAX_FROM = Date.UTC(2000, 6, 1) / 1000;
  function makeData() {
    const vn = new VST.VndirectSource({ batchSize: 6 });
    const world = VST.WorldSource && VST.assets ? new VST.WorldSource((VST.config && VST.config.globalAssets) || []) : null;
    const mem = {}; // mã → { from, p, at }
    function isWorld(sym) { return !!(world && world.has(sym)); }
    function load(sym, years) {
      const now = Math.floor(Date.now() / 1000);
      const from = years ? Math.max(MAX_FROM, now - Math.round(years * 365.25) * 86400) : MAX_FROM;
      const hit = mem[sym];
      const cut = function (bars) { return bars.filter(function (b) { return b.time >= from - 86400; }); };
      if (hit && hit.from <= from + 86400 && Date.now() - hit.at < 20 * 60000) return hit.p.then(cut);
      const src = isWorld(sym) ? world : vn;
      const p = src.getHistoryRange(sym, from, now + 3600);
      mem[sym] = { from: from, p: p, at: Date.now() };
      p.catch(function () { if (mem[sym] && mem[sym].p === p) delete mem[sym]; });
      return p.then(cut);
    }
    async function many(symbols, years, onProgress) {
      const out = {};
      let next = 0, done = 0;
      const worker = async function () {
        while (next < symbols.length) {
          const s = symbols[next++];
          try { out[s] = { bars: await load(s, years) }; } catch (e) { out[s] = { error: e }; }
          done++;
          if (onProgress) onProgress(done, symbols.length);
        }
      };
      await Promise.all(Array.from({ length: Math.min(6, symbols.length) }, worker));
      return out;
    }
    return { load: load, many: many, isWorld: isWorld, vn: vn, world: world };
  }

  // ---------- Mã ----------
  const INDEX_NAME = { VNINDEX: 'VN-Index', VN30: 'VN30', HNX: 'HNX-Index', HNX30: 'HNX30', UPCOM: 'UPCoM-Index', VN30F1M: 'VN30F1M', VN30F2M: 'VN30F2M' };
  function isVn(s) { return !!INDEX_NAME[s] || !!(VST.universe && VST.universe.info[s]); }
  function normSymbol(raw, prefer) {
    const s = String(raw || '').trim();
    if (!s) return null;
    const A = VST.assets;
    const up = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    // Chữ có dấu ("vàng") không phải mã: bỏ dấu rồi cắt sẽ ra mã lạ (VNG), nên để bảng tài sản hiểu trước.
    if (!prefer && isVn(up) && !/[^\x00-\x7f]/.test(s)) return up;
    const c = A ? A.canonical(s, isVn, prefer || null) : up;
    if (c && (isVn(c) || (A && A.world(c)))) return c;
    if (isVn(up)) return up;
    // Cổ phiếu VN gõ theo tên công ty ("hoa phat" → HPG), như ô tìm ở Bảng giá, Tổng quan.
    if (!prefer && VST.companyNames && VST.universe && VST.universe.info) {
      const byName = VST.companyNames.find(s, VST.universe.info);
      if (byName) return byName;
    }
    // Rồi tên tài sản thế giới ("euro" → EURUSD, "ethereum" → ETHUSD, "apple" → AAPL), như ô So sánh của Đồ thị kỹ thuật.
    if (!prefer && A && A.worldByName) { const w = A.worldByName(s); if (w && A.world(w)) return w; }
    return null;
  }
  function nameOf(sym) {
    if (INDEX_NAME[sym]) return INDEX_NAME[sym];
    const w = VST.assets && VST.assets.world(sym);
    if (!w) return sym;
    if (w.type === 'fx') return sym.slice(0, 3) + '/' + sym.slice(3);
    if (w.type === 'crypto') return sym.replace(/USDT?$/, '');
    if (sym === 'XAUUSD') return 'Vàng';
    return w.type === 'us' ? (w.kind === 'index' ? w.name : w.ticker) : w.name.replace(/ \(.*\)$/, '');
  }

  // ---------- Vàng miếng SJC (chỉ trang VN) ----------
  // Lựa chọn lưu từ trước khi có vàng SJC đổi vàng thế giới sang SJC đúng một lần cho mỗi công cụ; sau đó ai muốn xem vàng thế giới vẫn chọn lại được.
  // first() = true ở lần đầu; name(mã) gọi rõ vàng nào; note(nến) = giá mới nhất và báo khi nguồn lâu không có số mới.
  const SJC = 'XAUSJC', WORLD_GOLD = 'XAUUSD';
  const sjc = {
    id: SJC, world: WORLD_GOLD,
    first: function (env, tool) { if (env.mk !== 'vn' || env.store.get(tool + '.sjc', false)) return false; env.store.set(tool + '.sjc', true); return true; },
    name: function (env, sym) { return env.mk === 'vn' && sym === WORLD_GOLD ? 'Vàng thế giới' : env.nameOf(sym); },
    price: function (v) { return fmt.trim(v, 2) + ' triệu/lượng'; },
    last: function (bars) { const b = bars.filter(function (x) { return !x.carry; }).pop() || bars[bars.length - 1]; return { bar: b, day: Math.floor((b.time + 7 * 3600) / 86400) }; },
    stale: function (bars) { const n = Math.floor(Date.now() / 86400000 - sjc.last(bars).day); return n > 12 ? ' Nguồn giá SJC đã ' + n + ' ngày chưa có số mới.' : ''; },
  };

  // Tải chuỗi về máy thành file.
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/csv;charset=utf-8' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }

  VST.lab = { sjc: sjc, download: download, fmt: fmt, money: money, bindNumber: bindNumber, parseNum: parseNum, normSymbol: normSymbol, nameOf: nameOf, isVn: isVn, makeStore: makeStore, makeData: makeData, INDEX_NAME: INDEX_NAME };
})(typeof window !== 'undefined' ? window : globalThis);
