// Quant – chế độ "Viết công thức" của form Chiến lược (VST.formulaUi). Khối chèn vào form lúc mở trang, dùng chung cho Quant của cả 4 thị trường.
(function () {
  const VST = window.VST = window.VST || {};
  const F = VST.formula, $ = (id) => document.getElementById(id);
  const SIG = { s: 'x', n: 'n', k: 'k' };
  let timer = 0;

  const samplesOf = (list, vn, kind) => list.filter((x) => vn || !F.compile(x.code, kind).needsIndex);
  // Bảng hướng dẫn dùng chung cho ô công thức của Quant và tab Lọc mã. first: các dòng riêng ở đầu.
  function help(vn, first) {
    const esc = VST.escapeHtml, row = (n, d) => '<li><code>' + n + '</code> ' + esc(d) + '</li>';
    const sig = (k) => k + '(' + F.FN[k].a.map((q, i) => (q[1] === '?' ? String(F.FN[k].def[i]) : q === 's' && i && F.FN[k].a[0] === 's' ? 'y' : SIG[q[0]])).join(', ') + ')';
    return '<details class="bt-costs"><summary>Cách viết và các hàm</summary><ul class="qt-fm-help">' + first +
      '<li>Nối điều kiện bằng <code>and</code>, <code>or</code>, <code>not</code> (hoặc và, hoặc, không). <code>close[1]</code> là phiên trước. Số lẻ viết 1.5. Ghi chú sau <code>//</code>.</li>' +
      Object.keys(F.VAR).filter((k) => vn || k !== 'vnindex').map((k) => row(k, k === 'value' && !vn ? 'giá trị giao dịch, triệu USD' : F.VAR[k])).join('') + Object.keys(F.FN).map((k) => row(sig(k), F.FN[k].d)).join('') + '</ul></details>';
  }

  function mount(o) {
    const seg = $('qt-mode'), after = $('qt-rules');
    if (!seg || !after || $('qt-formula')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.mode = 'formula'; b.textContent = 'Viết công thức';
    b.addEventListener('click', () => o.setMode('formula'));
    seg.appendChild(b);
    seg.classList.remove('qt-seg2'); seg.classList.add('qt-seg3');
    const S = samplesOf(F.SAMPLES, o.hasIndex, '');
    const d = document.createElement('div');
    d.id = 'qt-formula'; d.className = 'qt-strat-only qt-formula'; d.hidden = true;
    d.innerHTML = '<div class="qt-fm-samples" role="group" aria-label="Công thức mẫu">' + S.map((x) => '<button type="button" class="btn btn-sm" data-fm="' + x.id + '">' + o.esc(x.name) + '</button>').join('') + '</div>' +
      '<textarea id="qt-code" class="input qt-code" rows="11" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" maxlength="' + F.MAX_LEN + '" aria-label="Công thức mua bán"></textarea>' +
      '<p id="qt-code-msg" class="form-hint" role="status"></p>' +
      help(o.hasIndex, '<li>Bắt buộc có hai dòng <code>mua = …</code> và <code>ban = …</code> (hoặc buy, sell). Các dòng khác đặt tên tùy ý để dùng lại.</li>' +
      '<li>Dòng <code>n = 20</code> là tham số: khung Tối ưu tham số quét được.</li>' +
      '<li>Tín hiệu theo giá đóng cửa, khớp ở giá mở cửa phiên sau. Không hàm nào nhìn được tương lai.</li>');
    after.insertAdjacentElement('afterend', d);
    d.addEventListener('click', (e) => { const x = e.target.closest('[data-fm]'); if (x) set(F.SAMPLES.find((s) => s.id === x.dataset.fm).code); });
    $('qt-code').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(check, 250); });
    set(o.code || S[0].code);
  }

  function check() {
    const m = $('qt-code-msg');
    try {
      const f = F.compile($('qt-code').value);
      m.textContent = 'Công thức đúng.' + (f.params.length ? ' Tham số: ' + f.params.map((p) => p.label + ' = ' + p.value).join(', ') + '.' : '');
      m.className = 'form-hint up';
    } catch (e) { m.textContent = e.message; m.className = 'form-hint down'; }
  }
  function set(code) { if ($('qt-code')) { $('qt-code').value = code || ''; check(); } }

  VST.formulaUi = { help: help, mount: mount, set: set, code: () => ($('qt-code') ? $('qt-code').value : '') };
})();
