// Khung bông tuyết điểm cơ bản cho một mã (tab Cơ bản ở Đồ thị kỹ thuật, thẻ ở Tổng quan mã).
// Hàm chấm điểm thuần ở js/snowflake.js; mạng chỉ qua VST.FundamentalSource và VST.SnowflakeSource (data.js).
//
// Nguồn:
//  - Mọi tài khoản: bản miễn phí = tỷ số quý gần nhất (ratios.json kho vnstock-js) + P/E, P/B (VNDirect, dự phòng TCBS),
//    trung vị ngành ICB cấp 2 từ VST.universe. Mục chỉ có ở bản FiinPro ghi "Cần tài khoản Pro".
//  - Admin: bộ số liệu FiinPro (snowflake.json trong bucket riêng tư `powerrank`). Chưa có hoặc cũ hơn bộ file FiinPro đã lưu thì
//    tự dựng lại từ chính bộ file đó (VST.snowflakeBuild.ensure, js/snowflake-build.js), không cần mở Xếp hạng cơ bản.
//    P/E, P/B, lợi suất cổ tức tính lại theo giá hiện tại. Mã không có trong file FiinPro thì dùng bản miễn phí kèm ghi chú.
//    Admin không bao giờ thấy chữ "Cần tài khoản Pro": mục thiếu số liệu ghi "Thiếu dữ liệu".
//
// new VST.SnowflakeView(el, { fund, admin, fiin, priceOf(sym) → giá nghìn đồng | null, refreshMs, lazy })
//   setSymbol(sym), setVisible(bool) (lazy: chỉ tải khi đang hiện), refresh(), rerender() (giá mới).
(function () {
  const VST = (window.VST = window.VST || {});

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function dateText(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
  }

  class SnowflakeView {
    constructor(el, opts) {
      this.el = el;
      this.o = Object.assign({ refreshMs: 10 * 60000, lazy: false }, opts || {});
      this.fund = this.o.fund || new VST.FundamentalSource();
      this.admin = !!this.o.admin;
      this.fiin = this.admin ? this.o.fiin || new VST.SnowflakeSource() : null;
      this.symbol = null;
      this.visible = !this.o.lazy;
      this.cache = {}; // mã → { at, data }
      this.token = 0;
    }

    setVisible(v) {
      this.visible = !!v;
      if (this.visible) this.refresh();
    }

    setSymbol(sym) {
      sym = String(sym || '').trim().toUpperCase();
      if (sym === this.symbol) return;
      this.symbol = sym;
      this.token++;
      const c = this.cache[sym];
      if (c) this.render(c.data);
      else this.el.innerHTML = '<div class="skeleton" style="height:220px"></div>';
      if (this.visible) this.refresh();
    }

    refresh(force) {
      const sym = this.symbol;
      if (!sym || !this.visible) return;
      const c = this.cache[sym];
      if (c && !force && Date.now() - c.at < this.o.refreshMs) return;
      const token = ++this.token;
      this.status = (text) => {
        if (token === this.token && !this.cache[sym]) this.el.innerHTML = '<p class="sf-msg">' + esc(text) + '</p>';
      };
      this.load(sym).then((data) => {
        this.cache[sym] = { at: Date.now(), data: data };
        if (token === this.token) this.render(data);
      });
    }

    // Giá vừa đổi: chỉ bản FiinPro cần tính lại P/E, P/B theo giá.
    rerender() {
      const c = this.symbol && this.cache[this.symbol];
      if (!c || !c.data.fiin) return;
      const p = this.o.priceOf ? this.o.priceOf(this.symbol) : null;
      if (p === this.lastPrice) return;
      this.render(c.data);
    }

    async load(sym) {
      const uni = VST.universe && VST.universe.info ? VST.universe.info[sym] : null;
      const c = VST.config || {};
      const other = [].concat(c.globalAssets || [], (c.derivatives && c.derivatives.contracts) || []).some((a) => a && a.symbol === sym) ||
        !!(VST.assets && VST.assets.world(sym));
      if (other || /^VN30F/.test(sym) || /INDEX$|^VN30$|^HNX30$|^VN100$/.test(sym)) return { na: true };
      let fiinData = null;
      if (this.fiin) {
        fiinData = VST.snowflakeBuild
          ? await VST.snowflakeBuild.ensure({ source: this.fiin, onStatus: (t) => this.status && this.status(t) })
          : await this.fiin.get();
      }
      const unpacked = fiinData && VST.snowflake.unpack(fiinData);
      if (unpacked && unpacked.items[sym]) return { fiin: unpacked.items[sym], savedAt: unpacked.savedAt, uni: uni };
      let ratio = null, val = null, all = null;
      const out = await Promise.allSettled([this.fund.getRatios(sym), this.fund.getValuation(sym), this.fund.getAllRatios()]);
      if (out[0].status === 'fulfilled') ratio = out[0].value;
      if (out[1].status === 'fulfilled') val = out[1].value;
      if (out[2].status === 'fulfilled') all = out[2].value;
      if (!ratio && !val) return { empty: true, uni: uni, error: out[0].status === 'rejected' && out[1].status === 'rejected' };
      const peers = [];
      if (uni && all && VST.universe.all) {
        VST.universe.all.forEach(function (s) {
          const i = VST.universe.info[s];
          if (s !== sym && i && i.sector === uni.sector && all[s]) peers.push(all[s]);
        });
      }
      // P/E, P/B các mã cùng ngành (tối đa 60 mã nhiều cổ phiếu nhất) → trung vị ngành cho mục Định giá.
      let peerVals = null;
      if (peers.length >= 3 && this.fund.getValuations) {
        const list = peers.slice().sort((a, b) => (+b.shares || 0) - (+a.shares || 0)).slice(0, 60).map((p) => p.symbol);
        peerVals = await this.fund.getValuations(list).catch(() => null);
      }
      return { free: { symbol: sym, sector: uni ? uni.sector : null, ratio: ratio, val: val, peers: peers, peerVals: peerVals }, uni: uni,
        adminNoFiin: this.admin, fiinSaved: !!unpacked };
    }

    render(d) {
      const sym = this.symbol;
      const SF = VST.snowflake;
      const cfg = Object.assign({}, (VST.config && VST.config.snowflake) || {}, this.admin ? { noPro: true } : {});
      if (d.na || d.empty) { this.drawn = null; this.res = { forSymbol: sym, none: true }; }
      if (d.na) {
        this.el.innerHTML = '<p class="sf-msg">Bông tuyết điểm cơ bản chỉ có cho cổ phiếu, không có cho chỉ số, phái sinh hay tài sản thế giới.</p>';
        return;
      }
      if (d.empty) {
        this.el.innerHTML = '<p class="sf-msg">' + (d.error ? 'Không tải được số liệu cơ bản của mã ' + esc(sym) + '. Kiểm tra mạng rồi thử lại.'
          : 'Chưa có số liệu cơ bản của mã ' + esc(sym) + '.') + '</p>';
        return;
      }
      const price = this.o.priceOf ? this.o.priceOf(sym) : null;
      this.lastPrice = price;
      let res, note, ind, proNote = false;
      if (d.fiin) {
        const m = SF.withPrice(d.fiin, price > 0 ? price : d.fiin.price);
        res = SF.score(m, cfg);
        ind = m.ind;
        note = 'Theo dữ liệu FiinPro' + (m.period ? ' (' + esc(m.period) + ')' : '') + (d.savedAt ? ', lưu ngày ' + dateText(d.savedAt) : '') + '.';
      } else {
        const m = SF.fromFree(Object.assign({}, d.free, { price: price }));
        res = SF.score(m, cfg);
        ind = m.ind;
        const src = d.free.val && d.free.val.source ? 'P/E, P/B ' + esc(d.free.val.source) : 'chưa lấy được P/E, P/B';
        note = 'Bản miễn phí: tỷ số ' + (m.period ? esc(m.period) : 'quý gần nhất') + ', ' + src + '.';
        if (d.adminNoFiin) {
          note += d.fiinSaved ? ' Mã này không có trong file FiinPro đã lưu.'
            : ' Chưa đọc được file FiinPro đã lưu trên máy chủ.';
        } else {
          proNote = res.missingPro > 0;
        }
      }
      this.res = Object.assign({ forSymbol: sym, ind: ind }, res); // báo cáo mã 1 trang dùng lại
      const uni = d.uni;
      // Vẽ lại cùng mã (giá mới, làm mới) thì giữ các trục đang mở.
      const opened = this.drawn === sym ? Array.from(this.el.querySelectorAll('details.sf-axis')).map((x) => x.open) : [];
      this.drawn = sym;
      this.el.innerHTML = '<div class="sf-head"><b>' + esc(sym) + '</b>' + (uni ? '<span>' + esc(uni.sector) + ' · ' + esc(String(uni.exchange || '').toUpperCase()) + '</span>' : '') + '</div>' +
        SF.html(res, { note: note, proNote: proNote });
      this.el.querySelectorAll('details.sf-axis').forEach((x, i) => { if (opened[i]) x.open = true; });
    }
  }

  VST.SnowflakeView = SnowflakeView;
})();
