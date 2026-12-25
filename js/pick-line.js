// Dòng trả lời đầu tab Hôm nay (#dly-answer) và Mua gì ngày mai (#tmr-answer): nên xem trước mã nào, mã nào xếp sau (VST.pickLine).
// split(list) → { first, next, trial, last }: trial = điểm mua đang thử (VST.edge.trial), last = "để sau" (VST.edge.later), next = lãi quý xấu hoặc đắt mà lãi chưa tăng tốc (VST.earnings.rank từ 2), hoặc chỉ đạt tiêu chí lãi ít, first = còn lại. Giữ thứ tự của list, bỏ mã trùng. Chỉ nêu mã, không nêu giá.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  // Tiêu chí của Mua gì ngày mai mà khi đo chỉ lãi dưới 5% mỗi năm từ 2022 (E.SETUP_SELL): mã chỉ đạt tiêu chí này thì xếp sau.
  const slim = function (E, k) { const m = E && E.SETUP_SELL && E.SETUP_SELL[k]; return !!m && m.top[1] < 5; };
  // list: [{ symbol, score, prio, kind, by }] (by: tên tiêu chí, có thể thiếu).
  function split(list) {
    const o = { first: [], next: [], trial: [], last: [] }, seen = {}, E = VST.edge, R = VST.earnings;
    (list || []).forEach(function (x) {
      if (seen[x.symbol]) return; seen[x.symbol] = 1;
      (E && E.later(x) ? o.last : E && E.trial(x) ? o.trial : (R && R.rank(x.symbol) >= 2) || slim(E, x.kind) ? o.next : o.first).push(x);
    });
    if (R) o.first.sort(function (a, b) { return R.rank(a.symbol) - R.rank(b.symbol); }); // mã lãi quý tăng nhanh dần đứng đầu, cùng hạng thì giữ nguyên
    return o;
  }
  // Mã đáng theo dõi dù chưa có điểm mua: từ 80 điểm, không thuộc nhóm nên tránh, lãi quý tăng nhanh dần và P/E rẻ (VST.earnings.best). last: Map(mã → dòng điểm) của VST.edge.latest; skip: mã đã nêu.
  function watch(last, skip) {
    const E = VST.edge, R = VST.earnings, out = []; if (!last || !E || !R || !R.best) return out;
    last.forEach(function (r) { if (r.score >= E.RULE.top && !E.isBuy(r.kind) && r.kind !== 'chase' && r.kind !== 'avoid' && (skip || []).indexOf(r.symbol) < 0 && R.best(r.symbol)) out.push(r); });
    return out.sort(function (a, b) { return b.score - a.score; }).slice(0, 8);
  }
  function html(list, none, more) {
    const o = split(list), R = VST.earnings, one = function (x) { const t = 'Điểm ' + x.score + (x.by ? ', ' + x.by : '') + '. ' + (R ? R.text(x.symbol) + ' ' : '') + (VST.peRank ? VST.peRank.text(x.symbol) : ''); return '<button type="button" class="dly-sym" data-sym="' + esc(x.symbol) + '" title="' + esc(t.trim()) + '">' + esc(x.symbol) + '</button>'; };
    const tail = function (x, i, l) { return '<span class="dly-nb">' + one(x) + (i < l.length - 1 ? ',' : '.') + '</span>'; }; // dấu phẩy không rớt xuống dòng riêng
    const w = more && more.length ? ' <span class="dly-more"><span class="dim" title="' + esc(R.bestText) + '">Chưa có điểm mua nhưng đáng theo dõi, lãi quý tăng nhanh dần và P/E rẻ:</span> ' + more.map(one).join(', ') + '.</span>' : '';
    const all = o.first.length + o.next.length + o.trial.length + o.last.length; if (!all) return none || w ? '<b>' + esc(none || '') + '</b>' + w : '';
    return (o.first.length ? '<b class="up">Nên xem trước:</b> ' + o.first.map(tail).join(' ') : '<b>Phiên này chưa có mã nào nên xem trước.</b>') +
      (o.next.length ? ' <span class="dim" title="Lãi quý giảm trên 20%, hoặc P/E đắt hơn mức giữa thị trường mà lãi quý chưa tăng tốc, hoặc chỉ đạt tiêu chí lãi dưới 5% mỗi năm khi đo từ 2022">Xếp sau:</span> ' + o.next.map(tail).join(' ') : '') +
      (o.trial.length ? ' <span class="dim" title="' + esc(VST.edge.cheapText) + '">Đang thử:</span> ' + o.trial.map(tail).join(' ') : '') +
      (o.last.length ? ' <span class="dim" title="Nhóm điểm mua lỗ khi đo từ 2022">Để sau:</span> ' + o.last.map(tail).join(' ') : '') + w;
  }
  // Nhớ danh sách vừa hiện để công cụ ở Phòng phân tích dùng lại (Tương quan, Tối ưu danh mục). t: giây của phiên. Mã để sau không lưu.
  const LAST = 'vst.picks.last.v1';
  function save(t, list) { if (!t || !list) return; const o = split(list), l = o.first.concat(o.next, o.trial).map(function (x) { return x.symbol; }); try { localStorage.setItem(LAST, JSON.stringify({ t: t, list: l })); } catch (e) { /* đầy bộ nhớ */ } }
  // → { t, list } trong 5 ngày gần nhất | null
  function last(now) { try { const o = JSON.parse(localStorage.getItem(LAST)); return o && Array.isArray(o.list) && (now || Date.now()) / 1000 - o.t < 5 * 86400 ? o : null; } catch (e) { return null; } }
  // Nhóm mẫu "mã đang nắm và điểm mua" cho Phòng phân tích, tối đa max mã; dưới 2 mã thì [].
  function basket(max) {
    const o = last(), JH = VST.journalHolds && VST.journalHolds.get(), out = []; if (!o) return [];
    Object.keys(JH || {}).filter(function (s) { return JH[s].side > 0; }).concat(o.list).forEach(function (s) { if (/^[A-Z0-9]{3}$/.test(s) && out.indexOf(s) < 0) out.push(s); });
    return out.length < 2 ? [] : out.slice(0, max || 15);
  }
  VST.pickLine = { save: save, last: last, basket: basket, split: split, watch: watch, html: html };
})(typeof window !== 'undefined' ? window : globalThis);
