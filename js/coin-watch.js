// Báo coin vừa đạt công thức tự viết (VST.coinWatch), chạy ở khung ứng dụng (js/shell-picks.js gọi) khi web đang mở; coin giao dịch cả ngày nên không theo giờ phiên.
//   Khoảng 10 phút một lượt: 100 coin lớn nhất (CoinGecko, bỏ stablecoin, token gói), nến ngày Binance tải đủ một lần rồi chỉ tải thêm 3 ngày cuối; ngày đang chạy ước tính
//   khối lượng cả ngày (VST.cryptoScan.fullDay). "Vừa đạt" = lúc này đạt mà ngày hôm trước chưa đạt, cùng cách tính với nút Đo công thức này (js/scan-formula.js).
//   Mỗi coin báo một lần mỗi ngày (ngày của coin đổi lúc 7:00 sáng giờ Việt Nam). Chỉ nêu tên coin, không nêu mức giá. Công thức đặt ở ô Công thức tự viết của tab Lọc coin.
//   fresh(code, bars, at) → [mã]; diff(list, st, hm) → { st, text }; merge(old, add) → nến ghép. Hàm thuần.
//   state() → { on, code, day, at, err, seen: { mã: 'HH:MM' }, now: [mã], n, of } trong localStorage KEY; set(code, on); due(now); scan() → câu báo.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {}, KEY = 'vst.crypto.fmwatch.v1', DAY = 86400, GAP = 590000, CAP = 20;
  const dayOf = function (now) { return new Date(now).toISOString().slice(0, 10); }; // ngày UTC, như nến Binance
  const hmOf = function (now) { return new Date(now + 7 * 3600000).toISOString().slice(11, 16); };

  function fresh(code, bars, at) {
    const f = VST.formula.compile(code, 'scan'), t0 = Math.floor(at / 1000 / DAY) * DAY;
    return Object.keys(bars).filter(function (s) {
      const b = VST.cryptoScan.fullDay(bars[s], at), i = b.length - 1; if (i < 1 || b[i].time < t0) return false; // cặp đã ngừng giao dịch
      const p = f.run(b, { index: null }).pass; return !!p[i] && !p[i - 1];
    });
  }
  function diff(list, st, hm) {
    const seen = Object.assign({}, st.seen), n = Object.keys(seen).length, add = list.filter(function (s) { return !seen[s]; }), take = add.slice(0, Math.max(0, CAP - n));
    take.forEach(function (s) { seen[s] = hm; });
    return { st: Object.assign({}, st, { seen: seen, now: list }), text: take.length ? 'Coin vừa đạt công thức của bạn lúc ' + hm + ': ' + take.join(', ') + (n + add.length > CAP ? ' (đã đủ ' + CAP + ' coin hôm nay nên thôi báo thêm, công thức nên chặt hơn)' : '') + '. Còn có thể mất trước khi ngày của coin chốt lúc 7:00 sáng.' : '' };
  }
  function merge(old, add) {
    if (!add || !add.length) return old; const t = add[0].time; return old.filter(function (b) { return b.time < t; }).concat(add);
  }

  function read() { let o = null; try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* bỏ qua */ } return o && typeof o === 'object' ? o : {}; }
  function save(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch (e) { return false; } }
  function state() {
    const o = read(), day = dayOf(Date.now()), same = o.day === day && o.seen && typeof o.seen === 'object';
    return { on: !!o.on && typeof o.code === 'string' && !!o.code, code: typeof o.code === 'string' ? o.code : '', day: day, at: +o.at || 0, err: o.err || '', seen: same ? o.seen : {}, now: same && Array.isArray(o.now) ? o.now : [], n: o.n || 0, of: o.of || 0 };
  }
  // Đổi công thức thì bắt đầu lại từ đầu; bật lại cùng công thức trong ngày thì giữ những coin đã báo.
  function set(code, on) { const o = state(); return save(on ? (o.code === code ? Object.assign(o, { on: true, at: 0, err: '' }) : { on: true, code: code, at: 0 }) : Object.assign(o, { on: false })); }
  function due(now) { const o = state(); return o.on && now - o.at >= GAP; }

  const hold = {}; let src = null, world = null; // hold: mã → { bars, day }
  async function load(sym, pair) {
    const day = dayOf(Date.now()), h = hold[sym], B = world.binance; B.bySymbol[sym] = { symbol: sym, pair: pair };
    const got = await B.getHistory(sym, { resolution: 'D', days: h ? 3 : 420 }), gap = h && got.length && h.bars.length && got[0].time > h.bars[h.bars.length - 1].time + DAY;
    hold[sym] = { day: day, bars: gap ? await B.getHistory(sym, { resolution: 'D', days: 420 }) : h ? merge(h.bars, got) : got }; // máy ngủ nhiều ngày: tải lại đủ
    return hold[sym].bars;
  }
  async function scan() {
    const code = state().code, C = VST.crypto; save(Object.assign(state(), { at: Date.now() })); // ghi trước: cửa sổ khác không quét trùng
    try {
      src = src || new VST.CryptoSource(); world = world || new VST.WorldSource([]);
      const list = (await src.markets(false)).rows.map(function (r) { return { s: String(r.symbol).toUpperCase(), pair: C.binancePair(r.symbol) }; }).filter(function (x) { return x.pair; }), bars = {};
      let next = 0; const work = async function () { while (next < list.length) { const x = list[next++]; try { bars[x.s] = await load(x.s, x.pair); } catch (e) { /* Binance không có cặp này */ } } };
      await Promise.all([work(), work(), work(), work()]);
      const n = Object.keys(bars).length; if (n < 10) throw new Error('Chưa tải được giá coin từ Binance.');
      const now = Date.now(), cur = state(); if (!cur.on || cur.code !== code) return ''; // đã tắt hoặc đổi công thức trong lúc tải
      const d = diff(fresh(code, bars, now), cur, hmOf(now)); save(Object.assign(d.st, { at: now, err: '', n: n, of: list.length })); return d.text;
    } catch (e) { const o = state(); if (o.code === code) save(Object.assign(o, { err: (e && e.message) || 'Lỗi tải giá.' })); throw e; }
  }

  VST.coinWatch = { fresh: fresh, diff: diff, merge: merge, state: state, set: set, due: due, scan: scan, KEY: KEY, CAP: CAP };
})(typeof window !== 'undefined' ? window : globalThis);
