// Số liệu công ty Mỹ từ hồ sơ nộp cho SEC (cơ quan chứng khoán Mỹ): phần tính thuần (VST.usFund, chạy được trong Node) và lấy số liệu (VST.UsFundSource). Vẽ ở js/us-fund-card.js.
// Đi qua hàm trung gian vst-us (?src=sec, SEC không cho trình duyệt gọi thẳng và đòi khai địa chỉ liên hệ), giữ lại trên máy (IndexedDB vst-cache/kv).
//   k=fin  { name, filed, form, f: { rev, gross, op, net, eps, ocf, capex, cash, sinv, debt, equity, dil: [[từ ngày | null, tới ngày, giá trị USD]] }, shares: [ngày, số cp] } | { none: true }
//   k=ins  { rows: [[người, chức danh, vai trò o|d|t, ngày, mã giao dịch, số cp, giá, A|D, đặt sẵn]], from, total, read }
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const DAY = 86400000, HOUR = 3600000;
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const len = (a, b) => (Date.parse(b) - Date.parse(a)) / DAY;

  // ---------- Kết quả kinh doanh ----------

  // Các dòng ghi theo khoảng thời gian → từng quý { 'ngày kết quý': giá trị }. Hồ sơ hay ghi lũy kế từ đầu năm tài chính (3, 6, 9, 12 tháng):
  // các khoảng cùng ngày đầu thì lấy hiệu hai mốc liền nhau. Quý dài 75–125 ngày (có công ty chia quý 12 hoặc 16 tuần). Số quý ghi sẵn được ưu tiên.
  function quarters(rows) {
    const direct = {}, diff = {}, by = {};
    (rows || []).forEach(function (r) {
      if (!r[0]) return;
      const n = len(r[0], r[1]); if (n < 75 || n > 385) return;
      if (n <= 125) direct[r[1]] = r[2];
      (by[r[0]] = by[r[0]] || []).push(r);
    });
    Object.keys(by).forEach(function (s) {
      const l = by[s].slice().sort((a, b) => (a[1] < b[1] ? -1 : 1));
      for (let i = 1; i < l.length; i++) { const n = len(l[i - 1][1], l[i][1]); if (n >= 75 && n <= 125) diff[l[i][1]] = l[i][2] - l[i - 1][2]; }
    });
    return Object.assign({}, diff, direct);
  }
  // Cả năm tài chính: { 'ngày kết năm': giá trị } (khoảng 345–385 ngày).
  function years(rows) { const o = {}; (rows || []).forEach((r) => { if (r[0]) { const n = len(r[0], r[1]); if (n >= 345 && n <= 385) o[r[1]] = r[2]; } }); return o; }

  const FLOW = ['rev', 'gross', 'op', 'net', 'ocf', 'capex'];
  // → { p: [ngày kết kỳ, cũ → mới], rev: [], … (thiếu → null) } | null. want = số kỳ tối đa.
  function table(d, cut, want) {
    const m = {}; FLOW.forEach((k) => { m[k] = cut(d.f[k]); });
    const p = Object.keys(Object.assign({}, m.rev, m.net)).sort().slice(-want);
    if (!p.length) return null;
    const out = { p: p }; FLOW.forEach((k) => { out[k] = p.map((x) => (m[k][x] == null ? null : m[k][x])); });
    return out;
  }
  const last = (rows) => { const l = (rows || []).filter((r) => !r[0]); return l.length ? l[l.length - 1] : null; };
  // Năm tài chính tạm tính: cả năm chỉ lấy theo năm có doanh thu hoặc lãi; quý: 8 quý gần nhất.
  function parseFin(d) {
    if (!d || !d.f) return null;
    const q = table(d, quarters, 8), y = table(d, years, 5);
    if (!q && !y) return null;
    const at = (k) => last(d.f[k]), dil = (d.f.dil || []).filter((r) => r[0]), dl = dil.length ? dil[dil.length - 1] : null;
    return { name: d.name || '', filed: d.filed || null, form: d.form || null, q: q, y: y, cash: at('cash'), sinv: at('sinv'), debt: at('debt'), equity: at('equity'), shares: d.shares || null, dil: dl ? [dl[1], dl[2]] : null };
  }

  const sum4 = (a) => (a && a.length === 4 && a.every((v) => v != null) ? a[0] + a[1] + a[2] + a[3] : null);
  const div = (a, b) => (a != null && b > 0 ? a / b : null);

  // Vốn hóa ước tính = giá × số cổ phiếu trong hồ sơ. Công ty nhiều loại cổ phiếu: số ở trang bìa có thể chỉ là một loại, nên lệch hơn 25% so với
  // số cổ phiếu bình quân thì dùng số bình quân. Mã có đuôi loại (BRK.B): số bình quân quy về loại khác giá, không ước tính được → null.
  function capOf(fin, price, ticker) {
    if (!fin || !(price > 0) || /[.\-]/.test(ticker || '')) return null;
    const a = fin.shares && fin.shares[1], b = fin.dil && fin.dil[1], n = a > 0 && b > 0 ? (Math.abs(a / b - 1) > 0.25 ? b : a) : a || b;
    return n > 0 ? n * price : null;
  }

  // Chỉ số tự tính từ số gốc; cap = vốn hóa. Bốn quý phải liền nhau (mỗi quý cách nhau dưới 130 ngày), không thì bỏ.
  function metrics(fin, cap) {
    const q = fin && fin.q, y = fin && fin.y, n = y ? y.p.length - 1 : -1, l4 = (k) => (q && q.p.length >= 4 ? q[k].slice(-4) : null);
    const ps = q ? q.p.slice(-4) : [], run = ps.length === 4 && ps.every((d, i) => !i || len(ps[i - 1], d) < 130);
    // Công ty chỉ nộp báo cáo năm (hoặc quý bị khuyết): lấy cả năm gần nhất nếu mới hơn 15 tháng so với kỳ quý cuối.
    const rev = run ? sum4(l4('rev')) : null, net = run ? sum4(l4('net')) : null, eq = fin && fin.equity ? fin.equity[2] : null;
    const g = (k) => (n >= 1 && y[k][n] != null && y[k][n - 1] > 0 ? (y[k][n] / y[k][n - 1] - 1) * 100 : null);
    const same = (k) => { if (!q || q.p.length < 5) return null; const i = q.p.length - 1, j = q.p.findIndex((d) => Math.abs(len(d, q.p[i]) - 365) < 20); return j >= 0 && q[k][i] != null && q[k][j] > 0 ? (q[k][i] / q[k][j] - 1) * 100 : null; };
    const cash = fin && fin.cash ? fin.cash[2] : null, sinv = fin && fin.sinv && fin.cash && fin.sinv[1] === fin.cash[1] ? fin.sinv[2] : null;
    return { rev: rev, net: net, pe: net > 0 ? div(cap, net) : null, ps: div(cap, rev), pb: div(cap, eq), margin: rev > 0 && net != null ? net / rev * 100 : null, roe: net != null && eq > 0 ? net / eq * 100 : null,
      revG: g('rev'), netG: g('net'), revQ: same('rev'), netQ: same('net'), year: n >= 0 ? y.p[n] : null, debt: fin && fin.debt && fin.cash && len(fin.debt[1], fin.cash[1]) < 200 ? fin.debt[2] : null, cash: cash == null ? null : cash + (sinv || 0), withInv: sinv != null,
      fcf: n >= 0 && y.ocf[n] != null && y.capex[n] != null ? y.ocf[n] - y.capex[n] : null, loss: net != null && net <= 0 };
  }

  // ---------- Lãnh đạo mua bán ----------

  // Mã giao dịch của SEC → loại. Chỉ P (mua) và S (bán) là mua bán bằng tiền của họ; còn lại là thưởng, thực hiện quyền, nộp thuế, tặng.
  const KINDS = { buy: 'Mua', sell: 'Bán', plan: 'Bán theo lịch đặt sẵn', option: 'Thực hiện quyền mua', swap: 'Chuyển loại cổ phiếu', grant: 'Được thưởng', tax: 'Trừ để nộp thuế', gift: 'Tặng, cho', back: 'Trả lại công ty', other: 'Khác' };
  function kindOf(code, plan) { return code === 'P' ? 'buy' : code === 'S' ? (plan ? 'plan' : 'sell') : code === 'M' || code === 'X' ? 'option' : code === 'C' ? 'swap' : code === 'A' ? 'grant' : code === 'F' ? 'tax' : code === 'G' ? 'gift' : code === 'D' ? 'back' : 'other'; }
  const ROLE = { o: 'Lãnh đạo', d: 'Hội đồng quản trị', t: 'Cổ đông trên 10%' };
  // SEC ghi họ trước ("QUINCEY JAMES"): giữ thứ tự gốc, chỉ viết hoa đầu từ.
  const nice = (s) => String(s || '').toLowerCase().replace(/(^|[\s.\-'&])([a-zà-ỹ])/g, (m, a, b) => a + b.toUpperCase());

  // → { rows: [{ name, title, role, date, kind, n, px, usd }], from, cut } | null. Gộp các lần khớp cùng người, cùng ngày, cùng loại; bỏ dòng trùng do nhiều quỹ của một cổ đông cùng khai.
  function parseIns(d) {
    if (!d || !Array.isArray(d.rows) || !d.rows.length) return null;
    const by = new Map(), seen = {};
    d.rows.forEach(function (r) {
      const kind = kindOf(r[4], r[8]), n = r[5], px = r[6];
      if (!r[3] || !(n > 0)) return;
      if (r[2] === 't') { const k = [r[3], r[4], n, px].join('|'); if (seen[k] && seen[k] !== r[0]) return; seen[k] = r[0]; }
      const id = r[0] + '|' + r[3] + '|' + kind, h = by.get(id) || { name: nice(r[0]), title: r[1], role: ROLE[r[2]] || 'Người liên quan', date: r[3], kind: kind, n: 0, px: null, usd: 0, priced: 0, a: 0, d: 0 };
      if (r[7] === 'D') h.d += n; else h.a += n; if (px > 0) { h.usd += n * px; h.priced += n; }
      by.set(id, h);
    });
    // Tặng vào quỹ của mình, chuyển loại: hồ sơ ghi cả chiều đi lẫn chiều đến của cùng số cổ phiếu → lấy chiều lớn hơn, không cộng đôi.
    const rows = [...by.values()].map((h) => { h.n = h.kind === 'gift' || h.kind === 'swap' || h.kind === 'other' ? Math.max(h.a, h.d) : h.a + h.d; delete h.a; delete h.d; h.px = h.priced ? h.usd / h.priced : null; if (!h.priced) h.usd = null; delete h.priced; return h; }).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    return rows.length ? { rows: rows, from: d.from || rows[rows.length - 1].date, cut: d.total > d.read } : null;
  }
  // Tổng mua / bán bằng tiền của họ trong `days` ngày. cut = true khi các hồ sơ đã đọc chưa phủ hết khoảng đó.
  function insSum(ins, today, days) {
    const from = iso(Date.parse(today) - days * DAY), r = { buy: 0, buyN: 0, sell: 0, sellN: 0, plan: 0, cut: ins.cut && ins.from > from };
    ins.rows.forEach((x) => { if (x.date < from) return; if (x.kind === 'buy') { r.buy += x.usd || 0; r.buyN++; } else if (x.kind === 'sell' || x.kind === 'plan') { r.sell += x.usd || 0; r.sellN++; if (x.kind === 'plan') r.plan += x.usd || 0; } });
    return r;
  }

  // Ngày hiện tại ở New York.
  function usToday(now) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now)); }

  VST.usFund = { KINDS: KINDS, quarters: quarters, years: years, parseFin: parseFin, capOf: capOf, metrics: metrics, kindOf: kindOf, parseIns: parseIns, insSum: insSum, usToday: usToday };

  const KEEP = { fin: 12 * HOUR, ins: 6 * HOUR };
  class UsFundSource {
    constructor(o) { o = o || {}; this.us = o.us || new VST.UsSource(); this.kv = o.kv || this.us.kv || null; this.mem = {}; }

    // k 'fin' | 'ins', mã thật (AAPL, BRK.B) → { d: số liệu gốc, at }. Còn hạn thì dùng bản lưu trên máy; lỗi mà có bản cũ thì trả bản cũ.
    async raw(k, sym) {
      const s = String(sym).toUpperCase(), key = 'us.sec.v1.' + k + '.' + s, hit = this.mem[key];
      if (hit && Date.now() - hit.at < KEEP[k]) return hit;
      let old = null; if (this.kv) { try { old = await this.kv.get(key); } catch (e) { /* bỏ qua */ } }
      if (old && old.d && Date.now() - old.at < KEEP[k]) return (this.mem[key] = old);
      try {
        const d = await this.us._edge('src=sec&k=' + k + '&s=' + encodeURIComponent(s));
        if (!d || d.error) throw new Error('sec');
        const x = { at: Date.now(), d: d }; this.mem[key] = x; if (this.kv) this.kv.set(key, x);
        return x;
      } catch (e) {
        if (old && old.d) return old;
        const x = new VST.DataError(e && e.status === 503 && !e.skip ? 'Số liệu này chưa được bật trên máy chủ.' : 'Chưa tải được hồ sơ từ cơ quan chứng khoán Mỹ, sẽ thử lại sau.'); throw x;
      }
    }
    async fin(sym) { const x = await this.raw('fin', sym); return { fin: parseFin(x.d), none: !!x.d.none, at: x.at }; }
    async ins(sym) { const x = await this.raw('ins', sym); return { ins: parseIns(x.d), at: x.at }; }
  }
  VST.UsFundSource = UsFundSource;
})(typeof window !== 'undefined' ? window : globalThis);
