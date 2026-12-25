// Tab Vĩ mô → Việt Nam (macro.html): số liệu kinh tế tháng của Việt Nam từ bảng vn_macro (Supabase) và các ước tính.
// Hàm thuần ở js/macro-vn.js. Mở trang là vẽ ngay bản đã lưu trên máy (localStorage vst.macro.vn.v1), rồi hỏi máy chủ phần đổi sau bản đó
// (RPC vn_macro_pack). Bảng do lịch của máy chủ tự nạp từ biểu số liệu hằng tháng của Tổng cục Thống kê (6 giờ xem một lần);
// lịch đó hỏng thì tài khoản quản trị mở trang vẫn tự nạp như trước: gọi edge function vst-macro (src=vnlist, src=vnfile).
// macro-page.js gọi VST.macroVnPage.start(ctx, { openChart }) sau khi đăng nhập.
(function () {
  const VST = window.VST = window.VST || {};

  function start(ctx, hooks) {
    const mv = VST.macroVn;
    const esc = VST.escapeHtml;
    const client = VST.auth && VST.auth.client;
    const $ = (id) => document.getElementById(id);
    const openChart = (hooks && hooks.openChart) || function () {};
    const sb = (VST.config && VST.config.supabase) || {};
    const mcfg = (VST.config && VST.config.macro) || {};
    const fnUrl = mcfg.url || (sb.url ? sb.url + '/functions/v1/vst-macro' : null);
    const isAdmin = !!(ctx && ctx.profile && ctx.profile.role === 'admin');
    const state = { st: {}, end: null, months: 24, fc: 'cpi.total.yoy', oil: 0, fx: 0, loaded: false, syncing: false, at: null };
    if (!$('vn-root') || !mv) return;

    // ---------- Định dạng ----------
    function fmt(v, dp) {
      if (v == null || !isFinite(v)) return '—';
      return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: dp == null ? 1 : dp, maximumFractionDigits: dp == null ? 1 : dp });
    }
    function pct(v, dp) { return v == null ? '—' : (v > 0 ? '+' : '') + fmt(v, dp == null ? 1 : dp) + '%'; }
    function pts(v) { return (v > 0 ? '+' : '') + fmt(v, 2) + ' điểm %'; }
    function sign(v) { return v == null ? '' : v > 0 ? 'up' : v < 0 ? 'down' : ''; }
    const V = function (s, k) { return mv.val(state.st, s, k); };

    // ---------- Nạp số liệu từ bảng ----------
    const LOCAL_KEY = 'vst.macro.vn.v1'; // { at: updated_at mới nhất đã có, s: { chuỗi: { 'YYYY-MM': giá trị } } }
    function readLocal() {
      try {
        const j = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
        return j && j.at && j.s && typeof j.s === 'object' ? j : null;
      } catch (e) { return null; }
    }
    function useStore(st, at) {
      state.st = st;
      state.at = at;
      state.end = mv.lastPeriod(st);
      state.loaded = true;
    }

    // Phần đổi sau bản đang có (lần đầu: cả bảng, một lượt gọi) → true nếu có số mới.
    async function loadStore() {
      if (!client) throw new Error('Chưa kết nối máy chủ.');
      const r = await client.rpc('vn_macro_pack', { p_since: state.at || null });
      if (r.error || !r.data || !r.data.s) return loadPages();
      if (!r.data.at) { state.loaded = true; return false; }
      useStore(mv.mergeStore(state.st, r.data.s), r.data.at);
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify({ at: state.at, s: state.st })); } catch (e) { /* đầy: bỏ qua */ }
      return true;
    }

    // Đường dự phòng khi máy chủ chưa có vn_macro_pack: đọc bảng theo trang.
    async function loadPages() {
      const rows = [];
      const size = 1000;
      for (let from = 0; from < 60000; from += size) {
        const r = await client.from('vn_macro').select('series,period,value').order('series').order('period').range(from, from + size - 1);
        if (r.error) throw r.error;
        rows.push.apply(rows, r.data || []);
        if (!r.data || r.data.length < size) break;
      }
      useStore(mv.toStore(rows), null);
      return true;
    }

    function reload() {
      const was = state.end;
      return loadStore().then(function (changed) {
        if (was && state.end && state.end > was) state.newMonth = true; // có tháng mới so với bản lưu
        if (changed || !state.end) render();
      }).catch(function (e) {
        if (state.end) return; // đang có bản lưu thì cứ để đó
        setLine('Không đọc được bảng số liệu Việt Nam' + (e && e.name === 'TypeError' ? ': không kết nối được máy chủ' : '') + '. Thử tải lại trang sau ít phút.', true); // lỗi máy chủ thường là chữ tiếng Anh, không hiện ra
      });
    }

    function setLine(text, bad) {
      const el = $('vn-line');
      el.textContent = text;
      el.classList.toggle('down', !!bad);
    }

    // ---------- Quản trị viên: nạp file mới của Tổng cục Thống kê ----------
    async function token() {
      const s = await client.auth.getSession();
      return s.data && s.data.session && s.data.session.access_token;
    }
    async function callFn(qs) {
      const t = await token();
      const r = await fetch(fnUrl + '?' + qs, { headers: { Authorization: 'Bearer ' + t, apikey: sb.publishableKey || '' } });
      const j = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
      return j;
    }
    async function syncFiles() {
      if (!isAdmin || !fnUrl || state.syncing) return;
      state.syncing = true;
      try {
        const list = await callFn('src=vnlist');
        const done = await client.from('vn_macro_files').select('url,ok,processed_at');
        if (done.error) throw done.error;
        const pend = mv.pendingFiles(list.files, done.data).reverse(); // mới nhất trước
        let ok = 0;
        for (let i = 0; i < pend.length; i++) {
          const f = pend[i];
          setLine('Đang nạp số liệu Tổng cục Thống kê ' + (i + 1) + '/' + pend.length + ' (tháng ' + f.m + '/' + f.y + '). Có thể dùng trang bình thường trong lúc chờ.');
          try {
            const r = await callFn('src=vnfile&u=' + encodeURIComponent(f.url) + '&post=' + f.post + '&date=' + encodeURIComponent(f.date));
            if (r.rows) ok++;
          } catch (e) { /* file lỗi: ghi nhận ở máy chủ nếu được, lần sau thử lại */ }
          if ((i + 1) % 4 === 0 || i === pend.length - 1) await reload();
        }
        if (pend.length) setLine('Đã nạp ' + ok + '/' + pend.length + ' file mới của Tổng cục Thống kê.');
        else render();
      } catch (e) {
        setLine('Chưa nạp được file mới của Tổng cục Thống kê: ' + (e && e.name === 'TypeError' ? 'không kết nối được máy chủ' : (e && e.message) || 'lỗi') + '. Số liệu đã có vẫn hiển thị.', true); // TypeError = lỗi mạng ("Failed to fetch")
      } finally {
        state.syncing = false;
      }
    }

    // ---------- Biểu đồ SVG: cột + đường, vùng sai số, đường tham chiếu, rê chuột hiện số ----------
    // o: { keys, labels?, series: [{ name, values, type: 'bar'|'line', cls, dash }], unit, dp, ref, band: { lo, hi }, fcFrom }
    function chart(box, o) {
      const keys = o.keys;
      const n = keys.length;
      const all = [];
      o.series.forEach(function (s) { s.values.forEach(function (v) { if (v != null && isFinite(v)) all.push(v); }); });
      if (o.band) [o.band.lo, o.band.hi].forEach(function (a) { a.forEach(function (v) { if (v != null) all.push(v); }); });
      if (o.ref != null) all.push(o.ref);
      if (!n || !all.length) { box.innerHTML = '<p class="dim">' + esc(o.empty || 'Chưa có số liệu.') + '</p>'; return; }
      // Màn hẹp: vẽ đúng bề rộng khung, cao 220 như CSS (không kéo méo); từ 640px giữ khung 640×240 như cũ.
      const boxW = Math.round(box.clientWidth || 0);
      const narrow = boxW > 0 && boxW < 640;
      const W = narrow ? Math.max(280, boxW) : 640, H = narrow ? 220 : 240, L = 48, R = 10, T = 10, B = 24;
      const bars = o.series.filter(function (s) { return s.type === 'bar'; });
      let lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
      if (bars.length) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
      if (hi === lo) { hi += 1; lo -= 1; }
      const pad = (hi - lo) * 0.08;
      hi += pad; if (!(bars.length && lo === 0)) lo -= pad;
      const slot = (W - L - R) / n;
      const x = function (i) { return L + (i + 0.5) * slot; };
      const y = function (v) { return T + (hi - v) / (hi - lo) * (H - T - B); };
      const dp = o.dp == null ? 1 : o.dp;
      let g = '';
      for (let k = 0; k <= 4; k++) {
        const v = lo + (hi - lo) * k / 4;
        g += '<line class="mc-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '"/>' +
          '<text class="mc-axis" x="' + (L - 6) + '" y="' + (y(v) + 4).toFixed(1) + '" text-anchor="end">' + fmt(v, Math.abs(hi - lo) > 20 ? 0 : 1) + '</text>';
      }
      if (lo < 0 && hi > 0) g += '<line class="mc-zero" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '"/>';
      if (o.ref != null) g += '<line class="vn-ref" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(o.ref).toFixed(1) + '" y2="' + y(o.ref).toFixed(1) + '"/>';
      const labels = o.labels || keys.map(function (k) { return mv.monthLabel(k); });
      const step = Math.max(1, Math.ceil(n / 6));
      for (let i = 0; i < n; i += step) g += '<text class="mc-axis" x="' + x(i).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(labels[i]) + '</text>';
      if (o.band) {
        const idx = [];
        for (let i = 0; i < n; i++) if (o.band.lo[i] != null && o.band.hi[i] != null) idx.push(i);
        if (idx.length) {
          const top = idx.map(function (i, j) { return (j ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(o.band.hi[i]).toFixed(1); }).join('');
          const bot = idx.slice().reverse().map(function (i) { return 'L' + x(i).toFixed(1) + ' ' + y(o.band.lo[i]).toFixed(1); }).join('');
          g += '<path class="vn-band" d="' + top + bot + 'Z"/>';
        }
      }
      const bw = Math.max(2, slot * 0.8 / Math.max(1, bars.length));
      bars.forEach(function (s, bi) {
        s.values.forEach(function (v, i) {
          if (v == null) return;
          const y0 = y(0), y1 = y(v);
          const cx = x(i) - slot * 0.4 + bw * (bi + 0.5);
          g += '<rect class="vn-bar ' + (s.cls || 'c1') + (v < 0 && s.signed ? ' neg' : '') + (o.fcFrom != null && i >= o.fcFrom ? ' fc' : '') + '" x="' + (cx - bw / 2).toFixed(1) +
            '" y="' + Math.min(y0, y1).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, Math.abs(y1 - y0)).toFixed(1) + '"/>';
        });
      });
      o.series.filter(function (s) { return s.type !== 'bar'; }).forEach(function (s) {
        let d = '', pen = false;
        s.values.forEach(function (v, i) {
          if (v == null) { pen = false; return; }
          d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1);
          pen = true;
        });
        if (d) g += '<path class="vn-line ' + (s.cls || 'c1') + (s.dash ? ' dash' : '') + '" d="' + d + '"/>';
        s.values.forEach(function (v, i) {
          const prev = i > 0 ? s.values[i - 1] : null, next = i < n - 1 ? s.values[i + 1] : null;
          if (v != null && prev == null && next == null) g += '<circle class="vn-dot ' + (s.cls || 'c1') + '" r="3" cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '"/>';
        });
      });
      g += '<line class="mc-hl" y1="' + T + '" y2="' + (H - B) + '" x1="-10" x2="-10"/>';
      const legend = o.series.filter(function (s) { return s.name; }).map(function (s) {
        return '<span class="vn-key ' + (s.cls || 'c1') + (s.type === 'bar' ? ' bar' : '') + (s.dash ? ' dash' : '') + '">' + esc(s.name) + '</span>';
      }).join('') + (o.band ? '<span class="vn-key band">' + esc(o.bandName || 'Khoảng sai số') + '</span>' : '');
      box.innerHTML = '<div class="vn-legend">' + legend + '</div><div class="mc-tip vn-tip"></div>' +
        '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + esc(o.title || 'Biểu đồ') + '">' + g + '</svg>';
      const tip = box.querySelector('.vn-tip');
      const hl = box.querySelector('.mc-hl');
      const unit = o.unit || '';
      const show = function (i) {
        const parts = o.series.map(function (s) {
          const v = s.values[i];
          return v == null ? null : (s.name ? s.name + ' ' : '') + fmt(v, s.dp == null ? dp : s.dp) + unit;
        }).filter(Boolean);
        if (o.band && o.band.lo[i] != null) parts.push('khoảng ' + fmt(o.band.lo[i], dp) + ' đến ' + fmt(o.band.hi[i], dp) + unit);
        tip.textContent = labels[i] + (o.fcFrom != null && i >= o.fcFrom ? ' (ước tính)' : '') + ': ' + (parts.join(' · ') || 'chưa có số');
        hl.setAttribute('x1', x(i)); hl.setAttribute('x2', x(i));
      };
      // Mặc định hiện kỳ cuối có số của chuỗi đầu tiên (vd lũy kế năm nay), không có thì kỳ cuối có số bất kỳ.
      let lastIdx = n - 1;
      while (lastIdx > 0 && o.series[0].values[lastIdx] == null) lastIdx--;
      if (o.series[0].values[lastIdx] == null) {
        lastIdx = n - 1;
        while (lastIdx > 0 && o.series.every(function (s) { return s.values[lastIdx] == null; })) lastIdx--;
      }
      show(lastIdx);
      const svg = box.querySelector('svg');
      const pick = function (cx) {
        const r = svg.getBoundingClientRect();
        const px = (cx - r.left) / r.width * W;
        show(Math.max(0, Math.min(n - 1, Math.floor((px - L) / slot))));
      };
      svg.addEventListener('mousemove', function (e) { pick(e.clientX); });
      svg.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') pick(e.clientX); });
      svg.addEventListener('touchmove', function (e) { if (e.touches[0]) pick(e.touches[0].clientX); }, { passive: true });
      svg.addEventListener('mouseleave', function () { show(lastIdx); });
    }

    // Cột ngang: items [{ label, v, extra }], fmtV(v) và fmtExtra(extra) tùy chọn.
    function hbars(box, items, o) {
      o = o || {};
      if (!items.length) { box.innerHTML = '<p class="dim">' + esc(o.empty || 'Chưa có số liệu.') + '</p>'; return; }
      const max = Math.max.apply(null, items.map(function (x) { return Math.abs(x.v); })) || 1;
      const signed = items.some(function (x) { return x.v < 0; });
      box.innerHTML = '<ul class="vn-hb' + (signed ? ' signed' : '') + '">' + items.map(function (x) {
        const w = Math.abs(x.v) / max * (signed ? 50 : 100);
        const cls = o.signed ? (x.v >= 0 ? 'up' : 'down') : 'c1';
        const left = signed ? (x.v >= 0 ? 50 : 50 - w) : 0;
        return '<li><span class="vn-hb-l">' + esc(x.label) + '</span><span class="vn-hb-t"><i class="' + cls + '" style="left:' + left.toFixed(1) + '%;width:' + Math.max(0.5, w).toFixed(1) + '%"></i></span>' +
          '<span class="vn-hb-v ' + (o.signed ? sign(x.v) : '') + '">' + esc(o.fmtV ? o.fmtV(x.v) : fmt(x.v, 1)) +
          (x.extra != null && o.fmtExtra ? '<small>' + esc(o.fmtExtra(x.extra)) + '</small>' : '') + '</span></li>';
      }).join('') + '</ul>';
    }

    // ---------- Vẽ ----------
    function keysN() { return state.end ? mv.monthsBack(state.end, state.months) : []; }
    function per(s) { const k = mv.latestKey(state.st, s); return k ? mv.monthLabel(k) : ''; }

    const TILES = [
      { id: 'cpi', label: 'CPI so cùng kỳ', s: 'cpi.total.yoy', val: function (k) { return pct(V('cpi.total.yoy', k), 2); },
        sub: function (k) { return 'So tháng trước ' + pct(V('cpi.total.mom', k), 2) + ' · bình quân từ đầu năm ' + pct(V('cpi.total.avg', k), 2); } },
      { id: 'core', label: 'Lạm phát cơ bản', s: 'core.yoy', val: function (k) { return pct(V('core.yoy', k), 2); },
        sub: function (k) { return 'Bình quân từ đầu năm ' + pct(V('core.avg', k), 2); } },
      { id: 'iip', label: 'Sản xuất công nghiệp (IIP)', s: 'iip.total.yoy', val: function (k) { return pct(V('iip.total.yoy', k)); },
        sub: function (k) { return 'Lũy kế ' + pct(V('iip.total.ytd_yoy', k)) + ' · so tháng trước ' + pct(V('iip.total.mom', k)); } },
      { id: 'retail', label: 'Bán lẻ, dịch vụ tiêu dùng', s: 'retail.total.yoy', val: function (k) { return pct(V('retail.total.yoy', k)); },
        sub: function (k) { const m = mv.monthly(state.st, 'retail.total', k); return 'Tháng ' + fmt(m == null ? null : m / 1000, 0) + ' nghìn tỷ đồng · lũy kế ' + pct(V('retail.total.ytd_yoy', k)); } },
      { id: 'xk', label: 'Xuất khẩu tháng', s: 'xk.total.m', val: function (k) { const m = mv.monthly(state.st, 'xk.total', k); return m == null ? '—' : fmt(m / 1000, 1) + ' tỷ USD'; },
        chg: function (k) { return V('xk.total.yoy', k); }, sub: function (k) { return 'Lũy kế ' + fmt((V('xk.total.ytd', k) || NaN) / 1000, 1) + ' tỷ USD, ' + pct(V('xk.total.ytd_yoy', k)); } },
      { id: 'bal', label: 'Cán cân thương mại', s: 'xk.total.m', val: function (k) { const b = mv.balance(state.st, k, false); return b == null ? '—' : (b > 0 ? 'Xuất siêu ' : 'Nhập siêu ') + fmt(Math.abs(b) / 1000, 2) + ' tỷ USD'; },
        sub: function (k) { const b = mv.balance(state.st, k, true); return b == null ? 'Lũy kế —' : 'Lũy kế ' + (b > 0 ? 'xuất siêu ' : 'nhập siêu ') + fmt(Math.abs(b) / 1000, 1) + ' tỷ USD'; } },
      { id: 'vdt', label: 'Giải ngân đầu tư công lũy kế', s: 'vdt.total.ytd', val: function (k) { const v = V('vdt.total.ytd', k); return v == null ? '—' : fmt(v / 1000, 0) + ' nghìn tỷ'; },
        chg: function (k) { return V('vdt.total.ytd_yoy', k); }, sub: function (k) { const p = V('vdt.total.ytd_plan', k); return p == null ? 'Chưa có tỷ lệ so kế hoạch năm' : 'Đạt ' + fmt(p, 1) + '% kế hoạch năm'; } },
      { id: 'fdi', label: 'FDI thực hiện lũy kế', s: 'fdi.real.ytd', val: function (k) { const v = V('fdi.real.ytd', k); return v == null ? '—' : fmt(v, 2) + ' tỷ USD'; },
        chg: function (k) { return V('fdi.real.ytd_yoy', k); }, sub: function (k) { const v = V('fdi.reg.ytd', k); return 'Đăng ký ' + (v == null ? '—' : fmt(v, 2) + ' tỷ USD, ' + pct(V('fdi.reg.ytd_yoy', k))); } },
      { id: 'kqt', label: 'Khách quốc tế tháng', s: 'kqt.total.m', val: function (k) { const v = mv.monthly(state.st, 'kqt.total', k); return v == null ? '—' : fmt(v / 1e6, 2) + ' triệu lượt'; },
        chg: function (k) { return V('kqt.total.yoy', k); }, sub: function (k) { const v = V('kqt.total.ytd', k); return 'Lũy kế ' + (v == null ? '—' : fmt(v / 1e6, 1) + ' triệu lượt, ' + pct(V('kqt.total.ytd_yoy', k))); } },
      { id: 'pmi', label: 'PMI sản xuất', s: null, val: function () { return '—'; }, sub: function () { return 'Chưa có nguồn miễn phí (S&P Global thu phí)'; } },
    ];

    function renderTiles() {
      $('vn-tiles').innerHTML = TILES.map(function (t) {
        const k = t.s ? (mv.latestKey(state.st, t.s) || state.end) : null;
        const has = !!(t.s && mv.latestKey(state.st, t.s));
        const chg = has && t.chg ? t.chg(k) : null;
        return '<button type="button" class="mc-vn-item vn-tile" data-tile="' + t.id + '"' + (has ? '' : ' disabled') + '>' +
          '<span class="mc-q-label">' + esc(t.label) + (has ? ' · ' + esc(mv.monthLabel(k)) : '') + '</span>' +
          '<span class="mc-q-val">' + esc(has ? t.val(k) : '—') + '</span>' +
          (chg != null ? '<span class="mc-q-chg ' + sign(chg) + '">' + esc(pct(chg)) + ' so cùng kỳ</span>' : '') +
          '<span class="mc-q-sub">' + esc(has || !t.s ? t.sub(k) : 'Chưa có số liệu') + '</span></button>';
      }).join('');
    }

    const LIGHT = { up: 'Tích cực', flat: 'Trung tính', down: 'Cần chú ý' };
    function renderCycle() {
      const c = mv.cycle(state.st);
      const box = $('vn-cycle');
      if (!c || !c.growth) { box.innerHTML = '<p class="dim">Chưa đủ số liệu để đo nhiệt kế kinh tế.</p>'; return; }
      const word = c.growth === 'up' ? 'Tăng tốc' : c.growth === 'down' ? 'Chậm lại' : 'Đi ngang';
      box.innerHTML = '<div class="vn-lights">' +
        '<div class="vn-light ' + c.growth + '"><b>Tăng trưởng: ' + esc(word) + '</b><span>Đến ' + esc(mv.monthLabel(c.end)) + ', điểm ' + (c.score > 0 ? '+' : '') + c.score + ' trên thang −5 đến +5</span></div>' +
        (c.inflation ? '<div class="vn-light ' + c.inflation + '"><b>Lạm phát: ' + esc(pct(c.cpi, 2)) + '</b><span>' + esc(c.inflation === 'down' ? 'Vượt mốc ' : c.inflation === 'flat' ? 'Sát mốc ' : 'Dưới mốc ') + fmt(c.target, 1) + '% (mốc giả định)</span></div>' : '') +
        '</div><ul class="vn-cyc">' + c.items.map(function (it) {
          return '<li class="' + (it.state || 'none') + '"><span class="vn-dotl"></span><span>' + esc(it.label) + '</span><span class="vn-cyc-v">' +
            (it.state ? esc(pct(it.now)) + ' (3 tháng)' + (it.diff == null ? '' : Math.abs(it.diff) < 0.05 ? ', gần như không đổi' : ', ' + (it.diff > 0 ? 'nhanh hơn ' : 'chậm hơn ') + fmt(Math.abs(it.diff), 1) + ' điểm') : 'chưa có số') + '</span></li>';
        }).join('') + '</ul>';
    }

    function renderCharts() {
      const keys = keysN();
      const st = state.st;
      // IIP theo ngành
      chart($('vn-c-iip'), { keys: keys, unit: '%', title: 'IIP', series: [
        { name: 'Toàn ngành', values: mv.seq(st, 'iip.total.yoy', keys), cls: 'c1' },
        { name: 'Chế biến chế tạo', values: mv.seq(st, 'iip.mfg.yoy', keys), cls: 'c2' },
        { name: 'Khai khoáng', values: mv.seq(st, 'iip.mining.yoy', keys), cls: 'c3' },
        { name: 'Điện', values: mv.seq(st, 'iip.power.yoy', keys), cls: 'c4' },
      ] });
      // Xuất nhập khẩu tháng + cán cân
      const tb = function (base) { return keys.map(function (k) { const v = mv.monthly(st, base, k); return v == null ? null : v / 1000; }); };
      chart($('vn-c-trade'), { keys: keys, unit: ' tỷ USD', title: 'Xuất nhập khẩu', series: [
        { name: 'Xuất khẩu', values: tb('xk.total'), type: 'bar', cls: 'c2' },
        { name: 'Nhập khẩu', values: tb('nk.total'), type: 'bar', cls: 'c3' },
        { name: 'Cán cân', values: keys.map(function (k) { const b = mv.balance(st, k, false); return b == null ? null : b / 1000; }), cls: 'c1' },
      ] });
      chart($('vn-c-tradeg'), { keys: keys, unit: '%', title: 'Tăng trưởng xuất nhập khẩu', series: [
        { name: 'Xuất khẩu', values: mv.seq(st, 'xk.total.yoy', keys), cls: 'c2' },
        { name: 'Nhập khẩu', values: mv.seq(st, 'nk.total.yoy', keys), cls: 'c3' },
        { name: 'XK khu vực FDI', values: mv.seq(st, 'xk.fdi.yoy', keys), cls: 'c4', dash: true },
      ] });
      const kx = mv.latestKey(st, 'xk.total.ytd') || state.end;
      $('vn-items-sub').textContent = kx ? 'lũy kế đến ' + mv.monthLabel(kx) + ', tỷ USD và % so cùng kỳ' : '';
      hbars($('vn-c-xki'), mv.ranked(st, mv.XK_ITEMS, 'ytd', kx, 'ytd_yoy'), { fmtV: function (v) { return fmt(v / 1000, 1); }, fmtExtra: pct });
      hbars($('vn-c-nki'), mv.ranked(st, mv.NK_ITEMS, 'ytd', kx, 'ytd_yoy'), { fmtV: function (v) { return fmt(v / 1000, 1); }, fmtExtra: pct });
      const us = V('mkt.xk_us.ytd', kx), cn = V('mkt.nk_cn.ytd', kx);
      $('vn-mkt').textContent = (us != null || cn != null)
        ? 'Thị trường lớn nhất: xuất sang Hoa Kỳ ' + (us == null ? '—' : fmt(us, 1) + ' tỷ USD') + ', nhập từ Trung Quốc ' + (cn == null ? '—' : fmt(cn, 1) + ' tỷ USD') + ' (lũy kế, theo lời văn báo cáo).'
        : 'Thị trường xuất nhập khẩu: báo cáo tháng chỉ nêu Hoa Kỳ và Trung Quốc; EU, ASEAN, Hàn Quốc, Nhật Bản chưa có nguồn miễn phí theo tháng.';
      // Bán lẻ theo nhóm
      chart($('vn-c-retail'), { keys: keys, unit: '%', title: 'Bán lẻ', series: [
        { name: 'Tổng', values: mv.seq(st, 'retail.total.yoy', keys), cls: 'c1' },
        { name: 'Bán lẻ hàng hóa', values: mv.seq(st, 'retail.goods.yoy', keys), cls: 'c2' },
        { name: 'Lưu trú, ăn uống', values: mv.seq(st, 'retail.accom.yoy', keys), cls: 'c3' },
        { name: 'Du lịch lữ hành', values: mv.seq(st, 'retail.travel.yoy', keys), cls: 'c4' },
      ] });
      // Khách quốc tế
      chart($('vn-c-kqt'), { keys: keys, unit: ' triệu lượt', dp: 2, title: 'Khách quốc tế', series: [
        { name: 'Khách quốc tế', values: keys.map(function (k) { const v = mv.monthly(st, 'kqt.total', k); return v == null ? null : v / 1e6; }), type: 'bar', cls: 'c2' },
      ] });
      const kk = mv.latestKey(st, 'kqt.total.ytd') || state.end;
      const tot = V('kqt.total.ytd', kk);
      hbars($('vn-c-kqtc'), mv.ranked(st, mv.KQT_ITEMS, 'ytd', kk, 'ytd_yoy'), {
        fmtV: function (v) { return fmt(v / 1e6, 2) + ' tr' + (tot ? ' · ' + fmt(v / tot * 100, 0) + '%' : ''); }, fmtExtra: pct });
      // Đầu tư công: lũy kế năm nay so năm trước
      const yk = mv.latestKey(st, 'vdt.total.ytd');
      const MON = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12'];
      if (yk) {
        const y = mv.parseKey(yk).y;
        const div = function (a) { return a.map(function (v) { return v == null ? null : v / 1000; }); };
        chart($('vn-c-vdt'), { keys: MON, labels: MON, unit: ' nghìn tỷ', dp: 0, title: 'Đầu tư công', series: [
          { name: 'Năm ' + y, values: div(mv.ytdCurve(st, 'vdt.total', y)), cls: 'c1' },
          { name: 'Năm ' + (y - 1), values: div(mv.ytdCurve(st, 'vdt.total', y - 1)), cls: 'c5', dash: true },
          { name: 'Năm ' + (y - 2), values: div(mv.ytdCurve(st, 'vdt.total', y - 2)), cls: 'c3', dash: true },
        ] });
      } else chart($('vn-c-vdt'), { keys: [], series: [] });
      const fk = mv.latestKey(st, 'fdi.real.ytd');
      if (fk) {
        const y = mv.parseKey(fk).y;
        chart($('vn-c-fdi'), { keys: MON, labels: MON, unit: ' tỷ USD', dp: 2, title: 'FDI', series: [
          { name: 'Thực hiện ' + y, values: mv.ytdCurve(st, 'fdi.real', y), cls: 'c1' },
          { name: 'Thực hiện ' + (y - 1), values: mv.ytdCurve(st, 'fdi.real', y - 1), cls: 'c5', dash: true },
          { name: 'Đăng ký ' + y, values: mv.ytdCurve(st, 'fdi.reg', y), cls: 'c2' },
        ] });
      } else chart($('vn-c-fdi'), { keys: [], series: [], empty: 'Chưa có số FDI (lấy từ lời văn báo cáo tháng).' });
      // CPI theo nhóm hàng + CPI và lạm phát cơ bản
      const kc = mv.latestKey(st, 'cpi.total.yoy');
      $('vn-cpig-sub').textContent = kc ? '% so cùng kỳ, ' + mv.monthLabel(kc) : '';
      hbars($('vn-c-cpig'), mv.ranked(st, mv.CPI_GROUPS, 'yoy', kc, 'mom'), { signed: true, fmtV: function (v) { return pct(v, 2); },
        fmtExtra: function (v) { return 'tháng ' + pct(v, 2); } });
      chart($('vn-c-cpi'), { keys: keys, unit: '%', dp: 2, title: 'CPI', series: [
        { name: 'CPI', values: mv.seq(st, 'cpi.total.yoy', keys), cls: 'c1' },
        { name: 'Lạm phát cơ bản', values: mv.seq(st, 'core.yoy', keys), cls: 'c2' },
        { name: 'CPI so tháng trước', values: mv.seq(st, 'cpi.total.mom', keys), type: 'bar', cls: 'c5' },
      ] });
    }

    const FC = { 'cpi.total.yoy': 'CPI', 'iip.total.yoy': 'IIP', 'xk.total.yoy': 'Xuất khẩu', 'retail.total.yoy': 'Bán lẻ' };
    function renderForecast() {
      const f = mv.forecastSeries(state.st, state.fc, 6);
      $('vn-fc-seg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b.dataset.fc === state.fc); });
      if (!f) { chart($('vn-c-fc'), { keys: [], series: [], empty: 'Cần ít nhất 8 tháng số liệu liên tục để ước tính.' }); $('vn-fc-note').textContent = ''; return; }
      const hist = f.hist.slice(-18), hv = f.histValues.slice(-18);
      const keys = hist.concat(f.keys);
      const pad = function (a, before) { return new Array(before).fill(null).concat(a); };
      const dp = state.fc === 'cpi.total.yoy' ? 2 : 1;
      chart($('vn-c-fc'), { keys: keys, unit: '%', dp: dp, fcFrom: hist.length, title: 'Ước tính', bandName: 'Khoảng 80%', series: [
        { name: 'Thực tế', values: hv.concat(new Array(f.keys.length).fill(null)), cls: 'c1' },
        { name: 'Ước tính', values: pad([hv[hv.length - 1]].concat(f.fc), hist.length - 1), cls: 'c4', dash: true },
      ], band: { lo: pad(f.lo, hist.length), hi: pad(f.hi, hist.length) } });
      $('vn-fc-note').textContent = FC[state.fc] + ' % so cùng kỳ, ước tính 6 tháng tới: ' + f.keys.map(function (k, i) { return mv.monthLabel(k) + ' ' + fmt(f.fc[i], dp) + '%'; }).join(', ') +
        '. Làm mượt Holt có giảm dần xu hướng (α=' + f.alpha + ', β=' + f.beta + ', φ=' + f.phi + ') trên ' + f.n + ' tháng; sai số 1 bước bình quân ±' + fmt(f.sigma, 2) + ' điểm. Chỉ nối dài xu hướng, không biết trước cú sốc.';
    }

    function renderCpiNext() {
      const c = mv.cpiNext(state.st);
      const box = $('vn-cpinext');
      if (!c || c.missing) { box.innerHTML = '<p class="dim">Cần CPI so tháng trước của ít nhất 13 tháng để ước tính theo hiệu ứng nền.</p>'; renderScenario(null); return; }
      box.innerHTML = '<div class="vn-big">' + esc(mv.monthLabel(c.key)) + ': CPI so cùng kỳ khoảng <b>' + esc(fmt(c.yoy, 2)) + '%</b>' +
        '<span>(trong khoảng ' + esc(fmt(c.lo, 2)) + '% đến ' + esc(fmt(c.hi, 2)) + '%; ' + esc(mv.monthLabel(c.from)) + ' là ' + esc(fmt(c.last, 2)) + '%)</span></div>' +
        '<p class="form-hint">Giả định giá tháng tới tăng ' + esc(pct(c.momAssumed, 2)) + ' so tháng trước (trung bình của cùng tháng các năm trước và 3 tháng gần nhất). ' +
        'Cùng tháng năm ngoái giá tăng ' + esc(pct(c.base, 2)) + ', nên ' + (c.base > c.momAssumed ? 'nền cao kéo CPI so cùng kỳ xuống.' : c.base < c.momAssumed ? 'nền thấp đẩy CPI so cùng kỳ lên.' : 'nền gần như không đổi.') + '</p>';
      renderScenario(c);
    }

    function renderScenario(c) {
      const base = c && !c.missing ? c.yoy : V('cpi.total.yoy', mv.latestKey(state.st, 'cpi.total.yoy'));
      const r = mv.scenario(state.oil, state.fx);
      $('vn-oil-v').textContent = pct(state.oil, 0);
      $('vn-fx-v').textContent = pct(state.fx, 1);
      $('vn-sc-out').innerHTML = base == null ? 'Chưa có CPI để tính kịch bản.'
        : 'CPI so cùng kỳ ước tính <b>' + esc(fmt(base + r.total, 2)) + '%</b>, ' + esc(pts(r.total)) + ' so với mức gốc ' + esc(fmt(base, 2)) + '% (dầu ' + esc(pts(r.oil)) + ', tỷ giá ' + esc(pts(r.fx)) + ').';
    }

    function renderSummary() {
      const k = state.end;
      if (!k) { $('vn-sum').innerHTML = '<tbody><tr><td class="dim">Chưa có số liệu.</td></tr></tbody>'; return; }
      const rows = mv.summary(state.st, k);
      $('vn-sum-sub').textContent = 'tháng ' + mv.parseKey(k).m + '/' + mv.parseKey(k).y;
      const cell = function (v, dp, isPct) { return '<td class="' + (isPct ? sign(v) : '') + '">' + (v == null ? '<span class="mc-empty">—</span>' : esc(isPct ? pct(v, dp) : fmt(v, dp))) + '</td>'; };
      $('vn-sum').innerHTML = '<thead><tr><th scope="col">Chỉ tiêu</th><th scope="col">Tháng</th><th scope="col">So cùng kỳ</th><th scope="col">Lũy kế</th><th scope="col">So cùng kỳ</th></tr></thead><tbody>' +
        rows.map(function (r) {
          if (r.kind === 'index') return '<tr><th scope="row">' + esc(r.label) + '<small>% so cùng kỳ; cột Tháng là so tháng trước</small></th>' + cell(r.mom, 1, true) + cell(r.mYoy, 1, true) + '<td></td>' + cell(r.ytdYoy, 1, true) + '</tr>';
          if (r.kind === 'cpi') return '<tr><th scope="row">' + esc(r.label) + '<small>Tháng: so tháng trước; Lũy kế: so tháng 12 năm trước; cột cuối: bình quân so cùng kỳ</small></th>' + cell(r.m, 2, true) + cell(r.mYoy, 2, true) + cell(r.ytd, 2, true) + cell(r.ytdYoy, 2, true) + '</tr>';
          return '<tr><th scope="row">' + esc(r.label) + '<small>' + esc(r.unit) + (r.plan != null ? ', đạt ' + fmt(r.plan, 1) + '% kế hoạch năm' : '') + '</small></th>' +
            cell(r.m, r.unit === 'tỷ USD' ? 2 : 1) + cell(r.mYoy, 1, true) + cell(r.ytd, r.unit === 'tỷ USD' ? 2 : 1) + cell(r.ytdYoy, 1, true) + '</tr>';
        }).join('') + '</tbody>';
    }

    function render() {
      $('vn-range').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', +b.dataset.m === state.months); });
      if (!state.loaded) return;
      if (!state.end) {
        setLine(isAdmin ? 'Bảng số liệu đang trống, đang nạp từ Tổng cục Thống kê…' : 'Chưa có số liệu. Số liệu sẽ có sau khi tài khoản quản trị mở trang này để nạp từ Tổng cục Thống kê.');
      } else if (!state.syncing) {
        setLine((state.newMonth ? 'Vừa có số mới. ' : '') + 'Số liệu đến tháng ' + mv.parseKey(state.end).m + '/' + mv.parseKey(state.end).y + ' theo báo cáo tình hình kinh tế - xã hội hằng tháng của Tổng cục Thống kê.');
      }
      renderTiles();
      renderCycle();
      renderCharts();
      renderForecast();
      renderCpiNext();
      renderSummary();
    }

    // ---------- Sự kiện ----------
    $('vn-range').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-m]');
      if (!b) return;
      state.months = +b.dataset.m;
      render();
    });
    $('vn-fc-seg').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-fc]');
      if (!b) return;
      state.fc = b.dataset.fc;
      renderForecast();
    });
    $('vn-oil').addEventListener('input', function () { state.oil = +this.value; renderScenario(mv.cpiNext(state.st)); });
    $('vn-fx').addEventListener('input', function () { state.fx = +this.value; renderScenario(mv.cpiNext(state.st)); });
    $('vn-tiles').addEventListener('click', function (e) {
      const b = e.target.closest('[data-tile]');
      if (!b || b.disabled) return;
      const t = TILES.find(function (x) { return x.id === b.dataset.tile; });
      const keys = state.end ? mv.monthsBack(state.end, 36) : [];
      const yoy = /\.yoy$/.test(t.s) || t.s === 'core.yoy';
      let series, unit, dp, bars = false;
      if (t.id === 'bal') { series = keys.map(function (k) { const v = mv.balance(state.st, k, false); return v == null ? null : [mv.keyMs(k), v / 1000]; }); unit = ' tỷ USD'; dp = 2; bars = true; }
      else if (yoy) { series = keys.map(function (k) { const v = V(t.s, k); return v == null ? null : [mv.keyMs(k), v]; }); unit = '%'; dp = t.id === 'cpi' || t.id === 'core' ? 2 : 1; bars = true; }
      else {
        const base = t.s.replace(/\.(m|ytd)$/, '');
        const div = t.id === 'kqt' ? 1e6 : 1000;
        series = keys.map(function (k) { const v = /\.ytd$/.test(t.s) ? V(t.s, k) : mv.monthly(state.st, base, k); return v == null ? null : [mv.keyMs(k), t.id === 'fdi' ? v : v / div]; });
        unit = t.id === 'kqt' ? ' triệu lượt' : t.id === 'vdt' ? ' nghìn tỷ đồng' : ' tỷ USD'; dp = t.id === 'vdt' ? 0 : 2; bars = !/\.ytd$/.test(t.s);
      }
      series = series.filter(Boolean);
      openChart('Việt Nam: ' + t.label, function () {
        return Promise.resolve({ series: series, freq: 'M', bars: bars, dp: dp, unit: unit, note: 'Tổng cục Thống kê, báo cáo tình hình kinh tế - xã hội hằng tháng.' });
      });
    });

    const old = readLocal();
    if (old) useStore(old.s, old.at);
    render();
    VST.macroVnPage.refresh = reload;
    const served = hooks && hooks.serverSyncs ? hooks.serverSyncs().catch(function () { return false; }) : Promise.resolve(false);
    reload().then(function () { return served; }).then(function (ok) { if (isAdmin && !ok) syncFiles(); });
  }

  VST.macroVnPage = { start: start, refresh: function () {} };
})();
