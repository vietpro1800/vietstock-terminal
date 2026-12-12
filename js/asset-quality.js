// Chất lượng tài sản — hàm thuần, không DOM, không mạng; chạy được cả trong Node.
// Dùng số liệu file FiinPro đã nạp (VST.powerrank). Kết quả là một trang riêng trong báo cáo định giá / kết hợp
// (js/tech-report.js → assetQualityPage), gắn vào kết quả định giá ở VST.valuation.analyze → v.aq.
//
// Ngân hàng (theo quý gần nhất, lùi tối đa cfg.quarters quý; file chỉ có số năm thì theo năm):
//   nợ nhóm 2, nợ xấu (nhóm 3–5, tách nhóm 3/4/5 nếu file có), tỷ lệ trên dư nợ, số dư dự phòng, bao phủ nợ xấu
//   (dự phòng / nợ xấu) và nợ nhóm 2–5, chi phí tín dụng năm hoá (chi phí dự phòng × 4 / dư nợ bình quân),
//   xử lý nợ bằng dự phòng ước tính = chi phí dự phòng − tăng số dư dự phòng, nợ xấu hình thành mới ước tính
//   = tăng số dư nợ xấu + phần đã xử lý, lãi và phí phải thu / dư nợ. So với trung vị các ngân hàng trong file.
//   Không có trong file FiinPro (không tính): nợ tái cơ cấu, trái phiếu VAMC, nợ bán VAMC, nợ đã xử lý ngoại bảng.
// Doanh nghiệp (các năm Y−4…Y + 12 tháng gần nhất như "Tóm tắt tài chính"):
//   phải thu (số ngày, dự phòng khó đòi, trả trước người bán, phải thu cho vay/khác), hàng tồn kho (số ngày, dự phòng
//   giảm giá, tồn kho tăng nhanh hơn doanh thu), chu kỳ tiền mặt, XDCB dở dang, lợi thế thương mại, CFO / LNST.
//   Số ngày = số dư bình quân (đầu – cuối kỳ) / doanh thu hoặc giá vốn 12 tháng × 365. Giá vốn = doanh thu − LN gộp.
//   So với trung vị cùng ngành ICB cấp 2 (ít hơn cfg.minPeers mã → toàn bộ file).
//   Các chỉ tiêu phải thu, dự phòng, XDCB, lợi thế thương mại, phải trả người bán cần file FiinPro bổ sung;
//   thiếu thì bỏ dòng và liệt kê ở `missing`.
window.VST = window.VST || {};

