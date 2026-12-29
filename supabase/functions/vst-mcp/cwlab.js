// chung_quyen_phan_tich: phần tính toán của trang Chứng quyền & Phái sinh ngoài bảng giá (cw.js), chọn mục bằng `xem`:
//   theo_nhan_dinh  tab Chọn theo nhận định (VST.warrants.pick)          kich_ban   hộp chi tiết một mã: lãi lỗ theo giá và thời gian (VST.warrants.scenario)
//   kiem_chung      tab Kiểm chứng (VST.cwStudy), đọc phần `kcw` do vst-daily tính sẵn vì phải tải ~400 ngày giá của mọi mã
//   thoi_quen, dao_han, lai_lo, so_hop_dong, phong_ho   tab Phái sinh (VST.futures: habits, expiryStudy, byExpiry, trade, sizing, hedge)
// Kiểm thử: node tests/mcp-cw.test.js, node tests/mcp-scan.test.js (kiem_chung)
(function (root) {
  'use strict';
  const VST = root.VST, M = VST.mcp, K = M.kit, W = VST.warrants, F = VST.futures, C = VST.cwStudy, CFG = VST.config.warrants, D = VST.config.derivatives;
  const rnd = K.rnd, bad = K.bad, str = K.str, pc = function (v, d) { return v == null || !isFinite(v) ? null : rnd(v * 100, d == null ? 1 : d); }, num = function (v, def, lo, hi, l) { return (v == null || v === '') && def == null ? null : K.numOf(v, def, lo, hi, l); }, tr = function (v) { return v == null ? null : rnd(v / 1e6, 1); };
  const live = async function (a, now) { const m = await K.cwMarket(a.ngay, now); return { m: m, rows: m.rows.filter(function (r) { return !r.expired; }), head: { phien: m.day, trang_thai_phien: K.state(m.day, now) } }; };

  // ---------- Chứng quyền ----------
  async function pick(a, now) {
    if (!a.co_so) throw bad('theo_nhan_dinh cần co_so (mã cổ phiếu cơ sở) và thay_doi_pct (nhận định cổ phiếu tăng hoặc giảm bao nhiêu %).');
    const u = K.symbol(a.co_so), x = await live(a, now), base = x.rows.find(function (r) { return r.under === u && r.S > 0; }); if (!base) throw bad(u + ' không có chứng quyền đang giao dịch hoặc chưa có giá. Các mã cơ sở: ' + Array.from(new Set(x.rows.map(function (r) { return r.under; }))).sort().join(', ') + '.');
    const mv = num(a.thay_doi_pct, 10, -60, 100, 'thay_doi_pct'), d = Math.round(num(a.so_ngay, 30, 1, 365, 'so_ngay')), cap = num(a.von_trieu, 20, 0.1, 1e6, 'von_trieu') * 1e6, min = num(a.gtgd_tu_trieu, 50, 0, 1e6, 'gtgd_tu_trieu'), S = base.S, target = S * (1 + mv / 100);
    const l = W.pick(x.rows, { under: u, target: target, after: d, r: CFG.rate, fee: CFG.fee, tax: CFG.tax, valueMin: min * 1e6 }), n = K.count(a.so_dong, 10, 40), miss = x.m.miss.slice(); if (!l.length) miss.push('Không có chứng quyền ' + u + ' nào còn giao dịch sau ' + d + ' ngày và khớp từ ' + min + ' triệu đồng mỗi phiên');
    const iv = x.rows.filter(function (r) { return r.under === u && r.peer != null; }).sort(function (p, q) { return p.strike - q.strike; });
    return Object.assign(x.head, { nhan_dinh: { co_so: u, gia_dong: S, thay_doi_pct: mv, gia_dich_dong: Math.round(target), sau_so_ngay: d, von_trieu: cap / 1e6 }, dieu_kien: 'còn giao dịch sau ' + d + ' ngày, khớp trung bình 20 phiên hoặc phiên cuối từ ' + min + ' triệu đồng', so_ma_dat: l.length,
      chung_quyen: l.slice(0, n).map(function (o) { return { ma: o.row.sym, to_chuc_phat_hanh: o.row.issuer, gia_dong: o.row.price, gia_uoc_dong: Math.round(o.est), lai_neu_dung_pct: pc(o.win), von_thanh_trieu: tr(cap * (1 + o.win)), neu_dung_yen_pct: pc(o.flat), neu_nguoc_5pct_pct: pc(o.down), co_so_can_toi_dong: o.need == null ? null : Math.round(o.need), so_ngay_con: o.row.days, gtgd_tb20_trieu: tr(o.row.avgValue) }; }),
      re_dat_cung_co_so: iv.map(function (r) { return { ma: r.sym, gia_thuc_hien_dong: r.strike, bien_dong_ngu_y_pct: pc(r.iv, 0), muc_chung_pct: pc(r.peerIv, 0), gia_so_muc_chung_pct: pc(r.peer) }; }), thieu: miss,
      luu_y: K.cwLate(x.m.day, now, ['Giả định biến động ngụ ý giữ như hiện tại, đã trừ phí ' + rnd(CFG.fee * 100, 2) + '% mỗi chiều và thuế ' + rnd(CFG.tax * 100, 2) + '%. Đây là phép tính theo nhận định người hỏi đưa ra, không phải dự báo.', 'gia_so_muc_chung_pct âm là rẻ hơn các chứng quyền cùng cổ phiếu.']) }, K.cwSrc(x.m));
  }
  async function scenario(a, now) {
    const s = String(a.ma || '').trim().toUpperCase(); if (!/^C[A-Z0-9]{3}\d{4}$/.test(s)) throw bad('kich_ban cần ma là một mã chứng quyền, ví dụ CHPG2640.');
    const x = await live(a, now), r = x.rows.find(function (y) { return y.sym === s; }); if (!r) throw bad(s + ' không có trong danh sách chứng quyền đang giao dịch phiên ' + x.m.day + ' hoặc nguồn chưa có điều khoản.');
    if (!r.S || !(r.price > 0)) throw bad(s + ' hoặc cổ phiếu cơ sở ' + r.under + ' chưa có giá nên không tính được.');
    const buy = num(a.gia_mua_dong, r.price, 10, 1e6, 'gia_mua_dong'), sig = num(a.bien_dong_pct, null, 1, 500, 'bien_dong_pct'), sigma = sig != null ? sig / 100 : r.ivWeak || r.iv == null ? r.sigma : r.iv, q = r.days, days = Array.from(new Set([0, Math.round(q / 4), Math.round(q / 2), Math.round(q * 3 / 4), q]));
    if (!(sigma > 0)) throw bad('Chưa đủ giá quá khứ để ước biến động của ' + s + '. Đưa thêm bien_dong_pct.');
    const moves = [0.2, 0.15, 0.1, 0.05, 0, -0.05, -0.1, -0.15], t = W.scenario(r, { S: r.S, buy: buy, sigma: sigma, r: CFG.rate, now: x.m.at, moves: moves, days: days });
    const out = { chung_quyen: K.cwRow(r), gia_mua_dong: buy, bien_dong_dung_pct: pc(sigma, 0), theo_gia_va_thoi_gian: t.map(function (l, i) { return { co_so_thay_doi_pct: moves[i] * 100, gia_co_so_dong: Math.round(l[0].S), theo_ngay: l.map(function (c, j) { return { sau_so_ngay: days[j], gia_cw_dong: rnd(c.price, 0), lai_lo_pct: pc(c.pnl, 0) }; }) }; }) };
    if (a.thay_doi_pct != null || a.so_ngay != null) {
      const mv = num(a.thay_doi_pct, 10, -60, 100, 'thay_doi_pct'), d = Math.min(q, Math.round(num(a.so_ngay, 30, 0, 730, 'so_ngay'))), cost = num(a.von_trieu, 20, 0.1, 1e6, 'von_trieu') * 1e6, est = W.theoAt(r, r.S * (1 + mv / 100), q - d, sigma, CFG.rate), sell = cost / buy * est, net = sell - cost - cost * CFG.fee - sell * (CFG.fee + CFG.tax);
      out.neu = { co_so_thay_doi_pct: mv, sau_so_ngay: d, gia_cw_uoc_dong: Math.round(est), von_trieu: cost / 1e6, lai_lo_trieu: tr(net), lai_lo_pct: pc(net / cost), mua_thang_co_phieu_trieu: tr(cost * mv / 100), mat_toi_da_trieu: tr(cost) };
    }
    return Object.assign(x.head, out, { thieu: [], luu_y: K.cwLate(x.m.day, now, ['Giá ước theo Black-Scholes, biến động giữ nguyên. Bảng theo giá và thời gian chưa trừ phí thuế; mục neu đã trừ.', 'Cột ngày cuối là lúc đáo hạn.']) }, K.cwSrc(x.m));
  }

  // ---------- Kiểm chứng chứng quyền trên quá khứ ----------
  const HOLD = C.HOLDS, dayIso = function (d) { return new Date(d * 86400000).toISOString().slice(0, 10); };
  function unpack(o, hold) { // dựng lại đúng dạng VST.cwStudy cần: mỗi lần mua có ngày, mã, nhóm từng yếu tố và lãi
    const k = o.holds.indexOf(hold), rows = [], rets = [], g = function (c) { const r = {}; C.FACTORS.forEach(function (f, i) { r[f.id] = c[i] === '-' ? null : f.groups[+c[i]][0]; }); return r; };
    o.r.split(';').forEach(function (t) { const p = t.split(','); if (p.length < 3 + o.holds.length) return; rows.push({ day: o.days[+p[0]], sym: o.syms[+p[1]], g: g(p[2]) }); rets.push(p[3 + k] === '' ? null : +p[3 + k] / 1000); });
    return { set: { rows: rows }, rets: rets, today: o.t.map(function (t) { return { sym: t[0], g: g(t[1]), price: t[2], avg: t[3], days: t[4] }; }) };
  }
  const label = function (f) { return Object.keys(f).map(function (id) { const x = C.FACTORS.find(function (y) { return y.id === id; }); return x.label + ': ' + x.groups.find(function (g) { return g[0] === f[id]; })[1]; }); };
  async function study(a, now) {
    const s = await K.scanSession(a.ngay), l = await K.scanParts(s, 'eq.kcw'); if (!l.length) throw bad('Phiên ' + s.day + ' chưa có phần kiểm chứng chứng quyền (phần này tính sau giờ đóng cửa, có từ phiên 29/12/2026).');
    const hold = a.giu_phien == null ? 5 : +a.giu_phien; if (HOLD.indexOf(hold) < 0) throw bad('giu_phien là ' + HOLD.join(', ') + '.');
    const f = {}, own = a.dieu_kien && typeof a.dieu_kien === 'object' && !Array.isArray(a.dieu_kien) ? a.dieu_kien : {};
    Object.keys(own).forEach(function (k) { const x = C.FACTORS.find(function (y) { return y.id === k; }); if (!x) throw bad('Không có yếu tố "' + k.slice(0, 20) + '". Các yếu tố: ' + C.FACTORS.map(function (y) { return y.id; }).join(', ') + '.'); if (own[k] == null) return; if (!x.groups.some(function (g) { return g[0] === own[k]; })) throw bad(x.label + ' nhận: ' + x.groups.map(function (g) { return g[0] + ' = ' + g[1]; }).join('; ') + '.'); f[k] = own[k]; });
    const o = l[0].o, d = unpack(o, hold), R = function (r) { return { so_lan: r.n, lai_tb_pct: pc(r.avg), lan_giua_pct: pc(r.med), ty_le_thang_pct: pc(r.win, 0), so_mua_bat_ky_cung_ngay_diem_pct: pc(r.excess), nua_dau_pct: pc(r.half[0]), nua_sau_pct: pc(r.half[1]), ket_luan: C.verdict(r, hold).text }; };
    const all = C.test(d.set, d.rets, {}, hold), has = Object.keys(f).length, out = { tinh_den: s.day, tu_ngay: dayIso(o.days[0]), so_ma: o.count, giu_phien: hold, mua_bat_ky: R(all) };
    if (has) { const r = C.test(d.set, d.rets, f, hold); out.dieu_kien = label(f); out.mua_dung_dieu_kien = Object.assign(R(r), { mot_phan_muoi_xau_nhat_pct: pc(r.p10, 0), mot_phan_muoi_tot_nhat_pct: pc(r.p90, 0) }); out.dang_dat = d.today.filter(function (x) { return C.match(x, f); }).slice(0, 30).map(function (x) { return { ma: x.sym, gia_dong: x.price, gtgd_tb20_trieu: x.avg, so_ngay_con: x.days }; }); }
    else {
      out.tung_yeu_to = C.table(d.set, d.rets, hold).map(function (t) { return { yeu_to: t.id, ten: t.label, nhom: t.rows.map(function (g) { return Object.assign({ gia_tri: g.id, ten: g.label }, R(g.r)); }) }; });
      const b = C.search(d.set, d.rets, hold); if (b) out.bo_tot_nhat = { cach_lam: 'thử ' + b.tried + ' bộ 1 đến 2 điều kiện trên giai đoạn tới ' + dayIso(b.cut) + ', lấy bộ tốt nhất rồi đo lại từ ' + dayIso(b.from), mua_bat_ky_luc_do_lai_pct: pc(b.base.b.avg), bo: b.list.map(function (x) { return { dieu_kien: label(x.filter), luc_chon_pct: pc(x.a.avg), do_lai_pct: x.b.n < 30 ? null : pc(x.b.avg), do_lai_so_lan: x.b.n, do_lai_thang_pct: pc(x.b.win, 0) }; }) };
    }
    return Object.assign(out, { thieu: [], luu_y: ['Mỗi lần mua: giá mở cửa phiên sau cộng 10 đồng, bán giá đóng cửa sau ' + hold + ' phiên, đã trừ phí và thuế, không cắt lỗ (trang web có thêm ô cắt lỗ).', 'Chỉ tính mã khớp trung bình từ ' + o.min / 1e6 + ' triệu đồng mỗi phiên và còn niêm yết, không có mã đã đáo hạn nên kết quả có thể đẹp hơn thực tế.', 'Đo trong một giai đoạn ngắn, không phải lời khuyên mua.'], nguon: K.SOURCE });
  }

  // ---------- Phái sinh ----------
  const bars = async function (s, days, now) { const l = await K.bars(s, K.addDays(K.vnNow(now).date, -days), now); if (l.length < 60) throw new Error('thiếu nến ' + s); return l; };
  const cost0 = function (p) { const t = F.trade({ side: 'long', entry: p, exit: p, qty: 1, mult: D.multiplier, margin: D.margin, fee: D.feePerContract, taxRate: D.taxRate, call: 0.8 }); return (t.fees + t.tax) / D.multiplier + 0.2; };
  async function habits(a, now) {
    const got = await Promise.all([bars('VN30F1M', CFG.futuresDays, now), bars('VN30', CFG.futuresDays, now)]), shut = function (l) { return K.closed(l, now); }, f1 = shut(got[0]), ix = shut(got[1]), cost = cost0(f1[f1.length - 1].close), out = {};
    [['trong_phien', 'day', 'mua lúc mở cửa, bán lúc đóng cửa'], ['qua_dem', 'night', 'mua lúc đóng cửa, bán lúc mở cửa hôm sau'], ['ca_ngay', 'full', 'mua lúc đóng cửa, bán lúc đóng cửa hôm sau']].forEach(function (m) {
      const h = F.habits(f1, ix, m[1], cost); if (!h) return; const c = h.curve[h.curve.length - 1];
      out[m[0]] = { cach_giu: m[2], cong_don_diem: rnd(c[m[1]], 0), dieu_kien: h.rows.map(function (r) { return { ten: r.label, so_lan: r.n, trung_binh_diem: rnd(r.points, 1), ty_le_tang_pct: pc(r.up, 0), t: rnd(r.t, 1), nghieng: r.side === 'long' ? 'mua' : r.side === 'short' ? 'bán' : null }; }) };
    });
    return Object.assign({ hop_dong: 'VN30F1M', tu_ngay: K.dayOf(f1[0].time), den_ngay: K.dayOf(f1[f1.length - 1].time), so_phien: f1.length, phi_moi_vong_diem: rnd(cost, 1) }, out, { thieu: Object.keys(out).length ? [] : ['Chưa đủ lịch sử'], luu_y: ['Chỉ ghi "nghiêng mua" hoặc "nghiêng bán" khi lệch đủ rõ (t từ 2, hai nửa thời gian cùng chiều, hơn phí); còn lại là chưa đủ để dùng.'], nguon: K.SOURCE });
  }
  async function expiry(a, now) {
    const got = await Promise.all([bars('VN30F1M', CFG.futuresDays, now), bars('VN30', CFG.futuresDays, now)]), ix = K.closed(got[1], now), s = F.expiryStudy(ix, 36); if (!s) throw new Error('thiếu lịch sử VN30');
    const g = F.byExpiry(F.basisSeries(K.closed(got[0], now), ix, true)), v = s.avg;
    return { ky_toi: F.contracts(now)[0].last, so_ky: s.list.length, vn30_ngay_dao_han: { thay_doi_tb_pct: pc(v.chg, 2), do_lon_tb_pct: pc(v.abs, 2), bien_do_tb_pct: pc(v.range, 2), nam_phien_sau_tb_pct: pc(v.next5, 2) }, vn30_ngay_thuong: { do_lon_tb_pct: pc(s.normal.abs, 2), bien_do_tb_pct: pc(s.normal.range, 2) },
      tung_ky: s.list.slice(0, 18).map(function (x) { return { ngay: x.date, vn30_thay_doi_pct: pc(x.chg, 2), bien_do_pct: pc(x.range, 2), nam_phien_sau_pct: pc(x.next5, 2) }; }), chenh_lech_theo_so_phien_con: g.map(function (x) { return { con_phien: x.left, do_lon_tb_diem: rnd(x.abs, 1), trung_binh_diem: rnd(x.mean, 1), so_lan: x.n }; }),
      thieu: [], luu_y: ['Chênh lệch = VN30F1M trừ VN30, tính bằng giá đóng cửa.'], nguon: K.SOURCE };
  }
  async function near(a, now) { if (a.gia_vao != null) return num(a.gia_vao, null, 100, 10000, 'gia_vao'); const l = await K.bars('VN30F1M', K.addDays(K.vnNow(now).date, -10), now); if (!l.length) throw bad('Chưa lấy được giá VN30F1M, đưa thêm gia_vao.'); return l[l.length - 1].close; }
  const margin = function (a) { return num(a.ky_quy_pct, D.margin * 100, 5, 100, 'ky_quy_pct') / 100; }, NOTE1 = '1 điểm = 100.000 đồng mỗi hợp đồng. Ký quỹ, phí và mức gọi bổ sung tùy công ty chứng khoán.';
  async function pnl(a, now) {
    const e = await near(a, now), side = K.oneOf(a.chieu, ['mua', 'ban'], 'mua', 'chieu') === 'ban' ? 'short' : 'long', q = num(a.so_hop_dong, 1, 1, 5000, 'so_hop_dong'), m = margin(a), o = { side: side, entry: e, qty: q, mult: D.multiplier, margin: m, fee: D.feePerContract, taxRate: D.taxRate, call: 0.8 }, t = F.trade(Object.assign({ exit: num(a.gia_ra, e, 100, 10000, 'gia_ra') }, o));
    return { chieu: side === 'long' ? 'mua' : 'bán', gia_vao: e, gia_ra: num(a.gia_ra, null, 100, 10000, 'gia_ra'), so_hop_dong: q, lai_lo_sau_phi_trieu: tr(t.net), tren_ky_quy_pct: pc(t.roe), ky_quy_trieu: tr(t.deposit), gia_tri_hop_dong_trieu: tr(t.notional), phi_thue_trieu: rnd((t.fees + t.tax) / 1e6, 2), gia_hoa_von: rnd(t.be, 1), ky_quy_con_80pct_tai: rnd(t.call, 1), mat_het_ky_quy_tai: rnd(t.zero, 1),
      neu_di_them: [-30, -20, -10, -5, 5, 10, 20, 30].map(function (x) { const y = F.trade(Object.assign({ exit: e + x }, o)); return { diem: x, lai_lo_trieu: tr(y.net), tren_ky_quy_pct: pc(y.roe, 0) }; }), thieu: [], luu_y: [NOTE1], nguon: 'Công thức của trang Phái sinh; giá VN30F1M ' + K.SOURCE };
  }
  async function size(a, now) {
    const p = await near(a, now), stop = num(a.gia_cat_lo, null, 100, 10000, 'gia_cat_lo'); if (stop == null) throw bad('so_hop_dong cần gia_cat_lo (điểm), von_trieu và tùy chọn rui_ro_pct.');
    const cap = num(a.von_trieu, 100, 1, 1e7, 'von_trieu'), risk = num(a.rui_ro_pct, 2, 0.1, 100, 'rui_ro_pct'), use = num(a.dung_von_pct, 70, 1, 100, 'dung_von_pct'), s = F.sizing({ capital: cap * 1e6, price: p, margin: margin(a), use: use / 100, risk: risk / 100, stop: stop, mult: D.multiplier, fee: D.feePerContract });
    return { gia_vao: p, gia_cat_lo: stop, von_trieu: cap, rui_ro_pct: risk, dung_von_pct: use, toi_da_hop_dong: s.n, theo_ky_quy: s.byMargin, theo_muc_chiu_lo: s.byRisk, ky_quy_moi_hop_dong_trieu: tr(s.perMargin), lo_moi_hop_dong_trieu: rnd(s.lossPer / 1e6, 2), gia_tri_vi_the_trieu: tr(s.notional), don_bay: rnd(s.leverage, 2), thieu: [], luu_y: [NOTE1, 'Lấy số nhỏ hơn giữa hai cách tính.'], nguon: 'Công thức của trang Phái sinh' };
  }
  async function hedge(a, now) {
    const v = num(a.danh_muc_trieu, null, 1, 1e8, 'danh_muc_trieu'); if (v == null) throw bad('phong_ho cần danh_muc_trieu (giá trị danh mục cổ phiếu, triệu đồng).');
    const p = await near(a, now), h = F.hedge({ value: v * 1e6, beta: num(a.beta, 1, -5, 5, 'beta'), target: num(a.beta_muc_tieu, 0.3, -5, 5, 'beta_muc_tieu'), price: p, mult: D.multiplier, margin: margin(a) });
    return { gia_vn30f1m: p, danh_muc_trieu: v, viec: h.n >= 0 ? 'bán' : 'mua', so_hop_dong: Math.abs(h.n), beta_sau: rnd(h.betaAfter, 2), ky_quy_trieu: tr(h.deposit), neu_vn30: [-0.1, -0.05, -0.03, 0.03, 0.05, 0.1].map(function (x) { const r = h.drop(x); return { thay_doi_pct: x * 100, co_phieu_trieu: tr(r.stocks), phai_sinh_trieu: tr(r.futures), con_lai_trieu: tr(r.net) }; }), thieu: [], luu_y: ['Giả định cổ phiếu đi đúng theo beta và chênh lệch với VN30 không đổi.', NOTE1], nguon: 'Công thức của trang Phái sinh' };
  }

  const XEM = { theo_nhan_dinh: ['chọn chứng quyền theo nhận định cổ phiếu cơ sở (co_so, thay_doi_pct, so_ngay)', pick], kich_ban: ['lãi lỗ một chứng quyền theo giá và thời gian (ma)', scenario], kiem_chung: ['mua chứng quyền kiểu nào thì từng có lãi, đo ~400 ngày (giu_phien, dieu_kien)', study],
    thoi_quen: ['thói quen giá VN30F1M: trong phiên, qua đêm, theo thứ', habits], dao_han: ['VN30 và chênh lệch quanh các ngày đáo hạn phái sinh', expiry], lai_lo: ['lãi lỗ một lệnh phái sinh (chieu, gia_vao, gia_ra, so_hop_dong)', pnl], so_hop_dong: ['số hợp đồng theo vốn và cắt lỗ (von_trieu, gia_cat_lo)', size], phong_ho: ['số hợp đồng để phòng hộ danh mục (danh_muc_trieu, beta)', hedge] };
  const n = function (d) { return { type: 'number', description: d }; }, cond = {}; C.FACTORS.forEach(function (f) { cond[f.id] = { type: 'string', enum: f.groups.map(function (g) { return g[0]; }), description: f.label + ': ' + f.groups.map(function (g) { return g[0] + ' = ' + g[1]; }).join('; ') }; });
  M.add([{ name: 'chung_quyen_phan_tich', title: 'Chọn, kiểm chứng chứng quyền và máy tính phái sinh', run: function (a, now) { const x = XEM[a.xem]; if (!x) throw bad('xem là một trong: ' + Object.keys(XEM).map(function (k) { return k + ' (' + XEM[k][0] + ')'; }).join('; ') + '.'); return x[1](a, now); },
    description: 'Phần tính toán của trang Chứng quyền & Phái sinh, chọn bằng xem: ' + Object.keys(XEM).map(function (k) { return k + ' = ' + XEM[k][0]; }).join('; ') + '. Tra giá, lọc mã thì dùng chung_quyen, phai_sinh.',
    inputSchema: K.obj({ xem: { type: 'string', enum: Object.keys(XEM), description: 'Mục cần xem' }, ma: str('kich_ban: mã chứng quyền'), co_so: str('theo_nhan_dinh: mã cổ phiếu cơ sở'), thay_doi_pct: n('Cổ phiếu cơ sở tăng (dương) hoặc giảm (âm) bao nhiêu %'), so_ngay: n('Sau bao nhiêu ngày lịch (30)'), von_trieu: n('Vốn, triệu đồng'), gtgd_tu_trieu: n('theo_nhan_dinh: khớp mỗi phiên từ bao nhiêu triệu (50)'), gia_mua_dong: n('kich_ban: giá mua, bỏ trống là giá hiện tại'), bien_dong_pct: n('kich_ban: biến động dùng để ước giá, bỏ trống là mức ngụ ý hiện tại'),
      giu_phien: { type: 'integer', enum: HOLD, description: 'kiem_chung: giữ bao nhiêu phiên (5)' }, dieu_kien: { type: 'object', additionalProperties: false, properties: cond, description: 'kiem_chung: ghép các yếu tố lúc mua; bỏ trống thì trả bảng mọi yếu tố và bộ tốt nhất' }, chieu: { type: 'string', enum: ['mua', 'ban'], description: 'lai_lo: chiều lệnh' }, gia_vao: n('Phái sinh: giá vào, điểm; bỏ trống là giá VN30F1M mới nhất'), gia_ra: n('lai_lo: giá ra'), so_hop_dong: n('lai_lo: số hợp đồng'), gia_cat_lo: n('so_hop_dong: giá cắt lỗ, điểm'), rui_ro_pct: n('% vốn chịu lỗ (2)'), dung_von_pct: n('% vốn dùng ký quỹ tối đa (70)'), ky_quy_pct: n('Tỷ lệ ký quỹ (20)'), danh_muc_trieu: n('phong_ho: giá trị danh mục'), beta: n('phong_ho: beta danh mục (1)'), beta_muc_tieu: n('phong_ho: beta muốn còn (0,3)'),
      so_dong: { type: 'integer', minimum: 1, maximum: 40, description: 'theo_nhan_dinh: số mã (10)' }, ngay: str('Phiên cần xem, dạng 2026-12-28; bỏ trống là phiên gần nhất') }, ['xem']) }]);
})(typeof window !== 'undefined' ? window : globalThis);
