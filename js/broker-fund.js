// Nền cơ bản của công ty chứng khoán trong báo cáo kỹ thuật (VST.brokerFund, thuần). Số lấy từ file FiinPro nhóm chứng khoán (VST.powerrank.parseTable, kind 'sec').
// Không chấm điểm, không vào bảng xếp hạng. Chỉ tiêu nào file không có thì bỏ câu đó, không ước.
//   info(company, giá nghìn đồng) → { label, ytdLabel, q, q0, ytd, ytd0, prop, prop0, loansEq, tlEq, roe, pe, pb, eps, bvps, cap, … } hoặc null
//   brief(i) = các ý "Tóm tắt cơ bản" trang 1; points(i) = các ý "Nền cơ bản" trang 3; rows(i) = bảng "Thông tin tài chính"; fund(i) = bảng "Chỉ tiêu tài chính".
// Tự doanh ròng = lãi FVTPL − lỗ FVTPL. VST.powerrank.parseTable đã đưa dòng lỗ về số dương (hoàn nhập là số âm) theo quy ước dấu của cả file,
// nên ở đây chỉ trừ một lần. Hai dòng này gồm cả phần đánh giá lại chưa bán nên không gọi là lãi đã chốt.
window.VST = window.VST || {};

(function () {
  function n(x, d) {
    const p = Math.abs(x).toFixed(d == null ? 0 : d).split('.');
    return (x < 0 && Number(Math.abs(x).toFixed(d == null ? 0 : d)) !== 0 ? '−' : '') + p[0].replace(/\B(?=(\d{3})+$)/g, '.') + (p[1] ? ',' + p[1] : '');
  }
  const TINY = 5e6; // dưới 5 triệu đồng coi như không có
  const ty = (x) => (Math.abs(x) < TINY ? '0 đồng' : Math.abs(x) < 9.5e8 ? n(x / 1e6) + ' triệu' : n(x / 1e9, Math.abs(x) < 1e10 ? 1 : 0) + ' tỷ');
  const some = (x) => x != null && Math.abs(x) >= TINY;
  const pc = (x, d) => (x > 0 ? '+' : '') + n(x * 100, d == null ? 1 : d) + '%';
  // Lỗ thì viết "lỗ 12 tỷ"; phần trăm so cùng kỳ chỉ khi cả hai kỳ dương, tăng từ 4 lần thì viết "gấp n lần".
  const amt = (x) => (x < 0 ? 'lỗ ' : '') + ty(Math.abs(x));
  const chg = (a, b) => (!some(b) ? '' : a >= 0 && b > 0 ? ' (' + (a / b >= 4 ? 'gấp ' + n(a / b, a / b < 10 ? 1 : 0) + ' lần cùng kỳ' : pc(a / b - 1) + ' so với cùng kỳ') + ')' : a < 0 && b > 0 ? ' (cùng kỳ lãi ' + ty(b) + ')' : b != null && b < 0 && a > 0 ? ' (cùng kỳ lỗ ' + ty(-b) + ')' : '');

  function info(co, close) {
    if (!co || co.kind !== 'sec' || !co.v) return null;
    const v = (k, pk) => (co.v[k] && co.v[k][pk] != null ? co.v[k][pk] : null);
    const all = {};
    ['rev', 'ni', 'eq'].forEach((k) => Object.keys(co.v[k] || {}).forEach((pk) => { if (v(k, pk) != null) all[pk] = true; }));
    const qs = Object.keys(all).filter((k) => /Q/.test(k)).sort(), ys = Object.keys(all).filter((k) => !/Q/.test(k)).sort();
    const last = qs.length ? qs[qs.length - 1] : ys[ys.length - 1];
    if (!last) return null;
    const m = /^(\d{4})(?:Q(\d))?$/.exec(last), y = +m[1], q = m[2] ? +m[2] : 0, key = (yy, qq) => (qq ? yy + 'Q' + qq : String(yy));
    const at = function (pk) {
      const o = {};
      ['rev', 'ni', 'brok', 'lend', 'fvG', 'fvL', 'loans', 'tl', 'eq'].forEach((k) => { o[k] = v(k, pk); });
      o.prop = o.fvG != null && o.fvL != null ? o.fvG - o.fvL : null;
      return o;
    };
    // Tổng 4 quý liền nhau tới (yy, qq); thiếu quý nào thì null. File chỉ có số năm: lấy số cả năm.
    const four = function (k, yy, qq) {
      if (!q) return v(k, String(yy));
      let t = 0;
      for (let i = 0; i < 4; i++) { const z = yy * 4 + qq - 1 - i, x = v(k, key(Math.floor(z / 4), z % 4 + 1)); if (x == null) return null; t += x; }
      return t;
    };
    const ytd = function (k, yy) { let t = 0; for (let i = 1; i <= q; i++) { const x = v(k, key(yy, i)); if (x == null) return null; t += x; } return t; };
    const cur = at(last), i = { period: last, label: q ? 'Quý ' + q + '/' + y : 'Năm ' + y, q: cur, q0: at(key(y - 1, q)), hasLoss: !!(co.v.fvL && Object.keys(co.v.fvL).length) };
    if (q > 1) { i.ytdLabel = q * 3 + ' tháng ' + y; i.ytd = { rev: ytd('rev', y), ni: ytd('ni', y) }; i.ytd0 = { rev: ytd('rev', y - 1), ni: ytd('ni', y - 1) }; }
    const div = (a, b) => (a != null && b > 0 ? a / b : null);
    i.loansEq = div(cur.loans, cur.eq); i.tlEq = div(cur.tl, cur.eq);
    i.ttm = four('ni', y, q); i.roe = div(i.ttm, cur.eq);
    i.cap = co.shares > 0 && close > 0 ? co.shares * close * 1000 : null;
    i.eps = co.shares > 0 && i.ttm != null ? i.ttm / co.shares : null;
    i.bvps = co.shares > 0 && cur.eq > 0 ? cur.eq / co.shares : null;
    i.pe = i.cap != null && i.ttm > 0 ? i.cap / i.ttm : null;
    i.pb = i.cap != null && cur.eq > 0 ? i.cap / cur.eq : null;
    return i;
  }

  const lead = (t, x) => '<b>' + t + ':</b> ' + x + '.';
  function brief(i) {
    const out = [], a = i.q, b = i.q0, two = (x, z) => [x.rev != null ? 'doanh thu hoạt động ' + ty(x.rev) + chg(x.rev, z.rev) : '', x.ni != null ? 'LNST ' + amt(x.ni) + chg(x.ni, z.ni) : ''].filter(Boolean).join(', ');
    if (two(a, b)) out.push(lead(i.label, two(a, b)));
    if (i.ytd && two(i.ytd, i.ytd0)) out.push(lead('Lũy kế ' + i.ytdLabel, two(i.ytd, i.ytd0)));
    const f = [i.loansEq != null && some(a.loans) ? 'dư nợ cho vay bằng ' + n(i.loansEq, 2) + ' lần vốn chủ' : '', i.tlEq != null ? 'nợ phải trả/VCSH ' + n(i.tlEq, 2) + ' lần' : '', i.roe != null ? 'ROE 4 quý ' + n(i.roe * 100, 1) + '%' : ''].filter(Boolean);
    if (f.length) out.push(lead('Tài chính', f.join(', ')));
    return out;
  }

  function points(i) {
    const out = [], a = i.q, b = i.q0, share = (x) => (a.rev > 0 && x >= 0 ? n(x / a.rev * 100, 0) + '%, ' : '');
    const mix = [['môi giới', a.brok, b.brok], ['cho vay', a.lend, b.lend], ['lãi tài sản FVTPL', a.fvG, b.fvG]].filter((x) => some(x[1])).map((x) => x[0] + ' ' + share(x[1]) + ty(x[1]) + chg(x[1], x[2]));
    if (mix.length) out.push(lead('Cơ cấu doanh thu ' + i.label.toLowerCase(), mix.join('; ')));
    if (a.prop != null && !some(a.fvG) && !some(a.fvL)) { /* không có tự doanh */ } else if (a.prop != null) {
      out.push(lead('Tự doanh ròng', amt(a.prop) + ', bằng lãi FVTPL ' + ty(a.fvG) + (a.fvL >= 0 ? ' trừ lỗ FVTPL ' + ty(a.fvL) : ' cộng ' + ty(-a.fvL) + ' hoàn nhập ở dòng lỗ FVTPL') + (b.prop != null ? '; cùng kỳ ' + amt(b.prop) : '') + '. Gồm cả phần đánh giá lại chưa bán'));
    } else if (a.fvG != null) {
      out.push(lead('Tự doanh', 'mới có lãi FVTPL ' + ty(a.fvG) + ', chưa trừ lỗ FVTPL vì ' + (i.hasLoss ? 'quý này file không có số lỗ' : 'file không có dòng lỗ') + ', nên chưa phải kết quả tự doanh. Gồm cả phần đánh giá lại chưa bán'));
    }
    if (some(a.loans)) {
      const g = b.loans > 0 ? a.loans / b.loans - 1 : null;
      out.push(lead('Cho vay ký quỹ và ứng trước', 'dư nợ ' + ty(a.loans) + (g != null ? ', ' + (Math.abs(g) < 0.005 ? 'ngang' : (g > 0 ? 'tăng ' : 'giảm ') + n(Math.abs(g) * 100, 0) + '% so với') + ' cùng kỳ' : '') +
        (i.loansEq != null ? '; bằng ' + n(i.loansEq, 2) + ' lần vốn chủ' : '')));
    }
    return out;
  }

  // [nhãn, giá trị, thay đổi so với cùng kỳ (phần) | null]
  function rows(i) {
    const a = i.q, b = i.q0, d = (x, z) => (x != null && x >= 0 && z >= TINY ? x / z - 1 : null);
    return [['Doanh thu hoạt động', a.rev, b.rev], ['Môi giới', a.brok, b.brok], ['Lãi cho vay', a.lend, b.lend], ['Tự doanh ròng', a.prop, b.prop], ['Dư nợ cho vay', a.loans, b.loans], ['Vốn chủ sở hữu', a.eq, b.eq]]
      .filter((x) => some(x[1])).map((x) => [x[0], ty(x[1]), d(x[1], x[2])]);
  }
  function fund(i) {
    return { pe: i.pe, pb: i.pb, eps: i.eps, bvps: i.bvps, roe: i.roe, cap: i.cap, note: 'Số liệu file FiinPro tới ' + i.label.toLowerCase() };
  }

  VST.brokerFund = { info: info, brief: brief, points: points, rows: rows, fund: fund };
})();
