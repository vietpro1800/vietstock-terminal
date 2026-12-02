// Đoạn đánh giá cơ bản tự viết theo mẫu (hàm thuần, không DOM, không mạng; chạy được trong Node).
// VST.powerrank.review(company, row, result, cfg) → { symbol, period, paragraphs: [chuỗi], verdict, text }.
//   company: một mã từ parseTable/mergeCompanies (số liệu gốc theo kỳ); row, result: kết quả VST.powerrank.score;
//   cfg: VST.config.powerrank.review (ngưỡng từ ngữ, kết luận).
// Mẫu (đã thống nhất với người dùng):
//   Doanh nghiệp — (1) doanh thu quý so cùng kỳ / quý trước, (2) biên gộp, (3) chi phí bán hàng + quản lý, lãi vay,
//   (4) LNST, (5) lũy kế từ đầu năm, (6) tài sản, nợ/VCSH, thanh toán hiện hành, (7) xếp hạng, điểm mạnh/yếu,
//   (8) định giá + kết luận.
//   Ngân hàng — (1) TOI, thu nhập lãi thuần, dịch vụ, (2) chi phí hoạt động, CIR, dự phòng, (3) LNTT, LNST, lũy kế,
//   (4) tín dụng từ đầu năm, nợ xấu, nợ nhóm 2, bao phủ, (5) CASA, LDR, VCSH/TTS, CAR, (6) xếp hạng, định giá, kết luận.
// Quý dùng: quý gần nhất của mã có số (≤ quý hiện tại của thị trường); mã không có số quý → viết theo năm gần nhất.
// Thiếu số liệu thì bỏ câu đó, không ghi số 0. Kỳ so sánh lỗ hoặc bằng 0 thì không tính % mà dùng từ ("chuyển từ lỗ sang lãi"…).
window.VST = window.VST || {};
VST.powerrank = VST.powerrank || {};

