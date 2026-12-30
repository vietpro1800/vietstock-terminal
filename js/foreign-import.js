// Khối "Lịch sử khối ngoại" ở trang Quản trị: chọn một hay nhiều file FiinProX (Thống kê giá, Nước ngoài, từng sàn), web đọc ngay trên máy rồi chỉ gửi các con số lên bảng foreign_flow
// (hàm SQL foreign_import, chỉ quản trị gọi được, mục 23 supabase/schema.sql). File gốc không rời khỏi máy. Nạp lại, chồng ngày đều được: trùng thì bỏ qua, số khác thì ghi đè;
// các phiên máy chủ tự thêm từ VNDirect nằm riêng nên không bị đụng.
//   VST.foreignImport.combine([{ name, sheets: [hàng] }]) → { rows, files, clash } (thuần, có kiểm thử); .view(info) → câu trạng thái; .mount(ô, client)
(function () {
  const VST = (window.VST = window.VST || {});
  const F = VST.foreignFlow, NAME = { HOSE: 'HSX', HNX: 'HNX', UPCOM: 'UPCoM' };
  const CHUNK = 3000;
  const esc = (s) => VST.escapeHtml(s);
  const vn = (d) => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '');
  const n0 = (v) => (+v || 0).toLocaleString('vi-VN');

  // Gộp các file: cùng ngày cùng sàn thì giữ dòng đọc trước; hai file ghi khác nhau thì đếm vào clash.
  function combine(files) {
    const by = {}, rows = [], out = [];
    let clash = 0;
    files.forEach(function (f) {
      let best = null, err = 'File không có số liệu.';
      (f.sheets || []).forEach(function (s) {
        const r = F.parseSheet(s, { board: boardIn(f.name) });
        if (r.error) { if (!best) err = r.error; return; }
        if (!best) best = { rows: [], boards: {}, zero: 0, partial: 0, dup: 0 };
        best.rows = best.rows.concat(r.rows); Object.assign(best.boards, r.boards); best.zero += r.zero; best.partial += r.partial; best.dup += r.dup;
      });
      if (!best) { out.push({ name: f.name, error: f.error || err }); return; }
      best.rows.forEach(function (r) {
        const k = r[0] + r[1], o = by[k];
        if (!o) { by[k] = r; rows.push(r); } else if (Math.abs(o[2] - r[2]) > 1e6 || Math.abs(o[3] - r[3]) > 1e6) clash++;
      });
      out.push({ name: f.name, boards: best.boards, zero: best.zero, partial: best.partial, dup: best.dup });
    });
    rows.sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1));
    return { rows: rows, files: out, clash: clash };
  }
  function boardIn(name) { const m = /vn-?index|hnx-?index|upcom-?index|hose|hsx|hnx|upcom/i.exec(String(name || '')); return m ? F.boardOf(m[0]) : null; }

  // info: undefined = máy chủ chưa có phần này; kết quả foreign_info → { state, lines: [chữ] }.
  function view(info) {
    if (!info) return { state: 'none', lines: ['Máy chủ chưa bật phần này.'] };
    const l = info.src || [], j = info.job || {}, by = {};
    l.forEach((x) => { (by[x.src] = by[x.src] || []).push(x); });
    const list = (a) => ['HOSE', 'HNX', 'UPCOM'].map((e) => (a || []).find((x) => x.ex === e)).filter(Boolean).map((x) => NAME[x.ex] + ' ' + n0(x.n) + ' phiên, ' + vn(x.lo) + ' – ' + vn(x.hi)).join('; ');
    const at = j.ok_at ? new Date(j.ok_at) : null, two = (v) => String(v).padStart(2, '0');
    return {
      state: j.fails > 2 ? 'off' : 'on',
      lines: ['File Fiin: ' + (by.fiin ? list(by.fiin) : 'chưa nạp file nào') + '.', 'Máy chủ tự lấy từ VNDirect: ' + (by.vnd ? list(by.vnd) : 'chưa có') + '.',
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
  async function readFile(X, file) {
    try {
      // Bảng CSV: giữ nguyên chữ, để ngày 05/03 không bị hiểu thành tháng 5.
      const wb = /\.(csv|txt)$/i.test(file.name) ? X.read(await file.text(), { type: 'string', raw: true }) : X.read(await file.arrayBuffer(), { type: 'array' });
      return { name: file.name, sheets: wb.SheetNames.map((n) => X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null })) };
    } catch (e) { return { name: file.name, sheets: [], error: 'Không mở được file này.' }; }
  }

  function mount(el, client) {
    let info, got = null, busy = '', msg = '', err = '';
    const why = (e) => (VST.auth ? VST.auth.errorMessage(e) : 'Có lỗi, thử lại.');
    function draw() {
      const v = view(info);
      el.innerHTML = '<p class="mk-s' + (v.state === 'on' ? ' is-on' : '') + '"><i class="seen-dot" aria-hidden="true"></i>' + v.lines.map(esc).join('<br>') + '</p>' +
        (err ? '<p class="mk-e" role="alert">' + esc(err) + '</p>' : '') + (msg ? '<p class="fi-ok" role="status">' + esc(msg) + '</p>' : '') +
        (got ? '<ul class="fi-list">' + got.files.map((f) => '<li><b>' + esc(f.name) + '</b><br>' + (f.error ? '<span class="down">' + esc(f.error) + '</span>'
          : Object.keys(f.boards).map((k) => NAME[k] + ': ' + n0(f.boards[k].n) + ' phiên, ' + vn(f.boards[k].from) + ' – ' + vn(f.boards[k].to)).join('; ') +
            (f.zero ? ' · bỏ ' + n0(f.zero) + ' ngày trống hoặc bằng 0' : '') + (f.partial ? ' · bỏ ' + n0(f.partial) + ' ngày Fiin ghi thiếu (web dùng VNDirect)' : '')) + '</li>').join('') + '</ul>' +
          (got.clash ? '<p class="mk-e">' + n0(got.clash) + ' phiên hai file ghi khác nhau, web giữ số của file chọn trước.</p>' : '') : '') +
        (v.state === 'none' ? '' : '<div class="mk-b"><label class="btn btn-sm' + (got && got.rows.length ? '' : ' btn-primary') + '">Chọn file<input type="file" multiple accept=".xlsx,.xls,.csv" class="sr-only"' + (busy ? ' disabled' : '') + '></label>' +
          (got && got.rows.length ? '<button type="button" class="btn btn-sm btn-primary" data-a="send"' + (busy ? ' disabled' : '') + '>Nạp ' + n0(got.rows.length) + ' dòng</button>' : '') +
          (busy ? '<span class="dim small" role="status">' + esc(busy) + '</span>' : '') + '</div>');
    }
    async function load() {
      const r = await client.rpc('foreign_info');
      if (r.error) { info = undefined; if (!/PGRST202|42883/.test(r.error.code || '')) err = why(r.error); } else info = r.data;
      draw();
    }
    el.addEventListener('change', async function (e) {
      if (e.target.type !== 'file' || !e.target.files.length) return;
      const files = Array.from(e.target.files);
      got = null; msg = ''; err = ''; busy = 'Đang đọc file…'; draw();
      try {
        const X = await loadXlsx(), list = [];
        for (const f of files) list.push(await readFile(X, f));
        got = combine(list);
      } catch (x) { err = 'Chưa tải được bộ đọc Excel. Kiểm tra mạng rồi chọn lại.'; }
      busy = ''; draw();
    });
    el.addEventListener('click', async function (e) {
      if (!e.target.closest('[data-a="send"]') || busy || !got) return;
      const sum = { added: 0, changed: 0, same: 0, skipped: 0 }, all = got.rows;
      err = '';
      try {
        for (let i = 0; i < all.length; i += CHUNK) {
          busy = 'Đang nạp ' + n0(Math.min(i + CHUNK, all.length)) + ' / ' + n0(all.length) + '…'; draw();
          const r = await client.rpc('foreign_import', { p_rows: all.slice(i, i + CHUNK) });
          if (r.error) throw r.error;
          Object.keys(sum).forEach((k) => { sum[k] += (r.data && r.data[k]) || 0; });
        }
        got = null;
        msg = 'Xong: thêm ' + n0(sum.added) + ' dòng, sửa ' + n0(sum.changed) + ', trùng ' + n0(sum.same) + (sum.skipped ? ', bỏ ' + n0(sum.skipped) : '') + '.';
      } catch (x) { err = 'Mới nạp được một phần. ' + why(x) + ' Bấm Nạp lại, phần đã vào sẽ không bị trùng.'; }
      busy = '';
      await load();
    });
    return load();
  }
  VST.foreignImport = { combine: combine, view: view, mount: mount };
})();
