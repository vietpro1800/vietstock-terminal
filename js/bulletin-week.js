// Bản tin tuần tự động — hàm thuần (không DOM, không mạng), chạy được trong Node. Câu chữ theo quy tắc cố định như js/bulletin.js, thiếu số liệu thì bỏ mục.
//
// collect(s) gom số liệu một tuần giao dịch (thứ Hai → thứ Sáu) từ các kho đã có, s = {
//   indices: [{ name, bars }] (nến ngày cũ → mới, VN-Index đứng đầu), store: { dates, syms: { MÃ: { ex, c } } } (kho giá đóng cửa của thẻ Mã trên đường MA),
//   shares: { MÃ: số CP }, info: VST.universe.info, daily: [{ date, ex: { hose: { value } … } }] (GTGD khớp lệnh từng phiên),
//   foreign: [{ date, net, buy, sell }] (đồng), liquid: [mã thanh khoản cao], live: true nếu phiên cuối chưa đóng cửa, offset: 0 tuần gần nhất, 1 tuần trước đó }
// → d (dùng cho build và VST.bulletinImage). build(d) → { title, headline, blocks, week: true } cùng dạng VST.bulletin.build, dùng chung VST.bulletin.toText.
// Tỷ trọng tham khảo ở mục Chiến lược = số điều kiện đạt / số điều kiện có số liệu (5 điều kiện, xem plan).
window.VST = window.VST || {};

