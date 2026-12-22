// Thẻ "Mẫu hình kỹ thuật" của một mã (VST.PatternCard), dùng ở Tổng quan mã VN (overview.html) và Mỹ (us.html): các mẫu đang có trong 10 phiên gần nhất,
// đồ thị nhỏ có vẽ mẫu, mức tham khảo và kết quả sau những lần trước trên chính mã. Tính trên nến ngày trang đã tải, không gọi thêm dữ liệu.
// patterns.js và pattern-chart.js chỉ được nạp khi mở mã đầu tiên (cùng số ?v= với chính file này) để trang Tổng quan không nặng thêm.
// o: { body, note (chữ nhỏ cạnh tiêu đề), dec(mã, giá) → số chữ số lẻ, display(mã) → tên hiện ra, statKey: khóa localStorage thống kê cả thị trường của trang Quét mẫu hình, scanPage }
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const MARK_KEY = 'vst.pattern.mark.v1', KEEP = 10;

  const own = document.currentScript && document.currentScript.src;
  let parts = null;
  function engine() {
    if (VST.patterns && VST.patternChart) return Promise.resolve();
    return parts || (parts = Promise.all(['patterns.js', 'pattern-chart.js'].map((f) => new Promise(function (ok, no) {
      const s = document.createElement('script');
      s.src = own ? own.replace(/pattern-card\.js/, f) : 'js/' + f;
      s.onload = ok; s.onerror = no;
      document.head.appendChild(s);
    }))).catch(function (e) { parts = null; throw e; }));
  }

  VST.PatternCard = function (o) {
    let P = VST.patterns;
    const esc = VST.escapeHtml, el = o.body;
    let sym = null, cols = null, res = null, hist = null, list = [], cur = 0;
    const num = (v, d) => (v < 0 && v > -0.5 / Math.pow(10, d) ? num(0, d) : v == null || !isFinite(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }));
    const pct = (v) => (v == null || !isFinite(v) ? '–' : (v > 0 ? '+' : '') + num(v * 100, 1) + '%');
    const tone = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : 'ref');
    const price = (v) => num(v, o.dec ? o.dec(sym, v) : 2);
    const date = (t) => { const d = new Date((t + 25200) * 1000), p = (n) => String(n).padStart(2, '0'); return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear(); };
    const say = (kind, msg) => { el.innerHTML = '<p class="state-msg ' + kind + '">' + esc(msg) + '</p>'; if (o.note) o.note.textContent = ''; };
    const shown = () => (o.display ? o.display(sym) : sym);
    function read(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }

    function reset(s) { sym = s; cols = res = hist = null; list = []; cur = 0; el.innerHTML = '<div class="skeleton ov-sk-line"></div><div class="skeleton ov-sk-line"></div>'; if (o.note) o.note.textContent = ''; }

    // bars: nến ngày đã tải của mã. Nến mới trong phiên: gọi lại, giữ mẫu đang xem nếu còn.
    async function setBars(s, bars, opts) {
      if (s !== sym) reset(s);
      try { await engine(); } catch (e) { if (s === sym) say('is-error', 'Chưa nạp được phần nhận mẫu hình. Tải lại trang để thử lại.'); return; }
      if (s !== sym) return; // đã chuyển sang mã khác trong lúc nạp
      P = VST.patterns;
      if (!bars || bars.length < 60) { say('is-empty', bars && bars.length ? 'Cần ít nhất 60 phiên để nhận mẫu hình.' : 'Chưa có dữ liệu giá.'); return; }
      const keep = list[cur] && list[cur].hit.id;
      try {
        cols = P.columns(bars);
        res = P.scan(cols, opts || {});
        hist = P.ownStats(res);
      } catch (e) { say('is-error', 'Không nhận được mẫu hình của mã này.'); return; }
      const stats = o.statKey ? read(o.statKey) : null, by = stats && stats.byId ? stats.byId : {};
      const seen = new Set(); // một mẫu báo nhiều lần trong 10 phiên thì chỉ giữ lần mới nhất
      list = res.events.filter((e) => e.i >= res.n - KEEP).reverse().concat(res.forming).filter(function (e) {
        const k = e.id + (e.forming ? '*' : '');
        return !seen.has(k) && seen.add(k);
      }).map(function (e) {
        const h = P.pack(res, e), c = P.confidence(h, by[h.id]);
        return { hit: h, score: c.score, mk: by[h.id] || null };
      }).sort((a, b) => (a.hit.state === 'stop') - (b.hit.state === 'stop') || b.score - a.score).slice(0, 8);
      cur = Math.max(0, list.findIndex((x) => x.hit.id === keep));
      render();
    }

    function when(h) {
      if (h.forming) return 'đang hình thành, chờ ' + (h.dir > 0 ? 'vượt ' : 'thủng ') + price(h.entry) + ' (còn ' + num(Math.abs(h.dist) * 100, 1) + '%)';
      return 'báo ' + (h.ago ? h.ago + ' phiên trước (' + date(h.t).slice(0, 5) + ')' : 'ở phiên cuối') + (h.state === 'stop' ? ', đã chạm mức hỏng mẫu' : h.state === 'target' ? ', đã chạm mục tiêu' : h.ago ? ', từ đó ' + pct(h.since) : '');
    }

    function render() {
      if (!list.length) { say('is-empty', 'Không có mẫu hình nào trong ' + KEEP + ' phiên gần nhất.'); return; }
      const up = list.filter((x) => x.hit.dir > 0 && x.hit.state !== 'stop').length, dn = list.filter((x) => x.hit.dir < 0 && x.hit.state !== 'stop').length;
      if (o.note) o.note.textContent = [up ? up + ' báo tăng' : '', dn ? dn + ' báo giảm' : ''].filter(Boolean).join(' · ');
      const x = list[cur], h = x.hit, p = P.get(h.id), s = hist.byId[h.id];
      const lv = (lab, v, cls) => '<div>' + lab + '<b class="' + cls + '">' + v + '</b></div>';
      const cell = (q) => '<td class="num">' + (q && q.n ? '<b>' + num(q.up * 100, 0) + '%</b> <small class="' + tone(q.avg) + '">' + pct(q.avg) + '</small>' : '–') + '</td>';
      const row = (lab, get) => '<tr><td>' + lab + '</td>' + P.HORIZONS.map((k) => cell(get(k))).join('') + '</tr>';
      const n = s ? s.h[5].n : 0;
      el.innerHTML = '<div class="ptn-dtabs" role="group" aria-label="Các mẫu hình của mã">' + list.map((q, i) => '<button type="button" class="ptn-tag ' + (q.hit.dir > 0 ? 'up' : 'down') + (q.hit.forming ? ' wait' : '') + (i === cur ? ' on' : '') + '" data-i="' + i + '" aria-pressed="' + (i === cur) + '">' + esc(P.get(q.hit.id).label) + '</button>').join('') + '</div>' +
        '<div class="ptk-grid"><div class="ptk-chart"></div><div class="ptk-side">' +
          '<p class="ptn-desc-p"><b>' + esc(p.label) + '</b>, ' + when(h) + '. ' + esc(p.desc) + '</p>' +
          '<div class="ptn-lv">' + lv(h.forming ? 'Mức chờ' : 'Giá lúc báo', price(h.entry), '') + lv('Mục tiêu', price(h.target), h.dir > 0 ? 'up' : 'down') + lv(h.dir > 0 ? 'Cắt lỗ' : 'Hỏng mẫu', price(h.stop), h.dir > 0 ? 'down' : 'up') + lv('Tin cậy', x.score + '/100', '') + '</div>' +
          '<table class="board ptn-prob"><thead><tr><th>Tỷ lệ tăng, lãi TB</th>' + P.HORIZONS.map((k) => '<th class="num">' + k + ' phiên</th>').join('') + '</tr></thead><tbody>' +
            row('Sau mẫu này', (k) => s && s.h[k]) + row('Ngày bất kỳ', (k) => hist.base[k]) + (x.mk ? row('Cả thị trường, sau mẫu này', (k) => x.mk.h[k]) : '') + '</tbody></table>' +
          '<p class="ptn-desc-p">' + (n ? 'Trên ' + esc(shown()) + ' đếm được ' + n + ' lần từ ' + date(hist.from) + (n < 10 ? ', còn ít nên chỉ để tham khảo.' : '.') : 'Chưa từng thấy mẫu này trên ' + esc(shown()) + ' từ ' + date(hist.from) + '.') + '</p>' +
          '<div class="ptn-acts"><button type="button" class="btn btn-sm" data-a="chart">Xem trên Đồ thị kỹ thuật</button>' + (o.scanPage ? '<button type="button" class="btn btn-sm" data-a="scan">Mã khác có mẫu hình</button>' : '') + '</div>' +
        '</div></div>';
      draw();
    }

    function draw() {
      const box = el.querySelector('.ptk-chart');
      if (!box || !list.length) return;
      const w = Math.max(280, Math.round(box.clientWidth || 520));
      box.innerHTML = VST.patternChart.svg(cols, list[cur].hit, { w: w, h: Math.max(230, Math.min(340, Math.round(w * 0.5))), levels: true, dec: o.dec ? o.dec(sym, list[cur].hit.entry) : 2 });
    }

    el.addEventListener('click', function (e) {
      const t = e.target.closest('[data-i]'), a = e.target.closest('[data-a]');
      if (t) { cur = +t.dataset.i; render(); } else if (a && a.dataset.a === 'chart') {
        try { localStorage.setItem(MARK_KEY, JSON.stringify(P.markOf(sym, list[cur].hit))); } catch (err) { /* bộ nhớ đầy: vẫn mở đồ thị, chỉ không vẽ sẵn mẫu */ }
        VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(sym));
      } else if (a) VST.nav.open(o.scanPage);
    });
    let timer = 0, wide = 0;
    window.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => { const b = el.querySelector('.ptk-chart'); if (b && b.clientWidth && b.clientWidth !== wide) { wide = b.clientWidth; draw(); } }, 160); });
    return { reset: reset, setBars: setBars, list: () => list };
  };
})(window);
