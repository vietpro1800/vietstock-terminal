// Trang Backtest: đọc thiết lập, tải dữ liệu, chạy js/backtest.js rồi hiển thị kết quả.
// Chỉ chạy sau khi xác nhận đã đăng nhập và tài khoản đang hoạt động.
VST.auth.guard().then(function (ctx) {
  const cfg = VST.config;
  const bt = VST.backtest;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  // Trang Backtest của Forex & Vàng / Crypto (<html data-market="fx|cr">) dùng chung file này: VST.markets cho
  // nguồn dữ liệu, mã, đơn vị USD, phí (T+0, bán khống, lô lẻ, đòn bẩy) và mốc so sánh.
  // Từ 18/12/2026 trang Backtest Forex & Vàng / Crypto chạy trong tab "Backtest" của Quant (fx-quant.html, cr-quant.html;
  // fx-backtest.html / cr-backtest.html cũ chỉ còn chuyển hướng). Ở đó (IN_QUANT) không gắn thanh tài khoản; hộp thông báo dùng chung.
  const IN_QUANT = /quant$/.test(document.documentElement.dataset.page || '');
  const MK = VST.markets ? VST.markets.current() : null;
  const M = VST.markets;
  const AQ = VST.assetQuant;
  const STORE_KEY = MK ? 'vst.backtest.' + MK.id + '.v1' : 'vst.backtest.v1';
  const PAGE_ID = MK ? MK.id + '-backtest' : 'backtest';
  const BENCH = MK ? MK.benchmarkLabel : 'VN-Index';
  const DAY = 86400;
  const VN_OFFSET = 7 * 3600;

  // Đổi nguồn dữ liệu tại đây (cùng lớp với dashboard).
  const source = MK ? new VST.WorldSource([]) : new VST.VndirectSource({ batchSize: cfg.batchSize });
  const PPY = MK ? MK.ppy : 252;

  const REASON = { signal: 'Tín hiệu bán', stop: 'Cắt lỗ', take: 'Chốt lời', eod: 'Đóng cuối phiên', open: 'Đang nắm giữ' };
  // Chiến lược dùng được: Forex & Vàng / Crypto bỏ phái sinh, trong ngày, cần VN-Index/VN30, và nhóm khối lượng khi nguồn không có khối lượng.
  function allowedIds(sym) {
    return MK ? AQ.strategies(M.hasVolume(sym || $('bt-symbol').value)) : Object.keys(bt.STRATEGIES);
  }
  let N_STRATEGIES = Object.keys(bt.STRATEGIES).length;

  const prefs = loadPrefs();
  const state = {
    period: ['1', '3', '5', 'custom'].indexOf(prefs.period) >= 0 ? prefs.period : '3',
    params: prefs.params || {},
    running: false,
  };
  let charts = null;

  // Bảng xếp hạng cả bộ chiến lược.
  const RANK_COLS = [
    { key: 'totalReturn', label: 'Tổng LN', fmt: (m) => signedPct(m.totalReturn) },
    { key: 'cagr', label: 'CAGR', fmt: (m) => signedPct(m.cagr) },
    { key: 'maxDrawdown', label: 'Sụt giảm tối đa', fmt: (m) => (m.maxDrawdown == null ? '—' : '−' + VST.fmtPct(m.maxDrawdown * 100) + '%') },
    { key: 'sharpe', label: 'Sharpe', fmt: (m) => (m.sharpe == null ? '—' : VST.fmtPct(m.sharpe)) },
    { key: 'winRate', label: 'Tỷ lệ thắng', fmt: (m) => (m.winRate == null ? '—' : VST.fmtPct(m.winRate * 100) + '%') },
    { key: 'profitFactor', label: 'Profit factor', fmt: (m) => (m.profitFactor == null ? '—' : isFinite(m.profitFactor) ? VST.fmtPct(m.profitFactor) : '∞') },
  ];
  const rankState = { rows: null, hold: null, s: null, by: prefs.rankBy || 'totalReturn', group: '' };

  if (!IN_QUANT) VST.auth.mountUserBar($('user-bar'), ctx.profile, PAGE_ID);
  buildForm();

  // ---------- Form ----------

  function buildForm() {
    if (MK) {
      $('bt-symbol-list').innerHTML = M.suggestions(MK).map((s) => '<option value="' + s + '" label="' + esc(M.label(s)) + '">').join('');
      $('bt-symbol').value = prefs.symbol || MK.defaultSymbol;
      $('bt-capital').value = prefs.capital || MK.capital;
    } else {
      $('bt-symbol-list').innerHTML = cfg.boardSymbols.map((s) => '<option value="' + s + '">').join('') +
        cfg.derivatives.contracts.map((c) => '<option value="' + c.symbol + '" label="' + esc(c.name) + '">').join('');
      $('bt-symbol').value = prefs.symbol || cfg.defaultSymbol;
      $('bt-capital').value = prefs.capital || cfg.backtest.defaultCapital;
    }

    const today = isoDate(Date.now() / 1000);
    $('bt-to').value = prefs.to || today;
    $('bt-from').value = prefs.from || isoDate(Date.now() / 1000 - 3 * 365 * DAY);
    $('bt-to').max = today;
    $('bt-from').max = today;
    $('bt-period').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-period]');
      if (!b) return;
      state.period = b.dataset.period;
      renderPeriod();
    });
    renderPeriod();

    const sel = $('bt-strategy');
    fillStrategies(prefs.strategy);
    sel.addEventListener('change', function () { renderParams(); });
    renderParams();
    if (MK) {
      // Đổi mã (có / không có khối lượng) → danh sách chiến lược và phí mặc định đổi theo.
      $('bt-symbol').addEventListener('change', function () {
        const cur = sel.value;
        fillStrategies(cur);
        if (sel.value !== cur) renderParams();
      });
    }

    $('bt-sl').value = prefs.sl || '';
    // Hướng giao dịch: chỉ hiện khi mã là phái sinh (cổ phiếu luôn chỉ mua).
    $('bt-direction').innerHTML = bt.DIRECTIONS.map((d) =>
      '<option value="' + d + '">' + esc(bt.DIRECTION_LABELS[d]) + '</option>').join('');
    $('bt-direction').value = bt.DIRECTIONS.indexOf(prefs.direction) >= 0 ? prefs.direction : 'long';
    const toggleDirection = function () {
      $('bt-direction-field').hidden = !MK && !bt.isDerivative($('bt-symbol').value.trim().toUpperCase(), cfg.derivatives);
    };
    $('bt-symbol').addEventListener('input', toggleDirection);
    toggleDirection();
    $('bt-tp').value = prefs.tp || '';
    const c = prefs.costs || {};
    if (MK) {
      $('bt-fee').value = c.fee != null ? c.fee : M.defaultFeePct(MK, $('bt-symbol').value.trim().toUpperCase() || MK.defaultSymbol);
      $('bt-lev').innerHTML = AQ.LEVERAGES.map((l) => '<option value="' + l + '">' + (l === 1 ? 'Không (1x)' : l + 'x') + '</option>').join('');
      $('bt-lev').value = AQ.LEVERAGES.indexOf(+c.leverage) >= 0 ? String(c.leverage) : '1';
      if ($('bt-slip')) $('bt-slip').value = c.slip != null ? c.slip : (MK.id === 'fx' ? 0.02 : 0.05);
      if ($('bt-carry')) $('bt-carry').value = c.carry != null ? c.carry : (MK.id === 'fx' ? 3 : 8);
    } else {
      const d = bt.DEFAULT_COSTS;
      $('bt-buy-fee').value = c.buyFee != null ? c.buyFee : round(d.buyFee * 100, 4);
      $('bt-sell-fee').value = c.sellFee != null ? c.sellFee : round(d.sellFee * 100, 4);
      $('bt-sell-tax').value = c.sellTax != null ? c.sellTax : round(d.sellTax * 100, 4);
    }

    $('bt-form').addEventListener('submit', function (e) {
      e.preventDefault();
      runBacktest();
    });
    buildRank();
    buildOpt();
    if (!IN_QUANT) $('notice-close').addEventListener('click', hideNotice);
    $('bt-export').addEventListener('click', exportTrades);
  }

  function fillStrategies(want) {
    const sel = $('bt-strategy');
    if (!MK) {
      sel.innerHTML = bt.selectOptions(esc);
      sel.value = bt.STRATEGIES[want] ? want : 'maCross';
      return;
    }
    const ids = allowedIds();
    N_STRATEGIES = ids.length;
    sel.innerHTML = AQ.selectOptions(ids, esc);
    sel.value = ids.indexOf(want) >= 0 ? want : (ids.indexOf('maCross') >= 0 ? 'maCross' : ids[0]);
    const rr = $('bt-rank-run');
    if (rr && !state.running) rr.textContent = 'Xếp hạng cả ' + N_STRATEGIES + ' chiến lược';
  }

  function renderPeriod() {
    $('bt-period').querySelectorAll('button').forEach(function (b) {
      const on = b.dataset.period === state.period;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
    $('bt-custom').hidden = state.period !== 'custom';
  }

  function renderParams() {
    const id = $('bt-strategy').value;
    const st = bt.STRATEGIES[id];
    const saved = state.params[id] || {};
    $('bt-strategy-desc').textContent = st.desc;
    $('bt-params').innerHTML = st.params.map(function (p) {
      const v = saved[p.key] != null ? saved[p.key] : p.def;
      const input = p.options
        ? '<select class="input" data-param="' + p.key + '">' + p.options.map((o) =>
          '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select>'
        : '<input class="input" type="number" inputmode="decimal" data-param="' + p.key + '" min="' + p.min +
          '" max="' + p.max + '" step="' + p.step + '" value="' + esc(v) + '">';
      return '<label class="form-field"><span>' + esc(p.label) + '</span>' + input + '</label>';
    }).join('');
    renderOptRows();
  }

  // Đọc và kiểm tra form. Trả về thiết lập hoặc ném Error với câu tiếng Việt.
  // forRank: xếp hạng chạy mọi chiến lược nên không chặn chiến lược chỉ dành cho phái sinh đang chọn.
  function readForm(forRank) {
    let symbol = $('bt-symbol').value.trim().toUpperCase();
    if (MK) {
      symbol = M.normSymbol(MK, symbol);
      if (!symbol) throw new Error(MK.symbolHint);
    } else if (!/^[A-Z0-9]{2,10}$/.test(symbol)) throw new Error('Vui lòng nhập mã chứng khoán hợp lệ, ví dụ HPG.');
    if ($('bt-symbol').value !== symbol) { $('bt-symbol').value = symbol; if (MK) fillStrategies($('bt-strategy').value); }

    const capital = Number($('bt-capital').value);
    if (MK) {
      if (!(capital >= MK.minCapital && capital <= MK.maxCapital)) throw new Error('Vốn ban đầu từ ' + MK.minCapital + ' USD.');
    } else if (!(capital >= 1000000)) throw new Error('Vốn ban đầu tối thiểu 1.000.000 đồng.');

    const now = Math.floor(Date.now() / 1000);
    let start, end;
    if (state.period === 'custom') {
      start = parseDate($('bt-from').value);
      end = parseDate($('bt-to').value);
      if (start == null || end == null) throw new Error('Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.');
      end = Math.min(end + DAY - 1, now);
      if (end - start < 30 * DAY) throw new Error('Khoảng thời gian tùy chọn phải dài ít nhất 30 ngày.');
    } else {
      end = now;
      start = Math.floor(now - Number(state.period) * 365.25 * DAY);
    }

    const strategy = $('bt-strategy').value;
    const st = bt.STRATEGIES[strategy];
    const params = {};
    st.params.forEach(function (p) {
      const el = $('bt-params').querySelector('[data-param="' + p.key + '"]');
      if (p.options) { params[p.key] = el.value; return; }
      const v = Number(el.value);
      if (el.value === '' || !isFinite(v) || v < p.min || v > p.max) {
        throw new Error('Tham số "' + p.label + '" phải trong khoảng ' + fmtNum(p.min) + ' – ' + fmtNum(p.max) + '.');
      }
      params[p.key] = p.step >= 1 ? Math.round(v) : v;
    });
    const bad = st.validate && st.validate(params);
    if (bad) throw new Error(bad);

    const pct = function (id, label, max) {
      const raw = $(id).value.trim();
      if (raw === '') return 0;
      const v = Number(raw);
      if (!isFinite(v) || v < 0 || v > max) throw new Error(label + ' phải từ 0 đến ' + max + '%.');
      return v;
    };
    const sl = pct('bt-sl', 'Cắt lỗ', 99);
    const tp = pct('bt-tp', 'Chốt lời', 1000);
    if (MK) {
      if (!forRank && allowedIds(symbol).indexOf(strategy) < 0) throw new Error('Chiến lược này không dùng được cho ' + symbol + '.');
      const fee = pct('bt-fee', 'Phí mỗi chiều', 5);
      const leverage = AQ.LEVERAGES.indexOf(+$('bt-lev').value) >= 0 ? +$('bt-lev').value : 1;
      const slip = $('bt-slip') ? pct('bt-slip', 'Trượt giá', 5) : 0;
      const carry = $('bt-carry') ? pct('bt-carry', 'Chi phí vay', 50) : 0;
      state.params[strategy] = params;
      return {
        symbol: symbol, capital: capital, start: start, end: end, strategy: strategy, params: params, sl: sl, tp: tp,
        costsPct: { fee: fee, leverage: leverage, slip: slip, carry: carry }, fee: fee / 100, leverage: leverage, slip: slip / 100, carry: carry / 100, derivative: false, market: true,
        direction: bt.DIRECTIONS.indexOf($('bt-direction').value) >= 0 ? $('bt-direction').value : 'long',
        costs: null, lookback: st.lookback(params), resolution: 'D',
      };
    }
    const costsPct = {
      buyFee: pct('bt-buy-fee', 'Phí mua', 5),
      sellFee: pct('bt-sell-fee', 'Phí bán', 5),
      sellTax: pct('bt-sell-tax', 'Thuế bán', 5),
    };

    state.params[strategy] = params;
    // Hợp đồng tương lai: phí/ký quỹ theo VST.config.derivatives (bỏ qua ô phí % của cổ phiếu).
    const derivCosts = bt.costsFor(symbol, cfg.derivatives);
    if (st.derivativeOnly && !derivCosts && !forRank) {
      throw new Error('Chiến lược "' + st.no + '. ' + st.name + '" chỉ dùng cho hợp đồng tương lai (' +
        cfg.derivatives.contracts.map((c) => c.symbol).join(', ') + ').');
    }
    return {
      symbol: symbol, capital: capital, start: start, end: end,
      strategy: strategy, params: params, sl: sl, tp: tp, costsPct: costsPct, derivative: !!derivCosts,
      direction: derivCosts ? $('bt-direction').value : 'long',
      costs: derivCosts || { buyFee: costsPct.buyFee / 100, sellFee: costsPct.sellFee / 100, sellTax: costsPct.sellTax / 100 },
      lookback: st.lookback(params),
      resolution: bt.resolutionOf(strategy, params),
    };
  }

  // ---------- Chạy ----------

  async function runBacktest() {
    if (state.running) return;
    let s;
    try {
      s = readForm();
    } catch (err) {
      showNotice(err.message);
      return;
    }
    hideNotice();
    savePrefs(s);
    state.running = true;
    const btn = $('bt-run');
    btn.disabled = true;
    btn.textContent = 'Đang tải dữ liệu…';

    try {
      const data = await loadData(s, s.lookback);
      let bars = data.bars, startIndex = data.startIndex;
      const indexBars = data.indexBars, indexRes = data.indexRes;
      const intra = s.resolution !== 'D' ? await loadIntraday(s, s.resolution) : null;
      if (intra) {
        if (intra.error) throw new bt.BacktestError(intra.error);
        bars = intra.bars; startIndex = intra.startIndex;
      }
      state.intraday = !!intra;
      btn.textContent = 'Đang tính toán…';

      const res = bt.run(bars, {
        strategy: s.strategy, params: s.params, capital: s.capital, costs: s.costs, direction: s.direction,
        startIndex: startIndex, stopLoss: s.sl / 100, takeProfit: s.tp / 100, index: indexBars, vn30: data.vn30Bars,
      });
      const hold = bt.buyAndHold(bars, startIndex, s.capital, s.costs);
      const index = indexBars ? bt.benchmark(indexBars, res.equity.map((e) => e.time), s.capital) : null;

      const warnings = [];
      if (!indexBars && BENCH) warnings.push('Không tải được dữ liệu ' + BENCH + ' nên không vẽ được đường so sánh. ' + messageOf(indexRes.reason));
      if (MK) {
        const lot = s.costs.lotSize;
        warnings.push('Phí ' + fmtNum(s.fee * 100, 4) + '% mỗi chiều, không thuế, mua bán trong ngày (T+0), bán khống được' +
          (s.leverage > 1 ? ', đòn bẩy ' + s.leverage + 'x (lãi/lỗ đã nhân đòn bẩy)' : '') + ', khối lượng làm tròn theo bước ' + M.fmtQty(lot) +
          '. Chưa tính ' + MK.carryNote + ', chênh lệch giá mua bán, gọi ký quỹ và cháy tài khoản.');
        if (!M.hasVolume(s.symbol)) warnings.push(M.label(s.symbol) + ' lấy từ tỷ giá tham chiếu ECB (mỗi ngày 1 giá, không có khối lượng): giá mở cửa = giá phiên trước, nên các chiến lược theo khối lượng bị ẩn.');
      }
      if (bars[startIndex].time - s.start > 15 * DAY) {
        warnings.push('Dữ liệu ' + (intra ? 'nến ' + s.resolution + ' phút của ' : 'mã ') + s.symbol + ' chỉ có từ ngày ' + VST.fmtDate(bars[startIndex].time) +
          (intra ? ' (chiến lược trong ngày dùng tối đa ' + cfg.derivatives.intradayDays + ' ngày gần nhất; nguồn chỉ giữ lịch sử nến phút có hạn).' : '.'));
      }
      if (intra) {
        const p = s.params;
        warnings.push('Chạy trên nến ' + s.resolution + ' phút: tín hiệu theo giá đóng cửa nến, khớp ở giá mở cửa nến kế tiếp; mọi vị thế đóng sau nến kết thúc lúc ' +
          String(p.cut).slice(0, 2) + ':' + String(p.cut).slice(2) + ', không giữ qua đêm. Cột "Phiên" ở bảng giao dịch là số nến.');
      }
      if (bt.STRATEGIES[s.strategy].needsVn30 && data.vn30Bars) {
        warnings.push('Basis tính bằng giá đóng cửa ngày của ' + s.symbol + ' trừ chỉ số ' + cfg.derivatives.underlying +
          '; chuỗi liên tục chuyển hợp đồng khi đáo hạn nên basis có thể nhảy vào ngày đáo hạn.');
      }
      const warmBars = startIndex;
      if (!intra && warmBars < s.lookback) {
        warnings.push('Không đủ ' + s.lookback + ' phiên trước ngày bắt đầu để tính chỉ báo, nên những phiên đầu có thể chưa có tín hiệu.');
      }
      if (s.derivative) {
        const d = cfg.derivatives;
        const one = bt.buyCost(bars[bars.length - 1].close, 1, s.costs).total;
        warnings.push('Hợp đồng tương lai ' + s.symbol + ' (chuỗi liên tục, tự chuyển hợp đồng khi đáo hạn): 1 hợp đồng = điểm × ' +
          d.multiplier.toLocaleString('vi-VN') + ' đ, ký quỹ ' + (d.margin * 100).toLocaleString('vi-VN') + '% (hiện ~' + one.toLocaleString('vi-VN') +
          ' đ/hợp đồng), phí ~' + d.feePerContract.toLocaleString('vi-VN') + ' đ/hợp đồng/chiều, đóng vị thế được ngay (T+0). ' +
          'Hướng: ' + bt.DIRECTION_LABELS[s.direction].toLowerCase() + '; lãi/lỗ đã nhân đòn bẩy, không tính gọi ký quỹ bổ sung. Ô phí/thuế % chỉ áp dụng cho cổ phiếu.');
        if (one > s.capital) warnings.push('Vốn ban đầu không đủ ký quỹ 1 hợp đồng nên chiến lược không có giao dịch.');
      }
      const gaps = s.derivative || MK ? [] : bt.detectGaps(bars.slice(startIndex - (startIndex > 0 ? 1 : 0)));
      if (gaps.length) {
        warnings.push('<b>Dữ liệu có dấu hiệu chưa điều chỉnh:</b> giá giảm hơn 7,5% so với phiên trước (vượt biên độ sàn HOSE) vào ' +
          gaps.slice(0, 6).map((g) => VST.fmtDate(g.time) + ' (−' + VST.fmtPct(g.drop * 100) + '%)').join(', ') +
          (gaps.length > 6 ? ' và ' + (gaps.length - 6) + ' phiên khác' : '') +
          '. Thường là ngày chia cổ tức bằng cổ phiếu, thưởng hoặc tách cổ phiếu (cũng có thể do mã sàn HNX/UPCoM có biên độ rộng hơn). ' +
          'Kết quả chiến lược và "mua và giữ" có thể bị sai lệch quanh các ngày này.');
      }

      render(s, bars.slice(startIndex), res, hold, index, warnings);
    } catch (err) {
      showNotice(messageOf(err));
    } finally {
      state.running = false;
      btn.disabled = false;
      btn.textContent = 'Chạy backtest';
    }
  }

  // Tải nến của mã + VN-Index (cùng độ dài, để chiến lược so với thị trường có đủ lịch sử).
  // lookback: số phiên chỉ báo cần trước ngày bắt đầu.
  // Mã phái sinh tải thêm chỉ số cơ sở VN30 (chiến lược basis); thiếu thì vn30Bars = null.
  async function loadData(s, lookback) {
    const warmDays = Math.max(cfg.backtest.warmupDays, Math.ceil(lookback * 1.5) + 30);
    if (MK) return loadMarketData(s, warmDays);
    const [stockRes, indexRes, vn30Res] = await Promise.allSettled([
      source.getHistoryRange(s.symbol, s.start - warmDays * DAY, s.end),
      source.getHistoryRange(cfg.backtest.indexSymbol, s.start - warmDays * DAY, s.end),
      s.derivative ? source.getHistoryRange(cfg.derivatives.underlying, s.start - warmDays * DAY, s.end) : Promise.resolve(null),
    ]);
    if (stockRes.status === 'rejected') throw stockRes.reason;
    const bars = stockRes.value;
    const startIndex = bars.findIndex((b) => b.time >= s.start);
    if (startIndex < 0 || startIndex >= bars.length - 1) {
      throw new bt.BacktestError('Không có đủ phiên giao dịch của mã ' + s.symbol + ' trong khoảng thời gian đã chọn.');
    }
    return {
      bars: bars, indexBars: indexRes.status === 'fulfilled' ? indexRes.value : null, indexRes: indexRes, startIndex: startIndex,
      vn30Bars: vn30Res.status === 'fulfilled' ? vn30Res.value : null,
    };
  }

  // Forex & Vàng / Crypto: nến ngày của mã + mốc so sánh (Coin: Bitcoin), rồi chốt phí / lô theo giá phiên đầu.
  async function loadMarketData(s, warmDays) {
    const from = s.start - warmDays * DAY;
    const bench = MK.benchmark && MK.benchmark !== s.symbol ? MK.benchmark : null;
    const [res, benchRes] = await Promise.allSettled([
      source.getHistoryRange(s.symbol, from, s.end),
      bench ? source.getHistoryRange(bench, from, s.end) : Promise.resolve(null),
    ]);
    if (res.status === 'rejected') throw res.reason;
    const bars = res.value;
    const startIndex = bars.findIndex((b) => b.time >= s.start);
    if (startIndex < 0 || startIndex >= bars.length - 1) {
      throw new bt.BacktestError('Không có đủ phiên giao dịch của ' + s.symbol + ' trong khoảng thời gian đã chọn.');
    }
    s.costs = Object.assign(M.costs(MK, s.symbol, { fee: s.fee, leverage: s.leverage, price: bars[startIndex].close, capital: s.capital }), { slippage: s.slip || 0, carry: s.carry || 0 });
    s.decimals = M.decimals(s.symbol, bars[bars.length - 1].close);
    const indexBars = MK.benchmark === s.symbol ? bars : (benchRes.status === 'fulfilled' ? benchRes.value : null);
    return { bars: bars, indexBars: indexBars, indexRes: benchRes, startIndex: startIndex, vn30Bars: null };
  }

  // Nến phút cho chiến lược trong ngày (chỉ phái sinh), tối đa cfg.derivatives.intradayDays ngày gần nhất.
  // Trả về { bars, startIndex } hoặc { error } (câu tiếng Việt), không ném lỗi.
  async function loadIntraday(s, resolution) {
    const from = Math.max(s.start, s.end - cfg.derivatives.intradayDays * DAY);
    try {
      const bars = await source.getHistoryRange(s.symbol, from - 5 * DAY, s.end, resolution);
      const startIndex = bars.findIndex((b) => b.time >= from);
      if (startIndex < 0 || startIndex >= bars.length - 1) {
        return { error: 'Không có nến ' + resolution + ' phút của ' + s.symbol + ' trong khoảng thời gian đã chọn.' };
      }
      return { bars: bars, startIndex: startIndex };
    } catch (err) {
      return { error: 'Không tải được nến ' + resolution + ' phút của ' + s.symbol + '. ' + messageOf(err) };
    }
  }

  // ---------- Xếp hạng cả bộ chiến lược ----------


  function buildRank() {
    $('bt-rank-by').innerHTML = Object.keys(bt.RANK_KEYS).map((k) =>
      '<option value="' + k + '">' + esc(bt.RANK_KEYS[k].label) + '</option>').join('');
    $('bt-rank-by').value = bt.RANK_KEYS[rankState.by] ? rankState.by : 'totalReturn';
    $('bt-rank-group').innerHTML = '<option value="">Tất cả</option>' + bt.GROUPS.filter((g) => !MK || g.id !== 'G').map((g) =>
      '<option value="' + g.id + '">' + esc(g.name) + '</option>').join('');
    $('bt-rank-by').addEventListener('change', function () { setRankBy(this.value); });
    $('bt-rank-group').addEventListener('change', function () { rankState.group = this.value; renderRank(); });
    $('bt-rank-head').addEventListener('click', function (e) {
      const th = e.target.closest('th[data-sort]');
      if (th) setRankBy(th.dataset.sort);
    });
    $('bt-rank-body').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-strategy]');
      if (!b) return;
      $('bt-strategy').value = b.dataset.strategy;
      renderParams();
      runBacktest().then(function () {
        if (!$('bt-result').hidden) $('bt-result').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
    $('bt-rank-run').addEventListener('click', runRank);
    $('bt-rank-run').textContent = 'Xếp hạng cả ' + N_STRATEGIES + ' chiến lược';
  }

  function setRankBy(by) {
    rankState.by = by;
    $('bt-rank-by').value = by;
    try {
      const p = loadPrefs();
      p.rankBy = by;
      localStorage.setItem(STORE_KEY, JSON.stringify(p));
    } catch (e) { /* bỏ qua: không lưu được thiết lập */ }
    if (rankState.rows) { bt.sortRank(rankState.rows, by); renderRank(); }
  }

  async function runRank() {
    if (state.running) return;
    let s;
    try {
      s = readForm(true);
    } catch (err) {
      showNotice(err.message);
      return;
    }
    hideNotice();
    savePrefs(s);
    state.running = true;
    const btn = $('bt-rank-run');
    btn.disabled = true;
    $('bt-run').disabled = true;
    btn.textContent = 'Đang tải dữ liệu…';
    try {
      // Tham số từng chiến lược: lần chạy gần nhất của người dùng (nếu hợp lệ), không thì mặc định.
      const params = {};
      let look = 0;
      const ids = allowedIds(s.symbol);
      ids.forEach(function (id) {
        const st = bt.STRATEGIES[id];
        const p = Object.assign(bt.defaultParams(id), state.params[id] || {});
        params[id] = st.validate && st.validate(p) ? bt.defaultParams(id) : p;
        look = Math.max(look, st.lookback(params[id]));
      });
      const data = await loadData(s, look);
      // Phái sinh: chiến lược trong ngày cần nến phút (tải mỗi khung một lần).
      const intraday = {};
      if (s.derivative) {
        const byRes = {};
        Object.keys(bt.STRATEGIES).forEach(function (id) {
          if (!bt.STRATEGIES[id].intraday) return;
          const r = bt.resolutionOf(id, params[id]);
          (byRes[r] = byRes[r] || []).push(id);
        });
        await Promise.all(Object.keys(byRes).map(async function (r) {
          const d = await loadIntraday(s, r);
          byRes[r].forEach(function (id) { intraday[id] = d; });
        }));
      }
      btn.textContent = 'Đang tính ' + N_STRATEGIES + ' chiến lược…';
      await new Promise((r) => setTimeout(r, 30)); // cho trình duyệt vẽ lại chữ trên nút
      const rows = bt.rank(data.bars, {
        capital: s.capital, costs: s.costs, direction: s.direction, startIndex: data.startIndex,
        stopLoss: s.sl / 100, takeProfit: s.tp / 100, index: data.indexBars, params: params, by: rankState.by,
        vn30: data.vn30Bars, data: intraday, ids: ids, periodsPerYear: PPY,
      });
      const hold = bt.buyAndHold(data.bars, data.startIndex, s.capital, s.costs);
      rankState.rows = rows;
      rankState.hold = bt.metrics(hold.equity, null, { periodsPerYear: PPY });
      rankState.s = s;
      rankState.noIndex = !data.indexBars;
      rankState.sessions = data.bars.length - data.startIndex;
      rankState.from = data.bars[data.startIndex].time;
      rankState.to = data.bars[data.bars.length - 1].time;
      $('bt-rank').hidden = false;
      renderRank();
      $('bt-rank').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      showNotice(messageOf(err));
    } finally {
      state.running = false;
      btn.disabled = false;
      $('bt-run').disabled = false;
      btn.textContent = 'Xếp hạng cả ' + N_STRATEGIES + ' chiến lược';
    }
  }

  function renderRank() {
    const st = rankState, s = st.s;
    if (!st.rows) return;
    $('bt-rank-title').textContent = 'Xếp hạng chiến lược · ' + s.symbol +
      (s.derivative && s.direction !== 'long' ? ' · ' + bt.DIRECTION_LABELS[s.direction] : '');
    $('bt-rank-range').textContent = VST.fmtDate(st.from) + ' – ' + VST.fmtDate(st.to) + ' · ' + st.sessions + ' phiên';
    const key = st.by;
    $('bt-rank-head').innerHTML = '<tr><th class="num">Hạng</th><th>Chiến lược</th>' + RANK_COLS.map((c) =>
      '<th class="num' + (c.key === key ? ' bt-sorted' : '') + '" data-sort="' + c.key + '" title="Xếp theo ' + esc(bt.RANK_KEYS[c.key].label) + '">' +
      esc(c.label) + (c.key === key ? (bt.RANK_KEYS[c.key].better === 'high' ? ' ↓' : ' ↑') : '') + '</th>').join('') +
      '<th class="num">Số GD</th></tr>';
    const rows = st.rows.filter((r) => !st.group || r.group === st.group);
    const ranked = st.rows.filter((r) => r.rank != null);
    const hold = st.hold.totalReturn;
    const beat = ranked.filter((r) => r.metrics.totalReturn > hold).length;
    const best = ranked[0];
    $('bt-rank-sum').innerHTML = (best ? 'Đứng đầu theo ' + esc(bt.RANK_KEYS[key].label.toLowerCase()) + ': <b>' + best.no + '. ' + esc(best.name) +
      '</b>. ' : 'Không chiến lược nào có giao dịch trong khoảng này. ') +
      'Mua và giữ: <b class="' + (hold >= 0 ? 'up' : 'down') + '">' + signedPct(hold) + '</b> — ' + beat + '/' + ranked.length +
      ' chiến lược có tổng lợi nhuận cao hơn.' +
      (MK ? ' <span class="dim">Không có chiến lược cần VN-Index (46, 47), phái sinh (51, 52)' +
        (M.hasVolume(s.symbol) ? '' : ' và nhóm khối lượng (nguồn ECB không có khối lượng)') + '.</span>'
        : (st.noIndex ? ' <span class="dim">Không tải được VN-Index nên chiến lược 46, 47 không có tín hiệu.</span>' : '') +
        (s.derivative ? ' <span class="dim">Chiến lược trong ngày (52) chạy trên nến phút, tối đa ' + cfg.derivatives.intradayDays + ' ngày gần nhất.</span>'
          : ' <span class="dim">Nhóm G chỉ dùng cho hợp đồng tương lai.</span>'));
    $('bt-rank-body').innerHTML = rows.map(function (r) {
      const m = r.metrics;
      const cls = (v) => (v == null ? '' : v > 0 ? 'up' : v < 0 ? 'down' : 'ref');
      const name = '<button type="button" class="bt-rank-name" data-strategy="' + r.id + '">' + r.no + '. ' + esc(r.name) + '</button>';
      if (r.error || !m) {
        return '<tr class="dim"><td class="num">—</td><td>' + name + '</td><td colspan="' + (RANK_COLS.length + 1) + '">' + esc(r.error || '') + '</td></tr>';
      }
      const none = r.rank == null;
      return '<tr' + (none ? ' class="dim"' : r.rank <= 3 ? ' class="bt-top"' : '') + '><td class="num">' + (none ? '—' : r.rank) + '</td>' +
        '<td>' + name + '</td>' +
        (none ? '<td colspan="' + RANK_COLS.length + '">Không có giao dịch</td>'
          : RANK_COLS.map((c) => '<td class="num ' + (c.key === 'totalReturn' || c.key === 'cagr' ? cls(m[c.key]) : '') + '">' + c.fmt(m) + '</td>').join('')) +
        '<td class="num">' + r.closed + (r.open ? '+1' : '') + '</td></tr>';
    }).join('');
  }

  // ---------- Tối ưu tham số (quét lưới 1–2 tham số của chiến lược đang chọn: bt.optimize) ----------
  const optState = { rows: null, s: null, keys: [], by: 'totalReturn', hold: null };

  function optDefaults(p) {
    const span = p.max - p.min;
    let from = Math.max(p.min, p.def * 0.5), to = Math.min(p.max, p.def * 1.5);
    if (to - from < span * 0.05) { from = p.min; to = Math.min(p.max, p.min + span * 0.2); }
    let step = (to - from) / 6;
    if (p.step >= 1) { from = Math.round(from); to = Math.round(to); step = Math.max(1, Math.round(step)); }
    else { const k = Math.max(p.step, +step.toPrecision(1)); step = k; from = +from.toFixed(2); to = +to.toFixed(2); }
    return { from: from, to: to, step: step };
  }

  function renderOptRows() {
    const el = $('bt-opt-rows');
    if (!el) return;
    const st = bt.STRATEGIES[$('bt-strategy').value];
    const nums = st.params.filter((p) => !p.options);
    $('bt-opt-run').disabled = !nums.length || !!st.intraday;
    if (st.intraday) { el.innerHTML = '<p class="form-hint">Chưa tối ưu được chiến lược chạy trên nến trong ngày.</p>'; return; }
    if (!nums.length) { el.innerHTML = '<p class="form-hint">Chiến lược này không có tham số số để tối ưu.</p>'; return; }
    el.innerHTML = nums.map(function (p, i) {
      const d = optDefaults(p);
      const num = (k, v) => '<input class="input" type="number" inputmode="decimal" data-opt="' + k + '" step="any" value="' + v + '" aria-label="' + esc(p.label) + ' ' + ({ from: 'từ', to: 'đến', step: 'bước' })[k] + '">';
      return '<div class="bt-opt-row" data-key="' + p.key + '"><label class="bt-opt-check"><input type="checkbox" data-opt="on"' + (i === 0 ? ' checked' : '') + '> ' + esc(p.label) + '</label>' +
        '<div class="bt-opt-nums"><span>Từ</span>' + num('from', d.from) + '<span>đến</span>' + num('to', d.to) + '<span>bước</span>' + num('step', d.step) + '</div></div>';
    }).join('');
    updateOptCount();
  }

  function readOptRanges() {
    return Array.prototype.filter.call($('bt-opt-rows').querySelectorAll('.bt-opt-row'), (r) => r.querySelector('[data-opt="on"]').checked).map((r) => ({
      key: r.dataset.key,
      from: Number(r.querySelector('[data-opt="from"]').value), to: Number(r.querySelector('[data-opt="to"]').value),
      step: Number(r.querySelector('[data-opt="step"]').value),
    }));
  }

  function updateOptCount() {
    const out = $('bt-opt-count');
    if (!out) return;
    try {
      const n = bt.optGrid($('bt-strategy').value, readOptRanges()).length;
      out.textContent = n + ' tổ hợp';
      out.classList.remove('down');
    } catch (e) {
      out.textContent = e.message;
      out.classList.add('down');
    }
  }

  function buildOpt() {
    if (!$('bt-opt')) return;
    $('bt-opt-rows').addEventListener('input', updateOptCount);
    $('bt-opt-rows').addEventListener('change', updateOptCount);
    $('bt-opt-run').addEventListener('click', runOpt);
    $('bt-opt-head').addEventListener('click', function (e) {
      const th = e.target.closest('th[data-sort]');
      if (!th || !optState.rows) return;
      optState.by = th.dataset.sort;
      bt.sortRank(optState.rows, optState.by);
      renderOpt();
    });
    $('bt-opt-res').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-use]');
      if (!b || !optState.rows) return;
      const row = optState.rows[+b.dataset.use];
      if (!row) return;
      if ($('bt-strategy').value !== optState.s.strategy) { $('bt-strategy').value = optState.s.strategy; renderParams(); }
      Object.keys(row.params).forEach(function (k) {
        const el = $('bt-params').querySelector('[data-param="' + k + '"]');
        if (el) el.value = row.params[k];
      });
      runBacktest().then(function () {
        if (!$('bt-result').hidden) $('bt-result').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  async function runOpt() {
    if (state.running) return;
    let s, ranges, combos;
    try {
      s = readForm();
      ranges = readOptRanges();
      combos = bt.optGrid(s.strategy, ranges);
    } catch (err) {
      showNotice(err.message);
      return;
    }
    hideNotice();
    savePrefs(s);
    state.running = true;
    const btn = $('bt-opt-run');
    btn.disabled = true;
    $('bt-run').disabled = true;
    btn.textContent = 'Đang tải dữ liệu…';
    try {
      const st = bt.STRATEGIES[s.strategy];
      let look = s.lookback;
      combos.forEach(function (c) { look = Math.max(look, st.lookback(Object.assign({}, s.params, c))); });
      const data = await loadData(s, look);
      btn.textContent = 'Đang tính ' + combos.length + ' tổ hợp…';
      await new Promise((r) => setTimeout(r, 30));
      const opts = {
        strategy: s.strategy, params: s.params, capital: s.capital, costs: s.costs, direction: s.direction, startIndex: data.startIndex,
        stopLoss: s.sl / 100, takeProfit: s.tp / 100, index: data.indexBars, vn30: data.vn30Bars, by: optState.by, periodsPerYear: PPY,
      };
      optState.rows = bt.optimize(data.bars, opts, ranges);
      optState.s = s;
      optState.keys = ranges.map((r) => r.key);
      optState.hold = bt.metrics(bt.buyAndHold(data.bars, data.startIndex, s.capital, s.costs).equity, null, { periodsPerYear: PPY }).totalReturn;
      optState.cur = bt.optimize(data.bars, opts, ranges.map((r) => ({ key: r.key, from: s.params[r.key], to: s.params[r.key], step: 1 })))[0];
      optState.range = VST.fmtDate(data.bars[data.startIndex].time) + ' – ' + VST.fmtDate(data.bars[data.bars.length - 1].time) +
        ' · ' + (data.bars.length - data.startIndex) + ' phiên';
      $('bt-opt-res').hidden = false;
      renderOpt();
      $('bt-opt-res').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      showNotice(messageOf(err));
    } finally {
      state.running = false;
      btn.disabled = false;
      $('bt-run').disabled = false;
      btn.textContent = 'Chạy tối ưu';
    }
  }

  function renderOpt() {
    const o = optState, s = o.s;
    if (!o.rows) return;
    const st = bt.STRATEGIES[s.strategy];
    const labelOf = (k) => (st.params.find((p) => p.key === k) || { label: k }).label;
    const fmtV = (v) => fmtNum(v, Number.isInteger(v) ? 0 : 2);
    const key = o.by;
    $('bt-opt-title').textContent = 'Tối ưu tham số · ' + s.symbol + ' · ' + st.no + '. ' + st.name;
    $('bt-opt-range').textContent = o.range;
    const ranked = o.rows.filter((r) => r.rank != null);
    const best = ranked[0];
    const cur = o.cur && o.cur.metrics ? o.cur.metrics : null;
    $('bt-opt-sum').innerHTML = (best ? 'Tốt nhất theo ' + esc(bt.RANK_KEYS[key].label.toLowerCase()) + ': <b>' +
      o.keys.map((k) => esc(labelOf(k)) + ' ' + fmtV(best.params[k])).join(', ') + '</b> (tổng LN <b class="' + (best.metrics.totalReturn >= 0 ? 'up' : 'down') + '">' +
      signedPct(best.metrics.totalReturn) + '</b>). ' : 'Không tổ hợp nào có giao dịch. ') +
      (cur ? 'Tham số đang nhập: ' + signedPct(cur.totalReturn) + '. ' : '') +
      'Mua và giữ: <b class="' + (o.hold >= 0 ? 'up' : 'down') + '">' + signedPct(o.hold) + '</b>. ' +
      ranked.filter((r) => r.metrics.totalReturn > o.hold).length + '/' + o.rows.length + ' tổ hợp có lợi nhuận cao hơn.';
    $('bt-opt-head').innerHTML = '<tr><th class="num">Hạng</th>' + o.keys.map((k) => '<th class="num">' + esc(labelOf(k)) + '</th>').join('') +
      RANK_COLS.map((c) => '<th class="num' + (c.key === key ? ' bt-sorted' : '') + '" data-sort="' + c.key + '" title="Xếp theo ' + esc(bt.RANK_KEYS[c.key].label) + '">' +
        esc(c.label) + (c.key === key ? (bt.RANK_KEYS[c.key].better === 'high' ? ' ↓' : ' ↑') : '') + '</th>').join('') +
      '<th class="num">Số GD</th><th></th></tr>';
    const cls = (v) => (v == null ? '' : v > 0 ? 'up' : v < 0 ? 'down' : 'ref');
    const shown = o.rows.slice(0, 100);
    $('bt-opt-body').innerHTML = shown.map(function (r, i) {
      const m = r.metrics, none = r.rank == null;
      const pv = o.keys.map((k) => '<td class="num">' + fmtV(r.params[k]) + '</td>').join('');
      const use = '<td><button type="button" class="btn btn-sm" data-use="' + i + '">Dùng</button></td>';
      if (r.error || !m) return '<tr class="dim"><td class="num">—</td>' + pv + '<td colspan="' + (RANK_COLS.length + 1) + '">' + esc(r.error || '') + '</td><td></td></tr>';
      return '<tr' + (none ? ' class="dim"' : r.rank <= 3 ? ' class="bt-top"' : '') + '><td class="num">' + (none ? '—' : r.rank) + '</td>' + pv +
        (none ? '<td colspan="' + RANK_COLS.length + '">Không có giao dịch</td>'
          : RANK_COLS.map((c) => '<td class="num ' + (c.key === 'totalReturn' || c.key === 'cagr' ? cls(m[c.key]) : '') + '">' + c.fmt(m) + '</td>').join('')) +
        '<td class="num">' + r.closed + (r.open ? '+1' : '') + '</td>' + use + '</tr>';
    }).join('') + (o.rows.length > shown.length ? '<tr class="dim"><td colspan="' + (o.keys.length + RANK_COLS.length + 3) + '">… và ' + (o.rows.length - shown.length) + ' tổ hợp xếp sau.</td></tr>' : '');
    renderOptHeat(labelOf, fmtV);
  }

  // 2 tham số: bảng nhiệt (hàng = tham số 1, cột = tham số 2), màu theo thứ hạng của tiêu chí đang xếp; vùng sáng đều là dấu hiệu tham số bền.
  function renderOptHeat(labelOf, fmtV) {
    const o = optState, el = $('bt-opt-heat');
    if (o.keys.length !== 2) { el.hidden = true; el.innerHTML = ''; return; }
    const [k1, k2] = o.keys;
    const v1 = [...new Set(o.rows.map((r) => r.params[k1]))].sort((a, b) => a - b);
    const v2 = [...new Set(o.rows.map((r) => r.params[k2]))].sort((a, b) => a - b);
    if (v2.length > 30 || v1.length > 60) { el.hidden = true; return; }
    const by = {};
    o.rows.forEach((r) => { by[r.params[k1] + '|' + r.params[k2]] = r; });
    const n = o.rows.filter((r) => r.rank != null).length;
    const col = RANK_COLS.find((c) => c.key === o.by);
    el.hidden = false;
    el.innerHTML = '<p class="bt-opt-heat-h">' + esc(labelOf(k1)) + ' (hàng) × ' + esc(labelOf(k2)) + ' (cột) · ' + esc(bt.RANK_KEYS[o.by].label) + ', màu theo thứ hạng: xanh đậm = tốt nhất, đỏ đậm = kém nhất</p>' +
      '<div class="table-scroll"><table class="bt-opt-grid"><thead><tr><th></th>' + v2.map((v) => '<th>' + fmtV(v) + '</th>').join('') + '</tr></thead><tbody>' +
      v1.map((a) => '<tr><th>' + fmtV(a) + '</th>' + v2.map(function (b) {
        const r = by[a + '|' + b];
        if (!r || r.rank == null) return '<td class="na">—</td>';
        const q = n > 1 ? 1 - (r.rank - 1) / (n - 1) : 1; // 1 = tốt nhất
        const tone = q >= 0.5 ? 'var(--up)' : 'var(--down)';
        const pct = Math.round(Math.abs(q - 0.5) * 2 * 55 + 8);
        return '<td style="background: color-mix(in srgb, ' + tone + ' ' + pct + '%, transparent)" title="' + esc(labelOf(k1) + ' ' + fmtV(a) + ', ' + labelOf(k2) + ' ' + fmtV(b)) + '">' + col.fmt(r.metrics) + '</td>';
      }).join('') + '</tr>').join('') + '</tbody></table></div>';
  }

  // ---------- Hiển thị ----------

  function render(s, bars, res, hold, index, warnings) {
    $('bt-result').hidden = false;
    $('bt-title').textContent = s.symbol + ' · ' + bt.STRATEGIES[s.strategy].name +
      (s.derivative && s.direction !== 'long' ? ' · ' + bt.DIRECTION_LABELS[s.direction] : '');
    $('bt-price-unit').textContent = MK ? 'Giá: USD' : s.derivative ? 'Giá: điểm' : 'Giá: nghìn đồng';
    $('bt-qty-head').textContent = MK ? 'Số lượng' : s.derivative ? 'SL HĐ' : 'SL CP';
    state.dec = MK ? s.decimals : null;
    $('bt-range').textContent = VST.fmtDate(bars[0].time) + ' – ' + VST.fmtDate(bars[bars.length - 1].time) +
      ' · ' + bars.length + (state.intraday ? ' nến ' + s.resolution + ' phút' : ' phiên');

    const warn = $('bt-data-warn');
    warn.hidden = !warnings.length;
    // Các chuỗi cảnh báo do code tạo ra; phần lấy từ lỗi đã qua messageOf (chuỗi cố định).
    warn.innerHTML = warnings.map((w) => '<p>' + w + '</p>').join('');

    const mo = { periodsPerYear: PPY };
    const mS = bt.metrics(res.equity, res.trades, mo);
    const mH = bt.metrics(hold.equity, null, mo);
    const mI = index && index.length > 1 ? bt.metrics(index, null, mo) : null;
    const dash = '<span class="dim">—</span>';
    const cols = BENCH ? [mS, mH, mI] : [mS, mH];
    const tail = BENCH ? '<td class="num">' + dash + '</td>' : '';
    const row = function (label, fn) {
      return '<tr><td>' + label + '</td>' + cols.map((m) => '<td class="num">' + (m ? fn(m) : dash) + '</td>').join('') + '</tr>';
    };
    const pctCell = (v) => (v == null ? dash : signedPct(v));
    $('bt-metrics').innerHTML =
      '<thead><tr><th>Chỉ số</th><th class="num">Chiến lược</th><th class="num">Mua và giữ</th>' + (BENCH ? '<th class="num">' + esc(BENCH) + '</th>' : '') + '</tr></thead><tbody>' +
      row(MK ? 'Giá trị cuối kỳ (USD)' : 'Giá trị cuối kỳ (đ)', (m) => (m.finalValue == null ? dash : fmtMoney(m.finalValue))) +
      row('Tổng lợi nhuận', (m) => pctCell(m.totalReturn)) +
      row('Lợi nhuận năm hóa (CAGR)', (m) => pctCell(m.cagr)) +
      row('Sụt giảm tối đa', (m) => (m.maxDrawdown == null ? dash : '<span class="down">−' + VST.fmtPct(m.maxDrawdown * 100) + '%</span>')) +
      row('Sharpe', (m) => (m.sharpe == null ? dash : fmtNum(m.sharpe, 2))) +
      '<tr><td>Số giao dịch đã đóng</td><td class="num">' + mS.trades + '</td><td class="num">' + dash + '</td>' + tail + '</tr>' +
      '<tr><td>Tỷ lệ thắng</td><td class="num">' + (mS.winRate == null ? dash : VST.fmtPct(mS.winRate * 100) + '%') +
        '</td><td class="num">' + dash + '</td>' + tail + '</tr>' +
      '<tr><td>Profit factor</td><td class="num">' + (mS.profitFactor == null ? dash : mS.profitFactor === Infinity ? '∞' : fmtNum(mS.profitFactor, 2)) +
        '</td><td class="num">' + dash + '</td>' + tail + '</tr>' +
      (function () {
        const carry = res.trades.reduce((a, t) => a + (t.carry || 0), 0);
        return carry > 0 ? '<tr><td title="Lãi vay khi dùng đòn bẩy hoặc bán khống, đã trừ vào kết quả">Chi phí vay đã trừ</td><td class="num">' + fmtMoney(carry) +
          '</td><td class="num">' + dash + '</td>' + tail + '</tr>' : '';
      })() +
      '</tbody>';

    renderTrades(res.trades);
    renderMonthly(bt.monthlyReturns(res.equity));
    state.last = { trades: res.trades, symbol: s.symbol, strategy: s.strategy, intraday: state.intraday };
    $('bt-export').disabled = !res.trades.length;

    if (MK) {
      const lg = document.querySelector('.bt-legend .sw-index');
      if (lg && lg.parentNode) lg.parentNode.hidden = !BENCH || !index;
    }
    if (!window.LightweightCharts) {
      showNotice('Không tải được thư viện biểu đồ. Kiểm tra kết nối Internet rồi tải lại trang.');
    } else {
      if (!charts) charts = new VST.BacktestChartView({ candles: $('bt-candles'), equity: $('bt-equity') }, { decimals: state.dec });
      else if (charts.setDecimals) charts.setDecimals(state.dec);
      charts.setData({ bars: bars, trades: res.trades, strategy: res.equity, hold: hold.equity, index: index });
    }
    if (window.innerWidth < 1000) $('bt-result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderTrades(trades) {
    const closed = trades.filter((t) => !t.open).length;
    $('bt-trade-count').textContent = closed + ' đã đóng' + (closed < trades.length ? ', 1 đang nắm giữ' : '');
    if (!trades.length) {
      $('bt-trades').innerHTML = '<tr><td colspan="10" class="dim center">Không có giao dịch nào trong khoảng thời gian này.</td></tr>';
      return;
    }
    $('bt-trades').innerHTML = trades.map(function (t, i) {
      const cls = t.pnl > 0 ? 'up' : t.pnl < 0 ? 'down' : 'ref';
      return '<tr' + (t.open ? ' class="bt-open"' : '') + '>' +
        '<td class="dim">' + (i + 1) + '</td>' +
        '<td>' + when(t.entryTime) + (t.side === 'short' ? ' <small class="down">Short</small>' : '') + '</td>' +
        '<td class="num">' + VST.fmtPrice(t.entryPrice, state.dec) + '</td>' +
        '<td>' + (t.open ? '<span class="dim">Chưa đóng</span>' : when(t.exitTime)) + '</td>' +
        '<td class="num">' + VST.fmtPrice(t.exitPrice, state.dec) + (t.open ? '<span class="dim">*</span>' : '') + '</td>' +
        '<td class="num">' + (MK ? M.fmtQty(t.shares) : t.shares.toLocaleString('vi-VN')) + '</td>' +
        '<td class="num ' + cls + '">' + (t.pnl > 0 ? '+' : '') + fmtMoney(t.pnl) + '</td>' +
        '<td class="num ' + cls + '">' + signedPct(t.pnlPct, true) + '</td>' +
        '<td class="num">' + t.sessions + '</td>' +
        '<td>' + (t.side === 'short' && t.reason === 'signal' ? 'Tín hiệu mua' : REASON[t.reason]) + '</td>' +
        '</tr>';
    }).join('') + (trades.some((t) => t.open)
      ? '<tr><td colspan="10" class="dim small">* Vị thế đang mở: tạm tính theo giá đóng cửa phiên cuối, chưa trừ phí và thuế bán.</td></tr>'
      : '');
  }

  // Bảng lợi nhuận theo tháng của đường vốn chiến lược (năm mới nhất lên đầu, như TradingView).
  function renderMonthly(years) {
    const el = $('bt-monthly');
    if (!years.length) { el.innerHTML = '<tbody><tr><td class="dim center">Chưa đủ dữ liệu.</td></tr></tbody>'; return; }
    const cell = (v) => (v == null ? '<td class="num dim">—</td>'
      : '<td class="num ' + (v > 0 ? 'up' : v < 0 ? 'down' : 'ref') + '">' + signedPct(v, true) + '</td>');
    el.innerHTML = '<thead><tr><th>Năm</th>' +
      ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12'].map((m) => '<th class="num">' + m + '</th>').join('') +
      '<th class="num">Cả năm</th></tr></thead><tbody>' +
      years.slice().reverse().map((y) => '<tr><td>' + y.year + '</td>' + y.months.map(cell).join('') +
        cell(y.total).replace('<td class="num', '<td class="num bt-m-total')).join('') + '</tbody>';
  }

  // Tải danh sách giao dịch đang hiện về máy (CSV mở được bằng Excel / Google Sheets).
  function exportTrades() {
    const L = state.last;
    if (!L || !L.trades.length) { showNotice('Chưa có giao dịch nào để xuất.'); return; }
    const header = ['#', 'Chiều', 'Ngày mở', 'Giá mở', 'Ngày đóng', 'Giá đóng', 'Số lượng', MK ? 'Lãi/lỗ (USD)' : 'Lãi/lỗ (đ)', 'Lãi/lỗ (%)', 'Số phiên', 'Lý do đóng'];
    const rows = L.trades.map((t, i) => [
      i + 1, t.side === 'short' ? 'Bán khống' : 'Mua', when(t.entryTime), round(t.entryPrice, 4),
      t.open ? 'Chưa đóng' : when(t.exitTime), round(t.exitPrice, MK ? 8 : 4), t.shares, MK ? round(t.pnl, 2) : Math.round(t.pnl),
      t.pnlPct == null ? '' : round(t.pnlPct * 100, 2), t.sessions,
      t.open ? REASON.open : t.side === 'short' && t.reason === 'signal' ? 'Tín hiệu mua' : REASON[t.reason],
    ]);
    const blob = new Blob([bt.toCsv(header, rows)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'backtest_' + L.symbol + '_' + L.strategy + '_' + new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---------- Tiện ích ----------

  // Ngày (kèm giờ VN nếu kết quả đang hiển thị chạy trên nến phút).
  function when(t) {
    if (!state.intraday) return VST.fmtDate(t);
    const d = new Date((t + VN_OFFSET) * 1000);
    return VST.fmtDate(t) + ' ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  }

  function signedPct(v, plain) {
    if (v == null || isNaN(v)) return '—';
    const s = (v > 0 ? '+' : v < 0 ? '−' : '') + VST.fmtPct(Math.abs(v) * 100) + '%';
    if (plain) return s;
    return '<span class="' + (v > 0 ? 'up' : v < 0 ? 'down' : 'ref') + '">' + s + '</span>';
  }
  function fmtMoney(v) { return MK ? v.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.round(v).toLocaleString('vi-VN'); }
  function fmtNum(v, d) { return v.toLocaleString('vi-VN', { maximumFractionDigits: d == null ? 2 : d, minimumFractionDigits: d || 0 }); }
  function round(v, d) { const k = Math.pow(10, d); return Math.round(v * k) / k; }

  // "YYYY-MM-DD" (giờ VN) ↔ Unix giây.
  function parseDate(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str || '');
    if (!m) return null;
    return Date.UTC(+m[1], +m[2] - 1, +m[3]) / 1000 - VN_OFFSET;
  }
  function isoDate(t) { return new Date((t + VN_OFFSET) * 1000).toISOString().slice(0, 10); }

  function messageOf(err) {
    if (err && (err.name === 'DataError' || err.name === 'BacktestError')) return err.message;
    return 'Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.';
  }

  function showNotice(msg) {
    $('notice-text').textContent = msg;
    $('notice').hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function hideNotice() { $('notice').hidden = true; }

  // ---------- Lưu thiết lập (chỉ trên trình duyệt này) ----------

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  }

  function savePrefs(s) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        symbol: s.symbol, capital: s.capital, period: state.period,
        from: $('bt-from').value, to: $('bt-to').value,
        strategy: s.strategy, params: state.params,
        sl: s.sl || '', tp: s.tp || '', costs: s.costsPct, direction: $('bt-direction').value, rankBy: rankState.by,
      }));
    } catch (e) { /* bỏ qua: chế độ ẩn danh hoặc bị chặn lưu trữ */ }
  }
});
