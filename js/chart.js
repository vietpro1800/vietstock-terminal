// Biểu đồ kỹ thuật của dashboard bằng KLineChart v10 (Apache-2.0), chức năng theo kiểu TradingView.
// - Chỉ báo: danh mục hơn 40 chỉ báo ở js/chart-studies.js. Thêm nhiều lần, chỉnh tham số / màu / ẩn / xóa ngay trên nhãn chỉ báo
//   (biểu tượng mắt, bánh răng, dấu ×) hoặc trong ô "Chỉ báo" (tìm kiếm theo tên, nhóm). Chỉ báo vẽ trên giá nằm ở khung chính,
//   các chỉ báo khác mỗi cái một khung phụ (kéo vạch ngăn để đổi chiều cao).
// - Công cụ vẽ: 6 nhóm (đường, kênh, Fibonacci, hình, chữ, đo / vị thế), nam châm hút giá, vẽ liên tục, khóa, ẩn, hoàn tác / làm lại,
//   thanh chỉnh hình đang chọn (màu, độ dày, kiểu nét, sửa chữ, khóa, nhân bản, xóa), phím tắt. Hình vẽ lưu theo mã (localStorage).
//   Công cụ tự viết ở js/chart-drawings.js.
// - Kiểu biểu đồ (nến đặc, nến rỗng, thanh OHLC, vùng, Heikin Ashi), thang giá (thường / log / %), chụp ảnh, về khung mặc định.
// Thư viện không tự gọi mạng: nến do app.js tải qua data.js rồi đưa vào setData().
// Cũng chứa các hàm định dạng dùng chung (VST.fmtPrice, fmtPct, fmtVolume, fmtDate).
window.VST = window.VST || {};

(function () {
  const KC = window.klinecharts;
  const S = VST.chartStudies;
  const TIMEZONE = 'Asia/Ho_Chi_Minh';
  const VN_OFFSET = 7 * 3600; // Việt Nam UTC+7, không đổi giờ theo mùa
  const CANDLE_PANE = 'candle_pane';
  // Biên độ của sàn trong phần lớn lịch sử nến: mã HNX chuyển sang HOSE cuối 12/2026 (VST.exchanges) vẫn tính 10%.
  function oldBand(sym, ex) {
    if (VST.exchanges && VST.exchanges.has(sym)) return 0.1;
    return { hose: 0.07, hnx: 0.1, upcom: 0.15 }[ex] || 0;
  }
  const DRAW_GROUP = 'drawings';
  const DRAW_KEY = 'vst.drawings.v1';
  const TOOL_PREFS_KEY = 'vst.drawtools.v1';
  // Con trỏ như TradingView: chữ thập (có đường dóng), chấm, mũi tên (không đường dóng), tẩy (nhấn vào hình vẽ để xóa).
  const CURSORS = [
    ['cross', 'Chữ thập', 'M10 2v16M2 10h16'],
    ['dot', 'Chấm', 'M10 7.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 0 1 0-5z'],
    ['arrow', 'Mũi tên', 'M5 3l10 7l-4.5 1.2L13 16l-2 1l-2.5-4.8L5 15z'],
    ['eraser', 'Tẩy: nhấn vào hình vẽ để xóa', 'M3 13l7-7l6 6l-5 5H6zM8 17h9'],
  ];
  const PATTERN_GROUP = 'pattern'; // mẫu hình mở từ trang Quét mẫu hình (chỉ xem, không lưu như hình vẽ)
  const TRADE_GROUP = 'trades'; // điểm mua / bán đã ghi ở Nhật ký lệnh (chỉ xem)
  const SIGNAL_GROUP = 'signals'; // điểm mua Quant (VST.edge) của mã đang xem, bật ở menu chuột phải (chỉ xem)
  const ALERT_GROUP = 'alerts'; // đường mức cảnh báo giá của mã (chỉ xem, không lưu như hình vẽ)
  const AUTO_GROUP = 'auto'; // hình do nút "AI Art" tạo (js/chart-auto.js), tách khỏi hình người dùng vẽ; hình đã sửa chuyển sang nhóm hình vẽ và được lưu
  const AUTO_KEY = 'vst.autodraw.v1';
  const EDGE_KEYS = ['trend', 'sr', 'keylv', 'conf', 'pivot', 'vp', 'patterns', 'harmonic', 'sd', 'smc', 'liq', 'gaps', 'darvas', 'elliott']; // mục có nhãn ở mép phải
  const AUTO_RIGHT = 230; // khoảng trống tối đa bên phải nến cuối khi bật kịch bản (px); màn hẹp dùng 30% bề ngang
  const MAX_STUDIES = 25;
  const MAX_HISTORY = 60;

  // Khối lượng nằm chung khung giá (trục riêng, không hiện thang): cột KL chiếm 20% dưới cùng,
  // nến được đẩy lên bằng khoảng trống dưới của trục giá.
  const VOL_AXIS = 'vst_vol_axis';
  const VOL_SHARE = 0.2;
  const PRICE_GAP = { top: 0.2, bottom: 0.1 };      // mặc định của thư viện
  const PRICE_GAP_VOL = { top: 0.1, bottom: 0.32 }; // có KL: đáy nến cách mép dưới ~22% chiều cao
  // Kéo trục giá để thu/phóng: hệ số = e^(dy / Y_ZOOM_PX), như nhau ở mọi khung (thư viện tính theo vị trí trên trang
  // nên khung chỉ báo phía dưới rất chậm).
  const Y_ZOOM_PX = 240;
  const PANE_H_KEY = 'vst.chart.paneh.v1'; // chiều cao khung chỉ báo theo loại chỉ báo (kéo vạch ngăn)
  const PANE_H_DEF = 96, PANE_H_MIN = 40, PANE_H_MAX = 480;
  const VIEWS = new Set();
  // Nút thu gọn danh sách chỉ báo: nằm ngay dưới dòng tên chỉ báo cuối cùng của khung giá (thu gọn thì ở đầu danh sách).
  const LEGEND_GAP = 3;

  // Màu đọc từ biến CSS; đọc lại khi đổi giao diện sáng / tối (VST.theme.onChange).
  // Trang có thể đặt màu riêng cho vùng biểu đồ (--chart-*), ví dụ dashboard.
  const C = {};
  function readColors() {
    const css = getComputedStyle(document.documentElement);
    const color = function (name) { return css.getPropertyValue(name).trim(); };
    const chartColor = (name, fallback) => color(name) || color(fallback);
    Object.assign(C, {
      text: chartColor('--chart-text', '--text'), dim: chartColor('--chart-dim', '--text-dim'),
      grid: chartColor('--chart-grid', '--grid'), border: chartColor('--chart-border', '--border'),
      active: chartColor('--chart-active', '--bg-active'), accent: color('--accent'),
      up: color('--up'), down: color('--down'), ref: color('--ref'),
      ma20: color('--ma20'), ma50: color('--ma50'), ma200: color('--ma200'),
      rsiBand: color('--chart-rsi-band'), // nền vùng giữa hai mức của RSI, Stochastic… (bỏ trống = tô nhạt theo màu đường)
      markText: chartColor('--chart-mark-text', '--text'), // chữ trên nhãn giá trị chỉ báo
      bg: color('--chart-bg') || color('--fa-chart-bg') || color('--bg-panel'), // nền vùng biểu đồ (hộp Cài đặt)
    });
  }
  readColors();
  const FAV_MAX = 16; // số công cụ vẽ yêu thích tối đa
  const TPL_MAX = 10; // số mẫu kiểu tối đa mỗi công cụ vẽ
  const HEX = /^#[0-9a-f]{6}$/i;
  // Cài đặt giao diện biểu đồ (js/chart-settings.js, tùy chọn: trang không nạp file này thì giữ kiểu cũ).
  const LK = () => VST.chartLook || null;
  // Trộn sâu b vào bản sao a (đối tượng thường; mảng và giá trị khác thì b đè).
  function deepMerge(a, b) {
    const out = Object.assign({}, a);
    Object.keys(b || {}).forEach((k) => {
      const x = b[k];
      out[k] = x && typeof x === 'object' && !Array.isArray(x) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k]) ? deepMerge(out[k], x) : x;
    });
    return out;
  }
  const alpha = (hex, a) => (HEX.test(hex) ? hex + a : hex); // màu dạng hex 6 ký tự + độ trong suốt
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (d, cls) => '<svg viewBox="0 0 20 20" aria-hidden="true"' + (cls ? ' class="' + cls + '"' : '') + '><path d="' + d + '"/></svg>';

  // ---------- Công cụ vẽ ----------
  // name: tên overlay (có sẵn của KLineChart hoặc vst* trong chart-drawings.js); hint: cách vẽ; key: phím tắt Alt+phím; text: có nội dung chữ.
  const T = (name, label, hint, ic, o) => Object.assign({ name: name, label: label, hint: hint, icon: ic }, o || {});
  // sec: tên mục con hiện trong menu, ngay trước công cụ đó. def / ask: chữ mặc định và câu hỏi khi nhập chữ lần đầu.
  const GROUPS = [
    { id: 'line', label: 'Đường', tools: [
      T('segment', 'Đường xu hướng', 'chạm 2 điểm', 'M4 16L16 4', { key: 't' }),
      T('rayLine', 'Tia', 'chạm điểm gốc rồi điểm hướng', 'M4 16L17 3M13 3h4v4'),
      T('vstInfoLine', 'Đường thông tin', 'chạm 2 điểm, hiện chênh lệch giá, % và số nến', 'M3 16L12 7M11 3h7v5h-7z'),
      T('straightLine', 'Đường thẳng mở rộng', 'chạm 2 điểm', 'M2 18L18 2'),
      T('vstTrendAngle', 'Góc xu hướng', 'chạm 2 điểm, hiện góc so với phương ngang', 'M3 16h14M3 16L15 5M9 16a6 6 0 0 0-1.7-4.2'),
      T('horizontalStraightLine', 'Đường ngang', 'chạm 1 điểm (hỗ trợ / kháng cự)', 'M2 10h16', { key: 'h', sec: 'Ngang và dọc' }),
      T('horizontalRayLine', 'Tia ngang', 'chạm 1 điểm', 'M5 10h13M5 7v6', { key: 'j' }),
      T('horizontalSegment', 'Đoạn ngang', 'chạm 2 điểm', 'M4 10h12M4 7v6M16 7v6'),
      T('verticalStraightLine', 'Đường dọc', 'chạm 1 điểm', 'M10 2v16', { key: 'v' }),
      T('verticalRayLine', 'Tia dọc', 'chạm điểm gốc rồi điểm hướng', 'M10 18V3M7 15h6'),
      T('verticalSegment', 'Đoạn dọc', 'chạm 2 điểm', 'M10 4v12M7 4h6M7 16h6'),
      T('vstCrossLine', 'Đường chữ thập', 'chạm 1 điểm', 'M10 2v16M2 10h16', { key: 'c' }),
      T('priceLine', 'Mốc giá', 'chạm 1 điểm', 'M2 13h9M11 10h7v6h-7z'),
    ] },
    { id: 'channel', label: 'Kênh và chĩa ba', tools: [
      T('parallelStraightLine', 'Kênh song song', 'chạm 3 điểm', 'M2 13L13 2M7 18L18 7'),
      T('priceChannelLine', 'Kênh giá', 'chạm 3 điểm', 'M2 14L14 2M6 18L18 6M4 16L16 4'),
      T('vstRegression', 'Kênh hồi quy tuyến tính', 'chạm điểm đầu rồi điểm cuối', 'M2 12L18 5M2 17L18 10M2 7L18 0'),
      T('vstFlatChannel', 'Kênh đáy / đỉnh phẳng', 'chạm 2 điểm đường xu hướng, rồi mức ngang', 'M2 12L18 4M2 16h16'),
      T('vstDisjointChannel', 'Kênh rời', 'chạm 2 điểm đường thứ nhất, rồi điểm đầu đường thứ hai', 'M2 9L18 3M2 13L18 18'),
      T('vstPitchfork', 'Chĩa ba Andrews', 'chạm 3 điểm', 'M2 10L9 10M9 10L18 4M9 10L18 10M9 10L18 16M9 4L9 16', { sec: 'Chĩa ba' }),
      T('vstSchiff', 'Chĩa ba Schiff', 'chạm 3 điểm (gốc dời lên nửa khoảng giá)', 'M2 16L5 10M5 10L18 4M5 10L18 10M5 10L18 16'),
      T('vstModSchiff', 'Chĩa ba Schiff cải tiến', 'chạm 3 điểm (gốc ở trung điểm điểm 1 – 2)', 'M2 16L7 10M7 10L18 4M7 10L18 10M7 10L18 16'),
      T('vstPitchfan', 'Quạt chĩa ba', 'chạm 3 điểm: ba tia từ điểm 1 qua điểm 2, trung điểm 2 – 3 và điểm 3', 'M2 12L18 3M2 12L18 10M2 12L18 17M14 5L14 16'),
    ] },
    { id: 'fib', label: 'Fibonacci và Gann', tools: [
      T('vstFib', 'Fibonacci thoái lui', 'chạm đỉnh rồi đáy (hoặc ngược lại)', 'M2 4h16M2 8h16M2 12h16M2 16h16M4 16L16 4', { key: 'f' }),
      T('vstFibExt', 'Fibonacci mở rộng theo xu hướng', 'chạm 3 điểm: đầu sóng, cuối sóng, điểm hồi', 'M2 16L8 6L12 11M12 4h6M12 8h6M12 14h6'),
      T('vstFibChannel', 'Kênh Fibonacci', 'chạm 2 điểm đường gốc, rồi điểm định độ rộng', 'M2 10L12 2M2 14L16 4M2 18L18 6'),
      T('vstFibFan', 'Quạt Fibonacci', 'chạm 2 điểm', 'M3 17L17 3M3 17L17 8M3 17L17 12M3 17L17 16'),
      T('vstFibSpeedFan', 'Quạt tốc độ Fibonacci', 'chạm 2 điểm: tia tới các mức giá và mức thời gian 0,25 – 0,75 của khung', 'M3 17L17 3M3 17L17 9M3 17L11 3M3 17L17 13M3 17L7 3M3 3h14v14'),
      T('vstFibTime', 'Vùng thời gian Fibonacci', 'chạm 2 điểm (một đơn vị thời gian)', 'M3 3v14M5 3v14M8 3v14M13 3v14'),
      T('vstFibTrendTime', 'Thời gian Fibonacci theo xu hướng', 'chạm 3 điểm: đầu, cuối nhịp, điểm bắt đầu đếm', 'M2 14L6 6L9 10M9 3v14M12 3v14M17 3v14'),
      T('vstFibCircle', 'Vòng tròn Fibonacci', 'chạm tâm rồi mép', 'M10 7a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM10 3a7 7 0 1 0 0 14a7 7 0 1 0 0-14z'),
      T('vstFibSpiral', 'Xoắn ốc Fibonacci', 'chạm tâm rồi một điểm trên xoắn ốc', 'M10 10a1.5 1.5 0 0 1 3 0a3 3 0 0 1-6 0a5 5 0 0 1 10 0a7 7 0 0 1-14 0'),
      T('vstFibArc', 'Cung Fibonacci', 'chạm điểm đầu rồi điểm cuối nhịp', 'M17 17a8 8 0 0 0-8-8M17 17a5 5 0 0 0-5-5M3 3l14 14'),
      T('vstFibSpeedArcs', 'Cung kháng cự tốc độ Fibonacci', 'chạm tâm rồi điểm định bán kính', 'M3 17a14 14 0 0 1 14-14M3 17a9 9 0 0 1 9-9M3 17a5 5 0 0 1 5-5'),
      T('vstFibWedge', 'Nêm Fibonacci', 'chạm tâm, rồi 2 điểm cạnh nêm', 'M3 17L17 5M3 17L17 14M11 10a6 6 0 0 1 1 5M15 8a9 9 0 0 1 1 7'),
      T('vstGannBox', 'Hộp Gann', 'chạm 2 góc đối nhau', 'M3 3h14v14H3zM3 3l14 14M17 3L3 17M10 3v14M3 10h14', { sec: 'Gann' }),
      T('vstGannSquare', 'Hình vuông Gann', 'chạm 2 góc đối nhau', 'M3 3h14v14H3zM3 17L17 3M3 17L17 10M3 17L10 3'),
      T('vstGannFan', 'Quạt Gann', 'chạm gốc rồi điểm xác định góc 1×1', 'M3 17L17 3M3 17L17 10M3 17L10 3M3 17L17 14M3 17L6 3'),
    ] },
    { id: 'pattern', label: 'Mẫu hình', tools: [
      T('vstXabcd', 'Mẫu hình XABCD', 'chạm 5 điểm X, A, B, C, D', 'M2 14L6 5L9 11L13 4L18 15'),
      T('vstCypher', 'Mẫu hình Cypher', 'chạm 5 điểm X, A, B, C, D', 'M2 15L6 6L9 11L14 3L18 13'),
      T('vstAbcd', 'Mẫu hình ABCD', 'chạm 4 điểm A, B, C, D', 'M2 16L7 6L11 11L18 3'),
      T('vstHeadShoulders', 'Vai – đầu – vai', 'chạm 7 điểm: đáy, vai trái, cổ, đầu, cổ, vai phải, đáy', 'M1 16L4 9L7 12L10 4L13 12L16 9L19 16M3 12h15'),
      T('vstTrianglePattern', 'Mẫu hình tam giác', 'chạm 4 điểm A, B, C, D', 'M2 4L6 16L10 7L14 13L18 10'),
      T('vstThreeDrives', 'Ba nhịp đẩy', 'chạm 7 điểm', 'M1 17L4 12L7 14L10 8L13 10L16 3L19 6'),
      T('vstElliottImpulse', 'Sóng đẩy Elliott (1-2-3-4-5)', 'chạm 6 điểm: gốc rồi đỉnh / đáy sóng 1 → 5', 'M1 17L4 11L6 14L11 4L13 9L18 2', { sec: 'Sóng Elliott' }),
      T('vstElliottCorrection', 'Sóng điều chỉnh Elliott (A-B-C)', 'chạm 4 điểm: gốc, A, B, C', 'M2 3L8 13L12 8L18 17'),
      T('vstElliottTriangle', 'Tam giác Elliott (A-B-C-D-E)', 'chạm 6 điểm', 'M1 4L5 16L9 7L13 13L16 9L19 11'),
      T('vstElliottDouble', 'Sóng kép Elliott (W-X-Y)', 'chạm 4 điểm', 'M2 4L8 12L12 8L18 16'),
      T('vstElliottTriple', 'Sóng ba Elliott (W-X-Y-X-Z)', 'chạm 6 điểm', 'M1 3L5 10L8 7L12 13L15 10L19 17'),
      T('vstCycleLines', 'Đường chu kỳ', 'chạm 2 điểm (độ dài một chu kỳ)', 'M3 3v14M8 3v14M13 3v14M18 3v14', { sec: 'Chu kỳ' }),
      T('vstTimeCycles', 'Chu kỳ thời gian', 'chạm 2 điểm (độ rộng một chu kỳ)', 'M1 15a4 4 0 0 1 8 0a4 4 0 0 1 8 0M1 15h18'),
      T('vstSine', 'Sóng sin', 'chạm đỉnh rồi đáy kế tiếp', 'M1 10c2-6 4-6 6 0s4 6 6 0s4-6 6 0'),
    ] },
    { id: 'shape', label: 'Hình vẽ', tools: [
      T('vstRect', 'Hình chữ nhật', 'chạm 2 góc đối nhau', 'M3 5h14v10H3z'),
      T('vstRotRect', 'Hình chữ nhật xoay', 'chạm 2 điểm một cạnh, rồi điểm định bề rộng', 'M3 11L11 3L17 9L9 17z'),
      T('vstCircle', 'Hình tròn', 'chạm tâm rồi mép', 'M10 3a7 7 0 1 0 0 14a7 7 0 1 0 0-14z'),
      T('vstEllipse', 'Hình elip', 'chạm 2 góc khung bao', 'M10 5c4.4 0 8 2.2 8 5s-3.6 5-8 5s-8-2.2-8-5s3.6-5 8-5z'),
      T('vstTriangle', 'Tam giác', 'chạm 3 đỉnh', 'M10 3L18 17H2z'),
      T('vstPolyline', 'Đa giác', 'chạm từng đỉnh, nhấn đúp (hoặc Enter, chuột phải) để xong', 'M3 14L7 4L15 6L17 15L8 17z', { multi: true }),
      T('vstArc', 'Cung', 'chạm 2 đầu, rồi đỉnh cung', 'M2 15c3-10 13-10 16 0'),
      T('vstCurve', 'Đường cong', 'chạm 2 đầu, rồi điểm uốn', 'M2 16C6 2 12 2 18 10'),
      T('vstDoubleCurve', 'Đường cong kép', 'chạm 2 đầu, rồi 2 điểm uốn', 'M2 10c3-8 6-8 8 0s5 8 8 0'),
      T('vstArrow', 'Mũi tên', 'chạm điểm đầu rồi điểm cuối', 'M3 17L16 4M10 4h6v6'),
      T('vstPath', 'Đường gấp khúc', 'chạm từng điểm, nhấn đúp (hoặc Enter, chuột phải) để xong; mũi tên ở điểm cuối', 'M2 16L7 8L11 13L17 4M14 4h3v3', { multi: true }),
      T('vstArrowUp', 'Dấu mũi tên lên', 'chạm 1 điểm', 'M10 3l6 6h-4v8H8V9H4z'),
      T('vstArrowDown', 'Dấu mũi tên xuống', 'chạm 1 điểm', 'M10 17l6-6h-4V3H8v8H4z'),
      T('vstArrowLeft', 'Dấu mũi tên trái', 'chạm 1 điểm', 'M3 10l6-6v4h8v4H9v4z'),
      T('vstArrowRight', 'Dấu mũi tên phải', 'chạm 1 điểm', 'M17 10l-6-6v4H3v4h8v4z'),
      T('vstArrowMarker', 'Mũi tên đánh dấu', 'chạm đuôi rồi đầu mũi tên, nhập chữ nếu muốn', 'M3 15l9-9-2-2h6v6l-2-2-9 9z', { text: 'obj', optional: true }),
      T('vstFlag', 'Cờ đánh dấu', 'chạm 1 điểm', 'M5 18V3M5 3l10 3l-10 4'),
      T('brush', 'Bút vẽ tự do', 'nhấn giữ và kéo để vẽ', 'M3 16c3-1 3-6 6-6s2 5 5 4 3-8 3-8'),
      T('vstHighlighter', 'Bút đánh dấu', 'nhấn giữ và kéo để tô', 'M4 16l3-1 8-8-2-2-8 8zM3 18h8'),
    ] },
    { id: 'text', label: 'Chữ và ghi chú', tools: [
      T('vstText', 'Chữ', 'chạm vị trí rồi nhập nội dung', 'M4 4h12M10 4v13', { text: 'obj' }),
      T('simpleAnnotation', 'Chú thích', 'chạm vị trí rồi nhập nội dung', 'M3 3h14v9H9l-4 4v-4H3z', { text: 'plain' }),
      T('vstCallout', 'Chú thích có mũi chỉ', 'chạm chỗ cần chỉ, rồi vị trí hộp chữ', 'M2 18l5-5M7 7h11v6H7z', { text: 'obj' }),
      T('vstNote', 'Ghi chú', 'chạm vị trí rồi nhập nội dung', 'M6 3a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM6 9v9M11 5h7M11 9h5', { text: 'obj' }),
      T('vstComment', 'Bình luận', 'chạm vị trí rồi nhập nội dung', 'M3 4h14v9H8l-4 4v-4H3z', { text: 'obj' }),
      T('vstPin', 'Ghim', 'chạm vị trí, nhập chữ nếu muốn', 'M10 18v-6M6 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0', { text: 'obj', optional: true }),
      T('vstSignpost', 'Biển mốc', 'chạm vị trí rồi nhập nội dung', 'M10 18V8M4 3h12v5H4z', { text: 'obj' }),
      T('vstPriceLabel', 'Nhãn giá', 'chạm 1 điểm, hiện giá tại đó', 'M2 10l4-4h12v8H6z'),
      T('vstPriceNote', 'Ghi chú giá', 'chạm mức giá, rồi vị trí hộp chữ', 'M2 15h5l4-4M11 5h7v6h-7z', { text: 'obj', optional: true }),
      T('vstEmoji', 'Biểu tượng cảm xúc', 'chạm vị trí rồi chọn biểu tượng', 'M10 3a7 7 0 1 0 0 14a7 7 0 1 0 0-14zM7 12c1.5 2 4.5 2 6 0M7.5 8h.01M12.5 8h.01',
        { text: 'obj', def: '⭐', ask: 'Nhập biểu tượng (ví dụ 🚀 ⭐ 🔥 ✅ ❌ 📈 📉 💰)' }),
    ] },
    { id: 'measure', label: 'Đo và dự báo', tools: [
      T('vstMeasure', 'Thước đo (giá và thời gian)', 'chạm 2 điểm: hiện chênh lệch giá, %, số nến, số ngày', 'M3 17h14M3 17V3M7 17v-3M11 17v-3M15 17v-3M3 7h3M3 11h3'),
      T('vstGhostFeed', 'Nến giả lập', 'chạm từng điểm theo đường giá muốn hình dung (cả vùng tương lai), nhấn đúp để xong', 'M5 4v12M4 7h2v5H4zM10 6v10M9 9h2v4H9zM15 3v11M14 5h2v6h-2z', { multi: true }),
      T('vstForecast', 'Dự báo', 'chạm điểm nguồn rồi điểm mục tiêu (giá, thời gian); khi tới hạn hiện Đạt / Chưa đạt', 'M3 15l6-6 3 3 5-7M14 5h3v3'),
      T('vstPriceRange', 'Khoảng giá', 'chạm 2 mức giá: hiện chênh lệch, %, số bước giá', 'M5 3h10M5 17h10M10 3v14M7 6l3-3l3 3'),
      T('vstDateRange', 'Khoảng thời gian', 'chạm 2 thời điểm: hiện số nến, số ngày, tổng KL', 'M3 5v10M17 5v10M3 10h14M14 7l3 3l-3 3'),
      T('vstLong', 'Vị thế mua', 'chạm giá vào, mục tiêu, rồi cắt lỗ', 'M3 3h14v7H3zM3 10h14v6H3z'),
      T('vstShort', 'Vị thế bán', 'chạm giá vào, mục tiêu, rồi cắt lỗ', 'M3 4h14v6H3zM3 10h14v7H3z'),
      T('vstBarsPattern', 'Mẫu thanh', 'chạm đầu và cuối đoạn nến cần chép; bản sao mờ kéo đi chỗ khác để so (như Bars Pattern của TradingView)', 'M4 6v8M3 8h2v4H3zM9 3v10M8 5h2v6H8zM14 8v9M13 10h2v5h-2z'),
      T('vstFrvp', 'Hồ sơ khối lượng vùng chọn', 'chạm nến đầu rồi nến cuối của vùng', 'M3 3v14M3 5h6M3 8h10M3 11h13M3 14h7M17 3v14', { sec: 'Khối lượng' }),
      T('vstAvp', 'Hồ sơ khối lượng neo', 'chạm nến bắt đầu, hồ sơ kéo tới nến mới nhất', 'M3 3v14M3 6h5M3 9h9M3 12h12M3 15h6'),
      T('vstAnchoredVwap', 'VWAP neo', 'chạm nến bắt đầu tính', 'M3 14c4 0 5-8 9-8s3 4 6 4M3 17h2'),
    ] },
  ];
  const TOOLS = {};
  GROUPS.forEach((g) => g.tools.forEach((t) => { t.group = g.id; TOOLS[t.name] = t; }));
  // Hình AI Art người dùng đã sửa (kéo, đổi màu, sửa chữ) thành hình vẽ của họ, lưu cùng hình vẽ tay. text: kiểu chữ sửa được.
  const AUTO_TOOLS = { vstAutoLine: { text: 'obj' }, vstAutoZone: { text: 'obj' }, vstAutoMark: { text: 'obj' }, vstAutoPath: { text: 'title' } };
  const toolOf = (name) => TOOLS[name] || AUTO_TOOLS[name] || null;
  // Tên hình đã lưu từ phiên bản cũ vẫn khôi phục được.
  const LEGACY = { fibonacciLine: 'Fibonacci', simpleTag: 'Nhãn' };
  const ICON = {
    chevron: 'M8 6l4 4-4 4',
    magnet: 'M5 3v7a5 5 0 0 0 10 0V3M5 7h3M12 7h3M8 3v7a2 2 0 0 0 4 0V3',
    keep: 'M4 16l3-1 9-9-2-2-9 9zM12 4l2 2M14 13v5M11.5 15.5h5',
    zoomsel: 'M8.5 3a5.5 5.5 0 1 0 0 11a5.5 5.5 0 0 0 0-11zM12.6 12.6L17 17M6 8.5h5M8.5 6v5',
    lock: 'M5 9h10v8H5zM7 9V6a3 3 0 0 1 6 0v3',
    unlock: 'M5 9h10v8H5zM7 9V6a3 3 0 0 1 6 0',
    eye: 'M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5zM10 8a2 2 0 1 0 0 4a2 2 0 1 0 0-4z',
    eyeOff: 'M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5zM3 3l14 14',
    undo: 'M7 5L3 9l4 4M3 9h9a5 5 0 0 1 0 10h-2',
    redo: 'M13 5l4 4-4 4M17 9H8a5 5 0 0 0 0 10h2',
    trash: 'M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11',
    tree: 'M3 5h2M8 5h9M3 10h2M8 10h9M3 15h2M8 15h9',
    dwin: 'M3 4h14v12H3zM3 8h14M8 8v8',
    clone: 'M7 7h10v10H7zM3 13V3h10',
    text: 'M4 4h12M10 4v13',
    gear: 'M10 7a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM10 2v3M10 15v3M2 10h3M15 10h3M4.3 4.3l2.1 2.1M13.6 13.6l2.1 2.1M4.3 15.7l2.1-2.1M13.6 6.4l2.1-2.1',
    close: 'M5 5l10 10M15 5L5 15',
  };
  const MAGNET_LABEL = { normal: 'Nam châm: tắt', weak_magnet: 'Nam châm yếu: hút về giá mở / cao / thấp / đóng khi gần', strong_magnet: 'Nam châm mạnh: luôn hút về giá mở / cao / thấp / đóng' };
  const MAGNETS = ['normal', 'weak_magnet', 'strong_magnet'];
  // Màu hình tự vẽ (hex 6 ký tự để thêm độ trong suốt; xanh / đỏ như màu nến TradingView của trang).
  const AUTO_COLORS = {
    up: '#089981', down: '#f23645', channel: '#2962ff', fib: '#ff9800', demand: '#26a69a', supply: '#ef5350', gap: '#ff9800',
    patUp: '#00897b', patDown: '#d84315', elliott: '#ab47bc', vp: '#5c7cfa', poc: '#fb8c00', entry: '#787b86',
    struct: '#90a4ae', liq: '#ec407a', keylv: '#8d9db6', conf: '#c99700', avwap: '#00acc1', pitch: '#5c6bc0', darvas: '#26a69a', wyckoff: '#8e6cc9',
    fibExt: '#ffb300', reg: '#7e57c2', pivot: '#607d8b', cam: '#00acc1', obUp: '#2e7d32', obDown: '#c62828', fvgUp: '#00bcd4', fvgDown: '#ec407a',
  };

  // Biểu tượng trên nhãn chỉ báo (vẽ trong ô 13×13 px): ẩn/hiện, cài đặt, xóa.
  const FEATURE_PATHS = {
    vst_vis: 'M1 6.5L4 3.5L9 3.5L12 6.5L9 9.5L4 9.5Z M5.5 5L7.5 5L7.5 8L5.5 8Z',
    vst_vis_off: 'M1 6.5L4 3.5L9 3.5L12 6.5L9 9.5L4 9.5Z M2 11L11 2',
    vst_set: 'M1 3L12 3M1 6.5L12 6.5M1 10L12 10M4 1.5L4 4.5M9 5L9 8M6 8.5L6 11.5',
    vst_del: 'M2.5 2.5L10.5 10.5M10.5 2.5L2.5 10.5',
    vst_more: 'M2.5 6.5L3 6.5M6.25 6.5L6.75 6.5M10 6.5L10.5 6.5', // "…" mở menu của chỉ báo (như nút Thêm của TradingView)
    // Khung chỉ báo riêng (như TradingView): chuyển lên, chuyển xuống, phóng to hết biểu đồ / thu lại.
    vst_up: 'M6.5 11L6.5 2M2.5 6L6.5 2L10.5 6',
    vst_down: 'M6.5 2L6.5 11M2.5 7L6.5 11L10.5 7',
    vst_max: 'M1.5 4.5L1.5 1.5L4.5 1.5M8.5 1.5L11.5 1.5L11.5 4.5M11.5 8.5L11.5 11.5L8.5 11.5M4.5 11.5L1.5 11.5L1.5 8.5',
    vst_min: 'M4.5 1.5L4.5 4.5L1.5 4.5M8.5 1.5L8.5 4.5L11.5 4.5M8.5 11.5L8.5 8.5L11.5 8.5M4.5 11.5L4.5 8.5L1.5 8.5',
  };

  // decimals: số chữ số thập phân (mặc định 2; tỷ giá cần 4).
  // Bộ định dạng dựng sẵn (toLocaleString kèm tùy chọn dựng Intl.NumberFormat mới mỗi lần, ~50 lần chậm hơn; nhãn trục, chú thích
  // và con trỏ gọi các hàm này rất nhiều lần mỗi khung hình).
  const NF_FIX = {};
  const nfFix = (d) => NF_FIX[d] || (NF_FIX[d] = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const NF_MAX1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
  const NF_MAX2 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
  function fmtPrice(p, decimals) {
    const d = decimals == null ? 2 : decimals;
    return nfFix(d).format(p);
  }

  // Thang log của trục giá, thay bản có sẵn của KLineChart 10.0.3: bản đó đổi dấu khi log âm nên giá dưới 1 (nghìn đồng, coin rẻ) hiện sai
  // thành số âm trên trục và ở nhãn con trỏ. Giá trị ≤ 0 (dải chỉ báo) không có log: đẩy xuống dưới khung.
  const LOG_AXIS = {
    name: 'logarithm',
    minSpan: (precision) => 0.05 * Math.pow(10, -precision),
    valueToRealValue: (v, a) => (v > 0 ? Math.log10(v) : a && a.range && a.range.realRange > 0 ? a.range.realFrom - a.range.realRange : 0),
    realValueToValue: (v) => Math.pow(10, v),
    realValueToDisplayValue: (v) => Math.pow(10, v),
    displayValueToRealValue: (v) => (v > 0 ? Math.log10(v) : 0),
    // Khoảng xem rộng (giá cao nhất hơn 4 lần thấp nhất, vd. cả lịch sử): số chia đều theo giá dồn hết lên trên, nửa dưới trống → dùng mốc 1, 1,5, 2, 3, 5, 7 × 10ⁿ.
    createTicks: (p) => {
      const r = p.range, d = p.defaultTicks || [], h = p.bounding && p.bounding.height;
      if (!(r.realRange > Math.log10(4)) || !(h > 0) || !isFinite(r.realFrom)) return d;
      const down = d.length > 1 && +d[1].value > +d[0].value && d[1].coord > d[0].coord; // trục đảo ngược
      const out = [];
      for (let k = Math.floor(r.realFrom); k <= Math.ceil(r.realFrom + r.realRange) && k < 12; k++) {
        [1, 1.5, 2, 3, 5, 7].forEach((m) => {
          const v = m * Math.pow(10, k), q = (Math.log10(v) - r.realFrom) / r.realRange, y = Math.round((down ? q : 1 - q) * h);
          if (y < 14 || y > h - 14 || (out.length && Math.abs(out[out.length - 1].coord - y) < 30)) return;
          out.push({ text: fmtPrice(v, k < 0 ? Math.min(8, Math.max(2, 1 - k)) : 2), coord: y, value: v });
        });
      }
      return out.length > 2 ? out : d;
    },
  };

  function fmtVolume(v) {
    if (v >= 1e9) return NF_MAX2.format(v / 1e9) + ' tỷ';
    if (v >= 1e6) return NF_MAX2.format(v / 1e6) + ' tr';
    if (v >= 1e3) return NF_MAX1.format(v / 1e3) + ' N';
    return v.toLocaleString('vi-VN');
  }

  // t: Unix giây (UTC). Trả về ngày (và giờ nếu khung trong ngày) theo giờ Việt Nam (off: độ lệch giây của múi giờ khác).
  function fmtTime(t, tf, off) {
    const d = new Date((t + (off == null ? VN_OFFSET : off)) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    const date = p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
    return tf && tf.intraday ? date + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) : date;
  }

  // ---------- Thiết lập KLineChart (chỉ khi thư viện đã nạp) ----------

  // KLineChart đưa số dạng "1234.5" (có thể kèm chữ); đổi sang kiểu Việt Nam "1.234,5".
  function viNumber(value) {
    const s = String(value);
    const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
    if (!m) return s;
    return m[1] + m[2].replace(/\B(?=(\d{3})+$)/g, '.') + (m[3] ? ',' + m[3] : '');
  }

  // Ngày giờ theo kiểu Việt Nam. Trục thời gian dùng dạng gọn để không chồng chữ trên màn hẹp.
  // perType: kiểu khung của ô ('day', 'week', 'month', 'minute', 'hour'); khung ngày trở lên thì nhãn thời gian không kèm giờ
  // (thư viện luôn hỏi 'YYYY-MM-DD HH:mm' cho nhãn trục của hình vẽ đang chọn → không hiện "07:00" vô nghĩa ở nến ngày).
  function formatDate(params, off, perType) {
    const d = new Date(params.timestamp + (off == null ? VN_OFFSET : off) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    const day = p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1);
    const year = String(d.getUTCFullYear());
    const time = p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
    const tpl = params.template;
    const hasTime = tpl.indexOf('HH') >= 0 && !(perType && perType !== 'minute' && perType !== 'hour');
    if (params.type === 'xAxis') {
      if (tpl === 'HH:mm') return time;
      if (hasTime) return day + ' ' + time;
      if (tpl === 'YYYY') return year;
      if (tpl === 'YYYY-MM') return p(d.getUTCMonth() + 1) + '/' + year;
      return day + '/' + year.slice(2);
    }
    return day + '/' + year + (hasTime ? ' ' + time : '');
  }

  // ---------- Chỉ báo: mỗi chỉ báo trong danh mục là một mẫu VSTS_<id>; mỗi lần thêm là một instance có id riêng ----------

  const BIG = { vol: true, obv: true, adl: true, pvt: true, cvd: true, weis: true }; // số lớn → rút gọn (tr, tỷ)
  const indId = (uid) => 'vsts_' + uid;
  const paneOf = (uid) => 'pane_' + uid;
  const axisOf = (uid) => 'ax_' + uid; // trục ẩn của chỉ báo khung riêng đã chuyển lên khung giá
  // Chỉ báo vẽ trên khung giá? Theo loại chỉ báo, trừ khi đã chuyển chỗ (x.pane 'price' / 'own'); khối lượng luôn ở khung giá.
  const studyOnPrice = (x) => x.id === 'vol' || (x.pane === 'price' ? true : x.pane === 'own' ? false : !!S.get(x.id).overlay);
  const CTYPE_MODES = { columns: 1, step: 1, markers: 1, hilo: 1, kagi: 1, pnf: 1 }; // kiểu biểu đồ vẽ bằng chỉ báo VST_CTYPE
  const plotColor = (ind, pl) => (ind.extendData && ind.extendData.colors && ind.extendData.colors[pl.key]) || pl.color;
  const paramsOf = (s, arr) => { const p = {}; s.params.forEach((x, i) => { p[x.key] = arr ? arr[i] : x.def; }); return p; };

  function figureOf(s, pl) {
    const f = { key: pl.key, title: pl.title + ': ' };
    if (s.custom === 'vap' || pl.noTitle) delete f.title; // tự vẽ nhãn / giá trị không có nghĩa (cột Chop Zone luôn = 1): chú thích không ghi
    if (pl.type === 'bar') {
      f.type = 'bar';
      f.baseValue = 0;
      f.styles = function (p) {
        const d = p.data.current;
        const sg = d ? d['_s_' + pl.key] || 0 : 0;
        const c = pl.states && pl.states[sg] ? pl.states[sg] : sg < 0 ? pl.down : plotColor(p.indicator, pl);
        const a = s.series === 'volume' ? '88' : Math.abs(sg) === 2 ? '66' : 'dd';
        return { style: 'fill', color: alpha(c, a), borderColor: alpha(c, a) };
      };
    } else if (pl.type === 'dot') {
      // Dấu thưa (fractal, giao cắt…): KLineChart vẽ 'circle' không mở path mới nên dấu thưa nối thành đường lạ;
      // để hình mặc định trong suốt (vẫn có giá trị ở chú thích), drawExtras tự vẽ dấu.
      f.type = 'circle';
      f.styles = () => ({ style: 'fill', color: 'transparent', borderColor: 'transparent' });
    } else if (pl.type === 'circle') {
      f.type = 'circle';
      f.styles = function (p) {
        const d = p.data.current;
        const sg = d ? d['_s_' + pl.key] : null;
        const c = pl.states && pl.states[sg] ? pl.states[sg] : sg < 0 ? pl.down : plotColor(p.indicator, pl);
        return { style: 'fill', color: c, borderColor: c };
      };
    } else {
      f.type = 'line';
      f.styles = (p) => ({ color: plotColor(p.indicator, pl), size: (p.indicator.extendData && p.indicator.extendData.width) || pl.width || 1, style: pl.dash ? 'dashed' : 'solid', dashedValue: [4, 3] });
    }
    return f;
  }

  function featureStyle(id, path) {
    return {
      id: id, position: 'middle', type: 'path', size: 13, marginLeft: 6, marginTop: 1, marginRight: 0, marginBottom: 0,
      paddingLeft: 0, paddingTop: 0, paddingRight: 0, paddingBottom: 0, borderRadius: 2,
      color: C.dim, activeColor: C.text, backgroundColor: 'transparent', activeBackgroundColor: alpha(C.accent, '22'),
      content: { path: path, style: 'stroke', lineWidth: 1.2 },
    };
  }
  let FEATURES_ON = [], FEATURES_OFF = [], FEATURE_PANE = {};
  function buildFeatures() {
    const more = Object.assign(featureStyle('vst_more', FEATURE_PATHS.vst_more), { content: { path: FEATURE_PATHS.vst_more, style: 'stroke', lineWidth: 2.2 } });
    FEATURES_ON = [featureStyle('vst_vis', FEATURE_PATHS.vst_vis), featureStyle('vst_set', FEATURE_PATHS.vst_set), featureStyle('vst_del', FEATURE_PATHS.vst_del), more];
    FEATURES_OFF = [featureStyle('vst_vis', FEATURE_PATHS.vst_vis_off), featureStyle('vst_set', FEATURE_PATHS.vst_set), featureStyle('vst_del', FEATURE_PATHS.vst_del), more];
    FEATURE_PANE = {
      up: featureStyle('vst_up', FEATURE_PATHS.vst_up), down: featureStyle('vst_down', FEATURE_PATHS.vst_down),
      max: featureStyle('vst_max', FEATURE_PATHS.vst_max), min: featureStyle('vst_max', FEATURE_PATHS.vst_min),
    };
    FEATURE_PANE.max.marginLeft = FEATURE_PANE.up.marginLeft = 12; // tách nhóm nút khung khỏi nhóm nút chỉ báo
  }
  // Nút của chỉ báo theo trạng thái (ẩn / hiện) và vị trí khung riêng (extendData.pane = { up, down, max }).
  function featuresOf(ind) {
    const base = ind.visible ? FEATURES_ON : FEATURES_OFF;
    const pn = ind.extendData && ind.extendData.pane;
    if (!pn) return base;
    const extra = [];
    if (pn.up) extra.push(FEATURE_PANE.up);
    if (pn.down) extra.push(FEATURE_PANE.down);
    extra.push(pn.max ? FEATURE_PANE.min : FEATURE_PANE.max);
    if (!pn.up && extra[0]) extra[0] = Object.assign({}, extra[0], { marginLeft: 12 });
    return base.concat(extra);
  }
  buildFeatures();

  // Thang trục khối lượng: từ 0, cột cao nhất đang nhìn thấy = VOL_SHARE chiều cao khung.
  function volRange(p) {
    const top = Math.max(p.defaultRange.realTo, 1) / VOL_SHARE;
    return { from: 0, to: top, range: top, realFrom: 0, realTo: top, realRange: top, displayFrom: 0, displayTo: top, displayRange: top };
  }

  // Kéo trục giá (chuột / chạm): thay hệ số phóng của thư viện (pageY / pageY lúc bắt đầu) bằng e^(dy / Y_ZOOM_PX)
  // để khung chỉ báo ở dưới cũng nhạy như khung giá. Dùng phần nội bộ của KLineChart 10.0.3 — không có thì giữ nguyên.
  function yZoomFactor(dy) { return Math.exp(dy / Y_ZOOM_PX); }
  function patchYZoom(chart) {
    const ev = chart && chart._chartEvent;
    if (!ev || typeof ev._processYAxisScalingEvent !== 'function' || ev.__vstYZoom) return false;
    const orig = ev._processYAxisScalingEvent;
    ev._processYAxisScalingEvent = function (widget, event) {
      const base = this._yAxisStartScaleDistance;
      if (base && event && isFinite(event.pageY)) event = Object.assign({}, event, { pageY: base * yZoomFactor(event.pageY - base) });
      return orig.call(this, widget, event);
    };
    ev.__vstYZoom = true;
    return true;
  }

  // Giữ thao tác kéo theo nơi bắt đầu (như TradingView): nhấn ở trục giá rồi kéo thì vẫn là thu/phóng trục giá cho tới khi thả,
  // dù con trỏ / ngón tay đi vào vùng nến, sang khung khác hay ra ngoài biểu đồ; tương tự trục thời gian và kéo vùng nến / hình vẽ.
  // KLineChart 10.0.3 tìm lại phần tử dưới con trỏ ở mỗi lần di chuyển nên dừng ngay khi con trỏ rời chỗ bắt đầu.
  // Ở đây khóa phần tử lúc nhấn (thanh chia khung để thư viện tự xử lý). Dùng phần nội bộ của thư viện — không có thì giữ nguyên.
  const DRAG_LOCK = { main: 1, xAxis: 1, yAxis: 1 };
  function patchDragCapture(chart) {
    const ev = chart && chart._chartEvent;
    const names = ['mouseDownEvent', 'touchStartEvent', 'pressedMouseMoveEvent', 'touchMoveEvent', 'mouseUpEvent', 'touchEndEvent', '_findWidgetByEvent'];
    if (!ev || ev.__vstDrag || names.some((n) => typeof ev[n] !== 'function')) return false;
    const find = ev._findWidgetByEvent;
    let down = null;
    const pick = (hit) => (hit && hit.widget && hit.pane && DRAG_LOCK[hit.widget.getName()] ? { pane: hit.pane, widget: hit.widget } : null);
    const locked = (fn, end) => function (e) {
      if (!down) return fn.apply(this, arguments);
      const hit = down;
      if (end) down = null;
      this._findWidgetByEvent = () => hit;
      try { return fn.apply(this, arguments); } finally { delete this._findWidgetByEvent; }
    };
    const mDown = ev.mouseDownEvent, tStart = ev.touchStartEvent;
    ev.mouseDownEvent = function (e) {
      down = pick(find.call(this, e));
      return mDown.apply(this, arguments);
    };
    ev.touchStartEvent = function (e) {
      down = pick(find.call(this, e));
      return tStart.apply(this, arguments);
    };
    ev.pressedMouseMoveEvent = locked(ev.pressedMouseMoveEvent);
    ev.touchMoveEvent = locked(ev.touchMoveEvent);
    ev.mouseUpEvent = locked(ev.mouseUpEvent, true);
    ev.touchEndEvent = locked(ev.touchEndEvent, true);
    ev.__vstDrag = true;
    return true;
  }

  // Theo dõi đáy danh sách tên chỉ báo của khung giá: bọc hàm vẽ của KLineChart 10.0.3 (phần nội bộ, đổi phiên bản phải kiểm lại)
  // để biết dòng tên cuối cùng kết thúc ở đâu → onBottom(y) (px tính từ đỉnh khung giá). Trả false nếu không tìm được.
  function patchLegendBottom(chart, onBottom) {
    let view = null;
    try {
      const pane = chart && chart.getDrawPaneById && chart.getDrawPaneById(CANDLE_PANE);
      const w = pane && pane.getMainWidget && pane.getMainWidget();
      view = w && w._tooltipView;
    } catch (e) { view = null; }
    if (!view || typeof view.drawIndicatorTooltip !== 'function' || view.__vstLegend) return false;
    const orig = view.drawIndicatorTooltip;
    view.drawIndicatorTooltip = function () {
      const y = orig.apply(this, arguments);
      if (isFinite(y)) onBottom(y);
      return y;
    };
    view.__vstLegend = true;
    return true;
  }

  // Dấu thưa của chỉ báo (plot type 'dot'): mark 'up' = tam giác chỉ lên trên giá trị, 'down' = tam giác chỉ xuống dưới, khác = chấm tròn.
  function drawDots(s, p) {
    const ind = p.indicator, ctx = p.ctx, res = ind.result || [];
    const vr = p.chart.getVisibleRange(), from = Math.max(0, vr.from - 1), to = Math.min(res.length - 1, vr.to);
    const bs = p.chart.getBarSpace(), w = typeof bs === 'number' ? bs : (bs && bs.bar) || 6;
    const r = Math.max(2.5, Math.min(5, w * 0.4));
    ctx.save();
    s.plots.forEach(function (pl) {
      if (pl.type !== 'dot') return;
      ctx.fillStyle = plotColor(ind, pl);
      for (let i = from; i <= to; i++) {
        const v = res[i] && res[i][pl.key];
        if (v == null) continue;
        const x = p.xAxis.convertToPixel(i), y = p.yAxis.convertToPixel(v);
        ctx.beginPath();
        if (pl.mark === 'up') { const yy = y - r - 3; ctx.moveTo(x, yy - r); ctx.lineTo(x + r, yy + r * 0.7); ctx.lineTo(x - r, yy + r * 0.7); }
        else if (pl.mark === 'down') { const yy = y + r + 3; ctx.moveTo(x, yy + r); ctx.lineTo(x + r, yy - r * 0.7); ctx.lineTo(x - r, yy - r * 0.7); }
        else ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.closePath();
        ctx.fill();
      }
    });
    ctx.restore();
  }

  // Vẽ thêm: vùng giữa hai mức, mức kẻ ngang, vùng tô giữa hai đường, hồ sơ khối lượng. Trả true = không vẽ đường mặc định.
  function drawExtras(s, p) {
    const ind = p.indicator, ctx = p.ctx, W = p.bounding.width;
    const Y = (v) => p.yAxis.convertToPixel(v);
    if (s.custom === 'vp') { drawVolumeProfile(p, paramsOf(s, ind.calcParams), plotColor); return true; }
    if (s.custom === 'tpo') { drawTpo(p, paramsOf(s, ind.calcParams)); return true; }
    if (s.custom === 'svp') { drawSessionProfile(p, paramsOf(s, ind.calcParams)); return true; }
    if (s.custom === 'ribbon') { drawRibbon(p, paramsOf(s, ind.calcParams)); return true; }
    if (s.custom === 'vap') { if (ind.visible) drawVisibleAvg(p, paramsOf(s, ind.calcParams), plotColor(ind, s.plots[0])); return true; }
    if (s.custom === 'bubble') drawBubbles(p);
    if (s.shapes && ind.visible) drawShapes(s, p);
    if (ind.visible && s.plots.some((pl) => pl.type === 'dot')) drawDots(s, p);
    if (s.band && ind.paneId !== CANDLE_PANE) { // chỉ báo đã chuyển lên khung giá: không tô vùng (che nến), chỉ kẻ mức
      const y1 = Y(s.band[1]), y0 = Y(s.band[0]);
      ctx.fillStyle = C.rsiBand || alpha(plotColor(ind, s.plots[0]), '14');
      ctx.fillRect(0, Math.min(y0, y1), W, Math.abs(y0 - y1));
    }
    if (s.levels) {
      ctx.save();
      ctx.strokeStyle = C.dim;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      s.levels.forEach(function (v) {
        const y = Math.round(Y(v)) + 0.5;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      });
      ctx.restore();
    }
    if (s.fills && ind.visible) {
      const res = ind.result || [];
      const vr = p.chart.getVisibleRange();
      const from = Math.max(0, vr.from - 1), to = Math.min(res.length - 1, vr.to);
      const X = (i) => p.xAxis.convertToPixel(i);
      s.fills.forEach(function (f) {
        const pa = s.plots.find((x) => x.key === f.a);
        const up = alpha(pa ? plotColor(ind, pa) : f.color, '1c'), dn = alpha(f.down || (pa ? plotColor(ind, pa) : f.color), '1c');
        for (let i = from; i < to; i++) {
          const d0 = res[i], d1 = res[i + 1];
          if (!d0 || !d1 || d0[f.a] == null || d0[f.b] == null || d1[f.a] == null || d1[f.b] == null) continue;
          const x0 = X(i), x1 = X(i + 1);
          ctx.fillStyle = d0[f.a] >= d0[f.b] ? up : dn;
          ctx.beginPath();
          ctx.moveTo(x0, Y(d0[f.a])); ctx.lineTo(x1, Y(d1[f.a])); ctx.lineTo(x1, Y(d1[f.b])); ctx.lineTo(x0, Y(d0[f.b]));
          ctx.closePath();
          ctx.fill();
        }
      });
    }
    return false;
  }

  // Hình vẽ thêm của Siêu chỉ báo (js/chart-super.js): vùng (order block, cung cầu, Darvas…), đường mức, đoạn BOS / CHoCH, nhãn Mua / Bán.
  function drawShapes(s, p) {
    const list = p.chart.getDataList();
    const sh = S.shapes(s.id, list, paramsOf(s, p.indicator.calcParams));
    if (!sh) return;
    const ctx = p.ctx, W = p.bounding.width, X = (i) => p.xAxis.convertToPixel(i), Y = (v) => p.yAxis.convertToPixel(v);
    const vr = p.chart.getVisibleRange(), lo = vr.realFrom - 1, hi = vr.realTo + 1, last = list.length - 1;
    const bar = p.chart.getBarSpace().bar;
    const col = (side) => (side > 0 ? C.up : side < 0 ? C.down : C.accent);
    const seen = (a, b) => b >= lo && a <= hi;
    ctx.save();
    (sh.boxes || []).forEach(function (b) {
      const to = b.to == null ? last : b.to;
      if (!seen(b.from, b.to == null ? Infinity : to)) return;
      const x0 = X(b.from) - bar / 2, x1 = b.to == null ? W : X(to) + bar / 2;
      const y0 = Y(b.top), y1 = Y(b.bot), c = col(b.side);
      ctx.fillStyle = alpha(c, b.light ? '14' : '26');
      ctx.fillRect(x0, Math.min(y0, y1), x1 - x0, Math.abs(y1 - y0));
      ctx.strokeStyle = alpha(c, b.light ? '66' : 'aa'); ctx.lineWidth = 1;
      ctx.setLineDash(b.dash ? [4, 3] : []);
      ctx.strokeRect(x0 + 0.5, Math.min(y0, y1) + 0.5, x1 - x0 - 1, Math.max(1, Math.abs(y1 - y0) - 1));
      ctx.setLineDash([]);
      if (b.text && x1 - x0 > 30 && Math.abs(y1 - y0) > 8) smallLabel(ctx, Math.max(x0, 0) + 3, Math.min(y0, y1) + 7, b.text, c);
    });
    (sh.lines || []).forEach(function (l) {
      const to = l.to == null ? last : l.to;
      if (!seen(l.from, l.to == null ? Infinity : to)) return;
      levelLine(ctx, X(l.from), l.to == null ? W : X(to), Y(l.price), col(l.side), 1, l.dash);
      if (l.text) smallLabel(ctx, (l.to == null ? W : X(to)) - 2, Y(l.price) - 7, l.text, col(l.side), 'right');
    });
    (sh.segs || []).forEach(function (g) {
      if (!seen(g.i0, g.i1)) return;
      const x0 = X(g.i0), x1 = X(g.i1), y0 = Y(g.p0), y1 = Y(g.p1), c = col(g.side);
      ctx.strokeStyle = c; ctx.lineWidth = 1; ctx.setLineDash(g.dash ? [4, 3] : []);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.setLineDash([]);
      if (g.text) smallLabel(ctx, (x0 + x1) / 2, (y0 + y1) / 2 + (g.side > 0 ? -7 : 7), g.text, c, 'center');
    });
    ctx.font = '600 10px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    (sh.labels || []).forEach(function (m) {
      if (m.i < lo || m.i > hi) return;
      const x = X(m.i), below = m.pos === 'below', c = col(m.side);
      const y = Y(m.price) + (below ? 6 : -6);
      const w = Math.max(16, ctx.measureText(m.text).width + 8), h = 15, top = below ? y + 5 : y - 5 - h;
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x - 4, below ? y + 5 : y - 5); ctx.lineTo(x + 4, below ? y + 5 : y - 5); ctx.closePath(); ctx.fill();
      ctx.fillRect(x - w / 2, top, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(m.text, x, top + h / 2 + 0.5);
    });
    ctx.restore();
  }

  // Volume profile: khối lượng theo vùng giá của các nến đang nhìn thấy, cột ngang sát mép phải (tăng / giảm xếp chồng).
  function drawVolumeProfile(p, params) {
    const list = p.chart.getDataList();
    const range = p.chart.getVisibleRange();
    const from = Math.max(0, range.realFrom), to = Math.min(list.length, range.realTo);
    if (to - from < 2) return;
    let lo = Infinity, hi = -Infinity;
    for (let i = from; i < to; i++) { lo = Math.min(lo, list[i].low); hi = Math.max(hi, list[i].high); }
    const n = params.rows;
    const step = (hi - lo) / n;
    if (!(step > 0)) return;
    const up = new Array(n).fill(0), down = new Array(n).fill(0);
    for (let i = from; i < to; i++) {
      const b = list[i];
      const k = Math.min(n - 1, Math.floor(((b.high + b.low + b.close) / 3 - lo) / step));
      if (b.close >= b.open) up[k] += b.volume || 0; else down[k] += b.volume || 0;
    }
    const max = Math.max.apply(null, up.map((v, k) => v + down[k]));
    if (!(max > 0)) return;
    let poc = 0;
    up.forEach((v, k) => { if (v + down[k] > up[poc] + down[poc]) poc = k; });
    const ctx = p.ctx;
    const W = p.bounding.width, maxW = W * params.width / 100;
    for (let k = 0; k < n; k++) {
      const y1 = p.yAxis.convertToPixel(lo + (k + 1) * step), y0 = p.yAxis.convertToPixel(lo + k * step);
      const h = Math.max(1, Math.abs(y0 - y1) - 1);
      const wu = (up[k] / max) * maxW, wd = (down[k] / max) * maxW;
      ctx.fillStyle = alpha(C.up, k === poc ? 'aa' : '66');
      ctx.fillRect(W - wu - wd, Math.min(y0, y1), wu, h);
      ctx.fillStyle = alpha(C.down, k === poc ? 'aa' : '66');
      ctx.fillRect(W - wd, Math.min(y0, y1), wd, h);
    }
  }


  // ---------- Siêu chỉ báo: vẽ trên canvas (phần tính ở js/chart-studies.js) ----------

  const FONT = '"Be Vietnam Pro", system-ui, sans-serif';
  const FIB_COLORS = ['#787b86', '#f23645', '#ff9800', '#4caf50', '#089981', '#00bcd4', '#787b86'];
  const RIBBON_FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

  // Trộn 2 màu hex (t = 0 → a, 1 → b).
  function mixHex(a, b, t) {
    if (!HEX.test(a) || !HEX.test(b)) return a;
    const p = (h, k) => parseInt(h.slice(1 + 2 * k, 3 + 2 * k), 16);
    let out = '#';
    for (let k = 0; k < 3; k++) out += Math.round(p(a, k) + (p(b, k) - p(a, k)) * t).toString(16).padStart(2, '0');
    return out;
  }

  // Màu chữ TPO theo thứ tự khung con: xanh ngọc → xanh dương → tím → hồng (như bảng màu TradingView).
  function tpoColor(k, n) {
    const t = n > 1 ? k / (n - 1) : 0;
    return 'hsl(' + Math.round(175 + 150 * t) + ', 75%, 58%)';
  }

  // Cột dữ liệu của danh sách nến, giữ lại cho tới khi nến đổi (mỗi lần vẽ không phải dựng lại).
  const COLS = { list: null, n: 0, last: null, c: null };
  function colsOf(list) {
    const last = list.length ? list[list.length - 1] : null;
    const sig = last ? last.timestamp + ':' + last.close + ':' + last.high + ':' + last.low + ':' + last.volume : '';
    if (COLS.list !== list || COLS.n !== list.length || COLS.last !== sig) {
      COLS.list = list; COLS.n = list.length; COLS.last = sig; COLS.c = S.columns(list);
    }
    return COLS.c;
  }

  // Kết quả tính theo vùng đang nhìn, nhớ theo chỉ báo; tính lại khi nến, vùng nhìn hoặc tham số đổi.
  function memoOn(ind, key, fn) {
    const m = ind.__vstMemo || (ind.__vstMemo = {});
    if (m.key !== key) { m.key = key; m.val = fn(); }
    return m.val;
  }

  function visibleIdx(p) {
    const list = p.chart.getDataList();
    const vr = p.chart.getVisibleRange();
    return { list: list, from: Math.max(0, vr.realFrom), to: Math.min(list.length, vr.realTo) - 1 };
  }

  function levelLine(ctx, x0, x1, y, color, width, dash) {
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = width || 1;
    ctx.setLineDash(dash ? [4, 3] : []);
    ctx.beginPath(); ctx.moveTo(x0, Math.round(y) + 0.5); ctx.lineTo(x1, Math.round(y) + 0.5); ctx.stroke();
    ctx.restore();
  }

  // Giá trung bình vùng đang xem (như "Visible Average Price" của TradingView): trung bình nguồn giá của các nến đang hiện,
  // kẻ ngang hết vùng nến, nhãn giá ở mép phải; tính lại mỗi lần vẽ (cuộn / phóng là đổi).
  function drawVisibleAvg(p, params, color) {
    const v = visibleIdx(p);
    if (v.to - v.from < 0) return;
    const src = params.src || 'close';
    let sum = 0, n = 0;
    for (let i = v.from; i <= v.to; i++) {
      const b = v.list[i];
      if (!b) continue;
      const x = src === 'open' ? b.open : src === 'high' ? b.high : src === 'low' ? b.low : src === 'hl2' ? (b.high + b.low) / 2
        : src === 'hlc3' ? (b.high + b.low + b.close) / 3 : src === 'ohlc4' ? (b.open + b.high + b.low + b.close) / 4 : b.close;
      sum += x; n++;
    }
    if (!n) return;
    const avg = sum / n, y = p.yAxis.convertToPixel(avg), W = p.bounding.width, ctx = p.ctx;
    levelLine(ctx, 0, W, y, color, 1.5, false);
    const t = 'TB ' + fmtPrice(avg, p.indicator.precision != null ? p.indicator.precision : 2);
    ctx.save();
    ctx.font = '600 11px ' + FONT;
    const tw = ctx.measureText(t).width + 8;
    ctx.fillStyle = color; ctx.fillRect(W - tw - 2, y - 8, tw, 16);
    ctx.fillStyle = '#ffffff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillText(t, W - tw + 2, y);
    ctx.restore();
  }

  function smallLabel(ctx, x, y, text, color, align) {
    ctx.save();
    ctx.font = '600 10px ' + FONT;
    ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  // TPO: mỗi phiên một khối chữ A, B, C… xếp từ mép trái phiên; trong vùng giá trị đậm, ngoài nhạt; POC, VAH, VAL kẻ ngang.
  function drawTpo(p, params) {
    const v = visibleIdx(p);
    if (v.to - v.from < 1) return;
    const c = colsOf(v.list);
    const sessions = memoOn(p.indicator, 'tpo|' + COLS.last + '|' + v.from + '|' + v.to + '|' + JSON.stringify(params),
      () => S.tpoSessions(c, params, v.from, v.to));
    const ind = p.indicator, s = S.get('tpo');
    const ctx = p.ctx, X = (i) => p.xAxis.convertToPixel(i), Y = (x) => p.yAxis.convertToPixel(x);
    const bar = p.chart.getBarSpace().bar;
    const colVa = plotColor(ind, s.plots[0]), colPoc = plotColor(ind, s.plots[1]), colVal = plotColor(ind, s.plots[2]);
    sessions.forEach(function (ss) {
      const pr = ss.prof;
      const x0 = X(ss.from) - bar / 2, x1 = X(ss.to) + bar / 2, sw = x1 - x0;
      if (sw < 4) return;
      const cw = Math.max(1.5, Math.min(16, sw / Math.max(1, pr.brackets)));
      const rowH = Math.abs(Y(pr.lo) - Y(pr.lo + pr.step));
      const size = Math.floor(Math.min(cw, rowH) * 0.92);
      const letters = params.letters !== 'off' && size >= 7;
      if (letters) { ctx.font = '600 ' + size + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; }
      for (let r = 0; r < pr.rows; r++) {
        const row = pr.cells[r];
        if (!row.length) continue;
        const yTop = Math.min(Y(pr.lo + (r + 1) * pr.step), Y(pr.lo + r * pr.step));
        const inVa = r >= pr.vaLo && r <= pr.vaHi;
        if (r === pr.poc) { ctx.fillStyle = alpha(colPoc, '33'); ctx.fillRect(x0, yTop, Math.min(sw, row.length * cw), rowH); }
        ctx.globalAlpha = inVa ? 0.95 : 0.4;
        for (let k = 0; k < row.length; k++) {
          const x = x0 + k * cw;
          if (x > x1) break;
          ctx.fillStyle = tpoColor(row[k], pr.brackets);
          if (letters) ctx.fillText(S.tpoLetter(row[k]), x + cw / 2, yTop + rowH / 2);
          else ctx.fillRect(x, yTop + (rowH > 3 ? 0.5 : 0), Math.max(1, cw - (cw > 3 ? 1 : 0)), Math.max(1, rowH - (rowH > 3 ? 1 : 0)));
        }
        ctx.globalAlpha = 1;
      }
      levelLine(ctx, x0, x1, Y(pr.pocPrice), colPoc, 1.5);
      levelLine(ctx, x0, x1, Y(pr.vah), colVa, 1, true);
      levelLine(ctx, x0, x1, Y(pr.val), colVal, 1, true);
      if (sw > 70) {
        smallLabel(ctx, x1 - 2, Y(pr.vah) - 7, 'VAH', colVa, 'right');
        smallLabel(ctx, x1 - 2, Y(pr.pocPrice) - 7, 'POC', colPoc, 'right');
        smallLabel(ctx, x1 - 2, Y(pr.val) + 7, 'VAL', colVal, 'right');
      }
    });
  }

  // Hồ sơ khối lượng theo phiên: cột ngang mua / bán từ mép trái mỗi phiên, vùng giá trị đậm, POC + VAH / VAL.
  function drawSessionProfile(p, params) {
    const v = visibleIdx(p);
    if (v.to - v.from < 1) return;
    const c = colsOf(v.list);
    const sessions = memoOn(p.indicator, 'svp|' + COLS.last + '|' + v.from + '|' + v.to + '|' + JSON.stringify(params),
      () => S.profileSessions(c, params, v.from, v.to));
    const ind = p.indicator, s = S.get('svp');
    const ctx = p.ctx, X = (i) => p.xAxis.convertToPixel(i), Y = (x) => p.yAxis.convertToPixel(x);
    const bar = p.chart.getBarSpace().bar;
    const colVa = plotColor(ind, s.plots[0]), colPoc = plotColor(ind, s.plots[1]), colVal = plotColor(ind, s.plots[2]);
    sessions.forEach(function (ss) {
      const pr = ss.prof;
      const x0 = X(ss.from) - bar / 2, x1 = X(ss.to) + bar / 2, sw = x1 - x0;
      if (sw < 4) return;
      const maxW = sw * params.width / 100;
      const max = Math.max.apply(null, pr.tot);
      if (!(max > 0)) return;
      for (let r = 0; r < pr.rows; r++) {
        const y0 = Y(pr.lo + r * pr.step), y1 = Y(pr.lo + (r + 1) * pr.step);
        const h = Math.max(1, Math.abs(y0 - y1) - 1), top = Math.min(y0, y1);
        const a = r >= pr.vaLo && r <= pr.vaHi ? 'aa' : '44';
        const wu = (pr.up[r] / max) * maxW, wd = (pr.down[r] / max) * maxW;
        ctx.fillStyle = alpha(C.up, a); ctx.fillRect(x0, top, wu, h);
        ctx.fillStyle = alpha(C.down, a); ctx.fillRect(x0 + wu, top, wd, h);
      }
      levelLine(ctx, x0, x1, Y(pr.pocPrice), colPoc, 1.5);
      levelLine(ctx, x0, x1, Y(pr.vah), colVa, 1, true);
      levelLine(ctx, x0, x1, Y(pr.val), colVal, 1, true);
      if (sw > 70) {
        smallLabel(ctx, x1 - 2, Y(pr.vah) - 7, 'VAH', colVa, 'right');
        smallLabel(ctx, x1 - 2, Y(pr.pocPrice) - 7, 'POC', colPoc, 'right');
        smallLabel(ctx, x1 - 2, Y(pr.val) + 7, 'VAL', colVal, 'right');
      }
    });
  }

  // Dải băng MA: các đường trung bình chuyển màu từ "Nhanh" sang "Chậm", tô nhạt giữa 2 đường kề nhau;
  // Fibonacci tự động từ 2 điểm xoay ZigZag cuối (đường nối nét đứt + các mức kéo tới mép phải).
  function drawRibbon(p, params) {
    const ind = p.indicator, s = S.get('ribbon');
    const res = ind.result || [];
    const v = visibleIdx(p);
    const from = Math.max(0, v.from - 1), to = Math.min(res.length - 1, v.to + 1);
    if (to - from < 1) return;
    const L = S.ribbonLengths(params);
    const keys = L.map((_, k) => (k === 0 ? 'f' : k === L.length - 1 ? 's' : 'e' + k));
    const ca = plotColor(ind, s.plots[0]), cb = plotColor(ind, s.plots[1]);
    const cols = keys.map((_, k) => mixHex(ca, cb, k / (keys.length - 1)));
    const ctx = p.ctx, X = (i) => p.xAxis.convertToPixel(i), Y = (x) => p.yAxis.convertToPixel(x);
    for (let k = 0; k < keys.length - 1; k++) {
      const a = keys[k], b = keys[k + 1];
      const idx = [];
      for (let i = from; i <= to; i++) if (res[i] && res[i][a] != null && res[i][b] != null) idx.push(i);
      if (idx.length < 2) continue;
      ctx.beginPath();
      idx.forEach((i, j) => { const x = X(i), y = Y(res[i][a]); if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      for (let j = idx.length - 1; j >= 0; j--) ctx.lineTo(X(idx[j]), Y(res[idx[j]][b]));
      ctx.closePath();
      ctx.fillStyle = alpha(cols[k], '22');
      ctx.fill();
    }
    keys.forEach((key, k) => {
      ctx.beginPath();
      let started = false;
      for (let i = from; i <= to; i++) {
        const d = res[i];
        if (!d || d[key] == null) { started = false; continue; }
        const x = X(i), y = Y(d[key]);
        if (started) ctx.lineTo(x, y); else { ctx.moveTo(x, y); started = true; }
      }
      ctx.strokeStyle = cols[k]; ctx.lineWidth = k === 0 || k === keys.length - 1 ? 1.5 : 1;
      ctx.stroke();
    });
    if (params.fib !== 'on') return;
    // Hai điểm xoay cuối (điểm sau là cực trị của nhịp đang chạy).
    const piv = [];
    for (let i = res.length - 1; i >= 0 && piv.length < 2; i--) if (res[i] && res[i].piv != null) piv.unshift({ i: i, v: res[i].piv });
    if (piv.length < 2) return;
    const A = piv[0], B = piv[1], W = p.bounding.width;
    const xa = X(A.i), xb = X(B.i);
    ctx.save();
    ctx.setLineDash([5, 4]); ctx.strokeStyle = alpha(C.dim, 'cc'); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(xa, Y(A.v)); ctx.lineTo(xb, Y(B.v)); ctx.stroke();
    ctx.restore();
    const d = p.chart.getSymbol && p.chart.getSymbol() && p.chart.getSymbol().pricePrecision != null ? p.chart.getSymbol().pricePrecision : 2;
    const price = (lv) => B.v + (A.v - B.v) * lv; // 0 tại điểm cuối, 1 tại điểm đầu (thoái lui của nhịp cuối)
    for (let k = 0; k < RIBBON_FIB.length - 1; k++) {
      const y0 = Y(price(RIBBON_FIB[k])), y1 = Y(price(RIBBON_FIB[k + 1]));
      ctx.fillStyle = alpha(FIB_COLORS[(k + 1) % FIB_COLORS.length], '12');
      ctx.fillRect(xa, Math.min(y0, y1), W - xa, Math.abs(y1 - y0));
    }
    RIBBON_FIB.forEach((lv, k) => {
      const y = Y(price(lv)), col = FIB_COLORS[k % FIB_COLORS.length];
      levelLine(ctx, xa, W, y, col, 1);
      smallLabel(ctx, xa + 3, y - 7, String(lv).replace('.', ',') + ' (' + fmtPrice(price(lv), d) + ')', col);
    });
  }

  // Bong bóng: mỗi nhịp trên / dưới mức 50 là một hình elip tô chuyển sắc, đậm hơn khi khối lượng nhịp đó lớn.
  function drawBubbles(p) {
    const ind = p.indicator, res = ind.result || [];
    const list = p.chart.getDataList();
    const v = visibleIdx(p);
    const cyc = memoOn(ind, 'bub|' + COLS.last + '|' + res.length + '|' + (res.length ? res[res.length - 1].v : ''), () =>
      S.bubbles(res.map((d) => (d && d.v != null ? d.v : null)), list.map((b) => b.volume || 0), 50));
    const ctx = p.ctx, X = (i) => p.xAxis.convertToPixel(i), Y = (x) => p.yAxis.convertToPixel(x);
    const bar = p.chart.getBarSpace().bar, ym = Y(50);
    cyc.forEach(function (b) {
      if (b.to < v.from - 1 || b.from > v.to + 1) return;
      const x0 = X(b.from) - bar / 2, x1 = X(b.to) + bar / 2;
      const rx = (x1 - x0) / 2, ry = Math.abs(Y(b.peak) - ym);
      if (rx < 1 || ry < 1) return;
      const cx = x0 + rx;
      const col = b.side > 0 ? '#00e5c0' : '#d500f9';
      const g = ctx.createRadialGradient(cx, ym - b.side * ry * 0.35, Math.min(rx, ry) * 0.1, cx, ym, Math.max(rx, ry));
      g.addColorStop(0, alpha(col, '99'));
      g.addColorStop(0.7, alpha(col, '33'));
      g.addColorStop(1, alpha(col, '08'));
      ctx.save();
      ctx.globalAlpha = Math.min(1, 0.35 + 0.3 * b.weight);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(cx, ym, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = alpha(col, '55'); ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();
    });
  }

  // Vốn và % rủi ro cho công cụ Vị thế mua / bán (khối lượng, tiền lời / lỗ), lưu 'vst.pos.v1' = { vn: đồng, usd: đô la, risk: % }.
  // Cổ phiếu VN: giá theo nghìn đồng, lô 100; mã Mỹ: lô 1; Forex, vàng, coin: được lẻ.
  const POS_KEY = 'vst.pos.v1';
  function posPrefs() {
    const o = readJson(POS_KEY, null) || {};
    return { vn: o.vn > 0 ? +o.vn : 100000000, usd: o.usd > 0 ? +o.usd : 10000, risk: o.risk > 0 && o.risk <= 100 ? +o.risk : 1 };
  }
  function posAccount(sym) {
    const P = posPrefs(), A = window.VST && VST.assets, w = A && A.world ? A.world(sym) : null;
    if (!w) return { capital: P.vn, riskPct: P.risk, unit: 1000, lot: /^VN30F/.test(sym || '') ? 1 : 100, cur: 'đ' };
    return { capital: P.usd, riskPct: P.risk, unit: 1, lot: w.src === 'us' ? 1 : 0, cur: '$' };
  }

  // Khoảng cách từ điểm tới đường gấp khúc (pixel). Hàm thuần.
  function distToPolyline(pt, coords) {
    let best = Infinity;
    for (let i = 0; i < (coords ? coords.length : 0); i++) {
      const a = coords[i], b = coords[i + 1] || a;
      if (!a || !Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
      const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / L)) : 0;
      best = Math.min(best, Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy)));
    }
    return best;
  }
  // Vùng chạm của đường trong hình vẽ: thư viện chỉ nhận trong 2 px, ngón tay không trúng (anh Việt 27/12: chạm đúp VWAP neo lại mở
  // cài đặt cả biểu đồ). Như TradingView: chuột 5 px, cảm ứng 12 px quanh đường (hình nào dùng đường 'line' cũng được).
  let TOUCH_PTR = false;
  const HIT_TOL = () => (TOUCH_PTR ? 12 : 5);
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('pointerdown', (e) => { TOUCH_PTR = e.pointerType !== 'mouse'; }, true);
  function widenLineHit() {
    const L = KC.getFigureClass && KC.getFigureClass('line');
    if (!L || !L.prototype || L.prototype.__vstWide) return;
    const orig = L.prototype.checkEventOnImp;
    L.prototype.checkEventOnImp = function (c, attrs, styles) {
      if (orig && orig.call(this, c, attrs, styles)) return true;
      return !!(c && attrs && attrs.coordinates && distToPolyline(c, attrs.coordinates) <= HIT_TOL());
    };
    L.prototype.__vstWide = true;
  }

  function registerAll() {
    widenLineHit();
    KC.registerLocale('vi-VN', {
      time: 'Thời gian: ', open: 'Mở: ', high: 'Cao: ', low: 'Thấp: ', close: 'Đóng: ',
      volume: 'KL: ', turnover: 'GTGD: ', change: 'Thay đổi: ',
      second: 'giây', minute: 'phút', hour: 'giờ', day: 'ngày', week: 'tuần', month: 'tháng', year: 'năm',
    });
    S.LIST.forEach(function (s) {
      KC.registerIndicator({
        name: 'VSTS_' + s.id, shortName: s.short,
        series: s.series === 'volume' ? 'volume' : s.overlay ? 'price' : 'normal',
        precision: 2, calcParams: s.params.map((x) => x.def),
        minValue: s.min != null ? s.min : null, maxValue: s.max != null ? s.max : null,
        shouldFormatBigNumber: !!BIG[s.id],
        figures: s.plots.map((pl) => figureOf(s, pl)),
        // Đường tắt bằng tham số cùng tên = 0 (vd. MA của KL / RSI) thì không ghi "MA: n/a" ở chú thích.
        regenerateFigures: (cp) => s.plots.map((pl) => {
          const f = figureOf(s, pl);
          const k = s.params.findIndex((x) => x.key === pl.key);
          if (k >= 0 && +cp[k] === 0) delete f.title;
          return f;
        }),
        calc: (list, ind) => {
          // Chỉ báo trên chỉ báo: extendData.on = { id, params, key } của chỉ báo nguồn → tính nguồn rồi dùng đường `key` thay cho giá.
          const on = ind.extendData && ind.extendData.on, mtf = ind.extendData && ind.extendData.mtf;
          // Khung thời gian riêng (MTF): gộp nến theo khung lớn, tính, rồi trải về từng nến (không nhìn trước).
          const g = mtf && S.mtfGroup ? S.mtfGroup(list, mtf) : null, src = g ? g.bars : list;
          const xmap = s.ext && ind.extendData && ind.extendData.xmap, xday = ind.extendData && ind.extendData.xday;
          const xk = (t) => (xday ? new Date(t + 7 * 3600000).toISOString().slice(0, 10) : t);
          const ext = on ? S.compute(on.id, src, on.params).map((r) => (r[on.key] == null ? null : r[on.key]))
            : xmap ? src.map((b) => (xmap[xk(b.timestamp)] != null ? xmap[xk(b.timestamp)] : null)) : null;
          const res = S.compute(s.id, src, paramsOf(s, ind.calcParams), ext);
          return g ? S.mtfSpread(res, g, list.length) : res;
        },
        draw: (p) => drawExtras(s, p),
        createTooltipDataSource: (p) => {
          const o = { name: (p.indicator.extendData && p.indicator.extendData.label) || p.indicator.shortName, calcParamsText: '', features: p.chart && p.chart.__vstNoBtns ? [] : featuresOf(p.indicator) };
          if (p.chart && p.chart.__vstNoVals) o.legends = []; // Cài đặt › Dòng trạng thái › bỏ "Giá trị chỉ báo"
          return o;
        },
      });
    });
    // Đường ngang / tia ngang: nhãn giá luôn hiện trên trục giá, cùng màu đường (như TradingView), không chỉ khi đang chọn.
    // Giữ nguyên cách vẽ / kéo của mẫu có sẵn trong KLineChart, chỉ thêm createYAxisFigures.
    ['horizontalStraightLine', 'horizontalRayLine'].forEach((name) => {
      const Cls = KC.getOverlayClass && KC.getOverlayClass(name);
      let t = null;
      try { t = Cls ? new Cls() : null; } catch (e) { t = null; }
      if (!t || typeof t.createPointFigures !== 'function') return;
      KC.registerOverlay({
        name: name, totalStep: t.totalStep, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
        createPointFigures: t.createPointFigures, performEventPressedMove: t.performEventPressedMove, performEventMoveForDrawing: t.performEventMoveForDrawing,
        createYAxisFigures: (p) => {
          const pt = p.overlay.points[0], c = p.coordinates[0];
          if (!pt || !c || !Number.isFinite(pt.value) || !Number.isFinite(c.y)) return [];
          const ln = p.overlay.styles && p.overlay.styles.line;
          const col = ln && HEX.test(ln.color || '') ? ln.color : C.accent;
          const sym = p.chart.getSymbol && p.chart.getSymbol();
          const d = sym && Number.isFinite(sym.pricePrecision) ? sym.pricePrecision : 2;
          return [{ type: 'text', ignoreEvent: true, attrs: { x: 0, y: c.y, text: fmtPrice(pt.value, d), align: 'left', baseline: 'middle' },
            styles: { style: 'fill', color: '#ffffff', size: 11, family: 'Helvetica Neue', weight: 'normal', backgroundColor: col,
              paddingLeft: 4, paddingRight: 4, paddingTop: 3, paddingBottom: 3, borderRadius: 2, borderSize: 0, borderColor: 'transparent' } }];
        },
      });
    });
    // Ngắt phiên (như "Session breaks" của TradingView): đường dọc nét đứt mờ ở nến đầu mỗi ngày (theo múi giờ của ô) trong vùng đang xem.
    // Một hình khóa, không nhận chuột, không lưu; extendData = { off: độ lệch múi giờ (giây), color }.
    KC.registerOverlay({
      name: 'vstSessBreaks', totalStep: 1, lock: true, needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false,
      createPointFigures: (p) => {
        const list = p.chart.getDataList(), vr = p.chart.getVisibleRange(), e = p.overlay.extendData || {};
        if (!list.length || !vr) return [];
        const off = (e.off || 0) * 1000, day = (ts) => Math.floor((ts + off) / 86400000);
        const out = [];
        for (let i = Math.max(1, Math.floor(vr.from)); i < Math.min(list.length, Math.ceil(vr.to) + 1); i++) {
          if (day(list[i].timestamp) === day(list[i - 1].timestamp)) continue;
          const x = (p.xAxis.convertToPixel(i - 1) + p.xAxis.convertToPixel(i)) / 2;
          out.push({ type: 'line', ignoreEvent: true, attrs: { coordinates: [{ x: x, y: 0 }, { x: x, y: p.bounding.height }] },
            styles: { style: 'dashed', dashedValue: [3, 3], size: 1, color: e.color || '#888888' } });
        }
        return out;
      },
    });
    // Thang "Chỉ số hóa về 100" (như "Indexed to 100" của TradingView): như thang % của thư viện nhưng giá trị = giá / đóng cửa
    // nến đầu vùng xem × 100. Khoảng do createRange của trục giá tính (_rangeFn).
    if (typeof KC.registerYAxis === 'function') {
      KC.registerYAxis(LOG_AXIS);
      KC.registerYAxis({
        name: 'indexed',
        minSpan: () => 0.01,
        displayValueToText: (v) => fmtPrice(v, 2),
        valueToRealValue: (v, a) => (a.range.range === 0 ? a.range.realFrom : ((v - a.range.from) / a.range.range) * a.range.realRange + a.range.realFrom),
        realValueToValue: (v, a) => (a.range.realRange === 0 ? a.range.from : ((v - a.range.realFrom) / a.range.realRange) * a.range.range + a.range.from),
        createRange: (pr) => {
          const list = pr.chart.getDataList(), k = list[pr.chart.getVisibleRange().from], d = pr.defaultRange;
          if (!k || !k.close) return d;
          const rf = (d.from / k.close) * 100, rt = (d.to / k.close) * 100;
          return { from: d.from, to: d.to, range: d.range, realFrom: rf, realTo: rt, realRange: rt - rf, displayFrom: rf, displayTo: rt, displayRange: rt - rf };
        },
      });
    }
    // Đường dọc khóa theo thời gian (chuột phải trục thời gian › "Khóa đường dọc tại đây", như TradingView):
    // khóa, không nhận chuột, không lưu; extendData.color.
    KC.registerOverlay({
      name: 'vstVLock', totalStep: 1, lock: true, needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false,
      createPointFigures: (p) => {
        const c = p.coordinates[0], e = p.overlay.extendData || {};
        if (!c || !isFinite(c.x)) return [];
        return [{ type: 'line', ignoreEvent: true, attrs: { coordinates: [{ x: c.x, y: 0 }, { x: c.x, y: p.bounding.height }] },
          styles: { style: 'dashed', dashedValue: [6, 3], size: 1, color: e.color || '#888888' } }];
      },
    });
    // Đường giá tham chiếu (như "Đường giá đóng cửa ngày hôm trước" của TradingView): ngang tại giá đóng cửa của ngày liền trước
    // ngày của nến cuối, kèm nhãn trên trục giá. Chỉ dùng ở khung phút / giờ (_applyPrevClose).
    const prevCloseOf = (p) => {
      const list = p.chart.getDataList(), e = p.overlay.extendData || {};
      if (list.length < 2) return null;
      const off = (e.off || 0) * 1000, day = (ts) => Math.floor((ts + off) / 86400000);
      const d = day(list[list.length - 1].timestamp);
      for (let i = list.length - 2; i >= 0; i--) if (day(list[i].timestamp) < d) return list[i].close;
      return null;
    };
    KC.registerOverlay({
      name: 'vstPrevClose', totalStep: 1, lock: true, needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false,
      createPointFigures: (p) => {
        const v = prevCloseOf(p), e = p.overlay.extendData || {};
        if (!Number.isFinite(v)) return [];
        const y = p.yAxis.convertToPixel(v);
        return [{ type: 'line', ignoreEvent: true, attrs: { coordinates: [{ x: 0, y: y }, { x: p.bounding.width, y: y }] },
          styles: { style: 'dashed', dashedValue: [4, 3], size: 1, color: e.color || '#f0b90b' } }];
      },
      createYAxisFigures: (p) => {
        const v = prevCloseOf(p), e = p.overlay.extendData || {};
        if (!Number.isFinite(v)) return [];
        const sym = p.chart.getSymbol && p.chart.getSymbol();
        const d = sym && Number.isFinite(sym.pricePrecision) ? sym.pricePrecision : 2;
        return [{ type: 'text', ignoreEvent: true, attrs: { x: 0, y: p.yAxis.convertToPixel(v), text: fmtPrice(v, d), align: 'left', baseline: 'middle' },
          styles: { style: 'fill', color: '#111111', size: 11, family: 'Helvetica Neue', weight: 'normal', backgroundColor: e.color || '#f0b90b',
            paddingLeft: 4, paddingRight: 4, paddingTop: 3, paddingBottom: 3, borderRadius: 2, borderSize: 0, borderColor: 'transparent' } }];
      },
    });
    // Giá trần / sàn (cổ phiếu VN, khung ngày / phút / giờ): hai đường đứt tím (trần) và xanh lơ (sàn) như màu bảng giá, nhãn trên trục giá.
    const limitOf = (p) => { const e = p.overlay.extendData || {}; return limitBand(p.chart.getDataList(), e.ex, Date.now()); };
    const LIMIT_C = { ceil: '#c040e0', floor: '#1ec8e6' };
    KC.registerOverlay({
      name: 'vstLimits', totalStep: 1, lock: true, needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false,
      createPointFigures: (p) => {
        const b = limitOf(p);
        if (!b) return [];
        return ['ceil', 'floor'].map((k) => {
          const y = p.yAxis.convertToPixel(b[k]);
          return { type: 'line', ignoreEvent: true, attrs: { coordinates: [{ x: 0, y: y }, { x: p.bounding.width, y: y }] }, styles: { style: 'dashed', dashedValue: [6, 4], size: 1, color: LIMIT_C[k] } };
        });
      },
      createYAxisFigures: (p) => {
        const b = limitOf(p);
        if (!b) return [];
        return ['ceil', 'floor'].map((k) => ({ type: 'text', ignoreEvent: true,
          attrs: { x: 0, y: p.yAxis.convertToPixel(b[k]), text: fmtPrice(b[k], 2), align: 'left', baseline: 'middle' },
          styles: { style: 'fill', color: '#ffffff', size: 11, family: 'Helvetica Neue', weight: 'normal', backgroundColor: LIMIT_C[k],
            paddingLeft: 4, paddingRight: 4, paddingTop: 3, paddingBottom: 3, borderRadius: 2, borderSize: 0, borderColor: 'transparent' } }));
      },
    });
    // Kiểu biểu đồ "Đường cơ sở" (Baseline của TradingView): đường giá đóng cửa, phần trên mức cơ sở tô màu tăng, phần dưới tô màu giảm.
    // Mức cơ sở = giữa giá cao nhất và thấp nhất (đóng cửa) của vùng đang xem. Nến gốc được ẩn (kiểu vùng trong suốt) trong _styles().
    KC.registerIndicator({
      name: 'VST_BASELINE', shortName: '', series: 'price', precision: 2, calcParams: [], figures: [],
      calc: (list) => list.map(() => ({})),
      createTooltipDataSource: () => ({ name: '', calcParamsText: '', features: [], legends: [] }),
      draw: (p) => {
        const list = p.chart.getDataList(), vr = p.chart.getVisibleRange();
        if (!list.length || !vr) return true;
        const a = Math.max(0, Math.floor(vr.from) - 1), b = Math.min(list.length - 1, Math.ceil(vr.to) + 1);
        let hi = -Infinity, lo = Infinity;
        for (let i = Math.max(0, Math.floor(vr.from)); i <= Math.min(list.length - 1, Math.ceil(vr.to) - 1); i++) { hi = Math.max(hi, list[i].close); lo = Math.min(lo, list[i].close); }
        if (!Number.isFinite(hi)) return true;
        const by = p.yAxis.convertToPixel((hi + lo) / 2), W = p.bounding.width, ctx = p.ctx;
        const pts = [];
        for (let i = a; i <= b; i++) pts.push([p.xAxis.convertToPixel(i), p.yAxis.convertToPixel(list[i].close)]);
        if (pts.length < 2) return true;
        const side = (clipY0, clipY1, col) => {
          ctx.save();
          ctx.beginPath(); ctx.rect(0, clipY0, W, clipY1 - clipY0); ctx.clip();
          ctx.beginPath(); ctx.moveTo(pts[0][0], by);
          pts.forEach((q) => ctx.lineTo(q[0], q[1]));
          ctx.lineTo(pts[pts.length - 1][0], by); ctx.closePath();
          ctx.fillStyle = alpha(col, '30'); ctx.fill();
          ctx.beginPath(); pts.forEach((q, k) => (k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
          ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
          ctx.restore();
        };
        side(0, by, C.up || '#22c55e');
        side(by, p.bounding.height, C.down || '#ef4444');
        ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = alpha(C.dim || '#888888', 'aa'); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, by + 0.5); ctx.lineTo(W, by + 0.5); ctx.stroke(); ctx.restore();
        return true;
      },
    });
    // Các kiểu biểu đồ vẽ tay (như TradingView): cột (columns), đường bậc thang (step), đường có điểm (markers), cao-thấp (hilo).
    // Nến gốc được ẩn (kiểu vùng trong suốt); extendData.mode chọn cách vẽ.
    KC.registerIndicator({
      name: 'VST_CTYPE', shortName: '', series: 'price', precision: 2, calcParams: [], figures: [],
      calc: (list) => list.map(() => ({})),
      createTooltipDataSource: () => ({ name: '', calcParamsText: '', features: [], legends: [] }),
      draw: (p) => {
        const list = p.chart.getDataList(), vr = p.chart.getVisibleRange(), mode = p.indicator.extendData && p.indicator.extendData.mode;
        if (!list.length || !vr) return true;
        const a = Math.max(0, Math.floor(vr.from) - 1), b = Math.min(list.length - 1, Math.ceil(vr.to) + 1);
        const ctx = p.ctx, X = (i) => p.xAxis.convertToPixel(i), Y = (v) => p.yAxis.convertToPixel(v);
        const bs = p.chart.getBarSpace(), w = Math.max(1, (bs && bs.gapBar) || ((bs && bs.bar) || 6) * 0.7);
        const up = C.up || '#22c55e', down = C.down || '#ef4444', acc = C.accent || '#2962ff';
        const colOf = (i) => (i > 0 && list[i].close < list[i - 1].close ? down : up);
        if (mode === 'kagi') {
          // Đoạn dọc open → close, nối ngang sang nến sau; nét dày màu tăng (yang) / nét mảnh màu giảm (yin).
          for (let i = a; i <= b; i++) {
            const d = list[i], x = X(i), yc = Y(d.close);
            ctx.beginPath(); ctx.strokeStyle = d._yang ? up : down; ctx.lineWidth = d._yang ? 2.5 : 1.2;
            ctx.moveTo(x, Y(d.open)); ctx.lineTo(x, yc);
            if (i < list.length - 1) ctx.lineTo(X(i + 1), yc);
            ctx.stroke();
          }
        } else if (mode === 'pnf') {
          // Cột X (tăng) / O (giảm), mỗi hộp một ký hiệu tại mức hộp.
          for (let i = a; i <= b; i++) {
            const d = list[i], B = d._box, x = X(i);
            if (!(B > 0)) continue;
            const lo = Math.min(d.open, d.close), hi = Math.max(d.open, d.close);
            const hh = Math.max(1.5, Math.abs(Y(lo) - Y(lo + B)) * 0.42), hw = Math.max(1.5, Math.min(w / 2, hh));
            ctx.lineWidth = 1.3; ctx.strokeStyle = d._dir > 0 ? up : down;
            for (let lv = lo, k = 0; lv <= hi + B * 1e-6 && k < 400; lv += B, k++) {
              const y = Y(lv);
              ctx.beginPath();
              if (d._dir > 0) { ctx.moveTo(x - hw, y - hh); ctx.lineTo(x + hw, y + hh); ctx.moveTo(x + hw, y - hh); ctx.lineTo(x - hw, y + hh); }
              else ctx.ellipse(x, y, hw, hh, 0, 0, Math.PI * 2);
              ctx.stroke();
            }
          }
        } else if (mode === 'columns') {
          const base = p.bounding.height;
          for (let i = a; i <= b; i++) { const y = Y(list[i].close); ctx.fillStyle = alpha(colOf(i), 'bb'); ctx.fillRect(X(i) - w / 2, y, w, Math.max(1, base - y)); }
        } else if (mode === 'hilo') {
          for (let i = a; i <= b; i++) { const y1 = Y(list[i].high), y2 = Y(list[i].low); ctx.fillStyle = colOf(i); ctx.fillRect(X(i) - w / 2, y1, w, Math.max(1, y2 - y1)); }
        } else {
          ctx.beginPath(); ctx.strokeStyle = acc; ctx.lineWidth = 2;
          for (let i = a; i <= b; i++) {
            const x = X(i), y = Y(list[i].close);
            if (i === a) ctx.moveTo(x, y);
            else if (mode === 'step') { ctx.lineTo(x, Y(list[i - 1].close)); ctx.lineTo(x, y); }
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
          if (mode === 'markers') {
            ctx.fillStyle = acc;
            for (let i = a; i <= b; i++) { ctx.beginPath(); ctx.arc(X(i), Y(list[i].close), Math.min(3, Math.max(1.5, w / 3)), 0, Math.PI * 2); ctx.fill(); }
          }
        }
        return true;
      },
    });
    // So sánh mã khác: một chỉ báo trên khung giá, tối đa CMP_MAX đường (extendData.series = [{ symbol, bars }]).
    KC.registerIndicator({
      name: 'VST_CMP', shortName: 'So sánh', series: 'price', precision: 2, calcParams: [],
      shouldUpdate: () => ({ calc: true, draw: true }), // đổi gốc (extendData.base) khi cuộn → tính lại
      figures: CMP_COLORS.map((col, k) => ({ key: 'c' + k, type: 'line', styles: () => ({ color: col, size: 2 }) })),
      calc: (list, ind) => {
        const base = (ind.extendData && ind.extendData.base) || 0;
        const ser = ((ind.extendData && ind.extendData.series) || []).slice(0, CMP_MAX).map((x) => compareSeries(list, x.bars, base));
        return list.map((_, i) => {
          const o = {};
          ser.forEach((r, k) => { o['c' + k] = r.value[i]; o['r' + k] = r.raw[i]; });
          return o;
        });
      },
      createTooltipDataSource: (p) => {
        const ind = p.indicator, res = ind.result || [];
        let i = p.crosshair && Number.isInteger(p.crosshair.dataIndex) ? p.crosshair.dataIndex : res.length - 1;
        if (i >= res.length) i = res.length - 1;
        const d = res[i] || {};
        const ser = (ind.extendData && ind.extendData.series) || [];
        return {
          name: 'So sánh', calcParamsText: '', features: [],
          legends: ser.slice(0, CMP_MAX).map((x, k) => ({
            title: { text: x.symbol + ': ', color: CMP_COLORS[k] },
            value: { text: d['r' + k] != null ? fmtPrice(d['r' + k], x.decimals != null ? x.decimals : 2) : '–', color: CMP_COLORS[k] },
          })),
        };
      },
    });
  }

  // valueMarks: hiện nhãn giá trị cuối của chỉ báo (MA, BB…) trên trục giá, như TradingView.
  function chartStyles(valueMarks) {
    const axis = {
      axisLine: { color: C.grid }, tickLine: { color: C.grid },
      tickText: { color: C.dim, size: 11 },
    };
    const crossDir = {
      line: { color: C.dim, dashedValue: [4, 3] },
      text: { color: C.text, backgroundColor: C.active, borderColor: C.active, size: 11 },
    };
    return {
      grid: { horizontal: { color: C.grid }, vertical: { color: C.grid } },
      candle: {
        bar: {
          compareRule: 'current_open',
          upColor: C.up, downColor: C.down, noChangeColor: C.ref,
          upBorderColor: C.up, downBorderColor: C.down, noChangeBorderColor: C.ref,
          upWickColor: C.up, downWickColor: C.down, noChangeWickColor: C.ref,
        },
        area: {
          lineColor: C.accent, lineSize: 2,
          backgroundColor: [{ offset: 0, color: alpha(C.accent, '05') }, { offset: 1, color: alpha(C.accent, '40') }],
          point: { color: C.accent, rippleColor: alpha(C.accent, '33') },
        },
        priceMark: {
          high: { color: C.dim }, low: { color: C.dim },
          // Đường giá cuối chấm chấm cùng màu nến + nhãn trên trục, như TradingView.
          last: {
            compareRule: 'previous_close', upColor: C.up, downColor: C.down, noChangeColor: C.ref,
            line: { show: true, style: 'dashed', dashedValue: [2, 2], size: 1 },
            text: { show: true, size: 11, paddingLeft: 4, paddingRight: 4, paddingTop: 3, paddingBottom: 3, borderRadius: 2 },
          },
        },
        tooltip: { showRule: 'none' }, // dùng dòng thông tin tiếng Việt phía trên biểu đồ
      },
      indicator: {
        // Nhãn chỉ báo: tên + tham số (ví dụ "BB 20 2"), giá trị từng đường, rồi các nút ẩn / cài đặt / xóa.
        tooltip: {
          showRule: 'always',
          title: { show: true, showName: true, showParams: false, color: C.text, size: 12 },
          legend: { color: C.dim, size: 12 },
        },
        lastValueMark: { show: !!valueMarks, text: { show: !!valueMarks, color: C.markText, size: 11 } },
      },
      xAxis: axis,
      yAxis: axis,
      separator: { color: C.border, activeBackgroundColor: alpha(C.accent, '33') },
      crosshair: { horizontal: crossDir, vertical: crossDir },
      overlay: {
        point: {
          color: C.accent, borderColor: alpha(C.accent, '55'),
          activeColor: C.accent, activeBorderColor: alpha(C.accent, '88'), radius: 5, activeRadius: 6,
        },
        line: { color: C.accent, size: 1 },
        text: { color: C.text, size: 11 },
        rect: { color: alpha(C.accent, '18'), borderColor: C.accent },
        polygon: { color: alpha(C.accent, '18'), borderColor: C.accent },
      },
    };
  }

  function periodOf(tf) {
    const k = tf.mult > 1 ? tf.mult : 1; // khung tùy chỉnh (2 giờ, 3 ngày, 3 tháng…): gộp k nến của khung gốc
    if (tf.aggregate === 'week') return { type: 'week', span: k };
    if (tf.aggregate === 'month') return { type: 'month', span: k };
    const r = tf.resolution;
    if (r === 'D') return { type: 'day', span: k };
    if (k > 1) { const mm = (parseInt(r, 10) || 1) * k; return mm % 60 === 0 ? { type: 'hour', span: mm / 60 } : { type: 'minute', span: mm }; }
    if (r === 'W') return { type: 'week', span: 1 };
    if (r === 'M') return { type: 'month', span: 1 };
    const m = parseInt(r, 10) || 1;
    return m >= 60 && m % 60 === 0 ? { type: 'hour', span: m / 60 } : { type: 'minute', span: m };
  }

  // So sánh mã khác (như "Compare" của TradingView): giá đóng cửa mã so sánh khớp theo thời gian với nến chính
  // (thiếu phiên thì lấy giá gần nhất trước đó), rồi nhân hệ số để bằng giá mã chính ở nến chung đầu tiên —
  // đường so sánh đi cùng thang giá; bật thang % thì đọc được ngay mức tăng giảm của hai mã từ đầu vùng nhìn.
  // main: [{ timestamp (ms), close }]; bars: [{ time (giây), close }]. Trả { value: [], raw: [] } dài bằng main.
  const CMP_MAX = 3;
  const CMP_COLORS = ['#ff9800', '#e040fb', '#00bcd4'];
  // base: chỉ số nến (thường là nến đầu vùng đang nhìn) bắt đầu đặt hệ số; trước đó dùng hệ số của nến chung đầu tiên từ base.
  function compareSeries(main, bars, base) {
    const n = main.length, value = new Array(n).fill(null), raw = new Array(n).fill(null);
    base = Math.max(0, Math.min(n - 1, base | 0));
    const b = (bars || []).filter((x) => x && Number.isFinite(x.close) && x.close > 0).slice().sort((x, y) => x.time - y.time);
    let j = 0, last = null, factor = null;
    for (let i = 0; i < n; i++) {
      const t = main[i].timestamp;
      while (j < b.length && b[j].time * 1000 <= t) { last = b[j].close; j++; }
      if (last == null) continue;
      raw[i] = last;
      if (factor == null && i >= base && main[i].close > 0) factor = main[i].close / last;
    }
    if (factor == null) { // không có nến chung từ base: lấy nến chung cuối cùng trước đó
      for (let i = n - 1; i >= 0; i--) if (raw[i] != null && main[i].close > 0) { factor = main[i].close / raw[i]; break; }
    }
    if (factor != null) for (let i = 0; i < n; i++) if (raw[i] != null) value[i] = raw[i] * factor;
    return { value: value, raw: raw };
  }

  // Phát lại: tốc độ (ms mỗi nến: 1x, 3x, 10x) và vị trí bắt đầu = 2/3 vùng đang nhìn
  // (không nhìn thấy gì thì 2/3 dữ liệu), luôn để lại ít nhất 1 nến phía sau và 1 nến phía trước.
  const REPLAY_SPEEDS = [1000, 333, 100];
  function replayStart(len, from, to) {
    if (!(len > 2)) return Math.max(0, (len || 0) - 1);
    let i;
    if (Number.isFinite(from) && Number.isFinite(to) && to > from) i = Math.floor(from + (Math.min(to, len) - from) * 2 / 3);
    else i = Math.floor(len * 2 / 3);
    return Math.max(1, Math.min(len - 2, i));
  }

  // Chiều cao mới của khung chỉ báo khi kéo tay kéo lên dy px (âm = kéo xuống); room = phần khung giá còn nhường được.
  function paneHeightFor(h0, dy, room) {
    const max = Math.min(PANE_H_MAX, h0 + Math.max(0, room));
    return Math.round(Math.max(PANE_H_MIN, Math.min(Math.max(max, PANE_H_MIN), h0 + dy)));
  }

  // Đồ thị có tối đa 2 chỉ báo khi tính cả của Jarvis. Của người dùng: đếm chỉ báo đang hiện ở khung riêng dưới nến; loại nằm trên nến (đường trung bình, dải băng, hồ sơ khối lượng) và cột khối lượng không đếm.
  // Trả số chỗ còn lại cho chỉ báo Jarvis (loại nào của Jarvis cũng chiếm một chỗ). Hàm thuần; js/jarvis-layer.js và supabase/functions/vst-mcp/draw.js dùng cùng luật.
  const STUDY_ROOM = 2, ownPanes = (list) => (list || []).filter((x) => !/^jv_/.test(x.uid) && !x.hidden && !studyOnPrice(x));
  const jarvisRoom = (list) => Math.max(0, STUDY_ROOM - ownPanes(list).length);

  // Chiều cao khung của từng chỉ báo Jarvis (uid 'jv_…'): subs = khung chỉ báo riêng theo thứ tự hiện, now = uid → chiều cao, saved = cỡ người dùng đã kéo. Hàm thuần.
  function jarvisPaneH(subs, now, saved) {
    const mine = subs.filter((x) => !/^jv_/.test(x.uid)), last = mine[mine.length - 1], out = {};
    subs.forEach((x) => { if (/^jv_/.test(x.uid)) out[x.uid] = Math.max(PANE_H_MIN, Math.min(PANE_H_MAX, +((saved || {})['jv:' + x.id]) || (last && now[last.uid]) || PANE_H_DEF)); });
    return out;
  }

  // Nhãn có ghi giá của điểm neo ('Cản gần 16,05', 'Đỡ 13,1-13,7') khi nét bị kéo: thay đúng số đó bằng giá mới, giữ kiểu viết số. from, to: giá các điểm trước và sau.
  // Phần trăm, ngày tháng, số phiên, số không khớp giá điểm neo nào thì giữ nguyên. Hàm thuần.
  function relabelPrice(text, from, to) {
    if (typeof text !== 'string') return text;
    return text.replace(/(^|[^\p{L}\d.,/])(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)(?![\d/]|[.,]\d|\s*(?:%|lần|phiên|ngày|tháng|tuần|năm))/gu, (all, pre, num) => {
      const group = /^\d{1,3}(\.\d{3})+(,|$)/.test(num), v = parseFloat(group ? num.replace(/\./g, '').replace(',', '.') : num.replace(',', '.'));
      const m = group ? /,(\d+)$/.exec(num) : /[.,](\d+)$/.exec(num), d = m ? m[1].length : 0;
      const i = from.findIndex((f, k) => Math.abs(f - v) <= Math.min(0.5 * Math.pow(10, -d) + 1e-9, Math.abs(f) * 0.005) && Math.abs(to[k] - f) > Math.abs(f) * 1e-6);
      if (i < 0) return all;
      let n = d; while (n < 2 && Math.abs(+to[i].toFixed(n) - to[i]) > Math.abs(to[i]) * 0.0005) n++;
      const p = to[i].toFixed(n).split('.'), dot = !group && num.indexOf('.') >= 0;
      return pre + (group ? p[0].replace(/\B(?=(\d{3})+$)/g, '.') : p[0]) + (p[1] ? (dot ? '.' : ',') + p[1] : '');
    });
  }

  // Nến Heikin Ashi từ nến thường (cùng thời điểm, khối lượng).
  function heikinAshi(data) {
    const out = [];
    for (let i = 0; i < data.length; i++) {
      const d = data[i];
      const c = (d.open + d.high + d.low + d.close) / 4;
      const o = i ? (out[i - 1].open + out[i - 1].close) / 2 : (d.open + d.close) / 2;
      out.push({ timestamp: d.timestamp, open: o, close: c, high: Math.max(d.high, o, c), low: Math.min(d.low, o, c), volume: d.volume });
    }
    return out;
  }

  // Renko (như TradingView, mặc định ATR 14): gạch cỡ box = ATR(14) của dữ liệu, theo giá đóng cửa; gạch đảo chiều cần đi qua 2 box.
  // Gạch cùng nến gốc lệch thời điểm 1 ms để thời gian tăng dần. Hàm thuần.
  // Cỡ hộp / mức đảo chiều mặc định của TradingView: ATR 14 của dữ liệu đang xem, làm tròn 0,01.
  function atrBox(data) {
    const n = Math.min(14, data.length - 1);
    let tr = 0;
    for (let i = data.length - n; i < data.length; i++) tr += Math.max(data[i].high - data[i].low, Math.abs(data[i].high - data[i - 1].close), Math.abs(data[i].low - data[i - 1].close));
    return Math.max(0.01, Math.round((tr / n) * 100) / 100);
  }

  // Kagi (như TradingView, đảo chiều = ATR 14): mỗi "nến" là một đoạn dọc từ mức cũ (open) tới mức mới (close);
  // _yang = nét dày (giá vượt vai trước), không thì nét mảnh (thủng eo trước). Hàm thuần.
  function kagiOf(data) {
    if (!data || data.length < 2) return data ? data.slice() : [];
    const rev = atrBox(data), out = [];
    let start = data[0].close, cur = start, dir = 0, t = data[0].timestamp, vol = 0, yang = true, shoulder = -Infinity, waist = Infinity;
    const push = () => {
      if (dir > 0 && cur > shoulder) yang = true;
      if (dir < 0 && cur < waist) yang = false;
      out.push({ timestamp: t, open: start, close: cur, high: Math.max(start, cur), low: Math.min(start, cur), volume: vol, _yang: yang });
      if (dir > 0) shoulder = cur; else waist = cur;
    };
    for (let i = 1; i < data.length; i++) {
      const c = data[i].close;
      vol += data[i].volume || 0;
      if (dir === 0) { if (Math.abs(c - start) >= rev) { dir = c > start ? 1 : -1; cur = c; t = data[i].timestamp; } continue; }
      if ((dir > 0 && c > cur) || (dir < 0 && c < cur)) { cur = c; continue; }
      if (Math.abs(cur - c) >= rev) { push(); start = cur; cur = c; dir = -dir; t = data[i].timestamp; vol = data[i].volume || 0; }
    }
    if (dir !== 0) push();
    return out.length ? out : [{ timestamp: data[data.length - 1].timestamp, open: start, close: start, high: start, low: start, volume: 0, _yang: true }];
  }

  // Điểm & Hình (Point & Figure, hộp = ATR 14, đảo chiều 3 hộp, theo giá đóng cửa): mỗi "nến" là một cột X (tăng) hoặc O (giảm);
  // open / close = mức hộp đầu / cuối, _box = cỡ hộp, _dir = 1 (X) / −1 (O). Hàm thuần.
  function pnfOf(data, rev) {
    if (!data || data.length < 2) return data ? data.slice() : [];
    const B = atrBox(data), R = rev || 3, out = [];
    const fl = (v) => Math.floor(v / B + 1e-9) * B, ce = (v) => Math.ceil(v / B - 1e-9) * B;
    const ref = Math.round(data[0].close / B) * B;
    let col = null;
    const push = () => out.push({ timestamp: col.t, open: col.dir > 0 ? col.lo : col.hi, close: col.dir > 0 ? col.hi : col.lo,
      high: col.hi + B / 2, low: col.lo - B / 2, volume: col.v, _box: B, _dir: col.dir });
    for (let i = 1; i < data.length; i++) {
      const c = data[i].close, t = data[i].timestamp, v = data[i].volume || 0;
      if (!col) {
        if (c >= ref + B) col = { dir: 1, lo: ref + B, hi: fl(c), t: t, v: v };
        else if (c <= ref - B) col = { dir: -1, hi: ref - B, lo: ce(c), t: t, v: v };
        continue;
      }
      if (col.dir > 0) {
        if (c >= col.hi + B) { col.hi = fl(c); col.v += v; }
        else if (c <= col.hi - R * B) { push(); col = { dir: -1, hi: col.hi - B, lo: ce(c), t: t, v: v }; }
        else col.v += v;
      } else if (c <= col.lo - B) { col.lo = ce(c); col.v += v; }
      else if (c >= col.lo + R * B) { push(); col = { dir: 1, lo: col.lo + B, hi: fl(c), t: t, v: v }; }
      else col.v += v;
    }
    if (col) push();
    return out.length ? out : [{ timestamp: data[data.length - 1].timestamp, open: ref, close: ref, high: ref + B / 2, low: ref - B / 2, volume: 0, _box: B, _dir: 1 }];
  }

  // Thanh biên độ (Range, như TradingView, biên độ = ATR 14): mỗi thanh có cao − thấp đúng bằng biên độ; thanh mới mở tại giá đóng
  // thanh trước khi giá đóng cửa đi hết biên độ. Thanh cùng nến gốc lệch 1 ms; thanh cuối đang chạy (chưa đủ biên độ). Hàm thuần.
  function rangeOf(data) {
    if (!data || data.length < 2) return data ? data.slice() : [];
    const R = atrBox(data), out = [];
    let o = data[0].close, hi = o, lo = o, t = data[0].timestamp, vol = 0;
    for (let i = 1; i < data.length; i++) {
      const c = data[i].close;
      let k = 0;
      vol += data[i].volume || 0;
      hi = Math.max(hi, c); lo = Math.min(lo, c);
      while (hi - lo >= R - 1e-9) {
        const up = c >= o, cl = up ? lo + R : hi - R;
        out.push({ timestamp: t, open: o, close: cl, high: up ? cl : hi, low: up ? lo : cl, volume: vol });
        k++; vol = 0; o = cl; t = data[i].timestamp + k;
        hi = Math.max(o, c); lo = Math.min(o, c);
        if (out.length > 20000) break;
      }
    }
    out.push({ timestamp: t, open: o, close: data[data.length - 1].close, high: hi, low: lo, volume: vol });
    // Thời gian tăng dần (thanh cùng nến gốc có thể trùng mốc với thanh trước)
    for (let i = 1; i < out.length; i++) if (out[i].timestamp <= out[i - 1].timestamp) out[i].timestamp = out[i - 1].timestamp + 1;
    return out;
  }

  function renkoOf(data) {
    if (!data || data.length < 2) return data ? data.slice() : [];
    const box = atrBox(data);
    const out = [];
    let hi = data[0].close, lo = data[0].close;
    for (let i = 1; i < data.length; i++) {
      const c = data[i].close;
      let k = 0;
      while (c >= hi + box) { out.push({ timestamp: data[i].timestamp + k, open: hi, close: hi + box, high: hi + box, low: hi, volume: k ? 0 : data[i].volume }); lo = hi; hi += box; k++; }
      while (c <= lo - box) { out.push({ timestamp: data[i].timestamp + k, open: lo, close: lo - box, high: lo, low: lo - box, volume: k ? 0 : data[i].volume }); hi = lo; lo -= box; k++; }
    }
    return out.length ? out : [{ timestamp: data[data.length - 1].timestamp, open: data[0].close, close: data[0].close, high: data[0].close, low: data[0].close, volume: 0 }];
  }

  // Ngắt 3 đường (Line break của TradingView, đảo chiều 3 đường): đường mới khi giá đóng cửa vượt đường trước theo xu hướng,
  // đảo chiều khi vượt cực trị của 3 đường gần nhất. Hàm thuần.
  function lineBreakOf(data, nLines) {
    const N = nLines || 3, out = [];
    if (!data || !data.length) return out;
    let prev = data[0].close;
    const add = (d, o, c) => out.push({ timestamp: d.timestamp, open: o, close: c, high: Math.max(o, c), low: Math.min(o, c), volume: d.volume });
    for (let i = 1; i < data.length; i++) {
      const d = data[i], c = d.close;
      if (!out.length) { if (c !== prev) add(d, prev, c); continue; }
      const last = out[out.length - 1], up = last.close > last.open, recent = out.slice(-N);
      const hi = Math.max.apply(null, recent.map((x) => x.high)), lo = Math.min.apply(null, recent.map((x) => x.low));
      if (up) { if (c > last.close) add(d, last.close, c); else if (c < lo) add(d, last.open, c); }
      else { if (c < last.close) add(d, last.close, c); else if (c > hi) add(d, last.open, c); }
    }
    return out.length ? out : [{ timestamp: data[data.length - 1].timestamp, open: prev, close: prev, high: prev, low: prev, volume: 0 }];
  }

  // ---------- Khung thời gian tùy chỉnh (như TradingView: gõ 2h, 45, 3d, 2w, 3M) ----------
  // Khóa: số phút ("45", "120", "240") hoặc "<n>D" / "<n>W" / "<n>M" (n ≥ 2). Trả khung { label, short, resolution, days, mult, … }
  // dựa trên khung gốc có sẵn trong tfs (cfg.timeframes), hoặc null. Hàm thuần.
  function customTf(key, tfs) {
    key = String(key || '');
    if (tfs[key] && !tfs[key].custom) return null; // khung có sẵn
    let m = /^(\d{1,4})$/.exec(key);
    if (m) {
      const n = +m[1];
      if (n < 2 || n > 1440) return null;
      const base = ['240', '60', '30', '15', '5', '1'].find((b) => tfs[b] && tfs[b].intraday && n % +b === 0 && n !== +b);
      if (!base) return null;
      const b = tfs[base], k = n / +base;
      const label = n % 60 === 0 ? n / 60 + ' giờ' : n + ' phút', short = n % 60 === 0 ? n / 60 + 'G' : n + 'p';
      return { label: label, short: short, resolution: b.resolution, days: Math.round(b.days * Math.min(k, 4)), intraday: true, mult: k, custom: true };
    }
    m = /^(\d{1,3})([DWM])$/.exec(key);
    if (!m || +m[1] < 2) return null;
    const n = +m[1], u = m[2], b = tfs[u];
    if (!b || n > (u === 'D' ? 30 : u === 'W' ? 26 : 12)) return null;
    const name = { D: 'ngày', W: 'tuần', M: 'tháng' }[u];
    return Object.assign({}, b, { label: n + ' ' + name, short: n + (u === 'D' ? 'N' : u === 'W' ? 'T' : 'Th'), days: Math.round(b.days * Math.min(n, 3)), mult: n, custom: true });
  }
  // Gộp nến theo khung tùy chỉnh: khung phút / giờ gom theo khối k × độ dài nến gốc tính từ 0 giờ (giờ Việt Nam) trong cùng ngày;
  // ngày / tuần / tháng gom mỗi k nến liền nhau tính từ nến cuối ngược về. bars: [{ time (giây), open, high, low, close, volume }].
  // Giá cuối và % so với phiên trước (tiêu đề thẻ trình duyệt như TradingView). Khung ngày: nến trước; khung phút / giờ: nến cuối của
  // ngày trước (theo giờ Việt Nam); khung khác: không có %. Hàm thuần → { c, pct } | null.
  function dayChange(bars, tf) {
    const n = bars ? bars.length : 0;
    if (!n) return null;
    const c = bars[n - 1].close;
    let prev = null;
    if (tf && tf.resolution === 'D' && !(tf.mult > 1)) prev = n > 1 ? bars[n - 2].close : null;
    else if (tf && /^\d+$/.test(String(tf.resolution))) {
      const day = (b) => Math.floor((b.time + 7 * 3600) / 86400), last = day(bars[n - 1]);
      for (let i = n - 2; i >= 0; i--) if (day(bars[i]) < last) { prev = bars[i].close; break; }
    }
    return { c: c, pct: prev > 0 ? (c / prev - 1) * 100 : NaN };
  }
  // Giá trần / sàn cổ phiếu Việt Nam (như bảng giá): tham chiếu = đóng cửa phiên trước phiên đang xem. Nến cuối thuộc hôm nay (giờ VN)
  // → phiên hôm nay, tham chiếu là nến cuối của ngày trước; nến cuối của ngày đã qua → phiên tới, tham chiếu là nến cuối đó.
  // Biên độ HOSE 7%, HNX 10%, UPCoM 15%; bước giá HOSE 10 / 50 / 100 đồng (dưới 10.000 / dưới 50.000 / từ 50.000), HNX / UPCoM 100 đồng.
  // Giá tính theo nghìn đồng. Không biết ngày không hưởng quyền nên chỉ là ước tính. list: [{ timestamp (ms), close }]. Hàm thuần.
  function limitBand(list, ex, now) {
    const lim = { hose: 0.07, hnx: 0.1, upcom: 0.15 }[String(ex || '').toLowerCase()];
    const n = list ? list.length : 0;
    if (!lim || !n) return null;
    const day = (ms) => Math.floor((ms + 7 * 3600000) / 86400000), last = day(list[n - 1].timestamp), today = day(now == null ? Date.now() : now);
    let ref = null;
    if (last < today) ref = list[n - 1].close;
    else for (let i = n - 2; i >= 0; i--) if (day(list[i].timestamp) < last) { ref = list[i].close; break; }
    if (!(ref > 0)) return null;
    const tick = (v) => (String(ex).toLowerCase() !== 'hose' ? 0.1 : v < 10 ? 0.01 : v < 50 ? 0.05 : 0.1);
    const r2 = (v) => Math.round(v * 100) / 100;
    const up = ref * (1 + lim), dn = ref * (1 - lim);
    return { ref: ref, ceil: r2(Math.floor(up / tick(up) + 1e-9) * tick(up)), floor: r2(Math.ceil(dn / tick(dn) - 1e-9) * tick(dn)) };
  }
  function groupBars(bars, tf) {
    const k = tf && tf.mult > 1 ? tf.mult : 1;
    if (k === 1 || !bars || !bars.length) return bars || [];
    const out = [];
    const push = (g) => {
      if (!g.length) return;
      out.push({ time: g[0].time, open: g[0].open, close: g[g.length - 1].close, high: Math.max.apply(null, g.map((x) => x.high)),
        low: Math.min.apply(null, g.map((x) => x.low)), volume: g.reduce((t, x) => t + (x.volume || 0), 0) });
    };
    if (tf.intraday) {
      const span = (parseInt(tf.resolution, 10) || 1) * k * 60;
      let key = null, g = [];
      bars.forEach((b) => {
        const local = b.time + 7 * 3600, day = Math.floor(local / 86400), kk = day + ':' + Math.floor((local - day * 86400) / span);
        if (kk !== key) { push(g); g = []; key = kk; }
        g.push(b);
      });
      push(g);
      return out;
    }
    const first = bars.length % k;
    if (first) push(bars.slice(0, first));
    for (let i = first; i < bars.length; i += k) push(bars.slice(i, i + k));
    return out;
  }

  // ---------- Biểu đồ chênh lệch / tỉ số hai mã (gõ "VCB/BID", "HPG-HSG" như TradingView) ----------
  const SPREAD_RE = /^([A-Z0-9]{2,15})([/*+-])([A-Z0-9]{2,15})$/;
  // "vcb / bid" → { a: 'VCB', op: '/', b: 'BID' }; không phải dạng hai mã thì null (nơi gọi còn kiểm tra hai mã có thật).
  function parseSpread(sym) {
    const m = SPREAD_RE.exec(String(sym || '').toUpperCase().replace(/\s+/g, ''));
    return m && m[1] !== m[3] ? { a: m[1], op: m[2], b: m[3] } : null;
  }
  // Ghép nến hai mã theo cùng thời điểm: mỗi giá trị = A op B; cao / thấp = lớn / nhỏ nhất trong các tổ hợp; khối lượng 0.
  function combineSpread(barsA, barsB, op) {
    const f = op === '/' ? (x, y) => (y > 0 ? x / y : null) : op === '*' ? (x, y) => x * y : op === '+' ? (x, y) => x + y : (x, y) => x - y;
    // Nến từ data.js có `time` (giây); nến đã vào biểu đồ có `timestamp` (ms): ghép theo trường có sẵn và giữ nguyên trường đó.
    const k = barsA && barsA.length && barsA[0].time != null ? 'time' : 'timestamp';
    const byTs = new Map();
    (barsB || []).forEach((b) => byTs.set(b[k], b));
    const out = [];
    (barsA || []).forEach((a) => {
      const b = byTs.get(a[k]);
      if (!b) return;
      const o = f(a.open, b.open), c = f(a.close, b.close), h = f(a.high, b.high), l = f(a.low, b.low);
      if ([o, c, h, l].some((v) => v == null || !isFinite(v))) return;
      const bar = { open: o, close: c, high: Math.max(o, c, h, l), low: Math.min(o, c, h, l), volume: 0 };
      bar[k] = a[k];
      out.push(bar);
    });
    return out;
  }

  // ---------- Lưu trên trình duyệt này ----------

  function readJson(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* bỏ qua: chế độ ẩn danh hoặc bị chặn lưu trữ */ }
  }

  function loadDrawings(symbol) {
    const all = readJson(DRAW_KEY, {});
    return all && Array.isArray(all[symbol]) ? all[symbol].filter((d) => !replaced(symbol, d)) : [];
  }

  // Nét gốc Jarvis thuộc bản vẽ đã được Jarvis vẽ lại (js/jarvis-layer.js biết các bản đó): không hiện, không lưu nữa; máy chủ giữ bản khôi phục.
  const replaced = (symbol, d) => !!(VST.jarvis && VST.jarvis.replaced && d && d.extendData && VST.jarvis.replaced(symbol, d.extendData.src));

  function saveDrawings(symbol, list) {
    const all = readJson(DRAW_KEY, {}) || {};
    if (list.length) all[symbol] = list; else delete all[symbol];
    writeJson(DRAW_KEY, all);
  }

  // Một hình vẽ đã lưu → dữ liệu hợp lệ (bỏ hình lạ / hỏng). Trả null nếu không dùng được.
  function cleanDrawing(d) {
    if (!d || typeof d.name !== 'string' || !(TOOLS[d.name] || LEGACY[d.name] || AUTO_TOOLS[d.name]) || !Array.isArray(d.points)) return null;
    const points = d.points.filter((p) => p && isFinite(p.timestamp) && isFinite(p.value)).slice(0, 500)
      .map((p) => ({ timestamp: +p.timestamp, value: +p.value }));
    if (!points.length) return null;
    const out = { name: d.name, points: points };
    const l = d.styles && d.styles.line;
    if (l) {
      out.styles = { line: {
        color: HEX.test(l.color || '') ? l.color : C.accent,
        size: [1, 2, 3, 4].indexOf(l.size) >= 0 ? l.size : 1,
        style: l.style === 'dashed' ? 'dashed' : 'solid',
        dashedValue: [4, 4],
      } };
    }
    if (d.lock) out.lock = true;
    if (d.vis === 'intra' || d.vis === 'day') out.vis = d.vis;
    if (d.hide === true) out.hide = true;
    if (Number.isInteger(d.z) && d.z && Math.abs(d.z) <= 100000) out.z = d.z; // ẩn riêng hình này (Danh sách hình vẽ), lưu lại như TradingView // chỉ hiện ở khung phút / giờ, hoặc ở khung ngày trở lên
    const tool = TOOLS[d.name];
    const ed = d.extendData;
    if (AUTO_TOOLS[d.name]) {
      const e = cleanAutoExt(ed);
      if (e) out.extendData = e;
    } else if (tool && tool.text === 'obj' && ed && typeof ed.text === 'string') {
      out.extendData = { text: ed.text.slice(0, 300) };
      if (typeof ed.src === 'string' && /^jv:/.test(ed.src)) out.extendData.src = ed.src.slice(0, 300); // nét Jarvis người dùng đã sửa
    } else if (tool && tool.text === 'plain' && typeof ed === 'string') {
      out.extendData = ed.slice(0, 300);
    } else if (d.name === 'vstBarsPattern' && ed && Array.isArray(ed.bars)) {
      // Mẫu thanh: nến đã chép (tỉ lệ với đóng cửa nến đầu), tối đa 300 nến.
      const ok = (v) => typeof v === 'number' && isFinite(v) && v > 0 && v < 1000;
      const bars = ed.bars.slice(0, 300).filter((b) => b && ok(b.o) && ok(b.h) && ok(b.l) && ok(b.c)).map((b) => ({ o: b.o, h: b.h, l: b.l, c: b.c }));
      if (bars.length) out.extendData = { bars: bars, up: HEX.test(ed.up || '') ? ed.up : undefined, down: HEX.test(ed.down || '') ? ed.down : undefined };
    } else if (ed && typeof ed === 'object') {
      // Fibonacci / Fibonacci mở rộng / kênh hồi quy do AI Art vẽ rồi người dùng sửa: giữ dấu nguồn và kiểu kéo dài.
      const e = {};
      if (typeof ed.src === 'string') e.src = ed.src.slice(0, 300);
      if (typeof ed.extend === 'boolean') e.extend = ed.extend;
      if (Object.keys(e).length) out.extendData = e;
    }
    return out;
  }

  // Dữ liệu hiển thị của hình AI Art đã sửa (chỉ giữ trường đã biết, giới hạn độ dài).
  function cleanAutoExt(ed) {
    if (!ed || typeof ed !== 'object') return null;
    const e = {};
    if (HEX.test(ed.color || '')) e.color = ed.color;
    ['dash', 'toEdge', 'border', 'plain', 'circle', 'axis', 'arrow', 'tail'].forEach((k) => { if (ed[k] === true) e[k] = true; });
    if (ed.extend === 'right' || ed.extend === true) e.extend = ed.extend;
    ['text', 'title', 'src', 'short'].forEach((k) => { if (typeof ed[k] === 'string' && ed[k]) e[k] = ed[k].slice(0, 300); });
    if (['start', 'end', 'mid', 'edge'].indexOf(ed.textAt) >= 0) e.textAt = ed.textAt;
    if (ed.pos === 'above' || ed.pos === 'below') e.pos = ed.pos;
    if (ed.shape === 'none') e.shape = 'none';
    if (/^[0-9a-f]{2}$/i.test(ed.alpha || '')) e.alpha = ed.alpha;
    if (isFinite(ed.textDy)) e.textDy = Math.max(-40, Math.min(40, +ed.textDy));
    if (isFinite(ed.size)) e.size = Math.max(1, Math.min(4, +ed.size));
    if (Array.isArray(ed.labels)) e.labels = ed.labels.slice(0, 50).map((t) => (typeof t === 'string' ? t.slice(0, 40) : ''));
    return e;
  }

  // Dấu nhận biết một hình AI Art (mục + loại hình + điểm đầu) để không vẽ lại hình người dùng đã sửa / đã xóa.
  function autoSig(s) {
    const p = (s.points && s.points[0]) || {};
    const v = Number(p.value);
    return (s._k || '') + '|' + s.name + '|' + p.timestamp + '|' + (isFinite(v) ? v.toPrecision(4) : '');
  }

  // Độ dài một nến (ms) để đổi ngày tương lai ra số nến, như cách thư viện kéo dài trục thời gian.
  function periodMs(tf, raw) {
    const p = periodOf(tf), u = { minute: 60000, hour: 3600000, day: 86400000, week: 604800000, month: 2629800000, year: 31557600000 }[p.type];
    return u ? u * (p.span || 1) : raw && raw.length > 1 ? raw[raw.length - 1].timestamp - raw[raw.length - 2].timestamp : 86400000;
  }

  const samePoints = (a, b) => a.length === b.length && a.every((p, i) => p.timestamp === b[i].timestamp && Math.abs(p.value - b[i].value) <= Math.abs(p.value) * 1e-9);

  const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const AUTO_HIDE_MAX = 300; // số hình AI Art đã xóa nhớ cho mỗi mã

  // Nét bàn tay vẽ của từng loại hình AI Art (tọa độ px của các điểm → đường đi của bút). Loại không có ở đây hiện ngay.
  const okPts = (c, n) => Array.isArray(c) && c.length >= n && c.slice(0, n).every((p) => isFinite(p.x) && isFinite(p.y));
  const AUTO_STROKE = {
    vstAutoLine: (c, e, W) => {
      if (!okPts(c, 2)) return null;
      const dx = c[1].x - c[0].x;
      const end = e.extend === 'right' && dx > 1e-6 ? { x: W, y: c[0].y + ((c[1].y - c[0].y) * (W - c[0].x)) / dx } : c[1];
      return [c[0], end];
    },
    vstAutoZone: (c, e, W) => {
      if (!okPts(c, 2)) return null;
      const x0 = Math.min(c[0].x, c[1].x), x1 = e.toEdge ? W : Math.max(c[0].x, c[1].x);
      const y0 = Math.min(c[0].y, c[1].y), y1 = Math.max(c[0].y, c[1].y);
      return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, { x: x0, y: y0 }];
    },
    vstAutoMark: (c, e) => {
      if (!okPts(c, 1)) return null;
      const k = e.pos === 'above' ? -1 : 1, cx = c[0].x, cy = c[0].y + k * 12;
      const out = [];
      for (let i = 0; i <= 16; i++) { const t = (i / 16) * Math.PI * 2 - Math.PI / 2; out.push({ x: cx + 9 * Math.cos(t), y: cy + 9 * Math.sin(t) }); }
      return out;
    },
    vstAutoPath: (c) => (okPts(c, 2) ? c.filter((p) => isFinite(p.x) && isFinite(p.y)) : null),
    vstFib: (c) => (okPts(c, 2) ? c.slice(0, 2) : null),
    vstFibExt: (c) => (okPts(c, 3) ? c.slice(0, 3) : null),
    vstRegression: (c) => (okPts(c, 2) ? c.slice(0, 2) : null),
    vstFibFan: (c) => (okPts(c, 2) ? c.slice(0, 2) : null),
    vstFibTrendTime: (c) => (okPts(c, 3) ? c.slice(0, 3) : null),
    vstPitchfork: (c) => (okPts(c, 3) ? c.slice(0, 3) : null),
    vstSchiff: (c) => (okPts(c, 3) ? c.slice(0, 3) : null),
    vstModSchiff: (c) => (okPts(c, 3) ? c.slice(0, 3) : null),
  };

  // Cắt phần nét nằm bên trái khung nhìn; nét không chạm khung nhìn → null (hình hiện ngay, không vẽ hiệu ứng).
  function clipStroke(pts, W, H) {
    const out = [];
    const cut = (q, p) => ({ x: 0, y: q.y + ((p.y - q.y) * (0 - q.x)) / (p.x - q.x) });
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.x >= 0) {
        if (!out.length && i > 0) out.push(cut(pts[i - 1], p));
        out.push(p);
      } else if (out.length) {
        out.push(cut(out[out.length - 1], p));
        break;
      }
    }
    if (out.length < 2 || !out.some((p) => p.x <= W && p.y >= 0 && p.y <= H)) return null;
    return out.map((p) => ({ x: Math.min(p.x, W), y: Math.max(-20, Math.min(H + 20, p.y)) }));
  }

  // Vẽ phần đầu (tỷ lệ f theo chiều dài) của đường gấp khúc; trả vị trí đầu bút.
  function drawPartial(ctx, pts, f, color) {
    let L = 0;
    for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    let left = f * L, tip = pts[0];
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.shadowColor = color;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      if (seg >= left) {
        const t = seg ? left / seg : 1;
        tip = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        ctx.lineTo(tip.x, tip.y);
        break;
      }
      left -= seg;
      tip = b;
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    return tip;
  }

  const autoColor = (s) => {
    const l = s.styles && s.styles.line;
    const c = (l && l.color) || (s.extendData && s.extendData.color);
    return HEX.test(c || '') ? c : C.accent;
  };

  // ---------- Biểu đồ dashboard ----------

  // Hàm thuần: mẫu hình → danh sách overlay { name, points: [{ timestamp, value }], ext }. data: nến của biểu đồ (timestamp mili giây).
  function patternShapes(m, data, K) {
    const g = m.geo || {}, first = data[0].timestamp, last = data[data.length - 1].timestamp, out = [];
    const ts = (t) => Math.max(first, Math.min(last, t * 1000));
    const pt = (t, v) => ({ timestamp: ts(t), value: v });
    const col = m.dir > 0 ? K.up : K.down;
    const add = (name, points, ext) => out.push({ name: name, points: points, ext: Object.assign({ color: K.accent, fixed: true }, ext) });
    (g.lines || []).forEach((q) => add('vstAutoLine', [pt(q[0], q[1]), pt(q[2], q[3])], { size: 1.5 }));
    if (g.path && g.path.length > 1) add('vstAutoPath', g.path.map((q) => pt(q[0], q[1])), { labels: g.path.map((q) => q[2] || ''), dash: true });
    if (g.div) add('vstAutoLine', [pt(g.div[0], g.div[1]), pt(g.div[2], g.div[3])], { size: 2 });
    if (g.level != null && g.from && !g.lines) add('vstAutoLine', [pt(g.from, g.level), pt(m.t, g.level)], { color: K.ref, dash: true, size: 1 });
    // Phiên báo: nhãn tên mẫu dưới (báo tăng) hoặc trên (báo giảm) nến đó.
    let bar = data[data.length - 1];
    for (let i = data.length - 1; i >= 0; i--) if (data[i].timestamp <= m.t * 1000) { bar = data[i]; break; }
    add('vstAutoMark', [{ timestamp: bar.timestamp, value: m.dir > 0 ? bar.low : bar.high }], { color: col, text: m.label, pos: m.dir > 0 ? 'below' : 'above' });
    [['Mục tiêu mẫu', m.target, K.up], [m.dir > 0 ? 'Cắt lỗ' : 'Hỏng mẫu', m.stop, K.down]].forEach((q, k) => {
      if (!(q[1] > 0)) return;
      const c = m.dir > 0 ? q[2] : k ? K.up : K.down;
      add('vstAutoLine', [{ timestamp: bar.timestamp, value: q[1] }, { timestamp: last, value: q[1] }], { color: c, dash: true, size: 1, extend: 'right', text: q[0], textAt: 'edge', edge: K.room });
    });
    return out;
  }

  // Hình vẽ đã sao chép (Ctrl+C), dùng chung mọi ô: Ctrl+V dán vào ô / mã đang chọn (như TradingView).
  let DRAW_CLIP = null;

  // Nến của data.js (time giây) → nến của thư viện (timestamp ms).
  function toKline(b) { return { timestamp: b.time * 1000, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume }; }

  class ChartView {
    // els: { main, legend, tools }
    // opts (tùy chọn): { valueMarks: nhãn giá trị chỉ báo trên trục; onStudiesChange(list): lưu danh sách chỉ báo khi người dùng đổi }
    constructor(els, opts) {
      this.els = els;
      this.opts = opts || {};
      // Cài đặt giao diện (hộp Cài đặt): opts.look của ô, không có thì "Lưu làm mặc định", không có nữa thì mặc định gốc.
      const lk = LK();
      this._look = lk ? lk.clean(this.opts.look || lk.loadDefault() || lk.DEFAULTS) : null;
      this._assetDecimals = 2;
      this.decimals = lk ? lk.decimals(this._look, 2) : 2;
      this.symbol = null;
      this.tf = null;
      this.studies = [];
      this.chartType = 'candle_solid';
      this._raw = [];
      this._pending = [];
      this._push = null;
      this._older = { gen: 0, more: false }; // tải nến cũ khi kéo về bên trái (_loadOlder)
      this._selected = null;
      this._drawing = null; // { id, name } khi đang vẽ dở
      this._hidden = false;
      this._hide = {}; // id hình vẽ → true: ẩn riêng hình đó
      this._vis = {}; // id hình vẽ → 'intra' | 'day': chỉ hiện ở nhóm khung đó (như "Hiển thị" theo khung của TradingView)
      this._applying = false;
      this._history = { stack: [], index: -1 };
      // Cảnh báo theo chỉ báo (VST.studyAlerts): kiểm mã + khung đang mở mỗi 15 giây.
      this._saTimer = typeof setInterval === 'function' && window.VST && VST.studyAlerts ? setInterval(() => this._checkStudyAlerts(), 15000) : 0;
      this._paneH = {}; // uid → chiều cao khung chỉ báo
      this._volOn = false;
      const ap = readJson(AUTO_KEY, {}) || {};
      const keys = VST.chartAuto ? VST.chartAuto.KEYS : [];
      this._auto = {
        on: Array.isArray(ap.on) ? ap.on.filter((k) => keys.indexOf(k) >= 0) : [], result: null, timer: null, panel: null,
        quiet: false, anim: null, dirty: false, min: [45, 65].indexOf(ap.min) >= 0 ? ap.min : 0, meta: {},
      };
      const tp = readJson(TOOL_PREFS_KEY, {}) || {};
      this._toolPrefs = {
        groups: tp.groups && typeof tp.groups === 'object' ? tp.groups : {},
        magnet: MAGNETS.indexOf(tp.magnet) >= 0 ? tp.magnet : 'weak_magnet',
        keep: !!tp.keep,
        dw: !!tp.dw, // cửa sổ dữ liệu đang mở
        cursor: CURSORS.some((c) => c[0] === tp.cursor) ? tp.cursor : 'cross', // con trỏ: chữ thập / chấm / mũi tên / tẩy
        styles: {}, // tên công cụ → { color, size, style } dùng cho hình mới (như TradingView nhớ kiểu lần dùng trước)
      };
      // Công cụ vẽ yêu thích (ngôi sao trong menu nhóm, như TradingView): hiện thành thanh nổi trên biểu đồ.
      this._toolPrefs.fav = Array.isArray(tp.fav) ? tp.fav.filter((n, i, a) => TOOLS[n] && a.indexOf(n) === i).slice(0, FAV_MAX) : [];
      // Mẫu kiểu hình vẽ có tên (như "Mẫu" trên thanh chỉnh hình của TradingView): tên công cụ → [{ n, color, size, style }].
      this._toolPrefs.tpl = {};
      if (tp.tpl && typeof tp.tpl === 'object') {
        Object.keys(tp.tpl).forEach((n) => {
          if (!TOOLS[n] || !Array.isArray(tp.tpl[n])) return;
          const list = tp.tpl[n].filter((x) => x && typeof x.n === 'string' && x.n.trim() && HEX.test(x.color || '')).slice(0, TPL_MAX)
            .map((x) => ({ n: x.n.trim().slice(0, 40), color: x.color, size: [1, 2, 3, 4].indexOf(x.size) >= 0 ? x.size : 1, style: x.style === 'dashed' ? 'dashed' : 'solid' }));
          if (list.length) this._toolPrefs.tpl[n] = list;
        });
      }
      if (tp.styles && typeof tp.styles === 'object') {
        Object.keys(tp.styles).forEach((n) => {
          const x = tp.styles[n];
          if (!TOOLS[n] || !x || !HEX.test(x.color || '')) return;
          this._toolPrefs.styles[n] = { color: x.color, size: [1, 2, 3, 4].indexOf(x.size) >= 0 ? x.size : 1, style: x.style === 'dashed' ? 'dashed' : 'solid' };
        });
      }

      if (VST.chartDraw) Object.assign(VST.chartDraw.defaults, { color: C.accent, up: C.up, down: C.down, text: C.text });

      this.chart = KC.init(els.main, {
        locale: 'vi-VN',
        timezone: this._look ? this._look.tz : TIMEZONE,
        styles: this._styles(),
        formatter: { formatDate: (p) => formatDate(p, this._tzOff(p.timestamp), this.tf ? periodOf(this.tf).type : null), formatBigNumber: (v) => fmtVolume(+v), formatExtendText: (p) => this._countdown(p) },
        thousandsSeparator: { sign: '.', format: viNumber },
        decimalFold: { threshold: 99 },
        // Tắt phím tắt có sẵn của thư viện (Shift+←/→, Shift+= / −): chúng chạy trên mọi ô cùng lúc khi chia màn hình; _bindKeys làm thay, chỉ cho ô đang chọn.
        hotkey: { enabled: false },
      });

      // Nguồn nến cho thư viện: chỉ trả lại dữ liệu app.js đã tải (không gọi mạng ở đây).
      this.chart.setDataLoader({
        // 'forward' = thư viện đang đứng ở nến đầu và cần nến cũ hơn → _loadOlder hỏi app.js (opts.getOlder).
        getBars: (p) => {
          if (p.type === 'init') { this._older.gen++; this._older.req = null; p.callback(this._pending.slice(), { forward: this._canOlder(), backward: false }); }
          else if (p.type === 'forward') this._loadOlder(p);
          else p.callback([], false);
        },
        subscribeBar: (p) => { this._push = p.callback; },
        unsubscribeBar: () => { this._push = null; },
      });
      this.chart.setOffsetRightDistance(this._look ? this._look.scales.rightGap : 12);
      // KLineChart 10.0.3 chỉ gửi { x, y, paneId } (không kèm nến): tự tìm nến dưới con trỏ để dòng OHLC phía trên hiện nến đang trỏ
      // như TradingView. Con trỏ rời biểu đồ thì thư viện không báo → nghe mouseleave để trả về nến cuối.
      this.chart.subscribeAction('onCrosshairChange', (c) => {
        const list = this.chart.getDataList();
        if (c && Number.isFinite(c.x) && list.length) {
          let i = -1;
          try { const p = this.chart.convertFromPixel([{ x: c.x }], { paneId: c.paneId || CANDLE_PANE })[0]; i = p ? p.dataIndex : -1; } catch (e) { i = -1; }
          if (Number.isFinite(i)) { i = Math.max(0, Math.min(list.length - 1, i)); c = Object.assign({}, c, { dataIndex: i, kLineData: list[i] }); }
        }
        this._cross = c;
        this._updateLegend(c);
        this._placePlus(c);
        // Chia nhiều ô: báo thời điểm dưới con trỏ để các ô khác hiện đường dọc cùng lúc (như TradingView). Không báo khi do ô khác đặt.
        if (this.opts.onCrosshair) this.opts.onCrosshair(c && c.kLineData && Number.isFinite(c.kLineData.timestamp) ? c.kLineData.timestamp : null);
      });
      const crossGone = () => {
        if (this._dead) return;
        this._placePlus(null);
        this._cross = null;
        this._updateLegend(null);
        if (this.opts.onCrosshair) this.opts.onCrosshair(null);
      };
      els.main.addEventListener('mouseleave', crossGone);
      // Cảm ứng: chạm để bỏ con trỏ thì thư viện cũng không báo → xem lại con trỏ của thư viện sau mỗi lần nhấc ngón (phần nội bộ 10.0.3).
      els.main.addEventListener('touchend', () => setTimeout(() => {
        let cr = null;
        try { cr = this.chart._chartStore && this.chart._chartStore.getCrosshair(); } catch (e) { cr = null; }
        if (cr && !Number.isFinite(cr.x) && this._cross) crossGone();
      }, 0), { passive: true });
      // Chuột phải trong vùng nến (opts.onPriceMenu): báo mức giá dưới con trỏ để đặt nhanh cảnh báo giá (như TradingView).
      if (this.opts.onPriceMenu && !this._ctxBound) {
        this._ctxBound = true;
        // Chuột phải vào một hình vẽ là xóa hình đó (mặc định của thư viện): đếm số hình lúc nhấn, hình mất đi thì không mở menu.
        const nOverlays = () => { try { return this.chart.getOverlays({}).length; } catch (err) { return -1; } };
        els.main.addEventListener('pointerdown', (e) => { if (e.button === 2 && this.chart) this._ovBefore = nOverlays(); }, true);
        els.main.addEventListener('contextmenu', (e) => {
          if (Date.now() - (this._ovRightAt || 0) < 800) { e.preventDefault(); return; }
          if (e.shiftKey || !this.chart || this._dead) return;
          // Lấy mức giá theo chính chỗ nhấn (không dựa vào con trỏ của thư viện: menu vừa mở che biểu đồ làm con trỏ bị xóa).
          const md = this.chart.getDom(CANDLE_PANE, 'main');
          const rb = md && md.getBoundingClientRect();
          if (!rb || e.clientX < rb.left || e.clientX > rb.right || e.clientY < rb.top || e.clientY > rb.bottom) return;
          let v = null;
          try { const r = this.chart.convertFromPixel([{ y: e.clientY - rb.top }], { paneId: CANDLE_PANE }); v = r && r[0] ? r[0].value : null; } catch (err) { v = null; }
          if (!(v > 0)) return;
          e.preventDefault();
          const before = this._ovBefore, x = e.clientX, y = e.clientY;
          setTimeout(() => {
            if (this._dead || (before >= 0 && nOverlays() < before)) return;
            this.opts.onPriceMenu({ price: v, x: x, y: y, symbol: this.symbol });
          }, 0);
        });
      }
      this.chart.subscribeAction('onIndicatorTooltipFeatureClick', (e) => this._onFeature(e));
      // Chỗ nhấn gần nhất (nút "…" trên chú thích chỉ báo mở menu tại đó; sự kiện của thư viện không kèm tọa độ).
      els.main.addEventListener('pointerdown', (e) => { this._lastPtr = { x: e.clientX, y: e.clientY }; }, true);
      this.chart.subscribeAction('onPaneDrag', () => this._onPaneDrag());
      // So sánh: đường so sánh bắt đầu cùng giá mã chính ở nến đầu vùng đang nhìn (như TradingView) → cuộn / thu phóng thì tính lại.
      this.chart.subscribeAction('onVisibleRangeChange', () => this._rebaseCompare());
      // Chia nhiều ô, "Cùng thời gian": báo mép phải đang xem (thời điểm, hay đang ở nến mới nhất) để các ô khác cuộn theo.
      this.chart.subscribeAction('onVisibleRangeChange', () => {
        if (!this.opts.onTimeRange || this._timeSyncing || this._dead) return;
        const list = this.chart.getDataList(), vr = this.chart.getVisibleRange();
        if (!list.length || !vr) return;
        const i = Math.min(list.length - 1, Math.max(0, Math.floor(vr.realTo) - 2));
        this.opts.onTimeRange({ ts: list[i].timestamp, live: vr.realTo >= list.length + 1 });
      });
      patchYZoom(this.chart);
      patchDragCapture(this.chart);
      this._legendY = null;
      this._legendTracked = patchLegendBottom(this.chart, (y) => this._placeLegendBtn(y));
      this._buildTools();
      this._buildDrawBar();
      this._buildPaneHandles();
      this._buildLegendBtn();
      this._buildCorner();
      this._buildQuickMeasure();
      this._buildAxisMenu();
      this._buildPaneMenu();
      this._bindKeys();
      this._renderAutoBtn();
      this._buildLookDom();
      this._buildTouch();
      VIEWS.add(this);
      if (VST.chartSync) VST.chartSync.start(); // tải hình vẽ của tài khoản một lần (js/chart-sync.js)
    }

    // ---------- Cài đặt giao diện (hộp "Cài đặt" kiểu TradingView, js/chart-settings.js) ----------

    _styles() {
      const base = chartStyles(this.opts.valueMarks);
      const st = this._look && LK() ? deepMerge(base, LK().styles(this._look, C, this.opts.valueMarks)) : base;
      // Kiểu "Đường": vẽ bằng kiểu vùng của thư viện nhưng nền trong suốt, nét mảnh như đường giá đóng cửa của TradingView.
      if ((this.chartType === 'line' || this.chartType === 'baseline' || CTYPE_MODES[this.chartType]) && st.candle && st.candle.area) {
        st.candle.area.backgroundColor = [{ offset: 0, color: 'rgba(0,0,0,0)' }, { offset: 1, color: 'rgba(0,0,0,0)' }];
        st.candle.area.lineSize = 2;
        if (this.chartType === 'baseline' || CTYPE_MODES[this.chartType]) { st.candle.area.lineColor = 'rgba(0,0,0,0)'; if (st.candle.area.point) st.candle.area.point = Object.assign({}, st.candle.area.point, { show: false }); }
      }
      return st;
    }

    _tzOff(ms) {
      return this._look && LK() ? LK().offset(this._look.tz, ms) : VN_OFFSET;
    }

    getLook() { return this._look ? JSON.parse(JSON.stringify(this._look)) : null; }
    lookColors() { return Object.assign({}, C); }

    // Áp thử (hộp đang mở, Hủy bỏ thì gọi lại với bản cũ).
    previewLook(look) { this._setLook(look); }

    // Ok trong hộp: áp và báo app lưu theo ô (opts.onLookChange).
    commitLook(look) {
      this._setLook(look);
      if (this.opts.onLookChange) this.opts.onLookChange(this.getLook());
    }

    openSettings(tab) {
      if (!LK() || this._dead) return;
      LK().open(this, { tab: tab });
    }

    _setLook(look) {
      const lk = LK();
      if (!lk || this._dead) return;
      const prev = this._look;
      this._look = lk.clean(look);
      const L = this._look;
      this.chart.__vstNoVals = L.status.indVals === false; // đọc trong createTooltipDataSource của chỉ báo
      this.chart.__vstNoBtns = L.status.indBtns === false; // Dòng trạng thái › bỏ "Nút của chỉ báo": chú thích không có nút
      this.chart.setStyles(this._styles());
      this._applyLegend();
      this.chart.setOffsetRightDistance(L.scales.rightGap);
      if (!prev || prev.tz !== L.tz) { try { this.chart.setTimezone(L.tz); } catch (e) { /* bỏ qua */ } }
      this._applyDecimals();
      this._applyLookDom();
      this._applySessionBreaks();
      this._applyPrevClose();
      this._applyLimits();
      this._cdOn = null; this._cdKey = null; // áp lại đồng hồ đếm ngược (setStyles ở trên có thể ghi đè; có thể vừa tắt / bật trong cài đặt)
      this._applyCountdown();
      this._applyCursor();
      this._applyAxisSide();
      this._applyPriceGap();
      this._applyPriceRange();
      if (!prev || !prev.alerts || prev.alerts.lines !== L.alerts.lines) this._drawAlertLines();
      this._queueCorner(); // nút điều hướng theo cài đặt
      this._updateLegend(null);
    }

    // Độ chính xác: theo cài đặt hoặc theo tài sản; đổi thì nạp lại dữ liệu với số chữ số mới.
    _applyDecimals() {
      const lk = LK();
      const d = lk && this._look ? lk.decimals(this._look, this._assetDecimals) : this._assetDecimals;
      if (d === this.decimals) return;
      this.decimals = d;
      this.studies.forEach((x) => this.chart.overrideIndicator({ id: indId(x.uid), precision: this._precision(S.get(x.id)) }));
      if (this.symbol && this._raw.length) {
        this._pending = this._view(this._raw);
        this.chart.setSymbol({ ticker: this.symbol, pricePrecision: this.decimals, volumePrecision: 0 });
      }
    }

    // Chữ mờ + nhấn đúp mở hộp Cài đặt (chỉ vùng nến của khung giá, không tính trục và khung chỉ báo dưới).
    _buildLookDom() {
      if (!LK()) return;
      const wm = document.createElement('div');
      wm.className = 'cst-wm';
      wm.setAttribute('aria-hidden', 'true');
      this.els.main.insertBefore(wm, this.els.main.firstChild);
      this._wm = wm;
      const dom = this.chart.getDom(CANDLE_PANE, 'main');
      if (dom) {
        dom.addEventListener('dblclick', (e) => this._dblSettings(e));
        // Cảm ứng: thư viện chặn sự kiện chuột mô phỏng nên tự nhận hai lần chạm nhanh liền nhau.
        let down = null, last = null;
        dom.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'mouse') return;
          down = e.isPrimary ? { t: e.timeStamp, x: e.clientX, y: e.clientY } : null;
          if (!e.isPrimary) last = null;
        }, true);
        dom.addEventListener('pointerup', (e) => {
          if (e.pointerType === 'mouse' || !down || !e.isPrimary) return;
          const tap = e.timeStamp - down.t < 300 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10;
          down = null;
          if (!tap) { last = null; return; }
          // Chạm vào chỗ trống khi đang chọn hình vẽ: bỏ chọn (như TradingView; thư viện không tự bỏ chọn khi chạm bằng ngón).
          const at = Date.now();
          setTimeout(() => {
            if (this._dead || this._drawing || !this._selected || (this._ovTap && this._ovTap.t >= at - 20)) return;
            this._selectOverlay(null);
          }, 0);
          if (last && e.timeStamp - last.t < 350 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30) {
            last = null;
            this._dblSettings(e, true);
          } else last = { t: e.timeStamp, x: e.clientX, y: e.clientY };
        }, true);
      }
      this._applyLookDom();
    }

    // Cảm ứng kiểu TradingView trên điện thoại. Thư viện đã có sẵn: chạm giữ = con trỏ dọc/ngang kèm nhãn giá, hai ngón = thu/phóng,
    // kéo trục thời gian / trục giá bằng ngón, chạm đúp trục giá = thang giá tự động. Thêm ở đây: chạm đúp trục thời gian = về khung mặc định,
    // kính lúp `.cs-loupe` (phóng 2 lần quanh ngón tay) khi đang vẽ hoặc kéo hình vẽ bằng ngón.
    _buildTouch() {
      const root = this.els.main;
      const xa = this.chart.getDom('x_axis_pane', 'main');
      if (xa) {
        xa.addEventListener('dblclick', () => { if (!this._dead) this.resetView(); });
        // Lăn chuột trên trục thời gian = thu/phóng theo thời gian quanh con trỏ (như TradingView; thư viện bỏ qua lăn ở trục này).
        xa.addEventListener('wheel', (e) => {
          if (this._dead || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
          e.preventDefault();
          const md = this.chart.getDom(CANDLE_PANE, 'main');
          const r = md ? md.getBoundingClientRect() : xa.getBoundingClientRect();
          const f = Math.pow(1.0015, -Math.max(-300, Math.min(300, e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY)));
          this.chart.zoomAtCoordinate(f, { x: Math.max(0, Math.min(r.width, e.clientX - r.left)), y: 0 });
        }, { passive: false });
        let down = null, last = null;
        xa.addEventListener('pointerdown', (e) => {
          if (e.pointerType !== 'mouse' && e.isPrimary) down = { t: e.timeStamp, x: e.clientX, y: e.clientY };
        }, true);
        xa.addEventListener('pointerup', (e) => {
          if (e.pointerType === 'mouse' || !down || !e.isPrimary) return;
          const tap = e.timeStamp - down.t < 300 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10;
          down = null;
          if (!tap) { last = null; return; }
          if (last && e.timeStamp - last.t < 350 && Math.abs(e.clientX - last.x) < 30) {
            last = null;
            if (!this._dead) this.resetView();
          } else last = { t: e.timeStamp, x: e.clientX };
        }, true);
      }
      const lp = document.createElement('canvas');
      lp.className = 'cs-loupe';
      lp.hidden = true;
      lp.setAttribute('aria-hidden', 'true');
      root.appendChild(lp);
      this._loupe = lp;
      const R = 56, Z = 2;
      let id = null, raf = 0, pt = null;
      const hide = () => { id = null; pt = null; lp.hidden = true; if (raf) cancelAnimationFrame(raf); raf = 0; };
      const paint = () => {
        raf = 0;
        if (!pt || this._dead) return;
        const box = root.getBoundingClientRect();
        const x = pt.x - box.left, y = pt.y - box.top;
        const dpr = window.devicePixelRatio || 1, size = R * 2;
        if (lp.width !== Math.round(size * dpr)) {
          lp.width = lp.height = Math.round(size * dpr);
          lp.style.width = lp.style.height = size + 'px';
        }
        const ctx = lp.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size, size);
        ctx.save();
        ctx.beginPath();
        ctx.arc(R, R, R - 1, 0, Math.PI * 2);
        ctx.clip();
        let bg = getComputedStyle(root).backgroundColor;
        if (!bg || bg === 'transparent' || /rgba\(.*,\s*0\)$/.test(bg)) bg = getComputedStyle(document.body).backgroundColor || '#000';
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, size, size);
        ctx.translate(R, R);
        ctx.scale(Z, Z);
        ctx.translate(-x, -y);
        root.querySelectorAll('canvas').forEach((c) => {
          if (c === lp || !c.width || c.classList.contains('ca-draw')) return;
          const r = c.getBoundingClientRect();
          if (!r.width || !r.height) return;
          try { ctx.drawImage(c, r.left - box.left, r.top - box.top, r.width, r.height); } catch (err) { /* canvas lỗi thì bỏ */ }
        });
        ctx.restore();
        ctx.strokeStyle = C.text || '#d1d4dc';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(R - 7, R); ctx.lineTo(R + 7, R);
        ctx.moveTo(R, R - 7); ctx.lineTo(R, R + 7);
        ctx.stroke();
        // Đặt trên ngón tay (không đủ chỗ thì dưới), trong khung biểu đồ; tọa độ theo khối chứa của kính lúp.
        let top = y - size - 28;
        if (top < 0) top = y + 28;
        top = Math.max(0, Math.min(box.height - size, top));
        const left = Math.max(0, Math.min(box.width - size, x - R));
        const op = lp.offsetParent, ob = op ? op.getBoundingClientRect() : box;
        const ox = op ? op.clientLeft : 0, oy = op ? op.clientTop : 0;
        lp.style.left = (box.left - ob.left - ox + left) + 'px';
        lp.style.top = (box.top - ob.top - oy + top) + 'px';
        lp.hidden = false;
      };
      root.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' || !e.isPrimary) { hide(); return; }
        id = e.pointerId;
        pt = { x: e.clientX, y: e.clientY };
      }, true);
      root.addEventListener('pointermove', (e) => {
        if (e.pointerId !== id) return;
        pt = { x: e.clientX, y: e.clientY };
        // Chỉ khi đang vẽ dở hoặc đang kéo một hình vẽ đã chọn.
        if (!this._drawing && !this._selected) { lp.hidden = true; return; }
        if (!raf) raf = requestAnimationFrame(paint);
      }, true);
      ['pointerup', 'pointercancel'].forEach((t) => root.addEventListener(t, (e) => { if (e.pointerId === id) hide(); }, true));
    }

    // Nhấn đúp vùng nến (như TradingView): trúng hình vẽ → cài đặt hình đó; trúng đường chỉ báo trên khung giá → cài đặt chỉ báo đó;
    // chỉ nền trống mới mở Cài đặt biểu đồ. Chuột: thư viện tự gọi onDoubleClick của hình (lần nhấn 1 đã chọn hình); cảm ứng: thư viện
    // không báo nhấn đúp nên lần chạm 1 chọn hình, lần chạm 2 (touch = true) mở cài đặt hình đang chọn ở đây.
    _dblSettings(e, touch) {
      if (this._dead || this._drawing || LK().isOpen()) return;
      if (touch && this._ovTap && Date.now() - this._ovTap.t < 900) {
        const id = this._ovTap.id;
        this._ovTap = null;
        setTimeout(() => this._drawingSettings(id), 0);
        return;
      }
      if (this._selected) return; // đang chọn hình mà chạm chỗ khác: lần chạm đó để bỏ chọn

      const x = e && Number.isFinite(e.clientX) ? this._priceStudyAt(e.clientX, e.clientY, touch ? 12 : 5) : null;
      if (x) { setTimeout(() => this.openStudySettings(x.uid), 0); return; }
      setTimeout(() => this.openSettings(), 0);
    }

    // Cài đặt của một hình vẽ: hình chữ → sửa chữ; còn lại → hộp Tọa độ (có nút Xóa hình vẽ).
    _drawingSettings(id) {
      const o = this.chart && this.chart.getOverlays({ id: id })[0];
      if (!o || o.groupId !== DRAW_GROUP) return;
      const t = toolOf(o.name);
      if (t && t.text) this._editText(id, false); else this.openCoords(id);
    }

    // Chỉ báo dùng trục giá (đường MA, EMA, Bollinger…) có đường đi qua gần điểm (clientX, clientY) trong tol px. → instance | null.
    _priceStudyAt(cx, cy, tol) {
      const dom = this.chart && this.chart.getDom(CANDLE_PANE, 'main');
      if (!dom || !this.chart.convertFromPixel) return null;
      const r = dom.getBoundingClientRect(), pt = { x: cx - r.left, y: cy - r.top };
      const at = (this.chart.convertFromPixel([pt], { paneId: CANDLE_PANE }) || [])[0];
      const n = this.chart.getDataList().length, idx = at && at.dataIndex;
      if (idx == null || idx < 0 || idx >= n) return null;
      let best = null, bd = tol;
      this.studies.forEach((x) => {
        const s = S.get(x.id);
        if (!s || x.hidden || x.id === 'vol' || x.pane === 'price' || !s.overlay || !this._visOk(x.vis)) return;
        const ind = this.chart.getIndicators({ id: indId(x.uid) })[0];
        if (!ind || !ind.result) return;
        s.plots.forEach((pl) => {
          if (pl.type && pl.type !== 'line') return;
          const pts = [idx - 1, idx, idx + 1].filter((i) => i >= 0 && i < n && ind.result[i] && Number.isFinite(ind.result[i][pl.key]))
            .map((i) => ({ dataIndex: i, value: ind.result[i][pl.key] }));
          if (!pts.length) return;
          const px = this.chart.convertToPixel(pts, { paneId: CANDLE_PANE }) || [];
          const d = distToPolyline(pt, px);
          if (d <= bd) { bd = d; best = x; }
        });
      });
      return best;
    }

    _applyLookDom() {
      const lk = LK();
      if (!lk || !this._look) return;
      const L = this._look;
      this.els.main.style.background = lk.background(L);
      const head = this.els.legend && this.els.legend.parentElement;
      if (head) head.classList.toggle('lk-nosym', !L.status.symbol);
      this._placeWatermark();
    }

    _placeWatermark() {
      const wm = this._wm;
      if (!wm || !this._look) return;
      const text = LK().watermarkText(this._look, this.symbol, this.tf && this.tf.label);
      wm.hidden = !text;
      if (!text) return;
      wm.textContent = text;
      wm.style.color = this._look.watermark.color || C.dim;
      const b = this.chart.getSize(CANDLE_PANE, 'main');
      if (b && b.width) {
        // Khối chứa của chữ mờ là .chart-wrap (vùng nến tính từ góc khung biểu đồ).
        const m = this.els.main;
        Object.assign(wm.style, { left: (m.offsetLeft + b.left) + 'px', top: (m.offsetTop + b.top) + 'px', width: b.width + 'px', height: b.height + 'px' });
        wm.style.fontSize = Math.round(Math.max(28, Math.min(96, b.width / Math.max(4, text.length) * 1.1))) + 'px';
      }
    }

    // Đổi giao diện sáng / tối: đọc lại màu (readColors đã chạy) rồi áp vào biểu đồ.
    _applyTheme() {
      if (this._dead) return;
      if (VST.chartDraw) Object.assign(VST.chartDraw.defaults, { color: C.accent, up: C.up, down: C.down, text: C.text });
      this.chart.setStyles(this._styles());
      this._applyLegend();
      this._applyLookDom();
      this._scheduleAuto();
    }

    // Nút ẩn / hiện tên các chỉ báo đang bật (mọi khung). Trạng thái ban đầu: opts.legendHidden; đổi → opts.onLegendChange(hidden).
    _buildLegendBtn() {
      const host = this.els.main.parentElement;
      this._legendHidden = !!this.opts.legendHidden;
      if (!host) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cs-legend-btn';
      b.addEventListener('click', (e) => { e.stopPropagation(); this.setLegendHidden(!this._legendHidden); });
      host.appendChild(b);
      this._legendBtn = b;
      this._applyLegend();
    }

    // Đặt nút ngay dưới dòng tên chỉ báo cuối của khung giá (y = đáy danh sách, px từ đỉnh khung giá).
    _placeLegendBtn(y) {
      const b = this._legendBtn;
      if (!b) return;
      const top = Math.round(this.els.main.offsetTop + Math.max(0, y) + LEGEND_GAP);
      if (top === this._legendY) return;
      this._legendY = top;
      b.style.top = top + 'px';
    }

    setLegendHidden(hidden) {
      hidden = !!hidden;
      if (hidden === this._legendHidden) return;
      this._legendHidden = hidden;
      this._applyLegend();
      if (this.opts.onLegendChange) this.opts.onLegendChange(hidden);
    }

    isLegendHidden() { return !!this._legendHidden; }

    _applyLegend() {
      if (this._dead || !this.chart) return;
      const hidden = !!this._legendHidden;
      this.chart.setStyles({ indicator: { tooltip: { showRule: hidden ? 'none' : 'always' } } });
      const b = this._legendBtn;
      if (!b) return;
      const n = this.studies.length;
      b.hidden = !n;
      b.classList.toggle('off', hidden);
      b.setAttribute('aria-pressed', hidden);
      b.setAttribute('aria-label', hidden ? 'Hiện tên ' + n + ' chỉ báo' : 'Ẩn gọn tên các chỉ báo');
      b.title = hidden ? 'Hiện danh sách ' + n + ' chỉ báo đang bật' : 'Thu gọn danh sách chỉ báo';
      b.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="' + (hidden ? 'M3 4.5L6 7.5L9 4.5' : 'M3 7.5L6 4.5L9 7.5') + '"/></svg>' +
        (hidden ? '<span>' + n + '</span>' : '');
      if (!this._legendTracked) { // không bọc được hàm vẽ: ước tính mỗi chỉ báo khung giá 1 dòng ~18px
        let rows = 0;
        try { rows = hidden ? 0 : (this.chart.getIndicators({ paneId: CANDLE_PANE }) || []).length; } catch (e) { rows = 0; }
        this._placeLegendBtn(6 + rows * 18);
      }
    }

    // Gỡ biểu đồ (bỏ ô khi đổi bố cục): hủy KLineChart và các phần tử phụ.
    destroy() {
      if (this._dead) return;
      this._dead = true;
      VIEWS.delete(this);
      clearTimeout(this._auto.timer);
      if (this._saTimer) clearInterval(this._saTimer);
      this._stopAutoAnim();
      if (this._replay) clearInterval(this._replay.timer);
      if (this._ro) this._ro.disconnect();
      [this._menu, this._auto.panel, this._auto.info, this._bar, this._rplBar, this._picker, this._settings, this._tree, this._handles, this._legendBtn].forEach((el) => { if (el && el.remove) el.remove(); });
      if (this.els.tools) this.els.tools.innerHTML = '';
      this._applying = true; // gỡ biểu đồ không tính là người dùng xóa hình
      this._auto.quiet = true;
      try { KC.dispose(this.els.main); } catch (e) { /* bỏ qua */ }
    }

    // symbol: mã đang xem; bars: dữ liệu từ data.js; tf: khung thời gian;
    // keepView: khi tự làm mới, chỉ cập nhật nến cuối / nến mới để giữ vị trí đang xem.
    setData(symbol, bars, tf, keepView) {
      if (this.chart) this.chart.__vstPos = posAccount(symbol);
      let raw = bars.map(toKline);
      if (this._replay) {
        // Đang phát lại: cùng mã + khung thì chỉ cập nhật bản đầy đủ; đổi mã / khung thì thoát phát lại.
        if (symbol === this._replay.symbol && tf === this._replay.tf) { this._replay.full = raw; this._renderReplayBar(); return; }
        clearInterval(this._replay.timer);
        this._replay = null;
        if (this._rplBar) { this._rplBar.remove(); this._rplBar = null; }
        if (this.opts.onReplayChange) this.opts.onReplayChange(false);
      }
      const same = symbol === this.symbol && tf === this.tf;
      if (!same && this._clearQuickMeasure) this._clearQuickMeasure();
      const old = this._raw;
      if (keepView && same && old.length > 1 && raw.length > 1) {
        // Ô khác vừa kéo cùng mã về xa hơn: ô này giữ đoạn của mình, kéo tới đâu nhận tới đó.
        if (raw[0].timestamp < old[0].timestamp) {
          const j = raw.findIndex((b) => b.timestamp === old[1].timestamp);
          if (j > 0) raw = [old[0]].concat(raw.slice(j));
        } else if (raw[0].timestamp > old[0].timestamp) { // đoạn cũ không nối được nữa (giá vừa điều chỉnh lại): vẽ lại từ số mới, kéo thì tải lại
          this._older.more = !!this.opts.getOlder;
          this._reloadOlder(raw);
          this._afterOlder();
          return;
        }
      }
      this._raw = raw;
      const data = this._view(raw);
      if (keepView && same && this._pushTail(data)) {
        this._updateLegend(null);
        this._scheduleAuto();
        return;
      }

      const symbolChanged = symbol !== this.symbol;
      const prevPeriod = this.tf ? periodOf(this.tf) : null;
      this.symbol = symbol;
      this.tf = tf;
      this._pending = data;
      this._older = { gen: this._older.gen, more: !!this.opts.getOlder && raw.length > 0, touched: this._older.touched && same };
      this._renderOlder();
      this._applyCountdown();
      this._applySessionBreaks();
      this._applyPrevClose();
      this._applyLimits();
      this._cancelDrawing();
      // Đổi mã hoặc độ chính xác → setSymbol; đổi khung → setPeriod. Mỗi lệnh đều nạp lại dữ liệu ngay.
      this.chart.setSymbol({ ticker: symbol, pricePrecision: this.decimals, volumePrecision: 0 });
      const period = periodOf(tf);
      if (!prevPeriod || prevPeriod.type !== period.type || prevPeriod.span !== period.span) this.chart.setPeriod(period);
      this.resetView();
      if (symbolChanged) this._restoreDrawings(); else this._applyVis();
      this._syncJarvisStudies();
      if (this.studies && this.studies.some((x) => x.vis || x.tf || (S.get(x.id) && S.get(x.id).ext))) this.setStudies(this.studies); // chỉ báo chỉ hiện ở khung phút / ngày, chỉ báo khung riêng
      this._updateLegend(null);
      this._placeWatermark();
      this._scheduleAuto();
      this._olderForDrawings();
    }

    // ---------- Nến cũ: kéo / thu nhỏ tới nến đầu thì tải tiếp, tới khi nguồn hết số ----------
    // Ghép nến cũ vào đầu mà chỗ đang xem đứng yên: thư viện tính vị trí từ nến cuối, hình vẽ neo theo thời điểm. Lúc phát lại nến thì không tải.
    _canOlder() { return !!(this._older && this._older.more && this.opts.getOlder && !this._replay && !this._dead); }

    _atLeft(n) {
      const vr = this.chart.getVisibleRange();
      return !!vr && this.chart.getDataList().length > 0 && vr.realTo > vr.realFrom && vr.realFrom <= (n || 0);
    }

    // Kiểu ít cột (Renko, Kagi…) luôn vừa hết trong khung: chỉ tải thêm khi người xem đã tự kéo / thu phóng.
    _olderWanted() { return !{ renko: 1, linebreak: 1, kagi: 1, pnf: 1, range: 1 }[this.chartType] || !!this._older.touched; }

    // Thư viện hỏi nến cũ (p = { callback }). Giữ yêu cầu tới khi có kết quả; lỗi mạng thì giữ lại để kéo tiếp hoặc bấm Thử lại.
    _loadOlder(p) {
      const o = this._older;
      o.req = { p: p, gen: o.gen };
      setTimeout(() => this._runOlder(), 0); // đợi khung nhìn đặt xong (vừa mở mã, thư viện đứng tạm ở nến đầu)
    }

    async _runOlder(force) {
      const o = this._older, req = o.req;
      if (!req || o.busy || this._dead) return;
      if (req.gen !== o.gen) { o.req = null; return; }
      if (!this._canOlder() || !this._olderWanted() || !this._atLeft()) { o.req = null; req.p.callback([], { forward: this._canOlder(), backward: false }); return; }
      if (!force && Date.now() < (o.retryAt || 0)) return;
      o.busy = true; o.err = false;
      this._renderOlder();
      let res = null;
      try { res = await this.opts.getOlder(this.symbol, this.tf, this._raw[0].timestamp / 1000); } catch (e) { res = null; }
      o.busy = false;
      if (this._dead || this._older !== o) return; // đã đổi mã / khung
      if (!res) { o.err = true; o.retryAt = Date.now() + 10000; this._renderOlder(); return; }
      if (req.gen !== o.gen || this._replay) { // biểu đồ vừa nạp lại (đổi kiểu nến, giao diện…): nến đã tải còn giữ, lần hỏi sau có ngay
        this._renderOlder();
        if (o.req && o.req.gen === o.gen) this._runOlder();
        return;
      }
      o.req = null;
      this._joinOlder(res, req.p);
    }

    // Gần tới nến đầu (còn dưới 250 nến): tải trước cho khỏi chờ. Kết quả app.js giữ, thư viện hỏi là có.
    _prefetchOlder() {
      const o = this._older;
      if (!o || o.pre || o.busy || !o.touched || !this._canOlder() || !this._atLeft(250) || Date.now() < (o.retryAt || 0) || !this._raw.length) return;
      o.pre = this._raw[0].timestamp;
      Promise.resolve(this.opts.getOlder(this.symbol, this.tf, o.pre / 1000)).catch(() => { o.pre = 0; o.retryAt = Date.now() + 10000; });
    }

    // Ghép nến cũ hơn vào chuỗi đang có → chuỗi mới, hoặc null khi không có nến nào cũ hơn. Nến đầu đang có có thể là tuần / tháng thiếu ngày
    // nên lấy theo bản mới; từ nến thứ hai giữ nguyên (kể cả nến đang chạy vừa cập nhật).
    _mergeOlder(full) {
      const cur = this._raw;
      if (!cur.length || !full.length || full[0].timestamp >= cur[0].timestamp) return null;
      if (cur.length < 2) return full;
      const j = full.findIndex((b) => b.timestamp === cur[1].timestamp);
      return j > 1 ? full.slice(0, j).concat(cur.slice(1)) : full;
    }

    _joinOlder(res, p) {
      const o = this._older;
      o.more = !!res.more; o.capped = !!res.capped; o.est = res.est || 0; o.pre = 0;
      const next = this._mergeOlder(res.bars.map(toKline)), more = { forward: this._canOlder(), backward: false };
      if (!next) { p.callback([], more); this._renderOlder(); return; }
      const list = this.chart.getDataList(), n = next.length - this._raw.length;
      const plain = !{ heikin_ashi: 1, renko: 1, linebreak: 1, kagi: 1, pnf: 1, range: 1 }[this.chartType];
      if (plain && list.length === this._raw.length && list.length > 1 && next[n + 1] && next[n + 1].timestamp === list[1].timestamp) {
        Object.assign(list[0], next[n]);
        this._raw = next;
        p.callback(next.slice(0, n), more);
        this._shiftDrawings(n);
      } else this._reloadOlder(next); // kiểu đổi dữ liệu nến: tính lại cả chuỗi (yêu cầu cũ của thư viện tự hủy khi nạp lại)
      this._afterOlder();
    }

    // Nạp lại cả chuỗi, giữ đúng chỗ đang xem (đếm từ nến cuối), kể cả khi tay đang kéo dở.
    _reloadOlder(next) {
      const st = this.chart._chartStore, n0 = this.chart.getDataList().length, vr = this.chart.getVisibleRange();
      const bs = this.chart.getBarSpace(), bar = (bs && bs.bar) || 6;
      const start = st ? st._startLastBarRightSideDiffBarCount : NaN, last = st ? st._lastBarRightSideDiffBarCount : NaN;
      this._raw = next;
      this._pending = this._view(next);
      this.chart.resetData();
      const n1 = this.chart.getDataList().length;
      if (st && Number.isFinite(start) && Number.isFinite(last) && typeof st.scroll === 'function') {
        st._startLastBarRightSideDiffBarCount = start;
        st.scroll((start - last) * bar);
      } else if (vr) this.chart.scrollToDataIndex(Math.max(0, Math.round(n1 - (n0 - vr.realTo)) - 1));
      this._shiftDrawings(n1 - n0);
    }

    // Hình vẽ còn nhớ số thứ tự nến (kênh hồi quy, hồ sơ khối lượng, số nến trong nhãn đo…): dời theo số nến vừa thêm vào đầu.
    _shiftDrawings(n) {
      if (!n) return;
      let list = [];
      try { list = this.chart.getOverlays({}) || []; } catch (e) { list = []; }
      const st = this.chart._chartStore;
      let cur = null;
      try { cur = st && st.getProgressOverlayInfo && st.getProgressOverlayInfo(); } catch (e) { cur = null; }
      if (cur && cur.overlay && list.indexOf(cur.overlay) < 0) list = list.concat([cur.overlay]);
      list.forEach((ov) => (ov.points || []).forEach((q) => { if (Number.isFinite(q.dataIndex)) q.dataIndex += n; }));
    }

    _afterOlder() {
      this._cmpBaseIdx = -1;
      if (this._bx && this.studies && this.studies.some((x) => S.get(x.id) && S.get(x.id).ext === 'bench')) { this._bx = {}; this._bxLoad(); }
      if (this.opts.onOlder && this._cmp && this._cmp.length) this.opts.onOlder();
      this._updateLegend(null);
      this._scheduleAuto();
      this._renderOlder();
      this._queueCorner();
    }

    // Tải lùi tới khi có nến ở thời điểm ts (ms) hoặc hết số, giữ chỗ đang xem. Dùng cho Đi tới ngày và hình vẽ nằm trước đoạn nến đang có.
    async _ensureSince(ts) {
      const o = this._older;
      o.want = ts; o.pre = 0;
      let next = null, res = null;
      for (let i = 0; i < 60 && this._canOlder() && this._older === o; i++) {
        const first = (next || this._raw)[0].timestamp;
        if (first <= ts || (res && !res.more)) break;
        o.wait = true; o.err = false;
        this._renderOlder();
        try { res = await this.opts.getOlder(this.symbol, this.tf, first / 1000); } catch (e) { res = null; }
        o.wait = false;
        if (this._dead || this._older !== o) return false;
        if (!res) { o.err = true; o.retryAt = Date.now() + 10000; break; }
        next = this._mergeOlder(res.bars.map(toKline)) || next;
      }
      if (this._dead || this._older !== o || this._replay) return false;
      if (res) { o.more = !!res.more; o.capped = !!res.capped; }
      next = next && this._mergeOlder(next); // ghép lại với nến cuối vừa chạy trong lúc chờ
      if (next) { this._reloadOlder(next); this._afterOlder(); }
      this._renderOlder();
      return true;
    }

    // Hình vẽ đã lưu nằm trước đoạn nến đang có (vẽ khi đã kéo về nhiều năm trước): tải tới đó để nét đứng đúng chỗ. Chỉ khung ngày trở lên.
    _olderForDrawings() {
      if (!this._canOlder() || !this._raw.length || ['minute', 'hour'].indexOf(periodOf(this.tf).type) >= 0) return;
      const J = this._jarvis(), first = this._raw[0].timestamp;
      let t = Infinity;
      loadDrawings(this.symbol).concat((J && !J.hide && J.items) || []).forEach((d) => ((d && d.points) || []).forEach((q) => { if (q && q.timestamp > 0 && q.timestamp < t) t = q.timestamp; }));
      if (t < first) this._ensureSince(t);
    }

    // Dòng nhỏ ở góc trái dưới khung nến: đang tải, lỗi (nút Thử lại), hoặc ngày đầu tiên có dữ liệu khi đã kéo tới tận cùng.
    _renderOlder() {
      const host = this.els.main.parentElement, o = this._older;
      if (!host || this._dead || !this.chart) return;
      let el = this._olderEl;
      if (!el) {
        el = this._olderEl = document.createElement('div');
        el.className = 'cs-older';
        el.setAttribute('role', 'status');
        el.hidden = true;
        el.addEventListener('pointerdown', (e) => e.stopPropagation());
        el.addEventListener('click', (e) => { if (e.target.closest('button')) { this._older.retryAt = 0; this._older.err = false; if (this._older.req) this._runOlder(true); else if (this._older.want) this._ensureSince(this._older.want); this._renderOlder(); } });
        host.appendChild(el);
      }
      const left = this._raw.length > 0 && this._atLeft();
      const kind = this._replay || !this.opts.getOlder ? '' : o.busy || o.wait ? 'busy' : o.err && (left || !o.req) ? 'err' : left && !o.more && this._raw.length ? 'end' : '';
      const key = kind + '|' + (kind === 'end' ? this._raw[0].timestamp + '|' + o.capped : '');
      el.hidden = !kind;
      if (kind) {
        const md = this.chart.getDom(CANDLE_PANE, 'main'), hb = host.getBoundingClientRect(), mr = md && md.getBoundingClientRect();
        if (mr) { el.style.left = Math.round(mr.left - hb.left + 8) + 'px'; el.style.top = Math.round(mr.bottom - hb.top - 34) + 'px'; }
      }
      if (key === this._olderKey) return;
      this._olderKey = key;
      el.classList.toggle('is-err', kind === 'err');
      el.title = kind === 'end' && o.est ? 'Giá trước 2013 có ' + o.est + ' đợt chia tách nguồn chưa điều chỉnh, mức điều chỉnh là ước tính' : '';
      el.innerHTML = kind === 'busy' ? 'Đang tải nến cũ…'
        : kind === 'err' ? 'Chưa tải được nến cũ <button type="button">Thử lại</button>'
          : kind === 'end' ? (o.capped ? 'Đã tải tối đa cho khung này, từ ' + this._fmtDay(this._raw[0].timestamp) + '. Xem xa hơn ở khung lớn hơn'
            : 'Hết dữ liệu, bắt đầu từ ' + this._fmtDay(this._raw[0].timestamp)) : '';
    }

    // Đồ thị đang có nến cũ hơn đoạn tải lúc mở: thời điểm (giây) nến đầu, để mã so sánh / chỉ số tải lùi cùng mốc. Chưa kéo thì undefined.
    olderSince() {
      const raw = this._raw, days = this.tf && this.tf.days;
      if (!raw.length || !(days > 0)) return undefined;
      return raw[0].timestamp < raw[raw.length - 1].timestamp - (days + 7) * 86400000 ? raw[0].timestamp / 1000 : undefined;
    }

    // Đoạn nến dùng cho AI Art và cảnh báo chỉ báo: đúng bề dài tải lúc mở (khung.days), để kéo về quá khứ xem không làm đổi kết quả hay chậm đi.
    _recent() {
      const raw = this._raw, n = raw.length, days = this.tf && this.tf.days;
      if (!n || !(days > 0)) return raw;
      const t = raw[n - 1].timestamp - days * 86400000;
      if (raw[0].timestamp >= t) return raw;
      let lo = 0, hi = n - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (raw[m].timestamp < t) lo = m + 1; else hi = m; }
      return raw.slice(lo);
    }

    _view(raw) {
      const t = this.chartType;
      return t === 'heikin_ashi' ? heikinAshi(raw) : t === 'renko' ? renkoOf(raw) : t === 'linebreak' ? lineBreakOf(raw, 3) : t === 'kagi' ? kagiOf(raw) : t === 'pnf' ? pnfOf(raw, 3) : t === 'range' ? rangeOf(raw) : raw;
    }

    // Thêm/cập nhật các nến từ nến cuối đang có. Trả về false nếu dữ liệu không nối tiếp được.
    _pushTail(data) {
      const list = this.chart.getDataList();
      if (!this._push || !list.length || !data.length) return false;
      const last = list[list.length - 1].timestamp;
      let i = data.length - 1;
      while (i >= 0 && data[i].timestamp > last) i--;
      if (i < 0 || data[i].timestamp !== last || data.length - i > 50) return false;
      for (; i < data.length; i++) this._push(data[i]);
      return true;
    }

    // Về khung mặc định: ~120 nến gần nhất (ít hơn trên màn hình hẹp), cuộn tới nến mới nhất.
    resetView() {
      const size = this.chart.getSize(CANDLE_PANE, 'main');
      let n = size && size.width < 500 ? 60 : 120; // theo bề rộng ô (chia nhiều ô thì ô hẹp)
      // Kiểu ít "nến" (Kagi, P&F, Renko, Ngắt 3 đường): vừa hết các cột trong khung, như TradingView.
      const cnt = this._pending && this._pending.length ? this._pending.length : this.chart.getDataList().length;
      const few = { kagi: 1, pnf: 1, renko: 1, linebreak: 1 }[this.chartType] && cnt > 0 && cnt < n;
      if (few) n = cnt + 4;
      if (size && size.width) this.chart.setBarSpace(Math.max(2, Math.min(few ? 40 : 24, size.width / n)));
      this.chart.scrollToRealTime();
      this.autoScale();
    }

    // Đếm ngược tới lúc đóng nến dưới nhãn giá cuối (như TradingView), chỉ khung phút / giờ: thư viện vẽ lại mỗi giây khi bật.
    _applyCountdown() {
      const p = this.tf ? periodOf(this.tf) : null;
      const on = !!p && (p.type === 'minute' || p.type === 'hour') && !(this._look && this._look.scales && this._look.scales.countdown === false);
      // Nhãn tên mã trên nhãn giá cuối (Cài đặt › Thang đo › "Nhãn tên mã", như TradingView).
      const sym = !!(this._look && this._look.scales && this._look.scales.symLabel);
      const key = on + '|' + sym;
      if (key === this._cdKey) return;
      this._cdKey = key;
      this._cdOn = on;
      const base = { style: 'fill', size: 10, weight: 'normal', family: 'Helvetica Neue', color: '#ffffff', paddingLeft: 4, paddingRight: 4, paddingTop: 1, paddingBottom: 3,
        borderRadius: 2, borderColor: 'transparent', borderStyle: 'solid', borderSize: 0, borderDashedValue: [2, 2] };
      this.chart.setStyles({ candle: { priceMark: { last: { extendTexts: [
        Object.assign({}, base, { show: on, position: 'below_price', updateInterval: on ? 1000 : 0 }),
        Object.assign({}, base, { show: sym, position: 'above_price', updateInterval: 0, paddingTop: 3, paddingBottom: 1 }),
      ] } } } });
    }

    // Bật / tắt / cập nhật hình ngắt phiên theo cài đặt và khung (chỉ khung phút / giờ).
    _applySessionBreaks() {
      if (!this.chart || !this.tf) return;
      const per = periodOf(this.tf);
      const on = !!(this._look && this._look.scales && this._look.scales.sessionBreaks) && (per.type === 'minute' || per.type === 'hour');
      const ext = { off: this._tzOff(Date.now()), color: alpha(C.dim || '#888888', '88') };
      const id = this._sessId;
      if (!on) { if (id) { this.chart.removeOverlay({ id: id }); this._sessId = null; } return; }
      if (id && this.chart.getOverlays({ id: id }).length) { this.chart.overrideOverlay({ id: id, extendData: ext }); return; }
      this._sessId = this.chart.createOverlay({ name: 'vstSessBreaks', groupId: 'vst_sess', paneId: CANDLE_PANE, lock: true, points: [{ timestamp: Date.now(), value: 0 }], extendData: ext });
    }

    // Giá trần / sàn: Cài đặt › Thang đo › "Giá trần / sàn" (scales.limits, mặc định bật), chỉ cổ phiếu VN ở khung phút / giờ / ngày.
    _applyLimits() {
      if (!this.chart || !this.tf) return;
      const per = periodOf(this.tf), info = window.VST && VST.universe && VST.universe.info && VST.universe.info[this.symbol];
      const on = !!info && !(this._look && this._look.scales && this._look.scales.limits === false) && (per.type === 'minute' || per.type === 'hour' || (per.type === 'day' && per.span === 1));
      const id = this._limId;
      if (!on) { if (id) { this.chart.removeOverlay({ id: id }); this._limId = null; } return; }
      const ext = { ex: info.exchange };
      if (id && this.chart.getOverlays({ id: id }).length) { this.chart.overrideOverlay({ id: id, extendData: ext }); return; }
      this._limId = this.chart.createOverlay({ name: 'vstLimits', groupId: 'vst_limits', paneId: CANDLE_PANE, lock: true, points: [{ timestamp: Date.now(), value: 0 }], extendData: ext });
    }

    _applyPrevClose() {
      if (!this.chart || !this.tf) return;
      const per = periodOf(this.tf);
      const on = !!(this._look && this._look.scales && this._look.scales.prevDayLine) && (per.type === 'minute' || per.type === 'hour');
      const ext = { off: this._tzOff(Date.now()), color: HEX.test(C.ref || '') ? C.ref : '#f0b90b' };
      const id = this._pcId;
      if (!on) { if (id) { this.chart.removeOverlay({ id: id }); this._pcId = null; } return; }
      if (id && this.chart.getOverlays({ id: id }).length) { this.chart.overrideOverlay({ id: id, extendData: ext }); return; }
      this._pcId = this.chart.createOverlay({ name: 'vstPrevClose', groupId: 'vst_prevclose', paneId: CANDLE_PANE, lock: true, points: [{ timestamp: Date.now(), value: 0 }], extendData: ext });
    }

    _countdown(p) {
      if (p && p.type === 'last_price' && p.index === 1) return this._look && this._look.scales && this._look.scales.symLabel && this._look.scales.lastLabel !== false ? String(this.symbol || '') : '';
      if (!p || p.type !== 'last_price' || !this._cdOn || this._replay || !p.data) return '';
      if (this._look && this._look.scales && this._look.scales.lastLabel === false) return '';
      const per = periodOf(this.tf);
      const span = (per.type === 'hour' ? 3600000 : 60000) * per.span;
      let end = p.data.timestamp + span;
      // Cổ phiếu / phái sinh Việt Nam: nến chạm giờ nghỉ (11:30, 14:45) thì đếm tới lúc nghỉ, không tới hết khung.
      const sym = String(this.symbol || '').toUpperCase();
      if ((VST.universe && VST.universe.info && VST.universe.info[sym]) || /^(VN30F|41I1)/.test(sym)) {
        const day = p.data.timestamp - ((p.data.timestamp + VN_OFFSET * 1000) % 86400000);
        [[9 * 60, 11 * 60 + 30], [13 * 60, 14 * 60 + 45]].forEach((ss) => {
          const a = day + ss[0] * 60000, b = day + ss[1] * 60000;
          if (p.data.timestamp >= a && p.data.timestamp < b) end = Math.min(end, b);
        });
      }
      const left = end - Date.now();
      if (!(left > 0 && left <= span)) return '';
      const t = Math.ceil(left / 1000), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
      const two = (n) => (n < 10 ? '0' : '') + n;
      return (h ? h + ':' + two(m) : two(m)) + ':' + two(sec);
    }

    // Hiện đường dọc của con trỏ tại thời điểm ts (ms) do ô khác báo; null = ẩn. Không phát lại sự kiện (không lặp giữa các ô).
    // Cuộn tới thời điểm ô khác đang xem ở mép phải (không báo lại, tránh vòng lặp giữa các ô).
    showTimeAt(p) {
      if (!this.chart || this._dead || !p || !this.chart.getDataList().length) return;
      this._timeSyncing = true;
      try {
        if (p.live) this.chart.scrollToRealTime();
        else {
          // Nến chứa thời điểm đó (nến cuối có giờ mở ≤ ts), không phải nến gần nhất: ô tuần / tháng không nhảy sang kỳ sau.
          const list = this.chart.getDataList();
          let lo = 0, hi = list.length - 1;
          while (lo < hi) { const m = (lo + hi + 1) >> 1; if (list[m].timestamp <= p.ts) lo = m; else hi = m - 1; }
          this.chart.scrollToDataIndex(lo);
        }
      } catch (e) { /* bỏ qua */ }
      clearTimeout(this._timeSyncT);
      this._timeSyncT = setTimeout(() => { this._timeSyncing = false; this._queueCorner(); }, 0);
    }

    showCrosshairAt(ts) {
      if (!this.chart || this._dead) return;
      let cross = null;
      if (ts != null && this.chart.getDataList().length) {
        let x = NaN;
        try { x = this.chart.convertToPixel([{ timestamp: ts }], { paneId: CANDLE_PANE })[0].x; } catch (e) { x = NaN; }
        const size = this.chart.getSize(CANDLE_PANE, 'main');
        if (Number.isFinite(x) && size && x >= 0 && x <= size.width) cross = { x: x, y: -10000, paneId: CANDLE_PANE };
      }
      try { this.chart.executeAction('onCrosshairChange', cross); } catch (e) { /* phiên bản thư viện khác */ }
      const i = cross ? this._indexAt(ts) : -1;
      this._updateLegend(i >= 0 ? { kLineData: this.chart.getDataList()[i], dataIndex: i } : null);
    }

    _indexAt(ts) {
      const list = this.chart.getDataList();
      let lo = 0, hi = list.length - 1;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (list[m].timestamp <= ts) lo = m; else hi = m - 1; }
      return lo;
    }

    // Thang giá tự động lại cho mọi khung (như nút A / nhấn đúp trục giá của TradingView). Dùng phần nội bộ KLineChart 10.0.3.
    autoScale() {
      const c = this.chart;
      if (!c || this._dead) return;
      let changed = false;
      try {
        (c.getDrawPanes ? c.getDrawPanes() : []).forEach((p) => {
          (p.getYAxisComponents ? p.getYAxisComponents() : []).forEach((ax) => {
            if (ax && ax.getAutoCalcTickFlag && !ax.getAutoCalcTickFlag()) { ax.setAutoCalcTickFlag(true); changed = true; }
          });
        });
        if (changed && c.layout) c.layout({ measureWidth: true, update: true, buildYAxisTick: true });
      } catch (e) { /* phiên bản thư viện khác: bỏ qua */ }
      this._queueCorner();
    }

    // Trục giá của khung giá đang do người dùng chỉnh (đã kéo / lăn trục) → thang tự động đang tắt.
    _yManual() {
      try {
        const ax = this.chart.getDrawPaneById(CANDLE_PANE).getYAxisComponents()[0];
        return !!(ax && ax.getAutoCalcTickFlag && !ax.getAutoCalcTickFlag());
      } catch (e) { return false; }
    }

    // Góc dưới khung giá (như TradingView): nút A ở chân trục giá khi thang tự động đang tắt, nút » tới nến mới nhất khi đã cuộn xa.
    _buildCorner() {
      const host = this.els.main.parentElement;
      if (!host || !this.chart) return;
      const a = document.createElement('button');
      a.type = 'button';
      a.className = 'cs-corner cs-auto';
      a.textContent = 'A';
      a.title = 'Bật lại thang giá tự động (đang tắt vì đã kéo trục giá). Nhấn đúp trục giá cũng được';
      a.setAttribute('aria-label', 'Thang giá tự động');
      a.hidden = true;
      const g = document.createElement('button');
      g.type = 'button';
      g.className = 'cs-corner cs-latest';
      g.innerHTML = icon('M4 5l5 5-5 5M10 5l5 5-5 5') + '<span class="sr-only">Tới nến mới nhất</span>';
      g.title = 'Tới nến mới nhất';
      g.hidden = true;
      [a, g].forEach((b) => { b.addEventListener('pointerdown', (e) => e.stopPropagation()); host.appendChild(b); });
      a.addEventListener('click', (e) => { e.stopPropagation(); this.autoScale(); });
      g.addEventListener('click', (e) => { e.stopPropagation(); if (!this._dead) this.chart.scrollToRealTime(250); setTimeout(() => this._queueCorner(), 300); });
      this._cornerA = a;
      this._cornerG = g;
      // Nút điều hướng ở chân khung nến (như TradingView): thu nhỏ, phóng to, cuộn trái / phải, về khung mặc định.
      const nav = document.createElement('div');
      nav.className = 'cs-navbar';
      nav.setAttribute('role', 'toolbar');
      nav.setAttribute('aria-label', 'Điều hướng biểu đồ');
      nav.innerHTML = [['out', '−', 'Thu nhỏ'], ['in', '+', 'Phóng to'], ['left', '‹', 'Cuộn sang trái'], ['right', '›', 'Cuộn sang phải'], ['reset', '⟲', 'Về khung nhìn mặc định (Alt+R)']]
        .map((b) => '<button type="button" data-nav="' + b[0] + '" title="' + b[2] + '" aria-label="' + b[2] + '">' + b[1] + '</button>').join('');
      nav.addEventListener('pointerdown', (e) => e.stopPropagation());
      nav.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-nav]');
        if (!b || this._dead) return;
        e.stopPropagation();
        const sz = this.chart.getSize(CANDLE_PANE, 'main'), w = (sz && sz.width) || 400;
        switch (b.dataset.nav) {
          case 'out': this.chart.zoomAtCoordinate(0.8, { x: w / 2, y: 0 }, 150); break;
          case 'in': this.chart.zoomAtCoordinate(1.25, { x: w / 2, y: 0 }, 150); break;
          case 'left': this.chart.scrollByDistance(w * 0.25, 150); break;
          case 'right': this.chart.scrollByDistance(-w * 0.25, 150); break;
          case 'reset': this.resetView(); break;
        }
      });
      host.appendChild(nav);
      this._navBar = nav;
      const upd = () => this._queueCorner();
      this.chart.subscribeAction('onVisibleRangeChange', upd);
      const touch = () => { this._older.touched = true; };
      ['pointerdown', 'wheel', 'touchstart'].forEach((t) => host.addEventListener(t, touch, { passive: true, capture: true }));
      ['pointerup', 'wheel', 'dblclick', 'touchend'].forEach((t) => this.els.main.addEventListener(t, upd, { passive: true }));
      window.addEventListener('pointerup', upd, { passive: true });
      window.addEventListener('resize', upd);
      upd();
    }

    _queueCorner() {
      if (this._cornerRaf || !this._cornerA) return;
      this._cornerRaf = requestAnimationFrame(() => { this._cornerRaf = 0; this._placeCorner(); });
    }

    _placeCorner() {
      const a = this._cornerA, g = this._cornerG, host = this.els.main.parentElement;
      if (!a || !host || this._dead || !this.chart) return;
      this._renderOlder();
      if (this._older.req) this._runOlder(); // lần trước lỗi mạng: kéo tiếp thì thử lại (cách nhau ≥ 10 giây)
      else this._prefetchOlder();
      const yd = this.chart.getDom(CANDLE_PANE, 'yAxis'), md = this.chart.getDom(CANDLE_PANE, 'main');
      if (!yd || !md) { a.hidden = g.hidden = true; return; }
      const hb = host.getBoundingClientRect(), yr = yd.getBoundingClientRect(), mr = md.getBoundingClientRect();
      a.hidden = !this._yManual() || yr.width < 20 || !!this._maxPane;
      if (!a.hidden) {
        // Ô góc dưới trục giá, ngang trục thời gian (như TradingView), để nút không che nhãn giá cuối ở đáy trục giá.
        const xd = this.chart.getDom('x_axis_pane', 'main'), xr = xd && xd.getBoundingClientRect();
        a.style.left = Math.round(yr.left - hb.left + (yr.width - 22) / 2) + 'px';
        a.style.top = Math.round(xr && xr.height >= 18 ? xr.top - hb.top + (xr.height - 22) / 2 : yr.bottom - hb.top - 26) + 'px';
      }
      const nav = this._navBar, mode = (this._look && this._look.nav && this._look.nav.mode) || 'hover';
      if (nav) {
        nav.hidden = mode === 'none' || !!this._replay;
        nav.classList.toggle('always', mode === 'always');
        if (!nav.hidden) { nav.style.left = Math.round(mr.left - hb.left + mr.width / 2) + 'px'; nav.style.top = Math.round(mr.bottom - hb.top - 40) + 'px'; }
      }
      const n = this.chart.getDataList().length, vr = this.chart.getVisibleRange();
      g.hidden = !(n && vr && vr.realTo < n - 1) || !!this._replay || !!this._maxPane;
      if (!g.hidden) {
        g.style.left = Math.round(mr.right - hb.left - 34) + 'px';
        g.style.top = Math.round(mr.bottom - hb.top - 32) + 'px';
      }
    }

    // Nút "+" ở đầu trục giá, ngang đường con trỏ (như TradingView): nhấn mở menu giá tại mức đó (vẽ đường ngang, cảnh báo, …).
    // Cảm ứng: chạm biểu đồ để hiện con trỏ rồi chạm "+", nên trên điện thoại cũng mở được menu giá (không có chuột phải).
    _placePlus(c) {
      if (!this.opts.onPriceMenu || this._dead || !this.chart) return;
      const host = this.els.main.parentElement;
      if (!host) return;
      let b = this._plus;
      if (!b) {
        b = document.createElement('button');
        b.type = 'button';
        b.className = 'cs-corner cs-plus';
        b.textContent = '+';
        b.title = 'Menu tại mức giá này: vẽ đường ngang, đặt cảnh báo…';
        b.setAttribute('aria-label', 'Menu tại mức giá con trỏ');
        b.hidden = true;
        b.addEventListener('pointerdown', (e) => e.stopPropagation());
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          const v = this._plusPrice;
          if (!(v > 0) || this._dead) return;
          const r = b.getBoundingClientRect();
          this.opts.onPriceMenu({ price: v, x: r.right + 2, y: r.top, symbol: this.symbol });
        });
        b.addEventListener('mouseleave', () => { if (!this._cross) b.hidden = true; });
        host.appendChild(b);
        this._plus = b;
      }
      const plusOn = !(this._look && this._look.scales && this._look.scales.plusBtn === false); // Cài đặt › Thang đo › Nút "+"
      const ok = plusOn && c && c.paneId === CANDLE_PANE && Number.isFinite(c.y) && !this._drawing && !this._maxPane;
      if (!plusOn) { b.hidden = true; return; }
      if (!ok) {
        // Con trỏ chuột vừa rời vùng nến sang chính nút "+": giữ nút để còn bấm được.
        clearTimeout(this._plusT);
        this._plusT = setTimeout(() => { if (this._plus && !this._plus.matches(':hover') && !(this._cross && this._cross.paneId === CANDLE_PANE)) this._plus.hidden = true; }, 60);
        return;
      }
      const md = this.chart.getDom(CANDLE_PANE, 'main');
      if (!md) return;
      let v = null;
      try { const r = this.chart.convertFromPixel([{ y: c.y }], { paneId: CANDLE_PANE }); v = r && r[0] ? r[0].value : null; } catch (e) { v = null; }
      if (!(v > 0)) { b.hidden = true; return; }
      this._plusPrice = v;
      const hb = host.getBoundingClientRect(), mr = md.getBoundingClientRect();
      b.hidden = false;
      b.style.left = Math.round(mr.right - hb.left - 24) + 'px';
      b.style.top = Math.round(mr.top - hb.top + c.y - 11) + 'px';
    }

    // Phóng vùng chọn (công cụ kính lúp của TradingView): bật nút rồi kéo qua đoạn nến → biểu đồ phóng vừa đoạn đó. Dùng một lần rồi tắt.
    _zoomSelOn(on) {
      this._zoomSel = !!on;
      if (on) { this._cancelDrawing(); this._buildZoomSel(); }
      if (this._zsBox) this._zsBox.hidden = true;
      this.els.main.classList.toggle('cs-zoomsel', !!on);
      this._renderTools();
    }

    _buildZoomSel() {
      if (this._zsBound || !this.chart) return;
      this._zsBound = true;
      const root = this.els.main;
      const box = document.createElement('div');
      box.className = 'cs-zs-box';
      box.hidden = true;
      root.appendChild(box);
      this._zsBox = box;
      let x0 = null;
      const mainRect = () => { const d = this.chart.getDom(CANDLE_PANE, 'main'); return d ? d.getBoundingClientRect() : null; };
      const start = (cx, cy, e) => {
        if (!this._zoomSel || this._dead) return;
        const r = mainRect();
        if (!r || cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return;
        e.preventDefault(); e.stopPropagation();
        x0 = cx;
        const hr = (box.offsetParent || root).getBoundingClientRect();
        Object.assign(box.style, { left: (cx - hr.left) + 'px', width: '0px', top: (r.top - hr.top) + 'px', height: r.height + 'px' });
        box.hidden = false;
      };
      const move = (cx, e) => {
        if (x0 == null) return;
        e.preventDefault(); e.stopPropagation();
        const hr = (box.offsetParent || root).getBoundingClientRect();
        box.style.left = (Math.min(x0, cx) - hr.left) + 'px';
        box.style.width = Math.abs(cx - x0) + 'px';
      };
      const end = (cx, e) => {
        if (x0 == null) return;
        e.preventDefault(); e.stopPropagation();
        const a = x0; x0 = null;
        box.hidden = true;
        const r = mainRect();
        if (r && Math.abs(cx - a) > 8) {
          try {
            const pts = this.chart.convertFromPixel([{ x: Math.min(a, cx) - r.left }, { x: Math.max(a, cx) - r.left }], { paneId: CANDLE_PANE });
            const n = this.chart.getDataList().length;
            const i0 = Math.max(0, Math.round(pts[0].dataIndex)), i1 = Math.min(n - 1, Math.round(pts[1].dataIndex));
            if (i1 - i0 >= 2) {
              this.chart.setBarSpace(Math.max(1, Math.min(60, r.width / (i1 - i0 + 1))));
              this.chart.scrollToDataIndex(i1);
            }
          } catch (err) { /* bỏ qua */ }
        }
        this._zoomSelOn(false);
        this._queueCorner();
      };
      root.addEventListener('mousedown', (e) => { if (e.button === 0) start(e.clientX, e.clientY, e); }, true);
      window.addEventListener('mousemove', (e) => move(e.clientX, e), true);
      window.addEventListener('mouseup', (e) => end(e.clientX, e), true);
      root.addEventListener('touchstart', (e) => { if (e.touches.length === 1) start(e.touches[0].clientX, e.touches[0].clientY, e); }, { capture: true, passive: false });
      window.addEventListener('touchmove', (e) => { if (x0 != null && e.touches.length === 1) move(e.touches[0].clientX, e); }, { capture: true, passive: false });
      window.addEventListener('touchend', (e) => { if (x0 != null) end(e.changedTouches[0].clientX, e); }, { capture: true, passive: false });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this._zoomSel) { x0 = null; this._zoomSelOn(false); } });
    }

    // Đo nhanh như TradingView: giữ Shift rồi nhấn vào vùng nến, rê chuột để đo (chênh giá, %, số nến, số ngày), nhấn lần nữa để dừng,
    // nhấn thêm lần nữa (hoặc Esc) thì bỏ. Hình đo tạm, không lưu, không vào hoàn tác.
    _buildQuickMeasure() {
      const root = this.els.main;
      if (!root || !this.chart) return;
      const QM = 'vst_qmeasure';
      this._qm = null; // { id, a, live }
      const md = () => this.chart.getDom(CANDLE_PANE, 'main');
      const pointAt = (e) => {
        const d = md();
        if (!d) return null;
        const r = d.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;
        if (x < 0 || y < 0 || x > r.width || y > r.height) return null;
        let p = null;
        try { p = this.chart.convertFromPixel([{ x: x, y: y }], { paneId: CANDLE_PANE })[0]; } catch (err) { p = null; }
        if (!p || !Number.isFinite(p.value)) return null;
        const list = this.chart.getDataList();
        if (p.timestamp == null && Number.isFinite(p.dataIndex) && list.length) {
          const i = Math.max(0, Math.min(list.length - 1, p.dataIndex));
          p.timestamp = list[i].timestamp + (p.dataIndex - i) * (list.length > 1 ? list[list.length - 1].timestamp - list[list.length - 2].timestamp : 86400000);
        }
        return { timestamp: p.timestamp, dataIndex: p.dataIndex, value: p.value };
      };
      const clear = () => {
        if (!this._qm) return;
        try { this.chart.removeOverlay({ id: this._qm.id }); } catch (err) { /* bỏ qua */ }
        this._qm = null;
      };
      this._clearQuickMeasure = clear;
      root.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || this._dead) return;
        const q = this._qm;
        if (q && q.live) { // nhấn lần 2: dừng đo, giữ hình
          const p = pointAt(e);
          if (p) this.chart.overrideOverlay({ id: q.id, points: [q.a, p] });
          q.live = false;
          e.preventDefault(); e.stopPropagation();
          return;
        }
        if (q) { clear(); if (!e.shiftKey) return; }
        if (!e.shiftKey || this._drawing) return;
        const a = pointAt(e);
        if (!a) return;
        e.preventDefault(); e.stopPropagation();
        const id = this.chart.createOverlay({ name: 'vstMeasure', groupId: QM, paneId: CANDLE_PANE, points: [a, a], lock: true, mode: 'normal' });
        if (id) this._qm = { id: id, a: a, live: true };
      }, true);
      root.addEventListener('mousemove', (e) => {
        const q = this._qm;
        if (!q || !q.live) return;
        const p = pointAt(e);
        if (p) this.chart.overrideOverlay({ id: q.id, points: [q.a, p] });
      });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this._qm) clear(); });
    }

    // Chuột phải vào hình vẽ: mở menu của hình (như TradingView) thay vì thư viện xóa luôn hình đó.
    _onOverlayRight(e) {
      if (e && e.preventDefault) e.preventDefault();
      const o = e && e.overlay;
      if (!o || this._dead) return;
      this._ovRightAt = Date.now();
      const box = this.els.main.getBoundingClientRect();
      const r = this.chart.getDom(o.paneId || CANDLE_PANE, 'main');
      const pb = r ? r.getBoundingClientRect() : box;
      const x = Number.isFinite(e.x) ? pb.left + e.x : box.left + box.width / 2;
      const y = Number.isFinite(e.y) ? pb.top + e.y : box.top + 40;
      const id = o.id;
      setTimeout(() => this._drawMenu(id, x, y), 0);
    }

    _drawMenu(id, x, y) {
      const o = this.chart.getOverlays({ id: id })[0];
      if (!o) return;
      const t = toolOf(o.name), lv = this._lineLevel(o);
      const jv = o.groupId === AUTO_GROUP && /^jv:/.test((o.extendData && o.extendData.src) || '');
      const cur = () => this.chart.getOverlays({ id: id })[0], mine = () => this._own(cur()); // hình AI Art / Jarvis: sửa thì thành hình vẽ của người dùng
      const items = [];
      if (t && t.text) items.push({ label: 'Sửa chữ', run: () => { const c = cur(); if (c) this._editText(c.id, false); } });
      // Đường xu hướng: kéo dài như TradingView (không / sang phải / hai phía) = đổi giữa đoạn thẳng, tia, đường thẳng.
      const EXT = { segment: 'Không kéo dài', rayLine: 'Kéo dài sang phải', straightLine: 'Kéo dài hai phía' };
      if (EXT[o.name] && o.points && o.points.length >= 2) {
        Object.keys(EXT).forEach((n) => items.push({ label: EXT[n], checked: o.name === n, run: () => this._extendLine(id, n) }));
      }
      const grp = this._intraTf() ? 'intra' : 'day';
      items.push({ label: grp === 'intra' ? 'Chỉ hiện ở khung phút, giờ' : 'Chỉ hiện ở khung ngày trở lên', checked: this._vis[id] === grp,
        run: () => { const c = mine(); if (c) this._setVis(c.id, this._vis[c.id] === grp ? null : grp); } });
      items.push({ label: 'Sửa tọa độ…', run: () => { const c = mine(); if (c) this.openCoords(c.id); } });
      items.push({ label: 'Nhân bản', run: () => { const c = cur(); if (c) this._clone(c); } });
      // Thứ tự hiển thị (như "Thứ tự hiển thị" của TradingView): hình chồng lên nhau thì đưa hình này lên trên / xuống dưới cùng.
      const zs = this.chart.getOverlays({ groupId: DRAW_GROUP }).map((q) => q.zLevel || 0);
      if (zs.length > 1) {
        const zmax = Math.max.apply(null, zs), zmin = Math.min.apply(null, zs), z0 = o.zLevel || 0;
        if (z0 < zmax || zs.filter((v) => v === zmax).length > 1) items.push({ label: 'Đưa lên trên cùng', run: () => { const c = cur(); if (c) { this.chart.overrideOverlay({ id: c.id, zLevel: zmax + 1 }); this._saveDrawings(); } } });
        if (z0 > zmin || zs.filter((v) => v === zmin).length > 1) items.push({ label: 'Đưa xuống dưới cùng', run: () => { const c = cur(); if (c) { this.chart.overrideOverlay({ id: c.id, zLevel: zmin - 1 }); this._saveDrawings(); } } });
      }
      items.push({ label: o.lock ? 'Mở khóa' : 'Khóa', run: () => { const k = this._own(cur()); if (k) { this.chart.overrideOverlay({ id: k.id, lock: !k.lock }); this._saveDrawings(); } } });
      if (lv != null) items.push({ label: 'Đặt cảnh báo tại mức này', run: () => { const c = cur(), v = this._lineLevel(c); if (v != null) this.opts.onLineAlert({ price: v }); } });
      else if (this._trendAlert(o)) items.push({ label: 'Đặt cảnh báo khi giá cắt đường này', run: () => { const ta = this._trendAlert(cur()); if (ta) this.opts.onLineAlert(ta); } });
      if (jv) items.push({ label: 'Ẩn mọi nét của Jarvis', run: () => VST.jarvis.set(this.symbol, { hide: true }) });
      items.push({ label: jv ? 'Xóa nét này của Jarvis' : 'Xóa', run: () => { const c = cur(); if (c) this.chart.removeOverlay({ id: c.id }); } });
      this._menuAt(items, x, y, () => this._renderDrawBar());
    }

    // Menu nổi dùng chung (chuột phải vào hình vẽ, trục giá): items = [{ label, checked?, run }]; nút cuối tách bằng đường kẻ.
    _menuAt(items, x, y, after) {
      let m = this._dmenu;
      if (!m) {
        m = document.createElement('div');
        m.className = 'sym-menu cs-dmenu';
        m.setAttribute('role', 'menu');
        m.hidden = true;
        document.body.appendChild(m);
        this._dmenu = m;
        const close = () => { m.hidden = true; };
        m.addEventListener('click', (ev) => {
          const b = ev.target.closest('button[data-i]');
          if (!b) return;
          close();
          const it = (this._menuItems || [])[+b.dataset.i];
          if (it && !this._dead) it.run();
          if (this._menuAfter) this._menuAfter();
        });
        document.addEventListener('pointerdown', (ev) => { if (!m.hidden && !m.contains(ev.target)) close(); }, true);
        document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !m.hidden) close(); });
        window.addEventListener('blur', close);
      }
      this._menuItems = items;
      this._menuAfter = after || null;
      m.innerHTML = items.map((it, i) => '<button type="button" ' + (it.checked == null ? 'role="menuitem"' : 'role="menuitemcheckbox" aria-checked="' + !!it.checked + '"') +
        ' data-i="' + i + '">' + (it.checked == null ? '' : '<span class="cs-dm-ck" aria-hidden="true">' + (it.checked ? '✓' : '') + '</span>') + it.label + '</button>').join('');
      m.hidden = false;
      const w = m.offsetWidth, h = m.offsetHeight;
      m.style.left = Math.max(4, Math.min(window.innerWidth - w - 4, x)) + 'px';
      m.style.top = Math.max(4, Math.min(window.innerHeight - h - 4, y)) + 'px';
      const f = m.querySelector('button');
      if (f) f.focus();
    }

    // Chuột phải vào khung chỉ báo riêng (cả trục của khung đó), như TradingView: cài đặt, ẩn, lên / xuống, phóng to, xóa chỉ báo đó.
    _buildPaneMenu() {
      if (!this.chart) return;
      const studyAt = (e, withAxis) => {
        const inRect = (d) => { const r = d && d.getBoundingClientRect(); return r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
        return this._subStudies().find((st) => { const id = paneOf(st.uid); return inRect(this.chart.getDom(id, 'main')) || (withAxis && inRect(this.chart.getDom(id, 'yAxis'))); });
      };
      // Nhấn đúp vào vùng khung chỉ báo: mở cài đặt chỉ báo đó (như TradingView). Nhấn đúp trục vẫn là về thang tự động.
      this.els.main.addEventListener('dblclick', (e) => {
        if (this._dead || !this.chart || this._drawing || this._selected) return;
        const x = studyAt(e, false);
        if (x) this.openStudySettings(x.uid);
      });
      // Cảm ứng: thư viện chặn sự kiện chuột mô phỏng nên tự nhận hai lần chạm nhanh vào khung chỉ báo.
      let tdown = null, tlast = null;
      this.els.main.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse') return;
        tdown = e.isPrimary ? { t: e.timeStamp, x: e.clientX, y: e.clientY } : null;
        if (!e.isPrimary) tlast = null;
      }, true);
      this.els.main.addEventListener('pointerup', (e) => {
        if (e.pointerType === 'mouse' || !tdown || !e.isPrimary) return;
        const tap = e.timeStamp - tdown.t < 300 && Math.hypot(e.clientX - tdown.x, e.clientY - tdown.y) < 10;
        tdown = null;
        if (!tap) { tlast = null; return; }
        if (tlast && e.timeStamp - tlast.t < 350 && Math.hypot(e.clientX - tlast.x, e.clientY - tlast.y) < 30) {
          tlast = null;
          if (this._dead || !this.chart || this._drawing) return;
          const x = studyAt(e, false);
          if (!x) return;
          if (this._selected) this._selectOverlay(null); // hình vẽ đang chọn ở khung giá: chạm khung chỉ báo là bỏ chọn
          setTimeout(() => this.openStudySettings(x.uid), 0);
        } else tlast = { t: e.timeStamp, x: e.clientX, y: e.clientY };
      }, true);
      this.els.main.addEventListener('contextmenu', (e) => {
        if (this._dead || !this.chart) return;
        const subs = this._subStudies();
        const x = studyAt(e, true);
        if (!x) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        this._menuAt(this._studyMenuItems(x), e.clientX, e.clientY);
      }, true);
    }

    // Menu của một chỉ báo (chuột phải khung chỉ báo, hoặc nút "…" trên chú thích của chỉ báo, cả chỉ báo trên khung giá).
    _studyMenuItems(x) {
      const subs = this._subStudies();
      const i = subs.indexOf(x), name = esc(S.label(x)), maxed = this._maxPane === paneOf(x.uid);
      const items = [
        { label: 'Cài đặt ' + name + '…', run: () => this.openStudySettings(x.uid) },
        { label: x.hidden ? 'Hiện ' + name : 'Ẩn ' + name, run: () => this.updateStudy(x.uid, { hidden: !x.hidden }) },
      ];
      if (i > 0 && !maxed) items.push({ label: 'Chuyển khung lên trên', run: () => this.moveStudy(x.uid, -1) });
      if (i >= 0 && i < subs.length - 1 && !maxed) items.push({ label: 'Chuyển khung xuống dưới', run: () => this.moveStudy(x.uid, 1) });
      if (i >= 0) items.push({ label: maxed ? 'Thu khung về như cũ' : 'Phóng to khung này', run: () => this.toggleMaxPane(x.uid) });
      const grp = this._intraTf() ? 'intra' : 'day';
      items.push({ label: grp === 'intra' ? 'Chỉ hiện ở khung phút, giờ' : 'Chỉ hiện ở khung ngày trở lên', checked: x.vis === grp,
        run: () => this.updateStudy(x.uid, { vis: x.vis === grp ? null : grp }) });
      items.push({ label: 'Thêm chỉ báo…', run: () => this.openStudyPicker() });
      const sd = S.get(x.id);
      if (!sd.custom && x.id !== 'vol') {
        // Chỉ báo đang ở khung giá → chuyển xuống khung riêng; đang ở khung riêng → chuyển lên khung giá (pane: null = chỗ mặc định).
        if (studyOnPrice(x)) items.push({ label: 'Chuyển xuống khung riêng', run: () => this.updateStudy(x.uid, { pane: sd.overlay ? 'own' : null }) });
        else items.push({ label: x.pane === 'own' ? 'Đưa về khung giá' : 'Chuyển lên khung giá', run: () => this.updateStudy(x.uid, { pane: sd.overlay ? null : 'price' }) });
      }
      const firstLine = !x.on && S.get(x.id).plots.find((pl) => pl.type === 'line' || pl.type === 'bar');
      if (firstLine) items.push({ label: 'Thêm chỉ báo trên ' + name + '…', run: () => this.openStudyPicker({ uid: x.uid, key: firstLine.key }) });
      if (window.VST && VST.studyAlerts && !x.on && !this._mtfOf(x) && this._alertPlots(x).length) items.push({ label: 'Đặt cảnh báo trên ' + name + '…', run: () => this.openStudyAlert(x.uid) });
      items.push({ label: 'Xóa ' + name, run: () => this.removeStudy(x.uid) });
      return items;
    }

    // Chuột phải vào trục giá (như TradingView): thang tự động, log, %, đảo ngược thang, về khung mặc định.
    _buildAxisMenu() {
      // Gắn vào khung chứa (đổi thang log / % thì thư viện tạo lại trục): chỉ nhận khi con trỏ nằm trên trục giá của khung giá.
      if (!this.chart) return;
      this.els.main.addEventListener('contextmenu', (e) => {
        if (this._dead) return;
        const inside = (d) => { const b = d && d.getBoundingClientRect(); return !!b && e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom; };
        const xd = this.chart.getDom('x_axis_pane', 'main');
        if (inside(xd)) { // trục thời gian
          e.preventDefault();
          e.stopImmediatePropagation();
          const md = this.chart.getDom(CANDLE_PANE, 'main'), mr = md && md.getBoundingClientRect();
          const pt = mr ? this.chart.convertFromPixel([{ x: e.clientX - mr.left, y: 0 }], { paneId: CANDLE_PANE })[0] : null;
          const ts = pt && Number.isFinite(pt.timestamp) ? pt.timestamp : null;
          const items = [
            { label: 'Về khung nhìn mặc định', run: () => this.resetView() },
            { label: 'Đi tới ngày… (Alt+G)', run: () => this.openGoTo() },
          ];
          if (ts != null) items.push({ label: 'Khóa đường dọc tại thời điểm này', run: () => this.lockVLine(ts) });
          if (this._vlockId) items.push({ label: 'Bỏ khóa đường dọc', run: () => this.lockVLine(null) });
          this._menuAt(items, e.clientX, e.clientY);
          return;
        }
        if (!inside(this.chart.getDom(CANDLE_PANE, 'yAxis'))) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const sc = this._scale || 'normal';
        const setSc = (n) => { const v = sc === n ? 'normal' : n; this.setScale(v); if (this.opts.onScaleChange) this.opts.onScaleChange(v); };
        this._menuAt([
          { label: 'Thang giá tự động', checked: !this._yManual(), run: () => this.autoScale() },
          { label: 'Thang log', checked: sc === 'logarithm', run: () => setSc('logarithm') },
          { label: 'Thang phần trăm', checked: sc === 'percentage', run: () => setSc('percentage') },
          { label: 'Chỉ số hóa về 100', checked: sc === 'indexed', run: () => setSc('indexed') },
          { label: 'Đảo ngược thang giá', checked: !!this._reverse, run: () => this.setReverse(!this._reverse) },
          { label: 'Về khung nhìn mặc định', run: () => this.resetView() },
        ], e.clientX, e.clientY);
      }, true);
    }

    // Đường dọc khóa tại một thời điểm (null = bỏ), giữ khi cuộn / đổi khung / đổi mã, không lưu.
    lockVLine(ts) {
      if (!this.chart || this._dead) return;
      if (this._vlockId) { this.chart.removeOverlay({ id: this._vlockId }); this._vlockId = null; }
      this._vlockTs = Number.isFinite(ts) ? ts : null;
      if (this._vlockTs == null) return;
      this._vlockId = this.chart.createOverlay({ name: 'vstVLock', groupId: 'vst_vlock', paneId: CANDLE_PANE, lock: true,
        points: [{ timestamp: this._vlockTs, value: 0 }], extendData: { color: C.accent } }) || null;
    }

    // Đảo ngược thang giá (giá cao ở dưới), như "Invert scale" của TradingView; chỉ trục giá, không lưu.
    setReverse(on) {
      this._reverse = !!on;
      this.chart.overrideYAxis({ paneId: CANDLE_PANE, id: this._priceAxisId(), reverse: this._reverse });
      this._queueCorner();
    }

    // Thu/phóng để thấy đúng các nến trong `days` ngày gần nhất (nút 5 năm … 1 ngày).
    setVisibleDays(days) {
      const list = this.chart.getDataList();
      const size = this.chart.getSize(CANDLE_PANE, 'main');
      if (!list.length || !size || !size.width) return;
      const since = list[list.length - 1].timestamp - days * 86400000;
      let n = 0;
      for (let i = list.length - 1; i >= 0 && list[i].timestamp > since; i--) n++;
      this.chart.setBarSpace(Math.max(1, Math.min(40, (size.width - 40) / Math.max(n, 5))));
      this.chart.scrollToRealTime();
    }

    // Số chữ số thập phân của giá (cổ phiếu VN, vàng, BTC: 2; tỷ giá: 4). Gọi trước setData.
    setPrecision(decimals) {
      this._assetDecimals = decimals;
      const lk = LK();
      const d = lk && this._look ? lk.decimals(this._look, decimals) : decimals;
      if (d === this.decimals) return;
      this.decimals = d;
      this.studies.forEach((x) => this.chart.overrideIndicator({ id: indId(x.uid), precision: this._precision(S.get(x.id)) }));
    }

    _precision(s) {
      if (s.overlay) return this.decimals;
      if (BIG[s.id]) return 0;
      if (s.min != null) return 2;
      return this.decimals > 2 ? this.decimals + 1 : 2;
    }

    // Kiểu biểu đồ: candle_solid (nến đặc), candle_stroke (nến rỗng), ohlc (thanh), area (vùng), line (đường giá đóng cửa), heikin_ashi.
    setChartType(type) {
      const types = ['candle_solid', 'candle_stroke', 'candle_up_stroke', 'ohlc', 'area', 'line', 'baseline', 'heikin_ashi', 'renko', 'linebreak', 'range'].concat(Object.keys(CTYPE_MODES));
      if (types.indexOf(type) < 0) type = 'candle_solid';
      const TR = { heikin_ashi: 1, renko: 1, linebreak: 1, kagi: 1, pnf: 1, range: 1 }; // kiểu đổi dữ liệu nến (_view)
      const prev = this.chartType, wasHa = prev !== type && (TR[prev] || TR[type]);
      this.chartType = type;
      if (prev !== type) this.chart.setStyles({ candle: { area: this._styles().candle.area } });
      this.chart.setStyles({ candle: { type: CTYPE_MODES[type] || type === 'line' || type === 'baseline' ? 'area' : TR[type] ? 'candle_solid' : type } });
      const hasCt = this.chart.getIndicators({ id: 'vst_ctype' }).length > 0;
      if (CTYPE_MODES[type]) {
        if (hasCt) this.chart.overrideIndicator({ id: 'vst_ctype', extendData: { mode: type } });
        else this.chart.createIndicator({ name: 'VST_CTYPE', id: 'vst_ctype', paneId: CANDLE_PANE, extendData: { mode: type } }, true);
      } else if (hasCt) this.chart.removeIndicator({ id: 'vst_ctype' });
      const hasBase = this.chart.getIndicators({ id: 'vst_baseline' }).length > 0;
      if (type === 'baseline' && !hasBase) this.chart.createIndicator({ name: 'VST_BASELINE', id: 'vst_baseline', paneId: CANDLE_PANE }, true);
      if (type !== 'baseline' && hasBase) this.chart.removeIndicator({ id: 'vst_baseline' });
      if (wasHa && this._raw.length) {
        this._pending = this._view(this._raw);
        this.chart.resetData();
        if ({ kagi: 1, pnf: 1 }[type] || { kagi: 1, pnf: 1 }[prev]) setTimeout(() => { if (!this._dead) this.resetView(); }, 0);
      }
    }

    // Thang giá khung chính: normal, logarithm, percentage.
    setScale(name) {
      const n = ['normal', 'logarithm', 'percentage', 'indexed'].indexOf(name) >= 0 ? name : 'normal';
      this._scale = n;
      // Chỉ trục giá (không đụng trục khối lượng cùng khung). Đổi thang tạo lại trục → đặt lại khoảng trống.
      this.chart.overrideYAxis({ paneId: CANDLE_PANE, id: this._priceAxisId(), name: n, reverse: !!this._reverse, gap: this._priceGap(), position: this._axisSide(), createRange: this._rangeFn() });
    }

    // Khoảng giá của trục giá. Cài đặt › Thang đo › "Chỉ co giãn theo giá" (`scales.priceOnly`, như "Scale price chart only" của TradingView):
    // chỉ lấy cao / thấp của nến đang xem, bỏ các chỉ báo trên khung giá. Rồi đổi sang thang log / % như thư viện (createRange gốc của từng thang).
    _rangeFn() {
      if (this._rangeCb) return this._rangeCb;
      this._rangeCb = (pr) => {
        let d = pr.defaultRange;
        if (this._look && this._look.scales && this._look.scales.priceOnly) {
          const list = pr.chart.getDataList(), vr = pr.chart.getVisibleRange();
          let lo = Infinity, hi = -Infinity;
          for (let i = Math.max(0, Math.floor(vr.from)); i < Math.min(list.length, Math.ceil(vr.to)); i++) {
            const k = list[i];
            if (k && isFinite(k.low) && isFinite(k.high)) { lo = Math.min(lo, k.low); hi = Math.max(hi, k.high); }
          }
          if (lo < hi) d = { from: lo, to: hi, range: hi - lo, realFrom: lo, realTo: hi, realRange: hi - lo, displayFrom: lo, displayTo: hi, displayRange: hi - lo };
        }
        // Kịch bản của Jarvis nằm bên phải nến cuối: nến cuối còn trong khung thì thang giá chừa chỗ cho chúng (tối đa 3/4 khoảng giá đang xem mỗi phía).
        const jv = this._jvSpan;
        if (jv && pr.chart.getVisibleRange().to >= pr.chart.getDataList().length - 1) {
          const lo = Math.max(Math.min(d.from, jv.lo), d.from - d.range * 0.75, 1e-9), hi = Math.min(Math.max(d.to, jv.hi), d.to + d.range * 0.75);
          if (lo < d.from || hi > d.to) d = { from: lo, to: hi, range: hi - lo, realFrom: lo, realTo: hi, realRange: hi - lo, displayFrom: lo, displayTo: hi, displayRange: hi - lo };
        }
        const sc = this._scale || 'normal';
        if (sc === 'logarithm') {
          // Lúc chưa có nến thư viện hỏi khoảng 0 – 10: log của 0 là âm vô cực, thư viện vẽ hỏng và kẹt luôn dù nến về sau, nên coi như 0.
          // Dải chỉ báo xuống dưới 0: lấy giá thấp nhất của nến đang xem làm đáy.
          if (d.from <= 0 && d.to > 0) {
            const list = pr.chart.getDataList(), vr = pr.chart.getVisibleRange();
            let lo = Infinity;
            for (let i = Math.max(0, Math.floor(vr.from)); i < Math.min(list.length, Math.ceil(vr.to)); i++) if (list[i] && list[i].low > 0) lo = Math.min(lo, list[i].low);
            if (lo < d.to) d = Object.assign({}, d, { from: lo, range: d.to - lo });
          }
          const lg = (v) => (v > 0 ? Math.log10(v) : 0);
          const rf = lg(d.from), rt = lg(d.to);
          if (!isFinite(rf) || !isFinite(rt)) return d;
          return { from: d.from, to: d.to, range: d.range, realFrom: rf, realTo: rt, realRange: rt - rf, displayFrom: d.from, displayTo: d.to, displayRange: d.range };
        }
        if (sc === 'indexed') { // chỉ số hóa về 100: giá / đóng cửa nến đầu vùng xem × 100
          const list = pr.chart.getDataList(), k = list[pr.chart.getVisibleRange().from];
          if (!k || !k.close) return d;
          const b = k.close, rf = (d.from / b) * 100, rt = (d.to / b) * 100;
          return { from: d.from, to: d.to, range: d.range, realFrom: rf, realTo: rt, realRange: rt - rf, displayFrom: rf, displayTo: rt, displayRange: rt - rf };
        }
        if (sc === 'percentage') {
          const list = pr.chart.getDataList(), k = list[pr.chart.getVisibleRange().from];
          if (!k) return d;
          const b = k.close, rf = b === 0 ? 0 : ((d.from - b) / b) * 100, rt = b === 0 ? 0 : ((d.to - b) / b) * 100;
          return { from: d.from, to: d.to, range: d.range, realFrom: rf, realTo: rt, realRange: rt - rf, displayFrom: rf, displayTo: rt, displayRange: rt - rf };
        }
        return d;
      };
      return this._rangeCb;
    }
    _applyPriceRange() {
      const id = this._priceAxisId && this._priceAxisId();
      if (!id || !this.chart || this._dead) return;
      const on = !!(this._look && this._look.scales && this._look.scales.priceOnly);
      if (on === this._priceOnlyOn) return;
      this._priceOnlyOn = on;
      this.chart.overrideYAxis({ paneId: CANDLE_PANE, id: id, createRange: this._rangeFn() });
    }

    // Lề trên / dưới của khung nến (Cài đặt › Thang đo › Lề, như "Lề" của TradingView): 'auto' = mặc định; có KL thì
    // lề dưới cộng thêm phần dành cho cột KL (≈ 22% chiều cao) để nến không đè lên KL.
    _priceGap() {
      const sc = (this._look && this._look.scales) || {}, vol = !!this._volOn;
      const def = vol ? PRICE_GAP_VOL : PRICE_GAP;
      const top = sc.marginTop === 'auto' || sc.marginTop == null ? def.top : sc.marginTop / 100;
      const bottom = sc.marginBottom === 'auto' || sc.marginBottom == null ? def.bottom : sc.marginBottom / 100 + (vol ? 0.22 : 0);
      return { top: top, bottom: bottom };
    }
    _applyPriceGap() {
      const id = this._priceAxisId && this._priceAxisId();
      if (!id || !this.chart || this._dead) return;
      const g = this._priceGap(), k = g.top + '/' + g.bottom;
      if (k === this._gapKey) return;
      this._gapKey = k;
      this.chart.overrideYAxis({ paneId: CANDLE_PANE, id: id, gap: g });
    }

    // Trục giá bên trái hay phải (Cài đặt › Thang đo › "Trục giá bên trái", như "Vị trí thang" của TradingView): mọi khung.
    _axisSide() { return this._look && this._look.scales && this._look.scales.axisLeft ? 'left' : 'right'; }
    _applyAxisSide() {
      if (!this.chart || this._dead) return;
      const pos = this._axisSide();
      const panes = [CANDLE_PANE].concat(this._subStudies().map((x) => paneOf(x.uid)));
      panes.forEach((pid) => {
        let axes = [];
        try { axes = this.chart.getYAxes({ paneId: pid }) || []; } catch (e) { axes = []; }
        axes.forEach((ax) => { if (ax.id !== VOL_AXIS && ax.position !== pos) this.chart.overrideYAxis({ paneId: pid, id: ax.id, position: pos }); });
      });
      this._queueCorner && this._queueCorner();
    }

    _priceAxisId() {
      const ax = this.chart.getYAxes({ paneId: CANDLE_PANE }).find((a) => a.id !== VOL_AXIS);
      return ax ? ax.id : undefined;
    }

    // Ảnh biểu đồ (kèm hình vẽ) có dải tiêu đề phía trên như ảnh chụp của TradingView: dòng mã · khung · giá của nến cuối.
    // Trả Promise<canvas>.
    _snapshotCanvas() {
      const own = this._look && (this._look.bg.c1 || this._look.bg.c2);
      // Nền: màu riêng trong cài đặt, không thì màu nền thật của trang (đi ngược lên các khung chứa, giao diện tối / sáng).
      let bg = own || '';
      for (let el = this.els.main; !bg && el; el = el.parentElement) {
        const c = getComputedStyle(el).backgroundColor;
        if (c && c !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(c)) bg = c;
      }
      bg = bg || '#ffffff';
      const url = this.chart.getConvertPictureUrl(true, 'png', bg);
      const head = this.els.legend && this.els.legend.parentElement;
      // Dòng tiêu đề: ghép chữ của từng phần (mã · khung, ngày, M / C / T / Đ…) cách nhau một khoảng trắng.
      const parts = [];
      if (head) {
        const w = document.createTreeWalker(head, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          const el = n.parentElement;
          if (el && (el.closest('[hidden]') || getComputedStyle(el).display === 'none')) continue;
          const t = n.textContent.replace(/\s+/g, ' ').trim();
          if (t) parts.push(t);
        }
      }
      const title = (parts.join(' ') || this.symbol || '').slice(0, 160);
      const color = head ? getComputedStyle(head).color : '#888';
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const w0 = this.els.main.getBoundingClientRect().width || img.width;
          const k = Math.max(1, img.width / w0), H = Math.round(30 * k);
          const c = document.createElement('canvas');
          c.width = img.width; c.height = img.height + H;
          const g = c.getContext('2d');
          g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
          g.drawImage(img, 0, H);
          g.fillStyle = color; g.textBaseline = 'middle';
          g.font = '600 ' + Math.round(13 * k) + 'px -apple-system, "Segoe UI", Roboto, sans-serif';
          g.fillText(title, Math.round(10 * k), H / 2, c.width - Math.round(140 * k));
          g.globalAlpha = 0.6; g.textAlign = 'right';
          g.font = Math.round(11 * k) + 'px -apple-system, "Segoe UI", Roboto, sans-serif';
          const d = new Date(Date.now() + VN_OFFSET * 1000).toISOString();
          g.fillText(d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) + ' ' + d.slice(11, 16), c.width - Math.round(10 * k), H / 2);
          resolve(c);
        };
        img.onerror = reject;
        img.src = url;
      });
    }

    // Ảnh PNG của biểu đồ → tải về máy (Alt+S).
    screenshot() {
      const d = new Date(Date.now() + VN_OFFSET * 1000).toISOString().slice(0, 10);
      const name = (this.symbol || 'bieu-do') + '_' + d + '.png';
      return this._snapshotCanvas().then((c) => {
        const a = document.createElement('a');
        a.href = c.toDataURL('image/png');
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
      });
    }

    // Sao chép ảnh biểu đồ vào bộ nhớ tạm (Ctrl+Alt+S như TradingView). Trả Promise<boolean>: false khi trình duyệt không cho.
    copyScreenshot() {
      if (!navigator.clipboard || typeof window.ClipboardItem !== 'function') return Promise.resolve(false);
      // ClipboardItem nhận Promise<Blob> để Safari vẫn coi là trong cử chỉ người dùng.
      const blob = this._snapshotCanvas().then((c) => new Promise((res) => c.toBlob(res, 'image/png')));
      return navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]).then(() => true, () => false);
    }

    resize() { this.chart.resize(); this._layoutHandles(); }

    // ---------- Phát lại (Bar Replay, như TradingView) ----------
    // Ẩn các nến sau một mốc rồi cho chạy lại từng nến (tay hoặc tự động) để luyện đọc biểu đồ.
    // Trong lúc phát lại, dữ liệu mới từ setData chỉ cập nhật bản đầy đủ, không làm lộ nến tương lai.
    isReplaying() { return !!this._replay; }

    _cmpBase() {
      const vr = this.chart.getVisibleRange ? this.chart.getVisibleRange() : null;
      return vr && Number.isFinite(vr.realFrom) ? Math.max(0, Math.floor(vr.realFrom)) : 0;
    }

    _rebaseCompare() {
      if (!this._cmp || !this._cmp.length || this._cmpRaf) return;
      this._cmpRaf = requestAnimationFrame(() => {
        this._cmpRaf = 0;
        if (this._dead || !this._cmp || !this._cmp.length) return;
        const base = this._cmpBase();
        if (base === this._cmpBaseIdx) return;
        this._cmpBaseIdx = base;
        this.chart.overrideIndicator({ id: 'vst_cmp', extendData: { series: this._cmp, base: base } });
      });
    }

    // So sánh: list = [{ symbol, bars, decimals }] (tối đa 3); rỗng = bỏ so sánh.
    setCompare(list) {
      const ser = (list || []).filter((x) => x && x.symbol && x.bars && x.bars.length).slice(0, CMP_MAX)
        .map((x) => ({ symbol: x.symbol, bars: x.bars.map((b) => ({ time: b.time, close: b.close })), decimals: x.decimals }));
      const id = 'vst_cmp';
      const has = this.chart.getIndicators && this.chart.getIndicators({ id: id }).length > 0;
      if (!ser.length) { if (has) this.chart.removeIndicator({ id: id }); this._cmp = []; this._cmpSig = ''; return; }
      const sig = ser.map((x) => { const l = x.bars[x.bars.length - 1]; return x.symbol + ':' + x.bars.length + ':' + l.time + ':' + l.close; }).join('|');
      if (has && sig === this._cmpSig) return; // không đổi: khỏi tính lại
      this._cmp = ser;
      this._cmpSig = sig;
      if (has) this.chart.removeIndicator({ id: id }); // tạo lại để chắc chắn tính lại với dữ liệu mới
      this._cmpBaseIdx = this._cmpBase();
      this.chart.createIndicator({ name: 'VST_CMP', id: id, paneId: CANDLE_PANE, extendData: { series: ser, base: this._cmpBaseIdx } }, true);
    }

    startReplay() {
      if (this._replay) return;
      const full = this._raw.slice();
      if (full.length < 3) return;
      const vr = this.chart.getVisibleRange ? this.chart.getVisibleRange() : null;
      const idx = replayStart(full.length, vr && vr.from, vr && vr.to);
      this._replay = { full: full, idx: idx, timer: 0, speed: 1000, symbol: this.symbol, tf: this.tf };
      this._buildReplayBar();
      this._showReplay(true);
      this._replayPick(true); // như TradingView: bắt đầu bằng việc chọn nến xuất phát
      if (this.opts.onReplayChange) this.opts.onReplayChange(true);
    }

    stopReplay() {
      const r = this._replay;
      if (!r) return;
      clearInterval(r.timer);
      this._replay = null;
      this.els.main.classList.remove('cs-rpl-pick');
      if (this._rplBar) { this._rplBar.remove(); this._rplBar = null; }
      this._raw = r.full;
      this._pending = this._view(this._raw);
      this.chart.resetData();
      this.chart.scrollToRealTime();
      this._updateLegend(null);
      this._scheduleAuto();
      if (this.opts.onReplayChange) this.opts.onReplayChange(false);
    }

    // Vẽ lại các nến đến vị trí phát lại. full = true: nạp lại toàn bộ (lùi, kéo thanh trượt);
    // false: chỉ thêm nến cuối (tiến một nến).
    _showReplay(full) {
      const r = this._replay;
      const vis = r.full.slice(0, r.idx + 1);
      this._raw = vis;
      const data = this._view(vis);
      if (full || !this._push) {
        this._pending = data;
        this.chart.resetData();
      } else {
        this._push(data[data.length - 1]);
      }
      this.chart.scrollToRealTime();
      this._updateLegend(null);
      this._scheduleAuto();
      this._renderReplayBar();
    }

    replayStep(n) {
      const r = this._replay;
      if (!r) return;
      if (r.picking) this._replayPick(false);
      const next = Math.max(1, Math.min(r.full.length - 1, r.idx + n));
      if (next === r.idx) { if (n > 0) this._replayPause(); return; }
      const forward = next === r.idx + 1;
      r.idx = next;
      this._showReplay(!forward);
      if (r.idx >= r.full.length - 1) this._replayPause();
    }

    _replayPlay() {
      const r = this._replay;
      if (!r || r.timer) return;
      if (r.picking) this._replayPick(false);
      if (r.idx >= r.full.length - 1) return;
      r.timer = setInterval(() => {
        if (this._dead || !this._replay) return;
        this.replayStep(1);
      }, r.speed);
      this._renderReplayBar();
    }

    _replayPause() {
      const r = this._replay;
      if (!r) return;
      clearInterval(r.timer);
      r.timer = 0;
      this._renderReplayBar();
    }

    _buildReplayBar() {
      const host = this.els.main.parentElement;
      if (!host) return;
      const bar = document.createElement('div');
      bar.className = 'rpl-bar';
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', 'Phát lại nến');
      bar.innerHTML =
        '<span class="rpl-title">Phát lại</span>' +
        '<button type="button" data-rpl="pick" title="Chọn nến bắt đầu: nhấn vào nến trên biểu đồ">Chọn<span class="rpl-long"> nến</span></button>' +
        '<button type="button" data-rpl="back" title="Lùi 1 nến">⏮</button>' +
        '<button type="button" data-rpl="play" title="Chạy / tạm dừng"></button>' +
        '<button type="button" data-rpl="fwd" title="Tiến 1 nến">⏭</button>' +
        '<button type="button" data-rpl="speed" title="Tốc độ"></button>' +
        '<input type="range" data-rpl="pos" min="1" step="1" aria-label="Vị trí phát lại">' +
        '<span class="rpl-date"></span>' +
        '<button type="button" data-rpl="exit" title="Thoát phát lại, hiện lại toàn bộ nến">✕</button>';
      host.appendChild(bar);
      this._rplBar = bar;
      bar.addEventListener('pointerdown', (e) => e.stopPropagation());
      bar.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-rpl]');
        if (!b || !this._replay) return;
        const a = b.dataset.rpl, r = this._replay;
        if (a === 'pick') this._replayPick(!r.picking);
        else if (a === 'back') { this._replayPause(); this.replayStep(-1); }
        else if (a === 'fwd') { this._replayPause(); this.replayStep(1); }
        else if (a === 'play') { if (r.timer) this._replayPause(); else this._replayPlay(); }
        else if (a === 'speed') {
          const i = REPLAY_SPEEDS.indexOf(r.speed);
          r.speed = REPLAY_SPEEDS[(i + 1) % REPLAY_SPEEDS.length];
          if (r.timer) { this._replayPause(); this._replayPlay(); } else this._renderReplayBar();
        } else if (a === 'exit') this.stopReplay();
      });
      bar.addEventListener('input', (e) => {
        if (e.target.dataset.rpl !== 'pos' || !this._replay) return;
        this._replayPause();
        this._replay.idx = Math.max(1, Math.min(this._replay.full.length - 1, +e.target.value || 1));
        this._showReplay(true);
      });
    }

    _renderReplayBar() {
      const r = this._replay, bar = this._rplBar;
      if (!r || !bar) return;
      bar.querySelector('[data-rpl="play"]').textContent = r.timer ? '⏸' : '▶';
      bar.querySelector('[data-rpl="play"]').classList.toggle('active', !!r.timer);
      bar.querySelector('[data-rpl="speed"]').textContent = (1000 / r.speed) + 'x';
      const pos = bar.querySelector('[data-rpl="pos"]');
      pos.max = String(r.full.length - 1);
      pos.value = String(r.idx);
      const t = r.full[r.idx] && r.full[r.idx].timestamp;
      bar.querySelector('.rpl-date').textContent = r.picking ? 'Chọn nến bắt đầu' : t ? this._fmtReplayTime(t) : '';
      bar.querySelector('[data-rpl="pick"]').classList.toggle('active', !!r.picking);
      bar.querySelector('[data-rpl="fwd"]').disabled = r.idx >= r.full.length - 1;
      bar.querySelector('[data-rpl="back"]').disabled = r.idx <= 1;
    }

    // Chọn nến bắt đầu phát lại: hiện đủ nến, nhấn vào một nến trên khung giá thì phát lại từ nến đó. on = false: thôi chọn, giữ vị trí cũ.
    _replayPick(on) {
      const r = this._replay;
      if (!r) return;
      if (on) { clearInterval(r.timer); r.timer = 0; }
      r.picking = !!on;
      this.els.main.classList.toggle('cs-rpl-pick', !!on);
      if (on) {
        this._raw = r.full;
        this._pending = this._view(r.full);
        this.chart.resetData();
        this.chart.scrollToDataIndex(Math.min(r.full.length - 1, r.idx + 20));
        this._bindReplayPick();
      } else this._showReplay(true);
      this._renderReplayBar();
    }

    _bindReplayPick() {
      if (this._rplPickBound) return;
      this._rplPickBound = true;
      let down = null;
      const at = (cx, cy) => {
        const md = this.chart.getDom(CANDLE_PANE, 'main'), rb = md && md.getBoundingClientRect();
        if (!rb || cx < rb.left || cx > rb.right || cy < rb.top || cy > rb.bottom) return null;
        try { const p = this.chart.convertFromPixel([{ x: cx - rb.left }], { paneId: CANDLE_PANE })[0]; return p && Number.isFinite(p.dataIndex) ? p.dataIndex : null; } catch (e) { return null; }
      };
      this.els.main.addEventListener('pointerdown', (e) => { const r = this._replay; down = r && r.picking ? { x: e.clientX, y: e.clientY } : null; }, true);
      this.els.main.addEventListener('pointerup', (e) => {
        const r = this._replay;
        if (!r || !r.picking || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return; // kéo để cuộn thì không tính
        down = null;
        const i = at(e.clientX, e.clientY);
        if (i == null) return;
        r.idx = Math.max(1, Math.min(r.full.length - 1, Math.round(i)));
        this._replayPick(false);
      }, true);
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this._replay && this._replay.picking) this._replayPick(false); });
    }

    _fmtReplayTime(ms) {
      const d = new Date(ms + VN_OFFSET * 1000).toISOString();
      const day = d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(2, 4);
      const p = this.tf ? periodOf(this.tf) : null;
      return p && (p.type === 'minute' || p.type === 'hour') ? day + ' ' + d.slice(11, 16) : day;
    }


    // ---------- Chỉ báo ----------

    // Cấu hình cũ dạng bật/tắt { ma20, ma50, ma200, bb, vp, vol, rsi, macd } (giữ để tương thích).
    setIndicators(on) { this.setStudies(S.fromLegacy(on, { ma20: C.ma20, ma50: C.ma50, ma200: C.ma200 })); }

    // list: [{ uid, id, params, colors, hidden }] (xem chart-studies.js). Chỉ thêm / bớt / đổi những chỉ báo thay đổi.
    setStudies(list) {
      const next = S.normalizeList(list).slice(0, MAX_STUDIES);
      const ch = this.chart;
      const nextById = {};
      next.forEach((x) => { nextById[x.uid] = x; });
      // Chỉ báo trên chỉ báo: bỏ liên kết khi nguồn không còn, nguồn cũng đang tính trên chỉ báo khác, hoặc không có đường đó.
      next.forEach((x, i) => {
        if (!x.on) return;
        const src = nextById[x.on.uid], ss = src && S.get(src.id);
        if (!src || src.on || !ss.plots.some((pl) => pl.key === x.on.key)) { const y = Object.assign({}, x); delete y.on; next[i] = y; nextById[x.uid] = y; }
      });
      // Chỗ vẽ của từng chỉ báo: khung giá, khung riêng, trục khối lượng, hoặc khung của chỉ báo nguồn (đường trên khung RSI…).
      // x.pane: 'price' = chỉ báo khung riêng chuyển lên khung giá (trục riêng ẩn), 'own' = chỉ báo trên giá chuyển sang khung riêng.
      const placeOf = (x) => {
        const src = x.on && nextById[x.on.uid];
        if (x.id === 'vol') return { pane: CANDLE_PANE, axis: VOL_AXIS, stack: true, key: 'vol' };
        if (src && studyOnPrice(x)) {
          if (src.id === 'vol') return { pane: CANDLE_PANE, axis: VOL_AXIS, stack: true, key: 'volaxis' };
          if (!studyOnPrice(src)) return { pane: paneOf(src.uid), stack: true, key: 'in:' + src.uid };
          if (src.pane === 'price') return { pane: CANDLE_PANE, axis: axisOf(src.uid), stack: true, key: 'pax:' + src.uid };
        }
        if (x.pane === 'price' && !S.get(x.id).overlay) return { pane: CANDLE_PANE, axis: axisOf(x.uid), newAxis: true, stack: true, key: 'pax' };
        return studyOnPrice(x) ? { pane: CANDLE_PANE, stack: true, key: 'candle' } : { pane: paneOf(x.uid), stack: false, key: 'own' };
      };
      const places = {};
      next.forEach((x) => { places[x.uid] = placeOf(x); });
      this._place = this._place || {};
      this._propSig = this._propSig || {};
      const prevById = {};
      // Gỡ chỉ báo phụ thuộc trước nguồn (khung của nguồn còn chỉ báo khác thì thư viện không xóa khung).
      this.studies.slice().sort((a, b) => (b.on ? 1 : 0) - (a.on ? 1 : 0)).forEach((x) => {
        prevById[x.uid] = x;
        const n = nextById[x.uid];
        if (!n || n.id !== x.id || (this._place[x.uid] && places[x.uid].key !== this._place[x.uid])) {
          ch.removeIndicator({ id: indId(x.uid) });
          if (this._place[x.uid] === 'pax') ch.removeYAxis({ id: axisOf(x.uid) }); // trục riêng của chỉ báo trên khung giá
          delete this._paneH[x.uid]; delete this._place[x.uid]; delete this._propSig[x.uid];
          if (n && n.id === x.id) delete prevById[x.uid]; // đổi chỗ vẽ: tạo lại
        }
      });
      const saved = readJson(PANE_H_KEY, {}) || {};
      // Thứ tự khung riêng theo danh sách; chỉ báo phụ thuộc tạo sau nguồn để khung nguồn đã có.
      const paneOrder = {};
      let order = 10;
      next.forEach((x) => { if (places[x.uid].key === 'own') paneOrder[x.uid] = order++; });
      next.filter((x) => !x.on).concat(next.filter((x) => x.on)).forEach((x) => {
        const s = S.get(x.id), pl = places[x.uid], src = x.on && nextById[x.on.uid];
        const on = src ? { id: src.id, params: src.params, key: x.on.key } : null;
        const srcName = src ? S.label(src) + (S.get(src.id).plots[0].key !== x.on.key ? ' › ' + (S.get(src.id).plots.find((p) => p.key === x.on.key) || {}).title : '') : '';
        const props = {
          calcParams: s.params.map((p) => x.params[p.key]).concat(on ? [JSON.stringify(on)] : []).concat(this._mtfOf(x) ? ['tf:' + this._mtfOf(x)] : []).concat(s.ext ? ['x:' + this._extInfo(s.ext, x).sig] : []), // đổi tham số nguồn / khung / số ngoài (khối ngoại, chỉ số) = tính lại
          extendData: { uid: x.uid, colors: Object.assign({}, x.colors), label: S.label(Object.assign({}, x, { tf: this._mtfOf(x) || undefined })) + (src ? ' · ' + srcName : '') + (s.ext ? this._extInfo(s.ext, x).note : ''), width: x.width || 0, on: on, mtf: this._mtfOf(x), xmap: s.ext ? this._extInfo(s.ext, x).map : undefined, xday: s.ext ? this._extInfo(s.ext, x).day : undefined },
          visible: !x.hidden && this._visOk(x.vis),
          precision: src ? this._precision(S.get(src.id)) : this._precision(s),
        };
        const sig = JSON.stringify(props);
        const old = prevById[x.uid];
        if (old && old.id === x.id) {
          if (sig !== this._propSig[x.uid]) ch.overrideIndicator(Object.assign({ id: indId(x.uid) }, props));
        } else {
          const create = Object.assign({ name: 'VSTS_' + x.id, id: indId(x.uid), paneId: pl.pane }, props);
          if (pl.axis) {
            // Khối lượng: cột ở đáy khung giá, trục riêng không hiện thang.
            if (x.id === 'vol') ch.createYAxis({ id: VOL_AXIS, paneId: CANDLE_PANE, needWidget: false, scrollZoomEnabled: false, gap: { top: 0, bottom: 0 }, createRange: volRange });
            // Chỉ báo khung riêng chuyển lên khung giá: trục riêng không hiện thang (như "Chuyển tới khung giá" của TradingView).
            if (pl.newAxis) ch.createYAxis({ id: pl.axis, paneId: CANDLE_PANE, needWidget: false, scrollZoomEnabled: false, gap: { top: 0.15, bottom: 0.15 } });
            create.yAxisId = pl.axis; // đường trên khung khối lượng (MA của KL…) / trên chỉ báo đó dùng chung trục
          }
          ch.createIndicator(create, pl.stack);
          if (pl.key === 'own') {
            const h = Math.max(PANE_H_MIN, Math.min(PANE_H_MAX, +saved[x.id] || PANE_H_DEF));
            this._paneH[x.uid] = h;
            ch.setPaneOptions({ id: pl.pane, height: h, minHeight: PANE_H_MIN });
          }
        }
        this._place[x.uid] = pl.key;
        this._propSig[x.uid] = sig;
        if (pl.key === 'own') ch.setPaneOptions({ id: paneOf(x.uid), order: paneOrder[x.uid] });
      });
      this.studies = next;
      if (this._fxWanted()) this._fxLoad(); // khối ngoại: tải số khi có chỉ báo (xong thì vẽ lại)
      this._bxLoad(); // chỉ số để so của chỉ báo RS / Tương quan
      this._paneFlags();
      if (this._axisSide() === 'left') this._applyAxisSide(); // khung chỉ báo mới tạo cũng để trục bên trái
      const volOn = next.some((x) => x.id === 'vol');
      if (volOn !== this._volOn) {
        this._volOn = volOn;
        const id = this._priceAxisId();
        if (id) ch.overrideYAxis({ paneId: CANDLE_PANE, id: id, gap: this._priceGap() });
        if (!volOn) ch.removeYAxis({ id: VOL_AXIS });
      }
      this._fitJarvisPanes();
      this._updateSubsH();
      this._applyLegend(); // số chỉ báo trên nút thu gọn
      if (this._picker && this._picker.open) this._renderPicker();
      this._scheduleAuto(); // phân kỳ vẽ thêm trên khung RSI / MACD nếu đang bật
    }

    // Khung chỉ báo riêng (không tính chỉ báo trên giá và khối lượng) theo thứ tự hiện.
    _subStudies() { return this.studies.filter((x) => !studyOnPrice(x) && x.id !== 'vol'); }

    // Khung biểu đồ cao thêm theo tổng chiều cao các khung chỉ báo (trang được cuộn khi nhiều chỉ báo).
    _updateSubsH() {
      const subs = this._subStudies().reduce((h, x) => h + (this._paneH[x.uid] || PANE_H_DEF), 0);
      this.els.main.style.setProperty('--subs-h', subs + 'px');
      this._layoutHandles();
    }

    // Khung của chỉ báo Jarvis bật cao bằng khung chỉ báo người dùng đang mở ngay trên nó (chưa mở khung nào thì cao mặc định), không lấy cỡ cũ đã lưu
    // của cùng loại chỉ báo, để hai khung luôn bằng nhau. Người dùng kéo chính khung Jarvis thì giữ cỡ đã kéo (khóa 'jv:<loại>').
    _fitJarvisPanes() {
      const hs = jarvisPaneH(this._subStudies(), this._paneH, readJson(PANE_H_KEY, {}));
      Object.keys(hs).forEach((uid) => {
        if (this._paneH[uid] === hs[uid]) return;
        this._paneH[uid] = hs[uid];
        this.chart.setPaneOptions({ id: paneOf(uid), height: hs[uid], minHeight: PANE_H_MIN });
      });
    }

    _savePaneH(x, h) {
      const all = readJson(PANE_H_KEY, {}) || {};
      all[(/^jv_/.test(x.uid) ? 'jv:' : '') + x.id] = Math.round(h);
      writeJson(PANE_H_KEY, all);
    }

    // Kéo vạch ngăn có sẵn của thư viện (mảnh 7px) → ghi lại chiều cao mới.
    _onPaneDrag() {
      this._subStudies().forEach((x) => {
        const o = this.chart.getPaneOptions(paneOf(x.uid));
        if (o && o.height && Math.abs(o.height - (this._paneH[x.uid] || 0)) >= 1) { this._paneH[x.uid] = o.height; this._savePaneH(x, o.height); }
      });
      this._fitJarvisPanes();
      this._layoutHandles();
    }

    // Tay kéo rộng (dễ chạm trên điện thoại) nằm trên vạch ngăn phía trên mỗi khung chỉ báo:
    // kéo lên = khung chỉ báo cao hơn, kéo xuống = thấp hơn. Chiều cao lưu theo loại chỉ báo.
    _buildPaneHandles() {
      const host = this.els.main.parentElement;
      if (!host) return;
      const box = document.createElement('div');
      box.className = 'cs-handles';
      host.appendChild(box);
      this._handles = box;
      let drag = null;
      box.addEventListener('pointerdown', (e) => {
        const h = e.target.closest('.cs-resize');
        if (!h) return;
        const x = this.studies.find((s) => s.uid === h.dataset.uid);
        if (!x) return;
        e.preventDefault();
        const cand = this.chart.getSize(CANDLE_PANE);
        drag = { el: h, x: x, y: e.clientY, h: this._paneH[x.uid] || PANE_H_DEF, room: cand ? cand.height - 120 : 200, id: e.pointerId };
        try { h.setPointerCapture(e.pointerId); } catch (err) { /* bỏ qua */ }
        h.classList.add('on');
      });
      box.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        e.preventDefault();
        const nh = paneHeightFor(drag.h, drag.y - e.clientY, drag.room);
        if (nh === this._paneH[drag.x.uid]) return;
        this._paneH[drag.x.uid] = nh;
        this.chart.setPaneOptions({ id: paneOf(drag.x.uid), height: nh });
        this._updateSubsH();
      });
      const end = (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        drag.el.classList.remove('on');
        const h = this._paneH[drag.x.uid] || PANE_H_DEF;
        if (h !== drag.h) { this._savePaneH(drag.x, h); this._fitJarvisPanes(); this._updateSubsH(); } // chỉ chạm vào tay kéo thì không ghi cỡ
        drag = null;
        this._layoutHandles();
      };
      box.addEventListener('pointerup', end);
      box.addEventListener('pointercancel', end);
      if (window.ResizeObserver) {
        this._ro = new ResizeObserver(() => requestAnimationFrame(() => { this._layoutHandles(); this._placeWatermark(); }));
        this._ro.observe(this.els.main);
      }
    }

    _layoutHandles() {
      const box = this._handles;
      if (!box || this._dead) return;
      const subs = this._subStudies();
      const top0 = this.els.main.offsetTop, left0 = this.els.main.offsetLeft;
      const html = [];
      subs.forEach((x) => {
        const b = this.chart.getSize(paneOf(x.uid));
        const m = this.chart.getSize(paneOf(x.uid), 'main');
        if (!b || !b.height) return;
        html.push('<div class="cs-resize" data-uid="' + esc(x.uid) + '" role="separator" aria-orientation="horizontal" title="Kéo để đổi chiều cao khung ' +
          esc(S.label(x)) + '" style="top:' + Math.round(top0 + b.top) + 'px;left:' + Math.round(left0 + (m ? m.left : 0)) + 'px;width:' +
          Math.round(m ? m.width : b.width) + 'px"></div>');
      });
      const s = html.join('');
      if (box.innerHTML !== s && !box.querySelector('.cs-resize.on')) box.innerHTML = s;
      else if (box.querySelector('.cs-resize.on')) {
        // Đang kéo: chỉ dời vị trí, giữ phần tử đang bắt con trỏ.
        subs.forEach((x) => {
          const el = box.querySelector('.cs-resize[data-uid="' + x.uid + '"]');
          const b = this.chart.getSize(paneOf(x.uid));
          if (el && b) el.style.top = Math.round(top0 + b.top) + 'px';
        });
      }
    }

    getStudies() { return this.studies.map((x) => JSON.parse(JSON.stringify(x))); }

    _commitStudies(list, edit) {
      this.setStudies(list);
      if (this.opts.onStudiesChange) this.opts.onStudiesChange(this.getStudies());
      this._pushHistory(null, !!edit);
      if (this.studies.filter((x) => /^jv_/.test(x.uid)).length > jarvisRoom(this.studies)) this._syncJarvisStudies(); // vừa bật thêm chỉ báo của mình: chỉ báo Jarvis nhường chỗ
      this._renderTools();
    }

    // Thay chỉ báo của người dùng bằng bản theo tài khoản (js/chart-prefs.js, sửa ở máy khác). Chỉ báo Jarvis tính lại chỗ như thường.
    // Mọi bước hoàn tác cũ mang chỉ báo mới: Ctrl+Z một nét vẽ không gọi lại bộ chỉ báo cũ.
    replaceStudies(list) {
      this.setStudies((list || []).filter((x) => !/^jv_/.test(x.uid)));
      this._syncJarvisStudies();
      const h = this._history;
      if (h && h.stack.length) {
        const s = this.getStudies(), stack = [];
        let index = 0;
        h.stack.forEach((json, i) => {
          const e = JSON.parse(json), next = JSON.stringify({ d: Array.isArray(e) ? e : e.d || [], s: s });
          if (stack[stack.length - 1] !== next) stack.push(next);
          if (i === h.index) index = stack.length - 1;
        });
        this._history = { stack: stack, index: index };
      }
      this._renderTools();
    }

    addStudy(id, on) {
      if (this.studies.length >= MAX_STUDIES) return null; // nơi gọi báo "Tối đa …" ngay trên nút (không dùng hộp thoại chặn trang)
      const x = S.create(id, this.studies);
      if (!x) return null;
      if (on && S.hasSource(S.get(id)) && this.studies.some((y) => y.uid === on.uid && !y.on)) x.on = { uid: on.uid, key: on.key };
      this._commitStudies(this.studies.concat([x]));
      return x.uid;
    }

    removeStudy(uid) { this._commitStudies(this.studies.filter((x) => x.uid !== uid)); }

    updateStudy(uid, patch) {
      const edit = !(patch && Object.keys(patch).length === 1 && 'hidden' in patch); // đổi tham số / màu liên tục: gộp một bước hoàn tác
      this._commitStudies(this.studies.map((x) => (x.uid === uid ? Object.assign({}, x, patch) : x)), edit);
    }

    _onFeature(e) {
      const uid = e && e.indicator && e.indicator.extendData && e.indicator.extendData.uid;
      const x = uid && this.studies.find((s) => s.uid === uid);
      if (!x) return;
      const id = e.feature && e.feature.id;
      if (id === 'vst_vis') this.updateStudy(uid, { hidden: !x.hidden });
      else if (id === 'vst_set') this.openStudySettings(uid);
      else if (id === 'vst_del') this.removeStudy(uid);
      else if (id === 'vst_up') this.moveStudy(uid, -1);
      else if (id === 'vst_down') this.moveStudy(uid, 1);
      else if (id === 'vst_max') this.toggleMaxPane(uid);
      else if (id === 'vst_more') { const p = this._lastPtr || { x: 100, y: 100 }; this._menuAt(this._studyMenuItems(x), p.x, p.y + 8); }
    }

    // Đổi chỗ khung chỉ báo riêng với khung liền trên (dir -1) / liền dưới (dir 1), như nút mũi tên của TradingView.
    moveStudy(uid, dir) {
      const subs = this._subStudies().map((x) => x.uid);
      const i = subs.indexOf(uid), j = i + dir;
      if (i < 0 || j < 0 || j >= subs.length) return;
      const list = this.studies.slice();
      const a = list.findIndex((x) => x.uid === uid), b = list.findIndex((x) => x.uid === subs[j]);
      const t = list[a]; list[a] = list[b]; list[b] = t;
      this._commitStudies(list);
    }

    // Phóng một khung chỉ báo ra cả biểu đồ (ẩn khung giá và khung khác) / thu lại, như "Maximize pane" của TradingView. Không lưu.
    toggleMaxPane(uid) {
      const id = paneOf(uid);
      const prev = this._maxPane;
      if (prev) { try { this.chart.setPaneOptions({ id: prev, state: 'normal' }); } catch (e) { /* khung đã bỏ */ } }
      this._maxPane = prev === id ? null : id;
      if (this._maxPane) this.chart.setPaneOptions({ id: id, state: 'maximize' });
      const host = this.els.main.parentElement;
      if (host) host.classList.toggle('cs-maxed', !!this._maxPane);
      this._paneFlags();
      this._queueCorner();
    }

    // Ghi vị trí từng khung chỉ báo riêng vào extendData để chú thích hiện đúng nút lên / xuống / phóng to.
    _paneFlags() {
      const subs = this._subStudies();
      if (this._maxPane && !subs.some((x) => paneOf(x.uid) === this._maxPane)) {
        this._maxPane = null;
        const host = this.els.main.parentElement;
        if (host) host.classList.remove('cs-maxed');
      }
      subs.forEach((x, i) => {
        const ind = this.chart.getIndicators({ id: indId(x.uid) })[0];
        if (!ind) return;
        const pane = { up: i > 0, down: i < subs.length - 1, max: this._maxPane === paneOf(x.uid) };
        const cur = ind.extendData && ind.extendData.pane;
        if (cur && cur.up === pane.up && cur.down === pane.down && cur.max === pane.max) return;
        this.chart.overrideIndicator({ id: indId(x.uid), extendData: Object.assign({}, ind.extendData, { pane: pane }) });
      });
    }

    // Ô chọn chỉ báo: tìm theo tên (không cần dấu), lọc theo nhóm, danh sách đang dùng.
    // on (tùy chọn) = { uid, key }: thêm chỉ báo tính trên đường của chỉ báo đó (menu chuột phải khung chỉ báo).
    openStudyPicker(on) {
      this._pickOn = on && this.studies.some((x) => x.uid === on.uid) ? on : null;
      if (!this._picker) {
        const d = document.createElement('dialog');
        d.className = 'cs-dialog cs-picker';
        d.setAttribute('aria-labelledby', 'cs-picker-title');
        d.innerHTML =
          '<div class="cs-head"><h3 id="cs-picker-title">Chỉ báo kỹ thuật</h3>' +
          '<button type="button" class="cs-x" data-act="close" aria-label="Đóng">' + icon(ICON.close) + '</button></div>' +
          '<label class="cs-search"><span class="sr-only">Tìm chỉ báo</span>' + icon('M8.5 3a5.5 5.5 0 1 1 0 11a5.5 5.5 0 0 1 0-11zM12.5 12.5L17 17') +
          '<input type="search" placeholder="Tìm: RSI, MACD, Ichimoku, trung bình…" autocomplete="off" spellcheck="false"></label>' +
          '<div class="cs-body"><nav class="cs-cats" aria-label="Nhóm chỉ báo"></nav><ul class="cs-list" role="list"></ul></div>';
        document.body.appendChild(d);
        this._picker = d;
        this._pickerCat = 'all';
        const input = d.querySelector('input');
        input.addEventListener('input', () => this._renderPicker());
        d.addEventListener('click', (e) => {
          if (e.target === d) { d.close(); return; }
          const b = e.target.closest('[data-act]');
          if (!b) return;
          const act = b.dataset.act;
          if (act === 'close') d.close();
          else if (act === 'cat') { this._pickerCat = b.dataset.cat; this._tplMsg = ''; this._renderPicker(); }
          else if (act === 'add') {
            if (this.studies.length >= MAX_STUDIES) { this._flash(b, 'Tối đa ' + MAX_STUDIES + ' chỉ báo', 1800); return; }
            const uid = this.addStudy(b.dataset.id, this._pickOn); if (uid) this._flash(b, 'Đã thêm');
          }
          else if (act === 'vis') { const x = this.studies.find((s) => s.uid === b.dataset.uid); if (x) this.updateStudy(x.uid, { hidden: !x.hidden }); }
          else if (act === 'set') this.openStudySettings(b.dataset.uid);
          else if (act === 'del') this.removeStudy(b.dataset.uid);
          else if (act === 'tsave') this._saveTemplate();
          else if (act === 'tapply') {
            const t = this._templates()[+b.dataset.i];
            if (t) { this._commitStudies(S.templates.apply(t).slice(0, MAX_STUDIES)); this._tplMsg = 'Đã áp dụng mẫu "' + t.name + '".'; this._renderPicker(); }
          } else if (act === 'tdel') {
            const t = this._templates()[+b.dataset.i];
            if (t && window.confirm('Xóa mẫu "' + t.name + '"?')) { this._storeTemplates(S.templates.remove(this._templates(), t.name)); this._tplMsg = ''; this._renderPicker(); }
          }
        });
        d.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('cs-tpl-name')) { e.preventDefault(); this._saveTemplate(); }
          // Esc đóng hộp ngay cả khi ô tìm đang có chữ (trình duyệt mặc định chỉ xóa chữ), như TradingView.
          if (e.key === 'Escape') { e.preventDefault(); d.close(); }
        });
      }
      this._picker.querySelector('input').value = '';
      this._renderPicker();
      if (!this._picker.open) this._picker.showModal();
      if (window.innerWidth >= 768) this._picker.querySelector('input').focus();
    }

    _templates() {
      try { return S.templates.clean(JSON.parse(localStorage.getItem(S.templates.KEY))); } catch (e) { return []; }
    }

    _storeTemplates(list) {
      try { localStorage.setItem(S.templates.KEY, JSON.stringify(list)); } catch (e) { /* bỏ qua */ }
      if (VST.chartPrefs) VST.chartPrefs.touch(); // mẫu chỉ báo theo tài khoản
    }

    _saveTemplate() {
      const input = this._picker.querySelector('.cs-tpl-name');
      const r = S.templates.save(this._templates(), input ? input.value : '', this.getStudies());
      if (r.error) { this._tplMsg = r.error; this._renderPicker(); return; }
      this._storeTemplates(r.list);
      this._tplMsg = 'Đã lưu mẫu "' + r.list[0].name + '".';
      this._renderPicker();
    }

    _flash(btn, text, ms) {
      const el = btn.querySelector('.cs-add');
      if (el.dataset.old == null) el.dataset.old = el.textContent; // bấm liên tiếp: giữ chữ gốc
      el.textContent = text;
      clearTimeout(el._t);
      el._t = setTimeout(() => { if (btn.isConnected) { el.textContent = el.dataset.old; delete el.dataset.old; } }, ms || 900);
    }

    _renderPicker() {
      const d = this._picker;
      const q = d.querySelector('input').value;
      const cat = q ? 'all' : this._pickerCat;
      const tpls = this._templates();
      const cats = [{ id: 'all', label: 'Tất cả' }, { id: 'active', label: 'Đang dùng (' + this.studies.length + ')' },
        { id: 'tpl', label: 'Mẫu đã lưu (' + tpls.length + ')' }].concat(S.CATS);
      d.querySelector('.cs-cats').innerHTML = cats.map((c) =>
        '<button type="button" data-act="cat" data-cat="' + c.id + '" aria-pressed="' + (c.id === cat) + '">' + esc(c.label) + '</button>').join('');
      const ul = d.querySelector('.cs-list');
      if (cat === 'active') {
        ul.innerHTML = this.studies.length ? this.studies.map((x) => {
          const s = S.get(x.id);
          return '<li class="cs-active' + (x.hidden ? ' off' : '') + '"><span class="cs-name">' + esc(S.label(x)) +
            '<small>' + esc(s.name) + (s.overlay ? ' · trên biểu đồ giá' : ' · khung riêng') + '</small></span>' +
            '<button type="button" data-act="vis" data-uid="' + x.uid + '" title="' + (x.hidden ? 'Hiện' : 'Ẩn') + '" aria-label="' + (x.hidden ? 'Hiện ' : 'Ẩn ') + esc(S.label(x)) + '">' + icon(x.hidden ? ICON.eyeOff : ICON.eye) + '</button>' +
            '<button type="button" data-act="set" data-uid="' + x.uid + '" title="Cài đặt" aria-label="Cài đặt ' + esc(S.label(x)) + '">' + icon(ICON.gear) + '</button>' +
            '<button type="button" data-act="del" data-uid="' + x.uid + '" title="Xóa" aria-label="Xóa ' + esc(S.label(x)) + '">' + icon(ICON.trash) + '</button></li>';
        }).join('') : '<li class="cs-empty">Chưa có chỉ báo nào. Chọn nhóm khác để thêm.</li>';
        return;
      }
      if (cat === 'tpl') {
        const msg = this._tplMsg || '';
        ul.innerHTML = '<li class="cs-tpl-new"><label class="sr-only" for="cs-tpl-name">Tên mẫu</label>' +
          '<input id="cs-tpl-name" class="cs-tpl-name" maxlength="40" placeholder="Tên mẫu, ví dụ: Lướt sóng" autocomplete="off">' +
          '<button type="button" data-act="tsave"' + (this.studies.length ? '' : ' disabled') + '>Lưu ' + this.studies.length + ' chỉ báo đang dùng</button></li>' +
          (msg ? '<li class="cs-tpl-msg" role="status">' + esc(msg) + '</li>' : '') +
          (tpls.length ? tpls.map((t, i) =>
            '<li class="cs-active"><span class="cs-name">' + esc(t.name) + '<small>' + t.studies.length + ' chỉ báo: ' +
            esc(t.studies.map((x) => S.label(x)).join(', ')) + '</small></span>' +
            '<button type="button" class="cs-tpl-apply" data-act="tapply" data-i="' + i + '">Áp dụng</button>' +
            '<button type="button" data-act="tdel" data-i="' + i + '" title="Xóa mẫu" aria-label="Xóa mẫu ' + esc(t.name) + '">' + icon(ICON.trash) + '</button></li>').join('')
            : '<li class="cs-empty">Chưa có mẫu nào. Thêm các chỉ báo hay dùng rồi lưu thành mẫu để áp dụng nhanh cho mã khác, ô khác.</li>');
        return;
      }
      const onSrc = this._pickOn && this.studies.find((x) => x.uid === this._pickOn.uid);
      d.querySelector('#cs-picker-title').textContent = onSrc ? 'Thêm chỉ báo trên ' + S.label(onSrc) : 'Chỉ báo kỹ thuật';
      const items = S.search(q).filter((s) => (cat === 'all' || s.cat === cat) && (!onSrc || S.hasSource(s)));
      const count = {};
      this.studies.forEach((x) => { count[x.id] = (count[x.id] || 0) + 1; });
      ul.innerHTML = items.length ? items.map((s) =>
        '<li><button type="button" class="cs-item' + (s.cat === 'super' ? ' cs-super' : '') + '" data-act="add" data-id="' + s.id + '">' +
        '<span class="cs-name">' + (s.cat === 'super' ? '<span><b class="cs-badge">Siêu</b>' + esc(s.name) + '</span>' : esc(s.name)) + '<small>' + esc(s.short) + (s.author ? ' · ' + esc(s.author) : '') + (s.overlay ? ' · trên biểu đồ giá' : ' · khung riêng') +
        (count[s.id] ? ' · đang dùng ' + count[s.id] : '') + '</small></span><span class="cs-add">+ Thêm</span></button></li>').join('')
        : '<li class="cs-empty">Không tìm thấy chỉ báo phù hợp.</li>';
    }

    // Ô cài đặt một chỉ báo: tham số, màu từng đường, ẩn; đổi là áp dụng ngay.
    openStudySettings(uid) {
      const x = this.studies.find((s) => s.uid === uid);
      if (!x) return;
      const s = S.get(x.id);
      if (!this._settings) {
        const d = document.createElement('dialog');
        d.className = 'cs-dialog cs-settings';
        d.setAttribute('aria-labelledby', 'cs-set-title');
        document.body.appendChild(d);
        this._settings = d;
        const apply = (e) => {
          const u = d.dataset.uid;
          const cur = this.studies.find((y) => y.uid === u);
          if (!cur) return;
          const params = Object.assign({}, cur.params), colors = Object.assign({}, cur.colors);
          let on = null;
          d.querySelectorAll('[data-param]').forEach((el) => {
            const m = el.dataset.param === 'src' && /^on:([a-z0-9_]+):([a-z0-9_]+)$/i.exec(el.value);
            if (m) { on = { uid: m[1], key: m[2] }; params.src = cur.params.src; return; }
            params[el.dataset.param] = el.value;
          });
          d.querySelectorAll('[data-color]').forEach((el) => { colors[el.dataset.color] = el.value; });
          const hidden = d.querySelector('[data-hidden]').checked;
          const wEl = d.querySelector('[data-width]'), pEl = d.querySelector('[data-pane]');
          const cs = S.get(cur.id), defPane = cs.overlay ? 'price' : 'own';
          const pane = pEl ? (pEl.value === defPane ? null : pEl.value) : cur.pane || null;
          const vEl = d.querySelector('[data-svis]'), vis = vEl ? vEl.value || null : cur.vis || null;
          const mEl = d.querySelector('[data-mtf]'), tf = mEl ? mEl.value || null : cur.tf || null;
          this.updateStudy(u, { params: S.cleanParams(cur.id, params), colors: colors, hidden: hidden, width: wEl ? +wEl.value || 0 : cur.width || 0, on: on, pane: pane, vis: vis, tf: tf });
          const now = this.studies.find((y) => y.uid === u);
          if (now) d.querySelector('.cs-set-label').textContent = S.label(now);
          if (e && e.type === 'change' && e.target.dataset.param) {
            const v = now && now.params[e.target.dataset.param];
            if (v != null && e.target.tagName !== 'SELECT') e.target.value = v; // hiện giá trị đã ép về khoảng hợp lệ
          }
        };
        d.addEventListener('change', apply);
        d.addEventListener('click', (e) => {
          if (e.target === d) { d.close(); return; }
          const b = e.target.closest('[data-act]');
          if (!b) return;
          if (b.dataset.act === 'close') d.close();
          else if (b.dataset.act === 'reset') {
            const cur = this.studies.find((y) => y.uid === d.dataset.uid);
            if (cur) { this.updateStudy(cur.uid, { params: S.defaults(cur.id), colors: S.defaultColors(cur.id, 0), width: 0 }); this.openStudySettings(cur.uid); }
          } else if (b.dataset.act === 'remove') { this.removeStudy(d.dataset.uid); d.close(); }
        });
      }
      const d = this._settings;
      d.dataset.uid = uid;
      const field = (p) => {
        const v = x.params[p.key];
        const id = 'csp-' + p.key;
        if (p.key === 'src' && p.options) {
          // Nguồn: giá, hoặc một đường của chỉ báo khác trong ô này (chỉ báo trên chỉ báo, như TradingView).
          const others = this.studies.filter((y) => y.uid !== x.uid && !y.on);
          const opt = (val, lab, sel) => '<option value="' + esc(val) + '"' + (sel ? ' selected' : '') + '>' + esc(lab) + '</option>';
          const ind = others.map((y) => {
            const ys = S.get(y.id), pls = ys.plots.filter((pl) => pl.type === 'line' || pl.type === 'bar');
            return pls.map((pl) => opt('on:' + y.uid + ':' + pl.key, S.label(y) + (ys.plots.length > 1 ? ' › ' + pl.title : ''), x.on && x.on.uid === y.uid && x.on.key === pl.key)).join('');
          }).join('');
          return '<label class="cs-field" for="' + id + '"><span>Nguồn</span><select id="' + id + '" data-param="' + p.key + '">' +
            '<optgroup label="Giá">' + p.options.map((o) => opt(o.value, o.label, !x.on && o.value === v)).join('') + '</optgroup>' +
            (ind ? '<optgroup label="Chỉ báo trong ô này">' + ind + '</optgroup>' : '') + '</select></label>';
        }
        if (p.options) {
          return '<label class="cs-field" for="' + id + '"><span>' + esc(p.label) + '</span><select id="' + id + '" data-param="' + p.key + '">' +
            p.options.map((o) => '<option value="' + esc(o.value) + '"' + (o.value === v ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('') + '</select></label>';
        }
        return '<label class="cs-field" for="' + id + '"><span>' + esc(p.label) + '</span><input id="' + id + '" type="number" inputmode="decimal" data-param="' + p.key +
          '" min="' + p.min + '" max="' + p.max + '" step="' + p.step + '" value="' + v + '"></label>';
      };
      const colorField = (pl) => '<label class="cs-field cs-color"><span>' + esc(pl.title) + '</span><input type="color" data-color="' + pl.key + '" value="' + esc(x.colors[pl.key] || pl.color) + '"></label>';
      d.innerHTML =
        '<div class="cs-head"><h3 id="cs-set-title"><span class="cs-set-label">' + esc(S.label(x)) + '</span><small>' + esc(s.name) + '</small></h3>' +
        '<button type="button" class="cs-x" data-act="close" aria-label="Đóng">' + icon(ICON.close) + '</button></div>' +
        '<div class="cs-form">' +
        (s.params.length ? '<fieldset><legend>Tham số</legend>' + s.params.map(field).join('') + '</fieldset>' : '') +
        (s.plots.length ? '<fieldset><legend>Màu</legend>' + s.plots.map(colorField).join('') + '</fieldset>' : '') +
        (s.plots.some((pl) => pl.type !== 'bar' && pl.type !== 'circle') ? '<fieldset><legend>Nét</legend><label class="cs-field" for="csp-width"><span>Độ dày nét</span><select id="csp-width" data-width>' +
          [[0, 'Mặc định'], [1, '1 px'], [2, '2 px'], [3, '3 px'], [4, '4 px']].map((o) => '<option value="' + o[0] + '"' + ((x.width || 0) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label></fieldset>' : '') +
        (!s.custom && x.id !== 'vol' && !x.on ? '<fieldset><legend>Vị trí</legend><label class="cs-field" for="csp-pane"><span>Vẽ ở</span><select id="csp-pane" data-pane>' +
          [['price', 'Khung giá'], ['own', 'Khung riêng']].map((o) => '<option value="' + o[0] + '"' + ((studyOnPrice(x) ? 'price' : 'own') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') +
          '</select></label></fieldset>' : '') +
        // Khung thời gian của chỉ báo (như ô "Khung thời gian" của TradingView): tính trên nến khung lớn hơn, vd. MA 20 tuần trên đồ thị ngày.
        (S.mtfOk && S.mtfOk(x.id) ? '<fieldset><legend>Khung thời gian</legend><label class="cs-field" for="csp-mtf"><span>Tính theo</span><select id="csp-mtf" data-mtf>' +
          [['', 'Khung của biểu đồ']].concat(S.MTF_KEYS.map((k) => [k, S.MTF_LABEL[k]])).map((o) => '<option value="' + o[0] + '"' + ((x.tf || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') +
          '</select></label>' + (x.tf && !this._mtfOf(x) ? '<p class="cs-mtf-note">Khung này không lớn hơn khung đang xem nên chỉ báo tính theo khung của biểu đồ.</p>' : '') + '</fieldset>' : '') +
        // Hiện theo khung thời gian (như tab Hiển thị của TradingView): mọi khung / chỉ phút, giờ / chỉ ngày trở lên.
        '<fieldset><legend>Hiển thị</legend><label class="cs-field" for="csp-svis"><span>Hiện ở</span><select id="csp-svis" data-svis>' +
          [['', 'Mọi khung thời gian'], ['intra', 'Chỉ khung phút, giờ'], ['day', 'Chỉ khung ngày trở lên']].map((o) => '<option value="' + o[0] + '"' + ((x.vis || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') +
          '</select></label></fieldset>' +
        '<label class="cs-check"><input type="checkbox" data-hidden' + (x.hidden ? ' checked' : '') + '> Ẩn chỉ báo này</label>' +
        '</div><div class="cs-foot"><button type="button" data-act="reset">Mặc định</button>' +
        '<button type="button" data-act="remove" class="cs-danger">Xóa chỉ báo</button><button type="button" data-act="close" class="cs-primary">Xong</button></div>';
      if (!d.open) d.showModal();
    }

    // Sửa tọa độ hình vẽ (như tab "Tọa độ" trong cài đặt hình vẽ của TradingView): gõ đúng mức giá từng điểm. Đường / tia ngang chỉ một mức.
    openCoords(id) {
      if (!this.chart || this._dead) return;
      const o = this.chart.getOverlays({ id: id })[0];
      if (!o || !o.points || !o.points.length || o.groupId !== DRAW_GROUP) return;
      if (!this._coords) {
        const d = document.createElement('dialog');
        d.className = 'cs-dialog cs-goto cs-coords';
        d.setAttribute('aria-labelledby', 'cs-coords-title');
        document.body.appendChild(d);
        this._coords = d;
        d.addEventListener('click', (e) => {
          if (e.target.closest('[data-act="del"]')) {
            const id = d.dataset.id;
            d.close();
            if (this.chart && this.chart.getOverlays({ id: id })[0]) this.chart.removeOverlay({ id: id });
            return;
          }
          if (e.target === d || e.target.closest('[data-act="close"]')) d.close();
        });
        d.addEventListener('submit', (e) => {
          e.preventDefault();
          const cur = this.chart.getOverlays({ id: d.dataset.id })[0];
          if (!cur) { d.close(); return; }
          const vals = [...d.querySelectorAll('input[data-i]')].map((el) => parseFloat(String(el.value).replace(',', '.')));
          if (vals.some((v) => !Number.isFinite(v) || v <= 0)) { d.querySelector('.cs-goto-msg').textContent = 'Nhập giá lớn hơn 0.'; return; }
          const flat = /^horizontal/.test(cur.name);
          const pts = cur.points.map((p, i) => ({ timestamp: p.timestamp, value: flat ? vals[0] : vals[i] }));
          // Vốn / % rủi ro của công cụ vị thế: lưu chung, mọi ô vẽ lại khối lượng.
          const capEl = d.querySelector('[data-acc="cap"]'), riskEl = d.querySelector('[data-acc="risk"]');
          if (capEl && riskEl) {
            const cap = parseFloat(String(capEl.value).replace(/[.\s]/g, '').replace(',', '.')), risk = parseFloat(String(riskEl.value).replace(',', '.'));
            if (!(cap > 0) || !(risk > 0 && risk <= 100)) { d.querySelector('.cs-goto-msg').textContent = 'Nhập vốn lớn hơn 0 và rủi ro từ 0,1 đến 100%.'; return; }
            const P = posPrefs();
            if (posAccount(this.symbol).cur === 'đ') P.vn = cap; else P.usd = cap;
            P.risk = risk;
            try { localStorage.setItem(POS_KEY, JSON.stringify(P)); } catch (er) { /* bỏ qua */ }
            VIEWS.forEach((v) => { if (v.chart && !v._dead) v.chart.__vstPos = posAccount(v.symbol); });
          }
          this._pressed(cur);
          this.chart.overrideOverlay({ id: cur.id, points: pts });
          this._relabel(cur.id, this._press);
          this._saveDrawings();
          d.close();
        });
      }
      const d = this._coords, t = toolOf(o.name), flat = /^horizontal/.test(o.name);
      const posTool = o.name === 'vstLong' || o.name === 'vstShort', acc = posAccount(this.symbol);
      const pts = flat ? [o.points[0]] : o.points;
      d.dataset.id = id;
      d.innerHTML = '<form method="dialog" class="cs-goto-form">' +
        '<div class="cs-head"><h3 id="cs-coords-title">Tọa độ<small>' + esc(t ? t.label : o.name) + '</small></h3><button type="button" class="cs-x" data-act="close" aria-label="Đóng">' + icon(ICON.close) + '</button></div>' +
        pts.map((p, i) => '<label class="cs-goto-row"><span>' + (flat ? 'Mức giá' : (posTool ? ['Giá vào', 'Mục tiêu', 'Cắt lỗ'][i] || 'Điểm ' + (i + 1) : 'Điểm ' + (i + 1)) + ' · ' + esc(this._fmtDay(p.timestamp))) + '</span>' +
          '<input type="text" inputmode="decimal" data-i="' + i + '" value="' + (+p.value).toFixed(this.decimals).replace('.', ',') + '"></label>').join('') +
        (posTool ? '<label class="cs-goto-row"><span>Vốn tài khoản (' + (acc.cur === 'đ' ? 'đồng' : 'USD') + ')</span><input type="text" inputmode="numeric" data-acc="cap" value="' + acc.capital.toLocaleString('vi-VN') + '"></label>' +
          '<label class="cs-goto-row"><span>Rủi ro mỗi lệnh (%)</span><input type="text" inputmode="decimal" data-acc="risk" value="' + String(acc.riskPct).replace('.', ',') + '"></label>' : '') +
        '<p class="cs-goto-msg" role="status"></p>' +
        '<div class="cs-foot">' + (o.lock ? '' : '<button type="button" data-act="del" class="cs-danger">Xóa hình vẽ</button>') +
        '<button type="button" data-act="close">Hủy</button><button type="submit" class="cs-primary">Lưu</button></div></form>';
      if (!d.open) d.showModal();
      const f = TOUCH_PTR ? null : d.querySelector('input[data-i]'); // cảm ứng: không bật bàn phím ngay
      if (f) { f.focus(); f.select(); }
    }

    // ---- Cảnh báo theo chỉ báo (như TradingView: "RSI cắt lên 70") ----
    // Khóa khung đang xem trong VST.config.timeframes.
    _tfKey() {
      const tfs = (window.VST && VST.config && VST.config.timeframes) || {};
      return Object.keys(tfs).find((k) => tfs[k] === this.tf) || (this.tf && this.tf.resolution) || '';
    }
    // Thị trường của mã: 'us' cổ phiếu Mỹ, 'w' Forex / hàng hóa / coin, còn lại 'vn' (khung ứng dụng kiểm nền mã 'vn').
    _marketOf(sym) {
      const A = window.VST && VST.assets;
      if (A && A.us && A.us(sym)) return 'us';
      if (A && A.world && A.world(sym)) return 'w';
      return 'vn';
    }
    // Đường vẽ được của chỉ báo (line / bar), bỏ đường ẩn tên (noTitle).
    _alertPlots(x) {
      const sd = S.get(x.id);
      return sd && !sd.ext ? sd.plots.filter((pl) => (pl.type === 'line' || pl.type === 'bar') && !pl.noTitle && /^[a-z0-9_]{1,16}$/i.test(pl.key)) : [];
    }
    _studyLast(x, key) {
      if (!this._raw || !this._raw.length) return NaN;
      const r = S.compute(x.id, this._recent(), x.params);
      const o = r[r.length - 1];
      return o && Number.isFinite(o[key]) ? o[key] : NaN;
    }
    openStudyAlert(uid) {
      const SA = window.VST && VST.studyAlerts;
      const x = this.studies.find((s) => s.uid === uid);
      if (!SA || !x || !this.symbol || this._dead) return;
      const plots = this._alertPlots(x);
      if (!plots.length) return;
      if (!this._saDlg) {
        const d = document.createElement('dialog');
        d.className = 'cs-dialog cs-goto cs-salert';
        d.setAttribute('aria-labelledby', 'cs-salert-title');
        document.body.appendChild(d);
        this._saDlg = d;
        d.addEventListener('click', (e) => {
          if (e.target === d || e.target.closest('[data-act="close"]')) { d.close(); return; }
          const del = e.target.closest('[data-sa-del]');
          if (del) { SA.save(SA.load().filter((a) => a.id !== del.dataset.saDel)); this.openStudyAlert(d.dataset.uid); return; }
          // Bật lại cảnh báo đã báo (như "Restart" của TradingView): xóa firedAt, giữ điều kiện cũ.
          const re = e.target.closest('[data-sa-re]');
          if (re) { SA.save(SA.load().map((a) => (a.id === re.dataset.saRe ? Object.assign({}, a, { firedAt: 0, firedVal: 0 }) : a))); this.openStudyAlert(d.dataset.uid); }
        });
        d.addEventListener('change', (e) => {
          if (!e.target.matches('select[name="plot"]')) return;
          const cur = this.studies.find((s) => s.uid === d.dataset.uid), v = cur && this._studyLast(cur, e.target.value);
          const inp = d.querySelector('input[name="value"]');
          if (inp && Number.isFinite(v)) inp.value = String(+v.toFixed(2)).replace('.', ',');
        });
        d.addEventListener('submit', (e) => {
          e.preventDefault();
          const cur = this.studies.find((s) => s.uid === d.dataset.uid);
          if (!cur) { d.close(); return; }
          const f = d.querySelector('form');
          const v = parseFloat(String(f.elements.value.value).trim().replace(/\s/g, '').replace(',', '.'));
          const msg = d.querySelector('.cs-goto-msg');
          if (!Number.isFinite(v)) { msg.textContent = 'Nhập một con số.'; return; }
          if (SA.load().filter((a) => !a.firedAt).length >= SA.MAX) { msg.textContent = 'Đã đủ ' + SA.MAX + ' cảnh báo đang chờ. Xóa bớt rồi thêm.'; return; }
          const all = this._alertPlots(cur), pl = all.find((q) => q.key === f.elements.plot.value);
          const nm = S.label(cur) + (all.length > 1 && pl ? ' · ' + (pl.title || pl.key) : '');
          const PA = VST.priceAlerts, uv = f.elements.until && f.elements.until.value, until = uv && PA ? PA.untilAfter(+uv) : 0;
          const a = SA.clean({ symbol: this.symbol, market: this._marketOf(this.symbol), tf: this._tfKey(), study: cur.id, params: cur.params,
            plot: f.elements.plot.value, op: f.elements.op.value, value: v, label: nm, created: Date.now(), until: until });
          if (!a) { msg.textContent = 'Chưa đặt được cảnh báo này.'; return; }
          SA.save([a].concat(SA.load()));
          this._saMsg = 'Đã đặt: ' + SA.describe(a, this.tf && this.tf.label) + '.';
          this.openStudyAlert(cur.uid);
        });
      }
      const d = this._saDlg, PA = VST.priceAlerts, tfs = (VST.config && VST.config.timeframes) || {};
      d.dataset.uid = uid;
      // Mọi cảnh báo chỉ báo (như bảng Cảnh báo của TradingView): mã đang xem lên đầu, rồi các mã khác.
      const allA = SA.load(), mine = allA.filter((a) => a.symbol === this.symbol).concat(allA.filter((a) => a.symbol !== this.symbol));
      const last = this._studyLast(x, plots[0].key);
      const note = this._saMsg || '';
      this._saMsg = '';
      d.innerHTML = '<form method="dialog" class="cs-goto-form">' +
        '<div class="cs-head"><h3 id="cs-salert-title">Cảnh báo trên chỉ báo<small>' + esc(this.symbol + ' · ' + S.label(x) + ' · ' + (this.tf ? this.tf.label : '')) + '</small></h3><button type="button" class="cs-x" data-act="close" aria-label="Đóng">' + icon(ICON.close) + '</button></div>' +
        (plots.length > 1 ? '<label class="cs-goto-row"><span>Đường</span><select name="plot">' + plots.map((pl) => '<option value="' + esc(pl.key) + '">' + esc(pl.title || pl.key) + '</option>').join('') + '</select></label>' : '<input type="hidden" name="plot" value="' + esc(plots[0].key) + '">') +
        '<label class="cs-goto-row"><span>Điều kiện</span><select name="op">' + SA.OPS.map((o) => '<option value="' + o.id + '">' + esc(o.label) + '</option>').join('') + '</select></label>' +
        '<label class="cs-goto-row"><span>Mức</span><input type="text" inputmode="decimal" name="value" value="' + (Number.isFinite(last) ? String(+last.toFixed(2)).replace('.', ',') : '') + '"></label>' +
        (PA && PA.untilSelect ? '<label class="cs-goto-row"><span>Hết hạn</span>' + PA.untilSelect('').replace('<select ', '<select name="until" ') + '</label>' : '') +
        '<p class="cs-salert-note">Kiểm theo nến ' + esc(this.tf ? this.tf.label : '') + ' đang chạy, báo một lần. ' +
        'Được kiểm cả khi đang ở trang khác (mỗi phút), miễn là trang web còn mở.</p>' +
        (mine.length ? '<ul class="cs-salert-list">' + mine.map((a) => '<li class="' + (a.firedAt ? 'is-fired' : '') + '"><span>' + esc(SA.describe(a, (tfs[a.tf] || {}).label)) + (a.firedAt ? ' · đã báo' : '') + '</span>' + (a.firedAt ? '<button type="button" class="cs-salert-re" data-sa-re="' + esc(a.id) + '">Bật lại</button>' : '') + '<button type="button" data-sa-del="' + esc(a.id) + '" aria-label="Xóa cảnh báo">' + icon(ICON.close) + '</button></li>').join('') + '</ul>' : '') +
        '<p class="cs-goto-msg" role="status">' + esc(note) + '</p>' +
        '<div class="cs-foot"><button type="button" data-act="close">Đóng</button><button type="submit" class="cs-primary">Đặt cảnh báo</button></div></form>';
      if (!d.open) d.showModal();
    }
    // Kiểm cảnh báo đang chờ của mã + khung đang mở trên nến đang có (gọi mỗi 15 giây).
    _checkStudyAlerts() {
      const SA = window.VST && VST.studyAlerts;
      if (!SA || this._dead || !this.symbol || !this._raw || this._raw.length < 2 || this._replay) return [];
      const fired = [];
      SA.pendingFor(SA.load(), this.symbol, this._tfKey()).forEach((a) => {
        let r;
        try { r = SA.evaluate(a, this._recent(), S); } catch (e) { return; }
        if (!r.fire || !SA.markFired(a.id, r.val)) return;
        const text = 'Cảnh báo: ' + SA.describe(a, this.tf && this.tf.label) + ' (hiện ' + (+r.val.toFixed(2)).toLocaleString('vi-VN') + ')';
        fired.push(text);
        let shell = null;
        try { shell = window.parent && window.parent !== window && window.parent.VST && window.parent.VST.shellAlerts; } catch (e) { shell = null; }
        if (shell && shell.notify) shell.notify(text, a.market === 'vn' ? a.symbol : null);
        else if (VST.shell && VST.shell.toast) VST.shell.toast(text);
      });
      return fired;
    }

    // Đi tới ngày (như "Go to" Alt+G của TradingView): chọn ngày (khung phút / giờ: ngày và giờ) → cuộn để nến đó nằm giữa vùng nến.
    openGoTo() {
      if (!this.chart || this._dead) return;
      const intra = this.tf && ['minute', 'hour'].indexOf(periodOf(this.tf).type) >= 0;
      if (!this._goto) {
        const d = document.createElement('dialog');
        d.className = 'cs-dialog cs-goto';
        d.setAttribute('aria-labelledby', 'cs-goto-title');
        d.innerHTML = '<form method="dialog" class="cs-goto-form">' +
          '<div class="cs-head"><h3 id="cs-goto-title">Đi tới ngày</h3><button type="button" class="cs-x" data-act="close" aria-label="Đóng">' + icon('M5 5l10 10M15 5L5 15') + '</button></div>' +
          '<label class="cs-goto-row"><span>Ngày</span><input type="date" name="d" required></label>' +
          '<label class="cs-goto-row cs-goto-time"><span>Giờ</span><input type="time" name="t" step="60"></label>' +
          '<p class="cs-goto-msg" role="status"></p>' +
          '<div class="cs-foot"><button type="button" data-act="close">Hủy</button><button type="submit" class="cs-primary">Đi tới</button></div></form>';
        document.body.appendChild(d);
        this._goto = d;
        d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-act="close"]')) d.close(); });
        d.querySelector('form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const f = e.target, msg = d.querySelector('.cs-goto-msg');
          const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f.d.value || '');
          if (!m) { msg.textContent = 'Chọn một ngày.'; return; }
          const tm = /^(\d{2}):(\d{2})/.exec(f.t.value || '');
          const local = Date.UTC(+m[1], +m[2] - 1, +m[3], tm ? +tm[1] : 0, tm ? +tm[2] : 0);
          const ts = local - this._tzOff(local) * 1000;
          let r = this.goToTime(ts);
          if (r === 'before' && this._canOlder()) { // ngày xa hơn đoạn đang có: tải tới đó rồi mới tới
            const btn = f.querySelector('.cs-primary');
            btn.disabled = true;
            msg.textContent = 'Đang tải nến cũ…';
            await this._ensureSince(ts);
            btn.disabled = false;
            if (this._dead || !d.open) return;
            msg.textContent = '';
            r = this.goToTime(ts);
            if (r === 'before' && this._older.err) { msg.textContent = 'Chưa tải được nến cũ. Thử lại sau ít phút.'; return; }
          }
          if (r === 'before') { msg.textContent = 'Dữ liệu đang có chỉ bắt đầu từ ' + this._fmtDay(this.chart.getDataList()[0].timestamp) + '.'; return; }
          d.close();
        });
      }
      const d = this._goto;
      d.querySelector('.cs-goto-time').hidden = !intra;
      d.querySelector('.cs-goto-msg').textContent = '';
      const list = this.chart.getDataList();
      const inp = d.querySelector('input[name="d"]');
      if (list.length) {
        const iso = (ts) => new Date(ts + this._tzOff(ts) * 1000).toISOString().slice(0, 10);
        inp.min = this._canOlder() ? '' : iso(list[0].timestamp);
        inp.max = iso(list[list.length - 1].timestamp);
        if (!inp.value) inp.value = inp.max;
      }
      if (!d.open) d.showModal();
      inp.focus();
    }

    _fmtDay(ts) {
      const d = new Date(ts + this._tzOff(ts) * 1000), p = (n) => String(n).padStart(2, '0');
      return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
    }

    // Cuộn để nến gần nhất với thời điểm ts (ms) nằm giữa vùng nến. Trả 'before' nếu ts trước nến đầu tiên đang có.
    goToTime(ts) {
      const list = this.chart.getDataList();
      if (!list.length) return null;
      if (ts < list[0].timestamp - 86400000) return 'before';
      this.chart.scrollToTimestamp(ts);
      const size = this.chart.getSize(CANDLE_PANE, 'main');
      if (size && size.width) this.chart.scrollByDistance(-size.width / 2);
      this._queueCorner();
      return 'ok';
    }

    // Danh sách hình vẽ (Object tree như TradingView): mọi hình vẽ của mã đang xem, ẩn / khóa / xóa từng hình.
    // Ẩn từng hình chỉ trong lúc xem (không lưu); khóa và xóa được lưu, hoàn tác được.
    openDrawingList() {
      if (!this.chart) return;
      if (!this._tree) {
        const d = document.createElement('dialog');
        d.className = 'cs-dialog cs-tree';
        d.setAttribute('aria-labelledby', 'cs-tree-title');
        document.body.appendChild(d);
        this._tree = d;
        d.addEventListener('click', (e) => {
          if (e.target === d) { d.close(); return; }
          const b = e.target.closest('[data-act]');
          if (!b) return;
          const id = b.closest('[data-id]') ? b.closest('[data-id]').dataset.id : null;
          const o = id ? this.chart.getOverlays({ id: id })[0] : null;
          switch (b.dataset.act) {
            case 'close': d.close(); return;
            case 'vis':
              if (o) {
                if (this._hide[id]) delete this._hide[id]; else this._hide[id] = true;
                this.chart.overrideOverlay({ id: id, visible: !this._hidden && !this._hide[id] && this._visOk(this._vis[id]) });
                this._saveDrawings();
              }
              break;
            case 'lock': if (o) { this.chart.overrideOverlay({ id: id, lock: !o.lock }); this._saveDrawings(); } break;
            case 'del':
              if (o) { this.chart.removeOverlay({ id: id }); if (this._selected === id) this._selected = null; this._saveDrawings(); }
              break;
            case 'lockall': this._toggleLockAll(); break;
            case 'hideall': this._toggleHideAll(); break;
            case 'clear': this._selected = null; this._clearDrawings(); break;
          }
          if (d.open) this.openDrawingList();
        });
      }
      const d = this._tree;
      const all = this.chart.getOverlays({ groupId: DRAW_GROUP }).filter((o) => !this._drawing || o.id !== this._drawing.id);
      const rows = drawingRows(all).map((r) => Object.assign(r, { visible: !this._hide[r.id] }));
      const when = (ts) => ts == null ? '' : fmtTime(ts / 1000, this.tf, this._tzOff(ts));
      const locked = all.length > 0 && all.every((o) => o.lock);
      d.innerHTML =
        '<div class="cs-head"><h3 id="cs-tree-title">Danh sách hình vẽ<small>' + esc(this.symbol || '') + ' · ' + rows.length + ' hình</small></h3>' +
        '<button type="button" class="cs-x" data-act="close" aria-label="Đóng">' + icon(ICON.close) + '</button></div>' +
        '<div class="cs-body"><ul class="cs-tree-list">' + (rows.length ? rows.map((r) =>
          '<li class="cs-tree-row' + (r.visible ? '' : ' off') + (r.id === this._selected ? ' sel' : '') + '" data-id="' + esc(r.id) + '">' +
          '<span class="cs-tree-name"><b>' + esc(r.label) + '</b>' + (r.jarvis ? '<em>Jarvis</em>' : r.auto ? '<em>AI Art</em>' : '') +
          '<small>' + esc(r.text ? '“' + r.text + '” · ' : '') + esc(when(r.time)) + '</small></span>' +
          '<button type="button" data-act="vis" title="' + (r.visible ? 'Ẩn hình này' : 'Hiện hình này') + '" aria-label="' + (r.visible ? 'Ẩn hình này' : 'Hiện hình này') + '">' + icon(r.visible ? ICON.eye : ICON.eyeOff) + '</button>' +
          '<button type="button" data-act="lock" class="' + (r.lock ? 'on' : '') + '" title="' + (r.lock ? 'Mở khóa' : 'Khóa') + '" aria-label="' + (r.lock ? 'Mở khóa' : 'Khóa') + '" aria-pressed="' + r.lock + '">' + icon(r.lock ? ICON.lock : ICON.unlock) + '</button>' +
          '<button type="button" data-act="del" class="cs-tree-del" title="Xóa hình này" aria-label="Xóa hình này">' + icon(ICON.trash) + '</button></li>').join('')
          : '<li class="cs-empty">Mã này chưa có hình vẽ. Chọn một công cụ vẽ để bắt đầu.</li>') + '</ul></div>' +
        '<div class="cs-foot">' + (rows.length ? '<button type="button" data-act="clear" class="cs-danger">Xóa tất cả</button>' +
        '<button type="button" data-act="lockall">' + (locked ? 'Mở khóa tất cả' : 'Khóa tất cả') + '</button>' +
        '<button type="button" data-act="hideall">' + (this._hidden ? 'Hiện tất cả' : 'Ẩn tất cả') + '</button>' : '') +
        '<button type="button" data-act="close" class="cs-primary">Xong</button></div>';
      if (!d.open) d.showModal();
    }

    _updateLegend(crosshair) {
      const el = this.els.legend;
      const list = this.chart.getDataList();
      if (!list.length) { el.textContent = ''; return; }
      let idx = list.length - 1;
      if (crosshair && crosshair.kLineData && crosshair.dataIndex >= 0 && crosshair.dataIndex < list.length) {
        idx = crosshair.dataIndex;
      }
      const b = list[idx];
      const prev = list[idx - 1];
      const chg = prev ? b.close - prev.close : 0;
      const pct = prev && prev.close ? (chg / prev.close) * 100 : 0;
      const cls = chg > 0 ? 'up' : chg < 0 ? 'down' : 'ref';
      const fp = (v) => fmtPrice(v, this.decimals);
      const st = this._look ? this._look.status : { ohlc: true, change: true, vol: true };
      el.innerHTML =
        '<span class="lg-time">' + fmtTime(b.timestamp / 1000, this.tf, this._tzOff(b.timestamp)) + '</span>' +
        // Như TradingView: giá M/C/T/Đ cùng màu với thay đổi so với phiên trước.
        (st.ohlc ? '<span>M <b class="' + cls + '">' + fp(b.open) + '</b></span>' +
        '<span>C <b class="' + cls + '">' + fp(b.high) + '</b></span>' +
        '<span>T <b class="' + cls + '">' + fp(b.low) + '</b></span>' +
        '<span>Đ <b class="' + cls + '">' + fp(b.close) + '</b></span>' : '') +
        (st.change ? '<span class="' + cls + '">' + (chg > 0 ? '+' : '') + fp(chg) + ' (' + (chg > 0 ? '+' : '') + VST.fmtPct(pct) + '%)</span>' : '') +
        (st.vol ? '<span>KL <b>' + fmtVolume(b.volume || 0) + '</b></span>' : '');
      this._renderDataWin(idx);
    }

    // Cửa sổ dữ liệu (như "Data Window" của TradingView): bảng nhỏ góc trên phải khung nến, giá và giá trị từng đường của mọi chỉ báo
    // đang hiện tại nến dưới con trỏ (không có con trỏ: nến cuối). Bật / tắt bằng nút trên thanh công cụ vẽ, nhớ theo máy.
    _renderDataWin(idx) {
      const on = !!(this._toolPrefs && this._toolPrefs.dw) && !this._maxPane;
      let w = this._dw;
      if (!on) { if (w) w.hidden = true; return; }
      const host = this.els.main.parentElement, list = this.chart.getDataList();
      if (!host || !list.length) return;
      if (!w) {
        w = document.createElement('div');
        w.className = 'cs-dwin';
        w.setAttribute('aria-label', 'Cửa sổ dữ liệu');
        w.addEventListener('click', (e) => {
          if (!e.target.closest('[data-dw-x]')) return;
          this._toolPrefs.dw = false; this._saveToolPrefs(); this._renderTools(); w.hidden = true;
        });
        ['pointerdown', 'mousedown', 'touchstart', 'wheel'].forEach((t) => w.addEventListener(t, (e) => e.stopPropagation(), { passive: true }));
        host.appendChild(w);
        this._dw = w;
      }
      const b = list[idx], prev = list[idx - 1];
      const fp = (v) => (Number.isFinite(v) ? fmtPrice(v, this.decimals) : '—');
      const chg = prev ? b.close - prev.close : 0, pct = prev && prev.close ? (chg / prev.close) * 100 : 0;
      const row = (k, v, col) => '<div class="cs-dw-r"><span>' + esc(k) + '</span><b' + (col ? ' style="color:' + col + '"' : '') + '>' + v + '</b></div>';
      let html = '<div class="cs-dw-h"><b>' + esc(this.symbol || '') + '</b><span>' + esc(fmtTime(b.timestamp / 1000, this.tf, this._tzOff(b.timestamp))) + '</span>' +
        '<button type="button" data-dw-x aria-label="Đóng cửa sổ dữ liệu" title="Đóng">' + icon(ICON.close) + '</button></div>' +
        row('Mở', fp(b.open)) + row('Cao', fp(b.high)) + row('Thấp', fp(b.low)) + row('Đóng', fp(b.close)) +
        row('Thay đổi', (chg > 0 ? '+' : '') + fp(chg) + ' (' + (chg > 0 ? '+' : '') + VST.fmtPct(pct) + '%)', chg > 0 ? C.up : chg < 0 ? C.down : C.ref) +
        row('Khối lượng', fmtVolume(b.volume || 0));
      this.studies.forEach((x) => {
        if (x.hidden) return;
        const s = S.get(x.id), ind = this.chart.getIndicators({ id: indId(x.uid) })[0];
        const r = ind && ind.result && ind.result[idx];
        if (!s || !r) return;
        const prec = this._precision(s);
        const lines = s.plots.filter((pl) => pl.title && Number.isFinite(r[pl.key]));
        if (!lines.length) return;
        const val = (pl) => (BIG[x.id] ? fmtVolume(r[pl.key]) : fmtPrice(r[pl.key], prec));
        const col = (pl) => { const c = (x.colors && x.colors[pl.key]) || pl.color || ''; return HEX.test(c) ? c : null; };
        // Một đường: một dòng "MA 20  25,93"; nhiều đường: tên chỉ báo rồi từng đường.
        html += lines.length === 1 ? '<div class="cs-dw-s1">' + row(S.label(x), val(lines[0]), col(lines[0])) + '</div>'
          : '<div class="cs-dw-s">' + esc(S.label(x)) + '</div>' + lines.map((pl) => row(pl.title, val(pl), col(pl))).join('');
      });
      w.innerHTML = html;
      w.hidden = false;
      const md = this.chart.getDom(CANDLE_PANE, 'main');
      if (md) {
        const hb = host.getBoundingClientRect(), mr = md.getBoundingClientRect();
        w.style.top = Math.round(mr.top - hb.top + 6) + 'px';
        w.style.left = Math.round(Math.max(mr.left - hb.left + 4, mr.right - hb.left - w.offsetWidth - 8)) + 'px';
      }
    }

    // ---------- Thanh công cụ vẽ ----------

    _groupTool(g) {
      const name = this._toolPrefs.groups[g.id];
      return g.tools.find((t) => t.name === name) || g.tools[0];
    }

    _buildTools() {
      const el = this.els.tools;
      if (!el) return;
      const btn = (act, ic, label, extra) => '<button type="button" class="tool" data-act="' + act + '" title="' + label + '" aria-label="' + label + '"' +
        (extra || '') + '>' + icon(ic) + '</button>';
      el.innerHTML = GROUPS.map((g) =>
        '<div class="tg" data-group="' + g.id + '"><button type="button" class="tool" data-act="tool" aria-pressed="false"></button>' +
        '<button type="button" class="tg-more" data-act="menu" aria-haspopup="menu" aria-expanded="false" title="Các công cụ ' + g.label.toLowerCase() + '" aria-label="Các công cụ ' + g.label.toLowerCase() + '">' +
        icon(ICON.chevron) + '</button></div>').join('') +
        '<span class="tool-sep" aria-hidden="true"></span>' +
        btn('cursor', CURSORS[0][2], 'Con trỏ') +
        btn('magnet', ICON.magnet, MAGNET_LABEL.weak_magnet) +
        btn('keep', ICON.keep, 'Vẽ liên tục: giữ công cụ sau khi vẽ xong', ' aria-pressed="false"') +
        btn('zoomsel', ICON.zoomsel, 'Phóng vùng chọn: kéo chuột qua đoạn nến cần xem (Esc để thôi)', ' aria-pressed="false"') +
        btn('lock', ICON.lock, 'Khóa tất cả hình vẽ', ' aria-pressed="false"') +
        '<div class="tg tg-hide">' + btn('hide', ICON.eye, 'Ẩn tất cả hình vẽ', ' aria-pressed="false"') +
        '<button type="button" class="tg-more" data-act="hidemenu" aria-haspopup="menu" title="Ẩn hình vẽ, chỉ báo hoặc tất cả" aria-label="Các lựa chọn ẩn">' + icon(ICON.chevron) + '</button></div>' +
        btn('tree', ICON.tree, 'Danh sách hình vẽ') +
        btn('dwin', ICON.dwin, 'Cửa sổ dữ liệu: giá và giá trị mọi chỉ báo tại nến dưới con trỏ', ' aria-pressed="false"') +
        btn('undo', ICON.undo, 'Hoàn tác (Ctrl+Z)') +
        btn('redo', ICON.redo, 'Làm lại (Ctrl+Y)') +
        '<button type="button" class="tool tool-clear" data-act="clear" title="Xóa hình vẽ đang chọn, hoặc tất cả hình vẽ của mã này">' +
        icon(ICON.trash) + '<span class="sr-only tool-clear-text">Xóa</span></button>';

      const menu = document.createElement('div');
      menu.className = 'tool-menu';
      menu.setAttribute('role', 'menu');
      menu.hidden = true;
      // Nằm trong khung biểu đồ để vẫn hiện khi xem toàn màn hình.
      (el.closest('section') || document.body).appendChild(menu);
      this._menu = menu;
      menu.addEventListener('click', (e) => {
        const f = e.target.closest('button[data-fav]');
        if (f) { // ngôi sao: thêm / bỏ công cụ khỏi thanh yêu thích, menu vẫn mở
          const n = f.dataset.fav, list = this._toolPrefs.fav, i = list.indexOf(n);
          if (i >= 0) list.splice(i, 1); else if (list.length < FAV_MAX) list.push(n);
          const on = list.indexOf(n) >= 0;
          f.setAttribute('aria-pressed', String(on)); f.textContent = on ? '★' : '☆'; f.title = (on ? 'Bỏ khỏi' : 'Thêm vào') + ' thanh yêu thích';
          this._saveToolPrefs();
          this._renderFavBar();
          return;
        }
        const b = e.target.closest('button[data-tool]');
        if (!b) return;
        const t = TOOLS[b.dataset.tool];
        this._toolPrefs.groups[t.group] = t.name;
        this._saveToolPrefs();
        this._closeMenu();
        this._drawing = null;
        this._startDrawing(t.name, true);
      });
      document.addEventListener('pointerdown', (e) => {
        if (!menu.hidden && !menu.contains(e.target) && !e.target.closest('.tg-more')) this._closeMenu();
      });
      window.addEventListener('resize', () => this._closeMenu());
      el.addEventListener('scroll', () => this._closeMenu(), { passive: true });

      el.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-act]');
        if (!b) return;
        const g = b.closest('.tg');
        switch (b.dataset.act) {
          case 'tool': this._startDrawing(this._groupTool(GROUPS.find((x) => x.id === g.dataset.group)).name); break;
          case 'menu': this._toggleMenu(g, b); break;
          case 'magnet': this._cycleMagnet(); break;
          case 'cursor': {
            const r = b.getBoundingClientRect();
            this._menuAt(CURSORS.map((c) => ({ label: c[1], checked: this._toolPrefs.cursor === c[0], run: () => this.setCursor(c[0]) })), r.right + 4, r.top);
            break;
          }
          case 'keep': this._toolPrefs.keep = !this._toolPrefs.keep; this._saveToolPrefs(); this._renderTools(); break;
          case 'zoomsel': this._zoomSelOn(!this._zoomSel); break;
          case 'lock': this._toggleLockAll(); break;
          case 'hide': this._toggleHideAll(); break;
          case 'hidemenu': {
            // Như nút mắt của TradingView: ẩn hình vẽ / chỉ báo / tất cả.
            const r = b.getBoundingClientRect(), anyInd = this.studies.some((x) => !x.hidden), allOff = this._hidden && !anyInd;
            const items = [{ label: 'Ẩn hình vẽ', checked: !!this._hidden, run: () => this._toggleHideAll() }];
            if (this.studies.length) items.push({ label: 'Ẩn chỉ báo', checked: !anyInd, run: () => this.toggleAllStudies() });
            items.push({ label: allOff ? 'Hiện tất cả' : 'Ẩn tất cả', run: () => {
              if (allOff) { if (this._hidden) this._toggleHideAll(); if (this.studies.length) this.toggleAllStudies(); return; }
              if (!this._hidden) this._toggleHideAll();
              if (anyInd) this.toggleAllStudies();
            } });
            this._menuAt(items, r.right + 4, r.top);
            break;
          }
          case 'tree': this.openDrawingList(); break;
          case 'dwin': this._toolPrefs.dw = !this._toolPrefs.dw; this._saveToolPrefs(); this._renderTools(); this._updateLegend(this._cross); break;
          case 'undo': this.undo(); break;
          case 'redo': this.redo(); break;
          case 'clear': this._clearDrawings(); break;
        }
      });
      this._renderTools();
      if (this.chart && this._toolPrefs.cursor !== 'cross') this._applyCursor();
    }

    _toggleMenu(g, btn) {
      const favBtn = (t) => { const on = this._toolPrefs.fav.indexOf(t.name) >= 0;
        return '<button type="button" class="tool-fav" data-fav="' + t.name + '" aria-pressed="' + on + '" title="' + (on ? 'Bỏ khỏi' : 'Thêm vào') + ' thanh yêu thích" aria-label="' + (on ? 'Bỏ ' : 'Thêm ') + esc(t.label) + (on ? ' khỏi' : ' vào') + ' thanh yêu thích">' + (on ? '★' : '☆') + '</button>'; };
      if (!this._menu.hidden && this._menu.dataset.group === g.dataset.group) { this._closeMenu(); return; }
      const group = GROUPS.find((x) => x.id === g.dataset.group);
      const cur = this._groupTool(group).name;
      this._menu.dataset.group = group.id;
      this._menu.innerHTML = '<div class="tool-menu-title">' + esc(group.label) + '</div>' + group.tools.map((t) =>
        (t.sec ? '<div class="tool-menu-sec" role="presentation">' + esc(t.sec) + '</div>' : '') +
        '<div class="tool-row"><button type="button" role="menuitem" data-tool="' + t.name + '"' + (t.name === cur ? ' class="cur"' : '') + ' title="' + esc(t.label + ': ' + t.hint) + '">' +
        icon(t.icon) + '<span>' + esc(t.label) + '</span>' + (t.key ? '<kbd>Alt+' + t.key.toUpperCase() + '</kbd>' : '') + '</button>' +
        favBtn(t) + '</div>').join('');
      this._menu.hidden = false;
      const r = g.getBoundingClientRect();
      const m = this._menu.getBoundingClientRect();
      const vertical = r.width < 70 && window.innerWidth >= 768;
      let left = vertical ? r.right + 4 : r.left;
      let top = vertical ? r.top : r.bottom + 4;
      left = Math.max(4, Math.min(left, window.innerWidth - m.width - 4));
      top = Math.max(4, Math.min(top, window.innerHeight - m.height - 4));
      this._menu.style.left = left + 'px';
      this._menu.style.top = top + 'px';
      this.els.tools.querySelectorAll('.tg-more').forEach((b) => b.setAttribute('aria-expanded', b === btn));
      const first = this._menu.querySelector('.cur') || this._menu.querySelector('button');
      if (first) first.focus();
    }

    _closeMenu() {
      if (!this._menu || this._menu.hidden) return;
      this._menu.hidden = true;
      this.els.tools.querySelectorAll('.tg-more').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    }

    _saveToolPrefs() { writeJson(TOOL_PREFS_KEY, this._toolPrefs); }

    setCursor(mode) {
      if (!CURSORS.some((c) => c[0] === mode)) return;
      this._toolPrefs.cursor = mode;
      this._saveToolPrefs();
      this._applyCursor();
      this._renderTools();
    }
    // Chữ thập: đường dóng như cài đặt; chấm / mũi tên / tẩy: ẩn đường dóng (vẫn có nhãn trên trục), đổi hình con trỏ bằng lớp CSS.
    _applyCursor() {
      if (!this.chart) return;
      const m = this._toolPrefs.cursor || 'cross', lines = m === 'cross';
      const cs = JSON.parse(JSON.stringify(this._styles().crosshair || {}));
      ['horizontal', 'vertical'].forEach((k) => { cs[k] = cs[k] || {}; cs[k].line = Object.assign({}, cs[k].line, { show: lines && !(cs[k].line && cs[k].line.show === false) }); });
      this.chart.setStyles({ crosshair: cs });
      CURSORS.forEach((c) => this.els.main.classList.toggle('cs-cur-' + c[0], c[0] === m && m !== 'cross'));
    }

    _renderTools() {
      const el = this.els.tools;
      if (!el) return;
      const drawing = this._drawing && this._drawing.name;
      el.querySelectorAll('.tg[data-group]').forEach((g) => {
        const group = GROUPS.find((x) => x.id === g.dataset.group);
        const active = drawing && TOOLS[drawing] && TOOLS[drawing].group === group.id;
        const t = active ? TOOLS[drawing] : this._groupTool(group);
        const b = g.querySelector('[data-act="tool"]');
        b.innerHTML = icon(t.icon) + '<span class="sr-only">' + esc(t.label) + '</span>';
        b.title = t.label + ': ' + t.hint + (t.key ? ' (Alt+' + t.key.toUpperCase() + ')' : '');
        b.classList.toggle('active', !!active);
        b.setAttribute('aria-pressed', !!active);
      });
      const set = (act, on, title) => {
        const b = el.querySelector('[data-act="' + act + '"]');
        if (!b) return;
        if (on != null) { b.classList.toggle('active', !!on); if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', !!on); }
        if (title) { b.title = title; b.setAttribute('aria-label', title); }
        return b;
      };
      const cm = CURSORS.find((c) => c[0] === this._toolPrefs.cursor) || CURSORS[0];
      const cb = set('cursor', cm[0] === 'eraser', 'Con trỏ: ' + cm[1]);
      if (cb) cb.innerHTML = icon(cm[2]);
      const mag = this._toolPrefs.magnet;
      const mb = set('magnet', mag !== 'normal', MAGNET_LABEL[mag]);
      if (mb) mb.classList.toggle('strong', mag === 'strong_magnet');
      set('keep', this._toolPrefs.keep);
      set('zoomsel', !!this._zoomSel);
      set('dwin', !!this._toolPrefs.dw);
      const all = this.chart ? this.chart.getOverlays({ groupId: DRAW_GROUP }).filter((o) => !this._drawing || o.id !== this._drawing.id) : [];
      const locked = all.length > 0 && all.every((o) => o.lock);
      const lb = set('lock', locked, locked ? 'Mở khóa tất cả hình vẽ' : 'Khóa tất cả hình vẽ');
      if (lb) lb.innerHTML = icon(locked ? ICON.lock : ICON.unlock);
      const hb = set('hide', this._hidden, this._hidden ? 'Hiện tất cả hình vẽ' : 'Ẩn tất cả hình vẽ');
      if (hb) hb.innerHTML = icon(this._hidden ? ICON.eyeOff : ICON.eye);
      const h = this._history;
      const ub = set('undo'); if (ub) ub.disabled = h.index <= 0;
      const rb = set('redo'); if (rb) rb.disabled = h.index >= h.stack.length - 1;
      const clear = el.querySelector('[data-act="clear"]');
      clear.querySelector('.tool-clear-text').textContent = this._selected ? 'Xóa hình đã chọn' : 'Xóa';
      clear.classList.toggle('armed', !!this._selected);
      this._renderFavBar();
      this._renderDrawBar();
    }

    // Thanh công cụ yêu thích nổi ở trên giữa khung nến (như TradingView); ẩn khi chưa có công cụ nào hoặc màn hẹp.
    _renderFavBar() {
      const host = this.els.main && this.els.main.parentElement;
      if (!host) return;
      const list = (this._toolPrefs.fav || []).filter((n) => TOOLS[n]);
      let bar = this._favBar;
      if (!list.length) { if (bar) bar.hidden = true; return; }
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'cs-favbar';
        bar.setAttribute('role', 'toolbar');
        bar.setAttribute('aria-label', 'Công cụ vẽ yêu thích');
        bar.addEventListener('pointerdown', (e) => e.stopPropagation());
        bar.addEventListener('click', (e) => { const b = e.target.closest('button[data-fav-tool]'); if (b && !this._dead) this._startDrawing(b.dataset.favTool); });
        host.appendChild(bar);
        this._favBar = bar;
      }
      const drawing = this._drawing && this._drawing.name, key = list.join(',') + '|' + drawing;
      bar.hidden = false;
      if (bar.dataset.key === key) return;
      bar.dataset.key = key;
      bar.innerHTML = list.map((n) => { const t = TOOLS[n];
        return '<button type="button" data-fav-tool="' + n + '" class="' + (n === drawing ? 'active' : '') + '" aria-pressed="' + (n === drawing) + '" title="' + esc(t.label + ': ' + t.hint) + '">' + icon(t.icon) + '<span class="sr-only">' + esc(t.label) + '</span></button>'; }).join('');
    }

    // keepGroup: vẫn vẽ khi bấm lại cùng công cụ (chọn từ menu).
    _startDrawing(name, keepGroup) {
      const again = !keepGroup && this._drawing && this._drawing.name === name;
      this._cancelDrawing();
      if (again || !this.symbol || !(TOOLS[name] || LEGACY[name])) { this._renderTools(); return; } // bấm lại nút đang chọn = hủy
      if (this._hidden) this._toggleHideAll();
      const ls = this._toolPrefs.styles && this._toolPrefs.styles[name];
      const id = this.chart.createOverlay(this._overlay(ls ? { name: name, styles: { line: { color: ls.color, size: ls.size, style: ls.style, dashedValue: [4, 4] } } } : { name: name }));
      if (id) this._drawing = { id: id, name: name };
      this._renderTools();
    }

    // Hình nhiều điểm (Đường gấp khúc, Đa giác): xong khi nhấn đúp / Enter / chuột phải. KLineChart chỉ xong khi đủ totalStep,
    // nên lấy các điểm đã chạm (bỏ điểm đang theo con trỏ, gộp điểm trùng do nhấn đúp), xóa hình đang vẽ rồi tạo lại hình hoàn chỉnh.
    _finishMulti() {
      const dr = this._drawing, t = dr && TOOLS[dr.name];
      if (!t || !t.multi) return false;
      const o = this.chart.getOverlays({ id: dr.id })[0];
      const raw = o && Array.isArray(o.points) ? o.points.slice(0, Math.max(0, o.currentStep - 1)) : []; // currentStep = số điểm đã chạm + 1
      const pts = [];
      raw.forEach((q) => {
        if (!q || !isFinite(q.timestamp) || !isFinite(q.value)) return;
        const l = pts[pts.length - 1];
        if (l && l.timestamp === q.timestamp && Math.abs(l.value - q.value) <= Math.abs(q.value) * 1e-4) return;
        pts.push({ timestamp: q.timestamp, value: q.value });
      });
      const styles = o && o.styles && o.styles.line ? { line: Object.assign({}, o.styles.line) } : undefined;
      this._drawing = null;
      this.chart.removeOverlay({ id: dr.id });
      if (pts.length >= 2) {
        const id = this._mk(Object.assign({ name: dr.name, points: pts }, styles ? { styles: styles } : {}));
        this._afterDraw(dr.name);
        if (id) this._selectOverlay(id);
        this._saveDrawings();
      }
      this._renderTools();
      return true;
    }
    _bindMultiFinish() {
      const el = this.els.main;
      let last = 0, lx = 0, ly = 0;
      el.addEventListener('dblclick', () => { if (this._drawing && TOOLS[this._drawing.name] && TOOLS[this._drawing.name].multi) setTimeout(() => this._finishMulti(), 0); });
      el.addEventListener('contextmenu', (e) => { if (this._drawing && TOOLS[this._drawing.name] && TOOLS[this._drawing.name].multi) { e.preventDefault(); e.stopPropagation(); setTimeout(() => this._finishMulti(), 0); } }, true);
      // Cảm ứng: chạm hai lần liền tại một chỗ = nhấn đúp.
      el.addEventListener('pointerup', (e) => {
        if (e.pointerType === 'mouse' || !this._drawing || !TOOLS[this._drawing.name] || !TOOLS[this._drawing.name].multi) return;
        const now = Date.now();
        if (now - last < 450 && Math.hypot(e.clientX - lx, e.clientY - ly) < 24) { last = 0; setTimeout(() => this._finishMulti(), 0); return; }
        last = now; lx = e.clientX; ly = e.clientY;
      });
    }

    _cancelDrawing() {
      if (!this._drawing) return;
      const id = this._drawing.id;
      this._drawing = null;
      this.chart.removeOverlay({ id: id });
    }

    // Thuộc tính chung cho mọi hình vẽ: nhóm, nam châm, lưu lại khi vẽ xong / kéo / xóa, chọn để chỉnh.
    _intraTf() { const t = this.tf ? periodOf(this.tf).type : ''; return t === 'minute' || t === 'hour' || t === 'second'; }
    _visOk(v) { return !v || (v === 'intra') === this._intraTf(); }
    // ---- Khối ngoại (chỉ báo 'foreign', cổ phiếu VN, khung ngày): tải 500 phiên qua VST.ForeignSource khi có chỉ báo, vẽ lại khi xong ----
    _fxWanted() {
      const info = window.VST && VST.universe && VST.universe.info;
      return this.studies && this.studies.some((x) => x.id === 'foreign') && !!(info && info[this.symbol]) && this.tf && this.tf.resolution === 'D' && !this.tf.aggregate;
    }
    // Số ngoài của chỉ báo có `ext`: { map, day (khớp theo ngày VN), sig (đổi thì tính lại), note (thêm vào nhãn) }.
    _extInfo(kind, x) {
      if (kind === 'foreign') return { map: this._fxMap(), day: true, sig: this._fxSig(), note: this._fxNote() };
      const b = this._benchOf(x);
      if (!b) return { map: null, day: false, sig: 'none', note: ' · không có chỉ số để so' };
      const e = this._bx && this._bx[b + '|' + this._tfSig()];
      const lab = ' · ' + ({ VNINDEX: 'VN-Index', HNX: 'HNX-Index', UPCOM: 'UPCoM', BTCUSD: 'Bitcoin' }[b] || b);
      return { map: e && e.map, day: this._tfDay(), sig: b + ':' + this._tfSig() + ':' + (e ? (e.n || 0) + (e.err ? 'e' : '') : ''),
        note: lab + (!e || e.busy ? ' · đang tải' : e.err ? ' · chưa tải được' : '') };
    }
    _tfSig() { const t = this.tf || {}; return (t.resolution || '') + ':' + (t.mult || 1) + ':' + (t.aggregate || ''); }
    _tfDay() { const r = this.tf && this.tf.resolution; return r === 'D' || r === 'W' || r === 'M'; }
    // Chỉ số để so: tham số 'bench', 'auto' hỏi app (opts.benchOf: VN-Index / SPY / Bitcoin theo thị trường); trùng mã đang xem thì không có.
    _benchOf(x) {
      let b = x && x.params && x.params.bench;
      if (!b || b === 'auto') b = this.opts.benchOf ? this.opts.benchOf(this.symbol) : (window.VST && VST.universe && VST.universe.info && VST.universe.info[this.symbol] ? 'VNINDEX' : null);
      return b && b !== this.symbol ? b : null;
    }
    _bxLoad() {
      if (this._dead || !this.opts.getBars || !this.studies) return;
      const tf = this.tf, sig = this._tfSig(), day = this._tfDay();
      this._bx = this._bx || {};
      this.studies.forEach((x) => {
        const sd = S.get(x.id);
        if (!sd || sd.ext !== 'bench') return;
        const b = this._benchOf(x), k = b && b + '|' + sig, e = k && this._bx[k];
        if (!b || (e && (e.busy || Date.now() - e.at < (e.err ? 60000 : day ? 600000 : 60000)))) return;
        this._bx[k] = Object.assign({}, e || {}, { busy: true, at: Date.now() });
        Promise.resolve().then(() => this.opts.getBars(b, tf, this.olderSince())).then((bars) => {
          const map = {};
          (bars || []).forEach((r) => { const t = r && (r.time != null ? r.time * 1000 : r.timestamp); if (t > 0 && r.close > 0) map[day ? new Date(t + 7 * 3600000).toISOString().slice(0, 10) : t] = +r.close; }); // nến nguồn: time = giây
          return { map: map, n: Object.keys(map).length, at: Date.now() };
        }, () => ({ err: true, at: Date.now() })).then((res) => {
          if (this._dead) return;
          this._bx[k] = res;
          const keys = Object.keys(this._bx); if (keys.length > 8) delete this._bx[keys[0]];
          if (this._tfSig() === sig) this.setStudies(this.studies);
        });
      });
    }
    _fxMap() {
      const f = this._fx, base = f && f.symbol === this.symbol && f.map ? f.map : null, lv = this._fxLiveOk();
      if (!lv || (base && base[lv.day] != null)) return base;
      const m = Object.assign({}, base || {}); m[lv.day] = lv.v; return m; // phiên hôm nay chưa có trong số đã chốt: lấy số trong phiên
    }
    _fxSig() { const f = this._fx, lv = this._fxLiveOk(); return (f && f.symbol === this.symbol ? f.symbol + ':' + (f.n || 0) + ':' + (f.err ? 'e' : '') : '') + (lv ? ':' + lv.v : ''); }
    _fxLiveOk() { const l = this._fxLive; return l && l.symbol === this.symbol && l.day === new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) ? l : null; }
    // Khối ngoại trong phiên từ bảng giá (app.js fxLive): giữ lại, vẽ lại chỉ báo Khối ngoại tối đa 20 giây một lần.
    setFxLive(v) {
      if (!isFinite(v)) return;
      const day = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10), old = this._fxLiveOk();
      this._fxLive = { symbol: this.symbol, day: day, v: v };
      if (old && old.v === v) return;
      if (!this.studies || !this.studies.some((x) => x.id === 'foreign') || !this._fxWanted()) return;
      const now = Date.now();
      if (old && now - (this._fxLiveAt || 0) < 20000) { if (!this._fxLiveT) this._fxLiveT = setTimeout(() => { this._fxLiveT = null; this._fxLiveAt = Date.now(); if (!this._dead) this.setStudies(this.studies); }, 20000); return; }
      this._fxLiveAt = now;
      this.setStudies(this.studies);
    }
    _fxNote() {
      const f = this._fx, info = window.VST && VST.universe && VST.universe.info;
      if (!(info && info[this.symbol])) return ' · chỉ cổ phiếu VN';
      if (!this.tf || this.tf.resolution !== 'D' || this.tf.aggregate) return ' · chỉ khung ngày';
      if (!f || f.symbol !== this.symbol) return ' · đang tải';
      return f.err ? ' · chưa tải được' : '';
    }
    _fxLoad() {
      if (this._dead || !this._fxWanted() || !VST.ForeignSource) return;
      const sym = this.symbol;
      if (this._fx && this._fx.symbol === sym && (this._fx.map || this._fx.busy || (this._fx.err && Date.now() - this._fx.at < 60000))) return;
      this._fx = { symbol: sym, busy: true, at: Date.now() };
      (this._fxSrc = this._fxSrc || new VST.ForeignSource()).getHistory(sym, 500).then((res) => {
        const map = {};
        (res.rows || []).forEach((r) => { if (r && r.time > 0 && isFinite(r.net)) map[new Date((r.time + 7 * 3600) * 1000).toISOString().slice(0, 10)] = Math.round(r.net / 1e7) / 100; });
        return { symbol: sym, map: map, n: Object.keys(map).length, at: Date.now() };
      }, () => ({ symbol: sym, err: true, at: Date.now() })).then((f) => {
        if (this._dead || this.symbol !== sym) return;
        this._fx = f;
        this.setStudies(this.studies);
      });
    }

    // Khung riêng của chỉ báo khi lớn hơn khung biểu đồ (nhỏ hơn hoặc bằng thì tính theo biểu đồ như thường). → '60' | 'W' | … | null.
    _mtfOf(x) {
      if (!x || !x.tf || !S.mtfSec || !this.tf) return null;
      const r = this.tf.resolution, cur = (r === 'D' || r === 'W' || r === 'M' ? S.mtfSec(r) : S.mtfSec(String(r))) * (this.tf.mult > 1 ? this.tf.mult : 1);
      return S.mtfSec(x.tf) > cur ? x.tf : null;
    }
    // Tạo hình vẽ từ dữ liệu đã lưu (giữ cả tùy chọn hiển thị theo khung).
    _mk(d) {
      const id = this.chart.createOverlay(this._overlay(d));
      if (id && d && d.vis) this._vis[id] = d.vis;
      if (id && d && d.hide) this._hide[id] = true;
      return id;
    }
    // Đổi khung / bật lại "Ẩn tất cả": áp lại hiển thị của các hình chỉ hiện ở một nhóm khung.
    _applyVis() {
      const ids = Object.keys(Object.assign({}, this._vis || {}, this._hide || {}));
      ids.forEach((id) => {
        if (!this.chart.getOverlays({ id: id }).length) { delete this._vis[id]; delete this._hide[id]; return; }
        this.chart.overrideOverlay({ id: id, visible: !this._hidden && !this._hide[id] && this._visOk(this._vis[id]) });
      });
    }
    _setVis(id, v) {
      if (v) this._vis[id] = v; else delete this._vis[id];
      this.chart.overrideOverlay({ id: id, visible: !this._hidden && !this._hide[id] && this._visOk(this._vis[id]) });
      this._saveDrawings();
    }

    _overlay(o) {
      const save = () => setTimeout(() => this._saveDrawings(), 0);
      const vis = o && o.vis, hide = !!(o && o.hide), z = o && o.z;
      if (o && ('vis' in o || 'hide' in o || 'z' in o)) { o = Object.assign({}, o); delete o.vis; delete o.hide; delete o.z; if (Number.isInteger(z) && z) o.zLevel = z; }
      return Object.assign({
        groupId: DRAW_GROUP,
        mode: this._toolPrefs.magnet,
        visible: !this._hidden && !hide && this._visOk(vis),
        lock: false, // mẫu hình của AI Art / Jarvis mặc định khóa (chart-auto.js): không ghi rõ thì nét vừa kéo tự khóa lại, lần sau không kéo được nữa
        onDrawEnd: (e) => {
          const name = e.overlay.name;
          this._drawing = null;
          if (name === 'vstBarsPattern') this._captureBars(e.overlay);
          const t = TOOLS[name];
          if (t && t.text) {
            setTimeout(() => {
              if (!this._editText(e.overlay.id, true)) return;
              this._afterDraw(name);
            }, 0);
          } else {
            this._afterDraw(name);
          }
          save();
        },
        onPressedMoveStart: (e) => this._pressed(e.overlay),
        onPressedMoveEnd: (e) => { const id = e.overlay.id; setTimeout(() => { this._relabel(id, this._press); this._saveDrawings(); }, 0); },
        onClick: (e) => {
          if (e && e.overlay) this._ovTap = { id: e.overlay.id, t: Date.now() }; // chạm đúp bằng ngón: lần chạm nào trúng hình nào
          if (this._toolPrefs.cursor !== 'eraser' || this._drawing || !e || !e.overlay || e.overlay.lock) return;
          const id = e.overlay.id;
          setTimeout(() => this.chart.removeOverlay({ id: id }), 0);
        },
        onDoubleClick: (e) => { const t = toolOf(e.overlay.name); if (t && t.text) this._editText(e.overlay.id, false); else this.openCoords(e.overlay.id); },
        onRemoved: (e) => {
          if (this._selected === e.overlay.id) this._selected = null;
          // Xóa hình AI Art đã sửa: không vẽ lại bản gốc của nó (bấm "AI vẽ lại" để hiện lại).
          const src = e.overlay.extendData && e.overlay.extendData.src;
          if (src && !this._applying) this._hideAuto(src);
          this._renderTools();
          save();
        },
        onSelected: (e) => { this._selected = e.overlay.id; this._renderTools(); },
        onDeselected: (e) => { if (this._selected === e.overlay.id) this._selected = null; this._renderTools(); },
        onRightClick: (e) => this._onOverlayRight(e),
      }, o);
    }

    // Mẫu thanh: chép nến giữa 2 điểm (tối đa 300) thành tỉ lệ với giá đóng cửa nến đầu, đặt điểm 1 vào đóng cửa nến đầu.
    _captureBars(o) {
      const list = this.chart.getDataList(), pts = o && o.points;
      if (!pts || pts.length < 2 || !list.length) return;
      const idx = (q) => (q.dataIndex != null ? q.dataIndex : list.findIndex((b) => b.timestamp >= q.timestamp));
      let a = idx(pts[0]), b = idx(pts[1]);
      if (a < 0 || b < 0) return;
      if (b < a) { const t = a; a = b; b = t; }
      a = Math.max(0, a); b = Math.min(list.length - 1, b, a + 299);
      const c0 = list[a].close;
      if (!(c0 > 0)) return;
      const r = (v) => Math.round((v / c0) * 1e6) / 1e6;
      const bars = list.slice(a, b + 1).map((x) => ({ o: r(x.open), h: r(x.high), l: r(x.low), c: r(x.close) }));
      this.chart.overrideOverlay({ id: o.id, extendData: { bars: bars, up: C.up, down: C.down },
        points: [{ timestamp: list[a].timestamp, value: c0 }, { timestamp: list[b].timestamp, value: list[b].close }] });
    }

    // Nhớ tọa độ lúc bắt đầu kéo một hình, để biết có kéo thật không và sửa nhãn ghi giá.
    _pressed(o) { this._press = o ? { id: o.id, points: (o.points || []).map((p) => ({ timestamp: p.timestamp, value: p.value })) } : null; }

    // Hình gốc Jarvis / AI Art vừa bị kéo: giá ghi trong nhãn đổi theo. press = _pressed lúc đầu. Trả true nếu có đổi chữ. Chữ người dùng tự viết không đụng tới.
    _relabel(id, press) {
      const o = this.chart.getOverlays({ id: id })[0], e = o && o.extendData;
      if (!press || press.id !== id || !e || typeof e !== 'object' || !e.src || press.points.length !== o.points.length) return false;
      const from = press.points.map((p) => p.value), to = o.points.map((p) => p.value), next = Object.assign({}, e);
      ['text', 'title', 'short'].forEach((k) => { if (e[k]) next[k] = relabelPrice(e[k], from, to); });
      if (JSON.stringify(next) === JSON.stringify(e)) return false;
      this.chart.overrideOverlay({ id: id, extendData: next });
      return true;
    }

    _afterDraw(name) {
      if (this._toolPrefs.keep) this._startDrawing(name, true);
      else this._renderTools();
    }

    // Nhập / sửa chữ của hình chữ, chú thích. isNew: hủy hoặc để trống thì bỏ hình. Trả false nếu đã bỏ hình.
    _editText(id, isNew) {
      let o = this.chart.getOverlays({ id: id })[0];
      const t = o && toolOf(o.name);
      if (!t || !t.text) return false;
      const field = t.text === 'title' ? 'title' : 'text';
      const cur = t.text === 'plain' ? (typeof o.extendData === 'string' ? o.extendData : '') : (o.extendData && o.extendData[field]) || (isNew && t.def) || '';
      const v = window.prompt(t.ask || (isNew ? 'Nhập nội dung chữ' : 'Sửa nội dung chữ'), cur);
      if (v == null || !v.trim()) {
        // optional: hình vẫn có nghĩa khi không có chữ (ghi chú giá chỉ hiện giá).
        if (isNew && !t.optional) { this.chart.removeOverlay({ id: id }); return false; }
        if (isNew && t.optional && v != null) { this.chart.overrideOverlay({ id: id, extendData: null }); this._saveDrawings(); }
        return true;
      }
      const text = v.trim().slice(0, 300);
      o = this._own(o);
      if (!o) return false;
      const patch = {};
      patch[field] = text;
      // Hình AI Art giữ các thông tin hiển thị khác (màu, nhãn, kéo dài…), chỉ thay chữ.
      const ext = t.text === 'plain' ? text : AUTO_TOOLS[o.name] || (o.extendData && o.extendData.src) ? Object.assign({}, o.extendData, patch) : patch;
      this.chart.overrideOverlay({ id: o.id, extendData: ext });
      this._saveDrawings();
      return true;
    }

    _cycleMagnet() {
      const m = MAGNETS[(MAGNETS.indexOf(this._toolPrefs.magnet) + 1) % MAGNETS.length];
      this._toolPrefs.magnet = m;
      this._saveToolPrefs();
      this.chart.overrideOverlay({ groupId: DRAW_GROUP, mode: m });
      this._renderTools();
    }

    _toggleLockAll() {
      const all = this.chart.getOverlays({ groupId: DRAW_GROUP });
      if (!all.length) return;
      const lock = !all.every((o) => o.lock);
      this.chart.overrideOverlay({ groupId: DRAW_GROUP, lock: lock });
      this._saveDrawings();
      this._renderTools();
    }

    _toggleHideAll() {
      this._hidden = !this._hidden;
      this.chart.overrideOverlay({ groupId: DRAW_GROUP, visible: !this._hidden });
      this._applyVis();
      if (this._jarvis()) this._scheduleAuto(); // nét của Jarvis ẩn / hiện cùng hình vẽ
      this._renderTools();
    }

    _clearDrawings() {
      this._cancelDrawing();
      if (this._selected) {
        this.chart.removeOverlay({ id: this._selected });
        this._selected = null;
      } else if (this.chart.getOverlays({ groupId: DRAW_GROUP }).length &&
          window.confirm('Xóa tất cả hình vẽ của mã ' + this.symbol + '? (có thể hoàn tác bằng Ctrl+Z)')) {
        this.chart.removeOverlay({ groupId: DRAW_GROUP });
      }
      this._renderTools();
      this._saveDrawings();
    }


    // Menu chuột phải vùng nến ("Xóa mọi hình vẽ / chỉ báo" như TradingView): xóa ngay, Ctrl+Z hoàn tác được.
    drawingCount() { return this.chart ? this.chart.getOverlays({ groupId: DRAW_GROUP }).length : 0; }

    removeAllDrawings() {
      if (!this.drawingCount()) return;
      this._cancelDrawing();
      this._selected = null;
      this.chart.removeOverlay({ groupId: DRAW_GROUP });
      this._renderTools();
      this._saveDrawings();
    }

    removeAllStudies() { if (this.studies.length) this._commitStudies([]); }
    // Ẩn / hiện mọi chỉ báo của ô (như "Ẩn tất cả chỉ báo" của TradingView): còn chỉ báo đang hiện thì ẩn hết, không thì hiện hết.
    toggleAllStudies() {
      if (!this.studies.length) return;
      const hide = this.studies.some((x) => !x.hidden);
      this._commitStudies(this.studies.map((x) => Object.assign({}, x, { hidden: hide })));
    }

    // ---------- AI Art (js/chart-auto.js) ----------

    getAutoDraw() { return this._auto.on.slice(); }

    // keys: các mục trong VST.chartAuto.KEYS cần vẽ. Lưu lựa chọn để lần sau mở lại vẫn giữ.
    // opts.animate: các mục vẽ bằng hiệu ứng bàn tay (chỉ khi người dùng bấm trong hộp AI Art).
    setAutoDraw(keys, opts) {
      const all = VST.chartAuto ? VST.chartAuto.KEYS : [];
      this._auto.on = all.filter((k) => (keys || []).indexOf(k) >= 0);
      this._writeAutoPrefs();
      clearTimeout(this._auto.timer);
      this._renderAuto(opts && opts.animate);
      this._renderAutoBtn();
    }

    // AUTO_KEY: { on: [mục đang bật], hide: { mã: [dấu hình AI Art đã xóa] } }
    _writeAutoPrefs(hide) {
      const cur = readJson(AUTO_KEY, {}) || {};
      writeJson(AUTO_KEY, { on: this._auto.on, min: this._auto.min || undefined, hide: hide || (cur.hide && typeof cur.hide === 'object' ? cur.hide : {}) });
    }

    _autoHidden() {
      const cur = readJson(AUTO_KEY, {}) || {};
      const list = cur.hide && this.symbol && cur.hide[this.symbol];
      return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
    }

    _hideAuto(sig) {
      if (!this.symbol || typeof sig !== 'string') return;
      if (/^jv:/.test(sig)) { if (VST.jarvis) VST.jarvis.off(this.symbol, sig.slice(3)); return; } // nét của Jarvis: js/jarvis-layer.js nhớ
      const cur = readJson(AUTO_KEY, {}) || {};
      const hide = cur.hide && typeof cur.hide === 'object' ? cur.hide : {};
      const list = Array.isArray(hide[this.symbol]) ? hide[this.symbol] : [];
      if (list.indexOf(sig) >= 0) return;
      list.push(sig);
      hide[this.symbol] = list.slice(-AUTO_HIDE_MAX);
      this._writeAutoPrefs(hide);
    }

    // Chỉ vẽ hình có độ tin cậy từ `min` điểm (0 = tất cả). Mục không chấm điểm (Pivot, mốc giá, gap…) luôn vẽ.
    setAutoMin(min) {
      this._auto.min = [45, 65].indexOf(min) >= 0 ? min : 0;
      this._writeAutoPrefs();
      this._renderAuto();
    }

    // "AI vẽ lại": hiện lại các hình AI Art đã xóa của mã đang xem, vẽ lại toàn bộ bằng hiệu ứng.
    redrawAuto() {
      const cur = readJson(AUTO_KEY, {}) || {};
      const hide = cur.hide && typeof cur.hide === 'object' ? cur.hide : {};
      if (this.symbol) delete hide[this.symbol];
      if (!this._auto.on.length && VST.chartAuto) this._auto.on = VST.chartAuto.KEYS.slice();
      this._writeAutoPrefs(hide);
      clearTimeout(this._auto.timer);
      this._renderAuto(this._auto.on.slice());
      this._renderAutoBtn();
    }

    // Đường mức cảnh báo giá (nút "Báo giá" / trang Cảnh báo): list = [{ price, label, tone?, dash? }]; nét đứt màu đứng giá
    // (tone 'up' / 'down' / 'accent' đổi màu, dash false nét liền), nhãn ở mép phải. Cũng vẽ giá vốn, cắt lỗ, chốt lời theo Nhật ký lệnh.
    // Vẽ bằng overlay vstAutoLine (js/chart-auto.js), chỉ xem: không chọn / kéo được, không vào danh sách hình vẽ.
    setAlertLines(list) {
      this._alertLines = (list || []).filter((a) => a && isFinite(a.price) && a.price > 0).slice(0, 20);
      this._drawAlertLines();
    }

    _drawAlertLines() {
      if (!this.chart || this._dead || !VST.chartAuto) return;
      // Cài đặt › Cảnh báo › bỏ "Hiện đường cảnh báo" (như TradingView): ẩn đường cảnh báo giá (có id), đường Nhật ký lệnh vẫn hiện.
      const hideAlerts = !!(this._look && this._look.alerts && this._look.alerts.lines === false);
      const lines = (this._alertLines || []).filter((a) => !(hideAlerts && a.id != null));
      if (!lines.length && !this._alertDrawn) return;
      this.chart.removeOverlay({ groupId: ALERT_GROUP });
      this._alertDrawn = false;
      const data = this.chart.getDataList();
      if (!lines.length || data.length < 2) return;
      const t0 = data[0].timestamp, t1 = data[data.length - 1].timestamp;
      // Đường cảnh báo giá (có id) kéo lên / xuống được để dời mức cảnh báo, như TradingView; đường Nhật ký lệnh chỉ xem.
      const canMove = (a) => a.id != null && !!this.opts.onAlertMove && !a.line;
      this.chart.createOverlay(lines.map((a) => ({
        name: 'vstAutoLine', groupId: ALERT_GROUP, lock: !canMove(a),
        // Cảnh báo theo đường xu hướng: vẽ đúng đường đó kéo dài sang phải (không kéo được, sửa bằng cách vẽ lại).
        points: a.line ? [{ timestamp: a.line.t1, value: a.line.p1 }, { timestamp: a.line.t2, value: a.line.p2 }] : [{ timestamp: t0, value: a.price }, { timestamp: t1, value: a.price }],
        extendData: { color: (a.tone && C[a.tone]) || C.ref || '#f0b90b', dash: a.dash !== false, size: canMove(a) ? 2 : 1, extend: 'right', text: a.label, textAt: 'edge', fixed: !canMove(a), axis: a.id != null && !a.line, edge: this._auto.room || 0 },
        onRightClick: (e) => { if (e && e.preventDefault) e.preventDefault(); return true; }, // không để thư viện xóa đường khi chuột phải
        onPressedMoveEnd: canMove(a) ? (e) => {
          const v = e && e.overlay && e.overlay.points[0] && e.overlay.points[0].value;
          if (Number.isFinite(v) && v > 0 && !this._dead) this.opts.onAlertMove({ id: a.id, price: v });
          setTimeout(() => this._drawAlertLines(), 0); // vẽ lại ngang hết khung (kéo cũng dời thời điểm)
        } : undefined,
      })));
      this._alertDrawn = true;
    }

    // Điểm mua / bán theo Nhật ký lệnh: list = [{ date 'YYYY-MM-DD', side 'B' | 'S', price, qty }]. Chỉ vẽ ở khung ngày / tuần / tháng
    // (sổ chỉ ghi ngày): tam giác dưới nến ngày mua (xanh) / trên nến ngày bán (đỏ), nhãn M / B kèm khối lượng @ giá.
    setTradeMarks(list) {
      this._trades = (list || []).filter((f) => f && /^\d{4}-\d{2}-\d{2}$/.test(f.date) && f.price > 0).slice(-200);
      this._drawTrades();
    }

    _drawTrades() {
      if (!this.chart || this._dead || !VST.chartAuto) return;
      const list = this._trades || [];
      if (!list.length && !this._tradesDrawn) return;
      this.chart.removeOverlay({ groupId: TRADE_GROUP });
      this._tradesDrawn = false;
      const data = this.chart.getDataList();
      if (!list.length || data.length < 2 || !this.tf || this.tf.resolution !== 'D') return;
      const f2 = (x) => Number(x).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
      // Gom các dòng cùng nến + cùng chiều thành một nhãn.
      const by = {};
      list.forEach((f) => {
        const t = Date.parse(f.date + 'T12:00:00+07:00');
        if (t < data[0].timestamp - 40 * 86400000) return;
        let k = -1;
        for (let i = data.length - 1; i >= 0; i--) if (data[i].timestamp <= t) { k = i; break; }
        if (k < 0) return;
        const key = k + f.side;
        const g = by[key] || (by[key] = { k: k, side: f.side, qty: 0, val: 0 });
        g.qty += f.qty || 0; g.val += (f.qty || 0) * f.price;
        if (!f.qty) g.px = f.price;
      });
      const marks = Object.keys(by).map((key) => {
        const g = by[key], bar = data[g.k], buy = g.side === 'B', px = g.qty ? g.val / g.qty : g.px;
        return {
          name: 'vstAutoMark', groupId: TRADE_GROUP, lock: true, mode: 'normal',
          points: [{ timestamp: bar.timestamp, value: buy ? bar.low : bar.high }],
          extendData: { color: buy ? C.up : C.down, pos: buy ? 'below' : 'above', text: (buy ? 'M ' : 'B ') + (g.qty ? g.qty.toLocaleString('vi-VN') + ' @' : '@') + f2(px), fixed: true },
        };
      });
      if (!marks.length) return;
      this.chart.createOverlay(marks);
      this._tradesDrawn = true;
    }

    // Mẫu hình từ trang Quét mẫu hình (VST.patterns.pack + mã): { symbol, label, dir, t, stop, target, geo } (giờ tính bằng giây) hoặc null.
    // Chỉ vẽ khi ô đang xem đúng mã ở đúng khung đã nhận diện (m.tf: 'D' ngày, 'W' tuần).
    setPatternMark(m) {
      this._pattern = m || null;
      this._drawPattern();
    }

    _drawPattern() {
      if (!this.chart || this._dead || !VST.chartAuto) return;
      const m = this._pattern;
      if (!m && !this._patternDrawn) return;
      this.chart.removeOverlay({ groupId: PATTERN_GROUP });
      this._patternDrawn = false;
      const data = this.chart.getDataList();
      if (!m || m.symbol !== this.symbol || !this.tf || this.tf.resolution !== 'D' || (this.tf.aggregate || '') !== (m.tf === 'W' ? 'week' : '') || data.length < 2) return;
      this.chart.createOverlay(patternShapes(m, data, { up: C.up, down: C.down, ref: C.ref, accent: C.accent || '#4f8cff', room: this._auto.room || 0 })
        .map((s) => ({ name: s.name, groupId: PATTERN_GROUP, lock: true, mode: 'normal', points: s.points, extendData: s.ext })));
      this._patternDrawn = true;
    }

    // Dấu tín hiệu của mã (điểm mua Quant, lệnh của chiến lược chạy trên biểu đồ; app.js tính): [{ symbol, date: 'YYYY-MM-DD', text, color?, pos? 'above' }].
    // Chỉ khung ngày, đúng mã.
    setSignalMarks(list) {
      this._signals = (list || []).filter((f) => f && /^\d{4}-\d{2}-\d{2}$/.test(f.date) && f.symbol).slice(-120);
      this._drawSignals();
    }
    _drawSignals() {
      if (!this.chart || this._dead || !VST.chartAuto) return;
      const list = (this._signals || []).filter((f) => f.symbol === this.symbol);
      if (!list.length && !this._signalsDrawn) return;
      this.chart.removeOverlay({ groupId: SIGNAL_GROUP });
      this._signalsDrawn = false;
      const data = this.chart.getDataList();
      if (!list.length || data.length < 2 || !this.tf || this.tf.resolution !== 'D' || this.tf.aggregate || this.tf.mult > 1) return;
      const marks = [], at = {};
      list.forEach((f) => {
        const t = Date.parse(f.date + 'T12:00:00+07:00');
        let k = -1;
        for (let i = data.length - 1; i >= 0; i--) if (data[i].timestamp <= t) { k = i; break; }
        if (k < 0 || t - data[k].timestamp > 86400000) return;
        const up = f.pos === 'above', key = k + (up ? 'a' : 'b');
        // Nhiều lớp dấu cùng nến, cùng phía (điểm mua Quant + sự kiện…): gộp chữ vào một dấu để không chồng lên nhau.
        if (at[key]) { const e = at[key].extendData; if (f.text) e.text = e.text ? e.text + ' · ' + f.text : f.text; return; }
        at[key] = { name: 'vstAutoMark', groupId: SIGNAL_GROUP, lock: true, mode: 'normal', points: [{ timestamp: data[k].timestamp, value: up ? data[k].high : data[k].low }],
          extendData: { color: f.color || C.accent || '#4f8cff', pos: up ? 'above' : 'below', text: f.text, fixed: true } };
        marks.push(at[key]);
      });
      if (!marks.length) return;
      this.chart.createOverlay(marks);
      this._signalsDrawn = true;
    }

    _scheduleAuto() {
      this._drawAlertLines();
      this._drawTrades();
      this._drawSignals();
      this._drawPattern();
      if (!VST.chartAuto) return;
      // Đang vẽ hiệu ứng: dữ liệu làm mới (nến mới, giá realtime) chờ vẽ xong mới vẽ lại; đổi mã / khung thì dừng hiệu ứng.
      const a = this._auto.anim;
      if (a && a.key === this.symbol + '|' + this.tf) { this._auto.dirty = true; return; }
      clearTimeout(this._auto.timer);
      this._auto.timer = setTimeout(() => this._renderAuto(), 30);
    }

    _renderAutoBtn() {
      const b = this.els.autoBtn;
      if (!b) return;
      const n = this._auto.on.length;
      b.setAttribute('aria-pressed', n > 0);
      b.classList.toggle('on', n > 0);
      const c = b.querySelector('.ca-count');
      if (c) { c.textContent = n || ''; c.hidden = !n; }
    }

    // Phân tích lại nến hiện tại rồi vẽ lại toàn bộ hình tự vẽ (không đụng tới hình người dùng vẽ).
    _renderAuto(animKeys) {
      const A = VST.chartAuto;
      if (!A || !this.chart || this._dead) return;
      this._stopAutoAnim();
      this._auto.dirty = false;
      if (this._selected && this.chart.getOverlays({ groupId: AUTO_GROUP }).some((o) => o.id === this._selected)) this._selected = null;
      this._auto.quiet = true;
      this.chart.removeOverlay({ groupId: AUTO_GROUP });
      this._auto.quiet = false;
      const on = this._auto.on;
      const width = this.els.main.clientWidth || 800, wide = width >= 700;
      const room = on.indexOf('plan') >= 0 ? (wide ? Math.min(AUTO_RIGHT, Math.round(width * 0.35)) : Math.max(100, Math.round(width * 0.3))) : 0;
      // Cột nhãn nằm giữa nến cuối và kịch bản để nhãn không che các nến gần nhất. Màn hẹp dùng nhãn ngắn, cột hẹp.
      const jvRoom = this._jarvisRoom(width); // chỗ cho kịch bản và nhãn của Jarvis bên phải nến cuối
      const col = Math.max(jvRoom - room, !on.some((k) => EDGE_KEYS.indexOf(k) >= 0) ? 0 : wide ? 168 : room ? 54 : 76);
      // Chỉ đặt lại khi đổi (đặt lại mỗi lần làm mới sẽ kéo biểu đồ về cuối khi người xem đang cuộn xem nến cũ).
      if (room + col !== (this._auto.off || 0)) this.chart.setOffsetRightDistance(room + col || 12);
      this._auto.room = room;
      this._auto.col = col;
      this._auto.off = room + col;
      this._auto.meta = {};
      this._hideAutoInfo();
      const raw = this._recent();
      if (!this.symbol || raw.length < 30) {
        this._auto.result = raw.length ? A.analyze(raw) : null;
        this._renderAutoPanel();
        return;
      }
      // Phân kỳ dùng đúng tham số RSI / MACD người dùng đang bật (nếu có) để đường trên khung chỉ báo khớp.
      const rsiS = this.studies.find((x) => x.id === 'rsi' && !x.hidden);
      const macdS = this.studies.find((x) => x.id === 'macd' && !x.hidden);
      // Biên độ sàn để nhận ra phiên giá nhảy do chia tách chưa điều chỉnh (chỉ cổ phiếu Việt Nam).
      const ui = VST.universe && VST.universe.info && VST.universe.info[this.symbol];
      const opts = { limit: ui ? oldBand(this.symbol, ui.exchange) : 0 };
      if (rsiS) opts.rsi = S.compute('rsi', raw, rsiS.params).map((o) => (o.v != null ? o.v : null));
      if (macdS) opts.macd = S.compute('macd', raw, macdS.params).map((o) => (o.macd != null ? o.macd : null));
      let r;
      try { r = A.analyze(raw, opts); } catch (e) { console.error('AI Art:', e); r = null; }
      this._auto.result = r;
      this._renderAutoPanel();
      const list = this._jarvisSpecs(this._raw);
      if ((!r || !on.length) && !list.length) return;
      if (r && on.length) { try { this._autoFigures(r, on, raw, { rsi: rsiS, macd: macdS }, list); } catch (e) { console.error('AI Art:', e); } }
      // Bỏ hình người dùng đã xóa, và hình đã sửa (bản sửa nằm trong hình vẽ của họ, có cùng dấu src).
      const hide = new Set(this._autoHidden());
      this.chart.getOverlays({ groupId: DRAW_GROUP }).forEach((o) => { if (o.extendData && typeof o.extendData.src === 'string') hide.add(o.extendData.src); });
      const min = this._auto.min || 0;
      const specs = list.map((s) => { s._sig = s._sig || autoSig(s); return s; }).filter((s) => !hide.has(s._sig) && !(s._m && s._m.conf != null && s._m.conf < min));
      specs.forEach((s) => { if (s._m) this._auto.meta[s._sig] = s._m; });
      if (A.setLabels) A.setLabels(this.chart, specs, raw, this._auto.room, wide);
      const wantAnim = Array.isArray(animKeys) && animKeys.length && !reducedMotion();
      const anim = wantAnim ? specs.filter((s) => animKeys.indexOf(s._k) >= 0 && !s.paneId && AUTO_STROKE[s.name]) : [];
      const now = specs.filter((s) => anim.indexOf(s) < 0);
      if (now.length) this.chart.createOverlay(now.map((s) => this._autoSpec(s)));
      if (anim.length) this._animateAuto(anim);
    }

    // Hình AI Art → tham số createOverlay: hình thường chọn / kéo / chỉnh được (sửa lần đầu thì thành hình vẽ của người dùng),
    // hình chỉ xem (extendData.fixed) khóa, không nhận chuột.
    _autoSpec(s) {
      const fixed = !!(s.extendData && s.extendData.fixed);
      const o = {
        groupId: AUTO_GROUP, name: s.name, points: s.points, mode: 'normal', lock: fixed, needDefaultPointFigure: !fixed,
        extendData: Object.assign({}, s.extendData, { src: s._sig }),
      };
      if (s.styles) o.styles = s.styles;
      if (s.paneId) o.paneId = s.paneId;
      if (fixed) return o;
      return Object.assign(o, {
        onSelected: (e) => { this._selected = e.overlay.id; this._renderTools(); this._showAutoInfo(s._m); },
        onMouseEnter: () => { this._showAutoInfo(s._m); },
        onMouseLeave: (e) => { if (this._selected !== e.overlay.id) this._hideAutoInfo(); },
        // Biểu đồ vẫn nhớ hình gốc là hình đang chọn sau khi đã chuyển thành hình vẽ (ownedId): bỏ chọn cả bản mới.
        onDeselected: (e) => {
          if (this._selected === e.overlay.id || (this._auto.ownedId && this._selected === this._auto.ownedId)) this._selected = null;
          this._auto.ownedId = null;
          this._hideAutoInfo();
          this._renderTools();
        },
        onPressedMoveStart: (e) => this._pressed(e.overlay),
        // Chạm mà không kéo đi đâu thì vẫn là nét của Jarvis / AI Art, không thành hình vẽ của người dùng.
        onPressedMoveEnd: (e) => {
          const id = e.overlay.id;
          setTimeout(() => {
            const o = this.chart.getOverlays({ id: id })[0], p = this._press;
            if (!o || (p && p.id === id && samePoints(p.points, o.points))) return;
            const n = this._own(o);
            if (n && this._relabel(n.id, p && { id: n.id, points: p.points })) this._saveDrawings();
          }, 0);
        },
        onRightClick: (e) => this._onOverlayRight(e),
        onDoubleClick: (e) => {
          const t = toolOf(e.overlay.name);
          if (t && t.text) this._editText(e.overlay.id, false);
          else if (s._k === 'jarvis') { const c = this._own(this.chart.getOverlays({ id: e.overlay.id })[0]); if (c) this.openCoords(c.id); }
        },
        onRemoved: (e) => {
          if (this._selected === e.overlay.id) this._selected = null;
          // Người dùng xóa hình (phím Delete / nút xóa): nhớ theo mã để lần sau không vẽ lại.
          if (!this._auto.quiet) { this._hideAuto(e.overlay.extendData && e.overlay.extendData.src); this._renderTools(); }
        },
      });
    }

    // ---------- Lớp hình của Jarvis (js/jarvis-layer.js: Claude vẽ qua máy chủ MCP, chỉ tài khoản quản trị) ----------
    // Dùng chung đường vẽ với AI Art: nhãn xếp chung không đè nhau, chọn / kéo / đổi màu được, sửa lần đầu thì thành hình vẽ của người dùng (dấu src 'jv:<id>').
    _jarvis() { return VST.jarvis && this.symbol ? VST.jarvis.of(this.symbol) : null; }

    _jarvisSpecs(raw) {
      const J = this._jarvis(), n = raw.length;
      this._jvSpan = null;
      if (!J || J.hide || this._hidden || n < 2) return [];
      const sc = J.items.filter((x) => x.pct && this._visOk(x.vis)).reduce((l, x) => l.concat(x.points.map((p) => p.value)), []);
      if (sc.length) {
        this._jvSpan = { lo: Math.min.apply(null, sc), hi: Math.max.apply(null, sc) };
        const id = this._priceAxisId();
        if (id && !this._jvAxis) { this._jvAxis = true; this.chart.overrideYAxis({ paneId: CANDLE_PANE, id: id, createRange: this._rangeFn() }); }
      }
      return J.items.filter((x) => this._visOk(x.vis)).map((x) => {
        const e = Object.assign({}, x.extendData), pts = x.points.map((p) => Object.assign({}, p));
        // Mức ngang: neo điểm cuối vào nến cuối của khung đang xem để kéo dài sang phải ở mọi khung.
        if (e.axis && pts.length === 2) { pts[1].timestamp = raw[n - 1].timestamp; pts[0].timestamp = Math.max(raw[0].timestamp, Math.min(pts[0].timestamp, raw[n - 2].timestamp)); }
        if (e.textAt === 'edge' || e.toEdge || e.tail) e.edge = 0;
        if (e.tail) { e.dash = false; e.size = 1.8; } // kịch bản luôn nét liền, kể cả bản vẽ cũ lưu nét đứt
        return { _k: 'jarvis', _sig: 'jv:' + x.id, _m: { name: x.ten, why: x.why ? [x.why] : [], jv: true, vis: x.vis }, name: x.name, points: pts, styles: x.styles, extendData: e };
      });
    }

    // Bề rộng chừa cho cột nhãn: tên kịch bản đặt bên phải mũi tên nên cần rộng hơn; điện thoại thì chỉ chừa ít, nhãn nằm trên / dưới mũi tên.
    _jvLabel(items, width) {
      const has = (f) => items.some((x) => x.extendData && f(x.extendData));
      return has((e) => e.tail) ? (width >= 620 ? 200 : 60) : has((e) => e.textAt === 'edge' || e.toEdge) ? (width >= 700 ? 130 : 60) : 12;
    }

    // Khoảng trống bên phải nến cuối (px): đủ cho các ngày tương lai của kịch bản + cột nhãn, tối đa nửa khung. Giữ nguyên khi người xem thu phóng để đồ thị không nhảy.
    _jarvisRoom(width) {
      const J = this._jarvis(), raw = this._raw, n = raw.length;
      if (!J || J.hide || this._hidden || n < 2) { this._jvRoom = null; return 0; }
      const key = [this.symbol, this.tf, J.at, Math.round(width / 40), this._jvFitN || 0].join('|');
      if (this._jvRoom && this._jvRoom.key === key) return this._jvRoom.px;
      const step = periodMs(this.tf, raw), last = raw[n - 1].timestamp, items = J.items.filter((x) => this._visOk(x.vis));
      const far = items.reduce((m, x) => x.points.reduce((k, p) => Math.max(k, p.timestamp), m), last), bs = this.chart.getBarSpace(), bar = (bs && bs.bar) || 6;
      const label = this._jvLabel(items, width);
      const px = Math.round(Math.min(width * 0.5, ((far - last) / step) * bar + label));
      this._jvRoom = { key: key, px: px };
      return px;
    }

    // Chỉ báo Jarvis bật cho mã đang xem (uid 'jv_…'): thêm khi mở mã đó, gỡ khi sang mã khác; không lưu vào cấu hình ô (js/app.js lọc ra).
    _syncJarvisStudies() {
      if (!this.studies || !VST.jarvis) return;
      const J = this._jarvis(), mine = this.studies.filter((x) => !/^jv_/.test(x.uid)), sig = (x) => x.id + JSON.stringify(x.params || {});
      const add = J && !J.hide ? S.normalizeList(J.studies).filter((x) => !mine.some((m) => !m.hidden && sig(m) === sig(x))).slice(0, jarvisRoom(mine)) : []; // người dùng bật đủ 2 thì thôi
      const next = mine.concat(add).slice(0, MAX_STUDIES);
      this._jvOn = add.map((x) => x.uid);
      if (JSON.stringify(next) === JSON.stringify(this.studies)) return;
      this.setStudies(next);
      const h = this._history;
      if (h && h.stack.length) h.stack[h.index] = this._snap(); // không thành một bước hoàn tác
    }

    // Lớp Jarvis của mã này vừa đổi (js/jarvis-layer.js gọi). fit: thu phóng để thấy trọn các nét.
    refreshJarvis(fit) {
      if (this._dead || !this.chart) return;
      this._jvRoom = null;
      this._syncJarvisStudies();
      if (fit) this.fitJarvis(); else this._scheduleAuto();
      this._olderForDrawings();
    }

    fitJarvis() {
      const J = this._jarvis(), raw = this._raw, n = raw.length, size = this.chart.getSize(CANDLE_PANE, 'main');
      if (!J || n < 2 || !size || !size.width) return;
      const step = periodMs(this.tf, raw), last = raw[n - 1].timestamp, items = J.items.filter((x) => this._visOk(x.vis) && !(x.extendData && x.extendData.axis));
      const ts = items.reduce((l, x) => l.concat(x.points.map((p) => p.timestamp)), [last]), t0 = Math.min.apply(null, ts), t1 = Math.max.apply(null, ts);
      let past = 0; for (let i = n - 1; i >= 0 && raw[i].timestamp >= t0; i--) past++;
      past = Math.max(size.width < 500 ? 45 : 90, Math.min(400, past + 6));
      const label = this._jvLabel(items, size.width);
      this.chart.setBarSpace(Math.max(1.5, Math.min(24, (size.width - label) / (past + (t1 - last) / step))));
      this._jvFitN = (this._jvFitN || 0) + 1;
      clearTimeout(this._auto.timer);
      this._renderAuto();
      this.chart.scrollToRealTime();
      this.autoScale();
    }

    // Ô nhỏ ở góc trên biểu đồ: tên hình, độ tin cậy và lý do (rê chuột hoặc chạm vào hình AI Art).
    _showAutoInfo(m) {
      const host = this.els.main.parentElement;
      if (!m || !host) return;
      let el = this._auto.info;
      if (!el) {
        el = document.createElement('div');
        el.className = 'ca-info';
        el.setAttribute('role', 'status');
        host.appendChild(el);
        this._auto.info = el;
      }
      el.textContent = '';
      const b = document.createElement('b');
      b.textContent = m.name;
      el.appendChild(b);
      if (m.conf != null) {
        const c = document.createElement('span');
        const lv = VST.chartAuto.confName(m.conf);
        c.className = 'ca-conf ca-' + (lv === 'cao' ? 'hi' : lv === 'vừa' ? 'mid' : 'lo');
        c.textContent = 'Tin cậy ' + m.conf;
        el.appendChild(c);
      }
      if (m.jv) { const c = document.createElement('span'); c.className = 'ca-conf ca-jv'; c.textContent = 'Jarvis'; el.appendChild(c); }
      if (m.why && m.why.length) {
        const p = document.createElement('small');
        p.textContent = m.why.join(', ');
        el.appendChild(p);
      }
      el.hidden = false;
    }

    _hideAutoInfo() { if (this._auto.info) this._auto.info.hidden = true; }

    // Hình AI Art người dùng vừa sửa → chuyển thành hình vẽ của họ (lưu theo mã, hoàn tác được), giữ dấu src để không vẽ trùng.
    // Trả overlay mới (hoặc chính o nếu đã là hình vẽ của người dùng).
    _own(o) {
      if (!o || o.groupId !== AUTO_GROUP) return o;
      const d = cleanDrawing(this._serialize(o));
      if (!d) return o;
      const jv = this._auto.meta && this._auto.meta[o.extendData && o.extendData.src];
      if (jv && jv.vis) d.vis = jv.vis;
      const wasSel = this._selected === o.id;
      this._auto.quiet = true;
      this.chart.removeOverlay({ id: o.id });
      this._auto.quiet = false;
      const id = this._mk(d);
      if (wasSel) { this._selected = id; this._auto.ownedId = id; }
      this._saveDrawings();
      return this.chart.getOverlays({ id: id })[0] || null;
    }

    _stopAutoAnim() {
      const a = this._auto.anim;
      if (!a) return;
      this._auto.anim = null;
      cancelAnimationFrame(a.raf);
      if (a.cv) a.cv.remove();
      if (a.hand) a.hand.remove();
    }

    // Hiệu ứng "bàn tay vẽ": vẽ từng nét lên một lớp canvas phủ khung giá, vẽ xong nét nào thì hiện hình thật của nét đó.
    // Tổng thời gian 2–4 giây; hình nằm ngoài khung nhìn hiện ngay.
    _animateAuto(specs) {
      const main = this.els.main;
      const size = this.chart.getSize(CANDLE_PANE, 'main') || {};
      const W = size.width || main.clientWidth || 0, H = main.clientHeight || 0;
      const strokes = [], instant = [];
      specs.forEach((s) => {
        let pts = null;
        try { pts = AUTO_STROKE[s.name](this.chart.convertToPixel(s.points, { paneId: CANDLE_PANE, absolute: true }), s.extendData || {}, W); } catch (e) { pts = null; }
        pts = pts && clipStroke(pts, W, H);
        if (pts && pts.length >= 2) strokes.push({ s: s, pts: pts, color: autoColor(s) }); else instant.push(s);
      });
      if (instant.length) this.chart.createOverlay(instant.map((s) => this._autoSpec(s)));
      if (!strokes.length || !W || !H) {
        if (strokes.length) this.chart.createOverlay(strokes.map((x) => this._autoSpec(x.s)));
        return;
      }
      if (getComputedStyle(main).position === 'static') main.style.position = 'relative';
      const dpr = window.devicePixelRatio || 1;
      const cv = document.createElement('canvas');
      cv.className = 'ca-draw';
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      cv.style.width = W + 'px';
      cv.style.height = H + 'px';
      const hand = document.createElement('span');
      hand.className = 'ca-hand';
      hand.setAttribute('aria-hidden', 'true');
      hand.textContent = '\u270D\uFE0F';
      main.appendChild(cv);
      main.appendChild(hand);
      const ctx = cv.getContext('2d');
      ctx.scale(dpr, dpr);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const total = Math.max(2000, Math.min(4000, strokes.length * 450));
      const per = Math.max(60, total / strokes.length);
      const a = { key: this.symbol + '|' + this.tf, cv: cv, hand: hand, raf: 0 };
      this._auto.anim = a;
      let k = 0, t0 = null;
      const done = () => {
        this._stopAutoAnim();
        if (this._auto.dirty) this._scheduleAuto();
      };
      const frame = (t) => {
        if (this._auto.anim !== a) return;
        if (t0 == null) t0 = t;
        const st = strokes[k];
        const f = Math.max(0, Math.min(1, (t - t0) / per));
        ctx.clearRect(0, 0, W, H);
        const tip = drawPartial(ctx, st.pts, f, st.color);
        hand.style.transform = 'translate(' + Math.round(tip.x) + 'px,' + Math.round(tip.y) + 'px)';
        if (f >= 1) {
          try { this.chart.createOverlay(this._autoSpec(st.s)); } catch (e) { console.error('AI Art:', e); }
          k++;
          t0 += per; // giữ đúng nhịp tổng thời gian dù khung hình lệch
          if (k >= strokes.length) { done(); return; }
        }
        a.raf = requestAnimationFrame(frame);
      };
      const p0 = strokes[0].pts[0];
      hand.style.transform = 'translate(' + Math.round(p0.x) + 'px,' + Math.round(p0.y) + 'px)';
      a.raf = requestAnimationFrame(frame);
    }


    _autoFigures(r, on, raw, studies, out) {
      const last = raw.length - 1;
      const ts = (i) => raw[Math.max(0, Math.min(last, i))].timestamp;
      const pt = (i, v) => ({ timestamp: ts(i), value: v });
      const fp = (v) => fmtPrice(v, this.decimals);
      const pct = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + VST.fmtPct(Math.abs(v)) + '%';
      const P = AUTO_COLORS;
      // edge: chừa chỗ cho kịch bản ở mép phải, nhãn vùng / đường kéo dài đặt ngay trước chỗ đó.
      const edge = this._auto.room || 0;
      // cur: mục đang vẽ (đặt bởi has) → spec._k, dùng cho dấu nhận biết và hiệu ứng.
      // Hồ sơ khối lượng, sóng Elliott, kịch bản và đường trên khung chỉ báo dưới: chỉ xem (fixed), không sửa được.
      let cur = '';
      const FIXED = { vp: 1, elliott: 1, plan: 1 };
      const add = (name, points, extendData, extra) => {
        const e = Object.assign({ edge: edge }, extendData);
        if (FIXED[cur] || (extra && extra.paneId)) e.fixed = true;
        out.push(Object.assign({ name: name, points: points, extendData: e, _k: cur, _m: meta }, extra || {}));
      };
      const has = (k) => { cur = k; meta = null; return on.indexOf(k) >= 0; };
      // Thông tin của hình sắp thêm: tên, độ tin cậy, lý do (hiện khi rê chuột / chạm, và để lọc theo độ tin cậy).
      let meta = null;
      const about = (name, z) => { meta = { name: name, conf: z && z.conf != null ? z.conf : null, why: (z && z.why) || [] }; };
      const line = (color) => ({ styles: { line: { color: color, size: 1 } } });

      // Thứ tự: nền trước (hộp, vùng), đường sau, nhãn nến cuối cùng, để nét chính không bị vùng tô che.
      if (has('vp') && r.vp) {
        const v = r.vp;
        about('Vùng khối lượng lớn', v);
        add('vstAutoVp', [pt(v.from, v.lo)], { bins: v.bins, lo: v.lo, step: v.step, poc: v.bins.indexOf(Math.max.apply(null, v.bins)), color: P.vp, pocColor: P.poc });
        v.nodes.filter((z) => !z.poc).forEach((z) => add('vstAutoZone', [pt(v.from, z.hi), pt(v.from, z.lo)], { color: P.vp, toEdge: true, alpha: '1c', text: 'Vùng KL lớn ' + fp((z.lo + z.hi) / 2), short: 'KL ' + fp((z.lo + z.hi) / 2) }));
        const mid = (v.poc.lo + v.poc.hi) / 2;
        add('vstAutoLine', [pt(v.from, mid), pt(last, mid)], { color: P.poc, size: 1.5, extend: 'right', text: 'POC ' + fp(mid), textAt: 'edge' });
        add('vstAutoLine', [pt(v.from, v.vah), pt(last, v.vah)], { color: P.poc, dash: true, extend: 'right', text: 'VAH ' + fp(v.vah), textAt: 'edge', plain: true });
        add('vstAutoLine', [pt(v.from, v.val), pt(last, v.val)], { color: P.poc, dash: true, extend: 'right', text: 'VAL ' + fp(v.val), textAt: 'edge', plain: true, textDy: 9 });
      }
      if (has('wyckoff') && r.wyckoff) {
        const w = r.wyckoff, acc = w.kind === 'accumulation';
        about(acc ? 'Có thể là vùng tích lũy' : 'Có thể là vùng phân phối', w);
        add('vstAutoZone', [pt(w.i0, w.hi), pt(w.i1, w.lo)], { color: P.wyckoff, alpha: '16', border: true, text: acc ? 'Tích lũy? ' : 'Phân phối? ' });
        w.marks.forEach((m) => add('vstAutoMark', [pt(m.i, m.price)], { text: m.label, color: P.wyckoff, pos: m.pos, shape: 'none' }));
      }
      if (has('darvas') && r.darvas) {
        r.darvas.forEach((b) => {
          about('Hộp Darvas ' + fp(b.lo) + '–' + fp(b.hi), b);
          const col = b.status === 'down' ? P.down : b.status === 'up' ? P.up : P.channel;
          add('vstAutoZone', [pt(b.i0, b.hi), pt(b.i1, b.lo)], { color: col, alpha: '12', border: true, text: b.status === 'open' ? 'Hộp Darvas' : b.status === 'up' ? 'Vượt hộp' : 'Thủng hộp' });
        });
      }
      if (has('sr') && r.sr) {
        r.sr.forEach((z) => {
          const res = z.kind === 'resistance', rg = fp(z.lo) + '–' + fp(z.hi);
          about((res ? 'Kháng cự ' : 'Hỗ trợ ') + rg, z);
          add('vstAutoZone', [pt(z.first, z.hi), pt(z.first, z.lo)], { color: res ? P.down : P.up, toEdge: true, alpha: z.conf >= 65 ? '2e' : '1c', border: true,
            text: (res ? 'Kháng cự ' : 'Hỗ trợ ') + rg + ' (' + z.touches + ' lần)', short: (res ? 'KC ' : 'HT ') + fp((z.lo + z.hi) / 2) });
        });
      }
      if (has('conf') && r.conf) {
        r.conf.forEach((z) => {
          about('Vùng hội tụ ' + fp(z.lo) + '–' + fp(z.hi), z);
          add('vstAutoZone', [pt(Math.max(0, last - 40), z.hi), pt(Math.max(0, last - 40), z.lo)], { color: P.conf, toEdge: true, alpha: '3a', border: true,
            text: 'Hội tụ ' + z.n + ' cách ' + fp((z.lo + z.hi) / 2), short: 'Hội tụ ' + fp((z.lo + z.hi) / 2) });
        });
      }
      if (has('sd') && r.sd) {
        r.sd.forEach((z) => {
          const dm = z.kind === 'demand', rg = fp(z.lo) + '–' + fp(z.hi);
          about((dm ? 'Vùng cầu ' : 'Vùng cung ') + rg, z);
          add('vstAutoZone', [pt(z.i0, z.hi), pt(z.i0, z.lo)], { color: dm ? P.demand : P.supply, toEdge: true, alpha: '26', text: (dm ? 'Vùng cầu ' : 'Vùng cung ') + rg, short: (dm ? 'Cầu ' : 'Cung ') + fp((z.lo + z.hi) / 2) });
        });
      }
      if (has('gaps') && r.gaps) {
        r.gaps.forEach((g) => {
          about((g.dir === 'up' ? 'Gap tăng ' : 'Gap giảm ') + 'chưa lấp', null);
          add('vstAutoZone', [pt(g.i - 1, g.hi), pt(g.i - 1, g.lo)], { color: P.gap, toEdge: true, alpha: '26',
            text: (g.dir === 'up' ? 'Gap tăng ' : 'Gap giảm ') + fp(g.lo) + '–' + fp(g.hi), short: 'Gap ' + fp((g.lo + g.hi) / 2) });
        });
      }
      if (has('smc') && r.smc) {
        r.smc.ob.forEach((z) => {
          const bull = z.kind === 'bull', rg = fp(z.lo) + '–' + fp(z.hi);
          about((bull ? 'Order block tăng ' : 'Order block giảm ') + rg, z);
          add('vstAutoZone', [pt(z.i, z.hi), pt(z.i, z.lo)], { color: bull ? P.obUp : P.obDown, toEdge: true, alpha: '26', border: true, text: (bull ? 'OB tăng ' : 'OB giảm ') + rg, short: 'OB ' + fp((z.lo + z.hi) / 2) });
        });
        r.smc.fvg.forEach((z) => {
          const bull = z.kind === 'bull', rg = fp(z.lo) + '–' + fp(z.hi);
          about((bull ? 'FVG tăng ' : 'FVG giảm ') + rg, z);
          add('vstAutoZone', [pt(z.i - 1, z.hi), pt(z.i - 1, z.lo)], { color: bull ? P.fvgUp : P.fvgDown, toEdge: true, alpha: '1c', dash: true, text: (bull ? 'FVG tăng ' : 'FVG giảm ') + rg, short: 'FVG ' + fp((z.lo + z.hi) / 2) });
        });
      }
      if (has('fib') && r.fib) {
        about('Fibonacci thoái lui, sóng ' + (r.fib.dir === 'up' ? 'tăng' : 'giảm'), r.fib);
        add('vstFib', [pt(r.fib.start.i, r.fib.start.price), pt(r.fib.end.i, r.fib.end.price)], { extend: true }, line(P.fib));
      }
      if (has('fibFan') && r.fibFan) {
        about('Quạt Fibonacci', null);
        add('vstFibFan', [pt(r.fibFan.start.i, r.fibFan.start.price), pt(r.fibFan.end.i, r.fibFan.end.price)], {}, line(P.fib));
      }
      if (has('fibExt') && r.fibExt) {
        const x = r.fibExt;
        about('Fibonacci mở rộng', x);
        add('vstFibExt', [pt(x.a.i, x.a.price), pt(x.b.i, x.b.price), pt(x.c.i, x.c.price)], {}, line(P.fibExt));
      }
      if (has('fibTime') && r.fibTime) {
        const x = r.fibTime;
        about('Vùng thời gian Fibonacci', x);
        add('vstFibTrendTime', [pt(x.a.i, x.a.price), pt(x.b.i, x.b.price), pt(x.c.i, x.c.price)], {}, line(P.fibExt));
      }
      if (has('reg') && r.reg) {
        const x = r.reg;
        about('Kênh hồi quy', x);
        add('vstRegression', [pt(x.i0, x.start), pt(x.i1, x.end)], {}, line(P.reg));
      }
      if (has('pitch') && r.pitch) {
        about(r.pitch.name, r.pitch);
        add(r.pitch.tool, r.pitch.points.map((q) => pt(q.i, q.price)), {}, line(P.pitch));
      }
      if (has('avwap') && r.avwap) {
        r.avwap.forEach((v) => {
          about('VWAP neo từ ' + v.tag + ': ' + fp(v.value), v);
          add('vstAnchoredVwap', [pt(v.i, v.price)], {}, line(v.tag === 'đỉnh' ? P.down : v.tag === 'đáy' ? P.up : P.avwap));
        });
      }
      if (has('pivot') && r.pivot) {
        const x = r.pivot;
        x.levels.forEach((lv) => {
          const cam = lv.kind === 'cam';
          about('Pivot ' + lv.name + ' ' + fp(lv.price), null);
          const col = cam ? P.cam : lv.name === 'P' ? P.pivot : lv.name[0] === 'R' ? P.down : P.up;
          add('vstAutoLine', [pt(x.from, lv.price), pt(last, lv.price)], { color: col, dash: cam, size: lv.name === 'P' ? 1.5 : 1, extend: 'right',
            text: lv.name + ' ' + fp(lv.price), textAt: 'edge', plain: cam, textDy: cam ? 9 : -9 });
        });
      }
      if (has('keylv') && r.keylv) {
        r.keylv.forEach((l) => {
          about(l.name + ' ' + fp(l.price), null);
          add('vstAutoLine', [pt(l.i, l.price), pt(last, l.price)], { color: l.side > 0 ? P.down : l.side < 0 ? P.up : P.keylv, dash: !l.big, size: l.big ? 1.5 : 1, extend: 'right', text: l.name + ' ' + fp(l.price), textAt: 'edge', plain: true });
        });
      }
      if (has('liq') && r.liq) {
        r.liq.eq.forEach((e) => {
          const hi = e.kind === 'high';
          about((hi ? 'Đỉnh bằng nhau ' : 'Đáy bằng nhau ') + fp(e.price), e);
          add('vstAutoLine', [pt(e.i0, e.price), pt(Math.max(e.i1, e.i0 + 1), e.price)], { color: P.liq, dash: true, size: 1.5, extend: 'right', text: e.n + (hi ? ' đỉnh bằng ' : ' đáy bằng ') + fp(e.price), textAt: 'edge', plain: true });
        });
      }
      if (has('harmonic') && r.harmonic) {
        r.harmonic.forEach((h) => {
          const col = h.dir === 'up' ? P.patUp : P.patDown;
          const D = h.points[h.points.length - 1], proj = h.status === 'projected';
          about(h.name + (h.dir === 'up' ? ' tăng' : ' giảm'), h);
          add('vstAutoPath', h.points.map((q) => pt(q.i, q.price)), { color: col, labels: h.points.map((q) => q.label), dash: proj,
            title: h.name + (h.dir === 'up' ? ' tăng' : ' giảm') + (h.status === 'forming' ? ' (đang hình thành)' : proj ? ' (chờ D)' : '') });
          const zi = proj ? last : D.i;
          add('vstAutoZone', [pt(zi, h.prz.hi), pt(zi, h.prz.lo)], { color: col, toEdge: true, alpha: '22', border: true, dash: proj, text: (proj ? 'Vùng D dự kiến ' : 'Vùng đảo chiều ') + h.name, short: 'D ' + h.name });
          h.targets.forEach((tg, k) => add('vstAutoLine', [pt(D.i, tg), pt(last, tg)], { color: col, dash: true, extend: 'right',
            text: 'Mục tiêu ' + (k ? '0,618' : '0,382') + ' AD ' + fp(tg), short: 'MT ' + fp(tg), textAt: 'edge', plain: true }));
        });
      }
      if (has('trend') && r.trend) {
        r.trend.lines.forEach((l) => {
          const sup = l.kind === 'support';
          about((sup ? 'Hỗ trợ xu hướng' : 'Kháng cự xu hướng') + (l.minor ? ' (phụ)' : ''), l);
          add('vstAutoLine', [pt(l.p1.i, l.p1.price), pt(l.p2.i, l.p2.price)], { color: sup ? P.up : P.down, size: l.minor ? 1 : 2, dash: !!l.minor, extend: 'right',
            text: (sup ? 'Hỗ trợ xu hướng' : 'Kháng cự xu hướng') + ' (' + l.touches + ' chạm)', short: 'XH ' + l.touches + ' chạm', textAt: 'edge', textDy: sup ? 10 : -10 });
        });
        (r.trend.broken || []).forEach((l) => {
          const sup = l.kind === 'support';
          about(sup ? 'Vừa thủng hỗ trợ xu hướng' : 'Vừa vượt kháng cự xu hướng', { conf: l.conf, why: l.why });
          add('vstAutoLine', [pt(l.p1.i, l.p1.price), pt(l.p2.i, l.p2.price)], { color: sup ? P.down : P.up, size: 1.5, dash: true, extend: 'right',
            text: sup ? 'Vừa thủng hỗ trợ xu hướng' : 'Vừa vượt kháng cự xu hướng', short: sup ? 'Thủng XH' : 'Vượt XH', textAt: 'edge', textDy: sup ? 10 : -10 });
        });
        const ch = r.trend.channel;
        if (ch) {
          about('Kênh giá', ch);
          add('vstAutoLine', [pt(ch.p1.i, ch.p1.price), pt(ch.p2.i, ch.p2.price)], { color: P.channel, dash: true, size: 1.5, extend: 'right', text: 'Kênh giá', short: 'Kênh', textAt: 'edge', textDy: ch.base === 'support' ? -10 : 10 });
        }
      }
      if (has('struct') && r.struct) {
        const x = r.struct;
        about('Cấu trúc thị trường', { why: x.why });
        x.labels.forEach((l) => add('vstAutoMark', [pt(l.i, l.price)], { text: l.label, color: l.label === 'HH' || l.label === 'HL' ? P.up : P.down, pos: l.type === 'H' ? 'above' : 'below', shape: 'none', plain: true }));
        x.events.forEach((e) => {
          const up = e.dir === 'up';
          about(e.type + (up ? ' tăng ' : ' giảm ') + fp(e.price), { conf: e.conf, why: [e.type === 'BOS' ? 'phá vỡ theo xu hướng đang có' : 'phá ngược xu hướng, dấu hiệu đổi chiều đầu tiên'].concat(e.why || []) });
          add('vstAutoLine', [pt(e.from, e.price), pt(e.i, e.price)], { color: up ? P.up : P.down, size: e.type === 'CHoCH' ? 1.5 : 1, dash: e.type === 'CHoCH', text: e.type, textAt: 'mid', plain: true, textDy: up ? -8 : 9 });
        });
        if (x.hold) {
          about((x.bias === 'up' ? 'Xu hướng tăng còn giữ khi trên ' : 'Xu hướng giảm còn giữ khi dưới ') + fp(x.hold.price), x);
          add('vstAutoLine', [pt(x.hold.i, x.hold.price), pt(last, x.hold.price)], { color: P.struct, dash: true, extend: 'right', text: 'Mốc đổi chiều ' + fp(x.hold.price), short: 'Đổi chiều ' + fp(x.hold.price), textAt: 'edge', plain: true });
        }
      }
      if (has('patterns') && r.patterns) {
        r.patterns.forEach((p) => {
          const col = p.dir === 'up' ? P.patUp : P.patDown;
          const title = p.name + (VST.chartAuto.STATUS[p.status] || '');
          about(title, p);
          if (p.upper && p.lower) {
            add('vstAutoLine', [pt(p.upper.p1.i, p.upper.p1.price), pt(p.upper.p2.i, p.upper.p2.price)], { color: col, size: 1.5, text: title, short: p.name, textAt: 'start' });
            add('vstAutoLine', [pt(p.lower.p1.i, p.lower.p1.price), pt(p.lower.p2.i, p.lower.p2.price)], { color: col, size: 1.5 });
            if (p.points.length >= 2) add('vstAutoPath', p.points.map((q) => pt(q.i, q.price)), { color: col, labels: p.points.map((q) => q.label), dash: true });
          } else if (p.points.length >= 2) {
            add('vstAutoPath', p.points.map((q) => pt(q.i, q.price)), { color: col, labels: p.points.map((q) => q.label), title: title, short: p.name });
          }
          if (p.neckline) add('vstAutoLine', [pt(p.neckline.p1.i, p.neckline.p1.price), pt(p.neckline.p2.i, p.neckline.p2.price)],
            { color: col, dash: true, text: /upHandle$/.test(p.type) ? 'Miệng cốc' : 'Đường cổ', textAt: 'mid', plain: true });
          if (p.status === 'done' || p.status === 'faded') return; // đã đạt mục tiêu / phá vỡ hụt: chỉ giữ hình, không kéo mức mục tiêu / điểm hỏng nữa
          const from = Math.min(p.end, last - 3);
          add('vstAutoLine', [pt(from, p.target), pt(last, p.target)], { color: col, dash: true, size: 1.5, extend: 'right',
            text: 'Mục tiêu ' + p.name.toLowerCase() + ' ' + fp(p.target), short: 'MT ' + fp(p.target), textAt: 'edge' });
          if (p.stop != null) add('vstAutoLine', [pt(from, p.stop), pt(last, p.stop)], { color: P.pivot, dash: true, size: 1, extend: 'right',
            text: 'Hỏng ' + p.name.toLowerCase() + ' ' + fp(p.stop), short: 'Hỏng ' + fp(p.stop), textAt: 'edge', plain: true });
        });
      }
      if (has('div') && r.div) {
        r.div.forEach((v) => {
          const bull = v.dir === 'bull', hid = v.type === 'hidden';
          const col = bull ? P.up : P.down;
          const name = 'Phân kỳ ' + (hid ? 'ẩn ' : '') + (v.ind === 'rsi' ? 'RSI ' : 'MACD ') + (bull ? 'tăng' : 'giảm');
          about(name, v);
          add('vstAutoLine', [pt(v.a.i, v.a.price), pt(v.b.i, v.b.price)], { color: col, size: 2, dash: hid, text: name, short: 'PK ' + (v.ind === 'rsi' ? 'RSI' : 'MACD'), textAt: 'end', textDy: bull ? 12 : -12 });
          const st = studies[v.ind];
          if (st) add('vstAutoLine', [pt(v.a.vi, v.a.val), pt(v.b.vi, v.b.val)], { color: col, size: 2, dash: hid, text: bull ? 'PK tăng' : 'PK giảm', textAt: 'end', textDy: bull ? 10 : -10 }, { paneId: paneOf(st.uid) });
        });
      }
      if (has('elliott') && r.elliott) {
        const e = r.elliott;
        about('Sóng Elliott (gợi ý)', e);
        add('vstAutoPath', e.waves.map((w) => pt(w.i, w.price)), { color: P.elliott, labels: e.waves.map((w) => (w.label === '0' ? '' : w.label)), circle: true, title: 'Sóng Elliott (gợi ý)' });
        if (e.abc.length) {
          const w5 = e.waves[5];
          add('vstAutoPath', [pt(w5.i, w5.price)].concat(e.abc.map((w) => pt(w.i, w.price))), { color: P.elliott, labels: [''].concat(e.abc.map((w) => w.label)), circle: true, dash: true });
        }
        if (e.next) add('vstAutoZone', [pt(last, e.next.hi), pt(last, e.next.lo)], { color: P.elliott, toEdge: true, alpha: '22', dash: true, border: true, text: 'Mục tiêu sóng 5: ' + fp(e.next.lo) + '–' + fp(e.next.hi), short: 'Sóng 5' });
      }
      if (has('liq') && r.liq) {
        r.liq.sweeps.forEach((k) => {
          const up = k.dir === 'up';
          about(up ? 'Quét đáy ' + fp(k.price) : 'Quét đỉnh ' + fp(k.price), k);
          add('vstAutoMark', [pt(k.i, up ? raw[k.i].low : raw[k.i].high)], { text: up ? 'Quét đáy' : 'Quét đỉnh', color: P.liq, pos: up ? 'below' : 'above' });
        });
      }
      if (has('volx') && r.volx) {
        r.volx.forEach((k) => {
          const up = k.dir !== 'down';
          about(k.name, k);
          add('vstAutoMark', [pt(k.i, up ? raw[k.i].low : raw[k.i].high)], { text: k.name, color: k.dir === 'up' ? P.up : k.dir === 'down' ? P.down : P.pivot, pos: up ? 'below' : 'above', shape: 'none' });
        });
      }
      if (has('candles') && r.candles) {
        r.candles.forEach((k) => {
          const up = k.dir === 'up';
          about(k.name, k);
          add('vstAutoMark', [pt(k.i, up ? raw[k.i].low : raw[k.i].high)], { text: k.name, color: up ? P.up : P.down, pos: up ? 'below' : 'above' });
        });
      }
      if (has('plan') && r.plan) {
        const pl = r.plan, t = pl.trade;
        add('vstAutoPlan', [pt(last, pl.close)], {
          shift: this._auto.col || 0,
          upColor: P.up, downColor: P.down, entryColor: P.entry,
          up: { from: pl.close, level: pl.up.level, target: pl.up.target, text: 'Vượt ' + fp(pl.up.level) + ' → ' + fp(pl.up.target) },
          down: { from: pl.close, level: pl.down.level, target: pl.down.target, text: 'Thủng ' + fp(pl.down.level) + ' → ' + fp(pl.down.target) },
          trade: t ? { entry: t.entry, target: t.target, stop: t.stop, texts: {
            entry: 'Mua ' + fp(t.entry) + ' · lời/lỗ ' + (Math.round(t.rr * 10) / 10).toString().replace('.', ','),
            target: 'Mục tiêu ' + fp(t.target) + ' (' + pct(t.targetPct) + ')',
            stop: 'Cắt lỗ ' + fp(t.stop) + ' (' + pct(t.stopPct) + ')' },
            short: { entry: 'Mua ' + fp(t.entry), target: 'MT ' + fp(t.target), stop: 'Cắt ' + fp(t.stop) } } : null,
        });
      }
    }

    // Hộp tích chọn của nút "AI Art": bật / tắt từng mục, mỗi dòng có tóm tắt kết quả cho mã đang xem.
    // Mục vừa bật (và nút "AI vẽ lại") vẽ bằng hiệu ứng bàn tay; dữ liệu tự làm mới thì vẽ ngay, không hiệu ứng.
    openAutoPanel(anchor) {
      const A = VST.chartAuto;
      if (!A) return;
      let el = this._auto.panel;
      if (el && !el.hidden) { this._closeAutoPanel(); return; }
      if (!el) {
        el = document.createElement('div');
        el.className = 'ca-panel';
        el.setAttribute('role', 'dialog');
        el.setAttribute('aria-label', 'AI Art');
        el.hidden = true;
        // Kết quả đo sẵn trên giá quá khứ của từng mục (js/chart-auto-check.js MEASURED).
        const past = (k) => {
          const m = VST.chartAutoCheck && VST.chartAutoCheck.measured(k);
          return m ? ' <i class="ca-ms is-' + m.level + '" title="' + esc(m.title) + '">' + m.text + '</i>' : '';
        };
        el.innerHTML =
          '<div class="ca-head"><h3>AI Art</h3>' +
          (VST.chartAutoCheck ? '<button type="button" data-act="check" title="Đo trên giá quá khứ của mã đang xem: từng loại hình đúng bao nhiêu lần, so với đặt ngẫu nhiên">Kiểm chứng</button>' : '') +
          '<button type="button" data-act="redo" title="Hiện lại hình đã xóa và vẽ lại toàn bộ cho mã đang xem">AI vẽ lại</button>' +
          '<button type="button" data-act="all">Chọn tất cả</button><button type="button" data-act="none">Bỏ chọn</button>' +
          '<button type="button" class="cs-x" data-act="close" aria-label="Đóng">' + icon(ICON.close) + '</button></div>' +
          '<div class="ca-bar" role="group" aria-label="Bộ chọn nhanh">' + A.PRESETS.map((p) => '<button type="button" data-preset="' + p.id + '">' + esc(p.label) + '</button>').join('') + '</div>' +
          '<div class="ca-bar" role="group" aria-label="Độ tin cậy tối thiểu"><span>Độ tin cậy</span>' + [[0, 'Tất cả'], [45, 'Từ vừa'], [65, 'Chỉ cao']].map((m) => '<button type="button" data-min="' + m[0] + '">' + m[1] + '</button>').join('') + '</div>' +
          '<p class="ca-brief" data-brief hidden></p>' +
          '<ul class="ca-list" role="list">' + A.ITEMS.map((it, k) =>
            (!k || A.ITEMS[k - 1].g !== it.g ? '<li class="ca-group">' + esc(it.g) + '</li>' : '') +
            '<li><label class="ca-item" title="' + esc(it.hint) + '"><input type="checkbox" data-key="' + it.key + '">' +
            '<span class="ca-text"><span>' + esc(it.label) + ' <i class="ca-conf" data-conf="' + it.key + '" hidden></i>' + past(it.key) + '</span><small data-sum="' + it.key + '"></small><small class="ca-chk" data-chk="' + it.key + '" hidden></small></span></label></li>').join('') + '</ul>' +
          '<p class="ca-note">Số trong khung là độ khớp quy tắc 0–100, không phải xác suất thắng.' +
          (VST.chartAutoCheck ? ' ▲ hơn, ▼ kém, ≈ không khác đặt ngẫu nhiên (điểm %), đo trên ' + esc(VST.chartAutoCheck.MEASURED.label) + '.' : '') +
          ' Chạm vào hình để xem lý do. Thuật toán quy tắc cố định, không dùng mô hình AI, chỉ để tham khảo.</p>';
        document.body.appendChild(el);
        this._auto.panel = el;
        el.addEventListener('change', (e) => {
          if (!e.target.dataset.key) return;
          const keys = [].slice.call(el.querySelectorAll('input[data-key]:checked')).map((x) => x.dataset.key);
          const added = keys.filter((k) => this._auto.on.indexOf(k) < 0);
          this.setAutoDraw(keys, { animate: added });
        });
        el.addEventListener('click', (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          if (b.dataset.min != null) { this.setAutoMin(+b.dataset.min); return; }
          if (b.dataset.preset) {
            const pr = A.PRESETS.find((p) => p.id === b.dataset.preset);
            this._closeAutoPanel();
            this.setAutoDraw(pr.keys, { animate: pr.keys });
            return;
          }
          const act = b.dataset.act;
          if (!act) return;
          if (act === 'close') { this._closeAutoPanel(); return; }
          if (act === 'check') { this._runAutoCheck(b); return; }
          if (act === 'none') { this.setAutoDraw([]); return; }
          // Vẽ nhiều hình: đóng hộp để thấy hiệu ứng trên biểu đồ (hộp che biểu đồ trên điện thoại).
          this._closeAutoPanel();
          if (act === 'redo') this.redrawAuto();
          else this.setAutoDraw(A.KEYS, { animate: A.KEYS.filter((k) => this._auto.on.indexOf(k) < 0) });
        });
        document.addEventListener('pointerdown', (e) => {
          if (!el.hidden && !el.contains(e.target) && !(this.els.autoBtn && this.els.autoBtn.contains(e.target))) this._closeAutoPanel();
        });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el.hidden) this._closeAutoPanel(); });
        window.addEventListener('resize', () => this._closeAutoPanel());
      }
      el.hidden = false;
      this._renderAutoPanel();
      const btn = anchor || this.els.autoBtn;
      if (btn) {
        btn.setAttribute('aria-expanded', 'true');
        const r = btn.getBoundingClientRect(), m = el.getBoundingClientRect();
        el.style.left = Math.max(4, Math.min(r.left, window.innerWidth - m.width - 4)) + 'px';
        el.style.top = Math.max(4, Math.min(r.bottom + 4, window.innerHeight - m.height - 4)) + 'px';
      }
    }

    // Nút "Kiểm chứng": đo từng loại hình trên nến đang có của mã này (js/chart-auto-check.js), chạy từng đoạn ngắn để trang không đứng.
    _runAutoCheck(btn) {
      const CK = VST.chartAutoCheck, raw = this._recent(), key = this.symbol + '|' + this.tf + '|' + raw.length;
      if (!CK || this._auto.checking) return;
      if (raw.length < 260) { this._auto.check = { key: key, few: true }; this._renderAutoPanel(); return; }
      const ui = VST.universe && VST.universe.info && VST.universe.info[this.symbol];
      const q = CK.runner(VST.chartAuto, raw, { limit: ui ? oldBand(this.symbol, ui.exchange) : 0 });
      this._auto.checking = true;
      const stop = (label) => { this._auto.checking = false; btn.textContent = label; btn.disabled = false; };
      btn.disabled = true;
      const step = () => {
        if (this._dead || key.indexOf(this.symbol + '|' + this.tf + '|') !== 0) { stop('Kiểm chứng'); return; } // đã đổi mã / khung
        let end = true;
        try { end = q.next(24); } catch (e) { console.error('AI Art:', e); stop('Kiểm chứng'); return; }
        if (!end) { btn.textContent = 'Đang đo ' + Math.round((100 * q.done()) / q.total) + '%'; setTimeout(step, 0); return; }
        this._auto.check = { key: key, rows: q.rows };
        stop('Đo lại');
        this._renderAutoPanel();
      };
      step();
    }

    _closeAutoPanel() {
      const el = this._auto.panel;
      if (!el || el.hidden) return;
      el.hidden = true;
      if (this.els.autoBtn) this.els.autoBtn.setAttribute('aria-expanded', 'false');
    }

    _renderAutoPanel() {
      const el = this._auto.panel, A = VST.chartAuto;
      if (!el || el.hidden || !A) return;
      const r = this._auto.result;
      const fp = (v) => fmtPrice(v, this.decimals);
      el.querySelectorAll('input[data-key]').forEach((x) => { x.checked = this._auto.on.indexOf(x.dataset.key) >= 0; });
      const min = this._auto.min || 0;
      const bf = el.querySelector('[data-brief]'), raw = this._recent();
      const day = (i) => { const d = new Date((raw[i] ? raw[i].timestamp : 0) + 7 * 3600000), p = (v) => String(v).padStart(2, '0'); return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1); };
      const lines = r && A.brief ? A.brief(r, fp, day) : [];
      bf.hidden = !lines.length;
      bf.textContent = lines.join(' ');
      el.querySelectorAll('[data-sum]').forEach((x) => {
        const best = r ? A.topConf(r, x.dataset.sum) : null;
        x.textContent = r ? A.summary(r, x.dataset.sum, fp) + (best != null && best < min ? ' (đang ẩn vì độ tin cậy thấp)' : '') : 'Chưa có dữ liệu';
      });
      el.querySelectorAll('[data-conf]').forEach((x) => {
        const c = r ? A.topConf(r, x.dataset.conf) : null;
        x.hidden = c == null;
        if (c == null) return;
        const lv = A.confName(c);
        x.className = 'ca-conf ca-' + (lv === 'cao' ? 'hi' : lv === 'vừa' ? 'mid' : 'lo');
        x.textContent = c;
        x.title = 'Độ tin cậy cao nhất trong mục này: ' + c + '/100 (' + lv + ')';
      });
      const ck = this._auto.check && this._auto.check.key.indexOf(this.symbol + '|' + this.tf + '|') === 0 ? this._auto.check : null;
      el.querySelectorAll('[data-chk]').forEach((x) => {
        const c = ck && ck.rows ? ck.rows[x.dataset.chk] : null, v = c && VST.chartAutoCheck.verdict(c);
        x.hidden = !v && !(ck && ck.few);
        x.className = 'ca-chk' + (v ? ' is-' + v.level : '');
        x.textContent = v ? 'Quá khứ mã này: ' + VST.chartAutoCheck.describe(c) : ck && ck.few ? 'Cần ít nhất 260 nến để kiểm chứng' : '';
      });
      el.querySelectorAll('[data-min]').forEach((x) => x.setAttribute('aria-pressed', String(+x.dataset.min === min)));
      el.querySelectorAll('[data-preset]').forEach((x) => {
        const pr = A.PRESETS.find((p) => p.id === x.dataset.preset);
        x.setAttribute('aria-pressed', String(pr.keys.length === this._auto.on.length && pr.keys.every((k) => this._auto.on.indexOf(k) >= 0)));
      });
    }

    // ---------- Thanh chỉnh hình đang chọn ----------

    _buildDrawBar() {
      const host = this.els.main.parentElement;
      if (!host) return;
      const bar = document.createElement('div');
      bar.className = 'dw-bar';
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', 'Chỉnh hình vẽ đang chọn');
      bar.hidden = true;
      bar.innerHTML =
        '<label class="dw-color" title="Màu"><span class="sr-only">Màu</span><input type="color" data-dw="color"></label>' +
        '<button type="button" data-dw="width" title="Độ dày nét"></button>' +
        '<button type="button" data-dw="style" title="Kiểu nét: liền / đứt"></button>' +
        '<button type="button" data-dw="text" title="Sửa chữ">' + icon(ICON.text) + '<span class="sr-only">Sửa chữ</span></button>' +
        '<button type="button" data-dw="extend" title="Kéo dài đường: không / sang phải / hai phía" hidden></button>' +
        '<button type="button" data-dw="tpl" class="dw-tpl" title="Mẫu kiểu: lưu hoặc áp dụng màu, độ dày, kiểu nét" aria-haspopup="menu">Mẫu</button>' +
        '<button type="button" data-dw="lock" title="Khóa / mở khóa hình này"></button>' +
        '<button type="button" data-dw="clone" title="Nhân bản">' + icon(ICON.clone) + '<span class="sr-only">Nhân bản</span></button>' +
        '<button type="button" data-dw="log" class="dw-log" title="Mở Nhật ký lệnh, điền sẵn mã, giá vào, cắt lỗ và chốt lời theo hình vị thế này" hidden>Ghi lệnh</button>' +
        '<button type="button" data-dw="alert" class="dw-log" title="Đặt cảnh báo giá tại mức của đường này" hidden>Cảnh báo</button>' +
        '<button type="button" data-dw="del" title="Xóa (phím Delete)">' + icon(ICON.trash) + '<span class="sr-only">Xóa</span></button>';
      host.appendChild(bar);
      this._bar = bar;
      // Bấm thanh chỉnh không làm biểu đồ bỏ chọn hình.
      bar.addEventListener('pointerdown', (e) => e.stopPropagation());
      bar.addEventListener('input', (e) => { if (e.target.dataset.dw === 'color') this._styleSelected({ color: e.target.value }); });
      bar.addEventListener('change', (e) => { if (e.target.dataset.dw === 'color') this._saveDrawings(); });
      bar.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-dw]');
        const o = this._selectedOverlay();
        if (!b || !o) return;
        const l = this._lineOf(o);
        switch (b.dataset.dw) {
          case 'width': this._styleSelected({ size: l.size >= 4 ? 1 : l.size + 1 }); this._saveDrawings(); break;
          case 'style': this._styleSelected({ style: l.style === 'dashed' ? 'solid' : 'dashed' }); this._saveDrawings(); break;
          case 'text': this._editText(o.id, false); break;
          case 'lock': { const m = this._own(o); if (m) { this.chart.overrideOverlay({ id: m.id, lock: !m.lock }); this._saveDrawings(); } break; }
          case 'clone': this._clone(o); break;
          case 'tpl': { const r = b.getBoundingClientRect(); this._tplMenu(o, r.left, r.bottom + 4); return; }
          case 'extend': { const nx = { segment: 'rayLine', rayLine: 'straightLine', straightLine: 'segment' }[o.name]; if (nx) this._extendLine(o.id, nx); break; }
          case 'del': this.chart.removeOverlay({ id: o.id }); break;
          case 'log': this._logPosition(o); break;
          case 'alert': { const v = this._lineLevel(o), ta = v == null && this._trendAlert(o); if (v != null) this.opts.onLineAlert({ price: v }); else if (ta) this.opts.onLineAlert(ta); break; }
        }
        this._renderDrawBar();
      });
    }

    // Hình Vị thế mua (cổ phiếu, chứng quyền, phái sinh) hoặc Vị thế bán (chỉ phái sinh) của mã Việt Nam → lệnh cho Nhật ký lệnh.
    _positionTrade(o) {
      if (!o || (o.name !== 'vstLong' && o.name !== 'vstShort') || !VST.nav || typeof VST.nav.open !== 'function') return null;
      const s = String(this.symbol || '').toUpperCase(), deriv = /^VN30F/.test(s) || /^41I1/.test(s);
      if (!/^[A-Z0-9]{3,10}$/.test(s) || !(deriv || (VST.universe && VST.universe.info && VST.universe.info[s]) || /^C[A-Z0-9]{3}\d{4}$/.test(s))) return null;
      if (o.name === 'vstShort' && !deriv) return null;
      const p = o.points || [];
      if (!p[0] || p[0].value == null || !p[1] || p[1].value == null) return null;
      const entry = p[0].value, target = p[1].value, stop = p[2] && p[2].value != null ? p[2].value : entry - (target - entry) / 2;
      const r = (v) => Math.round(v * (deriv ? 10 : 100)) / (deriv ? 10 : 100);
      return { sym: s, side: o.name === 'vstShort' ? 'S' : 'B', price: r(entry), stop: r(stop), target: r(target) };
    }
    // Đường ngang / tia ngang / đoạn ngang / mốc giá → mức giá để đặt cảnh báo (trang chủ có onLineAlert).
    _lineLevel(o) {
      if (!o || typeof this.opts.onLineAlert !== 'function' || !/^(horizontalStraightLine|horizontalRayLine|horizontalSegment|priceLine)$/.test(o.name)) return null;
      const p = (o.points || [])[0];
      return p && p.value != null && isFinite(p.value) && p.value > 0 ? p.value : null;
    }
    // Đường xu hướng (đoạn / tia / đường thẳng) → { price: mức hiện tại của đường, line: { t1, p1, t2, p2 } } để đặt cảnh báo cắt đường.
    _trendAlert(o) {
      if (!o || typeof this.opts.onLineAlert !== 'function' || !/^(segment|rayLine|straightLine)$/.test(o.name) || !o.points || o.points.length < 2) return null;
      const a = o.points[0], b = o.points[1];
      if (![a.timestamp, a.value, b.timestamp, b.value].every(Number.isFinite) || a.timestamp === b.timestamp || !(a.value > 0) || !(b.value > 0)) return null;
      const now = Date.now(), v = a.value + (b.value - a.value) * (now - a.timestamp) / (b.timestamp - a.timestamp);
      return v > 0 ? { price: v, line: { t1: a.timestamp, p1: a.value, t2: b.timestamp, p2: b.value } } : null;
    }
    _logPosition(o) {
      const t = this._positionTrade(o);
      if (!t) return;
      VST.nav.open('journal.html?symbol=' + encodeURIComponent(t.sym) + '&side=' + t.side + '&price=' + t.price + (t.stop > 0 ? '&stop=' + t.stop : '') + (t.target > 0 ? '&target=' + t.target : ''));
    }

    _selectedOverlay() { return this._selected ? this.chart.getOverlays({ id: this._selected })[0] || null : null; }

    // Nét của hình: styles.line, hình AI Art chưa đổi nét thì lấy màu / độ dày / nét đứt trong extendData.
    _lineOf(o) {
      const l = (o.styles && o.styles.line) || {};
      const e = (AUTO_TOOLS[o.name] && o.extendData) || {};
      const color = HEX.test(l.color || '') ? l.color : HEX.test(e.color || '') ? e.color : C.accent;
      const size = Math.max(1, Math.min(4, Math.round(l.size || e.size || 1)));
      const style = l.style ? (l.style === 'dashed' ? 'dashed' : 'solid') : e.dash ? 'dashed' : 'solid';
      return { color: color, size: size, style: style };
    }

    // Menu "Mẫu" của hình đang chọn: áp dụng mẫu đã lưu của cùng công cụ, lưu kiểu hiện tại thành mẫu, xóa mẫu.
    _tplMenu(o, x, y) {
      if (!TOOLS[o.name]) return;
      const list = this._toolPrefs.tpl[o.name] || [];
      const cur = this._lineOf(o);
      const swatch = (t) => '<i class="dw-tpl-sw" style="background:' + t.color + '"></i>' + esc(t.n) + ' <span class="dw-tpl-meta">' + t.size + 'px' + (t.style === 'dashed' ? ', đứt' : '') + '</span>';
      const items = list.map((t) => ({ label: swatch(t), run: () => { this._styleSelected({ color: t.color, size: t.size, style: t.style }); this._saveDrawings(); } }));
      items.push({ label: 'Lưu kiểu hiện tại làm mẫu…', run: () => {
        const name = window.prompt('Tên mẫu', 'Mẫu ' + (list.length + 1));
        if (name == null || !name.trim()) return;
        const n = name.trim().slice(0, 40), next = list.filter((t) => t.n !== n);
        next.unshift({ n: n, color: cur.color, size: cur.size, style: cur.style });
        this._toolPrefs.tpl[o.name] = next.slice(0, TPL_MAX);
        this._saveToolPrefs();
      } });
      list.forEach((t) => items.push({ label: 'Xóa mẫu "' + esc(t.n) + '"', run: () => {
        const next = (this._toolPrefs.tpl[o.name] || []).filter((z) => z.n !== t.n);
        if (next.length) this._toolPrefs.tpl[o.name] = next; else delete this._toolPrefs.tpl[o.name];
        this._saveToolPrefs();
      } }));
      this._menuAt(items, x, y, () => this._renderDrawBar());
    }

    _styleSelected(patch) {
      const o = this._own(this._selectedOverlay());
      if (!o) return;
      const l = Object.assign(this._lineOf(o), patch);
      this.chart.overrideOverlay({ id: o.id, styles: { line: { color: l.color, size: l.size, style: l.style, dashedValue: [4, 4] } } });
      // Hình mới của cùng công cụ dùng lại kiểu vừa chọn.
      if (TOOLS[o.name]) { this._toolPrefs.styles[o.name] = { color: l.color, size: l.size, style: l.style }; this._saveToolPrefs(); }
      this._renderDrawBar();
    }

    // Chọn / bỏ chọn một hình bằng mã (như khi nhấn vào hình): hình mới nhân bản / dán / đổi kéo dài được chọn ngay như TradingView,
    // Esc bỏ chọn. Dùng phần nội bộ KLineChart 10.0.3 (setClickOverlayInfo); không có thì thôi.
    _selectOverlay(id) {
      const st = this.chart && this.chart._chartStore;
      if (!st || typeof st.setClickOverlayInfo !== 'function') return false;
      const o = id ? this.chart.getOverlays({ id: id })[0] : null;
      if (id && !o) return false;
      const cur = st.getClickOverlayInfo ? st.getClickOverlayInfo() : {};
      const ev = (name) => (ov, f) => { if (ov && typeof ov[name] === 'function') ov[name]({ chart: this.chart, overlay: ov, figure: f || undefined }); return true; };
      try {
        st.setClickOverlayInfo({ paneId: o ? (o.paneId || CANDLE_PANE) : (cur.paneId || CANDLE_PANE), overlay: o || null, figureType: 'none', figureIndex: -1, figure: null },
          ev('onSelected'), ev('onDeselected'));
      } catch (e) { return false; }
      this._renderDrawBar();
      return true;
    }

    // Đường ngang tại mức giá (menu chuột phải vùng nến: "Vẽ đường ngang tại …", như TradingView). Lưu và hoàn tác được.
    addHLine(price) {
      const list = this.chart.getDataList();
      if (!(price > 0) || !list.length || !this.symbol) return null;
      if (this._hidden) this._toggleHideAll();
      const id = this.chart.createOverlay(this._overlay({ name: 'horizontalStraightLine', points: [{ timestamp: list[list.length - 1].timestamp, value: price }] }));
      this._saveDrawings();
      if (id) this._selectOverlay(id);
      return id;
    }

    // Đổi đường xu hướng giữa đoạn thẳng / tia (sang phải: điểm sớm hơn làm gốc) / đường thẳng, giữ màu, nét, khóa. Lưu và hoàn tác được.
    _extendLine(id, name) {
      const o = this.chart.getOverlays({ id: id })[0];
      if (!o || o.name === name) return;
      const d = this._serialize(o);
      d.name = name;
      if (name === 'rayLine' && d.points.length >= 2 && d.points[0].timestamp > d.points[1].timestamp) d.points = [d.points[1], d.points[0]];
      const clean = cleanDrawing(d);
      if (!clean) return;
      this._applying = true;
      this.chart.removeOverlay({ id: id });
      this._applying = false;
      if (this._selected === id) this._selected = null;
      const nid = this._mk(clean);
      this._saveDrawings();
      if (nid) this._selectOverlay(nid);
    }

    // Dán hình đã sao chép: cùng mã thì lệch 5 nến (khỏi đè lên hình gốc), mã khác thì đúng chỗ cũ (thời gian, giá).
    pasteDrawing() {
      if (!DRAW_CLIP || !this.symbol || this._dead) return false;
      const d = JSON.parse(JSON.stringify(DRAW_CLIP.d));
      if (DRAW_CLIP.symbol === this.symbol) {
        const list = this.chart.getDataList();
        const step = list.length > 1 ? list[list.length - 1].timestamp - list[list.length - 2].timestamp : 86400000;
        d.points = d.points.map((p) => ({ timestamp: p.timestamp + step * 5, value: p.value }));
      }
      if (this._hidden) this._toggleHideAll();
      const id = this._mk(d);
      this._saveDrawings();
      if (id) this._selectOverlay(id);
      return true;
    }

    _clone(o) {
      const list = this.chart.getDataList();
      const step = list.length > 1 ? list[list.length - 1].timestamp - list[list.length - 2].timestamp : 86400000;
      const d = this._serialize(o);
      d.points = d.points.map((p) => ({ timestamp: p.timestamp + step * 5, value: p.value }));
      delete d.lock;
      if (d.extendData && typeof d.extendData === 'object' && d.extendData.src) {
        d.extendData = Object.assign({}, d.extendData);
        delete d.extendData.src; // bản sao là hình mới, không gắn với hình AI Art gốc
      }
      const id = this._mk(d);
      this._saveDrawings();
      if (id) this._selectOverlay(id);
    }

    _renderDrawBar() {
      const bar = this._bar;
      if (!bar) return;
      const o = this._selectedOverlay();
      bar.hidden = !o;
      if (!o) return;
      const l = this._lineOf(o);
      bar.querySelector('[data-dw="color"]').value = l.color;
      bar.querySelector('[data-dw="width"]').innerHTML = '<i class="dw-w" style="height:' + l.size + 'px"></i><span>' + l.size + 'px</span>';
      bar.querySelector('[data-dw="style"]').innerHTML = '<i class="dw-s' + (l.style === 'dashed' ? ' dashed' : '') + '"></i><span class="sr-only">' + (l.style === 'dashed' ? 'Nét đứt' : 'Nét liền') + '</span>';
      const tool = toolOf(o.name);
      bar.querySelector('[data-dw="text"]').hidden = !(tool && tool.text);
      // Đường xu hướng: nút kéo dài (điện thoại không có chuột phải), hình vẽ cho biết đang ở kiểu nào.
      const EXT_IC = { segment: ['M4 14L16 6', 'Không kéo dài'], rayLine: ['M4 14L19 4', 'Kéo dài sang phải'], straightLine: ['M1 16L19 4', 'Kéo dài hai phía'] };
      const xb = bar.querySelector('[data-dw="extend"]'), xi = EXT_IC[o.name];
      xb.hidden = !xi;
      if (xi) xb.innerHTML = icon(xi[0] + (o.name === 'segment' ? 'M4 14h0M16 6h0' : '')) + '<span class="dw-ext">' + xi[1] + '</span>';
      bar.querySelector('[data-dw="log"]').hidden = !this._positionTrade(o);
      bar.querySelector('[data-dw="alert"]').hidden = this._lineLevel(o) == null && !this._trendAlert(o);
      const lb = bar.querySelector('[data-dw="lock"]');
      lb.innerHTML = icon(o.lock ? ICON.lock : ICON.unlock) + '<span class="sr-only">' + (o.lock ? 'Mở khóa' : 'Khóa') + '</span>';
      lb.classList.toggle('active', !!o.lock);
    }

    // ---------- Phím tắt ----------

    _bindKeys() {
      this._bindMultiFinish();
      document.addEventListener('keydown', (e) => {
        const t = e.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        if (document.querySelector('dialog[open]')) return;
        if (this._dead || !this.els.main.isConnected || !this.els.main.offsetParent) return;
        if (this.opts.isActive && !this.opts.isActive()) return; // nhiều ô: chỉ ô đang chọn nhận phím
        const k = e.key;
        if (k === 'Enter' && this._drawing && TOOLS[this._drawing.name] && TOOLS[this._drawing.name].multi) { e.preventDefault(); this._finishMulti(); return; }
        if (k === 'Escape') {
          if (this._menu && !this._menu.hidden) { this._closeMenu(); return; }
          if (this._drawing && TOOLS[this._drawing.name] && TOOLS[this._drawing.name].multi && this._finishMulti()) return; // Esc giữ các điểm đã chạm như TradingView
          if (this._drawing) { this._cancelDrawing(); this._renderTools(); return; }
          if (this._selected) this._selectOverlay(null); // Esc bỏ chọn hình như TradingView
          return;
        }
        if ((k === 'Delete' || k === 'Backspace') && this._selected) {
          e.preventDefault();
          this.chart.removeOverlay({ id: this._selected });
          return;
        }
        const mod = e.ctrlKey || e.metaKey;
        if (mod && !e.altKey && !e.shiftKey && (k === 'c' || k === 'C') && this._selected) {
          const o = this._selectedOverlay();
          const d = o && cleanDrawing(this._serialize(o));
          if (d) {
            e.preventDefault();
            delete d.lock;
            if (d.extendData && typeof d.extendData === 'object' && d.extendData.src) { d.extendData = Object.assign({}, d.extendData); delete d.extendData.src; }
            DRAW_CLIP = { d: d, symbol: this.symbol };
          }
          return;
        }
        if (mod && !e.altKey && !e.shiftKey && (k === 'v' || k === 'V') && DRAW_CLIP && this.symbol) {
          e.preventDefault();
          this.pasteDrawing();
          return;
        }
        // Như TradingView: ← / → cuộn 1 nến (Shift: 10 nến), ↑ / ↓ phóng to / thu nhỏ (Alt+R về khung mặc định nằm ở ALT_KEYS của app.js).
        // Chỉ khi không đang vẽ / chọn hình và con trỏ bàn phím ở ô biểu đồ (hoặc chưa chọn ô nhập nào), để danh sách khác vẫn dùng phím mũi tên.
        if (!e.altKey && /^Arrow(Left|Right|Up|Down)$/.test(k) && !this._selected && !this._drawing && !e.defaultPrevented) {
          const host = this.els.main.closest('.fa-cell') || this.els.main.parentElement;
          if (t && t !== document.body && t !== document.documentElement && !(host && host.contains(t))) return;
          e.preventDefault();
          // Đang phát lại nến: Shift+→ / Shift+← tới / lùi một nến, Shift+↓ phát / dừng (như TradingView).
          if (this._replay && e.shiftKey && k !== 'ArrowUp') {
            if (k === 'ArrowDown') { if (this._replay.timer) this._replayPause(); else this._replayPlay(); }
            else { this._replayPause(); this.replayStep(k === 'ArrowRight' ? 1 : -1); }
            return;
          }
          if (k === 'ArrowLeft' || k === 'ArrowRight') {
            const bs = this.chart.getBarSpace();
            const step = ((bs && bs.bar) || 8) * (e.shiftKey ? 10 : 1);
            this.chart.scrollByDistance(k === 'ArrowLeft' ? step : -step);
          } else {
            const size = this.chart.getSize(CANDLE_PANE, 'main');
            this.chart.zoomAtCoordinate(k === 'ArrowUp' ? 1.15 : 1 / 1.15, size && size.width ? { x: size.width - 1, y: 0 } : undefined);
          }
          return;
        }
        // + / − phóng to, thu nhỏ (thay phím có sẵn của thư viện đã tắt), chỉ ô đang chọn.
        if (!mod && !e.altKey && (k === '+' || k === '-' || k === '_') && !this._drawing) {
          const host = this.els.main.closest('.fa-cell') || this.els.main.parentElement;
          if (t && t !== document.body && t !== document.documentElement && !(host && host.contains(t))) return;
          e.preventDefault();
          const size = this.chart.getSize(CANDLE_PANE, 'main');
          this.chart.zoomAtCoordinate(k === '+' ? 1.15 : 1 / 1.15, size && size.width ? { x: size.width - 1, y: 0 } : undefined);
          return;
        }
        if (e.altKey && !mod && !e.shiftKey && e.code === 'KeyG') { e.preventDefault(); this.openGoTo(); return; }
        if (mod && !e.altKey && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); return; }
        if (mod && !e.altKey && (k === 'y' || k === 'Y')) { e.preventDefault(); this.redo(); return; }
        if (e.altKey && !mod && !e.shiftKey) {
          const code = (e.code || '').replace(/^Key/, '').toLowerCase();
          const tool = Object.keys(TOOLS).map((n) => TOOLS[n]).find((x) => x.key && x.key === code);
          if (tool) {
            e.preventDefault();
            this._toolPrefs.groups[tool.group] = tool.name;
            this._saveToolPrefs();
            this._startDrawing(tool.name, true);
          }
        }
      });
    }

    // ---------- Lưu, khôi phục, hoàn tác ----------

    _serialize(o) {
      const d = { name: o.name, points: o.points.map((p) => ({ timestamp: p.timestamp, value: p.value })) };
      if (o.styles && o.styles.line) d.styles = { line: this._lineOf(o) };
      if (o.lock) d.lock = true;
      if (this._vis && this._vis[o.id]) d.vis = this._vis[o.id];
      if (this._hide && this._hide[o.id]) d.hide = true;
      if (Number.isInteger(o.zLevel) && o.zLevel) d.z = o.zLevel; // thứ tự hiển thị (Đưa lên trên cùng / xuống dưới cùng)
      const t = toolOf(o.name);
      if (o.extendData != null && ((t && t.text) || AUTO_TOOLS[o.name] || (typeof o.extendData === 'object' && (o.extendData.src || Array.isArray(o.extendData.bars))))) d.extendData = o.extendData;
      return d;
    }

    _currentList() {
      return this.chart.getOverlays({ groupId: DRAW_GROUP })
        .filter((o) => (!this._drawing || o.id !== this._drawing.id) && o.points.length && o.points.every((p) => p.timestamp != null))
        .map((o) => this._serialize(o));
    }

    _saveDrawings() {
      if (!this.symbol || this._applying) return;
      const list = this._currentList();
      saveDrawings(this.symbol, list);
      if (VST.chartSync) VST.chartSync.touch(this.symbol); // đưa lên tài khoản sau khi ngừng vẽ 3 giây (js/chart-sync.js)
      this._pushHistory(list);
      this._renderTools();
      this._broadcastDrawings(list);
    }

    // Chia nhiều ô cùng mã: hình vẽ ở một ô hiện ngay ở các ô kia (như TradingView), và ô kia không ghi đè bằng danh sách cũ khi lưu.
    _broadcastDrawings(list) {
      VIEWS.forEach((v) => {
        if (v === this || v._dead || !v.chart || v.symbol !== this.symbol) return;
        if (JSON.stringify(list) === JSON.stringify(v._currentList())) return;
        if (v._drawing) v._cancelDrawing();
        v._pushHistory(list);
        v._applyList(list);
      });
    }

    // Một bước hoàn tác = hình vẽ + danh sách chỉ báo (như TradingView: Ctrl+Z cũng trả lại chỉ báo vừa xóa / vừa đổi).
    _snap(list) { return JSON.stringify({ d: list || this._currentList(), s: this.getStudies() }); }

    // studyEdit: đổi chỉ báo liên tục (kéo thanh trong hộp cài đặt) trong 1 giây gộp thành một bước.
    _pushHistory(list, studyEdit) {
      if (this._applying || !this.symbol) return;
      const json = this._snap(list);
      const h = this._history;
      if (h.stack[h.index] === json) return;
      const now = Date.now();
      if (studyEdit && this._lastStudyPush && now - this._lastStudyPush < 1000 && h.index === h.stack.length - 1 && h.index > 0) {
        h.stack[h.index] = json;
      } else {
        h.stack = h.stack.slice(0, h.index + 1);
        h.stack.push(json);
        if (h.stack.length > MAX_HISTORY) h.stack.shift();
        h.index = h.stack.length - 1;
      }
      this._lastStudyPush = studyEdit ? now : 0;
    }

    // Vẽ lại đúng danh sách hình (không ghi vào lịch sử hoàn tác).
    _applyList(list) {
      this._applying = true;
      this._selected = null;
      this.chart.removeOverlay({ groupId: DRAW_GROUP });
      const clean = list.map(cleanDrawing).filter((d) => d && !replaced(this.symbol, d)); // hoàn tác cũng không gọi lại nét Jarvis bản cũ
      this._vis = {};
      this._hide = {};
      if (clean.length) {
        const ids = this.chart.createOverlay(clean.map((d) => this._overlay(d)));
        (Array.isArray(ids) ? ids : [ids]).forEach((id, i) => {
          if (!id || !clean[i]) return;
          if (clean[i].vis) this._vis[id] = clean[i].vis;
          if (clean[i].hide) this._hide[id] = true;
        });
      }
      setTimeout(() => { this._applying = false; this._renderTools(); }, 0);
    }

    undo() { this._step(-1); }
    redo() { this._step(1); }

    _step(dir) {
      const h = this._history;
      const i = h.index + dir;
      if (!this.symbol || i < 0 || i >= h.stack.length) return;
      this._cancelDrawing();
      h.index = i;
      this._lastStudyPush = 0;
      const e = JSON.parse(h.stack[i]);
      const list = Array.isArray(e) ? e : e.d || [];
      if (JSON.stringify(list) !== JSON.stringify(this._currentList())) {
        this._applyList(list);
        saveDrawings(this.symbol, list);
        this._broadcastDrawings(list);
      }
      if (e.s && JSON.stringify(e.s) !== JSON.stringify(this.getStudies())) {
        this.setStudies(e.s);
        if (this.opts.onStudiesChange) this.opts.onStudiesChange(this.getStudies());
      }
      this._renderTools();
      this._scheduleAuto(); // hoàn tác một lần sửa hình AI Art → hiện lại bản gốc
    }

    // Đổi mã: bỏ hình vẽ của mã cũ, vẽ lại hình đã lưu của mã mới, bắt đầu lịch sử hoàn tác mới.
    _restoreDrawings() {
      const list = loadDrawings(this.symbol).map(cleanDrawing).filter(Boolean);
      this._history = { stack: [this._snap(list)], index: 0 };
      this._applyList(list);
      this._renderTools();
    }
  }

  if (KC && S) registerAll();

  // Đổi giao diện sáng / tối (nút chung trên thanh khung): đọc lại màu, vẽ lại mọi biểu đồ đang mở.
  if (VST.theme && VST.theme.onChange) {
    VST.theme.onChange(function () {
      readColors();
      buildFeatures();
      VIEWS.forEach((v) => v._applyTheme());
    });
  }

  // Mở trang ở hai thẻ trình duyệt: thẻ kia lưu hình vẽ thì thẻ này vẽ lại theo, để lần lưu sau của thẻ này không xóa mất hình của thẻ kia.
  // Vẽ lại hình của các mã (syms: mảng mã, bỏ trống = mọi mã) theo localStorage: thẻ khác lưu, hoặc js/chart-sync.js tải hình từ tài khoản.
  function reloadDrawings(syms) {
    VIEWS.forEach((v) => {
      if (v._dead || !v.chart || !v.symbol || v._applying || (syms && syms.indexOf(v.symbol) < 0)) return;
      const list = loadDrawings(v.symbol).map(cleanDrawing).filter(Boolean);
      if (JSON.stringify(list) === JSON.stringify(v._currentList().map(cleanDrawing).filter(Boolean))) return;
      if (v._drawing) v._cancelDrawing();
      v._pushHistory(list);
      v._applyList(list);
      v._olderForDrawings();
    });
  }
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('storage', (e) => { if (e.key === DRAW_KEY) reloadDrawings(null); });

  VST.fmtPrice = fmtPrice;
  VST.fmtPct = function (v) { return nfFix(2).format(v); };
  VST.fmtVolume = fmtVolume;
  VST.fmtDate = function (t) { return fmtTime(t); };
  VST.ChartView = ChartView;
  ChartView.reloadDrawings = reloadDrawings;
  // Lớp Jarvis của các mã vừa đổi: mọi ô đang xem mã đó vẽ lại.
  ChartView.refreshJarvis = function (syms, fit) { VIEWS.forEach((v) => { if (!v._dead && v.symbol && syms.indexOf(v.symbol) >= 0) v.refreshJarvis(fit); }); };
  // Chỉ báo Jarvis uid có đang bật ở ô nào xem mã này không (trùng chỉ báo của người dùng thì không thêm).
  ChartView.shows = function (sym, uid) { return Array.from(VIEWS).some((v) => !v._dead && v.symbol === sym && (v._jvOn || []).indexOf(uid) >= 0); };
  ChartView.symbols = function () { return Array.from(new Set(Array.from(VIEWS).filter((v) => !v._dead && v.symbol).map((v) => v.symbol))); };
  // Thêm lại hình đã bị xóa vào hình vẽ của một mã (khôi phục). Trả số hình thêm được.
  ChartView.addDrawings = function (sym, items) {
    const cur = loadDrawings(sym).map(cleanDrawing).filter(Boolean), have = new Set(cur.map((d) => JSON.stringify(d)));
    const add = (items || []).map(cleanDrawing).filter((d) => d && !have.has(JSON.stringify(d)));
    if (!add.length) return 0;
    saveDrawings(sym, cur.concat(add));
    if (VST.chartSync) VST.chartSync.touch(sym);
    reloadDrawings([sym]);
    return add.length;
  };
  // Jarvis vừa vẽ lại một mã: bỏ nét của các bản cũ khỏi hình vẽ lưu ở máy này. Trả số nét đã bỏ.
  ChartView.sweepReplaced = function (sym) {
    const all = readJson(DRAW_KEY, {}), raw = (all && Array.isArray(all[sym]) && all[sym]) || [], keep = loadDrawings(sym);
    if (keep.length === raw.length) return 0;
    saveDrawings(sym, keep);
    if (VST.chartSync) VST.chartSync.touch(sym);
    reloadDrawings([sym]);
    return raw.length - keep.length;
  };
  // Dòng cho hộp "Danh sách hình vẽ": tên công cụ, chữ (nếu có), khóa / ẩn, thời điểm điểm đầu. Hàm thuần.
  function drawingRows(list) {
    return (list || []).map((o, i) => {
      const t = toolOf(o.name);
      const ext = o.extendData;
      let text = typeof ext === 'string' ? ext : ext && typeof ext === 'object' ? (ext.text || ext.title || ext.obj || '') : '';
      if (typeof text !== 'string') text = '';
      text = text.replace(/\s+/g, ' ').trim();
      if (text.length > 40) text = text.slice(0, 39) + '…';
      const auto = !!(AUTO_TOOLS[o.name] || (ext && typeof ext === 'object' && ext.src)), jv = !!(ext && typeof ext === 'object' && /^jv:/.test(ext.src || ''));
      return {
        id: o.id, index: i,
        label: TOOLS[o.name] ? TOOLS[o.name].label : AUTO_TOOLS[o.name] ? (jv ? 'Hình Jarvis' : 'Hình AI Art') : t ? (t.label || o.name) : o.name,
        text: text, auto: auto, jarvis: jv, lock: !!o.lock, visible: o.visible !== false,
        time: o.points && o.points[0] && o.points[0].timestamp != null ? o.points[0].timestamp : null,
      };
    });
  }

  VST.chartTools = {
    GROUPS: GROUPS, TOOLS: TOOLS, cleanDrawing: cleanDrawing, heikinAshi: heikinAshi, renkoOf: renkoOf, lineBreakOf: lineBreakOf, kagiOf: kagiOf, pnfOf: pnfOf, rangeOf: rangeOf, parseSpread: parseSpread, combineSpread: combineSpread, customTf: customTf, groupBars: groupBars, distToPolyline: distToPolyline, dayChange: dayChange, limitBand: limitBand, periodOf: periodOf,
    LOG_AXIS: LOG_AXIS, volRange: volRange, yZoomFactor: yZoomFactor, paneHeightFor: paneHeightFor, jarvisPaneH: jarvisPaneH, jarvisRoom: jarvisRoom, ownPanes: ownPanes, relabelPrice: relabelPrice, patchYZoom: patchYZoom,
    autoSig: autoSig, clipStroke: clipStroke, drawingRows: drawingRows, AUTO_STROKE: AUTO_STROKE, replayStart: replayStart, compareSeries: compareSeries, patternShapes: patternShapes,
  };
})();
