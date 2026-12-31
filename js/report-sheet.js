// Lớp phủ xem báo cáo phân tích (bản nhiều trang của js/tech-report.js): thanh nút, sửa chữ ngay trên báo cáo, "Bản gốc", Xuất PDF, Xuất Word.
// Dùng chung ở Xếp hạng cơ bản (js/powerrank-page.js) và Tổng quan (nút "Báo cáo kỹ thuật" ở thẻ Bản tin thị trường, chỉ nạp khi bấm).
//   const sheet = VST.reportSheet({ techOnly }) → tự dựng khung #pr-report ở cuối trang (kiểu .pr-report trong css/style.css); techOnly: ẩn ô chọn loại báo cáo.
//   token = sheet.start(tên, câu đang tải) → sheet.ready(báo cáo của VST.techReport.analyze) | sheet.failed(lỗi); sheet.alive(token) = lượt này còn là lượt mới nhất.
//   sheet.openIndex({ symbol, name }, { load, foreign }): báo cáo chỉ số, chỉ dùng giá và số liệu toàn thị trường; load() → { bars: nến ngày của chỉ số, index: nến VN-Index để so }, foreign = VST.ForeignSource.
//   sheet.openStock({ symbol, name, exchange }, { load, foreign, vals, company }): báo cáo kỹ thuật của một cổ phiếu bất kỳ, không cần có trong bảng xếp hạng. vals = VST.FundamentalSource (P/E, P/B, ROE có sẵn trên web),
//     company = số liệu FiinPro của mã hoặc Promise của nó (trang gọi tự lo quyền xem), null thì báo cáo dùng số có sẵn trên web. Cần thêm js/powerrank-any.js.
//   VST.reportSheet.within, .printHere, .fileDate: hàm nhỏ dùng chung.
window.VST = window.VST || {};

