// Cấu hình chung cho toàn ứng dụng.
window.VST = window.VST || {};

// Phần khối lượng cả phiên đã khớp theo giờ VN (cộng dồn, 0–1): đo từ nến 15 phút của VN-Index 7 phiên 12/2026.
// Khối lượng không đều theo giờ: ~43% khớp buổi sáng, 14:15–14:30 sôi động, ATC (khớp lúc 14:45) ~11%.
// Dùng để ước tính KL cả phiên khi phiên đang diễn ra (trang Hôm nay, thẻ Hội chẩn): KL cả phiên ≈ KL đến giờ / phần này.
// Mỗi điểm [phút từ 0:00 giờ VN, phần đã khớp]; giữa hai điểm nội suy tuyến tính; từ 14:45 (đã khớp ATC) = 1.
VST.VOL_CURVE = [
  [540, 0], [555, 0.03], [570, 0.084], [585, 0.139], [600, 0.188], [615, 0.233], [630, 0.279], [645, 0.33],
  [660, 0.363], [675, 0.4], [690, 0.428], [780, 0.428], [795, 0.494], [810, 0.558], [825, 0.616],
  [840, 0.677], [855, 0.746], [870, 0.888], [885, 0.888],
];

VST.config = {
  defaultSymbol: 'HPG',

  // Chu kỳ tự làm mới (ms).
  refreshMs: 30000,

  // Khung ứng dụng kiểm tra có phiên bản web mới không (ms); cũng kiểm tra khi quay lại tab (tối đa 1 lần/phút).
  versionCheckMs: 300000,

  // Số request gọi song song mỗi nhóm.
  batchSize: 4,

  // 20 mã vốn hóa lớn cho bảng giá.
  boardSymbols: [
    'VCB', 'BID', 'CTG', 'TCB', 'VPB', 'MBB', 'ACB', 'STB', 'SSI', 'HPG',
    'VHM', 'VIC', 'VNM', 'FPT', 'MSN', 'MWG', 'GAS', 'SAB', 'VJC', 'PLX',
  ],

  // Vàng miếng SJC trong nước: lịch sử giá niêm yết từng ngày (VST.SjcGoldSource).
  sjcGold: { url: 'https://raw.githubusercontent.com/andy-nguyen-21/gold-market-data-vietnam/main/sjc_gold_prices.csv', refreshMs: 3 * 3600000 },

  // Tài sản thế giới xem chung biểu đồ kỹ thuật, dữ liệu từ Binance (public, không cần khóa).
  // pair: cặp trên Binance; decimals: số chữ số thập phân khi hiển thị giá (USD).
  // Vàng dùng PAXG (1 token = 1 ounce vàng London) làm đại diện cho XAU/USD;
  // EUR/USD lấy từ cặp EURUSDT nên có thể lệch nhẹ so với tỷ giá liên ngân hàng.
  // news: từ khóa lọc tin tức (tab Tin tức), không phân biệt hoa thường; từ đầu tiên dùng để tìm trên Google Tin tức.
  globalAssets: [
    { symbol: 'XAUUSD', label: 'Vàng', name: 'Vàng (USD/ounce)', pair: 'PAXGUSDT', decimals: 2, aliases: ['XAU', 'GOLD', 'VANG'], news: ['giá vàng', 'vàng thế giới', 'vàng miếng', 'vàng nhẫn'] },
    { symbol: 'BTCUSD', label: 'Bitcoin', name: 'Bitcoin (USD)', pair: 'BTCUSDT', decimals: 2, aliases: ['BTC', 'BITCOIN'], news: ['bitcoin', 'BTC', 'tiền số', 'tiền mã hóa'] },
    { symbol: 'ETHUSD', label: 'Ethereum', name: 'Ethereum (USD)', pair: 'ETHUSDT', decimals: 2, aliases: ['ETH'], news: ['ethereum', 'ETH'] },
    { symbol: 'EURUSD', label: 'EUR/USD', name: 'Tỷ giá EUR/USD', pair: 'EURUSDT', decimals: 4, aliases: ['EUR'], news: ['tỷ giá EUR', 'đồng euro', 'EUR/USD'] },
  ],

  // Hợp đồng tương lai chỉ số VN30 (phái sinh). Nến ngày lấy cùng nguồn VNDirect với mã liên tục VN30F1M/VN30F2M
  // (tự chuyển sang hợp đồng mới khi đáo hạn). Giá theo điểm chỉ số, không chia 1000.
  // Dùng cho biểu đồ, Backtest, Cảnh báo, Danh mục giả lập; không có trong bảng giá/sổ lệnh SSI (mã hợp đồng thật khác).
  // Ước tính phí: multiplier đồng/điểm; margin tỷ lệ ký quỹ (gồm phần CTCK cộng thêm, tùy công ty);
  // feePerContract phí CTCK + Sở + VSDC mỗi hợp đồng mỗi chiều; taxRate thuế 0,1% tính trên giá trị ký quỹ / 2.
  derivatives: {
    multiplier: 100000,
    margin: 0.2,
    feePerContract: 20000,
    taxRate: 0.001,
    contracts: [
      { symbol: 'VN30F1M', name: 'HĐTL VN30 tháng gần nhất' },
      { symbol: 'VN30F2M', name: 'HĐTL VN30 tháng kế tiếp' },
    ],
    underlying: 'VN30',     // chỉ số cơ sở (chiến lược 51 basis = giá HĐTL − chỉ số này)
    intradayDays: 365,      // chiến lược trong ngày (52 ORB): tải nến phút tối đa N ngày gần nhất (nguồn giữ lịch sử phút có hạn)
  },

  // Trang Chứng quyền & Phái sinh (warrants.html): days nến ngày tải cho mã CW và mã cơ sở (đủ tính biến động 60 phiên), rate lãi suất
  // dùng định giá, fee / tax phí môi giới mỗi chiều và thuế bán của máy tính kịch bản, futuresDays lịch sử basis, dividend lợi suất cổ tức rổ VN30.
  warrants: { days: 130, studyDays: 400, batchSize: 12, rate: 0.045, refreshMs: 300000, fee: 0.0015, tax: 0.001, futuresDays: 1130, futuresRate: 0.045, dividend: 0.015,
    // cổ phiếu cơ sở đang có chứng quyền (thẻ Chứng quyền ở Tổng quan mã); cập nhật khi HOSE đổi danh sách
    unders: ['ACB', 'FPT', 'HDB', 'HPG', 'LPB', 'MBB', 'MSN', 'MWG', 'SHB', 'SSB', 'STB', 'TCB', 'TPB', 'VHM', 'VIB', 'VIC', 'VJC', 'VNM', 'VPB', 'VRE'] },

  // Khung thời gian: resolution gửi lên API và số ngày lịch sử cần tải.
  timeframes: {
    // short: nhãn nút trên thanh công cụ Đồ thị kỹ thuật; label: tên đầy đủ.
    '1': { label: '1 phút', short: '1p', resolution: '1', days: 3, intraday: true },
    '5': { label: '5 phút', short: '5p', resolution: '5', days: 10, intraday: true },
    '15': { label: '15 phút', short: '15p', resolution: '15', days: 20, intraday: true },
    '30': { label: '30 phút', short: '30p', resolution: '30', days: 45, intraday: true },
    '60': { label: '1 giờ', short: '1G', resolution: '60', days: 90, intraday: true },
    'D': { label: 'Ngày', short: 'Ngày', resolution: 'D', days: 365 * 3 },
    'W': { label: 'Tuần', short: 'Tuần', resolution: 'D', days: 365 * 10, aggregate: 'week' },
    'M': { label: 'Tháng', short: 'Tháng', resolution: 'D', days: 365 * 20, aggregate: 'month' },
  },
  defaultTimeframe: 'D',

  // Trang backtest.
  backtest: {
    indexSymbol: 'VNINDEX',   // mã chỉ số để so sánh
    defaultCapital: 100000000, // 100 triệu đồng
    warmupDays: 450,          // tải thêm ~15 tháng trước ngày bắt đầu để MA200 có giá trị ngay
  },

  // Tab "Hôm nay" của Quant VN (js/daily-page.js, luật ở js/edge.js): top mã đang báo điểm mua, lọc lại mỗi lần mở tab.
  daily: {
    days: 400,              // nến ngày tải về (lịch): đủ đỉnh 1 năm (250 phiên) cho VST.edge
    checkSessions: 60,      // số phiên gần nhất để xem luật còn hơn mức chung không (E.recent)
    checkHold: 10,          // giữ bao nhiêu phiên khi đo
    prefilterValue: 2e9,    // rổ mã tải nến: GTGD phiên đã chốt gần nhất từ 2 tỷ đồng (điều kiện thật: TB 20 phiên ≥ 5 tỷ, VST.edge.RULE)
    maxPicks: 10,           // số mã Điểm mua hiện tối đa
    maxWatch: 8,            // số mã Theo dõi
    maxChase: 8,            // số mã ở dòng "Đừng đuổi"
    minSessionFrac: 0.15,   // ước tính KL cả phiên: phần KL đã khớp tối thiểu 15% (theo VST.VOL_CURVE)
    batchSize: 10,
    refreshMs: 300000,      // tự lọc lại 5 phút/lần trong giờ giao dịch khi trang đang hiện
  },

  // Tab "Mua gì ngày mai" của Quant VN (js/tomorrow.js): dùng chung rổ mã, số ngày nến với tab Hôm nay (daily).
  tomorrow: {
    perGroup: 8,            // tối đa 8 mã mỗi tiêu chí
  },

  // Trang cảnh báo Mua/Bán theo chiến lược (signals.html, js/signals.js). Chiến lược lấy từ js/backtest.js.
  signals: {
    // Phạm vi quét. featured = VST.config.heatmap.featured; vn30/hnx30 = rổ trong VST.config.priceboard.groups;
    // watchlist = danh mục theo dõi chung (Bảng giá "Danh mục của tôi" = Đồ thị kỹ thuật); hose/all = cả sàn (tải lâu).
    scopes: [
      { id: 'featured', label: 'Mã nổi bật' },
      { id: 'vn30', label: 'VN30' },
      { id: 'hnx30', label: 'HNX30' },
      { id: 'derivatives', label: 'Phái sinh (VN30F1M, VN30F2M)' },
      { id: 'watchlist', label: 'Danh mục theo dõi của tôi' },
      { id: 'hose', label: 'Toàn sàn HOSE' },
      { id: 'all', label: 'Toàn thị trường' },
    ],
    defaultScope: 'featured',
    windows: [5, 10, 20, 60], // tín hiệu trong N phiên gần nhất
    defaultWindow: 10,
    defaultStrategies: ['retest', 'calmHigh'], // hai chiến lược còn hơn mức chung sau phí khi soát trên giá thật (js/strategy-facts.js)
    batchSize: 10,
    refreshMs: 300000,  // tự quét lại trong giờ giao dịch (9:00–15:00, thứ Hai–thứ Sáu)
    realtimeMax: 400,   // số mã nhận giá khớp realtime
  },

  // Trang danh mục giả lập (paper.html): mua/bán theo chiến lược của js/backtest.js, theo dõi lãi/lỗ.
  // Cấu hình mỗi danh mục lưu ở bảng paper_portfolios (Supabase); giao dịch tính lại từ dữ liệu giá.
  paper: {
    maxSymbols: 10,          // số mã tối đa mỗi danh mục (vốn chia đều)
    maxPortfolios: 20,       // khớp với giới hạn trong supabase/schema.sql
    defaultCapital: 100000000,
    refreshMs: 120000,       // tải lại nến ngày (giá vị thế cập nhật realtime qua bảng giá SSI)
  },

  // Tab Giải đấu của Danh mục giả lập (js/contest.js luật chơi, js/contest-page.js giao diện).
  contest: {
    refreshMs: 120000,       // tải lại người chơi, lệnh và nến ngày của mùa đang diễn ra
    pastSeasons: 12,         // số mùa cũ tối đa tính hạng/huy hiệu trong hồ sơ nhà đầu tư
  },

  // Trang RRG (sức mạnh tương đối ngành).
  rrg: {
    benchmark: 'VNINDEX',
    days: 550,     // số ngày lịch sử tải về (đủ cho khung tuần)
    batchSize: 10, // số request song song khi tải toàn bộ ~1500 mã
    // Danh sách mã & ngành: toàn bộ HOSE/HNX/UPCoM trong js/universe.js (VST.universe.sectors).
    // Lọc thanh khoản: GTGD trung bình 20 phiên (tỷ đồng) tối thiểu để mã được tính vào chỉ số ngành
    // và hiện trong danh sách mã của ngành (bỏ mã gần như không giao dịch, gây nhiễu).
    liquidity: [0, 1, 5, 20],
    defaultLiquidity: 1,
    maxShown: 30, // khi xem một ngành: chỉ bật sẵn trên biểu đồ N mã thanh khoản cao nhất
    tails: [4, 8, 12, 20],
    defaultTail: 8,
    // Thanh thời gian (xem lùi như RRG của StockCharts): lùi tối đa maxBack kỳ; nút ▶ bắt đầu từ playFrom kỳ trước, mỗi kỳ playMs ms.
    maxBack: 120,
    playFrom: 40,
    playMs: 600,
    // ratio: chu kỳ SMA của RS-Ratio; momentum: số kỳ so sánh RS-Momentum; smooth: EMA làm mượt RS.
    timeframes: {
      D: { label: 'Ngày', ratio: 50, momentum: 10, smooth: 5 },
      W: { label: 'Tuần', ratio: 26, momentum: 4, smooth: 3 },
    },
    // Trang RRG Mỹ (us-rrg.html): ghi đè các mục trên. Lọc thanh khoản theo GTGD TB20 tính bằng triệu USD.
    us: {
      benchmark: 'SPX',
      batchSize: 6,
      liquidity: [0, 10, 50, 200],
      defaultLiquidity: 10,
    },
  },

  // Trang bảng giá (priceboard.html), kiểu bảng giá SSI iBoard.
  // Giá trần/sàn tính từ giá tham chiếu theo biên độ sàn (exchange: hose ±7%, hnx ±10%, upcom ±15%).
  priceboard: {
    refreshMs: 30000, // làm mới nến ngày (TC, cao, thấp) và biểu đồ chỉ số; sổ lệnh/khớp lệnh là realtime
    batchSize: 6,
    // Chỉ số ở đầu trang: biểu đồ trong ngày (nến 5 phút) từ VNDirect.
    indices: [
      { symbol: 'VNINDEX', name: 'VN-Index' },
      { symbol: 'VN30', name: 'VN30' },
      { symbol: 'HNX', name: 'HNX-Index' },
      { symbol: 'HNX30', name: 'HNX30' },
      { symbol: 'UPCOM', name: 'UPCoM' },
    ],
    // Rổ chỉ số. Cập nhật khi HOSE/HNX công bố kỳ cơ cấu (6 tháng/lần).
    groups: [
      { id: 'VN30', name: 'VN30', exchange: 'hose', symbols: [
        'ACB', 'BID', 'BSR', 'CTG', 'FPT', 'GAS', 'GVR', 'HDB', 'HPG', 'LPB',
        'MBB', 'MCH', 'MSN', 'MWG', 'SAB', 'SHB', 'SSB', 'SSI', 'STB', 'TCB',
        'TCX', 'VCB', 'VHM', 'VIB', 'VIC', 'VJC', 'VNM', 'VPB', 'VPL', 'VRE',
      ] },
      { id: 'HNX30', name: 'HNX30', exchange: 'hnx', symbols: [
        'BVS', 'CAP', 'CEO', 'DHT', 'DTD', 'DVM', 'DXP', 'HGM', 'HUT', 'IDC',
        'IDV', 'L14', 'LAS', 'LHC', 'MBS', 'NTP', 'NVB', 'PLC', 'PSD', 'PVB',
        'PVC', 'PVI', 'PVS', 'SHS', 'SLS', 'TIG', 'TNG', 'VC3', 'VCS', 'VFS',
      ] },
    ],
    // Nhóm ngành rút gọn (mã đại diện vốn hóa / thanh khoản lớn) cho ô "Ngành…" của bảng giá.
    sectors: [
      { id: 'bank', name: 'Ngân hàng', symbols: ['VCB', 'BID', 'CTG', 'TCB', 'VPB', 'MBB', 'ACB', 'STB', 'HDB', 'VIB', 'TPB', 'SHB'] },
      { id: 'sec', name: 'Chứng khoán & Bảo hiểm', symbols: ['SSI', 'VND', 'VCI', 'HCM', 'SHS', 'MBS', 'FTS', 'VIX', 'BVH', 'BMI', 'MIG', 'PVI'] },
      { id: 'realestate', name: 'Bất động sản', symbols: ['VHM', 'VIC', 'VRE', 'NVL', 'PDR', 'DXG', 'KDH', 'NLG', 'DIG', 'CEO', 'NTL'] },
      { id: 'ip', name: 'Khu công nghiệp', symbols: ['KBC', 'IDC', 'SZC', 'BCM', 'VGC', 'SIP', 'LHG', 'NTC'] },
      { id: 'steel', name: 'Thép & Vật liệu', symbols: ['HPG', 'HSG', 'NKG', 'SMC', 'TLH', 'VGS', 'HT1', 'KSB'] },
      { id: 'oil', name: 'Dầu khí', symbols: ['GAS', 'PLX', 'PVD', 'PVS', 'BSR', 'OIL', 'PVC', 'PVB'] },
      { id: 'power', name: 'Điện & Năng lượng', symbols: ['POW', 'REE', 'PC1', 'GEG', 'NT2', 'HDG', 'QTP', 'GEX'] },
      { id: 'tech', name: 'Công nghệ & Viễn thông', symbols: ['FPT', 'CMG', 'VGI', 'CTR', 'FOX', 'ELC', 'ITD'] },
      { id: 'retail', name: 'Bán lẻ', symbols: ['MWG', 'PNJ', 'FRT', 'DGW', 'PET'] },
      { id: 'food', name: 'Thực phẩm & Đồ uống', symbols: ['VNM', 'MSN', 'SAB', 'QNS', 'KDC', 'MCH', 'SBT', 'DBC'] },
      { id: 'rubber', name: 'Cao su & Săm lốp', symbols: ['GVR', 'PHR', 'DPR', 'DRC', 'CSM', 'TRC'] },
      { id: 'chem', name: 'Hóa chất & Phân bón', symbols: ['DGC', 'DCM', 'DPM', 'CSV', 'LAS', 'BFC'] },
      { id: 'build', name: 'Xây dựng & Đầu tư công', symbols: ['CTD', 'HHV', 'VCG', 'LCG', 'FCN', 'C4G', 'CII', 'PLC'] },
      { id: 'seafood', name: 'Thủy sản', symbols: ['VHC', 'ANV', 'IDI', 'FMC', 'MPC', 'CMX'] },
      { id: 'textile', name: 'Dệt may', symbols: ['TCM', 'TNG', 'MSH', 'VGT', 'STK', 'GIL'] },
      { id: 'transport', name: 'Vận tải, Cảng & Hàng không', symbols: ['GMD', 'HAH', 'VSC', 'VOS', 'PVT', 'SCS', 'VJC', 'HVN', 'ACV'] },
    ],
    defaultGroup: 'VN30',
    // Mã có sẵn trong "Danh mục của tôi" lần đầu mở trang.
    defaultWatchlist: ['HPG', 'FPT', 'VCB', 'SSI', 'MWG'],
  },

  // Trang Tổng quan (overview.html, js/overview-page.js): thẻ bento chỉ số, top tăng/giảm VN30, danh mục theo dõi,
  // tín hiệu mới (chiến lược đang bật ở trang Cảnh báo), danh mục giả lập, lối tắt các trang.
  overview: {
    motion: true, // nút "Xem bản tin" động (js/motion-open.js); false = ẩn cả hai nút
    motionExport: false, // nút xuất MP4 trong trình xem bản tin động (js/motion-export.js)
    days: 120,          // nến ngày cho đường giá nhỏ của chỉ số / mã
    sparkDays: 60,      // số phiên vẽ trên đường giá nhỏ
    group: 'VN30',      // rổ VN30 (id trong VST.config.priceboard.groups): hàng VN30 ở Độ rộng, tác động VN30, Radar
    signalWindow: 3,    // số phiên dự phòng khi tính độ dài nến cần tải cho chiến lược (thẻ tín hiệu ở tổng quan một mã)
    batchSize: 8,
    refreshMs: 60000,   // làm mới nến ngày trong giờ giao dịch (giá khớp mã là realtime)
    // Giá cả sàn (VST.MarketSnapshotSource, API finfo VNDirect) cho Độ rộng HOSE/HNX/UPCoM và tác động VN-Index.
    board: {
      refreshMs: 300000,  // trong phiên: thử lấy lại dữ liệu ngày hôm nay sau N ms (thường chỉ có sau giờ đóng cửa)
      realtimeMax: 900,   // số mã nhận giá realtime SSI (mọi mã HOSE trước, rồi HNX/UPCoM theo GTGD phiên trước)
    },
    // Thẻ "Tin thị trường": tin news-crawler (khung tải sẵn lúc vào web) có nhắc tới các từ khóa dưới đây.
    news: {
      days: 3, max: 15, summaries: 2, // số ngày, số tin hiện, số tin đầu có tóm tắt
      refreshMs: 600000,              // đọc lại file tin hôm nay sau N ms
      keywords: ['VN-Index', 'VNIndex', 'VN Index', 'VN30', 'HOSE', 'chứng khoán', 'TTCK', 'khối ngoại', 'thanh khoản', 'cổ phiếu'],
    },
    // Tổng quan một mã — thẻ "Dòng tiền trong phiên": mua/bán chủ động, lệnh lớn, siêu lớn tính từ lệnh khớp realtime SSI kể từ khi mở trang
    // (phía chủ động suy bằng SsiBoardFeed.inferSide; ngưỡng giá trị 1 lần khớp, đồng: lớn = [big, huge), siêu lớn ≥ huge).
    flow: { big: 500e6, huge: 2e9, markers: 40, storeKey: 'vst.overview.flow.v1', storeSymbols: 8, storeMax: 4000 },
    // Biểu đồ trong phiên (thẻ Biên độ giá): nến phút VNDirect của phiên gần nhất, làm mới trong giờ giao dịch.
    intraday: { resolution: '1', days: 6, refreshMs: 60000 },
    // Thẻ "Tác động chỉ số" (js/impact.js). VN30: trọng số ước lượng từ fitDays phiên, kéo về tiên nghiệm vốn hóa giới hạn cap.
    impact: { top: 5, fitDays: 40, lambda: 0.3, cap: 0.1 },
    // Thẻ "Radar" (js/radar.js): quét sự kiện realtime trong giờ giao dịch. Giá trị theo đồng, tỷ lệ là số thập phân.
    radar: {
      max: 120,           // số mã quét: VN30 + danh mục theo dõi + mã GTGD lớn nhất phiên trước
      days: 45,           // nến ngày tải để tính mốc nền
      baseDays: 20,       // GTGD TB, đỉnh/đáy N phiên
      highlightMs: 90000, // ô mã sáng màu sau sự kiện
      freshMs: 20000,     // N ms đầu ô tô kín màu, sau đó chỉ nền nhạt + viền
      maxLit: 8,          // số ô sáng cùng lúc (sự kiện mới nhất trước)
      feedMax: 40,        // số sự kiện giữ trong danh sách
      cooldownMs: 600000, // cùng mã + cùng loại báo lại sau N ms
      sessions: [[9 * 60, 11 * 60 + 30], [13 * 60, 14 * 60 + 45]], // giờ khớp lệnh (phút, giờ VN) để quy GTGD theo phần phiên
      value: { levels: [3, 5, 10], minValue: 2e9, minFraction: 0.05 },
      speed: { windowMs: 300000, pct: 0.015 },
      active: { windowMs: 600000, share: 0.8, minValue: 3e9 },
      zone: { atr: 0.5 },
      big: { minValue: 1e9, dailyShare: 0.01, cooldownMs: 60000 },
      wall: { minValue: 3e9, dailyShare: 0.03, ratio: 3 },
    },
  },

  // Trò chơi (games.html, js/games/*): online = true khi bảng game_rooms, game_state, game_scores và hàm vst-games đã có trên Supabase.
  // estate = true khi hàm vst-games đã có luật Cờ tỷ phú xuyên Việt (js/games/estate.js); chưa thì chơi chung tạm dùng bàn cũ. Đã bật 27/12/2026.
  // duel = true khi hàm vst-games đã có luật Cờ vua, Cờ tướng, Cờ vây; chưa thì ẩn nút Tạo phòng của ba môn này. Đã bật 27/12/2026.
  games: { online: true, board3d: true, estate: true, duel: true },

  // Trang "Khấn mã" (temple.html, js/temple.js): điện thờ vui, bảng giá rổ VN30 + mã đang khấn, gõ mõ, thắp nhang.
  // Lời khấn / nén nhang lưu ở bảng temple_prayers (Supabase); công đức gõ mõ chỉ lưu localStorage.
  temple: {
    boardGroup: 'VN30',     // rổ hiện trên bảng giá trong điện (id trong VST.config.priceboard.groups)
    indices: [
      { symbol: 'VNINDEX', name: 'VN-Index' },
      { symbol: 'HNX', name: 'HNX' },
      { symbol: 'UPCOM', name: 'UPCoM' },
    ],
    days: 12,               // số ngày nến tải để lấy giá đóng cửa và tham chiếu
    batchSize: 6,
    refreshMs: 30000,       // làm mới chỉ số / nến ngày (giá khớp mã là realtime)
    incenseMinutes: 30,     // một nén nhang cháy trong N phút
    prayerHours: 24,        // hiện lời khấn trong N giờ gần nhất
    prayerLimit: 60,
    maxLen: 120,            // độ dài tối đa lời khấn (khớp supabase/schema.sql)
  },

  // Trang bản đồ nhiệt (heatmap.html). Ngành và sàn của mỗi mã lấy từ js/universe.js (VST.universe).
  heatmap: {
    days: 130,          // số ngày lịch sử tải về (đủ ~85 phiên cho kỳ 3 tháng)
    batchSize: 10,      // số request song song
    cacheMinutes: 10,   // giữ dữ liệu nến trong phiên trình duyệt, chuyển phạm vi/quay lại không tải lại
    valueDays: 5,       // diện tích ô = GTGD bình quân N phiên
    realtimeMax: 400,   // số mã (GTGD lớn nhất) nhận giá khớp realtime qua bảng giá SSI
    // Kỳ so sánh: n phiên; scale giãn ngưỡng màu vì biến động kỳ dài lớn hơn.
    periods: [
      { id: '1d', label: '1 phiên', n: 1, scale: 1 },
      { id: '1w', label: '1 tuần', n: 5, scale: 2 },
      { id: '1m', label: '1 tháng', n: 20, scale: 4 },
      { id: '3m', label: '3 tháng', n: 60, scale: 6 },
    ],
    steps: [1, 2, 3, 5], // ngưỡng % đổi mức màu (× scale của kỳ)
    // Phạm vi: featured = danh sách dưới; hose/hnx/upcom = cả sàn; all = toàn thị trường (~1500 mã, tải lâu).
    scopes: [
      { id: 'featured', label: 'Mã nổi bật' },
      { id: 'watch', label: '★ Danh mục theo dõi' }, // danh mục chung (Bảng giá, Đồ thị kỹ thuật), cổ phiếu 3 sàn
      { id: 'hose', label: 'HOSE' },
      { id: 'hnx', label: 'HNX' },
      { id: 'upcom', label: 'UPCoM' },
      { id: 'all', label: 'Toàn thị trường' },
    ],
    defaultScope: 'featured',
    // Mã thanh khoản cao, đại diện các ngành.
    featured: (
      'SHB TCB HDB VPB MBB MSB ACB VCB VIB TPB LPB NVB SSB NAB STB CTG BID EIB OCB BVB ' +
      'KLB ABB VAB SGB PGB BAB VIC VHM NVL VPI DXG CEO KDH VPL VRE DIG TCH PDR NLG KHG ' +
      'HDG HDC NTL SCR DXS AGG CRE HQC ITC IJC NBB QCG VIX SSI VCI VND SHS BVH HCM MBS ' +
      'ORS CTS DSE AAS BVS BSI TCX VCK FTS AGR APG EVS TVS VDS PVI BMI MIG BIC PTI BSR ' +
      'PLX PVT PVS PVD GAS OIL PVC PVB CNG MSN MWG MCH PNJ FRT DGW SBT VNM PET QNS SAB ' +
      'VEA TLG KDC MML BHN VLC FPT CMG VGI CTR ELC ITD FOX VTP SAM HPG HSG NKG TLH SMC ' +
      'VGS HT1 KSB NTP CII VCG GEL CTD HUT HHV PC1 LCG FCN C4G CTI HBC VC3 PLC DCM DPM ' +
      'DDV CSV BFC DGC LAS AAA PAC IDC KBC VGC SZC BCM SIP LHG NTC TIP D2D BAF ANV DBC ' +
      'HAG VHC PAN IDI FMC CMX ASM MPC LTG HNG VJC VSC GMD HAH PVP VOS PHP ACV HVN SCS ' +
      'SGP VTO GEX POW GEE NT2 REE QTP GEG PPC BCG TV2 VSH GVR DPR PHR TRC DRC CSM DHC ' +
      'VTZ EVF HHP BMP DHG IMP DBD TNG MSH TCM VGT STK GIL VPG HAX DPG'
    ).split(' '),
  },

  // Bản đồ dòng tiền theo ngành (heatmap.html, chế độ "Dòng tiền ngành"; hàm thuần js/flow.js, trang js/flow-page.js)
  // và thẻ xem nhanh ở Tổng quan (js/flow-card.js).
  flow: {
    symbols: 250,       // số mã GTGD lớn nhất (phiên trước) trong phạm vi đưa vào bản đồ, nhận giá realtime + tải nến 1 phút
    batchSize: 8,       // số request nến 1 phút song song
    steps: [0.5, 1, 2, 3], // ngưỡng % đổi mức màu ô ngành (ô mã dùng heatmap.steps)
    windowMin: 15,      // "Tiền đang vào": GTGD tăng thêm trong N phút trước mốc đang xem
    playMs: 120,        // phát lại: mỗi phút phiên chạy trong N mili giây
    renderMs: 1000,     // giá realtime về liên tục: vẽ lại tối đa 1 lần mỗi N mili giây
    recKey: 'vst.flow.rec.v1', // localStorage: khối ngoại theo ngành từng phút khi trang đang mở (phát lại)
    scopes: [
      { id: 'all', label: 'Toàn thị trường' },
      { id: 'hose', label: 'HOSE' },
      { id: 'hnx', label: 'HNX' },
      { id: 'upcom', label: 'UPCoM' },
    ],
    defaultScope: 'all',
  },

  // Trang lọc cổ phiếu. Danh sách mã = toàn bộ HOSE/HNX/UPCoM trong js/universe.js (VST.universe).
  scan: {
    days: 420,       // số ngày lịch sử tải về (đủ ~250 phiên cho MA200 và đỉnh 52 tuần)
    batchSize: 10,   // số request song song
    cacheMinutes: 10, // giữ kết quả tính trong phiên trình duyệt, tránh tải lại khi quay lại trang
  },

  // Trang Quét mẫu hình (patterns.html, js/patterns.js): nến ngày dùng chung DailyBarCache với Lọc mã.
  // chunk: mỗi lô tải xong thì quét và hiện ngay; keep: giữ tín hiệu của N phiên gần nhất; statMin: GTGD TB20 tối thiểu (tỷ đồng / triệu USD)
  // để một lần xuất hiện được đếm vào thống kê; scale: mức hơn thị trường sau 10 phiên ứng với ±50 điểm thống kê;
  // cuts: hai mốc GTGD chia mã nhỏ / vừa / lớn trong thống kê từng mẫu.
  patterns: {
    batchSize: 10, chunk: 200, keep: 10, longDays: 1830,
    vn: { cuts: [10, 50], liq: [0, 1, 5, 20, 100], defLiq: 5, statMin: 3, minPct: 0.02, scale: 0.02 },
    us: { cuts: [50, 500], liq: [0, 10, 50, 200, 1000], defLiq: 0, statMin: 5, minPct: 0.015, scale: 0.015, batchSize: 4 },
    cr: { cuts: [10, 200], liq: [0, 1, 10, 50, 200], defLiq: 0, statMin: 1, minPct: 0.03, scale: 0.04, batchSize: 6 },
    fx: { liq: null, defLiq: 0, statMin: 0, minPct: 0.004, scale: 0.005, batchSize: 4 },
  },

  // Trang xếp hạng cơ bản (powerrank.html, js/powerrank.js) — phỏng theo MBS Power Rank, dữ liệu từ file FiinPro.
  powerrank: {
    // Thư viện đọc Excel (SheetJS), chỉ nạp khi người dùng chọn file. Bản chính thức trên CDN của SheetJS.
    xlsxUrl: 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
    macro: 7,          // điểm vĩ mô mặc định (0–10, chuyên gia tự đánh giá)
    ivFactor: 30,      // giá trị nội tại = √(hệ số × EPS × BVPS); 30 ≈ P/E chuẩn 20 × P/B chuẩn 1,5
    // Ngành ICB cấp 2 không chấm chung (cấu trúc BCTC khác; sẽ có bảng riêng).
    excludeSectors: ['Ngân hàng', 'Bảo hiểm'],
    priceDays: 14,     // số ngày nến tải để lấy giá đóng cửa gần nhất
    batchSize: 10,     // số request giá song song
    cacheMinutes: 10,  // giữ giá đã tải trong phiên trình duyệt
    // Trọng số từng tiêu chí (theo file gốc; đã bỏ "Vốn đầu tư"). Tổng điểm = Σ trọng số × điểm / Σ trọng số × 10.
    weights: {
      macro: 0.1,
      indShare: 0.04, revShare: 0.04, indRevG: 0.04, indRoe: 0.04, indRoa: 0.04,
      rev: 0.02, revG: 0.02, ta: 0.02, ni: 0.02,
      cr: 0.025, qr: 0.025, wcts: 0.025, intc: 0.025,
      roe: 0.025, roa: 0.025, gm: 0.025, at: 0.025,
      le: 1 / 30, cle: 1 / 30, lle: 1 / 30,
      pe: 1 / 15, pb: 1 / 15, iv: 0.1,
    },
    // Màu tổng điểm: < low đỏ, < high vàng, còn lại xanh.
    colors: { low: 40, high: 55 },
    // Tab Ngân hàng (mô hình kiểu CAMELS trong js/powerrank.js). Trọng số: vĩ mô 10%, giá trị nội tại 15%;
    // tiêu chí không ghi ở đây dùng chung 65% chia đều (như file gốc).
    bank: {
      ivFactor: 25,    // 1,5 / 6% như file gốc (P/B chuẩn 1,5; P/E chuẩn = 1 / lãi suất phi rủi ro 6%)
      weights: { macro: 0.1, iv: 0.15 },
      listedExchanges: ['HOSE', 'HNX', 'UPCoM'], // ngân hàng OTC không có giá nên không chấm
    },
    // Đoạn đánh giá tự viết (js/powerrank-review.js). Ngưỡng dạng { ge: [[mốc, nhãn], …] } — lấy mục đầu tiên có
    // giá trị ≥ mốc (mốc null = còn lại) — hoặc { lt: [[mốc, nhãn], …] } — mục đầu tiên có giá trị < mốc.
    review: {
      // Mức thay đổi (%), so với cùng kỳ / quý trước / lũy kế.
      change: { ge: [[50, 'tăng đột biến'], [20, 'tăng mạnh'], [5, 'tăng'], [1, 'tăng nhẹ'], [-1, 'đi ngang'],
        [-5, 'giảm nhẹ'], [-20, 'giảm'], [-50, 'giảm mạnh'], [null, 'giảm sâu']] },
      // Biên lợi nhuận: chênh lệch điểm % so với cùng kỳ.
      margin: { ge: [[2, 'cải thiện rõ lên'], [0.5, 'cải thiện lên'], [-0.5, 'ổn định ở mức'], [-2, 'thu hẹp xuống'],
        [null, 'thu hẹp đáng kể xuống']] },
      currentRatio: { ge: [[1.5, 'an toàn'], [1, 'chấp nhận được'], [null, 'căng thẳng']] },
      leverage: { lt: [[1, 'thấp'], [2, 'vừa phải'], [null, 'cao']] },
      bank: {
        npl: { lt: [[1.5, 'thấp'], [3, 'trong tầm kiểm soát'], [null, 'cao']] },   // nợ xấu / dư nợ, %
        llr: { ge: [[100, 'dày'], [70, 'khá'], [null, 'mỏng']] },                  // bao phủ nợ xấu, %
        casa: { ge: [[30, 'cao'], [20, 'khá'], [null, 'thấp']] },                  // %
        cir: { lt: [[35, 'hiệu quả'], [45, 'trung bình'], [null, 'cao']] },        // %
      },
      // Giá so với giá trị nội tại (%).
      valuation: { lt: [[-30, 'thấp hơn đáng kể so với'], [-10, 'thấp hơn'], [10, 'tương đương'], [30, 'cao hơn'],
        [null, 'cao hơn đáng kể so với']] },
      // Vị trí xếp hạng: hạng / tổng số × 100.
      position: { lt: [[10, 'nhóm dẫn đầu'], [30, 'nhóm khá'], [70, 'nhóm giữa'], [null, 'nhóm cuối']] },
      // Kết luận theo tổng điểm (0–100).
      verdict: { ge: [[65, 'Tích cực'], [55, 'Khá'], [40, 'Trung lập'], [null, 'Thận trọng']] },
      // Điểm mạnh: tiêu chí ≥ strong điểm; điểm yếu: ≤ weak điểm; mỗi loại tối đa maxItems, mỗi nhóm 1 tiêu chí.
      criteria: { strong: 8, weak: 3, maxItems: 3 },
    },
    // Định giá cơ bản nhiều phương pháp (js/valuation.js), nút "Định giá cơ bản" + mục trong báo cáo chi tiết.
    // rf, mrp, g sửa được ngay trên khung định giá (lưu localStorage).
    valuation: {
      rf: 0.04,          // lãi suất phi rủi ro (~ TPCP 10 năm)
      mrp: 0.08,         // phần bù rủi ro thị trường → chi phí vốn chủ r = rf + beta × mrp
      g: 0.04,           // tăng trưởng dài hạn (danh nghĩa) cho mô hình thu nhập thặng dư
      rMin: 0.10,        // sàn chi phí vốn chủ (mã beta thấp không được chiết khấu dưới mức này)
      beta: { days: 250, minObs: 60, shrink: 0.67, min: 0.5, max: 2 }, // ~1 năm lợi suất ngày, điều chỉnh Blume
      priceDays: 420,    // số ngày nến tải để tính beta (dùng chung với báo cáo)
      peMax: 50,         // bỏ P/E, P/B bất thường khi lấy trung vị nhóm so sánh
      pbMax: 10,
      minPeers: 3,       // ngành ít hơn số mã này → so sánh với toàn bộ file
      peerRows: 8,       // số doanh nghiệp cùng nhóm (vốn hóa lớn nhất) trong bảng so sánh của báo cáo
      // Graham bản sửa 1974: P/E = (8,5 + 2 × g(%)) × 4,4 / Y, g chặn 0–10%. Y = lợi suất trái phiếu doanh nghiệp
      // hạng cao ≈ rf + spread (4,4% là lợi suất AAA Mỹ khi Graham lập công thức). Bỏ hệ số này thì P/E tới 28,5 lần.
      graham: { base: 8.5, mult: 2, gMin: 0, gMax: 0.10, yRef: 0.044, spread: 0.03 },
      riPbMax: 5,        // trần P/B hợp lý của mô hình thu nhập thặng dư
      evMax: 40,         // bỏ EV/EBITDA bất thường khi lấy trung vị ngành
      // DCF dòng tiền tự do (cần file FiinPro bổ sung: dòng tiền, khấu hao, đầu tư TSCĐ, nợ vay, tiền).
      dcf: {
        gMin: 0, gMax: 0.15,      // tăng trưởng doanh thu năm 1 (lịch sử, chặn), giảm dần về g dài hạn ở năm 5
        taxDefault: 0.2, taxMax: 0.25,
        kdDefault: 0.08, kdMin: 0.04, kdMax: 0.15, // chi phí nợ trước thuế = chi phí lãi vay / nợ vay
        minSpread: 0.02,          // WACC (và r với chiết khấu cổ tức) cao hơn g dài hạn tối thiểu
        maxNegFcf: 3,             // dòng tiền tự do lịch sử âm ≥ số năm này → bỏ DCF
        sensStep: 0.005,          // bước của bảng độ nhạy 5×5 (WACC × tăng trưởng dài hạn)
        excludeSectors: ['Bất động sản', 'Dịch vụ tài chính', 'Bảo hiểm', 'Ngân hàng'],
      },
      ddm: { minYears: 4, minYearsBank: 3, minYearPayout: 0.1, maxPayout: 1.2 }, // trả cổ tức tiền mặt (≥ 10% LNST) ≥ 4/5 năm (ngân hàng ≥ 3/5: NHNN hạn chế cổ tức tiền mặt 2021–2022), tỷ lệ chi trả ≤ 120%
      quality: { good: 1, low: 0.5 },      // Σ CFO / Σ LNST: ≥ good tốt, < low cảnh báo
      // Tỷ trọng: bằng nhau (trung bình cộng các phương pháp tính được); muốn lệch thì đổi số ở đây.
      weights: {
        corp: { pe: 1, pb: 1, ev: 1, graham: 1, ri: 1, dcf: 1, fcfe: 1, ddm: 1 },
        bank: { pe: 1, pb: 1, ri: 1, fcfe: 1, ddm: 1 },
      },
      // Biên an toàn (giá trị tổng hợp / thị giá − 1) ≥ mốc → kết luận; xét từ trên xuống.
      verdict: [[0.25, 'Rẻ, biên an toàn cao'], [0.1, 'Hấp dẫn'], [-0.1, 'Hợp lý'], [-0.25, 'Hơi đắt'], [-Infinity, 'Đắt']],
      spreadWarn: 2,     // giá trị cao nhất / thấp nhất ≥ mốc này → cảnh báo độ tin cậy thấp
    },
    // Chất lượng tài sản (js/asset-quality.js) — trang riêng trong báo cáo định giá / kết hợp.
    assetQuality: {
      quarters: 5,        // ngân hàng: số quý hiện trên bảng (cần thêm 1 quý trước để tính biến động)
      minPeers: 3,        // ngành ít hơn số mã này → so với toàn bộ mã trong file
      bank: {
        coverageLow: 0.8,   // bao phủ nợ xấu dưới mức này = bộ đệm mỏng
        coverageHigh: 1.5,  // trên mức này = bộ đệm dày
        g2Jump: 0.2,        // nợ nhóm 2 tăng ≥ 20% trong kỳ và nhanh hơn dư nợ → cảnh báo
        nplUp: 0.001,       // tỷ lệ nợ xấu tăng ≥ 0,1 điểm % so với kỳ trước → cảnh báo
        intrecGap: 0.1,     // lãi, phí phải thu tăng nhanh hơn dư nợ ≥ 10 điểm % (so với đầu năm) → cảnh báo
      },
      corp: {
        daysJump: 0.15,     // số ngày phải thu / tồn kho tăng ≥ 15% so với năm trước → cảnh báo
        vsPeer: 1.3,        // cao hơn trung vị ngành ≥ 1,3 lần → cảnh báo
        invGap: 0.1,        // tồn kho tăng nhanh hơn doanh thu ≥ 10 điểm % → cảnh báo
        cfoNiLow: 0.7,      // Σ CFO / Σ LNST 5 năm dưới mức này → lợi nhuận chưa thành tiền
        cipHigh: 0.1,       // XDCB dở dang / tổng tài sản
        gwHigh: 0.2,        // lợi thế thương mại / VCSH
        otherRecHigh: 0.2,  // (phải thu cho vay + phải thu khác) / VCSH
        provUp: 0.02,       // dự phòng phải thu / phải thu gộp tăng ≥ 2 điểm % so với năm trước
      },
    },
    // Báo cáo phân tích kỹ thuật chi tiết (js/tech-report.js): số ngày nến tải, chỉ số so sánh, tham số luật.
    report: {
      days: 1850,             // ~5 năm: đủ cho MA200, nền 250 phiên và P/E, P/B lịch sử 5 năm
      histLagDays: 45,        // P/E, P/B lịch sử: số liệu quý chỉ dùng sau ngày kết thúc quý bấy nhiêu ngày (thời điểm công bố)
      indexSymbol: 'VNINDEX',
      // 3 loại báo cáo (nút chọn trên lớp phủ): kỹ thuật (trang 1–3), định giá (trang 1 định giá + các trang định giá), kết hợp.
      kinds: [['tech', 'Kỹ thuật'], ['val', 'Định giá'], ['full', 'Kết hợp']],
      defaultKind: 'full',
      // Tên báo cáo trên dải tiêu đề / đầu trang theo loại (bỏ trống = brand.title).
      titles: { tech: 'BÁO CÁO PHÂN TÍCH KỸ THUẬT', val: 'BÁO CÁO ĐỊNH GIÁ', full: 'BÁO CÁO PHÂN TÍCH' },
      // Báo cáo định giá: khuyến nghị theo tiềm năng (giá trị hợp lý / thị giá − 1) ≥ mốc, xét từ trên xuống: [mốc, nhãn, màu pos/neu/neg].
      valuationRecs: [[0.25, 'MUA', 'pos'], [0.1, 'KHẢ QUAN', 'pos'], [-0.1, 'NẮM GIỮ', 'neu'], [null, 'BÁN', 'neg']],
      // Xuất Word (.docx): thư viện docx nạp khi bấm nút lần đầu; phông chữ trong file (máy chưa cài thì Word tự thay phông khác).
      docxUrl: 'https://cdn.jsdelivr.net/npm/docx@9.16.2/dist/index.iife.js',
      docxFont: 'SVN-Gilroy',
      docxKinds: ['tech', 'val', 'full'],    // loại báo cáo đã kiểm tra bố cục Word
      buyMargin: 0.15,        // vùng tích lũy: giá ≤ giá trị hợp lý × (1 − biên an toàn này)
      mergePct: 0.35,         // gộp mốc giá cách nhau < 0,35%
      maxLevels: 6,           // tối đa số mốc kháng cự / hỗ trợ mỗi phía
      swing: 5,               // đỉnh/đáy: cao/thấp nhất trong ±5 phiên
      chartBars: 200,         // số nến trên biểu đồ báo cáo
      // Nhận diện thương hiệu trên báo cáo (dải tiêu đề, đầu/chân trang). Đổi hoặc bỏ logo chỉ cần sửa ở đây.
      brand: {
        logo: 'img/report-logo.png',   // logo chữ trắng, nền trong suốt (đặt trên dải tiêu đề màu)
        name: 'VPBankS',               // tên ở chân trang
        unit: 'Market Strategy',       // đơn vị, hiện cạnh logo và ở chân trang
        title: 'BÁO CÁO PHÂN TÍCH',
        tagline: '',                   // dòng phụ trước tên doanh nghiệp (để trống = chỉ tên)
        // Câu ghi chú bắt buộc: báo cáo do công cụ tự tạo, không phải báo cáo chính thức đã kiểm duyệt.
        notice: 'Báo cáo tạo tự động từ công cụ nội bộ, chưa qua kiểm duyệt của bộ phận phân tích.',
        // Trang cuối báo cáo: miễn trừ trách nhiệm (gộp mẫu báo cáo cập nhật của Phòng Chiến lược thị trường và bản tin doanh nghiệp) + thông tin liên hệ.
        // Bỏ cả khối (disclaimer: null) thì báo cáo không có trang này.
        disclaimer: {
          title: 'MIỄN TRỪ TRÁCH NHIỆM',
          paragraphs: [
            'Các thông tin, số liệu thống kê và nhận định trong bản báo cáo này, bao gồm cả các nhận định cá nhân, được dựa trên các nguồn thông tin công bố đại chúng theo quy định của pháp luật, hoặc các nguồn thông tin mà chúng tôi cho rằng đáng tin cậy tính đến thời điểm phát hành báo cáo. Phòng Chiến lược thị trường chỉ sử dụng mà không thực hiện xác minh lại các thông tin này, do đó không bảo đảm về tính chính xác và đầy đủ của các thông tin này.',
            'Báo cáo được lập với mục đích cập nhật kết quả kinh doanh và cảnh báo những rủi ro tiềm ẩn có thể xảy ra, được sử dụng như thông tin tham khảo trong nội bộ VPBankS và VPBank. Chúng tôi không chịu trách nhiệm với các lan truyền thông tin nằm ngoài phạm vi này.',
            'Phòng Chiến lược thị trường – Công ty Cổ phần Chứng khoán VPBank (VPBankS) phát hành báo cáo này với mục đích cung cấp thông tin. Báo cáo này được lưu hành tới các khách hàng của VPBankS và các công ty liên kết hoặc các đối tượng mà Phòng Chiến lược thị trường cho rằng phù hợp để nhận báo cáo, và không xét đến mục tiêu đầu tư cụ thể, tình hình tài chính hay nhu cầu riêng biệt của bất kỳ cá nhân nào nhận được báo cáo này.',
            'Báo cáo này không nhằm mục đích và trong bất kỳ trường hợp nào cũng không được hiểu là lời đề nghị mua hoặc bán bất kỳ chứng khoán nào được đề cập trong đây hoặc các công cụ tài chính liên quan. Báo cáo cũng có thể bao gồm, toàn bộ hoặc một phần, các bản tóm tắt, nghiên cứu, tổng hợp, trích xuất hoặc phân tích được chuẩn bị bởi các đối tác chiến lược, liên doanh và/hoặc đối tác kinh doanh của VPBankS.',
            'Phòng Chiến lược thị trường không cam kết hay đảm bảo (dù rõ ràng hay ngụ ý) về tính chính xác hoặc đầy đủ của các thông tin này, và do đó, nhà đầu tư cần tự đưa ra quyết định sau khi cân nhắc kỹ lưỡng. Báo cáo này không nhằm hướng tới, phân phối hoặc sử dụng bởi bất kỳ cá nhân hoặc tổ chức nào tại các khu vực, quốc gia hoặc vùng lãnh thổ mà việc phát hành, phân phối, hoặc sử dụng báo cáo sẽ vi phạm quy định pháp luật hiện hành.',
            'Mọi thông tin trong báo cáo này được tổng hợp từ các nguồn công khai mà Phòng Chiến lược thị trường tin tưởng là đáng tin cậy và chính xác tại thời điểm phát hành báo cáo. Tuy nhiên, các nguồn này chưa được Phòng Chiến lược thị trường và/hoặc các công ty liên kết kiểm chứng độc lập và báo cáo cũng không khẳng định rằng đã bao gồm tất cả các thông tin mà nhà đầu tư tiềm năng có thể cần. Các quan điểm được thể hiện trong báo cáo là những đánh giá hiện tại của Phòng Chiến lược thị trường và có thể thay đổi mà không cần thông báo trước. Phòng Chiến lược thị trường không có nghĩa vụ phải cập nhật hay duy trì sự chính xác của thông tin, quan điểm được nêu trong báo cáo, cũng như không có nghĩa vụ cung cấp thêm bất kỳ thông tin nào cho người nhận.',
            'Do đó, Phòng Chiến lược thị trường không đảm bảo, đại diện hay cam kết, dù rõ ràng hay ngụ ý, về tính đầy đủ, chính xác, tin cậy, công bằng hoặc hợp lý của các thông tin và quan điểm trong báo cáo. Mặc dù đã nỗ lực để các dữ liệu thực tế trong báo cáo là chính xác, mọi ước tính, dự báo, nhận định đánh giá chủ quan được đưa ra đều dựa trên các giả định Phòng Chiến lược thị trường xem là hợp lý và không nên được hiểu là cam kết chắc chắn về khả năng xảy ra của các sự kiện được đề cập. Các giả định khác nhau có thể dẫn tới các kết quả và khuyến nghị hoàn toàn khác biệt.',
            'Báo cáo này cũng có thể bao gồm các bình luận, ước tính, dự báo và ý kiến liên quan đến các nghiên cứu kinh tế vĩ mô do các chuyên gia kinh tế của Phòng Chiến lược thị trường công bố, tuy nhiên các nội dung này không nên được xem là khuyến nghị đầu tư hoặc tư vấn đầu tư đối với bất kỳ chứng khoán nào được đề cập.',
            'Báo cáo này không mang tính toàn diện và không cung cấp đầy đủ các thông tin mà một nhà đầu tư tiềm năng cần để đưa ra quyết định đầu tư. Người nhận báo cáo cần tự thực hiện đánh giá và quyết định độc lập đối với bất kỳ chứng khoán hay công cụ tài chính nào được đề cập.',
            'Bất kỳ khoản đầu tư nào được thảo luận hoặc khuyến nghị trong báo cáo có thể không phù hợp với mục tiêu đầu tư và tình hình tài chính cụ thể của từng nhà đầu tư.',
            'Báo cáo này có thể chứa các tuyên bố dự báo về tương lai, thường (nhưng không phải luôn luôn) được nhận diện thông qua các từ ngữ như "tin rằng", "ước tính", "dự định", "kỳ vọng" hoặc những diễn đạt tương tự như "có thể", "sẽ", "có khả năng xảy ra". Những tuyên bố này dựa trên các giả định và thông tin sẵn có tại thời điểm báo cáo được phát hành và chịu ảnh hưởng bởi các rủi ro, bất định cũng như các yếu tố khác có thể khiến kết quả thực tế khác biệt đáng kể so với những dự báo đã nêu.',
            'Người nhận báo cáo cần thận trọng đối với những tuyên bố này và không nên quá tin tưởng vào các dự báo nêu ra. Phòng Chiến lược thị trường từ chối mọi nghĩa vụ cập nhật hoặc điều chỉnh bất kỳ tuyên bố dự báo nào dù do có thông tin mới, sự kiện tương lai hay những tình huống ngoài dự tính phát sinh sau ngày công bố báo cáo.',
            'Bản quyền báo cáo thuộc về VPBankS. Mọi hành vi sao chép, sửa đổi từng phần hoặc toàn bộ báo cáo là vi phạm bản quyền.',
          ],
          contactsTitle: 'THÔNG TIN LIÊN HỆ',
          contacts: [
            { title: 'Công ty Cổ phần Chứng khoán VPBank', lines: ['Tầng 21 và 25, VPBANK Tower, 89 Láng Hạ, Phường Đống Đa, Hà Nội', 'Điện thoại: 1900 636679', 'Email: cskh@vpbanks.com.vn', 'Website: www.vpbanks.com.vn'] },
            { title: 'Phòng Chiến lược thị trường', lines: ['Email: Chienluocthitruong@vpbanks.com.vn'] },
          ],
        },
      },
      foreignSessions: 10,    // số phiên khối ngoại tổng hợp
      // Nguồn khối ngoại (VST.ForeignSource): kho dữ liệu mở vnstock-js trên GitHub, dự phòng API VNDirect.
      foreign: {
        baseUrl: 'https://raw.githubusercontent.com/ttqteo/vnstock-js/master/data/foreign',
        vndUrl: 'https://api-finfo.vndirect.com.vn/v4/foreigns',
      },
    },
  },

  // Trang đọc báo (news.html, js/reader.js). Báo không cho đọc RSS trực tiếp từ trình duyệt (CORS),
  // nên đi qua proxy công khai — thử lần lượt, proxy nào chạy được thì dùng trước cho các nguồn sau.
  // Nguồn "crawler" (Vietstock, Markettimes, Người Quan Sát, ĐTCK, VnExpress) lấy từ kho news-crawler trên GitHub,
  // không qua proxy nên luôn có tin kể cả khi proxy lỗi.
  reader: {
    refreshMs: 300000,  // tự tải lại 5 phút/lần khi trang đang mở
    cacheMinutes: 15,   // giữ kết quả mỗi nguồn (bộ nhớ chung của khung, tải sẵn lúc vào web); nút Tải lại / tự làm mới bỏ qua
    batchSize: 4,
    pageSize: 40,       // số tin mỗi lần "Xem thêm"
    crawlerDays: 2,
    proxies: [
      { id: 'rss2json', type: 'rss2json', url: 'https://api.rss2json.com/v1/api.json?rss_url=' },
      { id: 'allorigins', type: 'xml', url: 'https://api.allorigins.win/raw?url=' },
      { id: 'codetabs', type: 'xml', url: 'https://api.codetabs.com/v1/proxy/?quest=' },
    ],
    categories: [
      { id: 'all', label: 'Tất cả' },
      { id: 'market', label: 'Chứng khoán' },
      { id: 'business', label: 'Doanh nghiệp' },
      { id: 'macro', label: 'Vĩ mô – Đầu tư' },
      { id: 'finance', label: 'Tài chính – Ngân hàng' },
      { id: 'realestate', label: 'Bất động sản' },
      { id: 'world', label: 'Thế giới' },
    ],
    // Mỗi báo: các feed RSS theo mục. stripTitle: bỏ đuôi tiêu đề (Google Tin tức thêm " - Reuters").
    // noSummary: mô tả của feed không dùng được (Google Tin tức chỉ có link).
    sources: [
      { id: 'vneconomy', name: 'VnEconomy', home: 'https://vneconomy.vn', feeds: [
        { cat: 'market', url: 'https://vneconomy.vn/chung-khoan.rss' },
        { cat: 'finance', url: 'https://vneconomy.vn/tai-chinh.rss' },
        { cat: 'macro', url: 'https://vneconomy.vn/dau-tu.rss' },
        { cat: 'business', url: 'https://vneconomy.vn/nhip-cau-doanh-nghiep.rss' },
        { cat: 'realestate', url: 'https://vneconomy.vn/dia-oc.rss' },
        { cat: 'world', url: 'https://vneconomy.vn/the-gioi.rss' },
      ] },
      { id: 'cafef', name: 'CafeF', home: 'https://cafef.vn', feeds: [
        { cat: 'market', url: 'https://cafef.vn/thi-truong-chung-khoan.rss' },
        { cat: 'business', url: 'https://cafef.vn/doanh-nghiep.rss' },
        { cat: 'macro', url: 'https://cafef.vn/vi-mo-dau-tu.rss' },
        { cat: 'finance', url: 'https://cafef.vn/tai-chinh-ngan-hang.rss' },
        { cat: 'realestate', url: 'https://cafef.vn/bat-dong-san.rss' },
        { cat: 'world', url: 'https://cafef.vn/tai-chinh-quoc-te.rss' },
      ] },
      { id: 'vietstock', name: 'Vietstock', home: 'https://vietstock.vn', feeds: [
        { cat: 'market', url: 'https://vietstock.vn/830/chung-khoan/co-phieu.rss' },
        { cat: 'business', url: 'https://vietstock.vn/737/doanh-nghiep/hoat-dong-kinh-doanh.rss' },
        { cat: 'macro', url: 'https://vietstock.vn/761/kinh-te/vi-mo.rss' },
        { cat: 'world', url: 'https://vietstock.vn/773/the-gioi/chung-khoan-the-gioi.rss' },
      ] },
      { id: 'investing', name: 'Investing', home: 'https://vn.investing.com/news', feeds: [
        { cat: 'market', url: 'https://vn.investing.com/rss/news_25.rss' },
        { cat: 'world', url: 'https://www.investing.com/rss/news_25.rss' },
        { cat: 'macro', url: 'https://www.investing.com/rss/news_14.rss' },
      ] },
      { id: 'reuters', name: 'Reuters', home: 'https://www.reuters.com/business/', stripTitle: ' - Reuters', noSummary: true, feeds: [
        { cat: 'world', url: 'https://news.google.com/rss/search?q=when:2d+site:reuters.com+markets&hl=en-US&gl=US&ceid=US:en' },
        { cat: 'macro', url: 'https://news.google.com/rss/search?q=when:2d+site:reuters.com+economy&hl=en-US&gl=US&ceid=US:en' },
      ] },
      { id: 'bloomberg', name: 'Bloomberg', home: 'https://www.bloomberg.com/markets', feeds: [
        { cat: 'world', url: 'https://feeds.bloomberg.com/markets/news.rss' },
        { cat: 'macro', url: 'https://feeds.bloomberg.com/economics/news.rss' },
      ] },
      { id: 'crawler', name: 'Tổng hợp VN', crawler: true, cat: 'market', home: 'https://github.com/ttqteo/news-crawler' },
    ],
  },

  // Trang Vĩ mô (macro.html, js/macro.js, js/macro-page.js). Số liệu đi qua edge function vst-macro (supabase/functions/vst-macro);
  // url mặc định = supabase.url + '/functions/v1/vst-macro', enabled: false để chỉ dùng đường dự phòng (gọi thẳng / proxy công khai).
  macro: {
    commodities: true,          // khối Hàng hóa: cần kho trên Supabase đã có nguồn 'pink', 'usda' (mục 11b schema.sql + hàm vst-macro)
    pullMs: 60000,              // hỏi kho dùng chung (macro_store) xem có gì mới, chỉ tải phần đổi
    calendarRefreshMs: 600000,  // tải lại lịch 10 phút/lần (Forex Factory giới hạn số lần gọi)
    newsRefreshMs: 300000,
    stripRefreshMs: 600000,
    newsMax: 60,
    historyYears: 10,           // khung lịch sử của biểu đồ chỉ tiêu
    // Tin vĩ mô: always = giữ cả tin không khớp chủ đề nào (thông cáo NHTW). Link mở tab mới.
    newsFeeds: [
      { name: 'Bloomberg', url: 'https://feeds.bloomberg.com/economics/news.rss' },
      { name: 'Reuters', url: 'https://news.google.com/rss/search?q=when:2d+site:reuters.com+economy&hl=en-US&gl=US&ceid=US:en', stripTitle: ' - Reuters' },
      { name: 'CNBC', url: 'https://www.cnbc.com/id/20910258/device/rss/rss.html' },
      { name: 'Investing', url: 'https://www.investing.com/rss/news_14.rss' },
      { name: 'Fed', url: 'https://www.federalreserve.gov/feeds/press_all.xml', always: true },
      { name: 'ECB', url: 'https://www.ecb.europa.eu/rss/press.html', always: true },
      { name: 'CafeF', url: 'https://cafef.vn/vi-mo-dau-tu.rss' },
      { name: 'CafeF', url: 'https://cafef.vn/tai-chinh-quoc-te.rss' },
      { name: 'Vietstock', url: 'https://vietstock.vn/761/kinh-te/vi-mo.rss' },
      { name: 'VnEconomy', url: 'https://vneconomy.vn/the-gioi.rss' },
    ],
    // Lịch họp chính sách (giờ công bố quyết định, UTC). Fed: federalreserve.gov (2027 là lịch dự kiến); ECB: ecb.europa.eu.
    // NHNN không công bố lịch họp cố định. Cập nhật khi sang năm mới.
    meetings: [
      { bank: 'Fed', at: '2027-01-27T19:00:00Z' }, { bank: 'Fed', at: '2027-03-17T18:00:00Z' },
      { bank: 'Fed', at: '2027-04-28T18:00:00Z' }, { bank: 'Fed', at: '2027-06-09T18:00:00Z' },
      { bank: 'Fed', at: '2027-07-28T18:00:00Z' }, { bank: 'Fed', at: '2027-09-15T18:00:00Z' },
      { bank: 'Fed', at: '2027-10-27T18:00:00Z', note: 'kèm họp chiến lược chính sách tiền tệ' }, { bank: 'Fed', at: '2027-11-17T19:00:00Z' },
      { bank: 'ECB', at: '2026-12-17T13:15:00Z' }, { bank: 'ECB', at: '2027-02-04T13:15:00Z' },
      { bank: 'ECB', at: '2027-03-18T13:15:00Z' }, { bank: 'ECB', at: '2027-04-29T12:15:00Z' },
      { bank: 'ECB', at: '2027-06-10T12:15:00Z' }, { bank: 'ECB', at: '2027-07-22T12:15:00Z' },
      { bank: 'ECB', at: '2027-09-09T12:15:00Z' }, { bank: 'ECB', at: '2027-10-28T12:15:00Z' },
      { bank: 'ECB', at: '2027-12-16T13:15:00Z' },
    ],
  },

  // Khung Phân tích ở cột phải Đồ thị kỹ thuật (js/analysis-pane.js): hội chẩn 6 vai trò, tính trong js/consult.js. Mọi điểm 0–1.
  // lin [a, b]: giá trị = a cho 0 điểm, = b cho 1 điểm, ở giữa tuyến tính (a > b thì đảo chiều).
  consult: {
    // Kết luận xét theo thứ tự (không bù trừ điểm giữa các thẻ):
    // 1) BÁN khi (KỸ THUẬT < sell.tech VÀ giá dưới MA50) HOẶC RỦI RO < sell.risk.
    // 2) MUA khi KỸ THUẬT ≥ gate.tech VÀ RỦI RO ≥ gate.risk VÀ điểm tổng hợp ≥ verdict.buy.
    // 3) Còn lại THEO DÕI.
    sell: { tech: 0.35, risk: 0.3 },
    gate: { risk: 0.3, tech: 0.6 },
    verdict: { buy: 0.55 },
    // Trọng số điểm tổng hợp (tổng = 1).
    weights: { scan: 0.15, tech: 0.35, sr: 0.10, vol: 0.15, risk: 0.25 },
    // sessions: giờ khớp lệnh liên tục (giờ VN, phút từ 0:00) để ước tính KL cả phiên khi phiên hôm nay chưa xong;
    // minFraction: chưa tới tỷ lệ phiên này thì coi như đã qua minFraction (tránh nhân KL quá lớn lúc mới mở cửa).
    scan: {
      volRatio: [0.5, 2], flowWeight: 0.5, period: 20,
      sessions: [[9 * 60, 11 * 60 + 30], [13 * 60, 14 * 60 + 45]], minFraction: 0.1,
      curve: VST.VOL_CURVE, // có thì dùng phần KL đã khớp theo giờ thay cho phần thời gian (sessions)
    },
    tech: {
      weights: { trend: 0.5, rsi: 0.2, macd: 0.3 },
      maFast: 20, maSlow: 50, rsiPeriod: 14,
      // RSI ≤ low → 0; low…ideal[0] tăng dần; trong ideal → 1; ideal[1]…high giảm về overbought; > high → overbought.
      rsi: { low: 30, ideal: [50, 65], high: 75, overbought: 0.3 },
      // Điểm MACD theo histogram (MACD − tín hiệu) phiên cuối và hướng so với phiên trước.
      macd: { upRising: 1, up: 0.7, downRising: 0.4, down: 0 },
    },
    // breakoutBars: bứt phá đỉnh 20 phiên trong N phiên gần nhất (giá vẫn giữ trên đỉnh cũ) → điểm breakout;
    // uptrendFloor: giá trên MA50 thì điểm tối thiểu này (mã khỏe hay sát đỉnh, không phạt).
    sr: { period: 20, breakout: 0.75, breakoutBars: 3, uptrendFloor: 0.5, ma: 50 },
    vol: { period: 20, sigma: [1.5, 5], valueBn: [1, 50], weightSigma: 0.5 },
    risk: { atrPeriod: 14, atrMult: 2, stopDist: [3, 10], drawdown: [10, 40], weightStop: 0.6, highBars: 250 },
    // Thanh điểm: < low → đỏ, < high → vàng, còn lại xanh.
    colors: { low: 0.4, high: 0.6 },
    // Số ngày dữ liệu nến ngày tải về (cần ≥ 60 phiên; 52 tuần cho mức giảm từ đỉnh).
    days: 400,
  },

  // Chỉ báo mặc định bật.
  defaultIndicators: { ma20: true, ma50: true, ma200: true, bb: false, vp: true, vol: true, rsi: true, macd: false },
};

