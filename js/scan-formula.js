// Ô "Công thức tự viết" của tab Lọc mã (VST.scanFormula), dùng ngôn ngữ của js/formula.js: một dòng loc = …, các dòng đặt tên khác hiện thành cột.
//   mount({ el, vn, vol, code, on, changed }) → { on(), code(), set(code), matches(rows, bars, index), cols(fmt) }. Trang giữ nến (bars) và tải VN-Index khi cần.
//   test(code, bars, index) → { ok: { mã }, vals: { mã: [số] }, short } hàm thuần: xét phiên cuối của từng mã; mã thiếu lịch sử thì không đạt.
(function () {
  const VST = window.VST = window.VST || {}, F = VST.formula, MAX_COLS = 4;

  function test(code, bars, index) {
    const f = F.compile(code, 'scan'), cols = f.cols.slice(0, MAX_COLS), out = { ok: {}, vals: {}, short: 0 };
    Object.keys(bars).forEach(function (s) {
      const b = bars[s]; if (!b || !b.length) return;
      const r = f.run(b, { index: index }), i = b.length - 1;
      if (r.pass[i]) out.ok[s] = true;
      out.vals[s] = cols.map(function (c) { const v = r.vars[c.name], x = typeof v === 'number' ? v : v[i]; return x === x ? x : null; });
      if (b.length < f.lookback()) out.short++;
    });
    return out;
  }

  function mount(o) {
    const esc = VST.escapeHtml, d = document.createElement('div');
    const S = F.SCANS.filter(function (x) { const f = F.compile(x.code, 'scan'); return (o.vn || !f.needsIndex) && (o.vol || !f.needsVolume); });
    d.className = 'scan-crit' + (o.on ? ' on' : '');
    d.innerHTML = '<label class="scan-crit-head"><input type="checkbox" id="scan-fm-on"' + (o.on ? ' checked' : '') + '><span class="scan-crit-name">Công thức tự viết</span><span class="scan-count" id="scan-fm-count"></span></label>' +
      '<div class="scan-crit-body qt-formula"><div class="qt-fm-samples" role="group" aria-label="Công thức lọc mẫu">' + S.map(function (x) { return '<button type="button" class="btn btn-sm" data-fm="' + x.id + '">' + esc(x.name) + '</button>'; }).join('') + '</div>' +
      '<textarea id="scan-fm-code" class="input qt-code" rows="7" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" maxlength="' + F.MAX_LEN + '" aria-label="Công thức lọc mã"></textarea>' +
      '<p id="scan-fm-msg" class="form-hint" role="status"></p>' +
      VST.formulaUi.help(o.vn, '<li>Bắt buộc có dòng <code>loc = …</code>, xét ở phiên gần nhất. Mã phải đạt công thức, dù chọn cho thiếu tiêu chí khác.</li><li>Dòng đặt tên có giá trị số hiện thành cột trong bảng kết quả (tối đa ' + MAX_COLS + ' cột), bấm tiêu đề để sắp xếp.</li><li>Ba mẫu ở trên để sửa theo ý mình, web chưa đo mẫu nào có lãi hay không.</li>') + '</div>';
    o.el.insertAdjacentElement('beforebegin', d);
    const $ = function (id) { return document.getElementById(id); }, st = { on: !!o.on, good: '', cache: null, timer: 0 };
    function check() { // giữ công thức đúng gần nhất; đang gõ dở thì kết quả cũ vẫn còn
      const m = $('scan-fm-msg'), v = $('scan-fm-code').value;
      try { F.compile(v, 'scan'); st.good = v; m.textContent = 'Công thức đúng.'; m.className = 'form-hint up'; return true; } catch (e) { m.textContent = e.message; m.className = 'form-hint down'; return false; }
    }
    function set(code, on) { $('scan-fm-code').value = code || S[0].code; st.on = on; $('scan-fm-on').checked = on; d.classList.toggle('on', on); check(); }
    set(o.code, st.on);
    $('scan-fm-on').addEventListener('change', function () { st.on = this.checked; d.classList.toggle('on', st.on); o.changed(); });
    $('scan-fm-code').addEventListener('input', function () { clearTimeout(st.timer); st.timer = setTimeout(function () { if (check() && st.on) o.changed(); }, 500); });
    d.addEventListener('click', function (e) { const b = e.target.closest('[data-fm]'); if (b) { set(S.find(function (x) { return x.id === b.dataset.fm; }).code, true); o.changed(); } });
    return {
      on: function () { return st.on && !!st.good; }, code: function () { return st.good; }, set: set,
      needsIndex: function () { return F.compile(st.good, 'scan').needsIndex; },
      result: function (bars, index) { if (!st.cache || st.cache.code !== st.good || st.cache.bars !== bars || st.cache.index !== index) st.cache = { code: st.good, bars: bars, index: index, r: test(st.good, bars, index) }; return st.cache.r; },
      count: function (t) { $('scan-fm-count').textContent = t; },
      cols: function (fmt) {
        return F.compile(st.good, 'scan').cols.slice(0, MAX_COLS).map(function (c, k) { return { key: 'fx' + k, label: c.label, get: function (r) { return r.fx ? r.fx[k] : null; }, fmt: function (v) { const a = Math.abs(v); return fmt(v, a >= 1000 ? 0 : a >= 100 ? 1 : 2); } }; });
      },
    };
  }

  VST.scanFormula = { test: test, mount: mount };
})();
