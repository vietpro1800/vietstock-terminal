// Dòng "Mã đang nắm" theo Nhật ký lệnh: chạm luật bán, sắp chạm, còn giữ được, chưa chấm được điểm (VST.edge.SELL, sellNear, holdPnl).
// Dùng chung cho tab Hôm nay (#dly-sell) và Mua gì ngày mai (#tmr-sell). Chỉ nêu mã và lý do, không nêu mức giá.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  // holds: { mã: vị thế }, pn: VST.edge.panel, bars: { mã: nến }. → { sell, near, keep, none: [{ s, why }], adj: [mã đã chỉnh giá vốn vì cổ tức] }. Hàm thuần.
  function group(holds, pn, bars) {
    const E = VST.edge, last = E.latest(pn, { bars: bars }, function () { return true; }); // mã nghỉ chuyển sàn lấy điểm phiên cuối của nó
    const o = { sell: [], near: [], keep: [], none: [], adj: [] };
    Object.keys(holds || {}).forEach(function (s) {
      const p = holds[s], b = bars[s], r = last.get(s); if (!p || !(p.side > 0) || !(p.avgFee > 0)) return;
      if (!b || !b.length) { if (/^[A-Z0-9]{3}$/.test(s)) o.none.push({ s: s, why: '' }); return; }
      const hp = E.holdPnl(p, b), sc = r ? r.score : null, x = E.sellCheck(sc, hp.pnl), nr = E.sellNear(sc, hp.pnl);
      if (hp.adj) o.adj.push(s);
      (x.sell ? o.sell : !r ? o.none : nr ? o.near : o.keep).push({ s: s, why: x.why || nr });
    });
    return o;
  }

  // o: kết quả group. when: 'live' trong phiên (đợi cuối phiên), 'next' cho phiên sau, '' còn lại. '' khi không nắm mã nào.
  function html(o, when) {
    if (!o.sell.length && !o.near.length && !o.keep.length && !o.none.length) return '';
    const E = VST.edge, one = function (x) { return '<button type="button" class="dly-sym" data-sym="' + esc(x.s) + '">' + esc(x.s) + '</button>' + (x.why ? ' (' + esc(x.why) + ')' : ''); };
    const part = function (l, head) { return l.length ? head + ' ' + l.map(one).join(', ') : ''; };
    const CE = VST.corpEvents, day = CE && CE.today(), ev = [];
    if (CE) o.sell.concat(o.near, o.keep, o.none).forEach(function (x) { const l = CE.next(CE.of(x.s), day, 14, true), w = CE.warns(CE.of(x.s), day).filter(CE.serious).slice(0, 1); if (l.length || w.length) ev.push('<b>' + esc(x.s) + '</b> ' + esc(l.concat(w).map(CE.full).join('; '))); });
    const RE = VST.earnings, bad = RE ? o.near.concat(o.keep, o.none).filter(function (x) { const i = RE.info(x.s); return i && (i.kind === 'drop' || i.kind === 'loss'); }) : []; // mã chạm luật bán đã nằm đầu dòng, không nhắc thêm
    return 'Mã đang nắm: ' + [part(o.sell, '<b class="down">' + (when === 'next' ? 'nên bán phiên tới' : 'chạm luật bán') + '</b>'), part(o.near, '<b class="ref">sắp chạm luật bán</b>'), part(o.keep, '<b class="up">còn giữ được</b>'),
      part(o.none, 'chưa chấm được điểm vì ít giao dịch hoặc thiếu giá:')].filter(Boolean).join('; ') +
      '. <span class="dim">Luật đo tốt nhất: bán khi điểm dưới ' + E.SELL.score + ' hoặc lỗ hơn 7%' + (when === 'live' ? ', xét theo giá đóng cửa nên đợi cuối phiên' : '') + '.' + (o.sell.length && when !== 'live' && E.openSellText ? ' Phiên bán: ' + esc(E.openSellText) : '') + (o.near.length ? ' ' + esc(E.nearSellText) : '') +
      (o.adj.length ? ' ' + esc(o.adj.join(', ')) + ': giá mua trong sổ cao hơn giá đã điều chỉnh của phiên đó, có vẻ mã đã chia cổ tức hoặc cổ phiếu thưởng, nên giá vốn được tính lại; ghi thêm dòng cổ tức vào Nhật ký để số đúng hơn.' : '') + '</span>' + (ev.length ? ' Sự kiện: ' + ev.join('. ') + '.' : '') +
      (bad.length ? ' Lãi quý xấu: ' + bad.map(function (x) { return '<b>' + esc(x.s) + '</b> ' + esc(RE.text(x.s)); }).join(' ') + ' <span class="dim">' + esc(RE.badHoldText) + '</span>' : '');
  }
  VST.heldSell = { group: group, html: html };
})(typeof window !== 'undefined' ? window : globalThis);
