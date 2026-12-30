// Khối "Dữ liệu khối ngoại" ở trang Quản trị: xem máy chủ đang giữ những phiên nào và tải toàn bộ về một file Excel, mỗi phiên một dòng.
// Số lấy từ hàm SQL foreign_history (bảng foreign_flow, mục 23 supabase/schema.sql), cùng số với thẻ Khối ngoại ở Tổng quan nên có cả các phiên máy chủ tự thêm từ VNDirect.
//   VST.foreignExport.table(json) → { head, rows, from, to } (thuần, có kiểm thử); .view(info) → câu trạng thái; .mount(ô, client)
// Nạp lại file Fiin (hiếm khi cần): hàm SQL foreign_import vẫn còn, phần đọc file ở bản web cũ (PR #1232).
(function () {
  const VST = (window.VST = window.VST || {});
  const F = VST.foreignFlow, NAME = { HOSE: 'HSX', HNX: 'HNX', UPCOM: 'UPCoM' }, SRC = { f: 'FiinProX', v: 'VNDirect' };
  const HNX_LAST = '2026-12-23';
  const HEAD = ['Ngày', 'HSX mua', 'HSX bán', 'HSX ròng', 'UPCoM mua', 'UPCoM bán', 'UPCoM ròng', 'Tổng mua', 'Tổng bán', 'Tổng ròng', 'Nguồn', 'Ghi chú'];
  const ABOUT = [
    ['Đơn vị', 'Tỷ đồng, gồm cả khớp lệnh và thỏa thuận.'],
    ['HSX', 'Cộng cả sàn HNX ở mọi ngày. Các mã HNX chuyển sang HSX từ 28/12/2026.'],
    ['Tổng', 'HSX cộng UPCoM.'],
    ['Nguồn', 'FiinProX: từ file Thống kê giá, Nước ngoài. VNDirect: máy chủ của web tự lấy sau mỗi phiên, hoặc bù những phiên Fiin thiếu số.'],
    ['Ô trống', 'Nguồn không ghi số cho phiên đó, không có nghĩa là bằng 0.'],
  ];
  const esc = (s) => VST.escapeHtml(s);
  const vn = (d) => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '');
  const n0 = (v) => (+v || 0).toLocaleString('vi-VN');
  const bn = (v) => Math.round(v / 1e6) / 1e3; // đồng → tỷ, giữ tới triệu đồng

  // Chữ nguồn của một phiên. k = 3 chữ HOSE, HNX, UPCOM: f Fiin, v VNDirect, - không có số.
  function sourceOf(k) {
    const a = String(k || '').split(''), set = Array.from(new Set(a.filter((x) => SRC[x])));
    if (set.length < 2) return set.length ? SRC[set[0]] : '';
    return ['HOSE', 'HNX', 'UPCOM'].map((e, i) => (SRC[a[i]] ? (e === 'HOSE' ? 'HOSE' : NAME[e]) + ' ' + SRC[a[i]] : '')).filter(Boolean).join(', ');
  }

  // Phiên mới nhất ở trên, như file của Fiin.
  function table(json) {
    const src = {}, days = F.decode(json).reverse();
    ((json && json.rows) || []).forEach((r) => { src[r[0]] = r[7]; });
    const rows = days.map(function (d) {
      const cells = [d.date];
      ['hsx', 'upcom', 'all'].forEach(function (ex) {
        const p = F.pick(d, ex);
        if (p) cells.push(bn(p[0]), bn(p[1]), bn(p[0] - p[1])); else cells.push(null, null, null);
      });
      const lack = [!d.HOSE && 'HOSE', !d.HNX && d.date <= HNX_LAST && 'HNX', !d.UPCOM && 'UPCoM'].filter(Boolean);
      return cells.concat(sourceOf(src[d.date]), lack.length ? 'Nguồn không có số ' + lack.join(', ') : '');
    });
    return { head: HEAD, rows: rows, from: days.length ? days[days.length - 1].date : null, to: days.length ? days[0].date : null };
  }

  // Ngày ghi bằng số thứ tự của Excel để lọc, sắp xếp được và không lệch theo múi giờ của máy.
  function workbook(X, t) {
    const serial = (d) => Date.parse(d + 'T00:00:00Z') / 86400000 + 25569;
    const ws = X.utils.aoa_to_sheet([t.head.map((h, i) => (i && i < 10 ? h + ' (tỷ đồng)' : h))].concat(t.rows.map((r) => [serial(r[0])].concat(r.slice(1)))));
    const n = t.rows.length;
    for (let i = 1; i <= n; i++) {
      for (let c = 0; c < 10; c++) {
        const cell = ws[X.utils.encode_cell({ r: i, c: c })];
        if (cell && cell.t === 'n') cell.z = c ? '#,##0.0' : 'dd/mm/yyyy';
      }
    }
    ws['!cols'] = [12, 18, 18, 18, 20, 20, 20, 18, 18, 18, 34, 34].map((w) => ({ wch: w }));
    ws['!autofilter'] = { ref: 'A1:L' + (n + 1) };
    const about = X.utils.aoa_to_sheet([['Khối ngoại toàn thị trường', vn(t.from) + ' – ' + vn(t.to) + ', ' + n0(n) + ' phiên']].concat(ABOUT));
    about['!cols'] = [{ wch: 28 }, { wch: 110 }];
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, ws, 'Khối ngoại');
    X.utils.book_append_sheet(wb, about, 'Ghi chú');
    return wb;
  }

  // info: undefined = máy chủ chưa có phần này; kết quả foreign_info → { state, lines: [chữ] }.
  function view(info) {
    if (!info) return { state: 'none', lines: ['Máy chủ chưa bật phần này.'] };
    const l = info.src || [], j = info.job || {}, by = {};
    l.forEach((x) => { (by[x.src] = by[x.src] || []).push(x); });
    const list = (a) => ['HOSE', 'HNX', 'UPCOM'].map((e) => (a || []).find((x) => x.ex === e)).filter(Boolean).map((x) => NAME[x.ex] + ' ' + n0(x.n) + ' phiên, ' + vn(x.lo) + ' – ' + vn(x.hi)).join('; ');
    const at = j.ok_at ? new Date(j.ok_at) : null, two = (v) => String(v).padStart(2, '0');
    return {
      state: j.fails > 2 ? 'off' : 'on',
      lines: ['Từ file Fiin: ' + (by.fiin ? list(by.fiin) : 'chưa có') + '.', 'Máy chủ tự lấy từ VNDirect: ' + (by.vnd ? list(by.vnd) : 'chưa có') + '.',
        (at ? 'Lần lấy gần nhất ' + two(at.getHours()) + ':' + two(at.getMinutes()) + ' ' + two(at.getDate()) + '/' + two(at.getMonth() + 1) + '.' : 'Chưa lấy lần nào.') +
          (j.fails > 2 ? ' Đang lỗi ' + j.fails + ' lượt liền, máy chủ vẫn tự thử lại.' : '')],
    };
  }

  function loadXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise(function (ok, no) {
      const s = document.createElement('script');
      s.src = VST.config.powerrank.xlsxUrl;
      s.onload = () => (window.XLSX ? ok(window.XLSX) : no(new Error('xlsx')));
      s.onerror = () => no(new Error('xlsx'));
      document.head.appendChild(s);
    });
  }
  function save(bytes, name) {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function mount(el, client) {
    let info, busy = '', msg = '', err = '';
    const why = (e) => (VST.auth ? VST.auth.errorMessage(e) : 'Có lỗi, thử lại.');
    function draw() {
      const v = view(info), has = info && (info.src || []).length;
      el.innerHTML = '<p class="mk-s' + (v.state === 'on' ? ' is-on' : '') + '"><i class="seen-dot" aria-hidden="true"></i>' + v.lines.map(esc).join('<br>') + '</p>' +
        (err ? '<p class="mk-e" role="alert">' + esc(err) + '</p>' : '') + (msg ? '<p class="fi-ok" role="status">' + esc(msg) + '</p>' : '') +
        (has ? '<div class="mk-b"><button type="button" class="btn btn-sm btn-primary" data-a="get"' + (busy ? ' disabled' : '') + '>Tải dữ liệu khối ngoại</button>' +
          (busy ? '<span class="dim small" role="status">' + esc(busy) + '</span>' : '') + '</div>' : '');
    }
    async function load() {
      const r = await client.rpc('foreign_info');
      if (r.error) { info = undefined; if (!/PGRST202|42883/.test(r.error.code || '')) err = why(r.error); } else info = r.data;
      draw();
    }
    el.addEventListener('click', async function (e) {
      if (!e.target.closest('[data-a="get"]') || busy) return;
      msg = ''; err = ''; busy = 'Đang lấy số liệu…'; draw();
      try {
        const lib = loadXlsx().catch(() => null), r = await client.rpc('foreign_history');
        if (r.error) throw r.error;
        const t = table(r.data), X = await lib;
        if (!X) err = 'Chưa tải được bộ ghi Excel. Kiểm tra mạng rồi bấm lại.';
        else if (!t.rows.length) err = 'Máy chủ chưa có số liệu.';
        else {
          const name = 'khoi-ngoai_' + t.from + '_' + t.to + '.xlsx';
          save(X.write(workbook(X, t), { type: 'array', bookType: 'xlsx', compression: true }), name);
          msg = 'Đã tải ' + name + ': ' + n0(t.rows.length) + ' phiên, ' + vn(t.from) + ' – ' + vn(t.to) + '.';
        }
      } catch (x) { err = why(x); }
      busy = ''; draw();
    });
    return load();
  }
  VST.foreignExport = { table: table, sourceOf: sourceOf, workbook: workbook, view: view, mount: mount };
})();
