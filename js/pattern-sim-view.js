// Tab "Chạy thử" của trang Quét mẫu hình (VST.PatternSimView): chọn luật → gửi cho bộ quét chạy js/pattern-sim.js → vẽ kết quả.
// o: { MK (thị trường VST.markets | null = chứng khoán VN), patterns (mẫu dùng được), presets, ids() mẫu đang tích ở Bộ lọc,
//      ready() đã quét xong chưa, loading() đang quét, days() số ngày nến, loadLong() nạp lại 3 năm, run(cfg) → Promise kết quả, index() → Promise nến chỉ số | null,
//      week() khung tuần?, T(chữ) đổi câu theo khung tuần, open(mã), display(mã), price(mã, giá), date(t), num, pct, tone, unit (giá × KL → tỷ / triệu USD), read, write }
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const EXIT = [['plan', 'Theo hình: cắt lỗ, mục tiêu, hết hạn giữ'], ['trail', 'Cắt lỗ dời theo đỉnh (3 ATR)'], ['time', 'Giữ đủ số phiên rồi bán']];
  const WHY = { target: 'Chạm mục tiêu', stop: 'Cắt lỗ', trail: 'Cắt lỗ dời', time: 'Hết hạn giữ' };

  VST.PatternSimView = function (el, o) {
    const esc = VST.escapeHtml, MK = o.MK, num = o.num, pct = o.pct, tone = o.tone;
    const KEY = 'vst.' + (MK ? MK.id + '-' : '') + 'patterns.sim.v1';
    const ixName = MK ? MK.benchmarkLabel : 'VN-Index';
    const DEF = { src: 'filter', cap: MK ? MK.capital : 1000, maxPos: 8, hold: 20, exit: 'plan', score: 50, liq: MK ? 0 : 10, fee: MK ? { fx: 0.02, cr: 0.1, us: 0.05 }[MK.id] : 0.15, slip: MK ? 0.02 : 0.1, trend: false };
    const s = Object.assign({}, DEF, o.read(KEY) || {});
    let last = null, busy = false, limit = 50;
    const money = (v) => (MK ? num(v, 0) + ' USD' : num(v / 1e6, 1) + ' triệu');
    const up = o.patterns.filter((p) => p.dir > 0);

    const srcs = [['filter', 'Mẫu báo tăng đang tích ở Bộ lọc'], ['auto', 'Tự chọn: mẫu từng hơn thị trường tính tới ngày mua']]
      .concat(o.presets.filter((x) => x.dir > 0).map((x) => ['p:' + x.id, x.label]));
    const srcOk = (v) => srcs.some((x) => x[0] === v) || up.some((p) => 'm:' + p.id === v);
    if (!srcOk(s.src)) s.src = 'filter';

    const opt = (v, l) => '<option value="' + v + '"' + (String(s._ || '') === v ? ' selected' : '') + '>' + esc(l) + '</option>';
    const field = (id, label, min, max, step) => '<label class="form-field"><span>' + label + '</span><input class="input" type="number" inputmode="decimal" data-k="' + id + '" min="' + min + '" max="' + max + '" step="' + step + '"></label>';
    el.innerHTML =
      '<form class="pts-form" novalidate><label class="form-field pts-w2"><span>Mua khi có mẫu</span><select class="input" data-k="src">' + srcs.map((x) => opt(x[0], x[1])).join('') +
        '<optgroup label="Riêng một mẫu">' + up.map((p) => opt('m:' + p.id, p.label)).join('') + '</optgroup></select></label>' +
      '<label class="form-field pts-w2"><span>Cách bán</span><select class="input" data-k="exit">' + EXIT.map((x) => opt(x[0], x[1])).join('') + '</select></label>' +
      field('cap', MK ? 'Vốn (USD)' : 'Vốn (triệu đồng)', MK ? 100 : 10, 1e7, 1) + field('maxPos', 'Tối đa số mã', 1, 30, 1) + field('hold', 'Giữ tối đa (phiên)', 3, 120, 1) +
      field('score', 'Điểm tín hiệu từ', 0, 95, 5) + (MK && MK.id === 'fx' ? '' : field('liq', 'GTGD TB20 từ (' + (MK ? 'triệu USD' : 'tỷ') + ')', 0, 10000, 1)) +
      field('fee', 'Phí mỗi chiều (%)', 0, 2, 0.01) + field('slip', 'Trượt giá mỗi chiều (%)', 0, 3, 0.05) +
      (ixName ? '<label class="ptn-check pts-w2"><input type="checkbox" data-k="trend"><span>Chỉ mua khi ' + esc(ixName) + ' trên MA50</span></label>' : '') +
      '<div class="pts-go"><button type="submit" class="btn btn-primary">Chạy thử</button><button type="button" class="btn btn-sm" data-a="def">Mặc định</button></div></form>' +
      '<div class="pts-out" aria-live="polite"></div>';
    const form = el.querySelector('form'), out = el.querySelector('.pts-out');

    function sync() {
      form.querySelectorAll('label > span, option').forEach((x) => { if (/phiên|tuần/.test(x.textContent)) { if (x.dataset.w === undefined) x.dataset.w = x.textContent; x.textContent = o.T(x.dataset.w); } });
      form.querySelectorAll('[data-k]').forEach((x) => { if (x.type === 'checkbox') x.checked = !!s[x.dataset.k]; else x.value = s[x.dataset.k]; });
    }
    function readForm() {
      form.querySelectorAll('[data-k]').forEach(function (x) {
        const k = x.dataset.k;
        if (x.type === 'checkbox') s[k] = x.checked;
        else if (x.type === 'number') { const v = parseFloat(String(x.value).replace(',', '.')); s[k] = isFinite(v) ? Math.min(+x.max, Math.max(+x.min, v)) : DEF[k]; } else s[k] = x.value;
      });
      s.maxPos = Math.round(s.maxPos); s.hold = Math.round(s.hold);
      sync();
      o.write(KEY, s);
    }
    function ids() {
      if (s.src === 'auto') return up.map((p) => p.id);
      if (s.src === 'filter') { const f = o.ids(); return up.filter((p) => f.has(p.id)).map((p) => p.id); }
      if (s.src.slice(0, 2) === 'm:') return [s.src.slice(2)];
      const x = o.presets.find((q) => 'p:' + q.id === s.src);
      return x ? up.filter((p) => x.ids.indexOf(p.id) >= 0).map((p) => p.id) : [];
    }

    async function go() {
      if (busy) return;
      readForm();
      if (!o.ready()) {
        out.innerHTML = '<p class="ptn-empty">' + (o.loading() ? 'Đang quét cả danh sách. Quét xong trang sẽ tự chạy thử.' : 'Chưa có dữ liệu giá. Bấm "Tải lại" rồi chạy thử.') + '</p>';
        go.wait = o.loading();
        return;
      }
      const list = ids();
      if (!list.length) { out.innerHTML = '<p class="ptn-empty">Bộ lọc đang chọn không có mẫu báo tăng nào. Hãy đổi ô "Mua khi có mẫu".</p>'; return; }
      busy = true; go.wait = false;
      form.querySelector('[type=submit]').disabled = true;
      out.innerHTML = '<p class="ptn-empty">Đang chạy thử…</p>';
      try {
        let ix = null;
        try { ix = await o.index(); } catch (e) { ix = null; }
        const r = await o.run({
          ids: list, adaptive: s.src === 'auto', capital: MK ? s.cap : s.cap * 1e6, unit: MK ? 1 : 1000, lot: MK ? (MK.id === 'us' ? 1 : 0) : 100, maxPos: s.maxPos, hold: s.hold, exit: s.exit,
          fee: s.fee / 100, tax: MK ? 0 : 0.001, slip: s.slip / 100, settle: MK || o.week() ? 1 : 2, minValue: s.liq * o.unit, minScore: s.score, trend: s.trend && !!ix, index: ix, ppy: o.week() ? 52 : MK ? MK.ppy : 250,
        });
        last = { r: r, ix: !!ix };
        limit = 50;
        draw();
      } catch (e) {
        out.innerHTML = '<p class="ptn-empty">Không chạy thử được. Bấm "Tải lại" rồi thử lại.</p>';
      }
      busy = false;
      form.querySelector('[type=submit]').disabled = false;
    }

    // Câu kết luận theo luật cố định: đủ số lệnh, hơn chỉ số, đều ở hai nửa, không dựa vào vài lệnh may.
    function verdict(m, luck) {
      if (m.n < 30) return ['few', 'Mới có ' + m.n + ' lệnh, quá ít để kết luận.'];
      const beat = m.bench == null ? m.total > 0 : m.total > m.bench;
      const both = m.halves.every((h) => (h.bench == null ? h.ret > 0 : h.ret > h.bench));
      if (m.total <= 0) return ['against', 'Bộ luật này lỗ sau phí, thuế và trượt giá. Đừng dùng nguyên như vậy.'];
      if (!beat) return ['none', 'Có lãi nhưng thua việc mua ' + ixName + ' rồi giữ, chưa đáng công theo dõi.'];
      if (!both) return ['weak', m.bench == null ? 'Có lãi tính cả giai đoạn, nhưng một nửa thời gian lại lỗ. Có thể do may.' : 'Hơn ' + ixName + ' tính cả giai đoạn, nhưng thua ở một nửa thời gian. Có thể do may.'];
      if (luck && luck.beat < 0.8) return ['weak', 'Hơn mốc so sánh, nhưng chọn mã ngẫu nhiên vào đúng các ngày đó cũng được ' + num((1 - luck.beat) * 100, 0) + '% số lần bằng hoặc hơn. Chưa chắc nhờ mẫu hình.'];
      if (m.top5 != null && m.top5 > 0.8) return ['weak', m.top5 >= 1 ? 'Hơn mốc so sánh ở cả hai nửa thời gian, nhưng bỏ 5 lệnh tốt nhất đi thì lỗ. Bỏ lỡ vài lệnh là khác hẳn.' : 'Đều ở cả hai nửa thời gian, nhưng 5 lệnh tốt nhất đã làm ra ' + num(m.top5 * 100, 0) + '% tiền lãi. Bỏ lỡ vài lệnh là khác hẳn.'];
      return ['edge', (m.bench == null ? 'Có lãi ở cả hai nửa thời gian.' : 'Hơn ' + ixName + ' ở cả hai nửa thời gian.') + ' Vẫn là quá khứ, nên đánh thử số tiền nhỏ trước.'];
    }

    function draw() {
      const r = last.r, m = r.metrics;
      if (!m) { out.innerHTML = '<p class="ptn-empty">Chưa đủ 60 phiên dữ liệu để chạy thử.</p>'; return; }
      const v = verdict(m, r.luck), k = (lab, val, cls, sub) => '<div><span>' + lab + '</span><b class="' + (cls || '') + '">' + val + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>';
      const p1 = (x) => (x == null ? '–' : pct(x * 100));
      const d0 = r.days[0] * 86400 - 25200, d1 = r.days[r.days.length - 1] * 86400 - 25200;
      const mon = VST.patternSim.monthly(r.days, r.equity, r.metrics.end / (1 + m.total));
      const long = o.days() < 1000;
      out.innerHTML = o.T(
        '<p class="pts-verdict ptn-verdict ' + v[0] + '">' + esc(v[1]) + '</p>' +
        '<div class="pts-kpi">' + k('Lãi / lỗ', p1(m.total), tone(m.total), money(m.end)) + (m.bench == null ? '' : k(esc(ixName) + ' cùng thời gian', p1(m.bench), tone(m.bench), 'sụt sâu nhất ' + num(m.benchDd * 100, 1) + '%')) +
          k('Sụt giảm sâu nhất', '-' + num(m.dd * 100, 1) + '%', 'down') + k('Số lệnh đã đóng', num(m.n, 0), '', m.held == null ? '' : 'giữ TB ' + num(m.held, 1) + ' phiên') +
          k('Tỷ lệ lãi', m.winRate == null ? '–' : num(m.winRate * 100, 0) + '%', '', 'lãi TB ' + p1(m.avgWin) + ', lỗ TB ' + p1(m.avgLoss)) + k('Lãi gộp / lỗ gộp', num(m.pf, 2), m.pf == null ? '' : tone(m.pf - 1), 'trên 1,3 mới có dư địa') +
          k('Nửa đầu / nửa sau', p1(m.halves[0].ret) + ' / ' + p1(m.halves[1].ret), '', m.halves[0].bench == null ? '' : esc(ixName) + ' ' + p1(m.halves[0].bench) + ' / ' + p1(m.halves[1].bench)) + (r.luck ? k('Hơn chọn mã ngẫu nhiên', num(r.luck.beat * 100, 0) + '%', '', 'ngẫu nhiên thường được ' + p1(r.luck.totals[r.luck.totals.length >> 1])) : k('Tiền nằm trong cổ phiếu', num(m.exposure * 100, 0) + '%', '')) + '</div>' +
        (long ? '<p class="ptn-note">Mới thử trên ' + num(r.days.length, 0) + ' phiên (' + o.date(d0) + ' đến ' + o.date(d1) + '). Dài hơn thì đáng tin hơn. <button type="button" class="btn btn-sm" data-a="long">Nạp 3 năm dữ liệu</button></p>' : '') +
        '<div class="pts-chart" tabindex="0" role="img" aria-label="Giá trị danh mục chạy thử so với ' + esc(ixName || 'vốn ban đầu') + '"></div>' +
        '<div class="pts-cols"><div><h3>Nếu đổi luật</h3><table class="board"><thead><tr><th>Cách bán</th>' + (r.variants.some((x) => x.trend) ? '<th>Lọc MA50</th>' : '') + '<th class="num">Lãi / lỗ</th><th class="num">Sụt sâu nhất</th><th class="num">Số lệnh</th></tr></thead><tbody>' +
          r.variants.map((x) => '<tr' + (x.exit === s.exit && x.trend === (s.trend && last.ix) ? ' class="on"' : '') + '><td>' + ({ plan: 'Theo hình', trail: 'Cắt lỗ dời', time: 'Đủ phiên' })[x.exit] + '</td>' + (r.variants.some((y) => y.trend) ? '<td>' + (x.trend ? 'Có' : 'Không') + '</td>' : '') +
            '<td class="num ' + tone(x.total) + '">' + p1(x.total) + '</td><td class="num">' + num(x.dd * 100, 1) + '%</td><td class="num">' + x.n + '</td></tr>').join('') + '</tbody></table>' +
          '<p class="ptn-note">Các dòng lệch nhau quá nhiều nghĩa là kết quả phụ thuộc vào đúng một luật, khó lặp lại.</p></div>' +
        '<div><h3>Mẫu nào làm ra tiền</h3>' + byPattern(r) + '</div></div>' +
        '<h3>Từng tháng</h3><div class="pts-mon">' + mon.map((x) => '<span>' + x.ym.slice(5) + '/' + x.ym.slice(2, 4) + ' <b class="' + tone(x.ret) + '">' + p1(x.ret) + '</b></span>').join('') + '</div>' +
        (r.open.length ? '<h3>Đang nắm ở phiên cuối</h3><div class="pts-scroll"><table class="board"><thead><tr><th>Mã</th><th>Mẫu</th><th>Ngày mua</th><th class="num">Giá mua</th><th class="num">Giá cuối</th><th class="num">Lãi / lỗ</th></tr></thead><tbody>' +
          r.open.map((x) => '<tr data-sym="' + esc(x.s) + '"><td><b>' + esc(o.display(x.s)) + '</b></td><td>' + label(x.id) + '</td><td>' + o.date(x.t0) + '</td><td class="num">' + o.price(x.s, x.buy) + '</td><td class="num">' + o.price(x.s, x.last) + '</td><td class="num ' + tone(x.ret) + '">' + p1(x.ret) + '</td></tr>').join('') + '</tbody></table></div>' : '') +
        '<div class="pts-h"><h3>Lệnh đã đóng</h3><button type="button" class="btn btn-sm" data-a="csv"' + (r.trades.length ? '' : ' disabled') + '>Xuất CSV</button></div><div class="pts-scroll"><table class="board"><thead><tr><th>Mã</th><th>Mẫu</th><th>Mua</th><th>Bán</th><th class="num">Giá mua</th><th class="num">Giá bán</th><th class="num">Lãi / lỗ</th><th>Lý do bán</th></tr></thead><tbody class="pts-trades"></tbody></table></div>' +
        '<button type="button" class="btn ptn-more" data-a="more">Xem thêm</button>' +
        '<details class="pts-how"><summary>Cách chạy thử</summary><p>Thấy mẫu lúc đóng cửa thì mua giá mở cửa phiên sau; mở cửa trần trắng bên bán thì coi như không mua được. ' + (MK ? '' : 'Hàng về T+2 mới bán, phiên sàn trắng bên mua thì chờ phiên sau, mua theo lô 100, trừ thuế bán 0,1%. ') +
          'Một phiên chạm cả cắt lỗ lẫn mục tiêu thì tính là cắt lỗ. Vốn chia đều cho số mã tối đa, thiếu chỗ thì ưu tiên tín hiệu điểm cao (chỉ tính hình dạng, khối lượng, xu hướng). ' +
          '"Hơn chọn mã ngẫu nhiên": chạy lại 20 lượt với cùng ngày mua, cùng luật bán nhưng bốc mã bất kỳ, rồi đếm số lượt thua kết quả thật; dưới 80% thì phần lãi có thể chỉ do thị trường và may. Chế độ "Tự chọn" cứ 20 phiên chọn lại mẫu, chỉ dựa trên các lần đã biết kết quả trước ngày đó. Danh sách mã là các mã đang niêm yết hôm nay, mã đã hủy niêm yết không có mặt nên kết quả đẹp hơn thực tế một chút.' + (MK ? ' Chưa tính ' + esc(MK.carryNote || 'phí qua đêm') + '.' : '') + '</p></details>');
      trades(); chart();
    }

    function label(id) { const p = o.patterns.find((x) => x.id === id); return esc(p ? p.label : id); }

    function byPattern(r) {
      const l = Object.keys(r.byId).map((id) => Object.assign({ id: id }, r.byId[id])).sort((a, b) => b.pnl - a.pnl);
      if (!l.length) return '<p class="ptn-empty">Không có lệnh nào.</p>';
      const show = l.length > 10 ? l.slice(0, 6).concat(l.slice(-4)) : l;
      return '<table class="board"><thead><tr><th>Mẫu</th><th class="num">Lệnh</th><th class="num">Tỷ lệ lãi</th><th class="num">Lãi TB</th><th class="num">Tổng</th></tr></thead><tbody>' +
        show.map((x) => '<tr><td>' + label(x.id) + '</td><td class="num">' + x.n + '</td><td class="num">' + num((x.win / x.n) * 100, 0) + '%</td><td class="num ' + tone(x.sum) + '">' + pct((x.sum / x.n) * 100) + '</td><td class="num ' + tone(x.pnl) + '">' + (x.pnl > 0 ? '+' : '') + money(x.pnl) + '</td></tr>').join('') +
        '</tbody></table>' + (l.length > 10 ? '<p class="ptn-note">Chỉ hiện 6 mẫu tốt nhất và 4 mẫu kém nhất trong ' + l.length + ' mẫu.</p>' : '');
    }

    function trades() {
      const l = last.r.trades.slice().reverse();
      out.querySelector('.pts-trades').innerHTML = o.T(l.slice(0, limit).map((t) => '<tr data-sym="' + esc(t.s) + '"><td><b>' + esc(o.display(t.s)) + '</b></td><td>' + label(t.id) + '</td><td>' + o.date(t.t0) + '</td><td>' + o.date(t.t1) + '</td><td class="num">' + o.price(t.s, t.buy) +
        '</td><td class="num">' + o.price(t.s, t.sell) + '</td><td class="num ' + tone(t.ret) + '">' + pct(t.ret * 100) + '</td><td>' + WHY[t.why] + '</td></tr>').join('')) || '<tr><td colspan="8" class="ptn-empty">Không có lệnh nào khớp luật.</td></tr>';
      out.querySelector('[data-a="more"]').hidden = l.length <= limit;
    }

    // Đường giá trị danh mục và chỉ số, tính % từ đầu; rê chuột / chạm / phím mũi tên đọc số từng ngày.
    function chart() {
      const box = out.querySelector('.pts-chart');
      if (!box) return;
      const r = last.r, N = r.equity.length, W = Math.max(300, Math.round(box.clientWidth || 640)), H = W < 500 ? 210 : 260, L = 6, R = 48, T = 26, B = 20;
      const cap = r.metrics.end / (1 + r.metrics.total), a = r.equity.map((v) => (v / cap - 1) * 100), b = r.bench ? r.bench.map((v) => (v == null ? null : (v / cap - 1) * 100)) : null;
      const all = a.concat(b ? b.filter((v) => v != null) : [], [0]);
      let lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
      const pad = (hi - lo) * 0.06 || 1; lo -= pad; hi += pad;
      const x = (i) => L + ((W - L - R) * i) / (N - 1), y = (v) => T + ((H - T - B) * (hi - v)) / (hi - lo);
      const path = (l) => { let s = '', pen = false; l.forEach((v, i) => { if (v == null) { pen = false; return; } s += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; }); return s; };
      const raw = (hi - lo) / 5, mag = Math.pow(10, Math.floor(Math.log10(raw))), st = [1, 2, 2.5, 5, 10].map((q) => q * mag).find((q) => q >= raw);
      let g = '';
      for (let z = Math.ceil(lo / st); z * st <= hi; z++) { const v = z === 0 ? 0 : z * st; g += '<line class="' + (z === 0 ? 'pts-zero' : 'ptc-grid') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '"/><text class="ptc-ax" x="' + (W - R + 5) + '" y="' + (y(v) + 3.5).toFixed(1) + '">' + num(v, st < 1 || st === 2.5 ? 1 : 0) + '%</text>'; }
      const steps = W < 500 ? 3 : 6;
      for (let q = 0; q <= steps; q++) { const i = Math.round(((N - 1) * q) / steps), t = o.date(r.days[i] * 86400 - 25200); g += '<text class="ptc-ax" text-anchor="' + (q === 0 ? 'start' : q === steps ? 'end' : 'middle') + '" x="' + x(i).toFixed(1) + '" y="' + (H - 5) + '">' + t.slice(3, 5) + '/' + t.slice(8) + '</text>'; }
      box.innerHTML = '<div class="pts-read"></div><svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' + g + (b ? '<path class="pts-ix" d="' + path(b) + '"/>' : '') + '<path class="pts-eq" d="' + path(a) + '"/><line class="pts-cur" y1="' + T + '" y2="' + (H - B) + '" hidden/></svg>';
      const readEl = box.querySelector('.pts-read'), cur = box.querySelector('.pts-cur');
      let at = N - 1;
      const show = function (i, line) {
        at = Math.max(0, Math.min(N - 1, i));
        readEl.innerHTML = '<span>' + o.date(r.days[at] * 86400 - 25200) + '</span><span><i class="pts-k eq"></i>Chạy thử <b class="' + tone(a[at]) + '">' + pct(a[at]) + '</b></span>' + (b ? '<span><i class="pts-k ix"></i>' + esc(ixName) + ' <b class="' + tone(b[at]) + '">' + pct(b[at]) + '</b></span>' : '');
        if (line) { cur.removeAttribute('hidden'); cur.setAttribute('x1', x(at)); cur.setAttribute('x2', x(at)); } else cur.setAttribute('hidden', '');
      };
      show(N - 1, false);
      const move = (e) => { const q = box.getBoundingClientRect(); show(Math.round(((e.clientX - q.left - L) / (W - L - R)) * (N - 1)), true); };
      box.onpointermove = move; box.onpointerdown = move;
      box.onpointerleave = (e) => { if (e.pointerType === 'mouse') show(N - 1, false); };
      box.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1, PageUp: -20, PageDown: 20 }[e.key]; if (d) { e.preventDefault(); show(at + d, true); } };
    }

    function csv() {
      const q = (v) => (/[",]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v), f = (v, d) => (v == null ? '' : String(+v.toFixed(d)));
      const rows = [['Mã', 'Mẫu', 'Ngày mua', 'Ngày bán', 'Giá mua', 'Giá bán', 'Số phiên giữ', 'Lãi lỗ (%)', 'Lãi lỗ (' + (MK ? 'USD' : 'đồng') + ')', 'Lý do bán']]
        .concat(last.r.trades.map((t) => { const p = o.patterns.find((x) => x.id === t.id); return [o.display(t.s), p ? p.label : t.id, o.date(t.t0), o.date(t.t1), f(t.buy, 5), f(t.sell, 5), t.held, f(t.ret * 100, 2), f(t.pnl, 0), WHY[t.why]]; }));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      a.download = 'chay-thu-mau-hinh' + (MK ? '-' + MK.id : '') + '_' + new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) + '.csv';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }

    form.addEventListener('submit', (e) => { e.preventDefault(); go(); });
    el.addEventListener('click', function (e) {
      const b = e.target.closest('[data-a]');
      if (b) {
        const a = b.dataset.a;
        if (a === 'def') { Object.assign(s, DEF); sync(); o.write(KEY, s); } else if (a === 'more') { limit += 100; trades(); } else if (a === 'csv') csv();
        else if (a === 'long') { go.wait = true; out.innerHTML = '<p class="ptn-empty">Đang nạp 3 năm dữ liệu, xong sẽ tự chạy thử lại…</p>'; o.loadLong(); }
        return;
      }
      const t = e.target.closest('[data-sym]');
      if (t) o.open(t.dataset.sym);
    });
    let timer = 0;
    window.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => { if (last && !el.hidden) chart(); }, 150); });
    sync();
    return {
      show: function () { sync(); if (!last && !busy) go(); else if (last && !busy && out.querySelector('.pts-chart')) chart(); },
      loaded: function () { sync(); if (go.wait || (last && !el.hidden)) go(); else last = null; }, // vừa quét xong dữ liệu mới
      reset: function (id) { if (srcOk('m:' + id)) { s.src = 'm:' + id; sync(); o.write(KEY, s); last = null; } },
    };
  };
})(window);