(function () {
  function qFromIndex(i) { return { y: Math.floor(i / 4), q: (i % 4) + 1 }; }
  function qKey(i) { const q = qFromIndex(i); return q.y + 'Q' + q.q; }
  function median(a) {
    const b = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y);
    if (!b.length) return null;
    const m = Math.floor(b.length / 2);
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  }
  const abs = (x) => (x == null ? null : Math.abs(x));
  const dv = (a, b) => (a == null || b == null || !(b > 0) ? null : a / b);
  const gr = (a, b) => (a == null || b == null || !(b > 0) ? null : a / b - 1);
  const fin = (x) => (x == null || !isFinite(x) ? null : x);
  function fmtN(x, d) {
    if (x == null || !isFinite(x)) return '–';
    d = d == null ? 0 : d;
    return Number(x).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  const P1 = (x) => fmtN(x * 100, 1) + '%';
  const P2 = (x) => fmtN(x * 100, 2) + '%';
  const B0 = (x) => fmtN(x / 1e9, 0) + ' tỷ đồng';
  const D0 = (x) => fmtN(x, 0) + ' ngày';
  function prep(company, result, kind) {
    const pr = VST.powerrank;
    return pr && company ? pr._.prepare(company, result.period, pr.MODELS[kind]) : null;
  }
  function verdictOf(warn, good) {
    if (warn >= 3) return { label: 'Đáng lo ngại', cls: 'neg' };
    if (warn >= 1) return { label: good >= warn + 1 ? 'Khá, cần theo dõi' : 'Cần theo dõi', cls: 'neu' };
    return { label: good >= 2 ? 'Tốt' : 'Ổn định', cls: 'pos' };
  }
  function clean(sections) {
    sections.forEach((s) => { s.rows = s.rows.filter((r) => r.v.some((x) => x != null)); });
    return sections.filter((s) => s.rows.length);
  }

  // ---------- Ngân hàng ----------

  // Giá trị một kỳ của ngân hàng: kỳ quý (chỉ số quý) hoặc năm ('Y' + năm). Dự phòng, chi phí dự phòng lấy trị tuyệt đối.
  function bankReader(company, annual) {
    const v = (company && company.v) || {};
    const ABS = { llp: 1, prov: 1 };
    return function (k, i) {
      const m = v[k];
      if (!m) return null;
      let x = annual ? (m[String(i)] != null ? m[String(i)] : m[i + 'Q4']) : m[qKey(i)];
      if (annual && k === 'prov' && m[String(i)] == null) x = null; // chỉ tiêu dòng tiền: không lấy số quý 4 thay cả năm
      if (x == null || !isFinite(x)) return null;
      return ABS[k] ? Math.abs(x) : x;
    };
  }

  // Chỉ số một kỳ i (kỳ trước i − 1). ann = hệ số năm hoá (quý 4, năm 1).
  function bankAt(at, i, ann) {
    const L = at('loans', i), Lp = at('loans', i - 1);
    const N = at('npl', i), Np = at('npl', i - 1);
    const G2 = at('npl2', i);
    const D = at('llp', i), Dp = at('llp', i - 1);
    const C = at('prov', i);
    const avgL = L == null ? null : Lp == null ? L : (L + Lp) / 2;
    const W = C != null && D != null && Dp != null ? C - (D - Dp) : null;
    const F = W != null && N != null && Np != null ? N - Np + W : null;
    return {
      L: L, Lg: gr(L, Lp), G2: G2, N: N, n3: at('npl3', i), n4: at('npl4', i), n5: at('npl5', i),
      g2r: dv(G2, L), npl: dv(N, L), n5r: dv(at('npl5', i), L), g25: G2 == null || N == null ? null : dv(G2 + N, L),
      D: D, cov: dv(D, N), cov25: G2 == null || N == null ? null : dv(D, G2 + N), llr: dv(D, L),
      C: C, cc: C == null ? null : dv(C * ann, avgL), W: W, F: F, fr: F == null ? null : dv(F * ann, avgL),
      ir: dv(at('intrec', i), L), IR: at('intrec', i), Np: Np, G2p: at('npl2', i - 1),
    };
  }

  // Chi phí tín dụng 4 quý (hoặc năm): Σ chi phí dự phòng / dư nợ bình quân đầu – cuối.
  function creditCost4(at, i, annual) {
    if (annual) { const x = bankAt(at, i, 1); return x.cc; }
    let s = 0;
    for (let k = 0; k < 4; k++) { const c = at('prov', i - k); if (c == null) return null; s += c; }
    const L = at('loans', i), L0 = at('loans', i - 4);
    return dv(s, L == null ? null : L0 == null ? L : (L + L0) / 2);
  }

  function bank(input, cfg) {
    const co = input.company;
    const P = prep(co, input.result, 'bank');
    if (!P) return null;
    const C = cfg.bank || {};
    const annual = !P.bsEnd;
    const at = bankReader(co, annual);
    const n = cfg.quarters || 5;
    let end;
    if (annual) {
      end = input.result.period.year;
      while (end > input.result.period.year - 3 && at('loans', end) == null) end--;
    } else end = P.bsEnd.y * 4 + P.bsEnd.q - 1;
    if (at('loans', end) == null || at('npl', end) == null) return null;
    const idx = [];
    for (let i = end - n + 1; i <= end; i++) if (at('loans', i) != null) idx.push(i);
    const ann = annual ? 1 : 4;
    const X = idx.map((i) => bankAt(at, i, ann));
    const cols = idx.map((i) => ({ key: annual ? String(i) : qKey(i), label: annual ? String(i) : 'Q' + qFromIndex(i).q + '/' + String(qFromIndex(i).y).slice(2) }));
    const row = (label, f, k) => ({ label: label, f: f, v: X.map((x) => fin(x[k])) });
    const sections = clean([
      { title: 'Cơ cấu dư nợ (tỷ đồng)', rows: [
        row('Cho vay khách hàng', 'bn', 'L'),
        row(annual ? 'Tăng trưởng dư nợ (so năm trước)' : 'Tăng trưởng dư nợ (so quý trước)', 'pct', 'Lg'),
        row('Nợ cần chú ý (nhóm 2)', 'bn', 'G2'),
        row('Nợ xấu (nhóm 3–5)', 'bn', 'N'),
        row('Trong đó: nợ dưới tiêu chuẩn (nhóm 3)', 'bn', 'n3'),
        row('Trong đó: nợ nghi ngờ (nhóm 4)', 'bn', 'n4'),
        row('Trong đó: nợ có khả năng mất vốn (nhóm 5)', 'bn', 'n5'),
      ] },
      { title: 'Tỷ lệ nợ và bộ đệm dự phòng', rows: [
        row('Nợ nhóm 2 / dư nợ', 'pct', 'g2r'),
        row('Nợ xấu / dư nợ (NPL)', 'pct', 'npl'),
        row('Nợ nhóm 5 / dư nợ', 'pct', 'n5r'),
        row('Nợ nhóm 2–5 / dư nợ', 'pct', 'g25'),
        row('Số dư dự phòng rủi ro cho vay (tỷ đồng)', 'bn', 'D'),
        row('Bao phủ nợ xấu (dự phòng / nợ xấu)', 'pct', 'cov'),
        row('Bao phủ nợ nhóm 2–5', 'pct', 'cov25'),
        row('Dự phòng / dư nợ', 'pct', 'llr'),
        row('Lãi, phí phải thu / dư nợ', 'pct', 'ir'),
      ] },
      { title: 'Trích lập và xử lý nợ', rows: [
        row('Chi phí dự phòng rủi ro tín dụng (tỷ đồng)', 'bn', 'C'),
        row('Chi phí tín dụng' + (annual ? '' : ' (năm hoá)'), 'pct', 'cc'),
        row('Xử lý nợ bằng dự phòng, ước tính (tỷ đồng)', 'bn', 'W'),
        row('Nợ xấu hình thành mới, ước tính (tỷ đồng)', 'bn', 'F'),
        row('Tỷ lệ hình thành nợ xấu mới' + (annual ? '' : ' (năm hoá)'), 'pct', 'fr'),
      ] },
    ]);

    // So với trung vị các ngân hàng trong file, cùng kỳ.
    const others = (input.companies || []).filter((c) => c && c.symbol !== co.symbol && (c.kind === 'bank' || (c.v && c.v.loans && c.v.npl)));
    const peerVals = others.map(function (c) {
      const a = bankReader(c, annual);
      const x = bankAt(a, end, ann);
      return { npl: x.npl, g2r: x.g2r, cov: x.cov, llr: x.llr, cc4: creditCost4(a, end, annual), ir: x.ir };
    });
    const last = X[X.length - 1];
    const selfCc4 = creditCost4(at, end, annual);
    const pRow = (label, k, selfV, better) => ({ label: label, f: 'pct', self: fin(selfV), med: median(peerVals.map((p) => p[k])), better: better,
      n: peerVals.filter((p) => p[k] != null && isFinite(p[k])).length });
    const peer = { scope: 'trung vị các ngân hàng trong file', period: cols[cols.length - 1].label, rows: [
      pRow('Nợ xấu / dư nợ', 'npl', last.npl, 'low'),
      pRow('Nợ nhóm 2 / dư nợ', 'g2r', last.g2r, 'low'),
      pRow('Bao phủ nợ xấu', 'cov', last.cov, 'high'),
      pRow('Dự phòng / dư nợ', 'llr', last.llr, 'high'),
      pRow('Chi phí tín dụng ' + (annual ? 'năm' : '4 quý'), 'cc4', selfCc4, 'low'),
      pRow('Lãi, phí phải thu / dư nợ', 'ir', last.ir, 'low'),
    ].filter((r) => r.self != null && r.med != null && r.n >= 2) };

    // Nhận xét.
    const prev = X.length >= 2 ? X[X.length - 2] : null;
    const yoyI = annual ? null : end - 4;
    const yoy = yoyI != null ? bankAt(at, yoyI, ann) : null;
    const per = annual ? 'năm trước' : 'quý trước';
    const medOf = (k) => { const r = peer.rows.find((x) => x.label.indexOf(k) === 0); return r ? r.med : null; };
    const notes = [];
    let warn = 0, good = 0;
    if (last.npl != null) {
      const up = prev && prev.npl != null ? last.npl - prev.npl : null;
      const med = medOf('Nợ xấu');
      let t = 'Tỷ lệ nợ xấu ' + (up == null ? 'ở mức ' : up > 0.0002 ? 'tăng lên ' : up < -0.0002 ? 'giảm còn ' : 'đi ngang ở ') + P2(last.npl) +
        (prev && prev.npl != null ? ' (' + per + ' ' + P2(prev.npl) + (yoy && yoy.npl != null ? ', cùng kỳ ' + P2(yoy.npl) : '') + ')' : '') +
        (med != null ? ', so với trung vị ' + P2(med) + ' của các ngân hàng trong file' : '') + '.';
      if (prev && last.N != null && prev.N != null && prev.N > 0 && last.Lg != null) {
        const ng = last.N / prev.N - 1;
        t += ' Số dư nợ xấu ' + (ng >= 0 ? 'tăng ' : 'giảm ') + B0(Math.abs(last.N - prev.N)) + ' (' + (ng >= 0 ? '+' : '−') + P1(Math.abs(ng)) + ')' +
          (ng > last.Lg + 0.01 ? ', nhanh hơn dư nợ (' + (last.Lg >= 0 ? '+' : '−') + P1(Math.abs(last.Lg)) + '), nên tỷ lệ tăng không phải do mẫu số.' :
            ng < last.Lg - 0.01 ? ', chậm hơn dư nợ (' + (last.Lg >= 0 ? '+' : '−') + P1(Math.abs(last.Lg)) + ').' : ', tương đương tốc độ dư nợ.');
      }
      notes.push(t);
      if (up != null && up >= (C.nplUp || 0.001)) warn++;
      if (med != null && last.npl > med * 1.2) warn++;
      if (med != null && last.npl < med * 0.8 && !(up > 0.0002)) good++;
    }
    if (last.G2 != null && prev && prev.G2 != null && prev.G2 > 0) {
      const g = last.G2 / prev.G2 - 1;
      const fast = g >= (C.g2Jump || 0.2) && (last.Lg == null || g > last.Lg + 0.05);
      notes.push('Nợ cần chú ý (nhóm 2) ' + (g >= 0 ? 'tăng ' : 'giảm ') + P1(Math.abs(g)) + ' trong kỳ, ' + (g >= 0 ? 'lên ' : 'còn ') + B0(last.G2) + ', tương đương ' + P2(last.g2r) + ' dư nợ (' +
        per + ' ' + P2(prev.g2r) + ')' + (fast ? '. Nợ nhóm 2 tăng nhanh hơn dư nợ là nguồn áp lực chuyển nhóm và trích lập trong 1–2 kỳ tới.' :
          g < -0.05 ? ', giảm áp lực chuyển nhóm nợ.' : '.'));
      if (fast) warn++;
      if (g < -0.05) good++;
    }
    if (last.F != null && last.W != null) {
      notes.push('Nợ xấu hình thành mới ước khoảng ' + B0(last.F) + (prev && prev.F != null ? ' (' + per + ' ' + B0(prev.F) + ')' : '') +
        ', tính bằng thay đổi số dư nợ xấu cộng phần đã xử lý bằng dự phòng (ước ' + B0(last.W) + '). Đây là ước tính, chưa gồm nợ bán, nợ thu hồi và nợ tái cơ cấu.');
      if (prev && prev.F != null && prev.F > 0 && last.F > prev.F * 1.3) warn++;
    }
    if (last.cov != null) {
      const med = medOf('Bao phủ');
      let t = 'Bao phủ nợ xấu ' + (prev && prev.cov != null ? (last.cov < prev.cov - 0.01 ? 'giảm còn ' : last.cov > prev.cov + 0.01 ? 'tăng lên ' : 'giữ ở ') : 'ở mức ') + P1(last.cov) +
        (prev && prev.cov != null ? ' từ ' + P1(prev.cov) : '') + (med != null ? ' (trung vị ' + P1(med) + ')' : '');
      if (last.C != null && last.W != null) {
        const dD = last.C - last.W; // = tăng số dư dự phòng
        t += '; trích lập trong kỳ ' + B0(last.C) + (Math.abs(dD) < 0.005 * (last.D || 1) ? ' xấp xỉ mức dùng để xử lý nợ, nên số dư dự phòng gần như không đổi' :
          (dD > 0 ? ' cao hơn' : ' thấp hơn') + ' mức dùng để xử lý nợ (ước ' + B0(last.W) + '), nên số dư dự phòng ' + (dD > 0 ? 'dày thêm ' : 'mỏng đi ') + B0(Math.abs(dD)));
      }
      if (last.cc != null) t += '. Chi phí tín dụng' + (annual ? ' ' : ' năm hoá ') + P2(last.cc) + (prev && prev.cc != null ? ' (' + per + ' ' + P2(prev.cc) + ')' : '');
      notes.push(t + '.');
      if (last.cov < (C.coverageLow || 0.8)) warn++;
      else if (last.cov >= (C.coverageHigh || 1.5)) good++;
    }
    // Lãi, phí phải thu so với đầu năm (quý) hoặc năm trước.
    if (last.IR != null) {
      const baseI = annual ? end - 1 : (Math.floor(end / 4) * 4 - 1); // cuối năm trước
      const ir0 = at('intrec', baseI), l0 = at('loans', baseI);
      const gI = gr(last.IR, ir0), gL = gr(last.L, l0);
      if (gI != null && gL != null) {
        const gap = gI - gL;
        const since = annual ? 'so với năm trước' : 'từ đầu năm';
        if (gap >= (C.intrecGap || 0.1)) {
          notes.push('Lãi và phí phải thu tăng ' + P1(gI) + ' ' + since + ', nhanh hơn dư nợ (' + (gL >= 0 ? '+' : '−') + P1(Math.abs(gL)) + '), chiếm ' + P2(last.ir) +
            ' dư nợ. Phần lãi đã ghi nhận nhưng chưa thu được tiền tăng nhanh là dấu hiệu cần theo dõi khả năng trả nợ của khách hàng.');
          warn++;
        } else notes.push('Lãi và phí phải thu ' + (gI >= 0 ? 'tăng ' : 'giảm ') + P1(Math.abs(gI)) + ' ' + since + ', không nhanh hơn đáng kể so với dư nợ, bằng ' + P2(last.ir) + ' dư nợ.');
      }
    }
    const vd = verdictOf(warn, good);
    const summary = (warn ? 'Các điểm cần theo dõi: ' + [
        last.npl != null && prev && prev.npl != null && last.npl - prev.npl >= (C.nplUp || 0.001) ? 'nợ xấu tăng' : null,
        last.G2 != null && prev && prev.G2 > 0 && last.G2 / prev.G2 - 1 >= (C.g2Jump || 0.2) ? 'nợ nhóm 2 tăng nhanh' : null,
        last.cov != null && last.cov < (C.coverageLow || 0.8) ? 'bộ đệm dự phòng mỏng' : null,
        notes.some((x) => x.indexOf('chưa thu được tiền') >= 0) ? 'lãi dự thu tăng nhanh' : null,
      ].filter(Boolean).join(', ') + '. Chi phí dự phòng nhiều khả năng còn chịu áp lực ở các kỳ tới.' :
        'Chưa thấy dấu hiệu xấu đi rõ rệt của nợ xấu, nợ nhóm 2 và bộ đệm dự phòng.');
    const missing = [];
    if (!co.v.npl3 && !co.v.npl5) missing.push('nợ nhóm 3, 4, 5 tách riêng');
    return {
      kind: 'bank', basis: annual ? 'year' : 'quarter', cols: cols, sections: sections, peer: peer, notes: notes, verdict: vd, summary: summary, warn: warn,
      missing: missing, notCovered: ['nợ tái cơ cấu', 'trái phiếu VAMC và nợ đã bán VAMC', 'nợ đã xử lý theo dõi ngoại bảng', 'dư nợ theo ngành (bất động sản, xây dựng…)'],
      latest: { npl: last.npl, g2r: last.g2r, cov: last.cov, cc: last.cc, cc4: selfCc4 },
    };
  }

  // ---------- Doanh nghiệp ----------

  // Chỉ số doanh nghiệp ở kỳ p ('YYYY' hoặc 'L'). prevStock: số dư đầu kỳ; prevFlow: dòng tiền kỳ so sánh.
  function corpMetrics(P, co, Y) {
    const raw = (co && co.v) || {};
    const g = (p, k) => P.get(p, k);
    const bs = P.bsEnd, te = P.ttmEnd;
    const qv = (k, y, q) => (raw[k] && raw[k][y + 'Q' + q] != null ? raw[k][y + 'Q' + q] : null);
    const prevStock = (p, k) => (p !== 'L' ? g(String(Number(p) - 1), k) : bs ? qv(k, bs.y - 1, bs.q) : null);
    const prevFlow = function (p, k) {
      if (p !== 'L') return g(String(Number(p) - 1), k);
      if (!te) return null;
      let s = 0;
      for (let i = 0; i < 4; i++) {
        let y = te.y - 1, q = te.q - i;
        while (q <= 0) { q += 4; y--; }
        const x = qv(k, y, q);
        if (x == null) return null;
        s += x;
      }
      return s;
    };
    const avg = (p, k) => { const a = g(p, k), b = prevStock(p, k); return a == null ? null : b == null ? a : (a + b) / 2; };
    const cogs = (p) => (g(p, 'rev') == null || g(p, 'gp') == null ? null : g(p, 'rev') - g(p, 'gp'));
    const sum = (p, keys) => { let s = 0, any = false; keys.forEach((k) => { const x = g(p, k); if (x != null) { s += x; any = true; } }); return any ? s : null; };
    const days = (bal, flow) => (bal == null || flow == null || !(flow > 0) ? null : bal / flow * 365);
    return function (p) {
      const ta = g(p, 'ta'), eq = g(p, 'eq'), rev = g(p, 'rev'), cg = cogs(p);
      const recv = g(p, 'recv'), bd = abs(g(p, 'badDebt')), inv = g(p, 'inv'), ip = abs(g(p, 'invProv'));
      const dso = days(avg(p, 'recv'), rev), dio = days(avg(p, 'inv'), cg), dpo = days(avg(p, 'pay'), cg);
      const invG = gr(inv, prevStock(p, 'inv')), revG = gr(rev, prevFlow(p, 'rev'));
      return {
        recv: recv, recvTa: dv(recv, ta), dso: dso, bad: recv == null || bd == null ? null : dv(bd, recv + bd),
        custTa: dv(g(p, 'custRec'), ta), prepayTa: dv(g(p, 'prepay'), ta), otherEq: dv(sum(p, ['loanRec', 'otherRec']), eq), recvLTa: dv(g(p, 'recvL'), ta),
        inv: inv, invTa: dv(inv, ta), dio: dio, invProv: inv == null || ip == null ? null : dv(ip, inv + ip), invGap: invG == null || revG == null ? null : invG - revG,
        dpo: dpo, ccc: dso == null || dio == null || dpo == null ? null : dso + dio - dpo, advRev: dv(g(p, 'advCust'), rev),
        cipTa: dv(g(p, 'cip'), ta), faTa: dv(g(p, 'fa'), ta), gwEq: dv(g(p, 'gw'), eq),
        cfoNi: g(p, 'ni') > 0 && g(p, 'cfo') != null ? g(p, 'cfo') / g(p, 'ni') : null,
        accr: g(p, 'ni') == null || g(p, 'cfo') == null ? null : dv(g(p, 'ni') - g(p, 'cfo'), avg(p, 'ta')),
      };
    };
  }

  // Σ CFO / Σ LNST các năm Y−4…Y có đủ hai số (≥ 3 năm).
  function cfoNi5(P, Y) {
    let c = 0, n = 0, k = 0;
    for (let y = Y - 4; y <= Y; y++) {
      const a = P.get(String(y), 'cfo'), b = P.get(String(y), 'ni');
      if (a == null || b == null) continue;
      c += a; n += b; k++;
    }
    return k >= 3 && n > 0 ? c / n : null;
  }

  function corp(input, cfg) {
    const co = input.company;
    const P = prep(co, input.result, 'corp');
    if (!P) return null;
    const C = cfg.corp || {};
    const Y = input.result.period.year;
    const hasL = P.periods.indexOf('L') >= 0;
    const cols = [];
    for (let y = Y - 4; y <= Y; y++) if (P.get(String(y), 'rev') != null || P.get(String(y), 'ta') != null) cols.push({ key: String(y), label: String(y) });
    if (hasL && (P.ttmEnd || P.bsEnd)) {
      const e = P.ttmEnd || P.bsEnd;
      cols.push({ key: 'L', label: (P.ttmEnd ? 'TTM ' : '') + 'Q' + e.q + '/' + String(e.y).slice(2) });
    }
    if (cols.length < 2) return null;
    const M = corpMetrics(P, co, Y);
    const X = cols.map((c) => M(c.key));
    const row = (label, f, k) => ({ label: label, f: f, v: X.map((x) => fin(x[k])) });
    const sections = clean([
      { title: 'Phải thu', rows: [
        row('Phải thu ngắn hạn (tỷ đồng)', 'bn', 'recv'),
        row('Phải thu ngắn hạn / tổng tài sản', 'pct', 'recvTa'),
        row('Số ngày phải thu (DSO)', 'days', 'dso'),
        row('Dự phòng phải thu khó đòi / phải thu gộp', 'pct', 'bad'),
        row('Trả trước cho người bán / tổng tài sản', 'pct', 'prepayTa'),
        row('Phải thu cho vay và phải thu khác / VCSH', 'pct', 'otherEq'),
        row('Phải thu dài hạn / tổng tài sản', 'pct', 'recvLTa'),
      ] },
      { title: 'Hàng tồn kho', rows: [
        row('Hàng tồn kho (tỷ đồng)', 'bn', 'inv'),
        row('Hàng tồn kho / tổng tài sản', 'pct', 'invTa'),
        row('Số ngày tồn kho (DIO)', 'days', 'dio'),
        row('Dự phòng giảm giá / tồn kho gộp', 'pct', 'invProv'),
        row('Tăng trưởng tồn kho − tăng trưởng doanh thu', 'pp', 'invGap'),
      ] },
      { title: 'Vốn lưu động', rows: [
        row('Số ngày phải trả người bán (DPO)', 'days', 'dpo'),
        row('Chu kỳ tiền mặt (DSO + DIO − DPO)', 'days', 'ccc'),
        row('Người mua trả tiền trước / doanh thu', 'pct', 'advRev'),
      ] },
      { title: 'Tài sản dài hạn và chất lượng lợi nhuận', rows: [
        row('Tài sản cố định / tổng tài sản', 'pct', 'faTa'),
        row('XDCB dở dang / tổng tài sản', 'pct', 'cipTa'),
        row('Lợi thế thương mại / VCSH', 'pct', 'gwEq'),
        row('CFO / LNST', 'x', 'cfoNi'),
        row('Dồn tích (LNST − CFO) / tổng tài sản', 'pct', 'accr'),
      ] },
    ]);

    // So với trung vị cùng ngành ở kỳ gần nhất.
    const bp = cols[cols.length - 1].key;
    const rows = (input.result && input.result.rows) || [];
    const bySym = {};
    (input.companies || []).forEach((c) => { bySym[c.symbol] = c; });
    const sector = input.row ? input.row.sector : co.sector;
    let group = rows.filter((r) => r.symbol !== co.symbol && r.sector === sector && bySym[r.symbol]);
    let scope = 'trung vị ngành ' + (sector || '');
    if (group.length < (cfg.minPeers || 3)) { group = rows.filter((r) => r.symbol !== co.symbol && bySym[r.symbol]); scope = 'trung vị toàn bộ mã trong file (ngành ít mã)'; }
    const peerVals = group.map(function (r) {
      const c = bySym[r.symbol];
      const Pp = prep(c, input.result, 'corp');
      if (!Pp) return {};
      const key = bp === 'L' && Pp.periods.indexOf('L') < 0 ? String(Y) : bp;
      const x = corpMetrics(Pp, c, Y)(key);
      x.cfo5 = cfoNi5(Pp, Y);
      return x;
    });
    const last = X[X.length - 1];
    const prev = X.length >= 2 ? X[X.length - 2] : null;
    // Kỳ so sánh cho TTM: năm Y (hai cột cuối); cho năm: năm trước.
    const self5 = cfoNi5(P, Y);
    const pRow = (label, f, k, selfV, better) => ({ label: label, f: f, self: fin(selfV), med: median(peerVals.map((p) => p[k])), better: better,
      n: peerVals.filter((p) => p[k] != null && isFinite(p[k])).length });
    const peer = { scope: scope, period: cols[cols.length - 1].label, rows: [
      pRow('Số ngày phải thu', 'days', 'dso', last.dso, 'low'),
      pRow('Số ngày tồn kho', 'days', 'dio', last.dio, 'low'),
      pRow('Chu kỳ tiền mặt', 'days', 'ccc', last.ccc, 'low'),
      pRow('Phải thu / tổng tài sản', 'pct', 'recvTa', last.recvTa, 'low'),
      pRow('Tồn kho / tổng tài sản', 'pct', 'invTa', last.invTa, 'low'),
      pRow('Dự phòng phải thu / phải thu gộp', 'pct', 'bad', last.bad, null),
      pRow('Σ CFO / Σ LNST 5 năm', 'x', 'cfo5', self5, 'high'),
    ].filter((r) => r.self != null && r.med != null && r.n >= 2) };
    const medOf = (k) => { const r = peer.rows.find((x) => x.label.indexOf(k) === 0); return r ? r.med : null; };

    const notes = [];
    let warn = 0, good = 0;
    const flags = [];
    const vs = (x, med) => (med == null || x == null ? '' : ' (trung vị ' + D0(med) + ')');
    if (last.dso != null || last.recv != null) {
      let t = 'Phải thu ngắn hạn ' + (last.recv != null ? B0(last.recv) + (last.recvTa != null ? ', chiếm ' + P1(last.recvTa) + ' tổng tài sản' : '') : '');
      if (last.dso != null) {
        const med = medOf('Số ngày phải thu');
        t += (last.recv != null ? '; ' : '') + 'số ngày phải thu ' + D0(last.dso) + (prev && prev.dso != null ? ' (kỳ trước ' + D0(prev.dso) + ')' : '') + vs(last.dso, med);
        const jump = prev && prev.dso > 0 && last.dso / prev.dso - 1 >= (C.daysJump || 0.15);
        const high = med > 0 && last.dso >= med * (C.vsPeer || 1.3);
        if (jump || high) { t += ', ' + (jump ? 'kéo dài so với kỳ trước' : 'dài hơn mặt bằng ngành') + ': doanh nghiệp đang bán chịu nhiều hơn hoặc thu tiền chậm hơn'; warn++; flags.push('phải thu kéo dài'); }
        else if (med > 0 && last.dso < med * 0.8) good++;
      }
      notes.push(t + '.');
    }
    if (last.bad != null) {
      const up = prev && prev.bad != null ? last.bad - prev.bad : null;
      notes.push('Dự phòng phải thu khó đòi bằng ' + P1(last.bad) + ' phải thu gộp' + (up != null ? ' (kỳ trước ' + P1(prev.bad) + ')' : '') +
        (up != null && up >= (C.provUp || 0.02) ? '; tỷ lệ trích lập tăng cho thấy một phần khoản phải thu đã quá hạn.' : '.'));
      if (up != null && up >= (C.provUp || 0.02)) { warn++; flags.push('dự phòng phải thu tăng'); }
    }
    if (last.otherEq != null && last.otherEq >= (C.otherRecHigh || 0.2)) {
      notes.push('Phải thu cho vay và phải thu khác bằng ' + P1(last.otherEq) + ' vốn chủ sở hữu. Khoản mục này thường gắn với cho vay, tạm ứng hoặc giao dịch với bên liên quan, cần đối chiếu thuyết minh BCTC.');
      warn++; flags.push('phải thu khác lớn');
    }
    if (last.dio != null || last.inv != null) {
      const med = medOf('Số ngày tồn kho');
      let t = 'Hàng tồn kho ' + (last.inv != null ? B0(last.inv) + (last.invTa != null ? ' (' + P1(last.invTa) + ' tổng tài sản)' : '') : '') +
        (last.dio != null ? ', số ngày tồn kho ' + D0(last.dio) + (prev && prev.dio != null ? ' (kỳ trước ' + D0(prev.dio) + ')' : '') + vs(last.dio, med) : '');
      // Kỳ TTM thiếu doanh thu 4 quý năm trước thì lấy kỳ gần nhất có số.
      let gi = X.length - 1;
      while (gi > 0 && X[gi].invGap == null) gi--;
      const gap = X[gi].invGap;
      if (gap != null && gap >= (C.invGap || 0.1)) {
        t += '. Tồn kho tăng nhanh hơn doanh thu ' + fmtN(gap * 100, 1) + ' điểm %' + (gi < X.length - 1 ? ' (' + cols[gi].label + ')' : '') + ', rủi ro hàng chậm luân chuyển và phải trích lập giảm giá';
        warn++; flags.push('tồn kho tăng nhanh hơn doanh thu');
      }
      else if (prev && prev.dio > 0 && last.dio / prev.dio - 1 >= (C.daysJump || 0.15)) { t += ', vòng quay tồn kho chậm lại'; warn++; flags.push('tồn kho quay chậm'); }
      if (last.invProv != null) t += '. Dự phòng giảm giá bằng ' + P1(last.invProv) + ' tồn kho gộp';
      notes.push(t + '.');
    }
    if (last.ccc != null) {
      const med = medOf('Chu kỳ tiền mặt');
      notes.push('Chu kỳ tiền mặt ' + D0(last.ccc) + (prev && prev.ccc != null ? ' (kỳ trước ' + D0(prev.ccc) + ')' : '') + vs(last.ccc, med) +
        (last.dpo != null ? ', trong đó doanh nghiệp được nhà cung cấp cấp tín dụng ' + D0(last.dpo) : '') + '.');
      if (med > 0 && last.ccc < med * 0.8) good++;
    }
    const lt = [];
    if (last.cipTa != null && last.cipTa >= (C.cipHigh || 0.1)) { lt.push('XDCB dở dang chiếm ' + P1(last.cipTa) + ' tổng tài sản (vốn đã bỏ ra chưa tạo doanh thu, rủi ro chậm tiến độ hoặc đội vốn)'); warn++; flags.push('XDCB dở dang lớn'); }
    if (last.gwEq != null && last.gwEq >= (C.gwHigh || 0.2)) { lt.push('lợi thế thương mại bằng ' + P1(last.gwEq) + ' vốn chủ (rủi ro suy giảm giá trị khi công ty con kém hiệu quả)'); warn++; flags.push('lợi thế thương mại lớn'); }
    if (lt.length) notes.push('Tài sản dài hạn: ' + lt.join('; ') + '.');
    if (self5 != null) {
      const low = self5 < (C.cfoNiLow || 0.7);
      notes.push('Tổng dòng tiền kinh doanh 5 năm bằng ' + fmtN(self5, 2) + ' lần tổng LNST' + (medOf('Σ CFO') != null ? ' (trung vị ' + fmtN(medOf('Σ CFO'), 2) + ')' : '') +
        (low ? ': lợi nhuận chưa chuyển thành tiền tương xứng, một phần nằm trong phải thu và tồn kho.' : self5 >= 1 ? ': lợi nhuận được bảo chứng bằng dòng tiền.' : '.'));
      if (low) { warn++; flags.push('dòng tiền yếu hơn lợi nhuận'); } else if (self5 >= 1) good++;
    }
    const vd = verdictOf(warn, good);
    const summary = (flags.length ? 'Các điểm cần theo dõi: ' + flags.join(', ') + '.' : 'Chưa thấy dấu hiệu bất thường ở phải thu, tồn kho và dòng tiền.');
    const NEED = [['recv', 'phải thu ngắn hạn'], ['badDebt', 'dự phòng phải thu khó đòi'], ['invProv', 'dự phòng giảm giá hàng tồn kho'],
      ['pay', 'phải trả người bán'], ['prepay', 'trả trước cho người bán'], ['otherRec', 'phải thu khác'], ['loanRec', 'phải thu về cho vay'],
      ['cip', 'XDCB dở dang / tài sản dở dang dài hạn'], ['gw', 'lợi thế thương mại'], ['fa', 'tài sản cố định'], ['cfo', 'lưu chuyển tiền từ HĐKD']];
    const missing = NEED.filter((x) => !co.v[x[0]]).map((x) => x[1]);
    return {
      kind: 'corp', basis: 'year', cols: cols, sections: sections, peer: peer, notes: notes, verdict: vd, summary: summary, warn: warn, missing: missing,
      notCovered: ['tuổi nợ phải thu (quá hạn theo thời gian)', 'giao dịch và số dư với bên liên quan', 'cơ cấu tồn kho (thành phẩm, nguyên liệu, BĐS dở dang)', 'tài sản đảm bảo, bảo lãnh cho bên thứ ba'],
      latest: { dso: last.dso, dio: last.dio, ccc: last.ccc, cfo5: self5 },
    };
  }

  // input: { company, row, result, companies, kind }; cfg: VST.config.powerrank.assetQuality.
  function analyze(input, cfg) {
    if (!input || !input.company || !input.result) return null;
    cfg = cfg || (VST.config && VST.config.powerrank && VST.config.powerrank.assetQuality) || {};
    try {
      return input.kind === 'bank' ? bank(input, cfg) : corp(input, cfg);
    } catch (e) {
      return null; // thiếu số liệu bất thường: bỏ trang, không làm hỏng định giá
    }
  }

  VST.assetQuality = { analyze: analyze, _: { median: median, bankAt: bankAt, bankReader: bankReader, corpMetrics: corpMetrics, cfoNi5: cfoNi5 } };
})();
