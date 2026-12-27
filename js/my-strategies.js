// Chiến lược đã lưu báo gì hôm nay (VST.myStrategies): chạy mọi chiến lược đã lưu của Quant VN trên rổ thanh khoản của tab Hôm nay, ở phiên gần nhất.
//   evaluate(list, mk) → [{ id, name, error, blocked, fresh, still, sell }] hàm thuần. mk: { data: { symbols, bars }, index, pn, holds }.
//     fresh: mã vừa báo mua ở phiên này, still: đã báo từ phiên trước và vẫn còn, sell: mã đang nắm mà chiến lược báo bán. Mỗi mã { s, score }.
//   Khối #dly-mine ở tab Hôm nay: nghe 'vst:quant-saved' (js/quant-page.js) và 'vst:daily-data' (js/daily-page.js).
//   Nút Báo mỗi ngày (cờ day), Báo trong phiên (cờ live) chép cấu hình vào localStorage 'vst.quant.watch.v1' để js/shell-picks.js báo lúc 14:15, 15:10 và trong phiên (js/live-watch.js). Chỉ nêu mã và điểm, không nêu mức giá.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {}, KEY = 'vst.quant.watch.v1', DAY = 86400;
  const esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  function inScope(conf) {
    const u = conf.universe, info = VST.universe.info, X = VST.exchanges;
    if (u === 'symbol') return function (s) { return s === conf.symbol; };
    if (u === 'vn30') { const g = (VST.config.priceboard.groups || []).find(function (x) { return x.id === 'VN30'; }), l = g ? g.symbols : []; return function (s) { return l.indexOf(s) >= 0; }; }
    if (u === 'all') return function () { return true; };
    if (u === 'hnx' && X && X.switched && X.switched()) return function (s) { return X.LIST.indexOf(s) >= 0; };
    return function (s) { return !!info[s] && info[s].exchange === u; };
  }
  // VN-Index dưới MA của bộ lọc thị trường: chiến lược chưa mua mới.
  function underMa(index, n) {
    if (!n || !index || index.length < n) return false;
    let t = 0; for (let i = index.length - n; i < index.length; i++) t += index[i].close;
    return index[index.length - 1].close < t / n;
  }

  function evaluate(list, mk) {
    const Q = VST.quant, E = VST.edge, syms = mk.data.symbols, bars = mk.data.bars, holds = mk.holds || {};
    let lastT = 0; syms.forEach(function (s) { const b = bars[s]; if (b && b.length) lastT = Math.max(lastT, b[b.length - 1].time); });
    const last = mk.pn ? E.latest(mk.pn, mk.data, function () { return true; }) : new Map();
    const row = function (s) { const r = last.get(s); return { s: s, score: r ? r.score : null }; };
    const byScore = function (a, b) { return (b.score == null ? -1 : b.score) - (a.score == null ? -1 : a.score) || (a.s < b.s ? -1 : 1); };
    let hist = null, prio = null;
    return list.map(function (it) {
      const o = { id: it.id, name: it.name, error: '', blocked: false, fresh: [], still: [], sell: [] };
      try {
        const conf = Q.normalizeConfig(it.config), sf = Q.signalFn(Q.defOf(conf)), ok = inScope(conf), min = conf.universe === 'symbol' ? 0 : (conf.minValue || 0) * 1e9;
        o.blocked = underMa(mk.index, conf.marketMa);
        if (conf.byScore && !hist) { prio = {}; hist = E.scoreHistory(mk.data, VST.edgeData && VST.edgeData.sectorOf, { from: lastT - 15 * DAY, prio: prio }); }
        let seen = 0, enough = 0;
        syms.forEach(function (s) {
          const b = bars[s], i = b ? b.length - 1 : -1, held = !!holds[s] && holds[s].side > 0;
          if (i < 2 || !(ok(s) || held) || lastT - b[i].time > 5 * DAY) return;
          if (ok(s)) { seen++; if (b.length >= sf.lookback) enough++; }
          let g = sf.fn(b, { index: mk.index });
          if (conf.byScore) g = Q.byScore(g, hist[s], conf.byScore === 2 ? prio[s] : null);
          if (held && g.exit[i]) { o.sell.push(row(s)); return; }
          if (ok(s) && g.entry[i] && !g.exit[i] && (!(min > 0) || Q.avgValue(b, i, 20) >= min)) (g.entry[i - 1] && !g.exit[i - 1] ? o.still : o.fresh).push(row(s));
        });
        if (!seen) o.error = conf.universe === 'symbol' ? 'Mã ' + conf.symbol + ' không nằm trong rổ mã thanh khoản hôm nay.' : 'Không mã nào của phạm vi này nằm trong rổ thanh khoản hôm nay.';
        else if (enough < seen / 2) o.error = 'Chiến lược cần khoảng ' + sf.lookback + ' phiên, dài hơn dữ liệu của tab này. Mở chiến lược để xem Tín hiệu hôm nay.';
        o.fresh.sort(byScore); o.still.sort(byScore); o.sell.sort(byScore);
        if (o.error) { o.fresh = []; o.still = []; o.sell = []; }
      } catch (e) { o.error = (e && e.message) || 'Cấu hình không còn hợp lệ.'; }
      return o;
    });
  }

  const plain = function (l, max) { return l.slice(0, max).map(function (x) { return x.s + (x.score != null ? ' ' + x.score : ''); }).join(', ') + (l.length > max ? ' và ' + (l.length - max) + ' mã khác' : ''); };
  // Câu báo cho khung ứng dụng: chỉ nêu mã mới báo mua và mã đang nắm báo bán; không có gì mới thì ''. Hàm thuần.
  function notice(rows, hm) {
    const l = rows.map(function (o) {
      const p = [];
      if (o.fresh.length && !o.blocked) p.push('mới báo mua ' + plain(o.fresh, 6));
      if (o.sell.length) p.push('báo bán mã đang nắm ' + plain(o.sell, 6));
      return p.length ? o.name + ' ' + p.join('; ') : '';
    }).filter(Boolean);
    return l.length ? 'Chiến lược đã lưu' + (hm ? ' lúc ' + hm : '') + ': ' + l.join('. ') + '.' : '';
  }

  function watched() { try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }
  // Sổ báo trong phiên của hôm nay (js/live-watch.js ghi).
  function liveState() { try { const o = JSON.parse(localStorage.getItem('vst.quant.live.v1') || 'null'); return o && o.day === new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) ? o : {}; } catch (e) { return {}; } }
  function store(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch (e) { return false; } }
  // kind 'day' (14:15 và 15:10) hoặc 'live' (trong phiên). Bản lưu cũ không có cờ day: coi như bật báo mỗi ngày.
  const flag = function (x, kind) { return !!x && (kind === 'live' ? !!x.live : x.day !== false); };
  function watchList(kind) { const o = watched(); return Object.keys(o).filter(function (k) { return o[k] && o[k].config && flag(o[k], kind || 'day'); }).map(function (k) { return { id: k, name: String(o[k].name || ''), config: o[k].config }; }); }
  // Danh sách đã lưu vừa đổi: bỏ chiến lược đã xóa khỏi phần báo, chép lại tên và cấu hình mới.
  function sync(saved) {
    const o = watched(), k = Object.keys(o), n = {}; if (!k.length) return;
    saved.forEach(function (s) { if (o[s.id]) n[s.id] = Object.assign({}, o[s.id], { name: s.name, config: s.config }); });
    if (JSON.stringify(n) !== JSON.stringify(o)) store(n);
  }

  VST.myStrategies = { evaluate: evaluate, notice: notice, inScope: inScope, underMa: underMa, watchList: watchList, sync: sync, KEY: KEY };
  if (typeof document === 'undefined' || !document.getElementById('dly-mine')) return;

  const box = document.getElementById('dly-mine');
  let saved = null, mk = null, run = 0, trying = false; const tried = {}; // kết quả Đo báo trong phiên của từng chiến lược
  const chips = function (l, cls) { return l.slice(0, 12).map(function (x) { return '<button type="button" class="dly-sym ' + (x.score != null && x.score < 80 ? 'dim' : cls) + '" data-sym="' + esc(x.s) + '">' + esc(x.s) + (x.score != null ? ' ' + x.score : '') + '</button>'; }).join(', ') + (l.length > 12 ? ' và ' + (l.length - 12) + ' mã khác' : ''); };
  function draw(rows) {
    const w = watched(), many = {}, live = liveState();
    rows.forEach(function (o) { if (!o.blocked) o.fresh.concat(o.still).forEach(function (x) { (many[x.s] = many[x.s] || { s: x.s, score: x.score, n: 0 }).n++; }); });
    const both = Object.keys(many).map(function (k) { return many[k]; }).filter(function (x) { return x.n > 1; }).sort(function (a, b) { return b.n - a.n || (b.score || 0) - (a.score || 0); });
    const total = rows.reduce(function (n, o) { return n + (o.blocked ? 0 : o.fresh.length); }, 0), sells = rows.reduce(function (n, o) { return n + o.sell.length; }, 0);
    const names = []; rows.forEach(function (o) { if (!o.blocked) o.fresh.forEach(function (x) { if (names.indexOf(x.s) < 0) names.push(x.s); }); });
    box.innerHTML = '<summary><b>Chiến lược đã lưu</b>: ' + (total ? total + ' tín hiệu mua mới (' + names.slice(0, 8).map(esc).join(', ') + (names.length > 8 ? '…' : '') + ')' : 'chưa có tín hiệu mua mới') + (sells ? ', <b class="down">' + sells + ' tín hiệu bán ở mã đang nắm</b>' : '') + '</summary>' +
      (both.length ? '<p class="small">Nhiều chiến lược cùng báo mua: ' + both.slice(0, 10).map(function (x) { return '<button type="button" class="dly-sym up" data-sym="' + esc(x.s) + '">' + esc(x.s) + '</button> (' + x.n + ')'; }).join(', ') + '</p>' : '') +
      '<ul class="dly-mine-list">' + rows.map(function (o) {
        const p = [], btn = function (kind, off, yes) { const on = flag(w[o.id], kind); return '<button type="button" class="btn btn-sm' + (on ? ' btn-primary' : '') + '" data-watch="' + esc(o.id) + '" data-kind="' + kind + '" aria-pressed="' + on + '">' + (on ? yes : off) + '</button>'; };
        const told = Object.keys(live.seen || {}).filter(function (k) { return k.indexOf(o.id + '|') === 0; }).map(function (k) { const x = k.slice(String(o.id).length + 1).split('|'); return (x[0] === 'S' ? 'bán ' : '') + x[1] + ' ' + live.seen[k]; });
        if (o.error) p.push('<span class="dim">' + esc(o.error) + '</span>');
        else {
          if (o.sell.length) p.push('<b class="down">Báo bán mã đang nắm:</b> ' + chips(o.sell, 'down'));
          if (o.blocked) p.push('<span class="ref">VN-Index đang dưới đường trung bình của bộ lọc: chiến lược chưa mua mới.</span>');
          else {
            if (o.fresh.length) p.push('<b class="up">Mới báo mua:</b> ' + chips(o.fresh, 'up'));
            if (o.still.length) p.push('Vẫn báo mua từ phiên trước: ' + chips(o.still, ''));
            if (!o.fresh.length && !o.still.length && !o.sell.length) p.push('<span class="dim">Không có tín hiệu.</span>');
          }
        }
        return '<li><div class="dly-mine-top"><b>' + esc(o.name) + '</b><span class="dly-mine-btns">' + btn('live', 'Báo trong phiên', 'Đang báo trong phiên') + btn('day', 'Báo mỗi ngày', 'Đang báo mỗi ngày') + (o.error ? '' : '<button type="button" class="btn btn-sm" data-try="' + esc(o.id) + '" title="Nếu báo trong phiên thì bao nhiêu mã còn đạt tới cuối phiên">Đo báo trong phiên</button>') + '</span></div>' + p.concat(told.length ? ['Đã báo trong phiên hôm nay: ' + told.map(esc).join(', ')] : []).map(function (x) { return '<p class="small">' + x + '</p>'; }).join('') + '<div class="dly-mine-try" data-try-out="' + esc(o.id) + '">' + (tried[o.id] || '') + '</div></li>';
      }).join('') + '</ul><p class="form-hint">Chạy trên rổ mã thanh khoản của tab này, số cạnh mã là điểm. Tín hiệu của chiến lược đã lưu, chưa qua bộ lọc điểm mua ở trên trừ khi chiến lược bật Lọc theo điểm. ' +
      'Báo mỗi ngày: thông báo khoảng 14:15 và sau 15:10. Báo trong phiên: khoảng 3 phút xem lại một lần từ 9:20 đến 14:30, mỗi mã báo một lần mỗi ngày; khối lượng được ước tính cho cả phiên nên đầu phiên kém chắc, và tín hiệu có thể mất trước khi đóng cửa (khoảng 14:15 web nhắc lại mã nào đã mất). ' +
      '<b>Cả hai chỉ chạy khi web đang mở, trên máy này.</b>' + (live.at ? ' Lần xem gần nhất hôm nay: ' + new Date(live.at + 7 * 3600000).toISOString().slice(11, 16) + (live.err ? ', chưa lấy được giá: ' + esc(live.err) : '') + '.' : '') + '</p>';
  }
  function update() {
    if (!saved) return;
    box.hidden = false;
    if (!saved.length) { box.innerHTML = '<summary><b>Chiến lược đã lưu</b>: chưa có</summary><p class="small">Tạo hoặc viết công thức ở tab Chiến lược rồi bấm Lưu chiến lược. Mỗi ngày tab này sẽ chạy sẵn và liệt kê mã báo mua, báo bán của từng chiến lược.</p>'; return; }
    if (!mk) return;
    const id = ++run, out = [], holds = (VST.journalHolds && VST.journalHolds.get()) || {};
    // Mỗi lượt một chiến lược rồi nhường trình duyệt, để trang không đứng khi lưu nhiều.
    (function next(k) {
      if (id !== run) return;
      if (k >= saved.length) { draw(out); return; }
      out.push(evaluate([saved[k]], { data: mk.data, index: mk.index, pn: mk.pn, holds: holds })[0]);
      setTimeout(function () { next(k + 1); }, 10);
    })(0);
  }
  document.addEventListener('vst:quant-saved', function (e) { saved = e.detail || []; sync(saved); update(); });
  document.addEventListener('vst:daily-data', function (e) { mk = e.detail; update(); });
  // Đo báo trong phiên trên nến 15 phút (js/live-study.js).
  async function tryLive(b) {
    const id = b.dataset.try, it = saved && saved.find(function (x) { return String(x.id) === id; }), L = VST.liveStudy; if (!it || !mk || trying || !L) return;
    const say = function (h) { const o = Array.from(box.querySelectorAll('[data-try-out]')).find(function (x) { return x.dataset.tryOut === id; }); if (o) o.innerHTML = h; };
    trying = true; b.disabled = true;
    try {
      say('<p class="small dim">Đang tải nến 15 phút…</p>');
      const syms = L.basket(it.config, mk), b15 = await L.load15(syms, function (n, t) { say('<p class="small dim">Đang tải nến 15 phút: ' + n + '/' + t + ' mã</p>'); });
      const r = await L.study(it.config, mk, b15, { onStep: function (f) { say('<p class="small dim">Đang đo: ' + Math.round(f * 100) + '%</p>'); } });
      tried[id] = L.html(r); say(tried[id]);
    } catch (e) { say('<p class="small down">' + esc((e && e.message) || 'Không đo được.') + '</p>'); }
    trying = false; b.disabled = false;
  }
  box.addEventListener('click', function (e) {
    const y = e.target.closest('[data-try]'); if (y) { tryLive(y); return; }
    const b = e.target.closest('[data-watch]'), s = e.target.closest('[data-sym]');
    if (s) { VST.nav.open('overview.html?symbol=' + encodeURIComponent(s.dataset.sym)); return; }
    if (!b || !saved) return;
    const o = watched(), id = b.dataset.watch, kind = b.dataset.kind, it = saved.find(function (x) { return String(x.id) === id; }), on = !flag(o[id], kind);
    if (!it) return;
    const f = { day: kind === 'day' ? on : flag(o[id], 'day'), live: kind === 'live' ? on : flag(o[id], 'live') };
    if (f.day || f.live) o[id] = { name: it.name, config: it.config, day: f.day, live: f.live }; else delete o[id];
    if (!store(o)) return;
    b.textContent = (on ? 'Đang báo ' : 'Báo ') + (kind === 'live' ? 'trong phiên' : 'mỗi ngày'); b.classList.toggle('btn-primary', on); b.setAttribute('aria-pressed', String(on));
  });
  document.dispatchEvent(new CustomEvent('vst:quant-saved-ask'));
})(typeof window !== 'undefined' ? window : globalThis);
