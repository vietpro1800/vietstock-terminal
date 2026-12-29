// Quét mẫu hình kỹ thuật (VST.patterns): hàm thuần, không DOM, không mạng; chạy được trong trình duyệt, Web Worker và Node.
// Khác js/chart-auto.js (AI Art: nhìn lại toàn bộ nến để vẽ), bộ máy này đi từng phiên từ trái sang phải: một tín hiệu ở phiên i
// chỉ dùng dữ liệu đến hết phiên i (đỉnh / đáy chỉ được dùng sau khi đã xác nhận). Nhờ vậy cùng một luật vừa quét phiên mới nhất
// vừa đếm lại được mọi lần xuất hiện trong quá khứ mà không nhìn trước tương lai.
//
//   scan(bars, opts)            → { n, events, forming, ctx }   mọi tín hiệu trong chuỗi nến + mẫu hình đang hình thành ở phiên cuối
//   ownStats(bars, events)      → tỷ lệ tăng / lợi nhuận sau 5, 10, 20 phiên của từng mẫu trên chính mã, kèm mốc "ngày bất kỳ"
//   Market()                    → cộng dồn cả thị trường: phần hơn / kém trung bình các mã cùng ngày, ý nghĩa thống kê
//   confidence(hit, stat)       → điểm tin cậy 0–100 từ hình dạng, khối lượng, xu hướng, thống kê cả thị trường
//
// Cách đo kết quả: mua ở giá MỞ CỬA phiên sau tín hiệu (không giả định mua được giá đóng cửa ngày báo), bán ở giá đóng cửa sau h phiên,
// chưa trừ phí. Phiên sau mở cửa là trần / sàn trắng bên bán (một giá cả phiên) thì không tính vì không mua được.
// Nến: [{ time (giây), open, high, low, close, volume }] tăng dần theo thời gian.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const I = () => VST.indicators;

  const HORIZONS = [5, 10, 20];

  const GROUPS = [
    { id: 'price', label: 'Mẫu hình giá' },
    { id: 'brk', label: 'Phá đỉnh, phá đáy' },
    { id: 'vol', label: 'Khối lượng, dòng tiền' },
    { id: 'ma', label: 'Giao cắt MA' },
    { id: 'div', label: 'Phân kỳ' },
    { id: 'candle', label: 'Mẫu hình nến' },
  ];

  // dir: 1 báo tăng, -1 báo giảm. rev: mẫu đảo chiều (điểm xu hướng chấm khác mẫu tiếp diễn).
  // ohlc: cần đủ mở / cao / thấp (tỷ giá ECB chỉ có giá đóng cửa); vol: cần khối lượng. form: có dạng "đang hình thành".
  const LIST = [
    // ----- Mẫu hình giá -----
    { id: 'vcp', group: 'price', label: 'VCP (nền co hẹp Minervini)', dir: 1, form: true, desc: 'Trong xu hướng tăng (đã tăng ≥ 25%), các nhịp chỉnh nông dần (mỗi nhịp ≤ 75% nhịp trước, nhịp cuối ≤ 12%). Báo khi giá đóng cửa vượt đỉnh nhịp co cuối.' },
    { id: 'cupHandle', group: 'price', label: 'Cốc tay cầm', dir: 1, form: true, desc: 'Hai miệng cốc gần bằng nhau, đáy tròn sâu 10–50%, tay cầm không rơi quá nửa trên cốc. Báo khi đóng cửa vượt miệng cốc.' },
    { id: 'flatBase', group: 'price', label: 'Nền giá tích lũy', dir: 1, form: true, desc: 'Sau nhịp tăng ≥ 20%, giá đi ngang ≥ 25 phiên trong biên không quá 15%. Báo khi đóng cửa vượt đỉnh nền.' },
    { id: 'bullFlag', group: 'price', label: 'Cờ tăng', dir: 1, form: true, desc: 'Cột cờ tăng nhanh ≥ 4,5 ATR trong 15 phiên, sau đó nghỉ 4–15 phiên hồi không quá nửa cột. Báo khi đóng cửa vượt cạnh trên lá cờ.' },
    { id: 'highFlag', group: 'price', label: 'Cờ cao và chặt', dir: 1, form: true, desc: 'Tăng ≥ 90% trong 40 phiên rồi nghỉ, giảm không quá 25% (mẫu "high tight flag" của O’Neil). Hiếm, thường là mã đầu cơ.' },
    { id: 'ascTri', group: 'price', label: 'Tam giác tăng', dir: 1, form: true, desc: 'Đỉnh ngang, đáy cao dần. Báo khi đóng cửa vượt cạnh trên.' },
    { id: 'symTriUp', group: 'price', label: 'Tam giác cân vượt lên', dir: 1, form: true, desc: 'Đỉnh thấp dần, đáy cao dần, giá đóng cửa thoát lên trên.' },
    { id: 'fallWedge', group: 'price', label: 'Nêm giảm', dir: 1, rev: true, form: true, desc: 'Đỉnh và đáy cùng thấp dần nhưng hẹp lại. Báo khi đóng cửa vượt cạnh trên.' },
    { id: 'rectUp', group: 'price', label: 'Hộp giá vượt lên', dir: 1, form: true, desc: 'Giá đi giữa hai mức ngang, mỗi mức chạm ít nhất 2 lần, rồi đóng cửa vượt cạnh trên.' },
    { id: 'dblBottom', group: 'price', label: 'Hai đáy', dir: 1, rev: true, form: true, desc: 'Sau nhịp giảm, hai đáy gần bằng nhau cách ≥ 10 phiên. Báo khi đóng cửa vượt đỉnh giữa hai đáy.' },
    { id: 'triBottom', group: 'price', label: 'Ba đáy', dir: 1, rev: true, form: true, desc: 'Ba đáy gần bằng nhau. Báo khi đóng cửa vượt đỉnh cao nhất ở giữa.' },
    { id: 'invHS', group: 'price', label: 'Vai đầu vai ngược', dir: 1, rev: true, form: true, desc: 'Ba đáy, đáy giữa thấp nhất, hai vai gần bằng nhau. Báo khi đóng cửa vượt đường cổ.' },
    { id: 'bearFlag', group: 'price', label: 'Cờ giảm', dir: -1, form: true, desc: 'Rơi nhanh ≥ 4,5 ATR rồi hồi yếu 4–15 phiên. Báo khi đóng cửa thủng cạnh dưới lá cờ.' },
    { id: 'descTri', group: 'price', label: 'Tam giác giảm', dir: -1, form: true, desc: 'Đáy ngang, đỉnh thấp dần. Báo khi đóng cửa thủng cạnh dưới.' },
    { id: 'symTriDown', group: 'price', label: 'Tam giác cân thủng xuống', dir: -1, form: true, desc: 'Đỉnh thấp dần, đáy cao dần, giá đóng cửa thoát xuống dưới.' },
    { id: 'riseWedge', group: 'price', label: 'Nêm tăng', dir: -1, rev: true, form: true, desc: 'Đỉnh và đáy cùng cao dần nhưng hẹp lại. Báo khi đóng cửa thủng cạnh dưới.' },
    { id: 'rectDown', group: 'price', label: 'Hộp giá thủng xuống', dir: -1, form: true, desc: 'Giá đi giữa hai mức ngang rồi đóng cửa thủng cạnh dưới.' },
    { id: 'dblTop', group: 'price', label: 'Hai đỉnh', dir: -1, rev: true, form: true, desc: 'Sau nhịp tăng, hai đỉnh gần bằng nhau. Báo khi đóng cửa thủng đáy giữa hai đỉnh.' },
    { id: 'triTop', group: 'price', label: 'Ba đỉnh', dir: -1, rev: true, form: true, desc: 'Ba đỉnh gần bằng nhau. Báo khi đóng cửa thủng đáy thấp nhất ở giữa.' },
    { id: 'headShoulders', group: 'price', label: 'Vai đầu vai', dir: -1, rev: true, form: true, desc: 'Ba đỉnh, đỉnh giữa cao nhất, hai vai gần bằng nhau. Báo khi đóng cửa thủng đường cổ.' },
    // ----- Phá đỉnh, phá đáy -----
    { id: 'high52', group: 'brk', label: 'Phá đỉnh 52 tuần', dir: 1, desc: 'Đóng cửa cao hơn mọi đỉnh 250 phiên trước, lần đầu trong 10 phiên.' },
    { id: 'brk20v', group: 'brk', label: 'Vượt đỉnh 20 phiên kèm khối lượng', dir: 1, vol: true, desc: 'Đóng cửa vượt đỉnh 20 phiên trước, khối lượng ≥ 1,5 lần trung bình 20 phiên.' },
    { id: 'squeezeUp', group: 'brk', label: 'Bollinger bó hẹp rồi bung lên', dir: 1, desc: 'Độ rộng dải Bollinger vừa ở mức hẹp nhất 120 phiên (10% thấp nhất), giá đóng cửa vượt dải trên.' },
    { id: 'spring', group: 'brk', label: 'Rũ bỏ (thủng đáy giả)', dir: 1, rev: true, ohlc: true, desc: 'Trong phiên thủng đáy 20 phiên nhưng đóng cửa quay lại trên đáy cũ, ở nửa trên biên độ phiên (spring của Wyckoff).' },
    { id: 'low52', group: 'brk', label: 'Thủng đáy 52 tuần', dir: -1, desc: 'Đóng cửa thấp hơn mọi đáy 250 phiên trước, lần đầu trong 10 phiên.' },
    { id: 'squeezeDown', group: 'brk', label: 'Bollinger bó hẹp rồi gãy xuống', dir: -1, desc: 'Dải Bollinger vừa bó hẹp nhất 120 phiên, giá đóng cửa thủng dải dưới.' },
    { id: 'upthrust', group: 'brk', label: 'Vượt đỉnh giả', dir: -1, rev: true, ohlc: true, desc: 'Trong phiên vượt đỉnh 20 phiên nhưng đóng cửa rơi lại dưới đỉnh cũ, ở nửa dưới biên độ phiên.' },
    // ----- Khối lượng, dòng tiền -----
    { id: 'volUp', group: 'vol', label: 'Nổ khối lượng, giá tăng', dir: 1, vol: true, desc: 'Khối lượng ≥ 2 lần trung bình 20 phiên, giá tăng ≥ 0,7 ATR và đóng cửa ở nửa trên biên độ phiên.' },
    { id: 'pocket', group: 'vol', label: 'Pocket pivot', dir: 1, vol: true, desc: 'Phiên tăng có khối lượng lớn hơn mọi phiên giảm trong 10 phiên trước, giá trên MA10 và MA50 (Morales & Kacher).' },
    { id: 'accum', group: 'vol', label: 'Gom hàng liên tục', dir: 1, vol: true, desc: 'Trong 15 phiên có ≥ 5 phiên tăng với khối lượng trên trung bình và không quá 1 phiên giảm kiểu phân phối.' },
    { id: 'obvLead', group: 'vol', label: 'Dòng tiền đi trước giá', dir: 1, vol: true, desc: 'OBV lập đỉnh 60 phiên trong khi giá còn cách đỉnh 60 phiên ít nhất 3%.' },
    { id: 'climaxSell', group: 'vol', label: 'Bán tháo cạn kiệt', dir: 1, rev: true, vol: true, ohlc: true, desc: 'Đang giảm sâu, khối lượng ≥ 2,5 lần trung bình, thủng đáy 10 phiên nhưng rút chân: đóng cửa ở nửa trên biên độ.' },
    { id: 'volDown', group: 'vol', label: 'Nổ khối lượng, giá giảm', dir: -1, vol: true, desc: 'Khối lượng ≥ 2 lần trung bình 20 phiên, giá giảm ≥ 0,7 ATR và đóng cửa ở nửa dưới biên độ phiên.' },
    { id: 'distrib', group: 'vol', label: 'Phân phối dồn dập', dir: -1, vol: true, desc: 'Trong 15 phiên có ≥ 5 phiên giảm với khối lượng lớn hơn hôm trước và trên trung bình.' },
    // ----- Giao cắt MA -----
    { id: 'golden', group: 'ma', label: 'MA50 cắt lên MA200', dir: 1, desc: 'Giao cắt vàng: trung bình 50 phiên cắt lên trên trung bình 200 phiên.' },
    { id: 'ma2050', group: 'ma', label: 'MA20 cắt lên MA50', dir: 1, desc: 'Trung bình 20 phiên cắt lên trên trung bình 50 phiên.' },
    { id: 'above200', group: 'ma', label: 'Giá vượt lên MA200', dir: 1, desc: 'Đóng cửa vượt MA200 sau ít nhất 20 phiên nằm dưới.' },
    { id: 'maFan', group: 'ma', label: 'MA chụm rồi xòe lên', dir: 1, desc: 'MA10, MA20, MA50 vừa chụm trong 3% giá, nay xếp MA10 > MA20 > MA50 và giá nằm trên cả ba.' },
    { id: 'death', group: 'ma', label: 'MA50 cắt xuống MA200', dir: -1, desc: 'Giao cắt tử thần: trung bình 50 phiên cắt xuống dưới trung bình 200 phiên.' },
    { id: 'ma2050d', group: 'ma', label: 'MA20 cắt xuống MA50', dir: -1, desc: 'Trung bình 20 phiên cắt xuống dưới trung bình 50 phiên.' },
    { id: 'below200', group: 'ma', label: 'Giá thủng MA200', dir: -1, desc: 'Đóng cửa thủng MA200 sau ít nhất 20 phiên nằm trên.' },
    // ----- Phân kỳ -----
    { id: 'rsiBull', group: 'div', label: 'Phân kỳ tăng RSI', dir: 1, rev: true, desc: 'Đáy giá sau thấp hơn đáy trước nhưng RSI cao hơn, đáy đầu có RSI dưới 40. Báo khi đáy sau đã xác nhận (3 phiên).' },
    { id: 'macdBull', group: 'div', label: 'Phân kỳ tăng MACD', dir: 1, rev: true, desc: 'Đáy giá thấp hơn nhưng đáy MACD cao hơn, MACD còn dưới 0.' },
    { id: 'rsiBear', group: 'div', label: 'Phân kỳ giảm RSI', dir: -1, rev: true, desc: 'Đỉnh giá sau cao hơn nhưng RSI thấp hơn, đỉnh đầu có RSI trên 60.' },
    { id: 'macdBear', group: 'div', label: 'Phân kỳ giảm MACD', dir: -1, rev: true, desc: 'Đỉnh giá cao hơn nhưng đỉnh MACD thấp hơn, MACD còn trên 0.' },
    // ----- Mẫu hình nến -----
    { id: 'bullEngulf', group: 'candle', label: 'Nhấn chìm tăng', dir: 1, rev: true, ohlc: true, desc: 'Sau nhịp giảm, nến xanh có thân trùm hết thân nến đỏ trước.' },
    { id: 'morningStar', group: 'candle', label: 'Sao mai', dir: 1, rev: true, ohlc: true, desc: 'Nến đỏ dài, nến thân nhỏ, rồi nến xanh đóng cửa vượt giữa thân nến đỏ.' },
    { id: 'hammer', group: 'candle', label: 'Búa', dir: 1, rev: true, ohlc: true, desc: 'Sau nhịp giảm, bóng dưới dài ≥ 2 lần thân, gần như không có bóng trên.' },
    { id: 'invHammer', group: 'candle', label: 'Búa ngược', dir: 1, rev: true, ohlc: true, desc: 'Sau nhịp giảm, bóng trên dài ≥ 2 lần thân, gần như không có bóng dưới.' },
    { id: 'piercing', group: 'candle', label: 'Đường xuyên', dir: 1, rev: true, ohlc: true, desc: 'Nến xanh mở dưới giá đóng cửa nến đỏ trước và đóng cửa vượt giữa thân nến đó.' },
    { id: 'soldiers', group: 'candle', label: 'Ba chàng lính trắng', dir: 1, ohlc: true, desc: 'Ba nến xanh thân dài liên tiếp, đóng cửa cao dần và gần đỉnh phiên.' },
    { id: 'haramiBull', group: 'candle', label: 'Harami tăng', dir: 1, rev: true, ohlc: true, desc: 'Sau nhịp giảm, nến xanh nhỏ nằm gọn trong thân nến đỏ dài trước.' },
    { id: 'insideUp', group: 'candle', label: 'Ba nến trong tăng', dir: 1, rev: true, ohlc: true, desc: 'Harami tăng được xác nhận: nến thứ ba đóng cửa vượt giá mở cửa nến đỏ đầu.' },
    { id: 'dragonfly', group: 'candle', label: 'Doji chuồn chuồn', dir: 1, rev: true, ohlc: true, desc: 'Sau nhịp giảm, mở cửa ≈ đóng cửa ở sát đỉnh phiên, bóng dưới dài.' },
    { id: 'tweezerB', group: 'candle', label: 'Nhíp đáy', dir: 1, rev: true, ohlc: true, desc: 'Hai phiên liền có đáy bằng nhau, phiên sau đổi màu xanh.' },
    { id: 'maruBull', group: 'candle', label: 'Marubozu tăng', dir: 1, ohlc: true, desc: 'Nến xanh thân dài ≥ 1,2 ATR, gần như không có bóng.' },
    { id: 'bearEngulf', group: 'candle', label: 'Nhấn chìm giảm', dir: -1, rev: true, ohlc: true, desc: 'Sau nhịp tăng, nến đỏ có thân trùm hết thân nến xanh trước.' },
    { id: 'eveningStar', group: 'candle', label: 'Sao hôm', dir: -1, rev: true, ohlc: true, desc: 'Nến xanh dài, nến thân nhỏ, rồi nến đỏ đóng cửa dưới giữa thân nến xanh.' },
    { id: 'shooting', group: 'candle', label: 'Sao băng', dir: -1, rev: true, ohlc: true, desc: 'Sau nhịp tăng, bóng trên dài ≥ 2 lần thân, gần như không có bóng dưới.' },
    { id: 'hanging', group: 'candle', label: 'Người treo cổ', dir: -1, rev: true, ohlc: true, desc: 'Hình búa nhưng xuất hiện sau nhịp tăng.' },
    { id: 'darkCloud', group: 'candle', label: 'Mây đen che phủ', dir: -1, rev: true, ohlc: true, desc: 'Nến đỏ mở trên giá đóng cửa nến xanh trước và đóng cửa dưới giữa thân nến đó.' },
    { id: 'crows', group: 'candle', label: 'Ba con quạ đen', dir: -1, ohlc: true, desc: 'Ba nến đỏ thân dài liên tiếp, đóng cửa thấp dần và gần đáy phiên.' },
    { id: 'haramiBear', group: 'candle', label: 'Harami giảm', dir: -1, rev: true, ohlc: true, desc: 'Sau nhịp tăng, nến đỏ nhỏ nằm gọn trong thân nến xanh dài trước.' },
    { id: 'insideDown', group: 'candle', label: 'Ba nến trong giảm', dir: -1, rev: true, ohlc: true, desc: 'Harami giảm được xác nhận: nến thứ ba đóng cửa dưới giá mở cửa nến xanh đầu.' },
    { id: 'gravestone', group: 'candle', label: 'Doji bia mộ', dir: -1, rev: true, ohlc: true, desc: 'Sau nhịp tăng, mở cửa ≈ đóng cửa ở sát đáy phiên, bóng trên dài.' },
    { id: 'tweezerT', group: 'candle', label: 'Nhíp đỉnh', dir: -1, rev: true, ohlc: true, desc: 'Hai phiên liền có đỉnh bằng nhau, phiên sau đổi màu đỏ.' },
    { id: 'maruBear', group: 'candle', label: 'Marubozu giảm', dir: -1, ohlc: true, desc: 'Nến đỏ thân dài ≥ 1,2 ATR, gần như không có bóng.' },
  ];
  const BY = {};
  LIST.forEach((p) => { BY[p.id] = p; });
  const get = (id) => BY[id] || null;

  // ---------- Hàm phụ ----------

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const pct = (v) => Math.round(clamp(v, 0, 1) * 100);
  function maxIn(a, i, j) { let m = -Infinity; for (let k = i < 0 ? 0 : i; k <= j; k++) if (a[k] > m) m = a[k]; return m; }
  function minIn(a, i, j) { let m = Infinity; for (let k = i < 0 ? 0 : i; k <= j; k++) if (a[k] < m) m = a[k]; return m; }
  function argMax(a, i, j) { let q = i < 0 ? 0 : i; for (let k = q + 1; k <= j; k++) if (a[k] > a[q]) q = k; return q; }
  function argMin(a, i, j) { let q = i < 0 ? 0 : i; for (let k = q + 1; k <= j; k++) if (a[k] < a[q]) q = k; return q; }
  function avgIn(a, i, j) { let s = 0, n = 0; for (let k = i < 0 ? 0 : i; k <= j; k++) { s += a[k]; n++; } return n ? s / n : 0; }
  const at = (ln, i) => ln.p + ln.m * (i - ln.i);
  const lineOf = (a, b) => ({ i: a.i, p: a.p, m: b.i === a.i ? 0 : (b.p - a.p) / (b.i - a.i) });

  // Nhận [{time, open…}] hoặc cột số { t, o, h, l, c, v } (Float64Array, dạng gửi vào Web Worker).
  function columns(bars) {
    if (bars && bars.c && bars.t) return { n: bars.c.length, t: bars.t, o: bars.o, h: bars.h, l: bars.l, c: bars.c, v: bars.v };
    const n = bars ? bars.length : 0;
    const d = { n: n, t: new Float64Array(n), o: new Float64Array(n), h: new Float64Array(n), l: new Float64Array(n), c: new Float64Array(n), v: new Float64Array(n) };
    for (let i = 0; i < n; i++) {
      const b = bars[i];
      d.t[i] = b.time; d.o[i] = b.open; d.h[i] = b.high; d.l[i] = b.low; d.c[i] = b.close; d.v[i] = b.volume || 0;
    }
    return d;
  }

  // Nến ngày → nến tuần. t = thứ Hai của tuần (mọi mã cùng mốc để so cùng tuần), t0 = phiên đầu tiên có giao dịch (mốc nến tuần của Đồ thị kỹ thuật),
  // v = khối lượng TB mỗi phiên trong tuần nên tuần đang chạy vẫn so được với các tuần trước và GTGD vẫn tính theo ngày.
  function weekly(cols) {
    const s = columns(cols), wk = [];
    let cur = null;
    for (let i = 0; i < s.n; i++) {
      const day = Math.floor((s.t[i] + 25200) / 86400), mon = day - ((day + 3) % 7); // ngày 0 (1/1/1970) là thứ Năm
      if (!cur || cur.k !== mon) { cur = { k: mon, t0: s.t[i], o: s.o[i], h: s.h[i], l: s.l[i], c: s.c[i], v: s.v[i], n: 1 }; wk.push(cur); } else {
        cur.h = Math.max(cur.h, s.h[i]); cur.l = Math.min(cur.l, s.l[i]); cur.c = s.c[i]; cur.v += s.v[i]; cur.n++;
      }
    }
    const f = (g) => Float64Array.from(wk, g);
    return { n: wk.length, t: f((x) => x.k * 86400), t0: f((x) => x.t0), o: f((x) => x.o), h: f((x) => x.h), l: f((x) => x.l), c: f((x) => x.c), v: f((x) => x.v / x.n) };
  }

  // ----- Nhìn lại ngày cũ -----
  const vnDay = (t) => Math.floor((t + 25200) / 86400);
  // Ngày cách phiên cuối `back` phiên, theo lịch chung của các mã đưa vào (bỏ ngày chỉ có ít mã).
  function cutDay(list, back) {
    const cnt = new Map();
    list.slice(0, 80).forEach((c) => { for (let i = Math.max(0, c.n - back - 40); i < c.n; i++) { const k = vnDay(c.t[i]); cnt.set(k, (cnt.get(k) || 0) + 1); } });
    const need = Math.min(list.length, 80) * 0.3, days = Array.from(cnt.keys()).filter((k) => cnt.get(k) >= need).sort((a, b) => a - b);
    return days.length ? days[Math.max(0, days.length - 1 - back)] : null;
  }
  function lastAt(c, day) { let a = 0, b = c.n; while (a < b) { const m = (a + b) >> 1; if (vnDay(c.t[m]) <= day) a = m + 1; else b = m; } return a; }
  // Bỏ mọi nến sau `day`.
  function cutAt(c, day) {
    const n = day == null ? c.n : lastAt(c, day), out = { n: n };
    ['t', 't0', 'o', 'h', 'l', 'c', 'v'].forEach((k) => { if (c[k]) out[k] = c[k].slice(0, n); });
    return out;
  }
  // Mua mở cửa phiên ngay sau `day`, tính tới giá đóng cửa mới nhất: { ret, bars, hit: 'target' | 'stop' | null (mức nào chạm trước theo hình h) }.
  function after(c, day, h) {
    const i = lastAt(c, day);
    if (i < 1 || i >= c.n || !(c.o[i] > 0)) return null;
    const out = { ret: c.c[c.n - 1] / c.o[i] - 1, bars: c.n - i, hit: null };
    if (h) for (let k = i; k < c.n && !out.hit; k++) {
      if (h.dir > 0 ? c.l[k] <= h.stop : c.h[k] >= h.stop) out.hit = 'stop';
      else if (h.dir > 0 ? c.h[k] >= h.target : c.l[k] <= h.target) out.hit = 'target';
    }
    return out;
  }

  // Trung bình trượt nhanh (tổng dồn); null khi chưa đủ phiên.
  function smaFast(a, p) {
    const n = a.length, out = new Array(n).fill(null);
    let s = 0;
    for (let i = 0; i < n; i++) { s += a[i]; if (i >= p) s -= a[i - p]; if (i >= p - 1) out[i] = s / p; }
    return out;
  }

  // Chỉ báo dùng chung cho mọi mẫu. volPrev[i]: KL trung bình 20 phiên TRƯỚC phiên i.
  function prepare(bars, opts) {
    const d = columns(bars);
    const n = d.n, ind = I();
    const c = Array.from(d.c), h = Array.from(d.h), l = Array.from(d.l);
    d.minPct = opts && opts.minPct != null ? opts.minPct : 0.02;
    d.year = opts && opts.year ? opts.year : 250; // số nến của 1 năm (khung tuần: 52)
    const a = ind.atr(h, l, c, 14);
    d.atr = new Float64Array(n);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += h[i] - l[i];
      let x = a[i] != null ? a[i] : sum / (i + 1);
      if (!(x > c[i] * 0.0005)) x = Math.max(c[i] * 0.0005, 1e-9);
      d.atr[i] = x;
    }
    d.ma10 = smaFast(c, 10); d.ma20 = smaFast(c, 20); d.ma50 = smaFast(c, 50); d.ma150 = smaFast(c, 150); d.ma200 = smaFast(c, 200);
    d.rsi = ind.rsi(c, 14);
    d.macd = ind.macd(c, 12, 26, 9).macd;
    let vs = 0, flat = 0;
    for (let i = 0; i < n; i++) { if (d.v[i] > 0) vs++; if (h[i] === l[i]) flat++; }
    d.hasVol = !(opts && opts.vol === false) && vs > n * 0.5;
    // Chuỗi chỉ có giá đóng cửa (tỷ giá ECB): mở = cao = thấp = đóng ở hầu hết các phiên.
    d.hasOhlc = !(opts && opts.ohlc === false) && flat < n * 0.8;
    d.volPrev = new Float64Array(n);
    let s20 = 0;
    for (let i = 0; i < n; i++) {
      d.volPrev[i] = i >= 10 ? s20 / Math.min(i, 20) : 0;
      s20 += d.v[i];
      if (i >= 20) s20 -= d.v[i - 20];
    }
    d.obv = new Float64Array(n);
    for (let i = 1; i < n; i++) d.obv[i] = d.obv[i - 1] + (c[i] > c[i - 1] ? d.v[i] : c[i] < c[i - 1] ? -d.v[i] : 0);
    // Độ rộng dải Bollinger 20, 2 và hai biên.
    d.bbU = new Array(n).fill(null); d.bbL = new Array(n).fill(null); d.bw = new Array(n).fill(null);
    let q = 0, s = 0;
    for (let i = 0; i < n; i++) {
      s += c[i]; q += c[i] * c[i];
      if (i >= 20) { s -= c[i - 20]; q -= c[i - 20] * c[i - 20]; }
      if (i >= 19) {
        const m = s / 20, sd = Math.sqrt(Math.max(0, q / 20 - m * m));
        d.bbU[i] = m + 2 * sd; d.bbL[i] = m - 2 * sd; d.bw[i] = m > 0 ? (4 * sd) / m : null;
      }
    }
    return d;
  }

  // ZigZag nhân quả: mỗi đỉnh / đáy kèm phiên xác nhận `at` (phiên giá đã đi ngược ≥ dev). Danh sách theo thứ tự xác nhận.
  function zigzag(d, mult) {
    const out = [];
    const dev = (i) => Math.max(mult * d.atr[i], d.minPct * d.c[i]);
    let trend = 0, hi = 0, lo = 0, cand = 0;
    for (let i = 1; i < d.n; i++) {
      if (!trend) {
        if (d.h[i] > d.h[hi]) hi = i;
        if (d.l[i] < d.l[lo]) lo = i;
        if (d.h[hi] - d.l[lo] >= dev(i)) {
          if (lo < hi) { out.push({ i: lo, k: 'L', p: d.l[lo], at: i }); trend = 1; cand = hi; }
          else { out.push({ i: hi, k: 'H', p: d.h[hi], at: i }); trend = -1; cand = lo; }
        }
      } else if (trend > 0) {
        if (d.h[i] >= d.h[cand]) cand = i;
        else if (d.h[cand] - d.l[i] >= dev(i)) { out.push({ i: cand, k: 'H', p: d.h[cand], at: i }); trend = -1; cand = argMin(d.l, cand + 1, i); }
      } else if (d.l[i] <= d.l[cand]) cand = i;
      else if (d.h[i] - d.l[cand] >= dev(i)) { out.push({ i: cand, k: 'L', p: d.l[cand], at: i }); trend = 1; cand = argMax(d.h, cand + 1, i); }
    }
    return out;
  }

  // ---------- Mẫu hình giá: mỗi hàm trả "thế" (setup) chờ phá vỡ hoặc null ----------
  // Thế: { id, dir, line: mức phá vỡ (đường thẳng), inv: đường / mức hỏng mẫu, alt: mẫu phá ngược chiều, h: chiều cao để tính mục tiêu,
  //        until: phiên hết hạn, shape 0–100, path: [[i, giá, nhãn]], lines: [[i1, p1, i2, p2]] }.

  const flatLine = (i, p) => ({ i: i, p: p, m: 0 });

  function reversal(d, Z, i) {
    const n = Z.length;
    if (n < 3) return null;
    const last = Z[n - 1];
    const top = last.k === 'H', dir = top ? -1 : 1;
    const a = d.atr[i];
    const near = (x, y) => Math.abs(x - y) <= 0.7 * a + 0.25 * d.minPct * Math.max(x, y);
    const nr = (x, y) => 1 - Math.abs(x - y) / (0.7 * a + 0.25 * d.minPct * Math.max(x, y));
    const until = i + 40;
    const lab = top ? 'Đỉnh ' : 'Đáy ';
    // Trước mẫu phải có xu hướng để đảo: giá từng ở xa phía đối diện đường cổ.
    const prior = (from, neck, height) => {
      const w0 = Math.max(0, from - 60);
      return top ? neck - minIn(d.l, w0, from) >= 0.5 * height : maxIn(d.h, w0, from) - neck >= 0.5 * height;
    };
    if (n >= 5) {
      const s1 = Z[n - 5], n1 = Z[n - 4], hd = Z[n - 3], n2 = Z[n - 2], s2 = last;
      const neck = lineOf(n1, n2), hNeck = at(neck, hd.i);
      const height = Math.abs(hd.p - hNeck);
      const out = top ? 1 : -1; // hướng "ra ngoài" của đỉnh / đáy
      const span = s2.i - s1.i;
      if (span <= 160 && height >= 2 * a) {
        const headOut = Math.min(out * (hd.p - s1.p), out * (hd.p - s2.p));
        const inside = out * (s1.p - Math.max(out * n1.p, out * n2.p) * out) > 0 && out * (s2.p - Math.max(out * n1.p, out * n2.p) * out) > 0;
        if (headOut >= 0.8 * a && inside && Math.abs(s1.p - s2.p) <= 0.35 * height && Math.abs(n2.p - n1.p) <= 0.5 * height && prior(s1.i, hNeck, height)) {
          return {
            id: top ? 'headShoulders' : 'invHS', dir: dir, line: neck, inv: flatLine(i, hd.p), h: height, until: until,
            shape: pct(0.4 + 0.35 * (1 - Math.abs(s1.p - s2.p) / (0.35 * height)) + 0.25 * (1 - Math.abs((hd.i - s1.i) - (s2.i - hd.i)) / span)),
            path: [[s1.i, s1.p, 'Vai trái'], [n1.i, n1.p, ''], [hd.i, hd.p, 'Đầu'], [n2.i, n2.p, ''], [s2.i, s2.p, 'Vai phải']], neck: [n1.i, n1.p], prio: 3,
          };
        }
        if (near(s1.p, hd.p) && near(hd.p, s2.p) && near(s1.p, s2.p) && inside && span >= 16) {
          const lv = top ? Math.min(n1.p, n2.p) : Math.max(n1.p, n2.p);
          const ex = top ? Math.max(s1.p, hd.p, s2.p) : Math.min(s1.p, hd.p, s2.p);
          if (prior(s1.i, lv, Math.abs(ex - lv))) {
            return {
              id: top ? 'triTop' : 'triBottom', dir: dir, line: flatLine(n1.i, lv), inv: flatLine(i, ex + out * 0.4 * a), h: Math.abs(ex - lv), until: until,
              shape: pct(0.45 + 0.55 * Math.min(nr(s1.p, hd.p), nr(hd.p, s2.p))),
              path: [[s1.i, s1.p, lab + '1'], [n1.i, n1.p, ''], [hd.i, hd.p, lab + '2'], [n2.i, n2.p, ''], [s2.i, s2.p, lab + '3']], neck: [n1.i, lv], prio: 2,
            };
          }
        }
      }
    }
    const p1 = Z[n - 3], mid = Z[n - 2];
    const height = Math.abs((p1.p + last.p) / 2 - mid.p);
    if (near(p1.p, last.p) && last.i - p1.i >= 10 && last.i - p1.i <= 120 && height >= 2.5 * a && prior(p1.i, mid.p, height)) {
      const ex = top ? Math.max(p1.p, last.p) : Math.min(p1.p, last.p);
      return {
        id: top ? 'dblTop' : 'dblBottom', dir: dir, line: flatLine(mid.i, mid.p), inv: flatLine(i, ex + (top ? 1 : -1) * 0.4 * a), h: height, until: until,
        shape: pct(0.4 + 0.35 * nr(p1.p, last.p) + 0.25 * clamp((height / a - 2.5) / 4, 0, 1)),
        path: [[p1.i, p1.p, lab + '1'], [mid.i, mid.p, ''], [last.i, last.p, lab + '2']], neck: [mid.i, mid.p], prio: 1,
      };
    }
    return null;
  }

  // Tam giác, nêm, hộp giá: 2 đỉnh + 2 đáy đã xác nhận gần nhất.
  function converging(d, Z, i) {
    const n = Z.length;
    if (n < 4) return null;
    const four = Z.slice(n - 4);
    const H = four.filter((p) => p.k === 'H'), L = four.filter((p) => p.k === 'L');
    if (H.length !== 2 || L.length !== 2) return null;
    const s = four[0].i, a = d.atr[i];
    if (i - s < 15 || i - s > 130) return null;
    const up = lineOf(H[0], H[1]), lo = lineOf(L[0], L[1]);
    const w0 = at(up, s) - at(lo, s), w1 = at(up, i) - at(lo, i);
    if (!(w0 >= 2.5 * a) || !(w1 > 0.3 * a)) return null;
    const du = at(up, i) - at(up, s), dl = at(lo, i) - at(lo, s);
    const tol = 0.25 * w0, F = (x) => Math.abs(x) <= tol, R = (x) => x > tol, D = (x) => x < -tol;
    const narrow = w1 / w0;
    let id = null, dir = 1, alt = null;
    if (F(du) && F(dl) && narrow > 0.7) { id = 'rectUp'; alt = 'rectDown'; }
    else if (narrow > 0.85) return null;
    else if (F(du) && R(dl)) id = 'ascTri';
    else if (D(du) && F(dl)) { id = 'descTri'; dir = -1; }
    else if (D(du) && R(dl)) { id = 'symTriUp'; alt = 'symTriDown'; }
    else if (R(du) && R(dl)) { id = 'riseWedge'; dir = -1; }
    else if (D(du) && D(dl)) id = 'fallWedge';
    if (!id) return null;
    // Đỉnh tam giác còn cách bao xa: phá vỡ sát mũi nhọn ít ý nghĩa.
    const apex = up.m < lo.m ? i + w1 / (lo.m - up.m) : Infinity;
    // Giá đang nằm ngoài hai cạnh lúc vừa nhận ra mẫu thì bỏ (đã phá trước khi xác nhận).
    if (d.c[i] > at(up, i) + 0.5 * a || d.c[i] < at(lo, i) - 0.5 * a) return null;
    const box = [[H[0].i, H[0].p, i, at(up, i)], [L[0].i, L[0].p, i, at(lo, i)]];
    return {
      id: id, dir: dir, line: dir > 0 ? up : lo, inv: dir > 0 ? lo : up, alt: alt, h: w0, until: Math.min(i + 30, Math.floor(s + 0.95 * (apex - s))),
      shape: pct(0.45 + 0.3 * clamp((0.85 - (id === 'rectUp' ? 0.85 - Math.abs(1 - narrow) : narrow)) / 0.45, 0, 1) + 0.25 * clamp((i - s) / 50, 0, 1)),
      path: four.map((p) => [p.i, p.p, '']), lines: box, upper: up, lower: lo,
    };
  }

  // Cờ: tính lại mỗi phiên trên cửa sổ 20 phiên cuối.
  function flag(d, i, dir) {
    if (i < 30) return null;
    const hi = dir > 0 ? d.h : d.l, a0 = d.atr[i];
    const e = dir > 0 ? argMax(d.h, i - 16, i) : argMin(d.l, i - 16, i);
    const len = i - e;
    if (len < 4 || len > 15) return null;
    const s = dir > 0 ? argMin(d.l, e - 15, e - 2) : argMax(d.h, e - 15, e - 2);
    const base = dir > 0 ? d.l[s] : d.h[s];
    const move = dir * (hi[e] - base);
    if (move < 4.5 * d.atr[Math.max(0, s)] || move < 3 * d.minPct * base) return null;
    const back = dir > 0 ? hi[e] - minIn(d.l, e + 1, i) : maxIn(d.h, e + 1, i) - hi[e];
    if (back > 0.5 * move || back < 0.4 * a0) return null;
    // Cạnh lá cờ (phía sẽ phá): hồi quy đỉnh (đáy) các phiên nghỉ, chỉ nhận cờ nghiêng ngược hoặc ngang.
    let sx = 0, sy = 0, sxy = 0, sxx = 0;
    const m = len;
    for (let k = e + 1; k <= i; k++) { const x = k - e; sx += x; sy += hi[k]; sxy += x * hi[k]; sxx += x * x; }
    const den = m * sxx - sx * sx;
    const slope = den ? (m * sxy - sx * sy) / den : 0;
    if (dir * slope > 0.12 * a0) return null;
    let off = -Infinity;
    for (let k = e + 1; k <= i; k++) off = Math.max(off, dir * (hi[k] - (sy / m + slope * (k - e - sx / m))));
    const line = { i: e, p: sy / m - slope * (sx / m) + dir * off * 0.8, m: slope };
    const other = dir > 0 ? minIn(d.l, e + 1, i) : maxIn(d.h, e + 1, i);
    return {
      id: dir > 0 ? 'bullFlag' : 'bearFlag', dir: dir, line: line, inv: flatLine(i, other), h: move, until: i + 3,
      shape: pct(0.35 + 0.35 * (1 - back / (0.5 * move)) + 0.3 * clamp((move / d.atr[s] - 4.5) / 5, 0, 1)),
      path: [[s, base, ''], [e, hi[e], 'Cột cờ']], lines: [[e, line.p, i, at(line, i)], [e, other, i, other]],
    };
  }

  function highFlag(d, i) {
    if (i < 45 || !d.hasOhlc) return null;
    const e = argMax(d.h, i - 25, i);
    if (i - e < 4) return null;
    const s = argMin(d.l, e - 40, e - 5);
    if (d.h[e] < 1.9 * d.l[s] || minIn(d.l, e + 1, i) < 0.75 * d.h[e]) return null;
    return {
      id: 'highFlag', dir: 1, line: flatLine(e, d.h[e]), inv: flatLine(i, minIn(d.l, e + 1, i)), h: (d.h[e] - d.l[s]) / 2, until: i + 3,
      shape: pct(0.6 + 0.4 * (1 - (d.h[e] - minIn(d.l, e + 1, i)) / (0.25 * d.h[e]))),
      path: [[s, d.l[s], ''], [e, d.h[e], 'Tăng ' + Math.round((d.h[e] / d.l[s] - 1) * 100) + '%']], lines: [[e, d.h[e], i, d.h[e]]],
    };
  }

  function flatBase(d, i) {
    if (i < 80) return null;
    const c = d.c[i], ap = d.atr[i] / c;
    const lim = Math.min(0.15, 7 * ap);
    let mx = -Infinity, mn = Infinity, j = i;
    for (; j > i - 65 && j >= 0; j--) {
      const x = Math.max(mx, d.h[j]), y = Math.min(mn, d.l[j]);
      if ((x - y) / x > lim) break;
      mx = x; mn = y;
    }
    const s = j + 1, w = i - s + 1;
    if (w < 25 || c < (mx + mn) / 2) return null;
    const lowB = minIn(d.l, s - 60, s);
    if (mx / lowB - 1 < Math.min(0.2, 9 * ap)) return null;
    if (d.ma50[i] != null && c < d.ma50[i] * 0.98) return null;
    const dry = d.hasVol && d.volPrev[i] > 0 ? avgIn(d.v, i - 9, i) / Math.max(1, avgIn(d.v, s, i)) : 1;
    return {
      id: 'flatBase', dir: 1, line: flatLine(s, mx), inv: flatLine(i, mn), h: Math.max(mx - mn, 3 * d.atr[i]), until: i + 3,
      shape: pct(0.35 + 0.3 * (1 - (mx - mn) / mx / lim) + 0.2 * clamp((w - 25) / 30, 0, 1) + 0.15 * clamp((1.1 - dry) / 0.5, 0, 1)),
      path: [], lines: [[s, mx, i, mx], [s, mn, i, mn]], label: w + ' phiên, biên ' + (((mx - mn) / mx) * 100).toFixed(1).replace('.', ',') + '%',
    };
  }

  // Cốc tay cầm: miệng phải C = đỉnh 35 phiên gần nhất; phần cốc chỉ tính một lần cho mỗi C.
  function cupOf(d, C) {
    const rim = d.h[C], a = d.atr[C], from = Math.max(0, C - 150);
    let run = -Infinity, lo = Infinity, B = -1;
    for (let A = C - 1; A >= from; A--) {
      const hA = d.h[A];
      if (C - A >= 25 && Math.abs(hA - rim) <= Math.max(0.05 * rim, 1.2 * a) && hA >= run) {
        const top = Math.min(hA, rim), depth = top - lo, f = (B - A) / (C - A);
        if (depth / top >= 0.1 && depth / top <= 0.5 && f >= 0.25 && f <= 0.75 && run <= top + 0.3 * a) {
          let low = 0;
          for (let k = A; k <= C; k++) if (d.l[k] <= lo + 0.3 * depth) low++;
          if (low >= Math.max(4, 0.18 * (C - A))) return { A: A, B: B, C: C, rim: rim, lo: lo, depth: depth, round: low / (C - A) };
        }
        return null;
      }
      if (hA > run) run = hA;
      if (run > rim + 0.3 * a && run > rim * 1.03) return null;
      if (d.l[A] < lo) { lo = d.l[A]; B = A; }
    }
    return null;
  }

  function cupHandle(d, i, memo) {
    if (i < 45) return null;
    const C = argMax(d.h, i - 35, i);
    if (i - C < 3 || C < 26) return null;
    if (memo.C !== C) { memo.C = C; memo.cup = cupOf(d, C); }
    const k = memo.cup;
    if (!k) return null;
    const hl = minIn(d.l, C + 1, i);
    if (hl < k.rim - 0.5 * k.depth || i - C > Math.max(8, (C - k.A) / 2)) return null;
    const hi = argMin(d.l, C + 1, i);
    return {
      id: 'cupHandle', dir: 1, line: flatLine(k.A, Math.max(k.rim, d.h[C])), inv: flatLine(i, k.rim - 0.5 * k.depth), h: k.depth, until: i + 3,
      shape: pct(0.4 + 0.3 * (1 - (k.rim - hl) / (0.5 * k.depth)) + 0.3 * clamp((k.round - 0.18) / 0.3, 0, 1)),
      path: [[k.A, d.h[k.A], 'Miệng trái'], [k.B, k.lo, 'Đáy cốc'], [k.C, k.rim, 'Miệng phải'], [hi, hl, 'Tay cầm']], curve: true, neck: [k.A, k.rim],
    };
  }

  // VCP: gọi khi một ĐÁY nhỏ vừa được xác nhận.
  function vcp(d, Z, i) {
    const n = Z.length;
    if (n < 4 || Z[n - 1].k !== 'L') return null;
    if (d.ma50[i] == null || d.c[i] < d.ma50[i]) return null;
    if (d.ma150[i] != null && d.ma50[i] < d.ma150[i]) return null;
    const H1 = Z[n - 2], L1 = Z[n - 1];
    const dep = (x, y) => (x.p - y.p) / x.p;
    const legs = [[H1, L1]];
    for (let k = n - 4; k >= 0 && i - Z[k].i <= 140; k -= 2) {
      const cur = legs[0], prev = [Z[k], Z[k + 1]];
      if (dep(cur[0], cur[1]) > 0.75 * dep(prev[0], prev[1])) break;
      if (prev[0].p > H1.p * 1.1 || prev[0].p < H1.p * 0.9 || prev[1].p > cur[1].p * 1.01) break;
      legs.unshift(prev);
      if (legs.length >= 5) break;
    }
    if (legs.length < 2) return null;
    const first = dep(legs[0][0], legs[0][1]), lastD = dep(H1, L1), ap = d.atr[i] / d.c[i];
    if (first < Math.min(0.08, 4 * ap) || first > 0.4 || lastD > 0.12) return null;
    if (d.c[i] < 0.75 * maxIn(d.h, i - d.year, i)) return null;
    // Trước nền phải có nhịp tăng đáng kể (≥ 25% hoặc 10 ATR với tài sản ít biến động).
    const s0 = legs[0][0].i;
    if (H1.p / minIn(d.l, s0 - 120, s0) - 1 < Math.min(0.25, 10 * ap)) return null;
    const dry = d.hasVol ? avgIn(d.v, L1.i - 2, L1.i + 2 > i ? i : L1.i + 2) / Math.max(1, avgIn(d.v, i - 50, i)) : 1;
    const path = [];
    legs.forEach((g) => { path.push([g[0].i, g[0].p, ''], [g[1].i, g[1].p, '-' + (dep(g[0], g[1]) * 100).toFixed(0) + '%']); });
    return {
      id: 'vcp', dir: 1, line: flatLine(H1.i, H1.p), inv: flatLine(i, L1.p), h: legs[0][0].p - legs[0][1].p, until: i + 25,
      shape: pct(0.35 + 0.15 * (legs.length - 1) + 0.2 * clamp((0.12 - lastD) / 0.08, 0, 1) + 0.2 * clamp((1 - dry) / 0.5, 0, 1)),
      path: path, neck: [H1.i, H1.p], label: legs.length + ' nhịp co',
    };
  }

  // ---------- Nến, MA, khối lượng, phá đỉnh: báo ngay ở phiên i ----------

  function instant(d, i, fire) {
    const o = d.o, h = d.h, l = d.l, c = d.c, v = d.v, a = d.atr[i], p = i - 1;
    if (i < 25) return;
    const chg = c[i] - c[p], r = h[i] - l[i];
    const pos = r > 0 ? (c[i] - l[i]) / r : 0.5;
    const vr = d.hasVol && d.volPrev[i] > 0 ? v[i] / d.volPrev[i] : null;
    const ma = d.ma20[p];
    const dn = c[p] < c[i - 6] && c[p] < ma, up = c[p] > c[i - 6] && c[p] > ma;

    if (d.hasOhlc && r > 0) {
      const b = Math.abs(c[i] - o[i]), g = c[i] > o[i], red = c[i] < o[i];
      const hiB = Math.max(o[i], c[i]), loB = Math.min(o[i], c[i]);
      const us = h[i] - hiB, ls = loB - l[i];
      const b1 = Math.abs(c[p] - o[p]), g1 = c[p] > o[p], r1 = c[p] < o[p];
      const q = i - 2, b2 = Math.abs(c[q] - o[q]), g2 = c[q] > o[q], r2 = c[q] < o[q];
      const dnQ = c[q] < c[i - 7] , upQ = c[q] > c[i - 7];
      const M = [i, l[i], 'b'], T = [i, h[i], 't'];
      if (g && r1 && dn && b >= 0.6 * a && o[i] <= c[p] && c[i] >= o[p] && b > 1.05 * b1 && b1 > 0.1 * a) fire('bullEngulf', pct(0.45 + 0.3 * clamp(b / a - 0.6, 0, 1) + 0.25 * pos), { mark: M, span: 2, stop: Math.min(l[i], l[p]) });
      if (red && g1 && up && b >= 0.6 * a && o[i] >= c[p] && c[i] <= o[p] && b > 1.05 * b1 && b1 > 0.1 * a) fire('bearEngulf', pct(0.45 + 0.3 * clamp(b / a - 0.6, 0, 1) + 0.25 * (1 - pos)), { mark: T, span: 2, stop: Math.max(h[i], h[p]) });
      if (r2 && b2 >= 0.7 * a && b1 <= 0.4 * b2 && g && dnQ && Math.max(o[p], c[p]) <= c[q] + 0.25 * b2 && c[i] > (o[q] + c[q]) / 2) fire('morningStar', pct(0.5 + 0.5 * clamp((c[i] - (o[q] + c[q]) / 2) / b2, 0, 1)), { mark: M, span: 3, stop: minIn(l, q, i) });
      if (g2 && b2 >= 0.7 * a && b1 <= 0.4 * b2 && red && upQ && Math.min(o[p], c[p]) >= c[q] - 0.25 * b2 && c[i] < (o[q] + c[q]) / 2) fire('eveningStar', pct(0.5 + 0.5 * clamp(((o[q] + c[q]) / 2 - c[i]) / b2, 0, 1)), { mark: T, span: 3, stop: maxIn(h, q, i) });
      const doji = b <= 0.08 * r && r >= 0.7 * a;
      if (doji) {
        if (dn && ls >= 0.65 * r) fire('dragonfly', pct(0.4 + 0.6 * (ls / r - 0.65) / 0.35), { mark: M, span: 1, stop: l[i] });
        if (up && us >= 0.65 * r) fire('gravestone', pct(0.4 + 0.6 * (us / r - 0.65) / 0.35), { mark: T, span: 1, stop: h[i] });
      } else if (r >= 0.8 * a && b > 0.05 * r) {
        const hm = ls >= 2 * b && us <= 0.12 * r, ih = us >= 2 * b && ls <= 0.12 * r;
        if (hm && dn) fire('hammer', pct(0.4 + 0.4 * clamp((ls / r - 0.55) / 0.3, 0, 1) + (g ? 0.2 : 0)), { mark: M, span: 1, stop: l[i] });
        if (hm && up && h[i] >= maxIn(h, i - 10, p)) fire('hanging', pct(0.35 + 0.4 * clamp((ls / r - 0.55) / 0.3, 0, 1) + (red ? 0.2 : 0)), { mark: T, span: 1, stop: h[i] });
        if (ih && dn) fire('invHammer', pct(0.3 + 0.4 * clamp((us / r - 0.55) / 0.3, 0, 1) + (g ? 0.2 : 0)), { mark: M, span: 1, stop: l[i] });
        if (ih && up) fire('shooting', pct(0.4 + 0.4 * clamp((us / r - 0.55) / 0.3, 0, 1) + (red ? 0.2 : 0)), { mark: T, span: 1, stop: h[i] });
      }
      const half = (o[p] + c[p]) / 2;
      if (g && r1 && dn && b1 >= 0.7 * a && o[i] < c[p] && c[i] > half && c[i] < o[p]) fire('piercing', pct(0.4 + 0.6 * (c[i] - half) / (b1 / 2)), { mark: M, span: 2, stop: Math.min(l[i], l[p]) });
      if (red && g1 && up && b1 >= 0.7 * a && o[i] > c[p] && c[i] < half && c[i] > o[p]) fire('darkCloud', pct(0.4 + 0.6 * (half - c[i]) / (b1 / 2)), { mark: T, span: 2, stop: Math.max(h[i], h[p]) });
      if (dn && r1 && g && b1 >= 0.9 * a && hiB < o[p] && loB > c[p] && b <= 0.5 * b1) fire('haramiBull', pct(0.35 + 0.5 * (1 - b / (0.5 * b1))), { mark: M, span: 2, stop: Math.min(l[i], l[p]) });
      if (up && g1 && red && b1 >= 0.9 * a && hiB < c[p] && loB > o[p] && b <= 0.5 * b1) fire('haramiBear', pct(0.35 + 0.5 * (1 - b / (0.5 * b1))), { mark: T, span: 2, stop: Math.max(h[i], h[p]) });
      if (dnQ && r2 && g1 && b2 >= 0.9 * a && c[p] < o[q] && o[p] > c[q] && g && c[i] > o[q]) fire('insideUp', pct(0.55 + 0.45 * clamp((c[i] - o[q]) / a, 0, 1)), { mark: M, span: 3, stop: minIn(l, q, i) });
      if (upQ && g2 && r1 && b2 >= 0.9 * a && c[p] > o[q] && o[p] < c[q] && red && c[i] < o[q]) fire('insideDown', pct(0.55 + 0.45 * clamp((o[q] - c[i]) / a, 0, 1)), { mark: T, span: 3, stop: maxIn(h, q, i) });
      const solid = (k, k1) => (k1 > 0 ? c[k] > o[k] && h[k] - c[k] <= 0.3 * (h[k] - l[k]) : c[k] < o[k] && c[k] - l[k] <= 0.3 * (h[k] - l[k])) && Math.abs(c[k] - o[k]) >= 0.5 * d.atr[k];
      if (solid(i, 1) && solid(p, 1) && solid(q, 1) && c[i] > c[p] && c[p] > c[q] && !(c[q - 1] > c[q - 2] && solid(q - 1, 1))) fire('soldiers', pct(0.5 + 0.5 * clamp(((c[i] - o[q]) / a - 1.5) / 3, 0, 1)), { mark: M, span: 3, stop: l[q] });
      if (solid(i, -1) && solid(p, -1) && solid(q, -1) && c[i] < c[p] && c[p] < c[q] && !(c[q - 1] < c[q - 2] && solid(q - 1, -1))) fire('crows', pct(0.5 + 0.5 * clamp(((o[q] - c[i]) / a - 1.5) / 3, 0, 1)), { mark: T, span: 3, stop: h[q] });
      if (dn && r1 && g && Math.abs(l[i] - l[p]) <= 0.05 * a && r >= 0.6 * a && l[i] <= minIn(l, i - 10, p) + 0.05 * a) fire('tweezerB', pct(0.45 + 0.4 * pos), { mark: M, span: 2, stop: Math.min(l[i], l[p]) });
      if (up && g1 && red && Math.abs(h[i] - h[p]) <= 0.05 * a && r >= 0.6 * a && h[i] >= maxIn(h, i - 10, p) - 0.05 * a) fire('tweezerT', pct(0.45 + 0.4 * (1 - pos)), { mark: T, span: 2, stop: Math.max(h[i], h[p]) });
      if (b >= 1.2 * a && b >= 0.92 * r) fire(g ? 'maruBull' : 'maruBear', pct(0.5 + 0.5 * clamp((b / a - 1.2) / 1.2, 0, 1)), { mark: g ? M : T, span: 1, stop: g ? l[i] : h[i] });
    }

    // Phá đỉnh, phá đáy.
    if (i >= 200) {
      const w0 = Math.max(0, i - d.year);
      const hh = maxIn(h, w0, p), ll = minIn(l, w0, p);
      if (c[i] > hh) fire('high52', pct(0.5 + 0.25 * clamp((c[i] - hh) / a, 0, 1) + 0.25 * pos), { level: hh, from: argMax(h, w0, p) }, 10);
      if (c[i] < ll) fire('low52', pct(0.5 + 0.25 * clamp((ll - c[i]) / a, 0, 1) + 0.25 * (1 - pos)), { level: ll, from: argMin(l, w0, p) }, 10);
    }
    const h20 = maxIn(h, i - 20, p), l20 = minIn(l, i - 20, p);
    if (vr != null && c[i] > h20 && vr >= 1.5) fire('brk20v', pct(0.4 + 0.3 * clamp((c[i] - h20) / a, 0, 1) + 0.3 * pos), { level: h20, from: argMax(h, i - 20, p) }, 10);
    if (i >= 140 && d.bw[p] != null) {
      let less = 0, cnt = 0;
      for (let k = i - 120; k < p; k++) if (d.bw[k] != null) { cnt++; if (d.bw[k] < d.bw[p]) less++; }
      if (cnt >= 60 && less <= 0.1 * cnt) {
        if (c[i] > d.bbU[i]) fire('squeezeUp', pct(0.5 + 0.3 * (1 - less / (0.1 * cnt)) + 0.2 * pos), { level: h20, from: i - 20, stop: l20 }, 10);
        else if (c[i] < d.bbL[i]) fire('squeezeDown', pct(0.5 + 0.3 * (1 - less / (0.1 * cnt)) + 0.2 * (1 - pos)), { level: l20, from: i - 20, stop: h20 }, 10);
      }
    }
    if (d.hasOhlc && r >= 0.7 * a) {
      if (l[i] < l20 - 0.1 * a && c[i] > l20 && pos >= 0.55) fire('spring', pct(0.35 + 0.35 * pos + 0.3 * clamp((l20 - l[i]) / a, 0, 1)), { level: l20, from: argMin(l, i - 20, p), mark: [i, l[i], 'b'], stop: l[i] });
      if (h[i] > h20 + 0.1 * a && c[i] < h20 && pos <= 0.45) fire('upthrust', pct(0.35 + 0.35 * (1 - pos) + 0.3 * clamp((h[i] - h20) / a, 0, 1)), { level: h20, from: argMax(h, i - 20, p), mark: [i, h[i], 't'], stop: h[i] });
    }

    // Khối lượng, dòng tiền.
    if (vr != null) {
      if (vr >= 2 && chg >= 0.7 * a && pos >= 0.5) fire('volUp', pct(0.4 + 0.3 * clamp((vr - 2) / 3, 0, 1) + 0.3 * pos), { mark: [i, l[i], 'b'], bar: true }, 5);
      if (vr >= 2 && chg <= -0.7 * a && pos <= 0.5) fire('volDown', pct(0.4 + 0.3 * clamp((vr - 2) / 3, 0, 1) + 0.3 * (1 - pos)), { mark: [i, h[i], 't'], bar: true }, 5);
      if (chg > 0 && c[i] > d.ma10[i] && d.ma50[i] != null && c[i] > d.ma50[i] && vr >= 1) {
        let mxd = 0;
        for (let k = i - 10; k < i; k++) if (c[k] < c[k - 1] && v[k] > mxd) mxd = v[k];
        if (mxd > 0 && v[i] > mxd && c[i] < d.ma10[i] * (1 + 3 * a / c[i])) fire('pocket', pct(0.4 + 0.3 * clamp(v[i] / mxd - 1, 0, 1) + 0.3 * pos), { mark: [i, l[i], 'b'], bar: true }, 5);
      }
      const day = (from, sign) => {
        let k1 = 0, k2 = 0;
        for (let k = from - 14; k <= from; k++) {
          if (d.volPrev[k] <= 0) continue;
          if (c[k] > c[k - 1] && v[k] > d.volPrev[k]) k1++;
          if (c[k] < c[k - 1] * 0.998 && v[k] > v[k - 1] && v[k] > d.volPrev[k]) k2++;
        }
        return sign > 0 ? k1 >= 5 && k2 <= 1 : k2 >= 5;
      };
      if (i >= 40) {
        if (day(i, 1) && !day(p, 1)) fire('accum', 60, { from: i - 14, zone: true }, 15);
        if (day(i, -1) && !day(p, -1)) fire('distrib', 60, { from: i - 14, zone: true }, 15);
      }
      if (i >= 80 && d.obv[i] > maxIn(d.obv, i - 60, p)) {
        const h60 = maxIn(h, i - 60, i);
        if (c[i] < 0.97 * h60 && c[i] > d.ma20[i]) fire('obvLead', pct(0.45 + 0.4 * clamp((h60 / c[i] - 1.03) / 0.12, 0, 1)), { level: h60, from: argMax(h, i - 60, i), stop: l20 }, 15);
      }
      if (d.hasOhlc && vr >= 2.5 && l[i] < minIn(l, i - 10, p) && pos >= 0.5 && c[p] < c[i - 11] - 3 * a) fire('climaxSell', pct(0.4 + 0.3 * clamp((vr - 2.5) / 3, 0, 1) + 0.3 * pos), { mark: [i, l[i], 'b'], stop: l[i], bar: true }, 10);
    }

    // Giao cắt MA.
    const x = (A, B, s) => A[i] != null && B[p] != null && A[p] != null && B[i] != null && s * (A[i] - B[i]) > 0 && s * (A[p] - B[p]) <= 0;
    const sep = (A) => clamp((A[i] - A[i - 5]) / (2 * a), -1, 1);
    if (x(d.ma50, d.ma200, 1)) fire('golden', pct(0.6 + 0.4 * sep(d.ma200)), { ma: [50, 200] }, 20);
    if (x(d.ma50, d.ma200, -1)) fire('death', pct(0.6 - 0.4 * sep(d.ma200)), { ma: [50, 200] }, 20);
    if (x(d.ma20, d.ma50, 1)) fire('ma2050', pct(0.6 + 0.4 * sep(d.ma50)), { ma: [20, 50] }, 10);
    if (x(d.ma20, d.ma50, -1)) fire('ma2050d', pct(0.6 - 0.4 * sep(d.ma50)), { ma: [20, 50] }, 10);
    if (d.ma200[p] != null && i >= 221) {
      const s = c[i] > d.ma200[i] ? 1 : -1;
      let all = true;
      for (let k = i - 20; k < i && all; k++) if (d.ma200[k] == null || s * (c[k] - d.ma200[k]) > 0) all = false;
      if (all && s * (c[i] - d.ma200[i]) > 0) fire(s > 0 ? 'above200' : 'below200', pct(0.5 + 0.5 * clamp(s * (c[i] - d.ma200[i]) / a, 0, 1)), { ma: [200] }, 10);
    }
    if (d.ma50[p] != null && c[i] > d.ma10[i] && d.ma10[i] > d.ma20[i] && d.ma20[i] > d.ma50[i] && !(d.ma10[p] > d.ma20[p] && d.ma20[p] > d.ma50[p])) {
      let tight = Infinity;
      for (let k = Math.max(50, i - 8); k <= i; k++) {
        const x1 = Math.max(d.ma10[k], d.ma20[k], d.ma50[k]), x2 = Math.min(d.ma10[k], d.ma20[k], d.ma50[k]);
        tight = Math.min(tight, (x1 - x2) / c[k]);
      }
      const lim = Math.min(0.03, 1.2 * a / c[i]);
      if (tight <= lim) fire('maFan', pct(0.5 + 0.5 * (1 - tight / lim)), { ma: [10, 20, 50] }, 10);
    }
  }

  // Phân kỳ tại phiên i: đỉnh / đáy fractal ở i−3 vừa được xác nhận, so với đỉnh / đáy fractal trước đó trong 5–60 phiên.
  function divergence(d, i, st, fire) {
    const k = i - 3;
    if (k < 35) return;
    let lo = true, hi = true;
    for (let j = 1; j <= 3; j++) {
      if (!(d.l[k] < d.l[k - j]) || d.l[k] > d.l[k + j]) lo = false;
      if (!(d.h[k] > d.h[k - j]) || d.h[k] < d.h[k + j]) hi = false;
    }
    const test = (list, px, s, idR, idM) => {
      const a = d.atr[k];
      let doneR = false, doneM = false;
      for (let q = list.length - 1; q >= 0 && k - list[q] <= 60; q--) {
        const j = list[q];
        if (k - j < 5) continue;
        // Giữa hai điểm không có điểm nào vượt đường nối (hai cực trị liền nhau của cùng nhịp).
        if (s * (px[k] - px[j]) <= 0.1 * a) break;
        const r0 = d.rsi[j], r1 = d.rsi[k], m0 = d.macd[j], m1 = d.macd[k];
        const geo = { div: [j, px[j], k, px[k]], mark: [k, px[k], s > 0 ? 't' : 'b'], stop: px[k] };
        if (!doneR && r0 != null && r1 != null && s * (r0 - r1) >= 3 && (s > 0 ? r0 > 60 : r0 < 40)) {
          fire(idR, pct(0.4 + 0.6 * clamp((s * (r0 - r1) - 3) / 12, 0, 1)), Object.assign({ ind: [r0, r1] }, geo), 5); doneR = true;
        }
        if (!doneM && m0 != null && m1 != null && s * m1 > 0 && s * (m0 - m1) >= 0.1 * a) {
          fire(idM, pct(0.4 + 0.6 * clamp(s * (m0 - m1) / a, 0, 1)), Object.assign({}, geo), 5); doneM = true;
        }
        break;
      }
    };
    if (lo) { test(st.L, d.l, -1, 'rsiBull', 'macdBull'); st.L.push(k); }
    if (hi) { test(st.H, d.h, 1, 'rsiBear', 'macdBear'); st.H.push(k); }
  }

  // ---------- Điểm khối lượng, xu hướng ----------

  function volScore(d, i, dir) {
    if (!d.hasVol || !(d.volPrev[i] > 0)) return null;
    const s = clamp((d.v[i] / d.volPrev[i] - 0.6) / 1.6, 0, 1);
    return Math.round(dir > 0 ? s * 100 : 35 + s * 65);
  }
  // Mẫu tiếp diễn: giá trên MA50, MA20 > MA50, MA50 dốc lên, gần đỉnh 250 phiên. Mẫu đảo chiều: đã quay lại phía MA20, MA20 đổi hướng, RSI.
  function trendScore(d, i, dir, rev) {
    const c = d.c[i], m2 = d.ma20[i], m5 = d.ma50[i];
    if (m2 == null) return null;
    if (rev) {
      let s = 25;
      if (dir * (c - m2) > 0) s += 30;
      if (d.ma20[i - 3] != null && dir * (m2 - d.ma20[i - 3]) > 0) s += 20;
      const r = d.rsi[i];
      if (r != null) s += dir > 0 ? (r < 60 ? 25 : r < 70 ? 10 : 0) : (r > 40 ? 25 : r > 30 ? 10 : 0);
      return Math.min(100, s);
    }
    if (m5 == null) return dir * (c - m2) > 0 ? 60 : 30;
    let s = 0;
    if (dir * (c - m5) > 0) s += 30;
    if (dir * (m2 - m5) > 0) s += 25;
    if (d.ma50[i - 10] != null && dir * (m5 - d.ma50[i - 10]) > 0) s += 25;
    const w0 = Math.max(0, i - d.year);
    if (dir > 0 ? c >= 0.85 * maxIn(d.h, w0, i) : c <= 1.15 * minIn(d.l, w0, i)) s += 20;
    return s;
  }

  // ---------- Quét ----------

  // opts: { only: [id], minPct: biên độ tối thiểu của một nhịp (0,02 cổ phiếu), vol / ohlc: false = coi như không có,
  //         formDist: khoảng cách tối đa tới mức phá vỡ của mẫu đang hình thành (0,08) }
  function scan(bars, opts) {
    opts = opts || {};
    const d = bars && bars.atr ? bars : prepare(bars, opts);
    const n = d.n;
    const res = { n: n, events: [], forming: [], ctx: null, d: d };
    if (n < 60) return res;
    const only = opts.only ? new Set(opts.only) : null;
    const want = (id) => { const p = BY[id]; return p && (!only || only.has(id)) && (!p.ohlc || d.hasOhlc) && (!p.vol || d.hasVol); };
    const lastAt = {};
    const emit = (id, i, shape, geo, gap, extra) => {
      if (!want(id)) return false;
      if (lastAt[id] != null && i - lastAt[id] < (gap || 3)) { if (gap >= 10) lastAt[id] = i; return false; }
      lastAt[id] = i;
      const p = BY[id];
      const e = { id: id, i: i, dir: p.dir, shape: shape, vol: volScore(d, i, p.dir), trend: trendScore(d, i, p.dir, p.rev), geo: geo || {} };
      if (extra) Object.assign(e, extra);
      plan(d, e);
      res.events.push(e);
      return true;
    };

    const big = zigzag(d, 3), mid = zigzag(d, 2), sml = zigzag(d, 1.3);
    const zs = [big, mid, sml].map((z) => ({ z: z, k: 0, list: [] }));
    const setups = {}; // họ → thế đang chờ
    const cupMemo = { C: -1, cup: null };
    const divSt = { L: [], H: [] };

    const breakGeo = (s, i, line) => {
      const g = { path: s.path || [], curve: s.curve || false, lines: [], level: at(line, i), label: s.label || '' };
      if (s.upper) g.lines = [[s.upper.i, s.upper.p, i, at(s.upper, i)], [s.lower.i, s.lower.p, i, at(s.lower, i)]];
      else (s.lines || []).forEach((q) => g.lines.push(q.slice()));
      if (s.neck) g.lines.push([s.neck[0], at(line, s.neck[0]), i, at(line, i)]);
      return g;
    };
    const check = (fam, i) => {
      const s = setups[fam];
      if (!s) return;
      if (i > s.until) { delete setups[fam]; return; }
      const lv = at(s.line, i), iv = at(s.inv, i), m = 0.05 * d.atr[i];
      if (s.dir * (d.c[i] - lv) > m) {
        delete setups[fam];
        // Hai cỡ sóng nhận ra cùng một mẫu: chỉ báo một lần.
        emit(s.id, i, s.shape, breakGeo(s, i, s.line), 8, { h: s.h, inv: iv });
      } else if (s.dir * (d.c[i] - iv) < -m) {
        delete setups[fam];
        if (s.alt) emit(s.alt, i, s.shape, breakGeo(s, i, s.inv), 8, { h: s.h, inv: lv });
      }
    };
    const setPivot = (fam, s) => {
      if (!s) return;
      const old = setups[fam];
      if (old && (old.prio || 0) > (s.prio || 0) && old.path && s.path && old.path[old.path.length - 1][0] === s.path[s.path.length - 1][0]) return;
      setups[fam] = s;
    };

    for (let i = 1; i < n; i++) {
      for (const fam in setups) check(fam, i);
      zs.forEach((q, w) => {
        while (q.k < q.z.length && q.z[q.k].at <= i) {
          q.list.push(q.z[q.k++]);
          if (q.list.length > 14) q.list.shift();
          if (w < 2) {
            setPivot('rev' + w + q.list[q.list.length - 1].k, reversal(d, q.list, i));
            setPivot('conv' + w, converging(d, q.list, i));
          } else setPivot('vcp', vcp(d, q.list, i));
        }
      });
      if (i >= 30) {
        if (want('bullFlag')) setups.flagU = flag(d, i, 1) || undefined;
        if (want('bearFlag')) setups.flagD = flag(d, i, -1) || undefined;
        if (want('highFlag')) setups.htf = highFlag(d, i) || undefined;
        if (want('flatBase')) setups.flat = flatBase(d, i) || undefined;
        if (want('cupHandle')) setups.cup = cupHandle(d, i, cupMemo) || undefined;
      }
      instant(d, i, (id, shape, geo, gap) => emit(id, i, shape, geo, gap));
      divergence(d, i, divSt, (id, shape, geo, gap) => emit(id, i, shape, geo, gap));
    }

    // Đang hình thành: thế còn hiệu lực ở phiên cuối và mức phá vỡ đủ gần.
    const last = n - 1, c = d.c[last], maxDist = opts.formDist || Math.max(0.03, Math.min(0.08, 3 * d.atr[last] / c));
    const seen = {};
    Object.keys(setups).forEach((fam) => {
      const s = setups[fam];
      if (!s || !want(s.id)) return;
      const add = (id, line, inv) => {
        const p = BY[id], lv = at(line, last), dist = lv / c - 1;
        if (!want(id) || Math.abs(dist) > maxDist || p.dir * dist < 0) return;
        const f = { id: id, i: last, dir: p.dir, forming: true, shape: s.shape, vol: null, trend: trendScore(d, last, p.dir, p.rev), dist: dist, h: s.h, inv: at(inv, last), geo: breakGeo(s, last, line) };
        plan(d, f);
        if (seen[id] && seen[id].shape >= f.shape) return;
        seen[id] = f;
      };
      add(s.id, s.line, s.inv);
      if (s.alt) add(s.alt, s.inv, s.line);
    });
    res.forming = Object.keys(seen).map((id) => seen[id]);
    const vr = d.hasVol && d.volPrev[last] > 0 ? d.v[last] / d.volPrev[last] : null;
    let val = 0, cnt = 0;
    for (let k = Math.max(0, n - 20); k < n; k++) { val += d.c[k] * d.v[k]; cnt++; }
    res.ctx = {
      time: d.t[last], price: c, chg1: (c / d.c[last - 1] - 1) * 100, chg20: n > 20 ? (c / d.c[last - 20] - 1) * 100 : null,
      rsi: d.rsi[last], volRatio: vr, value20: val / cnt, atrPct: (d.atr[last] / c) * 100,
      fromHigh: (c / maxIn(d.h, n - d.year, last) - 1) * 100,
      over20: d.ma20[last] ? (c / d.ma20[last] - 1) * 100 : null, over50: d.ma50[last] ? (c / d.ma50[last] - 1) * 100 : null, over200: d.ma200[last] ? (c / d.ma200[last] - 1) * 100 : null,
    };
    return res;
  }

  // Mức tham khảo: giá vào (mức phá vỡ nếu đang hình thành, giá đóng cửa nếu đã báo), cắt lỗ, mục tiêu.
  // Mục tiêu = chiều cao mẫu hình cộng vào mức phá vỡ; mẫu không có chiều cao thì 2 lần rủi ro. Cắt lỗ cách giá vào 1–3 ATR.
  function plan(d, e) {
    const a = d.atr[e.i], c = d.c[e.i], g = e.geo, dir = e.dir;
    const entry = e.forming ? g.level : c;
    let stop = null;
    if (e.inv != null) stop = e.h != null && g.level != null ? (dir > 0 ? Math.max(e.inv, g.level - 2 * a) : Math.min(e.inv, g.level + 2 * a)) : e.inv;
    else if (g.stop != null) stop = g.stop;
    else if (g.level != null && dir * (entry - g.level) > 0) stop = g.level - dir * 1.5 * a;
    if (stop == null) stop = entry - dir * 2 * a;
    const risk = clamp(dir * (entry - stop), 1 * a, 3 * a);
    e.entry = entry;
    e.stop = Math.max(0, entry - dir * risk);
    let tg = e.h != null && g.level != null ? g.level + dir * e.h : entry + dir * 2 * risk;
    if (dir * (tg - entry) < 0.5 * risk) tg = entry + dir * 2 * risk;
    e.target = dir < 0 ? Math.max(tg, entry * 0.3) : tg;
    e.rr = risk > 0 ? dir * (e.target - entry) / risk : null;
  }

  // ---------- Kết quả sau tín hiệu ----------

  // Lợi nhuận (tỷ lệ) mua mở cửa phiên i+1, bán đóng cửa phiên i+h; null = chưa đủ phiên hoặc không mua được.
  function forward(d, i, h) {
    const e = i + 1;
    if (i + h >= d.n || !(d.o[e] > 0)) return null;
    if (d.hasOhlc && d.h[e] === d.l[e] && d.c[e] > d.c[i] * 1.02) return null;
    return d.c[i + h] / d.o[e] - 1;
  }

  // Bản nhẹ của một mã cho tab Chạy thử: số thực 32 bit, chỉ các cột cần (≈ 32 byte mỗi nến) để 1.500 mã × 3 năm vẫn gọn trong bộ nhớ.
  function light(s, r) {
    const d = r.d, f = (a) => Float32Array.from(a);
    return {
      s: s, val: f(avgValue(d)),
      d: { n: d.n, t: d.t, o: f(d.o), h: f(d.h), l: f(d.l), c: f(d.c), atr: f(d.atr), hasOhlc: d.hasOhlc },
      events: r.events.filter((e) => e.dir > 0).map((e) => ({ id: e.id, i: e.i, dir: e.dir, shape: e.shape, vol: e.vol, trend: e.trend, stop: e.stop, target: e.target })),
    };
  }

  // GTGD trung bình 20 phiên tại từng phiên (đơn vị giá × khối lượng).
  function avgValue(d) {
    const val = new Float64Array(d.n);
    let s = 0;
    for (let i = 0; i < d.n; i++) { s += d.c[i] * d.v[i]; if (i >= 20) s -= d.c[i - 20] * d.v[i - 20]; val[i] = s / Math.min(i + 1, 20); }
    return val;
  }

  function blank() { return { n: 0, up: 0, sum: 0, list: [] }; }

  // Thống kê trên chính mã: { byId: { id: { n, h: { 5: { n, up, avg, med } … } } }, base: { 5: { n, up, avg } … }, from, to }
  function ownStats(res, ids) {
    const d = res.d, out = { byId: {}, base: {}, from: d.n ? d.t[0] : null, to: d.n ? d.t[d.n - 1] : null };
    const set = ids ? new Set(ids) : null;
    HORIZONS.forEach((h) => {
      const b = blank();
      for (let i = 30; i < d.n - h; i++) { const r = forward(d, i, h); if (r != null) { b.n++; b.sum += r; if (r > 0) b.up++; } }
      out.base[h] = { n: b.n, up: b.n ? b.up / b.n : null, avg: b.n ? b.sum / b.n : null };
    });
    res.events.forEach((e) => {
      if (set && !set.has(e.id)) return;
      const s = out.byId[e.id] || (out.byId[e.id] = { n: 0, times: [], h: {} });
      s.n++;
      s.times.push(d.t[e.i]);
      HORIZONS.forEach((h) => {
        const r = forward(d, e.i, h);
        if (r == null) return;
        const q = s.h[h] || (s.h[h] = blank());
        q.n++; q.sum += r; if (r > 0) q.up++; q.list.push(r);
      });
    });
    Object.keys(out.byId).forEach((id) => {
      const s = out.byId[id];
      HORIZONS.forEach((h) => { s.h[h] = finish(s.h[h] || blank()); });
    });
    return out;
  }

  function finish(q) {
    const l = q.list.slice().sort((x, y) => x - y), n = q.n;
    const med = n ? (n % 2 ? l[(n - 1) / 2] : (l[n / 2 - 1] + l[n / 2]) / 2) : null;
    let win = 0, los = 0;
    l.forEach((r) => { if (r > 0) win += r; else los -= r; });
    return { n: n, up: n ? q.up / n : null, avg: n ? q.sum / n : null, med: med, pf: los > 0 ? win / los : null, p10: n >= 10 ? l[Math.floor(0.1 * (n - 1))] : null, p90: n >= 10 ? l[Math.ceil(0.9 * (n - 1))] : null };
  }

  // Cộng dồn cả thị trường. Phần hơn trung bình (ex) của một tín hiệu = lợi nhuận của mã − lợi nhuận trung bình mọi mã (đủ thanh khoản)
  // mua cùng ngày, giữ cùng số phiên → loại phần "cả thị trường cùng tăng". Độ tin cậy t tính trên trung bình theo NGÀY (nhiều mã cùng báo
  // một ngày chỉ là một quan sát), chia thêm √(h / 5) vì các đợt giữ chồng lên nhau.
  // o.minValue: GTGD TB 20 phiên tối thiểu tại ngày báo (đồng đơn vị giá × KL) để được tính.
  // Tách thêm: rg = thị trường tốt ('up': ít nhất nửa số mã trên MA50 vào ngày báo) / xấu ('dn'); liq = nhóm GTGD theo o.cuts (2 mốc) → 0 nhỏ, 1 vừa, 2 lớn;
  // conf = số mẫu báo tăng khác nhau của mã trong 3 phiên (1, 2, 3+), để thấy nhiều mẫu cùng báo có hơn không.
  function Market(o) {
    const minValue = (o && o.minValue) || 0;
    const base = {}, ev = {}, width = new Map(), conf = [[], [], []];
    const cuts = (o && o.cuts) || null;
    HORIZONS.forEach((h) => { base[h] = new Map(); });
    const dayOf = (t) => Math.floor((t + 25200) / 86400);
    let symbols = 0;

    function add(res) {
      const d = res.d;
      if (!d || d.n < 60) return;
      symbols++;
      const val = avgValue(d);
      const ok = (i) => !d.hasVol || val[i] >= minValue;
      HORIZONS.forEach((h) => {
        const m = base[h];
        for (let i = 30; i < d.n - h; i++) {
          if (!ok(i)) continue;
          const r = forward(d, i, h);
          if (r == null) continue;
          const k = dayOf(d.t[i]), q = m.get(k);
          if (q) { q[0] += r; q[1]++; if (r > 0) q[2]++; } else m.set(k, [r, 1, r > 0 ? 1 : 0]);
        }
      });
      // Độ rộng: số mã trên MA50 mỗi ngày.
      let s50 = 0;
      for (let i = 0; i < d.n; i++) {
        s50 += d.c[i]; if (i >= 50) s50 -= d.c[i - 50];
        if (i < 49 || !ok(i)) continue;
        const k = dayOf(d.t[i]), q = width.get(k), a = d.c[i] > s50 / 50 ? 1 : 0;
        if (q) { q[0] += a; q[1]++; } else width.set(k, [a, 1]);
      }
      const at = new Map(); // chỉ số phiên → các mẫu báo tăng của phiên đó
      res.events.forEach((e) => {
        if (e.dir > 0) { const l = at.get(e.i); if (l) l.push(e.id); else at.set(e.i, [e.id]); }
        if (e.i < 30 || !ok(e.i)) return;
        const row = [dayOf(d.t[e.i])];
        HORIZONS.forEach((h) => row.push(forward(d, e.i, h)));
        row.push(cuts ? (val[e.i] < cuts[0] ? 0 : val[e.i] < cuts[1] ? 1 : 2) : -1);
        (ev[e.id] || (ev[e.id] = [])).push(row);
      });
      at.forEach((l, i) => {
        if (i < 30 || !ok(i)) return;
        const set = new Set(l);
        [i - 1, i - 2].forEach((k) => (at.get(k) || []).forEach((id) => set.add(id)));
        const row = [dayOf(d.t[i])];
        HORIZONS.forEach((h) => row.push(forward(d, i, h)));
        conf[Math.min(set.size, 3) - 1].push(row);
      });
    }

    function result() {
      const out = { symbols: symbols, base: {}, byId: {}, from: null, to: null };
      const days = Array.from(base[HORIZONS[0]].keys()).sort((a, b) => a - b);
      if (days.length) { out.from = days[0]; out.to = days[days.length - 1]; }
      const midDay = days.length ? days[Math.floor(days.length / 2)] : 0;
      HORIZONS.forEach((h) => {
        let n = 0, sum = 0, up = 0;
        base[h].forEach((q) => { sum += q[0]; n += q[1]; up += q[2]; });
        out.base[h] = { n: n, avg: n ? sum / n : null, up: n ? up / n : null };
      });
      // Thị trường tốt / xấu theo ngày; ngày cuối cho biết đang ở trạng thái nào.
      const good = (k) => { const q = width.get(k); return q && q[1] ? q[0] / q[1] >= 0.5 : null; };
      const wd = Array.from(width.keys()).sort((x, y) => x - y), lastW = wd.length ? width.get(wd[wd.length - 1]) : null;
      out.regime = { now: lastW ? (lastW[0] / lastW[1] >= 0.5 ? 'up' : 'dn') : null, share: lastW ? lastW[0] / lastW[1] : null, up: wd.filter((k) => good(k)).length, dn: wd.filter((k) => good(k) === false).length };
      out.baseRg = { up: {}, dn: {} };
      HORIZONS.forEach((h) => ['up', 'dn'].forEach((g) => {
        let n = 0, sum = 0, up = 0;
        base[h].forEach((q, k) => { if (good(k) === (g === 'up')) { sum += q[0]; n += q[1]; up += q[2]; } });
        out.baseRg[g][h] = { n: n, avg: n ? sum / n : null, up: n ? up / n : null };
      }));

      // Thống kê một nhóm lần xuất hiện ở kỳ h (cột j + 1).
      const stat = function (rows, h, j) {
        const q = blank(), per = new Map();
        let ex = 0, beat = 0;
        rows.forEach((x) => {
          const v = x[j + 1];
          if (v == null) return;
          const b = base[h].get(x[0]);
          const e = v - (b ? b[0] / b[1] : 0);
          q.n++; q.sum += v; if (v > 0) q.up++; q.list.push(v);
          ex += e; if (e > 0) beat++;
          const g = per.get(x[0]);
          if (g) { g[0] += e; g[1]++; } else per.set(x[0], [e, 1]);
        });
        const f = finish(q);
        f.ex = q.n ? ex / q.n : null;
        f.beat = q.n ? beat / q.n : null;
        const dm = []; let a1 = 0, n1 = 0, a2 = 0, n2 = 0;
        per.forEach((g, k) => { const m = g[0] / g[1]; dm.push(m); if (k <= midDay) { a1 += g[0]; n1 += g[1]; } else { a2 += g[0]; n2 += g[1]; } });
        const mean = dm.length ? dm.reduce((x, y) => x + y, 0) / dm.length : 0;
        const sd = dm.length > 1 ? Math.sqrt(dm.reduce((x, y) => x + (y - mean) * (y - mean), 0) / (dm.length - 1)) : 0;
        f.t = sd > 0 ? (mean / (sd / Math.sqrt(dm.length))) / Math.sqrt(Math.max(1, h / 5)) : null;
        f.days = dm.length;
        f.ex1 = n1 >= 10 ? a1 / n1 : null; f.ex2 = n2 >= 10 ? a2 / n2 : null;
        return f;
      };
      const all = (rows) => { const o1 = {}; HORIZONS.forEach((h, j) => { o1[h] = stat(rows, h, j); }); return o1; };
      LIST.forEach((p) => {
        const rows = ev[p.id];
        if (!rows) return;
        const r = { n: rows.length, days: new Set(rows.map((x) => x[0])).size, h: all(rows), rg: { up: all(rows.filter((x) => good(x[0]) === true)), dn: all(rows.filter((x) => good(x[0]) === false)) } };
        if (cuts) r.liq = [0, 1, 2].map((g) => all(rows.filter((x) => x[HORIZONS.length + 1] === g)));
        // Phần hơn thị trường ứng với trạng thái hiện nay, co về số chung khi nhóm ít mẫu.
        const now = out.regime.now && r.rg[out.regime.now][10], q10 = r.h[10];
        if (now && now.n && q10.ex != null) q10.exNow = q10.ex + ((now.ex - q10.ex) * now.n) / (now.n + 300);
        out.byId[p.id] = r;
      });
      out.conf = conf.map(all);
      return out;
    }
    return { add: add, result: result };
  }

  // Xếp loại lợi thế của một mẫu theo thống kê cả thị trường (ở kỳ h): 'edge' có lợi thế, 'weak' nghiêng về có, 'none' không rõ, 'against' ngược kỳ vọng, 'few' ít mẫu.
  function verdict(id, stat, h) {
    const p = BY[id], q = stat && stat.h && stat.h[h || 10];
    if (!p || !q || q.n < 30 || q.days < 15 || q.t == null) return 'few';
    const s = p.dir * q.t, both = q.ex1 == null || q.ex2 == null || (p.dir * q.ex1 > 0 && p.dir * q.ex2 > 0);
    if (s >= 2 && both) return 'edge';
    if (s >= 1) return 'weak';
    if (s <= -2) return 'against';
    return 'none';
  }

  // Điểm tin cậy 0–100: hình dạng 30%, khối lượng 25%, xu hướng 20%, thống kê cả thị trường 25% (thiếu phần nào thì chia lại tỷ trọng).
  // Phần thống kê: 50 điểm = ngang trung bình thị trường; ±2% sau 10 phiên = ±50 điểm, co về 50 khi ít mẫu (n / (n + 150)).
  const WEIGHTS = { shape: 0.3, vol: 0.25, trend: 0.2, hist: 0.25 };
  function histScore(id, stat, scale) {
    const p = BY[id], q = stat && stat.h && stat.h[10];
    if (!p || !q || !q.n || q.ex == null) return null;
    const ex = q.exNow != null ? q.exNow : q.ex;
    return Math.round(50 + 50 * clamp((p.dir * ex) / (scale || 0.02), -1, 1) * (q.n / (q.n + 150)));
  }
  function confidence(hit, stat, scale) {
    const parts = { shape: hit.shape, vol: hit.vol, trend: hit.trend, hist: histScore(hit.id, stat, scale) };
    let s = 0, w = 0;
    Object.keys(WEIGHTS).forEach((k) => { if (parts[k] != null) { s += parts[k] * WEIGHTS[k]; w += WEIGHTS[k]; } });
    return { score: w ? Math.round(s / w) : 0, parts: parts };
  }

  // ---------- Gói kết quả cho trang quét ----------

  // Tín hiệu (chỉ số nến) → bản gọn dùng thời gian, gửi được từ Web Worker về trang và lưu cho Đồ thị kỹ thuật vẽ.
  // state: 'forming' đang chờ phá vỡ | 'live' còn hiệu lực | 'target' đã chạm mục tiêu | 'stop' đã chạm cắt lỗ (tính các phiên sau ngày báo).
  function pack(res, e) {
    const d = res.d, g = e.geo, t = (i) => d.t[Math.max(0, Math.min(d.n - 1, i))];
    const out = {
      id: e.id, dir: e.dir, forming: !!e.forming, t: t(e.i), ago: d.n - 1 - e.i, shape: e.shape, vol: e.vol, trend: e.trend,
      dist: e.dist == null ? null : e.dist, entry: e.entry, stop: e.stop, target: e.target, rr: e.rr, state: e.forming ? 'forming' : 'live',
      since: e.forming ? null : d.c[d.n - 1] / d.c[e.i] - 1, geo: {},
    };
    if (!e.forming) {
      for (let k = e.i + 1; k < d.n; k++) {
        if (e.dir > 0 ? d.l[k] <= e.stop : d.h[k] >= e.stop) { out.state = 'stop'; break; }
        if (e.dir > 0 ? d.h[k] >= e.target : d.l[k] <= e.target) { out.state = 'target'; break; }
      }
    }
    const o = out.geo;
    if (g.path && g.path.length) o.path = g.path.map((q) => [t(q[0]), q[1], q[2]]);
    if (g.curve) o.curve = true;
    if (g.lines && g.lines.length) o.lines = g.lines.map((q) => [t(q[0]), q[1], t(q[2]), q[3]]);
    if (g.level != null) o.level = g.level;
    if (g.from != null) o.from = t(g.from);
    if (g.mark) o.mark = [t(g.mark[0]), g.mark[1], g.mark[2]];
    if (g.div) o.div = [t(g.div[0]), g.div[1], t(g.div[2]), g.div[3]];
    ['span', 'label', 'ma', 'zone', 'bar', 'ind'].forEach((k) => { if (g[k]) o[k] = g[k]; });
    return out;
  }

  // Hình đang xem → bản ghi localStorage vst.pattern.mark.v1 để Đồ thị kỹ thuật vẽ lại (js/app.js, ChartView.setPatternMark).
  // Khung tuần: truyền thêm cột nến tuần để đổi mốc thứ Hai sang phiên đầu tuần, đúng mốc nến của đồ thị.
  function markOf(symbol, h, week) {
    let geo = h.geo, t = h.t;
    if (week && week.t0) {
      const at = new Map();
      for (let i = 0; i < week.t.length; i++) at.set(week.t[i], week.t0[i]);
      const m = (x) => (at.has(x) ? at.get(x) : x);
      t = m(t);
      geo = Object.assign({}, geo);
      if (geo.path) geo.path = geo.path.map((q) => [m(q[0]), q[1], q[2]]);
      if (geo.lines) geo.lines = geo.lines.map((q) => [m(q[0]), q[1], m(q[2]), q[3]]);
      if (geo.from != null) geo.from = m(geo.from);
      if (geo.mark) geo.mark = [m(geo.mark[0]), geo.mark[1], geo.mark[2]];
      if (geo.div) geo.div = [m(geo.div[0]), geo.div[1], m(geo.div[2]), geo.div[3]];
    }
    return { tf: week ? 'W' : 'D', symbol: symbol, at: Date.now(), id: h.id, label: (week ? get(h.id).label.replace(/phiên/g, 'tuần') + ', khung tuần' : get(h.id).label) + (h.forming ? ' (đang hình thành)' : ''), dir: h.dir, forming: h.forming, t: t, entry: h.entry, stop: h.stop, target: h.target, geo: geo };
  }

  // Một lượt quét nhiều mã (chạy trong Web Worker hoặc ngay trên trang nếu trình duyệt không cho tạo worker).
  // opts: { keep: số phiên gần nhất giữ tín hiệu, minValue: GTGD tối thiểu khi tính thống kê, … tùy chọn của scan }.
  function session(opts) {
    opts = opts || {};
    const market = Market({ minValue: opts.minValue || 0, cuts: opts.cuts || null });
    const items = []; // giữ nến đã tính + tín hiệu cho tab Chạy thử (js/pattern-sim.js)
    return {
      sim: function (cfg) {
        const r = VST.patternSim.run(items, cfg);
        if (cfg.adaptive) cfg = Object.assign({}, cfg, { picks: r.chosen });
        r.variants = r.metrics ? VST.patternSim.variants(items, cfg) : [];
        r.luck = r.metrics ? VST.patternSim.luck(items, cfg, r.metrics.total, 20) : null;
        return r;
      },
      rows: function (list) {
        return list.map(function (x) {
          try {
            const r = scan(x[1], opts);
            if (!r.ctx) return { s: x[0], ctx: null, hits: [] };
            market.add(r);
            items.push(light(x[0], r));
            const keep = r.n - (opts.keep || 10);
            const hits = r.events.filter((e) => e.i >= keep).concat(r.forming).map((e) => pack(r, e));
            return { s: x[0], ctx: r.ctx, hits: hits };
          } catch (err) { return { s: x[0], ctx: null, hits: [], error: String(err && err.message || err) }; }
        });
      },
      finish: function () { return slim(market.result()); },
    };
  }

  // Bản gọn của thống kê để lưu lại (làm tròn, bỏ trường không dùng).
  function slim(r) {
    const f = (v, k) => (v == null || !isFinite(v) ? null : Math.round(v * k) / k);
    const full = (q) => ({ n: q.n, days: q.days, up: f(q.up, 1e4), avg: f(q.avg, 1e5), med: f(q.med, 1e5), pf: f(q.pf, 100), ex: f(q.ex, 1e5), beat: f(q.beat, 1e4), t: f(q.t, 100), ex1: f(q.ex1, 1e5), ex2: f(q.ex2, 1e5), p10: f(q.p10, 1e4), p90: f(q.p90, 1e4) });
    const few = (q) => ({ n: q.n, days: q.days, up: f(q.up, 1e4), avg: f(q.avg, 1e5), ex: f(q.ex, 1e5), t: f(q.t, 100), ex1: f(q.ex1, 1e5), ex2: f(q.ex2, 1e5) });
    const each = (o, fn) => { const y = {}; HORIZONS.forEach((h) => { y[h] = fn(o[h]); }); return y; };
    const b3 = (b) => ({ n: b.n, up: f(b.up, 1e4), avg: f(b.avg, 1e5) });
    const out = { v: 2, symbols: r.symbols, from: r.from, to: r.to, base: each(r.base, b3), baseRg: { up: each(r.baseRg.up, b3), dn: each(r.baseRg.dn, b3) },
      regime: Object.assign({}, r.regime, { share: f(r.regime.share, 1e3) }), conf: r.conf.map((c) => each(c, few)), byId: {} };
    Object.keys(r.byId).forEach((id) => {
      const x = r.byId[id], y = out.byId[id] = { n: x.n, days: x.days, h: each(x.h, full), rg: { up: each(x.rg.up, few), dn: each(x.rg.dn, few) } };
      if (x.h[10].exNow != null) y.h[10].exNow = f(x.h[10].exNow, 1e5);
      if (x.liq) y.liq = x.liq.map((c) => each(c, few));
    });
    return out;
  }

  // ---------- Lọc ----------

  // Bộ chọn nhanh. ids: danh sách mẫu (thiếu = mọi mẫu theo dir).
  const PRESETS = [
    { id: 'trend', label: 'Điểm mua theo xu hướng', dir: 1, ids: ['vcp', 'cupHandle', 'flatBase', 'bullFlag', 'highFlag', 'ascTri', 'symTriUp', 'rectUp', 'high52', 'brk20v', 'squeezeUp', 'pocket'] },
    { id: 'bottom', label: 'Bắt đáy, đảo chiều', dir: 1, ids: ['dblBottom', 'triBottom', 'invHS', 'fallWedge', 'spring', 'climaxSell', 'rsiBull', 'macdBull', 'bullEngulf', 'morningStar', 'hammer', 'piercing', 'insideUp', 'dragonfly', 'above200'] },
    { id: 'money', label: 'Dòng tiền lớn vào', dir: 1, ids: ['volUp', 'pocket', 'accum', 'obvLead', 'brk20v', 'climaxSell'] },
    { id: 'sell', label: 'Cảnh báo bán', dir: -1, ids: LIST.filter((p) => p.dir < 0 && p.group !== 'candle').map((p) => p.id) },
    { id: 'candle', label: 'Mẫu hình nến', dir: 0, ids: LIST.filter((p) => p.group === 'candle').map((p) => p.id) },
    { id: 'all', label: 'Tất cả', dir: 0, ids: null },
  ];

  // Bộ lọc người dùng tự lưu: [{ name, set: { ids, scope, within, forming, onlyForming, live, edge, liq, conf } }], mới nhất trước, trùng tên ghi đè.
  const SAVED_MAX = 20;
  function cleanName(v) { return String(v || '').trim().replace(/\s+/g, ' ').slice(0, 40); }
  function cleanSet(q) {
    if (!q || !Array.isArray(q.ids)) return null;
    const ids = q.ids.filter((id, i) => BY[id] && q.ids.indexOf(id) === i);
    if (!ids.length) return null;
    return { ids: ids, scope: typeof q.scope === 'string' ? q.scope.slice(0, 60) : '', within: [1, 3, 5, 10].indexOf(q.within) >= 0 ? q.within : 3, forming: q.forming !== false, onlyForming: !!q.onlyForming,
      live: q.live !== false, edge: !!q.edge, liq: q.liq >= 0 ? +q.liq : 0, conf: q.conf >= 0 && q.conf <= 90 ? +q.conf : 0 };
  }
  const saved = {
    MAX: SAVED_MAX,
    clean: function (list) {
      const out = [];
      (Array.isArray(list) ? list : []).forEach(function (x) {
        const name = x && cleanName(x.name), set = x && cleanSet(x.set);
        if (name && set && out.length < SAVED_MAX && !out.some((o) => o.name.toLowerCase() === name.toLowerCase())) out.push({ name: name, set: set });
      });
      return out;
    },
    save: function (list, name, set) {
      list = saved.clean(list); name = cleanName(name); set = cleanSet(set);
      if (!name) return { list: list, error: 'Nhập tên bộ lọc.' };
      if (!set) return { list: list, error: 'Chưa chọn mẫu nào để lưu.' };
      const rest = list.filter((x) => x.name.toLowerCase() !== name.toLowerCase());
      if (rest.length >= SAVED_MAX) return { list: list, error: 'Tối đa ' + SAVED_MAX + ' bộ lọc, hãy xóa bớt.' };
      return { list: [{ name: name, set: set }].concat(rest), error: null };
    },
    remove: function (list, name) { return saved.clean(list).filter((x) => x.name !== name); },
  };

  // Ngày dữ liệu đã xem: { cur, prev } (ngày thứ mấy từ 1970). Dữ liệu sang phiên mới thì prev = lần xem trước → tín hiệu sau prev là mới.
  function seen(old, day) {
    const o = old && old.cur > 0 ? old : null;
    if (!o) return { cur: day, prev: null };
    return day > o.cur ? { cur: day, prev: o.cur } : { cur: o.cur, prev: o.prev > 0 ? o.prev : null };
  }

  // rows: kết quả session().rows; stats: thống kê cả thị trường (có thể null). Trả [{ row, hits, best, score }] (hits xếp theo điểm tin cậy).
  // f: { ids: Set | null, dir: 0 | 1 | -1, within: số phiên gần nhất (1 = phiên cuối), forming: kèm mẫu đang hình thành, signals: kèm mẫu đã báo,
  //      minConf, minValue, newer: chỉ tín hiệu sau ngày này, edge: chỉ mẫu có / nghiêng về có lợi thế, live: bỏ tín hiệu đã chạm cắt lỗ, test(row) }
  function filterRows(rows, f, stats, scale) {
    const out = [];
    rows.forEach((row) => {
      if (!row.ctx || !row.hits.length) return;
      if (f.minValue && !(row.ctx.value20 >= f.minValue)) return;
      if (f.test && !f.test(row)) return;
      const hits = [];
      row.hits.forEach((h) => {
        if (f.ids && !f.ids.has(h.id)) return;
        if (f.dir && h.dir !== f.dir) return;
        if (h.forming ? f.forming === false : f.signals === false || h.ago >= (f.within || 1)) return;
        if (f.newer != null && (h.forming || vnDay(h.t) <= f.newer)) return;
        if (f.live && h.state === 'stop') return;
        const st = stats && stats.byId[h.id];
        if (f.edge) { const v = verdict(h.id, st, 10); if (v !== 'edge' && v !== 'weak') return; }
        const c = confidence(h, st, scale);
        if (f.minConf && c.score < f.minConf) return;
        hits.push({ hit: h, score: c.score, parts: c.parts });
      });
      if (!hits.length) return;
      hits.sort((a, b) => b.score - a.score || a.hit.ago - b.hit.ago);
      out.push({ row: row, hits: hits, best: hits[0], score: hits[0].score });
    });
    return out;
  }

  // ---------- Ô tìm (kính lúp) ở danh sách mẫu và danh sách mã ----------

  // Tên hay gặp khác của mẫu, để gõ "double bottom" hay "2 đáy" cũng ra.
  const ALIAS = {
    vcp: 'volatility contraction', cupHandle: 'cup and handle', flatBase: 'flat base', bullFlag: 'bull flag', highFlag: 'high tight flag', ascTri: 'ascending triangle', symTriUp: 'symmetrical triangle', fallWedge: 'falling wedge',
    rectUp: 'rectangle darvas box', dblBottom: 'double bottom 2 đáy', triBottom: 'triple bottom 3 đáy', invHS: 'inverse head and shoulders', bearFlag: 'bear flag', descTri: 'descending triangle', symTriDown: 'symmetrical triangle',
    riseWedge: 'rising wedge', rectDown: 'rectangle', dblTop: 'double top 2 đỉnh', triTop: 'triple top 3 đỉnh', headShoulders: 'head and shoulders', high52: 'breakout 52 week high', brk20v: 'breakout', squeezeUp: 'squeeze', spring: 'spring',
    low52: 'breakdown 52 week low', squeezeDown: 'squeeze', upthrust: 'upthrust bull trap', volUp: 'volume', volDown: 'volume', accum: 'accumulation tích lũy', obvLead: 'obv', climaxSell: 'selling climax', distrib: 'distribution',
    golden: 'golden cross', death: 'death cross', rsiBull: 'divergence', macdBull: 'divergence', rsiBear: 'divergence', macdBear: 'divergence', bullEngulf: 'bullish engulfing', morningStar: 'morning star', hammer: 'hammer',
    invHammer: 'inverted hammer', piercing: 'piercing line', soldiers: 'three white soldiers 3', insideUp: 'three inside up 3', dragonfly: 'dragonfly', tweezerB: 'tweezer bottom', bearEngulf: 'bearish engulfing',
    eveningStar: 'evening star', shooting: 'shooting star', hanging: 'hanging man', darkCloud: 'dark cloud cover', crows: 'three black crows 3', insideDown: 'three inside down 3', gravestone: 'gravestone', tweezerT: 'tweezer top',
  };
  const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
  const wordsOf = (s) => String(s || '').normalize('NFC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

  // Các phần tử có chữ khớp q: mỗi từ gõ là đầu một từ (số từ 2 chữ số thì nằm đâu cũng được: "200" ra MA200). Từ gõ có dấu phải đúng dấu ("cờ" không ra "cốc");
  // không có gì khớp thì bỏ dấu tìm lại, nên gõ dở hay gõ sai dấu vẫn ra.
  function search(list, q, textOf) {
    const tk = wordsOf(q);
    if (!tk.length) return list.slice();
    const run = (loose) => list.filter(function (x) {
      const ws = wordsOf(textOf(x));
      return tk.every(function (t) {
        const k = fold(t), marked = !loose && k !== t;
        return ws.some((w) => (marked ? w.startsWith(t) : fold(w).startsWith(k) || (/^\d{2,}$/.test(k) && w.includes(k))));
      });
    });
    const a = run(false);
    return a.length ? a : run(true);
  }

  // Id các mẫu khớp chữ gõ. labelOf: tên đang hiện trên trang (khung tuần đổi "phiên" thành "tuần").
  function findPatterns(q, list, labelOf) {
    return new Set(search(list || LIST, q, (p) => (labelOf ? labelOf(p) : p.label) + ' ' + (ALIAS[p.id] || '')).map((p) => p.id));
  }

  // Tìm trong kết quả filterRows (đã xếp thứ tự): mã khớp đứng trước, rồi mã có mẫu khớp (mẫu đó được đưa lên đầu, thành mẫu chính của dòng),
  // rồi mã chứa chữ gõ ở giữa. Không có gì thì tìm theo tên công ty, tên ngành. o: { symbol(s) mã hiển thị, name(s), patterns, label(p) }
  function findRows(list, q, o) {
    if (!wordsOf(q).length) return list.slice();
    const text = String(q).trim(), k = fold(text), byCode = !/\s/.test(text) && k === text.toLowerCase(), ids = findPatterns(q, o.patterns, o.label), out = [[], [], [], []];
    list.forEach(function (x) {
      const codes = byCode ? [fold(o.symbol(x.row.s)), fold(x.row.s)] : [];
      if (codes.includes(k)) { out[0].push(x); return; }
      if (codes.some((c) => c.startsWith(k))) { out[1].push(x); return; }
      const on = x.hits.filter((h) => ids.has(h.hit.id));
      if (on.length) out[2].push(Object.assign({}, x, { hits: on.concat(x.hits.filter((h) => !ids.has(h.hit.id))), best: on[0], score: on[0].score }));
      else if (k.length > 1 && codes.some((c) => c.includes(k))) out[3].push(x);
    });
    const all = [].concat.apply([], out);
    return all.length ? all : search(list, q, (x) => o.name(x.row.s));
  }

  VST.patterns = {
    findPatterns: findPatterns, findRows: findRows,
    saved: saved, seen: seen, dayOf: vnDay, PRESETS: PRESETS, pack: pack, session: session, slim: slim, filterRows: filterRows,
    HORIZONS: HORIZONS, GROUPS: GROUPS, LIST: LIST, WEIGHTS: WEIGHTS, get: get,
    columns: columns, weekly: weekly, cutDay: cutDay, cutAt: cutAt, after: after, prepare: prepare, zigzag: zigzag, scan: scan, forward: forward, ownStats: ownStats, Market: Market,
    markOf: markOf, verdict: verdict, histScore: histScore, confidence: confidence,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = VST.patterns;
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : globalThis);
