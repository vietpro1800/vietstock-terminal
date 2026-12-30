// Cài đặt giao diện biểu đồ (hộp "Cài đặt" kiểu TradingView, mở bằng nhấn đúp vùng trống khung nến).
// Phần thuần (VST.chartLook: DEFAULTS, clean, styles, background, offset…) chạy được trong Node để kiểm thử;
// hộp thoại (VST.chartLook.open) chỉ đụng DOM khi được gọi. Màu null = theo giao diện sáng / tối chung.
(function () {
  'use strict';
  const VST = (window.VST = window.VST || {});

  const DEFAULT_KEY = 'vst.chart.look.v1'; // cài đặt "Lưu làm mặc định" cho ô chưa chỉnh riêng
  const VN_TZ = 'Asia/Ho_Chi_Minh';
  const TIMEZONES = [
    [VN_TZ, '(UTC+7) Hà Nội, TP.HCM'], ['UTC', 'UTC'], ['Asia/Bangkok', '(UTC+7) Bangkok'], ['Asia/Singapore', '(UTC+8) Singapore'],
    ['Asia/Shanghai', '(UTC+8) Thượng Hải'], ['Asia/Hong_Kong', '(UTC+8) Hồng Kông'], ['Asia/Tokyo', '(UTC+9) Tokyo'],
    ['Asia/Seoul', '(UTC+9) Seoul'], ['Australia/Sydney', 'Sydney'], ['Europe/London', 'London'], ['Europe/Berlin', 'Frankfurt'],
    ['America/New_York', 'New York'], ['America/Chicago', 'Chicago'],
  ];
  const LINE_STYLES = [['solid', 'Liền'], ['dashed', 'Gạch'], ['dotted', 'Chấm']];
  const DASH = { solid: [], dashed: [6, 4], dotted: [1, 3] };
  const PRECISIONS = [['auto', 'Mặc định'], [0, '1'], [1, '0,1'], [2, '0,01'], [3, '0,001'], [4, '0,0001'], [5, '0,00001']];
  const FONT_SIZES = [9, 10, 11, 12, 13, 14, 16];
  const RIGHT_GAPS = [[0, 'Không'], [12, 'Hẹp'], [40, 'Vừa'], [80, 'Rộng'], [160, 'Rất rộng']];
  const MARGINS = [['auto', 'Mặc định'], [0, '0%'], [5, '5%'], [10, '10%'], [15, '15%'], [20, '20%'], [25, '25%'], [30, '30%'], [40, '40%']];
  const NAV_MODES = [['hover', 'Hiện khi rê chuột'], ['always', 'Luôn hiện'], ['none', 'Ẩn']];
  const WATERMARKS = [['none', 'Ẩn'], ['symbol', 'Mã'], ['symbol_tf', 'Mã và khung thời gian']];

  const DEFAULTS = {
    v: 1,
    prevClose: false,                                  // màu nến so với giá đóng cửa phiên trước (TradingView: "Các thanh màu dựa trên…")
    body: { show: true, up: null, down: null },
    border: { show: true, up: null, down: null },
    wick: { show: true, up: null, down: null },
    precision: 'auto',                                 // 'auto' = theo loại tài sản (cổ phiếu 2, tỷ giá 4) hoặc 0–5
    tz: VN_TZ,
    status: { symbol: true, ohlc: true, change: true, vol: true, indName: true, indParams: false, indVals: true, indBtns: true },
    scales: { lastLabel: true, lastLine: true, highLow: true, indMarks: true, rightGap: 12, sessionBreaks: false, prevDayLine: false, limits: true, countdown: true, axisLeft: false, marginTop: 'auto', marginBottom: 'auto', plusBtn: true, symLabel: false, priceOnly: false }, // sessionBreaks: đường dọc giữa các ngày ở khung phút / giờ; prevDayLine: đường giá tham chiếu (đóng cửa phiên trước)
    bg: { type: 'solid', c1: null, c2: null },         // solid | gradient (c1 trên → c2 dưới)
    vgrid: { show: true, color: null, style: 'solid' },
    hgrid: { show: true, color: null, style: 'solid' },
    cross: { color: null, style: 'dashed' },
    watermark: { mode: 'none', color: null },
    nav: { mode: 'hover' },
    alerts: { lines: true },                           // hiện đường cảnh báo giá trên biểu đồ                            // nút điều hướng ở chân khung nến
    text: { color: null, size: 11 },
    axis: { color: null },
  };

  const HEX = /^#[0-9a-f]{6}$/i;
  const copy = (o) => JSON.parse(JSON.stringify(o));
  const hexOr = (v) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : null);
  const oneOf = (v, list, def) => (list.some((x) => x[0] === v) ? v : def);
  const bool = (v, def) => (typeof v === 'boolean' ? v : def);
  const margin = (v) => { const n = +v; return v !== 'auto' && v !== null && v !== '' && MARGINS.some((m) => m[0] === n) ? n : 'auto'; };

  // Dọn cài đặt đọc lại (localStorage, prefs ô): giữ đúng kiểu, bỏ khóa lạ.
  function clean(o) {
    const s = o && typeof o === 'object' ? o : {};
    const d = DEFAULTS;
    const part = (x) => (x && typeof x === 'object' ? x : {});
    const candle = (k) => { const x = part(s[k]); return { show: bool(x.show, true), up: hexOr(x.up), down: hexOr(x.down) }; };
    const grid = (k) => { const x = part(s[k]); return { show: bool(x.show, true), color: hexOr(x.color), style: oneOf(x.style, LINE_STYLES, 'solid') }; };
    const st = part(s.status), sc = part(s.scales), bg = part(s.bg), cr = part(s.cross), wm = part(s.watermark), tx = part(s.text), ax = part(s.axis);
    const prec = s.precision === 'auto' ? 'auto' : PRECISIONS.some((p) => p[0] === s.precision) ? s.precision : 'auto';
    const gap = Math.round(+sc.rightGap);
    return {
      v: 1,
      prevClose: bool(s.prevClose, false),
      body: candle('body'), border: candle('border'), wick: candle('wick'),
      precision: prec,
      tz: oneOf(s.tz, TIMEZONES, VN_TZ),
      status: {
        symbol: bool(st.symbol, true), ohlc: bool(st.ohlc, true), change: bool(st.change, true), vol: bool(st.vol, true),
        indName: bool(st.indName, true), indParams: bool(st.indParams, false), indVals: bool(st.indVals, true), indBtns: bool(st.indBtns, true),
      },
      scales: {
        lastLabel: bool(sc.lastLabel, true), lastLine: bool(sc.lastLine, true), highLow: bool(sc.highLow, true),
        indMarks: bool(sc.indMarks, true), rightGap: Number.isFinite(gap) ? Math.max(0, Math.min(400, gap)) : d.scales.rightGap,
        sessionBreaks: bool(sc.sessionBreaks, false),
        prevDayLine: bool(sc.prevDayLine, false),
        limits: bool(sc.limits, true),
        countdown: bool(sc.countdown, true),
        axisLeft: bool(sc.axisLeft, false),
        marginTop: margin(sc.marginTop), marginBottom: margin(sc.marginBottom),
        plusBtn: bool(sc.plusBtn, true),
        symLabel: bool(sc.symLabel, false),
        priceOnly: bool(sc.priceOnly, false),
      },
      bg: { type: bg.type === 'gradient' ? 'gradient' : 'solid', c1: hexOr(bg.c1), c2: hexOr(bg.c2) },
      vgrid: grid('vgrid'), hgrid: grid('hgrid'),
      cross: { color: hexOr(cr.color), style: oneOf(cr.style, LINE_STYLES, 'dashed') },
      watermark: { mode: oneOf(wm.mode, WATERMARKS, 'none'), color: hexOr(wm.color) },
      nav: { mode: oneOf(part(s.nav).mode, NAV_MODES, 'hover') },
      alerts: { lines: bool(part(s.alerts).lines, true) },
      text: { color: hexOr(tx.color), size: FONT_SIZES.indexOf(+tx.size) >= 0 ? +tx.size : d.text.size },
      axis: { color: hexOr(ax.color) },
    };
  }

  const same = (a, b) => JSON.stringify(clean(a)) === JSON.stringify(clean(b));
  const isDefault = (look) => same(look, DEFAULTS);

  // Đọc / ghi theo đường dẫn "body.up" (hộp thoại dùng data-k).
  function getPath(o, path) { return path.split('.').reduce((x, k) => (x == null ? x : x[k]), o); }
  function setPath(o, path, v) {
    const ks = path.split('.');
    let x = o;
    for (let i = 0; i < ks.length - 1; i++) x = x[ks[i]];
    x[ks[ks.length - 1]] = v;
    return o;
  }

  // Màu theo giao diện chung (C của chart.js) khi cài đặt để trống.
  function themeOf(path, C) {
    const map = {
      'body.up': C.up, 'body.down': C.down, 'border.up': C.up, 'border.down': C.down, 'wick.up': C.up, 'wick.down': C.down,
      'vgrid.color': C.grid, 'hgrid.color': C.grid, 'cross.color': C.dim, 'watermark.color': C.dim,
      'text.color': C.dim, 'axis.color': C.grid, 'bg.c1': C.bg, 'bg.c2': C.bg,
    };
    return map[path];
  }
  const colorOf = (look, path, C) => getPath(look, path) || themeOf(path, C);

  const NONE = 'rgba(0,0,0,0)';

  // Phần styles KLineChart do cài đặt quyết định (trộn đè lên chartStyles của chart.js).
  function styles(look, C, valueMarks) {
    const L = clean(look);
    const col = (p) => colorOf(L, p, C);
    const pair = (k, a, b) => (L[k].show ? [col(k + '.up'), col(k + '.down')] : [a || NONE, b || NONE]);
    const body = pair('body');
    // Thân ẩn = nến rỗng; viền ẩn = viền trùng màu thân (thân cũng ẩn thì viền trong suốt).
    const border = L.border.show ? [col('border.up'), col('border.down')] : body;
    const wick = pair('wick');
    const line = (g) => ({ show: g.show, color: g.color || C.grid, style: g.style === 'solid' ? 'solid' : 'dashed', dashedValue: DASH[g.style] || [], size: 1 });
    const crossLine = { color: col('cross.color'), style: L.cross.style === 'solid' ? 'solid' : 'dashed', dashedValue: DASH[L.cross.style] || [4, 3] };
    const axis = {
      axisLine: { color: col('axis.color') }, tickLine: { color: col('axis.color') },
      tickText: { color: col('text.color'), size: L.text.size },
    };
    const marks = !!valueMarks && L.scales.indMarks;
    return {
      grid: { horizontal: line(L.hgrid), vertical: line(L.vgrid) },
      candle: {
        bar: {
          compareRule: L.prevClose ? 'previous_close' : 'current_open',
          upColor: body[0], downColor: body[1],
          upBorderColor: border[0], downBorderColor: border[1],
          upWickColor: wick[0], downWickColor: wick[1],
        },
        priceMark: {
          high: { show: L.scales.highLow }, low: { show: L.scales.highLow },
          last: {
            show: L.scales.lastLabel || L.scales.lastLine,
            line: { show: L.scales.lastLine }, text: { show: L.scales.lastLabel, size: L.text.size },
          },
        },
      },
      indicator: {
        tooltip: { title: { showName: L.status.indName, showParams: L.status.indParams } },
        lastValueMark: { show: marks, text: { show: marks, size: L.text.size } },
      },
      xAxis: axis,
      yAxis: axis,
      crosshair: {
        horizontal: { line: crossLine, text: { size: L.text.size } },
        vertical: { line: crossLine, text: { size: L.text.size } },
      },
    };
  }

  // Nền vùng biểu đồ (CSS). '' = theo giao diện chung.
  function background(look) {
    const L = clean(look);
    if (L.bg.type === 'gradient' && (L.bg.c1 || L.bg.c2)) {
      return 'linear-gradient(180deg, ' + (L.bg.c1 || L.bg.c2) + ', ' + (L.bg.c2 || L.bg.c1) + ')';
    }
    return L.bg.c1 || '';
  }

  // Chữ mờ giữa khung nến.
  function watermarkText(look, symbol, tfLabel) {
    const m = clean(look).watermark.mode;
    if (m === 'none' || !symbol) return '';
    return m === 'symbol_tf' && tfLabel ? symbol + ', ' + tfLabel : symbol;
  }

  // Độ lệch múi giờ (giây) tại thời điểm ms. Giờ Việt Nam cố định +7, không có giờ mùa hè.
  const FMT = {};
  function offset(zone, ms) {
    if (!zone || zone === VN_TZ || zone === 'Asia/Bangkok') return 25200;
    if (zone === 'UTC') return 0;
    try {
      const f = FMT[zone] || (FMT[zone] = new Intl.DateTimeFormat('en-US', {
        timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
      }));
      const p = {};
      f.formatToParts(new Date(ms)).forEach((x) => { p[x.type] = +x.value; });
      const local = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
      return Math.round((local - Math.floor(ms / 1000) * 1000) / 60000) * 60;
    } catch (e) {
      return 25200;
    }
  }

  // Số chữ số thập phân hiển thị: 'auto' = theo tài sản.
  const decimals = (look, assetDecimals) => { const p = clean(look).precision; return p === 'auto' ? assetDecimals : p; };

  function loadDefault() {
    try { const raw = localStorage.getItem(DEFAULT_KEY); return raw ? clean(JSON.parse(raw)) : null; } catch (e) { return null; }
  }
  function saveDefault(look) {
    try { localStorage.setItem(DEFAULT_KEY, JSON.stringify(clean(look))); } catch (e) { return false; }
    if (VST.chartPrefs) VST.chartPrefs.touch(); // giao diện mặc định theo tài khoản
    return true;
  }

  // ---------- Hộp thoại ----------

  const ICONS = {
    symbol: 'M6 3v14M14 3v14M4 6h4v8H4zM12 8h4v5h-4z',
    status: 'M3 5h14M3 8.5h10M3 12h14M3 15.5h8',
    scales: 'M4 3v13h13M4 3l-2 2M4 3l2 2M17 16l-2-2M17 16l-2 2',
    look: 'M13.5 3.5l3 3L7 16H4v-3z M11.5 5.5l3 3',
    close: 'M5 5l10 10M15 5L5 15',
    more: 'M5 10h.01M10 10h.01M15 10h.01',
  };
  const TABS = [['symbol', 'Mã'], ['status', 'Dòng trạng thái'], ['scales', 'Thang đo'], ['look', 'Giao diện']];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (d) => '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="' + d + '"/></svg>';

  function form(L, C) {
    const color = (path, label) => '<input type="color" data-k="' + path + '" value="' + esc(hexOr(colorOf(L, path, C)) || '#808080') + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">';
    const check = (path, label) => '<label class="cs-check"><input type="checkbox" data-k="' + path + '"' + (getPath(L, path) ? ' checked' : '') + '> ' + esc(label) + '</label>';
    const select = (path, list, label) => '<select data-k="' + path + '" aria-label="' + esc(label) + '">' +
      list.map((o) => '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(getPath(L, path)) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select>';
    const row = (label, ctl) => '<div class="cst-row"><span class="cst-lbl">' + label + '</span><div class="cst-ctl">' + ctl + '</div></div>';
    const candle = (k, label) => '<div class="cst-row">' + check(k + '.show', label) + '<div class="cst-ctl">' + color(k + '.up', label + ' tăng') + color(k + '.down', label + ' giảm') + '</div></div>';
    const gridRow = (k, label) => '<div class="cst-row">' + check(k + '.show', label) + '<div class="cst-ctl">' + color(k + '.color', 'Màu ' + label.toLowerCase()) +
      select(k + '.style', LINE_STYLES, 'Kiểu nét ' + label.toLowerCase()) + '</div></div>';
    const sec = (title) => '<h4 class="cst-sec">' + esc(title) + '</h4>';
    return {
      symbol: sec('Biểu đồ nến') + check('prevClose', 'Các thanh màu dựa trên đóng cửa phiên trước') +
        candle('body', 'Thân') + candle('border', 'Đường viền') + candle('wick', 'Bóng nến') +
        sec('Điều chỉnh dữ liệu') +
        row('Độ chính xác', select('precision', PRECISIONS, 'Độ chính xác')) +
        row('Múi giờ', select('tz', TIMEZONES, 'Múi giờ')),
      status: sec('Mã') + check('status.symbol', 'Tên mã và khung thời gian') + check('status.ohlc', 'Giá mở, cao, thấp, đóng cửa') +
        check('status.change', 'Thay đổi so với phiên trước') + check('status.vol', 'Khối lượng') +
        sec('Chỉ báo') + check('status.indName', 'Tên chỉ báo') + check('status.indParams', 'Tham số chỉ báo') + check('status.indVals', 'Giá trị chỉ báo') + check('status.indBtns', 'Nút của chỉ báo (ẩn, cài đặt, xóa, …)'),
      scales: sec('Nhãn trên trục giá') + check('scales.lastLabel', 'Nhãn giá cuối') + check('scales.symLabel', 'Nhãn tên mã (trên nhãn giá cuối)') + check('scales.lastLine', 'Đường giá cuối') +
        check('scales.highLow', 'Giá cao nhất, thấp nhất trong vùng đang xem') + check('scales.indMarks', 'Giá trị chỉ báo') +
        check('scales.prevDayLine', 'Đường giá tham chiếu: đóng cửa phiên trước (khung phút, giờ)') +
        check('scales.limits', 'Giá trần / sàn (cổ phiếu Việt Nam, khung phút, giờ, ngày)') +
        check('scales.countdown', 'Đếm ngược tới lúc đóng nến (khung phút, giờ)') +
        check('scales.axisLeft', 'Trục giá bên trái') +
        check('scales.priceOnly', 'Chỉ co giãn theo giá (bỏ qua chỉ báo trên khung giá)') +
        check('scales.plusBtn', 'Nút "+" theo con trỏ trên trục giá') +
        row('Lề trên', select('scales.marginTop', MARGINS, 'Lề trên khung nến')) +
        row('Lề dưới', select('scales.marginBottom', MARGINS, 'Lề dưới khung nến')) +
        sec('Trục thời gian') + row('Khoảng trống bên phải', select('scales.rightGap', RIGHT_GAPS, 'Khoảng trống bên phải')) +
        check('scales.sessionBreaks', 'Ngắt phiên: đường dọc giữa các ngày (khung phút, giờ)'),
      look: sec('Kiểu cơ bản của biểu đồ') +
        row('Hình nền', select('bg.type', [['solid', 'Đơn sắc'], ['gradient', 'Gradient']], 'Kiểu hình nền') + color('bg.c1', 'Màu nền (trên)') +
          '<span class="cst-c2"' + (L.bg.type === 'gradient' ? '' : ' hidden') + '>' + color('bg.c2', 'Màu nền dưới') + '</span>') +
        gridRow('vgrid', 'Đường lưới dọc') + gridRow('hgrid', 'Đường lưới ngang') +
        row('Các đường con trỏ', color('cross.color', 'Màu đường con trỏ') + select('cross.style', LINE_STYLES, 'Kiểu nét đường con trỏ')) +
        row('Chữ mờ', select('watermark.mode', WATERMARKS, 'Chữ mờ') + color('watermark.color', 'Màu chữ mờ')) +
        row('Nút điều hướng', select('nav.mode', NAV_MODES, 'Nút điều hướng')) +
        check('alerts.lines', 'Hiện đường cảnh báo giá trên biểu đồ') +
        sec('Các tỷ lệ') +
        row('Văn bản', color('text.color', 'Màu chữ trên trục') + select('text.size', FONT_SIZES.map((n) => [n, String(n)]), 'Cỡ chữ trên trục')) +
        row('Đường', color('axis.color', 'Màu đường trục')),
    };
  }

  // view: ChartView (chart.js). Hộp xem trước ngay mỗi thay đổi; Hủy bỏ / × / Esc hoàn lại, Ok lưu (view.commitLook).
  let dlg = null;
  function open(view, opts) {
    if (typeof document === 'undefined' || !view) return;
    opts = opts || {};
    const start = clean(view.getLook());
    let cur = copy(start);
    let tab = TABS.some((t) => t[0] === opts.tab) ? opts.tab : (open.lastTab || 'symbol');
    const C = view.lookColors();
    if (dlg) dlg.remove();
    const d = document.createElement('dialog');
    d.className = 'cs-dialog cst';
    d.setAttribute('aria-labelledby', 'cst-title');
    document.body.appendChild(d);
    dlg = d;
    let done = false;
    let note = '';

    const render = () => {
      const f = form(cur, C);
      d.innerHTML =
        '<div class="cs-head"><h3 id="cst-title">Cài đặt<small>' + esc(view.symbol || '') + '</small></h3>' +
        '<button type="button" class="cs-x" data-act="cancel" aria-label="Đóng">' + svg(ICONS.close) + '</button></div>' +
        '<div class="cst-body"><div class="cst-tabs" role="tablist" aria-label="Mục cài đặt">' +
        TABS.map((t) => '<button type="button" role="tab" data-tab="' + t[0] + '" aria-selected="' + (t[0] === tab) + '" title="' + esc(t[1]) + '">' +
          svg(ICONS[t[0]]) + '<span>' + esc(t[1]) + '</span></button>').join('') +
        '</div><div class="cst-pane" role="tabpanel">' + f[tab] + '</div></div>' +
        '<div class="cs-foot"><div class="cst-more"><button type="button" class="cst-more-btn" data-act="more" aria-haspopup="menu" aria-expanded="false" aria-label="Thêm">' + svg(ICONS.more) + '</button>' +
        '<div class="cst-menu" role="menu" hidden>' +
        '<button type="button" role="menuitem" data-act="reset">Đặt lại mặc định</button>' +
        (loadDefault() ? '<button type="button" role="menuitem" data-act="saved">Dùng mặc định đã lưu</button>' : '') +
        '<button type="button" role="menuitem" data-act="save">Lưu làm mặc định</button></div></div>' +
        '<span class="cst-note" role="status">' + esc(note) + '</span>' +
        '<button type="button" data-act="cancel">Hủy bỏ</button><button type="button" data-act="ok" class="cs-primary">Ok</button></div>';
    };
    const preview = () => view.previewLook(cur);
    const finish = (ok) => {
      if (done) return;
      done = true;
      if (ok) view.commitLook(clean(cur)); else view.previewLook(start);
      if (d.open) d.close();
      d.remove();
      if (dlg === d) dlg = null;
    };

    d.addEventListener('change', (e) => {
      const el = e.target;
      const k = el.dataset && el.dataset.k;
      if (!k) return;
      let v;
      if (el.type === 'checkbox') v = el.checked;
      else if (el.type === 'color') v = el.value;
      else v = /^-?\d+$/.test(el.value) ? +el.value : el.value;
      setPath(cur, k, v);
      cur = clean(cur);
      if (k === 'bg.type') { const c2 = d.querySelector('.cst-c2'); if (c2) c2.hidden = cur.bg.type !== 'gradient'; }
      preview();
    });
    d.addEventListener('input', (e) => { // kéo trong bảng màu: xem trước liên tục
      const el = e.target;
      if (el.type !== 'color' || !el.dataset.k) return;
      setPath(cur, el.dataset.k, el.value);
      preview();
    });
    d.addEventListener('click', (e) => {
      if (e.target === d) { finish(false); return; }
      const tb = e.target.closest('[data-tab]');
      if (tb) { tab = open.lastTab = tb.dataset.tab; note = ''; render(); return; }
      const menu = d.querySelector('.cst-menu');
      const b = e.target.closest('[data-act]');
      if (!b) { if (menu) menu.hidden = true; return; }
      const act = b.dataset.act;
      if (act === 'more') { menu.hidden = !menu.hidden; b.setAttribute('aria-expanded', String(!menu.hidden)); return; }
      if (menu) menu.hidden = true;
      if (act === 'cancel') finish(false);
      else if (act === 'ok') finish(true);
      else if (act === 'reset') { cur = copy(DEFAULTS); render(); preview(); }
      else if (act === 'saved') { const s = loadDefault(); if (s) { cur = s; render(); preview(); } }
      else if (act === 'save') {
        note = saveDefault(cur) ? 'Đã lưu làm mặc định cho ô chưa chỉnh riêng' : 'Không lưu được trên trình duyệt này';
        render();
      }
    });
    d.addEventListener('cancel', (e) => { e.preventDefault(); finish(false); }); // phím Esc
    d.addEventListener('close', () => finish(false));
    render();
    d.showModal();
    const first = d.querySelector('[aria-selected="true"]');
    if (first) first.focus();
  }

  VST.chartLook = {
    DEFAULTS: DEFAULTS, DEFAULT_KEY: DEFAULT_KEY, TIMEZONES: TIMEZONES, LINE_STYLES: LINE_STYLES, PRECISIONS: PRECISIONS, WATERMARKS: WATERMARKS,
    clean: clean, same: same, isDefault: isDefault, styles: styles, background: background, watermarkText: watermarkText,
    offset: offset, decimals: decimals, loadDefault: loadDefault, saveDefault: saveDefault, getPath: getPath, setPath: setPath,
    open: open, isOpen: () => !!(dlg && dlg.open),
  };
})();
