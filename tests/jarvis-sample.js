// Bản vẽ + ý kiến Jarvis GIẢ để soi bố cục và kiểm thử (tests/jarvis-view.test.js, tests/overview-preview.html?page=dashboard&jarvis=1). Số và chữ trong bài đều là số mẫu, không phải nhận định thật.
(function (root) {
  'use strict';
  const D = (d) => Date.parse(d + 'T00:00:00Z');
  const view = (o) => Object.assign({
    at: '2026-12-28T12:30:00Z', day: '2026-12-28', close: 17.8, atr: 0.0269, stance: 'cho', stop: 19.6, q: 'Q3/2026',
    lead: 'Bài mẫu: rẻ theo số sách, nhưng xu hướng giảm chưa có dấu hiệu dừng.',
    tech: 'Đoạn mẫu một. Giá vừa thủng đáy vùng đi ngang 19,35 và nằm dưới cả ba đường trung bình 20, 50, 200 phiên.\nĐoạn mẫu hai. Vùng 19,35 đến 19,6 đổi vai thành kháng cự; dưới giá chỉ còn mốc đo 17,3.',
    fund: 'Đoạn mẫu một. Lợi nhuận bốn quý gần nhất có một khoản bất thường nên P/E trông thấp hơn thực tế.\nĐoạn mẫu hai. Các cách định giá cho kết quả chênh nhau nhiều lần, nên giá trị hợp lý trung bình chỉ dùng để tham khảo.',
    end: 'Đoạn mẫu. Hai phần đang trái chiều nhau: cơ bản ủng hộ, kỹ thuật thì chưa. Chờ giá ngừng tạo đáy mới rồi xét tiếp.',
    wrong: 'Giá đóng cửa trên 19,6 với khối lượng cao hơn trung bình 20 phiên.',
    rank: { q: 'Q3/2026', day: '2026-12-28', score: 70, pos: 100, of: 1400, sector: 'Ngành mẫu', sectorPos: '5/90', pe: 6, pb: 1, price: 17.8, fair: 25, lo: 12, hi: 50, up: 40.4 },
  }, o);
  // Bài lưu từ chat và một dòng của bảng jarvis_notes.
  const chat = (o) => Object.assign({ at: '2026-12-10T03:10:00Z', day: '2026-12-10', close: 18.9, atr: 0.025, q: 'Q3/2026', ask: 'Câu hỏi mẫu: có nên mua thêm không?', lead: 'Bài mẫu lưu từ chat: chưa nên mua thêm.', body: 'Đoạn trả lời mẫu một.\nĐoạn trả lời mẫu hai.' }, o);
  let nid = 0; const note = (sym, v, kind) => ({ id: 'n' + (++nid), symbol: sym, at: v.at, kind: kind || 've', view: v, updated_at: v.at });
  const line = (id, ten, a, b, c) => ({ id: id, name: 'vstAutoLine', ten: ten, why: 'Nét mẫu', points: [{ timestamp: D(a[0]), value: a[1] }, { timestamp: D(b[0]), value: b[1] }], extendData: { color: c, size: 2, extend: 'right', text: ten, textAt: 'edge', axis: true } });
  const row = (sym, v, o) => Object.assign({ symbol: sym, updated_at: 'u-' + sym, layer: { v: 1, at: (v || {}).at || '2026-12-28T12:30:00Z', tf: 'D', day: '2026-12-28', close: 17.8, note: 'Nhận định mẫu.', studies: [], items: [line('m-1', 'Kháng cự 19,6', ['2026-10-02', 19.6], ['2026-12-28', 19.6], '#f23645'), line('m-2', 'Mốc 17,3', ['2026-12-22', 17.3], ['2026-12-28', 17.3], '#2962ff')] }, state: {}, trash: [] }, o);
  // Máy chủ giả tối thiểu: bảng jarvis_layers đọc và lưu lựa chọn được; mọi bảng, hàm khác trả rỗng.
  function client(rows, notes) {
    notes = notes || [];
    const q = function (table) {
      let syms = null, patch = null, sym = null, id = null, max = 1000, del = false; const o = {}, jv = table === 'jarvis_layers', nt = table === 'jarvis_notes';
      ['order', 'select', 'gte', 'lte', 'gt', 'lt', 'neq', 'is', 'range', 'single', 'maybeSingle', 'insert', 'upsert', 'or', 'not', 'ilike'].forEach(function (k) { o[k] = function () { return o; }; });
      o.in = function (_, l) { syms = l; return o; }; o.update = function (p) { patch = p; return o; }; o.eq = function (k, v) { if (k === 'symbol') sym = v; if (k === 'id') id = v; return o; }; o.limit = function (n) { max = n; return o; }; o.delete = function () { del = true; return o; };
      o.then = function (f, g) {
        let data = [], count = null;
        if (nt && del) { const i = notes.findIndex(function (x) { return x.id === id; }); data = i < 0 ? [] : notes.splice(i, 1); }
        else if (nt) { data = notes.filter(function (x) { return !sym || x.symbol === sym; }).sort(function (a, b) { return a.at < b.at ? 1 : -1; }); count = data.length; data = JSON.parse(JSON.stringify(data.slice(0, max))); }
        if (jv && patch) { const r = rows.find(function (x) { return x.symbol === sym; }); Object.assign(r, patch, { updated_at: r.updated_at + 'x' }); data = [{ updated_at: r.updated_at }]; }
        else if (jv) data = syms ? JSON.parse(JSON.stringify(rows.filter(function (r) { return syms.indexOf(r.symbol) >= 0; }))) : rows.map(function (r) { return { symbol: r.symbol, updated_at: r.updated_at, at: r.layer.at }; });
        return Promise.resolve({ data: data, count: count, error: null }).then(f, g);
      };
      return o;
    };
    const ch = { on: function () { return ch; }, subscribe: function () { return ch; }, unsubscribe: function () {} };
    return { from: q, rpc: function () { return q('rpc'); }, channel: function () { return ch; }, removeChannel: function () {}, auth: { getSession: async function () { return { data: { session: null } }; } }, storage: { from: function () { return { download: async function () { return { data: null, error: new Error('mẫu') }; }, list: async function () { return { data: [], error: null }; } }; } } };
  }
  root.JARVIS_SAMPLE = { view: view, chat: chat, note: note, row: row, client: client };
  if (typeof module !== 'undefined') module.exports = root.JARVIS_SAMPLE;
})(typeof window !== 'undefined' ? window : globalThis);
