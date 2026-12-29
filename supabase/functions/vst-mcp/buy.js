// Kiểm trước khi mua và sổ điểm mua cho máy chủ MCP. Nạp sau scan.js, stock.js.
// Trang web phải tải nến cả rổ (khoảng 400 mã) để chấm điểm; ở đây dùng bảng điểm vst-daily đã tính sau giờ đóng cửa (phần `diem` của daily_scan),
// chỉ tải nến của mã được hỏi rồi chạy đúng VST.preBuy.build như js/lab-check.js. Kiểm thử: node tests/mcp-scan.test.js
(function (root) {
  'use strict';
  const VST = root.VST, M = VST.mcp, K = M.kit, bad = K.bad, rnd = K.rnd, E = VST.edge, P = VST.preBuy;
  const LV = { good: 'tốt', warn: 'cần chú ý', bad: 'xấu', info: 'thông tin' };
  const vnDay = function (t) { return Math.floor((t + 25200) / 86400); };
  const pc = function (v, d) { return v == null || !isFinite(v) ? null : rnd(v * 100, d == null ? 1 : d); };

  // Lãi quý, P/E: hai file js/earnings.js, js/pe-rank.js đọc bản lưu trong localStorage. Đưa bản vst-daily đã tải vào đúng một lần, khỏi gọi lại nguồn.
  function seed(facts) {
    const old = Object.getOwnPropertyDescriptor(root, 'localStorage'), box = { 'vst.earn.v2': JSON.stringify(Object.assign({}, facts.earn, { at: Date.now() })), 'vst.perank.v1': JSON.stringify(Object.assign({}, facts.pe, { at: Date.now() })) };
    if (!facts.earn || !facts.earn.map || !facts.pe || !facts.pe.map) return;
    Object.defineProperty(root, 'localStorage', { configurable: true, value: { getItem: function (k) { return box[k] || null; }, setItem: function () {}, removeItem: function () {} } });
    try { VST.earnings.load(); } finally { if (old) Object.defineProperty(root, 'localStorage', old); else delete root.localStorage; }
  }
  function sheet(ngay) {
    return K.scanSession(ngay).then(async function (s) {
      const l = await K.scanParts(s, 'eq.diem'); if (!l.length) throw bad('Phiên ' + s.day + ' chưa có bảng điểm từng phiên (phần này có từ phiên 29/12/2026).');
      const d = l[0].o; if (!sheet.seeded) { seed(d.facts); sheet.seeded = s.day; } return { s: s, d: d };
    });
  }
  // Dựng lại bảng điểm (như VST.edge.panel) từ bản lưu: phiên cuối đủ mọi mã, các phiên trước chỉ cần mã đang xem.
  function panel(d, sym, bars) {
    const at = new Map(), i = {}, U = VST.universe.info, sector = function (s) { return (U[s] && U[s].sector) || ''; }; bars.forEach(function (b, k) { i[vnDay(b.time)] = k; });
    d.days.forEach(function (day, k) {
      const m = new Map(), h = d.hist[sym]; at.set(day, m);
      if (k < d.days.length - 1) { if (h && h[0][k] != null && i[day] != null) m.set(sym, { symbol: sym, sector: sector(sym), i: i[day], time: d.times[k], f: {}, score: h[0][k], kind: h[1][k] || null, parts: {} }); return; }
      Object.keys(d.rows).forEach(function (s) {
        const r = d.rows[s], f = {}, parts = {}; d.keys.forEach(function (q, z) { f[q] = r[5][z] == null ? NaN : r[5][z]; }); E.PARTS.forEach(function (p, z) { parts[p.id] = r[4][z]; });
        m.set(s, { symbol: s, sector: sector(s), i: s === sym ? (i[day] == null ? -1 : i[day]) : -1, time: d.times[k], f: f, score: r[0], prev: r[1], kind: r[2], prio: r[3], prioParts: r[6] || null, parts: parts });
      });
    });
    return { days: d.days, at: at };
  }

  async function preBuy(c, a, miss) {
    if (K.worldOf(c.s) || K.isIndex(c.s) || !VST.universe.info[c.s]) throw bad('Mục này chỉ dành cho cổ phiếu Việt Nam.');
    const g = await sheet(a && a.ngay), d = g.d, end = d.times[d.times.length - 1], full = c.bars.filter(function (b) { return vnDay(b.time) <= vnDay(end); }), b = full.filter(function (y) { return y.time > end - 421 * 86400; }), s = c.s, X = VST.exchanges, u = VST.universe.info[s], D = VST.daily;
    if (!b.length) return null;
    const ix = (await K.need(K.bars('VNINDEX', K.addDays(g.s.day, -400), c.now), 'VNINDEX')).filter(function (y) { return vnDay(y.time) <= vnDay(end); }), ev = await VST.corpEvents.forSymbol(s, 200).catch(function () { miss.push('Sự kiện doanh nghiệp: không tải được từ nguồn'); return null; });
    const ms = D.marketState(ix), mt = D.metricsAt(b, b.length - 1, X.spec(s, u.exchange)), pn = panel(d, s, b), data = { symbols: [s], bars: {} }; data.bars[s] = b;
    const r = P.build({ sym: s, sector: u.sector || '', pn: pn, data: data, index: ix, nearCeil: !!mt && mt.nearCeil, below100: ms && ms.above100 != null ? !ms.above100 : null, note: X.note(s, g.s.day), events: ev ? { list: Array.isArray(ev) ? ev : ev.list || [], day: g.s.day } : null, earn: VST.earnings.info(s) });
    if (!r.row) return { phien: g.s.day, ket_luan: r.head.title, giai_thich: r.head.text };
    const f = r.row, T = VST.strategyFacts, cheap = d.cheap[s] || [], n = d.days.length, own = full.length > 300 ? ['retest', 'calmHigh'].map(function (id) { const h = P.ownHistory(id, full); return h ? { chien_luoc: VST.backtest.STRATEGIES[id].name, so_lenh: h.n, thang_pct: h.n ? pc(h.win, 0) : null, trung_binh_moi_lenh_pct: h.n ? pc(h.avg) : null } : null; }).filter(Boolean) : [];
    return { phien: g.s.day, ket_luan: r.head.title, giai_thich: r.head.text, vi_sao_chua_co_diem_mua: r.why || undefined, diem: f.score, diem_phien_truoc: f.prev, diem_tung_phan: E.PARTS.map(function (p) { return { phan: p.label, diem: f.parts[p.id] }; }), dac_diem: E.reasons(f),
      soat: r.checks.map(function (x) { return { muc: x.title, danh_gia: LV[x.level], noi_dung: x.text }; }),
      chien_luoc: r.strategies.map(function (x) { const t = T.get(x.id); return { ten: x.name, trang_thai: x.on ? (x.ago === 0 ? 'vừa báo mua' : 'đang giữ, báo mua ' + x.ago + ' phiên trước') : 'không giữ', do_tren_qua_khu: t.label, so_muc_chung_tu_2022_pct: t.b.ex }; }),
      diem_cac_phien: r.history.slice(-30).map(function (x) { const k = cheap.indexOf(x[0]) >= 0 ? 'cheap' : x[2]; return { ngay: new Date(d.days[x[0]] * 86400000).toISOString().slice(0, 10), diem: x[1], trang_thai: k ? E.KINDS[k].label : undefined }; }), so_phien_cham: n,
      tren_chinh_ma: own.length ? { tu: K.dayOf(full[0].time), chien_luoc: own } : null, cung_nganh: r.peers.slice(0, 6).map(function (x) { return { ma: x.symbol, diem: x.score, trang_thai: x.kind ? E.KINDS[x.kind].label : undefined }; }),
      muc_vuot_dinh_20_phien: (function (v) { return v == null ? undefined : c.px(v); })(P.breakLevel(f, b)), luat_ban: 'bán khi điểm dưới ' + E.SELL.score + ' hoặc lỗ hơn ' + E.SELL.loss * 100 + '% so giá vốn' };
  }

  // Sổ điểm mua 60 phiên và kết quả gần đây: phần "Điểm mua cũ còn giữ được", "Đo trên giá thật" của tab Hôm nay.
  async function ledger(ngay) {
    const g = await sheet(ngay), d = g.d, l = d.led.map(function (x) { return { s: x[0], k: x[1], late: x[2], trial: x[3], t: x[4], open: x[5], soon: x[6], why: x[7], out: x[8], days: x[9], ret: x[10], mkt: x[11], score: x[12] }; });
    const avg = function (z, k) { return z.length ? rnd(z.reduce(function (t, x) { return t + (x[k] || 0); }, 0) / z.length, 2) : null; }, sum = function (z) { return z.length ? { so_lan: z.length, lai_tb_sau_phi_pct: avg(z, 'ret'), ca_ro_cung_luc_pct: avg(z, 'mkt') } : { so_lan: 0 }; };
    const m = l.filter(function (x) { return !x.trial; }), done = m.filter(function (x) { return !x.open; });
    return { phien: g.s.day, cach_tinh: 'tính lại từ giá, không phải lệnh thật: mỗi phiên mua tối đa ' + VST.config.daily.maxPicks + ' điểm mua ở giá mở cửa phiên sau, bán khi điểm dưới ' + E.SELL.score + ' hoặc lỗ hơn 7%', so_phien: d.N,
      hai_diem_mua_chinh: sum(m), da_ban: { so_lan: done.length, co_lai: done.filter(function (x) { return x.ret > 0; }).length }, bo_ma_de_sau: sum(m.filter(function (x) { return !x.late; })), rieng_ma_de_sau: sum(m.filter(function (x) { return x.late; })), dang_thu: sum(l.filter(function (x) { return x.trial; })), tu_khi_chot_luat_26_12_2026: sum(l.filter(function (x) { return x.t >= E.LIVE; })),
      con_giu_duoc: l.filter(function (x) { return x.open && !x.soon; }).map(function (x) { return { ma: x.s, bao_ngay: K.dayOf(x.t), loai: E.KINDS[x.k].label, lai_lo_sau_phi_pct: x.ret, so_phien: x.days, diem_nay: x.score, dang_thu: x.trial ? true : undefined }; }),
      cham_luat_ban: l.filter(function (x) { return x.soon; }).map(function (x) { return { ma: x.s, ly_do: x.why, lai_lo_sau_phi_pct: x.ret }; }), da_ban_gan_day: l.filter(function (x) { return !x.open; }).slice(0, 15).map(function (x) { return { ma: x.s, bao_ngay: K.dayOf(x.t), ban_ngay: K.dayOf(x.out), ly_do: x.why, lai_lo_sau_phi_pct: x.ret }; }),
      so_voi_muc_chung: { giu: d.H + ' phiên, chưa trừ phí', tung_loai: Object.keys(d.recent).filter(function (k) { return k !== 'all'; }).map(function (k) { const x = d.recent[k]; return { loai: k === 'buy' ? 'Mọi điểm mua chính' : E.KINDS[k] ? E.KINDS[k].label : k, so_lan: x[0], hon_muc_chung_pct: x[1], lai_pct: x[2], ty_le_hon_pct: x[3] }; }) },
      cach_dung: [E.slotsText, E.takeText, E.pyrText, E.openText, E.indexText], luu_y_cheap: d.past ? undefined : 'lần tính này thiếu P/E các tháng trước nên chưa tách được điểm mua đang thử ở phiên cũ' };
  }
  Object.assign(K, { preBuy: preBuy, scoreLedger: ledger });
})(typeof window !== 'undefined' ? window : globalThis);
