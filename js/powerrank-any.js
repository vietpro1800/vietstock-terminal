// Xếp hạng cơ bản: tìm mọi mã trên thị trường và chỉ số để lấy báo cáo kỹ thuật, không cần file FiinPro (VST.prAny, thuần, chạy được trong Node).
// Bảng xếp hạng chỉ có mã đã chấm điểm; danh sách này nằm riêng phía trên bảng nên mã chưa chấm không lẫn vào thứ hạng.
//   find(chữ gõ, nguồn, tối đa) → { items: [mã khớp nhưng không hiện trong bảng], more: số mã còn lại }
//   nguồn: { info: VST.universe.info, names: VST.companyNames.all(), indices: [{ symbol, name }],
//            shown: { MÃ: true } đang hiện trong bảng, scored: { MÃ: 'corp' | 'bank' } đã chấm điểm, files: { MÃ: { name, exchange, sector } } có trong file }
//   mỗi mục: { symbol, name, exchange, sector, listed (false = OTC, chưa niêm yết: không có giá), index (true = chỉ số), kind ('corp' | 'bank' | null = chưa chấm) }
//   fund(pe/pb VNDirect, tỷ số ratios.json, giá nghìn đồng) → số cơ bản có sẵn cho báo cáo của mã chưa có file.
window.VST = window.VST || {};

(function () {
  const EX = { hose: 'HOSE', hnx: 'HNX', upcom: 'UPCoM' };
  function fold(x) {
    return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function code(x) { return String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

  // Chỉ số khớp chữ gõ: "VNI", "vn-index", "VN30", "upcom index", "chỉ số".
  function indexHit(ix, c, f) {
    if (f.length >= 5 && 'chi so'.indexOf(f) === 0) return 1;
    const n = code(ix.name), s = ix.symbol, bare = c.replace(/INDEX$/, '');
    if (c === s || c === n || (bare && bare !== 'VN' && bare === s)) return 0;
    return s.indexOf(c) === 0 || n.indexOf(c) === 0 ? 1 : null;
  }

  function find(text, src, max) {
    const f = fold(text).replace(/^(nhom|nganh|ma|co phieu) (?=.)/, ''), c = code(f);
    if (!f) return { items: [], more: 0 };
    const info = src.info || {}, names = src.names || {}, files = src.files || {}, scored = src.scored || {}, shown = src.shown || {};
    const hits = [];
    (src.indices || []).forEach(function (ix, i) {
      const k = c ? indexHit(ix, c, f) : null;
      if (k != null) hits.push({ key: [k, 0, i, ''], it: { symbol: ix.symbol, name: ix.name, exchange: '', sector: 'Chỉ số', index: true, kind: null } });
    });
    const all = Object.assign({}, info, files);
    Object.keys(all).forEach(function (s) {
      if (shown[s]) return;
      const u = info[s] || {}, o = files[s] || {};
      const name = names[s] || o.name || '', sector = u.industry || u.sector || o.sector || '';
      // Thứ tự: đúng mã, đầu mã, đầu một từ trong tên, giữa tên, ngành.
      let k = null;
      if (s === c) k = 0;
      else if (c && s.indexOf(c) === 0 && c.length === f.length) k = 1;
      else if (f.length >= 3) {
        if ((' ' + fold(name)).indexOf(' ' + f) >= 0) k = 2;
        else if (fold(name).indexOf(f) >= 0) k = 3;
        else if (f.length >= 4 && (' ' + fold(sector)).indexOf(' ' + f) >= 0) k = 4;
        else if (f.length >= 5 && 'chung khoan'.indexOf(f) === 0 && sector === 'Dịch vụ tài chính') k = 4; // tên ngành ICB của nhóm chứng khoán
      }
      if (k == null) return;
      const ex = u.exchange || String(o.exchange || '').toLowerCase();
      hits.push({ key: [k, EX[ex] ? 1 : 2, ex === 'hose' ? 0 : 1, s], it: { symbol: s, name: name, exchange: EX[ex] || o.exchange || '', listed: !!EX[ex], sector: sector, index: false, kind: scored[s] || null } });
    });
    hits.sort(function (a, b) {
      for (let i = 0; i < 4; i++) if (a.key[i] !== b.key[i]) return a.key[i] < b.key[i] ? -1 : 1;
      return 0;
    });
    const n = max || 30;
    return { items: hits.slice(0, n).map((h) => h.it), more: Math.max(0, hits.length - n) };
  }

  // val: VST.FundamentalSource.getValuation (P/E, P/B), ratio: getRatios (ROE, số cổ phiếu); thiếu cả hai → null.
  function fund(val, ratio, price) {
    const ok = (v) => v != null && isFinite(v);
    const v = val || {}, r = ratio || {}, p = price * 1000;
    const pe = ok(v.pe) && v.pe > 0 ? v.pe : null, pb = ok(v.pb) && v.pb > 0 ? v.pb : null;
    const out = { pe: pe, pb: pb, eps: pe && p > 0 ? p / pe : null, bvps: pb && p > 0 ? p / pb : null,
      roe: ok(r.roe) && r.roe !== 0 ? r.roe : null, cap: r.shares > 0 && p > 0 ? r.shares * p : null };
    if (pe == null && pb == null && out.roe == null && out.cap == null) return null;
    const day = /^(\d{4})-(\d\d)-(\d\d)/.exec(v.date || '');
    out.note = [pe != null || pb != null ? 'P/E, P/B: ' + (v.source || 'VNDirect') + (day ? ' ' + day[3] + '/' + day[2] + '/' + day[1] : '') : '',
      out.roe != null ? 'ROE: số công bố' + (r.period ? ' kỳ ' + r.period : ' gần nhất') : ''].filter(Boolean).join('; ');
    return out;
  }

  // Có báo "không tải được giá" sau một lượt tải không: asked = mã vừa hỏi, prices = giá đang có của mọi mã, res = kết quả tải nến từng mã.
  // Vài mã đã hủy niêm yết không bao giờ có giá (nguồn trả lời "không có dữ liệu", lỗi không có kind) thì không báo; dòng thông tin đã đếm "… mã chưa có giá".
  function priceFail(asked, prices, res) {
    if (!asked.length || asked.some((s) => prices[s] > 0)) return null;
    const errs = asked.map((s) => (res[s] || {}).error).filter(Boolean);
    const net = errs.filter((e) => e.kind || e.name !== 'DataError');
    if (!Object.keys(prices).some((s) => prices[s] > 0)) return { text: 'Không tải được giá cổ phiếu, phần định giá tạm tính 0 điểm.', error: net[0] || errs[0] };
    return net.length * 2 >= asked.length ? { text: 'Chưa tải được giá của ' + asked.length + ' mã, phần định giá của các mã này tạm tính 0 điểm.', error: net[0] } : null;
  }

  VST.prAny = { find: find, fund: fund, fold: fold, priceFail: priceFail };
})();
