// Kiểm thử hàm thuần của js/report-docx.js (phần chuyển DOM → Word cần trình duyệt, kiểm tra bằng tay qua nút "Xuất Word").
// Chạy: `node tests/report-docx.test.js`.
(function () {
  const path = require('path');
  globalThis.window = globalThis;
  require(path.join(__dirname, '../js/report-docx.js'));
  const H = window.VST.reportDocx._;
  let ok = 0, fail = 0;
  function eq(a, b, name) { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { fail++; console.log('✗ ' + name + ': mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); } }
  eq(H.rgbHex('rgb(0, 183, 79)'), '00B74F', 'rgb → hex');
  eq(H.rgbHex('rgba(29, 66, 137, 0.5)'), '1D4289', 'rgba có độ mờ vẫn lấy màu');
  eq(H.rgbHex('rgba(0, 0, 0, 0)'), null, 'trong suốt → null');
  eq(H.rgbHex('transparent'), null, 'transparent → null');
  eq(H.gradientStops('linear-gradient(90deg, rgb(0, 183, 79) 20%, rgb(29, 66, 137) 100%)'), ['00B74F', '1D4289'], 'màu chuyển: điểm đầu/cuối');
  eq(H.gradientStops('none'), null, 'không có màu chuyển');
  console.log((fail ? '' : '') + ok + '/' + (ok + fail) + ' đạt');
  if (fail) process.exit(1);
})();
