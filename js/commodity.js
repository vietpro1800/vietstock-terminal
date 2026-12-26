// Khối "Hàng hóa" của trang Vĩ mô: hàm thuần (VST.commodity) — danh mục hàng hóa và cước tàu biển, đọc số từ kho Vĩ mô, tính thay đổi.
// Không DOM, không mạng (kiểm thử: node tests/commodity.test.js). Giao diện: js/commodity-page.js.
(function (root) {
  const VST = root.VST = root.VST || {};
  const DAY = 86400000;

  const GROUPS = [
    { id: 'energy', label: 'Năng lượng' },
    { id: 'metal', label: 'Kim loại' },
    { id: 'fert', label: 'Phân bón' },
    { id: 'agri', label: 'Nông sản' },
    { id: 'ship', label: 'Cước tàu biển' },
  ];

  // Nguồn: tên ngắn, ghi chú độ trễ.
  const SOURCES = {
    eia: { label: 'EIA qua FRED', note: 'Giá giao ngay từng ngày của Cơ quan Thông tin Năng lượng Mỹ (EIA), lấy qua FRED, thường trễ 2–7 ngày.' },
    paxg: { label: 'PAXG, Binance', note: 'Giá PAXG (token vàng 1 ounce) trên Binance, nến ngày.' },
    pink: { label: 'World Bank', note: 'Giá bình quân tháng của World Bank (Pink Sheet, CC BY 4.0), ra đầu tháng sau, không phải giá hiện tại.' },
    usda: { label: 'USDA', note: 'Bình quân tháng của Bộ Nông nghiệp Mỹ (USDA, bộ số liệu Vessel Rates), ra đầu tháng sau, không phải cước hiện tại.' },
    tv: { label: 'TradingView', note: 'Biểu đồ do TradingView phát qua khung nhúng miễn phí của họ, số cuối ngày của Baltic Exchange. Web không đọc hay lưu số trong khung.' },
    bls: { label: 'BLS qua FRED', note: 'Chỉ số giá sản xuất của Cục Thống kê Lao động Mỹ (BLS), lấy qua FRED, ra giữa tháng sau.' },
  };

  // from: eia / bls = mã FRED, pink = mã cột trong pink.ts, usda = cột của bộ số liệu. freq D = giá từng ngày, M = bình quân tháng.
  // from tv: không có số trong bảng, frame = mã trên TradingView, hiện bằng khung nhúng của họ (frameDoc).
  // rel: quan hệ với cổ phiếu [{ s: mã, t: chữ }] — chỉ nêu mối liên hệ (giá bán hay chi phí), không phải gợi ý mua bán.
  const ITEMS = [
    { id: 'brent', g: 'energy', label: 'Dầu Brent', src: 'eia', col: 'DCOILBRENTEU', unit: 'USD/thùng', dp: 2, spec: 'Dầu thô Biển Bắc, giá giao ngay',
      rel: [{ s: ['PVD', 'PVS', 'GAS', 'BSR'], t: 'doanh thu gắn với giá dầu' }, { s: ['PLX', 'OIL'], t: 'giá nhập và bán xăng dầu' }] },
    { id: 'wti', g: 'energy', label: 'Dầu WTI', src: 'eia', col: 'DCOILWTICO', unit: 'USD/thùng', dp: 2, spec: 'Dầu thô Mỹ, giao tại Cushing',
      rel: [{ s: [], t: 'đi sát dầu Brent' }] },
    { id: 'jet', g: 'energy', label: 'Nhiên liệu bay', src: 'eia', col: 'DJFUELUSGULF', unit: 'USD/gallon', dp: 3, spec: 'Dầu hỏa Jet, Vịnh Mỹ',
      rel: [{ s: ['HVN', 'VJC'], t: 'chi phí nhiên liệu' }] },
    { id: 'diesel', g: 'energy', label: 'Dầu diesel', src: 'eia', col: 'DDFUELUSGULF', unit: 'USD/gallon', dp: 3, spec: 'Diesel lưu huỳnh cực thấp, Vịnh Mỹ',
      rel: [{ s: ['BSR'], t: 'giá sản phẩm lọc dầu' }, { s: ['PLX', 'OIL'], t: 'giá nhập và bán xăng dầu' }] },
    { id: 'gas', g: 'energy', label: 'Khí tự nhiên Mỹ', src: 'eia', col: 'DHHNGSP', unit: 'USD/MMBtu', dp: 2, spec: 'Henry Hub, giá giao ngay',
      rel: [{ s: [], t: 'ít tác động trực tiếp tới Việt Nam' }] },
    { id: 'lng', g: 'energy', label: 'Khí LNG Nhật Bản', src: 'pink', col: 'lng', unit: 'USD/MMBtu', dp: 2, spec: 'Giá nhập khẩu tới cảng Nhật Bản; 2 tháng gần nhất là ước tính của World Bank',
      rel: [{ s: ['GAS', 'POW'], t: 'giá LNG nhập khẩu, điện khí LNG' }] },
    { id: 'coal', g: 'energy', label: 'Than nhiệt Úc', src: 'pink', col: 'coal', unit: 'USD/tấn', dp: 1, spec: 'Than nhiệt điện 6.000 kcal/kg, cảng Newcastle',
      rel: [{ s: ['PPC', 'QTP', 'HND'], t: 'chi phí nhiệt điện than' }, { s: ['HT1', 'BCC'], t: 'chi phí xi măng' }] },

    { id: 'gold', g: 'metal', label: 'Vàng', src: 'paxg', unit: 'USD/ounce', dp: 0, spec: 'Token PAXG bám giá vàng giao ngay',
      rel: [{ s: ['PNJ'], t: 'giá vốn và giá bán trang sức' }] },
    { id: 'silver', g: 'metal', label: 'Bạc', src: 'pink', col: 'silver', unit: 'USD/ounce', dp: 2, spec: 'Bạc 99,9%, giá định chiều ở London', rel: [] },
    { id: 'iron', g: 'metal', label: 'Quặng sắt', src: 'pink', col: 'iron', unit: 'USD/tấn khô', dp: 1, spec: 'Quặng 62% Fe, giá tới cảng Trung Quốc',
      rel: [{ s: ['HPG'], t: 'nguyên liệu lò cao' }] },
    { id: 'copper', g: 'metal', label: 'Đồng', src: 'pink', col: 'copper', unit: 'USD/tấn', dp: 0, spec: 'Đồng loại A, sàn LME',
      rel: [{ s: ['GEE'], t: 'nguyên liệu dây cáp điện' }] },
    { id: 'aluminum', g: 'metal', label: 'Nhôm', src: 'pink', col: 'aluminum', unit: 'USD/tấn', dp: 0, spec: 'Nhôm thỏi, sàn LME',
      rel: [{ s: [], t: 'nguyên liệu cáp điện, bao bì, cửa nhôm' }] },
    { id: 'zinc', g: 'metal', label: 'Kẽm', src: 'pink', col: 'zinc', unit: 'USD/tấn', dp: 0, spec: 'Kẽm tinh luyện, sàn LME',
      rel: [{ s: ['HSG', 'NKG'], t: 'nguyên liệu tôn mạ' }] },

    { id: 'urea', g: 'fert', label: 'Phân urê', src: 'pink', col: 'urea', unit: 'USD/tấn', dp: 1, spec: 'Urê hạt, giá xuất khẩu Trung Đông',
      rel: [{ s: ['DPM', 'DCM'], t: 'giá bán' }] },
    { id: 'dap', g: 'fert', label: 'Phân DAP', src: 'pink', col: 'dap', unit: 'USD/tấn', dp: 1, spec: 'Giá xuất khẩu Vịnh Mỹ',
      rel: [{ s: ['DDV', 'LAS', 'DGC'], t: 'giá bán phân lân, hóa chất phốt pho' }] },
    { id: 'potash', g: 'fert', label: 'Phân kali', src: 'pink', col: 'potash', unit: 'USD/tấn', dp: 1, spec: 'Kali clorua hạt, giá tới cảng Brazil',
      rel: [{ s: ['BFC', 'LAS'], t: 'nguyên liệu phân NPK' }] },

    { id: 'ricevn', g: 'agri', label: 'Gạo Việt Nam 5% tấm', src: 'pink', col: 'ricevn', unit: 'USD/tấn', dp: 1, spec: 'Gạo trắng 5% tấm xuất khẩu, khảo sát hằng tuần',
      rel: [{ s: ['LTG', 'PAN'], t: 'giá bán gạo' }] },
    { id: 'robusta', g: 'agri', label: 'Cà phê Robusta', src: 'pink', col: 'robusta', unit: 'USD/kg', dp: 2, spec: 'Giá chỉ báo của Tổ chức Cà phê Quốc tế', rel: [{ s: [], t: 'hàng xuất khẩu lớn, ít mã niêm yết' }] },
    { id: 'rubber', g: 'agri', label: 'Cao su TSR20', src: 'pink', col: 'rubber', unit: 'USD/kg', dp: 2, spec: 'Cao su thiên nhiên TSR20, sàn Singapore',
      rel: [{ s: ['GVR', 'PHR', 'DPR', 'TRC', 'DRI'], t: 'giá bán mủ' }, { s: ['DRC', 'CSM', 'SRC'], t: 'chi phí săm lốp' }] },
    { id: 'sugar', g: 'agri', label: 'Đường thế giới', src: 'pink', col: 'sugar', unit: 'USD/kg', dp: 2, spec: 'Đường thô, giá ngày của Hiệp định Đường Quốc tế',
      rel: [{ s: ['SBT', 'QNS', 'LSS', 'SLS'], t: 'giá bán đường' }] },
    { id: 'maize', g: 'agri', label: 'Ngô', src: 'pink', col: 'maize', unit: 'USD/tấn', dp: 1, spec: 'Ngô vàng số 2 của Mỹ, cảng Vịnh Mỹ',
      rel: [{ s: ['DBC', 'BAF'], t: 'chi phí thức ăn chăn nuôi' }] },
    { id: 'soymeal', g: 'agri', label: 'Khô đậu tương', src: 'pink', col: 'soymeal', unit: 'USD/tấn', dp: 1, spec: 'Khô đậu tương 48% đạm, giá Rotterdam',
      rel: [{ s: ['DBC', 'BAF'], t: 'chi phí thức ăn chăn nuôi' }] },
    { id: 'cotton', g: 'agri', label: 'Bông', src: 'pink', col: 'cotton', unit: 'USD/kg', dp: 2, spec: 'Chỉ số Cotlook A',
      rel: [{ s: ['ADS'], t: 'nguyên liệu sợi' }] },
    { id: 'palm', g: 'agri', label: 'Dầu cọ', src: 'pink', col: 'palm', unit: 'USD/tấn', dp: 0, spec: 'Dầu cọ Malaysia',
      rel: [{ s: ['KDC'], t: 'nguyên liệu dầu ăn' }] },

    { id: 'bdi', g: 'ship', label: 'Chỉ số Baltic Dry (BDI)', src: 'tv', frame: 'INDEX:BDI', unit: 'điểm', dp: 0, spec: 'Giá thuê tàu hàng rời trên các tuyến chính, chở quặng sắt, than, ngũ cốc',
      rel: [{ s: ['VOS', 'VNA'], t: 'giá cước tàu hàng rời' }] },
    { id: 'gulf', g: 'ship', label: 'Tàu hàng rời: Vịnh Mỹ tới Nhật Bản', src: 'usda', col: 'gulf_to_japan', unit: 'USD/tấn', dp: 2, spec: 'Cước tàu chở ngũ cốc rời, tính trên mỗi tấn hàng',
      rel: [{ s: ['VOS', 'VNA'], t: 'giá cước tàu hàng rời' }, { s: ['DBC', 'BAF'], t: 'chi phí nhập ngô, đậu tương' }] },
    { id: 'pnw', g: 'ship', label: 'Tàu hàng rời: Tây Bắc Mỹ tới Nhật Bản', src: 'usda', col: 'pnw_to_japan', unit: 'USD/tấn', dp: 2, spec: 'Cước tàu chở ngũ cốc rời, tính trên mỗi tấn hàng',
      rel: [{ s: ['VOS', 'VNA'], t: 'giá cước tàu hàng rời' }] },
    { id: 'deepsea', g: 'ship', label: 'Chỉ số giá vận tải biển của Mỹ', src: 'bls', col: 'PCU483111483111', unit: 'điểm', dp: 1, spec: 'Mức giá chung của ngành vận tải biển Mỹ (tháng 6/1988 = 100), không phải cước của một tuyến',
      rel: [{ s: ['HAH', 'VOS', 'VNA'], t: 'mặt bằng giá chung, liên hệ gián tiếp' }] },
  ];
  ITEMS.forEach(function (it) { it.freq = ['eia', 'paxg', 'tv'].indexOf(it.src) >= 0 ? 'D' : 'M'; });
  const BY_ID = {};
  ITEMS.forEach(function (it) { BY_ID[it.id] = it; });

  // Chưa có nguồn được phép dùng miễn phí → ghi rõ trên trang, kèm trang chính chủ để tự xem.
  const MISSING = [
    { label: 'Cước container Drewry WCI', why: 'Drewry không cho đăng lại', url: 'https://www.drewry.co.uk/supply-chain-advisors/supply-chain-expertise/world-container-index-assessed-by-drewry' },
    { label: 'Cước container Thượng Hải SCFI', why: 'Sở Giao dịch Vận tải biển Thượng Hải yêu cầu xin phép bằng văn bản', url: 'https://en.sse.net.cn/indices/scfinew.jsp' },
    { label: 'Tôm', why: 'World Bank ngừng cập nhật từ tháng 11/2023', url: '' },
    { label: 'Thép cuộn cán nóng, thép xây dựng, heo hơi, cá tra', why: 'chưa tìm được nguồn mở cập nhật đều', url: '' },
  ];

  // ---------- Đọc số ----------
  // JSON của pink.ts → { at, s: { mã: [[ms đầu tháng, giá]…] } }; hỏng → null.
  function parsePink(body) {
    let j;
    try { j = JSON.parse(body); } catch (e) { return null; }
    const m = j && /^(\d{4})-(\d{2})$/.exec(j.from || '');
    if (!m || !j.s) return null;
    const out = { at: String(j.at || ''), s: {} };
    Object.keys(j.s).forEach(function (k) {
      out.s[k] = (j.s[k] || []).map(function (v, i) { return [Date.UTC(+m[1], +m[2] - 1 + i, 1), v]; })
        .filter(function (p) { return typeof p[1] === 'number' && p[1] > 0; });
    });
    return out;
  }

  // Bộ số liệu Vessel Rates của USDA: [{ date, gulf_to_japan, pnw_to_japan }] → { cột: [[ms, USD/tấn]…] } tăng dần theo tháng; hỏng → null.
  function parseUsda(body) {
    let j;
    try { j = JSON.parse(body); } catch (e) { return null; }
    if (!Array.isArray(j)) return null;
    const out = { gulf_to_japan: [], pnw_to_japan: [] };
    j.forEach(function (r) {
      const m = r && /^(\d{4})-(\d{2})/.exec(r.date || '');
      if (!m) return;
      const t = Date.UTC(+m[1], +m[2] - 1, 1);
      Object.keys(out).forEach(function (k) { const v = parseFloat(r[k]); if (v > 0) out[k].push([t, v]); });
    });
    Object.keys(out).forEach(function (k) { out[k].sort(function (a, b) { return a[0] - b[0]; }); });
    return out.gulf_to_japan.length ? out : null;
  }

  // ---------- Tính ----------
  function monthsBack(t, n) {
    const d = new Date(t), y = d.getUTCFullYear(), m = d.getUTCMonth() - n;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); // 31/3 lùi 1 tháng → 28/2
    return Date.UTC(y, m, Math.min(d.getUTCDate(), last));
  }
  // % thay đổi so với n tháng trước. Chuỗi tháng: đúng tháng đó; chuỗi ngày: phiên gần nhất trước mốc, không cách mốc quá 10 ngày. Thiếu → null.
  function change(s, freq, n) {
    if (!s || !s.length) return null;
    const last = s[s.length - 1], want = monthsBack(last[0], n);
    let p = null;
    for (let i = s.length - 1; i >= 0; i--) if (s[i][0] <= want) { p = s[i]; break; }
    if (!p || !(p[1] > 0) || want - p[0] > (freq === 'D' ? 10 * DAY : 0)) return null;
    return (last[1] / p[1] - 1) * 100;
  }

  // Số cũ bất thường: ngày > 15 ngày, tháng > 100 ngày từ đầu tháng của số liệu (bình thường ra trong ~45 ngày).
  function isOld(t, freq, now) { return now - t > (freq === 'D' ? 15 : 100) * DAY; }

  // Dòng bảng: { it, v, t, d1 (so phiên / kỳ ngay trước), m1, m3, y1, spark: giá 12 tháng gần nhất, old }; chưa có số → { it, v: null }.
  function row(it, s, now) {
    if (!s || !s.length) return { it: it, v: null };
    const n = s.length, last = s[n - 1], from = monthsBack(last[0], 12);
    return { it: it, v: last[1], t: last[0], d1: n > 1 ? (last[1] / s[n - 2][1] - 1) * 100 : null,
      m1: change(s, it.freq, 1), m3: change(s, it.freq, 3), y1: change(s, it.freq, 12),
      spark: s.filter(function (p) { return p[0] >= from; }).map(function (p) { return p[1]; }), old: isOld(last[0], it.freq, now) };
  }

  // Mạnh nhất hai chiều theo 1 tháng, bỏ số cũ: { up: [dòng], down: [dòng] } (mỗi bên tối đa n).
  function movers(rows, n) {
    const ok = rows.filter(function (r) { return r.v != null && r.m1 != null && !r.old; }).sort(function (a, b) { return b.m1 - a.m1; });
    return { up: ok.filter(function (r) { return r.m1 > 0; }).slice(0, n), down: ok.filter(function (r) { return r.m1 < 0; }).reverse().slice(0, n) };
  }

  // Trang nhỏ chứa khung nhúng "Symbol Overview", đúng mã TradingView phát miễn phí (tradingview.com/widget-docs, trang mẫu Indices overview):
  // chỉ đổi mã, ngôn ngữ, màu, mốc thời gian; giữ nguyên dòng ghi nguồn.
  function frameDoc(sym, theme) {
    const cfg = { symbols: [[sym + '|12M']], chartOnly: false, width: '100%', height: '100%', locale: 'vi_VN', colorTheme: theme === 'light' ? 'light' : 'dark',
      autosize: true, showVolume: false, showMA: false, hideDateRanges: false, hideMarketStatus: true, hideSymbolLogo: false, scalePosition: 'right', scaleMode: 'Normal',
      fontFamily: '-apple-system, BlinkMacSystemFont, Trebuchet MS, Roboto, Ubuntu, sans-serif', fontSize: '10', noTimeScale: false, valuesTracking: '1',
      changeMode: 'price-and-percent', chartType: 'area', lineWidth: 2, lineType: 0, dateRanges: ['3m|1D', '12m|1D', '60m|1W', 'all|1M'] };
    return '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{height:100%;margin:0;overflow:hidden}' +
      '.tradingview-widget-container{display:flex;flex-direction:column;height:100%}.tradingview-widget-container__widget{flex:1 1 auto;min-height:0}' +
      '.tradingview-widget-copyright{padding:4px 0;font:12px/1.4 system-ui,sans-serif;text-align:center;color:#868993}.tradingview-widget-copyright a{color:#2962ff;text-decoration:none}</style></head><body>' +
      '<!-- TradingView Widget BEGIN --><div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div>' +
      '<div class="tradingview-widget-copyright"><a href="https://www.tradingview.com/symbols/' + sym.replace(':', '-') + '/" rel="noopener nofollow" target="_blank"><span class="blue-text">Baltic Dry Index</span></a><span class="trademark">&nbsp;by TradingView</span></div>' +
      '<script type="text/javascript" src="https://s3.tradingview.com/external-embedding/embed-widget-symbol-overview.js" async>' + JSON.stringify(cfg) + '<\/script></div><!-- TradingView Widget END --></body></html>';
  }

  VST.commodity = {
    GROUPS: GROUPS, SOURCES: SOURCES, ITEMS: ITEMS, BY_ID: BY_ID, MISSING: MISSING,
    FRED: ITEMS.filter(function (it) { return it.src === 'eia' || it.src === 'bls'; }).map(function (it) { return it.col; }),
    parsePink: parsePink, parseUsda: parseUsda, change: change, row: row, movers: movers, isOld: isOld, monthsBack: monthsBack, frameDoc: frameDoc,
  };
})(typeof window !== 'undefined' ? window : globalThis);