// Supabase Auth. Publishable key là khóa CÔNG KHAI theo thiết kế (thay cho anon key),
// được phép nằm trong code web tĩnh; an toàn dữ liệu dựa vào Row Level Security.
// TUYỆT ĐỐI không đưa khóa secret / service_role vào đây hay bất kỳ file nào khác.
VST.config.supabase = {
  url: 'https://vrotlzkbcedsodbvhbqn.supabase.co',
  publishableKey: 'sb_publishable_96iNlSt5G1o1KBsSazQLgQ_ArrLxOdk',
};

// Lịch sử khớp lệnh trong ngày (VST.TradeHistorySource): máy chủ trung gian Supabase Edge Function `vst-ticks`
// (supabase/functions/vst-ticks, triển khai theo supabase/functions/README.md). url mặc định = <supabase.url>/functions/v1/vst-ticks.
// enabled: false = không gọi máy chủ trung gian; direct: false = không thử gọi thẳng TCBS.
VST.config.ticks = { enabled: true, direct: true, blockMs: 30 * 60000, retryMs: 2 * 60000 };

// Lịch sử định giá (VST.ValuationHistorySource, thẻ Dải định giá): máy chủ trung gian Supabase Edge Function `vst-val`
// (supabase/functions/vst-val, gọi hộ Vietcap IQ). url mặc định = <supabase.url>/functions/v1/vst-val; enabled: false = chỉ dùng nguồn dự phòng.
VST.config.valHistory = { enabled: true };

// Thị Trường Mỹ (VST.UsSource): máy chủ trung gian Supabase Edge Function `vst-us` (supabase/functions/vst-us) lấy nến, giá
// từ Yahoo Finance và bảng giá toàn thị trường từ Nasdaq. url mặc định = <supabase.url>/functions/v1/vst-us.
// enabled: false = không gọi máy chủ trung gian (chỉ thử gọi thẳng / qua proxy công khai, thường bị chặn trên trình duyệt).
VST.config.us = { enabled: true };

// Ngày nghỉ giao dịch chứng khoán VN lệch so với quy tắc tính sẵn trong js/market-clock.js (sửa theo lịch công bố hằng năm).
// Tết Đinh Mùi 2027: Sở giao dịch nghỉ 04/02 – 10/02, giao dịch lại từ 11/02/2027.
VST.config.marketHolidays = { add: ['2027-02-04 Tết Nguyên đán'], remove: ['2027-02-11'] };
