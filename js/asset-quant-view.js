// Khung Quant dùng chung cho trang Forex & Vàng và trang Coin (VST.AssetQuantView). Lớp CSS tiền tố `aqv-`.
// Chọn chiến lược (52 chiến lược chung của VST.backtest, bỏ loại không hợp), hướng, khoảng, phí, đòn bẩy, cắt lỗ / chốt lời,
// chọn tài sản → tải nến ngày (opts.load) → chạy VST.assetQuant.runMany → bảng tín hiệu hiện tại + kết quả kiểm định.
// Bấm một dòng: giao dịch gần nhất + xếp hạng mọi chiến lược trên tài sản đó (nút "Dùng" áp chiến lược).
// opts: { kind: 'forex' | 'coin', storeKey, hasVolume, max, groups(): [{ id, name, items: [{ symbol, label }] }],
//         defaults: [mã], load(symbol, days) → Promise<bars>, kindOf(symbol), openChart(symbol), note }
(function () {
  'use strict';
  const VST = (window.VST = window.VST || {});

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pct(v, dp) {
    if (v == null || !isFinite(v)) return '—';
    const t = (v * 100).toFixed(dp == null ? 1 : dp).replace('.', ',');
    return (v > 0 ? '+' : '') + t + '%';
  }
  function sign(v) { return v > 0 ? 'up' : v < 0 ? 'down' : 'ref'; }
  function pctHtml(v, dp) { return '<span class="' + sign(v) + '">' + pct(v, dp) + '</span>'; }
  function num(v, dp) { return v == null || !isFinite(v) ? '—' : v.toFixed(dp).replace('.', ','); }
  function day(t) {
    const d = new Date(t * 1000);
    const p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + String(d.getUTCFullYear()).slice(2);
  }
  function price(v) {
    if (v == null || !isFinite(v)) return '—';
    const a = Math.abs(v);
    const dp = a >= 1000 ? 2 : a >= 10 ? 3 : a >= 1 ? 4 : a >= 0.01 ? 5 : 8;
    const s = v.toFixed(dp).split('.');
    return s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (s[1] ? ',' + s[1] : '');
  }
  const CHART_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 19h16M6 15l4-5 3 3 5-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  VST.CHART_ICON = CHART_ICON;

  const SORT_COLS = [
    ['label', 'Mã', 'aqv-left'], ['state', 'Tín hiệu', 'aqv-left'], ['ret', 'Lợi nhuận', ''], ['edge', 'So với mua và giữ', 'aqv-opt'],
    ['dd', 'Sụt giảm tối đa', 'aqv-opt'], ['sharpe', 'Sharpe', 'aqv-opt2'], ['win', 'Tỷ lệ thắng', 'aqv-opt2'], ['trades', 'Số lệnh', 'aqv-opt2'],
  ];

  class AssetQuantView {
    constructor(root, opts) {
      this.root = root;
      this.o = opts;
      this.aq = VST.assetQuant;
      this.ids = this.aq.strategies(!!opts.hasVolume);
      this.max = opts.max || 12;
      this.cache = {};   // symbol → { at, days, bars }
      this.rows = null;
      this.sort = { key: 'ret', dir: -1 };
      this.open = null;  // mã đang mở chi tiết
      this.busy = false;
      this.cfg = this._load();
      this.group = null;
      this._build();
    }

    _load() {
      let raw = {};
      try { raw = JSON.parse(localStorage.getItem(this.o.storeKey) || '{}') || {}; } catch (e) { /* bỏ qua */ }
      const cfg = this.aq.normalize(raw, this.o.kind === 'coin' ? 'coin' : 'forex');
      if (this.ids.indexOf(cfg.strategy) < 0) { cfg.strategy = 'maCross'; cfg.params = this.aq.cleanParams('maCross', {}); }
      if (!cfg.symbols || !cfg.symbols.length) cfg.symbols = (this.o.defaults || []).slice(0, this.max);
      cfg.symbols = cfg.symbols.slice(0, this.max);
      return cfg;
    }
    _save() {
      try { localStorage.setItem(this.o.storeKey, JSON.stringify(this.cfg)); } catch (e) { /* đầy: bỏ qua */ }
    }

    _build() {
      const aq = this.aq, B = VST.backtest;
      this.root.innerHTML =
        '<form class="aqv-form" novalidate>' +
          '<label class="aqv-field aqv-wide"><span>Chiến lược</span><select class="input aqv-st">' + aq.selectOptions(this.ids, esc) + '</select></label>' +
          '<label class="aqv-field"><span>Hướng</span><select class="input aqv-dir">' + B.DIRECTIONS.map(function (d) {
            return '<option value="' + d + '">' + esc({ long: 'Chỉ mua', short: 'Chỉ bán khống', both: 'Mua và bán (đảo vị thế)' }[d]) + '</option>';
          }).join('') + '</select></label>' +
          '<label class="aqv-field"><span>Khoảng kiểm định</span><select class="input aqv-period">' + aq.PERIODS.map(function (p) {
            return '<option value="' + p.id + '">' + p.label + '</option>';
          }).join('') + '</select></label>' +
          '<label class="aqv-field"><span>Phí mỗi chiều (%)</span><input class="input aqv-fee" type="number" inputmode="decimal" min="0" max="5" step="0.005"></label>' +
          '<label class="aqv-field"><span>Đòn bẩy</span><select class="input aqv-lev">' + aq.LEVERAGES.map(function (l) {
            return '<option value="' + l + '">' + (l === 1 ? 'Không (1:1)' : '1:' + l) + '</option>';
          }).join('') + '</select></label>' +
          '<label class="aqv-field"><span>Cắt lỗ (%)</span><input class="input aqv-sl" type="number" inputmode="decimal" min="0" max="90" step="0.5" placeholder="Không"></label>' +
          '<label class="aqv-field"><span>Chốt lời (%)</span><input class="input aqv-tp" type="number" inputmode="decimal" min="0" max="1000" step="0.5" placeholder="Không"></label>' +
          '<div class="aqv-params aqv-wide"></div>' +
          '<p class="aqv-desc aqv-wide dim"></p>' +
        '</form>' +
        '<div class="aqv-pick">' +
          '<div class="aqv-pick-head"><span class="aqv-sub">Chọn tài sản <b class="aqv-count"></b></span>' +
            '<div class="seg aqv-groups" role="group" aria-label="Nhóm tài sản"></div>' +
            '<button type="button" class="btn btn-sm aqv-clear">Bỏ chọn hết</button></div>' +
          '<div class="aqv-chips" role="group" aria-label="Tài sản kiểm định"></div>' +
        '</div>' +
        '<div class="aqv-run-row"><button type="button" class="btn btn-primary aqv-run">Chạy kiểm định</button>' +
          '<p class="aqv-msg state-msg" role="status" aria-live="polite"></p></div>' +
        '<div class="aqv-out" hidden>' +
          '<p class="aqv-sum"></p>' +
          '<div class="aqv-table-wrap"><table class="aqv-table"><thead><tr>' +
            SORT_COLS.map(function (c) { return '<th data-sort="' + c[0] + '" class="' + c[2] + '" tabindex="0" role="button">' + c[1] + '</th>'; }).join('') +
            '<th class="aqv-go-col"><span class="sr-only">Đồ thị</span></th></tr></thead><tbody></tbody></table></div>' +
          '<div class="aqv-detail" hidden></div>' +
        '</div>' +
        '<p class="aqv-note dim">' + esc(this.o.note || '') + '</p>';
      this.$ = function (sel) { return this.root.querySelector(sel); };
      this._fillForm();
      this._renderGroups();
      this._renderChips();
      this._bind();
    }

    _fillForm() {
      const c = this.cfg;
      this.$('.aqv-st').value = c.strategy;
      this.$('.aqv-dir').value = c.direction;
      this.$('.aqv-period').value = c.period;
      this.$('.aqv-fee').value = String(+c.feePct.toFixed(4));
      this.$('.aqv-lev').value = String(c.leverage);
      this.$('.aqv-sl').value = c.stopPct ? String(c.stopPct) : '';
      this.$('.aqv-tp').value = c.takePct ? String(c.takePct) : '';
      this._renderParams();
    }

    _renderParams() {
      const st = VST.backtest.STRATEGIES[this.cfg.strategy];
      const p = this.cfg.params;
      this.$('.aqv-params').innerHTML = st.params.map(function (d) {
        const input = d.options
          ? '<select class="input" data-param="' + d.key + '">' + d.options.map(function (o) {
            return '<option value="' + esc(o[0]) + '"' + (o[0] === p[d.key] ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
          }).join('') + '</select>'
          : '<input class="input" type="number" inputmode="decimal" data-param="' + d.key + '" value="' + esc(p[d.key]) + '"' +
            (d.min != null ? ' min="' + d.min + '"' : '') + (d.max != null ? ' max="' + d.max + '"' : '') + (d.step != null ? ' step="' + d.step + '"' : '') + '>';
        return '<label class="aqv-field aqv-param"><span>' + esc(d.label) + '</span>' + input + '</label>';
      }).join('');
      this.$('.aqv-desc').textContent = st.desc || '';
    }

    _readForm() {
      const B = VST.backtest;
      const raw = {
        strategy: this.$('.aqv-st').value, direction: this.$('.aqv-dir').value, period: this.$('.aqv-period').value,
        feePct: this.$('.aqv-fee').value.replace(',', '.'), leverage: this.$('.aqv-lev').value,
        stopPct: this.$('.aqv-sl').value.replace(',', '.'), takePct: this.$('.aqv-tp').value.replace(',', '.'),
        params: {}, symbols: this.cfg.symbols,
      };
      this.root.querySelectorAll('[data-param]').forEach(function (el) {
        const d = B.STRATEGIES[raw.strategy].params.filter(function (x) { return x.key === el.dataset.param; })[0];
        raw.params[el.dataset.param] = d && d.options ? el.value : el.value.replace(',', '.');
      });
      const cfg = this.aq.normalize(raw, this.o.kind === 'coin' ? 'coin' : 'forex');
      if (this.ids.indexOf(cfg.strategy) < 0) cfg.strategy = this.cfg.strategy;
      cfg.symbols = this.cfg.symbols;
      return cfg;
    }

    _groups() { return (this.o.groups && this.o.groups()) || []; }

    _renderGroups() {
      const gs = this._groups();
      if (!this.group || !gs.some((g) => g.id === this.group)) this.group = gs.length ? gs[0].id : null;
      const box = this.$('.aqv-groups');
      box.innerHTML = gs.map((g) => '<button type="button" data-g="' + esc(g.id) + '" class="' + (g.id === this.group ? 'active' : '') +
        '" aria-pressed="' + (g.id === this.group) + '">' + esc(g.name) + '</button>').join('');
      box.hidden = gs.length < 2;
    }

    _labelOf(sym) {
      let out = this.o.labelOf ? this.o.labelOf(sym) : sym;
      this._groups().some(function (g) {
        return g.items.some(function (it) { if (it.symbol === sym) { out = it.label || sym; return true; } return false; });
      });
      return out;
    }

    _renderChips() {
      const g = this._groups().filter((x) => x.id === this.group)[0];
      const sel = this.cfg.symbols;
      const items = (g ? g.items : []).slice();
      // Mã đã chọn nằm ngoài nhóm đang xem vẫn hiện ở đầu để bỏ chọn được.
      const extra = sel.filter((s) => !items.some((it) => it.symbol === s)).map((s) => ({ symbol: s, label: this._labelOf(s) }));
      const list = extra.concat(items);
      this.$('.aqv-chips').innerHTML = list.length ? list.map(function (it) {
        const on = sel.indexOf(it.symbol) >= 0;
        return '<button type="button" class="aqv-chip' + (on ? ' on' : '') + '" data-sym="' + esc(it.symbol) + '" aria-pressed="' + on + '">' + esc(it.label || it.symbol) + '</button>';
      }).join('') : '<span class="dim">' + esc(g && g.empty ? g.empty : 'Chưa có tài sản trong nhóm này.') + '</span>';
      this.$('.aqv-count').textContent = '(' + sel.length + '/' + this.max + ')';
    }

    // Đặt danh sách mã từ ngoài (vd. kết quả lọc coin), tối đa max.
    setSymbols(list) {
      this.cfg.symbols = (list || []).filter(function (s, i, a) { return s && a.indexOf(s) === i; }).slice(0, this.max);
      this._save();
      this._renderChips();
    }
    refreshGroups() { this._renderGroups(); this._renderChips(); }

    _bind() {
      const self = this;
      this.$('.aqv-st').addEventListener('change', function () {
        self.cfg.strategy = this.value;
        self.cfg.params = self.aq.cleanParams(this.value, {});
        self._renderParams();
        self._save();
      });
      this.$('.aqv-form').addEventListener('change', function (e) {
        if (e.target.classList.contains('aqv-st')) return;
        self.cfg = self._readForm();
        self._save();
      });
      this.$('.aqv-form').addEventListener('submit', function (e) { e.preventDefault(); self.run(); });
      this.$('.aqv-groups').addEventListener('click', function (e) {
        const b = e.target.closest('button[data-g]');
        if (!b) return;
        self.group = b.dataset.g;
        self._renderGroups();
        self._renderChips();
      });
      this.$('.aqv-chips').addEventListener('click', function (e) {
        const b = e.target.closest('button[data-sym]');
        if (!b) return;
        const s = b.dataset.sym, i = self.cfg.symbols.indexOf(s);
        if (i >= 0) self.cfg.symbols.splice(i, 1);
        else if (self.cfg.symbols.length < self.max) self.cfg.symbols.push(s);
        else { self._msg('Chọn tối đa ' + self.max + ' tài sản một lần.', 'is-error'); return; }
        self._save();
        self._renderChips();
      });
      this.$('.aqv-clear').addEventListener('click', function () { self.setSymbols([]); });
      this.$('.aqv-run').addEventListener('click', function () { self.run(); });
      const head = this.$('.aqv-table thead');
      const sortBy = function (th) {
        const k = th.dataset.sort;
        if (self.sort.key === k) self.sort.dir = -self.sort.dir;
        else self.sort = { key: k, dir: k === 'label' || k === 'state' ? 1 : -1 };
        self._renderTable();
      };
      head.addEventListener('click', function (e) { const th = e.target.closest('th[data-sort]'); if (th) sortBy(th); });
      head.addEventListener('keydown', function (e) {
        const th = e.target.closest('th[data-sort]');
        if (th && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sortBy(th); }
      });
      const body = this.$('.aqv-table tbody');
      body.addEventListener('click', function (e) {
        const go = e.target.closest('button[data-chart]');
        if (go) { self.o.openChart(go.dataset.chart); return; }
        const tr = e.target.closest('tr[data-sym]');
        if (tr) self._toggleDetail(tr.dataset.sym);
      });
      body.addEventListener('keydown', function (e) {
        const tr = e.target.closest('tr[data-sym]');
        if (tr && e.key === 'Enter' && !e.target.closest('button')) self._toggleDetail(tr.dataset.sym);
      });
      this.$('.aqv-detail').addEventListener('click', function (e) {
        const rk = e.target.closest('button[data-rank]');
        if (rk) { self._rank(rk.dataset.rank); return; }
        const use = e.target.closest('button[data-use]');
        if (use) {
          self.cfg.strategy = use.dataset.use;
          self.cfg.params = self.aq.cleanParams(use.dataset.use, {});
          self._fillForm();
          self._save();
          self.run();
          return;
        }
        const go = e.target.closest('button[data-chart]');
        if (go) self.o.openChart(go.dataset.chart);
      });
    }

    _msg(text, cls) {
      const el = this.$('.aqv-msg');
      el.className = 'aqv-msg state-msg' + (cls ? ' ' + cls : '');
      el.textContent = text || '';
    }

    _days() {
      const p = this.aq.PERIODS.filter((x) => x.id === this.cfg.period)[0] || this.aq.PERIODS[1];
      return p.days + 320; // thêm phiên làm nóng chỉ báo (MA200…)
    }

    async _bars(sym, days) {
      const c = this.cache[sym];
      if (c && c.days >= days && Date.now() - c.at < 30 * 60000) return c.bars;
      const bars = await this.o.load(sym, days);
      this.cache[sym] = { at: Date.now(), days: days, bars: bars };
      return bars;
    }

    async run() {
      if (this.busy) return;
      this.cfg = this._readForm();
      this._save();
      const syms = this.cfg.symbols.slice();
      if (!syms.length) { this._msg('Hãy chọn ít nhất 1 tài sản.', 'is-error'); return; }
      const B = VST.backtest, st = B.STRATEGIES[this.cfg.strategy];
      const bad = st.validate && st.validate(this.cfg.params);
      if (bad) { this._msg(bad, 'is-error'); return; }
      this.busy = true;
      const btn = this.$('.aqv-run');
      btn.disabled = true;
      const days = this._days();
      const items = new Array(syms.length);
      let done = 0, next = 0;
      this._msg('Đang tải giá 0/' + syms.length + '…', 'is-loading');
      const self = this;
      const worker = async function () {
        while (next < syms.length) {
          const k = next++;
          const sym = syms[k];
          const it = { symbol: sym, label: self._labelOf(sym), kind: self.o.kindOf(sym) };
          try { it.bars = await self._bars(sym, days); } catch (e) { it.error = (e && e.message) || 'Không tải được dữ liệu.'; }
          items[k] = it;
          done++;
          self._msg('Đang tải giá ' + done + '/' + syms.length + '…', 'is-loading');
        }
      };
      try {
        await Promise.all([worker(), worker(), worker(), worker()].slice(0, Math.min(4, syms.length)));
        this._msg('Đang chạy kiểm định…', 'is-loading');
        await new Promise(function (r) { setTimeout(r, 0); });
        this.runOpts = this.aq.toRunOpts(this.cfg);
        this.rows = this.aq.runMany(items, this.runOpts);
        this.open = null;
        this._msg('');
        this._renderTable();
      } catch (e) {
        this._msg((e && e.message) || 'Lỗi khi chạy kiểm định.', 'is-error');
      } finally {
        this.busy = false;
        btn.disabled = false;
      }
    }

    _stateCell(r) {
      if (!r.state) return '<span class="dim">—</span>';
      const s = r.state;
      return '<span class="aqv-sig aqv-sig-' + s.tone + '">' + esc(s.label) + '</span>' +
        (s.since ? '<span class="aqv-since dim">từ ' + day(s.since) + (s.pnl != null ? ', ' + pct(s.pnl) : '') + '</span>' : '');
    }

    _renderTable() {
      const out = this.$('.aqv-out');
      if (!this.rows) { out.hidden = true; return; }
      out.hidden = false;
      const aq = this.aq;
      this.root.querySelectorAll('.aqv-table th[data-sort]').forEach((th) => {
        const on = th.dataset.sort === this.sort.key;
        th.classList.toggle('aqv-sorted', on);
        th.classList.toggle('asc', on && this.sort.dir === 1);
        th.classList.toggle('desc', on && this.sort.dir !== 1);
        th.setAttribute('aria-sort', on ? (this.sort.dir === 1 ? 'ascending' : 'descending') : 'none');
      });
      let list;
      if (this.sort.key === 'state') {
        const order = { buy: 0, sell: 1, long: 2, short: 3, flat: 4 };
        const d = this.sort.dir;
        list = this.rows.slice().sort(function (a, b) {
          const x = a.state ? order[a.state.tone] : 9, y = b.state ? order[b.state.tone] : 9;
          return d * (x - y) || String(a.label).localeCompare(String(b.label));
        });
      } else list = aq.sortRows(this.rows, this.sort.key, this.sort.dir);
      const st = VST.backtest.STRATEGIES[this.cfg.strategy];
      const sm = aq.summary(this.rows);
      const per = (aq.PERIODS.filter((x) => x.id === this.cfg.period)[0] || {}).label || '';
      const sigs = [];
      if (sm.buy) sigs.push(sm.buy + ' tín hiệu mua');
      if (sm.sell) sigs.push(sm.sell + ' tín hiệu bán');
      this.$('.aqv-sum').innerHTML = '<b>' + esc(st.no + '. ' + st.name) + '</b> · ' + esc(per) + ': ' +
        sm.profit + '/' + sm.ok + ' tài sản có lãi, ' + sm.beat + ' thắng mua và giữ' +
        (sm.avg != null ? ', lợi nhuận trung bình ' + pctHtml(sm.avg) : '') +
        (sigs.length ? '. Phiên tới: ' + esc(sigs.join(', ')) : '. Phiên tới chưa có lệnh mới') + '.';
      this.$('.aqv-table tbody').innerHTML = list.map((r) => {
        const m = r.res && r.res.metrics;
        const chart = '<td class="aqv-go-col"><button type="button" class="go-chart" data-chart="' + esc(r.symbol) + '" aria-label="Mở Đồ thị kỹ thuật ' +
          esc(r.label) + '" title="Mở Đồ thị kỹ thuật">' + CHART_ICON + '</button></td>';
        if (!m) {
          return '<tr data-sym="' + esc(r.symbol) + '" tabindex="0" class="aqv-err"><td class="aqv-left"><b>' + esc(r.label) + '</b></td>' +
            '<td class="aqv-left dim" colspan="7">' + esc(r.error || 'Không chạy được.') + '</td>' + chart + '</tr>';
        }
        const edge = m.totalReturn != null && r.res.hold != null ? m.totalReturn - r.res.hold : null;
        return '<tr data-sym="' + esc(r.symbol) + '" tabindex="0" class="' + (r.symbol === this.open ? 'aqv-open' : '') + '">' +
          '<td class="aqv-left"><b>' + esc(r.label) + '</b><span class="aqv-px dim">' + price(r.res.price) + '</span></td>' +
          '<td class="aqv-left">' + this._stateCell(r) + '</td>' +
          '<td class="aqv-num">' + pctHtml(m.totalReturn) + '</td>' +
          '<td class="aqv-num aqv-opt">' + pctHtml(edge) + '<span class="aqv-hold dim">giữ ' + pct(r.res.hold) + '</span></td>' +
          '<td class="aqv-num aqv-opt down">' + (m.maxDrawdown != null ? '−' + (m.maxDrawdown * 100).toFixed(1).replace('.', ',') + '%' : '—') + '</td>' +
          '<td class="aqv-num aqv-opt2">' + num(m.sharpe, 2) + '</td>' +
          '<td class="aqv-num aqv-opt2">' + (m.winRate != null ? Math.round(m.winRate * 100) + '%' : '—') + '</td>' +
          '<td class="aqv-num aqv-opt2">' + m.trades + (r.res.open ? '<span class="dim"> +1</span>' : '') + '</td>' + chart + '</tr>';
      }).join('');
      this._renderDetail();
    }

    _toggleDetail(sym) {
      this.open = this.open === sym ? null : sym;
      this.rankRows = null;
      this._renderTable();
      if (this.open) {
        const d = this.$('.aqv-detail');
        if (d.scrollIntoView) d.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }

    _renderDetail() {
      const box = this.$('.aqv-detail');
      const r = this.open && this.rows && this.rows.filter((x) => x.symbol === this.open)[0];
      if (!r) { box.hidden = true; box.innerHTML = ''; return; }
      box.hidden = false;
      const n = this.ids.length;
      let html = '<div class="aqv-dt-head"><h3 class="aqv-sub">' + esc(r.label) + '</h3>' +
        '<button type="button" class="btn btn-sm" data-chart="' + esc(r.symbol) + '">Đồ thị kỹ thuật</button>' +
        '<button type="button" class="btn btn-sm" data-rank="' + esc(r.symbol) + '">Xếp hạng cả ' + n + ' chiến lược</button></div>';
      if (r.res) {
        const tr = r.res.trades.slice(-8).reverse();
        html += tr.length ? '<div class="aqv-table-wrap"><table class="aqv-table aqv-trades"><thead><tr><th class="aqv-left">Chiều</th><th class="aqv-left">Vào</th>' +
          '<th class="aqv-left">Ra</th><th class="aqv-num">Lãi/lỗ</th></tr></thead><tbody>' + tr.map(function (t) {
          return '<tr><td class="aqv-left"><span class="aqv-sig aqv-sig-' + (t.side === 'short' ? 'short' : 'long') + '">' + (t.side === 'short' ? 'Bán khống' : 'Mua') + '</span></td>' +
            '<td class="aqv-left">' + day(t.entryTime) + ' · ' + price(t.entryPrice) + '</td>' +
            '<td class="aqv-left">' + (t.open ? '<span class="dim">Đang mở (' + price(t.exitPrice) + ')</span>' : day(t.exitTime) + ' · ' + price(t.exitPrice)) + '</td>' +
            '<td class="aqv-num">' + pctHtml(t.pnlPct) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="dim">Chưa có giao dịch nào trong khoảng này.</p>';
      } else html += '<p class="dim">' + esc(r.error) + '</p>';
      if (this.rankRows && this.rankRows.sym === r.symbol) {
        const B = VST.backtest;
        html += this.rankRows.error ? '<p class="state-msg is-error">' + esc(this.rankRows.error) + '</p>'
          : '<h4 class="aqv-sub">Xếp hạng theo lợi nhuận (cùng hướng, phí, khoảng)</h4><div class="aqv-table-wrap"><table class="aqv-table aqv-rank"><thead><tr>' +
            '<th class="aqv-num">#</th><th class="aqv-left">Chiến lược</th><th class="aqv-num">Lợi nhuận</th><th class="aqv-num aqv-opt">Sụt giảm</th>' +
            '<th class="aqv-num aqv-opt2">Sharpe</th><th class="aqv-num aqv-opt2">Lệnh</th><th></th></tr></thead><tbody>' +
            this.rankRows.rows.slice(0, 15).map(function (x) {
              const m = x.metrics;
              return '<tr><td class="aqv-num dim">' + (x.rank || '—') + '</td><td class="aqv-left">' + esc(B.STRATEGIES[x.id].no + '. ' + x.name) +
                (x.error ? ' <span class="dim">(' + esc(x.error) + ')</span>' : '') + '</td>' +
                '<td class="aqv-num">' + (m ? pctHtml(m.totalReturn) : '—') + '</td>' +
                '<td class="aqv-num aqv-opt">' + (m && m.maxDrawdown != null ? '−' + (m.maxDrawdown * 100).toFixed(1).replace('.', ',') + '%' : '—') + '</td>' +
                '<td class="aqv-num aqv-opt2">' + (m ? num(m.sharpe, 2) : '—') + '</td><td class="aqv-num aqv-opt2">' + (m ? m.trades : '—') + '</td>' +
                '<td><button type="button" class="btn btn-sm" data-use="' + x.id + '">Dùng</button></td></tr>';
            }).join('') + '</tbody></table></div><p class="aqv-note dim">Xếp hạng dùng tham số mặc định của từng chiến lược. Kết quả quá khứ không bảo đảm lặp lại.</p>';
      }
      box.innerHTML = html;
    }

    async _rank(sym) {
      const c = this.cache[sym];
      if (!c) return;
      this.rankRows = { sym: sym, rows: [] };
      const btn = this.root.querySelector('button[data-rank]');
      if (btn) { btn.disabled = true; btn.textContent = 'Đang xếp hạng…'; }
      await new Promise(function (r) { setTimeout(r, 30); });
      try {
        this.rankRows.rows = this.aq.rankAll(c.bars, Object.assign({}, this.runOpts || this.aq.toRunOpts(this.cfg), {
          kind: this.o.kindOf(sym), hasVolume: !!this.o.hasVolume, by: 'totalReturn',
        }));
      } catch (e) {
        this.rankRows.error = (e && e.message) || 'Lỗi khi xếp hạng.';
      }
      this._renderDetail();
    }
  }

  VST.AssetQuantView = AssetQuantView;
})();
