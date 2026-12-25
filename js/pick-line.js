// Dòng trả lời đầu tab Hôm nay (#dly-answer) và Mua gì ngày mai (#tmr-answer): nên xem trước mã nào, mã nào xếp sau (VST.pickLine).
// split(list) → { first, next, last }: last = "để sau" (VST.edge.later), next = lãi quý xấu hoặc đắt mà lãi chưa tăng tốc (VST.earnings.rank từ 2), first = còn lại. Giữ thứ tự của list, bỏ mã trùng. Chỉ nêu mã, không nêu giá.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  // list: [{ symbol, score, prio, by }] (by: tên tiêu chí, có thể thiếu).
  function split(list) {
    const o = { first: [], next: [], last: [] }, seen = {}, E = VST.edge, R = VST.earnings;
    (list || []).forEach(function (x) {
      if (seen[x.symbol]) return; seen[x.symbol] = 1;
      (E && E.later(x) ? o.last : R && R.rank(x.symbol) >= 2 ? o.next : o.first).push(x);
    });
    if (R) o.first.sort(function (a, b) { return R.rank(a.symbol) - R.rank(b.symbol); }); // mã lãi quý tăng nhanh dần đứng đầu, cùng hạng thì giữ nguyên
    return o;
  }
  function html(list, none) {
    const o = split(list), R = VST.earnings, one = function (x) { const t = 'Điểm ' + x.score + (x.by ? ', ' + x.by : '') + '. ' + (R ? R.text(x.symbol) + ' ' : '') + (VST.peRank ? VST.peRank.text(x.symbol) : ''); return '<button type="button" class="dly-sym" data-sym="' + esc(x.symbol) + '" title="' + esc(t.trim()) + '">' + esc(x.symbol) + '</button>'; };
    const all = o.first.length + o.next.length + o.last.length; if (!all) return none ? '<b>' + esc(none) + '</b>' : '';
    return (o.first.length ? '<b class="up">Nên xem trước:</b> ' + o.first.map(one).join(', ') + '.' : '<b>Phiên này chưa có mã nào nên xem trước.</b>') +
      (o.next.length ? ' <span class="dim" title="Lãi quý giảm trên 20%, hoặc P/E đắt hơn mức giữa thị trường mà lãi quý chưa tăng tốc">Xếp sau:</span> ' + o.next.map(one).join(', ') + '.' : '') +
      (o.last.length ? ' <span class="dim" title="Nhóm điểm mua lỗ khi đo từ 2022">Để sau:</span> ' + o.last.map(one).join(', ') + '.' : '');
  }
  VST.pickLine = { split: split, html: html };
})(typeof window !== 'undefined' ? window : globalThis);
