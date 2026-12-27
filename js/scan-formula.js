// Ô "Công thức tự viết" của tab Lọc mã (VST.scanFormula), dùng ngôn ngữ của js/formula.js: một dòng loc = …, các dòng đặt tên khác hiện thành cột.
//   mount({ el, vn, vol, code, on, changed }) → { on(), code(), set(code), matches(rows, bars, index), cols(fmt) }. Trang giữ nến (bars) và tải VN-Index khi cần.
//   test(code, bars, index) → { ok: { mã }, vals: { mã: [số] }, short } hàm thuần: xét phiên cuối của từng mã; mã thiếu lịch sử thì không đạt.
(function () {
  const VST = window.VST = window.VST || {}, F = VST.formula, MAX_COLS = 4;

  function test(code, bars, index) {
    const f = F.compile(code, 'scan'), cols = f.cols.slice(0, MAX_COLS), out = { ok: {}, vals: {}, short: 0 };
    Object.keys(bars).forEach(function (s) {
      const b = bars[s]; if (!b || !b.length) return;
      const r = f.run(b, { index: index }), i = b.length - 1;
      if (r.pass[i]) out.ok[s] = true;
      out.vals[s] = cols.map(function (c) { const v = r.vars[c.name], x = typeof v === 'number' ? v : v[i]; return x === x ? x : null; });
      if (b.length < f.lookback()) out.short++;
    });
    return out;
  }

  // Đo công thức trên nến đang có: mỗi lần mã vừa lọt vào bộ lọc (phiên trước chưa đạt), mua giá mở cửa phiên sau, bán giá đóng cửa sau h phiên, so với
  // trung bình mọi mã đủ thanh khoản cùng những phiên đó. opts: { holds, minValue (đồng hoặc USD × PRICE_UNIT), cost }. Hàm thuần.
  // → { sessions, holds: [{ h, n, days, avg (sau phí), base (sau phí), diff, win, t }] }. t tính trên trung bình từng khối 10 phiên vì các lần sát nhau không độc lập.
  function study(code, bars, index, opts) {
    const f = F.compile(code, 'scan'), o = Object.assign({ holds: [5, 10, 20], minValue: 2e9, cost: 0.004 }, opts), look = f.lookback(), U = VST.backtest.PRICE_UNIT;
    const base = o.holds.map(function () { return new Map(); }), ev = o.holds.map(function () { return []; }), days = new Set();
    Object.keys(bars).forEach(function (s) {
      const b = bars[s], n = b ? b.length : 0; if (n < 40) return;
      const r = f.run(b, { index: index }); let sum = 0;
      for (let i = 0; i < n; i++) {
        sum += b[i].close * U * (b[i].volume || 0); if (i >= 20) sum -= b[i - 20].close * U * (b[i - 20].volume || 0);
        if (i < Math.max(20, Math.min(look, n - 25)) || i + 1 >= n || (o.minValue && sum / 20 < o.minValue) || !(b[i + 1].open > 0)) continue;
        const d = Math.floor((b[i].time + 7 * 3600) / 86400), hit = r.pass[i] && !r.pass[i - 1]; days.add(d);
        o.holds.forEach(function (h, k) {
          if (i + h >= n) return;
          const g = b[i + h].close / b[i + 1].open - 1, m = base[k].get(d) || [0, 0]; m[0] += g; m[1]++; base[k].set(d, m);
          if (hit) ev[k].push([d, g]);
        });
      }
    });
    const order = Array.from(days).sort(function (a, b) { return a - b; }), pos = new Map(order.map(function (d, i) { return [d, i]; }));
    return { sessions: order.length, holds: o.holds.map(function (h, k) {
      const blocks = {}, seen = new Set(); let a = 0, c = 0, w = 0;
      ev[k].forEach(function (e) { const m = base[k].get(e[0]), x = m[0] / m[1], q = Math.floor(pos.get(e[0]) / 10); a += e[1]; c += x; if (e[1] > x) w++; seen.add(e[0]); (blocks[q] = blocks[q] || []).push(e[1] - x); });
      const n = ev[k].length, bm = Object.keys(blocks).map(function (q) { return blocks[q].reduce(function (p, y) { return p + y; }, 0) / blocks[q].length; }), M = bm.length, mean = M ? bm.reduce(function (p, y) { return p + y; }, 0) / M : 0;
      const sd = M > 2 ? Math.sqrt(bm.reduce(function (p, y) { return p + (y - mean) * (y - mean); }, 0) / (M - 1)) : 0;
      return { h: h, n: n, days: seen.size, avg: n ? a / n - o.cost : null, base: n ? c / n - o.cost : null, diff: n ? (a - c) / n : null, win: n ? w / n : null, t: sd > 0 ? mean / (sd / Math.sqrt(M)) : 0, blocks: M };
    }) };
  }
  // Kết luận một câu theo mức giữ 10 phiên (mức giữa). Hàm thuần.
  function verdict(r) {
    const x = r.holds[Math.floor(r.holds.length / 2)];
    if (x.n < 30 || x.blocks < 8) return { cls: 'dim', text: 'Mới có ' + x.n + ' lần, chưa đủ để kết luận. Nới điều kiện hoặc backtest dài hơn ở tab Chiến lược.' };
    const same = r.holds.every(function (y) { return y.diff > 0; }), bad = r.holds.every(function (y) { return y.diff < 0; });
    if (x.t > 2 && same) return x.avg > 0 ? { cls: 'up', text: 'Hơn mức chung ở cả ba cách giữ, vượt khỏi biên may rủi. Mới đo khoảng một năm: nên backtest dài hơn trước khi tin.' } : { cls: 'ref', text: 'Hơn mức chung nhưng sau phí vẫn lỗ trong giai đoạn này.' };
    if (x.t < -2 && bad) return { cls: 'down', text: 'Kém mức chung ở cả ba cách giữ: công thức này chọn trúng mã yếu hơn.' };
    return { cls: 'ref', text: 'Chưa hơn mức chung một cách rõ ràng: chênh lệch nằm trong biên may rủi.' };
  }

  function mount(o) {
    const esc = VST.escapeHtml, d = document.createElement('div');
    const S = F.SCANS.filter(function (x) { const f = F.compile(x.code, 'scan'); return (o.vn || !f.needsIndex) && (o.vol || !f.needsVolume); });
    d.className = 'scan-crit' + (o.on ? ' on' : '');
    d.innerHTML = '<label class="scan-crit-head"><input type="checkbox" id="scan-fm-on"' + (o.on ? ' checked' : '') + '><span class="scan-crit-name">Công thức tự viết</span><span class="scan-count" id="scan-fm-count"></span></label>' +
      '<div class="scan-crit-body qt-formula"><div class="qt-fm-samples" role="group" aria-label="Công thức lọc mẫu">' + S.map(function (x) { return '<button type="button" class="btn btn-sm" data-fm="' + x.id + '">' + esc(x.name) + '</button>'; }).join('') + '</div>' +
      '<textarea id="scan-fm-code" class="input qt-code" rows="7" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" maxlength="' + F.MAX_LEN + '" aria-label="Công thức lọc mã"></textarea>' +
      '<p id="scan-fm-msg" class="form-hint" role="status"></p>' +
      '<div class="qt-fm-samples"><button type="button" class="btn btn-sm btn-primary" id="scan-fm-study">Đo công thức này</button>' + (o.toQuant ? '<button type="button" class="btn btn-sm" id="scan-fm-quant">Backtest ở tab Chiến lược</button>' : '') + (o.watch ? '<button type="button" class="btn btn-sm" id="scan-fm-watch"></button>' : '') + '</div><p id="scan-fm-watch-msg" class="form-hint" role="status"' + (o.watch ? '' : ' hidden') + '></p><div id="scan-fm-res"></div>' +
      VST.formulaUi.help(o.vn, '<li>Bắt buộc có dòng <code>loc = …</code>, xét ở phiên gần nhất. Mã phải đạt công thức, dù chọn cho thiếu tiêu chí khác.</li><li>Dòng đặt tên có giá trị số hiện thành cột trong bảng kết quả (tối đa ' + MAX_COLS + ' cột), bấm tiêu đề để sắp xếp.</li><li>Ba mẫu ở trên để sửa theo ý mình, bấm Đo công thức này để xem có hơn mức chung không.</li>') + '</div>';
    o.el.insertAdjacentElement('beforebegin', d);
    const $ = function (id) { return document.getElementById(id); }, st = { on: !!o.on, good: '', cache: null, timer: 0 };
    function check() { // giữ công thức đúng gần nhất; đang gõ dở thì kết quả cũ vẫn còn
      const m = $('scan-fm-msg'), v = $('scan-fm-code').value;
      try { F.compile(v, 'scan'); st.good = v; m.textContent = 'Công thức đúng.'; m.className = 'form-hint up'; return true; } catch (e) { m.textContent = e.message; m.className = 'form-hint down'; return false; }
    }
    function set(code, on) { $('scan-fm-code').value = code || S[0].code; st.on = on; $('scan-fm-on').checked = on; d.classList.toggle('on', on); check(); }
    // Nút báo khi web đang mở (o.watch: { state(), set(code, on), text(st) }, hiện chỉ Lọc coin dùng).
    function watch() {
      if (!o.watch) return; const w = o.watch.state(), same = w.on && w.code === st.good, b = $('scan-fm-watch');
      b.textContent = same ? 'Tắt báo coin' : w.on ? 'Đổi sang báo theo công thức này' : 'Báo khi có coin vừa đạt'; b.classList.toggle('active', same); b.setAttribute('aria-pressed', same); $('scan-fm-watch-msg').textContent = o.watch.text(w, same);
    }
    set(o.code, st.on); watch();
    if (o.watch) {
      $('scan-fm-watch').addEventListener('click', function () { if (!check()) return; const w = o.watch.state(); o.watch.set(st.good, !(w.on && w.code === st.good)); watch(); });
      window.addEventListener('storage', function (e) { if (e.key === o.watch.key) watch(); });
    }
    $('scan-fm-on').addEventListener('change', function () { st.on = this.checked; d.classList.toggle('on', st.on); o.changed(); });
    $('scan-fm-code').addEventListener('input', function () { $('scan-fm-res').innerHTML = ''; clearTimeout(st.timer); st.timer = setTimeout(function () { const ok = check(); watch(); if (ok && st.on) o.changed(); }, 500); });
    d.addEventListener('click', function (e) { const b = e.target.closest('[data-fm]'); if (b) { set(S.find(function (x) { return x.id === b.dataset.fm; }).code, true); watch(); o.changed(); } });
    const pc = function (v) { return v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toFixed(1).replace('.', ',') + '%'; }, tone = function (v) { return v > 0 ? 'up' : v < 0 ? 'down' : ''; };
    $('scan-fm-study').addEventListener('click', async function () {
      if (!check()) return;
      const b = this, box = $('scan-fm-res'); b.disabled = true; box.innerHTML = '<p class="small dim">Đang đo…</p>';
      try {
        const dt = await o.data(F.compile(st.good, 'scan').needsIndex); await new Promise(function (ok) { setTimeout(ok, 30); });
        const r = study(st.good, dt.bars, dt.index, { minValue: o.minValue, cost: o.cost }), v = verdict(r);
        box.innerHTML = '<p class="small"><b class="' + v.cls + '">' + esc(v.text) + '</b></p><div class="table-scroll"><table class="board bt-table"><thead><tr><th>Giữ</th><th class="num">Số lần</th><th class="num">Lãi TB sau phí</th><th class="num">Cả rổ cùng lúc</th><th class="num">Hơn rổ</th><th class="num">Tỷ lệ hơn rổ</th></tr></thead><tbody>' +
          r.holds.map(function (x) { return '<tr><td>' + x.h + ' phiên</td><td class="num">' + x.n + '</td><td class="num ' + tone(x.avg) + '">' + pc(x.avg) + '</td><td class="num ' + tone(x.base) + '">' + pc(x.base) + '</td><td class="num ' + tone(x.diff) + '">' + pc(x.diff) + '</td><td class="num">' + (x.win == null ? '–' : Math.round(x.win * 100) + '%') + '</td></tr>'; }).join('') +
          '</tbody></table></div><p class="form-hint">Đo trên ' + r.sessions + ' phiên gần đây, ' + esc(o.basket) + '. Mỗi lần mã vừa lọt bộ lọc thì mua giá mở cửa phiên sau. Chỉ tính riêng công thức, không tính các tiêu chí khác đang bật.</p>';
      } catch (e) { box.innerHTML = '<p class="small down">' + esc((e && e.message) || 'Không đo được.') + '</p>'; }
      b.disabled = false;
    });
    if ($('scan-fm-quant')) $('scan-fm-quant').addEventListener('click', function () { if (check()) o.toQuant(F.compile(st.good, 'scan').strategy()); });
    return {
      on: function () { return st.on && !!st.good; }, code: function () { return st.good; }, set: set,
      needsIndex: function () { return F.compile(st.good, 'scan').needsIndex; },
      result: function (bars, index) { if (!st.cache || st.cache.code !== st.good || st.cache.bars !== bars || st.cache.index !== index) st.cache = { code: st.good, bars: bars, index: index, r: test(st.good, bars, index) }; return st.cache.r; },
      count: function (t) { $('scan-fm-count').textContent = t; },
      cols: function (fmt) {
        return F.compile(st.good, 'scan').cols.slice(0, MAX_COLS).map(function (c, k) { return { key: 'fx' + k, label: c.label, get: function (r) { return r.fx ? r.fx[k] : null; }, fmt: function (v) { const a = Math.abs(v); return fmt(v, a >= 1000 ? 0 : a >= 100 ? 1 : 2); } }; });
      },
    };
  }

  VST.scanFormula = { test: test, study: study, verdict: verdict, mount: mount };
})();
