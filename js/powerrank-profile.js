// Hồ sơ doanh nghiệp của trang Xếp hạng cơ bản (VST.prProfile): bấm mã trong bảng xếp hạng (hoặc nút "Hồ sơ" trong khung chi tiết)
// → lớp phủ #pr-profile kiểu trang phân tích của công ty chứng khoán: dải thông tin chính, điểm Power Rank + bông tuyết,
// tài chính nhiều năm (VST.valuation fin), định giá tổng hợp, tín hiệu kỹ thuật (VST.techReport.analyze), so sánh cùng ngành
// (từ kết quả chấm điểm), cổ đông và khối ngoại (số CP, sở hữu nước ngoài theo room VNDirect, mua bán ròng, cổ tức).
// File này thuần (không DOM, không mạng): powerrank-page.js gom số liệu rồi gọi render(); chạy được trong Node để kiểm thử.
// Lớp CSS tiền tố `prf-`. Kiểm thử: node tests/powerrank-profile.test.js
(function () {
  const VST = (window.VST = window.VST || {});

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function ok(v) { return v != null && isFinite(v); }
  function fmt(v, d) {
    if (!ok(v)) return '–';
    return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d });
  }
  function pct(v, d, sign) {
    if (!ok(v)) return '–';
    const s = sign && v > 0 ? '+' : v < 0 ? '−' : '';
    return s + fmt(Math.abs(v) * 100, d == null ? 1 : d) + '%';
  }
  function bn(v) { return !ok(v) ? '–' : v < 0 ? '(' + fmt(-v / 1e9, 0) + ')' : fmt(v / 1e9, 0); }
  function median(a) {
    const b = a.filter(ok).slice().sort((x, y) => x - y);
    if (!b.length) return null;
    const m = Math.floor(b.length / 2);
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  }
  function cls(v) { return !ok(v) ? 'dim' : v > 0 ? 'up' : v < 0 ? 'down' : 'ref'; }
  function markCls(v) { return v == null ? 'dim' : v >= 7 ? 'up' : v >= 4 ? 'ref' : 'down'; }
  function totalCls(v, colors) {
    const c = colors || { high: 65, low: 45 };
    return v == null ? 'dim' : v >= c.high ? 'up' : v >= c.low ? 'ref' : 'down';
  }
  function mark(row, id) { return row && row.marks && row.marks[id] ? row.marks[id].x : null; }

  // ---------- So sánh cùng ngành ----------
  // Doanh nghiệp cùng ngành ICB cấp 2 (ngân hàng: mọi ngân hàng đã chấm), xếp theo tổng điểm; luôn giữ mã đang xem.
  // → { scope, count, rows: [{ symbol, name, total, rank, sectorRank, cap, price, pe, pb, roe, m2, g, upIv, self }], median, cols, selfPos }
  function peers(row, result, kind, n) {
    if (!row || !result || !result.rows) return null;
    const bank = kind === 'bank';
    n = n || 10;
    const group = result.rows.filter((r) => (bank ? true : r.sector === row.sector));
    const sorted = group.slice().sort((a, b) => (b.total == null ? -1 : b.total) - (a.total == null ? -1 : a.total));
    const pick = (r, i) => ({
      symbol: r.symbol, name: r.name, total: r.total, rank: r.rank, sectorRank: i + 1, cap: r.cap, price: r.price, pe: r.pe, pb: r.pb,
      roe: mark(r, 'roe'), m2: bank ? mark(r, 'nim') : mark(r, 'gm'), g: bank ? mark(r, 'toiG') : mark(r, 'revG'),
      upIv: r.iv && r.price ? r.iv / (r.price * 1000) - 1 : null, self: r.symbol === row.symbol,
    });
    const all = sorted.map(pick);
    const selfPos = all.findIndex((x) => x.self);
    let rows = all.slice(0, n);
    if (selfPos >= n) rows = rows.slice(0, n - 1).concat([all[selfPos]]);
    const med = {};
    ['total', 'cap', 'pe', 'pb', 'roe', 'm2', 'g'].forEach(function (k) {
      med[k] = median(all.map((x) => (k === 'pe' && !(x.pe > 0) ? null : k === 'pb' && !(x.pb > 0) ? null : x[k])));
    });
    return { scope: bank ? 'các ngân hàng trong file' : 'ngành ' + (row.sector || ''), count: all.length, rows: rows, median: med,
      selfPos: selfPos + 1, cols: bank ? { m2: 'NIM', g: 'Tăng trưởng TOI' } : { m2: 'Biên LN gộp', g: 'Tăng trưởng DT' } };
  }

  // ---------- Cổ đông và khối ngoại ----------
  // rows: lịch sử khối ngoại (ForeignSource.getHistory, cũ → mới; dòng VNDirect có totalRoom / currentRoom = số CP được phép / còn được mua).
  // shares: số CP lưu hành (file FiinPro). → { room, net, ... } hoặc null.
  function ownership(rows, shares) {
    rows = (rows || []).filter((x) => x && ok(x.time));
    const out = { shares: shares > 0 ? shares : null, room: null, flow: null };
    const lastRoom = rows.slice().reverse().find((x) => ok(x.totalRoom) && ok(x.currentRoom) && x.totalRoom > 0);
    if (lastRoom && out.shares) {
      const held = lastRoom.totalRoom - lastRoom.currentRoom;
      const limitPct = lastRoom.totalRoom / out.shares;
      // Chỉ nhận khi số hợp lý: đã sở hữu trong [0, room], room ≤ 100% số CP (lệch số CP giữa 2 nguồn quá nhiều thì bỏ).
      if (held >= 0 && held <= lastRoom.totalRoom && limitPct > 0 && limitPct <= 1.02) {
        out.room = { time: lastRoom.time, held: held, total: lastRoom.totalRoom, left: lastRoom.currentRoom,
          pct: held / out.shares, limitPct: Math.min(1, limitPct), leftPct: lastRoom.currentRoom / out.shares, usedPct: held / lastRoom.totalRoom };
      }
    }
    if (rows.length) {
      const sum = (a, k) => a.reduce((s, x) => s + (ok(x[k]) ? x[k] : 0), 0);
      const last5 = rows.slice(-5);
      out.flow = { n: rows.length, from: rows[0].time, to: rows[rows.length - 1].time, net: sum(rows, 'net'), net5: sum(last5, 'net'),
        buy: sum(rows, 'buyVal'), sell: sum(rows, 'sellVal'), buyDays: rows.filter((x) => x.net > 0).length,
        rows: rows.map((x) => ({ time: x.time, net: ok(x.net) ? x.net : 0 })) };
    }
    return out.room || out.flow || out.shares ? out : null;
  }

  // Phần cổ đông thiểu số (lợi ích CĐKKS / VCSH) kỳ gần nhất có số trong file. → { pct, period } hoặc null.
  function minority(company) {
    const v = company && company.v;
    if (!v || !v.mi || !v.eq) return null;
    const key = (p) => { const m = /^(\d{4})(?:Q([1-4]))?$/.exec(p); return m ? +m[1] * 10 + (m[2] ? +m[2] : 4) + (m[2] ? 0 : 0.5) : -1; };
    const ps = Object.keys(v.mi).filter((p) => ok(v.mi[p]) && ok(v.eq[p]) && v.eq[p] > 0).sort((a, b) => key(b) - key(a));
    if (!ps.length) return null;
    const p = ps[0];
    return { pct: Math.max(0, v.mi[p]) / v.eq[p], period: p.replace(/^(\d{4})Q([1-4])$/, 'Q$2/$1') };
  }

  // ---------- Tài chính nhiều năm ----------
  // Dòng của finSummary theo nhãn (bỏ qua hoa thường).
  function finRow(fin, re) {
    if (!fin) return null;
    for (const sec of fin.sections) for (const r of sec.rows) if (re.test(r.label)) return r;
    return null;
  }
  // Biểu đồ cột SVG nhỏ cho 1–2 chuỗi (giá trị đồng); cột âm vẽ dưới trục. Chữ là HTML (nhãn năm) để in không vỡ.
  function barsSvg(labels, series) {
    const W = 320, H = 120, P = 6;
    const vals = [];
    series.forEach((s) => s.v.forEach((x) => { if (ok(x)) vals.push(x); }));
    if (!vals.length) return '';
    const max = Math.max(0, Math.max.apply(null, vals)), min = Math.min(0, Math.min.apply(null, vals));
    const span = max - min || 1;
    const y0 = P + ((max - 0) / span) * (H - 2 * P);
    const n = labels.length, slot = (W - 2 * P) / n, bw = Math.max(4, (slot * 0.7) / series.length);
    let h = '<svg class="prf-bars" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<line class="prf-axis" x1="' + P + '" x2="' + (W - P) + '" y1="' + y0.toFixed(1) + '" y2="' + y0.toFixed(1) + '"/>';
    series.forEach(function (s, k) {
      s.v.forEach(function (x, i) {
        if (!ok(x)) return;
        const hh = (Math.abs(x) / span) * (H - 2 * P);
        const xx = P + slot * i + (slot - bw * series.length) / 2 + bw * k;
        const yy = x >= 0 ? y0 - hh : y0;
        h += '<rect class="prf-bar-' + k + (x < 0 ? ' prf-neg' : '') + '" x="' + xx.toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + (bw - 1).toFixed(1) +
          '" height="' + Math.max(0.5, hh).toFixed(1) + '"><title>' + esc(labels[i] + ': ' + bn(x) + ' tỷ') + '</title></rect>';
      });
    });
    return h + '</svg><div class="prf-bars-x">' + labels.map((l) => '<span>' + esc(l) + '</span>').join('') + '</div>';
  }

  // ---------- Kỹ thuật ----------
  const PERF_LABEL = { 1: '1 phiên', 5: '1 tuần', 20: '1 tháng', 60: '3 tháng', 120: '6 tháng', 252: '1 năm' };
  // Tóm tắt từ kết quả VST.techReport.analyze: trạng thái, chỉ báo MUA/BÁN, hiệu suất, hỗ trợ / kháng cự, kế hoạch.
  function techSummary(r) {
    if (!r) return null;
    const I = r.ind || {};
    const sig = (name, value, buy, show) => ({ name: name, value: value, buy: show === false ? null : !!buy });
    const signals = [
      sig('RSI (14)', r.rsi, r.rsi <= 30 || (r.rsi > 50 && r.rsi < 70), ok(r.rsi)),
      sig('MACD (12,26)', I.macd, I.macd > I.macdSig, ok(I.macd) && ok(I.macdSig)),
      sig('ADX (14)', I.adx, I.pdi > I.mdi, ok(I.pdi) && ok(I.mdi)),
      sig('SMA5', I.sma5, r.close >= I.sma5, ok(I.sma5)),
      sig('SMA20', r.ma20, r.close >= r.ma20, ok(r.ma20)),
      sig('SMA50', r.ma50, r.close >= r.ma50, ok(r.ma50)),
      sig('SMA100', I.sma100, r.close >= I.sma100, ok(I.sma100)),
      sig('SMA200', r.ma200, r.close >= r.ma200, ok(r.ma200)),
    ];
    const counted = signals.filter((s) => s.buy != null);
    const buys = counted.filter((s) => s.buy).length;
    const levels = (a) => (a || []).filter((x) => !x.lim).slice(0, 3).map((x) => ({ p: x.p, label: x.ma || x.label || '' }));
    const p = r.plan || {};
    return {
      close: r.close, date: r.date, chg1: r.chg1, state: r.state, stance: r.stance, rsi: r.rsi, rsiZone: r.rsiZone,
      volRatio: r.volRatio, signals: signals, buys: buys, sells: counted.length - buys, total: counted.length,
      verdict: !counted.length ? null : buys / counted.length >= 0.75 ? { label: 'Nghiêng mua', cls: 'up' } :
        buys / counted.length <= 0.25 ? { label: 'Nghiêng bán', cls: 'down' } : { label: 'Trung tính', cls: 'ref' },
      perf: (r.perf || []).map((x) => ({ label: PERF_LABEL[x.k] || x.k + ' phiên', v: x.v })),
      res: levels(r.res), sup: levels(r.supP || r.sup),
      plan: ok(p.buyLo) && ok(p.buyHi) ? { buyLo: Math.min(p.buyLo, p.buyHi), buyHi: Math.max(p.buyLo, p.buyHi), stop: p.stop, t1: p.t1, t2: p.t2 } : null,
      chart: r.chart || null,
    };
  }
  // Đường giá + MA50 + MA200 (nến đóng cửa), SVG co giãn.
  function priceSvg(chart) {
    if (!chart || !chart.bars || chart.bars.length < 2) return '';
    const W = 320, H = 110, P = 4;
    const cl = chart.bars.map((b) => b.close);
    const all = cl.concat((chart.ma50 || []).filter(ok), (chart.ma200 || []).filter(ok));
    const lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), span = hi - lo || 1, n = cl.length;
    const pt = (v, i) => (P + (i / (n - 1)) * (W - 2 * P)).toFixed(1) + ',' + (P + ((hi - v) / span) * (H - 2 * P)).toFixed(1);
    const line = (a, c) => {
      const pts = [];
      (a || []).forEach((v, i) => { if (ok(v)) pts.push(pt(v, i)); });
      return pts.length > 1 ? '<polyline class="' + c + '" points="' + pts.join(' ') + '"/>' : '';
    };
    return '<svg class="prf-price" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      line(chart.ma200, 'prf-ma200') + line(chart.ma50, 'prf-ma50') + line(cl, cl[n - 1] >= cl[0] ? 'prf-close up' : 'prf-close down') + '</svg>';
  }

  // Khuyến nghị chung = ma trận định giá × kỹ thuật (VST.techReport.mixedRec), thiếu kỹ thuật thì theo định giá.
  function recOf(val, techRaw, recs) {
    const TR = VST.techReport;
    if (!TR) return null;
    if (techRaw && techRaw.stance && val && val.upside != null) {
      const m = TR.mixedRec(Object.assign({}, techRaw, { valuation: val }), { recs: recs });
      return { label: m.label, cls: m.cls, basis: 'định giá × kỹ thuật' };
    }
    if (val && val.upside != null) { const v = TR.valuationRec(val, recs); return { label: v.label, cls: v.cls, basis: 'theo định giá' }; }
    return null;
  }

  // ---------- Vẽ ----------
  function clsOfRec(c) { return c === 'pos' ? 'up' : c === 'neg' ? 'down' : 'ref'; }
  function stat(label, value, c, title) {
    return '<div class="prf-stat"' + (title ? ' title="' + esc(title) + '"' : '') + '><span>' + esc(label) + '</span><b class="' + (c || '') + '">' + value + '</b></div>';
  }
  function card(id, title, body, extra) {
    return '<section class="prf-card prf-c-' + id + '"><div class="prf-chead"><h3>' + esc(title) + '</h3>' + (extra || '') + '</div><div class="prf-cbody">' + body + '</div></section>';
  }
  function msg(text, kind) { return '<p class="state-msg is-' + (kind || 'empty') + '">' + esc(text) + '</p>'; }

  function headHtml(m) {
    const x = m.row, v = m.val, rec = m.rec;
    const price = m.tech && m.tech.close ? m.tech.close : x.price;
    const stats = [
      stat('Giá', fmt(price, 2), m.tech && ok(m.tech.chg1) ? cls(m.tech.chg1) : '', 'Nghìn đồng' + (m.tech && m.tech.chg1 != null ? ', ' + pct(m.tech.chg1, 2, true) + ' so với phiên trước' : '')),
      stat('Vốn hóa', x.cap ? fmt(x.cap / 1e9, 0) + ' tỷ' : '–'),
      stat('P/E', fmt(x.pe, 1)),
      stat('P/B', fmt(x.pb, 2)),
      stat('EPS', x.eps != null ? fmt(x.eps, 0) : '–', '', 'Đồng, 12 tháng gần nhất'),
      stat('Tổng điểm', fmt(x.total, 1) + '<small>/100</small>', totalCls(x.total, m.colors)),
      stat('Hạng', x.rank + '<small>/' + m.count + '</small>' + (m.kind === 'bank' || !x.sectorCount ? '' : ' · ngành ' + x.sectorRank + '<small>/' + x.sectorCount + '</small>')),
      stat('Giá trị hợp lý', v && v.fair != null ? fmt(v.fair / 1000, 2) : '–', '', 'Nghìn đồng, trung bình các phương pháp định giá'),
      stat('Tiềm năng', v && v.upside != null ? pct(v.upside, 1, true) : '–', v ? cls(v.upside) : ''),
    ];
    return '<header class="prf-head">' +
      '<div class="prf-id"><h2>' + esc(x.symbol) + ' <small>' + esc(x.exchange || '') + '</small></h2>' +
        '<p>' + esc(x.name || '') + (x.sector ? ' · ' + esc(x.sector) : '') + '</p></div>' +
      (rec ? '<div class="prf-rec ' + clsOfRec(rec.cls) + '" title="Khuyến nghị tự động ' + esc(rec.basis) + '"><span>Khuyến nghị</span><b>' + esc(rec.label) + '</b></div>' : '') +
      '<div class="prf-stats">' + stats.join('') + '</div>' +
    '</header>';
  }

  function scoreHtml(m) {
    const x = m.row;
    const bars = (m.groups || []).map(function (g) {
      const w = g.v == null ? 0 : Math.max(0, Math.min(100, g.v * 10));
      return '<div class="pr-gbar"><span>' + esc(g.label) + '</span><div class="pr-gtrack"><i class="' + markCls(g.v) + '" style="width:' + w.toFixed(0) +
        '%"></i></div><b class="' + markCls(g.v) + '">' + (g.v == null ? '–' : fmt(g.v, 1)) + '</b></div>';
    }).join('');
    const aq = m.val && m.val.aq && m.val.aq.verdict ? '<p class="prf-note"><b>Chất lượng tài sản:</b> ' + esc(m.val.aq.verdict.label) + '</p>' : '';
    return '<div class="prf-score"><b class="' + totalCls(x.total, m.colors) + '">' + fmt(x.total, 1) + '</b><span>/100</span>' +
      '<p>Hạng ' + x.rank + '/' + m.count + (m.kind === 'bank' || !x.sectorCount ? ' ngân hàng' : ' · trong ngành ' + x.sectorRank + '/' + x.sectorCount) + '</p></div>' +
      '<div class="pr-groups">' + bars + '</div>' + aq + (m.snow || '');
  }

  function finHtml(m) {
    const f = m.val && m.val.fin;
    if (!f) return msg('File FiinPro chưa đủ số liệu nhiều năm để lập bảng tài chính.');
    const bank = m.kind === 'bank';
    const labels = f.cols.map((c) => c.label.replace(/^TTM .*/, 'TTM'));
    const top = finRow(f, bank ? /^Tổng thu nhập hoạt động/ : /^Doanh thu thuần/);
    const ni = finRow(f, /^LNST cổ đông công ty mẹ/) || finRow(f, /^Lợi nhuận sau thuế/);
    const chart = top || ni ? '<div class="prf-chart"><div class="prf-legend">' +
      (top ? '<span class="prf-lg-0">' + (bank ? 'Tổng thu nhập hoạt động' : 'Doanh thu thuần') + '</span>' : '') +
      (ni ? '<span class="prf-lg-1">' + esc(ni.label) + '</span>' : '') + '<span class="dim">tỷ đồng</span></div>' +
      barsSvg(labels, [top, ni].filter(Boolean).map((r) => ({ v: r.v }))) + '</div>' : '';
    const cell = (x, t) => {
      if (!ok(x)) return '<td class="num dim">–</td>';
      if (t === 'bn') return '<td class="num' + (x < 0 ? ' down' : '') + '">' + bn(x) + '</td>';
      if (t === 'pct') return '<td class="num' + (x < 0 ? ' down' : '') + '">' + pct(x, 1) + '</td>';
      if (t === 'x') return '<td class="num">' + fmt(x, 2) + '</td>';
      return '<td class="num">' + fmt(x, 0) + '</td>';
    };
    const table = '<div class="table-scroll"><table class="board prf-table prf-fin"><thead><tr><th>Chỉ tiêu</th>' +
      f.cols.map((c) => '<th class="num">' + esc(c.label) + '</th>').join('') + '</tr></thead><tbody>' +
      f.sections.map(function (sec) {
        return '<tr class="prf-sec"><th colspan="' + (f.cols.length + 1) + '">' + esc(sec.title) + '</th></tr>' +
          sec.rows.map((r) => '<tr><td>' + esc(r.label) + '</td>' + r.v.map((x) => cell(x, r.f)).join('') + '</tr>').join('');
      }).join('') + '</tbody></table></div>';
    return chart + table + '<p class="prf-note">Số hợp nhất từ file FiinPro, đơn vị tỷ đồng (số âm trong ngoặc). EPS, BVPS, cổ tức/cp theo số cổ phiếu hiện tại.</p>';
  }

  function valHtml(m) {
    const v = m.val;
    if (!v) return msg('Chưa định giá được (thiếu số liệu hoặc chưa có giá).');
    if (v.fair == null) return msg((v.paragraphs && v.paragraphs[0]) || 'Chưa định giá được bằng các phương pháp cơ bản.');
    const price = v.priceVnd;
    const lo = Math.min(v.lo, price || v.lo), hi = Math.max(v.hi, price || v.hi), span = hi - lo || 1;
    const at = (x) => (((x - lo) / span) * 100).toFixed(1) + '%';
    const range = '<div class="prf-range" aria-hidden="true"><div class="prf-rtrack"><i style="left:' + at(v.lo) + ';right:' + (100 - ((v.hi - lo) / span) * 100).toFixed(1) + '%"></i>' +
      (price ? '<b class="prf-rprice" style="left:' + at(price) + '" title="Thị giá"></b>' : '') +
      '<b class="prf-rfair" style="left:' + at(v.fair) + '" title="Giá trị hợp lý"></b></div>' +
      '<div class="prf-rlab"><span>' + fmt(v.lo / 1000, 1) + '</span><span>' + fmt(v.hi / 1000, 1) + '</span></div>' +
      '<div class="prf-rkey"><span class="prf-k-price">Thị giá ' + fmt(price / 1000, 2) + '</span><span class="prf-k-fair">Hợp lý ' + fmt(v.fair / 1000, 2) + '</span></div></div>';
    const rows = v.methods.map(function (x) {
      return '<tr' + (x.value == null ? ' class="dim"' : '') + '><td>' + esc(x.name) + '</td><td class="num">' + (x.value == null ? '–' : fmt(x.value / 1000, 2)) +
        '</td><td class="num">' + (x.value != null && price ? pct(x.value / price - 1, 0, true) : '–') + '</td><td class="num dim">' + (x.wUsed ? fmt(x.wUsed * 100, 0) + '%' : '–') + '</td></tr>';
    }).join('');
    const peer = v.peer || {};
    const facts = [
      ['P/E hiện tại', fmt(m.row.pe, 1) + (peer.pe ? ' <small class="dim">trung vị ' + fmt(peer.pe, 1) + '</small>' : '')],
      ['P/B hiện tại', fmt(m.row.pb, 2) + (peer.pb ? ' <small class="dim">trung vị ' + fmt(peer.pb, 2) + '</small>' : '')],
      ['Beta', ok(v.beta) ? fmt(v.beta, 2) : '–'],
      ['Chi phí vốn chủ', ok(v.r) ? pct(v.r, 1) : '–'],
    ].map((f) => '<div><span>' + f[0] + '</span><b>' + f[1] + '</b></div>').join('');
    return '<div class="prf-vlead"><b class="' + cls(v.upside) + '">' + (v.upside != null ? pct(v.upside, 1, true) : '–') + '</b><span>' + esc(v.verdict || '') + '</span></div>' +
      range + '<div class="prf-facts">' + facts + '</div>' +
      '<div class="table-scroll"><table class="board prf-table"><thead><tr><th>Phương pháp</th><th class="num">Giá trị</th><th class="num">So thị giá</th><th class="num">Tỷ trọng</th></tr></thead><tbody>' +
      rows + '</tbody></table></div>' +
      (v.paragraphs && v.paragraphs.length ? '<p class="prf-note">' + esc(v.paragraphs.slice(0, 2).join(' ')) + '</p>' : '') +
      '<p class="prf-note">Đơn vị nghìn đồng/cp. ' + (m.betaPending ? 'Đang tính beta từ giá 1 năm; tạm dùng beta 1.' : '') + '</p>';
  }

  function techHtml(m) {
    if (m.techState === 'loading') return msg('Đang tải giá ' + m.row.symbol + ' và VN-Index…', 'loading');
    if (m.techState === 'error' || !m.tech) return msg(m.techError || 'Không tải được dữ liệu giá.', 'error');
    const t = m.tech;
    const lv = (a) => (a.length ? a.map((x) => fmt(x.p, 2) + (x.label ? ' <small class="dim">' + esc(x.label) + '</small>' : '')).join(' · ') : '–');
    return '<div class="prf-tstate"><b class="' + (t.state && /up|recover/.test(t.state.id) ? 'up' : t.state && /down/.test(t.state.id) ? 'down' : 'ref') + '">' +
        esc(t.state ? t.state.label : '') + '</b><span>' + esc(t.state ? t.state.sub : '') + '</span></div>' +
      (t.stance ? '<p class="prf-stance ' + clsOfRec(t.stance.cls) + '">' + esc(t.stance.label) + '</p>' : '') +
      '<div class="prf-chart">' + priceSvg(t.chart) + '<div class="prf-legend"><span class="prf-lg-c">Giá đóng cửa</span><span class="prf-lg-50">MA50</span><span class="prf-lg-200">MA200</span></div></div>' +
      '<div class="prf-perf">' + t.perf.map((p) => '<div><span>' + esc(p.label) + '</span><b class="' + cls(p.v) + '">' + pct(p.v, 1, true) + '</b></div>').join('') + '</div>' +
      (t.verdict ? '<p class="prf-note"><b class="' + t.verdict.cls + '">' + esc(t.verdict.label) + '</b>: ' + t.buys + '/' + t.total + ' chỉ báo báo mua · RSI ' + fmt(t.rsi, 1) +
        ' (' + esc(t.rsiZone) + ')' + (ok(t.volRatio) ? ' · KL phiên cuối ' + fmt(t.volRatio, 2) + ' lần TB 20 phiên' : '') + '</p>' : '') +
      '<div class="table-scroll"><table class="board prf-table"><thead><tr><th>Chỉ báo</th><th class="num">Giá trị</th><th class="num">Tín hiệu</th></tr></thead><tbody>' +
      t.signals.map((s) => '<tr><td>' + esc(s.name) + '</td><td class="num">' + fmt(s.value, 2) + '</td><td class="num ' + (s.buy == null ? 'dim' : s.buy ? 'up' : 'down') + '"><b>' +
        (s.buy == null ? '–' : s.buy ? 'MUA' : 'BÁN') + '</b></td></tr>').join('') + '</tbody></table></div>' +
      '<div class="prf-facts prf-levels"><div><span>Kháng cự</span><b>' + lv(t.res) + '</b></div><div><span>Hỗ trợ</span><b>' + lv(t.sup) + '</b></div>' +
      (t.plan ? '<div><span>Vùng canh mua</span><b>' + fmt(t.plan.buyLo, 2) + ' – ' + fmt(t.plan.buyHi, 2) + '</b></div>' +
        '<div><span>Cắt lỗ / mục tiêu</span><b><span class="down">' + fmt(t.plan.stop, 2) + '</span> / <span class="up">' + fmt(t.plan.t1, 2) + ' – ' + fmt(t.plan.t2, 2) + '</span></b></div>' : '') +
      '</div><p class="prf-note">Giá nghìn đồng, nến ngày đến ' + esc(dateOf(t.date)) + '. Tín hiệu tự động theo luật, không phải khuyến nghị.</p>';
  }

  function peersHtml(m) {
    const p = m.peers;
    if (!p || !p.rows.length) return msg('Không có mã cùng ngành trong file.');
    const capB = (x) => (x ? fmt(x / 1e9, 0) : '–');
    const rows = p.rows.map(function (r) {
      return '<tr' + (r.self ? ' class="prf-self"' : '') + '><td class="num dim">' + r.sectorRank + '</td><td class="sym">' +
        (r.self ? '<b>' + esc(r.symbol) + '</b>' : '<button type="button" class="pr-sym" data-profile="' + esc(r.symbol) + '" title="Mở hồ sơ ' + esc(r.symbol) + '">' + esc(r.symbol) + '</button>') +
        '</td><td class="num ' + totalCls(r.total, m.colors) + '"><b>' + fmt(r.total, 1) + '</b></td><td class="num">' + capB(r.cap) + '</td><td class="num">' + fmt(r.pe, 1) +
        '</td><td class="num">' + fmt(r.pb, 2) + '</td><td class="num">' + pct(r.roe, 1) + '</td><td class="num">' + pct(r.m2, 1) + '</td><td class="num ' + cls(r.g) + '">' + pct(r.g, 1) + '</td></tr>';
    }).join('');
    const md = p.median;
    return '<p class="prf-note">' + esc(m.row.symbol) + ' đứng thứ <b>' + p.selfPos + '/' + p.count + '</b> theo tổng điểm trong ' + esc(p.scope) + '.</p>' +
      '<div class="table-scroll"><table class="board prf-table prf-peers"><thead><tr><th class="num">#</th><th>Mã</th><th class="num">Điểm</th><th class="num">Vốn hóa (tỷ)</th>' +
      '<th class="num">P/E</th><th class="num">P/B</th><th class="num">ROE</th><th class="num">' + esc(p.cols.m2) + '</th><th class="num">' + esc(p.cols.g) + '</th></tr></thead><tbody>' + rows +
      '<tr class="prf-med"><td></td><td>Trung vị</td><td class="num">' + fmt(md.total, 1) + '</td><td class="num">' + capB(md.cap) + '</td><td class="num">' + fmt(md.pe, 1) + '</td><td class="num">' +
      fmt(md.pb, 2) + '</td><td class="num">' + pct(md.roe, 1) + '</td><td class="num">' + pct(md.m2, 1) + '</td><td class="num">' + pct(md.g, 1) + '</td></tr></tbody></table></div>' +
      '<p class="prf-note">ROE, biên lợi nhuận, tăng trưởng là bình quân các kỳ dùng để chấm điểm. Bấm mã để mở hồ sơ mã đó.</p>';
  }

  function ownHtml(m) {
    const o = m.own, x = m.row;
    const divRow = finRow(m.val && m.val.fin, /^Cổ tức tiền mặt/);
    const facts = [['Cổ phiếu lưu hành', o && o.shares ? fmt(o.shares / 1e6, 1) + ' triệu' : '–'], ['Vốn hóa', x.cap ? fmt(x.cap / 1e9, 0) + ' tỷ đồng' : '–']];
    if (o && o.room) {
      facts.push(['Nước ngoài sở hữu', pct(o.room.pct, 2)]);
      facts.push(['Giới hạn sở hữu (room)', pct(o.room.limitPct, 1)]);
      facts.push(['Room còn lại', fmt(o.room.left / 1e6, 2) + ' triệu cp <small class="dim">(' + pct(o.room.leftPct, 2) + ')</small>']);
    }
    if (m.minority) facts.push(['Cổ đông không kiểm soát / VCSH', pct(m.minority.pct, 1) + ' <small class="dim">' + esc(m.minority.period) + '</small>']);
    let h = '<div class="prf-facts">' + facts.map((f) => '<div><span>' + f[0] + '</span><b>' + f[1] + '</b></div>').join('') + '</div>';
    if (o && o.room) {
      const used = Math.max(0, Math.min(1, o.room.usedPct));
      h += '<div class="prf-roombar" title="Đã dùng ' + pct(used, 1) + ' room nước ngoài"><i style="width:' + (used * 100).toFixed(1) + '%"></i></div>' +
        '<p class="prf-note">Đã dùng ' + pct(used, 1) + ' room nước ngoài (số liệu ngày ' + esc(dateOf(o.room.time)) + ').</p>';
    }
    if (m.ownState === 'loading') h += msg('Đang tải giao dịch khối ngoại…', 'loading');
    else if (o && o.flow) {
      const f = o.flow;
      const max = Math.max.apply(null, f.rows.map((r) => Math.abs(r.net)).concat([1]));
      h += '<h4>Khối ngoại ' + f.n + ' phiên</h4><div class="prf-facts">' +
        '<div><span>Mua − bán ròng</span><b class="' + cls(f.net) + '">' + (f.net >= 0 ? '+' : '−') + fmt(Math.abs(f.net) / 1e9, 1) + ' tỷ</b></div>' +
        '<div><span>5 phiên gần nhất</span><b class="' + cls(f.net5) + '">' + (f.net5 >= 0 ? '+' : '−') + fmt(Math.abs(f.net5) / 1e9, 1) + ' tỷ</b></div>' +
        '<div><span>Số phiên mua ròng</span><b>' + f.buyDays + '/' + f.n + '</b></div></div>' +
        '<div class="prf-fbars" aria-hidden="true">' + f.rows.map((r) => '<i class="' + (r.net >= 0 ? 'up' : 'down') + '" style="height:' + Math.max(2, (Math.abs(r.net) / max) * 100).toFixed(0) +
          '%" title="' + esc(dateOf(r.time) + ': ' + (r.net >= 0 ? '+' : '−') + fmt(Math.abs(r.net) / 1e9, 2) + ' tỷ') + '"></i>').join('') + '</div>' +
        '<p class="prf-note">Từ ' + esc(dateOf(f.from)) + ' đến ' + esc(dateOf(f.to)) + '.</p>';
    } else if (m.ownState === 'error') h += msg('Không tải được giao dịch khối ngoại.', 'error');
    if (divRow && divRow.v.some(ok)) {
      const cols = m.val.fin.cols;
      h += '<h4>Cổ tức tiền mặt (đồng/cp)</h4><div class="prf-divs">' + divRow.v.map((d, i) => '<div><span>' + esc(cols[i].label.replace(/^TTM .*/, 'TTM')) + '</span><b>' +
        (ok(d) ? fmt(d, 0) : '–') + '</b></div>').join('') + '</div>';
    }
    h += '<p class="prf-note">Ai đang nắm nhiều và lãnh đạo, cổ đông lớn vừa mua bán gì: xem <a href="overview.html?symbol=' + encodeURIComponent(m.row.symbol) + '">Tổng quan mã ' + esc(m.row.symbol) + '</a>.</p>';
    return h;
  }

  function dateOf(t) {
    if (!ok(t)) return '';
    const d = new Date((t + 7 * 3600) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  }

  // m: { row, kind, count, colors, groups: [{ label, v }], snow (HTML), val, rec, tech (techSummary), techState, techError,
  //      peers, own, ownState, minority, betaPending }
  function render(m) {
    if (!m || !m.row) return '';
    return '<div class="prf">' + headHtml(m) + '<div class="prf-grid">' +
      card('score', 'Điểm Power Rank', scoreHtml(m)) +
      card('fin', 'Tài chính nhiều năm', finHtml(m)) +
      card('val', 'Định giá', valHtml(m)) +
      card('tech', 'Tín hiệu kỹ thuật', techHtml(m)) +
      card('peers', 'So sánh cùng ngành', peersHtml(m)) +
      card('own', 'Cổ đông và khối ngoại', ownHtml(m)) +
      '</div><p class="prf-foot">Tự tổng hợp từ file FiinPro đang nạp, kết quả chấm điểm và giá VNDirect. Chỉ mang tính tham khảo, không phải khuyến nghị đầu tư.</p></div>';
  }

  VST.prProfile = { peers: peers, ownership: ownership, minority: minority, techSummary: techSummary, recOf: recOf, render: render,
    _: { median: median, finRow: finRow, barsSvg: barsSvg, priceSvg: priceSvg, dateOf: dateOf } };
})();
