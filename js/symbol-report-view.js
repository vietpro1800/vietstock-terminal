// Lớp phủ xem báo cáo mã 1 trang (js/symbol-report.js) ở trang Tổng quan: nạp js/tech-report.js + js/symbol-report.js khi bấm lần đầu,
// vẽ báo cáo trong iframe (tài liệu riêng, css/symbol-report.css), nút In / lưu PDF (mở tab riêng rồi tự in; bị chặn pop-up thì in tại chỗ), Esc đóng.
// open(tên, collect, { script, api, file, empty, also }) dùng cho báo cáo khác cùng kiểu (vd. js/world-report.js): api = tên trong VST có build / render; also = [[tệp, tên trong VST]] cần thêm.
// VST.symbolReportView.open(symbol, collect): collect() → dữ liệu cho VST.symbolReport.build (gọi sau khi đã nạp đủ script) hoặc ném lỗi có câu tiếng Việt.
// need(tệp, () => đã có chưa) → nạp thêm một tệp js/ cùng phiên bản ?v=.
window.VST = window.VST || {};

(function () {
  let box = null, html = '', name = '', back = null;

  function version() { const m = /\?v=(\d+)/.exec((document.querySelector('script[src*="symbol-report-view.js"]') || {}).src || ''); return '?v=' + (m ? m[1] : Date.now()); }
  function need(file, has) {
    if (has()) return Promise.resolve();
    return new Promise(function (ok, no) {
      const s = document.createElement('script');
      s.src = VST.symbolReportView.base + 'js/' + file + version();
      s.onload = () => (has() ? ok() : no(new Error('Không nạp được phần lập báo cáo.')));
      s.onerror = () => no(new Error('Không nạp được phần lập báo cáo. Kiểm tra mạng rồi thử lại.'));
      document.head.appendChild(s);
    });
  }
  const abs = (p) => new URL(p, document.baseURI).href;
  const esc = (s) => VST.escapeHtml(s);

  function doc(body, print) {
    return '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + esc(name) + '</title>' +
      '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&display=swap"><link rel="stylesheet" href="' + esc(abs(VST.symbolReportView.base + 'css/symbol-report.css' + version())) + '"></head><body>' + body +
      (print ? '<script>addEventListener("load",function(){(document.fonts&&document.fonts.ready||Promise.resolve()).then(function(){setTimeout(function(){addEventListener("afterprint",function(){window.close()});print()},300)})})<\/script>' : '') + '</body></html>';
  }

  function ensure() {
    if (box) return;
    box = document.createElement('div');
    box.className = 'srv';
    box.hidden = true;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Báo cáo');
    box.innerHTML = '<div class="srv-bar"><b class="srv-name"></b><button type="button" class="btn btn-sm" data-act="print">In / lưu PDF</button><button type="button" class="btn btn-sm" data-act="close">Đóng</button></div>' +
      '<div class="srv-body"><p class="state-msg is-loading">Đang lập báo cáo…</p><iframe title="Báo cáo mã" hidden></iframe></div>';
    document.body.appendChild(box);
    box.addEventListener('click', function (e) {
      const b = e.target.closest('button[data-act]');
      if (!b) return;
      if (b.dataset.act === 'close') close(); else print();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) close(); });
  }

  function print() {
    if (!html) return;
    const url = URL.createObjectURL(new Blob([doc(html, true)], { type: 'text/html' }));
    const w = window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    if (!w) { const f = box.querySelector('iframe'); f.contentWindow.focus(); f.contentWindow.print(); }
  }
  function close() { box.hidden = true; document.documentElement.classList.remove('srv-open'); if (back) back.focus(); }

  async function open(symbol, collect, o) {
    o = o || {};
    ensure();
    back = document.activeElement;
    html = '';
    const msg = box.querySelector('.state-msg'), fr = box.querySelector('iframe'), pb = box.querySelector('[data-act="print"]');
    box.querySelector('.srv-name').textContent = 'Báo cáo ' + symbol;
    msg.className = 'state-msg is-loading';
    msg.textContent = 'Đang lập báo cáo ' + symbol + '…';
    msg.hidden = false; fr.hidden = true; pb.disabled = true; box.hidden = false;
    document.documentElement.classList.add('srv-open');
    box.querySelector('[data-act="close"]').focus();
    try {
      await need('indicators.js', () => !!VST.indicators);
      await need('tech-report.js', () => !!VST.techReport);
      await need('symbol-report.js', () => !!VST.symbolReport);
      for (const x of o.also || []) await need(x[0], () => !!VST[x[1]]);
      if (o.script) await need(o.script, () => !!VST[o.api]);
      const api = VST[o.api || 'symbolReport'];
      const r = api.build(await collect());
      if (!r) throw new Error(o.empty || 'Mã này chưa đủ 60 phiên giao dịch để lập báo cáo.');
      name = 'BaoCao_' + (o.file || symbol) + '_' + new Date(((r.tech || r).date + 7 * 3600) * 1000).toISOString().slice(0, 10);
      html = api.render(r, { logo: abs(VST.symbolReportView.base + 'img/icon-192.png') });
      fr.srcdoc = doc(html);
      fr.onload = function () { try { fr.contentDocument.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); }); } catch (e) { /* bỏ qua */ } };
      msg.hidden = true; fr.hidden = false; pb.disabled = false;
    } catch (e) {
      msg.className = 'state-msg is-error';
      // Lỗi lập trình (TypeError…) không hiện nguyên văn tiếng Anh cho người dùng.
      if (e instanceof TypeError || e instanceof ReferenceError) console.error(e);
      msg.textContent = (e && e.message && !(e instanceof TypeError || e instanceof ReferenceError) && e.message) || 'Không lập được báo cáo này. Thử tải lại trang rồi bấm lại.';
    }
  }

  VST.symbolReportView = { base: '', need: need, open: open, close: close, doc: doc };
})();
