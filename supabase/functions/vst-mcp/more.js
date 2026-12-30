// Công cụ MCP về chỉ báo kỹ thuật, tâm lý thị trường, dải định giá và vĩ mô (nạp sau data.js; quy ước trả lời như data.js: có nguồn, có ngày, thiếu thì null + `thieu`).
// Phép tính dùng đúng các file js/ của web (chart-studies, fear-greed, pe-bands, macro, macro-vn, commodity, consult) nên ra cùng số với trang.
//   Nến ngày: dchart VNDirect (như web), hỏng thì API finfo. Giá cổ phiếu trong nến là nghìn đồng, trả ra đổi sang đồng.
//   Giá mã Việt Nam trước đoạn VNDirect có (cổ phiếu trước 2013, chỉ số trước 8/2017): full() nối thêm nến VPS đúng cách Đồ thị kỹ thuật làm (js/chart-history.js); chỉ gọi khi được hỏi khoảng đó.
//   Mã ngoài Việt Nam (chi_bao_ky_thuat, doc_nen): Yahoo (Mỹ), Binance rồi Coinbase (coin, vàng PAXG), Frankfurter (Forex, bạc); nến đặt mốc 0 giờ UTC của ngày giao dịch như trang web.
//   Vĩ mô: kho macro_store, vn_macro của web (máy chủ tự làm mới), chỉ đọc qua VST.mcp.host.
// Kiểm thử: node tests/mcp-more.test.js
(function (root) {
  'use strict';
  const VST = root.VST, M = VST.mcp, K = M.kit;
  const rnd = K.rnd, bad = K.bad, vnNow = K.vnNow, addDays = K.addDays, str = K.str, MIN = K.MIN, HOUR = K.HOUR;
  const INDEXES = { VNINDEX: 'VN-Index', VN30: 'VN30', HNX: 'HNX-Index', UPCOM: 'UPCoM-Index' }, FUT = /^VN30F[12][MQ]$/;
  const sec = function (day) { return Date.parse(day + 'T00:00:00Z') / 1000; }, dayOf = function (t) { return K.iso(t * 1000); };
  const inHours = function (now) { const t = vnNow(now); return t.min >= 9 * 60 && t.min < 15 * 60 + 30; };

  // ---------- Nến ngày ----------
  async function json(url, headers, ms) {
    const c = new AbortController(), t = setTimeout(function () { c.abort(); }, ms || 15000);
    try { const r = await fetch(url, { headers: Object.assign({ Accept: 'application/json' }, headers), signal: c.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(t); }
  }
  const dchart = async function (s, from, now) {
    const j = await json('https://dchart-api.vndirect.com.vn/dchart/history?resolution=D&symbol=' + s + '&from=' + sec(from) + '&to=' + Math.floor(now / 1000 + 60), { Accept: '*/*' }); // hỏi application/json là dchart trả lỗi 406
    if (!j || !Array.isArray(j.t) || !j.t.length) throw new Error('không có nến');
    return j.t.map(function (t, i) { return { time: t, open: +j.o[i], high: +j.h[i], low: +j.l[i], close: +j.c[i], volume: +j.v[i] || 0 }; });
  };
  const finfo = async function (s, from) {
    const ix = !!INDEXES[s], rows = await K.get(ix ? 'vnmarket_prices' : 'stock_prices', 'code:' + s + '~date:gte:' + from, '&sort=date:asc&size=8000&fields=code,date,' + (ix ? 'open,high,low,close,nmVolume' : 'adOpen,adHigh,adLow,adClose,nmVolume'), 5 * MIN);
    if (!rows.length) throw new Error('không có nến');
    return rows.map(function (r) { return { time: sec(String(r.date).slice(0, 10)), open: +(ix ? r.open : r.adOpen), high: +(ix ? r.high : r.adHigh), low: +(ix ? r.low : r.adLow), close: +(ix ? r.close : r.adClose), volume: +r.nmVolume || 0 }; });
  };
  // ---------- Nến ngày mã ngoài Việt Nam ----------
  const worldOf = function (s) { return INDEXES[s] || FUT.test(s) || !VST.assets ? null : VST.assets.world(s); };
  const BROWSER = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36' };
  const FEED = {}; // mã → nguồn vừa dùng, để ghi vào câu trả lời
  async function yahoo(w, from, now) {
    const q = '/v8/finance/chart/' + encodeURIComponent(w.yahoo) + '?period1=' + sec(from) + '&period2=' + (Math.floor(now / 1000) + 86400) + '&interval=1d&includePrePost=false'; let j = null, err = null;
    for (const h of ['query1', 'query2']) { try { j = await json('https://' + h + '.finance.yahoo.com' + q, BROWSER); break; } catch (e) { err = e; } }
    const r = j && j.chart && j.chart.result && j.chart.result[0], v = r && r.indicators && r.indicators.quote && r.indicators.quote[0]; if (!v || !r.timestamp) throw err || new Error('không có nến');
    const n4 = function (x) { return x == null ? null : Math.round(x * 1e4) / 1e4; };
    return r.timestamp.map(function (t, i) { const c = n4(v.close[i]), o = n4(v.open[i]) || c; return { time: Math.floor((t + (+r.meta.gmtoffset || 0)) / 86400) * 86400, open: o, high: Math.max(n4(v.high[i]) || c, o, c), low: Math.min(n4(v.low[i]) || c, o, c), close: c, volume: +v.volume[i] || 0 }; }).filter(function (b) { return b.close > 0; });
  }
  async function binance(w, from, now) {
    const out = []; let t = sec(from) * 1000;
    for (let i = 0; i < 6; i++) {
      const l = await json('https://data-api.binance.vision/api/v3/klines?symbol=' + w.pair + '&interval=1d&startTime=' + t + '&endTime=' + now + '&limit=1000'); if (!Array.isArray(l)) throw new Error('dữ liệu lạ');
      l.forEach(function (r) { out.push({ time: Math.floor(r[0] / 1000), open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] || 0 }); });
      if (l.length < 1000) break; t = l[l.length - 1][0] + 1;
    }
    if (!out.length) throw new Error('không có nến'); return out;
  }
  async function coinbase(w, from, now) { // Binance có thể từ chối máy chủ đặt ở Mỹ
    const p = w.pair.replace(/USDT$/, '') + '-USD', end = Math.floor(now / 1000), starts = []; for (let t = Math.max(sec(from), sec('2015-07-20')); t < end && starts.length < 20; t += 300 * 86400) starts.push(t);
    const got = await K.pool(starts, 4, function (t) { return json('https://api.exchange.coinbase.com/products/' + p + '/candles?granularity=86400&start=' + new Date(t * 1000).toISOString() + '&end=' + new Date(Math.min(end, t + 299 * 86400) * 1000).toISOString(), BROWSER); });
    const out = []; got.forEach(function (l) { if (l instanceof Error) throw l; l.forEach(function (r) { out.push({ time: r[0], open: +r[3], high: +r[2], low: +r[1], close: +r[4], volume: +r[5] || 0 }); }); });
    if (!out.length) throw new Error('không có nến'); return out;
  }
  async function reference(w, from) {
    const A = VST.assets, l = w.src === 'ref' ? A.refSeries(await json('https://api.frankfurter.dev/v2/rates?base=USD&quotes=' + w.quote + '&from=' + from), w.quote) : A.ecbSeries(await json('https://api.frankfurter.dev/v1/' + from + '..?base=' + w.base + '&symbols=' + w.quote), w.quote);
    if (!l.length) throw new Error('không có nến'); return A.closesToBars(l);
  }
  async function worldBars(w, from, now) {
    if (w.src === 'us') { FEED[w.symbol] = 'Yahoo Finance, chậm khoảng 15 phút, đã điều chỉnh chia tách'; return yahoo(w, from, now); }
    if (w.src === 'binance') {
      try { const l = await binance(w, from, now); FEED[w.symbol] = 'Binance ' + w.pair; return l; } catch (e) { const l = await coinbase(w, from, now); FEED[w.symbol] = 'Coinbase ' + w.pair.replace(/USDT$/, '') + '-USD (Binance không trả lời), giá lệch nhẹ so với đồ thị trên web'; return l; }
    }
    if (w.src === 'ecb' || w.src === 'ref') { FEED[w.symbol] = 'Frankfurter, tỷ giá tham chiếu mỗi ngày một giá nên nến không có bóng và khối lượng'; return reference(w, from); }
    if (K.src && (w.src === 'fred' || w.src === 'sjc')) { FEED[w.symbol] = w.src === 'sjc' ? 'Giá vàng miếng SJC niêm yết tại TP.HCM (kho công khai trên GitHub), giá đóng cửa là giá tiệm mua vào' : 'FRED, giá giao ngay mỗi ngày một giá, chậm vài ngày'; try { return await K.src.world.getHistoryRange(w.symbol, sec(from), Math.floor(now / 1000) + 3600); } catch (e) { throw bad(w.name + ': lần này chưa đọc được nến từ nguồn (' + (w.src === 'sjc' ? 'kho giá SJC trên GitHub' : 'FRED') + '), thử lại sau.'); } }
    throw bad(w.name + ' chưa đọc được nến từ máy chủ. Đang đọc được: cổ phiếu và chỉ số Việt Nam, chứng khoán Mỹ, coin, vàng thế giới (XAUUSD), vàng miếng SJC (XAUSJC), Forex, bạc, dầu.');
  }
  // Mã của mọi thị trường theo cách Đồ thị kỹ thuật hiểu: mã Việt Nam trước, rồi "GOLD", "BTC", "AAPL", "EUR/USD"…
  function anyCode(v) {
    const s = String(v == null ? '' : v).trim().toUpperCase(), plain = s.replace(/[\s\-]/g, ''), a = { VNI: 'VNINDEX', HNXINDEX: 'HNX', UPCOMINDEX: 'UPCOM' }[plain] || plain, info = (VST.universe && VST.universe.info) || {};
    if (INDEXES[a] || FUT.test(a) || info[a]) return a;
    const c = VST.assets ? VST.assets.canonical(s, function (x) { return !!info[x]; }) : a;
    return worldOf(c) ? c : code(v);
  }
  const usDay = function (now) { return new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); };
  // Nến cuối của mã ngoài Việt Nam còn đang chạy: coin, vàng theo ngày UTC; Mỹ tới 16 giờ 15 New York; tỷ giá tham chiếu thì luôn đã chốt.
  const unitOf = function (w) { return w.src === 'sjc' ? 'giá: triệu đồng một lượng (tiệm mua vào)' : w.type === 'fx' ? 'giá: ' + w.symbol.slice(3) + ' cho 1 ' + w.symbol.slice(0, 3) : w.src === 'us' && /index/i.test(w.kind || '') ? 'giá: điểm' : 'giá: USD'; };
  function worldLive(w, day, now) {
    if (w.src === 'binance') return day === K.iso(now);
    if (w.src !== 'us') return false;
    const p = new Date(now).toLocaleTimeString('en-GB', { timeZone: 'America/New_York' }).split(':');
    return day === usDay(now) && +p[0] * 60 + +p[1] < 16 * 60 + 15;
  }

  // Nến ngày cũ → mới từ ngày `from`; bỏ dòng hỏng, trùng ngày. Hỏi hai nguồn đều hỏng thì ném lỗi.
  function bars(s, from, now) {
    const w = worldOf(s);
    if (w) return K.memo('bars|' + s + '|' + from, 2 * MIN, async function () { const at = {}; (await worldBars(w, from, now)).forEach(function (b) { if (b.close > 0 && b.low > 0) at[b.time] = b; }); return Object.keys(at).map(Number).sort(function (x, y) { return x - y; }).map(function (t) { return at[t]; }); });
    return K.memo('bars|' + s + '|' + from, inHours(now) ? MIN : 10 * MIN, async function () {
      let l; try { l = await dchart(s, from, now); } catch (e) { if (FUT.test(s)) throw e; l = await finfo(s, from); }
      const at = {}; l.forEach(function (b) { if (b.close > 0 && b.high > 0 && b.low > 0 && b.open > 0) at[dayOf(b.time)] = b; });
      const out = Object.keys(at).sort().map(function (d) { return at[d]; });
      return VST.exchanges ? VST.exchanges.cleanBars(s, out) : out;
    });
  }
  function code(v) {
    const s = String(v == null ? '' : v).trim().toUpperCase().replace(/[\s\-]/g, ''), a = { VNI: 'VNINDEX', HNXINDEX: 'HNX', UPCOMINDEX: 'UPCOM' }[s] || s;
    if (INDEXES[a] || FUT.test(a)) return a;
    return K.symbol(v);
  }
  // Phiên cuối chưa chốt thì bỏ (dùng cho phép tính chỉ đúng khi đã đóng cửa).
  const closed = function (l, now) { const t = vnNow(now), n = l.length; return n && dayOf(l[n - 1].time) === t.date && t.min < 15 * 60 + 15 ? l.slice(0, -1) : l; };
  const running = function (l, now) { return l.length !== closed(l, now).length; };
  function empty(s) { return bad('Nguồn không có nến ngày của mã ' + s + '. Kiểm tra lại mã.'); }
  const need = function (p, s) { return p.then(function (l) { if (!l.length) throw empty(s); return l; }, function (e) { throw e && e.user ? e : empty(s); }); };

  // ---------- Nến từ ngày lên sàn (mã Việt Nam) ----------
  const DEEP_NAME = 'bảng giá VPS (nguồn không chính thức)';
  // Cả chuỗi nến ngày: VNDirect, nối thêm nến cũ của VPS bằng đúng phép nối của Đồ thị kỹ thuật (VST.ChartHistory.splice). need: ngày sớm nhất cần có, VNDirect đủ rồi thì không gọi VPS.
  // → { bars, n: số nến nối thêm, first: ngày đầu VNDirect có, ratio, estAt, asked: đã hỏi VPS, why: lý do không nối, err: VPS không trả lời }
  async function full(s, now, need) {
    const base = await bars(s, '2000-01-01', now); if (!base.length) throw empty(s);
    const out = { bars: base, n: 0, first: dayOf(base[0].time) };
    if (worldOf(s) || FUT.test(s) || (need && need >= out.first)) return out;
    let old = null; out.asked = true;
    try { old = await K.memo('deep|' + s, 12 * HOUR, async function () { const h = K.src.hist, l = (await h._deepBars(s)) || (await h._deepBars(s)); if (!l) throw new Error('VPS không trả lời'); return l; }); } catch (e) { out.err = true; return out; }
    const g = VST.ChartHistory.splice(base, old, { stock: !INDEXES[s] });
    return g.n ? { bars: g.bars, n: g.n, first: out.first, ratio: g.ratio, estAt: g.estAt || [] } : Object.assign(out, { why: old.length ? g.why : 'không có mã' });
  }
  // Ghi rõ phần giá cũ trong đoạn đang trả từ mốc t (giây): nguồn, tỷ lệ nối, chỗ ước tính. Đoạn chỉ có giá VNDirect thì undefined.
  function oldPart(f, t) {
    if (!f || !f.n || dayOf(t) >= f.first) return undefined;
    const est = f.estAt.filter(function (x) { return x > t; }).map(dayOf);
    return { truoc_ngay: f.first, nguon: DEEP_NAME, cach_noi: f.ratio === 1 ? 'giá hai nguồn trùng nhau ở các phiên chung, giữ nguyên' : 'nhân ' + rnd(f.ratio, 4) + ' để khớp giá VNDirect ở các phiên chung', uoc_tinh: est.length ? 'nguồn cũ bỏ sót đợt chia tách ngày ' + est.join(', ') + ', web tự điều chỉnh: giá trước ngày cuối trong số đó là ước tính, sai số cỡ vài phần trăm mỗi đợt' : 'không có đợt chia tách nào phải ước tính' };
  }
  // Không lấy được phần giá trước f.first dù được hỏi: câu ghi vào `thieu`. null: nối được, hoặc mã lên sàn sau khi VNDirect bắt đầu có số.
  function noOld(f) {
    if (!f || f.n || !f.asked) return null;
    if (f.err) return 'Giá trước ' + f.first + ': lần này nguồn giá cũ (VPS) không trả lời, thử lại sau';
    if (f.why && f.why !== 'không cũ hơn' && f.why !== 'không có mã') return 'Giá trước ' + f.first + ': nguồn cũ có số nhưng không khớp để nối (' + f.why + ') nên không dùng, đồ thị trên web cũng dừng ở đây';
    return f.first <= '2013-01-10' || (f.first >= '2017-08-20' && f.first <= '2017-08-31') ? 'Giá trước ' + f.first + ': không nguồn nào đang dùng có số' : null;
  }

  // ---------- 4. Chỉ báo kỹ thuật ----------
  const BASIC = ['sma(20)', 'sma(50)', 'sma(200)', 'rsi', 'macd', 'boll', 'dmi', 'supertrend', 'atr', 'mfi', 'stoch', 'cmf', 'techrating', 'sqz', 'wavetrend', 'weis'];
  const NOT_HERE = { tpo: 1, svp: 1, vap: 1, vp: 1, smc: 1, liqswing: 1, sdzone: 1, darvas: 1, weis: 0 };
  // 'macd(8,21,5)', 'RSI 21', 'Bollinger' → { s: định nghĩa, params }. Số trong ngoặc điền lần lượt vào các tham số số.
  function readStudy(text) {
    const S = VST.chartStudies, raw = String(text || '').trim(), m = /^(.*?)\s*\(([^)]*)\)$/.exec(raw) || /^(.*?[^\d\s.,])\s+(\d[\d\s.,]*)$/.exec(raw);
    const name = (m ? m[1] : raw).trim(), alias = { bb: 'boll', bollinger: 'boll', adx: 'dmi', ma: 'sma', stochastic: 'stoch', 'volume': 'vol' }[name.toLowerCase()];
    const s = S.get(alias || name.toLowerCase()) || S.search(name)[0];
    if (!s) throw bad('Không có chỉ báo "' + raw.slice(0, 40) + '". Gọi lại với chi_bao = "danh sach" để xem tên các chỉ báo.');
    const p = {}, nums = m ? m[2].split(/[,;\s]+/).filter(Boolean).map(Number) : [];
    s.params.filter(function (x) { return !x.options; }).forEach(function (x, i) { if (isFinite(nums[i])) p[x.key] = nums[i]; });
    return { s: s, params: S.cleanParams(s.id, p) };
  }
  const tidy = function (v) { const a = Math.abs(v); return rnd(v, a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : 4); };
  // Gộp nến ngày thành tuần (thứ Hai) hoặc tháng.
  function group(l, tf) {
    if (tf === 'ngay') return l;
    const out = []; let key = null, g = null;
    l.forEach(function (b) {
      const d = new Date(b.time * 1000), k = tf === 'tuan' ? K.iso(b.time * 1000 - ((d.getUTCDay() + 6) % 7) * 86400000) : dayOf(b.time).slice(0, 7);
      if (k !== key) { key = k; g = Object.assign({}, b); out.push(g); } else { g.high = Math.max(g.high, b.high); g.low = Math.min(g.low, b.low); g.close = b.close; g.volume += b.volume; g.time = b.time; }
    });
    return out;
  }
  const TF = { ngay: 'ngày', tuan: 'tuần', thang: 'tháng' };
  function tfOf(v) { const s = String(v == null || v === '' ? 'ngay' : v).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), k = { d: 'ngay', day: 'ngay', w: 'tuan', week: 'tuan', m: 'thang', month: 'thang' }[s] || s; if (!TF[k]) throw bad('Khung nến là ngay, tuan hoặc thang.'); return k; }

  async function technical(a, now) {
    const S = VST.chartStudies, ask = String(a.chi_bao || '').trim();
    if (/^danh\s*s[aá]ch$/i.test(ask)) {
      return { nhom: S.CATS.map(function (c) { return { nhom: c.label, chi_bao: S.LIST.filter(function (s) { return s.cat === c.id && !NOT_HERE[s.id]; }).map(function (s) { return s.id + ': ' + s.name + (s.params.length ? ' (' + s.params.filter(function (x) { return !x.options; }).map(function (x) { return x.label + ' ' + x.def; }).join(', ') + ')' : ''); }) }; }),
        thieu: ['Các chỉ báo chỉ vẽ hình, không ra số nên không đọc được ở đây: ' + S.LIST.filter(function (s) { return NOT_HERE[s.id]; }).map(function (s) { return s.name; }).join('; ')], nguon: 'Danh sách chỉ báo của trang Đồ thị kỹ thuật, web ThảoChi Stock' };
    }
    const s = anyCode(a.ma), w = worldOf(s), tf = tfOf(a.khung), n = K.count(a.so_phien, 1, 60), ix = !!w || !!INDEXES[s] || FUT.test(s), miss = [], notes = [], val = ix ? function (v) { return rnd(v, Math.abs(v) >= 1 ? 2 : 4); } : tidy;
    const list = ask ? ask.split(/[;\n]+|,(?![^()]*\))/).map(function (x) { return x.trim(); }).filter(Boolean) : BASIC;
    if (list.length > 20) throw bad('Mỗi lần hỏi tối đa 20 chỉ báo.');
    const studies = list.map(readStudy), t = vnNow(now), from = addDays(t.date, tf === 'ngay' ? -1100 : tf === 'tuan' ? -2600 : -5600);
    const day = await need(bars(s, from, now), s), k = ix ? 1 : 1000, live = w ? worldLive(w, dayOf(day[day.length - 1].time), now) : running(day, now);
    const l = group(day, tf).map(function (b) { return { time: b.time, open: b.open * k, high: b.high * k, low: b.low * k, close: b.close * k, volume: b.volume }; }), end = l.length - 1, b = l[end], p = l[end - 1];
    const bench = studies.some(function (x) { return x.s.ext === 'bench'; }) && s !== 'VNINDEX' && !w ? await bars('VNINDEX', from, now).catch(function () { return null; }) : null;
    const fr = studies.some(function (x) { return x.s.ext === 'foreign'; }) && !ix && tf === 'ngay' ? await K.get('foreigns', 'code:' + s + '~tradingDate:gte:' + from, '&sort=tradingDate:asc&size=2000&fields=code,tradingDate,netVal', 10 * MIN).catch(function () { return null; }) : null;
    const extOf = function (x) {
      if (!x.s.ext) return undefined;
      const map = {}; if (x.s.ext === 'foreign') (fr || []).forEach(function (r) { map[String(r.tradingDate).slice(0, 10)] = +r.netVal / 1e9; }); else group(bench || [], tf).forEach(function (r) { map[dayOf(r.time)] = r.close; });
      return Object.keys(map).length ? l.map(function (r) { return map[dayOf(r.time)]; }) : null;
    };
    const out = studies.map(function (x) {
      const inst = { id: x.s.id, params: x.params }, ten = x.s.name, name = S.label(inst);
      if (NOT_HERE[x.s.id]) { miss.push(ten + ': chỉ vẽ hình trên đồ thị, không ra số'); return null; }
      const ext = extOf(x); if (ext === null) { miss.push(ten + ': ' + (x.s.ext === 'foreign' ? 'chỉ có cho cổ phiếu, khung ngày' : 'cần chỉ số để so, không áp dụng cho chính chỉ số')); return null; }
      const r = S.compute(x.s.id, l, x.params, ext), row = function (i) { const o = {}; x.s.plots.forEach(function (q) { if (r[i] && r[i][q.key] != null) o[q.title] = val(r[i][q.key]); }); return o; };
      const v = row(end), o = { ten: name, mo_ta: ten, gia_tri: v, ky_truoc: end > 0 ? row(end - 1) : {} };
      if (!Object.keys(v).length) { if (x.s.plots.some(function (q) { return q.type === 'dot'; })) o.ghi_chu = 'nến cuối không có dấu'; else miss.push(name + ': chưa đủ nến để tính'); }
      if (n > 1) o.chuoi = Array.from({ length: Math.min(n, l.length) }, function (_, i) { return Object.assign({ ngay: dayOf(l[l.length - Math.min(n, l.length) + i].time) }, row(l.length - Math.min(n, l.length) + i)); });
      return o;
    }).filter(Boolean);
    const year = day.slice(-250), hi = Math.max.apply(null, year.map(function (x) { return x.high; })), lo = Math.min.apply(null, year.map(function (x) { return x.low; }));
    // Hội chẩn 6 vai trò của web: chỉ chấm trên nến ngày.
    let cons = null; const cc = VST.config && VST.config.consult;
    if (tf === 'ngay' && VST.consult && cc && !w && !FUT.test(s)) { const c = VST.consult.analyze(day, cc, { now: Math.floor(now / 1000) }); if (c) cons = { ket_luan: c.verdict, diem: c.cards.reduce(function (o, x) { o[x.label] = x.score; return o; }, {}), cach_doc: 'điểm 0 đến 1, càng cao càng thuận lợi cho việc mua; kết luận theo quy tắc cố định của khung Phân tích trên web' }; else miss.push('Hội chẩn: cần ít nhất ' + VST.consult.MIN_BARS + ' phiên'); }
    if (live) notes.push('Nến cuối đang chạy, chỉ báo còn đổi tới khi đóng cửa.');
    if (tf !== 'ngay') notes.push('Nến ' + TF[tf] + ' cuối gồm các phiên tới ' + dayOf(b.time) + ', có thể chưa trọn kỳ.');
    if (!ix) notes.push('Giá đã điều chỉnh cổ tức và chia tách. Trang Đồ thị kỹ thuật ghi giá theo nghìn đồng, ở đây theo đồng.');
    if (list === BASIC) notes.push('Đây là bộ chỉ báo mặc định; web có ' + S.LIST.length + ' chỉ báo, xem tên bằng chi_bao = "danh sach".');
    return { ma: INDEXES[s] || s, khung: TF[tf], phien: dayOf(b.time), trang_thai: w ? (live ? 'nến cuối đang chạy, số tạm tính' : 'đã chốt') : K.state(dayOf(b.time), now), don_vi: w ? unitOf(w) : ix ? 'giá: điểm' : 'giá: đồng',
      nen_cuoi: { mo_cua: val(b.open), cao_nhat: val(b.high), thap_nhat: val(b.low), dong_cua: val(b.close), khoi_luong: b.volume, thay_doi_pct: p ? rnd((b.close / p.close - 1) * 100) : null },
      vung_250_phien: year.length >= 200 ? { cao_nhat: val(hi * k), thap_nhat: val(lo * k), cach_dinh_pct: rnd((day[day.length - 1].close / hi - 1) * 100, 1) } : null,
      chi_bao: out, hoi_chan: cons, thieu: miss, luu_y: notes, nguon: 'Nến ngày ' + (w ? FEED[s] || w.exchange : 'VNDirect') + '; công thức chỉ báo của web ThảoChi Stock' };
  }

  // ---------- 5. Sợ hãi & Tham lam ----------
  // Giá đóng cửa ~330 phiên của mọi cổ phiếu ba sàn, tải theo lô vài chục mã. → { store: { dates, syms }, bad: số lô lỗi }.
  async function closes(dates) {
    const info = VST.universe.info, all = Object.keys(info).filter(function (s) { return /^[A-Z0-9]{3}$/.test(s); }), from = dates[0], last = dates[dates.length - 1], n = Math.max(20, Math.floor(14500 / dates.length)), at = {}, syms = {}, groups = [];
    dates.forEach(function (d, i) { at[d] = i; }); for (let i = 0; i < all.length; i += n) groups.push(all.slice(i, i + n));
    const res = await K.pool(groups, 6, async function (g) {
      const path = 'stock_prices?sort=date:asc&size=' + (g.length * (dates.length + 12)) + '&fields=code,date,adClose,nmVolume&q=' + encodeURIComponent('code:' + g.join(',') + '~date:gte:' + from + '~date:lte:' + last);
      (await K.pages(path)).forEach(function (r) { const i = at[String(r.date).slice(0, 10)]; if (i == null || !(+r.adClose > 0) || !(+r.nmVolume > 0)) return; (syms[r.code] = syms[r.code] || { ex: info[r.code].exchange, c: new Array(dates.length).fill(null) }).c[i] = +r.adClose; });
    });
    return { store: { dates: dates, syms: syms }, bad: res.filter(function (x) { return x instanceof Error; }).length, groups: groups.length };
  }
  const span = function (res, back) { const x = VST.fearGreed.at(res, back); return x ? { ngay: x.date, diem: x.value, muc: x.label } : null; };
  async function mood(a, now) {
    const F = VST.fearGreed, s = a.ma == null || a.ma === '' ? null : code(a.ma), sym = s && s !== 'VNINDEX' ? s : null, n = K.count(a.so_phien, 1, 120), t = vnNow(now), miss = [], notes = [];
    if (sym && FUT.test(sym)) throw bad('Sợ hãi & Tham lam không tính cho hợp đồng tương lai.');
    const index = closed(await need(bars('VNINDEX', addDays(t.date, -1100), now), 'VNINDEX'), now), last = dayOf(index[index.length - 1].time);
    let res;
    if (sym) res = F.computeSymbol({ bars: closed(await need(bars(sym, addDays(t.date, -1100), now), sym), now), index: index, symbol: sym, isIndex: false });
    else {
      res = await K.memo('fg|' + last, 6 * HOUR, async function () {
        const dates = index.slice(-330).map(function (b) { return dayOf(b.time); }), c = await closes(dates);
        if (c.bad > c.groups * 0.05) throw new Error('thiếu ' + c.bad + ' lô giá');
        return F.compute({ index: index, store: c.store });
      }).catch(function () { return null; });
      if (!res) { res = F.compute({ index: index }); miss.push('Đỉnh/đáy 52 tuần, Mã tăng/giảm, Mã trên MA50: lần này không tải được giá toàn thị trường, điểm dưới đây chỉ gồm 3 thành phần của VN-Index nên khác số trên web'); }
    }
    const nowAt = F.at(res); if (!nowAt) throw bad('Chưa đủ lịch sử giá để chấm điểm' + (sym ? ' mã ' + sym : '') + '.');
    const i = nowAt.index, parts = res.components.filter(function (c) { return res.comps[c.id]; }).map(function (c) {
      const sc = res.comps[c.id].score[i], raw = res.comps[c.id].raw[i]; if (sc == null && !res.partial) miss.push(c.name + ': chưa đủ lịch sử');
      return sc == null ? null : { ten: c.name, diem: rnd(sc, 0), so_do: F.describe(c.id, raw, res, i), cach_tinh: c.how };
    }).filter(Boolean);
    notes.push('Thang 0 đến 100: từ 24 trở xuống là sợ hãi tột độ, trên 75 là tham lam tột độ. Mỗi thành phần là thứ hạng trong khoảng 250 phiên gần nhất' + (sym ? ' của chính mã' : '') + ', chỉ mô tả tâm lý, không phải tín hiệu mua bán.');
    notes.push('Chỉ tính phiên đã đóng cửa. Trong giờ giao dịch, thẻ trên web có thêm số tạm tính.');
    return { doi_tuong: sym || 'Thị trường chung (VN-Index)', phien: nowAt.date, diem: nowAt.value, muc: nowAt.label, so_thanh_phan: parts.length + '/' + res.components.length, thanh_phan: parts,
      so_voi: { phien_truoc: span(res, 1), mot_tuan_truoc: span(res, 5), mot_thang_truoc: span(res, 20) },
      dien_bien: n > 1 ? Array.from({ length: n }, function (_, j) { return span(res, n - 1 - j); }).filter(Boolean) : undefined, thieu: miss, luu_y: notes, nguon: 'Web ThảoChi Stock tự tính từ giá VNDirect' };
  }

  // ---------- 6. Dải định giá ----------
  const IQ = 'https://iq.vietcap.com.vn/api/iq-insight-service/v1/', UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Accept-Language': 'vi-VN,vi;q=0.9', Origin: 'https://trading.vietcap.com.vn', Referer: 'https://trading.vietcap.com.vn/' };
  const pos = function (v) { return v != null && v !== '' && isFinite(+v) && +v !== 0 ? +v : null; };
  // Phản hồi Vietcap (statistics-financial) → EPS, BVPS… đồng mỗi cổ phiếu theo quý = vốn hóa / bội số / số cổ phiếu quý mới nhất (như parseVietcap ở js/data.js).
  function perShare(j) {
    const by = {}; ((j && j.data) || []).forEach(function (r) { const y = +(r.yearReport != null ? r.yearReport : r.year), q = +(r.quarter != null ? r.quarter : r.lengthReport); if ((r.ratioType && r.ratioType !== 'RATIO_TTM') || !(y > 1990) || !(q >= 1 && q <= 4) || !(+r.marketCap > 0) || !(+r.numberOfSharesMktCap > 0)) return; by[y * 10 + q] = r; });
    const ks = Object.keys(by).map(Number).sort(function (a, b) { return a - b; }); if (ks.length < 4) return null;
    const sh = +by[ks[ks.length - 1]].numberOfSharesMktCap, f = function (r, k) { const m = pos(r[k]); return m == null ? null : +r.marketCap / m / sh; };
    return ks.map(function (k) { const r = by[k]; return { year: Math.floor(k / 10), quarter: k % 10, eps: f(r, 'pe'), bvps: f(r, 'pb'), sps: f(r, 'ps'), cfps: f(r, 'priceToCashFlow') }; });
  }
  // Lịch sử định giá từ Vietcap: cổ phiếu → { quarterly: EPS, BVPS… mỗi quý }, VN-Index → { daily: { pe, pb } } theo ngày.
  async function valuation(s) {
    if (INDEXES[s]) {
      const r = await Promise.all(['PE', 'PB'].map(function (t) { return json(IQ + 'market-watch/index-valuation?comGroupCode=VNINDEX&indexCode=VNINDEX&timeFrame=ALL&type=' + t, UA, 20000); })), d = {};
      ['pe', 'pb'].forEach(function (id, i) { d[id] = ((r[i].data && r[i].data.values) || []).map(function (x) { return { date: String(x.date || '').slice(0, 10), v: +x.value }; }); });
      return { quarterly: null, daily: d };
    }
    const q = perShare(await json(IQ + 'company/' + s + '/statistics-financial', UA, 20000)); return q ? { quarterly: q, daily: null } : null;
  }
  async function funds(s, l) {
    const P = VST.peBands, out = {}, ix = !!INDEXES[s];
    try {
      const v = await valuation(s);
      if (v && v.daily) ['pe', 'pb'].forEach(function (id) { out[id] = P.fromRatios(l, v.daily[id]); });
      if (v && v.quarterly) [['pe', 'eps'], ['pb', 'bvps'], ['pcf', 'cfps'], ['ps', 'sps']].forEach(function (x) { out[x[0]] = P.fromQuarterly(v.quarterly, x[1], { lag: 45, scale: 1 / 1000 }); });
    } catch (e) { /* thử nguồn sau */ }
    if ((out.pe && out.pe.length) || (out.pb && out.pb.length)) return { f: out, src: 'Vietcap' };
    if (!ix) {
      const rows = await K.get('ratios', 'code:' + s + '~itemCode:51006,51012', '&sort=reportDate:asc&size=10000&fields=itemCode,reportDate,value', 6 * HOUR).catch(function () { return []; });
      [['pe', '51006'], ['pb', '51012']].forEach(function (x) { out[x[0]] = P.fromRatios(l, rows.filter(function (r) { return String(r.itemCode) === x[1]; }).map(function (r) { return { date: String(r.reportDate).slice(0, 10), v: +r.value }; })); });
      if (out.pe.length || out.pb.length) return { f: out, src: 'VNDirect' };
    }
    throw bad('Lúc này không lấy được lịch sử P/E, P/B của ' + (INDEXES[s] || s) + '. Thử lại sau, đừng tự điền số.');
  }
  const SPANS = { '3m': '3M', '6m': '6M', '1n': '1Y', '3n': '3Y', '5n': '5Y', '10n': '10Y', 'tat_ca': 'ALL' }, ZONE = { p2: 'trên TB + 2 độ lệch chuẩn', p1: 'từ TB + 1 đến + 2 độ lệch chuẩn', m: 'quanh trung bình (trong 1 độ lệch chuẩn)', n1: 'từ TB − 1 đến − 2 độ lệch chuẩn', n2: 'dưới TB − 2 độ lệch chuẩn' };
  async function bands(a, now) {
    const P = VST.peBands, s = code(a.ma), sp = SPANS[String(a.khung == null || a.khung === '' ? '5n' : a.khung).toLowerCase()], miss = [], notes = [];
    if (!sp) throw bad('Khung là một trong: ' + Object.keys(SPANS).join(', ') + '.');
    if ((INDEXES[s] && s !== 'VNINDEX') || FUT.test(s)) throw bad('Dải định giá có cho cổ phiếu và VN-Index, chưa có cho ' + (INDEXES[s] || s) + '.');
    const ix = s === 'VNINDEX', l = await need(bars(s, '2000-01-01', now), s), r = await funds(s, l), k = ix ? 1 : 1000, dp = ix ? 2 : 0;
    const rows = P.METRICS.map(function (m) {
      const f = r.f[m.id], c = f && f.length ? P.compute(l, f, { span: sp, metric: m.id }) : null;
      if (!c || !c.enough) { if (!ix || m.id === 'pe' || m.id === 'pb') miss.push(m.label + (c ? ': chưa đủ phiên có bội số dương trong khung này' : ': nguồn không có')); return null; }
      return { chi_tieu: m.label, hien_tai: rnd(c.current), trung_binh: rnd(c.mean), do_lech_chuan: rnd(c.sd), vi_tri: c.current == null ? 'phiên cuối không có bội số dương (4 quý gần nhất lỗ)' : ZONE[P.zone(c)] || null, moi_co_phieu: rnd(c.fund == null ? null : c.fund * k, dp),
        gia_tai_cac_moc: c.levels.reduce(function (o, x) { o[x.label.replace('σ', ' độ lệch chuẩn').replace('  ', ' ')] = x.px == null ? null : rnd(x.px * k, dp); return o; }, {}), so_phien: c.n, tu_ngay: dayOf(c.from + 43200) };
    }).filter(Boolean);
    if (!rows.length) throw bad('Chưa đủ số liệu để dựng dải định giá của ' + (INDEXES[s] || s) + ' trong khung này.');
    const b = l[l.length - 1];
    if (!ix) notes.push('Số liệu mỗi cổ phiếu tính theo 4 quý gần nhất, dùng từ 45 ngày sau khi hết quý, quy về số cổ phiếu hiện tại.');
    if (ix) notes.push('Với chỉ số, moi_co_phieu là lợi nhuận hoặc giá trị sổ sách quy ra điểm.');
    notes.push('Giá tại các mốc là bội số lịch sử nhân với số liệu hiện tại, không phải giá mục tiêu.'); if (running(l, now)) notes.push('Giá phiên này còn đang chạy.');
    return { ma: INDEXES[s] || s, phien: dayOf(b.time), trang_thai: K.state(dayOf(b.time), now), gia: rnd(b.close * k, dp), don_vi: ix ? 'điểm; bội số: lần' : 'đồng; bội số: lần', khung: P.span(sp).title, dai: rows, thieu: miss, luu_y: notes, nguon: 'Giá VNDirect; P/E, P/B, P/S, P/CF lịch sử: ' + r.src };
  }

  // ---------- Kho vĩ mô ----------
  const noHost = function () { return bad('Phần này đọc kho dữ liệu của web nên chỉ chạy trên máy chủ.'); };
  const rest = function (path) { return M.host ? M.host.rest(path) : Promise.reject(noHost()); };
  // Đọc các dòng của macro_store theo khóa → { khóa: { body, at } }.
  function store(keys) {
    return K.memo('store|' + keys.join('|'), 5 * MIN, async function () {
      const rows = await rest('macro_store?select=key,body,fetched_at&key=in.' + encodeURIComponent('(' + keys.map(function (k) { return '"' + k + '"'; }).join(',') + ')')), o = {};
      rows.forEach(function (r) { if (r.body) o[r.key] = { body: r.body, at: r.fetched_at }; });
      return o;
    });
  }
  const parse = function (t) { try { return JSON.parse(t); } catch (e) { return null; } };
  const when = function (at) { const t = Date.parse(at); return isFinite(t) ? K.iso(t + 7 * HOUR) + ' ' + new Date(t + 7 * HOUR).toISOString().slice(11, 16) : null; };
  const ym = function (t) { return K.iso(t).slice(0, 7); };

  // ---------- 7. Vĩ mô Việt Nam ----------
  const VN_NOTE = ['Số tháng của Tổng cục Thống kê thường ra khoảng mùng 6 tháng sau; "thang" là số của riêng tháng, "luy_ke" là từ đầu năm.'];
  const VN_GAPS = 'Chưa có nguồn miễn phí đọc được: PMI, tăng trưởng tín dụng tháng, tỷ giá trung tâm, lãi suất liên ngân hàng, lợi suất trái phiếu Chính phủ 10 năm. GDP theo quý chưa có trong kho.';
  async function vnStore() {
    return K.memo('vnmacro', 30 * MIN, async function () {
      let rows = [];
      for (let p = 0; p < 20; p++) { const r = await rest('vn_macro?select=series,period,value&order=series,period&limit=1000&offset=' + p * 1000); rows = rows.concat(r); if (r.length < 1000) break; }
      return VST.macroVn.toStore(rows);
    });
  }
  // Nhiệt kế kinh tế, ước tính 6 tháng, CPI tháng tới, kịch bản dầu / tỷ giá: đúng công thức khối Việt Nam của trang Vĩ mô (js/macro-vn.js). Đây là ước tính, không phải số công bố.
  function vnEstimate(a, V, st, miss) {
    const STATE = { up: 'đang tốt lên', flat: 'đi ngang', down: 'đang yếu đi' }, c = V.cycle(st), n = V.cpiNext(st), oil = a.dau_doi_pct == null ? 0 : +a.dau_doi_pct, fx = a.ty_gia_doi_pct == null ? 0 : +a.ty_gia_doi_pct;
    if (!isFinite(oil) || !isFinite(fx) || Math.abs(oil) > 100 || Math.abs(fx) > 50) throw bad('dau_doi_pct từ -100 đến 100, ty_gia_doi_pct từ -50 đến 50.');
    const s = V.scenario(oil, fx), list = [['iip.total.yoy', 'Sản xuất công nghiệp'], ['xk.total.yoy', 'Xuất khẩu'], ['nk.total.yoy', 'Nhập khẩu'], ['retail.total.yoy', 'Bán lẻ'], ['cpi.total.yoy', 'CPI']];
    const fc = list.map(function (x) { const f = V.forecastSeries(st, x[0], 6); if (!f) { miss.push('Ước tính ' + x[1] + ': chưa đủ số'); return null; } return { chi_tieu: x[1] + ' (% so cùng kỳ)', so_cuoi: { ky: f.end, pct: rnd(f.histValues[f.histValues.length - 1], 1) }, uoc_tinh: f.keys.map(function (k, i) { return { ky: k, pct: rnd(f.fc[i], 1), khoang: [rnd(f.lo[i], 1), rnd(f.hi[i], 1)] }; }) }; }).filter(Boolean);
    if (!n || n.missing) miss.push('CPI tháng tới: thiếu số so tháng trước của kỳ nền');
    return { la_uoc_tinh: true, nhiet_ke_kinh_te: c ? { ky: c.end, tang_truong: STATE[c.growth] || null, diem: c.score, lam_phat: { cpi_pct: rnd(c.cpi, 2), muc_tieu_gia_dinh_pct: c.target, danh_gia: c.inflation === 'up' ? 'thấp hơn mục tiêu' : c.inflation === 'flat' ? 'sát mục tiêu' : c.inflation === 'down' ? 'vượt mục tiêu' : null }, tung_chi_tieu: c.items.map(function (x) { return { chi_tieu: x.label, trang_thai: STATE[x.state] || null, tb_3_thang_pct: rnd(x.now, 1), tb_3_thang_truoc_pct: rnd(x.prev, 1) }; }) } : null,
      cpi_thang_toi: n && !n.missing ? { ky: n.key, uoc_tinh_pct: rnd(n.yoy, 2), khoang_pct: [rnd(n.lo, 2), rnd(n.hi, 2)], ky_truoc_pct: rnd(n.last, 2), so_thang_truoc_gia_dinh_pct: rnd(n.momAssumed, 2), nen_cung_ky_nam_truoc_pct: rnd(n.base, 2) } : null,
      kich_ban: { dau_doi_pct: oil, ty_gia_doi_pct: fx, cpi_them_diem_pct: rnd(s.total, 2), do_dau: rnd(s.oil, 2), do_ty_gia: rnd(s.fx, 2), tham_so_gia_dinh: { ty_trong_xang_dau_pct: V.SCENARIO_DEFAULTS.fuelWeight, truyen_gia_dau: V.SCENARIO_DEFAULTS.oilPass, tac_dong_gian_tiep: V.SCENARIO_DEFAULTS.indirect, ty_gia_sang_cpi: V.SCENARIO_DEFAULTS.fxPass } }, uoc_tinh_6_thang: fc,
      thieu: miss, luu_y: ['Toàn bộ mục này là ước tính bằng công thức của web (khoảng tin cậy khoảng 80%), không phải số công bố hay dự báo của cơ quan nào. Khi viết phải nói rõ là ước tính.'], nguon: 'Tính từ số tháng Tổng cục Thống kê, công thức trang Vĩ mô, web ThảoChi Stock' };
  }
  async function vnMacro(a) {
    const V = VST.macroVn, st = await vnStore(), last = V.lastPeriod(st), miss = [];
    if (!last) throw bad('Kho số liệu vĩ mô Việt Nam đang trống.');
    const want = a.ky == null || a.ky === '' ? last : String(a.ky).trim(); if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(want)) throw bad('Kỳ ghi dạng 2026-11.');
    if (a.chuoi) {
      const s = String(a.chuoi).trim().toLowerCase(), n = K.count(a.so_thang, 24, 48);
      if (!st[s]) { const near = Object.keys(st).filter(function (x) { return x.indexOf(s.split('.')[0]) === 0; }).slice(0, 40); throw bad('Không có chuỗi "' + s.slice(0, 40) + '".' + (near.length ? ' Các chuỗi gần giống: ' + near.join(', ') : ' Ví dụ: cpi.total.yoy, xk.total.m, iip.total.yoy, retail.total.yoy, fdi.real.ytd.')); }
      const ks = V.monthsBack(want, n).filter(function (k) { return k >= '2023-11'; }), v = V.seq(st, s, ks); ks.forEach(function (k, i) { if (v[i] == null) miss.push(k); });
      return { chuoi: s, cach_doc: 'm = trong tháng, ytd = lũy kế từ đầu năm, yoy = % so cùng kỳ, ytd_yoy = % lũy kế so cùng kỳ, mom = % so tháng trước, avg = % bình quân từ đầu năm so cùng kỳ', gia_tri: ks.map(function (k, i) { return { ky: k, so: rnd(v[i], 3) }; }), thieu: miss, nguon: 'Tổng cục Thống kê, kho của web ThảoChi Stock' };
    }
    if (a.uoc_tinh) return vnEstimate(a, V, st, miss);
    const sum = V.summary(st, want).map(function (r) { const o = { chi_tieu: r.label, don_vi: r.unit, thang: rnd(r.m), so_cung_ky_pct: rnd(r.mYoy), luy_ke: rnd(r.ytd), luy_ke_so_cung_ky_pct: rnd(r.ytdYoy) }; if (r.mom != null) o.so_thang_truoc_pct = rnd(r.mom); if (r.plan != null) o.ke_hoach_nam_pct = rnd(r.plan); if (r.kind === 'cpi') o.cach_doc = 'thang = so tháng trước, luy_ke = so tháng 12 năm trước, luy_ke_so_cung_ky_pct = bình quân từ đầu năm so cùng kỳ'; if (r.m == null && r.mYoy == null && r.ytd == null && r.ytdYoy == null) { miss.push(r.label + ' kỳ ' + want); return null; } return o; }).filter(Boolean);
    if (!sum.length) throw bad('Kho chưa có số liệu kỳ ' + want + '. Kỳ mới nhất: ' + last + '.');
    const list = function (items, meas, extra, name, u) { return V.ranked(st, items, meas, want, extra).map(function (x) { const o = { ten: x.label, ma_chuoi: x.s }; o[name] = rnd(x.v); if (extra) o[u] = rnd(x.extra); return o; }); };
    const kho = await store(['vcb?', 'wb?c=VNM&ind=FR.INR.LEND&n=20', 'wb?c=VNM&ind=FR.INR.DPST&n=20']).catch(function () { return {}; });
    let fx = null; if (kho['vcb?']) { const v = VST.macro.parseVcb(kho['vcb?'].body), rows = VST.macro.vcbRows(v); if (rows.length) fx = { luc: isFinite(v.time) ? when(new Date(v.time).toISOString()) : when(kho['vcb?'].at), don_vi: 'đồng cho 1 đơn vị ngoại tệ', bang: rows.map(function (r) { return { ma: r.code, mua_tien_mat: r.buy, mua_chuyen_khoan: r.transfer, ban: r.sell }; }) }; } if (!fx) miss.push('Tỷ giá Vietcombank');
    const wb = function (id) { const x = kho['wb?c=VNM&ind=' + id + '&n=20'], l = x ? VST.macro.latest((VST.macro.parseWb(parse(x.body)) || {}).VNM) : null; return l ? { nam: +K.iso(l.t).slice(0, 4), pct: rnd(l.v) } : null; };
    miss.push(VN_GAPS);
    return { ky: want, ky_moi_nhat: last, tong_quan: sum, cpi_theo_nhom: list(V.CPI_GROUPS, 'yoy', 'mom', 'so_cung_ky_pct', 'so_thang_truoc_pct'), xuat_khau_mat_hang_trieu_usd: list(V.XK_ITEMS, 'm', 'yoy', 'thang', 'so_cung_ky_pct'), nhap_khau_mat_hang_trieu_usd: list(V.NK_ITEMS, 'm', 'yoy', 'thang', 'so_cung_ky_pct'), khach_quoc_te: list(V.KQT_ITEMS, 'm', 'yoy', 'thang', 'so_cung_ky_pct'),
      ty_gia_vietcombank: fx, lai_suat_binh_quan_nam: { cho_vay: wb('FR.INR.LEND'), huy_dong: wb('FR.INR.DPST'), nguon: 'World Bank, số năm, ra chậm' }, thieu: miss, luu_y: VN_NOTE.concat('Lấy lịch sử một chỉ tiêu bằng tham số chuoi, ví dụ cpi.total.yoy.'), nguon: 'Tổng cục Thống kê (số tháng), Vietcombank (tỷ giá), World Bank; kho của web ThảoChi Stock' };
  }

  // ---------- 8. Vĩ mô thế giới ----------
  const fred = function (id) { return 'fred?id=' + id; };
  async function worldMacro(a, now) {
    const C = VST.macro, cfg = (VST.config && VST.config.macro) || {}, imf = function (ind) { return 'imf?c=' + C.IMF_CODES.join(',') + '&ind=' + ind; }, wbKey = 'wb?c=' + C.TABLE_COUNTRIES.map(function (id) { return C.BY_ID[id].wb; }).join(';') + '&ind=NE.RSB.GNFS.ZS&n=15';
    const bisKey = 'bis?areas=' + C.BIS_AREAS.join(' '), us = ['DGS10', 'DFEDTARU', 'CPIAUCNS', 'CPILFENS', 'UNRATE', 'PAYEMS', 'A191RL1Q225SBEA', 'PCEPILFE', 'RSAFS', 'ICSA'], keys = [bisKey, wbKey, 'ecb?'].concat(['NGDP_RPCH', 'PCPIPCH', 'LUR', 'GGXWDG_NGDP'].map(imf), us.map(fred)), S = await store(keys), miss = [];
    const names = {}; names[bisKey] = 'Lãi suất điều hành (BIS)'; names[wbKey] = 'Cán cân thương mại (World Bank)'; names['ecb?'] = 'Tỷ giá, DXY (ECB)';
    keys.forEach(function (k) { if (!S[k]) miss.push((names[k] || k) + ': kho chưa có'); });
    const ser = function (id, tf) { const x = S[fred(id)]; return x ? C.transform(C.parseFredCsv(x.body), tf || 'level') : []; }, bis = S[bisKey] ? C.parseBisCsv(S[bisKey].body) : {}, wb = S[wbKey] ? C.parseWb(parse(S[wbKey].body)) : {}, im = {};
    ['NGDP_RPCH', 'PCPIPCH', 'LUR', 'GGXWDG_NGDP'].forEach(function (ind) { im[ind] = S[imf(ind)] ? C.parseImf(parse(S[imf(ind)].body), ind, C.IMF_CODES) : {}; });
    const cell = function (c, d) { return c ? Object.assign({ pct: rnd(c.v, d == null ? 1 : d), ky: c.freq === 'A' ? K.iso(c.t).slice(0, 4) : ym(c.t) }, c.next ? { du_bao_nam_nay_pct: rnd(c.next.v, 1) } : {}) : null; }, mon = function (l) { return C.seriesCell(l, 'M'); };
    const bang = C.TABLE_COUNTRIES.map(function (id) {
      const c = C.BY_ID[id], US = id === 'US', year = function (ind) { return C.annualCell(im[ind][c.imf], now); }, rate = c.bis ? C.seriesCell(bis[c.bis], 'M') : null;
      return { nuoc: c.name, ngan_hang_trung_uong: c.bank, lai_suat_dieu_hanh: cell(rate, 2), tang_truong_gdp: cell(year('NGDP_RPCH')), lam_phat: cell(US && ser('CPIAUCNS').length ? mon(ser('CPIAUCNS', 'yoy')) : year('PCPIPCH')), that_nghiep: cell(US && ser('UNRATE').length ? mon(ser('UNRATE')) : year('LUR')), can_can_thuong_mai_tren_gdp: cell(C.annualCell(wb[c.wb], now)), no_cong_tren_gdp: cell(year('GGXWDG_NGDP')) };
    });
    const pt = function (l, d, f) { const x = C.latest(l); return x ? { so: rnd(x.v, d), ky: f === 'D' ? K.iso(x.t) : ym(x.t), ky_truoc: rnd(x.prev, d) } : null; };
    const my = { lai_suat_fed_can_tren_pct: pt(ser('DFEDTARU'), 2, 'D'), loi_suat_10_nam_pct: pt(ser('DGS10'), 2, 'D'), cpi_so_cung_ky_pct: pt(ser('CPIAUCNS', 'yoy'), 1), cpi_loi_so_cung_ky_pct: pt(ser('CPILFENS', 'yoy'), 1), pce_loi_so_thang_truoc_pct: pt(ser('PCEPILFE', 'mom'), 1), that_nghiep_pct: pt(ser('UNRATE'), 1), viec_lam_phi_nong_nghiep_them_nghin: pt(ser('PAYEMS', 'diff'), 0), ban_le_so_thang_truoc_pct: pt(ser('RSAFS', 'mom'), 1), gdp_quy_quy_doi_nam_pct: pt(ser('A191RL1Q225SBEA'), 1), don_that_nghiep_tuan: pt(ser('ICSA'), 0, 'D') };
    let fx = null; const e = S['ecb?'] && parse(S['ecb?'].body), dx = e ? C.dxySeries(e) : [];
    if (dx.length > 1) { const ds = Object.keys(e.rates).sort(), d = ds[ds.length - 1], back = function (n) { return dx[dx.length - 1 - n] ? rnd((dx[dx.length - 1][1] / dx[dx.length - 1 - n][1] - 1) * 100) : null; }; fx = { ngay: d, dxy_uoc_tinh: rnd(dx[dx.length - 1][1]), dxy_1_phien_pct: back(1), dxy_1_thang_pct: back(21), dxy_1_nam_pct: back(250), mot_usd_doi_duoc: ['EUR', 'JPY', 'GBP', 'CNY', 'KRW', 'AUD', 'SGD', 'THB', 'INR'].reduce(function (o, c) { if (e.rates[d][c]) o[c] = rnd(e.rates[d][c], 4); return o; }, {}) }; }
    const nm = C.nextMeetings(cfg.meetings, now), hop = Object.keys(nm).map(function (k) { return { ngan_hang: k, gio_viet_nam: when(new Date(nm[k].t).toISOString()), ghi_chu: nm[k].note || undefined }; });
    miss.push('PMI các nước: chưa có nguồn miễn phí', 'Lãi suất điều hành của Ngân hàng Nhà nước Việt Nam: BIS không có');
    return { bang_cac_nuoc: bang, my: my, ty_gia: fx, cuoc_hop_toi: hop, cap_nhat_luc: { lai_suat: S[bisKey] ? when(S[bisKey].at) : null, my: S[fred('DGS10')] ? when(S[fred('DGS10')].at) : null, ty_gia: S['ecb?'] ? when(S['ecb?'].at) : null }, thieu: miss,
      luu_y: ['GDP, thất nghiệp, nợ công ngoài Mỹ là số năm của IMF; du_bao_nam_nay_pct là dự báo của IMF.', 'DXY tính lại từ tỷ giá tham chiếu của Ngân hàng Trung ương châu Âu, lệch nhẹ so với DXY trên sàn.'], nguon: 'BIS, IMF, World Bank, FRED, Ngân hàng Trung ương châu Âu; kho của web ThảoChi Stock' };
  }

  // ---------- 9. Lịch kinh tế ----------
  const STAR = ['ngày nghỉ', 'thấp', 'vừa', 'cao'];
  async function calendar(a, now) {
    const C = VST.macro, min = K.count(a.muc_toi_thieu, 2, 3), kh = String(a.khoang == null || a.khoang === '' ? 'tuan' : a.khoang), r = { hom_nay: 'today', ngay_mai: 'tomorrow', tuan: 'week' }[kh]; if (!r) throw bad('khoang là hom_nay, ngay_mai hoặc tuan.');
    const S0 = await store(['ff?week=this']), ff = S0['ff?week=this'], all = ff ? C.parseCalendar(parse(ff.body)) : []; if (!all.length) throw bad('Kho chưa có lịch kinh tế tuần này. Thử lại sau.');
    const cur = a.tien_te ? String(a.tien_te).toUpperCase().split(/[\s,;]+/).filter(Boolean) : null, l = C.filterCalendar(all, { now: now, minImpact: min, range: r }).filter(function (e) { return !cur || cur.indexOf(e.cur) >= 0; });
    const ids = Array.from(new Set(l.filter(function (e) { return e.t <= now; }).map(function (e) { const s = C.usActualSpec(e); return s && s.id; }).filter(Boolean))), S = ids.length ? await store(ids.map(fred)).catch(function () { return {}; }) : {}, miss = [];
    const su = l.map(function (e) { const sp = C.usActualSpec(e), act = e.actual || (sp && S[fred(sp.id)] ? C.usActual(e, C.parseFredCsv(S[fred(sp.id)].body), now) : ''); return { gio_viet_nam: when(new Date(e.t).toISOString()), tien_te: e.cur, su_kien: C.viTitle(e.title) || e.title, ten_goc: e.title, muc: STAR[e.impact], du_bao: e.forecast || null, ky_truoc: e.previous || null, thuc_te: act || null }; });
    if (l.some(function (e, i) { return e.t <= now && e.impact > 0 && !su[i].thuc_te; })) miss.push('Số thực tế: lịch nguồn không có, web chỉ tự điền được cho các số chính của Mỹ');
    return { khoang: kh, tu: K.iso(all[0].t + 7 * HOUR), den: K.iso(all[all.length - 1].t + 7 * HOUR), muc_toi_thieu: STAR[min], su_kien: su, thieu: miss, luu_y: su.length ? [] : ['Không có sự kiện nào ở mức này trong khoảng đã chọn.'], cap_nhat_luc: when(ff.at), nguon: 'Lịch Forex Factory tuần này; số thực tế của Mỹ từ FRED; kho của web ThảoChi Stock' };
  }

  // ---------- 10. Hàng hóa ----------
  async function goods(a, now) {
    const Q = VST.commodity, items = Q.ITEMS.filter(function (x) { return x.src !== 'tv'; }), S = await store(['pink?', 'usda?'].concat(Q.FRED.map(fred))), miss = [];
    const pink = S['pink?'] ? Q.parsePink(S['pink?'].body) : null, usda = S['usda?'] ? Q.parseUsda(S['usda?'].body) : null;
    const gold = await K.memo('paxg', 10 * MIN, function () { return json('https://data-api.binance.vision/api/v3/klines?symbol=PAXGUSDT&interval=1d&limit=400', null, 8000); }).then(function (r) { return r.map(function (x) { return [+x[0], +x[4]]; }); }, function () { return []; });
    const of = function (x) { return x.src === 'pink' ? (pink && pink.s[x.col]) || [] : x.src === 'usda' ? (usda && usda[x.col]) || [] : x.src === 'paxg' ? gold : S[fred(x.col)] ? VST.macro.parseFredCsv(S[fred(x.col)].body) : []; };
    const rows = items.map(function (x) { return Q.row(x, of(x), now); }), q = a.nhom ? String(a.nhom).trim().toLowerCase() : null, g = q ? Q.GROUPS.find(function (y) { return y.label.toLowerCase() === q; }) : null; if (q && !g) throw bad('Nhóm là một trong: ' + Q.GROUPS.map(function (y) { return y.label; }).join(', ') + '.');
    rows.forEach(function (r) { if (r.v == null) miss.push(r.it.label); });
    const one = function (r) { return { ten: r.it.label, gia: rnd(r.v, r.it.dp), don_vi: r.it.unit, ky: r.it.freq === 'D' ? K.iso(r.t) : 'bình quân tháng ' + ym(r.t), so_1_thang_pct: rnd(r.m1, 1), so_3_thang_pct: rnd(r.m3, 1), so_1_nam_pct: rnd(r.y1, 1), so_cu: r.old || undefined, lien_he_co_phieu: r.it.rel.filter(function (y) { return y.s.length; }).map(function (y) { return y.s.join(', ') + ': ' + y.t; }).join('; ') || undefined, nguon: Q.SOURCES[r.it.src].label }; };
    Q.MISSING.forEach(function (x) { miss.push(x.label + ': ' + x.why); }); miss.push('Chỉ số Baltic Dry: web chỉ nhúng khung xem, không đọc được số');
    const out = Q.GROUPS.filter(function (y) { return !g || y === g; }).map(function (y) { return { nhom: y.label, hang: rows.filter(function (r) { return r.it.g === y.id && r.v != null; }).map(one) }; }).filter(function (y) { return y.hang.length; });
    return { nhom: out, thieu: miss, luu_y: ['Hàng có kỳ "bình quân tháng" là giá trung bình của tháng đó, không phải giá hiện tại.', 'Liên hệ với cổ phiếu chỉ nêu giá bán hoặc chi phí đầu vào, không phải gợi ý mua bán.'], nguon: 'EIA và BLS qua FRED, World Bank Pink Sheet (CC BY 4.0), USDA, PAXG Binance; kho của web ThảoChi Stock' };
  }

  const yes = function (v) { return v === true || String(v).trim().toLowerCase() === 'true'; }; // vài ứng dụng gửi true dạng chữ
  const obj = function (props, req) { return { type: 'object', additionalProperties: false, required: req, properties: props }; };
  M.kit.bars = bars; M.kit.dayOf = dayOf; M.kit.sec = sec; M.kit.rest = rest; M.kit.obj = obj; M.kit.closed = closed;
  M.build.study = readStudy; M.build.perShare = perShare; M.build.group = group;
  M.add([
    { name: 'chi_bao_ky_thuat', title: 'Chỉ báo kỹ thuật', run: technical,
      description: 'Chỉ báo kỹ thuật của một cổ phiếu Việt Nam, chỉ số (VNINDEX, VN30, HNX, UPCOM), hợp đồng VN30F1M, chứng khoán Mỹ, coin, vàng thế giới hoặc cặp tiền: đường trung bình, RSI, MACD, Bollinger, ADX, Supertrend… và kết luận hội chẩn của web. Chọn được hơn 110 chỉ báo của trang Đồ thị kỹ thuật, khung ngày, tuần, tháng, kèm chuỗi các phiên gần đây.',
      inputSchema: obj({ ma: str('Mã, ví dụ HPG, VNINDEX, VN30F1M, AAPL, BTC, XAUUSD, EURUSD'), chi_bao: str('Tên chỉ báo, cách nhau dấu phẩy, tham số trong ngoặc: "sqz, wavetrend(10,21), weis, ema(50), macd(12,26,9)". Bỏ trống: bộ mặc định. "danh sach": liệt kê mọi chỉ báo'), khung: { type: 'string', enum: ['ngay', 'tuan', 'thang'], description: 'Khung nến, mặc định ngay' }, so_phien: { type: 'integer', minimum: 1, maximum: 60, description: 'Số nến gần nhất trong chuỗi giá trị, mặc định 1 (chỉ nến cuối và nến trước)' } }) },
    { name: 'so_hai_tham_lam', title: 'Sợ hãi & Tham lam', run: mood,
      description: 'Điểm Sợ hãi & Tham lam 0 đến 100 của thị trường chứng khoán Việt Nam hoặc của một cổ phiếu, do web tự tính, kèm điểm từng thành phần và so với phiên trước, tuần trước, tháng trước.',
      inputSchema: obj({ ma: str('Mã cổ phiếu. Bỏ trống: cả thị trường (VN-Index)'), so_phien: { type: 'integer', minimum: 1, maximum: 120, description: 'Số phiên trong diễn biến, mặc định 1' } }) },
    { name: 'dai_dinh_gia', title: 'Dải định giá P/E, P/B', run: bands,
      description: 'P/E, P/B, P/CF, P/S hiện tại của một cổ phiếu Việt Nam so với trung bình và độ lệch chuẩn trong quá khứ của chính nó (kiểu P/E bands), kèm mức giá ứng với từng mốc. VNINDEX có P/E và P/B.',
      inputSchema: obj({ ma: str('Mã cổ phiếu hoặc VNINDEX'), khung: { type: 'string', enum: Object.keys(SPANS), description: 'Khoảng thời gian so sánh: 3m, 6m (tháng), 1n, 3n, 5n, 10n (năm), tat_ca. Mặc định 5n' } }, ['ma']) },
    { name: 'vi_mo_viet_nam', title: 'Vĩ mô Việt Nam', run: vnMacro,
      description: 'Số liệu kinh tế tháng của Việt Nam (Tổng cục Thống kê): sản xuất công nghiệp, bán lẻ, CPI, xuất nhập khẩu, FDI, đầu tư công, khách quốc tế, cùng tỷ giá Vietcombank. Có thể lấy chuỗi lịch sử một chỉ tiêu từ cuối 2023. uoc_tinh = true: nhiệt kế kinh tế, CPI tháng tới, kịch bản giá dầu và tỷ giá, ước tính 6 tháng.',
      inputSchema: obj({ ky: str('Tháng cần xem, dạng 2026-11. Bỏ trống: tháng mới nhất'), chuoi: str('Mã một chuỗi để lấy lịch sử, ví dụ cpi.total.yoy, xk.total.m, iip.total.yoy, retail.total.yoy, fdi.real.ytd, vdt.total.ytd'), so_thang: { type: 'integer', minimum: 1, maximum: 48, description: 'Số tháng của chuỗi, mặc định 24' }, uoc_tinh: { type: 'boolean', description: 'Lấy phần ước tính thay cho số công bố' }, dau_doi_pct: { type: 'number', description: 'Kịch bản: giá dầu đổi bao nhiêu %' }, ty_gia_doi_pct: { type: 'number', description: 'Kịch bản: USD/VND đổi bao nhiêu %' } }) },
    { name: 'vi_mo_the_gioi', title: 'Vĩ mô thế giới', run: worldMacro,
      description: 'Lãi suất điều hành, tăng trưởng GDP, lạm phát, thất nghiệp, nợ công của Mỹ, Trung Quốc, khu vực Euro, Nhật, Hàn, Anh, Ấn Độ, Việt Nam; số tháng của Mỹ, lợi suất trái phiếu Mỹ 10 năm, DXY, tỷ giá, cuộc họp Fed và ECB sắp tới.', inputSchema: obj({}) },
    { name: 'lich_kinh_te', title: 'Lịch kinh tế trong tuần', run: calendar,
      description: 'Lịch công bố số liệu kinh tế thế giới tuần này theo giờ Việt Nam: mức quan trọng, dự báo, kỳ trước, số thực tế của Mỹ khi đã ra.',
      inputSchema: obj({ khoang: { type: 'string', enum: ['hom_nay', 'ngay_mai', 'tuan'], description: 'Mặc định tuan' }, muc_toi_thieu: { type: 'integer', minimum: 1, maximum: 3, description: '1 thấp, 2 vừa, 3 cao. Mặc định 2' }, tien_te: str('Lọc theo mã tiền tệ, ví dụ USD, CNY') }) },
    { name: 'hang_hoa', title: 'Giá hàng hóa', run: goods,
      description: 'Giá dầu, khí, than, vàng, quặng sắt, đồng, phân bón, cao su, đường, gạo, cước tàu…: giá mới nhất, thay đổi 1 tháng, 3 tháng, 1 năm và nhóm cổ phiếu Việt Nam có liên hệ.',
      inputSchema: obj({ nhom: { type: 'string', enum: VST.commodity ? VST.commodity.GROUPS.map(function (g) { return g.label; }) : undefined, description: 'Bỏ trống: mọi nhóm' } }) },
  ]);
  M.tools.find(function (t) { return t.name === 'chi_bao_ky_thuat'; }).inputSchema.required = undefined;
  Object.assign(K, { yes: yes, full: full, oldPart: oldPart, noOld: noOld, json: json, IQ: IQ, IQ_UA: UA, obj: obj, bars: bars, group: group, tfOf: tfOf, TF: TF, readStudy: readStudy, drawOnly: NOT_HERE, dayOf: dayOf, anyCode: anyCode, worldOf: worldOf, worldLive: worldLive, unitOf: unitOf, feed: FEED, need: need, running: running, closes: closes, store: store, valuation: valuation, funds: funds, index: INDEXES, isIndex: function (s) { return !!INDEXES[s] || FUT.test(s); }, nameOf: function (s) { return INDEXES[s] || s; } });
})(typeof window !== 'undefined' ? window : globalThis);
