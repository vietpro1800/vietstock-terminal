// Quant – ô "Mua bán từng phần" của form Chiến lược và dòng so sánh với mua bán một lần (VST.quantParts).
// Khối này chèn vào #qt-form lúc mở trang nên dùng chung cho Quant của cả 4 thị trường. Máy tính nằm ở VST.quant.portfolio (inParts, outAt…).
(function () {
  const VST = window.VST = window.VST || {};
  const KEYS = ['inParts', 'inStep', 'outAt', 'outPct', 'outTimes', 'outEven'];
  const DEF = { inParts: 1, inStep: 5, outAt: '', outPct: 50, outTimes: 1, outEven: '' };
  const $ = (k) => document.getElementById('qt-p-' + k);

  function html() {
    const num = (k, label, attrs) => '<label class="form-field" data-p="' + k + '"><span>' + label + '</span><input id="qt-p-' + k + '" class="input" type="number" inputmode="decimal" ' + attrs + '></label>';
    const sel = (k, label, opts) => '<label class="form-field" data-p="' + k + '"><span>' + label + '</span><select id="qt-p-' + k + '" class="input">' +
      opts.map((o) => '<option value="' + o[0] + '">' + o[1] + '</option>').join('') + '</select></label>';
    return '<summary>Mua bán từng phần</summary>' +
      '<div class="form-row">' + sel('inParts', 'Mua vào', [[1, 'Một lần'], [2, 'Chia 2 phần'], [3, 'Chia 3 phần'], [4, 'Chia 4 phần']]) +
      num('inStep', 'Mua phần kế khi giá đổi (%)', 'min="-50" max="50" step="0.5" title="Số dương: mua thêm khi giá tăng. Số âm: mua thêm khi giá giảm."') + '</div>' +
      '<div class="form-row">' + num('outAt', 'Bán bớt mỗi khi lãi thêm (%)', 'min="0" max="1000" step="0.5" placeholder="Tắt"') +
      num('outPct', 'Mỗi lần bán (% số đã mua)', 'min="10" max="90" step="5"') + '</div>' +
      '<div class="form-row">' + sel('outTimes', 'Bán bớt tối đa', [[1, '1 lần'], [2, '2 lần'], [3, '3 lần']]) +
      sel('outEven', 'Đã bán bớt mà giá về giá vốn', [['', 'Giữ, bán theo luật bán'], ['1', 'Bán hết phần còn lại']]) + '</div>' +
      '<p class="form-hint">Mua phần kế so với lần mua trước: 5 là khi tăng 5%, -5 là khi giảm 5%. Giá vốn tính bình quân, mỗi lần mua đợi T+2 riêng. ' +
      'Chạy xong, trang so luôn với cách mua bán một lần.</p>';
  }

  function sync() {
    const buy = Number($('inParts').value) > 1, out = Number($('outAt').value) > 0;
    document.querySelector('[data-p="inStep"]').hidden = !buy;
    ['outPct', 'outTimes', 'outEven'].forEach((k) => { document.querySelector('[data-p="' + k + '"]').hidden = !out; });
  }

  function mount(prefs) {
    const form = document.getElementById('qt-form'), before = form && form.querySelector('details.bt-costs');
    if (!before || $('inParts')) return;
    const d = document.createElement('details');
    d.className = 'bt-costs';
    d.id = 'qt-parts';
    d.innerHTML = html();
    before.parentNode.insertBefore(d, before);
    d.addEventListener('input', sync);
    d.addEventListener('change', sync);
    set(prefs);
  }

  // Điền các ô từ cấu hình (chuẩn hóa hoặc bản lưu); thiếu thì về mặc định (mua bán một lần).
  function set(c) {
    if (!$('inParts')) return;
    c = c || {};
    KEYS.forEach(function (k) {
      const v = c[k];
      $(k).value = k === 'outEven' ? (v && v !== '0' ? '1' : '') : v == null || v === '' || v === 0 || v === '0' ? DEF[k] : v;
    });
    if (on(c)) document.getElementById('qt-parts').open = true;
    sync();
  }
  function read() {
    const o = {};
    if ($('inParts')) KEYS.forEach((k) => { o[k] = $(k).value; });
    return o;
  }
  function on(c) { return !!c && (Number(c.inParts) > 1 || Number(c.outAt) > 0); }
  // Tùy chọn cho Q.portfolio từ cấu hình đã chuẩn hóa.
  function opts(c) {
    return on(c) ? { inParts: c.inParts, inStep: c.inStep / 100, outAt: c.outAt / 100, outPct: (c.outPct || 50) / 100, outTimes: c.outTimes || 1, outEven: !!c.outEven } : {};
  }
  const OFF = { inParts: 1, inStep: 0, outAt: 0 };

  // So với mua bán một lần: m, o = chỉ số (Q.summary) của hai cách. Chênh dưới 1 điểm % mỗi năm và 2 điểm % sụt giảm thì coi là ngang nhau.
  function verdict(m, o) {
    if (!m || !o || m.cagr == null || o.cagr == null) return null;
    const dr = m.cagr - o.cagr, dd = (o.maxDrawdown || 0) - (m.maxDrawdown || 0);
    const better = dr > 0.01 || (dr > -0.01 && dd > 0.02), worse = dr < -0.01 || (dr < 0.01 && dd < -0.02);
    const text = better && worse ? 'lãi hơn nhưng sụt sâu hơn' : better && dr < 0 ? 'lãi ngang nhau, đỡ sụt hơn' : better ? 'chia từng phần tốt hơn trong lần chạy này'
      : worse && dd > 0.02 ? 'chia từng phần lãi ít hơn, bù lại đỡ sụt hơn' : worse ? 'mua bán một lần tốt hơn trong lần chạy này' : 'hai cách ngang nhau';
    return { text: text, tone: better && !worse ? 'up' : worse && dd <= 0.02 ? 'down' : 'ref' };
  }
  function compare(el, m, o, pct) {
    let p = document.getElementById('qt-parts-cmp');
    if (!p) { p = document.createElement('p'); p.id = 'qt-parts-cmp'; p.className = 'qt-desc'; el.insertAdjacentElement('afterend', p); }
    const v = verdict(m, o);
    p.hidden = !v;
    if (!v) return;
    const f = (x) => pct(x.cagr) + '/năm, sụt sâu nhất ' + pct(-(x.maxDrawdown || 0));
    p.innerHTML = '<b>So với mua bán một lần:</b> <b class="' + v.tone + '">' + v.text + '</b>. Từng phần ' + f(m) + '; một lần ' + f(o) + '.';
  }
  // "3 lần mua, 2 lần bán" cho giao dịch chia phần, '' khi mua bán một lần.
  function fillText(t) {
    const f = t.fills || [], b = f.filter((x) => x.side === 'buy').length, s = f.length - b;
    return b > 1 || s > 1 || (t.open && s) ? b + ' lần mua, ' + s + ' lần bán' : '';
  }

  VST.quantParts = { KEYS: KEYS, OFF: OFF, mount: mount, set: set, read: read, on: on, opts: opts, verdict: verdict, compare: compare, fillText: fillText };
})();
