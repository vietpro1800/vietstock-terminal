// Kiểm thử hàm thuần của js/report-edit.js (chọn khối chữ sửa được trên báo cáo). Phần gắn contenteditable/in
// cần trình duyệt, kiểm tra bằng tay trên lớp phủ "Đánh giá chi tiết".
// Chạy: `node tests/report-edit.test.js`.
(function () {
  const path = require('path');
  globalThis.window = globalThis;
  require(path.join(__dirname, '../js/report-edit.js'));
  const E = window.VST.reportEdit;
  let ok = 0, fail = 0;
  function eq(a, b, name) { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { fail++; console.log('✗ ' + name + ': mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); } }
  // Cây nút giả: el('TD', 'id', [con…]) / txt('chữ').
  const txt = (v) => ({ nodeType: 3, nodeValue: v });
  const el = (tag, id, kids) => ({ nodeType: 1, tagName: tag, id: id, childNodes: kids || [] });
  const ids = (list) => list.map((n) => n.id);

  const root = el('ARTICLE', 'root', [
    el('SECTION', 'page', [
      el('H2', 'h', [txt('Kết luận')]),
      el('P', 'p', [txt('Giá '), el('B', 'b', [txt('25.000')]), txt(' đồng')]),
      el('TABLE', 't', [el('TBODY', 'tb', [el('TR', 'tr', [el('TD', 'td1', [txt('P/E')]), el('TD', 'td2', [el('SPAN', 's', [txt('12,3')])]), el('TD', 'td3', [txt('  ')])])])]),
      el('DIV', 'chart', [el('svg', 'svg', [el('text', 'svgt', [txt('100')])]), el('SPAN', 'lbl', [txt('Nhãn')])]),
      el('SPAN', 'mixed', [txt('Trang '), el('svg', 'svg2', [])]),
    ]),
  ]);
  eq(ids(E.targets(root)), ['h', 'p', 'td1', 's', 'lbl'], 'khối ngoài cùng có chữ; bỏ SVG, ô trống và khối chứa biểu đồ');
  eq(ids(E.targets(el('DIV', 'x', [el('IMG', 'i'), el('P', 'q', [txt('a')])]))), ['q'], 'bỏ qua ảnh');
  eq(ids(E.targets(el('DIV', 'y', []))), [], 'không có chữ');
  console.log(ok + '/' + (ok + fail) + ' đạt');
  if (fail) process.exit(1);
})();
