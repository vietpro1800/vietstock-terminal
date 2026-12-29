// Máy chủ Supabase giả (trong bộ nhớ) + bộ file FiinPro giả lập cho kiểm thử và trang xem thử phần "Xem số liệu có sẵn" của Xếp hạng cơ bản.
// Luật đọc / ghi chép theo RLS thật ở mục 5, 6b, 12 supabase/schema.sql. Mọi con số là số giả.
(function (root) {
  const SECTORS = { 'Ngân hàng': ['VCB', 'BID', 'CTG', 'TCB', 'MBB', 'ACB'], 'Tài nguyên Cơ bản': ['HPG', 'HSG', 'NKG', 'TLH', 'SMC'],
    'Hóa chất': ['GVR', 'DGC', 'DCM', 'DPM', 'BFC'], 'Bán lẻ': ['MWG', 'FRT', 'DGW', 'PET'], 'Công nghệ Thông tin': ['FPT', 'CMG', 'ELC', 'ITD'],
    'Thực phẩm và đồ uống': ['VNM', 'MSN', 'SAB', 'QNS', 'KDC'], 'Bất động sản': ['VHM', 'KDH', 'NLG', 'DXG', 'PDR'] };
  const CORP = [['rev', '1. Doanh thu bán hàng và cung cấp dịch vụ', 1000, 1], ['gp', '5. Lợi nhuận gộp về bán hàng và cung cấp dịch vụ', 220, 1], ['sell', '9. Chi phí bán hàng', -40, 1],
    ['admin', '10. Chi phí quản lý doanh nghiệp', -30, 1], ['int', '7.1. Trong đó: Chi phí lãi vay', -15, 1], ['ni', '18. Lợi nhuận sau thuế thu nhập doanh nghiệp', 110, 1],
    ['ta', 'A. TỔNG CỘNG TÀI SẢN', 2000], ['ca', 'I. TÀI SẢN NGẮN HẠN', 1100], ['inv', '4. Hàng tồn kho, ròng', 320], ['tl', 'I. NỢ PHẢI TRẢ', 900], ['cl', '1. Nợ ngắn hạn', 600],
    ['ll', '2. Nợ dài hạn', 300], ['eq', 'II. VỐN CHỦ SỞ HỮU', 1100]];
  const PER = [[2021, 0], [2022, 0], [2023, 0], [2024, 0], [2025, 0], [2025, 1], [2025, 2], [2025, 3], [2025, 4], [2026, 1], [2026, 2], [2026, 3]];

  // Bảng kiểu xuất FiinPro. bank: tên chỉ tiêu ngân hàng (lấy từ VST.powerrank.MODELS.bank).
  function table(kind) {
    const fields = kind === 'corp' ? CORP : root.VST.powerrank.MODELS.bank.FIELDS.filter((f) => !f.noPeriod).map((f, i) => [f.key, f.label, 100 + 37 * (i % 9), f.is ? 1 : 0]);
    const cols = [];
    fields.forEach((f) => PER.forEach((p) => cols.push([f, p])));
    const rows = [['Số giả lập'], ['STT', 'Mã', 'Tên công ty', 'Sàn', 'Phân ngành - ICB L2'].concat(cols.map(([f, p]) => f[1] + '\nHợp nhất\nQuý: ' + (p[1] ? 'Q' + p[1] : 'Hàng năm') + '\nNăm: ' + p[0] + '\nĐơn vị: VND'), ['Số cổ phiếu lưu hành\nĐơn vị: Cổ phiếu'])];
    let n = 0;
    Object.keys(SECTORS).forEach(function (sec) {
      if ((kind === 'bank') !== (sec === 'Ngân hàng')) return;
      SECTORS[sec].forEach(function (sym) {
        n++;
        rows.push([n, sym, 'Công ty giả lập ' + sym, sym === 'TLH' ? 'HNX' : 'HOSE', sec].concat(cols.map(function ([f, p], j) {
          const wob = 1 + 0.25 * Math.sin(n * 2.3 + f[0].length + f[2]) + 0.04 * Math.cos(j * n);
          return Math.round(f[2] * 1e9 * wob * Math.pow(1.02 + (n % 5) * 0.04, p[0] - 2021) * (0.5 + (n % 7)) * (f[3] && p[1] ? 0.25 : 1));
        }), [2e8 + n * 1e7]));
      });
    });
    return rows;
  }
  // File công ty chứng khoán (mẫu xuất theo quý): tên chỉ tiêu như FiinPro, dòng lỗ FVTPL ghi số âm. skip = các chỉ tiêu bỏ khỏi file.
  // Như file thật: lẫn doanh nghiệp ngành khác (ô riêng của ngành chứng khoán để trống) và mã OTC.
  const SEC = [['rev', 'I. DOANH THU HOẠT ĐỘNG', 3000, 1], ['fvG', '1.1. Lãi từ các tài sản tài chính ghi nhận thông qua lãi/lỗ ( FVTPL)', 1300, 1], ['lend', '1.3. Lãi từ các khoản cho vay và phải thu', 1000, 1],
    ['brok', '1.6. Doanh thu nghiệp vụ môi giới chứng khoán', 400, 1], ['fvL', '2.1. Lỗ các tài sản tài chính ghi nhận thông qua lãi lỗ (FVTPL)', -500, 1], ['x', '2.7. Chi phí nghiệp vụ môi giới chứng khoán', -280, 1],
    ['ni', 'XI. LỢI NHUẬN SAU THUẾ', 1100, 1], ['fv', '1.2. Các tài sản tài chính ghi nhận thông qua lãi lỗ (FVTPL)', 40000], ['loans', '1.4. Các khoản cho vay', 34000], ['tl', 'C. NỢ PHẢI TRẢ', 60000], ['eq', 'D. VỐN CHỦ SỞ HỮU', 32000]];
  const SEC_PER = [[2025, 1], [2025, 2], [2025, 3], [2025, 4], [2026, 1], [2026, 2], [2026, 3]];
  const SEC_CO = [['SSI', 'CTCP Chứng khoán SSI', 1, 2.4e9], ['VND', 'CTCP Chứng khoán VNDIRECT', 0.5, 1.5e9], ['HCM', 'CTCP Chứng khoán Thành phố Hồ Chí Minh', 0.35, 1e9],
    ['ACBS', 'CTCP Chứng khoán ACB', 0.4, 1.3e9, 'OTC'], ['HPG', 'CTCP Tập đoàn Hòa Phát', 9, 7e9, 'HOSE', 1]];
  function secTable(skip) {
    const cols = [];
    SEC.filter((f) => (skip || []).indexOf(f[0]) < 0).forEach((f) => SEC_PER.forEach((p) => cols.push([f, p])));
    return [['Số giả lập'], ['STT', 'Mã', 'Tên công ty', 'Sàn', 'Phân ngành - ICB L2'].concat(cols.map(([f, p]) => f[1] + '\nHợp nhất\nQuý: Q' + p[1] + '\nNăm: ' + p[0] + '\nĐơn vị: VND'), ['Số cổ phiếu lưu hành'])]
      .concat(SEC_CO.map((c, i) => [i + 1, c[0], c[1], c[4] || 'HOSE', 'Dịch vụ tài chính'].concat(cols.map(([f, p]) => c[5] && /^(fvG|lend|brok|fvL|loans|x|fv)$/.test(f[0]) ? null : f[2] * 1e9 * c[2] * (1 + 0.1 * (p[0] - 2025) + 0.02 * p[1])), [c[3]])));
  }
  function csv(rows) { return '\ufeff' + rows.map((r) => r.map((c) => (typeof c === 'number' ? c : '"' + String(c).replace(/"/g, '""') + '"')).join(',')).join('\n'); }

  function makeDb() {
    const day = (d) => '2026-12-' + d + 'T02:00:00Z';
    const all = ['overview', 'dashboard', 'priceboard', 'heatmap', 'powerrank', 'rrg', 'quant', 'paper', 'reader', 'macro', 'forex', 'crypto', 'us', 'temple'];
    const p = (id, email, role, status, pages, on) => ({ id: id, email: email, role: role, status: status, created_at: day(10 + Number(id)), pages: pages, powerrank_data: on });
    return {
      profiles: [p('1', 'quan-tri@example.com', 'admin', 'active', all, true), p('2', 'lan@example.com', 'user', 'active', all, true),
        p('3', 'minh.nguyen.ten.dai@example.com', 'user', 'active', all, true), p('4', 'khong-xep-hang@example.com', 'user', 'active', all.filter((x) => x !== 'powerrank'), true),
        p('5', 'da-khoa@example.com', 'user', 'locked', all, true)],
      page_defaults: [{ id: true, pages: all, powerrank_data: true }],
      objects: {}, // đường dẫn → Blob
      log: [],
    };
  }

  // Bộ file admin đã nạp từ trước (chưa có bản xem trong shared/).
  function seedFiles(db, savedAt, sec) {
    const files = [['Doanh nghiệp.csv', 'corp'], ['Ngân hàng.csv', 'bank']].concat(sec ? [['Chứng khoán.csv', 'sec']] : []).map(function (f, i) {
      const path = 'files/' + savedAt + '-' + i + '.csv';
      db.objects[path] = new Blob([csv(f[1] === 'sec' ? secTable() : table(f[1]))]);
      return { name: f[0], path: path, size: db.objects[path].size };
    });
    db.objects['manifest.json'] = new Blob([JSON.stringify({ v: 1, savedAt: savedAt, files: files })]);
    db.objects['snowflake.json'] = new Blob(['{}']);
  }

  function client(db, uid) {
    const me = () => db.profiles.find((p) => p.id === uid) || {};
    const admin = () => me().role === 'admin' && me().status === 'active';
    const read = (n) => admin() || (n.indexOf('shared/') === 0 && me().status === 'active' && me().powerrank_data && me().pages.indexOf('powerrank') >= 0);
    const deny = { error: { message: 'new row violates row-level security policy' } };
    const copy = (x) => JSON.parse(JSON.stringify(x));
    const storage = {
      list: async function (dir, o) {
        const pre = dir ? dir + '/' : '';
        return { data: Object.keys(db.objects).filter((n) => read(n) && n.indexOf(pre) === 0 && n.slice(pre.length).indexOf('/') < 0 && n.indexOf((o && o.search) || '') >= 0).map((n) => ({ name: n.slice(pre.length) })) };
      },
      download: async function (n) { db.log.push('get ' + n); return db.objects[n] && read(n) ? { data: db.objects[n] } : { error: { message: 'Object not found' } }; },
      // Chép ra Blob riêng như máy chủ thật: Blob của khung đã đóng thì trình duyệt không đọc được nữa.
      upload: async function (n, b) { if (!admin()) return deny; db.log.push('put ' + n); db.objects[n] = new Blob([await b.arrayBuffer()]); return { data: {} }; },
      remove: async function (ns) { if (admin()) ns.forEach((n) => { db.log.push('del ' + n); delete db.objects[n]; }); return { data: [] }; },
    };
    function from(t) {
      let patch = null, one = false;
      const cond = [];
      const q = {
        select: () => q, order: () => q, update: (x) => { patch = x; return q; },
        eq: (k, v) => { cond.push((r) => r[k] === v); return q; }, neq: (k, v) => { cond.push((r) => r[k] !== v); return q; },
        single: () => { one = true; return q; }, maybeSingle: () => { one = true; return q; },
        then: function (ok, no) {
          return new Promise((r) => setTimeout(r, 30)).then(function () {
            const rows = db[t].filter((r) => (admin() || (t === 'profiles' && !patch && r.id === uid)) && cond.every((f) => f(r)));
            if (patch) rows.forEach((r) => Object.assign(r, copy(patch)));
            if (one && !rows.length) return { data: null, error: patch ? { message: 'no rows' } : null };
            return { data: copy(one ? rows[0] : rows), error: null };
          }).then(ok, no);
        },
      };
      return q;
    }
    const rpc = async (fn) => {
      if (fn === 'account_logins' && db.logins) return { data: admin() ? copy(db.logins) : [], error: null };
      // Khối "Kết nối Claude" (js/mcp-key.js): mã giả, không dùng được ở đâu.
      if (fn === 'mcp_key_info') return { data: admin() && db.mcp ? [copy(db.mcp)] : [], error: null };
      if (fn === 'mcp_new_key') { db.mcp = { created_at: new Date().toISOString(), last_at: null, today_n: 0 }; return { data: 'tc' + '0123456789ab'.repeat(4), error: null }; }
      if (fn === 'mcp_key_off') { db.mcp = null; return { data: null, error: null }; }
      return { error: { message: 'no function' } };
    };
    return { from: from, rpc: rpc, storage: { from: () => storage }, auth: { onAuthStateChange: () => {}, getSession: async () => ({ data: {} }) } };
  }

  const out = { makeDb: makeDb, seedFiles: seedFiles, client: client, table: table, secTable: secTable };
  if (typeof module !== 'undefined' && module.exports) module.exports = out; else root.PR_SAMPLE = out;
})(typeof window !== 'undefined' ? window : globalThis);
