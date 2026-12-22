// Web Worker của trang Quét mẫu hình: nhận nến từng lô mã, chạy VST.patterns ngoài luồng giao diện nên trang không giật.
// Tin vào: { type: 'init', opts } → { type: 'rows', rows: [[mã, { t, o, h, l, c, v }]] } … → { type: 'finish' };
// sau khi quét xong nhận thêm { type: 'sim', id, cfg } → { type: 'sim', id, res } (chạy thử danh mục, js/pattern-sim.js).
// Tin ra: { type: 'rows', rows } cho mỗi lô, { type: 'stats', stats } khi xong; { type: 'error', message } nếu lỗi.
// Các file tính toán nạp cùng số phiên bản ?v= với chính worker này.
self.window = self;
importScripts('indicators.js' + self.location.search, 'patterns.js' + self.location.search, 'pattern-sim.js' + self.location.search);
var ses = null;
self.onmessage = function (e) {
  var m = e.data || {};
  try {
    if (m.type === 'init') ses = self.VST.patterns.session(m.opts);
    else if (m.type === 'rows') self.postMessage({ type: 'rows', run: m.run, rows: ses.rows(m.rows) });
    else if (m.type === 'sim') self.postMessage({ type: 'sim', id: m.id, res: ses.sim(m.cfg) });
    else if (m.type === 'finish') self.postMessage({ type: 'stats', run: m.run, stats: ses.finish() });
  } catch (err) {
    self.postMessage({ type: 'error', run: m.run, message: String((err && err.message) || err) });
  }
};
