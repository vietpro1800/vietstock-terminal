// Chứng quyền có bảo đảm (CW) — hàm tính thuần, không DOM, không mạng (VST.warrants). Chạy được trong Node.
// Quy ước: giá CW, giá cơ sở (S), giá thực hiện (K) theo ĐỒNG; tỷ lệ chuyển đổi n = số CW đổi 1 cổ phiếu (n:1);
// thời gian T theo năm lịch (ngày / 365); biến động, lãi suất dạng thập phân (0,3 = 30%).
// CW Việt Nam: quyền mua kiểu Âu, thanh toán tiền mặt = max(0, giá thanh toán − K) / n, giá thanh toán = bình quân giá đóng cửa 5 phiên
// trước ngày đáo hạn. Khi cổ phiếu cơ sở chia cổ tức, HOSE điều chỉnh K và n nên mô hình không trừ cổ tức (q = 0).
//   bs(o)            giá Black-Scholes và các hệ số nhạy cho 1 cổ phiếu cơ sở
//   impliedVol(...)  biến động ngụ ý từ giá CW (chia đôi khoảng), null nếu giá thấp hơn giá trị nội tại
//   histVol(closes, n)  biến động lịch sử n phiên, năm hóa √250
//   analyze(term, q) mọi chỉ số của một CW; payoff, scenario, breakevenPath: máy tính kịch bản
//   parseTerms / parsePaste / mergeTerms: đọc điều khoản; filter / sortRows / toCsv / summary / byGroup / expiries: bảng
(function (root) {
  const VST = (root.VST = root.VST || {});
  const DAY = 86400000;
  const VN = 7 * 3600000;
  const TICK = 10; // bước giá CW trên HOSE: 10 đồng (cũng là giá thấp nhất)

  // ---------- Xác suất ----------
  function pdf(x) { return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI); }
  // Hàm phân phối chuẩn tích lũy (W. J. Cody / Hart, sai số ~1e-15 theo thuật toán của Graeme West 2005).
  function cdf(x) {
    const z = Math.abs(x);
    if (z > 37) return x > 0 ? 1 : 0;
    const e = Math.exp(-z * z / 2);
    let c;
    if (z < 7.07106781186547) {
      let b = 3.52624965998911e-2 * z + 0.700383064443688;
      b = b * z + 6.37396220353165; b = b * z + 33.912866078383; b = b * z + 112.079291497871;
      b = b * z + 221.213596169931; b = b * z + 220.206867912376;
      c = e * b;
      b = 8.83883476483184e-2 * z + 1.75566716318264;
      b = b * z + 16.064177579207; b = b * z + 86.7807322029461; b = b * z + 296.564248779674;
      b = b * z + 637.333633378831; b = b * z + 793.826512519948; b = b * z + 440.413735824752;
      c /= b;
    } else {
      let b = z + 0.65;
      b = z + 4 / b; b = z + 3 / b; b = z + 2 / b; b = z + 1 / b;
      c = e / b / 2.506628274631;
    }
    return x > 0 ? 1 - c : c;
  }

  // ---------- Black-Scholes ----------
  // o = { S, K, T, r, sigma, q = 0, type = 'C' | 'P' } → { price, delta, gamma, theta (1 ngày lịch), vega (1 điểm % biến động), rho (1 điểm %), d1, d2, itm }
  // itm = xác suất (trung hòa rủi ro) giá cuối kỳ vượt K. Hết hạn (T ≤ 0) hoặc sigma = 0 → giá trị nội tại.
  function bs(o) {
    const S = +o.S, K = +o.K, T = +o.T, r = +o.r || 0, q = +o.q || 0, v = +o.sigma, put = o.type === 'P';
    if (!(S > 0) || !(K > 0)) return null;
    const sign = put ? -1 : 1;
    if (!(T > 0) || !(v > 0)) {
      const t = Math.max(0, T || 0);
      const fwd = S * Math.exp(-q * t) - K * Math.exp(-r * t);
      const on = sign * fwd > 0;
      return { price: Math.max(0, sign * fwd), delta: on ? sign * Math.exp(-q * t) : 0, gamma: 0, theta: 0, vega: 0, rho: 0, d1: null, d2: null, itm: on ? 1 : 0 };
    }
    const sq = Math.sqrt(T), dq = Math.exp(-q * T), dr = Math.exp(-r * T);
    const d1 = (Math.log(S / K) + (r - q + v * v / 2) * T) / (v * sq), d2 = d1 - v * sq;
    const n1 = cdf(sign * d1), n2 = cdf(sign * d2), p1 = pdf(d1);
    return {
      price: sign * (S * dq * n1 - K * dr * n2),
      delta: sign * dq * n1,
      gamma: dq * p1 / (S * v * sq),
      theta: (-S * dq * p1 * v / (2 * sq) - sign * r * K * dr * n2 + sign * q * S * dq * n1) / 365,
      vega: S * dq * p1 * sq / 100,
      rho: sign * K * T * dr * n2 / 100,
      d1: d1, d2: d2, itm: n2,
    };
  }

  // Biến động ngụ ý từ giá 1 CW. o = { price, ratio, S, K, T, r, type }. Trả null nếu không có nghiệm trong 1% – 500%.
  function impliedVol(o) {
    const target = +o.price * +o.ratio;
    if (!(target > 0) || !(o.S > 0) || !(o.K > 0) || !(o.T > 0)) return null;
    const f = (v) => bs({ S: o.S, K: o.K, T: o.T, r: o.r, q: o.q, sigma: v, type: o.type }).price - target;
    let lo = 0.01, hi = 5;
    if (f(lo) > 0 || f(hi) < 0) return null;
    for (let i = 0; i < 80; i++) {
      const m = (lo + hi) / 2;
      if (f(m) > 0) hi = m; else lo = m;
      if (hi - lo < 1e-7) break;
    }
    return (lo + hi) / 2;
  }

  // Biến động lịch sử n phiên gần nhất từ mảng giá đóng cửa cũ → mới (độ lệch chuẩn lợi suất log × √250). Cần ≥ 60% số phiên.
  function histVol(closes, n) {
    const r = [];
    for (let i = Math.max(1, closes.length - n); i < closes.length; i++) {
      if (closes[i] > 0 && closes[i - 1] > 0) r.push(Math.log(closes[i] / closes[i - 1]));
    }
    if (r.length < Math.max(5, n * 0.6)) return null;
    const m = r.reduce((a, b) => a + b, 0) / r.length;
    return Math.sqrt(r.reduce((a, b) => a + (b - m) * (b - m), 0) / (r.length - 1)) * Math.sqrt(250);
  }

  // ---------- Ngày ----------
  function dayMs(iso) { const m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(iso || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; }
  function today(nowMs) { const v = nowMs + VN; return v - (((v % DAY) + DAY) % DAY); }
  // Số ngày lịch từ hôm nay (giờ VN) đến ngày iso (âm = đã qua).
  function daysTo(iso, nowMs) { return Math.round((dayMs(iso) - today(nowMs)) / DAY); }
  function iso(s) {
    s = String(s == null ? '' : s).trim();
    let m = /^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})$/.exec(s);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
    if (!m) return null;
    const out = m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    return +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31 ? out : null;
  }
  function fmtDate(s) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : '—'; }

  // ---------- Điều khoản ----------
  const SYM = /^C[A-Z0-9]{3}\d{4}$/;
  const ISSUERS = {
    ACBS: 'Chứng khoán ACB', BSC: 'Chứng khoán BIDV', HSC: 'Chứng khoán TP.HCM', KAFI: 'Chứng khoán KAFI', KBSV: 'Chứng khoán KB Việt Nam',
    KIS: 'Chứng khoán KIS Việt Nam', LPBS: 'Chứng khoán LPBank', MBS: 'Chứng khoán MB', MSVN: 'Chứng khoán Maybank', PHS: 'Chứng khoán Phú Hưng',
    PINETREE: 'Chứng khoán Pinetree', SSI: 'Chứng khoán SSI', SSV: 'Chứng khoán Shinhan', TCBS: 'Chứng khoán Kỹ Thương', VIETCAP: 'Chứng khoán Vietcap',
    VND: 'Chứng khoán VNDIRECT', VPBANKS: 'Chứng khoán VPBank',
  };
  // Tên TCPH trong các nguồn ghi khác nhau → tên chung.
  const ISSUER_ALIAS = { VNDS: 'VND', VNDIRECT: 'VND', KAI: 'KAFI', LPS: 'LPBS', HCM: 'HSC', HFT: 'PINETREE', VCI: 'VIETCAP', MAYBANK: 'MSVN', MSBS: 'MSVN', VPBANK: 'VPBANKS', TCX: 'TCBS', SHINHAN: 'SSV' };
  function issuerOf(s, name) {
    const x = String(s || '').trim().toUpperCase();
    // SSI ghi nhầm TCPH của vài mã ("1", "2", "10M"): lấy lại từ tên chứng quyền.
    if (!/^[A-Z]{3,}$/.test(x)) {
      const n = String(name || '').toUpperCase().match(/TCBS|KBSV|VPBANKS|VNDS?|KAFI|LPBS|ACBS|MSVN|HSC|KIS|SSI|SSV|MBS|PHS|BSC|PINETREE|VIETCAP/);
      return n ? ISSUER_ALIAS[n[0]] || n[0] : x || '—';
    }
    return ISSUER_ALIAS[x] || x;
  }
  function ratioNum(s) {
    s = String(s == null ? '' : s).trim().replace(/\s/g, '');
    const m = /^([\d.,]+):([\d.,]+)$/.exec(s);
    const f = (t) => +String(t).replace(',', '.');
    const v = m ? f(m[1]) / f(m[2]) : f(s);
    return v > 0 && isFinite(v) ? Math.round(v * 1e6) / 1e6 : null;
  }
  function makeTerm(o) {
    const sym = String(o.sym || '').trim().toUpperCase();
    const strike = +o.strike, ratio = ratioNum(o.ratio), maturity = iso(o.maturity);
    if (!SYM.test(sym) || !(strike > 0) || !ratio || !maturity) return null;
    return { sym: sym, under: String(o.under || sym.slice(1, 4)).toUpperCase(), issuer: issuerOf(o.issuer, o.name), type: o.type === 'P' ? 'P' : 'C',
      strike: strike, ratio: ratio, maturity: maturity, last: iso(o.last) || maturity, first: iso(o.first) };
  }
  // Bảng nền js/warrants-data.js → { mã → điều khoản }
  function parseTerms(text) {
    const out = {};
    String(text || '').split('\n').forEach(function (line) {
      const p = line.trim().split('|');
      if (p.length < 6) return;
      const t = makeTerm({ sym: p[0], issuer: p[1], strike: p[2], ratio: p[3], maturity: p[4], last: p[5], first: p[6] });
      if (t) out[t.sym] = t;
    });
    return out;
  }

  // Đọc nội dung người dùng dán: (1) JSON bảng giá chứng quyền SSI; (2) bảng chép từ Excel (có dòng tiêu đề hoặc đúng thứ tự
  // Mã | Giá thực hiện | Tỷ lệ | Ngày đáo hạn). → { terms, quotes, count, date, error }
  function parsePaste(text) {
    const s = String(text || '').trim();
    if (!s) return { terms: {}, quotes: {}, count: 0, error: 'Chưa có nội dung.' };
    if (s.indexOf('{') >= 0 && s.indexOf('exercisePrice') >= 0) return parseSsi(s);
    return parseTable(s);
  }
  function parseSsi(input) {
    let json = input;
    if (typeof input === 'string') {
      try { json = JSON.parse(input.slice(input.indexOf('{'), input.lastIndexOf('}') + 1)); } catch (e) {
        return { terms: {}, quotes: {}, count: 0, error: 'Nội dung bị cắt mất một phần. Hãy chọn tất cả rồi chép lại.' };
      }
    }
    const list = (json && json.data && (json.data.coveredWarrantData || json.data)) || [];
    const terms = {}, quotes = {};
    let date = null;
    (Array.isArray(list) ? list : [list]).forEach(function (o) {
      if (!o || !o.stockSymbol) return;
      const t = makeTerm({ sym: o.stockSymbol, under: o.underlyingSymbol, issuer: o.issuerName, name: o.companyNameVi || o.companyNameEn, type: o.coveredWarrantType,
        strike: o.exercisePrice, ratio: o.exerciseRatio, maturity: o.maturityDate, last: o.lastTradingDate, first: o.firstTradingDate });
      if (!t) return;
      terms[t.sym] = t;
      const d = iso(o.tradingDate);
      if (d && (!date || d > date)) date = d;
      const n = (v) => (+v > 0 ? +v : null);
      quotes[t.sym] = { price: n(o.matchedPrice), ref: n(o.refPrice), vol: +o.nmTotalTradedQty || 0, value: +o.nmTotalTradedValue || 0,
        bid: n(o.best1Bid), ask: n(o.best1Offer), bidVol: +o.best1BidVol || 0, askVol: +o.best1OfferVol || 0 };
    });
    const count = Object.keys(terms).length;
    return { terms: terms, quotes: quotes, count: count, date: date, error: count ? null : 'Không thấy chứng quyền nào trong nội dung đã dán.' };
  }
  function fold(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim(); }
  // Số kiểu Việt Nam / Mỹ: '27.420', '27,420', '27420', '27,42' (nghìn đồng) → đồng.
  function priceNum(s) {
    s = String(s == null ? '' : s).replace(/[^\d.,]/g, '');
    if (!s) return null;
    let v;
    if (/^\d{1,3}([.,]\d{3})+$/.test(s)) v = +s.replace(/[.,]/g, '');
    else v = +s.replace(',', '.');
    if (!(v > 0)) return null;
    return v < 1000 ? Math.round(v * 1000) : v;
  }
  const HEADS = [
    ['sym', /^(ma( cw| chung quyen| ck)?|cw code|symbol|code|cw)$/], ['strike', /gia thuc hien|exercise price|strike|\bgth\b/],
    ['ratio', /ty le|ratio|tlcd/], ['maturity', /dao han|maturity|ngay dh/], ['last', /gd cuoi|giao dich cuoi|last trading/],
    ['issuer', /tcph|phat hanh|issuer/], ['under', /co so|underlying|ckcs/],
  ];
  function parseTable(s) {
    const lines = s.split(/\r?\n/).map((l) => l.split(l.indexOf('\t') >= 0 ? '\t' : l.indexOf(';') >= 0 ? ';' : l.indexOf('|') >= 0 ? '|' : /\s{2,}/).map((x) => x.trim())).filter((c) => c.length > 1);
    let map = null;
    const terms = {};
    let bad = 0;
    lines.forEach(function (c) {
      const at = c.findIndex((x) => SYM.test(x.toUpperCase()));
      if (at < 0) {
        const m = {};
        c.forEach((x, i) => { const f = fold(x); const h = HEADS.find((k) => m[k[0]] == null && k[1].test(f)); if (h) m[h[0]] = i; });
        if (m.strike != null && m.ratio != null) map = m;
        return;
      }
      const g = (k, i) => (map ? (map[k] != null ? c[map[k]] : null) : c[at + i]);
      const t = makeTerm({ sym: c[at], strike: priceNum(g('strike', 1)), ratio: g('ratio', 2), maturity: g('maturity', 3), last: map ? g('last') : null,
        issuer: map ? g('issuer') : null, under: null });
      if (t) terms[t.sym] = t; else bad++;
    });
    const count = Object.keys(terms).length;
    return { terms: terms, quotes: {}, count: count, bad: bad, date: null,
      error: count ? null : 'Không đọc được dòng nào. Bảng cần có cột Mã, Giá thực hiện, Tỷ lệ chuyển đổi, Ngày đáo hạn.' };
  }

  // Ghép: bảng nền < bản người dùng cập nhật (mã nào có trong bản cập nhật thì thay; TCPH / ngày thiếu lấy lại bản cũ).
  function mergeTerms(base, extra) {
    const out = Object.assign({}, base);
    Object.keys(extra || {}).forEach(function (s) {
      const e = extra[s], b = out[s];
      if (!e || !(e.strike > 0) || !(e.ratio > 0) || !iso(e.maturity)) return;
      out[s] = Object.assign({}, b, e, {
        issuer: e.issuer && e.issuer !== '—' ? e.issuer : (b && b.issuer) || '—',
        first: e.first || (b && b.first) || null,
        last: e.last && e.last !== e.maturity ? e.last : (b && b.last) || e.last || e.maturity,
      });
    });
    return out;
  }

  // Danh sách VNDirect /v4/stocks?q=type:COVERED_WARRANT → [{ sym, under, issuer, months, listed, delisted }]
  function parseVndList(json) {
    return ((json && json.data) || []).filter((o) => o && SYM.test(o.code || '')).map(function (o) {
      const m = /quyền (mua|bán) (\S+) kỳ hạn (\d+) tháng của (.+)$/i.exec(o.companyName || '');
      return { sym: o.code, under: m ? m[2].toUpperCase() : o.code.slice(1, 4), issuer: issuerOf(m ? m[4] : '', o.companyName), months: m ? +m[3] : null,
        listed: iso(o.listedDate), delisted: iso(o.delistedDate) };
    });
  }

  // ---------- Chỉ số của một CW ----------
  const ATM_BAND = 0.02; // |S/K − 1| ≤ 2% coi là ngang giá
  // q = { price (đồng/CW), S (đồng), sigma (biến động dùng định giá), r, now (ms) }
  function analyze(t, q) {
    const now = q.now, S = q.S > 0 ? +q.S : null, price = q.price > 0 ? +q.price : null;
    const days = daysTo(t.maturity, now), tradeDays = daysTo(t.last, now);
    const T = Math.max(0, days) / 365;
    const put = t.type === 'P', sg = put ? -1 : 1;
    const out = { days: days, tradeDays: tradeDays, T: T, S: S, price: price, expired: tradeDays < 0 };
    if (price) out.breakeven = t.strike + sg * price * t.ratio;
    if (S) {
      out.moneyness = S / t.strike - 1;
      out.state = Math.abs(out.moneyness) <= ATM_BAND ? 'atm' : sg * out.moneyness > 0 ? 'itm' : 'otm';
      out.intrinsic = Math.max(0, sg * (S - t.strike)) / t.ratio;
    }
    if (S && price) {
      out.toBreakeven = out.breakeven / S - 1;            // % cơ sở cần đi để hòa vốn (mua: dương = cần tăng)
      out.timeValue = price - out.intrinsic;
      out.gearing = S / (price * t.ratio);                // đòn bẩy đơn giản
      out.premium = sg * (out.breakeven - S) / S;         // phần bù (premium) so với mua thẳng cổ phiếu
      out.premiumYear = T > 0 ? out.premium / T : null;
      out.iv = impliedVol({ price: price, ratio: t.ratio, S: S, K: t.strike, T: T, r: q.r, type: t.type });
      out.ivWeak = price <= TICK;                         // giá chạm mức thấp nhất 10 đồng: IV chỉ là cận trên
    }
    if (S && q.sigma > 0) {
      const g = bs({ S: S, K: t.strike, T: T, r: q.r, sigma: q.sigma, type: t.type });
      out.sigma = q.sigma;
      out.theo = g.price / t.ratio;
      out.delta = g.delta;
      out.gamma = g.gamma;
      out.thetaDay = g.theta / t.ratio;                   // đồng/CW mất đi sau 1 ngày lịch
      out.vega = g.vega / t.ratio;                        // đồng/CW khi biến động tăng 1 điểm %
      out.probItm = g.itm;
      if (price) {
        out.diff = out.theo > 0 ? price / out.theo - 1 : null; // > 0: đắt hơn lý thuyết
        out.effLev = out.gearing * Math.abs(g.delta);
        out.thetaPct = out.thetaDay / price;
        const b = bs({ S: S, K: out.breakeven, T: T, r: q.r, sigma: q.sigma, type: t.type });
        out.probBe = b.itm;                               // xác suất hòa vốn khi giữ tới đáo hạn
        out.ivGap = out.iv != null ? out.iv - q.sigma : null;
      }
    }
    return out;
  }

  // Giá lý thuyết của 1 CW khi cơ sở = S, sau `fwd` ngày, biến động sigma.
  function theoAt(t, S, daysLeft, sigma, r) {
    const g = bs({ S: S, K: t.strike, T: Math.max(0, daysLeft) / 365, r: r, sigma: sigma, type: t.type });
    return g ? g.price / t.ratio : null;
  }
  // Lãi lỗ khi đáo hạn: [{ S, value (đồng/CW), pnl (thập phân so với giá mua) }] từ S×(1−span) tới S×(1+span), luôn có điểm K và hòa vốn.
  function payoff(t, buy, S, span, steps) {
    const sg = t.type === 'P' ? -1 : 1, be = t.strike + sg * buy * t.ratio;
    const lo = Math.max(1, Math.min(S * (1 - span), t.strike * 0.97)), hi = Math.max(S * (1 + span), be * 1.05);
    const xs = [t.strike, be];
    for (let i = 0; i <= steps; i++) xs.push(lo + (hi - lo) * i / steps);
    return xs.filter((x) => x >= lo && x <= hi).sort((a, b) => a - b).map(function (x) {
      const v = Math.max(0, sg * (x - t.strike)) / t.ratio;
      return { S: x, value: v, pnl: buy > 0 ? v / buy - 1 : null };
    });
  }
  // Bảng kịch bản: moves = [−0.1 … 0.1] thay đổi cơ sở, days = [0, 7, 14…] số ngày trôi qua → rows[i][j] = { S, left, price, pnl }
  // Chọn CW theo nhận định: cơ sở đi tới target (đồng) sau `after` ngày thì mã nào lời nhiều nhất.
  // o = { under, target, after, r, now, fee, tax, valueMin (đồng, theo GTGD TB 20 phiên hoặc phiên cuối), priceMin }
  // Biến động giữ nguyên mức ngụ ý hiện tại (giá sát sàn thì dùng biến động lịch sử). Trả [{ row, sigma, est, win, flat, down, need, ratio }] xếp theo lãi khi đúng;
  // win / flat / down = tỷ suất sau phí thuế nếu đúng nhận định / cơ sở đứng yên / cơ sở đi ngược 5% (sau cùng số ngày); need = cơ sở phải tới giá nào để hòa vốn lúc đó.
  // So với các chứng quyền CÙNG CƠ SỞ: khớp đường cong biến động ngụ ý theo vị trí so với giá thực hiện (bậc 2, có trọng số thanh khoản), rồi tính giá mỗi mã theo đường cong đó.
  // Ghi vào từng dòng: peerIv (biến động ngụ ý mà các mã cùng cơ sở đang trả), peer (giá cao / thấp hơn bao nhiêu %, thập phân). Cần ≥ 6 mã, bỏ mã giá sàn, dưới 14 ngày, dưới 30 đồng, không khớp trong phiên (giá cũ).
  function peerGaps(rows, r) {
    const g = {};
    rows.forEach((x) => { x.peer = null; x.peerIv = null; if (x.iv != null && !x.ivWeak && !x.expired && x.days >= 14 && x.price >= 30 && x.S > 0 && (x.vol == null || x.vol > 0)) (g[x.under] = g[x.under] || []).push(x); });
    Object.keys(g).forEach(function (k) {
      let a = g[k]; if (a.length < 6) return;
      const X = (x) => Math.log(x.strike / x.S), W0 = (x) => Math.sqrt(1 + (x.avgValue || x.value || 0) / 1e7);
      const med = median(a.map((x) => x.iv)); let use = a.filter((x) => x.iv < med * 2.5), c = null;
      for (let pass = 0; pass < 2; pass++) {
        c = fit2(use.map(X), use.map((x) => x.iv), use.map(W0)); if (!c) return;
        const res = use.map((x) => Math.abs(x.iv - at(c, X(x)))), m = median(res);
        const keep = use.filter((x, i) => res[i] <= 4 * m + 1e-9); if (keep.length < 6) break; use = keep;   // bỏ mã lệch quá xa khỏi đường khớp
      }
      const xs = use.map(X), lo = Math.min.apply(null, xs), hi = Math.max.apply(null, xs), c2 = fit2(xs, use.map((x) => x.iv), use.map(W0)) || c;
      a.forEach(function (x) {
        const v = at(c2, Math.max(lo, Math.min(hi, X(x)))); if (!(v > 0.05)) return;
        const fair = theoAt(x, x.S, x.days, v, r); if (!(fair > 0)) return;
        x.peerIv = v; x.peer = x.price / fair - 1;
      });
    });
    return rows;
  }
  const at = (c, x) => c[0] + c[1] * x + c[2] * x * x;
  // Bình phương tối thiểu bậc 2 có trọng số, ridge nhỏ cho hệ số bậc 1, 2 để không vẹo khi ít điểm.
  function fit2(x, y, w) {
    const A = [[0, 0, 0], [0, 0.02, 0], [0, 0, 0.02]], b = [0, 0, 0];
    for (let i = 0; i < x.length; i++) { const f = [1, x[i], x[i] * x[i]]; for (let p = 0; p < 3; p++) { b[p] += w[i] * f[p] * y[i]; for (let q = 0; q < 3; q++) A[p][q] += w[i] * f[p] * f[q]; } }
    for (let p = 0; p < 3; p++) { let m = p; for (let q = p + 1; q < 3; q++) if (Math.abs(A[q][p]) > Math.abs(A[m][p])) m = q; if (Math.abs(A[m][p]) < 1e-12) return null; const t = A[p]; A[p] = A[m]; A[m] = t; const u = b[p]; b[p] = b[m]; b[m] = u;
      for (let q = 0; q < 3; q++) if (q !== p) { const k = A[q][p] / A[p][p]; for (let j = p; j < 3; j++) A[q][j] -= k * A[p][j]; b[q] -= k * b[p]; } }
    return [b[0] / A[0][0], b[1] / A[1][1], b[2] / A[2][2]];
  }
  function pick(rows, o) {
    const net = (est, buy) => (est * (1 - (o.fee || 0) - (o.tax || 0)) - buy * (1 + (o.fee || 0))) / (buy * (1 + (o.fee || 0)));
    return rows.filter((r) => r.under === o.under && !r.expired && r.price >= (o.priceMin || 20) && r.S > 0 && r.tradeDays >= o.after && Math.max(r.value || 0, r.avgValue || 0) >= (o.valueMin || 0)).map(function (r) {
      const sigma = r.ivWeak || r.iv == null ? r.sigma : r.iv, left = r.days - o.after;
      if (!(sigma > 0)) return null;
      const at = (S) => net(theoAt(r, S, left, sigma, o.r), r.price), dir = o.target >= r.S ? 1 : -1;
      let lo = r.S * 0.3, hi = r.S * 3; // giá cơ sở hòa vốn tại thời điểm đó (CW mua: hàm tăng theo S)
      if (r.type !== 'P') for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (at(m) < 0) lo = m; else hi = m; }
      const win = at(o.target), flat = at(r.S), down = at(r.S * (1 - 0.05 * dir));
      return { row: r, sigma: sigma, est: theoAt(r, o.target, left, sigma, o.r), win: win, flat: flat, down: down, need: r.type === 'P' ? null : hi, ratio: win > 0 && down < 0 ? win / -down : null };
    }).filter(Boolean).sort((a, b) => b.win - a.win);
  }
  function scenario(t, o) {
    const left = daysTo(t.maturity, o.now);
    return o.moves.map((m) => o.days.map(function (d) {
      const S = o.S * (1 + m), l = Math.max(0, left - d);
      const p = theoAt(t, S, l, o.sigma, o.r);
      return { S: S, left: l, price: p, pnl: o.buy > 0 && p != null ? p / o.buy - 1 : null };
    }));
  }

  // Lịch sử biến động ngụ ý từ nến CW + nến cơ sở (giá nghìn đồng): [{ time, price, S, iv }]. Dùng K, n hiện tại (đã điều chỉnh).
  function ivHistory(t, cwBars, underBars, r) {
    const byDay = {};
    (underBars || []).forEach((b) => { byDay[Math.floor((b.time * 1000 + VN) / DAY)] = b.close * 1000; });
    return (cwBars || []).map(function (b) {
      const day = Math.floor((b.time * 1000 + VN) / DAY), S = byDay[day], price = Math.round(b.close * 100) * 10;
      const left = Math.round(dayMs(t.maturity) / DAY - day);
      const iv = S && price > TICK && left > 0 ? impliedVol({ price: price, ratio: t.ratio, S: S, K: t.strike, T: left / 365, r: r, type: t.type }) : null;
      return { time: b.time, price: price, S: S || null, vol: b.volume, iv: iv };
    });
  }

  // ---------- Bảng: lọc, sắp xếp, tổng hợp ----------
  // Dòng = Object.assign({}, term, analyze(...), { vol, value, chg (thập phân), avgValue })
  const FILTERS = {
    effMin: { label: 'Đòn bẩy hiệu dụng từ', unit: 'lần', get: (r) => r.effLev, cmp: 'min' },
    daysMin: { label: 'Còn ít nhất', unit: 'ngày', get: (r) => r.days, cmp: 'min' },
    daysMax: { label: 'Còn nhiều nhất', unit: 'ngày', get: (r) => r.days, cmp: 'max' },
    beMax: { label: 'Cần tăng để hòa vốn tối đa', unit: '%', get: (r) => (r.toBreakeven == null ? null : r.toBreakeven * 100), cmp: 'max' },
    diffMax: { label: 'Giá so lý thuyết tối đa', unit: '%', get: (r) => (r.diff == null ? null : r.diff * 100), cmp: 'max' },
    peerMax: { label: 'So mã cùng cơ sở tối đa', unit: '%', get: (r) => (r.peer == null ? null : r.peer * 100), cmp: 'max' },
    valueMin: { label: 'GTGD phiên từ', unit: 'triệu', get: (r) => (r.value == null ? null : r.value / 1e6), cmp: 'min' },
    priceMin: { label: 'Giá CW từ', unit: 'đ', get: (r) => r.price, cmp: 'min' },
    deltaMin: { label: 'Delta từ', unit: '', get: (r) => r.delta, cmp: 'min' },
  };
  const PRESETS = [
    { id: 'all', label: 'Tất cả', f: {} },
    { id: 'near', label: 'Gần hòa vốn', hint: 'Cần tăng không quá 8% để hòa vốn, còn ít nhất 45 ngày, có thanh khoản', f: { beMax: 8, daysMin: 45, valueMin: 50 } },
    { id: 'lever', label: 'Đòn bẩy cao', hint: 'Đòn bẩy hiệu dụng từ 6 lần, delta từ 0,3, còn ít nhất 30 ngày', f: { effMin: 6, deltaMin: 0.3, daysMin: 30, valueMin: 50 } },
    { id: 'cheap', label: 'Rẻ hơn lý thuyết', hint: 'Giá thấp hơn giá lý thuyết từ 10%, còn ít nhất 45 ngày, giá từ 50 đồng', f: { diffMax: -10, daysMin: 45, priceMin: 50, valueMin: 20 } },
    { id: 'peer', label: 'Rẻ hơn mã cùng cơ sở', hint: 'Giá thấp hơn từ 10% so với mức các chứng quyền cùng cổ phiếu đang giao dịch, còn ít nhất 30 ngày, có thanh khoản', f: { peerMax: -10, daysMin: 30, valueMin: 20, priceMin: 50 } },
    { id: 'long', label: 'Kỳ hạn dài, trong giá', hint: 'Còn ít nhất 120 ngày, đang trong giá', f: { daysMin: 120 }, state: 'itm' },
    { id: 'liquid', label: 'Thanh khoản tốt', hint: 'Giá trị giao dịch phiên từ 500 triệu đồng', f: { valueMin: 500 } },
    { id: 'risk', label: 'Sắp đáo hạn', hint: 'Còn không quá 21 ngày: phần lớn giá trị thời gian mất rất nhanh', f: { daysMax: 21 } },
  ];
  function cleanFilter(f) {
    const out = {};
    Object.keys(FILTERS).forEach(function (k) { const v = f && f[k]; if (v !== '' && v != null && isFinite(+v)) out[k] = +v; });
    return out;
  }
  // o = { q, under, issuer, state, f }
  function filter(rows, o) {
    o = o || {};
    const f = cleanFilter(o.f), keys = Object.keys(f), q = String(o.q || '').trim().toUpperCase();
    return rows.filter(function (r) {
      if (o.under && r.under !== o.under) return false;
      if (o.issuer && r.issuer !== o.issuer) return false;
      if (o.state && r.state !== o.state) return false;
      if (q && r.sym.indexOf(q) < 0 && r.under.indexOf(q) < 0 && r.issuer.indexOf(q) < 0) return false;
      return keys.every(function (k) { const v = FILTERS[k].get(r); return v != null && (FILTERS[k].cmp === 'min' ? v >= f[k] : v <= f[k]); });
    });
  }
  // Ô trống luôn xếp cuối; bằng nhau thì theo mã.
  function sortRows(rows, key, dir) {
    const s = dir === 'asc' ? 1 : -1;
    return rows.slice().sort(function (a, b) {
      const x = a[key], y = b[key];
      const nx = x == null || (typeof x === 'number' && !isFinite(x)), ny = y == null || (typeof y === 'number' && !isFinite(y));
      if (nx || ny) return nx && ny ? (a.sym < b.sym ? -1 : 1) : nx ? 1 : -1;
      if (x === y) return a.sym < b.sym ? -1 : 1;
      return (x < y ? -1 : 1) * s;
    });
  }
  function median(a) { const s = a.filter((v) => v != null && isFinite(v)).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  function summary(rows) {
    const live = rows.filter((r) => !r.expired);
    const o = { total: live.length, value: 0, vol: 0, up: 0, down: 0, flat: 0, traded: 0, itm: 0, atm: 0, otm: 0, soon: 0, floor10: 0 };
    live.forEach(function (r) {
      o.value += r.value || 0; o.vol += r.vol || 0;
      if (r.vol > 0) o.traded++;
      if (r.chg != null) { if (r.chg > 1e-9) o.up++; else if (r.chg < -1e-9) o.down++; else o.flat++; }
      if (r.state) o[r.state]++;
      if (r.days <= 21) o.soon++;
      if (r.price != null && r.price <= TICK) o.floor10++;
    });
    o.iv = median(live.filter((r) => !r.ivWeak && r.days >= 14).map((r) => r.iv));
    o.diff = median(live.filter((r) => !r.ivWeak && r.days >= 14).map((r) => r.diff));
    return o;
  }
  // Gộp theo mã cơ sở ('under') hoặc TCPH ('issuer'), xếp theo GTGD.
  function byGroup(rows, key) {
    const g = {};
    rows.filter((r) => !r.expired).forEach(function (r) { (g[r[key]] = g[r[key]] || []).push(r); });
    const total = rows.reduce((a, r) => a + (r.expired ? 0 : r.value || 0), 0);
    return Object.keys(g).map(function (k) {
      const s = summary(g[k]);
      const a = g[k][0];
      return { key: k, n: s.total, value: s.value, vol: s.vol, share: total > 0 ? s.value / total : null, up: s.up, down: s.down, itm: s.itm, iv: s.iv, diff: s.diff,
        S: key === 'under' ? a.S : null, underChg: key === 'under' ? a.underChg : null, hv20: key === 'under' ? a.hv20 : null, hv60: key === 'under' ? a.hv60 : null };
    }).sort((a, b) => b.value - a.value || b.n - a.n || (a.key < b.key ? -1 : 1));
  }
  // Lịch đáo hạn: các ngày GD cuối sắp tới → [{ date, days, items: [mã…] }]
  function expiries(rows, maxDays) {
    const g = {};
    rows.forEach(function (r) { if (r.tradeDays >= 0 && r.tradeDays <= maxDays) (g[r.last] = g[r.last] || []).push(r); });
    return Object.keys(g).sort().map((d) => ({ date: d, days: g[d][0].tradeDays, items: g[d].sort((a, b) => (b.value || 0) - (a.value || 0)) }));
  }

  // CW cùng mã cơ sở để so sánh: còn hạn, xếp theo độ chênh giá so lý thuyết (rẻ trước), giữ mã đang xem.
  function alternatives(rows, sym, n) {
    const me = rows.find((r) => r.sym === sym);
    if (!me) return [];
    const list = rows.filter((r) => r.under === me.under && !r.expired && r.sym !== sym && r.price > TICK && r.days >= 14);
    const near = list.map((r) => ({ r: r, d: Math.abs((r.moneyness || 0) - (me.moneyness || 0)) * 3 + Math.abs(r.days - me.days) / 180 })).sort((a, b) => a.d - b.d).slice(0, n).map((x) => x.r);
    return sortRows(near.concat(me), 'ivGap', 'asc');
  }

  // Nhận xét ngắn theo luật cố định → [{ kind: 'good' | 'warn' | 'bad' | 'info', text }]
  function notes(r) {
    const out = [];
    const pc = (v, d) => (v * 100).toFixed(d == null ? 1 : d).replace('.', ',') + '%';
    if (r.expired) { out.push({ kind: 'bad', text: 'Đã hết ngày giao dịch.' }); return out; }
    if (r.tradeDays <= 7) out.push({ kind: 'bad', text: 'Còn ' + r.tradeDays + ' ngày tới ngày giao dịch cuối cùng' + (r.state === 'otm' ? ' và đang ngoài giá: nhiều khả năng về 0.' : '.') });
    else if (r.days <= 21) out.push({ kind: 'warn', text: 'Sắp đáo hạn, giá trị thời gian mất nhanh' + (r.thetaPct != null ? ' (khoảng ' + pc(-r.thetaPct) + ' mỗi ngày).' : '.') });
    if (r.price != null && r.price <= TICK) out.push({ kind: 'bad', text: 'Giá đang ở mức thấp nhất 10 đồng, mỗi bước giá đã là 100% và khi bán thường không có người mua.' });
    if (r.diff != null && !r.ivWeak) {
      if (r.diff <= -0.1) out.push({ kind: 'good', text: 'Thấp hơn giá lý thuyết ' + pc(-r.diff, 0) + ' (tính theo biến động lịch sử).' });
      else if (r.diff >= 0.25) out.push({ kind: 'warn', text: 'Cao hơn giá lý thuyết ' + pc(r.diff, 0) + ': đang trả thêm tiền cho biến động ngụ ý.' });
    }
    if (r.toBreakeven != null) {
      if (r.toBreakeven <= 0) out.push({ kind: 'good', text: 'Giá cơ sở đã vượt điểm hòa vốn.' });
      else if (r.toBreakeven > 0.2) out.push({ kind: 'bad', text: r.under + ' phải tăng thêm ' + pc(r.toBreakeven) + ' mới hòa vốn khi đáo hạn.' });
      else out.push({ kind: 'info', text: r.under + ' cần tăng ' + pc(r.toBreakeven) + ' để hòa vốn khi đáo hạn.' });
    }
    if (r.value != null && r.value < 20e6) out.push({ kind: 'warn', text: 'Thanh khoản thấp: phiên gần nhất chỉ khớp ' + (r.value / 1e6).toFixed(1).replace('.', ',') + ' triệu đồng.' });
    return out;
  }

  // ---------- Xuất CSV (UTF-8 có BOM) ----------
  const STATE = { itm: 'Trong giá', atm: 'Ngang giá', otm: 'Ngoài giá' };
  const CSV = [
    ['Mã CW', (r) => r.sym], ['CK cơ sở', (r) => r.under], ['TCPH', (r) => r.issuer], ['Giá thực hiện', (r) => r.strike], ['Tỷ lệ chuyển đổi', (r) => r.ratio],
    ['Ngày GD cuối', (r) => r.last], ['Ngày đáo hạn', (r) => r.maturity], ['Số ngày còn lại', (r) => r.days], ['Giá CW', (r) => r.price], ['% thay đổi', (r) => pct(r.chg)],
    ['KL', (r) => r.vol], ['GTGD (đồng)', (r) => r.value], ['Giá cơ sở', (r) => r.S], ['Trạng thái', (r) => STATE[r.state] || ''], ['Hòa vốn', (r) => num(r.breakeven, 0)],
    ['% cần tăng để hòa vốn', (r) => pct(r.toBreakeven)], ['Đòn bẩy hiệu dụng', (r) => num(r.effLev, 2)], ['Giá lý thuyết', (r) => num(r.theo, 0)],
    ['% so lý thuyết', (r) => pct(r.diff)], ['Biến động ngụ ý %', (r) => pct(r.iv)], ['Biến động lịch sử %', (r) => pct(r.sigma)], ['Delta', (r) => num(r.delta, 3)],
    ['Gamma', (r) => (r.gamma == null ? '' : r.gamma.toExponential(3))], ['Theta (đồng/ngày)', (r) => num(r.thetaDay, 2)], ['Vega (đồng/1%)', (r) => num(r.vega, 2)],
    ['Xác suất hòa vốn %', (r) => pct(r.probBe)],
  ];
  function num(v, d) { return v == null || !isFinite(v) ? '' : String(+v.toFixed(d)); }
  function pct(v) { return v == null || !isFinite(v) ? '' : String(+(v * 100).toFixed(2)); }
  function toCsv(rows) {
    const q = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return '\ufeff' + [CSV.map((c) => q(c[0])).join(',')].concat(rows.map((r) => CSV.map((c) => q(c[1](r))).join(','))).join('\r\n');
  }

  VST.warrants = {
    TICK: TICK, ATM_BAND: ATM_BAND, ISSUERS: ISSUERS, FILTERS: FILTERS, PRESETS: PRESETS, STATE: STATE,
    cdf: cdf, bs: bs, impliedVol: impliedVol, histVol: histVol, daysTo: daysTo, iso: iso, fmtDate: fmtDate, dayMs: dayMs, today: today,
    issuerOf: issuerOf, parseTerms: parseTerms, parsePaste: parsePaste, parseSsi: parseSsi, mergeTerms: mergeTerms, parseVndList: parseVndList,
    analyze: analyze, theoAt: theoAt, payoff: payoff, scenario: scenario, ivHistory: ivHistory,
    cleanFilter: cleanFilter, filter: filter, pick: pick, peerGaps: peerGaps, sortRows: sortRows, median: median, summary: summary, byGroup: byGroup, expiries: expiries,
    alternatives: alternatives, notes: notes, toCsv: toCsv,
  };
})(typeof window !== 'undefined' ? window : globalThis);
