// Chạy chung nhiều chiến lược đã lưu trong một danh mục (VST.quantMix), khối #qt-mix chèn vào tab Chiến lược của Quant cả 4 thị trường.
// Vốn chia đều cho từng chiến lược, mỗi chiến lược chạy theo thiết lập của nó; mỗi tháng (tùy chọn) chia lại cho đều.
//   combine(list, { rebalance, cost }) list: [equity [{ time, value }]] → { time[], total[], parts[[]] } bắt đầu từ 1. Chỉ tính từ ngày mọi chiến lược đều có số. Hàm thuần.
//   correl(parts) → ma trận tương quan lãi ngày. analyse(list, opts) → { mix, each, without, correl, avgCorrel, verdict }.
(function () {
  const VST = window.VST = window.VST || {}, MAX = 8;

  function align(list) {
    const from = Math.max.apply(null, list.map(function (e) { return e[0].time; })), set = new Set();
    list.forEach(function (e) { e.forEach(function (x) { if (x.time >= from) set.add(x.time); }); });
    const time = Array.from(set).sort(function (a, b) { return a - b; });
    return { time: time, rel: list.map(function (e) { let i = 0, v = null, base = null; return time.map(function (t) { while (i < e.length && e[i].time <= t) v = e[i++].value; if (base == null) base = v; return v / base; }); }) };
  }
  const month = function (t) { return new Date((t + 7 * 3600) * 1000).getUTCMonth(); };
  function combine(list, opts) {
    const o = Object.assign({ rebalance: true, cost: 0.003 }, opts), a = align(list), n = list.length;
    const w = list.map(function () { return 1 / n; }), parts = list.map(function () { return []; }), total = [];
    a.time.forEach(function (t, k) {
      if (k) for (let j = 0; j < n; j++) w[j] *= a.rel[j][k] / a.rel[j][k - 1];
      let sum = w.reduce(function (p, x) { return p + x; }, 0);
      if (o.rebalance && k && n > 1 && month(t) !== month(a.time[k - 1])) { // sang tháng: đưa về đều, trừ phí trên phần phải chuyển
        const moved = w.reduce(function (p, x) { return p + Math.abs(x - sum / n); }, 0) / 2; sum -= moved * o.cost * 2; for (let j = 0; j < n; j++) w[j] = sum / n;
      }
      total.push(sum); for (let j = 0; j < n; j++) parts[j].push(a.rel[j][k]);
    });
    return { time: a.time, total: total, parts: parts };
  }
  function correl(parts) {
    const r = parts.map(function (p) { return p.slice(1).map(function (v, i) { return v / p[i] - 1; }); });
    const st = r.map(function (x) { const m = x.reduce(function (a, b) { return a + b; }, 0) / x.length; return { m: m, s: Math.sqrt(x.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0)) }; });
    return r.map(function (x, i) { return r.map(function (y, j) { if (i === j) return 1; if (!(st[i].s > 0 && st[j].s > 0)) return null; let c = 0; for (let k = 0; k < x.length; k++) c += (x[k] - st[i].m) * (y[k] - st[j].m); return c / st[i].s / st[j].s; }); });
  }
  function analyse(list, opts) {
    const bt = VST.backtest, ppy = (opts && opts.ppy) || 250, m = function (time, v) { return bt.metrics(time.map(function (t, i) { return { time: t, value: v[i] }; }), [], { periodsPerYear: ppy }); };
    const c = combine(list, opts), each = c.parts.map(function (p) { return m(c.time, p); }), mix = m(c.time, c.total), cr = correl(c.parts);
    const pairs = []; cr.forEach(function (r, i) { r.forEach(function (v, j) { if (j > i && v != null) pairs.push(v); }); });
    // Bỏ từng chiến lược ra thì danh mục chung thay đổi thế nào.
    const without = list.length > 2 ? list.map(function (_, k) { const d = combine(list.filter(function (_2, j) { return j !== k; }), opts); return m(d.time, d.total); }) : null;
    let best = 0; each.forEach(function (x, i) { if ((x.sharpe || -9) > (each[best].sharpe || -9)) best = i; });
    return { curve: c, mix: mix, each: each, without: without, correl: cr, avgCorrel: pairs.length ? pairs.reduce(function (a, b) { return a + b; }, 0) / pairs.length : null, best: best };
  }
  // Kết quả thật từ lúc lưu (at, ms): đường vốn sau ngày đó, phần duy nhất chiến lược chưa từng "thấy" khi được chọn. Bản lưu trên trình duyệt mang giờ lưu trong id ('l' + base36).
  // bench: [{ time, value }]. → { at, sessions, ret, bench } hoặc null khi không biết ngày lưu. Hàm thuần.
  function since(equity, x, bench) {
    const at = x.at || (/^l[0-9a-z]{7,9}$/.test(String(x.id)) ? parseInt(String(x.id).slice(1), 36) : 0); if (!(at > 1.6e12)) return null;
    const day = function (t) { return Math.floor((t + 7 * 3600) / 86400); }, d0 = day(at / 1000), ret = function (l) { let i = -1; l.forEach(function (e, k) { if (day(e.time) <= d0) i = k; }); return i < 0 ? null : [l.length - 1 - i, l[l.length - 1].value / l[i].value - 1]; };
    const e = ret(equity), b = bench && bench.length ? ret(bench) : null; if (!e) return null;
    return { at: at, sessions: e[0], ret: e[1], bench: b && b[1] };
  }
  // Câu kết luận. names: tên theo thứ tự. Hàm thuần.
  function verdict(r, names) {
    const b = r.each[r.best], dd = Math.abs(b.maxDrawdown) - Math.abs(r.mix.maxDrawdown), sh = (r.mix.sharpe || 0) - (b.sharpe || 0), same = r.avgCorrel != null && r.avgCorrel > 0.8;
    const tail = same ? ' Các chiến lược đi gần như cùng nhau nên chạy chung không phân tán được bao nhiêu.' : '';
    if (!(r.mix.cagr > 0)) return { cls: 'down', text: 'Chạy chung vẫn lỗ trong kỳ này.' + tail };
    if (sh > 0.1 && dd > 0) return { cls: 'up', text: 'Chạy chung tốt hơn chiến lược khá nhất (' + names[r.best] + '): lãi so với rủi ro cao hơn và sụt nhẹ hơn.' + tail };
    if (sh < -0.1) return { cls: 'ref', text: 'Chạy riêng ' + names[r.best] + ' vẫn hơn chạy chung trong kỳ này. Nhưng chiến lược khá nhất trong quá khứ chưa chắc khá nhất sắp tới.' + tail };
    return { cls: 'ref', text: 'Chạy chung ngang với chiến lược khá nhất (' + names[r.best] + '), đổi lại không phải đoán trước chiến lược nào sẽ tốt.' + tail };
  }

  function mount(o) {
    const $ = function (id) { return document.getElementById(id); }, side = $('qt-saved-note'), wf = $('qt-opt') || $('qt-wf');
    if (!side || !wf) return null;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-block'; b.id = 'qt-mix-open'; b.textContent = 'Chạy chung nhiều chiến lược'; b.hidden = true;
    side.insertAdjacentElement('beforebegin', b);
    const s = document.createElement('section'); s.id = 'qt-mix'; s.className = 'panel qt-opt'; s.hidden = true;
    s.innerHTML = '<div class="bt-head"><h2>Chạy chung nhiều chiến lược</h2><span class="unit">2 đến ' + MAX + '</span></div><p class="form-hint">Vốn chia đều, mỗi chiến lược chạy theo thiết lập đã lưu của nó, rồi gộp lại thành một danh mục.</p><div id="qt-mix-list" class="bt-opt-rows"></div>' +
      '<div class="qt-wf-ctrl"><label class="form-field"><span>Kỳ chạy</span><select id="qt-mix-period" class="input"><option value="1">1 năm</option><option value="3">3 năm</option><option value="5">5 năm</option></select></label><label class="form-field"><span>Chia lại vốn</span><select id="qt-mix-reb" class="input"><option value="1">Mỗi tháng</option><option value="">Không chia lại</option></select></label>' +
      '<div class="form-field"><span>&nbsp;</span><button id="qt-mix-run" type="button" class="btn btn-primary">Chạy chung</button></div></div><div id="qt-mix-out" aria-live="polite"></div>';
    wf.insertAdjacentElement('afterend', s);
    let last = null;
    b.addEventListener('click', function () { const t = document.querySelector('#qt-tabs [data-tab="strategy"]'); if (t && !t.classList.contains('active')) t.click(); s.hidden = false; $('qt-mix-period').value = String(o.period()); s.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    $('qt-mix-run').addEventListener('click', run);
    $('qt-mix-reb').addEventListener('change', function () { if (last) draw(); });
    function refresh() {
      const l = o.saved(); b.hidden = l.length < 2; if (l.length < 2) { s.hidden = true; return; }
      const off = {}; s.querySelectorAll('#qt-mix-list input').forEach(function (i) { if (!i.checked) off[i.value] = 1; });
      $('qt-mix-list').innerHTML = l.map(function (x, i) { return '<label class="bt-opt-check"><input type="checkbox" value="' + o.esc(x.id) + '"' + (off[x.id] || i >= MAX ? '' : ' checked') + '> ' + o.esc(x.name) + '</label>'; }).join('');
    }
    async function run() {
      if (o.busy()) return;
      const on = {}; s.querySelectorAll('#qt-mix-list input:checked').forEach(function (i) { on[i.value] = 1; });
      const pick = o.saved().filter(function (x) { return on[x.id]; }), period = Number($('qt-mix-period').value);
      if (pick.length < 2 || pick.length > MAX) { o.notice('Chọn từ 2 đến ' + MAX + ' chiến lược để chạy chung.'); return; }
      o.lock(true); $('qt-mix-out').innerHTML = '';
      const got = [], skip = [];
      try {
        const jobs = []; pick.forEach(function (x) { try { const c = o.norm(x.config); jobs.push({ x: x, conf: c, warm: o.warm(c) }); } catch (e) { skip.push(x.name + ' (' + e.message + ')'); } });
        jobs.sort(function (p, q) { return q.warm - p.warm; }); // chiến lược cần lịch sử dài chạy trước để giá chỉ tải một lần
        for (let i = 0; i < jobs.length; i++) {
          o.status('loading', 'Chiến lược ' + (i + 1) + '/' + jobs.length);
          try { const r = await o.run(jobs[i].conf, period); if (r.equity.length > 20) got.push({ name: jobs[i].x.name, r: r, live: since(r.equity, jobs[i].x, r.bench) }); else skip.push(jobs[i].x.name + ' (quá ít phiên)'); } catch (e) { skip.push(jobs[i].x.name + ' (' + ((e && e.message) || 'lỗi') + ')'); }
          await o.tick();
        }
        if (got.length < 2) throw new Error('Không đủ hai chiến lược chạy được. ' + (skip.length ? 'Bỏ qua: ' + skip.join(', ') + '.' : ''));
        const order = {}; pick.forEach(function (x, i) { order[x.name] = i; }); got.sort(function (p, q) { return order[p.name] - order[q.name]; });
        last = { got: got, skip: skip }; draw(); o.status('ok', 'Đã chạy xong');
      } catch (e) { last = null; $('qt-mix-out').innerHTML = '<p class="small down">' + o.esc(e.message) + '</p>'; o.status('error', 'Lỗi'); }
      o.lock(false);
    }
    function draw() {
      const g = last.got, names = g.map(function (x) { return x.name; }), r = analyse(g.map(function (x) { return x.r.equity; }), { rebalance: !!$('qt-mix-reb').value, ppy: o.ppy }), v = verdict(r, names), esc = o.esc, t = r.curve.time;
      const row = function (n, m, k, cls) { const w = r.without && k != null ? r.without[k] : null; return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + esc(n) + '</td><td class="num ' + o.tone(m.cagr) + '">' + o.pct(m.cagr) + '</td><td class="num">' + o.pct(-Math.abs(m.maxDrawdown)) + '</td><td class="num">' + (m.sharpe == null ? '–' : o.num(m.sharpe, 2)) + '</td>' + (r.without ? '<td class="num">' + (w ? o.pct(w.cagr) + ' / ' + (w.sharpe == null ? '–' : o.num(w.sharpe, 2)) : '') + '</td>' : '') + '</tr>'; };
      const bench = g[0].r.bench && g[0].r.bench.filter(function (e) { return e.time >= t[0]; }), bm = bench && bench.length > 20 ? VST.backtest.metrics(bench, [], { periodsPerYear: o.ppy }) : null;
      const lv = g.filter(function (x) { return x.live; }), live = lv.length ? '<p class="small"><b>Từ lúc lưu đến nay</b> <span class="dim">(phần chiến lược chưa thấy khi được chọn, nên đáng tin hơn quá khứ)</span></p><div class="table-scroll"><table class="board bt-table"><thead><tr><th>Chiến lược</th><th class="num">Ngày lưu</th><th class="num">Số phiên</th><th class="num">Lãi/lỗ</th><th class="num">' + esc(o.bench) + '</th></tr></thead><tbody>' +
        lv.map(function (x) { const l = x.live, few = l.sessions < 1; return '<tr><td>' + esc(x.name) + '</td><td class="num">' + o.date(l.at / 1000) + '</td><td class="num">' + l.sessions + '</td><td class="num ' + (few ? 'dim' : o.tone(l.ret)) + '">' + (few ? 'chưa có' : o.pct(l.ret)) + '</td><td class="num">' + (few || l.bench == null ? '–' : o.pct(l.bench)) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        (lv.some(function (x) { return x.live.sessions < 60; }) ? '<p class="form-hint">Dưới 60 phiên thì còn quá ngắn để kết luận.</p>' : '') : '';
      const cor = names.length > 1 ? '<p class="small"><b>Đi cùng nhau tới đâu</b> <span class="dim">(1 là cùng lên cùng xuống, 0 là không liên quan)</span></p><div class="table-scroll"><table class="board bt-table"><thead><tr><th></th>' + names.map(function (_, i) { return '<th class="num">' + (i + 1) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        names.map(function (n, i) { return '<tr><td>' + (i + 1) + '. ' + esc(n) + '</td>' + r.correl[i].map(function (c, j) { return '<td class="num' + (i === j ? ' dim' : c > 0.8 ? ' down' : c != null && c < 0.3 ? ' up' : '') + '">' + (c == null ? '–' : o.num(c, 2)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' : '';
      $('qt-mix-out').innerHTML = '<p class="qt-verdict"><b class="' + v.cls + '">' + esc(v.text) + '</b></p>' + svg(r.curve, bench) +
        '<div class="table-scroll"><table class="board bt-table"><thead><tr><th>Danh mục</th><th class="num">Mỗi năm</th><th class="num">Sụt sâu nhất</th><th class="num">Sharpe</th>' + (r.without ? '<th class="num" title="Danh mục chung khi không có chiến lược này: lãi mỗi năm / Sharpe">Khi bỏ ra</th>' : '') + '</tr></thead><tbody>' +
        row('Chạy chung', r.mix, null, 'bt-top') + names.map(function (n, i) { return row(n, r.each[i], i); }).join('') + (bm ? row(o.bench, bm, null, 'dim') : '') + '</tbody></table></div>' + live + cor +
        '<p class="form-hint">Từ ' + o.date(t[0]) + ' đến ' + o.date(t[t.length - 1]) + ', đã trừ phí, thuế và trượt giá như form Chiến lược. Hai chiến lược cùng giữ một mã thì tính là hai vị thế riêng. Chọn chiến lược vì quá khứ đẹp thì danh mục chung cũng đẹp theo, nên hãy xem kết luận kiểm chứng của từng cái trước.' + (last.skip.length ? ' Bỏ qua: ' + esc(last.skip.join(', ')) + '.' : '') + '</p>';
    }
    // Đường vốn: chạy chung (đậm), từng chiến lược (mờ), chỉ số (nét đứt), cùng bắt đầu từ 100.
    function svg(c, bench) {
      const W = 720, H = 240, n = c.time.length, step = Math.max(1, Math.floor(n / 360)), t0 = c.time[0], t1 = c.time[n - 1];
      const b = bench && bench.length > 20 ? bench.map(function (e) { return [e.time, e.value / bench[0].value]; }) : null, line = function (v) { const p = []; for (let i = 0; i < n; i += step) p.push([c.time[i], v[i]]); p.push([c.time[n - 1], v[n - 1]]); return p; };
      const L = c.parts.map(line), T = line(c.total), all = L.concat([T], b ? [b] : []); let lo = Infinity, hi = -Infinity; all.forEach(function (l) { l.forEach(function (p) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }); });
      const X = function (t) { return 44 + (t - t0) / (t1 - t0 || 1) * (W - 52); }, Y = function (v) { return 8 + (hi - v) / (hi - lo || 1) * (H - 30); }, d = function (l) { return l.map(function (p, i) { return (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1); }).join(''); };
      const tick = [lo, (lo + hi) / 2, hi].map(function (v) { return '<line x1="44" x2="' + (W - 8) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="var(--border)"/><text x="38" y="' + (Y(v) + 4) + '" text-anchor="end" font-size="11" fill="var(--text-dim)">' + Math.round(v * 100) + '</text>'; }).join('');
      return '<svg class="qt-mix-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Đường vốn chạy chung so với từng chiến lược, bắt đầu từ 100">' + tick + L.map(function (l) { return '<path d="' + d(l) + '" fill="none" stroke="var(--text-dim)" stroke-width="1" opacity="0.55"/>'; }).join('') + (b ? '<path d="' + d(b) + '" fill="none" stroke="var(--ref, #eab308)" stroke-width="1.3" stroke-dasharray="5 4"/>' : '') + '<path d="' + d(T) + '" fill="none" stroke="var(--accent)" stroke-width="2.4"/>' +
        '<text x="44" y="' + (H - 6) + '" font-size="11" fill="var(--text-dim)">' + o.date(t0) + '</text><text x="' + (W - 8) + '" y="' + (H - 6) + '" text-anchor="end" font-size="11" fill="var(--text-dim)">' + o.date(t1) + '</text></svg><p class="form-hint">Đậm: chạy chung. Mờ: từng chiến lược.' + (b ? ' Nét đứt: ' + o.esc(o.bench) + '.' : '') + ' Bắt đầu từ 100.</p>';
    }
    return { refresh: refresh };
  }

  VST.quantMix = { MAX: MAX, align: align, combine: combine, correl: correl, analyse: analyse, since: since, verdict: verdict, mount: mount };
})();