(function () {
  const REPORT_FILE = { tech: 'BaoCao_PTKT_', val: 'BaoCao_DinhGia_', full: 'BaoCao_PhanTich_' };
  const FONT = 'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400;1,700&display=swap'; // chữ rất đậm và chữ nghiêng của báo cáo
  const INDEX_FOREIGN = { VNINDEX: 'VNINDEX', UPCOM: 'UPCOM' }; // dòng tổng khối ngoại cả sàn trong bảng foreigns VNDirect; VN30 không có
  const SIDE_MS = 8000; // số phụ (khối ngoại, P/E, P/B) chậm hơn thì bỏ, không giữ báo cáo lại
  const $ = (id) => document.getElementById(id);
  const esc = (s) => VST.escapeHtml(s);

  function within(job) { return Promise.race([job, new Promise((res) => setTimeout(() => res(null), SIDE_MS))]).catch(() => null); }
  function fileDate(t) {
    const d = new Date((t + 7 * 3600) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getUTCDate()) + p(d.getUTCMonth() + 1) + d.getUTCFullYear();
  }
  function printHere(name, unfit) {
    const old = document.title;
    document.title = name;
    const restore = function () { document.title = old; if (unfit) unfit(); window.removeEventListener('afterprint', restore); };
    window.addEventListener('afterprint', restore);
    window.print();
    setTimeout(restore, 1500);
  }
  // Đo từng .rp-page trên bản sao kiểu in (khổ Letter); trang cao hơn 1 tờ thì gắn .rp-fit + --rp-fit (hệ số thu nhỏ,
  // tối thiểu 0,8) để khi in vẫn gói trong 1 trang thay vì đẩy chân trang sang trang trống. Trả hàm gỡ bỏ.
  function fitPages(art) {
    const pages = Array.from(art.querySelectorAll('.rp-page'));
    const clear = function () { pages.forEach(function (pg) { pg.classList.remove('rp-fit'); pg.style.removeProperty('--rp-fit'); }); };
    clear();
    const pc = VST.reportDocx && VST.reportDocx.printClone ? VST.reportDocx.printClone(art) : null;
    if (!pc) return clear;
    const limit = 10.95 * 96 - 2;
    Array.from(pc.el.querySelectorAll('.rp-page')).forEach(function (pg, i) {
      pg.style.minHeight = '0';
      let s = 1;
      for (let k = 0; k < 6; k++) {
        const h = pg.getBoundingClientRect().height;
        if (h <= limit) break;
        s = Math.floor(s * (limit / h) * 1000) / 1000 - 0.003;
        if (s < 0.8) { s = 1; break; }
        pg.classList.add('rp-fit');
        pg.style.setProperty('--rp-fit', String(s));
      }
      if (s < 1 && pages[i]) { pages[i].classList.add('rp-fit'); pages[i].style.setProperty('--rp-fit', String(s)); }
    });
    pc.remove();
    return clear;
  }

  VST.reportSheet = function (o) {
    o = o || {};
    const cfg = VST.config.powerrank.report;
    let token = 0;       // số thứ tự lượt mở: lượt sau mở thì lượt trước bỏ kết quả
    let report = null;   // báo cáo đang xem
    let wanted = null;   // loại báo cáo người dùng đã chọn
    let edits = {};      // bản đã sửa (VST.reportEdit) giữ theo từng loại báo cáo khi đổi loại, mở báo cáo khác thì xóa
    let shown = null;    // loại đang hiện
    let fileName = 'BaoCao';

    const box = document.createElement('div');
    box.id = 'pr-report';
    box.className = 'pr-report';
    box.hidden = true;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'pr-report-title');
    box.innerHTML = '<div class="pr-report-bar">' +
      '<h2 id="pr-report-title">Báo cáo kỹ thuật</h2>' +
      '<select id="pr-report-kind" class="input pr-report-kind" aria-label="Loại báo cáo" disabled' + (o.techOnly ? ' hidden' : '') + '>' +
        cfg.kinds.map((k) => '<option value="' + k[0] + '">' + esc(k[1]) + '</option>').join('') + '</select>' +
      '<span class="pr-report-hint">Bấm vào chữ trên báo cáo để sửa</span>' +
      '<button id="pr-report-reset" type="button" class="btn btn-sm" disabled title="Bỏ các chỗ đã sửa, quay về bản tự động">Bản gốc</button>' +
      '<button id="pr-report-print" type="button" class="btn btn-sm btn-primary" disabled>Xuất PDF</button>' +
      '<button id="pr-report-docx" type="button" class="btn btn-sm" disabled>Xuất Word</button>' +
      '<button id="pr-report-close" type="button" class="btn btn-sm" aria-label="Đóng báo cáo">×</button>' +
      '</div><div class="pr-report-scroll"><div id="pr-report-body"></div></div>';
    document.body.appendChild(box);
    if (!Array.from(document.querySelectorAll('link')).some((n) => String(n.href || n.getAttribute('href')).indexOf('Be+Vietnam+Pro:ital') > 0)) {
      const f = document.createElement('link');
      f.rel = 'stylesheet'; f.href = FONT;
      document.head.appendChild(f);
    }
    $('pr-report-kind').value = cfg.defaultKind;
    $('pr-report-kind').addEventListener('change', function () { wanted = this.value; if (report) show(); });
    $('pr-report-close').addEventListener('click', close);
    $('pr-report-print').addEventListener('click', print);
    $('pr-report-docx').addEventListener('click', exportDocx);
    $('pr-report-reset').addEventListener('click', reset);
    // Esc đóng báo cáo và chỉ báo cáo (hồ sơ doanh nghiệp nằm dưới thì vẫn mở).
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || box.hidden) return;
      e.stopImmediatePropagation();
      close();
    });

    // Mở lớp phủ ở trạng thái đang tải. Ô loại báo cáo về lựa chọn của người dùng (báo cáo trước có thể đã ép về Kỹ thuật vì mã đó không có định giá).
    function start(label, msg) {
      token++;
      report = null;
      edits = {};
      shown = null;
      $('pr-report-kind').value = wanted || cfg.defaultKind;
      ['reset', 'kind', 'print', 'docx'].forEach((k) => { $('pr-report-' + k).disabled = true; });
      $('pr-report-title').textContent = 'Báo cáo ' + label;
      $('pr-report-body').innerHTML = '<p class="pr-report-msg state-msg is-loading">' + esc(msg) + '</p>';
      box.hidden = false;
      document.documentElement.classList.add('pr-report-open');
      return token;
    }
    function alive(t) { return t === token; }
    function say(text) { const el = $('pr-report-body').querySelector('.pr-report-msg'); if (el) el.textContent = text; }
    function ready(rep) {
      const val = rep.valuation;
      report = rep;
      // Không có định giá (thiếu số liệu, mã chưa có file, chỉ số) thì chỉ chọn được báo cáo kỹ thuật.
      Array.prototype.forEach.call($('pr-report-kind').options, function (op) { op.disabled = op.value !== 'tech' && !(val && val.fair != null); });
      $('pr-report-kind').disabled = false;
      show();
    }
    function failed(err) {
      $('pr-report-body').innerHTML = '<p class="pr-report-msg">' + esc((err && err.message) || 'Không lập được báo cáo. Vui lòng thử lại.') + '</p>';
    }
    function close() {
      token++;
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      box.hidden = true;
      document.documentElement.classList.remove('pr-report-open');
    }

    // Vẽ báo cáo đã tính theo loại đang chọn: kỹ thuật / định giá / kết hợp.
    function show(fresh) {
      const rep = report, sel = $('pr-report-kind');
      let kind = sel.value;
      if (sel.selectedOptions[0] && sel.selectedOptions[0].disabled) kind = sel.value = 'tech';
      const name = (cfg.kinds.find((k) => k[0] === kind) || [kind, ''])[1];
      const body = $('pr-report-body');
      const prevArt = body.querySelector('.rp-paper');
      if (shown && edits[shown] && prevArt) edits[shown] = prevArt.outerHTML;
      if (fresh) delete edits[kind];
      $('pr-report-title').textContent = 'Báo cáo ' + name.toLowerCase() + ' ' + rep.symbol;
      body.innerHTML = edits[kind] || VST.techReport.render(rep, { kind: kind, titles: cfg.titles, recs: cfg.valuationRecs, buyMargin: cfg.buyMargin });
      shown = kind;
      const art = body.querySelector('.rp-paper'), mine = edits;
      if (art && VST.reportEdit) {
        VST.reportEdit.enable(art, { onInput: function () { mine[kind] = mine[kind] || true; $('pr-report-reset').disabled = false; } });
      }
      $('pr-report-reset').disabled = !edits[kind];
      if (!fresh) body.parentNode.scrollTop = 0;
      $('pr-report-print').disabled = false;
      const docxOk = (cfg.docxKinds || []).indexOf(kind) >= 0;
      $('pr-report-docx').disabled = !docxOk;
      $('pr-report-docx').title = docxOk ? 'Tải file Word (.docx) sửa được' : 'Loại báo cáo này chưa hỗ trợ xuất Word';
      fileName = REPORT_FILE[kind] + (rep.code || rep.symbol) + '_' + fileDate(rep.created || rep.date);
    }

    // Xuất Word: nạp thư viện docx (lần đầu), chuyển báo cáo đang hiển thị sang .docx (js/report-docx.js) rồi tải về.
    // Thư viện nằm ở máy chủ khác (jsDelivr), có lúc trượt một lượt: tự thử lại 2 lần rồi mới báo lỗi; lỗi thì lần bấm sau nạp lại từ đầu.
    let docxPromise = null;
    function loadDocxOnce() {
      return new Promise(function (resolve, reject) {
        const s = document.createElement('script');
        s.src = cfg.docxUrl;
        s.async = true;
        s.onload = function () { if (window.docx && window.docx.Document) resolve(); else { s.remove(); reject(new Error('Thư viện tạo file Word nạp không đúng.')); } };
        s.onerror = function () { s.remove(); reject(new Error('Không tải được thư viện tạo file Word. Kiểm tra kết nối mạng rồi thử lại.')); };
        document.head.appendChild(s);
      });
    }
    function loadDocx() {
      if (window.docx && window.docx.Document) return Promise.resolve();
      if (docxPromise) return docxPromise;
      const again = (left) => loadDocxOnce().catch(function (err) {
        if (!left) throw err;
        return new Promise(function (ok) { setTimeout(ok, 700); }).then(() => again(left - 1));
      });
      docxPromise = again(2);
      docxPromise.catch(function () { docxPromise = null; });
      return docxPromise;
    }
    async function exportDocx() {
      const btn = $('pr-report-docx'), art = $('pr-report-body').querySelector('.rp-paper'), name = fileName;
      if (!art || btn.disabled) return;
      btn.disabled = true;
      btn.textContent = 'Đang tạo…';
      try {
        await loadDocx();
        const blob = await VST.reportDocx.build(art, { lib: window.docx, font: cfg.docxFont, title: name });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name + '.docx';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      } catch (err) {
        console.error(err);
        window.alert((err && err.message) || 'Không tạo được file Word. Vui lòng thử lại.'); // khung thông báo trang nằm dưới lớp phủ báo cáo
      } finally {
        btn.textContent = 'Xuất Word';
        btn.disabled = false;
      }
    }

    // "Bản gốc": bỏ mọi chỗ đã sửa của loại báo cáo đang xem, vẽ lại bản tự động.
    function reset() {
      if (!report || $('pr-report-reset').disabled) return;
      if (!window.confirm('Bỏ các chỗ đã sửa trên báo cáo này và quay về bản tự động?')) return;
      show(true);
    }

    // Xuất PDF: mở báo cáo trong một tab riêng chỉ chứa báo cáo rồi gọi hộp thoại In ("Lưu dưới dạng PDF").
    // Không in thẳng từ trang này: trang chạy trong iframe của khung ứng dụng và có cả bảng dữ liệu lớn (ẩn khi in),
    // Chrome có lúc tạo file PDF 0 KB khi in kiểu đó. Tab bị chặn bật lên thì in ngay tại trang như trước.
    function print() {
      const art = $('pr-report-body').querySelector('.rp-paper'), name = fileName;
      if (!art) return;
      if (document.activeElement && art.contains(document.activeElement)) document.activeElement.blur();
      const unfit = fitPages(art);
      const css = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((n) => '<link rel="stylesheet" href="' + esc(n.href) + '">').join('');
      // Trang tạm tự in khi đã nạp xong CSS, phông, ảnh; đóng tab sau khi in / hủy.
      const boot = 'window.addEventListener("load",function(){var f=document.fonts&&document.fonts.ready?document.fonts.ready:Promise.resolve();' +
        'f.then(function(){setTimeout(function(){window.addEventListener("afterprint",function(){window.close();});window.print();},300);});});';
      const html = '<!DOCTYPE html><html lang="vi" class="pr-report-open"><head><meta charset="utf-8"><base href="' + esc(document.baseURI) + '">' +
        '<title>' + esc(name) + '</title>' + css + '</head><body><div id="pr-report" class="pr-report"><div class="pr-report-scroll"><div id="pr-report-body">' +
        (VST.reportEdit ? VST.reportEdit.cleanHtml(art) : art.outerHTML) + '</div></div></div><script>' + boot + '<\/script></body></html>';
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      const w = window.open(url, '_blank');
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      if (w) unfit(); else printHere(name, unfit);
    }

    // Báo cáo chỉ số: giá, khối ngoại cả sàn và số liệu toàn thị trường (js/index-report-data.js); không có mục nào lấy từ file FiinPro.
    async function openIndex(ix, src) {
      const t = start(ix.name, 'Đang tải dữ liệu giá ' + ix.name + '…'), fcode = INDEX_FOREIGN[ix.symbol];
      try {
        const [pair, fr, market] = await Promise.all([
          src.load(),
          fcode ? within(src.foreign.getHistory(fcode, cfg.foreignSessions)) : null,
          VST.indexReportData.load(ix.symbol, (x) => { if (alive(t)) say(x); }), // độ rộng, mã kéo đè, ngành, tâm lý, định giá; khối nào lỗi thì tự ghi thiếu
        ]);
        if (!alive(t)) return;
        ready(VST.techReport.analyze(pair.bars, { symbol: ix.name, code: ix.symbol, isIndex: true, name: 'Chỉ số ' + ix.name, exchange: '',
          index: ix.symbol === cfg.indexSymbol ? null : pair.index,
          company: null, brand: cfg.brand, cfg: cfg, foreign: fr && fr.rows, foreignSource: fr && fr.source, market: market, fund: null }));
      } catch (err) {
        if (alive(t)) failed(err);
      }
    }

    async function openStock(s, src) {
      const sym = s.symbol, t = start(sym, 'Đang tải dữ liệu giá ' + sym + ' và VN-Index…');
      try {
        const [pair, fr, val, ratio, company] = await Promise.all([src.load(), within(src.foreign.getHistory(sym, cfg.foreignSessions)), within(src.vals.getValuation(sym)), within(src.vals.getRatios(sym)), within(Promise.resolve(src.company))]);
        if (!alive(t)) return;
        const bars = pair.bars;
        ready(VST.techReport.analyze(bars, { symbol: sym, code: sym, isIndex: false, name: s.name || (company && company.name) || '', exchange: s.exchange || (company && company.exchange) || '',
          index: pair.index, company: company || null, brand: cfg.brand, cfg: cfg, foreign: fr && fr.rows, foreignSource: fr && fr.source, market: null,
          fund: bars.length ? VST.prAny.fund(val, ratio, bars[bars.length - 1].close) : null }));
      } catch (err) {
        if (alive(t)) failed(err);
      }
    }

    return { start: start, alive: alive, ready: ready, failed: failed, close: close, isOpen: () => !box.hidden, openIndex: openIndex, openStock: openStock };
  };
  VST.reportSheet.within = within;
  VST.reportSheet.printHere = printHere;
  VST.reportSheet.fileDate = fileDate;
})();
