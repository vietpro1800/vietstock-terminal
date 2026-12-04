// Định giá cơ bản nhiều phương pháp — hàm thuần, không DOM, không mạng; chạy được cả trong Node.
// Dùng số liệu file FiinPro đã nạp (qua VST.powerrank) + giá hiện tại; beta tính từ nến ngày của mã và VN-Index.
//
// Các phương pháp (giá trị ra đồng / cổ phiếu):
//   pe     — P/E so sánh:  EPS (LNST 4 quý gần nhất / số CP) × P/E trung vị các mã cùng ngành ICB cấp 2
//            (ngân hàng: các ngân hàng trong file). Chỉ lấy mã có 0 < P/E ≤ peMax; ít hơn minPeers mã → trung vị cả file.
//   pb     — P/B so sánh:  BVPS × P/B trung vị cùng nhóm (0 < P/B ≤ pbMax).
//   graham — Graham có tăng trưởng:  EPS × (base + mult × g), g = tăng trưởng kép LNST từ năm Y−3 tới 12 tháng gần nhất
//            (tính bằng %, chặn trong [gMin, gMax]); LNST đầu kỳ ≤ 0 → g = gMin. Không dùng cho ngân hàng.
//   ri     — Thu nhập thặng dư (P/B hợp lý theo ROE):  BVPS × (ROE − g) / (r − g), chặn P/B trong [0, riPbMax].
//            ROE = trung bình các kỳ (4 năm + 12 tháng gần nhất) của LNST / VCSH bình quân. ROE ≤ g → không tính.
//            r = chi phí vốn chủ = rf + beta × mrp (CAPM). beta = hồi quy lợi suất ngày của mã theo VN-Index (~1 năm),
//            điều chỉnh Blume (0,67 × beta + 0,33), chặn [betaMin, betaMax]; thiếu dữ liệu → beta = 1. r không thấp hơn rMin.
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
    return { pe: median(pes), pb: median(pbs), nPe: pes.length, nPb: pbs.length, scope: scope, fallback: fallback };
  }

  // Tăng trưởng LNST kép và ROE trung bình từ số liệu theo kỳ (VST.powerrank).
  function history(company, result, kind) {
    const pr = VST.powerrank;
    if (!pr || !company) return { g: null, roe: null, roeL: null };
    const P = pr._.prepare(company, result.period, pr.MODELS[kind]);
    const Y = result.period.year;
    const roes = P.periods.map(function (p) {
      const ni = P.get(p, 'ni'), eq = P.avg(p, 'eq');
      return ni != null && eq > 0 ? ni / eq : null;
    });
    const n0 = P.get(String(Y - 3), 'ni');
    let n1 = null, yrs = null;
    if (P.periods.indexOf('L') >= 0 && P.get('L', 'ni') != null && P.ttmEnd) {
      n1 = P.get('L', 'ni'); yrs = P.ttmEnd.y + P.ttmEnd.q / 4 - (Y - 2);
    } else if (P.get(String(Y), 'ni') != null) {
      n1 = P.get(String(Y), 'ni'); yrs = 3;
    }
    const g = n0 > 0 && n1 > 0 && yrs > 0 ? Math.pow(n1 / n0, 1 / yrs) - 1 : null;
    return { g: g, gFrom: Y - 3, roe: mean(roes), roeL: roes[roes.length - 1], n0: n0, n1: n1 };
  }

  // input: { company, row, result, kind: 'corp'|'bank', beta: số (đã điều chỉnh) hoặc null, betaInfo }
  // cfg: VST.config.powerrank.valuation (có thể ghi đè rf, mrp, g).
  function analyze(input, cfg) {
    const row = input.row, kind = input.kind === 'bank' ? 'bank' : 'corp';
    const priceVnd = row.price > 0 ? row.price * 1000 : null;
    const eps = row.eps, bvps = row.bvps;
    const peer = peers(row, input.result, kind, cfg);
    const hist = history(input.company, input.result, kind);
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
    if (kind === 'corp') {
      const G = cfg.graham;
      const gPct = clamp(hist.g == null ? G.gMin : hist.g, G.gMin, G.gMax) * 100;
      const mult = G.base + G.mult * gPct;
      add('graham', 'Graham có tăng trưởng', eps > 0 ? eps * mult : null,
        eps > 0 ? 'EPS × (' + fmtN(G.base, 1) + ' + ' + fmtN(G.mult, 0) + ' × ' + fmtN(gPct, 1) + ') = EPS × ' + fmtN(mult, 1) : 'EPS âm: không áp dụng',
        hist.g == null ? 'không tính được tăng trưởng LNST, lấy g = ' + fmtN(G.gMin * 100, 0) + '%' :
          'tăng trưởng LNST kép từ ' + hist.gFrom + ': ' + fmtN(hist.g * 100, 1) + '%/năm' + (hist.g * 100 !== gPct ? ', chặn còn ' + fmtN(gPct, 1) + '%' : ''));
    }
    let riPb = null;
    if (hist.roe != null && hist.roe > gL && r > gL) riPb = clamp((hist.roe - gL) / (r - gL), 0, cfg.riPbMax);
    add('ri', 'Thu nhập thặng dư', bvps > 0 && riPb != null ? bvps * riPb : null,
      riPb != null ? 'BVPS × (ROE ' + fmtN(hist.roe * 100, 1) + '% − g ' + fmtN(gL * 100, 1) + '%) / (r ' + fmtN(r * 100, 1) + '% − g) = BVPS × ' + fmtN(riPb, 2) :
        (hist.roe == null ? 'thiếu ROE' : 'ROE ' + fmtN(hist.roe * 100, 1) + '% không vượt tăng trưởng dài hạn: không áp dụng'),
      'P/B hợp lý theo ROE; r = ' + fmtN(cfg.rf * 100, 1) + '% + beta ' + fmtN(b, 2) + ' × ' + fmtN(cfg.mrp * 100, 1) + '%' +
        (r > rCapm ? ', nâng lên mức sàn ' + fmtN(r * 100, 1) + '%' : ''));

    const ok = methods.filter((m) => m.value != null);
    const wSum = ok.reduce((s, m) => s + m.w, 0);
    ok.forEach((m) => { m.wUsed = m.w / wSum; });
    const fair = ok.length ? ok.reduce((s, m) => s + m.value * m.wUsed, 0) : null;
    const lo = ok.length ? Math.min.apply(null, ok.map((m) => m.value)) : null;
    const hi = ok.length ? Math.max.apply(null, ok.map((m) => m.value)) : null;
    const upside = fair != null && priceVnd ? fair / priceVnd - 1 : null;
    let verdict = null;
    if (upside != null) verdict = cfg.verdict.find((v) => upside >= v[0])[1];
    const out = {
      symbol: row.symbol, kind: kind, price: row.price, priceVnd: priceVnd, eps: eps, bvps: bvps,
      methods: methods, fair: fair, lo: lo, hi: hi, upside: upside, verdict: verdict,
      spread: lo > 0 ? hi / lo : null, peer: peer, hist: hist,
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
      out.push(by.ri.value ? 'Với ROE bình quân ' + fmtN(v.hist.roe * 100, 1) + '% so với chi phí vốn chủ ' + fmtN(v.r * 100, 1) + '% (beta ' + fmtN(v.beta, 2) +
        '), P/B hợp lý khoảng ' + fmtN(by.ri.value / v.bvps, 2) + ' lần, tương ứng ' + k(by.ri.value) + ' nghìn đồng/cp' +
        (v.hist.roe < v.r ? '; ROE thấp hơn chi phí vốn nên doanh nghiệp chưa tạo thêm giá trị trên mỗi đồng vốn.' : '.') :
        'Phương pháp thu nhập thặng dư không áp dụng được do ROE bình quân không vượt mức tăng trưởng dài hạn giả định.');
    }
    if (by.graham && by.graham.value) {
      out.push('Công thức Graham có tính tăng trưởng (' + by.graham.note + ') cho giá trị ' + k(by.graham.value) + ' nghìn đồng/cp.');
    }
    const warn = [];
    if (v.spread && v.spread >= cfg.spreadWarn) warn.push('các phương pháp chênh nhau ' + fmtN(v.spread, 1) + ' lần nên độ tin cậy thấp');
    if (v.peer.fallback) warn.push('ngành có ít mã so sánh nên dùng trung vị toàn bộ file');
    if (!v.betaInfo) warn.push('chưa tính được beta, tạm lấy beta = 1');
    out.push('Kết luận định giá: ' + (v.verdict || 'chưa đủ dữ liệu') + '.' + (warn.length ? ' Lưu ý: ' + warn.join('; ') + '.' : ''));
    return out;
  }

  function fmtN(x, d) {
    if (x == null || !isFinite(x)) return '–';
    d = d == null ? 0 : d;
    return Number(x).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  VST.valuation = { analyze: analyze, beta: beta, _: { median: median, peers: peers, history: history } };
})();
