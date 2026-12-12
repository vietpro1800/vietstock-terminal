// Định giá cơ bản nhiều phương pháp — hàm thuần, không DOM, không mạng; chạy được cả trong Node.
// Dùng số liệu file FiinPro đã nạp (qua VST.powerrank) + giá hiện tại; beta tính từ nến ngày của mã và VN-Index.
//
// Các phương pháp (giá trị ra đồng / cổ phiếu):
//   pe     — P/E so sánh:  EPS (LNST 4 quý gần nhất / số CP) × P/E trung vị các mã cùng ngành ICB cấp 2
//            (ngân hàng: các ngân hàng trong file). Chỉ lấy mã có 0 < P/E ≤ peMax; ít hơn minPeers mã → trung vị cả file.
//   pb     — P/B so sánh:  BVPS × P/B trung vị cùng nhóm (0 < P/B ≤ pbMax).
//   graham — Graham có tăng trưởng (bản sửa 1974):  EPS × (base + mult × g) × yRef / Y, g = tăng trưởng kép LNST từ năm
//            Y−3 tới 12 tháng gần nhất (tính bằng %, chặn trong [gMin, gMax]); LNST đầu kỳ ≤ 0 → g = gMin.
//            Y = lợi suất trái phiếu DN hạng cao ≈ rf + spread (không thấp hơn yRef). Không dùng cho ngân hàng.
//   ri     — Thu nhập thặng dư (P/B hợp lý theo ROE):  BVPS × (ROE − g) / (r − g), chặn P/B trong [0, riPbMax].
//            ROE = trung bình các kỳ (4 năm + 12 tháng gần nhất) của LNST / VCSH bình quân. ROE ≤ g → không tính.
//            r = chi phí vốn chủ = rf + beta × mrp (CAPM). beta = hồi quy lợi suất ngày của mã theo VN-Index (~1 năm),
//            điều chỉnh Blume (0,67 × beta + 0,33), chặn [betaMin, betaMax]; thiếu dữ liệu → beta = 1. r không thấp hơn rMin.
//   ev     — EV/EBITDA so sánh: EBITDA 12 tháng (EBIT lõi = LN gộp − CPBH − CPQL, + khấu hao) × EV/EBITDA trung vị ngành
//            (EV = vốn hóa + nợ vay − tiền − đầu tư TC ngắn hạn + lợi ích CĐKKS; 0 < bội số ≤ evMax), trừ nợ ròng, chia số CP.
//   dcf    — DCF dòng tiền tự do doanh nghiệp (FCFF) 5 năm, giả định suy từ lịch sử (không có dự phóng của chuyên viên):
//            tăng trưởng doanh thu kép lịch sử (chặn [gMin, gMax]) giảm dần đều về g dài hạn ở năm 5; biên EBIT, khấu hao,
//            đầu tư TSCĐ = trung bình % doanh thu các kỳ; vốn lưu động = (TSNH − tiền − ĐTTC ngắn hạn) − (nợ NH − vay NH),
//            giữ % doanh thu kỳ gần nhất; thuế = chi phí thuế / LNTT trung bình (chặn 0–25%).
//            WACC = E/(D+E) × r + D/(D+E) × Kd × (1 − thuế), Kd = chi phí lãi vay / nợ vay (chặn); giá trị cuối kỳ Gordon.
//            Bỏ qua khi: ngành loại trừ, biên EBIT ≤ 0, dòng tiền tự do lịch sử (CFO − capex) âm ≥ maxNegFcf năm, thiếu số liệu.
//            Ghi đè tăng trưởng / biên EBIT theo mã qua input.overrides.
//            Năm cuối (giá trị cuối kỳ) chuẩn hóa: đầu tư TSCĐ không thấp hơn khấu hao (đang tăng trưởng thì phải tái đầu tư).
//   fcfe   — DCF dòng tiền cho cổ đông (FCFE), cùng dự phóng với FCFF:
//            FCFE = LNST cổ đông công ty mẹ + khấu hao − tăng vốn lưu động − đầu tư TSCĐ + vay nợ ròng,
//            LNST = (EBIT − lãi vay) × (1 − thuế), lãi vay = Kd × nợ vay đầu năm, nợ vay giữ tỷ lệ trên doanh thu (vay ròng
//            = phần nợ tăng theo doanh thu; năm cuối nợ tăng đúng g dài hạn, không trả nợ mãi mãi), tỷ lệ công ty mẹ = LNST mẹ / LNST.
//            Chiết khấu bằng chi phí vốn chủ r; giá trị vốn chủ = PV FCFE 5 năm + PV giá trị cuối kỳ + tiền và ĐTTC ngắn hạn
//            (LNST dự phóng không gồm thu nhập tài chính nên cộng tiền như cầu nối FCFF). Bỏ qua cùng điều kiện với FCFF.
//            Ngân hàng (id 'fcfe', tên "Thu nhập thặng dư"): dự phóng 5 năm theo ROE / tăng trưởng tài sản (bankFcfe),
//            giá trị = VCSH hiện tại + PV thu nhập thặng dư (LNST − r × VCSH đầu kỳ) + PV giá trị cuối kỳ. Trùng về lý thuyết
//            với FCFE = LNST − VCSH giữ lại (clean surplus), nên ngân hàng không tính thêm FCFE riêng; còn 'ri' 1 giai đoạn
//            đổi tên "P/B hợp lý theo ROE" và vẫn tính vào trung bình.
//            Ngân hàng: FCFE = LNST − phần VCSH giữ lại để tài sản tăng trưởng (giữ tỷ lệ VCSH/tổng tài sản):
//            LNST = ROE bình quân × VCSH đầu năm, VCSH tăng theo tăng trưởng tổng tài sản lịch sử (chặn ≤ ROE) giảm dần về g.
//   ddm    — Chiết khấu cổ tức 2 giai đoạn: cổ tức tiền mặt/CP 12 tháng tăng theo tăng trưởng bền vững
//            ROE × (1 − tỷ lệ chi trả) (chặn [0, dcf.gMax]) giảm dần đều về g dài hạn ở năm 5, sau đó Gordon.
//            Chỉ mã trả cổ tức ≥ minYears năm (năm có tiền cổ tức ≥ minYearPayout × LNST) và tỷ lệ chi trả hợp lý (0 < cổ tức / LNST công ty mẹ ≤ maxPayout).
// Chất lượng lợi nhuận (không phải phương pháp): Σ CFO / Σ LNST các năm; thấp → cảnh báo trong đoạn văn.
// EPS, BVPS, ROE theo phần cổ đông công ty mẹ (VST.powerrank._.parentNi / parentEq).
// Tổng hợp = bình quân có trọng số các phương pháp tính được (trọng số chia lại khi thiếu); khoảng = thấp nhất – cao nhất.
// Biên an toàn = giá trị tổng hợp / thị giá − 1. Tham số mặc định ở VST.config.powerrank.valuation.
window.VST = window.VST || {};

