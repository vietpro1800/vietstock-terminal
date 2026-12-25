// Dịch vụ tử vi trong trang Khấn mã (temple.html, chế độ "Tử vi" của nút #tp-mode): không gắn với mã cổ phiếu.
// Tính toán ở js/tuvi.js, js/tuvi-pro.js, js/tuvi-more.js, js/numerology.js. js/temple-page.js gọi VST.TuviService.start() khi mở chế độ Tử vi lần đầu.
// Ngày giờ sinh dùng chung với khung Tử vi của điện (localStorage vst.temple.tuvi.v1, sổ người xem vst.temple.tuvi.people.v1,
// người thứ hai vst.temple.tuvi.partner.v1); tên riêng vst.tuvi.name.v1; mục đang xem + năm xem vst.tuvi.view.v1. Không gửi đi đâu.
// Mở thẳng: temple.html?tab=tuvi&sec=verdict | chart | reading | luck | life | year | sao | zodiac | calendar | couple | wedding | child | house | bazi | dich | num | west
// (tuvi.html cũ chuyển về đây). Lớp CSS tiền tố tvs- (css/tuvi.css). Kiểm thử khói: node tests/tuvi-service.test.js
VST.TuviService = (function () {
  let started = false;
  const api = { start: start, go: function () {} };
  return api;
  function start() {
  if (started) return;
  started = true;
  const T = VST.tuvi, P = VST.tuviPro, M = VST.tuviMore, N = VST.numerology, W = VST.westZodiac;
  const CHI = T.CHI, CAN = T.CAN;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const mod = (n, m) => ((n % m) + m) % m;
  const p2 = (n) => String(n).padStart(2, '0');
  const ELC = { Kim: 'kim', Mộc: 'moc', Thủy: 'thuy', Hỏa: 'hoa', Thổ: 'tho' }; // lớp màu ngũ hành tve-* (css/style.css)
  const BIRTH_KEY = 'vst.temple.tuvi.v1';
  const PEOPLE_KEY = 'vst.temple.tuvi.people.v1';
  const PARTNER_KEY = 'vst.temple.tuvi.partner.v1';
  const NAME_KEY = 'vst.tuvi.name.v1';
  const VIEW_KEY = 'vst.tuvi.view.v1';

  // need: 'full' cần ngày giờ sinh, 'date' cần ngày sinh, 'year' cần năm sinh + giới tính, '' không cần gì.
  const GROUPS = [
    ['Lá số', [['verdict', 'Kết luận tổng', 'full'], ['chart', 'Lá số tử vi', 'full'], ['reading', 'Luận giải lá số', 'full'], ['luck', 'Đại vận, tiểu hạn', 'full']]],
    ['Theo tuổi', [['life', 'Tử vi trọn đời', 'year'], ['year', 'Tử vi năm', 'year'], ['sao', 'Sao hạn, cúng giải', 'year']]],
    ['Hằng ngày', [['zodiac', '12 con giáp hôm nay', ''], ['calendar', 'Lịch vạn niên, ngày tốt', '']]],
    ['Xem tuổi', [['couple', 'Vợ chồng, làm ăn', 'year'], ['wedding', 'Năm cưới hỏi', 'year'], ['child', 'Năm sinh con', 'year'], ['house', 'Làm nhà, mua nhà', 'year']]],
    ['Khác', [['bazi', 'Tứ trụ (Bát tự)', 'full'], ['dich', 'Gieo quẻ Kinh Dịch', ''], ['num', 'Thần số học', 'date'], ['west', 'Cung hoàng đạo', 'date']]],
  ];
  const SECS = {};
  GROUPS.forEach((g) => g[1].forEach((s) => { SECS[s[0]] = { id: s[0], name: s[1], need: s[2], group: g[0] }; }));
  const SUB = {
    verdict: 'Bài bình giải tổng hợp cả lá số: nhận định chính, từng mặt đời sống có căn cứ cung sao, thời vận và lời khuyên.',
    chart: 'Lá số 12 cung đủ chính tinh, phụ tinh, độ sáng, vòng Tràng Sinh, Tuần, Triệt; bấm một cung để xem luận giải.',
    reading: 'Tổng luận Mệnh, Thân, Cục, cách cục, cung mạnh yếu và 12 cung chi tiết.',
    luck: 'Đại vận 10 năm, tiểu hạn từng năm, vận 12 tháng của năm xem.',
    life: 'Tính cách, sự nghiệp, tình duyên, tuổi hợp, các giai đoạn đời người theo năm sinh.',
    year: 'Sao chiếu mệnh, Thái Tuế, Tam tai, Kim Lâu và vận từng tháng của năm xem.',
    sao: 'Sao Cửu Diệu của bạn, cách cúng giải và bảng sao hạn mọi tuổi trong năm.',
    zodiac: 'Vận ngày của 12 con giáp: công danh, tài lộc, tình cảm, sức khỏe, màu và giờ may mắn.',
    calendar: 'Âm lịch, can chi, hoàng đạo, trực, nhị thập bát tú, giờ tốt; chọn ngày theo việc.',
    couple: 'Chấm điểm hợp tuổi hai người theo nạp âm, địa chi, thiên can, cung phi.',
    wedding: 'Năm nên cưới theo Kim Lâu, Tam tai, Thái Tuế.',
    child: 'Năm sinh con hợp tuổi bố mẹ theo ngũ hành, địa chi, thiên can.',
    house: 'Tuổi làm nhà theo Kim Lâu, Hoang Ốc, Tam tai; hướng nhà theo cung phi.',
    bazi: 'Bốn trụ năm, tháng, ngày, giờ; thập thần, ngũ hành, đại vận.',
    dich: 'Gieo quẻ Mai Hoa theo giờ hoặc ba đồng xu: quẻ chủ, hỗ, biến.',
    num: 'Số chủ đạo, biểu đồ ngày sinh, các chỉ số theo tên và năm cá nhân (Pythagoras).',
    west: 'Cung hoàng đạo phương Tây theo ngày sinh dương lịch.',
  };


  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* bỏ qua */ } };
  const today = P.dayFromMs(Date.now());
  const view = read(VIEW_KEY) || {};
  const q = new URLSearchParams(location.search);
  const state = {
    sec: SECS[q.get('sec')] ? q.get('sec') : SECS[view.sec] ? view.sec : 'chart',
    year: view.year >= 1900 && view.year <= 2100 ? view.year : today.lunar.year,
    me: loadMe(), people: P.people.clean(read(PEOPLE_KEY)), partner: loadPartner(),
    palace: null, cal: { y: today.y, m: today.m, d: today.d, purpose: 'open' }, zd: { y: today.y, m: today.m, d: today.d },
    coupleMode: 'wed', dich: null, keep: false,
  };

  function loadMe() {
    const v = read(BIRTH_KEY);
    const name = String(read(NAME_KEY) || '').slice(0, 40);
    if (!v || typeof v.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.date)) return null;
    return { date: v.date, hour: v.hour >= 0 && v.hour <= 11 ? v.hour | 0 : -1, male: v.male !== false, name: name };
  }
  function loadPartner() {
    const v = read(PARTNER_KEY);
    return v && typeof v.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.date) ? { date: v.date, male: v.male !== false } : null;
  }
  function saveMe() {
    if (!state.me) return;
    // Giờ −1 = không rõ giờ; Khấn mã chỉ dùng bản có giờ sinh (không có thì hỏi lại ở khung Tử vi của Khấn mã).
    write(BIRTH_KEY, { date: state.me.date, hour: state.me.hour >= 0 ? state.me.hour : -1, male: state.me.male });
    write(NAME_KEY, state.me.name || '');
  }
  const ymd = (s) => ({ y: +s.slice(0, 4), m: +s.slice(5, 7), d: +s.slice(8, 10) });
  // Ngày giờ sinh đủ để lập lá số (null nếu thiếu giờ).
  function birth() {
    if (!state.me) return null;
    const x = ymd(state.me.date);
    return state.me.hour >= 0 ? { y: x.y, m: x.m, d: x.d, hour: state.me.hour, male: state.me.male } : null;
  }
  function lunarYearOf(dateStr) { const x = ymd(dateStr); return T.lunar(x.d, x.m, x.y).year; }
  function myYear() { return state.me ? { y: lunarYearOf(state.me.date), male: state.me.male } : null; }
  function saveView() { write(VIEW_KEY, { sec: state.sec, year: state.year }); }

  // ---------- Khung: danh mục, người xem ----------
  function renderNav() {
    $('tvs-nav').innerHTML = GROUPS.map(function (g) {
      return '<div class="tvs-nav-group"><h3>' + g[0] + '</h3>' + g[1].map((s) => '<button type="button" class="tvs-nav-btn' + (s[0] === state.sec ? ' active' : '') +
        '" data-sec="' + s[0] + '"' + (s[0] === state.sec ? ' aria-current="page"' : '') + '>' + s[1] + '</button>').join('') + '</div>';
    }).join('');
  }
  $('tvs-nav').addEventListener('click', function (e) {
    const b = e.target.closest('[data-sec]');
    if (!b) return;
    go(b.dataset.sec);
  });
  function go(sec) {
    state.sec = sec;
    state.palace = null;
    saveView();
    renderNav();
    render();
    $('tvs-body').scrollTop = 0;
  }

  const HOUR_OPTS = '<option value="-1">Không rõ giờ</option>' + T.HOURS.map((h) => '<option value="' + h.id + '">Giờ ' + h.name + ' (' + h.from + '–' + h.to + ' giờ)</option>').join('');
  $('tvs-hour').innerHTML = HOUR_OPTS;
  function setSex(male) {
    $('tvs-sex').querySelectorAll('button').forEach(function (b) {
      const on = (b.dataset.male === '1') === male;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }
  let formMale = state.me ? state.me.male : true;
  $('tvs-sex').addEventListener('click', function (e) {
    const b = e.target.closest('button[data-male]');
    if (!b) return;
    formMale = b.dataset.male === '1';
    setSex(formMale);
  });
  function openForm(on) {
    $('tvs-form').hidden = !on;
    $('tvs-who').hidden = on && !state.me;
    if (on) {
      $('tvs-name').value = state.me ? state.me.name || '' : '';
      $('tvs-date').value = state.me ? state.me.date : '';
      $('tvs-hour').value = String(state.me ? state.me.hour : 6);
      formMale = state.me ? state.me.male : true;
      setSex(formMale);
    }
  }
  $('tvs-edit').addEventListener('click', function () { openForm($('tvs-form').hidden); });
  $('tvs-cancel').addEventListener('click', function () { openForm(false); if (!state.me) render(); });
  $('tvs-form').addEventListener('submit', function (e) {
    e.preventDefault();
    const date = $('tvs-date').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { $('tvs-date').focus(); return; }
    const x = ymd(date);
    if (!T.validDate(x.y, x.m, x.d) || x.y < 1900 || x.y > 2100) { $('tvs-date').focus(); return; }
    state.me = { date: date, hour: +$('tvs-hour').value, male: formMale, name: $('tvs-name').value.trim().slice(0, 40) };
    saveMe();
    openForm(false);
    renderWho();
    render();
  });
  function renderWho() {
    const me = state.me;
    $('tvs-who').hidden = false;
    if (!me) {
      $('tvs-who-text').innerHTML = '<span class="dim">Chưa nhập ngày sinh.</span>';
      $('tvs-edit').textContent = 'Nhập ngày sinh';
    } else {
      const x = ymd(me.date);
      const L = T.lunar(x.d, x.m, x.y);
      const yc = T.yearCanChi(L.year);
      $('tvs-who-text').innerHTML = (me.name ? '<b>' + esc(me.name) + '</b> · ' : '') + (me.male ? 'Nam' : 'Nữ') + ', sinh ' + p2(x.d) + '/' + p2(x.m) + '/' + x.y +
        (me.hour >= 0 ? ', giờ ' + CHI[me.hour] : ', <span class="dim">không rõ giờ</span>') +
        ' <span class="dim">(âm lịch ' + L.day + '/' + L.month + (L.leap ? ' nhuận' : '') + ' năm ' + T.canChiName(yc.can, yc.chi) + ')</span>';
      $('tvs-edit').textContent = 'Sửa';
    }
    // Sổ người xem (dùng chung với Khấn mã; chỉ người có giờ sinh).
    const sel = $('tvs-person');
    const inBook = me && me.hour >= 0 ? P.people.find(state.people, { date: me.date, hour: me.hour, male: me.male }) : null;
    sel.hidden = !state.people.length;
    sel.innerHTML = '<option value="">Sổ người xem…</option>' + state.people.map((p) => '<option value="' + esc(p.id) + '"' + (inBook && inBook.id === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('');
    $('tvs-keep').hidden = !(me && me.hour >= 0) || !!inBook;
    $('tvs-drop').hidden = !inBook;
  }
  $('tvs-person').addEventListener('change', function () {
    const p = state.people.find((x) => x.id === this.value);
    if (!p) return;
    state.me = { date: p.date, hour: p.hour, male: p.male, name: p.name };
    saveMe();
    renderWho();
    render();
  });
  $('tvs-keep').addEventListener('click', function () {
    $('tvs-keep-form').hidden = false;
    $('tvs-keep-name').value = state.me && state.me.name ? state.me.name.slice(0, 30) : '';
    $('tvs-keep-name').focus();
  });
  $('tvs-keep-cancel').addEventListener('click', function () { $('tvs-keep-form').hidden = true; });
  $('tvs-keep-form').addEventListener('submit', function (e) {
    e.preventDefault();
    const name = $('tvs-keep-name').value.trim();
    if (!name || !state.me || state.me.hour < 0) return;
    state.people = P.people.save(state.people, { name: name, date: state.me.date, hour: state.me.hour, male: state.me.male });
    write(PEOPLE_KEY, state.people);
    $('tvs-keep-form').hidden = true;
    renderWho();
  });
  $('tvs-drop').addEventListener('click', function () {
    const me = state.me;
    const p = me && P.people.find(state.people, { date: me.date, hour: me.hour, male: me.male });
    if (!p) return;
    state.people = P.people.remove(state.people, p.id);
    write(PEOPLE_KEY, state.people);
    renderWho();
  });
  $('tvs-print').addEventListener('click', function () { window.print(); });

  // ---------- Mẫu dùng chung ----------
  const TONE_LBL = { good: 'Tốt', mid: 'Trung bình', bad: 'Kém' };
  const tone = (t) => 'tvs-' + (t || 'mid');
  const bar = (score, t) => '<span class="tvs-bar ' + tone(t) + '" role="img" aria-label="' + score + ' điểm"><i style="width:' + Math.max(4, Math.min(100, score)) + '%"></i></span>';
  const chip = (text, t) => '<span class="tvs-chip ' + tone(t) + '">' + text + '</span>';
  const card = (title, body, extra) => '<section class="tvs-card' + (extra ? ' ' + extra : '') + '">' + (title ? '<h3>' + title + '</h3>' : '') + body + '</section>';
  const list = (items) => '<ul class="tvs-list">' + items.map((x) => '<li>' + x + '</li>').join('') + '</ul>';
  const facts = (rows) => '<dl class="tvs-facts">' + rows.filter(Boolean).map((r) => '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>').join('') + '</dl>';
  function yearPicker(min) {
    const ys = [];
    for (let y = Math.max(min || 1900, today.lunar.year - 6); y <= today.lunar.year + 12; y++) ys.push(y);
    if (ys.indexOf(state.year) < 0) ys.push(state.year);
    ys.sort((a, b) => a - b);
    return '<div class="tvs-year"><button type="button" class="tvs-step" data-year="-1" aria-label="Năm trước">‹</button>' +
      '<label class="sr-only" for="tvs-year-sel">Năm xem</label><select id="tvs-year-sel" class="input">' +
      ys.map((y) => { const c = T.yearCanChi(y); return '<option value="' + y + '"' + (y === state.year ? ' selected' : '') + '>Năm ' + y + ' ' + T.canChiName(c.can, c.chi) + '</option>'; }).join('') +
      '</select><button type="button" class="tvs-step" data-year="1" aria-label="Năm sau">›</button></div>';
  }
  function needBox(need) {
    const msg = need === 'full' ? 'Mục này cần ngày sinh và giờ sinh để lập lá số.' : need === 'date' ? 'Mục này cần ngày sinh.' : 'Mục này cần ngày sinh (để biết năm âm lịch) và giới tính.';
    return '<div class="tvs-empty"><p>' + msg + '</p><button type="button" class="btn btn-primary" data-act="open-form">' + (state.me ? 'Bổ sung giờ sinh' : 'Nhập ngày sinh') + '</button></div>';
  }
  const ageLbl = (lunarYear, year) => (year - lunarYear + 1) + ' tuổi';

  // ---------- Hiển thị theo mục ----------
  function render() {
    const s = SECS[state.sec];
    $('tvs-title').textContent = s.name;
    $('tvs-sub').textContent = SUB[s.id] || '';
    const ok = s.need === '' || (s.need === 'full' ? !!birth() : !!state.me);
    let html;
    try { html = ok ? RENDER[s.id]() : needBox(s.need); } catch (err) { html = '<div class="tvs-empty"><p>Không tính được mục này. ' + esc(err.message || '') + '</p></div>'; }
    $('tvs-body').innerHTML = html;
  }

  const RENDER = {
    verdict: renderVerdict, chart: renderChart, reading: renderReading, luck: renderLuck, life: renderLife, year: renderYear, sao: renderSao,
    zodiac: renderZodiac, calendar: renderCalendar, couple: renderCouple, wedding: renderWedding, child: renderChild, house: renderHouse,
    bazi: renderBazi, dich: renderDich, num: renderNum, west: renderWest,
  };

  // Lá số 4×4: Tỵ Ngọ Mùi Thân trên cùng, Thìn / Dậu, Mão / Tuất, Dần Sửu Tý Hợi dưới cùng; giữa là thông tin chung.
  const GRID = { 5: [1, 1], 6: [1, 2], 7: [1, 3], 8: [1, 4], 4: [2, 1], 9: [2, 4], 3: [3, 1], 10: [3, 4], 2: [4, 1], 1: [4, 2], 0: [4, 3], 11: [4, 4] };
  function starHtml(s, main) {
    const b = s.bright ? '<sup class="tvs-br tvs-br-' + (s.bright.k === 'Đ' ? 'D' : s.bright.k) + '" title="' + s.bright.name + '">' + s.bright.k + '</sup>' : '';
    const h = s.hoa ? '<em class="tvs-hoa tvs-hoa-' + (s.hoa === 'Kỵ' ? 'ky' : 'cat') + '" title="Hóa ' + s.hoa + '">' + s.hoa + '</em>' : '';
    return '<span class="' + (main ? 'tvs-main-star' : 'tvs-star ' + (s.tone === 'good' ? 'is-good' : s.tone === 'bad' ? 'is-bad' : '')) + '">' + esc(s.name) + b + h + '</span>';
  }
  function renderChart() {
    const cf = M.chartFull(birth(), { year: state.year });
    const by = cf.lunar.year;
    const cells = cf.palaces.map(function (p) {
      const g = GRID[p.chi];
      const good = p.minor.filter((s) => s.tone === 'good'), bad = p.minor.filter((s) => s.tone === 'bad'), mid = p.minor.filter((s) => !s.tone);
      const marks = [];
      if (p.than) marks.push('<b class="tvs-mk tvs-mk-than">Thân</b>');
      if (p.tuan) marks.push('<b class="tvs-mk">Tuần</b>');
      if (p.triet) marks.push('<b class="tvs-mk">Triệt</b>');
      if (p.tieuHan) marks.push('<b class="tvs-mk tvs-mk-han" title="Tiểu hạn năm ' + state.year + '">Hạn</b>');
      if (p.luuThaiTue) marks.push('<b class="tvs-mk tvs-mk-tue" title="Lưu Thái Tuế năm ' + state.year + '">L.Tuế</b>');
      const luu = p.luuHoa.map((s) => '<span class="tvs-luu">L.' + s.hoa + ' ' + esc(s.name) + '</span>').join('') + (p.luuLoc ? '<span class="tvs-luu">L.Lộc Tồn</span>' : '');
      return '<button type="button" class="tvs-cell' + (p.chi === cf.menh ? ' is-menh' : '') + (p.daiNow ? ' is-dv' : '') + (state.palace === p.chi ? ' is-on' : '') +
        '" style="grid-row:' + g[0] + ';grid-column:' + g[1] + '" data-palace="' + p.chi + '" aria-label="Cung ' + p.name + ' tại ' + p.chiName + '">' +
        '<span class="tvs-cell-top"><span class="tvs-cc">' + p.can + ' ' + p.chiName + '</span><b class="tvs-cung">' + p.name.toUpperCase() + '</b><span class="tvs-dv">' + p.daiVan + '</span></span>' +
        '<span class="tvs-mains">' + (p.main.length ? p.main.map((s) => starHtml(s, true)).join('') : '<span class="tvs-vcd">Vô chính diệu</span>') + '</span>' +
        '<span class="tvs-minors"><span class="tvs-col">' + good.map((s) => starHtml(s)).join('') + mid.map((s) => starHtml(s)).join('') + '</span>' +
        '<span class="tvs-col tvs-col-r">' + bad.map((s) => starHtml(s)).join('') + '</span></span>' +
        (luu ? '<span class="tvs-luus">' + luu + '</span>' : '') +
        '<span class="tvs-cell-foot"><span>' + p.trangSinh + '</span><span>' + p.bacSi + '</span>' + (marks.length ? '<span class="tvs-mks">' + marks.join('') + '</span>' : '') + '</span>' +
        '</button>';
    }).join('');
    const L = cf.lunar, b = cf.birth;
    const center = '<div class="tvs-center" style="grid-row:2 / 4;grid-column:2 / 4">' +
      '<h3>' + (state.me.name ? esc(state.me.name) : 'Lá số tử vi') + '</h3>' +
      facts([
        ['Dương lịch', p2(b.d) + '/' + p2(b.m) + '/' + b.y + ', giờ ' + cf.hourName],
        ['Âm lịch', L.day + '/' + L.month + (L.leap ? ' nhuận' : '') + ' năm ' + cf.year.name],
        ['Âm dương', cf.yinYang + (cf.thuanLy ? ' (thuận lý)' : ' (nghịch lý)')],
        ['Bản mệnh', cf.napAm.name],
        ['Cục', cf.cuc.name],
        ['Mệnh chủ', cf.menhChu], ['Thân chủ', cf.thanChu],
        ['Thân cư', cf.thanCung],
        ['Năm xem', state.year + ' ' + cf.view.name + ', ' + cf.view.tuoi + ' tuổi'],
      ]) + '<p class="tvs-legend">M Miếu · V Vượng · Đ Đắc · B Bình · H Hãm. Số góc phải mỗi cung là tuổi bắt đầu đại vận.</p></div>';
    let detail = '';
    if (state.palace != null) {
      const rd = M.reading(cf);
      const ip = rd.palaces[state.palace];
      const notes = P.starNotes(cf, state.palace);
      detail = card('Cung ' + ip.name + ' tại ' + CHI[ip.chi] + ' ' + chip(TONE_LBL[ip.tone], ip.tone), '<p class="dim">' + ip.meaning + '</p>' + list(ip.lines.map(esc)) +
        (notes.length ? '<h4>Phụ tinh trong cung</h4>' + list(notes.map((n) => '<b>' + esc(n.name) + '</b>: ' + esc(n.text))) : ''), 'tvs-detail');
    }
    return yearPicker(by) + verdictTop(verdictOf(cf)) + '<div class="tvs-chart">' + cells + center + '</div>' +
      (detail || '<p class="tvs-hint">Bấm vào một cung để xem luận giải. Chữ xanh là cát tinh, chữ đỏ là sát tinh; L. là sao lưu của năm xem.</p>');
  }

  // Kết luận tổng (VST.tuviMore.verdict): thẻ đầu trang (gọn) và mục đầy đủ.
  function verdictOf(cf) { return M.verdict(cf, { name: state.me && state.me.name ? state.me.name : '' }); }
  function verdictTop(v, full) {
    return '<section class="tvs-card tvs-verdict ' + tone(v.grade.tone) + '"><h3>Kết luận tổng ' + chip(v.grade.name, v.grade.tone) + '</h3><p class="tvs-verdict-head">' + esc(v.headline) + '</p>' +
      (full ? '' : '<button type="button" class="btn btn-sm" data-goto="verdict">Đọc kết luận đầy đủ</button>') + '</section>';
  }
  function renderVerdict() {
    const cf = M.chartFull(birth(), { year: state.year });
    const v = verdictOf(cf);
    const secs = v.sections.map((x) => card(x.title + ' ' + chip(TONE_LBL[x.tone], x.tone), '<p>' + esc(x.text) + '</p><p class="tvs-basis"><b>Căn cứ:</b> ' + esc(x.basis.join(' · ')) + '</p>')).join('');
    return yearPicker(cf.lunar.year) + verdictTop(v, true) + secs + card('Lời khuyên', list(v.advice.map(esc))) +
      '<p class="tvs-hint">Bài kết luận tổng hợp từ chính lá số: độ sáng sao, tam phương tứ chính, cách cục, Cục, đại vận và tiểu hạn năm xem. Đổi năm xem thì phần thời vận đổi theo. Để tham khảo.</p>';
  }

  function renderReading() {
    const cf = M.chartFull(birth(), { year: state.year });
    const rd = M.reading(cf);
    const pats = rd.patterns.length ? list(rd.patterns.map((p) => chip(p.name, p.tone === 'bad' ? 'bad' : p.tone === 'good' ? 'good' : 'mid') + ' ' + esc(p.text))) : '<p class="dim">Không có cách cục đặc biệt quanh cung Mệnh.</p>';
    const pal = rd.palaces.slice().sort((a, b) => mod(a.chi - cf.menh, 12) - mod(b.chi - cf.menh, 12)).map(function (ip) {
      return '<details class="tvs-acc"' + (ip.chi === cf.menh ? ' open' : '') + '><summary><b>' + ip.name + '</b> <span class="dim">' + CHI[ip.chi] + '</span>' + chip(TONE_LBL[ip.tone], ip.tone) + '</summary>' +
        '<p class="dim">' + ip.meaning + '</p>' + list(ip.lines.map(esc)) + '</details>';
    }).join('');
    return verdictTop(M.verdict(cf, { reading: rd, name: state.me && state.me.name ? state.me.name : '' })) + card('Tổng luận', list(rd.overview.concat(rd.summary).map(esc))) +
      card('Cách cục', pats) +
      '<div class="tvs-two">' + card('Cung mạnh', list(rd.strong.map((x) => '<b>' + x.name + '</b> <span class="dim">(' + CHI[x.chi] + ')</span>'))) +
      card('Cung cần lưu ý', list(rd.weak.map((x) => '<b>' + x.name + '</b> <span class="dim">(' + CHI[x.chi] + ')</span>'))) + '</div>' +
      card('Đại vận nổi bật', list([
        'Thuận nhất: ' + rd.best.from + '–' + rd.best.to + ' tuổi (từ năm ' + rd.best.year + '), đại vận ở cung ' + rd.best.cung + ': ' + rd.best.theme + '.',
        'Cần cẩn trọng: ' + rd.worst.from + '–' + rd.worst.to + ' tuổi (từ năm ' + rd.worst.year + '), đại vận ở cung ' + rd.worst.cung + ': ' + rd.worst.theme + '.',
      ])) +
      card('12 cung', pal);
  }

  function renderLuck() {
    const b = birth();
    const cf = M.chartFull(b, { year: state.year });
    const rd = M.reading(cf);
    const dv = '<table class="tvs-table"><thead><tr><th>Tuổi</th><th>Từ năm</th><th>Cung</th><th>Vận</th><th></th></tr></thead><tbody>' +
      rd.daiVan.filter((d) => d.from <= 95).map((d) => '<tr' + (d.now ? ' class="is-now"' : '') + '><td class="num">' + d.from + '–' + d.to + '</td><td class="num">' + d.year + '</td><td><b>' + d.cung + '</b> <span class="dim">' + CHI[d.chi] + '</span></td><td>' + d.theme + '</td><td>' + chip(TONE_LBL[d.tone], d.tone) + '</td></tr>').join('') + '</tbody></table>';
    const ys = P.years(b, state.year, 10);
    const yt = '<table class="tvs-table"><thead><tr><th>Năm</th><th>Tuổi</th><th>Tiểu hạn</th><th>Sao</th><th>Lưu ý</th><th>Điểm</th></tr></thead><tbody>' +
      ys.map((r) => '<tr><td class="num">' + r.year + ' <span class="dim">' + r.name + '</span></td><td class="num">' + r.tuoi + '</td><td>' + r.tieuHan + '</td><td>' + chip(r.cuuDieu.name, r.cuuDieu.tone) + '</td><td>' +
        [r.tamTai ? 'Tam tai ' + r.tamTai : '', r.kimLau ? 'Kim Lâu' : ''].concat(r.thaiTue).filter(Boolean).join(', ') + '</td><td>' + bar(r.score, r.tone) + '</td></tr>').join('') + '</tbody></table>';
    const mo = P.months(M.baseOf(cf));
    const mt = '<div class="tvs-months">' + mo.list.map((m) => '<div class="tvs-month ' + tone(m.tone) + '"><b>Tháng ' + m.month + '</b><span class="dim">' + m.canChi + '</span>' + bar(m.score, m.tone) + '<small>Cung ' + m.cung + '</small></div>').join('') + '</div>';
    return yearPicker(cf.lunar.year) + card('Đại vận 10 năm', dv) + card('Vận 10 năm từ ' + state.year, yt) + card('Vận 12 tháng âm lịch năm ' + state.year + ' ' + cf.view.name, mt +
      '<p class="tvs-hint">Tháng tính theo Đẩu quân: cung của tháng Giêng đếm từ lưu Thái Tuế.</p>');
  }

  function renderLife() {
    const my = myYear();
    const lt = M.lifetime(my.y, my.male, { year: state.year });
    const kua = lt.kua;
    const dirs = kua.dirs.map((d) => '<span class="tvs-dir ' + (d.good ? 'tvs-good' : 'tvs-bad') + '" title="' + esc(d.text) + '"><b>' + d.dir + '</b> ' + d.name + '</span>').join('');
    const stage = lt.stages.map((s) => '<div class="tvs-stage ' + tone(s.tone) + '"><b>' + s.name + '</b>' + bar(s.score, s.tone) + '<span>' + s.text + '</span>' +
      (s.good.length ? '<small>Tuổi đẹp: ' + s.good.join(', ') + '</small>' : '') + '</div>').join('');
    const nxt = '<table class="tvs-table"><thead><tr><th>Năm</th><th>Tuổi</th><th>Sao</th><th>Lưu ý</th><th>Điểm</th></tr></thead><tbody>' +
      lt.next.map((r) => '<tr><td class="num">' + r.year + ' <span class="dim">' + r.name + '</span></td><td class="num">' + r.tuoi + '</td><td>' + chip(r.sao, r.saoTone) + '</td><td>' +
        [r.tamTai ? 'Tam tai ' + r.tamTai : ''].concat(r.thaiTue.map((t) => t.name), r.kimLau ? ['Kim Lâu'] : []).filter(Boolean).join(', ') + '</td><td>' + bar(r.score, r.tone) + '</td></tr>').join('') + '</tbody></table>';
    return card('Tuổi ' + lt.name + ' (' + my.y + '), ' + (lt.male ? 'nam' : 'nữ') + ' mạng', facts([
      ['Con giáp', lt.animal + ' (' + CHI[lt.chi] + ')'], ['Bản mệnh', lt.napAm.name + ' (hành ' + lt.element + ')'],
      ['Cung phi', kua.name + ', hành ' + kua.element + ', ' + kua.group], ['Màu hợp', lt.colors.good.join(', ')], ['Màu kỵ', lt.colors.bad.join(', ')],
      ['Số hợp', lt.numbers.good.join(', ')],
    ]) + '<p>' + esc(lt.napAmText) + '</p>') +
      card('Tính cách', list(lt.traits.map(esc))) +
      '<div class="tvs-two">' + card('Sự nghiệp', '<p>' + esc(lt.work) + '</p>') + card('Tiền bạc', '<p>' + esc(lt.money) + '</p>') +
      card('Tình duyên, gia đạo', '<p>' + esc(lt.love) + '</p>') + card('Sức khỏe', '<p>' + esc(lt.health) + '</p>') + '</div>' +
      card('Tuổi hợp, tuổi kỵ', facts([
        ['Tam hợp', lt.tamHop.join(', ')], ['Lục hợp', lt.lucHop], ['Lục xung', lt.lucXung], ['Lục hại', lt.lucHai], ['Tứ hành xung', lt.tuXung.join(', ')],
        ['Hợp làm ăn', lt.partners.best.slice(0, 5).map((p) => p.year + ' ' + p.name).join(', ')],
        ['Hợp kết hôn', lt.spouse.best.slice(0, 5).map((p) => p.year + ' ' + p.name + ' (' + p.score + '/10)').join(', ')],
        ['Nên cân nhắc', lt.spouse.worst.map((p) => p.year + ' ' + p.name).join(', ')],
      ])) +
      card('Hướng theo cung phi ' + kua.name, '<div class="tvs-dirs">' + dirs + '</div><p class="tvs-hint">Xanh là 4 hướng tốt (Sinh khí, Thiên y, Diên niên, Phục vị), đỏ là 4 hướng xấu. Rê chuột hoặc chạm để xem nghĩa.</p>') +
      card('Các giai đoạn đời người', '<div class="tvs-stages">' + stage + '</div><p class="tvs-hint">Điểm từng năm theo sao Cửu Diệu, Thái Tuế, Tam tai, nạp âm năm so với mệnh; so với mức trung bình của chính tuổi này.</p>') +
      card('12 năm tới', nxt) +
      card('Những năm vất vả (18–80 tuổi)', '<p>' + lt.hard.map((h) => '<span class="tvs-pill" title="' + esc(h.why.join(', ')) + '">' + h.year + ' · ' + h.tuoi + 't</span>').join('') + '</p>');
  }

  function renderYear() {
    const b = birth();
    const my = myYear();
    if (state.year < my.y) state.year = today.lunar.year;
    const r = M.yearReport(b || my, state.year);
    const areas = '<div class="tvs-areas">' + r.areas.map((a) => '<div class="tvs-area ' + tone(a.tone) + '"><b>' + a.name + '</b>' + bar(a.score, a.tone) + '<span>' + a.text + '</span></div>').join('') + '</div>';
    const tt = r.thaiTue.length ? list(r.thaiTue.map((t) => '<b>' + t.name + '</b>: ' + t.text)) : '<p>Không phạm Thái Tuế.</p>';
    const mo = '<div class="tvs-months">' + r.months.map((m) => '<div class="tvs-month ' + tone(m.tone) + '"><b>Tháng ' + m.month + '</b><span class="dim">' + m.canChi + '</span>' + bar(m.score, m.tone) +
      (m.cung ? '<small>Cung ' + m.cung + '</small>' : m.theme ? '<small>' + m.theme + '</small>' : '') + '</div>').join('') + '</div>';
    const c = r.cung;
    return yearPicker(my.y) +
      card('Năm ' + state.year + ' ' + r.name + ': ' + (r.male ? 'nam' : 'nữ') + ' ' + r.tuoi + ' tuổi ' + chip(TONE_LBL[r.tone] + ' · ' + r.score + ' điểm', r.tone), areas +
        (r.full ? '' : '<p class="tvs-hint">Đang xem theo năm sinh. Thêm giờ sinh để tính cả tiểu hạn và sao lưu trên lá số.</p>')) +
      '<div class="tvs-two">' +
      card('Sao chiếu mệnh: ' + r.sao + ' ' + chip(TONE_LBL[r.saoTone], r.saoTone), '<p>' + esc(r.saoText) + '</p><p class="dim">Cúng giải ngày ' + c.day + ' âm lịch hằng tháng, ' + c.hour + ', ' + c.candles + ' ngọn nến, hướng ' + c.dir + '.</p>') +
      card('Thái Tuế', tt) +
      card('Hạn khác', list([
        r.tamTai ? '<b>Tam tai</b> (' + r.tamTai + '): việc lớn nên cân nhắc, giữ sức khỏe và tiền bạc.' : 'Không phạm Tam tai.',
        r.kimLau ? '<b>' + r.kimLauName + '</b>: kiêng cưới hỏi, làm nhà theo quan niệm dân gian.' : 'Không phạm Kim Lâu.',
        r.hoangOc ? 'Hoang Ốc: <b>' + r.hoangOc.name + '</b>' + (r.hoangOc.good ? ' (tốt cho làm nhà).' : ' (kiêng làm nhà).') : '',
      ].filter(Boolean))) +
      card('Ngũ hành năm', list(r.notes.map(esc).concat(['Năm ' + r.name + ' nạp âm ' + r.napAmYear.name + '.']))) + '</div>' +
      (r.tieuHan ? card('Tiểu hạn ở cung ' + r.tieuHan.cung + ' ' + chip(TONE_LBL[r.tieuHan.tone], r.tieuHan.tone), list(r.tieuHan.lines.map(esc))) : '') +
      card('Vận 12 tháng âm lịch', mo);
  }

  function renderSao() {
    const my = myYear();
    const tuoi = state.year - my.y + 1;
    const sao = M.saoOf(tuoi, my.male);
    const si = M.SAO_INFO[sao], c = M.CUNG_SAO[sao];
    const all = Object.keys(M.CUNG_SAO).map((k) => { const x = M.CUNG_SAO[k], y = M.SAO_INFO[k]; return '<tr' + (k === sao ? ' class="is-now"' : '') + '><td>' + chip(k, y.tone) + '</td><td class="num">' + x.day + '</td><td>' + x.hour + '</td><td class="num">' + x.candles + '</td><td>' + x.dir + '</td><td>' + x.color + '</td></tr>'; }).join('');
    const rows = [];
    for (let y = state.year - 80; y <= state.year - 1; y++) {
      const t = state.year - y + 1, cc = T.yearCanChi(y);
      rows.push('<tr' + (y === my.y ? ' class="is-now"' : '') + '><td class="num">' + y + '</td><td>' + T.canChiName(cc.can, cc.chi) + '</td><td class="num">' + t + '</td><td>' + M.saoOf(t, true) + '</td><td>' + M.saoOf(t, false) + '</td></tr>');
    }
    return yearPicker(my.y) +
      card('Năm ' + state.year + ', ' + (my.male ? 'nam' : 'nữ') + ' ' + tuoi + ' tuổi: sao ' + sao + ' ' + chip(TONE_LBL[si.tone], si.tone), '<p>' + esc(si.text) + '</p>' + facts([
        ['Ngày cúng', 'mùng ' + c.day + ' âm lịch hằng tháng (nhiều nhà cúng tháng Giêng)'], ['Giờ', c.hour], ['Số nến', c.candles + ' ngọn'], ['Hướng', c.dir], ['Bài vị', 'giấy màu ' + c.color],
        ['Chữ trên bài vị', c.title],
      ]) + '<p class="tvs-hint">Theo bảng phổ biến; mỗi vùng, mỗi nhà có thể khác. Lễ vật tùy tâm: hương, hoa, quả, nước, trầu cau.</p>') +
      card('Bảng cúng 9 sao', '<table class="tvs-table"><thead><tr><th>Sao</th><th>Ngày</th><th>Giờ</th><th>Nến</th><th>Hướng</th><th>Bài vị</th></tr></thead><tbody>' + all + '</tbody></table>') +
      card('Sao hạn mọi tuổi năm ' + state.year, '<div class="tvs-scroll"><table class="tvs-table fit-sticky"><thead><tr><th>Năm sinh</th><th>Tuổi</th><th>Tuổi mụ</th><th>Nam</th><th>Nữ</th></tr></thead><tbody>' + rows.reverse().join('') + '</tbody></table></div>');
  }

  function renderZodiac() {
    const z = M.zodiacDay(state.zd.d, state.zd.m, state.zd.y);
    const d = z.day;
    const mine = state.me ? T.yearCanChi(lunarYearOf(state.me.date)).chi : -1;
    const cards = z.list.slice().sort((a, b) => (a.chi === mine ? -1 : b.chi === mine ? 1 : 0)).map(function (x) {
      return '<section class="tvs-zcard ' + tone(x.tone) + (x.chi === mine ? ' is-mine' : '') + '"><header><b>Tuổi ' + x.name + '</b> <span class="dim">' + x.animal + '</span>' + chip(x.score + ' điểm', x.tone) + '</header>' +
        x.areas.map((a) => '<p><span class="tvs-zlbl">' + a.name + '</span>' + bar(a.score, a.tone) + '<span class="tvs-ztxt">' + a.text + '</span></p>').join('') +
        (x.note ? '<p class="tvs-znote">' + x.note + '</p>' : '') +
        '<footer>Màu: <b>' + x.color + '</b> · Số: <b>' + x.number + '</b> · Giờ tốt: ' + x.hours.join(', ') + ' · Quý nhân: ' + x.noble.join(', ') + '</footer></section>';
    }).join('');
    return '<div class="tvs-dayform"><label class="form-field"><span>Ngày xem</span><input id="tvs-zdate" class="input" type="date" value="' + d.y + '-' + p2(d.m) + '-' + p2(d.d) + '"></label>' +
      '<button type="button" class="btn btn-sm" data-zd="-1">Hôm trước</button><button type="button" class="btn btn-sm" data-zd="0">Hôm nay</button><button type="button" class="btn btn-sm" data-zd="1">Hôm sau</button></div>' +
      card(d.weekdayName + ' ' + p2(d.d) + '/' + p2(d.m) + '/' + d.y + ' · âm lịch ' + d.lunar.day + '/' + d.lunar.month + (d.lunar.leap ? ' nhuận' : ''),
        '<p>Ngày ' + d.dayCc.name + ', tháng ' + d.month.name + ', năm ' + d.year.name + '. ' + (d.than.good ? 'Hoàng đạo' : 'Hắc đạo') + ' (' + d.than.name + '), trực ' + d.truc.name + ', sao ' + d.tu.name + '. Xung tuổi ' + d.xung.name + '.</p>') +
      '<div class="tvs-zgrid">' + cards + '</div>';
  }

  function dayDetail(d) {
    const hrs = d.hours.map((h) => '<span class="tvs-hr' + (h.good ? ' is-good' : '') + '" title="' + h.than + (h.ltp ? ', ' + h.ltp.name + ': ' + h.ltp.text : '') + '"><b>' + h.name + '</b> ' + h.from + '–' + h.to + 'h</span>').join('');
    return facts([
      ['Âm lịch', d.lunar.day + '/' + d.lunar.month + (d.lunar.leap ? ' nhuận' : '') + ' năm ' + d.year.name],
      ['Can chi', 'ngày ' + d.dayCc.name + ' (' + d.dayCc.napAm.name + '), tháng ' + d.month.name],
      ['Ngày', (d.than.good ? 'Hoàng đạo ' : 'Hắc đạo ') + d.than.name + ', trực ' + d.truc.name + ', sao ' + d.tu.full],
      ['Tiết khí', d.tiet.name + (d.tiet.start ? ' (bắt đầu hôm nay)' : '')],
      ['Hướng tốt', 'Hỷ thần ' + d.hyThan + ', Tài thần ' + d.taiThan],
      ['Tuổi xung', d.xung.name],
      d.ky.length ? ['Ngày kỵ', d.ky.join(', ')] : null,
      d.fest.length ? ['Lễ, Tết', d.fest.join(', ')] : null,
    ]) + '<div class="tvs-hours">' + hrs + '</div>';
  }
  function renderCalendar() {
    const c = state.cal;
    const mo = P.month(c.y, c.m);
    const purposes = P.PURPOSES.filter((p) => p.id !== 'trade');
    if (!purposes.some((p) => p.id === c.purpose)) c.purpose = purposes[0].id;
    const picks = P.pickDays(c.y, c.m, c.purpose, birth());
    const okDays = {};
    picks.forEach((x) => { if (x.ok) okDays[x.day.d] = x; });
    const head = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((w) => '<th>' + w + '</th>').join('');
    let cellsHtml = '';
    mo.cells.forEach(function (d, i) {
      if (i % 7 === 0) cellsHtml += '<tr>';
      cellsHtml += d ? '<td><button type="button" class="tvs-day' + (d.than.good ? ' is-hd' : '') + (okDays[d.d] ? ' is-pick' : '') + (d.d === c.d ? ' is-on' : '') + (d.y === today.y && d.m === today.m && d.d === today.d ? ' is-today' : '') +
        '" data-day="' + d.d + '"><b>' + d.d + '</b><small>' + (d.lunar.day === 1 ? d.lunar.day + '/' + d.lunar.month : d.lunar.day) + '</small>' + (d.fest.length ? '<i title="' + esc(d.fest.join(', ')) + '"></i>' : '') + '</button></td>' : '<td></td>';
      if (i % 7 === 6) cellsHtml += '</tr>';
    });
    const sel = mo.days[c.d - 1] || mo.days[0];
    const good = picks.filter((x) => x.ok).map((x) => '<span class="tvs-pill">' + x.day.d + '/' + x.day.m + ' <span class="dim">' + x.why.join(', ') + '</span></span>').join('');
    return '<div class="tvs-calbar"><button type="button" class="tvs-step" data-mon="-1" aria-label="Tháng trước">‹</button><b>Tháng ' + c.m + '/' + c.y + '</b><button type="button" class="tvs-step" data-mon="1" aria-label="Tháng sau">›</button>' +
      '<button type="button" class="btn btn-sm" data-mon="0">Tháng này</button>' +
      '<label class="tvs-purpose">Chọn ngày cho <select id="tvs-purpose" class="input">' + purposes.map((p) => '<option value="' + p.id + '"' + (p.id === c.purpose ? ' selected' : '') + '>' + p.name + '</option>').join('') + '</select></label></div>' +
      '<div class="tvs-cal-wrap"><table class="tvs-cal"><thead><tr>' + head + '</tr></thead><tbody>' + cellsHtml + '</tbody></table>' +
      card(sel.weekdayName + ' ' + p2(sel.d) + '/' + p2(sel.m) + '/' + sel.y, dayDetail(sel), 'tvs-dayinfo') + '</div>' +
      card('Ngày tốt cho việc ' + purposes.find((p) => p.id === c.purpose).name.toLowerCase(), good ? '<p>' + good + '</p>' : '<p class="dim">Tháng này không có ngày hội đủ điều kiện.</p>') +
      '<p class="tvs-hint">Ô viền vàng là ngày hoàng đạo, ô tô xanh là ngày hợp việc đã chọn' + (birth() ? ' (đã bỏ ngày xung tuổi của bạn)' : '') + '. Số nhỏ là ngày âm lịch.</p>';
  }

  function partnerForm(label) {
    const pr = state.partner;
    return '<form id="tvs-pform" class="tvs-pform" autocomplete="off"><b>' + label + '</b>' +
      '<label class="form-field"><span>Ngày sinh (dương lịch)</span><input id="tvs-pdate" class="input" type="date" min="1900-01-01" max="2100-12-31" value="' + (pr ? pr.date : '') + '" required></label>' +
      '<div class="form-field"><span>Giới tính</span><div class="seg" id="tvs-psex">' +
      '<button type="button" data-male="1" class="' + (pr ? (pr.male ? 'active' : '') : (state.me && !state.me.male ? 'active' : '')) + '">Nam</button>' +
      '<button type="button" data-male="0" class="' + (pr ? (!pr.male ? 'active' : '') : (!state.me || state.me.male ? 'active' : '')) + '">Nữ</button></div></div>' +
      '<button type="submit" class="btn btn-primary btn-sm">Xem</button></form>';
  }
  function partnerYear() { return state.partner ? { y: lunarYearOf(state.partner.date), male: state.partner.male } : null; }
  function renderCouple() {
    const my = myYear(), pr = partnerYear();
    const seg = '<div class="seg tvs-mode" role="radiogroup" aria-label="Kiểu xem"><button type="button" data-mode="wed" class="' + (state.coupleMode === 'wed' ? 'active' : '') + '">Vợ chồng</button><button type="button" data-mode="biz" class="' + (state.coupleMode === 'biz' ? 'active' : '') + '">Làm ăn</button></div>';
    let res = '<p class="dim">Nhập ngày sinh người kia để xem.</p>';
    if (pr) {
      const c = M.couplePts(my.y, my.male, pr.y, pr.male);
      const a = T.yearCanChi(my.y), b = T.yearCanChi(pr.y);
      if (state.coupleMode === 'wed') {
        res = card(T.canChiName(a.can, a.chi) + ' (' + my.y + ') và ' + T.canChiName(b.can, b.chi) + ' (' + pr.y + '): ' + c.verdict + ' ' + chip(c.score + '/10', c.tone),
          '<table class="tvs-table"><tbody>' + c.items.map((x) => '<tr><td><b>' + x.name + '</b></td><td>' + esc(x.text) + '</td><td class="num">' + x.pts + '/2</td></tr>').join('') + '</tbody></table>');
      } else {
        const pp = P.pair(a.can, a.chi, b.can, b.chi);
        const sc = Math.max(0, Math.min(10, Math.round((pp.pts + 6) * 10 / 12 * 10) / 10));
        const t = sc >= 6.5 ? 'good' : sc >= 4.5 ? 'mid' : 'bad';
        const REL = { 'duoc-sinh': 'được người kia sinh, có lợi cho bạn', sinh: 'bạn sinh cho người kia, bạn hay phải bỏ công', hoa: 'cùng hành, dễ đồng lòng', khac: 'bạn khắc người kia, bạn nắm thế chủ động', 'bi-khac': 'người kia khắc bạn, nên rõ ràng quyền lợi' };
        res = card('Hợp tác làm ăn: ' + (sc >= 6.5 ? 'Hợp' : sc >= 4.5 ? 'Tạm được' : 'Kém hợp') + ' ' + chip(sc + '/10', t), list([
          'Địa chi ' + CHI[a.chi] + ' và ' + CHI[b.chi] + ': ' + pp.chi.text + '.',
          'Ngũ hành bản mệnh: ' + REL[pp.elRel] + '.',
          (mod(a.can - b.can, 10) === 5 ? 'Thiên can hợp: dễ thống nhất ý kiến.' : 'Thiên can ' + CAN[a.can] + ' và ' + CAN[b.can] + ': bình thường.'),
          sc >= 6.5 ? 'Nên hợp tác, phân vai rõ ràng để phát huy thế mạnh của nhau.' : sc >= 4.5 ? 'Có thể hợp tác nếu thỏa thuận minh bạch từ đầu.' : 'Nếu hợp tác, nên có hợp đồng chặt chẽ và người thứ ba làm cầu nối.',
        ]));
      }
    }
    return seg + partnerForm('Người kia') + res;
  }

  function renderWedding() {
    const my = myYear(), pr = partnerYear();
    const from = today.lunar.year;
    const tbl = (who, y, male) => card('Năm cưới cho ' + who + ' (' + (male ? 'nam' : 'nữ') + ', sinh năm âm ' + y + ')', '<table class="tvs-table"><thead><tr><th>Năm</th><th>Tuổi</th><th>Đánh giá</th></tr></thead><tbody>' +
      M.marriageYears(y, male, from, 10).map((r) => '<tr><td class="num">' + r.year + ' <span class="dim">' + r.name + '</span></td><td class="num">' + r.tuoi + '</td><td>' + chip(r.ok ? 'Nên cưới' : 'Nên tránh', r.ok ? 'good' : 'bad') + ' ' + esc(r.text) + '</td></tr>').join('') + '</tbody></table>');
    return tbl('bạn', my.y, my.male) + (pr ? tbl('người kia', pr.y, pr.male) : '') + partnerForm('Thêm người kia') +
      '<p class="tvs-hint">Theo quan niệm dân gian: Kim Lâu tính theo tuổi mụ của cô dâu; cả hai người tránh năm Tam tai và năm xung, trực Thái Tuế. Nhiều gia đình chỉ xem Kim Lâu của cô dâu.</p>';
  }

  function renderChild() {
    const my = myYear(), pr = partnerYear();
    if (!pr) return partnerForm('Ngày sinh của ' + (my.male ? 'mẹ' : 'bố')) + '<p class="dim">Nhập ngày sinh người còn lại để xem năm sinh con hợp tuổi cả bố và mẹ.</p>';
    const f = my.male ? my.y : pr.y, m = my.male ? pr.y : my.y;
    const rows = M.childYears(f, m, today.lunar.year, 10);
    return card('Bố sinh năm âm ' + f + ', mẹ sinh năm âm ' + m, '<table class="tvs-table"><thead><tr><th>Năm sinh con</th><th>Mệnh con</th><th>Điểm</th><th>Chi tiết</th></tr></thead><tbody>' +
      rows.map((r) => '<tr><td class="num">' + r.year + ' <span class="dim">' + r.name + '</span></td><td>' + r.napAm + '</td><td>' + chip(r.verdict + ' ' + r.score + '/10', r.tone) + '</td><td class="tvs-small">' +
        r.items.map((x) => esc(x.name + ': ' + x.text)).join('; ') + '</td></tr>').join('') + '</tbody></table>') + partnerForm('Đổi người còn lại') +
      '<p class="tvs-hint">Năm âm lịch: con sinh trước Tết Nguyên đán thuộc năm âm trước.</p>';
  }

  function renderHouse() {
    const my = myYear();
    const b = M.midBirth(my.y, my.male);
    const rows = [];
    for (let y = today.lunar.year; y < today.lunar.year + 12; y++) { const r = P.buildYear(b, y); if (r && r.tuoi >= 18) rows.push(r); }
    const a = P.age(b);
    return card('Tuổi làm nhà của người ' + (my.male ? 'nam' : 'nữ') + ' sinh năm âm ' + my.y, '<table class="tvs-table"><thead><tr><th>Năm</th><th>Tuổi mụ</th><th>Kim Lâu</th><th>Hoang Ốc</th><th>Tam tai</th><th>Kết luận</th></tr></thead><tbody>' +
      rows.map((r) => '<tr><td class="num">' + r.year + ' <span class="dim">' + r.name + '</span></td><td class="num">' + r.tuoi + '</td><td>' + (r.kimLau ? 'Phạm' : 'Không') + '</td><td>' + (r.hoangOc ? r.hoangOc.name : '') + '</td><td>' + (r.tamTai || 'Không') + '</td><td>' +
        chip(r.ok ? 'Làm được' : 'Nên mượn tuổi', r.ok ? 'good' : 'bad') + '</td></tr>').join('') + '</tbody></table>' +
      '<p class="tvs-hint">Năm không hợp, dân gian thường mượn tuổi người khác (hợp tuổi, không phạm hạn) đứng ra làm lễ động thổ.</p>') +
      card('Hướng nhà hợp cung ' + a.kua.name + ' (' + a.kua.group + ')', '<div class="tvs-dirs">' + a.kua.dirs.map((d) => '<span class="tvs-dir ' + (d.good ? 'tvs-good' : 'tvs-bad') + '"><b>' + d.dir + '</b> ' + d.name + '<small>' + esc(d.text) + '</small></span>').join('') + '</div>');
  }

  function renderBazi() {
    const b = birth();
    const z = P.bazi(b), lk = P.baziLuck(b);
    const cols = z.pillars.map((p) => '<div class="tvs-pillar"><small>' + p.label + '</small><b class="tve-' + ELC[p.canEl] + '">' + CAN[p.can] + '</b><b class="tve-' + ELC[p.chiEl] + '">' + CHI[p.chi] + '</b>' +
      '<span class="tvs-god">' + p.god + '</span><span class="dim">' + p.napAm + '</span><span class="tvs-hidden">' + p.hidden.map((h) => '<i class="tve-' + ELC[h.el] + '">' + h.name + '</i>').join(' ') + '</span></div>').join('');
    const els = T.ELEMENTS.map((e) => '<div class="tvs-el"><b class="tve-' + ELC[e] + '">' + e + '</b>' + bar(Math.round(z.weight[e] / 12 * 100), z.dung.indexOf(e) >= 0 ? 'good' : 'mid') + '<span class="num">' + z.weight[e] + '</span></div>').join('');
    const luck = '<table class="tvs-table"><thead><tr><th>Tuổi</th><th>Năm</th><th>Đại vận</th><th>Thập thần</th></tr></thead><tbody>' + lk.list.map((x) => '<tr' + (x.now ? ' class="is-now"' : '') + '><td class="num">' + x.from + '–' + x.to + '</td><td class="num">' + x.year + '</td><td>' + x.name + '</td><td>' + x.god + ' <span class="dim">' + (P.THAP_THAN_Y[x.god] || '') + '</span></td></tr>').join('') + '</tbody></table>';
    return card('Bốn trụ', '<div class="tvs-pillars">' + cols + '</div>' + facts([
      ['Nhật chủ', CAN[z.dayCan] + ' (' + z.dayEl + ')'], ['Thân', (z.strong ? 'vượng' : 'nhược') + ' (phe trợ giúp ' + z.supportRatio + '%)'], ['Dụng thần gợi ý', z.dung.join(', ')],
      z.missing.length ? ['Khuyết hành', z.missing.join(', ')] : null,
    ])) + card('Ngũ hành trong bát tự', '<div class="tvs-els">' + els + '</div><p class="tvs-hint">Tính cả can tàng trong chi, chi tháng nhân đôi. Hành xanh là dụng thần gợi ý.</p>') +
      card('Đại vận Tứ trụ (khởi vận ' + lk.start + ' tuổi, đi ' + (lk.forward ? 'thuận' : 'nghịch') + ')', luck) +
      card('Ý nghĩa thập thần', list(Object.keys(P.THAP_THAN_Y).map((k) => '<b>' + k + '</b>: ' + P.THAP_THAN_Y[k])));
  }

  function hexHtml(h, moving) {
    const lines = h.lines.map((v, i) => '<i class="tvs-yao' + (v ? ' is-yang' : '') + (moving && moving.indexOf(i + 1) >= 0 ? ' is-move' : '') + '"></i>').reverse().join('');
    return '<div class="tvs-hex"><div class="tvs-yaos" aria-hidden="true">' + lines + '</div><div><b>' + h.n + '. ' + esc(h.full) + '</b><p>' + esc(h.text) + '</p></div></div>';
  }
  function renderDich() {
    const d = state.dich;
    let out = '<div class="tvs-dichbar"><label class="form-field"><span>Việc muốn hỏi (không bắt buộc)</span><input id="tvs-ask" class="input" maxlength="80" placeholder="Ví dụ: việc đổi chỗ làm" value="' + esc(d && d.ask || '') + '"></label>' +
      '<button type="button" class="btn btn-primary" data-dich="mai">Gieo theo giờ (Mai Hoa)</button><button type="button" class="btn" data-dich="coin">Gieo 3 đồng xu</button></div>';
    if (!d) return out + '<p class="tvs-hint">Tĩnh tâm, nghĩ rõ việc muốn hỏi rồi gieo. Mỗi việc chỉ nên gieo một lần.</p>';
    if (d.kind === 'mai') {
      const r = d.r;
      out += card('Quẻ chủ', hexHtml(r.main, [r.moving]) + '<p>Hào động: hào ' + r.moving + '. Thể quái ' + r.the.name + ' (' + r.the.element + '), Dụng quái ' + r.dung.name + ' (' + r.dung.element + ').</p>' +
        '<p>' + chip(r.verdict.title, r.verdict.tone) + ' ' + esc(r.verdict.text) + '</p>') +
        '<div class="tvs-two">' + card('Quẻ hỗ (diễn biến)', hexHtml(r.hu)) + card('Quẻ biến (kết quả)', hexHtml(r.bien)) + '</div>';
    } else {
      const r = d.r;
      out += card('Quẻ chủ', hexHtml(r.main, r.moving) + '<p>Tổng từng hào (dưới lên): ' + r.sums.join(', ') + '. ' + (r.moving.length ? 'Hào động: ' + r.moving.join(', ') + '.' : 'Không có hào động: xem lời quẻ chủ.') + '</p>') +
        (r.bien ? card('Quẻ biến', hexHtml(r.bien)) : '');
    }
    return out + '<p class="tvs-hint">Gieo lúc ' + d.at + (d.ask ? ', hỏi việc: ' + esc(d.ask) : '') + '. Lời quẻ là lời tóm tắt tự viết, để tham khảo.</p>';
  }

  function renderNum() {
    const x = ymd(state.me.date);
    const pr = N.profile({ d: x.d, m: x.m, y: x.y, name: state.me.name }, today.y);
    const grid = [[3, 6, 9], [2, 5, 8], [1, 4, 7]].map((row) => row.map((k) => '<span class="tvs-gcell' + (pr.grid[k] ? '' : ' is-empty') + '"><b>' + (pr.grid[k] ? String(k).repeat(Math.min(pr.grid[k], 4)) : '·') + '</b><small>' + k + '</small></span>').join('')).join('');
    const arrows = pr.arrows.length ? list(pr.arrows.map((a) => chip(a.kind === 'full' ? 'Mũi tên ' + a.name : 'Trống ' + a.name, a.kind === 'full' ? 'good' : 'bad') + ' ' + a.nums.join('-') + ': ' + a.text)) : '<p class="dim">Không có mũi tên đủ hoặc trống.</p>';
    const nm = pr.name;
    return card('Số chủ đạo ' + pr.life + ': ' + pr.lifeInfo[0], '<p class="tvs-big">' + pr.life + '</p><p>' + pr.lifeInfo[1] + '</p>') +
      '<div class="tvs-two">' + card('Chỉ số theo ngày sinh', facts([
        ['Số ngày sinh', pr.day + ' (' + N.SHORT[pr.day] + ')'], ['Số thái độ', pr.attitude + ' (' + N.SHORT[pr.attitude] + ')'],
        ['Năm cá nhân ' + pr.year, pr.personalYear + '. ' + pr.personalYearText],
      ])) +
      card('Chỉ số theo tên', nm ? facts([
        ['Tên không dấu', esc(nm.plain)], ['Số sứ mệnh', nm.expression + ' (' + N.SHORT[nm.expression] + ')'], ['Số linh hồn', nm.soul + ' (' + N.SHORT[nm.soul] + ')'],
        ['Số nhân cách', nm.personality + ' (' + N.SHORT[nm.personality] + ')'], ['Số trưởng thành', nm.maturity + ' (' + N.SHORT[nm.maturity] + ')'],
      ]) : '<p class="dim">Nhập họ tên ở phần Sửa để xem các chỉ số theo tên.</p>') + '</div>' +
      card('Biểu đồ ngày sinh', '<div class="tvs-gwrap"><div class="tvs-grid3">' + grid + '</div><div>' + arrows + (pr.missing.length ? '<p class="dim">Số thiếu: ' + pr.missing.join(', ') + '.</p>' : '') + '</div></div>') +
      card('4 đỉnh cao cuộc đời', list(pr.peaks.map((p) => '<b>' + p.age + ' tuổi</b> (năm ' + p.year + '): đỉnh số ' + p.n + ', ' + p.text + '.'))) +
      card('Tháng cá nhân năm ' + pr.year, '<div class="tvs-months">' + pr.personalMonths.map((m) => '<div class="tvs-month"><b>Tháng ' + m.month + '</b><span class="tvs-big-s">' + m.n + '</span><small>' + N.SHORT[m.n] + '</small></div>').join('') + '</div>');
  }

  function renderWest() {
    const x = ymd(state.me.date);
    const s = W.of(x.d, x.m);
    return card(s.name + ' (' + s.en + ')', facts([
      ['Ngày', p2(s.from[0]) + '/' + p2(s.from[1]) + ' – ' + p2(s.to[0]) + '/' + p2(s.to[1])], ['Nguyên tố', s.element + ' (' + s.elementText + ')'], ['Hành tinh chủ quản', s.planet],
      ['Điểm mạnh', s.strong], ['Điểm cần lưu ý', s.weak], ['Hợp với', s.match.join(', ')],
    ])) + card('12 cung hoàng đạo', '<div class="tvs-signs">' + W.SIGNS.map((g) => '<span class="tvs-sign' + (g.i === s.i ? ' is-on' : '') + '"><b>' + g.name + '</b><small>' + p2(g.from[0]) + '/' + p2(g.from[1]) + ' – ' + p2(g.to[0]) + '/' + p2(g.to[1]) + ' · ' + g.element + '</small></span>').join('') + '</div>');
  }

  // ---------- Sự kiện trong vùng nội dung ----------
  $('tvs-body').addEventListener('click', function (e) {
    const t = e.target;
    const btn = t.closest('button');
    if (!btn) return;
    if (btn.dataset.act === 'open-form') { openForm(true); $('tvs-date').focus(); return; }
    if (btn.dataset.goto && SECS[btn.dataset.goto]) { go(btn.dataset.goto); return; }
    if (btn.dataset.palace != null) { const z = +btn.dataset.palace; state.palace = state.palace === z ? null : z; render(); return; }
    if (btn.dataset.year) { state.year += +btn.dataset.year; state.palace = state.palace; saveView(); render(); return; }
    if (btn.dataset.zd != null) {
      const k = +btn.dataset.zd;
      const base = k === 0 ? today : P.addDays(P.day(state.zd.d, state.zd.m, state.zd.y), k);
      state.zd = { y: base.y, m: base.m, d: base.d };
      render();
      return;
    }
    if (btn.dataset.mon != null) {
      const k = +btn.dataset.mon;
      if (k === 0) state.cal = Object.assign(state.cal, { y: today.y, m: today.m, d: today.d });
      else { let m = state.cal.m + k, y = state.cal.y; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } state.cal = Object.assign(state.cal, { y: y, m: m, d: 1 }); }
      render();
      return;
    }
    if (btn.dataset.day) { state.cal.d = +btn.dataset.day; render(); return; }
    if (btn.dataset.mode) { state.coupleMode = btn.dataset.mode; render(); return; }
    if (btn.dataset.dich) {
      const ask = ($('tvs-ask') && $('tvs-ask').value || '').trim().slice(0, 80);
      const now = Date.now();
      const at = new Date(now).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
      state.dich = btn.dataset.dich === 'mai' ? { kind: 'mai', r: P.castMaiHoa(now, ask ? M.hash(ask) % 97 : 0), ask: ask, at: at } : { kind: 'coin', r: P.castCoins(Math.random), ask: ask, at: at };
      render();
      return;
    }
    if (btn.dataset.male != null && btn.closest('#tvs-psex')) {
      btn.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
    }
  });
  $('tvs-body').addEventListener('change', function (e) {
    const t = e.target;
    if (t.id === 'tvs-year-sel') { state.year = +t.value; saveView(); render(); }
    else if (t.id === 'tvs-purpose') { state.cal.purpose = t.value; render(); }
    else if (t.id === 'tvs-zdate' && /^\d{4}-\d{2}-\d{2}$/.test(t.value)) { const x = ymd(t.value); if (T.validDate(x.y, x.m, x.d)) { state.zd = x; render(); } }
  });
  $('tvs-body').addEventListener('submit', function (e) {
    if (e.target.id !== 'tvs-pform') return;
    e.preventDefault();
    const date = $('tvs-pdate').value;
    const x = /^\d{4}-\d{2}-\d{2}$/.test(date) ? ymd(date) : null;
    if (!x || !T.validDate(x.y, x.m, x.d) || x.y < 1900 || x.y > 2100) { $('tvs-pdate').focus(); return; }
    const on = e.target.querySelector('#tvs-psex button.active');
    state.partner = { date: date, male: on ? on.dataset.male === '1' : true };
    write(PARTNER_KEY, state.partner);
    render();
  });

  api.go = function (sec) { if (SECS[sec] && sec !== state.sec) go(sec); };
  renderNav();
  renderWho();
  if (!state.me) openForm(true);
  render();
  }
})();