(function () {
  const nf = (v, d) => v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pc = (r, d) => (Math.abs(r) * 100 < 0.5 * Math.pow(10, -(d == null ? 2 : d)) ? '' : r > 0 ? '+' : '−') + nf(Math.abs(r) * 100, d == null ? 2 : d) + '%';
  const sg = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d);
  const dm = (k) => k.slice(8, 10) + '/' + k.slice(5, 7);
  const join = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' và ' + a[a.length - 1]);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const ty = (v) => nf(Math.abs(v) / 1e9, Math.abs(v) < 1e10 ? 1 : 0) + ' tỷ đồng';
  const key = (t) => new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10);
  const EX = ['hose', 'hnx', 'upcom'];

  // Ngày thứ Hai của tuần chứa ngày k ('YYYY-MM-DD').
  function monday(k) {
    const d = new Date(k + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
    return d.toISOString().slice(0, 10);
  }

  function collect(s) {
    const ix = s.indices && s.indices[0];
    if (!ix || !ix.bars || ix.bars.length < 30) return null;
    const dates = ix.bars.map((b) => key(b.time));
    const weeks = [];
    dates.forEach((d) => { const m = monday(d); if (weeks[weeks.length - 1] !== m) weeks.push(m); });
    const off = Math.max(0, Math.min(s.offset || 0, weeks.length - 3));
    const wk = weeks[weeks.length - 1 - off], pw = weeks[weeks.length - 2 - off];
    const cur = dates.filter((d) => monday(d) === wk), before = dates.filter((d) => monday(d) === pw);
    const to = cur[cur.length - 1], base = before[before.length - 1];
    const live = !!s.live && !off;
    // Tuần đã xong: có phiên ở tuần sau, hoặc phiên cuối là thứ Sáu đã đóng cửa.
    const done = off > 0 || (!live && new Date(to + 'T00:00:00Z').getUTCDay() === 5);
    const indices = s.indices.map(function (x) {
      const b = (x.bars || []).filter((q) => key(q.time) <= to), w = b.filter((q) => key(q.time) > base), p = b[b.length - w.length - 1];
      if (!w.length || !p || key(b[b.length - 1].time) !== to) return null;
      const c = w[w.length - 1].close;
      return { name: x.name, price: c, chg: c - p.close, pct: c / p.close - 1, high: Math.max.apply(null, w.map((q) => q.high)), low: Math.min.apply(null, w.map((q) => q.low)), open: w[0].open };
    }).filter(Boolean);
    if (!indices.length || indices[0].name !== ix.name) return null;
    const bars = ix.bars.filter((b) => key(b.time) <= to);
    const last = bars.slice(-cur.length - 1);
    const d = { week: true, date: to, from: cur[0], live: live, done: done, sessions: cur.length, prevSessions: before.length, indices: indices, bars: bars,
      ups: last.slice(1).filter((b, i) => b.close > last[i].close).length };

    // Thanh khoản bình quân phiên (bỏ phiên đang diễn ra).
    const val = {};
    (s.daily || []).forEach((r) => { const v = EX.reduce((a, e) => a + (r.ex && r.ex[e] ? +r.ex[e].value || 0 : 0), 0); if (v > 0) val[r.date] = v; });
    const mean = (l) => { const a = l.map((k) => val[k]).filter((v) => v > 0); return a.length >= Math.max(1, Math.ceil(l.length * 0.6)) ? a.reduce((p, q) => p + q, 0) / a.length : null; };
    const va = mean(live ? cur.slice(0, -1) : cur);
    if (va) d.value = { today: va, prev: mean(before), avg20: null, week: true };

    // Độ rộng, ngành, tác động, mã tăng / giảm theo % cả tuần.
    const X = VST.exchanges || null;
    const st = X ? X.fillStore(s.store) : s.store; // ngày nghỉ chuyển sàn của mã HNX giữ giá phiên 23/12
    const e = st && st.dates ? st.dates.indexOf(to) : -1, a = st && st.dates ? st.dates.indexOf(base) : -1;
    if (e > a && a >= 0) {
      const br = { hose: null, hnx: null, upcom: null }, sec = {}, imp = [];
      EX.forEach((x) => { br[x] = { up: 0, down: 0, flat: 0, ceil: 0, floor: 0 }; });
      const ch = {};
      let cp = 0;
      Object.keys(st.syms).forEach(function (m) {
        const o = st.syms[m], q = o.c[e], p = o.c[a];
        const ex = X ? X.of(m, o.ex, to) : o.ex;
        if (!(q > 0) || !(p > 0) || !br[ex]) return;
        const r = q / p - 1, sh = s.shares ? +s.shares[m] || 0 : 0;
        ch[m] = r;
        br[ex][r > 0.0005 ? 'up' : r < -0.0005 ? 'down' : 'flat']++;
        const n = s.info && s.info[m] && s.info[m].sector;
        if (n && sh) { const g = sec[n] || (sec[n] = { sector: n, w: 0, s: 0, n: 0 }); g.w += p * sh; g.s += p * sh * r; g.n++; }
        if (ex === 'hose' && sh) { cp += p * sh; imp.push({ symbol: m, points: (q - p) * sh }); }
      });
      d.breadth = br;
      d.sectors = Object.keys(sec).map((k) => ({ sector: k, pct: sec[k].s / sec[k].w * 100, value: sec[k].w }));
      if (cp > 0 && imp.length >= 100) {
        const b0 = indices[0].price - indices[0].chg;
        imp.forEach((x) => { x.points = x.points / cp * b0; });
        imp.sort((x, y) => y.points - x.points);
        d.impact = { up: imp.filter((x) => x.points > 0).slice(0, 5), down: imp.filter((x) => x.points < 0).slice(-5).reverse() };
      }
      const lq = (s.liquid || []).filter((m) => ch[m] != null).map((m) => ({ symbol: m, pct: ch[m] })).sort((x, y) => y.pct - x.pct);
      if (lq.length >= 50) d.movers = { up: lq.filter((x) => x.pct >= 0.03).slice(0, 5), down: lq.filter((x) => x.pct <= -0.03).slice(-5).reverse() };
      d.ma50 = share(st, e); d.ma50Prev = share(st, a);
    }
    // Khối ngoại cộng cả tuần; tuần trước chỉ so khi đủ phiên.
    const f = {};
    (s.foreign || []).forEach((r) => { if (r.net != null) f[r.date] = r; });
    const fc = cur.map((k) => f[k]).filter(Boolean), fp = before.map((k) => f[k]).filter(Boolean);
    if (fc.length && fc.length >= cur.length - 1) {
      const sum = (l, k) => l.reduce((x, r) => x + (r[k] || 0), 0);
      d.foreign = { net: sum(fc, 'net'), buy: sum(fc, 'buy'), sell: sum(fc, 'sell'), n: fc.length, sells: fc.filter((r) => r.net < 0).length, prev: fp.length === before.length ? sum(fp, 'net') : null };
    }
    return d;
  }

  // % mã có giá đóng cửa trên MA50 tại phiên i của kho giá.
  function share(st, i) {
    if (i < 49) return null;
    let on = 0, n = 0;
    Object.keys(st.syms).forEach(function (m) {
      const c = st.syms[m].c;
      let s = 0;
      for (let k = i - 49; k <= i; k++) { if (!(c[k] > 0)) return; s += c[k]; }
      n++;
      if (c[i] > s / 50) on++;
    });
    return n >= 100 ? on / n * 100 : null;
  }

  const total = (b) => EX.reduce((t, k) => { ['up', 'down', 'flat'].forEach((f) => { t[f] += b[k] ? b[k][f] : 0; }); return t; }, { up: 0, down: 0, flat: 0 });

  function indexBlock(d) {
    const v = d.indices[0], M = VST.bulletin.move;
    let s = (d.done ? 'Kết thúc tuần ' + dm(d.from) + ' đến ' + dm(d.date) : 'Từ đầu tuần đến ' + (d.live ? 'phiên đang diễn ra ' : 'hết phiên ') + dm(d.date)) + ', ' + v.name + ' ' + M(v.pct / 2) +
      ' ' + nf(Math.abs(v.chg), 2) + ' điểm (' + pc(v.pct) + ') so với cuối tuần trước, ' + (d.live ? 'hiện ở ' : 'đóng cửa tại ') + nf(v.price, 2) + ' điểm.';
    if (d.sessions > 1) s += ' Tuần có ' + d.ups + ' phiên tăng trên ' + d.sessions + ' phiên, chỉ số dao động từ ' + nf(v.low, 2) + ' đến ' + nf(v.high, 2) + ' điểm.';
    const pos = v.high > v.low ? (v.price - v.low) / (v.high - v.low) : 0.5, amp = (v.high - v.low) / v.low;
    if (d.sessions >= 3 && amp >= 0.015) {
      if (pos >= 0.8) s += ' Mức hiện tại gần đỉnh tuần, bên mua giữ thế chủ động đến cuối.';
      else if (pos <= 0.2) s += ' Mức hiện tại gần đáy tuần, áp lực bán vẫn còn đến cuối.';
      else if (v.low < v.open * 0.99 && v.price >= v.open) s += ' Lực cầu vùng thấp kéo chỉ số hồi lại sau nhịp giảm trong tuần.';
      else if (v.high > v.open * 1.01 && v.price <= v.open) s += ' Chỉ số không giữ được mức cao trong tuần do lực chốt lời.';
    }
    const r = d.indices.slice(1);
    if (r.length) s += ' ' + join(r.map((x) => x.name + ' ' + pc(x.pct))) + '.';
    return s;
  }
  function flowBlock(d) {
    const o = [], v = d.value;
    if (v) {
      let s = 'Giá trị khớp lệnh bình quân đạt ' + ty(v.today) + ' mỗi phiên';
      if (v.prev > 0) { const k = v.today / v.prev - 1; s += Math.abs(k) < 0.02 ? ', tương đương tuần trước' : ', ' + (k > 0 ? 'tăng ' : 'giảm ') + nf(Math.abs(k) * 100, 0) + '% so với tuần trước'; }
      o.push(s + '.');
    }
    if (d.breadth) {
      const t = total(d.breadth);
      if (t.up + t.down) {
        o.push('Tính cả tuần có ' + nf(t.up, 0) + ' mã tăng và ' + nf(t.down, 0) + ' mã giảm trên toàn thị trường' + (t.up > t.down * 1.5 ? ', sắc xanh lan tỏa' : t.down > t.up * 1.5 ? ', sắc đỏ chiếm ưu thế' : ', thị trường phân hóa') + '.');
        if (d.indices[0].pct > 0.003 && t.down > t.up * 1.2) o.push('Chỉ số tăng nhưng phần đông cổ phiếu giảm, đà tăng tập trung ở nhóm vốn hóa lớn.');
        else if (d.indices[0].pct < -0.003 && t.up > t.down * 1.2) o.push('Chỉ số giảm nhưng phần đông cổ phiếu vẫn tăng, áp lực nằm ở nhóm vốn hóa lớn.');
      }
    }
    if (d.ma50 != null) o.push(nf(d.ma50, 0) + '% số mã nằm trên MA50' + (d.ma50Prev != null ? ', cuối tuần trước là ' + nf(d.ma50Prev, 0) + '%' : '') + '.');
    return o.join(' ');
  }
  function sectorBlock(d) {
    const l = d.sectors || [], tot = l.reduce((a, x) => a + x.value, 0);
    const big = l.filter((x) => x.value >= tot * 0.004).sort((a, b) => b.pct - a.pct);
    const o = [];
    if (big.length >= 5) {
      const f = (x) => x.sector + ' (' + pc(x.pct / 100, 1) + ')';
      const up = big.filter((x) => x.pct > 0.1).slice(0, 3), dn = big.filter((x) => x.pct < -0.1).slice(-3).reverse();
      if (up.length) o.push('Các ngành dẫn đầu tuần là ' + join(up.map(f)) + '.');
      if (dn.length) o.push((dn.length > 1 ? 'Các ngành' : 'Ngành') + ' yếu nhất là ' + join(dn.map(f)) + '.');
    }
    if (d.impact) {
      const f = (a) => join(a.slice(0, 3).map((x) => x.symbol + ' (' + sg(x.points, 1) + ')'));
      if (d.impact.up.length) o.push('Đóng góp nhiều điểm nhất cho VN-Index có ' + f(d.impact.up) + ' điểm' + (d.impact.down.length ? ', lấy đi nhiều nhất là ' + f(d.impact.down) + ' điểm' : '') + '.');
    }
    if (d.movers) {
      const f = (a) => join(a.slice(0, 4).map((x) => x.symbol + ' (' + pc(x.pct, 1) + ')'));
      if (d.movers.up.length) o.push('Cổ phiếu thanh khoản cao tăng mạnh nhất: ' + f(d.movers.up) + '.');
      if (d.movers.down.length) o.push('Giảm mạnh nhất: ' + f(d.movers.down) + '.');
    }
    return o.join(' ');
  }
  function foreignBlock(d) {
    const f = d.foreign;
    if (!f) return '';
    const w = (v) => (v > 0 ? 'mua ròng ' : 'bán ròng ') + ty(v);
    let s = 'Khối ngoại ' + (Math.abs(f.net) < 2e10 ? 'giao dịch cân bằng trong tuần' : w(f.net) + ' trong tuần') + (d.live ? ' (tạm tính)' : '');
    if (f.n > 1) s += ', với ' + (f.net < 0 ? f.sells + ' phiên bán ròng' : (f.n - f.sells) + ' phiên mua ròng') + ' trên ' + f.n + ' phiên';
    if (f.prev != null) s += '; tuần trước ' + w(f.prev);
    return s + '.';
  }
  function techBlock(d, t) {
    if (!t) return '';
    const on = [], un = [];
    [['MA20', t.ma20], ['MA50', t.ma50], ['MA200', t.ma200]].forEach((x) => { if (x[1]) (t.price > x[1] ? on : un).push(x[0]); });
    let s = 'VN-Index ' + (!un.length ? 'nằm trên cả ' + join(on) : !on.length ? 'nằm dưới cả ' + join(un) : 'nằm trên ' + join(on) + ' nhưng dưới ' + join(un)) + '.';
    if (t.rsi != null) s += ' RSI 14 ở ' + nf(t.rsi, 0) + (t.rsi >= 70 ? ', vùng quá mua, dễ có nhịp rung lắc' : t.rsi <= 30 ? ', vùng quá bán, dễ có nhịp hồi' : '') + '.';
    const l = [];
    if (t.support) l.push('hỗ trợ gần quanh ' + nf(t.support, 0));
    if (t.resist) l.push('vùng cản gần quanh ' + nf(t.resist, 0));
    return s + (l.length ? ' ' + cap(join(l)) + ' điểm.' : '');
  }
  // 5 điều kiện: trên MA20; MA20 trên MA50; ≥ 50% mã trên MA50; tuần tăng kèm thanh khoản không giảm quá 5% so tuần trước; khối ngoại không bán ròng.
  function plan(d, t) {
    if (!t) return null;
    const v = d.indices[0], c = [];
    if (t.ma20) c.push(t.price > t.ma20);
    if (t.ma20 && t.ma50) c.push(t.ma20 > t.ma50);
    if (d.ma50 != null) c.push(d.ma50 >= 50);
    if (d.value && d.value.prev > 0) c.push(v.pct > 0 && d.value.today >= d.value.prev * 0.95);
    if (d.foreign) c.push(d.foreign.net >= -2e10);
    if (c.length < 3) return null;
    const ok = c.filter(Boolean).length, lo = 20 + Math.round(ok / c.length * 5) * 10;
    return { ok: ok, n: c.length, lo: lo, hi: lo + 10 };
  }
  function planBlock(d, t, p) {
    if (!t || !p) return '';
    const next = d.done ? 'Tuần tới' : 'Các phiên tới', r = p.ok / p.n, o = [];
    const sup = t.support ? nf(t.support, 0) : null, res = t.resist ? nf(t.resist, 0) : null;
    o.push(next + ', kịch bản chính là ' + (r >= 0.8 ? 'xu hướng tăng tiếp diễn, có thể rung lắc' + (res ? ' khi tiến gần ' + res + ' điểm' : ' sau nhịp tăng') : r >= 0.4 ? 'đi ngang tích lũy' + (sup && res ? ' trong vùng ' + sup + ' đến ' + res + ' điểm' : '') : 'áp lực điều chỉnh còn kéo dài' + (sup ? ', kiểm tra vùng ' + sup + ' điểm' : '')) + '.');
    if (res) o.push('Nếu đóng cửa vượt ' + res + ' điểm với thanh khoản cao hơn bình quân tuần này, đà tăng được củng cố.');
    if (sup) o.push('Nếu mất ' + sup + ' điểm, nên hạ tỷ trọng và chờ vùng cân bằng mới.');
    o.push('Tỷ trọng cổ phiếu tham khảo ' + p.lo + '% đến ' + p.hi + '% (đạt ' + p.ok + '/' + p.n + ' điều kiện), ' + (r >= 0.8 ? 'ưu tiên nắm giữ mã khỏe, mua thêm ở nhịp chỉnh, không mua đuổi.' : r >= 0.4 ? 'mua từng phần ở vùng hỗ trợ, bán bớt mã yếu hơn thị trường.' : 'ưu tiên giữ tiền, chỉ mua thăm dò khi chỉ số lấy lại MA20.'));
    const l = (d.sectors || []).slice().sort((a, b) => b.pct - a.pct), tot = l.reduce((a, x) => a + x.value, 0);
    const g = l.filter((x) => x.value >= tot * 0.004 && x.pct > Math.max(0.5, d.indices[0].pct * 100)).slice(0, 3);
    if (g.length) o.push('Nhóm mạnh hơn chỉ số để theo dõi: ' + join(g.map((x) => x.sector)) + '.');
    return o.join(' ');
  }

  function build(d) {
    if (!d || !d.indices || !d.indices[0]) return null;
    const t = VST.bulletin.technical(d.bars), p = plan(d, t), v = d.indices[0];
    const bits = [];
    if (d.breadth) { const b = total(d.breadth); if (b.up + b.down) bits.push(b.up > b.down * 1.5 ? 'sắc xanh lan tỏa' : b.down > b.up * 1.5 ? 'sắc đỏ chiếm ưu thế' : 'thị trường phân hóa'); }
    if (d.value && d.value.prev > 0) { const k = d.value.today / d.value.prev; bits.push(k >= 1.1 ? 'thanh khoản tăng' : k <= 0.9 ? 'thanh khoản giảm' : 'thanh khoản đi ngang'); }
    if (d.foreign && Math.abs(d.foreign.net) >= 2e10) bits.push('khối ngoại ' + (d.foreign.net > 0 ? 'mua ròng' : 'bán ròng'));
    const blocks = [['index', 'Diễn biến tuần', indexBlock(d)], ['breadth', 'Dòng tiền và độ rộng', flowBlock(d)], ['sector', 'Ngành và cổ phiếu', sectorBlock(d)], ['foreign', 'Khối ngoại', foreignBlock(d)],
      ['tech', 'Góc nhìn kỹ thuật', techBlock(d, t)], ['plan', d.done ? 'Chiến lược tuần tới' : 'Chiến lược các phiên tới', planBlock(d, t, p)]].filter((x) => x[2]).map((x) => ({ id: x[0], head: x[1], text: x[2] }));
    return { week: true, date: d.date, live: d.live, done: d.done, title: 'Bản tin tuần ' + dm(d.from) + ' đến ' + dm(d.date) + '/' + d.date.slice(0, 4),
      headline: v.name + ' ' + VST.bulletin.move(v.pct / 2) + ' ' + nf(Math.abs(v.chg), 2) + ' điểm trong tuần' + (bits.length ? ', ' + bits.join(', ') : ''), blocks: blocks, plan: p,
      levels: t ? { support: t.support, resist: t.resist } : null };
  }

  VST.bulletinWeek = { collect: collect, build: build, monday: monday };
})();