(function () {
  function median(a) {
    const b = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y);
    if (!b.length) return null;
    const m = b.length >> 1;
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  }
  function mean(a) {
    const b = a.filter((x) => x != null && isFinite(x));
    return b.length ? b.reduce((s, x) => s + x, 0) / b.length : null;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  // Số nhập tay hợp lệ (null/'' → null).
  function num1(x) { return x != null && x !== '' && isFinite(x) ? Number(x) : null; }
  // Khóa giả định nhập tay của chiết khấu cổ tức (tách khỏi DCF).
  const DDM_KEYS = ['dg', 'dp', 'dgL', 'dr'];
  // Có giả định nhập tay nào không (số đơn hoặc mảng theo năm); keys = chỉ xét các khóa này, bỏ trống = mọi khóa trừ cổ tức.
  function isManual(ov, keys) {
    return Object.keys(ov || {}).filter((k) => (keys ? keys.indexOf(k) >= 0 : DDM_KEYS.indexOf(k) < 0)).some((k) => (Array.isArray(ov[k]) ? ov[k].some((x) => num1(x) != null) : num1(ov[k]) != null));
  }

  // Beta theo lợi suất ngày, ghép theo thời gian. bars/index: [{ time, close }]. Trả về { raw, adj, n } hoặc null.
  function beta(bars, index, opts) {
    opts = opts || {};
    const days = opts.days || 250;
    if (!bars || !index || bars.length < 3 || index.length < 3) return null;
    const idx = {};
    index.forEach((b) => { idx[b.time] = b.close; });
    const pts = bars.filter((b) => idx[b.time] > 0 && b.close > 0).slice(-(days + 1));
    const xs = [], ys = [];
    for (let i = 1; i < pts.length; i++) {
      xs.push(idx[pts[i].time] / idx[pts[i - 1].time] - 1);
      ys.push(pts[i].close / pts[i - 1].close - 1);
    }
    if (xs.length < (opts.minObs || 60)) return null;
    const mx = mean(xs), my = mean(ys);
    let cov = 0, vx = 0;
    for (let i = 0; i < xs.length; i++) { cov += (xs[i] - mx) * (ys[i] - my); vx += (xs[i] - mx) * (xs[i] - mx); }
    if (!(vx > 0)) return null;
    const raw = cov / vx;
    const shrink = opts.shrink == null ? 0.67 : opts.shrink;
    const adj = clamp(shrink * raw + (1 - shrink), opts.min == null ? 0.5 : opts.min, opts.max == null ? 2 : opts.max);
    return { raw: raw, adj: adj, n: xs.length };
  }

  // Nhóm so sánh và trung vị P/E, P/B.
  function peers(row, result, kind, cfg) {
    const ok = (r, k, max) => r[k] != null && r[k] > 0 && r[k] <= max;
    const others = result.rows.filter((r) => r.symbol !== row.symbol);
    let group = kind === 'bank' ? others : others.filter((r) => r.sector === row.sector);
    let scope = kind === 'bank' ? 'các ngân hàng trong file' : 'ngành ' + row.sector;
    const pe = (g) => g.filter((r) => ok(r, 'pe', cfg.peMax)).map((r) => r.pe);
    const pb = (g) => g.filter((r) => ok(r, 'pb', cfg.pbMax)).map((r) => r.pb);
    let pes = pe(group), pbs = pb(group);
    let fallback = false;
    if (pes.length < cfg.minPeers || pbs.length < cfg.minPeers) {
      group = others; fallback = true;
      scope = kind === 'bank' ? 'các ngân hàng trong file' : 'toàn bộ mã trong file (ngành ít mã so sánh)';
      pes = pe(group); pbs = pb(group);
    }
    return { pe: median(pes), pb: median(pbs), nPe: pes.length, nPb: pbs.length, scope: scope, fallback: fallback, group: group };
  }

  function prep(company, result, kind) {
    const pr = VST.powerrank;
    return pr && company ? pr._.prepare(company, result.period, pr.MODELS[kind]) : null;
  }
  function niPar(P, p) { const x = VST.powerrank._.parentNi(P, p); return x ? x.v : null; }
  function eqPar(P, p) { return VST.powerrank._.parentEq(P, p); }
  const hasL = (P) => P.periods.indexOf('L') >= 0;
  // Kỳ gốc: 12 tháng gần nhất nếu có chỉ tiêu key, không thì năm Y.
  function basePeriod(P, Y, key) { return hasL(P) && P.get('L', key) != null ? 'L' : String(Y); }
  // Số năm từ cuối năm y0 tới cuối kỳ p.
  function yearsBetween(P, y0, p) { return (p === 'L' && P.ttmEnd ? P.ttmEnd.y + P.ttmEnd.q / 4 : Number(p) + 1) - (y0 + 1); }

  // Tăng trưởng LNST kép và ROE trung bình (phần công ty mẹ) từ số liệu theo kỳ (VST.powerrank).
  function history(P, Y) {
    if (!P) return { g: null, roe: null, roeL: null };
    const roes = P.periods.map(function (p) {
      const ni = niPar(P, p), e1 = eqPar(P, p), e0 = eqPar(P, p === 'L' ? String(Y) : String(Number(p) - 1));
      const eq = e1 == null ? null : e0 == null ? e1 : (e0 + e1) / 2;
      return ni != null && eq > 0 ? ni / eq : null;
    });
    const n0 = niPar(P, String(Y - 3));
    const B = basePeriod(P, Y, 'ni');
    const n1 = niPar(P, B), yrs = yearsBetween(P, Y - 3, B);
    const g = n0 > 0 && n1 > 0 && yrs > 0 ? Math.pow(n1 / n0, 1 / yrs) - 1 : null;
    return { g: g, gFrom: Y - 3, roe: mean(roes), roeL: roes[roes.length - 1], n0: n0, n1: n1 };
  }

  // Số dư nợ vay, tiền + đầu tư ngắn hạn, lợi ích CĐKKS ở kỳ p (thiếu ô → 0; known = có ít nhất một cột nợ vay hoặc tiền).
  function balances(P, p) {
    const g = (k) => P.get(p, k);
    const known = g('std') != null || g('ltd') != null || g('cash') != null;
    return { known: known, debt: (g('std') || 0) + (g('ltd') || 0), cash: (g('cash') || 0) + (g('sti') || 0), mi: Math.max(0, g('mi') || 0) };
  }
  function ebitda(P, p) {
    const e = P.get(p, 'ebit'), d = P.get(p, 'dep');
    return e == null || d == null ? null : e + Math.abs(d);
  }

  // EV/EBITDA của mọi mã cùng kết quả chấm (tính một lần cho mỗi result).
  const evCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  function evTable(result, companies, kind, cfg) {
    if (evCache && evCache.has(result)) return evCache.get(result);
    const bySym = {};
    (companies || []).forEach((c) => { bySym[c.symbol] = c; });
    const Y = result.period.year;
    const out = {};
    result.rows.forEach(function (r) {
      const c = bySym[r.symbol];
      if (!c || !(r.cap > 0) || (cfg.dcf.excludeSectors || []).indexOf(r.sector) >= 0) return;
      const P = prep(c, result, kind);
      const B = basePeriod(P, Y, 'dep');
      const eb = ebitda(P, B), bl = balances(P, B);
      if (!(eb > 0) || !bl.known) return;
      const ev = r.cap + bl.debt - bl.cash + bl.mi;
      const m = ev / eb;
      if (m > 0 && m <= cfg.evMax) out[r.symbol] = { m: m, sector: r.sector };
    });
    if (evCache) evCache.set(result, out);
    return out;
  }

  function evMethod(row, P, Y, input, kind, cfg) {
    if (kind !== 'corp' || !P || !input.companies) return null;
    if ((cfg.dcf.excludeSectors || []).indexOf(row.sector) >= 0) {
      return { value: null, basis: 'Không áp dụng: ngành ' + row.sector + ' (nợ vay là vốn hoạt động, EBITDA không đại diện)', note: '' };
    }
    const tab = evTable(input.result, input.companies, kind, cfg);
    const others = Object.keys(tab).filter((k) => k !== row.symbol);
    let list = others.filter((k) => tab[k].sector === row.sector).map((k) => tab[k].m);
    let scope = 'ngành ' + row.sector;
    if (list.length < cfg.minPeers) { list = others.map((k) => tab[k].m); scope = 'toàn bộ mã trong file'; }
    const med = median(list);
    const B = basePeriod(P, Y, 'dep');
    const eb = ebitda(P, B), bl = balances(P, B);
    const sh = input.company.shares;
    let value = null, basis;
    if (!(eb > 0)) basis = P.get(B, 'dep') == null ? 'thiếu khấu hao: không áp dụng' : 'EBITDA âm: không áp dụng';
    else if (!bl.known) basis = 'thiếu số dư nợ vay / tiền: không áp dụng';
    else {
      value = sh > 0 && med ? (eb * med - bl.debt + bl.cash - bl.mi) / sh : null;
      basis = '(EBITDA ' + fmtB(eb) + ' × ' + fmtN(med, 1) + ' − nợ vay ' + fmtB(bl.debt) + ' + tiền & ĐTNH ' + fmtB(bl.cash) +
        (bl.mi ? ' − LICĐKKS ' + fmtB(bl.mi) : '') + ') / số CP';
    }
    return { value: value, basis: basis, note: 'EV/EBITDA trung vị ' + fmtN(med, 1) + ' (' + list.length + ' mã, ' + scope + ')', mult: med, ebitda: eb };
  }

  // DCF FCFF. ctx: { r (chi phí vốn chủ), gL, cap (vốn hóa đồng), shares, sector, overrides }.
  function dcf(P, Y, ctx, cfg) {
    const D = cfg.dcf;
    const no = (reason) => ({ value: null, reason: reason });
    if (!P) return no('thiếu số liệu');
    if ((D.excludeSectors || []).indexOf(ctx.sector) >= 0) return no('ngành ' + ctx.sector + ' không dùng DCF (dòng tiền theo dự án/hoạt động tài chính)');
    const yrs = [];
    for (let y = Y - 4; y <= Y; y++) yrs.push(String(y));
    const per = yrs.concat(hasL(P) ? ['L'] : []);
    const g = (p, k) => P.get(p, k);
    if (!per.some((p) => g(p, 'capex') != null) || !per.some((p) => g(p, 'dep') != null)) return no('thiếu khấu hao / đầu tư TSCĐ (cần file FiinPro bổ sung)');
    const B = basePeriod(P, Y, 'rev');
    const rev0 = g(B, 'rev');
    if (!(rev0 > 0)) return no('thiếu doanh thu');
    const bl = balances(P, B);
    if (!bl.known) return no('thiếu số dư nợ vay / tiền');
    // Dòng tiền tự do lịch sử theo năm.
    const fcfH = yrs.map((y) => (g(y, 'cfo') != null && g(y, 'capex') != null ? g(y, 'cfo') - Math.abs(g(y, 'capex')) : null)).filter((x) => x != null);
    const negYears = fcfH.filter((x) => x < 0).length;
    const ov = ctx.overrides || {};
    const manual = isManual(ov); // người dùng tự nhập giả định → không chặn theo dòng tiền lịch sử
    const gate = fcfH.length >= 3 && negYears >= D.maxNegFcf ? 'dòng tiền tự do âm ' + negYears + '/' + fcfH.length + ' năm (đang đầu tư lớn hoặc dòng tiền yếu)' : null;
    const ratio = (num, den) => mean(per.map((p) => { const a = num(p), b = den(p); return a != null && b > 0 ? a / b : null; }));
    const first = yrs.find((y) => g(y, 'rev') > 0);
    const n = first ? yearsBetween(P, Number(first), B) : 0;
    const gHist = first && n >= 2 ? Math.pow(rev0 / g(first, 'rev'), 1 / n) - 1 : null;
    const g1a = clamp(gHist == null ? 0 : gHist, D.gMin, D.gMax);
    const g1 = num1(ov.g) != null ? ov.g : g1a;
    const mHist = ratio((p) => g(p, 'ebit'), (p) => g(p, 'rev'));
    const m = num1(ov.m) != null ? ov.m : mHist;
    const taxH = ratio((p) => (g(p, 'tax') == null ? null : Math.max(0, -g(p, 'tax'))), (p) => g(p, 'pbt'));
    const taxA = clamp(taxH == null ? D.taxDefault : taxH, 0, D.taxMax);
    const tax = num1(ov.tax) != null ? clamp(ov.tax, 0, 0.5) : taxA;
    const capexPct = ratio((p) => (g(p, 'capex') == null ? null : Math.abs(g(p, 'capex'))), (p) => g(p, 'rev')) || 0;
    const depPct = ratio((p) => (g(p, 'dep') == null ? null : Math.abs(g(p, 'dep'))), (p) => g(p, 'rev')) || 0;
    const ca = g(B, 'ca'), cl = g(B, 'cl');
    const nwc = ca != null && cl != null ? (ca - (g(B, 'cash') || 0) - (g(B, 'sti') || 0)) - (cl - (g(B, 'std') || 0)) : 0;
    const nwcPct = nwc / rev0;
    const intB = g(B, 'int');
    const kdRaw = bl.debt > 0 && intB != null ? Math.abs(intB) / bl.debt : null;
    const kd = clamp(kdRaw == null ? D.kdDefault : kdRaw, D.kdMin, D.kdMax);
    const E = ctx.cap > 0 ? ctx.cap : null;
    if (!E) return no('chưa có giá');
    const wD = bl.debt / (bl.debt + E);
    const gLa = ctx.gL;
    const gL = num1(ov.gL) != null ? ov.gL : gLa;
    const waccOf = (tx) => (1 - wD) * ctx.r + wD * kd * (1 - tx);
    const waccRaw = waccOf(tax);
    const waccA = Math.max(waccOf(taxA), gLa + D.minSpread);
    const wacc = num1(ov.wacc) != null ? Math.max(ov.wacc, gL + D.minSpread / 2) : Math.max(waccRaw, gL + D.minSpread);
    const keA = Math.max(ctx.r, gLa + D.minSpread);
    const ke = num1(ov.ke) != null ? Math.max(ov.ke, gL + D.minSpread / 2) : Math.max(ctx.r, gL + D.minSpread);
    // Tỷ lệ LNST thuộc cổ đông công ty mẹ (cho FCFE).
    const niB = g(B, 'ni'), niPB = niPar(P, B);
    const ps = niB > 0 && niPB != null ? clamp(niPB / niB, 0, 1) : 1;
    // Giả định từng năm: số nhập tay (overrides.yg / ym / ydep / ycap / ynwc, phần tử t − 1) thay số tự động.
    const at = (k, t) => num1(Array.isArray(ov[k]) ? ov[k][t - 1] : null);
    const pick = (k, t, auto) => { const x = at(k, t); return x != null ? x : auto; };
    const prm = (t) => ({ m: pick('ym', t, m), dep: pick('ydep', t, depPct), cap: pick('ycap', t, capexPct), nwc: pick('ynwc', t, nwcPct) });
    // Một năm dự phóng: EBIT, thuế, khấu hao, đầu tư TSCĐ, tăng vốn lưu động → FCFF; lãi vay, LNST mẹ, vay ròng → FCFE.
    // Vốn lưu động = tỷ lệ × doanh thu (ΔVLĐ = VLĐ năm này − VLĐ năm trước); nợ vay tăng cùng tỷ lệ với doanh thu.
    // term = năm sau năm 5 (giá trị cuối kỳ): giữ tỷ lệ năm 5, đầu tư TSCĐ ≥ khấu hao.
    const year = function (r1, rev, debtPrev, nwcPrev, q, term) {
      const ebit = q.m * r1, tx = ebit * tax, dep = q.dep * r1, nwc1 = q.nwc * r1, dNwc = nwc1 - nwcPrev;
      const cap = term ? Math.max(q.cap, q.dep) * r1 : q.cap * r1;
      const debt = rev > 0 ? debtPrev * r1 / rev : debtPrev, netB = debt - debtPrev;
      const intr = kd * debtPrev, niP = (ebit - intr) * (1 - tax) * ps;
      return { rev: r1, ebit: ebit, tax: tx, dep: dep, capex: cap, dNwc: dNwc, nwc: nwc1, fcff: ebit - tx + dep - cap - dNwc,
        debt: debt, netB: netB, int: intr, niP: niP, fcfe: niP + dep - dNwc - cap + netB, m: q.m, depPct: q.dep, capPct: q.cap, nwcPct: q.nwc };
    };
    const gAt = (t, gT) => pick('yg', t, g1 + (gT - g1) * (t - 1) / 4);
    // Đường dự phóng 5 năm + năm cuối với tăng trưởng dài hạn gT.
    const path = function (gT) {
      let rev = rev0, debt = bl.debt, nw = nwcPct * rev0;
      const rows = [];
      for (let t = 1; t <= 5; t++) {
        const gt = gAt(t, gT);
        const y1 = Object.assign({ t: t, g: gt }, year(rev * (1 + gt), rev, debt, nw, prm(t), false));
        rows.push(y1);
        rev = y1.rev; debt = y1.debt; nw = y1.nwc;
      }
      return { rows: rows, last: year(rev * (1 + gT), rev, debt, nw, prm(5), true) };
    };
    const run = function (W, gT) {
      const pt = path(gT);
      let pv = 0;
      const rows = pt.rows.map(function (y) {
        const df = 1 / Math.pow(1 + W, y.t);
        pv += y.fcff * df;
        return Object.assign({}, y, { df: df, pv: y.fcff * df });
      });
      const tv = pt.last.fcff / (W - gT);
      const pvTv = tv / Math.pow(1 + W, 5);
      const ev = pv + pvTv;
      const eqv = ev - bl.debt + bl.cash - bl.mi;
      return { rows: rows, last: pt.last, sumPv: pv, tv: tv, ev: ev, pvTv: pvTv, eq: eqv, value: ctx.shares > 0 && eqv > 0 ? eqv / ctx.shares : null };
    };
    const runE = function (ke, gT) {
      const pt = path(gT);
      let pv = 0;
      const rows = pt.rows.map(function (y) {
        const df = 1 / Math.pow(1 + ke, y.t);
        pv += y.fcfe * df;
        return Object.assign({}, y, { dfE: df, pvE: y.fcfe * df });
      });
      const tv = pt.last.fcfe / (ke - gT);
      const pvTv = tv / Math.pow(1 + ke, 5);
      const eqv = pv + pvTv + bl.cash;
      return { rows: rows, last: pt.last, sumPv: pv, tv: tv, pvTv: pvTv, eq: eqv,
        value: ctx.shares > 0 && eqv > 0 && pt.last.fcfe > 0 ? eqv / ctx.shares : null };
    };
    const base = run(wacc, gL);
    const st = D.sensStep || 0.005;
    const waccs = [-2, -1, 0, 1, 2].map((k) => wacc + k * st), gs = [-2, -1, 0, 1, 2].map((k) => gL + k * st);
    const grid = waccs.map((W) => gs.map((gg) => (W - gg >= D.minSpread / 2 ? run(W, gg).value : null)));
    // FCFE: chiết khấu bằng chi phí vốn chủ (không thấp hơn g + minSpread).
    const bE = runE(ke, gL);
    const kes = [-2, -1, 0, 1, 2].map((k) => ke + k * st);
    const gridE = kes.map((K) => gs.map((gg) => (K - gg >= D.minSpread / 2 ? runE(K, gg).value : null)));
    // Chặn mềm: dòng tiền tự do âm nhiều năm / biên EBIT âm mà chưa nhập tay → vẫn trả giả định tự động để người dùng sửa.
    const soft = manual ? null : gate || (m == null || !(m > 0) ? 'biên EBIT âm' : null);
    if (soft) { base.value = null; bE.value = null; }
    const fcfe = {
      value: bE.value, ke: ke, gL: gL, ps: ps, sumPv: bE.sumPv, tv: bE.tv, pvTv: bE.pvTv, cash: bl.cash, eq: bE.eq, shares: ctx.shares,
      tvShare: bE.eq - bl.cash > 0 ? bE.pvTv / (bE.eq - bl.cash) : null, proj: bE.rows, last: bE.last,
      reason: bE.value != null ? null : soft || (bE.last.fcfe <= 0 ? 'FCFE năm cuối âm (lãi vay / đầu tư lớn hơn lợi nhuận)' : 'giá trị vốn chủ âm'),
      sens: { kes: kes, gs: gs, grid: soft ? gridE.map((r) => r.map(() => null)) : gridE },
    };
    return {
      fcfe: fcfe, last: base.last,
      value: base.value, reason: base.value == null ? soft || 'giá trị vốn chủ âm (nợ vay lớn hơn giá trị doanh nghiệp)' : null, gated: !!soft,
      g1: g1, gHist: gHist, m: m, mHist: mHist, tax: tax, capexPct: capexPct, depPct: depPct, nwcPct: nwcPct,
      kd: kd, wD: wD, wacc: wacc, waccRaw: waccRaw, gL: gL, ev: base.ev, tvShare: base.ev > 0 ? base.pvTv / base.ev : null,
      ke: num1(ov.ke) != null ? ke : ctx.r, cap: E, rev0: rev0, sumPv: base.sumPv, tv: base.tv, pvTv: base.pvTv, eq: base.eq, shares: ctx.shares,
      baseYear: B === 'L' && P.ttmEnd ? P.ttmEnd.y + (P.ttmEnd.q === 4 ? 0 : P.ttmEnd.q / 4) : Number(B), baseEnd: B === 'L' ? P.ttmEnd : null,
      debt: bl.debt, cash: bl.cash, mi: bl.mi, proj: base.rows, base: B, negYears: negYears, fcfYears: fcfH.length,
      overridden: { g: num1(ov.g) != null, m: num1(ov.m) != null }, sens: { waccs: waccs, gs: gs, grid: soft ? grid.map((r) => r.map(() => null)) : grid },
      inputs: corpInputs(), manual: manual, edits: editList(),
    };
    // Bảng giả định cho khung sửa tay: số đang dùng, số tự động, số lịch sử, ô đã nhập tay.
    function corpInputs() {
      const autoG = [1, 2, 3, 4, 5].map((t) => g1a + (gLa - g1a) * (t - 1) / 4);
      const rows = base.rows;
      const row = (k, used, auto, hist) => ({ key: k, used: used, auto: auto, hist: hist,
        edited: used.map((x, i) => at(k, i + 1) != null || (k === 'yg' && i === 0 && num1(ov.g) != null) || (k === 'ym' && num1(ov.m) != null)) });
      return {
        years: rows.map((y) => y.t),
        rows: [
          row('yg', rows.map((y) => y.g), autoG, gHist),
          row('ym', rows.map((y) => y.m), autoG.map(() => mHist), mHist),
          row('ydep', rows.map((y) => y.depPct), autoG.map(() => depPct), depPct),
          row('ycap', rows.map((y) => y.capPct), autoG.map(() => capexPct), capexPct),
          row('ynwc', rows.map((y) => y.nwcPct), autoG.map(() => nwcPct), nwcPct),
        ],
        scalars: [
          { key: 'gL', used: gL, auto: gLa, edited: num1(ov.gL) != null },
          { key: 'tax', used: tax, auto: taxA, hist: taxH, edited: num1(ov.tax) != null },
          { key: 'wacc', used: wacc, auto: waccA, edited: num1(ov.wacc) != null },
          { key: 'ke', used: ke, auto: keA, edited: num1(ov.ke) != null },
        ],
      };
    }
    function editList() {
      const ins = corpInputs();
      return ins.rows.concat(ins.scalars.map((x) => ({ key: x.key, edited: [x.edited] })))
        .filter((r) => r.edited.some(Boolean)).map((r) => ({ key: r.key, years: r.edited.length > 1 ? r.edited.map((e, i) => (e ? i + 1 : 0)).filter(Boolean) : null }));
    }
  }

  // FCFE ngân hàng: LNST − phần VCSH giữ lại để tài sản tăng trưởng. ctx: { r, gL, shares, roe, overrides }.
  // overrides: yroe / yga (mảng 5 năm: ROE, tăng trưởng tài sản), gL, ke — số nhập tay thay số tự động.
  const BANK_FCFE = 'Thu nhập thặng dư'; // tên phương pháp 'fcfe' của ngân hàng (trình bày theo thu nhập thặng dư)
  const RI_BANK = 'P/B hợp lý theo ROE'; // tên phương pháp 'ri' (1 giai đoạn) của ngân hàng
  function bankFcfe(P, Y, ctx, cfg) {
    const D = cfg.dcf;
    if (!P) return { value: null, reason: 'thiếu số liệu' };
    const ov = ctx.overrides || {};
    const at = (k, t) => num1(Array.isArray(ov[k]) ? ov[k][t - 1] : null);
    const B = basePeriod(P, Y, 'ni');
    const gLa = ctx.gL, gL = num1(ov.gL) != null ? ov.gL : gLa;
    const E0 = eqPar(P, B), roeA = ctx.roe;
    const roeAt = (t) => { const x = at('yroe', t); return x != null ? x : roeA; };
    const roe = roeAt(5);
    if (!(E0 > 0)) return { value: null, reason: 'thiếu vốn chủ sở hữu' };
    if (!(ctx.shares > 0)) return { value: null, reason: 'thiếu số cổ phiếu' };
    if ([1, 2, 3, 4, 5].some((t) => roeAt(t) == null)) return { value: null, reason: 'thiếu ROE bình quân' };
    // Tăng trưởng tổng tài sản lịch sử (thiếu thì dùng VCSH), chặn [0, gMax] và không vượt ROE (không phát hành thêm).
    let first = null, key = 'ta';
    for (let y = Y - 4; y < Y; y++) if (P.get(String(y), 'ta') > 0) { first = y; break; }
    if (first == null) { key = 'eq'; for (let y = Y - 4; y < Y; y++) if (P.get(String(y), 'eq') > 0) { first = y; break; } }
    const nY = first != null ? yearsBetween(P, first, B) : 0;
    const last = P.get(B, key) != null ? P.get(B, key) : P.get(String(Y), key);
    const gHist = first != null && nY >= 2 && last > 0 ? Math.pow(last / P.get(String(first), key), 1 / nY) - 1 : null;
    const g1a = roeA == null ? 0 : Math.min(clamp(gHist == null ? gLa : gHist, 0, D.gMax), roeA);
    const g1 = roe == null ? g1a : Math.min(clamp(gHist == null ? gL : gHist, 0, D.gMax), roeA == null ? roe : roeA);
    const keA = Math.max(ctx.r, gLa + D.minSpread);
    const ke = num1(ov.ke) != null ? Math.max(ov.ke, gL + D.minSpread / 2) : Math.max(ctx.r, gL + D.minSpread);
    const gAt = (t, gT) => { const x = at('yga', t); return x != null ? x : g1 + (gT - g1) * (t - 1) / 4; };
    const run = function (K, gT) {
      let E = E0, pv = 0, pvRi = 0;
      const rows = [];
      for (let t = 1; t <= 5; t++) {
        const gt = gAt(t, gT), rt = roeAt(t);
        const ni = rt * E, E1 = E * (1 + gt), f = ni - (E1 - E), df = 1 / Math.pow(1 + K, t);
        const charge = K * E, ri = ni - charge; // thu nhập thặng dư = LNST − chi phí vốn chủ trên VCSH đầu kỳ
        pv += f * df; pvRi += ri * df;
        rows.push({ t: t, g: gt, roe: rt, eq0: E, ni: ni, dEq: E1 - E, fcfe: f, df: df, pv: f * df, charge: charge, ri: ri, pvRi: ri * df, eq1: E1 });
        E = E1;
      }
      const f6 = roe * E - E * gT, tv = f6 / (K - gT), pvTv = tv / Math.pow(1 + K, 5);
      const eqv = pv + pvTv;
      // Cùng giả định, cách trình bày thu nhập thặng dư: VCSH hiện tại + PV RI 5 năm + PV RI cuối kỳ ((ROE − r) × VCSH năm 5 tăng g).
      const ri6 = (roe - K) * E, riTv = ri6 / (K - gT), riPvTv = riTv / Math.pow(1 + K, 5);
      return { rows: rows, sumPv: pv, tv: tv, pvTv: pvTv, eq: eqv, eq5: E, f6: f6, value: eqv > 0 ? eqv / ctx.shares : null,
        ri: { e0: E0, sumPv: pvRi, ri6: ri6, tv: riTv, pvTv: riPvTv, eq: E0 + pvRi + riPvTv } };
    };
    const b = run(ke, gL);
    const st = D.sensStep || 0.005;
    const kes = [-2, -1, 0, 1, 2].map((k) => ke + k * st), gs = [-2, -1, 0, 1, 2].map((k) => gL + k * st);
    const ok = roe > gL;
    const grid = kes.map((K) => gs.map((gg) => (ok && K - gg >= D.minSpread / 2 && roe > gg ? run(K, gg).value : null)));
    if (!ok) b.value = null;
    const manual = isManual(ov);
    const ed = (k) => [1, 2, 3, 4, 5].map((t) => at(k, t) != null);
    const inputs = {
      years: b.rows.map((y) => y.t),
      rows: [
        { key: 'yroe', used: b.rows.map((y) => y.roe), auto: b.rows.map(() => roeA), hist: roeA, edited: ed('yroe') },
        { key: 'yga', used: b.rows.map((y) => y.g), auto: [1, 2, 3, 4, 5].map((t) => g1a + (gLa - g1a) * (t - 1) / 4), hist: gHist, edited: ed('yga') },
      ],
      scalars: [
        { key: 'gL', used: gL, auto: gLa, edited: num1(ov.gL) != null },
        { key: 'ke', used: ke, auto: keA, edited: num1(ov.ke) != null },
      ],
    };
    const edits = inputs.rows.concat(inputs.scalars.map((x) => ({ key: x.key, edited: [x.edited] })))
      .filter((r) => r.edited.some(Boolean)).map((r) => ({ key: r.key, years: r.edited.length > 1 ? r.edited.map((e, i) => (e ? i + 1 : 0)).filter(Boolean) : null }));
    return {
      value: b.value, reason: b.value != null ? null : !ok ? 'ROE ' + (manual ? 'năm 5' : 'bình quân') + ' không vượt tăng trưởng dài hạn' : 'giá trị vốn chủ âm',
      bank: true, ke: ke, gL: gL, roe: roe, g1: g1, gHist: gHist, gKey: key,
      e0: E0, proj: b.rows, sumPv: b.sumPv, tv: b.tv, pvTv: b.pvTv, eq: b.eq, f6: b.f6, shares: ctx.shares, eq5: b.eq5, ri: b.ri,
      riTvShare: b.ri.eq > 0 ? b.ri.pvTv / b.ri.eq : null,
      tvShare: b.eq > 0 ? b.pvTv / b.eq : null, base: B, sens: { kes: kes, gs: gs, grid: grid },
      inputs: inputs, manual: manual, edits: edits,
    };
  }

  // Chiết khấu cổ tức 2 giai đoạn. ctx: { r, gL, shares, roe, kind, overrides }.
  // overrides: dg / dp (mảng 5 năm: tăng trưởng EPS, tỷ lệ chi trả tiền mặt), dgL (tăng trưởng dài hạn), dr (chi phí vốn chủ).
  function ddm(P, Y, ctx, cfg) {
    const D = cfg.ddm;
    if (!P) return { value: null, reason: 'thiếu số liệu' };
    const ov = ctx.overrides || {};
    const manual = isManual(ov, DDM_KEYS);
    const at = (k, t) => num1(Array.isArray(ov[k]) ? ov[k][t - 1] : null);
    const yrs = [];
    for (let y = Y - 4; y <= Y; y++) yrs.push(String(y));
    const rows = yrs.map((y) => ({ d: P.get(y, 'div'), n: niPar(P, y) })).filter((x) => x.d != null);
    const paid = rows.map((x) => x.d);
    if (!paid.length) return { value: null, reason: 'thiếu cột cổ tức đã trả' };
    if (!(ctx.shares > 0)) return { value: null, reason: 'thiếu số cổ phiếu' };
    // Năm "có trả": tiền cổ tức ≥ minYearPayout × LNST công ty mẹ (bỏ khoản lẻ, vd cổ tức công ty con trả cổ đông thiểu số).
    const years = rows.filter((x) => Math.abs(x.d) > 0 && (!(x.n > 0) || Math.abs(x.d) >= D.minYearPayout * x.n)).length;
    const need = ctx.kind === 'bank' && D.minYearsBank ? D.minYearsBank : D.minYears;
    const B = basePeriod(P, Y, 'div');
    const divB = Math.abs(P.get(B, 'div') || 0);
    const dps = divB / ctx.shares;
    const niB = niPar(P, B);
    if (!(niB > 0)) return { value: null, reason: 'LNST công ty mẹ năm gốc âm' };
    const payout = divB / niB;
    // Chặn mềm (vẫn trả bảng giả định để người dùng tự nhập): trả cổ tức chưa đều, tỷ lệ chi trả bất thường.
    let gate = null;
    if (years < need) gate = 'trả cổ tức tiền mặt ' + years + '/' + paid.length + ' năm, chưa đều';
    else if (payout <= 0 || payout > D.maxPayout) gate = 'tỷ lệ chi trả ' + fmtN(payout * 100, 0) + '% bất thường';
    const p0 = clamp(payout, 0, 1);
    const gLa = ctx.gL, gL = num1(ov.dgL) != null ? ov.dgL : gLa;
    const rA = ctx.r, r = num1(ov.dr) != null ? Math.max(ov.dr, gL + cfg.dcf.minSpread / 2) : ctx.r;
    if (!manual && ctx.r - ctx.gL < cfg.dcf.minSpread) return { value: null, reason: 'chi phí vốn quá sát tăng trưởng dài hạn' };
    const gs = clamp(ctx.roe > 0 ? ctx.roe * Math.max(0, 1 - p0) : 0, 0, cfg.dcf.gMax);
    // Lợi nhuận/cp tăng gs giảm dần về gL; tỷ lệ chi trả tăng dần (tuyến tính 5 năm) về mức bền vững 1 − gL/ROE
    // (tăng trưởng gL chỉ cần giữ lại gL/ROE lợi nhuận). Không đổi tỷ lệ thì DN/ngân hàng trả tiền mặt ít, phần lớn
    // trả bằng cổ phiếu, bị định giá thấp phi lý vì giai đoạn cuối vẫn giữ lại lợi nhuận mà không tăng trưởng thêm.
    const pTof = (g) => Math.min(1, Math.max(p0, ctx.roe > g ? 1 - g / ctx.roe : p0));
    const pT = pTof(gL), pTa = pTof(gLa);
    const eps0 = niB / ctx.shares;
    const autoG = [1, 2, 3, 4, 5].map((t) => gs + (gLa - gs) * (t - 1) / 4);
    const autoP = [1, 2, 3, 4, 5].map((t) => p0 + (pTa - p0) * t / 5);
    let e = eps0, d = dps, pv = 0;
    const proj = [];
    for (let t = 1; t <= 5; t++) {
      const g = at('dg', t) != null ? at('dg', t) : gs + (gL - gs) * (t - 1) / 4;
      e *= 1 + g;
      const p = at('dp', t) != null ? at('dp', t) : p0 + (pT - p0) * t / 5;
      d = e * p;
      const df = 1 / Math.pow(1 + r, t);
      pv += d * df;
      proj.push({ t: t, g: g, eps: e, payout: p, dps: d, df: df, pv: d * df });
    }
    const tv = d * (1 + gL) / (r - gL), pvTv = tv / Math.pow(1 + r, 5);
    const soft = manual ? null : gate;
    const value = soft || !(pv + pvTv > 0) ? null : pv + pvTv;
    const ed = (k) => [1, 2, 3, 4, 5].map((t) => at(k, t) != null);
    const inputs = {
      years: proj.map((y) => y.t),
      rows: [
        { key: 'dg', used: proj.map((y) => y.g), auto: autoG, hist: gs, edited: ed('dg') },
        { key: 'dp', used: proj.map((y) => y.payout), auto: autoP, hist: payout, edited: ed('dp') },
      ],
      scalars: [
        { key: 'dgL', used: gL, auto: gLa, edited: num1(ov.dgL) != null },
        { key: 'dr', used: r, auto: rA, edited: num1(ov.dr) != null },
      ],
    };
    const edits = inputs.rows.concat(inputs.scalars.map((x) => ({ key: x.key, edited: [x.edited] })))
      .filter((x) => x.edited.some(Boolean)).map((x) => ({ key: x.key, years: x.edited.length > 1 ? x.edited.map((v, i) => (v ? i + 1 : 0)).filter(Boolean) : null }));
    return { value: value, reason: value != null ? null : soft || 'giá trị âm', gated: !!soft, dps: dps, eps0: eps0, payout: payout, payoutT: pT, gs: gs, years: years, of: paid.length,
      rows: proj, sumPv: pv, tv: tv, pvTv: pvTv, r: r, gL: gL, base: B, inputs: inputs, manual: manual, edits: edits };
  }


  // Chất lượng lợi nhuận: Σ CFO / Σ LNST các năm có đủ hai số.
  function quality(P, Y) {
    if (!P) return null;
    let c = 0, n = 0, k = 0;
    for (let y = Y - 4; y <= Y; y++) {
      const a = P.get(String(y), 'cfo'), b = P.get(String(y), 'ni');
      if (a == null || b == null) continue;
      c += a; n += b; k++;
    }
    return k >= 3 && n > 0 ? { ratio: c / n, years: k } : null;
  }

  // Bảng so sánh doanh nghiệp cùng nhóm (kiểu báo cáo CTCK): mã đang xét + tối đa peerRows mã vốn hóa lớn nhất
  // của nhóm dùng tính trung vị P/E, P/B; chỉ số sinh lời lấy từ kết quả chấm (bình quân các kỳ, như cột điểm).
  function peerTable(row, peer, input, kind, cfg) {
    const n = cfg.peerRows || 8;
    const evTab = kind === 'corp' && input.companies ? evTable(input.result, input.companies, kind, cfg) : null;
    const pick = (r) => {
      const mk = (id) => (r.marks && r.marks[id] ? r.marks[id].x : null);
      return { symbol: r.symbol, name: r.name, cap: r.cap, pe: r.pe, pb: r.pb, ev: evTab && evTab[r.symbol] ? evTab[r.symbol].m : null,
        roe: mk('roe'), m2: kind === 'bank' ? mk('nim') : mk('gm'), g: kind === 'bank' ? mk('toiG') : mk('revG'), self: r.symbol === row.symbol };
    };
    const list = (peer.group || []).filter((r) => r.cap > 0).sort((a, b) => b.cap - a.cap).slice(0, n).map(pick);
    return { rows: [pick(row)].concat(list), total: (peer.group || []).length,
      cols: kind === 'bank' ? { m2: 'NIM', g: 'Tăng trưởng TOI' } : { m2: 'Biên LN gộp', g: 'Tăng trưởng DT' } };
  }

  // Tóm tắt tài chính kiểu báo cáo CTCK: các năm Y−4…Y và 12 tháng gần nhất (TTM), số liệu từ file FiinPro.
  // Trả về { cols: [{ p, label }], sections: [{ title, rows: [{ label, f: 'bn'|'pct'|'vnd'|'x', v: [...] }] }] }.
  // Tăng trưởng của TTM so với 12 tháng liền trước (cần 8 quý); chỉ tiêu theo cổ phiếu dùng số CP hiện tại.
  function finSummary(P, Y, kind, company) {
    if (!P || !company) return null;
    const bank = kind === 'bank';
    const flowKey = bank ? 'toi' : 'rev';
    const raw = company.v || {};
    const cols = [];
    for (let y = Y - 4; y <= Y; y++) if (P.get(String(y), flowKey) != null) cols.push({ p: String(y), label: String(y) });
    if (hasL(P) && P.ttmEnd) cols.push({ p: 'L', label: 'TTM Q' + P.ttmEnd.q + '/' + String(P.ttmEnd.y).slice(2) });
    if (cols.length < 2) return null;
    const sh = company.shares > 0 ? company.shares : null;
    const g = (p, k) => P.get(p, k);
    // Kỳ so sánh: năm trước; TTM so với 4 quý liền trước (số gốc trong file) hoặc cuối kỳ cùng quý năm trước.
    const qv = (k, y, q) => (raw[k] && raw[k][y + 'Q' + q] != null ? raw[k][y + 'Q' + q] : null);
    const prevFlow = function (p, k) {
      if (p !== 'L') return g(String(Number(p) - 1), k);
      let s = 0;
      for (let i = 0; i < 4; i++) {
        let y = P.ttmEnd.y - 1, q = P.ttmEnd.q - i;
        while (q <= 0) { q += 4; y--; }
        const x = qv(k, y, q);
        if (x == null) return null;
        s += x;
      }
      return s;
    };
    const prevStock = (p, k) => (p !== 'L' ? g(String(Number(p) - 1), k) : qv(k, P.ttmEnd.y - 1, P.ttmEnd.q));
    const abs = (x) => (x == null ? null : Math.abs(x));
    const neg = (x) => (x == null ? null : -Math.abs(x));
    const dv = (a, b) => (a == null || b == null || !(b > 0) ? null : a / b);
    const gr = (a, b) => (a == null || b == null || !(b > 0) ? null : a / b - 1);
    const niP = (p) => niPar(P, p);
    const eqP = (p) => eqPar(P, p);
    const avgEqP = function (p) {
      const e1 = eqP(p);
      let e0 = prevStock(p, 'eq');
      const m0 = prevStock(p, 'mi');
      if (e0 != null && m0 > 0 && m0 < e0) e0 -= m0;
      return e1 == null ? null : e0 == null ? e1 : (e1 + e0) / 2;
    };
    const avgOf = (p, k) => { const a = g(p, k), b = prevStock(p, k); return a == null ? null : b == null ? a : (a + b) / 2; };
    const row = (label, f, fn) => ({ label: label, f: f, v: cols.map((c) => { const x = fn(c.p); return x == null || !isFinite(x) ? null : x; }) });
    const debt = (p) => (g(p, 'std') == null && g(p, 'ltd') == null ? null : (g(p, 'std') || 0) + (g(p, 'ltd') || 0));
    const perShare = [
      row('EPS (đồng)', 'vnd', (p) => (sh ? dv(niP(p), sh) : null)),
      row('BVPS (đồng)', 'vnd', (p) => (sh ? dv(eqP(p), sh) : null)),
      row('Cổ tức tiền mặt/cp (đồng)', 'vnd', (p) => (sh && g(p, 'div') != null ? Math.abs(g(p, 'div')) / sh : null)),
      row('ROE', 'pct', (p) => dv(niP(p), avgEqP(p))),
      row('ROA', 'pct', (p) => dv(g(p, 'ni'), avgOf(p, 'ta'))),
    ];
    let sections;
    if (!bank) {
      sections = [
        { title: 'Kết quả kinh doanh (tỷ đồng)', rows: [
          row('Doanh thu thuần', 'bn', (p) => g(p, 'rev')),
          row('Tăng trưởng doanh thu', 'pct', (p) => gr(g(p, 'rev'), prevFlow(p, 'rev'))),
          row('Lợi nhuận gộp', 'bn', (p) => g(p, 'gp')),
          row('Biên lợi nhuận gộp', 'pct', (p) => dv(g(p, 'gp'), g(p, 'rev'))),
          row('Chi phí bán hàng và quản lý', 'bn', (p) => (g(p, 'sell') == null && g(p, 'admin') == null ? null : neg((abs(g(p, 'sell')) || 0) + (abs(g(p, 'admin')) || 0)))),
          row('EBIT (lợi nhuận hoạt động lõi)', 'bn', (p) => g(p, 'ebit')),
          row('Chi phí lãi vay', 'bn', (p) => neg(g(p, 'int'))),
          row('Lợi nhuận trước thuế', 'bn', (p) => g(p, 'pbt')),
          row('Lợi nhuận sau thuế', 'bn', (p) => g(p, 'ni')),
          row('LNST cổ đông công ty mẹ', 'bn', niP),
          row('Tăng trưởng LNST công ty mẹ', 'pct', (p) => gr(niP(p), p === 'L' ? prevFlow(p, raw.niP ? 'niP' : 'ni') : niP(String(Number(p) - 1)))),
          row('Biên lợi nhuận ròng', 'pct', (p) => dv(niP(p), g(p, 'rev'))),
        ] },
        { title: 'Cân đối kế toán (tỷ đồng)', rows: [
          row('Tổng tài sản', 'bn', (p) => g(p, 'ta')),
          row('Tiền và đầu tư tài chính ngắn hạn', 'bn', (p) => (g(p, 'cash') == null && g(p, 'sti') == null ? null : (g(p, 'cash') || 0) + (g(p, 'sti') || 0))),
          row('Hàng tồn kho', 'bn', (p) => g(p, 'inv')),
          row('Nợ vay', 'bn', debt),
          row('Nợ phải trả', 'bn', (p) => g(p, 'tl')),
          row('Vốn chủ sở hữu', 'bn', (p) => g(p, 'eq')),
        ] },
        { title: 'Lưu chuyển tiền tệ (tỷ đồng)', rows: [
          row('Dòng tiền kinh doanh (CFO)', 'bn', (p) => g(p, 'cfo')),
          row('Đầu tư TSCĐ', 'bn', (p) => neg(g(p, 'capex'))),
          row('Dòng tiền tự do (CFO − đầu tư TSCĐ)', 'bn', (p) => (g(p, 'cfo') == null || g(p, 'capex') == null ? null : g(p, 'cfo') - Math.abs(g(p, 'capex')))),
          row('Cổ tức đã trả', 'bn', (p) => neg(g(p, 'div'))),
        ] },
        { title: 'Chỉ số', rows: perShare.concat([
          row('Nợ vay / VCSH', 'x', (p) => dv(debt(p), g(p, 'eq'))),
          row('Nợ phải trả / VCSH', 'x', (p) => dv(g(p, 'tl'), g(p, 'eq'))),
          row('Thanh toán hiện hành', 'x', (p) => dv(g(p, 'ca'), g(p, 'cl'))),
        ]) },
      ];
    } else {
      sections = [
        { title: 'Kết quả kinh doanh (tỷ đồng)', rows: [
          row('Thu nhập lãi thuần', 'bn', (p) => g(p, 'nii')),
          row('Thu nhập ngoài lãi', 'bn', (p) => g(p, 'nonii')),
          row('Tổng thu nhập hoạt động (TOI)', 'bn', (p) => g(p, 'toi')),
          row('Tăng trưởng TOI', 'pct', (p) => gr(g(p, 'toi'), prevFlow(p, 'toi'))),
          row('Chi phí hoạt động', 'bn', (p) => neg(g(p, 'opex'))),
          row('Chi phí dự phòng rủi ro tín dụng', 'bn', (p) => neg(g(p, 'prov'))),
          row('Lợi nhuận trước thuế', 'bn', (p) => g(p, 'pbt')),
          row('Lợi nhuận sau thuế', 'bn', (p) => g(p, 'ni')),
          row('LNST cổ đông công ty mẹ', 'bn', niP),
          row('Tăng trưởng LNTT', 'pct', (p) => gr(g(p, 'pbt'), prevFlow(p, 'pbt'))),
        ] },
        { title: 'Cân đối kế toán (tỷ đồng)', rows: [
          row('Tổng tài sản', 'bn', (p) => g(p, 'ta')),
          row('Cho vay khách hàng', 'bn', (p) => g(p, 'loans')),
          row('Tiền gửi của khách hàng', 'bn', (p) => g(p, 'dep')),
          row('Vốn chủ sở hữu', 'bn', (p) => g(p, 'eq')),
        ] },
        { title: 'Chỉ số', rows: perShare.concat([
          row('CIR (chi phí / TOI)', 'pct', (p) => dv(abs(g(p, 'opex')), g(p, 'toi'))),
          row('Nợ xấu / dư nợ', 'pct', (p) => dv(g(p, 'npl'), g(p, 'loans'))),
          row('CASA', 'pct', (p) => dv(g(p, 'casa'), g(p, 'dep'))),
          row('Cho vay / tiền gửi (LDR)', 'pct', (p) => dv(g(p, 'loans'), g(p, 'dep'))),
          row('CAR', 'pct', (p) => g(p, 'car')),
        ]) },
      ];
    }
    sections.forEach((sec) => { sec.rows = sec.rows.filter((r) => r.v.some((x) => x != null)); });
    return { cols: cols, sections: sections.filter((sec) => sec.rows.length), kind: kind };
  }

  // input: { company, row, result, kind: 'corp'|'bank', beta: số (đã điều chỉnh) hoặc null, betaInfo }
  // cfg: VST.config.powerrank.valuation (có thể ghi đè rf, mrp, g).
  function analyze(input, cfg) {
    const row = input.row, kind = input.kind === 'bank' ? 'bank' : 'corp';
    const priceVnd = row.price > 0 ? row.price * 1000 : null;
    const eps = row.eps, bvps = row.bvps;
    const peer = peers(row, input.result, kind, cfg);
    const Y = input.result.period.year;
    const P = prep(input.company, input.result, kind);
    const hist = history(P, Y);
    const b = input.beta > 0 ? input.beta : 1;
    const rCapm = cfg.rf + b * cfg.mrp;
    const r = Math.max(rCapm, cfg.rMin || 0); // sàn chi phí vốn: beta quá thấp không kéo r xuống phi thực tế
    const gL = cfg.g;
    const W = cfg.weights[kind];
    const methods = [];
    const add = function (id, label, value, basis, note) {
      if (W[id] == null || W[id] <= 0) return;
      methods.push({ id: id, label: label, value: value != null && value > 0 && isFinite(value) ? value : null, basis: basis, note: note || '', w: W[id] });
    };

    add('pe', 'P/E so sánh', eps > 0 && peer.pe ? eps * peer.pe : null,
      eps > 0 ? 'EPS ' + fmtN(eps) + ' × P/E trung vị ' + fmtN(peer.pe, 1) + ' (' + peer.nPe + ' mã)' : 'EPS âm: không áp dụng', peer.scope);
    add('pb', 'P/B so sánh', bvps > 0 && peer.pb ? bvps * peer.pb : null,
      bvps > 0 ? 'BVPS ' + fmtN(bvps) + ' × P/B trung vị ' + fmtN(peer.pb, 2) + ' (' + peer.nPb + ' mã)' : 'VCSH âm: không áp dụng', peer.scope);
    let grahamInfo = null;
    if (kind === 'corp') {
      const G = cfg.graham;
      const gPct = clamp(hist.g == null ? G.gMin : hist.g, G.gMin, G.gMax) * 100;
      const yRef = G.yRef || 0.044;
      const yAAA = Math.max(yRef, cfg.rf + (G.spread || 0));
      const mult = (G.base + G.mult * gPct) * yRef / yAAA;
      grahamInfo = { eps: eps, gPct: gPct, gHist: hist.g, base: G.base, k: G.mult, yRef: yRef, y: yAAA, mult: mult };
      add('graham', 'Graham có tăng trưởng', eps > 0 ? eps * mult : null,
        eps > 0 ? 'EPS × (' + fmtN(G.base, 1) + ' + ' + fmtN(G.mult, 0) + ' × ' + fmtN(gPct, 1) + ') × ' + fmtN(yRef * 100, 1) + ' / ' + fmtN(yAAA * 100, 1) +
          ' = EPS × ' + fmtN(mult, 1) : 'EPS âm: không áp dụng',
        'Y = lợi suất trái phiếu DN hạng cao ≈ rf ' + fmtN(cfg.rf * 100, 1) + '% + ' + fmtN((G.spread || 0) * 100, 1) + '%; ' + (hist.g == null ? 'không tính được tăng trưởng LNST, lấy g = ' + fmtN(G.gMin * 100, 0) + '%' :
          'tăng trưởng LNST kép từ ' + hist.gFrom + ': ' + fmtN(hist.g * 100, 1) + '%/năm' + (hist.g * 100 !== gPct ? ', chặn còn ' + fmtN(gPct, 1) + '%' : '')));
    }
    const ev = evMethod(row, P, Y, input, kind, cfg);
    if (ev) add('ev', 'EV/EBITDA so sánh', ev.value, ev.basis, ev.note);
    let riPb = null, riRaw = null;
    if (hist.roe != null && hist.roe > gL && r > gL) { riRaw = (hist.roe - gL) / (r - gL); riPb = clamp(riRaw, 0, cfg.riPbMax); }
    add('ri', kind === 'bank' ? RI_BANK : 'Thu nhập thặng dư', bvps > 0 && riPb != null ? bvps * riPb : null,
      riPb != null ? 'BVPS × (ROE ' + fmtN(hist.roe * 100, 1) + '% − g ' + fmtN(gL * 100, 1) + '%) / (r ' + fmtN(r * 100, 1) + '% − g) = BVPS × ' + fmtN(riPb, 2) :
        (hist.roe == null ? 'thiếu ROE' : 'ROE ' + fmtN(hist.roe * 100, 1) + '% không vượt tăng trưởng dài hạn: không áp dụng'),
      (kind === 'bank' ? 'thu nhập thặng dư 1 giai đoạn' : 'P/B hợp lý theo ROE') + '; r = ' + fmtN(cfg.rf * 100, 1) + '% + beta ' + fmtN(b, 2) + ' × ' + fmtN(cfg.mrp * 100, 1) + '%' +
        (r > rCapm ? ', nâng lên mức sàn ' + fmtN(r * 100, 1) + '%' : ''));

    const shares = input.company && input.company.shares;
    let dc = null;
    if (kind === 'corp') {
      dc = dcf(P, Y, { r: r, gL: gL, cap: row.cap, shares: shares, sector: row.sector, overrides: input.overrides }, cfg);
      add('dcf', 'DCF – FCFF', dc.value,
        dc.value == null ? 'Không áp dụng: ' + dc.reason : dc.manual ?
          'FCFF 5 năm theo giả định nhập tay, WACC ' + fmtN(dc.wacc * 100, 1) + '%, tăng trưởng doanh thu ' + fmtN(dc.proj[0].g * 100, 1) + '% năm 1 → ' +
            fmtN(dc.proj[4].g * 100, 1) + '% năm 5 (dài hạn ' + fmtN(dc.gL * 100, 1) + '%), biên EBIT năm 1 ' + fmtN(dc.proj[0].m * 100, 1) + '%' :
          'FCFF 5 năm, WACC ' + fmtN(dc.wacc * 100, 1) + '%, tăng trưởng doanh thu ' + fmtN(dc.g1 * 100, 1) + '% giảm dần về ' +
          fmtN(gL * 100, 1) + '%, biên EBIT ' + fmtN(dc.m * 100, 1) + '%',
        dc.value != null ? 'giá trị cuối kỳ chiếm ' + fmtN(dc.tvShare * 100, 0) + '% giá trị doanh nghiệp' +
          (dc.manual ? '; có giả định nhập tay' : '') : '');
    }
    let fe = null;
    if (kind === 'corp') {
      fe = dc && dc.fcfe ? dc.fcfe : { value: null, reason: dc ? dc.reason : 'thiếu số liệu' };
      add('fcfe', 'DCF – FCFE', fe.value,
        fe.value != null ? 'FCFE 5 năm (LNST mẹ + khấu hao − VLĐ − đầu tư + vay ròng), chiết khấu ' + fmtN(fe.ke * 100, 1) + '%, cộng tiền & ĐTNH' :
          'Không áp dụng: ' + fe.reason,
        fe.value != null && fe.tvShare != null ? 'giá trị cuối kỳ chiếm ' + fmtN(fe.tvShare * 100, 0) + '% giá trị dòng tiền' + (fe.manual || (dc && dc.manual) ? '; có giả định nhập tay' : '') : '');
    } else if (shares > 0) {
      fe = bankFcfe(P, Y, { r: r, gL: gL, shares: shares, roe: hist.roe, overrides: input.overrides }, cfg);
      // Ngân hàng không dùng FCFF/WACC; trình bày theo thu nhập thặng dư 5 năm (cùng giá trị với FCFE = LNST − VCSH giữ lại).
      add('fcfe', BANK_FCFE, fe.value,
        fe.value != null ? 'VCSH + PV (LNST − r × VCSH) 5 năm + cuối kỳ; ROE ' + (fe.manual ? 'năm 5 ' : '') + fmtN(fe.roe * 100, 1) + '%, tài sản tăng ' + fmtN(fe.g1 * 100, 1) + '% giảm dần về ' +
          fmtN(gL * 100, 1) + '%, chiết khấu ' + fmtN(fe.ke * 100, 1) + '%' : 'Không áp dụng: ' + fe.reason,
        fe.value != null ? 'dự phóng 5 năm' + (fe.riTvShare != null ? ', thặng dư cuối kỳ chiếm ' + fmtN(fe.riTvShare * 100, 0) + '%' : '') + (fe.manual ? '; có giả định nhập tay' : '') : '');
    }
    let dd = null;
    if (shares > 0) {
      dd = ddm(P, Y, { r: r, gL: gL, shares: shares, roe: hist.roe, kind: kind, overrides: input.overrides }, cfg);
      add('ddm', 'Chiết khấu cổ tức', dd.value,
        dd.value == null ? 'Không áp dụng: ' + dd.reason : dd.manual ?
          'DPS ' + fmtN(dd.dps) + ', theo giả định nhập tay: EPS tăng ' + fmtN(dd.rows[0].g * 100, 1) + '% năm 1 → ' + fmtN(dd.rows[4].g * 100, 1) + '% năm 5, tỷ lệ chi trả ' +
            fmtN(dd.rows[0].payout * 100, 0) + '% → ' + fmtN(dd.rows[4].payout * 100, 0) + '%, dài hạn ' + fmtN(dd.gL * 100, 1) + '%, chiết khấu ' + fmtN(dd.r * 100, 1) + '%' :
          'DPS ' + fmtN(dd.dps) + ', lợi nhuận tăng ' + fmtN(dd.gs * 100, 1) + '% giảm dần về ' + fmtN(gL * 100, 1) + '% trong 5 năm, chiết khấu ' + fmtN(r * 100, 1) + '%',
        dd.value != null ? 'trả cổ tức tiền mặt ' + dd.years + '/' + dd.of + ' năm, tỷ lệ chi trả ' + fmtN(dd.payout * 100, 0) + '%' +
          (dd.manual ? '; có giả định nhập tay' : dd.payoutT > dd.payout + 0.005 ? ' tăng dần về ' + fmtN(dd.payoutT * 100, 0) + '%' : '') : '');
    }
    const q = kind === 'corp' && (cfg.dcf.excludeSectors || []).indexOf(row.sector) < 0 ? quality(P, Y) : null;

    const ok = methods.filter((m) => m.value != null);
    const wSum = ok.reduce((s, m) => s + m.w, 0);
    ok.forEach((m) => { m.wUsed = m.w / wSum; m.contrib = m.value * m.wUsed; });
    const fair = ok.length ? ok.reduce((s, m) => s + m.value * m.wUsed, 0) : null;
    const lo = ok.length ? Math.min.apply(null, ok.map((m) => m.value)) : null;
    const hi = ok.length ? Math.max.apply(null, ok.map((m) => m.value)) : null;
    const upside = fair != null && priceVnd ? fair / priceVnd - 1 : null;
    let verdict = null;
    if (upside != null) verdict = cfg.verdict.find((v) => upside >= v[0])[1];
    const out = {
      symbol: row.symbol, kind: kind, price: row.price, priceVnd: priceVnd, eps: eps, bvps: bvps,
      methods: methods, fair: fair, lo: lo, hi: hi, upside: upside, verdict: verdict,
      spread: lo > 0 ? hi / lo : null, peer: peer, hist: hist, dcf: dc, fcfe: fe, ddm: dd, ev: ev, quality: q,
      graham: grahamInfo, ri: { roe: hist.roe, pb: riPb, pbRaw: riRaw, capped: riRaw != null && riRaw !== riPb, bvps: bvps },
      peers: peerTable(row, peer, input, kind, cfg), sector: row.sector, name: row.name,
      fin: finSummary(P, Y, kind, input.company),
      // Chất lượng tài sản (js/asset-quality.js, nạp trước valuation.js): trang riêng trong báo cáo định giá / kết hợp.
      aq: VST.assetQuality ? VST.assetQuality.analyze({ company: input.company, row: row, result: input.result, companies: input.companies, kind: kind }, input.aqCfg) : null,
      beta: b, betaInfo: input.betaInfo || null, r: r, rCapm: rCapm, rMin: cfg.rMin || 0, rf: cfg.rf, mrp: cfg.mrp, g: gL,
    };
    out.paragraphs = paragraphs(out, cfg);
    return out;
  }

  // Đoạn văn đánh giá (chữ thuần, không HTML).
  function paragraphs(v, cfg) {
    const S = v.symbol;
    const out = [];
    if (v.fair == null) {
      out.push(S + ' chưa định giá được bằng các phương pháp cơ bản: ' + (!(v.eps > 0) && !(v.bvps > 0) ? 'lợi nhuận và vốn chủ sở hữu đều âm.' :
        !v.priceVnd ? 'chưa có giá hiện tại.' : 'thiếu số liệu so sánh.'));
      return out;
    }
    const k = (x) => fmtN(x / 1000, 2);
    out.push('Giá trị hợp lý tổng hợp của ' + S + ' khoảng ' + k(v.fair) + ' nghìn đồng/cp (biên độ ' + k(v.lo) + ' – ' + k(v.hi) + ' theo ' +
      v.methods.filter((m) => m.value != null).length + ' phương pháp)' +
      (v.upside != null ? ', ' + (v.upside >= 0 ? 'cao hơn' : 'thấp hơn') + ' thị giá ' + fmtN(v.price, 2) + ' khoảng ' + fmtN(Math.abs(v.upside) * 100, 1) + '%.' : '.'));
    const by = {};
    v.methods.forEach((m) => { by[m.id] = m; });
    const rel = [];
    if (by.pe && by.pe.value) rel.push('theo P/E trung vị ' + fmtN(v.peer.pe, 1) + ' lần là ' + k(by.pe.value));
    if (by.pb && by.pb.value) rel.push('theo P/B trung vị ' + fmtN(v.peer.pb, 2) + ' lần là ' + k(by.pb.value));
    if (rel.length) out.push('So sánh với ' + v.peer.scope + ': giá trị ' + rel.join(', ') + ' nghìn đồng/cp.');
    if (by.ri) {
      out.push(by.ri.value ? (v.kind === 'bank' ? 'Theo P/B hợp lý 1 giai đoạn, với' : 'Với') + ' ROE bình quân ' + fmtN(v.hist.roe * 100, 1) + '% so với chi phí vốn chủ ' + fmtN(v.r * 100, 1) + '% (beta ' + fmtN(v.beta, 2) +
        '), P/B hợp lý khoảng ' + fmtN(by.ri.value / v.bvps, 2) + ' lần, tương ứng ' + k(by.ri.value) + ' nghìn đồng/cp' +
        (v.hist.roe < v.r ? '; ROE thấp hơn chi phí vốn nên doanh nghiệp chưa tạo thêm giá trị trên mỗi đồng vốn.' : '.') :
        'Phương pháp thu nhập thặng dư không áp dụng được do ROE bình quân không vượt mức tăng trưởng dài hạn giả định.');
    }
    if (by.ev && by.ev.value) out.push('Theo EV/EBITDA trung vị ' + fmtN(v.ev.mult, 1) + ' lần, giá trị khoảng ' + k(by.ev.value) + ' nghìn đồng/cp.');
    if (v.dcf && v.dcf.value != null) {
      const d = v.dcf;
      out.push('DCF – FCFF dòng tiền tự do 5 năm (' + (d.manual ? 'giả định nhập tay: ' + describeEdits(d.edits) + '; doanh thu tăng ' + fmtN(d.proj[0].g * 100, 1) +
        '% năm 1, ' + fmtN(d.proj[4].g * 100, 1) + '% năm 5, biên EBIT năm 1 ' + fmtN(d.proj[0].m * 100, 1) :
        'giả định suy từ số liệu lịch sử: doanh thu tăng ' + fmtN(d.g1 * 100, 1) + '%/năm giảm dần về ' + fmtN(d.gL * 100, 1) + '%, biên EBIT ' + fmtN(d.m * 100, 1)) +
        '%, WACC ' + fmtN(d.wacc * 100, 1) + '%) cho giá trị ' + k(d.value) + ' nghìn đồng/cp' +
        (d.tvShare > 0.75 ? '; giá trị cuối kỳ chiếm ' + fmtN(d.tvShare * 100, 0) + '% nên kết quả nhạy với giả định dài hạn.' : '.'));
    } else if (v.dcf) out.push('DCF không áp dụng: ' + v.dcf.reason + '.');
    if (v.fcfe && v.fcfe.value != null) {
      out.push((v.fcfe.bank ? 'Thu nhập thặng dư dự phóng 5 năm (ROE ' + fmtN(v.fcfe.proj[0].roe * 100, 1) + '% năm đầu, tài sản tăng ' + fmtN(v.fcfe.g1 * 100, 1) + '% giảm dần về ' +
        fmtN(v.fcfe.gL * 100, 1) + '%' : 'DCF – FCFE (dòng tiền cho cổ đông') + ', chiết khấu bằng chi phí vốn chủ ' + fmtN(v.fcfe.ke * 100, 1) + '%) cho giá trị ' + k(v.fcfe.value) + ' nghìn đồng/cp' +
        (v.fcfe.bank && v.fcfe.manual ? ' (giả định nhập tay: ' + describeEdits(v.fcfe.edits) + ').' : '.'));
    }
    if (v.ddm && v.ddm.value != null) out.push('Chiết khấu cổ tức (cổ tức tiền mặt ' + fmtN(v.ddm.dps) + ' đồng/cp, tỷ lệ chi trả ' + fmtN(v.ddm.payout * 100, 0) + '%, tăng trưởng bền vững ' + fmtN(v.ddm.gs * 100, 1) + '%' + (v.ddm.manual ? '; giả định nhập tay: ' + describeEdits(v.ddm.edits) : '') + ') cho giá trị ' + k(v.ddm.value) + ' nghìn đồng/cp.');
    if (v.quality) {
      const qr = v.quality.ratio;
      out.push('Chất lượng lợi nhuận: dòng tiền kinh doanh bằng ' + fmtN(qr * 100, 0) + '% LNST cộng dồn ' + v.quality.years + ' năm — ' +
        (qr >= cfg.quality.good ? 'lợi nhuận chuyển thành tiền tốt.' : qr >= cfg.quality.low ? 'ở mức chấp nhận được.' : 'thấp, lợi nhuận chưa chuyển thành tiền; cần thận trọng với các phương pháp dựa trên LNST.'));
    }
    if (by.graham && by.graham.value) {
      out.push('Công thức Graham có tính tăng trưởng (' + by.graham.note + ') cho giá trị ' + k(by.graham.value) + ' nghìn đồng/cp.');
    }
    const warn = [];
    if (v.spread && v.spread >= cfg.spreadWarn) warn.push('các phương pháp chênh nhau ' + fmtN(v.spread, 1) + ' lần nên độ tin cậy thấp');
    if (v.peer.fallback) warn.push('ngành có ít mã so sánh nên dùng trung vị toàn bộ file');
    if (!v.betaInfo) warn.push('chưa tính được beta, tạm lấy beta = 1');
    if (v.quality && v.quality.ratio < cfg.quality.low) warn.push('chất lượng lợi nhuận thấp');
    out.push('Kết luận định giá: ' + (v.verdict || 'chưa đủ dữ liệu') + '.' + (warn.length ? ' Lưu ý: ' + warn.join('; ') + '.' : ''));
    return out;
  }

  function fmtB(x) { return x == null || !isFinite(x) ? '–' : fmtN(x / 1e9, 0) + ' tỷ'; }
  function fmtN(x, d) {
    if (x == null || !isFinite(x)) return '–';
    d = d == null ? 0 : d;
    return Number(x).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  // Tên các giả định dự phóng sửa tay (khung Định giá cơ bản + báo cáo).
  const INPUT_LABELS = {
    yg: 'Tăng trưởng doanh thu', ym: 'Biên EBIT', ydep: 'Khấu hao / doanh thu', ycap: 'Đầu tư TSCĐ / doanh thu', ynwc: 'Vốn lưu động / doanh thu',
    gL: 'Tăng trưởng dài hạn', tax: 'Thuế suất', wacc: 'WACC', ke: 'Chi phí vốn chủ (FCFE)', yroe: 'ROE', yga: 'Tăng trưởng tài sản',
    dg: 'Tăng trưởng EPS', dp: 'Tỷ lệ chi trả tiền mặt', dgL: 'Tăng trưởng dài hạn (cổ tức)', dr: 'Chi phí vốn chủ (cổ tức)',
  };
  // edits (từ dcf/bankFcfe) → "Biên EBIT (2027F, 2028F); WACC". yearLabel(t) đặt tên năm.
  function describeEdits(edits, yearLabel) {
    const yl = yearLabel || ((t) => 'năm ' + t);
    return (edits || []).map((e) => INPUT_LABELS[e.key] + (e.years ? ' (' + (e.years.length === 5 ? 'cả 5 năm' : e.years.map(yl).join(', ')) + ')' : '')).join('; ');
  }

  // ---- File Excel giả định dự phóng (nút Xuất/Nhập Excel trên khung "Định giá cơ bản") ----
  // Một trang tính, dòng 1 là tiêu đề: Mã | Khóa | Chỉ tiêu (%) | Năm 1 … Năm 5 | Giá trị | Tự động N1 … N5 | Tự động giá trị.
  // Số tính bằng % (15 = 15%; ô định dạng % của Excel cũng đọc được). Ô "Năm/Giá trị" để trống = dùng số tự động.
  // Cột "Tự động" chỉ để tham khảo, khi nhập bỏ qua. Khóa: xem ASSUME_KEYS (doanh nghiệp, ngân hàng, cổ tức).
  const ASSUME_KEYS = {
    corp: { years: ['yg', 'ym', 'ydep', 'ycap', 'ynwc'], scalars: ['gL', 'tax', 'wacc', 'ke'] },
    bank: { years: ['yroe', 'yga'], scalars: ['gL', 'ke'] },
    ddm: { years: ['dg', 'dp'], scalars: ['dgL', 'dr'] },
  };
  const SHEET_HEAD = ['Mã', 'Khóa', 'Chỉ tiêu (%)', 'Năm 1', 'Năm 2', 'Năm 3', 'Năm 4', 'Năm 5', 'Giá trị',
    'Tự động N1', 'Tự động N2', 'Tự động N3', 'Tự động N4', 'Tự động N5', 'Tự động giá trị'];
  const pct2 = (x) => (x == null || !isFinite(x) ? null : Math.round(x * 1e4) / 100); // 0,1534 → 15,34
  // entries: [{ symbol, kind: 'corp'|'bank', overrides, auto: { khóa: [5 số] | số } (tùy chọn), yearNames: ['2026F', …] (tùy chọn) }]
  function assumptionSheet(entries) {
    const out = [SHEET_HEAD.slice()];
    (entries || []).forEach(function (e) {
      const ov = e.overrides || {}, au = e.auto || {};
      [ASSUME_KEYS[e.kind === 'bank' ? 'bank' : 'corp'], ASSUME_KEYS.ddm].forEach(function (grp) {
        grp.years.forEach(function (k) {
          const a = Array.isArray(ov[k]) ? ov[k] : [], b = Array.isArray(au[k]) ? au[k] : [];
          out.push([e.symbol, k, INPUT_LABELS[k] + (e.yearNames ? ' (' + e.yearNames.join(', ') + ')' : '')]
            .concat([0, 1, 2, 3, 4].map((i) => pct2(num1(a[i])))).concat([null]).concat([0, 1, 2, 3, 4].map((i) => pct2(num1(b[i])))).concat([null]));
        });
        grp.scalars.forEach(function (k) {
          out.push([e.symbol, k, INPUT_LABELS[k], null, null, null, null, null, pct2(num1(ov[k])), null, null, null, null, null, pct2(num1(au[k]))]);
        });
      });
    });
    return out;
  }
  // Đọc ô: số (15 = 15%) hoặc chữ "15%", "15,5", "0,155" kèm %. Trả số thập phân hoặc null (trống / không đọc được = undefined).
  function readPct(c) {
    if (c == null || c === '') return null;
    if (typeof c === 'number') return isFinite(c) ? c / 100 : undefined;
    let t = String(c).trim().replace(/\s/g, '');
    if (t === '' || t === '-' || t === '–') return null;
    t = t.replace(/%$/, ''); // "15%" và "15" đều là 15%
    if (t.indexOf(',') >= 0 && t.indexOf('.') < 0) t = t.replace(',', '.');
    else t = t.replace(/,/g, '');
    const x = Number(t);
    return isFinite(x) && t !== '' ? x / 100 : undefined;
  }
  // rows: mảng các dòng (dòng đầu là tiêu đề). lim: { khóa: [min, max] } (số thập phân). Ô định dạng % của Excel
  // (đọc raw ra 0,15) cần đổi sang chữ trước — trang đọc bằng sheet_to_json raw: false nên nhận "15%".
  // Trả { data: { MÃ: overrides }, symbols: [...], errors: ['Dòng 5: …'] }; mã có mặt trong file mà mọi ô trống → overrides = {}.
  function parseAssumptionSheet(rows, lim) {
    const res = { data: {}, symbols: [], errors: [] };
    if (!rows || !rows.length) { res.errors.push('File trống.'); return res; }
    const norm = (x) => String(x == null ? '' : x).trim().toLowerCase().normalize('NFC');
    let hi = rows.findIndex((r) => r && r.some((c) => norm(c) === 'khóa' || norm(c) === 'khoá'));
    if (hi < 0) { res.errors.push('Không thấy dòng tiêu đề có cột "Khóa" (dùng file xuất từ nút "Xuất Excel").'); return res; }
    const H = rows[hi].map(norm);
    const col = (name) => H.indexOf(name);
    const cSym = col('mã'), cKey = H.findIndex((x) => x === 'khóa' || x === 'khoá'), cVal = col('giá trị');
    const cY = [1, 2, 3, 4, 5].map((t) => col('năm ' + t));
    if (cSym < 0) { res.errors.push('Thiếu cột "Mã".'); return res; }
    const known = {};
    Object.keys(ASSUME_KEYS).forEach((g) => { ASSUME_KEYS[g].years.forEach((k) => { known[k] = 'y'; }); ASSUME_KEYS[g].scalars.forEach((k) => { known[k] = 's'; }); });
    const clampK = (k, x) => (lim && lim[k] ? Math.min(lim[k][1], Math.max(lim[k][0], x)) : x);
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const sym = String(r[cSym] == null ? '' : r[cSym]).trim().toUpperCase();
      const key = String(r[cKey] == null ? '' : r[cKey]).trim();
      if (!sym && !key) continue;
      if (!/^[A-Z0-9]{2,10}$/.test(sym)) { res.errors.push('Dòng ' + (i + 1) + ': mã "' + sym + '" không hợp lệ.'); continue; }
      if (!known[key]) { res.errors.push('Dòng ' + (i + 1) + ': khóa "' + key + '" không có.'); continue; }
      if (!res.data[sym]) { res.data[sym] = {}; res.symbols.push(sym); }
      const o = res.data[sym];
      const rd = (c, where) => {
        if (c < 0) return null;
        const x = readPct(r[c]);
        if (x === undefined) { res.errors.push('Dòng ' + (i + 1) + ' (' + where + '): "' + r[c] + '" không phải số.'); return null; }
        return x == null ? null : clampK(key, x);
      };
      if (known[key] === 'y') {
        const a = cY.map((c, j) => rd(c, 'năm ' + (j + 1)));
        if (a.some((x) => x != null)) o[key] = a;
      } else {
        const x = rd(cVal, 'giá trị');
        if (x != null) o[key] = x;
      }
    }
    if (!res.symbols.length && !res.errors.length) res.errors.push('File không có dòng giả định nào.');
    return res;
  }

  VST.valuation = { analyze: analyze, beta: beta, INPUT_LABELS: INPUT_LABELS, describeEdits: describeEdits, ASSUME_KEYS: ASSUME_KEYS, assumptionSheet: assumptionSheet, parseAssumptionSheet: parseAssumptionSheet, _: { median: median, peers: peers, history: history, dcf: dcf, bankFcfe: bankFcfe, ddm: ddm, quality: quality, evTable: evTable } };
})();
