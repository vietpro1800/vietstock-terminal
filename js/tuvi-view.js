// Giao diện tử vi chuyên sâu trong khung Tử vi của trang Khấn mã (temple.html): tab Lá số, Lịch, Tuổi, Ngày giao dịch
// (tab Quẻ mã do js/temple-page.js vẽ). Tính toán ở js/tuvi.js + js/tuvi-pro.js. Lớp CSS tiền tố tv-.
// new VST.TuviView({ esc, symbol(), industryOf(mã), basket(), isTradingDay(ms), onPick(mã) })
//   setBirth(birth | null), setSymbol(mã), show(tab), tab(), refresh().
(function (root) {
  const VST = root.VST = root.VST || {};

  function TuviView(opts) {
    const T = VST.tuvi, P = VST.tuviPro;
    const esc = opts.esc;
    const $ = (id) => document.getElementById(id);
    const p2 = (n) => String(n).padStart(2, '0');
    const PARTNER_KEY = 'vst.temple.tuvi.partner.v1';
    const now = () => P.dayFromMs(Date.now());
    // Ngày sàn nghỉ lễ (VST.marketClock nếu trang có nạp).
    const marketHoliday = (d) => (VST.marketClock && VST.marketClock.holidays ? VST.marketClock.holidays(d.y)[d.y + '-' + p2(d.m) + '-' + p2(d.d)] || '' : '');
    const S = {
      tab: 'que', birth: null, sym: '',
      cal: null, calSel: 0,      // tháng đang xem { y, m } và jd ngày đang chọn
      viewYear: 0,               // năm âm lịch xem lưu niên (0 = năm nay)
      cung: -1,                  // chi cung đang chọn trên lá số
      purpose: '',               // việc đang chọn ngày ở tab Lịch ('' = không lọc)
      partner: loadPartner(),    // ngày sinh người xem tuổi cùng (tab Tuổi), chỉ máy này
      dirty: { chart: true, cal: true, age: true, trade: true, dich: true, bazi: true },
      dichMode: 'sym', dichAt: Date.now(), coins: null,
    };
    const panel = $('tv-panel');
    const tabs = Array.from(document.querySelectorAll('.tv-tabs [role="tab"]'));

    // ---------- Tab, mở rộng ----------
    tabs.forEach(function (b, i) {
      b.addEventListener('click', function () { show(b.id.replace('tv-tab-', '')); });
      b.addEventListener('keydown', function (e) {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        const next = tabs[(i + d + tabs.length) % tabs.length];
        show(next.id.replace('tv-tab-', ''));
        next.focus();
      });
    });
    $('tv-wide').addEventListener('click', function () { setWide(!panel.classList.contains('is-wide')); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && panel.classList.contains('is-wide') && !document.querySelector('.tp-dialog:not([hidden])')) setWide(false);
    });
    function setWide(on) {
      panel.classList.toggle('is-wide', on);
      document.documentElement.classList.toggle('tv-wide-open', on);
      $('tv-wide').setAttribute('aria-pressed', String(on));
      $('tv-wide').title = on ? 'Thu nhỏ khung tử vi' : 'Mở rộng khung tử vi';
    }

    function show(tab) {
      S.tab = tab;
      tabs.forEach(function (b) {
        const on = b.id === 'tv-tab-' + tab;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
      });
      document.querySelectorAll('#tv-panes > .tv-pane').forEach(function (p) { p.hidden = p.id !== 'tv-pane-' + tab; });
      $('tv-panes').scrollTop = 0;
      render(tab);
      if (opts.onTab) opts.onTab(tab);
    }
    function render(tab) {
      if (tab === 'que' || !S.dirty[tab]) return;
      S.dirty[tab] = false;
      const el = $('tv-pane-' + tab);
      if (tab === 'cal') { el.innerHTML = calHtml(); return; }
      if (tab === 'dich') { el.innerHTML = dichHtml(); return; }
      if (!S.birth) { el.innerHTML = askHtml(); return; }
      el.innerHTML = tab === 'chart' ? chartHtml() : tab === 'age' ? ageHtml() : tab === 'bazi' ? baziHtml() : tradeHtml();
    }
    function markDirty(list) { list.forEach((k) => { S.dirty[k] = true; }); render(S.tab); }

    function askHtml() {
      return '<div class="tv-empty"><p>Nhập ngày giờ sinh ở trên để xem mục này. Thông tin chỉ lưu trên máy này.</p></div>';
    }

    // ---------- Lá số ----------
    const POS = { 5: [1, 1], 6: [1, 2], 7: [1, 3], 8: [1, 4], 9: [2, 4], 10: [3, 4], 11: [4, 4], 0: [4, 3], 1: [4, 2], 2: [4, 1], 3: [3, 1], 4: [2, 1] };
    const HOA_CLS = { 'Lộc': 'loc', 'Quyền': 'quyen', 'Khoa': 'khoa', 'Kỵ': 'ky' };
    const hoaTag = (h) => h ? '<i class="tv-hoa ' + HOA_CLS[h] + '">' + esc(h) + '</i>' : '';

    function chartData() {
      return P.chartPro(S.birth, { nowMs: Date.now(), year: S.viewYear || undefined });
    }
    function chartHtml() {
      const cp = chartData();
      if (!cp) return askHtml();
      const it = P.interpret(cp);
      if (S.cung < 0) S.cung = cp.menh;
      const v = cp.view;
      const yearNow = now().lunar.year;
      const tp3 = P.tamPhuong(S.cung);
      const cells = cp.palaces.map(function (p) {
        const pos = POS[p.chi];
        const tags = [];
        if (p.than) tags.push('<i class="tv-tag than">Thân</i>');
        if (p.tuan) tags.push('<i class="tv-tag">Tuần</i>');
        if (p.triet) tags.push('<i class="tv-tag">Triệt</i>');
        if (p.daiNow) tags.push('<i class="tv-tag now">Đại vận</i>');
        if (p.tieuHan) tags.push('<i class="tv-tag now">Tiểu hạn</i>');
        if (p.luuThaiTue) tags.push('<i class="tv-tag tue">Lưu Thái Tuế</i>');
        const luu = p.luuHoa.map((s) => '<span class="tv-luu">L.' + esc(s.hoa) + ' ' + esc(s.name) + '</span>').join('');
        const cls = 'tv-cell tv-pc' + (p.name === 'Mệnh' ? ' menh' : '') + (p.chi === S.cung ? ' sel' : tp3.indexOf(p.chi) >= 0 ? ' tp3' : '') + ' tone-' + it.palaces[p.chi].tone;
        return '<button type="button" class="' + cls + '" data-cung="' + p.chi + '" style="grid-row:' + pos[0] + ';grid-column:' + pos[1] + '" aria-pressed="' + (p.chi === S.cung) + '">' +
          '<header><b>' + esc(p.name) + '</b><span>' + esc(p.can) + ' ' + esc(p.chiName) + '</span></header>' +
          '<span class="tv-mains">' + (p.main.length ? p.main.map((s) => '<span class="tv-star">' + esc(s.name) + hoaTag(s.hoa) + '</span>').join('') : '<span class="tv-minor">vô chính diệu</span>') + '</span>' +
          '<span class="tv-subs">' + p.minor.map((s) => '<span class="' + (s.tone ? 'st-' + s.tone : '') + '">' + esc(s.name) + (s.hoa ? ' (' + esc(s.hoa) + ')' : '') + '</span>').join('') + '</span>' +
          (luu ? '<span class="tv-luus">' + luu + '</span>' : '') +
          (tags.length ? '<span class="tv-tags">' + tags.join('') + '</span>' : '') +
          '<footer><span>' + esc(p.trangSinh) + '</span><b>' + p.daiVan + '</b></footer>' +
          '</button>';
      }).join('');
      const b = cp.birth, l = cp.lunar;
      const center = '<div class="tv-center"><b>' + esc(cp.year.name) + '</b>' +
        '<span>' + p2(b.d) + '/' + p2(b.m) + '/' + b.y + ' · âm ' + p2(l.day) + '/' + p2(l.month) + (l.leap ? ' nhuận' : '') + '</span>' +
        '<span>Giờ ' + esc(cp.hourName) + ' · ' + esc(cp.yinYang) + '</span>' +
        '<span>' + esc(cp.napAm.name) + ' · ' + esc(cp.cuc.name) + '</span>' +
        '<span>Mệnh chủ ' + esc(cp.menhChu) + ' · Thân chủ ' + esc(cp.thanChu) + '</span>' +
        '<span class="tv-vy">Năm xem ' + esc(v.name) + ' (' + v.year + ') · ' + v.tuoi + ' tuổi</span></div>';
      const pi = it.palaces[S.cung];
      const pp = cp.palaces[S.cung];
      const detail = '<div class="tv-card tv-detail"><h3>Cung ' + esc(pi.name) + ' · ' + esc(pp.can) + ' ' + esc(pp.chiName) +
          ' <span class="tv-tone ' + pi.tone + '">' + ({ good: 'sáng', mid: 'trung bình', bad: 'cần giữ gìn' })[pi.tone] + '</span></h3>' +
        '<p class="tv-hint">' + esc(pi.meaning) + '</p>' +
        '<ul class="tv-lines">' + pi.lines.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' +
        '<details class="tv-notes"><summary>Ý nghĩa các sao phụ trong cung</summary><dl class="tv-dl">' + P.starNotes(cp, S.cung).map((x) =>
          '<div><dt class="' + (x.tone ? 'st-' + x.tone : '') + '">' + esc(x.name) + '</dt><dd>' + esc(x.text) + '</dd></div>').join('') + '</dl></details>' +
        '<p class="tv-hint">Tam phương tứ chính: ' + tp3.slice(1).map((z) => esc(cp.palaces[z].name) + ' (' + esc(starsText(cp.palaces[z])) + ')').join('; ') + '.</p>' +
        '<p class="tv-hint">Đại vận ' + pp.daiVan + '–' + (pp.daiVan + 9) + ' tuổi · vòng Tràng Sinh: ' + esc(pp.trangSinh) + ' · Bác Sĩ: ' + esc(pp.bacSi) + ' · Thái Tuế: ' + esc(pp.thaiTue) + '</p></div>';
      const pats = P.patterns(cp);
      const patHtml = '<div class="tv-card"><h3>Cách cục quanh Mệnh</h3>' + (pats.length ? '<ul class="tv-pats">' + pats.map((x) =>
        '<li><span class="tv-tone ' + x.tone + '">' + esc(x.name) + '</span> ' + esc(x.text) + '</li>').join('') + '</ul>' : '<p>Không có cách cục nổi bật, lá số bình hòa.</p>') + '</div>';
      const mo = P.months(cp);
      const curM = v.year === yearNow ? now().lunar.month : 0;
      const moHtml = '<div class="tv-card"><h3>Vận 12 tháng âm lịch năm ' + esc(v.name) + '</h3><div class="tv-months">' + mo.list.map((x) =>
        '<button type="button" class="tv-mo ' + x.tone + (x.month === curM ? ' cur' : '') + '" data-cung="' + x.chi + '" title="' + esc(x.theme) + '">' +
          '<b>Tháng ' + x.month + '</b><i style="--w:' + x.score + '%"></i><span>' + esc(x.cung) + ' · ' + x.score + '</span></button>').join('') + '</div>' +
        '<p class="tv-hint">Tháng Giêng khởi từ cung Đẩu quân, mỗi tháng ứng một cung; bấm để xem cung đó.</p></div>';
      const dvP = v.daiVan >= 0 ? cp.palaces[v.daiVan] : null;
      const thP = cp.palaces[v.tieuHan];
      const luuList = Object.keys(v.luuHoa).map((s) => '<span>' + esc(s) + hoaTag(v.luuHoa[s]) + ' tại ' + esc(cp.palaces[cp.stars[s]].name) + '</span>').join('');
      const year = '<div class="tv-card"><h3>Vận năm ' + esc(v.name) + '</h3>' +
        '<div class="tv-yearnav"><button type="button" class="btn btn-sm" data-vy="-1" aria-label="Năm trước">‹</button>' +
        '<b>' + v.year + ' · ' + v.tuoi + ' tuổi</b><button type="button" class="btn btn-sm" data-vy="1" aria-label="Năm sau">›</button>' +
        (v.year !== yearNow ? '<button type="button" class="tp-linkbtn tv-link" data-vy="0">Năm nay</button>' : '') + '</div>' +
        '<ul class="tv-lines">' +
          (dvP ? '<li>Đại vận ' + dvP.daiVan + '–' + (dvP.daiVan + 9) + ' tuổi ở cung <b>' + esc(dvP.name) + '</b>: ' + esc(starsText(dvP)) + '.</li>' : '<li>Chưa vào đại vận đầu tiên.</li>') +
          '<li>Tiểu hạn năm nay ở cung <b>' + esc(thP.name) + '</b>: ' + esc(starsText(thP)) + '.</li>' +
          '<li>Lưu Thái Tuế ở cung <b>' + esc(cp.palaces[v.chi].name) + '</b>, lưu Lộc Tồn ở cung <b>' + esc(cp.palaces[v.luuLoc].name) + '</b>.</li>' +
        '</ul><div class="tv-chips">' + luuList + '</div>' +
        '<p class="tv-hint">Lưu tứ hóa theo can năm xem (chữ "L." trên lá số).</p></div>';
      const sum = '<div class="tv-card"><h3>Tổng quan lá số</h3><ul class="tv-lines">' +
        '<li>Mệnh ' + esc(cp.napAm.name) + ' (' + esc(cp.napAm.element) + '), ' + esc(cp.cuc.name) + '. Mệnh có ' + esc(cp.menhEmpty ? 'vô chính diệu, mượn ' + cp.menhStars.join(', ') : cp.menhStars.join(', ')) + '.</li>' +
        it.summary.map((x) => '<li>' + esc(x) + '</li>').join('') +
        '<li>Đại vận đi ' + (cp.forward ? 'thuận' : 'nghịch') + ' (' + esc(cp.yinYang) + '), khởi ' + cp.cuc.n + ' tuổi.</li></ul></div>';
      const all = '<details class="tv-card tv-all"><summary>Luận giải đủ 12 cung</summary>' +
        T.CUNG.map(function (name) {
          const z = cp.palaceOf(name);
          const x = it.palaces[z];
          return '<section><h4>' + esc(name) + ' <span class="tv-tone ' + x.tone + '"></span></h4><p class="tv-hint">' + esc(x.meaning) + '</p>' +
            '<ul class="tv-lines">' + x.lines.map((y) => '<li>' + esc(y) + '</li>').join('') + '</ul></section>';
        }).join('') + '</details>';
      return '<div class="tv-chart-tools"><button type="button" class="btn btn-sm" data-print="chart">In / lưu PDF lá số</button></div>' +
        '<div class="tv-chartwrap"><div class="tv-chart tv-chart-pro" aria-label="Lá số 12 cung, bấm một cung để xem luận giải">' + cells + center + '</div>' +
        '<div class="tv-side">' + detail + year + '</div></div>' + patHtml + moHtml + sum + all +
        '<p class="tv-hint">Màu phụ tinh: xanh là cát tinh, đỏ là sát tinh. Số ở góc dưới là tuổi bắt đầu đại vận của cung.</p>';
    }
    function starsText(p) {
      const m = p.main.length ? p.main.map((s) => s.name + (s.hoa ? ' hóa ' + s.hoa : '')).join(', ') : 'vô chính diệu';
      const g = p.minor.filter((s) => s.tone === 'good').length, b = p.minor.filter((s) => s.tone === 'bad').length;
      return m + (g || b ? ', ' + g + ' cát tinh, ' + b + ' sát tinh' : '');
    }

    // ---------- Lịch ----------
    function calHtml() {
      const today = now();
      if (!S.cal) S.cal = { y: today.y, m: today.m };
      if (!S.calSel) S.calSel = today.jd;
      const M = P.month(S.cal.y, S.cal.m);
      const picks = S.purpose ? P.pickDays(S.cal.y, S.cal.m, S.purpose, S.birth) : null;
      const okJd = {};
      if (picks) picks.forEach((x) => { if (x.ok) okJd[x.day.jd] = x; });
      const birthYear = S.birth ? T.chart(S.birth) : null;
      const head = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => '<span class="tv-cal-wd">' + d + '</span>').join('');
      const cells = M.cells.map(function (d) {
        if (!d) return '<span class="tv-cal-pad"></span>';
        const lunar = d.lunar.day === 1 ? d.lunar.day + '/' + d.lunar.month + (d.lunar.leap ? 'N' : '') : d.lunar.day;
        const cls = 'tv-cal-d' + (d.than.good ? ' hd' : '') + (d.jd === today.jd ? ' today' : '') + (d.jd === S.calSel ? ' sel' : '') +
          (d.weekday === 0 || d.weekday === 6 ? ' we' : '') + (d.lunar.day === 1 || d.lunar.day === 15 ? ' moon' : '') +
          (birthYear && d.xung.chi === birthYear.year.chi ? ' xung' : '') + (picks ? (okJd[d.jd] ? ' pick' : ' dim') : '') + (d.fest.length ? ' fest' : '') + (marketHoliday(d) ? ' off' : '');
        const tag = d.fest.length ? d.fest[0] : d.tiet.start ? d.tiet.name : '';
        return '<button type="button" class="' + cls + '" data-jd="' + d.jd + '" aria-pressed="' + (d.jd === S.calSel) + '" aria-label="' +
          d.d + '/' + d.m + ', âm ' + d.lunar.day + '/' + d.lunar.month + ', ' + (d.than.good ? 'hoàng đạo' : 'hắc đạo') + '">' +
          '<b>' + d.d + '</b><small>' + lunar + '</small>' + (tag ? '<em>' + esc(tag) + '</em>' : '') + '</button>';
      }).join('');
      const sel = M.days.find((d) => d.jd === S.calSel) || dayOfJd(S.calSel);
      return '<div class="tv-cal">' +
        '<div class="tv-cal-nav"><button type="button" class="btn btn-sm" data-cal="-1" aria-label="Tháng trước">‹</button>' +
          '<b>Tháng ' + S.cal.m + '/' + S.cal.y + '</b>' +
          '<button type="button" class="btn btn-sm" data-cal="1" aria-label="Tháng sau">›</button>' +
          '<button type="button" class="tp-linkbtn tv-link" data-cal="0">Hôm nay</button></div>' +
        '<div class="tv-purpose" role="group" aria-label="Chọn ngày cho việc"><span>Chọn ngày cho:</span>' +
          P.PURPOSES.map((x) => '<button type="button" data-purpose="' + x.id + '" aria-pressed="' + (S.purpose === x.id) + '"' + (S.purpose === x.id ? ' class="on"' : '') + '>' + esc(x.name) + '</button>').join('') + '</div>' +
        '<div class="tv-cal-grid">' + head + cells + '</div>' +
        (picks ? '<div class="tv-card tv-picks"><h3>Ngày hợp ' + esc(P.PURPOSES.find((x) => x.id === S.purpose).name.toLowerCase()) + ' tháng ' + S.cal.m + '</h3>' +
          (Object.keys(okJd).length ? '<ul class="tv-days">' + Object.keys(okJd).map((k) => okJd[k]).sort((a, b) => a.day.jd - b.day.jd).map((x) =>
            '<li><span class="tv-dd"><b>' + x.day.d + '/' + x.day.m + '</b> ' + esc(x.day.weekdayName) + '</span><span>' + esc(x.day.dayCc.name) + ' · âm ' + x.day.lunar.day + '/' + x.day.lunar.month + ' · ' + esc(x.why.join(', ')) + '</span><b class="num up">' + x.pts + '</b></li>').join('') + '</ul>'
            : '<p>Tháng này không có ngày đủ điều kiện (hoàng đạo, trực hợp việc, không phạm ngày kỵ' + (S.birth ? ', không xung tuổi' : '') + ').</p>') +
          '<p class="tv-hint">Ngày đạt: hoàng đạo, trực hợp với việc, không Tam nương hay Nguyệt kỵ' + (S.birth ? ', không xung tuổi bạn' : '') + '.</p></div>' : '') +
        '<p class="tv-hint"><i class="tv-dot hd"></i> ngày hoàng đạo · <i class="tv-dot moon"></i> mùng 1, rằm · <i class="tv-dot off"></i> sàn nghỉ lễ' +
          (birthYear ? ' · <i class="tv-dot xung"></i> ngày xung tuổi ' + esc(birthYear.year.name) : '') + '</p>' +
        '</div>' + dayHtml(sel, birthYear) + termsHtml(S.cal.y);
    }
    function termsHtml(yy) {
      const list = P.solarTerms(yy);
      const t = now();
      const next = list.find((x) => x.jd >= t.jd);
      return '<details class="tv-card tv-terms"><summary>24 tiết khí năm ' + yy + '</summary><div class="tv-terms-grid">' +
        list.map((x) => '<button type="button" class="tv-term' + (next && x.jd === next.jd ? ' next' : '') + '" data-jd="' + x.jd + '"><b>' + esc(x.name) + '</b><span>' + x.d + '/' + x.m + '</span></button>').join('') +
        '</div><p class="tv-hint">Ngày giao tiết theo giờ Việt Nam. Bấm để xem ngày.</p></details>';
    }
    function dayOfJd(jd) { const x = P.jdToDate(jd); return P.day(x.d, x.m, x.y); }
    function dayHtml(d, c) {
      const L = d.lunar;
      const personal = [];
      if (c) {
        const cl = P.chiLink(d.dayCc.chi, c.year.chi);
        const rel = T.relation(c.napAm.element, d.dayCc.napAm.element);
        personal.push('Chi ngày ' + T.CHI[d.dayCc.chi] + ' với tuổi ' + c.year.name + ': ' + cl.text + '.');
        const lk = P.dayLuck(S.birth, d);
        if (lk) personal.push('Vận ngày (lưu nhật) ở cung ' + lk.cung + ', ' + ({ good: 'thuận', mid: 'bình', bad: 'cần giữ gìn' })[lk.tone] + ': ' + lk.theme.replace(/\.$/, '').toLowerCase() + '. Tháng này lưu nguyệt ở cung ' + lk.monthCung + '.');
        personal.push('Nạp âm ngày ' + d.dayCc.napAm.name + ' ' + ({ 'duoc-sinh': 'sinh cho', hoa: 'cùng hành với', khac: 'bị mệnh bạn khắc', sinh: 'được mệnh bạn sinh', 'bi-khac': 'khắc' })[rel] + ' mệnh ' + c.napAm.element + ' của bạn.');
      }
      let trade = '';
      if (d.weekday === 0 || d.weekday === 6) trade = 'Cuối tuần, không có phiên giao dịch.';
      else if (opts.isTradingDay && !opts.isTradingDay(Date.UTC(d.y, d.m - 1, d.d, 3))) trade = 'Ngày nghỉ lễ' + (marketHoliday(d) ? ' (' + marketHoliday(d) + ')' : '') + ', không có phiên giao dịch.';
      else trade = 'Trực ' + d.truc.name + ': ' + (d.truc.buy >= 2 ? 'hợp mở vị thế mới.' : d.truc.sell >= 2 ? 'hợp chốt lời, cắt lỗ.' : d.truc.buy <= -2 ? 'nên đứng ngoài.' : 'giao dịch bình thường.');
      const hours = d.hours.map((h) => '<span' + (h.good ? ' class="on"' : '') + ' title="' + esc(h.than) + '">' + esc(h.canChi) + ' ' + p2(h.from) + '–' + p2(h.to) + 'h</span>').join('');
      const row = (k, v) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>';
      return '<div class="tv-card tv-day">' +
        '<div class="tv-day-top"><div class="tv-day-big"><b>' + d.d + '</b><span>' + esc(d.weekdayName) + ', ' + p2(d.m) + '/' + d.y + '</span></div>' +
          '<div class="tv-day-lunar"><b>' + L.day + '</b><span>tháng ' + L.month + (L.leap ? ' nhuận' : '') + ' âm lịch</span>' +
          '<span class="tv-tone ' + (d.than.good ? 'good' : 'bad') + '">' + (d.than.good ? 'Hoàng đạo' : 'Hắc đạo') + ' · ' + esc(d.than.name) + '</span></div>' +
          '<div class="tv-ring tv-ring-sm tv-rank-' + (d.score >= 62 ? 'good' : d.score >= 42 ? 'mid' : 'bad') + '" role="img" aria-label="Điểm ngày ' + d.score + '"><b>' + d.score + '<small>điểm</small></b></div></div>' +
        '<dl class="tv-dl">' +
          row('Năm', esc(d.year.name)) + row('Tháng', esc(d.month.name)) + row('Ngày', esc(d.dayCc.name) + ' · ' + esc(d.dayCc.napAm.name)) +
          row('Giờ đầu', esc(d.firstHour)) + row('Tiết khí', esc(d.tiet.name) + (d.tiet.start ? ' (giao tiết hôm nay)' : '')) +
          row('Trực', esc(d.truc.name) + ' · ' + esc(d.truc.text)) +
          row('Sao', esc(d.tu.full) + ' · ' + (d.tu.good ? 'cát' : 'hung')) +
          row('Hỷ thần', esc(d.hyThan)) + row('Tài thần', esc(d.taiThan)) +
          row('Tuổi xung', esc(d.xung.name)) + (d.ky.length ? row('Ngày kỵ', esc(d.ky.join(', '))) : '') +
          (d.fest.length ? row('Lễ, Tết', esc(d.fest.join(', '))) : '') + (marketHoliday(d) ? row('Sàn nghỉ', esc(marketHoliday(d))) : '') +
        '</dl>' +
        '<h4>Giờ trong ngày</h4><div class="tv-hours">' + hours + '</div><p class="tv-hint">Tô vàng là giờ hoàng đạo, rê chuột để xem tên thần.</p>' +
        (d.hours[0].ltp ? '<h4>Giờ xuất hành Lý Thuần Phong</h4><div class="tv-ltp">' + d.hours.map((h) => '<span class="' + (h.ltp.good ? 'on' : '') + '" title="' + esc(h.ltp.text) + '"><b>' + esc(h.name) + '</b> ' + esc(h.ltp.name) + '</span>').join('') + '</div>' +
          '<p class="tv-hint">Đại An, Tốc Hỷ, Tiểu Cát là giờ tốt để ra ngoài, gặp gỡ, khởi việc.</p>' : '') +
        '<h4>Chứng khoán</h4><p>' + esc(trade) + '</p>' +
        (personal.length ? '<h4>Với tuổi bạn</h4><ul class="tv-lines">' + personal.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
        '</div>';
    }

    // ---------- Tuổi ----------
    const COMPASS = [['Tây Bắc', 'Bắc', 'Đông Bắc'], ['Tây', '', 'Đông'], ['Tây Nam', 'Nam', 'Đông Nam']];
    function ageHtml() {
      const a = P.age(S.birth, { nowMs: Date.now() });
      if (!a) return askHtml();
      const v = a.view;
      const chip = (list, cls) => list.map((x) => '<span class="' + cls + '">' + esc(String(x)) + '</span>').join('');
      const dirOf = (name) => a.kua.dirs.find((d) => d.dir === name);
      const compass = '<div class="tv-compass">' + COMPASS.map((row) => row.map(function (name) {
        if (!name) return '<div class="tv-cp-mid"><b>' + esc(a.kua.name) + '</b><span>' + esc(a.kua.group) + '</span></div>';
        const d = dirOf(name);
        return '<div class="tv-cp ' + (d.good ? 'good' : 'bad') + '"><b>' + esc(name) + '</b><span>' + esc(d.name) + '</span><small>' + esc(d.text) + '</small></div>';
      }).join('')).join('') + '</div>';
      const partners = (list) => list.map((p) => '<li><b>' + p.year + '</b> ' + esc(p.name) + ' <span class="tv-hint">' + esc(p.napAm) + ' · ' + esc(p.chi) + '</span></li>').join('');
      const warn = [];
      v.thaiTue.forEach((x) => warn.push(x));
      if (v.tamTai) warn.push('Đang hạn Tam tai (' + v.tamTai + '): cẩn trọng việc lớn, tránh vay mượn.');
      if (v.kimLau) warn.push('Phạm Kim Lâu (tuổi mụ ' + v.tuoi + '): kiêng cưới hỏi, làm nhà theo quan niệm dân gian.');
      return '<div class="tv-card tv-hero2"><div><span class="tp-kicker">Bản mệnh</span><b class="tv-big">' + esc(a.name) + '</b>' +
          '<span>' + esc(a.napAm.name) + ' · hành ' + esc(a.element) + '</span>' +
          (P.NAP_AM_Y[a.napAm.name] ? '<p class="tv-napy">' + esc(P.NAP_AM_Y[a.napAm.name]) + '.</p>' : '') + '</div>' +
          '<div class="tv-el tv-el-' + elCls(a.element) + '">' + esc(a.element) + '</div></div>' +
        '<div class="tv-card"><h3>Màu sắc và con số</h3>' +
          '<p>Hợp: <span class="tv-chips">' + chip(a.colors.good, 'ok') + '</span></p>' +
          '<p>Kỵ: <span class="tv-chips">' + chip(a.colors.bad, 'no') + '</span></p>' +
          '<p>Số hợp: <span class="tv-chips">' + chip(a.numbers.good, 'ok') + '</span> · số kỵ: <span class="tv-chips">' + chip(a.numbers.bad, 'no') + '</span></p>' +
          '<p class="tv-hint">Hành sinh cho mệnh là ' + esc(a.sinhMe) + ', hành khắc mệnh là ' + esc(a.khacMe) + '.</p></div>' +
        '<div class="tv-card"><h3>Cung phi ' + esc(a.kua.name) + ' (hành ' + esc(a.kua.element) + ') · hướng hợp</h3>' + compass +
          '<p class="tv-hint">Bát trạch theo năm sinh âm lịch ' + a.lunarYear + ' và giới tính. Xanh là hướng tốt (kê bàn làm việc, hướng ngồi).</p></div>' +
        '<div class="tv-card"><h3>Quan hệ tuổi ' + esc(T.CHI[a.chart.year.chi]) + '</h3><dl class="tv-dl">' +
          '<div><dt>Tam hợp</dt><dd>' + esc(a.tamHop.join(', ')) + '</dd></div>' +
          '<div><dt>Lục hợp</dt><dd>' + esc(a.lucHop) + '</dd></div>' +
          '<div><dt>Lục xung</dt><dd>' + esc(a.lucXung) + '</dd></div>' +
          '<div><dt>Tứ hành xung</dt><dd>' + esc(a.tuXung.join(', ')) + '</dd></div>' +
          '<div><dt>Lục hại</dt><dd>' + esc(a.lucHai) + '</dd></div></dl></div>' +
        '<div class="tv-card"><h3>Năm ' + esc(v.name) + ' · ' + v.tuoi + ' tuổi mụ</h3>' +
          '<p><span class="tv-tone ' + v.cuuDieu.tone + '">Sao ' + esc(v.cuuDieu.name) + '</span> ' + esc(v.cuuDieu.text) + '</p>' +
          (warn.length ? '<ul class="tv-lines">' + warn.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '<p>Không phạm Thái Tuế, Tam tai hay Kim Lâu.</p>') +
          '<p class="tv-hint">Tam tai của tuổi rơi vào các năm ' + esc(v.tamTaiYears.join(', ')) + '.</p></div>' +
        buildHtml(v.year) +
        yearsHtml(v.year) +
        '<div class="tv-card tv-two"><div><h3>Tuổi hợp làm ăn</h3><ol class="tv-plist">' + partners(a.partners.best) + '</ol></div>' +
          '<div><h3>Tuổi nên dè chừng</h3><ol class="tv-plist">' + partners(a.partners.worst) + '</ol></div>' +
          '<p class="tv-hint tv-span">Xét tam hợp, lục hợp, xung, hại của chi; ngũ hành nạp âm; can hợp, can xung. Trong khoảng 12 năm trước và sau năm sinh.</p></div>' +
        coupleHtml();
    }
    function buildHtml(from) {
      const list = [];
      for (let y = from; y < from + 12; y++) { const b = P.buildYear(S.birth, y); if (b) list.push(b); }
      if (!list.length) return '';
      const cur = list[0];
      const good = list.filter((b) => b.ok).map((b) => b.year);
      return '<div class="tv-card"><h3>Tuổi làm nhà, động thổ</h3>' +
        '<p>Năm ' + cur.year + ' (' + esc(cur.name) + ', ' + cur.tuoi + ' tuổi mụ): ' + (cur.ok ? '<b class="up">không phạm Kim Lâu, Hoang Ốc, Tam tai</b>, hợp làm nhà.' :
          '<b class="down">phạm ' + esc(cur.bad.join(', ')) + '</b>, dân gian thường mượn tuổi người khác để động thổ.') + '</p>' +
        '<p>Hoang Ốc năm nay: <b>' + esc(cur.hoangOc ? cur.hoangOc.name : '—') + '</b>. Các năm đẹp trong 12 năm tới: ' + (good.length ? '<b>' + good.join(', ') + '</b>' : 'không có') + '.</p>' +
        '<p class="tv-hint">Xét theo tuổi mụ: Kim Lâu (chia 9 dư 1, 3, 6, 8), Hoang Ốc (Nhất Cát, Nhì Nghi, Tứ Tấn Tài là tốt), Tam tai. Chọn ngày động thổ ở tab Lịch.</p></div>';
    }
    function yearsHtml(from) {
      const rows = P.years(S.birth, from, 10);
      if (!rows.length) return '';
      return '<div class="tv-card tv-years"><h3>Vận 10 năm tới</h3><div class="tv-tablewrap"><table class="tv-ytable"><thead><tr><th>Năm</th><th>Tuổi</th><th>Tiểu hạn</th><th>Sao hạn</th><th>Lưu ý</th><th>Điểm</th></tr></thead><tbody>' +
        rows.map(function (r) {
          const notes = [];
          if (r.tamTai) notes.push('Tam tai');
          if (r.kimLau) notes.push('Kim Lâu');
          if (r.hoangOc && !r.hoangOc.good) notes.push(r.hoangOc.name);
          r.thaiTue.forEach((t) => notes.push(t));
          return '<tr><td><b>' + r.year + '</b><small>' + esc(r.name) + '</small></td><td class="num">' + r.tuoi + '</td><td>' + esc(r.tieuHan) + '</td>' +
            '<td class="st-' + r.cuuDieu.tone + '">' + esc(r.cuuDieu.name) + '</td><td>' + esc(notes.join(', ') || '—') + '</td>' +
            '<td class="num"><span class="tv-tone ' + r.tone + '">' + r.score + '</span></td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<p class="tv-hint">Điểm gộp tiểu hạn, đại vận, sao hạn Cửu Diệu, Tam tai và Thái Tuế. Năm âm lịch.</p></div>';
    }
    function coupleHtml() {
      const pb = S.partner;
      const form = '<form class="tv-couple-form" data-form="couple" autocomplete="off">' +
        '<label class="form-field"><span>Ngày sinh người kia</span><input class="input" type="date" name="d" min="1900-01-01" max="2100-12-31" value="' + (pb ? pb.date : '') + '" required></label>' +
        '<div class="form-field"><span>Giới tính</span><div class="seg"><button type="button" data-pmale="1"' + (!pb || pb.male ? ' class="active"' : '') + '>Nam</button>' +
        '<button type="button" data-pmale="0"' + (pb && !pb.male ? ' class="active"' : '') + '>Nữ</button></div></div>' +
        '<button type="submit" class="btn btn-primary">Xem tuổi</button></form>';
      let res = '';
      const b2 = pb ? partnerBirth(pb) : null;
      const r = b2 ? P.couple(S.birth, b2) : null;
      if (r) {
        res = '<div class="tv-couple-res"><div class="tv-ring tv-ring-sm tv-rank-' + r.tone + '" role="img" aria-label="Điểm hợp ' + r.score + ' trên 10"><b>' + r.score + '<small>/ 10</small></b></div>' +
          '<div><b class="tv-rank-' + r.tone + '">' + esc(r.verdict) + '</b><p class="tv-hint">' + esc(r.a.year.name) + ' (' + esc(r.a.napAm.name) + ') với ' + esc(r.b.year.name) + ' (' + esc(r.b.napAm.name) + ')</p></div></div>' +
          '<ul class="tv-couple-list">' + r.items.map((x) => '<li><span class="num ' + (x.pts >= 1.5 ? 'up' : x.pts < 1 ? 'down' : 'ref') + '">' + x.pts + '/2</span><span><b>' + esc(x.name) + '.</b> ' + esc(x.text) + '</span></li>').join('') + '</ul>';
      }
      return '<div class="tv-card tv-couple"><h3>Xem tuổi hợp với một người (vợ chồng, cộng sự)</h3>' + form + res +
        '<p class="tv-hint">Năm tuổi tính theo âm lịch nên cần ngày sinh đầy đủ. Lưu trên máy này.</p></div>';
    }
    function partnerBirth(pb) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(pb.date || '');
      if (!m || !T.validDate(+m[1], +m[2], +m[3])) return null;
      return { y: +m[1], m: +m[2], d: +m[3], hour: 0, male: pb.male };
    }
    function loadPartner() {
      try { const v = JSON.parse(localStorage.getItem(PARTNER_KEY)); return v && typeof v.date === 'string' ? { date: v.date, male: v.male !== false } : null; } catch (e) { return null; }
    }
    function savePartner(v) { try { localStorage.setItem(PARTNER_KEY, JSON.stringify(v)); } catch (e) { /* bỏ qua */ } }
    const elCls = (e) => ({ Kim: 'kim', Mộc: 'moc', Thủy: 'thuy', Hỏa: 'hoa', Thổ: 'tho' })[e];

    // ---------- Ngày giao dịch, mã hợp tuổi ----------
    function tradeHtml() {
      const c = T.chart(S.birth);
      if (!c) return askHtml();
      const el = c.napAm.element;
      const sym = S.sym;
      const ind = opts.industryOf(sym);
      const fit = P.symbolFit(el, ind, sym);
      const td = P.tradeDays(S.birth, { nowMs: Date.now(), days: 30, industry: ind, sym: sym, isTradingDay: opts.isTradingDay });
      const dayRow = (x, key) => '<li><span class="tv-dd"><b>' + x.day.d + '/' + x.day.m + '</b> ' + esc(x.day.weekdayName) + '</span>' +
        '<span>' + esc(x.day.dayCc.name) + ' · trực ' + esc(x.day.truc.name) + ' · ' + esc(x.day.than.name) + (x.notes.length ? ' · ' + esc(x.notes.join(', ')) : '') + '</span>' +
        '<b class="num ' + (x[key] > 0 ? 'up' : x[key] < 0 ? 'down' : 'ref') + '">' + (x[key] > 0 ? '+' : '') + x[key] + '</b></li>';
      const basket = opts.basket().filter((s, i, a) => a.indexOf(s) === i).map(function (s) {
        const f = P.symbolFit(el, opts.industryOf(s), s);
        return { sym: s, fit: f };
      }).sort((a, b) => b.fit.score - a.fit.score || (a.sym < b.sym ? -1 : 1));
      const relText = { 'duoc-sinh': fit.element + ' sinh cho mệnh ' + el, hoa: 'cùng hành với mệnh ' + el, khac: 'mệnh ' + el + ' khắc ' + fit.element,
        sinh: 'mệnh ' + el + ' sinh cho ' + fit.element, 'bi-khac': fit.element + ' khắc mệnh ' + el };
      const fi = P.industryFit(el);
      const indChips = (list) => list.length ? list.map((x) => '<span>' + esc(x) + '</span>').join('') : '<span>—</span>';
      return '<div class="tv-card tv-hero2"><div><span class="tp-kicker">Mã đang khấn</span><b class="tv-big">' + esc(sym) + '</b>' +
          '<span>' + esc(ind || 'Chưa rõ ngành') + ' · hành ' + esc(fit.element) + ' · ' + esc(relText[fit.rel]) + '</span></div>' +
          '<div class="tv-ring tv-ring-sm tv-rank-' + (fit.score >= 62 ? 'good' : fit.score >= 42 ? 'mid' : 'bad') + '" role="img" aria-label="Độ hợp ' + fit.score + '"><b>' + fit.score + '<small>hợp tuổi</small></b></div></div>' +
        '<div class="tv-card"><h3>Ngày hợp mua ' + esc(sym) + ' trong 30 ngày tới</h3><ul class="tv-days">' + td.buy.map((x) => dayRow(x, 'buy')).join('') + '</ul></div>' +
        '<div class="tv-card"><h3>Ngày hợp chốt lời, cắt lỗ</h3><ul class="tv-days">' + td.sell.map((x) => dayRow(x, 'sell')).join('') + '</ul></div>' +
        '<div class="tv-card"><h3>Ngày nên đứng ngoài</h3><ul class="tv-days">' + td.avoid.map((x) => dayRow(x, 'buy')).join('') + '</ul>' +
          '<p class="tv-hint">Chấm điểm theo thần hoàng đạo, trực, sao, ngày kỵ, chi ngày với tuổi, nạp âm ngày với mệnh và can ngày với hành của mã. Chỉ tính ngày có phiên.</p></div>' +
        basketTodayHtml(basket.map((x) => x.sym)) +
        '<div class="tv-card"><h3>Rổ mã theo độ hợp mệnh ' + esc(el) + '</h3><div class="tv-basket">' +
          basket.map((x) => '<button type="button" class="tv-bk tone-' + (x.fit.score >= 62 ? 'good' : x.fit.score >= 42 ? 'mid' : 'bad') + (x.sym === sym ? ' on' : '') + '" data-sym="' + esc(x.sym) + '">' +
            '<b>' + esc(x.sym) + '</b><span>' + esc(x.fit.element) + ' · ' + x.fit.score + '</span></button>').join('') + '</div>' +
          '<p class="tv-hint">Bấm mã để vào điện mã đó.</p></div>' +
        '<div class="tv-card"><h3>Ngành theo ngũ hành</h3>' +
          '<p><b class="up">Sinh cho mệnh:</b> <span class="tv-chips">' + indChips(fi.best) + '</span></p>' +
          '<p><b>Cùng hành:</b> <span class="tv-chips">' + indChips(fi.same) + '</span></p>' +
          '<p><b class="down">Khắc mệnh:</b> <span class="tv-chips">' + indChips(fi.avoid) + '</span></p></div>';
    }

    function basketTodayHtml(list) {
      const rows = P.basketToday(S.birth, list.map((s) => ({ sym: s, industry: opts.industryOf(s) })), Date.now()).slice(0, 12);
      const dr = { 'duoc-sinh': 'ngày sinh mã', hoa: 'cùng hành', khac: 'mã khắc ngày', sinh: 'mã sinh ngày', 'bi-khac': 'ngày khắc mã' };
      return '<div class="tv-card"><h3>Quẻ hôm nay cho rổ mã</h3><div class="tv-tablewrap"><table class="tv-ytable"><thead><tr><th>Mã</th><th>Hợp tuổi</th><th>Can ngày</th><th>Quẻ Dịch</th><th>Điểm</th></tr></thead><tbody>' +
        rows.map((r) => '<tr><td><button type="button" class="tv-symbtn" data-sym="' + esc(r.sym) + '">' + esc(r.sym) + '</button><small>' + esc(r.element) + '</small></td>' +
          '<td class="num">' + (r.fit == null ? '—' : r.fit) + '</td><td>' + esc(dr[r.dayRel]) + '</td>' +
          '<td><span class="st-' + r.verdict.tone + '">' + esc(r.hex) + '</span><small>' + esc(r.verdict.title) + '</small></td>' +
          '<td class="num"><span class="tv-tone ' + r.tone + '">' + r.score + '</span></td></tr>').join('') + '</tbody></table></div>' +
        '<p class="tv-hint">Gộp độ hợp tuổi, can ngày với hành của mã và quẻ Mai Hoa theo mã lúc này. Bấm mã để vào điện. Chỉ để vui.</p></div>';
    }

    // ---------- Tứ trụ (Bát tự) ----------
    function baziHtml() {
      const z = P.bazi(S.birth);
      if (!z) return askHtml();
      const cols = z.pillars.map(function (p) {
        return '<div class="tv-bz-col' + (p.label === 'Ngày' ? ' day' : '') + '"><span class="tv-bz-lbl">' + p.label + '</span>' +
          '<span class="tv-bz-god">' + esc(p.god) + '</span>' +
          '<b class="tv-bz-ch tve-' + elCls(p.canEl) + '">' + esc(T.CAN[p.can]) + '</b><b class="tv-bz-ch tve-' + elCls(p.chiEl) + '">' + esc(T.CHI[p.chi]) + '</b>' +
          '<span class="tv-bz-hid">' + p.hidden.map((h) => '<i class="tve-' + elCls(h.el) + '" title="' + esc(h.god) + '">' + esc(h.name) + '</i>').join(' ') + '</span>' +
          '<small>' + esc(p.napAm) + '</small></div>';
      }).join('');
      const maxW = Math.max.apply(null, T.ELEMENTS.map((e) => z.weight[e]));
      const bars = T.ELEMENTS.map((e) => '<div class="tv-bz-bar"><span>' + e + '</span><i class="tve-' + elCls(e) + '" style="--w:' + Math.round(z.weight[e] / maxW * 100) + '%"></i>' +
        '<b>' + z.count[e] + ' chữ · ' + String(z.weight[e]).replace('.', ',') + '</b></div>').join('');
      const gods = {};
      z.pillars.forEach((p) => { if (p.god !== 'Nhật chủ') gods[p.god] = 1; p.hidden.forEach((h) => { gods[h.god] = 1; }); });
      const fi = P.industryFit(z.dung[0]);
      return '<div class="tv-card"><h3>Tứ trụ năm ' + esc(z.pillars[3].name) + ' (năm tiết khí ' + z.solarYear + ')</h3><div class="tv-bz">' + cols + '</div>' +
          '<p class="tv-hint">Thứ tự Giờ, Ngày, Tháng, Năm. Dòng trên mỗi trụ là thập thần so với nhật chủ; chữ nhỏ là can tàng trong chi. Năm đổi ở Lập xuân, tháng đổi theo tiết khí, tính theo cả ngày.</p></div>' +
        '<div class="tv-card"><h3>Ngũ hành trong bát tự</h3><div class="tv-bz-bars">' + bars + '</div>' +
          (z.missing.length ? '<p>Khuyết hành: <b>' + esc(z.missing.join(', ')) + '</b>.</p>' : '<p>Đủ cả năm hành.</p>') +
          '<p class="tv-hint">Số đầu là số chữ trong 8 chữ; số sau tính cả can tàng và nhân đôi chi tháng (lệnh tháng).</p></div>' +
        '<div class="tv-card"><h3>Nhật chủ ' + esc(T.CAN[z.dayCan]) + ' (' + esc(z.dayEl) + ')</h3>' +
          '<p>Phe trợ giúp (cùng hành và hành sinh cho nhật chủ) chiếm <b>' + z.supportRatio + '%</b>: thân <b>' + (z.strong ? 'vượng' : 'nhược') + '</b>.</p>' +
          '<p>Gợi ý hành cần bổ sung (dụng thần, cách tính đơn giản): <span class="tv-chips">' + z.dung.map((e) => '<span class="ok">' + esc(e) + '</span>').join('') + '</span></p>' +
          '<p class="tv-hint">' + (z.strong ? 'Thân vượng nên cần hành mình sinh ra (tiết khí) và hành mình khắc (tài) để cân bằng.' : 'Thân nhược nên cần hành sinh cho mình (ấn) và cùng hành (tỷ) để nâng đỡ.') + '</p>' +
          '<p>Ngành theo dụng thần ' + esc(z.dung[0]) + ': <span class="tv-chips">' + fi.same.slice(0, 8).map((x) => '<span>' + esc(x) + '</span>').join('') + '</span></p></div>' +
        luckHtml(z) +
        '<div class="tv-card"><h3>Thập thần trong lá số</h3><dl class="tv-dl">' + Object.keys(gods).map((g) =>
          '<div><dt>' + esc(g) + '</dt><dd>' + esc(P.THAP_THAN_Y[g]) + '</dd></div>').join('') + '</dl></div>';
    }

    function luckHtml(z) {
      const L = P.baziLuck(S.birth, { nowMs: Date.now() });
      if (!L) return '';
      return '<div class="tv-card"><h3>Đại vận Tứ trụ</h3>' +
        '<p>Khởi vận năm ' + L.start + ' tuổi, đi ' + (L.forward ? 'thuận' : 'nghịch') + ' (' + L.days + ' ngày tới tiết ' + (L.forward ? 'sau' : 'trước') + ', chia 3). ' +
          'Năm ' + L.year.y + ' (' + esc(L.year.name) + ') là năm <b>' + esc(L.year.god) + '</b> với bạn: ' + esc(P.THAP_THAN_Y[L.year.god]) + '.</p>' +
        '<div class="tv-luck">' + L.list.map((x) => '<div class="tv-luck-c' + (x.now ? ' now' : '') + '"><small>' + x.from + '–' + x.to + ' tuổi</small>' +
          '<b class="tve-' + elCls(x.el) + '">' + esc(x.name) + '</b><span>' + esc(x.god) + '</span><small>từ ' + x.year + '</small></div>').join('') + '</div>' +
        '<p class="tv-hint">Ô viền vàng là đại vận đang đi (tính theo tuổi tròn năm dương lịch).</p></div>';
    }

    // ---------- Kinh Dịch (Mai Hoa Dịch số) ----------
    function hexSvg(h, moving) {
      const mvs = Array.isArray(moving) ? moving : [moving];
      const rows = h.lines.map(function (b, i) {
        const y = 4 + (5 - i) * 12;
        const mv = mvs.indexOf(i + 1) >= 0;
        const bar = b ? '<rect x="4" y="' + y + '" width="72" height="7" rx="2"/>'
          : '<rect x="4" y="' + y + '" width="31" height="7" rx="2"/><rect x="45" y="' + y + '" width="31" height="7" rx="2"/>';
        return '<g class="' + (mv ? 'mv' : '') + '">' + bar + (mv ? '<circle cx="86" cy="' + (y + 3.5) + '" r="3.5"/>' : '') + '</g>';
      }).join('');
      return '<svg class="tv-hexsvg" viewBox="0 0 94 78" aria-hidden="true">' + rows + '</svg>';
    }
    function coinHtml() {
      const c = S.coins;
      const bar = '<div class="tv-dich-bar"><div class="seg" role="radiogroup" aria-label="Cách gieo">' +
        '<button type="button" data-dmode="sym" role="radio" aria-checked="false">Theo mã ' + esc(S.sym) + '</button>' +
        '<button type="button" data-dmode="time" role="radio" aria-checked="false">Theo giờ</button>' +
        '<button type="button" data-dmode="coin" role="radio" aria-checked="true" class="active">Ba đồng xu</button></div>' +
        '<button type="button" class="btn btn-sm btn-primary" data-dcoin="1">' + (c ? 'Gieo lại' : 'Gieo 6 lần') + '</button></div>';
      if (!c) return bar + '<div class="tv-empty"><p>Tĩnh tâm nghĩ về điều muốn hỏi (ví dụ có nên mua ' + esc(S.sym) + ' không), rồi bấm Gieo 6 lần.</p></div>';
      const nm = { 6: 'lão âm, động', 7: 'thiếu dương', 8: 'thiếu âm', 9: 'lão dương, động' };
      const card = (label, h, mv) => '<div class="tv-hexcard"><span class="tp-kicker">' + label + '</span>' + hexSvg(h, mv) +
        '<b>' + esc(h.name) + '</b><span class="tv-hint">' + esc(h.full) + ' · quẻ số ' + h.n + '</span><p>' + esc(h.text) + '</p></div>';
      return bar + '<div class="tv-hexrow tv-hexrow-2">' + card('Quẻ chủ', c.main, c.moving) + (c.bien ? card('Quẻ biến', c.bien, []) : '<div class="tv-hexcard"><span class="tp-kicker">Không có hào động</span><p>Quẻ tĩnh: đọc lời quẻ chủ là đủ.</p></div>') + '</div>' +
        '<div class="tv-card"><h3>Sáu lần gieo (từ dưới lên)</h3><ol class="tv-coins-list">' + c.throws.map((t, i) =>
          '<li><span class="tv-coinrow">' + t.map((v) => '<i class="' + (v === 3 ? 'ngua' : 'sap') + '" title="' + (v === 3 ? 'ngửa' : 'sấp') + '"></i>').join('') + '</span> Hào ' + (i + 1) + ': ' + c.sums[i] + ' (' + nm[c.sums[i]] + ')</li>').join('') + '</ol>' +
        '<p class="tv-hint">Ngửa tính 3, sấp tính 2. Hào 6 và 9 là hào động, đổi âm dương để ra quẻ biến. ' + (c.moving.length ? 'Hào động: ' + c.moving.join(', ') + '.' : '') + '</p></div>';
    }
    function secureRand() {
      if (root.crypto && root.crypto.getRandomValues) { const a = new Uint32Array(1); root.crypto.getRandomValues(a); return a[0] / 4294967296; }
      return Math.random();
    }
    function dichHtml() {
      if (S.dichMode === 'coin') return coinHtml();
      const sym = S.sym;
      const extra = S.dichMode === 'sym' ? P.symbolNumber(sym) : 0;
      const r = P.castMaiHoa(S.dichAt, extra);
      const card = (label, h, mv) => '<div class="tv-hexcard"><span class="tp-kicker">' + label + '</span>' + hexSvg(h, mv) +
        '<b>' + esc(h.name) + '</b><span class="tv-hint">' + esc(h.full) + ' · quẻ số ' + h.n + '</span><p>' + esc(h.text) + '</p></div>';
      const tm = new Date(S.dichAt + 7 * 3600000);
      const tri = (n) => P.TRIGRAMS[n];
      const adv = { good: 'Nếu đã có kế hoạch với ' + sym + ', quẻ thuận để hành động; vẫn đặt điểm dừng lỗ.',
        mid: 'Với ' + sym + ', làm vừa sức, giải ngân từng phần, đừng dồn hết vốn.',
        bad: 'Với ' + sym + ', quẻ khuyên chờ thêm, giảm rủi ro, chưa vội mở vị thế mới.' }[r.verdict.tone];
      return '<div class="tv-dich-bar"><div class="seg" role="radiogroup" aria-label="Cách gieo">' +
          '<button type="button" data-dmode="sym" role="radio" aria-checked="' + (S.dichMode === 'sym') + '"' + (S.dichMode === 'sym' ? ' class="active"' : '') + '>Theo mã ' + esc(sym) + '</button>' +
          '<button type="button" data-dmode="time" role="radio" aria-checked="' + (S.dichMode === 'time') + '"' + (S.dichMode === 'time' ? ' class="active"' : '') + '>Theo giờ</button>' +
          '<button type="button" data-dmode="coin" role="radio" aria-checked="false">Ba đồng xu</button></div>' +
          '<button type="button" class="btn btn-sm btn-primary" data-dcast="1">Gieo lại theo giờ hiện tại</button></div>' +
        '<div class="tv-card tv-dich-verdict"><span class="tv-tone ' + r.verdict.tone + '">' + esc(r.verdict.title) + '</span>' +
          '<p>' + esc(r.verdict.text) + '</p><p><b>' + esc(adv) + '</b></p>' +
          '<p class="tv-hint">Thể là quái ' + esc(r.the.name) + ' (' + esc(r.the.element) + '), Dụng là quái ' + esc(r.dung.name) + ' (' + esc(r.dung.element) + '), hào ' + r.moving + ' động.</p></div>' +
        '<div class="tv-hexrow">' + card('Quẻ chủ', r.main, r.moving) + card('Quẻ hỗ', r.hu, 0) + card('Quẻ biến', r.bien, 0) + '</div>' +
        '<div class="tv-card"><h3>Cách gieo</h3><ul class="tv-lines">' +
          '<li>Gieo lúc ' + p2(tm.getUTCHours()) + ':' + p2(tm.getUTCMinutes()) + ' ngày ' + r.day.d + '/' + r.day.m + '/' + r.day.y + ' (âm ' + r.day.lunar.day + '/' + r.day.lunar.month + ' năm ' + esc(r.day.year.name) + ', giờ ' + esc(T.CHI[r.hourChi]) + ').</li>' +
          '<li>Quái trên = (số chi năm ' + (r.day.year.chi + 1) + ' + tháng ' + r.day.lunar.month + ' + ngày ' + r.day.lunar.day + (r.extra ? ' + số mã ' + r.extra : '') + ') = ' + r.sums.a + ', chia 8 dư ra quái ' + esc(tri(r.main.upper).name) + ' (' + esc(tri(r.main.upper).nature) + ').</li>' +
          '<li>Quái dưới = ' + r.sums.a + ' + số giờ ' + (r.hourChi + 1) + ' = ' + r.sums.b + ', chia 8 dư ra quái ' + esc(tri(r.main.lower).name) + ' (' + esc(tri(r.main.lower).nature) + '); chia 6 dư ra hào động ' + r.moving + '.</li>' +
          (r.extra ? '<li>Số mã ' + esc(sym) + ' = tổng thứ tự chữ cái = ' + r.extra + '.</li>' : '') +
          '<li>Quẻ hỗ lấy hào 2–4 và 3–5 của quẻ chủ; quẻ biến đổi hào động.</li></ul>' +
          '<p class="tv-hint">Phép Mai Hoa Dịch số của Thiệu Khang Tiết; lời quẻ tóm tắt tự viết.</p></div>';
    }

    // In lá số: mở tab riêng (Blob URL) chỉ chứa lá số, giao diện sáng, khổ A4, rồi tự in (in từ iframe khung dễ ra file rỗng).
    function printChart() {
      if (!S.birth) return;
      const body = chartHtml().replace('<details class="tv-card tv-all">', '<details class="tv-card tv-all" open>')
        .replace(/<div class="tv-chart-tools">[\s\S]*?<\/div>/, '').replace(/<div class="tv-yearnav">[\s\S]*?<\/div>/, '');
      const b = S.birth;
      const title = 'LaSo_' + b.y + p2(b.m) + p2(b.d);
      const css = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((n) => '<link rel="stylesheet" href="' + esc(n.href) + '">').join('');
      const boot = 'window.addEventListener("load",function(){var f=document.fonts&&document.fonts.ready?document.fonts.ready:Promise.resolve();' +
        'f.then(function(){setTimeout(function(){window.addEventListener("afterprint",function(){window.close();});window.print();},300);});});';
      const html = '<!DOCTYPE html><html lang="vi" data-theme="light" class="tv-print-doc"><head><meta charset="utf-8"><base href="' + esc(document.baseURI) + '">' +
        '<title>' + esc(title) + '</title>' + css + '<style>@page { size: A4; margin: 10mm; }</style></head><body><main class="tv-print">' +
        '<h1>Lá số tử vi</h1>' + body + '<p class="tv-hint">Lập trên ThảoChi Stock. Nội dung tham khảo giải trí.</p></main>' +
        '<script>' + boot + '<\/script></body></html>';
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      const w = window.open(url, '_blank');
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      if (!w && opts.notice) opts.notice('Trình duyệt chặn cửa sổ mới. Hãy cho phép cửa sổ bật lên để in lá số.');
    }

    // ---------- Sự kiện trong các tab ----------
    $('tv-panes').addEventListener('click', function (e) {
      const cung = e.target.closest('[data-cung]');
      if (cung) { S.cung = +cung.dataset.cung; markDirty(['chart']); return; }
      const vy = e.target.closest('[data-vy]');
      if (vy) {
        const base = S.viewYear || now().lunar.year;
        const dlt = +vy.dataset.vy;
        S.viewYear = dlt === 0 ? 0 : base + dlt;
        markDirty(['chart']);
        return;
      }
      const cal = e.target.closest('[data-cal]');
      if (cal) {
        const dlt = +cal.dataset.cal;
        if (dlt === 0) { const t = now(); S.cal = { y: t.y, m: t.m }; S.calSel = t.jd; }
        else {
          let m = S.cal.m + dlt, y = S.cal.y;
          if (m < 1) { m = 12; y--; } else if (m > 12) { m = 1; y++; }
          if (y < 1901 || y > 2099) return;
          S.cal = { y: y, m: m };
        }
        markDirty(['cal']);
        return;
      }
      const go = e.target.closest('[data-tvgo]');
      if (go) { show(go.dataset.tvgo); return; }
      if (e.target.closest('[data-print]')) { printChart(); return; }
      const dm = e.target.closest('[data-dmode]');
      if (dm) { S.dichMode = dm.dataset.dmode; markDirty(['dich']); return; }
      if (e.target.closest('[data-dcast]')) { S.dichAt = Date.now(); markDirty(['dich']); return; }
      if (e.target.closest('[data-dcoin]')) { S.coins = P.castCoins(secureRand); markDirty(['dich']); return; }
      const pu = e.target.closest('[data-purpose]');
      if (pu) { S.purpose = S.purpose === pu.dataset.purpose ? '' : pu.dataset.purpose; markDirty(['cal']); return; }
      const pm = e.target.closest('[data-pmale]');
      if (pm) {
        const form = pm.closest('form');
        form.querySelectorAll('[data-pmale]').forEach((b) => b.classList.toggle('active', b === pm));
        return;
      }
      const jd = e.target.closest('[data-jd]');
      if (jd) {
        S.calSel = +jd.dataset.jd;
        const x = P.jdToDate(S.calSel);
        S.cal = { y: x.y, m: x.m };
        markDirty(['cal']);
        return;
      }
      const bk = e.target.closest('[data-sym]');
      if (bk && opts.onPick) opts.onPick(bk.dataset.sym);
    });

    $('tv-panes').addEventListener('submit', function (e) {
      const form = e.target.closest('[data-form="couple"]');
      if (!form) return;
      e.preventDefault();
      const date = form.querySelector('input[name="d"]').value;
      const male = !!form.querySelector('[data-pmale="1"].active');
      if (!partnerBirth({ date: date, male: male })) return;
      S.partner = { date: date, male: male };
      savePartner(S.partner);
      markDirty(['age']);
    });

    return {
      show: show,
      tab: () => S.tab,
      setBirth: function (b) {
        S.birth = b; S.cung = -1;
        markDirty(['chart', 'cal', 'age', 'trade', 'bazi']);
      },
      setSymbol: function (sym) { S.sym = sym; markDirty(['trade', 'dich']); },
      refresh: function () { markDirty(['chart', 'cal', 'age', 'trade', 'dich', 'bazi']); },
    };
  }

  VST.TuviView = TuviView;
})(typeof window !== 'undefined' ? window : globalThis);
