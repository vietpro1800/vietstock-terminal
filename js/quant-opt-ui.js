// Quant – khung "Tối ưu tham số" (VST.quantOptUi): chọn tham số, chạy hàng loạt, đọc kết quả của VST.quantOpt.analyse.
// Khung chèn vào cột kết quả tab Chiến lược lúc mở trang nên dùng chung cho Quant của cả 4 thị trường.
// ctx (từ quant-page.js): { conf() cấu hình đang nhập, ensure(conf) → lần chạy khớp cấu hình (state.last), summary(res), use(conf) đổ vào form rồi chạy,
//   lock(on), notice(text), status(kind, text), pct, num, int, date, esc, ppy }.
(function () {
  const VST = window.VST = window.VST || {};
  const O = VST.quantOpt, Q = VST.quant;
  const $ = (id) => document.getElementById(id);
  let C = null, key = '', fields = [], stop = false, last = null;

  const sigKey = (c) => (c.mode === 'rules' ? JSON.stringify(c.rules) : c.strategy + JSON.stringify(c.params));
  const defOf = (c) => (c.mode === 'rules' ? { mode: 'rules', rules: c.rules } : { mode: 'preset', strategy: c.strategy, params: c.params });

  function mount(ctx) {
    C = ctx;
    const wf = $('qt-wf'), acts = document.querySelector('#qt-form .qt-form-actions');
    if (!wf || !acts || $('qt-opt')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn'; b.id = 'qt-opt-open'; b.textContent = 'Tối ưu tham số';
    acts.appendChild(b);
    const s = document.createElement('section');
    s.id = 'qt-opt'; s.className = 'panel qt-opt'; s.hidden = true;
    s.innerHTML = '<div class="bt-head"><h2>Tối ưu tham số</h2><span id="qt-opt-count" class="unit"></span></div>' +
      '<p class="form-hint">Chọn tới ' + O.MAX_FIELDS + ' tham số. Trang chạy từng bộ, rồi kiểm xem bộ tốt nhất có thật sự tốt hay chỉ khớp vào quá khứ.</p>' +
      '<div id="qt-opt-rows" class="bt-opt-rows"></div>' +
      '<div class="qt-wf-ctrl"><label class="form-field"><span>Số bộ chạy tối đa</span><select id="qt-opt-budget" class="input"><option value="60">60, nhanh</option><option value="150" selected>150</option><option value="400">400, kỹ hơn</option></select></label>' +
      '<div class="form-field"><span>&nbsp;</span><button id="qt-opt-run" type="button" class="btn btn-primary">Chạy tối ưu</button></div></div>' +
      '<p id="qt-opt-verdict" class="qt-verdict" hidden aria-live="polite"></p><div id="qt-opt-out" hidden></div>';
    wf.insertAdjacentElement('afterend', s);
    b.addEventListener('click', open);
    $('qt-opt-run').addEventListener('click', function () { if (this.dataset.busy) { stop = true; this.textContent = 'Đang dừng…'; } else run(); });
    $('qt-opt-rows').addEventListener('input', count);
    $('qt-opt-rows').addEventListener('change', count);
    $('qt-opt-budget').addEventListener('change', count);
    $('qt-opt-out').addEventListener('click', function (e) {
      const u = e.target.closest('button[data-use]');
      if (!u || !last) return;
      const c = O.applyTo(last.conf, last.list[+u.dataset.use]);
      if (c) C.use(c);
    });
  }

  function open() {
    let conf;
    try { conf = C.conf(); } catch (e) { C.notice(e.message); return; }
    fill(conf);
    $('qt-opt').hidden = false;
    $('qt-opt').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Danh sách tham số theo chiến lược đang nhập; đổi chiến lược hoặc quy tắc thì dựng lại.
  function fill(conf) {
    const k = conf.mode + '|' + (conf.strategy || JSON.stringify(conf.rules)) + '|' + conf.universe + '|' + !!conf.byScore + '|' + (conf.inParts > 1) + '|' + !!conf.outAt;
    if (k === key) return;
    key = k;
    fields = O.fieldsOf(conf);
    const num = (n, v, l) => '<input class="input" type="number" inputmode="decimal" step="any" data-o="' + n + '" value="' + v + '" aria-label="' + C.esc(l) + '">';
    $('qt-opt-rows').innerHTML = fields.map((f, i) => '<div class="bt-opt-row" data-i="' + i + '"><label class="bt-opt-check"><input type="checkbox"' + (f.on ? ' checked' : '') + '> ' + C.esc(f.label) + '</label>' +
      '<div class="bt-opt-nums"><span>Từ</span>' + num('from', f.from, f.label + ' từ') + '<span>đến</span>' + num('to', f.to, f.label + ' đến') + '<span>bước</span>' + num('by', f.by, f.label + ' bước') + '</div></div>').join('');
    count();
  }

  function chosen() {
    const out = [];
    $('qt-opt-rows').querySelectorAll('.bt-opt-row').forEach(function (r) {
      const on = r.querySelector('input[type=checkbox]').checked;
      r.querySelector('.bt-opt-nums').hidden = !on;
      if (!on) return;
      const f = Object.assign({}, fields[+r.dataset.i]);
      r.querySelectorAll('[data-o]').forEach((el) => { f[el.dataset.o] = el.value; });
      f.by = f.by === '' ? '' : Number(f.by);
      out.push(f);
    });
    return out;
  }

  function count() {
    const el = $('qt-opt-count');
    try {
      const c = O.combos(chosen(), Number($('qt-opt-budget').value));
      el.textContent = c.sampled ? C.int(c.total) + ' bộ, bốc ' + C.int(c.list.length) + ' bộ rải đều' : C.int(c.total) + ' bộ';
      el.classList.remove('down');
    } catch (e) { el.textContent = e.message; el.classList.add('down'); }
  }

  async function run() {
    let conf, fs, cb;
    const btn = $('qt-opt-run'), v = $('qt-opt-verdict');
    try { conf = C.conf(); fill(conf); fs = chosen(); cb = O.combos(fs, Number($('qt-opt-budget').value)); } catch (e) { C.notice(e.message); return; }
    const L = await C.ensure(conf);
    if (!L) return;
    conf = L.conf;
    $('qt-opt').scrollIntoView({ block: 'start' });
    // Bộ đang dùng luôn đứng đầu để so.
    const base = {}; fs.forEach((f) => { base[f.id] = f.def; });
    const same = JSON.stringify(base), list = [base].concat(cb.list.filter((c) => JSON.stringify(c) !== same));
    // Các bộ chung tham số tín hiệu chạy liền nhau: tính tín hiệu một lần, chỉ đổi phần quản lý lệnh.
    const jobs = list.map((c, i) => ({ i: i, conf: O.applyTo(conf, c) })).filter((x) => x.conf);
    jobs.forEach((x) => { x.k = sigKey(x.conf); });
    jobs.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.i - b.i));
    stop = false; C.lock(true);
    btn.disabled = false; btn.dataset.busy = '1'; btn.textContent = 'Dừng';
    v.hidden = false; v.className = 'qt-verdict'; $('qt-opt-out').hidden = true;
    const runs = list.map(() => null);
    let sk = null, sig = null, at = 0, eq = null, done = 0;
    try {
      // Mã không phiên nào đủ thanh khoản thì không bao giờ được mua: bỏ ra cho nhanh, kết quả không đổi.
      const D0 = L.data, mv = L.opts.minValue || 0, end = L.res.equity[L.res.equity.length - 1].time;
      const syms = D0.symbols.filter((s) => { const b = D0.bars[s]; return b && b.length > 1 && (!mv || b.some((x, i) => x.time >= L.start && x.close * x.volume > 0 && Q.avgValue(b, i, 20) >= mv)); });
      if (!syms.length) throw Object.assign(new Error('Không mã nào đủ thanh khoản trong khoảng này.'), { name: 'QuantError' });
      const data = { symbols: syms, bars: D0.bars, index: D0.index, market: D0.market, prioRank: D0.prioRank };
      const opts = Object.assign({}, L.opts, { prep: Q.prepare(data, L.start, end) });
      for (const j of jobs) {
        if (Date.now() - at > 60) {
          v.textContent = 'Đang chạy bộ ' + (done + 1) + '/' + jobs.length + '…'; C.status('loading', 'Tối ưu ' + done + '/' + jobs.length);
          await new Promise((r) => setTimeout(r, 0)); at = Date.now();
        }
        if (stop) break;
        if (j.k !== sk) {
          const sf = Q.signalFn(defOf(j.conf)); sig = {}; sk = j.k;
          syms.forEach((s) => { const x = sf.fn(D0.bars[s], { index: D0.index }); sig[s] = D0.scores ? Q.byScore(x, D0.scores[s], D0.prios && D0.prios[s]) : x; });
        }
        try {
          const res = Q.portfolio(data, Object.assign({}, opts, O.optsOf(j.conf), { signals: sig }));
          if (j.i === 0) eq = res.equity.map((e) => e.time);
          runs[j.i] = O.pack(res, C.summary(res));
        } catch (e) { runs[j.i] = null; }
        done++;
      }
      if (!runs[0]) { // dừng trước khi tới bộ đang dùng
        const res = Q.portfolio(D0, L.opts); eq = res.equity.map((e) => e.time); runs[0] = O.pack(res, C.summary(res));
      }
      const r = O.analyse(runs, list, fs, eq, 0, C.ppy);
      last = { conf: conf, list: list, r: r };
      render(r, list, fs, stop ? done : 0, jobs.length);
      C.status('ok', 'Đã tối ưu');
    } catch (e) {
      v.textContent = e.name === 'QuantError' ? e.message : 'Có lỗi khi tối ưu: ' + e.message; v.className = 'qt-verdict qt-v-error';
      C.status('error', 'Lỗi');
    } finally {
      C.lock(false);
      delete btn.dataset.busy; btn.textContent = 'Chạy tối ưu';
    }
  }

  const VN = (x) => String(Math.round(x * 1000) / 1000).replace('.', ',');
  const short = (l) => l.replace(/^Chu kỳ (\d+).*/, 'Chu kỳ $1').replace(/ \((%|số lần|vốn chia đều)\)$/, '').replace(/^Mức (\S+) trong.*/, 'Mức $1');
  const setText = (c, fs) => fs.map((f) => C.esc(short(f.label)) + ' ' + VN(c[f.id])).join(', ');

  function render(r, list, fs, cutAt, all) {
    const v = $('qt-opt-verdict'), out = $('qt-opt-out'), pct = C.pct, n2 = (x) => (x == null ? '—' : C.num(x, 2));
    const best = '<b>' + setText(r.best.v, fs) + '</b>', y = (c) => pct(c.cagr) + '/năm';
    const chain = 'Chọn trước, chạy sau: ' + y(r.chain) + ', giữ tham số đang dùng ' + y(r.chainBase) + '.';
    const TX = {
      few: ['qt-v-few', '<b>Quá ít lệnh để kết luận.</b> Chọn thời gian dài hơn hoặc rổ nhiều mã hơn.'],
      none: ['qt-v-error', '<b>Đổi tham số không cứu được chiến lược này.</b> ' + chain + ' Mỗi đoạn đều dùng bộ tốt nhất tính tới lúc đó mà ghép lại vẫn lỗ.'],
      keep: ['qt-v-weak', '<b>Nên giữ tham số đang dùng.</b> ' + chain + ' Bộ đẹp nhất trên quá khứ là ' + best + ', nhưng chưa qua hết các phép kiểm bên dưới.'],
      ok: ['qt-v-ok', '<b>Bộ này đáng thử:</b> ' + best + '. ' + chain],
    }[r.level];
    v.className = 'qt-verdict ' + TX[0];
    v.innerHTML = TX[1] + (cutAt ? ' <span class="dim">Đã dừng ở ' + cutAt + '/' + all + ' bộ.</span>' : '');
    const mark = (ok) => '<span class="' + (ok ? 'up' : 'down') + '">' + (ok ? 'Đạt' : 'Chưa đạt') + '</span>';
    const tests = [
      ['Chọn trước, chạy sau', r.chain.cagr > 0 && r.chain.cagr > (r.chainBase.cagr || 0), 'Mỗi đoạn chỉ chọn tham số bằng dữ liệu trước đoạn đó: ' + y(r.chain) + ', sụt ' + pct(-r.chain.maxDrawdown) + '; tham số đang dùng ' + y(r.chainBase) + ', sụt ' + pct(-r.chainBase.maxDrawdown) + '.' +
        (r.distinct > 2 ? ' Bộ được chọn đổi ' + r.distinct + ' lần qua ' + r.folds.length + ' đoạn, chưa ổn định.' : '')],
      ['Khớp quá mức', r.pbo ? r.pbo.p <= 0.4 : false, r.pbo ? 'Chia đôi dữ liệu ' + r.pbo.all + ' cách: ' + C.num(r.pbo.p * 100, 0) + '% số lần bộ tốt nhất ở nửa này lại dưới trung bình ở nửa kia. Trên 40% là chọn tham số gần như bốc thăm.' : 'Cần từ 8 bộ trở lên để đo.'],
      ['May do thử nhiều bộ', r.sure >= 0.9, 'Thử ' + C.int(r.tried) + ' bộ thì riêng may rủi đã cho Sharpe khoảng ' + n2(r.luck) + '; bộ tốt nhất đạt ' + n2(r.best.sharpe) + '. Khả năng hơn mức may: ' + C.num(r.sure * 100, 0) + '%.'],
    ];
    const tone = (x) => (x > 0 ? 'up' : x < 0 ? 'down' : '');
    const top = r.rows.slice(0, 12);
    if (!top.some((x) => x.i === r.base)) { const b = r.rows.find((x) => x.i === r.base); if (b) top.push(b); }
    const row = (x) => '<tr' + (x.i === r.base ? ' class="bt-open"' : '') + '><td class="qt-opt-set">' + setText(x.v, fs) + (x.i === r.base ? ' <small class="dim">đang dùng</small>' : '') + '</td>' +
      '<td class="num ' + tone(x.m.cagr) + '">' + pct(x.m.cagr) + '</td><td class="num">' + pct(-(x.m.maxDrawdown || 0)) + '</td><td class="num">' + n2(x.sharpe) + '</td><td class="num">' + n2(x.zone) + '</td><td class="num">' + C.int(x.trades) + '</td>' +
      '<td>' + (x.i === r.base ? '' : '<button type="button" class="btn btn-sm" data-use="' + x.i + '">Dùng</button>') + '</td></tr>';
    const sens = r.sens.slice().sort((a, b) => b.range - a.range);
    out.innerHTML = '<ul class="qt-opt-tests">' + tests.map((t) => '<li><b>' + t[0] + ':</b> ' + mark(t[1]) + '. <span class="dim">' + t[2] + '</span></li>').join('') + '</ul>' +
      '<div class="bt-head"><h2>Bộ tham số theo vùng tốt</h2></div><div class="table-scroll"><table class="board bt-table"><thead><tr><th>Tham số</th><th class="num">Lãi mỗi năm</th><th class="num">Sụt sâu nhất</th><th class="num">Sharpe</th>' +
      '<th class="num" title="Trung bình Sharpe của bộ này và các bộ sát bên. Cao đều thì bền hơn một đỉnh nhọn.">Sharpe cả vùng</th><th class="num">Lệnh</th><th></th></tr></thead><tbody>' + top.map(row).join('') + '</tbody></table></div>' +
      '<div class="bt-head"><h2>Tham số nào đáng chỉnh</h2><span class="unit">Sharpe trung bình</span></div><ul class="qt-opt-sens">' +
      sens.map((s) => '<li><b>' + C.esc(short(s.label)) + '</b>' + (s.range < 0.15 ? ' <span class="dim">gần như không ảnh hưởng</span>' : '') + '<div>' + bars(s, n2) + '</div></li>').join('') + '</ul>' +
      '<div class="bt-head"><h2>Từng đoạn chọn trước, chạy sau</h2></div><div class="table-scroll"><table class="board bt-table"><thead><tr><th>Đoạn</th><th>Bộ được chọn</th><th class="num">Lãi</th><th class="num">Giữ bộ đang dùng</th><th class="num">Lệnh</th></tr></thead><tbody>' +
      r.folds.map((f) => '<tr><td>' + C.date(f.from) + ' – ' + C.date(f.to) + '</td><td class="qt-opt-set">' + (f.found ? setText(list[f.pick], fs) : 'Chưa đủ lệnh, dùng bộ đang dùng') + '</td><td class="num ' + tone(f.ret) + '">' + pct(f.ret) + '</td><td class="num ' + tone(f.base) + '">' + pct(f.base) + '</td><td class="num">' + C.int(f.trades) + '</td></tr>').join('') +
      '</tbody></table></div>';
    out.hidden = false;
  }

  function bars(s, n2) {
    const m = Math.max.apply(null, s.vals.map((x) => Math.abs(x.s))) || 1;
    return s.vals.map((x) => '<span class="qt-opt-bar"><i>' + VN(x.v) + '</i><u style="height:' + Math.round(Math.abs(x.s) / m * 32 + 2) + 'px;background:var(' + (x.s >= 0 ? '--up' : '--down') + ')"></u><small>' + n2(x.s) + '</small></span>').join('');
  }

  VST.quantOptUi = { mount: mount, hide: function () { if ($('qt-opt-out')) { $('qt-opt-out').hidden = true; $('qt-opt-verdict').hidden = true; } } };
})();
