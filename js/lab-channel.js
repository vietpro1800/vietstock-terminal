// Phòng phân tích – công cụ Kênh giá dài hạn: giá đang cao hay thấp so với đường tăng trưởng nhiều năm của chính nó, và mua ở từng vùng thì một năm
// sau ra sao. Phép tính ở js/long-channel.js (VST.longChannel).
(function () {
  'use strict';
  const VST = window.VST;
  const L = VST.longChannel, C = VST.labChart, S = VST.season, esc = C.esc, F = VST.lab.fmt;
  const ZN = ['Rất rẻ', 'Hơi rẻ', 'Quanh xu hướng', 'Hơi đắt', 'Rất đắt'], ZC = ['var(--up)', 'var(--lab-c3)', 'var(--text-dim)', 'var(--lab-c4)', 'var(--down)'];
  const SPAN = [{ id: '0', label: 'Dài nhất' }, { id: '15', label: '15 năm' }, { id: '10', label: '10 năm' }];
  const AHEAD = [{ id: '26', label: '6 tháng' }, { id: '52', label: '1 năm' }, { id: '104', label: '2 năm' }];

  function mount(pane, env) {
    const mk = env.mk, vn = mk === 'vn';
    const G = function (k, d) { return env.store.get('chan.' + k, d); }, W = function (k, v) { env.store.set('chan.' + k, v); };
    const st = { sym: env.querySymbol() || G('sym', env.defaultSymbol), span: String(G('span', '0')), ahead: String(G('ahead', '52')), mode: null, token: 0 };
    const quick = vn ? ['VNINDEX', 'VCB', 'FPT', 'HPG', 'VNM', 'XAUUSD', 'BTCUSD'] : mk === 'us' ? ['SPX', 'QQQ', 'AAPL', 'MSFT', 'GLD'] : mk === 'cr' ? ['BTCUSD', 'ETHUSD', 'BNBUSDT'] : ['XAUUSD', 'EURUSD', 'USOIL', 'USDJPY'];
    pane.innerHTML = '<div class="panel lab-side fit-pane"><h2>Kênh giá dài hạn</h2><p class="form-hint">So với đường tăng trưởng nhiều năm của chính nó, giá hôm nay đang cao hay thấp?' + (vn && VST.precedent ? ' <span class="ref">' + VST.precedent.TESTED.channel + '</span>' : '') + '</p>' +
      '<form class="lab-add"><input class="input" type="text" placeholder="Gõ mã hoặc tên…" autocomplete="off" aria-label="Mã"><button class="btn btn-sm" type="submit">Xem</button></form>' +
      '<div class="lab-chips" data-r="quick">' + quick.map(function (x) { return '<button type="button" class="lab-pill" data-s="' + x + '">' + esc(env.nameOf(x)) + '</button>'; }).join('') + '</div>' +
      '<div class="form-field"><span>Dữ liệu</span><div data-r="span"></div></div><div class="form-field"><span>Kiểu đường xu hướng</span><div data-r="mode"></div></div><div class="form-field"><span>Xem kết quả sau</span><div data-r="ahead"></div></div>' +
      '<details class="lab-details"><summary>Cách đọc</summary><ul><li>Giá vẽ trên thang logarit: đường thẳng nghĩa là tăng đều cùng một tỷ lệ mỗi năm.</li><li><b>Rất rẻ</b> và <b>Rất đắt</b> chỉ là so với quá khứ của chính mã, không nói gì về doanh nghiệp. Một công ty đang đi xuống sẽ "rẻ" mãi.</li>' +
        '<li><b>Chậm dần</b> là kiểu hay dùng cho Bitcoin: càng lớn càng tăng chậm lại.</li><li>Bảng kết quả dùng đường xu hướng tính lại ở từng thời điểm, chỉ bằng dữ liệu lúc đó.</li></ul></details></div><div class="lab-main fit-pane" data-r="out"></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    const out = q('out');
    env.symbolBox(pane.querySelector('form.lab-add'), pick);
    q('quick').addEventListener('click', function (e) { const b = e.target.closest('[data-s]'); if (b) pick(b.dataset.s); });
    env.seg(q('span'), SPAN, st.span, function (v) { st.span = v; W('span', v); draw(); });
    const paintMode = env.seg(q('mode'), [{ id: 'exp', label: 'Tăng đều' }, { id: 'power', label: 'Chậm dần' }], 'exp', function (v) { st.mode = v; draw(); });
    env.seg(q('ahead'), AHEAD, st.ahead, function (v) { st.ahead = v; W('ahead', v); draw(); });
    pick(st.sym);

    const stock = function () { return vn && !VST.lab.INDEX_NAME[st.sym] && !env.data.isWorld(st.sym); };
    const px = function (v) { return stock() ? F.num(Math.round(v * 100) * 10, 0) : F.trim(v, v < 1 ? 5 : v < 100 ? 2 : 0); };

    async function pick(sym) {
      const token = ++st.token;
      st.sym = sym; W('sym', sym); st.w = null; env.notice('');
      st.mode = sym === 'BTCUSD' ? 'power' : 'exp'; paintMode(st.mode);
      q('quick').querySelectorAll('[data-s]').forEach(function (b) { b.classList.toggle('active', b.dataset.s === sym); });
      out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-loading">Đang tải giá ' + esc(env.nameOf(sym)) + '…</p></div>';
      env.status('Đang tải…', 'loading');
      try {
        const bars = await env.data.load(sym, 0);
        if (token !== st.token) return;
        st.w = L.weekly(bars); env.status('Đã tải ' + env.nameOf(sym), 'ok'); draw();
      } catch (e) {
        if (token !== st.token) return;
        env.status('Lỗi tải dữ liệu', 'error');
        out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-error">' + esc(env.errorText(e)) + '</p></div>';
      }
    }

    function draw() {
      if (!st.w) return;
      const y = Number(st.span), last = st.w[st.w.length - 1], w = y ? st.w.filter(function (p) { return p[0] >= last[0] - y * 365.25; }) : st.w, yrs = (last[0] - w[0][0]) / 365.25;
      const f = yrs >= 3 ? L.fit(w, st.mode) : null;
      if (!f) { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Cần ít nhất 3 năm dữ liệu để vẽ kênh dài hạn.</p></div>'; return; }
      const z = L.zone(f.pct), H = Number(st.ahead), ps = L.past(w, st.mode, H, Math.min(5, yrs * 0.4)), name = esc(env.nameOf(st.sym)), at = AHEAD.filter(function (a) { return a.id === st.ahead; })[0].label;
      const fut = Math.min(730, Math.round(yrs * 365.25 * 0.15)), days = w.map(function (p) { return p[0]; }); for (let d = last[0] + 14; d <= last[0] + fut; d += 14) days.push(d);
      const line = function (k) { return days.map(function (d) { return [d, f.at(d) * Math.exp(f.bands[k])]; }); }, band = function (a, b) { return days.map(function (d) { const m = f.at(d); return [d, m * Math.exp(f.bands[a]), m * Math.exp(f.bands[b])]; }); };
      const zn = ps.zones[z], enough = zn.n >= 12;
      const cheap = ps.zones[0].n + ps.zones[1].n, dear = ps.zones[3].n + ps.zones[4].n, mix = function (a, b) { const n = ps.zones[a].n + ps.zones[b].n; return n ? ((ps.zones[a].mean || 0) * ps.zones[a].n + (ps.zones[b].mean || 0) * ps.zones[b].n) / n : null; }, mc = mix(0, 1), md = mix(3, 4);
      out.innerHTML = '<div class="panel lab-card"><div class="lab-title"><h2>' + name + ': ' + ZN[z].toLowerCase() + '</h2><span>so với xu hướng ' + F.dec(yrs, 0) + ' năm</span></div>' +
          '<p class="lab-lead">Giá đang <b class="' + F.cls(f.dev) + '">' + (f.dev >= 0 ? 'cao hơn ' : 'thấp hơn ') + F.pct(Math.abs(f.dev), 0) + '</b> so với đường xu hướng, cao hơn ' + F.pct(f.pct, 0) + ' số tuần trong quá khứ.' + (f.r2 < 0.5 ? ' Mã này không có xu hướng dài hạn rõ, kênh giá kém tin cậy.' : '') + '</p>' +
          '<div class="lab-zone" role="img" aria-label="Vị trí trong kênh: ' + F.pct(f.pct, 0) + '">' + ZN.map(function (t, i) { return '<i style="flex:' + [10, 25, 30, 25, 10][i] + ';background:' + ZC[i] + '"' + (i === z ? ' class="on"' : '') + '></i>'; }).join('') + '<u style="left:' + (f.pct * 100).toFixed(1) + '%"></u></div><div class="lab-zonel"><span>Rất rẻ</span><span>Quanh xu hướng</span><span>Rất đắt</span></div>' +
          '<div class="lab-kpis" style="margin-top:12px"><div class="lab-kpi"><span>Giá gần nhất</span><b>' + px(last[1]) + '</b><small>' + S.fmtDay(last[0]) + '</small></div><div class="lab-kpi"><span>Đường xu hướng</span><b>' + px(f.at(last[0])) + '</b><small>một năm nữa: ' + px(f.at(last[0] + 365)) + '</small></div>' +
          '<div class="lab-kpi"><span>Tốc độ tăng của xu hướng</span><b class="' + F.cls(f.growth) + '">' + F.signed(f.growth, 1) + '</b><small>mỗi năm' + (st.mode === 'power' ? ', đang chậm dần' : '') + '</small></div><div class="lab-kpi"><span>Lệch rồi bao lâu mới về</span><b>' + (f.half ? (f.half > 730 ? F.dec(f.half / 365.25, 1) + ' năm' : Math.round(f.half / 30.4) + ' tháng') : '–') + '</b><small>để về được nửa đường</small></div></div></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Kênh giá ' + F.dec(yrs, 0) + ' năm</h2></div><p class="lab-legend"><span style="color:var(--text)"><i></i><em class="dim">Giá</em></span><span style="color:var(--lab-c1)"><i class="dash"></i><em class="dim">Đường xu hướng</em></span><span style="color:var(--lab-c1)"><i class="area"></i><em class="dim">Một nửa thời gian nằm trong dải đậm, 9 phần 10 nằm trong dải nhạt</em></span></p><div class="lab-chart" data-r="ch"></div></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Mua ở từng vùng thì ' + at + ' sau ra sao</h2></div>' + (ps.all.n < 12 ? '<p class="state-msg is-empty">Lịch sử chưa đủ dài để kiểm chứng với khoảng này.</p>' :
          '<div class="table-scroll"><table class="lab-table"><thead><tr><th>Vùng lúc mua</th><th>Lãi trung bình</th><th>Lãi ở giữa</th><th>Số lần có lãi</th><th>Tệ nhất</th><th>Tốt nhất</th><th>Số lần xét</th></tr></thead><tbody>' + ps.zones.map(function (x, i) {
            return '<tr' + (i === z ? ' class="hl"' : '') + '><td><i class="lab-dotc" style="display:inline-block;background:' + ZC[i] + '"></i>' + ZN[i] + (i === z ? ' (hiện nay)' : '') + '</td>' + (x.n ? '<td class="' + F.cls(x.mean) + '">' + F.signed(x.mean, 0) + '</td><td class="' + F.cls(x.median) + '">' + F.signed(x.median, 0) + '</td><td>' + F.pct(x.up, 0) + '</td><td class="' + F.cls(x.lo) + '">' + F.signed(x.lo, 0) + '</td><td class="' + F.cls(x.hi) + '">' + F.signed(x.hi, 0) + '</td><td>' + x.n + '</td>' : '<td colspan="6" class="dim">chưa từng rơi vào vùng này</td>') + '</tr>'; }).join('') +
          '<tr><td>Mọi lúc</td><td class="' + F.cls(ps.all.mean) + '">' + F.signed(ps.all.mean, 0) + '</td><td>' + F.signed(ps.all.median, 0) + '</td><td>' + F.pct(ps.all.up, 0) + '</td><td>' + F.signed(ps.all.lo, 0) + '</td><td>' + F.signed(ps.all.hi, 0) + '</td><td>' + ps.all.n + '</td></tr></tbody></table></div>' +
          '<p class="lab-note">' + (cheap >= 12 && dear >= 12 ? (mc > md + 0.03 ? 'Với mã này, mua lúc rẻ từng cho kết quả tốt hơn mua lúc đắt (' + F.signed(mc, 0) + ' so với ' + F.signed(md, 0) + ').' : md > mc + 0.03 ? 'Với mã này, mua lúc "đắt" lại từng tốt hơn mua lúc "rẻ" (' + F.signed(md, 0) + ' so với ' + F.signed(mc, 0) + '): đà tăng mạnh hơn lực kéo về. Đừng dùng kênh này để bắt đáy.' : 'Với mã này, mua lúc rẻ hay đắt không khác nhau nhiều.') : 'Chưa đủ số lần ở cả hai phía để so.') + ' Các lần xét cách nhau 4 tuần nên trùng nhau nhiều, thực chất chỉ tương đương khoảng ' + Math.max(1, Math.round(ps.years / (H / 52))) + ' lần độc lập.' + (enough ? '' : ' Vùng hiện nay có quá ít lần để tin.') + '</p>') + '</div>';
      C.lines(q('ch'), { bands: [{ pts: band(0, 4), color: 'var(--lab-c1)', op: 0.12 }, { pts: band(1, 3), color: 'var(--lab-c1)', op: 0.18 }], series: [{ name: 'Đường xu hướng', color: 'var(--lab-c1)', dash: '6 4', w: 1.8, pts: days.map(function (d) { return [d, f.at(d)]; }) }, { name: 'Vùng rất đắt từ', color: 'var(--down)', w: 0.8, faded: true, pts: line(4) }, { name: 'Vùng rất rẻ dưới', color: 'var(--up)', w: 0.8, faded: true, pts: line(0) }, { name: env.nameOf(st.sym), color: 'var(--text)', w: 1.8, pts: w }],
        vlines: [{ x: last[0], label: 'nay' }], log: true, xTicks: C.dayTicks, tipX: S.fmtDay, yFmt: px, tipFmt: px, padL: 60, h: 360, label: 'Kênh giá dài hạn' });
    }
    return {};
  }

  VST.labTools.push({ id: 'channel', label: 'Kênh giá dài hạn', mount: mount });
})();