(function () {
  // ---------- Định dạng số kiểu Việt Nam ----------

  function fmtNum(v, d) {
    const neg = v < 0;
    const s = Math.abs(v).toFixed(d);
    const parts = s.split('.');
    const int = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg ? '−' : '') + int + (parts[1] ? ',' + parts[1] : '');
  }
  // Số tiền kèm đơn vị: từ 1 tỷ ghi "tỷ" (dưới 100 tỷ 1 số lẻ, từ 100 tỷ số nguyên), dưới 1 tỷ ghi "triệu".
  function money(v) {
    const a = Math.abs(v);
    if (a < 1e9) return fmtNum(a / 1e6, 0) + ' triệu';
    const b = a / 1e9;
    return fmtNum(b, b < 100 ? 1 : 0) + ' tỷ';
  }
  function trn(v) { return fmtNum(Math.abs(v) / 1e12, 1); } // nghìn tỷ
  function pct(v) { return fmtNum(v * 100, 1) + '%'; }
  function times(v) { return fmtNum(v, 2); }

  // Chọn nhãn theo ngưỡng: rule = { ge: [[mốc, nhãn], …] } (lấy mục đầu tiên có v ≥ mốc, mục cuối là còn lại)
  // hoặc { lt: [[mốc, nhãn], …] } (mục đầu tiên có v < mốc).
  function level(v, rule) {
    const list = rule.ge || rule.lt;
    for (let i = 0; i < list.length; i++) {
      const t = list[i][0];
      if (t == null || (rule.ge ? v >= t : v < t)) return list[i][1];
    }
    return list[list.length - 1][1];
  }

  // "tăng 12,4%" / "đi ngang" / "giảm mạnh 35,0%".
  function changeText(cur, prev, cfg) {
    if (cur == null || prev == null || !(prev > 0) || cur < 0) return null;
    const p = round1((cur / prev - 1) * 100); // so ngưỡng theo đúng số hiển thị (1 số lẻ)
    const w = level(p, cfg.change);
    return w === 'đi ngang' ? w : w + ' ' + fmtNum(Math.abs(p), 1) + '%';
  }
  // Thay đổi lợi nhuận (có thể âm).
  function profitChange(cur, prev, cfg) {
    if (cur == null || prev == null) return null;
    if (prev > 0 && cur >= 0) return changeText(cur, prev, cfg);
    if (prev < 0 && cur > 0) return 'chuyển từ lỗ sang lãi';
    if (prev > 0 && cur < 0) return 'chuyển từ lãi sang lỗ';
    if (prev < 0 && cur < 0) return Math.abs(cur) < Math.abs(prev) ? 'lỗ thu hẹp' : 'lỗ nới rộng';
    return null;
  }
  function round1(v) { return Math.round(v * 10) / 10; }
  function withParen(s) { return s ? ' (' + s + ')' : ''; }
  function sentence(s) { s = s.trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? '' : '.') : ''; }

  // ---------- Truy xuất số liệu theo kỳ ----------

  function qkey(y, q) { return y + 'Q' + q; }
  function qprev(y, q) { return q > 1 ? { y: y, q: q - 1 } : { y: y - 1, q: 4 }; }

  function accessor(c) {
    const val = function (key, pk) { const m = c.v[key]; return m && m[pk] != null ? m[pk] : null; };
    return {
      val: val,
      // Cộng các quý 1..q của năm y; thiếu quý nào → null.
      ytd: function (key, y, q) {
        let s = 0;
        for (let i = 1; i <= q; i++) {
          const v = val(key, qkey(y, i));
          if (v == null) return null;
          s += v;
        }
        return s;
      },
      // Số cuối kỳ: quý (y,q) hoặc cuối năm y (q = 0 → số năm, thiếu thì Q4).
      bs: function (key, y, q) {
        if (q) return val(key, qkey(y, q));
        const a = val(key, String(y));
        return a != null ? a : val(key, qkey(y, 4));
      },
    };
  }

  // Kỳ viết bài: quý gần nhất có chỉ tiêu dòng tiền chính, không muộn hơn quý hiện tại của thị trường.
  function pickPeriod(c, result, flowKey) {
    const cur = result.period.quarter;
    const A = accessor(c);
    if (cur) {
      let y = cur.y, q = cur.q;
      for (let k = 0; k < 4; k++) {
        if (A.val(flowKey, qkey(y, q)) != null) return { mode: 'quarter', y: y, q: q, stale: k > 0, cur: cur };
        const p = qprev(y, q); y = p.y; q = p.q;
      }
    }
    for (let y = result.period.year; y >= result.period.year - 1; y--) {
      if (A.val(flowKey, String(y)) != null) return { mode: 'year', y: y, q: 0, stale: false, cur: cur };
    }
    return null;
  }

  // ---------- Đoạn xếp hạng, định giá, kết luận (dùng chung) ----------

  function critValue(x, fmtKind) {
    if (x == null || !isFinite(x)) return null;
    if (fmtKind === 'pct') return pct(x);
    if (fmtKind === 'bn') return money(x);
    if (fmtKind === 'num') return fmtNum(x, 0);
    if (fmtKind === 'vnd') return fmtNum(x / 1000, 2);
    return times(x);
  }

  // Điểm mạnh / yếu: tiêu chí so sánh (bỏ nhóm ngành và định giá), ưu tiên trọng số lớn, mỗi nhóm 1 tiêu chí.
  function pickCriteria(row, model, weights, strong, cfg) {
    const wOf = (id) => (weights[id] != null ? weights[id] : model.otherWeight || 0);
    const list = model.CRITERIA.filter(function (c) {
      if (c.kind === 'industry' || c.kind === 'value') return false;
      const m = row.marks[c.id];
      if (!m || m.mark == null || m.x == null) return false;
      return strong ? m.mark >= cfg.strong : m.mark <= cfg.weak;
    }).sort(function (a, b) {
      const ma = row.marks[a.id].mark, mb = row.marks[b.id].mark;
      return wOf(b.id) - wOf(a.id) || (strong ? mb - ma : ma - mb);
    });
    const used = {}, out = [];
    list.forEach(function (c) {
      if (out.length >= cfg.maxItems || used[c.group]) return;
      used[c.group] = true;
      out.push(c);
    });
    return out;
  }

  function critPhrase(c, row, baseLabel) {
    const m = row.marks[c.id];
    const x = critValue(m.x, c.fmt), b = critValue(m.base, c.fmt);
    if (c.id === 'intc' && m.x == null) return 'không có chi phí lãi vay';
    return c.label + ' ' + x + (b ? ' (' + (c.kind === 'fixed' ? 'mốc' : baseLabel) + ' ' + b + ')' : '');
  }

  function rankingParagraph(row, result, model, weights, cfg, kind) {
    const n = result.rows.length;
    const top = (row.rank / n) * 100;
    const parts = [];
    let s = row.symbol + ' xếp hạng ' + row.rank + '/' + n + ' (' + level(top, cfg.position) + ') với tổng điểm ' + fmtNum(row.total, 1) + '/100';
    if (kind === 'corp' && row.sectorCount > 1) s += ', đứng ' + row.sectorRank + '/' + row.sectorCount + ' trong ngành ' + row.sector;
    parts.push(sentence(s));
    const baseLabel = kind === 'bank' ? 'TB ngân hàng' : 'ngành';
    const st = pickCriteria(row, model, weights, true, cfg.criteria);
    const wk = pickCriteria(row, model, weights, false, cfg.criteria);
    if (st.length) parts.push(sentence('Điểm mạnh: ' + st.map((c) => critPhrase(c, row, baseLabel)).join('; ')));
    if (wk.length) parts.push(sentence('Điểm yếu: ' + wk.map((c) => critPhrase(c, row, baseLabel)).join('; ')));

    // Định giá.
    if (row.price && row.iv) {
      const d = (row.price * 1000 / row.iv - 1) * 100;
      let v = 'Giá hiện tại ' + fmtNum(row.price, 2) + ' nghìn đồng ' + level(d, cfg.valuation) + ' giá trị nội tại ' +
        fmtNum(row.iv / 1000, 2) + ' (' + (d >= 0 ? '+' : '−') + fmtNum(Math.abs(d), 1) + '%)';
      const pe = row.marks.pe;
      if (pe && pe.x != null) v += ', P/E ' + fmtNum(pe.x, 1) + ' lần' + (pe.base != null ? ' so với ' + (kind === 'bank' ? 'trung bình ngân hàng ' : 'ngành ') + fmtNum(pe.base, 1) + ' lần' : '');
      parts.push(sentence(v));
    } else if (row.price && row.pe == null) {
      parts.push('Chưa tính được giá trị nội tại và P/E do lợi nhuận hoặc vốn chủ sở hữu âm.');
    } else if (!row.price) {
      parts.push('Chưa có giá cổ phiếu để đánh giá định giá.');
    }
    const verdict = level(row.total, cfg.verdict);
    parts.push('Đánh giá chung: ' + verdict + '.');
    return { text: parts.join(' '), verdict: verdict };
  }

  // ---------- Doanh nghiệp ----------

  function corpParagraphs(c, row, P, cfg) {
    const A = accessor(c);
    const S = row.symbol;
    const out = [];
    const flow = function (key, y, q) { return q ? A.val(key, qkey(y, q)) : A.val(key, String(y)); };
    const y = P.y, q = P.q;
    const pq = q ? qprev(y, q) : null;
    const label = q ? 'Quý ' + q + '/' + y : 'Năm ' + y;
    const prevLabel = q ? 'cùng kỳ' : 'năm ' + (y - 1);

    const rev = flow('rev', y, q), rev0 = flow('rev', y - 1, q), revQ = pq ? flow('rev', pq.y, pq.q) : null;
    const gp = flow('gp', y, q), gp0 = flow('gp', y - 1, q);
    const sell = flow('sell', y, q), admin = flow('admin', y, q), sell0 = flow('sell', y - 1, q), admin0 = flow('admin', y - 1, q);
    const int = flow('int', y, q), int0 = flow('int', y - 1, q);
    const ni = flow('ni', y, q), ni0 = flow('ni', y - 1, q);

    // (1)–(4) Kết quả kinh doanh.
    const p1 = [];
    if (P.stale) p1.push('Số liệu đến quý ' + q + '/' + y + ' (chưa có báo cáo quý ' + P.cur.q + '/' + P.cur.y + ').');
    if (rev != null) {
      let s = label + ', ' + S + ' ghi nhận doanh thu ' + money(rev) + ' đồng';
      const a = changeText(rev, rev0, cfg), b = changeText(rev, revQ, cfg);
      if (a) s += ', ' + a + ' so với ' + prevLabel;
      if (b) s += (a ? ' và ' : ', ') + b + ' so với quý trước';
      p1.push(sentence(s));
    }
    if (gp != null && rev > 0) {
      const gm = gp / rev;
      let s = 'Biên lợi nhuận gộp ';
      if (gp0 != null && rev0 > 0) {
        const gm0 = gp0 / rev0;
        s += level(round1((gm - gm0) * 100), cfg.margin) + ' ' + pct(gm) + ' (' + prevLabel + ' ' + pct(gm0) + ')';
      } else s += 'ở mức ' + pct(gm);
      if (gp >= 0) s += ', lợi nhuận gộp đạt ' + money(gp) + withParen(profitChange(gp, gp0, cfg));
      else s += ', lỗ gộp ' + money(gp);
      p1.push(sentence(s));
    }
    if (rev > 0 && (sell != null || admin != null)) {
      const r = (Math.abs(sell || 0) + Math.abs(admin || 0)) / rev;
      let s = r > 1 ? 'Chi phí bán hàng và quản lý lớn hơn cả doanh thu' : 'Chi phí bán hàng và quản lý chiếm ' + pct(r) + ' doanh thu';
      if (r <= 1 && rev0 > 0 && (sell0 != null || admin0 != null)) s += ' (' + prevLabel + ' ' + pct((Math.abs(sell0 || 0) + Math.abs(admin0 || 0)) / rev0) + ')';
      if (int != null && int !== 0) {
        const ch = changeText(Math.abs(int), int0 != null ? Math.abs(int0) : null, cfg);
        s += '; chi phí lãi vay ' + money(int) + withParen(ch ? ch + ' so với ' + prevLabel : '');
      } else if (int === 0 || int == null) s += '; doanh nghiệp gần như không có chi phí lãi vay';
      p1.push(sentence(s));
    }
    if (ni != null) {
      const ch = profitChange(ni, ni0, cfg);
      let s;
      if (ni >= 0) {
        s = 'Lợi nhuận sau thuế đạt ' + money(ni) + (ch ? ', ' + ch + ' so với ' + prevLabel : '');
        if (rev > 0) s += ', biên lợi nhuận ròng ' + pct(ni / rev);
      } else {
        s = S + ' lỗ sau thuế ' + money(ni) + withParen(ch);
      }
      p1.push(sentence(s));
    }
    // (5) Lũy kế.
    if (q > 1) {
      const r1 = A.ytd('rev', y, q), r0 = A.ytd('rev', y - 1, q), n1 = A.ytd('ni', y, q), n0 = A.ytd('ni', y - 1, q);
      if (r1 != null) {
        let s = (q === 4 ? 'Cả năm ' + y : 'Lũy kế ' + q * 3 + ' tháng') + ', doanh thu đạt ' + money(r1) + withParen(changeText(r1, r0, cfg));
        if (n1 != null) s += n1 >= 0 ? ' và LNST ' + money(n1) + withParen(profitChange(n1, n0, cfg)) : ', lỗ sau thuế ' + money(n1) + withParen(profitChange(n1, n0, cfg));
        p1.push(sentence(s));
      }
    }
    if (p1.length) out.push(p1.join(' '));

    // (6) Tài chính cuối kỳ.
    const ta = A.bs('ta', y, q), tl = A.bs('tl', y, q), eq = A.bs('eq', y, q), ca = A.bs('ca', y, q), cl = A.bs('cl', y, q);
    const tl0 = A.bs('tl', y - 1, 0), eq0 = A.bs('eq', y - 1, 0);
    const p2 = [];
    const bits = [];
    if (ta != null) bits.push('tổng tài sản đạt ' + money(ta));
    if (tl != null && eq > 0) {
      const le = tl / eq;
      let s = 'nợ phải trả/VCSH ' + times(le) + ' lần (' + level(le, cfg.leverage);
      if (q && tl0 != null && eq0 > 0) {
        const le0 = tl0 / eq0;
        s += Math.abs(le - le0) < 0.01 ? ', không đổi so với cuối năm trước' : ', ' + (le > le0 ? 'tăng' : 'giảm') + ' từ ' + times(le0) + ' cuối năm trước';
      }
      bits.push(s + ')');
    } else if (eq != null && eq <= 0) bits.push('vốn chủ sở hữu âm');
    if (ca != null && cl > 0) bits.push('hệ số thanh toán hiện hành ' + times(ca / cl) + ' lần (' + level(ca / cl, cfg.currentRatio) + ')');
    if (bits.length) p2.push(sentence((q ? 'Cuối quý, ' : 'Cuối năm, ') + bits.join('; ')));
    if (p2.length) out.push(p2.join(' '));
    return out;
  }

  // ---------- Ngân hàng ----------

  function bankParagraphs(c, row, P, cfg) {
    const A = accessor(c);
    const S = row.symbol;
    const out = [];
    const y = P.y, q = P.q;
    const flow = function (key, yy, qq) { return qq ? A.val(key, qkey(yy, qq)) : A.val(key, String(yy)); };
    const label = q ? 'Quý ' + q + '/' + y : 'Năm ' + y;
    const prevLabel = q ? 'cùng kỳ' : 'năm ' + (y - 1);
    const nii = function (yy, qq) {
      const v = flow('nii', yy, qq);
      if (v != null) return v;
      const ii = flow('ii', yy, qq), ie = flow('ie', yy, qq);
      return ii == null || ie == null ? null : ii - Math.abs(ie);
    };
    const toi = flow('toi', y, q), toi0 = flow('toi', y - 1, q);
    const n1 = nii(y, q), n0 = nii(y - 1, q);
    const fee = flow('fee', y, q), fee0 = flow('fee', y - 1, q);
    const opex = flow('opex', y, q), opex0 = flow('opex', y - 1, q);
    const prov = flow('prov', y, q), prov0 = flow('prov', y - 1, q);
    const pbt = flow('pbt', y, q), pbt0 = flow('pbt', y - 1, q);
    const ni = flow('ni', y, q);

    const p1 = [];
    if (P.stale) p1.push('Số liệu đến quý ' + q + '/' + y + ' (chưa có báo cáo quý ' + P.cur.q + '/' + P.cur.y + ').');
    if (toi != null) {
      let s = label + ', ' + S + ' đạt tổng thu nhập hoạt động ' + money(toi) + ' đồng';
      const ch = changeText(toi, toi0, cfg);
      if (ch) s += ', ' + ch + ' so với ' + prevLabel;
      if (n1 != null) s += '; thu nhập lãi thuần ' + money(n1) + withParen(changeText(n1, n0, cfg)) + (toi > 0 ? ', chiếm ' + pct(n1 / toi) + ' TOI' : '');
      if (fee != null) s += '; lãi thuần dịch vụ ' + money(fee) + withParen(profitChange(fee, fee0, cfg));
      p1.push(sentence(s));
    }
    if (opex != null || prov != null) {
      const bits = [];
      if (opex != null) {
        const ch = changeText(Math.abs(opex), opex0 != null ? Math.abs(opex0) : null, cfg);
        let s = 'chi phí hoạt động ' + money(opex) + withParen(ch ? ch + ' so với ' + prevLabel : '');
        if (toi > 0) { const cir = Math.abs(opex) / toi; s += ', CIR ' + pct(cir) + ' (' + level(cir * 100, cfg.bank.cir) + ')'; }
        bits.push(s);
      }
      if (prov != null) bits.push('chi phí dự phòng rủi ro tín dụng ' + money(prov) + withParen(changeText(Math.abs(prov), prov0 != null ? Math.abs(prov0) : null, cfg)));
      p1.push(sentence(bits.join('; ')));
    }
    if (pbt != null) {
      let s = pbt >= 0 ? 'Lợi nhuận trước thuế đạt ' + money(pbt) : S + ' lỗ trước thuế ' + money(pbt);
      s += withParen(profitChange(pbt, pbt0, cfg));
      if (ni != null) s += ', LNST ' + (ni >= 0 ? money(ni) : 'lỗ ' + money(ni));
      p1.push(sentence(s));
    }
    if (q > 1) {
      const a = A.ytd('pbt', y, q), b = A.ytd('pbt', y - 1, q);
      if (a != null) p1.push(sentence((q === 4 ? 'Cả năm ' + y : 'Lũy kế ' + q * 3 + ' tháng') + ', lợi nhuận trước thuế đạt ' + money(a) + withParen(profitChange(a, b, cfg))));
    }
    if (p1.length) out.push(p1.join(' '));

    // Tín dụng, chất lượng tài sản, vốn, thanh khoản (số cuối kỳ).
    const bs = function (key, yy, qq) { return A.bs(key, yy, qq); };
    const loans = bs('loans', y, q), loans0 = bs('loans', y - 1, 0);
    const npl = bs('npl', y, q), npl0 = bs('npl', y - 1, 0), npl2 = bs('npl2', y, q), llp = bs('llp', y, q);
    const dep = bs('dep', y, q), casa = bs('casa', y, q), eq = bs('eq', y, q), tl = bs('tl', y, q);
    let ta = bs('ta', y, q);
    if (ta == null && tl != null && eq != null) ta = tl + eq;
    // CAR: lùi tối đa 3 quý tìm số khác 0 (thường chỉ công bố bán niên / năm).
    let car = null;
    if (q) {
      let yy = y, qq = q;
      for (let k = 0; k < 4 && car == null; k++) {
        const v = A.val('car', qkey(yy, qq));
        if (v) car = v;
        const p = qprev(yy, qq); yy = p.y; qq = p.q;
      }
    }
    let carNote = '';
    for (let yy = y; car == null && yy >= y - 1; yy--) {
      const v = A.val('car', String(yy));
      if (v) { car = v; if (q) carNote = ' (cuối năm ' + yy + ')'; }
    }
    if (car != null && car > 1) car /= 100;

    const p2 = [];
    if (loans != null) {
      let s = 'Cho vay khách hàng đạt ' + trn(loans) + ' nghìn tỷ';
      if (q && loans0 > 0) {
        const g = loans / loans0 - 1;
        s += ', ' + (g >= 0 ? 'tăng ' : 'giảm ') + fmtNum(Math.abs(g) * 100, 1) + '% từ đầu năm';
      } else if (!q) {
        const l0 = bs('loans', y - 1, 0);
        if (l0 > 0) s += ', ' + changeText(loans, l0, cfg) + ' so với năm trước';
      }
      p2.push(sentence(s));
      const bits = [];
      if (npl != null && loans > 0) {
        const r = npl / loans;
        let t = 'tỷ lệ nợ xấu ' + pct(r) + ' (' + level(r * 100, cfg.bank.npl);
        if (q && npl0 != null && loans0 > 0) t += ', cuối năm trước ' + pct(npl0 / loans0);
        bits.push(t + ')');
      }
      if (npl2 != null && loans > 0) bits.push('nợ nhóm 2 ' + pct(npl2 / loans));
      if (llp != null && npl > 0) { const r = Math.abs(llp) / npl; bits.push('bao phủ nợ xấu ' + pct(r) + ' (' + level(r * 100, cfg.bank.llr) + ')'); }
      if (bits.length) p2.push(sentence(bits.join(', ')));
    }
    const bits2 = [];
    if (casa != null && dep > 0) { const r = casa / dep; bits2.push('CASA ' + pct(r) + ' (' + level(r * 100, cfg.bank.casa) + ')'); }
    if (loans != null && dep > 0) bits2.push('LDR ' + pct(loans / dep));
    if (eq != null && ta > 0) bits2.push('VCSH/tổng tài sản ' + pct(eq / ta));
    if (car != null) bits2.push('CAR ' + pct(car) + carNote);
    if (bits2.length) p2.push(sentence(bits2.join(', ')));
    if (p2.length) out.push(p2.join(' '));
    return out;
  }

  // ---------- Hàm chính ----------

  function review(company, row, result, cfg) {
    const kind = company.kind || row.kind || 'corp';
    const model = VST.powerrank.MODELS[kind];
    const weights = cfg.weights || {};
    const P = pickPeriod(company, result, model.flowKey);
    const paragraphs = [];
    if (P) {
      const body = kind === 'bank' ? bankParagraphs(company, row, P, cfg) : corpParagraphs(company, row, P, cfg);
      body.forEach((p) => paragraphs.push(p));
    } else {
      paragraphs.push('Chưa đủ số liệu kết quả kinh doanh để viết nhận xét.');
    }
    const rk = rankingParagraph(row, result, model, weights, cfg, kind);
    paragraphs.push(rk.text);
    return {
      symbol: row.symbol,
      period: P ? (P.q ? 'Quý ' + P.q + '/' + P.y : 'Năm ' + P.y) : '',
      paragraphs: paragraphs,
      verdict: rk.verdict,
      text: paragraphs.join('\n\n'),
    };
  }

  VST.powerrank.review = review;
  VST.powerrank._review = { fmtNum: fmtNum, money: money, level: level, changeText: changeText, profitChange: profitChange };
})();
